import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  PET_PATROL_STATES,
  XIAOXI_PATROL_BAKED_FACING,
  XIAOXI_PATROL_FRAME_CONFIG,
  XIAOXI_PATROL_FRAME_KEYS,
  XIAOXI_PATROL_SEQUENCE,
  isXiaoXiPatrolBumpTurnFrameKey,
  isXiaoXiPatrolWalkFrameKey,
  resolveXiaoXiPatrolDraw,
  xiaoXiPatrolAnchorOffsetX,
  xiaoXiPatrolBakedFacing,
  xiaoXiPatrolBumpTurnStateForKind,
  xiaoXiPatrolStateForFacing,
  xiaoXiPatrolStateFrameKeys,
  type PetPatrolStateId,
  type XiaoxiPatrolFrameKey,
} from '@/config/xiaoxiPatrol'

const EXPECTED: Record<XiaoxiPatrolFrameKey, 'left' | 'right' | 'front'> = {
  walk_r_1: 'right',
  walk_r_2: 'right',
  walk_r_3: 'right',
  walk_l_1: 'left',
  walk_l_2: 'left',
  walk_l_3: 'left',
  bump_r_brake: 'right',
  bump_r_pivot: 'right',
  bump_l_brake: 'left',
  bump_l_pivot: 'left',
  turn_front: 'front',
  turn_l: 'left',
  turn_r: 'right',
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('xiaoxiPatrol 原生帧预烘焙朝向（方案 B 唯一事实源）', () => {
  it('13 张 PNG 的 bakedFacing 与像素核验结果一致，无缺漏', () => {
    expect(Object.keys(XIAOXI_PATROL_BAKED_FACING).sort()).toEqual([...XIAOXI_PATROL_FRAME_KEYS].sort())
    for (const key of XIAOXI_PATROL_FRAME_KEYS) {
      expect(XIAOXI_PATROL_BAKED_FACING[key], key).toBe(EXPECTED[key])
      expect(xiaoXiPatrolBakedFacing(key), key).toBe(EXPECTED[key])
    }
    expect(xiaoXiPatrolBakedFacing('idle')).toBeNull()
    expect(xiaoXiPatrolBakedFacing(null)).toBeNull()
  })

  it('原生巡逻帧在任意逻辑朝向下都不得再镜像（mirror 恒为 false）', () => {
    for (const key of XIAOXI_PATROL_FRAME_KEYS) {
      for (const facing of ['left', 'right'] as const) {
        const draw = resolveXiaoXiPatrolDraw(key, true, facing)
        expect(draw.pose, `${key}/${facing}`).toBe(key)
        expect(draw.nativePatrol, `${key}/${facing}`).toBe(true)
        expect(draw.mirror, `${key}/${facing}`).toBe(false)
      }
    }
  })

  it('帧配置统一携带可选 anchorOffsetX（±2~6px 内），转身衔接连续且非巡逻帧回退 0', () => {
    expect(Object.keys(XIAOXI_PATROL_FRAME_CONFIG).sort()).toEqual([...XIAOXI_PATROL_FRAME_KEYS].sort())
    for (const key of XIAOXI_PATROL_FRAME_KEYS) {
      const cfg = XIAOXI_PATROL_FRAME_CONFIG[key]
      expect(cfg.bakedFacing, key).toBe(XIAOXI_PATROL_BAKED_FACING[key])
      const offset = xiaoXiPatrolAnchorOffsetX(key)
      expect(Number.isFinite(offset), key).toBe(true)
      expect(Math.abs(offset), key).toBeLessThanOrEqual(6)
    }
    // 纯侧身→bump→turn_front→反向 walk 的重心补偿衔接：相邻阶段差值受控（无 ±5px 以上突变）
    expect(xiaoXiPatrolAnchorOffsetX('turn_l')).toBeGreaterThan(2)
    expect(Math.abs(xiaoXiPatrolAnchorOffsetX('walk_l_1') - xiaoXiPatrolAnchorOffsetX('turn_l'))).toBeLessThan(1)
    expect(xiaoXiPatrolAnchorOffsetX('turn_r')).toBeLessThan(0)
    expect(Math.abs(xiaoXiPatrolAnchorOffsetX('walk_r_1') - xiaoXiPatrolAnchorOffsetX('turn_r'))).toBeLessThan(2)
    expect(xiaoXiPatrolAnchorOffsetX('bump_l_pivot')).toBeGreaterThan(3)
    expect(xiaoXiPatrolAnchorOffsetX('bump_r_pivot')).toBeLessThan(-1.5)
    expect(Math.abs(xiaoXiPatrolAnchorOffsetX('turn_front'))).toBeLessThanOrEqual(1.5)
    expect(xiaoXiPatrolAnchorOffsetX('walk_l_2')).toBeGreaterThan(2)
    expect(xiaoXiPatrolAnchorOffsetX('walk_r_2')).toBeLessThan(0)
    expect(xiaoXiPatrolAnchorOffsetX('idle')).toBe(0)
    expect(xiaoXiPatrolAnchorOffsetX(null)).toBe(0)
  })

  it('非原生回退按旧素材实际朝向（朝左）：行走帧向右镜像、向左不镜像，转身回退 idle 不镜像', () => {
    expect(resolveXiaoXiPatrolDraw('walk_l_2', false, 'left')).toEqual({
      pose: 'walk_2', mirror: false, nativePatrol: false,
    })
    expect(resolveXiaoXiPatrolDraw('walk_r_2', false, 'left')).toEqual({
      pose: 'walk_2', mirror: false, nativePatrol: false,
    })
    expect(resolveXiaoXiPatrolDraw('bump_l_brake', false, 'left')).toEqual({
      pose: 'idle', mirror: false, nativePatrol: false,
    })
    expect(resolveXiaoXiPatrolDraw('turn_l', false, 'right')).toEqual({
      pose: 'idle', mirror: false, nativePatrol: false,
    })
    // 3 拍循环（index 0/1/2 → walk_1/walk_2/walk_1）：index=3 回到 walk_1，非运动装回退不能映射到 walk_4 转身起势帧。
    expect(resolveXiaoXiPatrolDraw('walk_r_1', false, 'right', 3)).toEqual({
      pose: 'walk_1', mirror: true, nativePatrol: false,
    })
    expect(resolveXiaoXiPatrolDraw('walk_l_1', false, 'left', 3)).toEqual({
      pose: 'walk_1', mirror: false, nativePatrol: false,
    })
    // 非运动装回退避开偏向正面的旧 walk_3：第 3 拍（index=2）复用朝左的 walk_1，向右仍镜像、向左不镜像。
    expect(resolveXiaoXiPatrolDraw('walk_r_3', false, 'right', 2)).toEqual({
      pose: 'walk_1', mirror: true, nativePatrol: false,
    })
    expect(resolveXiaoXiPatrolDraw('walk_l_3', false, 'left', 2)).toEqual({
      pose: 'walk_1', mirror: false, nativePatrol: false,
    })
  })

  it('散步与碰边转身帧区间严格拆分：WALK_* 仅 3 帧循环，BUMP_TURN_* 才包含 bump/turn 帧', () => {
    const stateKeys = (state: PetPatrolStateId) => xiaoXiPatrolStateFrameKeys(state)
    expect(stateKeys(PET_PATROL_STATES.WALK_RIGHT)).toEqual(['walk_r_1', 'walk_r_2', 'walk_r_3'])
    expect(stateKeys(PET_PATROL_STATES.WALK_LEFT)).toEqual(['walk_l_1', 'walk_l_2', 'walk_l_3'])
    expect(stateKeys(PET_PATROL_STATES.BUMP_TURN_RIGHT)).toEqual(['bump_r_brake', 'bump_r_pivot', 'turn_front', 'turn_l'])
    expect(stateKeys(PET_PATROL_STATES.BUMP_TURN_LEFT)).toEqual(['bump_l_brake', 'bump_l_pivot', 'turn_front', 'turn_r'])
    for (const state of [PET_PATROL_STATES.WALK_RIGHT, PET_PATROL_STATES.WALK_LEFT]) {
      for (const key of stateKeys(state)) {
        expect(isXiaoXiPatrolWalkFrameKey(key), `${state}/${key}`).toBe(true)
        expect(isXiaoXiPatrolBumpTurnFrameKey(key), `${state}/${key}`).toBe(false)
        expect(XIAOXI_PATROL_SEQUENCE[state === PET_PATROL_STATES.WALK_RIGHT ? 'walkRightLoop' : 'walkLeftLoop'].length).toBe(3)
        expect(XIAOXI_PATROL_SEQUENCE[state === PET_PATROL_STATES.WALK_RIGHT ? 'walkRightLoop' : 'walkLeftLoop'].every((f) => f.ms === 120)).toBe(true)
      }
    }
    for (const state of [PET_PATROL_STATES.BUMP_TURN_RIGHT, PET_PATROL_STATES.BUMP_TURN_LEFT]) {
      for (const key of stateKeys(state)) {
        expect(isXiaoXiPatrolBumpTurnFrameKey(key), `${state}/${key}`).toBe(true)
        expect(isXiaoXiPatrolWalkFrameKey(key), `${state}/${key}`).toBe(false)
      }
    }
    expect(xiaoXiPatrolStateForFacing(1)).toBe('WALK_RIGHT')
    expect(xiaoXiPatrolStateForFacing(-1)).toBe('WALK_LEFT')
    expect(xiaoXiPatrolBumpTurnStateForKind('rightToLeft')).toBe('BUMP_TURN_RIGHT')
    expect(xiaoXiPatrolBumpTurnStateForKind('leftToRight')).toBe('BUMP_TURN_LEFT')
  })
})
