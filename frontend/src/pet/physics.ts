/**
 * 桌宠下落物理（纯函数、与 Vue / DOM 完全解耦）。
 *
 * 坐标约定：x / y 为「脚底锚点」的 CSS 像素坐标（y 向下为正）；y === groundY 即落地。
 * 单帧 dt 上限 50ms，避免切后台回来一次积分过大导致瞬移/穿模。
 */

export interface PetPhysicsBounds {
  /** 脚底锚点允许的最小/最大 x（已包含桌宠半宽与安全边距）。 */
  left: number
  right: number
  /** 脚底锚点允许的最小 y（窗口顶部安全边距）。 */
  top: number
  /** 地面基线 y（脚底落点）。 */
  groundY: number
}

export interface PetPhysicsBody {
  x: number
  y: number
  vx: number
  vy: number
  onGround: boolean
  bounceCount: number
  /** 贴地后的静止累计时长（ms），用于静止阈值判定。 */
  restMs: number
  /** 最近一次触地冲击速度（px/s，正向）。 */
  lastImpactSpeed: number
}

export interface PetPhysicsOptions {
  gravity: number
  restitution: number
  groundFriction: number
  restSpeed: number
  restTimeMs: number
  wallRestitution: number
  minBounceSpeed: number
  maxBounce: number
  maxDtMs: number
}

export interface PetPhysicsStepResult {
  /** 本步是否接触地面（含反弹触地）。 */
  hitGround: boolean
  /** 本步是否发生反弹（向上速度反向）。 */
  bounced: boolean
  /** 是否由空中转为触地（首次落地/再次落地）。 */
  landed: boolean
  /** 是否已达到静止阈值（可用于结束 impact/recover 的物理判定）。 */
  atRest: boolean
  /** 本步触地冲击速度（px/s）；未触地为 0。 */
  impactSpeed: number
}

export interface PetPhysicsStep {
  body: PetPhysicsBody
  result: PetPhysicsStepResult
}

export const DEFAULT_PET_PHYSICS_OPTIONS: PetPhysicsOptions = {
  gravity: 4200,
  restitution: 0.38,
  groundFriction: 0.86,
  restSpeed: 38,
  restTimeMs: 180,
  wallRestitution: 0.45,
  minBounceSpeed: 70,
  maxBounce: 3,
  maxDtMs: 50,
}

export function createPetPhysicsBody(x: number, y: number, vx = 0, vy = 0): PetPhysicsBody {
  return { x, y, vx, vy, onGround: false, bounceCount: 0, restMs: 0, lastImpactSpeed: 0 }
}

/** 限制单帧 dt：0 <= dt <= maxDtMs（默认 50ms）。 */
export function clampPetPhysicsDt(dtMs: number, maxDtMs = DEFAULT_PET_PHYSICS_OPTIONS.maxDtMs): number {
  if (!Number.isFinite(dtMs) || dtMs <= 0) return 0
  return Math.min(dtMs, maxDtMs)
}

export function stepPetPhysics(
  body: PetPhysicsBody,
  dtMs: number,
  bounds: PetPhysicsBounds,
  options: Partial<PetPhysicsOptions> = {},
): PetPhysicsStep {
  const opts = { ...DEFAULT_PET_PHYSICS_OPTIONS, ...options }
  const dt = clampPetPhysicsDt(dtMs, opts.maxDtMs)
  const result: PetPhysicsStepResult = { hitGround: false, bounced: false, landed: false, atRest: false, impactSpeed: 0 }
  if (dt <= 0) {
    result.atRest = body.onGround && body.restMs >= opts.restTimeMs && Math.abs(body.vx) <= opts.restSpeed
    return { body: { ...body }, result }
  }

  const dtSec = dt / 1000
  const wasAirborne = !body.onGround
  let { x, y, vx, vy, onGround, bounceCount, restMs, lastImpactSpeed } = body

  // 半隐式欧拉：先积分速度再积分位置，保证重力加速可预测。
  if (onGround) {
    // 地面摩擦（按步长比例衰减，60fps 下一帧约乘 groundFriction）
    vx *= Math.pow(opts.groundFriction, dt / 16.6667)
  }
  vy += opts.gravity * dtSec
  x += vx * dtSec
  y += vy * dtSec

  // 顶部 / 左右边界约束
  if (x < bounds.left) {
    x = bounds.left
    vx = Math.abs(vx) * opts.wallRestitution
  } else if (x > bounds.right) {
    x = bounds.right
    vx = -Math.abs(vx) * opts.wallRestitution
  }
  if (y < bounds.top) {
    y = bounds.top
    vy = Math.abs(vy) * 0.3
  }

  // 地面碰撞
  if (y >= bounds.groundY) {
    y = bounds.groundY
    const incoming = vy
    result.hitGround = true
    result.impactSpeed = Math.abs(incoming)
    lastImpactSpeed = Math.abs(incoming)
    const canBounce = incoming > opts.minBounceSpeed && bounceCount < opts.maxBounce
    if (canBounce) {
      vy = -incoming * opts.restitution
      bounceCount += 1
      onGround = false
      restMs = 0
      result.bounced = true
      result.landed = wasAirborne
    } else {
      vy = 0
      onGround = true
      restMs = wasAirborne ? dt : restMs + dt
      result.landed = wasAirborne
      if (Math.abs(vx) < 0.5) vx = 0
    }
  } else {
    if (onGround) {
      // 离地（例如被再次抓起/弹起）
      onGround = false
    }
    restMs = 0
  }

  result.atRest = onGround && restMs >= opts.restTimeMs && Math.abs(vy) < 1 && Math.abs(vx) <= opts.restSpeed

  return {
    body: { x, y, vx, vy, onGround, bounceCount, restMs, lastImpactSpeed },
    result,
  }
}

/**
 * 被抓取时把锚点平滑跟随目标（供拖拽/悬空晃动使用；纯计算，不写响应式状态）。
 * 返回新的 body（保留速度供松手后计算抛掷惯性）。
 */
export function followPetPointer(
  body: PetPhysicsBody,
  targetX: number,
  targetY: number,
  dtMs: number,
  bounds: PetPhysicsBounds,
): PetPhysicsBody {
  const dt = clampPetPhysicsDt(dtMs)
  const dtSec = dt / 1000
  const clampedX = Math.min(bounds.right, Math.max(bounds.left, targetX))
  const clampedY = Math.min(bounds.groundY - 2, Math.max(bounds.top, targetY))
  const nextX = typeof targetX === 'number' && Number.isFinite(targetX) ? clampedX : body.x
  const nextY = typeof targetY === 'number' && Number.isFinite(targetY) ? clampedY : body.y
  const vx = dtSec > 0 ? (nextX - body.x) / dtSec : 0
  const vy = dtSec > 0 ? (nextY - body.y) / dtSec : 0
  return {
    ...body,
    x: nextX,
    y: nextY,
    vx: Math.max(-600, Math.min(600, vx)),
    vy: Math.max(-600, Math.min(600, vy)),
    onGround: false,
    bounceCount: 0,
    restMs: 0,
  }
}
