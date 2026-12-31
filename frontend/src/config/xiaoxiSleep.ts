/**
 * 小析桌宠「休息 / 睡觉模式」（sleep 状态）8 帧雪碧图配置与两段式有限状态机。
 *
 * 资源由 `frontend/scripts/preprocess_xiaoxi_sleep.py` 从本地 4×2 睡姿雪碧图生成：
 *   public/assets/sleep/xiaoxi_sleep_sheet.png （1344×756 RGBA，单格 336×378，共 8 帧）
 *   public/assets/sleep/sleep_0.png ~ sleep_7.png （单帧，兜底/调试用）
 *   public/assets/sleep/manifest.json
 *
 * 帧序（从左到右、从上到下 0..7）：
 *   0 抱被站立微笑 → 1 困倦打哈欠枕头出现 → 2 坐上枕头铺开被子 → 3 闭眼拉好被子 → 4 往枕头躺倒
 *   → 5 闭眼微笑飘 1 个 Z → 6 熟睡吸气 3 个 ZZZ → 7 熟睡呼气 ZZZ 变淡上飘
 *
 * 两段式有限状态机（纯时间驱动、不创建任何定时器，全部由渲染 rAF 的钳制 dt 推进）：
 *   enter 0 → 1 → 2 → 3 → 4（每帧 520ms，一次性）→ loop 5 → 6 → 7 → 5 …（每帧 800ms）
 *   deactivate：从当前状态进入 wake 4 → 3 → 2 → 1 → 0（每帧 250ms；入睡过渡被中途打断时从当前帧往回落）。
 */

export const XIAO_XI_SLEEP_ASSET_VERSION = 'sleep-v1-20261231'

export const XIAO_XI_SLEEP_SHEET = {
  url: `/assets/sleep/xiaoxi_sleep_sheet.png?v=${XIAO_XI_SLEEP_ASSET_VERSION}`,
  width: 1344,
  height: 756,
  columns: 4,
  rows: 2,
  cellWidth: 336,
  cellHeight: 378,
  frameCount: 8,
  /** 帧内内容底边基线（归一化时统一把内容底边对齐到该行）。 */
  baselineY: 370,
  /** 地面底部中心锚点（与穿搭精灵图一致）。 */
  anchor: { x: 0.5, y: 1.0 },
} as const

/** 入睡过渡段帧序（一次性，播完自动进入熟睡循环）。 */
export const XIAO_XI_SLEEP_ENTER_FRAMES = [0, 1, 2, 3, 4] as const
/** 熟睡呼吸循环段帧序（5 → 6 → 7 → 5 …）。 */
export const XIAO_XI_SLEEP_LOOP_FRAMES = [5, 6, 7] as const
export const XIAO_XI_SLEEP_ENTER_FRAME_MS = 520
export const XIAO_XI_SLEEP_LOOP_FRAME_MS = 800
export const XIAO_XI_SLEEP_WAKE_FRAME_MS = 250

/**
 * 睡觉帧绘制高度相对 visualSize 的比例：
 * 让第 0 帧站立角色内容高度（367/378 格高）与穿搭待机帧角色高度（176/200 格高）一致，
 * 入睡/醒来与普通待机切换时角色不会忽大忽小；所有帧共用同一矩形，切帧无缩放抖动。
 */
export const XIAO_XI_SLEEP_DRAW_HEIGHT_RATIO = (176 / 200) * (XIAO_XI_SLEEP_SHEET.cellHeight / 367)

export type XiaoXiSleepPhase = 'idle' | 'enter' | 'loop' | 'wake'

export interface XiaoXiSleepDrawRect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * 计算某帧在画布上的绘制矩形（整数像素，避免亚像素抖动）：
 * 锚点为画布底部中心，基线 y=370/378 与角色脚下 `footY` 对齐。
 */
export function resolveXiaoXiSleepDrawRect(
  centerX: number,
  footY: number,
  visualSize: number,
): XiaoXiSleepDrawRect {
  const size = Number.isFinite(visualSize) ? Math.max(1, visualSize) : 1
  const height = Math.max(1, Math.round(size * XIAO_XI_SLEEP_DRAW_HEIGHT_RATIO))
  const width = Math.max(1, Math.round((height * XIAO_XI_SLEEP_SHEET.cellWidth) / XIAO_XI_SLEEP_SHEET.cellHeight))
  const baselineRatio = XIAO_XI_SLEEP_SHEET.baselineY / XIAO_XI_SLEEP_SHEET.cellHeight
  return {
    x: Math.round(centerX - width / 2),
    y: Math.round(footY - height * baselineRatio),
    width,
    height,
  }
}

/** 帧号 → 雪碧图单元格（col/row）与源像素坐标。非法帧号钳制到 0..7。 */
export function resolveXiaoXiSleepFrameCell(frameIndex: number): {
  index: number
  col: number
  row: number
  sx: number
  sy: number
} {
  const raw = Number.isFinite(frameIndex) ? Math.trunc(frameIndex) : 0
  const index = Math.max(0, Math.min(XIAO_XI_SLEEP_SHEET.frameCount - 1, raw))
  const col = index % XIAO_XI_SLEEP_SHEET.columns
  const row = Math.floor(index / XIAO_XI_SLEEP_SHEET.columns)
  return {
    index,
    col,
    row,
    sx: col * XIAO_XI_SLEEP_SHEET.cellWidth,
    sy: row * XIAO_XI_SLEEP_SHEET.cellHeight,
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

const ENTER_TOTAL_MS = XIAO_XI_SLEEP_ENTER_FRAMES.length * XIAO_XI_SLEEP_ENTER_FRAME_MS
const LOOP_TOTAL_MS = XIAO_XI_SLEEP_LOOP_FRAMES.length * XIAO_XI_SLEEP_LOOP_FRAME_MS

/**
 * 睡觉模式两段式有限状态机：
 * - idle：不显示睡觉帧；
 * - enter：0→1→2→3→4 一次性过渡；
 * - loop：5→6→7 循环；
 * - wake：从当前帧（或 4）逐帧回落到 0 后自动回到 idle。
 *
 * 仅在渲染循环里用钳制后的 dt 调用 `advance`，不创建 setTimeout/setInterval/animationFrame；
 * `activate` / `deactivate` 幂等，快速重复触发只会重置同一套状态，不会叠加多套动画。
 */
export class XiaoXiSleepAnimator {
  private phase: XiaoXiSleepPhase = 'idle'
  private elapsedMs = 0
  private wakeFrom = XIAO_XI_SLEEP_ENTER_FRAMES.length - 1

  get currentPhase(): XiaoXiSleepPhase {
    return this.phase
  }

  get visible(): boolean {
    return this.frameIndex !== null
  }

  /** 当前应绘制的帧号（0..7）；idle 时为 null。 */
  get frameIndex(): number | null {
    switch (this.phase) {
      case 'enter':
        return XIAO_XI_SLEEP_ENTER_FRAMES[this.enterStep()]
      case 'loop':
        return XIAO_XI_SLEEP_LOOP_FRAMES[Math.floor(this.elapsedMs / XIAO_XI_SLEEP_LOOP_FRAME_MS) % XIAO_XI_SLEEP_LOOP_FRAMES.length]
      case 'wake': {
        const steps = Math.floor(this.elapsedMs / XIAO_XI_SLEEP_WAKE_FRAME_MS)
        return steps > this.wakeFrom ? null : this.wakeFrom - steps
      }
      default:
        return null
    }
  }

  /** 当前帧内已停留时长（ms），供调试/测试。 */
  get frameElapsedMs(): number {
    switch (this.phase) {
      case 'enter':
        return this.elapsedMs % XIAO_XI_SLEEP_ENTER_FRAME_MS
      case 'loop':
        return this.elapsedMs % XIAO_XI_SLEEP_LOOP_FRAME_MS
      case 'wake':
        return this.elapsedMs % XIAO_XI_SLEEP_WAKE_FRAME_MS
      default:
        return 0
    }
  }

  private enterStep(): number {
    return Math.min(
      XIAO_XI_SLEEP_ENTER_FRAMES.length - 1,
      Math.floor(this.elapsedMs / XIAO_XI_SLEEP_ENTER_FRAME_MS),
    )
  }

  /**
   * 进入休息/睡觉模式：从第 0 帧开始播放入睡过渡段。
   * 已在 enter/loop 时为幂等空操作（避免 sleep 状态与 rest 模式同时为真时重复触发）；wake 中再次进入则重新从 0 开始。
   */
  activate(): boolean {
    if (this.phase === 'enter' || this.phase === 'loop') return false
    this.phase = 'enter'
    this.elapsedMs = 0
    return true
  }

  /**
   * 退出休息/睡觉模式：进入唤醒回退段。
   * - loop 中退出：从第 4 帧开始 4→3→2→1→0；
   * - enter 中途退出：从当前所在帧开始往回落，避免画面先跳到 4；
   * - idle / wake 中为幂等空操作。
   */
  deactivate(): boolean {
    if (this.phase === 'idle' || this.phase === 'wake') return false
    this.wakeFrom = this.phase === 'enter'
      ? XIAO_XI_SLEEP_ENTER_FRAMES[this.enterStep()]
      : XIAO_XI_SLEEP_ENTER_FRAMES.length - 1
    this.phase = 'wake'
    this.elapsedMs = 0
    return true
  }

  /** 硬重置（拎起/拖拽等需要立即让出画面的场景）：直接回到 idle，不播放唤醒段。 */
  reset(): void {
    this.phase = 'idle'
    this.elapsedMs = 0
    this.wakeFrom = XIAO_XI_SLEEP_ENTER_FRAMES.length - 1
  }

  /**
   * 推进时间并返回当前帧号。
   * 传入负值/NaN 按 0 处理；单次大步长会自动跨段结转（enter→loop→wake→idle），不丢帧、不越界。
   */
  advance(deltaMs: number): number | null {
    if (this.phase === 'idle') return null
    const dt = Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0
    this.elapsedMs += dt

    if (this.phase === 'enter' && this.elapsedMs >= ENTER_TOTAL_MS) {
      this.elapsedMs -= ENTER_TOTAL_MS
      this.phase = 'loop'
    }
    if (this.phase === 'loop') {
      this.elapsedMs %= LOOP_TOTAL_MS
    } else if (this.phase === 'wake') {
      const steps = Math.floor(this.elapsedMs / XIAO_XI_SLEEP_WAKE_FRAME_MS)
      if (steps > this.wakeFrom) {
        this.phase = 'idle'
        this.elapsedMs = 0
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

export function xiaoXiSleepSheetUrl(): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '')
  const clean = XIAO_XI_SLEEP_SHEET.url.replace(/^\/+/, '')
  return `${base}/${clean}`
}

let sleepSheetPromise: Promise<LoadedXiaoXiSleepSheet | null> | null = null

export function loadXiaoXiSleepSheet(): Promise<LoadedXiaoXiSleepSheet | null> {
  if (import.meta.env.MODE === 'test') return Promise.resolve(null)
  if (sleepSheetPromise) return sleepSheetPromise
  const url = xiaoXiSleepSheetUrl()
  sleepSheetPromise = (async (): Promise<LoadedXiaoXiSleepSheet | null> => {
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
    if (!result) sleepSheetPromise = null
    return result
  })
  return sleepSheetPromise
}

/** 仅测试使用：清空加载缓存。 */
export function resetXiaoXiSleepSheetLoaderForTest(): void {
  sleepSheetPromise = null
}
