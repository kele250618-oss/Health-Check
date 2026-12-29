import { beforeEach, describe, expect, it } from 'vitest'
import type { AssistantDailySummaryView, AssistantWeatherView } from '@/api/assistant'
import {
  ASSISTANT_GREETING_DND_STORAGE_KEY,
  ASSISTANT_POSITION_STORAGE_KEY,
  buildAssistantProactiveGreeting,
  clampAssistantPosition,
  isAssistantGreetingMutedToday,
  loadAssistantPosition,
  muteAssistantGreetingToday,
  saveAssistantPosition,
  snapAssistantPosition,
} from '@/utils/assistant'

const size = { width: 96, height: 50 }

function summaryWith(
  partial: {
    todaySessions?: unknown[]
    discomfortCount?: number
    loggedCount?: number
    trainingAuthorized?: boolean
  } = {},
): AssistantDailySummaryView {
  const trainingAuthorized = partial.trainingAuthorized ?? true
  return {
    consents: { training: trainingAuthorized, nutrition: true },
    todaySessions: partial.todaySessions ?? [],
    training3d: {
      authorized: trainingAuthorized,
      loggedCount: partial.loggedCount ?? 0,
      discomfortCount: partial.discomfortCount ?? 0,
    },
  } as unknown as AssistantDailySummaryView
}

function weatherOf(weather: string, temperature: string | null = null): AssistantWeatherView {
  return { weather, temperature } as unknown as AssistantWeatherView
}

describe('小析悬浮胶囊位置记忆', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('边界钳制：左右上下均不越出视口安全区域', () => {
    const viewport = { width: 390, height: 844 }
    expect(clampAssistantPosition({ x: -50, y: 900 }, size, viewport)).toEqual({ x: 12, y: 782 })
    expect(clampAssistantPosition({ x: 400, y: -20 }, size, viewport)).toEqual({ x: 282, y: 12 })
  })

  it('边缘吸附：距边缘 28px 内吸附到安全边距', () => {
    const viewport = { width: 1024, height: 768 }
    expect(snapAssistantPosition({ x: 30, y: 400 }, size, viewport)).toEqual({ x: 12, y: 400 })
    expect(snapAssistantPosition({ x: 900, y: 400 }, size, viewport)).toEqual({ x: 916, y: 400 })
    expect(snapAssistantPosition({ x: 300, y: 20 }, size, viewport)).toEqual({ x: 300, y: 12 })
    expect(snapAssistantPosition({ x: 300, y: 700 }, size, viewport)).toEqual({ x: 300, y: 706 })
    expect(snapAssistantPosition({ x: 300, y: 400 }, size, viewport)).toEqual({ x: 300, y: 400 })
  })

  it('位置记忆：读写往返、容错损坏内容与缺失内容', () => {
    saveAssistantPosition({ x: 12.4, y: 20.6 })
    expect(loadAssistantPosition()).toEqual({ x: 12, y: 21 })
    expect(loadAssistantPosition(ASSISTANT_POSITION_STORAGE_KEY)).toEqual({ x: 12, y: 21 })

    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, '{broken')
    expect(loadAssistantPosition()).toBeNull()
    window.localStorage.removeItem(ASSISTANT_POSITION_STORAGE_KEY)
    expect(loadAssistantPosition()).toBeNull()
  })
})

describe('小析主动问候文案', () => {
  it('时段问候与日常关怀语', () => {
    const morning = buildAssistantProactiveGreeting({
      now: new Date(2026, 11, 29, 9, 0, 0),
      weather: null,
      summary: null,
    })
    expect(morning.text).toContain('早安')
    expect(morning.text).toContain('小析在呢')
    expect(morning.tone).toBe('happy')

    const night = buildAssistantProactiveGreeting({
      now: new Date(2026, 11, 29, 23, 0, 0),
      weather: null,
      summary: null,
    })
    expect(night.text).toContain('夜深了')
    expect(night.tone).toBe('rest')
  })

  it('优先提醒待打卡课次与身体不适，并提示天气关怀', () => {
    const pending = buildAssistantProactiveGreeting({
      now: new Date(2026, 11, 29, 12, 0, 0),
      weather: weatherOf('晴', '22'),
      summary: summaryWith({ todaySessions: [{}, {}] }),
    })
    expect(pending.text).toContain('2 个待打卡课次')
    expect(pending.tone).toBe('remind')

    const discomfort = buildAssistantProactiveGreeting({
      now: new Date(2026, 11, 29, 12, 0, 0),
      weather: weatherOf('晴', '22'),
      summary: summaryWith({ discomfortCount: 1 }),
    })
    expect(discomfort.text).toContain('不适')
    expect(discomfort.tone).toBe('rest')

    const rainy = buildAssistantProactiveGreeting({
      now: new Date(2026, 11, 29, 12, 0, 0),
      weather: weatherOf('小雨', '16'),
      summary: summaryWith(),
    })
    expect(rainy.text).toContain('室内')
    expect(rainy.tone).toBe('rest')

    const cold = buildAssistantProactiveGreeting({
      now: new Date(2026, 11, 29, 12, 0, 0),
      weather: weatherOf('多云', '5'),
      summary: summaryWith(),
    })
    expect(cold.text).toContain('保暖')
    expect(cold.tone).toBe('rest')

    const hot = buildAssistantProactiveGreeting({
      now: new Date(2026, 11, 29, 12, 0, 0),
      weather: weatherOf('晴', '33'),
      summary: summaryWith(),
    })
    expect(hot.text).toContain('补水')
    expect(hot.tone).toBe('remind')

    const trained = buildAssistantProactiveGreeting({
      now: new Date(2026, 11, 29, 12, 0, 0),
      weather: weatherOf('晴', '22'),
      summary: summaryWith({ loggedCount: 1 }),
    })
    expect(trained.text).toContain('补水和拉伸')
    expect(trained.tone).toBe('happy')
  })

  it('今日免打扰按日期生效，隔日恢复问候', () => {
    const day = new Date(2026, 11, 29, 10, 0, 0)
    const nextDay = new Date(2026, 11, 30, 10, 0, 0)
    expect(isAssistantGreetingMutedToday(ASSISTANT_GREETING_DND_STORAGE_KEY, day)).toBe(false)
    muteAssistantGreetingToday(ASSISTANT_GREETING_DND_STORAGE_KEY, day)
    expect(isAssistantGreetingMutedToday(ASSISTANT_GREETING_DND_STORAGE_KEY, day)).toBe(true)
    expect(isAssistantGreetingMutedToday(ASSISTANT_GREETING_DND_STORAGE_KEY, nextDay)).toBe(false)
  })
})
