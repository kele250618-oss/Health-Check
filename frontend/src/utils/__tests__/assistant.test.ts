import { describe, expect, it } from 'vitest'
import type { AssistantDailySummaryView, AssistantWeatherView } from '@/api/assistant'
import {
  assistantTimeGreeting,
  buildAssistantGreeting,
  buildAssistantQuickReply,
} from '@/utils/assistant'

function makeWeather(overrides: Partial<AssistantWeatherView> = {}): AssistantWeatherView {
  return {
    adcode: '350100',
    city: '福州市',
    province: '福建省',
    weather: '多云',
    temperature: '18',
    windDirection: '东南风',
    windPower: '3',
    humidity: '61',
    reportTime: '2026-12-29 20:00:00',
    advice: '天气条件较平稳，可结合实际安排户外运动。',
    degraded: false,
    demo: false,
    degradedReason: null,
    degradedMessage: null,
    source: 'AMAP',
    fetchedAt: '2026-12-29T21:00:00',
    expiresAt: '2026-12-29T21:30:00',
    cacheHit: false,
    ...overrides,
  }
}

function makeSummary(overrides: Partial<AssistantDailySummaryView> = {}): AssistantDailySummaryView {
  return {
    today: '2026-12-29',
    weekStart: '2026-12-28',
    weekEnd: '2027-01-03',
    generatedAt: '2026-12-29T21:00:00',
    growthEnabled: true,
    consents: { training: true, nutrition: true },
    todaySessions: [
      {
        sessionId: 11,
        planId: 3,
        startTime: '19:00',
        slot: 'EVENING',
        slotLabel: '晚间',
        templateName: '下肢力量练习',
        durationMinutes: 20,
        intensityLow: 3,
        intensityHigh: 5,
        intensityText: '中等',
      },
    ],
    weekProgress: {
      weekStart: '2026-12-28',
      weekEnd: '2027-01-03',
      dueCount: 4,
      doneCount: 2,
      partialCount: 1,
      completionRate: 50,
      completionRateText: '50%',
    },
    weeklyReview: null,
    unreadNotifications: 2,
    training3d: {
      from: '2026-12-27',
      to: '2026-12-29',
      authorized: true,
      loggedCount: 3,
      doneCount: 2,
      loadSum: 180,
      loadComplete: true,
      discomfortCount: 0,
      summaryText: '近 3 天打卡 3 次',
    },
    diet3d: {
      from: '2026-12-27',
      to: '2026-12-29',
      authorized: true,
      coverageDays: 2,
      selectionCount: 4,
      itemCount: 3,
      energyKcal: 1450,
      proteinG: 68,
      fatG: 42,
      nutritionMissingCount: 0,
      summaryText: '近 3 天饮食参考',
      dataNote: '仅统计已记录饮食',
    },
    notices: [],
    ...overrides,
  }
}

const afternoon = new Date('2026-12-29T15:00:00')

describe('assistantTimeGreeting', () => {
  it('按一天中的时段返回问候语', () => {
    expect(assistantTimeGreeting(new Date('2026-12-29T08:00:00'))).toBe('早上好')
    expect(assistantTimeGreeting(new Date('2026-12-29T12:00:00'))).toBe('中午好')
    expect(assistantTimeGreeting(new Date('2026-12-29T15:00:00'))).toBe('下午好')
    expect(assistantTimeGreeting(new Date('2026-12-29T20:00:00'))).toBe('晚上好')
    expect(assistantTimeGreeting(new Date('2026-12-29T02:00:00'))).toBe('夜深了')
  })
})

describe('buildAssistantGreeting', () => {
  it('晴/多云天气拼装时段问候与温度、风感和活动建议', () => {
    expect(buildAssistantGreeting(makeWeather(), afternoon)).toBe(
      '嗨，我是小析！下午好，今天过得怎么样？今天多云 18℃，微风，挺适合出去活动一下～',
    )
  })

  it('雨天低温给出室内活动与保暖建议', () => {
    const greeting = buildAssistantGreeting(makeWeather({ weather: '小雨', temperature: '8' }), afternoon)
    expect(greeting).toBe(
      '嗨，我是小析！下午好，今天过得怎么样？今天有雨，气温偏低，建议先在室内做些轻松训练，注意保暖。',
    )
  })

  it('雨天温度不低时提醒带伞', () => {
    const greeting = buildAssistantGreeting(makeWeather({ weather: '中雨', temperature: '18' }), afternoon)
    expect(greeting).toContain('今天有雨，18℃，建议先在室内做些轻松训练，出门记得带伞。')
  })

  it('高温、低温、大风分别给出克制提醒', () => {
    expect(buildAssistantGreeting(makeWeather({ weather: '晴', temperature: '31' }), afternoon)).toContain(
      '今天晴 31℃，微风，天气有点热，户外活动尽量避开正午，注意补水～',
    )
    expect(buildAssistantGreeting(makeWeather({ weather: '晴', temperature: '6' }), afternoon)).toContain(
      '今天晴 6℃，微风，天有点凉，出门运动记得穿暖一点～',
    )
    expect(
      buildAssistantGreeting(makeWeather({ weather: '多云', temperature: '18', windPower: '7' }), afternoon),
    ).toContain('今天多云 18℃，风有点大（7 级），出门运动注意防风～')
  })

  it('降级、失败与加载中分别给出兜底问候', () => {
    const degraded = makeWeather({
      weather: '未知',
      temperature: null,
      windPower: null,
      degraded: true,
      demo: true,
      source: 'DEMO',
      degradedReason: 'AMAP_KEY_MISSING',
      degradedMessage: '天气暂不可用，请以现场天气为准。',
    })
    const unavailable =
      '嗨，我是小析！下午好，今天过得怎么样？暂时没拉到天气信息，出门运动前记得看看窗外哦～'
    expect(buildAssistantGreeting(degraded, afternoon)).toBe(unavailable)
    expect(buildAssistantGreeting(null, afternoon, 'error')).toBe(unavailable)
    expect(buildAssistantGreeting(null, afternoon, 'loading')).toContain('先让我看看天气，稍等一下下～')
  })
})

describe('buildAssistantQuickReply', () => {
  it('“今天练什么？”汇总今日课次并给出今日计划入口', () => {
    const reply = buildAssistantQuickReply('training', makeWeather(), makeSummary())
    expect(reply.answer).toContain('今天有 1 个待执行课次')
    expect(reply.answer).toContain('19:00 下肢力量练习（20 分钟）')
    expect(reply.action).toEqual({ label: '去今日计划', path: '/student/growth/plan' })
  })

  it('训练未授权或功能未开启时说明原因并给出对应入口', () => {
    const noConsent = buildAssistantQuickReply(
      'training',
      makeWeather(),
      makeSummary({ consents: { training: false, nutrition: false } }),
    )
    expect(noConsent.answer).toContain('训练授权')
    expect(noConsent.action).toEqual({ label: '去授权设置', path: '/student/growth/consents' })

    const disabled = buildAssistantQuickReply('training', makeWeather(), makeSummary({ growthEnabled: false }))
    expect(disabled.answer).toContain('综合提升功能')
    expect(disabled.action).toBeNull()
  })

  it('今日没有课次、概览加载中或失败时给出可执行回复', () => {
    expect(buildAssistantQuickReply('training', makeWeather(), makeSummary({ todaySessions: [] })).answer).toContain(
      '今天没有待执行课次',
    )
    expect(buildAssistantQuickReply('training', makeWeather(), null, { summary: 'loading' }).action).toEqual({
      label: '去今日计划',
      path: '/student/growth/plan',
    })
    expect(buildAssistantQuickReply('training', makeWeather(), null, { summary: 'error' }).answer).toContain(
      '没加载出来',
    )
  })

  it('“今天天气适合户外跑吗？”按天气给出判断与降级兜底', () => {
    expect(buildAssistantQuickReply('weather', makeWeather({ weather: '晴', temperature: '22' }), null).answer).toContain(
      '挺适合出去跑一跑的',
    )
    expect(buildAssistantQuickReply('weather', makeWeather({ weather: '小雨', temperature: '8' }), null).answer).toContain(
      '不太适合户外跑',
    )
    expect(buildAssistantQuickReply('weather', makeWeather({ weather: '晴', temperature: '31' }), null).answer).toContain(
      '偏热',
    )
    expect(
      buildAssistantQuickReply('weather', makeWeather({ windPower: '7' }), null).answer,
    ).toContain('风有点大')
    expect(
      buildAssistantQuickReply(
        'weather',
        makeWeather({ degraded: true, weather: '未知', temperature: null }),
        null,
      ).answer,
    ).toContain('天气暂时没拉到')
    expect(buildAssistantQuickReply('weather', null, null, { weather: 'loading' }).answer).toContain('还在看')
  })

  it('“我今天有点累”给出温和回应与安全提醒', () => {
    const reply = buildAssistantQuickReply('tired', makeWeather(), makeSummary())
    expect(reply.answer).toContain('辛苦啦')
    expect(reply.answer).toContain('休息一下')
    expect(reply.answer).toContain('校医')
    expect(reply.action).toBeNull()
  })
})
