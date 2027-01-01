import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'

const BASE = process.env.XIAOXI_VERIFY_BASE_URL || 'http://127.0.0.1:5173'
const EDGE = process.env.XIAOXI_VERIFY_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const OUT_DIR = resolve('../../docs/evidence/xiaoxi-action-stop-20261231')
mkdirSync(OUT_DIR, { recursive: true })

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
const page = await ctx.newPage()
const pageErrors = []
const failedRequests = []
page.on('pageerror', (e) => pageErrors.push(String(e)))
page.on('response', (res) => { if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`) })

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
  window.__visibleDraws = []
  const orig = CanvasRenderingContext2D.prototype.drawImage
  CanvasRenderingContext2D.prototype.drawImage = function (...args) {
    if (this.canvas?.classList.contains('xiaoxi-rig-canvas')) {
      const img = args[0]
      const src = img && img.src ? String(img.src) : (img ? 'bitmap' : '')
      const sx = args.length > 2 && typeof args[1] === 'number' ? args[1] : null
      const now = Math.round(performance.now())
      const arr = window.__visibleDraws
      const last = arr[arr.length - 1]
      if (!last || last.src !== src || last.sx !== sx) {
        arr.push({ src: src.replace(location.origin, ''), sx, firstT: now, lastT: now, n: 1 })
      } else {
        last.lastT = now
        last.n += 1
      }
    }
    return orig.apply(this, args)
  }
})

await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => (window.__visibleDraws?.length ?? 0) >= 10, null, { timeout: 12000 })
await page.waitForTimeout(500)

const readState = () => page.evaluate(() => ({
  t: Math.round(performance.now()),
  preset: document.querySelector('.xiaoxi-root')?.getAttribute('data-pet-preset') ?? null,
  actionState: window.__XIAOXI_ACTION_FLOW__?.snapshot?.().state ?? null,
  petAction: document.querySelector('.xiaoxi-root')?.getAttribute('data-pet-action'),
  overlayAction: document.querySelector('.xiaoxi-pet-overlay')?.getAttribute('data-action-name'),
  frame: document.querySelector('.xiaoxi-pet-overlay')?.getAttribute('data-pet-frame'),
  patrolState: document.querySelector('.xiaoxi-fab')?.getAttribute('data-patrol-state'),
}))

const report = { base: BASE, checks: {}, hover: {}, emotionWave: {} }

// 1) 初始自动态：不应再走旧版 /pet/actions/idle.png 循环
const initialDraws = await page.evaluate(() => window.__visibleDraws)
report.checks.initialUsesOutfitBitmapNotLegacyIdle = initialDraws.length > 0 &&
  initialDraws.every((d) => d.src === 'bitmap') &&
  !initialDraws.some((d) => d.src.includes('/pet/actions/'))
report.initialDraws = initialDraws.slice(0, 6)

// 2) 悬停触发自动招手：只播当前穿搭 8 帧招手条图一轮（192×448/格，6fps，加 110ms 缓冲），随后回穿搭帧；持续悬停 2.6s 不重播
// 四套穿搭的 wave 均取 characters/xiaoxi/actions/wave_<outfit>_8f.png（1536×448，8 格 192×448），
// 默认运动装；sx 依次 0/192/.../1344。自动悬停仍只播放一轮。
const HOVER_WAVE_SOURCE = '/characters/xiaoxi/actions/wave_sport_8f.png'
const WAVE_ACTION_RE = /\/characters\/xiaoxi\/actions\/wave_[^/]+_8f\.png(\?|$)/
const EXPECTED_WAVE_SX = [0, 192, 384, 576, 768, 960, 1152, 1344]
await page.evaluate(() => { window.__visibleDraws = [] })
const box = await page.locator('.xiaoxi-fab').boundingBox()
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
const hoverSamples = []
for (let i = 0; i < 18; i += 1) {
  await page.waitForTimeout(140)
  hoverSamples.push(await readState())
}
const hoverDraws = await page.evaluate(() => window.__visibleDraws)
const hoverWaveDraws = hoverDraws.filter((d) => WAVE_ACTION_RE.test(d.src))
const hoverWaveSx = [...new Set(hoverWaveDraws.map((d) => d.sx))]
const hoverWaveLastT = hoverWaveDraws.length ? hoverWaveDraws[hoverWaveDraws.length - 1].lastT : null
const hoverFirstSawWave = hoverSamples.find((s) => s.overlayAction === 'wave')
const hoverSawIdle = hoverSamples.find((s) => hoverFirstSawWave && s.t > hoverFirstSawWave.t && s.overlayAction === 'idle')
const hoverLastSampleT = hoverSamples[hoverSamples.length - 1].t
const outfitDrawsAfterWave = hoverDraws.filter((d) => d.src === 'bitmap' && d.firstT > (hoverWaveLastT ?? 0))
report.hover = {
  waveSx: hoverWaveSx,
  waveDrawGroups: hoverWaveDraws.length,
  waveDurationMs: hoverWaveDraws.length ? hoverWaveLastT - hoverWaveDraws[0].firstT : 0,
  wavePlayedOnceFrames: JSON.stringify(hoverWaveSx) === JSON.stringify(EXPECTED_WAVE_SX),
  waveSource: [...new Set(hoverWaveDraws.map((d) => d.src))],
  waveUsesSportSprite: [...new Set(hoverWaveDraws.map((d) => d.src))].length === 1
    && [...new Set(hoverWaveDraws.map((d) => d.src))][0] === HOVER_WAVE_SOURCE,
  overlayWaveToIdle: Boolean(hoverFirstSawWave && hoverSawIdle),
  stillHoveringAtEnd: hoverSamples[hoverSamples.length - 1]?.overlayAction === 'idle',
  noWaveRedrawAfterFinish: hoverWaveLastT !== null && hoverWaveLastT < hoverLastSampleT - 800,
  outfitDrawsAfterWave: outfitDrawsAfterWave.length,
  samples: hoverSamples,
  waveDraws: hoverWaveDraws,
  noUnexpectedSource: !hoverDraws.some((d) => d.src !== 'bitmap' && !WAVE_ACTION_RE.test(d.src)),
}
report.checks.hoverWaveStopsAfterOnePass =
  report.hover.wavePlayedOnceFrames && report.hover.waveUsesSportSprite && report.hover.overlayWaveToIdle && report.hover.noWaveRedrawAfterFinish && report.hover.outfitDrawsAfterWave > 0 && report.hover.noUnexpectedSource

await page.mouse.move(10, 10)
await page.waitForTimeout(400)

// 重新加载得到全新问候气泡，固定验证设置区「招呼」按钮已改用当前穿搭的 wave 8 帧行动流。
await page.reload({ waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => (window.__visibleDraws?.length ?? 0) >= 5, null, { timeout: 12000 })
await page.waitForTimeout(400)
await page.evaluate(() => { window.__visibleDraws = [] })

// 3) 设置区「招呼」→ wave 行动流：当前穿搭（默认 sport）6fps×8 帧（+110ms 入场缓冲）一轮后回 idle，不压缩/不循环
const more = page.locator('[data-testid="xiaoxi-greeting-more"]')
if (await more.count()) { await more.first().click(); await page.waitForTimeout(250) }
const waveButton = page.locator('[data-testid="xiaoxi-emotion-wave"]')
if (!(await waveButton.count())) {
  // 问候气泡可能尚未出现/已折叠：通过右键菜单「互动与换装」直接展开设置区，避免依赖气泡出现时机。
  const fab = page.locator('.xiaoxi-fab')
  const box = await fab.boundingBox().catch(() => null)
  if (box) {
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })
    await page.waitForTimeout(200)
    const companion = page.locator('.xiaoxi-pet-menu [data-action="companion"]')
    if (await companion.count()) {
      await companion.click()
      await page.waitForTimeout(350)
    }
  }
}
await waveButton.waitFor({ state: 'visible', timeout: 5000 })
await page.evaluate(() => { window.__visibleDraws = [] })
await waveButton.click()
const emotionSamples = []
for (let i = 0; i < 24; i += 1) {
  await page.waitForTimeout(100)
  emotionSamples.push(await readState())
}
const emotionDraws = await page.evaluate(() => window.__visibleDraws)
const waveButtonDraws = emotionDraws.filter((d) => d.src.endsWith('/characters/xiaoxi/actions/wave_sport_8f.png'))
const waveButtonSx = [...new Set(waveButtonDraws.map((d) => d.sx))].sort((a, b) => a - b)
const waveButtonLastT = waveButtonDraws.length ? waveButtonDraws[waveButtonDraws.length - 1].lastT : null
const emotionStarted = emotionSamples.find((s) => s.actionState === 'wave')
const emotionEnded = emotionSamples.find((s) => emotionStarted && s.t > emotionStarted.t && s.actionState === 'idle')
const emotionLastSampleT = emotionSamples[emotionSamples.length - 1].t
const outfitAfterEmotion = emotionDraws.filter((d) => d.src === 'bitmap' && d.firstT > (waveButtonLastT ?? 0))
const emotionDrawSpanMs = waveButtonDraws.length ? waveButtonLastT - waveButtonDraws[0].firstT : null
report.emotionWave = {
  started: Boolean(emotionStarted),
  ended: Boolean(emotionEnded),
  durationMs: emotionStarted && emotionEnded ? emotionEnded.t - emotionStarted.t : null,
  drawSpanMs: emotionDrawSpanMs,
  waveSx: waveButtonSx,
  playedOnceFrames: JSON.stringify(waveButtonSx) === JSON.stringify(EXPECTED_WAVE_SX),
  noRedrawAfterFinish: waveButtonLastT !== null && waveButtonLastT < emotionLastSampleT - 800,
  finalActionState: emotionSamples[emotionSamples.length - 1]?.actionState,
  finalPetAction: emotionSamples[emotionSamples.length - 1]?.petAction,
  outfitDrawsAfterFinish: outfitAfterEmotion.length,
  noUnexpectedSource: !emotionDraws.some((d) => d.src !== 'bitmap' && !d.src.endsWith('/characters/xiaoxi/actions/wave_sport_8f.png')),
  samples: emotionSamples,
  actionDraws: waveButtonDraws,
}
report.checks.actionFlowWaveButtonStopsAfterOnePass =
  report.emotionWave.started && report.emotionWave.ended && report.emotionWave.drawSpanMs >= 1100 && report.emotionWave.drawSpanMs <= 1600 &&
  report.emotionWave.playedOnceFrames && report.emotionWave.noRedrawAfterFinish &&
  report.emotionWave.finalActionState === 'idle' && report.emotionWave.finalPetAction === 'idle' &&
  report.emotionWave.outfitDrawsAfterFinish > 0 && report.emotionWave.noUnexpectedSource

report.checks.noPageErrors = pageErrors.length === 0
report.checks.noFailedRequests = failedRequests.length === 0
report.pageErrors = pageErrors
report.failedRequests = failedRequests
report.allOk = Object.values(report.checks).every(Boolean)

await page.screenshot({ path: resolve(OUT_DIR, 'after-action-stop.png') })
writeFileSync(resolve(OUT_DIR, 'report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify({ allOk: report.allOk, checks: report.checks, hover: { ...report.hover, samples: undefined, waveDraws: undefined }, emotionWave: { ...report.emotionWave, samples: undefined, actionDraws: undefined } }, null, 2))
await browser.close()
if (!report.allOk) process.exit(1)
