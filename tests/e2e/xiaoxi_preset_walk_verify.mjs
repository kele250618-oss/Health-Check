// 小析「招手 / 元气应援（花球应援）」固定帧预设与「散步循环」实机验收（Edge headless + Vite dev + mock API）：
// 1. 菜单显式选择「招手」：当前穿搭的 8 帧 wave-strip 持续 0→7→0 循环（不再只播一轮就停），预设保持选中；
// 2. 菜单显式选择「元气应援」：8 帧 cheer.png 只播放一轮（180ms/帧）后回到跟随状态/默认穿搭，不再循环；
// 3. 菜单选择「散步循环」：复用原 WalkController/巡逻控制器，沿轨道移动、左右边界转身；
//    全程只画当前穿搭精灵图（不画 /pet/actions/walk.png 之类旧循环帧），预设置顶不启动原地步态定时器；
// 4. 自动跟随态的悬停招手/表情行动流仍只播一轮，由 xiaoxi_action_stop_verify.mjs 单独验收。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-preset-walk-20261231')
mkdirSync(OUT, { recursive: true })
const BASE = process.env.XIAOXI_VERIFY_BASE_URL || 'http://127.0.0.1:5173'
const EDGE = process.env.XIAOXI_VERIFY_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
const page = await ctx.newPage()
const report = { base: BASE, checks: {}, wave: {}, cheer: {}, walking: {}, badResponses: [], consoleErrors: [] }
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
      : path.endsWith('/assistant/status') ? { enabled: true }
        : path.endsWith('/pet/state') ? { persisted: false, intimacy: 0 }
          : path.endsWith('/daily-summary') ? { consents: {}, training3d: {}, diet3d: {}, todaySessions: [], notices: [], unreadNotifications: 0 }
            : path.endsWith('/weather') ? { degraded: true, source: 'DEMO', demo: true }
              : []
  return route.fulfill({ json })
})

await page.addInitScript(() => {
  const now = new Date()
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  localStorage.clear()
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
  localStorage.setItem('xiaoxi.pet.debug.v1', '1')
  localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'rest')
  localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
  localStorage.setItem('xiaoxi.greeting.dndDate.v1', day)
  localStorage.setItem('xiaoxi.fab.position.v1', JSON.stringify({ x: 350, y: 560 }))
  window.__draws = []
  const orig = CanvasRenderingContext2D.prototype.drawImage
  CanvasRenderingContext2D.prototype.drawImage = function (...args) {
    if (this.canvas?.classList?.contains('xiaoxi-rig-canvas')) {
      const img = args[0]
      const src = img && img.src ? String(img.src) : (img ? 'bitmap' : '')
      // 穿搭精灵图用 ctx.translate(x, y) + 局部 drawImage 绘制，真实落点要从当前变换矩阵取；
      // e 即脚底中心 X（巡逻位移时随 WalkController 的 patrolX 变化），f 即地面基线 Y。
      let m = null
      try { m = typeof this.getTransform === 'function' ? this.getTransform() : null } catch { m = null }
      const entry = {
        t: Math.round(performance.now()),
        src: src.replace(location.origin, ''),
        tx: m ? Math.round(m.e) : null,
        ty: m ? Math.round(m.f) : null,
        bitmap: !(img && img.src),
        sx: args.length >= 9 ? args[1] : null,
        sy: args.length >= 9 ? args[2] : null,
        sw: args.length >= 9 ? args[3] : null,
        sh: args.length >= 9 ? args[4] : null,
        dx: args.length >= 9 ? args[5] : null,
        dy: args.length >= 9 ? args[6] : null,
        dw: args.length >= 9 ? args[7] : null,
        dh: args.length >= 9 ? args[8] : null,
      }
      window.__draws.push(entry)
      if (window.__draws.length > 6000) window.__draws.splice(0, 3000)
    }
    return orig.apply(this, args)
  }
})

await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.xiaoxi-rig-canvas', { timeout: 20000 })
await page.waitForFunction(() => (window.__draws?.length ?? 0) > 3, null, { timeout: 15000 })
await page.waitForTimeout(700)

async function openPreset(preset, clearBeforeClick = true) {
  await page.keyboard.press('Escape').catch(() => {})
  await page.waitForTimeout(70)
  let opened = false
  for (let i = 0; i < 6 && !opened; i += 1) {
    const box = await page.locator('.xiaoxi-fab').boundingBox()
    if (!box) throw new Error('桌宠命中层不可见')
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })
    try {
      await page.locator('.xiaoxi-pet-menu').waitFor({ state: 'visible', timeout: 1200 })
      opened = true
    } catch { await page.waitForTimeout(140) }
  }
  if (!opened) throw new Error(`右键菜单未打开（${preset}）`)
  await page.locator('.xiaoxi-pet-menu [data-action="preset"]').click()
  await page.waitForTimeout(70)
  if (clearBeforeClick) await page.evaluate(() => { window.__draws = [] })
  await page.locator(`.xiaoxi-pet-menu__sub--presets [data-preset="${preset}"]`).click()
  await page.waitForTimeout(160)
  return page.evaluate(() => Math.round(performance.now()))
}

const readState = () => page.evaluate(() => {
  const fab = document.querySelector('.xiaoxi-fab')
  const draws = window.__draws
  let lastBitmap = null
  for (let i = draws.length - 1; i >= 0; i -= 1) { if (draws[i].bitmap) { lastBitmap = draws[i]; break } }
  return {
    t: Math.round(performance.now()),
    preset: localStorage.getItem('xiaoxi.pet.framePreset.v1'),
    patrolMode: document.querySelector('.xiaoxi-root')?.getAttribute('data-pet-patrol'),
    patrolState: fab?.getAttribute('data-patrol-state'),
    patrolFrame: fab?.getAttribute('data-patrol-frame'),
    direction: fab?.getAttribute('data-direction'),
    fabFrame: fab?.getAttribute('data-pet-frame'),
    edge: fab?.classList.contains('xiaoxi-fab--edge') ?? false,
    x: lastBitmap?.tx ?? null,
    y: lastBitmap?.ty ?? null,
    menuOpen: !!document.querySelector('.xiaoxi-pet-menu'),
  }
})

function extractSheetFrames(draws, sheetName) {
  const seq = []
  for (const d of draws) {
    if (!d.src.endsWith(`/pet/actions/${sheetName}.png`)) continue
    const frame = Math.round((d.sy ?? 0) / 378) * 4 + Math.round((d.sx ?? 0) / 336)
    const last = seq[seq.length - 1]
    if (!last || last.frame !== frame) seq.push({ frame, t: d.t })
  }
  return seq
}

function extractWaveActionFrames(draws, expectedSource) {
  const seq = []
  for (const d of draws) {
    if (d.src !== expectedSource) continue
    const frame = Math.round((d.sx ?? 0) / 192)
    const last = seq[seq.length - 1]
    if (!last || last.frame !== frame) seq.push({ frame, t: d.t })
  }
  return seq
}

function hasCycle(frames, from = 0) {
  const expected = [0, 1, 2, 3, 4, 5, 6, 7, 0]
  for (let i = from; i + expected.length <= frames.length; i += 1) {
    if (expected.every((value, j) => frames[i + j] === value)) return true
  }
  return false
}

// ---------- 1. 「招手」固定帧预设：使用当前穿搭（rest→rest）的 8 帧 wave 变体持续循环 ----------
const WAVE_SOURCE = '/characters/xiaoxi/actions/wave_rest_8f.png'
const waveStart = await openPreset('wave')
await page.waitForTimeout(3300)
const waveDraws = await page.evaluate(() => window.__draws.slice())
const waveFrames = extractWaveActionFrames(waveDraws, WAVE_SOURCE)
const waveActionDraws = waveDraws.filter((d) => d.src.includes('/characters/xiaoxi/actions/'))
const otherWaveSources = [...new Set(waveActionDraws.filter((d) => d.src !== WAVE_SOURCE).map((d) => d.src))]
const waveGenericDraws = waveDraws.filter((d) => d.src.endsWith('/characters/xiaoxi/actions/wave_8f.png')).length
const waveState = await readState()
report.wave = {
  startT: waveStart,
  expectedSource: WAVE_SOURCE,
  frames: waveFrames.map((f) => f.frame),
  otherWaveSources,
  genericWaveDraws: waveGenericDraws,
  durationMs: waveFrames.length ? waveFrames[waveFrames.length - 1].t - waveFrames[0].t : 0,
  cycles: waveFrames.filter((f) => f.frame === 0).length,
  state: waveState,
  hasFullCycle: hasCycle(waveFrames.map((f) => f.frame)),
}
report.checks.wavePresetLoopsWithoutStopping = report.wave.hasFullCycle
  && report.wave.frames.length >= 16
  && report.wave.durationMs >= 2600
  && report.wave.state.preset === 'wave'
  && report.wave.state.fabFrame === 'wave_happy'
  && report.wave.state.edge === false
  && report.wave.state.menuOpen === false
  && report.wave.otherWaveSources.length === 0
  && report.wave.genericWaveDraws === 0
await page.screenshot({ path: resolve(OUT, '01-wave-preset-loop.png'), clip: await clipFab() }).catch(() => {})

// ---------- 2. 「元气应援」固定帧预设：只播放一轮（8 帧 × 180ms）后回跟随状态/默认穿搭 ----------
const cheerStart = await openPreset('cheer')
// 指针移出桌宠/菜单区域，避免悬停问候覆盖“恢复到默认待机”的采样。
await page.mouse.move(10, 10)
await page.waitForTimeout(3600)
const cheerDraws = await page.evaluate(() => window.__draws.slice())
const cheerFrames = extractSheetFrames(cheerDraws, 'cheer')
const cheerState = await readState()
const cheerLastT = cheerFrames.length ? cheerFrames[cheerFrames.length - 1].t : 0
const cheerSequence = cheerFrames.map((f) => f.frame)
const cheerBitmapAfter = cheerDraws.filter((d) => d.bitmap && d.t > cheerLastT).length
report.cheer = {
  startT: cheerStart,
  frames: cheerSequence,
  durationMs: cheerFrames.length ? cheerLastT - cheerFrames[0].t : 0,
  cycles: cheerSequence.filter((frame) => frame === 0).length,
  lastFrameOffsetMs: cheerLastT ? cheerLastT - cheerStart : 0,
  state: cheerState,
  bitmapAfter: cheerBitmapAfter,
  oneShotComplete: JSON.stringify(cheerSequence) === JSON.stringify([0, 1, 2, 3, 4, 5, 6, 7]),
  repeatedCycle: cheerSequence.filter((frame) => frame === 0).length > 1,
}
report.checks.cheerPresetPlaysOnceThenAuto = report.cheer.oneShotComplete
  && !report.cheer.repeatedCycle
  && report.cheer.durationMs >= 1100
  && report.cheer.durationMs <= 1800
  && report.cheer.state.preset === null
  && report.cheer.state.edge === false
  && report.cheer.state.menuOpen === false
  && report.cheer.bitmapAfter > 0
await page.screenshot({ path: resolve(OUT, '02-cheer-preset-after-one-shot.png'), clip: await clipFab() }).catch(() => {})

// ---------- 3. 「散步循环」：沿用原散步模式/巡逻控制器，左右边界折返 ----------
await openPreset('walking', false)
const walkStart = await page.evaluate(() => { window.__draws = []; return Math.round(performance.now()) })
const samples = []
const walkDeadline = Date.now() + 23000
while (Date.now() < walkDeadline) {
  samples.push(await readState())
  await page.waitForTimeout(110)
}
await page.waitForTimeout(80)
const walkState = await readState()
const walkDraws = await page.evaluate(() => window.__draws.slice())
const xs = samples.map((s) => s.x).filter((v) => typeof v === 'number')
const directions = samples.map((s) => s.direction).filter(Boolean)
const patrolStates = [...new Set(samples.map((s) => s.patrolState).filter(Boolean))]
const patrolFrames = [...new Set(samples.map((s) => s.patrolFrame).filter(Boolean))]
const transitions = []
for (let i = 1; i < directions.length; i += 1) {
  if (directions[i] !== directions[i - 1]) transitions.push({ from: directions[i - 1], to: directions[i], t: samples[i].t - walkStart })
}
const legacyActionDraws = walkDraws.filter((d) => !d.bitmap).map((d) => d.src)
const path = []
for (const s of samples) {
  if (s.x === null || s.x === undefined) continue
  const last = path[path.length - 1]
  if (!last || Math.abs(last.x - s.x) >= 20) path.push({ t: s.t - walkStart, x: s.x, dir: s.direction })
}
const leftBoundaryTurn = transitions.some((tr) => tr.from === 'left' && tr.to === 'right') || patrolFrames.some((f) => f.startsWith('bump_l_') || f === 'turn_r')
const rightBoundaryTurn = transitions.some((tr) => tr.from === 'right' && tr.to === 'left') || patrolFrames.some((f) => f.startsWith('bump_r_') || f === 'turn_l')
report.walking = {
  startT: walkStart,
  sampleCount: samples.length,
  xMin: xs.length ? Math.min(...xs) : null,
  xMax: xs.length ? Math.max(...xs) : null,
  dxRange: xs.length ? Math.round(Math.max(...xs) - Math.min(...xs)) : 0,
  directions: [...new Set(directions)],
  transitions,
  patrolStates,
  patrolFrames,
  path: path.slice(0, 60),
  state: walkState,
  legacyActionDraws: [...new Set(legacyActionDraws)],
  hasLeftBoundaryTurn: leftBoundaryTurn,
  hasRightBoundaryTurn: rightBoundaryTurn,
}
report.checks.walkingPresetUsesPatrolController = report.walking.dxRange >= 600
  && report.walking.directions.includes('left')
  && report.walking.directions.includes('right')
  && report.walking.transitions.length >= 2
  && report.walking.patrolStates.includes('walk')
  && report.walking.patrolStates.includes('turn')
  && report.walking.patrolFrames.some((f) => f.startsWith('walk_l_'))
  && report.walking.patrolFrames.some((f) => f.startsWith('walk_r_'))
  && report.walking.hasLeftBoundaryTurn
  && report.walking.hasRightBoundaryTurn
  && report.walking.legacyActionDraws.length === 0
  && report.walking.state.preset === 'walking'
  && report.walking.state.patrolMode === 'on'
  && report.walking.state.edge === false
await page.screenshot({ path: resolve(OUT, '03-walking-preset-patrol.png'), clip: await clipFab() }).catch(() => {})

// ---------- 4. 资源/控制台 ----------
report.checks.noBadResponses = report.badResponses.length === 0
report.checks.noConsoleErrors = report.consoleErrors.length === 0
report.allOk = Object.values(report.checks).every(Boolean)

await browser.close()
writeFileSync(resolve(OUT, 'report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify({
  allOk: report.allOk,
  checks: report.checks,
  wave: { frames: report.wave.frames, durationMs: report.wave.durationMs, preset: report.wave.state.preset, expectedSource: report.wave.expectedSource, otherWaveSources: report.wave.otherWaveSources, genericWaveDraws: report.wave.genericWaveDraws },
  cheer: { frames: report.cheer.frames, durationMs: report.cheer.durationMs, lastFrameOffsetMs: report.cheer.lastFrameOffsetMs, preset: report.cheer.state.preset, edge: report.cheer.state.edge, fabFrame: report.cheer.state.fabFrame },
  walking: { dxRange: report.walking.dxRange, directions: report.walking.directions, patrolStates: report.walking.patrolStates, patrolFrames: report.walking.patrolFrames, path: report.walking.path, legacyActionDraws: report.walking.legacyActionDraws },
  badResponses: report.badResponses,
  consoleErrors: report.consoleErrors,
}, null, 2))
if (!report.allOk) process.exitCode = 1

async function clipFab() {
  const box = await page.locator('.xiaoxi-fab').boundingBox().catch(() => null)
  if (!box) return { x: 0, y: 0, width: 1280, height: 720 }
  return {
    x: Math.max(0, box.x - 80),
    y: Math.max(0, box.y - 90),
    width: Math.min(1280, box.width + 160),
    height: Math.min(720, box.height + 170),
  }
}
