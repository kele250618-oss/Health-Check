import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PET_PHYSICS_OPTIONS,
  clampPetPhysicsDt,
  createPetPhysicsBody,
  stepPetPhysics,
  type PetPhysicsBody,
  type PetPhysicsBounds,
} from '@/pet/physics'

const bounds: PetPhysicsBounds = { left: 60, right: 1220, top: 40, groundY: 712 }

function run(
  start: PetPhysicsBody,
  totalMs: number,
  stepMs = 16,
  options = {},
): { body: PetPhysicsBody; events: Array<ReturnType<typeof stepPetPhysics>['result'] & { body: PetPhysicsBody }>; steps: number } {
  let body = start
  const events: Array<ReturnType<typeof stepPetPhysics>['result'] & { body: PetPhysicsBody }> = []
  let steps = 0
  let elapsed = 0
  while (elapsed < totalMs) {
    const dt = Math.min(stepMs, totalMs - elapsed)
    const res = stepPetPhysics(body, dt, bounds, options)
    body = res.body
    events.push({ ...res.result, body: res.body })
    elapsed += dt
    steps += 1
  }
  return { body, events, steps }
}

describe('pet physics: 重力 / 触地 / 反弹 / 静止 / 边界', () => {
  it('重力加速：下落速度随 dt 线性递增，位移随之增大', () => {
    const g = DEFAULT_PET_PHYSICS_OPTIONS.gravity
    let body = createPetPhysicsBody(640, 200)
    const dt = 16
    const vy0 = body.vy
    const r1 = stepPetPhysics(body, dt, bounds)
    body = r1.body
    const vy1 = body.vy
    const r2 = stepPetPhysics(body, dt, bounds)
    body = r2.body
    const vy2 = body.vy
    expect(vy1).toBeCloseTo(vy0 + g * (dt / 1000), 3)
    expect(vy2).toBeCloseTo(vy1 + g * (dt / 1000), 3)
    expect(vy2).toBeGreaterThan(vy1)
    expect(body.y).toBeGreaterThan(200)
    expect(r1.result.hitGround).toBe(false)
  })

  it('触地检测：落到 groundY 时触发 first landing，不穿透地面', () => {
    const fallMs = 520 // 足够从 y=200 落到 712
    const { body, events } = run(createPetPhysicsBody(640, 200), fallMs, 16)
    const landingIndex = events.findIndex((e) => e.landed)
    expect(landingIndex).toBeGreaterThanOrEqual(0)
    expect(events[landingIndex].hitGround).toBe(true)
    expect(body.y).toBeLessThanOrEqual(bounds.groundY + 0.001)
    // 首次触地前在空中，y 单调增加
    expect(events.slice(0, landingIndex).every((e, i) => i === 0 || events[i].hitGround === false)).toBe(true)
  })

  it('反弹阻尼衰减：反弹速度/高度逐次减小，且不会无限弹跳', () => {
    const { events, body } = run(createPetPhysicsBody(640, 120), 4000, 16)
    const bounceEvents = events.filter((e) => e.bounced)
    expect(bounceEvents.length).toBeGreaterThanOrEqual(1)
    expect(bounceEvents.length).toBeLessThanOrEqual(DEFAULT_PET_PHYSICS_OPTIONS.maxBounce)
    // 每次反弹后的向上速度绝对值递减
    const speeds = bounceEvents.map((e) => Math.abs(e.impactSpeed))
    for (let i = 1; i < speeds.length; i += 1) {
      expect(speeds[i]).toBeLessThan(speeds[i - 1])
    }
    // 反弹后的最大高度严格递减
    const heights: number[] = []
    let peak = body.y
    let touched = false
    for (const res of events) {
      if (res.bounced) {
        if (touched) heights.push(peak)
        touched = true
        peak = res.body.y
      } else if (touched) {
        peak = Math.min(peak, res.body.y)
      }
    }
    if (touched) heights.push(peak)
    for (let i = 1; i < heights.length; i += 1) {
      expect(heights[i]).toBeGreaterThan(heights[i - 1]) // 离地高度（y 越小越高）递减 → 峰值 y 递增
    }
    expect(body.onGround).toBe(true)
  })

  it('静止阈值：反弹耗尽后进入 atRest，速度归零且不再移动', () => {
    const { events, body } = run(createPetPhysicsBody(640, 200), 5000, 16)
    const restIdx = events.findIndex((e) => e.atRest)
    expect(restIdx).toBeGreaterThan(0)
    expect(body.onGround).toBe(true)
    expect(Math.abs(body.vy)).toBeLessThan(1)
    expect(body.y).toBeCloseTo(bounds.groundY, 3)
    // atRest 一旦出现，后续应稳定保持静止
    const r = stepPetPhysics(body, 32, bounds)
    expect(r.result.atRest).toBe(true)
    expect(r.body.y).toBeCloseTo(bounds.groundY, 3)
  })

  it('窗口边界：水平越界被钳制，撞墙速度衰减反向；顶部/地面不穿出', () => {
    // 左侧越界 + 向左速度
    let r = stepPetPhysics(createPetPhysicsBody(20, 300, -500, 0), 16, bounds)
    expect(r.body.x).toBeGreaterThanOrEqual(bounds.left)
    expect(r.body.vx).toBeGreaterThan(0)
    expect(Math.abs(r.body.vx)).toBeLessThan(500)
    // 右侧越界
    r = stepPetPhysics(createPetPhysicsBody(1300, 300, 500, 0), 16, bounds)
    expect(r.body.x).toBeLessThanOrEqual(bounds.right)
    expect(r.body.vx).toBeLessThan(0)
    // 顶部越界
    r = stepPetPhysics(createPetPhysicsBody(640, 0, 0, -900), 16, bounds)
    expect(r.body.y).toBeGreaterThanOrEqual(bounds.top)
    // 下落不穿地
    r = stepPetPhysics(createPetPhysicsBody(640, 700, 0, 2000), 16, bounds)
    expect(r.body.y).toBeLessThanOrEqual(bounds.groundY + 0.001)
    expect(r.result.hitGround).toBe(true)
  })

  it('单帧 dt 上限：极大 dt 被限制到 50ms，避免切后台回来瞬移/穿模', () => {
    const dt = clampPetPhysicsDt(5000)
    expect(dt).toBe(DEFAULT_PET_PHYSICS_OPTIONS.maxDtMs)
    expect(DEFAULT_PET_PHYSICS_OPTIONS.maxDtMs).toBe(50)
    // 同样从 0 高度释放，5000ms 的一步等效于 50ms：位移不超过自由落体 50ms 的量级
    const clamped = stepPetPhysics(createPetPhysicsBody(640, 100, 0, 0), 5000, bounds)
    const normal = stepPetPhysics(createPetPhysicsBody(640, 100, 0, 0), 50, bounds)
    expect(clamped.body.y).toBeCloseTo(normal.body.y, 5)
    expect(clamped.body.y - 100).toBeLessThan(12)
    // 0 / 负数 dt 不产生位移
    const zero = stepPetPhysics(createPetPhysicsBody(640, 100), 0, bounds)
    expect(zero.body.y).toBe(100)
    const neg = stepPetPhysics(createPetPhysicsBody(640, 100), -20, bounds)
    expect(neg.body.y).toBe(100)
  })

  it('水平阻尼与收尾：落地后水平速度按地面摩擦衰减并最终静止', () => {
    let body = createPetPhysicsBody(640, 500, 180, 0)
    const { events } = run(body, 3000, 16)
    const last = events[events.length - 1]
    expect(last.atRest).toBe(true)
    body = events.reduce((acc, e) => e.body, body)
    expect(Math.abs(body.vx)).toBeLessThanOrEqual(DEFAULT_PET_PHYSICS_OPTIONS.restSpeed)
    expect(body.onGround).toBe(true)
  })
})
