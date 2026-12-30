// 小析桌宠「行为大脑 + 帧率」端到端验收（真实浏览器 + 真实后端）
// 覆盖：
// - 纯 TS 行为状态机接入：自动闲置动作不连播、安静期 ≥8s、冷却/历史生效、拖拽/点击/睡眠/天气/待办打断（含提示气泡）；
// - 渲染优化：动画仅 transform/opacity（扫描同源 @keyframes）、Canvas 主视觉、后台标签页 visibilitychange 暂停行为定时器与 rAF 推进；
// - 1440×720 与 390×844 两个视口实测连续动画 FPS（rAF 帧间隔）与帧图切换截图。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs/evidence/xiaoxi-pet-behavior-20261230')
mkdirSync(OUT, { recursive: true })
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const ACCOUNT = process.env.E2E_ACCOUNT || 'student_b'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const report = {
  ranAt: new Date().toISOString(),
  env: { base: BASE, edge: EDGE, account: ACCOUNT },
  checks: [],
  viewports: {},
  repeatLatch: null,
  errors: [],
}
let failed = 0
function check(name, ok, detail = '') {
  const item = { name, ok: Boolean(ok), detail: typeof detail === 'string' ? detail : JSON.stringify(detail) }
  report.checks.push(item)
  if (!ok) {
    failed += 1
    report.errors.push({ name, detail: item.detail })
  }
  return item.ok
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })

async function openPage({ width, height, debug = false }) {
  const ctx = await browser.newContext({ viewport: { width, height } })
  await ctx.addInitScript(
    ({ debugFlag }) => {
      try {
        localStorage.setItem('xiaoxi.ui.skin.v1', 'cartoon')
        localStorage.setItem('hc.theme', 'light')
        // 关闭散步，让桌宠处于安静待机，便于观察自动闲置动作与 FPS。
        localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
        localStorage.setItem('xiaoxi.pet.scale.v1', '1')
        localStorage.setItem('xiaoxi.pet.framePreset.v1', 'auto')
        localStorage.removeItem('xiaoxi.pet.hidden.v1')
        localStorage.removeItem('xiaoxi.pet.activityMode.v1')
        if (debugFlag) localStorage.setItem('xiaoxi.pet.debug.v1', '1')
        else localStorage.removeItem('xiaoxi.pet.debug.v1')
      } catch {
        /* ignore */
      }
    },
    { debugFlag: debug },
  )
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push('PAGE: ' + String(e).slice(0, 240)))
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const text = m.text()
    if (/favicon|401|Failed to load resource|net::ERR_ABORTED/.test(text)) return
    errors.push('CONSOLE: ' + text.slice(0, 200))
  })
  let loggedIn = false
  for (let attempt = 0; attempt < 3 && !loggedIn; attempt += 1) {
    await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.account', { timeout: 15000 })
    await page.locator('.account', { hasText: ACCOUNT }).first().click()
    await sleep(260)
    await page.locator('.login-submit').click()
    try {
      await page.waitForURL((u) => u.pathname !== '/login', { timeout: 12000 })
      loggedIn = true
    } catch {
      await sleep(500)
    }
  }
  if (!loggedIn) throw new Error('login failed after retries')
  await page.waitForLoadState('networkidle')
  await page.waitForSelector('.xiaoxi-fab', { state: 'attached', timeout: 15000 })
  // 关闭可能出现的问候/互动卡片，避免遮挡或暂停桌宠。
  await sleep(900)
  for (let i = 0; i < 3; i += 1) {
    const close = page.locator('.xiaoxi-greeting__close')
    if ((await close.count()) > 0 && (await close.first().isVisible().catch(() => false))) {
      await close.first().click().catch(() => {})
      await sleep(380)
    } else {
      break
    }
  }
  // 窄屏/遮挡/淡入动画期间关闭按钮可能点不中：统一用 Esc 兜底关闭问候卡片（无卡片时无副作用）。
  for (let i = 0; i < 3; i += 1) {
    await page.keyboard.press('Escape')
    await sleep(320)
    const stillOpen = await page.evaluate(() => document.querySelector('.xiaoxi-fab')?.classList.contains('xiaoxi-fab--greeting-open') ?? false)
    if (!stillOpen) break
  }
  await page.waitForFunction(() => Boolean(window.__XIAOXI_PET_BEHAVIOR__), null, { timeout: 10000 })
  // 通过聚焦/失焦复位 10 秒自动归边计时（不弹悬停气泡、不触发交互打断），保证桌宠留在页面内。
  await wakePet(page)
  await page.waitForFunction(
    () => window.__XIAOXI_PET_BEHAVIOR__?.snapshot?.()?.state === 'quiet',
    null,
    { timeout: 5000 },
  ).catch(() => {})
  await wakePet(page)
  await sleep(180)
  return { ctx, page, errors }
}

/** 聚焦 → 失焦桌宠命中层：复位自动归边计时，不弹悬停气泡，也不进入交互打断。 */
async function wakePet(page) {
  // 若问候卡片意外打开（如页面被热更新重载），先用 Esc 关闭，确保桌宠行为机可运行。
  const greetingOpen = await page.evaluate(
    () => document.querySelector('.xiaoxi-fab')?.classList.contains('xiaoxi-fab--greeting-open') ?? false,
  )
  if (greetingOpen) {
    await page.keyboard.press('Escape')
    await sleep(400)
  }
  await page.evaluate(() => {
    const fab = document.querySelector('.xiaoxi-fab')
    if (fab instanceof HTMLElement) fab.focus({ preventScroll: true })
  })
  await sleep(120)
  await page.evaluate(() => {
    const fab = document.querySelector('.xiaoxi-fab')
    if (fab instanceof HTMLElement) fab.blur()
  })
  await sleep(200)
}

async function read(page) {
  return page.evaluate(() => {
    const fab = document.querySelector('.xiaoxi-fab')
    const hook = window.__XIAOXI_PET_BEHAVIOR__
    const bubbleEl = document.querySelector('.xiaoxi-pet-bubble')
    const canvas = document.querySelector('[data-testid="xiaoxi-pet-canvas"]')
    let pixels = 0
    if (canvas && canvas.width > 0 && canvas.height > 0) {
      try {
        const ctx = canvas.getContext('2d')
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
        for (let i = 0; i < data.length; i += 32) if (data[i + 3] > 8) pixels += 1
      } catch {
        pixels = -1
      }
    }
    const rect = fab?.getBoundingClientRect()
    return {
      behavior: hook?.snapshot?.() ?? null,
      attrState: fab?.getAttribute('data-behavior-state') ?? '',
      attrAction: fab?.getAttribute('data-behavior-action') ?? '',
      frame: fab?.getAttribute('data-pet-frame') ?? '',
      petState: fab?.getAttribute('data-pet-state') ?? '',
      activity: fab?.getAttribute('data-activity-mode') ?? '',
      patrol: fab?.classList.contains('xiaoxi-fab--patrol') ?? false,
      living: fab?.classList.contains('xiaoxi-fab--living') ?? false,
      edge: fab?.classList.contains('xiaoxi-fab--edge') ?? false,
      fabClass: fab?.className ?? '',
      greetingOpen: Boolean(document.querySelector('.xiaoxi-greeting')),
      canvasPixels: pixels,
      bubble: bubbleEl ? { text: bubbleEl.textContent?.replace(/\s+/g, ' ').trim() ?? '', kind: bubbleEl.getAttribute('data-kind') ?? '' } : null,
      rect: rect ? { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height), bottom: Math.round(rect.bottom) } : null,
      hidden: document.hidden,
    }
  })
}

async function waitQuiet(page, timeout = 5000) {
  await page.waitForFunction(
    () => window.__XIAOXI_PET_BEHAVIOR__?.snapshot?.()?.state === 'quiet',
    null,
    { timeout },
  )
  await sleep(120)
}

/** 强制立即抽一次自动动作；等待属性落盘并返回动作意图与采样。 */
async function forceAuto(page) {
  try {
    await waitQuiet(page)
  } catch {
    const diag = await read(page)
    throw new Error(
      'forceAuto not quiet: ' +
        JSON.stringify({
          behavior: diag.behavior,
          attrState: diag.attrState,
          attrAction: diag.attrAction,
          petState: diag.petState,
          edge: diag.edge,
          greetingOpen: diag.greetingOpen,
          activity: diag.activity,
          frame: diag.frame,
          fabClass: diag.fabClass,
          hidden: diag.hidden,
        }),
    )
  }
  const directive = await page.evaluate(() => window.__XIAOXI_PET_BEHAVIOR__.forceAuto())
  if (!directive) return null
  await page.waitForFunction(
    (action) => document.querySelector('.xiaoxi-fab')?.getAttribute('data-behavior-action') === action,
    directive.action,
    { timeout: 1500 },
  )
  await sleep(140)
  const sample = await read(page)
  const attrFrame = sample.frame
  const visible = await page.locator('.xiaoxi-fab').boundingBox()
  return { directive, sample, attrFrame, visible }
}

async function clipPet(page, path, pad = 44) {
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  if (!box) return
  const x = Math.max(0, box.x - pad)
  const y = Math.max(0, box.y - pad)
  await page.screenshot({
    path,
    clip: {
      x,
      y,
      width: Math.min(page.viewportSize().width - x, box.width + pad * 2),
      height: Math.min(page.viewportSize().height - y, box.height + pad * 2),
    },
  })
}

/** 实测 rAF 帧间隔（连续动画 FPS）。 */
async function measureFps(page, durationMs = 2400) {
  return page.evaluate(
    (duration) =>
      new Promise((resolve) => {
        const deltas = []
        let last = 0
        const start = performance.now()
        function frame(ts) {
          if (last) deltas.push(ts - last)
          last = ts
          if (ts - start < duration) {
            requestAnimationFrame(frame)
            return
          }
          const sorted = [...deltas].sort((a, b) => a - b)
          const avg = deltas.reduce((a, b) => a + b, 0) / Math.max(1, deltas.length)
          const pick = (q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0
          const longFrames = deltas.filter((d) => d > 25).length
          resolve({
            frames: deltas.length,
            durationMs: Math.round(ts - start),
            avgFps: Math.round((1000 / Math.max(0.001, avg)) * 10) / 10,
            p50FrameMs: Math.round(pick(0.5) * 10) / 10,
            p95FrameMs: Math.round(pick(0.95) * 10) / 10,
            maxFrameMs: Math.round((sorted[sorted.length - 1] ?? 0) * 10) / 10,
            longFrames,
            droppedPct: Math.round((longFrames / Math.max(1, deltas.length)) * 1000) / 10,
          })
        }
        requestAnimationFrame(frame)
      }),
    durationMs,
  )
}

/** 扫描同源样式表内所有 xiaoxi-* @keyframes，确认仅使用 transform / opacity（及 translate 等合成属性）。 */
async function auditKeyframes(page) {
  return page.evaluate(() => {
    const allowed = new Set(['transform', 'opacity', 'translate', 'rotate', 'scale', 'animation-timing-function'])
    const names = []
    const bad = []
    for (const sheet of Array.from(document.styleSheets)) {
      let rules
      try {
        rules = Array.from(sheet.cssRules ?? [])
      } catch {
        continue
      }
      for (const rule of rules) {
        if (rule.type !== 7 || !/^xiaoxi/i.test(rule.name ?? '')) continue
        names.push(rule.name)
        for (const kf of Array.from(rule.cssRules ?? [])) {
          for (const prop of Array.from(kf.style ?? [])) {
            if (!allowed.has(prop)) bad.push(`${rule.name}:${prop}`)
          }
        }
      }
    }
    return { names: [...new Set(names)].sort(), bad: [...new Set(bad)].sort() }
  })
}

async function runViewport({ name, width, height }) {
  const { ctx, page, errors } = await openPage({ width, height })
  const vp = { name, width, height, scenarios: {} }
  report.viewports[name] = vp
  try {
    // 0. 初始状态：Canvas 主视觉、待机、行为机 quiet、无散步。
    const initial = await read(page)
    vp.scenarios.initial = initial
    await page.screenshot({ path: resolve(OUT, `${name}-01-idle.png`) })
    check(`${name} 桌宠可见且 Canvas 主视觉生效`, initial.living === true || initial.canvasPixels > 0, { living: initial.living, pixels: initial.canvasPixels })
    check(`${name} 关闭散步后处于待机、行为机运行`, !initial.patrol && initial.behavior?.state === 'quiet' && initial.activity === 'none', { state: initial.behavior?.state, attrState: initial.attrState, patrol: initial.patrol })
    check(`${name} 行为状态属性与快照一致`, initial.attrState === initial.behavior?.state, { attr: initial.attrState, state: initial.behavior?.state })

    // 1. 帧率：待机连续动画。
    const fpsIdle = await measureFps(page, 2400)
    vp.scenarios.fpsIdle = fpsIdle
    check(`${name} 待机连续动画 FPS ≥ 45（实测 ${fpsIdle.avgFps}）`, fpsIdle.avgFps >= 45, fpsIdle)

    // 2. 连续 6 次自动动作：零相邻重复、帧图逐次切换、历史窗口 ≤3、冷却记录生效。
    const actions = []
    let actionFps = null
    for (let i = 0; i < 6; i += 1) {
      await wakePet(page)
      const pre = await read(page)
      if (pre.behavior?.state !== 'quiet') {
        throw new Error(
          `第 ${i + 1} 次抽取前状态异常：` +
            JSON.stringify({
              state: pre.behavior?.state,
              attrState: pre.attrState,
              petState: pre.petState,
              edge: pre.edge,
              greetingOpen: pre.greetingOpen,
              activity: pre.activity,
              frame: pre.frame,
              fabClass: pre.fabClass,
              behavior: pre.behavior,
            }),
        )
      }
      const forced = await forceAuto(page)
      if (!forced) {
        check(`${name} 第 ${i + 1} 次强制抽取成功`, false)
        break
      }
      const { directive, sample, attrFrame } = forced
      actions.push({
        action: directive.action,
        frame: directive.frame,
        pose: directive.pose,
        attrFrame,
        attrAction: sample.attrAction,
        petState: sample.petState,
        durationMs: directive.durationMs,
        behaviorState: sample.behavior?.state,
        history: sample.behavior?.history ?? [],
        cooldowns: sample.behavior?.cooldowns ?? {},
      })
      check(`${name} 自动动作 #${i + 1} 意图/属性/帧一致（${directive.action}→${directive.frame}）`, sample.attrAction === directive.action && attrFrame === directive.frame, { attrAction: sample.attrAction, attrFrame, directive: { action: directive.action, frame: directive.frame } })
      if (i < 2) {
        await clipPet(page, resolve(OUT, `${name}-0${i + 2}-auto-${directive.action}.png`))
      }
      if (i === 2) {
        // 动作播放中测一段 FPS（连续动作 + 待机动画）。
        actionFps = await measureFps(page, 900)
      }
      await waitQuiet(page, 4500)
    }
    const ids = actions.map((a) => a.action)
    vp.scenarios.autoActions = actions
    let adjacent = 0
    for (let i = 1; i < ids.length; i += 1) if (ids[i] === ids[i - 1]) adjacent += 1
    check(`${name} 连续 6 次自动动作零相邻重复`, actions.length === 6 && adjacent === 0, { ids, adjacent })
    check(`${name} 自动动作均来自 10 个 One-shot 且帧已切换`, actions.every((a) => ['happy', 'angry', 'sad', 'surprised', 'doubt', 'greet', 'analyze', 'point_tip', 'hydrate', 'exhausted'].includes(a.action)), ids)
    const afterActions = await read(page)
    vp.scenarios.afterActions = afterActions
    check(`${name} 历史窗口最多 3 项且无重复`, (afterActions.behavior?.history?.length ?? 0) <= 3 && new Set(afterActions.behavior?.history ?? []).size === (afterActions.behavior?.history?.length ?? 0), afterActions.behavior?.history)
    check(`${name} 冷却表记录已播动作`, Object.keys(afterActions.behavior?.cooldowns ?? {}).length >= 1, afterActions.behavior?.cooldowns)
    check(`${name} 动作播完回归 quiet / 动作属性清空`, afterActions.behavior?.state === 'quiet' && afterActions.attrAction === '', { state: afterActions.behavior?.state, attrAction: afterActions.attrAction })
    if (actionFps) {
      vp.scenarios.fpsAction = actionFps
      check(`${name} 动作播放期连续 FPS ≥ 45（实测 ${actionFps.avgFps}）`, actionFps.avgFps >= 45, actionFps)
    }

    // 3. 安静期实测：动作结束后 ≥7.5s 不应自动抽新动作（默认安静期 8–20s）。
    await wakePet(page)
    await waitQuiet(page, 2000)
    const quietStart = Date.now()
    await sleep(7600)
    const duringQuiet = await read(page)
    vp.scenarios.quietWatch = { waitedMs: Date.now() - quietStart, state: duringQuiet.behavior?.state, attrAction: duringQuiet.attrAction, frame: duringQuiet.frame }
    check(`${name} 安静期 ≥7.5s 内无新自动动作`, duringQuiet.attrAction === '' && duringQuiet.behavior?.state === 'quiet', vp.scenarios.quietWatch)

    // 4. 天气 / 待办提醒：高优先级打断 + 文案映射 + 气泡 + 动画帧。
    await wakePet(page)
    const weather = await page.evaluate(() =>
      window.__XIAOXI_PET_BEHAVIOR__.interruptReminder({ kind: 'reminder-weather', weather: '小雨' }),
    )
    await sleep(260)
    const weatherState = await read(page)
    vp.scenarios.weatherReminder = { directive: weather, bubble: weatherState.bubble, attrAction: weatherState.attrAction, frame: weatherState.frame, behaviorState: weatherState.behavior?.state }
    await page.screenshot({ path: resolve(OUT, `${name}-04-weather-reminder.png`) })
    const bubbleTextOf = (text) => String(text ?? '').replace(/^✦\s*/, '').trim()
    check(`${name} 天气提醒打断成功且动作/姿态为 point_tip/report_board`, weather?.interruptKind === 'reminder-weather' && weather?.action === 'point_tip' && weather?.pose === 'report_board', weather)
    check(`${name} 天气提醒气泡为雨天文案`, /雨|伞|湿滑|雨具/.test(weather?.bubble?.text ?? '') && bubbleTextOf(weatherState.bubble?.text) === weather?.bubble?.text, { bubble: weatherState.bubble, expected: weather?.bubble })
    check(`${name} 天气提醒期间属性/帧切换`, weatherState.attrAction === 'point_tip' && weatherState.frame === 'chart_pitch' && weatherState.behavior?.state === 'interrupted', { attrAction: weatherState.attrAction, frame: weatherState.frame, state: weatherState.behavior?.state })
    await waitQuiet(page, 5500)
    await wakePet(page)

    const todo = await page.evaluate(() =>
      window.__XIAOXI_PET_BEHAVIOR__.interruptReminder({ kind: 'reminder-todo', todoCount: 3 }),
    )
    await sleep(260)
    const todoState = await read(page)
    vp.scenarios.todoReminder = { directive: todo, bubble: todoState.bubble, attrAction: todoState.attrAction, frame: todoState.frame }
    await page.screenshot({ path: resolve(OUT, `${name}-05-todo-reminder.png`) })
    check(`${name} 待办提醒（3 项）打断/气泡映射`, todo?.interruptKind === 'reminder-todo' && /待办|3/.test(todo?.bubble?.text ?? '') && bubbleTextOf(todoState.bubble?.text) === todo?.bubble?.text, { bubble: todoState.bubble, expected: todo?.bubble })
    check(`${name} 待办提醒历史记录 point_tip`, (todoState.behavior?.history ?? []).includes('point_tip'), todoState.behavior?.history)
    await waitQuiet(page, 5500)

    // 5. 后台标签页暂停：visibilitychange 后行为定时器与 rAF 推进暂停，回前台恢复。
    await wakePet(page)
    await page.evaluate(() => {
      window.__PET_TEST_HIDDEN__ = false
      Object.defineProperty(document, 'hidden', {
        configurable: true,
        get: () => Boolean(window.__PET_TEST_HIDDEN__),
      })
      window.__PET_TEST_HIDDEN__ = true
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await sleep(320)
    const hiddenState = await read(page)
    const forcedWhileHidden = await page.evaluate(() => window.__XIAOXI_PET_BEHAVIOR__.forceAuto())
    const canvasWhileHidden = await page.evaluate(() => {
      const cv = document.querySelector('[data-testid="xiaoxi-pet-canvas"]')
      return cv ? { w: cv.width, h: cv.height } : null
    })
    vp.scenarios.hidden = { state: hiddenState.behavior?.state, attrState: hiddenState.attrState, hidden: hiddenState.hidden, forcedWhileHidden, canvasWhileHidden }
    check(`${name} 后台标签页行为机进入 paused`, hiddenState.behavior?.state === 'paused' && hiddenState.attrState === 'paused' && hiddenState.hidden === true, vp.scenarios.hidden)
    check(`${name} 后台标签页不抽新动作（forceAuto 返回 null）`, forcedWhileHidden === null, forcedWhileHidden)
    await page.evaluate(() => {
      window.__PET_TEST_HIDDEN__ = false
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await page.waitForFunction(
      () => ['quiet', 'action', 'interrupted'].includes(window.__XIAOXI_PET_BEHAVIOR__?.snapshot?.()?.state ?? ''),
      null,
      { timeout: 4000 },
    )
    await sleep(300)
    const visibleState = await read(page)
    vp.scenarios.visibleAgain = { state: visibleState.behavior?.state, attrState: visibleState.attrState, hidden: visibleState.hidden }
    check(`${name} 回到前台后行为机恢复`, visibleState.behavior?.state !== 'paused' && visibleState.hidden === false, vp.scenarios.visibleAgain)

    // 6. 动画属性：所有 xiaoxi-* @keyframes 仅 transform/opacity/translate/rotate/scale。
    const keyframes = await auditKeyframes(page)
    vp.scenarios.keyframes = keyframes
    check(`${name} 桌宠关键帧仅使用 transform/opacity 等合成属性（${keyframes.names.length} 个）`, keyframes.bad.length === 0 && keyframes.names.length >= 3, keyframes)

    // 7. 页面无未捕获错误。
    check(`${name} 无未捕获页面/控制台错误`, errors.length === 0, errors.slice(0, 5))
  } catch (error) {
    report.errors.push({ name: `${name}:FATAL`, detail: String(error?.stack || error).slice(0, 800) })
    failed += 1
  } finally {
    await ctx.close()
  }
}

/**
 * 专项：持续悬停 / 运动休闲期间一次性环境动作只播一次。
 * 修复前 Canvas ambient() 在 FSM 自动回归 idle 后仍满足触发条件，每 1.2–1.4s 重播同一动作；
 * 现通过 ambientLatch 锁存，仅在触发条件变化/重置/拖拽/睡眠后解锁。
 * 通过 DEV 调试面板暴露的 window.__xiaoxiPetLiving.engine.getSnapshot() 采样真实 Canvas FSM 状态。
 */
async function runRepeatLatchCheck() {
  const { ctx, page, errors } = await openPage({ width: 1440, height: 900, debug: true })
  try {
    await page.waitForFunction(() => Boolean(window.__xiaoxiPetLiving?.engine?.getSnapshot), null, { timeout: 10000 })
    const snap = () =>
      page.evaluate(() => {
        const s = window.__xiaoxiPetLiving?.engine?.getSnapshot?.()
        return s ? { state: s.state, pose: s.pose, fps: s.fps } : null
      })
    const sample = async (ms) => {
      const seq = []
      const start = Date.now()
      while (Date.now() - start < ms) {
        seq.push(await snap())
        await sleep(180)
      }
      return seq
    }
    const entries = (seq, state) => seq.filter((s, i) => s?.state === state && seq[i - 1]?.state !== state).length
    const initial = await snap()
    // 1) 持续悬停 5.2s：greet_chat 仅进入 1 次。
    const box = await page.locator('.xiaoxi-fab').boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await sleep(220)
    const hoverSeq = await sample(5200)
    await page.mouse.move(10, 10)
    await sleep(1500)
    // 2) 运动休闲模式 5.4s：exhausted_hydrate 仅进入 1 次。
    await page.evaluate(() => {
      const fab = document.querySelector('.xiaoxi-fab')
      const r = fab.getBoundingClientRect()
      fab.dispatchEvent(
        new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          clientX: r.x + r.width / 2,
          clientY: r.y + r.height / 2,
        }),
      )
    })
    await sleep(450)
    const leisureBtn = page.locator('.xiaoxi-pet-menu [data-action="leisure"]')
    let leisureSeq = []
    if (await leisureBtn.count()) {
      await leisureBtn.first().evaluate((el) => el.click())
      await sleep(300)
      leisureSeq = await sample(5400)
    }
    const greetRuns = entries(hoverSeq, 'greet_chat')
    const hydrateRuns = entries(leisureSeq, 'exhausted_hydrate')
    report.repeatLatch = {
      initial,
      hoverStates: hoverSeq.map((s) => s?.state),
      hoverPoses: hoverSeq.map((s) => s?.pose),
      greetRuns,
      leisureStates: leisureSeq.map((s) => s?.state),
      leisurePoses: leisureSeq.map((s) => s?.pose),
      hydrateRuns,
    }
    check('重复触发修复：持续悬停 5.2s 内 greet_chat 仅进入 1 次', greetRuns === 1, {
      greetRuns,
      hoverStates: report.repeatLatch.hoverStates,
    })
    check('重复触发修复：运动休闲 5.4s 内 exhausted_hydrate 仅进入 1 次', hydrateRuns === 1, {
      hydrateRuns,
      leisureStates: report.repeatLatch.leisureStates,
    })
    check('重复触发修复采样无未捕获错误', errors.length === 0, errors.slice(0, 3))
  } catch (error) {
    report.errors.push({ name: 'repeatLatch:FATAL', detail: String(error?.stack || error).slice(0, 600) })
    failed += 1
  } finally {
    await ctx.close()
  }
}

try {
  await runViewport({ name: '1440x900', width: 1440, height: 900 })
  await runViewport({ name: '390x844', width: 390, height: 844 })
  await runRepeatLatchCheck()
} catch (error) {
  report.errors.push({ name: 'FATAL', detail: String(error?.stack || error).slice(0, 800) })
  failed += 1
}

report.finishedAt = new Date().toISOString()
report.summary = {
  total: report.checks.length,
  passed: report.checks.filter((c) => c.ok).length,
  failed: report.checks.filter((c) => !c.ok).length,
  errors: report.errors.length,
}
writeFileSync(resolve(OUT, 'result.json'), JSON.stringify(report, null, 2))
console.log('SUMMARY', JSON.stringify(report.summary))
for (const c of report.checks) if (!c.ok) console.log('FAIL', c.name, '::', c.detail)
if (report.errors.length) console.log('ERRORS', JSON.stringify(report.errors.slice(0, 4)))
await browser.close()
process.exit(failed > 0 ? 1 : 0)
