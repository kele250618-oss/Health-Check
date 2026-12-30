import { describe, expect, it } from 'vitest'
import { PET_ANIMATION_STATE_IDS, type PetAnimationStateId } from '@/pet/animationConfig'
import { PetActionFsm, type PetFsmEvent, type PetLifecycleHooks } from '@/pet/fsm'

function setup(options: { grabQueueTtlMs?: number } = {}) {
  let now = 0
  const events: PetFsmEvent[] = []
  const hookCalls: string[] = []
  const updates: string[] = []
  const hooks: Partial<Record<PetAnimationStateId, PetLifecycleHooks>> = {}
  for (const id of PET_ANIMATION_STATE_IDS) {
    hooks[id] = {
      onEnter: () => hookCalls.push(`enter:${id}`),
      onExit: () => hookCalls.push(`exit:${id}`),
      onUpdate: () => updates.push(id),
    }
  }
  const fsm = new PetActionFsm({
    now: () => now,
    onEvent: (event) => events.push(event),
    hooks,
    grabQueueTtlMs: options.grabQueueTtlMs,
  })
  function advance(ms: number, step = 50): void {
    let remaining = ms
    while (remaining > 0) {
      const dt = Math.min(step, remaining)
      now += dt
      fsm.update(dt, now)
      remaining -= dt
    }
  }
  function request(event: string): boolean {
    return fsm.request(event, now)
  }
  function enter(state: string, force = false): boolean {
    return fsm.enter(state, { force, now })
  }
  return { fsm, events, hookCalls, updates, advance, request, enter, get now() { return now } }
}

function eventsOf(events: PetFsmEvent[], type: PetFsmEvent['type']) {
  return events.filter((e) => e.type === type)
}

describe('pet FSM: 盖被子完整链路（idle → seek → grab → cover → sleeping → wake → idle）', () => {
  it('自动衔接：seek_blanket → grab_blanket → cover_blanket → sleeping_loop，睡眠循环不自动离开', () => {
    const { fsm, events, advance, request } = setup()
    expect(fsm.state).toBe('idle')

    expect(request('sleep')).toBe(true)
    expect(fsm.state).toBe('seek_blanket')

    advance(1400)
    expect(fsm.state).toBe('grab_blanket')

    advance(1200)
    expect(fsm.state).toBe('cover_blanket')

    advance(1300)
    expect(fsm.state).toBe('sleeping_loop')
    expect(fsm.currentConfig.loop).toBe(true)

    // 睡眠循环持续，不因时间自动离开
    advance(6000)
    expect(fsm.state).toBe('sleeping_loop')

    // 阶段变化事件完整（每段 transition 都有 stateChange）
    const changes = eventsOf(events, 'stateChange').map((e) => (e.type === 'stateChange' ? `${e.from}->${e.to}` : ''))
    expect(changes).toEqual(
      expect.arrayContaining([
        'idle->seek_blanket',
        'seek_blanket->grab_blanket',
        'grab_blanket->cover_blanket',
        'cover_blanket->sleeping_loop',
      ]),
    )
    // 动作完成事件：三个阶段依次完成；进入 sleeping_loop 时 sleep_with_blanket 完成
    const completes = eventsOf(events, 'actionComplete')
    expect(completes.map((e) => (e.type === 'actionComplete' ? e.state : ''))).toEqual(
      expect.arrayContaining(['seek_blanket', 'grab_blanket', 'cover_blanket']),
    )
    const sleepComplete = completes.find((e) => e.type === 'actionComplete' && e.action === 'sleep_with_blanket')
    expect(sleepComplete, 'cover_blanket completes as sleep_with_blanket').toBeTruthy()
  })

  it('wake_up 自动回到 idle，并触发动作完成事件', () => {
    const { fsm, events, advance, request } = setup()
    request('sleep')
    advance(3900)
    expect(fsm.state).toBe('sleeping_loop')

    expect(request('wake')).toBe(true)
    expect(fsm.state).toBe('wake_up')
    advance(1300)
    expect(fsm.state).toBe('idle')

    const changes = eventsOf(events, 'stateChange').map((e) => (e.type === 'stateChange' ? `${e.from}->${e.to}` : ''))
    expect(changes).toContain('sleeping_loop->wake_up')
    expect(changes).toContain('wake_up->idle')
    expect(eventsOf(events, 'actionComplete').some((e) => e.type === 'actionComplete' && e.action === 'wake_up')).toBe(true)
  })

  it('睡眠链路中的任意阶段都能被 wake 触发（seek / grab / cover → wake_up）', () => {
    for (const [ms, expected] of [
      [300, 'seek_blanket'],
      [1700, 'grab_blanket'],
      [2900, 'cover_blanket'],
    ] as const) {
      const { fsm, advance, request } = setup()
      request('sleep')
      advance(ms)
      expect(fsm.state).toBe(expected)
      expect(request('wake')).toBe(true)
      expect(fsm.state).toBe('wake_up')
    }
  })

  it('大 dt 也能正确推进并自动衔接（内部按小步长处理，不漏阶段）', () => {
    const { fsm, request, advance } = setup()
    request('sleep')
    advance(3900, 500)
    expect(fsm.state).toBe('sleeping_loop')
  })
})

describe('pet FSM: 拖拽与跌落链路（grabbed → falling → impact_fall → recover → idle）', () => {
  it('释放 → 触地 → 压扁缓冲 → 爬起恢复 → 自动回到 idle', () => {
    const { fsm, events, advance, request, enter } = setup()
    expect(request('grab')).toBe(true)
    expect(fsm.state).toBe('grabbed')

    expect(request('release')).toBe(true)
    expect(fsm.state).toBe('falling')

    advance(300)
    expect(fsm.state).toBe('falling')
    expect(request('ground')).toBe(true)
    expect(fsm.state).toBe('impact_fall')

    advance(900)
    expect(fsm.state).toBe('recover')

    advance(1100)
    expect(fsm.state).toBe('idle')
    expect(enter('idle')).toBe(false) // 已回到 idle

    const changes = eventsOf(events, 'stateChange').map((e) => (e.type === 'stateChange' ? `${e.from}->${e.to}` : ''))
    expect(changes).toEqual(
      expect.arrayContaining([
        'idle->grabbed',
        'grabbed->falling',
        'falling->impact_fall',
        'impact_fall->recover',
        'recover->idle',
      ]),
    )
    expect(eventsOf(events, 'actionComplete').some((e) => e.type === 'actionComplete' && e.action === 'fall_recover')).toBe(true)
  })

  it('拖拽过程中可反复抓取/释放；非法事件被拒绝', () => {
    const { fsm, events, request, enter } = setup()
    request('grab')
    expect(request('grab')).toBe(false) // 重复抓取
    expect(request('ground')).toBe(false) // 未下落时不能触地
    expect(request('bogus')).toBe(false)
    expect(eventsOf(events, 'eventRejected').length).toBeGreaterThanOrEqual(2)
    request('release')
    expect(fsm.state).toBe('falling')
    expect(enter('idle')).toBe(false) // falling 不可立即切走
    expect(fsm.state).toBe('falling')
  })
})

describe('pet FSM: 优先级抢占与 falling/impact 期间再次抓取规则', () => {
  it('sleeping_loop / seek_blanket / wake_up 等低优先级状态可被 grabbed 立即打断', () => {
    // seek_blanket 被打断
    {
      const { fsm, events, advance, request, enter } = setup()
      request('sleep')
      advance(300)
      expect(fsm.state).toBe('seek_blanket')
      expect(enter('grabbed')).toBe(true)
      expect(fsm.state).toBe('grabbed')
      expect(eventsOf(events, 'interrupted').some((e) => e.type === 'interrupted' && e.state === 'seek_blanket' && e.by === 'grabbed')).toBe(
        true,
      )
    }
    // sleeping_loop 被打断
    {
      const { fsm, advance, request, enter } = setup()
      request('sleep')
      advance(3900)
      expect(fsm.state).toBe('sleeping_loop')
      expect(enter('grabbed')).toBe(true)
      expect(fsm.state).toBe('grabbed')
    }
    // wake_up 被打断
    {
      const { fsm, advance, request, enter } = setup()
      request('sleep')
      advance(3900)
      request('wake')
      advance(200)
      expect(fsm.state).toBe('wake_up')
      expect(enter('grabbed')).toBe(true)
      expect(fsm.state).toBe('grabbed')
    }
    // recover 可被直接抓起
    {
      const { fsm, advance, request, enter } = setup()
      request('grab')
      request('release')
      request('ground')
      advance(900)
      expect(fsm.state).toBe('recover')
      expect(enter('grabbed')).toBe(true)
      expect(fsm.state).toBe('grabbed')
    }
  })

  it('falling 期间再次抓取不立即生效：排队并在 impact→recover 时延迟衔接', () => {
    const { fsm, events, advance, request } = setup()
    request('grab')
    request('release')
    expect(fsm.state).toBe('falling')

    expect(request('grab')).toBe(false)
    expect(fsm.state).toBe('falling')
    expect(fsm.pendingGrab).toBe(true)
    expect(eventsOf(events, 'grabQueued').length).toBe(1)

    advance(200)
    expect(fsm.state).toBe('falling')
    expect(fsm.pendingGrab).toBe(true)

    // 触地进入 impact_fall（仍不可立即抓取）
    expect(request('ground')).toBe(true)
    expect(fsm.state).toBe('impact_fall')
    expect(request('grab')).toBe(false)
    expect(fsm.state).toBe('impact_fall')
    expect(fsm.pendingGrab).toBe(true)

    // impact_fall 结束 → 进入 recover（可打断），队列中的抓起请求自动衔接
    advance(900)
    expect(fsm.state).toBe('grabbed')
    expect(fsm.pendingGrab).toBe(false)
    expect(eventsOf(events, 'grabApplied').length).toBe(1)
    expect(eventsOf(events, 'interrupted').some((e) => e.type === 'interrupted' && e.by === 'grabbed')).toBe(true)
  })

  it('impact_fall 期间排队抓取同样延迟到 recover 衔接', () => {
    const { fsm, advance, request, enter } = setup()
    request('grab')
    request('release')
    request('ground')
    expect(fsm.state).toBe('impact_fall')
    advance(300)
    expect(request('grab')).toBe(false)
    expect(fsm.pendingGrab).toBe(true)
    advance(600) // 900 total → recover → pending applies
    expect(fsm.state).toBe('grabbed')
  })

  it('排队抓取超时后失效，不会在恢复后意外抓起', () => {
    const { fsm, events, advance, request } = setup({ grabQueueTtlMs: 500 })
    request('grab')
    request('release')
    expect(request('grab')).toBe(false)
    expect(fsm.pendingGrab).toBe(true)
    advance(700) // 超时（falling 循环保持）
    expect(fsm.pendingGrab).toBe(false)
    expect(fsm.state).toBe('falling')
    expect(eventsOf(events, 'grabExpired').length).toBe(1)
    expect(request('ground')).toBe(true)
    advance(900)
    expect(fsm.state).toBe('recover')
    advance(1100)
    expect(fsm.state).toBe('idle')
  })
})

describe('pet FSM: 非法切换 / 重复进入保护 / 生命周期 / 时间度量', () => {
  it('重复进入同状态与未声明切换被拒绝，并派发 transitionRejected', () => {
    const { fsm, events, enter, request } = setup()
    expect(enter('idle')).toBe(false)
    expect(fsm.state).toBe('idle')
    expect(eventsOf(events, 'transitionRejected').some((e) => e.type === 'transitionRejected' && e.reason === 'duplicate')).toBe(true)

    expect(enter('not_a_state')).toBe(false)
    expect(eventsOf(events, 'transitionRejected').some((e) => e.type === 'transitionRejected' && e.reason === 'unknown')).toBe(true)

    // 未声明的切换：idle 不能直接进入 wake_up / falling / recover / impact_fall
    for (const target of ['wake_up', 'falling', 'recover', 'impact_fall', 'cover_blanket'] as const) {
      expect(enter(target), `idle -> ${target} should be rejected`).toBe(false)
    }
    expect(fsm.state).toBe('idle')

    // sleeping_loop 不能直接 enter idle，只能 wake→wake_up→idle 或 grabbed
    request('sleep')
    events.length = 0
    const { fsm: fsm2, advance } = setup()
    fsm2.request('sleep')
    advance(3900)
    expect(fsm2.state).toBe('sleeping_loop')
    expect(fsm2.enter('idle', { now: 4000 })).toBe(false)
    expect(fsm2.state).toBe('sleeping_loop')
  })

  it('非法事件被拒绝且状态不变', () => {
    const { fsm, events, request } = setup()
    expect(request('release')).toBe(false)
    expect(request('ground')).toBe(false)
    expect(request('wake')).toBe(false)
    expect(request('sleep_')).toBe(false)
    expect(fsm.state).toBe('idle')
    expect(eventsOf(events, 'eventRejected').length).toBe(4)
  })

  it('生命周期钩子：enter/exit/update 均被调用；exit 清理后不再推进', () => {
    const { fsm, hookCalls, updates, advance, request } = setup()
    expect(hookCalls[0]).toBe('enter:idle')
    request('sleep')
    expect(hookCalls).toEqual(expect.arrayContaining(['enter:idle', 'exit:idle', 'enter:seek_blanket']))
    advance(200)
    expect(updates.length).toBeGreaterThan(0)

    fsm.exit()
    expect(hookCalls[hookCalls.length - 1]).toBe('exit:seek_blanket')
    const stateAfterExit = fsm.state
    advance(1000)
    expect(fsm.state).toBe(stateAfterExit)

    fsm.reset()
    expect(fsm.state).toBe('idle')
    expect(hookCalls[hookCalls.length - 1]).toBe('enter:idle')
  })

  it('帧索引 / 进度 / 剩余时间：循环状态回绕，非循环状态夹紧', () => {
    const { fsm, advance, request } = setup()
    // idle: fps 2, poses 2, loop
    expect(fsm.state).toBe('idle')
    // idle 仅保留单帧待机，不再在 ok_sparkle 间闪烁回绕
    expect(fsm.frameIndex).toBe(0)
    advance(500)
    expect(fsm.frameIndex).toBe(0)
    advance(500)
    expect(fsm.frameIndex).toBe(0)
    expect(fsm.progress).toBe(0) // loop 状态无进度终点

    request('sleep')
    expect(fsm.state).toBe('seek_blanket')
    expect(fsm.remainingMs).toBe(1400)
    advance(350)
    expect(fsm.progress).toBeCloseTo(0.25, 2)
    expect(fsm.remainingMs).toBe(1050)
    advance(1050)
    expect(fsm.state).toBe('grab_blanket')
    expect(fsm.elapsedMs).toBe(0)
  })

  it('transition 事件携带转场时长，供渲染层做平滑过渡', () => {
    const { events, request } = setup()
    request('sleep')
    const change = eventsOf(events, 'stateChange').find((e) => e.type === 'stateChange' && e.to === 'seek_blanket')
    expect(change).toBeTruthy()
    if (change && change.type === 'stateChange') {
      expect(change.from).toBe('idle')
      expect(change.transitionMs).toBeGreaterThanOrEqual(0)
    }
  })
})
