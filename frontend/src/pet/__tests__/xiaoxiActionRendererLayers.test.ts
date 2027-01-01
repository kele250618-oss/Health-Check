import { describe, expect, it, vi } from 'vitest'
import { XIAO_XI_ACTION_LIBRARY, resolveXiaoXiActionFrameCalibration } from '@/config/xiaoxiActionFlow'
import {
  XIAO_XI_ACTION_LAYER_ORDER,
  drawXiaoXiActionFrame,
  resolveXiaoXiActionLayerPlan,
} from '../xiaoxiActionRenderer'
import { XiaoXiActionFlowMachine } from '../xiaoxiActionFlowMachine'

interface RecordedCall {
  name: string
  args: unknown[]
}

function createRecordingContext() {
  const calls: RecordedCall[] = []
  const state: Record<string, unknown> = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowBlur: 0,
    shadowColor: 'rgba(0, 0, 0, 0)',
    filter: 'none',
    fillStyle: '',
    strokeStyle: '',
  }
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(target, prop) {
      const key = String(prop)
      if (key in state) return state[key]
      if (key in target) return target[key]
      return (...args: unknown[]) => {
        calls.push({ name: key, args })
      }
    },
    set(_target, prop, value) {
      state[String(prop)] = value
      return true
    },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, calls, state }
}

describe('行动流渲染：L0–L5 图层、整幅 DPR 清屏与逐帧基准校准', () => {
  it('固定 L0→L5 图层顺序；L0 阴影在角色前，L1–L4 单次校准帧绘制（不叠影），L5 按需且在 reducedMotion 下关闭', () => {
    expect(XIAO_XI_ACTION_LAYER_ORDER).toEqual([
      'L0-ground-shadow',
      'L1-feet-lock',
      'L2-torso-breath',
      'L3-head-damping',
      'L4-arm-foreground',
      'L5-state-fx',
    ])
    const plan = resolveXiaoXiActionLayerPlan({ shadow: true, stateEffect: true })
    expect(plan.map((layer) => layer.id)).toEqual([...XIAO_XI_ACTION_LAYER_ORDER])
    expect(plan.every((layer) => layer.active)).toBe(true)
    expect(plan.filter((layer) => layer.composite === 'single-calibrated-frame').map((layer) => layer.id)).toEqual([
      'L1-feet-lock',
      'L2-torso-breath',
      'L3-head-damping',
      'L4-arm-foreground',
    ])
    const reducedPlan = resolveXiaoXiActionLayerPlan({ shadow: true, stateEffect: true, reducedMotion: true })
    expect(reducedPlan.find((layer) => layer.id === 'L2-torso-breath')?.active).toBe(false)
    expect(reducedPlan.find((layer) => layer.id === 'L5-state-fx')?.active).toBe(false)
  })

  it('每帧先按物理像素整幅 clearRect 并复位 alpha/composite；角色只 drawImage 一次；stateEffect 在角色之后且复位状态', () => {
    const { ctx, calls, state } = createRecordingContext()
    const effectsAfterDraw: string[] = []
    const image = { width: 1536, height: 448 } as unknown as CanvasImageSource
    const result = drawXiaoXiActionFrame(ctx, {
      image,
      action: XIAO_XI_ACTION_LIBRARY.wave,
      frameIndex: 0,
      anchor: { x: 320, y: 480 },
      visualSize: 128,
      canvasPixelWidth: 800,
      canvasPixelHeight: 1200,
      dpr: 2,
      outfitId: 'sport',
      uniformScale: 1.02,
      stateEffect: () => {
        effectsAfterDraw.push('fx')
        ctx.globalAlpha = 0.4
        ctx.globalCompositeOperation = 'lighter'
      },
    })

    expect(result.layers.map((layer) => layer.id)).toEqual([...XIAO_XI_ACTION_LAYER_ORDER])
    expect(result.cleared).toEqual({ x: 0, y: 0, width: 800, height: 1200 })
    expect(result.frameIndex).toBe(0)
    expect(result.appliedScale).toBeCloseTo(result.scale * 1.02, 10)

    const setTransforms = calls.filter((call) => call.name === 'setTransform').map((call) => call.args)
    expect(setTransforms[0]).toEqual([1, 0, 0, 1, 0, 0])
    expect(setTransforms[1]).toEqual([2, 0, 0, 2, 0, 0])
    const clearIndex = calls.findIndex((call) => call.name === 'clearRect')
    const restoreDprIndex = calls.findIndex((call, index) => index > clearIndex && call.name === 'setTransform' && call.args[0] === 2)
    expect(clearIndex).toBeGreaterThanOrEqual(0)
    expect(clearIndex).toBeLessThan(restoreDprIndex)
    expect(calls[clearIndex]?.args).toEqual([0, 0, 800, 1200])

    // L0 阴影：ellipse + fill 在 drawImage 之前
    const ellipseIndex = calls.findIndex((call) => call.name === 'ellipse')
    const drawImageIndexes = calls
      .map((call, index) => (call.name === 'drawImage' ? index : -1))
      .filter((index) => index >= 0)
    expect(ellipseIndex).toBeGreaterThanOrEqual(0)
    expect(drawImageIndexes).toHaveLength(1)
    expect(ellipseIndex).toBeLessThan(drawImageIndexes[0]!)
    const drawArgs = calls[drawImageIndexes[0]!]!.args
    expect(drawArgs[0]).toBe(image)
    expect(drawArgs.slice(1, 5)).toEqual([0, 0, 192, 448])

    // L5 状态层在角色绘制后调用，结束后 alpha/composite 已复位
    expect(effectsAfterDraw).toEqual(['fx'])
    expect(state.globalAlpha).toBe(1)
    expect(state.globalCompositeOperation).toBe('source-over')
  })

  it('reducedMotion：关闭微缩放与 L5 特效，仍保持静态校准帧与阴影', () => {
    const { ctx, calls, state } = createRecordingContext()
    const image = { width: 1536, height: 448 } as unknown as CanvasImageSource
    const fx = vi.fn()
    const result = drawXiaoXiActionFrame(ctx, {
      image,
      action: XIAO_XI_ACTION_LIBRARY.wave,
      frameIndex: 4,
      anchor: { x: 300, y: 400 },
      visualSize: 128,
      canvasPixelWidth: 600,
      canvasPixelHeight: 800,
      dpr: 1,
      outfitId: 'rest',
      uniformScale: 1.03,
      stateEffect: fx,
      reducedMotion: true,
    })
    expect(result.appliedScale).toBeCloseTo(result.scale, 10)
    expect(fx).not.toHaveBeenCalled()
    expect(result.layers.find((layer) => layer.id === 'L5-state-fx')?.active).toBe(false)
    expect(calls.some((call) => call.name === 'drawImage')).toBe(true)
    expect(state.globalAlpha).toBe(1)
  })

  it('逐帧校准写入绘制锚点：wave f4 按穿搭补偿头/脚重心，脚底基线对齐且保持等比缩放', () => {
    const { ctx, calls } = createRecordingContext()
    const image = { width: 1536, height: 448 } as unknown as CanvasImageSource
    const anchor = { x: 400, y: 500 }
    const action = XIAO_XI_ACTION_LIBRARY.wave
    for (const outfitId of ['sport', 'training', 'review', 'rest'] as const) {
      const calibration = resolveXiaoXiActionFrameCalibration(action, 4, outfitId)
      const result = drawXiaoXiActionFrame(ctx, {
        image,
        action,
        frameIndex: 4,
        anchor,
        visualSize: 128,
        canvasPixelWidth: 600,
        canvasPixelHeight: 800,
        dpr: 1,
        outfitId,
      })
      expect(result.calibration.anchorOffsetX).toBe(calibration.anchorOffsetX)
      expect(result.calibration.anchorOffsetY).toBe(calibration.anchorOffsetY)
      expect(result.footBaselineY).toBeCloseTo(anchor.y + calibration.anchorOffsetY * result.scale, 8)
      // 目标绘制矩形的底边 / 水平中心均同步平移到校准后的锚点
      expect(result.dest.left + result.dest.width * 0.5).toBeCloseTo(
        anchor.x + calibration.anchorOffsetX * result.scale,
        8,
      )
      expect(result.dest.top + result.dest.height).toBeCloseTo(result.footBaselineY, 8)
      // 等比：宽高比始终等于 192/448
      expect(result.dest.width / result.dest.height).toBeCloseTo(192 / 448, 10)
    }
    const translateCalls = calls.filter((call) => call.name === 'translate')
    expect(translateCalls.length).toBeGreaterThanOrEqual(4)
  })
})

describe('行动流状态机：idle→wave 入场过渡缓冲（110ms）', () => {
  it('先进入 transition 阶段保持帧 0 110ms，再进入 playing；总时长约 1553ms 后回落 idle', () => {
    const machine = new XiaoXiActionFlowMachine()
    expect(machine.play('wave')).toBe(true)
    let snapshot = machine.snapshot
    expect(snapshot).toMatchObject({
      state: 'wave',
      actionId: 'wave',
      phase: 'transition',
      transitionMs: 110,
      frameIndex: 0,
      elapsedMs: 0,
    })

    snapshot = machine.update(50)
    expect(snapshot.phase).toBe('transition')
    expect(snapshot.frameIndex).toBe(0)
    expect(snapshot.elapsedMs).toBe(50)

    snapshot = machine.update(50)
    expect(snapshot.elapsedMs).toBe(100)
    expect(snapshot.phase).toBe('transition')
    snapshot = machine.update(9)
    expect(snapshot.elapsedMs).toBe(109)
    expect(snapshot.phase).toBe('transition')
    expect(snapshot.frameIndex).toBe(0)

    // 过渡结束：有效播放时间 0ms → wave 第 0 帧
    snapshot = machine.update(1)
    expect(snapshot.elapsedMs).toBe(110)
    expect(snapshot.phase).toBe('playing')
    expect(snapshot.frameIndex).toBe(0)

    // 有效播放 125ms（总 235ms）仍为第 0 帧；6fps 每帧约 166.7ms，有效 175ms 才切到第 1 帧
    snapshot = machine.update(50)
    snapshot = machine.update(50)
    snapshot = machine.update(25)
    expect(snapshot.elapsedMs).toBe(235)
    expect(snapshot.phase).toBe('playing')
    expect(snapshot.frameIndex).toBe(0)
    snapshot = machine.update(50)
    expect(snapshot.elapsedMs).toBe(285)
    expect(snapshot.phase).toBe('playing')
    expect(snapshot.frameIndex).toBe(1)

    // 推进到总时长前仍为 playing，到达约 1553ms（110ms 过渡 + 8×166.7ms）完成一轮并回 idle + 冷却
    for (let i = 0; i < 23; i++) snapshot = machine.update(50)
    expect(snapshot.elapsedMs).toBe(1435)
    expect(snapshot.playing).toBe(true)
    expect(snapshot.frameIndex).toBe(7)

    snapshot = machine.update(10)
    expect(snapshot.playing).toBe(true)
    machine.update(50)
    machine.update(50)
    snapshot = machine.update(10)
    // 完成后按既有语义重置 elapsed/frameIndex 并进入 cooldown
    expect(snapshot.elapsedMs).toBe(0)
    expect(snapshot.playing).toBe(false)
    expect(snapshot.state).toBe('idle')
    expect(snapshot.actionId).toBeNull()
    expect(snapshot.phase).toBe('idle')
    expect(snapshot.cooldownRemainingMs).toBeGreaterThan(0)
  })

  it('无 transitionIn 的动作保持原有时钟（neutral_wave 1000ms 完成）与 phase 语义', () => {
    const machine = new XiaoXiActionFlowMachine()
    expect(machine.play('neutral_wave')).toBe(true)
    let snapshot = machine.snapshot
    expect(snapshot.phase).toBe('playing')
    expect(snapshot.transitionMs).toBe(0)
    for (let i = 0; i < 19; i++) snapshot = machine.update(50)
    expect(snapshot.elapsedMs).toBe(950)
    expect(snapshot.playing).toBe(true)
    snapshot = machine.update(50)
    expect(snapshot.playing).toBe(false)
    expect(snapshot.state).toBe('idle')
  })
})
