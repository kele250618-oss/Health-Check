import { chromium } from '../../../tests/e2e/node_modules/playwright-core/index.mjs'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'

const ROOT = 'C:/Users/ASUS/Desktop/Health Check'
const OUT = `${ROOT}/docs/evidence/xiaoxi-walk-freq-20270101`
mkdirSync(`${OUT}/verify-shots`, { recursive: true })
const BASE = process.env.XIAOXI_BASE || 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const CASES = [
  { pack: 'sport', wardrobe: 'sport' },
  { pack: 'training', wardrobe: 'casual' },
  { pack: 'review', wardrobe: 'study' },
  { pack: 'rest', wardrobe: 'rest' },
]

const manifests = Object.fromEntries(CASES.map(({ pack }) => [pack, JSON.parse(readFileSync(`${ROOT}/frontend/public/assets/outfits/${pack}/manifest.json`, 'utf8'))]))
function frameInfo(pack, sx, sy, sw, sh) {
  if (sw !== 200 || sh !== 200) return { key: `other:${sw}x${sh}`, col: null, row: null }
  const col = Math.round(sx / 200)
  const row = Math.round(sy / 200)
  const m = manifests[pack]
  const entry = Object.entries(m.frames).find(([, v]) => v.col === col && v.row === row)
  return { key: entry?.[0] ?? `${col},${row}`, col, row }
}
const median = (arr) => {
  const a = arr.filter(Number.isFinite).slice().sort((x, y) => x - y)
  return a.length ? a[Math.floor(a.length / 2)] : null
}
const mean = (arr) => {
  const a = arr.filter(Number.isFinite)
  return a.length ? a.reduce((s, v) => s + v, 0) / a.length : null
}
const spread = (arr) => {
  const a = arr.filter(Number.isFinite)
  return a.length ? Math.max(...a) - Math.min(...a) : null
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { generatedAt: new Date().toISOString(), edge: EDGE, checks: {}, cases: {} }
let pass = 0
let fail = 0
function record(name, ok, detail) {
  report.checks[name] = { ok: Boolean(ok), detail }
  if (ok) pass += 1
  else fail += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`, JSON.stringify(detail))
}

for (const { pack, wardrobe } of CASES) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
  const page = await context.newPage()
  const errors = []
  const assetRequests = []
  page.on('request', (req) => {
    const path = new URL(req.url()).pathname
    if (path.includes('/characters/xiaoxi/actions/') || path.includes('/assets/outfits/')) assetRequests.push(path)
  })
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console:' + m.text().slice(0, 200)) })
  page.on('pageerror', (e) => errors.push('pageerror:' + String(e).slice(0, 200)))
  await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
    if (route.request().resourceType() === 'eventsource') return route.fulfill({ status: 204 })
    const path = new URL(route.request().url()).pathname
    const json = path.endsWith('/me')
      ? { id: 777, role: 'STUDENT', login: 'pet_fixture', displayName: '虚构学生', mustChangePassword: false }
      : path.endsWith('/csrf')
        ? { token: 'fixture', headerName: 'X-XSRF-TOKEN' }
        : path.endsWith('/assistant/status')
          ? { enabled: true, aiEnabled: true, modelMode: 'GLOBAL', modelLabel: 'Fixture', reason: null }
          : path.endsWith('/pet/state')
            ? { persisted: false, intimacy: 0 }
            : path.endsWith('/daily-summary')
              ? { consents: {}, training3d: {}, diet3d: {}, todaySessions: [], notices: [], unreadNotifications: 0 }
              : path.endsWith('/weather')
                ? { degraded: true, source: 'DEMO', demo: true }
                : []
    return route.fulfill({ json })
  })
  await page.addInitScript(({ wardrobe }) => {
    localStorage.setItem('xiaoxi.pet.patrol.v1', 'on')
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', wardrobe)
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
    window.__draws = []
    const visibleCanvas = (canvas) => (canvas?.className || '').includes('xiaoxi-rig-canvas')
    const origDraw = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      if (visibleCanvas(this.canvas)) {
        const img = args[0]
        const [sx, sy, sw, sh, dx, dy, dw, dh] = args.length >= 9 ? args.slice(1, 9) : [0, 0, img?.width ?? 0, img?.height ?? 0, args[1], args[2], args[3], args[4]]
        if (sw === 200 && sh === 200) {
          const m = this.getTransform()
          const dpr = window.devicePixelRatio || 1
          window.__draws.push({
            t: performance.now(),
            sx, sy, sw, sh,
            topY: (m.f + m.d * dy) / dpr,
            cx: (m.e + m.a * (dx + dw / 2)) / dpr,
          })
        }
      }
      return origDraw.apply(this, args)
    }
  }, { wardrobe })

  await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
  const close = page.locator('.xiaoxi-greeting__close').first()
  if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
  await page.mouse.move(5, 5)
  await page.waitForTimeout(900)
  await page.evaluate(() => {
    let el = document.querySelector('.xiaoxi-root')
    let inst = el?.__vueParentComponent
    let guard = 0
    while (inst && guard++ < 40) {
      if (inst.setupState?.pet && typeof inst.setupState.pet.setPatrolPreference === 'function') break
      inst = inst.parent
    }
    window.__findPet = () => inst?.setupState?.pet ?? null
  })
  await page.evaluate(() => {
    const p = window.__findPet()
    p.setPatrolPreference(true)
    if (p.framePreset) p.framePreset.value = 'auto'
    const b = p.patrolBounds.value
    p.setPatrolAnchor(Math.round((b.minX + b.maxX) / 2))
  })
  await page.waitForFunction(() => window.__findPet()?.patrolState?.value === 'walk', null, { timeout: 16000, polling: 16 })
  await page.waitForTimeout(500)

  async function sampleDirection(label) {
    // 若刚好处于自然停步呼吸期，等自动恢复行走后再采样，避免把停步呆立误判成散步异常。
    await page.waitForFunction(() => {
      const p = window.__findPet()
      return p?.patrolState?.value === 'walk' && p?.patrolIdle?.value === false
    }, null, { timeout: 8000, polling: 16 }).catch(() => {})
    await page.waitForTimeout(180)
    await page.evaluate(() => { window.__draws = [] })
    const sample = await page.evaluate(async () => {
      const log = []
      const start = performance.now()
      while (performance.now() - start < 1450) {
        const p = window.__findPet()
        log.push({
          t: performance.now(),
          state: p?.patrolState?.value,
          frameKey: p?.walkFrameKey?.value,
          walkElapsed: p?.walkElapsedMs?.value,
          dir: p?.direction?.value,
          x: p?.canvasMotion?.patrolX,
        })
        await new Promise(r => requestAnimationFrame(r))
      }
      return log
    })
    const draws = await page.evaluate(() => window.__draws.slice())
    // collapse consecutive draws with same source cell (renderer draws each rAF)
    const seq = []
    for (const d of draws) {
      const fi = frameInfo(pack, d.sx, d.sy, d.sw, d.sh)
      if (!seq.length || seq[seq.length - 1].key !== fi.key || seq[seq.length - 1].row !== fi.row) {
        seq.push({ ...d, ...fi })
      }
    }
    const intervals = seq.slice(1).map((d, i) => d.t - seq[i].t)
    const steadyIntervals = intervals.slice(2)
    const walkSeq = seq.filter((d) => /^walk_[lr]_[1-4]$/.test(d.key))
    const indices = walkSeq.map((d) => Number(d.key.slice(-1)))
    const ordered = indices.length >= 7 && indices.every((v, i) => i === 0 || ((indices[i - 1] % 4) + 1) === v)
    const dirMatched = walkSeq.every((d) => d.key.startsWith(`walk_${sample[Math.min(sample.length - 1, Math.max(0, sample.findIndex(s => s.t >= d.t)))]?.dir === -1 ? 'l' : 'r'}_`))
    const xs = sample.filter((s) => Number.isFinite(s.x))
    const canvasSpeed = walkSeq.length > 6 ? Math.abs(walkSeq[walkSeq.length - 1].cx - walkSeq[0].cx) / ((walkSeq[walkSeq.length - 1].t - walkSeq[0].t) / 1000) : null
    const speed = canvasSpeed
    const tops = walkSeq.map((d) => d.topY)
    const perFrame = mean(steadyIntervals)
    const cycleMs = perFrame * 4
    const perCyclePx = speed != null ? (speed * cycleMs) / 1000 : null
    // per-frame step spacing: 4 frames = 2 steps → px per step = perCyclePx / 2
    const dir = xs.length ? (xs[xs.length - 1].x < xs[0].x ? 'l' : 'r') : null
    const domChanges = []
    let prev = null
    for (const s of sample) {
      if (s.frameKey !== prev) { domChanges.push(s.frameKey); prev = s.frameKey }
    }
    const data = {
      label, dir, dirMatched, frames: seq.slice(0, 14).map((d) => ({ t: Math.round(d.t), key: d.key, topY: Number(d.topY.toFixed(1)), cx: Number(d.cx.toFixed(1)) })),
      intervals: intervals.map((v) => Number(v.toFixed(1))),
      steadyIntervals: steadyIntervals.map((v) => Number(v.toFixed(1))),
      perFrameMs: Number(perFrame.toFixed(1)),
      perFrameSpreadMs: Number(spread(steadyIntervals).toFixed(1)),
      cycleMs: Number(cycleMs.toFixed(1)),
      speedPxPerSec: speed == null ? null : Number(speed.toFixed(1)),
      pxPerCycle: perCyclePx == null ? null : Number(perCyclePx.toFixed(1)),
      pxPerStep: perCyclePx == null ? null : Number((perCyclePx / 2).toFixed(1)),
      topSpreadPx: Number(spread(tops).toFixed(2)),
      ordered,
      domChanges: domChanges.slice(0, 14),
      drawCount: draws.length,
      errors: errors.slice(),
    }
    record(`${pack} ${label} 使用完整 spritesheet 四帧且升序循环`, ordered && walkSeq.length >= 7 && dirMatched && new Set(indices).size === 4, { dir, ordered, dirMatched, keys: data.frames.map(f => f.key) })
    record(`${pack} ${label} 帧间隔均值约 125ms（8fps）`, perFrame >= 120 && perFrame <= 130 && steadyIntervals.every((v) => v >= 100 && v <= 150), { meanMs: data.perFrameMs, minMs: Math.min(...steadyIntervals).toFixed(1), maxMs: Math.max(...steadyIntervals).toFixed(1) })
    record(`${pack} ${label} 脚底基线稳定`, data.topSpreadPx <= 1.2, { topSpreadPx: data.topSpreadPx })
    record(`${pack} ${label} 位移与步频匹配（每周期≈50px / 两步）`, speed >= 95 && speed <= 105 && perCyclePx >= 47 && perCyclePx <= 53, { speed: data.speedPxPerSec, pxPerCycle: data.pxPerCycle, pxPerStep: data.pxPerStep, cycleMs: data.cycleMs })
    record(`${pack} ${label} 无控制台报错`, errors.length === 0, errors.slice(0, 3))
    return data
  }

  // 第一方向：从轨道中央出发
  const first = await sampleDirection('forward')
  report.cases[`${pack}-forward`] = first

  // 第二方向：移到当前行进方向边缘触发触边转身，等待反向 walk 后再采样
  await page.evaluate(() => {
    const p = window.__findPet()
    const b = p.patrolBounds.value
    const dir = p.direction.value
    p.setPatrolAnchor(dir > 0 ? b.maxX - 24 : b.minX + 24)
  })
  const firstDirInt = first.dir === 'l' ? -1 : 1
  const flipped = await page.waitForFunction((d) => {
    const p = window.__findPet()
    return p?.patrolState?.value === 'walk' && p?.direction?.value === d
  }, -firstDirInt, { timeout: 8000, polling: 16 }).then(() => true).catch(() => false)
  record(`${pack} 触边后反向进入 walk`, flipped, { fromDir: first.dir })
  await page.evaluate(() => {
    const p = window.__findPet()
    const b = p.patrolBounds.value
    p.setPatrolAnchor(Math.round((b.minX + b.maxX) / 2))
  })
  await page.waitForTimeout(450)
  const second = await sampleDirection('reverse')
  report.cases[`${pack}-reverse`] = second

  record(`${pack} 普通散步不再请求阶段4补间/起停图集`, !assetRequests.some((p) => /\/actions\/(walk_[lr]_[^/]*inbetween|turn_[^/]*inbetween|start_stop_[^/]*)_?.*\.png$/.test(p)), { staleRequests: assetRequests.filter((p) => /inbetween|start_stop/.test(p)) })
  // 保存一张当前穿搭的实机裁剪图
  const box = await page.locator('.xiaoxi-fab').first().boundingBox().catch(() => null)
  if (box) {
    const clip = { x: Math.max(0, Math.floor(box.x - 30)), y: Math.max(0, Math.floor(box.y - 24)), width: Math.min(1280, Math.ceil(box.width + 60)), height: Math.min(720, Math.ceil(box.height + 40)) }
    await page.screenshot({ path: `${OUT}/verify-shots/${pack}.png`, clip })
  }
  await context.close()
}
await browser.close()
report.summary = { pass, fail, total: pass + fail }
writeFileSync(`${OUT}/verify-report.json`, JSON.stringify(report, null, 2))
console.log(`SUMMARY pass=${pass} fail=${fail}`)
process.exit(fail ? 1 : 0)
