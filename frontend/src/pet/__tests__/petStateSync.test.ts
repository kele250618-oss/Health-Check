import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  PetStateSync,
  buildInteractionKey,
  type PetInteractionPayload,
  type PetInteractionView,
  type PetStatePayload,
  type PetStateSyncStatus,
  type PetStateView,
  type PetSyncTransport,
} from '@/pet/petStateSync'

function stateView(overrides: Partial<PetStateView> = {}): PetStateView {
  return {
    x: 1120,
    y: 712,
    state: 'idle',
    facing: 'right',
    sleeping: false,
    scale: 1,
    blanket: { x: 1040, y: 712, unlocked: true, visible: true },
    intimacy: 0,
    persisted: false,
    updatedAt: null,
    recentInteractions: [],
    interactionCount: 0,
    ...overrides,
  }
}

function interactionView(overrides: Partial<PetInteractionView> = {}): PetInteractionView {
  return {
    id: 1,
    type: 'sleep_with_blanket',
    idempotencyKey: 'pet-sleep_with_blanket-1',
    intimacyDelta: 5,
    intimacyTotal: 5,
    duplicate: false,
    payload: {},
    createdAt: '2026-12-30T17:30:00',
    ...overrides,
  }
}

function payload(overrides: Partial<PetStatePayload> = {}): PetStatePayload {
  return {
    x: 1120,
    y: 712,
    state: 'idle',
    facing: 'right',
    sleeping: false,
    scale: 1,
    blanket: { x: 1040, y: 712, unlocked: true, visible: true },
    viewportWidth: 1280,
    viewportHeight: 720,
    ...overrides,
  }
}

function makeTransport() {
  const calls = { get: 0, postState: [] as PetStatePayload[], postInteraction: [] as PetInteractionPayload[] }
  const transport: PetSyncTransport = {
    getState: vi.fn(async () => {
      calls.get += 1
      return stateView()
    }),
    postState: vi.fn(async (body: PetStatePayload) => {
      calls.postState.push(body)
      return stateView({ ...body, persisted: true, intimacy: 5 })
    }),
    postInteraction: vi.fn(async (body: PetInteractionPayload) => {
      calls.postInteraction.push(body)
      return interactionView({ id: calls.postInteraction.length, idempotencyKey: body.idempotencyKey, type: body.type })
    }),
  }
  return { transport, calls }
}

describe('pet state sync: 初始化 GET 一次 / 低频防抖 POST / 幂等交互 / 后端不可用降级', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('初始化仅 GET /api/pet/state 一次（无轮询）；重复 init 复用结果', async () => {
    const { transport, calls } = makeTransport()
    const sync = new PetStateSync({ transport, getSnapshot: () => payload() })
    const first = await sync.init()
    expect(first?.state).toBe('idle')
    expect(calls.get).toBe(1)
    await sync.init()
    await sync.init()
    expect(calls.get).toBe(1)

    // 长时间运行不会轮询
    await vi.advanceTimersByTimeAsync(60_000)
    expect(calls.get).toBe(1)
    sync.dispose()
  })

  it('GET 失败时优雅降级：不抛错、状态 offline、继续本地运行', async () => {
    const { transport } = makeTransport()
    vi.mocked(transport.getState).mockRejectedValueOnce(new Error('network down'))
    const statuses: PetStateSyncStatus[] = []
    const sync = new PetStateSync({ transport, getSnapshot: () => payload(), onStatus: (s) => statuses.push(s) })
    await expect(sync.init()).resolves.toBeNull()
    expect(sync.status).toBe('offline')
    expect(statuses).toContain('offline')
    // 后续关键节点仍可排队；失败不抛出
    sync.recordInteraction('sleep_with_blanket')
    await vi.advanceTimersByTimeAsync(900)
    expect(sync.status).toBe('offline')
    sync.dispose()
  })

  it('防抖：短时间多个关键节点合并为一次 POST state，发送最新快照', async () => {
    const { transport, calls } = makeTransport()
    let snap = payload({ x: 100, state: 'seek_blanket', sleeping: false })
    const sync = new PetStateSync({ transport, getSnapshot: () => snap, debounceMs: 700 })
    await sync.init()
    sync.scheduleStateSync()
    snap = payload({ x: 200, state: 'grab_blanket' })
    await vi.advanceTimersByTimeAsync(300)
    sync.scheduleStateSync()
    snap = payload({ x: 1100, state: 'sleeping_loop', sleeping: true, blanket: { x: 1000, y: 712, unlocked: true, visible: true } })
    sync.scheduleStateSync()
    expect(calls.postState).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(699)
    expect(calls.postState).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(calls.postState).toHaveLength(1)
    expect(calls.postState[0]).toMatchObject({ x: 1100, state: 'sleeping_loop', sleeping: true, viewportWidth: 1280 })
    expect(sync.lastState?.persisted).toBe(true)
    sync.dispose()
  })

  it('关键节点交互：生成幂等键，先 POST state 再 POST interactions；同键重放返回 duplicate 不重复累加', async () => {
    const { transport, calls } = makeTransport()
    vi.mocked(transport.postState).mockImplementationOnce(async (body) => {
      calls.postState.push(body)
      return stateView({ state: 'sleeping_loop', sleeping: true, intimacy: 5, persisted: true })
    })
    vi.mocked(transport.postInteraction).mockImplementationOnce(async (body) => {
      calls.postInteraction.push(body)
      return interactionView({ id: 1, intimacyTotal: 5, duplicate: false, idempotencyKey: body.idempotencyKey, type: body.type })
    })
    vi.mocked(transport.postInteraction).mockImplementationOnce(async (body) => {
      calls.postInteraction.push(body)
      return interactionView({ id: 1, intimacyTotal: 5, duplicate: true, idempotencyKey: body.idempotencyKey, type: body.type })
    })
    const sync = new PetStateSync({ transport, getSnapshot: () => payload({ state: 'sleeping_loop', sleeping: true }), debounceMs: 500, now: () => 1_790_000_000_000, random: () => 0.123456 })
    await sync.init()
    const key = sync.recordInteraction('sleep_with_blanket', { blanketX: 1000, blanketY: 712 })
    expect(key).toMatch(/^[A-Za-z0-9:_-]{8,80}$/)
    expect(key).toContain('sleep_with_blanket')
    expect(sync.pendingInteractionCount).toBe(1)
    await vi.advanceTimersByTimeAsync(500)
    expect(calls.postState).toHaveLength(1)
    expect(calls.postInteraction).toHaveLength(1)
    expect(calls.postInteraction[0]).toMatchObject({ type: 'sleep_with_blanket', idempotencyKey: key, payload: { blanketX: 1000, blanketY: 712 } })
    expect(sync.intimacy).toBe(5)
    expect(sync.pendingInteractionCount).toBe(0)

    // 同一键重放（例如重试）→ duplicate，不再累加
    const replay = await sync.replayInteraction('sleep_with_blanket', key, { blanketX: 1000, blanketY: 712 })
    expect(replay?.duplicate).toBe(true)
    expect(sync.intimacy).toBe(5)
    sync.dispose()
  })

  it('交互发送失败不阻塞/不抛出，保留离线状态；定时器清理后不再发送', async () => {
    const { transport } = makeTransport()
    vi.mocked(transport.postInteraction).mockRejectedValueOnce(new Error('500'))
    const onError = vi.fn()
    const sync = new PetStateSync({ transport, getSnapshot: () => payload({ state: 'sleeping_loop', sleeping: true }), debounceMs: 400, onError })
    await sync.init()
    sync.recordInteraction('sleep_with_blanket')
    await vi.advanceTimersByTimeAsync(400)
    expect(onError).toHaveBeenCalled()
    expect(sync.status).toBe('offline')
    // 单次失败不立即清空待发交互：失败项保留在有限队列里等待恢复。
    expect(sync.pendingInteractionCount).toBe(1)

    vi.mocked(transport.postState).mockClear()
    sync.scheduleStateSync()
    sync.dispose()
    await vi.advanceTimersByTimeAsync(2000)
    expect(vi.mocked(transport.postState)).not.toHaveBeenCalled()
  })

  it('多类交互排队按顺序发送，flush 立即发送；幂等键含类型且互不相同', async () => {
    const { transport, calls } = makeTransport()
    const sync = new PetStateSync({ transport, getSnapshot: () => payload(), debounceMs: 800, now: () => 1_790_000_000_000, random: () => 0.5 })
    await sync.init()
    const k1 = sync.recordInteraction('sleep_with_blanket', { a: 1 })
    const k2 = sync.recordInteraction('wake_up', { b: 2 })
    const k3 = sync.recordInteraction('fall_recover', { c: 3 })
    expect(new Set([k1, k2, k3]).size).toBe(3)
    await sync.flush()
    expect(calls.postInteraction.map((p) => p.type)).toEqual(['sleep_with_blanket', 'wake_up', 'fall_recover'])
    expect(calls.postInteraction.map((p) => p.idempotencyKey)).toEqual([k1, k2, k3])
    sync.dispose()
  })

  it('无待发送内容时 flush 不发请求；空闲不产生任何后台请求', async () => {
    const { transport, calls } = makeTransport()
    const sync = new PetStateSync({ transport, getSnapshot: () => payload() })
    await sync.init()
    await sync.flush()
    await vi.advanceTimersByTimeAsync(5000)
    expect(calls.postState).toHaveLength(0)
    expect(calls.postInteraction).toHaveLength(0)
    expect(calls.get).toBe(1)
    sync.dispose()
  })

  it('单次抖动保留待发队列：window online 事件立即恢复并按原幂等键补发（不重复累加）', async () => {
    const { transport, calls } = makeTransport()
    const statuses: PetStateSyncStatus[] = []
    const onError = vi.fn()
    const onInteraction = vi.fn()
    const sync = new PetStateSync({
      transport,
      getSnapshot: () => payload({ state: 'sleeping_loop', sleeping: true }),
      debounceMs: 400,
      now: () => 1_790_000_000_000,
      random: () => 0.25,
      onStatus: (s) => statuses.push(s),
      onError,
      onInteraction,
    })
    await sync.init()
    vi.mocked(transport.postState).mockImplementationOnce(async (body) => {
      calls.postState.push(body)
      throw new Error('flap')
    })
    const k1 = sync.recordInteraction('sleep_with_blanket', { a: 1 })
    const k2 = sync.recordInteraction('wake_up', { b: 2 })
    await vi.advanceTimersByTimeAsync(400)
    expect(sync.status).toBe('offline')
    expect(onError).toHaveBeenCalledWith(expect.any(Error), 'state')
    expect(calls.postState).toHaveLength(1)
    expect(calls.postInteraction).toHaveLength(0)
    // 失败后状态待重发 + 两条交互均保留（不清空队列）
    expect(sync.pendingInteractionCount).toBe(2)
    expect(sync.intimacy).toBe(0)

    // 浏览器恢复联网：立即（无需等退避）重试并补发；服务端按同一幂等键处理，不重复累加
    window.dispatchEvent(new Event('online'))
    await sync.flush()
    expect(sync.status).toBe('online')
    expect(calls.postState).toHaveLength(2)
    expect(calls.postInteraction.map((p) => p.idempotencyKey)).toEqual([k1, k2])
    expect(calls.postInteraction.map((p) => p.type)).toEqual(['sleep_with_blanket', 'wake_up'])
    expect(sync.pendingInteractionCount).toBe(0)
    expect(sync.intimacy).toBe(5)
    expect(onInteraction).toHaveBeenCalledTimes(2)
    expect(statuses).toEqual(['online', 'offline', 'online'])

    // 已在线时再次触发 online 不重复发送
    window.dispatchEvent(new Event('online'))
    await sync.flush()
    expect(calls.postState).toHaveLength(2)
    expect(calls.postInteraction).toHaveLength(2)
    sync.dispose()
  })

  it('init 失败不永久离线：失败后保留队列，下一次关键交互在最小退避（1s）后自动重试 GET 并补发', async () => {
    const { transport, calls } = makeTransport()
    vi.mocked(transport.getState).mockRejectedValueOnce(new Error('down'))
    const statuses: PetStateSyncStatus[] = []
    const onError = vi.fn()
    const sync = new PetStateSync({
      transport,
      getSnapshot: () => payload({ state: 'sleeping_loop', sleeping: true }),
      debounceMs: 300,
      minRetryIntervalMs: 1000,
      maxRetryIntervalMs: 4000,
      onStatus: (s) => statuses.push(s),
      onError,
    })
    await expect(sync.init()).resolves.toBeNull()
    expect(sync.status).toBe('offline')
    expect(onError).toHaveBeenCalledWith(expect.any(Error), 'init')

    const key = sync.recordInteraction('sleep_with_blanket', { a: 1 })
    expect(sync.pendingInteractionCount).toBe(1)
    // 最小退避间隔内不重试
    await vi.advanceTimersByTimeAsync(600)
    expect(vi.mocked(transport.getState).mock.calls.length).toBe(1)
    expect(calls.postState).toHaveLength(0)
    expect(sync.status).toBe('offline')
    // 达到最小退避 1000ms：自动重试 GET 成功 → 补发状态与队列交互 → 恢复在线
    await vi.advanceTimersByTimeAsync(400)
    await sync.flush()
    expect(vi.mocked(transport.getState).mock.calls.length).toBe(2)
    expect(calls.get).toBe(1)
    expect(sync.status).toBe('online')
    expect(calls.postState).toHaveLength(1)
    expect(calls.postInteraction).toEqual([expect.objectContaining({ type: 'sleep_with_blanket', idempotencyKey: key, payload: { a: 1 } })])
    expect(sync.pendingInteractionCount).toBe(0)
    expect(statuses).toEqual(['offline', 'online'])
    sync.dispose()
  })

  it('指数退避：连续失败期间不刷请求；下一次关键交互按加倍后的退避恢复，成功后重置退避', async () => {
    const { transport, calls } = makeTransport()
    vi.mocked(transport.getState).mockRejectedValueOnce(new Error('down-1')).mockRejectedValueOnce(new Error('down-2'))
    const sync = new PetStateSync({
      transport,
      getSnapshot: () => payload({ state: 'drag', sleeping: false }),
      debounceMs: 300,
      minRetryIntervalMs: 1000,
      maxRetryIntervalMs: 4000,
    })
    await sync.init()
    expect(sync.status).toBe('offline')
    const k1 = sync.recordInteraction('drag_drop', { n: 1 })
    await vi.advanceTimersByTimeAsync(1000) // t=1000: 第 2 次 GET，仍失败 → 退避加倍为 2000ms（下次最早 t=3000）
    expect(vi.mocked(transport.getState).mock.calls.length).toBe(2)
    expect(sync.status).toBe('offline')
    expect(sync.pendingInteractionCount).toBe(1)

    await vi.advanceTimersByTimeAsync(1500) // t=2500 < 3000：不自动重试（不轮询）
    expect(vi.mocked(transport.getState).mock.calls.length).toBe(2)
    const k2 = sync.recordInteraction('fall_recover', { n: 2 }) // 关键交互触发恢复安排，但不得早于退避到期
    await vi.advanceTimersByTimeAsync(400) // t=2900
    expect(vi.mocked(transport.getState).mock.calls.length).toBe(2)
    await vi.advanceTimersByTimeAsync(100) // t=3000：恢复 GET 成功并补发两条交互
    await sync.flush()
    expect(vi.mocked(transport.getState).mock.calls.length).toBe(3)
    expect(calls.get).toBe(1)
    expect(sync.status).toBe('online')
    expect(calls.postInteraction.map((p) => p.idempotencyKey)).toEqual([k1, k2])
    expect(sync.pendingInteractionCount).toBe(0)

    // 成功后退避重置为最小值 1000ms：下一次抖动仍只需最短退避即可恢复
    vi.mocked(transport.postState).mockRejectedValueOnce(new Error('flap-2'))
    const k3 = sync.recordInteraction('wake_up', { n: 3 })
    await vi.advanceTimersByTimeAsync(300) // 防抖到期 → POST 失败 → offline，retryAt=now+1000
    expect(sync.status).toBe('offline')
    expect(sync.pendingInteractionCount).toBe(1)
    await vi.advanceTimersByTimeAsync(700) // 退避 1000ms 内不自动重试
    expect(calls.postState).toHaveLength(1) // 仅首次成功的那次；失败请求未落 calls
    const k4 = sync.recordInteraction('reset_position', { n: 4 }) // 下一次关键交互触发恢复安排
    await vi.advanceTimersByTimeAsync(300) // 退避到期 → 恢复（无 GET，直接补发）
    await sync.flush()
    expect(sync.status).toBe('online')
    expect(calls.postState).toHaveLength(2)
    expect(calls.postInteraction.map((p) => p.idempotencyKey)).toEqual([k1, k2, k3, k4])
    expect(sync.pendingInteractionCount).toBe(0)
    sync.dispose()
  })

  it('离线队列有界（默认最多 20 条，丢弃最旧）且按 idempotencyKey 去重；dispose 后不再响应 online', async () => {
    const { transport, calls } = makeTransport()
    vi.mocked(transport.getState).mockRejectedValueOnce(new Error('down'))
    let clock = 1_790_000_000_000
    const sync = new PetStateSync({
      transport,
      getSnapshot: () => payload(),
      debounceMs: 300,
      minRetryIntervalMs: 5000,
      now: () => {
        clock += 1
        return clock
      },
      random: () => 0.5,
    })
    await sync.init()
    expect(sync.status).toBe('offline')
    const keys: string[] = []
    for (let i = 0; i < 25; i += 1) keys.push(sync.recordInteraction('comfort', { i }))
    expect(sync.pendingInteractionCount).toBe(20)
    const retained = keys.slice(-20)

    window.dispatchEvent(new Event('online'))
    await sync.flush()
    expect(sync.status).toBe('online')
    expect(calls.postInteraction.map((p) => p.idempotencyKey)).toEqual(retained)
    expect(new Set(calls.postInteraction.map((p) => p.idempotencyKey)).size).toBe(20)
    expect(calls.postInteraction.map((p) => p.payload?.i)).toEqual(Array.from({ length: 20 }, (_, idx) => idx + 5))
    expect(sync.pendingInteractionCount).toBe(0)

    // dispose 后移除 online 监听：再次触发 online 不产生 GET/POST
    const getCalls = vi.mocked(transport.getState).mock.calls.length
    const postCalls = calls.postState.length
    sync.dispose()
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(vi.mocked(transport.getState).mock.calls.length).toBe(getCalls)
    expect(calls.postState.length).toBe(postCalls)
  })

  it('离线队列按 idempotencyKey 去重：同一时刻同类型重复记录只保留一条', async () => {
    const { transport, calls } = makeTransport()
    vi.mocked(transport.getState).mockRejectedValueOnce(new Error('down'))
    const sync = new PetStateSync({
      transport,
      getSnapshot: () => payload(),
      debounceMs: 300,
      minRetryIntervalMs: 5000,
      now: () => 1_790_000_000_000,
      random: () => 0.5,
    })
    await sync.init()
    const k1 = sync.recordInteraction('wake_up', { a: 1 })
    const k2 = sync.recordInteraction('wake_up', { a: 2 })
    expect(k1).toBe(k2)
    expect(sync.pendingInteractionCount).toBe(1)
    window.dispatchEvent(new Event('online'))
    await sync.flush()
    expect(calls.postInteraction).toHaveLength(1)
    expect(calls.postInteraction[0].idempotencyKey).toBe(k1)
    expect(sync.status).toBe('online')
    sync.dispose()
  })

  it('buildInteractionKey 稳定生成合法幂等键（符合后端 8..80 位与字符集）', () => {
    const key = buildInteractionKey('drag_drop', 1_790_000_000_000, 0.42)
    expect(key).toMatch(/^pet:drag_drop:1790000000000:[a-z0-9]{4,12}$/)
    expect(key.length).toBeGreaterThanOrEqual(8)
    expect(key.length).toBeLessThanOrEqual(80)
    const other = buildInteractionKey('drag_drop', 1_790_000_000_000, 0.43)
    expect(other).not.toBe(key)
  })
})
