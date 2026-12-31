// 小析「摸摸头按钮」无头浏览器校验：
// 互动卡里的「摸摸头」按钮（.xiaoxi-companion__action[data-topic="pet"]）点击后必须走
// 独立 headpat 通道（blinkSignal → 16 帧摸摸头雪碧图），而不是旧版 react/happy → cheer（举花球）。
// 判定：
//   1) 点击后行动流状态机保持 idle（不进入 cheer/wave，否则是花球/招手抢占）；
//   2) 画布中段出现明显高于 idle 的摸头帧（手在头顶），且播完回 idle；
//   3) 0 console error。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = 'C:/Users/ASUS/Desktop/Health Check/docs/evidence/xiaoxi-action-flow-20261231'
mkdirSync(`${OUT}/headpat-button-verify`, { recursive: true })
const BASE = process.env.XIAOXI_BASE || 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { dpr: null, idle: null, pat: {}, actionStateDuring: [], assets: {}, consoleErrors: [], checks: {} }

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
page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text().slice(0, 200)) })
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
  '/characters/xiaoxi/headpats/headpat_sport.png',
].map((part) => page.waitForResponse((r) => r.url().includes(part) && r.status() === 200, { timeout: 20000 }))

await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
const close = page.locator('.xiaoxi-greeting__close').first()
if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
await Promise.all(assetWaits)
await page.waitForTimeout(1200)

// 画布可见内容包围盒（alpha>0，物理像素）。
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

// 行动流状态机快照（idle / neutral_wave / happy / angry_pout / sad / wave / cheer）。
const actionSnapshot = () => page.evaluate(() => {
  const s = window.__XIAOXI_ACTION_FLOW__?.snapshot?.()
  return s ? { state: s.state, playing: s.playing, active: s.active } : null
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

// 打开互动卡（问候气泡底部的「互动与换装」展开）以露出「摸摸头」按钮。
const moreBtn = page.locator('[data-testid="xiaoxi-greeting-more"]').first()
if (await moreBtn.isVisible().catch(() => false)) {
  await moreBtn.click().catch(() => {})
  await page.waitForTimeout(300)
}
const patButton = page.locator('.xiaoxi-companion__action[data-topic="pet"]').first()
if (!(await patButton.isVisible().catch(() => false))) {
  // 兜底：互动卡可能藏在问候气泡内，直接通过 DOM 点击
  await page.evaluate(() => {
    const el = document.querySelector('.xiaoxi-companion__action[data-topic="pet"]')
    if (el) el.click()
  })
}

// 点击「摸摸头」按钮并采样 2.2s（覆盖 16 帧 × 8fps = 2s 播放 + 回 idle）。
await patButton.click().catch(() => {})
const patHeights = []
const actionStates = []
let patShotTaken = false
for (let i = 0; i < 24; i += 1) {
  const m = await measure()
  if (m) {
    patHeights.push(m.height)
    if (!patShotTaken && m.height > idleH * 1.08) {
      await page.screenshot({
        path: `${OUT}/headpat-button-verify/headpat-button-mid.png`,
        clip: { x: Math.max(0, m.minX - 40), y: Math.max(0, m.minY - 40), width: m.width + 80, height: m.height + 90 },
      })
      patShotTaken = true
    }
  }
  const snap = await actionSnapshot()
  actionStates.push(snap?.state ?? null)
  await page.waitForTimeout(100)
}
await page.waitForTimeout(300)
const afterPat = await measure()

report.pat = {
  samples: patHeights.length,
  max: Math.max(...patHeights),
  min: Math.min(...patHeights),
  after: afterPat ? afterPat.height : null,
}
report.actionStateDuring = actionStates

// 判定：
// 1) 行动流状态机全程保持 idle（不进入 cheer/wave → 未被花球/招手抢占）。
report.checks.actionStaysIdle = actionStates.every((s) => s === 'idle' || s === null)
// 2) 出现明显高于 idle 的摸头中段帧（手在头顶），且播完回 idle。
report.checks.patPlayed = Math.max(...patHeights) >= idleH * 1.1
report.checks.patReturnsToIdle = afterPat ? Math.abs(afterPat.height / idleH - 1) <= 0.02 : false

await browser.close()

const allOk =
  report.checks.actionStaysIdle &&
  report.checks.patPlayed &&
  report.checks.patReturnsToIdle &&
  Object.values(report.assets).every((s) => s === 200) &&
  report.consoleErrors.length === 0
writeFileSync(`${OUT}/headpat-button-verify/report.json`, JSON.stringify({ allOk, ...report }, null, 2))
console.log(JSON.stringify({
  allOk,
  checks: report.checks,
  idleH,
  pat: report.pat,
  actionStateDuring: actionStates,
  assets: report.assets,
  consoleErrors: report.consoleErrors,
}, null, 2))
process.exit(allOk ? 0 : 1)
