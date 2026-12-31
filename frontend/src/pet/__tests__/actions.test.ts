import { describe, expect, it } from 'vitest'
import { actionFrame, resolveAction, XIAO_XI_CHEER_FRAME_MS, XIAO_XI_WAVE_FRAME_MS } from '../actions'

describe('小析动作图', () => {
  it.each([['wave', XIAO_XI_WAVE_FRAME_MS], ['cheer', XIAO_XI_CHEER_FRAME_MS]] as const)('%s 的 8 帧循环与一次性帧序', (id, step) => {
    // 显式帧预设：8 帧严格循环，不回绕失败也不在末帧停住
    expect(Array.from({ length: 8 }, (_, i) => actionFrame(id, i * step, { loop: true }))).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(actionFrame(id, step * 8 - 1, { loop: true })).toBe(7)
    expect(actionFrame(id, step * 8, { loop: true })).toBe(0)
    expect(actionFrame(id, step * 9 + 1, { loop: true })).toBe(1)
    expect(actionFrame(id, 10000, { loop: true })).toBe(Math.floor(10000 / step) % 8)

    // 自动模式悬停/情绪微动作：仍只播一次，末帧展示结束后返回 null 触发回落
    expect(Array.from({ length: 8 }, (_, i) => actionFrame(id, i * step, { loop: false }))).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(actionFrame(id, step * 8 - 1, { loop: false })).toBe(7)
    expect(actionFrame(id, step * 8, { loop: false })).toBeNull()
    expect(actionFrame(id, 10000, { loop: false })).toBeNull()
  })
  it('入睡前摇只播放一次', () => {
    expect([0, 180, 360, 540, 720, 900, 1300, 1700, 2100].map(ms =>
      actionFrame('sleep', ms))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 5])
  })
  it('预设覆盖业务事件，跟随状态响应互动、休眠与补水', () => {
    expect(resolveAction('focus', null, 'walk', 'idle', 'walk', false)).toBe('analyze')
    expect(resolveAction('auto', null, 'walk', 'idle', 'turn', false)).toBe('walk')
    expect(resolveAction('auto', null, 'sleep', 'idle', 'idle', false)).toBe('sleep')
    expect(resolveAction('auto', null, 'idle', 'drink_bottle', 'idle', false)).toBe('sport_relax')
    expect(resolveAction('auto', null, 'idle', 'greet_talk', 'idle', false)).toBe('wave')
    expect(resolveAction('auto', null, 'idle', 'medal_show', 'idle', false)).toBe('cheer')
  })
})
