// 小析动画过渡流畅度专项验收（Edge headless + Vite dev + mock API）：
// A. 摸摸头素材晚到：等待期不提前消耗播放进度（>500ms 仍等待），到齐后从 f0 起播；末帧→待机有淡出收尾。
// B. 拎起→松手：lifted_4 晃动在松手后 150ms 缓动回正（旋转/偏移非瞬间归零）；拖拽换位后旧位置无残影、清屏为局部脏矩形。
// C. 行动流 wave → 悬停 selected wave 交接：不重播入场缓冲/首帧，不二次 reset 重心平滑。
// D. 运动休闲放瓶：放瓶步脚底与相邻主帧对齐；水杯第 4 帧淡入、第 7 帧淡出对称；全程局部清屏。
// E. 睡觉→唤醒：wake 帧不重复 settle（无逐帧缩放脉冲），常规退出去程回落到待机。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-transition-smoothness-20270101')
mkdirSync(OUT, { recursive: true })
const BASE = process.env.XIAOXI_TRANSITION_BASE || 'http://127.0.0.1:5173'
const EDGE = process.env.XIAOXI_TRANSITION_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const report = { checks: {}, details: {}, errors: [], badResponses: [] }
const browser = await chromium.launch({ executablePath: EDGE, headless: true })

async function openPage({ outfit = 'sport', holdReminder = false, holdHeadpat = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
  const page = await context.newPage()
  let releaseHeadpat = null
  const headpatHeld = new Promise((resolveGate) => { releaseHeadpat = resolveGate })
  let releaseReminder
  const reminderGate = new Promise(resolve => { releaseReminder = resolve })
  if (holdReminder) {
    // 强制返图解码失败，覆盖旧图的延迟补偿路径。
    await page.route('**/actions/*sport*unified.png', route =>
      route.fulfill({status: 200, contentType: 'image/png', body: 'invalid'}))
    await page.route('**/actions/remind_sport_v2_8f.png', async route => {
      await reminderGate
      await route.continue()
    })
  }
  if (holdHeadpat) {
    await page.route('**/characters/xiaoxi/headpats/headpat_sport.png', async (route) => {
      await headpatHeld
      await route.continue()
    })
  }
  await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
    if (route.request().resourceType() === 'eventsource') return route.fulfill({ status: 204 })
    const path = new URL(route.request().url()).pathname
    const json = path.endsWith('/me')
      ? { id: 777, role: 'STUDENT', login: 'pet_fixture', displayName: '虚构学生', mustChangePassword: false }
      : path.endsWith('/csrf') ? { token: 'fixture', headerName: 'X-XSRF-TOKEN' }
      : path.endsWith('/assistant/status') ? { enabled: true }
      : path.endsWith('/pet/state') ? { persisted: false, intimacy: 0 }
      : path.endsWith('/daily-summary') ? { consents: {}, training3d: {}, diet3d: {}, todaySessions: [], notices: [], unreadNotifications: 0 }
      : path.endsWith('/weather') ? { degraded: true, source: 'DEMO', demo: true }
      : []
    return route.fulfill({ json })
  })
  page.on('console', (m) => { if (m.type() === 'error') report.errors.push(m.text().slice(0, 200)) })
  page.on('pageerror', (e) => report.errors.push('pageerror:' + String(e).slice(0, 200)))
  page.on('response', (res) => {
    if (res.status() >= 400) report.badResponses.push({ status: res.status(), path: new URL(res.url()).pathname })
  })
  await page.addInitScript(({ outfit }) => {
    localStorage.clear()
    localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', outfit)
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
    window.__trace = { draws: [], clears: [], rotates: [] }
    const origDraw = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      try {
        if ((this.canvas?.className || '').includes('xiaoxi-rig-canvas')) {
          const img = args[0]
          const src = img && (img.currentSrc || img.src) ? String(img.currentSrc || img.src) : img?.dataset?.source || ''
          const imageLabel = src ? src.split('/').pop() : `bitmap:${img?.width}x${img?.height}`
          const m = this.getTransform()
          const nine = args.length >= 9
          const sx = nine ? args[1] : 0
          const sy = nine ? args[2] : 0
          const sw = nine ? args[3] : (img?.width ?? 0)
          const sh = nine ? args[4] : (img?.height ?? 0)
          const dx = nine ? args[5] : args[1]
          const dy = nine ? args[6] : args[2]
          const dw = nine ? args[7] : args[3]
          const dh = nine ? args[8] : args[4]
          window.__trace.draws.push({
            t: performance.now(), img: imageLabel, src, wardrobe: Boolean(img?.dataset?.source),
            w: img?.width, h: img?.height,
            sx, sy, sw, sh, dx, dy, dw, dh,
            alpha: this.globalAlpha,
            a: m.a, b: m.b, c: m.c, d: m.d, e: m.e, f: m.f,
            canvasW: this.canvas.width, canvasH: this.canvas.height,
          })
        }
      } catch { /* ignore trace error */ }
      return origDraw.apply(this, args)
    }
    const origClear = CanvasRenderingContext2D.prototype.clearRect
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      try {
        if ((this.canvas?.className || '').includes('xiaoxi-rig-canvas')) {
          window.__trace.clears.push({
            t: performance.now(), x: args[0], y: args[1], w: args[2], h: args[3],
            canvasW: this.canvas.width, canvasH: this.canvas.height,
          })
        }
      } catch { /* ignore */ }
      return origClear.apply(this, args)
    }
    const origRotate = CanvasRenderingContext2D.prototype.rotate
    CanvasRenderingContext2D.prototype.rotate = function (angle) {
      try {
        if ((this.canvas?.className || '').includes('xiaoxi-rig-canvas')) {
          window.__trace.rotates.push({ t: performance.now(), angle })
        }
      } catch { /* ignore */ }
      return origRotate.call(this, angle)
    }
  }, { outfit })
  await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
  const close = page.locator('.xiaoxi-greeting__close').first()
  if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
  await page.waitForSelector('.xiaoxi-fab--living', { timeout: 25000 })
  await page.waitForTimeout(1400)
  return { context, page, releaseHeadpat, releaseReminder }
}

const fabBox = (page) => page.locator('.xiaoxi-fab').first().boundingBox()
const resetTrace = (page) => page.evaluate(() => {
  window.__trace.draws = []
  window.__trace.clears = []
  window.__trace.rotates = []
})
const trace = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__trace)))

async function rightClickMenu(page, action) {
  const box = await fabBox(page)
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })
  await page.waitForTimeout(160)
  await page.locator(`.xiaoxi-pet-menu__item[data-action="${action}"]`).click()
  await page.waitForTimeout(180)
}

const measureFoot = (page) => page.evaluate(() => {
  const cv = document.querySelector('canvas.xiaoxi-rig-canvas')
  const fab = document.querySelector('.xiaoxi-fab')
  if (!cv || !fab) return null
  const w = cv.width, h = cv.height
  const ctx = cv.getContext('2d')
  if (!ctx) return null
  // 脚部测量窗口：以命中框中心（角色脚底锚点）为基准，排除左侧水瓶/放瓶像素簇（锚点 -34..-18px）。
  const rect = fab.getBoundingClientRect()
  const anchor = rect.x + rect.width / 2
  const x0 = Math.max(0, Math.floor(anchor - 16))
  const x1 = Math.min(w, Math.ceil(anchor + 28))
  const y0 = 430
  const rw = Math.max(1, x1 - x0), rh = Math.min(290, h - y0)
  let data
  try { data = ctx.getImageData(x0, y0, rw, rh).data } catch { return null }
  let bottom = -1
  for (let y = rh - 1; y >= 0; y--) {
    let any = false
    for (let x = 0; x < rw; x++) { if (data[(y * rw + x) * 4 + 3] > 128) { any = true; break } }
    if (any) { bottom = y; break }
  }
  if (bottom < 0) return null
  let sumX = 0, count = 0
  for (let y = Math.max(0, bottom - 3); y <= bottom; y++) {
    for (let x = 0; x < rw; x++) {
      if (data[(y * rw + x) * 4 + 3] > 128) { sumX += x + x0; count += 1 }
    }
  }
  return count > 0 ? { footCx: sumX / count, bottomY: bottom + y0, anchor } : null
})

async function sampleFootDuring(page, durationMs, stepMs = 16) {
  const samples = []
  const start = Date.now()
  while (Date.now() - start < durationMs) {
    const m = await measureFoot(page)
    if (m) samples.push({ t: Date.now() - start, footCx: m.footCx, bottomY: m.bottomY })
    await page.waitForTimeout(stepMs)
  }
  return samples
}

// ---------------------------------------------------------------- A. 摸摸头晚到 + 收尾
{
  const { context, page, releaseHeadpat } = await openPage({ holdHeadpat: true })
  const box = await fabBox(page)
  await page.mouse.move(10, 10)
  await page.waitForTimeout(300)
  await resetTrace(page)
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2)
  // 移开鼠标：确保摸头结束后回到原地待机（而不是悬停触发的 selected wave），从而验证收尾淡出。
  await page.waitForTimeout(100)
  await page.mouse.move(10, 10)
  // 故意等 600ms 再放行素材：旧逻辑 500ms 就放弃摸头；新逻辑允许等待到 800ms，且等待期不消耗 2s 进度。
  await page.waitForTimeout(500)
  const before = await trace(page)
  const beforeHeadpat = before.draws.filter((d) => String(d.img).includes('headpat_sport'))
  releaseHeadpat()
  await page.waitForTimeout(2900)
  const after = await trace(page)
  const hp = after.draws.filter((d) => String(d.img).includes('headpat_sport'))
  const firstHp = hp[0]
  const hpSx = [...new Set(hp.map((d) => Math.round(d.sx)))].sort((a, b) => a - b)
  const fadeDraws = hp.filter((d) => d.alpha > 0.001 && d.alpha < 0.999)
  report.details.headpat = {
    beforeDraws: before.draws.length,
    beforeHeadpatDraws: beforeHeadpat.length,
    firstHpSx: firstHp?.sx ?? null,
    headpatDrawCount: hp.length,
    frames: hpSx.length,
    fadeCount: fadeDraws.length,
    fadeAlphas: fadeDraws.map((d) => +d.alpha.toFixed(2)).slice(0, 12),
  }
  report.checks.headpatWaitsForAsset = beforeHeadpat.length === 0 && before.draws.length > 0
  report.checks.headpatStartsAtFrame0 = firstHp?.sx === 0
  report.checks.headpatAll16Frames = hpSx.length === 16
  report.checks.headpatExitFade = fadeDraws.length >= 2 && fadeDraws.some((d) => d.alpha < 0.9)
  await context.close()
}

// ---------------------------------------------------------------- B. 拎起→松手回正 + 脏矩形/无残影
{
  const { context, page } = await openPage()
  const box = await fabBox(page)
  const startCx = box.x + box.width / 2
  const startCy = box.y + box.height / 2
  await page.mouse.move(startCx, startCy)
  await page.mouse.down()
  await page.mouse.move(startCx - 320, startCy - 40, { steps: 12 })
  await page.waitForTimeout(360) // 先进入 lifted_4 悬停晃动（vx 衰减后）
  await resetTrace(page)
  await page.waitForTimeout(220) // 采样晃动中的旋转
  const duringHold = await trace(page)
  const holdRotates = duringHold.rotates.filter((r) => Math.abs(r.angle) > 0.002).length
  await page.mouse.up()
  await page.waitForTimeout(520)
  const after = await trace(page)
  const isOutfitImage = (d) => (d.w === 1600 && d.h === 800) || String(d.src).includes('/assets/outfits/')
  const outfitDraws = after.draws.filter(isOutfitImage)
  const rotations = outfitDraws.map((d) => Math.atan2(d.b, d.a))
  const releaseNonZero = rotations.filter((r) => Math.abs(r) > 0.001)
  const fullArea = 1280 * 720
  const maxClearArea = Math.max(0, ...after.clears.map((c) => c.w * c.h))
  const fullClears = after.clears.filter((c) => c.w * c.h >= fullArea * 0.8).length
  // 拖拽换位后全画布扫描 alpha 包围盒：旧位置不应有残影。
  const bbox = await page.evaluate(() => {
    const cv = document.querySelector('canvas.xiaoxi-rig-canvas')
    const w = cv.width, h = cv.height
    const data = cv.getContext('2d').getImageData(0, 0, w, h).data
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
    return { minX, minY, maxX, maxY, w, h }
  })
  const dropped = await fabBox(page)
  report.details.lift = {
    holdRotates,
    releaseDraws: outfitDraws.length,
    releaseNonZeroRotations: releaseNonZero.length,
    maxReleaseRotation: Math.max(0, ...rotations.map((r) => Math.abs(r))),
    firstReleaseRotations: rotations.slice(0, 12).map((r) => +r.toFixed(4)),
    clearCount: after.clears.length,
    maxClearArea,
    fullClears,
    bbox,
    fab: { x: +dropped.x.toFixed(1), y: +dropped.y.toFixed(1) },
  }
  report.checks.liftSwayActiveBeforeRelease = holdRotates > 0
  report.checks.liftSwayDecaysAfterRelease = releaseNonZero.length >= 2 && Math.max(0, ...rotations.map((r) => Math.abs(r))) > 0.001
  report.checks.dirtyClearNotFullDuringMove = fullClears === 0 && maxClearArea < fullArea * 0.5
  // 残影检查：alpha bbox 右边不应回到拖拽前原位（约 +320px），且包围盒在落点附近。
  report.checks.noGhostAtOldPosition = bbox.maxX > 0 && bbox.maxX <= dropped.x + dropped.width + 150
  await context.close()
}

// ---------------------------------------------------------------- C. 行动流 wave → 悬停 selected wave 交接
{
  const { context, page } = await openPage()
  const box = await fabBox(page)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.waitForTimeout(120)
  await resetTrace(page)
  const playOk = await page.evaluate(() => {
    try { return Boolean(window.__XIAOXI_ACTION_FLOW__?.play('wave')) } catch { return false }
  })
  await page.waitForTimeout(1900)
  const after = await trace(page)
  const waveDraws = after.draws.filter((d) => String(d.img).includes('wave_sport_8f'))
  const firstWaveIdx = after.draws.findIndex((d) => String(d.img).includes('wave_sport_8f'))
  const lastWaveIdx = after.draws.map((d, i) => (String(d.img).includes('wave_sport_8f') ? i : -1)).filter((i) => i >= 0).pop() ?? -1
  const idleBetween = firstWaveIdx >= 0
    ? after.draws.slice(firstWaveIdx, lastWaveIdx + 1).filter((d) => String(d.img).includes('spritesheet_all') && d.sx === 0 && d.sy === 0).length
    : -1
  let resets = 0
  // 过渡图存在时主段从抬手 F3 开始，F0 是收势的一部分。按播放顺序识别重播。
  const sequence = [3,4,5,6,2,1,0,7]
  const seenFrames = []
  let lastSx = null
  let lastT = 0
  for (const d of after.draws) {
    if (!String(d.img).includes('wave_sport_8f')) continue
    const sx = Math.round(d.sx)
    if (sx !== lastSx) seenFrames.push(sx / 192)
    if (lastSx !== null && sequence.indexOf(sx / 192) < sequence.indexOf(lastSx / 192) && d.t - lastT < 400) resets += 1
    lastSx = sx
    lastT = d.t
  }
  report.details.waveHandoff = {
    playOk,
    waveDraws: waveDraws.length,
    seenFrames,
    firstSx: waveDraws[0]?.sx ?? null,
    idleBetweenWaveDraws: idleBetween,
    resets,
    distinctSx: [...new Set(waveDraws.map((d) => Math.round(d.sx)))].sort((a, b) => a - b),
  }
  report.checks.unifiedSportWave = waveDraws.length > 0 &&
    waveDraws.every(d => d.img === 'wave_sport_8f_unified.png' && !d.wardrobe)
  report.checks.waveHandoffAccepted = playOk
  report.checks.waveHandoffPlayed = seenFrames.join(',') === sequence.join(',')
  report.checks.waveHandoffNoTransitionReplay = idleBetween === 0
  report.checks.waveHandoffNoSmoothingReset = resets === 0
  await context.close()
}

// ---------------------------------------------------------------- D. 放瓶对齐 + 水杯淡入/淡出 + 局部清屏
{
  const { context, page } = await openPage()
  await page.mouse.move(10, 10)
  await page.waitForTimeout(300)
  await page.evaluate(() => { window.__footSamples = [] })
  const sampler = page.evaluate(() => {
    const cv = document.querySelector('canvas.xiaoxi-rig-canvas')
    const fab = document.querySelector('.xiaoxi-fab')
    const ctx = cv.getContext('2d')
    const w = cv.width, h = cv.height
    const anchor = fab.getBoundingClientRect().x + fab.getBoundingClientRect().width / 2
    const x0 = Math.max(950, Math.floor(anchor - 16))
    const x1 = Math.min(w, Math.ceil(anchor + 28))
    const y0 = 430
    const rw = Math.max(1, x1 - x0), rh = Math.min(290, h - y0)
    const loop = () => {
      try {
        const data = ctx.getImageData(x0, y0, rw, rh).data
        let bottom = -1
        for (let y = rh - 1; y >= 0; y--) {
          let any = false
          for (let x = 0; x < rw; x++) { if (data[(y * rw + x) * 4 + 3] > 128) { any = true; break } }
          if (any) { bottom = y; break }
        }
        if (bottom >= 0) {
          let sumX = 0, count = 0
          for (let y = Math.max(0, bottom - 3); y <= bottom; y++) {
            for (let x = 0; x < rw; x++) {
              if (data[(y * rw + x) * 4 + 3] > 128) { sumX += x + x0; count += 1 }
            }
          }
          if (count > 0) window.__footSamples.push({ t: performance.now(), x: sumX / count })
        }
      } catch { /* ignore */ }
      if (!window.__stopFootSample) requestAnimationFrame(loop)
    }
    requestAnimationFrame(loop)
  })
  await resetTrace(page)
  await rightClickMenu(page, 'leisure')
  await page.waitForTimeout(5900)
  await page.evaluate(() => { window.__stopFootSample = true })
  await sampler
  const after = await trace(page)
  const samples = await page.evaluate(() => window.__footSamples)
  const placeDraws = after.draws.filter((d) => String(d.img).includes('place.png'))
  const relaxDraws = after.draws.filter((d) => (d.w === 2688 && d.h === 1512))
  // 水杯 overlay（2x 源：48×86 → 96×172，y=670*2=1340）
  const overlayDraws = relaxDraws.filter((d) => d.sw === 96 && d.sh === 172 && Math.round(d.sy) === 1340)
  const overlayAlphas = overlayDraws.map((d) => ({ t: d.t, alpha: d.alpha }))
  const firstPlaceT = placeDraws[0]?.t ?? 0
  const lastPlaceT = placeDraws[placeDraws.length - 1]?.t ?? 0
  const footNear = (t0, t1) => {
    const xs = samples.filter((s) => s.t >= t0 && s.t <= t1).map((s) => s.x)
    return xs.length ? { n: xs.length, avg: xs.reduce((a, b) => a + b, 0) / xs.length, min: Math.min(...xs), max: Math.max(...xs) } : null
  }
  const beforePlace = footNear(firstPlaceT - 220, firstPlaceT - 30)
  const duringPlace = footNear(firstPlaceT + 10, lastPlaceT - 10)
  const afterPlace = footNear(lastPlaceT + 80, lastPlaceT + 300)
  const footSpread = beforePlace && duringPlace && afterPlace
    ? Math.max(beforePlace.avg, duringPlace.avg, afterPlace.avg) - Math.min(beforePlace.avg, duringPlace.avg, afterPlace.avg)
    : null
  // 淡入/淡出：overlay 在 frame 4 起始（place 结束前后）递增，在末尾递减。
  const earlyAlphas = overlayAlphas.slice(0, 14).map((o) => o.alpha)
  const lateAlphas = overlayAlphas.slice(-12).map((o) => o.alpha)
  const hasFadeIn = earlyAlphas.some((a) => a > 0.02 && a < 0.95)
  const hasFadeOut = lateAlphas.some((a) => a > 0.02 && a < 0.95)
  const fullArea = 1280 * 720
  const fullClears = after.clears.filter((c) => c.w * c.h >= fullArea * 0.8).length
  const maxClearArea = Math.max(0, ...after.clears.map((c) => c.w * c.h))
  report.details.relax = {
    placeDraws: placeDraws.length,
    placeSteps: [...new Set(placeDraws.map((d) => Math.round(d.sx)))].sort((a, b) => a - b),
    overlayDraws: overlayDraws.length,
    overlayEarlyAlphas: earlyAlphas.map((a) => +a.toFixed(2)),
    overlayLateAlphas: lateAlphas.map((a) => +a.toFixed(2)),
    foot: { beforePlace, duringPlace, afterPlace, spread: footSpread },
    fullClears,
    maxClearArea,
  }
  report.checks.relaxPlacementFourSteps = placeDraws.length >= 4 && [39, 361, 670, 976].every((x) => placeDraws.some((d) => Math.round(d.sx) === x))
  report.checks.relaxPlacementFootAligned = footSpread !== null && footSpread <= 2.5
  report.checks.relaxBottleFadeIn = hasFadeIn
  report.checks.relaxBottleFadeOut = hasFadeOut
  report.checks.relaxDirtyClearOnly = fullClears === 0 && maxClearArea < fullArea * 0.5
  await context.close()
}

// ---------------------------------------------------------------- E. 睡觉→唤醒无逐帧缩放脉冲
{
  const { context, page } = await openPage()
  await page.mouse.move(10, 10)
  await page.waitForTimeout(300)
  await rightClickMenu(page, 'rest')
  await page.waitForTimeout(4300)
  // 打开菜单期间仍在播放睡眠呼吸。从唤醒点击的捕获阶段开始记录，保留首帧。
  await page.evaluate(() => {
    function startWake(event) {
      if (!event.target.closest?.('.xiaoxi-pet-menu__item[data-action="rest"]')) return
      document.removeEventListener('click', startWake, true)
      window.__trace.draws = []
      window.__trace.clears = []
      window.__trace.rotates = []
      window.__trace.wakeClicked = true
    }
    document.addEventListener('click', startWake, true)
  })
  await rightClickMenu(page, 'rest')
  await page.waitForTimeout(2400)
  const after = await trace(page)
  const sleepDraws = after.draws.filter((d) => (d.w === 1344 && d.h === 1512) || (d.w === 1344 && d.h === 756))
  const wakeScales = sleepDraws.map((d) => Math.abs(d.a)).filter((v) => Number.isFinite(v))
  const wakeCells = sleepDraws.map((d) => `${Math.round(d.sx)}/${Math.round(d.sy)}`)
  const outfitBack = after.draws.some((d) => (d.w === 1600 && d.h === 800) || String(d.src).includes('/assets/outfits/'))
  report.details.sleep = {
    sleepDraws: sleepDraws.length,
    wakeCells: [...new Set(wakeCells)].slice(0, 20),
    scaleMin: wakeScales.length ? Math.min(...wakeScales) : null,
    scaleMax: wakeScales.length ? Math.max(...wakeScales) : null,
    outfitBack,
  }
  report.checks.sleepWakeFramesPlayed = after.wakeClicked === true && sleepDraws.length >= 4
  report.checks.sleepWakeNoSettlePulse = wakeScales.length > 0 && Math.min(...wakeScales) >= 0.999 && Math.max(...wakeScales) <= 1.001
  report.checks.sleepWakeReturnsToOutfit = outfitBack
  await context.close()
}

// 同套装素材晚到时不能在一轮招手中途改变持物状态。
{
  const { context, page, releaseReminder } = await openPage({ holdReminder: true })
  for (const ready of [false, true]) {
    await resetTrace(page)
    await page.evaluate(() => window.__XIAOXI_ACTION_FLOW__.play('wave'))
    await page.waitForFunction(() => window.__trace.draws.some(d => d.img === 'wave_sport_8f.png'), null, {timeout: 3500})
    if (!ready) releaseReminder()
    await page.waitForFunction(() => window.__XIAOXI_ACTION_FLOW__.snapshot().state === 'idle')
    const frames = (await trace(page)).draws.filter(d => d.sw === 192 && d.sh === 448)
    report.checks[ready ? 'tabletNextWave' : 'noMidWaveSwap'] =
      new Set(frames.map(d => d.img + d.sx)).size === 10 && frames.every(d => d.wardrobe === ready)
    await page.waitForTimeout(550)
  }
  await context.close()
}

await browser.close()
const failed = Object.entries(report.checks).filter(([, v]) => !v).map(([k]) => k)
report.allOk = failed.length === 0 && report.errors.length === 0 && report.badResponses.length === 0
report.failed = failed
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2))
console.log(JSON.stringify({ allOk: report.allOk, failed, checks: report.checks, errors: report.errors, badResponses: report.badResponses, details: report.details }, null, 2))
if (!report.allOk) process.exitCode = 1
