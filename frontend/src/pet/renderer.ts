import {
  PET_ANIMATION_STATES,
  PET_ATLAS_META,
  PET_FRAME_RECTS,
  type PetAnimationStateId,
  type PetFrameRect,
} from '@/pet/animationConfig'
import {
  XIAO_XI_WAVE_CELL_SIZE,
  XIAO_XI_WAVE_FRAME_COUNT,
  XIAO_XI_WAVE_STRIP_HEIGHT,
  XIAO_XI_WAVE_STRIP_WIDTH,
  xiaoXiWavePoseIndex,
} from '@/config/xiaoxiWardrobe'
import {
  XIAOXI_PATROL_ANCHOR,
  XIAOXI_PATROL_CELL_SIZE,
  XIAOXI_PATROL_COLUMNS,
  XIAOXI_PATROL_FRAME_KEYS,
  XIAOXI_PATROL_SHEET_HEIGHT,
  XIAOXI_PATROL_SHEET_WIDTH,
  xiaoXiPatrolAnchorOffsetX,
  xiaoXiPatrolBakedFacing,
} from '@/config/xiaoxiPatrol'
import {
  PET_MAX_DPR,
  computeCanvasMetrics,
  computePoseDrawRect,
  roundPoseDrawRect,
  type CanvasMetrics,
  type PetPoseMotion,
  type PetScenePoint,
} from '@/pet/renderMath'
import {
  PET_BLINK_DURATION_MS,
  PET_BLINK_DOUBLE_GAP_MS,
  PET_BLINK_EYE_BOXES,
  PET_BLINK_FIRST_DELAY_MS,
  PET_BLINK_INTERVAL_MAX_MS,
  PET_BLINK_INTERVAL_MIN_MS,
  blinkClosureAt,
} from '@/pet/blink'

/**
 * 桌宠 Canvas / Sprite Sheet 渲染器。
 *
 * 性能要点：
 * - 单一 HTMLCanvasElement + rAF 外部驱动（本类不做循环、不读 Vue 响应式状态）；
 * - 图集只加载一次；每个 pose 预渲染到离屏 canvas 缓存（避免每帧从大图裁切/解码）；
 * - 每帧仅执行 canvas 2D 绘制，不修改 DOM 布局、不切换 <img>.src、不写 Vue ref；
 * - DPR = min(devicePixelRatio, 2)，窗口 resize 时重算画布像素并 setTransform，避免模糊/显存浪费；
 * - 图集缺失/加载失败时降级为程序化圆润小析，不出现空白/破图。
 */

export const PET_VISUAL_SIZE = 128

/**
 * 四套穿搭主图集、招手条图与运动装巡逻帧均为 200×200 单格，角色脚底（及自带柔和脚影）
 * 的像素底线在 y=189，底部仍有 11px 透明留白。绘制时用该基线代替整格底边，
 * 让真实脚底与自带阴影准确落在场景 anchor.y（地面线 / 停靠栏）上，避免角色悬空与双层错位阴影。
 */
export const SPRITE_CELL_SIZE = 200
export const SPRITE_CONTENT_BOTTOM_Y = 189
export const SPRITE_FOOT_BASELINE_Y = SPRITE_CONTENT_BOTTOM_Y / SPRITE_CELL_SIZE

export interface BlanketRenderState {
  x: number
  y: number
  visible: boolean
  mode: 'ground' | 'carry' | 'cover' | 'sleep' | 'throw'
  coverProgress: number
  alpha: number
}

export interface PetRendererFrame {
  nowMs: number
  state: PetAnimationStateId
  elapsedMs: number
  progress: number
  pose: string
  poseIndex: number
  previousPose?: string | null
  transitionAlpha?: number
  x: number
  y: number
  groundY: number
  facing: 'left' | 'right'
  /** 覆盖默认按 facing 翻转的镜像决策（原生朝左/正面回退帧不镜像）。 */
  mirror?: boolean
  /** 可选视觉重心补偿（源帧像素，正值向右）；缺省按 XIAOXI_PATROL_FRAME_CONFIG 读取。 */
  anchorOffsetX?: number
  motion: PetPoseMotion
  scale: number
  blanket: BlanketRenderState
  reducedMotion: boolean
  hidden: boolean
  debug?: boolean
  effect?: {
    dustProgress?: number | null
    zzz?: boolean
    sleepProgress?: number
  }
}

/** 渲染自检快照：验证整幅清屏、上下文状态复位、取整后的目标矩形与脚底基线。 */
export interface PetRenderDebugSnapshot {
  clearRect: {
    x: number
    y: number
    width: number
    height: number
    logicalWidth: number
    logicalHeight: number
    dpr: number
  }
  alphaAfter: number
  compositeAfter: GlobalCompositeOperation
  wasHidden: boolean
  anchor: { x: number; y: number } | null
  lastDraw: {
    pose: string
    patrol: boolean
    left: number
    top: number
    width: number
    height: number
    /** 本地坐标系中的脚底像素行（draw.top + 基线比例 × draw.height）。 */
    footBaselineY: number
    integerAligned: boolean
  } | null
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0
}

export class PetRenderer {
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D | null
  private atlas: HTMLImageElement | null = null
  private readonly cache = new Map<string, HTMLCanvasElement | HTMLImageElement>()
  private readonly atlasCache = new Map<string, HTMLImageElement>()
  private atlasReady = false
  private atlasUrl: string | null = null
  private atlasRequest = 0
  private waveFrames: HTMLCanvasElement[] = []
  private waveUrl: string | null = null
  private waveReady = false
  private waveRequest = 0
  /** 运动装散步/转身独立条图（13×1，200×200/格）；与主 1600×800 图集互不干扰。 */
  private patrolFrames = new Map<string, HTMLCanvasElement>()
  private patrolUrl: string | null = null
  private patrolReady = false
  private patrolRequest = 0
  private disposed = false
  private metrics: CanvasMetrics = { width: 0, height: 0, dpr: 1, scaleX: 1, scaleY: 1 }
  private cssWidth = 0
  private cssHeight = 0
  private readonly maxDpr: number
  // 眨眼调度（时间基于外部传入的 nowMs，由 PetCanvasRenderer 的 rAF 驱动，不创建定时器）
  private blinkStartedAt = -1
  private nextBlinkAt = 0
  private nextDoubleBlinkAt = 0
  private blinkQueued = false
  private blinkCount = 0
  private blinkAmount = 0
  private lastClearSnapshot: PetRenderDebugSnapshot['clearRect'] = {
    x: 0, y: 0, width: 0, height: 0, logicalWidth: 0, logicalHeight: 0, dpr: 1,
  }
  private lastAlphaAfter = 1
  private lastCompositeAfter: GlobalCompositeOperation = 'source-over'
  private lastWasHidden = false
  private lastAnchor: { x: number; y: number } | null = null
  private lastDrawSnapshot: PetRenderDebugSnapshot['lastDraw'] = null

  /** 最近一次真实渲染的上下文/清屏/取整自检快照（供调试台与 Vitest 断言）。 */
  get renderDebug(): PetRenderDebugSnapshot {
    return {
      clearRect: { ...this.lastClearSnapshot },
      alphaAfter: this.lastAlphaAfter,
      compositeAfter: this.lastCompositeAfter,
      wasHidden: this.lastWasHidden,
      anchor: this.lastAnchor ? { ...this.lastAnchor } : null,
      lastDraw: this.lastDrawSnapshot ? { ...this.lastDrawSnapshot } : null,
    }
  }

  constructor(canvas: HTMLCanvasElement, options: { maxDpr?: number } = {}) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d', { alpha: true })
    this.maxDpr = options.maxDpr ?? PET_MAX_DPR
  }

  get isSupported(): boolean {
    return this.ctx !== null
  }

  /**
   * 立即清空整幅透明画布（暂停/隐藏/穿搭切换期间使用，避免残留上一帧造成“暂停重影”）。
   * 清屏使用画布像素坐标（逻辑尺寸 × DPR）并先复位 transform；结束后显式复位
   * globalAlpha=1 / globalCompositeOperation='source-over'，避免状态泄漏到下一帧。
   */
  clear(): void {
    const ctx = this.ctx
    if (!ctx || this.disposed) return
    const { width, height, dpr } = this.metrics
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, width, height)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.lastClearSnapshot = {
      x: 0, y: 0, width, height,
      logicalWidth: this.cssWidth, logicalHeight: this.cssHeight, dpr,
    }
    this.lastAlphaAfter = 1
    this.lastCompositeAfter = 'source-over'
    this.lastDrawSnapshot = null
    this.lastWasHidden = true
  }

  get hasAtlas(): boolean {
    return this.atlasReady
  }

  get hasWave(): boolean {
    return this.waveReady && this.waveFrames.length === XIAO_XI_WAVE_FRAME_COUNT
  }

  get hasPatrol(): boolean {
    return this.patrolReady && this.patrolFrames.size === XIAOXI_PATROL_FRAME_KEYS.length
  }

  /** 当前帧的闭眼强度（0 睁开 → 1 闭合）；用于调试面板与自动化核对。 */
  get currentBlinkAmount(): number {
    return this.blinkAmount
  }

  /** 已完成的眨眼次数（含自然眨眼与互动触发）。 */
  get blinkTotal(): number {
    return this.blinkCount
  }

  /** 立即排队一次眨眼（pat / hover 等互动反馈）；在下一帧开始播放，不打断进行中的眨眼。 */
  requestBlink(): void {
    if (this.disposed) return
    this.blinkQueued = true
  }

  get canvasMetrics(): CanvasMetrics {
    return this.metrics
  }

  /**
   * 预加载图集并离屏缓存所有 pose；支持在运行时切换到另一套图集（如穿搭）。
   * 切换期间保留旧图集直到新图集成功加载，避免闪烁；失败不抛错（无可用图集时进入程序化降级）。
   */
  async loadAtlas(url: string = PET_ATLAS_META.atlasUrl): Promise<boolean> {
    if (this.disposed) return false
    // 命中缓存也要使前一个异步解码失效，避免快速切回原穿搭时被迟到的图集覆盖。
    const request = ++this.atlasRequest
    if (this.atlasReady && this.atlasUrl === url) return true
    if (typeof Image === 'undefined' || typeof document === 'undefined') return false
    const cached = this.atlasCache.get(url)
    if (cached) {
      this.applyAtlas(cached, url)
      return true
    }
    try {
      const img = new Image()
      img.decoding = 'async'
      img.draggable = false
      const loaded = new Promise<void>((resolve, reject) => {
        img.onload = () => resolve()
        img.onerror = () => reject(new Error('atlas load failed'))
      })
      img.src = url
      await loaded
      if (typeof img.decode === 'function') {
        try {
          await img.decode()
        } catch {
          // decode 失败但 onload 已成功时仍可绘制
        }
      }
      if (this.disposed || request !== this.atlasRequest) return false
      if (img.naturalWidth !== PET_ATLAS_META.width || img.naturalHeight !== PET_ATLAS_META.height) {
        throw new Error('Unexpected atlas dimensions')
      }
      this.atlasCache.set(url, img)
      this.applyAtlas(img, url)
      return true
    } catch {
      return false
    }
  }

  private applyAtlas(img: HTMLImageElement, url: string): void {
    this.atlas = img
    this.atlasUrl = url
    this.atlasReady = true
    this.cache.clear()
    this.buildPoseCache(img)
  }

  /**
   * 预加载当前穿搭的 8 帧招手条图（1600×200，8×1，200×200/格）并逐帧缓存。
   * 与主图集独立：加载完成前保留旧条图；失败不抛错，由调用方回退旧图集姿态或重试 png。
   */
  async loadWaveAtlas(url: string): Promise<boolean> {
    if (this.disposed) return false
    if (this.waveReady && this.waveUrl === url) return true
    if (typeof Image === 'undefined' || typeof document === 'undefined') return false
    const request = ++this.waveRequest
    try {
      const img = new Image()
      img.decoding = 'async'
      img.draggable = false
      const loaded = new Promise<void>((resolve, reject) => {
        img.onload = () => resolve()
        img.onerror = () => reject(new Error('wave strip load failed'))
      })
      img.src = url
      await loaded
      if (typeof img.decode === 'function') {
        try {
          await img.decode()
        } catch {
          // decode 失败但 onload 已成功时仍可绘制
        }
      }
      if (this.disposed || request !== this.waveRequest) return false
      if (img.naturalWidth !== XIAO_XI_WAVE_STRIP_WIDTH || img.naturalHeight !== XIAO_XI_WAVE_STRIP_HEIGHT) {
        throw new Error('Unexpected wave strip dimensions')
      }
      this.applyWaveAtlas(img, url)
      return true
    } catch {
      return false
    }
  }

  private applyWaveAtlas(img: HTMLImageElement, url: string): void {
    const frames: HTMLCanvasElement[] = []
    for (let i = 0; i < XIAO_XI_WAVE_FRAME_COUNT; i += 1) {
      const off = document.createElement('canvas')
      off.width = XIAO_XI_WAVE_CELL_SIZE
      off.height = XIAO_XI_WAVE_CELL_SIZE
      const octx = off.getContext('2d')
      if (!octx) continue
      try {
        octx.imageSmoothingEnabled = true
        octx.imageSmoothingQuality = 'high'
        octx.drawImage(
          img,
          i * XIAO_XI_WAVE_CELL_SIZE,
          0,
          XIAO_XI_WAVE_CELL_SIZE,
          XIAO_XI_WAVE_CELL_SIZE,
          0,
          0,
          XIAO_XI_WAVE_CELL_SIZE,
          XIAO_XI_WAVE_CELL_SIZE,
        )
        frames.push(off)
      } catch {
        // 单帧缓存失败时放弃整套条图，避免出现半套招手帧
      }
    }
    if (frames.length !== XIAO_XI_WAVE_FRAME_COUNT) {
      this.clearWaveAtlas()
      return
    }
    this.waveFrames = frames
    this.waveUrl = url
    this.waveReady = true
  }

  /** 目标穿搭招手条图全部候选加载失败时调用，避免继续显示上一套穿搭的招手帧。 */
  clearWaveAtlas(): void {
    this.waveRequest += 1
    this.waveFrames = []
    this.waveUrl = null
    this.waveReady = false
  }

  /**
   * 预加载运动装散步/转身条图（13×1，2600×200）并切分为逐帧离屏缓存。
   * 校验失败或换装到无独立素材的穿搭时清空，由渲染层回退旧 walk_1..3 / idle。
   */
  async loadPatrolAtlas(url: string): Promise<boolean> {
    if (this.disposed) return false
    if (this.patrolReady && this.patrolUrl === url) return true
    if (typeof Image === 'undefined' || typeof document === 'undefined') return false
    const request = ++this.patrolRequest
    try {
      const img = new Image()
      img.decoding = 'async'
      img.draggable = false
      const loaded = new Promise<void>((resolve, reject) => {
        img.onload = () => resolve()
        img.onerror = () => reject(new Error('patrol atlas load failed'))
      })
      img.src = url
      await loaded
      if (typeof img.decode === 'function') {
        try {
          await img.decode()
        } catch {
          // decode 失败但 onload 已成功时仍可绘制
        }
      }
      if (this.disposed || request !== this.patrolRequest) return false
      if (
        img.naturalWidth !== XIAOXI_PATROL_SHEET_WIDTH
        || img.naturalHeight !== XIAOXI_PATROL_SHEET_HEIGHT
        || XIAOXI_PATROL_FRAME_KEYS.length !== XIAOXI_PATROL_COLUMNS
      ) {
        throw new Error('Unexpected patrol atlas dimensions')
      }
      const frames = new Map<string, HTMLCanvasElement>()
      for (let i = 0; i < XIAOXI_PATROL_FRAME_KEYS.length; i += 1) {
        const off = document.createElement('canvas')
        off.width = XIAOXI_PATROL_CELL_SIZE
        off.height = XIAOXI_PATROL_CELL_SIZE
        const octx = off.getContext('2d')
        if (!octx) continue
        octx.imageSmoothingEnabled = true
        octx.imageSmoothingQuality = 'high'
        octx.drawImage(
          img,
          i * XIAOXI_PATROL_CELL_SIZE,
          0,
          XIAOXI_PATROL_CELL_SIZE,
          XIAOXI_PATROL_CELL_SIZE,
          0,
          0,
          XIAOXI_PATROL_CELL_SIZE,
          XIAOXI_PATROL_CELL_SIZE,
        )
        frames.set(XIAOXI_PATROL_FRAME_KEYS[i]!, off)
      }
      if (frames.size !== XIAOXI_PATROL_FRAME_KEYS.length) {
        this.clearPatrolAtlas()
        return false
      }
      this.patrolFrames = frames
      this.patrolUrl = url
      this.patrolReady = true
      return true
    } catch {
      if (request === this.patrolRequest) this.clearPatrolAtlas()
      return false
    }
  }

  /** 切换到无独立巡逻素材的穿搭时调用，避免残留上一套的走路/转身帧。 */
  clearPatrolAtlas(): void {
    this.patrolRequest += 1
    this.patrolFrames = new Map()
    this.patrolUrl = null
    this.patrolReady = false
  }

  private buildPoseCache(img: HTMLImageElement): void {
    for (const [pose, rect] of Object.entries(PET_FRAME_RECTS)) {
      const off = document.createElement('canvas')
      off.width = rect.w
      off.height = rect.h
      const octx = off.getContext('2d')
      if (!octx) continue
      try {
        octx.imageSmoothingEnabled = true
        octx.imageSmoothingQuality = 'high'
        octx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h)
        this.cache.set(pose, off)
      } catch {
        // 单帧缓存失败时退回直接从图集裁切
      }
    }
  }

  /** 按视口 CSS 尺寸与当前 DPR 调整物理像素画布；由 engine 在启动/resize 时调用（非每帧）。 */
  resize(cssWidth: number, cssHeight: number, devicePixelRatio = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1): CanvasMetrics {
    this.cssWidth = Math.max(0, cssWidth)
    this.cssHeight = Math.max(0, cssHeight)
    this.metrics = computeCanvasMetrics(this.cssWidth, this.cssHeight, devicePixelRatio, this.maxDpr)
    if (this.canvas.width !== this.metrics.width) this.canvas.width = this.metrics.width
    if (this.canvas.height !== this.metrics.height) this.canvas.height = this.metrics.height
    if (this.ctx) this.ctx.setTransform(this.metrics.dpr, 0, 0, this.metrics.dpr, 0, 0)
    return this.metrics
  }

  /** 绘制一帧（纯 canvas 操作，无 DOM/Vue 副作用）。 */
  render(frame: PetRendererFrame): void {
    const ctx = this.ctx
    if (!ctx) return
    const { width, height, dpr } = this.metrics
    // 每帧先以画布像素坐标整幅清屏（逻辑尺寸 × DPR），彻底清除上一帧残留，避免半透明叠加/重影。
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, width, height)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.lastClearSnapshot = {
      x: 0, y: 0, width, height,
      logicalWidth: this.cssWidth, logicalHeight: this.cssHeight, dpr,
    }
    this.lastDrawSnapshot = null
    this.lastAnchor = null
    this.lastWasHidden = false
    if (frame.hidden || this.cssWidth <= 0 || this.cssHeight <= 0) {
      this.blinkAmount = 0
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
      this.lastAlphaAfter = ctx.globalAlpha
      this.lastCompositeAfter = ctx.globalCompositeOperation
      this.lastWasHidden = true
      return
    }

    const stateCfg = PET_ANIMATION_STATES[frame.state] ?? PET_ANIMATION_STATES.idle
    const visualSize = PET_VISUAL_SIZE * frame.scale
    // 目标位置统一取整，避免亚像素锚点导致精灵发虚/抖动；脚底基线由 drawPose 的 189/200 锚点保证。
    const anchor: PetScenePoint = { x: Math.round(frame.x), y: Math.round(frame.y) }
    this.lastAnchor = { x: anchor.x, y: anchor.y }
    const groundY = frame.groundY
    const blinkAmount = this.resolveBlinkAmount(frame.nowMs, frame.reducedMotion)

    this.drawGroundMarker(ctx, frame, groundY)
    // 运动装旧图集/巡逻帧自带柔和灰影；新补齐的 training 独立巡逻条图与招手条图为纯透明无影素材，
    // 需由 Canvas 叠加贴地接触阴影，避免小析看起来像“悬浮”在半空。
    const isTrainingNoShadowPatrol = this.patrolFrames.has(frame.pose)
      && Boolean(this.patrolUrl?.includes('/patrol/training/'))
    const isTrainingNoShadowWave = this.waveReady
      && xiaoXiWavePoseIndex(frame.pose) !== null
      && Boolean(this.waveUrl?.includes('/wave/training/'))
    const usesBakedShadowSprite = !isTrainingNoShadowPatrol
      && !isTrainingNoShadowWave
      && (this.atlasReady
        || this.patrolFrames.has(frame.pose)
        || (this.waveReady && xiaoXiWavePoseIndex(frame.pose) !== null))
    if (!usesBakedShadowSprite) this.drawShadow(ctx, anchor, groundY, visualSize, frame)
    this.drawBlanketBelow(ctx, frame, visualSize)

    // 桌宠本体：平移 → 旋转/压扁拉长 → 朝向翻转 → 绘制 pose。
    // 平移目标同样取整：即使带微弹性 offset，也落在整像素上，避免整身亚像素发虚/横向抖动。
    ctx.save()
    ctx.translate(
      Math.round(anchor.x + frame.motion.offsetX),
      Math.round(anchor.y + frame.motion.offsetY),
    )
    if (frame.motion.rotation) ctx.rotate(frame.motion.rotation)
    ctx.scale(frame.motion.scaleX, frame.motion.scaleY)
    // 方案 B（防双重镜像铁律）：13 张原生巡逻帧本身已按阶段烘焙左右/正面朝向
    // （见 XIAOXI_PATROL_BAKED_FACING）。凡走独立巡逻条图绘制时一律禁止再 ctx.scale(-1,1)，
    // 无论调用方传入的 facing/mirror 是什么；主图集未预烘焙行走/慢跑帧实际朝左，故右向时镜像。
    const preorientedPatrol = this.patrolReady && xiaoXiPatrolBakedFacing(frame.pose) !== null
    const mirror = preorientedPatrol ? false : (frame.mirror ?? frame.facing === 'right')
    if (mirror) ctx.scale(-1, 1)
    const waveIndex = xiaoXiWavePoseIndex(frame.pose)
    const rawRect = waveIndex !== null
      ? (PET_FRAME_RECTS.greet ?? PET_FRAME_RECTS.idle)
      : (PET_FRAME_RECTS[frame.pose] ?? PET_FRAME_RECTS.idle)
    // 主图集与招手条图同为 200×200 单格（脚底像素在 y=189），统一按真实脚底基线对齐场景 anchor.y；
    // 眨眼眼睑复用同一 rect 坐标系，因此与角色本体保持同步。
    const currentRect = {
      ...rawRect,
      anchor: { x: rawRect.anchor.x, y: Math.min(rawRect.anchor.y, SPRITE_FOOT_BASELINE_Y) },
    }
    // 逐帧硬切（与手绘 2D 精灵一致）：不做前后姿态交叉淡化，否则快速切换 walk/run 帧时会叠出两个半透明小析产生鬼畜重影。
    ctx.globalAlpha = 1
    this.drawPose(ctx, frame.pose, currentRect, visualSize, frame.anchorOffsetX)
    // 眨眼眼睑叠加在本体变换内：随朝向翻转、旋转、缩放和脚底锚点一起移动；图集降级时不叠加。
    // 独立巡逻帧与睡眠闭眼帧不叠加旧图集眼睑（避免眼睑坐标错位或闭眼再眨）。
    if (
      blinkAmount > 0.01
      && this.atlasReady
      && !this.patrolFrames.has(frame.pose)
      && frame.state !== 'sleeping_loop'
    ) {
      this.drawBlink(ctx, frame.pose, currentRect, visualSize, blinkAmount)
    }
    ctx.restore()

    this.drawBlanketAbove(ctx, frame, visualSize)
    if (!frame.reducedMotion) {
      // 主图集睡眠帧已自带手绘 Zzz，仅在程序化兜底时绘制 Canvas Zzz，避免出现双份 Zzz。
      if (!this.atlasReady) this.drawZzz(ctx, frame, visualSize)
      this.drawDust(ctx, frame, visualSize)
    }
    if (frame.debug) this.drawDebugGuides(ctx, frame, visualSize, groundY)

    // 显式复位上下文状态：阴影/被子/Zzz 等绘制可能改写 alpha 或合成模式，绝不允许泄漏到下一帧或残留残影。
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    this.lastAlphaAfter = ctx.globalAlpha
    this.lastCompositeAfter = ctx.globalCompositeOperation

    // 状态名仅用于调试导览时也由 DOM 面板展示；canvas 不创建任何 DOM。
    void stateCfg
  }

  /** 用已完成眨眼的序号生成 0..1 抖动，避免自然眨眼机械等间隔。 */
  private blinkInterval(index: number): number {
    const raw = Math.abs(Math.sin(index * 12.9898 + 4.1414) * 43758.5453)
    const frac = raw - Math.floor(raw)
    return PET_BLINK_INTERVAL_MIN_MS + frac * (PET_BLINK_INTERVAL_MAX_MS - PET_BLINK_INTERVAL_MIN_MS)
  }

  private startBlink(nowMs: number, natural: boolean): void {
    this.blinkStartedAt = nowMs
    this.blinkCount += 1
    if (natural) {
      this.nextBlinkAt = nowMs + this.blinkInterval(this.blinkCount)
      // 每 4 次自然眨眼后连眨一次（间隔约 110ms），让 idle 表情更接近真人。
      if (this.blinkCount % 4 === 0) {
        this.nextDoubleBlinkAt = nowMs + PET_BLINK_DURATION_MS + PET_BLINK_DOUBLE_GAP_MS
      }
    }
  }

  /** 推进眨眼调度并返回当前帧闭眼强度；reducedMotion 时完全停用自动眨眼。 */
  private resolveBlinkAmount(nowMs: number, reducedMotion: boolean): number {
    if (reducedMotion) {
      this.blinkStartedAt = -1
      this.nextBlinkAt = 0
      this.nextDoubleBlinkAt = 0
      this.blinkQueued = false
      this.blinkAmount = 0
      return 0
    }
    if (!Number.isFinite(nowMs)) {
      this.blinkAmount = 0
      return 0
    }
    if (this.nextBlinkAt === 0) this.nextBlinkAt = nowMs + PET_BLINK_FIRST_DELAY_MS
    if (this.blinkStartedAt < 0) {
      if (this.nextDoubleBlinkAt > 0 && nowMs >= this.nextDoubleBlinkAt) {
        this.nextDoubleBlinkAt = 0
        this.startBlink(nowMs, false)
      } else if (this.blinkQueued) {
        this.blinkQueued = false
        this.startBlink(nowMs, false)
      } else if (nowMs >= this.nextBlinkAt) {
        this.startBlink(nowMs, true)
      }
    } else {
      // 眨眼进行中：丢弃新的排队请求，避免连续 hover/pat 让眼睑反复重启。
      this.blinkQueued = false
    }
    if (this.blinkStartedAt < 0) {
      this.blinkAmount = 0
      return 0
    }
    const elapsed = nowMs - this.blinkStartedAt
    if (elapsed < 0) {
      // 外部时钟重置：以当前帧重新对齐起点
      this.blinkStartedAt = nowMs
      this.blinkAmount = 0
      return 0
    }
    if (elapsed >= PET_BLINK_DURATION_MS) {
      this.blinkStartedAt = -1
      this.blinkAmount = 0
      return 0
    }
    const amount = blinkClosureAt(elapsed)
    this.blinkAmount = amount
    return amount
  }

  /**
   * 在已变换的本体坐标系内叠加闭眼眼睑：肤色椭圆盖住原睁眼 + 深色下弯睫线。
   * 坐标来自 200×200 单元格测量，按当前 pose 绘制矩形等比换算，随翻转/缩放自动跟随。
   * 采用不透明硬切（低于阈值直接不画、闭眼帧完全盖住原眼睛），不做半透明淡化，
   * 避免透出原眼眶形成“重影/鬼畜”观感。
   */
  private drawBlink(
    ctx: CanvasRenderingContext2D,
    pose: string,
    rect: PetFrameRect,
    visualSize: number,
    amount: number,
  ): void {
    const boxes = PET_BLINK_EYE_BOXES[pose]
    if (!boxes || amount < 0.3) return
    // 眼睑与已取整的精灵本体共用同一目标矩形，避免本体整数对齐、眼睑却差 0.5px 造成眨眼错位。
    const draw = roundPoseDrawRect(computePoseDrawRect({ x: 0, y: 0 }, visualSize, rect))
    const sx = draw.width / Math.max(1, rect.w)
    const sy = draw.height / Math.max(1, rect.h)
    ctx.save()
    for (const box of boxes) {
      const x = draw.left + box.x * sx
      const y = draw.top + box.y * sy
      const w = box.width * sx
      const h = box.height * sy
      ctx.globalAlpha = 1
      ctx.fillStyle = 'rgb(254, 234, 220)'
      ctx.beginPath()
      ctx.ellipse(x + w / 2, y + h / 2, Math.max(0.5, w / 2), Math.max(0.5, h / 2), 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = 'rgb(47, 76, 72)'
      ctx.lineWidth = Math.max(1, 2 * Math.max(sx, sy))
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.ellipse(
        x + w / 2,
        y + h * 0.62,
        Math.max(1, w * 0.43),
        Math.max(0.8, h * 0.26),
        0,
        0.08 * Math.PI,
        0.92 * Math.PI,
      )
      ctx.stroke()
    }
    ctx.restore()
  }

  /** 记录最近一次实际送入 drawImage 的取整矩形与脚底基线（供调试台/单测核对无亚像素跳动）。 */
  private recordLastDraw(
    pose: string,
    patrol: boolean,
    draw: { left: number; top: number; width: number; height: number },
    footBaselineRatio: number,
  ): void {
    this.lastDrawSnapshot = {
      pose,
      patrol,
      left: draw.left,
      top: draw.top,
      width: draw.width,
      height: draw.height,
      footBaselineY: draw.top + footBaselineRatio * draw.height,
      integerAligned: Number.isInteger(draw.left) && Number.isInteger(draw.top)
        && Number.isInteger(draw.width) && Number.isInteger(draw.height),
    }
  }

  private drawPose(
    ctx: CanvasRenderingContext2D,
    pose: string,
    rect: PetFrameRect,
    visualSize: number,
    explicitAnchorOffsetX?: number,
  ): void {
    const patrolFrame = this.patrolReady ? this.patrolFrames.get(pose) : undefined
    if (patrolFrame) {
      const patrolRect: PetFrameRect & { anchorOffsetX?: number } = {
        x: 0,
        y: 0,
        w: XIAOXI_PATROL_CELL_SIZE,
        h: XIAOXI_PATROL_CELL_SIZE,
        anchor: { x: XIAOXI_PATROL_ANCHOR.x, y: SPRITE_FOOT_BASELINE_Y },
        anchorOffsetX: typeof explicitAnchorOffsetX === 'number' && Number.isFinite(explicitAnchorOffsetX)
          ? explicitAnchorOffsetX
          : xiaoXiPatrolAnchorOffsetX(pose),
      }
      // 统一脚底基线 y=189（SPRITE_FOOT_BASELINE_Y=189/200）并取整目标矩形，避免亚像素发虚与上下跳动。
      const patrolDraw = roundPoseDrawRect(computePoseDrawRect({ x: 0, y: 0 }, visualSize, patrolRect))
      ctx.drawImage(patrolFrame, patrolDraw.left, patrolDraw.top, patrolDraw.width, patrolDraw.height)
      this.recordLastDraw(pose, true, patrolDraw, SPRITE_FOOT_BASELINE_Y)
      return
    }
    const waveIndex = xiaoXiWavePoseIndex(pose)
    if (waveIndex !== null) {
      const waveFrame = this.waveFrames[waveIndex]
      if (this.waveReady && waveFrame) {
        const waveDraw = roundPoseDrawRect(computePoseDrawRect({ x: 0, y: 0 }, visualSize, rect))
        ctx.drawImage(waveFrame, waveDraw.left, waveDraw.top, waveDraw.width, waveDraw.height)
        this.recordLastDraw(pose, false, waveDraw, rect.anchor.y)
        return
      }
      // 招手条图缺失时按帧相位回退到同一穿搭图集的 greet / happy_wave 静态姿态，绝不破图。
      const fallbackPose = waveIndex <= 0 || waveIndex >= XIAO_XI_WAVE_FRAME_COUNT - 1 ? 'greet' : 'happy_wave'
      const fallbackRect = PET_FRAME_RECTS[fallbackPose] ?? rect
      this.drawPose(ctx, fallbackPose, fallbackRect, visualSize)
      return
    }
    const draw = roundPoseDrawRect(computePoseDrawRect({ x: 0, y: 0 }, visualSize, rect))
    const source = this.cache.get(pose)
    if (this.atlasReady && source) {
      ctx.drawImage(source, draw.left, draw.top, draw.width, draw.height)
      this.recordLastDraw(pose, false, draw, rect.anchor.y)
      return
    }
    if (this.atlasReady && this.atlas) {
      ctx.drawImage(this.atlas, rect.x, rect.y, rect.w, rect.h, draw.left, draw.top, draw.width, draw.height)
      this.recordLastDraw(pose, false, draw, rect.anchor.y)
      return
    }
    this.drawProgrammaticFallback(ctx, draw.left, draw.top, draw.width, draw.height, pose)
    this.recordLastDraw(pose, false, draw, rect.anchor.y)
  }

  /** 图集不可用时的程序化小析（圆润身体 + 表情），保证不空白。 */
  private drawProgrammaticFallback(ctx: CanvasRenderingContext2D, left: number, top: number, width: number, height: number, pose: string): void {
    const cx = left + width / 2
    const cy = top + height * 0.55
    const r = Math.min(width, height) * 0.34
    ctx.save()
    ctx.fillStyle = 'rgba(31, 112, 89, 0.92)'
    ctx.beginPath()
    ctx.ellipse(cx, cy, r * 0.86, r, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)'
    ctx.beginPath()
    ctx.arc(cx - r * 0.3, cy - r * 0.12, r * 0.12, 0, Math.PI * 2)
    ctx.arc(cx + r * 0.3, cy - r * 0.12, r * 0.12, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
    ctx.lineWidth = Math.max(1.5, r * 0.08)
    ctx.beginPath()
    if (pose.startsWith('sleep')) {
      ctx.arc(cx, cy + r * 0.18, r * 0.16, 0.15 * Math.PI, 0.85 * Math.PI)
    } else {
      ctx.arc(cx, cy + r * 0.12, r * 0.22, 0.12 * Math.PI, 0.88 * Math.PI)
    }
    ctx.stroke()
    // 脚
    ctx.fillStyle = 'rgba(31, 112, 89, 0.92)'
    ctx.beginPath()
    ctx.ellipse(cx - r * 0.36, cy + r * 0.92, r * 0.28, r * 0.16, 0, 0, Math.PI * 2)
    ctx.ellipse(cx + r * 0.36, cy + r * 0.92, r * 0.28, r * 0.16, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  private drawShadow(ctx: CanvasRenderingContext2D, anchor: PetScenePoint, groundY: number, visualSize: number, frame: PetRendererFrame): void {
    // 仅程序化兜底绘制：阴影中心对齐地面基线与本体水平偏移，抓取/下落时随高度缩小变淡。
    const shadowX = anchor.x + frame.motion.offsetX
    const shadowY = groundY
    const altitude = Math.max(0, groundY - (frame.y + frame.motion.offsetY))
    const altitudeFade = Math.max(0.15, 1 - altitude / 520)
    const rx = visualSize * 0.28 * frame.motion.shadowScale
    const ry = visualSize * 0.062 * frame.motion.shadowScale
    ctx.save()
    ctx.globalAlpha = clamp01(frame.motion.shadowOpacity * altitudeFade)
    const gradient = ctx.createRadialGradient(shadowX, shadowY, 0, shadowX, shadowY, Math.max(1, rx))
    gradient.addColorStop(0, 'rgba(16, 48, 42, 0.55)')
    gradient.addColorStop(0.55, 'rgba(16, 48, 42, 0.26)')
    gradient.addColorStop(1, 'rgba(16, 48, 42, 0)')
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.ellipse(shadowX, shadowY, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  private drawGroundMarker(ctx: CanvasRenderingContext2D, frame: PetRendererFrame, groundY: number): void {
    if (!frame.debug) return
    ctx.save()
    ctx.strokeStyle = 'rgba(217, 83, 79, 0.35)'
    ctx.setLineDash([4, 4])
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(Math.max(0, frame.x - 120), groundY + 0.5)
    ctx.lineTo(Math.min(this.cssWidth, frame.x + 120), groundY + 0.5)
    ctx.stroke()
    ctx.restore()
  }

  private quiltPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    const radius = Math.min(r, w / 2, h / 2)
    ctx.beginPath()
    ctx.moveTo(x + radius, y)
    ctx.lineTo(x + w - radius, y)
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
    ctx.lineTo(x + w, y + h - radius)
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
    ctx.lineTo(x + radius, y + h)
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
    ctx.lineTo(x, y + radius)
    ctx.quadraticCurveTo(x, y, x + radius, y)
    ctx.closePath()
  }

  /**
   * 程序化绘制被子/软垫道具。
   * 注意：图集里的 blanket_spread / blanket_take / blanket_wrap 是“角色动作帧”（含完整小析），
   * 直接当道具铺在地上会多画出一个角色；道具层必须用纯形状绘制，绝不能整帧贴图。
   */
  private drawQuilt(
    ctx: CanvasRenderingContext2D,
    at: PetScenePoint,
    width: number,
    height: number,
    alpha: number,
    rotate = 0,
    withShadow = true,
  ): void {
    if (alpha <= 0.01 || width <= 1 || height <= 1) return
    const w = width
    const h = Math.max(3, height)
    const r = Math.min(w, h) * 0.3
    ctx.save()
    ctx.globalAlpha = clamp01(alpha)
    ctx.translate(at.x, at.y)
    if (rotate) ctx.rotate(rotate)
    if (withShadow) {
      ctx.fillStyle = 'rgba(16, 48, 42, 0.16)'
      ctx.beginPath()
      ctx.ellipse(0, 1, w * 0.48, Math.max(1.5, h * 0.2), 0, 0, Math.PI * 2)
      ctx.fill()
    }
    const left = -w / 2
    const top = -h
    this.quiltPath(ctx, left, top, w, h, r)
    const grad = ctx.createLinearGradient(0, top, 0, 0)
    grad.addColorStop(0, '#eaf7ef')
    grad.addColorStop(0.55, '#c2e4d4')
    grad.addColorStop(1, '#9bcfb8')
    ctx.fillStyle = grad
    ctx.fill()
    // 菱格绗缝纹理（裁剪在被子轮廓内）
    ctx.save()
    ctx.clip()
    ctx.strokeStyle = 'rgba(37, 110, 91, 0.22)'
    ctx.lineWidth = Math.max(0.8, w * 0.016)
    const step = Math.max(5, w * 0.16)
    for (let x = left - h; x < left + w + h; x += step) {
      ctx.beginPath()
      ctx.moveTo(x, top)
      ctx.lineTo(x + h, 0)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(x + h, top)
      ctx.lineTo(x, 0)
      ctx.stroke()
    }
    ctx.restore()
    // 白色包边
    ctx.lineWidth = Math.max(1.1, w * 0.055)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)'
    this.quiltPath(ctx, left, top, w, h, r)
    ctx.stroke()
    ctx.restore()
  }

  private drawBlanketBelow(ctx: CanvasRenderingContext2D, frame: PetRendererFrame, visualSize: number): void {
    const blanket = frame.blanket
    if (!blanket.visible || blanket.alpha <= 0) return
    const alpha = clamp01(blanket.alpha)
    if (blanket.mode === 'ground') {
      this.drawQuilt(ctx, { x: blanket.x, y: blanket.y }, visualSize * 0.5, visualSize * 0.19, alpha)
      return
    }
    if (blanket.mode === 'carry') {
      const sway = frame.reducedMotion ? 0 : Math.sin(frame.nowMs / 140) * 0.1
      const dir = frame.facing === 'left' ? 1 : -1
      this.drawQuilt(
        ctx,
        { x: frame.x + dir * visualSize * 0.24, y: frame.y - visualSize * 0.16 },
        visualSize * 0.42,
        visualSize * 0.17,
        alpha,
        sway,
      )
      return
    }
    const p = clamp01(blanket.coverProgress)
    if (blanket.mode === 'throw') {
      const dir = frame.facing === 'left' ? -1 : 1
      const dx = dir * (20 + 84 * p)
      const lift = Math.sin(Math.PI * p) * 16
      this.drawQuilt(
        ctx,
        { x: blanket.x + dx, y: blanket.y + 2 - lift },
        visualSize * 0.52,
        visualSize * 0.2,
        alpha * (1 - 0.25 * p),
        dir * 0.35 * p,
      )
      return
    }
    // cover / sleep：主图集角色帧本身已自带完整蓝色被子与枕头，仅在程序化兜底（!atlasReady）时绘制绿色软垫，
    // 避免绿色方块叠加在蓝色被子精灵下方造成穿模/串色。
    if (!this.atlasReady) {
      this.drawQuilt(
        ctx,
        { x: frame.x, y: frame.y + 2 },
        visualSize * 0.62,
        visualSize * 0.2,
        alpha * (blanket.mode === 'sleep' ? 0.5 : 0.45 + 0.25 * p),
      )
    }
  }

  private drawBlanketAbove(ctx: CanvasRenderingContext2D, frame: PetRendererFrame, visualSize: number): void {
    const blanket = frame.blanket
    if (!blanket.visible || blanket.alpha <= 0) return
    const p = clamp01(blanket.coverProgress)
    if (blanket.mode !== 'cover' && blanket.mode !== 'throw') return
    // 主图集盖被/裹被帧已自带蓝色被子，绝不能再在角色前方叠一层绿色程序化方块遮挡身体与蓝被子。
    if (this.atlasReady && blanket.mode === 'cover') return
    const dir = frame.facing === 'left' ? -1 : 1
    const alpha = clamp01(blanket.alpha) * (blanket.mode === 'throw' ? 0.5 * (1 - p) : 0.42 * (0.4 + 0.6 * p))
    if (alpha <= 0.01) return
    const cx = blanket.mode === 'throw' ? blanket.x + dir * (20 + 84 * p) : frame.x
    const bottomY = blanket.mode === 'throw' ? blanket.y - 4 : frame.y + 2
    const coverH = visualSize * (blanket.mode === 'throw' ? 0.15 : 0.16 + 0.18 * p)
    this.drawQuilt(
      ctx,
      { x: cx, y: bottomY },
      visualSize * 0.54,
      coverH,
      alpha,
      blanket.mode === 'throw' ? dir * 0.35 * p : 0,
      false,
    )
  }

  private drawZzz(ctx: CanvasRenderingContext2D, frame: PetRendererFrame, visualSize: number): void {
    if (!frame.effect?.zzz) return
    const t = (frame.nowMs / 1000) % 3.2
    ctx.save()
    ctx.fillStyle = 'rgba(31, 112, 89, 0.82)'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let i = 0; i < 3; i += 1) {
      const phase = ((t + i * 0.62) % 1.86) / 1.86
      const alpha = Math.sin(phase * Math.PI) * 0.85
      if (alpha <= 0.02) continue
      const x = frame.x + visualSize * (0.2 + 0.1 * i + phase * 0.12)
      const y = frame.y - visualSize * (0.86 + 0.3 * i + phase * 0.38)
      ctx.globalAlpha = alpha
      ctx.font = `600 ${Math.round(10 + i * 3 + phase * 3)}px system-ui, sans-serif`
      ctx.fillText(i === 0 ? 'z' : i === 1 ? 'Zz' : 'Zzz', x, y)
    }
    ctx.restore()
  }

  private drawDust(ctx: CanvasRenderingContext2D, frame: PetRendererFrame, visualSize: number): void {
    const p = frame.effect?.dustProgress
    if (p === null || p === undefined || p <= 0 || p >= 1) return
    ctx.save()
    ctx.fillStyle = 'rgba(120, 138, 132, 0.42)'
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2 + 0.4
      const radius = visualSize * (0.18 + 0.42 * p)
      const alpha = (1 - p) * 0.55
      ctx.globalAlpha = alpha
      ctx.beginPath()
      ctx.arc(frame.x + Math.cos(angle) * radius, frame.y - 3 + Math.sin(angle) * radius * 0.28 - p * 8, 2.2 + (i % 2), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  private drawDebugGuides(ctx: CanvasRenderingContext2D, frame: PetRendererFrame, visualSize: number, groundY: number): void {
    ctx.save()
    ctx.strokeStyle = 'rgba(31, 112, 89, 0.4)'
    ctx.fillStyle = 'rgba(31, 112, 89, 0.65)'
    ctx.setLineDash([3, 3])
    ctx.lineWidth = 1
    // 被子场景目标点
    ctx.beginPath()
    ctx.arc(visualSize * 0.75, groundY - 8, 5, 0, Math.PI * 2)
    ctx.stroke()
    // 锚点
    ctx.setLineDash([])
    ctx.beginPath()
    ctx.arc(frame.x, frame.y, 3, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  /** 释放离屏缓存引用（卸载时调用）。 */
  destroy(): void {
    this.disposed = true
    this.atlasRequest += 1
    this.waveRequest += 1
    this.patrolRequest += 1
    this.cache.clear()
    this.atlasCache.clear()
    this.atlas = null
    this.atlasUrl = null
    this.atlasReady = false
    this.waveFrames = []
    this.waveUrl = null
    this.waveReady = false
    this.patrolFrames = new Map()
    this.patrolUrl = null
    this.patrolReady = false
  }
}
