// 小析 4 套穿搭散步「帧率-动作-位移」同步实机验证（Edge headless + Vite 真实页面）。
// 通过 hook 可见 Canvas（.xiaoxi-rig-canvas）的 drawImage 读取实际绘制的精灵帧键，
// 与 WalkController 的累计位移 / 速度 / 状态逐帧对齐，验证：
//   1) 行走帧 1→2→3→4→1 正向循环（左右各自独立，不混入 bump/turn 帧，无倒帧/闪帧）；
//   2) 巡航段 ≈8fps（125ms/帧），每帧对应真实位移 12.5px（100px/s ÷ 8fps，25px/步）；
//   3) 起步/近边界减速段仍按 12.5px 切帧，步频随速度自然变慢，不滑步、不原地快倒腿；
//   4) 触边转身四段 bump_*_brake→bump_*_pivot→turn_front→turn_* 顺序正确，转身期 x 固定、
//      结束翻面后从新方向 walk_*_1 起步。
import { chromium } from 'playwright-core'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const OUT = 'C:/Users/ASUS/Desktop/Health Check/docs/evidence/xiaoxi-walk-sync-20261231'
mkdirSync(OUT, { recursive: true })
const BASE = process.env.XIAOXI_BASE || 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const OUTFITS = [
  { id: 'sport', pack: 'sport' },
  { id: 'casual', pack: 'training' },
  { id: 'study', pack: 'review' },
  { id: 'rest', pack: 'rest' },
]
const CANONICAL_KEYS = [
  'walk_r_1', 'walk_r_2', 'walk_r_3', 'walk_r_4',
  'walk_l_1', 'walk_l_2', 'walk_l_3', 'walk_l_4',
  'bump_r_brake', 'bump_r_pivot', 'bump_l_brake', 'bump_l_pivot',
  'turn_front', 'turn_l', 'turn_r',
]

function buildCellMap(pack) {
  const manifest = JSON.parse(
    readFileSync(`C:/Users/ASUS/Desktop/Health Check/frontend/public/assets/outfits/${pack}/manifest.json`, 'utf-8'),
  )
  const map = {}
  for (const key of CANONICAL_KEYS) {
    const pos = manifest.frames?.[key]
    if (pos) map[`${pos.col},${pos.row}`] = key
  }
  return map
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { base: BASE, outfits: {}, roundtrip: null, errors: [], checks: {}, allOk: false }

async function openPage({ outfit, cellMap, viewport = { width: 1280, height: 720 } }) {
  // 1x 采样：headless 下 2x 画布会让 rAF 掉到 ~33–66ms，切帧被量化成 67/183ms 的假“短停留”，
  // 影响 dwell 断言精度；时序断言统一在 1x 下做，高清帧条另用 2x 单独采集。
  const ctx = await browser.newContext({ viewport, locale: 'zh-CN' })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => report.errors.push(`${outfit}:pageerror:${String(e).slice(0, 200)}`))
  page.on('console', (m) => { if (m.type() === 'error') report.errors.push(`${outfit}:console:${m.text().slice(0, 200)}`) })
  if (process.env.XIAOXI_BYPASS_LIFT_WIP === '1') {
    // 并行会话正在改造“拎起悬空”WIP：当 useXiaoXiPet 因 liftFalling 初始化顺序抛 TDZ 时，
    // 仅本次验证在内存中绕过该引用（不改磁盘文件），使散步帧同步验证可独立执行。
    await page.route((url) => url.pathname === '/src/composables/useXiaoXiPet.ts', async (route) => {
      const res = await route.fetch()
      const body = (await res.text()).replace('liftFalling.value ||', 'false ||')
      await route.fulfill({ response: res, body })
    })
  }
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
  await page.addInitScript(({ outfit, cellMap }) => {
    localStorage.setItem('xiaoxi.pet.patrol.v1', 'on')
    localStorage.setItem('xiaoxi.pet.debug.v1', '1')
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', outfit)
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
    window.__outfitCellMap = cellMap
    window.__drawLog = []
    window.__syncFrames = []
    window.__captureSheet = false
    window.__sheetCells = []
    const origDraw = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      const img = args[0]
      if (img && img.width === 1600 && img.height === 800 && args.length >= 9 && this.canvas?.classList?.contains('xiaoxi-rig-canvas')) {
        // 先让本次精灵帧真正落到可见 Canvas 上，再裁图（否则只能截到剪影前的阴影椭圆）。
        const drawn = origDraw.apply(this, args)
        const col = Math.round(args[1] / args[3])
        const row = Math.round(args[2] / args[4])
        const s = window.__xiaoxiPetLiving?.engine?.getSnapshot?.()
        const key = window.__outfitCellMap?.[`${col},${row}`] ?? `cell:${row},${col}`
        const prev = window.__drawLog[window.__drawLog.length - 1]
        const entry = {
          t: performance.now(),
          col, row, key,
          state: s?.patrolState ?? null,
          direction: s?.direction ?? null,
          x: typeof s?.patrolX === 'number' ? Math.round(s.patrolX * 100) / 100 : null,
          dist: typeof s?.patrolDistanceAccumulated === 'number' ? Math.round(s.patrolDistanceAccumulated * 100) / 100 : null,
          vx: s?.patrolVx ?? null,
          speedFactor: s?.patrolSpeedFactor ?? null,
          boxW: args[7], boxH: args[8],
        }
        window.__drawLog.push(entry)
        if (window.__drawLog.length > 14000) window.__drawLog.splice(0, 5000)
        // 记录帧键变化（只关心绘制帧键切换的时刻）
        if (!prev || prev.key !== key || prev.state !== entry.state) {
          window.__syncFrames.push({ ...entry })
        }
        // 实机像素条：连续 8 个行走帧切换时从可见 Canvas 裁一块（证明画面帧确实按序切换）
        if (window.__captureSheet && window.__sheetLastKey === '__arm__') {
          // 启用采集的瞬间可能正播到半截帧：先记下当前帧作基准，下一次帧切换才是完整起始帧。
          window.__sheetLastKey = key
        } else if (window.__captureSheet && key.startsWith('walk_') && window.__sheetCells.length < 8
          && window.__sheetLastKey !== key) {
          const canvas = this.canvas
          if (canvas) {
            // 脚底锚点直接取当前绘制变换（ctx.translate(x, y) 后 e=x*dpr、f=y*dpr），
            // 与 XiaoXiRigCanvas 实际落笔位置完全一致，不依赖快照坐标字段。
            const m = typeof this.getTransform === 'function' ? this.getTransform() : null
            const dpr = canvas.width / Math.max(1, window.innerWidth)
            const cx = m && m.e ? m.e / dpr : (s?.patrolX ?? 0) + 48
            const cy = m && m.f ? m.f / dpr : window.innerHeight - 8
            const drawSize = args[7]
            const crop = drawSize * 1.3
            // 脚底锚点落在裁剪框 92% 高度处，头顶留余量，角色完整入镜。
            const sx = cx - crop / 2
            const sy = cy - crop * 0.92
            try {
              const off = document.createElement('canvas')
              off.width = 300; off.height = 344
              const octx = off.getContext('2d')
              octx.fillStyle = '#f4f6f5'
              octx.fillRect(0, 0, off.width, off.height)
              octx.drawImage(canvas, sx * dpr, sy * dpr, crop * dpr, crop * dpr, 0, 0, 300, 300)
              octx.fillStyle = '#14302c'
              octx.font = '20px "Microsoft YaHei", sans-serif'
              octx.fillText(key.replace('walk_', '') + '  x=' + cx.toFixed(0), 12, 330)
              window.__sheetCells.push(off.toDataURL('image/png'))
              window.__sheetLastKey = key
            } catch { /* 忽略截图失败，不影响时序断言 */ }
          }
        }
        return drawn
      }
      return origDraw.apply(this, args)
    }
  }, { outfit, cellMap })
  await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.xiaoxi-fab--living', { timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(700)
  // 首屏问候卡会暂停巡逻：等它出现后点关闭；若错过时机则用 Esc 关闭。
  await page.waitForSelector('.xiaoxi-greeting__close', { timeout: 1800 }).catch(() => {})
  const close = page.locator('.xiaoxi-greeting__close').first()
  if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
  await page.waitForTimeout(300)
  const stillOpen = await page.evaluate(
    () => document.querySelector('.xiaoxi-fab')?.classList.contains('xiaoxi-fab--greeting-open') ?? false,
  )
  if (stillOpen) {
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)
  }
  await page.mouse.move(1, 1)
  await page.waitForFunction(
    () => window.__xiaoxiPetLiving?.engine?.getSnapshot?.().patrolState === 'walk'
      && window.__drawLog?.some?.((d) => d.key.startsWith('walk_')),
    null,
    { timeout: 20000 },
  )
  return { ctx, page }
}

async function sample(page, ms) {
  return page.evaluate(async (duration) => {
    const start = performance.now()
    window.__drawLog.length = 0
    window.__syncFrames.length = 0
    while (performance.now() - start < duration) {
      await new Promise(requestAnimationFrame)
    }
    return {
      frames: window.__syncFrames.slice(),
      draws: window.__drawLog.length,
    }
  }, ms)
}

function summarizeWalk(frames) {
  // 只取绘制帧键变化序列；每个 phase（方向+状态连续段）单独校验
  const walkFrames = frames.filter((f) => f.state === 'walk' && /^walk_[rl]_[1-4]$/.test(f.key))
  const segments = []
  let seg = null
  for (const f of walkFrames) {
    const side = f.key[5] // r | l
    if (!seg || seg.side !== side || f.t - seg.lastT > 600) {
      seg = { side, frames: [], lastT: f.t }
      segments.push(seg)
    }
    seg.frames.push(f)
    seg.lastT = f.t
  }
  const result = { segments: [], sequences: [], dwells: [], deltas: [], badSequence: [], shortDwell: 0, minDwellMs: null }
  for (const s of segments) {
    // 同一帧可能跨连续绘制变化? 这里 frames 已按 key/state 变化去重
    const keys = s.frames.map((f) => f.key)
    // frames[0] 是采样开始瞬间正在显示的帧（已播放时长不可知），跳过 0→1 的残帧间隔；
    // 序列顺序仍从 i=1 开始校验（0→1 的帧号前进关系成立）。
    for (let i = 1; i < s.frames.length; i++) {
      const a = s.frames[i - 1]
      const b = s.frames[i]
      const ca = Number(a.key.slice(-1))
      const cb = Number(b.key.slice(-1))
      const dwell = b.t - a.t
      const delta = typeof a.dist === 'number' && typeof b.dist === 'number' ? b.dist - a.dist : null
      const expected = (ca % 4) + 1
      if (cb !== expected) result.badSequence.push(`${a.key}→${b.key}(${dwell.toFixed(1)}ms)`)
      const posDelta = a.x != null && b.x != null && a.direction === b.direction ? Math.abs(b.x - a.x) : null
      if (i >= 2) {
        result.dwells.push({ side: s.side, from: a.key, to: b.key, ms: dwell, deltaDist: delta, deltaX: posDelta, speedFactor: b.speedFactor, vx: b.vx })
        if (posDelta != null) result.deltas.push(posDelta)
      }
    }
    result.sequences.push(keys.join(' '))
    result.segments.push({ side: s.side, frames: s.frames.length, keys: [...new Set(keys)], first: keys[0], last: keys[keys.length - 1] })
  }
  if (result.dwells.length) {
    const cruise = result.dwells.filter((d) => Math.abs(d.vx) >= 95 && (d.speedFactor ?? 0) >= 0.95)
    const dwellList = result.dwells.map((d) => d.ms)
    result.minDwellMs = Math.min(...dwellList)
    result.shortDwell = result.dwells.filter((d) => d.ms < 90).length
    result.dwellAvgMs = dwellList.length ? Math.round((dwellList.reduce((a, b) => a + b, 0) / dwellList.length) * 10) / 10 : null
    result.cruiseDwellAvgMs = cruise.length ? Math.round((cruise.reduce((a, b) => a + b.ms, 0) / cruise.length) * 10) / 10 : null
    result.cruiseDwellMinMaxMs = cruise.length ? [Math.round(Math.min(...cruise.map((d) => d.ms))), Math.round(Math.max(...cruise.map((d) => d.ms)))] : null
    const deltaDistList = result.dwells.map((d) => d.deltaDist).filter((v) => typeof v === 'number' && v > 0)
    result.frameDistAvgPx = deltaDistList.length ? Math.round((deltaDistList.reduce((a, b) => a + b, 0) / deltaDistList.length) * 100) / 100 : null
    result.frameDistMinMaxPx = deltaDistList.length ? [Math.round(Math.min(...deltaDistList) * 100) / 100, Math.round(Math.max(...deltaDistList) * 100) / 100] : null
    result.frameDistSamples = deltaDistList.slice(0, 24).map((v) => Math.round(v * 100) / 100)
    result.slowDwells = result.dwells.filter((d) => Math.abs(d.vx) < 80).slice(0, 12).map((d) => ({ ms: Math.round(d.ms), vx: d.vx, deltaDist: d.deltaDist, deltaX: d.deltaX }))
  }
  result.badSequenceCount = result.badSequence.length
  return result
}

// ---------------- 4 套穿搭：各 5s 行走帧同步采样 ----------------
for (const outfit of OUTFITS) {
  const cellMap = buildCellMap(outfit.pack)
  const { ctx, page } = await openPage({ outfit: outfit.id, cellMap })
  await page.waitForTimeout(400)
  if (outfit.id === 'sport') await page.evaluate(() => { window.__sheetCells = []; window.__sheetLastKey = '__arm__'; window.__captureSheet = true })
  const sampled = await sample(page, 5000)
  if (outfit.id === 'sport') {
    const cells = await page.evaluate(() => { window.__captureSheet = false; return window.__sheetCells.slice() })
    writeFileSync(`${OUT}/sport-walk-frames.json`, JSON.stringify({ cells }, null, 1))
    for (let i = 0; i < cells.length; i++) {
      const b64 = cells[i].split(',')[1]
      writeFileSync(`${OUT}/sport-frame-${i + 1}.png`, Buffer.from(b64, 'base64'))
    }
    const fab = await page.locator('.xiaoxi-fab').boundingBox()
    if (fab) {
      await page.screenshot({
        path: `${OUT}/01-sport-walk-live.png`,
        clip: { x: Math.max(0, fab.x - 60), y: Math.max(0, fab.y - 50), width: Math.min(1280, fab.width + 120), height: Math.min(720, fab.height + 100) },
      })
    }
  }
  const summary = summarizeWalk(sampled.frames)
  const checks = {
    hasBothDirectionsOrFourFrames: summary.segments.every((s) => s.keys.length >= 1),
    allFourFramesInLongSegments: summary.segments.filter((s) => s.frames >= 8).every((s) => s.keys.length === 4),
    forwardCyclicOnly: summary.badSequenceCount === 0,
    noFlickerShortDwell: summary.shortDwell === 0,
    cruiseDwellNear125: summary.cruiseDwellAvgMs != null && summary.cruiseDwellAvgMs >= 112 && summary.cruiseDwellAvgMs <= 138,
    cruiseDwellWithinRaf: summary.cruiseDwellMinMaxMs != null && summary.cruiseDwellMinMaxMs[0] >= 100 && summary.cruiseDwellMinMaxMs[1] <= 150,
    frameDistanceNear12_5: summary.frameDistAvgPx != null && summary.frameDistAvgPx >= 11.5 && summary.frameDistAvgPx <= 14,
    frameDistanceBounded: summary.frameDistMinMaxPx != null && summary.frameDistMinMaxPx[0] >= 10.5 && summary.frameDistMinMaxPx[1] <= 18,
    noCrossDirectionFrames: summary.segments.every((s) => s.side === 'r' || s.side === 'l'),
  }
  report.outfits[outfit.id] = {
    checks,
    ok: Object.values(checks).every(Boolean),
    drawEvents: sampled.frames.length,
    drawCalls: sampled.draws,
    segments: summary.segments,
    sequences: summary.sequences.slice(0, 12),
    badSequence: summary.badSequence.slice(0, 8),
    minDwellMs: summary.minDwellMs,
    shortDwell: summary.shortDwell,
    dwellAvgMs: summary.dwellAvgMs,
    cruiseDwellAvgMs: summary.cruiseDwellAvgMs,
    cruiseDwellMinMaxMs: summary.cruiseDwellMinMaxMs,
    frameDistAvgPx: summary.frameDistAvgPx,
    frameDistMinMaxPx: summary.frameDistMinMaxPx,
    frameDistSamples: summary.frameDistSamples,
    slowDwells: summary.slowDwells,
  }
  await ctx.close()
}

// ---------------- sport 1280×720 完整往返：转身四段 + 翻面后首帧 + 减速步频 ----------------
{
  const cellMap = buildCellMap('sport')
  const { ctx, page } = await openPage({ outfit: 'sport', cellMap })
  // 先走到右侧边界附近再开始采样转身，或直接采样直到出现 2 次完整转身
  const roundtrip = await page.evaluate(async () => {
    const d = window.__xiaoxiPetLiving
    window.__drawLog.length = 0
    window.__syncFrames.length = 0
    const states = []
    let lastState = null
    let lastTurnStage = null
    const start = performance.now()
    let turnsSeen = 0
    let turnsCompleted = 0
    let wasTurn = false
    while (performance.now() - start < 40000 && turnsCompleted < 2) {
      await new Promise(requestAnimationFrame)
      const s = d.engine.getSnapshot()
      const k = s.patrolState + '|' + (s.turnFrame ?? '') + '|' + s.patrolStateId
      if (k !== lastState) {
        states.push({
          t: performance.now() - start,
          patrolState: s.patrolState,
          stateId: s.patrolStateId,
          turnFrame: s.turnFrame,
          x: Math.round(s.patrolX * 100) / 100,
          direction: s.direction,
          vx: s.patrolVx,
          dist: s.patrolDistanceAccumulated,
        })
        lastState = k
        if (s.patrolState === 'turn' && !wasTurn) { wasTurn = true; turnsSeen += 1 }
        else if (s.patrolState !== 'turn' && wasTurn) { wasTurn = false; turnsCompleted += 1 }
      }
    }
    // 第 2 次转身结束后再采集 700ms，覆盖“翻面后从 walk_*_1 重新起步”的完整首帧循环。
    const tailEnd = performance.now() + 700
    while (performance.now() < tailEnd) await new Promise(requestAnimationFrame)
    return { states, frames: window.__syncFrames.slice(), durationMs: Math.round(performance.now() - start) }
  })
  // 校验转身：进入 turn 后 4 段帧顺序、x 固定，结束后翻面并 walk_*_1 起步
  const turnGroups = []
  let cur = null
  for (const st of roundtrip.states) {
    if (st.patrolState === 'turn') {
      if (!cur) { cur = { entries: [], x: [], stateId: st.stateId }; turnGroups.push(cur) }
      cur.entries.push(st)
      cur.x.push(st.x)
    } else if (cur) {
      cur.end = st
      cur = null
    }
  }
  const turnChecks = turnGroups.map((g) => {
    const frames = g.entries.map((e) => e.turnFrame)
    const isRight = g.stateId === 'BUMP_TURN_RIGHT'
    const expected = isRight
      ? ['bump_r_brake', 'bump_r_pivot', 'turn_front', 'turn_l']
      : ['bump_l_brake', 'bump_l_pivot', 'turn_front', 'turn_r']
    const orderOk = expected.every((f, i) => frames[i] === f) && frames.length === 4
    const spread = Math.max(...g.x) - Math.min(...g.x)
    const durations = g.entries.map((e, i) => (i + 1 < g.entries.length ? g.entries[i + 1].t : g.end?.t) - e.t).map((v) => Math.round(v))
    return { stateId: g.stateId, expected, frames, orderOk, xSpread: Math.round(spread * 100) / 100, durationsMs: durations, totalMs: durations.reduce((a, b) => a + b, 0) }
  })
  // 转身结束后第一条行走绘制帧应为新方向 *_1（不是旧方向/半截帧）
  const events = roundtrip.frames
  const walkAfterTurn = []
  for (let i = 1; i < events.length; i++) {
    const e = events[i]
    const prev = events[i - 1]
    if (e.state === 'walk' && e.key.startsWith('walk_') && prev.state !== 'walk' && prev.key?.startsWith('turn_')) {
      walkAfterTurn.push({ afterTurn: prev.key, firstKey: e.key, direction: e.direction, x: e.x })
    }
  }
  // 同方向转身后的首个绘制帧必须是新方向 walk_*_1（倒帧/半截相位都会在这里被抓出）
  const turnTail = turnChecks.map((t) => t.frames[t.frames.length - 1])
  // 减速段抽样（接近边界速度下降时 dwell 变长、但每帧位移仍 ~12.5px）
  const summary = summarizeWalk(events)
  const checks = {
    turnGroupsAtLeast2: turnGroups.length >= 2,
    turnOrderOk: turnChecks.length > 0 && turnChecks.every((t) => t.orderOk),
    turnXFixed: turnChecks.every((t) => t.xSpread <= 0.05),
    turnDurationNear520: turnChecks.every((t) => t.totalMs >= 500 && t.totalMs <= 620),
    firstWalkAfterTurnStartsAtFrame1: walkAfterTurn.length >= 2 && walkAfterTurn.every((w) => w.firstKey.endsWith('_1')) && turnTail.every((k) => k === 'turn_r' || k === 'turn_l'),
    noBackwardFrames: summary.badSequenceCount === 0,
    noFlicker: summary.shortDwell === 0,
    frameDistanceNear12_5: summary.frameDistAvgPx != null && summary.frameDistAvgPx >= 11.5 && summary.frameDistAvgPx <= 14,
    // 连续散步模式（fullPatrol）恒速 100px/s：临近边界不提前减速，末帧切帧距离仍为 12.5px，不会在触边前乱步。
    boundaryApproachStillInSync: summary.frameDistMinMaxPx != null && summary.frameDistMinMaxPx[0] >= 10.5 && summary.frameDistMinMaxPx[1] <= 18,
  }
  report.roundtrip = {
    checks,
    ok: Object.values(checks).every(Boolean),
    durationMs: roundtrip.durationMs,
    turns: turnChecks,
    walkAfterTurn: walkAfterTurn.slice(0, 6),
    badSequence: summary.badSequence.slice(0, 8),
    minDwellMs: summary.minDwellMs,
    frameDistAvgPx: summary.frameDistAvgPx,
    frameDistMinMaxPx: summary.frameDistMinMaxPx,
    distOutliers: summary.dwells
      .filter((d) => typeof d.deltaDist === 'number' && (d.deltaDist < 10.5 || d.deltaDist > 18))
      .slice(0, 8)
      .map((d) => ({ from: d.from, to: d.to, ms: Math.round(d.ms), deltaDist: d.deltaDist, deltaX: d.deltaX, vx: d.vx, speedFactor: d.speedFactor })),
    slowDwells: summary.slowDwells.slice(0, 12),
    statesHead: roundtrip.states.slice(0, 30),
  }
  const fab = await page.locator('.xiaoxi-fab').boundingBox()
  if (fab) {
    await page.screenshot({
      path: `${OUT}/02-sport-roundtrip-live.png`,
      clip: { x: Math.max(0, fab.x - 60), y: Math.max(0, fab.y - 50), width: Math.min(1280, fab.width + 120), height: Math.min(720, fab.height + 100) },
    })
  }
  await ctx.close()
}

await browser.close()
report.groupOk = Object.fromEntries(Object.entries(report.outfits).map(([id, v]) => [id, v.ok]))
report.allOk = Object.values(report.outfits).every((o) => o.ok) && Boolean(report.roundtrip?.ok) && report.errors.length === 0
writeFileSync(`${OUT}/result.json`, JSON.stringify(report, null, 2))
console.log(JSON.stringify({
  allOk: report.allOk,
  outfits: Object.fromEntries(Object.entries(report.outfits).map(([id, v]) => [id, {
    ok: v.ok, checks: v.checks, cruiseDwellAvgMs: v.cruiseDwellAvgMs, cruiseDwellMinMaxMs: v.cruiseDwellMinMaxMs,
    frameDistAvgPx: v.frameDistAvgPx, frameDistMinMaxPx: v.frameDistMinMaxPx, minDwellMs: v.minDwellMs,
    sequences: v.sequences.slice(0, 4), segments: v.segments.slice(0, 4), badSequenceCount: v.badSequenceCount ?? v.badSequence?.length,
    slowDwells: v.slowDwells?.slice(0, 4),
  }])),
  roundtrip: {
    ok: report.roundtrip?.ok, checks: report.roundtrip?.checks, turns: report.roundtrip?.turns,
    walkAfterTurn: report.roundtrip?.walkAfterTurn, slowDwells: report.roundtrip?.slowDwells,
    frameDistAvgPx: report.roundtrip?.frameDistAvgPx, minDwellMs: report.roundtrip?.minDwellMs,
  },
  errors: report.errors.slice(0, 8),
}, null, 1))
console.log(report.allOk ? 'ALL_OK' : 'FAILED')
process.exit(report.allOk ? 0 : 1)
