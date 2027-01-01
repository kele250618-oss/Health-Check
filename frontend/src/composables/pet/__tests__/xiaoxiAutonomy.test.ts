import { describe, expect, it } from 'vitest'
import {
  XIAOXI_AUTONOMY_ANIMATION_CONFIG,
  XIAOXI_AUTONOMY_RULES,
  XIAOXI_AUTONOMY_STATES,
  XiaoxiAutonomyController,
  XiaoxiBehaviorStateMachine,
  XiaoxiDirectionGate,
  XiaoxiFrameAnimator,
  XiaoxiMotionController,
  computeXiaoxiAutonomyBounds,
  resolveXiaoxiAnimationSequence,
  resolveXiaoxiFrameBakedFacing,
  resolveXiaoxiRenderMirror,
  xiaoxiEdgeSpeedFactor,
  xiaoxiStartSpeedFactor,
  type XiaoxiAutonomyAction,
  type XiaoxiAutonomyOutfit,
  type XiaoxiAnimationSequenceConfig,
} from '@/composables/pet/xiaoxiAutonomy'

const BOUNDS = { minX: 100, maxX: 900 }
const OUTFITS: XiaoxiAutonomyOutfit[] = ['sport', 'training', 'review', 'rest']

function advance(controller: XiaoxiAutonomyController, totalMs: number, stepMs = 16) {
  let snap = controller.update(0)
  let remaining = totalMs
  while (remaining > 0) {
    const dt = Math.min(stepMs, remaining)
    snap = controller.update(dt)
    remaining -= dt
  }
  return snap
}

describe('小析自主行为系统（解耦 FSM / 移动 / 朝向 / 帧动画）', () => {
  it('边界按桌宠实际宽度、容器和安全边距计算，锚点固定底部中心', () => {
    const bounds = computeXiaoxiAutonomyBounds({ containerWidth: 1440, petWidth: 96 })
    expect(bounds).toMatchObject({ minX: 12, maxX: 1332, trackWidth: 1320 })
    const withSidebar = computeXiaoxiAutonomyBounds({ containerWidth: 1440, petWidth: 128, sidebarRight: 260, safeLeft: 12, safeRight: 12 })
    expect(withSidebar.minX).toBe(272)
    expect(withSidebar.maxX).toBe(1440 - 128 - 12)
    expect(XIAOXI_AUTONOMY_RULES.idleWaitMinMs).toBe(2000)
    expect(XIAOXI_AUTONOMY_RULES.idleWaitMaxMs).toBe(5000)
    expect(XIAOXI_AUTONOMY_RULES.walkMinMs).toBe(3000)
    expect(XIAOXI_AUTONOMY_RULES.walkMaxMs).toBe(7000)
  })

  it('IDLE 随机等待 2～5 秒，WALK 持续 3～7 秒后回 IDLE；计时冻结在 DRAG/INTERACT/REST', () => {
    const fsm = new XiaoxiBehaviorStateMachine({ random: () => 0 })
    expect(fsm.state).toBe('IDLE')
    expect(fsm.idlePlannedMs).toBe(2000)
    // dt 每步钳制 ≤50ms
    for (let i = 0; i < 39; i += 1) expect(fsm.tick(50)).toEqual([])
    expect(fsm.state).toBe('IDLE')
    expect(fsm.tick(50)).toEqual([{ type: 'startWalk', direction: -1 }])
    expect(fsm.state).toBe('WALK_LEFT')
    expect(fsm.walkPlannedMs).toBe(3000)

    fsm.setInteracting(true)
    expect(fsm.state).toBe('INTERACT')
    for (let i = 0; i < 100; i += 1) expect(fsm.tick(50)).toEqual([])
    fsm.setInteracting(false)
    expect(fsm.state).toBe('IDLE')

    const fsmMax = new XiaoxiBehaviorStateMachine({ random: () => 1 })
    expect(fsmMax.idlePlannedMs).toBe(5000)
    for (let i = 0; i < 100; i += 1) fsmMax.tick(50)
    expect(fsmMax.state).toBe('WALK_RIGHT')
    expect(fsmMax.walkPlannedMs).toBe(7000)
    for (let i = 0; i < 139; i += 1) expect(fsmMax.tick(50)).toEqual([])
    expect(fsmMax.state).toBe('WALK_RIGHT')
    expect(fsmMax.tick(50)).toEqual([{ type: 'endWalk' }])
    expect(fsmMax.state).toBe('IDLE')

    fsmMax.setDragging(true)
    expect(fsmMax.state).toBe('DRAG')
    fsmMax.setDragging(false)
    expect(fsmMax.state).toBe('IDLE')
    fsmMax.setResting(true)
    expect(fsmMax.state).toBe('REST')
    for (let i = 0; i < 200; i += 1) expect(fsmMax.tick(50)).toEqual([])
    fsmMax.setResting(false)
    expect(fsmMax.state).toBe('IDLE')
  })

  it('优先级：拖拽 > 交互 > 休息 > 巡逻；拖拽/交互结束后先回 IDLE', () => {
    const fsm = new XiaoxiBehaviorStateMachine({ random: () => 0.2 })
    for (let i = 0; i < 52; i += 1) fsm.tick(50)
    expect(fsm.state).toBe('WALK_LEFT')
    fsm.setResting(true)
    expect(fsm.state).toBe('REST')
    fsm.setInteracting(true)
    expect(fsm.state).toBe('INTERACT')
    fsm.setDragging(true)
    expect(fsm.state).toBe('DRAG')
    fsm.setDragging(false)
    expect(fsm.state).toBe('INTERACT')
    fsm.setInteracting(false)
    expect(fsm.state).toBe('REST')
    fsm.setResting(false)
    expect(fsm.state).toBe('IDLE')
  })

  it('起步 180ms ease-out 加速；位移按 x += vx * dt/1000 连续积分；dt 钳制 ≤50ms', () => {
    expect(xiaoxiStartSpeedFactor(0)).toBe(0)
    expect(xiaoxiStartSpeedFactor(90)).toBeCloseTo(0.75, 6)
    expect(xiaoxiStartSpeedFactor(180)).toBe(1)
    expect(xiaoxiStartSpeedFactor(500)).toBe(1)

    const motion = new XiaoxiMotionController({ x: 200, groundY: 760, bounds: BOUNDS, speedPxPerSec: 100 })
    motion.beginWalk(1)
    let snap = motion.update(10, { state: 'WALK_RIGHT', direction: 1 })
    expect(snap.vx).toBeGreaterThan(0)
    expect(snap.vx).toBeLessThan(100)
    expect(snap.x).toBeGreaterThan(200)
    for (let i = 0; i < 17; i += 1) {
      snap = motion.update(10, { state: 'WALK_RIGHT', direction: 1 })
    }
    expect(snap.accelElapsedMs).toBe(180)
    expect(snap.vx).toBeCloseTo(100, 6)
    // 180ms 加速段积分位移 = 100 * 0.18 * 2/3 = 12px
    expect(snap.x - 200).toBeCloseTo(12, 4)

    // 单次 1000ms 只推进 50ms 上限：不会瞬移/跨帧
    const clamped = new XiaoxiMotionController({ x: 200, groundY: 760, bounds: BOUNDS, speedPxPerSec: 100 })
    clamped.beginWalk(1)
    const huge = clamped.update(1000, { state: 'WALK_RIGHT', direction: 1 })
    expect(huge.x - 200).toBeLessThan(1.3)
    expect(huge.accelElapsedMs).toBe(50)
  })

  it('距边界 36px 开始二次减速至约 35%，到边界平滑刹停并触发 TURN，转身后反向散步', () => {
    expect(xiaoxiEdgeSpeedFactor(36)).toBe(1)
    expect(xiaoxiEdgeSpeedFactor(18)).toBeCloseTo(0.35 + 0.65 * 0.25, 6)
    expect(xiaoxiEdgeSpeedFactor(0)).toBeCloseTo(0.35, 6)

    const motion = new XiaoxiMotionController({ x: 850, groundY: 760, bounds: { minX: 100, maxX: 900 }, speedPxPerSec: 100 })
    motion.update(1, { state: 'WALK_RIGHT', direction: 1 })
    // 满速冲到距边界 36px 附近
    let snap = motion.update(50, { state: 'WALK_RIGHT', direction: 1 })
    for (let i = 0; i < 200 && !snap.edgeReached; i += 1) {
      snap = motion.update(16, { state: 'WALK_RIGHT', direction: 1 })
    }
    expect(snap.edgeReached).toBe(true)
    expect(snap.x).toBe(900)
    expect(snap.vx).toBe(0)

    const controller = new XiaoxiAutonomyController({ x: 850, groundY: 760, bounds: { minX: 100, maxX: 900 }, speedPxPerSec: 100, random: () => 0.9 })
    // 从 IDLE 等 4.5s 起步（random=0.9 → 4700ms）；此时朝右贴近边界很快刹车进入 TURN
    let state = controller.update(0).state
    let guard = 0
    let sawDecel = false
    while (guard < 4000) {
      const next = controller.update(16)
      guard += 1
      if (next.state === 'WALK_RIGHT' || next.state === 'WALK_LEFT') {
        if (next.motion.vx !== 0 && Math.abs(next.motion.vx) < 100 && next.motion.distToRight < 36) sawDecel = true
      }
      if (next.state === 'TURN') {
        expect(next.motion.vx).toBe(0)
        expect(next.motion.x === 100 || next.motion.x === 900).toBe(true)
        break
      }
      state = next.state
    }
    expect(guard).toBeLessThan(4000)
    // 转身结束反向散步
    let after = controller.update(16)
    for (let i = 0; i < 60 && after.state === 'TURN'; i += 1) after = controller.update(16)
    expect(['WALK_LEFT', 'WALK_RIGHT']).toContain(after.state)
    expect(after.state === 'WALK_LEFT' ? after.facing === -1 : after.facing === 1).toBe(true)
    expect(sawDecel || state === 'IDLE').toBe(true)
  })

  it('帧动画使用独立时间累加器（与位移无关），支持逐帧时长、起始帧/总帧数与 6/8 帧闭环', () => {
    // 同样时间下速度/位移不同，帧序列必须完全一致
    const run = (speed: number) => {
      const controller = new XiaoxiAutonomyController({ x: 200, groundY: 760, bounds: BOUNDS, speedPxPerSec: speed, random: () => 0.9 })
      controller.update(0)
      let snap = controller.update(0)
      // random=0.9 → idle 4700ms
      for (let t = 0; t < 4700; t += 16) snap = controller.update(16)
      snap = controller.update(16)
      const keys: string[] = [snap.animation.frameKey]
      for (let i = 0; i < 60; i += 1) {
        snap = controller.update(10)
        if (keys[keys.length - 1] !== snap.animation.frameKey) keys.push(snap.animation.frameKey)
      }
      return keys
    }
    expect(run(60)).toEqual(run(100))

    // 6 帧 / 8 帧自定义闭环与 startFrame + frameCount 配置能力
    type AutonomyConfigMap = Record<XiaoxiAutonomyOutfit, Record<XiaoxiAutonomyAction, XiaoxiAnimationSequenceConfig>>
    const makeConfig = (frames: string[]): AutonomyConfigMap => {
      const base = resolveXiaoxiAnimationSequence('sport', 'idle').config
      const seq = (action: XiaoxiAnimationSequenceConfig['action'], list: string[], extra: Partial<XiaoxiAnimationSequenceConfig> = {}): XiaoxiAnimationSequenceConfig => ({
        ...base,
        action,
        frames: list,
        frameCount: list.length,
        startFrame: 0,
        frameMs: 100,
        loop: true,
        ...extra,
      })
      const sport: Record<XiaoxiAutonomyAction, XiaoxiAnimationSequenceConfig> = {
        idle: seq('idle', ['idle_1']),
        walkLeft: seq('walkLeft', frames, { frameMs: 100 }),
        walkRight: seq('walkRight', frames, { frameMs: 100 }),
        turnLeft: seq('turnLeft', ['turn_front'], { loop: false }),
        turnRight: seq('turnRight', ['turn_front'], { loop: false }),
        happy: seq('happy', ['idle_1'], { loop: false }),
        remind: seq('remind', ['idle_1'], { loop: false }),
        rest: seq('rest', ['idle_1']),
      }
      return {
        sport,
        training: { ...XIAOXI_AUTONOMY_ANIMATION_CONFIG.training },
        review: { ...XIAOXI_AUTONOMY_ANIMATION_CONFIG.review },
        rest: { ...XIAOXI_AUTONOMY_ANIMATION_CONFIG.rest },
      }
    }
    const six = makeConfig(['f1', 'f2', 'f3', 'f4', 'f5', 'f6'])
    const animator6 = new XiaoxiFrameAnimator('sport', six)
    animator6.setAction('sport', 'walkRight')
    const seen6: string[] = []
    for (let i = 0; i < 600; i += 1) {
      const s = animator6.tick(16)
      if (!seen6.length || seen6[seen6.length - 1] !== s.frameKey) seen6.push(s.frameKey)
    }
    expect(seen6.slice(0, 7)).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f1'])

    const eight = makeConfig(['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8'])
    const animator8 = new XiaoxiFrameAnimator('sport', eight)
    animator8.setAction('sport', 'walkLeft')
    const seen8: string[] = []
    for (let i = 0; i < 800; i += 1) {
      const s = animator8.tick(16)
      if (!seen8.length || seen8[seen8.length - 1] !== s.frameKey) seen8.push(s.frameKey)
    }
    expect(seen8.slice(0, 9)).toEqual(['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'g1'])

    // startFrame + frameCount 裁剪
    const trimmed = makeConfig(['f1', 'f2', 'f3', 'f4', 'f5', 'f6'])
    trimmed.sport.walkRight = { ...trimmed.sport.walkRight, startFrame: 2, frameCount: 3, frameMs: [80, 120, 160], loop: false }
    const a = new XiaoxiFrameAnimator('sport', trimmed)
    a.setAction('sport', 'walkRight')
    const snaps = [a.snapshot()]
    for (let i = 0; i < 30; i += 1) snaps.push(a.tick(16))
    const keys = [...new Set(snaps.map((s) => s.frameKey))]
    expect(keys).toEqual(['f3', 'f4', 'f5'])
    expect(a.snapshot().finished).toBe(true)
  })

  it('独立时间累加器与 dt 钳制：1000ms 单步只推进 50ms；暂停/拖拽不切帧', () => {
    const animator = new XiaoxiFrameAnimator('sport')
    animator.setAction('sport', 'walkRight')
    const before = animator.snapshot()
    const afterHuge = animator.tick(1000)
    expect(afterHuge.elapsedInFrameMs).toBe(50)
    expect(afterHuge.frameKey).toBe(before.frameKey)
    animator.setPaused(true)
    const frozen = animator.tick(500)
    expect(frozen.elapsedInFrameMs).toBe(afterHuge.elapsedInFrameMs)
    expect(frozen.frameKey).toBe(afterHuge.frameKey)
  })

  it('转向防抖：速度方向持续一致 ≥150ms 或到达边缘才允许转向', () => {
    const gate = new XiaoxiDirectionGate()
    gate.feed(1, 50)
    gate.feed(1, 50)
    expect(gate.allowsTurn()).toBe(false)
    gate.feed(1, 50)
    expect(gate.allowsTurn()).toBe(true)
    gate.feed(-1, 30)
    expect(gate.consistentMs).toBe(0)
    expect(gate.allowsTurn()).toBe(false)
    expect(gate.allowsTurn(true)).toBe(true)

    const fsm = new XiaoxiBehaviorStateMachine({ random: () => 0 })
    for (let i = 0; i < 40; i += 1) fsm.tick(50)
    expect(fsm.state).toBe('WALK_LEFT')
    expect(fsm.requestDirection(1, gate)).toBeNull()
    gate.reset()
    for (let i = 0; i < 3; i += 1) gate.feed(1, 50)
    const ev = fsm.requestDirection(1, gate)
    expect(ev).toEqual({ type: 'enterTurn', direction: 1 })
    expect(fsm.state).toBe('TURN')
  })

  it('拖拽立即进入 DRAG、冻结步频只更新位置；松手先回 IDLE 并平滑吸附地面线', () => {
    const controller = new XiaoxiAutonomyController({ x: 300, groundY: 760, bounds: BOUNDS, random: () => 0 })
    controller.update(0)
    for (let i = 0; i < 130; i += 1) controller.update(16)
    controller.update(1000)
    const walking = controller.update(16)
    expect(walking.state).toBe('WALK_LEFT')
    const frameBeforeDrag = walking.animation.frameKey
    const elapsedBeforeDrag = walking.animation.elapsedInFrameMs

    controller.startDrag(500, 300)
    const drag1 = controller.update(100)
    expect(drag1.state).toBe('DRAG')
    expect(drag1.motion.x).toBe(500)
    expect(drag1.motion.y).toBe(300)
    expect(drag1.animation.frameKey).toBe(frameBeforeDrag)
    expect(drag1.animation.elapsedInFrameMs).toBe(elapsedBeforeDrag)
    controller.moveDrag(620, 240)
    const drag2 = controller.update(100)
    expect(drag2.motion.x).toBe(620)
    expect(drag2.state).toBe('DRAG')

    controller.endDrag()
    const released = controller.update(0)
    expect(released.state).toBe('IDLE')
    expect(released.motion.x).toBe(620)
    expect(released.motion.y).toBe(240)
    let settling = controller.update(50)
    expect(settling.motion.settlingGround).toBe(true)
    expect(settling.motion.y).toBeGreaterThan(240)
    expect(settling.motion.y).toBeLessThan(760)
    for (let i = 0; i < 10 && settling.motion.settlingGround; i += 1) settling = controller.update(50)
    expect(settling.motion.y).toBe(760)
    expect(settling.motion.settlingGround).toBe(false)
  })

  it('交互暂停巡逻且冻结动画，关闭后回 IDLE；休息态保持 REST 不位移', () => {
    const controller = new XiaoxiAutonomyController({ x: 300, groundY: 760, bounds: BOUNDS, random: () => 0 })
    controller.update(0)
    for (let i = 0; i < 130; i += 1) controller.update(16)
    const walking = controller.update(16)
    const x = walking.motion.x
    controller.setInteraction(true)
    const paused = advance(controller, 2000)
    expect(paused.state).toBe('INTERACT')
    expect(paused.motion.x).toBe(x)
    expect(paused.animation.paused).toBe(true)
    controller.setInteraction(false)
    expect(controller.update(0).state).toBe('IDLE')

    controller.setRest(true)
    const rest = advance(controller, 500)
    expect(rest.state).toBe('REST')
    expect(rest.animation.action).toBe('rest')
    expect(rest.motion.vx).toBe(0)
    controller.setRest(false)
    expect(controller.update(0).state).toBe('IDLE')
  })

  it('朝向以帧烘焙朝向为准、禁止二次镜像；缺转身帧回退同穿搭 idle 正面帧，绝不跨穿搭', () => {
    expect(resolveXiaoxiFrameBakedFacing('walk_l_2')).toBe('left')
    expect(resolveXiaoxiFrameBakedFacing('turn_r')).toBe('right')
    // 5 帧转身逐帧烘焙朝向优先于动作级预设（turnRight 预设 bakedFacing='right'，但 turn_l2r_1 实为左正侧）
    expect(resolveXiaoxiFrameBakedFacing('turn_l2r_1', XIAOXI_AUTONOMY_ANIMATION_CONFIG.sport.turnRight)).toBe('left')
    expect(resolveXiaoxiFrameBakedFacing('turn_l2r_3', XIAOXI_AUTONOMY_ANIMATION_CONFIG.sport.turnRight)).toBe('front')
    expect(resolveXiaoxiFrameBakedFacing('turn_l2r_4', XIAOXI_AUTONOMY_ANIMATION_CONFIG.sport.turnRight)).toBe('right')
    expect(resolveXiaoxiRenderMirror({ targetDirection: -1, frameKey: 'walk_l_2' })).toBe(false)
    expect(resolveXiaoxiRenderMirror({ targetDirection: 1, frameKey: 'turn_r2l_1' })).toBe(false)
    expect(resolveXiaoxiRenderMirror({
      targetDirection: 1,
      frameKey: 'turn_r2l_4',
      config: XIAOXI_AUTONOMY_ANIMATION_CONFIG.sport.turnLeft,
    })).toBe(false)
    // 仅无烘焙朝向的旧素材允许单次镜像
    expect(resolveXiaoxiRenderMirror({ targetDirection: -1, frameKey: 'legacy_walk', legacyAssetFacing: 'right' })).toBe(true)

    const trainingRemind = resolveXiaoxiAnimationSequence('training', 'remind')
    expect(trainingRemind.fallback).toBe(false)
    expect(trainingRemind.config.outfit).toBe('training')
    expect(trainingRemind.frames).toHaveLength(8)
    expect(trainingRemind.config.sheetUrl).toContain('remind_training_8f.png')

    // 构造缺 turn 帧配置：应回退当前穿搭 idle 正面帧，且 outfit 不变
    const base = resolveXiaoxiAnimationSequence('review', 'idle').config
    const noTurn: Record<XiaoxiAutonomyOutfit, Partial<Record<XiaoxiAutonomyAction, XiaoxiAnimationSequenceConfig>>> = {
      sport: { idle: { ...base, outfit: 'sport' }, remind: { ...base, action: 'remind', outfit: 'sport', frames: [], frameCount: 0, assetStatus: 'pending' } },
      training: { idle: { ...base, outfit: 'training' } },
      review: {
        idle: { ...base, outfit: 'review', frames: ['idle_1', 'idle_2', 'idle_3', 'idle_4'] },
        turnLeft: { ...base, action: 'turnLeft', outfit: 'review', frames: [], frameCount: 0, assetStatus: 'pending' },
      },
      rest: { idle: { ...base, outfit: 'rest' } },
    }
    const resolved = resolveXiaoxiAnimationSequence('review', 'turnLeft', noTurn as never)
    expect(resolved.fallback).toBe(true)
    expect(resolved.config.outfit).toBe('review')
    expect(resolved.frames).toEqual(['idle_1'])
    expect(resolved.frameCount).toBe(1)
    expect(resolved.config.sheetUrl).toContain('review')

    const animator = new XiaoxiFrameAnimator('review', noTurn as never)
    const snap = animator.setAction('review', 'turnLeft')
    expect(snap.fallback).toBe(true)
    expect(snap.frameKey).toBe('idle_1')
    expect(snap.outfit).toBe('review')
    expect(snap.sheetUrl).toContain('review')
  })

  it('五帧转身期间逐帧 baker 朝向变化但 frameMirror 恒为 false（不叠加二次镜像）', () => {
    // 从轨道中段起步朝右走，抵达右边界后进入 5 帧右转左（turn_r2l_1..5）。
    const controller = new XiaoxiAutonomyController({ x: 500, groundY: 760, bounds: BOUNDS, random: () => 0.9 })
    controller.update(0)
    let snap = advance(controller, 4700 + 16) // IDLE 4700ms 后起步朝右（非贴边，不会收敛方向）
    expect(snap.state).toBe('WALK_RIGHT')
    let waited = 0
    while (snap.state === 'WALK_RIGHT' && waited < 6000) {
      snap = controller.update(16)
      waited += 16
    }
    expect(snap.state).toBe('TURN')
    const facings: string[] = []
    const frames: string[] = []
    snap = controller.update(0)
    expect(snap.state).toBe('TURN')
    for (let i = 0; i < 60 && snap.state === 'TURN'; i += 1) {
      expect(snap.frameMirror).toBe(false)
      if (!frames.includes(snap.animation.frameKey)) frames.push(snap.animation.frameKey)
      if (snap.frameFacing) facings.push(snap.frameFacing)
      snap = controller.update(16)
    }
    expect(snap.state).toBe('WALK_LEFT')
    expect(frames[0]).toBe('turn_r2l_1')
    expect(frames.includes('turn_r2l_4')).toBe(true)
    // 右转左逐帧烘焙朝向：right…front…left；仍不触发镜像。
    expect(facings[0]).toBe('right')
    expect(facings.includes('front')).toBe(true)
    expect(facings[facings.length - 1]).toBe('left')
    expect(snap.frameMirror).toBe(false)
  })

  it('落点越界会钳入轨道；贴边起步直接朝轨道内侧走，不朝轨道外迈步或原地闪烁转身', () => {
    const controller = new XiaoxiAutonomyController({ x: 950, groundY: 760, bounds: BOUNDS, random: () => 0.9 })
    expect(controller.positionX).toBe(900)
    controller.startDrag(950, 700)
    // 拖拽过程跟随指针（允许出界）；松手后落点 x 钳入安全轨道。
    expect(controller.positionX).toBe(950)
    controller.endDrag(950, 700, { snapToGround: true })
    expect(controller.positionX).toBe(900)

    // random=0.9 本会选朝右（+1），但 x 已在右缘 maxX：直接收敛为朝轨道内侧 WALK_LEFT，
    // 避免朝墙起步立即触发 TURN 造成闪烁/抖动，也绝不越过 900 继续向右。
    const beforeWalk = advance(controller, XIAOXI_AUTONOMY_RULES.idleWaitMinMs + 2699)
    expect(beforeWalk.state).toBe('IDLE')
    const atEdge = controller.update(16)
    expect(atEdge.state).toBe('WALK_LEFT')
    expect(atEdge.facing).toBe(-1)
    expect(atEdge.motion.x).toBeLessThanOrEqual(900)
    expect(atEdge.motion.vx).toBeLessThanOrEqual(0)

    // 持续向左散步：x 只减不增且不越出左边界。
    const after = advance(controller, 500)
    expect(after.state).toBe('WALK_LEFT')
    expect(after.motion.x).toBeLessThan(atEdge.motion.x)
    expect(after.motion.x).toBeGreaterThanOrEqual(100)
  })

  it('起步/停步复用 turn_* 半程 3 帧过渡：正面→3/4 侧→侧身与侧身→3/4 侧→正面，约 420ms 后自动切回 walk/idle', () => {
    const controller = new XiaoxiAutonomyController({ x: 500, groundY: 760, bounds: BOUNDS, random: () => 0 })
    controller.update(0)
    // IDLE 2000ms 后 random=0 选择朝左；起步过渡为 turn_r2l_3..5（正面 → 3/4 左 → 左）。
    let snap = advance(controller, 2016)
    expect(snap.state).toBe('WALK_LEFT')
    expect(snap.animation.action).toBe('turnLeft')
    expect(snap.animation.frameKey).toBe('turn_r2l_3')
    snap = advance(controller, 120)
    expect(snap.animation.frameKey).toBe('turn_r2l_4')
    snap = advance(controller, 140)
    expect(snap.animation.frameKey).toBe('turn_r2l_5')
    snap = advance(controller, 160)
    expect(snap.animation.action).toBe('walkLeft')
    expect(snap.animation.frameKey).toMatch(/^walk_l_[1-4]$/)

    // 散步结束自动播停步过渡（朝左行走结束 → turn_l2r_1..3：左 → 3/4 左 → 正面），再回 idle。
    let stopSnap = snap
    for (let i = 0; i < 220 && stopSnap.state !== 'IDLE'; i += 1) stopSnap = controller.update(16)
    expect(stopSnap.state).toBe('IDLE')
    expect(stopSnap.animation.action).toBe('turnRight')
    const stopFrames: string[] = []
    for (let i = 0; i < 32; i += 1) {
      if (!stopFrames.includes(stopSnap.animation.frameKey)) stopFrames.push(stopSnap.animation.frameKey)
      stopSnap = controller.update(16)
    }
    expect(stopFrames.slice(0, 3)).toEqual(['turn_l2r_1', 'turn_l2r_2', 'turn_l2r_3'])
    expect(stopSnap.animation.action).toBe('idle')
  })

  it('起步半程转身原地播放不位移，且每帧外部状态同步不会截断停步转身过渡', () => {
    const controller = new XiaoxiAutonomyController({ x: 500, groundY: 760, bounds: BOUNDS, random: () => 0 })
    controller.setOutfit('study')
    controller.update(0)
    const syncExternal = () => {
      // 模拟 useMascotPet.frame() 每帧 applyExternalState()：重复 false 与同穿搭同步必须幂等。
      controller.setRest(false)
      controller.setInteraction(false)
      controller.setOutfit('study')
    }
    let snap = advance(controller, 2016)
    expect(snap.state).toBe('WALK_LEFT')
    expect(snap.animation.action).toBe('turnLeft')
    expect(snap.animation.frameKey).toBe('turn_r2l_3')
    expect(snap.motion.x).toBe(500)

    // 整个起步半程转身（3 帧共约 420ms）原地展示帧图：x/vx 始终为 0 位移，步序完整不跳帧。
    const startFrames: string[] = []
    let walkStartX: number | null = null
    for (let i = 0; i < 60; i += 1) {
      syncExternal()
      snap = controller.update(16)
      if (snap.animation.action === 'turnLeft') {
        if (!startFrames.includes(snap.animation.frameKey)) startFrames.push(snap.animation.frameKey)
        expect(snap.motion.x).toBe(500)
        expect(snap.motion.vx).toBe(0)
      } else if (snap.animation.action === 'walkLeft') {
        walkStartX = snap.motion.x
        break
      }
    }
    expect(startFrames).toEqual(['turn_r2l_3', 'turn_r2l_4', 'turn_r2l_5'])
    expect(walkStartX).not.toBeNull()
    expect(walkStartX!).toBeLessThan(500)

    // 散步到点 → 停步半程转身：每帧同步 setRest(false)/setInteraction(false)/setOutfit('study') 仍完整播放 3 帧再回 idle。
    let stopSnap = snap
    for (let i = 0; i < 420 && stopSnap.state !== 'IDLE'; i += 1) {
      syncExternal()
      stopSnap = controller.update(16)
    }
    expect(stopSnap.state).toBe('IDLE')
    expect(stopSnap.animation.action).toBe('turnRight')
    const stopFrames: string[] = []
    for (let i = 0; i < 34; i += 1) {
      if (!stopFrames.includes(stopSnap.animation.frameKey)) stopFrames.push(stopSnap.animation.frameKey)
      syncExternal()
      stopSnap = controller.update(16)
    }
    expect(stopFrames.slice(0, 3)).toEqual(['turn_l2r_1', 'turn_l2r_2', 'turn_l2r_3'])
    expect(stopSnap.animation.action).toBe('idle')
    expect(stopSnap.animation.frameKey).toBe('idle_1')
  })

  it('统一状态归类覆盖 IDLE/WALK_LEFT/WALK_RIGHT/TURN/DRAG/INTERACT/REST', () => {
    expect(XiaoxiAutonomyController.classify({})).toBe(XIAOXI_AUTONOMY_STATES.IDLE)
    expect(XiaoxiAutonomyController.classify({ walking: true, direction: -1 })).toBe(XIAOXI_AUTONOMY_STATES.WALK_LEFT)
    expect(XiaoxiAutonomyController.classify({ walking: true, direction: 1 })).toBe(XIAOXI_AUTONOMY_STATES.WALK_RIGHT)
    expect(XiaoxiAutonomyController.classify({ turning: true })).toBe(XIAOXI_AUTONOMY_STATES.TURN)
    expect(XiaoxiAutonomyController.classify({ dragging: true, interacting: true, resting: true })).toBe(XIAOXI_AUTONOMY_STATES.DRAG)
    expect(XiaoxiAutonomyController.classify({ interacting: true, resting: true })).toBe(XIAOXI_AUTONOMY_STATES.INTERACT)
    expect(XiaoxiAutonomyController.classify({ resting: true })).toBe(XIAOXI_AUTONOMY_STATES.REST)
    for (const outfit of OUTFITS) {
      expect(resolveXiaoxiAnimationSequence(outfit, 'idle').frames.length).toBeGreaterThan(0)
    }
  })
})

it.each(OUTFITS)('%s 睡眠只循环熟睡帧，不重复入睡或回退到其他穿搭', outfit => {
  const animator = new XiaoxiFrameAnimator(outfit)
  animator.setAction(outfit, 'rest')
  const seq = resolveXiaoxiAnimationSequence(outfit, 'rest')
  expect(seq.fallback).toBe(false)
  const seen = new Set<string>()
  for (let i = 0; i < 400; i++) {
    const frame = animator.tick(50).frameKey
    if (i >= 200) seen.add(frame)
  }
  expect([...seen].sort()).toEqual(seq.frames.slice(seq.config.loopStart).sort())
  expect(seen.size).toBeGreaterThan(1)
  expect(seen.has('sleep_1')).toBe(false)
})
