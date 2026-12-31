// 小析桌宠「图层建模 + 动作切帧稳定性」Edge headless 实机验收：
// 1) 4 套穿搭 calm(idle) vs wave：先抓当前穿搭 idle_1 的 110ms 过渡缓冲，再起播 8 帧 wave；
// 2) 记录每帧真实 Canvas 变换矩阵/alpha/composite 与 src/sx，断言无双翻、无叠影、无 console/pageerror；
// 3) 输出真实 Canvas 帧 PNG 供像素级复核（脚底基线 y 严格重合、头/脚水平重心无瞬移）；
// 4) 额外验证 prefers-reduced-motion 下跳过过渡缓冲/微呼吸，仅画静态朝向帧。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-action-layers-20270101')
mkdirSync(OUT, { recursive: true })
const BASE = process.env.XIAOXI_VERIFY_BASE_URL || 'http://127.0.0.1:5173'
const EDGE = process.env.XIAOXI_VERIFY_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const OUTFITS = [
  { canonical: 'sport', pack: 'sport' },
  { canonical: 'casual', pack: 'training' },
  { canonical: 'study', pack: 'review' },
  { canonical: 'rest', pack: 'rest' },
]
const EXPECTED_WAVE_SX = [0, 192, 384, 576, 768, 960, 1152, 1344]
const ROI = { x: 1120, y: 550, w: 160, h: 170 }

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { base: BASE, outfits: {}, reducedMotion: null, badResponses: [], consoleErrors: [] }

async function newPageWithHooks(context) {
  const page = await context.newPage()
  page.on('response', (res) => {
    if (res.status() >= 400) report.badResponses.push({ status: res.status(), path: new URL(res.url()).pathname })
  })
  page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text().slice(0, 260)) })
  page.on('pageerror', (e) => report.consoleErrors.push('pageerror:' + String(e).slice(0, 260)))
  await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
    if (route.request().resourceType() === 'eventsource') return route.fulfill({ status: 204 })
    const path = new URL(route.request().url()).pathname
    const json = path.endsWith('/me') ? { id: 777, role: 'STUDENT', login: 'pet_fixture', displayName: '虚构学生', mustChangePassword: false }
      : path.endsWith('/csrf') ? { token: 'fixture', headerName: 'X-XSRF-TOKEN' }
        : path.endsWith('/assistant/status') ? { enabled: true, aiEnabled: true, modelMode: 'GLOBAL', modelLabel: 'Fixture', reason: null }
          : path.endsWith('/pet/state') ? { persisted: false, intimacy: 0 }
            : path.endsWith('/daily-summary') ? { consents: {}, training3d: {}, diet3d: {}, todaySessions: [], notices: [], unreadNotifications: 0 }
              : path.endsWith('/weather') ? { degraded: true, source: 'DEMO', demo: true }
                : []
    return route.fulfill({ json })
  })
  await page.addInitScript(() => {
    const now = new Date()
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
    localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
    localStorage.setItem('xiaoxi.pet.debug.v1', '1')
    localStorage.setItem('xiaoxi.greeting.dndDate.v1', day)
    window.__draws = []
    window.__frames = []
    const orig = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      if (this.canvas?.classList?.contains('xiaoxi-rig-canvas')) {
        const img = args[0]
        const src = img && img.src ? String(img.src) : 'bitmap'
        let m = null
        try { m = typeof this.getTransform === 'function' ? this.getTransform() : null } catch { m = null }
        window.__draws.push({
          t: Math.round(performance.now()),
          src: src.replace(location.origin, ''),
          sx: args.length >= 9 ? args[1] : null,
          sy: args.length >= 9 ? args[2] : null,
          sw: args.length >= 9 ? args[3] : null,
          sh: args.length >= 9 ? args[4] : null,
          dw: args.length >= 9 ? args[7] : null,
          dh: args.length >= 9 ? args[8] : null,
          a: m ? Number(m.a.toFixed(4)) : null,
          d: m ? Number(m.d.toFixed(4)) : null,
          e: m ? Number(m.e.toFixed(3)) : null,
          f: m ? Number(m.f.toFixed(3)) : null,
          alpha: Number(this.globalAlpha),
          comp: this.globalCompositeOperation,
        })
        if (window.__draws.length > 5000) window.__draws.splice(0, 2500)
      }
      return orig.apply(this, args)
    }
    // 画面帧采样器：Canvas 出现后持续监听最新一次 drawImage 签名，签名变化即抓取 ROI 像素与 bbox。
    const roi = { x: 1120, y: 550, w: 160, h: 170 }
    function waitCanvas() {
      const canvas = document.querySelector('.xiaoxi-rig-canvas')
      if (!canvas) { setTimeout(waitCanvas, 16); return }
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      let lastSig = ''
      let lastA = null
      const started = performance.now()
      function tick() {
        if (performance.now() - started > 2800) return
        const d = window.__draws[window.__draws.length - 1]
        if (d) {
          const sig = `${d.src}|${d.sx}|${d.sw}`
          const isBitmapIdle = d.src === 'bitmap' && d.sw === 200 && d.dw === 128
          // 过渡缓冲的 uniformScale 只改变变换矩阵 a，不换 src/sx；对 bitmap idle 的缩放变化额外抓帧。
          const scaleChanged = isBitmapIdle && lastA !== null && Math.abs((d.a ?? 1) - lastA) > 0.003
            && window.__frames.filter((f) => f.draw.src === 'bitmap').length < 14
          lastA = d.a
          if (sig !== lastSig || scaleChanged) {
            lastSig = sig
            const img = ctx.getImageData(roi.x, roi.y, roi.w, roi.h)
            let minX = 999, minY = 999, maxX = -1, maxY = -1, count = 0
            for (let y = 0; y < roi.h; y++) {
              for (let x = 0; x < roi.w; x++) {
                if (img.data[(y * roi.w + x) * 4 + 3] > 64) {
                  count++
                  if (x < minX) minX = x
                  if (x > maxX) maxX = x
                  if (y < minY) minY = y
                  if (y > maxY) maxY = y
                }
              }
            }
            const tmp = document.createElement('canvas')
            tmp.width = roi.w
            tmp.height = roi.h
            tmp.getContext('2d').putImageData(img, 0, 0)
            window.__frames.push({
              t: d.t,
              sig,
              draw: { src: d.src, sx: d.sx, sw: d.sw, sh: d.sh, a: d.a, d: d.d, e: d.e, f: d.f, alpha: d.alpha, comp: d.comp },
              bbox: count ? { minX: minX + roi.x, minY: minY + roi.y, maxX: maxX + roi.x, maxY: maxY + roi.y, width: maxX - minX + 1, height: maxY - minY + 1, count } : null,
              dataUrl: tmp.toDataURL('image/png'),
            })
          }
        }
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    }
    waitCanvas()
  })
  return page
}

async function loadScene(page, outfit, preset) {
  await page.evaluate(({ canonical, preset }) => {
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', canonical)
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
    localStorage.setItem('xiaoxi.pet.framePreset.v1', preset)
  }, { canonical: outfit.canonical, preset })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.xiaoxi-rig-canvas', { timeout: 20000 })
  await page.waitForFunction(() => (window.__draws?.length ?? 0) > 2, null, { timeout: 15000 })
}

async function snapshotCanvas(page, name) {
  const snap = await page.evaluate((roi) => {
    const canvas = document.querySelector('.xiaoxi-rig-canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const img = ctx.getImageData(roi.x, roi.y, roi.w, roi.h)
    let minX = 999, minY = 999, maxX = -1, maxY = -1, count = 0
    for (let y = 0; y < roi.h; y++) {
      for (let x = 0; x < roi.w; x++) {
        if (img.data[(y * roi.w + x) * 4 + 3] > 64) {
          count++
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }
    const tmp = document.createElement('canvas')
    tmp.width = roi.w
    tmp.height = roi.h
    tmp.getContext('2d').putImageData(img, 0, 0)
    return {
      dataUrl: tmp.toDataURL('image/png'),
      bbox: count ? { minX: minX + roi.x, minY: minY + roi.y, maxX: maxX + roi.x, maxY: maxY + roi.y, width: maxX - minX + 1, height: maxY - minY + 1, count } : null,
    }
  }, ROI)
  const { dataUrl, ...rest } = snap
  writeFileSync(resolve(OUT, `${name}.png`), Buffer.from(dataUrl.split(',')[1], 'base64'))
  return rest
}

const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
const page = await newPageWithHooks(context)
await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.xiaoxi-rig-canvas', { timeout: 20000 })

for (const outfit of OUTFITS) {
  const entry = { pack: outfit.pack }
  // A) calm(idle) 基准：等绘制到 idle_1（sx=0）再抓帧，确保与 wave 过渡缓冲同帧同基线
  await loadScene(page, outfit, 'calm')
  await page.waitForFunction(() => {
    const d = window.__draws[window.__draws.length - 1]
    return d && d.src === 'bitmap' && d.sw === 200 && d.sh === 200 && d.dw === 128 && d.sx === 0
  }, null, { timeout: 12000, polling: 16 }).catch(() => {})
  await page.waitForTimeout(24)
  entry.calm = await snapshotCanvas(page, `calm-${outfit.pack}`)
  const calmDraws = await page.evaluate(() => window.__draws.slice())
  // 穿搭图集解码为 ImageBitmap（无 img.src）：idle_1 取 sx=0、单格 200×200、绘制 128（sport 在 row0/sy=0，其余三套在 row1/sy=200）。
  const calmIdleDraws = calmDraws.filter((d) => d.src === 'bitmap' && d.sw === 200 && d.sh === 200 && d.dw === 128 && d.sx === 0)
  entry.calm.lastDraw = calmIdleDraws[calmIdleDraws.length - 1] ?? null

  // B) wave 预置：完整采样 110ms 过渡缓冲 + 8 帧招手
  await loadScene(page, outfit, 'wave')
  await page.waitForTimeout(1700)
  const sampled = await page.evaluate(() => ({
    draws: window.__draws.slice(),
    frames: window.__frames.map(({ dataUrl, ...rest }) => ({ ...rest, dataUrl })),
  }))
  const outfitSrc = `/assets/outfits/${outfit.pack}/spritesheet_all.png`
  const waveSrc = `/characters/xiaoxi/actions/wave_${outfit.pack}_8f.png`
  const firstWaveIdx = sampled.draws.findIndex((d) => d.src.includes(waveSrc))
  const firstWaveDrawT = firstWaveIdx >= 0 ? sampled.draws[firstWaveIdx].t : null
  // 过渡缓冲 = 首个 wave 图集绘制之前 180ms 窗口内的 bitmap idle_1（sw=200, dw=128，含等比微呼吸变换）。
  const transitionDraws = firstWaveIdx >= 0
    ? sampled.draws.slice(0, firstWaveIdx).filter((d) => d.src === 'bitmap' && d.sx === 0 && d.sw === 200 && d.dw === 128 && d.t >= firstWaveDrawT - 180)
    : []
  const waveDraws = sampled.draws.filter((d) => d.src.includes(waveSrc))
  const waveFrames = sampled.frames.filter((f) => f.draw.src.includes(waveSrc))
  const transitionFrames = sampled.frames.filter((f) => f.draw.src === 'bitmap' && f.draw.sx === 0 && f.draw.sw === 200 && f.t >= (firstWaveDrawT ?? Infinity) - 220 && f.t <= (firstWaveDrawT ?? Infinity) + 5)
  const allWaveDraws = waveDraws.length > 0
  const sxs = [...new Set(waveDraws.map((d) => d.sx))].sort((a, b) => a - b)
  const firstTransitionT = transitionDraws[0]?.t ?? null
  const firstWaveT = waveDraws[0]?.t ?? null
  const lastTransitionT = transitionDraws[transitionDraws.length - 1]?.t ?? null
  const transitionMs = firstTransitionT !== null && firstWaveT !== null ? firstWaveT - firstTransitionT : null
  const transitionScaleMax = transitionDraws.reduce((mx, d) => Math.max(mx, d.a ?? 0), 0)
  const transitionScaleMin = transitionDraws.reduce((mn, d) => Math.min(mn, d.a ?? 99), 99)
  const stateOk = sampled.draws.every((d) => d.alpha === 1 && d.comp === 'source-over')
  const uniformOk = waveDraws.every((d) => d.a !== null && d.d !== null && Math.abs(d.a - d.d) < 1e-3)
  // 过渡缓冲期间所有帧变换的 e/f 应与 calm idle 基线一致（同一穿搭 idle_1 同源）
  const calmBase = entry.calm.lastDraw
  entry.transition = {
    drawCount: transitionDraws.length,
    firstT: firstTransitionT,
    lastT: lastTransitionT,
    firstWaveT,
    transitionMs,
    scaleMin: Number(transitionScaleMin.toFixed(4)),
    scaleMax: Number(transitionScaleMax.toFixed(4)),
    scaleAnimated: transitionDraws.some((d) => (d.a ?? 1) > 1.0005),
    baselineAlignedWithCalm: firstTransitionT !== null && calmBase !== null
      ? Math.abs((transitionDraws[0]?.e ?? 0) - (calmBase.e ?? 0)) < 0.01 && Math.abs((transitionDraws[0]?.f ?? 0) - (calmBase.f ?? 0)) < 0.01
      : false,
  }
  entry.wave = {
    drawCount: waveDraws.length,
    frameSources: sxs,
    framesComplete: JSON.stringify(sxs) === JSON.stringify(EXPECTED_WAVE_SX),
    frameTimingsMs: (() => {
      const firstTs = {}
      for (const d of waveDraws) if (firstTs[d.sx] === undefined) firstTs[d.sx] = d.t
      return EXPECTED_WAVE_SX.map((sx) => firstTs[sx] ?? null)
    })(),
    baselineFPerFrame: (() => {
      const firsts = {}
      for (const d of waveDraws) if (firsts[d.sx] === undefined) firsts[d.sx] = d
      return EXPECTED_WAVE_SX.map((sx) => firsts[sx] ?? null).map((d) => (d ? { sx: d.sx, a: d.a, e: d.e, f: d.f } : null))
    })(),
  }
  entry.checks = {
    transitionDrawnBeforeWave: transitionDraws.length >= 2 && firstWaveT !== null && firstTransitionT !== null && firstWaveT > firstTransitionT,
    transitionMsInRange: transitionMs !== null && transitionMs >= 90 && transitionMs <= 170,
    transitionBaselineLocked: entry.transition.baselineAlignedWithCalm,
    transitionScaleMicroBreath: entry.transition.scaleAnimated && transitionScaleMax < 1.03,
    waveFramesComplete: entry.wave.framesComplete,
    waveUniformScaleNoStretch: allWaveDraws && uniformOk,
    alphaCompositeClean: stateOk,
    reducedMotionNotSet: true,
  }
  // 保存实机帧 PNG（过渡 + 8 帧）
  writeFileSync(resolve(OUT, `wave-${outfit.pack}-frames.json`), JSON.stringify({
    transition: transitionFrames.map((f) => ({ t: f.t, draw: f.draw, bbox: f.bbox })),
    wave: waveFrames.map((f) => ({ t: f.t, draw: f.draw, bbox: f.bbox })),
    allWaveDraws: waveDraws.slice(0, 80),
  }, null, 2))
  transitionFrames.forEach((f, i) => {
    writeFileSync(resolve(OUT, `transition-${outfit.pack}-${i}.png`), Buffer.from(f.dataUrl.split(',')[1], 'base64'))
  })
  waveFrames.forEach((f, i) => {
    const idx = EXPECTED_WAVE_SX.indexOf(f.draw.sx)
    writeFileSync(resolve(OUT, `wave-${outfit.pack}-f${idx >= 0 ? idx : i}.png`), Buffer.from(f.dataUrl.split(',')[1], 'base64'))
  })
  report.outfits[outfit.pack] = entry
}

// C) prefers-reduced-motion：跳过过渡缓冲与微呼吸，只保持静态朝向帧
const reducedCtx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN', reducedMotion: 'reduce' })
const reducedPage = await newPageWithHooks(reducedCtx)
await reducedPage.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
await reducedPage.waitForSelector('.xiaoxi-rig-canvas', { timeout: 20000 })
await loadScene(reducedPage, OUTFITS[0], 'wave')
await reducedPage.waitForTimeout(1300)
const reducedDraws = await reducedPage.evaluate(() => window.__draws.slice())
const reducedWaveSrc = '/characters/xiaoxi/actions/wave_sport_8f.png'
const rFirstIdx = reducedDraws.findIndex((d) => d.src.includes(reducedWaveSrc))
const rFirstT = rFirstIdx >= 0 ? reducedDraws[rFirstIdx].t : null
const reducedWave = reducedDraws.filter((d) => d.src.includes(reducedWaveSrc))
const reducedTransition = rFirstIdx >= 0
  ? reducedDraws.slice(0, rFirstIdx).filter((d) => d.src === 'bitmap' && d.sx === 0 && d.sw === 200 && d.dw === 128 && d.t >= rFirstT - 150)
  : []
const reducedSx = [...new Set(reducedWave.map((d) => d.sx))]
report.reducedMotion = {
  waveDrawCount: reducedWave.length,
  waveFrameSources: reducedSx,
  preloadPlaceholderDrawCount: reducedTransition.length,
  staticFrame0Only: reducedWave.length > 0 && reducedSx.length === 1 && reducedSx[0] === 0,
  noScaleBreath: reducedWave.every((d) => Math.abs((d.a ?? 0) - 0.3553) < 0.01),
  noTransitionBreath: reducedTransition.every((d) => (d.a ?? 1) <= 1.0001 && (d.d ?? 1) <= 1.0001),
  alphaClean: reducedWave.every((d) => d.alpha === 1 && d.comp === 'source-over'),
}
report.reducedMotion.ok = report.reducedMotion.staticFrame0Only
  && report.reducedMotion.noTransitionBreath
  && report.reducedMotion.noScaleBreath
  && report.reducedMotion.alphaClean
await reducedCtx.close()

const all = Object.values(report.outfits)
report.checks = {
  allOutfitsTransition: all.every((o) => o.checks.transitionDrawnBeforeWave && o.checks.transitionMsInRange),
  allOutfitsTransitionBaseline: all.every((o) => o.checks.transitionBaselineLocked),
  allOutfitsMicroBreath: all.every((o) => o.checks.transitionScaleMicroBreath),
  allOutfitsWaveFrames: all.every((o) => o.checks.waveFramesComplete),
  allOutfitsUniformScale: all.every((o) => o.checks.waveUniformScaleNoStretch),
  allOutfitsAlphaClean: all.every((o) => o.checks.alphaCompositeClean),
  reducedMotionOk: report.reducedMotion.ok,
  noBadResponses: report.badResponses.length === 0,
  noConsoleErrors: report.consoleErrors.length === 0,
}
report.allOk = Object.values(report.checks).every(Boolean)
writeFileSync(resolve(OUT, 'report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify({
  allOk: report.allOk,
  checks: report.checks,
  outfits: Object.fromEntries(Object.entries(report.outfits).map(([pack, o]) => [pack, {
    checks: o.checks,
    transitionMs: o.transition.transitionMs,
    transitionDraws: o.transition.drawCount,
    transitionScale: [o.transition.scaleMin, o.transition.scaleMax],
    waveFrames: o.wave.frameSources,
    waveBaselineF: o.wave.baselineFPerFrame,
    calm: o.calm.bbox,
  }])),
  reducedMotion: report.reducedMotion,
  errors: report.consoleErrors.slice(0, 5),
  badResponses: report.badResponses.slice(0, 5),
}, null, 2))
await browser.close()
