<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowRight, Close, Promotion, Refresh } from '@element-plus/icons-vue'
import {
  ASSISTANT_CHAT_DISCLAIMER,
  ASSISTANT_DEFAULT_ADCODE,
  ASSISTANT_DISCLAIMER_FALLBACK,
  ASSISTANT_MOOD_TAGS,
  fetchAssistantDailySummary,
  fetchAssistantWeather,
  generateAssistantMoodHint,
  sendAssistantChat,
  type AssistantChatTurn,
  type AssistantDailySummaryView,
  type AssistantMoodHintView,
  type AssistantMoodTag,
  type AssistantWeatherView,
} from '@/api/assistant'
import XiaoXiMascot from '@/components/XiaoXiMascot.vue'
import {
  ASSISTANT_DRAG_THRESHOLD,
  ASSISTANT_EDGE_SNAP,
  ASSISTANT_FAB_MARGIN,
  ASSISTANT_GREETING_DURATION,
  assistantSourceLabel,
  buildAssistantAdvice,
  buildAssistantGreeting,
  buildAssistantProactiveGreeting,
  buildAssistantQuickReply,
  clampAssistantPosition,
  completionPercent,
  formatAssistantTime,
  isAssistantGreetingMutedToday,
  loadAssistantPosition,
  muteAssistantGreetingToday,
  preloadAssistantMascots,
  saveAssistantPosition,
  snapAssistantPosition,
  type AssistantMascotState,
  type AssistantPosition,
  type AssistantQuickReply,
  type AssistantSize,
  type AssistantSummaryStatus,
  type AssistantViewport,
  type AssistantWeatherStatus,
} from '@/utils/assistant'

const route = useRoute()
const router = useRouter()

interface ChatMessage {
  id: number
  role: 'user' | 'assistant'
  content: string
  source?: string
  aiGenerated?: boolean
  disclaimer?: string
  safetyGuidance?: string | null
}

const CHAT_HISTORY_MESSAGES = 16

const visible = ref(false)
const weather = ref<AssistantWeatherView | null>(null)
const weatherLoading = ref(false)
const weatherError = ref('')
const summary = ref<AssistantDailySummaryView | null>(null)
const summaryLoading = ref(false)
const summaryError = ref('')
const moodHint = ref<AssistantMoodHintView | null>(null)
const moodLoading = ref(false)
const moodError = ref('')
const selectedMood = ref<AssistantMoodTag | null>(null)
const chatMessages = ref<ChatMessage[]>([])
const chatDraft = ref('')
const chatLoading = ref(false)
const chatError = ref('')
const chatPendingText = ref('')
const chatRetryText = ref('')
const chatMessagesRef = ref<HTMLElement | null>(null)
let chatMessageSeq = 0
let chatRequestSeq = 0
const fabHovered = ref(false)
const reactionState = ref<AssistantMascotState | null>(null)
const reactionText = ref('')
const pokeTick = ref(0)
const greetingNow = ref(new Date())
const activeQuestion = ref<{ key: Exclude<QuickQuestion['key'], 'report'>; label: string } | null>(null)
const initialViewport: AssistantViewport = {
  width: window.innerWidth || 1024,
  height: window.innerHeight || 768,
}
const viewport = ref<AssistantViewport>(initialViewport)
const fabSize = ref<AssistantSize>({ width: 104, height: 56 })
const position = ref<AssistantPosition>(
  clampAssistantPosition(
    loadAssistantPosition() ?? {
      x: initialViewport.width - 104 - 24,
      y: initialViewport.height - 56 - 24,
    },
    fabSize.value,
    initialViewport,
  ),
)
const fabRef = ref<HTMLButtonElement | null>(null)
const greetingVisible = ref(false)
const greetingPaused = ref(false)
const dragging = ref(false)
let reactionTimer: number | undefined
let pokeIndex = 0
let greetingTimer: number | undefined
let greetingStartedAt = 0
let greetingRemaining = ASSISTANT_GREETING_DURATION
let suppressNextClick = false
let suppressClickTimer: number | undefined
let dragState: {
  pointerId: number
  startX: number
  startY: number
  originX: number
  originY: number
  moved: boolean
} | null = null
let loadingAll = false
let lastLoadedAt = 0
const pokeReactions: Array<{ state: AssistantMascotState; text: string }> = [
  { state: 'happy', text: '收到！小析给你比个心，今天也一起加油。' },
  { state: 'remind', text: '我在认真记着你的待办，训练结束后别忘了打卡。' },
  { state: 'rest', text: '累了就停一停，和小析一起深呼吸一下。' },
  { state: 'idle', text: '我在这里陪你，随时可以让我帮你看看今天的状态。' },
]

const quickLinks = [
  { label: '今日计划', hint: '查看与打卡', path: '/student/growth/plan' },
  { label: '饮食参考', hint: '校内校外营养', path: '/student/growth/meals' },
  { label: '我的周报', hint: '每周复盘', path: '/student/growth/reviews' },
  { label: '附近运动场所', hint: '实景与筛选', path: '/student/ext/venues' },
  { label: '通知中心', hint: '全部消息', path: '/notifications' },
  { label: '授权设置', hint: '训练 / 营养', path: '/student/growth/consents' },
]

const quickQuestions = [
  { key: 'training', label: '今天练什么？' },
  { key: 'weather', label: '今天适合户外跑吗？' },
  { key: 'tired', label: '我今天有点累' },
  { key: 'report', label: '看看本周周报' },
] as const
type QuickQuestion = (typeof quickQuestions)[number]

const chatQuickQuestions = [
  '我今天练什么？',
  '怎么提高 50 米跑？',
  '今天适合户外跑吗？',
  '最近成绩的短板是什么？',
] as const

const advice = computed(() => buildAssistantAdvice(weather.value, summary.value))
const weatherStatus = computed<AssistantWeatherStatus>(() => {
  if (weatherError.value) return 'error'
  if (weatherLoading.value && !weather.value) return 'loading'
  return 'idle'
})
const summaryStatus = computed<AssistantSummaryStatus>(() => {
  if (summaryError.value) return 'error'
  if (summaryLoading.value && !summary.value) return 'loading'
  return 'idle'
})
const greeting = computed(() => buildAssistantGreeting(weather.value, greetingNow.value, weatherStatus.value))
const quickReply = computed<AssistantQuickReply | null>(() => {
  const question = activeQuestion.value
  if (!question) return null
  return buildAssistantQuickReply(question.key, weather.value, summary.value, {
    weather: weatherStatus.value,
    summary: summaryStatus.value,
  })
})
const moodPreviewState = computed<AssistantMascotState | null>(() => {
  if (selectedMood.value === '轻松') return 'happy'
  if (selectedMood.value === '疲惫' || selectedMood.value === '焦虑') return 'rest'
  if (selectedMood.value === '一般') return 'idle'
  return null
})
const isRestWeather = computed(() => {
  const current = weather.value
  if (!current) return false
  if (/雨|雪|雷|降温|寒潮|寒冷/.test(`${current.weather} ${current.advice}`)) return true
  if (current.temperature === null || current.temperature === '') return false
  const temperature = Number(current.temperature)
  return Number.isFinite(temperature) && temperature <= 10
})
/** 动态头像状态：互动反馈 > 心情预览 > 雨天/降温休息 > 状态完成开心 > 待办/周报提醒 > 悬停开心 > 待机。 */
const mascotState = computed<AssistantMascotState>(() => {
  if (reactionState.value) return reactionState.value
  if (moodPreviewState.value) return moodPreviewState.value
  if (isRestWeather.value) return 'rest'
  if (moodHint.value) {
    return moodHint.value.moodTag === '疲惫' || moodHint.value.moodTag === '焦虑' ? 'rest' : 'happy'
  }
  if (summary.value?.weekProgress?.completionRate === 100) return 'happy'
  if (
    summary.value
    && (summary.value.todaySessions.length > 0
      || summary.value.unreadNotifications > 0
      || summary.value.weeklyReview !== null)
  ) {
    return 'remind'
  }
  if (fabHovered.value && !visible.value) return 'happy'
  return 'idle'
})
const proactiveGreeting = computed(() =>
  buildAssistantProactiveGreeting({ weather: weather.value, summary: summary.value }),
)
const fabStyle = computed<Record<string, string>>(() => ({
  left: `${position.value.x}px`,
  top: `${position.value.y}px`,
}))
const panelStyle = computed<Record<string, string>>((): Record<string, string> => {
  const width = Math.max(0, Math.min(390, viewport.value.width - 24))
  const left = Math.min(
    Math.max(position.value.x + fabSize.value.width - width, 12),
    Math.max(12, viewport.value.width - width - 12),
  )
  const gap = 10
  const belowTop = position.value.y + fabSize.value.height + gap
  const belowSpace = viewport.value.height - belowTop - 12
  const aboveSpace = position.value.y - gap - 12
  if (belowSpace >= aboveSpace) {
    return {
      left: `${left}px`,
      top: `${Math.max(12, belowTop)}px`,
      width: `${width}px`,
      maxHeight: `${Math.max(120, belowSpace)}px`,
    }
  }
  return {
    left: `${left}px`,
    bottom: `${Math.max(12, viewport.value.height - position.value.y + gap)}px`,
    width: `${width}px`,
    maxHeight: `${Math.max(120, aboveSpace)}px`,
  }
})
const greetingBubbleStyle = computed<Record<string, string>>((): Record<string, string> => {
  const width = Math.min(260, Math.max(160, viewport.value.width - 24))
  const left = Math.min(
    Math.max(position.value.x + fabSize.value.width - width, 12),
    Math.max(12, viewport.value.width - width - 12),
  )
  if (position.value.y > 140) {
    return {
      left: `${left}px`,
      bottom: `${viewport.value.height - position.value.y + 10}px`,
      width: `${width}px`,
    }
  }
  return {
    left: `${left}px`,
    top: `${position.value.y + fabSize.value.height + 10}px`,
    width: `${width}px`,
  }
})
const percent = computed(() => completionPercent(summary.value))
const temperatureText = computed(() => (weather.value?.temperature ? `${weather.value.temperature}°` : '—'))
const weekText = computed(() => summary.value?.weekProgress?.completionRateText || '暂无到期任务')
const trainingLoadText = computed(() => {
  const training = summary.value?.training3d
  if (!training || !training.authorized) return '未授权'
  return training.loadSum === null ? '暂无' : `${training.loadSum}`
})
const dietText = computed(() => {
  const diet = summary.value?.diet3d
  if (!diet || !diet.authorized) return '未授权'
  if (!diet.selectionCount) return '近 3 天暂无记录'
  return `${diet.energyKcal ?? 0} 千卡 · 蛋白质 ${diet.proteinG ?? 0} g`
})

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

async function loadWeather(): Promise<void> {
  weatherLoading.value = true
  weatherError.value = ''
  try {
    weather.value = await fetchAssistantWeather(ASSISTANT_DEFAULT_ADCODE)
  } catch (error) {
    weatherError.value = errorMessage(error, '天气加载失败，请稍后重试')
  } finally {
    weatherLoading.value = false
  }
}

async function loadSummary(): Promise<void> {
  summaryLoading.value = true
  summaryError.value = ''
  try {
    summary.value = await fetchAssistantDailySummary()
  } catch (error) {
    summaryError.value = errorMessage(error, '今日概览加载失败，请稍后重试')
  } finally {
    summaryLoading.value = false
  }
}

async function refreshAll(force = false): Promise<void> {
  if (loadingAll) {
    return
  }
  if (!force && lastLoadedAt > 0 && Date.now() - lastLoadedAt < 30_000) {
    return
  }
  loadingAll = true
  try {
    await Promise.all([loadWeather(), loadSummary()])
    lastLoadedAt = Date.now()
  } finally {
    loadingAll = false
  }
}

function showReaction(state: AssistantMascotState, text: string, duration = 2400): void {
  reactionState.value = state
  reactionText.value = text
  if (reactionTimer) window.clearTimeout(reactionTimer)
  reactionTimer = window.setTimeout(() => {
    reactionState.value = null
    reactionText.value = ''
  }, duration)
}

function pokeMascot(): void {
  const reaction = pokeReactions[pokeIndex % pokeReactions.length]
  pokeIndex += 1
  pokeTick.value += 1
  showReaction(reaction.state, reaction.text)
}

function manualRefresh(): void {
  showReaction('remind', '收到，小析马上重新整理今天的天气和待办。', 1800)
  void refreshAll(true)
}

function togglePanel(): void {
  visible.value = !visible.value
}

function closePanel(): void {
  visible.value = false
}

function toggleMood(tag: AssistantMoodTag): void {
  selectedMood.value = selectedMood.value === tag ? null : tag
  if (reactionState.value) {
    reactionState.value = null
    reactionText.value = ''
    if (reactionTimer) {
      window.clearTimeout(reactionTimer)
      reactionTimer = undefined
    }
  }
  if (selectedMood.value) {
    // 一键心情打卡：选择标签后立即生成温和的状态参考，不再需要二次点击。
    void generateMood(true)
  }
}

function buildLocalMoodFallback(): AssistantMoodHintView {
  const consents = summary.value?.consents ?? { training: false, nutrition: false }
  const discomfortCount = summary.value?.training3d.authorized ? summary.value.training3d.discomfortCount : 0
  let hint: string
  if (selectedMood.value === '焦虑') {
    hint = '你选择了“焦虑”，这只是状态相关性参考：先放慢节奏，做几次舒缓呼吸，必要时和信任的人聊聊。'
  } else if (discomfortCount > 0) {
    hint = '近 3 天打卡中出现过身体不适，请先把恢复放在首位，暂停高强度训练，必要时联系体育教师或校医。'
  } else if (selectedMood.value === '疲惫') {
    hint = '你选择了“疲惫”，可能和近期训练负荷、作息或饮食有关；先补足睡眠、水分与正餐，训练可以适当减量。'
  } else if (selectedMood.value === '轻松') {
    hint = '你选择了“轻松”，近期记录整体较平稳，可以继续保持规律作息与适量运动。'
  } else if (consents.training && consents.nutrition) {
    hint = '小析暂时没连上模型，先按近期训练负荷与饮食记录给你一句温和提醒：规律作息、补足水分与正餐，量力而行。'
  } else {
    hint = '小析暂时没连上模型，先给你一句温和提醒：规律作息、适量活动、记得补水，身体不适请及时告诉老师或校医。'
  }
  const safetyTriggered = selectedMood.value === '焦虑' || discomfortCount > 0
  return {
    hint,
    source: 'RULE',
    aiGenerated: false,
    modelName: 'local-fallback-v1',
    fallbackReason: 'REQUEST_FAILED',
    disclaimer: ASSISTANT_DISCLAIMER_FALLBACK,
    safetyGuidance: safetyTriggered
      ? '如有持续身体不适或明显情绪困扰，请暂停训练，并向体育教师、校医或学校心理中心寻求支持。'
      : null,
    moodTag: selectedMood.value,
    consents,
    usedDimensions: [],
    generatedAt: new Date().toISOString(),
  }
}

async function generateMood(silent: boolean): Promise<void> {
  if (moodLoading.value) return
  moodLoading.value = true
  moodError.value = ''
  try {
    moodHint.value = await generateAssistantMoodHint(selectedMood.value)
    if (!silent) {
      showReaction('happy', '状态参考生成好啦，小析陪你按自己的节奏来。', 2200)
    }
  } catch (error) {
    moodHint.value = buildLocalMoodFallback()
    moodError.value = '状态参考服务暂不可用，已先使用本地温和模板。'
  } finally {
    moodLoading.value = false
  }
}

function handleGenerateMood(): void {
  void generateMood(false)
}

function go(path: string): void {
  visible.value = false
  void router.push(path)
}

function askQuick(question: QuickQuestion): void {
  if (question.key === 'report') {
    go('/student/growth/reviews')
    return
  }
  activeQuestion.value = { key: question.key, label: question.label }
}

function chatHistoryPayload(): AssistantChatTurn[] {
  return chatMessages.value.slice(-CHAT_HISTORY_MESSAGES).map((message) => ({
    role: message.role,
    content: message.content,
  }))
}

function scrollChatToBottom(): void {
  const element = chatMessagesRef.value
  if (element) {
    element.scrollTop = element.scrollHeight
  }
}

async function sendChatMessage(rawText: string): Promise<void> {
  const text = rawText.trim()
  if (!text || chatLoading.value) {
    return
  }
  const seq = ++chatRequestSeq
  const history = chatHistoryPayload()
  chatLoading.value = true
  chatError.value = ''
  chatRetryText.value = ''
  chatPendingText.value = text
  void nextTick(scrollChatToBottom)
  try {
    const response = await sendAssistantChat({ message: text, history })
    if (seq !== chatRequestSeq) {
      return
    }
    chatMessages.value.push(
      {
        id: ++chatMessageSeq,
        role: 'user',
        content: text,
      },
      {
        id: ++chatMessageSeq,
        role: 'assistant',
        content: response.reply,
        source: response.source,
        aiGenerated: response.aiGenerated,
        disclaimer: response.disclaimer || ASSISTANT_CHAT_DISCLAIMER,
        safetyGuidance: response.safetyGuidance,
      },
    )
    if (chatDraft.value.trim() === text) {
      chatDraft.value = ''
    }
  } catch (error) {
    if (seq !== chatRequestSeq) {
      return
    }
    chatError.value = errorMessage(error, '问答暂时不可用，请稍后重试')
    chatRetryText.value = text
  } finally {
    if (seq === chatRequestSeq) {
      chatLoading.value = false
      chatPendingText.value = ''
      void nextTick(scrollChatToBottom)
    }
  }
}

function handleSendChat(): void {
  void sendChatMessage(chatDraft.value)
}

function askChatQuestion(question: string): void {
  void sendChatMessage(question)
}

function retryChat(): void {
  if (chatRetryText.value) {
    void sendChatMessage(chatRetryText.value)
  }
}

function clearChat(): void {
  chatRequestSeq += 1
  chatMessages.value = []
  chatDraft.value = ''
  chatError.value = ''
  chatPendingText.value = ''
  chatRetryText.value = ''
  chatLoading.value = false
}

function measureFabSize(): void {
  const element = fabRef.value
  if (!element) {
    return
  }
  const rect = element.getBoundingClientRect()
  if (rect.width > 0 && rect.height > 0) {
    fabSize.value = { width: Math.round(rect.width), height: Math.round(rect.height) }
  }
}

function restorePosition(): void {
  const width = window.innerWidth || 1024
  const height = window.innerHeight || 768
  viewport.value = { width, height }
  measureFabSize()
  const saved = loadAssistantPosition()
  const fallback = {
    x: width - fabSize.value.width - 24,
    y: height - fabSize.value.height - 24,
  }
  position.value = clampAssistantPosition(saved ?? fallback, fabSize.value, viewport.value)
}

function handleWindowResize(): void {
  viewport.value = {
    width: window.innerWidth || 1024,
    height: window.innerHeight || 768,
  }
  measureFabSize()
  position.value = clampAssistantPosition(position.value, fabSize.value, viewport.value)
}

function clearGreetingTimer(): void {
  if (greetingTimer !== undefined) {
    window.clearTimeout(greetingTimer)
    greetingTimer = undefined
  }
}

function startGreetingCountdown(duration: number): void {
  clearGreetingTimer()
  greetingPaused.value = false
  greetingStartedAt = Date.now()
  greetingRemaining = Math.max(0, duration)
  greetingTimer = window.setTimeout(() => {
    greetingTimer = undefined
    greetingVisible.value = false
    greetingPaused.value = false
    greetingRemaining = ASSISTANT_GREETING_DURATION
  }, greetingRemaining)
}

function pauseGreetingCountdown(): void {
  if (!greetingVisible.value || greetingPaused.value) {
    return
  }
  greetingPaused.value = true
  if (greetingTimer !== undefined) {
    window.clearTimeout(greetingTimer)
    greetingTimer = undefined
    greetingRemaining = Math.max(0, greetingRemaining - (Date.now() - greetingStartedAt))
  }
}

function resumeGreetingCountdown(): void {
  if (!greetingVisible.value || !greetingPaused.value) {
    return
  }
  greetingPaused.value = false
  if (greetingRemaining <= 0) {
    greetingVisible.value = false
    greetingRemaining = ASSISTANT_GREETING_DURATION
    return
  }
  startGreetingCountdown(greetingRemaining)
}

function dismissGreeting(): void {
  greetingVisible.value = false
  greetingPaused.value = false
  clearGreetingTimer()
  greetingRemaining = ASSISTANT_GREETING_DURATION
}

function dismissGreetingToday(): void {
  muteAssistantGreetingToday()
  dismissGreeting()
}

function maybeShowGreeting(): void {
  if (visible.value || isAssistantGreetingMutedToday()) {
    return
  }
  greetingVisible.value = true
  startGreetingCountdown(ASSISTANT_GREETING_DURATION)
}

function openFromGreeting(): void {
  dismissGreeting()
  if (!visible.value) {
    visible.value = true
  }
}

function cleanupDragListeners(): void {
  window.removeEventListener('pointermove', onFabPointerMove)
  window.removeEventListener('pointerup', onFabPointerUp)
  window.removeEventListener('pointercancel', onFabPointerUp)
}

function onFabPointerDown(event: PointerEvent): void {
  if (event.button > 0 || dragState) {
    return
  }
  dragState = {
    pointerId: event.pointerId ?? 0,
    startX: event.clientX,
    startY: event.clientY,
    originX: position.value.x,
    originY: position.value.y,
    moved: false,
  }
  window.addEventListener('pointermove', onFabPointerMove)
  window.addEventListener('pointerup', onFabPointerUp)
  window.addEventListener('pointercancel', onFabPointerUp)
}

function onFabPointerMove(event: PointerEvent): void {
  const state = dragState
  if (!state || (event.pointerId ?? 0) !== state.pointerId) {
    return
  }
  const dx = event.clientX - state.startX
  const dy = event.clientY - state.startY
  if (!state.moved) {
    if (Math.hypot(dx, dy) < ASSISTANT_DRAG_THRESHOLD) {
      return
    }
    state.moved = true
    dragging.value = true
    suppressNextClick = true
    dismissGreeting()
  }
  if (event.cancelable) {
    event.preventDefault()
  }
  position.value = clampAssistantPosition(
    { x: state.originX + dx, y: state.originY + dy },
    fabSize.value,
    viewport.value,
  )
}

function onFabPointerUp(): void {
  const state = dragState
  if (!state) {
    return
  }
  const moved = state.moved
  cleanupDragListeners()
  dragState = null
  dragging.value = false
  if (!moved) {
    return
  }
  position.value = snapAssistantPosition(
    position.value,
    fabSize.value,
    viewport.value,
    ASSISTANT_FAB_MARGIN,
    ASSISTANT_EDGE_SNAP,
  )
  saveAssistantPosition(position.value)
  if (suppressClickTimer !== undefined) {
    window.clearTimeout(suppressClickTimer)
  }
  suppressClickTimer = window.setTimeout(() => {
    suppressNextClick = false
    suppressClickTimer = undefined
  }, 400)
}

function onFabClick(): void {
  if (suppressNextClick) {
    suppressNextClick = false
    if (suppressClickTimer !== undefined) {
      window.clearTimeout(suppressClickTimer)
      suppressClickTimer = undefined
    }
    return
  }
  togglePanel()
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && visible.value) {
    event.preventDefault()
    closePanel()
  }
}

watch(visible, (open) => {
  if (open) {
    dismissGreeting()
    greetingNow.value = new Date()
    activeQuestion.value = null
    void refreshAll()
  }
})

watch(() => route.fullPath, () => {
  if (visible.value) {
    visible.value = false
  }
})

onMounted(() => {
  preloadAssistantMascots()
  window.addEventListener('keydown', handleKeydown)
  window.addEventListener('resize', handleWindowResize)
  restorePosition()
  void refreshAll()
  maybeShowGreeting()
})

onBeforeUnmount(() => {
  chatRequestSeq += 1
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('resize', handleWindowResize)
  cleanupDragListeners()
  clearGreetingTimer()
  if (reactionTimer) window.clearTimeout(reactionTimer)
  if (suppressClickTimer !== undefined) window.clearTimeout(suppressClickTimer)
})
</script>

<template>
  <div class="xiaoxi-root">
    <Transition name="xiaoxi-panel">
      <section
        v-if="visible"
        id="xiaoxi-panel"
        class="xiaoxi-panel"
        :style="panelStyle"
        role="dialog"
        aria-label="小析助手"
      >
        <header class="xiaoxi-panel__head">
          <div class="xiaoxi-brand">
            <button
              type="button"
              class="xiaoxi-brand__mascot"
              aria-label="戳一戳小析"
              title="戳一戳小析"
              @click="pokeMascot"
            >
              <XiaoXiMascot :key="pokeTick" :state="mascotState" />
            </button>
            <div class="xiaoxi-brand__text">
              <strong>小析</strong>
              <span>体质健康助手 · 仅本人数据</span>
            </div>
          </div>
          <div class="xiaoxi-panel__actions">
            <button
              type="button"
              class="xiaoxi-icon-btn"
              :disabled="weatherLoading || summaryLoading"
              aria-label="刷新小析数据"
              title="刷新数据"
              @click="manualRefresh"
            >
              <el-icon :class="{ 'xiaoxi-spin': weatherLoading || summaryLoading }" aria-hidden="true">
                <Refresh />
              </el-icon>
            </button>
            <button
              type="button"
              class="xiaoxi-icon-btn"
              aria-label="关闭小析助手"
              title="关闭"
              @click="closePanel"
            >
              <el-icon aria-hidden="true"><Close /></el-icon>
            </button>
          </div>
          <Transition name="xiaoxi-bubble">
            <div v-if="reactionText" class="xiaoxi-poke-bubble" role="status" aria-live="polite">
              <span class="xiaoxi-poke-bubble__avatar" aria-hidden="true">
                <XiaoXiMascot :state="mascotState" />
              </span>
              <span class="xiaoxi-poke-bubble__text">{{ reactionText }}</span>
            </div>
          </Transition>
        </header>

        <div class="xiaoxi-panel__body">
          <section class="xiaoxi-welcome" aria-label="小析问候与快捷提问">
            <p class="xiaoxi-welcome__greeting" role="status" aria-live="polite">{{ greeting }}</p>
            <div class="xiaoxi-quick" role="group" aria-label="快捷提问">
              <button
                v-for="question in quickQuestions"
                :key="question.key"
                type="button"
                class="xiaoxi-quick__item"
                :class="{ 'xiaoxi-quick__item--active': activeQuestion?.key === question.key }"
                @click="askQuick(question)"
              >
                {{ question.label }}
              </button>
            </div>
            <Transition name="xiaoxi-reply">
              <div v-if="quickReply" class="xiaoxi-reply" aria-live="polite">
                <p class="xiaoxi-reply__question">{{ activeQuestion?.label }}</p>
                <p class="xiaoxi-reply__answer">{{ quickReply.answer }}</p>
                <p class="xiaoxi-reply__disclaimer" role="note">{{ ASSISTANT_CHAT_DISCLAIMER }}</p>
                <button
                  v-if="quickReply.action"
                  type="button"
                  class="xiaoxi-reply__action"
                  @click="go(quickReply.action.path)"
                >
                  {{ quickReply.action.label }}
                  <el-icon aria-hidden="true"><ArrowRight /></el-icon>
                </button>
              </div>
            </Transition>
          </section>

          <section class="xiaoxi-section" aria-label="今日天气与运动建议">
            <div class="xiaoxi-section__head">
              <h3>天气与运动建议</h3>
              <span v-if="weather" class="xiaoxi-muted">{{ weather.city }} · {{ weather.adcode }}</span>
            </div>
            <div v-if="weatherError" class="xiaoxi-error" role="alert">
              <span>{{ weatherError }}</span>
              <button type="button" class="xiaoxi-link-btn" @click="loadWeather">重试</button>
            </div>
            <div v-else-if="weatherLoading && !weather" class="xiaoxi-loading">正在获取天气…</div>
            <template v-else-if="weather">
              <div class="xiaoxi-weather">
                <strong class="xiaoxi-weather__temp">{{ temperatureText }}</strong>
                <div class="xiaoxi-weather__meta">
                  <strong>{{ weather.weather }}</strong>
                  <span>{{ weather.windDirection || '风向未知' }} · {{ weather.windPower || '—' }} 级 · 湿度 {{ weather.humidity || '—' }}%</span>
                </div>
                <span v-if="weather.degraded" class="xiaoxi-chip xiaoxi-chip--warn">
                  {{ weather.demo ? '演示降级' : '天气降级' }}
                </span>
                <span v-else-if="weather.cacheHit" class="xiaoxi-chip">缓存</span>
              </div>
              <p v-if="weather.degraded" class="xiaoxi-note">
                {{ weather.degradedMessage || '天气暂不可用，请以现场天气为准。' }}
              </p>
              <p class="xiaoxi-advice">
                <span class="xiaoxi-advice__label">建议</span>
                <span>{{ advice }}</span>
              </p>
            </template>
            <p v-else class="xiaoxi-empty">暂无天气信息，点击刷新重试。</p>
          </section>

          <section class="xiaoxi-section" aria-label="今日概览">
            <div class="xiaoxi-section__head">
              <h3>今日概览</h3>
              <span v-if="summary" class="xiaoxi-chip">未读 {{ summary.unreadNotifications }}</span>
            </div>
            <div v-if="summaryError" class="xiaoxi-error" role="alert">
              <span>{{ summaryError }}</span>
              <button type="button" class="xiaoxi-link-btn" @click="loadSummary">重试</button>
            </div>
            <div v-else-if="summaryLoading && !summary" class="xiaoxi-loading">正在汇总今日数据…</div>
            <template v-else-if="summary">
              <p v-if="!summary.growthEnabled" class="xiaoxi-empty">综合提升功能当前未开启，今日概览暂不可用。</p>
              <template v-else>
                <div class="xiaoxi-block">
                  <div class="xiaoxi-block__head">
                    <h4>今日待执行课次</h4>
                    <span class="xiaoxi-muted">{{ summary.todaySessions.length }} 个</span>
                  </div>
                  <template v-if="summary.consents.training">
                    <ul v-if="summary.todaySessions.length > 0" class="xiaoxi-list">
                      <li v-for="item in summary.todaySessions" :key="item.sessionId" class="xiaoxi-session">
                        <span class="xiaoxi-session__time">{{ item.startTime || '--:--' }}</span>
                        <div class="xiaoxi-session__body">
                          <strong>{{ item.templateName }}</strong>
                          <span>
                            {{ item.slotLabel }}
                            <template v-if="item.durationMinutes"> · {{ item.durationMinutes }} 分钟</template>
                            <template v-if="item.intensityText"> · 强度 {{ item.intensityText }}</template>
                          </span>
                        </div>
                      </li>
                    </ul>
                    <p v-else class="xiaoxi-empty">今天没有待执行课次，保持规律作息与适量活动即可。</p>
                  </template>
                  <p v-else class="xiaoxi-empty">
                    尚未开启「个性化训练计划与打卡」授权。
                    <button type="button" class="xiaoxi-link-btn" @click="go('/student/growth/consents')">去授权</button>
                  </p>
                </div>

                <div class="xiaoxi-block">
                  <div class="xiaoxi-block__head">
                    <h4>本周完成率</h4>
                    <span v-if="summary.weekProgress" class="xiaoxi-muted">
                      {{ summary.weekStart }} 至 {{ summary.weekEnd }}
                    </span>
                  </div>
                  <template v-if="summary.consents.training && summary.weekProgress">
                    <div class="xiaoxi-progress-row">
                      <strong>{{ weekText }}</strong>
                      <span>已完成 {{ summary.weekProgress.doneCount }} / 到期 {{ summary.weekProgress.dueCount }}</span>
                    </div>
                    <div
                      class="xiaoxi-progress"
                      role="progressbar"
                      :aria-valuenow="percent"
                      aria-valuemin="0"
                      aria-valuemax="100"
                      aria-label="本周训练完成率"
                    >
                      <span class="xiaoxi-progress__fill" :style="{ width: `${percent}%` }"></span>
                    </div>
                    <p v-if="summary.weekProgress.partialCount > 0" class="xiaoxi-note">
                      部分完成 {{ summary.weekProgress.partialCount }} 次，单列展示，不计入完成率。
                    </p>
                  </template>
                  <p v-else class="xiaoxi-empty">训练授权未开启，暂不计算完成率。</p>
                </div>

                <div class="xiaoxi-metrics">
                  <div class="xiaoxi-metric">
                    <span class="xiaoxi-metric__label">近 3 天训练负荷</span>
                    <strong class="xiaoxi-metric__value">{{ trainingLoadText }}</strong>
                    <span class="xiaoxi-metric__sub">
                      {{ summary.training3d.authorized ? '参考单位（分钟×RPE）' : '开启训练授权后汇总' }}
                    </span>
                  </div>
                  <div class="xiaoxi-metric">
                    <span class="xiaoxi-metric__label">近 3 天饮食参考</span>
                    <strong class="xiaoxi-metric__value xiaoxi-metric__value--small">{{ dietText }}</strong>
                    <span class="xiaoxi-metric__sub">
                      <template v-if="summary.diet3d.authorized">
                        覆盖 {{ summary.diet3d.coverageDays }} 天 · {{ summary.diet3d.itemCount }} 道菜
                      </template>
                      <template v-else>开启营养授权后汇总</template>
                    </span>
                  </div>
                </div>

                <div
                  v-if="summary.training3d.authorized && summary.training3d.discomfortCount > 0"
                  class="xiaoxi-safety"
                  role="status"
                >
                  <strong>身体不适提醒</strong>
                  <span>近 3 天有 {{ summary.training3d.discomfortCount }} 次打卡报告不适，请先停止训练，联系体育教师或校医。</span>
                </div>

                <div class="xiaoxi-block">
                  <div class="xiaoxi-block__head">
                    <h4>置顶周报摘要</h4>
                    <button type="button" class="xiaoxi-link-btn" @click="go('/student/growth/reviews')">查看周报</button>
                  </div>
                  <template v-if="!summary.consents.training">
                    <p class="xiaoxi-empty">训练授权未开启，暂不展示周报摘要。</p>
                  </template>
                  <div v-else-if="summary.weeklyReview" class="xiaoxi-review">
                    <div class="xiaoxi-review__meta">
                      <span class="xiaoxi-chip xiaoxi-chip--good">{{ summary.weeklyReview.statusLabel }}</span>
                      <span class="xiaoxi-muted">周起始 {{ summary.weeklyReview.weekStart }}</span>
                    </div>
                    <p>{{ summary.weeklyReview.summary }}</p>
                    <p v-if="summary.weeklyReview.tip" class="xiaoxi-note">建议：{{ summary.weeklyReview.tip }}</p>
                  </div>
                  <p v-else class="xiaoxi-empty">暂无已复核周报，可在周报页生成并等待教师复核。</p>
                </div>

                <ul v-if="summary.notices.length > 0" class="xiaoxi-notices">
                  <li v-for="(notice, index) in summary.notices" :key="index">{{ notice }}</li>
                </ul>
              </template>
            </template>
            <p v-else class="xiaoxi-empty">暂无概览数据，点击刷新重试。</p>
          </section>

          <section class="xiaoxi-section xiaoxi-chat" aria-label="对话问答">
            <div class="xiaoxi-section__head">
              <h3>对话问答</h3>
              <span class="xiaoxi-chip">最近 8 轮</span>
            </div>
            <p class="xiaoxi-chat__intro">
              可以问训练安排、成绩短板、饮食搭配、天气建议或系统操作；只结合你本人的脱敏摘要回答，不发送姓名、学号或证件号。
            </p>
            <div class="xiaoxi-chat__quick" role="group" aria-label="快捷推荐问题">
              <button
                v-for="question in chatQuickQuestions"
                :key="question"
                type="button"
                class="xiaoxi-chat__quick-item"
                :disabled="chatLoading"
                @click="askChatQuestion(question)"
              >
                {{ question }}
              </button>
            </div>
            <div
              v-if="chatMessages.length > 0 || chatLoading"
              ref="chatMessagesRef"
              class="xiaoxi-chat__messages"
              role="log"
              aria-live="polite"
              aria-label="对话记录"
            >
              <template v-for="message in chatMessages" :key="message.id">
                <div
                  class="xiaoxi-chat__message"
                  :class="message.role === 'user' ? 'xiaoxi-chat__message--user' : 'xiaoxi-chat__message--assistant'"
                >
                  <span v-if="message.role === 'assistant'" class="xiaoxi-chat__avatar" aria-hidden="true">
                    <XiaoXiMascot :state="mascotState" />
                  </span>
                  <div
                    class="xiaoxi-chat__bubble"
                    :class="{ 'xiaoxi-chat__bubble--safety': message.source === 'SAFETY' }"
                  >
                    <div v-if="message.role === 'assistant'" class="xiaoxi-chat__ai-label" role="note">
                      {{ message.disclaimer || ASSISTANT_CHAT_DISCLAIMER }}
                    </div>
                    <p class="xiaoxi-chat__text">{{ message.content }}</p>
                    <footer v-if="message.role === 'assistant'" class="xiaoxi-chat__meta">
                      {{ assistantSourceLabel(message.source || 'RULE', Boolean(message.aiGenerated)) }}
                    </footer>
                  </div>
                </div>
              </template>
              <template v-if="chatLoading && chatPendingText">
                <div class="xiaoxi-chat__message xiaoxi-chat__message--user">
                  <div class="xiaoxi-chat__bubble">
                    <p class="xiaoxi-chat__text">{{ chatPendingText }}</p>
                  </div>
                </div>
                <div class="xiaoxi-chat__loading" role="status">
                  <span class="xiaoxi-chat__avatar" aria-hidden="true">
                    <XiaoXiMascot :state="mascotState" />
                  </span>
                  <span>小析正在思考…</span>
                </div>
              </template>
            </div>
            <div v-if="chatError" class="xiaoxi-error" role="alert">
              <span>{{ chatError }}</span>
              <button type="button" class="xiaoxi-link-btn" :disabled="chatLoading" @click="retryChat">重试</button>
            </div>
            <form class="xiaoxi-chat__form" @submit.prevent="handleSendChat">
              <textarea
                v-model="chatDraft"
                class="xiaoxi-chat__input"
                rows="2"
                maxlength="500"
                placeholder="例如：我今天练什么？"
                aria-label="向小析提问"
                :disabled="chatLoading"
              />
              <div class="xiaoxi-chat__foot">
                <span class="xiaoxi-muted">{{ chatDraft.length }}/500</span>
                <div class="xiaoxi-chat__actions">
                  <button
                    type="button"
                    class="xiaoxi-link-btn"
                    :disabled="chatMessages.length === 0 && !chatLoading && !chatError"
                    @click="clearChat"
                  >
                    清空会话
                  </button>
                  <button
                    type="submit"
                    class="xiaoxi-chat__send"
                    :disabled="chatLoading || !chatDraft.trim()"
                    aria-label="发送问题"
                  >
                    <el-icon aria-hidden="true"><Promotion /></el-icon>
                    <span>{{ chatLoading ? '思考中…' : '发送' }}</span>
                  </button>
                </div>
              </div>
            </form>
            <p class="xiaoxi-chat__hint">回答由 AI 或本地规则模板生成，仅供参考，不构成医疗或心理诊断。</p>
          </section>

          <section class="xiaoxi-section" aria-label="状态参考提示">
            <div class="xiaoxi-section__head">
              <h3>状态参考</h3>
              <span class="xiaoxi-chip">相关性参考</span>
            </div>
            <p class="xiaoxi-mood-intro">
              选择此刻的心情标签（可选），小析会结合已授权的训练与饮食摘要，生成 1–2 句状态参考。
            </p>
            <div class="xiaoxi-mood-chips" role="group" aria-label="心情标签">
              <button
                v-for="tag in ASSISTANT_MOOD_TAGS"
                :key="tag"
                type="button"
                class="xiaoxi-mood-chip"
                :class="{ 'xiaoxi-mood-chip--active': selectedMood === tag }"
                :aria-pressed="selectedMood === tag"
                @click="toggleMood(tag)"
              >
                {{ tag }}
              </button>
            </div>
            <button
              type="button"
              class="xiaoxi-primary-btn"
              :disabled="moodLoading"
              @click="handleGenerateMood"
            >
              {{ moodLoading ? '正在生成参考提示…' : '生成状态参考提示' }}
            </button>
            <div v-if="moodError" class="xiaoxi-error" role="alert">
              <span>{{ moodError }}</span>
              <button type="button" class="xiaoxi-link-btn" :disabled="moodLoading" @click="handleGenerateMood">重试</button>
            </div>
            <div v-if="moodHint" class="xiaoxi-mood-result" aria-live="polite">
              <div class="xiaoxi-disclaimer" role="note">
                <strong>{{ moodHint.disclaimer || ASSISTANT_DISCLAIMER_FALLBACK }}</strong>
              </div>
              <p class="xiaoxi-mood-result__text">{{ moodHint.hint }}</p>
              <div v-if="moodHint.safetyGuidance" class="xiaoxi-safety" role="note">
                <strong>安全提示</strong>
                <span>{{ moodHint.safetyGuidance }}</span>
              </div>
              <footer class="xiaoxi-mood-result__meta">
                <span>{{ assistantSourceLabel(moodHint.source, moodHint.aiGenerated) }}</span>
                <span v-if="moodHint.modelName"> · {{ moodHint.modelName }}</span>
                <span> · {{ formatAssistantTime(moodHint.generatedAt) }}</span>
              </footer>
            </div>
            <p v-else class="xiaoxi-note xiaoxi-note--strong">
              {{ ASSISTANT_DISCLAIMER_FALLBACK }}
            </p>
          </section>

          <section class="xiaoxi-section" aria-label="快捷入口">
            <div class="xiaoxi-section__head">
              <h3>快捷入口</h3>
              <span class="xiaoxi-muted">前往对应页面</span>
            </div>
            <div class="xiaoxi-links">
              <button
                v-for="link in quickLinks"
                :key="link.path"
                type="button"
                class="xiaoxi-link"
                @click="go(link.path)"
              >
                <span class="xiaoxi-link__text">
                  <strong>{{ link.label }}</strong>
                  <small>{{ link.hint }}</small>
                </span>
                <el-icon aria-hidden="true"><ArrowRight /></el-icon>
              </button>
            </div>
          </section>
        </div>

        <footer class="xiaoxi-panel__foot">
          小析提供状态相关性参考，不构成医疗或心理诊断。
        </footer>
      </section>
    </Transition>

    <Transition name="xiaoxi-greeting">
      <aside
        v-if="greetingVisible && !visible"
        class="xiaoxi-greeting"
        :style="greetingBubbleStyle"
        aria-label="小析问候"
        @mouseenter="pauseGreetingCountdown"
        @mouseleave="resumeGreetingCountdown"
      >
        <span class="xiaoxi-greeting__avatar" aria-hidden="true">
          <XiaoXiMascot :state="mascotState" />
        </span>
        <div class="xiaoxi-greeting__body">
          <button type="button" class="xiaoxi-greeting__text" @click="openFromGreeting">
            {{ proactiveGreeting.text }}
          </button>
          <div class="xiaoxi-greeting__actions">
            <button type="button" class="xiaoxi-greeting__dnd" @click.stop="dismissGreetingToday">
              今日免打扰
            </button>
            <button
              type="button"
              class="xiaoxi-greeting__close"
              aria-label="关闭问候气泡"
              title="关闭"
              @click.stop="dismissGreeting"
            >
              ×
            </button>
          </div>
        </div>
      </aside>
    </Transition>

    <button
      ref="fabRef"
      type="button"
      class="xiaoxi-fab"
      :class="{ 'xiaoxi-fab--open': visible, 'xiaoxi-fab--dragging': dragging }"
      :style="fabStyle"
      :aria-expanded="visible"
      aria-controls="xiaoxi-panel"
      :aria-label="visible ? '收起小析助手（可拖动）' : '打开小析助手（可拖动）'"
      :title="visible ? '点击收起，拖动移动' : '点击打开，拖动移动'"
      @click="onFabClick"
      @pointerdown="onFabPointerDown"
      @mouseenter="fabHovered = true"
      @mouseleave="fabHovered = false"
      @focus="fabHovered = true"
      @blur="fabHovered = false"
    >
      <span class="xiaoxi-fab__mascot" aria-hidden="true">
        <XiaoXiMascot :state="mascotState" />
      </span>
      <span class="xiaoxi-fab__label">小析</span>
    </button>
  </div>
</template>

<style scoped>
.xiaoxi-root {
  position: fixed;
  inset: 0;
  z-index: 36;
  pointer-events: none;
}

.xiaoxi-fab,
.xiaoxi-panel,
.xiaoxi-greeting {
  pointer-events: auto;
}

.xiaoxi-fab {
  position: fixed;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 56px;
  padding: 4px 16px 4px 4px;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-pill);
  background: var(--color-bg-surface);
  color: var(--color-text-primary);
  box-shadow: var(--shadow-popover);
  cursor: grab;
  user-select: none;
  touch-action: none;
  -webkit-tap-highlight-color: transparent;
  font: inherit;
  transition:
    background-color var(--motion-fast),
    border-color var(--motion-fast),
    transform var(--motion-fast);
}

.xiaoxi-fab--dragging {
  cursor: grabbing;
  transition: none;
}

.xiaoxi-fab:hover {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
  transform: translateY(-1px);
}

.xiaoxi-fab:active {
  transform: translateY(1px);
}

.xiaoxi-fab--dragging:hover,
.xiaoxi-fab--dragging:active {
  transform: none;
}

.xiaoxi-fab:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
}

.xiaoxi-fab__mascot {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
}

.xiaoxi-fab__label {
  color: var(--color-primary);
  font-size: var(--text-sm);
  font-weight: 600;
  letter-spacing: 0.04em;
}

.xiaoxi-panel {
  position: fixed;
  display: flex;
  flex-direction: column;
  width: 390px;
  max-width: calc(100vw - 24px);
  max-height: calc(100vh - 24px);
  max-height: calc(100dvh - 24px);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  background: var(--color-bg-surface);
  box-shadow: var(--shadow-popover);
  overflow: hidden;
}

.xiaoxi-greeting {
  position: fixed;
  z-index: 37;
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 10px 11px 8px;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-lg);
  background: var(--color-bg-surface);
  box-shadow: var(--shadow-popover);
}

.xiaoxi-greeting__avatar {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  box-sizing: border-box;
  padding: 2px;
  border-radius: 50%;
  border: 1px solid var(--color-primary-border);
  background: var(--color-primary-soft);
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
}

.xiaoxi-greeting__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.xiaoxi-greeting__text {
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-xs);
  line-height: 1.65;
  text-align: left;
  overflow-wrap: anywhere;
  cursor: pointer;
}

.xiaoxi-greeting__text:hover {
  color: var(--color-primary);
}

.xiaoxi-greeting__text:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
}

.xiaoxi-greeting__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

.xiaoxi-greeting__dnd {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-text-tertiary);
  font: inherit;
  font-size: var(--text-2xs);
  cursor: pointer;
}

.xiaoxi-greeting__dnd:hover {
  color: var(--color-primary);
  text-decoration: underline;
}

.xiaoxi-greeting__dnd:focus-visible,
.xiaoxi-greeting__close:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
}

.xiaoxi-greeting__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--color-bg-muted);
  color: var(--color-text-tertiary);
  font: inherit;
  font-size: var(--text-sm);
  line-height: 1;
  cursor: pointer;
}

.xiaoxi-greeting__close:hover {
  background: var(--color-bg-hover);
  color: var(--color-text-primary);
}

.xiaoxi-greeting-enter-active,
.xiaoxi-greeting-leave-active {
  transition:
    opacity 160ms ease,
    transform 160ms ease;
  transform-origin: right bottom;
}

.xiaoxi-greeting-enter-from,
.xiaoxi-greeting-leave-to {
  opacity: 0;
  transform: translateY(6px) scale(0.98);
}

.xiaoxi-panel__head {
  position: relative;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: 14px 16px;
  border-bottom: 1px solid var(--color-border-light);
}

.xiaoxi-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.xiaoxi-brand__mascot {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  box-sizing: border-box;
  padding: 3px;
  border-radius: 50%;
  border: 1px solid var(--color-primary-border);
  background: var(--color-primary-soft);
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
  transition:
    transform var(--motion-fast),
    border-color var(--motion-fast),
    background-color var(--motion-fast);
}

.xiaoxi-brand__mascot:hover {
  border-color: var(--color-primary);
  background: var(--color-bg-surface);
  transform: translateY(-1px) scale(1.04);
}

.xiaoxi-brand__mascot:active {
  transform: scale(0.94);
}

.xiaoxi-brand__mascot:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
}

.xiaoxi-poke-bubble {
  position: absolute;
  left: 14px;
  top: 70px;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: min(330px, calc(100% - 28px));
  margin: 0;
  padding: 6px 10px 6px 6px;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-surface);
  color: var(--color-text-secondary);
  box-shadow: var(--shadow-popover);
  font-size: var(--text-xs);
  line-height: 1.55;
  pointer-events: none;
}

.xiaoxi-poke-bubble__avatar {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: var(--color-primary-soft);
  border: 1px solid var(--color-primary-border);
  padding: 2px;
  box-sizing: border-box;
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
}

.xiaoxi-poke-bubble__text {
  min-width: 0;
}

.xiaoxi-bubble-enter-active,
.xiaoxi-bubble-leave-active {
  transition:
    opacity 150ms ease,
    transform 150ms ease;
  transform-origin: 24px 0;
}

.xiaoxi-bubble-enter-from,
.xiaoxi-bubble-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.96);
}

.xiaoxi-brand__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.35;
}

.xiaoxi-brand__text strong {
  color: var(--color-text-primary);
  font-size: var(--text-md);
  font-weight: 600;
}

.xiaoxi-brand__text span {
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.xiaoxi-panel__actions {
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.xiaoxi-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;
  transition:
    background-color var(--motion-fast),
    color var(--motion-fast);
}

.xiaoxi-icon-btn:hover:not(:disabled) {
  background: var(--color-bg-hover);
  color: var(--color-text-primary);
}

.xiaoxi-icon-btn:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 1px;
}

.xiaoxi-icon-btn:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.xiaoxi-spin {
  animation: xiaoxi-spin 1s linear infinite;
}

.xiaoxi-panel__body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: var(--color-bg-page);
}

.xiaoxi-welcome {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-lg);
  background: var(--color-primary-soft);
}

.xiaoxi-welcome__greeting {
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-md);
  border-top-left-radius: var(--radius-sm);
  background: var(--color-bg-surface);
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  line-height: 1.7;
  overflow-wrap: anywhere;
}

.xiaoxi-quick {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.xiaoxi-quick__item {
  min-height: 30px;
  padding: 5px 12px;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-pill);
  background: var(--color-bg-surface);
  color: var(--color-primary);
  font: inherit;
  font-size: var(--text-xs);
  line-height: 1.4;
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--motion-fast),
    border-color var(--motion-fast),
    color var(--motion-fast);
}

.xiaoxi-quick__item:hover {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
}

.xiaoxi-quick__item--active {
  border-color: var(--color-primary);
  background: var(--color-primary);
  color: var(--color-bg-surface);
}

.xiaoxi-quick__item:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 1px;
}

.xiaoxi-reply {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.xiaoxi-reply__question {
  align-self: flex-end;
  max-width: 90%;
  margin: 0;
  padding: 6px 10px;
  border-radius: var(--radius-md);
  border-top-right-radius: var(--radius-sm);
  background: var(--color-primary);
  color: var(--color-bg-surface);
  font-size: var(--text-xs);
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.xiaoxi-reply__answer {
  margin: 0;
  padding: 9px 11px;
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  border-top-left-radius: var(--radius-sm);
  background: var(--color-bg-surface);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: 1.7;
  overflow-wrap: anywhere;
}

.xiaoxi-reply__disclaimer {
  margin: 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.xiaoxi-reply__action {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-primary);
  font: inherit;
  font-size: var(--text-xs);
  font-weight: 500;
  cursor: pointer;
}

.xiaoxi-reply__action:hover {
  color: var(--color-primary-hover);
  text-decoration: underline;
}

.xiaoxi-reply__action:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
}

.xiaoxi-reply__action .el-icon {
  font-size: var(--text-xs);
}

.xiaoxi-reply-enter-active,
.xiaoxi-reply-leave-active {
  transition:
    opacity 160ms ease,
    transform 160ms ease;
  transform-origin: top left;
}

.xiaoxi-reply-enter-from,
.xiaoxi-reply-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.xiaoxi-section {
  padding: 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-bg-surface);
  box-shadow: var(--shadow-card);
}

.xiaoxi-section__head,
.xiaoxi-block__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.xiaoxi-section__head {
  margin-bottom: 10px;
}

.xiaoxi-section__head h3,
.xiaoxi-block__head h4 {
  margin: 0;
  color: var(--color-text-primary);
  font-weight: 600;
}

.xiaoxi-section__head h3 {
  font-size: var(--text-base);
}

.xiaoxi-block__head h4 {
  font-size: var(--text-sm);
}

.xiaoxi-muted {
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  white-space: nowrap;
}

.xiaoxi-chip {
  display: inline-flex;
  align-items: center;
  flex: none;
  padding: 1px 7px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-pill);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  font-size: var(--text-2xs);
  line-height: 1.6;
  white-space: nowrap;
}

.xiaoxi-chip--good {
  border-color: var(--color-success-border);
  background: var(--color-success-soft);
  color: var(--color-success);
}

.xiaoxi-chip--warn {
  border-color: var(--color-warning-border);
  background: var(--color-warning-soft);
  color: var(--color-warning);
}

.xiaoxi-loading,
.xiaoxi-empty {
  margin: 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-sm);
  line-height: 1.65;
}

.xiaoxi-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 8px 10px;
  border: 1px solid var(--color-danger-border);
  border-radius: var(--radius-md);
  background: var(--color-danger-soft);
  color: var(--color-danger);
  font-size: var(--text-xs);
  line-height: 1.5;
}

.xiaoxi-link-btn {
  flex: none;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-primary);
  font: inherit;
  font-size: var(--text-xs);
  font-weight: 500;
  cursor: pointer;
}

.xiaoxi-link-btn:hover {
  color: var(--color-primary-hover);
  text-decoration: underline;
}

.xiaoxi-link-btn:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
}

.xiaoxi-weather {
  display: flex;
  align-items: center;
  gap: 12px;
}

.xiaoxi-weather__temp {
  flex: none;
  color: var(--color-text-primary);
  font-size: var(--text-2xl);
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.02em;
}

.xiaoxi-weather__meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1 1 auto;
}

.xiaoxi-weather__meta strong {
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: 600;
}

.xiaoxi-weather__meta span {
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.5;
}

.xiaoxi-advice {
  display: flex;
  gap: 8px;
  margin: 10px 0 0;
  padding: 8px 10px;
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: 1.65;
}

.xiaoxi-advice__label {
  flex: none;
  color: var(--color-primary);
  font-weight: 600;
}

.xiaoxi-note {
  margin: 8px 0 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.6;
}

.xiaoxi-note--strong {
  color: var(--color-text-secondary);
  font-weight: 500;
}

.xiaoxi-block {
  padding-top: 10px;
  margin-top: 10px;
  border-top: 1px solid var(--color-border-light);
}

.xiaoxi-block:first-child {
  padding-top: 0;
  margin-top: 0;
  border-top: 0;
}

.xiaoxi-block__head {
  margin-bottom: 6px;
}

.xiaoxi-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.xiaoxi-session {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 7px 9px;
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
}

.xiaoxi-session__time {
  flex: none;
  color: var(--color-primary);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1.5;
}

.xiaoxi-session__body {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.xiaoxi-session__body strong {
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: 500;
}

.xiaoxi-session__body span {
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.5;
}

.xiaoxi-progress-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  margin-bottom: 6px;
}

.xiaoxi-progress-row strong {
  color: var(--color-primary);
  font-size: var(--text-md);
}

.xiaoxi-progress-row span {
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
}

.xiaoxi-progress {
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--color-bg-hover);
  overflow: hidden;
}

.xiaoxi-progress__fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--color-primary);
  transition: width 220ms ease;
}

.xiaoxi-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 10px;
}

.xiaoxi-metric {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  min-width: 0;
}

.xiaoxi-metric__label {
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
}

.xiaoxi-metric__value {
  color: var(--color-text-primary);
  font-size: var(--text-md);
  font-weight: 600;
  line-height: 1.4;
}

.xiaoxi-metric__value--small {
  font-size: var(--text-sm);
}

.xiaoxi-metric__sub {
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  line-height: 1.45;
}

.xiaoxi-safety {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 10px;
  padding: 8px 10px;
  border: 1px solid var(--color-warning-border);
  border-radius: var(--radius-md);
  background: var(--color-warning-soft);
  color: var(--color-warning);
  font-size: var(--text-xs);
  line-height: 1.55;
}

.xiaoxi-safety strong {
  font-size: var(--text-xs);
  font-weight: 600;
}

.xiaoxi-review {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.xiaoxi-review__meta {
  display: flex;
  align-items: center;
  gap: 8px;
}

.xiaoxi-review p {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: 1.65;
}

.xiaoxi-notices {
  list-style: none;
  margin: 10px 0 0;
  padding: 8px 10px;
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  line-height: 1.6;
}

.xiaoxi-mood-intro {
  margin: 0 0 8px;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.6;
}

.xiaoxi-mood-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 10px;
}

.xiaoxi-mood-chip {
  min-height: 28px;
  padding: 3px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-pill);
  background: var(--color-bg-surface);
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-xs);
  cursor: pointer;
  transition:
    background-color var(--motion-fast),
    border-color var(--motion-fast),
    color var(--motion-fast);
}

.xiaoxi-mood-chip:hover {
  border-color: var(--color-primary-border);
  color: var(--color-primary);
}

.xiaoxi-mood-chip--active {
  border-color: var(--color-primary-border);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-weight: 600;
}

.xiaoxi-mood-chip:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 1px;
}

.xiaoxi-primary-btn {
  width: 100%;
  min-height: 34px;
  padding: 6px 12px;
  border: 1px solid var(--color-primary);
  border-radius: var(--radius-md);
  background: var(--color-primary);
  color: var(--color-bg-surface);
  font: inherit;
  font-size: var(--text-sm);
  font-weight: 500;
  cursor: pointer;
  transition: background-color var(--motion-fast);
}

.xiaoxi-primary-btn:hover:not(:disabled) {
  background: var(--color-primary-hover);
}

.xiaoxi-primary-btn:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
}

.xiaoxi-primary-btn:disabled {
  cursor: not-allowed;
  opacity: 0.68;
}

.xiaoxi-mood-result {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
}

.xiaoxi-disclaimer {
  padding: 7px 9px;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-md);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: var(--text-xs);
  line-height: 1.55;
}

.xiaoxi-mood-result__text {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  line-height: 1.7;
}

.xiaoxi-mood-result__meta {
  display: flex;
  flex-wrap: wrap;
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  line-height: 1.5;
}

.xiaoxi-mood-result .xiaoxi-safety {
  margin-top: 0;
}

.xiaoxi-link-btn:disabled {
  color: var(--color-text-placeholder);
  cursor: not-allowed;
  text-decoration: none;
}

.xiaoxi-chat__intro {
  margin: 0 0 8px;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.xiaoxi-chat__quick {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}

.xiaoxi-chat__quick-item {
  max-width: 100%;
  min-width: 0;
  padding: 4px 9px;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-pill);
  background: var(--color-bg-surface);
  color: var(--color-primary);
  font: inherit;
  font-size: var(--text-2xs);
  line-height: 1.5;
  text-align: left;
  white-space: normal;
  overflow-wrap: anywhere;
  cursor: pointer;
  transition:
    background-color var(--motion-fast),
    border-color var(--motion-fast);
}

.xiaoxi-chat__quick-item:hover:not(:disabled) {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
}

.xiaoxi-chat__quick-item:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 1px;
}

.xiaoxi-chat__quick-item:disabled {
  cursor: not-allowed;
  opacity: 0.68;
}

.xiaoxi-chat__messages {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 260px;
  min-width: 0;
  margin: 0 0 8px;
  padding: 2px 2px 2px 0;
  overflow-y: auto;
  scrollbar-gutter: stable;
}

.xiaoxi-chat__message {
  display: flex;
  min-width: 0;
}

.xiaoxi-chat__message--user {
  justify-content: flex-end;
}

.xiaoxi-chat__message--assistant {
  align-items: flex-start;
  gap: 6px;
}

.xiaoxi-chat__avatar {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  box-sizing: border-box;
  padding: 1px;
  border-radius: 50%;
  border: 1px solid var(--color-primary-border);
  background: var(--color-primary-soft);
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
}

.xiaoxi-chat__bubble {
  max-width: 88%;
  min-width: 0;
  padding: 8px 10px;
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  border-top-left-radius: var(--radius-sm);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: 1.65;
  overflow-wrap: anywhere;
}

.xiaoxi-chat__message--user .xiaoxi-chat__bubble {
  border-color: var(--color-primary);
  border-top-left-radius: var(--radius-md);
  border-top-right-radius: var(--radius-sm);
  background: var(--color-primary);
  color: var(--color-bg-surface);
}

.xiaoxi-chat__bubble--safety {
  border-color: var(--color-warning-border);
  background: var(--color-warning-soft);
  color: var(--color-warning);
}

.xiaoxi-chat__ai-label {
  margin: 0 0 6px;
  padding: 4px 6px;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-sm);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: var(--text-2xs);
  font-weight: 600;
  line-height: 1.5;
}

.xiaoxi-chat__text {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.xiaoxi-chat__meta {
  margin-top: 6px;
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  line-height: 1.5;
}

.xiaoxi-chat__loading {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 2px;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.6;
}

.xiaoxi-chat__form {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 8px;
}

.xiaoxi-chat__input {
  width: 100%;
  min-height: 56px;
  max-height: 130px;
  box-sizing: border-box;
  resize: vertical;
  padding: 8px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  color: var(--color-text-primary);
  font: inherit;
  font-size: var(--text-xs);
  line-height: 1.6;
}

.xiaoxi-chat__input::placeholder {
  color: var(--color-text-placeholder);
}

.xiaoxi-chat__input:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 1px;
}

.xiaoxi-chat__input:disabled {
  cursor: not-allowed;
  opacity: 0.7;
}

.xiaoxi-chat__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
}

.xiaoxi-chat__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-left: auto;
}

.xiaoxi-chat__send {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 32px;
  padding: 5px 10px;
  border: 1px solid var(--color-primary);
  border-radius: var(--radius-md);
  background: var(--color-primary);
  color: var(--color-bg-surface);
  font: inherit;
  font-size: var(--text-xs);
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color var(--motion-fast),
    border-color var(--motion-fast);
}

.xiaoxi-chat__send:hover:not(:disabled) {
  border-color: var(--color-primary-hover);
  background: var(--color-primary-hover);
}

.xiaoxi-chat__send:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 1px;
}

.xiaoxi-chat__send:disabled {
  cursor: not-allowed;
  opacity: 0.68;
}

.xiaoxi-chat__send .el-icon {
  font-size: var(--text-sm);
}

.xiaoxi-chat__hint {
  margin: 8px 0 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  line-height: 1.55;
}

.xiaoxi-links {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.xiaoxi-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
  padding: 7px 9px;
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--motion-fast),
    border-color var(--motion-fast),
    color var(--motion-fast);
}

.xiaoxi-link:hover {
  border-color: var(--color-primary-border);
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.xiaoxi-link:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 1px;
}

.xiaoxi-link__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.xiaoxi-link__text strong {
  font-size: var(--text-xs);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.xiaoxi-link__text small {
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.xiaoxi-link .el-icon {
  flex: none;
  font-size: var(--text-sm);
}

.xiaoxi-panel__foot {
  flex: none;
  padding: 8px 14px;
  border-top: 1px solid var(--color-border-light);
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  line-height: 1.5;
  text-align: center;
  background: var(--color-bg-surface);
}

.xiaoxi-panel-enter-active,
.xiaoxi-panel-leave-active {
  transition:
    opacity 160ms ease,
    transform 160ms ease;
  transform-origin: right bottom;
}

.xiaoxi-panel-enter-from,
.xiaoxi-panel-leave-to {
  opacity: 0;
  transform: translateY(8px) scale(0.98);
}

@keyframes xiaoxi-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 640px) {
  .xiaoxi-fab {
    padding-right: 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .xiaoxi-panel-enter-active,
  .xiaoxi-panel-leave-active,
  .xiaoxi-greeting-enter-active,
  .xiaoxi-greeting-leave-active,
  .xiaoxi-bubble-enter-active,
  .xiaoxi-bubble-leave-active,
  .xiaoxi-reply-enter-active,
  .xiaoxi-reply-leave-active,
  .xiaoxi-quick__item,
  .xiaoxi-chat__quick-item,
  .xiaoxi-chat__send,
  .xiaoxi-progress__fill,
  .xiaoxi-fab,
  .xiaoxi-brand__mascot {
    transition: none;
  }

  .xiaoxi-spin {
    animation: none;
  }
}
</style>