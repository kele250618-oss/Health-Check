import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  XIAO_XI_SPORT_RELAX_ASSET_VERSION,
  XIAO_XI_SPORT_RELAX_DRAW_HEIGHT_RATIO,
  XIAO_XI_SPORT_RELAX_DRINK_FRAMES,
  XIAO_XI_SPORT_RELAX_FRAME_MS,
  XIAO_XI_SPORT_RELAX_LOOP_FRAMES,
  XIAO_XI_SPORT_RELAX_SHEET,
  XIAO_XI_SPORT_RELAX_STRETCH_FRAMES,
  XiaoXiSportRelaxAnimator,
  resolveXiaoXiSportRelaxDrawRect,
  resolveXiaoXiSportRelaxFrameCell,
  resolveXiaoXiSportRelaxRequested,
  xiaoXiSportRelaxSheetUrl,
} from '@/config/xiaoxiSportRelax'

const RELAX_ROOT = resolve(process.cwd(), 'public/assets/relax')

function readPngSize(path: string): { width: number; height: number } {
  const buf = readFileSync(path)
  expect(buf.slice(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

/** 连续推进 animator 直到给定总时长，返回每个采样点的帧号。 */
function sampleAt(animator: XiaoXiSportRelaxAnimator, times: number[]): { t: number; frame: number | null }[] {
  const out: { t: number; frame: number | null }[] = []
  let now = 0
  for (const t of times) {
    animator.advance(t - now)
    now = t
    out.push({ t, frame: animator.frameIndex })
  }
  return out
}

describe('小析运动休闲配置（xiaoxiSportRelax）', () => {
  it('8 帧循环时序与资源尺寸：4×2、1344×756、单格 336×378、每帧 420ms', () => {
    expect(XIAO_XI_SPORT_RELAX_SHEET.columns).toBe(4)
    expect(XIAO_XI_SPORT_RELAX_SHEET.rows).toBe(2)
    expect(XIAO_XI_SPORT_RELAX_SHEET.width).toBe(1344)
    expect(XIAO_XI_SPORT_RELAX_SHEET.height).toBe(756)
    expect(XIAO_XI_SPORT_RELAX_SHEET.cellWidth).toBe(336)
    expect(XIAO_XI_SPORT_RELAX_SHEET.cellHeight).toBe(378)
    expect(XIAO_XI_SPORT_RELAX_SHEET.frameCount).toBe(8)
    expect([...XIAO_XI_SPORT_RELAX_DRINK_FRAMES]).toEqual([0, 1, 2, 3])
    expect([...XIAO_XI_SPORT_RELAX_STRETCH_FRAMES]).toEqual([4, 5, 6, 7])
    expect([...XIAO_XI_SPORT_RELAX_LOOP_FRAMES]).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(XIAO_XI_SPORT_RELAX_FRAME_MS).toBe(420)
    expect(xiaoXiSportRelaxSheetUrl()).toContain(`xiaoxi_relax_sheet.png?v=${XIAO_XI_SPORT_RELAX_ASSET_VERSION}`)
  })

  it('雪碧图与 8 张单帧资源齐全，清单帧序/时序/基线校验与前端常量一致', () => {
    const manifest = JSON.parse(readFileSync(resolve(RELAX_ROOT, 'manifest.json'), 'utf-8'))
    expect(manifest.name).toBe('xiaoxi_sport_relax_8frames')
    expect(manifest.sheet).toBe('xiaoxi_relax_sheet.png')
    expect(manifest.sheetSize).toEqual({ w: 1344, h: 756 })
    expect(manifest.cellSize).toEqual({ w: 336, h: 378 })
    expect(manifest.columns).toBe(4)
    expect(manifest.rows).toBe(2)
    expect(manifest.frameCount).toBe(8)
    expect(manifest.timingMs.loopFrames).toEqual([...XIAO_XI_SPORT_RELAX_LOOP_FRAMES])
    expect(manifest.timingMs.loopFrameMs).toBe(XIAO_XI_SPORT_RELAX_FRAME_MS)
    expect(manifest.timingMs.loopTotalMs).toBe(8 * XIAO_XI_SPORT_RELAX_FRAME_MS)
    expect(manifest.timingMs.drinkFrames).toEqual([...XIAO_XI_SPORT_RELAX_DRINK_FRAMES])
    expect(manifest.timingMs.stretchFrames).toEqual([...XIAO_XI_SPORT_RELAX_STRETCH_FRAMES])
    expect(manifest.frames.map((f: { index: number }) => f.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(manifest.frames.slice(0, 4).every((f: { phase: string }) => f.phase === 'drink')).toBe(true)
    expect(manifest.frames.slice(4).every((f: { phase: string }) => f.phase === 'stretch')).toBe(true)
    expect(readPngSize(resolve(RELAX_ROOT, 'xiaoxi_relax_sheet.png'))).toEqual({ width: 1344, height: 756 })
    for (let i = 0; i < 8; i++) {
      expect(existsSync(resolve(RELAX_ROOT, `relax_${i}.png`))).toBe(true)
      expect(readPngSize(resolve(RELAX_ROOT, `relax_${i}.png`))).toEqual({ width: 336, height: 378 })
    }
    // 预处理校验：每帧内容底边对齐基线、四角透明、内部白色（衣袜/水瓶高光）保留、无跨格贴边裁切
    for (const frame of manifest.validation.frames) {
      expect(frame.baselineY).toBe(XIAO_XI_SPORT_RELAX_SHEET.baselineY)
      expect(frame.internalWhitePixels).toBeGreaterThanOrEqual(400)
      expect(frame.contentBBox.x0).toBeGreaterThan(0)
      expect(frame.contentBBox.x1).toBeLessThan(335)
      expect(frame.contentBBox.y0).toBeGreaterThan(0)
      expect(frame.contentBBox.y1).toBe(XIAO_XI_SPORT_RELAX_SHEET.baselineY)
    }
    expect(manifest.validation.adjacentDiffPixels.every((n: number) => n > 500)).toBe(true)
    expect(XIAO_XI_SPORT_RELAX_DRAW_HEIGHT_RATIO).toBeCloseTo(0.978, 3)
  })

  it('只有手动「运动休闲」模式触发循环，睡眠/休息优先，其他状态不误触', () => {
    expect(resolveXiaoXiSportRelaxRequested({ activityMode: 'leisure', sleeping: false })).toBe(true)
    expect(resolveXiaoXiSportRelaxRequested({ activityMode: 'leisure' })).toBe(true)
    expect(resolveXiaoXiSportRelaxRequested({ activityMode: 'leisure', sleeping: true })).toBe(false)
    expect(resolveXiaoXiSportRelaxRequested({ activityMode: 'rest' })).toBe(false)
    expect(resolveXiaoXiSportRelaxRequested({ activityMode: null })).toBe(false)
    expect(resolveXiaoXiSportRelaxRequested({ activityMode: 'walk' })).toBe(false)
    expect(resolveXiaoXiSportRelaxRequested({})).toBe(false)
  })

  it('帧号 → 雪碧图单元格按从左到右、从上到下编号并钳制越界', () => {
    expect(resolveXiaoXiSportRelaxFrameCell(0)).toEqual({ index: 0, col: 0, row: 0, sx: 0, sy: 0 })
    expect(resolveXiaoXiSportRelaxFrameCell(3)).toEqual({ index: 3, col: 3, row: 0, sx: 1008, sy: 0 })
    expect(resolveXiaoXiSportRelaxFrameCell(4)).toEqual({ index: 4, col: 0, row: 1, sx: 0, sy: 378 })
    expect(resolveXiaoXiSportRelaxFrameCell(7)).toEqual({ index: 7, col: 3, row: 1, sx: 1008, sy: 378 })
    expect(resolveXiaoXiSportRelaxFrameCell(-5).index).toBe(0)
    expect(resolveXiaoXiSportRelaxFrameCell(99).index).toBe(7)
    expect(resolveXiaoXiSportRelaxFrameCell(Number.NaN).index).toBe(0)
  })

  it('绘制矩形为整数像素、帧间尺寸恒定且底边基线对齐脚底（切帧无缩放抖动）', () => {
    for (const scale of [0.75, 1, 1.25]) {
      const visual = 160 * scale
      const a = resolveXiaoXiSportRelaxDrawRect(300.4, 500.6, visual)
      const b = resolveXiaoXiSportRelaxDrawRect(300.4, 500.6, visual)
      expect(a).toEqual(b)
      expect(Number.isInteger(a.x)).toBe(true)
      expect(Number.isInteger(a.y)).toBe(true)
      expect(Number.isInteger(a.width)).toBe(true)
      expect(Number.isInteger(a.height)).toBe(true)
      expect(a.height).toBeGreaterThan(visual * 0.8)
      expect(a.height).toBeLessThan(visual)
      expect(a.width).toBeLessThan(a.height)
      // 底边基线对齐脚底 footY（整数像素取整误差 ≤1px）
      expect(Math.abs(a.y + (a.height * XIAO_XI_SPORT_RELAX_SHEET.baselineY) / XIAO_XI_SPORT_RELAX_SHEET.cellHeight - 500.6)).toBeLessThanOrEqual(1)
    }
  })
})

describe('XiaoXiSportRelaxAnimator 8 帧循环状态机', () => {
  it('激活后按 0→1→…→7→0 循环，每帧 420ms；重复激活不重启动画', () => {
    const animator = new XiaoXiSportRelaxAnimator()
    expect(animator.frameIndex).toBeNull()
    expect(animator.isActive).toBe(false)
    expect(animator.activate()).toBe(true)
    expect(animator.frameIndex).toBe(0)
    expect(animator.activate()).toBe(false)
    expect(animator.frameIndex).toBe(0)

    const samples = sampleAt(animator, [
      0, 419, 420, 839, 840, 1260, 1680, 2100,
      2520, 2940, 3359, 3360, 3780, 7060,
    ])
    expect(samples.map((s) => s.frame)).toEqual([
      0, 0, 1, 1, 2, 3, 4, 5, 6, 7, 7, 0, 1, 0,
    ])
    expect(animator.frameIndex).toBe(0)
  })

  it('reset 立即隐藏，重新激活从第 0 帧开始；非法/负数 dt 不推进，大步长取模不越界', () => {
    const animator = new XiaoXiSportRelaxAnimator()
    animator.activate()
    animator.advance(1000)
    expect(animator.frameIndex).toBe(2)
    animator.reset()
    expect(animator.frameIndex).toBeNull()
    expect(animator.isActive).toBe(false)
    expect(animator.advance(500)).toBeNull()

    animator.activate()
    expect(animator.frameIndex).toBe(0)
    animator.advance(-1000)
    expect(animator.frameIndex).toBe(0)
    animator.advance(Number.NaN)
    expect(animator.frameIndex).toBe(0)

    // 一次性推进 8 帧整轮 + 420ms → 回到第 1 帧
    animator.advance(8 * XIAO_XI_SPORT_RELAX_FRAME_MS + XIAO_XI_SPORT_RELAX_FRAME_MS)
    expect(animator.frameIndex).toBe(1)
    expect(animator.frameElapsedMs).toBe(0)
  })

  it('长时循环帧号始终在 0..7 内，严格按 0→1→…→7→0 顺序、单帧停留 420ms', () => {
    const animator = new XiaoXiSportRelaxAnimator()
    animator.activate()
    const seen: number[] = []
    let lastFrame = animator.frameIndex!
    let lastChange = 0
    const dwell: number[] = []
    for (let t = 16; t <= 16 + XIAO_XI_SPORT_RELAX_FRAME_MS * 8 * 3; t += 16) {
      animator.advance(16)
      const frame = animator.frameIndex!
      if (frame !== lastFrame) {
        dwell.push(t - lastChange)
        lastChange = t
        lastFrame = frame
      }
      if (seen[seen.length - 1] !== frame) seen.push(frame)
    }
    expect(seen.every((f) => f >= 0 && f <= 7)).toBe(true)
    for (let i = 1; i < seen.length; i++) {
      const expected = seen[i - 1] === 7 ? 0 : seen[i - 1] + 1
      expect(seen[i]).toBe(expected)
    }
    // 16ms 采样量化误差内每帧 420ms
    expect(dwell.length).toBeGreaterThan(16)
    expect(dwell.every((d) => d >= 404 && d <= 436)).toBe(true)
  })
})
