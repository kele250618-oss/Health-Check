import {
  XIAO_XI_ACTION_COOLDOWN_MS,
  XIAO_XI_ACTION_IDLE_STATE,
  XIAO_XI_ACTION_LIBRARY,
  XIAO_XI_ACTION_MAX_DELTA_MS,
  resolveXiaoXiActionDurationMs,
  resolveXiaoXiActionFrameIndex,
  type XiaoXiActionFlowConfig,
  type XiaoXiActionFlowId,
} from '@/config/xiaoxiActionFlow'
import { clampPetDeltaMs } from '@/pet/PetAnimationFSM'

/**
 * 小析「行动流库」动画状态机（纯 TS，不依赖 DOM / Vue，可单测）。
 *
 * 规则：
 * - 空闲态 idle；`play(id)` 进入行动流播放（同一时刻只允许一条，播放期间动作锁拒绝抢占）；
 * - `update(rawDtMs)` 推进：单帧 dt 先钳制到 maxDeltaMs（默认 50ms），切后台/掉帧不跨帧跳变；
 * - 非循环行动流（loop=false）播放到 `frameCount / fps` 秒后自动完成，平滑回落到 `nextState`（idle）；
 * - 完成后进入冷却（cooldownMs，默认 350ms），冷却期内再次 `play` 被拒绝，避免连点鬼畜抖动；
 * - 循环行动流（loop=true）持续循环，直到外部 `cancel()`。
 */

export type XiaoXiActionState = 'idle' | XiaoXiActionFlowId
export type XiaoXiActionRejectReason = 'unknown' | 'locked' | 'cooldown'

export interface XiaoXiActionFlowSnapshot {
  state: XiaoXiActionState
  actionId: XiaoXiActionFlowId | null
  frameIndex: number
  elapsedMs: number
  /** 0..1（仅非循环播放中有效，其余为 0）。 */
  progress: number
  playing: boolean
  cooldownRemainingMs: number
}

export interface XiaoXiActionFlowMachineOptions {
  library?: Record<string, XiaoXiActionFlowConfig>
  cooldownMs?: number
  maxDeltaMs?: number
  onStateChange?: (state: XiaoXiActionState, previous: XiaoXiActionState, actionId: XiaoXiActionFlowId | null) => void
  onReject?: (reason: XiaoXiActionRejectReason, actionId: string) => void
  onComplete?: (actionId: XiaoXiActionFlowId, nextState: XiaoXiActionState) => void
}

export class XiaoXiActionFlowMachine {
  private readonly library: Record<string, XiaoXiActionFlowConfig>
  private readonly cooldownMs: number
  private readonly maxDeltaMs: number
  private readonly onStateChange?: XiaoXiActionFlowMachineOptions['onStateChange']
  private readonly onReject?: XiaoXiActionFlowMachineOptions['onReject']
  private readonly onComplete?: XiaoXiActionFlowMachineOptions['onComplete']
  private state: XiaoXiActionState = XIAO_XI_ACTION_IDLE_STATE
  private actionId: XiaoXiActionFlowId | null = null
  private elapsed = 0
  private frameIndex = 0
  private cooldownRemaining = 0
  private lastReject: XiaoXiActionRejectReason | null = null

  constructor(options: XiaoXiActionFlowMachineOptions = {}) {
    this.library = options.library ?? (XIAO_XI_ACTION_LIBRARY as unknown as Record<string, XiaoXiActionFlowConfig>)
    this.cooldownMs = Number.isFinite(options.cooldownMs) && (options.cooldownMs as number) >= 0
      ? Math.trunc(options.cooldownMs as number)
      : XIAO_XI_ACTION_COOLDOWN_MS
    this.maxDeltaMs = Number.isFinite(options.maxDeltaMs) && (options.maxDeltaMs as number) > 0
      ? Math.min(200, options.maxDeltaMs as number)
      : XIAO_XI_ACTION_MAX_DELTA_MS
    this.onStateChange = options.onStateChange
    this.onReject = options.onReject
    this.onComplete = options.onComplete
  }

  get playing(): boolean {
    return this.actionId !== null
  }

  get currentState(): XiaoXiActionState {
    return this.state
  }

  get currentAction(): XiaoXiActionFlowConfig | null {
    return this.actionId ? this.library[this.actionId] ?? null : null
  }

  get currentFrameIndex(): number {
    return this.frameIndex
  }

  get currentElapsedMs(): number {
    return this.elapsed
  }

  get cooldownMsRemaining(): number {
    return this.cooldownRemaining
  }

  /** 最近一次被拒绝原因（成功 play 或 reset 后清空）。 */
  get lastRejectReason(): XiaoXiActionRejectReason | null {
    return this.lastReject
  }

  get snapshot(): XiaoXiActionFlowSnapshot {
    const cfg = this.currentAction
    const duration = cfg ? resolveXiaoXiActionDurationMs(cfg) : null
    return {
      state: this.state,
      actionId: this.actionId,
      frameIndex: this.frameIndex,
      elapsedMs: this.elapsed,
      progress: cfg && duration ? Math.min(1, Math.max(0, this.elapsed / duration)) : 0,
      playing: this.actionId !== null,
      cooldownRemainingMs: this.cooldownRemaining,
    }
  }

  /**
   * 请求播放行动流：未知 id / 播放中（动作锁）/ 冷却中均拒绝并返回 false。
   * 成功进入后 elapsed=0、frameIndex=0，回到首帧重新起播。
   */
  play(actionId: string): boolean {
    const cfg = Object.prototype.hasOwnProperty.call(this.library, actionId) ? this.library[actionId] : null
    if (!cfg) {
      this.reject('unknown', actionId)
      return false
    }
    if (this.actionId !== null) {
      this.reject('locked', actionId)
      return false
    }
    if (this.cooldownRemaining > 0) {
      this.reject('cooldown', actionId)
      return false
    }
    const previous = this.state
    const nextId = cfg.id as XiaoXiActionFlowId
    this.actionId = nextId
    this.state = nextId
    this.elapsed = 0
    this.frameIndex = 0
    this.lastReject = null
    this.onStateChange?.(this.state, previous, nextId)
    return true
  }

  /** 按帧推进；返回推进后的只读快照。dt 先经过 clamp（≤ maxDeltaMs）。 */
  update(rawDtMs: number): XiaoXiActionFlowSnapshot {
    const dt = clampPetDeltaMs(rawDtMs, this.maxDeltaMs)
    if (dt <= 0) return this.snapshot
    if (this.actionId === null) {
      if (this.cooldownRemaining > 0) {
        this.cooldownRemaining = Math.max(0, this.cooldownRemaining - dt)
      }
      return this.snapshot
    }
    const cfg = this.currentAction
    if (!cfg) {
      this.finishAction()
      return this.snapshot
    }
    this.elapsed += dt
    const duration = resolveXiaoXiActionDurationMs(cfg)
    if (!cfg.loop && duration !== null && this.elapsed >= duration) {
      // 非循环行动流播完：停在末帧后回落到 nextState（idle），并开始冷却计时。
      this.elapsed = duration
      this.frameIndex = resolveXiaoXiActionFrameIndex(cfg, duration)
      this.finishAction()
      return this.snapshot
    }
    this.frameIndex = resolveXiaoXiActionFrameIndex(cfg, this.elapsed)
    return this.snapshot
  }

  /** 主动打断当前行动流并回到 idle（不计冷却，用于换装/隐藏/重置等场景）。 */
  cancel(): void {
    if (this.actionId === null && this.state === XIAO_XI_ACTION_IDLE_STATE) return
    this.finishAction(false)
  }

  /** 调试/重置：回到 idle 并清空冷却与已播放时长。 */
  reset(): void {
    const previous = this.state
    this.state = XIAO_XI_ACTION_IDLE_STATE
    this.actionId = null
    this.elapsed = 0
    this.frameIndex = 0
    this.cooldownRemaining = 0
    this.lastReject = null
    if (previous !== XIAO_XI_ACTION_IDLE_STATE) {
      this.onStateChange?.(this.state, previous, null)
    }
  }

  private finishAction(withCooldown = true): void {
    const finished = this.actionId
    const previous = this.state
    this.actionId = null
    this.state = XIAO_XI_ACTION_IDLE_STATE
    this.elapsed = 0
    this.frameIndex = 0
    this.cooldownRemaining = withCooldown ? this.cooldownMs : 0
    this.onStateChange?.(this.state, previous, finished)
    if (finished) this.onComplete?.(finished, this.state)
  }

  private reject(reason: XiaoXiActionRejectReason, actionId: string): void {
    this.lastReject = reason
    this.onReject?.(reason, actionId)
  }
}
