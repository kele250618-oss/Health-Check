import { describe, expect, it } from 'vitest'
import { XIAO_XI_ACTION_LIBRARY } from '@/config/xiaoxiActionFlow'
import {
  XIAO_XI_AUTO_ACTION_HISTORY_SIZE,
  XIAO_XI_AUTO_ACTION_IDS,
  XIAO_XI_AUTO_ACTION_QUIET_MAX_MS,
  XIAO_XI_AUTO_ACTION_QUIET_MIN_MS,
  isAutoPlayableAction,
  listAutoPlayableActionIds,
  nextXiaoXiAutoAction,
  nextXiaoXiAutoActionQuietMs,
} from '@/pet/xiaoxiAutoActions'

describe('小析自动散步自主动作调度规则', () => {
  it('自动候选只包含行动流库中存在且单次播放的动作', () => {
    const candidates = listAutoPlayableActionIds()
    expect(candidates).toEqual([...XIAO_XI_AUTO_ACTION_IDS])
    expect(candidates.length).toBeGreaterThanOrEqual(5)
    for (const id of candidates) {
      expect(XIAO_XI_ACTION_LIBRARY[id].loop).toBe(false)
      expect(isAutoPlayableAction(id)).toBe(true)
    }
    expect(isAutoPlayableAction('cheer')).toBe(false)
    expect(isAutoPlayableAction('not_exists')).toBe(false)
  })

  it('最近 N 条动作不重复，历史耗尽后回退完整候选池', () => {
    const candidates = listAutoPlayableActionIds()
    const recent: string[] = []
    for (let i = 0; i < candidates.length - 1; i += 1) {
      // rng=0 始终命中当前权重列表第一个非历史候选
      const next = nextXiaoXiAutoAction(recent, () => 0, candidates)
      expect(next).toBeTruthy()
      expect(recent.slice(-XIAO_XI_AUTO_ACTION_HISTORY_SIZE)).not.toContain(next)
      recent.push(next as string)
    }
    const fallback = nextXiaoXiAutoAction(candidates, () => 0.99, candidates)
    expect(candidates).toContain(fallback)
  })

  it('安静期落在 8–20s 区间并支持端点', () => {
    expect(nextXiaoXiAutoActionQuietMs(() => 0)).toBe(XIAO_XI_AUTO_ACTION_QUIET_MIN_MS)
    expect(nextXiaoXiAutoActionQuietMs(() => 0.5)).toBe(14_000)
    expect(nextXiaoXiAutoActionQuietMs(() => 0.999999)).toBe(XIAO_XI_AUTO_ACTION_QUIET_MAX_MS)
  })
})

it('普通招手和招手共享两轮冷却，候选不足也不连续招手', () => {
  for (const last of ['wave', 'neutral_wave']) {
    for (const roll of [0, 0.2, 0.6, 0.9999]) {
      expect(['wave', 'neutral_wave']).not.toContain(nextXiaoXiAutoAction([last, 'happy'], () => roll))
    }
    expect(nextXiaoXiAutoAction([last], () => 0, ['wave', 'neutral_wave'])).toBeNull()
    expect(nextXiaoXiAutoAction(['happy', last], () => 0, ['happy', 'wave'])).toBe('happy')
  }
})
