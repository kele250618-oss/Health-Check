// 小析「悬停中摸摸头 / 拖拽打断」专项回归验收（Edge headless + Vite dev 5173 + mock API）：
// A. 双击摸摸头时鼠标不离开（正常双击路径）：16 帧完整播放 → 淡出收尾 → 直接回待机，不再从头补播一整轮悬停招手；
//    第二次双击仍可正常摸头；鼠标离开再悬停仍会触发一次招手（不破坏悬停招手）。
// B1. 悬停招手途中拎起拖拽：拖拽/落点后不补播招手；松手回正旋转逐帧衰减；落点附近无旧位置残影；离开再悬停仍能招手。
// B2. 摸摸头途中拎起：摸头立即中断，拖拽/落点后不补播招手，松手回正正常。
// 运行：node tests/e2e/xiaoxi_hover_pat_drag_verify.mjs
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-hover-pat-drag-20270101')
mkdirSync(OUT, { recursive: true })
const BASE = process.env.XIAOXI_HPD_BASE || 'http://127.0.0.1:5173'
const EDGE = process.env.XIAOXI_HPD_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const HEADPAT_SX = Array.from({ length: 16 }, (_, i) => i * 192)
const WAVE_SX = [0, 192, 384, 576, 768, 960, 1152, 1344]

const report = { base: BASE, checks: {}, details: {}, errors: [], badResponses: [] }
const browser = await chromium.launch({ executablePath: EDGE, headless: true })

async function openPage() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
  const page = await context.newPage()
  await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
    if (route.request().resourceType() === 'eventsource') return route.fulfill({ status: 204 })
    const path = new URL(route.request().url()).pathname
    const json = path.endsWith('/me') ? { id: 777, role: 'STUDENT', login: 'pet_fixture', displayName: '虚构学生', mustChangePassword: false }
      : path.endsWith('/csrf') ? { token: 'fixture', headerName: 'X-XSRF-TOKEN' }
        : path.endsWith('/assistant/status') ? { enabled: true, aiEnabled: true, modelMode: 'GLOBAL', modelLabel: 'Fixture', reason: null }
          : path.endsWith('/pet/state') ? { persisted: false, intimacy: 0 }
            : path.endsWith('/daily-summary') ? { consents: {}, training3d: {}, diet3d: {}, todaySessions: [], notices: [], unreadNotifications: 0 }
              : path.endsWith('/weather') ? { degraded: true, source: 'DEMO', demo: true } : []
    return route.fulfill({ json })
  })
  page.on('console', (m) => { if (m.type() === 'error') report.errors.push({ where: 'console', text: m.text().slice(0, 240) }) })
  page.on('pageerror', (e) => report.errors.push({ where: 'pageerror', text: String(e).slice(0, 240) }))
  page.on('response', (res) => { if (res.status() >= 400) report.badResponses.push({ status: res.status(), path: new URL(res.url()).pathname }) })
  await page.addInitScript(() => {
    localStorage.clear()
    localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'sport')
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
    window.__trace = { draws: [] }
    const origDraw = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      try {
        if (this.canvas?.classList.contains('xiaoxi-rig-canvas')) {
          const img = args[0]
          const src = img && (img.currentSrc || img.src) ? String(img.currentSrc || img.src) : ''
          const m = this.getTransform()
          const nine = args.length >= 9
          window.__trace.draws.push({
            t: performance.now(),
            src: src ? new URL(src).pathname : `bitmap:${img?.width}x${img?.height}`,
            sx: nine ? args[1] : 0,
            alpha: this.globalAlpha,
            a: m.a, b: m.b,
            dx: nine ? args[5] : args[1],
            dy: nine ? args[6] : args[2],
          })
        }
      } catch { /* ignore */ }
      return origDraw.apply(this, args)
    }
  })
  await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
  const close = page.locator('.xiaoxi-greeting__close').first()
  if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
  await page.waitForSelector('.xiaoxi-fab--living', { timeout: 25000 })
  await page.waitForTimeout(1400)
  return { context, page }
}

const fabBox = (page) => page.locator('.xiaoxi-fab').first().boundingBox()
const resetTrace = (page) => page.evaluate(() => { window.__trace.draws = [] })
const trace = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__trace.draws)))
const stateOf = (page) => page.evaluate(() => ({
  t: Math.round(performance.now()),
  overlayAction: document.querySelector('.xiaoxi-pet-overlay')?.getAttribute('data-action-name') ?? null,
  petAction: document.querySelector('.xiaoxi-root')?.getAttribute('data-pet-action') ?? null,
  preset: document.querySelector('.xiaoxi-root')?.getAttribute('data-pet-preset') ?? null,
}))
const uniqueSx = (draws) => [...new Set(draws.map((d) => Math.round(d.sx)))].sort((a, b) => a - b)
const isHeadpat = (d) => d.src.includes('headpat_')
const isWave = (d) => d.src.includes('wave_')
const isOutfit = (d) => d.src === 'bitmap:1600x800' || d.src.includes('/assets/outfits/')

async function scanAlphaBbox(page) {
  return page.evaluate(() => {
    const cv = document.querySelector('canvas.xiaoxi-rig-canvas')
    if (!cv) return null
    const w = cv.width, h = cv.height
    const data = cv.getContext('2d').getImageData(0, 0, w, h).data
    let minX = w, minY = h, maxX = -1, maxY = -1, count = 0
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 8) {
          count += 1
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }
    return { w, h, count, minX, minY, maxX, maxY }
  })
}

const fadeInfo = (hp) => {
  const fades = hp.filter((d) => d.alpha > 0.001 && d.alpha < 0.999)
  return { count: fades.length, alphas: fades.map((d) => +d.alpha.toFixed(2)) }
}

// ---------------------------------------------------------------- A. 悬停中双击摸头（正常路径）
{
  const { context, page } = await openPage()
  const box = await fabBox(page)
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2
  await page.mouse.move(10, 10)
  await page.waitForTimeout(250)
  const beforeStates = []
  await page.mouse.move(cx, cy)
  await page.waitForTimeout(160) // 悬停招手（入场缓冲/首帧）
  beforeStates.push(await stateOf(page))
  await resetTrace(page)
  await page.mouse.dblclick(cx, cy) // 鼠标保持悬停
  const samples = []
  for (let i = 0; i < 32; i += 1) { await page.waitForTimeout(100); samples.push(await stateOf(page)) }
  const tr = await trace(page)
  const hp = tr.filter(isHeadpat)
  const wave = tr.filter(isWave)
  const hpLastT = hp.length ? hp[hp.length - 1].t : null
  const fades = fadeInfo(hp)
  const afterPat = await stateOf(page)
  await page.screenshot({ path: `${OUT}/A-pat-while-hover-idle.png`, clip: { x: Math.max(0, cx - 120), y: Math.max(0, cy - 160), width: 240, height: 220 } }).catch(() => {})

  // 第二次双击：仍应完整摸头 + 淡出，不补播招手
  await resetTrace(page)
  await page.mouse.dblclick(cx, cy)
  const samples2 = []
  for (let i = 0; i < 32; i += 1) { await page.waitForTimeout(100); samples2.push(await stateOf(page)) }
  const tr2 = await trace(page)
  const hp2 = tr2.filter(isHeadpat)
  const wave2 = tr2.filter(isWave)
  const hp2LastT = hp2.length ? hp2[hp2.length - 1].t : null
  const fades2 = fadeInfo(hp2)

  // 鼠标离开再悬停：应重新触发一次招手
  await page.mouse.move(10, 10)
  await page.waitForTimeout(600)
  await resetTrace(page)
  await page.mouse.move(cx, cy)
  await page.waitForTimeout(1800)
  const tr3 = await trace(page)
  const wave3 = tr3.filter(isWave)
  const hp3 = tr3.filter(isHeadpat)
  const afterRehover = await stateOf(page)

  report.details.headpatWhileHover = {
    beforePatAction: beforeStates[0]?.overlayAction ?? null,
    headpat: { count: hp.length, frames: uniqueSx(hp), spanMs: hp.length ? +(hpLastT - hp[0].t).toFixed(1) : null, fades },
    waveBeforePat: wave.filter((d) => d.t < (hp[0]?.t ?? 0)).length,
    waveAfterPat: wave.filter((d) => hpLastT !== null && d.t > hpLastT).length,
    afterPat: { overlayAction: afterPat.overlayAction, petAction: afterPat.petAction, preset: afterPat.preset },
    secondPat: {
      headpatCount: hp2.length,
      frames: uniqueSx(hp2),
      fades: fades2,
      waveAfterPat: wave2.filter((d) => hp2LastT !== null && d.t > hp2LastT).length,
      finalState: samples2[samples2.length - 1],
    },
    rehover: {
      waveFrames: uniqueSx(wave3),
      waveCount: wave3.length,
      headpatCount: hp3.length,
      spanMs: wave3.length ? +(wave3[wave3.length - 1].t - wave3[0].t).toFixed(1) : null,
      after: { overlayAction: afterRehover.overlayAction, petAction: afterRehover.petAction },
    },
    samplesTail: samples.slice(-4),
  }
  report.checks.headpatAll16FramesWhileHovering = JSON.stringify(uniqueSx(hp)) === JSON.stringify(HEADPAT_SX)
  report.checks.headpatExitFadeWhileHovering = fades.count >= 2 && fades.alphas.every((a) => a < 0.95) && fades.alphas[fades.alphas.length - 1] < 0.3
  report.checks.noWaveReplayAfterHeadpat = hpLastT !== null && report.details.headpatWhileHover.waveAfterPat === 0
  report.checks.headpatReturnsToIdle = afterPat.overlayAction === 'idle' && afterPat.petAction === 'idle'
  report.checks.secondHeadpatStillPlays = JSON.stringify(uniqueSx(hp2)) === JSON.stringify(HEADPAT_SX) && fades2.count >= 2
  report.checks.secondHeadpatNoWaveReplay = report.details.headpatWhileHover.secondPat.waveAfterPat === 0
  report.checks.rehoverStillWavesOnce = JSON.stringify(uniqueSx(wave3)) === JSON.stringify(WAVE_SX) && hp3.length === 0 && afterRehover.overlayAction === 'idle'
  await context.close()
}

// ---------------------------------------------------------------- B1. 悬停招手途中拎起拖拽
{
  const { context, page } = await openPage()
  const box = await fabBox(page)
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2
  await page.mouse.move(10, 10)
  await page.waitForTimeout(250)
  await page.mouse.move(cx, cy)
  await page.waitForTimeout(160)
  const beforeDrag = await stateOf(page)
  await page.mouse.down()
  // 先小幅移动进入拎起（拖拽态建立后再清空 trace，避免把 pointerdown 首帧仍画悬停招手算作拖拽期绘制）
  await page.mouse.move(cx - 40, cy - 10, { steps: 3 })
  await page.waitForTimeout(90)
  await resetTrace(page)
  await page.mouse.move(cx - 260, cy - 40, { steps: 10 })
  await page.waitForTimeout(450)
  const duringState = await stateOf(page)
  const trDuring = await trace(page)
  await resetTrace(page)
  await page.mouse.up()
  await page.waitForTimeout(60)
  const dropState = await stateOf(page)
  const samples = []
  for (let i = 0; i < 16; i += 1) { await page.waitForTimeout(100); samples.push(await stateOf(page)) }
  const trPost = await trace(page)
  const postOutfit = trPost.filter(isOutfit)
  const postRotations = postOutfit.map((d) => Math.atan2(d.b, d.a))
  const postWave = trPost.filter(isWave)
  const postHeadpat = trPost.filter(isHeadpat)
  const bbox = await scanAlphaBbox(page)
  const dropped = await fabBox(page)
  await page.screenshot({ path: `${OUT}/B1-after-drag-drop.png`, clip: { x: Math.max(0, dropped.x - 100), y: Math.max(0, dropped.y - 90), width: 260, height: 220 } }).catch(() => {})
  // 离开再悬停：应重新触发一次招手
  const newBox = await fabBox(page)
  await page.mouse.move(10, 10)
  await page.waitForTimeout(600)
  await resetTrace(page)
  await page.mouse.move(newBox.x + newBox.width / 2, newBox.y + newBox.height / 2)
  await page.waitForTimeout(1800)
  const tr3 = await trace(page)
  const wave3 = tr3.filter(isWave)
  const afterRehover = await stateOf(page)

  const nearDrop = bbox && dropped && bbox.maxX <= dropped.x + dropped.width + 60 && bbox.minX >= dropped.x - 90
    && bbox.minY >= dropped.y - 90 && bbox.maxY <= dropped.y + dropped.height + 60
  const nonzero = postRotations.filter((r) => Math.abs(r) > 0.001)
  const decaysToZero = nonzero.length >= 2 && Math.abs(nonzero[0]) > 0.01
    && Math.abs(postRotations[postRotations.length - 1]) < 0.002

  report.details.dragDuringHoverWave = {
    beforeDrag: beforeDrag.overlayAction,
    duringDrag: duringState.overlayAction,
    waveDuringDrag: trDuring.filter(isWave).length,
    headpatDuringDrag: trDuring.filter(isHeadpat).length,
    dropState: { overlayAction: dropState.overlayAction, petAction: dropState.petAction },
    postDraws: { outfit: postOutfit.length, wave: postWave.length, headpat: postHeadpat.length },
    postWaveSx: uniqueSx(postWave),
    rotations: { nonzero: nonzero.length, first: postRotations.slice(0, 10).map((r) => +r.toFixed(4)), last: +postRotations[postRotations.length - 1].toFixed(4) },
    bbox,
    dropped: dropped ? { x: +dropped.x.toFixed(1), y: +dropped.y.toFixed(1), w: dropped.width, h: dropped.height } : null,
    nearDrop,
    rehover: { waveFrames: uniqueSx(wave3), waveCount: wave3.length, after: afterRehover.overlayAction },
    finalSample: samples[samples.length - 1],
  }
  report.checks.dragSuppressesHoverWave = trDuring.filter(isWave).length === 0 && trDuring.filter(isHeadpat).length === 0
  report.checks.noWaveAfterDrop = postWave.length === 0 && postHeadpat.length === 0
  report.checks.releaseSwayDecaysToZero = decaysToZero
  report.checks.noGhostAtOldPosition = Boolean(nearDrop)
  report.checks.dragRehoverStillWavesOnce = JSON.stringify(uniqueSx(wave3)) === JSON.stringify(WAVE_SX) && afterRehover.overlayAction === 'idle'
  await context.close()
}

// ---------------------------------------------------------------- B2. 摸摸头途中拎起拖拽
{
  const { context, page } = await openPage()
  const box = await fabBox(page)
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2
  await page.mouse.move(10, 10)
  await page.waitForTimeout(250)
  await resetTrace(page)
  await page.mouse.move(cx, cy)
  await page.waitForTimeout(160)
  await page.mouse.dblclick(cx, cy)
  await page.waitForTimeout(400)
  const beforeDrag = await stateOf(page)
  const hpBefore = (await trace(page)).filter(isHeadpat)
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx - 30, cy - 10, { steps: 2 })
  await page.waitForTimeout(90)
  await resetTrace(page)
  await page.mouse.move(cx - 250, cy - 50, { steps: 10 })
  await page.waitForTimeout(400)
  const duringState = await stateOf(page)
  const trDuring = await trace(page)
  await resetTrace(page)
  await page.mouse.up()
  await page.waitForTimeout(60)
  const dropState = await stateOf(page)
  for (let i = 0; i < 14; i += 1) await page.waitForTimeout(100)
  const trPost = await trace(page)
  const postOutfit = trPost.filter(isOutfit)
  const postRotations = postOutfit.map((d) => Math.atan2(d.b, d.a))
  const postWave = trPost.filter(isWave)
  const postHeadpat = trPost.filter(isHeadpat)
  const bbox = await scanAlphaBbox(page)
  const dropped = await fabBox(page)
  const nonzero = postRotations.filter((r) => Math.abs(r) > 0.001)
  const nearDrop = bbox && dropped && bbox.maxX <= dropped.x + dropped.width + 60 && bbox.minX >= dropped.x - 90
    && bbox.minY >= dropped.y - 90 && bbox.maxY <= dropped.y + dropped.height + 60

  report.details.headpatInterruptedByDrag = {
    beforeDrag: beforeDrag.overlayAction,
    headpatFramesBeforeDrag: uniqueSx(hpBefore).length,
    headpatDuringDrag: trDuring.filter(isHeadpat).length,
    waveDuringDrag: trDuring.filter(isWave).length,
    duringDrag: duringState.overlayAction,
    dropState: { overlayAction: dropState.overlayAction, petAction: dropState.petAction },
    postDraws: { outfit: postOutfit.length, wave: postWave.length, headpat: postHeadpat.length },
    rotations: { nonzero: nonzero.length, first: postRotations.slice(0, 8).map((r) => +r.toFixed(4)), last: +postRotations[postRotations.length - 1].toFixed(4) },
    bbox,
    dropped: dropped ? { x: +dropped.x.toFixed(1), y: +dropped.y.toFixed(1), w: dropped.width, h: dropped.height } : null,
    nearDrop,
  }
  report.checks.headpatClearedOnDrag = trDuring.filter(isHeadpat).length === 0
  report.checks.headpatInterruptNoWaveAfterDrop = postWave.length === 0 && postHeadpat.length === 0
  report.checks.headpatInterruptSwayDecays = nonzero.length >= 2 && Math.abs(nonzero[0]) > 0.01 && Math.abs(postRotations[postRotations.length - 1]) < 0.002
  report.checks.headpatInterruptNoGhost = Boolean(nearDrop)
  await context.close()
}

await browser.close()
const failed = Object.entries(report.checks).filter(([, v]) => !v).map(([k]) => k)
report.allOk = failed.length === 0 && report.errors.length === 0 && report.badResponses.length === 0
report.failed = failed
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2))
console.log(JSON.stringify({ allOk: report.allOk, failed, checks: report.checks, errors: report.errors, badResponses: report.badResponses, details: report.details }, null, 2))
if (!report.allOk) process.exitCode = 1
