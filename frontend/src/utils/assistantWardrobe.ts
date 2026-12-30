import {
  ASSISTANT_MASCOT_ASSETS,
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

/** 用户对桌面散步的显式偏好；null 表示自动（宽屏默认散步、窄屏默认安全停靠）。 */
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

export const DEFAULT_ASSISTANT_OUTFIT: AssistantOutfitId = 'default-sport'

/** 宽屏（≥1280）默认在底部安全停靠栏散步；窄屏默认安全停靠（不自动散步）。 */
export const ASSISTANT_PET_DOCK_BREAKPOINT = 1280
/** 安全停靠栏高度：桌宠 96 + 底部留白 8 + 顶部留白 8；开启散步时由 .main 底部让出。 */
export const ASSISTANT_PET_DOCK_HEIGHT = 112
export const ASSISTANT_PET_WALK_SPEED = 64
export const ASSISTANT_PET_TRACK_MARGIN = 12
export const ASSISTANT_PET_TRACK_BOTTOM = 8
/** 连续摸摸头的冷却（仅限制语音气泡，不影响表情反馈）。 */
export const ASSISTANT_PAT_COOLDOWN_MS = 4000
export const ASSISTANT_PAT_BUBBLE_MS = 2600
/** 无互动且未散步时，多久进入 sleep 状态（需页面可见、未打开面板、未悬停）。 */
export const ASSISTANT_PET_SLEEP_AFTER_MS = 120_000

export const ASSISTANT_OUTFITS: readonly AssistantOutfit[] = [
  {
    id: 'default-sport',
    label: '运动装',
    shortLabel: '运',
    hint: '轻便运动',
    accent: '#2F7D6B',
    accessories: ['headband', 'whistle'],
    accessoryText: '头带 · 哨子',
  },
  {
    id: 'training',
    label: '训练装',
    shortLabel: '训',
    hint: '打卡训练',
    accent: '#C4772E',
    accessories: ['headband', 'dumbbell'],
    accessoryText: '发带 · 哑铃',
  },
  {
    id: 'review',
    label: '复习装',
    shortLabel: '复',
    hint: '复盘复习',
    accent: '#3E6FA8',
    accessories: ['glasses', 'clipboard'],
    accessoryText: '眼镜 · 记录板',
  },
  {
    id: 'rest',
    label: '休息装',
    shortLabel: '休',
    hint: '休息恢复',
    accent: '#6B5BA8',
    accessories: ['nightcap', 'moon'],
    accessoryText: '睡帽 · 月亮',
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
  '收到摸摸头！小析会乖乖待在安全停靠栏里。',
  '被摸头啦，状态 +1！记得训练前热身、训练后拉伸。',
  '小析在这里，想看计划或天气时点我打开就好。',
] as const

export function normalizeAssistantOutfit(value?: string | null): AssistantOutfitId {
  return value === 'default-sport' || value === 'training' || value === 'review' || value === 'rest'
    ? value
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
 * 按套装解析当前状态立绘：优先套装专属资源，缺失时回退默认套装对应状态。
 * 当前四套均为“基础立绘 + 轻量配饰叠加”，因此未配置 assets，天然回退默认图。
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

export function isAssistantPatrolEnabled(
  preference: AssistantPatrolPreference,
  viewportWidth: number,
  reducedMotion: boolean,
): boolean {
  if (reducedMotion) return false
  return preference ?? viewportWidth >= ASSISTANT_PET_DOCK_BREAKPOINT
}
