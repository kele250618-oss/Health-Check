import {
  ASSISTANT_MASCOT_ASSETS,
  ASSISTANT_PET_ASSETS,
  assistantOutfitAvatarUrl,
  normalizeAssistantMascotState,
  type AssistantMascotState,
} from './assistant'

/**
 * 小析桌宠 / 换装领域常量与持久化。
 * 仅前端偏好（localStorage），不涉及账号、成绩或任何后端接口。
 */

export type AssistantOutfitId = 'default-sport' | 'training' | 'review' | 'rest'

export type AssistantAccessoryId =
  | 'headband'
  | 'whistle'
  | 'dumbbell'
  | 'glasses'
  | 'clipboard'
  | 'nightcap'
  | 'moon'

/** 桌宠状态机：行为状态（与四态立绘资源解耦，展示时再映射到四态 PNG/SVG）。 */
export type MascotPetState = 'idle' | 'walk' | 'thinking' | 'happy' | 'sleep' | 'react'

/** 用户对桌面散步的显式偏好；null 表示自动（宽屏默认散步、窄屏默认停在右侧自由站位）。 */
export type AssistantPatrolPreference = boolean | null

export interface AssistantOutfit {
  id: AssistantOutfitId
  label: string
  shortLabel: string
  hint: string
  /** 配饰与徽标主色（装饰用途，不承载语义）。 */
  accent: string
  accessories: AssistantAccessoryId[]
  accessoryText: string
  /** 可选：某套装专属的立绘资源；缺省时回退到默认套装（基础四态立绘）。 */
  assets?: Partial<Record<AssistantMascotState, string>>
}

export const ASSISTANT_OUTFIT_STORAGE_KEY = 'xiaoxi.pet.outfit.v1'
export const ASSISTANT_ACCESSORIES_STORAGE_KEY = 'xiaoxi.pet.accessories.v1'
export const ASSISTANT_PATROL_STORAGE_KEY = 'xiaoxi.pet.patrol.v1'
export const ASSISTANT_HIDDEN_STORAGE_KEY = 'xiaoxi.pet.hidden.v1'
export const ASSISTANT_PET_SCALE_STORAGE_KEY = 'xiaoxi.pet.scale.v1'
export const ASSISTANT_PET_LAST_X_STORAGE_KEY = 'xiaoxi.pet.lastX.v1'
export const ASSISTANT_PET_ALARM_STORAGE_KEY = 'xiaoxi.pet.alarm.v1'

/** 桌宠可调尺寸档位（0.75x / 1.0x / 1.25x / 1.5x），持久化在 localStorage。 */
export const ASSISTANT_PET_SCALE_OPTIONS = [0.75, 1, 1.25, 1.5] as const
export type AssistantPetScale = (typeof ASSISTANT_PET_SCALE_OPTIONS)[number]
export const DEFAULT_ASSISTANT_PET_SCALE: AssistantPetScale = 1

/** 桌宠基础尺寸（宽屏 96；≤480px 视觉上为 84，与既有 CSS 一致）。 */
export const ASSISTANT_PET_BASE_SIZE = 96
export const ASSISTANT_PET_COMPACT_SIZE = 84
export const ASSISTANT_EDGE_TAB_SIZE = { width: 18, height: 56 } as const

/** 悬停/轻触时的小析短句（完整问答与分析仍在 AI 抽屉内）。 */
export const MASCOT_HOVER_LINES = [
  '嗨，我是小析～今天也要记得补水哦。',
  '训练前先热身，小析在这儿陪你。',
  '不用着急，一点点来，我陪你慢慢练。',
  '久坐啦？起来活动一下肩颈吧。',
  '今天也辛苦啦，记得好好吃饭、早点休息。',
] as const

/** 点击/轻拍时的短问候（自动收起；完整对话仍在抽屉）。 */
export const MASCOT_CLICK_GREETINGS = [
  '嗨，我是小析～今天也要一起加油！',
  '在呢在呢，有什么想聊的随时叫我。',
  '小析来啦～记得喝水、活动一下肩颈哦。',
  '嗨！点我一下，小析就出来陪你啦。',
] as const

/** 睡眠/休息模式的轻量状态气泡文案。 */
export const MASCOT_SLEEP_BUBBLE_TEXT = 'zzZ… 小析先眯一会儿，你也记得好好休息～'

/** 悬停气泡冷却 7s、停留 2.4s；摸摸头气泡冷却 4s、停留 2.6s。 */
export const ASSISTANT_HOVER_BUBBLE_COOLDOWN_MS = 7000
export const ASSISTANT_HOVER_BUBBLE_MS = 2400
export const ASSISTANT_ALARM_BUBBLE_MS = 6000

/**
 * 桌宠状态立绘映射（idle / happy / walk / thinking / sleep）：
 * - idle → 全身待机；happy → 全身开心；walk → 行走帧（walkA/walkB 交替 + 待机底图）；
 * - thinking → 全身提醒/思考姿态；sleep → 全身休息姿态（+ zzz 特效）。
 * 任意状态加载失败回退到默认 idle 立绘，再失败显示文字徽章（XiaoXiMascot onerror 链）。
 */
export const XIAOXI_PET_SPRITES: Record<MascotPetState, string> = {
  idle: ASSISTANT_PET_ASSETS.idle,
  happy: ASSISTANT_PET_ASSETS.happy,
  react: ASSISTANT_PET_ASSETS.happy,
  walk: ASSISTANT_PET_ASSETS.walkA,
  thinking: ASSISTANT_PET_ASSETS.remind,
  sleep: ASSISTANT_PET_ASSETS.rest,
}
export const XIAOXI_PET_DEFAULT_SPRITE = ASSISTANT_PET_ASSETS.idle

export const DEFAULT_ASSISTANT_OUTFIT: AssistantOutfitId = 'default-sport'

/** 宽屏（≥1280）默认在页面任意站位自由散步；窄屏默认停在页面右侧（不自动散步）。 */
export const ASSISTANT_PET_DOCK_BREAKPOINT = 1280
/** 兼容旧引用：已取消底部停靠栏与主内容底部让位，不再使用该高度。 */
export const ASSISTANT_PET_DOCK_HEIGHT = 112
/** 首次进入时的自由站位比例（页面可用高度 58% 处），避免默认贴底。 */
export const ASSISTANT_PET_DEFAULT_Y_RATIO = 0.58
/**
 * 小析运动装巡逻基础速度（px/s）：与 11px/帧 步距和 520ms 转身对齐——
 * 满速 11px / 100px/s = 110ms/帧，落在 100–120ms/帧目标区间。
 */
export const ASSISTANT_PET_WALK_SPEED = 100
export const ASSISTANT_PET_TRACK_MARGIN = 12
export const ASSISTANT_PET_TRACK_BOTTOM = 8
/** 连续摸摸头的冷却（仅限制语音气泡，不影响表情反馈）。 */
export const ASSISTANT_PAT_COOLDOWN_MS = 4000
export const ASSISTANT_PAT_BUBBLE_MS = 2600
/** 无互动且未散步时，多久进入 sleep 状态（需页面可见、未打开面板、未悬停）。 */
export const ASSISTANT_PET_SLEEP_AFTER_MS = 120_000

/**
 * 按当前穿搭生成的四态 Q 版头像（与桌宠同一素材族：图集 idle/lifted/idle_3 + 8 帧招手）。
 * 运动装（default-sport）沿用既有 `xiaoxi-*.png`（由运动装 4 帧行动流素材裁头肩，表情更完整，
 * 与运动装 4 帧「开心/生气/难过」行动流同源）；训练/复习/休息装分别使用各自穿搭生成的头像。
 */
function outfitAvatarAssets(pack: 'training' | 'review' | 'rest'): Record<AssistantMascotState, string> {
  return {
    idle: assistantOutfitAvatarUrl(pack, 'idle'),
    happy: assistantOutfitAvatarUrl(pack, 'happy'),
    remind: assistantOutfitAvatarUrl(pack, 'remind'),
    rest: assistantOutfitAvatarUrl(pack, 'rest'),
  }
}

export const ASSISTANT_OUTFITS: readonly AssistantOutfit[] = [
  {
    id: 'default-sport',
    label: '运动装',
    shortLabel: '运',
    hint: '轻便运动',
    accent: '#2E7D6B',
    accessories: ['headband', 'whistle'],
    accessoryText: '头带 · 哨子',
  },
  {
    id: 'training',
    label: '训练装',
    shortLabel: '训',
    hint: '打卡训练',
    accent: '#C87A2B',
    accessories: ['headband', 'dumbbell'],
    accessoryText: '发带 · 哑铃',
    assets: outfitAvatarAssets('training'),
  },
  {
    id: 'review',
    label: '复习装',
    shortLabel: '复',
    hint: '复盘复习',
    accent: '#4A78A8',
    accessories: ['glasses', 'clipboard'],
    accessoryText: '眼镜 · 记录板',
    assets: outfitAvatarAssets('review'),
  },
  {
    id: 'rest',
    label: '休息装',
    shortLabel: '休',
    hint: '休息恢复',
    accent: '#7D68B0',
    accessories: ['nightcap', 'moon'],
    accessoryText: '睡帽 · 月亮',
    assets: outfitAvatarAssets('rest'),
  },
]

export const assistantOutfits = ASSISTANT_OUTFITS
export const ASSISTANT_OUTFIT_IDS: AssistantOutfitId[] = ASSISTANT_OUTFITS.map((outfit) => outfit.id)

export const ASSISTANT_ACCESSORY_LABELS: Record<AssistantAccessoryId, string> = {
  headband: '运动头带',
  whistle: '哨子',
  dumbbell: '小哑铃',
  glasses: '圆框眼镜',
  clipboard: '记录板',
  nightcap: '睡帽',
  moon: '月亮',
}

export const MASCOT_PET_STATES: MascotPetState[] = ['idle', 'walk', 'thinking', 'happy', 'sleep', 'react']

export const MASCOT_PAT_LINES = [
  '嘿嘿，摸摸头～今天也一起把小目标完成吧！',
  '收到摸摸头！小析会乖乖待在页面里陪着你。',
  '被摸头啦，状态 +1！记得训练前热身、训练后拉伸。',
  '小析在这里，想看计划或天气时点我打开就好。',
] as const

export function normalizeAssistantOutfit(value?: string | null): AssistantOutfitId {
  // 兼容新 4 套穿搭 id（sport/casual/study/rest）与旧 id（default-sport/training/review/rest）。
  const mapped = value === 'sport'
    ? 'default-sport'
    : value === 'casual'
      ? 'training'
      : value === 'study'
        ? 'review'
        : value
  return mapped === 'default-sport' || mapped === 'training' || mapped === 'review' || mapped === 'rest'
    ? mapped
    : DEFAULT_ASSISTANT_OUTFIT
}

export function assistantOutfit(id?: AssistantOutfitId | string | null): AssistantOutfit {
  const normalized = normalizeAssistantOutfit(id)
  return ASSISTANT_OUTFITS.find((outfit) => outfit.id === normalized) ?? ASSISTANT_OUTFITS[0]
}

export function loadAssistantOutfit(): AssistantOutfitId {
  try {
    return normalizeAssistantOutfit(window.localStorage.getItem(ASSISTANT_OUTFIT_STORAGE_KEY))
  } catch {
    return DEFAULT_ASSISTANT_OUTFIT
  }
}

export function saveAssistantOutfit(outfit: AssistantOutfitId): void {
  try {
    window.localStorage.setItem(ASSISTANT_OUTFIT_STORAGE_KEY, normalizeAssistantOutfit(outfit))
  } catch {
    // 受限存储下仅本次会话生效
  }
}

export function loadAssistantAccessories(): boolean {
  try {
    const raw = window.localStorage.getItem(ASSISTANT_ACCESSORIES_STORAGE_KEY)
    return raw !== 'off' && raw !== 'false'
  } catch {
    return true
  }
}

export function saveAssistantAccessories(enabled: boolean): void {
  try {
    window.localStorage.setItem(ASSISTANT_ACCESSORIES_STORAGE_KEY, enabled ? 'on' : 'off')
  } catch {
    // 受限存储下仅本次会话生效
  }
}

export function loadAssistantPatrolPreference(): AssistantPatrolPreference {
  try {
    const raw = window.localStorage.getItem(ASSISTANT_PATROL_STORAGE_KEY)
    if (raw === 'on') return true
    if (raw === 'off') return false
  } catch {
    // 受限存储下使用自动策略
  }
  return null
}

export function saveAssistantPatrolPreference(preference: AssistantPatrolPreference): void {
  try {
    if (preference === null) {
      window.localStorage.removeItem(ASSISTANT_PATROL_STORAGE_KEY)
      return
    }
    window.localStorage.setItem(ASSISTANT_PATROL_STORAGE_KEY, preference ? 'on' : 'off')
  } catch {
    // 受限存储下仅本次会话生效
  }
}

export function loadAssistantHidden(): boolean {
  try {
    return window.localStorage.getItem(ASSISTANT_HIDDEN_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function saveAssistantHidden(hidden: boolean): void {
  try {
    if (hidden) window.localStorage.setItem(ASSISTANT_HIDDEN_STORAGE_KEY, '1')
    else window.localStorage.removeItem(ASSISTANT_HIDDEN_STORAGE_KEY)
  } catch {
    // 受限存储下仅本次会话生效
  }
}

/** 默认套装（基础四态立绘）：任意套装缺图或加载失败时的兜底资源。 */
export function defaultAssistantMascotAsset(state: AssistantMascotState): string {
  const normalized = normalizeAssistantMascotState(state)
  return ASSISTANT_MASCOT_ASSETS[normalized] ?? ASSISTANT_MASCOT_ASSETS.idle
}

/**
 * 按套装解析当前状态头像：优先套装专属资源，缺失时回退默认套装对应状态。
 * 四套穿搭均配置了由当前穿搭 Q 版素材族生成的头像（`static/assistant/outfits/<pack>/`），
 * 使问候/对话/品牌头像与当前穿搭桌宠保持同服装、同画风；未知穿搭回退默认运动装 Q 版头像。
 */
export function assistantOutfitAsset(outfitId: AssistantOutfitId, state: AssistantMascotState): string {
  const outfit = assistantOutfit(outfitId)
  const normalized = normalizeAssistantMascotState(state)
  return outfit.assets?.[normalized] ?? defaultAssistantMascotAsset(normalized)
}

/** 行为状态 → 四态立绘状态：只在数据为 idle 时让 thinking/sleep 接管画面，避免覆盖提醒/开心/休息语义。 */
export function resolvePetMascotState(
  petState: MascotPetState,
  dataState: AssistantMascotState,
): AssistantMascotState {
  if (petState === 'react' || petState === 'happy') return 'happy'
  if (petState === 'thinking') return dataState === 'idle' ? 'remind' : dataState
  if (petState === 'sleep') return dataState === 'idle' ? 'rest' : dataState
  return dataState
}

export function assistantPatBubbleText(index: number): string {
  return MASCOT_PAT_LINES[Math.abs(index) % MASCOT_PAT_LINES.length]
}

export function assistantHoverBubbleText(index: number): string {
  return MASCOT_HOVER_LINES[Math.abs(index) % MASCOT_HOVER_LINES.length]
}

export function assistantClickGreetingText(index: number): string {
  return MASCOT_CLICK_GREETINGS[Math.abs(index) % MASCOT_CLICK_GREETINGS.length]
}

export function normalizeAssistantPetScale(value: unknown): AssistantPetScale {
  const n = Number(value)
  return (ASSISTANT_PET_SCALE_OPTIONS as readonly number[]).includes(n) ? (n as AssistantPetScale) : DEFAULT_ASSISTANT_PET_SCALE
}

export function loadAssistantPetScale(): AssistantPetScale {
  try {
    const raw = window.localStorage.getItem(ASSISTANT_PET_SCALE_STORAGE_KEY)
    return raw === null ? DEFAULT_ASSISTANT_PET_SCALE : normalizeAssistantPetScale(raw)
  } catch {
    return DEFAULT_ASSISTANT_PET_SCALE
  }
}

export function saveAssistantPetScale(scale: AssistantPetScale): void {
  try {
    window.localStorage.setItem(ASSISTANT_PET_SCALE_STORAGE_KEY, String(normalizeAssistantPetScale(scale)))
  } catch {
    // 受限存储下仅本次会话生效
  }
}

/** 桌宠最后一次安全横坐标（巡逻/拖拽后），用于刷新后恢复站位。 */
export function loadAssistantPetLastX(): number | null {
  try {
    const stored = window.localStorage.getItem(ASSISTANT_PET_LAST_X_STORAGE_KEY)
    if (stored === null || stored === '') return null
    const raw = Number(stored)
    return Number.isFinite(raw) ? raw : null
  } catch {
    return null
  }
}

export function saveAssistantPetLastX(x: number): void {
  if (!Number.isFinite(x)) return
  try {
    window.localStorage.setItem(ASSISTANT_PET_LAST_X_STORAGE_KEY, String(Math.round(x)))
  } catch {
    // 受限存储下仅本次会话生效
  }
}

/** 轻量闹钟：单次提醒（倒计时或指定时间），到点后浏览器通知 + 小析气泡。 */
export interface AssistantPetAlarm {
  at: number
  label: string
  time: string
  /** 若由“N 分钟后”预设创建，记录分钟数便于再次选择。 */
  minutes?: number
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export function formatAssistantPetAlarmTime(at: number): string {
  const d = new Date(at)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/** 解析 HH:mm 为“今天或明天”的最近一次时间；非法返回 null。 */
export function nextAssistantAlarmAt(hhmm: string, nowMs = Date.now()): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm || '').trim())
  if (!match) return null
  const now = new Date(nowMs)
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(match[1]), Number(match[2]), 0, 0)
  let at = target.getTime()
  if (at <= nowMs) at += 24 * 60 * 60 * 1000
  return at
}

export function normalizeAssistantPetAlarm(raw: unknown, nowMs = Date.now()): AssistantPetAlarm | null {
  if (!raw || typeof raw !== 'object') return null
  const item = raw as Partial<AssistantPetAlarm>
  const at = Number(item.at)
  if (!Number.isFinite(at) || at <= nowMs) return null
  const label = typeof item.label === 'string' ? item.label.trim().slice(0, 40) : ''
  const time = typeof item.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(item.time) ? item.time : formatAssistantPetAlarmTime(at)
  const minutes = Number.isFinite(Number(item.minutes)) ? Number(item.minutes) : undefined
  return { at, label, time, ...(minutes && minutes > 0 ? { minutes } : {}) }
}

export function loadAssistantPetAlarm(nowMs = Date.now()): AssistantPetAlarm | null {
  try {
    const raw = window.localStorage.getItem(ASSISTANT_PET_ALARM_STORAGE_KEY)
    if (!raw) return null
    return normalizeAssistantPetAlarm(JSON.parse(raw), nowMs)
  } catch {
    return null
  }
}

export function saveAssistantPetAlarm(alarm: AssistantPetAlarm | null): void {
  try {
    if (alarm) window.localStorage.setItem(ASSISTANT_PET_ALARM_STORAGE_KEY, JSON.stringify(alarm))
    else window.localStorage.removeItem(ASSISTANT_PET_ALARM_STORAGE_KEY)
  } catch {
    // 受限存储下仅本次会话生效
  }
}

export function isAssistantPatrolEnabled(
  preference: AssistantPatrolPreference,
  viewportWidth: number,
  reducedMotion: boolean,
): boolean {
  // 用户显式开启/关闭（右键「散步模式」或换装面板开关）优先级最高：
  // 即使系统开启了“减少动态效果”，点击「散步模式」也必须能走动（只收敛呼吸/眨眼/弹跳，不做静态拒绝）。
  if (preference !== null) return preference
  if (reducedMotion) return false
  return viewportWidth >= ASSISTANT_PET_DOCK_BREAKPOINT
}
