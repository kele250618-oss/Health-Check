import { http } from './http'

export interface AssistantWeatherView {
  adcode: string
  city: string
  province: string
  weather: string
  temperature: string | null
  windDirection: string | null
  windPower: string | null
  humidity: string | null
  reportTime: string | null
  advice: string
  degraded: boolean
  demo: boolean
  degradedReason: string | null
  degradedMessage: string | null
  source: 'AMAP' | 'DEMO' | 'DEGRADED' | string
  fetchedAt: string
  expiresAt: string
  cacheHit: boolean
}

export interface AssistantConsentFlags {
  training: boolean
  nutrition: boolean
}

export interface AssistantTodaySession {
  sessionId: number
  planId: number
  startTime: string | null
  slot: string
  slotLabel: string
  templateName: string
  durationMinutes: number | null
  intensityLow: number | null
  intensityHigh: number | null
  intensityText: string | null
}

export interface AssistantWeekProgress {
  weekStart: string
  weekEnd: string
  dueCount: number
  doneCount: number
  partialCount: number
  completionRate: number | null
  completionRateText: string
}

export interface AssistantWeeklyReviewDigest {
  reviewId: number
  weekStart: string
  statusLabel: string
  summary: string
  tip: string | null
  modelSource: string | null
  reviewedAt: string | null
}

export interface AssistantTraining3d {
  from: string
  to: string
  authorized: boolean
  loggedCount: number
  doneCount: number
  loadSum: number | null
  loadComplete: boolean
  discomfortCount: number
  summaryText: string
}

export interface AssistantDiet3d {
  from: string
  to: string
  authorized: boolean
  coverageDays: number
  selectionCount: number
  itemCount: number
  energyKcal: number | null
  proteinG: number | null
  fatG: number | null
  nutritionMissingCount: number
  summaryText: string
  dataNote: string
}

export interface AssistantDailySummaryView {
  today: string
  weekStart: string
  weekEnd: string
  generatedAt: string
  growthEnabled: boolean
  consents: AssistantConsentFlags
  todaySessions: AssistantTodaySession[]
  weekProgress: AssistantWeekProgress | null
  weeklyReview: AssistantWeeklyReviewDigest | null
  unreadNotifications: number
  training3d: AssistantTraining3d
  diet3d: AssistantDiet3d
  notices: string[]
}

export interface AssistantMoodHintView {
  hint: string
  source: 'MODEL' | 'RULE' | string
  aiGenerated: boolean
  modelName: string
  fallbackReason: string | null
  disclaimer: string
  safetyGuidance: string | null
  moodTag: string | null
  consents: AssistantConsentFlags
  usedDimensions: string[]
  generatedAt: string
}

export interface AssistantChatTurn {
  role: 'user' | 'assistant'
  content: string
}

export interface AssistantChatView {
  emotion?: import('@/pet/chatExpression').ChatEmotion
  intensity?: 1 | 2 | 3
  reply: string
  source: 'MODEL' | 'RULE' | 'SAFETY' | string
  aiGenerated: boolean
  modelName: string
  fallbackReason: string | null
  disclaimer: string
  safetyGuidance: string | null
  usedFacts: string[]
  generatedAt: string
}

export interface AssistantStatusView {
  enabled: boolean
  aiEnabled: boolean
  modelMode: 'GLOBAL' | 'SPECIFIC' | string
  modelLabel: string | null
  reason: string | null
}

export const ASSISTANT_NAME = '小析'
export const ASSISTANT_DEFAULT_ADCODE = '350100'
export const ASSISTANT_MOOD_TAGS = ['轻松', '一般', '疲惫', '焦虑'] as const
export type AssistantMoodTag = (typeof ASSISTANT_MOOD_TAGS)[number]
export const ASSISTANT_DISCLAIMER_FALLBACK = 'AI生成 · 状态相关性参考，不构成医疗或心理诊断'
export const ASSISTANT_CHAT_DISCLAIMER = 'AI生成 · 仅供参考，不构成医疗或心理诊断'

/** 已登录用户可用：返回小析是否启用与当前生效模型展示名，不含任何密钥/BaseURL。 */
export async function fetchAssistantStatus(): Promise<AssistantStatusView> {
  const { data } = await http.get<AssistantStatusView>('/ext/assistant/status')
  return data
}

/** 代理高德天气：后端 30 分钟缓存，无 Key / 上游失败返回降级态而非报错。 */
export async function fetchAssistantWeather(adcode = ASSISTANT_DEFAULT_ADCODE): Promise<AssistantWeatherView> {
  const { data } = await http.get<AssistantWeatherView>('/ext/assistant/weather', {
    params: { adcode },
  })
  return data
}

/** 仅学生可访问：后端按 TRAINING / NUTRITION 授权裁剪。 */
export async function fetchAssistantDailySummary(): Promise<AssistantDailySummaryView> {
  const { data } = await http.get<AssistantDailySummaryView>('/ext/assistant/daily-summary')
  return data
}

/** 仅学生可访问：模型失败自动回退规则模板，固定返回免责声明。 */
export async function generateAssistantMoodHint(moodTag: AssistantMoodTag | null): Promise<AssistantMoodHintView> {
  const { data } = await http.post<AssistantMoodHintView>('/ext/assistant/mood-hint', { moodTag })
  return data
}

/** 已登录用户可用：服务端注入本人脱敏摘要，模型不可用时回退本地规则问答。 */
export async function sendAssistantChat(payload: {
  message: string
  history: AssistantChatTurn[]
}): Promise<AssistantChatView> {
  const { data } = await http.post<AssistantChatView>('/ext/assistant/chat', payload)
  return data
}