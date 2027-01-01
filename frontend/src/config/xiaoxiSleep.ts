/**
 * 小析桌宠「睡觉模式」（sleep 状态）雪碧图配置与两段式有限状态机。
 *
 * 主素材（运动装 sport / 默认回退）16 帧 4×4 雪碧图，由 `frontend/scripts/preprocess_xiaoxi_sleep.py` 生成：
 *   public/assets/sleep/xiaoxi_sleep_sheet.png （1344×1512 RGBA，单格 336×378，共 16 帧）
 *   public/assets/sleep/sleep_0.png ~ sleep_15.png （单帧，兜底/调试用）
 *   public/assets/sleep/manifest.json
 *
 * 帧序（从左到右、从上到下 0..15）：
 *   第 1 行 0 抱被站立微笑 → 1 半眯眼犯困 → 2 抬手打哈欠 → 3 闭眼哈欠并出现枕头
 *   第 2 行 4 抱被蹲下 → 5 坐姿展开被子 → 6 坐着盖好腿 → 7 开心闭眼拉被子
 *   第 3 行 8 往枕头后仰 → 9 躺倒闭眼 → 10 枕好枕头微笑 → 11 熟睡飘出第 1 个 z
 *   第 4 行 12 z Z 轻吸 → 13 红脸 z Z → 14 z Z Z 轻呼 → 15 Z 变淡上飘衔接循环
 *
 * 两段式有限状态机（纯时间驱动、不创建任何定时器，全部由渲染 rAF 的钳制 dt 推进）：
 *   enter 0 → 1 → … → 11（每帧 250ms，一次性）→ loop 12 → 13 → 14 → 15 → 12 …（每帧 700ms）
 *   deactivate：进入 wake 从当前 enter 帧（或第 11 帧）逆序回落到 0（每帧 140ms）后自动回到 idle。
 *
 * 休息装（rest）保留旧版 8 帧 4×2 雪碧图（public/assets/sleep/rest/），training 使用独立 8 帧睡眠图——两者共用旧时序（enter 0..4 @520ms、loop 5..7 @800ms、wake 250ms），互不影响。
 *
 * 学习服（study → review）新增 20 帧 5×4 睡眠雪碧图（public/assets/sleep/review/），
 * 独立帧序与时长：enter 0..16 @240ms → loop 17..19 @720ms → wake 从当前帧回落至 0 @100ms。
 * 其他穿搭继续沿用 sport 默认回退 / rest 旧图 / training 专属睡姿，互不串色。
 */

import { resolveXiaoXiOutfitPackId, type XiaoXiOutfitPackId } from '@/config/xiaoxiOutfits'

export const XIAO_XI_SLEEP_ASSET_VERSION = 'sleep-v2-20270101'

/** 睡觉雪碧图通用配置（单格尺寸 / 网格 / 基线锚点）。 */
export interface XiaoXiSleepSheetConfig {
  readonly url: string
  readonly width: number
  readonly height: number
  readonly columns: number
  readonly rows: number
  readonly cellWidth: number
  readonly cellHeight: number
  readonly frameCount: number
  readonly frameBaselines?: readonly number[]
  readonly baselineY: number
  readonly anchor: { readonly x: number; readonly y: number }
  /** 是否叠加渲染层缓入/呼吸微缩放；缺省 true（运动装/休息装兼容），学习服 20 帧设 false。 */
  readonly syntheticMotion?: boolean
}

/** 运动装（sport）16 帧睡眠雪碧图（4×4，1344×1512，单格 336×378）。 */
export const XIAO_XI_SLEEP_SHEET: XiaoXiSleepSheetConfig = {
  url: `/assets/sleep/xiaoxi_sleep_sheet.png?v=${XIAO_XI_SLEEP_ASSET_VERSION}`,
  width: 1344,
  height: 1512,
  columns: 4,
  rows: 4,
  cellWidth: 336,
  cellHeight: 378,
  frameCount: 16,
  /** 帧内内容底边基线（归一化时统一把内容底边对齐到该行）。 */
  baselineY: 370,
  /** 地面底部中心锚点（与穿搭精灵图一致）。 */
  anchor: { x: 0.5, y: 1.0 },
}

/** 入睡过渡段帧序（一次性，播完自动进入熟睡循环）。 */
export const XIAO_XI_SLEEP_ENTER_FRAMES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const
/** 熟睡呼吸循环段帧序（12 → 13 → 14 → 15 → 12 …）。 */
export const XIAO_XI_SLEEP_LOOP_FRAMES = [12, 13, 14, 15] as const
export const XIAO_XI_SLEEP_ENTER_FRAME_MS = 250
export const XIAO_XI_SLEEP_LOOP_FRAME_MS = 700
export const XIAO_XI_SLEEP_WAKE_FRAME_MS = 140

/** 第 0 帧站立角色在 336×378 单格内的内容高度（px，预处理脚本实测写入 manifest.standingFrameContentHeight）。 */
export const XIAO_XI_SLEEP_STANDING_CONTENT_HEIGHT = 313

/**
 * 睡觉帧绘制高度相对 visualSize 的比例：
 * 让第 0 帧站立角色内容高度（313/378 格高）与穿搭待机帧角色高度（176/200 格高）严格一致，
 * 入睡/醒来与普通待机切换时角色不会忽大忽小；所有帧共用同一矩形，切帧无缩放抖动。
 */
export const XIAO_XI_SLEEP_DRAW_HEIGHT_RATIO = (176 / 200) * (XIAO_XI_SLEEP_SHEET.cellHeight / XIAO_XI_SLEEP_STANDING_CONTENT_HEIGHT)

/** 休息装（rest）旧版 8 帧 4×2 睡眠雪碧图（保持原有逻辑，不随运动装素材替换）。 */
export const XIAO_XI_REST_SLEEP_ASSET_VERSION = 'sleep-rest-v1-20261231'
export const XIAO_XI_REST_SLEEP_SHEET: XiaoXiSleepSheetConfig = {
  url: `/assets/sleep/rest/xiaoxi_sleep_sheet.png?v=${XIAO_XI_REST_SLEEP_ASSET_VERSION}`,
  width: 1344,
  height: 756,
  columns: 4,
  rows: 2,
  cellWidth: 336,
  cellHeight: 378,
  frameCount: 8,
  baselineY: 370,
  anchor: { x: 0.5, y: 1.0 },
}
export const XIAO_XI_REST_SLEEP_ENTER_FRAMES = [0, 1, 2, 3, 4] as const
export const XIAO_XI_REST_SLEEP_LOOP_FRAMES = [5, 6, 7] as const
export const XIAO_XI_REST_SLEEP_ENTER_FRAME_MS = 520
export const XIAO_XI_REST_SLEEP_LOOP_FRAME_MS = 800
export const XIAO_XI_REST_SLEEP_WAKE_FRAME_MS = 250
export const XIAO_XI_REST_SLEEP_STANDING_CONTENT_HEIGHT = 367
export const XIAO_XI_REST_SLEEP_DRAW_HEIGHT_RATIO = (176 / 200) * (XIAO_XI_REST_SLEEP_SHEET.cellHeight / XIAO_XI_REST_SLEEP_STANDING_CONTENT_HEIGHT)

/**
 * 学习服（study → review）专属 20 帧睡眠雪碧图（5×4，1120×896，单格 224×224，基线 y=220）。
 * 由 preprocess_xiaoxi_sleep.py --profile review（5 列 × 4 行 / 20 帧）生成：
 *   public/assets/sleep/review/xiaoxi_sleep_review_sheet.png
 *   public/assets/sleep/review/review_0.png ~ review_19.png
 *   public/assets/sleep/review/manifest.json
 * 第 0 帧站立内容高度 210px 由 manifest 实测写入，drawHeightRatio 与穿搭待机 176/200 对齐。
 */
export const XIAO_XI_REVIEW_SLEEP_ASSET_VERSION = 'sleep-review-v1-20270101'
export const XIAO_XI_REVIEW_SLEEP_SHEET: XiaoXiSleepSheetConfig = {
  url: `/assets/sleep/review/xiaoxi_sleep_review_sheet.png?v=${XIAO_XI_REVIEW_SLEEP_ASSET_VERSION}`,
  width: 1120,
  height: 896,
  columns: 5,
  rows: 4,
  cellWidth: 224,
  cellHeight: 224,
  frameCount: 20,
  baselineY: 220,
  anchor: { x: 0.5, y: 1.0 },
  syntheticMotion: false,
}
/** 兼容语义别名：学习服 = 复习装（study → review）。 */
export const XIAO_XI_STUDY_SLEEP_SHEET = XIAO_XI_REVIEW_SLEEP_SHEET
export const XIAO_XI_REVIEW_SLEEP_ENTER_FRAMES = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
] as const
export const XIAO_XI_REVIEW_SLEEP_LOOP_FRAMES = [17, 18, 19] as const
export const XIAO_XI_REVIEW_SLEEP_ENTER_FRAME_MS = 240
export const XIAO_XI_REVIEW_SLEEP_LOOP_FRAME_MS = 720
export const XIAO_XI_REVIEW_SLEEP_WAKE_FRAME_MS = 100
export const XIAO_XI_REVIEW_SLEEP_STANDING_CONTENT_HEIGHT = 210
export const XIAO_XI_REVIEW_SLEEP_DRAW_HEIGHT_RATIO = (176 / 200) * (XIAO_XI_REVIEW_SLEEP_SHEET.cellHeight / XIAO_XI_REVIEW_SLEEP_STANDING_CONTENT_HEIGHT)

/** 两段式状态机时序档案（运动装 16 帧 / 休息装旧 8 帧与程序化睡姿 / 学习服 20 帧）。 */
export interface XiaoXiSleepTimingProfile {
  readonly enterFrames: readonly number[]
  readonly loopFrames: readonly number[]
  readonly enterFrameMs: number
  readonly loopFrameMs: number
  readonly wakeFrameMs: number
  /** true 时 wake 从当前实际帧（含 loop 17..19）逆序回落；缺省 false 保持旧档案行为。 */
  readonly wakeFromCurrentFrame?: boolean
}

export const XIAO_XI_SLEEP_TIMING: XiaoXiSleepTimingProfile = {
  enterFrames: XIAO_XI_SLEEP_ENTER_FRAMES,
  loopFrames: XIAO_XI_SLEEP_LOOP_FRAMES,
  enterFrameMs: XIAO_XI_SLEEP_ENTER_FRAME_MS,
  loopFrameMs: XIAO_XI_SLEEP_LOOP_FRAME_MS,
  wakeFrameMs: XIAO_XI_SLEEP_WAKE_FRAME_MS,
}

export const XIAO_XI_REST_SLEEP_TIMING: XiaoXiSleepTimingProfile = {
  enterFrames: XIAO_XI_REST_SLEEP_ENTER_FRAMES,
  loopFrames: XIAO_XI_REST_SLEEP_LOOP_FRAMES,
  enterFrameMs: XIAO_XI_REST_SLEEP_ENTER_FRAME_MS,
  loopFrameMs: XIAO_XI_REST_SLEEP_LOOP_FRAME_MS,
  wakeFrameMs: XIAO_XI_REST_SLEEP_WAKE_FRAME_MS,
}

export const XIAO_XI_REVIEW_SLEEP_TIMING: XiaoXiSleepTimingProfile = {
  enterFrames: XIAO_XI_REVIEW_SLEEP_ENTER_FRAMES,
  loopFrames: XIAO_XI_REVIEW_SLEEP_LOOP_FRAMES,
  enterFrameMs: XIAO_XI_REVIEW_SLEEP_ENTER_FRAME_MS,
  loopFrameMs: XIAO_XI_REVIEW_SLEEP_LOOP_FRAME_MS,
  wakeFrameMs: XIAO_XI_REVIEW_SLEEP_WAKE_FRAME_MS,
  wakeFromCurrentFrame: true,
}

export type XiaoXiSleepPhase = 'idle' | 'enter' | 'loop' | 'wake'
export type XiaoXiSleepSheetRoute = 'sport' | 'review' | 'rest' | 'training' | 'procedural'

/** 按服装绑定的固定睡眠图配置（与 resolveXiaoXiOutfitPackId 对齐）。 */
export interface XiaoXiOutfitSleepProfile {
  readonly packId: XiaoXiOutfitPackId
  readonly route: Exclude<XiaoXiSleepSheetRoute, 'procedural'>
  readonly sheet: XiaoXiSleepSheetConfig
  readonly timing: XiaoXiSleepTimingProfile
  readonly drawHeightRatio: number
  readonly standingContentHeight: number
}

export const XIAO_XI_TRAINING_SLEEP_SHEET: XiaoXiSleepSheetConfig = {
  ...XIAO_XI_REST_SLEEP_SHEET,
  url: '/assets/sleep/training.png?v=1',
  width: 1536, height: 1024, cellWidth: 384, cellHeight: 512, baselineY: 479,
  frameBaselines: [479, 479, 480, 480, 459, 447, 447, 447],
  syntheticMotion: false,
}
export const XIAO_XI_TRAINING_SLEEP_DRAW_HEIGHT_RATIO = 0.88 * 512 / 443

export const XIAO_XI_OUTFIT_SLEEP_SHEETS = {
  training: XIAO_XI_TRAINING_SLEEP_SHEET,
  sport: XIAO_XI_SLEEP_SHEET,
  review: XIAO_XI_REVIEW_SLEEP_SHEET,
  rest: XIAO_XI_REST_SLEEP_SHEET,
} as const

export const XIAO_XI_OUTFIT_SLEEP_PROFILES: Readonly<Record<XiaoXiOutfitPackId, XiaoXiOutfitSleepProfile | null>> = {
  sport: {
    packId: 'sport',
    route: 'sport',
    sheet: XIAO_XI_SLEEP_SHEET,
    timing: XIAO_XI_SLEEP_TIMING,
    drawHeightRatio: XIAO_XI_SLEEP_DRAW_HEIGHT_RATIO,
    standingContentHeight: XIAO_XI_SLEEP_STANDING_CONTENT_HEIGHT,
  },
  review: {
    packId: 'review',
    route: 'review',
    sheet: XIAO_XI_REVIEW_SLEEP_SHEET,
    timing: XIAO_XI_REVIEW_SLEEP_TIMING,
    drawHeightRatio: XIAO_XI_REVIEW_SLEEP_DRAW_HEIGHT_RATIO,
    standingContentHeight: XIAO_XI_REVIEW_SLEEP_STANDING_CONTENT_HEIGHT,
  },
  rest: {
    packId: 'rest',
    route: 'rest',
    sheet: XIAO_XI_REST_SLEEP_SHEET,
    timing: XIAO_XI_REST_SLEEP_TIMING,
    drawHeightRatio: XIAO_XI_REST_SLEEP_DRAW_HEIGHT_RATIO,
    standingContentHeight: XIAO_XI_REST_SLEEP_STANDING_CONTENT_HEIGHT,
  },
  training: {
    packId: 'training',
    route: 'training',
    sheet: XIAO_XI_TRAINING_SLEEP_SHEET,
    timing: XIAO_XI_REST_SLEEP_TIMING,
    drawHeightRatio: XIAO_XI_TRAINING_SLEEP_DRAW_HEIGHT_RATIO,
    standingContentHeight: 443,
  },
}

/** 解析当前穿搭（支持 study / review / sport / rest / training 等别名）的固定睡眠图配置；无则返回 null。 */
export function resolveXiaoXiOutfitSleepProfile(
  outfitOrPackId: string | null | undefined,
): XiaoXiOutfitSleepProfile | null {
  return XIAO_XI_OUTFIT_SLEEP_PROFILES[resolveXiaoXiOutfitPackId(outfitOrPackId)]
}

/**
 * 睡眠雪碧图穿搭路由（入参可为 study / review / sport / rest / training 或已归一化 packId）：
 * - review（含 study）→ 学习服 20 帧 5×4 专属雪碧图；
 * - rest → 休息装旧版 8 帧雪碧图（不破坏休息装逻辑）；
 * - sport 及未知/未命中专属睡姿图的回退 → 运动装 16 帧睡眠雪碧图（默认回退）；
 * - training → 训练装 8 帧专属睡姿。
 */
export function resolveXiaoXiSleepSheetRoute(outfitOrPackId: string | null | undefined): XiaoXiSleepSheetRoute {
  return resolveXiaoXiOutfitSleepProfile(outfitOrPackId)?.route ?? 'procedural'
}

export interface XiaoXiSleepDrawRect {
  x: number
  y: number
  width: number
  height: number
}

export interface XiaoXiSleepDrawRectOptions {
  sheet?: XiaoXiSleepSheetConfig
  heightRatio?: number
}

/**
 * 计算某帧在画布上的绘制矩形（整数像素，避免亚像素抖动）：
 * 锚点为画布底部中心，基线 baselineY/cellHeight 与角色脚下 `footY` 对齐；宽高共用单一等比缩放。
 */
export function resolveXiaoXiSleepDrawRect(
  centerX: number,
  footY: number,
  visualSize: number,
  options: XiaoXiSleepDrawRectOptions = {},
): XiaoXiSleepDrawRect {
  const sheet = options.sheet ?? XIAO_XI_SLEEP_SHEET
  const fallbackRatio = sheet === XIAO_XI_TRAINING_SLEEP_SHEET
    ? XIAO_XI_TRAINING_SLEEP_DRAW_HEIGHT_RATIO
    : sheet === XIAO_XI_REVIEW_SLEEP_SHEET
    ? XIAO_XI_REVIEW_SLEEP_DRAW_HEIGHT_RATIO
    : sheet === XIAO_XI_REST_SLEEP_SHEET
      ? XIAO_XI_REST_SLEEP_DRAW_HEIGHT_RATIO
      : XIAO_XI_SLEEP_DRAW_HEIGHT_RATIO
  const ratio = options.heightRatio ?? fallbackRatio
  const size = Number.isFinite(visualSize) ? Math.max(1, visualSize) : 1
  const safeRatio = Number.isFinite(ratio) && ratio > 0 ? ratio : fallbackRatio
  const height = Math.max(1, Math.round(size * safeRatio))
  const width = Math.max(1, Math.round((height * sheet.cellWidth) / sheet.cellHeight))
  const baselineRatio = sheet.baselineY / sheet.cellHeight
  return {
    x: Math.round(centerX - width / 2),
    y: Math.round(footY - height * baselineRatio),
    width,
    height,
  }
}

/** 帧号 → 雪碧图单元格（col/row）与源像素坐标。非法帧号钳制到 0..frameCount-1（16 帧雪碧图为 0..15）。 */
export function resolveXiaoXiSleepFrameCell(
  frameIndex: number,
  sheet: XiaoXiSleepSheetConfig = XIAO_XI_SLEEP_SHEET,
): {
  index: number
  col: number
  row: number
  sx: number
  sy: number
} {
  const raw = Number.isFinite(frameIndex) ? Math.trunc(frameIndex) : 0
  const index = Math.max(0, Math.min(sheet.frameCount - 1, raw))
  const col = index % sheet.columns
  const row = Math.floor(index / sheet.columns)
  return {
    index,
    col,
    row,
    sx: col * sheet.cellWidth,
    sy: row * sheet.cellHeight,
  }
}

/**
 * 是否应进入休息/睡觉视觉（兼容三种现有 UI 触发来源）：
 * - 右键菜单「休息模式」（activityMode=rest）；
 * - 闲置自动入睡 / 行为机睡眠（pet.state=sleep）；
 * - 「穿搭与帧预设」固定到休息帧（framePreset=rest）。
 */
export function resolveXiaoXiSleepRequested(sources: {
  activityMode?: string | null
  petState?: string | null
  framePreset?: string | null
}): boolean {
  return sources.activityMode === 'rest' || sources.petState === 'sleep' || sources.framePreset === 'rest'
}

/**
 * 睡觉模式两段式有限状态机：
 * - idle：不显示睡觉帧；
 * - enter：按 enterFrames 一次性过渡（运动装 0→…→11 / 学习服 0→…→16）；
 * - loop：按 loopFrames 循环（运动装 12→13→14→15 / 学习服 17→18→19）；
 * - wake：旧档案从当前 enter 帧（或 enter 最后一帧）逆序回落；学习服档案开启 wakeFromCurrentFrame，
 *   从当前实际帧（含 loop 17..19）逐帧逆序回落到第 0 帧后自动回到 idle。
 *
 * 仅在渲染循环里用钳制后的 rAF dt 调用 `advance`，不创建 setTimeout/setInterval/animationFrame；
 * `activate` / `deactivate` 幂等，快速重复触发只会重置同一套状态，不会叠加多套动画。
 */
export class XiaoXiSleepAnimator {
  private phase: XiaoXiSleepPhase = 'idle'
  private elapsedMs = 0
  private wakeFromIndex: number
  private wakeFromAbsoluteFrame: number | null = null
  private readonly profile: XiaoXiSleepTimingProfile
  private readonly enterTotalMs: number
  private readonly loopTotalMs: number

  constructor(profile: XiaoXiSleepTimingProfile = XIAO_XI_SLEEP_TIMING) {
    this.profile = profile
    this.enterTotalMs = profile.enterFrames.length * profile.enterFrameMs
    this.loopTotalMs = profile.loopFrames.length * profile.loopFrameMs
    this.wakeFromIndex = profile.enterFrames.length - 1
  }

  get currentPhase(): XiaoXiSleepPhase {
    return this.phase
  }

  get visible(): boolean {
    return this.frameIndex !== null
  }

  /** 当前应绘制的帧号；idle 时为 null。 */
  get frameIndex(): number | null {
    switch (this.phase) {
      case 'enter':
        return this.profile.enterFrames[this.enterStep()]
      case 'loop': {
        const len = this.profile.loopFrames.length
        const step = len > 0 ? Math.floor(this.elapsedMs / this.profile.loopFrameMs) % len : 0
        return this.profile.loopFrames[step]
      }
      case 'wake': {
        const steps = Math.floor(this.elapsedMs / this.profile.wakeFrameMs)
        if (this.wakeFromAbsoluteFrame !== null) {
          const frame = this.wakeFromAbsoluteFrame - steps
          return frame < 0 ? null : frame
        }
        const idx = this.wakeFromIndex - steps
        return idx < 0 ? null : this.profile.enterFrames[Math.min(idx, this.profile.enterFrames.length - 1)]
      }
      default:
        return null
    }
  }

  /** 当前帧内已停留时长（ms），供调试/测试。 */
  get frameElapsedMs(): number {
    switch (this.phase) {
      case 'enter':
        return this.elapsedMs % this.profile.enterFrameMs
      case 'loop':
        return this.elapsedMs % this.profile.loopFrameMs
      case 'wake':
        return this.elapsedMs % this.profile.wakeFrameMs
      default:
        return 0
    }
  }

  private enterStep(): number {
    return Math.min(
      this.profile.enterFrames.length - 1,
      Math.floor(this.elapsedMs / this.profile.enterFrameMs),
    )
  }

  /**
   * 进入休息/睡觉模式：从 enter 首帧开始播放入睡过渡段。
   * 已在 enter/loop 时为幂等空操作（避免 sleep 状态与 rest 模式同时为真时重复触发）；wake 中再次进入则重新从首帧开始。
   */
  activate(): boolean {
    if (this.phase === 'enter' || this.phase === 'loop') return false
    this.phase = 'enter'
    this.elapsedMs = 0
    this.wakeFromAbsoluteFrame = null
    return true
  }

  /**
   * 退出休息/睡觉模式：进入唤醒回退段。
   * - loop 中退出：旧档案从 enter 最后一帧（运动装第 11 帧 / 休息装第 4 帧）逆序回落到首帧；
   *   学习服档案（wakeFromCurrentFrame=true）从当前实际帧（含 loop 17..19）逐帧回落至 0；
   * - enter 中途退出：从当前所在帧开始往回落，避免画面先跳到最后一帧；
   * - idle / wake 中为幂等空操作。
   */
  deactivate(): boolean {
    if (this.phase === 'idle' || this.phase === 'wake') return false
    if (this.profile.wakeFromCurrentFrame) {
      const current = this.frameIndex
      this.wakeFromAbsoluteFrame = current === null ? (this.profile.enterFrames[0] ?? 0) : current
    } else {
      this.wakeFromAbsoluteFrame = null
      this.wakeFromIndex = this.phase === 'enter'
        ? this.enterStep()
        : this.profile.enterFrames.length - 1
    }
    this.phase = 'wake'
    this.elapsedMs = 0
    return true
  }

  /** 硬重置（拎起/拖拽/换装等需要立即让出画面的场景）：直接回到 idle，不播放唤醒段。 */
  reset(): void {
    this.phase = 'idle'
    this.elapsedMs = 0
    this.wakeFromIndex = this.profile.enterFrames.length - 1
    this.wakeFromAbsoluteFrame = null
  }

  /**
   * 推进时间并返回当前帧号。
   * 传入负值/NaN 按 0 处理；单次大步长会自动跨段结转（enter→loop→wake→idle），不丢帧、不越界。
   */
  advance(deltaMs: number): number | null {
    if (this.phase === 'idle') return null
    const dt = Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0
    this.elapsedMs += dt

    if (this.phase === 'enter' && this.elapsedMs >= this.enterTotalMs) {
      this.elapsedMs -= this.enterTotalMs
      this.phase = 'loop'
    }
    if (this.phase === 'loop') {
      this.elapsedMs %= this.loopTotalMs
    } else if (this.phase === 'wake') {
      const steps = Math.floor(this.elapsedMs / this.profile.wakeFrameMs)
      const wakeLimit = this.wakeFromAbsoluteFrame !== null ? this.wakeFromAbsoluteFrame : this.wakeFromIndex
      if (steps > wakeLimit) {
        this.phase = 'idle'
        this.elapsedMs = 0
        this.wakeFromAbsoluteFrame = null
      }
    }
    return this.frameIndex
  }
}

/** 雪碧图加载（幂等缓存；测试环境不发起真实请求，返回 null）。 */
export interface LoadedXiaoXiSleepSheet {
  url: string
  image: CanvasImageSource & { width: number; height: number }
}

export function xiaoXiSleepSheetUrl(sheet: XiaoXiSleepSheetConfig = XIAO_XI_SLEEP_SHEET): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '')
  const clean = sheet.url.replace(/^\/+/, '')
  return `${base}/${clean}`
}

const sleepSheetPromises = new Map<string, Promise<LoadedXiaoXiSleepSheet | null>>()

export function loadXiaoXiSleepSheet(
  sheet: XiaoXiSleepSheetConfig = XIAO_XI_SLEEP_SHEET,
): Promise<LoadedXiaoXiSleepSheet | null> {
  if (import.meta.env.MODE === 'test') return Promise.resolve(null)
  const url = xiaoXiSleepSheetUrl(sheet)
  const cached = sleepSheetPromises.get(url)
  if (cached) return cached
  const promise = (async (): Promise<LoadedXiaoXiSleepSheet | null> => {
    try {
      if (typeof createImageBitmap === 'function') {
        const res = await fetch(url, { cache: 'force-cache' })
        if (!res.ok) return null
        const blob = await res.blob()
        const image = await createImageBitmap(blob)
        if (!image.width || !image.height) return null
        return { url, image }
      }
      const image = await new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image()
        img.onload = () => resolve(img)
        img.onerror = () => resolve(null)
        img.src = url
      })
      if (!image || !image.width) return null
      return { url, image }
    } catch {
      return null
    }
  })().then((result) => {
    if (!result) sleepSheetPromises.delete(url)
    return result
  })
  sleepSheetPromises.set(url, promise)
  return promise
}

/** 仅测试使用：清空加载缓存。 */
export function resetXiaoXiSleepSheetLoaderForTest(): void {
  sleepSheetPromises.clear()
}
