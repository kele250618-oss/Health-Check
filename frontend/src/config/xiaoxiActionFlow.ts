/**
 * 小析「行动流库」动作配置与角色资源清单（唯一配置事实源）。
 *
 * 资源目录：`public/characters/xiaoxi/actions/`（真透明 RGBA PNG，无阴影/无边框/无文字）
 * - neutral_3quarter.png：864×1152，中立站姿（单帧参考资源，底部中心锚点 {0.5, 1.0}）；
 * - neutral_wave_4f.png：1344×756，横向 4 格等宽等高（336×756/格），轻柔招呼；
 * - happy_4f.png：1344×756，横向 4 格等宽等高（336×756/格），情绪行动流「开心喜乐」；
 * - angry_pout_4f.png：1344×756，横向 4 格等宽等高（336×756/格），情绪行动流「认真提醒（可爱生气）」；
 * - sad_4f.png：1344×756，横向 4 格等宽等高（336×756/格），情绪行动流「低落难过」；
 * - wave_8f.png：1536×448，横向 8 格等宽等高（192×448/格），招手指令（8 帧、6fps、单次播放）；
 * - wave_{sport,training,review,rest}_8f.png：4 套服装各自的 8 帧招手变体（与 wave_8f.png 同规格，由 wave.outfitSprites 绑定）；
 * - cheer_8f.png：1536×448，横向 8 格等宽等高（192×448/格），元气应援（花球、点赞、挥手，8 帧、180ms/帧、单次）。
 *
 * 节奏约定（2027-01-01 调整，避免动作帧过快/不自然）：4 帧情绪动作统一 4fps（每帧 250ms，1s）；
 * 8 帧招手 6fps（每帧 166.7ms，约 1.33s，另加 110ms idle 入场缓冲）；8 帧元气应援 180ms/帧（约 1.44s），
 * 与 actions.ts 的 XIAO_XI_WAVE_FRAME_MS / XIAO_XI_CHEER_FRAME_MS 及预设兜底计时保持一致。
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

import type { XiaoXiOutfitPackId } from '@/config/xiaoxiOutfits'

export interface XiaoXiActionAnchor {
  x: number
  y: number
}

export type XiaoXiActionLayout = 'horizontal' | 'grid'

/**
 * 单帧基准校准元数据（全部使用源帧像素；可选，缺省回退动作级字段/0）。
 * 目的：不同素材（如 336×756 行动流与 192×448 8 帧招手图）切帧时脚底基线、脚底中心与头中心严格对齐。
 * - contentHeight：该帧 alpha 内容高度（px）；
 * - bottomPaddingPx：最低不透明像素到单格底边的透明行数（px）；
 * - footCenterOffsetX / headCenterOffsetX：脚底/头部水平中心相对单格中线（frameWidth/2）的实测偏移（正=偏右）；
 * - anchorOffsetX / anchorOffsetY：目标绘制锚点的整帧刚性补偿（源帧 px，正值向右/向下）。
 */
export interface XiaoXiActionFrameCalibration {
  contentHeight?: number
  bottomPaddingPx?: number
  footCenterOffsetX?: number
  headCenterOffsetX?: number
  anchorOffsetX?: number
  anchorOffsetY?: number
}

export interface XiaoXiActionTransitionIn {
  /** 过渡缓冲帧：默认取当前穿搭图集的 idle_1（与安静陪伴完全同源，避免跨素材基线错位）。 */
  frameKey: string
  /** 缓冲停留时长（ms），安全范围 90–120ms。 */
  durationMs: number
  /** 过渡帧来源：outfit = 当前穿搭图集（默认）；action = 行动流图集首帧。 */
  source?: 'outfit' | 'action'
}

export interface XiaoXiActionOutfitVariant {
  /** 当前穿搭专属精灵图（相对 public/ 根）。 */
  sprite: string
  /** 关联的阶段 1–5 图集元数据 id（便于资源自检与追溯）。 */
  atlasId?: string
  layout?: XiaoXiActionLayout
  cols?: number
  rows?: number
  frameWidth?: number
  frameHeight?: number
  frameCount?: number
  fps?: number
  loop?: boolean
  /** 单格内脚底基线所在源像素行；默认单格底边。 */
  baselineY?: number
  visualHeightRatio?: number
  contentHeight?: number
  bottomPaddingPx?: number
  footCenterOffsetX?: number
  headCenterOffsetX?: number
  anchorOffsetX?: number
  anchorOffsetY?: number
  frameCalibration?: readonly XiaoXiActionFrameCalibration[]
  outfitFrameCalibration?: Partial<Record<XiaoXiOutfitPackId, readonly XiaoXiActionFrameCalibration[]>>
}

export interface XiaoXiActionFlowConfig {
  id: string
  label: string
  sprite: string
  /** 可选：按当前穿搭覆盖的 8 帧精灵图（如 wave 的 4 套服装专属版本），未命中时回退 sprite。 */
  outfitSprites?: Partial<Record<XiaoXiOutfitPackId, string>>
  /**
   * 可选：按当前穿搭覆盖完整几何/基线/缩放元数据的专属图集（阶段 2/3 新图集）。
   * 与 outfitSprites 不同，允许不同穿搭使用不同单格尺寸、行列数与 baselineY（如 336×756 基线 714、
   * 336×378 基线 369）；解析到专属变体时绝不回退其他穿搭的基础图。
   */
  outfitVariants?: Partial<Record<XiaoXiOutfitPackId, XiaoXiActionOutfitVariant>>
  /** 可选：单格内脚底基线所在源像素行（如 714 / 369）；缺省按单格底边（frameHeight）对齐。 */
  baselineY?: number
  /**
   * 可选：该行动流的逐动作绘制高度比例（画布可见身高 = PET_VISUAL_SIZE × 该比例 ÷ 内容占比补偿）。
   * 取值 = XIAO_XI_ACTION_IDLE_CONTENT_RATIO ÷ (素材站立帧内容高 ÷ frameHeight)，未声明时回退全局默认 1.09。
   */
  visualHeightRatio?: number
  /** 可选：站立参考帧内容高度（源 px），用于校验 visualHeightRatio = 0.88 × frameHeight ÷ contentHeight。 */
  contentHeight?: number
  /** 可选：参考帧底部透明留白（源 px），最低不透明像素到单格底边的距离。 */
  bottomPaddingPx?: number
  /** 可选：参考帧脚底水平中心相对单格中线的源 px 偏移（正=偏右）。 */
  footCenterOffsetX?: number
  /** 可选：参考帧头部水平中心相对单格中线的源 px 偏移（正=偏右）。 */
  headCenterOffsetX?: number
  /** 可选：整段动作统一的锚点刚性补偿（源 px），逐帧校准缺省时回退。 */
  anchorOffsetX?: number
  anchorOffsetY?: number
  /** 可选：逐帧校准（按 frameIndex 索引，长度应等于 frameCount）。 */
  frameCalibration?: readonly XiaoXiActionFrameCalibration[]
  /** 可选：按穿搭覆盖的逐帧校准（用于 wave 四套穿搭分别对齐各自 idle 基准）。 */
  outfitFrameCalibration?: Partial<Record<XiaoXiOutfitPackId, readonly XiaoXiActionFrameCalibration[]>>
  /** 可选：入场过渡缓冲（如 idle → wave 插入 1 帧 idle_1，停留 90–120ms，避免站姿直接跳到抬手高点）。 */
  transitionIn?: XiaoXiActionTransitionIn
  cols?: number
  rows?: number
  waveTransition?: typeof XIAO_XI_WAVE_TRANSITION
  transitionOutMs?: number
  frameDurationsMs?: readonly number[]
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
 * 行动流默认绘制高度相对 `PET_VISUAL_SIZE` 的比例（未显式声明 `visualHeightRatio` 时的回退值）。
 * 站立身高一致性约定：初始穿搭 idle 内容高 176/200 = 0.88×visualSize；
 * 各行动流素材在单格内的内容高占比不同，必须用逐动作 `visualHeightRatio` 精确补偿，
 * 使任何行动流的站立帧可见身高都与 idle 一致（切回待机不跳尺寸）。
 * 例：336×756 素材内容高约 607px（0.803），0.88/0.803 ≈ 1.096。
 */
export const XIAO_XI_ACTION_VISUAL_HEIGHT_RATIO = 1.09
/** idle 基准可见身高占比（穿搭 200×200 格内容高 176px / 基线 189）。 */
export const XIAO_XI_ACTION_IDLE_CONTENT_RATIO = 0.88
/** idle→wave 过渡缓冲默认时长（ms）：在 90–120ms 安全区间内取中值，避免站姿硬切抬手高点。 */
export const XIAO_XI_WAVE_TRANSITION_MS = 110
export const XIAO_XI_ACTION_TRANSITION_MIN_MS = 90
export const XIAO_XI_ACTION_TRANSITION_MAX_MS = 120
/** idle 脚底最低不透明像素行超出基线 1 源 px（200 格）；换算到 448 格招素材约 1.8 源 px 的向下补偿。 */
export const XIAO_XI_IDLE_FOOT_BASELINE_OVERFLOW_SRC_PX = 1
export const XIAO_XI_WAVE_FOOT_BASELINE_ALIGN_SRC_PX = 1.8

/**
 * 按站立内容高精确换算行动流绘制高度比例：0.88 × frameHeight ÷ contentHeight。
 * 例：336×756 素材内容高 572px → 0.88 × 756 ÷ 572 ≈ 1.1631（落在 1.158–1.165 期望区间）。
 */
export function resolveXiaoXiActionVisualHeightRatio(contentHeight: number, frameHeight: number): number {
  if (!(Number.isFinite(contentHeight) && contentHeight > 0) || !(Number.isFinite(frameHeight) && frameHeight > 0)) {
    return XIAO_XI_ACTION_VISUAL_HEIGHT_RATIO
  }
  return (XIAO_XI_ACTION_IDLE_CONTENT_RATIO * frameHeight) / contentHeight
}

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

function outfitPaths(prefix: string, suffix: string): Record<XiaoXiOutfitPackId, string> {
  const path = (id: XiaoXiOutfitPackId) => '/characters/xiaoxi/actions/' + prefix + '_' + id + suffix + '.png'
  return { sport: path('sport'), training: path('training'), review: path('review'), rest: path('rest') }
}

export const XIAO_XI_WAVE_TRANSITION = {
  outfitSprites: outfitPaths('wave_transition', '_2f'),
  cols: 2, rows: 1, frameCount: 2, cellWidth: 192, cellHeight: 448,
  frameWidth: 192, frameHeight: 448, baselineY: 447, standingContentHeight: 317,
  visualHeightRatio: 1.2437, anchor: { x: 0.5, y: 1 },
  footCenters: { sport: [94, 93.5], training: [94, 94], review: [92.5, 93], rest: [94, 94.5] },
} as const

// 稳定 atlas id 仍指向原版；仅对白名单中实际交付的同网格资源优先解码 v2。
export function preferredXiaoXiSheet(path: string): string {
  const file = path.slice(path.lastIndexOf('/') + 1)
  const upgraded = /^(?:remind_(?:sport|training|review|rest)|focus_(?:sport|training|review)|cheer_training|run_[lr]_(?:sport|training)|start_stop_(?:sport|training))_8f\.png$/
  const emotion = /^(?:neutral_wave|happy|angry_pout|sad)_training_4f\.png$/
  const between = /^(?:walk_[lr]|turn)_(?:sport|training)_inbetween_4f\.png$/
  if (!upgraded.test(file) && !emotion.test(file) && !between.test(file)) return path
  return path.replace(/_(?=(?:inbetween_)?[48]f\.png$)/, '_v2_')
}

// 新返图与旧图共用动作 ID。逐层校验，保留 v2 和原图以便解码失败时回退。
const returnedSheets: Record<string, string> = {
  'run_l_sport_8f.png': 'run_l_sport_fixed_8f.png',
  'run_r_sport_8f.png': 'run_r_sport_fixed_8f.png',
  'run_r_review_8f.png': 'run_r_review_fixed_8f.png',
  'run_l_rest_8f.png': 'run_l_rest_fixed_8f.png',
  'run_r_rest_8f.png': 'run_r_rest_fixed_8f.png',
  'remind_rest_8f.png': 'remind_rest_v3_8f.png',
  'wave_sport_8f.png': 'wave_sport_8f_unified.png',
  'wave_transition_sport_2f.png': 'wave_transition_sport_2f_unified.png',
  'wave_transition_training_2f.png': 'wave_transition_training_2f_unified.png',
}

export function xiaoXiSheetCandidates(path: string): string[] {
  const offset = path.lastIndexOf('/') + 1
  const returned = returnedSheets[path.slice(offset)]
  const candidates = returned ? [path.slice(0, offset) + returned] : []
  return [...new Set([...candidates, preferredXiaoXiSheet(path), path])]
}

// v2 各格鞋底位置，原版继续使用原有校准表。
export const XIAO_XI_REMIND_V2_FEET = {
  footCenters: {
    sport: [167,167,167,167,167,165,166.5,168],
    training: [167.5,166.5,167.5,166.5,167.5,168.5,167.5,166.5],
    review: [167,167,167,167,167,170,167,167],
    rest: [167.5,167.5,167.5,167.5,167.5,167.5,167.5,167.5],
  },
  raisedFeet: { sport: [3,4,6,7], training: [4,5,6,7], review: [4,5,6,7], rest: [0,2,4,5,6,7] },
} satisfies Record<'footCenters' | 'raisedFeet', Record<XiaoXiOutfitPackId, number[]>>

// 起手已抬掌，先衔接屈肘至挥手，再把垂手姿势移至收势段。缺图时保持原序。
export const XIAO_XI_WAVE_WITH_EDGES = [3, 4, 5, 6, 2, 1, 0, 7] as const

const remindSprites = outfitPaths('remind', '_8f')
export const XIAO_XI_REMIND = {
  id: 'remind', label: '提醒', sprite: remindSprites.sport, outfitSprites: remindSprites,
  layout: 'grid', cols: 4, rows: 2, frameCount: 8, cellWidth: 336, cellHeight: 378,
  frameWidth: 336, frameHeight: 378, baselineY: 369, standingContentHeight: 340,
  contentHeight: 340, bottomPaddingPx: 8,
  visualHeightRatio: XIAO_XI_ACTION_IDLE_CONTENT_RATIO * 378 / 340,
  anchor: { x: 0.5, y: 1 }, fps: 8, loop: false, nextState: 'idle', tags: ['reminder'],
  frameDurationsMs: [110, 110, 110, 220, 115, 115, 110, 110],
  // 原图各格底部 25 行脚部中心与最低有效像素，按原图刚性平移。
  footCenters: {
    sport: [165,165,171.5,161.5,163.5,167.5,168,163],
    training: [167.5,168,167.5,168,167,167,168,167.5],
    review: [168,168,168,167,167.5,168.5,167.5,168],
    rest: [167.5,168,167,167,167.5,167,169,168.5],
  },
  raisedFeet: { sport: [], training: [0], review: [4,5], rest: [1,4,5] } as Record<XiaoXiOutfitPackId, number[]>,
} as const

export function waveTransitionFrame(elapsed: number): 0 | 1 | null {
  const end = XIAO_XI_WAVE_TRANSITION_MS + (resolveXiaoXiActionDurationMs(XIAO_XI_ACTION_LIBRARY.wave) ?? 0)
  if (elapsed >= 0 && elapsed < XIAO_XI_WAVE_TRANSITION_MS) return 0
  return elapsed >= end && elapsed < end + XIAO_XI_WAVE_TRANSITION_MS ? 1 : null
}

// ============================================================================
// 阶段 1–5 图集元数据（统一资源事实源：47 张透明 RGBA PNG / 264 帧）
// ----------------------------------------------------------------------------
// 目录：public/characters/xiaoxi/actions/（不覆盖标准 wave_* / sleep 图集）
// 锚点：底边居中 { x: 0.5, y: 1.0 }，按单格 baselineY 对齐脚底，禁止按单帧包围盒缩放。
// 统一参考站姿缩放比（displayScale）：同一格型家族使用同一参考站姿高度，换动作不跳尺寸。
// - 336×756 新图集（阶段 2 情绪 / 阶段 4a 步态与转身）：参考站姿高度 600 → 0.88×756/600 = 1.1088；
// - 336×378 新图集（阶段 3 长动作 / 阶段 4b 起步停步 / 阶段 5 跑姿）：参考站姿高度 340 → 0.88×378/340 ≈ 0.97835；
// - 阶段 1 remind（336×378，参考 340）与 wave_transition（192×448，参考 317）沿用已验收配置比例。
// ============================================================================

export type XiaoXiStageAtlasStage = 1 | 2 | 3 | 4 | 5
export type XiaoXiStageAtlasKind =
  | 'remind'
  | 'wave_transition'
  | 'emotion'
  | 'long_action'
  | 'walk_inbetween'
  | 'turn_inbetween'
  | 'start_stop'
  | 'run'

export interface XiaoXiStageAtlasClip {
  readonly frameIndices: readonly number[]
  readonly fps: number
  readonly loop: boolean
}

export interface XiaoXiStageAtlasConfig {
  readonly id: string
  readonly fileName: string
  readonly stage: XiaoXiStageAtlasStage
  readonly kind: XiaoXiStageAtlasKind
  readonly outfit: XiaoXiOutfitPackId
  /** 相对 public/ 根的 sprite 路径（`./characters/xiaoxi/actions/<file>`）。 */
  readonly url: string
  readonly columns: number
  readonly rows: number
  readonly cellWidth: number
  readonly cellHeight: number
  readonly baselineY: number
  readonly fps: number
  readonly loop: boolean
  readonly frameIndices: readonly number[]
  /** 统一定义的单格基准缩放比：单格屏幕高度 = visualSize × displayScale。 */
  readonly displayScale: number
  /** 统一参考站姿内容高（源 px）；同格型家族共用同一参考高度，不按单帧包围盒调整。 */
  readonly standingContentHeight: number
  /** 与 displayScale 同值，兼容行动流配置字段口径。 */
  readonly visualHeightRatio: number
  readonly anchor: XiaoXiActionAnchor
  /** 参考帧底部透明留白（源 px）。 */
  readonly bottomPaddingPx: number
  readonly frameLabels?: readonly string[]
  /** 子片段（wave_transition 起手/收尾、start_stop 四个 2 帧片段、turn 双向顺序）。 */
  readonly clips?: Readonly<Record<string, XiaoXiStageAtlasClip>>
  /** 仅跑姿标记腾空帧（0-indexed 3/7）；渲染仍统一按 baselineY 对齐，不单独拉回落地线。 */
  readonly airborneFrameIndices?: readonly number[]
  readonly frameDurationsMs?: readonly number[]
}

export const XIAO_XI_STAGE_336X756_STANDING_CONTENT_HEIGHT = 600
export const XIAO_XI_STAGE_336X378_STANDING_CONTENT_HEIGHT = 340
export const XIAO_XI_STAGE_336X756_DISPLAY_SCALE = (XIAO_XI_ACTION_IDLE_CONTENT_RATIO * 756) / XIAO_XI_STAGE_336X756_STANDING_CONTENT_HEIGHT
export const XIAO_XI_STAGE_336X378_DISPLAY_SCALE = (XIAO_XI_ACTION_IDLE_CONTENT_RATIO * 378) / XIAO_XI_STAGE_336X378_STANDING_CONTENT_HEIGHT
export const XIAO_XI_STAGE_WAVE_TRANSITION_FPS = 1000 / XIAO_XI_WAVE_TRANSITION_MS
export const XIAO_XI_STAGE_TURN_FPS = 1000 / 180
export const XIAO_XI_STAGE_START_STOP_FPS = 10
export const XIAO_XI_STAGE_RUN_FPS = 12
export const XIAO_XI_STAGE_DIRECTIONS = ['l', 'r'] as const
export type XiaoXiStageDirection = (typeof XIAO_XI_STAGE_DIRECTIONS)[number]
export type XiaoXiStartStopClipId = 'start_l' | 'stop_l' | 'start_r' | 'stop_r'
export const XIAO_XI_START_STOP_CLIP_IDS: readonly XiaoXiStartStopClipId[] = ['start_l', 'stop_l', 'start_r', 'stop_r']
export const XIAO_XI_RUN_FRAME_LABELS = [
  'left_contact',
  'left_cushion',
  'left_push',
  'left_flight',
  'right_contact',
  'right_cushion',
  'right_push',
  'right_flight',
] as const
export const XIAO_XI_START_STOP_FRAME_LABELS = [
  'start_l_01',
  'start_l_02',
  'stop_l_01',
  'stop_l_02',
  'start_r_01',
  'start_r_02',
  'stop_r_01',
  'stop_r_02',
] as const

const STAGE_OUTFIT_IDS = ['sport', 'training', 'review', 'rest'] as const
const STAGE_ACTION_BASE = './characters/xiaoxi/actions/'
const STAGE_ATLAS_FILES = [
  // 阶段 1 · P0 提醒与招手起收（8 张 / 40 帧）
  ...STAGE_OUTFIT_IDS.map((outfit) => ({ file: `remind_${outfit}_8f.png`, stage: 1 as const, kind: 'remind' as const, outfit })),
  ...STAGE_OUTFIT_IDS.map((outfit) => ({ file: `wave_transition_${outfit}_2f.png`, stage: 1 as const, kind: 'wave_transition' as const, outfit })),
  // 阶段 2 · 4 帧情绪动作（10 张 / 40 帧）
  ...(['training', 'review'] as const).flatMap((outfit) => [
    { file: `neutral_wave_${outfit}_4f.png`, stage: 2 as const, kind: 'emotion' as const, outfit },
    { file: `happy_${outfit}_4f.png`, stage: 2 as const, kind: 'emotion' as const, outfit },
  ]),
  ...(['training', 'review', 'rest'] as const).flatMap((outfit) => [
    { file: `angry_pout_${outfit}_4f.png`, stage: 2 as const, kind: 'emotion' as const, outfit },
    { file: `sad_${outfit}_4f.png`, stage: 2 as const, kind: 'emotion' as const, outfit },
  ]),
  // 阶段 3 · 8 帧长动作（5 张 / 40 帧）
  { file: 'focus_sport_8f.png', stage: 3 as const, kind: 'long_action' as const, outfit: 'sport' as const },
  { file: 'cheer_training_8f.png', stage: 3 as const, kind: 'long_action' as const, outfit: 'training' as const },
  { file: 'focus_training_8f.png', stage: 3 as const, kind: 'long_action' as const, outfit: 'training' as const },
  { file: 'cheer_review_8f.png', stage: 3 as const, kind: 'long_action' as const, outfit: 'review' as const },
  { file: 'focus_review_8f.png', stage: 3 as const, kind: 'long_action' as const, outfit: 'review' as const },
  // 阶段 4a · 左右步态与转身补间（12 张 / 48 帧）
  ...STAGE_OUTFIT_IDS.flatMap((outfit) => [
    { file: `walk_l_${outfit}_inbetween_4f.png`, stage: 4 as const, kind: 'walk_inbetween' as const, outfit },
    { file: `walk_r_${outfit}_inbetween_4f.png`, stage: 4 as const, kind: 'walk_inbetween' as const, outfit },
    { file: `turn_${outfit}_inbetween_4f.png`, stage: 4 as const, kind: 'turn_inbetween' as const, outfit },
  ]),
  // 阶段 4b · 起步与停步过渡（4 张 / 32 帧）
  ...STAGE_OUTFIT_IDS.map((outfit) => ({ file: `start_stop_${outfit}_8f.png`, stage: 4 as const, kind: 'start_stop' as const, outfit })),
  // 阶段 5 · 左右独立腾空跑姿（8 张 / 64 帧）
  ...STAGE_OUTFIT_IDS.flatMap((outfit) => [
    { file: `run_l_${outfit}_8f.png`, stage: 5 as const, kind: 'run' as const, outfit },
    { file: `run_r_${outfit}_8f.png`, stage: 5 as const, kind: 'run' as const, outfit },
  ]),
] as const

function buildXiaoXiStageAtlas(
  def: (typeof STAGE_ATLAS_FILES)[number],
): XiaoXiStageAtlasConfig {
  const id = def.file.replace(/\.png$/, '')
  const url = STAGE_ACTION_BASE + def.file
  const base = { id, fileName: def.file, stage: def.stage, kind: def.kind, outfit: def.outfit, url, anchor: { x: 0.5, y: 1 } as const }
  const fullFrames = (n: number) => Array.from({ length: n }, (_, i) => i)
  if (def.kind === 'remind') {
    const standingContentHeight = 340
    return {
      ...base, columns: 4, rows: 2, cellWidth: 336, cellHeight: 378, baselineY: 369,
      fps: XIAO_XI_REMIND.fps, loop: false, frameIndices: fullFrames(8),
      displayScale: resolveXiaoXiActionVisualHeightRatio(standingContentHeight, 378), standingContentHeight,
      visualHeightRatio: resolveXiaoXiActionVisualHeightRatio(standingContentHeight, 378),
      bottomPaddingPx: 8, frameLabels: fullFrames(8).map((i) => `F${i}`),
      frameDurationsMs: XIAO_XI_REMIND.frameDurationsMs,
    }
  }
  if (def.kind === 'wave_transition') {
    const standingContentHeight = 317
    const scale = resolveXiaoXiActionVisualHeightRatio(standingContentHeight, 448)
    const single = (index: number): XiaoXiStageAtlasClip => ({ frameIndices: [index], fps: XIAO_XI_STAGE_WAVE_TRANSITION_FPS, loop: false })
    return {
      ...base, columns: 2, rows: 1, cellWidth: 192, cellHeight: 448, baselineY: 447,
      fps: XIAO_XI_STAGE_WAVE_TRANSITION_FPS, loop: false, frameIndices: [0, 1],
      displayScale: scale, standingContentHeight, visualHeightRatio: scale, bottomPaddingPx: 0,
      frameLabels: ['windup_F0', 'follow_through_F1'],
      clips: { windup: single(0), followThrough: single(1) },
    }
  }
  if (def.stage === 2) {
    const standingContentHeight = XIAO_XI_STAGE_336X756_STANDING_CONTENT_HEIGHT
    return {
      ...base, columns: 4, rows: 1, cellWidth: 336, cellHeight: 756, baselineY: 714,
      fps: 4, loop: false, frameIndices: fullFrames(4),
      displayScale: XIAO_XI_STAGE_336X756_DISPLAY_SCALE, standingContentHeight,
      visualHeightRatio: XIAO_XI_STAGE_336X756_DISPLAY_SCALE, bottomPaddingPx: 756 - 1 - 714,
      frameLabels: fullFrames(4).map((i) => `F${i}`),
    }
  }
  if (def.stage === 3) {
    const standingContentHeight = XIAO_XI_STAGE_336X378_STANDING_CONTENT_HEIGHT
    const isCheer = def.file.startsWith('cheer_')
    return {
      ...base, columns: 4, rows: 2, cellWidth: 336, cellHeight: 378, baselineY: 369,
      fps: isCheer ? 1000 / 180 : 8, loop: false, frameIndices: fullFrames(8),
      displayScale: XIAO_XI_STAGE_336X378_DISPLAY_SCALE, standingContentHeight,
      visualHeightRatio: XIAO_XI_STAGE_336X378_DISPLAY_SCALE, bottomPaddingPx: 378 - 1 - 369,
      frameLabels: fullFrames(8).map((i) => `F${i}`),
    }
  }
  if (def.kind === 'walk_inbetween' || def.kind === 'turn_inbetween') {
    const standingContentHeight = XIAO_XI_STAGE_336X756_STANDING_CONTENT_HEIGHT
    const isTurn = def.kind === 'turn_inbetween'
    const fps = isTurn ? XIAO_XI_STAGE_TURN_FPS : 8
    return {
      ...base, columns: 4, rows: 1, cellWidth: 336, cellHeight: 756, baselineY: 714,
      fps, loop: !isTurn, frameIndices: fullFrames(4),
      displayScale: XIAO_XI_STAGE_336X756_DISPLAY_SCALE, standingContentHeight,
      visualHeightRatio: XIAO_XI_STAGE_336X756_DISPLAY_SCALE, bottomPaddingPx: 756 - 1 - 714,
      frameLabels: fullFrames(4).map((i) => `inbetween_${i + 1}`),
      clips: isTurn ? {
        turn_r2l: { frameIndices: [0, 1, 2, 3], fps, loop: false },
        turn_l2r: { frameIndices: [3, 2, 1, 0], fps, loop: false },
      } : undefined,
    }
  }
  if (def.kind === 'start_stop') {
    const standingContentHeight = XIAO_XI_STAGE_336X378_STANDING_CONTENT_HEIGHT
    const clip = (frameIndices: number[]): XiaoXiStageAtlasClip => ({ frameIndices, fps: XIAO_XI_STAGE_START_STOP_FPS, loop: false })
    return {
      ...base, columns: 4, rows: 2, cellWidth: 336, cellHeight: 378, baselineY: 369,
      fps: XIAO_XI_STAGE_START_STOP_FPS, loop: false, frameIndices: fullFrames(8),
      displayScale: XIAO_XI_STAGE_336X378_DISPLAY_SCALE, standingContentHeight,
      visualHeightRatio: XIAO_XI_STAGE_336X378_DISPLAY_SCALE, bottomPaddingPx: 378 - 1 - 369,
      frameLabels: XIAO_XI_START_STOP_FRAME_LABELS,
      clips: {
        start_l: clip([0, 1]),
        stop_l: clip([2, 3]),
        start_r: clip([4, 5]),
        stop_r: clip([6, 7]),
      },
    }
  }
  // 阶段 5 · 跑姿：8 帧固定帧序（上排左脚触地/缓冲/蹬地/腾空，下排右脚触地/缓冲/蹬地/腾空）。
  const standingContentHeight = XIAO_XI_STAGE_336X378_STANDING_CONTENT_HEIGHT
  return {
    ...base, columns: 4, rows: 2, cellWidth: 336, cellHeight: 378, baselineY: 369,
    fps: XIAO_XI_STAGE_RUN_FPS, loop: true, frameIndices: fullFrames(8),
    displayScale: XIAO_XI_STAGE_336X378_DISPLAY_SCALE, standingContentHeight,
    visualHeightRatio: XIAO_XI_STAGE_336X378_DISPLAY_SCALE, bottomPaddingPx: 378 - 1 - 369,
    frameLabels: XIAO_XI_RUN_FRAME_LABELS,
    airborneFrameIndices: [3, 7],
  }
}

const stageAtlasRecord: Record<string, XiaoXiStageAtlasConfig> = {}
for (const def of STAGE_ATLAS_FILES) {
  const atlas = buildXiaoXiStageAtlas(def)
  stageAtlasRecord[atlas.id] = atlas
}
/** 阶段 1–5 全部 47 张图集元数据（key = 去扩展名的文件名，语义稳定）。 */
export const XIAO_XI_STAGE_ATLASES: Readonly<Record<string, XiaoXiStageAtlasConfig>> = Object.freeze(stageAtlasRecord)
export const XIAO_XI_STAGE_ATLAS_LIST: readonly XiaoXiStageAtlasConfig[] = Object.freeze(Object.values(XIAO_XI_STAGE_ATLASES))
export const XIAO_XI_STAGE_ATLAS_COUNT = XIAO_XI_STAGE_ATLAS_LIST.length
export const XIAO_XI_STAGE_ATLAS_TOTAL_FRAMES = XIAO_XI_STAGE_ATLAS_LIST.reduce((sum, atlas) => sum + atlas.columns * atlas.rows, 0)

export function getXiaoXiStageAtlas(id: string): XiaoXiStageAtlasConfig | null {
  return Object.prototype.hasOwnProperty.call(XIAO_XI_STAGE_ATLASES, id) ? XIAO_XI_STAGE_ATLASES[id]! : null
}

export function resolveXiaoXiStageAtlasClip(
  atlas: XiaoXiStageAtlasConfig,
  clipId?: string | null,
): XiaoXiStageAtlasClip {
  if (!clipId) return { frameIndices: atlas.frameIndices, fps: atlas.fps, loop: atlas.loop }
  const clip = atlas.clips?.[clipId]
  if (!clip) return { frameIndices: [], fps: atlas.fps, loop: false }
  return clip
}

export function resolveXiaoXiStageAtlasClipFrameIndices(
  atlas: XiaoXiStageAtlasConfig,
  clipId?: string | null,
): readonly number[] {
  return resolveXiaoXiStageAtlasClip(atlas, clipId).frameIndices
}

/** 子片段步进 → 源图帧号（行优先）；越界返回 null。 */
export function resolveXiaoXiStageAtlasFrameSourceIndex(
  atlas: XiaoXiStageAtlasConfig,
  step: number,
  clipId?: string | null,
): number | null {
  const indices = resolveXiaoXiStageAtlasClipFrameIndices(atlas, clipId)
  if (!Number.isFinite(step)) return null
  const idx = Math.trunc(step)
  if (idx < 0 || idx >= indices.length) return null
  return indices[idx] ?? null
}

/** 源图帧号 → 单格切片（严格行优先，不跨格采样）。 */
export function resolveXiaoXiStageAtlasFrameRect(
  atlas: XiaoXiStageAtlasConfig,
  sourceFrameIndex: number,
): { sx: number; sy: number; sw: number; sh: number; sourceFrameIndex: number } {
  const total = atlas.columns * atlas.rows
  const idx = Number.isFinite(sourceFrameIndex) ? Math.max(0, Math.min(total - 1, Math.trunc(sourceFrameIndex))) : 0
  return {
    sx: (idx % atlas.columns) * atlas.cellWidth,
    sy: Math.floor(idx / atlas.columns) * atlas.cellHeight,
    sw: atlas.cellWidth,
    sh: atlas.cellHeight,
    sourceFrameIndex: idx,
  }
}

/** 统一按单格 baselineY 对齐；跑姿腾空帧（3/7）也使用同一 369，保留素材预先抬高的 3px。 */
export function resolveXiaoXiStageAtlasFrameBaselineY(
  atlas: XiaoXiStageAtlasConfig,
  _sourceFrameIndex?: number,
): number {
  return atlas.baselineY
}

/** 循环/单次片段按经过时间取源图帧号；单次片段播完停在末帧（由调用方判断 done）。 */
export function resolveXiaoXiStageAtlasClipPlayback(
  atlas: XiaoXiStageAtlasConfig,
  clipId: string | null | undefined,
  elapsedMs: number,
): { step: number; sourceFrameIndex: number; frameCount: number; done: boolean; fps: number; loop: boolean } {
  const clip = resolveXiaoXiStageAtlasClip(atlas, clipId)
  const frameCount = clip.frameIndices.length
  if (frameCount <= 0) return { step: 0, sourceFrameIndex: 0, frameCount: 0, done: true, fps: clip.fps, loop: false }
  const fps = Number.isFinite(clip.fps) && clip.fps > 0 ? clip.fps : atlas.fps
  const elapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0
  const raw = Math.floor((elapsed / 1000) * fps + 1e-9)
  const step = clip.loop ? ((raw % frameCount) + frameCount) % frameCount : Math.max(0, Math.min(frameCount - 1, raw))
  const sourceFrameIndex = clip.frameIndices[step]!
  return { step, sourceFrameIndex, frameCount, done: !clip.loop && raw >= frameCount, fps, loop: clip.loop }
}

/** 当前朝向（direction：<0 左 / >0 右）对应的左右步态或跑姿图集。 */
export function resolveXiaoXiStageGaitAtlas(
  kind: 'walk_inbetween' | 'run',
  outfit: XiaoXiOutfitPackId,
  direction: number,
): XiaoXiStageAtlasConfig | null {
  const side: XiaoXiStageDirection = direction < 0 ? 'l' : 'r'
  const id = kind === 'run'
    ? `run_${side}_${outfit}_8f`
    : `walk_${side}_${outfit}_inbetween_4f`
  return getXiaoXiStageAtlas(id)
}

export function resolveXiaoXiStageTurnAtlas(outfit: XiaoXiOutfitPackId): XiaoXiStageAtlasConfig | null {
  return getXiaoXiStageAtlas(`turn_${outfit}_inbetween_4f`)
}

export function resolveXiaoXiStageStartStopAtlas(outfit: XiaoXiOutfitPackId): XiaoXiStageAtlasConfig | null {
  return getXiaoXiStageAtlas(`start_stop_${outfit}_8f`)
}

export function resolveXiaoXiStartStopClipId(
  transition: 'start' | 'stop',
  direction: number | 'l' | 'r',
): XiaoXiStartStopClipId {
  const side: XiaoXiStageDirection = direction === 'l' || direction === 'r' ? direction : direction < 0 ? 'l' : 'r'
  return `${transition}_${side}` as XiaoXiStartStopClipId
}

/** 当前转身类型对应 turn 图集子片段：rightToLeft 正序 0→3，leftToRight 反序 3→0。 */
export function resolveXiaoXiTurnClipId(turnKind: string | null | undefined): 'turn_r2l' | 'turn_l2r' {
  return turnKind === 'leftToRight' ? 'turn_l2r' : 'turn_r2l'
}

export function resolveXiaoXiTurnAtlasStep(
  atlas: XiaoXiStageAtlasConfig,
  turnKind: string | null | undefined,
  progress: number,
): { step: number; sourceFrameIndex: number } {
  const clip = resolveXiaoXiStageAtlasClip(atlas, resolveXiaoXiTurnClipId(turnKind))
  const frameCount = clip.frameIndices.length
  if (frameCount <= 0) return { step: 0, sourceFrameIndex: 0 }
  const clamped = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
  const step = Math.max(0, Math.min(frameCount - 1, Math.floor(clamped * frameCount)))
  return { step, sourceFrameIndex: clip.frameIndices[step]! }
}

/** 阶段 2/3 图集 → 行动流穿搭变体覆盖（几何/基线/参考站姿缩放比全部来自统一图集元数据）。 */
export function stageAtlasActionVariant(atlasId: string): XiaoXiActionOutfitVariant {
  const atlas = getXiaoXiStageAtlas(atlasId)
  if (!atlas) throw new Error(`Unknown XiaoXi stage atlas: ${atlasId}`)
  return {
    sprite: atlas.url,
    atlasId: atlas.id,
    layout: 'grid',
    cols: atlas.columns,
    rows: atlas.rows,
    frameWidth: atlas.cellWidth,
    frameHeight: atlas.cellHeight,
    frameCount: atlas.columns * atlas.rows,
    fps: atlas.fps,
    loop: atlas.loop,
    baselineY: atlas.baselineY,
    visualHeightRatio: atlas.displayScale,
    contentHeight: atlas.standingContentHeight,
    bottomPaddingPx: atlas.bottomPaddingPx,
    footCenterOffsetX: 0,
    headCenterOffsetX: 0,
  }
}

export const XIAO_XI_ACTION_LIBRARY = {
  neutral_wave: {
    id: 'neutral_wave',
    label: '轻柔招呼',
    sprite: './characters/xiaoxi/actions/neutral_wave_4f.png',
    // 阶段 2：training/review 使用 336×756、baselineY=714 的 4 帧新图集（sport 沿用既有专图，rest 沿用旧资源）。
    outfitVariants: {
      training: stageAtlasActionVariant('neutral_wave_training_4f'),
      review: stageAtlasActionVariant('neutral_wave_review_4f'),
    },
    // 站立帧（f0/f3）内容高 607/756：0.88 ÷ 0.8029 ≈ 1.096，与 idle 身高一致
    visualHeightRatio: 1.096,
    // alpha>20 实测（f0）：内容高 607、底边贴格底、脚底中心 -10px、头中心 -3.5px
    contentHeight: 607,
    bottomPaddingPx: 0,
    footCenterOffsetX: -10,
    headCenterOffsetX: -3.5,
    layout: 'horizontal',
    frameWidth: 336,
    frameHeight: 756,
    frameCount: 4,
    fps: 4,
    loop: false,
    anchor: { x: 0.5, y: 1.0 },
    nextState: 'idle',
    tags: ['idle', 'wave', 'joy'],
  },
  happy: {
    id: 'happy',
    label: '开心喜乐',
    sprite: './characters/xiaoxi/actions/happy_4f.png',
    // 阶段 2：training/review 使用新 4 帧图集（baselineY=714）；sport 沿用既有专图，rest 沿用旧资源。
    outfitVariants: {
      training: stageAtlasActionVariant('happy_training_4f'),
      review: stageAtlasActionVariant('happy_review_4f'),
    },
    // 站立帧（f0/f3）内容高 571/756：0.88 ÷ 0.7553 ≈ 1.165（f2 跳跃帧更高属正常动作幅度）
    visualHeightRatio: 1.165,
    // alpha>20 实测（f0）：内容高 571、底边贴格底、脚底中心 -11.5px、头中心 -5.5px
    contentHeight: 571,
    bottomPaddingPx: 0,
    footCenterOffsetX: -11.5,
    headCenterOffsetX: -5.5,
    layout: 'horizontal',
    frameWidth: 336,
    frameHeight: 756,
    frameCount: 4,
    fps: 4,
    loop: false,
    anchor: { x: 0.5, y: 1.0 },
    nextState: 'idle',
    tags: ['emotion', 'happy', 'joy', 'cheer', '喜', '乐'],
  },
  angry_pout: {
    id: 'angry_pout',
    label: '认真提醒（可爱生气）',
    sprite: './characters/xiaoxi/actions/angry_pout_4f.png',
    // 阶段 2：training/review/rest 使用新 4 帧图集（baselineY=714）；sport 沿用既有专图。
    outfitVariants: {
      training: stageAtlasActionVariant('angry_pout_training_4f'),
      review: stageAtlasActionVariant('angry_pout_review_4f'),
      rest: stageAtlasActionVariant('angry_pout_rest_4f'),
    },
    // 站立帧（f0/f1/f3）内容高 637/756：0.88 ÷ 0.8426 ≈ 1.044
    visualHeightRatio: 1.044,
    // alpha>20 实测（站立帧 f1）：内容高 637、底边贴格底、脚底中心 -9.5px、头中心 -3px
    contentHeight: 637,
    bottomPaddingPx: 0,
    footCenterOffsetX: -9.5,
    headCenterOffsetX: -3,
    layout: 'horizontal',
    frameWidth: 336,
    frameHeight: 756,
    frameCount: 4,
    fps: 4,
    loop: false,
    anchor: { x: 0.5, y: 1.0 },
    nextState: 'idle',
    tags: ['emotion', 'angry', 'remind', 'pout', '怒'],
  },
  sad: {
    id: 'sad',
    label: '低落难过',
    sprite: './characters/xiaoxi/actions/sad_4f.png',
    // 阶段 2：training/review/rest 使用新 4 帧图集（baselineY=714）；sport 沿用既有专图。
    outfitVariants: {
      training: stageAtlasActionVariant('sad_training_4f'),
      review: stageAtlasActionVariant('sad_review_4f'),
      rest: stageAtlasActionVariant('sad_rest_4f'),
    },
    // 站立帧（f0/f3）内容高 655/756：0.88 ÷ 0.8664 ≈ 1.016
    visualHeightRatio: 1.016,
    // alpha>20 实测（f0）：内容高 655、底边贴格底、脚底中心 -10px、头中心 -1px
    contentHeight: 655,
    bottomPaddingPx: 0,
    footCenterOffsetX: -10,
    headCenterOffsetX: -1,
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
  wave: {
    id: 'wave',
    waveTransition: XIAO_XI_WAVE_TRANSITION,
    transitionOutMs: XIAO_XI_WAVE_TRANSITION_MS,
    label: '招手',
    sprite: './characters/xiaoxi/actions/wave_8f.png',
    outfitSprites: {
      sport: './characters/xiaoxi/actions/wave_sport_8f.png',
      training: './characters/xiaoxi/actions/wave_training_8f.png',
      review: './characters/xiaoxi/actions/wave_review_8f.png',
      rest: './characters/xiaoxi/actions/wave_rest_8f.png',
    },
    layout: 'horizontal',
    // 站立帧内容高 317/448：0.88 × 448 ÷ 317 ≈ 1.2437（底图统一版招手，四套身高 316–319 严格对齐）
    visualHeightRatio: 1.2437,
    // 站立参考帧实测（f0 sport，THR=64 alpha 包围盒）：内容高 317、脚底中心 -0.3px、头中心 +1.9px
    contentHeight: 317,
    bottomPaddingPx: 0,
    footCenterOffsetX: -0.3,
    headCenterOffsetX: 1.9,
    // 四套穿搭逐帧实测校准（底图统一修复版招手，腿部朝向已统一，脚底中心 8 帧摆幅 ≤0.7px）：
    // anchorOffsetX 以各自 idle_1 脚底中心为基准锁定（脚底是站立锚点，招手时头/身体自然摆动保留）；
    // anchorOffsetY 统一补 1.8 源 px，脚底像素与 idle 严格重合。f4/f5 头中心右偏（+8/+4.3）为招手自然姿态，不做过度补偿。
    frameCalibration: [
      { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: -0.3, headCenterOffsetX: 1.9, anchorOffsetX: -1.4, anchorOffsetY: 1.8 },
      { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: 0, headCenterOffsetX: 2.2, anchorOffsetX: -1.7, anchorOffsetY: 1.8 },
      { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: -0.3, headCenterOffsetX: 1.5, anchorOffsetX: -1.4, anchorOffsetY: 1.8 },
      { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: -0.3, headCenterOffsetX: 1.2, anchorOffsetX: -1.4, anchorOffsetY: 1.8 },
      { contentHeight: 318, bottomPaddingPx: 0, footCenterOffsetX: -0.3, headCenterOffsetX: 8.1, anchorOffsetX: -1.4, anchorOffsetY: 1.8 },
      { contentHeight: 316, bottomPaddingPx: 0, footCenterOffsetX: 0.4, headCenterOffsetX: 4.4, anchorOffsetX: -2, anchorOffsetY: 1.8 },
      { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: 0.3, headCenterOffsetX: 2.5, anchorOffsetX: -2, anchorOffsetY: 1.8 },
      { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: 0.5, headCenterOffsetX: 2.8, anchorOffsetX: -2.2, anchorOffsetY: 1.8 },
    ],
    outfitFrameCalibration: {
      sport: [
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: -0.3, headCenterOffsetX: 1.9, anchorOffsetX: -1.4, anchorOffsetY: 1.8 },
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: 0, headCenterOffsetX: 2.2, anchorOffsetX: -1.7, anchorOffsetY: 1.8 },
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: -0.3, headCenterOffsetX: 1.5, anchorOffsetX: -1.4, anchorOffsetY: 1.8 },
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: -0.3, headCenterOffsetX: 1.2, anchorOffsetX: -1.4, anchorOffsetY: 1.8 },
        { contentHeight: 318, bottomPaddingPx: 0, footCenterOffsetX: -0.3, headCenterOffsetX: 8.1, anchorOffsetX: -1.4, anchorOffsetY: 1.8 },
        { contentHeight: 316, bottomPaddingPx: 0, footCenterOffsetX: 0.4, headCenterOffsetX: 4.4, anchorOffsetX: -2, anchorOffsetY: 1.8 },
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: 0.3, headCenterOffsetX: 2.5, anchorOffsetX: -2, anchorOffsetY: 1.8 },
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: 0.5, headCenterOffsetX: 2.8, anchorOffsetX: -2.2, anchorOffsetY: 1.8 },
      ],
      training: [
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: -0.3, headCenterOffsetX: 1.9, anchorOffsetX: 0.5, anchorOffsetY: 1.8 },
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: -0.1, headCenterOffsetX: 2.1, anchorOffsetX: 0.3, anchorOffsetY: 1.8 },
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: -0.3, headCenterOffsetX: 1.4, anchorOffsetX: 0.5, anchorOffsetY: 1.8 },
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: -0.3, headCenterOffsetX: 1.2, anchorOffsetX: 0.5, anchorOffsetY: 1.8 },
        { contentHeight: 318, bottomPaddingPx: 0, footCenterOffsetX: -0.3, headCenterOffsetX: 8, anchorOffsetX: 0.5, anchorOffsetY: 1.8 },
        { contentHeight: 316, bottomPaddingPx: 0, footCenterOffsetX: 0.4, headCenterOffsetX: 4.3, anchorOffsetX: -0.2, anchorOffsetY: 1.8 },
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: 0.2, headCenterOffsetX: 2.5, anchorOffsetX: 0, anchorOffsetY: 1.8 },
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: 0.5, headCenterOffsetX: 2.7, anchorOffsetX: -0.3, anchorOffsetY: 1.8 },
      ],
      review: [
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: -0.4, headCenterOffsetX: 1.8, anchorOffsetX: -1.3, anchorOffsetY: 1.8 },
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: -0.2, headCenterOffsetX: 2.1, anchorOffsetX: -1.5, anchorOffsetY: 1.8 },
        { contentHeight: 318, bottomPaddingPx: 0, footCenterOffsetX: -0.4, headCenterOffsetX: 1.4, anchorOffsetX: -1.3, anchorOffsetY: 1.8 },
        { contentHeight: 318, bottomPaddingPx: 0, footCenterOffsetX: -0.4, headCenterOffsetX: 1.2, anchorOffsetX: -1.3, anchorOffsetY: 1.8 },
        { contentHeight: 319, bottomPaddingPx: 0, footCenterOffsetX: -0.3, headCenterOffsetX: 8, anchorOffsetX: -1.4, anchorOffsetY: 1.8 },
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: 0.3, headCenterOffsetX: 4.3, anchorOffsetX: -2, anchorOffsetY: 1.8 },
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: 0.1, headCenterOffsetX: 2.4, anchorOffsetX: -1.8, anchorOffsetY: 1.8 },
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: 0.1, headCenterOffsetX: 2.6, anchorOffsetX: -1.9, anchorOffsetY: 1.8 },
      ],
      rest: [
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: 0.3, headCenterOffsetX: 2.9, anchorOffsetX: -0.9, anchorOffsetY: 1.8 },
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: 0.1, headCenterOffsetX: 3.1, anchorOffsetX: -0.8, anchorOffsetY: 1.8 },
        { contentHeight: 318, bottomPaddingPx: 0, footCenterOffsetX: 0.3, headCenterOffsetX: 1.4, anchorOffsetX: -0.9, anchorOffsetY: 1.8 },
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: 0.3, headCenterOffsetX: 3.2, anchorOffsetX: -0.9, anchorOffsetY: 1.8 },
        { contentHeight: 318, bottomPaddingPx: 0, footCenterOffsetX: 0.3, headCenterOffsetX: 8, anchorOffsetX: -0.9, anchorOffsetY: 1.8 },
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: 0.5, headCenterOffsetX: 4.3, anchorOffsetX: -1.2, anchorOffsetY: 1.8 },
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: -0.1, headCenterOffsetX: 2.5, anchorOffsetX: -0.6, anchorOffsetY: 1.8 },
        { contentHeight: 317, bottomPaddingPx: 0, footCenterOffsetX: -0.2, headCenterOffsetX: 2.7, anchorOffsetX: -0.5, anchorOffsetY: 1.8 },
      ],
    },
    // idle → wave 入场过渡缓冲：先保持当前穿搭 idle_1 110ms（与安静陪伴同源同基线），再起播 8 帧招手。
    transitionIn: { frameKey: 'idle_1', durationMs: XIAO_XI_WAVE_TRANSITION_MS, source: 'outfit' },
    frameWidth: 192,
    frameHeight: 448,
    frameCount: 8,
    fps: 6,
    loop: false,
    anchor: { x: 0.5, y: 1.0 },
    nextState: 'idle',
    tags: ['wave', 'greet', 'joy', '招手'],
  },
  focus: {
    id: 'focus',
    label: '专注分析',
    sprite: './characters/xiaoxi/actions/focus_sport_8f.png',
    layout: 'grid',
    cols: 4,
    rows: 2,
    frameWidth: 336,
    frameHeight: 378,
    frameCount: 8,
    baselineY: 369,
    // 阶段 3：336×378、baselineY=369、参考站姿高 340（统一 displayScale = 0.88×378/340 ≈ 0.97835）
    visualHeightRatio: XIAO_XI_STAGE_336X378_DISPLAY_SCALE,
    contentHeight: XIAO_XI_STAGE_336X378_STANDING_CONTENT_HEIGHT,
    bottomPaddingPx: 8,
    footCenterOffsetX: 0,
    headCenterOffsetX: 0,
    fps: 8,
    loop: false,
    anchor: { x: 0.5, y: 1.0 },
    nextState: 'idle',
    tags: ['action', 'focus', 'analyze', 'long', '专注'],
    outfitVariants: {
      training: stageAtlasActionVariant('focus_training_8f'),
      review: stageAtlasActionVariant('focus_review_8f'),
    },
  },
  cheer: {
    id: 'cheer',
    label: '元气应援',
    sprite: './characters/xiaoxi/actions/cheer_8f.png',
    // 阶段 3：training/review 使用 336×378、baselineY=369 的 8 帧新图集；sport 沿用既有 192×448 专图，rest 沿用旧资源。
    outfitVariants: {
      training: stageAtlasActionVariant('cheer_training_8f'),
      review: stageAtlasActionVariant('cheer_review_8f'),
    },
    layout: 'horizontal',
    // 站立帧内容高 344/448：0.88 ÷ 0.7679 ≈ 1.146
    visualHeightRatio: 1.146,
    // alpha>20 实测（f0）：内容高 344、底边贴格底、脚底中心 +0.5px、头中心 +1px
    contentHeight: 344,
    bottomPaddingPx: 0,
    footCenterOffsetX: 0.5,
    headCenterOffsetX: 1,
    frameWidth: 192,
    frameHeight: 448,
    frameCount: 8,
    // 5.56fps × 8 帧 = 180ms/帧（约 1.44s），与 actions.ts 的 XIAO_XI_CHEER_FRAME_MS 及预设兜底对齐。
    fps: 1000 / 180,
    loop: false,
    anchor: { x: 0.5, y: 1.0 },
    nextState: 'idle',
    tags: ['emotion', 'cheer', 'pompom', 'joy', '应援', '花球', '点赞', '挥手'],
  },
  remind: XIAO_XI_REMIND,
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

/** 当前穿搭对应的行动流 sprite：outfitVariants[outfitId] → outfitSprites[outfitId] → 基础 sprite。 */
export function resolveXiaoXiActionSpriteForOutfit(
  action: Pick<XiaoXiActionFlowConfig, 'sprite' | 'outfitSprites' | 'outfitVariants'>,
  outfitId?: string | null,
): string {
  if (!outfitId) return action.sprite
  const variant = action.outfitVariants?.[outfitId as XiaoXiOutfitPackId]?.sprite
  if (variant) return variant
  const legacyVariant = action.outfitSprites?.[outfitId as XiaoXiOutfitPackId]
  return legacyVariant || action.sprite
}

/**
 * 解析当前穿搭的“有效行动流配置”：有 outfitVariants[outfitId] 时覆盖几何/基线/缩放比等字段，
 * 并剥离 outfitVariants 避免逐层重复合并；无专属变体时原样返回基础配置（安全兜底到既有行为）。
 */
export function resolveXiaoXiActionVariant(
  action: XiaoXiActionFlowConfig,
  outfitId?: string | null,
): XiaoXiActionFlowConfig {
  if (!outfitId) return action
  const variant = action.outfitVariants?.[outfitId as XiaoXiOutfitPackId]
  if (!variant) return action
  const { outfitVariants: _variantMap, ...base } = action
  return {
    ...base,
    ...variant,
    id: action.id,
    label: action.label,
    nextState: action.nextState,
    tags: action.tags,
    anchor: action.anchor,
  } as XiaoXiActionFlowConfig
}

/** 行动流涉及的完整 sprite 路径（基础图 + outfitSprites + outfitVariants + waveTransition），供预加载与资源自检。 */
export function listXiaoXiActionSpritePaths(
  action: Pick<XiaoXiActionFlowConfig, 'sprite' | 'outfitSprites' | 'outfitVariants' | 'waveTransition'>,
): string[] {
  return [...new Set([
    action.sprite,
    ...Object.values(action.outfitSprites ?? {}),
    ...Object.values(action.outfitVariants ?? {}).map((variant) => variant?.sprite).filter((sprite): sprite is string => Boolean(sprite)),
    ...Object.values(action.waveTransition?.outfitSprites ?? {}),
  ])]
}

/** 行动流整段时长（ms）：非循环用于判定播放完成；循环返回 null。 */
export function resolveXiaoXiActionDurationMs(action: Pick<XiaoXiActionFlowConfig, 'frameCount' | 'fps' | 'loop' | 'frameDurationsMs'>): number | null {
  if (action.loop) return null
  if (action.frameDurationsMs) return action.frameDurationsMs.reduce((sum, ms) => sum + ms, 0)
  const fps = Number.isFinite(action.fps) && action.fps > 0 ? action.fps : 1
  const frames = Math.max(1, Math.trunc(Number.isFinite(action.frameCount) ? action.frameCount : 1))
  return (frames / fps) * 1000
}

/** 入场过渡缓冲时长（ms）：缺省/非法值回退 0；配置值夹紧在 90–120ms 安全区间。 */
export function resolveXiaoXiActionTransitionMs(action: unknown): number {
  const raw = (action as { transitionIn?: { durationMs?: unknown } } | null | undefined)?.transitionIn?.durationMs
  if (!(typeof raw === 'number' && Number.isFinite(raw) && raw > 0)) return 0
  return Math.max(XIAO_XI_ACTION_TRANSITION_MIN_MS, Math.min(XIAO_XI_ACTION_TRANSITION_MAX_MS, raw))
}

/** 动作总时长（含入场过渡缓冲）：用于状态机完成判定/兜底定时器；循环返回 null。 */
export function resolveXiaoXiActionTotalDurationMs(
  action: { frameCount: number; fps: number; loop: boolean; transitionIn?: XiaoXiActionTransitionIn; transitionOutMs?: number; frameDurationsMs?: readonly number[] },
): number | null {
  const base = resolveXiaoXiActionDurationMs(action)
  if (base === null) return null
  return base + resolveXiaoXiActionTransitionMs(action) + (action.transitionOutMs ?? 0)
}

export interface ResolvedXiaoXiActionFrameCalibration {
  contentHeight: number | null
  bottomPaddingPx: number
  footCenterOffsetX: number
  headCenterOffsetX: number
  anchorOffsetX: number
  anchorOffsetY: number
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

/**
 * 解析指定帧的基准校准（唯一入口）：
 * 优先级：outfitFrameCalibration[outfitId][frameIndex] → frameCalibration[frameIndex] → 动作级字段 → 0。
 */
export function resolveXiaoXiActionFrameCalibration(
  action: Pick<
    XiaoXiActionFlowConfig,
    | 'frameWidth'
    | 'frameHeight'
    | 'frameCount'
    | 'contentHeight'
    | 'bottomPaddingPx'
    | 'footCenterOffsetX'
    | 'headCenterOffsetX'
    | 'anchorOffsetX'
    | 'anchorOffsetY'
    | 'frameCalibration'
    | 'outfitFrameCalibration'
    | 'outfitVariants'
  >,
  frameIndex: number,
  outfitId?: string | null,
): ResolvedXiaoXiActionFrameCalibration {
  // 阶段 2/3 新图集按穿搭覆盖几何/校准；仅传基础配置 + outfitId 时也能解析到变体字段。
  const variantFields = outfitId ? action.outfitVariants?.[outfitId as XiaoXiOutfitPackId] : undefined
  const source = variantFields ? { ...action, ...variantFields } : action
  const frames = Math.max(1, Math.trunc(Number.isFinite(source.frameCount) ? source.frameCount : 1))
  const idx = Number.isFinite(frameIndex) ? Math.max(0, Math.min(frames - 1, Math.trunc(frameIndex))) : 0
  const outfitFrames = outfitId
    ? source.outfitFrameCalibration?.[outfitId as XiaoXiOutfitPackId]
    : undefined
  const frameCal = outfitFrames?.[idx] ?? source.frameCalibration?.[idx]
  return {
    contentHeight: typeof frameCal?.contentHeight === 'number' && Number.isFinite(frameCal.contentHeight)
      ? frameCal.contentHeight
      : typeof source.contentHeight === 'number' && Number.isFinite(source.contentHeight)
        ? source.contentHeight
        : null,
    bottomPaddingPx: finiteOr(frameCal?.bottomPaddingPx, finiteOr(source.bottomPaddingPx, 0)),
    footCenterOffsetX: finiteOr(frameCal?.footCenterOffsetX, finiteOr(source.footCenterOffsetX, 0)),
    headCenterOffsetX: finiteOr(frameCal?.headCenterOffsetX, finiteOr(source.headCenterOffsetX, 0)),
    anchorOffsetX: finiteOr(frameCal?.anchorOffsetX, finiteOr(source.anchorOffsetX, 0)),
    anchorOffsetY: finiteOr(frameCal?.anchorOffsetY, finiteOr(source.anchorOffsetY, 0)),
  }
}

/** 当前应显示的单帧下标：循环回绕，非循环夹紧到最后一帧。 */
export function resolveXiaoXiActionFrameIndex(
  action: Pick<XiaoXiActionFlowConfig, 'frameCount' | 'fps' | 'loop' | 'frameDurationsMs'>,
  elapsedMs: number,
): number {
  const frames = Math.max(1, Math.trunc(Number.isFinite(action.frameCount) ? action.frameCount : 1))
  const fps = Number.isFinite(action.fps) && action.fps > 0 ? action.fps : 1
  const elapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0
  if (action.frameDurationsMs) {
    let end = 0
    for (const [i, ms] of action.frameDurationsMs.entries()) {
      end += ms
      if (elapsed < end) return i
    }
    return frames - 1
  }
  // 帧边界容差：180ms/帧（fps=1000/180）等小数 fps 在整帧边界可能落到 0.999999…。
  const raw = Math.floor((elapsed / 1000) * fps + 1e-9)
  if (action.loop) return ((raw % frames) + frames) % frames
  return Math.max(0, Math.min(frames - 1, raw))
}

/**
 * 行动流单格切片（源图坐标系）：按单格 frameWidth×frameHeight 行优先切片，
 * 下标越界时夹紧到首/末帧，绝不跨格采样。
 */
export function resolveXiaoXiActionFrameRect(
  action: Pick<XiaoXiActionFlowConfig, 'frameWidth' | 'frameHeight' | 'frameCount' | 'cols'>,
  frameIndex: number,
): { sx: number; sy: number; sw: number; sh: number; frameIndex: number } {
  const frames = Math.max(1, Math.trunc(Number.isFinite(action.frameCount) ? action.frameCount : 1))
  const idx = Number.isFinite(frameIndex) ? Math.max(0, Math.min(frames - 1, Math.trunc(frameIndex))) : 0
  return {
    sx: (idx % (action.cols ?? frames)) * action.frameWidth,
    sy: Math.floor(idx / (action.cols ?? frames)) * action.frameHeight,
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
 * 绘制高度比例取逐动作 `visualHeightRatio`（未声明时回退全局默认），确保各行动流站立身高与初始 idle 一致。
 * 可选传入逐帧校准（anchorOffsetX / anchorOffsetY，源帧 px，按同一 scale 换算到 CSS px），
 * 用于对齐不同素材的脚底基线与头/脚水平中心；缺省偏移为 0，保持原行为。
 */
export function computeXiaoXiActionDrawRect(
  anchorPoint: XiaoXiActionAnchor,
  visualSize: number,
  action: Pick<XiaoXiActionFlowConfig, 'frameWidth' | 'frameHeight' | 'anchor' | 'visualHeightRatio' | 'anchorOffsetX' | 'anchorOffsetY' | 'baselineY'>,
  calibration?: Pick<XiaoXiActionFrameCalibration, 'anchorOffsetX' | 'anchorOffsetY'> | null,
): XiaoXiActionDrawRect {
  const safeVisual = Number.isFinite(visualSize) && visualSize > 0 ? visualSize : 0
  const declared = action.visualHeightRatio
  const heightRatio =
    typeof declared === 'number' && Number.isFinite(declared) && declared > 0 ? declared : XIAO_XI_ACTION_VISUAL_HEIGHT_RATIO
  const scale = (safeVisual * heightRatio) / action.frameHeight
  const width = action.frameWidth * scale
  const height = action.frameHeight * scale
  const ax = action.anchor?.x ?? 0.5
  const ay = action.anchor?.y ?? 1
  const offsetX = finiteOr(calibration?.anchorOffsetX, finiteOr(action.anchorOffsetX, 0))
  const offsetY = finiteOr(calibration?.anchorOffsetY, finiteOr(action.anchorOffsetY, 0))
  const calibratedAnchorX = anchorPoint.x + offsetX * scale
  const calibratedAnchorY = anchorPoint.y + offsetY * scale
  const left = calibratedAnchorX - width * ax
  // 显式 baselineY（如 714 / 369）时，将单格内该像素行对齐脚底落点；缺省沿用整格底边锚点 math（height × ay）。
  const hasExplicitBaseline = typeof action.baselineY === 'number' && Number.isFinite(action.baselineY) && action.baselineY > 0
  const sourceFootY = hasExplicitBaseline
    ? Math.min(action.frameHeight, action.baselineY as number)
    : action.frameHeight * ay
  const top = calibratedAnchorY - sourceFootY * scale
  return { left, top, width, height, scale, footBaselineY: top + sourceFootY * scale }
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
    if (cfg.layout !== 'horizontal' && !(cfg.layout === 'grid' && (cfg.cols ?? 0) * (cfg.rows ?? 0) === cfg.frameCount)) errors.push(`action "${key}" layout "${cfg.layout}" is unsupported`)
    if (cfg.frameDurationsMs && (cfg.frameDurationsMs.length !== cfg.frameCount ||
        cfg.frameDurationsMs.some(ms => !Number.isFinite(ms) || ms <= 0))) {
      errors.push('Invalid frameDurationsMs for ' + key)
    }
    if (!Number.isInteger(cfg.frameWidth) || cfg.frameWidth <= 0) errors.push(`action "${key}" frameWidth must be a positive integer`)
    if (!Number.isInteger(cfg.frameHeight) || cfg.frameHeight <= 0) errors.push(`action "${key}" frameHeight must be a positive integer`)
    if (!Number.isInteger(cfg.frameCount) || cfg.frameCount <= 0) errors.push(`action "${key}" frameCount must be a positive integer`)
    if (cfg.baselineY !== undefined && (!Number.isInteger(cfg.baselineY) || cfg.baselineY <= 0 || cfg.baselineY > cfg.frameHeight)) {
      errors.push(`action "${key}" baselineY ${cfg.baselineY} must be an integer within (0, frameHeight]`)
    }
    if (!Number.isFinite(cfg.fps) || cfg.fps <= 0 || cfg.fps > 30) errors.push(`action "${key}" fps ${cfg.fps} is out of range (0, 30]`)
    if (typeof cfg.loop !== 'boolean') errors.push(`action "${key}" loop must be boolean`)
    if (!cfg.anchor || !(cfg.anchor.x >= 0 && cfg.anchor.x <= 1) || !(cfg.anchor.y >= 0 && cfg.anchor.y <= 1)) {
      errors.push(`action "${key}" anchor is invalid`)
    }
    if (!Array.isArray(cfg.tags)) errors.push(`action "${key}" tags must be an array`)
    if (cfg.visualHeightRatio !== undefined && !(Number.isFinite(cfg.visualHeightRatio) && cfg.visualHeightRatio >= 0.5 && cfg.visualHeightRatio <= 2)) {
      errors.push(`action "${key}" visualHeightRatio ${cfg.visualHeightRatio} is out of range [0.5, 2]`)
    }
    const numericFields = ['contentHeight', 'bottomPaddingPx', 'footCenterOffsetX', 'headCenterOffsetX', 'anchorOffsetX', 'anchorOffsetY'] as const
    for (const field of numericFields) {
      const value = cfg[field]
      if (value !== undefined && !(typeof value === 'number' && Number.isFinite(value))) {
        errors.push(`action "${key}" ${field} must be a finite number`)
      }
    }
    if (cfg.contentHeight !== undefined && cfg.contentHeight <= 0) {
      errors.push(`action "${key}" contentHeight must be positive`)
    }
    if (cfg.bottomPaddingPx !== undefined && cfg.bottomPaddingPx < 0) {
      errors.push(`action "${key}" bottomPaddingPx must be non-negative`)
    }
    if (cfg.visualHeightRatio !== undefined && cfg.contentHeight !== undefined && cfg.frameHeight > 0) {
      const expected = resolveXiaoXiActionVisualHeightRatio(cfg.contentHeight, cfg.frameHeight)
      if (Math.abs(expected - cfg.visualHeightRatio) > 0.02) {
        errors.push(`action "${key}" visualHeightRatio ${cfg.visualHeightRatio} mismatches contentHeight-derived ${expected.toFixed(4)}`)
      }
    }
    const validateCalibrationList = (label: string, list: readonly XiaoXiActionFrameCalibration[] | undefined) => {
      if (list === undefined) return
      if (!Array.isArray(list)) {
        errors.push(`action "${key}" ${label} must be an array`)
        return
      }
      if (list.length !== cfg.frameCount) {
        errors.push(`action "${key}" ${label} length ${list.length} must equal frameCount ${cfg.frameCount}`)
      }
      list.forEach((entry, index) => {
        if (!entry || typeof entry !== 'object') {
          errors.push(`action "${key}" ${label}[${index}] is invalid`)
          return
        }
        for (const field of numericFields) {
          const value = entry[field]
          if (value !== undefined && !(typeof value === 'number' && Number.isFinite(value))) {
            errors.push(`action "${key}" ${label}[${index}].${field} must be a finite number`)
          }
        }
      })
    }
    validateCalibrationList('frameCalibration', cfg.frameCalibration)
    if (cfg.outfitFrameCalibration !== undefined) {
      if (!cfg.outfitFrameCalibration || typeof cfg.outfitFrameCalibration !== 'object') {
        errors.push(`action "${key}" outfitFrameCalibration must be an object`)
      } else {
        for (const [outfit, list] of Object.entries(cfg.outfitFrameCalibration)) {
          validateCalibrationList(`outfitFrameCalibration.${outfit}`, list)
        }
      }
    }
    if (cfg.transitionIn !== undefined) {
      const transition = cfg.transitionIn
      if (!transition || typeof transition !== 'object') {
        errors.push(`action "${key}" transitionIn must be an object`)
      } else {
        if (!transition.frameKey) errors.push(`action "${key}" transitionIn.frameKey is missing`)
        if (!(Number.isFinite(transition.durationMs)
          && transition.durationMs >= XIAO_XI_ACTION_TRANSITION_MIN_MS
          && transition.durationMs <= XIAO_XI_ACTION_TRANSITION_MAX_MS)) {
          errors.push(`action "${key}" transitionIn.durationMs ${transition.durationMs} must be within ${XIAO_XI_ACTION_TRANSITION_MIN_MS}–${XIAO_XI_ACTION_TRANSITION_MAX_MS}ms`)
        }
        if (transition.source !== undefined && transition.source !== 'outfit' && transition.source !== 'action') {
          errors.push(`action "${key}" transitionIn.source "${transition.source}" is unsupported`)
        }
      }
    }
    if (!cfg.nextState) {
      errors.push(`action "${key}" nextState is missing`)
    } else if (cfg.nextState !== XIAO_XI_ACTION_IDLE_STATE && !Object.prototype.hasOwnProperty.call(library, cfg.nextState)) {
      errors.push(`action "${key}" nextState "${cfg.nextState}" is not defined`)
    }
    if (!cfg.sprite) errors.push(`action "${key}" sprite is missing`)
    if (cfg.outfitSprites !== undefined) {
      if (!cfg.outfitSprites || typeof cfg.outfitSprites !== 'object') {
        errors.push(`action "${key}" outfitSprites must be an object`)
      } else {
        for (const [outfit, sprite] of Object.entries(cfg.outfitSprites)) {
          if (!sprite) errors.push(`action "${key}" outfitSprites["${outfit}"] is missing`)
        }
      }
    }
    if (cfg.outfitVariants !== undefined) {
      if (!cfg.outfitVariants || typeof cfg.outfitVariants !== 'object') {
        errors.push(`action "${key}" outfitVariants must be an object`)
      } else {
        for (const [outfit, variant] of Object.entries(cfg.outfitVariants)) {
          const label = `action "${key}" outfitVariants.${outfit}`
          if (!variant || typeof variant !== 'object') {
            errors.push(`${label} is invalid`)
            continue
          }
          if (!variant.sprite) errors.push(`${label}.sprite is missing`)
          const merged = { ...cfg, ...variant }
          const layoutOk = merged.layout === 'horizontal' ||
            (merged.layout === 'grid' && (merged.cols ?? 0) > 0 && (merged.rows ?? 0) > 0 && (merged.cols ?? 0) * (merged.rows ?? 0) === merged.frameCount)
          if (!layoutOk) errors.push(`${label} layout "${merged.layout}" is unsupported for frameCount ${merged.frameCount}`)
          if (!Number.isInteger(merged.frameWidth) || merged.frameWidth <= 0) errors.push(`${label} frameWidth must be a positive integer`)
          if (!Number.isInteger(merged.frameHeight) || merged.frameHeight <= 0) errors.push(`${label} frameHeight must be a positive integer`)
          if (!Number.isInteger(merged.frameCount) || merged.frameCount <= 0) errors.push(`${label} frameCount must be a positive integer`)
          if (!Number.isFinite(merged.fps) || merged.fps <= 0 || merged.fps > 30) errors.push(`${label} fps ${merged.fps} is out of range (0, 30]`)
          if (merged.baselineY !== undefined && (!Number.isInteger(merged.baselineY) || merged.baselineY <= 0 || merged.baselineY > merged.frameHeight)) {
            errors.push(`${label} baselineY ${merged.baselineY} must be an integer within (0, frameHeight]`)
          }
          if (merged.visualHeightRatio !== undefined && !(Number.isFinite(merged.visualHeightRatio) && merged.visualHeightRatio >= 0.5 && merged.visualHeightRatio <= 2)) {
            errors.push(`${label} visualHeightRatio ${merged.visualHeightRatio} is out of range [0.5, 2]`)
          }
          if (merged.contentHeight !== undefined && !(Number.isFinite(merged.contentHeight) && merged.contentHeight > 0)) {
            errors.push(`${label} contentHeight must be positive`)
          }
          if (merged.visualHeightRatio !== undefined && merged.contentHeight !== undefined && merged.frameHeight > 0) {
            const expected = resolveXiaoXiActionVisualHeightRatio(merged.contentHeight, merged.frameHeight)
            if (Math.abs(expected - merged.visualHeightRatio) > 0.02) {
              errors.push(`${label} visualHeightRatio ${merged.visualHeightRatio} mismatches contentHeight-derived ${expected.toFixed(4)}`)
            }
          }
        }
      }
    }
  }
  return errors
}

// ---------------------------------------------------------------- 摸摸头（headpat）素材身高比例
//
// 摸摸头 16 帧雪碧图（public/characters/xiaoxi/headpats/headpat_{sport,training,review,rest}.png，
// 3072×448 = 16 格 × 192×448）走独立播放通道（pat → blinkSignal → XiaoXiRigCanvas），不进行动流状态机；
// 但绘制身高必须与 idle 基准一致：站立帧（f0/f12–f15）内容高按 alpha>10 实测
// sport/training = 316、review/rest = 317（全部脚底贴 y=447），比例 = 0.88 × 448 ÷ 内容高。

/** 摸摸头单格尺寸与帧数（与 wave 8 帧同规格，帧数不同）。 */
export const XIAO_XI_HEADPAT_FRAME_WIDTH = 192
export const XIAO_XI_HEADPAT_FRAME_HEIGHT = 448
export const XIAO_XI_HEADPAT_FRAME_COUNT = 16

/** 摸摸头素材逐穿搭站立帧内容高（alpha>10 实测，像素）。未知穿搭回退 sport 值。 */
export const XIAO_XI_HEADPAT_STANDING_CONTENT_HEIGHT: Readonly<Record<string, number>> = {
  sport: 316,
  training: 316,
  review: 317,
  rest: 317,
}

/**
 * 摸摸头绘制高度比例（逐穿搭）：可见站立身高 = visualSize × 比例 × (内容高 ÷ 448) = 0.88 × visualSize，
 * 与 idle / 行动流站立身高完全一致，摸头结束切回待机不跳尺寸。
 */
export function resolveXiaoXiHeadpatVisualHeightRatio(outfitId?: string | null): number {
  const contentHeight = (outfitId && XIAO_XI_HEADPAT_STANDING_CONTENT_HEIGHT[outfitId]) || XIAO_XI_HEADPAT_STANDING_CONTENT_HEIGHT.sport!
  return (XIAO_XI_ACTION_IDLE_CONTENT_RATIO * XIAO_XI_HEADPAT_FRAME_HEIGHT) / contentHeight
}
