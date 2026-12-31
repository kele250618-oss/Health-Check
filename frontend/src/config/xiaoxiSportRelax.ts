/**
 * 小析桌宠「运动休闲」8 帧（补水 → 拉伸）雪碧图配置与循环状态机。
 *
 * 资源由 `frontend/scripts/preprocess_xiaoxi_relax.py` 从本地 4×2 源图生成：
 *   public/assets/relax/xiaoxi_relax_sheet.png （1344×756 RGBA，单格 336×378，共 8 帧）
 *   public/assets/relax/relax_0.png ~ relax_7.png （单帧，兜底/调试用）
 *   public/assets/relax/manifest.json
 *
 * 帧序（从左到右、从上到下 0..7）：
 *   0–3 补水段（站立准备 → 拿起水瓶 → 举瓶补水 → 喝完收起）
 *   → 4–7 拉伸段（水瓶放脚边、双臂上举 → 侧向舒展 → 换侧 → 放松收回）
 *
 * 「运动休闲」模式开启期间 0→1→…→7→0 循环，每帧 420ms（一轮 3360ms）。
 * 状态机纯时间驱动，不创建任何定时器，全部由渲染 rAF 的钳制 dt 推进；
 * activate / reset 幂等，快速重复开关不会叠加多套动画。
 */

export const XIAO_XI_SPORT_RELAX_ASSET_VERSION = 'sport-relax-v1-20261231'

export const XIAO_XI_SPORT_RELAX_SHEET = {
  url: `/assets/relax/xiaoxi_relax_sheet.png?v=${XIAO_XI_SPORT_RELAX_ASSET_VERSION}`,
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

/** 补水段帧序（前 4 帧）。 */
export const XIAO_XI_SPORT_RELAX_DRINK_FRAMES = [0, 1, 2, 3] as const
/** 拉伸段帧序（后 4 帧）。 */
export const XIAO_XI_SPORT_RELAX_STRETCH_FRAMES = [4, 5, 6, 7] as const
/** 运动休闲模式完整循环帧序。 */
export const XIAO_XI_SPORT_RELAX_LOOP_FRAMES = [
  ...XIAO_XI_SPORT_RELAX_DRINK_FRAMES,
  ...XIAO_XI_SPORT_RELAX_STRETCH_FRAMES,
] as const
export const XIAO_XI_SPORT_RELAX_FRAME_MS = 420

/**
 * 运动休闲 8 帧绘制高度相对 visualSize 的比例：
 * 第 0 帧站立角色内容高度 340/378 格高，按穿搭待机角色高度 176/200 等比对齐，
 * 进入/退出运动休闲与普通待机切换时角色不会忽大忽小；所有帧共用同一矩形。
 */
export const XIAO_XI_SPORT_RELAX_DRAW_HEIGHT_RATIO =
  (176 / 200) * (XIAO_XI_SPORT_RELAX_SHEET.cellHeight / 340)

export interface XiaoXiSportRelaxDrawRect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * 计算某帧在画布上的绘制矩形（整数像素，避免亚像素抖动）：
 * 锚点为画布底部中心，基线 y=370/378 与角色脚下 `footY` 对齐。
 */
export function resolveXiaoXiSportRelaxDrawRect(
  centerX: number,
  footY: number,
  visualSize: number,
): XiaoXiSportRelaxDrawRect {
  const size = Number.isFinite(visualSize) ? Math.max(1, visualSize) : 1
  const height = Math.max(1, Math.round(size * XIAO_XI_SPORT_RELAX_DRAW_HEIGHT_RATIO))
  const width = Math.max(1, Math.round((height * XIAO_XI_SPORT_RELAX_SHEET.cellWidth) / XIAO_XI_SPORT_RELAX_SHEET.cellHeight))
  const baselineRatio = XIAO_XI_SPORT_RELAX_SHEET.baselineY / XIAO_XI_SPORT_RELAX_SHEET.cellHeight
  return {
    x: Math.round(centerX - width / 2),
    y: Math.round(footY - height * baselineRatio),
    width,
    height,
  }
}

/** 帧号 → 雪碧图单元格（col/row）与源像素坐标。非法帧号钳制到 0..7。 */
export function resolveXiaoXiSportRelaxFrameCell(frameIndex: number): {
  index: number
  col: number
  row: number
  sx: number
  sy: number
} {
  const raw = Number.isFinite(frameIndex) ? Math.trunc(frameIndex) : 0
  const index = Math.max(0, Math.min(XIAO_XI_SPORT_RELAX_SHEET.frameCount - 1, raw))
  const col = index % XIAO_XI_SPORT_RELAX_SHEET.columns
  const row = Math.floor(index / XIAO_XI_SPORT_RELAX_SHEET.columns)
  return {
    index,
    col,
    row,
    sx: col * XIAO_XI_SPORT_RELAX_SHEET.cellWidth,
    sy: row * XIAO_XI_SPORT_RELAX_SHEET.cellHeight,
  }
}

/** 是否应显示运动休闲 8 帧循环：只由右键菜单的手动「运动休闲」模式触发，睡眠/休息优先。 */
export function resolveXiaoXiSportRelaxRequested(sources: {
  activityMode?: string | null
  sleeping?: boolean
}): boolean {
  if (sources.sleeping) return false
  return sources.activityMode === 'leisure'
}

const LOOP_TOTAL_MS =
  XIAO_XI_SPORT_RELAX_LOOP_FRAMES.length * XIAO_XI_SPORT_RELAX_FRAME_MS

/**
 * 运动休闲 8 帧循环状态机：
 * - inactive：不显示本动作；
 * - active：按 0→1→…→7→0 循环，每帧 420ms。
 *
 * 仅在渲染循环里用钳制后的 dt 调用 `advance`，不创建 setTimeout/setInterval/animationFrame；
 * `activate` / `reset` 幂等，快速重复触发只会保持同一套循环，不会叠加多套动画。
 */
export class XiaoXiSportRelaxAnimator {
  private active = false
  private elapsedMs = 0

  get isActive(): boolean {
    return this.active
  }

  get visible(): boolean {
    return this.frameIndex !== null
  }

  /** 当前应绘制的帧号（0..7）；未激活时为 null。 */
  get frameIndex(): number | null {
    if (!this.active) return null
    const step = Math.floor(this.elapsedMs / XIAO_XI_SPORT_RELAX_FRAME_MS)
    return XIAO_XI_SPORT_RELAX_LOOP_FRAMES[step % XIAO_XI_SPORT_RELAX_LOOP_FRAMES.length]
  }

  /** 当前帧内已停留时长（ms），供调试/测试。 */
  get frameElapsedMs(): number {
    if (!this.active) return 0
    return this.elapsedMs % XIAO_XI_SPORT_RELAX_FRAME_MS
  }

  /**
   * 开始循环：从第 0 帧开始，已在循环中时为幂等空操作（避免 mode 重复响应式触发时重启动画）。
   */
  activate(): boolean {
    if (this.active) return false
    this.active = true
    this.elapsedMs = 0
    return true
  }

  /** 硬重置立即隐藏（退出运动休闲、拎起、拖拽、行走/转身让位时使用）。 */
  reset(): void {
    this.active = false
    this.elapsedMs = 0
  }

  /**
   * 推进时间并返回当前帧号。
   * 传入负值/NaN 按 0 处理；单次大步长会取模到循环内，不丢帧、不越界。
   */
  advance(deltaMs: number): number | null {
    if (!this.active) return null
    const dt = Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0
    this.elapsedMs = (this.elapsedMs + dt) % LOOP_TOTAL_MS
    return this.frameIndex
  }
}

/** 雪碧图加载（幂等缓存；测试环境不发起真实请求，返回 null）。 */
export interface LoadedXiaoXiSportRelaxSheet {
  url: string
  image: CanvasImageSource & { width: number; height: number }
}

export function xiaoXiSportRelaxSheetUrl(): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '')
  const clean = XIAO_XI_SPORT_RELAX_SHEET.url.replace(/^\/+/, '')
  return `${base}/${clean}`
}

let relaxSheetPromise: Promise<LoadedXiaoXiSportRelaxSheet | null> | null = null

export function loadXiaoXiSportRelaxSheet(): Promise<LoadedXiaoXiSportRelaxSheet | null> {
  if (import.meta.env.MODE === 'test') return Promise.resolve(null)
  if (relaxSheetPromise) return relaxSheetPromise
  const url = xiaoXiSportRelaxSheetUrl()
  relaxSheetPromise = (async (): Promise<LoadedXiaoXiSportRelaxSheet | null> => {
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
    if (!result) relaxSheetPromise = null
    return result
  })
  return relaxSheetPromise
}

/** 仅测试使用：清空加载缓存。 */
export function resetXiaoXiSportRelaxSheetLoaderForTest(): void {
  relaxSheetPromise = null
}
