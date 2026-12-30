/**
 * 桌宠前后端低频同步（纯 TS，不依赖 Vue / axios；transport 可注入，便于单测与优雅降级）。
 *
 * 设计约束：
 * - 仅初始化时 GET /api/pet/state 一次（无轮询、无 WebSocket 逐帧指令）；
 * - 关键节点（入睡完成、醒来、拖拽结束、落地恢复完成、重置）防抖后 POST /api/pet/state 与 /api/pet/interactions；
 * - 所有请求 fire-and-forget，失败只标记 offline 并回调，不抛错、不阻塞动画；
 * - 交互带有幂等键（同键重放由后端返回 duplicate 且不重复累加亲密度）；
 * - 失败降级但不永久锁死：单次网络抖动时保留有限待发队列（默认 20 条、按 idempotencyKey 去重），
 *   通过 window online 事件，或下一次关键交互/状态同步在最小退避间隔后恢复同步；
 * - 恢复尝试有指数退避（默认 1.5s 起，上限 10s），不轮询、不在失败后自动连续重试；
 * - 离线期间本地状态优先：不阻塞动画；待发交互保留在内存队列中等待恢复，超出上限丢弃最旧项。
 */

export type PetInteractionType =
  | 'sleep_with_blanket'
  | 'wake_up'
  | 'drag_drop'
  | 'fall_recover'
  | 'comfort'
  | 'reset_position'

export interface PetBlanketState {
  x: number
  y: number
  unlocked: boolean
  visible: boolean
}

export interface PetStatePayload {
  x: number
  y: number
  state: string
  facing: 'left' | 'right'
  sleeping: boolean
  scale: number
  blanket: PetBlanketState
  viewportWidth: number
  viewportHeight: number
}

export interface PetInteractionPayload {
  type: PetInteractionType
  idempotencyKey: string
  payload?: Record<string, unknown>
}

export interface PetInteractionView {
  id: number
  type: string
  idempotencyKey: string
  intimacyDelta: number
  intimacyTotal: number
  duplicate: boolean
  payload: Record<string, unknown>
  createdAt: string
}

export interface PetStateView {
  x: number
  y: number
  state: string
  facing: 'left' | 'right'
  sleeping: boolean
  scale: number
  blanket: PetBlanketState
  intimacy: number
  persisted: boolean
  updatedAt: string | null
  recentInteractions: Array<Omit<PetInteractionView, 'duplicate'>>
  interactionCount: number
}

export interface PetSyncTransport {
  getState(): Promise<PetStateView>
  postState(body: PetStatePayload): Promise<PetStateView>
  postInteraction(body: PetInteractionPayload): Promise<PetInteractionView>
}

export type PetStateSyncStatus = 'idle' | 'online' | 'offline'

export interface PetStateSyncOptions {
  transport: PetSyncTransport
  getSnapshot: () => PetStatePayload
  debounceMs?: number
  /** 失败后的最小恢复退避间隔（ms），默认 1500；下一次关键交互/online 恢复开始前至少等待该间隔。 */
  minRetryIntervalMs?: number
  /** 失败后的最大退避间隔（ms），默认 10000。 */
  maxRetryIntervalMs?: number
  /** 离线期间保留的待发送交互上限（按 idempotencyKey 去重，超出丢弃最旧），默认 20。 */
  maxPendingInteractions?: number
  now?: () => number
  random?: () => number
  onStatus?: (status: PetStateSyncStatus) => void
  onInteraction?: (view: PetInteractionView) => void
  onError?: (error: unknown, context: 'init' | 'state' | 'interaction') => void
}

/** 生成符合后端约束（8..80 位、[A-Za-z0-9:_-]）的幂等键。 */
export function buildInteractionKey(type: PetInteractionType, nowMs = Date.now(), random = Math.random()): string {
  const safeType = String(type).replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 32)
  const t = Math.max(0, Math.round(Number.isFinite(nowMs) ? nowMs : Date.now()))
  const r = Number.isFinite(random) ? Math.min(0.999999999, Math.max(0, random)) : 0
  const suffix = Math.floor(r * 36 ** 8)
    .toString(36)
    .padStart(6, '0')
    .slice(0, 8)
  return `pet:${safeType}:${t}:${suffix}`
}

interface PendingInteraction {
  type: PetInteractionType
  idempotencyKey: string
  payload?: Record<string, unknown>
}

const DEFAULT_MIN_RETRY_INTERVAL_MS = 1500
const DEFAULT_MAX_RETRY_INTERVAL_MS = 10000
const DEFAULT_MAX_PENDING_INTERACTIONS = 20

export class PetStateSync {
  private readonly transport: PetSyncTransport
  private readonly getSnapshot: () => PetStatePayload
  private readonly debounceMs: number
  private readonly minRetryIntervalMs: number
  private readonly maxRetryIntervalMs: number
  private readonly maxPendingInteractions: number
  private readonly now: () => number
  private readonly random: () => number
  private readonly onStatus?: (status: PetStateSyncStatus) => void
  private readonly onInteraction?: (view: PetInteractionView) => void
  private readonly onError?: (error: unknown, context: 'init' | 'state' | 'interaction') => void

  private initPromise: Promise<PetStateView | null> | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private pendingState = false
  private interactions: PendingInteraction[] = []
  private statusValue: PetStateSyncStatus = 'idle'
  private lastStateValue: PetStateView | null = null
  private intimacyValue = 0
  private disposed = false
  private inFlight: Promise<void> | null = null
  private retryBackoffMs: number
  private retryAt = 0

  constructor(options: PetStateSyncOptions) {
    this.transport = options.transport
    this.getSnapshot = options.getSnapshot
    this.debounceMs = Math.max(0, options.debounceMs ?? 700)
    this.minRetryIntervalMs = Math.max(0, options.minRetryIntervalMs ?? DEFAULT_MIN_RETRY_INTERVAL_MS)
    this.maxRetryIntervalMs = Math.max(this.minRetryIntervalMs, options.maxRetryIntervalMs ?? DEFAULT_MAX_RETRY_INTERVAL_MS)
    const maxPending = options.maxPendingInteractions ?? DEFAULT_MAX_PENDING_INTERACTIONS
    this.maxPendingInteractions = Number.isFinite(maxPending)
      ? Math.min(DEFAULT_MAX_PENDING_INTERACTIONS, Math.max(1, Math.floor(maxPending)))
      : DEFAULT_MAX_PENDING_INTERACTIONS
    this.now = options.now ?? (() => Date.now())
    this.random = options.random ?? (() => Math.random())
    this.onStatus = options.onStatus
    this.onInteraction = options.onInteraction
    this.onError = options.onError
    this.retryBackoffMs = this.minRetryIntervalMs
    this.bindOnline()
  }

  get status(): PetStateSyncStatus {
    return this.statusValue
  }

  get lastState(): PetStateView | null {
    return this.lastStateValue
  }

  get intimacy(): number {
    return this.intimacyValue
  }

  get pendingInteractionCount(): number {
    return this.interactions.length
  }

  /** 仅初始化时 GET 一次；失败进入 offline 但保留可恢复能力（不抛错、不阻塞）。 */
  init(): Promise<PetStateView | null> {
    if (this.initPromise) return this.initPromise
    this.initPromise = this.initInternal()
    return this.initPromise
  }

  /** 防抖同步状态快照（合并短时间内的多次调用，只发最新快照）；离线下保留并在退避后尝试恢复。 */
  scheduleStateSync(): void {
    if (this.disposed) return
    this.pendingState = true
    if (this.isOffline()) {
      this.scheduleOfflineRetry()
      return
    }
    this.armTimer()
  }

  /**
   * 记录一次关键交互（入队，防抖后与状态一起发送）；返回幂等键。
   * 离线期间仍入队（有界、按幂等键去重），等待 online 事件或退避后的下一次关键节点恢复发送。
   */
  recordInteraction(type: PetInteractionType, payload?: Record<string, unknown>): string {
    const key = buildInteractionKey(type, this.now(), this.random())
    if (this.disposed) return key
    this.enqueueInteraction({ type, idempotencyKey: key, ...(payload !== undefined ? { payload } : {}) })
    this.pendingState = true
    if (this.isOffline()) {
      this.scheduleOfflineRetry()
    } else {
      this.armTimer()
    }
    return key
  }

  /** 按既有幂等键重放一次交互（例如失败重试）：成功返回服务端记录（可能 duplicate=true）。 */
  async replayInteraction(
    type: PetInteractionType,
    idempotencyKey: string,
    payload?: Record<string, unknown>,
  ): Promise<PetInteractionView | null> {
    try {
      const view = await this.transport.postInteraction({ type, idempotencyKey, ...(payload !== undefined ? { payload } : {}) })
      if (this.disposed) return null
      this.applyInteractionView(view)
      this.markOnline()
      return view
    } catch (error) {
      if (this.disposed) return null
      this.markOffline(error, 'interaction')
      return null
    }
  }

  /** 立即发送当前排队的状态与交互（卸载前/测试用）；离线时保留恢复定时器，不额外发请求；恢复中则等待恢复完成。 */
  flush(): Promise<void> {
    if (this.inFlight) return this.inFlight
    if (this.disposed || this.isOffline()) return Promise.resolve()
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.inFlight = this.flushInternal(false).finally(() => {
      this.inFlight = null
      // 请求期间第二次防抖已到期时，不能吞掉后到的落地/唤醒事件。
      if (!this.disposed && this.pendingState && !this.isOffline() && this.timer === null) this.armTimer()
    })
    return this.inFlight
  }

  dispose(): void {
    this.disposed = true
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.pendingState = false
    this.interactions = []
    this.unbindOnline()
  }

  // ---------------------------------------------------------------- internal

  private async initInternal(): Promise<PetStateView | null> {
    try {
      const view = await this.transport.getState()
      if (this.disposed) return null
      this.lastStateValue = view
      this.intimacyValue = Number.isFinite(view.intimacy) ? view.intimacy : 0
      this.markOnline()
      return view
    } catch (error) {
      if (this.disposed) return null
      this.markOffline(error, 'init')
      return null
    }
  }

  private bindOnline(): void {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return
    window.addEventListener('online', this.handleOnlineEvent)
  }

  private unbindOnline(): void {
    if (typeof window === 'undefined' || typeof window.removeEventListener !== 'function') return
    window.removeEventListener('online', this.handleOnlineEvent)
  }

  private readonly handleOnlineEvent = (): void => {
    void this.handleOnline()
  }

  /** 浏览器恢复联网：立即重置退避并尝试恢复（仅一次，不形成轮询）。 */
  private async handleOnline(): Promise<void> {
    if (this.disposed) return
    this.resetBackoff()
    if (this.statusValue !== 'offline') return
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    await this.recover()
  }

  /** 尝试从 offline 恢复：必要时重新 GET 初始化，再补发保留的状态/交互队列。 */
  private async recover(): Promise<void> {
    if (this.disposed) return
    if (this.inFlight) return this.inFlight
    if (this.statusValue !== 'offline') {
      await this.flush()
      return
    }
    this.inFlight = (async () => {
      try {
        if (this.lastStateValue === null) {
          this.initPromise = null
          const view = await this.init()
          if (!view) return
        }
        if (this.pendingState || this.interactions.length > 0) {
          await this.flushInternal(true)
        } else {
          this.markOnline()
        }
      } finally {
        this.inFlight = null
      }
    })()
    return this.inFlight
  }

  private armTimer(delay = this.debounceMs): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = null
      void this.onTimer()
    }, Math.max(0, delay))
  }

  private async onTimer(): Promise<void> {
    if (this.disposed) return
    if (this.statusValue === 'offline') {
      const wait = this.retryAt - this.now()
      if (wait > 0) {
        this.armTimer(wait)
        return
      }
      await this.recover()
      return
    }
    await this.flush()
  }

  /** 离线期间的关键节点：只在满足最小退避后安排一次恢复尝试（不立即重试、不轮询）。 */
  private scheduleOfflineRetry(): void {
    if (this.disposed) return
    const wait = this.retryAt - this.now()
    this.armTimer(wait > 0 ? wait : this.debounceMs)
  }

  private isOffline(): boolean {
    return this.statusValue === 'offline'
  }

  private setStatus(status: PetStateSyncStatus): void {
    if (this.disposed) return
    if (this.statusValue === status) return
    this.statusValue = status
    this.onStatus?.(status)
  }

  private resetBackoff(): void {
    this.retryBackoffMs = this.minRetryIntervalMs
    this.retryAt = 0
  }

  private markOnline(): void {
    this.resetBackoff()
    this.setStatus('online')
  }

  /** 标记离线：保留待发队列与待同步状态，设置下次允许恢复的最早时间（指数退避）。 */
  private markOffline(error: unknown, context: 'init' | 'state' | 'interaction'): void {
    if (this.disposed) return
    this.retryAt = this.now() + this.retryBackoffMs
    this.retryBackoffMs = Math.min(
      this.maxRetryIntervalMs,
      Math.max(this.minRetryIntervalMs, this.retryBackoffMs * 2 || this.minRetryIntervalMs),
    )
    this.setStatus('offline')
    this.onError?.(error, context)
  }

  private enqueueInteraction(item: PendingInteraction): void {
    if (this.interactions.some((existing) => existing.idempotencyKey === item.idempotencyKey)) return
    this.interactions.push(item)
    this.trimInteractions()
  }

  /** 失败重排：先放回失败/未发送项，再拼上请求期间新入队的项；按幂等键去重并保留最新 N 条。 */
  private enqueueInteractions(items: PendingInteraction[]): void {
    const seen = new Set<string>()
    const merged: PendingInteraction[] = []
    for (const item of [...items, ...this.interactions]) {
      if (seen.has(item.idempotencyKey)) continue
      seen.add(item.idempotencyKey)
      merged.push(item)
    }
    this.interactions = merged
    this.trimInteractions()
  }

  private trimInteractions(): void {
    if (this.interactions.length > this.maxPendingInteractions) {
      this.interactions = this.interactions.slice(this.interactions.length - this.maxPendingInteractions)
    }
  }

  private applyInteractionView(view: PetInteractionView): void {
    if (typeof view.intimacyTotal === 'number' && Number.isFinite(view.intimacyTotal)) {
      this.intimacyValue = view.intimacyTotal
      if (this.lastStateValue) this.lastStateValue = { ...this.lastStateValue, intimacy: view.intimacyTotal }
    }
    this.onInteraction?.(view)
  }

  /**
   * 发送待同步状态与交互。
   * @param allowWhileOffline 仅由 recover() 在确认可尝试恢复时传入 true；此时状态保持 offline 直到全部成功，
   *        失败会重新标记 offline 并保留队列，避免向 UI 暴露短暂的“假在线”。
   */
  private async flushInternal(allowWhileOffline = false): Promise<void> {
    if (this.disposed || (!allowWhileOffline && this.isOffline())) return
    const shouldPostState = this.pendingState
    const queued = this.interactions
    this.pendingState = false
    this.interactions = []
    if (!shouldPostState && queued.length === 0) return

    if (shouldPostState) {
      try {
        const snapshot = this.getSnapshot()
        const view = await this.transport.postState(snapshot)
        if (this.disposed) return
        this.lastStateValue = view
        if (typeof view.intimacy === 'number' && Number.isFinite(view.intimacy)) {
          this.intimacyValue = view.intimacy
        }
      } catch (error) {
        if (this.disposed) return
        // 状态未送达：保留最新快照待下次重发，并保留已排队交互。
        this.pendingState = true
        this.enqueueInteractions(queued)
        this.markOffline(error, 'state')
        return
      }
    }

    let index = 0
    let failed = false
    for (; index < queued.length; index += 1) {
      if (this.disposed) return
      const item = queued[index]
      try {
        const view = await this.transport.postInteraction({
          type: item.type,
          idempotencyKey: item.idempotencyKey,
          ...(item.payload !== undefined ? { payload: item.payload } : {}),
        })
        if (this.disposed) return
        this.applyInteractionView(view)
      } catch (error) {
        if (this.disposed) return
        // 失败项与尚未发送项按原顺序放回队列（与请求期间新入队项合并去重），等待恢复。
        this.enqueueInteractions(queued.slice(index))
        this.markOffline(error, 'interaction')
        failed = true
        break
      }
    }
    if (!failed && !this.disposed) this.markOnline()
  }
}
