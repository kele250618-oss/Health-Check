/**
 * 小析桌宠散步控制器（纯 TS，不依赖 Vue/DOM，可在 Web 桌宠与小程序复用）。
 *
 * 设计要点：
 * 1. 朝向与位移解耦：facing 只由转向状态机改变，位移速度 vx 永远等于 facing * speed；
 *    绝不在逐帧推进时根据目标误差/边界比较直接翻转 facing。
 * 2. 转向防抖与滞回：外部方向诉求需连续保持 >= 150ms 才进入转向缓冲；
 *    到达左右安全边界先进入 turn 缓冲（240ms）并受 800ms 翻面冷却约束。
 * 3. 步态与相位闭环：WalkCycle 显式持有可用帧数组，只循环同朝向帧，不混入正面转向帧；
 *    相位 phi ∈ [0, 1) 仅由 rAF 时间累加器推进，不随组件重渲染重置。
 * 4. 边缘巡逻与停步：到达边界先 vx=0 停在边界，缓冲结束再反向；暂停/拖拽/聊天/思考时
 *    立即停止位移并清空步态累加器（phase=0、frame=首帧），恢复后从 Contact 重新起步。
 * 5. 脚底基线：y 始终锁定在轨道 groundY，不做垂直平移，避免脚底上下跳。
 *
 * 关于用户补充的 24 帧走路参考图（工作区未提供原图文件时仅使用拓扑常量，不猜测图片内容）：
 *   01–07 朝右，08–12 转向正面，13–24 朝左。
 *   因此右向循环只取 01–07，左向循环只取 13–24，转向缓冲只取 08–12；
 *   三个集合互斥，禁止把 08–12 混入左右循环或把 07 与 13 直接首尾硬拼。
 */

export type WalkFacing = 1 | -1
export type WalkMotionState = 'idle' | 'walk' | 'turn'

export interface WalkBounds {
  left: number
  right: number
  /** 脚底安全基线 y；整个步态期间保持常量。 */
  y: number
}

export interface WalkFrameSet {
  /** 朝右帧（参考图 01–07 / 当前 4 帧图集 walk_1..4）。 */
  right: readonly string[]
  /** 朝左帧（参考图 13–24；当前图集可镜像同组帧）。 */
  left: readonly string[]
  /** 转向正面过渡帧（参考图 08–12）；只在 turn 缓冲播放，不进入循环。 */
  turn: readonly string[]
}

export interface WalkCycleOptions {
  frames?: Partial<WalkFrameSet>
  /** 每帧步进时长（ms）；默认 180ms，4 帧闭环 = 720ms，适配现有图集与测试节奏。 */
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

/** 当前 32 姿态图集 / 64 帧回退动作中的 4 帧行走循环（同一朝向，不混入 idle/转向帧）。 */
export const DEFAULT_WALK_FRAME_SET: WalkFrameSet = {
  right: ['walk_1', 'walk_2', 'walk_3', 'walk_4'],
  left: ['walk_1', 'walk_2', 'walk_3', 'walk_4'],
  turn: ['idle'],
}

/**
 * 24 帧走路参考图的显式索引拓扑（0-based，按行/编号顺序 01..24）。
 * - right: 01–07 -> 0..6
 * - turn:  08–12 -> 7..11（正面转向，仅用于过渡）
 * - left:  13–24 -> 12..23（朝左，完整保留 12 帧）
 */
export const XIAO_XI_WALK24_TOPOLOGY = {
  totalFrames: 24,
  right: [0, 1, 2, 3, 4, 5, 6],
  turn: [7, 8, 9, 10, 11],
  left: [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23],
} as const

/** 将 24 帧参考图索引映射为稳定帧键（walk24_01..walk24_24），可直接接入 sprite sheet/CSS。 */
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

/**
 * 独立步态循环控制器：显式帧数组 + 固定帧率相位推进。
 */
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

  /** 更换循环帧组；清空累加器，避免换装/换图集时从旧相位续播。 */
  setFrames(frames: Partial<WalkFrameSet>): void {
    this.frameSets = {
      right: [...(frames.right ?? this.frameSets.right)],
      left: [...(frames.left ?? this.frameSets.left)],
      turn: [...(frames.turn ?? this.frameSets.turn)],
    }
    this.elapsedMs = 0
  }

  /** 开始/恢复步态累加器；朝向变化时从 Contact 首帧重新起步。 */
  start(facing?: WalkFacing): void {
    if (facing && facing !== this.lastFacing) {
      this.lastFacing = facing
      this.elapsedMs = 0
    }
    this.playing = true
  }

  /** 清空相位（停步、暂停、拖拽中断时调用，保证无残余步频）。 */
  reset(): void {
    this.elapsedMs = 0
  }

  stop(): void {
    this.playing = false
    this.elapsedMs = 0
  }

  /** 仅推进累加器；state !== 'walk' 时不累加相位。 */
  advance(deltaMs: number, facing: WalkFacing, state: WalkMotionState = 'walk'): WalkCycleSnapshot {
    if (state !== 'walk' || !this.playing) return this.snapshot(facing)
    if (facing !== this.lastFacing) {
      this.lastFacing = facing
      this.elapsedMs = 0
    }
    this.elapsedMs += Math.max(0, Number.isFinite(deltaMs) ? deltaMs : 0)
    return this.snapshot(facing)
  }

  /** 转向缓冲帧：按 turnElapsed / turnHoldMs 均匀取样，不改变行走循环相位。 */
  turnFrame(progress: number): string {
    const frames = this.frameSets.turn.length ? this.frameSets.turn : ['idle']
    const clamped = Math.max(0, Math.min(0.999999, Number.isFinite(progress) ? progress : 0))
    return frames[Math.floor(clamped * frames.length)] ?? frames[0]
  }

  snapshot(facing: WalkFacing = this.lastFacing): WalkCycleSnapshot {
    const frames = (facing === 1 ? this.frameSets.right : this.frameSets.left)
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

export interface WalkControllerOptions {
  x: number
  y: number
  facing?: WalkFacing
  cycle?: WalkCycle
  /** 到达边界后的停步缓冲（ms）。 */
  turnHoldMs?: number
  /** 两次翻面之间的最小冷却（ms），防止窄轨道每秒来回掉头。 */
  turnCooldownMs?: number
  /** 外部方向诉求持续一致达到该时长才允许转向（ms）。 */
  directionSustainMs?: number
  /** 距目标方向边界的最小滞回距离（px），贴边时忽略反向诉求。 */
  edgeHysteresisPx?: number
}

export interface WalkStepOptions {
  bounds: WalkBounds
  speed: number
  speedMultiplier?: number
  /** 可选外部移动方向诉求（来自速度方向/目标）；必须持续 >= 150ms 才会触发转向。 */
  desiredDirection?: WalkFacing | null
  /** false 表示进入 chat / thinking / drag 等暂停态；会立刻停步并清空相位。 */
  active?: boolean
}

export interface WalkControllerSnapshot {
  x: number
  y: number
  facing: WalkFacing
  vx: number
  state: WalkMotionState
  turning: boolean
  phase: number
  frameIndex: number
  frameKey: string
  cycleLength: number
  turnProgress: number
}

export interface WalkStepResult extends WalkControllerSnapshot {
  facedChanged: boolean
  startedTurn: boolean
  finishedTurn: boolean
  paused: boolean
}

/**
 * WalkController：负责巡逻位移、边缘缓冲、转向防抖与朝向锁定。
 * - 位移方向 = facing；朝向只在 turn 缓冲完成（或显式 setPosition）时更新；
 * - 每次 step 的 y 都锁定为 bounds.y（脚底基线不上下跳）。
 */
export class WalkController {
  private posX: number
  private posY: number
  private currentFacing: WalkFacing
  private motion: WalkMotionState = 'idle'
  private currentVx = 0
  private turnElapsedMs = 0
  private clockMs = 0
  private lastFlipAtMs = Number.NEGATIVE_INFINITY
  private candidateFacing: WalkFacing | null = null
  private candidateMs = 0
  private readonly turnHoldMs: number
  private readonly turnCooldownMs: number
  private readonly directionSustainMs: number
  private readonly edgeHysteresisPx: number
  private readonly cycle: WalkCycle

  constructor(options: WalkControllerOptions) {
    this.posX = Number.isFinite(options.x) ? options.x : 0
    this.posY = Number.isFinite(options.y) ? options.y : 0
    this.currentFacing = options.facing ?? 1
    this.cycle = options.cycle ?? new WalkCycle()
    this.turnHoldMs = Math.max(0, options.turnHoldMs ?? 240)
    this.turnCooldownMs = Math.max(0, options.turnCooldownMs ?? 800)
    this.directionSustainMs = Math.max(0, options.directionSustainMs ?? 150)
    this.edgeHysteresisPx = Math.max(0, options.edgeHysteresisPx ?? 12)
  }

  get x(): number { return this.posX }
  get y(): number { return this.posY }
  get facing(): WalkFacing { return this.currentFacing }
  get state(): WalkMotionState { return this.motion }
  get vx(): number { return this.currentVx }

  snapshot(): WalkControllerSnapshot {
    const cycleSnap = this.cycle.snapshot(this.currentFacing)
    return {
      x: this.posX,
      y: this.posY,
      facing: this.currentFacing,
      vx: this.currentVx,
      state: this.motion,
      turning: this.motion === 'turn',
      phase: this.motion === 'walk' ? cycleSnap.phase : 0,
      frameIndex: this.motion === 'walk' ? cycleSnap.frameIndex : 0,
      frameKey: this.motion === 'walk'
        ? cycleSnap.frameKey
        : this.motion === 'turn'
          ? this.cycle.turnFrame(this.turnHoldMs > 0 ? this.turnElapsedMs / this.turnHoldMs : 1)
          : (this.currentFacing === 1 ? this.cycle.frames.right[0] : this.cycle.frames.left[0]) ?? 'idle',
      cycleLength: this.currentFacing === 1
        ? this.cycle.frames.right.length || 1
        : this.cycle.frames.left.length || 1,
      turnProgress: this.turnHoldMs > 0 ? Math.min(1, this.turnElapsedMs / this.turnHoldMs) : 1,
    }
  }

  /** 直接设置位置与朝向（锚点、拖拽落点、边界刷新后调用）；不会在刷新边界时自动翻面。 */
  setPosition(x: number, y: number, facing?: WalkFacing): WalkControllerSnapshot {
    this.posX = x
    this.posY = y
    if (facing) this.currentFacing = facing
    this.motion = 'idle'
    this.currentVx = 0
    this.turnElapsedMs = 0
    this.candidateFacing = null
    this.candidateMs = 0
    this.cycle.stop()
    return this.snapshot()
  }

  /** 刷新轨道边界：只钳制位置，不根据“相对边界距离”翻转 facing。 */
  setBounds(bounds: WalkBounds): WalkControllerSnapshot {
    const left = Math.min(bounds.left, bounds.right)
    const right = Math.max(bounds.left, bounds.right)
    this.posX = Math.min(Math.max(this.posX, left), right)
    this.posY = bounds.y
    return this.snapshot()
  }

  /**
   * 立即停步并清空步态累加器与转向候选（拖拽/聊天/思考/隐藏/悬停暂停时调用）。
   * 保留当前 facing，恢复时不会因缓存方向反复翻面。
   */
  pause(): WalkControllerSnapshot {
    this.motion = 'idle'
    this.currentVx = 0
    this.turnElapsedMs = 0
    this.candidateFacing = null
    this.candidateMs = 0
    this.cycle.stop()
    return this.snapshot()
  }

  private beginTurn(): void {
    this.motion = 'turn'
    this.currentVx = 0
    this.turnElapsedMs = 0
    this.candidateFacing = null
    this.candidateMs = 0
    this.cycle.stop()
  }

  private canTurnTo(direction: WalkFacing, bounds: WalkBounds): boolean {
    const left = Math.min(bounds.left, bounds.right)
    const right = Math.max(bounds.left, bounds.right)
    if (direction > 0) return this.posX < right - this.edgeHysteresisPx
    return this.posX > left + this.edgeHysteresisPx
  }

  private stepResult(
    extras: Partial<Pick<WalkStepResult, 'facedChanged' | 'startedTurn' | 'finishedTurn' | 'paused'>> = {},
  ): WalkStepResult {
    const snap = this.snapshot()
    return {
      ...snap,
      facedChanged: extras.facedChanged ?? false,
      startedTurn: extras.startedTurn ?? false,
      finishedTurn: extras.finishedTurn ?? false,
      paused: extras.paused ?? false,
    }
  }

  step(deltaMs: number, options: WalkStepOptions): WalkStepResult {
    const dt = Number.isFinite(deltaMs) ? Math.max(0, Math.min(100, deltaMs)) : 0
    const bounds: WalkBounds = {
      left: Math.min(options.bounds.left, options.bounds.right),
      right: Math.max(options.bounds.left, options.bounds.right),
      y: options.bounds.y,
    }
    // 脚底基线始终锁定轨道 y；先钳制水平位置，只钳位不改朝向。
    this.posX = Math.min(Math.max(this.posX, bounds.left), bounds.right)
    this.posY = bounds.y

    if (options.active === false) {
      const paused = this.pause()
      return { ...paused, facedChanged: false, startedTurn: false, finishedTurn: false, paused: true }
    }
    if (dt <= 0) return this.stepResult()

    this.clockMs += dt
    const multiplier = Math.min(2, Math.max(0.25, options.speedMultiplier ?? 1))
    const speed = Math.max(0, options.speed) * multiplier

    // 外部速度/方向诉求：必须持续一致 >= 150ms 且通过边缘滞回检查才触发转向；
    // 不会因为单帧位置误差或短暂方向抖动翻转 facing。
    const desired = options.desiredDirection ?? null
    if (desired && desired !== this.currentFacing && this.motion !== 'turn') {
      if (this.candidateFacing === desired) this.candidateMs += dt
      else {
        this.candidateFacing = desired
        this.candidateMs = dt
      }
      if (this.candidateMs >= this.directionSustainMs && this.canTurnTo(desired, bounds)) {
        this.beginTurn()
        return this.stepResult({ startedTurn: true })
      }
    } else if (desired === this.currentFacing || desired === null) {
      // 诉求与当前朝向一致（或没有方向诉求）：清除防抖候选，避免历史残留。
      this.candidateFacing = null
      this.candidateMs = 0
    }

    let facedChanged = false
    let finishedTurn = false
    if (this.motion === 'turn') {
      this.turnElapsedMs += dt
      if (this.turnElapsedMs >= this.turnHoldMs) {
        const sinceLastFlip = this.clockMs - this.lastFlipAtMs
        if (sinceLastFlip >= this.turnCooldownMs) {
          this.currentFacing = (this.currentFacing === 1 ? -1 : 1) as WalkFacing
          this.lastFlipAtMs = this.clockMs
          this.turnElapsedMs = 0
          this.motion = 'walk'
          this.cycle.reset()
          this.cycle.start(this.currentFacing)
          facedChanged = true
          finishedTurn = true
          // 翻面完成当帧立即按新朝向起步（与旧逐帧时钟对齐），不吞掉这一帧时间。
        } else {
          // 冷却未结束：继续停在边界缓冲，不翻面、不位移。
          this.turnElapsedMs = this.turnHoldMs
          return this.stepResult()
        }
      } else {
        return this.stepResult()
      }
    }

    if (this.motion === 'idle') {
      this.motion = 'walk'
      this.cycle.start(this.currentFacing)
    }

    const next = this.posX + this.currentFacing * speed * (dt / 1000)
    if (this.currentFacing > 0 && next >= bounds.right) {
      this.posX = bounds.right
      this.beginTurn()
      return this.stepResult({ facedChanged, finishedTurn, startedTurn: true })
    }
    if (this.currentFacing < 0 && next <= bounds.left) {
      this.posX = bounds.left
      this.beginTurn()
      return this.stepResult({ facedChanged, finishedTurn, startedTurn: true })
    }

    this.posX = next
    this.currentVx = this.currentFacing * speed
    this.cycle.advance(dt, this.currentFacing, 'walk')
    return this.stepResult({ facedChanged, finishedTurn })
  }
}
