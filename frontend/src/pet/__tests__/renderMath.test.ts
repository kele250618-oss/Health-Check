import { describe, expect, it } from 'vitest'
import { PET_ANIMATION_STATES } from '@/pet/animationConfig'
import {
  clamp01,
  computeBlanketScene,
  computeCanvasMetrics,
  computePoseMotion,
  easeInOutQuad,
  easeOutCubic,
  lerp,
  resolvePoseFrame,
} from '@/pet/renderMath'

describe('render math: DPR / 帧解析 / 程序化动作 / 被子场景', () => {
  it('DPR 缩放：canvas 像素 = CSS × DPR，限制上限避免显存浪费', () => {
    expect(computeCanvasMetrics(1280, 720, 1)).toMatchObject({ width: 1280, height: 720, dpr: 1 })
    expect(computeCanvasMetrics(1280, 720, 2)).toMatchObject({ width: 2560, height: 1440, dpr: 2 })
    // dpr=3 时按上限 2 处理（不生成 3840×2160 的 4 倍显存）
    const capped = computeCanvasMetrics(1280, 720, 3)
    expect(capped.dpr).toBe(2)
    expect(capped.width).toBe(2560)
    expect(capped.height).toBe(1440)
    // 小数 dpr 保持精度并四舍五入像素
    const frac = computeCanvasMetrics(1280, 720, 1.25)
    expect(frac.dpr).toBe(1.25)
    expect(frac.width).toBe(1600)
    expect(frac.height).toBe(900)
    // 非法 dpr 回退 1；0 尺寸不崩溃
    expect(computeCanvasMetrics(1280, 720, 0).dpr).toBe(1)
    expect(computeCanvasMetrics(1280, 720, Number.NaN).dpr).toBe(1)
    expect(computeCanvasMetrics(0, 0, 2).width).toBe(0)
  })

  it('帧解析：按 fps 推进、循环回绕、非循环按时间夹紧、非法值安全', () => {
    const idle = PET_ANIMATION_STATES.idle
    expect(resolvePoseFrame(idle, 0)).toMatchObject({ pose: 'idle', index: 0 })
    expect(resolvePoseFrame(idle, 250).pose).toBe('idle')
    // 待机为单帧循环（fps=1）：任意时刻仍停在 idle；多帧回绕用睡眠呼吸帧验证
    expect(resolvePoseFrame(idle, 500)).toMatchObject({ pose: 'idle', index: 0 })
    expect(resolvePoseFrame(idle, 99999).index).toBe(0)

    const sleep = PET_ANIMATION_STATES.sleeping_loop
    expect(resolvePoseFrame(sleep, 0)).toMatchObject({ pose: 'sleep_1', index: 0 })
    expect(resolvePoseFrame(sleep, 500)).toMatchObject({ pose: 'sleep_2', index: 1 }) // 2fps → 500ms/帧
    expect(resolvePoseFrame(sleep, 1000).index).toBe(0) // 回绕
    expect(resolvePoseFrame(sleep, 99999).index).toBe(1)

    const cover = PET_ANIMATION_STATES.cover_blanket
    expect(resolvePoseFrame(cover, 0).index).toBe(0)
    expect(resolvePoseFrame(cover, 1300).index).toBe(cover.poses.length - 1) // 非循环夹紧最后一帧
    expect(resolvePoseFrame(cover, 99999).index).toBe(cover.poses.length - 1)
    expect(resolvePoseFrame(cover, -100).index).toBe(0)

    const walk = PET_ANIMATION_STATES.walk
    expect(resolvePoseFrame(walk, 0).pose).toBe('walk_1')
    expect(resolvePoseFrame(walk, 125).pose).toBe('walk_2') // 8fps → 125ms/帧
    expect(resolvePoseFrame(walk, 500).pose).toBe('walk_1') // 4 帧循环
  })

  it('程序化缓动：easeOutCubic / easeInOutQuad / clamp01 / lerp 端点与单调性', () => {
    expect(easeOutCubic(0)).toBe(0)
    expect(easeOutCubic(1)).toBe(1)
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 5)
    expect(easeInOutQuad(0)).toBe(0)
    expect(easeInOutQuad(1)).toBe(1)
    expect(easeInOutQuad(0.5)).toBeCloseTo(0.5, 5)
    expect(clamp01(-1)).toBe(0)
    expect(clamp01(2)).toBe(1)
    expect(lerp(10, 20, 0.25)).toBe(12.5)
    // 单调递增
    let prev = -1
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const v = easeOutCubic(clamp01(t))
      expect(v).toBeGreaterThanOrEqual(prev)
      prev = v
    }
  })

  it('程序化姿态：idle 呼吸、falling/impact 不再压扁拉长、grabbed 晃动、reduced-motion 静止', () => {
    const idle = computePoseMotion({ state: 'idle', elapsedMs: 900 })
    expect(idle.scaleY).toBeGreaterThan(1)
    expect(Math.abs(idle.scaleX - 1)).toBeLessThan(0.02)
    expect(idle.rotation).toBe(0)

    // 拎起/跌落/落地全程保持角色本体 1:1 比例，只保留摆动与阴影变化，避免“压缩画风”。
    const falling = computePoseMotion({ state: 'falling', elapsedMs: 300, verticalSpeed: 900 })
    expect(falling.scaleX).toBe(1)
    expect(falling.scaleY).toBe(1)
    expect(Math.abs(falling.rotation)).toBeLessThanOrEqual(0.03)
    const fallingFast = computePoseMotion({ state: 'falling', elapsedMs: 300, verticalSpeed: 1600 })
    expect(fallingFast.scaleX).toBe(1)
    expect(fallingFast.scaleY).toBe(1)
    expect(fallingFast.shadowOpacity).toBeLessThan(falling.shadowOpacity)

    const impact = computePoseMotion({ state: 'impact_fall', elapsedMs: 40, progress: 0.05 })
    expect(impact.scaleX).toBe(1)
    expect(impact.scaleY).toBe(1)
    expect(impact.shadowScale).toBeGreaterThan(1)
    const impactLate = computePoseMotion({ state: 'impact_fall', elapsedMs: 800, progress: 0.9 })
    expect(impactLate.scaleX).toBe(1)
    expect(impactLate.scaleY).toBe(1)
    expect(Math.abs(impactLate.rotation)).toBeLessThanOrEqual(Math.abs(impact.rotation))

    const grabbed = computePoseMotion({ state: 'grabbed', elapsedMs: 260 })
    expect(Math.abs(grabbed.rotation)).toBeGreaterThan(0.01)
    expect(Math.abs(grabbed.offsetX)).toBeGreaterThan(0.2)
    expect(grabbed.scaleX).toBe(1)
    expect(grabbed.scaleY).toBe(1)

    const recover = computePoseMotion({ state: 'recover', elapsedMs: 200, progress: 0.2 })
    expect(recover.scaleX).toBe(1)
    expect(recover.scaleY).toBe(1)

    const walk = computePoseMotion({ state: 'walk', elapsedMs: 200 })
    expect(Math.abs(walk.offsetY)).toBeGreaterThan(0)

    // 散步起伏与 WalkCycle 相位同步：落脚点归零、半步最高且幅度克制（不再独立 4.2Hz 整身弹跳）。
    const contact = computePoseMotion({ state: 'walk', elapsedMs: 0, phase: 0 })
    const passing = computePoseMotion({ state: 'walk', elapsedMs: 0, phase: 0.25 })
    const contact2 = computePoseMotion({ state: 'walk', elapsedMs: 0, phase: 0.5 })
    expect(Math.abs(contact.offsetY)).toBeLessThan(0.01)
    expect(Math.abs(contact2.offsetY)).toBeLessThan(0.01)
    expect(passing.offsetY).toBeLessThan(-0.5)
    expect(Math.abs(passing.offsetY)).toBeLessThanOrEqual(1.2)
    expect(Math.abs(passing.scaleY - 1)).toBeLessThanOrEqual(0.01)

    const reduced = computePoseMotion({ state: 'grabbed', elapsedMs: 260, reducedMotion: true })
    expect(reduced).toMatchObject({ scaleX: 1, scaleY: 1, rotation: 0, offsetX: 0, offsetY: 0 })
    const reducedFall = computePoseMotion({ state: 'falling', elapsedMs: 260, verticalSpeed: 900, reducedMotion: true })
    expect(reducedFall).toMatchObject({ scaleX: 1, scaleY: 1, rotation: 0 })
    const reducedImpact = computePoseMotion({ state: 'impact_fall', elapsedMs: 40, progress: 0.05, reducedMotion: true })
    expect(reducedImpact).toMatchObject({ scaleX: 1, scaleY: 1 })
  })

  it('阴影参数：下落时更小更淡，睡眠/待机呼吸，reduced-motion 稳定', () => {
    const idle = computePoseMotion({ state: 'idle', elapsedMs: 900 })
    const falling = computePoseMotion({ state: 'falling', elapsedMs: 300, verticalSpeed: 1200 })
    expect(falling.shadowScale).toBeLessThan(idle.shadowScale)
    expect(falling.shadowOpacity).toBeLessThan(idle.shadowOpacity)
    const impact = computePoseMotion({ state: 'impact_fall', elapsedMs: 40, progress: 0.05 })
    expect(impact.shadowScale).toBeGreaterThan(1)
    const sleep = computePoseMotion({ state: 'sleeping_loop', elapsedMs: 900 })
    expect(sleep.shadowOpacity).toBeGreaterThan(0.3)
    expect(computePoseMotion({ state: 'falling', elapsedMs: 300, verticalSpeed: 900, reducedMotion: true }).shadowScale).toBe(1)
  })

  it('被子场景：休息点=桌宠脚下锚点，被子停靠在一侧并限制在视口内；靠左时切换到右侧', () => {
    const scene = computeBlanketScene({ x: 1200, y: 712 }, { width: 1280, height: 720 })
    expect(scene.groundY).toBe(712)
    expect(scene.rest.x).toBe(1200)
    expect(scene.rest.y).toBe(712)
    expect(scene.blanketHome.y).toBe(712)
    expect(scene.blanketHome.x).toBeLessThan(scene.rest.x - 40)
    expect(scene.blanketHome.x).toBeGreaterThan(40)

    const left = computeBlanketScene({ x: 80, y: 712 }, { width: 1280, height: 720 })
    expect(left.blanketHome.x).toBeGreaterThan(left.rest.x + 40)
    expect(left.blanketHome.x).toBeLessThanOrEqual(1280 - 24)

    // 极端窄视口也不越界
    const narrow = computeBlanketScene({ x: 40, y: 400 }, { width: 320, height: 480 })
    expect(narrow.blanketHome.x).toBeGreaterThanOrEqual(16)
    expect(narrow.blanketHome.x).toBeLessThanOrEqual(320 - 16)
    expect(narrow.groundY).toBe(480 - 8)
    expect(scene.blanketHome.x).toBeGreaterThanOrEqual(16)
    expect(scene.blanketHome.x).toBeLessThanOrEqual(1280 - 16)
  })
})
