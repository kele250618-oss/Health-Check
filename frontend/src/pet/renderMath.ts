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
 * - grabbed：悬空晃动/挣扎旋转与位移；
 * - falling：随下落速度拉伸（squash & stretch）；
 * - impact_fall：触地压扁缓冲 → 回弹恢复；
 * - recover：起身拍灰的轻微抖动；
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
        offsetY: -0.9 * stepWave,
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
        offsetY: -1.2 * stepWave,
        shadowScale: 1 + 0.018 * stepWave,
        shadowOpacity: 0.86 - 0.03 * stepWave,
      }
    }
    case 'grabbed': {
      const sway = Math.sin(sec * Math.PI * 2 * 2.4)
      const kick = Math.sin(sec * Math.PI * 2 * 3.1 + 0.6)
      return {
        scaleX: 1 - 0.02 * Math.abs(sway),
        scaleY: 1 + 0.03 * Math.abs(sway),
        rotation: sway * 0.16,
        offsetX: sway * 5,
        offsetY: -2 + kick * 1.5,
        shadowScale: 0.55,
        shadowOpacity: 0.32,
      }
    }
    case 'falling': {
      const speed = Math.max(0, input.verticalSpeed ?? 520)
      const stretch = clamp01(speed / 1800)
      return {
        scaleX: 1 - 0.1 * stretch,
        scaleY: 1.05 + 0.13 * stretch,
        rotation: Math.sin(sec * Math.PI * 2 * 3) * 0.04,
        offsetX: 0,
        offsetY: 0,
        shadowScale: 0.62 - 0.24 * stretch,
        shadowOpacity: 0.4 - 0.18 * stretch,
      }
    }
    case 'impact_fall': {
      const progress = clamp01(input.progress ?? t / 900)
      // 触地瞬间（前 8%）迅速压扁到最大，35% 后回弹恢复（带一次轻微过冲）
      const squashWave = progress < 0.35 ? Math.min(1, progress / 0.08) : Math.max(0, 1 - (progress - 0.35) / 0.65)
      const overshoot = progress > 0.55 ? Math.sin(((progress - 0.55) / 0.45) * Math.PI) * 0.03 : 0
      return {
        scaleX: 1 + 0.26 * squashWave,
        scaleY: 1 - 0.28 * squashWave + overshoot,
        rotation: Math.sin(sec * Math.PI * 2 * 5.5) * 0.05 * (1 - progress * 0.6),
        offsetX: Math.sin(sec * Math.PI * 2 * 6) * 2.5 * (1 - progress),
        offsetY: 0,
        shadowScale: 1 + 0.18 * squashWave,
        shadowOpacity: Math.min(0.95, 0.84 + 0.12 * squashWave),
      }
    }
    case 'recover': {
      const settle = 1 - clamp01(input.progress ?? t / 1100)
      return {
        scaleX: 1 + 0.02 * Math.sin(sec * Math.PI * 2 * 5) * settle,
        scaleY: 1 - 0.02 * Math.sin(sec * Math.PI * 2 * 5) * settle,
        rotation: Math.sin(sec * Math.PI * 2 * 4.5) * 0.05 * settle,
        offsetX: Math.sin(sec * Math.PI * 2 * 6) * 1.6 * settle,
        offsetY: -Math.abs(Math.sin(sec * Math.PI * 2 * 2.2)) * 2 * settle,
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

/** 帧矩形 → 目标屏幕矩形（脚底锚点对齐 bottom-center）。 */
export function computePoseDrawRect(
  anchor: PetScenePoint,
  visualSize: number,
  frame: { w: number; h: number; anchor: { x: number; y: number } },
): { left: number; top: number; width: number; height: number } {
  const scale = visualSize / Math.max(1, frame.w)
  const width = frame.w * scale
  const height = frame.h * scale
  const ax = frame.anchor?.x ?? 0.5
  const ay = frame.anchor?.y ?? 1
  return {
    left: anchor.x - width * ax,
    top: anchor.y - height * ay,
    width,
    height,
  }
}
