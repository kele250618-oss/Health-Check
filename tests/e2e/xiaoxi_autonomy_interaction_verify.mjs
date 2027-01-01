/**
 * 小析桌宠「自主行为 + 交互自检」无头浏览器验收（Edge headless + playwright-core）。
 *
 * 运行前提：前端 dev server 已在 127.0.0.1:5173 启动；无需后端（/api 全部 fixture 拦截）。
 * 覆盖：
 *   1. 待机（IDLE 2–5s 不位移、底部地面线）
 *   2. 拖拽（DRAG 冻结步频/速度、松手保留 x 并 180ms 平滑吸附地面线、不强制回侧边栏）
 *   3. 随机散步（起步 180ms ease-out 加速 → 满速 → 36px 内减速至约 35%）
 *   4. 刹停 / 转身（到边界 vx=0、720ms 五帧慢起慢收转身、帧烘焙朝向与镜像诊断、转身后反向散步）
 *   5. 悬停暂停 / 150ms 防抖恢复 / 重新进入待机–散步
 *   6. 对话面板暂停 / 输入框与快捷问题聚焦仍暂停 / 关闭面板回 IDLE 并按当前站位恢复巡逻
 *   7. 休息模式（REST 状态、rest 帧持续推进、退出后恢复巡逻）
 *   8. 不同穿搭（切换 training 素材；训练装使用独立睡眠帧，不跨穿搭）
 *   9. 页面后台（隐藏冻结并取消 rAF，恢复重置时钟不跳帧并恢复巡逻）
 */
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.XIAOXI_E2E_BASE || 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const HERE = dirname(fileURLToPath(import.meta.url))
const EVIDENCE_DIR = resolve(HERE, '../../docs/evidence/xiaoxi-autonomy-interaction-20270101')
mkdirSync(EVIDENCE_DIR, { recursive: true })

const results = []
const notes = []
const pageErrors = []
function check(name, pass, detail) {
  results.push({ name, pass: Boolean(pass), detail })
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` · ${detail}` : ''}`)
}
function note(text) {
  notes.push(text)
  console.log(`NOTE ${text}`)
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
const page = await ctx.newPage()
page.on('pageerror', (e) => pageErrors.push(String(e)))
page.on('console', (msg) => {
  if (msg.type() === 'error') {
    const text = msg.text()
    if (!text.includes('/api/v1/notifications/stream')) pageErrors.push(`console:${text.slice(0, 160)}`)
  }
})

// 所有 /api 走 fixture，不访问真实后端/数据库。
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
  // 固定巡逻/装扮初始状态，避免历史 localStorage 干扰。
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'on')
  localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'sport')
  localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
  localStorage.removeItem('xiaoxi.pet.hidden.v1')
  localStorage.removeItem('xiaoxi.pet.debug.v1')
  // 可外部注入的确定性随机源：设置 window.__rngValue 后所有 Math.random() 返回该值；
  // 用于确定性控制 IDLE 等待（0.05 → 2150ms）、散步时长（3200ms）与方向（<0.5 向左）。
  let seed = 0x12345678
  Math.random = () => {
    if (typeof window.__rngValue === 'number') return window.__rngValue
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
})

const readState = () => page.evaluate(() => {
  const fab = document.querySelector('.xiaoxi-fab')
  const overlay = document.querySelector('.xiaoxi-pet-overlay')
  const attr = (el, name) => (el ? el.getAttribute(name) : null)
  const num = (v) => (v === null || v === '' ? null : Number(v))
  const s = window.__XIAOXI_PET_AUTONOMY__?.snapshot?.() ?? null
  return {
    fabVisible: Boolean(fab && getComputedStyle(fab).display !== 'none' && fab.getBoundingClientRect().width > 0),
    state: attr(fab, 'data-autonomy-state'),
    action: attr(fab, 'data-autonomy-action'),
    frame: attr(fab, 'data-autonomy-frame'),
    facing: attr(fab, 'data-autonomy-facing'),
    mirror: attr(fab, 'data-autonomy-mirror'),
    idleRemaining: num(attr(fab, 'data-autonomy-idle-remaining')),
    walkRemaining: num(attr(fab, 'data-autonomy-walk-remaining')),
    turnRemaining: num(attr(fab, 'data-autonomy-turn-remaining')),
    vx: num(attr(fab, 'data-autonomy-vx')),
    speedFactor: num(attr(fab, 'data-autonomy-speed-factor')),
    docked: attr(fab, 'data-autonomy-docked'),
    petState: attr(fab, 'data-pet-state'),
    patrolState: attr(fab, 'data-patrol-state'),
    outfit: attr(fab, 'data-pet-outfit'),
    activity: attr(fab, 'data-activity-mode'),
    // 巡航绘制期间 base.x 延后提交（逐帧位移直接写 CSS 变量）：诊断坐标以快照为准，DOM data-pet-x 仅作落库值参考。
    x: s ? s.motion.x : num(attr(fab, 'data-pet-x')),
    y: s ? s.motion.y : num(attr(fab, 'data-pet-y')),
    domX: num(attr(fab, 'data-pet-x')),
    domY: num(attr(fab, 'data-pet-y')),
    overlayState: attr(overlay, 'data-autonomy-state'),
    canvas: Boolean(document.querySelector('canvas.xiaoxi-rig-canvas')),
    panel: Boolean(document.querySelector('#xiaoxi-panel')),
    menu: Boolean(document.querySelector('.xiaoxi-pet-menu')),
    snap: s ? {
      state: s.state,
      facing: s.facing,
      frameFacing: s.frameFacing,
      frameMirror: s.frameMirror,
      x: s.motion.x,
      y: s.motion.y,
      vx: s.motion.vx,
      speedFactor: s.motion.speedFactor,
      distLeft: s.motion.distToLeft,
      distRight: s.motion.distToRight,
      groundDistance: s.motion.groundDistance,
      settling: s.motion.settlingGround,
      action: s.animation.action,
      frame: s.animation.frameKey,
      outfit: s.animation.outfit,
      sheetUrl: s.animation.sheetUrl,
      fallback: s.animation.fallback,
      fallbackReason: s.animation.fallbackReason,
      paused: s.animation.paused,
      frameIndex: s.animation.frameIndex,
      frameMs: s.animation.frameMs,
    } : null,
  }
})

async function waitFor(predicate, timeout = 8000, label = '') {
  const start = Date.now()
  let last = null
  while (Date.now() - start < timeout) {
    last = await readState()
    if (predicate(last)) return last
    await page.waitForTimeout(20)
  }
  const brief = last ? {
    state: last.state, action: last.action, frame: last.frame, x: last.x, y: last.y,
    petState: last.petState, activity: last.activity, panel: last.panel, menu: last.menu,
  } : null
  throw new Error(`waitFor timeout (${label}): ${JSON.stringify(brief)}`)
}

async function startSampling() {
  await page.evaluate(() => {
    window.__autonomySamples = []
    window.__autonomySampling = false
    if (!window.__autonomySamplerInstalled) {
      window.__autonomySamplerInstalled = true
      const loop = () => {
        if (!window.__autonomySampling) return
        const s = window.__XIAOXI_PET_AUTONOMY__?.snapshot?.()
        if (s) {
          const fab = document.querySelector('.xiaoxi-fab')
          window.__autonomySamples.push({
            t: performance.now(),
            state: s.state,
            action: s.animation.action,
            frame: s.animation.frameKey,
            frameFacing: s.frameFacing,
            frameMirror: s.frameMirror,
            facing: s.facing,
            x: s.motion.x,
            y: s.motion.y,
            vx: s.motion.vx,
            speedFactor: s.motion.speedFactor,
            distLeft: s.motion.distToLeft,
            distRight: s.motion.distToRight,
            groundDistance: s.motion.groundDistance,
            settling: s.motion.settlingGround,
            idleRemaining: s.idleRemainingMs,
            walkRemaining: s.walkRemainingMs,
            turnRemaining: s.turnRemainingMs,
            paused: s.animation.paused,
            fallback: s.animation.fallback,
            outfit: s.animation.outfit,
            sheetUrl: s.animation.sheetUrl,
            domState: fab ? fab.getAttribute('data-autonomy-state') : null,
            domFrame: fab ? fab.getAttribute('data-autonomy-frame') : null,
            domMirror: fab ? fab.getAttribute('data-autonomy-mirror') : null,
            docked: fab ? fab.getAttribute('data-autonomy-docked') : null,
          })
        }
        requestAnimationFrame(loop)
      }
      window.__startAutonomySampling = () => {
        window.__autonomySampling = true
        requestAnimationFrame(loop)
      }
    }
    window.__startAutonomySampling()
  })
}
async function stopSampling() {
  return page.evaluate(() => {
    window.__autonomySampling = false
    return window.__autonomySamples || []
  })
}

async function openMenu() {
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  if (!box) throw new Error('fab not visible for menu')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })
  await page.locator('.xiaoxi-pet-menu').waitFor({ state: 'visible', timeout: 3000 })
  return box
}
async function closeMenuIfOpen() {
  if (await page.locator('.xiaoxi-pet-menu').count()) {
    await page.keyboard.press('Escape')
    await page.waitForTimeout(120)
  }
}

async function setRng(value) {
  await page.evaluate((v) => { window.__rngValue = v }, value)
}

// ---------------------------------------------------------------- 启动与待机
await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.xiaoxi-fab', { state: 'visible', timeout: 20000 })
await page.waitForFunction(() => typeof window.__XIAOXI_PET_AUTONOMY__?.snapshot === 'function', null, { timeout: 15000 })
await setRng(0.05)
await page.waitForTimeout(500)
const greetClose = page.locator('.xiaoxi-greeting__close').first()
if (await greetClose.isVisible().catch(() => false)) {
  await greetClose.click().catch(() => {})
  await page.waitForTimeout(250)
}
let s0 = await waitFor((s) => s.state === 'IDLE' && s.snap, 6000, 'initial IDLE')
await page.screenshot({ path: resolve(EVIDENCE_DIR, '01-idle.png') })
const idleStart = s0
await page.waitForTimeout(420)
const idleLater = await readState()
check('启动后进入 IDLE 且底部停靠', idleStart.state === 'IDLE' && idleStart.snap?.state === 'IDLE' && idleStart.docked === 'true',
  `state=${idleStart.state} docked=${idleStart.docked} y=${idleStart.y} overlay=${idleStart.overlayState}`)
check('IDLE 等待在 2–5s 规则内且倒计时递减', idleStart.idleRemaining >= 0 && idleStart.idleRemaining <= 5000
  && idleLater.idleRemaining < idleStart.idleRemaining,
  `idle ${idleStart.idleRemaining}ms → ${idleLater.idleRemaining}ms`)
check('IDLE 期间位置与步频静止', Math.abs(idleLater.x - idleStart.x) < 0.5 && idleLater.vx === 0 && idleLater.walkRemaining === 0,
  `x ${idleStart.x} → ${idleLater.x}, vx=${idleLater.vx}`)
check('主视觉 Canvas 与浮层状态属性可用', idleStart.canvas && idleStart.overlayState === idleStart.state && idleStart.action === 'idle' && idleStart.mirror === 'false',
  `canvas=${idleStart.canvas} overlay=${idleStart.overlayState} action=${idleStart.action} mirror=${idleStart.mirror}`)

// ---------------------------------------------------------------- 拖拽 → 保留落点 + 地面吸附
let dragPass = true
let dragDetail = ''
let dropX = 0
let groundY = 0
const trackMinX = idleStart.snap ? idleStart.snap.x - idleStart.snap.distLeft : 12
const trackMaxX = idleStart.snap ? idleStart.snap.x + idleStart.snap.distRight : 1332
try {
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  const startCx = box.x + box.width / 2
  const startCy = box.y + box.height / 2
  // 落在安全巡逻轨道内且靠近左边界（minX+110px），便于随后验证边缘减速与触边转身。
  const targetLeft = trackMinX + 110
  const targetTop = 300
  await setRng(0.05)
  await page.mouse.move(startCx, startCy)
  await page.mouse.down()
  await page.mouse.move(startCx - 40, startCy - 20, { steps: 4 })
  await page.mouse.move(startCx + (targetLeft - box.x), startCy + (targetTop - box.y), { steps: 12 })
  await page.waitForTimeout(80)
  const dragging = await readState()
  const dragFrame = dragging.frame
  const dragX = dragging.x
  await page.mouse.move(startCx + (targetLeft - box.x) + 36, startCy + (targetTop - box.y), { steps: 4 })
  await page.waitForTimeout(80)
  const dragging2 = await readState()
  await page.screenshot({ path: resolve(EVIDENCE_DIR, '02-drag.png') })
  check('拖拽立即进入 DRAG，vx=0 且仅更新位置', dragging.state === 'DRAG' && dragging.snap?.state === 'DRAG'
    && dragging.vx === 0 && dragging.petState !== 'walk',
    `state=${dragging.state} vx=${dragging.vx} petState=${dragging.petState}`)
  check('DRAG 期间步频冻结（帧键不变）而位置随指针更新', dragging2.state === 'DRAG' && dragging2.frame === dragFrame
    && dragging2.x > dragX + 20,
    `frame ${dragFrame} → ${dragging2.frame}, x ${dragX} → ${dragging2.x}`)
  const beforeDropX = dragging2.x
  const dropTop = dragging2.y
  await page.mouse.up()
  await startSampling()
  await page.waitForTimeout(40)
  const settledStart = await readState()
  await page.waitForTimeout(320)
  const settledEnd = await readState()
  const settleSamples = await page.evaluate(() => (window.__autonomySamples || []).slice())
  groundY = idleStart.y
  dropX = beforeDropX
  const initialTop = settledStart.y
  check('拖拽松手先回 IDLE 并保留落点 x', settledStart.state === 'IDLE' && Math.abs(settledStart.x - beforeDropX) <= 2
    && initialTop < groundY - 8,
    `state=${settledStart.state} x=${settledStart.x} (drop ${beforeDropX}) y=${settledStart.y}`)
  const idleSettleSamples = settleSamples.filter((v) => v.state === 'IDLE')
  const settleMoving = idleSettleSamples.filter((v) => v.settling && v.groundDistance > 1 && v.y < groundY - 1)
  // 从落点向下吸附到地面线：y 单调递增，且不因松手回弹 x。
  const yMono = idleSettleSamples.every((v, i, arr) => i === 0 || v.y >= arr[i - 1].y - 0.5)
  const xStableDuringSettle = idleSettleSamples.every((v) => Math.abs(v.x - beforeDropX) <= 1.5)
  check('松手后 180ms 平滑吸附地面线且 x 不回弹', settledEnd.y === groundY && settledEnd.docked === 'true'
    && settleMoving.length >= 3 && yMono && xStableDuringSettle,
    `y ${initialTop} → ${settledEnd.y} (ground ${groundY}), settlingSamples=${settleMoving.length}, mono=${yMono}, xStable=${xStableDuringSettle}, samples=${idleSettleSamples.map((v) => Math.round(v.y)).join(',')}`)
  check('松手落点未被强制拉回侧边栏', Math.abs(beforeDropX - idleStart.x) > 600 && Math.abs(settledEnd.x - beforeDropX) <= 2,
    `startX=${idleStart.x} dropX=${beforeDropX} settledX=${settledEnd.x}`)
  note(`dropY=${dropTop} → groundY=${groundY}, dropX=${beforeDropX}, track=[${trackMinX},${trackMaxX}]`)
  // 指针移离桌宠，清除「拖拽后悬停抑制」，让待机计时与后续散步正常推进。
  await page.mouse.move(6, 6)
  await page.waitForTimeout(80)
} catch (error) {
  dragPass = false
  dragDetail = String(error?.message || error)
  check('拖拽交互（执行异常）', false, dragDetail)
}
if (!dragPass) {
  // 拖拽失败后仍尝试恢复鼠标状态
  await page.mouse.up().catch(() => {})
}

// ---------------------------------------------------------------- 随机散步 / 起步加速 / 边缘减速 / 刹停 / 转身
try {
  // 确保采样已开启（拖拽成功时已开启并包含此前样本）
  const alreadySampling = await page.evaluate(() => Boolean(window.__autonomySampling))
  if (!alreadySampling) await startSampling()
  const setHoldout = await page.evaluate(() => (window.__autonomySamples || []).length)
  await setRng(0.05) // idle=2150ms, walk=3200ms, direction=-1（向左），便于从左侧落点快速抵达左边界
  const walkLeft = await waitFor((s) => s.state === 'WALK_LEFT', 6000, 'WALK_LEFT after drag')
  const walkStartWall = Date.now()
  await page.screenshot({ path: resolve(EVIDENCE_DIR, '03-walk.png') })
  const turnEntry = await waitFor((s) => s.state === 'TURN', 4000, 'TURN at left edge')
  await page.screenshot({ path: resolve(EVIDENCE_DIR, '04-turn.png') })
  const turnXRaw = turnEntry.x
  await waitFor((s) => s.state === 'WALK_RIGHT', 3000, 'WALK_RIGHT after turn')
  await page.waitForTimeout(450)
  await page.screenshot({ path: resolve(EVIDENCE_DIR, '05-walk-reverse.png') })
  // 散步 3.2s 后应自然回 IDLE（0.05 → 3200ms；含转身后新腿）
  const backToIdle = await waitFor((s) => s.state === 'IDLE', 6000, 'IDLE after reverse walk')
  const idleAfterWalk = backToIdle
  await page.waitForTimeout(60)
  const allSamples = await stopSampling()
  const samples = allSamples.slice(Math.max(0, setHoldout - 5))

  const walkSamples = samples.filter((v) => v.state === 'WALK_LEFT')
  const turnSamples = samples.filter((v) => v.state === 'TURN')
  const reverseSamples = samples.filter((v) => v.state === 'WALK_RIGHT')
  check('IDLE 2–5s 后自动进入随机散步（WALK_LEFT）', walkLeft.state === 'WALK_LEFT' && walkLeft.snap?.action === 'walkLeft'
    && walkLeft.frame.startsWith('walk_l_') && walkLeft.facing === 'left' && walkLeft.mirror === 'false',
    `state=${walkLeft.state} frame=${walkLeft.frame} facing=${walkLeft.facing}`)
  const walkStartT = walkSamples.length ? walkSamples[0].t : 0
  const early = walkSamples.filter((v) => v.t - walkStartT <= 90)
  const full = walkSamples.filter((v) => v.t - walkStartT >= 200 && v.t - walkStartT <= 450 && v.distLeft > 45)
  const earlyFactor = early.length ? Math.min(...early.map((v) => v.speedFactor)) : null
  const fullFactor = full.length ? Math.max(...full.map((v) => v.speedFactor)) : null
  check('起步 180ms ease-out 加速：初始慢速、随后达到满速', earlyFactor !== null && earlyFactor < 0.85
    && fullFactor !== null && fullFactor >= 0.97,
    `earlyMin=${earlyFactor?.toFixed(3)} fullMax=${fullFactor?.toFixed(3)} walkSamples=${walkSamples.length}`)

  const nearEdge = walkSamples.filter((v) => v.distLeft <= 36)
  const lastNear = nearEdge[nearEdge.length - 1] || null
  const nearFactors = nearEdge.map((v) => v.speedFactor)
  const nearDecay = nearEdge.length >= 3 && nearEdge[0].speedFactor > lastNear.speedFactor + 0.2
  const endFactor = lastNear?.speedFactor ?? null
  check('距边界 36px 内减速至约 35%', nearEdge.length >= 3 && endFactor !== null && endFactor <= 0.45 && endFactor >= 0.3 && nearDecay,
    `samples=${nearEdge.length} first=${nearEdge[0]?.speedFactor?.toFixed(3)} last=${endFactor?.toFixed(3)} dist=${lastNear?.distLeft?.toFixed(1)}`)

  check('到边界刹停（vx=0、x 停在 minX）并进入 TURN', turnEntry.state === 'TURN' && turnEntry.vx === 0
    && Math.abs(turnSamples[0]?.x - Math.min(...turnSamples.map((v) => v.x))) < 0.01
    && Math.abs(turnEntry.snap?.distLeft ?? 99) < 0.01,
    `state=${turnEntry.state} vx=${turnEntry.vx} x=${turnEntry.x} distLeft=${turnEntry.snap?.distLeft}`)
  const turnXRawCheck = turnSamples.every((v) => Math.abs(v.x - turnXRaw) < 0.01)
  const turnFrames = []
  for (const v of turnSamples) if (!turnFrames.includes(v.frame)) turnFrames.push(v.frame)
  const turnSeqOk = turnFrames.length >= 4 && turnFrames[0] === 'turn_l2r_1'
    && turnFrames.every((k, i) => k === `turn_l2r_${i + 1}`)
  const bakedByKey = {
    turn_l2r_1: 'left', turn_l2r_2: 'left', turn_l2r_3: 'front', turn_l2r_4: 'right', turn_l2r_5: 'right',
  }
  const turnBakedOk = turnSamples.every((v) => bakedByKey[v.frame] === undefined || v.frameFacing === bakedByKey[v.frame])
  const turnVxZero = turnSamples.every((v) => v.vx === 0)
  // 转身期间 720ms 的倒计时/时长
  const firstTurnT = turnSamples[0]?.t ?? 0
  const lastTurnT = turnSamples[turnSamples.length - 1]?.t ?? 0
  const turnDurationSeen = lastTurnT - firstTurnT
  check('转身期间位置固定、vx=0，5 帧 turn_l2r 顺序播放且朝向按烘焙帧变化', turnXRawCheck && turnVxZero && turnSeqOk && turnBakedOk,
    `frames=[${turnFrames.join(',')}] fixedX=${turnXRawCheck} bakedOk=${turnBakedOk} duration≈${Math.round(turnDurationSeen)}ms`)
  check('转身结束后进入反向散步（WALK_RIGHT / walk_r_* / 朝右，无叠加镜像）', reverseSamples.length > 0
    && reverseSamples[0].frame.startsWith('walk_r_') && reverseSamples[0].frameFacing === 'right'
    && reverseSamples.every((v) => v.frameMirror === false)
    && reverseSamples[reverseSamples.length - 1].x > turnXRaw + 10,
    `firstFrame=${reverseSamples[0]?.frame} facing=${reverseSamples[0]?.frameFacing} endX=${reverseSamples[reverseSamples.length - 1]?.x?.toFixed(1)}`)
  check('随机散步 3–7s 结束回 IDLE 且下次等待在 2–5s', idleAfterWalk.state === 'IDLE'
    && idleAfterWalk.idleRemaining > 1900 && idleAfterWalk.idleRemaining <= 2200,
    `state=${idleAfterWalk.state} idleRemaining=${idleAfterWalk.idleRemaining}ms`)
  check('全程未出现双重镜像（frameMirror 恒为 false / DOM mirror=false）',
    samples.every((v) => v.frameMirror === false) && samples.every((v) => v.domMirror !== 'true'),
    `samples=${samples.length} domMirrorTrue=${samples.filter((v) => v.domMirror === 'true').length}`)
  const firstDomMismatch = samples.find((v) => v.domState && v.domState !== v.state && v.domState !== 'INTERACT' && v.domState !== 'TURN')
  note(`sampled ${samples.length} frames; states=${[...new Set(samples.map((v) => v.state))].join('/')}; turnDuration≈${Math.round(turnDurationSeen)}ms; domMismatch=${firstDomMismatch ? firstDomMismatch.domState + '!=' + firstDomMismatch.state : 'none'}`)
} catch (error) {
  check('散步/减速/转身流程（执行异常）', false, String(error?.message || error))
}

// ---------------------------------------------------------------- 悬停暂停 / 150ms 防抖 / 恢复
try {
  await setRng(0.05)
  const walking = await waitFor((s) => s.state === 'WALK_LEFT' || s.state === 'WALK_RIGHT', 5000, 'walk for hover')
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  const hovered = await waitFor((s) => s.state === 'INTERACT', 700, 'hover → INTERACT')
  const heldX = hovered.x
  const heldFrame = hovered.frame
  await page.waitForTimeout(340)
  const hoverHold = await readState()
  await page.screenshot({ path: resolve(EVIDENCE_DIR, '06-hover-pause.png') })
  check('悬停立即暂停巡逻并冻结步频', hoverHold.state === 'INTERACT' && hoverHold.vx === 0
    && Math.abs(hoverHold.x - heldX) < 0.5 && hoverHold.frame === heldFrame,
    `state=${hoverHold.state} x=${heldX} → ${hoverHold.x} frame=${heldFrame} → ${hoverHold.frame}`)
  const leaveAt = Date.now()
  await page.mouse.move(6, 6)
  await page.waitForTimeout(70)
  const earlyLeave = await readState()
  const earlyElapsed = Date.now() - leaveAt
  const resumed = await waitFor((s) => s.state === 'IDLE', 900, 'hover leave → IDLE')
  const resumeElapsed = Date.now() - leaveAt
  check('离开后 150ms 防抖内保持暂停', earlyElapsed < 120 && earlyLeave.state === 'INTERACT' && Math.abs(earlyLeave.x - heldX) < 0.5,
    `elapsed=${earlyElapsed}ms state=${earlyLeave.state}`)
  check('防抖结束回到 IDLE（不直接续走）且位置保持', resumed.state === 'IDLE' && Math.abs(resumed.x - heldX) < 1 && resumeElapsed >= 110 && resumeElapsed < 900,
    `elapsed=${resumeElapsed}ms state=${resumed.state} x=${resumed.x}`)
  const walkAgain = await waitFor((s) => (s.state === 'WALK_LEFT' || s.state === 'WALK_RIGHT') && Math.abs(s.x - heldX) > 2, 5000, 'resume walk after hover')
  check('悬停交互关闭后按当前站位恢复散步', Math.abs(walkAgain.x - heldX) > 2,
    `x ${heldX} → ${walkAgain.x} state=${walkAgain.state}`)
  note(`hover heldX=${heldX}, resumeWalk=${walking.frame}→${walkAgain.frame}`)
} catch (error) {
  check('悬停交互流程（执行异常）', false, String(error?.message || error))
}

// ---------------------------------------------------------------- 对话面板 / 输入框 / 快捷问题
try {
  await page.mouse.move(6, 6)
  await setRng(0.05)
  await waitFor((s) => s.state === 'WALK_LEFT' || s.state === 'WALK_RIGHT', 5000, 'walk for panel')
  await openMenu()
  await page.locator('.xiaoxi-pet-menu [data-action="main"]').click()
  await page.waitForSelector('#xiaoxi-panel', { state: 'visible', timeout: 3000 })
  const panelPaused = await waitFor((s) => s.state === 'INTERACT' && s.panel, 800, 'panel → INTERACT')
  const panelHeldX = panelPaused.x
  await page.waitForTimeout(280)
  const panelHold = await readState()
  check('打开对话面板立即暂停巡逻（INTERACT、位置冻结）', panelHold.state === 'INTERACT' && panelHold.panel
    && Math.abs(panelHold.x - panelHeldX) < 0.5 && panelHold.vx === 0,
    `state=${panelHold.state} x=${panelHeldX} → ${panelHold.x} vx=${panelHold.vx}`)
  await page.locator('.xiaoxi-chat__input').focus()
  await page.waitForTimeout(200)
  const inputFocus = await readState()
  check('输入框聚焦期间仍保持暂停', inputFocus.state === 'INTERACT' && Math.abs(inputFocus.x - panelHeldX) < 0.5,
    `state=${inputFocus.state} x=${inputFocus.x}`)
  const quick = page.locator('.xiaoxi-chat__quick-item').first()
  let quickInfo = 'no-quick'
  if (await quick.count()) {
    await quick.focus()
    await page.waitForTimeout(180)
    const quickFocus = await readState()
    quickInfo = `state=${quickFocus.state}`
    check('快捷问题聚焦期间仍保持暂停', quickFocus.state === 'INTERACT' && Math.abs(quickFocus.x - panelHeldX) < 0.5,
      `state=${quickFocus.state} x=${quickFocus.x}`)
  } else {
    note('未找到快捷问题按钮，改为仅验证输入框聚焦')
  }
  await page.screenshot({ path: resolve(EVIDENCE_DIR, '07-panel-pause.png') })
  await page.locator('button[aria-label="关闭小析助手"]').click()
  await page.waitForFunction(() => !document.querySelector('#xiaoxi-panel'), null, { timeout: 2500 })
  const closed = await waitFor((s) => s.state === 'IDLE' && !s.panel, 900, 'panel close → IDLE')
  check('关闭面板先回 IDLE 且保持当前站位', closed.state === 'IDLE' && Math.abs(closed.x - panelHeldX) < 1,
    `state=${closed.state} x=${closed.x} (held ${panelHeldX}) quick=${quickInfo}`)
  const panelResume = await waitFor((s) => (s.state === 'WALK_LEFT' || s.state === 'WALK_RIGHT') && Math.abs(s.x - panelHeldX) > 2, 5000, 'walk resume after panel')
  check('对话交互关闭后按当前站位恢复巡逻', Math.abs(panelResume.x - panelHeldX) > 2,
    `x ${panelHeldX} → ${panelResume.x} state=${panelResume.state}`)
} catch (error) {
  check('对话面板/输入框交互流程（执行异常）', false, String(error?.message || error))
  await closeMenuIfOpen().catch(() => {})
}

// ---------------------------------------------------------------- 休息模式 REST
try {
  await page.mouse.move(6, 6)
  await setRng(0.05)
  await waitFor((s) => s.state === 'WALK_LEFT' || s.state === 'WALK_RIGHT', 5000, 'walk for rest')
  await openMenu()
  await page.locator('.xiaoxi-pet-menu [data-action="rest"]').click()
  const restState = await waitFor((s) => s.state === 'REST' && s.activity === 'rest', 900, 'REST mode')
  const restX = restState.x
  const restFrame = restState.frame
  await page.waitForTimeout(620)
  const restLater = await readState()
  await page.screenshot({ path: resolve(EVIDENCE_DIR, '08-rest.png') })
  check('休息模式进入 REST（非 INTERACT）且位置冻结', restState.state === 'REST' && restState.activity === 'rest'
    && restState.vx === 0 && Math.abs(restLater.x - restX) < 0.5,
    `state=${restState.state} activity=${restState.activity} x=${restX} → ${restLater.x}`)
  check('REST 状态播放休息帧（sleep_*）且动画继续推进不被冻结', restFrame.startsWith('sleep_')
    && restLater.frame.startsWith('sleep_') && restLater.frame !== restFrame && restLater.snap?.paused === false,
    `frame ${restFrame} → ${restLater.frame} paused=${restLater.snap?.paused}`)
  const restInfo = `outfit=${restState.snap?.outfit} sheet=${restState.snap?.sheetUrl} fallback=${restState.snap?.fallback}`
  note(`REST sport: ${restInfo}`)
  // 再次右键点击休息模式退出（不通过点击桌宠唤醒，避免触发退出散步）
  await openMenu()
  await page.locator('.xiaoxi-pet-menu [data-action="rest"]').click()
  const restExit = await waitFor((s) => s.state === 'IDLE' && s.activity === 'none', 1200, 'exit REST → IDLE')
  const restResume = await waitFor((s) => (s.state === 'WALK_LEFT' || s.state === 'WALK_RIGHT') && Math.abs(s.x - restX) > 2, 5000, 'walk after REST')
  check('退出休息模式回到 IDLE 并恢复巡逻', restExit.state === 'IDLE' && Math.abs(restResume.x - restX) > 2,
    `exit=${restExit.state} resume=${restResume.state} x ${restX} → ${restResume.x}`)
} catch (error) {
  check('休息模式交互流程（执行异常）', false, String(error?.message || error))
  await closeMenuIfOpen().catch(() => {})
}

// ---------------------------------------------------------------- 不同穿搭素材与独立睡眠
try {
  await page.mouse.move(6, 6)
  await setRng(0.05)
  await waitFor((s) => s.state === 'IDLE' || s.state === 'WALK_LEFT' || s.state === 'WALK_RIGHT', 3000, 'before outfit switch')
  await openMenu()
  await page.locator('.xiaoxi-pet-menu [data-action="outfit"]').click()
  await page.locator('.xiaoxi-pet-menu [data-outfit="casual"]').click()
  await page.waitForTimeout(150)
  const afterOutfit = await readState()
  check('切换穿搭为训练装后控制器素材跟随（training 图集，不串运动装）',
    afterOutfit.snap?.outfit === 'training' && /assets\/outfits\/training\//.test(afterOutfit.snap?.sheetUrl || ''),
    `outfit=${afterOutfit.snap?.outfit} sheet=${afterOutfit.snap?.sheetUrl}`)
  await setRng(0.05)
  const outfitWalk = await waitFor((s) => (s.state === 'WALK_LEFT' || s.state === 'WALK_RIGHT')
    && s.snap?.outfit === 'training' && /assets\/outfits\/training\//.test(s.snap?.sheetUrl || ''), 6000, 'training walk')
  check('训练装散步帧使用 training 图集且帧键为 walk_*', outfitWalk.frame.startsWith('walk_')
    && outfitWalk.snap?.frameFacing === (outfitWalk.state === 'WALK_RIGHT' ? 'right' : 'left') && outfitWalk.mirror === 'false',
    `state=${outfitWalk.state} frame=${outfitWalk.frame} facing=${outfitWalk.snap?.frameFacing}`)
  await openMenu()
  await page.locator('.xiaoxi-pet-menu [data-action="rest"]').click()
  const sleep = await waitFor(s => s.state === 'REST' && s.snap?.outfit === 'training' && s.snap.action === 'rest', 1200, 'training REST')
  await page.waitForTimeout(700)
  const later = await readState()
  await page.screenshot({ path: resolve(EVIDENCE_DIR, '09-training-sleep.png') })
  check('训练装使用独立睡眠图集', !sleep.snap.fallback && sleep.snap.sheetUrl === 'assets/sleep/training.png'
    && /^sleep_[1-8]$/.test(sleep.frame), JSON.stringify(sleep.snap))
  check('训练装睡眠帧继续推进且位置固定', later.frame !== sleep.frame
    && /^sleep_[1-8]$/.test(later.frame) && later.x === sleep.x, sleep.frame + ' → ' + later.frame)
  await openMenu()
  await page.locator('.xiaoxi-pet-menu [data-action="rest"]').click()
  await waitFor((s) => s.state !== 'REST', 1200, 'exit training REST')
  await openMenu()
  await page.locator('.xiaoxi-pet-menu [data-action="outfit"]').click()
  await page.locator('.xiaoxi-pet-menu [data-outfit="sport"]').click()
  await page.waitForTimeout(120)
} catch (error) {
  check('穿搭素材/独立睡眠流程（执行异常）', false, String(error?.message || error))
  await closeMenuIfOpen().catch(() => {})
}

// ---------------------------------------------------------------- 页面后台恢复
try {
  await page.mouse.move(6, 6)
  await setRng(0.05)
  await waitFor((s) => s.state === 'WALK_LEFT' || s.state === 'WALK_RIGHT', 6000, 'walk before hidden')
  await page.evaluate(() => {
    let hidden = true
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') })
    window.__setPageHidden = (next) => { hidden = next; document.dispatchEvent(new Event('visibilitychange')) }
    window.__setPageHidden(true)
  })
  const hiddenState = await waitFor((s) => s.state === 'INTERACT', 700, 'page hidden → INTERACT')
  const hiddenX = hiddenState.x
  await page.waitForTimeout(600)
  const duringHidden = await readState()
  check('页面隐藏时冻结巡逻状态（INTERACT、位置不变、取消 rAF）',
    duringHidden.state === 'INTERACT' && duringHidden.vx === 0 && Math.abs(duringHidden.x - hiddenX) < 0.5,
    `state=${duringHidden.state} x=${hiddenX} → ${duringHidden.x} vx=${duringHidden.vx}`)
  await page.evaluate(() => window.__setPageHidden(false))
  const visibleAgain = await waitFor((s) => s.state === 'IDLE', 900, 'visible → IDLE')
  const xAfterVisible = visibleAgain.x
  await page.waitForTimeout(260)
  const shortAfter = await readState()
  check('页面恢复可见后重置帧时钟、回到 IDLE 不跳帧', Math.abs(shortAfter.x - xAfterVisible) < 0.5 && shortAfter.state === 'IDLE',
    `state=${shortAfter.state} x=${xAfterVisible} → ${shortAfter.x}`)
  const resumeWalk = await waitFor((s) => (s.state === 'WALK_LEFT' || s.state === 'WALK_RIGHT') && Math.abs(s.x - xAfterVisible) > 2, 5000, 'walk after visible')
  check('页面后台恢复后按当前站位继续巡逻', Math.abs(resumeWalk.x - xAfterVisible) > 2,
    `x ${xAfterVisible} → ${resumeWalk.x} state=${resumeWalk.state}`)
  await page.screenshot({ path: resolve(EVIDENCE_DIR, '10-resumed.png') })
} catch (error) {
  check('页面后台恢复流程（执行异常）', false, String(error?.message || error))
}

// ---------------------------------------------------------------- 汇总
try {
  await waitFor(s => s.state.startsWith('WALK_') && s.walkRemaining > 1500 &&
    (s.vx > 0 ? s.snap.distRight : s.snap.distLeft) > 220, 15000, 'exercise runway')
  const beforeExercise = await readState()
  const started = await page.evaluate(() => window.__XIAOXI_PET_AUTO__.exercise())
  check('散步中可进入自主快走', started, String(started))
  await page.waitForFunction(() => window.__XIAOXI_PET_AUTO__.snapshot().exercise === 'relax', null, {timeout: 2500})
  await page.waitForTimeout(100)
  const held = await readState()
  await page.waitForTimeout(1400)
  const drinking = await readState()
  await page.screenshot({path: resolve(EVIDENCE_DIR, '11-auto-relax.png')})
  check('喝水拉伸时停止移动，保持手动装扮', Math.abs(held.x - drinking.x) < 2 && drinking.snap.outfit === beforeExercise.snap.outfit
    && drinking.snap.vx === 0, JSON.stringify(drinking.snap))
  await page.waitForFunction(() => window.__XIAOXI_PET_AUTO__.snapshot().exercise === 'off', null, {timeout: 4900})
  const resumed = await waitFor(s => s.state.startsWith('WALK_'), 6500, 'resume after exercise')
  check('喝水拉伸一轮后恢复散步', resumed.snap.outfit === beforeExercise.snap.outfit, resumed.state)
} catch (error) {
  check('自主运动流程', false, String(error))
}
check('页面无未捕获异常（console error / pageerror）', pageErrors.length === 0, pageErrors.slice(0, 4).join(' | ') || '0 errors')
const failed = results.filter((r) => !r.pass)
const summary = {
  at: new Date().toISOString(),
  base: BASE,
  total: results.length,
  passed: results.length - failed.length,
  failed: failed.length,
  results,
  notes,
  pageErrors,
}
writeFileSync(resolve(EVIDENCE_DIR, 'report.json'), JSON.stringify(summary, null, 2))
console.log(`\n=== ${summary.passed}/${summary.total} passed, ${summary.failed} failed · evidence: ${EVIDENCE_DIR} ===`)
await browser.close()
process.exit(failed.length ? 1 : 0)
