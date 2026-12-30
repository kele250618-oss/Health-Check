import { describe, expect, it } from 'vitest'
import {
  DEFAULT_WALK_FRAME_SET,
  XIAO_XI_WALK24_FRAME_SET,
  XIAO_XI_WALK24_TOPOLOGY,
  WalkController,
  WalkCycle,
  createWalk24FrameSet,
} from '@/pet/walkController'

describe('WalkCycle: 显式帧组与闭环相位', () => {
  it('24 帧参考图拓扑：01–07 朝右、08–12 转向正面、13–24 朝左，三组互斥且循环不混入转向帧', () => {
    expect(XIAO_XI_WALK24_TOPOLOGY.right).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(XIAO_XI_WALK24_TOPOLOGY.turn).toEqual([7, 8, 9, 10, 11])
    expect(XIAO_XI_WALK24_TOPOLOGY.left).toEqual([12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23])

    const set = createWalk24FrameSet()
    expect(set).toEqual(XIAO_XI_WALK24_FRAME_SET)
    expect(set.right).toEqual(['walk24_01', 'walk24_02', 'walk24_03', 'walk24_04', 'walk24_05', 'walk24_06', 'walk24_07'])
    expect(set.turn).toEqual(['walk24_08', 'walk24_09', 'walk24_10', 'walk24_11', 'walk24_12'])
    expect(set.left).toEqual([
      'walk24_13', 'walk24_14', 'walk24_15', 'walk24_16', 'walk24_17', 'walk24_18',
      'walk24_19', 'walk24_20', 'walk24_21', 'walk24_22', 'walk24_23', 'walk24_24',
    ])
    expect(new Set([...set.right, ...set.turn, ...set.left]).size).toBe(24)

    const cycle = new WalkCycle({ frames: set, frameIntervalMs: 100 })
    cycle.start(1)
    const rightSeen = [cycle.snapshot(1).frameKey]
    for (let i = 0; i < 7; i += 1) {
      rightSeen.push(cycle.advance(100, 1, 'walk').frameKey)
      expect(set.right).toContain(rightSeen[rightSeen.length - 1])
      expect(set.turn).not.toContain(rightSeen[rightSeen.length - 1])
    }
    expect(rightSeen).toEqual([...set.right, set.right[0]])

    cycle.reset()
    cycle.start(-1)
    const leftSeen = [cycle.snapshot(-1).frameKey]
    for (let i = 0; i < 12; i += 1) {
      leftSeen.push(cycle.advance(100, -1, 'walk').frameKey)
      expect(set.left).toContain(leftSeen[leftSeen.length - 1])
      expect(set.turn).not.toContain(leftSeen[leftSeen.length - 1])
    }
    expect(leftSeen).toEqual([...set.left, set.left[0]])
  })

  it('支持 6 帧 / 8 帧闭环步态：首尾自然回到第 0 帧，phase ∈ [0, 1)', () => {
    for (const count of [6, 8]) {
      const frames = Array.from({ length: count }, (_, i) => `gait_${i + 1}`)
      const cycle = new WalkCycle({
        frames: { right: frames, left: frames, turn: ['idle'] },
        frameIntervalMs: 100,
      })
      cycle.start(1)
      const seen = [cycle.snapshot(1).frameKey]
      for (let i = 0; i < count; i += 1) {
        const snap = cycle.advance(100, 1, 'walk')
        expect(snap.phase).toBeGreaterThanOrEqual(0)
        expect(snap.phase).toBeLessThan(1)
        seen.push(snap.frameKey)
      }
      expect(seen).toEqual([...frames, frames[0]])
      expect(cycle.advance(50, 1, 'walk').frameIndex).toBe(0)
    }
  })

  it('turn 状态不推进步态累加器；turnFrame 只取转向缓冲帧', () => {
    const cycle = new WalkCycle({
      frames: { right: DEFAULT_WALK_FRAME_SET.right, left: DEFAULT_WALK_FRAME_SET.left, turn: ['turn_a', 'turn_b'] },
      frameIntervalMs: 100,
    })
    cycle.start(1)
    cycle.advance(250, 1, 'walk')
    const before = cycle.snapshot(1)
    const duringTurn = cycle.advance(900, 1, 'turn')
    expect(duringTurn.phase).toBe(before.phase)
    expect(duringTurn.frameIndex).toBe(before.frameIndex)
    expect(cycle.turnFrame(0)).toBe('turn_a')
    expect(cycle.turnFrame(0.6)).toBe('turn_b')
  })

  it('不随外部重渲染重置：未调用 reset/stop 时连续 advance 相位持续累计', () => {
    const cycle = new WalkCycle({ frameIntervalMs: 100 })
    cycle.start(1)
    // 模拟组件多次读取快照（每次渲染都读）但只有时钟推进才累计相位。
    for (let i = 0; i < 10; i += 1) cycle.snapshot(1)
    const first = cycle.advance(100, 1, 'walk')
    for (let i = 0; i < 10; i += 1) cycle.snapshot(1)
    const second = cycle.advance(100, 1, 'walk')
    expect(first.frameKey).toBe('walk_2')
    expect(second.frameKey).toBe('walk_3')
  })
})

describe('WalkController: 方向解耦、转向防抖与边界巡逻', () => {
  const bounds = { left: 12, right: 360, y: 500 }

  it('连续巡逻 10 秒：无高频掉头、仅在边界翻面、vx=0 完成缓冲、脚底基线 y 不跳动', () => {
    const controller = new WalkController({
      x: bounds.right,
      y: bounds.y,
      facing: -1,
      cycle: new WalkCycle({ frameIntervalMs: 180 }),
      turnHoldMs: 240,
      turnCooldownMs: 800,
      directionSustainMs: 150,
    })

    const flips: Array<{ at: number; x: number; facing: 1 | -1 }> = []
    let previousFlipAt = Number.NEGATIVE_INFINITY
    let minFlipGap = Number.POSITIVE_INFINITY
    let walkFrames = 0
    let turnFrames = 0
    let phaseMoves = 0
    let lastPhase = 0

    for (let elapsed = 16; elapsed <= 10_000; elapsed += 16) {
      const result = controller.step(16, { bounds, speed: 80 })

      expect(result.x).toBeGreaterThanOrEqual(bounds.left)
      expect(result.x).toBeLessThanOrEqual(bounds.right)
      // 脚底基线锁定：每一步 y 都严格等于轨道 groundY，不做垂直跳动。
      expect(result.y).toBe(bounds.y)

      if (result.facedChanged) {
        const gap = elapsed - previousFlipAt
        if (Number.isFinite(gap)) minFlipGap = Math.min(minFlipGap, gap)
        previousFlipAt = elapsed
        flips.push({ at: elapsed, x: result.x, facing: result.facing })
        // 翻面只发生在左右安全边界（翻面当帧按新朝向起步，最多离开边界单帧位移 <=2px）。
        const nearEdge = Math.abs(result.x - bounds.left) <= 2 || Math.abs(result.x - bounds.right) <= 2
        expect(nearEdge).toBe(true)
      }

      if (result.turning) {
        turnFrames += 1
        expect(result.vx).toBe(0)
        expect([bounds.left, bounds.right]).toContain(result.x)
      } else if (result.state === 'walk') {
        walkFrames += 1
        expect(result.vx).toBe(result.facing * 80)
        if (result.phase !== lastPhase) phaseMoves += 1
        lastPhase = result.phase
      }
    }

    expect(flips.length).toBeGreaterThanOrEqual(1)
    expect(flips.length).toBeLessThanOrEqual(3)
    expect(minFlipGap).toBeGreaterThan(2000)
    expect(turnFrames).toBeGreaterThan(0)
    expect(walkFrames).toBeGreaterThan(500)
    expect(phaseMoves).toBeGreaterThan(20)
  })

  it('方向诉求防抖：短于 150ms 的抖动不翻面；持续一致 >=150ms 才进入 turn 缓冲并只翻一次', () => {
    const controller = new WalkController({
      x: bounds.left,
      y: bounds.y,
      facing: 1,
      cycle: new WalkCycle({ frameIntervalMs: 100 }),
      turnHoldMs: 100,
      turnCooldownMs: 0,
      directionSustainMs: 150,
    })

    // 快速左右抖动（每次 64ms）不应触发任何转向。
    for (let i = 0; i < 12; i += 1) {
      const desired = i % 2 === 0 ? -1 : 1
      for (let j = 0; j < 4; j += 1) {
        const result = controller.step(16, { bounds, speed: 80, desiredDirection: desired })
        expect(result.facing).toBe(1)
        expect(result.turning).toBe(false)
        expect(result.facedChanged).toBe(false)
      }
    }

    // 持续向左诉求：前 144ms 不应转向，第 160ms 进入 turn 缓冲；缓冲期间 facing 仍是 1。
    let turnStartedAt = Number.POSITIVE_INFINITY
    for (let i = 1; i <= 20; i += 1) {
      const result = controller.step(16, { bounds, speed: 80, desiredDirection: -1 })
      if (result.startedTurn) {
        turnStartedAt = i * 16
        expect(result.turning).toBe(true)
        expect(result.facing).toBe(1)
        expect(result.vx).toBe(0)
        break
      }
      expect(result.facing).toBe(1)
    }
    expect(turnStartedAt).toBeGreaterThanOrEqual(150)

    // 缓冲 100ms 后翻面为 -1，只翻一次；此后继续传 -1 不会反复翻转。
    let flips = 0
    for (let i = 0; i < 20; i += 1) {
      const result = controller.step(16, { bounds, speed: 80, desiredDirection: -1 })
      if (result.facedChanged) {
        flips += 1
        expect(result.facing).toBe(-1)
      }
    }
    expect(flips).toBe(1)
    expect(controller.facing).toBe(-1)
  })

  it('边缘巡逻：到边界先停步进入 turn 缓冲，缓冲结束才翻面；不会贴边即时来回掉头', () => {
    const controller = new WalkController({
      x: 359,
      y: bounds.y,
      facing: 1,
      cycle: new WalkCycle({ frameIntervalMs: 100 }),
      turnHoldMs: 240,
      turnCooldownMs: 800,
    })

    const hitEdge = controller.step(50, { bounds, speed: 80 })
    expect(hitEdge.startedTurn).toBe(true)
    expect(hitEdge.turning).toBe(true)
    expect(hitEdge.x).toBe(bounds.right)
    expect(hitEdge.facing).toBe(1)
    expect(hitEdge.vx).toBe(0)

    // 240ms 驻留期间保持 x=right、facing=+1、vx=0，直到最后一刻才翻面。
    let flips = 0
    for (let i = 1; i <= 14; i += 1) {
      const hold = controller.step(16, { bounds, speed: 80 })
      expect(hold.turning).toBe(true)
      expect(hold.x).toBe(bounds.right)
      expect(hold.facing).toBe(1)
      expect(hold.vx).toBe(0)
      expect(hold.facedChanged).toBe(false)
    }
    const flipFrame = controller.step(16, { bounds, speed: 80 })
    expect(flipFrame.facedChanged).toBe(true)
    expect(flipFrame.turning).toBe(false)
    expect(flipFrame.facing).toBe(-1)
    expect(flipFrame.state).toBe('walk')
    expect(flipFrame.x).toBeLessThan(bounds.right)
    expect(flipFrame.vx).toBe(-80)
    flips += 1

    // 翻面后开始向左离开边界；1 秒内不再发生二次翻面。
    const next = controller.step(50, { bounds, speed: 80 })
    expect(next.state).toBe('walk')
    expect(next.x).toBeLessThan(bounds.right)
    expect(next.vx).toBe(-80)
    for (let i = 0; i < 20; i += 1) {
      const r = controller.step(50, { bounds, speed: 80 })
      if (r.facedChanged) flips += 1
    }
    expect(flips).toBe(1)
  })

  it('暂停/拖拽中断：立即停止位移、vx=0、phase 与帧索引归零；恢复从 Contact 首帧重新起步无残余步频', () => {
    const controller = new WalkController({
      x: 60,
      y: bounds.y,
      facing: 1,
      cycle: new WalkCycle({ frameIntervalMs: 100 }),
      turnHoldMs: 240,
      turnCooldownMs: 800,
    })

    let moving = controller.snapshot()
    for (let i = 0; i < 45; i += 1) moving = controller.step(16, { bounds, speed: 100 })
    expect(moving.state).toBe('walk')
    expect(moving.frameIndex).toBeGreaterThan(0)
    expect(moving.phase).toBeGreaterThan(0.1)
    const beforePauseX = moving.x

    // active=false 等价于拖拽/聊天/思考/抽屉打开时的即时中断。
    const paused = controller.step(16, { bounds, speed: 100, active: false })
    expect(paused.paused).toBe(true)
    expect(paused.state).toBe('idle')
    expect(paused.vx).toBe(0)
    expect(paused.phase).toBe(0)
    expect(paused.frameIndex).toBe(0)
    expect(paused.frameKey).toBe('walk_1')
    expect(paused.x).toBe(beforePauseX)
    expect(paused.y).toBe(bounds.y)

    // 暂停期间继续推进不积累步频也不移动。
    for (let i = 0; i < 10; i += 1) {
      const hold = controller.step(16, { bounds, speed: 100, active: false })
      expect(hold.x).toBe(beforePauseX)
      expect(hold.phase).toBe(0)
      expect(hold.frameIndex).toBe(0)
      expect(hold.vx).toBe(0)
    }

    // 恢复：只走新的一帧时间，不携带暂停前的高 phase / 非首帧。
    const resumed = controller.step(10, { bounds, speed: 100 })
    expect(resumed.state).toBe('walk')
    expect(resumed.frameKey).toBe('walk_1')
    expect(resumed.frameIndex).toBe(0)
    expect(resumed.phase).toBeLessThan(0.05)
    expect(resumed.x).toBeCloseTo(beforePauseX + 1, 5)
    expect(resumed.facing).toBe(1)

    // 显式 pause()（取消动画帧时调用）同样零残余。
    const manualPause = controller.pause()
    expect(manualPause.state).toBe('idle')
    expect(manualPause.vx).toBe(0)
    expect(manualPause.phase).toBe(0)
    expect(manualPause.frameIndex).toBe(0)
  })

  it('setBounds 只钳制位置不改朝向：刷新轨道/窗口尺寸时不会触发瞬时翻面', () => {
    const controller = new WalkController({
      x: 500,
      y: bounds.y,
      facing: 1,
      cycle: new WalkCycle({ frameIntervalMs: 100 }),
    })
    const clamped = controller.setBounds({ left: 12, right: 300, y: 480 })
    expect(clamped.x).toBe(300)
    expect(clamped.y).toBe(480)
    expect(clamped.facing).toBe(1)
    expect(clamped.state).toBe('idle')

    // 下一帧由 turn 缓冲接管，而非即时翻面。
    const step = controller.step(16, { bounds: { left: 12, right: 300, y: 480 }, speed: 80 })
    expect(step.turning).toBe(true)
    expect(step.facing).toBe(1)
    expect(step.vx).toBe(0)
  })
})
