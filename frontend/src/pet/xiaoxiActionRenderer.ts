import {
  XIAO_XI_ACTION_FLOW_IDS,
  XIAO_XI_ACTION_LIBRARY,
  computeXiaoXiActionDrawRect,
  resolveXiaoXiActionFrameRect,
  resolveXiaoXiActionSpriteUrl,
  type XiaoXiActionFlowConfig,
  type XiaoXiActionFlowId,
} from '@/config/xiaoxiActionFlow'

/**
 * 小析行动流精灵图加载与 Canvas 渲染（独立于 4 套穿搭图集，互不干扰）。
 *
 * 渲染约束：
 * - 严格按单格 `frameWidth × frameHeight`（336×756）横向切片，禁止跨格采样；
 * - 目标缩放使用单一等比系数（ctx.scale(s, s)），禁止横向/纵向分别缩放导致变形；
 * - 以 `anchor {x: 0.5, y: 1.0}`（每格底部中心）对齐地面基线，脚底与场景落点重合；
 * - 每帧绘制前先 clearRect 整幅画布（含 DPR 物理像素），避免上一帧残影/重影；
 * - 源图尺寸与清单不符（宽 ≠ frameCount×frameWidth 或高 ≠ frameHeight）时视为无效资源，不绘制、回退既有穿搭 idle。
 */

export interface LoadedXiaoXiActionImages {
  images: Partial<Record<XiaoXiActionFlowId, HTMLImageElement>>
}

export interface XiaoXiActionRenderOptions {
  image: CanvasImageSource
  action: Pick<XiaoXiActionFlowConfig, 'frameWidth' | 'frameHeight' | 'frameCount' | 'anchor'>
  frameIndex: number
  /** 场景落点（CSS px）：护底锚点所在位置。 */
  anchor: { x: number; y: number }
  /** 与穿搭渲染一致的视觉基准尺寸（PET_VISUAL_SIZE × scale）。 */
  visualSize: number
  /** 画布物理像素尺寸（canvas.width / canvas.height）。 */
  canvasPixelWidth: number
  canvasPixelHeight: number
  /** 当前 DPR（与画布 transform 一致）。 */
  dpr: number
  /** 是否绘制贴地柔和阴影（源素材为无阴影真透明 PNG，默认由 Canvas 补接触阴影）。 */
  shadow?: boolean
  /** prefers-reduced-motion：仅影响阴影，不影响切片绘制。 */
  reducedMotion?: boolean
}

export interface XiaoXiActionRenderResult {
  cleared: { x: number; y: number; width: number; height: number }
  source: { sx: number; sy: number; sw: number; sh: number }
  dest: { left: number; top: number; width: number; height: number }
  scale: number
  footBaselineY: number
  frameIndex: number
}

function loadHtmlImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined' || typeof document === 'undefined') {
      resolve(null)
      return
    }
    const img = new Image()
    img.decoding = 'async'
    img.draggable = false
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = url
  })
}

let actionImagesPromise: Promise<LoadedXiaoXiActionImages | null> | null = null

/**
 * 预加载行动流库全部精灵图（幂等缓存）。单张失败/尺寸不符只跳过该条目，不阻塞其他条目；
 * 全部失败返回 null（调用方继续绘制既有穿搭，不出现空白）。测试环境（Vitest/jsdom）不发起网络请求。
 */
export function loadXiaoXiActionImages(): Promise<LoadedXiaoXiActionImages | null> {
  if (import.meta.env.MODE === 'test') return Promise.resolve(null)
  if (actionImagesPromise) return actionImagesPromise
  actionImagesPromise = (async () => {
    const entries = await Promise.all(
      XIAO_XI_ACTION_FLOW_IDS.map(async (id): Promise<[XiaoXiActionFlowId, HTMLImageElement | null]> => {
        const action = XIAO_XI_ACTION_LIBRARY[id] as XiaoXiActionFlowConfig
        const img = await loadHtmlImage(resolveXiaoXiActionSpriteUrl(action.sprite))
        if (!img) return [id, null]
        const expectedWidth = action.frameWidth * action.frameCount
        const expectedHeight = action.frameHeight
        if (img.naturalWidth !== expectedWidth || img.naturalHeight !== expectedHeight) return [id, null]
        if (typeof img.decode === 'function') {
          try {
            await img.decode()
          } catch {
            // decode 失败但 onload 已成功时仍可绘制
          }
        }
        return [id, img]
      }),
    )
    const images: Partial<Record<XiaoXiActionFlowId, HTMLImageElement>> = {}
    for (const [id, img] of entries) {
      if (img) images[id] = img
    }
    return Object.keys(images).length ? { images } : null
  })()
    .catch(() => null)
    .then((result) => {
      if (!result) actionImagesPromise = null
      return result
    })
  return actionImagesPromise
}

/** 仅测试使用：清空行动流图片加载缓存。 */
export function resetXiaoXiActionImagesForTest(): void {
  actionImagesPromise = null
}

/**
 * 绘制一帧行动流：
 * 1) 复位 transform → 按物理像素整幅 clearRect 清屏 → 复位 alpha/composite；
 * 2) 恢复 DPR transform，先画贴地阴影；
 * 3) 以单格 336×756 为源矩形、单一等比缩放绕底部中心锚点绘制。
 */
export function drawXiaoXiActionFrame(
  ctx: CanvasRenderingContext2D,
  options: XiaoXiActionRenderOptions,
): XiaoXiActionRenderResult {
  const { image, action, frameIndex, anchor, visualSize, canvasPixelWidth, canvasPixelHeight, dpr } = options
  const pixelW = Math.max(1, Math.round(Number.isFinite(canvasPixelWidth) ? canvasPixelWidth : 0))
  const pixelH = Math.max(1, Math.round(Number.isFinite(canvasPixelHeight) ? canvasPixelHeight : 0))
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1
  const cleared = { x: 0, y: 0, width: pixelW, height: pixelH }

  // 每帧先以画布像素坐标整幅清屏，彻底清除上一帧残留，避免半透明叠加/重影/残影。
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(cleared.x, cleared.y, cleared.width, cleared.height)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.setTransform(safeDpr, 0, 0, safeDpr, 0, 0)

  const source = resolveXiaoXiActionFrameRect(action, frameIndex)
  const dest = computeXiaoXiActionDrawRect(anchor, visualSize, action)

  // 源素材为无阴影真透明 PNG，由 Canvas 补贴地接触阴影，与 4 套穿搭观感一致。
  if (options.shadow !== false) {
    ctx.save()
    ctx.fillStyle = 'rgba(20, 60, 56, 0.16)'
    ctx.beginPath()
    ctx.ellipse(anchor.x, anchor.y - 2, Math.max(1, visualSize * 0.21), Math.max(1, visualSize * 0.03), 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  const ax = action.anchor?.x ?? 0.5
  const ay = action.anchor?.y ?? 1
  ctx.save()
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.translate(anchor.x, anchor.y)
  // 单一等比缩放系数作用于 x/y 两个轴，宽高比与单格 336×756 完全一致，绝不拉伸变形。
  ctx.scale(dest.scale, dest.scale)
  ctx.drawImage(
    image,
    source.sx,
    source.sy,
    source.sw,
    source.sh,
    -action.frameWidth * ax,
    -action.frameHeight * ay,
    action.frameWidth,
    action.frameHeight,
  )
  ctx.restore()
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'

  return {
    cleared,
    source: { sx: source.sx, sy: source.sy, sw: source.sw, sh: source.sh },
    dest: { left: dest.left, top: dest.top, width: dest.width, height: dest.height },
    scale: dest.scale,
    footBaselineY: dest.footBaselineY,
    frameIndex: source.frameIndex,
  }
}
