// 小析 P0 新动作实机校验（四套穿搭）：
// - remind_<outfit>_8f.png：4×2 网格切片、8 帧顺序、F3 感叹号停留更久、脚底锚点/视觉高度稳定、shadow 单层；
// - wave_transition_<outfit>_2f.png：进入 wave 先 F0(110ms) → wave_<outfit>_8f.png 8 帧 → 退出前 F1(110ms)；
// - 四套穿搭不串图、无 404/console error、每帧绘制前已 clearRect 且每帧仅 1 次动作绘制（无叠影残影）。
import { chromium } from '../../../tests/e2e/node_modules/playwright-core/index.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = 'C:/Users/ASUS/Desktop/Health Check/docs/evidence/xiaoxi-p0-actions-20270101'
mkdirSync(`${OUT}/screenshots`, { recursive: true })
const BASE = process.env.XIAOXI_BASE || 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const OUTFITS = [
  { wardrobe: 'sport', pack: 'sport' },
  { wardrobe: 'casual', pack: 'training' },
  { wardrobe: 'study', pack: 'review' },
  { wardrobe: 'rest', pack: 'rest' },
]

const REMIND = {
  sw: 336, sh: 378, cols: 4, baselineY: 369, visualHeightRatio: 0.88 * 378 / 340,
  contentHeight: 340,
  footCenters: {
    sport: [165, 165, 171.5, 161.5, 163.5, 167.5, 168, 163],
    training: [167.5, 168, 167.5, 168, 167, 167, 168, 167.5],
    review: [168, 168, 168, 167, 167.5, 168.5, 167.5, 168],
    rest: [167.5, 168, 167, 167, 167.5, 167, 169, 168.5],
  },
  raisedFeet: { sport: [], training: [0], review: [4, 5], rest: [1, 4, 5] },
}
const WAVE = { sw: 192, sh: 448, baselineY: 447, visualHeightRatio: 1.2437, contentHeight: 317 }
const WAVE_FOOT_CENTERS = {
  sport: [94, 93.5], training: [94, 94], review: [92.5, 93], rest: [94, 94.5],
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { generatedAt: new Date().toISOString(), base: BASE, outfits: {}, checks: {}, consoleErrors: [], badResponses: [], requests404: [] }
const checks = report.checks
function check(name, ok, detail) {
  checks[name] = { ok: Boolean(ok), detail }
}

for (const { wardrobe, pack } of OUTFITS) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  const result = { assets: {}, consoleErrors: [], badResponses: [], requests404: [] }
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
  page.on('response', (res) => {
    const path = new URL(res.url()).pathname
    if (path.startsWith('/characters/xiaoxi/actions/')) result.assets[path.split('/').pop()] = res.status()
    if (res.status() >= 400) {
      result.badResponses.push({ status: res.status(), path })
      if (res.status() === 404) result.requests404.push(path)
      report.badResponses.push({ outfit: pack, status: res.status(), path })
      if (res.status() === 404) report.requests404.push(path)
    }
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      const text = m.text().slice(0, 240)
      result.consoleErrors.push(text)
      report.consoleErrors.push({ outfit: pack, text })
    }
  })
  page.on('pageerror', (e) => {
    const text = 'pageerror:' + String(e).slice(0, 240)
    result.consoleErrors.push(text)
    report.consoleErrors.push({ outfit: pack, text })
  })

  await page.addInitScript(({ wardrobeId, expectedPack }) => {
    localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
    localStorage.setItem('xiaoxi.pet.debug.v1', '1')
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', wardrobeId)
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
    window.__actionDraws = []
    window.__shadowEllipses = []
    window.__frameSeq = 0
    const origDraw = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      const img = args[0]
      let src = img && img.src ? String(img.src) : ''
      // 训练装招手在加载时经 prepareTrainingWave 清洗为 1536×448 的离屏 Canvas（无 .src），此处用同一资源名归档。
      if (!src && img instanceof HTMLCanvasElement && img.width === 1536 && img.height === 448 && expectedPack === 'training') {
        src = 'local:///characters/xiaoxi/actions/wave_training_8f.png'
      }
      if (src.includes('/characters/xiaoxi/actions/')) {
        const m = this.getTransform()
        const dpr = window.devicePixelRatio || 1
        const [sx, sy, sw, sh, dx, dy, dw, dh] = args.slice(1, 9)
        window.__actionDraws.push({
          t: performance.now(),
          src: src.split('/').pop(),
          sx, sy, sw, sh, dx, dy, dw, dh,
          topX: (m.e + m.a * dx) / dpr,
          topY: (m.f + m.d * dy) / dpr,
          drawW: (m.a * dw) / dpr,
          drawH: (m.d * dh) / dpr,
          alpha: this.globalAlpha,
          composite: this.globalCompositeOperation,
          clearSeq: this.__lastClear ? this.__lastClear.seq : 0,
        })
      }
      return origDraw.apply(this, args)
    }
    const origClear = CanvasRenderingContext2D.prototype.clearRect
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      window.__frameSeq += 1
      this.__lastClear = { seq: window.__frameSeq, args }
      return origClear.apply(this, args)
    }
    const origEllipse = CanvasRenderingContext2D.prototype.ellipse
    CanvasRenderingContext2D.prototype.ellipse = function (x, y, rx, ry, ...rest) {
      window.__shadowEllipses.push({
        t: performance.now(), x, y, rx, ry,
        canvasW: this.canvas.width, canvasH: this.canvas.height,
        clearSeq: this.__lastClear ? this.__lastClear.seq : 0,
      })
      return origEllipse.call(this, x, y, rx, ry, ...rest)
    }
  }, { wardrobeId: wardrobe, expectedPack: pack })

  const waits = [
    `/assets/outfits/${pack}/spritesheet_all.png`,
    `/characters/xiaoxi/actions/remind_${pack}_8f.png`,
    `/characters/xiaoxi/actions/wave_transition_${pack}_2f.png`,
    `/characters/xiaoxi/actions/wave_${pack}_8f.png`,
  ].map((part) => page.waitForResponse((r) => r.url().includes(part) && r.status() === 200, { timeout: 20000 }))
  await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
  const close = page.locator('.xiaoxi-greeting__close').first()
  if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
  await Promise.all(waits)
  await page.waitForTimeout(900)

  // 校验加载后的当前穿搭 ID
  const outfitNow = await page.evaluate(() => document.querySelector('.xiaoxi-pet')?.getAttribute('data-outfit') ?? document.body.getAttribute('data-xiaoxi-outfit') ?? null)

  async function clipShot(name) {
    const fab = await page.locator('.xiaoxi-fab').boundingBox().catch(() => null)
    if (!fab) return
    await page.screenshot({
      path: `${OUT}/screenshots/${pack}-${name}.png`,
      clip: {
        x: Math.max(0, fab.x - 80), y: Math.max(0, fab.y - 95),
        width: Math.min(1280, fab.width + 160), height: Math.min(720, fab.height + 185),
      },
    })
  }

  async function resetRecorder() {
    await page.evaluate(() => { window.__actionDraws = []; window.__shadowEllipses = [] })
  }
  async function startFlow(id) {
    await resetRecorder()
    return page.evaluate((flowId) => {
      const t0 = performance.now()
      const ok = window.__XIAOXI_ACTION_FLOW__.play(flowId)
      return { t0, ok }
    }, id)
  }
  async function waitIdle() {
    await page.waitForFunction(() => window.__XIAOXI_ACTION_FLOW__.snapshot().state === 'idle', null, { timeout: 5000, polling: 16 })
    return page.evaluate(() => performance.now())
  }
  async function collect() {
    return page.evaluate(() => ({
      draws: window.__actionDraws.slice(),
      ellipses: window.__shadowEllipses.slice(),
    }))
  }

  // ---------- remind 8 帧 ----------
  const remindStart = await startFlow('remind')
  await page.waitForTimeout(440)
  await clipShot('remind-f3')
  const remindEnd = await waitIdle()
  await page.waitForTimeout(160)
  await page.waitForTimeout(380)
  const remindCollected = await collect()
  const remindDraws = remindCollected.draws.filter((d) => d.src.includes('remind_'))
  const remindWrongSrc = remindDraws.filter((d) => d.src !== `remind_${pack}_8f.png`).map((d) => d.src)
  const remindGrid = remindDraws.map((d) => {
    const idx = d.sy === 0 ? d.sx / 336 : 4 + d.sx / 336
    return { ...d, idx }
  })
  const remindOrder = []
  for (const d of remindGrid) if (remindOrder[remindOrder.length - 1] !== d.idx) remindOrder.push(d.idx)
  const firstTByFrame = new Array(8).fill(0)
  const lastTByFrame = new Array(8).fill(0)
  for (const d of remindGrid) {
    if (!firstTByFrame[d.idx]) firstTByFrame[d.idx] = d.t
    lastTByFrame[d.idx] = d.t
  }
  const dwell = firstTByFrame.map((t, i) => i < 7 && firstTByFrame[i + 1] ? firstTByFrame[i + 1] - t : (lastTByFrame[i] + 16 - t))
  const remindBaselines = remindGrid.map((d) => {
    const raised = REMIND.raisedFeet[pack].includes(d.idx) ? 1 : 0
    return d.topY + d.drawH * (REMIND.baselineY - raised) / REMIND.sh
  })
  const remindFootX = remindGrid.map((d) => {
    const c = REMIND.footCenters[pack][d.idx]
    return d.topX + (c / REMIND.sw) * d.drawW
  })
  const remindDrawHSet = [...new Set(remindGrid.map((d) => d.drawH.toFixed(3)))]
  const remindSquashes = [...new Set(remindGrid.map((d) => (d.drawW / d.drawH).toFixed(4)))]
  const remindVisualHeights = [...new Set(remindGrid.map((d) => (d.drawH * REMIND.contentHeight / REMIND.sh).toFixed(2)))]
  const remindDwellF3 = dwell[3]
  const remindOtherDwells = dwell.filter((_, i) => i !== 3)
  const remindEllipseBySeq = new Map(remindCollected.ellipses.filter((e) => e.canvasW > 10).map((e) => [e.clearSeq, e]))
  const remindSeqCounts = new Map()
  for (const d of remindDraws) remindSeqCounts.set(d.clearSeq, (remindSeqCounts.get(d.clearSeq) ?? 0) + 1)
  const remindSinglePerFrame = [...remindSeqCounts.values()].every((n) => n === 1)
  const remindAlphaOk = remindDraws.every((d) => d.alpha === 1 && d.composite === 'source-over')
  const remindShadowFrames = remindGrid.filter((d) => remindEllipseBySeq.has(d.clearSeq)).length

  check(`remind_${pack}_loaded`, result.assets[`remind_${pack}_8f.png`] === 200, result.assets[`remind_${pack}_8f.png`])
  check(`remind_${pack}_slice_4x2`, remindGrid.length > 0 && remindGrid.every((d) => d.sw === 336 && d.sh === 378 && (d.sy === 0 || d.sy === 378) && (d.sx % 336 === 0) && d.idx >= 0 && d.idx <= 7), `${remindGrid.length} draws / order ${remindOrder.join(',')}`)
  check(`remind_${pack}_order_all_8`, remindOrder.join(',') === '0,1,2,3,4,5,6,7' && !remindWrongSrc.length, `order=${remindOrder.join(',')} wrong=${remindWrongSrc.join(',')}`)
  check(`remind_${pack}_f3_longer_hold`, remindDwellF3 >= 170 && remindDwellF3 >= Math.min(...remindOtherDwells) * 1.5, `F3=${Math.round(remindDwellF3)}ms others=${remindOtherDwells.map((x) => Math.round(x)).join('/')}`)
  check(`remind_${pack}_anchor_no_jump`, (Math.max(...remindBaselines) - Math.min(...remindBaselines)) <= 0.75 && (Math.max(...remindFootX) - Math.min(...remindFootX)) <= 1.2, `baseline[${Math.min(...remindBaselines).toFixed(2)},${Math.max(...remindBaselines).toFixed(2)}] footX[${Math.min(...remindFootX).toFixed(2)},${Math.max(...remindFootX).toFixed(2)}]`)
  check(`remind_${pack}_no_scale_jump`, remindDrawHSet.length === 1 && remindSquashes.length === 1, `drawH=${remindDrawHSet.join(',')} ratio=${remindSquashes.join(',')} visualH=${remindVisualHeights.join(',')}px`)
  check(`remind_${pack}_alpha_composite`, remindAlphaOk, `${remindDraws.length} draws alpha=1 source-over`)
  check(`remind_${pack}_single_draw_no_ghost`, remindSinglePerFrame && remindDraws.every((d) => d.clearSeq > 0), `${remindSeqCounts.size} cleared frames single action draw`)
  check(`remind_${pack}_single_shadow_each_frame`, remindShadowFrames === remindGrid.length && remindGrid.every((d) => {
    const e = remindEllipseBySeq.get(d.clearSeq)
    const expectedRx = 0.21 * (d.drawH / REMIND.visualHeightRatio)
    return e && Math.abs(e.rx - expectedRx) <= 1
  }), `${remindShadowFrames}/${remindGrid.length} frames have shadow ellipse; first=${JSON.stringify(remindCollected.ellipses[0] ?? null)}`)

  // ---------- wave transition 0 / main 1..8 / transition 1 ----------
  const waveStart = await startFlow('wave')
  await page.waitForTimeout(55)
  await clipShot('wave-in-f0')
  await page.waitForTimeout(500)
  await clipShot('wave-main')
  await page.waitForTimeout(940)
  await clipShot('wave-out-f1')
  const waveEnd = await waitIdle()
  await page.waitForTimeout(160)
  await page.waitForTimeout(380)
  const waveCollected = await collect()
  const waveActionDraws = waveCollected.draws.filter((d) => d.src.includes('wave'))
  const waveWrongSrc = waveActionDraws.filter((d) => d.src !== `wave_${pack}_8f.png` && d.src !== `wave_transition_${pack}_2f.png`).map((d) => d.src)
  const phaseOf = (d) => {
    if (d.src === `wave_transition_${pack}_2f.png`) return d.sx === 0 ? 'in' : d.sx === 192 ? 'out' : 'bad-transition'
    if (d.src === `wave_${pack}_8f.png`) return (d.sx % 192 === 0 && d.sx <= 7 * 192) ? 'main' : 'bad-main'
    return 'wrong'
  }
  const phases = []
  for (const d of waveActionDraws) {
    const p = phaseOf(d)
    if (phases[phases.length - 1] !== p) phases.push(p)
  }
  const inDraws = waveActionDraws.filter((d) => phaseOf(d) === 'in')
  const mainDraws = waveActionDraws.filter((d) => phaseOf(d) === 'main')
  const outDraws = waveActionDraws.filter((d) => phaseOf(d) === 'out')
  const mainFrames = []
  for (const d of mainDraws) {
    const idx = d.sx / 192
    if (mainFrames[mainFrames.length - 1] !== idx) mainFrames.push(idx)
  }
  const phaseDuration = (arr) => arr.length ? (arr[arr.length - 1].t - arr[0].t + 16) : 0
  const inDur = phaseDuration(inDraws)
  const outDur = phaseDuration(outDraws)
  const waveFootBaselines = [
    ...inDraws.map((d) => d.topY + d.drawH * WAVE.baselineY / WAVE.sh),
    ...outDraws.map((d) => d.topY + d.drawH * WAVE.baselineY / WAVE.sh),
    ...mainDraws.map((d) => d.topY + d.drawH),
  ]
  const waveDrawHs = [
    ...inDraws.map((d) => d.drawH * WAVE.contentHeight / WAVE.sh),
    ...outDraws.map((d) => d.drawH * WAVE.contentHeight / WAVE.sh),
    ...mainDraws.map((d) => d.drawH * WAVE.contentHeight / WAVE.sh),
  ]
  const waveVisualHeights = waveDrawHs
  const waveSquash = [
    ...inDraws.map((d) => d.drawW / d.drawH),
    ...outDraws.map((d) => d.drawW / d.drawH),
    ...mainDraws.map((d) => d.drawW / d.drawH),
  ]
  const waveSeqCounts = new Map()
  for (const d of waveActionDraws) waveSeqCounts.set(d.clearSeq, (waveSeqCounts.get(d.clearSeq) ?? 0) + 1)
  const waveSinglePerFrame = [...waveSeqCounts.values()].every((n) => n === 1)
  const waveAlphaOk = waveActionDraws.every((d) => d.alpha === 1 && d.composite === 'source-over')
  const waveEllipseBySeq = new Map(waveCollected.ellipses.filter((e) => e.canvasW > 10).map((e) => [e.clearSeq, e]))
  const waveShadowFrames = waveActionDraws.filter((d) => waveEllipseBySeq.has(d.clearSeq)).length
  const baselineSpan = Math.max(...waveFootBaselines) - Math.min(...waveFootBaselines)
  const visualHeightSpan = Math.max(...waveVisualHeights) - Math.min(...waveVisualHeights)
  const squashSpan = Math.max(...waveSquash) - Math.min(...waveSquash)

  check(`wave_${pack}_assets_loaded`, result.assets[`wave_transition_${pack}_2f.png`] === 200 && result.assets[`wave_${pack}_8f.png`] === 200, `${result.assets[`wave_transition_${pack}_2f.png`]} / ${result.assets[`wave_${pack}_8f.png`]}`)
  check(`wave_${pack}_phase_order`, phases.join('>') === 'in>main>out' && !waveWrongSrc.length, `phases=${phases.join('>')} wrong=${waveWrongSrc.join(',')}`)
  check(`wave_${pack}_transition_f0_f1`, inDraws.length > 0 && outDraws.length > 0 && inDraws.every((d) => d.sx === 0 && d.sy === 0 && d.sw === 192 && d.sh === 448) && outDraws.every((d) => d.sx === 192 && d.sy === 0 && d.sw === 192 && d.sh === 448), `in=${inDraws.length} out=${outDraws.length}`)
  check(`wave_${pack}_transition_windows`, inDur >= 85 && inDur <= 140 && outDur >= 80 && outDur <= 145, `in=${Math.round(inDur)}ms out=${Math.round(outDur)}ms total=${Math.round(waveEnd - waveStart.t0)}ms`)
  check(`wave_${pack}_main_all_8_frames`, mainFrames.join(',') === '0,1,2,3,4,5,6,7', `frames=${mainFrames.join(',')}`)
  check(`wave_${pack}_anchor_no_jump`, baselineSpan <= 0.85, `footBaseline span=${baselineSpan.toFixed(2)}px values=${Math.min(...waveFootBaselines).toFixed(2)}..${Math.max(...waveFootBaselines).toFixed(2)}`)
  check(`wave_${pack}_no_scale_jump`, visualHeightSpan <= 1.2 && squashSpan <= 0.01, `visualH=${Math.min(...waveVisualHeights).toFixed(2)}..${Math.max(...waveVisualHeights).toFixed(2)}px ratio=${Math.min(...waveSquash).toFixed(4)}..${Math.max(...waveSquash).toFixed(4)}`)
  check(`wave_${pack}_alpha_composite`, waveAlphaOk, `${waveActionDraws.length} draws alpha=1 source-over`)
  check(`wave_${pack}_single_draw_no_ghost`, waveSinglePerFrame && waveActionDraws.every((d) => d.clearSeq > 0), `${waveSeqCounts.size} cleared frames single action draw`)
  check(`wave_${pack}_single_shadow_each_frame`, waveShadowFrames === waveActionDraws.length, `${waveShadowFrames}/${waveActionDraws.length} frames have shadow ellipse`)

  result.remind = {
    ok: remindStart.ok, frames: remindOrder, dwellMs: dwell.map((x) => Math.round(x)), draws: remindDraws.length,
    footBaseline: [Math.min(...remindBaselines), Math.max(...remindBaselines)],
    footCenterX: [Math.min(...remindFootX), Math.max(...remindFootX)],
    drawHSet: remindDrawHSet, visualHeight: remindVisualHeights, squash: remindSquashes,
    shadowFrames: remindShadowFrames,
  }
  result.wave = {
    ok: waveStart.ok, phases, inDur: Math.round(inDur), outDur: Math.round(outDur), mainFrames,
    totalMs: Math.round(waveEnd - waveStart.t0), draws: waveActionDraws.length,
    baselineSpan, visualHeightSpan, squashSpan, shadowFrames: waveShadowFrames,
    baselineValues: [Math.min(...waveFootBaselines), Math.max(...waveFootBaselines)],
  }
  result.outfitNow = outfitNow
  // 收尾重置，避免下次 reload 之前残留
  await page.waitForTimeout(150)
  report.outfits[pack] = result
  await ctx.close()
}

await browser.close()
check('no_console_errors', report.consoleErrors.length === 0, JSON.stringify(report.consoleErrors.slice(0, 3)))
check('no_bad_responses', report.badResponses.length === 0, JSON.stringify(report.badResponses.slice(0, 3)))
check('no_404', report.requests404.length === 0, JSON.stringify(report.requests404.slice(0, 3)))
report.allPass = Object.values(checks).every((c) => c.ok)
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2))
console.log(JSON.stringify({ allPass: report.allPass, failed: Object.entries(checks).filter(([, c]) => !c.ok).map(([k, c]) => `${k}: ${c.detail}`) }, null, 2))
process.exit(report.allPass ? 0 : 1)
