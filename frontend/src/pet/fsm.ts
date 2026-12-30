import {
  PET_ANIMATION_STATES,
  type PetAnimationStateConfig,
  type PetAnimationStateId,
} from '@/pet/animationConfig'

/**
 * 桌宠纯 TS 有限状态机（不依赖 Vue / DOM）。
 *
 * 生命周期：enter / update(dt) / exit；事件派发：enter / exit / stateChange（阶段变化）/
 * actionComplete（动作完成）/ interrupted（抢占）/ transitionRejected / grabQueued / grabApplied / grabExpired。
 *
 * 抢占与延迟衔接规则：
 * - grabbed 优先级最高（100），可立即打断所有 interruptible 的睡眠链/恢复/环境状态；
 * - falling / impact_fall 不可立即打断（interruptible=false, grabPolicy='delay'）：期间 grab 请求
 *   进入 pending 队列，待进入可打断状态（impact→recover）时自动衔接为 grabbed；队列超时（默认 2s）失效；
 * - 非法切换（未知状态、重复进入、未声明事件/切换）被拒绝并派发 transitionRejected / eventRejected。
 */

export type PetFsmEvent =
  | { type: 'enter'; state: PetAnimationStateId; from: PetAnimationStateId | null; atMs: number; reason?: string }
  | { type: 'exit'; state: PetAnimationStateId; to: PetAnimationStateId | null; atMs: number }
  | {
      type: 'stateChange'
      from: PetAnimationStateId
      to: PetAnimationStateId
      atMs: number
      reason?: string
      interrupted: boolean
      transitionMs: number
    }
  | { type: 'actionComplete'; state: PetAnimationStateId; action: string; nextState: PetAnimationStateId | null; atMs: number }
  | { type: 'interrupted'; state: PetAnimationStateId; by: PetAnimationStateId; atMs: number }
  | {
      type: 'transitionRejected'
      from: PetAnimationStateId
      to: string
      atMs: number
      reason: 'duplicate' | 'unknown' | 'illegal-transition' | 'not-interruptible'
    }
  | { type: 'grabQueued'; from: PetAnimationStateId; atMs: number; expiresAt: number }
  | { type: 'grabApplied'; from: PetAnimationStateId; atMs: number; queued: true }
  | { type: 'grabExpired'; from: PetAnimationStateId; atMs: number }
  | { type: 'eventRejected'; state: PetAnimationStateId; event: string; atMs: number }

export interface PetLifecycleContext {
  fsm: PetActionFsm
  state: PetAnimationStateId
  from: PetAnimationStateId | null
  elapsedMs: number
  now: number
}

export interface PetLifecycleHooks {
  onEnter?: (ctx: PetLifecycleContext) => void
  onUpdate?: (ctx: PetLifecycleContext, dtMs: number) => void
  onExit?: (ctx: PetLifecycleContext) => void
}

export interface PetFsmOptions {
  states?: Record<PetAnimationStateId, PetAnimationStateConfig>
  now?: () => number
  onEvent?: (event: PetFsmEvent) => void
  hooks?: Partial<Record<PetAnimationStateId, PetLifecycleHooks>>
  /** falling / impact_fall 期间排队抓取的有效期（ms）；超时后失效。 */
  grabQueueTtlMs?: number
  /** 内部子步上限（ms）；用于大 dt 时仍按小步推进，不漏阶段。 */
  maxSubStepMs?: number
}

interface PendingGrab {
  from: PetAnimationStateId
  atMs: number
  expiresAt: number
}

export class PetActionFsm {
  private readonly states: Record<PetAnimationStateId, PetAnimationStateConfig>
  private readonly nowFn: () => number
  private readonly onEvent?: (event: PetFsmEvent) => void
  private readonly hooks: Partial<Record<PetAnimationStateId, PetLifecycleHooks>>
  private readonly grabQueueTtlMs: number
  private readonly maxSubStepMs: number
  private current: PetAnimationStateId
  private elapsed = 0
  private exited = false
  private pending: PendingGrab | null = null
  private lastTransitionInfo: { from: PetAnimationStateId | null; to: PetAnimationStateId; atMs: number; transitionMs: number } | null = null

  constructor(options: PetFsmOptions = {}) {
    this.states = options.states ?? PET_ANIMATION_STATES
    this.nowFn = options.now ?? (() => Date.now())
    this.onEvent = options.onEvent
    this.hooks = options.hooks ?? {}
    this.grabQueueTtlMs = options.grabQueueTtlMs ?? 2000
    this.maxSubStepMs = Math.max(8, Math.min(100, options.maxSubStepMs ?? 50))
    this.current = 'idle'
    const now = this.nowFn()
    this.lastTransitionInfo = { from: null, to: 'idle', atMs: now, transitionMs: this.cfg('idle').transitionMs }
    this.emit({ type: 'enter', state: 'idle', from: null, atMs: now, reason: 'init' })
    this.hook('idle')?.onEnter?.(this.context(null, now))
  }

  get state(): PetAnimationStateId {
    return this.current
  }

  get currentConfig(): PetAnimationStateConfig {
    return this.cfg(this.current)
  }

  get elapsedMs(): number {
    return this.elapsed
  }

  get progress(): number {
    const cfg = this.cfg(this.current)
    if (cfg.loop || !cfg.durationMs || cfg.durationMs <= 0) return 0
    return Math.min(1, Math.max(0, this.elapsed / cfg.durationMs))
  }

  get remainingMs(): number | null {
    const cfg = this.cfg(this.current)
    if (cfg.loop || !cfg.durationMs) return null
    return Math.max(0, cfg.durationMs - this.elapsed)
  }

  get frameIndex(): number {
    const cfg = this.cfg(this.current)
    const total = Math.max(1, cfg.poses.length)
    const raw = Math.floor((this.elapsed / 1000) * cfg.fps)
    if (cfg.loop) return ((raw % total) + total) % total
    return Math.max(0, Math.min(total - 1, raw))
  }

  get isInterruptible(): boolean {
    return this.cfg(this.current).interruptible
  }

  get pendingGrab(): boolean {
    return this.pending !== null
  }

  get lastTransition(): { from: PetAnimationStateId | null; to: PetAnimationStateId; atMs: number; transitionMs: number } | null {
    return this.lastTransitionInfo
  }

  /** 当前状态配置中声明的合法事件目标。 */
  canRequest(event: string): boolean {
    if (event === 'grab') return this.current !== 'grabbed'
    return Boolean(this.cfg(this.current).events?.[event])
  }

  /**
   * 外部状态切换（遵循声明事件 / grabbed 抢占 / 不可打断保护）。
   * 非法目标、重复进入、未声明切换都会被拒绝并返回 false。
   */
  enter(next: string, opts: { force?: boolean; reason?: string; now?: number } = {}): boolean {
    const now = opts.now ?? this.nowFn()
    if (!this.isState(next)) {
      this.reject(String(next), 'unknown', now)
      return false
    }
    const target = next as PetAnimationStateId
    const cfg = this.cfg(this.current)
    if (!opts.force) {
      if (target === this.current && !this.exited) {
        this.reject(target, 'duplicate', now)
        return false
      }
      if (target === 'grabbed') {
        return this.handleGrabRequest(now)
      }
      const declared = Object.values(cfg.events ?? {}).includes(target)
      if (!declared) {
        this.reject(target, cfg.interruptible ? 'illegal-transition' : 'not-interruptible', now)
        return false
      }
      return this.transition(target, { now, reason: opts.reason ?? 'enter', interrupted: false, force: true })
    }
    return this.transition(target, { now, reason: opts.reason ?? 'force', interrupted: false, force: true })
  }

  /** 事件驱动切换：sleep / wake / grab / release / ground / 环境态切换等。 */
  request(event: string, opts: { now?: number } | number = {}): boolean {
    const now = typeof opts === 'number' ? opts : (opts.now ?? this.nowFn())
    if (this.exited) {
      this.emit({ type: 'eventRejected', state: this.current, event, atMs: now })
      return false
    }
    if (event === 'grab') return this.handleGrabRequest(now)
    const cfg = this.cfg(this.current)
    const target = cfg.events?.[event]
    if (!target) {
      this.emit({ type: 'eventRejected', state: this.current, event, atMs: now })
      return false
    }
    if (target === this.current) {
      this.reject(target, 'duplicate', now)
      return false
    }
    // 已声明的事件属于该状态的合法出口（如 grabbed.release / falling.ground / sleeping.wake）。
    return this.transition(target, { now, reason: event, interrupted: false, force: true })
  }

  /** 推进时间：内部按 maxSubStepMs 细分，自动衔接 nextState，处理排队抓取与过期。 */
  update(dtMs: number, nowOpt?: number): void {
    if (this.exited || !Number.isFinite(dtMs) || dtMs <= 0) return
    const now = nowOpt ?? this.nowFn()
    let remaining = Math.min(dtMs, 10_000)
    const stepMs = this.maxSubStepMs
    let guard = 0
    while (remaining > 0.0001 && guard < 400) {
      guard += 1
      const step = Math.min(stepMs, remaining)
      remaining -= step
      this.elapsed += step
      const cfg = this.cfg(this.current)
      this.hook(this.current)?.onUpdate?.(this.context(this.lastTransitionInfo?.from ?? null, now), step)

      if (!cfg.loop && cfg.durationMs && this.elapsed >= cfg.durationMs) {
        const completedState = this.current
        const next = cfg.nextState
        this.elapsed = cfg.durationMs
        this.emit({
          type: 'actionComplete',
          state: completedState,
          action: cfg.action ?? completedState,
          nextState: next,
          atMs: now,
        })
        if (next) {
          this.transition(next, { now, reason: 'auto', interrupted: false, force: true })
        }
      }

      if (this.pending) {
        if (now >= this.pending.expiresAt) {
          const expiredFrom = this.pending.from
          this.pending = null
          this.emit({ type: 'grabExpired', from: expiredFrom, atMs: now })
        } else if (this.cfg(this.current).interruptible) {
          const from = this.current
          this.pending = null
          this.transition('grabbed', { now, reason: 'queued-grab', interrupted: true, force: true })
          this.emit({ type: 'grabApplied', from, atMs: now, queued: true })
        }
      }
    }
  }

  /** 离开当前状态（卸载/停用）：调用 onExit 并派发 exit；之后 update 不再推进。 */
  exit(opts: { now?: number } = {}): void {
    if (this.exited) return
    const now = opts.now ?? this.nowFn()
    const state = this.current
    this.hook(state)?.onExit?.(this.context(this.lastTransitionInfo?.from ?? null, now))
    this.emit({ type: 'exit', state, to: null, atMs: now })
    this.exited = true
    this.pending = null
  }

  /** 重新从 idle 开始（调试重置/恢复）：清空队列与计时，并触发退出/进入钩子。 */
  reset(opts: { now?: number } = {}): void {
    const now = opts.now ?? this.nowFn()
    const from = this.current
    const wasExited = this.exited
    if (!wasExited) {
      this.hook(from)?.onExit?.(this.context(null, now))
      this.emit({ type: 'exit', state: from, to: 'idle', atMs: now })
    }
    this.exited = false
    this.pending = null
    this.elapsed = 0
    this.current = 'idle'
    this.lastTransitionInfo = { from: wasExited ? null : from, to: 'idle', atMs: now, transitionMs: this.cfg('idle').transitionMs }
    this.emit({ type: 'enter', state: 'idle', from: wasExited ? null : from, atMs: now, reason: 'reset' })
    this.hook('idle')?.onEnter?.(this.context(wasExited ? null : from, now))
  }

  // ---------------------------------------------------------------- internal

  private isState(value: string): boolean {
    return Object.prototype.hasOwnProperty.call(this.states, value)
  }

  private cfg(state: PetAnimationStateId): PetAnimationStateConfig {
    return this.states[state] ?? this.states.idle
  }

  private emit(event: PetFsmEvent): void {
    this.onEvent?.(event)
  }

  private hook(state: PetAnimationStateId): PetLifecycleHooks | undefined {
    return this.hooks[state]
  }

  private context(from: PetAnimationStateId | null, now: number): PetLifecycleContext {
    return { fsm: this, state: this.current, from, elapsedMs: this.elapsed, now }
  }

  private reject(to: string, reason: 'duplicate' | 'unknown' | 'illegal-transition' | 'not-interruptible', now: number): void {
    this.emit({ type: 'transitionRejected', from: this.current, to, atMs: now, reason })
  }

  private handleGrabRequest(now: number): boolean {
    const cfg = this.cfg(this.current)
    if (this.current === 'grabbed') {
      this.reject('grabbed', 'duplicate', now)
      return false
    }
    if (!cfg.interruptible || cfg.grabPolicy === 'delay') {
      if (cfg.grabPolicy === 'reject') {
        this.reject('grabbed', 'not-interruptible', now)
        return false
      }
      if (!this.pending) {
        this.pending = { from: this.current, atMs: now, expiresAt: now + this.grabQueueTtlMs }
        this.emit({ type: 'grabQueued', from: this.current, atMs: now, expiresAt: now + this.grabQueueTtlMs })
      }
      return false
    }
    return this.transition('grabbed', { now, reason: 'grab', interrupted: true, force: true })
  }

  private transition(
    next: PetAnimationStateId,
    opts: { now: number; reason: string; interrupted: boolean; force: boolean },
  ): boolean {
    const from = this.current
    const wasExited = this.exited
    const previousCfg = this.cfg(from)
    if (!wasExited) {
      this.hook(from)?.onExit?.(this.context(this.lastTransitionInfo?.from ?? null, opts.now))
      this.emit({ type: 'exit', state: from, to: next, atMs: opts.now })
    }
    const targetCfg = this.cfg(next)
    this.exited = false
    this.current = next
    this.elapsed = 0
    if (next === 'idle' || next === 'grabbed') this.pending = null
    this.lastTransitionInfo = { from: wasExited ? null : from, to: next, atMs: opts.now, transitionMs: targetCfg.transitionMs }
    if (opts.interrupted && !wasExited && previousCfg.id !== next) {
      this.emit({ type: 'interrupted', state: from, by: next, atMs: opts.now })
    }
    this.emit({ type: 'stateChange', from: wasExited ? from : from, to: next, atMs: opts.now, reason: opts.reason, interrupted: opts.interrupted, transitionMs: targetCfg.transitionMs })
    this.emit({ type: 'enter', state: next, from: wasExited ? null : from, atMs: opts.now, reason: opts.reason })
    this.hook(next)?.onEnter?.(this.context(wasExited ? null : from, opts.now))
    return true
  }
}
