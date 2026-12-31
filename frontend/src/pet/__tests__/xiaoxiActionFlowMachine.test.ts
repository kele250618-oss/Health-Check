import { describe, expect, it, vi } from 'vitest'
import { XIAO_XI_ACTION_LIBRARY } from '@/config/xiaoxiActionFlow'
import { XiaoXiActionFlowMachine } from '@/pet/xiaoxiActionFlowMachine'
import { drawXiaoXiActionFrame } from '@/pet/xiaoxiActionRenderer'

function createMachine(overrides: { cooldownMs?: number } = {}) {
  const events: string[] = []
  const machine = new XiaoXiActionFlowMachine({
    ...overrides,
    onStateChange: (state, previous) => {
      events.push(`state:${previous}->${state}`)
    },
    onReject: (reason, actionId) => {
      events.push(`reject:${actionId}:${reason}`)
    },
    onComplete: (actionId, nextState) => {
      events.push(`complete:${actionId}->${nextState}`)
    },
  })
  return { machine, events }
}

/** 逐帧推进到目标累计时长（每步 50ms，符合单帧 dt 上限）。 */
function stepFor(machine: XiaoXiActionFlowMachine, totalMs: number, stepMs = 50) {
  let remaining = totalMs
  while (remaining > 0.0001) {
    const step = Math.min(stepMs, remaining)
    machine.update(step)
    remaining -= step
  }
  return machine.snapshot
}

describe('小析行动流状态机（动作锁 / 冷却 / dt 钳制 / 播完回 idle）', () => {
  it('初始为 idle；play 成功后进入行动流并从第 0 帧起播', () => {
    const { machine, events } = createMachine()
    expect(machine.snapshot).toMatchObject({
      state: 'idle',
      actionId: null,
      frameIndex: 0,
      playing: false,
      progress: 0,
      cooldownRemainingMs: 0,
    })
    expect(machine.play('neutral_wave')).toBe(true)
    expect(events).toEqual(['state:idle->neutral_wave'])
    expect(machine.snapshot).toMatchObject({ state: 'neutral_wave', actionId: 'neutral_wave', playing: true })
  })

  it('动作锁：播放中再次 play（同条或另一条）一律拒绝，不打断当前帧进度', () => {
    const { machine, events } = createMachine()
    expect(machine.play('neutral_wave')).toBe(true)
    stepFor(machine, 250) // 250ms → neutral_wave 5fps 第 1 帧
    expect(machine.currentFrameIndex).toBe(1)
    expect(machine.play('neutral_wave')).toBe(false)
    expect(machine.play('happy')).toBe(false)
    expect(machine.lastRejectReason).toBe('locked')
    expect(machine.currentState).toBe('neutral_wave')
    expect(machine.currentFrameIndex).toBe(1)
    expect(events.filter((e) => e.startsWith('reject'))).toEqual(['reject:neutral_wave:locked', 'reject:happy:locked'])
  })

  it('未知行动流 id 被拒绝且不改变状态', () => {
    const { machine } = createMachine()
    expect(machine.play('moonwalk')).toBe(false)
    expect(machine.lastRejectReason).toBe('unknown')
    expect(machine.currentState).toBe('idle')
  })

  it('neutral_wave（5fps×4 帧，800ms）：帧序 0→1→2→3，播完自动回 idle 并进入 350ms 冷却', () => {
    const { machine, events } = createMachine()
    expect(machine.play('neutral_wave')).toBe(true)
    const seen: number[] = []
    for (let elapsed = 0; elapsed < 800; elapsed += 50) {
      seen.push(machine.update(50).frameIndex)
    }
    // 每步 50ms：t=50..150 → 0，200..350 → 1，400..550 → 2，600..750 → 3，t=800 完成回 idle
    expect(seen).toHaveLength(16)
    expect(new Set(seen.slice(0, 3))).toEqual(new Set([0]))
    expect(new Set(seen.slice(3, 7))).toEqual(new Set([1]))
    expect(new Set(seen.slice(7, 11))).toEqual(new Set([2]))
    expect(new Set(seen.slice(11, 15))).toEqual(new Set([3]))
    // 16 × 50ms = 800ms，最后一步触发完成并回到 idle
    const done = machine.snapshot
    expect(done).toMatchObject({ state: 'idle', actionId: null, frameIndex: 0, playing: false, progress: 0 })
    expect(done.cooldownRemainingMs).toBe(350)
    expect(events).toContain('complete:neutral_wave->idle')
    expect(events).toContain('state:neutral_wave->idle')
  })

  it('happy（6fps×4 帧，666.7ms）：播放完回 idle，冷却期内拒绝再触发，冷却结束后可再次触发', () => {
    const { machine, events } = createMachine()
    expect(machine.play('happy')).toBe(true)
    const mid = stepFor(machine, 350, 50)
    expect(mid.playing).toBe(true)
    expect(mid.frameIndex).toBe(2) // 350ms × 6fps = 2.1 → 第 2 帧
    const done = stepFor(machine, 350, 50) // 累计 700ms ≥ 666.7ms
    expect(done).toMatchObject({ state: 'idle', actionId: null, playing: false })
    expect(done.cooldownRemainingMs).toBe(350)
    expect(events).toContain('complete:happy->idle')

    // 冷却期内连点：拒绝且不改变状态
    expect(machine.play('happy')).toBe(false)
    expect(machine.lastRejectReason).toBe('cooldown')
    expect(machine.play('neutral_wave')).toBe(false)
    expect(machine.lastRejectReason).toBe('cooldown')

    // 冷却 350ms 倒数到 0 后可再次触发（可切另一条行动流）
    const afterCooldown = stepFor(machine, 350, 50)
    expect(afterCooldown.cooldownRemainingMs).toBe(0)
    expect(machine.play('neutral_wave')).toBe(true)
    expect(machine.currentState).toBe('neutral_wave')
  })

  it('sad（4fps×4 帧，1000ms）：帧序 0→1→2→3 单调无倒帧，播完自动回 idle；angry_pout（5fps）同样播完回 idle', () => {
    const { machine, events } = createMachine()
    expect(machine.play('sad')).toBe(true)
    const seen: number[] = []
    for (let elapsed = 0; elapsed < 950; elapsed += 50) {
      seen.push(machine.update(50).frameIndex)
    }
    // 950ms → 19 个有效播放帧，帧下标随时间单调不减，且按首次出现顺序覆盖 0→1→2→3
    expect(seen).toHaveLength(19)
    expect(seen.every((f, i) => i === 0 || f >= seen[i - 1]!)).toBe(true)
    expect([...new Set(seen)]).toEqual([0, 1, 2, 3])
    // 最后一拍跨过 1000ms，播完自动回 idle 并进入 350ms 冷却
    const done = machine.update(50)
    expect(done).toMatchObject({ state: 'idle', actionId: null, playing: false })
    expect(done.cooldownRemainingMs).toBe(350)
    expect(events).toContain('complete:sad->idle')

    stepFor(machine, 350, 50) // 冷却结束
    expect(machine.play('angry_pout')).toBe(true)
    const angryDone = stepFor(machine, 800, 50)
    expect(angryDone).toMatchObject({ state: 'idle', actionId: null, playing: false })
    expect(events).toContain('complete:angry_pout->idle')
  })

  it('单帧 dt 钳制 ≤50ms：切后台回来一次传入 5000ms 也只推进一帧上限，不跳帧不跳过整段', () => {
    const { machine } = createMachine()
    expect(machine.play('neutral_wave')).toBe(true)
    const first = machine.update(5000)
    expect(first.elapsedMs).toBe(50)
    expect(first.frameIndex).toBe(0)
    expect(first.playing).toBe(true)
    const second = machine.update(5000)
    expect(second.elapsedMs).toBe(100)
    // 非正/NaN dt 不推进
    expect(machine.update(-100).elapsedMs).toBe(100)
    expect(machine.update(Number.NaN).elapsedMs).toBe(100)
  })

  it('cancel() 立即回 idle 且不计冷却；reset() 清空冷却与拒绝原因', () => {
    const { machine } = createMachine()
    expect(machine.play('happy')).toBe(true)
    stepFor(machine, 200)
    machine.cancel()
    expect(machine.snapshot).toMatchObject({ state: 'idle', actionId: null, cooldownRemainingMs: 0 })
    expect(machine.play('happy')).toBe(true)
    machine.reset()
    expect(machine.snapshot).toMatchObject({ state: 'idle', actionId: null, cooldownRemainingMs: 0 })
    expect(machine.lastRejectReason).toBeNull()
  })
})

interface FakeCtx {
  ctx: CanvasRenderingContext2D
  calls: Array<{ name: string; args: unknown[] }>
}

function createFakeCtx(): FakeCtx {
  const calls: Array<{ name: string; args: unknown[] }> = []
  const record = (name: string) => (...args: unknown[]) => {
    calls.push({ name, args })
  }
  const target: Record<string, unknown> = {
    setTransform: record('setTransform'),
    clearRect: record('clearRect'),
    save: record('save'),
    restore: record('restore'),
    translate: record('translate'),
    scale: record('scale'),
    rotate: record('rotate'),
    beginPath: record('beginPath'),
    ellipse: record('ellipse'),
    fill: record('fill'),
    drawImage: record('drawImage'),
    fillStyle: '',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
  }
  return { ctx: target as unknown as CanvasRenderingContext2D, calls }
}

describe('小析行动流渲染器（严格单格切片 / 等比不变形 / 底部中心锚点 / 每帧 clearRect）', () => {
  it('drawXiaoXiActionFrame：先整幅 clearRect，再按 336×756 单格切片等比绘制到底部中心锚点', () => {
    const { ctx, calls } = createFakeCtx()
    const image = { width: 1344, height: 756 } as unknown as CanvasImageSource
    const anchor = { x: 640, y: 712 }
    const result = drawXiaoXiActionFrame(ctx, {
      image,
      action: XIAO_XI_ACTION_LIBRARY.neutral_wave,
      frameIndex: 2,
      anchor,
      visualSize: 128,
      canvasPixelWidth: 2560,
      canvasPixelHeight: 1440,
      dpr: 2,
    })

    const names = calls.map((call) => call.name)
    expect(names.indexOf('clearRect')).toBeGreaterThanOrEqual(0)
    expect(names.indexOf('drawImage')).toBeGreaterThan(names.indexOf('clearRect'))
    expect(names.filter((name) => name === 'drawImage')).toHaveLength(1)

    // 1) 每帧 clearRect 使用画布物理像素尺寸（DPR 2 → 2560×1440），且位于 identity transform 下
    const clear = calls.find((call) => call.name === 'clearRect')
    expect(clear?.args).toEqual([0, 0, 2560, 1440])
    const firstSetTransform = calls.find((call) => call.name === 'setTransform')
    expect(firstSetTransform?.args).toEqual([1, 0, 0, 1, 0, 0])
    // 清屏后恢复 DPR transform
    const setTransforms = calls.filter((call) => call.name === 'setTransform')
    expect(setTransforms[setTransforms.length - 1]?.args).toEqual([2, 0, 0, 2, 0, 0])

    // 2) 严格单格切片：第 2 帧 → sx=672, sy=0, sw=336, sh=756（不跨格）
    const draw = calls.find((call) => call.name === 'drawImage')
    expect(draw?.args[0]).toBe(image)
    expect(draw?.args.slice(1, 5)).toEqual([672, 0, 336, 756])

    // 3) 目标以锚点为原点 + 单格原尺寸，配合 ctx.scale(s, s)（x/y 同系数）→ 等比不变形
    expect(draw?.args.slice(5)).toEqual([-168, -756, 336, 756])
    const scaleCall = calls.find((call) => call.name === 'scale')
    expect(scaleCall?.args[0]).toBeCloseTo(scaleCall?.args[1] as number, 12)
    expect(scaleCall?.args[0]).toBeCloseTo(result.scale, 12)
    expect(calls.find((call) => call.name === 'translate')?.args).toEqual([anchor.x, anchor.y])

    // 4) 底部中心锚点：绘制目标矩形底边中心 = 场景落点；宽高比 336:756 不变
    expect(result.source).toEqual({ sx: 672, sy: 0, sw: 336, sh: 756 })
    expect(result.dest.width / result.dest.height).toBeCloseTo(336 / 756, 10)
    expect(result.dest.left + result.dest.width * 0.5).toBeCloseTo(anchor.x, 6)
    expect(result.dest.top + result.dest.height * 1.0).toBeCloseTo(anchor.y, 6)
    expect(result.footBaselineY).toBeCloseTo(anchor.y, 6)
    expect(result.frameIndex).toBe(2)
  })

  it('happy 行动流取不同帧时仅改变源切片起点，缩放与锚点保持一致', () => {
    const anchor = { x: 300, y: 500 }
    const results = [0, 1, 2, 3].map((frameIndex) => {
      const { ctx, calls } = createFakeCtx()
      const result = drawXiaoXiActionFrame(ctx, {
        image: {} as CanvasImageSource,
        action: XIAO_XI_ACTION_LIBRARY.happy,
        frameIndex,
        anchor,
        visualSize: 160,
        canvasPixelWidth: 1280,
        canvasPixelHeight: 720,
        dpr: 1,
      })
      const draw = calls.find((call) => call.name === 'drawImage')
      expect(draw?.args.slice(1, 5)).toEqual([frameIndex * 336, 0, 336, 756])
      return result
    })
    expect(results.map((r) => r.source.sx)).toEqual([0, 336, 672, 1008])
    for (const r of results) {
      expect(r.scale).toBeCloseTo(results[0]!.scale, 12)
      expect(r.dest.left + r.dest.width * 0.5).toBeCloseTo(anchor.x, 6)
      expect(r.dest.top + r.dest.height).toBeCloseTo(anchor.y, 6)
    }
  })
})
