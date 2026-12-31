import { describe, expect, it } from 'vitest'
import { actionFrame, resolveAction } from '../actions'

describe('小析动作图', () => {
  it.each([['wave', 120], ['cheer', 110]] as const)('%s 只播放八帧，结束后不回绕', (id, step) => {
    expect(Array.from({ length: 8 }, (_, i) => actionFrame(id, i * step))).toEqual([0,1,2,3,4,5,6,7])
    expect(actionFrame(id, step * 8 - 1)).toBe(7)
    expect(actionFrame(id, step * 8)).toBeNull()
    expect(actionFrame(id, 10000)).toBeNull()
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
