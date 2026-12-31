// 小析 4 套穿搭「拖拽拎起」跨浏览器实机验收（Firefox + WebKit/Safari 内核）：
// 复用三态验收的 drawImage 单元格坐标 hook，反推拖拽期间实际播放的 lifted_* 帧键，
// 并在拖拽结束（鼠标释放）后核对回归地面状态、无旧 rig 串装、资源 0 404、无 console error。
// 说明：Windows 无官方 Safari，WebKit 为 Playwright 官方构建（与 Safari 同引擎）。
import { firefox, webkit } from 'playwright'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'

const OUT = 'C:/Users/ASUS/Desktop/Health Check/docs/evidence/xiaoxi-drag-crossbrowser-20261231'
mkdirSync(OUT, { recursive: true })
const BASE = 'http://127.0.0.1:5173'
const OUTFITS = ['sport', 'casual', 'study', 'rest']
const PACK = { sport: 'sport', casual: 'training', study: 'review', rest: 'rest' }
const LEGACY_RIG = /\/characters\/xiaoxi\/(parts\/|walk\.png)/

const manifests = {}
for (const pack of Object.values(PACK)) {
  manifests[pack] = JSON.parse(readFileSync(`C:/Users/ASUS/Desktop/Health Check/frontend/public/assets/outfits/${pack}/manifest.json`, 'utf-8'))
}

const report = { engines: {}, badResponses: [], consoleErrors: [], failedChecks: [] }

function check(ok, name, detail) {
  if (!ok) report.failedChecks.push({ name, detail })
}

function framesFromLog(pageLog, manifest, prefer) {
  const byPos = new Map()
  for (const [key, pos] of Object.entries(manifest.frames)) {
    const id = `${pos.col * 200},${pos.row * 200}`
    if (!byPos.has(id)) byPos.set(id, [])
    byPos.get(id).push(key)
  }
  const keys = new Set()
  const sources = new Set()
  for (const entry of pageLog) {
    sources.add(entry.label)
    if (LEGACY_RIG.test(entry.label)) continue
    const candidates = byPos.get(`${entry.sx},${entry.sy}`) || []
    const preferred = prefer ? candidates.filter((k) => k.startsWith(prefer)) : []
    for (const key of (preferred.length ? preferred : candidates)) keys.add(key)
  }
  return { keys: [...keys].sort(), sources: [...sources] }
}

async function newPage(browser, outfit, viewport) {
  const ctx = await browser.newContext({ viewport, locale: 'zh-CN' })
  const page = await ctx.newPage()
  await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
    if (route.request().resourceType() === 'eventsource') {
      return route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' },
        body: 'retry: 60000\n\n',
      })
    }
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
    if (res.status() >= 400) report.badResponses.push({ status: res.status(), path, outfit })
  })
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const text = m.text()
    // 本地 fixture 下 EventSource 流由 204 结束属预期，不计入页面错误。
    if (text.includes('/api/v1/notifications/stream')) return
    report.consoleErrors.push({ engine: engineTag, outfit, text: text.slice(0, 180) })
  })
  page.on('pageerror', (e) => report.consoleErrors.push({ engine: engineTag, outfit, text: 'pageerror:' + String(e).slice(0, 180) }))
  await page.addInitScript(({ outfit }) => {
    localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
    localStorage.setItem('xiaoxi.pet.debug.v1', '1')
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', outfit)
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
    const orig = CanvasRenderingContext2D.prototype.drawImage
    window.__drawLog = []
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      if (this.canvas?.classList?.contains('xiaoxi-rig-canvas')) {
        const src = args[0]
        const label = src?.currentSrc || src?.src || (src?.width ? `Bitmap:${src.width}x${src.height}` : 'unknown')
        window.__drawLog.push({ t: Math.round(performance.now()), label, sx: args[1], sy: args[2], sw: args[3], sh: args[4] })
        if (window.__drawLog.length > 900) window.__drawLog.shift()
      }
      return orig.apply(this, args)
    }
  }, { outfit })
  return { ctx, page }
}

let engineTag = ''

async function openAndWait(browser, pack, viewport) {
  const outfit = OUTFITS.find((o) => PACK[o] === pack)
  const { ctx, page } = await newPage(browser, outfit, viewport)
  await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
  const close = page.locator('.xiaoxi-greeting__close').first()
  if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
  await page.waitForFunction(() => window.__drawLog && window.__drawLog.length > 5, null, { timeout: 20000 })
  await page.waitForTimeout(500)
  return { ctx, page }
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
  // boundingBox 为视口坐标，clip 为文档坐标：补上页面滚动偏移
  const { scrollX = 0, scrollY = 0 } = await page.evaluate(() => ({ scrollX: window.scrollX, scrollY: window.scrollY }))
  await page.screenshot({
    path: `${OUT}/${name}.png`,
    clip: { x: Math.max(0, fab.x + scrollX - 70), y: Math.max(0, fab.y + scrollY - 70), width: Math.min(1280, fab.width + 140), height: Math.min(720, fab.height + 140) },
  })
}

// 拖拽剧本：按住抓起 → 左甩（lifted 左晃段）→ 右甩（右晃段）→ 停住（悬停帧）→ 释放（回地面）
// 注意：光标必须始终留在视口内——FAB 停靠右下角，右甩若超出视口宽度，
// Playwright Firefox 将无法在视口外坐标派发 pointerup（引擎差异，非应用缺陷）。
async function dragScenario(page, m, outfit, tag) {
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  const vw = await page.evaluate(() => window.innerWidth)
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  const swingLeftX = Math.max(cx - 160, 24)
  const swingRightX = Math.min(cx - 40, vw - 24) // 向右回甩（速度为正）但保持在视口内
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.waitForTimeout(180)
  await page.evaluate(() => { window.__drawLog = [] })
  await page.mouse.move(swingLeftX, cy - 40, { steps: 6 })
  await page.waitForTimeout(60)
  await page.mouse.move(swingRightX, cy - 40, { steps: 6 })
  await page.waitForTimeout(60)
  await page.waitForTimeout(260)
  const liftLog = await page.evaluate(() => window.__drawLog.slice())
  const liftVisible = await visiblePixels(page)
  await shot(page, `${outfit}-${tag}-lifted`)
  await page.mouse.up()
  // 松手后按重力平滑落地（高差越大下落越久）：等待 lifted 状态真正结束，再采集落地后的地面帧。
  await page.waitForFunction(() => {
    const fab = document.querySelector('.xiaoxi-fab')
    return fab && fab.getAttribute('data-lifted') === 'false' && fab.getAttribute('data-lift-falling') === 'false'
  }, null, { timeout: 4000 })
  await page.waitForTimeout(160)
  await page.evaluate(() => { window.__drawLog = [] })
  await page.waitForTimeout(320)
  const afterLog = await page.evaluate(() => window.__drawLog.slice())
  const afterVisible = await visiblePixels(page)
  await shot(page, `${outfit}-${tag}-after-release`)
  const lift = framesFromLog(liftLog, m, 'lifted_')
  const after = framesFromLog(afterLog, m)
  // 拖拽期间必须播满 lifted_1..4；非 lifted 键只允许来自与 idle 共用正面单元格的键
  //（casual/study/rest 的 idle_1..4 与 turn_front/turn_l2r_3/turn_r2l_3 同格，逆映射无法区分）。
  const SHARED_FRONT = ['idle_1', 'idle_2', 'idle_3', 'idle_4', 'turn_front', 'turn_l2r_3', 'turn_r2l_3']
  // 采样窗口在按住 180ms 后才开始（此时已清空 drawLog），抓起帧 lifted_1 可能已播完；
  // 因此要求左右晃与悬停帧（lifted_2/3/4）必须出现，lifted_1 允许因采样起点缺席。
  const liftKeys = lift.keys.filter((k) => k.startsWith('lifted_'))
  const swingKeys = ['lifted_2', 'lifted_3', 'lifted_4']
  const foreign = lift.keys.filter((k) => !k.startsWith('lifted_') && !SHARED_FRONT.includes(k))
  check(swingKeys.every((k) => liftKeys.includes(k)), `${tag}:${outfit}:lifted-frames`, { liftKeys, foreign })
  check(foreign.length === 0, `${tag}:${outfit}:lifted-foreign`, foreign)
  check(lift.sources.every((s) => !LEGACY_RIG.test(s)), `${tag}:${outfit}:lifted-legacy`, lift.sources)
  check(liftVisible > 100, `${tag}:${outfit}:lifted-visible`, liftVisible)
  check(afterVisible > 100, `${tag}:${outfit}:after-visible`, afterVisible)
  // 落地后必须回到地面状态：允许 idle 与共用正面格键；不允许再出现悬空晃动帧 lifted_2/3/4
  //（lifted_1 为重力落地过渡帧，落地边界可能再画一次，属预期）。
  const airborne = after.keys.filter((k) => ['lifted_2', 'lifted_3', 'lifted_4'].includes(k))
  check(after.keys.some((k) => k.startsWith('idle_')) && airborne.length === 0, `${tag}:${outfit}:release-back-ground`, { after: after.keys, airborne })
  return { lifted: liftKeys, liftedVisible: liftVisible, afterRelease: after.keys.slice(0, 6), afterVisible }
}

const ENGINES = [
  { tag: 'firefox', launcher: firefox, viewport: { width: 1280, height: 720 } },
  { tag: 'webkit', launcher: webkit, viewport: { width: 1280, height: 720 } },
]

for (const { tag, launcher, viewport } of ENGINES) {
  engineTag = tag
  const engineEntry = { outfits: {} }
  let browser
  try {
    browser = await launcher.launch({ headless: true })
  } catch (e) {
    report.failedChecks.push({ name: `${tag}:launch`, detail: String(e).slice(0, 300) })
    report.engines[tag] = { launchError: String(e).slice(0, 300) }
    continue
  }
  for (const outfit of OUTFITS) {
    const pack = PACK[outfit]
    const m = manifests[pack]
    // 清单层拖拽统一断言（两引擎共用）
    check(m.animations.lifted.frames.length === 4 && m.animations.lifted.fps === 8, `${tag}:${pack}:lifted-manifest`, m.animations.lifted)
    check(m.anchors?.lifted?.x === 0.5 && m.anchors?.lifted?.y === 0.14, `${tag}:${pack}:lifted-anchor`, m.anchors)
    const { ctx, page } = await openAndWait(browser, pack, viewport)
    engineEntry.outfits[outfit] = await dragScenario(page, m, outfit, tag)
    await ctx.close()
  }
  await browser.close()
  report.engines[tag] = engineEntry
}

writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2))
const badAssets = report.badResponses.filter((r) => r.path.startsWith('/assets/outfits/'))
console.log('engines:', Object.keys(report.engines).join(', '))
for (const [tag, e] of Object.entries(report.engines)) {
  if (e.launchError) { console.log(`  ${tag}: LAUNCH ERROR ${e.launchError}`); continue }
  for (const [outfit, d] of Object.entries(e.outfits)) {
    console.log(`  ${tag}/${outfit}: lifted=${d.lifted.join('|')} visible=${d.liftedVisible} after=${d.afterRelease.join('|')} visibleAfter=${d.afterVisible}`)
  }
}
console.log('badAssets:', badAssets.length, 'badResponses:', report.badResponses.length, 'consoleErrors:', report.consoleErrors.length)
console.log('failedChecks:', report.failedChecks.length, JSON.stringify(report.failedChecks, null, 1))
console.log('ALL_OK:', badAssets.length === 0 && report.badResponses.length === 0 && report.consoleErrors.length === 0 && report.failedChecks.length === 0)
