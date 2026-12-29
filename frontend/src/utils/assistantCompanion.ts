import type { AssistantDailySummaryView, AssistantWeatherView } from '@/api/assistant'
import type { MyTestSummary } from '@/api/types'
import { currentDateKey, type AssistantMascotState } from './assistant'

export type CompanionTopic = 'schedule' | 'weather' | 'progress' | 'pet'

export interface CompanionNote {
  topic: CompanionTopic
  title: string
  text: string
  state: AssistantMascotState
  action?: { label: string; path: string }
}

const plan = { label: '查看计划', path: '/student/growth/plan' }
const history = { label: '查看成绩', path: '/student/history' }
const consents = { label: '授权设置', path: '/student/growth/consents' }

function todayTraining(summary: AssistantDailySummaryView | null, now: Date) {
  if (!summary?.growthEnabled || !summary.consents.training || summary.today !== currentDateKey(now)) return null
  return summary
}

function timedSessions(summary: AssistantDailySummaryView, now: Date) {
  const minutes = now.getHours() * 60 + now.getMinutes()
  return summary.todaySessions.flatMap(session => {
    const match = /^([01]\d|2[0-3]):([0-5]\d)(?::\d\d)?$/.exec(session.startTime ?? '')
    if (!match) return []
    const delta = Number(match[1]) * 60 + Number(match[2]) - minutes
    return [{ session, delta, time: match[0].slice(0, 5) }]
  }).sort((a, b) => a.delta - b.delta)
}

export function scheduleNote(summary: AssistantDailySummaryView | null, now: Date): CompanionNote {
  const base = { topic: 'schedule', title: '今日日程', state: 'remind' } as const
  if (!summary || summary.today !== currentDateKey(now)) return { ...base, text: '今天的训练日程暂时没取到，稍后再试试。' }
  if (!summary.growthEnabled) return { ...base, text: '当前未启用训练计划。' }
  if (!summary.consents.training) return { ...base, text: '开启训练授权后，我就能提醒你今天的课次。', action: consents }
  const count = summary.todaySessions.length
  const next = timedSessions(summary, now).find(item => item.delta >= 0)
  const text = next
    ? `下一项是 ${next.time} 的${next.session.templateName}。今天还有 ${count} 项待打卡。`
    : count ? `今天还有 ${count} 项待打卡，去计划里核对一下吧。` : '今天没有待打卡的课次。'
  return { ...base, text, action: plan }
}

function liveWeather(weather: AssistantWeatherView | null, now: Date): weather is AssistantWeatherView {
  return Boolean(weather && !weather.degraded && !weather.demo && weather.source === 'AMAP'
    && Date.parse(weather.expiresAt) > now.getTime() && weather.weather)
}

export function weatherNote(weather: AssistantWeatherView | null, now: Date): CompanionNote {
  if (!liveWeather(weather, now)) {
    return { topic: 'weather', title: '天气提醒', state: 'idle', text: '暂时没有有效的实时天气，请以当地实际天气为准。' }
  }
  const temperature = weather.temperature ? ` ${weather.temperature}℃` : ''
  return {
    topic: 'weather', title: '天气提醒', state: /雨|雪|雷/.test(weather.weather) ? 'rest' : 'idle',
    text: `${weather.city} · ${weather.weather}${temperature}。${weather.advice || '出门前再看看现场天气吧。'}`,
  }
}

// 体测等级仅展示本人最新发布结果，不能用训练打卡完成率推算。
export function progressNote(
  summary: AssistantDailySummaryView | null, test: MyTestSummary | null | undefined, now: Date,
): CompanionNote {
  const week = todayTraining(summary, now)?.weekProgress
  const progress = week && week.dueCount > 0
    ? `本周到期训练已完成 ${week.doneCount}/${week.dueCount} 项。` : ''
  let result = '暂无已发布的体测成绩。'
  if (test === undefined) result = '体测成绩暂时无法读取。'
  else if (test?.batchMode === 'DEMO' || test?.ruleSetDemo) result = '最近一次为演示成绩，不作正式达标判断。'
  else if (test) result = test.grade ? `最近一次体测等级为「${test.grade}」。` : '最近一次体测未提供等级。'
  return { topic: 'progress', title: '达标进度', text: progress + result, state: 'remind', action: history }
}

export interface TimedNote {
  key: string
  note: CompanionNote
}

/** 仅检查已授权待打卡课次、有效天气与服务端周进度。去重键仅在当前页面内存中使用。 */
export function pendingNote(
  summary: AssistantDailySummaryView | null, weather: AssistantWeatherView | null,
  now: Date, shown: ReadonlySet<string>,
): TimedNote | null {
  const training = todayTraining(summary, now)
  if (training) {
    for (const { session, delta, time } of timedSessions(training, now)) {
      const key = `session-${session.sessionId}`
      if (delta < -5 || delta > 15 || shown.has(key)) continue
      return {
        key, note: {
          topic: 'schedule', title: '训练提醒', state: 'remind', action: plan,
          text: `${time} 的${session.templateName}${delta > 0 ? '快开始了' : '已到计划时间'}。记得核对今天的安排。`,
        },
      }
    }
  }
  const weatherKey = `weather-${currentDateKey(now)}`
  if (!shown.has(weatherKey) && liveWeather(weather, now) && /雨|雪|雷|冰雹|大雾|沙尘/.test(weather.weather)) {
    return { key: weatherKey, note: weatherNote(weather, now) }
  }
  const week = training?.weekProgress
  if (week && week.dueCount > 0 && week.doneCount >= week.dueCount && week.completionRate === 100) {
    const key = `week-${week.weekStart}`
    if (!shown.has(key)) return {
      key, note: {
        topic: 'progress', title: '本周进度', state: 'happy', action: plan,
        text: `本周已到期的 ${week.dueCount} 项训练都完成了。给你击个掌！`,
      },
    }
  }
  return null
}
