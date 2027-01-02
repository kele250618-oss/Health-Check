<script setup lang="ts">
import { drawGaitProp, drawSportRunProfile } from '@/pet/xiaoxiGaitProps'
import { prepareWardrobeLayer, type WardrobeLayer } from '@/pet/xiaoxiWardrobe'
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
  resolveXiaoXiOutfitLiftSwayRelease,
  resolveXiaoXiOutfitPackId,
  XIAO_XI_OUTFIT_LIFT_SWAY_RELEASE_MS,
  type LoadedXiaoXiOutfits,
  type LoadedXiaoXiOutfit,
  type XiaoXiOutfitLiftSway,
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
  XIAO_XI_REMIND,
  XIAO_XI_REMIND_V2_FEET,
  XIAO_XI_WAVE_WITH_EDGES,
  XIAO_XI_WAVE_TRANSITION,
  waveTransitionFrame,
  resolveXiaoXiActionDurationMs,
  resolveXiaoXiActionFrameRect,
  resolveXiaoXiActionFrameIndex,
  resolveXiaoXiActionFrameCalibration,
  resolveXiaoXiActionTransitionMs,
  resolveXiaoXiActionVariant,
  resolveXiaoXiHeadpatVisualHeightRatio,
  getXiaoXiStageAtlas,
  resolveXiaoXiStageAtlasClipPlayback,
  resolveXiaoXiStageAtlasFrameRect,
  resolveXiaoXiStageGaitAtlas,
  resolveXiaoXiStageStartStopAtlas,
  resolveXiaoXiStageAtlasClip,
  resolveXiaoXiStartStopClipId,
  type XiaoXiActionFlowConfig,
  type XiaoXiStageAtlasConfig,
} from '@/config/xiaoxiActionFlow'
import {
  drawXiaoXiActionFrame,
  loadOutfitActionSheet,
  prepareTrainingWave,
  loadXiaoXiActionImages,
  resolveLoadedXiaoXiActionImageForAction,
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
let trainingWave: CanvasImageSource | undefined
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
/** 拎起→松手收尾：记录最后一帧悬停晃动并缓动回正（150ms），不瞬间清零。 */
let liftSwayReleaseActive = false
let liftSwayReleaseElapsedMs = 0
let liftSwayReleaseFrom: XiaoXiOutfitLiftSway = { offsetXRatio: 0, rotation: 0 }

// 行动流帧间重心阻尼（消除触边/切帧式左右抽搐）：逐帧校准的 anchorOffsetX 在相邻帧间按 rAF dt 做指数平滑，
// 垂直基线 anchorOffsetY 始终立即锁定（不漂移）；动作首帧/切换动作时直接对齐目标，保证 idle↔wave 零错位。
// 8fps 招手每帧 125ms：τ=80ms 时单帧收敛约 79%，重心过渡跨帧可见；原 τ=38ms 单帧收敛约 96%，缓动几乎不可感知。
const ACTION_ANCHOR_SMOOTH_TAU_MS = 80
let actionSpriteKey = ''
// 仅在一轮开始时决定过渡图和帧序，迟到的图从下一轮生效。
let waveEdgesReady = false
let waveWardrobeReady = false
let reminderLayer: CanvasImageSource | undefined
let lastReminderMs = -1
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
  clearHeadpat()
  liftSwayReleaseActive = false
  liftSwayReleaseElapsedMs = 0
  liftSwayReleaseFrom = { offsetXRatio: 0, rotation: 0 }
  sleepAnimator.reset()
  restSleepAnimator.reset()
  reviewSleepAnimator.reset()
  reminderLayer = undefined
  lastReminderMs = -1
  waveWardrobeReady = false
  sleepMotionClockMs = 0
  // remind / waveTransition 图以穿搭 URL 为键缓存（见 prepareExtraSheets），换装后 packId 直接取新穿搭资源；
  // 这里清空动作计时与重心平滑，避免旧穿搭的 wave 起手/收手 110ms 过渡窗口或旧动作帧延续造成串图。
  previousAction = undefined
  elapsed = 0
  resetActionSpriteSmoothing()
  resetGaitState()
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
/** 脏矩形清屏：记录上一帧绘制包围盒（物理像素）与需全屏清屏的时机（首帧/尺寸变化/挂起恢复）。 */
interface CanvasDirtyRect { x0: number; y0: number; x1: number; y1: number }
let lastDirtyRectPx: CanvasDirtyRect | null = null
let dirtyFullClearPending = true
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
    // 画布尺寸变化/DPR 变化后旧包围盒失效：下一帧恢复全屏清屏。
    el.width = Math.round(w * dpr)
    el.height = Math.round(h * dpr)
    el.style.width = `${w}px`
    el.style.height = `${h}px`
    lastDirtyRectPx = null
    dirtyFullClearPending = true
  }
}

/** 角色所有可见绘制（含阴影、水杯、摸摸头、侧倾/拎起晃动、放瓶补帧）的保守包围盒（物理像素）。 */
function computeDirtyRectPx(x: number, y: number, visualSize: number, dpr: number, canvasWidth: number, canvasHeight: number): CanvasDirtyRect {
  const pad = 14
  return {
    x0: Math.max(0, Math.floor((x - visualSize * 1.6 - pad) * dpr)),
    y0: Math.max(0, Math.floor((y - visualSize * 1.85 - pad) * dpr)),
    x1: Math.min(canvasWidth, Math.ceil((x + visualSize * 1.6 + pad) * dpr)),
    y1: Math.min(canvasHeight, Math.ceil((y + visualSize * 0.35 + pad) * dpr)),
  }
}

/** 清屏：优先清上一帧+当前帧保守包围盒；首帧/尺寸变化/挂起恢复仍全屏清，避免历史残留。 */
function clearDirtyForFrame(
  el: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  current: CanvasDirtyRect | null,
): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  if (dirtyFullClearPending) {
    ctx.clearRect(0, 0, el.width, el.height)
    dirtyFullClearPending = false
  } else {
    let x0 = Number.POSITIVE_INFINITY
    let y0 = Number.POSITIVE_INFINITY
    let x1 = Number.NEGATIVE_INFINITY
    let y1 = Number.NEGATIVE_INFINITY
    for (const rect of [lastDirtyRectPx, current]) {
      if (!rect) continue
      x0 = Math.min(x0, rect.x0)
      y0 = Math.min(y0, rect.y0)
      x1 = Math.max(x1, rect.x1)
      y1 = Math.max(y1, rect.y1)
    }
    if (Number.isFinite(x0) && x1 > x0 && y1 > y0) {
      ctx.clearRect(Math.floor(x0), Math.floor(y0), Math.ceil(x1 - x0), Math.ceil(y1 - y0))
    }
  }
  lastDirtyRectPx = current
}

interface OutfitSpriteRenderOptions {
  /** 拎起悬空：按 manifest 顶部抓取锚点绘制（与地面底部锚点不混用），不画贴地阴影。 */
  lifted?: boolean
  /** 命中框高度（px）：用于把顶部抓取点换算到与地面帧一致的单元格顶部位置，抓起瞬间不跳位。 */
  boxHeight?: number
  /** 悬停闭眼帧的轻缓左右晃动（px / 弧度）。 */
  swayOffsetX?: number
  swayRotation?: number
  /** 围绕脚底锚点的统一等比微缩放（与待机呼吸分开使用；用于 wave 入场缓冲的轻微呼吸）。 */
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
  // 地面态同样支持小幅晃动收尾（拎起→松手时绕脚底锚点回正，不改变脚底中心）。
  const groundSwayX = typeof render.swayOffsetX === 'number' && Number.isFinite(render.swayOffsetX) ? render.swayOffsetX : 0
  const groundSwayRot = typeof render.swayRotation === 'number' && Number.isFinite(render.swayRotation) ? render.swayRotation : 0
  ctx.translate(x + groundSwayX, y)
  if (groundSwayRot) ctx.rotate(groundSwayRot)
  const uniformScale = typeof render.uniformScale === 'number' && Number.isFinite(render.uniformScale) && render.uniformScale > 0
    ? render.uniformScale
    : 1
  if (uniformScale !== 1) ctx.scale(uniformScale, uniformScale)
  if (scaleY !== 1) ctx.scale(scaleY, scaleY)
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
  const step = /^(walk_[lr]|turn_[lr]2[lr])_([1-5])$/.exec(frameKey)
  if (step && outfit.manifest.frames[frameKey]) {
    drawGaitProp(ctx, outfit, step[1], Number(step[2]) - 1, 0, 0, drawSize, outfit.fixedGait)
  }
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
  /** wake 帧默认不重复 0.985→1 的 settle（回退帧逐帧会重置 frameElapsedMs，避免唤醒时每帧轻微缩一下）。 */
  settle?: boolean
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
  // wake 帧沿用同一帧时钟，但不再每帧重播 settle，避免唤醒回退时出现 1.2% 的逐帧缩放脉冲。
  const settleT = still || motion?.settle === false ? 1 : Math.max(0, Math.min(1, elapsed / 180))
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
type ActionPack = ReturnType<typeof resolveXiaoXiOutfitPackId>

const wardrobeLayers = new Map<WardrobeLayer, CanvasImageSource>()
function beginWave(pack: ActionPack) {
  waveEdgesReady = extraSheets.has(XIAO_XI_WAVE_TRANSITION.outfitSprites[pack])
  waveWardrobeReady = pack === 'sport'
    ? wardrobeLayers.has('sportWave') && wardrobeLayers.has('sportEdge')
    : pack === 'training' && wardrobeLayers.has('trainingEdge')
}

function prepareWardrobe(pack: ActionPack) {
  const reminder = extraSheets.get(XIAO_XI_REMIND.outfitSprites[pack])
  const edge = extraSheets.get(XIAO_XI_WAVE_TRANSITION.outfitSprites[pack])
  if (!reminder || !edge) return
  function cache(key: WardrobeLayer, base: HTMLImageElement, donor: HTMLImageElement) {
    if (!wardrobeLayers.has(key)) wardrobeLayers.set(key, prepareWardrobeLayer(key, base, donor))
  }
  if (pack === 'sport') {
    cache('sportEdge', edge, reminder)
    const wave = actionImages?.outfitImages.wave?.sport
    if (wave) cache('sportWave', wave, reminder)
  } else if (pack === 'training') cache('trainingEdge', edge, reminder)
  else if (pack === 'rest') cache('restReminder', reminder, edge)
}

type ExtraSheet = 'remind' | 'waveTransition'
const extraSheets = new Map<string, HTMLImageElement>()
function prepareExtraSheets() {
  const pack = resolveXiaoXiOutfitPackId(props.pet.outfit?.value)
  for (const sheet of [XIAO_XI_REMIND, XIAO_XI_WAVE_TRANSITION]) {
    const url = sheet.outfitSprites[pack]
    if (extraSheets.has(url)) continue
    void loadOutfitActionSheet(sheet, url).then(image => {
      if (disposed || !image) return
      extraSheets.set(url, image)
      prepareWardrobe(pack)
      ensureRenderLoop()
    })
  }
  prepareStageAtlases(pack)
}
watch(() => props.pet.outfit?.value, prepareExtraSheets)

function drawExtraSheet(ctx: CanvasRenderingContext2D, kind: ExtraSheet, pack: ActionPack,
  index: number, x: number, y: number, size: number): boolean {
  const sheet = kind === 'remind' ? XIAO_XI_REMIND : XIAO_XI_WAVE_TRANSITION
  const image = extraSheets.get(sheet.outfitSprites[pack])
  if (!image) return false
  const { sx, sy, sw, sh, frameIndex } = resolveXiaoXiActionFrameRect(sheet, index)
  const scale = size * sheet.visualHeightRatio / sh
  const restV3 = kind === 'remind' && image.src.includes('remind_rest_v3_')
  const upgraded = kind === 'remind' && (restV3 || image.src.includes('_v2_'))
  const feet = upgraded ? XIAO_XI_REMIND_V2_FEET : XIAO_XI_REMIND
  const center = restV3 ? [168.5,168,168,168,168.5,167.5,168.5,168][frameIndex]
    : (kind === 'remind' ? feet : sheet).footCenters[pack][frameIndex] ?? sw * sheet.anchor.x
  const baseline = restV3 ? 368 : sheet.baselineY - Number(kind === 'remind' && feet.raisedFeet[pack].includes(frameIndex))
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  // 与 idle / walk / wave / sleep / relax / 摸摸头一致的贴地柔和阴影：
  // remind 与 wave 起手/收手过渡直接接管整帧绘制，若不补阴影会在切入/切出的 110ms 窗口内出现阴影闪断。
  ctx.save()
  ctx.fillStyle = 'rgba(20, 60, 56, 0.16)'
  ctx.beginPath()
  ctx.ellipse(x, y - 2, visualSizeSafe(size) * 0.21, visualSizeSafe(size) * 0.03, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  const layer = kind === 'remind'
    ? reminderLayer
    : !waveWardrobeReady ? undefined
    : pack === 'sport' ? wardrobeLayers.get('sportEdge') : pack === 'training' && wardrobeLayers.get('trainingEdge')
  ctx.drawImage(layer || image, sx, sy, sw, sh, x - center * scale, y - baseline * scale, sw * scale, sh * scale)
  if (upgraded && frameIndex === 3) {
    // v2 未烘焙提示符。放在发梢外侧，随人物等比缩放，不覆盖手指。
    ctx.save()
    ctx.translate(x - 119 * scale, y - 248 * scale)
    ctx.rotate(-0.24)
    ctx.lineCap = 'round'
    for (const [width, color] of [[18, '#174b49'], [10, '#a2f3d3']] as const) {
      ctx.strokeStyle = color
      ctx.lineWidth = width * scale
      ctx.beginPath()
      ctx.moveTo(0, -17 * scale)
      ctx.lineTo(0, 3 * scale)
      ctx.moveTo(0, 22 * scale)
      ctx.lineTo(0, 22.1 * scale)
      ctx.stroke()
    }
    ctx.restore()
  }
  return true
}

function visualSizeSafe(size: number): number {
  return Number.isFinite(size) && size > 0 ? size : 1
}

// ============================================================================
// 阶段 4a/4b/5：步态补间 / 转身补间 / 起步停步 / 腾空跑姿（按当前穿搭懒加载并缓存）
// ============================================================================
const stageAtlasImages = new Map<string, HTMLImageElement>()
const stageAtlasLoads = new Set<string>()

function stageAtlasSheetSpec(atlas: XiaoXiStageAtlasConfig) {
  return {
    frameWidth: atlas.cellWidth,
    frameHeight: atlas.cellHeight,
    frameCount: atlas.columns * atlas.rows,
    cols: atlas.columns,
    rows: atlas.rows,
  }
}

function ensureStageAtlasLoaded(atlas: XiaoXiStageAtlasConfig | null): HTMLImageElement | null {
  if (!atlas) return null
  const cached = stageAtlasImages.get(atlas.id)
  if (cached) return cached
  if (!stageAtlasLoads.has(atlas.id)) {
    stageAtlasLoads.add(atlas.id)
    void loadOutfitActionSheet(stageAtlasSheetSpec(atlas), atlas.url).then(image => {
      stageAtlasLoads.delete(atlas.id)
      if (disposed || !image) return
      stageAtlasImages.set(atlas.id, image)
      ensureRenderLoop()
    })
  }
  return null
}

function prepareStageAtlases(pack: ActionPack) {
  // 只在正面起停拍使用同装扮的重心转移动作，侧身步态保持原图集。
  const ids = [
    `start_stop_${pack}_8f`,
    `run_l_${pack}_8f`,
    `run_r_${pack}_8f`,
  ]
  for (const id of ids) ensureStageAtlasLoaded(getXiaoXiStageAtlas(id))
}

/** 阶段图集统一绘制：缩放 = visualSize × displayScale ÷ cellHeight，脚底严格对齐 baselineY，水平居中 anchor.x。 */
function drawStageAtlasFrame(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  atlas: XiaoXiStageAtlasConfig,
  sourceFrameIndex: number,
  x: number,
  y: number,
  size: number,
): boolean {
  const rect = resolveXiaoXiStageAtlasFrameRect(atlas, sourceFrameIndex)
  const scale = visualSizeSafe(size) * atlas.displayScale / atlas.cellHeight
  const drawW = rect.sw * scale
  const drawH = rect.sh * scale
  const left = x - drawW * atlas.anchor.x
  const top = y - atlas.baselineY * scale
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  // 与 idle / walk / wave / sleep / relax / 摸摸头一致的贴地柔和阴影（不烤入 PNG）。
  ctx.save()
  ctx.fillStyle = 'rgba(20, 60, 56, 0.16)'
  ctx.beginPath()
  ctx.ellipse(x, y - 2, visualSizeSafe(size) * 0.21, visualSizeSafe(size) * 0.03, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  const fixed = image instanceof HTMLImageElement && image.src.includes('_fixed_')
  const upgraded = image instanceof HTMLImageElement && image.src.includes('_v2_')
  if (atlas.id === 'run_r_sport_8f' && upgraded && rect.sx !== 0) {
    drawSportRunProfile(ctx, image, rect.sx, rect.sy, left, top, scale)
  } else {
    ctx.drawImage(image, rect.sx, rect.sy, rect.sw, rect.sh, left, top, drawW, drawH)
  }
  const outfit = outfitPack?.outfits[atlas.outfit]
  if (outfit && (atlas.kind === 'run' || atlas.kind === 'start_stop')) {
    const track = atlas.kind === 'run' ? atlas.id.slice(0, 5) : atlas.kind
    // 运动装旧版跑姿的手腕位置不同，不能套用 v2 握点。
    if (outfit.id !== 'sport' || upgraded || fixed) {
      drawGaitProp(ctx, outfit, track, sourceFrameIndex, x, y, size, fixed)
    }
  }
  return true
}

let gaitRunElapsedMs = 0
let gaitRunDirection: 'l' | 'r' | null = null
let gaitLastPack = ''

function resetGaitState(): void {
  gaitRunElapsedMs = 0
  gaitRunDirection = null
  gaitLastPack = ''
}

/** 只推进高速冲刺跑姿时钟；普通散步由 spritesheet_all.png 的 walk_*_1..4 按 walkElapsedMs 驱动。 */
function updateGaitState(
  dtMs: number,
  pack: ActionPack,
  walking: boolean,
  turning: boolean,
  sprinting: boolean,
  direction: 'l' | 'r',
): void {
  const safeDt = Math.max(0, Math.min(50, dtMs))
  if (gaitLastPack !== pack) {
    resetGaitState()
    gaitLastPack = pack
  }
  if (walking && !turning && sprinting) {
    // 奔跑时钟只在高速位移/奔跑态推进；换向或退出奔跑时归零，避免沿用上一方向帧相位。
    if (gaitRunDirection !== direction) {
      gaitRunDirection = direction
      gaitRunElapsedMs = 0
    } else {
      gaitRunElapsedMs += safeDt
    }
  } else {
    gaitRunElapsedMs = 0
    gaitRunDirection = null
  }
}

/**
 * 阶段 5 冲刺跑姿渲染（返回 true 表示已接管本帧角色绘制）：
 * 普通散步、转身与起停一律返回 false，交由调用方使用各穿搭 spritesheet_all.png 中
 * 已生成的完整步态帧（walk_l/r_1..4、turn_*、bump_*）。阶段 4a/4b 的 inbetween/start_stop
 * 图集只有 4 帧补间且朝向/摆臂不构成完整步态周期，接管普通散步会造成脚步与手臂频率
 * 不一致、抽搐与视角跳变；仅保留高速冲刺的 8 帧跑姿图集。
 */
function drawStageGait(
  ctx: CanvasRenderingContext2D,
  pack: ActionPack,
  walking: boolean,
  turning: boolean,
  sprinting: boolean,
  direction: 'l' | 'r',
  x: number,
  y: number,
  visualSize: number,
): boolean {
  if (!sprinting || turning || !walking) return false
  const runAtlas = resolveXiaoXiStageGaitAtlas('run', pack, direction === 'l' ? -1 : 1)
  const runImage = ensureStageAtlasLoaded(runAtlas)
  if (!runAtlas || !runImage) return false
  if (gaitRunDirection !== direction) {
    gaitRunDirection = direction
    gaitRunElapsedMs = 0
  }
  const play = resolveXiaoXiStageAtlasClipPlayback(runAtlas, null, gaitRunElapsedMs)
  return drawStageAtlasFrame(ctx, runImage, runAtlas, play.sourceFrameIndex, x, y, visualSize)
}

function mapActionFrameIndex(
  frameIndex: number,
  sourceFrames: number,
  targetFrames: number,
  progress?: number,
  timing?: XiaoXiActionFlowConfig,
): number {
  if (targetFrames <= 1) return 0
  if (typeof progress === 'number' && Number.isFinite(progress)) {
    const clampedProgress = Math.max(0, Math.min(0.999999, progress))
    if (timing?.frameDurationsMs) {
      return resolveXiaoXiActionFrameIndex(timing, clampedProgress * (resolveXiaoXiActionDurationMs(timing) ?? 0))
    }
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
  // 注意：入场缓冲期间不重置重心平滑；首帧正式精灵（frameIndex=0）才由 stale 分支对齐目标。
  // 原先每帧 resetActionSpriteSmoothing() 会在 actionFlow→selected 交接时抹掉 X 轴阻尼，造成瞬间跳动。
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
  // 贴图索引会倒序回到 F0。阻尼重置只看时间线索引，校准和裁剪才读取贴图索引。
  const sourceIndex = input.action.id === 'wave' && waveEdgesReady && !input.reducedMotion
    ? XIAO_XI_WAVE_WITH_EDGES[input.frameIndex] ?? input.frameIndex
    : input.frameIndex
  const target = resolveXiaoXiActionFrameCalibration(input.action, sourceIndex, input.packId)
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
    image: input.action.id !== 'wave' ? input.image
      : input.packId === 'sport' && waveWardrobeReady ? wardrobeLayers.get('sportWave') ?? input.image
      : input.packId === 'training' ? trainingWave ?? input.image : input.image,
    action: input.action,
    frameIndex: sourceIndex,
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
/** 水杯 overlay 进出淡入淡出时长（第 4 帧淡入，第 7 帧淡出，对称）。 */
const RELAX_BOTTLE_FADE_MS = 180
/**
 * 运动休闲主图 8 帧逐穿搭脚底中心（base 336×378 坐标，alpha>24 底部约 12px 脚部带均值；
 * 第 4–7 帧按主图裁掉右侧水瓶后的可见脚部测量）。
 * 渲染时统一把实测脚底中心对齐到锚点 x，保证左右侧倾帧、放瓶补帧和相邻主帧脚底不横向跳位；
 * 逐穿搭测量是因为运动/训练/学习/休息四套素材的站姿与脚位本身存在差异。
 */
const RELAX_MAIN_FOOT_X: Record<string, readonly number[]> = {
  sport: [165.9, 164.4, 163.9, 163.5, 166.0, 181.4, 150.0, 162.1],
  training: [165.7, 164.5, 163.5, 163.9, 166.8, 180.6, 151.1, 165.0],
  review: [165.9, 164.8, 163.9, 164.1, 167.9, 181.6, 151.3, 164.7],
  rest: [165.7, 165.1, 164.1, 164.8, 164.9, 181.8, 148.5, 164.1],
}
/**
 * 放瓶补帧（place.png，250×305/格）逐穿搭四步脚底中心 x（源像素，与 placementCenter 同一坐标系）。
 * 实测口径：alpha>24，底部约 11 源 px 脚部带均值（排除左侧水瓶像素簇）；绘制时以脚底对齐锚点 x，与主帧共享同一呼吸/侧倾变换。
 */
const RELAX_PLACEMENT_FOOT_X: Record<string, readonly number[]> = {
  sport: [164.6, 486.3, 798.0, 1100.9],
  training: [163.2, 485.6, 798.1, 1101.2],
  review: [164.6, 486.5, 798.2, 1101.5],
  rest: [163.9, 486.6, 798.9, 1102.9],
}

function drawRelaxBottleOverlay(
  ctx: CanvasRenderingContext2D,
  sheet: LoadedXiaoXiSportRelaxSheet,
  x: number,
  y: number,
  unit: number,
  height: number,
  alpha: number,
): void {
  if (!(alpha > 0)) return
  const ratio = sheet.image.width / XIAO_XI_SPORT_RELAX_SHEET.width
  ctx.save()
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha))
  ctx.drawImage(
    sheet.image,
    218 * ratio,
    670 * ratio,
    48 * ratio,
    86 * ratio,
    x - 103 * unit,
    y - (78 * height) / 378,
    48 * unit,
    (86 * height) / 378,
  )
  ctx.restore()
}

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
  const relaxPackId = resolveXiaoXiOutfitPackId(props.pet.outfit?.value)
  const mainFootX = RELAX_MAIN_FOOT_X[relaxPackId] ?? RELAX_MAIN_FOOT_X.sport
  const step = resolveBottlePlacementStep(frameIndex, animator.frameElapsedMs)
  if (placement && step !== null) {
    // 放瓶补帧不再裸画：与相邻主帧共用“脚底对齐锚点 x + 呼吸/侧倾”变换，避免切入切出时横向/姿态跳变。
    const bottom = placementBaseline[relaxPackId as keyof typeof placementBaseline] ?? placementBaseline.sport
    const scale = visualSize * 0.88 / 300
    const placeFoot = RELAX_PLACEMENT_FOOT_X[relaxPackId]?.[step] ?? placementCenter[step]
    const center = placementCenter[step]
    // 主帧与放瓶帧都统一把实测脚底中心对齐到锚点 x，跨帧脚底不横向跳位。
    ctx.translate(x, y)
    if (!still) {
      ctx.rotate(motion.rotation)
      ctx.scale(motion.scaleX, motion.scaleY)
    }
    ctx.drawImage(
      placement,
      center - 125,
      bottom - 303,
      250,
      305,
      -(placeFoot - center + 125) * scale,
      -303 * scale,
      250 * scale,
      305 * scale,
    )
    ctx.restore()
    if (frameIndex === 4) {
      // 第 4 帧前 180ms 正由 place.png 最后一步接管；同时让独立水瓶从 0→1 淡入，
      // 180ms 后主图第 4 帧接管时 alpha 已到 1，与第 7 帧 180ms 淡出对称。
      const fade = still ? 1 : clamp01(animator.frameElapsedMs / RELAX_BOTTLE_FADE_MS)
      drawRelaxBottleOverlay(ctx, sheet, x, y, unit, height, fade)
    }
    return
  }
  // 按各帧实测脚底中心对齐锚点 x（侧倾帧/换帧脚底不横向跳位），脚底保持贴地。水杯从第 5 格起独立绘制。
  ctx.translate(x + (168 - (mainFootX[frameIndex] ?? 168)) * unit, y)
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
    let alpha = 1
    if (!still) {
      if (frameIndex === 4) alpha = clamp01(animator.frameElapsedMs / RELAX_BOTTLE_FADE_MS)
      else if (frameIndex === 7) alpha = clamp01((animator.frameDurationMs - animator.frameElapsedMs) / RELAX_BOTTLE_FADE_MS)
    }
    drawRelaxBottleOverlay(ctx, sheet, x, y, unit, height, alpha)
  }
}

/** 悬停轻晃相位时钟（按钳制后的 dt 累加，掉帧/后台切回不跳相位）。 */
let lastFrameTs = 0
let swayClockMs = 0
let lastLiftFrameKey = ''

/** 统一帧时钟：优先 performance.now()（与 rAF 时间戳同一时间原点），缺失时回退 rAF 回调时间。 */
function resolveFrameNowMs(rAFTimeMs: number): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    const value = performance.now()
    if (Number.isFinite(value)) return value
  }
  return Number.isFinite(rAFTimeMs) ? rAFTimeMs : Date.now()
}

function drawFrame(rAFTimeMs: number) {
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

  // 所有状态统一使用 ≤50ms 的钳制 dt：后台切回/掉帧后单步最多推进 50ms，不跨多帧、不跳位移、不跳帧。
  const nowMs = resolveFrameNowMs(rAFTimeMs)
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
  if (!anchor.visible) {
    // 角色暂时不可见：清掉上一帧包围盒（或按时机全屏清屏），不保留残影。
    clearDirtyForFrame(el, ctx, null)
    return
  }
  const x = anchor.centerX
  const y = anchor.footY
  // 局部清屏：只清上一帧/当前帧角色保守包围盒（含阴影、水杯、摸摸头、侧倾/晃动）；
  // 首帧、尺寸/DPR 变化、挂起恢复仍全屏清屏。随后复位绘制状态，避免上一帧 alpha/composite/阴影/filter 残留。
  clearDirtyForFrame(el, ctx, computeDirtyRectPx(x, y, visualSize, dpr, el.width, el.height))
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.shadowBlur = 0
  ctx.shadowColor = 'rgba(0, 0, 0, 0)'
  ctx.filter = 'none'
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  const packId = resolveXiaoXiOutfitPackId(props.pet.outfit?.value)
  const outfit = outfitPack?.outfits[packId] ?? null
  const reducedMotion = Boolean(props.pet.reducedMotion?.value)

  // 行动流库：状态机时钟由可见渲染层驱动（内部钳制单帧 dt ≤50ms，切后台回来不跳帧）。
  // 拎起或拖拽期间不推进时钟，避免行动流在后台空转消耗导致松手跳帧。
  // 服装一致优先：仅当固定动作素材与当前穿搭完全匹配时才直接用固定图——
  //   wave → 四套穿搭各自 8 帧变体（characters/xiaoxi/actions/wave_{sport,training,review,rest}_8f.png）；
  //   sport/rest 的其它固定动作按各自素材；training / review 的其它动作回退当前穿搭程序化姿态。
  const dragOrLift = isDragging || lifted || liftFalling
  const actionFrame = !dragOrLift && props.pet.tickActionFlow ? props.pet.tickActionFlow(dtMs) : null
  if (dragOrLift || actionFrame?.actionId ||
      props.pet.activityMode?.value === 'leisure' || props.pet.activityMode?.value === 'rest') {
    if (headpatActive) clearHeadpat()
  }
  // 拎起/拖拽打断悬停触发的单次招手：直接标记该次招手已完成，落点后不再从头补播一整轮；
  // 这样松手回正收尾始终完整可见，且“是否补播”不再取决于拖拽途中 mouseleave 是否恰好触发。
  // 显式选择「招手」帧预设时不取消；鼠标离开后重新悬停仍会正常触发新的招手。
  if (dragOrLift && (props.pet.action?.value ?? 'idle') === 'wave' && props.pet.framePreset?.value === 'auto') {
    props.pet.finishOneShot?.('wave')
  }
  if (actionFrame?.actionId !== 'remind') lastReminderMs = -1
  if (actionFrame?.actionId === 'remind') {
    if (lastReminderMs < 0 || actionFrame.elapsedMs < lastReminderMs) {
      reminderLayer = packId === 'rest' ? wardrobeLayers.get('restReminder') : undefined
    }
    lastReminderMs = actionFrame.elapsedMs
    previousAction = undefined
    elapsed = 0
    resetActionSpriteSmoothing()
    const index = mapActionFrameIndex(actionFrame.frameIndex, XIAO_XI_REMIND.frameCount,
      XIAO_XI_REMIND.frameCount, actionFrame.progress, XIAO_XI_REMIND)
    if (!drawExtraSheet(ctx, 'remind', packId, index, x, y, visualSize) && outfit) {
      drawOutfitSprite(ctx, outfit, 'idle_1', x, y, visualSize)
    }
    return
  }
  if (actionFrame && actionFrame.actionId) {
    const actionKind = actionFrame.actionId as XiaoXiOutfitActionKind
    const flow: XiaoXiActionFlowConfig = XIAO_XI_ACTION_LIBRARY[actionFrame.actionId] as XiaoXiActionFlowConfig
    const transitionMs = resolveXiaoXiActionTransitionMs(flow)
    // 行动流与 selectedActionKind 共用同一套 wave/cheer 精灵图与时间线：
    // 若结束瞬间 selected 仍是同一动作（例如悬停/点击触发的 wave/cheer），下一帧直接延续 elapsed 与重心阻尼，
    // 不再从 0 重播入场缓冲/首帧。neutral_wave/happy 等 4 帧旧素材与 selected 不是同一套图，保持独立起播。
    if (actionKind === 'wave' || actionKind === 'cheer') {
      if (actionKind === 'wave' && (previousAction !== 'wave' || actionFrame.elapsedMs < elapsed)) {
        beginWave(packId)
      }
      previousAction = actionKind
      elapsed = actionFrame.elapsedMs
    } else {
      previousAction = undefined
      elapsed = 0
    }
    if (actionKind === 'wave' && !reducedMotion) {
      const edge = waveTransitionFrame(actionFrame.elapsedMs)
      if (waveEdgesReady && edge !== null && drawExtraSheet(ctx, 'waveTransition', packId, edge, x, y, visualSize)) return
    }
    // 过渡图未就绪时保留原待机缓冲。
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
      const baseSprite = XIAO_XI_ACTION_LIBRARY[fixedSource.spriteId] as XiaoXiActionFlowConfig
      // 阶段 2/3 专属图集按当前穿搭覆盖几何/基线；wave 与声明了 outfitVariants 的动作必须命中当前穿搭变体，
      // 缺失时回退当前穿搭程序化姿态，绝不回退到其他服装的基础图。
      const actionImage = resolveLoadedXiaoXiActionImageForAction(actionImages, fixedSource.spriteId, baseSprite, packId)
      const sprite = resolveXiaoXiActionVariant(baseSprite, packId)
      if (baseSprite && actionImage) {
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
    // 强制中断（拖拽/拎起/行走/转身）保留硬重置：优先保证不拖影、不把睡姿带到移动/坠落帧；
    // 常规退出（sleepRequested 变 false）走下方 wake 回落，不在这里重置。
    sleepAnimator.reset()
    restSleepAnimator.reset()
    reviewSleepAnimator.reset()
    sleepMotionClockMs = 0
  } else if (sleepRequested) {
    // 睡眠/休息接管时结束未完成的摸摸头，避免睡醒后残留旧摸头计时。
    if (headpatActive) clearHeadpat()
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
          settle: false,
        })
        return
      }
      if (drawOutfitAction(ctx, outfit, 'sleep', Math.min(wakeFrame, 4), XIAO_XI_OUTFIT_ACTION_FRAME_COUNTS.sleep, x, y, visualSize)) return
    } else {
      sleepMotionClockMs = 0
    }
  }

  const sportRelaxRequested = props.pet.autoExercise?.value === 'relax' || resolveXiaoXiSportRelaxRequested({
    activityMode: props.pet.activityMode?.value,
    framePreset: props.pet.framePreset?.value,
    sleeping: sleepRequested,
  })
  if (sportRelaxRequested && headpatActive) clearHeadpat()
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
      if (props.pet.autoExercise?.value === 'relax') props.pet.finishAutoExercise?.()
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
      clearHeadpat()
    } else {
      const hpSheet = headpatSheets.get(packId)
      const selectedNow = props.pet.action?.value ?? 'idle'
      if (!hpSheet) {
        // 素材未就绪：不提前消耗 2s 播放进度，只维持当前穿搭 idle_1 占位；
        // 超时仍未来则取消本次摸头并自然回到待机/巡逻，避免卡在静态占位帧。
        headpatWaitMs += dtMs
        if (headpatWaitMs >= HEADPAT_LOAD_WAIT_MAX_MS) {
          clearHeadpat()
        } else {
          previousAction = undefined
          elapsed = 0
          if (outfit) drawOutfitSprite(ctx, outfit, 'idle_1', x, y, visualSize)
          return
        }
      } else if (headpatElapsedMs < HEADPAT_DURATION_MS) {
        previousAction = undefined
        elapsed = 0
        const hpFrame = reducedMotion
          ? 0
          : Math.min(HEADPAT_FRAME_COUNT - 1, Math.floor((headpatElapsedMs / 1000) * HEADPAT_FPS))
        headpatElapsedMs = Math.min(HEADPAT_DURATION_MS, headpatElapsedMs + dtMs)
        drawHeadpatFrame(ctx, hpSheet, hpFrame, x, y, visualSize, resolveXiaoXiHeadpatVisualHeightRatio(packId))
        return
      } else {
        // 播完末帧：仅当接下来是原地待机时进入淡出收尾（底图正常待机帧 + 摸头末帧 alpha 1→0）；
        // 若接下来是行走/转身/其他动作，直接硬切到对应动作，避免叠在移动帧上产生重影。
        // 双击桌宠时鼠标通常仍停在角色上：悬停会把 requestedAction 映射为 wave，
        // 若不处理，摸头结束后会从 0 补播一整轮招手，且走不到淡出收尾。
        // 这里把被摸头打断的自动模式单次招手直接标记为已完成，摸头自然收尾回待机/巡逻；
        // 显式选择「招手」帧预设时不取消，保持预设本身的重播语义。
        let selectedAfterHeadpat = selectedNow
        if (selectedAfterHeadpat === 'wave' && props.pet.framePreset?.value === 'auto') {
          props.pet.finishOneShot?.('wave')
          selectedAfterHeadpat = props.pet.action?.value ?? 'idle'
        }
        const canExitFade = !reducedMotion && !walking && !turning && selectedAfterHeadpat === 'idle'
        if (canExitFade) {
          if (!headpatExiting) {
            headpatExiting = true
            headpatExitElapsedMs = 0
          }
          // 不 return：继续走下方待机/散步绘制，并在末尾叠加淡出末帧。
        } else {
          clearHeadpat()
        }
      }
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
    if (selected === 'wave' && previousAction !== 'wave') {
      beginWave(packId)
    }
    elapsed = previousAction === selected ? elapsed + dtMs : 0
    previousAction = selected
    const waveFlow: XiaoXiActionFlowConfig | null = selected === 'wave'
      ? (XIAO_XI_ACTION_LIBRARY.wave as XiaoXiActionFlowConfig)
      : null
    const waveTransitionMs = waveFlow && !reducedMotion ? resolveXiaoXiActionTransitionMs(waveFlow) : 0
    if (waveFlow && !reducedMotion) {
      const edge = waveTransitionFrame(elapsed)
      if (waveEdgesReady && edge !== null && drawExtraSheet(ctx, 'waveTransition', packId, edge, x, y, visualSize)) return
    }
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
        const baseSprite = XIAO_XI_ACTION_LIBRARY[fixedSource.spriteId] as XiaoXiActionFlowConfig
        const actionImage = resolveLoadedXiaoXiActionImageForAction(actionImages, fixedSource.spriteId, baseSprite, packId)
        const sprite = resolveXiaoXiActionVariant(baseSprite, packId)
        if (baseSprite && actionImage) {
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

  const rawAutonomyAction = props.pet.autonomyAction?.value
  const rawWalkFrameKey = props.pet.walkFrameKey?.value ?? ''
  const inTurnTransition = !turning
    && (rawAutonomyAction === 'turnLeft' || rawAutonomyAction === 'turnRight')
    && /^turn_(?:r2l|l2r)_\d+$/.test(rawWalkFrameKey)
  let display = resolveXiaoXiOutfitDisplayFrame({
    turning,
    walkFrameKey: rawWalkFrameKey,
    walking,
    direction: facing,
    // 行走帧相位只认动画播放器的独立时间累加器 walkElapsedMs（与位移/速度解耦）：
    // 不再传 walkDistancePx，避免减速/起步时步频随位移变化或滑步闪帧。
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
  // 自主行为转身帧（turn_r2l_1..5 / turn_l2r_1..5，帧内已烘焙分阶段朝向）：
  // 1) 边界转身（turning=true）直接按当前穿搭图集取帧；
  // 2) 起步/停步 3 帧半程转身过渡（inTurnTransition）同样使用当前穿搭 turn_* 帧，
  //    避免正面待机（拿平板）与侧身走路（空手）硬切造成“建模冲突”。
  // 均不叠加任何镜像；图集缺失该帧时 drawOutfitSprite 的 fallback 回退同穿搭 idle 首帧（禁止跨穿搭）。
  if (
    (turning || inTurnTransition)
    && /^turn_(?:r2l|l2r)_\d+$/.test(rawWalkFrameKey)
    && !display.lifted
    && !liftFalling
    && !isDragging
    && !isResting
    && !isSleeping
    && !sleepRequested
  ) {
    display = { ...display, frameKey: rawWalkFrameKey }
  }

  if (display.frameKey !== lastLiftFrameKey) {
    if (display.frameKey === 'lifted_4') swayClockMs = 0
    lastLiftFrameKey = display.frameKey
  }
  let sway: XiaoXiOutfitLiftSway = { offsetXRatio: 0, rotation: 0 }
  if (display.lifted) {
    if (display.sway && !liftFalling && !reducedMotion) {
      sway = resolveXiaoXiOutfitLiftSway(swayClockMs, false)
      // 记录当前晃动幅度；松手/落地离开 lifted 后作为回正起始值。
      liftSwayReleaseFrom = sway
      liftSwayReleaseActive = true
      liftSwayReleaseElapsedMs = 0
    } else {
      liftSwayReleaseActive = false
      liftSwayReleaseElapsedMs = 0
    }
    swayClockMs += dtMs
  } else {
    swayClockMs = 0
    if (liftSwayReleaseActive && !reducedMotion) {
      liftSwayReleaseElapsedMs += dtMs
      sway = resolveXiaoXiOutfitLiftSwayRelease(liftSwayReleaseElapsedMs, liftSwayReleaseFrom)
      if (liftSwayReleaseElapsedMs >= XIAO_XI_OUTFIT_LIFT_SWAY_RELEASE_MS) {
        liftSwayReleaseActive = false
        liftSwayReleaseElapsedMs = 0
        liftSwayReleaseFrom = { offsetXRatio: 0, rotation: 0 }
        sway = { offsetXRatio: 0, rotation: 0 }
      }
    } else if (liftSwayReleaseActive) {
      liftSwayReleaseActive = false
      liftSwayReleaseElapsedMs = 0
      liftSwayReleaseFrom = { offsetXRatio: 0, rotation: 0 }
    }
  }

  // 阶段 5 冲刺跑姿：仅 sprint 时接管绘制；普通散步继续走下方 spritesheet_all.png 的完整 walk 帧。
  // 拎起/拖拽/坠落/休息/睡眠期间不推进冲刺时钟。
  const gaitLocked = display.lifted || isDragging || liftFalling || isResting || isSleeping || sleepRequested || sportRelaxRequested
  const gaitDirection: 'l' | 'r' = facing < 0 ? 'l' : 'r'
  const sprinting = walking && !turning && !inTurnTransition && Boolean(props.pet.sprintMode?.value)
  if (gaitLocked) {
    gaitRunElapsedMs = 0
    gaitRunDirection = null
  } else {
    updateGaitState(dtMs, packId, walking, turning, sprinting, gaitDirection)
    // 起步、停步的第三号帧均为正面。仅替换此拍，不改变原有转身角度、步频或位移。
    // 起步选已迈脚的第二格，停步选并脚前的第一格，前后的静立由 idle 负责。
    if (inTurnTransition && rawWalkFrameKey.endsWith('_3') &&
        (walking || props.pet.autonomyState?.value === 'IDLE')) {
      const atlas = resolveXiaoXiStageStartStopAtlas(packId)
      const image = atlas && stageAtlasImages.get(atlas.id)
      if (atlas && image) {
        const clip = resolveXiaoXiStartStopClipId(walking ? 'start' : 'stop', gaitDirection)
        const source = resolveXiaoXiStageAtlasClip(atlas, clip).frameIndices[walking ? 1 : 0]
        if (source !== undefined && drawStageAtlasFrame(ctx, image, atlas, source, x, y, visualSize)) return
      }
    }
    if (drawStageGait(ctx, packId, walking, turning, sprinting, gaitDirection, x, y, visualSize)) {
      return
    }
  }

  drawOutfitSprite(ctx, outfit, display.frameKey, x, y, visualSize, display.scaleY, {
    lifted: display.lifted,
    boxHeight: boxSize.height,
    swayOffsetX: sway.offsetXRatio * visualSize,
    swayRotation: sway.rotation,
  })

  // 摸摸头收尾：底图已切回待机帧，叠加末帧 alpha 1→0 淡出，避免末帧→idle 硬切。
  if (headpatExiting && !display.lifted && !walking && !turning) {
    const exitHpSheet = headpatSheets.get(packId)
    if (exitHpSheet) {
      const progress = clamp01(headpatExitElapsedMs / HEADPAT_EXIT_MS)
      drawHeadpatFrame(
        ctx,
        exitHpSheet,
        HEADPAT_FRAME_COUNT - 1,
        x,
        y,
        visualSize,
        resolveXiaoXiHeadpatVisualHeightRatio(packId),
        1 - progress,
        false,
      )
      headpatExitElapsedMs += dtMs
      if (headpatExitElapsedMs >= HEADPAT_EXIT_MS) clearHeadpat()
    } else {
      clearHeadpat()
    }
  }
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
  // 挂起/隐藏时已全屏清空：恢复后的首帧也走全屏清屏，避免任何历史残留。
  lastDirtyRectPx = null
  dirtyFullClearPending = true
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
/** 素材未就绪时最长等待：等待期间不提前消耗 2s 播放进度；超时则放弃本次摸头，避免僵在静态 idle。 */
const HEADPAT_LOAD_WAIT_MAX_MS = 800
/** 播完末帧后的收尾淡出时长（叠加在正常待机/散步帧之上，仅原地待机时生效）。 */
const HEADPAT_EXIT_MS = 120
const headpatSheets = new Map<string, HTMLImageElement>()
let headpatElapsedMs = 0
let headpatWaitMs = 0
let headpatActive = false
let headpatExiting = false
let headpatExitElapsedMs = 0

function clearHeadpat(): void {
  headpatActive = false
  headpatExiting = false
  headpatElapsedMs = 0
  headpatWaitMs = 0
  headpatExitElapsedMs = 0
}

function drawHeadpatFrame(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  frameIndex: number,
  x: number,
  y: number,
  visualSize: number,
  visualHeightRatio = 1,
  alpha = 1,
  drawShadow = true,
): void {
  const sx = (frameIndex % HEADPAT_FRAME_COUNT) * HEADPAT_FRAME_W
  // 绘制高度 = visualSize × visualHeightRatio：补偿摸摸头素材站立帧内容占比（316–317/448），
  // 使可见站立身高与 idle（0.88 × visualSize）完全一致；宽高共用同一 scale，等比不变形。
  const safeRatio = Number.isFinite(visualHeightRatio) && visualHeightRatio > 0 ? visualHeightRatio : 1
  const scale = (visualSize * safeRatio) / HEADPAT_FRAME_H
  const safeAlpha = Math.max(0, Math.min(1, alpha))
  ctx.globalAlpha = safeAlpha
  ctx.globalCompositeOperation = 'source-over'
  // 贴地柔和阴影：与 idle/walk/wave/sleep/relax 保持一致，避免切入摸摸头时阴影闪断。
  // 收尾淡出叠加层不再重复画阴影，避免双层阴影变深。
  if (drawShadow) {
    ctx.save()
    ctx.fillStyle = 'rgba(20, 60, 56, 0.16)'
    ctx.beginPath()
    ctx.ellipse(x, y - 2, visualSize * 0.21, visualSize * 0.03, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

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
    clearHeadpat()
    headpatActive = true
    ensureRenderLoop()
  },
)

watch(
  () => props.pet.action?.value,
  (next) => {
    if (next && next !== 'idle') {
      clearHeadpat()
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
        // 素材晚到：等待期间未消耗播放进度，从第 0 帧重新开始播放本次摸头。
        if (headpatActive && resolveXiaoXiOutfitPackId(props.pet.outfit?.value) === outfit) {
          headpatElapsedMs = 0
          headpatWaitMs = 0
          headpatExiting = false
          headpatExitElapsedMs = 0
        }
        ensureRenderLoop()
      }
      hpImg.src = `${baseUrl}/characters/xiaoxi/headpats/headpat_${outfit}.png`
    }
  }
  resize()
  window.addEventListener('resize', resize)

  // 异步预取 4 套穿搭清单与精灵图（唯一视觉来源；未就绪时画布保持清空，不回退其他服装；MODE=test 时跳过）。
  prepareExtraSheets()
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
    prepareWardrobe('sport')
    const training = loaded.outfitImages.wave?.training
    if (training) trainingWave = prepareTrainingWave(training, XIAO_XI_ACTION_LIBRARY.wave.frameWidth)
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
  clearHeadpat()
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
  extraSheets.clear()
  wardrobeLayers.clear()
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
