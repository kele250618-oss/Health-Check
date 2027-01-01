/**
 * 小析桌宠纯 TS 行为大脑（Web 与 uni-app / 微信小程序共用）。
 *
 * 设计约束（对应 docs/小析_浏览器桌宠与小程序兼容_需求与优化提示词.md）：
 * - 不引用任何宿主环境全局对象与本地存储：时钟、随机数、定时器、存储全部由调用方注入；
 * - 只输出「意图」：{ action, frame, pose, direction, bubble, durationMs, source, priority }，
 *   由渲染层决定怎么画（Web 逐帧图片 / Canvas / 小程序 movable-view）；
 * - 16 个动作元数据表（沿用 4 套穿搭 × 16 动作的既有动作键）：权重、冷却、时长、标签；
 * - ActionSelector：基础权重 + 单动作 cooldownMs 冷却 + history 最近 N 项（默认 3）零权重防重复 + 本轮无候选时兜底回归 idle；
 * - PetBehaviorMachine：安静期（默认 8–20s）→ 抽取并播放 1 个 One-shot 动作 → 自动回归 idle 安静期；
 *   拖拽 / 点击互动 / 睡眠 / 天气提醒 / 待办提醒可高优先级打断并接管，结束后重新进入安静期；
 *   提供 pause / resume 供页面不可见（Web 的 visibilitychange、小程序的 onHide/onShow）时暂停全部定时器。
 */

/** 16 个动作键，顺序与前端穿搭动作表保持一致。 */
export const PET_BEHAVIOR_ACTION_IDS = [
  'idle',
  'walk_a',
  'walk_b',
  'walk_c',
  'run',
  'happy',
  'angry',
  'sad',
  'surprised',
  'doubt',
  'greet',
  'analyze',
  'point_tip',
  'hydrate',
  'exhausted',
  'fall_or_sleep',
] as const

export type PetBehaviorActionId = (typeof PET_BEHAVIOR_ACTION_IDS)[number]

export type PetBehaviorActionKind = 'base' | 'locomotion' | 'one-shot' | 'special'
export type PetBehaviorDirection = 'front' | 'left' | 'right'
export type PetBehaviorBubbleKind = 'greet' | 'weather' | 'todo' | 'care' | 'sleep'
export type PetBehaviorInterruptKind = 'drag' | 'click' | 'sleep' | 'reminder-todo' | 'reminder-weather'

export interface PetBehaviorActionMeta {
  /** 16 动作键（也是穿搭渲染器的动作键）。 */
  id: PetBehaviorActionId
  label: string
  kind: PetBehaviorActionKind
  /**
   * 基础抽取权重。`0` 表示不参与随机闲置抽取：
   * 基础待机、移动类与特殊（拖拽/睡眠）动作由上层显式驱动。
   */
  weight: number
  /** 单动作冷却（ms）：从被选中/打断触发时刻起算，冷却期内不进入候选池。 */
  cooldownMs: number
  /** 单次播放时长（ms）。 */
  durationMs: number
  /** 最短停留（ms）：上层排队时用于避免硬切。 */
  minHoldMs: number
  /** 旧 64 帧逐帧语义帧键（DOM 逐帧回退渲染器兼容）。 */
  frame: string
  /** 拟真 Canvas 图集姿态键（living v4）。 */
  pose: string
  tags: readonly string[]
  /** 可选被动词条；自动闲置动作默认不弹气泡，避免打扰。 */
  bubbleHint?: string
}

/**
 * 16 动作元数据表（单一事实源）。
 * 权重与冷却只决定「闲置时随机抽到什么」；显式交互（散步/点击/睡眠/提醒/拖拽）不受权重约束。
 */
export const PET_BEHAVIOR_ACTIONS: readonly PetBehaviorActionMeta[] = [
  {
    id: 'idle',
    label: '待机陪伴',
    kind: 'base',
    weight: 0,
    cooldownMs: 0,
    durationMs: 1800,
    minHoldMs: 600,
    frame: 'idle',
    pose: 'idle',
    tags: ['base', 'quiet'],
  },
  {
    id: 'walk_a',
    label: '散步（迈步 A）',
    kind: 'locomotion',
    weight: 0,
    cooldownMs: 0,
    durationMs: 170,
    minHoldMs: 100,
    frame: 'walk_1',
    pose: 'walk_1',
    tags: ['locomotion'],
  },
  {
    id: 'walk_b',
    label: '散步（迈步 B）',
    kind: 'locomotion',
    weight: 0,
    cooldownMs: 0,
    durationMs: 170,
    minHoldMs: 100,
    frame: 'walk_2',
    pose: 'walk_2',
    tags: ['locomotion'],
  },
  {
    id: 'walk_c',
    label: '散步（迈步 C）',
    kind: 'locomotion',
    weight: 0,
    cooldownMs: 0,
    durationMs: 170,
    minHoldMs: 100,
    frame: 'walk_3',
    pose: 'walk_3',
    tags: ['locomotion'],
  },
  {
    id: 'run',
    label: '慢跑巡逻',
    kind: 'locomotion',
    weight: 0,
    cooldownMs: 0,
    durationMs: 140,
    minHoldMs: 90,
    frame: 'run_1',
    pose: 'run_1',
    tags: ['locomotion', 'sprint'],
  },
  {
    id: 'happy',
    label: '开心欢呼',
    kind: 'one-shot',
    weight: 10,
    cooldownMs: 30_000,
    durationMs: 1000,
    minHoldMs: 650,
    frame: 'pom_cheer',
    pose: 'happy_wave',
    tags: ['mood', 'positive'],
    bubbleHint: '太棒啦，小析为你欢呼！',
  },
  {
    id: 'angry',
    label: '鼓脸冒气',
    kind: 'one-shot',
    weight: 3,
    cooldownMs: 60_000,
    durationMs: 900,
    minHoldMs: 550,
    frame: 'pout_tap',
    pose: 'angry_pout',
    tags: ['mood', 'negative'],
    bubbleHint: '哼，再拖延小析要冒气啦！',
  },
  {
    id: 'sad',
    label: '委屈难过',
    kind: 'one-shot',
    weight: 3,
    cooldownMs: 60_000,
    durationMs: 1000,
    minHoldMs: 650,
    frame: 'cry_kneel',
    pose: 'cry_sad',
    tags: ['mood', 'negative'],
    bubbleHint: '呜呜，小析有点委屈…',
  },
  {
    id: 'surprised',
    label: '震惊跳起',
    kind: 'one-shot',
    weight: 5,
    cooldownMs: 45_000,
    durationMs: 850,
    minHoldMs: 450,
    frame: 'shock_jump',
    pose: 'shock_scare',
    tags: ['mood', 'reaction'],
    bubbleHint: '诶？！等一下！',
  },
  {
    id: 'doubt',
    label: '疑惑思考',
    kind: 'one-shot',
    weight: 6,
    cooldownMs: 35_000,
    durationMs: 1100,
    minHoldMs: 650,
    frame: 'think_q',
    pose: 'think_q',
    tags: ['focus', 'reaction'],
    bubbleHint: '小析想一想…',
  },
  {
    id: 'greet',
    label: '打招呼',
    kind: 'one-shot',
    weight: 9,
    cooldownMs: 25_000,
    durationMs: 950,
    minHoldMs: 600,
    frame: 'greet_talk',
    pose: 'greet',
    tags: ['social', 'positive'],
    bubbleHint: '嗨，我是小析，有什么想聊的？',
  },
  {
    id: 'analyze',
    label: '分析记录',
    kind: 'one-shot',
    weight: 7,
    cooldownMs: 40_000,
    durationMs: 1000,
    minHoldMs: 550,
    frame: 'lens_scan',
    pose: 'lens_scan',
    tags: ['focus'],
    bubbleHint: '正在整理要点，马上就好…',
  },
  {
    id: 'point_tip',
    label: '指出建议',
    kind: 'one-shot',
    weight: 6,
    cooldownMs: 40_000,
    durationMs: 1100,
    minHoldMs: 600,
    frame: 'chart_pitch',
    pose: 'report_board',
    tags: ['focus', 'advice'],
    bubbleHint: '给你划个重点～',
  },
  {
    id: 'hydrate',
    label: '补水放松',
    kind: 'one-shot',
    weight: 8,
    cooldownMs: 45_000,
    durationMs: 1200,
    minHoldMs: 700,
    frame: 'drink_bottle',
    pose: 'hydrate',
    tags: ['care', 'health'],
    bubbleHint: '喝口水，活动一下肩颈～',
  },
  {
    id: 'exhausted',
    label: '疲惫喘气',
    kind: 'one-shot',
    weight: 3,
    cooldownMs: 90_000,
    durationMs: 1300,
    minHoldMs: 750,
    frame: 'pant_bend',
    pose: 'exhausted_pant',
    tags: ['care', 'recovery'],
    bubbleHint: '有点累啦，记得放慢节奏休息一下～',
  },
  {
    id: 'fall_or_sleep',
    label: '趴下休息 / 下落',
    kind: 'special',
    weight: 0,
    cooldownMs: 0,
    durationMs: 1100,
    minHoldMs: 500,
    frame: 'sleep_pillow',
    pose: 'sleep_1',
    tags: ['special', 'sleep', 'drag'],
  },
]

export const PET_BEHAVIOR_ACTION_MAP: Record<PetBehaviorActionId, PetBehaviorActionMeta> = Object.fromEntries(
  PET_BEHAVIOR_ACTIONS.map((action) => [action.id, action]),
) as Record<PetBehaviorActionId, PetBehaviorActionMeta>

/** 默认安静期：One-shot 播完后回归 idle，等待 8–20s 再抽下一个动作。 */
export const PET_BEHAVIOR_QUIET_MIN_MS = 8_000
export const PET_BEHAVIOR_QUIET_MAX_MS = 20_000
/** 默认历史窗口：最近 3 个 One-shot 动作权重降为 0（含相邻 2 个，保证零连播）。 */
export const PET_BEHAVIOR_HISTORY_SIZE = 3
export const PET_BEHAVIOR_AUTO_PRIORITY = 10

// ---------------------------------------------------------------- 文案映射（问候 / 天气 / 待办 / 睡眠）

/** 点击互动问候语（随机不连播）。 */
export const PET_BEHAVIOR_GREETINGS: readonly string[] = [
  '嗨，我是小析～今天也要元气满满！',
  '你来啦，小析一直在这儿陪你～',
  '戳我干嘛呀？嘿嘿，一起加油吧！',
  '今天也要记得补水、按时吃饭哦。',
  '有什么想聊的，点开对话就能问我啦。',
  '慢慢来，小析陪你一点点变好。',
]

/** 待办提醒模板：`{count}` 会替换为未完成数量。 */
export const PET_BEHAVIOR_TODO_REMINDERS: readonly string[] = [
  '今天还有 {count} 项训练待办，别忘啦～',
  '待办清单里还有 {count} 项，小析提醒你一下～',
  '离今日目标还差一点点，{count} 项待办等你完成～',
  '记得看看今天的待办，小析陪你一起完成～',
]

export type PetWeatherCondition = 'rain' | 'cold' | 'hot' | 'haze' | 'default'

/** 天气提醒文案（按天气关键词归类）。 */
export const PET_BEHAVIOR_WEATHER_REMINDERS: Record<PetWeatherCondition, readonly string[]> = {
  rain: [
    '外面在下雨，出门记得带伞，训练可以改到室内～',
    '有雨哦，路面湿滑，训练前先看看场地是否安全。',
    '下雨啦，小析提醒你带好雨具、注意保暖～',
  ],
  cold: [
    '降温啦，注意保暖，训练前多热身几分钟～',
    '天气变冷了，记得加件外套，别着凉。',
    '有点冷哦，先热身再运动，身体会更舒服～',
  ],
  hot: [
    '天气有点热，记得补水、避开正午暴晒～',
    '高温天运动要量力而行，小析提醒你少量多次补水。',
    '外面很晒，训练尽量选早晚，注意防暑～',
  ],
  haze: [
    '空气不太好，减少户外运动，记得戴好口罩～',
    '有雾霾，今天更适合室内训练，保护好呼吸道。',
    '能见度不太高，出门注意安全，运动强度放轻一点～',
  ],
  default: [
    '出门前看看天气，训练记得量力而行～',
    '天气变化快，记得根据温度增减衣物哦。',
    '今天也要照顾好自己，训练前后记得补水～',
  ],
}

export const PET_BEHAVIOR_SLEEP_BUBBLE = 'zzZ...'
export const PET_BEHAVIOR_CARE_LINES: readonly string[] = [
  '喝口水，活动一下肩颈～',
  '坐久了就起来伸个懒腰吧。',
  '慢慢来，不着急，小析陪着你。',
  '记得按时吃饭，训练也要循序渐进。',
]

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(0.999999, Math.max(0, value))
}

function pickLine(lines: readonly string[], rng: () => number, avoid?: string | null): string {
  if (lines.length === 0) return ''
  if (lines.length === 1) return lines[0]
  const pool = avoid ? lines.filter((line) => line !== avoid) : lines
  const source = pool.length > 0 ? pool : lines
  const index = Math.floor(clamp01(rng()) * source.length) % source.length
  return source[index]
}

/** 随机取一句问候语；`avoid` 用于避免连续两次相同。 */
export function pickPetGreeting(rng: () => number = Math.random, avoid?: string | null): string {
  return pickLine(PET_BEHAVIOR_GREETINGS, rng, avoid)
}

/** 把任意天气/提示文案归类为 rain / cold / hot / haze / default。 */
export function normalizePetWeather(weather: string | null | undefined): PetWeatherCondition {
  const text = typeof weather === 'string' ? weather.trim() : ''
  if (!text) return 'default'
  if (/雨|雷|阵雨|暴雨|台风|潮湿/.test(text)) return 'rain'
  if (/雪|冰|寒|冷|霜|冻/.test(text)) return 'cold'
  if (/热|高温|晴热|酷暑|闷热/.test(text)) return 'hot'
  if (/霾|雾|沙尘|扬尘|空气污染|重度污染/.test(text)) return 'haze'
  return 'default'
}

/** 天气提醒文案；`weather` 可为原始天气字符串（如“小雨”“高温”）。 */
export function petWeatherReminderText(
  weather: string | null | undefined,
  rng: () => number = Math.random,
  avoid?: string | null,
): string {
  const condition = normalizePetWeather(weather)
  return pickLine(PET_BEHAVIOR_WEATHER_REMINDERS[condition], rng, avoid)
}

/** 待办提醒文案；`count` 取非负整数。 */
export function petTodoReminderText(
  count: number,
  rng: () => number = Math.random,
  avoid?: string | null,
): string {
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0
  const template = pickLine(PET_BEHAVIOR_TODO_REMINDERS, rng, avoid)
  return template.replace(/\{count\}/g, String(safeCount))
}

// ---------------------------------------------------------------- 高优先级打断

export interface PetBehaviorInterruptMeta {
  kind: PetBehaviorInterruptKind
  label: string
  /** 数值越大优先级越高；高优先级打断可抢占低优先级打断与自动闲置动作。 */
  priority: number
  action: PetBehaviorActionId
  /** 旧 64 帧逐帧渲染帧键。 */
  frame: string
  /** 拟真 Canvas 图集姿态键。 */
  pose: string
  /** 打断持续时长；`null` 表示由调用方显式 resolve（拖拽、睡眠）。 */
  durationMs: number | null
  bubbleKind: PetBehaviorBubbleKind | null
  bubbleDurationMs: number
}

/**
 * 高优先级打断表：拖拽(100) > 点击互动(90) > 待办提醒(80) > 天气提醒(75) > 睡眠(70) > 自动闲置(10)。
 * 高优先级可抢占低优先级；同级或更低级的新打断会被忽略，避免互相顶替造成抖动。
 */
export const PET_BEHAVIOR_INTERRUPTS: Record<PetBehaviorInterruptKind, PetBehaviorInterruptMeta> = {
  drag: {
    kind: 'drag',
    label: '拖拽',
    priority: 100,
    action: 'fall_or_sleep',
    frame: 'fall_air',
    pose: 'fall_air',
    durationMs: null,
    bubbleKind: null,
    bubbleDurationMs: 0,
  },
  click: {
    kind: 'click',
    label: '点击互动',
    priority: 90,
    action: 'greet',
    frame: 'greet_talk',
    pose: 'greet',
    durationMs: 2200,
    bubbleKind: 'greet',
    bubbleDurationMs: 2600,
  },
  'reminder-todo': {
    kind: 'reminder-todo',
    label: '待办提醒',
    priority: 80,
    action: 'point_tip',
    frame: 'chart_pitch',
    pose: 'report_board',
    durationMs: 4200,
    bubbleKind: 'todo',
    bubbleDurationMs: 4200,
  },
  'reminder-weather': {
    kind: 'reminder-weather',
    label: '天气提醒',
    priority: 75,
    action: 'point_tip',
    frame: 'chart_pitch',
    pose: 'report_board',
    durationMs: 4200,
    bubbleKind: 'weather',
    bubbleDurationMs: 4200,
  },
  sleep: {
    kind: 'sleep',
    label: '睡眠',
    priority: 70,
    action: 'fall_or_sleep',
    frame: 'sleep_pillow',
    pose: 'sleep_1',
    durationMs: null,
    bubbleKind: 'sleep',
    bubbleDurationMs: 3000,
  },
}

export const PET_BEHAVIOR_INTERRUPT_KINDS: readonly PetBehaviorInterruptKind[] = [
  'drag',
  'click',
  'sleep',
  'reminder-todo',
  'reminder-weather',
]

export interface PetBehaviorBubble {
  kind: PetBehaviorBubbleKind
  text: string
}

/** 状态机输出给渲染层的唯一意图对象。 */
export interface PetBehaviorDirective {
  /** 16 动作键（穿搭渲染器 / 上层状态使用）。 */
  action: PetBehaviorActionId
  /** 旧 64 帧逐帧渲染帧键。 */
  frame: string
  /** 拟真 Canvas 图集姿态键。 */
  pose: string
  direction: PetBehaviorDirection
  bubble: PetBehaviorBubble | null
  durationMs: number
  source: 'auto' | 'interrupt'
  interruptKind?: PetBehaviorInterruptKind
  priority: number
}

export interface PetBehaviorInterruptPayload {
  kind: PetBehaviorInterruptKind
  /** 天气原文（用于匹配提醒文案），如“小雨”“高温”“雾霾”。 */
  weather?: string | null
  /** 未完成待办数量，用于 `{count}` 文案。 */
  todoCount?: number
  /** 业务侧已生成的提醒文案；提供时优先于内置映射。 */
  message?: string | null
  now?: number
}

// ---------------------------------------------------------------- ActionSelector

export interface ActionSelectorOptions {
  actions?: readonly PetBehaviorActionMeta[]
  /** 历史防重复窗口，默认 3（最近 3 个 One-shot 动作权重为 0）。 */
  historySize?: number
  /** 注入随机数（0 ≤ r < 1），便于测试与跨端复现。 */
  rng?: () => number
  /** 注入时钟（ms）。 */
  now?: () => number
}

export interface PetBehaviorWeightEntry {
  action: PetBehaviorActionMeta
  weight: number
  reason: 'candidate' | 'history' | 'cooldown' | 'static'
}

/**
 * 加权防重复选择器：
 * - 单动作冷却未结束时权重为 0；
 * - 命中最近 historySize 个历史动作时权重为 0；
 * - 其余按基础权重做轮盘赌；候选池为空返回 null（由上层兜底到 idle）。
 */
export class ActionSelector {
  private readonly actions: readonly PetBehaviorActionMeta[]
  private readonly historySize: number
  private readonly rng: () => number
  private readonly nowFn: () => number
  private readonly history: PetBehaviorActionId[] = []
  private readonly cooldownUntil = new Map<PetBehaviorActionId, number>()

  constructor(options: ActionSelectorOptions = {}) {
    this.actions = options.actions ?? PET_BEHAVIOR_ACTIONS
    this.historySize = Math.max(0, Math.floor(options.historySize ?? PET_BEHAVIOR_HISTORY_SIZE))
    this.rng = options.rng ?? Math.random
    this.nowFn = options.now ?? (() => Date.now())
  }

  get allActions(): readonly PetBehaviorActionMeta[] {
    return this.actions
  }

  get selectableActions(): readonly PetBehaviorActionMeta[] {
    return this.actions.filter((action) => action.kind === 'one-shot' && action.weight > 0)
  }

  /** 最近播放历史（旧 → 新，最多 historySize 项）。 */
  get recent(): readonly PetBehaviorActionId[] {
    return [...this.history]
  }

  getHistory(): readonly PetBehaviorActionId[] {
    return [...this.history]
  }

  isInHistory(actionId: string, lookback = this.historySize): boolean {
    if (lookback <= 0) return false
    return this.history.slice(-lookback).includes(actionId as PetBehaviorActionId)
  }

  cooldownRemaining(actionId: string, at: number = this.nowFn()): number {
    const until = this.cooldownUntil.get(actionId as PetBehaviorActionId)
    if (until === undefined) return 0
    return Math.max(0, until - at)
  }

  isOnCooldown(actionId: string, at: number = this.nowFn()): boolean {
    return this.cooldownRemaining(actionId, at) > 0
  }

  /** 记录一次选择/触发：写入历史窗口并开始该动作冷却。 */
  record(actionId: string, at: number = this.nowFn()): void {
    const meta = this.actions.find((action) => action.id === actionId)
    if (!meta) return
    if (meta.kind === 'one-shot') {
      const existing = this.history.indexOf(meta.id)
      if (existing >= 0) this.history.splice(existing, 1)
      this.history.push(meta.id)
      if (this.historySize === 0) {
        this.history.length = 0
      } else {
        while (this.history.length > this.historySize) this.history.shift()
      }
    }
    if (meta.cooldownMs > 0) {
      const until = at + meta.cooldownMs
      const previous = this.cooldownUntil.get(meta.id) ?? 0
      this.cooldownUntil.set(meta.id, Math.max(previous, until))
    }
  }

  /** 每个动作在当前时刻的权重与原因（调试/单测用）。 */
  weights(at: number = this.nowFn()): PetBehaviorWeightEntry[] {
    return this.actions.map((action) => {
      if (action.kind !== 'one-shot' || action.weight <= 0) {
        return { action, weight: 0, reason: 'static' }
      }
      if (this.isInHistory(action.id)) {
        return { action, weight: 0, reason: 'history' }
      }
      if (this.isOnCooldown(action.id, at)) {
        return { action, weight: 0, reason: 'cooldown' }
      }
      return { action, weight: action.weight, reason: 'candidate' }
    })
  }

  /** 按权重抽取下一个可播放 One-shot；无候选时返回 null（兜底到 idle）。 */
  select(at: number = this.nowFn()): PetBehaviorActionMeta | null {
    const candidates = this.weights(at).filter((entry) => entry.weight > 0)
    if (candidates.length === 0) return null
    const total = candidates.reduce((sum, entry) => sum + entry.weight, 0)
    if (total <= 0) return null
    let roll = clamp01(this.rng()) * total
    for (const entry of candidates) {
      roll -= entry.weight
      if (roll < 0) return entry.action
    }
    return candidates[candidates.length - 1].action
  }

  selectId(at: number = this.nowFn()): PetBehaviorActionId | null {
    return this.select(at)?.id ?? null
  }

  reset(): void {
    this.history.length = 0
    this.cooldownUntil.clear()
  }
}

// ---------------------------------------------------------------- 状态机（安静期 / 动作 / 打断 / 暂停）

export type PetBehaviorState = 'stopped' | 'quiet' | 'action' | 'interrupted' | 'paused'

export interface PetBehaviorTimers {
  setTimer: (callback: () => void, delayMs: number) => unknown
  clearTimer: (handle: unknown) => void
}

const defaultTimers: PetBehaviorTimers = {
  setTimer: (callback, delayMs) => setTimeout(callback, Math.max(0, delayMs)),
  clearTimer: (handle) => {
    clearTimeout(handle as ReturnType<typeof setTimeout>)
  },
}

export interface PetBehaviorMachineOptions extends ActionSelectorOptions {
  /** 安静期范围（ms），默认 [8000, 20000]。 */
  quietRangeMs?: readonly [number, number]
  /** 自动闲置动作是否携带 `bubbleHint` 气泡；默认 false（安静陪伴，不打扰）。 */
  autoBubble?: boolean
  timers?: PetBehaviorTimers
  onAction?: (directive: PetBehaviorDirective) => void
  onInterrupt?: (directive: PetBehaviorDirective) => void
  onIdle?: (info: { quietMs: number }) => void
  onQuietScheduled?: (quietMs: number) => void
  onStateChange?: (state: PetBehaviorState, previous: PetBehaviorState) => void
}

export interface PetBehaviorSnapshot {
  state: PetBehaviorState
  directive: PetBehaviorDirective | null
  interruptKind: PetBehaviorInterruptKind | null
  /** 安静期剩余时长（仅 quiet 状态有意义）。 */
  quietRemainingMs: number
  /** 当前动作/打断剩余时长（0 表示无计时或未在播放）。 */
  actionRemainingMs: number
  history: readonly PetBehaviorActionId[]
  cooldowns: Readonly<Record<string, number>>
}

/**
 * 桌宠行为状态机：
 *
 *   stopped ──start()──▶ quiet ──安静期到──▶ action ──播完──▶ quiet ──…（无候选时保持 quiet 并兜底 idle）
 *                          │                    │
 *                          └── interrupt(kind) ─┴──▶ interrupted ──resolve/到点──▶ quiet
 *   任意状态 ──pause()──▶ paused ──resume()──▶ 原状态（保留剩余时长，定时器暂停）
 *
 * 定时器通过 `timers` 注入，默认使用全局 setTimeout/clearTimeout（Web 与小程序均可用）。
 */
export class PetBehaviorMachine {
  readonly selector: ActionSelector
  private readonly nowFn: () => number
  private readonly rng: () => number
  private readonly timers: PetBehaviorTimers
  private readonly quietMin: number
  private readonly quietMax: number
  private readonly autoBubble: boolean
  private readonly onAction?: (directive: PetBehaviorDirective) => void
  private readonly onInterrupt?: (directive: PetBehaviorDirective) => void
  private readonly onIdle?: (info: { quietMs: number }) => void
  private readonly onQuietScheduled?: (quietMs: number) => void
  private readonly onStateChange?: (state: PetBehaviorState, previous: PetBehaviorState) => void

  private state: PetBehaviorState = 'stopped'
  private directive: PetBehaviorDirective | null = null
  private interruptMeta: PetBehaviorInterruptMeta | null = null
  private timer: unknown = null
  private timerDueAt = 0
  private currentQuietMs = 0
  private pausedFrom: {
    state: Exclude<PetBehaviorState, 'stopped' | 'paused'>
    directive: PetBehaviorDirective | null
    interruptMeta: PetBehaviorInterruptMeta | null
    remainingMs: number
  } | null = null
  private readonly lastBubble: Partial<Record<PetBehaviorBubbleKind, string>> = {}

  constructor(options: PetBehaviorMachineOptions = {}) {
    this.selector = new ActionSelector({
      actions: options.actions,
      historySize: options.historySize,
      rng: options.rng,
      now: options.now,
    })
    this.nowFn = options.now ?? (() => Date.now())
    this.rng = options.rng ?? Math.random
    this.timers = options.timers ?? defaultTimers
    const min = Math.max(0, options.quietRangeMs?.[0] ?? PET_BEHAVIOR_QUIET_MIN_MS)
    const max = Math.max(min, options.quietRangeMs?.[1] ?? PET_BEHAVIOR_QUIET_MAX_MS)
    this.quietMin = min
    this.quietMax = max
    this.autoBubble = options.autoBubble ?? false
    this.onAction = options.onAction
    this.onInterrupt = options.onInterrupt
    this.onIdle = options.onIdle
    this.onQuietScheduled = options.onQuietScheduled
    this.onStateChange = options.onStateChange
  }

  get stateValue(): PetBehaviorState {
    return this.state
  }

  get currentDirective(): PetBehaviorDirective | null {
    return this.directive
  }

  get currentInterruptKind(): PetBehaviorInterruptKind | null {
    return this.interruptMeta?.kind ?? null
  }

  /** 下一次安静期随机值（默认 8–20s，含端点）。 */
  nextQuietMs(): number {
    const span = Math.max(0, this.quietMax - this.quietMin)
    const value = Math.round(this.quietMin + clamp01(this.rng()) * span)
    return Math.min(this.quietMax, Math.max(this.quietMin, value))
  }

  /** 视角从 stopped 或 paused 进入运行：重新开始一个安静期。 */
  start(now: number = this.nowFn()): void {
    this.clearTimer()
    this.pausedFrom = null
    this.directive = null
    this.interruptMeta = null
    this.scheduleQuiet(now, this.nextQuietMs())
  }

  stop(): void {
    this.clearTimer()
    this.pausedFrom = null
    this.directive = null
    this.interruptMeta = null
    this.setState('stopped')
  }

  /** 页面不可见：暂停定时器并记住剩余时长（不丢失当前动作/打断/安静期）。 */
  pause(now: number = this.nowFn()): boolean {
    if (this.state === 'stopped' || this.state === 'paused') return false
    const remainingMs = this.timerDueAt > 0 ? Math.max(0, this.timerDueAt - now) : 0
    this.clearTimer()
    this.pausedFrom = {
      state: this.state,
      directive: this.directive,
      interruptMeta: this.interruptMeta,
      remainingMs,
    }
    this.setState('paused')
    return true
  }

  /** 页面恢复可见：按剩余时长续跑；若安静期已过则尽快抽取（至少保留 300ms 缓冲）。 */
  resume(now: number = this.nowFn()): boolean {
    if (this.state !== 'paused' || !this.pausedFrom) return false
    const { state, directive, interruptMeta, remainingMs } = this.pausedFrom
    this.pausedFrom = null
    this.directive = directive
    this.interruptMeta = interruptMeta
    const wait = Math.max(300, remainingMs)
    if (state === 'quiet') {
      this.scheduleQuiet(now, wait, true)
      return true
    }
    if (state === 'action' && directive) {
      this.setState('action')
      this.directive = directive
      this.timerDueAt = now + wait
      this.timer = this.timers.setTimer(() => {
        this.timer = null
        this.completeAction(this.nowFn())
      }, wait)
      this.onAction?.(directive)
      return true
    }
    if (state === 'interrupted' && directive && interruptMeta) {
      this.setState('interrupted')
      this.directive = directive
      if (interruptMeta.durationMs !== null) {
        this.timerDueAt = now + wait
        this.timer = this.timers.setTimer(() => {
          this.timer = null
          this.resolveInterrupt(interruptMeta.kind, this.nowFn())
        }, wait)
      } else {
        this.timerDueAt = 0
      }
      this.onAction?.(directive)
      return true
    }
    // 兜底：未知组合时回到安静期
    this.directive = null
    this.interruptMeta = null
    this.scheduleQuiet(now, this.nextQuietMs())
    return true
  }

  /** 安静期到点（内部定时器触发或测试强制触发）：抽取并播放一个 One-shot。 */
  fireAuto(now: number = this.nowFn()): PetBehaviorDirective | null {
    if (this.state !== 'quiet') return null
    this.clearTimer()
    const action = this.selector.select(now)
    if (!action) {
      // 兜底回归 idle：候选全部在冷却/历史中，或没有可抽取动作。
      this.directive = null
      this.timerDueAt = 0
      this.onIdle?.({ quietMs: this.currentQuietMs })
      this.scheduleQuiet(now, this.nextQuietMs())
      return null
    }
    this.selector.record(action.id, now)
    const directive: PetBehaviorDirective = {
      action: action.id,
      frame: action.frame,
      pose: action.pose,
      direction: 'front',
      bubble: this.autoBubble && action.bubbleHint ? { kind: 'care', text: action.bubbleHint } : null,
      durationMs: action.durationMs,
      source: 'auto',
      priority: PET_BEHAVIOR_AUTO_PRIORITY,
    }
    this.directive = directive
    this.setState('action')
    this.timerDueAt = now + action.durationMs
    this.timer = this.timers.setTimer(() => {
      this.timer = null
      this.completeAction(this.nowFn())
    }, action.durationMs)
    this.onAction?.(directive)
    return directive
  }

  /** 测试 / 调试：跳过当前安静期立即抽取（若正处于打断或暂停则返回 null）。 */
  forceAuto(now: number = this.nowFn()): PetBehaviorDirective | null {
    if (this.state === 'stopped') this.start(now)
    if (this.state === 'paused' || this.state === 'interrupted') return null
    if (this.state === 'action') {
      this.clearTimer()
      this.directive = null
      this.setState('quiet')
    }
    return this.fireAuto(now)
  }

  /** 自动动作播完：回到 idle 并开启新的 8–20s 安静期。 */
  completeAction(now: number = this.nowFn()): void {
    if (this.state !== 'action') return
    this.clearTimer()
    this.directive = null
    this.timerDueAt = 0
    this.scheduleQuiet(now, this.nextQuietMs())
  }

  /**
   * 高优先级打断：拖拽 / 点击互动 / 睡眠 / 待办提醒 / 天气提醒。
   * 同优先级或更低优先级的新打断会被忽略（返回 null），避免拖拽时被反复顶替。
   */
  interrupt(payload: PetBehaviorInterruptPayload, now: number = payload.now ?? this.nowFn()): PetBehaviorDirective | null {
    if (this.state === 'stopped' || this.state === 'paused') return null
    const meta = PET_BEHAVIOR_INTERRUPTS[payload.kind]
    if (!meta) return null
    if (this.interruptMeta && this.interruptMeta.priority >= meta.priority) return null

    this.clearTimer()
    if (this.state === 'action') {
      // 旧自动动作已被打断；其冷却/历史已在选中时记录。
      this.directive = null
    }
    this.selector.record(meta.action, now)
    const bubble = this.buildInterruptBubble(meta, payload)
    const directive: PetBehaviorDirective = {
      action: meta.action,
      frame: meta.frame,
      pose: meta.pose,
      direction: 'front',
      bubble,
      durationMs: meta.durationMs ?? 0,
      source: 'interrupt',
      interruptKind: meta.kind,
      priority: meta.priority,
    }
    this.interruptMeta = meta
    this.directive = directive
    const previousState = this.state
    this.state = 'interrupted'
    if (previousState !== 'interrupted') this.onStateChange?.('interrupted', previousState)
    if (meta.durationMs !== null) {
      this.timerDueAt = now + meta.durationMs
      this.timer = this.timers.setTimer(() => {
        this.timer = null
        this.resolveInterrupt(meta.kind, this.nowFn())
      }, meta.durationMs)
    } else {
      this.timerDueAt = 0
    }
    this.onStateChange?.(this.state, 'interrupted')
    this.onInterrupt?.(directive)
    this.onAction?.(directive)
    return directive
  }

  /** 结束打断（拖拽松手 / 睡眠醒来 / 定时提醒到点）；结束后开启新的安静期。 */
  resolveInterrupt(kind?: PetBehaviorInterruptKind, now: number = this.nowFn()): boolean {
    // 右键休息/活动模式下行为机处于 paused；退出模式时仍须能解除暂停前记录的打断（如 sleep），
    // 否则 stale 的 behaviorDirective 会在苏醒过渡后把帧重新拉回睡眠。
    if (this.state === 'paused') {
      const paused = this.pausedFrom
      if (!paused || paused.state !== 'interrupted' || !paused.interruptMeta) return false
      if (kind && paused.interruptMeta.kind !== kind) return false
      const quietMs = this.nextQuietMs()
      this.pausedFrom = {
        state: 'quiet',
        directive: null,
        interruptMeta: null,
        remainingMs: quietMs,
      }
      this.directive = null
      this.interruptMeta = null
      this.timerDueAt = 0
      this.onQuietScheduled?.(quietMs)
      return true
    }
    if (this.state !== 'interrupted' || !this.interruptMeta) return false
    if (kind && this.interruptMeta.kind !== kind) return false
    this.clearTimer()
    this.interruptMeta = null
    this.directive = null
    this.timerDueAt = 0
    this.scheduleQuiet(now, this.nextQuietMs())
    return true
  }

  snapshot(now: number = this.nowFn()): PetBehaviorSnapshot {
    const remaining = this.timerDueAt > 0 ? Math.max(0, this.timerDueAt - now) : 0
    const cooldowns: Record<string, number> = {}
    for (const action of this.selector.allActions) {
      if (action.cooldownMs <= 0) continue
      const left = this.selector.cooldownRemaining(action.id, now)
      if (left > 0) cooldowns[action.id] = left
    }
    return {
      state: this.state,
      directive: this.directive,
      interruptKind: this.interruptMeta?.kind ?? null,
      quietRemainingMs: this.state === 'quiet' ? remaining : 0,
      actionRemainingMs: this.state === 'action' || this.state === 'interrupted' ? remaining : 0,
      history: this.selector.getHistory(),
      cooldowns,
    }
  }

  // ---------------------------------------------------------------- internal

  private buildInterruptBubble(
    meta: PetBehaviorInterruptMeta,
    payload: PetBehaviorInterruptPayload,
  ): PetBehaviorBubble | null {
    if (meta.bubbleKind === null) return null
    const kind = meta.bubbleKind
    const avoid = this.lastBubble[kind] ?? null
    let text = ''
    if (typeof payload.message === 'string' && payload.message.trim()) {
      text = payload.message.trim()
    } else if (kind === 'greet') {
      text = pickPetGreeting(this.rng, avoid)
    } else if (kind === 'weather') {
      text = petWeatherReminderText(payload.weather, this.rng, avoid)
    } else if (kind === 'todo') {
      text = petTodoReminderText(payload.todoCount ?? 0, this.rng, avoid)
    } else if (kind === 'sleep') {
      text = PET_BEHAVIOR_SLEEP_BUBBLE
    } else {
      text = pickLine(PET_BEHAVIOR_CARE_LINES, this.rng, avoid)
    }
    if (text) this.lastBubble[kind] = text
    return { kind, text }
  }

  private scheduleQuiet(now: number, quietMs: number, resuming = false): void {
    const delay = Math.max(0, Math.min(this.quietMax, Math.max(0, quietMs)))
    this.currentQuietMs = delay
    this.directive = null
    this.interruptMeta = null
    this.setState('quiet')
    this.timerDueAt = now + delay
    this.timer = this.timers.setTimer(() => {
      this.timer = null
      this.fireAuto(this.nowFn())
    }, delay)
    this.onQuietScheduled?.(delay)
    if (resuming) this.onIdle?.({ quietMs: delay })
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      this.timers.clearTimer(this.timer)
      this.timer = null
    }
  }

  private setState(next: PetBehaviorState): void {
    const previous = this.state
    if (previous === next) return
    this.state = next
    this.onStateChange?.(next, previous)
  }
}

/** 工厂：一次性创建带默认动作表的 `PetBehaviorMachine`。 */
export function createPetBehaviorMachine(options: PetBehaviorMachineOptions = {}): PetBehaviorMachine {
  return new PetBehaviorMachine(options)
}
