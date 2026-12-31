// 小析「运动休闲」脚部穿模/抽搐修复验收（Edge headless + Vite dev + mock API）：
// 1. 运行时应加载 8 帧干净关键帧雪碧图 /assets/relax/xiaoxi_relax_sheet.png?v=sport-relax-clean-v3-...（Bitmap:1344x756），
//    不再使用旧 40 帧整身旋转补间图 xiaoxi_relax_anim_sheet.webp（Bitmap:2688x1890）；
// 2. 一轮 8 帧严格播放 0..7 后自动退出（只播一次、不循环）；
// 3. 全程逐帧读取画布真实 alpha 像素：字符（alpha>128，排除阴影）底边始终贴合脚底基线（不越过基线向下穿模），
//    左右侧倾帧（5/6）脚底稳定、不左右抽搐；并导出 4/5/6/7 帧真实画布图作为视觉证据。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = 'C:/Users/ASUS/Desktop/Health Check/docs/evidence/xiaoxi-relax-foot-fix-20270101'
mkdirSync(OUT, { recursive: true })
const BASE = process.env.XIAOXI_BASE || 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = {
  checks: {},
  badResponses: [],
  consoleErrors: [],
  requests: [],
  errors: [],
  timeline: [],
  samplesByFrame: {},
  captures: {},
}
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
      const m = this.getTransform()
      const dpr = this.canvas.width / (this.canvas.clientWidth || this.canvas.width)
      entry.ax = m.e / dpr
      entry.ay = m.f / dpr
      window.__lastCanvasDrawLabel = label
      window.__relaxDraws.push(entry)
      if (window.__relaxDraws.length > 6000) window.__relaxDraws.splice(0, 3000)
    }
    return orig.apply(this, args)
  }
})

const sheetResp = page
  .waitForResponse((r) => r.url().includes('/assets/relax/xiaoxi_relax_sheet.png') && r.status() === 200, { timeout: 25000 })
  .catch(() => null)
await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
const close = page.locator('.xiaoxi-greeting__close').first()
if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
await page.waitForResponse((r) => r.url().includes('/assets/outfits/review/spritesheet_all.png') && r.status() === 200, { timeout: 25000 }).catch(() => {})
await sheetResp
await page.waitForTimeout(800)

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
async function chooseFramePreset(preset) {
  await openMenu()
  await page.locator('.xiaoxi-pet-menu__item[data-action="preset"]').click()
  await page.waitForTimeout(120)
  await page.locator(`.xiaoxi-pet-menu__sub--presets [data-preset="${preset}"]`).click()
  await page.waitForTimeout(60)
}

// Start observing before triggering. Read real canvas alpha and latest relax frame in one evaluate.
async function pollSample(captureWanted) {
  return page.evaluate((captureWanted) => {
    if (window.__lastCanvasDrawLabel !== 'Bitmap:1344x756') return null
    const draws = window.__relaxDraws || []
    // 8-frame clean sheet: source cell 336x378, bitmap 1344x756
    let curIdx = -1
    for (let i = draws.length - 1; i >= 0; i--) {
      const d = draws[i]
      if (d.label === 'Bitmap:1344x756' && d.sw === 336 && d.sh === 378) { curIdx = i; break }
    }
    if (curIdx < 0) return null
    const cur = draws[curIdx]
    const frame = Math.round(cur.sy / 378) * 4 + Math.round(cur.sx / 336)
    // Walk back to the first continuous draw of this frame to measure true frame elapsed.
    let firstIdx = curIdx
    while (firstIdx > 0) {
      const p = draws[firstIdx - 1]
      if (p.label !== cur.label || p.sx !== cur.sx || p.sy !== cur.sy || draws[firstIdx].t - p.t > 120) break
      firstIdx--
    }
    const frameStart = draws[firstIdx].t
    const elapsed = performance.now() - frameStart
    const c = document.querySelector('.xiaoxi-rig-canvas')
    if (!c) return null
    const g = c.getContext('2d')
    const w = c.width, h = c.height
    const img = g.getImageData(0, 0, w, h).data
    const dpr = w / (c.clientWidth || w)
    let minX = w, maxX = -1, minY = h, maxY = -1
    for (let y = 0; y < h; y++) {
      const row = y * w * 4
      for (let x = 0; x < w; x++) {
        if (img[row + x * 4 + 3] > 128) {
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }
    const theoreticalFootY = cur.ay
    const sample = {
      t: frameStart,
      frame,
      frameElapsed: elapsed,
      dpr,
      left: minX / dpr,
      right: (maxX + 1) / dpr,
      top: minY / dpr,
      bottom: (maxY + 1) / dpr,
      footAnchorX: cur.ax,
      theoreticalFootY,
      bottomMinusFootY: (maxY + 1) / dpr - theoreticalFootY,
    }
    let dataUrl = null
    if (captureWanted) {
      try { dataUrl = c.toDataURL('image/png') } catch { dataUrl = null }
    }
    return { sample, dataUrl }
  }, captureWanted)
}

// 触发「运动休闲」帧预设（一次性 8 帧）
await chooseFramePreset('sport_relax')
const captureFrames = new Set([4, 5, 6, 7])
const captured = new Set()
const started = Date.now()
while (Date.now() - started < 7600) {
  const res = await pollSample(false)
  if (res) {
    const s = res.sample
    if (!s.frameElapsed || s.frameElapsed < 0) { /* keep */ }
    ;(report.samplesByFrame[s.frame] ||= []).push(s)
    const wantCapture = captureFrames.has(s.frame) && !captured.has(s.frame) && s.frameElapsed > 260 && s.frameElapsed < 500
    if (wantCapture) {
      const cap = await pollSample(true)
      if (cap?.dataUrl && cap.sample.frame === s.frame) {
        captured.add(s.frame)
        report.captures[s.frame] = { frame: s.frame, frameElapsed: cap.sample.frameElapsed, png: `relax-frame${s.frame}.png` }
        writeFileSync(`${OUT}/relax-frame${s.frame}.png`, Buffer.from(cap.dataUrl.split(',')[1], 'base64'))
      }
    }
  }
  await page.waitForTimeout(36)
}
await page.waitForTimeout(350)

// Build timeline from draw log
const draws = await page.evaluate(() => window.__relaxDraws || [])
const relaxDraws = draws.filter((d) => d.label === 'Bitmap:1344x756' && d.sw === 336 && d.sh === 378)
const oldDraws = draws.filter((d) => d.label === 'Bitmap:2688x1890')
const timeline = []
for (const d of relaxDraws) {
  const frame = Math.round(d.sy / 378) * 4 + Math.round(d.sx / 336)
  const last = timeline[timeline.length - 1]
  if (!last || last.frame !== frame) timeline.push({ frame, t: d.t, rect: [d.dx, d.dy, d.dw, d.dh] })
}
report.timeline = timeline.map((x, i) => ({ ...x, dwellMs: timeline[i + 1] ? Math.round(timeline[i + 1].t - x.t) : null }))
const firstAppearance = {}
for (const d of relaxDraws) {
  const frame = Math.round(d.sy / 378) * 4 + Math.round(d.sx / 336)
  if (firstAppearance[frame] === undefined) firstAppearance[frame] = d.t
}
const frameOrder = timeline.map((x) => x.frame)
const dwellMs = timeline.map((x, i) => timeline[i + 1] ? Math.round(timeline[i + 1].t - x.t) : null)
const expectedDwell = [550, 1050, 750, 700, 600, 650, 700, 600]

report.checks.sheetRequestedCleanV3 = report.requests.some((r) => r.path === '/assets/relax/xiaoxi_relax_sheet.png' && r.status === 200)
report.checks.noOldWebpRequested = !report.requests.some((r) => r.path.includes('xiaoxi_relax_anim_sheet.webp'))
report.checks.noOldSheetDrawn = oldDraws.length === 0
report.checks.onceFrames0to7 = JSON.stringify(frameOrder) === JSON.stringify([0, 1, 2, 3, 4, 5, 6, 7])
report.checks.noLoopAfter7 = timeline.filter((x) => x.frame === 0).length === 1
report.checks.dwellMatches = dwellMs.slice(0, 7).every((d, i) => d !== null && Math.abs(d - expectedDwell[i]) <= Math.max(80, expectedDwell[i] * 0.25))
report.checks.noConsoleErrors = report.consoleErrors.length === 0
report.checks.noBadResponses = report.badResponses.length === 0

// Foot baseline checks from real canvas pixels
const allSamples = Object.values(report.samplesByFrame).flat()
const summary = {}
for (const [frame, list] of Object.entries(report.samplesByFrame)) {
  const bottoms = list.map((s) => s.bottom)
  const deltas = list.map((s) => s.bottomMinusFootY)
  const lefts = list.map((s) => s.left)
  const rights = list.map((s) => s.right)
  summary[frame] = {
    count: list.length,
    bottomMin: Math.min(...bottoms), bottomMax: Math.max(...bottoms), bottomRange: +(Math.max(...bottoms) - Math.min(...bottoms)).toFixed(3),
    maxDeltaBelowFootY: +Math.max(...deltas).toFixed(3), minDeltaBelowFootY: +Math.min(...deltas).toFixed(3),
    leftRange: +(Math.max(...lefts) - Math.min(...lefts)).toFixed(3),
    rightRange: +(Math.max(...rights) - Math.min(...rights)).toFixed(3),
    sampleBottomSpread: +(Math.max(...bottoms) - Math.min(...bottoms)).toFixed(3),
  }
}
report.footSummary = summary
const maxDelta = allSamples.length ? Math.max(...allSamples.map((s) => s.bottomMinusFootY)) : null
const frame5 = report.samplesByFrame[5] || []
const frame6 = report.samplesByFrame[6] || []
const rangeOf = (list, key) => list.length ? Math.max(...list.map((s) => s[key])) - Math.min(...list.map((s) => s[key])) : null
report.metrics = {
  sampleCount: allSamples.length,
  maxBottomDeltaBelowFootY: maxDelta === null ? null : +maxDelta.toFixed(3),
  frame5BottomRange: rangeOf(frame5, 'bottom'),
  frame6BottomRange: rangeOf(frame6, 'bottom'),
  frame5SampleCount: frame5.length,
  frame6SampleCount: frame6.length,
}
// 画布像素底边以整像素行计，脚底锚点本身可能落在亚像素行上：允许 ≤1.2 CSS px 的栅格化取整量，
// 超过该值才视为脚底穿到基线/阴影以下（旧 40 帧整身旋转版实测向下 1.7–1.9 CSS px 且交替跳动）。
report.checks.noPixelBelowFootBaseline = maxDelta !== null && maxDelta <= 1.2 && (report.samplesByFrame[5] || []).length >= 4 && (report.samplesByFrame[6] || []).length >= 4
report.checks.frame5FeetStable = frame5.length >= 4 && rangeOf(frame5, 'bottom') <= 0.5
report.checks.frame6FeetStable = frame6.length >= 4 && rangeOf(frame6, 'bottom') <= 0.5
report.checks.capturedFourFrames = [4, 5, 6, 7].every((f) => captured.has(f))

report.allOk = Object.values(report.checks).every(Boolean)
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2))
await browser.close()
console.log(JSON.stringify({
  allOk: report.allOk,
  checks: report.checks,
  frameOrder,
  dwellMs,
  requests: report.requests,
  metrics: report.metrics,
  footSummary: report.footSummary,
  consoleErrors: report.consoleErrors,
  badResponses: report.badResponses,
}, null, 2))
process.exit(report.allOk ? 0 : 1)
