import type { PetAnimationStateConfig, PetAnimationStateId } from '@/pet/animationConfig'

/**
 * Canvas 渲染相关纯计算（不依赖 DOM / Vue，可在 Vitest/jsdom 中直接测试）。
 * 包含：DPR 画布度量、帧解析、缓动、程序化 Squash & Stretch / 呼吸 / 晃动 / 阴影、被子场景布局。
 */

export interface CanvasMetrics {
  width: number
  height: number
  dpr: number
  scaleX: number
  scaleY: number
}

export const PET_MAX_DPR = 2

/** 计算物理像素画布与 DPR：canvas 像素 = CSS × min(DPR, 2)，避免高 DPR 设备显存浪费，同时不模糊。 */
export function computeCanvasMetrics(
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio = 1,
  maxDpr = PET_MAX_DPR,
): CanvasMetrics {
  const safeW = Number.isFinite(cssWidth) && cssWidth > 0 ? cssWidth : 0
  const safeH = Number.isFinite(cssHeight) && cssHeight > 0 ? cssHeight : 0
  const rawDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1
  const cap = Number.isFinite(maxDpr) && maxDpr > 0 ? Math.min(2.5, Math.max(1, maxDpr)) : PET_MAX_DPR
  const dpr = Math.min(rawDpr, cap)
  return {
    width: Math.round(safeW * dpr),
    height: Math.round(safeH * dpr),
    dpr,
    scaleX: safeW > 0 ? (safeW * dpr) / safeW : 1,
    scaleY: safeH > 0 ? (safeH * dpr) / safeH : 1,
  }
}

export interface ResolvedPoseFrame {
  pose: string
  index: number
  /** 0..1（仅非循环状态）；循环状态恒为 0。 */
  progress: number
}

/** 按 FPS 与 elapsedMs 解析当前应显示的 pose；循环回绕，非循环夹紧到最后一帧。 */
export function resolvePoseFrame(
  state: Pick<PetAnimationStateConfig, 'poses' | 'fps' | 'loop' | 'durationMs'>,
  elapsedMs: number,
): ResolvedPoseFrame {
  const poses = state.poses?.length ? state.poses : ['idle']
  const fps = Number.isFinite(state.fps) && state.fps > 0 ? state.fps : 1
  const t = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0
  const raw = Math.floor((t / 1000) * fps)
  const index = state.loop
    ? ((raw % poses.length) + poses.length) % poses.length
    : Math.max(0, Math.min(poses.length - 1, raw))
  const progress = state.loop || !state.durationMs ? 0 : Math.min(1, Math.max(0, t / state.durationMs))
  return { pose: poses[index] ?? poses[0], index, progress }
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * clamp01(t)
}

export function easeOutCubic(t: number): number {
  const x = clamp01(t)
  return 1 - Math.pow(1 - x, 3)
}

export function easeInOutQuad(t: number): number {
  const x = clamp01(t)
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2
}

export interface PetPoseMotionInput {
  state: PetAnimationStateId
  elapsedMs: number
  /** 非循环状态进度 0..1；缺省按 elapsedMs / 900 估算（impact_fall 用）。 */
  progress?: number
  /** 下落垂直速度（px/s，正值向下），用于拉伸程度与阴影衰减。 */
  verticalSpeed?: number
  /** 散步步态相位 0..1（与 WalkCycle 共用同一时钟）；缺省按 880ms 周期估算。 */
  phase?: number
  reducedMotion?: boolean
}

export interface PetPoseMotion {
  scaleX: number
  scaleY: number
  /** 弧度 */
  rotation: number
  offsetX: number
  offsetY: number
  shadowScale: number
  shadowOpacity: number
}

/**
 * 程序化姿态变换（在没有全帧美术前，用关键帧 + 缓动补足起承转合）：
 * - idle / sleeping：呼吸缩放；
 * - walk：轻微上下起伏；
 * - grabbed：悬空轻晃（只做位移/小角度旋转，不做非等比缩放，保持 Q 版头身比）；
 * - falling：随下落速度衰减阴影 + 极轻微摆动（取消 squash & stretch 拉长/压扁，避免“压缩画风”）；
 * - impact_fall：触地阴影扩散 + 阻尼回弹摆动（不压扁角色）；
 * - recover：起身拍灰的轻微摆动；
 * - reducedMotion：全部收敛为静止（仅保留姿态帧切换）。
 */
export function computePoseMotion(input: PetPoseMotionInput): PetPoseMotion {
  const base: PetPoseMotion = {
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    offsetX: 0,
    offsetY: 0,
    shadowScale: 1,
    shadowOpacity: 0.85,
  }
  if (input.reducedMotion) return base
  const t = Number.isFinite(input.elapsedMs) ? Math.max(0, input.elapsedMs) : 0
  const sec = t / 1000

  switch (input.state) {
    case 'idle':
    case 'thinking':
    case 'happy': {
      const breath = Math.sin((sec * Math.PI * 2) / 3.8)
      return {
        scaleX: 1 - 0.004 * breath,
        scaleY: 1 + 0.012 * breath,
        rotation: 0,
        offsetX: 0,
        offsetY: 0,
        shadowScale: 1 + 0.03 * breath,
        shadowOpacity: 0.82 + 0.06 * breath,
      }
    }
    case 'sleeping_loop': {
      const breath = Math.sin((sec * Math.PI * 2) / 4.4)
      return {
        scaleX: 1 - 0.006 * breath,
        scaleY: 1 + 0.018 * breath,
        rotation: 0,
        offsetX: 0,
        offsetY: 0,
        shadowScale: 1 + 0.04 * breath,
        shadowOpacity: 0.68 + 0.06 * breath,
      }
    }
    case 'walk': {
      // 呼吸/起伏必须与 WalkCycle 同相位（4 帧 × 220ms = 880ms），每周期随左右脚接触起伏两次；
      // 之前独立 4.2Hz（238ms）正弦与 150ms 帧率互相拍频，叠加 3px 抬升会呈现高频鬼畜抖动。
      const phase = Number.isFinite(input.phase)
        ? clamp01(input.phase as number)
        : ((t % 880) / 880)
      const stepWave = 0.5 - 0.5 * Math.cos(phase * Math.PI * 4)
      return {
        scaleX: 1 - 0.003 * stepWave,
        scaleY: 1 + 0.006 * stepWave,
        rotation: 0,
        offsetX: 0,
        offsetY: stepWave === 0 ? 0 : -0.9 * stepWave,
        shadowScale: 1 + 0.012 * stepWave,
        shadowOpacity: 0.85 - 0.02 * stepWave,
      }
    }
    case 'run': {
      // 慢跑 3 帧 × 110ms = 330ms 一个循环；同样只做贴地微起伏，不整身弹跳。
      const phase = ((t % 330) / 330)
      const stepWave = 0.5 - 0.5 * Math.cos(phase * Math.PI * 4)
      return {
        scaleX: 1 - 0.005 * stepWave,
        scaleY: 1 + 0.01 * stepWave,
        rotation: 0,
        offsetX: 0,
        offsetY: stepWave === 0 ? 0 : -1.2 * stepWave,
        shadowScale: 1 + 0.018 * stepWave,
        shadowOpacity: 0.86 - 0.03 * stepWave,
      }
    }
    case 'grabbed': {
      const sway = Math.sin(sec * Math.PI * 2 * 2.4)
      const kick = Math.sin(sec * Math.PI * 2 * 3.1 + 0.6)
      return {
        // 拎起时只轻晃，不缩放角色本体，避免 Q 版在悬空瞬间被拉长/压扁。
        scaleX: 1,
        scaleY: 1,
        rotation: sway * 0.11,
        offsetX: sway * 3.2,
        offsetY: -1.5 + kick * 1.2,
        shadowScale: 0.55,
        shadowOpacity: 0.32,
      }
    }
    case 'falling': {
      const speed = Math.max(0, input.verticalSpeed ?? 520)
      const stretch = clamp01(speed / 1800)
      return {
        // 下落只收阴影与小幅摆动，保持 1:1 原始比例（旧版 scaleX 0.9 / scaleY 1.18 会压歪脸和身体）。
        scaleX: 1,
        scaleY: 1,
        rotation: Math.sin(sec * Math.PI * 2 * 3) * 0.02,
        offsetX: 0,
        offsetY: 0,
        shadowScale: 0.62 - 0.24 * stretch,
        shadowOpacity: 0.4 - 0.18 * stretch,
      }
    }
    case 'impact_fall': {
      const progress = clamp01(input.progress ?? t / 900)
      // 触地瞬间（前 8%）阴影扩散，35% 后柔和解压；角色只做阻尼小角度摆动，不做压扁缩放。
      const settle = progress < 0.35 ? Math.min(1, progress / 0.08) : Math.max(0, 1 - (progress - 0.35) / 0.65)
      const damp = 1 - progress * 0.75
      return {
        scaleX: 1,
        scaleY: 1,
        rotation: Math.sin(sec * Math.PI * 2 * 5.5) * 0.032 * damp,
        offsetX: Math.sin(sec * Math.PI * 2 * 6) * 1.8 * damp,
        offsetY: 0,
        shadowScale: 1 + 0.14 * settle,
        shadowOpacity: Math.min(0.95, 0.84 + 0.1 * settle),
      }
    }
    case 'recover': {
      const settle = 1 - clamp01(input.progress ?? t / 1100)
      return {
        scaleX: 1,
        scaleY: 1,
        rotation: Math.sin(sec * Math.PI * 2 * 4.5) * 0.04 * settle,
        offsetX: Math.sin(sec * Math.PI * 2 * 6) * 1.4 * settle,
        offsetY: -Math.abs(Math.sin(sec * Math.PI * 2 * 2.2)) * 1.6 * settle,
        shadowScale: 1 - 0.04 * settle,
        shadowOpacity: 0.82 - 0.06 * settle,
      }
    }
    case 'wake_up': {
      const stretch = Math.sin(clamp01(input.progress ?? t / 1300) * Math.PI)
      return {
        scaleX: 1 - 0.03 * stretch,
        scaleY: 1 + 0.05 * stretch,
        rotation: 0,
        offsetX: 0,
        offsetY: -2 * stretch,
        shadowScale: 1 + 0.02 * stretch,
        shadowOpacity: 0.8,
      }
    }
    case 'seek_blanket':
    case 'grab_blanket':
    case 'cover_blanket': {
      const breath = Math.sin((sec * Math.PI * 2) / 3.6)
      return {
        scaleX: 1 - 0.004 * breath,
        scaleY: 1 + 0.012 * breath,
        rotation: 0,
        offsetX: 0,
        offsetY: 0,
        shadowScale: 0.95 + 0.03 * breath,
        shadowOpacity: 0.72 + 0.04 * breath,
      }
    }
    default:
      return base
  }
}

export interface PetPatrolPoseMotionInput {
  /** 当前巡逻帧键（walk_r_2 / bump_r_brake / bump_l_pivot / turn_front ...）。 */
  frameKey: string
  /** 转身当前阶段内部进度 0..1（bump_brake / bump_pivot）；缺省 0。 */
  stageProgress?: number
  /** prefers-reduced-motion：关闭全部微弹性与位移，仅保留静态帧硬切。 */
  reducedMotion?: boolean
}

/** 巡逻步态：过渡帧 walk_2 轻微上浮 -2px，跨步帧 walk_1/3 落回 0。 */
export const PATROL_WALK_PASSING_OFFSET_Y = -2
/** bump_brake：脚底锚点轻微水平压扁回弹 scaleX 1.06 → 0.96 → 1.0。 */
export const PATROL_BUMP_BRAKE_SCALE_X = [1.06, 0.96, 1.0] as const
/** bump_brake：脚底锚点轻微纵向拉伸回弹 scaleY 0.94 → 1.03 → 1.0。 */
export const PATROL_BUMP_BRAKE_SCALE_Y = [0.94, 1.03, 1.0] as const
/** bump_pivot：轻盈小跳 offsetY 0 → -5px → 0（ease-out / ease-in）。 */
export const PATROL_BUMP_PIVOT_OFFSET_Y = -5

/**
 * 运动装 13 帧巡逻的微物理姿态（纯 transform，围绕脚底锚点 {0.5, 1.0} 应用）：
 * - walk_2（左右对称）：offsetY = -2px（过渡帧上浮），walk_1/3 回落 0；
 * - bump_brake：0..0.42 ease-out 压扁（scaleX 1.06→0.96 / scaleY 0.94→1.03），
 *   0.42..1 ease-in-out 回弹到 1.0；
 * - bump_pivot：0..0.5 ease-out 上升至 -5px，0.5..1 ease-in 落回 0；
 * - turn_front / turn_l / turn_r 及 idle：恒等变换；
 * - reducedMotion：恒等变换。
 * 所有输出仅为 scale/offset，不产生 opacity/alpha 交叉淡化，帧间保持硬切。
 */
export function computePatrolPoseMotion(input: PetPatrolPoseMotionInput): PetPoseMotion {
  const base: PetPoseMotion = {
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    offsetX: 0,
    offsetY: 0,
    shadowScale: 1,
    shadowOpacity: 0.85,
  }
  if (input.reducedMotion) return base
  const frameKey = typeof input.frameKey === 'string' ? input.frameKey : ''
  const progress = clamp01(input.stageProgress ?? 0)

  if (frameKey.startsWith('walk_')) {
    if (frameKey.endsWith('_2')) {
      return {
        ...base,
        offsetY: PATROL_WALK_PASSING_OFFSET_Y,
        shadowScale: 0.985,
        shadowOpacity: 0.84,
      }
    }
    return base
  }

  if (frameKey.startsWith('bump_') && frameKey.endsWith('_brake')) {
    if (progress <= 0.42) {
      const e = easeOutCubic(progress / 0.42)
      return {
        ...base,
        scaleX: lerp(PATROL_BUMP_BRAKE_SCALE_X[0], PATROL_BUMP_BRAKE_SCALE_X[1], e),
        scaleY: lerp(PATROL_BUMP_BRAKE_SCALE_Y[0], PATROL_BUMP_BRAKE_SCALE_Y[1], e),
      }
    }
    const e = easeInOutQuad((progress - 0.42) / 0.58)
    return {
      ...base,
      scaleX: lerp(PATROL_BUMP_BRAKE_SCALE_X[1], PATROL_BUMP_BRAKE_SCALE_X[2], e),
      scaleY: lerp(PATROL_BUMP_BRAKE_SCALE_Y[1], PATROL_BUMP_BRAKE_SCALE_Y[2], e),
    }
  }

  if (frameKey.startsWith('bump_') && frameKey.endsWith('_pivot')) {
    if (progress <= 0.5) {
      const t = progress / 0.5
      const rise = 1 - (1 - t) * (1 - t)
      return {
        ...base,
        offsetY: (PATROL_BUMP_PIVOT_OFFSET_Y * rise) || 0,
        shadowScale: 1 - 0.035 * rise,
        shadowOpacity: 0.85 - 0.02 * rise,
      }
    }
    const t = (progress - 0.5) / 0.5
    const fall = 1 - t * t
    return {
      ...base,
      offsetY: (PATROL_BUMP_PIVOT_OFFSET_Y * fall) || 0,
      shadowScale: 1 - 0.035 * fall,
      shadowOpacity: 0.85 - 0.02 * fall,
    }
  }

  return base
}

export interface PetScenePoint {
  x: number
  y: number
}

export interface PetScene {
  /** 桌宠睡觉休息点（脚下锚点） */
  rest: PetScenePoint
  /** 被子初始停靠点（脚下锚点，靠左时放右侧） */
  blanketHome: PetScenePoint
  groundY: number
}

export const PET_BLANKET_OFFSET = 96
export const PET_SCENE_MARGIN = 24
export const PET_GROUND_OFFSET = 8

/** 计算被子场景：休息点=桌宠锚点（地面线），被子初始在桌宠一侧 96px 处并限制在视口内；靠左时自动改放右侧。 */
export function computeBlanketScene(
  anchor: PetScenePoint,
  viewport: { width: number; height: number },
  options: { groundOffset?: number; margin?: number; blanketOffset?: number } = {},
): PetScene {
  const groundOffset = options.groundOffset ?? PET_GROUND_OFFSET
  const margin = options.margin ?? PET_SCENE_MARGIN
  const offset = options.blanketOffset ?? PET_BLANKET_OFFSET
  const width = Math.max(1, viewport.width)
  const groundY = Math.max(0, viewport.height - groundOffset)
  const restX = Math.min(width - margin, Math.max(margin, Number.isFinite(anchor.x) ? anchor.x : width / 2))
  const rest: PetScenePoint = { x: restX, y: groundY }
  const leftCandidate = restX - offset
  const rightCandidate = restX + offset
  const useLeft = leftCandidate >= margin
  let blanketX = useLeft ? leftCandidate : rightCandidate
  blanketX = Math.min(width - margin, Math.max(margin, blanketX))
  return { rest, blanketHome: { x: blanketX, y: groundY }, groundY }
}

/** 帧矩形 → 目标屏幕矩形（脚底锚点对齐 bottom-center；可选 anchorOffsetX 为源帧像素，正值向右）。 */
export function computePoseDrawRect(
  anchor: PetScenePoint,
  visualSize: number,
  frame: { w: number; h: number; anchor: { x: number; y: number }; anchorOffsetX?: number },
): { left: number; top: number; width: number; height: number } {
  const scale = visualSize / Math.max(1, frame.w)
  const width = frame.w * scale
  const height = frame.h * scale
  const ax = frame.anchor?.x ?? 0.5
  const ay = frame.anchor?.y ?? 1
  const rawOffsetX = typeof frame.anchorOffsetX === 'number' && Number.isFinite(frame.anchorOffsetX)
    ? frame.anchorOffsetX
    : 0
  return {
    left: anchor.x - width * ax + rawOffsetX * scale,
    top: anchor.y - height * ay,
    width,
    height,
  }
}

/**
 * 将绘制目标矩形取整到设备像素边界，避免 Canvas 亚像素采样发虚/横向抖动。
 * 宽高取整后，脚底基线在画面内仍按 189/200 的固定比例落在同一像素行（同尺寸帧不跳动）。
 */
export function roundPoseDrawRect(rect: {
  left: number
  top: number
  width: number
  height: number
}): { left: number; top: number; width: number; height: number } {
  return {
    left: Math.round(Number.isFinite(rect.left) ? rect.left : 0),
    top: Math.round(Number.isFinite(rect.top) ? rect.top : 0),
    width: Math.max(1, Math.round(Number.isFinite(rect.width) ? rect.width : 1)),
    height: Math.max(1, Math.round(Number.isFinite(rect.height) ? rect.height : 1)),
  }
}
