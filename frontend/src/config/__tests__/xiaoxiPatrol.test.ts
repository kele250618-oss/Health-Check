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

  it('雪碧图列顺序按状态分组：行走 1-6，右边界转身 7-10 连续，左边界转身 11-13（复用第 9 格 turn_front）', () => {
    expect([...XIAOXI_PATROL_FRAME_KEYS]).toEqual([
      'walk_r_1', 'walk_r_2', 'walk_r_3',
      'walk_l_1', 'walk_l_2', 'walk_l_3',
      'bump_r_brake', 'bump_r_pivot', 'turn_front', 'turn_l',
      'bump_l_brake', 'bump_l_pivot', 'turn_r',
    ])
    const column = new Map(XIAOXI_PATROL_FRAME_KEYS.map((key, index) => [key, index]))
    expect(XIAOXI_PATROL_SEQUENCE.walkRightLoop.map((f) => column.get(f.frame as XiaoxiPatrolFrameKey))).toEqual([0, 1, 2, 1])
    expect(XIAOXI_PATROL_SEQUENCE.walkLeftLoop.map((f) => column.get(f.frame as XiaoxiPatrolFrameKey))).toEqual([3, 4, 5, 4])
    expect(xiaoXiPatrolStateFrameKeys(PET_PATROL_STATES.BUMP_TURN_RIGHT).map((k) => column.get(k as XiaoxiPatrolFrameKey))).toEqual([6, 7, 8, 9])
    expect(xiaoXiPatrolStateFrameKeys(PET_PATROL_STATES.BUMP_TURN_LEFT).map((k) => column.get(k as XiaoxiPatrolFrameKey))).toEqual([10, 11, 8, 12])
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

  it('非原生回退按旧素材实际朝向（朝左）：行走帧按移动方向镜像，转身按阶段镜像旧朝向→正面→新朝向', () => {
    expect(resolveXiaoXiPatrolDraw('walk_l_2', false, 'left')).toEqual({
      pose: 'walk_2', mirror: false, nativePatrol: false,
    })
    expect(resolveXiaoXiPatrolDraw('walk_r_2', false, 'left')).toEqual({
      pose: 'walk_2', mirror: false, nativePatrol: false,
    })
    // 转身：bump_* 沿用旧朝向（帧键自带），turn_front 定格正面，turn_l/turn_r 取新朝向——
    // 不能依赖控制器 pet.direction（它在整段转身结束才翻面），否则出步阶段会反向镜像。
    expect(resolveXiaoXiPatrolDraw('bump_l_brake', false, 'left')).toEqual({
      pose: 'walk_2', mirror: false, nativePatrol: false,
    })
    expect(resolveXiaoXiPatrolDraw('bump_l_pivot', false, 'left')).toEqual({
      pose: 'walk_1', mirror: false, nativePatrol: false,
    })
    expect(resolveXiaoXiPatrolDraw('bump_r_brake', false, 'right')).toEqual({
      pose: 'walk_2', mirror: true, nativePatrol: false,
    })
    expect(resolveXiaoXiPatrolDraw('bump_r_pivot', false, 'right')).toEqual({
      pose: 'walk_1', mirror: true, nativePatrol: false,
    })
    expect(resolveXiaoXiPatrolDraw('turn_front', false, 'left')).toEqual({
      pose: 'idle', mirror: false, nativePatrol: false,
    })
    expect(resolveXiaoXiPatrolDraw('turn_l', false, 'right')).toEqual({
      pose: 'walk_1', mirror: false, nativePatrol: false,
    })
    expect(resolveXiaoXiPatrolDraw('turn_r', false, 'left')).toEqual({
      pose: 'walk_1', mirror: true, nativePatrol: false,
    })
    // 第四拍回到过渡步，避免使用旧 walk_4 转身帧。
    expect(resolveXiaoXiPatrolDraw('walk_r_2', false, 'right', 3)).toEqual({
      pose: 'walk_2', mirror: true, nativePatrol: false,
    })
    expect(resolveXiaoXiPatrolDraw('walk_l_2', false, 'left', 3)).toEqual({
      pose: 'walk_2', mirror: false, nativePatrol: false,
    })
    // 非运动装回退避开偏向正面的旧 walk_3：第 3 拍（index=2）复用朝左的 walk_1，向右仍镜像、向左不镜像。
    expect(resolveXiaoXiPatrolDraw('walk_r_3', false, 'right', 2)).toEqual({
      pose: 'walk_1', mirror: true, nativePatrol: false,
    })
    expect(resolveXiaoXiPatrolDraw('walk_l_3', false, 'left', 2)).toEqual({
      pose: 'walk_1', mirror: false, nativePatrol: false,
    })
  })

  it('散步与碰边转身帧区间严格拆分：WALK_* 四拍循环，BUMP_TURN_* 才包含 bump/turn 帧', () => {
    const stateKeys = (state: PetPatrolStateId) => xiaoXiPatrolStateFrameKeys(state)
    expect(stateKeys(PET_PATROL_STATES.WALK_RIGHT)).toEqual(['walk_r_1', 'walk_r_2', 'walk_r_3', 'walk_r_2'])
    expect(stateKeys(PET_PATROL_STATES.WALK_LEFT)).toEqual(['walk_l_1', 'walk_l_2', 'walk_l_3', 'walk_l_2'])
    expect(stateKeys(PET_PATROL_STATES.BUMP_TURN_RIGHT)).toEqual(['bump_r_brake', 'bump_r_pivot', 'turn_front', 'turn_l'])
    expect(stateKeys(PET_PATROL_STATES.BUMP_TURN_LEFT)).toEqual(['bump_l_brake', 'bump_l_pivot', 'turn_front', 'turn_r'])
    for (const state of [PET_PATROL_STATES.WALK_RIGHT, PET_PATROL_STATES.WALK_LEFT]) {
      for (const key of stateKeys(state)) {
        expect(isXiaoXiPatrolWalkFrameKey(key), `${state}/${key}`).toBe(true)
        expect(isXiaoXiPatrolBumpTurnFrameKey(key), `${state}/${key}`).toBe(false)
        expect(XIAOXI_PATROL_SEQUENCE[state === PET_PATROL_STATES.WALK_RIGHT ? 'walkRightLoop' : 'walkLeftLoop'].length).toBe(4)
        expect(XIAOXI_PATROL_SEQUENCE[state === PET_PATROL_STATES.WALK_RIGHT ? 'walkRightLoop' : 'walkLeftLoop'].every((f) => f.ms === 100)).toBe(true)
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
