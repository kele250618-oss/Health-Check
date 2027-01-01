import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  XIAO_XI_OUTFIT_SLEEP_SHEETS,
  XIAO_XI_REST_SLEEP_DRAW_HEIGHT_RATIO,
  XIAO_XI_REST_SLEEP_ENTER_FRAMES,
  XIAO_XI_REST_SLEEP_ENTER_FRAME_MS,
  XIAO_XI_REST_SLEEP_LOOP_FRAMES,
  XIAO_XI_REST_SLEEP_LOOP_FRAME_MS,
  XIAO_XI_REST_SLEEP_SHEET,
  XIAO_XI_REST_SLEEP_TIMING,
  XIAO_XI_REST_SLEEP_WAKE_FRAME_MS,
  XIAO_XI_REVIEW_SLEEP_ASSET_VERSION,
  XIAO_XI_REVIEW_SLEEP_DRAW_HEIGHT_RATIO,
  XIAO_XI_REVIEW_SLEEP_ENTER_FRAMES,
  XIAO_XI_REVIEW_SLEEP_ENTER_FRAME_MS,
  XIAO_XI_REVIEW_SLEEP_LOOP_FRAMES,
  XIAO_XI_REVIEW_SLEEP_LOOP_FRAME_MS,
  XIAO_XI_REVIEW_SLEEP_SHEET,
  XIAO_XI_REVIEW_SLEEP_STANDING_CONTENT_HEIGHT,
  XIAO_XI_REVIEW_SLEEP_TIMING,
  XIAO_XI_REVIEW_SLEEP_WAKE_FRAME_MS,
  XIAO_XI_SLEEP_ASSET_VERSION,
  XIAO_XI_SLEEP_DRAW_HEIGHT_RATIO,
  XIAO_XI_SLEEP_ENTER_FRAMES,
  XIAO_XI_SLEEP_ENTER_FRAME_MS,
  XIAO_XI_SLEEP_LOOP_FRAMES,
  XIAO_XI_SLEEP_LOOP_FRAME_MS,
  XIAO_XI_SLEEP_SHEET,
  XIAO_XI_SLEEP_STANDING_CONTENT_HEIGHT,
  XIAO_XI_SLEEP_WAKE_FRAME_MS,
  XIAO_XI_STUDY_SLEEP_SHEET,
  XiaoXiSleepAnimator,
  resolveXiaoXiOutfitSleepProfile,
  resolveXiaoXiSleepDrawRect,
  resolveXiaoXiSleepFrameCell,
  resolveXiaoXiSleepRequested,
  resolveXiaoXiSleepSheetRoute,
  xiaoXiSleepSheetUrl,
} from '@/config/xiaoxiSleep'

const SLEEP_ROOT = resolve(process.cwd(), 'public/assets/sleep')
const REST_SLEEP_ROOT = resolve(SLEEP_ROOT, 'rest')
const REVIEW_SLEEP_ROOT = resolve(SLEEP_ROOT, 'review')

function readPngSize(path: string): { width: number; height: number } {
  const buf = readFileSync(path)
  expect(buf.slice(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

/** 连续推进 animator 到给定总时长（相对当前时刻的毫秒点），返回每个采样点的帧号。 */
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

describe('小析运动装睡觉模式配置（xiaoxiSleep 16 帧 4×4）', () => {
  it('两段式时序落在需求建议区间：入睡 220–280ms/帧、熟睡 650–800ms/帧、唤醒 120–160ms/帧', () => {
    expect(XIAO_XI_SLEEP_ENTER_FRAME_MS).toBeGreaterThanOrEqual(220)
    expect(XIAO_XI_SLEEP_ENTER_FRAME_MS).toBeLessThanOrEqual(280)
    expect(XIAO_XI_SLEEP_LOOP_FRAME_MS).toBeGreaterThanOrEqual(650)
    expect(XIAO_XI_SLEEP_LOOP_FRAME_MS).toBeLessThanOrEqual(800)
    expect(XIAO_XI_SLEEP_WAKE_FRAME_MS).toBeGreaterThanOrEqual(120)
    expect(XIAO_XI_SLEEP_WAKE_FRAME_MS).toBeLessThanOrEqual(160)
    expect([...XIAO_XI_SLEEP_ENTER_FRAMES]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
    expect([...XIAO_XI_SLEEP_LOOP_FRAMES]).toEqual([12, 13, 14, 15])
    expect(XIAO_XI_SLEEP_SHEET.columns).toBe(4)
    expect(XIAO_XI_SLEEP_SHEET.rows).toBe(4)
    expect(XIAO_XI_SLEEP_SHEET.width).toBe(1344)
    expect(XIAO_XI_SLEEP_SHEET.height).toBe(1512)
    expect(XIAO_XI_SLEEP_SHEET.cellWidth).toBe(336)
    expect(XIAO_XI_SLEEP_SHEET.cellHeight).toBe(378)
    expect(XIAO_XI_SLEEP_SHEET.frameCount).toBe(16)
    expect(XIAO_XI_SLEEP_SHEET.baselineY).toBe(370)
    expect(XIAO_XI_SLEEP_SHEET.anchor).toEqual({ x: 0.5, y: 1.0 })
    expect(XIAO_XI_SLEEP_ASSET_VERSION).toContain('sleep-v2')
    expect(xiaoXiSleepSheetUrl()).toContain(`xiaoxi_sleep_sheet.png?v=${XIAO_XI_SLEEP_ASSET_VERSION}`)
  })

  it('运动装 16 帧雪碧图与 16 张单帧资源齐全，清单尺寸/帧序/时序与前端常量一致', () => {
    const manifest = JSON.parse(readFileSync(resolve(SLEEP_ROOT, 'manifest.json'), 'utf-8'))
    expect(manifest.name).toBe('xiaoxi_sleep_16frames_sport')
    expect(manifest.outfit).toBe('sport')
    expect(manifest.sheet).toBe('xiaoxi_sleep_sheet.png')
    expect(manifest.sheetSize).toEqual({ w: 1344, h: 1512 })
    expect(manifest.cellSize).toEqual({ w: 336, h: 378 })
    expect(manifest.columns).toBe(4)
    expect(manifest.rows).toBe(4)
    expect(manifest.frameCount).toBe(16)
    expect(manifest.baselineY).toBe(370)
    expect(manifest.anchor).toEqual({ x: 0.5, y: 1.0 })
    expect(manifest.timingMs.enterFrames).toEqual([...XIAO_XI_SLEEP_ENTER_FRAMES])
    expect(manifest.timingMs.enterFrameMs).toBe(XIAO_XI_SLEEP_ENTER_FRAME_MS)
    expect(manifest.timingMs.loopFrames).toEqual([...XIAO_XI_SLEEP_LOOP_FRAMES])
    expect(manifest.timingMs.loopFrameMs).toBe(XIAO_XI_SLEEP_LOOP_FRAME_MS)
    expect(manifest.timingMs.wakeFrameMs).toBe(XIAO_XI_SLEEP_WAKE_FRAME_MS)
    expect(manifest.timingMs.wakeOrder).toEqual([11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0])
    expect(manifest.frames.map((f: { index: number }) => f.index)).toEqual(Array.from({ length: 16 }, (_, i) => i))
    expect(readPngSize(resolve(SLEEP_ROOT, 'xiaoxi_sleep_sheet.png'))).toEqual({ width: 1344, height: 1512 })
    for (let i = 0; i < 16; i++) {
      expect(existsSync(resolve(SLEEP_ROOT, `sleep_${i}.png`))).toBe(true)
      expect(readPngSize(resolve(SLEEP_ROOT, `sleep_${i}.png`))).toEqual({ width: 336, height: 378 })
    }
    // 预处理校验：每帧内容底边对齐基线、四角透明、内部白色（卫衣/袜子/枕头/被子）保留、无低 alpha 杂点
    const boxes: { x0: number; y0: number; x1: number; y1: number }[] = []
    for (const frame of manifest.validation.frames) {
      expect(frame.baselineY).toBe(XIAO_XI_SLEEP_SHEET.baselineY)
      expect(frame.internalWhitePixels).toBeGreaterThanOrEqual(400)
      expect(frame.contentBBox.x0).toBeGreaterThanOrEqual(0)
      expect(frame.contentBBox.x1).toBeLessThan(336)
      expect(frame.contentBBox.y1).toBe(XIAO_XI_SLEEP_SHEET.baselineY)
      boxes.push(frame.contentBBox)
    }
    // 水平居中：每帧内容包围盒中心与画布中线 x=168 偏差 ≤1px（切帧不左右抽搐）
    for (const box of boxes) {
      expect(Math.abs((box.x0 + box.x1) / 2 - 168)).toBeLessThanOrEqual(1)
    }
    expect(manifest.standingFrameContentHeight).toBe(XIAO_XI_SLEEP_STANDING_CONTENT_HEIGHT)
    expect(manifest.validation.standingFrameContentHeight).toBe(XIAO_XI_SLEEP_STANDING_CONTENT_HEIGHT)
    expect(manifest.validation.adjacentDiffPixels.every((n: number) => n > 500)).toBe(true)
  })

  it('休息装（rest）保留旧版 8 帧 4×2 雪碧图与旧时序，不被运动装素材替换', () => {
    expect(XIAO_XI_REST_SLEEP_SHEET.width).toBe(1344)
    expect(XIAO_XI_REST_SLEEP_SHEET.height).toBe(756)
    expect(XIAO_XI_REST_SLEEP_SHEET.columns).toBe(4)
    expect(XIAO_XI_REST_SLEEP_SHEET.rows).toBe(2)
    expect(XIAO_XI_REST_SLEEP_SHEET.frameCount).toBe(8)
    expect([...XIAO_XI_REST_SLEEP_ENTER_FRAMES]).toEqual([0, 1, 2, 3, 4])
    expect([...XIAO_XI_REST_SLEEP_LOOP_FRAMES]).toEqual([5, 6, 7])
    expect(XIAO_XI_REST_SLEEP_ENTER_FRAME_MS).toBe(520)
    expect(XIAO_XI_REST_SLEEP_LOOP_FRAME_MS).toBe(800)
    expect(XIAO_XI_REST_SLEEP_WAKE_FRAME_MS).toBe(250)
    expect(XIAO_XI_REST_SLEEP_DRAW_HEIGHT_RATIO).toBeCloseTo(0.906, 3)
    const manifest = JSON.parse(readFileSync(resolve(REST_SLEEP_ROOT, 'manifest.json'), 'utf-8'))
    expect(manifest.frameCount).toBe(8)
    expect(manifest.columns).toBe(4)
    expect(manifest.rows).toBe(2)
    expect(readPngSize(resolve(REST_SLEEP_ROOT, 'xiaoxi_sleep_sheet.png'))).toEqual({ width: 1344, height: 756 })
    for (let i = 0; i < 8; i++) {
      expect(existsSync(resolve(REST_SLEEP_ROOT, `sleep_${i}.png`))).toBe(true)
      expect(readPngSize(resolve(REST_SLEEP_ROOT, `sleep_${i}.png`))).toEqual({ width: 336, height: 378 })
    }
  })

  it('睡眠雪碧图穿搭路由：sport 用 16 帧运动装图，rest 用旧 8 帧，study/review 用学习服 20 帧，training 用独立 8 帧图', () => {
    expect(resolveXiaoXiSleepSheetRoute('sport')).toBe('sport')
    expect(resolveXiaoXiSleepSheetRoute('rest')).toBe('rest')
    expect(resolveXiaoXiSleepSheetRoute('review')).toBe('review')
    expect(resolveXiaoXiSleepSheetRoute('study')).toBe('review')
    expect(resolveXiaoXiSleepSheetRoute('training')).toBe('training')
    expect(resolveXiaoXiSleepSheetRoute(null)).toBe('sport')
    expect(resolveXiaoXiSleepSheetRoute(undefined)).toBe('sport')
    expect(resolveXiaoXiSleepSheetRoute('unknown-outfit')).toBe('sport')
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

  it('帧号 → 雪碧图单元格按从左到右、从上到下编号并钳制越界到 0..15', () => {
    expect(resolveXiaoXiSleepFrameCell(0)).toEqual({ index: 0, col: 0, row: 0, sx: 0, sy: 0 })
    expect(resolveXiaoXiSleepFrameCell(3)).toEqual({ index: 3, col: 3, row: 0, sx: 1008, sy: 0 })
    expect(resolveXiaoXiSleepFrameCell(4)).toEqual({ index: 4, col: 0, row: 1, sx: 0, sy: 378 })
    expect(resolveXiaoXiSleepFrameCell(7)).toEqual({ index: 7, col: 3, row: 1, sx: 1008, sy: 378 })
    expect(resolveXiaoXiSleepFrameCell(11)).toEqual({ index: 11, col: 3, row: 2, sx: 1008, sy: 756 })
    expect(resolveXiaoXiSleepFrameCell(12)).toEqual({ index: 12, col: 0, row: 3, sx: 0, sy: 1134 })
    expect(resolveXiaoXiSleepFrameCell(15)).toEqual({ index: 15, col: 3, row: 3, sx: 1008, sy: 1134 })
    expect(resolveXiaoXiSleepFrameCell(-5).index).toBe(0)
    expect(resolveXiaoXiSleepFrameCell(99).index).toBe(15)
    expect(resolveXiaoXiSleepFrameCell(15.9)).toEqual({ index: 15, col: 3, row: 3, sx: 1008, sy: 1134 })
    expect(resolveXiaoXiSleepFrameCell(Number.NaN).index).toBe(0)
    // 休息装旧 8 帧雪碧图仍按 4×2 切片
    expect(resolveXiaoXiSleepFrameCell(7, XIAO_XI_REST_SLEEP_SHEET)).toEqual({ index: 7, col: 3, row: 1, sx: 1008, sy: 378 })
    expect(resolveXiaoXiSleepFrameCell(99, XIAO_XI_REST_SLEEP_SHEET).index).toBe(7)
  })

  it('绘制矩形为整数像素、帧间尺寸恒定且底边基线对齐脚底，第 0 帧站立角色高度与穿搭 idle 176/200 严格一致', () => {
    for (const scale of [0.75, 1, 1.25]) {
      const visual = 160 * scale
      const a = resolveXiaoXiSleepDrawRect(300.4, 500.6, visual)
      const b = resolveXiaoXiSleepDrawRect(300.4, 500.6, visual)
      expect(a).toEqual(b)
      expect(Number.isInteger(a.x)).toBe(true)
      expect(Number.isInteger(a.y)).toBe(true)
      expect(Number.isInteger(a.width)).toBe(true)
      expect(Number.isInteger(a.height)).toBe(true)
      expect(a.width).toBeLessThan(a.height)
      // 单一等比缩放：绘制宽高比严格等于单格 336/378（非等比拉伸误差 ≤1px）
      expect(Math.abs(a.width - (a.height * XIAO_XI_SLEEP_SHEET.cellWidth) / XIAO_XI_SLEEP_SHEET.cellHeight)).toBeLessThanOrEqual(1)
      // 站立帧内容高 313 像素映射后与穿搭 idle 身高（176/200 × visualSize）一致
      const visibleHeight = (a.height * XIAO_XI_SLEEP_STANDING_CONTENT_HEIGHT) / XIAO_XI_SLEEP_SHEET.cellHeight
      expect(Math.abs(visibleHeight - visual * (176 / 200))).toBeLessThanOrEqual(1)
      // 底边基线对齐脚底 footY（整数像素取整误差 ≤1px）
      expect(Math.abs(a.y + (a.height * XIAO_XI_SLEEP_SHEET.baselineY) / XIAO_XI_SLEEP_SHEET.cellHeight - 500.6)).toBeLessThanOrEqual(1)
    }
    expect(XIAO_XI_SLEEP_STANDING_CONTENT_HEIGHT).toBe(313)
    expect(XIAO_XI_SLEEP_DRAW_HEIGHT_RATIO).toBeCloseTo((176 / 200) * (378 / 313), 6)
    expect(XIAO_XI_SLEEP_DRAW_HEIGHT_RATIO).toBeCloseTo(1.0627, 4)
    // 休息装沿用旧绘制矩形比例
    const restRect = resolveXiaoXiSleepDrawRect(300, 500, 128, {
      sheet: XIAO_XI_REST_SLEEP_SHEET,
      heightRatio: XIAO_XI_REST_SLEEP_DRAW_HEIGHT_RATIO,
    })
    expect(restRect).toEqual({ x: 249, y: 386, width: 103, height: 116 })
  })
})

describe('XiaoXiSleepAnimator 两段式有限状态机（16 帧 4×4）', () => {
  it('进入后一次性播放 0→…→11（每帧 250ms），结束后自动切换到 12→13→14→15 循环（每帧 700ms）', () => {
    const animator = new XiaoXiSleepAnimator()
    expect(animator.frameIndex).toBeNull()
    expect(animator.currentPhase).toBe('idle')
    expect(animator.activate()).toBe(true)
    expect(animator.frameIndex).toBe(0)

    // 入睡段每帧边界：0/249/250/…/2749/2750/2999 → 0..11，第 3000ms 自动进入 loop 第 12 帧
    const enterTimes = [0, 249, 250, 499, 2749, 2750, 2999]
    const samples = sampleAt(animator, enterTimes)
    expect(samples.map((s) => s.frame)).toEqual([0, 0, 1, 1, 10, 11, 11])
    expect(samples.every((s) => s.phase === 'enter')).toBe(true)

    // 3000ms 起进入熟睡循环：12 → 13 → 14 → 15 → 12 …（每帧 700ms，周期 2800ms）
    // 注意：上一组采样已推进到 2999ms，此处传入相对 2999ms 的时间点。
    const loop = sampleAt(animator, [1, 700, 701, 1400, 1401, 2100, 2101, 2800, 2801, 3501])
    expect(loop.map((s) => s.frame)).toEqual([12, 12, 13, 13, 14, 14, 15, 15, 12, 13])
    expect(loop.every((s) => s.phase === 'loop')).toBe(true)
    expect(animator.currentPhase).toBe('loop')
  })

  it('退出时从第 11 帧逆序回落到 0（每帧 140ms），播完自动回到 idle', () => {
    const animator = new XiaoXiSleepAnimator()
    animator.activate()
    animator.advance(3000 + 900) // 已进入熟睡循环（第 13 帧）
    expect(animator.currentPhase).toBe('loop')
    expect(animator.frameIndex).toBe(13)
    expect(animator.deactivate()).toBe(true)
    expect(animator.currentPhase).toBe('wake')
    expect(animator.frameIndex).toBe(11)

    const times: number[] = []
    for (let t = 0; t <= 1540; t += 140) times.push(t, t + 139)
    times.push(1680)
    const wake = sampleAt(animator, times)
    for (const s of wake) {
      const steps = Math.floor(s.t / XIAO_XI_SLEEP_WAKE_FRAME_MS)
      expect(s.frame).toBe(steps > 11 ? null : 11 - steps)
    }
    expect(wake[0].frame).toBe(11)
    expect(wake[wake.length - 2]).toMatchObject({ t: 1679, frame: 0 })
    expect(wake[wake.length - 1]).toMatchObject({ t: 1680, frame: null })
    expect(animator.currentPhase).toBe('idle')
    expect(animator.deactivate()).toBe(false)
  })

  it('入睡过渡中途退出：从当前 enter 帧往回落，不会先跳到第 11 帧', () => {
    const animator = new XiaoXiSleepAnimator()
    animator.activate()
    animator.advance(250 * 3 + 10) // 入睡第 3 帧
    expect(animator.frameIndex).toBe(3)
    animator.deactivate()
    expect(animator.frameIndex).toBe(3)
    const wake = sampleAt(animator, [139, 140, 279, 280, 419, 420, 559, 560])
    expect(wake.map((s) => s.frame)).toEqual([3, 2, 2, 1, 1, 0, 0, null])
    expect(animator.currentPhase).toBe('idle')
  })

  it('wake 中途再次触发：幂等不叠加；重新 activate 从第 0 帧重新进入，reset 立即回 idle', () => {
    const animator = new XiaoXiSleepAnimator()
    expect(animator.activate()).toBe(true)
    expect(animator.activate()).toBe(false)
    animator.advance(260) // 第 1 帧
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

    // wake 途中 reset：立即回 idle，不再继续回落
    animator.advance(260)
    animator.deactivate()
    expect(animator.currentPhase).toBe('wake')
    animator.reset()
    expect(animator.currentPhase).toBe('idle')
    expect(animator.frameIndex).toBeNull()
    expect(animator.advance(500)).toBeNull()
  })

  it('非法/负数 dt 不推进、大步长跨段结转不越界、超长唤醒直接回 idle', () => {
    const animator = new XiaoXiSleepAnimator()
    animator.activate()
    animator.advance(-1000)
    expect(animator.frameIndex).toBe(0)
    animator.advance(Number.NaN)
    expect(animator.frameIndex).toBe(0)

    // 一次性推进跨越入睡段 3000ms + 一个循环周期 2800ms + 400ms → 循环第 12 帧
    animator.advance(3000 + 2800 + 400)
    expect(animator.currentPhase).toBe('loop')
    expect(animator.frameIndex).toBe(12)
    // 唤醒段一次性超过 12×140ms → 直接 idle
    animator.deactivate()
    animator.advance(5000)
    expect(animator.currentPhase).toBe('idle')
    expect(animator.frameIndex).toBeNull()
  })

  it('长时循环帧号始终在 12..15 内，单帧停留时长符合 700ms 节奏', () => {
    const animator = new XiaoXiSleepAnimator()
    animator.activate()
    animator.advance(3000)
    expect(animator.currentPhase).toBe('loop')
    const seen: number[] = []
    let lastFrame = animator.frameIndex!
    let lastChange = 0
    const dwell: number[] = []
    for (let t = 16; t <= 3000 + 8400; t += 16) {
      animator.advance(16)
      const frame = animator.frameIndex!
      expect(frame).toBeGreaterThanOrEqual(12)
      expect(frame).toBeLessThanOrEqual(15)
      if (frame !== lastFrame) {
        dwell.push(t - lastChange)
        lastChange = t
        lastFrame = frame
      }
      if (seen[seen.length - 1] !== frame) seen.push(frame)
    }
    expect(seen.length).toBeGreaterThan(9)
    // 12→13→14→15 严格顺序循环
    for (let i = 1; i < seen.length; i++) {
      const expected = seen[i - 1] === 15 ? 12 : seen[i - 1] + 1
      expect(seen[i]).toBe(expected)
    }
    // 16ms 采样量化误差内每帧 700ms
    expect(dwell.length).toBeGreaterThan(7)
    expect(dwell.every((d) => d >= 684 && d <= 716)).toBe(true)
  })

  it('旧 8 帧时序档案（rest / training 独立图集共用）行为保持不变：enter 0..4 @520ms → loop 5..7 @800ms → wake 4..0 @250ms', () => {
    const animator = new XiaoXiSleepAnimator(XIAO_XI_REST_SLEEP_TIMING)
    animator.activate()
    const enter = sampleAt(animator, [0, 519, 520, 1039, 1040, 1560, 2080, 2599])
    expect(enter.map((s) => s.frame)).toEqual([0, 0, 1, 1, 2, 3, 4, 4])
    expect(enter.every((s) => s.phase === 'enter')).toBe(true)
    // 上一组采样已推进到 2599ms，此处传入相对 2599ms 的时间点（3000ms 起进入循环）。
    const loop = sampleAt(animator, [1, 801, 1601, 2401])
    expect(loop.map((s) => s.frame)).toEqual([5, 6, 7, 5])
    expect(loop.every((s) => s.phase === 'loop')).toBe(true)
    animator.deactivate()
    expect(animator.frameIndex).toBe(4)
    const wake = sampleAt(animator, [249, 250, 500, 750, 1000, 1249, 1250])
    expect(wake.map((s) => s.frame)).toEqual([4, 3, 2, 1, 0, 0, null])
    expect(animator.currentPhase).toBe('idle')
  })
})

describe('小析学习服（study → review）专属睡眠模式（20 帧 5×4）', () => {
  it('学习服配置：1120×896 5×4 雪碧图、20 帧、独立时序 240/720/100ms 与资源版本号', () => {
    expect(XIAO_XI_REVIEW_SLEEP_SHEET).toMatchObject({
      width: 1120,
      height: 896,
      columns: 5,
      rows: 4,
      cellWidth: 224,
      cellHeight: 224,
      frameCount: 20,
      baselineY: 220,
      anchor: { x: 0.5, y: 1.0 },
      syntheticMotion: false,
    })
    expect(XIAO_XI_STUDY_SLEEP_SHEET).toBe(XIAO_XI_REVIEW_SLEEP_SHEET)
    expect(XIAO_XI_REVIEW_SLEEP_ASSET_VERSION).toContain('sleep-review-v1')
    expect(xiaoXiSleepSheetUrl(XIAO_XI_REVIEW_SLEEP_SHEET)).toContain(
      `assets/sleep/review/xiaoxi_sleep_review_sheet.png?v=${XIAO_XI_REVIEW_SLEEP_ASSET_VERSION}`,
    )
    expect([...XIAO_XI_REVIEW_SLEEP_ENTER_FRAMES]).toEqual(Array.from({ length: 17 }, (_, i) => i))
    expect([...XIAO_XI_REVIEW_SLEEP_LOOP_FRAMES]).toEqual([17, 18, 19])
    expect(XIAO_XI_REVIEW_SLEEP_ENTER_FRAME_MS).toBeGreaterThanOrEqual(220)
    expect(XIAO_XI_REVIEW_SLEEP_ENTER_FRAME_MS).toBeLessThanOrEqual(260)
    expect(XIAO_XI_REVIEW_SLEEP_LOOP_FRAME_MS).toBeGreaterThanOrEqual(650)
    expect(XIAO_XI_REVIEW_SLEEP_LOOP_FRAME_MS).toBeLessThanOrEqual(800)
    expect(XIAO_XI_REVIEW_SLEEP_WAKE_FRAME_MS).toBeGreaterThanOrEqual(90)
    expect(XIAO_XI_REVIEW_SLEEP_WAKE_FRAME_MS).toBeLessThanOrEqual(120)
    expect(XIAO_XI_REVIEW_SLEEP_TIMING.wakeFromCurrentFrame).toBe(true)
    expect(XIAO_XI_REVIEW_SLEEP_STANDING_CONTENT_HEIGHT).toBe(210)
    expect(XIAO_XI_REVIEW_SLEEP_DRAW_HEIGHT_RATIO).toBeCloseTo((176 / 200) * (224 / 210), 6)
    expect(XIAO_XI_REVIEW_SLEEP_DRAW_HEIGHT_RATIO).toBeCloseTo(0.938667, 6)
  })

  it('学习服 20 帧雪碧图、review_0..19.png 与 manifest 齐全，尺寸/基线/居中/第 0 帧高度与常量一致', () => {
    const manifest = JSON.parse(readFileSync(resolve(REVIEW_SLEEP_ROOT, 'manifest.json'), 'utf-8'))
    expect(manifest.name).toBe('xiaoxi_sleep_20frames_review')
    expect(manifest.outfit).toBe('review')
    expect(manifest.canonicalOutfitMap).toEqual({ study: 'review', review: 'review' })
    expect(manifest.sheet).toBe('xiaoxi_sleep_review_sheet.png')
    expect(manifest.sheetSize).toEqual({ w: 1120, h: 896 })
    expect(manifest.cellSize).toEqual({ w: 224, h: 224 })
    expect(manifest.columns).toBe(5)
    expect(manifest.rows).toBe(4)
    expect(manifest.frameCount).toBe(20)
    expect(manifest.baselineY).toBe(220)
    expect(manifest.anchor).toEqual({ x: 0.5, y: 1.0 })
    expect(manifest.wakeFromCurrentFrame).toBe(true)
    expect(manifest.standingFrameContentHeight).toBe(XIAO_XI_REVIEW_SLEEP_STANDING_CONTENT_HEIGHT)
    expect(manifest.drawHeightRatio).toBeCloseTo((176 / 200) * (224 / 210), 5)
    expect(manifest.timingMs.enterFrames).toEqual([...XIAO_XI_REVIEW_SLEEP_ENTER_FRAMES])
    expect(manifest.timingMs.enterFrameMs).toBe(XIAO_XI_REVIEW_SLEEP_ENTER_FRAME_MS)
    expect(manifest.timingMs.loopFrames).toEqual([...XIAO_XI_REVIEW_SLEEP_LOOP_FRAMES])
    expect(manifest.timingMs.loopFrameMs).toBe(XIAO_XI_REVIEW_SLEEP_LOOP_FRAME_MS)
    expect(manifest.timingMs.wakeFrameMs).toBe(XIAO_XI_REVIEW_SLEEP_WAKE_FRAME_MS)
    expect(manifest.timingMs.wakeMode).toBe('from-current-frame')
    expect(manifest.frames).toHaveLength(20)
    expect(manifest.frames.map((f: { index: number }) => f.index)).toEqual(Array.from({ length: 20 }, (_, i) => i))
    expect(manifest.frames[19]).toMatchObject({ file: 'review_19.png', col: 4, row: 3, x: 896, y: 672 })
    expect(readPngSize(resolve(REVIEW_SLEEP_ROOT, 'xiaoxi_sleep_review_sheet.png'))).toEqual({ width: 1120, height: 896 })
    for (let i = 0; i < 20; i++) {
      expect(existsSync(resolve(REVIEW_SLEEP_ROOT, `review_${i}.png`))).toBe(true)
      expect(readPngSize(resolve(REVIEW_SLEEP_ROOT, `review_${i}.png`))).toEqual({ width: 224, height: 224 })
    }
    for (const frame of manifest.validation.frames) {
      expect(frame.baselineY).toBe(220)
      expect(frame.contentBBox.y1).toBe(220)
      expect(Math.abs((frame.contentBBox.x0 + frame.contentBBox.x1) / 2 - 112)).toBeLessThanOrEqual(1)
      expect(frame.internalWhitePixels).toBeGreaterThanOrEqual(80)
    }
    expect(manifest.validation.standingFrameContentHeight).toBe(210)
    expect(manifest.validation.adjacentDiffPixels.every((n: number) => n >= 90)).toBe(true)
  })

  it('按服装解析：study → review 自动选中学习服图集；sport/rest/未知回退不变，training 用独立 8 帧图', () => {
    expect(XIAO_XI_OUTFIT_SLEEP_SHEETS.review).toBe(XIAO_XI_REVIEW_SLEEP_SHEET)
    expect(XIAO_XI_OUTFIT_SLEEP_SHEETS.sport).toBe(XIAO_XI_SLEEP_SHEET)
    expect(XIAO_XI_OUTFIT_SLEEP_SHEETS.rest).toBe(XIAO_XI_REST_SLEEP_SHEET)
    expect(resolveXiaoXiOutfitSleepProfile('study')).toMatchObject({
      packId: 'review',
      route: 'review',
      sheet: XIAO_XI_REVIEW_SLEEP_SHEET,
      timing: XIAO_XI_REVIEW_SLEEP_TIMING,
      drawHeightRatio: XIAO_XI_REVIEW_SLEEP_DRAW_HEIGHT_RATIO,
    })
    expect(resolveXiaoXiOutfitSleepProfile('review')?.sheet).toBe(XIAO_XI_REVIEW_SLEEP_SHEET)
    expect(resolveXiaoXiOutfitSleepProfile('sport')?.sheet).toBe(XIAO_XI_SLEEP_SHEET)
    expect(resolveXiaoXiOutfitSleepProfile('rest')?.sheet).toBe(XIAO_XI_REST_SLEEP_SHEET)
    expect(resolveXiaoXiOutfitSleepProfile('training')?.sheet).toBe(XIAO_XI_OUTFIT_SLEEP_SHEETS.training)
    expect(resolveXiaoXiOutfitSleepProfile('casual')?.sheet).toBe(XIAO_XI_OUTFIT_SLEEP_SHEETS.training)
    expect(resolveXiaoXiOutfitSleepProfile('unknown')?.sheet).toBe(XIAO_XI_SLEEP_SHEET)
    expect(resolveXiaoXiOutfitSleepProfile(null)?.sheet).toBe(XIAO_XI_SLEEP_SHEET)
    expect(resolveXiaoXiSleepSheetRoute('study')).toBe('review')
    expect(resolveXiaoXiSleepSheetRoute('sport')).toBe('sport')
    expect(resolveXiaoXiSleepSheetRoute('rest')).toBe('rest')
    expect(resolveXiaoXiSleepSheetRoute('training')).toBe('training')
  })

  it('20 帧单元格坐标按 5×4 从左到右、从上到下编号并钳制 0..19', () => {
    expect(resolveXiaoXiSleepFrameCell(0, XIAO_XI_REVIEW_SLEEP_SHEET)).toEqual({ index: 0, col: 0, row: 0, sx: 0, sy: 0 })
    expect(resolveXiaoXiSleepFrameCell(4, XIAO_XI_REVIEW_SLEEP_SHEET)).toEqual({ index: 4, col: 4, row: 0, sx: 896, sy: 0 })
    expect(resolveXiaoXiSleepFrameCell(5, XIAO_XI_REVIEW_SLEEP_SHEET)).toEqual({ index: 5, col: 0, row: 1, sx: 0, sy: 224 })
    expect(resolveXiaoXiSleepFrameCell(9, XIAO_XI_REVIEW_SLEEP_SHEET)).toEqual({ index: 9, col: 4, row: 1, sx: 896, sy: 224 })
    expect(resolveXiaoXiSleepFrameCell(10, XIAO_XI_REVIEW_SLEEP_SHEET)).toEqual({ index: 10, col: 0, row: 2, sx: 0, sy: 448 })
    expect(resolveXiaoXiSleepFrameCell(14, XIAO_XI_REVIEW_SLEEP_SHEET)).toEqual({ index: 14, col: 4, row: 2, sx: 896, sy: 448 })
    expect(resolveXiaoXiSleepFrameCell(15, XIAO_XI_REVIEW_SLEEP_SHEET)).toEqual({ index: 15, col: 0, row: 3, sx: 0, sy: 672 })
    expect(resolveXiaoXiSleepFrameCell(19, XIAO_XI_REVIEW_SLEEP_SHEET)).toEqual({ index: 19, col: 4, row: 3, sx: 896, sy: 672 })
    expect(resolveXiaoXiSleepFrameCell(19.9, XIAO_XI_REVIEW_SLEEP_SHEET).index).toBe(19)
    expect(resolveXiaoXiSleepFrameCell(-3, XIAO_XI_REVIEW_SLEEP_SHEET).index).toBe(0)
    expect(resolveXiaoXiSleepFrameCell(20, XIAO_XI_REVIEW_SLEEP_SHEET).index).toBe(19)
    expect(resolveXiaoXiSleepFrameCell(999, XIAO_XI_REVIEW_SLEEP_SHEET)).toEqual({ index: 19, col: 4, row: 3, sx: 896, sy: 672 })
    expect(resolveXiaoXiSleepFrameCell(Number.NaN, XIAO_XI_REVIEW_SLEEP_SHEET).index).toBe(0)
  })

  it('学习服绘制矩形等比、脚底基线对齐，第 0 帧内容高度与穿搭待机 176/200 一致', () => {
    for (const visual of [120, 160, 200, 250]) {
      const rect = resolveXiaoXiSleepDrawRect(400, 600, visual, {
        sheet: XIAO_XI_REVIEW_SLEEP_SHEET,
        heightRatio: XIAO_XI_REVIEW_SLEEP_DRAW_HEIGHT_RATIO,
      })
      expect(rect.width).toBe(rect.height)
      expect(Number.isInteger(rect.x) && Number.isInteger(rect.y) && Number.isInteger(rect.width)).toBe(true)
      const visibleHeight = (rect.height * 210) / 224
      expect(Math.abs(visibleHeight - visual * (176 / 200))).toBeLessThanOrEqual(1)
      expect(Math.abs(rect.y + (rect.height * 220) / 224 - 600)).toBeLessThanOrEqual(1)
    }
  })

  it('enter 0..16 @240ms 一次性播完后自动进入 17→18→19 @720ms 循环', () => {
    const animator = new XiaoXiSleepAnimator(XIAO_XI_REVIEW_SLEEP_TIMING)
    expect(animator.activate()).toBe(true)
    expect(animator.frameIndex).toBe(0)
    const enter = sampleAt(animator, [0, 239, 240, 240 * 16, 4079])
    expect(enter.map((s) => s.frame)).toEqual([0, 0, 1, 16, 16])
    expect(enter.every((s) => s.phase === 'enter')).toBe(true)
    // 4079ms 后推进 1ms → 4080ms 自动切换到 loop 第 17 帧
    animator.advance(1)
    expect(animator.currentPhase).toBe('loop')
    expect(animator.frameIndex).toBe(17)
    const loop = sampleAt(animator, [720, 1439, 1440, 2160, 2161])
    expect(loop.map((s) => s.frame)).toEqual([18, 18, 19, 17, 17])
    expect(loop.every((s) => s.phase === 'loop')).toBe(true)
  })

  it('wake 中途打断从当前 enter 帧逐帧回落至 0 并回到 idle（100ms/帧）', () => {
    const animator = new XiaoXiSleepAnimator(XIAO_XI_REVIEW_SLEEP_TIMING)
    animator.activate()
    animator.advance(XIAO_XI_REVIEW_SLEEP_ENTER_FRAME_MS * 3 + 10)
    expect(animator.currentPhase).toBe('enter')
    expect(animator.frameIndex).toBe(3)
    expect(animator.deactivate()).toBe(true)
    expect(animator.currentPhase).toBe('wake')
    expect(animator.frameIndex).toBe(3)
    const wake = sampleAt(animator, [99, 100, 199, 200, 299, 300, 399, 400])
    expect(wake.map((s) => s.frame)).toEqual([3, 2, 2, 1, 1, 0, 0, null])
    expect(wake.slice(0, 7).every((s) => s.phase === 'wake')).toBe(true)
    expect(animator.currentPhase).toBe('idle')
    expect(animator.deactivate()).toBe(false)
  })

  it('熟睡 loop 中退出：从当前 loop 帧（18）而不是跳回 16 开始回落，避免卡顿', () => {
    const animator = new XiaoXiSleepAnimator(XIAO_XI_REVIEW_SLEEP_TIMING)
    animator.activate()
    animator.advance(4080 + 800)
    expect(animator.currentPhase).toBe('loop')
    expect(animator.frameIndex).toBe(18)
    expect(animator.deactivate()).toBe(true)
    expect(animator.frameIndex).toBe(18)
    animator.advance(1799)
    expect(animator.frameIndex).toBe(1)
    expect(animator.currentPhase).toBe('wake')
    animator.advance(1)
    expect(animator.frameIndex).toBe(0)
    animator.advance(100)
    expect(animator.currentPhase).toBe('idle')
    expect(animator.frameIndex).toBeNull()
  })

  it('学习服状态机非法 dt 不推进、大步长跨段不越界、reset 立即归 idle', () => {
    const animator = new XiaoXiSleepAnimator(XIAO_XI_REVIEW_SLEEP_TIMING)
    animator.activate()
    animator.advance(-500)
    animator.advance(Number.NaN)
    expect(animator.frameIndex).toBe(0)
    animator.advance(4080 + 2160 + 720 + 10)
    expect(animator.currentPhase).toBe('loop')
    expect(animator.frameIndex).toBe(18)
    animator.reset()
    expect(animator.currentPhase).toBe('idle')
    expect(animator.frameIndex).toBeNull()
    expect(animator.advance(500)).toBeNull()
  })
})

describe('XiaoXiRigCanvas 睡眠渲染保护约束（源码约束回归）', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/components/XiaoXiRigCanvas.vue'), 'utf-8')

  it('每帧整幅 clearRect 并复位 alpha/composite，学习服睡眠用钳制 dtMs 推进且换装重置状态机', () => {
    expect(source).toContain('ctx.clearRect(0, 0, el.width, el.height)')
    expect(source).toContain('ctx.globalAlpha = 1')
    expect(source).toContain("ctx.globalCompositeOperation = 'source-over'")
    expect(source).toContain('activeSleepAnimator.advance(dtMs)')
    expect(source).not.toContain('activeSleepAnimator.advance(actionDtMs)')
    expect(source).toContain('reviewSleepAnimator.reset()')
    expect(source).toContain('ensureSleepSheetLoaded(sleepRoute)')
  })

  it('拖拽/拎起/坠落/行走/转身仍优先重置睡眠并让位，锚点仍为 0.5/1.0', () => {
    expect(source).toContain('if (isDragging || lifted || liftFalling || walking || turning)')
    expect(source).toContain("drawOutfitAction(ctx, outfit, 'sleep'")
    expect(source).toContain('liftFalling')
    expect(source).toContain('sportRelaxRequested')
    expect(source).toContain('reducedMotion')
    expect(XIAO_XI_REVIEW_SLEEP_SHEET.anchor).toEqual({ x: 0.5, y: 1.0 })
  })
})
