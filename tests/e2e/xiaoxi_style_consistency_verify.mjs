// 小析画风/尺寸一致性校验：真实浏览器内测量 idle 与全部行动流首帧的
// 画布实际可见内容（alpha>0 像素包围盒），对比初始待机模型的身高/宽度。
// 判定标准：站立帧可见身高与 idle 偏差 ≤1.5%（脚底均贴同一地面基线）。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = 'C:/Users/ASUS/Desktop/Health Check/docs/evidence/xiaoxi-action-flow-20261231'
mkdirSync(`${OUT}/style-consistency`, { recursive: true })
const BASE = process.env.XIAOXI_BASE || 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { visualSize: null, dpr: null, states: {}, consoleErrors: [] }

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
const page = await ctx.newPage()
await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
  if (route.request().resourceType() === 'eventsource') return route.fulfill({ status: 204 })
  const path = new URL(route.request().url()).pathname
  const json = path.endsWith('/me')
    ? { id: 777, role: 'STUDENT', login: 'pet_fixture', displayName: '虚构学生', mustChangePassword: false }
    : path.endsWith('/csrf')
      ? { token: 'fixture', headerName: 'X-XSRF-TOKEN' }
      : path.endsWith('/assistant/status')
        ? { enabled: true }
        : path.endsWith('/pet/state')
          ? { persisted: false, intimacy: 0 }
          : path.endsWith('/daily-summary')
            ? { consents: {}, training3d: {}, diet3d: {}, todaySessions: [], notices: [], unreadNotifications: 0 }
            : path.endsWith('/weather')
              ? { degraded: true, source: 'DEMO', demo: true }
              : []
  return route.fulfill({ json })
})
page.on('console', (m) => {
  if (m.type() === 'error') report.consoleErrors.push(m.text().slice(0, 200))
})
page.on('pageerror', (e) => report.consoleErrors.push('pageerror:' + String(e).slice(0, 200)))

await page.addInitScript(() => {
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
  localStorage.setItem('xiaoxi.pet.debug.v1', '1')
  localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'sport')
  localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
})

const assetWaits = [
  '/assets/outfits/sport/spritesheet_all.png',
  '/characters/xiaoxi/actions/neutral_wave_4f.png',
  '/characters/xiaoxi/actions/happy_4f.png',
  '/characters/xiaoxi/actions/angry_pout_4f.png',
  '/characters/xiaoxi/actions/sad_4f.png',
  '/characters/xiaoxi/actions/wave_sport_8f.png',
  '/characters/xiaoxi/actions/cheer_8f.png',
].map((part) => page.waitForResponse((r) => r.url().includes(part) && r.status() === 200, { timeout: 20000 }))

await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
const close = page.locator('.xiaoxi-greeting__close').first()
if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
await Promise.all(assetWaits)
await page.waitForTimeout(1200)

// 在目标画布上按 alpha 通道测量可见内容包围盒（物理像素）。
const measure = () => page.evaluate(() => {
  const canvases = [...document.querySelectorAll('canvas.xiaoxi-rig-canvas')]
  let best = null
  for (const cv of canvases) {
    const w = cv.width, h = cv.height
    if (!w || !h || w < 50 || h < 50) continue
    const ctx2 = cv.getContext('2d')
    if (!ctx2) continue
    let data
    try { data = ctx2.getImageData(0, 0, w, h).data } catch { continue }
    let minX = w, minY = h, maxX = -1, maxY = -1
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 8) {
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }
    if (maxX < 0) continue
    const area = (maxX - minX + 1) * (maxY - minY + 1)
    if (!best || area > best.area) best = { w, h, minX, minY, maxX, maxY, width: maxX - minX + 1, height: maxY - minY + 1, area, dpr: w / cv.clientWidth }
  }
  return best
})

// 等待画面稳定后先测 idle（安静陪伴基准态）。
// idle 有轻微呼吸起伏（±2px 相位差），单次采样会被相位噪声污染：
// 覆盖一个呼吸周期多次采样，取可见身高的最大值（站直基准）。
await page.waitForTimeout(600)
let idleMeasure = null
let idleMaxHeight = -1
for (let i = 0; i < 12; i += 1) {
  const m = await measure()
  if (m && m.height > idleMaxHeight) {
    idleMaxHeight = m.height
    idleMeasure = m
  }
  await page.waitForTimeout(100)
}
if (!idleMeasure) throw new Error('idle canvas content not found')
{
  const fab0 = await page.locator('.xiaoxi-fab').boundingBox()
  if (fab0) {
    await page.screenshot({
      path: `${OUT}/style-consistency/idle.png`,
      clip: { x: Math.max(0, fab0.x - 100), y: Math.max(0, fab0.y - 130), width: Math.min(1280, fab0.width + 200), height: Math.min(720, fab0.height + 220) },
    })
  }
}
report.visualSize = await page.evaluate(() => {
  const flow = window.__XIAOXI_ACTION_FLOW__
  return flow ? flow.snapshot() : null
})
report.dpr = idleMeasure.dpr
report.states.idle = idleMeasure

// 逐个行动流：播放 → 首帧（等 ~90ms，落在 f0 内）→ 测量 → 截图 → stop
const flows = [
  ['neutral_wave', 90],
  ['happy', 80],
  ['angry_pout', 90],
  ['sad', 110],
  ['wave', 60],
  ['cheer', 60],
]
for (const [id, waitMs] of flows) {
  const started = await page.evaluate((flowId) => window.__XIAOXI_ACTION_FLOW__.play(flowId), id)
  await page.waitForTimeout(waitMs)
  const m = await measure()
  const fab = await page.locator('.xiaoxi-fab').boundingBox()
  if (fab) {
    await page.screenshot({
      path: `${OUT}/style-consistency/${id}-f0.png`,
      clip: { x: Math.max(0, fab.x - 100), y: Math.max(0, fab.y - 130), width: Math.min(1280, fab.width + 200), height: Math.min(720, fab.height + 220) },
    })
  }
  await page.evaluate(() => window.__XIAOXI_ACTION_FLOW__.stop())
  await page.waitForTimeout(450)
  report.states[id] = { started, ...m }
}

await browser.close()

// 相对 idle 的偏差（同地面基线、同阴影补偿：全部状态都含同规格贴地阴影，直接比包围盒即可）
const idle = report.states.idle
report.comparison = {}
for (const [id, m] of Object.entries(report.states)) {
  if (id === 'idle' || !m || !m.width) continue
  report.comparison[id] = {
    heightRatio: +(m.height / idle.height).toFixed(4),
    widthRatio: +(m.width / idle.width).toFixed(4),
  }
}
writeFileSync(`${OUT}/style-consistency/report.json`, JSON.stringify(report, null, 2))
console.log(JSON.stringify({ comparison: report.comparison, dpr: report.dpr, consoleErrors: report.consoleErrors }, null, 2))
