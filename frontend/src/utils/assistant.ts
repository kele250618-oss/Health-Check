import type {
  AssistantDailySummaryView,
  AssistantMoodHintView,
  AssistantWeatherView,
} from '@/api/assistant'

export type AssistantMascotState = 'idle' | 'happy' | 'remind' | 'rest'

export type AssistantSkin = 'default' | 'cartoon'

/** 小析界面风格偏好：默认档（专业几何标识）/ 卡通档（Q 版四态 PNG）。 */
export const ASSISTANT_SKIN_STORAGE_KEY = 'xiaoxi.ui.skin.v1'
export const DEFAULT_ASSISTANT_SKIN: AssistantSkin = 'default'

/** 非法、空值或损坏的存储值统一回退默认档。 */
export function normalizeAssistantSkin(value?: string | null): AssistantSkin {
  return value === 'default' || value === 'cartoon' ? value : DEFAULT_ASSISTANT_SKIN
}

/** 读取小析界面风格；无 window、无存储或存储不可用时回退默认档。 */
export function loadAssistantSkin(): AssistantSkin {
  try {
    if (typeof window === 'undefined') return DEFAULT_ASSISTANT_SKIN
    return normalizeAssistantSkin(window.localStorage.getItem(ASSISTANT_SKIN_STORAGE_KEY))
  } catch {
    return DEFAULT_ASSISTANT_SKIN
  }
}

/** 保存小析界面风格；写入失败静默处理，不阻塞当前界面切换。 */
export function saveAssistantSkin(skin: AssistantSkin): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(ASSISTANT_SKIN_STORAGE_KEY, normalizeAssistantSkin(skin))
    }
  } catch {
    // localStorage 不可用或写入受限时只影响下次访问的偏好
  }
}

/** 小析四态透明 PNG 版本号：用于覆盖 public 下同名素材后的浏览器缓存刷新。 */
export const ASSISTANT_MASCOT_ASSET_VERSION = 'q7-20261231'

/** 按当前穿搭生成的 Q 版头像版本号（由 frontend/scripts/preprocess_xiaoxi_outfit_avatars.py 生成）。 */
export const ASSISTANT_OUTFIT_AVATAR_VERSION = 'q8-20270101'

/** 小析桌宠 / 头像使用的穿搭包 id（与 assets/outfits 目录一致）。 */
export type AssistantOutfitAvatarPack = 'sport' | 'training' | 'review' | 'rest'

function mascotAssetUrl(filename: string): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '')
  const prefix = base === '.' ? '' : base
  return `${prefix}/static/assistant/${filename}?v=${ASSISTANT_MASCOT_ASSET_VERSION}`
}

/** 按穿搭解析 Q 版头像素材 URL；未知穿搭回退到运动装。 */
export function assistantOutfitAvatarUrl(pack: string | null | undefined, state: AssistantMascotState): string {
  const normalizedPack: AssistantOutfitAvatarPack =
    pack === 'training' || pack === 'casual'
      ? 'training'
      : pack === 'review' || pack === 'study'
        ? 'review'
        : pack === 'rest'
          ? 'rest'
          : 'sport'
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '')
  const prefix = base === '.' ? '' : base
  return `${prefix}/static/assistant/outfits/${normalizedPack}/xiaoxi-${state}.png?v=${ASSISTANT_OUTFIT_AVATAR_VERSION}`
}

/** 小析四态 Q 版头肩圆形头像 PNG 资源路径（Web 端 public 目录）。 */
export const ASSISTANT_MASCOT_ASSETS: Record<AssistantMascotState, string> = {
  idle: mascotAssetUrl('xiaoxi-idle.png'),
  happy: mascotAssetUrl('xiaoxi-happy.png'),
  remind: mascotAssetUrl('xiaoxi-remind.png'),
  rest: mascotAssetUrl('xiaoxi-rest.png'),
}

export const ASSISTANT_MASCOT_STATES: AssistantMascotState[] = ['idle', 'happy', 'remind', 'rest']

/**
 * 桌宠全身立绘资源：仅用于收起态/散步态小析，和头像用的 Q 版头肩圆形徽章分开，
 * 避免桌面散步时只有一个头在飘。walkA / walkB 是朝右行走的两帧，向左时由组件水平翻转。
 */
export const ASSISTANT_PET_ASSETS: Record<AssistantMascotState, string> & {
  walkA: string
  walkB: string
} = {
  idle: mascotAssetUrl('pet/xiaoxi-pet-idle.png'),
  happy: mascotAssetUrl('pet/xiaoxi-pet-happy.png'),
  remind: mascotAssetUrl('pet/xiaoxi-pet-remind.png'),
  rest: mascotAssetUrl('pet/xiaoxi-pet-rest.png'),
  walkA: mascotAssetUrl('pet/xiaoxi-pet-walk-a.png'),
  walkB: mascotAssetUrl('pet/xiaoxi-pet-walk-b.png'),
}

const preloadedMascotSources = new Set<string>()

/** 预加载四态头像 PNG，避免首次切换状态时闪烁；无 DOM 或已加载过时安全跳过。 */
export function preloadAssistantMascots(): void {
  if (typeof window === 'undefined' || typeof window.Image !== 'function') {
    return
  }
  for (const state of ASSISTANT_MASCOT_STATES) {
    const src = ASSISTANT_MASCOT_ASSETS[state]
    if (preloadedMascotSources.has(src)) {
      continue
    }
    preloadedMascotSources.add(src)
    const image = new window.Image()
    image.decoding = 'async'
    image.src = src
  }
}

/** 预加载桌宠全身四态与两帧行走动画，避免首次散步时出现帧切换闪烁。 */
export function preloadAssistantPetMascots(): void {
  if (typeof window === 'undefined' || typeof window.Image !== 'function') {
    return
  }
  for (const src of Object.values(ASSISTANT_PET_ASSETS)) {
    if (preloadedMascotSources.has(src)) {
      continue
    }
    preloadedMascotSources.add(src)
    const image = new window.Image()
    image.decoding = 'async'
    image.src = src
  }
}

export interface AssistantMascotContext {
  reactionState?: AssistantMascotState | null
  moodPreviewState?: AssistantMascotState | null
  weather?: AssistantWeatherView | null
  summary?: AssistantDailySummaryView | null
  moodHint?: AssistantMoodHintView | null
  fabHovered?: boolean
  panelVisible?: boolean
}

/** 校验动态状态值；空值、缺失或非法值统一回退到 idle。 */
export function normalizeAssistantMascotState(state?: string | null): AssistantMascotState {
  if (state === 'idle' || state === 'happy' || state === 'remind' || state === 'rest') {
    return state
  }
  return 'idle'
}

function isAssistantRestWeather(weather?: AssistantWeatherView | null): boolean {
  if (!weather) return false
  if (/雨|雪|雷|降温|寒潮|寒冷/.test(`${weather.weather} ${weather.advice}`)) return true
  if (weather.temperature === null || weather.temperature === '') return false
  const temperature = Number(weather.temperature)
  return Number.isFinite(temperature) && temperature <= 10
}

function isAssistantSunnyWeather(weather?: AssistantWeatherView | null): boolean {
  if (!weather || weather.degraded) return false
  return !isAssistantRestWeather(weather) && /晴/.test(weather.weather)
}

/**
 * 小析四态状态映射（空上下文回退 idle）：
 * 1. 互动反馈 / 心情预览优先；
 * 2. 身体不适、雨天降温、疲惫焦虑 → rest；
 * 3. 周完成率 100%、状态参考生成成功、晴好问候 → happy；
 * 4. 今日待办课次、置顶周报、未读/审批通知 → remind；
 * 5. 默认待机与普通对话 → idle。
 */
export function resolveAssistantMascotState(context?: AssistantMascotContext | null): AssistantMascotState {
  if (!context) return 'idle'
  if (context.reactionState) return normalizeAssistantMascotState(context.reactionState)
  if (context.moodPreviewState) return normalizeAssistantMascotState(context.moodPreviewState)
  const weather = context.weather ?? null
  const summary = context.summary ?? null
  const moodHint = context.moodHint ?? null
  if ((summary?.training3d?.discomfortCount ?? 0) > 0) return 'rest'
  if (isAssistantRestWeather(weather)) return 'rest'
  if (moodHint) {
    return moodHint.moodTag === '疲惫' || moodHint.moodTag === '焦虑' ? 'rest' : 'happy'
  }
  if (summary?.weekProgress?.completionRate === 100) return 'happy'
  if (
    summary
    && (summary.todaySessions.length > 0
      || summary.unreadNotifications > 0
      || summary.weeklyReview !== null)
  ) {
    return 'remind'
  }
  if (isAssistantSunnyWeather(weather)) return 'happy'
  if (context.fabHovered && !context.panelVisible) return 'happy'
  return 'idle'
}

export const ASSISTANT_POSITION_STORAGE_KEY = 'xiaoxi.fab.position.v1'
export const ASSISTANT_GREETING_DND_STORAGE_KEY = 'xiaoxi.greeting.dndDate.v1'
export const ASSISTANT_FAB_MARGIN = 12
export const ASSISTANT_EDGE_SNAP = 28
export const ASSISTANT_DRAG_THRESHOLD = 5
export const ASSISTANT_GREETING_DURATION = 5000
/** 面板或悬浮球无交互后收回右侧边栏箭头的默认等待时长（毫秒）。 */
export const ASSISTANT_AUTO_COLLAPSE_MS = 10_000
/** 小析自动收起时间偏好存储键；默认 10s，可选 30s / 1min / 常驻桌面（always）。 */
export const ASSISTANT_COLLAPSE_DELAY_STORAGE_KEY = 'xiaoxi.collapseDelay.v1'
export const ASSISTANT_COLLAPSE_DELAY_OPTIONS = [
  { value: '10s', label: '10s', ms: 10_000, description: '无操作 10 秒后自动收起' },
  { value: '30s', label: '30s', ms: 30_000, description: '无操作 30 秒后自动收起' },
  { value: '1min', label: '1min', ms: 60_000, description: '无操作 1 分钟后自动收起' },
  { value: 'always', label: '常驻桌面', ms: 0, description: '不自动收起，始终常驻桌面' },
] as const
export type AssistantCollapseDelay = (typeof ASSISTANT_COLLAPSE_DELAY_OPTIONS)[number]['value']
export const DEFAULT_ASSISTANT_COLLAPSE_DELAY: AssistantCollapseDelay = '10s'

/** 非法、空值或损坏的存储值统一回退默认 10s。 */
export function normalizeAssistantCollapseDelay(value?: string | null): AssistantCollapseDelay {
  const matched = ASSISTANT_COLLAPSE_DELAY_OPTIONS.find((option) => option.value === value)
  return matched ? matched.value : DEFAULT_ASSISTANT_COLLAPSE_DELAY
}

/** 读取小析自动收起时间偏好；无 window、无存储或存储不可用时回退默认 10s。 */
export function loadAssistantCollapseDelay(): AssistantCollapseDelay {
  try {
    if (typeof window === 'undefined') return DEFAULT_ASSISTANT_COLLAPSE_DELAY
    return normalizeAssistantCollapseDelay(window.localStorage.getItem(ASSISTANT_COLLAPSE_DELAY_STORAGE_KEY))
  } catch {
    return DEFAULT_ASSISTANT_COLLAPSE_DELAY
  }
}

/** 保存小析自动收起时间偏好；写入失败静默处理，不影响本次会话。 */
export function saveAssistantCollapseDelay(value: AssistantCollapseDelay): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(
        ASSISTANT_COLLAPSE_DELAY_STORAGE_KEY,
        normalizeAssistantCollapseDelay(value),
      )
    }
  } catch {
    // localStorage 不可用或写入受限时只影响下次访问的偏好
  }
}

/** 解析自动收起等待毫秒数；'always' 返回 0 表示不自动收起。 */
export function resolveAssistantCollapseDelayMs(value: AssistantCollapseDelay): number {
  const normalized = normalizeAssistantCollapseDelay(value)
  return ASSISTANT_COLLAPSE_DELAY_OPTIONS.find((option) => option.value === normalized)?.ms ?? ASSISTANT_AUTO_COLLAPSE_MS
}
/** 视口宽度达到该值时，面板右侧停靠并由主内容区平滑让出空间；以下则贴右缘浮层。 */
export const ASSISTANT_DOCK_BREAKPOINT = 1280

export interface AssistantPosition {
  x: number
  y: number
}

export interface AssistantSize {
  width: number
  height: number
}

export interface AssistantViewport {
  width: number
  height: number
}

export interface AssistantGreetingView {
  text: string
  tone: AssistantMascotState
}

/** 将悬浮胶囊位置限制在可视区域内，避免拖出屏幕。 */
export function clampAssistantPosition(
  position: AssistantPosition,
  size: AssistantSize,
  viewport: AssistantViewport,
  margin = ASSISTANT_FAB_MARGIN,
): AssistantPosition {
  const maxX = Math.max(margin, viewport.width - size.width - margin)
  const maxY = Math.max(margin, viewport.height - size.height - margin)
  return {
    x: Math.min(Math.max(position.x, margin), maxX),
    y: Math.min(Math.max(position.y, margin), maxY),
  }
}

/** 松手时的可选边缘吸附（阈值默认 28px），吸附后再次做边界钳制。 */
export function snapAssistantPosition(
  position: AssistantPosition,
  size: AssistantSize,
  viewport: AssistantViewport,
  margin = ASSISTANT_FAB_MARGIN,
  snap = ASSISTANT_EDGE_SNAP,
): AssistantPosition {
  const clamped = clampAssistantPosition(position, size, viewport, margin)
  let { x, y } = clamped
  if (x <= margin + snap) {
    x = margin
  } else if (x >= viewport.width - size.width - margin - snap) {
    x = viewport.width - size.width - margin
  }
  if (y <= margin + snap) {
    y = margin
  } else if (y >= viewport.height - size.height - margin - snap) {
    y = viewport.height - size.height - margin
  }
  return clampAssistantPosition({ x, y }, size, viewport, margin)
}

export function loadAssistantPosition(key = ASSISTANT_POSITION_STORAGE_KEY): AssistantPosition | null {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) {
      return null
    }
    const parsed = JSON.parse(raw) as Partial<AssistantPosition>
    if (
      typeof parsed.x === 'number' &&
      typeof parsed.y === 'number' &&
      Number.isFinite(parsed.x) &&
      Number.isFinite(parsed.y)
    ) {
      return { x: parsed.x, y: parsed.y }
    }
  } catch {
    // 位置记忆不可用或内容损坏时回退默认位置
  }
  return null
}

export function saveAssistantPosition(position: AssistantPosition, key = ASSISTANT_POSITION_STORAGE_KEY): void {
  try {
    window.localStorage.setItem(key, JSON.stringify({ x: Math.round(position.x), y: Math.round(position.y) }))
  } catch {
    // 存储配额或隐私模式下忽略
  }
}

export function currentDateKey(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export function isAssistantGreetingMutedToday(
  key = ASSISTANT_GREETING_DND_STORAGE_KEY,
  now = new Date(),
): boolean {
  try {
    return window.localStorage.getItem(key) === currentDateKey(now)
  } catch {
    return false
  }
}

export function muteAssistantGreetingToday(key = ASSISTANT_GREETING_DND_STORAGE_KEY, now = new Date()): void {
  try {
    window.localStorage.setItem(key, currentDateKey(now))
  } catch {
    // 忽略存储失败，本次会话内仍会主动收起气泡
  }
}

function proactiveTimeOfDayGreeting(hour: number): string {
  if (hour >= 5 && hour < 11) {
    return '早安'
  }
  if (hour >= 11 && hour < 14) {
    return '午间好'
  }
  if (hour >= 14 && hour < 19) {
    return '傍晚好'
  }
  return '夜深了，早些休息'
}

/**
 * 生成主动问候：时段问候 → 不适/待打卡提醒 → 天气关怀 → 日常关怀语。
 * 全部为本地规则文案，不是 AI 生成，也不做医疗或心理判断。
 */
export function buildAssistantProactiveGreeting(input: {
  now?: Date
  weather?: AssistantWeatherView | null
  summary?: AssistantDailySummaryView | null
} = {}): AssistantGreetingView {
  const now = input.now ?? new Date()
  const weather = input.weather ?? null
  const summary = input.summary ?? null
  const greeting = proactiveTimeOfDayGreeting(now.getHours())
  const pendingCount = summary?.consents.training ? summary.todaySessions.length : 0
  const discomfortCount = summary?.training3d.authorized ? summary.training3d.discomfortCount : 0

  if (discomfortCount > 0) {
    return {
      tone: 'rest',
      text: `${greeting}。近 3 天有不适记录，今天先量力而行，刚练完记得补水和拉伸～`,
    }
  }
  if (pendingCount > 0) {
    return {
      tone: 'remind',
      text: `${greeting}。今天还有 ${pendingCount} 个待打卡课次，练完记得回来打卡～`,
    }
  }
  const weatherText = weather?.weather ?? ''
  if (/雨|雪|雷/.test(weatherText)) {
    return {
      tone: 'rest',
      text: `${greeting}。${weatherText}，建议把运动改到室内，出门记得带伞～`,
    }
  }
  const temperature = weather?.temperature ? Number(weather.temperature) : Number.NaN
  if (Number.isFinite(temperature) && temperature <= 12) {
    return {
      tone: 'rest',
      text: `${greeting}。降温了，训练前先活动开，注意保暖，刚练完记得补水和拉伸～`,
    }
  }
  if (Number.isFinite(temperature) && temperature >= 30) {
    return {
      tone: 'remind',
      text: `${greeting}。天气偏热，训练时少量多次补水，别硬撑～`,
    }
  }
  if (summary?.consents.training && summary.training3d.authorized && summary.training3d.loggedCount > 0) {
    return {
      tone: 'happy',
      text: `${greeting}。刚练完记得补水和拉伸～`,
    }
  }
  const casual = ['今天过得怎么样？', '今天也记得好好吃饭呀。', '慢慢来，按自己的节奏就好。'][now.getDate() % 3]
  return {
    tone: now.getHours() >= 22 || now.getHours() < 5 ? 'rest' : 'happy',
    text: `${greeting}，小析在呢。${casual}`,
  }
}

export function buildAssistantAdvice(
  weather: AssistantWeatherView | null,
  summary: AssistantDailySummaryView | null,
): string {
  const hasSession = Boolean(summary && summary.consents.training && summary.todaySessions.length > 0)
  const sessionCount = hasSession && summary ? summary.todaySessions.length : 0
  if (!weather) {
    return hasSession
      ? `今天还有 ${sessionCount} 个待执行课次；天气信息尚未加载，出门前请自行确认天气并做好热身与补水。`
      : '天气信息尚未加载，出门运动前请自行确认天气与场地安全。'
  }
  if (weather.degraded) {
    return hasSession
      ? `今天还有 ${sessionCount} 个待执行课次；${weather.advice || '天气暂不可用，请以现场天气为准。'}`
      : weather.advice || '天气暂不可用，请以现场天气为准。'
  }
  const base = weather.advice || '请结合现场天气安排运动。'
  if (hasSession) {
    return `今天待执行 ${sessionCount} 个课次；${base} 训练前充分热身，及时补水，如有不适应立即停止并联系体育教师或校医。`
  }
  return `${base} 今天暂无待执行课次，可安排轻量活动与拉伸。`
}

export function completionPercent(summary: AssistantDailySummaryView | null): number {
  const rate = summary?.weekProgress?.completionRate
  if (typeof rate !== 'number' || Number.isNaN(rate)) {
    return 0
  }
  return Math.max(0, Math.min(100, Math.round(rate * 10) / 10))
}

export function assistantSourceLabel(source: string, aiGenerated: boolean): string {
  if (source === 'MODEL' && aiGenerated) {
    return '大模型生成 · 已通过输出校验'
  }
  if (source === 'SAFETY') {
    return '安全引导 · 固定文案'
  }
  return '规则模板 · 未使用模型输出'
}

export function formatAssistantTime(value: string | null | undefined): string {
  if (!value) {
    return '—'
  }
  const normalized = value.replace('T', ' ')
  return normalized.length >= 16 ? normalized.slice(0, 16) : normalized
}

export type AssistantWeatherStatus = 'idle' | 'loading' | 'error'
export type AssistantSummaryStatus = 'idle' | 'loading' | 'error'
export type AssistantQuickQuestionKey = 'training' | 'weather' | 'tired'

export interface AssistantQuickAction {
  label: string
  path: string
}

export interface AssistantQuickReply {
  answer: string
  action: AssistantQuickAction | null
}

const WEATHER_UNAVAILABLE_PATTERN = /暂不可用|未知/

function firstNumber(value: string | null | undefined): number | null {
  if (!value) {
    return null
  }
  const match = /-?\d+/.exec(value)
  if (!match) {
    return null
  }
  const parsed = Number(match[0])
  return Number.isFinite(parsed) ? parsed : null
}

function weatherUnavailable(weather: AssistantWeatherView | null, status: AssistantWeatherStatus): boolean {
  if (status === 'error' || !weather) {
    return true
  }
  if (weather.degraded) {
    return true
  }
  return !weather.weather || WEATHER_UNAVAILABLE_PATTERN.test(weather.weather)
}

function windPhrase(weather: AssistantWeatherView): string {
  const power = firstNumber(weather.windPower)
  if (power === null) {
    return ''
  }
  return power <= 3 ? '微风' : `风力 ${power} 级`
}

export function assistantTimeGreeting(now: Date = new Date()): string {
  const hour = now.getHours()
  if (hour >= 5 && hour < 11) {
    return '早上好'
  }
  if (hour >= 11 && hour < 14) {
    return '中午好'
  }
  if (hour >= 14 && hour < 18) {
    return '下午好'
  }
  if (hour >= 18 && hour < 23) {
    return '晚上好'
  }
  return '夜深了'
}

function greetingWeatherPhrase(weather: AssistantWeatherView | null, status: AssistantWeatherStatus): string {
  if (status === 'loading' && !weather) {
    return '先让我看看天气，稍等一下下～'
  }
  if (weatherUnavailable(weather, status)) {
    return '暂时没拉到天气信息，出门运动前记得看看窗外哦～'
  }
  const current = weather as AssistantWeatherView
  const name = current.weather
  const temperature = firstNumber(current.temperature)
  const power = firstNumber(current.windPower)
  if (/雪|冰雹/.test(name)) {
    return '今天有雪，气温偏低，建议先在室内做些轻松训练，注意保暖。'
  }
  if (/雷/.test(name)) {
    return '今天有雷雨，建议先在室内做些轻松训练，出门注意安全。'
  }
  if (/雨/.test(name)) {
    if (temperature !== null && temperature < 15) {
      return '今天有雨，气温偏低，建议先在室内做些轻松训练，注意保暖。'
    }
    const detail = temperature !== null ? `今天有雨，${temperature}℃，` : '今天有雨，'
    return `${detail}建议先在室内做些轻松训练，出门记得带伞。`
  }
  if (/霾|雾/.test(name)) {
    return `今天有${name}，能见度可能不太好，建议先在室内活动。`
  }
  const core = `今天${name}${temperature !== null ? ` ${temperature}℃` : ''}`
  if (power !== null && power >= 6) {
    return `${core}，风有点大（${power} 级），出门运动注意防风～`
  }
  const wind = windPhrase(current)
  const base = `${core}${wind ? `，${wind}` : ''}`
  if (temperature !== null && temperature >= 30) {
    return `${base}，天气有点热，户外活动尽量避开正午，注意补水～`
  }
  if (temperature !== null && temperature < 10) {
    return `${base}，天有点凉，出门运动记得穿暖一点～`
  }
  return `${base}，挺适合出去活动一下～`
}

/** 面板打开时的首条问候：按当前时段 + 实时/降级天气拼装；加载中/降级/失败都有独立措辞。 */
export function buildAssistantGreeting(
  weather: AssistantWeatherView | null,
  now: Date = new Date(),
  weatherStatus: AssistantWeatherStatus = 'idle',
): string {
  return `嗨，我是小析！${assistantTimeGreeting(now)}，今天过得怎么样？${greetingWeatherPhrase(weather, weatherStatus)}`
}

function trainingQuickReply(
  summary: AssistantDailySummaryView | null,
  status: AssistantSummaryStatus,
): AssistantQuickReply {
  const planAction: AssistantQuickAction = { label: '去今日计划', path: '/student/growth/plan' }
  if (!summary) {
    return {
      answer: status === 'error'
        ? '今天的概览没加载出来，可以先去「今日计划」看看～'
        : '我正在整理你今天的安排，稍等一下下～也可以直接去「今日计划」查看。',
      action: planAction,
    }
  }
  if (!summary.growthEnabled) {
    return { answer: '综合提升功能现在没开启，暂时看不到训练计划。', action: null }
  }
  if (!summary.consents.training) {
    return {
      answer: '你还没开启训练授权，我看不到今天的课次。需要的话去授权设置打开就行。',
      action: { label: '去授权设置', path: '/student/growth/consents' },
    }
  }
  if (summary.todaySessions.length === 0) {
    return { answer: '今天没有待执行课次，不用有负担，散散步、做点拉伸就很好～', action: planAction }
  }
  const details = summary.todaySessions
    .map((session) => {
      const time = session.startTime || '--:--'
      const duration = session.durationMinutes ? `（${session.durationMinutes} 分钟）` : ''
      return `${time} ${session.templateName}${duration}`
    })
    .join('、')
  return {
    answer: `今天有 ${summary.todaySessions.length} 个待执行课次：${details}。按自己的节奏来，练完记得打卡～`,
    action: planAction,
  }
}

function weatherRunQuickReply(
  weather: AssistantWeatherView | null,
  status: AssistantWeatherStatus,
): AssistantQuickReply {
  if (status === 'loading' && !weather) {
    return { answer: '天气我还在看，稍等一下下～着急的话，出门前看看窗外更稳妥。', action: null }
  }
  if (weatherUnavailable(weather, status)) {
    return {
      answer: '天气暂时没拉到，出门前看看窗外或天气应用更稳妥；不确定的话，先做室内轻松活动也可以。',
      action: null,
    }
  }
  const current = weather as AssistantWeatherView
  const name = current.weather
  const temperature = firstNumber(current.temperature)
  const power = firstNumber(current.windPower)
  const wind = windPhrase(current)
  if (/雨|雪|冰雹|雷/.test(name)) {
    return { answer: `今天${name}，不太适合户外跑，改在室内做点轻松训练更合适。`, action: null }
  }
  if (power !== null && power >= 6) {
    return { answer: '风有点大，户外跑会辛苦一些，建议改室内或找避风的地方。', action: null }
  }
  if (temperature !== null && temperature >= 30) {
    return { answer: `今天 ${temperature}℃，偏热，想跑的话尽量挑早晚凉快点的时候，记得补水。`, action: null }
  }
  if (temperature !== null && temperature <= 5) {
    return { answer: `今天 ${temperature}℃，有点冷，户外跑前多热身一会儿，注意保暖。`, action: null }
  }
  return {
    answer: `今天${name}${temperature !== null ? ` ${temperature}℃` : ''}${wind ? `，${wind}` : ''}，挺适合出去跑一跑的，记得先热身、及时补水～`,
    action: null,
  }
}

/** 欢迎区快捷提问的回复；周报入口由组件直接跳转，不在此处生成回复。 */
export function buildAssistantQuickReply(
  key: AssistantQuickQuestionKey,
  weather: AssistantWeatherView | null,
  summary: AssistantDailySummaryView | null,
  statuses: { weather?: AssistantWeatherStatus; summary?: AssistantSummaryStatus } = {},
): AssistantQuickReply {
  if (key === 'training') {
    return trainingQuickReply(summary, statuses.summary ?? 'idle')
  }
  if (key === 'weather') {
    return weatherRunQuickReply(weather, statuses.weather ?? 'idle')
  }
  return {
    answer: '辛苦啦，累了就先别硬撑。今天可以只做点轻松的拉伸，或者干脆休息一下；如果身体有明显不适，记得告诉体育教师或校医。',
    action: null,
  }
}
