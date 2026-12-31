// 小析运动休闲（喝水拉伸）与睡眠模式修复验收：
// 1. 休闲动画运行时只加载干净 8 帧关键帧雪碧图（1344×756 / 4×2），不再请求旧 40 帧 RIFE WebP；
//    drawImage 采样确认帧序 0..7 各出现一次、单轮约 5600ms、帧内 transform 持续变化（60fps 连续微动），
//    无 2688×1890 伪影补间帧，逐帧保存实机截图。
// 2. 睡眠模式：确认 enter → loop 帧序、800ms 循环帧停留、loop 内 transform 每帧连续呼吸缩放（不再静止卡顿）、
//    rAF 帧间隔稳定；隐藏 legacy Canvas 在整段期间 0 次 drawImage（不再空转重绘被子/Zzz）。
// 3. 输出 screenshots + report.json。
import { chromium } from '../../../tests/e2e/node_modules/playwright-core/index.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, 'screenshots')
mkdirSync(OUT, { recursive: true })
const BASE = process.env.XIAOXI_VERIFY_BASE_URL || 'http://127.0.0.1:5173'
const EDGE = process.env.XIAOXI_VERIFY_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const RELAX_CELLS = [0, 1, 2, 3, 4, 5, 6, 7]
const SLEEP_LOOP_CELLS = [5, 6, 7]

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, locale: 'zh-CN' })
const page = await ctx.newPage()
const report = {
  base: BASE,
  requests: [],
  badResponses: [],
  consoleErrors: [],
  checks: {},
  relax: {},
  sleep: {},
  legacyCanvas: {},
}

await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
  if (route.request().resourceType() === 'eventsource') return route.fulfill({ status: 204 })
  const path = new URL(route.request().url()).pathname
  const json = path.endsWith('/me') ? { id: 777, role: 'STUDENT', login: 'pet_fixture', displayName: '虚构学生', mustChangePassword: false }
    : path.endsWith('/csrf') ? { token: 'fixture', headerName: 'X-XSRF-TOKEN' }
      : path.endsWith('/assistant/status') ? { enabled: true, aiEnabled: true, mode: 'GLOBAL', modelLabel: 'Fixture', reason: null }
        : path.endsWith('/pet/state') ? { persisted: false, intimacy: 0 }
          : path.endsWith('/daily-summary') ? { consents: {}, training3d: {}, diet3d: {}, todaySessions: [], notices: [], unreadNotifications: 0 }
            : path.endsWith('/weather') ? { degraded: true, source: 'DEMO', demo: true }
              : []
  return route.fulfill({ json })
})
page.on('response', (res) => {
  const path = new URL(res.url()).pathname
  if (path.includes('/assets/relax/') || path.includes('/assets/sleep/')) report.requests.push({ path, status: res.status() })
  if (res.status() >= 400) report.badResponses.push({ status: res.status(), path })
})
page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text().slice(0, 240)) })
page.on('pageerror', (e) => report.consoleErrors.push('pageerror:' + String(e).slice(0, 240)))

await page.addInitScript(() => {
  const now = new Date()
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'rest')
  localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
  localStorage.setItem('xiaoxi.pet.framePreset.v1', 'calm')
  localStorage.setItem('xiaoxi.greeting.dndDate.v1', day)
  window.__rigDraws = []
  window.__legacyDraws = []
  window.__raf = []
  const orig = CanvasRenderingContext2D.prototype.drawImage
  CanvasRenderingContext2D.prototype.drawImage = function (...args) {
    const canvas = this.canvas
    const img = args[0]
    if (canvas?.classList?.contains('xiaoxi-rig-canvas')) {
      const m = typeof this.getTransform === 'function' ? this.getTransform() : null
      const entry = {
        t: performance.now(),
        imgW: img?.width || 0,
        imgH: img?.height || 0,
        alpha: this.globalAlpha,
        composite: this.globalCompositeOperation,
      }
      if (m) Object.assign(entry, { a: m.a, b: m.b, c: m.c, d: m.d, e: m.e, f: m.f })
      if (args.length >= 9) {
        entry.sx = args[1]; entry.sy = args[2]; entry.sw = args[3]; entry.sh = args[4]
        entry.dx = args[5]; entry.dy = args[6]; entry.dw = args[7]; entry.dh = args[8]
      }
      window.__rigDraws.push(entry)
      if (window.__rigDraws.length > 6000) window.__rigDraws.splice(0, 3000)
    } else if (canvas?.classList?.contains('xiaoxi-living__canvas')) {
      window.__legacyDraws.push({ t: performance.now(), imgW: img?.width || 0, imgH: img?.height || 0 })
      if (window.__legacyDraws.length > 2000) window.__legacyDraws.splice(0, 1000)
    }
    return orig.apply(this, args)
  }
  let last = 0
  const loop = (ts) => {
    if (last) {
      window.__raf.push(ts - last)
      if (window.__raf.length > 2000) window.__raf.splice(0, 1000)
    }
    last = ts
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
})

function stats(values) {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const avg = values.reduce((s, v) => s + v, 0) / values.length
  const p = (q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))]
  return {
    n: values.length,
    avg: +avg.toFixed(2),
    p50: +p(0.5).toFixed(2),
    p95: +p(0.95).toFixed(2),
    max: +sorted[sorted.length - 1].toFixed(2),
    over25: values.filter((v) => v > 25).length,
    over50: values.filter((v) => v > 50).length,
  }
}

async function rightClickMenu(action) {
  await page.keyboard.press('Escape').catch(() => {})
  await page.waitForTimeout(80)
  let opened = false
  for (let i = 0; i < 5 && !opened; i++) {
    const box = await page.locator('.xiaoxi-fab').boundingBox()
    if (!box) throw new Error('桌宠命中层不可见')
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })
    try {
      await page.locator('.xiaoxi-pet-menu').waitFor({ state: 'visible', timeout: 1200 })
      opened = true
    } catch {
      await page.waitForTimeout(120)
    }
  }
  if (!opened) throw new Error(`右键菜单未打开：${action}`)
  await page.locator(`.xiaoxi-pet-menu__item[data-action="${action}"]`).click()
}

async function captionClip() {
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  if (!box) return null
  return {
    x: Math.max(0, Math.round(box.x - 64)),
    y: Math.max(0, Math.round(box.y - 66)),
    width: Math.min(1280, Math.round(box.width + 128)),
    height: Math.min(720, Math.round(box.height + 132)),
  }
}

function isCleanSheetDraw(d) {
  return d && d.sw && d.imgW === 1344 && d.imgH === 756 && (d.sx === 0 || d.sx === 336 || d.sx === 672 || d.sx === 1008) && (d.sy === 0 || d.sy === 378)
}

function analyzeSegments(draws, cellSize = 336) {
  const segs = []
  for (const d of draws) {
    if (!isCleanSheetDraw(d)) continue
    const col = Math.round(d.sx / cellSize)
    const row = Math.round(d.sy / 378)
    const cell = row * 4 + col
    const sig = [d.a, d.b, d.c, d.d].map((v) => Number(v || 0).toFixed(4)).join(',')
    if (!segs.length || segs[segs.length - 1].cell !== cell) {
      segs.push({ cell, start: d.t, end: d.t, count: 1, aValues: [d.a], dValues: [d.d], signatures: [sig], labels: [d.imgW + 'x' + d.imgH] })
    } else {
      const last = segs[segs.length - 1]
      last.end = d.t
      last.count++
      last.aValues.push(d.a)
      last.dValues.push(d.d)
      last.signatures.push(sig)
      if (!last.labels.includes(d.imgW + 'x' + d.imgH)) last.labels.push(d.imgW + 'x' + d.imgH)
    }
  }
  return segs.map((s) => ({
    cell: s.cell,
    start: Math.round(s.start),
    end: Math.round(s.end),
    durationMs: Math.round(s.end - s.start),
    draws: s.count,
    transformDistinct: new Set(s.signatures).size,
    aMin: +Math.min(...s.aValues).toFixed(4),
    aMax: +Math.max(...s.aValues).toFixed(4),
    dMin: +Math.min(...s.dValues).toFixed(4),
    dMax: +Math.max(...s.dValues).toFixed(4),
    labels: s.labels,
  }))
}

await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForTimeout(1300)

// ---------- 0. 空闲基线：隐藏 legacy canvas 不再空转绘制 ----------
await page.evaluate(() => { window.__legacyDraws = []; window.__rigDraws = [] })
await page.waitForTimeout(900)
report.legacyCanvas.idle = await page.evaluate(() => ({
  legacyDrawCount: window.__legacyDraws.length,
  rigDrawCount: window.__rigDraws.length,
}))

// ---------- 1. 运动休闲（喝水→擦嘴→拉伸→放松） ----------
await page.evaluate(() => { window.__rigDraws = []; window.__raf = []; window.__legacyDraws = [] })
await rightClickMenu('leisure')
const relaxStartMode = await page.locator('.xiaoxi-pet-overlay').getAttribute('data-activity-mode')
const relaxShots = []
const shotClip = await captionClip()
const relaxDeadline = Date.now() + 8500
let relaxExitObserved = false
while (Date.now() < relaxDeadline) {
  const info = await page.evaluate(() => {
    const d = window.__rigDraws[window.__rigDraws.length - 1]
    return d && d.imgW === 1344 && d.imgH === 756 && d.sw
      ? { cell: Math.round(d.sy / 378) * 4 + Math.round(d.sx / 336), t: d.t }
      : null
  })
  if (info && RELAX_CELLS.includes(info.cell) && !relaxShots.some((s) => s.cell === info.cell)) {
    await page.waitForTimeout(110)
    const cur = await page.evaluate(() => {
      const d = window.__rigDraws[window.__rigDraws.length - 1]
      return d && d.imgW === 1344 && d.imgH === 756 && d.sw
        ? { cell: Math.round(d.sy / 378) * 4 + Math.round(d.sx / 336), transformA: d.a }
        : null
    })
    const clip = shotClip || await captionClip()
    const file = `relax-frame-${info.cell}.png`
    if (clip) await page.screenshot({ path: `${OUT}/${file}`, clip })
    relaxShots.push({ cell: info.cell, capturedCell: cur?.cell, file, t: info.t })
  }
  const mode = await page.locator('.xiaoxi-pet-overlay').getAttribute('data-activity-mode')
  if (relaxShots.length >= 8 && mode !== 'leisure') {
    relaxExitObserved = true
    break
  }
  await page.waitForTimeout(55)
}
await page.waitForTimeout(400)
const relaxDraws = await page.evaluate(() => window.__rigDraws.slice())
const relaxRaf = await page.evaluate(() => window.__raf.slice())
const relaxLegacy = await page.evaluate(() => window.__legacyDraws.length)
const relaxSegs = analyzeSegments(relaxDraws)
const relaxSheetDraws = relaxDraws.filter(isCleanSheetDraw)
const relaxCells = relaxSegs.map((s) => s.cell)
// 用第一帧开始到最后一帧绘制结束统计一轮时长（只统计干净 8 帧雪碧图绘制）
const relaxSpanMs = relaxSheetDraws.length
  ? Math.round(relaxSheetDraws[relaxSheetDraws.length - 1].t - relaxSegs[0].start)
  : 0
report.relax = {
  startMode: relaxStartMode,
  exitObserved: relaxExitObserved,
  frames: relaxCells,
  segments: relaxSegs,
  spanMs: relaxSpanMs,
  shots: relaxShots,
  legacyDrawCount: relaxLegacy,
  raf: stats(relaxRaf),
  sheetLabels: [...new Set(relaxSheetDraws.map((d) => `${d.imgW}x${d.imgH}`))],
  alphas: [...new Set(relaxSheetDraws.map((d) => d.alpha))],
  composites: [...new Set(relaxSheetDraws.map((d) => d.composite))],
}
report.checks.relaxUsesClean8FrameSheet = report.relax.sheetLabels.length === 1 && report.relax.sheetLabels[0] === '1344x756'
report.checks.relaxNoOldRifeSheetDraw = !relaxDraws.some((d) => d.imgW === 2688 || d.imgH === 1890)
report.checks.relaxNoOldRifeRequest = !report.requests.some((r) => r.path.includes('relax_anim_sheet'))
report.checks.relaxCleanSheetRequested = report.requests.some((r) => r.path === '/assets/relax/xiaoxi_relax_sheet.png' && r.status === 200)
report.checks.relaxSingleCycleCells = relaxCells.join(',') === RELAX_CELLS.join(',')
report.checks.relaxSpanNear5600 = Math.abs(relaxSpanMs - 5600) <= 900
report.checks.relaxMotionContinuous = relaxSegs.length === 8 && relaxSegs.every((s) => s.transformDistinct >= 4)
report.checks.relaxAllShotsCaptured = relaxShots.length === 8 && relaxShots.every((s) => s.cell === s.capturedCell)
report.checks.relaxOpaqueSingleLayer = report.relax.alphas.length === 1 && report.relax.alphas[0] === 1 && report.relax.composites.length === 1 && report.relax.composites[0] === 'source-over'
report.checks.relaxLegacyCanvasIdle = relaxLegacy === 0
report.checks.relaxAutoExit = relaxExitObserved

// ---------- 2. 睡眠模式（休息装 8 帧 4×2）：enter → loop 呼吸连续、无掉帧 ----------
await page.waitForTimeout(700)
await page.evaluate(() => { window.__rigDraws = []; window.__raf = []; window.__legacyDraws = [] })
const sleepStartTs = Date.now()
await rightClickMenu('rest')
const sleepStartMode = await page.locator('.xiaoxi-pet-overlay').getAttribute('data-activity-mode')
const sleepShots = []
let loopStartedAt = 0
const sleepDeadline = Date.now() + 9000
while (Date.now() < sleepDeadline) {
  const info = await page.evaluate(() => {
    const d = window.__rigDraws[window.__rigDraws.length - 1]
    return d && d.imgW === 1344 && d.imgH === 756 && d.sw && (d.sy === 0 || d.sy === 378)
      ? { cell: Math.round(d.sy / 378) * 4 + Math.round(d.sx / 336), t: d.t, imgW: d.imgW }
      : null
  })
  const elapsed = Date.now() - sleepStartTs
  // 等到入睡过渡结束（第一帧 loop 5 出现）后再采样一轮 5→6→7 循环。
  if (info && SLEEP_LOOP_CELLS.includes(info.cell)) {
    if (!loopStartedAt) loopStartedAt = Date.now()
    if (!sleepShots.some((s) => s.cell === info.cell)) {
      await page.waitForTimeout(180)
      const cur = await page.evaluate(() => {
        const d = window.__rigDraws[window.__rigDraws.length - 1]
        return d && d.imgW === 1344 && d.imgH === 756 && d.sw && (d.sy === 0 || d.sy === 378)
          ? { cell: Math.round(d.sy / 378) * 4 + Math.round(d.sx / 336) }
          : null
      })
      const clip = shotClip || await captionClip()
      const file = `sleep-loop-frame-${info.cell}.png`
      if (clip) await page.screenshot({ path: `${OUT}/${file}`, clip })
      sleepShots.push({ cell: info.cell, capturedCell: cur?.cell, file })
    }
    if (sleepShots.length >= 3) {
      // 多采集约 1.2s 以便统计呼吸 transform 与 rAF
      await page.waitForTimeout(1300)
      break
    }
  }
  if (elapsed > 8500) break
  await page.waitForTimeout(55)
}
const sleepDraws = await page.evaluate(() => window.__rigDraws.slice())
const sleepRaf = await page.evaluate(() => window.__raf.slice())
const sleepLegacy = await page.evaluate(() => ({
  count: window.__legacyDraws.length,
  samples: window.__legacyDraws.slice(0, 3),
}))
const sleepSegs = analyzeSegments(sleepDraws)
const sleepSheetDraws = sleepDraws.filter(isCleanSheetDraw)
const loopSegs = sleepSegs.filter((s) => SLEEP_LOOP_CELLS.includes(s.cell))
const fullLoopSegs = loopSegs.filter((s) => s.durationMs > 500)
report.sleep = {
  mode: sleepStartMode,
  enterCells: sleepSegs.filter((s) => s.cell <= 4).map((s) => s.cell),
  segments: sleepSegs,
  loopSegments: loopSegs,
  loopStartDelayMs: sleepStartTs ? Math.round(loopSegs[0]?.start ?? 0) : 0,
  shots: sleepShots,
  legacyDraws: sleepLegacy,
  raf: stats(sleepRaf),
  sheetLabels: [...new Set(sleepSheetDraws.map((d) => `${d.imgW}x${d.imgH}`))],
}
report.legacyCanvas.sleepLoop = sleepLegacy.count
report.checks.sleepEnterSequence = report.sleep.enterCells.join(',') === '0,1,2,3,4'
report.checks.sleepLoopSequence = loopSegs.map((s) => s.cell).join(',').includes('5,6,7')
report.checks.sleepLoopBreathingContinuous = fullLoopSegs.length >= 3 && fullLoopSegs.every((s) => s.transformDistinct >= 8) && fullLoopSegs.some((s) => s.aMax - s.aMin > 0.002)
report.checks.sleepAllLoopShots = sleepShots.length === 3 && sleepShots.every((s) => s.cell === s.capturedCell)
report.checks.sleepLegacyCanvasSkipped = sleepLegacy.count === 0
report.checks.sleepRafStable = Boolean(report.sleep.raf && report.sleep.raf.p95 < 25 && report.sleep.raf.over50 === 0)
report.checks.noBadResponses = report.badResponses.length === 0
report.checks.noConsoleErrors = report.consoleErrors.length === 0
report.checks.allPassed = Object.values(report.checks).every(Boolean)

writeFileSync(resolve(HERE, 'report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify({
  checks: report.checks,
  relax: {
    frames: report.relax.frames,
    spanMs: report.relax.spanMs,
    segments: report.relax.segments.map((s) => ({ cell: s.cell, durationMs: s.durationMs, distinct: s.transformDistinct })),
    raf: report.relax.raf,
    sheetLabels: report.relax.sheetLabels,
    legacyDrawCount: report.relax.legacyDrawCount,
    shots: report.relax.shots,
  },
  sleep: {
    enterCells: report.sleep.enterCells,
    loopSegments: report.sleep.loopSegments.map((s) => ({ cell: s.cell, durationMs: s.durationMs, distinct: s.transformDistinct, aMin: s.aMin, aMax: s.aMax })),
    raf: report.sleep.raf,
    legacyDraws: report.sleep.legacyDraws,
    sheetLabels: report.sleep.sheetLabels,
    shots: report.sleep.shots,
  },
  requests: report.requests,
  badResponses: report.badResponses,
  consoleErrors: report.consoleErrors.slice(0, 5),
}, null, 2))
await browser.close()
