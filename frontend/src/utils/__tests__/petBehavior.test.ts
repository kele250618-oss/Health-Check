import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import spritesheet from '@/assets/mascot/xiaoxi/living/v4/spritesheet.json'
import { XIAO_XI_64_FRAME_MAP } from '@/config/xiaoxiFrames64'
import {
  ActionSelector,
  PET_BEHAVIOR_ACTIONS,
  PET_BEHAVIOR_ACTION_IDS,
  PET_BEHAVIOR_ACTION_MAP,
  PET_BEHAVIOR_GREETINGS,
  PET_BEHAVIOR_HISTORY_SIZE,
  PET_BEHAVIOR_INTERRUPTS,
  PET_BEHAVIOR_INTERRUPT_KINDS,
  PET_BEHAVIOR_QUIET_MAX_MS,
  PET_BEHAVIOR_QUIET_MIN_MS,
  PET_BEHAVIOR_SLEEP_BUBBLE,
  PET_BEHAVIOR_TODO_REMINDERS,
  PET_BEHAVIOR_WEATHER_REMINDERS,
  PetBehaviorMachine,
  createPetBehaviorMachine,
  normalizePetWeather,
  petTodoReminderText,
  petWeatherReminderText,
  pickPetGreeting,
  type PetBehaviorActionMeta,
  type PetBehaviorDirective,
} from '@/utils/petBehavior'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** 确定性 LCG，返回 [0,1)。 */
function seededRng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x1_0000_0000
  }
}

function oneShot(overrides: Partial<PetBehaviorActionMeta> & Pick<PetBehaviorActionMeta, 'id'>): PetBehaviorActionMeta {
  return {
    label: overrides.id,
    kind: 'one-shot',
    weight: 1,
    cooldownMs: 0,
    durationMs: 1000,
    minHoldMs: 300,
    frame: 'idle',
    pose: 'idle',
    tags: ['test'],
    ...overrides,
  }
}

/** 取出所有 onAction 输出，便于断言顺序。 */
function createMachine(options: Partial<ConstructorParameters<typeof PetBehaviorMachine>[0]> = {}) {
  const actions: PetBehaviorDirective[] = []
  const intercepted: PetBehaviorDirective[] = []
  const idles: number[] = []
  const quiets: number[] = []
  const machine = new PetBehaviorMachine({
    rng: seededRng(7),
    now: () => Date.now(),
    onAction: (directive) => actions.push(directive),
    onInterrupt: (directive) => intercepted.push(directive),
    onIdle: ({ quietMs }) => idles.push(quietMs),
    onQuietScheduled: (quietMs) => quiets.push(quietMs),
    ...options,
  })
  return { machine, actions, intercepted, idles, quiets }
}

const ALL_ONE_SHOT_IDS = PET_BEHAVIOR_ACTIONS.filter((action) => action.kind === 'one-shot').map((action) => action.id)
const OLD_FRAMES = new Set(Object.keys(XIAO_XI_64_FRAME_MAP))
const LIVING_POSES = new Set(Object.keys((spritesheet as { frames: Record<string, unknown> }).frames))

describe('小析行为大脑：动作元数据表（16 动作）', () => {
  it('覆盖 16 个动作，字段完整且动作键与穿搭 16 动作一致', () => {
    expect(PET_BEHAVIOR_ACTIONS).toHaveLength(16)
    expect(PET_BEHAVIOR_ACTIONS.map((action) => action.id)).toEqual([...PET_BEHAVIOR_ACTION_IDS])
    expect(new Set(PET_BEHAVIOR_ACTIONS.map((action) => action.id)).size).toBe(16)
    for (const action of PET_BEHAVIOR_ACTIONS) {
      expect(action.label.length).toBeGreaterThan(0)
      expect(Number.isFinite(action.weight)).toBe(true)
      expect(action.weight).toBeGreaterThanOrEqual(0)
      expect(Number.isFinite(action.cooldownMs)).toBe(true)
      expect(action.cooldownMs).toBeGreaterThanOrEqual(0)
      expect(action.durationMs).toBeGreaterThan(0)
      expect(action.minHoldMs).toBeGreaterThan(0)
      expect(action.minHoldMs).toBeLessThanOrEqual(action.durationMs)
      expect(typeof action.frame).toBe('string')
      expect(typeof action.pose).toBe('string')
      expect(action.tags.length).toBeGreaterThan(0)
      expect(PET_BEHAVIOR_ACTION_MAP[action.id]).toBe(action)
    }
    // 10 个可随机抽取的 One-shot；基础/移动/特殊动作权重为 0。
    expect(ALL_ONE_SHOT_IDS).toHaveLength(10)
    expect(ALL_ONE_SHOT_IDS.sort()).toEqual(
      ['happy', 'angry', 'sad', 'surprised', 'doubt', 'greet', 'analyze', 'point_tip', 'hydrate', 'exhausted'].sort(),
    )
    for (const action of PET_BEHAVIOR_ACTIONS) {
      if (action.kind === 'one-shot') {
        expect(action.weight).toBeGreaterThan(0)
      } else {
        expect(action.weight).toBe(0)
      }
    }
  })

  it('所有 frame 均存在于 64 帧表、所有 pose 均存在于拟真图集，避免切到不存在的帧', () => {
    for (const action of PET_BEHAVIOR_ACTIONS) {
      expect(OLD_FRAMES.has(action.frame), `${action.id}.frame=${action.frame}`).toBe(true)
      expect(LIVING_POSES.has(action.pose), `${action.id}.pose=${action.pose}`).toBe(true)
    }
    for (const kind of PET_BEHAVIOR_INTERRUPT_KINDS) {
      const meta = PET_BEHAVIOR_INTERRUPTS[kind]
      expect(OLD_FRAMES.has(meta.frame), `${kind}.frame=${meta.frame}`).toBe(true)
      expect(LIVING_POSES.has(meta.pose), `${kind}.pose=${meta.pose}`).toBe(true)
      expect(PET_BEHAVIOR_ACTION_MAP[meta.action]).toBeTruthy()
    }
    expect(PET_BEHAVIOR_ACTION_IDS).toContain('idle')
  })

  it('高优先级打断表覆盖拖拽/点击/睡眠/天气/待办且优先级严格正确', () => {
    expect(PET_BEHAVIOR_INTERRUPT_KINDS).toEqual(
      expect.arrayContaining(['drag', 'click', 'sleep', 'reminder-weather', 'reminder-todo']),
    )
    expect(PET_BEHAVIOR_INTERRUPTS.drag.priority).toBeGreaterThan(PET_BEHAVIOR_INTERRUPTS.click.priority)
    expect(PET_BEHAVIOR_INTERRUPTS.click.priority).toBeGreaterThan(PET_BEHAVIOR_INTERRUPTS['reminder-todo'].priority)
    expect(PET_BEHAVIOR_INTERRUPTS['reminder-todo'].priority).toBeGreaterThan(PET_BEHAVIOR_INTERRUPTS.sleep.priority)
    expect(PET_BEHAVIOR_INTERRUPTS.sleep.priority).toBeGreaterThan(10)
    expect(PET_BEHAVIOR_INTERRUPTS.drag.durationMs).toBeNull()
    expect(PET_BEHAVIOR_INTERRUPTS.sleep.durationMs).toBeNull()
    expect(PET_BEHAVIOR_INTERRUPTS.click.durationMs).toBeGreaterThan(0)
    expect(PET_BEHAVIOR_INTERRUPTS['reminder-weather'].durationMs).toBeGreaterThan(0)
    expect(PET_BEHAVIOR_INTERRUPTS['reminder-todo'].bubbleKind).toBe('todo')
    expect(PET_BEHAVIOR_INTERRUPTS['reminder-weather'].bubbleKind).toBe('weather')
    expect(PET_BEHAVIOR_INTERRUPTS.sleep.bubbleKind).toBe('sleep')
    expect(PET_BEHAVIOR_INTERRUPTS.drag.bubbleKind).toBeNull()
  })
})

describe('ActionSelector：加权 + 冷却 + 历史防重复 + 兜底', () => {
  it('连续 20 次随机动作零相邻重复，且最近 3 项历史不重复出现', () => {
    const selector = new ActionSelector({ rng: seededRng(20261230), historySize: PET_BEHAVIOR_HISTORY_SIZE })
    let at = 0
    const picks: string[] = []
    for (let i = 0; i < 20; i += 1) {
      at += 120_000 // 让冷却全部过期，单独验证历史防重复
      const picked = selector.select(at)
      expect(picked, `第 ${i + 1} 次抽取不应无候选`).not.toBeNull()
      const id = picked!.id
      // 20 次抽取零相邻重复
      expect(id, `第 ${i + 1} 次与上一次重复：${id}`).not.toBe(picks[picks.length - 1])
      // 最近 3 项（history 窗口）都不得重复
      expect(selector.getHistory().slice(-3)).not.toContain(id)
      selector.record(id, at)
      picks.push(id)
    }
    expect(picks).toHaveLength(20)
    expect(new Set(picks).size).toBeGreaterThanOrEqual(6)
    // 历史只保留最近 3 项且互不重复
    const history = selector.getHistory()
    expect(history).toHaveLength(3)
    expect(new Set(history).size).toBe(3)
  })

  it('历史权重降为 0，剩余动作按基础权重参与轮盘赌', () => {
    const selector = new ActionSelector({ rng: seededRng(3) })
    selector.record('greet', 1000)
    selector.record('hydrate', 1001)
    selector.record('happy', 1002)
    const weights = selector.weights(1002)
    expect(weights.find((entry) => entry.action.id === 'greet')?.reason).toBe('history')
    expect(weights.find((entry) => entry.action.id === 'hydrate')?.reason).toBe('history')
    expect(weights.find((entry) => entry.action.id === 'happy')?.reason).toBe('history')
    expect(weights.find((entry) => entry.action.id === 'greet')?.weight).toBe(0)
    expect(weights.find((entry) => entry.action.id === 'doubt')?.weight).toBe(6)
    expect(weights.find((entry) => entry.action.id === 'idle')?.reason).toBe('static')
    expect(weights.find((entry) => entry.action.id === 'walk_a')?.reason).toBe('static')
    // 抽取 50 次也不会抽到历史/静态动作
    for (let i = 0; i < 50; i += 1) {
      const picked = selector.select(1002)
      expect(['greet', 'hydrate', 'happy']).not.toContain(picked?.id)
    }
  })

  it('冷却生效：冷却期内移出候选池，冷却结束后重新可抽', () => {
    const selector = new ActionSelector({
      rng: () => 0,
      historySize: 0,
      actions: [
        oneShot({ id: 'happy', weight: 1, cooldownMs: 5000 }),
        oneShot({ id: 'greet', weight: 1, cooldownMs: 0 }),
      ],
    })
    expect(selector.select(0)?.id).toBe('happy')
    selector.record('happy', 0)
    expect(selector.isOnCooldown('happy', 0)).toBe(true)
    expect(selector.isOnCooldown('happy', 4999)).toBe(true)
    expect(selector.cooldownRemaining('happy', 1000)).toBe(4000)
    // 冷却中：候选只剩 greet
    expect(selector.weights(1000).find((entry) => entry.action.id === 'happy')?.reason).toBe('cooldown')
    expect(selector.select(1000)?.id).toBe('greet')
    // 5000ms 后冷却结束，happy 重新进入候选
    expect(selector.isOnCooldown('happy', 5000)).toBe(false)
    expect(selector.weights(5000).find((entry) => entry.action.id === 'happy')?.reason).toBe('candidate')
  })

  it('候选池为空时返回 null（上层兜底 idle），reset 后恢复', () => {
    const selector = new ActionSelector({
      rng: () => 0,
      historySize: 2,
      actions: [oneShot({ id: 'happy', cooldownMs: 0 }), oneShot({ id: 'greet', cooldownMs: 0 })],
    })
    expect(selector.select(0)?.id).toBe('happy')
    selector.record('happy', 0)
    expect(selector.select(10)?.id).toBe('greet')
    selector.record('greet', 10)
    // 只有两个动作 + 历史窗口 2：两者都在历史中 → 无候选
    expect(selector.select(20)).toBeNull()
    selector.reset()
    expect(selector.getHistory()).toHaveLength(0)
    expect(selector.select(30)).not.toBeNull()
  })

  it('默认 10 个 One-shot 全部进入冷却后返回 null', () => {
    const selector = new ActionSelector({ rng: seededRng(5), historySize: 0 })
    for (const id of ALL_ONE_SHOT_IDS) selector.record(id, 1000)
    expect(selector.select(2000)).toBeNull()
    // 最长的 exhausted 冷却 90s 之后全部恢复
    expect(selector.select(1000 + 90_000 + 1)).not.toBeNull()
  })
})

describe('PetBehaviorMachine：安静期、自动循环、兜底 idle', () => {
  it('安静期落在 8–20s（含端点）；到点才抽动作，播完回归 idle 并重新等待安静期', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const { machine, actions, quiets } = createMachine({ rng: () => 0 })
    machine.start()
    expect(machine.stateValue).toBe('quiet')
    // rng=0 → 安静期取下界 8000ms
    expect(quiets[0]).toBe(PET_BEHAVIOR_QUIET_MIN_MS)
    vi.advanceTimersByTime(PET_BEHAVIOR_QUIET_MIN_MS - 1)
    expect(actions).toHaveLength(0)
    vi.advanceTimersByTime(1)
    expect(actions).toHaveLength(1)
    expect(actions[0].source).toBe('auto')
    expect(machine.stateValue).toBe('action')
    expect(actions[0].priority).toBe(10)
    expect(actions[0].bubble).toBeNull()
    expect(actions[0].direction).toBe('front')
    // 播完后回归 idle（quiet），并重新排一个 8–20s 安静期
    vi.advanceTimersByTime(actions[0].durationMs)
    expect(machine.stateValue).toBe('quiet')
    expect(quiets[quiets.length - 1]).toBe(PET_BEHAVIOR_QUIET_MIN_MS)
    machine.stop()
  })

  it('随机安静期始终在 8–20s 区间，且覆盖上下界', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const upper = createMachine({ rng: () => 0.999999 })
    upper.machine.start()
    expect(upper.quiets[0]).toBe(PET_BEHAVIOR_QUIET_MAX_MS)
    upper.machine.stop()

    const random = createMachine({ rng: seededRng(99) })
    random.machine.start()
    expect(random.quiets[0]).toBeGreaterThanOrEqual(PET_BEHAVIOR_QUIET_MIN_MS)
    expect(random.quiets[0]).toBeLessThanOrEqual(PET_BEHAVIOR_QUIET_MAX_MS)
    random.machine.stop()
    // 连续多次 start 的安静期都合法
    for (let i = 0; i < 40; i += 1) {
      const value = random.machine.nextQuietMs()
      expect(value).toBeGreaterThanOrEqual(PET_BEHAVIOR_QUIET_MIN_MS)
      expect(value).toBeLessThanOrEqual(PET_BEHAVIOR_QUIET_MAX_MS)
    }
  })

  it('自动循环连续多次抽取零相邻重复，且历史始终保留最近 3 项', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const { machine, actions } = createMachine({ rng: seededRng(424242) })
    machine.start()
    // 推进足够久以产生多次自动动作
    vi.advanceTimersByTime(240_000)
    const ids = actions.map((directive) => directive.action)
    expect(ids.length).toBeGreaterThanOrEqual(6)
    for (let i = 1; i < ids.length; i += 1) {
      expect(ids[i], `第 ${i + 1} 个动作与上一个重复：${ids[i]}`).not.toBe(ids[i - 1])
      if (i >= 3) {
        // 最近 3 项内不得重复（historySize=3）
        expect(ids.slice(Math.max(0, i - 3), i)).not.toContain(ids[i])
      }
    }
    const snapshot = machine.snapshot()
    expect(snapshot.history.length).toBeLessThanOrEqual(3)
    expect(new Set(snapshot.history).size).toBe(snapshot.history.length)
    machine.stop()
  })

  it('兜底回归 idle：候选全部在冷却/历史中时不播放动作，保持安静期并触发 onIdle', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const actions: PetBehaviorDirective[] = []
    const idles: number[] = []
    const quiets: number[] = []
    const machine = new PetBehaviorMachine({
      rng: () => 0,
      now: () => Date.now(),
      historySize: 2,
      actions: [
        oneShot({ id: 'happy', cooldownMs: 0, durationMs: 500 }),
        oneShot({ id: 'greet', cooldownMs: 0, durationMs: 500 }),
      ],
      quietRangeMs: [1000, 1000],
      onAction: (directive) => actions.push(directive),
      onIdle: ({ quietMs }) => idles.push(quietMs),
      onQuietScheduled: (quietMs) => quiets.push(quietMs),
    })
    machine.start()
    vi.advanceTimersByTime(1000)
    expect(actions.map((d) => d.action)).toEqual(['happy'])
    // 播完回归 quiet，第二次安静期到点：历史里是 happy，剩 greet → 播放 greet
    vi.advanceTimersByTime(500)
    expect(machine.stateValue).toBe('quiet')
    vi.advanceTimersByTime(1000)
    expect(actions.map((d) => d.action)).toEqual(['happy', 'greet'])
    // 再播完，两个动作都在历史/冷却中 → 兜底 idle
    vi.advanceTimersByTime(500)
    vi.advanceTimersByTime(1000)
    expect(actions.map((d) => d.action)).toEqual(['happy', 'greet'])
    expect(idles.length).toBeGreaterThanOrEqual(1)
    expect(idles[0]).toBe(1000)
    expect(machine.stateValue).toBe('quiet')
    // 兜底后仍会重新排安静期，不会卡死
    expect(quiets[quiets.length - 1]).toBe(1000)
    machine.stop()
  })

  it('没有可抽取动作时同样兜底 idle', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const actions: PetBehaviorDirective[] = []
    const idles: number[] = []
    const machine = new PetBehaviorMachine({
      rng: () => 0,
      now: () => Date.now(),
      actions: [oneShot({ id: 'happy' })],
      onAction: (directive) => actions.push(directive),
      onIdle: ({ quietMs }) => idles.push(quietMs),
    })
    // 把唯一动作预先放入历史，模拟“都已播过”
    machine.selector.record('happy', 0)
    machine.start()
    vi.advanceTimersByTime(PET_BEHAVIOR_QUIET_MIN_MS)
    expect(actions).toHaveLength(0)
    expect(idles).toHaveLength(1)
    expect(machine.stateValue).toBe('quiet')
    machine.stop()
  })
})

describe('PetBehaviorMachine：高优先级打断（拖拽/点击/睡眠/天气/待办）', () => {
  it('拖拽（100）抢占自动动作与低优先级打断；松手后重新进入安静期', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const { machine, actions, intercepted } = createMachine({ rng: () => 0 })
    machine.start()
    vi.advanceTimersByTime(PET_BEHAVIOR_QUIET_MIN_MS)
    expect(machine.stateValue).toBe('action')
    const auto = actions[0]
    expect(auto.source).toBe('auto')

    const drag = machine.interrupt({ kind: 'drag' })
    expect(drag).not.toBeNull()
    expect(drag).toMatchObject({
      action: 'fall_or_sleep',
      frame: 'fall_air',
      pose: 'fall_air',
      source: 'interrupt',
      interruptKind: 'drag',
      priority: 100,
      bubble: null,
    })
    expect(machine.stateValue).toBe('interrupted')
    expect(machine.currentInterruptKind).toBe('drag')
    expect(intercepted).toHaveLength(1)
    // 自动动作 + 拖拽打断意图各一条
    expect(actions).toHaveLength(2)
    expect(actions[0].source).toBe('auto')
    expect(actions[1].source).toBe('interrupt')
    // 拖拽期间点击/睡眠/天气/待办均不能抢占
    expect(machine.interrupt({ kind: 'click' })).toBeNull()
    expect(machine.interrupt({ kind: 'sleep' })).toBeNull()
    expect(machine.interrupt({ kind: 'reminder-weather', weather: '小雨' })).toBeNull()
    expect(machine.interrupt({ kind: 'reminder-todo', todoCount: 2 })).toBeNull()
    // 拖拽时长不限：推进 60s 仍在拖拽
    vi.advanceTimersByTime(60_000)
    expect(machine.stateValue).toBe('interrupted')
    expect(machine.currentInterruptKind).toBe('drag')
    // 松手 → 回归安静期（8–20s 后才会自动动作）
    expect(machine.resolveInterrupt('drag')).toBe(true)
    expect(machine.stateValue).toBe('quiet')
    expect(machine.resolveInterrupt('drag')).toBe(false)
    vi.advanceTimersByTime(PET_BEHAVIOR_QUIET_MIN_MS - 1)
    expect(actions).toHaveLength(2)
    vi.advanceTimersByTime(1)
    expect(actions).toHaveLength(3)
    expect(actions[2].source).toBe('auto')
    machine.stop()
  })

  it('点击互动（90）可打断睡眠（70），并自动在 2200ms 后回到安静期；连续点击文案不重复', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const { machine, actions } = createMachine({ rng: seededRng(11) })
    machine.start()
    const sleep = machine.interrupt({ kind: 'sleep' })
    expect(sleep?.bubble).toEqual({ kind: 'sleep', text: PET_BEHAVIOR_SLEEP_BUBBLE })
    expect(machine.currentInterruptKind).toBe('sleep')
    // 天气/待办（75/80）可抢占睡眠；这里直接用点击（90）抢占
    const click = machine.interrupt({ kind: 'click' })
    expect(click).not.toBeNull()
    expect(click?.interruptKind).toBe('click')
    expect(click?.bubble?.kind).toBe('greet')
    expect(PET_BEHAVIOR_GREETINGS).toContain(click?.bubble?.text)
    expect(machine.currentInterruptKind).toBe('click')
    // 睡眠不能反向抢占点击
    expect(machine.interrupt({ kind: 'sleep' })).toBeNull()
    // 点击打断自动到点（2200ms）→ 安静期
    vi.advanceTimersByTime(2199)
    expect(machine.stateValue).toBe('interrupted')
    vi.advanceTimersByTime(1)
    expect(machine.stateValue).toBe('quiet')
    expect(machine.currentInterruptKind).toBeNull()

    const second = machine.interrupt({ kind: 'click' })
    expect(second?.bubble?.kind).toBe('greet')
    expect(second?.bubble?.text).not.toBe(click?.bubble?.text)
    expect(actions.some((directive) => directive.source === 'interrupt')).toBe(true)
    machine.stop()
  })

  it('待办提醒（80）与天气提醒（75）：文案映射正确，且高优先级抢占低优先级', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const { machine } = createMachine({ rng: () => 0 })
    machine.start()
    const weather = machine.interrupt({ kind: 'reminder-weather', weather: '小雨' })
    expect(weather?.bubble?.kind).toBe('weather')
    expect(PET_BEHAVIOR_WEATHER_REMINDERS.rain).toContain(weather?.bubble?.text)
    expect(weather?.priority).toBe(75)
    // 待办（80）可抢占天气（75）
    const todo = machine.interrupt({ kind: 'reminder-todo', todoCount: 3 })
    expect(todo?.bubble?.kind).toBe('todo')
    expect(todo?.bubble?.text).toContain('3')
    expect(todo?.priority).toBe(80)
    // 待办期间天气不能反向抢占
    expect(machine.interrupt({ kind: 'reminder-weather', weather: '高温' })).toBeNull()
    // 4200ms 后自动回到安静期
    vi.advanceTimersByTime(4200)
    expect(machine.stateValue).toBe('quiet')
    // 显式 message 优先
    const custom = machine.interrupt({ kind: 'reminder-todo', message: '今晚 20:00 前记得完成训练打卡' })
    expect(custom?.bubble).toEqual({ kind: 'todo', text: '今晚 20:00 前记得完成训练打卡' })
    machine.stop()
  })

  it('天气提醒可打断睡眠，睡眠期间自动闲置动作暂停；resolve 后安静期重新计时', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const { machine, actions } = createMachine({ rng: () => 0 })
    machine.start()
    vi.advanceTimersByTime(PET_BEHAVIOR_QUIET_MIN_MS)
    expect(actions).toHaveLength(1)
    expect(machine.stateValue).toBe('action')
    // 自动动作播放中被打断
    const weather = machine.interrupt({ kind: 'reminder-weather', weather: '雾霾' })
    expect(weather?.bubble?.kind).toBe('weather')
    expect(PET_BEHAVIOR_WEATHER_REMINDERS.haze).toContain(weather?.bubble?.text)
    expect(machine.stateValue).toBe('interrupted')
    expect(actions).toHaveLength(2)
    vi.advanceTimersByTime(4200)
    expect(machine.stateValue).toBe('quiet')
    // 安静期内不会再残留旧动作
    vi.advanceTimersByTime(PET_BEHAVIOR_QUIET_MIN_MS - 1)
    expect(actions).toHaveLength(2)
    vi.advanceTimersByTime(1)
    expect(actions).toHaveLength(3)
    expect(actions[2].source).toBe('auto')
    machine.stop()
  })
})

describe('PetBehaviorMachine：页面不可见暂停（pause / resume）', () => {
  it('安静期中暂停：后台不生成本应到点的动作，恢复后按剩余时长继续', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const { machine, actions } = createMachine({ rng: () => 0 })
    machine.start()
    vi.advanceTimersByTime(3000)
    expect(machine.pause()).toBe(true)
    expect(machine.stateValue).toBe('paused')
    // 后台停留很久也不应触发动作
    vi.advanceTimersByTime(120_000)
    expect(actions).toHaveLength(0)
    expect(machine.stateValue).toBe('paused')
    expect(machine.pause()).toBe(false)
    expect(machine.resume()).toBe(true)
    expect(machine.stateValue).toBe('quiet')
    // 剩余 5000ms：再等 4999ms 仍无动作，1ms 后触发
    vi.advanceTimersByTime(4999)
    expect(actions).toHaveLength(0)
    vi.advanceTimersByTime(1)
    expect(actions).toHaveLength(1)
    machine.stop()
  })

  it('动作播放中暂停：恢复后重新发出当前意图并只补播剩余时长；结束后正常进入安静期', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const { machine, actions } = createMachine({ rng: () => 0 })
    machine.start()
    vi.advanceTimersByTime(8000)
    expect(actions).toHaveLength(1)
    const first = actions[0]
    expect(first.action).toBe('happy')
    vi.advanceTimersByTime(400)
    expect(machine.pause()).toBe(true)
    vi.advanceTimersByTime(30_000)
    expect(actions).toHaveLength(1)
    expect(machine.stateValue).toBe('paused')
    expect(machine.resume()).toBe(true)
    expect(machine.stateValue).toBe('action')
    expect(actions).toHaveLength(2)
    expect(actions[1].action).toBe('happy')
    // 剩余 600ms
    vi.advanceTimersByTime(599)
    expect(machine.stateValue).toBe('action')
    vi.advanceTimersByTime(1)
    expect(machine.stateValue).toBe('quiet')
    machine.stop()
  })

  it('打断期间暂停保留打断状态；恢复后拖拽仍可显式 resolve', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const { machine, actions } = createMachine({ rng: () => 0 })
    machine.start()
    machine.interrupt({ kind: 'drag' })
    expect(actions).toHaveLength(1)
    vi.advanceTimersByTime(1000)
    expect(machine.pause()).toBe(true)
    vi.advanceTimersByTime(5000)
    expect(machine.stateValue).toBe('paused')
    expect(machine.resume()).toBe(true)
    expect(machine.stateValue).toBe('interrupted')
    expect(machine.currentInterruptKind).toBe('drag')
    expect(actions).toHaveLength(2)
    expect(machine.resolveInterrupt('drag')).toBe(true)
    expect(machine.stateValue).toBe('quiet')
    machine.stop()
  })

  it('打断期间暂停时可直接 resolve 对应打断并清除旧指令，恢复后进入安静期', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const { machine, actions } = createMachine({ rng: () => 0 })
    machine.start()
    machine.interrupt({ kind: 'sleep' })
    expect(machine.currentDirective?.frame).toBe('sleep_pillow')
    expect(actions).toHaveLength(1)
    expect(machine.pause()).toBe(true)
    expect(machine.resolveInterrupt('sleep')).toBe(true)
    expect(machine.stateValue).toBe('paused')
    expect(machine.currentDirective).toBeNull()
    expect(machine.currentInterruptKind).toBeNull()
    expect(machine.resolveInterrupt('sleep')).toBe(false)
    // 暂停期间不补播旧打断；恢复后只进入安静期再抽新动作。
    vi.advanceTimersByTime(30_000)
    expect(actions).toHaveLength(1)
    expect(machine.resume()).toBe(true)
    expect(machine.stateValue).toBe('quiet')
    vi.advanceTimersByTime(PET_BEHAVIOR_QUIET_MIN_MS)
    expect(actions).toHaveLength(2)
    machine.stop()
  })

  it('停止后不触发任何动作，start 可重新开始安静期', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const { machine, actions } = createMachine({ rng: () => 0 })
    machine.start()
    vi.advanceTimersByTime(2000)
    machine.stop()
    expect(machine.stateValue).toBe('stopped')
    vi.advanceTimersByTime(60_000)
    expect(actions).toHaveLength(0)
    machine.start()
    expect(machine.stateValue).toBe('quiet')
    vi.advanceTimersByTime(PET_BEHAVIOR_QUIET_MIN_MS)
    expect(actions).toHaveLength(1)
    machine.stop()
  })
})

describe('文案映射：问候 / 天气 / 待办 / 睡眠', () => {
  it('问候语非空且可避免连续重复', () => {
    expect(PET_BEHAVIOR_GREETINGS.length).toBeGreaterThanOrEqual(5)
    for (const line of PET_BEHAVIOR_GREETINGS) expect(line.length).toBeGreaterThan(0)
    const first = pickPetGreeting(seededRng(1))
    const second = pickPetGreeting(seededRng(1), first)
    expect(second).not.toBe(first)
    expect(PET_BEHAVIOR_GREETINGS).toContain(second)
  })

  it('天气归类与提醒文案：雨/雪/热/霾/默认', () => {
    expect(normalizePetWeather('小雨')).toBe('rain')
    expect(normalizePetWeather('雷阵雨')).toBe('rain')
    expect(normalizePetWeather('雨夹雪')).toBe('rain')
    expect(normalizePetWeather('大雪')).toBe('cold')
    expect(normalizePetWeather('寒潮')).toBe('cold')
    expect(normalizePetWeather('高温')).toBe('hot')
    expect(normalizePetWeather('晴热')).toBe('hot')
    expect(normalizePetWeather('雾霾')).toBe('haze')
    expect(normalizePetWeather('沙尘')).toBe('haze')
    expect(normalizePetWeather('多云')).toBe('default')
    expect(normalizePetWeather('')).toBe('default')
    expect(normalizePetWeather(null)).toBe('default')
    expect(PET_BEHAVIOR_WEATHER_REMINDERS.rain.length).toBeGreaterThan(0)
    expect(PET_BEHAVIOR_WEATHER_REMINDERS.cold.length).toBeGreaterThan(0)
    expect(PET_BEHAVIOR_WEATHER_REMINDERS.hot.length).toBeGreaterThan(0)
    expect(PET_BEHAVIOR_WEATHER_REMINDERS.haze.length).toBeGreaterThan(0)
    expect(PET_BEHAVIOR_WEATHER_REMINDERS.default.length).toBeGreaterThan(0)
    expect(PET_BEHAVIOR_WEATHER_REMINDERS.rain).toContain(petWeatherReminderText('小雨', () => 0))
    expect(PET_BEHAVIOR_WEATHER_REMINDERS.cold).toContain(petWeatherReminderText('大雪', () => 0))
    expect(PET_BEHAVIOR_WEATHER_REMINDERS.hot).toContain(petWeatherReminderText('高温', () => 0))
    expect(PET_BEHAVIOR_WEATHER_REMINDERS.haze).toContain(petWeatherReminderText('雾霾', () => 0))
    expect(PET_BEHAVIOR_WEATHER_REMINDERS.default).toContain(petWeatherReminderText('多云', () => 0))
    const avoid = petWeatherReminderText('小雨', () => 0)
    expect(petWeatherReminderText('小雨', () => 0, avoid)).not.toBe(avoid)
  })

  it('待办提醒模板填充数量且不残留占位符；异常数量按 0 处理', () => {
    expect(PET_BEHAVIOR_TODO_REMINDERS.some((template) => template.includes('{count}'))).toBe(true)
    for (const template of PET_BEHAVIOR_TODO_REMINDERS) expect(template.length).toBeGreaterThan(0)
    for (const count of [0, 1, 3, 12, -5, 2.9, Number.NaN]) {
      const safe = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0
      for (let i = 0; i < PET_BEHAVIOR_TODO_REMINDERS.length; i += 1) {
        const rng = () => (i + 0.5) / PET_BEHAVIOR_TODO_REMINDERS.length
        const text = petTodoReminderText(count, rng)
        expect(text).not.toContain('{count}')
        expect(text).toBe(PET_BEHAVIOR_TODO_REMINDERS[i].replace(/\{count\}/g, String(safe)))
      }
    }
  })
})

describe('跨端纯度：模块不依赖浏览器全局对象与本地存储', () => {
  it('源码不含 window/document/localStorage 等宿主对象，也不 import Vue 或路径别名模块', () => {
    const candidates = [
      resolve(process.cwd(), 'src/utils/petBehavior.ts'),
      resolve(process.cwd(), 'frontend/src/utils/petBehavior.ts'),
    ]
    const source = readFileSync(candidates.find((candidate) => existsSync(candidate)) ?? candidates[0], 'utf8')
    const forbidden = ['window', 'document', 'localStorage', 'sessionStorage', 'navigator', 'requestAnimationFrame', 'matchMedia', 'getComputedStyle', 'location']
    for (const token of forbidden) {
      const pattern = new RegExp(`\\b${token}\\b`)
      expect(pattern.test(source), `petBehavior.ts 不应直接引用 ${token}`).toBe(false)
    }
    expect(source).not.toMatch(/^\s*import\s/m)
    expect(source).not.toMatch(/\bfrom\s+['"]vue['"]/)
    expect(source).not.toMatch(/@\//)
    // 默认定时器使用全局 setTimeout，可在 Web 与小程序/Node 环境复用
    expect(source).toContain('setTimeout')
    expect(source).toContain('clearTimeout')
  })

  it('createPetBehaviorMachine 工厂可创建并停止状态机', () => {
    const machine = createPetBehaviorMachine({ rng: () => 0 })
    expect(machine.stateValue).toBe('stopped')
    machine.start(0)
    expect(machine.stateValue).toBe('quiet')
    expect(machine.snapshot(0).quietRemainingMs).toBe(PET_BEHAVIOR_QUIET_MIN_MS)
    machine.stop()
    expect(machine.stateValue).toBe('stopped')
  })
})
