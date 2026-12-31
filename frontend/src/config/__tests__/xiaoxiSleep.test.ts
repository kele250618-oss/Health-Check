import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  XIAO_XI_SLEEP_ASSET_VERSION,
  XIAO_XI_SLEEP_DRAW_HEIGHT_RATIO,
  XIAO_XI_SLEEP_ENTER_FRAMES,
  XIAO_XI_SLEEP_ENTER_FRAME_MS,
  XIAO_XI_SLEEP_LOOP_FRAMES,
  XIAO_XI_SLEEP_LOOP_FRAME_MS,
  XIAO_XI_SLEEP_SHEET,
  XIAO_XI_SLEEP_WAKE_FRAME_MS,
  XiaoXiSleepAnimator,
  resolveXiaoXiSleepDrawRect,
  resolveXiaoXiSleepFrameCell,
  resolveXiaoXiSleepRequested,
  xiaoXiSleepSheetUrl,
} from '@/config/xiaoxiSleep'

const SLEEP_ROOT = resolve(process.cwd(), 'public/assets/sleep')

function readPngSize(path: string): { width: number; height: number } {
  const buf = readFileSync(path)
  expect(buf.slice(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

/** 连续推进 animator 直到给定总时长，返回每个采样点的帧号。 */
function sampleAt(animator: XiaoXiSleepAnimator, times: number[]): { t: number; frame: number | null; phase: string }[] {
  const out: { t: number; frame: number | null; phase: string }[] = []
  let now = 0
  for (const t of times) {
    animator.advance(t - now)
    now = t
    out.push({ t, frame: animator.frameIndex, phase: animator.currentPhase })
  }
  return out
}

describe('小析睡觉模式配置（xiaoxiSleep）', () => {
  it('两段式时序落在需求建议区间：入睡 450–600ms/帧、熟睡 700–900ms/帧、唤醒 250ms/帧', () => {
    expect(XIAO_XI_SLEEP_ENTER_FRAME_MS).toBeGreaterThanOrEqual(450)
    expect(XIAO_XI_SLEEP_ENTER_FRAME_MS).toBeLessThanOrEqual(600)
    expect(XIAO_XI_SLEEP_LOOP_FRAME_MS).toBeGreaterThanOrEqual(700)
    expect(XIAO_XI_SLEEP_LOOP_FRAME_MS).toBeLessThanOrEqual(900)
    expect(XIAO_XI_SLEEP_WAKE_FRAME_MS).toBe(250)
    expect([...XIAO_XI_SLEEP_ENTER_FRAMES]).toEqual([0, 1, 2, 3, 4])
    expect([...XIAO_XI_SLEEP_LOOP_FRAMES]).toEqual([5, 6, 7])
    expect(XIAO_XI_SLEEP_SHEET.columns).toBe(4)
    expect(XIAO_XI_SLEEP_SHEET.rows).toBe(2)
    expect(XIAO_XI_SLEEP_SHEET.width).toBe(1344)
    expect(XIAO_XI_SLEEP_SHEET.height).toBe(756)
    expect(XIAO_XI_SLEEP_SHEET.cellWidth).toBe(336)
    expect(XIAO_XI_SLEEP_SHEET.cellHeight).toBe(378)
    expect(xiaoXiSleepSheetUrl()).toContain(`xiaoxi_sleep_sheet.png?v=${XIAO_XI_SLEEP_ASSET_VERSION}`)
  })

  it('雪碧图与 8 张单帧资源齐全，清单尺寸/帧序/时序与前端常量一致', () => {
    const manifest = JSON.parse(readFileSync(resolve(SLEEP_ROOT, 'manifest.json'), 'utf-8'))
    expect(manifest.sheet).toBe('xiaoxi_sleep_sheet.png')
    expect(manifest.sheetSize).toEqual({ w: 1344, h: 756 })
    expect(manifest.cellSize).toEqual({ w: 336, h: 378 })
    expect(manifest.columns).toBe(4)
    expect(manifest.rows).toBe(2)
    expect(manifest.frameCount).toBe(8)
    expect(manifest.timingMs.enterFrames).toEqual([...XIAO_XI_SLEEP_ENTER_FRAMES])
    expect(manifest.timingMs.enterFrameMs).toBe(XIAO_XI_SLEEP_ENTER_FRAME_MS)
    expect(manifest.timingMs.loopFrames).toEqual([...XIAO_XI_SLEEP_LOOP_FRAMES])
    expect(manifest.timingMs.loopFrameMs).toBe(XIAO_XI_SLEEP_LOOP_FRAME_MS)
    expect(manifest.timingMs.wakeFrameMs).toBe(XIAO_XI_SLEEP_WAKE_FRAME_MS)
    expect(manifest.frames.map((f: { index: number }) => f.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(readPngSize(resolve(SLEEP_ROOT, 'xiaoxi_sleep_sheet.png'))).toEqual({ width: 1344, height: 756 })
    for (let i = 0; i < 8; i++) {
      expect(existsSync(resolve(SLEEP_ROOT, `sleep_${i}.png`))).toBe(true)
      expect(readPngSize(resolve(SLEEP_ROOT, `sleep_${i}.png`))).toEqual({ width: 336, height: 378 })
    }
    // 预处理校验：每帧内容底边对齐基线、四角透明、内部白色（短裤/袜子/枕头/被子）保留
    for (const frame of manifest.validation.frames) {
      expect(frame.baselineY).toBe(XIAO_XI_SLEEP_SHEET.baselineY)
      expect(frame.internalWhitePixels).toBeGreaterThanOrEqual(400)
      expect(frame.contentBBox.x0).toBeGreaterThanOrEqual(0)
      expect(frame.contentBBox.x1).toBeLessThan(336)
      expect(frame.contentBBox.y1).toBe(XIAO_XI_SLEEP_SHEET.baselineY)
    }
    expect(manifest.validation.adjacentDiffPixels.every((n: number) => n > 500)).toBe(true)
  })

  it('休息模式按钮 / 闲置自动入睡 / 休息帧预设三种现有开关都能触发睡觉视觉，其他状态不误触', () => {
    expect(resolveXiaoXiSleepRequested({ activityMode: 'rest', petState: 'idle', framePreset: 'auto' })).toBe(true)
    expect(resolveXiaoXiSleepRequested({ activityMode: null, petState: 'sleep', framePreset: 'auto' })).toBe(true)
    expect(resolveXiaoXiSleepRequested({ activityMode: null, petState: 'idle', framePreset: 'rest' })).toBe(true)
    expect(resolveXiaoXiSleepRequested({ activityMode: 'leisure', petState: 'idle', framePreset: 'auto' })).toBe(false)
    expect(resolveXiaoXiSleepRequested({ activityMode: null, petState: 'walk', framePreset: 'walking' })).toBe(false)
    expect(resolveXiaoXiSleepRequested({ activityMode: null, petState: 'idle', framePreset: 'calm' })).toBe(false)
    expect(resolveXiaoXiSleepRequested({})).toBe(false)
  })

  it('帧号 → 雪碧图单元格按从左到右、从上到下编号并钳制越界', () => {
    expect(resolveXiaoXiSleepFrameCell(0)).toEqual({ index: 0, col: 0, row: 0, sx: 0, sy: 0 })
    expect(resolveXiaoXiSleepFrameCell(3)).toEqual({ index: 3, col: 3, row: 0, sx: 1008, sy: 0 })
    expect(resolveXiaoXiSleepFrameCell(4)).toEqual({ index: 4, col: 0, row: 1, sx: 0, sy: 378 })
    expect(resolveXiaoXiSleepFrameCell(7)).toEqual({ index: 7, col: 3, row: 1, sx: 1008, sy: 378 })
    expect(resolveXiaoXiSleepFrameCell(-5).index).toBe(0)
    expect(resolveXiaoXiSleepFrameCell(99).index).toBe(7)
    expect(resolveXiaoXiSleepFrameCell(Number.NaN).index).toBe(0)
  })

  it('绘制矩形为整数像素、帧间尺寸恒定且底边基线对齐脚底（切帧无缩放抖动）', () => {
    for (const scale of [0.75, 1, 1.25]) {
      const visual = 160 * scale
      const a = resolveXiaoXiSleepDrawRect(300.4, 500.6, visual)
      const b = resolveXiaoXiSleepDrawRect(300.4, 500.6, visual)
      expect(a).toEqual(b)
      expect(Number.isInteger(a.x)).toBe(true)
      expect(Number.isInteger(a.y)).toBe(true)
      expect(Number.isInteger(a.width)).toBe(true)
      expect(Number.isInteger(a.height)).toBe(true)
      expect(a.height).toBeGreaterThan(visual * 0.8)
      expect(a.height).toBeLessThan(visual)
      expect(a.width).toBeLessThan(a.height)
      // 底边基线对齐脚底 footY（整数像素取整误差 ≤1px）
      expect(Math.abs(a.y + (a.height * XIAO_XI_SLEEP_SHEET.baselineY) / XIAO_XI_SLEEP_SHEET.cellHeight - 500.6)).toBeLessThanOrEqual(1)
    }
    expect(XIAO_XI_SLEEP_DRAW_HEIGHT_RATIO).toBeCloseTo(0.906, 3)
  })
})

describe('XiaoXiSleepAnimator 两段式有限状态机', () => {
  it('进入后先一次性播放 0→1→2→3→4（每帧 520ms），结束后自动进入 5→6→7 循环（每帧 800ms）', () => {
    const animator = new XiaoXiSleepAnimator()
    expect(animator.frameIndex).toBeNull()
    expect(animator.currentPhase).toBe('idle')
    expect(animator.activate()).toBe(true)
    expect(animator.frameIndex).toBe(0)

    const samples = sampleAt(animator, [
      0, 519, 520, 1039, 1040, 1560, 2080, 2599,
      2600, 3399, 3400, 4199, 4200, 4999, 5000, 6600,
    ])
    const enter = samples.slice(0, 8)
    expect(enter.map((s) => s.frame)).toEqual([0, 0, 1, 1, 2, 3, 4, 4])
    expect(enter.every((s) => s.phase === 'enter')).toBe(true)

    // 2600ms 起进入熟睡循环：5 → 6 → 7 → 5 …
    const loop = samples.slice(8)
    expect(loop.map((s) => s.frame)).toEqual([5, 5, 6, 6, 7, 7, 5, 7])
    expect(loop.every((s) => s.phase === 'loop')).toBe(true)
    expect(animator.currentPhase).toBe('loop')
  })

  it('退出时从 4→3→2→1→0 平滑回落（每帧 250ms），播完自动回到 idle', () => {
    const animator = new XiaoXiSleepAnimator()
    animator.activate()
    animator.advance(3000) // 已进入熟睡循环
    expect(animator.currentPhase).toBe('loop')
    expect(animator.deactivate()).toBe(true)
    expect(animator.currentPhase).toBe('wake')
    expect(animator.frameIndex).toBe(4)
    const wake = sampleAt(animator, [249, 250, 499, 500, 749, 750, 999, 1000, 1249, 1250])
    expect(wake.map((s) => s.frame)).toEqual([4, 3, 3, 2, 2, 1, 1, 0, 0, null])
    expect(animator.currentPhase).toBe('idle')
    expect(animator.deactivate()).toBe(false)
  })

  it('入睡过渡中途退出：从当前帧往回落，不会先跳到第 4 帧', () => {
    const animator = new XiaoXiSleepAnimator()
    animator.activate()
    animator.advance(1100) // 入睡第 2 帧
    expect(animator.frameIndex).toBe(2)
    animator.deactivate()
    expect(animator.frameIndex).toBe(2)
    const wake = sampleAt(animator, [249, 250, 500, 750])
    expect(wake.map((s) => s.frame)).toEqual([2, 1, 0, null])
    expect(animator.currentPhase).toBe('idle')
  })

  it('快速重复触发：重复 activate / deactivate 幂等，不叠加多套动画；wake 中重新进入从 0 重新开始', () => {
    const animator = new XiaoXiSleepAnimator()
    expect(animator.activate()).toBe(true)
    expect(animator.activate()).toBe(false)
    animator.advance(600) // 第 1 帧
    expect(animator.activate()).toBe(false)
    expect(animator.frameIndex).toBe(1)
    animator.deactivate()
    animator.deactivate()
    expect(animator.frameIndex).toBe(1)
    animator.advance(100)
    // wake 中再次进入：直接回到入睡过渡第 0 帧（清理旧唤醒进度）
    expect(animator.activate()).toBe(true)
    expect(animator.currentPhase).toBe('enter')
    expect(animator.frameIndex).toBe(0)
    expect(animator.frameElapsedMs).toBe(0)
  })

  it('reset 硬重置立即回到 idle，不播放唤醒段；非法/负数 dt 不推进、大步长跨段结转不越界', () => {
    const animator = new XiaoXiSleepAnimator()
    animator.activate()
    animator.advance(1000)
    animator.reset()
    expect(animator.currentPhase).toBe('idle')
    expect(animator.frameIndex).toBeNull()
    expect(animator.advance(500)).toBeNull()

    animator.activate()
    animator.advance(-1000)
    expect(animator.frameIndex).toBe(0)
    animator.advance(Number.NaN)
    expect(animator.frameIndex).toBe(0)

    // 一次性推进跨越入睡段 2600ms + 一个循环周期 2400ms + 400ms → 循环第 5 帧
    animator.advance(2600 + 2400 + 400)
    expect(animator.currentPhase).toBe('loop')
    expect(animator.frameIndex).toBe(5)
    // 唤醒段一次性超过 5×250ms → 直接 idle
    animator.deactivate()
    animator.advance(5000)
    expect(animator.currentPhase).toBe('idle')
    expect(animator.frameIndex).toBeNull()
  })

  it('长时循环帧号始终在 5..7 内，单帧停留时长符合 800ms 节奏', () => {
    const animator = new XiaoXiSleepAnimator()
    animator.activate()
    animator.advance(2600)
    const seen: number[] = []
    let lastFrame = animator.frameIndex!
    let lastChange = 0
    const dwell: number[] = []
    for (let t = 16; t <= 2600 + 8000; t += 16) {
      animator.advance(16)
      const frame = animator.frameIndex!
      if (frame !== lastFrame) {
        dwell.push(t - lastChange)
        lastChange = t
        lastFrame = frame
      }
      if (seen[seen.length - 1] !== frame) seen.push(frame)
    }
    expect(seen.every((f) => f >= 5 && f <= 7)).toBe(true)
    // 5→6→7 严格顺序循环
    for (let i = 1; i < seen.length; i++) {
      const expected = seen[i - 1] === 7 ? 5 : seen[i - 1] + 1
      expect(seen[i]).toBe(expected)
    }
    // 16ms 采样量化误差内每帧 800ms
    expect(dwell.length).toBeGreaterThan(7)
    expect(dwell.every((d) => d >= 784 && d <= 816)).toBe(true)
  })
})
