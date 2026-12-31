import {
  XIAO_XI_OUTFIT_BASELINE_Y,
  resolveXiaoXiOutfitFramePosWithFallback,
  type LoadedXiaoXiOutfit,
} from '@/config/xiaoxiOutfits'
import {
  isXiaoXiOutfitFootLockedKind,
  resolveXiaoXiOutfitActionLayerPlan,
  resolveXiaoXiOutfitActionPose,
  resolveXiaoXiOutfitActionSmoothPose,
  resolveXiaoXiOutfitFrameAnchorOffsetX,
  type XiaoXiOutfitActionEffect,
  type XiaoXiOutfitActionKind,
  type XiaoXiOutfitActionPose,
} from './xiaoxiOutfitActionFx'

/**
 * 当前穿搭交互动作的 Canvas 绘制层：
 * - 始终从当前穿搭的 `/assets/outfits/<outfit>/spritesheet_all` 取帧，不引用任何固定服装动作图；
 * - 变换围绕脚底锚点（底部中心，基线 y=189/200）执行：轻微起伏、摇摆、挤压不会让脚底离开地面；
 * - 情绪通过克制的 Canvas 矢量特效表达（招手弧线/星芒/生气符号/泪滴/扫描环/Zzz），
 *   不改变脸颊、发型或服装颜色，避免与固定动作图串装。
 */

export interface XiaoXiOutfitActionRenderOptions {
  /** 场景落点（CSS px）：脚底底部中心。 */
  x: number
  y: number
  /** 与 4 套穿搭一致的视觉基准尺寸（PET_VISUAL_SIZE × scale）。 */
  visualSize: number
  kind: XiaoXiOutfitActionKind
  frameIndex: number
  frameCount?: number
  progress?: number
  reducedMotion?: boolean
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v))
}

function drawGroundShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  visualSize: number,
  offsetY: number,
): void {
  const lift = Math.max(0, -offsetY)
  const shrink = 1 - Math.min(0.28, lift * 2.4)
  ctx.save()
  ctx.fillStyle = 'rgba(20, 60, 56, 0.16)'
  ctx.beginPath()
  ctx.ellipse(
    x,
    y - 2,
    Math.max(1, visualSize * 0.21 * shrink),
    Math.max(1, visualSize * 0.03 * shrink),
    0,
    0,
    Math.PI * 2,
  )
  ctx.fill()
  ctx.restore()
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  alpha: number,
  rotation = 0,
): void {
  if (radius <= 0.2 || alpha <= 0.01) return
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(rotation)
  ctx.globalAlpha = clamp01(alpha)
  ctx.fillStyle = color
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? radius : radius * 0.34
    const angle = (Math.PI / 4) * i - Math.PI / 2
    const px = Math.cos(angle) * r
    const py = Math.sin(angle) * r
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function drawDrop(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  width: number,
  height: number,
  color: string,
  alpha: number,
): void {
  if (alpha <= 0.01) return
  ctx.save()
  ctx.globalAlpha = clamp01(alpha)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(cx, cy - height * 0.5)
  ctx.bezierCurveTo(cx + width * 0.52, cy - height * 0.04, cx + width * 0.48, cy + height * 0.5, cx, cy + height * 0.5)
  ctx.bezierCurveTo(cx - width * 0.48, cy + height * 0.5, cx - width * 0.52, cy - height * 0.04, cx, cy - height * 0.5)
  ctx.closePath()
  ctx.fill()
  // 水滴高光
  ctx.globalAlpha = clamp01(alpha * 0.55)
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.ellipse(cx - width * 0.16, cy + height * 0.12, width * 0.1, height * 0.13, -0.4, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function drawDropletBubble(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  alpha: number,
): void {
  if (alpha <= 0.01) return
  ctx.save()
  ctx.globalAlpha = clamp01(alpha)
  ctx.strokeStyle = '#6aa9a0'
  ctx.lineWidth = Math.max(1, radius * 0.18)
  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillStyle = 'rgba(122, 183, 175, 0.2)'
  ctx.fill()
  ctx.strokeStyle = '#ffffff'
  ctx.globalAlpha = clamp01(alpha * 0.75)
  ctx.beginPath()
  ctx.arc(cx, cy, radius * 0.58, Math.PI * 1.05, Math.PI * 1.55)
  ctx.stroke()
  ctx.restore()
}

function drawEffect(
  ctx: CanvasRenderingContext2D,
  effect: XiaoXiOutfitActionEffect,
  pose: XiaoXiOutfitActionPose,
  x: number,
  y: number,
  s: number,
): void {
  const p = clamp01(pose.progress)
  const u = s / 96
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  switch (effect) {
    case 'wave': {
      const hx = x + s * 0.3
      const hy = y - s * 0.6
      const grow = (p * 0.045) * s
      for (let i = 0; i < 2; i++) {
        const r = s * (0.075 + i * 0.045) + grow
        ctx.save()
        ctx.globalAlpha = i === 0 ? 0.82 : 0.46
        ctx.strokeStyle = '#2e8b7a'
        ctx.lineWidth = Math.max(1.4, s * 0.022 * (i === 0 ? 1 : 0.8))
        ctx.beginPath()
        ctx.arc(hx, hy, r, -0.95, -0.12)
        ctx.stroke()
        ctx.restore()
      }
      drawStar(ctx, x - s * 0.28, y - s * 0.72, s * 0.035, '#f2c95a', 0.55 + 0.25 * Math.sin(p * Math.PI * 2), p * 0.6)
      break
    }
    case 'sparkle': {
      const pulse = 0.82 + 0.18 * Math.sin(p * Math.PI * 2)
      drawStar(ctx, x - s * 0.27, y - s * 0.72, s * 0.08 * pulse, '#f2c24f', 0.92, p * 0.8)
      drawStar(ctx, x + s * 0.26, y - s * 0.64, s * 0.065 * pulse, '#f7d97a', 0.88, -p * 0.7)
      drawStar(ctx, x + s * 0.16, y - s * 0.86, s * 0.045 * pulse, '#fff0a8', 0.82, p * 0.5)
      drawStar(ctx, x - s * 0.2, y - s * 0.46, s * 0.035, '#f3a86b', 0.65 * pulse, p * 0.9)
      break
    }
    case 'anger': {
      const hx = x + s * 0.24
      const hy = y - s * 0.77
      ctx.save()
      ctx.translate(hx, hy)
      ctx.strokeStyle = '#e05b4f'
      ctx.lineWidth = Math.max(1.6, s * 0.028)
      for (let i = 0; i < 4; i++) {
        ctx.save()
        ctx.rotate((Math.PI / 2) * i + 0.12 * Math.sin(p * Math.PI * 2))
        ctx.beginPath()
        ctx.moveTo(0.032 * s, 0.012 * s)
        ctx.quadraticCurveTo(0.055 * s, 0.03 * s, 0.075 * s, 0.012 * s)
        ctx.stroke()
        ctx.restore()
      }
      ctx.restore()
      // 两侧小股蒸汽
      const puff = (0.01 + 0.008 * Math.sin(p * Math.PI * 2)) * s
      ctx.fillStyle = 'rgba(255, 255, 255, 0.76)'
      ctx.beginPath()
      ctx.arc(x - s * 0.3, y - s * 0.64 - puff, s * 0.042, 0, Math.PI * 2)
      ctx.arc(x - s * 0.34, y - s * 0.6 - puff, s * 0.03, 0, Math.PI * 2)
      ctx.fill()
      break
    }
    case 'sad': {
      const dropY = y - s * (0.61 - p * 0.08)
      drawDrop(ctx, x + s * 0.13, dropY, s * 0.052, s * 0.085, '#5d9fd0', 0.9)
      drawDrop(ctx, x - s * 0.14, dropY - s * 0.02, s * 0.04, s * 0.066, '#7db4dd', 0.62)
      // 低垂小雨云
      ctx.fillStyle = 'rgba(126, 154, 176, 0.55)'
      ctx.beginPath()
      ctx.arc(x - s * 0.02, y - s * 0.89, s * 0.048, 0, Math.PI * 2)
      ctx.arc(x + s * 0.04, y - s * 0.9, s * 0.036, 0, Math.PI * 2)
      ctx.arc(x + s * 0.08, y - s * 0.875, s * 0.03, 0, Math.PI * 2)
      ctx.fill()
      break
    }
    case 'cheer': {
      const swing = Math.sin(p * Math.PI * 2)
      const bob = Math.abs(swing) * s * 0.02
      const leftX = x - s * 0.3
      const rightX = x + s * 0.3
      const handY = y - s * 0.62 - bob
      for (const [hx, color] of [[leftX, '#f2b84b'], [rightX, '#ef8796']] as const) {
        ctx.save()
        ctx.globalAlpha = 0.92
        ctx.strokeStyle = color
        ctx.lineWidth = Math.max(1.2, s * 0.018)
        for (let i = 0; i < 7; i++) {
          const angle = (Math.PI * 2 * i) / 7 + swing * 0.2
          ctx.beginPath()
          ctx.moveTo(hx + Math.cos(angle) * s * 0.03, handY + Math.sin(angle) * s * 0.03)
          ctx.lineTo(hx + Math.cos(angle) * s * 0.07, handY + Math.sin(angle) * s * 0.07)
          ctx.stroke()
        }
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.arc(hx, handY, s * 0.03, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }
      drawStar(ctx, x - s * 0.16, y - s * 0.86, s * 0.06 * (0.85 + 0.15 * Math.abs(swing)), '#f5cc5b', 0.88, p)
      drawStar(ctx, x + s * 0.17, y - s * 0.82, s * 0.045 * (0.85 + 0.15 * Math.abs(swing)), '#f5cc5b', 0.8, -p)
      break
    }
    case 'focus': {
      const cx = x
      const cy = y - s * 0.45
      const rx = s * 0.3
      const ry = s * 0.43
      ctx.strokeStyle = '#2f8f84'
      ctx.lineWidth = Math.max(1.2, s * 0.018)
      ctx.globalAlpha = 0.42
      ctx.beginPath()
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
      ctx.stroke()
      ctx.globalAlpha = 0.8
      ctx.beginPath()
      ctx.ellipse(cx, cy, rx, ry, 0, -0.9 + p * Math.PI * 2, 0.2 + p * Math.PI * 2)
      ctx.stroke()
      // 竖向扫描光带
      const scanX = x + (p * 2 - 1) * s * 0.24
      const grad = ctx.createLinearGradient(0, y - s * 0.82, 0, y)
      grad.addColorStop(0, 'rgba(98, 196, 184, 0)')
      grad.addColorStop(0.5, 'rgba(98, 196, 184, 0.46)')
      grad.addColorStop(1, 'rgba(98, 196, 184, 0)')
      ctx.strokeStyle = grad
      ctx.lineWidth = Math.max(1, s * 0.02)
      ctx.beginPath()
      ctx.moveTo(scanX, y - s * 0.82)
      ctx.lineTo(scanX, y - s * 0.02)
      ctx.stroke()
      drawStar(ctx, x + s * 0.28, y - s * 0.72, s * 0.035, '#4ca99d', 0.72, p * 0.8)
      drawStar(ctx, x - s * 0.29, y - s * 0.5, s * 0.028, '#4ca99d', 0.5, -p * 0.8)
      break
    }
    case 'relax': {
      const rise = p * s * 0.06
      drawDrop(ctx, x + s * 0.28, y - s * 0.68 - rise, s * 0.052, s * 0.085, '#62aeb1', 0.86)
      drawDropletBubble(ctx, x + s * 0.34, y - s * 0.55 - rise * 0.5, s * 0.045, 0.7)
      drawDropletBubble(ctx, x + s * 0.25, y - s * 0.81 + rise * 0.35, s * 0.032, 0.55)
      // 脚底舒缓呼吸波纹
      ctx.strokeStyle = '#7bb4ad'
      ctx.lineWidth = Math.max(1, s * 0.016)
      ctx.globalAlpha = 0.24 + 0.16 * Math.sin(p * Math.PI * 2)
      ctx.beginPath()
      ctx.ellipse(x, y - 2, s * (0.22 + p * 0.035), s * (0.035 + p * 0.006), 0, 0, Math.PI * 2)
      ctx.stroke()
      break
    }
    case 'sleep': {
      ctx.fillStyle = '#457f78'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (let i = 0; i < 3; i++) {
        const phase = ((p + i * 0.2) % 1)
        const zx = x + s * (0.16 + i * 0.075) + Math.sin((p + i * 0.15) * Math.PI * 2) * u * 2.2
        const zy = y - s * (0.64 + i * 0.12) - phase * s * 0.05
        ctx.save()
        ctx.globalAlpha = 0.34 + 0.5 * (1 - phase)
        const size = Math.round(s * (0.085 + i * 0.012) * 1.25)
        ctx.font = `700 ${size}px "Segoe UI", "PingFang SC", sans-serif`
        ctx.fillText(i === 2 ? 'Z' : 'z', zx, zy)
        ctx.restore()
      }
      break
    }
    default:
      break
  }
  ctx.restore()
}

/**
 * 绘制一帧当前穿搭交互动作；当前穿搭帧缺失时返回 false（调用方回退待机帧，不串装）。
 */
export function drawXiaoXiOutfitActionFrame(
  ctx: CanvasRenderingContext2D,
  outfit: LoadedXiaoXiOutfit,
  options: XiaoXiOutfitActionRenderOptions,
): boolean {
  const pose = options.progress !== undefined
    ? resolveXiaoXiOutfitActionSmoothPose(options.kind, {
        frameIndex: options.frameIndex,
        frameCount: options.frameCount,
        progress: options.progress,
        reducedMotion: options.reducedMotion,
      })
    : resolveXiaoXiOutfitActionPose(options.kind, {
        frameIndex: options.frameIndex,
        frameCount: options.frameCount,
        progress: options.progress,
        reducedMotion: options.reducedMotion,
      })
  const pos = resolveXiaoXiOutfitFramePosWithFallback(outfit.manifest, pose.frameKey)
  if (!pos) return false
  const { cellWidth, cellHeight, baselineY } = outfit.manifest
  const safeCellW = cellWidth > 0 ? cellWidth : 200
  const safeCellH = cellHeight > 0 ? cellHeight : 200
  const baselineRatio = (baselineY > 0 ? baselineY : XIAO_XI_OUTFIT_BASELINE_Y) / safeCellH
  const drawSize = options.visualSize
  const { x, y } = options
  const layerPlan = resolveXiaoXiOutfitActionLayerPlan(options.kind, {
    reducedMotion: options.reducedMotion,
    effect: pose.effect,
  })
  const shadowActive = layerPlan.find((layer) => layer.id === 'L0-ground-shadow')?.active ?? true
  const stateFxActive = layerPlan.find((layer) => layer.id === 'L5-state-fx')?.active ?? false
  // L1 脚底锁死：招手/轻柔招呼禁止整身 offsetY 抬脚与绕脚踝旋转；水平重心按穿搭帧校准表补偿。
  const footLocked = isXiaoXiOutfitFootLockedKind(options.kind)
  const offsetX = pose.offsetX
  const offsetY = footLocked ? 0 : pose.offsetY
  const rotation = footLocked ? 0 : pose.rotation
  const scaleX = footLocked ? 1 : pose.scaleX
  const scaleY = footLocked ? 1 : pose.scaleY
  const anchorOffsetX = resolveXiaoXiOutfitFrameAnchorOffsetX(outfit.id, pose.frameKey)

  // 每层开始前显式复位绘制状态，避免上一帧/上一图层残留 alpha 或混合模式。
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'

  if (shadowActive) {
    drawGroundShadow(ctx, x, y, drawSize, offsetY)
  }

  ctx.save()
  ctx.translate(x + (offsetX + anchorOffsetX / safeCellW) * drawSize, y + offsetY * drawSize)
  if (rotation !== 0) ctx.rotate(rotation)
  if (scaleX !== 1 || scaleY !== 1) ctx.scale(scaleX, scaleY)
  ctx.drawImage(
    outfit.image,
    pos.col * safeCellW,
    pos.row * safeCellH,
    safeCellW,
    safeCellH,
    -drawSize / 2,
    -drawSize * baselineRatio,
    drawSize,
    drawSize,
  )
  ctx.restore()

  if (stateFxActive && !options.reducedMotion && pose.effect !== 'none') {
    drawEffect(ctx, pose.effect, pose, x, y, drawSize)
  }
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  return true
}
