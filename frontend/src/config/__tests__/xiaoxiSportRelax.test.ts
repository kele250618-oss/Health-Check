import { existsSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  XIAO_XI_SPORT_RELAX_ASSET_VERSION,
  XIAO_XI_SPORT_RELAX_DRAW_HEIGHT_RATIO,
  XIAO_XI_SPORT_RELAX_FRAME_COUNT,
  XIAO_XI_SPORT_RELAX_FRAME_DURATIONS_MS,
  XIAO_XI_SPORT_RELAX_SHEET,
  XIAO_XI_SPORT_RELAX_TOTAL_MS,
  XiaoXiSportRelaxAnimator,
  resolveBottlePlacementStep,
  resolveXiaoXiSportRelaxDrawRect,
  resolveXiaoXiSportRelaxFrameCell,
  resolveXiaoXiSportRelaxFrameDuration,
  resolveXiaoXiSportRelaxMotion,
  resolveXiaoXiSportRelaxRequested,
  xiaoXiSportRelaxSheetUrl,
} from '@/config/xiaoxiSportRelax'

const RELAX_ROOT = resolve(process.cwd(), 'public/assets/relax')

function readPngSize(path: string): { width: number; height: number } {
  const buf = readFileSync(path)
  expect(buf.slice(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

describe('小析运动休闲干净关键帧动画配置（xiaoxiSportRelax）', () => {
  it('8 帧干净关键帧布局：4×2、1344×756、单格 336×378、逐帧时长合计 5600ms', () => {
    expect(XIAO_XI_SPORT_RELAX_SHEET.columns).toBe(4)
    expect(XIAO_XI_SPORT_RELAX_SHEET.rows).toBe(2)
    expect(XIAO_XI_SPORT_RELAX_SHEET.width).toBe(1344)
    expect(XIAO_XI_SPORT_RELAX_SHEET.height).toBe(756)
    expect(XIAO_XI_SPORT_RELAX_SHEET.cellWidth).toBe(336)
    expect(XIAO_XI_SPORT_RELAX_SHEET.cellHeight).toBe(378)
    expect(XIAO_XI_SPORT_RELAX_SHEET.frameCount).toBe(8)
    expect(XIAO_XI_SPORT_RELAX_SHEET.baselineY).toBe(370)
    expect(XIAO_XI_SPORT_RELAX_SHEET.anchor).toEqual({ x: 0.5, y: 1.0 })
    expect(XIAO_XI_SPORT_RELAX_FRAME_COUNT).toBe(8)
    expect(XIAO_XI_SPORT_RELAX_FRAME_DURATIONS_MS).toEqual([550, 1050, 750, 700, 600, 650, 700, 600])
    expect(XIAO_XI_SPORT_RELAX_FRAME_DURATIONS_MS.reduce((a, b) => a + b, 0)).toBe(5600)
    expect(XIAO_XI_SPORT_RELAX_TOTAL_MS).toBe(5600)
    // 不再加载旧 40 帧 RIFE 补间 WebP，统一使用干净 8 帧 PNG 雪碧图并带版本号防缓存。
    expect(XIAO_XI_SPORT_RELAX_SHEET.url).toContain('xiaoxi_relax_sheet.png')
    expect(XIAO_XI_SPORT_RELAX_SHEET.url).not.toContain('relax_anim_sheet')
    expect(xiaoXiSportRelaxSheetUrl()).toContain(`xiaoxi_relax_sheet.png?v=${XIAO_XI_SPORT_RELAX_ASSET_VERSION}`)
    expect(XIAO_XI_SPORT_RELAX_DRAW_HEIGHT_RATIO).toBeCloseTo(0.978, 3)
  })

  it('运行时报文/清单与前端常量一致；素材为无 RIFE 补间、无白边的干净关键帧', () => {
    const manifest = JSON.parse(readFileSync(resolve(RELAX_ROOT, 'manifest.json'), 'utf-8'))
    expect(manifest.name).toBe('xiaoxi_sport_relax_keyframes_8f')
    expect(manifest.version).toBe('3.0.0')
    expect(manifest.sheet).toBe('xiaoxi_relax_sheet.png')
    expect(manifest.sheetSize).toEqual({ w: 1344, h: 756 })
    expect(manifest.cellSize).toEqual({ w: 336, h: 378 })
    expect(manifest.columns).toBe(4)
    expect(manifest.rows).toBe(2)
    expect(manifest.frameCount).toBe(8)
    expect(manifest.baselineY).toBe(XIAO_XI_SPORT_RELAX_SHEET.baselineY)
    expect(manifest.anchor).toEqual({ x: 0.5, y: 1.0 })
    expect(manifest.timingMs.playMode).toBe('once')
    expect(manifest.timingMs.loopTotalMs).toBe(XIAO_XI_SPORT_RELAX_TOTAL_MS)
    expect(manifest.timingMs.frameDurationsMs).toEqual([...XIAO_XI_SPORT_RELAX_FRAME_DURATIONS_MS])
    expect(manifest.timingMs.transitionMode).toBe('clean-keyframes-with-canvas-motion')
    expect(manifest.synthesis.rifeInbetweenUsed).toBe(false)
    expect(manifest.synthesis.sourceKeyframes).toEqual([0, 1, 2, 3, 4, 5, 6, 7])

    // 8 帧逐帧校验：帧序/坐标/时长/白边统计/基线
    expect(manifest.frames.map((f: { index: number }) => f.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    for (const frame of manifest.frames) {
      expect(frame.col).toBe(frame.index % 4)
      expect(frame.row).toBe(Math.floor(frame.index / 4))
      expect(frame.x).toBe(frame.col * 336)
      expect(frame.y).toBe(frame.row * 378)
      expect(frame.durationMs).toBe(XIAO_XI_SPORT_RELAX_FRAME_DURATIONS_MS[frame.index])
      expect(frame.file).toBe(`relax_${frame.index}.png`)
      expect(frame.opaquePixels).toBeGreaterThan(30000)
      // 干净关键帧不再存在 RIFE 补间黑块/白边残影；半透明白像素为 0。
      expect(frame.semiWhitePixels).toBe(0)
      expect(Math.abs(frame.contentBBox.y1 - 371)).toBeLessThanOrEqual(1)
    }
    expect(manifest.validation.frameCount).toBe(8)
    expect(manifest.validation.maxSemiWhitePixels).toBe(0)
    expect(manifest.validation.framesOverWhiteThreshold).toEqual([])
    expect(manifest.validation.allFramesOpaqueEnough).toBe(true)
    expect(manifest.validation.allFramesBaselineConsistent).toBe(true)

    // 运行时干净雪碧图与 8 张单帧关键帧齐全、尺寸正确
    const sheet = resolve(RELAX_ROOT, 'xiaoxi_relax_sheet.png')
    expect(existsSync(sheet)).toBe(true)
    expect(statSync(sheet).size).toBeGreaterThan(500_000)
    expect(readPngSize(sheet)).toEqual({ width: 1344, height: 756 })
    for (let i = 0; i < 8; i++) {
      expect(existsSync(resolve(RELAX_ROOT, `relax_${i}.png`))).toBe(true)
      expect(readPngSize(resolve(RELAX_ROOT, `relax_${i}.png`))).toEqual({ width: 336, height: 378 })
    }
  })

  it('只有手动「运动休闲」模式或 sport_relax 预设触发；睡眠/休息优先，其他状态不误触', () => {
    expect(resolveXiaoXiSportRelaxRequested({ activityMode: 'leisure', sleeping: false })).toBe(true)
    expect(resolveXiaoXiSportRelaxRequested({ activityMode: 'leisure' })).toBe(true)
    expect(resolveXiaoXiSportRelaxRequested({ activityMode: 'leisure', sleeping: true })).toBe(false)
    expect(resolveXiaoXiSportRelaxRequested({ framePreset: 'sport_relax' })).toBe(true)
    expect(resolveXiaoXiSportRelaxRequested({ framePreset: 'sport_relax', sleeping: true })).toBe(false)
    expect(resolveXiaoXiSportRelaxRequested({ framePreset: 'rest' })).toBe(false)
    expect(resolveXiaoXiSportRelaxRequested({ activityMode: 'rest' })).toBe(false)
    expect(resolveXiaoXiSportRelaxRequested({ activityMode: null })).toBe(false)
    expect(resolveXiaoXiSportRelaxRequested({ activityMode: 'walk' })).toBe(false)
    expect(resolveXiaoXiSportRelaxRequested({})).toBe(false)
  })

  it('动画帧号 → 雪碧图单元格（4×2）与逐帧时长映射、越界钳制', () => {
    expect(resolveXiaoXiSportRelaxFrameCell(0)).toEqual({ index: 0, col: 0, row: 0, sx: 0, sy: 0 })
    expect(resolveXiaoXiSportRelaxFrameCell(3)).toEqual({ index: 3, col: 3, row: 0, sx: 1008, sy: 0 })
    expect(resolveXiaoXiSportRelaxFrameCell(4)).toEqual({ index: 4, col: 0, row: 1, sx: 0, sy: 378 })
    expect(resolveXiaoXiSportRelaxFrameCell(7)).toEqual({ index: 7, col: 3, row: 1, sx: 1008, sy: 378 })
    expect(resolveXiaoXiSportRelaxFrameCell(-5).index).toBe(0)
    expect(resolveXiaoXiSportRelaxFrameCell(99).index).toBe(7)
    expect(resolveXiaoXiSportRelaxFrameCell(Number.NaN).index).toBe(0)
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(resolveXiaoXiSportRelaxFrameDuration))
      .toEqual([550, 1050, 750, 700, 600, 650, 700, 600])
    expect(resolveXiaoXiSportRelaxFrameDuration(-1)).toBe(550)
    expect(resolveXiaoXiSportRelaxFrameDuration(99)).toBe(600)
  })

  it('绘制矩形为整数像素、帧间尺寸恒定且底边基线对齐脚底', () => {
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
      expect(Math.abs(a.y + (a.height * XIAO_XI_SPORT_RELAX_SHEET.baselineY) / XIAO_XI_SPORT_RELAX_SHEET.cellHeight - 500.6)).toBeLessThanOrEqual(1)
    }
  })

  it('帧内 60fps 连续微动：缓入收敛、幅度受限、左右拉伸方向相反，不产生过冲变形', () => {
    const visual = 128
    const m0Start = resolveXiaoXiSportRelaxMotion(0, 0, 550, visual)
    const m0End = resolveXiaoXiSportRelaxMotion(0, 550, 550, visual)
    expect(m0Start.scaleX).toBeCloseTo(0.975, 5)
    expect(m0Start.scaleY).toBeCloseTo(0.975, 5)
    // 帧起点有轻微弹入，180ms 后 scaleX/scaleY 回到 1 附近（允许呼吸项）
    const settled = resolveXiaoXiSportRelaxMotion(0, 180, 550, visual)
    expect(Math.abs(settled.scaleX - 1)).toBeLessThan(0.01)
    expect(m0End.offsetY).toBeCloseTo(0, 5)
    // 举臂帧有向上弹跳和拉伸，收势帧有轻微上浮
    const cheerMid = resolveXiaoXiSportRelaxMotion(4, 300, 600, visual)
    expect(cheerMid.offsetY).toBeLessThan(-1)
    expect(cheerMid.scaleY).toBeGreaterThan(1)
    // 右倾与左倾帧的侧倾方向相反（旋转角符号相反）
    const leanRight = resolveXiaoXiSportRelaxMotion(5, 325, 650, visual)
    const leanLeft = resolveXiaoXiSportRelaxMotion(6, 350, 700, visual)
    expect(Math.sign(leanRight.rotation)).toBe(-Math.sign(leanLeft.rotation))
    for (let i = 0; i < XIAO_XI_SPORT_RELAX_FRAME_COUNT; i++) {
      for (const ratio of [0, 0.25, 0.5, 0.75, 1]) {
        const dur = XIAO_XI_SPORT_RELAX_FRAME_DURATIONS_MS[i]
        const m = resolveXiaoXiSportRelaxMotion(i, dur * ratio, dur, visual)
        expect(Number.isFinite(m.offsetX)).toBe(true)
        expect(Number.isFinite(m.offsetY)).toBe(true)
        expect(Number.isFinite(m.rotation)).toBe(true)
        expect(Math.abs(m.offsetX)).toBeLessThan(visual * 0.04)
        expect(Math.abs(m.offsetY)).toBeLessThan(visual * 0.04)
        expect(Math.abs(m.rotation)).toBeLessThan(0.04)
        expect(m.scaleX).toBeGreaterThan(0.96)
        expect(m.scaleX).toBeLessThan(1.03)
        expect(m.scaleY).toBeGreaterThan(0.96)
        expect(m.scaleY).toBeLessThan(1.04)
      }
    }
    // 非法入参安全兜底
    const safe = resolveXiaoXiSportRelaxMotion(Number.NaN, Number.NaN, 0, Number.NaN)
    expect(Number.isFinite(safe.scaleX)).toBe(true)
    expect(Number.isFinite(safe.offsetY)).toBe(true)
  })
})

describe('XiaoXiSportRelaxAnimator 8 帧一次性状态机', () => {
  it('按逐帧时长依次播放 0..7，播完标记 finished 且不再被 activate 重启', () => {
    const animator = new XiaoXiSportRelaxAnimator()
    expect(animator.frameIndex).toBeNull()
    expect(animator.isActive).toBe(false)
    expect(animator.isFinished).toBe(false)
    expect(animator.activate()).toBe(true)
    expect(animator.frameIndex).toBe(0)
    expect(animator.frameDurationMs).toBe(550)
    expect(animator.cycleElapsedMs).toBe(0)
    expect(animator.activate()).toBe(false)
    expect(animator.frameIndex).toBe(0)

    let expectedElapsed = 0
    for (let i = 0; i < XIAO_XI_SPORT_RELAX_FRAME_COUNT; i++) {
      const dur = XIAO_XI_SPORT_RELAX_FRAME_DURATIONS_MS[i]
      expect(animator.frameIndex).toBe(i)
      expect(animator.frameDurationMs).toBe(dur)
      expect(animator.cycleElapsedMs).toBe(expectedElapsed)
      if (dur > 2) {
        animator.advance(dur - 1)
        expect(animator.frameIndex).toBe(i)
        animator.advance(1)
        expectedElapsed += dur
      } else {
        animator.advance(dur)
        expectedElapsed += dur
      }
    }
    expect(expectedElapsed).toBe(XIAO_XI_SPORT_RELAX_TOTAL_MS)
    expect(animator.isFinished).toBe(true)
    expect(animator.activate()).toBe(false)
    expect(animator.frameIndex).toBeNull()
    animator.reset()
    expect(animator.isActive).toBe(false)
    expect(animator.isFinished).toBe(false)
    expect(animator.activate()).toBe(true)
    expect(animator.frameIndex).toBe(0)
  })

  it('reset 立即隐藏，重新激活从第 0 帧开始；非法/负数 dt 不推进，大步长不会回绕', () => {
    const animator = new XiaoXiSportRelaxAnimator()
    animator.activate()
    animator.advance(560)
    expect(animator.frameIndex).toBe(1) // 550ms 后进入第 1 帧（举瓶喝水 1050ms）
    expect(animator.cycleElapsedMs).toBe(560)
    expect(animator.frameElapsedMs).toBe(10)
    animator.reset()
    expect(animator.frameIndex).toBeNull()
    expect(animator.isActive).toBe(false)
    expect(animator.cycleElapsedMs).toBe(0)
    expect(animator.advance(500)).toBeNull()

    animator.activate()
    expect(animator.frameIndex).toBe(0)
    animator.advance(-1000)
    expect(animator.frameIndex).toBe(0)
    animator.advance(Number.NaN)
    expect(animator.frameIndex).toBe(0)

    animator.advance(XIAO_XI_SPORT_RELAX_TOTAL_MS + 700)
    expect(animator.isFinished).toBe(true)
    expect(animator.frameIndex).toBeNull()
    expect(animator.frameElapsedMs).toBe(0)
    animator.advance(10_000)
    expect(animator.frameIndex).toBeNull()
  })

  it('一轮内帧序严格为 0..7、只出现一次，之后不再出现后续帧', () => {
    const animator = new XiaoXiSportRelaxAnimator()
    animator.activate()
    const seen: number[] = []
    for (let t = 0; t <= XIAO_XI_SPORT_RELAX_TOTAL_MS + 320; t += 8) {
      animator.advance(8)
      const frame = animator.frameIndex
      if (frame !== null && seen[seen.length - 1] !== frame) seen.push(frame)
    }
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(animator.isFinished).toBe(true)
    expect(animator.frameIndex).toBeNull()
  })
})

it('四套喝水动作使用独立的透明图集，高清图与原版共用 4×2 布局', () => {
  const ids = ['sport', 'training', 'review', 'rest'] as const
  expect(new Set(ids.map(id => xiaoXiSportRelaxSheetUrl(id))).size).toBe(4)
  for (const id of ids) {
    const file = id === 'rest' ? 'xiaoxi_relax_sheet.png' : id + '.png'
    expect(xiaoXiSportRelaxSheetUrl(id).split('?')[0]).toMatch('/assets/relax/' + file)
    const path = resolve(RELAX_ROOT, file)
    const scale = id === 'rest' ? 1 : 2
    expect(readPngSize(path)).toEqual({ width: 1344 * scale, height: 756 * scale })
    expect(readFileSync(path)[25]).toBe(6)
  }
})

it('放松动作仅在入场时缓动缩放，连续关键帧不重复缩小', () => {
  for (let i = 1; i < 8; i++) {
    const motion = resolveXiaoXiSportRelaxMotion(i, 0, 600, 128)
    expect(motion.scaleX).toBe(1)
    expect(motion.scaleY).toBe(1)
  }
})

it('擦嘴后连续完成四步放瓶再伸展', () => {
  expect([279, 280, 420, 560].map(t => resolveBottlePlacementStep(3, t))).toEqual([null, 0, 1, 2])
  expect([0, 179, 180].map(t => resolveBottlePlacementStep(4, t))).toEqual([3, 3, null])
})
