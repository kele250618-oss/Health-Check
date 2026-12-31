/**
 * 小析「行动流库」动作配置与角色资源清单（唯一配置事实源）。
 *
 * 资源目录：`public/characters/xiaoxi/actions/`（真透明 RGBA PNG，无阴影/无边框/无文字）
 * - neutral_3quarter.png：864×1152，中立站姿（单帧参考资源，底部中心锚点 {0.5, 1.0}）；
 * - neutral_wave_4f.png：1344×756，横向 4 格等宽等高（336×756/格），轻柔招呼；
 * - happy_4f.png：1344×756，横向 4 格等宽等高（336×756/格），情绪行动流「开心喜乐」；
 * - angry_pout_4f.png：1344×756，横向 4 格等宽等高（336×756/格），情绪行动流「认真提醒（可爱生气）」；
 * - sad_4f.png：1344×756，横向 4 格等宽等高（336×756/格），情绪行动流「低落难过」。
 *
 * 字段约定（与仓库既有清单/状态机命名保持一致）：
 * - id / label / sprite / layout / frameWidth / frameHeight / frameCount / fps / loop /
 *   anchor / nextState / tags；
 * - sprite 为相对 `public/` 根的路径（`./characters/...`），运行时经
 *   `resolveXiaoXiActionSpriteUrl()` 拼接 `import.meta.env.BASE_URL`，与 `rig.json` 的 `src` 口径一致；
 * - anchor 为单格内的归一化落点，{x: 0.5, y: 1.0} = 每格底部中心（脚底贴地面基线）；
 * - 非循环行动流（loop=false）播放完 `frameCount / fps` 秒后回到 `nextState`（idle）；
 * - 行动流切片严格按单格 frameWidth×frameHeight 横向切分，禁止跨格采样与拉伸变形。
 */

export interface XiaoXiActionAnchor {
  x: number
  y: number
}

export type XiaoXiActionLayout = 'horizontal'

export interface XiaoXiActionFlowConfig {
  id: string
  label: string
  sprite: string
  layout: XiaoXiActionLayout
  frameWidth: number
  frameHeight: number
  frameCount: number
  fps: number
  loop: boolean
  anchor: XiaoXiActionAnchor
  nextState: string
  tags: readonly string[]
}

export interface XiaoXiNeutralStanceResource {
  id: 'neutral_3quarter'
  label: string
  sprite: string
  width: number
  height: number
  anchor: XiaoXiActionAnchor
  tags: readonly string[]
}

export const XIAO_XI_ACTION_BASE_PATH = 'characters/xiaoxi/actions'
export const XIAO_XI_ACTION_IDLE_STATE = 'idle'
/** 行动流结束回到 idle 后的冷却时间（ms）：冷却期内拒绝再次触发，避免连点鬼畜抖动。 */
export const XIAO_XI_ACTION_COOLDOWN_MS = 350
/** 单帧 dt 上限（ms）：切后台回来/掉帧时单步最多推进 50ms，不跨帧不跳变。 */
export const XIAO_XI_ACTION_MAX_DELTA_MS = 50
/**
 * 行动流绘制高度相对 `PET_VISUAL_SIZE` 的比例：
 * 单格 336×756 内角色内容高约 607px（占比 0.803），穿搭 200×200 格内容高约 175px（占比 0.875），
 * 1.09 = 0.875 / 0.803，使行动流与 4 套穿搭在场景中的角色身高一致，行动流结束切回 idle 不跳尺寸。
 */
export const XIAO_XI_ACTION_VISUAL_HEIGHT_RATIO = 1.09

/** 中立站姿参考资源（单帧，供 idle 对照 / 资源清单展示，不进入行动流播放队列）。 */
export const XIAO_XI_ACTION_NEUTRAL: XiaoXiNeutralStanceResource = {
  id: 'neutral_3quarter',
  label: '中立站姿（微侧 3/4）',
  sprite: './characters/xiaoxi/actions/neutral_3quarter.png',
  width: 864,
  height: 1152,
  anchor: { x: 0.5, y: 1.0 },
  tags: ['neutral', 'reference', 'idle'],
}

export const XIAO_XI_ACTION_LIBRARY = {
  neutral_wave: {
    id: 'neutral_wave',
    label: '轻柔招呼',
    sprite: './characters/xiaoxi/actions/neutral_wave_4f.png',
    layout: 'horizontal',
    frameWidth: 336,
    frameHeight: 756,
    frameCount: 4,
    fps: 5,
    loop: false,
    anchor: { x: 0.5, y: 1.0 },
    nextState: 'idle',
    tags: ['idle', 'wave', 'joy'],
  },
  happy: {
    id: 'happy',
    label: '开心喜乐',
    sprite: './characters/xiaoxi/actions/happy_4f.png',
    layout: 'horizontal',
    frameWidth: 336,
    frameHeight: 756,
    frameCount: 4,
    fps: 6,
    loop: false,
    anchor: { x: 0.5, y: 1.0 },
    nextState: 'idle',
    tags: ['emotion', 'happy', 'joy', 'cheer', '喜', '乐'],
  },
  angry_pout: {
    id: 'angry_pout',
    label: '认真提醒（可爱生气）',
    sprite: './characters/xiaoxi/actions/angry_pout_4f.png',
    layout: 'horizontal',
    frameWidth: 336,
    frameHeight: 756,
    frameCount: 4,
    fps: 5,
    loop: false,
    anchor: { x: 0.5, y: 1.0 },
    nextState: 'idle',
    tags: ['emotion', 'angry', 'remind', 'pout', '怒'],
  },
  sad: {
    id: 'sad',
    label: '低落难过',
    sprite: './characters/xiaoxi/actions/sad_4f.png',
    layout: 'horizontal',
    frameWidth: 336,
    frameHeight: 756,
    frameCount: 4,
    fps: 4,
    loop: false,
    anchor: { x: 0.5, y: 1.0 },
    nextState: 'idle',
    tags: ['emotion', 'sad', 'comfort', '哀'],
  },
} as const satisfies Record<string, XiaoXiActionFlowConfig>

export type XiaoXiActionFlowId = keyof typeof XIAO_XI_ACTION_LIBRARY

export const XIAO_XI_ACTION_FLOW_IDS = Object.keys(XIAO_XI_ACTION_LIBRARY) as XiaoXiActionFlowId[]

export const XIAO_XI_ACTION_LIBRARY_LIST: readonly XiaoXiActionFlowConfig[] = XIAO_XI_ACTION_FLOW_IDS.map(
  (id) => XIAO_XI_ACTION_LIBRARY[id] as XiaoXiActionFlowConfig,
)

export function isXiaoXiActionFlowId(value: unknown): value is XiaoXiActionFlowId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(XIAO_XI_ACTION_LIBRARY, value)
}

export function getXiaoXiActionFlow(id: string): XiaoXiActionFlowConfig | null {
  return isXiaoXiActionFlowId(id) ? (XIAO_XI_ACTION_LIBRARY[id] as XiaoXiActionFlowConfig) : null
}

/** 相对 `public/` 根的 sprite 路径 → 运行时可访问 URL（兼容 BASE_URL 子路径部署）。 */
export function resolveXiaoXiActionSpriteUrl(sprite: string, baseUrl = import.meta.env.BASE_URL || '/'): string {
  const base = (baseUrl || '/').replace(/\/+$/, '')
  const clean = String(sprite || '').replace(/^\.?\//, '')
  return `${base}/${clean}`
}

/** 行动流整段时长（ms）：非循环用于判定播放完成；循环返回 null。 */
export function resolveXiaoXiActionDurationMs(action: Pick<XiaoXiActionFlowConfig, 'frameCount' | 'fps' | 'loop'>): number | null {
  if (action.loop) return null
  const fps = Number.isFinite(action.fps) && action.fps > 0 ? action.fps : 1
  const frames = Math.max(1, Math.trunc(Number.isFinite(action.frameCount) ? action.frameCount : 1))
  return (frames / fps) * 1000
}

/** 当前应显示的单帧下标：循环回绕，非循环夹紧到最后一帧。 */
export function resolveXiaoXiActionFrameIndex(
  action: Pick<XiaoXiActionFlowConfig, 'frameCount' | 'fps' | 'loop'>,
  elapsedMs: number,
): number {
  const frames = Math.max(1, Math.trunc(Number.isFinite(action.frameCount) ? action.frameCount : 1))
  const fps = Number.isFinite(action.fps) && action.fps > 0 ? action.fps : 1
  const elapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0
  const raw = Math.floor((elapsed / 1000) * fps)
  if (action.loop) return ((raw % frames) + frames) % frames
  return Math.max(0, Math.min(frames - 1, raw))
}

/**
 * 行动流单格切片（源图坐标系）：严格按单格 frameWidth×frameHeight 横向切片，
 * 下标越界时夹紧到首/末帧，绝不跨格采样。
 */
export function resolveXiaoXiActionFrameRect(
  action: Pick<XiaoXiActionFlowConfig, 'frameWidth' | 'frameHeight' | 'frameCount'>,
  frameIndex: number,
): { sx: number; sy: number; sw: number; sh: number; frameIndex: number } {
  const frames = Math.max(1, Math.trunc(Number.isFinite(action.frameCount) ? action.frameCount : 1))
  const idx = Number.isFinite(frameIndex) ? Math.max(0, Math.min(frames - 1, Math.trunc(frameIndex))) : 0
  return {
    sx: idx * action.frameWidth,
    sy: 0,
    sw: action.frameWidth,
    sh: action.frameHeight,
    frameIndex: idx,
  }
}

export interface XiaoXiActionDrawRect {
  left: number
  top: number
  width: number
  height: number
  /** 单一等比缩放系数（宽高共用，保证不变形）。 */
  scale: number
  footBaselineY: number
}

/**
 * 单格 → 目标绘制矩形：以底部中心锚点对齐场景落点 `anchorPoint`，宽高共用同一 scale（等比缩放，不拉伸）。
 * 绘制高度 = visualSize × XIAO_XI_ACTION_VISUAL_HEIGHT_RATIO，与穿搭精灵同一角色尺度。
 */
export function computeXiaoXiActionDrawRect(
  anchorPoint: XiaoXiActionAnchor,
  visualSize: number,
  action: Pick<XiaoXiActionFlowConfig, 'frameWidth' | 'frameHeight' | 'anchor'>,
): XiaoXiActionDrawRect {
  const safeVisual = Number.isFinite(visualSize) && visualSize > 0 ? visualSize : 0
  const scale = (safeVisual * XIAO_XI_ACTION_VISUAL_HEIGHT_RATIO) / action.frameHeight
  const width = action.frameWidth * scale
  const height = action.frameHeight * scale
  const ax = action.anchor?.x ?? 0.5
  const ay = action.anchor?.y ?? 1
  const left = anchorPoint.x - width * ax
  const top = anchorPoint.y - height * ay
  return { left, top, width, height, scale, footBaselineY: top + height * ay }
}

/** 配置自检：字段合法、id 唯一、切片尺寸为正、nextState 可回到 idle、锚点位于 0..1。 */
export function validateXiaoXiActionLibrary(
  library: Record<string, XiaoXiActionFlowConfig> = XIAO_XI_ACTION_LIBRARY,
): string[] {
  const errors: string[] = []
  const seen = new Set<string>()
  for (const [key, cfg] of Object.entries(library)) {
    if (!cfg || typeof cfg !== 'object') {
      errors.push(`action "${key}" config is invalid`)
      continue
    }
    if (cfg.id !== key) errors.push(`action "${key}" id "${cfg.id}" does not match its key`)
    if (seen.has(cfg.id)) errors.push(`action "${cfg.id}" id is duplicated`)
    seen.add(cfg.id)
    if (cfg.id === XIAO_XI_ACTION_IDLE_STATE) errors.push(`action "${cfg.id}" must not reuse reserved idle state id`)
    if (!cfg.label) errors.push(`action "${key}" label is missing`)
    if (cfg.layout !== 'horizontal') errors.push(`action "${key}" layout "${cfg.layout}" is unsupported`)
    if (!Number.isInteger(cfg.frameWidth) || cfg.frameWidth <= 0) errors.push(`action "${key}" frameWidth must be a positive integer`)
    if (!Number.isInteger(cfg.frameHeight) || cfg.frameHeight <= 0) errors.push(`action "${key}" frameHeight must be a positive integer`)
    if (!Number.isInteger(cfg.frameCount) || cfg.frameCount <= 0) errors.push(`action "${key}" frameCount must be a positive integer`)
    if (!Number.isFinite(cfg.fps) || cfg.fps <= 0 || cfg.fps > 30) errors.push(`action "${key}" fps ${cfg.fps} is out of range (0, 30]`)
    if (typeof cfg.loop !== 'boolean') errors.push(`action "${key}" loop must be boolean`)
    if (!cfg.anchor || !(cfg.anchor.x >= 0 && cfg.anchor.x <= 1) || !(cfg.anchor.y >= 0 && cfg.anchor.y <= 1)) {
      errors.push(`action "${key}" anchor is invalid`)
    }
    if (!Array.isArray(cfg.tags)) errors.push(`action "${key}" tags must be an array`)
    if (!cfg.nextState) {
      errors.push(`action "${key}" nextState is missing`)
    } else if (cfg.nextState !== XIAO_XI_ACTION_IDLE_STATE && !Object.prototype.hasOwnProperty.call(library, cfg.nextState)) {
      errors.push(`action "${key}" nextState "${cfg.nextState}" is not defined`)
    }
    if (!cfg.sprite) errors.push(`action "${key}" sprite is missing`)
  }
  return errors
}
