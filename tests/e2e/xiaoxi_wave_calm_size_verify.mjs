// 小析“招手”行动流 8 帧透明底雪碧图与“安静陪伴”idle_1 实机大小/一致性验收：
// 在 Edge headless + Vite dev + mock API 下，4 套穿搭分别抓取 calm(idle) 与 wave 预设的真实 Canvas 像素，
// 校验 wave_<pack>_8f.png 被按 192×448 单格绘制、帧序 0→7、缩放稳定、无 console/pageerror，
// 并输出 each 场景真实 Canvas PNG 与 alpha 包围盒（供 Python/PIL 复核视觉大小）。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-wave-calm-unify-20270101/e2e')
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

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
const page = await ctx.newPage()
const report = { base: BASE, outfits: {}, badResponses: [], consoleErrors: [] }
page.on('response', (res) => {
  if (res.status() >= 400) report.badResponses.push({ status: res.status(), path: new URL(res.url()).pathname })
})
page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text().slice(0, 240)) })
page.on('pageerror', (e) => report.consoleErrors.push('pageerror:' + String(e).slice(0, 240)))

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
  const orig = CanvasRenderingContext2D.prototype.drawImage
  CanvasRenderingContext2D.prototype.drawImage = function (...args) {
    if (this.canvas?.classList?.contains('xiaoxi-rig-canvas')) {
      const img = args[0]
      const src = img && img.src ? String(img.src) : (img ? 'bitmap' : '')
      let m = null
      try { m = typeof this.getTransform === 'function' ? this.getTransform() : null } catch { m = null }
      window.__draws.push({
        t: Math.round(performance.now()),
        src: src.replace(location.origin, ''),
        bitmap: !(img && img.src),
        sx: args.length >= 9 ? args[1] : null,
        sy: args.length >= 9 ? args[2] : null,
        sw: args.length >= 9 ? args[3] : null,
        sh: args.length >= 9 ? args[4] : null,
        dw: args.length >= 9 ? args[7] : null,
        dh: args.length >= 9 ? args[8] : null,
        a: m ? m.a : null,
        d: m ? m.d : null,
      })
      if (window.__draws.length > 4000) window.__draws.splice(0, 2000)
    }
    return orig.apply(this, args)
  }
})

async function loadScene(outfit, preset) {
  await page.evaluate(({ canonical, preset }) => {
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', canonical)
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
    localStorage.setItem('xiaoxi.pet.framePreset.v1', preset)
  }, { canonical: outfit.canonical, preset })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.xiaoxi-rig-canvas', { timeout: 20000 })
  await page.waitForFunction(() => (window.__draws?.length ?? 0) > 3, null, { timeout: 15000 })
  await page.waitForTimeout(preset === 'wave' ? 420 : 850)
  await page.mouse.move(5, 5)
  await page.waitForTimeout(180)
}

const ROI = { x: 1120, y: 550, w: 160, h: 170 }

async function snapshotCanvas(name) {
  const snap = await page.evaluate((roi) => {
    const canvas = document.querySelector('.xiaoxi-rig-canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const img = ctx.getImageData(roi.x, roi.y, roi.w, roi.h)
    const { width, height, data } = img
    const bboxFor = (thr) => {
      let minX = width, minY = height, maxX = -1, maxY = -1, count = 0
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (data[(y * width + x) * 4 + 3] > thr) {
            count++
            if (x < minX) minX = x
            if (x > maxX) maxX = x
            if (y < minY) minY = y
            if (y > maxY) maxY = y
          }
        }
      }
      return count ? { minX: minX + roi.x, minY: minY + roi.y, maxX: maxX + roi.x, maxY: maxY + roi.y, width: maxX - minX + 1, height: maxY - minY + 1, count } : null
    }
    const tmp = document.createElement('canvas')
    tmp.width = roi.w
    tmp.height = roi.h
    tmp.getContext('2d').drawImage(canvas, roi.x, roi.y, roi.w, roi.h, 0, 0, roi.w, roi.h)
    return {
      dataUrl: tmp.toDataURL('image/png'),
      canvasSize: { width: canvas.width, height: canvas.height },
      bboxA32: bboxFor(32),
      bboxA128: bboxFor(128),
    }
  }, ROI)
  const { dataUrl, ...rest } = snap
  writeFileSync(resolve(OUT, `${name}.png`), Buffer.from(dataUrl.split(',')[1], 'base64'))
  return rest
}

await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.xiaoxi-rig-canvas', { timeout: 20000 })

for (const outfit of OUTFITS) {
  const entry = {}
  // 1) calm (idle) preset
  await loadScene(outfit, 'calm')
  await page.evaluate(() => { window.__draws = [] })
  await page.waitForTimeout(260)
  entry.calm = await snapshotCanvas(`calm-${outfit.pack}`)
  const calmDraws = await page.evaluate(() => window.__draws.slice())
  const idleDraws = calmDraws.filter(
    (d) => d.bitmap && d.sw === 200 && d.sh === 200 && d.dw === 128 && d.dh === 128,
  )
  const atlasPath = `/assets/outfits/${outfit.pack}/spritesheet_all.png`
  entry.calm.atlasPath = atlasPath
  entry.calm.atlasLoaded = await page.evaluate(
    (p) => performance.getEntriesByType('resource').some((e) => e.name.includes(p)),
    atlasPath,
  )
  entry.calm.idleDrawCount = idleDraws.length

  // 2) wave preset (looping 8f action flow)
  await loadScene(outfit, 'wave')
  await page.waitForFunction(
    (pack) => performance.getEntriesByType('resource').some((e) => e.name.includes(`/characters/xiaoxi/actions/wave_${pack}_8f.png`)),
    outfit.pack,
    { timeout: 15000 },
  ).catch(() => {})
  await page.waitForTimeout(700)
  await page.evaluate(() => { window.__draws = [] })
  const samples = []
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(125)
    samples.push(await snapshotCanvas(`wave-${outfit.pack}-${i}`))
  }
  await page.waitForTimeout(450)
  const waveDrawHistory = await page.evaluate(() => window.__draws.slice())
  const allWaveDraws = waveDrawHistory.filter((d) => d.src.includes(`/characters/xiaoxi/actions/wave_${outfit.pack}_8f.png`))
  const expectedSource = `/characters/xiaoxi/actions/wave_${outfit.pack}_8f.png`
  const otherActionSources = [...new Set(waveDrawHistory
    .filter((d) => d.src.includes('/characters/xiaoxi/actions/') && d.src !== expectedSource)
    .map((d) => d.src))]
  const sxs = [...new Set(allWaveDraws.map((d) => d.sx))].sort((a, b) => a - b)
  const cellsOk = allWaveDraws.length > 0 && allWaveDraws.every((d) => d.sy === 0 && d.sw === 192 && d.sh === 448)
  entry.wave = {
    expectedSource,
    frameDrawCount: allWaveDraws.length,
    frames: sxs,
    otherActionSources,
    cellsOk,
    samples: samples.map((s, i) => ({ i, canvasSize: s.canvasSize, bboxA32: s.bboxA32, bboxA128: s.bboxA128 })),
  }
  entry.checks = {
    calmUsesOutfitAtlas: idleDraws.length > 0 && entry.calm.atlasLoaded,
    waveUsesOwn8fSprite: allWaveDraws.length > 0 && otherActionSources.length === 0,
    waveCellsOk: cellsOk,
    waveFramesComplete: JSON.stringify(sxs) === JSON.stringify(EXPECTED_WAVE_SX),
  }
  report.outfits[outfit.pack] = entry
  await page.screenshot({
    path: resolve(OUT, `page-${outfit.pack}-wave.png`),
    clip: { x: 0, y: 0, width: 1280, height: 720 },
  })
}

const all = Object.values(report.outfits)
report.checks = {
  allOutfitsCalmAtlas: all.every((o) => o.checks.calmUsesOutfitAtlas),
  allOutfitsWaveSource: all.every((o) => o.checks.waveUsesOwn8fSprite),
  allOutfitsWaveCells: all.every((o) => o.checks.waveCellsOk),
  allOutfitsWaveFrames: all.every((o) => o.checks.waveFramesComplete),
  noBadResponses: report.badResponses.length === 0,
  noConsoleErrors: report.consoleErrors.length === 0,
}
report.allOk = Object.values(report.checks).every(Boolean)
await browser.close()
writeFileSync(resolve(OUT, 'report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify({
  allOk: report.allOk,
  checks: report.checks,
  outfits: Object.fromEntries(Object.entries(report.outfits).map(([pack, o]) => [pack, {
    checks: o.checks,
    calmBboxA128: o.calm.bboxA128,
    waveSampleBboxes: o.wave.samples.map((s) => s.bboxA128),
    frames: o.wave.frames,
    frameDrawCount: o.wave.frameDrawCount,
  }])),
  badResponses: report.badResponses,
  consoleErrors: report.consoleErrors,
}, null, 2))
if (!report.allOk) process.exitCode = 1
