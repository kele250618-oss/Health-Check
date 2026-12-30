import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  PET_BLINK_DURATION_MS,
  PET_BLINK_EYE_BOXES,
  PET_BLINK_FIRST_DELAY_MS,
  blinkClosureAt,
} from '@/pet/blink'
import { PET_ATLAS_META } from '@/pet/animationConfig'
import { PetRenderer, type PetRendererFrame } from '@/pet/renderer'

function installImageMock() {
  class MockImage {
    decoding = ''
    draggable = false
    naturalWidth = PET_ATLAS_META.width
    naturalHeight = PET_ATLAS_META.height
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    private current = ''
    get src(): string {
      return this.current
    }
    set src(value: string) {
      this.current = value
      // 立即 onload，走同步完成分支
      this.onload?.()
    }
    decode(): Promise<void> {
      return Promise.resolve()
    }
  }
  vi.stubGlobal('Image', MockImage as unknown as typeof Image)
}

function installCanvasMock() {
  const gradient = { addColorStop: vi.fn() }
  const ctx = {
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high',
    globalAlpha: 1,
    fillStyle: '' as string,
    strokeStyle: '' as string,
    lineWidth: 1,
    lineCap: 'butt',
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    drawImage: vi.fn(),
    createRadialGradient: vi.fn(() => gradient),
    beginPath: vi.fn(),
    ellipse: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    setLineDash: vi.fn(),
  } as unknown as CanvasRenderingContext2D
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx)
  return ctx as unknown as { ellipse: ReturnType<typeof vi.fn> }
}

function makeFrame(overrides: Partial<PetRendererFrame> = {}): PetRendererFrame {
  return {
    nowMs: 0,
    state: 'idle',
    elapsedMs: 0,
    progress: 0,
    pose: 'idle',
    poseIndex: 0,
    x: 120,
    y: 150,
    groundY: 200,
    facing: 'right',
    motion: {
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      offsetX: 0,
      offsetY: 0,
      shadowScale: 1,
      shadowOpacity: 1,
    },
    scale: 1,
    blanket: { x: 0, y: 0, visible: false, mode: 'ground', coverProgress: 0, alpha: 0 },
    reducedMotion: false,
    hidden: false,
    ...overrides,
  }
}

/** 眨眼眼睑/睫线在 128px 视觉尺寸下的椭圆半径均 < 10；投影椭圆半径远大于此。 */
function eyeEllipseCalls(ctx: { ellipse: ReturnType<typeof vi.fn> }) {
  return ctx.ellipse.mock.calls.filter((args) => Number(args[2]) < 10 && Number(args[3]) < 10)
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('小析眨眼配置', () => {
  it('闭眼曲线在 0 / 峰值 / 结束时正确，且睁开慢于闭合', () => {
    expect(blinkClosureAt(0)).toBe(0)
    expect(blinkClosureAt(PET_BLINK_DURATION_MS)).toBe(0)
    expect(blinkClosureAt(PET_BLINK_DURATION_MS + 40)).toBe(0)
    const peak = PET_BLINK_DURATION_MS * 0.34
    expect(blinkClosureAt(peak)).toBeCloseTo(1, 5)
    expect(blinkClosureAt(peak * 0.5)).toBeGreaterThan(0.4)
    // 闭合 34%，睁开 66%：时间过半时仍处于大半闭合状态，说明睁开慢于闭合
    expect(blinkClosureAt(PET_BLINK_DURATION_MS * 0.5)).toBeGreaterThan(0.5)
    expect(blinkClosureAt(PET_BLINK_DURATION_MS * 0.34)).toBeCloseTo(1, 5)
  })

  it('覆盖常用睁眼动作；睡眠/已闭眼/夸张表情不叠加', () => {
    for (const pose of ['idle', 'walk_1', 'walk_2', 'walk_3', 'walk_4', 'run_1', 'run_2', 'run_3', 'think_q', 'greet']) {
      expect(PET_BLINK_EYE_BOXES[pose], pose).toBeDefined()
      expect(PET_BLINK_EYE_BOXES[pose]).toHaveLength(2)
    }
    for (const pose of ['sleep_1', 'sleep_2', 'happy_wave', 'hydrate', 'cry_sad', 'star_eyes', 'pillow_hug']) {
      expect(PET_BLINK_EYE_BOXES[pose], pose).toBeUndefined()
    }
    // 双眼框不重叠且在 200×200 单元格内
    for (const [left, right] of Object.values(PET_BLINK_EYE_BOXES)) {
      expect(left.x + left.width).toBeLessThan(right.x)
      expect(left.y).toBeGreaterThanOrEqual(0)
      expect(left.y + left.height).toBeLessThanOrEqual(200)
    }
  })
})

describe('PetRenderer 眨眼绘制', () => {
  it('requestBlink 立即触发一次眼睑叠加，结束后恢复；随后自然眨眼按时间发生', async () => {
    installImageMock()
    const ctx = installCanvasMock()
    const renderer = new PetRenderer(document.createElement('canvas'))
    renderer.resize(240, 240, 1)
    expect(await renderer.loadAtlas('/atlas.webp')).toBe(true)
    ctx.ellipse.mockClear()

    renderer.render(makeFrame({ nowMs: 0 }))
    renderer.render(makeFrame({ nowMs: 1000 }))
    expect(eyeEllipseCalls(ctx)).toHaveLength(0)

    renderer.requestBlink()
    renderer.render(makeFrame({ nowMs: 1000 }))
    expect(renderer.blinkTotal).toBe(1)
    expect(eyeEllipseCalls(ctx)).toHaveLength(0) // 起始帧强度 0
    ctx.ellipse.mockClear()

    // 58ms：闭合峰值附近，双眼眼睑 + 双眼睫线共 4 个椭圆（2 fill + 2 stroke 弧）
    renderer.render(makeFrame({ nowMs: 1000 + PET_BLINK_DURATION_MS * 0.34 }))
    expect(renderer.currentBlinkAmount).toBeGreaterThan(0.9)
    expect(eyeEllipseCalls(ctx)).toHaveLength(4)

    renderer.render(makeFrame({ nowMs: 1000 + PET_BLINK_DURATION_MS + 5 }))
    expect(renderer.currentBlinkAmount).toBe(0)
    expect(renderer.blinkTotal).toBe(1)
    ctx.ellipse.mockClear()

    // 自然眨眼：首次延迟后开始
    renderer.render(makeFrame({ nowMs: PET_BLINK_FIRST_DELAY_MS }))
    renderer.render(makeFrame({ nowMs: PET_BLINK_FIRST_DELAY_MS + PET_BLINK_DURATION_MS * 0.34 }))
    expect(renderer.blinkTotal).toBe(2)
    expect(renderer.currentBlinkAmount).toBeGreaterThan(0.9)
    expect(eyeEllipseCalls(ctx)).toHaveLength(4)
    renderer.destroy()
  })

  it('reducedMotion 下不自动眨眼，也不响应互动眨眼请求', async () => {
    installImageMock()
    const ctx = installCanvasMock()
    const renderer = new PetRenderer(document.createElement('canvas'))
    renderer.resize(240, 240, 1)
    await renderer.loadAtlas('/atlas.webp')
    ctx.ellipse.mockClear()

    renderer.render(makeFrame({ nowMs: 5000, reducedMotion: true }))
    renderer.requestBlink()
    renderer.render(makeFrame({ nowMs: 5100, reducedMotion: true }))
    expect(renderer.blinkTotal).toBe(0)
    expect(renderer.currentBlinkAmount).toBe(0)
    expect(eyeEllipseCalls(ctx)).toHaveLength(0)
    renderer.destroy()
  })
})
