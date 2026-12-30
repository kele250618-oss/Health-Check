import { describe, expect, it } from 'vitest'
import {
  PET_DT_MAX_SECONDS,
  PET_PATROL_STATES,
  PET_PATROL_WALK_FRAME_MAX_MS,
  PET_PATROL_WALK_FRAME_MIN_MS,
  PET_PATROL_WALK_FRAME_MS,
  PetAnimationFSM,
  PetPatrolStateMachine,
  clampPetDeltaMs,
  clampPetDeltaSeconds,
  clampPetPatrolWalkFrameMs,
  isPetPatrolBumpTurnState,
  isPetPatrolWalkState,
  petPatrolBumpTurnStateForKind,
  petPatrolStateForFacing,
  type PetTimelineConfig,
} from '@/pet/PetAnimationFSM'
import timeline from '@/pet/pet_timeline_v5.json'

describe('散步防抽搐/防重影：PetAnimationFSM 状态机与 dt 钳制', () => {
  it('dt 上限统一为 0.05s（50ms）：大间隔不会一次性跨多帧/瞬移', () => {
    expect(PET_DT_MAX_SECONDS).toBe(0.05)
    expect(clampPetDeltaMs(1000)).toBe(50)
    expect(clampPetDeltaMs(50)).toBe(50)
    expect(clampPetDeltaMs(16.7)).toBeCloseTo(16.7, 6)
    expect(clampPetDeltaMs(Number.NaN)).toBe(0)
    expect(clampPetDeltaMs(-10)).toBe(0)
    expect(clampPetDeltaSeconds(5)).toBe(0.05)
    expect(clampPetDeltaSeconds(0.016)).toBeCloseTo(0.016, 6)
    expect(clampPetDeltaSeconds(Number.POSITIVE_INFINITY)).toBe(0)

    const fsm = new PetAnimationFSM(timeline as PetTimelineConfig, {
      groundY: 700, boundsWidth: 1000, initialX: 200, initialY: 700,
    })
    expect(fsm.requestState('walk')).toBe(true)
    const afterOneBigFrame = fsm.update(1000)
    // 单次 update 只推进 50ms：stateElapsedMs 不可能是 1000，帧索引最多到 0（8fps=125ms/帧）。
    expect(afterOneBigFrame.stateElapsedMs).toBe(50)
    expect(afterOneBigFrame.frameIndex).toBe(0)
    expect(afterOneBigFrame.x).toBeLessThan(210)
  })

  it('普通散步与碰边转身是互斥状态：WALK_* 不含 bump/turn，BUMP_TURN_* 不含 walk', () => {
    expect(isPetPatrolWalkState(PET_PATROL_STATES.WALK_LEFT)).toBe(true)
    expect(isPetPatrolWalkState(PET_PATROL_STATES.WALK_RIGHT)).toBe(true)
    expect(isPetPatrolWalkState(PET_PATROL_STATES.BUMP_TURN_LEFT)).toBe(false)
    expect(isPetPatrolBumpTurnState(PET_PATROL_STATES.BUMP_TURN_LEFT)).toBe(true)
    expect(isPetPatrolBumpTurnState(PET_PATROL_STATES.BUMP_TURN_RIGHT)).toBe(true)
    expect(isPetPatrolBumpTurnState(PET_PATROL_STATES.WALK_RIGHT)).toBe(false)
    expect(petPatrolStateForFacing(1)).toBe(PET_PATROL_STATES.WALK_RIGHT)
    expect(petPatrolStateForFacing(-1)).toBe(PET_PATROL_STATES.WALK_LEFT)
    // 按碰哪侧边界命名：右边界 → BUMP_TURN_RIGHT（bump_r_* → turn_l）；左边界 → BUMP_TURN_LEFT。
    expect(petPatrolBumpTurnStateForKind('rightToLeft')).toBe(PET_PATROL_STATES.BUMP_TURN_RIGHT)
    expect(petPatrolBumpTurnStateForKind('leftToRight')).toBe(PET_PATROL_STATES.BUMP_TURN_LEFT)
  })

  it('散步帧时钟：默认 120ms/帧、3 帧循环、状态切换 elapsed=0/frameIndex=0、帧间隔可配置并限幅', () => {
    expect(PET_PATROL_WALK_FRAME_MS).toBe(120)
    expect(PET_PATROL_WALK_FRAME_MIN_MS).toBe(80)
    expect(PET_PATROL_WALK_FRAME_MAX_MS).toBe(200)
    expect(clampPetPatrolWalkFrameMs(120)).toBe(120)
    expect(clampPetPatrolWalkFrameMs(10)).toBe(80)
    expect(clampPetPatrolWalkFrameMs(999)).toBe(200)
    expect(clampPetPatrolWalkFrameMs(Number.NaN)).toBe(120)

    const clock = new PetPatrolStateMachine()
    expect(clock.state).toBe(PET_PATROL_STATES.IDLE)
    expect(clock.frameMs).toBe(120)
    clock.enter(PET_PATROL_STATES.WALK_RIGHT)
    expect(clock.elapsedMs).toBe(0)
    expect(clock.frameIndex).toBe(0)
    // dt 每次 50ms（最大钳制）：0/50/100ms 仍第 0 帧；150/200ms 第 1 帧；250/300/350ms 第 2 帧；400ms 回到第 0 帧。
    const expected = [0, 0, 0, 1, 1, 2, 2, 2, 0]
    for (let i = 0; i < expected.length; i += 1) {
      expect(clock.advanceWalk(i === 0 ? 0 : 50, 3).frameIndex, `step ${i}`).toBe(expected[i])
    }
    expect(clock.elapsedMs).toBe(400)
    // 大间隔被钳制为 50ms：从 1000ms 只累加 50ms，不会一次跨到第 1 帧。
    clock.reset()
    const big = clock.advanceWalk(1000, 3)
    expect(big.elapsedMs).toBe(50)
    expect(big.frameIndex).toBe(0)

    // 状态切换必须归零（WALK_RIGHT → BUMP_TURN_RIGHT → WALK_LEFT）。
    for (let i = 0; i < 5; i += 1) clock.advanceWalk(50, 3) // 50+5×50 = 300ms → 第 2 帧
    expect(clock.elapsedMs).toBe(300)
    expect(clock.frameIndex).toBe(2)
    clock.enter(PET_PATROL_STATES.BUMP_TURN_RIGHT)
    expect(clock.elapsedMs).toBe(0)
    expect(clock.frameIndex).toBe(0)
    clock.advanceWalk(500, 3)
    expect(clock.frameIndex).toBe(0) // 转身状态不推进散步帧
    clock.enter(PET_PATROL_STATES.WALK_LEFT)
    expect(clock.elapsedMs).toBe(0)
    expect(clock.frameIndex).toBe(0)

    // 可配置帧间隔：显式 160ms 时 150ms 仍第 0 帧，200ms 第 1 帧。
    const custom = new PetPatrolStateMachine({ walkFrameMs: 160 })
    custom.enter(PET_PATROL_STATES.WALK_LEFT)
    custom.advanceWalk(50, 3)
    custom.advanceWalk(50, 3)
    custom.advanceWalk(50, 3)
    expect(custom.frameIndex).toBe(0)
    expect(custom.advanceWalk(50, 3).frameIndex).toBe(1)
    custom.setWalkFrameMs(5)
    expect(custom.frameMs).toBe(80)
    custom.setWalkFrameMs(5000)
    expect(custom.frameMs).toBe(200)
  })
})
