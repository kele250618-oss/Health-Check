import { describe, expect, it } from 'vitest'
import { resolveXiaoXiRigAnchor, resolveXiaoXiRigWalkPose } from '@/pet/live2d/xiaoxiRigLayout'

const base = {
  visualX: 900,
  visualY: 616,
  boxWidth: 96,
  boxHeight: 96,
  patrolX: 1172,
  patrolMode: true,
  dragging: false,
  edgeTab: false,
  hidden: false,
  viewportWidth: 1280,
  viewportHeight: 720,
}

describe('resolveXiaoXiRigAnchor', () => {
  it('巡逻中只认 Walker 实时写入的左侧命中框坐标，中心始终为命中框中心', () => {
    expect(resolveXiaoXiRigAnchor(base)).toEqual({
      visible: true,
      left: 1172,
      centerX: 1220,
      footY: 712,
      livePatrol: true,
    })
  })

  it('拖拽中忽略残留 patrolX，改用真实拖拽 visualPosition，避免画布精灵回到旧巡逻点', () => {
    const dragging = resolveXiaoXiRigAnchor({ ...base, dragging: true, visualX: 420, visualY: 300 })
    expect(dragging.visible).toBe(true)
    expect(dragging.livePatrol).toBe(false)
    expect(dragging.left).toBe(420)
    expect(dragging.centerX).toBe(468)
    expect(dragging.footY).toBe(396)
  })

  it('非巡逻自由悬浮按 visualPosition 定位并限制在 12px 地面线内', () => {
    const free = resolveXiaoXiRigAnchor({
      ...base,
      patrolMode: false,
      patrolX: undefined,
      visualX: 100,
      visualY: 700,
    })
    expect(free.centerX).toBe(148)
    expect(free.footY).toBe(708)
    expect(free.livePatrol).toBe(false)
  })

  it('隐藏或收为侧边箭头时不绘制精灵', () => {
    expect(resolveXiaoXiRigAnchor({ ...base, edgeTab: true }).visible).toBe(false)
    expect(resolveXiaoXiRigAnchor({ ...base, hidden: true }).visible).toBe(false)
  })
})

describe('resolveXiaoXiRigWalkPose', () => {
  it('帧列直接跟随 WalkController 的 walkFrameIndex，相位取 100ms 节拍内进度', () => {
    expect(resolveXiaoXiRigWalkPose(0, 0, 100)).toEqual({ col: 0, phase: 0 })
    expect(resolveXiaoXiRigWalkPose(2, 50, 100)).toEqual({ col: 2, phase: 0.5 })
    expect(resolveXiaoXiRigWalkPose(3, 100, 100)).toEqual({ col: 3, phase: 1 })
  })

  it('异常/缺省参数安全回退，不产生 NaN 或越界列', () => {
    expect(resolveXiaoXiRigWalkPose(undefined, undefined, undefined)).toEqual({ col: 0, phase: 0 })
    expect(resolveXiaoXiRigWalkPose(-1, 999, 0)).toEqual({ col: 3, phase: 1 })
  })
})
