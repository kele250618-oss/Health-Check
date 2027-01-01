import type { XiaoXiLiftedFrameKey } from '@/config/xiaoxiOutfits'

/**
 * 小析桌宠图层建模唯一顺序（从底到顶），行动流与当前穿搭程序化动作共用同一口径：
 * L0 地面阴影 → L1 下半身/双脚锁定 → L2 躯干与裙摆 → L3 头部与发饰 → L4 手臂与招手前景 → L5 可选状态特效。
 * 当前图集为扁平整身帧，L1–L4 在一次校准绘制中完成（禁止叠画/半透明交叉淡化），L0/L5 为独立 Canvas 层。
 */
export const XIAO_XI_OUTFIT_ACTION_LAYER_ORDER = [
  'L0-ground-shadow',
  'L1-feet-lock',
  'L2-torso-breath',
  'L3-head-damping',
  'L4-arm-foreground',
  'L5-state-fx',
] as const

export type XiaoXiOutfitActionLayerId = (typeof XIAO_XI_OUTFIT_ACTION_LAYER_ORDER)[number]

/**
 * 当前穿搭图集各帧相对 idle_1 的重心水平补偿（源格 200×200 像素；正=向右）。
 * 实测来源：每帧 alpha>20 头部/脚底中心相对 idle_1 的偏移均值；用于 idle_1 ↔ lifted_* 切帧不左右抽搐。
 */
export const XIAO_XI_OUTFIT_FRAME_ANCHOR_OFFSET_X: Record<
  string,
  Partial<Record<XiaoXiOutfitActionFrameKey, number>>
> = {
  sport: { idle_1: 0, idle_3: 0, lifted_1: -1.5, lifted_2: -1.5, lifted_3: 0.5, lifted_4: -1 },
  training: { idle_1: 0, idle_3: 0, lifted_1: -0.5, lifted_2: -2.5, lifted_3: 3.5, lifted_4: 0.5 },
  review: { idle_1: 0, idle_3: 0, lifted_1: -1.25, lifted_2: -3, lifted_3: -1, lifted_4: -2.25 },
  rest: { idle_1: 0, idle_3: 0, lifted_1: -2.5, lifted_2: -1.5, lifted_3: -1, lifted_4: 0 },
}

/** 解析当前穿搭指定图集帧的水平重心补偿（源像素，按 drawSize/200 换算到画布 px）。 */
export function resolveXiaoXiOutfitFrameAnchorOffsetX(
  packId: string | null | undefined,
  frameKey: XiaoXiOutfitActionFrameKey,
): number {
  if (!packId) return 0
  const value = XIAO_XI_OUTFIT_FRAME_ANCHOR_OFFSET_X[packId]?.[frameKey]
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

/** 招手/轻柔招呼等“站姿动作”必须锁定脚底落点：仅允许上半身由图集帧驱动，不允许整身位移或绕脚旋转。 */
export function isXiaoXiOutfitFootLockedKind(kind: XiaoXiOutfitActionKind): boolean {
  return kind === 'wave' || kind === 'neutral_wave'
}

export interface XiaoXiOutfitActionLayerDescriptor {
  id: XiaoXiOutfitActionLayerId
  active: boolean
  composite: 'ground-shadow' | 'single-calibrated-frame' | 'overlay'
}

/** 生成当前穿搭动作的 L0–L5 图层计划；reducedMotion 下关闭微呼吸与 L5 特效，仅保留静态校准帧。 */
export function resolveXiaoXiOutfitActionLayerPlan(
  kind: XiaoXiOutfitActionKind,
  options: { reducedMotion?: boolean; effect?: XiaoXiOutfitActionEffect } = {},
): XiaoXiOutfitActionLayerDescriptor[] {
  const motionActive = !options.reducedMotion
  const effect = options.effect ?? 'none'
  return [
    { id: 'L0-ground-shadow', active: true, composite: 'ground-shadow' },
    { id: 'L1-feet-lock', active: true, composite: 'single-calibrated-frame' },
    { id: 'L2-torso-breath', active: motionActive, composite: 'single-calibrated-frame' },
    { id: 'L3-head-damping', active: motionActive, composite: 'single-calibrated-frame' },
    {
      id: 'L4-arm-foreground',
      active: kind === 'wave' || kind === 'neutral_wave' || kind === 'happy' || kind === 'cheer',
      composite: 'single-calibrated-frame',
    },
    { id: 'L5-state-fx', active: motionActive && effect !== 'none', composite: 'overlay' },
  ]
}

export type XiaoXiOutfitActionFrameKey = 'idle_1' | 'idle_3' | XiaoXiLiftedFrameKey

/**
 * 小析交互动作的「当前穿搭」程序化姿态表（单一事实源）。
 *
 * 背景：仓库内固定整段动作素材只对应部分穿搭——
 * - `characters/xiaoxi/actions/*.png`（4 帧情绪 / 8 帧招手）固定为运动装；
 * - `pet/actions/{idle,wave,cheer,analyze,sport_relax}.png` 与 `assets/{sleep,relax}` 固定为休息装。
 * 因此训练装 / 复习装没有独立动作图，运动装/休息装也会在部分动作里“换装”。
 *
 * 本模块只使用当前 `/assets/outfits/<outfit>/spritesheet_all.png` 已有帧
 * （idle_1 / idle_3 / lifted_1..3），配合脚底锚点的轻微位移、旋转、缩放与 Canvas 情绪特效，
 * 保证任何交互动作都严格穿着用户当前选择的服装。固定素材仅在服装完全一致时才由渲染层选用。
 */

export type XiaoXiOutfitActionKind =
  | 'neutral_wave'
  | 'happy'
  | 'angry_pout'
  | 'sad'
  | 'wave'
  | 'cheer'
  | 'focus'
  | 'relax'
  | 'sleep'

export type XiaoXiOutfitActionEffect =
  | 'none'
  | 'wave'
  | 'sparkle'
  | 'anger'
  | 'sad'
  | 'cheer'
  | 'focus'
  | 'relax'
  | 'sleep'

export interface XiaoXiOutfitActionPose {
  frameKey: XiaoXiOutfitActionFrameKey
  /** 相对 visualSize 的水平偏移比例（正向右）。 */
  offsetX: number
  /** 相对 visualSize 的垂直偏移比例（负向上）。 */
  offsetY: number
  scaleX: number
  scaleY: number
  /** 弧度，围绕脚底锚点旋转。 */
  rotation: number
  effect: XiaoXiOutfitActionEffect
  /** 0..1，用于情绪特效的相位。 */
  progress: number
}

export interface XiaoXiOutfitActionPoseOptions {
  /** 当前动作帧序号（0 起）。 */
  frameIndex: number
  /** 该动作总帧数；缺省按姿态表长度。 */
  frameCount?: number
  /** 自定义进度（0..1），如运动休闲/睡眠的时间相位；缺省按帧序号推算。 */
  progress?: number
  /** prefers-reduced-motion：关闭位移/弹性，仅保留当前穿搭静态朝向帧。 */
  reducedMotion?: boolean
}

interface PoseSpec {
  frameKey: XiaoXiOutfitActionFrameKey
  offsetX?: number
  offsetY?: number
  scaleX?: number
  scaleY?: number
  rotation?: number
  effect: XiaoXiOutfitActionEffect
}

/** 所有程序化交互动作只允许引用 4 套穿搭图集都存在的帧键。 */
export const XIAO_XI_OUTFIT_ACTION_POSE_KEYS: readonly XiaoXiOutfitActionFrameKey[] = [
  'idle_1',
  'idle_3',
  'lifted_1',
  'lifted_2',
  'lifted_3',
  'lifted_4',
]

const POSE_SPECS: Record<XiaoXiOutfitActionKind, readonly PoseSpec[]> = {
  // 轻柔招呼（4 帧 @5fps）：抬手（lifted_1）与待机交替，配合招手弧线。
  // L1 脚底锁死：offsetY/rotation 全部为 0，图集帧自身底边同在 baselineY=189，不抬脚、不绕脚旋转。
  neutral_wave: [
    { frameKey: 'idle_1', offsetY: 0, rotation: 0, effect: 'wave' },
    { frameKey: 'lifted_1', offsetY: 0, rotation: 0, effect: 'wave' },
    { frameKey: 'lifted_1', offsetY: 0, rotation: 0, effect: 'wave' },
    { frameKey: 'idle_1', offsetY: 0, rotation: 0, effect: 'wave' },
  ],
  // 开心喜乐（4 帧 @6fps）：双手举起 + 左右小跳，配合星芒。
  happy: [
    { frameKey: 'lifted_1', offsetY: -0.018, scaleX: 1, scaleY: 1, rotation: 0, effect: 'sparkle' },
    { frameKey: 'lifted_2', offsetY: -0.058, scaleX: 1.015, scaleY: 1.01, rotation: 0.05, effect: 'sparkle' },
    { frameKey: 'lifted_3', offsetY: -0.078, scaleX: 0.985, scaleY: 1.015, rotation: -0.05, effect: 'sparkle' },
    { frameKey: 'lifted_1', offsetY: -0.03, scaleX: 1.01, scaleY: 1, rotation: 0.025, effect: 'sparkle' },
  ],
  // 认真提醒 / 可爱生气（4 帧 @5fps）：张嘴抬手 + 左右急抖，配合红色生气符号与蒸汽。
  angry_pout: [
    { frameKey: 'lifted_1', offsetX: 0, offsetY: -0.008, rotation: 0.025, effect: 'anger' },
    { frameKey: 'idle_1', offsetX: -0.026, offsetY: 0, scaleY: 0.985, rotation: -0.03, effect: 'anger' },
    { frameKey: 'lifted_1', offsetX: 0.026, offsetY: -0.012, scaleY: 1.01, rotation: 0.03, effect: 'anger' },
    { frameKey: 'idle_1', offsetX: -0.016, offsetY: 0, scaleY: 0.992, rotation: -0.015, effect: 'anger' },
  ],
  // 低落难过（4 帧 @4fps）：闭眼垂肩、轻微下沉，配合蓝色泪滴。
  sad: [
    { frameKey: 'idle_1', offsetY: 0.004, scaleY: 1, rotation: -0.008, effect: 'sad' },
    { frameKey: 'idle_3', offsetY: 0.012, scaleY: 0.985, rotation: -0.026, effect: 'sad' },
    { frameKey: 'idle_3', offsetY: 0.016, scaleY: 0.974, rotation: -0.026, effect: 'sad' },
    { frameKey: 'idle_3', offsetY: 0.012, scaleY: 0.984, rotation: -0.018, effect: 'sad' },
  ],
  // 8 帧招手（自动悬停 / 固定预设）：抬手与落手交替；L1 脚底锁死，零垂直位移/零旋转，
  // 水平重心由 resolveXiaoXiOutfitFrameAnchorOffsetX 按穿搭与帧键补偿（不产生整身小跳）。
  wave: [
    { frameKey: 'idle_1', offsetY: 0, rotation: 0, effect: 'wave' },
    { frameKey: 'lifted_1', offsetY: 0, rotation: 0, effect: 'wave' },
    { frameKey: 'lifted_1', offsetY: 0, rotation: 0, effect: 'wave' },
    { frameKey: 'idle_1', offsetY: 0, rotation: 0, effect: 'wave' },
    { frameKey: 'idle_1', offsetY: 0, rotation: 0, effect: 'wave' },
    { frameKey: 'lifted_1', offsetY: 0, rotation: 0, effect: 'wave' },
    { frameKey: 'lifted_1', offsetY: 0, rotation: 0, effect: 'wave' },
    { frameKey: 'idle_1', offsetY: 0, rotation: 0, effect: 'wave' },
  ],
  // 元气应援（8 帧）：双手举起弹跳 + 左右摇摆，配合两侧花球星芒。
  cheer: [
    { frameKey: 'lifted_1', offsetY: 0, rotation: 0, effect: 'cheer' },
    { frameKey: 'lifted_2', offsetY: -0.035, scaleX: 1.01, rotation: 0.055, effect: 'cheer' },
    { frameKey: 'lifted_1', offsetY: -0.06, scaleX: 0.99, rotation: 0, effect: 'cheer' },
    { frameKey: 'lifted_3', offsetY: -0.026, scaleX: 1.005, rotation: -0.055, effect: 'cheer' },
    { frameKey: 'lifted_1', offsetY: 0, rotation: 0, effect: 'cheer' },
    { frameKey: 'lifted_2', offsetY: -0.035, scaleX: 1.01, rotation: 0.055, effect: 'cheer' },
    { frameKey: 'lifted_1', offsetY: -0.06, scaleX: 0.99, rotation: 0, effect: 'cheer' },
    { frameKey: 'lifted_3', offsetY: -0.026, scaleX: 1.005, rotation: -0.055, effect: 'cheer' },
  ],
  // 专注分析（8 帧）：待机 + 眨眼 + 扫描光环，保持当前穿搭。
  focus: [
    { frameKey: 'idle_1', effect: 'focus' },
    { frameKey: 'idle_1', offsetY: -0.004, rotation: 0.012, effect: 'focus' },
    { frameKey: 'idle_1', offsetY: -0.002, effect: 'focus' },
    { frameKey: 'idle_3', effect: 'focus' },
    { frameKey: 'idle_1', effect: 'focus' },
    { frameKey: 'idle_1', offsetY: -0.004, rotation: 0.012, effect: 'focus' },
    { frameKey: 'idle_1', offsetY: -0.002, effect: 'focus' },
    { frameKey: 'idle_3', effect: 'focus' },
  ],
  // 运动休闲（8 帧，一轮 5.6s）：轻呼吸 + 闭眼放松，配合水滴气泡。
  relax: [
    { frameKey: 'idle_1', offsetY: 0, scaleX: 1, scaleY: 1, effect: 'relax' },
    { frameKey: 'idle_1', offsetY: -0.008, scaleX: 1.004, scaleY: 1.012, effect: 'relax' },
    { frameKey: 'idle_1', offsetY: -0.006, scaleX: 0.998, scaleY: 1.006, effect: 'relax' },
    { frameKey: 'idle_1', offsetY: 0, scaleX: 1, scaleY: 1, effect: 'relax' },
    { frameKey: 'idle_1', offsetY: -0.004, scaleX: 1.002, scaleY: 1.006, effect: 'relax' },
    { frameKey: 'lifted_4', offsetY: 0, scaleX: 1, scaleY: 1, effect: 'relax' },
    { frameKey: 'lifted_4', offsetY: -0.004, scaleX: 1.002, scaleY: 1.006, effect: 'relax' },
    { frameKey: 'idle_1', offsetY: -0.002, scaleX: 1, scaleY: 1.002, effect: 'relax' },
  ],
  // 休息睡眠（8 帧）：睁眼 → 闭眼垂肩 → 呼吸循环，配合上升 Zzz。
  sleep: [
    { frameKey: 'idle_1', offsetY: 0, scaleY: 1, effect: 'sleep' },
    { frameKey: 'idle_3', offsetY: 0.006, scaleY: 0.996, rotation: 0.006, effect: 'sleep' },
    { frameKey: 'idle_3', offsetY: 0.012, scaleY: 0.99, rotation: 0.012, effect: 'sleep' },
    { frameKey: 'idle_3', offsetY: 0.018, scaleY: 0.984, rotation: 0.018, effect: 'sleep' },
    { frameKey: 'idle_3', offsetY: 0.024, scaleY: 0.98, rotation: 0.02, effect: 'sleep' },
    { frameKey: 'idle_3', offsetY: 0.02, scaleY: 0.982, rotation: 0.016, effect: 'sleep' },
    { frameKey: 'idle_3', offsetY: 0.025, scaleY: 0.978, rotation: 0.02, effect: 'sleep' },
    { frameKey: 'idle_3', offsetY: 0.02, scaleY: 0.982, rotation: 0.016, effect: 'sleep' },
  ],
}

export const XIAO_XI_OUTFIT_ACTION_FRAME_COUNTS: Record<XiaoXiOutfitActionKind, number> = {
  neutral_wave: 4,
  happy: 4,
  angry_pout: 4,
  sad: 4,
  wave: 8,
  cheer: 8,
  focus: 8,
  relax: 8,
  sleep: 8,
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(1, value))
}

function normalizeFrameIndex(value: number, length: number): number {
  const raw = Number.isFinite(value) ? Math.trunc(value) : 0
  if (length <= 0) return 0
  return ((raw % length) + length) % length
}

/**
 * 解析某个交互动作在指定帧的当前穿搭姿态。
 * - 不依赖任何固定服装素材；frameKey 始终来自 XIAO_XI_OUTFIT_ACTION_POSE_KEYS；
 * - reducedMotion 时只返回当前穿搭静态 idle_1（零位移、零旋转、零特效）。
 */
export function resolveXiaoXiOutfitActionPose(
  kind: XiaoXiOutfitActionKind,
  options: XiaoXiOutfitActionPoseOptions,
): XiaoXiOutfitActionPose {
  if (options.reducedMotion) {
    return {
      frameKey: 'idle_1',
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      effect: 'none',
      progress: 0,
    }
  }
  const specs = POSE_SPECS[kind]
  const total = options.frameCount && options.frameCount > 0
    ? Math.trunc(options.frameCount)
    : XIAO_XI_OUTFIT_ACTION_FRAME_COUNTS[kind]
  const rawIndex = Number.isFinite(options.frameIndex) ? Math.trunc(options.frameIndex) : 0
  const spec = specs[normalizeFrameIndex(rawIndex, specs.length)]
  const progress = options.progress !== undefined
    ? clamp01(options.progress)
    : clamp01((rawIndex % Math.max(1, total)) / Math.max(1, total))
  return {
    frameKey: spec.frameKey,
    offsetX: spec.offsetX ?? 0,
    offsetY: spec.offsetY ?? 0,
    scaleX: spec.scaleX ?? 1,
    scaleY: spec.scaleY ?? 1,
    rotation: spec.rotation ?? 0,
    effect: spec.effect,
    progress,
  }
}

function smoothstep01(t: number): number {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}

function lerpNumber(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/**
 * 基于连续进度（progress: 0..1）的平滑姿态插值：
 * 保留关键帧的 frameKey 与 effect 不变，对 offsetX/offsetY/scaleX/scaleY/rotation
 * 在相邻关键帧间做 smoothstep 缓动插值，消除无专属动作图穿搭（如 training/review）的阶梯跳变。
 */
export function resolveXiaoXiOutfitActionSmoothPose(
  kind: XiaoXiOutfitActionKind,
  options: XiaoXiOutfitActionPoseOptions,
): XiaoXiOutfitActionPose {
  if (options.reducedMotion) {
    return resolveXiaoXiOutfitActionPose(kind, options)
  }
  const specs = POSE_SPECS[kind]
  const total = specs.length
  if (total <= 1 || options.progress === undefined || !Number.isFinite(options.progress)) {
    return resolveXiaoXiOutfitActionPose(kind, options)
  }
  const p = clamp01(options.progress)
  const scaled = p * total
  const idxA = Math.min(total - 1, Math.floor(scaled))
  const idxB = (idxA + 1) % total
  const localT = smoothstep01(scaled - Math.floor(scaled))
  const a = specs[idxA]
  const b = specs[idxB]
  return {
    frameKey: a.frameKey,
    offsetX: lerpNumber(a.offsetX ?? 0, b.offsetX ?? 0, localT),
    offsetY: lerpNumber(a.offsetY ?? 0, b.offsetY ?? 0, localT),
    scaleX: lerpNumber(a.scaleX ?? 1, b.scaleX ?? 1, localT),
    scaleY: lerpNumber(a.scaleY ?? 1, b.scaleY ?? 1, localT),
    rotation: lerpNumber(a.rotation ?? 0, b.rotation ?? 0, localT),
    effect: a.effect,
    progress: p,
  }
}

/** 固定整段素材与当前穿搭的匹配关系（唯一映射，禁止跨服装套用）。 */
export type XiaoXiFixedActionSource =
  | {
      type: 'actionSprite'
      /** characters/xiaoxi/actions 下的行动流精灵图 ID；穿搭专属图集由行动流库 outfitVariants / outfitSprites 选择。 */
      spriteId: 'neutral_wave' | 'happy' | 'angry_pout' | 'sad' | 'wave' | 'cheer' | 'focus'
      /** 源图自身帧数；调用方按需对 frameIndex 取模。 */
      frameCount: number
    }
  | {
      type: 'legacySheet'
      /** pet/actions 下的 4×2 整段动作图（休息装专属）。 */
      sheet: 'wave' | 'cheer' | 'analyze'
      /** 源图自身帧数（固定 8 帧）。 */
      frameCount: number
    }
  | { type: 'fixedSheet'; sheet: 'sleep' | 'relax' }

/**
 * 返回该穿搭可用的固定动作素材；返回 null 表示必须走当前穿搭程序化姿态（缺图安全兜底）。
 * - 四套穿搭的 wave：均在 characters/xiaoxi/actions 下，通过 wave.outfitSprites 绑定各自 8 帧变体；
 * - sport：轻招呼/开心/提醒/难过/应援沿用既有运动装专图，专注使用阶段 3 focus_sport_8f；
 * - rest：轻招呼/开心/应援/专注沿用休息装旧整段图，提醒/难过使用阶段 2 新图集；
 * - training / review：情绪四组使用阶段 2 新图集，专注/应援使用阶段 3 新图集，其余程序化。
 */
export function resolveXiaoXiFixedActionSource(
  packId: string,
  kind: XiaoXiOutfitActionKind,
): XiaoXiFixedActionSource | null {
  if (kind === 'wave') {
    return { type: 'actionSprite', spriteId: 'wave', frameCount: 8 }
  }
  if (packId === 'sport') {
    switch (kind) {
      case 'neutral_wave':
        return { type: 'actionSprite', spriteId: 'neutral_wave', frameCount: 4 }
      case 'happy':
        return { type: 'actionSprite', spriteId: 'happy', frameCount: 4 }
      case 'cheer':
        // 元气应援：花球、点赞、挥手 8 帧循环精灵图（运动装既有专属，替换旧无花球版）。
        return { type: 'actionSprite', spriteId: 'cheer', frameCount: 8 }
      case 'focus':
        // 阶段 3：运动装专注长动作 8 帧图集。
        return { type: 'actionSprite', spriteId: 'focus', frameCount: 8 }
      case 'angry_pout':
        return { type: 'actionSprite', spriteId: 'angry_pout', frameCount: 4 }
      case 'sad':
        return { type: 'actionSprite', spriteId: 'sad', frameCount: 4 }
      case 'relax':
      case 'sleep':
        return null
    }
  }
  if (packId === 'rest') {
    switch (kind) {
      case 'neutral_wave':
        return { type: 'legacySheet', sheet: 'wave', frameCount: 8 }
      case 'happy':
      case 'cheer':
        return { type: 'legacySheet', sheet: 'cheer', frameCount: 8 }
      case 'focus':
        return { type: 'legacySheet', sheet: 'analyze', frameCount: 8 }
      case 'relax':
        return { type: 'fixedSheet', sheet: 'relax' }
      case 'sleep':
        return { type: 'fixedSheet', sheet: 'sleep' }
      case 'angry_pout':
      case 'sad':
        // 阶段 2：休息装认真提醒 / 低落难过 4 帧新图集（outfitVariants.rest）。
        return { type: 'actionSprite', spriteId: kind, frameCount: 4 }
    }
  }
  if (packId === 'training' || packId === 'review') {
    switch (kind) {
      case 'neutral_wave':
      case 'happy':
      case 'angry_pout':
      case 'sad':
        // 阶段 2：训练装 / 复习装四组 4 帧情绪新图集（outfitVariants）。
        return { type: 'actionSprite', spriteId: kind, frameCount: 4 }
      case 'cheer':
        // 阶段 3：8 帧长动作新图集（336×378，baselineY=369）。
        return { type: 'actionSprite', spriteId: 'cheer', frameCount: 8 }
      case 'focus':
        return { type: 'actionSprite', spriteId: 'focus', frameCount: 8 }
      case 'relax':
      case 'sleep':
        return null
    }
  }
  return null
}
