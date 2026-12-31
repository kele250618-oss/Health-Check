// 小析运动休闲 8 帧干净关键帧动画实机验收（Edge headless + Vite dev + mock API）：
// 1. 右键菜单开启「运动休闲」：按 4×2 雪碧图逐帧 0..7 只播放一轮，逐帧时长与 manifest 一致（合计 5600ms）；
// 2. 一轮播完自动退出运动休闲模式（data-activity-mode 回到 none），不进入第二轮；
// 3. 「穿搭与帧预设 → 运动休闲(sport_relax)」同样走 8 帧一次性播放，播完自动把预设静默清回 auto；
// 4. 每帧全不透明绘制（alpha=1），无交叉淡化层、无穿搭垫底重影、无半透明白影；
// 5. 源图必须来自 /assets/relax/xiaoxi_relax_sheet.png（Bitmap:1344x756，干净 8 帧关键帧），
//    不再请求旧 40 帧 RIFE 补间 WebP；
// 6. 退出后回到当前穿搭精灵图（1600×800）。
import { chromium } from 'playwright-core'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const OUT = 'C:/Users/ASUS/Desktop/Health Check/docs/evidence/xiaoxi-relax-sleep-fix-20270101/e2e-preset'
mkdirSync(OUT, { recursive: true })
const BASE = process.env.XIAOXI_BASE || 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const MANIFEST = JSON.parse(readFileSync(
  'C:/Users/ASUS/Desktop/Health Check/frontend/public/assets/relax/manifest.json', 'utf-8',
))
const DURATIONS = MANIFEST.timingMs.frameDurationsMs
const EXPECTED_FULL_DWELLS = DURATIONS.slice(0, -1)
const RELAX_LABEL = 'Bitmap:1344x756'
const OUTFIT_LABEL = 'Bitmap:1600x800'

const mean = (arr) => arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length)

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { checks: {}, frames: {}, badResponses: [], consoleErrors: [], requests: [] }

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
const page = await ctx.newPage()
await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
  if (route.request().resourceType() === 'eventsource') return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' })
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
  if (path.includes('/assets/relax/') || path.includes('/pet/actions/sport_relax')) {
    report.requests.push({ path, status: res.status() })
  }
  if (res.status() >= 400) report.badResponses.push({ status: res.status(), path })
})
page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text().slice(0, 240)) })
page.on('pageerror', (e) => report.consoleErrors.push('pageerror:' + String(e).slice(0, 240)))

await page.addInitScript(() => {
  localStorage.clear()
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
  localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'study')
  localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
  const orig = CanvasRenderingContext2D.prototype.drawImage
  window.__relaxDraws = []
  CanvasRenderingContext2D.prototype.drawImage = function (...args) {
    if (this.canvas?.classList?.contains('xiaoxi-rig-canvas')) {
      const src = args[0]
      const label = src?.currentSrc || src?.src || (src?.width ? `Bitmap:${src.width}x${src.height}` : 'unknown')
      const entry = { t: performance.now(), label, alpha: this.globalAlpha }
      if (args.length >= 9) {
        entry.sx = args[1]; entry.sy = args[2]; entry.sw = args[3]; entry.sh = args[4]
        entry.dx = args[5]; entry.dy = args[6]; entry.dw = args[7]; entry.dh = args[8]
      }
      window.__relaxDraws.push(entry)
      if (window.__relaxDraws.length > 9000) window.__relaxDraws.splice(0, 4500)
    }
    return orig.apply(this, args)
  }
})

const relaxResp = page
  .waitForResponse((r) => r.url().includes('/assets/relax/xiaoxi_relax_sheet.png') && r.status() === 200, { timeout: 25000 })
  .catch(() => null)
await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
const close = page.locator('.xiaoxi-greeting__close').first()
if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
await page.waitForResponse((r) => r.url().includes('/assets/outfits/review/spritesheet_all.png') && r.status() === 200, { timeout: 25000 })
await relaxResp
await page.waitForTimeout(1000)

async function openMenu() {
  await page.keyboard.press('Escape').catch(() => {})
  await page.waitForTimeout(100)
  let opened = false
  for (let i = 0; i < 5 && !opened; i++) {
    const box = await page.locator('.xiaoxi-fab').boundingBox()
    if (!box) throw new Error('桌宠命中层不可见')
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })
    try {
      await page.locator('.xiaoxi-pet-menu').waitFor({ state: 'visible', timeout: 1200 })
      opened = true
    } catch {
      await page.waitForTimeout(150)
    }
  }
  if (!opened) throw new Error('右键菜单未打开')
}
async function rightClickMenu(action) {
  await openMenu()
  await page.locator(`.xiaoxi-pet-menu__item[data-action="${action}"]`).click()
  await page.waitForTimeout(90)
}
async function chooseFramePreset(preset) {
  await openMenu()
  await page.locator('.xiaoxi-pet-menu__item[data-action="preset"]').click()
  await page.waitForTimeout(120)
  await page.locator(`.xiaoxi-pet-menu__sub--presets [data-preset="${preset}"]`).click()
  await page.waitForTimeout(90)
}

function extractRelaxTimeline(draws) {
  const timeline = []
  for (const d of draws) {
    if (d.label !== RELAX_LABEL || d.sw !== 336 || d.sh !== 378) continue
    if (typeof d.alpha === 'number' && d.alpha < 0.99) continue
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
function dwellMatches(actual, expected) {
  return actual.length === expected.length
    && actual.every((d, i) => Math.abs(d - expected[i]) <= Math.max(140, expected[i] * 0.35))
}
function analyzeDraws(draws) {
  const relaxDraws = draws.filter((d) => d.label === RELAX_LABEL)
  const firstRelax = draws.findIndex((d) => d.label === RELAX_LABEL)
  const lastRelax = draws.map((d) => d.label).lastIndexOf(RELAX_LABEL)
  const outfitDuringRelax = firstRelax >= 0 && lastRelax > firstRelax
    ? draws.slice(firstRelax, lastRelax + 1).some((d) => d.label === OUTFIT_LABEL)
    : false
  return {
    relaxDraws,
    noCrossfade: relaxDraws.every((d) => typeof d.alpha === 'number' && d.alpha >= 0.999),
    noOutfitUnderlay: !outfitDuringRelax,
    minAlpha: relaxDraws.reduce((m, d) => Math.min(m, typeof d.alpha === 'number' ? d.alpha : 1), 1),
  }
}
function shotClip(fabBox) {
  return {
    x: Math.max(0, fabBox.x - 70), y: Math.max(0, fabBox.y - 90),
    width: Math.min(1280, fabBox.width + 140), height: Math.min(720, fabBox.height + 170),
  }
}

// ---------- 1. 手动进入运动休闲：8 帧一轮 → 自动退出 ----------
await rightClickMenu('leisure')
const modeAtStart = await page.locator('.xiaoxi-pet-overlay').getAttribute('data-activity-mode')
await page.evaluate(() => { window.__relaxDraws = []; window.__relaxStart = performance.now() })
await page.waitForTimeout(2600)
const fabBox = await page.locator('.xiaoxi-fab').boundingBox()
const clip = shotClip(fabBox)
await page.screenshot({ path: `${OUT}/01-leisure-loop.png`, clip })
await page.waitForTimeout(4300)
const draws = await page.evaluate(() => window.__relaxDraws.slice())
const modeAfter = await page.locator('.xiaoxi-pet-overlay').getAttribute('data-activity-mode')
const timeline = extractRelaxTimeline(draws)
const frames = timeline.map((x) => x.frame)
const dwells = dwell(timeline)
const loopDwells = dwells.filter((d) => d !== null && d > 0)
const analysis = analyzeDraws(draws)
const expectedFrames = Array.from({ length: 8 }, (_, i) => i)
report.frames.sequence = {
  timeline: frames,
  expectedTimeline: expectedFrames,
  dwellMs: dwells,
  expectedDwellMs: EXPECTED_FULL_DWELLS,
  meanMs: Math.round(mean(loopDwells)),
  startOffsetMs: timeline[0] ? Math.round(timeline[0].t - (await page.evaluate(() => window.__relaxStart))) : null,
}
report.frames.transition = {
  mode: 'full-opacity sequence (no crossfade)',
  relaxDrawCount: analysis.relaxDraws.length,
  minAlpha: analysis.minAlpha,
}
report.checks.enteredLeisure = modeAtStart === 'leisure'
report.checks.autoExited = modeAfter === 'none'
report.checks.sourceBitmap = draws.some((d) => d.label === RELAX_LABEL)
report.checks.noGenericActionSheet = !draws.some((d) => /sport_relax\.png$/.test(d.label))
report.checks.firstCycle = frames.join(',') === expectedFrames.join(',')
report.checks.singleCycle = frames.length === 8
report.checks.frameDwell = dwellMatches(loopDwells, EXPECTED_FULL_DWELLS)
report.checks.noCrossfade = analysis.noCrossfade
report.checks.noOutfitUnderlay = analysis.noOutfitUnderlay

const relaxDraws = analysis.relaxDraws
const rects = new Set(timeline.map((x) => x.rect.join(',')))
report.frames.rects = [...rects]
report.checks.rectStable = rects.size === 1
report.checks.rectInteger = timeline.every((x) => x.rect.every((v) => Number.isFinite(v)))
report.checks.sourceCellAligned = relaxDraws.every((d) => d.sw === 336 && d.sh === 378
  && d.sx % 336 === 0 && d.sy % 378 === 0 && d.sx >= 0 && d.sx <= 1008 && d.sy >= 0 && d.sy <= 378)
report.checks.destAspect = Math.abs(timeline[0].rect[2] / timeline[0].rect[3] - 336 / 378) < 0.01

// ---------- 2. 自动退出后不再播运动休闲，回到穿搭 ----------
await page.evaluate(() => { window.__relaxDraws = [] })
await page.waitForTimeout(900)
const afterDraws = await page.evaluate(() => window.__relaxDraws.slice())
report.checks.exitedLeisure = modeAfter === 'none'
report.checks.stopsRelaxFrames = !afterDraws.some((d) => d.label === RELAX_LABEL)
report.checks.outfitVisibleAgain = afterDraws.some((d) => d.label === OUTFIT_LABEL)
await page.screenshot({ path: `${OUT}/02-after-exit.png`, clip })

// ---------- 3. sport_relax 帧预设：同样 8 帧一轮并自动回落 auto ----------
await chooseFramePreset('sport_relax')
const presetAtStart = await page.evaluate(() => ({
  preset: window.localStorage.getItem('xiaoxi.pet.framePreset.v1'),
  activity: document.querySelector('.xiaoxi-pet-overlay')?.getAttribute('data-activity-mode'),
}))
await page.evaluate(() => { window.__relaxDraws = []; window.__relaxStart = performance.now() })
await page.waitForTimeout(6500)
const presetDraws = await page.evaluate(() => window.__relaxDraws.slice())
const presetTimeline = extractRelaxTimeline(presetDraws)
const presetFrames = presetTimeline.map((x) => x.frame)
const presetDwells = dwell(presetTimeline)
const presetLoopDwells = presetDwells.filter((d) => d !== null && d > 0)
const presetAnalysis = analyzeDraws(presetDraws)
const presetAfter = await page.evaluate(() => ({
  preset: window.localStorage.getItem('xiaoxi.pet.framePreset.v1'),
  activity: document.querySelector('.xiaoxi-pet-overlay')?.getAttribute('data-activity-mode'),
  hasOutfit: window.__relaxDraws.slice(-80).some((d) => d.label === 'Bitmap:1600x800'),
}))
report.frames.presetSequence = {
  timeline: presetFrames,
  expectedTimeline: expectedFrames,
  dwellMs: presetDwells,
  expectedDwellMs: EXPECTED_FULL_DWELLS,
  meanMs: Math.round(mean(presetLoopDwells)),
  relaxDrawCount: presetAnalysis.relaxDraws.length,
  minAlpha: presetAnalysis.minAlpha,
}
report.checks.presetEntered = presetAtStart.preset === 'sport_relax' && (presetAtStart.activity === 'none' || presetAtStart.activity === null)
report.checks.presetSingleCycle = presetFrames.join(',') === expectedFrames.join(',')
report.checks.presetFrameDwell = dwellMatches(presetLoopDwells, EXPECTED_FULL_DWELLS)
report.checks.presetNoCrossfade = presetAnalysis.noCrossfade
report.checks.presetAutoCleared = !presetAfter.preset || presetAfter.preset === 'auto'
report.checks.presetActivityNone = presetAfter.activity === 'none'
report.checks.presetNoGenericSheet = !presetDraws.some((d) => /sport_relax\.png$/.test(d.label))
report.checks.presetOutfitVisibleAgain = presetAfter.hasOutfit
await page.screenshot({ path: `${OUT}/03-preset-auto-exit.png`, clip })

// ---------- 4. 资源与错误 ----------
const uniqRequests = [...new Map(report.requests.map((r) => [r.path, r])).values()]
report.requests = uniqRequests
report.checks.relaxSheetRequested = uniqRequests.some((r) => r.path === '/assets/relax/xiaoxi_relax_sheet.png' && r.status === 200)
report.checks.noOldRifeSheetRequested = !uniqRequests.some((r) => r.path === '/assets/relax/xiaoxi_relax_anim_sheet.webp')
report.checks.noBadResponses = report.badResponses.length === 0
report.checks.noConsoleErrors = report.consoleErrors.length === 0

await close?.click({ timeout: 500 }).catch(() => {})
await browser.close()

const failedChecks = Object.entries(report.checks).filter(([, v]) => !v).map(([k]) => k)
const ok = failedChecks.length === 0
console.log(JSON.stringify(report.frames.sequence, null, 2))
console.log('checks:', report.checks)
console.log('failedChecks:', failedChecks, 'badResponses:', report.badResponses.length, 'consoleErrors:', report.consoleErrors.length)
if (report.consoleErrors.length) console.log(report.consoleErrors.slice(0, 5))
console.log('relaxRequests:', JSON.stringify(report.requests))
console.log('ALL_OK:', ok)
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2))
if (!ok) process.exitCode = 1
