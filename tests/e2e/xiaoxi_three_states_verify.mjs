// 小析 4 套穿搭「散步 / 待机 / 拖拽」三态统一实机验收：
// 通过 hook xiaoxi-rig-canvas 的 drawImage 单元格坐标，反推实际播放帧键并核对三态帧数/帧率/锚点。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'

const OUT = 'C:/Users/ASUS/Desktop/Health Check/docs/evidence/xiaoxi-three-states-20261231'
mkdirSync(OUT, { recursive: true })
const BASE = 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const OUTFITS = ['sport', 'casual', 'study', 'rest']
const PACK = { sport: 'sport', casual: 'training', study: 'review', rest: 'rest' }
const LEGACY_RIG = /\/characters\/xiaoxi\/(parts\/|walk\.png)/

const manifests = {}
for (const pack of Object.values(PACK)) {
  manifests[pack] = JSON.parse(readFileSync(`C:/Users/ASUS/Desktop/Health Check/frontend/public/assets/outfits/${pack}/manifest.json`, 'utf-8'))
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { outfits: {}, assets: {}, badResponses: [], consoleErrors: [], failedChecks: [] }

function check(ok, name, detail) {
  if (!ok) report.failedChecks.push({ name, detail })
}

async function newPage(outfit, patrol) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
    if (route.request().resourceType() === 'eventsource') return route.fulfill({ status: 204 })
    const path = new URL(route.request().url()).pathname
    const json = path.endsWith('/me') ? { id: 777, role: 'STUDENT', login: 'pet_fixture', displayName: '虚构学生', mustChangePassword: false }
      : path.endsWith('/csrf') ? { token: 'fixture', headerName: 'X-XSRF-TOKEN' }
        : path.endsWith('/assistant/status') ? { enabled: true }
          : path.endsWith('/pet/state') ? { persisted: false, intimacy: 0 }
            : path.endsWith('/daily-summary') ? { consents: {}, training3d: {}, diet3d: {}, todaySessions: [], notices: [], unreadNotifications: 0 }
              : path.endsWith('/weather') ? { degraded: true, source: 'DEMO', demo: true }
                : []
    return route.fulfill({ json })
  })
  page.on('response', (res) => {
    const path = new URL(res.url()).pathname
    if (path.startsWith('/assets/outfits/')) report.assets[path] = res.status()
    if (res.status() >= 400) report.badResponses.push({ status: res.status(), path, outfit })
  })
  page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push({ outfit, text: m.text().slice(0, 180) }) })
  page.on('pageerror', (e) => report.consoleErrors.push({ outfit, text: 'pageerror:' + String(e).slice(0, 180) }))
  await page.addInitScript(({ outfit, patrol }) => {
    localStorage.setItem('xiaoxi.pet.patrol.v1', patrol)
    localStorage.setItem('xiaoxi.pet.debug.v1', '1')
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', outfit)
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
    const orig = CanvasRenderingContext2D.prototype.drawImage
    window.__drawLog = []
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      if (this.canvas?.classList?.contains('xiaoxi-rig-canvas')) {
        const src = args[0]
        const label = src?.currentSrc || src?.src || (src?.width ? `Bitmap:${src.width}x${src.height}` : 'unknown')
        window.__drawLog.push({
          t: Math.round(performance.now()),
          label,
          sx: args[1], sy: args[2], sw: args[3], sh: args[4],
        })
        if (window.__drawLog.length > 900) window.__drawLog.shift()
      }
      return orig.apply(this, args)
    }
  }, { outfit, patrol })
  return { ctx, page }
}

async function openAndWait(pack, patrol) {
  const { ctx, page } = await newPage(OUTFITS.find((o) => PACK[o] === pack), patrol)
  await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
  const close = page.locator('.xiaoxi-greeting__close').first()
  if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
  await page.waitForFunction(() => window.__drawLog && window.__drawLog.length > 5, null, { timeout: 15000 })
  await page.waitForTimeout(500)
  return { ctx, page }
}

function framesFromLog(pageLog, manifest, prefer = '') {
  // 单元格坐标 → 帧键（同格可对应多个键，例如静态 idle 的 4 个键与 turn_front 共用正面帧）；
  // 优先按当前采样状态的帧前缀消歧，避免把同格共享的转身帧误算进待机序列。
  const byPos = new Map()
  for (const [key, pos] of Object.entries(manifest.frames)) {
    const id = `${pos.col * 200},${pos.row * 200}`
    if (!byPos.has(id)) byPos.set(id, [])
    byPos.get(id).push(key)
  }
  const keys = new Set()
  const sources = new Set()
  let first = Infinity
  let last = 0
  for (const entry of pageLog) {
    sources.add(entry.label)
    if (LEGACY_RIG.test(entry.label)) continue
    const id = `${entry.sx},${entry.sy}`
    const candidates = byPos.get(id) || []
    const preferred = prefer ? candidates.filter((k) => k.startsWith(prefer)) : []
    for (const key of (preferred.length ? preferred : candidates)) keys.add(key)
    if (entry.t < first) first = entry.t
    if (entry.t > last) last = entry.t
  }
  return { keys: [...keys].sort(), sources: [...sources], durationMs: last > first ? last - first : 0 }
}

async function sample(page, ms) {
  await page.evaluate(() => { window.__drawLog = [] })
  await page.waitForTimeout(ms)
  return page.evaluate(() => window.__drawLog.slice())
}

async function visiblePixels(page) {
  return page.evaluate(() => {
    const fab = document.querySelector('.xiaoxi-fab')
    const canvas = document.querySelector('.xiaoxi-rig-canvas')
    if (!fab || !canvas) return 0
    const r = fab.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const x = Math.max(0, Math.round((r.left - 30) * dpr))
    const y = Math.max(0, Math.round((r.top - 30) * dpr))
    const w = Math.min(canvas.width - x, Math.round((r.width + 60) * dpr))
    const h = Math.min(canvas.height - y, Math.round((r.height + 60) * dpr))
    const data = canvas.getContext('2d').getImageData(x, y, w, h).data
    let visible = 0
    for (let i = 3; i < data.length; i += 4) if (data[i] > 16) visible++
    return visible
  })
}

async function shot(page, name) {
  const fab = await page.locator('.xiaoxi-fab').boundingBox()
  if (!fab) return
  await page.screenshot({
    path: `${OUT}/${name}.png`,
    clip: { x: Math.max(0, fab.x - 70), y: Math.max(0, fab.y - 70), width: Math.min(1280, fab.width + 140), height: Math.min(720, fab.height + 140) },
  })
}

for (const outfit of OUTFITS) {
  const pack = PACK[outfit]
  const m = manifests[pack]
  const entry = { pack, manifest: {}, idle: null, walk: null, lifted: null }
  // 清单层三态统一断言
  entry.manifest = {
    idle: { frames: m.animations.idle.frames, fps: m.animations.idle.fps },
    walk_r: { frames: m.animations.walk_r.frames, fps: m.animations.walk_r.fps },
    walk_l: { frames: m.animations.walk_l.frames, fps: m.animations.walk_l.fps },
    lifted: { frames: m.animations.lifted.frames, fps: m.animations.lifted.fps, frameMs: m.animations.lifted.frameMs, anchor: m.animations.lifted.anchor },
    anchors: m.anchors,
    fps: m.fps,
  }
  check(m.animations.idle.frames.length === 4 && m.animations.idle.fps === 3.5, `${pack}:idle-fps`, entry.manifest.idle)
  check(m.animations.walk_r.frames.length === 4 && m.animations.walk_r.fps === 8, `${pack}:walk_r-fps`, entry.manifest.walk_r)
  check(m.animations.walk_l.frames.length === 4 && m.animations.walk_l.fps === 8, `${pack}:walk_l-fps`, entry.manifest.walk_l)
  check(m.animations.lifted.frames.length === 4 && m.animations.lifted.fps === 8, `${pack}:lifted-fps`, entry.manifest.lifted)
  check(m.anchors?.ground?.x === 0.5 && m.anchors?.ground?.y === 1.0, `${pack}:ground-anchor`, m.anchors)
  check(m.anchors?.lifted?.x === 0.5 && m.anchors?.lifted?.y === 0.14, `${pack}:lifted-anchor`, m.anchors)

  // 1) 待机（巡逻关闭）
  {
    const { ctx, page } = await openAndWait(pack, 'off')
    const statePrefix = 'idle_'
    const log = await sample(page, 1400)
    const analyzed = framesFromLog(log, m, statePrefix)
    const visible = await visiblePixels(page)
    await shot(page, `${outfit}-idle`)
    check(analyzed.keys.every((k) => k.startsWith('idle_')), `${outfit}:idle-frames`, analyzed.keys)
    check(analyzed.sources.every((s) => !LEGACY_RIG.test(s)), `${outfit}:idle-legacy`, analyzed.sources)
    check(visible > 100, `${outfit}:idle-visible`, visible)
    entry.idle = { ...analyzed, visible }
    await ctx.close()
  }

  // 2) 散步（巡逻开启）+ 3) 拖拽拎起
  {
    const { ctx, page } = await openAndWait(pack, 'on')
    await page.waitForFunction(() => window.__xiaoxiPetLiving?.engine?.getSnapshot?.().patrolState === 'walk', null, { timeout: 15000 })
    const statePrefix = 'walk_'
    const log = await sample(page, 900)
    const analyzed = framesFromLog(log, m, statePrefix)
    const visible = await visiblePixels(page)
    await shot(page, `${outfit}-walk`)
    check(analyzed.keys.every((k) => /^walk_[lr]_[1-4]$/.test(k)), `${outfit}:walk-frames`, analyzed.keys)
    check(analyzed.keys.length === 4, `${outfit}:walk-four-frames`, analyzed.keys)
    check(analyzed.sources.every((s) => !LEGACY_RIG.test(s)), `${outfit}:walk-legacy`, analyzed.sources)
    check(visible > 100, `${outfit}:walk-visible`, visible)
    entry.walk = { ...analyzed, visible }

    // 拖拽：按下 180ms（抓起）→ 向左快速拖（左晃）→ 向右快速拖（右晃）→ 停住（悬停）
    const box = await page.locator('.xiaoxi-fab').boundingBox()
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.waitForTimeout(180)
    await page.evaluate(() => { window.__drawLog = [] })
    await page.mouse.move(cx - 160, cy - 60, { steps: 6 })
    await page.waitForTimeout(60)
    await page.mouse.move(cx + 160, cy - 60, { steps: 6 })
    await page.waitForTimeout(60)
    await page.waitForTimeout(260)
    const liftLog = await page.evaluate(() => window.__drawLog.slice())
    const liftVisible = await visiblePixels(page)
    await shot(page, `${outfit}-lifted`)
    await page.mouse.up()
    const liftAnalyzed = framesFromLog(liftLog, m, 'lifted_')
    check(liftAnalyzed.keys.every((k) => /^lifted_[1-4]$/.test(k)), `${outfit}:lifted-frames`, liftAnalyzed.keys)
    check(liftAnalyzed.sources.every((s) => !LEGACY_RIG.test(s)), `${outfit}:lifted-legacy`, liftAnalyzed.sources)
    check(liftVisible > 100, `${outfit}:lifted-visible`, liftVisible)
    entry.lifted = { ...liftAnalyzed, visible: liftVisible }
    await ctx.close()
  }
  report.outfits[outfit] = entry
}

await browser.close()
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2))
const badAssets = Object.entries(report.assets).filter(([, status]) => status !== 200)
console.log('outfits:', Object.keys(report.outfits).join(', '))
console.log('assets:', Object.keys(report.assets).length, 'badAssets:', badAssets.length, 'badResponses:', report.badResponses.length, 'consoleErrors:', report.consoleErrors.length)
for (const [outfit, entry] of Object.entries(report.outfits)) {
  console.log(`  ${outfit}: idle=${entry.idle?.keys.join('|')} walk=${entry.walk?.keys.join('|')} lifted=${entry.lifted?.keys.join('|')}`)
}
console.log('failedChecks:', report.failedChecks.length, JSON.stringify(report.failedChecks, null, 1))
console.log('ALL_OK:', badAssets.length === 0 && report.badResponses.length === 0 && report.consoleErrors.length === 0 && report.failedChecks.length === 0)
