/**
 * 小析桌宠散步巡逻素材唯一事实源。
 *
 * 素材包：xiaoxi_walk_turn_bump_complete.zip（分镜 2 组 × 10 帧：walk 组 + boundary-bump turn 组，运动装 sport）
 * - 200×200 RGBA 透明底；脚底锚点 { x: 0.5, y: 1.0 }；脚底基线 Baseline y=189。
 * - 13 个独立帧打包为 13×1 横向条图 public/pet/patrol/sport/patrol_sheet.{webp,png}。
 * - 普通散步（WALK_RIGHT/WALK_LEFT）仅播放 walk_r_1..3 / walk_l_1..3 四拍循环（默认 100ms/帧）；
 *   bump_*_brake / bump_*_pivot / turn_front / turn_l / turn_r 只属于独立 BUMP_TURN_* 状态。
 * - 无独立条图的穿搭：行走回退既有 Q 版 walk_1/walk_2 并按朝向镜像；
 *   转身按阶段镜像旧朝向 → 正面 → 新朝向（bump_* / turn_front / turn_*），不再整段定格正面 idle。
 */
import {
  XIAO_XI_WAVE_PACK_OUTFIT,
  normalizeXiaoXiWardrobeOutfit,
  type XiaoXiWardrobeOutfit,
} from './xiaoxiWardrobe'
import {
  PET_PATROL_STATES,
  petPatrolBumpTurnStateForKind,
  petPatrolStateForFacing,
  type PetPatrolStateId,
} from '@/pet/PetAnimationFSM'

export { PET_PATROL_STATES }
export { BUMP_TURN_LEFT, BUMP_TURN_RIGHT, WALK_LEFT, WALK_RIGHT } from '@/pet/PetAnimationFSM'
export type { PetPatrolStateId }

export interface XiaoxiPatrolTimedFrame {
  readonly frame: string
  readonly ms: number
}

/** 散步单帧间隔（ms）：默认 100ms，运行时可在安全区间 [80, 200]ms 内配置。 */
export const XIAOXI_PATROL_WALK_FRAME_MS = 100

/**
 * 巡逻唯一时序（严格拆分行走与边界碰撞转向）：
 * - 向右散步只循环 walk_r_1 → walk_r_2 → walk_r_3 → walk_r_2；向左只循环 walk_l_1 → walk_l_2 → walk_l_3 → walk_l_2（固定 100ms/帧）；
 * - 边界碰边转入独立 BUMP_TURN_RIGHT / BUMP_TURN_LEFT 状态（4 帧共 540ms：180 刹停 → 130 蓄力 → 110 正面 → 120 出步）；
 * - 普通散步帧区间内绝不包含 bump_*_brake / bump_*_pivot / turn_front / turn_r / turn_l。
 */
export const XIAOXI_PATROL_SEQUENCE = {
  walkRightLoop: [
    { frame: 'walk_r_1', ms: XIAOXI_PATROL_WALK_FRAME_MS },
    { frame: 'walk_r_2', ms: XIAOXI_PATROL_WALK_FRAME_MS },
    { frame: 'walk_r_3', ms: XIAOXI_PATROL_WALK_FRAME_MS },
    { frame: 'walk_r_2', ms: XIAOXI_PATROL_WALK_FRAME_MS },
  ],
  // 右边界碰边（BUMP_TURN_RIGHT）：bump_r_* → turn_front → turn_l（转向左）。
  turnRightToLeft: [
    { frame: 'bump_r_brake', ms: 180 },
    { frame: 'bump_r_pivot', ms: 130 },
    { frame: 'turn_front', ms: 110 },
    { frame: 'turn_l', ms: 120 },
  ],
  walkLeftLoop: [
    { frame: 'walk_l_1', ms: XIAOXI_PATROL_WALK_FRAME_MS },
    { frame: 'walk_l_2', ms: XIAOXI_PATROL_WALK_FRAME_MS },
    { frame: 'walk_l_3', ms: XIAOXI_PATROL_WALK_FRAME_MS },
    { frame: 'walk_l_2', ms: XIAOXI_PATROL_WALK_FRAME_MS },
  ],
  // 左边界碰边（BUMP_TURN_LEFT）：bump_l_* → turn_front → turn_r（转向右）。
  turnLeftToRight: [
    { frame: 'bump_l_brake', ms: 180 },
    { frame: 'bump_l_pivot', ms: 130 },
    { frame: 'turn_front', ms: 110 },
    { frame: 'turn_r', ms: 120 },
  ],
} as const satisfies Record<string, readonly XiaoxiPatrolTimedFrame[]>

export type XiaoxiPatrolSegmentKey = keyof typeof XIAOXI_PATROL_SEQUENCE
export type XiaoxiPatrolTurnKind = 'rightToLeft' | 'leftToRight'
export type XiaoxiPatrolOutfit = XiaoXiWardrobeOutfit

/**
 * 与切片脚本 `frontend/scripts/preprocess_xiaoxi_patrol_pack.py` 的雪碧图列顺序严格一致：
 * 1-3 向右散步 → 4-6 向左散步；
 * 7-10 右边界碰边转向左（bump_r_brake → bump_r_pivot → turn_front → turn_l，4 帧连续）；
 * 11-13 左边界碰边转向右（bump_l_brake → bump_l_pivot → turn_r；正面 turn_front 复用第 9 格）。
 */
export const XIAOXI_PATROL_FRAME_KEYS = [
  'walk_r_1',
  'walk_r_2',
  'walk_r_3',
  'walk_l_1',
  'walk_l_2',
  'walk_l_3',
  'bump_r_brake',
  'bump_r_pivot',
  'turn_front',
  'turn_l',
  'bump_l_brake',
  'bump_l_pivot',
  'turn_r',
] as const

export type XiaoxiPatrolFrameKey = (typeof XIAOXI_PATROL_FRAME_KEYS)[number]
export const XIAOXI_PATROL_FRAME_KEY_SET: ReadonlySet<string> = new Set(XIAOXI_PATROL_FRAME_KEYS)

/** 普通散步帧（左右各 3 帧）：只能出现在 WALK_LEFT / WALK_RIGHT 状态。 */
export const XIAOXI_PATROL_WALK_FRAME_KEYS = ['walk_r_1', 'walk_r_2', 'walk_r_3', 'walk_l_1', 'walk_l_2', 'walk_l_3'] as const
/** 碰边/转身帧：只能出现在 BUMP_TURN_LEFT / BUMP_TURN_RIGHT 状态，禁止混入普通散步循环。 */
export const XIAOXI_PATROL_BUMP_TURN_FRAME_KEYS = [
  'bump_r_brake', 'bump_r_pivot', 'bump_l_brake', 'bump_l_pivot', 'turn_front', 'turn_l', 'turn_r',
] as const
/** 自主行为 5 帧转身键（右→左 turn_r2l_1..5 / 左→右 turn_l2r_1..5）。 */
export const XIAOXI_AUTONOMY_TURN_FRAME_KEYS = [
  'turn_r2l_1', 'turn_r2l_2', 'turn_r2l_3', 'turn_r2l_4', 'turn_r2l_5',
  'turn_l2r_1', 'turn_l2r_2', 'turn_l2r_3', 'turn_l2r_4', 'turn_l2r_5',
] as const

export function isXiaoXiPatrolWalkFrameKey(value: unknown): value is XiaoxiPatrolFrameKey {
  return typeof value === 'string' && (XIAOXI_PATROL_WALK_FRAME_KEYS as readonly string[]).includes(value)
}

export function isXiaoXiPatrolBumpTurnFrameKey(value: unknown): value is XiaoxiPatrolFrameKey {
  return typeof value === 'string' && (
    (XIAOXI_PATROL_BUMP_TURN_FRAME_KEYS as readonly string[]).includes(value)
    || (XIAOXI_AUTONOMY_TURN_FRAME_KEYS as readonly string[]).includes(value)
  )
}

/**
 * 方案 B 唯一事实源：13 张巡逻 PNG 与 10 帧自主转身帧的实际像素朝向。
 * - 右向：walk_r_* / bump_r_* / turn_r（脸/脚尖/伸手朝屏幕右侧）；
 * - 左向：walk_l_* / bump_l_* / turn_l（脸/脚尖/伸手朝屏幕左侧）；
 * - 正面：turn_front。
 * 这些帧本身已是分阶段预烘焙朝向，Canvas 与 DOM 均不得再对其叠加水平翻转。
 */
export type XiaoxiPatrolBakedFacing = 'left' | 'right' | 'front'
export const XIAOXI_PATROL_BAKED_FACING: Readonly<Record<XiaoxiPatrolFrameKey, XiaoxiPatrolBakedFacing>> = {
  walk_r_1: 'right',
  walk_r_2: 'right',
  walk_r_3: 'right',
  walk_l_1: 'left',
  walk_l_2: 'left',
  walk_l_3: 'left',
  bump_r_brake: 'right',
  bump_r_pivot: 'right',
  bump_l_brake: 'left',
  bump_l_pivot: 'left',
  turn_front: 'front',
  turn_l: 'left',
  turn_r: 'right',
}
const XIAOXI_AUTONOMY_TURN_BAKED_FACING: Readonly<Record<string, XiaoxiPatrolBakedFacing>> = {
  turn_r2l_1: 'right',
  turn_r2l_2: 'right',
  turn_r2l_3: 'front',
  turn_r2l_4: 'left',
  turn_r2l_5: 'left',
  turn_l2r_1: 'left',
  turn_l2r_2: 'left',
  turn_l2r_3: 'front',
  turn_l2r_4: 'right',
  turn_l2r_5: 'right',
}

export function xiaoXiPatrolBakedFacing(frameKey: string | null | undefined): XiaoxiPatrolBakedFacing | null {
  if (isXiaoXiPatrolFrameKey(frameKey)) return XIAOXI_PATROL_BAKED_FACING[frameKey]
  if (typeof frameKey === 'string' && frameKey in XIAOXI_AUTONOMY_TURN_BAKED_FACING) {
    return XIAOXI_AUTONOMY_TURN_BAKED_FACING[frameKey] ?? null
  }
  return null
}

export interface XiaoxiPatrolFrameConfig {
  readonly bakedFacing: XiaoxiPatrolBakedFacing
  /**
   * 可选的视觉重心补偿（单位：200×200 源帧像素，正值向右）。
   * 依据每帧头/脚不透明像素重心的折中偏移实测：抵消纯侧身 → bump → turn_front → 反向侧身切换时
   * 的脚底/头中心左右瞬移；缺省/0 表示不补偿。渲染时按 visualSize / 200 等比缩放。
   */
  readonly anchorOffsetX?: number
}

/**
 * 13 帧巡逻帧元数据唯一事实源（朝向 + 可选 anchorOffsetX）。
 * 实测（alpha>40，头部上 42% 与脚部底 12% 加权中心取平均后相对源帧中心 x=100 的偏移）：
 * walk_r 偏右约 1.8px、walk_l 偏左约 2.8px；bump_pivot 摆幅最大约 ±4px；
 * 补偿后 turn_l(+2.7) → walk_l_1(+2.8)、turn_r(-0.7) → walk_r_1(-1.8) 衔接连续。
 */
export const XIAOXI_PATROL_FRAME_CONFIG: Readonly<Record<XiaoxiPatrolFrameKey, XiaoxiPatrolFrameConfig>> = {
  walk_r_1: { bakedFacing: 'right', anchorOffsetX: -1.8 },
  walk_r_2: { bakedFacing: 'right', anchorOffsetX: -1.1 },
  walk_r_3: { bakedFacing: 'right', anchorOffsetX: -0.4 },
  walk_l_1: { bakedFacing: 'left', anchorOffsetX: 2.8 },
  walk_l_2: { bakedFacing: 'left', anchorOffsetX: 3.1 },
  walk_l_3: { bakedFacing: 'left', anchorOffsetX: 2.4 },
  bump_r_brake: { bakedFacing: 'right', anchorOffsetX: 0.5 },
  bump_r_pivot: { bakedFacing: 'right', anchorOffsetX: -2.1 },
  bump_l_brake: { bakedFacing: 'left', anchorOffsetX: 1.6 },
  bump_l_pivot: { bakedFacing: 'left', anchorOffsetX: 4.1 },
  turn_front: { bakedFacing: 'front', anchorOffsetX: 1 },
  turn_l: { bakedFacing: 'left', anchorOffsetX: 2.7 },
  turn_r: { bakedFacing: 'right', anchorOffsetX: -0.7 },
}

export function xiaoXiPatrolAnchorOffsetX(frameKey: string | null | undefined): number {
  if (!isXiaoXiPatrolFrameKey(frameKey)) return 0
  const offset = XIAOXI_PATROL_FRAME_CONFIG[frameKey].anchorOffsetX
  return typeof offset === 'number' && Number.isFinite(offset) ? offset : 0
}

export const XIAOXI_PATROL_CELL_SIZE = 200
export const XIAOXI_PATROL_BASELINE_Y = 189
export const XIAOXI_PATROL_ANCHOR = { x: 0.5, y: 1.0 } as const
export const XIAOXI_PATROL_COLUMNS = XIAOXI_PATROL_FRAME_KEYS.length
export const XIAOXI_PATROL_SHEET_WIDTH = XIAOXI_PATROL_CELL_SIZE * XIAOXI_PATROL_COLUMNS
export const XIAOXI_PATROL_SHEET_HEIGHT = XIAOXI_PATROL_CELL_SIZE
export const XIAOXI_PATROL_ASSET_VERSION = 'patrol-v6-20261231'
/** 已提供独立 13 帧巡逻条图的规范穿搭 id（casual 对应素材包目录 training）。 */
export const XIAOXI_PATROL_PACK_OUTFITS: readonly XiaoXiWardrobeOutfit[] = ['sport', 'casual']

/** 温和转身（非边界到达 targetX 驻留结束后的 2 帧转身）；同属 BUMP_TURN_* 转身状态，不混入散步循环。 */
export const XIAOXI_PATROL_GENTLE_TURN = {
  rightToLeft: [
    { frame: 'turn_front', ms: 90 },
    { frame: 'turn_l', ms: 100 },
  ],
  leftToRight: [
    { frame: 'turn_front', ms: 90 },
    { frame: 'turn_r', ms: 100 },
  ],
} as const satisfies Record<string, readonly XiaoxiPatrolTimedFrame[]>

/** 状态 → 帧区间唯一映射（普通散步与碰边/转身严格拆分）。 */
export const XIAOXI_PATROL_STATE_SEQUENCES = {
  [PET_PATROL_STATES.IDLE]: [] as readonly XiaoxiPatrolTimedFrame[],
  [PET_PATROL_STATES.WALK_RIGHT]: XIAOXI_PATROL_SEQUENCE.walkRightLoop,
  [PET_PATROL_STATES.WALK_LEFT]: XIAOXI_PATROL_SEQUENCE.walkLeftLoop,
  [PET_PATROL_STATES.BUMP_TURN_RIGHT]: XIAOXI_PATROL_SEQUENCE.turnRightToLeft,
  [PET_PATROL_STATES.BUMP_TURN_LEFT]: XIAOXI_PATROL_SEQUENCE.turnLeftToRight,
} as const satisfies Record<PetPatrolStateId, readonly XiaoxiPatrolTimedFrame[]>

export function xiaoXiPatrolStateForFacing(facing: 1 | -1): 'WALK_LEFT' | 'WALK_RIGHT' {
  return petPatrolStateForFacing(facing)
}

export function xiaoXiPatrolBumpTurnStateForKind(kind: 'rightToLeft' | 'leftToRight'): 'BUMP_TURN_LEFT' | 'BUMP_TURN_RIGHT' {
  return petPatrolBumpTurnStateForKind(kind)
}

/** 某状态允许的帧键；用于运行时守卫与单测断言（WALK 状态绝不返回 bump/turn 帧）。 */
export function xiaoXiPatrolStateFrameKeys(state: PetPatrolStateId): readonly string[] {
  return XIAOXI_PATROL_STATE_SEQUENCES[state].map((entry) => entry.frame)
}

export function isXiaoXiPatrolFrameKey(value: unknown): value is XiaoxiPatrolFrameKey {
  return typeof value === 'string' && XIAOXI_PATROL_FRAME_KEY_SET.has(value)
}

export function xiaoXiPatrolSegmentDurationMs(segment: readonly XiaoxiPatrolTimedFrame[]): number {
  return segment.reduce((total, entry) => total + Math.max(0, entry.ms), 0)
}

export function xiaoXiPatrolOutfitSupportsPack(outfit: string | null | undefined): boolean {
  const normalized = normalizeXiaoXiWardrobeOutfit(outfit)
  return XIAOXI_PATROL_PACK_OUTFITS.includes(normalized)
}

function publicAsset(path: string): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '')
  const url = `${base}/${path.replace(/^\/+/, '')}`
  return `${url}${url.includes('?') ? '&' : '?'}v=${XIAOXI_PATROL_ASSET_VERSION}`
}

/** 已提供独立 13 帧巡逻条图的穿搭返回 webp/png 候选（casual → /pet/patrol/training/）；其他穿搭返回空并走旧图集回退。 */
export function xiaoXiPatrolSheetCandidates(outfit: string | null | undefined): string[] {
  const normalized = normalizeXiaoXiWardrobeOutfit(outfit)
  if (!XIAOXI_PATROL_PACK_OUTFITS.includes(normalized)) return []
  const pack = XIAO_XI_WAVE_PACK_OUTFIT[normalized]
  return [
    publicAsset(`/pet/patrol/${pack}/patrol_sheet.webp`),
    publicAsset(`/pet/patrol/${pack}/patrol_sheet.png`),
  ]
}

/** DOM 降级层逐帧 URL（单个 200×200 帧，无需 background-position 裁切）。 */
export function xiaoXiPatrolFrameUrl(
  outfit: string | null | undefined,
  frameKey: string,
  format: 'webp' | 'png' = 'webp',
): string {
  const normalized = normalizeXiaoXiWardrobeOutfit(outfit)
  if (!XIAOXI_PATROL_PACK_OUTFITS.includes(normalized) || !isXiaoXiPatrolFrameKey(frameKey)) return ''
  const pack = XIAO_XI_WAVE_PACK_OUTFIT[normalized]
  return publicAsset(`/pet/patrol/${pack}/frames/${frameKey}.${format}`)
}

export interface XiaoxiPatrolDrawResolution {
  /** 传给 PetRenderer.drawPose 的 pose 键：条图帧键或主图集旧 pose。 */
  pose: string
  /** 是否需要水平翻转（旧 Q 版直行帧素材本身朝左，向右时翻转；原生巡逻帧已按 XIAOXI_PATROL_BAKED_FACING 预烘焙，恒为 false）。 */
  mirror: boolean
  /** 是否命中独立巡逻条图帧。 */
  nativePatrol: boolean
}

/** 旧主图集 walk_3 在多套穿搭中偏正面朝向（L%=0.49~0.55），混入循环会造成侧面↔正面来回扭头抽搐；仅保留朝向一致的 walk_1/walk_2。 */
export const XIAOXI_PATROL_FALLBACK_WALK_POSES = ['walk_1', 'walk_2', 'walk_1', 'walk_2'] as const

export function xiaoXiPatrolLegacyWalkPose(frameKey: string): string {
  if (frameKey.endsWith('_1')) return 'walk_1'
  if (frameKey.endsWith('_2')) return 'walk_2'
  if (frameKey.endsWith('_3')) return 'walk_1'
  return 'walk_2'
}

/** 按 4 拍索引取旧直行帧：0→walk_1、1→walk_2、2→walk_1、3→walk_2（避开正面扭头帧 walk_3 与转身帧 walk_4）。 */
export function xiaoXiPatrolFallbackWalkPoseByIndex(index?: number, frameKey = ''): string {
  if (typeof index === 'number' && Number.isFinite(index)) {
    const safe = ((Math.trunc(index) % XIAOXI_PATROL_FALLBACK_WALK_POSES.length) + XIAOXI_PATROL_FALLBACK_WALK_POSES.length) % XIAOXI_PATROL_FALLBACK_WALK_POSES.length
    return XIAOXI_PATROL_FALLBACK_WALK_POSES[safe] ?? 'walk_2'
  }
  return xiaoXiPatrolLegacyWalkPose(frameKey)
}

/**
 * 无独立侧身/转身帧时的镜像转身过渡（旧 Q 版素材本身朝左，向右时镜像一次）。
 *
 * 与原生 4 段转身视觉节奏对齐：旧朝向刹停步 → 旧朝向蓄力步 → 正面帧 → 新朝向出步。
 * 朝向一律取帧键自己的 bakedFacing（bump_* 属于旧朝向，turn_l/turn_r 属于新朝向），
 * 不能取 pet.direction——控制器在整个转身结束时才翻面，否则最后 120ms 的新朝向出步会被反向镜像。
 */
export interface XiaoxiPatrolFallbackTurnPose {
  pose: string
  mirror: boolean
}

export function xiaoXiPatrolFallbackTurnPose(frameKey: string): XiaoxiPatrolFallbackTurnPose | null {
  if (!isXiaoXiPatrolBumpTurnFrameKey(frameKey)) return null
  const baked = xiaoXiPatrolBakedFacing(frameKey)
  if (!baked || baked === 'front') return { pose: 'idle', mirror: false }
  // brake / 5 帧首帧保留上一拍步态（walk_2），pivot / 其余转身帧收步出步（walk_1）。
  const pose = frameKey.endsWith('_brake') || frameKey.endsWith('_1') ? 'walk_2' : 'walk_1'
  return { pose, mirror: baked === 'right' }
}

/**
 * 将控制器帧键解析为当前穿搭实际可绘制的 pose：
 * - sport 且条图就绪：直接使用原生巡逻帧（帧已带正确朝向，不镜像）；
 * - 无独立素材（training/review/rest 或条图未就绪）：
 *   walk_r_* / walk_l_* → 既有 Q 版 walk_1/walk_2/walk_1/walk_2（素材本身朝左，按移动方向镜像）；
 *   bump_* / turn_l / turn_r → 对应阶段镜像 walk_1/walk_2（旧朝向 → 新朝向过渡），turn_front → idle。
 *   这样缺帧素材也能看到转身，而不是整段 540ms 定在正面 idle 上。
 */
export function resolveXiaoXiPatrolDraw(
  frameKey: string,
  packReady: boolean,
  facing: 'left' | 'right',
  walkFrameIndex?: number,
): XiaoxiPatrolDrawResolution {
  if (packReady && isXiaoXiPatrolFrameKey(frameKey)) {
    return { pose: frameKey, mirror: false, nativePatrol: true }
  }
  if (frameKey.startsWith('walk_')) {
    return {
      pose: xiaoXiPatrolFallbackWalkPoseByIndex(walkFrameIndex, frameKey),
      mirror: facing === 'right',
      nativePatrol: false,
    }
  }
  const turnPose = xiaoXiPatrolFallbackTurnPose(frameKey)
  if (turnPose) {
    return { pose: turnPose.pose, mirror: turnPose.mirror, nativePatrol: false }
  }
  return { pose: 'idle', mirror: false, nativePatrol: false }
}

/** DOM 降级层：无独立素材时的旧穿搭动作键映射（walk_a/b/c 四拍循环）。 */
export function xiaoXiPatrolLegacyDomAction(frameKey: string): string {
  if (frameKey.endsWith('_1')) return 'walk_a'
  if (frameKey.endsWith('_2')) return 'walk_b'
  if (frameKey.endsWith('_3')) return 'walk_c'
  return 'idle'
}
