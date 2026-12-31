/**
 * 小析桌宠散步巡逻控制器（纯 TS，不依赖 Vue/DOM，可单测与复用）。
 *
 * 唯一事实源：
 * - 位移、朝向、转身相位与行走帧索引全部由 WalkController 驱动；
 * - 运动装（sport）使用 540ms 四段碰边转身（180/130/110/120ms）与按时间驱动的四拍循环；
 * - 其余穿搭无独立转身帧时，由渲染层 resolveXiaoXiPatrolDraw 按旧素材镜像做分阶段转身（bump 用 walk_1/walk_2、turn_front 用 idle、turn_l/turn_r 用新朝向 walk_1）；
 * - 帧间不测 DOM：边界与 sidebarRight 由 useMascotPet 在挂载/resize/侧栏变化时缓存后传入。
 *
 * 精确规则（修复抽搐/重影版）：
 * - minX = max(12, sidebarRight + 12)；maxX = max(minX, viewportWidth - petWidth - 12)
 * - trackWidth < 120 保持 idle；方向剩余距离 < 48px 出发前改向更大剩余侧
 * - 单次步距 ∈ [min(120, trackWidth*0.25), min(420, trackWidth*0.65)]
 * - 普通散步只播放 walk_r_1→walk_r_2→walk_r_3→walk_r_2 / walk_l_1→walk_l_2→walk_l_3→walk_l_2 四拍循环；
 *   bump_*_brake / bump_*_pivot / turn_front / turn_* 只属于独立 BUMP_TURN_LEFT / BUMP_TURN_RIGHT 状态；
 * - direction=+1 且 x >= maxX-2 → x=maxX，进入 BUMP_TURN_RIGHT（540ms，vx=0、x 固定，禁止反向滑行）
 * - direction=-1 且 x <= minX+2 → x=minX，进入 BUMP_TURN_LEFT（540ms，vx=0、x 固定）
 * - 非边界到达 targetX：不播碰边帧，静默驻留 PATROL_IDLE_MS 后再决定同向或温和反向
 * - 完整往返匀速；随机短途起步 180ms ease-out 加速；距边界/目标 <=36px 二次/线性减速（边界保留 ~35% 速度衔接 bump_brake）
 * - 物理位移 x 按连续 dt 步进，与动画帧切换完全解耦；行走帧由独立时间时钟驱动（默认 100ms/帧，
 *   可配置并钳制在 [80, 200]ms）；状态切换时 elapsed 与 frameIndex 归零；
 * - dt 钳制 ≤ 0.05s（50ms）：后台切回/大间隔时单步最多推进 50ms，不可能跨多帧或位移瞬移；
 *   基础速度钳制 92–110 px/s，起步/减速只改变位移速度，不改变帧间隔；
 * - 转身在本次 dt 内提前结束的剩余时间（rAF 帧长通常不能整除 540ms）结转给下一段散步，
 *   使 100ms 步行帧相位锚定真实时间轴，不随每次转身的零头累计偏慢。
 */
import {
  XIAOXI_PATROL_GENTLE_TURN,
  XIAOXI_PATROL_SEQUENCE,
  XIAOXI_PATROL_WALK_FRAME_MS,
  xiaoXiPatrolBumpTurnStateForKind,
  xiaoXiPatrolSegmentDurationMs,
  xiaoXiPatrolStateForFacing,
  type XiaoxiPatrolTimedFrame,
  type XiaoxiPatrolTurnKind,
} from '@/config/xiaoxiPatrol'
import {
  PET_PATROL_STATES,
  PET_PATROL_WALK_FRAME_MAX_MS,
  PET_PATROL_WALK_FRAME_MIN_MS,
  PetPatrolStateMachine,
  clampPetDeltaMs,
  clampPetPatrolWalkFrameMs,
  type PetPatrolStateId,
} from '@/pet/PetAnimationFSM'

export type WalkFacing = 1 | -1
export type WalkMotionState = 'idle' | 'walk' | 'turn'

export interface WalkBounds {
  left: number
  right: number
  /** 脚底安全基线 y；整个步态期间保持常量。 */
  y: number
}

export interface WalkFrameSet {
  /** 朝右直行帧（旧 Q 版 walk_1..walk_3；walk_4 留给 turn 转身过渡）。 */
  right: readonly string[]
  /** 朝左直行帧（旧 Q 版 walk_1..walk_3，运行时镜像同组帧）。 */
  left: readonly string[]
  /** 旧转向过渡帧（walk_4 为头身反向的转身起势帧）。 */
  turn: readonly string[]
}

export interface WalkCycleOptions {
  frames?: Partial<WalkFrameSet>
  /** 每帧步进时长（ms）；默认 180ms，4 帧闭环 = 720ms。 */
  frameIntervalMs?: number
}

export interface WalkCycleSnapshot {
  phase: number
  frameIndex: number
  cycleIndex: number
  frameKey: string
  cycleLength: number
  playing: boolean
}

/** 旧 32 姿态图集的散步帧组（保留给 WalkCycle 兼容测试与旧素材回退）。 */
export const DEFAULT_WALK_FRAME_SET: WalkFrameSet = {
  right: ['walk_1', 'walk_2', 'walk_3'],
  left: ['walk_1', 'walk_2', 'walk_3'],
  turn: ['walk_4'],
}

/**
 * 24 帧走路参考图的显式索引拓扑（0-based，按行/编号顺序 01..24）。
 */
export const XIAO_XI_WALK24_TOPOLOGY = {
  totalFrames: 24,
  right: [0, 1, 2, 3, 4, 5, 6],
  turn: [7, 8, 9, 10, 11],
  left: [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23],
} as const

export function createWalk24FrameSet(
  keyOf: (frameIndex: number) => string = (index) => `walk24_${String(index + 1).padStart(2, '0')}`,
): WalkFrameSet {
  const topology = XIAO_XI_WALK24_TOPOLOGY
  return {
    right: topology.right.map(keyOf),
    left: topology.left.map(keyOf),
    turn: topology.turn.map(keyOf),
  }
}

export const XIAO_XI_WALK24_FRAME_SET: WalkFrameSet = createWalk24FrameSet()

/** 独立步态循环控制器（旧 24 帧/通用循环使用；巡逻主控制器已改用 XIAOXI_PATROL_SEQUENCE 时序）。 */
export class WalkCycle {
  private frameSets: WalkFrameSet
  private readonly frameIntervalMs: number
  private elapsedMs = 0
  private playing = false
  private lastFacing: WalkFacing = 1

  constructor(options: WalkCycleOptions = {}) {
    this.frameSets = {
      right: [...(options.frames?.right ?? DEFAULT_WALK_FRAME_SET.right)],
      left: [...(options.frames?.left ?? DEFAULT_WALK_FRAME_SET.left)],
      turn: [...(options.frames?.turn ?? DEFAULT_WALK_FRAME_SET.turn)],
    }
    this.frameIntervalMs = Math.max(16, options.frameIntervalMs ?? 180)
  }

  get isPlaying(): boolean {
    return this.playing
  }

  get frames(): WalkFrameSet {
    return this.frameSets
  }

  setFrames(frames: Partial<WalkFrameSet>): void {
    this.frameSets = {
      right: [...(frames.right ?? this.frameSets.right)],
      left: [...(frames.left ?? this.frameSets.left)],
      turn: [...(frames.turn ?? this.frameSets.turn)],
    }
    this.elapsedMs = 0
  }

  start(facing?: WalkFacing): void {
    if (facing && facing !== this.lastFacing) {
      this.lastFacing = facing
      this.elapsedMs = 0
    }
    this.playing = true
  }

  reset(): void {
    this.elapsedMs = 0
  }

  stop(): void {
    this.playing = false
    this.elapsedMs = 0
  }

  advance(deltaMs: number, facing: WalkFacing, state: WalkMotionState = 'walk'): WalkCycleSnapshot {
    if (state !== 'walk' || !this.playing) return this.snapshot(facing)
    if (facing !== this.lastFacing) {
      this.lastFacing = facing
      this.elapsedMs = 0
    }
    this.elapsedMs += Math.max(0, Number.isFinite(deltaMs) ? deltaMs : 0)
    return this.snapshot(facing)
  }

  turnFrame(progress: number): string {
    const frames = this.frameSets.turn.length ? this.frameSets.turn : ['idle']
    const clamped = Math.max(0, Math.min(0.999999, Number.isFinite(progress) ? progress : 0))
    return frames[Math.floor(clamped * frames.length)] ?? frames[0]
  }

  snapshot(facing: WalkFacing = this.lastFacing): WalkCycleSnapshot {
    const frames = facing === 1 ? this.frameSets.right : this.frameSets.left
    const safeFrames = frames.length ? frames : ['idle']
    const cycleLength = safeFrames.length
    const cycleMs = Math.max(1, cycleLength * this.frameIntervalMs)
    const local = ((this.elapsedMs % cycleMs) + cycleMs) % cycleMs
    const frameIndex = Math.min(cycleLength - 1, Math.floor(local / this.frameIntervalMs))
    return {
      phase: local / cycleMs,
      frameIndex,
      cycleIndex: frameIndex,
      frameKey: safeFrames[frameIndex] ?? 'idle',
      cycleLength,
      playing: this.playing,
    }
  }
}

// ---------------------------------------------------------------------------
// 巡逻精确数学常量与纯函数（单测唯一入口）
// ---------------------------------------------------------------------------

export const PATROL_SAFE_LEFT = 12
export const PATROL_SAFE_RIGHT = 12
export const PATROL_NARROW_BREAKPOINT = 768
export const PATROL_TRACK_MIN_WIDTH = 120
export const PATROL_MIN_REMAIN_BEFORE_OUTING = 48
export const PATROL_STEP_MIN_CAP = 120
export const PATROL_STEP_MAX_CAP = 420
export const PATROL_STEP_MIN_RATIO = 0.25
export const PATROL_STEP_MAX_RATIO = 0.65
/** 基础速度范围（px/s）；起步/减速只影响位移速度，不改变 100ms 的动画帧间隔。 */
export const PATROL_SPEED_MIN = 92
export const PATROL_SPEED_MAX = 110
export const DEFAULT_PATROL_SPEED = 100
/** 散步单帧间隔：默认 100ms，可配置但钳制在 [80, 200]ms，防止过快抽搐/过慢拖影。 */
export const PATROL_WALK_FRAME_MS = XIAOXI_PATROL_WALK_FRAME_MS
export const PATROL_WALK_FRAME_MIN_MS = PET_PATROL_WALK_FRAME_MIN_MS
export const PATROL_WALK_FRAME_MAX_MS = PET_PATROL_WALK_FRAME_MAX_MS
export const DEFAULT_PATROL_WALK_FRAME_MS = PATROL_WALK_FRAME_MS
/**
 * 兼容旧诊断字段的标称步距（px/拍）：默认 100px/s × 100ms = 10px。
 * 注意：仅用于调试/旧测试参考，动画帧切换已不再由位移驱动，而是由独立时间时钟决定。
 */
export const PATROL_WALK_STRIDE_PX = Math.round(DEFAULT_PATROL_SPEED * (PATROL_WALK_FRAME_MS / 1000))
/** 起步 ease-out 加速时长（ms）。 */
export const PATROL_START_ACCEL_MS = 180
/** 距边界/目标提前减速距离（px）。 */
export const PATROL_APPROACH_DECEL_PX = 36
/** 接近边界时保留的最低速度比例（限随机短途）。 */
export const PATROL_BOUNDARY_MIN_SPEED_FACTOR = 0.35
/** 接近非边界驻留目标时保留的最低速度比例（低于此值立即收尾，避免无限逼近）。 */
export const PATROL_TARGET_MIN_SPEED_FACTOR = 0.08
export const DEFAULT_PATROL_IDLE_MS = 6500
export const PATROL_TURN_EPSILON = 2
export const PATROL_MAX_DELTA_MS = 50
export const PATROL_TURN_DURATION_MS = xiaoXiPatrolSegmentDurationMs(XIAOXI_PATROL_SEQUENCE.turnRightToLeft)

/** 起步速度系数：0→1 二次 ease-out（1-(1-p)^2），180ms 到满速。 */
export function patrolStartSpeedFactor(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0
  const p = Math.min(1, elapsedMs / PATROL_START_ACCEL_MS)
  return 1 - (1 - p) * (1 - p)
}

/** 起步阶段从 0 到 elapsedMs 的累计位移（对 ease-out 曲线做精确积分；180ms 后按满速线性外推）。 */
export function patrolStartDistancePx(speed: number, elapsedMs: number): number {
  const safeSpeed = Number.isFinite(speed) ? Math.max(0, speed) : 0
  if (safeSpeed <= 0 || !Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0
  const accelSec = PATROL_START_ACCEL_MS / 1000
  // ∫0^1 (1-(1-u)^2) du = 2/3，故 180ms 加速段位移 = speed * 0.18 * 2/3 = 0.12 * speed。
  const accelEndDistance = safeSpeed * accelSec * (2 / 3)
  if (elapsedMs <= PATROL_START_ACCEL_MS) {
    const p = elapsedMs / PATROL_START_ACCEL_MS
    // ∫0^p (1-(1-u)^2) du = p^2 - p^3/3
    return safeSpeed * accelSec * (p * p - (p * p * p) / 3)
  }
  return accelEndDistance + safeSpeed * ((elapsedMs - PATROL_START_ACCEL_MS) / 1000)
}

/** 起步曲线在 [fromMs, toMs] 区间内应推进的真实距离（分片精确，帧率无关）。 */
export function patrolStartSliceDistancePx(speed: number, fromMs: number, toMs: number): number {
  const from = Number.isFinite(fromMs) ? Math.max(0, fromMs) : 0
  const to = Number.isFinite(toMs) ? Math.max(from, toMs) : from
  return Math.max(0, patrolStartDistancePx(speed, to) - patrolStartDistancePx(speed, from))
}

/**
 * 接近目标/边界时的速度比例：
 * - boundary：距边界 d<=36px 时按二次曲线从 1.0 降到 0.35（d=0 仍保留 35%，衔接 bump_*_brake）；
 * - target：距目标 d<=36px 时线性从 1.0 降到 0.08（极低速收尾后驻留，避免瞬停）。
 */
export function patrolApproachSpeedFactor(distancePx: number, kind: 'boundary' | 'target' = 'boundary'): number {
  const d = Number.isFinite(distancePx) ? Math.max(0, distancePx) : 0
  if (d >= PATROL_APPROACH_DECEL_PX) return 1
  const t = Math.max(0, Math.min(1, d / PATROL_APPROACH_DECEL_PX))
  if (kind === 'target') {
    return Math.max(PATROL_TARGET_MIN_SPEED_FACTOR, t)
  }
  return PATROL_BOUNDARY_MIN_SPEED_FACTOR + (1 - PATROL_BOUNDARY_MIN_SPEED_FACTOR) * t * t
}

export interface PatrolTrack {
  minX: number
  maxX: number
  trackWidth: number
  sidebarRight: number
}

export interface PatrolTrackInput {
  viewportWidth: number
  petWidth: number
  /** 主内容区 `.main` 的 getBoundingClientRect().left；窄屏 <768 或无侧栏传 0。 */
  sidebarRight?: number
}

/** 窄屏（<768）或无侧栏时 sidebarRight 强制归零；无效/负值按 0 处理。 */
export function effectivePatrolSidebarRight(sidebarRight: number | undefined, viewportWidth: number): number {
  const viewport = Number.isFinite(viewportWidth) ? Math.max(0, viewportWidth) : 0
  if (viewport < PATROL_NARROW_BREAKPOINT) return 0
  if (typeof sidebarRight !== 'number' || !Number.isFinite(sidebarRight) || sidebarRight <= 0) return 0
  return sidebarRight
}

export function computePatrolTrack(input: PatrolTrackInput): PatrolTrack {
  const viewportWidth = Number.isFinite(input.viewportWidth) ? Math.max(0, input.viewportWidth) : 0
  const petWidth = Number.isFinite(input.petWidth) ? Math.max(0, input.petWidth) : 0
  const sidebarRight = effectivePatrolSidebarRight(input.sidebarRight, viewportWidth)
  const minX = Math.max(PATROL_SAFE_LEFT, sidebarRight + PATROL_SAFE_LEFT)
  const maxX = Math.max(minX, viewportWidth - petWidth - PATROL_SAFE_RIGHT)
  const trackWidth = Math.max(0, maxX - minX)
  return { minX, maxX, trackWidth, sidebarRight }
}

export interface PatrolDistances {
  distToLeft: number
  distToRight: number
}

export function computePatrolDistances(x: number, minX: number, maxX: number): PatrolDistances {
  return {
    distToLeft: Math.max(0, x - minX),
    distToRight: Math.max(0, maxX - x),
  }
}

export function computePatrolStepRange(trackWidth: number): { minStep: number; maxStep: number } {
  const width = Number.isFinite(trackWidth) ? Math.max(0, trackWidth) : 0
  if (width < PATROL_TRACK_MIN_WIDTH) return { minStep: 0, maxStep: 0 }
  const minStep = Math.min(PATROL_STEP_MIN_CAP, width * PATROL_STEP_MIN_RATIO)
  const maxStep = Math.max(minStep, Math.min(PATROL_STEP_MAX_CAP, width * PATROL_STEP_MAX_RATIO))
  return { minStep, maxStep }
}

export function pickPatrolStep(trackWidth: number, random: () => number = Math.random): number {
  const { minStep, maxStep } = computePatrolStepRange(trackWidth)
  if (maxStep <= 0) return 0
  const raw = random()
  const sample = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0))
  const step = minStep + (maxStep - minStep) * sample
  return Math.max(0, Math.min(maxStep, step))
}

export interface PatrolTargetPlan {
  direction: WalkFacing
  step: number
  minStep: number
  maxStep: number
  targetX: number
  tooNarrow: boolean
  switchedDirection: boolean
}

export interface PatrolTargetInput {
  x: number
  direction: WalkFacing
  minX: number
  maxX: number
  trackWidth: number
  random?: () => number
}

/**
 * 出发前计算单次散步目标：
 * - 轨道 <120 保持 idle；
 * - 当前方向剩余 <48 时改向剩余更大的一侧（直接改向，不播碰边帧）；
 * - 步距随机取 [min(120,width*0.25), min(420,width*0.65)]；targetX 钳制在轨道内。
 */
export function planPatrolTarget(input: PatrolTargetInput): PatrolTargetPlan {
  const { x, minX, maxX, trackWidth } = input
  const { minStep, maxStep } = computePatrolStepRange(trackWidth)
  if (trackWidth < PATROL_TRACK_MIN_WIDTH || maxStep <= 0) {
    return {
      direction: input.direction,
      step: 0,
      minStep,
      maxStep,
      targetX: Math.min(maxX, Math.max(minX, x)),
      tooNarrow: true,
      switchedDirection: false,
    }
  }
  const { distToLeft, distToRight } = computePatrolDistances(x, minX, maxX)
  const remainingInDirection = input.direction === 1 ? distToRight : distToLeft
  let direction = input.direction
  let switchedDirection = false
  if (remainingInDirection < PATROL_MIN_REMAIN_BEFORE_OUTING) {
    const preferred: WalkFacing = distToRight >= distToLeft ? 1 : -1
    if (preferred !== direction) {
      direction = preferred
      switchedDirection = true
    }
  }
  const step = pickPatrolStep(trackWidth, input.random)
  const rawTarget = direction === 1 ? x + step : x - step
  const targetX = Math.min(maxX, Math.max(minX, rawTarget))
  return { direction, step, minStep, maxStep, targetX, tooNarrow: false, switchedDirection }
}

/** 精确触边判定：右向贴 maxX-2 以内 → 右转左；左向贴 minX+2 以内 → 左转右。 */
export function patrolBoundaryTurnKind(
  x: number,
  direction: WalkFacing,
  minX: number,
  maxX: number,
  epsilon = PATROL_TURN_EPSILON,
): XiaoxiPatrolTurnKind | null {
  if (direction === 1 && x >= maxX - epsilon) return 'rightToLeft'
  if (direction === -1 && x <= minX + epsilon) return 'leftToRight'
  return null
}

export interface PatrolTimedFrameSample {
  frame: string
  index: number
  elapsedInFrameMs: number
  remainingInFrameMs: number
  totalMs: number
  elapsedMs: number
  progress: number
  finished: boolean
}

/** 循环序列按累计毫秒取样（每帧可独立设置 ms）。 */
export function samplePatrolLoop(frames: readonly XiaoxiPatrolTimedFrame[], elapsedMs: number): PatrolTimedFrameSample {
  const safeFrames = frames.length ? frames : [{ frame: 'idle', ms: 1 }]
  const totalMs = Math.max(1, xiaoXiPatrolSegmentDurationMs(safeFrames))
  const rawElapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0
  const local = ((rawElapsed % totalMs) + totalMs) % totalMs
  let cursor = 0
  for (let index = 0; index < safeFrames.length; index++) {
    const entry = safeFrames[index]!
    const duration = Math.max(0, entry.ms)
    const end = cursor + duration
    if (local < end || index === safeFrames.length - 1) {
      const elapsedInFrame = Math.max(0, Math.min(duration, local - cursor))
      return {
        frame: entry.frame,
        index,
        elapsedInFrameMs: elapsedInFrame,
        remainingInFrameMs: Math.max(0, duration - elapsedInFrame),
        totalMs,
        elapsedMs: local,
        progress: local / totalMs,
        finished: false,
      }
    }
    cursor = end
  }
  return {
    frame: safeFrames[safeFrames.length - 1]!.frame,
    index: safeFrames.length - 1,
    elapsedInFrameMs: 0,
    remainingInFrameMs: 0,
    totalMs,
    elapsedMs: local,
    progress: local / totalMs,
    finished: false,
  }
}

/** 转身序列按累计毫秒取样；elapsed >= total 时 finished=true 并停在末帧。 */
export function samplePatrolTurn(frames: readonly XiaoxiPatrolTimedFrame[], elapsedMs: number): PatrolTimedFrameSample {
  const safeFrames = frames.length ? frames : [{ frame: 'idle', ms: 1 }]
  const totalMs = Math.max(1, xiaoXiPatrolSegmentDurationMs(safeFrames))
  const rawElapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0
  const clamped = Math.min(rawElapsed, totalMs)
  const finished = rawElapsed >= totalMs
  let cursor = 0
  for (let index = 0; index < safeFrames.length; index++) {
    const entry = safeFrames[index]!
    const duration = Math.max(0, entry.ms)
    const end = cursor + duration
    if (clamped < end || index === safeFrames.length - 1) {
      const elapsedInFrame = Math.max(0, Math.min(duration, clamped - cursor))
      return {
        frame: entry.frame,
        index,
        elapsedInFrameMs: elapsedInFrame,
        remainingInFrameMs: Math.max(0, duration - elapsedInFrame),
        totalMs,
        elapsedMs: clamped,
        progress: clamped / totalMs,
        finished,
      }
    }
    cursor = end
  }
  return {
    frame: safeFrames[safeFrames.length - 1]!.frame,
    index: safeFrames.length - 1,
    elapsedInFrameMs: 0,
    remainingInFrameMs: 0,
    totalMs,
    elapsedMs: clamped,
    progress: clamped / totalMs,
    finished,
  }
}

export function patrolLoopForFacing(direction: WalkFacing): readonly XiaoxiPatrolTimedFrame[] {
  return direction === 1 ? XIAOXI_PATROL_SEQUENCE.walkRightLoop : XIAOXI_PATROL_SEQUENCE.walkLeftLoop
}

export function patrolBoundaryTurnSequence(kind: XiaoxiPatrolTurnKind): readonly XiaoxiPatrolTimedFrame[] {
  return kind === 'rightToLeft'
    ? XIAOXI_PATROL_SEQUENCE.turnRightToLeft
    : XIAOXI_PATROL_SEQUENCE.turnLeftToRight
}

export function patrolGentleTurnSequence(kind: XiaoxiPatrolTurnKind): readonly XiaoxiPatrolTimedFrame[] {
  return kind === 'rightToLeft'
    ? XIAOXI_PATROL_GENTLE_TURN.rightToLeft
    : XIAOXI_PATROL_GENTLE_TURN.leftToRight
}

// ---------------------------------------------------------------------------
// WalkController
// ---------------------------------------------------------------------------

export interface WalkStepOptions {
  /** 连续走完整条轨道。桌宠自动和手动散步均启用。 */
  fullPatrol?: boolean
  bounds?: WalkBounds
  /** 基础行走速度；控制器钳制到 92–110 px/s（默认 100）；帧间隔独立为 100ms/帧、不受速度影响。 */
  speed?: number
  /** 可选倍率（如慢跑/冲刺）：仅按调用方传入值相乘。 */
  speedMultiplier?: number
  /** false 时立即停步并保留当前合法坐标（悬停/拖拽/菜单/抽屉/edgeTab/休息/页面隐藏）。 */
  active?: boolean
  /** prefers-reduced-motion：跳过碰边/转身动画，直接切静态朝向且不主动位移。 */
  reducedMotion?: boolean
  // 以下为旧调用兼容保留，不参与新巡逻时序：
  desiredDirection?: WalkFacing | null
}

export interface WalkControllerOptions {
  x: number
  y: number
  facing?: WalkFacing
  bounds?: WalkBounds
  speed?: number
  patrolIdleMs?: number
  /** 散步单帧间隔（ms），默认 100；运行时钳制在 [PATROL_WALK_FRAME_MIN_MS, PATROL_WALK_FRAME_MAX_MS]。 */
  walkFrameMs?: number
  random?: () => number
  // 以下为旧调用兼容保留：
  cycle?: WalkCycle
  turnHoldMs?: number
  turnCooldownMs?: number
  directionSustainMs?: number
  edgeHysteresisPx?: number
}

export interface WalkSnapshot {
  x: number
  y: number
  facing: WalkFacing
  vx: number
  state: WalkMotionState
  turning: boolean
  gentleTurn: boolean
  turnKind: XiaoxiPatrolTurnKind | null
  turnStageIndex: number
  turnStageRemainingMs: number
  /** 当前转身阶段内部进度 0..1（驱动 bump_brake 压扁 / bump_pivot 小跳微弹性）。 */
  turnStageProgress: number
  turnRemainingMs: number
  turnProgress: number
  phase: number
  /** 当前一次散步（walk 状态）内累计真实位移（px），仅用于诊断；不参与换帧。 */
  distanceAccumulated: number
  /** 当前实际速度 / 基础速度（0..1；起步加速与接近边界减速时为小数，用于诊断采样）。 */
  speedFactor: number
  /** 独立巡逻状态：IDLE / WALK_LEFT / WALK_RIGHT / BUMP_TURN_LEFT / BUMP_TURN_RIGHT。 */
  patrolStateId: PetPatrolStateId
  /** 当前状态帧累加器（ms）：状态切换时归零。 */
  walkElapsedMs: number
  /** 当前帧在帧间隔内已播放时长（ms）。 */
  walkFrameElapsedMs: number
  /** 当前散步帧间隔（ms，默认 100，已钳制到安全区间）。 */
  walkFrameMs: number
  frameIndex: number
  frameKey: string
  cycleLength: number
  targetX: number | null
  stepDistance: number
  idleRemainingMs: number
  minX: number
  maxX: number
  trackWidth: number
  distToLeft: number
  distToRight: number
  speed: number
  paused: boolean
}

export class WalkController {
  private posX: number
  private posY: number
  private currentFacing: WalkFacing
  private motion: WalkMotionState = 'idle'
  private currentVx = 0
  private target: number | null = null
  private stepDistance = 0
  /** 起步 ease-out 已进行时间（0..180ms）；每次重新规划出发归零。 */
  private walkAccelMs = 0
  /** 当前一次 walk 状态内累计位移（px），仅用于诊断/调试快照，不参与换帧。 */
  private walkLegDistance = 0
  /** 独立巡逻动画状态机：状态切换时自动把 elapsed/frameIndex 归零；散步帧只按 dt 累加，默认 100ms/帧。 */
  private patrolClock: PetPatrolStateMachine
  private turnElapsedMs = 0
  private turnKind: XiaoxiPatrolTurnKind | null = null
  private gentleTurn = false
  private idleRemainingMs = 0
  private trackMinX = 0
  private trackMaxX = 0
  private trackWidth = 0
  private lastSpeed = DEFAULT_PATROL_SPEED
  private pausedFlag = false
  private fullPatrol = false
  private boundsInitialized = false
  private readonly baseSpeed?: number
  private readonly patrolIdleMs: number
  private readonly random: () => number

  constructor(options: WalkControllerOptions) {
    this.posX = Number.isFinite(options.x) ? options.x : 0
    this.posY = Number.isFinite(options.y) ? options.y : 0
    this.currentFacing = options.facing === -1 ? -1 : 1
    this.baseSpeed = typeof options.speed === 'number' && Number.isFinite(options.speed) ? options.speed : undefined
    this.patrolIdleMs = Math.max(0, options.patrolIdleMs ?? DEFAULT_PATROL_IDLE_MS)
    this.random = options.random ?? Math.random
    this.patrolClock = new PetPatrolStateMachine({ walkFrameMs: clampPetPatrolWalkFrameMs(options.walkFrameMs) })
    this.lastSpeed = this.clampBaseSpeed(this.baseSpeed ?? DEFAULT_PATROL_SPEED)
    if (options.bounds) this.applyBounds(options.bounds)
  }

  /** 运行时配置散步帧间隔（ms）；自动钳制到安全区间 [80, 200]ms。 */
  setWalkFrameMs(value: number): void {
    this.patrolClock.setWalkFrameMs(value)
  }

  /** 当前散步帧间隔（ms，已钳制）。 */
  get walkFrameMs(): number {
    return this.patrolClock.frameMs
  }

  private clampBaseSpeed(value: number): number {
    if (!Number.isFinite(value)) return DEFAULT_PATROL_SPEED
    return Math.min(PATROL_SPEED_MAX, Math.max(PATROL_SPEED_MIN, value))
  }

  private resolveSpeed(options: WalkStepOptions): number {
    const base = this.clampBaseSpeed(options.speed ?? this.baseSpeed ?? DEFAULT_PATROL_SPEED)
    const rawMultiplier = options.speedMultiplier ?? 1
    const multiplier = Number.isFinite(rawMultiplier) ? Math.min(2, Math.max(0.25, rawMultiplier)) : 1
    return this.clampBaseSpeed(base * multiplier)
  }

  private applyBounds(bounds: WalkBounds): void {
    const rawLeft = Number.isFinite(bounds.left) ? bounds.left : 0
    const rawRight = Number.isFinite(bounds.right) ? Math.max(rawLeft, bounds.right) : rawLeft
    const rawY = Number.isFinite(bounds.y) ? bounds.y : this.posY
    this.trackMinX = Math.min(rawLeft, rawRight)
    this.trackMaxX = Math.max(rawLeft, rawRight)
    this.trackWidth = Math.max(0, this.trackMaxX - this.trackMinX)
    this.posX = Math.min(this.trackMaxX, Math.max(this.trackMinX, this.posX))
    if (this.target !== null) {
      this.target = this.fullPatrol
        ? this.edgeTarget()
        : Math.min(this.trackMaxX, Math.max(this.trackMinX, this.target))
    }
    this.posY = rawY
    this.boundsInitialized = true
  }

  private currentTurnSequence(): readonly XiaoxiPatrolTimedFrame[] {
    if (!this.turnKind) return []
    return this.gentleTurn
      ? patrolGentleTurnSequence(this.turnKind)
      : patrolBoundaryTurnSequence(this.turnKind)
  }

  private resetWalkGait(): void {
    this.walkAccelMs = 0
    this.walkLegDistance = 0
    this.patrolClock.reset()
  }

  /**
   * 按独立时间时钟推进散步帧：dt 已在 step() 中钳制到 ≤50ms，帧间隔默认 100ms，
   * 因此单步最多推进 1 帧；位移由 simulateWalk 连续积分，不参与换帧。
   */
  private advanceWalkClock(dtMs: number): void {
    if (this.motion !== 'walk') return
    const loop = patrolLoopForFacing(this.currentFacing)
    this.patrolClock.advanceWalk(dtMs, loop.length)
  }

  private pauseInternal(): void {
    this.motion = 'idle'
    this.currentVx = 0
    this.target = null
    this.stepDistance = 0
    this.patrolClock.enter(PET_PATROL_STATES.IDLE)
    this.resetWalkGait()
    this.turnElapsedMs = 0
    this.turnKind = null
    this.gentleTurn = false
    this.idleRemainingMs = 0
    this.pausedFlag = true
  }

  private beginBoundaryTurn(kind: XiaoxiPatrolTurnKind): void {
    // 进入独立 BUMP_TURN_* 状态：立即把散步时钟 elapsed/frameIndex 归零并停止反向滑行。
    this.patrolClock.enter(xiaoXiPatrolBumpTurnStateForKind(kind))
    this.motion = 'turn'
    this.turnKind = kind
    this.gentleTurn = false
    this.turnElapsedMs = 0
    this.currentVx = 0
    this.target = null
    this.stepDistance = 0
    this.resetWalkGait()
    this.idleRemainingMs = 0
    this.pausedFlag = false
  }

  private beginGentleTurn(kind: XiaoxiPatrolTurnKind): void {
    // 驻留后的温和转身同样进入 BUMP_TURN_* 转身状态（帧区间只含 turn_front/turn_*，不混入散步循环）。
    this.patrolClock.enter(xiaoXiPatrolBumpTurnStateForKind(kind))
    this.motion = 'turn'
    this.turnKind = kind
    this.gentleTurn = true
    this.turnElapsedMs = 0
    this.currentVx = 0
    this.target = null
    this.stepDistance = 0
    this.resetWalkGait()
    this.idleRemainingMs = 0
    this.pausedFlag = false
  }

  private edgeTarget(): number {
    return this.currentFacing > 0 ? this.trackMaxX : this.trackMinX
  }

  private planNewOuting(speed: number): boolean {
    if (this.trackWidth < PATROL_TRACK_MIN_WIDTH) {
      this.pauseInternal()
      return false
    }
    const previousFacing = this.currentFacing
    if (this.fullPatrol) {
      // 悬停或拖拽后即使只剩几像素，也要先走完再掉头。
      this.target = this.edgeTarget()
      this.stepDistance = Math.abs(this.target - this.posX)
    } else {
      const plan = planPatrolTarget({
        x: this.posX,
        direction: this.currentFacing,
        minX: this.trackMinX,
        maxX: this.trackMaxX,
        trackWidth: this.trackWidth,
        random: this.random,
      })
      this.currentFacing = plan.direction
      this.target = plan.targetX
      this.stepDistance = plan.step
    }
    this.motion = 'walk'
    // 进入独立 WALK_LEFT / WALK_RIGHT 状态：从第 0 帧、elapsed=0 起步，绝不继承转身/上一段散步相位。
    this.patrolClock.enter(xiaoXiPatrolStateForFacing(this.currentFacing))
    this.resetWalkGait()
    this.turnElapsedMs = 0
    this.turnKind = null
    this.gentleTurn = false
    this.idleRemainingMs = 0
    this.currentVx = this.fullPatrol ? speed * this.currentFacing : 0
    this.pausedFlag = false
    return previousFacing !== this.currentFacing
  }

  private isWalkingState(): boolean {
    return this.motion === 'walk'
  }

  private simulateWalk(dtMs: number, speed: number): void {
    if (this.motion !== 'walk') return
    if (this.fullPatrol) {
      const edge = this.edgeTarget()
      const remaining = Math.abs(edge - this.posX)
      const distance = speed * dtMs / 1000
      if (distance + 1e-9 >= remaining) {
        this.posX = edge
        this.beginBoundaryTurn(this.currentFacing === 1 ? 'rightToLeft' : 'leftToRight')
        // 将本次刷新中触边后剩余的时间计入刹停，避免每次转身累积延迟。
        this.turnElapsedMs = Math.max(0, dtMs - remaining * 1000 / speed)
      } else {
        this.currentVx = this.currentFacing * speed
        this.posX += this.currentFacing * distance
        this.walkLegDistance += distance
        this.advanceWalkClock(dtMs)
      }
      return
    }
    const boundary = patrolBoundaryTurnKind(this.posX, this.currentFacing, this.trackMinX, this.trackMaxX)
    if (boundary) {
      this.posX = boundary === 'rightToLeft' ? this.trackMaxX : this.trackMinX
      this.beginBoundaryTurn(boundary)
      return
    }
    if (this.target === null) {
      this.planNewOuting(speed)
      if (!this.isWalkingState()) return
    }
    const target = this.target!
    const distance = Math.max(0, Math.abs(target - this.posX))
    const isBoundaryTarget = this.currentFacing === 1
      ? target >= this.trackMaxX - PATROL_TURN_EPSILON
      : target <= this.trackMinX + PATROL_TURN_EPSILON
    const approachKind: 'boundary' | 'target' = isBoundaryTarget ? 'boundary' : 'target'
    const boundaryRemaining = this.currentFacing === 1
      ? Math.max(0, this.trackMaxX - this.posX)
      : Math.max(0, this.posX - this.trackMinX)
    const stopDistance = isBoundaryTarget ? Math.min(distance, boundaryRemaining) : distance
    const approachFactor = patrolApproachSpeedFactor(stopDistance, approachKind)

    // 所有位移都在本次 rAF dt（已钳制 <=50ms）内推进；起步加速曲线用分片精确积分，帧率无关。
    const accelFrom = this.walkAccelMs
    const elapsedTo = accelFrom + dtMs
    const accelTo = Math.min(PATROL_START_ACCEL_MS, elapsedTo)
    const rawMove = patrolStartSliceDistancePx(speed, accelFrom, elapsedTo)
    const maxMove = rawMove * approachFactor

    if (maxMove < distance) {
      const moved = maxMove
      this.posX += this.currentFacing * moved
      this.walkAccelMs = accelTo
      this.walkLegDistance += moved
      // 动画帧只按独立 dt 时钟推进，与本次位移像素数无关。
      this.advanceWalkClock(dtMs)
      const afterDistance = Math.max(0, distance - moved)
      const afterBoundaryRemaining = Math.max(0, boundaryRemaining - moved)
      const afterApproach = patrolApproachSpeedFactor(
        isBoundaryTarget ? Math.min(afterDistance, afterBoundaryRemaining) : afterDistance,
        approachKind,
      )
      this.currentVx = this.currentFacing * speed * patrolStartSpeedFactor(accelTo) * afterApproach
      const hit = patrolBoundaryTurnKind(this.posX, this.currentFacing, this.trackMinX, this.trackMaxX)
      if (hit) {
        this.posX = this.edgeTarget()
        this.beginBoundaryTurn(hit)
        return
      }
      return
    }

    // 本帧到达目标：只推进剩余真实距离，避免过冲；触边则立即进入 bump_brake。
    this.posX = target
    this.walkAccelMs = accelTo
    this.walkLegDistance += distance
    this.advanceWalkClock(dtMs)
    const hitBoundary: XiaoxiPatrolTurnKind | null = isBoundaryTarget
      ? (this.currentFacing === 1 ? 'rightToLeft' : 'leftToRight')
      : null
    if (hitBoundary) {
      this.posX = hitBoundary === 'rightToLeft' ? this.trackMaxX : this.trackMinX
      this.beginBoundaryTurn(hitBoundary)
      return
    }
    // 非边界到达 targetX：不播碰边刹停帧，极低速收尾后静默驻留；状态切回 IDLE 并复位帧累加器。
    this.motion = 'idle'
    this.patrolClock.enter(PET_PATROL_STATES.IDLE)
    this.resetWalkGait()
    this.currentVx = 0
    this.idleRemainingMs = this.patrolIdleMs
    this.stepDistance = 0
  }

  step(deltaMs: number, options: WalkStepOptions = {}): WalkSnapshot {
    if (options.fullPatrol !== undefined && options.fullPatrol !== this.fullPatrol) {
      this.fullPatrol = options.fullPatrol
      if (this.motion !== 'turn') this.pauseInternal()
    }
    // 统一 dt 钳制（0.05s = 50ms）：后台切回/大间隔时单步最多推进 50ms，不会跨多帧或位移瞬移。
    const dt = clampPetDeltaMs(deltaMs, PATROL_MAX_DELTA_MS)
    if (options.bounds) this.applyBounds(options.bounds)
    const speed = this.resolveSpeed(options)
    this.lastSpeed = speed

    if (options.reducedMotion) {
      if (this.motion === 'turn' && this.turnKind) {
        const nextFacing: WalkFacing = this.turnKind === 'rightToLeft' ? -1 : 1
        this.currentFacing = nextFacing
      }
      this.pauseInternal()
      return this.snapshot()
    }

    const trackTooNarrow = this.trackWidth < PATROL_TRACK_MIN_WIDTH
    if (options.active === false || trackTooNarrow) {
      this.pauseInternal()
      return this.snapshot()
    }

    this.pausedFlag = false
    if (dt <= 0) return this.snapshot()

    if (this.motion === 'turn') {
      const sequence = this.currentTurnSequence()
      const total = Math.max(1, xiaoXiPatrolSegmentDurationMs(sequence))
      if (this.turnElapsedMs + dt < total - 1e-7) {
        this.turnElapsedMs += dt
        this.currentVx = 0
        return this.snapshot()
      }
      const kind = this.turnKind
      // 转身在本次 dt 内提前结束的那部分时间（>0 时最多为一个 rAF 帧长）：结转给下一段散步，
      // 避免每次转身丢掉零头造成行走帧相位逐步滞后（GIF 等固定帧延迟下为严格 540ms → 100ms 网格）。
      const remaining = Math.max(0, total - this.turnElapsedMs)
      const leftover = Math.max(0, dt - remaining)
      this.turnElapsedMs = total
      // 转身完全结束才翻转朝向/速度符号；转身期间 x 固定、vx=0，绝不反向滑行。
      this.currentFacing = kind === 'rightToLeft' ? -1 : 1
      this.motion = 'idle'
      this.turnKind = null
      this.gentleTurn = false
      this.turnElapsedMs = 0
      this.currentVx = 0
      this.patrolClock.enter(PET_PATROL_STATES.IDLE)
      this.planNewOuting(speed)
      if (leftover > 1e-6 && this.isWalkingState()) this.simulateWalk(leftover, speed)
      return this.snapshot()
    }

    if (this.motion === 'idle') {
      if (this.idleRemainingMs > 0) {
        this.idleRemainingMs = Math.max(0, this.idleRemainingMs - dt)
        this.currentVx = 0
        if (this.idleRemainingMs > 0) return this.snapshot()
        const reverse = this.random() >= 0.5
        if (reverse) {
          const kind: XiaoxiPatrolTurnKind = this.currentFacing === 1 ? 'rightToLeft' : 'leftToRight'
          this.beginGentleTurn(kind)
          return this.snapshot()
        }
        this.planNewOuting(speed)
        return this.snapshot()
      }
      // 连续模式严格触边，短途模式沿用原有容差。
      const boundary = patrolBoundaryTurnKind(this.posX, this.currentFacing, this.trackMinX, this.trackMaxX, this.fullPatrol ? 0 : PATROL_TURN_EPSILON)
      if (boundary) {
        this.posX = boundary === 'rightToLeft' ? this.trackMaxX : this.trackMinX
        this.beginBoundaryTurn(boundary)
        return this.snapshot()
      }
      this.planNewOuting(speed)
      if (!this.isWalkingState()) return this.snapshot()
    }

    if (this.motion === 'walk') this.simulateWalk(dt, speed)
    return this.snapshot()
  }

  pause(): WalkSnapshot {
    this.pauseInternal()
    return this.snapshot()
  }

  /** 更新轨道（resize/侧栏/缩放/拖拽结束恢复）：立即把 x 钳制进 [minX,maxX]；轨道过窄退回 idle。 */
  setBounds(bounds: WalkBounds): WalkSnapshot {
    this.applyBounds(bounds)
    if (this.trackWidth < PATROL_TRACK_MIN_WIDTH) this.pauseInternal()
    return this.snapshot()
  }

  setPosition(x: number, y: number, facing?: WalkFacing): WalkSnapshot {
    const nextX = Number.isFinite(x) ? x : this.posX
    const nextY = Number.isFinite(y) ? y : this.posY
    this.posX = this.boundsInitialized
      ? Math.min(this.trackMaxX, Math.max(this.trackMinX, nextX))
      : nextX
    this.posY = nextY
    if (facing === 1 || facing === -1) this.currentFacing = facing
    this.pauseInternal()
    return this.snapshot()
  }

  snapshot(): WalkSnapshot {
    const distances = computePatrolDistances(this.posX, this.trackMinX, this.trackMaxX)
    let frameKey = 'idle'
    let frameIndex = 0
    let cycleLength = 1
    let phase = 0
    let turnStageIndex = 0
    let turnStageRemainingMs = 0
    let turnStageProgress = 0
    let turnRemainingMs = 0
    let turnProgress = 0
    let distanceAccumulated = 0
    let speedFactor = 0
    let patrolStateId: PetPatrolStateId = PET_PATROL_STATES.IDLE
    let walkElapsedMs = 0
    let walkFrameElapsedMs = 0
    const walkFrameMs = this.patrolClock.frameMs
    if (this.motion === 'walk') {
      const loop = patrolLoopForFacing(this.currentFacing)
      const clock = this.patrolClock.snapshot()
      const beat = ((clock.frameIndex % loop.length) + loop.length) % loop.length
      const entry = loop[beat] ?? loop[0]
      frameKey = entry?.frame ?? 'idle'
      frameIndex = beat
      cycleLength = loop.length
      patrolStateId = xiaoXiPatrolStateForFacing(this.currentFacing)
      walkElapsedMs = clock.elapsedMs
      walkFrameElapsedMs = clock.frameElapsedMs
      distanceAccumulated = Math.max(0, this.walkLegDistance)
      // 相位 = (当前帧 + 帧内时间进度) / 循环拍数，供旧渲染回退与诊断使用；只由时间决定，不由位移决定。
      phase = (beat + Math.min(1, clock.frameElapsedMs / Math.max(1, clock.frameMs))) / Math.max(1, loop.length)
      speedFactor = this.lastSpeed > 0 ? Math.min(1, Math.abs(this.currentVx) / this.lastSpeed) : 0
    } else if (this.motion === 'turn') {
      const sequence = this.currentTurnSequence()
      const sample = samplePatrolTurn(sequence, this.turnElapsedMs)
      frameKey = sample.frame
      frameIndex = sample.index
      cycleLength = sequence.length
      patrolStateId = this.patrolClock.state
      if (patrolStateId === PET_PATROL_STATES.IDLE && this.turnKind) {
        patrolStateId = xiaoXiPatrolBumpTurnStateForKind(this.turnKind)
      }
      walkElapsedMs = this.patrolClock.elapsedMs
      walkFrameElapsedMs = 0
      turnStageIndex = sample.index
      turnStageRemainingMs = sample.remainingInFrameMs
      turnRemainingMs = Math.max(0, sample.totalMs - sample.elapsedMs)
      turnProgress = sample.progress
      const stageDuration = Math.max(0, sequence[sample.index]?.ms ?? 0)
      turnStageProgress = stageDuration > 0
        ? Math.max(0, Math.min(1, sample.elapsedInFrameMs / stageDuration))
        : 1
    }
    return {
      x: this.posX,
      y: this.posY,
      facing: this.currentFacing,
      vx: this.motion === 'walk' ? this.currentVx : 0,
      state: this.motion,
      turning: this.motion === 'turn',
      gentleTurn: this.gentleTurn,
      turnKind: this.motion === 'turn' ? this.turnKind : null,
      turnStageIndex,
      turnStageRemainingMs,
      turnStageProgress,
      turnRemainingMs,
      turnProgress,
      phase,
      distanceAccumulated,
      speedFactor,
      patrolStateId,
      walkElapsedMs,
      walkFrameElapsedMs,
      walkFrameMs,
      frameIndex,
      frameKey,
      cycleLength,
      targetX: this.motion === 'walk' ? this.target : null,
      stepDistance: this.motion === 'walk' ? this.stepDistance : 0,
      idleRemainingMs: this.motion === 'idle' ? this.idleRemainingMs : 0,
      minX: this.trackMinX,
      maxX: this.trackMaxX,
      trackWidth: this.trackWidth,
      distToLeft: distances.distToLeft,
      distToRight: distances.distToRight,
      speed: this.lastSpeed,
      paused: this.pausedFlag,
    }
  }
}
