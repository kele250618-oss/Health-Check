import {
  PET_ANIMATION_STATES,
  type PetAnimationStateConfig,
  type PetAnimationStateId,
} from '@/pet/animationConfig'
import { PetActionFsm, type PetFsmEvent } from '@/pet/fsm'
import { clamp01, computeBlanketScene, computePoseMotion, easeInOutQuad, easeOutCubic, lerp, resolvePoseFrame } from '@/pet/renderMath'
import { createPetPhysicsBody, stepPetPhysics, type PetPhysicsBody, type PetPhysicsBounds } from '@/pet/physics'
import { PET_VISUAL_SIZE, PetRenderer, type BlanketRenderState, type PetRendererFrame } from '@/pet/renderer'
import type { PetStatePayload, PetStateView } from '@/pet/petStateSync'

/**
 * 小析桌宠拟真交互引擎：Canvas 主循环 + 纯 TS FSM + 物理 + 场景（被子/牵引/跌落恢复）。
 *
 * - 唯一 rAF 循环：update(dt≤50ms) → render(canvas)；不切换 <img>.src、不写 Vue ref、不触发 DOM Layout；
 * - 环境锚点由既有透明命中层（FAB）提供：巡逻/待机时引擎跟随锚点；被子睡觉/跌落期间引擎接管局部坐标；
 * - 关键节点才回调 onEvent（stateChange/sleepComplete/wakeComplete/dragEnd/fallRecovered/reset），供低频持久化；
 * - onMounted 启动、onUnmounted dispose：取消 rAF、移除 resize/visibility 监听、释放离屏缓存。
 */

export type PetAmbientState = 'idle' | 'walk' | 'run' | 'happy' | 'thinking' | 'sleep'

export interface PetEngineEnvironment {
  /** 脚底锚点（CSS px，视口坐标）；由透明命中层 FAB 的 bounding rect 计算（隐藏时回退上次有效值）。 */
  getAnchor: () => { x: number; y: number }
  getScale: () => number
  getAmbient: () => { state: PetAmbientState; facing: 'left' | 'right'; reducedMotion: boolean }
  getViewport: () => { width: number; height: number }
  /** 地面基线（脚底落点）：巡逻停靠带 = 视口高 - 8；安全角 = 视口高 - 12。 */
  getGroundY: () => number
  getHidden: () => boolean
  getDebug: () => boolean
  getAtlasUrl?: () => string
}

export type PetEngineEventType =
  | 'ready'
  | 'stateChange'
  | 'actionComplete'
  | 'sleepComplete'
  | 'wakeComplete'
  | 'dragStart'
  | 'dragEnd'
  | 'fallRecovered'
  | 'reset'
  | 'restore'
  | 'debugFall'

export interface PetEngineEvent {
  type: PetEngineEventType
  state: PetAnimationStateId
  from?: PetAnimationStateId | null
  atMs?: number
  payload?: Record<string, unknown>
}

export interface PetDebugSnapshot {
  supported: boolean
  running: boolean
  atlasReady: boolean
  dpr: number
  canvasWidth: number
  canvasHeight: number
  fps: number
  state: PetAnimationStateId
  stateLabel: string
  pose: string
  elapsedMs: number
  progress: number
  x: number
  y: number
  vx: number
  vy: number
  facing: 'left' | 'right'
  scale: number
  groundY: number
  blanket: BlanketRenderState
  sleeping: boolean
  pendingGrab: boolean
  chain: 'sleep_with_blanket' | 'drag_and_drop' | 'ambient' | null
  externalDragging: boolean
  restored: boolean
  reducedMotion: boolean
  hidden: boolean
  debug: boolean
  /** 散步巡逻诊断（XiaoXiPetLiving 调试台展示边界/目标/步距/转身阶段）。 */
  patrolAtlasReady?: boolean
  patrolState?: 'idle' | 'walk' | 'turn'
  /** 独立巡逻状态：IDLE / WALK_LEFT / WALK_RIGHT / BUMP_TURN_LEFT / BUMP_TURN_RIGHT。 */
  patrolStateId?: string
  /** 当前状态帧累加器 / 帧内已播时长 / 散步帧间隔（ms）。 */
  walkElapsedMs?: number
  walkFrameElapsedMs?: number
  patrolWalkFrameMs?: number
  /** 巡逻帧区间自检：WALK_* 只能画 walk_*；BUMP_TURN_* 只能画 bump/turn_*。 */
  patrolFrameGuardOk?: boolean
  /** 最近一次渲染清屏/上下文复位/取整绘制快照（暂停残影与基线自检）。 */
  patrolClearRect?: { x: number; y: number; width: number; height: number; logicalWidth: number; logicalHeight: number; dpr: number } | null
  patrolRenderAlpha?: number
  patrolRenderComposite?: string
  patrolDrawRect?: {
    pose: string; patrol: boolean; left: number; top: number; width: number; height: number;
    footBaselineY: number; integerAligned: boolean
  } | null
  patrolFrame?: string
  patrolDrawPose?: string
  patrolMirror?: boolean
  patrolBakedFacing?: 'left' | 'right' | 'front' | null
  /** 最近一次实际送入 Canvas 的原生巡逻绘制快照（与 motion / anchorOffsetX 同一帧）。 */
  patrolRenderedPose?: string
  patrolRenderedKey?: string
  patrolRenderedMirror?: boolean
  patrolRenderedBakedFacing?: 'left' | 'right' | 'front' | null
  patrolRenderedStageProgress?: number
  patrolBounds?: { minX: number; maxX: number; trackWidth: number; sidebarRight: number }
  patrolMinX?: number
  patrolMaxX?: number
  patrolTrackWidth?: number
  patrolDistToLeft?: number
  patrolDistToRight?: number
  patrolTargetX?: number | null
  patrolStep?: number
  patrolTurnKind?: 'rightToLeft' | 'leftToRight' | null
  patrolTurnRemainingMs?: number
  patrolIdleRemainingMs?: number
  /** 动画质感调优诊断（起步/减速曲线、位移步态相位、转身微弹性与重心补偿）。 */
  patrolVx?: number
  patrolDistanceAccumulated?: number
  patrolSpeedFactor?: number
  patrolTurnStageProgress?: number
  patrolAnchorOffsetX?: number
  motionOffsetX?: number
  motionOffsetY?: number
  motionScaleX?: number
  motionScaleY?: number
  motionRotation?: number
}

interface SleepChainState {
  origin: { x: number; y: number }
  rest: { x: number; y: number }
  blanketHome: { x: number; y: number }
  seekingTarget: { x: number; y: number }
  throwDir: -1 | 1
}

interface WakeInfo {
  from: { x: number; y: number }
  rest: { x: number; y: number }
  target: { x: number; y: number }
  wasCovered: boolean
  throwDir: -1 | 1
}

const AMBIENT_STATES = new Set<PetAnimationStateId>(['idle', 'walk', 'run', 'thinking', 'happy'])
const SLEEP_CHAIN_STATES = new Set<PetAnimationStateId>(['seek_blanket', 'grab_blanket', 'cover_blanket', 'sleeping_loop', 'wake_up'])
const PHYSICS_STATES = new Set<PetAnimationStateId>(['falling', 'impact_fall', 'recover'])
const GROUND_OFFSET_DEFAULT = 8

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}
function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export class XiaoXiPetEngine {
  readonly fsm: PetActionFsm
  private readonly canvas: HTMLCanvasElement
  private readonly env: PetEngineEnvironment
  private readonly onEvent?: (event: PetEngineEvent) => void
  private renderer: PetRenderer | null = null
  private supported = false
  private running = false
  private disposed = false
  private rafId: number | null = null
  private lastTs = 0
  private fps = 0
  private fpsWindowStart = 0
  private fpsFrames = 0
  private viewport = { width: 0, height: 0 }
  private anchor = { x: 0, y: 0 }
  private groundY = 0
  private x = 0
  private y = 0
  private facing: 'left' | 'right' = 'right'
  private scale = 1
  private reducedMotion = false
  private hidden = false
  private debug = false
  private ambientState: PetAmbientState = 'idle'
  private ambientFacing: 'left' | 'right' = 'right'
  private blanket: BlanketRenderState = { x: 0, y: 0, visible: true, mode: 'ground', coverProgress: 0, alpha: 1 }
  private chain: SleepChainState | null = null
  private wakeInfo: WakeInfo | null = null
  private physics: PetPhysicsBody | null = null
  private externalDragging = false
  private autoReleaseOnEnter = false
  private dragVx = 0
  private lastGrabX = 0
  private restored = false
  private suppressEvents = false
  private transitionStartMs = Number.NEGATIVE_INFINITY
  private transitionMs = 0
  private previousPose: string | null = null
  private lastRenderedPose: string | null = null
  private hasAnchor = false
  private debugFallActive = false
  private readonly onResize = (): void => {
    if (!this.running || !this.renderer) return
    this.readEnvironment()
    this.renderer.resize(this.viewport.width, this.viewport.height, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1)
    if (this.fsm.state === 'idle') {
      this.x = this.anchor.x
      this.y = this.anchor.y
    }
  }
  private readonly onVisibility = (): void => {
    // 切后台回来时清空时间基准，下一帧 dt=0，避免一次大跳（另有 50ms dt 上限兜底）。
    this.lastTs = 0
  }

  constructor(options: {
    canvas: HTMLCanvasElement
    environment: PetEngineEnvironment
    onEvent?: (event: PetEngineEvent) => void
  }) {
    this.canvas = options.canvas
    this.env = options.environment
    this.onEvent = options.onEvent
    this.fsm = new PetActionFsm({ onEvent: (event) => this.handleFsmEvent(event) })
  }

  get state(): PetAnimationStateId {
    return this.fsm.state
  }

  get isRunning(): boolean {
    return this.running
  }

  get isSupported(): boolean {
    return this.supported
  }

  get isBusy(): boolean {
    const s = this.fsm.state
    return s === 'grabbed' || PHYSICS_STATES.has(s) || SLEEP_CHAIN_STATES.has(s)
  }

  /** 启动 Canvas 渲染循环与监听；Canvas 2D 不可用时返回 false（由外层降级到 DOM 精灵层）。 */
  start(): boolean {
    if (this.running || this.disposed) return this.supported
    // jsdom 未实现 canvas 2D：直接判定不可用，交由既有 DOM 精灵层（同时避免 jsdom 控制台报错）。
    const isJsdom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')
    if (isJsdom) {
      this.supported = false
      this.onEvent?.({ type: 'ready', state: this.fsm.state, payload: { supported: false } })
      return false
    }
    this.renderer = new PetRenderer(this.canvas)
    if (!this.renderer.isSupported) {
      this.supported = false
      this.renderer = null
      this.onEvent?.({ type: 'ready', state: this.fsm.state, payload: { supported: false } })
      return false
    }
    this.supported = true
    this.running = true
    this.readEnvironment()
    this.renderer.resize(this.viewport.width, this.viewport.height, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1)
    this.x = this.anchor.x
    this.y = this.anchor.y
    const scene = computeBlanketScene(this.anchor, this.viewport, { groundOffset: Math.max(0, this.viewport.height - this.groundY) })
    this.blanket = { x: scene.blanketHome.x, y: scene.blanketHome.y, visible: true, mode: 'ground', coverProgress: 0, alpha: 1 }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.onResize, { passive: true })
      window.addEventListener('orientationchange', this.onResize, { passive: true })
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibility)
    }
    const atlasUrl = this.env.getAtlasUrl?.()
    void this.renderer.loadAtlas(atlasUrl)
    this.lastTs = 0
    this.fpsWindowStart = 0
    this.fpsFrames = 0
    this.rafId = requestAnimationFrame(this.tick)
    this.onEvent?.({ type: 'ready', state: this.fsm.state, atMs: performance.now(), payload: { supported: true } })
    return true
  }

  /** 卸载清理：取消 rAF、移除所有监听、调用 fsm.exit、释放缓存引用。 */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.running = false
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.onResize)
      window.removeEventListener('orientationchange', this.onResize)
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibility)
    }
    try {
      this.fsm.exit({ now: performance.now() })
    } catch {
      // 忽略卸载期异常
    }
    this.renderer?.destroy()
    this.renderer = null
    this.physics = null
    this.chain = null
    this.wakeInfo = null
  }

  // ---------------------------------------------------------------- 动作入口（调试面板/菜单/透明命中层桥接）

  /** 触发「盖被子睡觉」完整链路：seek → grab → cover → sleeping_loop（可被 grabbed 立即打断）。 */
  startSleepChain(): boolean {
    if (!this.running) return false
    const state = this.fsm.state
    if (state === 'grabbed' || PHYSICS_STATES.has(state)) return false
    if (state === 'sleeping_loop' || state === 'wake_up' || state === 'cover_blanket' || state === 'grab_blanket' || state === 'seek_blanket') return false
    if (!this.prepareSleepScene()) return false
    const ok = this.fsm.request('sleep', { now: performance.now() })
    if (!ok) {
      this.chain = null
      return false
    }
    return true
  }

  /** 唤醒：睡眠链路任意阶段 → wake_up → idle；不在睡眠链路时返回 false。 */
  wakeUp(): boolean {
    if (!this.running) return false
    const state = this.fsm.state
    if (!SLEEP_CHAIN_STATES.has(state) || state === 'wake_up') return false
    return this.fsm.request('wake', { now: performance.now() })
  }

  /** 调试「触发跌落」：从当前位置上方释放，进入真实重力/触地/反弹/恢复链路。 */
  triggerFall(): boolean {
    if (!this.running) return false
    const state = this.fsm.state
    if (state === 'grabbed' || PHYSICS_STATES.has(state) || this.externalDragging) return false
    this.prepareDebugFall()
    const liftX = clamp(this.anchor.x + 42, 44 + 12, Math.max(60, this.viewport.width - 56))
    const liftY = Math.max(32, this.groundY - 190)
    this.x = liftX
    this.y = liftY
    this.physics = createPetPhysicsBody(liftX, liftY, 85, 0)
    this.debugFallActive = true
    this.blanket = { ...this.blanket, mode: 'ground', coverProgress: 0, alpha: 1, visible: true, y: this.groundY }
    const ok = this.fsm.enter('falling', { force: true, reason: 'debug-fall', now: performance.now() })
    if (ok) this.onEvent?.({ type: 'debugFall', state: 'falling', atMs: performance.now() })
    return ok
  }

  /** 调试「重置位置」：清空链路/物理/被子，回到当前锚点。 */
  resetPosition(): void {
    if (!this.running) return
    this.physics = null
    this.chain = null
    this.wakeInfo = null
    this.externalDragging = false
    this.autoReleaseOnEnter = false
    this.debugFallActive = false
    this.suppressEvents = true
    this.fsm.reset({ now: performance.now() })
    this.suppressEvents = false
    this.x = this.anchor.x
    this.y = this.anchor.y
    const scene = computeBlanketScene(this.anchor, this.viewport, { groundOffset: Math.max(0, this.viewport.height - this.groundY) })
    this.blanket = { x: scene.blanketHome.x, y: scene.blanketHome.y, visible: true, mode: 'ground', coverProgress: 0, alpha: 1 }
    this.transitionStartMs = performance.now()
    this.transitionMs = 160
    this.onEvent?.({ type: 'reset', state: this.fsm.state, atMs: performance.now() })
  }

  /** 既有透明 FAB 开始拖拽（指针按下并开始移动）→ grabbed；若正处于 falling/impact 则排队延迟衔接。 */
  grabFromExternal(): void {
    if (!this.running) return
    if (this.externalDragging) return
    this.externalDragging = true
    this.autoReleaseOnEnter = false
    const before = this.fsm.state
    if (before === 'grabbed') return
    const ok = this.fsm.request('grab', { now: performance.now() })
    if (ok) {
      // 进入 grabbed 时若正在睡眠：被子留在原地地面，宠物被提起。
      if (this.blanket.mode === 'cover' || this.blanket.mode === 'sleep' || this.blanket.mode === 'throw') {
        this.blanket = {
          x: clamp(this.blanket.x, 24, Math.max(24, this.viewport.width - 24)),
          y: this.groundY,
          visible: true,
          mode: 'ground',
          coverProgress: 0,
          alpha: 1,
        }
      }
      this.chain = null
    } else {
      // 处于 falling / impact_fall：已排队，待 recover 时自动衔接 grabbed；若期间松手则进入即再释放。
      this.autoReleaseOnEnter = before === 'falling' || before === 'impact_fall'
    }
  }

  /** 既有透明 FAB 松手 → falling（初始速度取拖拽惯性）。 */
  releaseFromExternal(): void {
    this.externalDragging = false
    if (!this.running) return
    if (this.fsm.state === 'grabbed') {
      const vx = clamp(this.dragVx * 0.55, -420, 420)
      this.physics = createPetPhysicsBody(this.x, this.y, Number.isFinite(vx) ? vx : 0, 0)
      this.autoReleaseOnEnter = false
      this.fsm.request('release', { now: performance.now() })
    }
  }

  /** 初始化时应用后端状态快照：恢复被子位置/睡眠状态（位置锚点仍以本地 FAB 为准）。 */
  restoreSnapshot(view: PetStateView | null): void {
    if (!this.running || !view) return
    this.readEnvironment()
    const rest = { x: clamp(this.anchor.x, 24, Math.max(24, this.viewport.width - 24)), y: this.groundY }
    this.suppressEvents = true
    try {
      const sleeping = Boolean(view.sleeping) || ['cover_blanket', 'sleeping_loop', 'wake_up'].includes(String(view.state))
      if (sleeping) {
        const home = {
          x: clamp(Number.isFinite(view.blanket?.x) ? view.blanket.x : rest.x - 96, 24, Math.max(24, this.viewport.width - 24)),
          y: this.groundY,
        }
        this.chain = { origin: rest, rest, blanketHome: home, seekingTarget: rest, throwDir: home.x <= rest.x ? -1 : 1 }
        this.blanket = { x: rest.x, y: rest.y, visible: view.blanket?.visible !== false, mode: 'sleep', coverProgress: 1, alpha: 1 }
        this.fsm.enter('sleeping_loop', { force: true, reason: 'restore' })
        this.x = rest.x
        this.y = rest.y
      } else {
        this.fsm.reset({ now: performance.now() })
        this.chain = null
        const bx = Number.isFinite(view.blanket?.x) ? clamp(view.blanket.x, 24, Math.max(24, this.viewport.width - 24)) : rest.x - 96
        this.blanket = { x: bx, y: this.groundY, visible: view.blanket?.visible !== false && view.blanket?.unlocked !== false, mode: 'ground', coverProgress: 0, alpha: 1 }
        this.x = rest.x
        this.y = rest.y
      }
      this.restored = true
      this.transitionStartMs = performance.now()
      this.transitionMs = 160
    } finally {
      this.suppressEvents = false
    }
    this.onEvent?.({ type: 'restore', state: this.fsm.state, atMs: performance.now(), payload: { persisted: Boolean(view.persisted) } })
  }

  /** 低频同步快照（脚底锚点坐标 + 当前 FSM 状态 + 被子/睡眠）。 */
  getSyncPayload(): PetStatePayload {
    this.readEnvironment()
    const state = this.fsm.state
    const sleeping = state === 'cover_blanket' || state === 'sleeping_loop' || state === 'wake_up'
    const width = this.viewport.width || (typeof window !== 'undefined' ? window.innerWidth : 1280)
    const height = this.viewport.height || (typeof window !== 'undefined' ? window.innerHeight : 720)
    return {
      x: round2(clamp(this.x, 0, width)),
      y: round2(clamp(this.y, 0, height)),
      state,
      facing: this.facing,
      sleeping,
      scale: round2(this.scale),
      blanket: {
        x: round2(clamp(this.blanket.x, 0, width)),
        y: round2(clamp(this.blanket.y, 0, height)),
        unlocked: true,
        visible: this.blanket.visible,
      },
      viewportWidth: Math.round(width),
      viewportHeight: Math.round(height),
    }
  }

  /** 调试面板 5Hz 轮询用的纯数据快照（不触发任何响应式更新）。 */
  getSnapshot(): PetDebugSnapshot {
    const cfg = PET_ANIMATION_STATES[this.fsm.state] ?? PET_ANIMATION_STATES.idle
    const pose = resolvePoseFrame(cfg, this.fsm.elapsedMs).pose
    const phys = this.physics
    return {
      supported: this.supported,
      running: this.running,
      atlasReady: Boolean(this.renderer?.hasAtlas),
      dpr: this.renderer?.canvasMetrics.dpr ?? 1,
      canvasWidth: this.renderer?.canvasMetrics.width ?? 0,
      canvasHeight: this.renderer?.canvasMetrics.height ?? 0,
      fps: this.fps,
      state: this.fsm.state,
      stateLabel: cfg.label,
      pose,
      elapsedMs: Math.round(this.fsm.elapsedMs),
      progress: Math.round(this.fsm.progress * 100) / 100,
      x: round2(this.x),
      y: round2(this.y),
      vx: round2(phys?.vx ?? 0),
      vy: round2(phys?.vy ?? 0),
      facing: this.facing,
      scale: round2(this.scale),
      groundY: round2(this.groundY),
      blanket: { ...this.blanket },
      sleeping: this.fsm.state === 'sleeping_loop' || this.fsm.state === 'cover_blanket' || this.fsm.state === 'wake_up',
      pendingGrab: this.fsm.pendingGrab,
      chain: (cfg.chain ?? null) as PetDebugSnapshot['chain'],
      externalDragging: this.externalDragging,
      restored: this.restored,
      reducedMotion: this.reducedMotion,
      hidden: this.hidden,
      debug: this.debug,
    }
  }

  // ---------------------------------------------------------------- 主循环

  private readonly tick = (ts: number): void => {
    if (!this.running || this.disposed) return
    this.rafId = requestAnimationFrame(this.tick)
    this.readEnvironment()
    const dt = this.lastTs > 0 ? clamp(ts - this.lastTs, 0, 50) : 0
    this.lastTs = ts
    // FPS 采样（500ms 窗口），纯普通字段，不写响应式状态
    if (this.fpsWindowStart === 0) this.fpsWindowStart = ts
    this.fpsFrames += 1
    const windowMs = ts - this.fpsWindowStart
    if (windowMs >= 500) {
      this.fps = Math.round((this.fpsFrames * 1000 * 10) / windowMs) / 10
      this.fpsFrames = 0
      this.fpsWindowStart = ts
    }
    if (dt > 0 || this.lastRenderedPose === null) {
      this.syncAmbient(ts)
      this.fsm.update(dt, ts)
      this.applyFrameMotion(dt, ts)
    }
    this.renderFrame(ts)
  }

  private readEnvironment(): void {
    const vp = this.env.getViewport()
    if (vp && Number.isFinite(vp.width) && Number.isFinite(vp.height) && vp.width > 0 && vp.height > 0) {
      this.viewport = { width: vp.width, height: vp.height }
    }
    const gy = this.env.getGroundY()
    if (Number.isFinite(gy)) this.groundY = gy
    else this.groundY = Math.max(0, this.viewport.height - GROUND_OFFSET_DEFAULT)
    const anchor = this.env.getAnchor()
    if (anchor && Number.isFinite(anchor.x) && Number.isFinite(anchor.y)) {
      this.anchor = { x: anchor.x, y: anchor.y }
      this.hasAnchor = true
    }
    const scale = this.env.getScale()
    this.scale = Number.isFinite(scale) && scale > 0 ? clamp(scale, 0.5, 2.5) : 1
    const ambient = this.env.getAmbient()
    this.ambientState = ambient.state
    this.ambientFacing = ambient.facing
    this.reducedMotion = Boolean(ambient.reducedMotion)
    this.hidden = this.env.getHidden()
    this.debug = this.env.getDebug()
  }

  private syncAmbient(nowMs: number): void {
    const current = this.fsm.state
    if (!AMBIENT_STATES.has(current)) return
    const target: PetAnimationStateId =
      this.ambientState === 'walk'
        ? 'walk'
        : this.ambientState === 'run'
          ? 'run'
          : this.ambientState === 'happy'
            ? 'happy'
            : this.ambientState === 'thinking'
              ? 'thinking'
              : 'idle'
    if (target === current) return
    const cfg = this.fsm.currentConfig
    let event: string
    if (target === 'idle') event = cfg.events?.stop ? 'stop' : 'idle'
    else if (target === 'walk') event = 'walk'
    else if (target === 'run') event = 'run'
    else if (target === 'happy') event = 'happy'
    else event = 'think'
    if (cfg.events?.[event] === target) this.fsm.request(event, { now: nowMs })
  }

  /** 按当前 FSM 状态推进坐标/被子/物理（不产生 Vue 副作用）。 */
  private applyFrameMotion(dt: number, nowMs: number): void {
    const state = this.fsm.state
    const anchor = this.anchor
    const groundY = this.groundY
    const margin = 24
    const width = Math.max(1, this.viewport.width)
    const maxX = Math.max(margin, width - margin)

    if (AMBIENT_STATES.has(state)) {
      this.physics = null
      this.x = anchor.x
      this.y = anchor.y
      this.facing = this.ambientFacing
      this.debugFallActive = false
      return
    }

    if (state === 'grabbed') {
      this.physics = null
      const nextX = clamp(anchor.x, margin, maxX)
      const nextY = clamp(anchor.y, 8, groundY - 2)
      if (dt > 0) {
        const instant = (nextX - this.x) / (dt / 1000)
        this.dragVx = Number.isFinite(instant) ? clamp(lerp(this.dragVx, instant, 0.45), -600, 600) : 0
        if (Math.abs(nextX - this.lastGrabX) > 0.35) this.facing = nextX < this.lastGrabX ? 'left' : 'right'
      }
      this.lastGrabX = nextX
      this.x = nextX
      this.y = nextY
      if (this.autoReleaseOnEnter && !this.externalDragging) {
        // 排在 falling/impact 期间的抓取请求在 recover 才衔接；若此时指针已松开，立即自然释放。
        this.autoReleaseOnEnter = false
        this.physics = createPetPhysicsBody(this.x, this.y, clamp(this.dragVx * 0.3, -200, 200), 0)
        this.fsm.request('release', { now: nowMs })
      }
      return
    }

    if (PHYSICS_STATES.has(state)) {
      this.advancePhysics(dt, nowMs)
      return
    }

    const chain = this.chain
    if (state === 'seek_blanket' && chain) {
      const p = easeInOutQuad(clamp01(this.fsm.progress))
      this.x = lerp(chain.origin.x, chain.seekingTarget.x, p)
      this.y = lerp(chain.origin.y, chain.seekingTarget.y, p)
      if (Math.abs(chain.seekingTarget.x - chain.origin.x) > 2) {
        this.facing = chain.seekingTarget.x < chain.origin.x ? 'left' : 'right'
      } else {
        this.facing = chain.blanketHome.x <= chain.rest.x ? 'left' : 'right'
      }
      this.blanket = { x: chain.blanketHome.x, y: groundY, visible: true, mode: 'ground', coverProgress: 0, alpha: 1 }
      return
    }
    if (state === 'grab_blanket' && chain) {
      const p = clamp01(this.fsm.progress)
      const move = easeInOutQuad(clamp01((p - 0.16) / 0.84))
      this.x = lerp(chain.seekingTarget.x, chain.rest.x, move)
      this.y = lerp(chain.seekingTarget.y, chain.rest.y, move)
      if (move > 0.02 && Math.abs(chain.rest.x - chain.seekingTarget.x) > 2) {
        this.facing = chain.rest.x < chain.seekingTarget.x ? 'left' : 'right'
      }
      const carry = easeInOutQuad(clamp01((p - 0.12) / 0.88))
      this.blanket = {
        x: lerp(chain.blanketHome.x, chain.rest.x, carry),
        y: groundY,
        visible: true,
        mode: carry > 0.1 ? 'carry' : 'ground',
        coverProgress: 0,
        alpha: 1,
      }
      return
    }
    if (state === 'cover_blanket' && chain) {
      this.x = chain.rest.x
      this.y = chain.rest.y
      this.blanket = {
        x: chain.rest.x,
        y: groundY,
        visible: true,
        mode: 'cover',
        coverProgress: easeInOutQuad(clamp01(this.fsm.progress)),
        alpha: 1,
      }
      return
    }
    if (state === 'sleeping_loop' && chain) {
      this.x = chain.rest.x
      this.y = chain.rest.y
      this.blanket = { x: chain.rest.x, y: groundY, visible: true, mode: 'sleep', coverProgress: 1, alpha: 1 }
      return
    }
    if (state === 'wake_up') {
      const info = this.wakeInfo
      const p = clamp01(this.fsm.progress)
      if (info) {
        const move = easeInOutQuad(clamp01((p - 0.22) / 0.78))
        this.x = lerp(info.from.x, info.target.x, move)
        this.y = lerp(info.from.y, info.target.y, move)
        this.facing = info.throwDir < 0 ? 'left' : 'right'
        if (info.wasCovered) {
          this.blanket = { x: info.rest.x, y: groundY, visible: true, mode: 'throw', coverProgress: 1 - easeInOutQuad(clamp01(p / 0.62)), alpha: 1 }
        } else {
          this.blanket = { ...this.blanket, mode: 'ground', coverProgress: 0, alpha: 1, y: groundY }
        }
      }
      return
    }

    // 兜底（reset 等瞬时状态）：贴回锚点
    this.x = anchor.x
    this.y = anchor.y
  }

  private physicsBounds(): PetPhysicsBounds {
    const scale = this.scale
    const half = Math.round(PET_VISUAL_SIZE * 0.36 * scale)
    const margin = 12
    return {
      left: margin + half,
      right: Math.max(margin + half + 1, this.viewport.width - margin - half),
      top: 8,
      groundY: this.groundY,
    }
  }

  private advancePhysics(dt: number, nowMs: number): void {
    let body = this.physics
    if (!body) {
      body = createPetPhysicsBody(this.x, this.y, 0, 0)
      this.physics = body
    }
    const bounds = this.physicsBounds()
    const step = stepPetPhysics(body, dt, bounds)
    this.physics = step.body
    this.x = step.body.x
    this.y = step.body.y
    if (this.fsm.state === 'falling' && step.result.hitGround) {
      this.fsm.request('ground', { now: nowMs })
    }
  }

  private renderFrame(nowMs: number): void {
    const renderer = this.renderer
    if (!renderer) return
    const state = this.fsm.state
    const cfg: PetAnimationStateConfig = PET_ANIMATION_STATES[state] ?? PET_ANIMATION_STATES.idle
    const resolved = resolvePoseFrame(cfg, this.fsm.elapsedMs)
    const transitionAlpha = this.transitionMs > 0 ? clamp01((nowMs - this.transitionStartMs) / this.transitionMs) : 1
    const motion = computePoseMotion({
      state,
      elapsedMs: this.fsm.elapsedMs,
      progress: this.fsm.progress,
      verticalSpeed: this.physics ? Math.max(0, this.physics.vy) : undefined,
      reducedMotion: this.reducedMotion,
    })
    const dustProgress =
      state === 'impact_fall' ? clamp01(this.fsm.progress) : state === 'recover' ? clamp01(this.fsm.progress * 0.6) : null
    const frame: PetRendererFrame = {
      nowMs,
      state,
      elapsedMs: this.fsm.elapsedMs,
      progress: this.fsm.progress,
      pose: resolved.pose,
      poseIndex: resolved.index,
      previousPose: transitionAlpha < 1 ? this.previousPose : null,
      transitionAlpha,
      x: this.x,
      y: this.y,
      groundY: this.groundY,
      facing: this.facing,
      motion,
      scale: this.scale,
      blanket: { ...this.blanket },
      reducedMotion: this.reducedMotion,
      hidden: this.hidden || this.hidden || !this.hasAnchor,
      debug: this.debug,
      effect: {
        dustProgress,
        zzz: state === 'sleeping_loop' && !this.reducedMotion,
      },
    }
    this.lastRenderedPose = resolved.pose
    renderer.render(frame)
  }

  // ---------------------------------------------------------------- 场景准备

  private prepareSleepScene(): boolean {
    this.readEnvironment()
    const margin = 24
    const width = Math.max(1, this.viewport.width)
    const rest = { x: clamp(this.anchor.x, margin, Math.max(margin, width - margin)), y: this.groundY }
    const scene = computeBlanketScene(rest, this.viewport, { groundOffset: Math.max(0, this.viewport.height - this.groundY) })
    let blanketHome = scene.blanketHome
    // 已存在的被子（恢复快照/上次掀到一旁）若仍在视口内且离休息点不远，优先沿用其位置
    if (this.blanket.visible && Math.abs(this.blanket.y - this.groundY) <= 6 && this.blanket.mode === 'ground') {
      const bx = clamp(this.blanket.x, margin, Math.max(margin, width - margin))
      if (Math.abs(bx - rest.x) >= 40 && Math.abs(bx - rest.x) <= 320) blanketHome = { x: bx, y: this.groundY }
    }
    const side: -1 | 1 = blanketHome.x <= rest.x ? -1 : 1
    const seekingTarget = {
      x: clamp(blanketHome.x - side * 22, 44, Math.max(44, width - 44)),
      y: this.groundY,
    }
    this.chain = { origin: { x: this.x, y: this.y }, rest, blanketHome, seekingTarget, throwDir: side }
    this.blanket = { x: blanketHome.x, y: blanketHome.y, visible: true, mode: 'ground', coverProgress: 0, alpha: 1 }
    return true
  }

  private prepareDebugFall(): void {
    this.chain = null
    this.wakeInfo = null
    if (this.blanket.mode !== 'ground') {
      this.blanket = {
        x: clamp(this.blanket.x, 24, Math.max(24, this.viewport.width - 24)),
        y: this.groundY,
        visible: this.blanket.visible,
        mode: 'ground',
        coverProgress: 0,
        alpha: 1,
      }
    }
  }

  // ---------------------------------------------------------------- FSM 事件桥接（仅状态变化，非逐帧）

  private handleFsmEvent(event: PetFsmEvent): void {
    if (event.type === 'stateChange') {
      this.previousPose = this.lastRenderedPose
      this.transitionStartMs = event.atMs
      this.transitionMs = event.transitionMs
      if (this.suppressEvents) return
      const { from, to, atMs } = event

      if (to === 'grabbed') {
        this.physics = null
        this.wakeInfo = null
        if (this.blanket.mode === 'cover' || this.blanket.mode === 'sleep' || this.blanket.mode === 'throw') {
          this.blanket = {
            x: clamp(this.blanket.x, 24, Math.max(24, this.viewport.width - 24)),
            y: this.groundY,
            visible: true,
            mode: 'ground',
            coverProgress: 0,
            alpha: 1,
          }
        }
        this.chain = null
        this.lastGrabX = this.x
        this.dragVx = 0
        if (!this.externalDragging) this.autoReleaseOnEnter = true
        this.onEvent?.({ type: 'dragStart', state: to, from, atMs })
        return
      }

      if (to === 'falling') {
        if (from === 'grabbed') {
          if (!this.physics) this.physics = createPetPhysicsBody(this.x, this.y, clamp(this.dragVx * 0.55, -420, 420), 0)
          this.onEvent?.({ type: 'dragEnd', state: to, from, atMs, payload: { x: round2(this.x), y: round2(this.y), vx: round2(this.physics.vx) } })
        }
        return
      }

      if (to === 'impact_fall') {
        return
      }

      if (to === 'sleeping_loop') {
        if (this.chain) {
          this.blanket = { x: this.chain.rest.x, y: this.groundY, visible: true, mode: 'sleep', coverProgress: 1, alpha: 1 }
          this.x = this.chain.rest.x
          this.y = this.chain.rest.y
        }
        this.onEvent?.({
          type: 'sleepComplete',
          state: to,
          from,
          atMs,
          payload: {
            blanketX: round2(this.blanket.x),
            blanketY: round2(this.blanket.y),
            restX: round2(this.x),
            restY: round2(this.y),
          },
        })
        return
      }

      if (to === 'wake_up') {
        const rest = this.chain?.rest ?? { x: clamp(this.anchor.x, 24, Math.max(24, this.viewport.width - 24)), y: this.groundY }
        const target = { x: clamp(this.anchor.x, 24, Math.max(24, this.viewport.width - 24)), y: this.groundY }
        this.wakeInfo = {
          from: { x: this.x, y: this.y },
          rest,
          target,
          wasCovered: this.blanket.mode === 'cover' || this.blanket.mode === 'sleep' || this.blanket.mode === 'throw',
          throwDir: this.chain?.throwDir ?? (this.blanket.x <= rest.x ? -1 : 1),
        }
        return
      }

      if (to === 'idle') {
        if (from === 'wake_up') {
          const info = this.wakeInfo
          this.wakeInfo = null
          this.chain = null
          if (info?.wasCovered) {
            const bx = clamp(info.rest.x + info.throwDir * 110, 24, Math.max(24, this.viewport.width - 24))
            this.blanket = { x: bx, y: this.groundY, visible: true, mode: 'ground', coverProgress: 0, alpha: 1 }
          } else if (this.blanket.mode === 'throw') {
            this.blanket = { ...this.blanket, mode: 'ground', coverProgress: 0, alpha: 1 }
          }
          this.onEvent?.({ type: 'wakeComplete', state: to, from, atMs, payload: { x: round2(this.x), y: round2(this.y) } })
        } else if (from === 'recover') {
          this.physics = null
          this.chain = null
          this.wakeInfo = null
          this.debugFallActive = false
          this.onEvent?.({ type: 'fallRecovered', state: to, from, atMs, payload: { x: round2(this.anchor.x), y: round2(this.groundY) } })
        }
        return
      }

      if (to === 'recover') {
        return
      }

      this.onEvent?.({ type: 'stateChange', state: to, from, atMs })
      return
    }

    if (event.type === 'actionComplete' && !this.suppressEvents) {
      this.onEvent?.({ type: 'actionComplete', state: event.state, atMs: event.atMs, payload: { action: event.action, nextState: event.nextState } })
    }
  }
}
