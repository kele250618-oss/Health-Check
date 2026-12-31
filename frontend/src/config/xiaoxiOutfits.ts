/**
 * 小析 4 套穿搭新精灵图资源（public/assets/outfits）运行时配置与加载器。
 *
 * 资源由 `frontend/scripts/preprocess_xiaoxi_outfits.py` 从本地素材目录生成：
 *   public/assets/outfits/outfits_manifest.json
 *   public/assets/outfits/<outfitId>/spritesheet_all.png   （8×4 格，200×200，RGBA）
 *   public/assets/outfits/<outfitId>/manifest.json          （帧坐标 + 动画）
 *
 * 口径映射：项目既有 canonical outfit id 为 sport / casual / study / rest，
 * 新素材包 id 为 sport / training / review / rest，二者通过 `resolveXiaoXiOutfitPackId` 对齐：
 *   casual → training（训练装）、study → review（复习装）、sport → sport、rest → rest。
 *
 * 行走动画口径（与 WalkController 的 3 拍巡逻时钟解耦）：
 * - 新精灵图每套行走为 4 帧循环（walk_r_1..4 / walk_l_1..4，清单 fps.walk=8 → 125ms/帧，4 帧 = 2 步）；
 * - 帧相位由**真实位移**决定：每前进 12.5px 切下一帧（100px/s ÷ 8fps），一步 25px；
 *   起步/近边界减速时步伐随地面速度变慢，不会在减速段滑步或原地快倒腿；
 * - 不再把 WalkController 的 3 拍（walk_r_1→2→3→2 @100ms）按 3→4 重映射（旧实现会出现
 *   75ms 不均匀停留与循环末尾倒帧闪烁）。
 *
 * 三态统一口径（4 套穿搭完全一致，本文件只做清单类型、静态加载与纯映射，不持有任何渲染状态）：
 * - 待机 idle：4 帧循环、3.5fps；4 套穿搭的 idle_3 均为闭眼眨眼帧（sport 为原始 4 帧呼吸眨眼，
 *   training/review/rest 的 idle_1/2/4 共用建模正面帧、idle_3 为同穿搭闭眼眨眼帧，由绘制层补 ±1.2% 呼吸）；
 * - 散步 walk_r / walk_l：4 帧循环、8fps（清单 fps.walk=8 → 125ms/帧，位移驱动 12.5px/帧，两步一循环 25px）；
 * - 拖拽 lifted：4 帧循环、8fps（frameMs 120/100/100/100，惊讶抓起 → 悬空左晃 → 悬空右晃 → 闭眼乖巧悬停）；
 * 全部帧统一 200×200 画布与脚底基线 y=189：地面状态（待机/散步/掉头/休息）采用底部中心锚点
 * {x:0.5,y:1.0}，拎起状态采用顶部抓取锚点 {x:0.5,y:0.14}；同态内换装、散步 ↔ 待机切换零跳动。
 */
import { ASSISTANT_PET_WALK_SPEED } from '@/utils/assistantWardrobe'

export const XIAO_XI_OUTFIT_PACK_IDS = ['sport', 'training', 'review', 'rest'] as const
export type XiaoXiOutfitPackId = (typeof XIAO_XI_OUTFIT_PACK_IDS)[number]

export const XIAO_XI_OUTFIT_PACK_BASE = 'assets/outfits'
export const XIAO_XI_OUTFIT_MANIFEST_PATH = `${XIAO_XI_OUTFIT_PACK_BASE}/outfits_manifest.json`
/**
 * 精灵图包版本（与 outfits_manifest.json 的 version 保持一致）：
 * 作为 `?v=` 查询参数拼到清单/精灵图 URL，避免浏览器沿用旧版缓存清单/精灵图
 * （2.2.0 起 training/review/rest 增加 idle_3 闭眼眨眼帧）。
 */
export const XIAO_XI_OUTFIT_ASSET_VERSION = '2.2.0'

/** 与精灵图清单一致的脚底基线（200 高单元格内，内容底行 y=189）。 */
export const XIAO_XI_OUTFIT_CELL_SIZE = 200
export const XIAO_XI_OUTFIT_BASELINE_Y = 189
export const XIAO_XI_OUTFIT_BASELINE_RATIO = XIAO_XI_OUTFIT_BASELINE_Y / XIAO_XI_OUTFIT_CELL_SIZE

/** 行走精灵帧数（4 帧循环：落步 → 过渡 → 反向落步 → 过渡）。 */
export const XIAO_XI_OUTFIT_WALK_FRAMES = 4
/** 行走精灵授权帧率（四套 manifest 一致为 fps.walk=8）。 */
export const XIAO_XI_OUTFIT_WALK_FPS = 8
/** 每帧对应的真实位移（px）：基础步速 100px/s ÷ 8fps = 12.5px/帧，两步一循环 = 25px/步。 */
export const XIAO_XI_OUTFIT_WALK_STRIDE_PX = ASSISTANT_PET_WALK_SPEED / XIAO_XI_OUTFIT_WALK_FPS
export const XIAO_XI_OUTFIT_IDLE_FRAMES = 4
/** 拎起悬空 4 帧（0 惊讶抓起 → 1 悬空左晃 → 2 悬空右晃 → 3 闭眼乖巧悬停）。 */
export const XIAO_XI_OUTFIT_LIFTED_FRAMES = 4
export type XiaoXiLiftedFrameKey = 'lifted_1' | 'lifted_2' | 'lifted_3' | 'lifted_4'
export const XIAO_XI_OUTFIT_LIFTED_FRAME_KEYS: readonly XiaoXiLiftedFrameKey[] = [
  'lifted_1',
  'lifted_2',
  'lifted_3',
  'lifted_4',
]
export const XIAO_XI_OUTFIT_LIFTED_KEYS = new Set<string>(XIAO_XI_OUTFIT_LIFTED_FRAME_KEYS)
/** 地面状态（待机/行走/转身/休息）底边中心锚点（单元格比例）。 */
export const XIAO_XI_OUTFIT_GROUND_ANCHOR = { x: 0.5, y: 1.0 } as const
/** 拎起状态顶部抓取锚点（后领/头顶下方，单元格比例）；与地面锚点不得混用。 */
export const XIAO_XI_OUTFIT_LIFTED_ANCHOR = { x: 0.5, y: 0.14 } as const
/** 抓起瞬间先播第 0 帧（惊讶抓起）的时长。 */
export const XIAO_XI_OUTFIT_LIFTED_GRAB_MS = 120
/** 拎起 4 帧的参考帧时长（与清单 lifted.frameMs 一致）。 */
export const XIAO_XI_OUTFIT_LIFTED_FRAME_MS: readonly number[] = [120, 100, 100, 100]
/** 水平拖拽速度阈值（px/s）：超过才切到左/右晃动帧，否则播闭眼乖巧悬停帧。 */
export const XIAO_XI_OUTFIT_LIFT_VX_THRESHOLD = 220
/** 松手后仍保持"拖拽速度"的最长时效（ms）：停住不动超过此时长按 vx=0 处理。 */
export const XIAO_XI_OUTFIT_LIFT_VX_FRESH_MS = 120

export interface XiaoXiOutfitAnchor {
  x: number
  y: number
}

export interface XiaoXiOutfitFramePos {
  col: number
  row: number
}

export interface XiaoXiOutfitAnimation {
  frames: string[]
  fps?: number
  frameMs?: number[]
  loop?: boolean
  kind?: string
  note?: string
  anchor?: XiaoXiOutfitAnchor
}

export interface XiaoXiOutfitManifest {
  outfitId: XiaoXiOutfitPackId
  label: string
  version?: string
  spritesheet: string
  /** 地面状态底部中心锚点（{0.5, 1.0}），保持兼容旧读取方。 */
  anchor: XiaoXiOutfitAnchor
  /** 分状态锚点：ground=地面底部中心；lifted=拎起顶部抓取点。 */
  anchors?: { ground?: XiaoXiOutfitAnchor; lifted?: XiaoXiOutfitAnchor }
  baselineY: number
  cellWidth: number
  cellHeight: number
  columns: number
  rows: number
  frameCount: number
  fps?: { idle?: number; walk?: number; turn?: number; lifted?: number }
  frames: Record<string, XiaoXiOutfitFramePos>
  animations: Record<string, XiaoXiOutfitAnimation>
}

export interface XiaoXiOutfitsRootEntry {
  id: XiaoXiOutfitPackId
  label: string
  spritesheet: string
  manifest: string
  cellWidth: number
  cellHeight: number
  columns: number
  rows: number
  frames: number
}

export interface XiaoXiOutfitsRootManifest {
  version: string
  anchor: { x: number; y: number }
  anchors?: { ground?: XiaoXiOutfitAnchor; lifted?: XiaoXiOutfitAnchor }
  baselineY: number
  scaleMode?: string
  cellWidth: number
  cellHeight: number
  columns: number
  rows: number
  defaultOutfitId: XiaoXiOutfitPackId
  fps?: { idle?: number; walk?: number; turn?: number; lifted?: number }
  outfits: Record<XiaoXiOutfitPackId, XiaoXiOutfitsRootEntry>
}

export interface LoadedXiaoXiOutfit {
  id: XiaoXiOutfitPackId
  manifest: XiaoXiOutfitManifest
  /** 已解码的精灵图（浏览器为 ImageBitmap / HTMLImageElement）。 */
  image: CanvasImageSource & { width: number; height: number }
  /** 该套 idle_1/idle_2 是否指向同一单元格（true 时由绘制层补呼吸感；idle_3 仍为独立闭眼眨眼帧）。 */
  staticIdle: boolean
}

export interface LoadedXiaoXiOutfits {
  root: XiaoXiOutfitsRootManifest
  outfits: Partial<Record<XiaoXiOutfitPackId, LoadedXiaoXiOutfit>>
}

function publicUrl(path: string): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '')
  const clean = path.replace(/^\/+/, '')
  return `${base}/${clean}`
}

/** canonical 穿搭 id（sport/casual/study/rest）或素材包 id → 精灵图包 id。 */
export function resolveXiaoXiOutfitPackId(outfit: string | null | undefined): XiaoXiOutfitPackId {
  switch ((outfit ?? '').trim().toLowerCase()) {
    case 'training':
    case 'casual':
      return 'training'
    case 'review':
    case 'study':
      return 'review'
    case 'rest':
      return 'rest'
    case 'sport':
    case 'default-sport':
    default:
      return 'sport'
  }
}

/** 取某帧在精灵图中的单元格坐标；未知帧返回 null。 */
export function resolveXiaoXiOutfitFramePos(
  manifest: Pick<XiaoXiOutfitManifest, 'frames'> | null | undefined,
  frameKey: string,
): XiaoXiOutfitFramePos | null {
  if (!manifest || !frameKey) return null
  const pos = manifest.frames?.[frameKey]
  if (!pos || !Number.isFinite(pos.col) || !Number.isFinite(pos.row)) return null
  return pos
}

function safeWalkFps(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : XIAO_XI_OUTFIT_WALK_FPS
}

/** 每帧位移（px）：基础步速 ÷ 行走帧率；fps 缺省 8 → 12.5px/帧。 */
export function resolveXiaoXiOutfitWalkStridePx(
  fps?: number,
  speedPxPerSec: number = ASSISTANT_PET_WALK_SPEED,
): number {
  const safeSpeed = typeof speedPxPerSec === 'number' && Number.isFinite(speedPxPerSec) && speedPxPerSec > 0
    ? speedPxPerSec
    : ASSISTANT_PET_WALK_SPEED
  return safeSpeed / safeWalkFps(fps)
}

/** 帧内行走时长（ms）：1000 / fps，缺省 125ms。 */
export function resolveXiaoXiOutfitWalkFrameMs(fps?: number): number {
  return 1000 / safeWalkFps(fps)
}

/**
 * 真实位移驱动的 4 帧行走列号：每前进 stridePx 切到下一帧，4 帧循环。
 * 起步/减速/暂停恢复都只看当前这段散步累计位移，脚与地面严格同步（不滑步、不原地快倒腿）。
 */
export function resolveXiaoXiOutfitWalkColumnByDistance(
  distancePx: number | undefined,
  stridePx: number = XIAO_XI_OUTFIT_WALK_STRIDE_PX,
  frameCount: number = XIAO_XI_OUTFIT_WALK_FRAMES,
): number {
  const frames = Math.max(1, Math.trunc(Number.isFinite(frameCount) ? frameCount : XIAO_XI_OUTFIT_WALK_FRAMES))
  const stride = typeof stridePx === 'number' && Number.isFinite(stridePx) && stridePx > 0
    ? stridePx
    : XIAO_XI_OUTFIT_WALK_STRIDE_PX
  const distance = typeof distancePx === 'number' && Number.isFinite(distancePx) ? Math.max(0, distancePx) : 0
  const index = Math.floor(distance / stride)
  return ((index % frames) + frames) % frames
}

/**
 * 时间驱动的 4 帧行走列号（仅在缺少位移快照时兜底）：每 frameMs（默认 125ms = 8fps）切一帧。
 * 只做均匀取模，不再混入 WalkController 的 3 拍索引，杜绝循环末尾倒帧闪烁。
 */
export function resolveXiaoXiOutfitWalkColumnByTime(
  elapsedMs: number | undefined,
  frameMs: number = resolveXiaoXiOutfitWalkFrameMs(),
  frameCount: number = XIAO_XI_OUTFIT_WALK_FRAMES,
): number {
  const frames = Math.max(1, Math.trunc(Number.isFinite(frameCount) ? frameCount : XIAO_XI_OUTFIT_WALK_FRAMES))
  const duration = typeof frameMs === 'number' && Number.isFinite(frameMs) && frameMs > 0
    ? frameMs
    : resolveXiaoXiOutfitWalkFrameMs()
  const elapsed = typeof elapsedMs === 'number' && Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0
  const index = Math.floor(elapsed / duration)
  return ((index % frames) + frames) % frames
}

/** 行走帧键：按朝向与 4 帧列号返回 `walk_r_1..4` / `walk_l_1..4`。 */
export function resolveXiaoXiOutfitWalkFrameKey(direction: 1 | -1, column: number): string {
  const col = ((Math.trunc(Number.isFinite(column) ? column : 0) % XIAO_XI_OUTFIT_WALK_FRAMES + XIAO_XI_OUTFIT_WALK_FRAMES)
    % XIAO_XI_OUTFIT_WALK_FRAMES) + 1
  return `${direction < 0 ? 'walk_l' : 'walk_r'}_${col}`
}

const TURN_FRAME_KEYS = new Set([
  'bump_r_brake',
  'bump_r_pivot',
  'bump_l_brake',
  'bump_l_pivot',
  'turn_front',
  'turn_l',
  'turn_r',
])

/** 掉头/转身帧键校验：仅 WalkController 的 BUMP_TURN_* 区间帧可命中，散步帧返回 null。 */
export function resolveXiaoXiOutfitTurnFrameKey(frameKey: string | null | undefined): string | null {
  return typeof frameKey === 'string' && TURN_FRAME_KEYS.has(frameKey) ? frameKey : null
}

/** 待机 4 帧循环索引（按 fps 取模），fps 缺省 3.5。 */
export function resolveXiaoXiOutfitIdleIndex(nowMs: number, fps = 3.5, frames = XIAO_XI_OUTFIT_IDLE_FRAMES): number {
  const safeFrames = Math.max(1, Math.trunc(Number.isFinite(frames) ? frames : XIAO_XI_OUTFIT_IDLE_FRAMES))
  const safeFps = Number.isFinite(fps) && fps > 0 ? fps : 3.5
  const safeNow = Number.isFinite(nowMs) ? Math.max(0, nowMs) : 0
  return Math.floor((safeNow / 1000) * safeFps) % safeFrames
}

/**
 * 静态 idle 帧（training/review/rest 取 5 帧建模图正面帧）的绘制层呼吸系数：
 * 绕脚底锚点做 ±1.2% 纵向缩放（周期 3.2s），脚底基线不动。
 */
export function resolveXiaoXiOutfitBreathScale(nowMs: number, periodMs = 3200, amplitude = 0.012): number {
  const safeNow = Number.isFinite(nowMs) ? nowMs : 0
  const safePeriod = Number.isFinite(periodMs) && periodMs > 0 ? periodMs : 3200
  const safeAmp = Number.isFinite(amplitude) ? Math.max(0, Math.min(0.05, amplitude)) : 0.012
  return 1 + Math.sin((safeNow / safePeriod) * Math.PI * 2) * safeAmp
}

function safeAnchor(value: XiaoXiOutfitAnchor | undefined | null): XiaoXiOutfitAnchor | null {
  if (!value) return null
  if (!Number.isFinite(value.x) || !Number.isFinite(value.y)) return null
  return { x: value.x, y: value.y }
}

/** 取清单的斜杠分状态锚点：地面状态一律底部中心（旧 `anchor` 字段兜底），拎起状态单独用顶部抓取锚点。 */
export function resolveXiaoXiOutfitAnchor(
  manifest: Pick<XiaoXiOutfitManifest, 'anchor' | 'anchors' | 'animations'> | null | undefined,
  mode: 'ground' | 'lifted' = 'ground',
): XiaoXiOutfitAnchor {
  if (mode === 'lifted') {
    return (
      safeAnchor(manifest?.anchors?.lifted)
      ?? safeAnchor(manifest?.animations?.lifted?.anchor)
      ?? { ...XIAO_XI_OUTFIT_LIFTED_ANCHOR }
    )
  }
  return safeAnchor(manifest?.anchors?.ground) ?? safeAnchor(manifest?.anchor) ?? { ...XIAO_XI_OUTFIT_GROUND_ANCHOR }
}

export function isXiaoXiLiftedFrameKey(frameKey: string | null | undefined): frameKey is XiaoXiLiftedFrameKey {
  return typeof frameKey === 'string' && XIAO_XI_OUTFIT_LIFTED_KEYS.has(frameKey)
}

export interface XiaoXiOutfitLiftedStateOptions {
  /** 进入拎起（按下抓起/按住满 120ms）后的累计时长（ms）。 */
  elapsedMs?: number
  /** 最近一次水平拖拽速度（px/s，正值向右）。 */
  vx?: number
  /** 松手后自由落体回地面中：保持惊讶帧，落地后由地面状态接管。 */
  falling?: boolean
  /** 距上次 pointermove 的时长（ms）；超过时效按静止（vx=0）处理。 */
  vxAgeMs?: number
  vxThreshold?: number
}

export interface XiaoXiOutfitLiftedState {
  frameKey: XiaoXiLiftedFrameKey
  phase: 'grab' | 'left' | 'right' | 'hover' | 'falling'
  /** 是否应叠加轻缓左右晃动（仅悬停闭眼帧）。 */
  sway: boolean
}

/**
 * 拎起悬空帧决策（纯函数）：
 * - 进入拎起后 120ms 内先播第 0 帧（lifted_1 惊讶抓起）；
 * - 之后按水平速度 vx：向左快速拖 → lifted_2（左晃），向右快速拖 → lifted_3（右晃）；
 * - 停在空中不动/慢速 → lifted_4（闭眼乖巧悬停），由渲染层叠加轻缓左右晃动；
 * - 松手自由落体期间冻结为 lifted_1（惊讶），落地后由地面锚点 + idle/散步接管。
 */
export function resolveXiaoXiOutfitLiftedState(
  options: XiaoXiOutfitLiftedStateOptions,
): XiaoXiOutfitLiftedState {
  if (options.falling) return { frameKey: 'lifted_1', phase: 'falling', sway: false }
  const elapsed = Number.isFinite(options.elapsedMs) ? Math.max(0, Number(options.elapsedMs)) : 0
  if (elapsed < XIAO_XI_OUTFIT_LIFTED_GRAB_MS) return { frameKey: 'lifted_1', phase: 'grab', sway: false }
  const age = Number.isFinite(options.vxAgeMs) ? Math.max(0, Number(options.vxAgeMs)) : 0
  const rawVx = Number.isFinite(options.vx) ? Number(options.vx) : 0
  const vx = age > XIAO_XI_OUTFIT_LIFT_VX_FRESH_MS ? 0 : rawVx
  const threshold = Number.isFinite(options.vxThreshold) && Number(options.vxThreshold) > 0
    ? Number(options.vxThreshold)
    : XIAO_XI_OUTFIT_LIFT_VX_THRESHOLD
  if (vx <= -threshold) return { frameKey: 'lifted_2', phase: 'left', sway: false }
  if (vx >= threshold) return { frameKey: 'lifted_3', phase: 'right', sway: false }
  return { frameKey: 'lifted_4', phase: 'hover', sway: true }
}

export interface XiaoXiOutfitLiftSway {
  /** 水平偏移占绘制尺寸的比例（±3%）。 */
  offsetXRatio: number
  /** 绕顶部抓取锚点的轻微倾斜（弧度）。 */
  rotation: number
}

/** 悬停闭眼帧（lifted_4）的轻缓左右晃动循环：周期 1.3s，reducedMotion 时静止。 */
export function resolveXiaoXiOutfitLiftSway(
  phaseMs: number,
  reducedMotion = false,
  amplitudeRatio = 0.03,
  periodMs = 1300,
): XiaoXiOutfitLiftSway {
  if (reducedMotion) return { offsetXRatio: 0, rotation: 0 }
  const t = Number.isFinite(phaseMs) ? Math.max(0, Number(phaseMs)) : 0
  const period = Number.isFinite(periodMs) && periodMs > 0 ? periodMs : 1300
  const amp = Number.isFinite(amplitudeRatio) ? Math.max(0, Math.min(0.08, amplitudeRatio)) : 0.03
  const angle = (t / period) * Math.PI * 2
  return { offsetXRatio: Math.sin(angle) * amp, rotation: Math.sin(angle) * 0.045 }
}

export interface XiaoXiOutfitDisplayFrameOptions {
  /** 当前是否处于掉头/转身过渡（WalkController 状态锁）。 */
  turning?: boolean
  /** WalkController 当前帧键（bump_* / turn_* / walk_*）。 */
  walkFrameKey?: string | null
  /** 是否处于行走步态；拖拽 / 休息 / 睡眠时应由调用方传 false。 */
  walking?: boolean
  direction?: 1 | -1
  /** 当前这段散步的真实累计位移（px，WalkController.patrolDistanceAccumulated）：行走帧的唯一相位来源。 */
  walkDistancePx?: number
  /** 缺少位移快照时的时间兜底：进入 WALK 状态后的累计时长（ms）。 */
  walkElapsedMs?: number
  /** 当前穿搭行走授权帧率（manifest fps.walk，缺省 8）；用于换算每帧位移/时长。 */
  walkFps?: number
  /** 拖拽 / 休息 / 睡眠（未拎起时的旧兜底）：冻结为当前穿搭静态待机帧，绝不回退旧 rig（另一套服装）。 */
  dragging?: boolean
  resting?: boolean
  sleeping?: boolean
  /** 拎起悬空状态（抓取/拖拽/自由落体）：优先于行走/转身/拖拽兜底，使用顶部抓取锚点与 lifted 帧。 */
  lifted?: boolean
  /** 调用方已决策好的拎起帧键（lifted_1..4）；缺省时按 liftElapsedMs / liftVx 现场推导。 */
  liftFrameKey?: string | null
  liftedElapsedMs?: number
  liftedVx?: number
  liftedVxAgeMs?: number
  liftedFalling?: boolean
  nowMs?: number
  idleFps?: number
  idleFrames?: number
  staticIdle?: boolean
}

export interface XiaoXiOutfitDisplayFrame {
  frameKey: string
  scaleY: number
  /** 当前帧是否属于拎起悬空（按顶部抓取锚点绘制）。 */
  lifted: boolean
  /** 当前状态应使用的锚点（单元格比例）：地面底部中心 / 拎起顶部抓取点。 */
  anchor: XiaoXiOutfitAnchor
  /** 是否叠加悬停轻缓左右晃动（仅 lifted_4 悬停帧）。 */
  sway: boolean
}

/**
 * 单一渲染帧决策：无论待机 / 行走 / 掉头 / 拖拽 / 休息 / 睡眠，
 * 都只从当前穿搭精灵图取帧（由调用方按 resolveXiaoXiOutfitPackId 选贴图），
 * 不再有任何指向旧 rig 部件或 walk.png 的回退分支。
 */
export function resolveXiaoXiOutfitDisplayFrame(
  options: XiaoXiOutfitDisplayFrameOptions,
): XiaoXiOutfitDisplayFrame {
  const groundFrame = (frameKey: string, scaleY = 1): XiaoXiOutfitDisplayFrame => ({
    frameKey,
    scaleY,
    lifted: false,
    anchor: { ...XIAO_XI_OUTFIT_GROUND_ANCHOR },
    sway: false,
  })
  // 拎起悬空优先级最高：抓取瞬间 / 拖拽速度选帧 / 悬停闭眼 / 自由落体，均使用顶部抓取锚点。
  if (options.lifted) {
    const liftedState = resolveXiaoXiOutfitLiftedState({
      elapsedMs: options.liftedElapsedMs,
      vx: options.liftedVx,
      vxAgeMs: options.liftedVxAgeMs,
      falling: options.liftedFalling,
    })
    const frameKey = isXiaoXiLiftedFrameKey(options.liftFrameKey) ? options.liftFrameKey : liftedState.frameKey
    const sway = frameKey === 'lifted_4' && !options.liftedFalling
    return {
      frameKey,
      scaleY: 1,
      lifted: true,
      anchor: { ...XIAO_XI_OUTFIT_LIFTED_ANCHOR },
      sway,
    }
  }
  const turnKey = resolveXiaoXiOutfitTurnFrameKey(options.walkFrameKey)
  if (options.turning || turnKey) {
    return groundFrame(turnKey ?? 'turn_front')
  }
  if (options.walking && !options.dragging && !options.resting && !options.sleeping) {
    const col = typeof options.walkDistancePx === 'number' && Number.isFinite(options.walkDistancePx)
      ? resolveXiaoXiOutfitWalkColumnByDistance(
        options.walkDistancePx,
        resolveXiaoXiOutfitWalkStridePx(options.walkFps),
      )
      : typeof options.walkElapsedMs === 'number' && Number.isFinite(options.walkElapsedMs)
        ? resolveXiaoXiOutfitWalkColumnByTime(
          options.walkElapsedMs,
          resolveXiaoXiOutfitWalkFrameMs(options.walkFps),
        )
        : 0
    return groundFrame(resolveXiaoXiOutfitWalkFrameKey(options.direction ?? 1, col))
  }
  const now = Number.isFinite(options.nowMs) ? Number(options.nowMs) : 0
  const frozen = Boolean(options.dragging || options.resting || options.sleeping)
  const index = frozen
    ? 0
    : resolveXiaoXiOutfitIdleIndex(now, options.idleFps, options.idleFrames)
  const breath = options.staticIdle && !options.dragging ? resolveXiaoXiOutfitBreathScale(now) : 1
  return groundFrame(`idle_${index + 1}`, breath)
}

const TURN_FALLBACK_ANIMATION: Record<string, string> = {
  bump_r_brake: 'bump_turn_right',
  bump_r_pivot: 'bump_turn_right',
  turn_l: 'bump_turn_right',
  bump_l_brake: 'bump_turn_left',
  bump_l_pivot: 'bump_turn_left',
  turn_r: 'bump_turn_left',
}

/** 帧在清单中缺失时按所属动画取首帧兜底（保证换装/裁剪差异下不出现空帧或 404）。 */
export function resolveXiaoXiOutfitFramePosWithFallback(
  manifest: Pick<XiaoXiOutfitManifest, 'frames' | 'animations'> | null | undefined,
  frameKey: string,
): XiaoXiOutfitFramePos | null {
  const direct = resolveXiaoXiOutfitFramePos(manifest, frameKey)
  if (direct) return direct
  if (!manifest) return null
  // 拎起帧缺失时优先回退到同属于 lifted 的首个可用帧，避免拎起中切回地面 idle 帧。
  if (typeof frameKey === 'string' && frameKey.startsWith('lifted')) {
    for (const key of XIAO_XI_OUTFIT_LIFTED_FRAME_KEYS) {
      const liftedPos = resolveXiaoXiOutfitFramePos(manifest, key)
      if (liftedPos) return liftedPos
    }
  }
  const animName = TURN_FALLBACK_ANIMATION[frameKey]
  const first = animName ? manifest.animations?.[animName]?.frames?.[0] : undefined
  if (first) return resolveXiaoXiOutfitFramePos(manifest, first)
  const idleFirst = manifest.animations?.idle?.frames?.[0]
  return idleFirst ? resolveXiaoXiOutfitFramePos(manifest, idleFirst) : null
}

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: 'force-cache' })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  }
}

async function decodeImage(url: string): Promise<(CanvasImageSource & { width: number; height: number }) | null> {
  try {
    if (typeof createImageBitmap === 'function') {
      const res = await fetch(url, { cache: 'force-cache' })
      if (!res.ok) return null
      const blob = await res.blob()
      return await createImageBitmap(blob)
    }
    return await new Promise((resolve) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => resolve(null)
      img.src = url
    })
  } catch {
    return null
  }
}

function resolveAgainst(baseUrl: string, relative: string): string {
  if (/^(https?:)?\//.test(relative)) return relative
  const cleanBase = baseUrl.replace(/\/[^/]*$/, '')
  return `${cleanBase}/${relative.replace(/^\.\//, '')}`
}

function withAssetVersion(url: string, version: string): string {
  const query = `v=${encodeURIComponent(version)}`
  return url.includes('?') ? `${url}&${query}` : `${url}?${query}`
}

const rootManifestUrl = () => withAssetVersion(
  publicUrl(XIAO_XI_OUTFIT_MANIFEST_PATH),
  XIAO_XI_OUTFIT_ASSET_VERSION,
)

let loadPromise: Promise<LoadedXiaoXiOutfits | null> | null = null

/**
 * 预加载 4 套穿搭清单与精灵图（幂等缓存；单套失败不影响其他套装，失败的套装由调用方回退旧渲染层）。
 * 测试环境（vitest/jsdom）不发起真实网络请求，直接返回 null，避免污染既有资源请求断言。
 */
export function loadXiaoXiOutfits(): Promise<LoadedXiaoXiOutfits | null> {
  if (import.meta.env.MODE === 'test') return Promise.resolve(null)
  if (loadPromise) return loadPromise
  loadPromise = (async () => {
    const manifestUrl = rootManifestUrl()
    const root = await fetchJson<XiaoXiOutfitsRootManifest>(manifestUrl)
    if (!root || !root.outfits) return null
    const assetVersion = typeof root.version === 'string' && root.version ? root.version : XIAO_XI_OUTFIT_ASSET_VERSION
    const entries = await Promise.all(
      XIAO_XI_OUTFIT_PACK_IDS.map(async (id): Promise<[XiaoXiOutfitPackId, LoadedXiaoXiOutfit | null]> => {
        const entry = root.outfits[id]
        if (!entry) return [id, null]
        const manifest = await fetchJson<XiaoXiOutfitManifest>(
          withAssetVersion(resolveAgainst(manifestUrl, entry.manifest), assetVersion),
        )
        if (!manifest || !manifest.frames) return [id, null]
        const sheetUrl = withAssetVersion(resolveAgainst(manifestUrl, entry.spritesheet), assetVersion)
        const image = await decodeImage(sheetUrl)
        if (!image || !image.width || !image.height) return [id, null]
        const idleFirst = manifest.frames[manifest.animations?.idle?.frames?.[0] ?? 'idle_1']
        const idleSecond = manifest.frames[manifest.animations?.idle?.frames?.[1] ?? 'idle_2']
        const staticIdle = Boolean(
          idleFirst && idleSecond && idleFirst.col === idleSecond.col && idleFirst.row === idleSecond.row,
        )
        return [id, { id, manifest, image, staticIdle }]
      }),
    )
    const outfits: Partial<Record<XiaoXiOutfitPackId, LoadedXiaoXiOutfit>> = {}
    for (const [id, loaded] of entries) {
      if (loaded) outfits[id] = loaded
    }
    if (!Object.keys(outfits).length) return null
    return { root, outfits }
  })()
    .catch(() => null)
    .then((result) => {
      if (!result) loadPromise = null
      return result
    })
  return loadPromise
}

/** 仅测试使用：清空加载缓存（正常运行时清单为不可变静态资源，无需重置）。 */
export function resetXiaoXiOutfitsLoaderForTest(): void {
  loadPromise = null
}
