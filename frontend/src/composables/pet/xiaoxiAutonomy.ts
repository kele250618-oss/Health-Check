import { XIAO_XI_REMIND } from '@/config/xiaoxiActionFlow'
import { XIAO_XI_OUTFIT_SLEEP_PROFILES } from '@/config/xiaoxiSleep'
/**
 * 小析桌宠自主行为系统（纯 TS，不依赖 Vue / DOM / Canvas，可单测与复用）。
 *
 * 分层解耦（唯一事实源）：
 * - XiaoxiBehaviorStateMachine：只负责状态切换与计时（IDLE / WALK_LEFT / WALK_RIGHT / TURN / DRAG / INTERACT / REST），
 *   不计算坐标、不选帧；
 * - XiaoxiMotionController：只更新 x、速度、起步加速（180ms ease-out）、距边界 36px 减速至约 35%、
 *   平滑刹停、边缘距离与地面吸附；不关心帧号；
 * - XiaoxiDirectionGate：速度方向持续一致 ≥150ms 或到达边缘才允许转向，负责防抖/滞回；
 * - XiaoxiFrameAnimator：独立时间累加器播放帧序列，按 穿搭 + 动作 读取配置（帧序列/起始帧/总帧数/帧时长/循环），
 *   与位移完全解耦；dt 统一钳制 ≤50ms；不使用 setInterval/setTimeout 切帧。
 *
 * 坐标口径：
 * - x 为角色左缘（与现有 WalkController/placement 一致），脚底锚点固定底部中心 { x: 0.5, y: 1.0 }；
 * - minX/maxX 由容器宽度、角色实际宽度与左右安全边距计算，外部只需在挂载/resize 时传入，rAF 内不测 DOM。
 */
import { clampPetDeltaMs } from '@/pet/PetAnimationFSM'

export const XIAOXI_AUTONOMY_STATES = {
  IDLE: 'IDLE',
  WALK_LEFT: 'WALK_LEFT',
  WALK_RIGHT: 'WALK_RIGHT',
  TURN: 'TURN',
  DRAG: 'DRAG',
  INTERACT: 'INTERACT',
  REST: 'REST',
} as const

export type XiaoxiAutonomyState = (typeof XIAOXI_AUTONOMY_STATES)[keyof typeof XIAOXI_AUTONOMY_STATES]
export type XiaoxiAutonomyDirection = -1 | 1
export type XiaoxiAutonomyOutfit = 'sport' | 'training' | 'review' | 'rest'
export type XiaoxiAutonomyAction =
  | 'idle'
  | 'walkLeft'
  | 'walkRight'
  | 'turnLeft'
  | 'turnRight'
  | 'happy'
  | 'remind'
  | 'rest'

export const XIAOXI_AUTONOMY_OUTFITS: readonly XiaoxiAutonomyOutfit[] = ['sport', 'training', 'review', 'rest']

/** 统一行为参数（与既有 WalkController 已落地的数值口径保持一致）。 */
export const XIAOXI_AUTONOMY_RULES = {
  idleWaitMinMs: 2000,
  idleWaitMaxMs: 5000,
  walkMinMs: 3000,
  walkMaxMs: 7000,
  startAccelMs: 180,
  edgeSlowdownPx: 36,
  edgeSlowdownFactor: 0.35,
  /** 到达边界判定容差（px）；进入后速度为 0 并切换 TURN。 */
  edgeStopEpsilonPx: 0.5,
  /** 速度方向持续一致超过该时长才允许非边缘转向（防抖/滞回）。 */
  directionSustainMs: 150,
  /** 边界转身默认总时长（ms）：5 帧 slow-in/out 转身（160/140/120/140/160 = 720ms），比旧 540ms 更从容。 */
  turnDurationMs: 720,
  /** 所有 rAF dt 统一上限（ms）。 */
  maxDeltaMs: 50,
  defaultSpeedPxPerSec: 100,
  safeLeftPx: 12,
  safeRightPx: 12,
  /** 拖拽松手后吸附地面线的默认时长（ms）。 */
  groundSettleMs: 180,
} as const

/** 脚底锚点固定底部中心；渲染层与配置均不得改成其他锚点。 */
export const XIAOXI_AUTONOMY_GROUND_ANCHOR = { x: 0.5, y: 1.0 } as const
/** 雪碧图按实际显示尺寸 2 倍导出；DOM 精灵按该倍率做位移/裁切。 */
export const XIAOXI_SPRITE_EXPORT_SCALE = 2

export interface XiaoxiAutonomyBoundsInput {
  /** 容器/视口宽度（px）。 */
  containerWidth: number
  /** 桌宠实际占用宽度（px，含缩放后的命中框宽度）。 */
  petWidth: number
  /** 左侧安全边距（默认 12px）。 */
  safeLeft?: number
  /** 右侧安全边距（默认 12px）。 */
  safeRight?: number
  /** 现有侧栏右缘（可选，窄屏由调用方传 0）。 */
  sidebarRight?: number
}

export interface XiaoxiAutonomyBounds {
  minX: number
  maxX: number
  trackWidth: number
  safeLeft: number
  safeRight: number
}

/** 按桌宠实际宽度、容器尺寸与安全边距计算可活动轨道。 */
export function computeXiaoxiAutonomyBounds(input: XiaoxiAutonomyBoundsInput): XiaoxiAutonomyBounds {
  const containerWidth = Number.isFinite(input.containerWidth) ? Math.max(0, input.containerWidth) : 0
  const petWidth = Number.isFinite(input.petWidth) ? Math.max(0, input.petWidth) : 0
  const safeLeft = Number.isFinite(input.safeLeft) ? Math.max(0, input.safeLeft!) : XIAOXI_AUTONOMY_RULES.safeLeftPx
  const safeRight = Number.isFinite(input.safeRight) ? Math.max(0, input.safeRight!) : XIAOXI_AUTONOMY_RULES.safeRightPx
  const sidebar = Number.isFinite(input.sidebarRight) ? Math.max(0, input.sidebarRight!) : 0
  const minX = Math.max(safeLeft, sidebar + safeLeft)
  const maxX = Math.max(minX, containerWidth - petWidth - safeRight)
  return { minX, maxX, trackWidth: Math.max(0, maxX - minX), safeLeft, safeRight }
}

export function normalizeXiaoxiAutonomyOutfit(value: unknown): XiaoxiAutonomyOutfit {
  if (value === 'training' || value === 'casual') return 'training'
  if (value === 'review' || value === 'study') return 'review'
  if (value === 'rest') return 'rest'
  return 'sport'
}

// ---------------------------------------------------------------------------
// 帧序列配置：按「动作 × 穿搭」独立声明，支持任意帧数（当前素材 4/5 帧，6/8 帧闭环步态待素材接入）
// ---------------------------------------------------------------------------

export interface XiaoxiAnimationSequenceConfig {
  readonly action: XiaoxiAutonomyAction
  readonly outfit: XiaoxiAutonomyOutfit
  /** 素材来源类型；渲染层据此选择图集。 */
  readonly sheetKind: 'outfit' | 'action' | 'sleep'
  /** 图集相对 URL（相对 public/）。 */
  readonly sheetUrl: string
  /** 帧键序列（顺序播放）；为空表示该穿搭素材待接入。 */
  readonly frames: readonly string[]
  /** 起始帧（0-based，逻辑帧序号）。 */
  readonly startFrame: number
  /** 参与播放的总帧数（0 表示使用全部 frames）。 */
  readonly frameCount: number
  /** 单帧时长（ms，统一值或逐帧数组）。 */
  readonly loopStart?: number
  readonly frameMs: number | readonly number[]
  readonly loop: boolean
  /** 该动作帧的实际烘焙朝向；缺失时由帧键/动作推断。 */
  readonly bakedFacing?: 'left' | 'right' | 'front'
  readonly assetStatus: 'ready' | 'pending'
  readonly note?: string
}

const OUTFIT_FRAMES: Record<XiaoxiAutonomyOutfit, { idle: string[]; walkLeft: string[]; walkRight: string[]; turnLeft: string[]; turnRight: string[] }> = {
  sport: {
    idle: ['idle_1', 'idle_2', 'idle_3', 'idle_4'],
    walkLeft: ['walk_l_1', 'walk_l_2', 'walk_l_3', 'walk_l_4'],
    walkRight: ['walk_r_1', 'walk_r_2', 'walk_r_3', 'walk_r_4'],
    turnLeft: ['turn_r2l_1', 'turn_r2l_2', 'turn_r2l_3', 'turn_r2l_4', 'turn_r2l_5'],
    turnRight: ['turn_l2r_1', 'turn_l2r_2', 'turn_l2r_3', 'turn_l2r_4', 'turn_l2r_5'],
  },
  training: {
    idle: ['idle_1', 'idle_2', 'idle_3', 'idle_4'],
    walkLeft: ['walk_l_1', 'walk_l_2', 'walk_l_3', 'walk_l_4'],
    walkRight: ['walk_r_1', 'walk_r_2', 'walk_r_3', 'walk_r_4'],
    turnLeft: ['turn_r2l_1', 'turn_r2l_2', 'turn_r2l_3', 'turn_r2l_4', 'turn_r2l_5'],
    turnRight: ['turn_l2r_1', 'turn_l2r_2', 'turn_l2r_3', 'turn_l2r_4', 'turn_l2r_5'],
  },
  review: {
    idle: ['idle_1', 'idle_2', 'idle_3', 'idle_4'],
    walkLeft: ['walk_l_1', 'walk_l_2', 'walk_l_3', 'walk_l_4'],
    walkRight: ['walk_r_1', 'walk_r_2', 'walk_r_3', 'walk_r_4'],
    turnLeft: ['turn_r2l_1', 'turn_r2l_2', 'turn_r2l_3', 'turn_r2l_4', 'turn_r2l_5'],
    turnRight: ['turn_l2r_1', 'turn_l2r_2', 'turn_l2r_3', 'turn_l2r_4', 'turn_l2r_5'],
  },
  rest: {
    idle: ['idle_1', 'idle_2', 'idle_3', 'idle_4'],
    walkLeft: ['walk_l_1', 'walk_l_2', 'walk_l_3', 'walk_l_4'],
    walkRight: ['walk_r_1', 'walk_r_2', 'walk_r_3', 'walk_r_4'],
    turnLeft: ['turn_r2l_1', 'turn_r2l_2', 'turn_r2l_3', 'turn_r2l_4', 'turn_r2l_5'],
    turnRight: ['turn_l2r_1', 'turn_l2r_2', 'turn_l2r_3', 'turn_l2r_4', 'turn_l2r_5'],
  },
}

function buildOutfitSequences(outfit: XiaoxiAutonomyOutfit): Record<XiaoxiAutonomyAction, XiaoxiAnimationSequenceConfig> {
  const frames = OUTFIT_FRAMES[outfit]
  const sheetUrl = `assets/outfits/${outfit}/spritesheet_all.png`
  const sleep = XIAO_XI_OUTFIT_SLEEP_PROFILES[outfit]
  const enter = sleep?.timing.enterFrames ?? []
  const loop = sleep?.timing.loopFrames ?? []
  const sleepFrames = [...enter, ...loop].map(index => 'sleep_' + (index + 1))
  const sleepDurations = sleep ? sleepFrames.map((_, i) =>
    i < enter.length ? sleep.timing.enterFrameMs : sleep.timing.loopFrameMs) : []
  return {
    idle: {
      action: 'idle',
      outfit,
      sheetKind: 'outfit',
      sheetUrl,
      frames: frames.idle,
      startFrame: 0,
      frameCount: frames.idle.length,
      frameMs: 286,
      loop: true,
      bakedFacing: 'front',
      assetStatus: 'ready',
    },
    walkLeft: {
      action: 'walkLeft',
      outfit,
      sheetKind: 'outfit',
      sheetUrl,
      frames: frames.walkLeft,
      startFrame: 0,
      frameCount: frames.walkLeft.length,
      frameMs: 125,
      loop: true,
      bakedFacing: 'left',
      assetStatus: 'ready',
    },
    walkRight: {
      action: 'walkRight',
      outfit,
      sheetKind: 'outfit',
      sheetUrl,
      frames: frames.walkRight,
      startFrame: 0,
      frameCount: frames.walkRight.length,
      frameMs: 125,
      loop: true,
      bakedFacing: 'right',
      assetStatus: 'ready',
    },
    turnLeft: {
      action: 'turnLeft',
      outfit,
      sheetKind: 'outfit',
      sheetUrl,
      frames: frames.turnLeft,
      startFrame: 0,
      frameCount: frames.turnLeft.length,
      // 5 帧转身 720ms：慢起 → 中段加速 → 慢收，避免旧 140/120/100/100/80ms 末帧 80ms 的急促感。
      frameMs: [160, 140, 120, 140, 160],
      loop: false,
      bakedFacing: 'left',
      assetStatus: 'ready',
      note: '右转左 5 帧：右正侧 → 3/4 右 → 正 → 3/4 左 → 左正侧',
    },
    turnRight: {
      action: 'turnRight',
      outfit,
      sheetKind: 'outfit',
      sheetUrl,
      frames: frames.turnRight,
      startFrame: 0,
      frameCount: frames.turnRight.length,
      // 5 帧转身 720ms：慢起 → 中段加速 → 慢收，避免旧 140/120/100/100/80ms 末帧 80ms 的急促感。
      frameMs: [160, 140, 120, 140, 160],
      loop: false,
      bakedFacing: 'right',
      assetStatus: 'ready',
      note: '左转右 5 帧：左正侧 → 3/4 左 → 正 → 3/4 右 → 右正侧',
    },
    happy: {
      action: 'happy',
      outfit,
      sheetKind: 'action',
      sheetUrl: `characters/xiaoxi/actions/wave_${outfit}_8f.png`,
      frames: Array.from({ length: 8 }, (_, i) => `wave_${i + 1}`),
      startFrame: 0,
      frameCount: 8,
      frameMs: 1000 / 6,
      loop: false,
      bakedFacing: 'front',
      assetStatus: 'ready',
      note: '聊天气泡/互动开心态复用当前穿搭 8 帧 wave 图集（四套各自独立，不跨穿搭）',
    },
    remind: {
      action: 'remind', outfit, sheetKind: 'action',
      sheetUrl: XIAO_XI_REMIND.outfitSprites[outfit].slice(1),
      frames: Array.from({ length: XIAO_XI_REMIND.frameCount }, (_, i) => 'remind_' + (i + 1)),
      startFrame: 0, frameCount: XIAO_XI_REMIND.frameCount,
      frameMs: XIAO_XI_REMIND.frameDurationsMs, loop: false,
      bakedFacing: 'front', assetStatus: 'ready',
    },
    rest: {
      action: 'rest',
      outfit,
      sheetKind: 'sleep',
      sheetUrl: sleep?.sheet.url.split('?')[0]?.replace(/^\//, '') ?? '',
      frames: sleepFrames,
      startFrame: 0,
      frameCount: sleepFrames.length,
      loopStart: enter.length,
      frameMs: sleepDurations,
      loop: true,
      bakedFacing: 'front',
      assetStatus: sleep ? 'ready' : 'pending',
    },
  }
}

export const XIAOXI_AUTONOMY_ANIMATION_CONFIG: Readonly<
  Record<XiaoxiAutonomyOutfit, Readonly<Record<XiaoxiAutonomyAction, XiaoxiAnimationSequenceConfig>>>
> = {
  sport: buildOutfitSequences('sport'),
  training: buildOutfitSequences('training'),
  review: buildOutfitSequences('review'),
  rest: buildOutfitSequences('rest'),
}

export interface ResolvedXiaoxiAnimationSequence {
  readonly config: XiaoxiAnimationSequenceConfig
  readonly frames: readonly string[]
  readonly startFrame: number
  readonly frameCount: number
  /** 缺帧回退到同穿搭 idle 正面帧时为 true；outfit 始终保持请求的穿搭。 */
  readonly fallback: boolean
  readonly fallbackReason?: 'missing-config' | 'pending-asset' | 'empty-frames'
}

/**
 * 解析某动作在某穿搭下的实际帧序列：
 * - 有可用帧：原样返回（startFrame/frameCount 可裁剪局部闭环）；
 * - 缺帧/待接入：turn* 回退到该穿搭 idle 正面首帧（保持转身时长），其余动作回退该穿搭 idle 循环；
 * - 绝不切换到其他穿搭的素材。
 */
export function resolveXiaoxiAnimationSequence(
  outfitInput: unknown,
  action: XiaoxiAutonomyAction,
  config: Readonly<Record<XiaoxiAutonomyOutfit, Readonly<Record<XiaoxiAutonomyAction, XiaoxiAnimationSequenceConfig>>>> = XIAOXI_AUTONOMY_ANIMATION_CONFIG,
): ResolvedXiaoxiAnimationSequence {
  const outfit = normalizeXiaoxiAutonomyOutfit(outfitInput)
  const requested = config[outfit]?.[action]
  const idle = config[outfit]?.idle
  const usable = requested && requested.assetStatus === 'ready' && requested.frames.length > 0
  if (usable) {
    const startFrame = Math.max(0, Math.min(requested.frames.length - 1, Math.trunc(requested.startFrame)))
    const maxCount = requested.frames.length - startFrame
    const frameCount = requested.frameCount > 0
      ? Math.max(1, Math.min(maxCount, Math.trunc(requested.frameCount)))
      : maxCount
    return { config: requested, frames: requested.frames, startFrame, frameCount, fallback: false }
  }
  const reason: ResolvedXiaoxiAnimationSequence['fallbackReason'] = !requested
    ? 'missing-config'
    : requested.assetStatus !== 'ready'
      ? 'pending-asset'
      : 'empty-frames'
  const idleFrames = idle && idle.frames.length > 0 ? idle.frames : ['idle_1']
  const isTurn = action === 'turnLeft' || action === 'turnRight'
  const fallbackConfig: XiaoxiAnimationSequenceConfig = {
    action,
    outfit,
    sheetKind: idle?.sheetKind ?? 'outfit',
    sheetUrl: idle?.sheetUrl ?? `assets/outfits/${outfit}/spritesheet_all.png`,
    frames: isTurn ? [idleFrames[0]!] : idleFrames,
    startFrame: 0,
    frameCount: isTurn ? 1 : idleFrames.length,
    frameMs: isTurn ? XIAOXI_AUTONOMY_RULES.turnDurationMs : (idle?.frameMs ?? 286),
    loop: !isTurn,
    bakedFacing: 'front',
    assetStatus: requested?.assetStatus ?? 'pending',
    note: '缺帧回退当前穿搭 idle 正面帧（禁止跨穿搭串素材）',
  }
  return {
    config: fallbackConfig,
    frames: fallbackConfig.frames,
    startFrame: 0,
    frameCount: fallbackConfig.frameCount,
    fallback: true,
    fallbackReason: reason,
  }
}

// ---------------------------------------------------------------------------
// 帧动画播放器：独立时间累加器，dt 钳制 ≤50ms
// ---------------------------------------------------------------------------

export interface XiaoxiFrameAnimatorSnapshot {
  outfit: XiaoxiAutonomyOutfit
  action: XiaoxiAutonomyAction
  frameKey: string
  /** 逻辑帧序号（0-based，已含 startFrame 偏移）。 */
  frameIndex: number
  startFrame: number
  frameCount: number
  /** 当前帧时长（ms）。 */
  frameMs: number
  elapsedInFrameMs: number
  loop: boolean
  paused: boolean
  finished: boolean
  fallback: boolean
  fallbackReason?: ResolvedXiaoxiAnimationSequence['fallbackReason']
  sheetKind: XiaoxiAnimationSequenceConfig['sheetKind']
  sheetUrl: string
}

function resolveFrameDurationMs(frameMs: number | readonly number[], localIndex: number): number {
  if (Array.isArray(frameMs)) {
    const value = frameMs[Math.min(frameMs.length - 1, Math.max(0, localIndex))] ?? 100
    return Number.isFinite(value) && value > 0 ? value : 100
  }
  const value = typeof frameMs === 'number' && Number.isFinite(frameMs) ? frameMs : 100
  return value > 0 ? value : 100
}

export class XiaoxiFrameAnimator {
  private readonly config: Readonly<
    Record<XiaoxiAutonomyOutfit, Readonly<Record<XiaoxiAutonomyAction, XiaoxiAnimationSequenceConfig>>>
  >

  private outfit: XiaoxiAutonomyOutfit
  private action: XiaoxiAutonomyAction = 'idle'
  private sequence: ResolvedXiaoxiAnimationSequence
  private localIndex = 0
  private elapsedInFrameMs = 0
  private paused = false
  private finished = false
  private clipActive = false

  constructor(
    outfit: XiaoxiAutonomyOutfit = 'sport',
    config: Readonly<
      Record<XiaoxiAutonomyOutfit, Readonly<Record<XiaoxiAutonomyAction, XiaoxiAnimationSequenceConfig>>>
    > = XIAOXI_AUTONOMY_ANIMATION_CONFIG,
  ) {
    this.config = config
    this.outfit = outfit
    this.sequence = resolveXiaoxiAnimationSequence(this.outfit, 'idle', this.config)
  }

  get currentAction(): XiaoxiAutonomyAction {
    return this.action
  }

  get currentOutfit(): XiaoxiAutonomyOutfit {
    return this.outfit
  }

  get isPaused(): boolean {
    return this.paused
  }

  get isFinished(): boolean {
    return this.finished
  }

  setOutfit(outfit: XiaoxiAutonomyOutfit): XiaoxiFrameAnimatorSnapshot {
    const next = normalizeXiaoxiAutonomyOutfit(outfit)
    if (next === this.outfit) return this.snapshot()
    this.clipActive = false
    this.outfit = next
    this.sequence = resolveXiaoxiAnimationSequence(this.outfit, this.action, this.config)
    this.resetSequenceClock()
    return this.snapshot()
  }

  /**
   * 切换动作；同穿搭同动作重复调用不重置相位，避免每帧调用导致卡在第 0 帧。
   * 换动作/换穿搭时按配置 startFrame 从起始帧重新开始。
   */
  setAction(outfit: XiaoxiAutonomyOutfit, action: XiaoxiAutonomyAction): XiaoxiFrameAnimatorSnapshot {
    const nextOutfit = normalizeXiaoxiAutonomyOutfit(outfit)
    if (nextOutfit === this.outfit && action === this.action && !this.clipActive) return this.snapshot()
    this.clipActive = false
    this.outfit = nextOutfit
    this.action = action
    this.sequence = resolveXiaoxiAnimationSequence(this.outfit, action, this.config)
    this.resetSequenceClock()
    return this.snapshot()
  }

  /**
   * 播放某动作帧序列的局部子片段（如复用 turn_* 5 帧中的前/后半程做起步/停步过渡）。
   * 不新增动作枚举，复用现有转身素材与帧键；clip 的 startFrame 为原序列的绝对帧下标。
   */
  playClip(
    outfit: XiaoxiAutonomyOutfit,
    action: XiaoxiAutonomyAction,
    clip: { startFrame: number; frameCount: number; frameMs?: number | readonly number[]; loop?: boolean },
  ): XiaoxiFrameAnimatorSnapshot {
    const nextOutfit = normalizeXiaoxiAutonomyOutfit(outfit)
    const resolved = resolveXiaoxiAnimationSequence(nextOutfit, action, this.config)
    if (resolved.fallback) {
      return this.setAction(nextOutfit, action)
    }
    const startFrame = Math.max(0, Math.min(resolved.frames.length - 1, Math.trunc(resolved.startFrame + clip.startFrame)))
    const maxCount = resolved.frames.length - startFrame
    const frameCount = Math.max(1, Math.min(maxCount, Math.trunc(clip.frameCount)))
    this.clipActive = true
    this.outfit = nextOutfit
    this.action = action
    this.sequence = {
      ...resolved,
      startFrame,
      frameCount,
      config: {
        ...resolved.config,
        startFrame,
        frameCount,
        frameMs: clip.frameMs ?? resolved.config.frameMs,
        loop: clip.loop ?? false,
      },
    }
    this.resetSequenceClock()
    return this.snapshot()
  }

  setPaused(paused: boolean): XiaoxiFrameAnimatorSnapshot {
    this.paused = paused
    return this.snapshot()
  }

  reset(): XiaoxiFrameAnimatorSnapshot {
    this.clipActive = false
    this.sequence = resolveXiaoxiAnimationSequence(this.outfit, this.action, this.config)
    this.resetSequenceClock()
    return this.snapshot()
  }

  private resetSequenceClock(): void {
    this.localIndex = 0
    this.elapsedInFrameMs = 0
    this.finished = false
  }

  private frameDuration(localIndex: number): number {
    return resolveFrameDurationMs(this.sequence.config.frameMs, localIndex)
  }

  /** 按 dt 推进当前帧动画；位移与速度完全不参与。 */
  tick(rawDtMs: number): XiaoxiFrameAnimatorSnapshot {
    if (this.paused || this.finished) return this.snapshot()
    let remaining = clampPetDeltaMs(rawDtMs, XIAOXI_AUTONOMY_RULES.maxDeltaMs)
    let guard = 0
    while (remaining > 0 && !this.finished && guard < 8) {
      guard += 1
      const duration = this.frameDuration(this.localIndex)
      const need = duration - this.elapsedInFrameMs
      if (remaining < need) {
        this.elapsedInFrameMs += remaining
        remaining = 0
        break
      }
      remaining -= need
      this.elapsedInFrameMs = 0
      if (this.localIndex >= this.sequence.frameCount - 1) {
        if (this.sequence.config.loop) {
          this.localIndex = this.sequence.config.loopStart ?? 0
        } else {
          this.finished = true
          this.elapsedInFrameMs = duration
          break
        }
      } else {
        this.localIndex += 1
      }
    }
    return this.snapshot()
  }

  snapshot(): XiaoxiFrameAnimatorSnapshot {
    const startFrame = this.sequence.startFrame
    const frameIndex = Math.min(this.sequence.frames.length - 1, startFrame + this.localIndex)
    const frameKey = this.sequence.frames[frameIndex] ?? 'idle_1'
    const frameMs = this.frameDuration(this.localIndex)
    return {
      outfit: this.outfit,
      action: this.action,
      frameKey,
      frameIndex,
      startFrame,
      frameCount: this.sequence.frameCount,
      frameMs,
      elapsedInFrameMs: Math.min(frameMs, Math.max(0, this.elapsedInFrameMs)),
      loop: this.sequence.config.loop,
      paused: this.paused,
      finished: this.finished,
      fallback: this.sequence.fallback,
      fallbackReason: this.sequence.fallbackReason,
      sheetKind: this.sequence.config.sheetKind,
      sheetUrl: this.sequence.config.sheetUrl,
    }
  }
}

// ---------------------------------------------------------------------------
// 朝向与转向防抖
// ---------------------------------------------------------------------------

export type XiaoxiBakedFacing = 'left' | 'right' | 'front'

const FRAME_BAKED_FACING: Readonly<Record<string, XiaoxiBakedFacing>> = {
  idle_1: 'front',
  idle_2: 'front',
  idle_3: 'front',
  idle_4: 'front',
  walk_l_1: 'left',
  walk_l_2: 'left',
  walk_l_3: 'left',
  walk_l_4: 'left',
  walk_r_1: 'right',
  walk_r_2: 'right',
  walk_r_3: 'right',
  walk_r_4: 'right',
  bump_l_brake: 'left',
  bump_l_pivot: 'left',
  bump_r_brake: 'right',
  bump_r_pivot: 'right',
  turn_front: 'front',
  turn_l: 'left',
  turn_r: 'right',
  turn_r2l_1: 'right',
  turn_r2l_2: 'right',
  turn_r2l_3: 'front',
  turn_r2l_4: 'left',
  turn_r2l_5: 'left',
  turn_l2r_1: 'left',
  turn_l2r_2: 'left',
  turn_l2r_3: 'front',
  turn_l2r_4: 'right',
  turn_l2r_5: 'right',
}

/** 以当前雪碧图帧的实际烘焙朝向为准（禁止再叠加镜像）。 */
export function resolveXiaoxiFrameBakedFacing(
  frameKey: string | null | undefined,
  config?: XiaoxiAnimationSequenceConfig,
): XiaoxiBakedFacing | null {
  if (typeof frameKey !== 'string' || !frameKey) return null
  // 单帧精确烘焙朝向优先（如 5 帧转身 turn_r2l_1..5 逐帧 右→正→左），
  // 仅当帧键未登记时才退回动作级预设（如 wave_1..8 均为正面）。
  const known = FRAME_BAKED_FACING[frameKey]
  if (known) return known
  return config?.bakedFacing ?? null
}

/**
 * 渲染镜像判定：
 * - 帧自带烘焙朝向（left/right/front）：mirror 恒为 false，杜绝 CSS scaleX(-1) 叠加双重镜像；
 * - 仅当沿用无烘焙朝向的旧素材时，按素材预设朝向与目标方向做一次镜像。
 */
export function resolveXiaoxiRenderMirror(input: {
  targetDirection: XiaoxiAutonomyDirection
  frameKey?: string | null
  config?: XiaoxiAnimationSequenceConfig
  legacyAssetFacing?: 'left' | 'right' | null
}): boolean {
  if (resolveXiaoxiFrameBakedFacing(input.frameKey, input.config) !== null) return false
  const assetFacing = input.legacyAssetFacing
  if (!assetFacing) return false
  return (input.targetDirection === -1 ? 'left' : 'right') !== assetFacing
}

/**
 * 转向防抖/滞回：实际速度方向持续一致超过 150ms 才允许非边缘转向；到达边缘立即放行。
 */
export class XiaoxiDirectionGate {
  private lastDirection: XiaoxiAutonomyDirection | 0 = 0
  private sustainedMs = 0
  private readonly thresholdMs: number

  constructor(thresholdMs: number = XIAOXI_AUTONOMY_RULES.directionSustainMs) {
    this.thresholdMs = Math.max(0, thresholdMs)
  }

  get consistentMs(): number {
    return this.sustainedMs
  }

  get direction(): XiaoxiAutonomyDirection | 0 {
    return this.lastDirection
  }

  reset(): void {
    this.lastDirection = 0
    this.sustainedMs = 0
  }

  /** 输入本帧实际速度方向（±1 或 0）；方向变化时重新计时。 */
  feed(direction: XiaoxiAutonomyDirection | 0, rawDtMs: number): void {
    const dt = clampPetDeltaMs(rawDtMs, XIAOXI_AUTONOMY_RULES.maxDeltaMs)
    if (direction === 0) {
      this.sustainedMs = 0
      return
    }
    if (direction !== this.lastDirection) {
      // 首次观测到的方向从本帧开始累计；从已有方向翻转则从 0 重新计时。
      const wasEmpty = this.lastDirection === 0
      this.lastDirection = direction
      this.sustainedMs = wasEmpty ? dt : 0
      return
    }
    this.sustainedMs += dt
  }

  /** 非边缘转向需要方向持续一致 ≥150ms；到达边缘直接允许。 */
  allowsTurn(edgeReached = false): boolean {
    if (edgeReached) return true
    return this.lastDirection !== 0 && this.sustainedMs + 1e-9 >= this.thresholdMs
  }
}

// ---------------------------------------------------------------------------
// 行为状态机：只做状态切换与计时
// ---------------------------------------------------------------------------

export type XiaoxiBehaviorEvent =
  | { type: 'startWalk'; direction: XiaoxiAutonomyDirection }
  | { type: 'endWalk' }
  | { type: 'turnFinished'; direction: XiaoxiAutonomyDirection }
  | { type: 'enterTurn'; direction: XiaoxiAutonomyDirection }

export interface XiaoxiBehaviorOptions {
  random?: () => number
  idleWaitMinMs?: number
  idleWaitMaxMs?: number
  walkMinMs?: number
  walkMaxMs?: number
  turnDurationMs?: number
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function pickRange(min: number, max: number, random: () => number): number {
  const safeMin = Number.isFinite(min) ? Math.max(0, min) : 0
  const safeMax = Number.isFinite(max) ? Math.max(safeMin, max) : safeMin
  const sample = clamp01(Number.isFinite(random()) ? random() : 0.5)
  return safeMin + (safeMax - safeMin) * sample
}

export class XiaoxiBehaviorStateMachine {
  private readonly random: () => number
  private readonly idleMinMs: number
  private readonly idleMaxMs: number
  private readonly walkMinMs: number
  private readonly walkMaxMs: number
  private readonly turnDurationMs: number

  /** 基础巡逻状态（不含拖拽/交互/休息覆盖）。 */
  private baseState: 'IDLE' | 'WALK_LEFT' | 'WALK_RIGHT' | 'TURN' = 'IDLE'
  private facing: XiaoxiAutonomyDirection = 1
  private turnTarget: XiaoxiAutonomyDirection = 1
  private stateElapsedMs = 0
  private idleWaitMs: number
  private walkDurationMs: number
  private turnElapsedMs = 0

  private dragActive = false
  private interactActive = false
  private restActive = false

  constructor(options: XiaoxiBehaviorOptions = {}) {
    this.random = options.random ?? Math.random
    this.idleMinMs = options.idleWaitMinMs ?? XIAOXI_AUTONOMY_RULES.idleWaitMinMs
    this.idleMaxMs = options.idleWaitMaxMs ?? XIAOXI_AUTONOMY_RULES.idleWaitMaxMs
    this.walkMinMs = options.walkMinMs ?? XIAOXI_AUTONOMY_RULES.walkMinMs
    this.walkMaxMs = options.walkMaxMs ?? XIAOXI_AUTONOMY_RULES.walkMaxMs
    this.turnDurationMs = Math.max(1, options.turnDurationMs ?? XIAOXI_AUTONOMY_RULES.turnDurationMs)
    this.idleWaitMs = pickRange(this.idleMinMs, this.idleMaxMs, this.random)
    this.walkDurationMs = pickRange(this.walkMinMs, this.walkMaxMs, this.random)
  }

  /** 当前对外状态（优先级 DRAG > INTERACT > REST > 基础巡逻态）。 */
  get state(): XiaoxiAutonomyState {
    if (this.dragActive) return XIAOXI_AUTONOMY_STATES.DRAG
    if (this.interactActive) return XIAOXI_AUTONOMY_STATES.INTERACT
    if (this.restActive) return XIAOXI_AUTONOMY_STATES.REST
    return this.baseState
  }

  get currentFacing(): XiaoxiAutonomyDirection {
    return this.facing
  }

  get currentTurnTarget(): XiaoxiAutonomyDirection {
    return this.turnTarget
  }

  get stateElapsed(): number {
    return this.stateElapsedMs
  }

  get turnElapsed(): number {
    return this.turnElapsedMs
  }

  get walkPlannedMs(): number {
    return this.walkDurationMs
  }

  get idlePlannedMs(): number {
    return this.idleWaitMs
  }

  get isBasePatrolling(): boolean {
    return this.baseState === 'WALK_LEFT' || this.baseState === 'WALK_RIGHT'
  }

  get interactionActive(): boolean {
    return this.interactActive
  }

  get draggingActive(): boolean {
    return this.dragActive
  }

  get restingActive(): boolean {
    return this.restActive
  }

  private enterIdle(): void {
    this.baseState = 'IDLE'
    this.stateElapsedMs = 0
    this.idleWaitMs = pickRange(this.idleMinMs, this.idleMaxMs, this.random)
  }

  private enterWalk(direction: XiaoxiAutonomyDirection): void {
    this.facing = direction
    this.baseState = direction < 0 ? 'WALK_LEFT' : 'WALK_RIGHT'
    this.stateElapsedMs = 0
    this.walkDurationMs = pickRange(this.walkMinMs, this.walkMaxMs, this.random)
  }

  private enterTurn(direction: XiaoxiAutonomyDirection): void {
    this.turnTarget = direction
    this.baseState = 'TURN'
    this.stateElapsedMs = 0
    this.turnElapsedMs = 0
  }

  /** 拖拽开始立即进入 DRAG（最高优先级）；结束先回 IDLE。 */
  setDragging(active: boolean): void {
    if (active) {
      this.dragActive = true
      this.stateElapsedMs = 0
      return
    }
    if (!this.dragActive) return
    this.dragActive = false
    if (!this.interactActive && !this.restActive) this.enterIdle()
    else this.stateElapsedMs = 0
  }

  /** 对话面板/输入框/菜单等交互：暂停自动巡逻；结束回 IDLE 后按站位重新决策。 */
  setInteracting(active: boolean): void {
    if (active) {
      this.interactActive = true
      this.stateElapsedMs = 0
      return
    }
    if (!this.interactActive) return
    this.interactActive = false
    if (!this.dragActive && !this.restActive) this.enterIdle()
    else this.stateElapsedMs = 0
  }

  setResting(active: boolean): void {
    if (active) {
      this.restActive = true
      this.stateElapsedMs = 0
      return
    }
    if (!this.restActive) return
    this.restActive = false
    if (!this.dragActive && !this.interactActive) this.enterIdle()
    else this.stateElapsedMs = 0
  }

  /** 与运动层解耦：由运动层检测到触边后调用，进入 TURN 并反向。 */
  notifyEdgeReached(): XiaoxiBehaviorEvent | null {
    if (this.state !== 'WALK_LEFT' && this.state !== 'WALK_RIGHT') return null
    const nextDirection: XiaoxiAutonomyDirection = this.state === 'WALK_RIGHT' ? -1 : 1
    this.enterTurn(nextDirection)
    return { type: 'enterTurn', direction: nextDirection }
  }

  /** 外部请求改向：非边缘必须由方向门控允许，否则忽略（防抖）。 */
  requestDirection(direction: XiaoxiAutonomyDirection, gate: XiaoxiDirectionGate): XiaoxiBehaviorEvent | null {
    if (this.state !== 'WALK_LEFT' && this.state !== 'WALK_RIGHT') return null
    if (direction === this.facing) return null
    if (!gate.allowsTurn(false)) return null
    this.enterTurn(direction)
    return { type: 'enterTurn', direction }
  }

  /**
   * 推进状态计时（仅基础巡逻态）；返回状态切换事件。
   * 拖拽/交互/休息时计时冻结；dt 钳制 ≤50ms。
   * edgeHints：由协调器传入当前是否已贴左/右边界，避免 IDLE 结束后朝墙迈出 1 帧再瞬间触发 TURN 闪烁。
   */
  tick(rawDtMs: number, edgeHints?: { atLeft?: boolean; atRight?: boolean }): XiaoxiBehaviorEvent[] {
    const dt = clampPetDeltaMs(rawDtMs, XIAOXI_AUTONOMY_RULES.maxDeltaMs)
    if (dt <= 0) return []
    if (this.dragActive || this.interactActive || this.restActive) return []

    const events: XiaoxiBehaviorEvent[] = []
    if (this.baseState === 'IDLE') {
      this.stateElapsedMs += dt
      if (this.stateElapsedMs >= this.idleWaitMs) {
        let direction: XiaoxiAutonomyDirection = this.random() < 0.5 ? -1 : 1
        if (direction === -1 && edgeHints?.atLeft && !edgeHints?.atRight) {
          direction = 1
        } else if (direction === 1 && edgeHints?.atRight && !edgeHints?.atLeft) {
          direction = -1
        }
        this.enterWalk(direction)
        events.push({ type: 'startWalk', direction })
      }
      return events
    }

    if (this.baseState === 'WALK_LEFT' || this.baseState === 'WALK_RIGHT') {
      this.stateElapsedMs += dt
      if (this.stateElapsedMs >= this.walkDurationMs) {
        this.enterIdle()
        events.push({ type: 'endWalk' })
      }
      return events
    }

    // TURN：转身期间 x 固定、vx=0；结束后才翻转朝向并反向散步。
    this.turnElapsedMs += dt
    this.stateElapsedMs += dt
    if (this.turnElapsedMs >= this.turnDurationMs) {
      const direction = this.turnTarget
      this.enterWalk(direction)
      events.push({ type: 'turnFinished', direction })
    }
    return events
  }
}

// ---------------------------------------------------------------------------
// 移动层：x / 速度 / 加速度 / 边缘距离 / 地面吸附
// ---------------------------------------------------------------------------

export interface XiaoxiMotionBounds {
  minX: number
  maxX: number
}

/** 180ms ease-out 加速系数：1 - (1-p)^2。 */
export function xiaoxiStartSpeedFactor(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0
  const p = Math.min(1, elapsedMs / XIAOXI_AUTONOMY_RULES.startAccelMs)
  return 1 - (1 - p) * (1 - p)
}

/** 距边界 36px 内二次减速至 35%；36px 外满速。 */
export function xiaoxiEdgeSpeedFactor(distancePx: number): number {
  const d = Number.isFinite(distancePx) ? Math.max(0, distancePx) : 0
  const { edgeSlowdownPx, edgeSlowdownFactor } = XIAOXI_AUTONOMY_RULES
  if (d >= edgeSlowdownPx) return 1
  const t = clamp01(d / edgeSlowdownPx)
  return edgeSlowdownFactor + (1 - edgeSlowdownFactor) * t * t
}

export interface XiaoxiMotionSnapshot {
  x: number
  y: number
  vx: number
  speedPxPerSec: number
  speedFactor: number
  accelElapsedMs: number
  distToLeft: number
  distToRight: number
  groundDistance: number
  settlingGround: boolean
  edgeReached: boolean
}

export class XiaoxiMotionController {
  private x: number
  private y: number
  private groundY: number
  private minX = 0
  private maxX = 0
  private baseSpeed: number
  private vx = 0
  private accelElapsedMs = 0
  private settlingGround = false
  private settleFromY = 0
  private settleElapsedMs = 0
  private settleDurationMs: number
  private edgeReached = false

  constructor(options: {
    x: number
    groundY: number
    bounds: XiaoxiMotionBounds
    speedPxPerSec?: number
  }) {
    this.baseSpeed = Number.isFinite(options.speedPxPerSec) && (options.speedPxPerSec ?? 0) > 0
      ? options.speedPxPerSec!
      : XIAOXI_AUTONOMY_RULES.defaultSpeedPxPerSec
    this.minX = Math.min(options.bounds.minX, options.bounds.maxX)
    this.maxX = Math.max(options.bounds.minX, options.bounds.maxX)
    this.x = Math.min(this.maxX, Math.max(this.minX, Number.isFinite(options.x) ? options.x : this.minX))
    this.groundY = Number.isFinite(options.groundY) ? options.groundY : 0
    this.y = this.groundY
    this.settleDurationMs = XIAOXI_AUTONOMY_RULES.groundSettleMs
  }

  get positionX(): number {
    return this.x
  }

  get positionY(): number {
    return this.y
  }

  get targetSpeed(): number {
    return this.baseSpeed
  }

  setSpeed(speedPxPerSec: number): void {
    if (Number.isFinite(speedPxPerSec) && speedPxPerSec > 0) this.baseSpeed = speedPxPerSec
  }

  /** 容器 resize / 侧栏变化时调用；立即钳制 x 到新轨道。 */
  setBounds(bounds: XiaoxiMotionBounds, groundY?: number): void {
    this.minX = Math.min(bounds.minX, bounds.maxX)
    this.maxX = Math.max(bounds.minX, bounds.maxX)
    this.x = Math.min(this.maxX, Math.max(this.minX, this.x))
    if (typeof groundY === 'number' && Number.isFinite(groundY)) {
      this.groundY = groundY
      if (!this.settlingGround) this.y = groundY
    }
  }

  /** 外部直接设置位置（拖拽/恢复锚点）。不触发巡逻位移。 */
  setPosition(x: number, y: number, options: { clampX?: boolean } = {}): void {
    const nextX = Number.isFinite(x) ? x : this.x
    this.x = options.clampX === false ? nextX : Math.min(this.maxX, Math.max(this.minX, nextX))
    if (Number.isFinite(y)) this.y = y
    this.settlingGround = false
  }

  /** 拖拽时只更新位置；不推进速度/步频。 */
  moveDrag(x: number, y: number): void {
    this.vx = 0
    this.edgeReached = false
    if (Number.isFinite(x)) this.x = x
    if (Number.isFinite(y)) this.y = y
    this.settlingGround = false
  }

  /** 重新起步时清空加速度；由 WALK 状态进入时调用。 */
  beginWalk(direction: XiaoxiAutonomyDirection): void {
    this.vx = direction * 0
    this.accelElapsedMs = 0
    this.edgeReached = false
  }

  /** 进入转身/停步时立即清零速度（边界已提前减速到约 35%）。 */
  stop(): void {
    this.vx = 0
    this.accelElapsedMs = 0
  }

  /** 松手后从当前 y 平滑吸附到地面线；snap 时保留当前 x。 */
  settleToGround(durationMs = this.settleDurationMs): void {
    this.vx = 0
    this.settleFromY = this.y
    this.settleElapsedMs = 0
    this.settleDurationMs = Math.max(0, durationMs)
    this.settlingGround = Math.abs(this.y - this.groundY) > 0.01
  }

  update(
    rawDtMs: number,
    input: {
      state: XiaoxiAutonomyState
      direction: XiaoxiAutonomyDirection
      /** 原地转身过渡（起步 turn_* 帧）期间禁止位移，等过渡播完再迈步，避免“人先动、帧没跟上”。 */
      holdPosition?: boolean
      /** 拖拽/交互/休息/转身/待机时禁止位移。 */
    },
  ): XiaoxiMotionSnapshot {
    const dtMs = clampPetDeltaMs(rawDtMs, XIAOXI_AUTONOMY_RULES.maxDeltaMs)
    const dtSec = dtMs / 1000
    this.edgeReached = false

    if (this.settlingGround) {
      this.settleElapsedMs += dtMs
      const t = this.settleDurationMs > 0 ? clamp01(this.settleElapsedMs / this.settleDurationMs) : 1
      const eased = 1 - (1 - t) * (1 - t) * (1 - t)
      this.y = this.settleFromY + (this.groundY - this.settleFromY) * eased
      if (t >= 1) {
        this.y = this.groundY
        this.settlingGround = false
      }
    }
    // 不再在非 DRAG 状态强制把 y 拉回 groundY：自由落点/任意高度巡逻必须保持自身 y，
    // 只有显式 settleToGround() 或 setBounds(..., groundY) 才改变纵向站位。

    const walking = input.state === 'WALK_LEFT' || input.state === 'WALK_RIGHT'
    if (!walking) {
      this.vx = 0
      this.accelElapsedMs = 0
      return this.snapshot(input.state)
    }
    if (input.holdPosition) {
      // 起步半程转身在原地完成：保持 x 不动、速度与加速度清零，过渡结束后从 0 重新加速。
      this.vx = 0
      this.accelElapsedMs = 0
      this.edgeReached = false
      return this.snapshot(input.state)
    }

    const towardRight = input.state === 'WALK_RIGHT'
    const edge = towardRight ? this.maxX : this.minX
    // 按行进方向计算剩余距离：x 已在边界或越界时剩余为 0，立即触边刹停，绝不继续朝外走。
    const remaining = towardRight ? Math.max(0, edge - this.x) : Math.max(0, this.x - edge)
    const edgeDistance = remaining
    const edgeFactor = xiaoxiEdgeSpeedFactor(edgeDistance)

    const elapsedTo = this.accelElapsedMs + dtMs
    const accelFrom = this.accelElapsedMs
    const accelTo = Math.min(XIAOXI_AUTONOMY_RULES.startAccelMs, elapsedTo)
    // 分片积分 ease-out 曲线，确保位移 = ∫ speed(t) dt，帧率无关。
    const accelSec = XIAOXI_AUTONOMY_RULES.startAccelMs / 1000
    const p0 = clamp01(accelFrom / XIAOXI_AUTONOMY_RULES.startAccelMs)
    const p1 = clamp01(accelTo / XIAOXI_AUTONOMY_RULES.startAccelMs)
    const integral = (p: number) => p * p - (p * p * p) / 3
    let fullTimeSec = Math.max(0, elapsedTo - XIAOXI_AUTONOMY_RULES.startAccelMs) / 1000
    if (elapsedTo <= XIAOXI_AUTONOMY_RULES.startAccelMs) fullTimeSec = 0
    const accelFromTimeSec = Math.max(0, accelFrom - XIAOXI_AUTONOMY_RULES.startAccelMs) / 1000
    const deltaFullTimeSec = Math.max(0, fullTimeSec - accelFromTimeSec)
    const rawDistance = this.baseSpeed * ((integral(p1) - integral(p0)) * accelSec + deltaFullTimeSec)
    const moveDistance = rawDistance * edgeFactor
    const clampedMove = Math.min(moveDistance, remaining)

    if (moveDistance >= remaining - XIAOXI_AUTONOMY_RULES.edgeStopEpsilonPx) {
      this.x = edge
      this.vx = 0
      this.accelElapsedMs = accelTo
      this.edgeReached = true
      return this.snapshot(input.state)
    }

    this.x += (towardRight ? 1 : -1) * clampedMove
    this.accelElapsedMs = accelTo
    this.vx = (towardRight ? 1 : -1) * this.baseSpeed * xiaoxiStartSpeedFactor(accelTo) * edgeFactor
    void dtSec
    return this.snapshot(input.state)
  }

  snapshot(state: XiaoxiAutonomyState = XIAOXI_AUTONOMY_STATES.IDLE): XiaoxiMotionSnapshot {
    const distToLeft = Math.max(0, this.x - this.minX)
    const distToRight = Math.max(0, this.maxX - this.x)
    const speedFactor = this.baseSpeed > 0 ? Math.min(1, Math.abs(this.vx) / this.baseSpeed) : 0
    return {
      x: this.x,
      y: this.y,
      vx: this.vx,
      speedPxPerSec: this.baseSpeed,
      speedFactor,
      accelElapsedMs: this.accelElapsedMs,
      distToLeft,
      distToRight,
      groundDistance: Math.abs(this.groundY - this.y),
      settlingGround: this.settlingGround,
      edgeReached: this.edgeReached && (state === 'WALK_LEFT' || state === 'WALK_RIGHT'),
    }
  }
}

// ---------------------------------------------------------------------------
// 协调器：行为 + 移动 + 朝向 + 帧动画
// ---------------------------------------------------------------------------

export interface XiaoxiAutonomyControllerOptions {
  x: number
  groundY: number
  bounds: XiaoxiMotionBounds
  outfit?: XiaoxiAutonomyOutfit | string
  speedPxPerSec?: number
  random?: () => number
  config?: Readonly<
    Record<XiaoxiAutonomyOutfit, Readonly<Record<XiaoxiAutonomyAction, XiaoxiAnimationSequenceConfig>>>
  >
}

export interface XiaoxiAutonomySnapshot {
  state: XiaoxiAutonomyState
  facing: XiaoxiAutonomyDirection
  /** 当前帧实际烘焙朝向（left/right/front）；用于对外诊断与禁止二次镜像。 */
  frameFacing: XiaoxiBakedFacing | null
  /** 渲染是否需要叠加镜像（仅诊断；帧自带烘焙朝向时恒为 false，杜绝 CSS scaleX(-1) 双重镜像）。 */
  frameMirror: boolean
  motion: XiaoxiMotionSnapshot
  animation: XiaoxiFrameAnimatorSnapshot
  idleRemainingMs: number
  walkRemainingMs: number
  turnRemainingMs: number
}

interface XiaoxiGaitClip {
  readonly startFrame: number
  readonly frameCount: number
  readonly frameMs: readonly number[]
  readonly loop: boolean
}

interface XiaoxiGaitTransition {
  readonly kind: 'start' | 'stop'
  readonly action: XiaoxiAutonomyAction
  readonly clip: XiaoxiGaitClip
  elapsedMs: number
  readonly durationMs: number
}

/** 起步半程转身（正面 → 3/4 侧 → 侧身）与停步半程转身（侧身 → 3/4 侧 → 正面），复用既有 turn_* 帧。 */
const XIAOXI_GAIT_START_FRAME_MS = [120, 140, 160] as const
const XIAOXI_GAIT_STOP_FRAME_MS = [160, 140, 120] as const

export class XiaoxiAutonomyController {
  private readonly fsm: XiaoxiBehaviorStateMachine
  private readonly motion: XiaoxiMotionController
  private readonly animator: XiaoxiFrameAnimator
  private readonly gate = new XiaoxiDirectionGate()
  private readonly config: Readonly<
    Record<XiaoxiAutonomyOutfit, Readonly<Record<XiaoxiAutonomyAction, XiaoxiAnimationSequenceConfig>>>
  >
  private lastAction: XiaoxiAutonomyAction = 'idle'
  private frozenFrameSnapshot: XiaoxiFrameAnimatorSnapshot | null = null
  private gaitTransition: XiaoxiGaitTransition | null = null
  private walkingActive = false

  constructor(options: XiaoxiAutonomyControllerOptions) {
    this.config = options.config ?? XIAOXI_AUTONOMY_ANIMATION_CONFIG
    this.fsm = new XiaoxiBehaviorStateMachine({ random: options.random })
    this.motion = new XiaoxiMotionController({
      x: options.x,
      groundY: options.groundY,
      bounds: options.bounds,
      speedPxPerSec: options.speedPxPerSec,
    })
    this.animator = new XiaoxiFrameAnimator(normalizeXiaoxiAutonomyOutfit(options.outfit), this.config)
  }

  get state(): XiaoxiAutonomyState {
    return this.fsm.state
  }

  get positionX(): number {
    return this.motion.positionX
  }

  get positionY(): number {
    return this.motion.positionY
  }

  setBounds(bounds: XiaoxiMotionBounds, groundY?: number): void {
    this.motion.setBounds(bounds, groundY)
  }

  setOutfit(outfit: string): void {
    const next = normalizeXiaoxiAutonomyOutfit(outfit)
    // 同穿搭重复同步为幂等操作：不能顺手清掉正在播放的起步/停步半程转身过渡。
    if (next === this.animator.currentOutfit) return
    this.gaitTransition = null
    this.animator.setOutfit(next)
  }

  setSpeed(speedPxPerSec: number): void {
    this.motion.setSpeed(speedPxPerSec)
  }

  /** 直接设置控制器位置（拖拽落点 / 恢复锚点）：x 默认钳制入轨道，y 原样用于后续地面吸附。 */
  setPosition(x: number, y?: number, options: { clampX?: boolean } = {}): void {
    this.motion.setPosition(x, typeof y === 'number' ? y : this.motion.positionY, options)
  }

  startDrag(x: number, y?: number): void {
    this.gaitTransition = null
    this.walkingActive = false
    this.fsm.setDragging(true)
    this.animator.setPaused(true)
    this.frozenFrameSnapshot = this.animator.snapshot()
    this.motion.moveDrag(x, typeof y === 'number' ? y : this.motion.positionY)
  }

  moveDrag(x: number, y: number): void {
    if (this.fsm.state !== 'DRAG') return
    this.motion.moveDrag(x, y)
  }

  /** 拖拽结束：先进入 IDLE，保持松手位置（x 钳入轨道）；仅显式 snapToGround 时吸附目标地面线。 */
  endDrag(x?: number, y?: number, options: { snapToGround?: boolean } = {}): void {
    if (typeof x === 'number' || typeof y === 'number') {
      // 与 setPosition 同口径：落点 x 钳入安全轨道，避免把拖拽中的越界坐标带进巡逻运动层。
      this.motion.setPosition(
        typeof x === 'number' ? x : this.motion.positionX,
        typeof y === 'number' ? y : this.motion.positionY,
      )
    }
    this.fsm.setDragging(false)
    this.gaitTransition = null
    this.walkingActive = false
    this.animator.setPaused(false)
    this.frozenFrameSnapshot = null
    if (options.snapToGround !== false) this.motion.settleToGround()
    this.animator.setAction(this.animator.currentOutfit, 'idle')
    this.lastAction = 'idle'
  }

  setInteraction(active: boolean): void {
    const wasInteracting = this.fsm.interactionActive
    this.fsm.setInteracting(active)
    if (active) this.gaitTransition = null
    this.animator.setPaused(active)
    // 仅在真正从 INTERACT 退出并回到 IDLE 时重置待机动画；
    // 参考循环每帧都会同步 setInteraction(false)，幂等重复调用不能截断停步半程转身过渡。
    if (!active && wasInteracting && this.fsm.state === 'IDLE') {
      this.gaitTransition = null
      this.walkingActive = false
      this.animator.setAction(this.animator.currentOutfit, 'idle')
      this.lastAction = 'idle'
    }
  }

  setRest(active: boolean): void {
    const wasResting = this.fsm.restingActive
    this.fsm.setResting(active)
    if (active) {
      this.gaitTransition = null
      this.walkingActive = false
      this.animator.setPaused(false)
      this.animator.setAction(this.animator.currentOutfit, 'rest')
      this.lastAction = 'rest'
    } else if (wasResting && this.fsm.state === 'IDLE') {
      // 只有真实退出 REST 才回待机；每帧重复 setRest(false) 保留 IDLE 中的停步转身过渡。
      this.animator.setAction(this.animator.currentOutfit, 'idle')
      this.lastAction = 'idle'
    }
  }

  requestDirection(direction: XiaoxiAutonomyDirection): XiaoxiBehaviorEvent | null {
    const event = this.fsm.requestDirection(direction, this.gate)
    if (event) {
      this.gaitTransition = null
      this.walkingActive = false
    }
    return event
  }

  private actionForState(snapshotFacing: XiaoxiAutonomyDirection): XiaoxiAutonomyAction {
    switch (this.fsm.state) {
      case 'WALK_LEFT':
        return 'walkLeft'
      case 'WALK_RIGHT':
        return 'walkRight'
      case 'TURN':
        return this.fsm.currentTurnTarget < 0 ? 'turnLeft' : 'turnRight'
      case 'REST':
        return 'rest'
      case 'IDLE':
      case 'DRAG':
      case 'INTERACT':
      default:
        return 'idle'
    }
  }

  private createGaitTransition(kind: 'start' | 'stop', direction: XiaoxiAutonomyDirection): XiaoxiGaitTransition {
    // 起步：朝左 = turn_r2l_3..5（正面→3/4 左→左）；朝右 = turn_l2r_3..5（正面→3/4 右→右）。
    // 停步：面朝右 = turn_r2l_1..3（右→3/4 右→正面）；面朝左 = turn_l2r_1..3（左→3/4 左→正面）。
    const useLeftAction = kind === 'start' ? direction < 0 : direction > 0
    const action: XiaoxiAutonomyAction = useLeftAction ? 'turnLeft' : 'turnRight'
    const frameMs = kind === 'start' ? XIAOXI_GAIT_START_FRAME_MS : XIAOXI_GAIT_STOP_FRAME_MS
    const clip: XiaoxiGaitClip = {
      startFrame: kind === 'start' ? 2 : 0,
      frameCount: 3,
      frameMs,
      loop: false,
    }
    return {
      kind,
      action,
      clip,
      elapsedMs: 0,
      durationMs: frameMs.reduce((sum, value) => sum + value, 0),
    }
  }

  update(rawDtMs: number): XiaoxiAutonomySnapshot {
    const dtClamped = clampPetDeltaMs(rawDtMs, XIAOXI_AUTONOMY_RULES.maxDeltaMs)
    const stateBefore = this.fsm.state
    // 起步半程转身在原地完成期间冻结 WALK 计时：保证转身结束后仍有完整的 3–7s 实际散步时长。
    const holdingStartTransition = this.gaitTransition?.kind === 'start'
      && (stateBefore === 'WALK_LEFT' || stateBefore === 'WALK_RIGHT')
    let events: XiaoxiBehaviorEvent[] = []
    if (stateBefore !== 'DRAG' && stateBefore !== 'INTERACT' && stateBefore !== 'REST') {
      const motionBefore = this.motion.snapshot(stateBefore)
      const eps = XIAOXI_AUTONOMY_RULES.edgeStopEpsilonPx
      events = this.fsm.tick(holdingStartTransition ? 0 : rawDtMs, {
        atLeft: motionBefore.distToLeft <= eps,
        atRight: motionBefore.distToRight <= eps,
      })
    }

    let state = this.fsm.state
    let direction = this.fsm.currentFacing

    if (state === 'DRAG' || state === 'INTERACT' || state === 'REST') {
      // 拖拽/交互/休息覆盖态：中断当前过渡，避免恢复后继续播放过期半程转身。
      this.gaitTransition = null
    } else {
      for (const event of events) {
        if (event.type === 'startWalk') {
          this.gaitTransition = this.createGaitTransition('start', event.direction)
        } else if (event.type === 'endWalk') {
          this.gaitTransition = this.createGaitTransition('stop', this.fsm.currentFacing)
        } else if (event.type === 'turnFinished' || event.type === 'enterTurn') {
          this.gaitTransition = null
        }
      }
      if (this.gaitTransition) {
        this.gaitTransition.elapsedMs += dtClamped
        if (this.gaitTransition.elapsedMs >= this.gaitTransition.durationMs) {
          this.gaitTransition = null
        }
      }
    }

    state = this.fsm.state
    direction = this.fsm.currentFacing
    const stateAction = this.actionForState(direction)
    const action = this.gaitTransition ? this.gaitTransition.action : stateAction

    // 进入/离开 WALK 时只重置一次加速度；过渡结束切回 walkLeft/Right 时不重复清零加速度，避免起步顿挫。
    const isWalkState = state === 'WALK_LEFT' || state === 'WALK_RIGHT'
    if (isWalkState && !this.walkingActive) {
      this.motion.beginWalk(direction)
      this.walkingActive = true
    } else if (!isWalkState) {
      this.walkingActive = false
    }

    if (state !== 'DRAG' && state !== 'INTERACT' && action !== this.lastAction) {
      if (this.gaitTransition) {
        this.animator.playClip(this.animator.currentOutfit, action, this.gaitTransition.clip)
      } else {
        this.animator.setAction(this.animator.currentOutfit, action)
      }
      this.lastAction = action
      if (state === 'TURN') this.motion.stop()
    }

    // 移动更新（先于动画：动画相位只用时间，不受位移结果影响）。
    // 起步半程转身在原地播放（holdPosition），帧图先完成正面→侧身过渡再由 motion 开始位移。
    const motion = this.motion.update(rawDtMs, {
      state,
      direction,
      holdPosition: this.gaitTransition?.kind === 'start',
    })
    if (motion.edgeReached) {
      const event = this.fsm.notifyEdgeReached()
      if (event) {
        state = this.fsm.state
        this.gaitTransition = null
        this.walkingActive = false
        this.motion.stop()
        const turnAction: XiaoxiAutonomyAction = this.fsm.currentTurnTarget < 0 ? 'turnLeft' : 'turnRight'
        this.animator.setAction(this.animator.currentOutfit, turnAction)
        this.lastAction = turnAction
      }
    }

    // 实际速度方向送入防抖门控（0 会重置持续计时）。
    const velocityDirection: XiaoxiAutonomyDirection | 0 =
      motion.vx > 0.01 ? 1 : motion.vx < -0.01 ? -1 : 0
    this.gate.feed(velocityDirection, rawDtMs)

    // 动画更新：拖拽/交互冻结当前帧；其余按独立时间累加器推进。
    const paused = this.fsm.state === 'DRAG' || this.fsm.state === 'INTERACT'
    let animation: XiaoxiFrameAnimatorSnapshot
    if (paused) {
      this.animator.setPaused(true)
      animation = this.animator.snapshot()
    } else {
      this.animator.setPaused(false)
      animation = this.animator.tick(rawDtMs)
    }

    const frameFacing = resolveXiaoxiFrameBakedFacing(animation.frameKey, this.config[animation.outfit]?.[animation.action])
    // 帧自带烘焙朝向（含转身 5 帧逐帧朝向）一律不再叠加 CSS 镜像；仅无烘焙朝向的旧素材才按需镜像。
    const frameMirror = resolveXiaoxiRenderMirror({
      targetDirection: direction,
      frameKey: animation.frameKey,
      config: this.config[animation.outfit]?.[animation.action],
    })

    return {
      state: this.fsm.state,
      facing: this.fsm.currentFacing,
      frameFacing,
      frameMirror,
      motion: this.motion.snapshot(this.fsm.state),
      animation,
      idleRemainingMs: this.fsm.state === 'IDLE' ? Math.max(0, this.fsm.idlePlannedMs - this.fsm.stateElapsed) : 0,
      walkRemainingMs: this.fsm.isBasePatrolling ? Math.max(0, this.fsm.walkPlannedMs - this.fsm.stateElapsed) : 0,
      turnRemainingMs: this.fsm.state === 'TURN'
        ? Math.max(0, XIAOXI_AUTONOMY_RULES.turnDurationMs - this.fsm.turnElapsed)
        : 0,
    }
  }

  /** 统一状态归类辅助（供现有 Vue 响应式状态映射到七态 FSM 诊断/展示）。 */
  static classify(input: {
    dragging?: boolean
    interacting?: boolean
    resting?: boolean
    turning?: boolean
    walking?: boolean
    direction?: XiaoxiAutonomyDirection
  }): XiaoxiAutonomyState {
    if (input.dragging) return XIAOXI_AUTONOMY_STATES.DRAG
    if (input.interacting) return XIAOXI_AUTONOMY_STATES.INTERACT
    if (input.resting) return XIAOXI_AUTONOMY_STATES.REST
    if (input.turning) return XIAOXI_AUTONOMY_STATES.TURN
    if (input.walking) return input.direction === -1 ? XIAOXI_AUTONOMY_STATES.WALK_LEFT : XIAOXI_AUTONOMY_STATES.WALK_RIGHT
    return XIAOXI_AUTONOMY_STATES.IDLE
  }
}
