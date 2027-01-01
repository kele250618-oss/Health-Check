import type { XiaoXiOutfitPackId } from './xiaoxiOutfits'
/**
 * 小析桌宠「运动休闲」干净关键帧动画（喝水 → 擦嘴 → 举臂侧向拉伸 → 放松）配置与一次性状态机。
 *
 * 素材来源：
 * - 运动、训练、学习用各自 2x 高清图，休息装使用 `frontend/public/assets/relax/xiaoxi_relax_sheet.png`（4 列 × 2 行，1344×756 RGBA）
 *   及其 8 张干净关键帧 `relax_0..7.png`（单格 336×378，脚底基线 y=370，锚点 0.5/1.0）；
 * - 不再使用 RIFE 补间帧：旧 40 帧补间存在水瓶/手部黑块穿模与白边残影，已整体弃用；
 * - 动画由 8 张全不透明干净关键帧按一次性时间轴播放（合计 5600ms），并在 Canvas 渲染层用
 *   60fps 的呼吸/落脚缓动/侧倾微动叠加连续运动，不再做 alpha 交叉淡化，避免叠影与残影。
 *
 * 入口仍为手动「运动休闲」或 `sport_relax` 帧预设；睡眠/休息优先。
 */

export const XIAO_XI_SPORT_RELAX_ASSET_VERSION = 'sport-relax-clean-v3-20270101'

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

/**
 * 逐帧停留时长（ms），合计 5600ms。
 * 8 帧干净关键帧：站立准备 → 举瓶喝水 → 放下水瓶/呼气 → 擦嘴 → 双臂上举 → 右倾拉伸 → 左倾拉伸 → 放松收势。
 * 喝水与拉伸关键帧停留更久；每帧内由渲染层叠加 60fps 连续微动，不存在 65ms 跳帧或 1 秒冻结。
 */
export const XIAO_XI_SPORT_RELAX_FRAME_DURATIONS_MS = [
  550, 1050, 750, 700, 600, 650, 700, 600,
] as const
export const XIAO_XI_SPORT_RELAX_FRAME_COUNT = XIAO_XI_SPORT_RELAX_FRAME_DURATIONS_MS.length
/** 完整一轮（8 帧）的总时长：逐帧时长之和 = 5600ms。 */
export const XIAO_XI_SPORT_RELAX_TOTAL_MS = XIAO_XI_SPORT_RELAX_FRAME_DURATIONS_MS
  .reduce((sum, ms) => sum + ms, 0)

/**
 * 运动休闲 8 帧关键帧绘制高度相对 visualSize 的比例：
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

/** 动画帧号（0..7）→ 雪碧图单元格（4 列 × 2 行）与源像素坐标。非法帧号钳制到 0..7。 */
export function resolveXiaoXiSportRelaxFrameCell(frameIndex: number): {
  index: number
  col: number
  row: number
  sx: number
  sy: number
} {
  const raw = Number.isFinite(frameIndex) ? Math.trunc(frameIndex) : 0
  const index = Math.max(0, Math.min(XIAO_XI_SPORT_RELAX_FRAME_COUNT - 1, raw))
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

/** 第 frameIndex 帧的停留时长（非法帧号按 0 处理，越界钳制到末帧）。 */
export function resolveXiaoXiSportRelaxFrameDuration(frameIndex: number): number {
  const raw = Number.isFinite(frameIndex) ? Math.trunc(frameIndex) : 0
  const index = Math.max(0, Math.min(XIAO_XI_SPORT_RELAX_FRAME_COUNT - 1, raw))
  return XIAO_XI_SPORT_RELAX_FRAME_DURATIONS_MS[index]
}

export interface XiaoXiSportRelaxMotion {
  offsetX: number
  offsetY: number
  rotation: number
  scaleX: number
  scaleY: number
}

function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t))
  return 1 - Math.pow(1 - x, 3)
}

/**
 * 每帧内部 60fps 连续微动（以脚底锚点为支点），让干净关键帧之间过渡不再像静态贴图跳帧：
 * - 起步 180ms 的轻微弹入（scale 0.975→1），模拟落脚缓冲；
 * - 帧内呼吸起伏与侧倾余摆，侧倾帧（5/6）额外绕脚底小幅摆动；
 * - 举臂帧（4）与收势帧（7）有轻弹跳；所有幅度克制在 ±2.5% 以内，不产生穿模或变形。
 */
export function resolveXiaoXiSportRelaxMotion(
  frameIndex: number,
  frameElapsedMs: number,
  frameDurationMs: number,
  visualSize: number,
): XiaoXiSportRelaxMotion {
  const size = Number.isFinite(visualSize) ? Math.max(1, visualSize) : 1
  const duration = Number.isFinite(frameDurationMs) ? Math.max(1, frameDurationMs) : 1
  const elapsed = Number.isFinite(frameElapsedMs) ? Math.max(0, frameElapsedMs) : 0
  const index = Math.max(0, Math.min(XIAO_XI_SPORT_RELAX_FRAME_COUNT - 1, Math.trunc(Number.isFinite(frameIndex) ? frameIndex : 0)))
  const t = Math.max(0, Math.min(1, elapsed / duration))
  const settle = index === 0 ? easeOutCubic(elapsed / 180) : 1
  const breathe = Math.sin(t * Math.PI)
  let offsetX = 0
  let offsetY = 0
  let rotation = 0
  let scaleX = 0.975 + 0.025 * settle
  let scaleY = 0.975 + 0.025 * settle
  switch (index) {
    case 0: // 站立准备：轻微呼吸，吸气上浮
      offsetY = -size * 0.006 * breathe
      scaleY *= 1 + 0.008 * breathe
      break
    case 1: // 举瓶喝水：小幅仰头节奏（整体绕脚底微摆），中途轻点两下
      rotation = 0.018 * breathe + 0.009 * Math.sin(t * Math.PI * 3) * (1 - t)
      scaleY *= 1 + 0.006 * breathe
      offsetY = -size * 0.004 * breathe
      break
    case 2: // 放下水瓶呼气：胸口舒展，轻微左右回弹
      offsetY = -size * 0.008 * breathe
      scaleX *= 1 + 0.010 * breathe
      scaleY *= 1 + 0.010 * breathe
      break
    case 3: // 擦嘴：轻晃收尾
      rotation = -0.016 * Math.sin(t * Math.PI)
      offsetY = -size * 0.004 * breathe
      break
    case 4: // 双臂上举：轻弹跳，落地时压扁缓冲
      offsetY = -size * 0.024 * breathe
      scaleY *= 1 + 0.016 * breathe
      scaleX *= 1 - 0.006 * breathe
      break
    case 5: // 右倾拉伸：绕脚底小幅余摆 + 呼吸
      rotation = 0.012 * Math.sin(t * Math.PI * 2) * 0.5 + 0.010 * breathe
      offsetY = -size * 0.005 * breathe
      break
    case 6: // 左倾拉伸：与右倾对称
      rotation = -0.012 * Math.sin(t * Math.PI * 2) * 0.5 - 0.010 * breathe
      offsetY = -size * 0.005 * breathe
      break
    case 7: // 放松收势：开心轻弹
      offsetY = -size * 0.018 * breathe
      scaleY *= 1 + 0.010 * breathe
      scaleX *= 1 + 0.004 * breathe
      break
    default:
      break
  }
  // 将呼吸的两个方向合并为等比缩放，保持原画头身比例。
  const uniform = Math.sqrt(scaleX * scaleY)
  return { offsetX, offsetY, rotation, scaleX: uniform, scaleY: uniform }
}

/** 是否应显示运动休闲：手动「运动休闲」模式或运动休闲帧预设触发，睡眠/休息优先。 */
export function resolveXiaoXiSportRelaxRequested(sources: {
  activityMode?: string | null
  framePreset?: string | null
  sleeping?: boolean
}): boolean {
  if (sources.sleeping) return false
  return sources.activityMode === 'leisure' || sources.framePreset === 'sport_relax'
}

/**
 * 运动休闲 8 帧一次性状态机：
 * - inactive：不显示本动作；
 * - active：按 0→1→…→7 依次播放（逐帧 550–1050ms，合计 5600ms）；播完进入 finished，不再循环；
 * - finished：等待渲染层结束运动休闲模式后 `reset`，再次激活才会从第 0 帧重播。
 *
 * 仅在渲染循环里用渲染层推进后的 dt 调用 `advance`，不创建 setTimeout/setInterval/animationFrame；
 * `activate` / `reset` 幂等，快速重复触发只会保持同一套动画，不会叠加多套动画。
 */
export class XiaoXiSportRelaxAnimator {
  private active = false
  private finished = false
  private elapsedMs = 0

  get isActive(): boolean {
    return this.active
  }

  /** 一轮 8 帧是否已经播完（渲染层据此自动结束运动休闲模式）。 */
  get isFinished(): boolean {
    return this.finished
  }

  get visible(): boolean {
    return this.frameIndex !== null
  }

  /** 解析当前落在第几帧以及该帧内已停留时长。 */
  private resolvePosition(): { step: number; frameElapsedMs: number } | null {
    if (!this.active || this.finished) return null
    let remaining = this.elapsedMs
    for (let step = 0; step < XIAO_XI_SPORT_RELAX_FRAME_DURATIONS_MS.length; step++) {
      const duration = XIAO_XI_SPORT_RELAX_FRAME_DURATIONS_MS[step]
      if (remaining < duration) return { step, frameElapsedMs: remaining }
      remaining -= duration
    }
    return null
  }

  /** 当前应绘制的动画帧号（0..7，直接对应雪碧图格）；未激活或一轮已播完时为 null。 */
  get frameIndex(): number | null {
    return this.resolvePosition()?.step ?? null
  }

  /** 当前帧内已停留时长（ms），供调试/测试；未激活或已结束时为 0。 */
  get frameElapsedMs(): number {
    return this.resolvePosition()?.frameElapsedMs ?? 0
  }

  /** 当前帧的停留时长（ms）；未激活或已结束时为 0。 */
  get frameDurationMs(): number {
    const position = this.resolvePosition()
    return position ? XIAO_XI_SPORT_RELAX_FRAME_DURATIONS_MS[position.step] : 0
  }

  /** 本轮已播放时长（ms）；未激活或结束时为 0。 */
  get cycleElapsedMs(): number {
    return this.active && !this.finished ? this.elapsedMs : 0
  }

  /**
   * 开始一轮：从第 0 帧开始。播放中或已播完待复位时为幂等空操作，
   * 避免 mode 重复响应式触发时重启动画，也避免 finished 状态下被下一帧误重启。
   */
  activate(): boolean {
    if (this.active) return false
    this.active = true
    this.finished = false
    this.elapsedMs = 0
    return true
  }

  /** 硬重置立即隐藏并清除 finished（退出运动休闲、拎起、拖拽、行走/转身让位时使用）。 */
  reset(): void {
    this.active = false
    this.finished = false
    this.elapsedMs = 0
  }

  /**
   * 推进时间并返回当前帧号。
   * 传入负值/NaN 按 0 处理；到达一轮总时长后标记 finished，返回 null，不再回绕。
   */
  advance(deltaMs: number): number | null {
    if (!this.active || this.finished) return null
    const dt = Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0
    this.elapsedMs += dt
    if (this.elapsedMs >= XIAO_XI_SPORT_RELAX_TOTAL_MS) {
      this.elapsedMs = XIAO_XI_SPORT_RELAX_TOTAL_MS
      this.finished = true
      return null
    }
    return this.frameIndex
  }
}

/** 雪碧图加载（幂等缓存；测试环境不发起真实请求，返回 null）。 */
export interface LoadedXiaoXiSportRelaxSheet {
  url: string
  image: CanvasImageSource & { width: number; height: number }
}

export function xiaoXiSportRelaxSheetUrl(id: XiaoXiOutfitPackId = 'rest'): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '')
  if (id !== 'rest') return base + '/assets/relax/' + id + '.png?v=1'
  const clean = XIAO_XI_SPORT_RELAX_SHEET.url.replace(/^\/+/, '')
  return `${base}/${clean}`
}

const sheets = new Map<XiaoXiOutfitPackId, Promise<LoadedXiaoXiSportRelaxSheet | null>>()

export function loadXiaoXiSportRelaxSheet(id: XiaoXiOutfitPackId = 'rest'): Promise<LoadedXiaoXiSportRelaxSheet | null> {
  if (import.meta.env.MODE === 'test') return Promise.resolve(null)
  const cached = sheets.get(id)
  if (cached) return cached
  const url = xiaoXiSportRelaxSheetUrl(id)
  const scale = id === 'rest' ? 1 : 2
  const pending = (async (): Promise<LoadedXiaoXiSportRelaxSheet | null> => {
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
    if (!result || result.image.width !== 1344 * scale || result.image.height !== 756 * scale) {
      sheets.delete(id)
      return null
    }
    return result
  })
  sheets.set(id, pending)
  return pending
}

/** 仅测试使用：清空加载缓存。 */
export function resetXiaoXiSportRelaxSheetLoaderForTest(): void {
  sheets.clear()
}

// 借用擦嘴末段和伸展开头，保留完整 5600ms 时间线。
export function resolveBottlePlacementStep(frame: number, elapsed: number): number | null {
  if (frame === 3 && elapsed >= 280) {
    if (elapsed < 420) return 0
    if (elapsed < 560) return 1
    return 2
  }
  return frame === 4 && elapsed < 180 ? 3 : null
}
