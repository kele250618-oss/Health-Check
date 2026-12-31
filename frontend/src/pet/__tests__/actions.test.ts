import { describe, expect, it } from 'vitest'
import { actionFrame, resolveAction } from '../actions'

describe('小析动作图', () => {
  it('直行只用前五帧，转身进度独立于步态', () => {
    expect([0, 125, 250, 375, 500, 625].map(ms => actionFrame('walk', ms, null))).toEqual([0, 1, 2, 3, 4, 0])
    expect([0, 0.4, 0.8, 1].map(t => actionFrame('walk', 0, t))).toEqual([5, 6, 7, 7])
  })
  it('入睡前摇只播放一次', () => {
    expect([0, 180, 360, 540, 720, 900, 1300, 1700, 2100].map(ms =>
      actionFrame('sleep', ms, null))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 5])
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
