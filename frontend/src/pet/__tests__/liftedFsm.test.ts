import { describe, expect, it } from 'vitest'
import timeline from '@/pet/pet_timeline_v5.json'
import {
  PetAnimationFSM,
  type PetTimelineConfig,
} from '@/pet/PetAnimationFSM'
import {
  XIAO_XI_OUTFIT_LIFTED_FRAME_KEYS,
  resolveXiaoXiOutfitLiftedState,
} from '@/config/xiaoxiOutfits'

const config = timeline as PetTimelineConfig

function createLiftedFsm() {
  const fsm = new PetAnimationFSM(config, { initialX: 200, initialY: 300, groundY: 600, boundsWidth: 1200 })
  fsm.externalDriver = true
  fsm.startLift(250, 220)
  return fsm
}

function advance(fsm: PetAnimationFSM, totalMs: number, stepMs = 50) {
  let remaining = totalMs
  while (remaining > 0) {
    const dt = Math.min(stepMs, remaining)
    fsm.update(dt)
    remaining -= dt
  }
  return fsm.getSnapshot()
}

describe('PetAnimationFSM lifted 拎起悬空状态机', () => {
  it('时间线包含 lifted 状态（优先级 92、不可打断、4 帧），并新增 lift_and_drop 落地链', () => {
    expect(config.states.lifted).toBeTruthy()
    expect(config.states.lifted.priority).toBe(92)
    expect(config.states.lifted.interruptible).toBe(false)
    expect(config.states.lifted.frames).toEqual([...XIAO_XI_OUTFIT_LIFTED_FRAME_KEYS])
    expect(config.interactions.drag_and_drop).toEqual(['grabbed', 'falling', 'impact_fall', 'recover'])
    expect(config.interactions.lift_and_drop).toEqual(['lifted', 'falling', 'impact_fall', 'recover', 'idle'])
  })

  it('进入 lifted：先播第 0 帧 120ms（惊讶抓起），再按水平速度切 1/2/3 帧，动作锁拒绝 walk/bump 抢占', () => {
    const fsm = createLiftedFsm()
    let snap = fsm.getSnapshot()
    expect(snap.state).toBe('lifted')
    expect(snap.liftLocked).toBe(true)
    expect(fsm.liftActionLock).toBe(true)
    expect(snap.liftFrameKey).toBe('lifted_1')
    expect(snap.liftPhase).toBe('grab')
    expect(snap.frameIndex).toBe(0)
    expect([snap.x, snap.y]).toEqual([250, 220])

    // 抓取瞬间 120ms 内固定 lifted_1（即便速度很大）
    fsm.setLiftVelocity(1800)
    snap = advance(fsm, 100)
    expect(snap.liftFrameKey).toBe('lifted_1')
    expect(snap.liftPhase).toBe('grab')
    // 越过 120ms 抓取窗口：速度归零后进入 lifted_4（闭眼悬停）
    fsm.setLiftVelocity(0)
    snap = advance(fsm, 30)
    expect(snap.liftFrameKey).toBe('lifted_4')
    expect(snap.liftPhase).toBe('hover')

    // 动作锁：walk / run / bump 等任何非 lifted / falling 状态请求全部拒绝
    for (const state of ['idle', 'walk', 'run', 'grabbed', 'greet_chat', 'emotions_happy'] as const) {
      expect(fsm.requestState(state), `requestState(${state})`).toBe(false)
      expect(fsm.getSnapshot().state).toBe('lifted')
      expect(fsm.getSnapshot().liftLocked).toBe(true)
    }

    // 过了 120ms 抓取窗口后：向右快速拖 → lifted_3（右晃）
    fsm.setLiftVelocity(360)
    snap = fsm.getSnapshot()
    expect(snap.liftFrameKey).toBe('lifted_3')
    expect(snap.liftPhase).toBe('right')
    expect(snap.frameIndex).toBe(2)

    // 向左快速拖 → lifted_2（左晃）
    fsm.setLiftVelocity(-360)
    snap = fsm.getSnapshot()
    expect(snap.liftFrameKey).toBe('lifted_2')
    expect(snap.liftPhase).toBe('left')
    expect(snap.frameIndex).toBe(1)

    // 停住/慢速：速度在 update 中衰减到阈值内 → lifted_4（闭眼乖巧悬停）
    snap = advance(fsm, 250)
    expect(snap.liftFrameKey).toBe('lifted_4')
    expect(snap.liftPhase).toBe('hover')
    expect(snap.frameIndex).toBe(3)
    expect(fsm.liftActionLock).toBe(true)
  })

  it('指针层 liftFrameKey 可同步到 FSM（保持与可见渲染层同帧），非法键忽略', () => {
    const fsm = createLiftedFsm()
    advance(fsm, 150)
    for (const key of XIAO_XI_OUTFIT_LIFTED_FRAME_KEYS) {
      fsm.setLiftFrameKey(key)
      const snap = fsm.getSnapshot()
      expect(snap.liftFrameKey).toBe(key)
      expect(snap.frameIndex).toBe(Number(key.slice(-1)) - 1)
    }
    fsm.setLiftFrameKey('idle_1')
    expect(fsm.getSnapshot().liftFrameKey).toBe('lifted_4')
    // 与纯函数决策同源：任何时刻 FSM 帧与 resolveXiaoXiOutfitLiftedState 一致
    const snap = advance(fsm, 140)
    expect(snap.liftFrameKey).toBe(resolveXiaoXiOutfitLiftedState({
      elapsedMs: snap.liftElapsedMs,
      vx: snap.liftVx,
    }).frameKey)
  })

  it('松手高于地面基线：进入 falling 由重力平滑落回 groundY（不瞬移），触地后经 impact_fall → recover → idle', () => {
    const fsm = createLiftedFsm()
    advance(fsm, 200)
    fsm.releaseLift()
    let snap = fsm.getSnapshot()
    expect(snap.state).toBe('falling')
    expect(snap.liftLocked).toBe(false)
    expect(fsm.liftActionLock).toBe(false)
    expect(snap.liftPhase).toBe('falling')
    expect(snap.liftFrameKey).toBe('lifted_1')

    // 第一小步不瞬移到地面：按重力 980px/s² 加速下落
    const startY = snap.y
    snap = fsm.update(50)
    expect(snap.state).toBe('falling')
    expect(snap.y).toBeGreaterThan(startY)
    expect(snap.y).toBeLessThan(600)
    expect(snap.vy).toBeGreaterThan(0)

    // 持续更新直到落地；中间过程 y 单调增加、不越过地面
    let guard = 0
    let prevY = snap.y
    while (fsm.getSnapshot().state === 'falling' && guard < 200) {
      snap = fsm.update(50)
      expect(snap.y).toBeGreaterThanOrEqual(prevY - 1e-6)
      expect(snap.y).toBeLessThanOrEqual(600 + 1e-6)
      prevY = snap.y
      guard += 1
    }
    snap = fsm.getSnapshot()
    expect(snap.state).toBe('impact_fall')
    expect(snap.y).toBe(600)

    // impact_fall(1200ms) → recover(800ms) → idle
    snap = advance(fsm, 1300)
    expect(snap.state).toBe('recover')
    snap = advance(fsm, 900)
    expect(snap.state).toBe('idle')
  })

  it('releaseLift 时已在地面基线：直接回到 idle，不进入 falling', () => {
    const fsm = new PetAnimationFSM(config, { initialX: 200, initialY: 600, groundY: 600, boundsWidth: 1200 })
    fsm.externalDriver = true
    fsm.startLift(250, 600)
    expect(fsm.getSnapshot().state).toBe('lifted')
    fsm.releaseLift()
    const snap = fsm.getSnapshot()
    expect(snap.state).toBe('idle')
    expect(snap.liftLocked).toBe(false)
    expect(snap.y).toBe(600)
  })

  it('lifted 期间 follow 跟随位置但不重置帧进度与动作锁', () => {
    const fsm = createLiftedFsm()
    advance(fsm, 180)
    fsm.setLiftVelocity(500)
    const before = fsm.getSnapshot()
    expect(before.liftFrameKey).toBe('lifted_3')
    fsm.follow(320, 180, -1, 16)
    const after = fsm.getSnapshot()
    expect(after.state).toBe('lifted')
    expect([after.x, after.y]).toEqual([320, 180])
    expect(after.facing).toBe(-1)
    expect(after.liftFrameKey).toBe(before.liftFrameKey)
    expect(after.liftLocked).toBe(true)
    expect(after.liftElapsedMs).toBeGreaterThanOrEqual(before.liftElapsedMs - 1e-6)
  })
})
