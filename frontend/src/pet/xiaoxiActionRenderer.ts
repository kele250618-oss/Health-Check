import {
  XIAO_XI_ACTION_FLOW_IDS,
  preferredXiaoXiSheet,
  XIAO_XI_ACTION_LIBRARY,
  computeXiaoXiActionDrawRect,
  resolveXiaoXiActionFrameCalibration,
  resolveXiaoXiActionFrameRect,
  resolveXiaoXiActionSpriteUrl,
  resolveXiaoXiActionVariant,
  type ResolvedXiaoXiActionFrameCalibration,
  type XiaoXiActionFlowConfig,
  type XiaoXiActionFlowId,
  type XiaoXiActionFrameCalibration,
} from '@/config/xiaoxiActionFlow'
import type { XiaoXiOutfitPackId } from '@/config/xiaoxiOutfits'

/**
 * 小析行动流精灵图加载与 Canvas 渲染（独立于 4 套穿搭图集，互不干扰）。
 *
 * 渲染约束：
 * - 严格按单格 `frameWidth × frameHeight` 横向切片，禁止跨格采样；
 * - 目标缩放使用单一等比系数（ctx.scale(s, s)），禁止横向/纵向分别缩放导致变形；
 * - 以 `anchor {x: 0.5, y: 1.0}`（每格底部中心）对齐地面基线，脚底与场景落点重合；
 * - 每帧绘制前先 clearRect 整幅画布（含 DPR 物理像素），避免上一帧残影/重影；
 * - 源图尺寸与清单不符（宽 ≠ frameCount×frameWidth 或高 ≠ frameHeight）时视为无效资源，不绘制、回退既有穿搭 idle。
 */

export interface LoadedXiaoXiActionImages {
  /** 行动流基础精灵图（未匹配到服装变体时的回退）。 */
  images: Partial<Record<XiaoXiActionFlowId, HTMLImageElement>>
  /** 按当前穿搭选择的 8 帧变体（如 wave 的 sport/training/review/rest 专属素材）。 */
  outfitImages: Partial<Record<XiaoXiActionFlowId, Partial<Record<XiaoXiOutfitPackId, HTMLImageElement>>>>
}

/**
 * 图层建模唯一顺序（从底到顶）：
 * L0 地面接触阴影（Canvas 椭圆，不烤入 PNG）
 * L1 下半身/双脚锁定层（脚底贴校准后的 baseline，水平中心对齐）
 * L2 躯干与裙摆层（仅极轻呼吸起伏，围绕脚底锚点不改变 L1 落点）
 * L3 头部与发饰层（阻尼重心校正，避免刚性跳变）
 * L4 手臂与招手前景层（挥手动作由逐帧序列驱动，不跨帧 alpha 混合）
 * L5 可选轻量状态特效层（仅按需绘制，关闭/reducedMotion 自动跳过）
 *
 * 当前素材为单张扁平图集帧，因此 L1–L4 合并为一次“校准后的单帧绘制”，
 * 绝不重复叠画同一帧（避免半透明重影）；L0 与可选 L5 为独立 Canvas 层。
 */
export const XIAO_XI_ACTION_LAYER_ORDER = [
  'L0-ground-shadow',
  'L1-feet-lock',
  'L2-torso-breath',
  'L3-head-damping',
  'L4-arm-foreground',
  'L5-state-fx',
] as const

export type XiaoXiActionLayerId = (typeof XIAO_XI_ACTION_LAYER_ORDER)[number]

export interface XiaoXiActionLayerDescriptor {
  id: XiaoXiActionLayerId
  active: boolean
  composite: 'ground-shadow' | 'single-calibrated-frame' | 'overlay'
}

export function resolveXiaoXiActionLayerPlan(options: {
  shadow?: boolean
  reducedMotion?: boolean
  stateEffect?: boolean
}): XiaoXiActionLayerDescriptor[] {
  const shadowActive = options.shadow !== false
  const motionActive = !options.reducedMotion
  const stateFxActive = Boolean(options.stateEffect) && motionActive
  return [
    { id: 'L0-ground-shadow', active: shadowActive, composite: 'ground-shadow' },
    { id: 'L1-feet-lock', active: true, composite: 'single-calibrated-frame' },
    { id: 'L2-torso-breath', active: motionActive, composite: 'single-calibrated-frame' },
    { id: 'L3-head-damping', active: motionActive, composite: 'single-calibrated-frame' },
    { id: 'L4-arm-foreground', active: true, composite: 'single-calibrated-frame' },
    { id: 'L5-state-fx', active: stateFxActive, composite: 'overlay' },
  ]
}

export type XiaoXiActionStateEffectLayer = (
  ctx: CanvasRenderingContext2D,
  info: { anchor: { x: number; y: number }; visualSize: number; frameIndex: number },
) => void

export interface XiaoXiActionRenderOptions {
  image: CanvasImageSource
  action: Pick<XiaoXiActionFlowConfig, 'frameWidth' | 'frameHeight' | 'frameCount' | 'anchor'> &
    Partial<Pick<
      XiaoXiActionFlowConfig,
      | 'id'
      | 'visualHeightRatio'
      | 'baselineY'
      | 'anchorOffsetX'
      | 'anchorOffsetY'
      | 'contentHeight'
      | 'bottomPaddingPx'
      | 'footCenterOffsetX'
      | 'headCenterOffsetX'
      | 'frameCalibration'
      | 'outfitFrameCalibration'
      | 'outfitVariants'
    >>
  frameIndex: number
  /** 场景落点（CSS px）：脚底锚点所在位置。 */
  anchor: { x: number; y: number }
  /** 与穿搭渲染一致的视觉基准尺寸（PET_VISUAL_SIZE × scale）。 */
  visualSize: number
  /** 画布物理像素尺寸（canvas.width / canvas.height）。 */
  canvasPixelWidth: number
  canvasPixelHeight: number
  /** 当前 DPR（与画布 transform 一致）。 */
  dpr: number
  /** 当前穿搭 id：用于选择 outfitFrameCalibration 逐帧校准。 */
  outfitId?: string | null
  /** 可选：覆盖校准值（例如画布层对 anchorOffsetX 做阻尼平滑时传入）。 */
  calibrationOverride?: Partial<XiaoXiActionFrameCalibration>
  /** L2/L3 极轻呼吸：围绕脚底锚点的统一等比缩放（>0.96..1.04；reducedMotion 下强制 1）。 */
  uniformScale?: number
  /** L5 可选状态特效层（仅非 reducedMotion 时在角色之后绘制）。 */
  stateEffect?: XiaoXiActionStateEffectLayer | null
  /** 是否绘制贴地柔和阴影（源素材为无阴影真透明 PNG，默认由 Canvas 补接触阴影）。 */
  shadow?: boolean
  /** prefers-reduced-motion：关闭微弹性/呼吸缩放/过渡与状态特效，仅保留静态校准帧。 */
  reducedMotion?: boolean
  /**
   * 绘制前是否由本函数执行整幅物理像素 clearRect（默认 true，保持独立调用安全）。
   * 可见渲染层每帧已在 DPR 物理像素下清过整屏，传入 false 可避免行动流播放期间重复全屏清屏；
   * 此时仍会复位 globalAlpha/globalCompositeOperation/shadow/filter 与 DPR transform。
   */
  clearBeforeDraw?: boolean
}

export interface XiaoXiActionRenderResult {
  cleared: { x: number; y: number; width: number; height: number }
  source: { sx: number; sy: number; sw: number; sh: number }
  dest: { left: number; top: number; width: number; height: number }
  scale: number
  footBaselineY: number
  frameIndex: number
  /** 实际应用的统一缩放（scale × uniformScale）。 */
  appliedScale: number
  /** 解析后的逐帧校准元数据。 */
  calibration: ResolvedXiaoXiActionFrameCalibration
  /** L0–L5 图层计划与启用状态。 */
  layers: XiaoXiActionLayerDescriptor[]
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
async function loadValidatedActionImage(
  sprite: string,
  action: Pick<XiaoXiActionFlowConfig, 'frameWidth' | 'frameHeight' | 'frameCount' | 'cols' | 'rows'>,
): Promise<HTMLImageElement | null> {
  const img = await loadHtmlImage(resolveXiaoXiActionSpriteUrl(sprite))
  if (!img) return null
  const expectedWidth = action.frameWidth * (action.cols ?? action.frameCount)
  const expectedHeight = action.frameHeight * (action.rows ?? 1)
  if (img.naturalWidth !== expectedWidth || img.naturalHeight !== expectedHeight) return null
  if (typeof img.decode === 'function') {
    try {
      await img.decode()
    } catch {
      // decode 失败但 onload 已成功时仍可绘制
    }
  }
  return img
}

const sheetCache = new Map<string, Promise<HTMLImageElement | null>>()
export function loadOutfitActionSheet(
  sheet: Pick<XiaoXiActionFlowConfig, 'frameWidth' | 'frameHeight' | 'frameCount' | 'cols' | 'rows'>,
  sprite: string,
): Promise<HTMLImageElement | null> {
  if (import.meta.env.MODE === 'test') return Promise.resolve(null)
  let pending = sheetCache.get(sprite)
  if (!pending) {
    const preferred = preferredXiaoXiSheet(sprite)
    pending = loadValidatedActionImage(preferred, sheet).catch(() => null).then(image =>
      image || preferred === sprite ? image : loadValidatedActionImage(sprite, sheet).catch(() => null),
    )
    sheetCache.set(sprite, pending)
  }
  return pending
}

export function loadXiaoXiActionImages(): Promise<LoadedXiaoXiActionImages | null> {
  if (import.meta.env.MODE === 'test') return Promise.resolve(null)
  if (actionImagesPromise) return actionImagesPromise
  actionImagesPromise = (async () => {
    const images: Partial<Record<XiaoXiActionFlowId, HTMLImageElement>> = {}
    const outfitImages: LoadedXiaoXiActionImages['outfitImages'] = {}

    await Promise.all(
      XIAO_XI_ACTION_FLOW_IDS.map(async (id) => {
        // 多行提醒图随当前穿搭单独加载，不阻塞原有动作库。
        if (id === 'remind') return
        const action = XIAO_XI_ACTION_LIBRARY[id] as XiaoXiActionFlowConfig
        const outfitSpriteEntries = Object.entries(action.outfitSprites ?? {}) as Array<[XiaoXiOutfitPackId, string]>
        const outfitVariantEntries = Object.entries(action.outfitVariants ?? {}) as Array<[XiaoXiOutfitPackId, NonNullable<XiaoXiActionFlowConfig['outfitVariants']>[XiaoXiOutfitPackId]]>
        const [baseImage, loadedLegacyVariants, loadedGeometryVariants] = await Promise.all([
          loadOutfitActionSheet(action, action.sprite),
          Promise.all(
            outfitSpriteEntries.map(
              async ([outfitId, sprite]) => [outfitId, await loadValidatedActionImage(sprite, action)] as const,
            ),
          ),
          Promise.all(
            outfitVariantEntries.map(async ([outfitId, variant]) => {
              if (!variant) return [outfitId, null] as const
              // 阶段 2/3 变体可能是不同格型（如 cheer 192×448 → 336×378），必须用合并后的几何校验尺寸。
              const resolved = resolveXiaoXiActionVariant(action, outfitId)
              return [outfitId, await loadOutfitActionSheet(resolved, variant.sprite)] as const
            }),
          ),
        ])
        if (baseImage) images[id] = baseImage
        const variants: Partial<Record<XiaoXiOutfitPackId, HTMLImageElement>> = {}
        for (const [outfitId, image] of [...loadedLegacyVariants, ...loadedGeometryVariants]) {
          if (image) variants[outfitId] = image
        }
        if (Object.keys(variants).length) outfitImages[id] = variants
      }),
    )

    const hasImages = Object.keys(images).length > 0 || Object.keys(outfitImages).length > 0
    return hasImages ? { images, outfitImages } : null
  })()
    .catch(() => null)
    .then((result) => {
      if (!result) actionImagesPromise = null
      return result
    })
  return actionImagesPromise
}

/** 当前穿搭优先取行动流服装变体，未命中时回退基础精灵图。 */
export function resolveLoadedXiaoXiActionImage(
  loaded: LoadedXiaoXiActionImages | null | undefined,
  actionId: XiaoXiActionFlowId,
  outfitId?: string | null,
): HTMLImageElement | null {
  if (!loaded) return null
  if (outfitId) {
    const variant = loaded.outfitImages?.[actionId]?.[outfitId as XiaoXiOutfitPackId]
    if (variant) return variant
  }
  return loaded.images?.[actionId] ?? null
}

/**
 * 按行动流配置解析当前穿搭图片：
 * 声明了 outfitVariants[outfitId]（阶段 2/3 新图集）或 wave 四套专图时，只接受该穿搭变体，
 * 缺图返回 null 由画布回退同穿搭程序姿态/旧资源，绝不回退到其他穿搭的基础图造成串装。
 */
export function resolveLoadedXiaoXiActionImageForAction(
  loaded: LoadedXiaoXiActionImages | null | undefined,
  actionId: XiaoXiActionFlowId,
  action: Pick<XiaoXiActionFlowConfig, 'outfitVariants'>,
  outfitId?: string | null,
): HTMLImageElement | null {
  if (!loaded) return null
  if (outfitId) {
    const requiresOwnVariant = Boolean(action.outfitVariants?.[outfitId as XiaoXiOutfitPackId])
    if (requiresOwnVariant || actionId === 'wave') {
      return loaded.outfitImages?.[actionId]?.[outfitId as XiaoXiOutfitPackId] ?? null
    }
  }
  return resolveLoadedXiaoXiActionImage(loaded, actionId, outfitId)
}

/** 仅测试使用：清空行动流图片加载缓存。 */
export function resetXiaoXiActionImagesForTest(): void {
  actionImagesPromise = null
}

function resetCanvasPaintState(ctx: CanvasRenderingContext2D): void {
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.shadowBlur = 0
  ctx.shadowColor = 'rgba(0, 0, 0, 0)'
  ctx.filter = 'none'
}

function clampUniformScale(value: number | undefined, reducedMotion: boolean | undefined): number {
  if (reducedMotion) return 1
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 1
  return Math.max(0.96, Math.min(1.04, value))
}

/**
 * 绘制一帧行动流：
 * 1) 复位 transform → 按物理像素整幅 clearRect 清屏 → 重置 globalAlpha / globalCompositeOperation / shadow / filter；
 * 2) 恢复 DPR transform，按 L0–L5 图层计划绘制：L0 贴地阴影；L1–L4 用一次校准后的单帧绘制（脚底锁定 +
 *    围绕脚底锚点的统一等比微呼吸，禁止非等比拉伸、禁止帧间 alpha 交叉淡化/重复叠画）；L5 可选状态特效；
 * 3) 以单格 frameWidth×frameHeight 为源矩形，按逐帧校准（anchorOffsetX/Y）修正到安静陪伴同一脚底基线/重心。
 */
export function drawXiaoXiActionFrame(
  ctx: CanvasRenderingContext2D,
  options: XiaoXiActionRenderOptions,
): XiaoXiActionRenderResult {
  const { image, frameIndex, anchor, visualSize, canvasPixelWidth, canvasPixelHeight, dpr } = options
  const action = options.action.outfitVariants
    ? resolveXiaoXiActionVariant(options.action as XiaoXiActionFlowConfig, options.outfitId)
    : options.action as XiaoXiActionFlowConfig
  const pixelW = Math.max(1, Math.round(Number.isFinite(canvasPixelWidth) ? canvasPixelWidth : 0))
  const pixelH = Math.max(1, Math.round(Number.isFinite(canvasPixelHeight) ? canvasPixelHeight : 0))
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1
  const cleared = { x: 0, y: 0, width: pixelW, height: pixelH }

  // 每帧先以画布像素坐标整幅清屏，彻底清除上一帧残留，避免半透明叠加/重影/残影。
  // （可见渲染层已清屏时通过 clearBeforeDraw=false 跳过重复清屏，仅复位绘制状态与 DPR transform。）
  if (options.clearBeforeDraw !== false) {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(cleared.x, cleared.y, cleared.width, cleared.height)
  }
  resetCanvasPaintState(ctx)
  ctx.setTransform(safeDpr, 0, 0, safeDpr, 0, 0)

  const source = resolveXiaoXiActionFrameRect(action, frameIndex)
  const resolvedCalibration = resolveXiaoXiActionFrameCalibration(action, source.frameIndex, options.outfitId)
  const calibration: ResolvedXiaoXiActionFrameCalibration = { ...resolvedCalibration }
  if (options.calibrationOverride) {
    for (const key of [
      'contentHeight',
      'bottomPaddingPx',
      'footCenterOffsetX',
      'headCenterOffsetX',
      'anchorOffsetX',
      'anchorOffsetY',
    ] as const) {
      const override = options.calibrationOverride[key]
      if (typeof override === 'number' && Number.isFinite(override)) {
        ;(calibration as unknown as Record<string, number | null>)[key] = override
      }
    }
  }
  const layerPlan = resolveXiaoXiActionLayerPlan({
    shadow: options.shadow !== false,
    reducedMotion: options.reducedMotion,
    stateEffect: Boolean(options.stateEffect),
  })
  const shadowActive = layerPlan.find((layer) => layer.id === 'L0-ground-shadow')?.active ?? false
  const stateFxActive = layerPlan.find((layer) => layer.id === 'L5-state-fx')?.active ?? false

  const dest = computeXiaoXiActionDrawRect(anchor, visualSize, action, calibration)
  const scale = dest.scale
  const ax = action.anchor?.x ?? 0.5
  const ay = action.anchor?.y ?? 1
  const calibratedAnchorX = anchor.x + calibration.anchorOffsetX * scale
  const calibratedAnchorY = anchor.y + calibration.anchorOffsetY * scale
  const hasExplicitBaseline = typeof action.baselineY === 'number' && Number.isFinite(action.baselineY) && action.baselineY > 0
  const sourceFootY = hasExplicitBaseline
    ? Math.min(action.frameHeight, action.baselineY as number)
    : action.frameHeight * ay

  // L0 地面接触阴影：源素材为无阴影真透明 PNG，由 Canvas 补贴地接触阴影，与 4 套穿搭观感一致。
  if (shadowActive) {
    ctx.save()
    ctx.fillStyle = 'rgba(20, 60, 56, 0.16)'
    ctx.beginPath()
    ctx.ellipse(anchor.x, anchor.y - 2, Math.max(1, visualSize * 0.21), Math.max(1, visualSize * 0.03), 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // L1–L4 单帧合并绘制：脚底锚定、水平重心校准、统一等比 scale（呼吸微动只作用于同一 scale，不拉伸、不叠影）。
  const microUniformScale = clampUniformScale(options.uniformScale, options.reducedMotion)
  const appliedScale = scale * microUniformScale
  ctx.save()
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.translate(calibratedAnchorX, calibratedAnchorY)
  ctx.scale(appliedScale, appliedScale)
  ctx.drawImage(
    image,
    source.sx,
    source.sy,
    source.sw,
    source.sh,
    -action.frameWidth * ax,
    -sourceFootY,
    action.frameWidth,
    action.frameHeight,
  )
  ctx.restore()

  // L5 可选轻量状态特效层（在角色之后绘制；reducedMotion 下层计划直接禁用）。
  if (stateFxActive && options.stateEffect) {
    ctx.save()
    try {
      options.stateEffect(ctx, {
        anchor: { x: calibratedAnchorX, y: calibratedAnchorY },
        visualSize,
        frameIndex: source.frameIndex,
      })
    } finally {
      ctx.restore()
    }
  }
  // 切帧后显式复位全局绘制状态，保证下一帧/下一图层从干净状态开始。
  resetCanvasPaintState(ctx)

  return {
    cleared,
    source: { sx: source.sx, sy: source.sy, sw: source.sw, sh: source.sh },
    dest: { left: dest.left, top: dest.top, width: dest.width, height: dest.height },
    scale,
    footBaselineY: calibratedAnchorY,
    frameIndex: source.frameIndex,
    appliedScale,
    calibration,
    layers: layerPlan,
  }
}

/** 训练装招手透明区有零散低 alpha 像素。逐格保留与主体相连的抗锯齿边缘。 */
export function clearDetachedWaveNoise(data: Uint8ClampedArray, width: number, height: number, cell: number): void {
  // 源图存在 alpha=1 的底噪，会把游离点连接到主体。与素材验收使用同一阈值。
  for (let i = 3; i < data.length; i += 4) if (data[i]! <= 10) data[i] = 0
  const queue = new Uint32Array(cell * height)
  const seen = new Uint8Array(width * height)
  for (let left = 0; left < width; left += cell) {
    const right = Math.min(left + cell, width)
    for (let y = 0; y < height; y++) for (let x = left; x < right; x++) {
      const p = y * width + x
      const alpha = data[p * 4 + 3]!
      if (!alpha || alpha > 64 || seen[p]) continue
      let attached = false
      let count = 1
      queue[0] = p
      seen[p] = 1
      for (let head = 0; head < count; head++) {
        const index = queue[head]!
        const cx = index % width
        const cy = Math.floor(index / width)
        for (let row = Math.max(0, cy - 1); row <= Math.min(height - 1, cy + 1); row++) {
          for (let col = Math.max(left, cx - 1); col <= Math.min(right - 1, cx + 1); col++) {
            const n = row * width + col
            const a = data[n * 4 + 3]!
            if (a > 64) attached = true
            else if (a && !seen[n]) {
              seen[n] = 1
              queue[count++] = n
            }
          }
        }
      }
      if (!attached) for (let k = 0; k < count; k++) data[queue[k]! * 4 + 3] = 0
    }
  }
}

export function prepareTrainingWave(image: HTMLImageElement, cell: number): CanvasImageSource {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return image
    ctx.drawImage(image, 0, 0)
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
    clearDetachedWaveNoise(pixels.data, canvas.width, canvas.height, cell)
    ctx.putImageData(pixels, 0, 0)
    return canvas
  } catch {
    // 跨域部署可能禁用像素读取，保留原图。
    return image
  }
}
