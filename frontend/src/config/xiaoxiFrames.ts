/**
 * 小析桌宠 12 帧（3 列 × 4 行）雪碧图配置与帧清单（渲染出口单一事实源）。
 *
 * 图集：`public/static/assistant/pet/xiaoxi-pet-sheet.png`（960×1280，单格 320×320，透明底）。
 * 逐帧预切片：`public/static/assistant/pet/frames/xiaoxi-pet-{id}.png`（图集探测失败时的安全回退）。
 * 内部 64 帧动作语义（见 `xiaoxiFrames64.ts`）经 `useXiaoXiPet` 的 `toXiaoXiSpriteFrame` 收敛到本文件的 12 帧出口。
 *
 * 行 0：idle / walk1 / walk2
 * 行 1：run / chat_greet / ask_doubt
 * 行 2：analyze / point_tip / hydrate
 * 行 3：happy / exhausted / sleep
 */

export const XIAO_XI_PET_FRAME_IDS = [
  'idle',
  'walk1',
  'walk2',
  'run',
  'chat_greet',
  'ask_doubt',
  'analyze',
  'point_tip',
  'hydrate',
  'happy',
  'exhausted',
  'sleep',
] as const

export type XiaoXiPetFrame = (typeof XIAO_XI_PET_FRAME_IDS)[number]
export type XiaoXiPetShadowMotion = 'still' | 'walk' | 'run' | 'happy' | 'rest'

export interface XiaoXiPetFrameMeta {
  id: XiaoXiPetFrame
  /** 行（0–3）/ 列（0–2），对应 3×4 图集。 */
  row: number
  col: number
  /** CSS background-position 百分比。 */
  position: string
  xPercent: number
  yPercent: number
  label: string
  /** 脚下阴影动作档位。 */
  shadow: XiaoXiPetShadowMotion
}

function frameMeta(
  id: XiaoXiPetFrame,
  row: number,
  col: number,
  label: string,
  shadow: XiaoXiPetShadowMotion,
): XiaoXiPetFrameMeta {
  const xPercent = col === 0 ? 0 : col === 1 ? 50 : 100
  const yPercent = row === 0 ? 0 : row === 1 ? 33.333 : row === 2 ? 66.666 : 100
  return {
    id,
    row,
    col,
    xPercent,
    yPercent,
    position: `${xPercent}% ${yPercent}%`,
    label,
    shadow,
  }
}

export const XIAO_XI_PET_FRAME_MAP: Record<XiaoXiPetFrame, XiaoXiPetFrameMeta> = {
  idle: frameMeta('idle', 0, 0, '小析待机', 'still'),
  walk1: frameMeta('walk1', 0, 1, '小析散步（迈步 A）', 'walk'),
  walk2: frameMeta('walk2', 0, 2, '小析散步（迈步 B）', 'walk'),
  run: frameMeta('run', 1, 0, '小析慢跑巡逻', 'run'),
  chat_greet: frameMeta('chat_greet', 1, 1, '小析打招呼', 'still'),
  ask_doubt: frameMeta('ask_doubt', 1, 2, '小析疑惑确认', 'still'),
  analyze: frameMeta('analyze', 2, 0, '小析分析记录', 'still'),
  point_tip: frameMeta('point_tip', 2, 1, '小析指出建议', 'still'),
  hydrate: frameMeta('hydrate', 2, 2, '小析补水休闲', 'still'),
  happy: frameMeta('happy', 3, 0, '小析开心欢呼', 'happy'),
  exhausted: frameMeta('exhausted', 3, 1, '小析疲惫恢复', 'rest'),
  sleep: frameMeta('sleep', 3, 2, '小析休息睡眠', 'rest'),
}

const ATLAS_VERSION = 'v=20261230-align1'

export const XIAO_XI_PET_ATLAS = {
  url: `/static/assistant/pet/xiaoxi-pet-sheet.png?${ATLAS_VERSION}`,
  width: 960,
  height: 1280,
  columns: 3,
  rows: 4,
  cellSize: 320,
  backgroundSize: '300% 400%',
} as const

/** 12 帧预切片 PNG：覆盖层优先使用；图集探测失败时回退到 idle 切片。 */
export const XIAO_XI_PET_SLICES: Record<XiaoXiPetFrame, string> = {
  idle: `/static/assistant/pet/frames/xiaoxi-pet-idle.png?${ATLAS_VERSION}`,
  walk1: `/static/assistant/pet/frames/xiaoxi-pet-walk1.png?${ATLAS_VERSION}`,
  walk2: `/static/assistant/pet/frames/xiaoxi-pet-walk2.png?${ATLAS_VERSION}`,
  run: `/static/assistant/pet/frames/xiaoxi-pet-run.png?${ATLAS_VERSION}`,
  chat_greet: `/static/assistant/pet/frames/xiaoxi-pet-chat_greet.png?${ATLAS_VERSION}`,
  ask_doubt: `/static/assistant/pet/frames/xiaoxi-pet-ask_doubt.png?${ATLAS_VERSION}`,
  analyze: `/static/assistant/pet/frames/xiaoxi-pet-analyze.png?${ATLAS_VERSION}`,
  point_tip: `/static/assistant/pet/frames/xiaoxi-pet-point_tip.png?${ATLAS_VERSION}`,
  hydrate: `/static/assistant/pet/frames/xiaoxi-pet-hydrate.png?${ATLAS_VERSION}`,
  happy: `/static/assistant/pet/frames/xiaoxi-pet-happy.png?${ATLAS_VERSION}`,
  exhausted: `/static/assistant/pet/frames/xiaoxi-pet-exhausted.png?${ATLAS_VERSION}`,
  sleep: `/static/assistant/pet/frames/xiaoxi-pet-sleep.png?${ATLAS_VERSION}`,
}

/** 「重设大小」右键子菜单暴露的三档缩放（0.75 / 1.0 / 1.25）；1.5× 仅保留历史存储兼容。 */
export const XIAO_XI_PET_SCALE_MENU_OPTIONS = [0.75, 1, 1.25] as const

export type XiaoXiPetActivityState = 'leisure' | 'rest'
export type XiaoXiPetActivityMode = XiaoXiPetActivityState | null
export const XIAO_XI_PET_ACTIVITY_MODE_STORAGE_KEY = 'xiaoxi.pet.activityMode.v1'

/** 近 3 天训练负荷（分钟 × RPE）达到该阈值时触发疲惫关怀；仅用于桌宠动画反馈，不参与业务评分。 */
export const XIAO_XI_PET_HEAVY_LOAD_THRESHOLD = 900

/** 旧命名兼容：64 帧/24 帧内部别名 → 12 帧出口（兜底映射，正常路径由 useXiaoXiPet 映射）。 */
export const XIAO_XI_LEGACY_FRAME_ALIASES: Record<string, XiaoXiPetFrame> = {
  walk_a: 'walk1',
  walk_b: 'walk2',
  walk_c: 'walk1',
  run_a: 'run',
  run_b: 'run',
  greet: 'chat_greet',
  doubt: 'ask_doubt',
  inspect_lens: 'analyze',
  point_cheer: 'point_tip',
  celebrate: 'happy',
  sad_kneel: 'exhausted',
  fall_air: 'idle',
  dizzy: 'exhausted',
  read_book: 'hydrate',
  angry: 'idle',
  surprised: 'ask_doubt',
  note_taking: 'analyze',
  report_board: 'point_tip',
  alert_card: 'point_tip',
}

export function isXiaoXiPetFrame(value: unknown): value is XiaoXiPetFrame {
  return typeof value === 'string' && (XIAO_XI_PET_FRAME_IDS as readonly string[]).includes(value)
}

export function normalizeXiaoXiPetFrame(value: unknown, fallback: XiaoXiPetFrame = 'idle'): XiaoXiPetFrame {
  if (isXiaoXiPetFrame(value)) return value
  if (typeof value === 'string') {
    const alias = XIAO_XI_LEGACY_FRAME_ALIASES[value]
    if (alias) return alias
  }
  return fallback
}

export function xiaoXiPetFramePosition(frame: unknown): string {
  return XIAO_XI_PET_FRAME_MAP[normalizeXiaoXiPetFrame(frame)].position
}

export function xiaoXiPetFrameLabel(frame: unknown): string {
  return XIAO_XI_PET_FRAME_MAP[normalizeXiaoXiPetFrame(frame)].label
}

export interface XiaoXiPetSpriteStyle {
  backgroundImage: string
  backgroundSize: string
  backgroundPosition: string
  [key: string]: string
}

/** 12 帧 3×4 图集样式：background-size 固定 300% 400%，按帧切换 background-position。 */
export function xiaoXiPetSpriteStyle(
  frame: unknown,
  atlasUrl: string = XIAO_XI_PET_ATLAS.url,
): XiaoXiPetSpriteStyle {
  return {
    backgroundImage: `url("${atlasUrl}")`,
    backgroundSize: XIAO_XI_PET_ATLAS.backgroundSize,
    backgroundPosition: xiaoXiPetFramePosition(frame),
  }
}

function safeStorage(storage?: Storage): Storage | null {
  if (storage) return storage
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

export function normalizeXiaoXiPetActivityMode(value: unknown): XiaoXiPetActivityMode {
  return value === 'leisure' || value === 'rest' ? value : null
}

export function loadXiaoXiPetActivityMode(storage?: Storage): XiaoXiPetActivityMode {
  try {
    const target = safeStorage(storage)
    if (!target) return null
    return normalizeXiaoXiPetActivityMode(target.getItem(XIAO_XI_PET_ACTIVITY_MODE_STORAGE_KEY))
  } catch {
    return null
  }
}

export function saveXiaoXiPetActivityMode(mode: XiaoXiPetActivityMode, storage?: Storage): void {
  try {
    const target = safeStorage(storage)
    if (!target) return
    const normalized = normalizeXiaoXiPetActivityMode(mode)
    if (normalized === null) target.removeItem(XIAO_XI_PET_ACTIVITY_MODE_STORAGE_KEY)
    else target.setItem(XIAO_XI_PET_ACTIVITY_MODE_STORAGE_KEY, normalized)
  } catch {
    // localStorage 不可用时仅保留内存态
  }
}

/**
 * 判断用户问题是否足够含糊、需要小析先做澄清确认（只影响桌宠的 ask_doubt 帧，不影响模型路由）。
 * 纯规则、确定性，不调用任何后端或 AI。
 */
export function isClarifyingQuestion(rawText: string): boolean {
  const text = rawText.trim().replace(/[？?！!。，,、\s]+$/g, '')
  if (!text) return false
  if (/^(帮我|给我|小析)?(看看|看一下|分析一下|说说|讲讲)[呢呀啊嘛]?$/.test(text)) return true
  if (text.length <= 4) {
    return /^(这个|那个|它|这|那|然后|怎么办|为什么|怎么|如何|帮我|看看|说说)[呢呀啊嘛]?$/.test(text)
      || /^(这个|那个|它)/.test(text)
  }
  if (text.length <= 12 && /^(这个|那个|它)/.test(text)) return true
  return false
}

/**
 * 回答是否适合在 happy 之后追加一个 point_tip 指出建议帧。
 * 纯前端动画编排启发式，不改变回复内容与来源展示。
 */
export function shouldFollowPointTip(reply: unknown): boolean {
  if (typeof reply !== 'string') return false
  const text = reply.trim()
  if (!text) return false
  return /建议|可以|注意|试试|推荐|保持|安排|步骤|每天|先|方法|练习|搭配|补充/.test(text)
}
