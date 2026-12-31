// 小析摸摸头（headpat）无头浏览器校验：
// 1) 触碰/悬停桌宠绝不能触发摸头（blinkSignal 仅 pat() 通道递增）——悬停后 2.4s 内画布不得出现摸头帧；
// 2) 双击摸头正常播放 16 帧，且站立帧可见身高与 idle 一致（逐穿搭 visualHeightRatio 补偿）；
// 3) wave 行动流回归：与 idle 身高比 ≈ 1.0088。
// 判定：hoverMaxHeight ≤ idle×1.05；patMaxHeight ≥ idle×1.10；patMinHeight ≤ idle×1.04（站立帧无缩小）；
//       pat 结束回 idle（|height/idle − 1| ≤ 0.015）；wave f0 与 idle 偏差 ≤1.5%。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = 'C:/Users/ASUS/Desktop/Health Check/docs/evidence/xiaoxi-action-flow-20261231'
mkdirSync(`${OUT}/headpat-verify`, { recursive: true })
const BASE = process.env.XIAOXI_BASE || 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { dpr: null, idle: null, hover: {}, pat: {}, wave: null, assets: {}, consoleErrors: [], checks: {} }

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
page.on('response', (r) => {
  const url = r.url()
  if (url.includes('/characters/xiaoxi/headpats/')) report.assets[url.split('/').pop()] = r.status()
})

await page.addInitScript(() => {
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
  localStorage.setItem('xiaoxi.pet.debug.v1', '1')
  localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'sport')
  localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
})

const assetWaits = [
  '/assets/outfits/sport/spritesheet_all.png',
  '/characters/xiaoxi/headpats/headpat_sport.png',
  '/characters/xiaoxi/actions/wave_sport_8f.png',
].map((part) => page.waitForResponse((r) => r.url().includes(part) && r.status() === 200, { timeout: 20000 }))

await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
const close = page.locator('.xiaoxi-greeting__close').first()
if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
await Promise.all(assetWaits)
await page.waitForTimeout(1200)

// 桌宠画布可见内容包围盒（alpha>0，物理像素）。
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

// idle 基准：呼吸 ±2px 相位噪声 → 12 次采样取站立最高帧。
await page.waitForTimeout(600)
let idleMeasure = null
let idleMax = -1
for (let i = 0; i < 12; i += 1) {
  const m = await measure()
  if (m && m.height > idleMax) { idleMax = m.height; idleMeasure = m }
  await page.waitForTimeout(100)
}
if (!idleMeasure) throw new Error('idle canvas content not found')
report.idle = idleMeasure
report.dpr = idleMeasure.dpr
const idleH = idleMeasure.height

const fab = page.locator('.xiaoxi-fab').first()
const shot = (name) => page.screenshot({
  path: `${OUT}/headpat-verify/${name}.png`,
  clip: { x: Math.max(0, idleMeasure.minX - 40), y: Math.max(0, idleMeasure.minY - 40), width: idleMeasure.width + 80, height: idleMeasure.height + 90 },
})

// ---- 1) 触碰/悬停：不得触发摸头（修前 hover→triggerBlink→摸头雪碧图）。
await fab.hover().catch(() => {})
const hoverHeights = []
for (let i = 0; i < 24; i += 1) {
  const m = await measure()
  if (m) hoverHeights.push(m.height)
  await page.waitForTimeout(100)
}
report.hover = { samples: hoverHeights.length, max: Math.max(...hoverHeights), min: Math.min(...hoverHeights) }
report.checks.hoverNoHeadpat = Math.max(...hoverHeights) <= idleH * 1.05

// ---- 2) 双击摸头：播放 16 帧且站立帧身高 = idle（逐穿搭比例补偿）。
await page.mouse.move(10, 10)
await page.waitForTimeout(400)
const patBox = await fab.boundingBox()
await page.mouse.dblclick(patBox.x + patBox.width / 2, patBox.y + patBox.height / 2)
const patHeights = []
let patShotTaken = false
for (let i = 0; i < 26; i += 1) {
  const m = await measure()
  if (m) {
    patHeights.push(m.height)
    // 摸头中段帧（手在头顶上方，明显更高）截图存证
    if (!patShotTaken && m.height > idleH * 1.08) { await shot('headpat-mid'); patShotTaken = true }
  }
  await page.waitForTimeout(100)
}
// 播完回 idle 的收尾高度
await page.waitForTimeout(300)
const afterPat = await measure()
report.pat = {
  samples: patHeights.length,
  max: Math.max(...patHeights),
  min: Math.min(...patHeights),
  after: afterPat ? afterPat.height : null,
}
report.checks.patPlayed = Math.max(...patHeights) >= idleH * 1.1
report.checks.patStandingMatchesIdle = Math.min(...patHeights) <= idleH * 1.04
report.checks.patReturnsToIdle = afterPat ? Math.abs(afterPat.height / idleH - 1) <= 0.015 : false

// ---- 3) wave 行动流回归：f0 身高与 idle 偏差 ≤1.5%。
await page.waitForTimeout(400)
await page.evaluate(() => window.__XIAOXI_ACTION_FLOW__.play('wave'))
await page.waitForTimeout(120)
const waveM = await measure()
await page.evaluate(() => window.__XIAOXI_ACTION_FLOW__.stop())
report.wave = waveM
report.checks.waveMatchesIdle = waveM ? Math.abs(waveM.height / idleH - 1) <= 0.015 : false

await shot('final-idle')
await browser.close()

const allOk =
  report.checks.hoverNoHeadpat &&
  report.checks.patPlayed &&
  report.checks.patStandingMatchesIdle &&
  report.checks.patReturnsToIdle &&
  report.checks.waveMatchesIdle &&
  Object.values(report.assets).every((s) => s === 200) &&
  report.consoleErrors.length === 0
writeFileSync(`${OUT}/headpat-verify/report.json`, JSON.stringify({ allOk, ...report }, null, 2))
console.log(JSON.stringify({ allOk, checks: report.checks, idleH, hover: report.hover, pat: report.pat, wave: report.wave && report.wave.height, assets: report.assets, consoleErrors: report.consoleErrors }, null, 2))
process.exit(allOk ? 0 : 1)
