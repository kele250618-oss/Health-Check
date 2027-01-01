<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { XiaoXiPetApi } from '@/composables/useXiaoXiPet'
import { resolveXiaoXiRigAnchor } from '@/pet/live2d/xiaoxiRigLayout'
import { PET_VISUAL_SIZE } from '@/pet/renderer'
import {
  XIAO_XI_OUTFIT_BASELINE_Y,
  loadXiaoXiOutfits,
  resolveXiaoXiOutfitAnchor,
  resolveXiaoXiOutfitDisplayFrame,
  resolveXiaoXiOutfitFramePosWithFallback,
  resolveXiaoXiOutfitLiftSway,
  resolveXiaoXiOutfitPackId,
  type LoadedXiaoXiOutfits,
  type LoadedXiaoXiOutfit,
} from '@/config/xiaoxiOutfits'
import { clampPetDeltaMs } from '@/pet/PetAnimationFSM'
import {
  XIAO_XI_OUTFIT_SLEEP_SHEETS,
  resolveXiaoXiOutfitSleepProfile,
  XIAO_XI_REST_SLEEP_DRAW_HEIGHT_RATIO,
  XIAO_XI_REST_SLEEP_SHEET,
  XIAO_XI_REST_SLEEP_TIMING,
  XIAO_XI_REVIEW_SLEEP_TIMING,
  XiaoXiSleepAnimator,
  loadXiaoXiSleepSheet,
  resolveXiaoXiSleepDrawRect,
  resolveXiaoXiSleepFrameCell,
  resolveXiaoXiSleepRequested,
  resolveXiaoXiSleepSheetRoute,
  type LoadedXiaoXiSleepSheet,
  type XiaoXiSleepSheetConfig,
  type XiaoXiSleepSheetRoute,
} from '@/config/xiaoxiSleep'
import {
  XIAO_XI_SPORT_RELAX_FRAME_COUNT,
  XIAO_XI_SPORT_RELAX_SHEET,
  XiaoXiSportRelaxAnimator,
  loadXiaoXiSportRelaxSheet,
  resolveBottlePlacementStep,
  resolveXiaoXiSportRelaxFrameCell,
  resolveXiaoXiSportRelaxMotion,
  resolveXiaoXiSportRelaxRequested,
  type LoadedXiaoXiSportRelaxSheet,
} from '@/config/xiaoxiSportRelax'
import { actionFrame as sampleFrame, loadAction, type Action } from '@/pet/actions'
import {
  XIAO_XI_ACTION_LIBRARY,
  resolveXiaoXiActionFrameCalibration,
  resolveXiaoXiActionTransitionMs,
  resolveXiaoXiHeadpatVisualHeightRatio,
  type XiaoXiActionFlowConfig,
} from '@/config/xiaoxiActionFlow'
import {
  drawXiaoXiActionFrame,
  loadXiaoXiActionImages,
  resolveLoadedXiaoXiActionImage,
  type LoadedXiaoXiActionImages,
} from '@/pet/xiaoxiActionRenderer'
import {
  XIAO_XI_OUTFIT_ACTION_FRAME_COUNTS,
  resolveXiaoXiFixedActionSource,
  type XiaoXiOutfitActionKind,
} from '@/pet/xiaoxiOutfitActionFx'
import { drawXiaoXiOutfitActionFrame } from '@/pet/xiaoxiOutfitActionRenderer'

const props = withDefaults(defineProps<{ pet: XiaoXiPetApi; drawerOpen?: boolean }>(), {
  drawerOpen: false,
})

const canvasRef = ref<HTMLCanvasElement | null>(null)

// 休息装专属的 4×2 固定动作条图（wave/cheer/analyze，336×378 格）。仅当当前穿搭为休息装时才允许绘制；
// 四套穿搭的 wave 均使用 characters/xiaoxi/actions 下各自 8 帧变体；其余动作按装备匹配或走当前穿搭程序化姿态。
let outfitPack: LoadedXiaoXiOutfits | null = null
// 行动流库精灵图（/characters/xiaoxi/actions：neutral_wave_4f / happy_4f / angry_pout_4f / sad_4f，336×756×4 横向切片）。
let actionImages: LoadedXiaoXiActionImages | null = null
// 睡觉模式雪碧图与两段式状态机（纯时间驱动，rAF 内用钳制 dt 推进，不创建独立定时器）：
// - sport（及未命中专属睡姿图的默认回退）：16 帧 4×4 雪碧图，enter 0..11 → loop 12..15；
// - rest：旧版 8 帧 4×2 休息装雪碧图；
// - review（含 study）：学习服 20 帧 5×4 雪碧图，enter 0..16 @240ms → loop 17..19 @720ms → wake 从当前帧 @100ms 回落；
// - training：不绑定雪碧图，继续走当前穿搭程序化睡姿（沿用旧 8 帧时序）。
const sleepSheets = new Map<XiaoXiSleepSheetRoute, LoadedXiaoXiSleepSheet>()
const sleepAnimator = new XiaoXiSleepAnimator()
const restSleepAnimator = new XiaoXiSleepAnimator(XIAO_XI_REST_SLEEP_TIMING)
const reviewSleepAnimator = new XiaoXiSleepAnimator(XIAO_XI_REVIEW_SLEEP_TIMING)
const sleepSheetLoads = new Set<Exclude<XiaoXiSleepSheetRoute, 'procedural'>>()
let lastSleepPackId: string | null = null
const relaxSheets = new Map<string, LoadedXiaoXiSportRelaxSheet>()
const sportRelaxAnimator = new XiaoXiSportRelaxAnimator()
/** 本轮运动休闲是否已发起自动结束（防止 activityMode/framePreset 尚未回流时重复清模式）。 */
let sportRelaxFinishHandled = false
const sheets = new Map<Action, HTMLImageElement>()
let previousAction: Action | undefined
let elapsed = 0

// 行动流帧间重心阻尼（消除触边/切帧式左右抽搐）：逐帧校准的 anchorOffsetX 在相邻帧间按 rAF dt 做指数平滑，
// 垂直基线 anchorOffsetY 始终立即锁定（不漂移）；动作首帧/切换动作时直接对齐目标，保证 idle↔wave 零错位。
const ACTION_ANCHOR_SMOOTH_TAU_MS = 38
let actionSpriteKey = ''
let actionSpriteLastFrame = -1
let actionSpriteSmoothX = 0
let actionSpriteLastDrawTs = 0

function resetActionSpriteSmoothing(): void {
  actionSpriteKey = ''
  actionSpriteLastFrame = -1
  actionSpriteSmoothX = 0
  actionSpriteLastDrawTs = 0
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

// 右键选预设前可能已经触发同名悬停动作，显式选择必须从第 0 帧开始。
watch(() => props.pet.framePreset.value, () => {
  previousAction = undefined
  elapsed = 0
}, { flush: 'sync' })

// 换装后睡眠素材路由随之切换（sport 16 帧 / review 20 帧 / rest 8 帧 / training 程序化）：清空三套睡眠动画器与呼吸时钟，
// 避免沿用上一套穿搭的帧序或中途相位。
watch(() => props.pet.outfit?.value, () => {
  headpatActive = false
  headpatElapsedMs = 0
  sleepAnimator.reset()
  restSleepAnimator.reset()
  reviewSleepAnimator.reset()
  sleepMotionClockMs = 0
})

let raf = 0
let loopStarted = false
let disposed = false
let mounted = false
/** 页面可见性（暂停 rAF，回到前台重置 lastFrameTs 后恢复，避免累计时间过长跳帧）。 */
const pageHidden = ref(typeof document !== 'undefined' ? document.hidden : false)
/** 视口/DPR 只在 resize 时读取一次并缓存，rAF 热路径不再反复读取 window.inner* / devicePixelRatio。 */
let viewportWidth = 1
let viewportHeight = 1
let viewportDpr = 1
/** 可见画布复用的 2D 上下文（仅按 canvas 元素身份校验，避免每帧重复 getContext）。 */
let rigCtx: CanvasRenderingContext2D | null = null

function resize() {
  const el = canvasRef.value
  if (!el) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = window.innerWidth || 1
  const h = window.innerHeight || 1
  viewportWidth = w
  viewportHeight = h
  viewportDpr = dpr
  if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
    el.width = Math.round(w * dpr)
    el.height = Math.round(h * dpr)
    el.style.width = `${w}px`
    el.style.height = `${h}px`
  }
}

interface OutfitSpriteRenderOptions {
  /** 拎起悬空：按 manifest 顶部抓取锚点绘制（与地面底部锚点不混用），不画贴地阴影。 */
  lifted?: boolean
  /** 命中框高度（px）：用于把顶部抓取点换算到与地面帧一致的单元格顶部位置，抓起瞬间不跳位。 */
  boxHeight?: number
  /** 悬停闭眼帧的轻缓左右晃动（px / 弧度）。 */
  swayOffsetX?: number
  swayRotation?: number
  /** 围绕脚底锚点的统一等比微缩放（不与非等比 scaleY 混用；用于 wave 入场缓冲的轻微呼吸）。 */
  uniformScale?: number
}

/**
 * 绘制 4 套穿搭精灵帧：
 * - 地面状态（待机/行走/掉头/休息/睡眠）：底部中心锚点（基线 y=189/200），画布脚底与命中框底边重合，
 *   scaleY 仅用于静态待机帧绕脚底原点的轻微呼吸；
 * - 拎起状态（lifted）：顶部抓取锚点（manifest anchors.lifted = {0.5, 0.14}），绕抓取点绘制并叠加悬停轻晃。
 */
function drawOutfitSprite(
  ctx: CanvasRenderingContext2D,
  outfit: LoadedXiaoXiOutfit,
  frameKey: string,
  x: number,
  y: number,
  visualSize: number,
  scaleY = 1,
  render: OutfitSpriteRenderOptions = {},
): boolean {
  const pos = resolveXiaoXiOutfitFramePosWithFallback(outfit.manifest, frameKey)
  if (!pos) return false
  const { cellWidth, cellHeight, baselineY } = outfit.manifest
  const drawSize = visualSize
  const baselineRatio = (baselineY > 0 ? baselineY : XIAO_XI_OUTFIT_BASELINE_Y) / cellHeight

  if (render.lifted) {
    const liftedAnchor = resolveXiaoXiOutfitAnchor(outfit.manifest, 'lifted')
    const boxHeight = typeof render.boxHeight === 'number' && Number.isFinite(render.boxHeight)
      ? render.boxHeight
      : drawSize * 0.75
    // 地面帧单元格顶部 = y - drawSize * baselineRatio；拎起时把顶部抓取锚点对齐到同一位置（随后随命中框移动），
    // 因此抓起瞬间不产生竖向跳位，拖拽/下落时整只角色跟随命中框。
    const cellTopY = y - drawSize * baselineRatio
    const grabX = x + (render.swayOffsetX ?? 0)
    const grabY = cellTopY + drawSize * liftedAnchor.y
    ctx.save()
    ctx.translate(grabX, grabY)
    if (render.swayRotation) ctx.rotate(render.swayRotation)
    ctx.drawImage(
      outfit.image,
      pos.col * cellWidth,
      pos.row * cellHeight,
      cellWidth,
      cellHeight,
      -drawSize * liftedAnchor.x,
      -drawSize * liftedAnchor.y,
      drawSize,
      drawSize,
    )
    ctx.restore()
    return true
  }

  // 贴地柔和阴影：精灵帧不带阴影，与脚底锚点同心，避免角色悬浮感。
  ctx.save()
  ctx.fillStyle = 'rgba(20, 60, 56, 0.16)'
  ctx.beginPath()
  ctx.ellipse(x, y - 2, visualSize * 0.21, visualSize * 0.03, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  ctx.save()
  ctx.translate(x, y)
  const uniformScale = typeof render.uniformScale === 'number' && Number.isFinite(render.uniformScale) && render.uniformScale > 0
    ? render.uniformScale
    : 1
  if (uniformScale !== 1) ctx.scale(uniformScale, uniformScale)
  if (scaleY !== 1) ctx.scale(1, scaleY)
  ctx.drawImage(
    outfit.image,
    pos.col * cellWidth,
    pos.row * cellHeight,
    cellWidth,
    cellHeight,
    -drawSize / 2,
    -drawSize * baselineRatio,
    drawSize,
    drawSize,
  )
  ctx.restore()
  return true
}

let sleepMotionClockMs = 0

/** 按穿搭路由动态加载对应睡眠雪碧图（幂等；失败时释放标记，换装/下次进入可重试）。 */
function ensureSleepSheetLoaded(route: Exclude<XiaoXiSleepSheetRoute, 'procedural'>): void {
  if (sleepSheetLoads.has(route)) return
  sleepSheetLoads.add(route)
  void loadXiaoXiSleepSheet(XIAO_XI_OUTFIT_SLEEP_SHEETS[route]).then((loaded) => {
    if (disposed || !loaded) {
      if (!disposed) sleepSheetLoads.delete(route)
      return
    }
    sleepSheets.set(route, loaded)
    ensureRenderLoop()
  })
}

interface SleepFrameMotion {
  elapsedMs: number
  breathingClockMs: number
  sleeping: boolean
  reducedMotion?: boolean
}

/**
 * 绘制睡觉模式雪碧图单帧（运动装 16 帧 4×4 / 学习服 20 帧 5×4 / 休息装 8 帧 4×2 共用）：
 * - 严格按当前配置单格（运动装/休息装 336×378、学习服 224×224）切片绘制，禁止跨格采样/非等比拉伸；
 * - 锚点 { x: 0.5, y: 1.0 }，底部中心基线 baselineY/cellHeight 对齐 `footY`（与穿搭精灵图同一站位）；
 * - 每帧绘制前复位 globalAlpha=1 / globalCompositeOperation='source-over'，坐标/尺寸取整，切帧无残影/无抖动；
 * - 呼吸/缓入仅围绕脚底锚点做单一等比缩放（reducedMotion 下归 1）；学习服 20 帧自带完整动态，关闭额外缩放避免缩放跳变。
 */
function drawSleepFrame(
  ctx: CanvasRenderingContext2D,
  sheet: LoadedXiaoXiSleepSheet,
  config: XiaoXiSleepSheetConfig,
  heightRatio: number,
  frameIndex: number,
  x: number,
  y: number,
  visualSize: number,
  motion?: SleepFrameMotion,
): void {
  const cell = resolveXiaoXiSleepFrameCell(frameIndex, config)
  const rect = resolveXiaoXiSleepDrawRect(x, y, visualSize, { sheet: config, heightRatio })
  const baselineRatio = (config.frameBaselines?.[cell.index] ?? config.baselineY) / config.cellHeight

  ctx.save()
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = 'rgba(20, 60, 56, 0.16)'
  ctx.beginPath()
  ctx.ellipse(x, y - 2, visualSize * 0.21, visualSize * 0.03, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  const still = Boolean(motion?.reducedMotion)
  const elapsed = motion ? Math.max(0, motion.elapsedMs) : 0
  const settleT = still ? 1 : Math.max(0, Math.min(1, elapsed / 180))
  const settle = 1 - Math.pow(1 - settleT, 3)
  const breathPhase = motion && motion.sleeping && !still
    ? (1 - Math.cos((motion.breathingClockMs / 2400) * Math.PI * 2)) * 0.5
    : 0
  // 单一等比缩放：底部中心锚点不位移，角色不拉伸变形；学习服 20 帧素材自带呼吸/翻身，不再叠加缩放。
  const syntheticMotion = config.syntheticMotion !== false
  const uniformScale = syntheticMotion
    ? (0.985 + 0.015 * settle) * (1 + 0.008 * breathPhase)
    : 1

  ctx.save()
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.translate(x, y)
  ctx.scale(uniformScale, uniformScale)
  ctx.drawImage(
    sheet.image,
    cell.sx,
    cell.sy,
    config.cellWidth,
    config.cellHeight,
    -rect.width / 2,
    -rect.height * baselineRatio,
    rect.width,
    rect.height,
  )
  ctx.restore()
}

/** 休息装专属 4×2 动作条图单帧（与睡觉图同规格 336×378）绘制，并复位 alpha/composite 防止切帧残影。 */
function drawLegacyRestSheetFrame(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  frameIndex: number,
  x: number,
  y: number,
  visualSize: number,
): void {
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  drawSleepFrame(
    ctx,
    { image, url: image.src },
    XIAO_XI_REST_SLEEP_SHEET,
    XIAO_XI_REST_SLEEP_DRAW_HEIGHT_RATIO,
    ((frameIndex % 8) + 8) % 8,
    x,
    y,
    visualSize,
  )
}

/**
 * 将动作流进度或帧号映射到目标雪碧图帧号（例如 4 帧行动流映射到 8 帧休息装条图）。
 * 优先使用连续 progress（0..1），避免整数映射 `round(i / 4 * 8)` 跳过奇数帧导致 4 帧抽帧卡顿。
 */
function mapActionFrameIndex(
  frameIndex: number,
  sourceFrames: number,
  targetFrames: number,
  progress?: number,
): number {
  if (targetFrames <= 1) return 0
  if (typeof progress === 'number' && Number.isFinite(progress)) {
    const clampedProgress = Math.max(0, Math.min(0.999999, progress))
    return Math.floor(clampedProgress * targetFrames)
  }
  if (sourceFrames <= 1) return 0
  const clamped = Math.max(0, Math.min(sourceFrames - 1, Math.trunc(frameIndex)))
  return Math.min(targetFrames - 1, Math.floor((clamped / sourceFrames) * targetFrames))
}

function drawOutfitAction(
  ctx: CanvasRenderingContext2D,
  outfit: LoadedXiaoXiOutfit | null,
  kind: XiaoXiOutfitActionKind,
  frameIndex: number,
  frameCount: number,
  x: number,
  y: number,
  visualSize: number,
  progress?: number,
): boolean {
  if (!outfit) return false
  return drawXiaoXiOutfitActionFrame(ctx, outfit, {
    x,
    y,
    visualSize,
    kind,
    frameIndex,
    frameCount,
    progress,
    reducedMotion: Boolean(props.pet.reducedMotion?.value),
  })
}

/**
 * wave 入场过渡缓冲层：先绘制当前穿搭同源 idle_1（100% 对齐安静陪伴的基线/重心），
 * 叠加围绕脚底锚点的统一等比微呼吸（1 → 1.012 → 1，reducedMotion 关闭），停留 90–120ms 后再切行动流图集。
 */
function drawWaveEntryBuffer(
  ctx: CanvasRenderingContext2D,
  outfit: LoadedXiaoXiOutfit | null,
  transitionFrameKey: string,
  x: number,
  y: number,
  visualSize: number,
  progress: number,
  reducedMotion: boolean,
): boolean {
  if (!outfit) return false
  resetActionSpriteSmoothing()
  const uniformScale = reducedMotion ? 1 : 1 + 0.012 * Math.sin(Math.PI * clamp01(progress))
  return drawOutfitSprite(ctx, outfit, transitionFrameKey || 'idle_1', x, y, visualSize, 1, { uniformScale })
}

interface CalibratedActionSpriteInput {
  ctx: CanvasRenderingContext2D
  image: CanvasImageSource
  action: XiaoXiActionFlowConfig
  frameIndex: number
  /** 剔除入场过渡后的有效动作播放时间（ms），用于 L2/L3 极轻呼吸相位。 */
  elapsedMs: number
  x: number
  y: number
  visualSize: number
  canvasPixelWidth: number
  canvasPixelHeight: number
  dpr: number
  packId: string
  reducedMotion: boolean
  dtMs: number
  nowMs: number
}

/** 统一行动流片绘制：逐帧基准校准 + 帧间 X 轴重心阻尼 + 脚底基线即时锁定 + 无 alpha 交叉淡化。 */
function drawCalibratedActionSprite(input: CalibratedActionSpriteInput): void {
  const target = resolveXiaoXiActionFrameCalibration(input.action, input.frameIndex, input.packId)
  const key = `${input.action.id}:${input.packId}`
  const stale = actionSpriteKey !== key
    || actionSpriteLastFrame < 0
    || input.frameIndex <= 0
    || input.frameIndex < actionSpriteLastFrame
    || input.nowMs - actionSpriteLastDrawTs > 260
  if (stale) {
    actionSpriteSmoothX = target.anchorOffsetX
  } else {
    const alpha = 1 - Math.exp(-Math.max(0, input.dtMs) / ACTION_ANCHOR_SMOOTH_TAU_MS)
    actionSpriteSmoothX += (target.anchorOffsetX - actionSpriteSmoothX) * alpha
  }
  actionSpriteKey = key
  actionSpriteLastFrame = input.frameIndex
  actionSpriteLastDrawTs = input.nowMs
  // L2/L3 极轻呼吸：统一等比缩放围绕脚底锚点（底部像素不位移，不非等比拉伸；reducedMotion 下为 1）。
  const breathScale = input.reducedMotion
    ? 1
    : 1 + 0.003 * Math.sin((Math.max(0, input.elapsedMs) / 1000) * Math.PI * 2 * 1.6)
  drawXiaoXiActionFrame(input.ctx, {
    image: input.image,
    action: input.action,
    frameIndex: input.frameIndex,
    anchor: { x: input.x, y: input.y },
    visualSize: input.visualSize,
    canvasPixelWidth: input.canvasPixelWidth,
    canvasPixelHeight: input.canvasPixelHeight,
    dpr: input.dpr,
    outfitId: input.packId,
    calibrationOverride: {
      anchorOffsetX: actionSpriteSmoothX,
      anchorOffsetY: target.anchorOffsetY,
    },
    uniformScale: breathScale,
    reducedMotion: input.reducedMotion,
    // 可见渲染层 drawFrame 已按 DPR 物理像素完成整幅 clearRect 与状态复位，这里不再重复全屏清屏。
    clearBeforeDraw: false,
  })
}

function drawSportRelaxShadow(ctx: CanvasRenderingContext2D, x: number, y: number, visualSize: number): void {
  ctx.save()
  ctx.fillStyle = 'rgba(20, 60, 56, 0.16)'
  ctx.beginPath()
  ctx.ellipse(x, y - 2, visualSize * 0.21, visualSize * 0.03, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/**
 * 绘制运动休闲 8 帧干净关键帧动画：
 * - 每帧直接取干净关键帧（不使用 RIFE 补间，杜绝水瓶/手部黑块与穿模残影）；
 * - 帧内叠加 60fps 呼吸/落脚缓动/侧倾余摆（围绕脚底锚点），由 rAF 每帧连续绘制；
 * - 仍保持全不透明单层绘制，不做 alpha 交叉淡化，避免叠影与半透明白影。
 */
// 放瓶原画各行的鞋底并非等距，按实际基线取样，避免相邻行漏入。
let placement: HTMLImageElement | null = null
const placementBaseline = { sport: 313, training: 620, review: 928, rest: 1236 }
const placementCenter = [164, 486, 795, 1101]

function drawSportRelaxFrame(
  ctx: CanvasRenderingContext2D,
  sheet: LoadedXiaoXiSportRelaxSheet,
  animator: XiaoXiSportRelaxAnimator,
  x: number,
  y: number,
  visualSize: number,
): void {
  const frameIndex = animator.frameIndex
  if (frameIndex === null) return
  const cell = resolveXiaoXiSportRelaxFrameCell(frameIndex)
  const motion = resolveXiaoXiSportRelaxMotion(
    frameIndex,
    animator.frameElapsedMs,
    animator.frameDurationMs,
    visualSize,
  )
  const size = Number.isFinite(visualSize) ? Math.max(1, visualSize) : 1
  const height = Math.max(1, Math.round(size * ((176 / 200) * (XIAO_XI_SPORT_RELAX_SHEET.cellHeight / 340))))
  const width = Math.max(1, Math.round((height * XIAO_XI_SPORT_RELAX_SHEET.cellWidth) / XIAO_XI_SPORT_RELAX_SHEET.cellHeight))
  const baselineOffset = height * (XIAO_XI_SPORT_RELAX_SHEET.baselineY / XIAO_XI_SPORT_RELAX_SHEET.cellHeight)

  drawSportRelaxShadow(ctx, x, y, visualSize)
  ctx.save()
  const ratio = sheet.image.width / XIAO_XI_SPORT_RELAX_SHEET.width
  const still = props.pet.reducedMotion?.value
  const unit = width / 336
  const step = resolveBottlePlacementStep(frameIndex, animator.frameElapsedMs)
  if (placement && step !== null) {
    const id = resolveXiaoXiOutfitPackId(props.pet.outfit?.value)
    const bottom = placementBaseline[id]
    const scale = visualSize * 0.88 / 300
    ctx.drawImage(placement, placementCenter[step] - 125, bottom - 303, 250, 305,
      x - 125 * scale, y - 303 * scale, 250 * scale, 305 * scale)
    ctx.restore()
    return
  }
  // 按双脚中心校正侧倾帧，脚底保持贴地。水杯从第 5 格起独立绘制。
  const footX = [165, 165, 165, 165, 166, 181, 151, 164][frameIndex]
  ctx.translate(x + (168 - footX) * unit, y)
  if (!still) {
    ctx.rotate(motion.rotation)
    ctx.scale(motion.scaleX, motion.scaleY)
  }
  if (frameIndex >= 4) {
    // 沿鞋和瓶身之间的透明间隙裁出道具，保留上方手臂。
    const cut = [217, 237, 207, 216][frameIndex - 4]
    ctx.beginPath()
    ctx.rect(-width / 2, -baselineOffset, width, height)
    ctx.rect((cut - 168) * unit, -baselineOffset + 292 * height / 378, (336 - cut) * unit, 86 * height / 378)
    ctx.clip('evenodd')
  }
  ctx.drawImage(
    sheet.image,
    cell.sx * ratio,
    cell.sy * ratio,
    336 * ratio,
    378 * ratio,
    -width / 2,
    -baselineOffset,
    width,
    height,
  )
  ctx.restore()
  if (frameIndex >= 4) {
    ctx.save()
    if (!still && frameIndex === 7) ctx.globalAlpha = Math.min(1, Math.max(0, (animator.frameDurationMs - animator.frameElapsedMs) / 180))
    ctx.drawImage(sheet.image, 218 * ratio, 670 * ratio, 48 * ratio, 86 * ratio,
      x - 103 * unit, y - 78 * height / 378, 48 * unit, 86 * height / 378)
    ctx.restore()
  }
}

/** 悬停轻晃相位时钟（按钳制后的 dt 累加，掉帧/后台切回不跳相位）。 */
let lastFrameTs = 0
let swayClockMs = 0
let lastLiftFrameKey = ''

function drawFrame(nowMs: number) {
  raf = 0
  if (disposed) return
  // 抽屉打开 / 收起为侧边箭头 / 隐藏 / 后台标签页：不进入绘制热路径，直接挂起 rAF 并只清屏一次。
  if (!canAnimate()) {
    suspendRenderLoop()
    return
  }

  const el = canvasRef.value
  if (!el) {
    loopStarted = false
    return
  }
  // 缓存 2D 上下文（画布元素在组件生命周期内不变），避免每帧 getContext 查找；尺寸变化由 resize() 处理。
  if (!rigCtx || rigCtx.canvas !== el) rigCtx = el.getContext('2d')
  const ctx = rigCtx
  if (!ctx) {
    loopStarted = false
    return
  }
  raf = requestAnimationFrame(drawFrame)

  const dpr = viewportDpr
  // 每帧整幅物理像素清屏（不依赖当前 transform），并显式复位 globalAlpha / globalCompositeOperation / 阴影 / filter，
  // 避免上一帧或上一图层的半透明/混合状态残留造成重影。
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, el.width, el.height)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.shadowBlur = 0
  ctx.shadowColor = 'rgba(0, 0, 0, 0)'
  ctx.filter = 'none'
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  // 所有状态统一使用 ≤50ms 的钳制 dt：后台切回/掉帧后单步最多推进 50ms，不跨多帧、不跳位移、不跳帧。
  const rawDeltaMs = lastFrameTs ? Math.max(0, nowMs - lastFrameTs) : 0
  const dtMs = Math.min(rawDeltaMs, 50)
  const actionDtMs = dtMs
  lastFrameTs = nowMs

  const scale = Number(props.pet.scale.value) || 1
  const visualSize = PET_VISUAL_SIZE * scale
  const boxSize = props.pet.size.value
  const visual = props.pet.visualPosition.value
  const isDragging = Boolean(props.pet.dragging?.value)
  const lifted = Boolean(props.pet.lifted?.value)
  const liftFalling = Boolean(props.pet.liftFalling?.value)

  // 唯一位置事实源：巡逻实时左缘取 Walker 写入的 canvasMotion.patrolX，其余取 visualPosition；
  // 水平中心 = 命中框中心，脚底 = 命中框底边。绝不在此处自行推进坐标或回写 patrolX。
  const anchor = resolveXiaoXiRigAnchor({
    visualX: visual.x,
    visualY: visual.y,
    boxWidth: boxSize.width,
    boxHeight: boxSize.height,
    patrolX: props.pet.canvasMotion?.patrolX,
    patrolMode: Boolean(props.pet.patrolMode?.value),
    dragging: isDragging,
    edgeTab: Boolean(props.pet.edgeTab.value),
    hidden: Boolean(props.pet.hidden.value),
    viewportWidth,
    viewportHeight,
  })
  if (!anchor.visible) return
  const x = anchor.centerX
  const y = anchor.footY
  const packId = resolveXiaoXiOutfitPackId(props.pet.outfit?.value)
  const outfit = outfitPack?.outfits[packId] ?? null
  const reducedMotion = Boolean(props.pet.reducedMotion?.value)

  // 行动流库：状态机时钟由可见渲染层驱动（内部钳制单帧 dt ≤50ms，切后台回来不跳帧）。
  // 拎起或拖拽期间不推进时钟，避免行动流在后台空转消耗导致松手跳帧。
  // 服装一致优先：仅当固定动作素材与当前穿搭完全匹配时才直接用固定图——
  //   wave → 四套穿搭各自 8 帧变体（characters/xiaoxi/actions/wave_{sport,training,review,rest}_8f.png）；
  //   sport/rest 的其它固定动作按各自素材；training / review 的其它动作回退当前穿搭程序化姿态。
  const actionFrame = !lifted && !liftFalling && !isDragging && props.pet.tickActionFlow ? props.pet.tickActionFlow(dtMs) : null
  if (isDragging || lifted || liftFalling || actionFrame?.actionId ||
      props.pet.activityMode?.value === 'leisure' || props.pet.activityMode?.value === 'rest') {
    headpatActive = false
    headpatElapsedMs = 0
  }
  if (actionFrame && actionFrame.actionId) {
    const actionKind = actionFrame.actionId as XiaoXiOutfitActionKind
    const flow: XiaoXiActionFlowConfig = XIAO_XI_ACTION_LIBRARY[actionFrame.actionId] as XiaoXiActionFlowConfig
    const transitionMs = resolveXiaoXiActionTransitionMs(flow)
    // 入场过渡缓冲（idle → wave）：先画当前穿搭同源 idle_1 110ms，避免站姿直接跳到抬手高点。
    if (
      flow?.transitionIn
      && transitionMs > 0
      && actionFrame.phase === 'transition'
      && !reducedMotion
      && (flow.transitionIn.source ?? 'outfit') === 'outfit'
      && outfit
    ) {
      const progress = transitionMs > 0 ? actionFrame.elapsedMs / transitionMs : 1
      if (drawWaveEntryBuffer(ctx, outfit, flow.transitionIn.frameKey, x, y, visualSize, progress, reducedMotion)) return
    }
    const fixedSource = resolveXiaoXiFixedActionSource(packId, actionKind)
    if (fixedSource?.type === 'actionSprite') {
      const sprite = XIAO_XI_ACTION_LIBRARY[fixedSource.spriteId] as XiaoXiActionFlowConfig
      // wave 必须命中当前穿搭专属变体；缺失时回退当前穿搭程序化姿态，绝不回退到其他服装的基础图。
      const actionImage = fixedSource.spriteId === 'wave'
        ? actionImages?.outfitImages?.wave?.[packId] ?? null
        : resolveLoadedXiaoXiActionImage(actionImages, fixedSource.spriteId, packId)
      if (sprite && actionImage) {
        const actionElapsed = Math.max(0, actionFrame.elapsedMs - transitionMs)
        const isTransitionPhase = transitionMs > 0 && actionFrame.phase === 'transition'
        drawCalibratedActionSprite({
          ctx,
          image: actionImage,
          action: sprite,
          frameIndex: reducedMotion || isTransitionPhase ? 0 : actionFrame.frameIndex,
          elapsedMs: reducedMotion || isTransitionPhase ? 0 : actionElapsed,
          x,
          y,
          visualSize,
          canvasPixelWidth: el.width,
          canvasPixelHeight: el.height,
          dpr,
          packId,
          reducedMotion,
          dtMs,
          nowMs,
        })
        return
      }
    } else if (fixedSource?.type === 'legacySheet') {
      const restSheetImage = sheets.get(fixedSource.sheet as Action)
      if (restSheetImage) {
        resetActionSpriteSmoothing()
        const frameIndex = mapActionFrameIndex(
          actionFrame.frameIndex,
          flow?.frameCount ?? 4,
          fixedSource.frameCount,
          actionFrame.progress,
        )
        drawLegacyRestSheetFrame(ctx, restSheetImage, frameIndex, x, y, visualSize)
        return
      }
    }
    resetActionSpriteSmoothing()
    if (drawOutfitAction(ctx, outfit, actionKind, actionFrame.frameIndex, flow?.frameCount ?? 4, x, y, visualSize, actionFrame.progress)) return
  }

  const isResting = props.pet.activityMode?.value === 'rest'
  const isSleeping = props.pet.state?.value === 'sleep'
  const sleepRequested = resolveXiaoXiSleepRequested({
    activityMode: props.pet.activityMode?.value,
    petState: props.pet.state?.value,
    framePreset: props.pet.framePreset?.value,
  })
  // 步态只认 WalkController：巡逻暂停（悬停/拖拽/拎起/菜单/抽屉/停步/休息/睡眠）时状态不是 walk，精灵必须原地站立。
  const walking = !sleepRequested && !isDragging && !lifted && props.pet.patrolState?.value === 'walk'
  const turning = Boolean(props.pet.turnPause?.value) || props.pet.patrolState?.value === 'turn'
  const facing = props.pet.direction?.value < 0 ? -1 : 1

  // 睡觉模式两段式动画（状态机完全由本渲染循环的钳制 dt ≤50ms 推进，不创建独立定时器）：
  // - sport（及未命中专属睡姿图的默认回退）：16 帧 4×4，enter 0→…→11 @250ms → loop 12→13→14→15 @700ms；
  // - rest：旧版 8 帧 4×2 休息装雪碧图；
  // - review（含 study）：学习服 20 帧 5×4，enter 0→…→16 @240ms → loop 17→18→19 @720ms；
  // - training：专属 8 帧图集（沿用旧 8 帧时序）。
  // 退出时 sport/rest 从当前 enter 帧（或最后 enter 帧）逆序回落到首帧；学习服从当前实际帧平稳回落至 0（每帧 100ms）。
  // 换装时重置全部睡眠状态机并动态加载新图集，防止旧穿搭相位/帧号越界套到新图集；
  // 拎起/拖拽/行走/转身期间同时硬重置三套状态机，保留拖拽/坠落/运动放松/reducedMotion 优先级。
  const sleepRoute = resolveXiaoXiSleepSheetRoute(packId)
  if (lastSleepPackId !== packId) {
    lastSleepPackId = packId
    sleepAnimator.reset()
    restSleepAnimator.reset()
    reviewSleepAnimator.reset()
    sleepMotionClockMs = 0
    if (sleepRoute !== 'procedural') ensureSleepSheetLoaded(sleepRoute)
  }
  const activeSleepAnimator = sleepRoute === 'review'
    ? reviewSleepAnimator
    : sleepRoute === 'sport'
      ? sleepAnimator
      : restSleepAnimator
  const profile = resolveXiaoXiOutfitSleepProfile(packId)
  const activeSleepSheet = sleepSheets.get(sleepRoute)
  const activeSleepConfig = profile?.sheet ?? XIAO_XI_REST_SLEEP_SHEET
  const activeSleepHeightRatio = profile?.drawHeightRatio ?? XIAO_XI_REST_SLEEP_DRAW_HEIGHT_RATIO
  if (isDragging || lifted || liftFalling || walking || turning) {
    sleepAnimator.reset()
    restSleepAnimator.reset()
    reviewSleepAnimator.reset()
    sleepMotionClockMs = 0
  } else if (sleepRequested) {
    activeSleepAnimator.activate()
    const sleepFrame = activeSleepAnimator.advance(dtMs)
    if (activeSleepAnimator.currentPhase !== 'idle' && activeSleepAnimator.currentPhase !== 'wake') {
      sleepMotionClockMs += dtMs
    }
    if (sleepFrame !== null) {
      const sleepMotion: SleepFrameMotion = {
        elapsedMs: activeSleepAnimator.frameElapsedMs,
        breathingClockMs: sleepMotionClockMs,
        sleeping: activeSleepAnimator.currentPhase === 'loop',
        reducedMotion,
      }
      if (activeSleepSheet) {
        drawSleepFrame(ctx, activeSleepSheet, activeSleepConfig, activeSleepHeightRatio, sleepFrame, x, y, visualSize, sleepMotion)
        return
      }
      if (drawOutfitAction(ctx, outfit, 'sleep', sleepFrame, XIAO_XI_OUTFIT_ACTION_FRAME_COUNTS.sleep, x, y, visualSize)) return
    }
  } else {
    activeSleepAnimator.deactivate()
    const wakeFrame = activeSleepAnimator.advance(dtMs)
    if (wakeFrame !== null) {
      // 唤醒过渡只在当前穿搭对应的固定睡眠图（sport 16 帧 / review 学习服 20 帧 / rest 8 帧）或当前穿搭程序化睡眠中择一，绝不跨穿搭套用。
      if (activeSleepSheet) {
        drawSleepFrame(ctx, activeSleepSheet, activeSleepConfig, activeSleepHeightRatio, wakeFrame, x, y, visualSize, {
          elapsedMs: activeSleepAnimator.frameElapsedMs,
          breathingClockMs: sleepMotionClockMs,
          sleeping: false,
          reducedMotion,
        })
        return
      }
      if (drawOutfitAction(ctx, outfit, 'sleep', Math.min(wakeFrame, 4), XIAO_XI_OUTFIT_ACTION_FRAME_COUNTS.sleep, x, y, visualSize)) return
    } else {
      sleepMotionClockMs = 0
    }
  }

  const sportRelaxRequested = resolveXiaoXiSportRelaxRequested({
    activityMode: props.pet.activityMode?.value,
    framePreset: props.pet.framePreset?.value,
    sleeping: sleepRequested,
  })
  if (isDragging || lifted || liftFalling || walking || turning || !sportRelaxRequested) {
    sportRelaxAnimator.reset()
    sportRelaxFinishHandled = false
  } else {
    sportRelaxAnimator.activate()
    const frame = sportRelaxAnimator.advance(actionDtMs)
    if (frame !== null) {
      // 喝水→拉伸使用 8 帧干净关键帧雪碧图（4×2）＋渲染层 60fps 连续微动，彻底弃用 RIFE 补间穿模帧；
      const sportRelaxSheet = relaxSheets.get(packId)
      if (sportRelaxSheet) {
        drawSportRelaxFrame(ctx, sportRelaxSheet, sportRelaxAnimator, x, y, visualSize)
        return
      }
      const progress = Math.min(
        1,
        (frame + Math.min(1, sportRelaxAnimator.frameElapsedMs / Math.max(1, sportRelaxAnimator.frameDurationMs))) / XIAO_XI_SPORT_RELAX_FRAME_COUNT,
      )
      const fallbackFrame = Math.min(XIAO_XI_OUTFIT_ACTION_FRAME_COUNTS.relax - 1, Math.floor(progress * XIAO_XI_OUTFIT_ACTION_FRAME_COUNTS.relax))
      if (drawOutfitAction(ctx, outfit, 'relax', fallbackFrame, XIAO_XI_OUTFIT_ACTION_FRAME_COUNTS.relax, x, y, visualSize, progress)) return
    }
    // 运动休闲只播一轮（8 帧，合计 5600ms）：播完自动退出 leisure 模式 / sport_relax 预设，回到待机或散步，
    // 不再无限循环；本轮结束请求只发一次，等响应式状态回流后由上面的 reset 分支清理。
    if (sportRelaxAnimator.isFinished && !sportRelaxFinishHandled) {
      sportRelaxFinishHandled = true
      if (props.pet.activityMode?.value === 'leisure') {
        props.pet.setActivityMode?.(null, { silent: true })
      }
      if (props.pet.framePreset?.value === 'sport_relax') {
        props.pet.setFramePreset?.('auto', { silent: true })
      }
    }
  }

  // 原有巡逻（含驻留、转身）、手动休闲及睡眠始终由各自的动画器接管。
  // 显式固定帧预设中，安静陪伴/专注分析保持永久循环；
  // 招手和元气应援只播放一轮 8 帧后回到跟随状态；跟随状态下的自动微动作（悬停/情绪 wave/cheer）只播一次。
  // 散步预设由 WalkController 驱动，不在这里占帧。
  // 服装一致性路由（唯一事实源）：
  //   sport → 固定行动流精灵图（仅运动装）；rest → 4×2 休息装整段图（仅休息装）；
  //   training / review → 除 wave 外走当前穿搭程序化交互动作；固定图缺失时一律回退当前穿搭，绝不跨穿搭套用。
  if (headpatActive) {
    if (isDragging || lifted || liftFalling || sleepRequested || sportRelaxRequested) {
      headpatActive = false
      headpatElapsedMs = 0
    } else {
      const hpSheet = headpatSheets.get(packId)
      if (!hpSheet && headpatElapsedMs < 500 && outfit) {
        headpatElapsedMs += dtMs
        drawOutfitSprite(ctx, outfit, 'idle_1', x, y, visualSize)
        return
      }
      if (hpSheet && headpatElapsedMs < HEADPAT_DURATION_MS) {
        previousAction = undefined
        elapsed = 0
        const hpFrame = reducedMotion
          ? 0
          : Math.min(HEADPAT_FRAME_COUNT - 1, Math.floor((headpatElapsedMs / 1000) * HEADPAT_FPS))
        headpatElapsedMs += dtMs
        drawHeadpatFrame(ctx, hpSheet, hpFrame, x, y, visualSize, resolveXiaoXiHeadpatVisualHeightRatio(packId))
        return
      }
      headpatActive = false
      headpatElapsedMs = 0
    }
  }
  const selected = props.pet.action?.value
  const selectedActionKind: XiaoXiOutfitActionKind | null =
    selected === 'wave'
      ? 'wave'
      : selected === 'cheer'
        ? 'cheer'
        : selected === 'analyze'
          ? 'focus'
          : selected === 'sport_relax'
            ? 'relax'
            : selected === 'sleep'
              ? 'sleep'
              : null
  const preset = props.pet.framePreset.value
  const presetLoop = preset !== 'auto' && preset !== 'walking' && preset !== 'cheer' && preset !== 'wave'
  const legacyActionEligible = presetLoop || (selected !== 'idle' && !walking && !turning)
  if (selectedActionKind && legacyActionEligible && !isDragging &&
      !lifted && !liftFalling && !sleepRequested && !sportRelaxRequested) {
    // wave 入场素材未就绪时冻结动作时钟并保持当前穿搭 idle_1 静态占位：
    // 避免图集异步加载/解码耗时吃掉 110ms 过渡缓冲甚至跳过 f0/f1 起始帧。
    if (selected === 'wave' && (!outfit || !actionImages)) {
      previousAction = undefined
      elapsed = 0
      resetActionSpriteSmoothing()
      if (outfit) drawOutfitSprite(ctx, outfit, 'idle_1', x, y, visualSize, 1, { uniformScale: 1 })
      return
    }
    elapsed = previousAction === selected ? elapsed + dtMs : 0
    previousAction = selected
    const waveFlow: XiaoXiActionFlowConfig | null = selected === 'wave'
      ? (XIAO_XI_ACTION_LIBRARY.wave as XiaoXiActionFlowConfig)
      : null
    const waveTransitionMs = waveFlow && !reducedMotion ? resolveXiaoXiActionTransitionMs(waveFlow) : 0
    // 显式预设 / 自动悬停的 wave 同样接入 1 帧过渡缓冲：先画当前穿搭同源 idle_1 110ms，再起播 8 帧招手。
    if (
      waveFlow?.transitionIn
      && waveTransitionMs > 0
      && !reducedMotion
      && elapsed < waveTransitionMs
      && (waveFlow.transitionIn.source ?? 'outfit') === 'outfit'
      && outfit
    ) {
      const progress = waveTransitionMs > 0 ? elapsed / waveTransitionMs : 1
      if (drawWaveEntryBuffer(ctx, outfit, waveFlow.transitionIn.frameKey, x, y, visualSize, progress, reducedMotion)) return
    }
    const activeElapsed = selected === 'wave' ? Math.max(0, elapsed - waveTransitionMs) : elapsed
    const index = sampleFrame(selected, activeElapsed, { loop: presetLoop })
    if (index === null) {
      // 单次动作结束，恢复跟随状态。
      props.pet.finishOneShot(selected)
      previousAction = undefined
      elapsed = 0
      resetActionSpriteSmoothing()
    } else {
      const drawIndex = reducedMotion ? 0 : index
      const fixedSource = selected === 'sport_relax' || selected === 'sleep'
        ? null
        : resolveXiaoXiFixedActionSource(packId, selectedActionKind)
      if (fixedSource?.type === 'actionSprite') {
        const sprite = XIAO_XI_ACTION_LIBRARY[fixedSource.spriteId] as XiaoXiActionFlowConfig
        const actionImage = fixedSource.spriteId === 'wave'
          ? actionImages?.outfitImages?.wave?.[packId] ?? null
          : resolveLoadedXiaoXiActionImage(actionImages, fixedSource.spriteId, packId)
        if (sprite && actionImage) {
          drawCalibratedActionSprite({
            ctx,
            image: actionImage,
            action: sprite,
            frameIndex: drawIndex,
            elapsedMs: reducedMotion ? 0 : activeElapsed,
            x,
            y,
            visualSize,
            canvasPixelWidth: el.width,
            canvasPixelHeight: el.height,
            dpr,
            packId,
            reducedMotion,
            dtMs,
            nowMs,
          })
          return
        }
      } else if (fixedSource?.type === 'legacySheet') {
        resetActionSpriteSmoothing()
        const restSheetImage = sheets.get(fixedSource.sheet as Action)
        if (restSheetImage) {
          drawLegacyRestSheetFrame(ctx, restSheetImage, drawIndex, x, y, visualSize)
          return
        }
      } else if (selected === 'sleep' && activeSleepSheet) {
        // 跟随状态下的自动打盹（非休息模式）：按当前穿搭路由到对应睡眠雪碧图（sport 16 帧 / rest 8 帧）。
        resetActionSpriteSmoothing()
        const presetSleepFrame = mapActionFrameIndex(
          drawIndex,
          XIAO_XI_OUTFIT_ACTION_FRAME_COUNTS.sleep,
          activeSleepConfig.frameCount,
          (drawIndex + 0.5) / XIAO_XI_OUTFIT_ACTION_FRAME_COUNTS.sleep,
        )
        drawSleepFrame(ctx, activeSleepSheet, activeSleepConfig, activeSleepHeightRatio, presetSleepFrame, x, y, visualSize, {
          elapsedMs: 0,
          breathingClockMs: 0,
          sleeping: false,
          reducedMotion,
        })
        return
      }
      resetActionSpriteSmoothing()
      drawOutfitAction(ctx, outfit, selectedActionKind, drawIndex, XIAO_XI_OUTFIT_ACTION_FRAME_COUNTS[selectedActionKind], x, y, visualSize)
      return
    }
  } else {
    previousAction = undefined
    elapsed = 0
    resetActionSpriteSmoothing()
  }

  // 4 套穿搭精灵图是唯一视觉来源：待机 / 行走 / 掉头 / 拎起 / 休息 / 睡眠全部取当前穿搭帧。
  // 换装只切换绘制的 outfit 贴图，不触碰巡逻状态 / 位置 / 朝向 / 拎起帧进度，实现无感换装。
  if (!outfit) return

  const display = resolveXiaoXiOutfitDisplayFrame({
    turning,
    walkFrameKey: props.pet.walkFrameKey?.value ?? '',
    walking,
    direction: facing,
    // 行走帧相位只认真实位移：12.5px/帧（100px/s ÷ 8fps），减速/起步自动随步速变慢，不滑步不闪帧。
    walkDistancePx: props.pet.patrolDistanceAccumulated?.value,
    walkElapsedMs: props.pet.walkElapsedMs?.value,
    walkFps: outfit.manifest.animations?.walk_r?.fps ?? outfit.manifest.fps?.walk,
    // 拎起悬空优先于行走/掉头/拖拽兜底：帧索引只由指针层 liftFrameKey 决定，与位移/朝向解耦。
    lifted,
    liftFrameKey: props.pet.liftFrameKey?.value,
    liftedFalling: liftFalling,
    dragging: isDragging,
    resting: isResting,
    sleeping: isSleeping,
    nowMs,
    idleFps: outfit.manifest.fps?.idle ?? (outfit.staticIdle ? 3 : 3.5),
    idleFrames: outfit.manifest.animations?.idle?.frames?.length ?? 4,
    staticIdle: outfit.staticIdle,
    // 四套穿搭的待机自然眨眼与呼吸节奏都按穿搭 id 种子独立调度（睁眼 idle_1 + 偶发短闭眼 idle_3）。
    outfitId: packId,
  })

  if (display.frameKey !== lastLiftFrameKey) {
    if (display.frameKey === 'lifted_4') swayClockMs = 0
    lastLiftFrameKey = display.frameKey
  }
  const sway = display.lifted && display.sway && !liftFalling
    ? resolveXiaoXiOutfitLiftSway(swayClockMs, Boolean(props.pet.reducedMotion?.value))
    : { offsetXRatio: 0, rotation: 0 }
  if (display.lifted) swayClockMs += dtMs
  else swayClockMs = 0

  drawOutfitSprite(ctx, outfit, display.frameKey, x, y, visualSize, display.scaleY, {
    lifted: display.lifted,
    boxHeight: boxSize.height,
    swayOffsetX: sway.offsetXRatio * visualSize,
    swayRotation: sway.rotation,
  })
}

/** 当前是否应继续可见画布 rAF：抽屉/收起为侧边箭头/隐藏/后台标签页期间完全停止绘制。 */
function canAnimate(): boolean {
  return mounted
    && !disposed
    && !props.drawerOpen
    && !props.pet.edgeTab.value
    && !props.pet.hidden.value
    && !pageHidden.value
}

/** 只清一次画布（挂起 rAF 时用），保持与逐帧绘制相同的 DPR 物理像素清屏与状态复位。 */
function clearCanvasSurface(): void {
  const el = canvasRef.value
  if (!el) return
  if (!rigCtx || rigCtx.canvas !== el) rigCtx = el.getContext('2d')
  const ctx = rigCtx
  if (!ctx) return
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, el.width, el.height)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.shadowBlur = 0
  ctx.shadowColor = 'rgba(0, 0, 0, 0)'
  ctx.filter = 'none'
}

/** 挂起可见画布：取消 rAF、清空一次画布并重置时间基准，恢复时不会累计时间跳帧。 */
function suspendRenderLoop(): void {
  if (raf) {
    cancelAnimationFrame(raf)
    raf = 0
  }
  loopStarted = false
  lastFrameTs = 0
  swayClockMs = 0
  lastLiftFrameKey = ''
  clearCanvasSurface()
}

function syncRenderLoop(): void {
  if (!canAnimate()) {
    suspendRenderLoop()
    return
  }
  ensureRenderLoop()
}

function onVisibilityChange(): void {
  pageHidden.value = typeof document !== 'undefined' ? Boolean(document.hidden) : false
  if (!pageHidden.value) {
    // 回到前台时重新读取一次视口/DPR（例如页面在后台期间窗口被移动/缩放），并重置时间基准。
    resize()
    lastFrameTs = 0
    swayClockMs = 0
    lastLiftFrameKey = ''
  }
  syncRenderLoop()
}

function ensureRenderLoop(): void {
  if (disposed || loopStarted || !canAnimate()) return
  loopStarted = true
  raf = requestAnimationFrame(drawFrame)
}

// 抽屉打开 / 收起为侧边箭头 / 隐藏 / 页面可见性变化：立即停止或恢复 rAF（非动画状态不再每帧空转清屏）。
watch(
  () => [props.drawerOpen, props.pet.edgeTab.value, props.pet.hidden.value, pageHidden.value] as const,
  () => syncRenderLoop(),
)

// 16 帧透明底摸摸头雪碧图（3072×448，192×448/帧，8 fps，播完一轮 2s 自动回到待机/巡逻）
const HEADPAT_FRAME_W = 192
const HEADPAT_FRAME_H = 448
const HEADPAT_FRAME_COUNT = 16
const HEADPAT_FPS = 8
const HEADPAT_DURATION_MS = (HEADPAT_FRAME_COUNT / HEADPAT_FPS) * 1000
const headpatSheets = new Map<string, HTMLImageElement>()
let headpatElapsedMs = 0
let headpatActive = false

function drawHeadpatFrame(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  frameIndex: number,
  x: number,
  y: number,
  visualSize: number,
  visualHeightRatio = 1,
): void {
  const sx = (frameIndex % HEADPAT_FRAME_COUNT) * HEADPAT_FRAME_W
  // 绘制高度 = visualSize × visualHeightRatio：补偿摸摸头素材站立帧内容占比（316–317/448），
  // 使可见站立身高与 idle（0.88 × visualSize）完全一致；宽高共用同一 scale，等比不变形。
  const safeRatio = Number.isFinite(visualHeightRatio) && visualHeightRatio > 0 ? visualHeightRatio : 1
  const scale = (visualSize * safeRatio) / HEADPAT_FRAME_H
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  // 贴地柔和阴影：与 idle/walk/wave/sleep/relax 保持一致，避免切入摸摸头时阴影闪断。
  ctx.save()
  ctx.fillStyle = 'rgba(20, 60, 56, 0.16)'
  ctx.beginPath()
  ctx.ellipse(x, y - 2, visualSize * 0.21, visualSize * 0.03, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.drawImage(
    image,
    sx,
    0,
    HEADPAT_FRAME_W,
    HEADPAT_FRAME_H,
    -HEADPAT_FRAME_W / 2,
    -HEADPAT_FRAME_H,
    HEADPAT_FRAME_W,
    HEADPAT_FRAME_H,
  )
  ctx.restore()
}

watch(
  () => props.pet.blinkSignal?.value,
  (next, prev) => {
    if (next == null || next === prev) return
    headpatElapsedMs = 0
    headpatActive = true
    ensureRenderLoop()
  },
)

watch(
  () => props.pet.action?.value,
  (next) => {
    if (next && next !== 'idle') {
      headpatActive = false
      headpatElapsedMs = 0
    }
  },
)

// 仅预取当前穿搭，避免三张高清图与首屏待机图同时争用解码线程。
function prepareRelaxSheet() {
  const id = resolveXiaoXiOutfitPackId(props.pet.outfit?.value)
  if (relaxSheets.has(id)) return
  void loadXiaoXiSportRelaxSheet(id).then(loaded => {
    if (disposed || !loaded) return
    relaxSheets.set(id, loaded)
    ensureRenderLoop()
  })
}

watch(() => props.pet.outfit?.value, prepareRelaxSheet)
onMounted(() => {
  mounted = true
  pageHidden.value = typeof document !== 'undefined' ? Boolean(document.hidden) : false
  document.addEventListener('visibilitychange', onVisibilityChange)
  sportRelaxAnimator.reset()
  if (import.meta.env.MODE !== 'test') {
    // 仅预取休息装专属的 4×2 固定动作图（wave/cheer/analyze），且仅在当前穿搭为 rest 时允许绘制。
    // 旧 /pet/wave/<pack>/wave-strip 条图已废弃（training/review/rest 为旧款服装，不能代表当前穿搭）。
    for (const action of ['wave', 'cheer', 'analyze'] as Action[]) {
      void loadAction(action).then(image => {
        if (disposed) return
        sheets.set(action, image)
        ensureRenderLoop()
      }).catch(() => console.warn('小析动作图加载失败', action))
    }
    const baseUrl = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '')
    const bottle = new Image()
    bottle.onload = () => {
      if (!disposed && bottle.naturalWidth === 1263 && bottle.naturalHeight === 1245) placement = bottle
    }
    bottle.src = baseUrl + '/assets/relax/place.png'
    const expectedHpWidth = HEADPAT_FRAME_W * HEADPAT_FRAME_COUNT
    for (const outfit of ['sport', 'training', 'review', 'rest']) {
      const hpImg = new Image()
      hpImg.decoding = 'async'
      hpImg.crossOrigin = 'anonymous'
      hpImg.onload = () => {
        if (disposed) return
        if (hpImg.naturalWidth !== expectedHpWidth || hpImg.naturalHeight !== HEADPAT_FRAME_H) return
        headpatSheets.set(outfit, hpImg)
        if (headpatActive && resolveXiaoXiOutfitPackId(props.pet.outfit?.value) === outfit) headpatElapsedMs = 0
        ensureRenderLoop()
      }
      hpImg.src = `${baseUrl}/characters/xiaoxi/headpats/headpat_${outfit}.png`
    }
  }
  resize()
  window.addEventListener('resize', resize)

  // 异步预取 4 套穿搭清单与精灵图（唯一视觉来源；未就绪时画布保持清空，不回退其他服装；MODE=test 时跳过）。
  void loadXiaoXiOutfits().then((pack) => {
    if (disposed || !pack) return
    outfitPack = pack
    prepareRelaxSheet()
    ensureRenderLoop()
  })
  // 行动流库精灵图独立预取：未就绪时行动流请求继续计时，视觉回退既有穿搭帧，不阻塞、不破图。
  void loadXiaoXiActionImages().then((loaded) => {
    if (disposed || !loaded) return
    actionImages = loaded
    ensureRenderLoop()
  })
  // 睡觉模式雪碧图独立预取（运动装 16 帧 4×4 + 学习服 20 帧 5×4 + 休息装旧版 8 帧 4×2）：
  // 各图按穿搭路由动态切换；未就绪时仅回退当前穿搭程序化睡姿，不阻塞其他动作状态、不跨穿搭套用。
  sleepAnimator.reset()
  restSleepAnimator.reset()
  reviewSleepAnimator.reset()
  lastSleepPackId = null
  ensureSleepSheetLoaded('sport')
  ensureSleepSheetLoaded('review')
  ensureSleepSheetLoaded('rest')
  syncRenderLoop()
})

onBeforeUnmount(() => {
  disposed = true
  mounted = false
  loopStarted = false
  lastFrameTs = 0
  swayClockMs = 0
  lastLiftFrameKey = ''
  headpatActive = false
  headpatElapsedMs = 0
  headpatSheets.clear()
  sleepAnimator.reset()
  restSleepAnimator.reset()
  reviewSleepAnimator.reset()
  sleepMotionClockMs = 0
  lastSleepPackId = null
  cancelAnimationFrame(raf)
  raf = 0
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('resize', resize)
  outfitPack = null
  actionImages = null
  sportRelaxAnimator.reset()
  sportRelaxFinishHandled = false
  placement = null
  relaxSheets.clear()
  sheets.clear()
  sleepSheets.clear()
  sleepSheetLoads.clear()
  rigCtx = null
})
</script>

<template>
  <canvas
    ref="canvasRef"
    class="xiaoxi-rig-canvas"
    data-testid="xiaoxi-rig-canvas"
    aria-hidden="true"
  />
</template>

<style scoped>
.xiaoxi-rig-canvas {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 41;
}
</style>
