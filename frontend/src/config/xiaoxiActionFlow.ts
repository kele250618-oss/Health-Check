/**
 * 小析「行动流库」动作配置与角色资源清单（唯一配置事实源）。
 *
 * 资源目录：`public/characters/xiaoxi/actions/`（真透明 RGBA PNG，无阴影/无边框/无文字）
 * - neutral_3quarter.png：864×1152，中立站姿（单帧参考资源，底部中心锚点 {0.5, 1.0}）；
 * - neutral_wave_4f.png：1344×756，横向 4 格等宽等高（336×756/格），轻柔招呼；
 * - happy_4f.png：1344×756，横向 4 格等宽等高（336×756/格），情绪行动流「开心喜乐」；
 * - angry_pout_4f.png：1344×756，横向 4 格等宽等高（336×756/格），情绪行动流「认真提醒（可爱生气）」；
 * - sad_4f.png：1344×756，横向 4 格等宽等高（336×756/格），情绪行动流「低落难过」；
 * - wave_8f.png：1536×448，横向 8 格等宽等高（192×448/格），招手指令（8 帧、8fps、单次播放）；
 * - wave_{sport,training,review,rest}_8f.png：4 套服装各自的 8 帧招手变体（与 wave_8f.png 同规格，由 wave.outfitSprites 绑定）；
 * - cheer_8f.png：1536×448，横向 8 格等宽等高（192×448/格），元气应援（花球、点赞、挥手，8 帧、8fps、单次）。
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

export type XiaoXiActionLayout = 'horizontal'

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

export interface XiaoXiActionFlowConfig {
  id: string
  label: string
  sprite: string
  /** 可选：按当前穿搭覆盖的 8 帧精灵图（如 wave 的 4 套服装专属版本），未命中时回退 sprite。 */
  outfitSprites?: Partial<Record<XiaoXiOutfitPackId, string>>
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

export const XIAO_XI_ACTION_LIBRARY = {
  neutral_wave: {
    id: 'neutral_wave',
    label: '轻柔招呼',
    sprite: './characters/xiaoxi/actions/neutral_wave_4f.png',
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
    transitionIn: { frameKey: 'idle_1', durationMs: 110, source: 'outfit' },
    frameWidth: 192,
    frameHeight: 448,
    frameCount: 8,
    fps: 8,
    loop: false,
    anchor: { x: 0.5, y: 1.0 },
    nextState: 'idle',
    tags: ['wave', 'greet', 'joy', '招手'],
  },
  cheer: {
    id: 'cheer',
    label: '元气应援',
    sprite: './characters/xiaoxi/actions/cheer_8f.png',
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
    fps: 8,
    loop: false,
    anchor: { x: 0.5, y: 1.0 },
    nextState: 'idle',
    tags: ['emotion', 'cheer', 'pompom', 'joy', '应援', '花球', '点赞', '挥手'],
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

/** 当前穿搭对应的行动流 sprite：优先 outfitSprites[outfitId]，否则回退基础 sprite。 */
export function resolveXiaoXiActionSpriteForOutfit(
  action: Pick<XiaoXiActionFlowConfig, 'sprite' | 'outfitSprites'>,
  outfitId?: string | null,
): string {
  if (!outfitId || !action.outfitSprites) return action.sprite
  const variant = action.outfitSprites[outfitId as XiaoXiOutfitPackId]
  return variant || action.sprite
}

/** 行动流涉及的完整 sprite 路径（基础图 + 所有服装变体），供预加载与资源自检使用。 */
export function listXiaoXiActionSpritePaths(
  action: Pick<XiaoXiActionFlowConfig, 'sprite' | 'outfitSprites'>,
): string[] {
  return [action.sprite, ...Object.values(action.outfitSprites ?? {})]
}

/** 行动流整段时长（ms）：非循环用于判定播放完成；循环返回 null。 */
export function resolveXiaoXiActionDurationMs(action: Pick<XiaoXiActionFlowConfig, 'frameCount' | 'fps' | 'loop'>): number | null {
  if (action.loop) return null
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
  action: { frameCount: number; fps: number; loop: boolean; transitionIn?: XiaoXiActionTransitionIn },
): number | null {
  const base = resolveXiaoXiActionDurationMs(action)
  if (base === null) return null
  return base + resolveXiaoXiActionTransitionMs(action)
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
  >,
  frameIndex: number,
  outfitId?: string | null,
): ResolvedXiaoXiActionFrameCalibration {
  const frames = Math.max(1, Math.trunc(Number.isFinite(action.frameCount) ? action.frameCount : 1))
  const idx = Number.isFinite(frameIndex) ? Math.max(0, Math.min(frames - 1, Math.trunc(frameIndex))) : 0
  const outfitFrames = outfitId
    ? action.outfitFrameCalibration?.[outfitId as XiaoXiOutfitPackId]
    : undefined
  const frameCal = outfitFrames?.[idx] ?? action.frameCalibration?.[idx]
  return {
    contentHeight: typeof frameCal?.contentHeight === 'number' && Number.isFinite(frameCal.contentHeight)
      ? frameCal.contentHeight
      : typeof action.contentHeight === 'number' && Number.isFinite(action.contentHeight)
        ? action.contentHeight
        : null,
    bottomPaddingPx: finiteOr(frameCal?.bottomPaddingPx, finiteOr(action.bottomPaddingPx, 0)),
    footCenterOffsetX: finiteOr(frameCal?.footCenterOffsetX, finiteOr(action.footCenterOffsetX, 0)),
    headCenterOffsetX: finiteOr(frameCal?.headCenterOffsetX, finiteOr(action.headCenterOffsetX, 0)),
    anchorOffsetX: finiteOr(frameCal?.anchorOffsetX, finiteOr(action.anchorOffsetX, 0)),
    anchorOffsetY: finiteOr(frameCal?.anchorOffsetY, finiteOr(action.anchorOffsetY, 0)),
  }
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
 * 绘制高度比例取逐动作 `visualHeightRatio`（未声明时回退全局默认），确保各行动流站立身高与初始 idle 一致。
 * 可选传入逐帧校准（anchorOffsetX / anchorOffsetY，源帧 px，按同一 scale 换算到 CSS px），
 * 用于对齐不同素材的脚底基线与头/脚水平中心；缺省偏移为 0，保持原行为。
 */
export function computeXiaoXiActionDrawRect(
  anchorPoint: XiaoXiActionAnchor,
  visualSize: number,
  action: Pick<XiaoXiActionFlowConfig, 'frameWidth' | 'frameHeight' | 'anchor' | 'visualHeightRatio' | 'anchorOffsetX' | 'anchorOffsetY'>,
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
  const top = calibratedAnchorY - height * ay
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
