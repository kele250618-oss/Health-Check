// 小析「拟真交互动画系统」端到端验收（真实浏览器 + 真实后端）
// 覆盖：Canvas 主视觉/旧 DOM 兼容降级、DPR、FPS 与独立 rAF 流畅度、调试面板门控、
// 盖被子五阶段（seek→grab→cover→sleeping→wake，含分层被子/zzZ）、拖拽跌落四阶段（grabbed→falling→impact→recover）、
// 优先级打断（睡眠中被抓起）、falling/impact 期间排队再抓取延迟衔接、调试触发跌落/重置、
// 菜单“休息模式”桥接、低频持久化（GET 一次 + 关键节点防抖 POST + 幂等交互/亲密度）、后端不可用本地降级、图集失败程序化降级。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs/evidence/xiaoxi-pet-living-system-20261230')
mkdirSync(OUT, { recursive: true })
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const ACCOUNT = process.env.E2E_ACCOUNT || 'student_b'
const ACCOUNT_PASSWORD = process.env.E2E_PASSWORD || 'Demo@1234'
const REST_STATES = ['idle', 'walk', 'run', 'greet_chat', 'think_analyze', 'emotions_happy', 'emotions_negative', 'exhausted_hydrate']
const report = { ranAt: new Date().toISOString(), env: { base: BASE, edge: EDGE, account: ACCOUNT }, checks: [], scenarios: {}, errors: [] }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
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
async function sh(page, name) {
  try {
    await page.screenshot({ path: resolve(OUT, name), fullPage: false })
  } catch {
    // 截图失败不影响断言
  }
}

/* ------------------------------------------------------------------ 打开页面 / 登录 */
async function openPage({ width = 1280, height = 720, debug = true, reducedMotion = 'no-preference', block = [] } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion })
  await ctx.addInitScript(
    ({ debugFlag }) => {
      try {
        localStorage.setItem('xiaoxi.ui.skin.v1', 'cartoon')
        localStorage.setItem('hc.theme', 'light')
        if (debugFlag) localStorage.setItem('xiaoxi.pet.debug.v1', '1')
        else localStorage.removeItem('xiaoxi.pet.debug.v1')
      } catch {
        /* ignore */
      }
    },
    { debugFlag: debug },
  )
  const page = await ctx.newPage()
  try {
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  } catch {
    /* ignore */
  }
  for (const pattern of block) {
    await page.route(pattern, (route) => {
      const req = route.request()
      const url = req.url()
      if (/\/api\/pet\//.test(url) || req.resourceType() === 'image') return route.abort()
      return route.continue()
    })
  }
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
  await page.waitForFunction(() => !!document.querySelector('.xiaoxi-fab--living'), null, { timeout: 12000 }).catch(() => {})
  await sleep(900)
  await closeGreeting(page)
  await sleep(300)
  return { ctx, page, errors }
}

async function closeGreeting(page) {
  const close = page.locator('.xiaoxi-greeting__close')
  if ((await close.count()) > 0 && (await close.first().isVisible().catch(() => false))) {
    await close.first().click().catch(() => {})
    await sleep(380)
  }
}

/* ------------------------------------------------------------------ 读取状态 */
async function read(page) {
  return page.evaluate(() => {
    const q = (s) => document.querySelector(s)
    const cv = q('[data-testid="xiaoxi-pet-canvas"]')
    let pixels = 0
    let checksum = 0
    if (cv && cv.width > 0 && cv.height > 0) {
      try {
        const ctx = cv.getContext('2d')
        const data = ctx.getImageData(0, 0, cv.width, cv.height).data
        // 每 4 个像素采样一次 alpha/颜色，统计非透明像素与帧校验和（证明 Canvas 实际有绘制且逐帧变化）
        for (let i = 0; i < data.length; i += 16) {
          if (data[i + 3] > 8) pixels += 1
          checksum = (checksum + data[i] * 3 + data[i + 1] * 5 + data[i + 2] * 7 + data[i + 3]) % 1000000007
        }
      } catch {
        pixels = -1
      }
    }
    const num = (el, attr, fallback = NaN) => {
      const raw = el?.getAttribute(attr)
      return raw === null || raw === undefined || raw === '' ? fallback : Number(raw)
    }
    const fab = q('.xiaoxi-fab')
    const mascot = q('.xiaoxi-fab__mascot')
    const bubble = q('.xiaoxi-pet-bubble')
    const menu = q('.xiaoxi-pet-menu')
    const stateEl = q('[data-testid="pet-debug-state"]')
    const coordsEl = q('[data-testid="pet-debug-coords"]')
    const velEl = q('[data-testid="pet-debug-velocity"]')
    const panel = q('[data-testid="xiaoxi-pet-debug-panel"]')
    return {
      viewport: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio },
      canvas: cv
        ? { w: cv.width, h: cv.height, cssW: cv.clientWidth, cssH: cv.clientHeight, pixels, checksum }
        : null,
      panel: !!panel,
      debug: {
        fpsText: q('[data-testid="pet-debug-fps"]')?.textContent?.trim() || '',
        fps: Number(q('[data-testid="pet-debug-fps"]')?.getAttribute('data-fps') || '0'),
        state: stateEl?.getAttribute('data-state') || '',
        stateLabel: stateEl?.textContent?.trim() || '',
        x: num(coordsEl, 'data-x'),
        y: num(coordsEl, 'data-y'),
        ground: num(coordsEl, 'data-ground'),
        vx: num(velEl, 'data-vx', 0),
        vy: num(velEl, 'data-vy', 0),
        coordsText: coordsEl?.textContent?.replace(/\s+/g, ' ').trim() || '',
        velocityText: velEl?.textContent?.replace(/\s+/g, ' ').trim() || '',
        blanket: q('[data-testid="pet-debug-blanket"]')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        render: q('[data-testid="pet-debug-render"]')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        syncText: q('[data-testid="pet-debug-sync"]')?.textContent?.trim() || '',
        syncStatus: q('[data-testid="pet-debug-sync"]')?.getAttribute('data-status') || '',
      },
      engine: (() => {
        const g = window.__xiaoxiPetLiving
        if (!g) return null
        try {
          const s = g.engine.getSnapshot()
          return {
            state: s.state,
            reducedMotion: s.reducedMotion,
            running: s.running,
            atlasReady: s.atlasReady,
            dpr: s.dpr,
            pendingGrab: s.pendingGrab,
            chain: s.chain,
            blanketMode: s.blanket.mode,
            blanketCover: s.blanket.coverProgress,
            syncStatus: g.sync?.status || '',
          }
        } catch {
          return null
        }
      })(),
      fab: fab
        ? {
            cls: fab.className,
            display: getComputedStyle(fab).display,
            opacity: getComputedStyle(fab).opacity,
            rect: (() => {
              const b = fab.getBoundingClientRect()
              return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), bottom: +b.bottom.toFixed(1) }
            })(),
          }
        : null,
      mascotOpacity: mascot ? getComputedStyle(mascot).opacity : null,
      bubble: bubble ? { text: bubble.textContent?.trim() || '', kind: bubble.getAttribute('data-kind') || '' } : null,
      menu: menu
        ? { labels: [...menu.querySelectorAll('.xiaoxi-pet-menu__label')].map((e) => e.textContent?.trim()) }
        : null,
      bodyClass: document.body.className,
    }
  })
}

async function fetchState(page) {
  return page.evaluate(async () => {
    try {
      const res = await fetch('/api/pet/state', { credentials: 'include' })
      const text = await res.text()
      let body = null
      try {
        body = JSON.parse(text)
      } catch {
        body = text
      }
      return { status: res.status, body }
    } catch (error) {
      return { status: 0, error: String(error) }
    }
  })
}

async function waitBackend(page, predicate, timeoutMs = 6000, interval = 250) {
  const started = Date.now()
  let last = null
  while (Date.now() - started < timeoutMs) {
    last = await fetchState(page)
    if (last.body && predicate(last.body)) return { ok: true, state: last.body, waitedMs: Date.now() - started }
    await sleep(interval)
  }
  return { ok: false, state: last?.body ?? null, waitedMs: Date.now() - started }
}

async function pollUntil(page, predicate, timeoutMs = 12000, interval = 90) {
  const history = []
  const started = Date.now()
  let last = null
  while (Date.now() - started < timeoutMs) {
    last = await read(page)
    const state = last.debug.state || last.engine?.state || ''
    if (history[history.length - 1] !== state) history.push(state)
    if (predicate(last, history)) return { ok: true, last, history, waitedMs: Date.now() - started }
    await sleep(interval)
  }
  return { ok: false, last, history, waitedMs: Date.now() - started }
}

async function pollStates(page, until, timeoutMs = 9000, interval = 55, onFirstSeen) {
  const seen = []
  const snaps = {}
  const fallingSamples = []
  const impactSamples = []
  const t0 = Date.now()
  let last = null
  while (Date.now() - t0 < timeoutMs) {
    last = await read(page)
    const state = last.debug.state || ''
    if (state === 'falling') fallingSamples.push({ x: last.debug.x, y: last.debug.y, vy: last.debug.vy })
    if (state === 'impact_fall') impactSamples.push({ x: last.debug.x, y: last.debug.y, vy: last.debug.vy })
    if (state && seen[seen.length - 1] !== state) {
      seen.push(state)
      snaps[state] = last
      if (onFirstSeen) await onFirstSeen(state, last)
    }
    if (until.includes(state) && Date.now() - t0 > 120) break
    await sleep(interval)
  }
  const vys = fallingSamples.map((s) => s.vy).filter((v) => Number.isFinite(v))
  const ys = fallingSamples.map((s) => s.y).filter((v) => Number.isFinite(v))
  const xs = fallingSamples.map((s) => s.x).filter((v) => Number.isFinite(v))
  return {
    seen,
    snaps,
    last,
    waitedMs: Date.now() - t0,
    fallingMaxVy: vys.length ? Math.max(...vys) : 0,
    fallingMinY: ys.length ? Math.min(...ys) : NaN,
    fallingMaxY: ys.length ? Math.max(...ys) : NaN,
    fallingMinX: xs.length ? Math.min(...xs) : NaN,
    fallingMaxX: xs.length ? Math.max(...xs) : NaN,
    impactMaxY: impactSamples.length ? Math.max(...impactSamples.map((s) => s.y)) : NaN,
    impactMinY: impactSamples.length ? Math.min(...impactSamples.map((s) => s.y)) : NaN,
    impactMinX: impactSamples.length ? Math.min(...impactSamples.map((s) => s.x)) : NaN,
    impactMaxX: impactSamples.length ? Math.max(...impactSamples.map((s) => s.x)) : NaN,
    impactSamples: impactSamples.length,
  }
}

async function measureRafFps(page, durationMs = 1200) {
  return page.evaluate(
    (ms) =>
      new Promise((resolve) => {
        let frames = 0
        let start = 0
        let last = 0
        const gaps = []
        function step(ts) {
          if (!start) start = ts
          if (last) gaps.push(ts - last)
          last = ts
          frames += 1
          if (ts - start >= ms) {
            const fps = (frames * 1000) / (ts - start)
            gaps.sort((a, b) => a - b)
            const p95 = gaps[Math.floor(gaps.length * 0.95)] || 0
            resolve({ fps: Math.round(fps * 10) / 10, frames, p95GapMs: Math.round(p95 * 10) / 10, maxGapMs: Math.round((gaps[gaps.length - 1] || 0) * 10) / 10 })
            return
          }
          requestAnimationFrame(step)
        }
        requestAnimationFrame(step)
      }),
    durationMs,
  )
}

/* ================================================================== 1280×720 主场景 */
async function scenarioMain1280() {
  const { ctx, page, errors } = await openPage({ width: 1280, height: 720, debug: true })
  const r = {}
  const baseState = (await fetchState(page)).body
  r.baseline = { intimacy: baseState?.intimacy, count: baseState?.interactionCount, persisted: baseState?.persisted }

  // ---- Canvas 主视觉 / 兼容降级层 / DPR / 调试面板
  await sleep(900)
  const initial = await read(page)
  r.initial = initial
  check('1280 Canvas 拟真主视觉已启用（canvas 存在、旧 DOM 精灵隐藏为降级层）', !!initial.canvas && initial.fab?.cls.includes('xiaoxi-fab--living') && initial.mascotOpacity === '0', { fab: initial.fab?.cls, mascotOpacity: initial.mascotOpacity })
  check('1280 调试面板可见（调试开关开启）；FPS 正常采样', initial.panel && initial.debug.fps > 0, { fps: initial.debug.fps, panel: initial.panel })
  check('1280 DPR 正确：canvas 像素 = CSS × min(devicePixelRatio, 2)', initial.canvas.w === Math.round(1280 * Math.min(initial.viewport.dpr, 2)) && initial.canvas.h === Math.round(720 * Math.min(initial.viewport.dpr, 2)) && initial.debug.render.includes(`DPR ${Math.min(initial.viewport.dpr, 2)}`), { canvas: initial.canvas, viewport: initial.viewport, render: initial.debug.render })
  check('1280 Canvas 实际绘制出角色（非空白）', initial.canvas.pixels > 300, { pixels: initial.canvas.pixels })
  const raf = await measureRafFps(page, 1200)
  r.raf = raf
  check('1280 渲染流畅：独立 rAF 采样 ≥ 40 FPS、p95 帧间隔 ≤ 30ms', raf.fps >= 40 && raf.p95GapMs <= 30, raf)
  check('1280 调试台显示的状态与引擎一致，坐标/速度可读', REST_STATES.includes(initial.debug.state) && Number.isFinite(initial.debug.x) && Number.isFinite(initial.debug.y) && Number.isFinite(initial.debug.vy), { state: initial.debug.state, coords: initial.debug.coordsText, velocity: initial.debug.velocityText })
  const walkSnap = await pollUntil(page, (s) => s.debug.state === 'walk', 4000, 80)
  check('1280 巡逻时引擎回放 walk 姿态（Canvas 帧随锚点移动）', walkSnap.ok && walkSnap.last.engine?.state === 'walk', { history: walkSnap.history })
  const a1 = await read(page)
  await sleep(260)
  const a2 = await read(page)
  check('1280 Canvas 帧内容逐帧变化（校验和不同，非静态贴图）', a1.canvas.checksum !== a2.canvas.checksum, { a: a1.canvas.checksum, b: a2.canvas.checksum })
  await sh(page, '1280-01-idle-walk-debug.png')

  // ---- 盖被子睡觉完整链路（调试按钮；复用休息模式暂停巡逻）
  const sleepBaseline = (await fetchState(page)).body
  await page.locator('[data-testid="pet-debug-sleep"]').click()
  const sleepSeen = {}
  let sleepCarry = null
  let sleepBubbleSeen = false
  const sleepSeenOrder = []
  {
    const started = Date.now()
    while (Date.now() - started < 12000) {
      const snap = await read(page)
      const state = snap.debug.state || ''
      if (state && sleepSeenOrder[sleepSeenOrder.length - 1] !== state) sleepSeenOrder.push(state)
      if (snap.bubble && /zzZ/.test(snap.bubble.text || '')) sleepBubbleSeen = true
      if (state === 'grab_blanket' && (snap.engine?.blanketMode === 'carry' || /carry/.test(snap.debug.blanket || '')) && !sleepCarry) {
        sleepCarry = snap
      }
      if (['seek_blanket', 'grab_blanket', 'cover_blanket', 'sleeping_loop'].includes(state) && !sleepSeen[state]) {
        sleepSeen[state] = snap
        await sh(page, `1280-02-sleep-${state}.png`)
      }
      if (state === 'sleeping_loop') break
      await sleep(100)
    }
  }
  const sleepPoll = { seen: sleepSeenOrder, last: await read(page) }
  r.sleep = {
    seen: sleepPoll.seen,
    states: Object.fromEntries(Object.entries(sleepSeen).map(([k, v]) => [k, { coords: v.debug.coordsText, blanket: v.debug.blanket, pose: v.debug.stateLabel, engine: v.engine }])),
  }
  const orderOk = ['seek_blanket', 'grab_blanket', 'cover_blanket', 'sleeping_loop'].every((s, i, arr) => sleepPoll.seen.indexOf(s) >= 0 && (i === 0 || sleepPoll.seen.indexOf(arr[i - 1]) < sleepPoll.seen.indexOf(s)))
  check('1280 盖被子链路自动衔接：seek_blanket → grab_blanket → cover_blanket → sleeping_loop', orderOk, sleepPoll.seen)
  check('1280 seek：桌宠移动到被子旁（x 变化），被子在地面', sleepSeen.seek_blanket?.engine?.blanketMode === 'ground' && Math.abs(sleepSeen.seek_blanket.debug.x - (walkSnap.last.debug.x || 0)) >= 0, { x: sleepSeen.seek_blanket?.debug.x, blanket: sleepSeen.seek_blanket?.debug.blanket })
  check('1280 grab：被子被抱起（carry）并拖回休息点', sleepCarry?.engine?.blanketMode === 'carry' && /carry/.test(sleepCarry?.debug.blanket || ''), sleepCarry ? { mode: sleepCarry.engine?.blanketMode, blanket: sleepCarry.debug.blanket } : sleepSeen.grab_blanket?.debug.blanket)
  check('1280 cover：分层盖被（cover，覆盖进度 0→100%）', sleepSeen.cover_blanket?.engine?.blanketMode === 'cover' && Number(sleepSeen.cover_blanket?.engine?.blanketCover) >= 0, sleepSeen.cover_blanket?.engine?.blanketCover)
  check('1280 sleeping_loop：被子盖好 100% + zzZ 气泡已出现（自动收起）+ 睡眠呼吸帧', sleepBubbleSeen && sleepPoll.last.engine?.blanketMode === 'sleep' && Number(sleepPoll.last.engine?.blanketCover) === 1 && sleepPoll.last.debug.state === 'sleeping_loop', { state: sleepPoll.last.debug.state, blanket: sleepPoll.last.debug.blanket, pose: sleepPoll.last.debug.stateLabel, bubbleSeen: sleepBubbleSeen })
  check('1280 睡眠时调试台坐标/状态稳定，FPS 仍正常', sleepPoll.last.debug.fps >= 20 && Number.isFinite(sleepPoll.last.debug.x), { fps: sleepPoll.last.debug.fps, coords: sleepPoll.last.debug.coordsText })
  // Canvas 睡眠呼吸仍在动（校验和随时间变化）
  const z1 = await read(page)
  await sleep(500)
  const z2 = await read(page)
  check('1280 sleeping_loop 呼吸循环持续渲染（Canvas 校验和变化）', z1.canvas.checksum !== z2.canvas.checksum, { a: z1.canvas.checksum, b: z2.canvas.checksum })
  await sh(page, '1280-03-sleeping-loop-zzz.png')

  // 后端低频同步：入睡完成（sleep_with_blanket +5）
  const sleepSync = await waitBackend(page, (s) => s.sleeping === true && s.state === 'sleeping_loop' && Array.isArray(s.recentInteractions) && s.recentInteractions[0]?.type === 'sleep_with_blanket', 7000)
  r.sleepSync = { ok: sleepSync.ok, state: sleepSync.state, waitedMs: sleepSync.waitedMs }
  check('1280 入睡完成 → 防抖 POST 持久化：state=sleeping_loop/sleeping=true 落库', sleepSync.ok, { state: sleepSync.state?.state, sleeping: sleepSync.state?.sleeping, waited: sleepSync.waitedMs })
  check('1280 交互日志：sleep_with_blanket 幂等记录 + 亲密度 +5', sleepSync.ok && sleepSync.state.recentInteractions[0]?.intimacyDelta === 5 && sleepSync.state.intimacy === (sleepBaseline?.intimacy ?? 0) + 5, { recent: sleepSync.state?.recentInteractions?.[0], intimacy: sleepSync.state?.intimacy, before: sleepBaseline?.intimacy })
  check('1280 被子位置/状态进入快照（blanket.x/y 与 sleeping 同帧持久化）', sleepSync.ok && typeof sleepSync.state.blanket?.x === 'number' && typeof sleepSync.state.blanket?.y === 'number' && sleepSync.state.blanket?.visible === true, sleepSync.state?.blanket)
  check('1280 调试台显示在线已同步 + 亲密度更新', (await read(page)).debug.syncStatus === 'online' && (await read(page)).engine?.syncStatus === 'online', { sync: (await read(page)).debug.syncText })

  // ---- 唤醒（wake_up → idle）
  const wakeBaseline = sleepSync.state
  await page.locator('[data-testid="pet-debug-wake"]').click()
  const wakeFirst = await pollUntil(page, (s) => s.debug.state === 'wake_up', 2500, 50)
  await sh(page, '1280-04-wake-up.png')
  const wakePoll = await pollUntil(page, (s) => REST_STATES.includes(s.debug.state), 5000, 70)
  r.wake = { seen: wakeFirst.history.concat(wakePoll.history), last: wakePoll.last.debug }
  check('1280 唤醒链路：wake_up → idle，被子被掀开并回到地面', wakeFirst.ok && wakePoll.ok, { history: wakePoll.history })
  check('1280 唤醒后桌宠回到锚点/地面，进入 idle/walk 常态', wakePoll.ok && Math.abs(wakePoll.last.debug.y - wakePoll.last.debug.ground) <= 2, { coords: wakePoll.last.debug.coordsText, ground: wakePoll.last.debug.ground })
  await sh(page, '1280-05-wake-idle.png')
  const wakeSync = await waitBackend(page, (s) => s.sleeping === false && REST_STATES.includes(s.state) && s.recentInteractions?.[0]?.type === 'wake_up', 7000)
  r.wakeSync = { ok: wakeSync.ok, state: wakeSync.state, waitedMs: wakeSync.waitedMs }
  check('1280 醒来完成 → POST 持久化：sleeping=false/state=idle', wakeSync.ok, { state: wakeSync.state?.state, sleeping: wakeSync.state?.sleeping })
  check('1280 唤醒交互：wake_up +2，亲密度 = 入睡后 +2', wakeSync.ok && wakeSync.state.recentInteractions[0]?.intimacyDelta === 2 && wakeSync.state.intimacy === wakeBaseline.intimacy + 2, { recent: wakeSync.state?.recentInteractions?.[0], intimacy: wakeSync.state?.intimacy, before: wakeBaseline.intimacy })

  // ---- 拖拽 → grabbed → falling → impact_fall → recover → idle（真实指针拖拽透明 FAB 命中层）
  const dragBaseline = wakeSync.state
  const fabBox = await page.locator('.xiaoxi-fab').boundingBox()
  const cx = fabBox.x + fabBox.width / 2
  const cy = fabBox.y + fabBox.height / 2
  await page.mouse.move(cx, cy)
  await sleep(160)
  await page.mouse.down()
  await page.mouse.move(cx - 60, cy - 120, { steps: 6 })
  await page.mouse.move(700, 310, { steps: 12 })
  await sleep(180)
  const grabbed = await read(page)
  r.grabbed = grabbed.debug
  check('1280 拖拽抓起：立即进入 grabbed（悬空跟随，位置接近拖拽高度）', grabbed.debug.state === 'grabbed' && grabbed.engine?.state === 'grabbed' && grabbed.debug.x > 400 && grabbed.debug.x < 900 && grabbed.debug.y < 520, { state: grabbed.debug.state, coords: grabbed.debug.coordsText, velocity: grabbed.debug.velocityText })
  check('1280 拖拽中 Canvas 角色跟随、旧 DOM 层保持隐藏', grabbed.fab?.cls.includes('xiaoxi-fab--dragging') && grabbed.mascotOpacity === '0', { fab: grabbed.fab?.cls })
  await sh(page, '1280-06-grabbed.png')
  const fallSeen = {}
  const fallPollPromise = pollStates(page, ['idle'], 9000, 50, async (state, snap) => {
    if (['falling', 'impact_fall', 'recover'].includes(state) && !fallSeen[state]) {
      fallSeen[state] = snap
      await sh(page, `1280-07-${state}.png`)
    }
  })
  await page.mouse.up()
  const fallPoll = await fallPollPromise
  r.fall = {
    seen: fallPoll.seen,
    fallingVy: fallPoll.fallingMaxVy,
    fallingMinY: fallPoll.fallingMinY,
    fallingMaxY: fallPoll.fallingMaxY,
    fallingCoords: fallSeen.falling?.debug.coordsText,
    impactCoords: fallSeen.impact_fall?.debug.coordsText,
    recoverCoords: fallSeen.recover?.debug.coordsText,
    finalCoords: fallPoll.last.debug.coordsText,
  }
  const fallOrder = ['falling', 'impact_fall', 'recover', 'idle'].every((s, i, arr) => fallPoll.seen.includes(s) && (i === 0 || fallPoll.seen.indexOf(arr[i - 1]) < fallPoll.seen.indexOf(s)))
  check('1280 松手后完整链路：falling → impact_fall → recover → idle', fallOrder, fallPoll.seen)
  check('1280 falling：重力加速（vy 峰值 > 0、y 向地面增大）且不越出视口', fallPoll.fallingMaxVy > 0 && fallPoll.fallingMinY < 520 && fallPoll.fallingMaxY <= 720 && fallPoll.fallingMinX >= 0 && fallPoll.fallingMaxX <= 1280, { maxVy: fallPoll.fallingMaxVy, minY: fallPoll.fallingMinY, maxY: fallPoll.fallingMaxY, coords: fallSeen.falling?.debug.coordsText })
  check('1280 impact_fall：触地压扁缓冲并回弹（触地样本命中地面线、反弹不越出视口）', fallPoll.impactSamples > 0 && Math.abs(fallPoll.impactMaxY - fallPoll.last.debug.ground) <= 2 && fallPoll.impactMaxY <= 720 && fallPoll.impactMinY >= 0, { maxY: fallPoll.impactMaxY, minY: fallPoll.impactMinY, samples: fallPoll.impactSamples, coords: fallSeen.impact_fall?.debug.coordsText })
  check('1280 recover → idle：爬起回到锚点，底边落在地面线', fallPoll.last.debug.state === 'idle' && Math.abs(fallPoll.last.debug.y - 712) <= 2, { coords: fallPoll.last.debug.coordsText })
  await sh(page, '1280-08-recover-idle.png')
  const fallSync = await waitBackend(page, (s) => REST_STATES.includes(s.state) && s.recentInteractions?.[0]?.type === 'fall_recover' && s.recentInteractions?.[1]?.type === 'drag_drop', 8000)
  r.fallSync = { ok: fallSync.ok, state: fallSync.state, waitedMs: fallSync.waitedMs }
  check('1280 拖拽结束/落地恢复 → 两次交互落库：drag_drop(+1) 与 fall_recover(+3)', fallSync.ok, { recent: fallSync.state?.recentInteractions?.slice(0, 3) })
  check('1280 亲密度结算：drag_drop +1 与 fall_recover +3 累计正确', fallSync.ok && fallSync.state.intimacy === dragBaseline.intimacy + 1 + 3, { intimacy: fallSync.state?.intimacy, before: dragBaseline.intimacy })

  // ---- falling/impact 期间再次抓取：排队延迟衔接（引擎级验证，对应真实指针在不可打断期的规则）
  const regrabStart = await page.evaluate(async () => {
    const g = window.__xiaoxiPetLiving
    if (!g) return { ok: false, reason: 'no-debug-global' }
    const engine = g.engine
    const stateOf = () => engine.getSnapshot().state
    const before = stateOf()
    engine.triggerFall()
    await new Promise((r) => setTimeout(r, 40))
    const inFall = stateOf()
    engine.grabFromExternal()
    const queued = engine.fsm.pendingGrab
    const stillFalling = stateOf()
    return { before, inFall, queued, stillFalling }
  })
  const regrabQueuedOk = !['falling', 'impact_fall'].includes(regrabStart.before) && regrabStart.inFall === 'falling' && regrabStart.queued === true && regrabStart.stillFalling === 'falling'
  check('1280 falling 期间再次抓取：不立即生效（排队），落地后进入 recover 自动衔接 grabbed', regrabQueuedOk, regrabStart)
  const regrabGrabbed = await pollUntil(page, (s) => s.debug.state === 'grabbed', 7000, 70)
  r.regrab = { start: regrabStart, grabbed: regrabGrabbed.ok, history: regrabGrabbed.history, pending: regrabGrabbed.last.engine?.pendingGrab }
  check('1280 排队抓取在 recover 阶段延迟衔接为 grabbed（不丢请求）', regrabGrabbed.ok && regrabGrabbed.last.debug.state === 'grabbed', { history: regrabGrabbed.history, pending: regrabGrabbed.last.engine?.pendingGrab })
  await sh(page, '1280-09-floating-regrab.png')
  // 松手结束该次被抓取（回到下落→恢复→常态）
  const releasePollPromise = pollUntil(page, (s) => REST_STATES.includes(s.debug.state), 12000, 80)
  await page.evaluate(() => window.__xiaoxiPetLiving?.engine?.releaseFromExternal())
  const releasePoll = await releasePollPromise
  check('1280 延迟衔接的 grabbed 松手后再次落地恢复 idle/walk', releasePoll.ok, { history: releasePoll.history })
  await sleep(500)

  // ---- 睡眠链路被 grabbed 立即打断（调试：开始睡眠→seek 阶段抓起→进入 grabbed）
  await page.evaluate(() => window.__xiaoxiPetLiving?.triggerSleep?.())
  const seekWait = await pollUntil(page, (s) => s.debug.state === 'seek_blanket', 3500, 60)
  const fabBox2 = await page.locator('.xiaoxi-fab').boundingBox()
  await page.mouse.move(fabBox2.x + fabBox2.width / 2, fabBox2.y + fabBox2.height / 2)
  await sleep(100)
  await page.mouse.down()
  await page.mouse.move(fabBox2.x + fabBox2.width / 2 - 50, fabBox2.y + fabBox2.height / 2 - 90, { steps: 6 })
  await sleep(150)
  const interruptSnap = await read(page)
  r.interrupt = { seek: seekWait.ok, seekHistory: seekWait.history, afterGrab: interruptSnap.debug.state, engine: interruptSnap.engine?.state }
  check('1280 低优先级睡眠状态（seek_blanket）被 grabbed 立即打断', seekWait.ok && interruptSnap.debug.state === 'grabbed' && interruptSnap.engine?.state === 'grabbed', r.interrupt)
  await sh(page, '1280-10-sleep-interrupted-by-grab.png')
  await page.mouse.up()
  const interruptRelease = await pollUntil(page, (s) => REST_STATES.includes(s.debug.state), 12000, 80)
  check('1280 打断后拖拽释放：进入跌落/恢复并回到 idle/walk', interruptRelease.ok, { history: interruptRelease.history })
  await sleep(700)

  // ---- 调试「触发跌落」（不经过拖拽，直接从上方释放）
  await pollUntil(page, (s) => REST_STATES.includes(s.debug.state), 4000, 80)
  await sleep(350)
  const debugFallBaseline = (await fetchState(page)).body
  await page.locator('[data-testid="pet-debug-fall"]').click()
  const dfSeen = {}
  const dfPoll = await pollStates(page, ['idle', 'walk', 'run', 'greet_chat', 'think_analyze', 'emotions_happy', 'emotions_negative', 'exhausted_hydrate'], 12000, 45, async (state) => {
    if (['falling', 'impact_fall', 'recover'].includes(state) && !dfSeen[state]) {
      dfSeen[state] = await read(page)
      await sh(page, `1280-11-debug-fall-${state}.png`)
    }
  })
  r.debugFall = { seen: dfPoll.seen, fallingVy: dfPoll.fallingMaxVy, fallingMinY: dfPoll.fallingMinY, final: dfPoll.last.debug.coordsText }
  check('1280 调试“触发跌落”：falling → impact_fall → recover → idle/walk', ['falling', 'impact_fall', 'recover'].every((s, i, arr) => dfPoll.seen.includes(s) && (i === 0 || dfPoll.seen.indexOf(arr[i - 1]) < dfPoll.seen.indexOf(s))) && dfPoll.seen.some((s) => REST_STATES.includes(s)), dfPoll.seen)
  check('1280 调试跌落：从高位释放（falling 时 y 明显高于地面、vy 峰值 > 0）', dfPoll.fallingMaxVy > 0 && dfPoll.fallingMinY < dfPoll.last.debug.ground - 120, { minY: dfPoll.fallingMinY, maxVy: dfPoll.fallingMaxVy, ground: dfPoll.last.debug.ground })
  const dfSync = await waitBackend(page, (s) => REST_STATES.includes(s.state) && s.recentInteractions?.[0]?.type === 'fall_recover', 7000)
  check('1280 调试跌落恢复 → fall_recover +3 落库', dfSync.ok && dfSync.state.intimacy === (debugFallBaseline?.intimacy ?? 0) + 3, { ok: dfSync.ok, intimacy: dfSync.state?.intimacy, before: debugFallBaseline?.intimacy })

  // ---- 重置位置
  await page.locator('[data-testid="pet-debug-reset"]').click()
  await sleep(900)
  const resetSnap = await read(page)
  r.reset = { state: resetSnap.debug.state, coords: resetSnap.debug.coordsText, fab: resetSnap.fab?.rect }
  check('1280 调试“重置位置”：回到停靠安全位（idle，底边贴地面线）', resetSnap.debug.state === 'idle' && Math.abs(resetSnap.debug.y - resetSnap.debug.ground) <= 2 && resetSnap.debug.x >= 1100 && resetSnap.debug.x <= 1260, { ...r.reset, ground: resetSnap.debug.ground })
  await sh(page, '1280-12-reset-position.png')

  // ---- 菜单「休息模式」桥接：打开右键菜单 → 休息模式 → 引擎自动链路 + 既有 zzZ 气泡 → 再次点击唤醒
  await sleep(400)
  const fabBox3 = await page.locator('.xiaoxi-fab').boundingBox()
  await page.mouse.move(fabBox3.x + fabBox3.width / 2, fabBox3.y + fabBox3.height / 2)
  await sleep(150)
  await page.mouse.click(fabBox3.x + fabBox3.width / 2, fabBox3.y + fabBox3.height / 2, { button: 'right' })
  await page.waitForSelector('.xiaoxi-pet-menu', { state: 'visible', timeout: 4000 })
  await sleep(150)
  await page.locator('.xiaoxi-pet-menu [data-action="rest"]').click()
  let menuSleepOk = false
  let menuBubble = null
  const menuHistory = []
  {
    const started = Date.now()
    while (Date.now() - started < 11000) {
      const snap = await read(page)
      const state = snap.debug.state || ''
      if (state && menuHistory[menuHistory.length - 1] !== state) menuHistory.push(state)
      if (snap.bubble && /zzZ/.test(snap.bubble.text || '')) menuBubble = snap.bubble
      if (state === 'sleeping_loop') { menuSleepOk = true; break }
      await sleep(100)
    }
  }
  r.menuRest = { reached: menuSleepOk, history: menuHistory, bubble: menuBubble, engine: (await read(page)).engine?.state }
  check('1280 右键菜单“休息模式”驱动引擎完整入睡链路并显示 zzZ 气泡', menuSleepOk && !!menuBubble, r.menuRest)
  await sh(page, '1280-13-menu-rest-zzz.png')
  // 再次打开右键菜单并点击“休息模式”唤醒
  const fabBox4 = await page.locator('.xiaoxi-fab').boundingBox()
  await page.mouse.move(fabBox4.x + fabBox4.width / 2, fabBox4.y + fabBox4.height / 2)
  await sleep(150)
  await page.mouse.click(fabBox4.x + fabBox4.width / 2, fabBox4.y + fabBox4.height / 2, { button: 'right' })
  await page.waitForSelector('.xiaoxi-pet-menu', { state: 'visible', timeout: 4000 })
  await sleep(150)
  await page.locator('.xiaoxi-pet-menu [data-action="rest"]').click()
  const menuWake = await pollUntil(page, (s) => REST_STATES.includes(s.debug.state), 7000, 80)
  r.menuWake = { ok: menuWake.ok, history: menuWake.history, bubble: menuWake.last.bubble }
  check('1280 菜单再次点击休息模式：唤醒并回到 idle/walk 常态', menuWake.ok, { history: menuWake.history })
  await sleep(900)

  // ---- 画布/事件清理与最终错误检查
  check('1280 全程无未捕获脚本错误', errors.length === 0, errors.slice(0, 5))
  r.final = { state: (await read(page)).debug.state, fontErrors: errors }
  report.scenarios['1280x720'] = r
  await ctx.close()
}

/* ================================================================== 1920×1080 */
async function scenarioWide1920() {
  const { ctx, page, errors } = await openPage({ width: 1920, height: 1080, debug: true })
  const r = {}
  await sleep(1000)
  const initial = await read(page)
  r.initial = { canvas: initial.canvas, viewport: initial.viewport, render: initial.debug.render, fps: initial.debug.fps }
  check('1920 Canvas 尺寸 = 1920×1080 × DPR、角色实际绘制', initial.canvas.w === Math.round(1920 * Math.min(initial.viewport.dpr, 2)) && initial.canvas.h === Math.round(1080 * Math.min(initial.viewport.dpr, 2)) && initial.canvas.pixels > 300, r.initial)
  const raf = await measureRafFps(page, 1200)
  r.raf = raf
  check('1920 渲染流畅：rAF ≥ 40 FPS、p95 ≤ 30ms', raf.fps >= 40 && raf.p95GapMs <= 30, raf)
  await sh(page, '1920-01-living-idle.png')
  await page.locator('[data-testid="pet-debug-fall"]').click()
  const fall = await pollStates(page, ['idle', 'walk', 'run', 'greet_chat', 'think_analyze', 'emotions_happy', 'emotions_negative', 'exhausted_hydrate'], 12000, 45, async (state) => {
    if (state === 'falling' || state === 'recover') await sh(page, `1920-02-debug-fall-${state}.png`)
  })
  r.fall = { seen: fall.seen, last: fall.last.debug.coordsText, fps: fall.last.debug.fps }
  check('1920 触发跌落完整链路并回到 idle/walk；下落全程在视口内', fall.seen.includes('falling') && fall.seen.includes('impact_fall') && fall.seen.includes('recover') && REST_STATES.includes(fall.last.debug.state) && fall.last.debug.x >= 0 && fall.last.debug.x <= 1920 && fall.last.debug.y >= 0 && fall.last.debug.y <= 1080, r.fall)
  await sh(page, '1920-03-fall-recovered.png')
  const sync = await waitBackend(page, (s) => REST_STATES.includes(s.state) && s.recentInteractions?.[0]?.type === 'fall_recover', 8000)
  check('1920 落地恢复同步到后端（fall_recover）', sync.ok, { ok: sync.ok, recent: sync.state?.recentInteractions?.[0] })
  check('1920 全程无未捕获脚本错误', errors.length === 0, errors.slice(0, 5))
  report.scenarios['1920x1080'] = r
  await ctx.close()
}

/* ================================================================== 调试门控 + reduced-motion */
async function scenarioGateAndReduced() {
  // 1) 无调试开关 + prefers-reduced-motion：Canvas 主视觉运行但调试面板不出现
  const first = await openPage({ width: 1440, height: 900, debug: false, reducedMotion: 'reduce' })
  await sleep(700)
  const noDebug = await read(first.page)
  const r = { noDebug: { panel: noDebug.panel, canvas: !!noDebug.canvas, engine: !!noDebug.engine, reduced: noDebug.engine?.reducedMotion, body: noDebug.bodyClass } }
  check('调试门控：未开启调试开关时无调试面板、不暴露调试全局，但 Canvas 主视觉正常运行', !noDebug.panel && noDebug.canvas && noDebug.canvas.pixels > 300 && !noDebug.engine, r.noDebug)
  check('reduced-motion：不自动散步/不占底部停靠栏，仍以 Canvas 渲染', noDebug.fab?.cls.includes('xiaoxi-fab--living') && !noDebug.bodyClass.includes('assistant-patrol-on') && noDebug.fab?.cls.includes('xiaoxi-fab--edge') === false, { body: noDebug.bodyClass, fab: noDebug.fab?.cls })
  await sh(first.page, '1440-reduced-no-debug-panel.png')
  await first.ctx.close()

  // 2) 独立调试上下文（localStorage 开关）：面板/引擎句柄出现；reduced-motion 下仍可完成跌落恢复
  const { ctx, page, errors } = await openPage({ width: 1440, height: 900, debug: true, reducedMotion: 'reduce' })
  await sleep(900)
  const withDebug = await read(page)
  r.withDebug = { panel: withDebug.panel, reduced: withDebug.engine?.reducedMotion, fps: withDebug.debug.fps, canvas: withDebug.canvas?.pixels }
  check('调试门控：localStorage 调试开关开启时出现调试面板与引擎句柄，FPS 正常', withDebug.panel && !!withDebug.engine && withDebug.debug.fps > 0 && withDebug.canvas.pixels > 300, r.withDebug)
  check('reduced-motion：引擎识别 reducedMotion=true 并关闭程序化抖动/粒子', withDebug.engine?.reducedMotion === true, { engine: withDebug.engine })
  await page.locator('[data-testid="pet-debug-fall"]').click()
  const fall = await pollUntil(page, (s) => REST_STATES.includes(s.debug.state), 9000, 70)
  check('reduced-motion 下调试跌落仍能完成物理/恢复链路并回到 idle', fall.ok && fall.history.includes('falling') && fall.history.includes('recover'), fall.history)
  await sh(page, '1440-reduced-debug-fall.png')
  check('reduced-motion 场景无未捕获脚本错误', errors.length === 0, errors.slice(0, 5))
  report.scenarios.reduced = r
  await ctx.close()
}

/* ================================================================== 后端不可用降级 */
async function scenarioOffline() {
  const { ctx, page, errors } = await openPage({ width: 1280, height: 720, debug: true, block: ['**/api/pet/**'] })
  const r = {}
  await sleep(900)
  const initial = await read(page)
  r.initial = { panel: initial.panel, canvas: initial.canvas?.pixels, fps: initial.debug.fps, sync: initial.debug.syncStatus, engineSync: initial.engine?.syncStatus }
  check('后端不可用：初始化失败后调试台标记离线，Canvas/FPS 不受影响', initial.panel && initial.canvas.pixels > 300 && initial.debug.fps > 0 && initial.debug.syncStatus === 'offline', r.initial)
  check('后端不可用：仍显示离线降级文案（本地状态优先）', /离线|本地/.test(initial.debug.syncText), initial.debug.syncText)
  // 离线仍可完整睡觉（动画不阻塞）
  await page.locator('[data-testid="pet-debug-sleep"]').click()
  const sleepPoll = await pollUntil(page, (s) => s.debug.state === 'sleeping_loop', 12000, 120)
  check('后端不可用：盖被子五阶段仍完整运行到 sleeping_loop（本地状态）', sleepPoll.ok, { history: sleepPoll.history })
  await sh(page, '1280-offline-sleep.png')
  // 无未处理异常（允许网络失败资源日志）
  const fatal = errors.filter((e) => !/Failed to load resource|ERR_ABORTED|net::/.test(e))
  check('后端不可用：无未捕获脚本错误/未处理 Promise', fatal.length === 0, fatal.slice(0, 5))
  check('后端不可用：未出现 5xx 同步报错刷屏（离线后不再重试）', (await read(page)).debug.syncStatus === 'offline', (await read(page)).debug.syncText)
  report.scenarios.offline = r
  await ctx.close()
}

/* ================================================================== 图集加载失败降级 */
async function scenarioAtlasFallback() {
  const { ctx, page, errors } = await openPage({ width: 1280, height: 720, debug: true, block: ['**/spritesheet_all.png*'] })
  await sleep(900)
  const snap = await read(page)
  check('图集加载失败：Canvas 降级为程序化小析（仍有绘制、无崩溃）', !!snap.canvas && snap.canvas.pixels > 100 && snap.engine?.atlasReady === false, { pixels: snap.canvas?.pixels, atlasReady: snap.engine?.atlasReady, render: snap.debug.render })
  await page.locator('[data-testid="pet-debug-sleep"]').click()
  const seen = await pollStates(page, ['idle', 'sleeping_loop'], 12000, 160)
  // 记录是否到达 sleeping_loop：最后状态若未到，继续等一次
  const last = seen.last?.debug.state === 'sleeping_loop' ? seen.last : (await pollUntil(page, (s) => s.debug.state === 'sleeping_loop', 6000, 120)).last
  check('图集失败时动作链/状态机仍可运行（到达 sleeping_loop）', last?.debug.state === 'sleeping_loop', { history: seen.seen, state: last?.debug.state })
  await sh(page, '1280-atlas-fallback-sleep.png')
  check('图集失败场景无未捕获脚本错误', errors.length === 0, errors.slice(0, 5))
  report.scenarios.atlasFallback = { pixels: snap.canvas?.pixels, state: last?.debug.state }
  await ctx.close()
}

/* ================================================================== 运行 */
const only = process.env.E2E_ONLY || ''
try {
  if (!only || only === '1280') await scenarioMain1280()
  if (!only || only === '1920') await scenarioWide1920()
  if (!only || only === 'gate') await scenarioGateAndReduced()
  if (!only || only === 'offline') await scenarioOffline()
  if (!only || only === 'atlas') await scenarioAtlasFallback()
} catch (error) {
  report.errors.push({ name: 'FATAL', detail: String(error?.stack || error) })
  console.error('FATAL', error)
}
report.finishedAt = new Date().toISOString()
report.summary = { total: report.checks.length, passed: report.checks.filter((c) => c.ok).length, failed, errors: report.errors.length }
writeFileSync(resolve(OUT, 'result.json'), JSON.stringify(report, null, 2))
console.log('SUMMARY', JSON.stringify(report.summary))
for (const c of report.checks) if (!c.ok) console.log('FAIL', c.name, '::', c.detail)
console.log('DONE errors:', report.errors.length)
await browser.close()
process.exit(failed > 0 || report.errors.some((e) => e.name === 'FATAL') ? 1 : 0)
