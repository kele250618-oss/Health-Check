// 小析休息/睡觉模式 8 帧雪碧图实机验收（Edge headless + Vite dev + mock API）：
// 1. 右键菜单开启「休息模式」：验证入睡过渡 0→1→2→3→4（约 520ms/帧）自动进入熟睡循环 5→6→7（约 800ms/帧）；
// 2. 关闭休息模式：验证唤醒回退 4→3→2→1→0（约 250ms/帧）后切回穿搭精灵图；
// 3. 快速重复开关：验证不叠加动画、重新从第 0 帧开始；
// 4. 帧间绘制矩形恒定、整数像素、源单元格严格 336×378（无白边/缩放抖动）。
// 说明：固定睡眠 8 帧雪碧图是休息装专属素材（与 /assets/outfits/rest 同款服装/画风），
// 因此本脚本使用 rest 穿搭；其他穿搭的休息/睡眠由当前穿搭程序化姿态绘制，不使用本雪碧图。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = 'C:/Users/ASUS/Desktop/Health Check/docs/evidence/xiaoxi-sleep-20261231'
mkdirSync(OUT, { recursive: true })
const BASE = process.env.XIAOXI_BASE || 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const mean = (arr) => arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length)

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { checks: {}, frames: {}, badResponses: [], consoleErrors: [], requests: [] }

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
  if (path.includes('/assets/sleep/') || path.endsWith('xiaoxi_sleep_sheet.png')) report.requests.push({ path, status: res.status() })
  if (res.status() >= 400) report.badResponses.push({ status: res.status(), path })
})
page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text().slice(0, 240)) })
page.on('pageerror', (e) => report.consoleErrors.push('pageerror:' + String(e).slice(0, 240)))
await page.addInitScript(() => {
  localStorage.clear()
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
  localStorage.setItem('xiaoxi.pet.debug.v1', '1')
  localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'rest')
  localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
  const orig = CanvasRenderingContext2D.prototype.drawImage
  window.__sleepDraws = []
  CanvasRenderingContext2D.prototype.drawImage = function (...args) {
    if (this.canvas?.classList?.contains('xiaoxi-rig-canvas')) {
      const src = args[0]
      const label = src?.currentSrc || src?.src || (src?.width ? `Bitmap:${src.width}x${src.height}` : 'unknown')
      const entry = { t: performance.now(), label }
      if (args.length >= 9) {
        entry.sx = args.length === 9 ? args[1] : args[2]
        entry.sy = args.length === 9 ? args[2] : args[3]
        entry.sw = args.length === 9 ? args[3] : args[4]
        entry.sh = args.length === 9 ? args[4] : args[5]
        if (args.length === 9) {
          entry.dx = args[5]; entry.dy = args[6]; entry.dw = args[7]; entry.dh = args[8]
        } else {
          entry.dx = args[5]; entry.dy = args[6]; entry.dw = args[8]; entry.dh = args[9]
        }
      }
      window.__sleepDraws.push(entry)
      if (window.__sleepDraws.length > 4000) window.__sleepDraws.splice(0, 2000)
    }
    return orig.apply(this, args)
  }
})
const sleepResp = page
  .waitForResponse((r) => r.url().includes('/assets/sleep/rest/xiaoxi_sleep_sheet.png') && r.status() === 200, { timeout: 20000 })
  .catch(() => null)
await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
const close = page.locator('.xiaoxi-greeting__close').first()
if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
await page.waitForResponse((r) => r.url().includes('/assets/outfits/rest/spritesheet_all.png') && r.status() === 200, { timeout: 20000 })
await sleepResp
await page.waitForTimeout(900)

async function rightClickMenu(action) {
  await page.keyboard.press('Escape').catch(() => {})
  await page.waitForTimeout(100)
  let opened = false
  for (let i = 0; i < 4 && !opened; i++) {
    const box = await page.locator('.xiaoxi-fab').boundingBox()
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })
    try {
      await page.locator('.xiaoxi-pet-menu').waitFor({ state: 'visible', timeout: 1200 })
      opened = true
    } catch {
      await page.waitForTimeout(100)
    }
  }
  if (!opened) throw new Error(`右键菜单未打开：${action}`)
  await page.locator(`.xiaoxi-pet-menu__item[data-action="${action}"]`).click()
  await page.waitForTimeout(90)
}

/** 从 draw 日志里提取睡觉帧变化序列（相邻相同帧合并）。 */
function extractSleepTimeline(draws) {
  const timeline = []
  for (const d of draws) {
    if (d.label !== 'Bitmap:1344x756' || d.sw !== 336 || d.sh !== 378) continue
    const frame = Math.round(d.sy / 378) * 4 + Math.round(d.sx / 336)
    const last = timeline[timeline.length - 1]
    if (!last || last.frame !== frame) timeline.push({ frame, t: d.t, rect: [d.dx, d.dy, d.dw, d.dh] })
  }
  return timeline
}
function dwell(timeline) {
  return timeline.map((item, i) => {
    const next = timeline[i + 1]
    return next ? Math.round(next.t - item.t) : null
  })
}
async function resetLog() {
  await page.evaluate(() => { window.__sleepDraws = [] })
}

// ---------- 1. 入睡过渡 + 熟睡循环 ----------
await page.waitForTimeout(300)
await rightClickMenu('rest')
await page.evaluate(() => { window.__sleepDraws = []; window.__sleepStart = performance.now() })
await page.waitForTimeout(8000)
const enterDraws = await page.evaluate(() => window.__sleepDraws.slice())
const enterTimeline = extractSleepTimeline(enterDraws)
const enterFrames = enterTimeline.map((x) => x.frame)
const enterDwell = dwell(enterTimeline)
report.frames.enter = { timeline: enterTimeline.map((x) => x.frame), dwellMs: enterDwell, startOffsetMs: Math.round(enterTimeline[0].t - (await page.evaluate(() => window.__sleepStart))) }
report.frames.enterMeans = { enter: Math.round(mean(enterDwell.slice(0, 5))), loop: Math.round(mean(enterDwell.slice(5, 11).filter((d) => d !== null))) }
const enterFirst5 = enterDwell.slice(0, 5)
const loopDwells = enterDwell.slice(5, 11).filter((d) => d !== null)
report.checks.enterSequence = enterFrames.slice(0, 5).join(',') === '0,1,2,3,4'
// 入睡过渡每帧目标 520ms：单帧 450–600ms（rAF/无头调度抖动放宽到 400–680ms），均值落在 450–600ms
report.checks.enterDwell = enterFirst5.every((d) => d !== null && d >= 400 && d <= 680)
  && mean(enterFirst5) >= 460 && mean(enterFirst5) <= 600
const loopPart = enterFrames.slice(5)
report.checks.loopOrder = loopPart.length >= 4 && loopPart[0] === 5 && loopPart.slice(0, 4).join(',') === '5,6,7,5'
// 熟睡循环每帧目标 800ms：单帧 700–900ms（放宽到 660–1000ms），均值落在 700–900ms
report.checks.loopDwell = loopDwells.length >= 4 && loopDwells.every((d) => d >= 660 && d <= 1000)
  && mean(loopDwells) >= 730 && mean(loopDwells) <= 870
// 所有睡觉帧绘制矩形恒定、源格 336×378
const sleepDraws = enterDraws.filter((d) => d.label === 'Bitmap:1344x756')
const rectKey = (r) => r.join(',')
const rects = new Set(enterTimeline.map((x) => rectKey(x.rect)))
// 渲染契约（2027-01 重构）：睡觉帧经 translate(底部中心锚点)+uniformScale(呼吸/入场) 绘制，
// dest 偏移是锚点数学（dx=-dw/2、dy=-dh×baselineRatio，小数属预期）；整数性只要求 dw/dh。
const REST_BASELINE_RATIO = 370 / 378
const integerRects = enterTimeline.every((x) => {
  const [dx, dy, dw, dh] = x.rect
  return Number.isInteger(dw) && Number.isInteger(dh)
    && Math.abs(dx - (-dw / 2)) < 1e-6
    && Math.abs(dy - (-dh * REST_BASELINE_RATIO)) < 1e-6
})
const cellAligned = sleepDraws.every((d) => d.sw === 336 && d.sh === 378 && d.sx % 336 === 0 && d.sy % 378 === 0
  && d.sx >= 0 && d.sx <= 1008 && d.sy >= 0 && d.sy <= 378)
report.frames.enterRect = [...rects]
report.checks.rectStable = rects.size === 1
report.checks.rectInteger = integerRects
report.checks.sourceCellAligned = cellAligned
report.checks.destAspect = Math.abs(enterTimeline[0].rect[2] / enterTimeline[0].rect[3] - 336 / 378) < 0.01
// 截图：入睡各帧（从回放里截不到，改在第二轮循环里按帧截）——先截当前熟睡帧
const fabBox = await page.locator('.xiaoxi-fab').boundingBox()
const clip = {
  x: Math.max(0, fabBox.x - 70), y: Math.max(0, fabBox.y - 90),
  width: Math.min(1280, fabBox.width + 140), height: Math.min(720, fabBox.height + 170),
}
await page.screenshot({ path: `${OUT}/02-sleep-loop.png`, clip })

// ---------- 2. 唤醒回退 ----------
await resetLog()
await rightClickMenu('rest')
await page.waitForTimeout(2200)
const wakeDraws = await page.evaluate(() => window.__sleepDraws.slice())
const wakeTimelineAll = extractSleepTimeline(wakeDraws)
const allFrames = wakeTimelineAll.map((x) => x.frame)
// 点击菜单前可能残留 1~2 帧熟睡循环（5/6），取末尾 4,3,2,1,0 完整回落段做断言
const zeroIdx = allFrames.lastIndexOf(0)
const wakeTimeline = zeroIdx >= 4 ? wakeTimelineAll.slice(zeroIdx - 4, zeroIdx + 1) : wakeTimelineAll
const wakeFrames = wakeTimeline.map((x) => x.frame)
const wakeDwell = dwell(wakeTimeline)
const outfitBack = wakeDraws.some((d) => d.label === 'Bitmap:1600x800')
report.frames.wake = { allFrames, timeline: wakeFrames, dwellMs: wakeDwell, meanMs: Math.round(mean(wakeDwell.slice(0, 4).filter((d) => d !== null))), outfitBack }
report.checks.wakeSequence = wakeFrames.join(',') === '4,3,2,1,0'
report.checks.wakeDwell = wakeDwell.slice(0, 4).every((d) => d !== null && d >= 190 && d <= 340)
  && Math.abs(mean(wakeDwell.slice(0, 4)) - 250) <= 60
report.checks.wakeReturnsToOutfit = outfitBack
await page.waitForTimeout(400)
await page.screenshot({ path: `${OUT}/03-after-wake-outfit.png`, clip })

// ---------- 3. 快速重复开关（不叠加、重新从 0 开始） ----------
await resetLog()
await rightClickMenu('rest')
await page.waitForTimeout(700)
await rightClickMenu('rest') // 入睡中途关闭 → 从当前帧回落
await page.waitForTimeout(180)
await rightClickMenu('rest') // 回落中途重新开启 → 从 0 重新开始
await page.waitForTimeout(2200)
const rapidDraws = await page.evaluate(() => window.__sleepDraws.slice())
const rapidTimeline = extractSleepTimeline(rapidDraws)
const rapidFrames = rapidTimeline.map((x) => x.frame)
report.frames.rapid = rapidFrames
// 重新开启后必须出现 0→1→2→3→4 的连续单套入睡序列（不允许两套动画叠加/跳帧）
let lastZero = rapidFrames.lastIndexOf(0)
const tail = rapidFrames.slice(lastZero, lastZero + 5).join(',')
report.checks.rapidRestartFromZero = tail === '0,1,2,3,4'
// 单套动画：每个帧号在重启后的 2.2s 内只应顺序出现一次，不出现 0→1→0 之类的叠加
report.checks.rapidSingleRun = rapidFrames.slice(lastZero).join(',') === '0,1,2,3,4'
// 结束：退出休息模式
await rightClickMenu('rest')
await page.waitForTimeout(1600)

// ---------- 4. 截图入睡过渡 0..4 与循环 5..7（逐帧定时抓拍） ----------
// 重新进入，按各帧中点时刻截图（0:260 / 1:780 / 2:1300 / 3:1820 / 4:2340 / 5:3000 / 6:3800 / 7:4600）
await rightClickMenu('rest')
const shotTimes = [260, 780, 1300, 1820, 2340, 3000, 3800, 4600]
let prev = 0
for (let i = 0; i < shotTimes.length; i++) {
  await page.waitForTimeout(shotTimes[i] - prev)
  prev = shotTimes[i]
  await page.screenshot({ path: `${OUT}/frame-${i}.png`, clip })
}
await rightClickMenu('rest')
await page.waitForTimeout(1400)

await close?.click({ timeout: 500 }).catch(() => {})
await browser.close()

report.requests = [...new Map(report.requests.map((r) => [r.path, r])).values()]
const failedChecks = Object.entries(report.checks).filter(([, v]) => !v).map(([k]) => k)
const ok = failedChecks.length === 0 && report.badResponses.length === 0 && report.consoleErrors.length === 0
console.log(JSON.stringify(report.frames, null, 2))
console.log('checks:', report.checks)
console.log('failedChecks:', failedChecks, 'badResponses:', report.badResponses.length, 'consoleErrors:', report.consoleErrors.length)
if (report.consoleErrors.length) console.log(report.consoleErrors.slice(0, 5))
console.log('sleepRequests:', JSON.stringify(report.requests))
console.log('ALL_OK:', ok)
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2))
if (!ok) process.exitCode = 1
