<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowDown, ArrowRight, Brush, Calendar, Check, Close, Pointer, Promotion, Refresh, Search, Sunny, Timer, Trophy } from '@element-plus/icons-vue'
import { useAssistantCompanion } from '@/composables/useAssistantCompanion'
import { useAssistantSkin } from '@/composables/useAssistantSkin'
import { useXiaoXiPet } from '@/composables/useXiaoXiPet'
import type { CompanionTopic } from '@/utils/assistantCompanion'
import { resolvePetMascotState } from '@/utils/assistantWardrobe'
import { ApiError } from '@/api/http'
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
import XiaoXiWardrobe from '@/components/XiaoXiWardrobe.vue'
import XiaoXiPetOverlay from '@/components/XiaoXiPetOverlay.vue'
import { XIAO_XI_PET_HEAVY_LOAD_THRESHOLD } from '@/config/xiaoxiFrames'
import type { XiaoXiPetFrame } from '@/config/xiaoxiFrames64'
import XiaoXiReplyFace from './XiaoXiReplyFace.vue'
import { chatExpression, type ChatExpression } from '@/pet/chatExpression'
import type { XiaoXiActionFlowId } from '@/config/xiaoxiActionFlow'
import { onXiaoXiPetEvent, type XiaoXiPetExternalEvent } from '@/utils/xiaoXiPetBus'
import {
  ASSISTANT_COLLAPSE_DELAY_OPTIONS,
  ASSISTANT_GREETING_DND_STORAGE_KEY,
  ASSISTANT_GREETING_DURATION,
  assistantSourceLabel,
  buildAssistantAdvice,
  buildAssistantGreeting,
  buildAssistantProactiveGreeting,
  completionPercent,
  currentDateKey,
  formatAssistantTime,
  isAssistantGreetingMutedToday,
  loadAssistantCollapseDelay,
  muteAssistantGreetingToday,
  normalizeAssistantCollapseDelay,
  preloadAssistantMascots,
  preloadAssistantPetMascots,
  resolveAssistantCollapseDelayMs,
  resolveAssistantMascotState,
  saveAssistantCollapseDelay,
  type AssistantCollapseDelay,
  type AssistantMascotState,
  type AssistantSummaryStatus,
  type AssistantWeatherStatus,
} from '@/utils/assistant'
import {
  geolocationPermissionGranted,
  getUserLocationFix,
  onUserLocationFix,
  readBrowserLocationFix,
  setUserLocationFix,
} from '@/utils/userLocation'

const route = useRoute()
const router = useRouter()
const { skin: assistantSkin, toggleSkin: toggleAssistantSkin } = useAssistantSkin()
const emit = defineEmits<{
  (e: 'assistant-disabled'): void
}>()

interface ChatMessage {
  expression?: ChatExpression
  id: number
  role: 'user' | 'assistant'
  content: string
  source?: string
  aiGenerated?: boolean
  disclaimer?: string
  safetyGuidance?: string | null
}

/** 单条历史对话记录（一轮问答），保存在本机用于在标题栏横向查看、搜索与单条删除。 */
interface ChatHistoryRecord {
  id: string
  question: string
  answer: string
  createdAt: number
  expression?: ChatExpression
  source?: string
  aiGenerated?: boolean
  disclaimer?: string
  safetyGuidance?: string | null
}

const CHAT_HISTORY_MESSAGES = 16
const CHAT_HISTORY_STORAGE_KEY = 'xiaoxi.chat.history.v1'
const CHAT_HISTORY_MAX_RECORDS = 30
const CHAT_HISTORY_DRAG_THRESHOLD = 4
const CHAT_EMOTIONS = ['neutral', 'happy', 'angry', 'sad', 'surprised'] as const

function normalizeChatHistoryRecord(value: unknown): ChatHistoryRecord | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  if (typeof item.id !== 'string' || !item.id.trim()) return null
  if (typeof item.question !== 'string' || !item.question.trim()) return null
  if (typeof item.answer !== 'string' || !item.answer.trim()) return null
  const createdAt = typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) ? item.createdAt : 0
  let expression: ChatExpression | undefined
  if (item.expression && typeof item.expression === 'object') {
    const raw = item.expression as Record<string, unknown>
    if (CHAT_EMOTIONS.includes(raw.emotion as (typeof CHAT_EMOTIONS)[number])
      && (raw.intensity === 1 || raw.intensity === 2 || raw.intensity === 3)) {
      expression = { emotion: raw.emotion as ChatExpression['emotion'], intensity: raw.intensity }
    }
  }
  return {
    id: item.id.slice(0, 80),
    question: item.question.trim().slice(0, 500),
    answer: item.answer.slice(0, 8000),
    createdAt,
    expression,
    source: typeof item.source === 'string' ? item.source.slice(0, 32) : undefined,
    aiGenerated: typeof item.aiGenerated === 'boolean' ? item.aiGenerated : undefined,
    disclaimer: typeof item.disclaimer === 'string' ? item.disclaimer.slice(0, 200) : undefined,
    safetyGuidance: typeof item.safetyGuidance === 'string' ? item.safetyGuidance.slice(0, 1000) : null,
  }
}

function readChatHistoryRecords(): ChatHistoryRecord[] {
  try {
    const raw = window.localStorage.getItem(CHAT_HISTORY_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .map((item) => normalizeChatHistoryRecord(item))
      .filter((item): item is ChatHistoryRecord => item !== null)
      .slice(0, CHAT_HISTORY_MAX_RECORDS)
  } catch {
    return []
  }
}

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
const chatHistoryRecords = ref<ChatHistoryRecord[]>(readChatHistoryRecords())
const chatHistoryQuery = ref('')
const chatHistoryStripRef = ref<HTMLElement | null>(null)
const chatHistoryDragging = ref(false)
const activeHistoryRecordId = ref<string | null>(null)
const filteredChatHistory = computed(() => {
  const keyword = chatHistoryQuery.value.trim().toLowerCase()
  if (!keyword) return chatHistoryRecords.value
  return chatHistoryRecords.value.filter((record) =>
    record.question.toLowerCase().includes(keyword) || record.answer.toLowerCase().includes(keyword),
  )
})
let chatHistoryDragState: {
  pointerId: number
  startX: number
  startScrollLeft: number
  moved: boolean
} | null = null
let chatHistorySuppressClick = false
let chatHistoryRecordSeq = 0
const chatDraft = ref('')
/** 示例问题区块隐藏后，底部对话容器向上接管的高度（首帧兜底，渲染后会读取真实高度）。 */
const CHAT_SAMPLES_SLOT_FALLBACK_HEIGHT = 89
/** 示例问题是否展开：本次打开抽屉尚未提问时默认展开（含本地存有历史记录但当前无对话的场景），可由标题旁箭头手动收起。 */
const chatSamplesOpen = ref(true)
/** 示例问题区块实测高度：隐藏后由下方对话容器接管，保证容器顶边不回退到原示例条下方。 */
const chatSamplesSlotHeight = ref(CHAT_SAMPLES_SLOT_FALLBACK_HEIGHT)
const chatLoading = ref(false)
const chatError = ref('')
const chatPendingText = ref('')
const chatRetryText = ref('')
const chatMessagesRef = ref<HTMLElement | null>(null)
const chatStreamRef = ref<HTMLElement | null>(null)
const chatInputRef = ref<HTMLTextAreaElement | null>(null)
const chatDockRef = ref<HTMLElement | null>(null)
const chatSamplesRef = ref<HTMLElement | null>(null)
const panelRef = ref<HTMLElement | null>(null)
/** 输入框：默认单行（rows=1），随输入字数/换行自动增高，超过上限后在框内滚动。 */
const CHAT_INPUT_MIN_HEIGHT = 34
const CHAT_INPUT_MAX_HEIGHT = 132
/** 「对话问答」容器（底部停靠区）：最小时保留紧凑标题/记录条 + 单行输入框，并给下移后的拖拽条留出空间。 */
const CHAT_DOCK_MIN_HEIGHT = 104
/** 默认空闲紧凑高度：下移后的拖拽条 + 垂直居中的标题与历史记录条 + 单行输入框，收起后不留大段空白。 */
const CHAT_DOCK_DEFAULT_HEIGHT = 112
/** 输入文字（尚未发送）时小幅抬升到的高度，只显示一行小占位，不挤占其他功能卡片。 */
const CHAT_DOCK_COMPOSE_HEIGHT = 220
/** 真正开始对话（发送/思考/回复）时自动弹开到的高度：尽量占用面板可见区域（上限 560px）。 */
const CHAT_DOCK_EXPANDED_HEIGHT = 560
const CHAT_DOCK_MAX_HEIGHT = 560
const CHAT_DOCK_RESIZE_STEP = 16
/** 收缩到该高度以下进入紧凑态：隐藏快捷推荐问题与提示语，只保留对话输入框。 */
const CHAT_DOCK_COMPACT_THRESHOLD = 210
/** 常规视口留给上方滚动区的内容高度：只需露出顶部第一条动态问候，其余高度全部让给展开后的对话容器。 */
const CHAT_BODY_MIN_HEIGHT = 76
const CHAT_DOCK_STORAGE_KEY = 'xiaoxi.chat.dockHeight.v1'
function readChatDockHeight(): number {
  try {
    const raw = window.localStorage.getItem(CHAT_DOCK_STORAGE_KEY)
    const value = raw === null ? NaN : Number(raw)
    if (Number.isFinite(value)) {
      return Math.min(CHAT_DOCK_MAX_HEIGHT, Math.max(CHAT_DOCK_MIN_HEIGHT, Math.round(value)))
    }
  } catch {
    /* localStorage 不可用时使用默认高度 */
  }
  return CHAT_DOCK_DEFAULT_HEIGHT
}
const chatDockHeight = ref(readChatDockHeight())
const chatDockMaxHeight = ref(CHAT_DOCK_MAX_HEIGHT)
const chatDockResizing = ref(false)
/** 输入框/对话容器是否持有焦点：用于对话高度与软键盘约束（不暂停空闲收起）。 */
const chatInputFocused = ref(false)
/** 自动展开过程中用户手动拖拽/键盘调高度：结束输入或清空会话时保留用户高度。 */
let chatDockManualHeight = false
/** 移动端软键盘弹起时，用 visualViewport 把面板约束在真实可视区内。 */
const chatViewportStyle = ref<Record<string, string>>({})
let chatViewportRaf: number | undefined
let chatDockResizeState: { pointerId: number; startY: number; startHeight: number; maxHeight: number } | null = null
/** 是否已有对话内容（提问/思考中/回复）；无对话时容器保持紧凑，不显示消息滚动区。 */
const hasConversation = computed(() => chatMessages.value.length > 0 || chatLoading.value)
/** 输入框里已有未发送草稿：仅小幅抬升并显示小占位，发送后才展开为大面积对话面板。 */
const chatComposing = computed(() => chatDraft.value.trim().length > 0)
const chatDockComposing = computed(() => chatComposing.value && !hasConversation.value)
/** 对话面板处于展开态：只有真正开始对话（发送/思考/回复）才展开并挤开其余功能。 */
const chatDockActive = computed(() => hasConversation.value)
/** 示例问题实际显隐：提问思考中立即隐藏，成功后继续保持隐藏；空会话/清空后可重新展开。 */
const showChatSamples = computed(() => chatSamplesOpen.value && !chatLoading.value)
/** 空闲态隐藏示例问题时，把示例问题让出的高度补给对话容器，使对话容器顶边停在原示例条上沿。 */
const chatSamplesCompensation = computed(() =>
  !showChatSamples.value && !chatDockActive.value ? chatSamplesSlotHeight.value : 0,
)
/** 面板处于输入/对话活跃态（用于暂停空闲收起、保留手动拖拽高度）。 */
const chatDockEngaged = computed(() => chatDockActive.value || chatComposing.value)
// 视口变化只限制当前显示高度，旋转回竖屏后恢复拖动设置。
const chatDockBaseHeight = computed(() => {
  const maxBase = Math.max(CHAT_DOCK_MIN_HEIGHT, chatDockMaxHeight.value - chatSamplesCompensation.value)
  return Math.min(chatDockHeight.value, maxBase)
})
/** 实际渲染高度：隐藏示例条后向上补足示例条原高度，避免对话容器停留在底部留下一块空白。 */
const chatDockDisplayHeight = computed(() => chatDockBaseHeight.value + chatSamplesCompensation.value)
const chatDockCompact = computed(() =>
  chatDockDisplayHeight.value < CHAT_DOCK_COMPACT_THRESHOLD
  || (chatDockActive.value && chatDockMaxHeight.value < CHAT_DOCK_EXPANDED_HEIGHT),
)
/** 输入文字触发自动弹开前的高度，清空草稿后恢复到用户原来的拖拽高度。 */
let chatDockHeightBeforeCompose: number | null = null
let chatMessageSeq = 0
let chatRequestSeq = 0
/** 最近一条助手回复可重新生成；只允许最新答案，避免中间消息历史错位。 */
const lastAssistantMessageId = computed(() => {
  const last = chatMessages.value[chatMessages.value.length - 1]
  return last?.role === 'assistant' ? last.id : null
})
const copiedMessageId = ref<number | null>(null)
const copyFeedback = ref<'copied' | 'failed' | null>(null)
let copyFeedbackTimer: number | undefined
const reactionState = ref<AssistantMascotState | null>(null)
const reactionText = ref('')
const pokeTick = ref(0)
const greetingNow = ref(new Date())
const greetingVisible = ref(false)
const greetingRef = ref<HTMLElement | null>(null)
const greetingPaused = ref(false)
/** 互动与换装功能区默认折叠，仅从气泡底部入口或右键菜单“互动与换装”按需展开。 */
const companionExpanded = ref(false)
let reactionTimer: number | undefined
let pokeIndex = 0
let greetingTimer: number | undefined
let greetingStartedAt = 0
let greetingRemaining = ASSISTANT_GREETING_DURATION
let autoCollapseTimer: number | undefined
let loadingAll: Promise<void> | null = null
let stopLocationListener: (() => void) | undefined
let lastLoadedAt = 0
const muted = ref(isAssistantGreetingMutedToday())
let mutedInMemory = ''
/** 自动收起时间偏好：10s（默认）/ 30s / 1min / 常驻桌面；本机持久化。 */
const autoCollapseDelay = ref<AssistantCollapseDelay>(loadAssistantCollapseDelay())
const collapseMenuOpen = ref(false)
const collapseControlRef = ref<HTMLElement | null>(null)
const autoCollapseDelayOption = computed(() =>
  ASSISTANT_COLLAPSE_DELAY_OPTIONS.find((option) => option.value === autoCollapseDelay.value)
  ?? ASSISTANT_COLLAPSE_DELAY_OPTIONS[0],
)
const autoCollapseDelayHint = computed(() => autoCollapseDelayOption.value.description)
function remindersMuted(): boolean {
  return mutedInMemory === currentDateKey() || isAssistantGreetingMutedToday()
}
const companionActions = [
  { topic: 'pet', label: '摸摸头', icon: Pointer },
  { topic: 'schedule', label: '日程', icon: Calendar },
  { topic: 'weather', label: '天气', icon: Sunny },
  { topic: 'progress', label: '达标', icon: Trophy },
] as const
/**
 * 用户可见的表情互动入口：复用行动流库的四条整段动画（招手 / 开心喜乐 / 认真提醒 / 低落难过）。
 * 「招呼」使用按当前穿搭绑定 8 帧变体的 wave 行动流，避免 4 帧轻柔招呼固定素材在设置区产生服装/比例不一致。
 * 播放期间由行动流状态机锁定按钮，播完回到当前穿搭待机；不改变穿搭、位置与巡逻状态。
 */
const emotionActions: ReadonlyArray<{
  id: XiaoXiActionFlowId
  label: string
  icon: string
  hint: string
}> = [
  { id: 'wave', label: '招呼', icon: '👋', hint: '招手' },
  { id: 'happy', label: '开心', icon: '😄', hint: '开心喜乐' },
  { id: 'angry_pout', label: '生气', icon: '😤', hint: '认真提醒（可爱生气）' },
  { id: 'sad', label: '难过', icon: '😢', hint: '低落难过' },
]
const companion = useAssistantCompanion({
  summary: () => summaryError.value ? null : summary.value,
  weather: () => weatherError.value ? null : weather.value,
  refresh: () => refreshAll(),
  lastRefresh: () => lastLoadedAt,
  busy: () => visible.value || greetingVisible.value || pet.dragging.value || pet.menuOpen.value
    || pet.alarmDialogOpen.value || !!loadingAll || autoCollapsePaused.value || remindersMuted(),
  show: () => showCompanion(),
  // 定时天气 / 待办（训练）提醒：在互动卡片弹出前先打断桌宠当前自动动作，播报提醒气泡与提醒帧。
  onReminder: (note, source) => {
    if (source !== 'timed') return
    if (note.topic === 'weather') {
      pet.interruptReminder({ kind: 'reminder-weather', weather: weather.value?.weather ?? null })
    } else if (note.topic === 'schedule') {
      const count = summary.value?.todaySessions?.length ?? 0
      pet.interruptReminder({
        kind: 'reminder-todo',
        todoCount: count,
        message: note.title === '训练提醒' ? note.text : null,
      })
    }
  },
})
const companionNote = companion.note
const pokeReactions: Array<{ state: AssistantMascotState; text: string }> = [
  { state: 'happy', text: '收到！小析给你比个心，今天也一起加油。' },
  { state: 'remind', text: '我在认真记着你的待办，训练结束后别忘了打卡。' },
  { state: 'rest', text: '累了就停一停，和小析一起深呼吸一下。' },
  { state: 'idle', text: '我在这里陪你，随时可以让我帮你看看今天的状态。' },
]

/* --------------------------- 小析桌宠：散步 + 换装 + 右键交互 --------------------------- */
/**
 * 桌宠状态/巡逻/拖拽/缩放/闹钟/右键菜单统一由 useXiaoXiPet 管理；
 * 抽屉（主菜单）、互动与换装弹层仍由本组件承载，通过回调保持最小接线。
 */
const pet = useXiaoXiPet({
  drawerOpen: () => visible.value || greetingVisible.value,
  panelOpen: () => visible.value,
  thinking: () => chatLoading.value || moodLoading.value,
  onOpenMain: () => openPanel(),
  onCloseMain: () => closePanel(),
  onPointerDown: () => {
    clearAutoCollapseTimer()
    cancelCompanionTimers()
  },
  onDragStart: () => {
    cancelCompanionTimers()
    dismissGreeting()
  },
  onDragEnd: () => scheduleAutoCollapse(),
  onMenuOpen: () => {
    clearAutoCollapseTimer()
    cancelCompanionTimers()
  },
  onMenuClose: () => scheduleAutoCollapse(),
  onAlarmOpen: () => clearAutoCollapseTimer(),
  onAlarmClose: () => scheduleAutoCollapse(),
  onInteract: () => scheduleAutoCollapse(),
  onDock: () => {
    dismissGreeting()
    clearAutoCollapseTimer()
    scheduleAutoCollapse()
  },
  onHide: () => {
    dismissGreeting()
    clearAutoCollapseTimer()
  },
  onRestored: () => scheduleAutoCollapse(),
  onPatrolEnabled: () => dismissGreeting(),
})

/**
 * 统一的「示例问题」入口：仅保留 AI 对话能补充的分析型问题。
 * 今日课次/天气/周报/各页面入口已在对应卡片内就近展示，不再重复占位。
 */
const chatQuickQuestions = [
  '怎么提高 50 米跑？',
  '如果 50 米跑 7.99 秒会怎样？',
  '最近成绩的短板是什么？',
  '帮我搭配今天的饮食',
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
const moodPreviewState = computed<AssistantMascotState | null>(() => {
  if (selectedMood.value === '轻松') return 'happy'
  if (selectedMood.value === '疲惫' || selectedMood.value === '焦虑') return 'rest'
  if (selectedMood.value === '一般') return 'idle'
  return null
})
/** 动态头像状态：统一由 resolveAssistantMascotState 映射，空值回退 idle。 */
const mascotState = computed<AssistantMascotState>(() => resolveAssistantMascotState({
  reactionState: pet.dragging.value ? 'remind' : companionNote.value?.state ?? reactionState.value,
  moodPreviewState: moodPreviewState.value,
  weather: weather.value,
  summary: summary.value,
  moodHint: moodHint.value,
  fabHovered: pet.hovering.value,
  panelVisible: visible.value,
}))
/** 四态立绘状态：数据语义优先；桌宠摸摸头/思考/睡眠在数据为 idle 时接管画面。 */
const displayMascotState = computed<AssistantMascotState>(() =>
  resolvePetMascotState(pet.state.value, mascotState.value),
)
const proactiveGreeting = computed(() =>
  buildAssistantProactiveGreeting({ weather: weather.value, summary: summary.value }),
)
/** 互动/提醒弹层锚定在桌宠当前位置（任意高度与归边箭头），并钳制在视口内。 */
const greetingBubbleStyle = computed<Record<string, string>>((): Record<string, string> => {
  const viewport = pet.viewport.value
  const width = Math.min(292, Math.max(160, viewport.width - 12))
  const visual = pet.visualPosition.value
  const visualSize = pet.visualSize.value
  // 桌宠 Canvas 视觉（128px）比命中框（96px）高出约 38px：问候气泡按视觉头顶让位，
  // 避免气泡底边/「互动与换装」按钮盖住头顶命中区导致无法直接拎起桌宠。
  const PET_VISUAL_TOP_OVERFLOW = 38
  const visualTop = visual.y - PET_VISUAL_TOP_OVERFLOW
  const left = Math.min(
    Math.max(visual.x + visualSize.width - width, 8),
    Math.max(8, viewport.width - width - 8),
  )
  const above = Math.max(0, visualTop)
  const below = viewport.height - visual.y - visualSize.height
  if (above >= below) {
    return {
      left: `${left}px`,
      bottom: `${viewport.height - visualTop + 10}px`,
      maxHeight: `${Math.max(0, visualTop - 14)}px`,
      width: `${width}px`,
    }
  }
  return {
    left: `${left}px`,
    top: `${visual.y + visualSize.height + 10}px`,
    maxHeight: `${Math.max(0, below - 14)}px`,
    width: `${width}px`,
  }
})
/** 仅问答请求进行中暂停空闲倒计时，避免思考过程被收起打断；仅聚焦或留有未发送草稿时，无交互满所选收起时间仍会收回侧边栏。 */
const autoCollapsePaused = computed(() => chatLoading.value)
const percent = computed(() => completionPercent(summary.value))
const temperatureText = computed(() => (weather.value?.temperature ? `${weather.value.temperature}°` : '—'))

function clearAutoCollapseTimer(): void {
  if (autoCollapseTimer !== undefined) {
    window.clearTimeout(autoCollapseTimer)
    autoCollapseTimer = undefined
  }
}

// 手动运动休闲/休息模式、正在播放的固定帧预设与任何进行中的行动流（如 loop:true 的元气应援）
// 不因空闲归边而中断；切回自动跟随、结束手动模式或行动流回 idle 后才恢复空闲归边计时。
const persistentLoopVisible = computed(() =>
  !visible.value && (
    pet.activityMode.value !== null
    || pet.framePreset.value !== 'auto'
    || pet.actionState.value !== 'idle'
  ),
)
watch(persistentLoopVisible, () => scheduleAutoCollapse())

function toggleCollapseMenu(): void {
  collapseMenuOpen.value = !collapseMenuOpen.value
  if (collapseMenuOpen.value) {
    clearAutoCollapseTimer()
  } else {
    scheduleAutoCollapse()
  }
}

function selectCollapseDelay(value: AssistantCollapseDelay): void {
  const normalized = normalizeAssistantCollapseDelay(value)
  autoCollapseDelay.value = normalized
  saveAssistantCollapseDelay(normalized)
  collapseMenuOpen.value = false
  clearAutoCollapseTimer()
  scheduleAutoCollapse()
}

function scheduleAutoCollapse(): void {
  clearAutoCollapseTimer()
  const delayMs = resolveAssistantCollapseDelayMs(autoCollapseDelay.value)
  // 「常驻桌面」不自动收起；展开收起时间选项时也暂停计时，等选择或关闭菜单后再重新计时。
  if (delayMs <= 0 || collapseMenuOpen.value) {
    return
  }
  // 持续演示循环、自动/手动散步、右键菜单/闹钟打开、拖动或主动隐藏时不自动归边。
  if (persistentLoopVisible.value || pet.autoCollapseSuppressed.value || pet.hidden.value || pet.menuOpen.value || pet.alarmDialogOpen.value) {
    return
  }
  // 悬停/聚焦问候气泡也属于互动，暂停归边倒计时。
  if (pet.edgeTab.value || pet.dragging.value || (visible.value && autoCollapsePaused.value) || (greetingVisible.value && greetingPaused.value)) {
    return
  }
  autoCollapseTimer = window.setTimeout(() => {
    autoCollapseTimer = undefined
    if (collapseMenuOpen.value || resolveAssistantCollapseDelayMs(autoCollapseDelay.value) <= 0) {
      return
    }
    if (persistentLoopVisible.value || pet.dragging.value || pet.menuOpen.value || pet.alarmDialogOpen.value || (visible.value && autoCollapsePaused.value) || (greetingVisible.value && greetingPaused.value)) {
      return
    }
    collapseToEdge()
  }, delayMs)
}

/**
 * 仅作为“小析已展开”的状态标记（测试/样式钩子）。
 * 面板为右侧浮层抽屉，不参与主内容布局；该 class 不再用于给 .main 让出宽度。
 */
function syncDockedBodyClass(open: boolean): void {
  if (typeof document === 'undefined') {
    return
  }
  document.body.classList.toggle('assistant-docked-open', open)
}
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

let weatherRequestSeq = 0

/**
 * 天气查询中心：优先使用已授权的浏览器实时定位（仅内存保存，不写入本地存储），
 * 否则复用附近运动场所页刚定位到的坐标；没有可用定位时回退默认校园城市 adcode。
 */
async function resolveWeatherLocation(refreshLocation: boolean) {
  const existing = getUserLocationFix()
  if (!refreshLocation && existing) return existing
  if (await geolocationPermissionGranted()) {
    const fresh = await readBrowserLocationFix()
    if (fresh) {
      if (!existing || existing.longitude !== fresh.longitude || existing.latitude !== fresh.latitude) {
        setUserLocationFix(fresh, { notify: false })
      }
      return fresh
    }
  }
  return existing
}

async function loadWeather(refreshLocation = false): Promise<void> {
  const seq = ++weatherRequestSeq
  weatherLoading.value = true
  weatherError.value = ''
  try {
    const location = await resolveWeatherLocation(refreshLocation)
    const next = location
      ? await fetchAssistantWeather(ASSISTANT_DEFAULT_ADCODE, location)
      : await fetchAssistantWeather(ASSISTANT_DEFAULT_ADCODE)
    if (seq !== weatherRequestSeq) return
    weather.value = next
  } catch (error) {
    if (seq !== weatherRequestSeq) return
    weatherError.value = errorMessage(error, '天气加载失败，请稍后重试')
  } finally {
    if (seq === weatherRequestSeq) weatherLoading.value = false
  }
}

async function loadSummary(): Promise<void> {
  summaryLoading.value = true
  summaryError.value = ''
  try {
    summary.value = await fetchAssistantDailySummary()
    maybeTriggerSummaryCare(summary.value)
  } catch (error) {
    summaryError.value = errorMessage(error, '今日概览加载失败，请稍后重试')
  } finally {
    summaryLoading.value = false
  }
}

let lastSummaryCareKey = ''
/** 近 3 天高负荷或打卡不适 → 桌宠 exhausted + 鼓励/恢复气泡；同一摘要只提醒一次，避免刷新刷屏。 */
function maybeTriggerSummaryCare(data: AssistantDailySummaryView | null): void {
  const training = data?.training3d
  if (!training?.authorized) return
  const load = training.loadSum ?? 0
  const discomfort = training.discomfortCount ?? 0
  if (discomfort <= 0 && load < XIAO_XI_PET_HEAVY_LOAD_THRESHOLD) return
  const key = `${load}:${discomfort}`
  if (key === lastSummaryCareKey) return
  lastSummaryCareKey = key
  pet.triggerHeavyLoad(
    discomfort > 0
      ? '近 3 天打卡有身体不适，先暂停高强度训练，好好休息～'
      : undefined,
  )
}

async function refreshAll(force = false): Promise<void> {
  if (loadingAll) {
    return loadingAll
  }
  if (!force && lastLoadedAt > 0 && Date.now() - lastLoadedAt < 30_000) {
    return
  }
  loadingAll = Promise.all([loadWeather(force), loadSummary()]).then(() => {
    lastLoadedAt = Date.now()
  }).finally(() => { loadingAll = null })
  return loadingAll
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

const POKE_PET_CUE_MAP: Record<AssistantMascotState, XiaoXiPetFrame> = {
  happy: 'pom_cheer',
  remind: 'memo_chat',
  rest: 'drink_bottle',
  idle: 'greet_talk',
}

function pokeMascot(): void {
  const reaction = pokeReactions[pokeIndex % pokeReactions.length]
  pokeIndex += 1
  pokeTick.value += 1
  showReaction(reaction.state, reaction.text)
  // 2 秒内连戳 >= 5 次交给 useXiaoXiPet 触发 dizzy + 桥接帧与提示气泡。
  if (pet.registerPoke()) return
  // 用户主动戳一戳属于强反馈，立即切到对应表情帧（不等待开场问候的最短停留）。
  pet.playCues([{ frame: POKE_PET_CUE_MAP[reaction.state], durationMs: 1320 }], { interrupt: true })
}

function manualRefresh(): void {
  showReaction('remind', '收到，小析马上重新整理今天的天气和待办。', 1800)
  void refreshAll(true).then(() => {
    if (/补水|水分|饮水|喝水/.test(advice.value)) {
      pet.triggerHydrate('天气建议里提到补水：少量多次喝水，运动后记得拉伸放松～')
    }
  })
}

/** 打开主抽屉（右键“主菜单”与桌宠单击共用；幂等，不因已打开而关闭）。 */
function openPanel(): void {
  pet.touch()
  if (!visible.value) visible.value = true
}

function togglePanel(): void {
  pet.touch()
  visible.value = !visible.value
}

/** 空闲倒计时结束或需要彻底贴边时：收为右侧边缘箭头（按桌宠当前脚底高度对齐）。 */
function collapseToEdge(): void {
  clearAutoCollapseTimer()
  collapseMenuOpen.value = false
  dismissGreeting()
  pet.collapseToEdge()
  visible.value = false
}

/**
 * 手动关闭（关闭按钮 / 点击面板外 / Esc / 路由跳转）：
 * 普通模式下回到用户放置的原始站位；开启散步时回到当前巡逻点继续散步；
 * 关闭后保留可拖动、可互动的动画角色精灵并重新开始空闲计时（常驻桌面时不自动归边）。
 */
function closePanel(): void {
  clearAutoCollapseTimer()
  collapseMenuOpen.value = false
  dismissGreeting()
  pet.touch()
  pet.returnFromEdge()
  visible.value = false
}

/** 点击面板外任意位置（含键盘触发的 click）关闭面板；面板内部点击不受影响。 */
function handleOutsidePanelInteract(event: Event): void {
  const target = event.target
  // 收起时间菜单独立于面板：点击菜单外任意位置先关闭菜单并恢复倒计时，再按原逻辑判断是否关闭面板。
  if (
    collapseMenuOpen.value
    && !(collapseControlRef.value && target instanceof Node && collapseControlRef.value.contains(target))
  ) {
    collapseMenuOpen.value = false
    scheduleAutoCollapse()
  }
  if (!visible.value) {
    return
  }
  if (panelRef.value && target instanceof Node && panelRef.value.contains(target)) {
    return
  }
  closePanel()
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
    pet.triggerHappy()
    if (!silent) {
      showReaction('happy', '状态参考生成好啦，小析陪你按自己的节奏来。', 2200)
    }
  } catch (error) {
    if (error instanceof ApiError && error.code === 'ASSISTANT_DISABLED') {
      emit('assistant-disabled')
      return
    }
    moodHint.value = buildLocalMoodFallback()
    moodError.value = '状态参考服务暂不可用，已先使用本地温和模板。'
    pet.triggerHappy()
  } finally {
    moodLoading.value = false
  }
}

function handleGenerateMood(): void {
  void generateMood(false)
}

function go(path: string): void {
  closePanel()
  void router.push(path)
}

function resetChatCopyFeedback(): void {
  if (copyFeedbackTimer !== undefined) {
    window.clearTimeout(copyFeedbackTimer)
    copyFeedbackTimer = undefined
  }
  copiedMessageId.value = null
  copyFeedback.value = null
}

function legacyCopyText(text: string): boolean {
  try {
    const helper = document.createElement('textarea')
    helper.value = text
    helper.setAttribute('readonly', '')
    helper.style.position = 'fixed'
    helper.style.top = '-9999px'
    helper.style.opacity = '0'
    document.body.appendChild(helper)
    helper.select()
    const done = typeof document.execCommand === 'function' && document.execCommand('copy')
    document.body.removeChild(helper)
    return done
  } catch {
    return false
  }
}

async function copyChatMessage(message: ChatMessage): Promise<void> {
  let copied = false
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(message.content)
      copied = true
    }
  } catch {
    copied = false
  }
  if (!copied) {
    copied = legacyCopyText(message.content)
  }
  resetChatCopyFeedback()
  copiedMessageId.value = message.id
  copyFeedback.value = copied ? 'copied' : 'failed'
  copyFeedbackTimer = window.setTimeout(() => {
    copiedMessageId.value = null
    copyFeedback.value = null
    copyFeedbackTimer = undefined
  }, 1600)
}

function chatCopyLabel(messageId: number): string {
  if (copiedMessageId.value !== messageId) {
    return '复制'
  }
  return copyFeedback.value === 'copied' ? '已复制' : '复制失败'
}

/** 重新请求最近一条回复：先移除该轮问答再走正常发送流程，历史上下文保持一致。 */
function regenerateLastReply(): void {
  if (chatLoading.value) {
    return
  }
  const messages = chatMessages.value
  const last = messages[messages.length - 1]
  if (!last || last.role !== 'assistant') {
    return
  }
  let userIndex = messages.length - 2
  while (userIndex >= 0 && messages[userIndex].role !== 'user') {
    userIndex -= 1
  }
  if (userIndex < 0) {
    return
  }
  const question = messages[userIndex].content
  chatMessages.value = messages.slice(0, userIndex)
  void sendChatMessage(question)
}

function onChatInputEnter(event: KeyboardEvent): void {
  // 中文输入法选词阶段按 Enter 只确认候选词，不发送消息。
  if (event.isComposing || event.keyCode === 229) {
    return
  }
  event.preventDefault()
  handleSendChat()
}

function chatHistoryPayload(): AssistantChatTurn[] {
  return chatMessages.value.slice(-CHAT_HISTORY_MESSAGES).map((message) => ({
    role: message.role,
    content: message.content,
  }))
}

function scrollChatToBottom(): void {
  // 对话消息位于底部「对话问答」容器内的独立滚动区，滚动它把最新消息带入视口。
  const element = chatStreamRef.value ?? chatMessagesRef.value
  if (element) {
    element.scrollTop = element.scrollHeight
  }
}

function onChatInputFocus(): void {
  chatInputFocused.value = true
  syncChatDockHeightBounds()
}

function onChatInputBlur(): void {
  chatInputFocused.value = false
}

/** 输入框默认一行，随 draft 内容（换行/自动折行）自动增高；到达上限后改为框内滚动。 */
function autoResizeChatInput(): void {
  const el = chatInputRef.value
  if (!el) {
    return
  }
  el.style.height = 'auto'
  const measured = el.scrollHeight > 0 ? el.scrollHeight : CHAT_INPUT_MIN_HEIGHT
  const desired = Math.min(CHAT_INPUT_MAX_HEIGHT, Math.max(CHAT_INPUT_MIN_HEIGHT, measured))
  el.style.height = `${desired}px`
  // 短屏、出错或多行草稿叠加时，让长文本在输入框内滚动，给发送按钮和提示留出空间。
  const dock = chatDockRef.value
  const overflow = dock && desired > CHAT_INPUT_MIN_HEIGHT ? Math.max(0, dock.scrollHeight - dock.clientHeight) : 0
  const available = Math.max(CHAT_INPUT_MIN_HEIGHT, desired - overflow)
  el.style.height = `${available}px`
  el.style.overflowY = measured > available ? 'auto' : 'hidden'
}

function onChatDockTransitionEnd(event: TransitionEvent): void {
  if (event.target === chatDockRef.value && event.propertyName === 'height') {
    autoResizeChatInput()
  }
}

function persistChatHistoryRecords(): void {
  try {
    window.localStorage.setItem(CHAT_HISTORY_STORAGE_KEY, JSON.stringify(chatHistoryRecords.value))
  } catch {
    /* 忽略存储异常，历史记录仍保留在当前会话内存中 */
  }
}

function saveChatHistoryRecord(record: Omit<ChatHistoryRecord, 'id' | 'createdAt'>): void {
  const entry: ChatHistoryRecord = {
    ...record,
    id: `chat-${Date.now().toString(36)}-${++chatHistoryRecordSeq}`,
    createdAt: Date.now(),
  }
  chatHistoryRecords.value = [entry, ...chatHistoryRecords.value].slice(0, CHAT_HISTORY_MAX_RECORDS)
  activeHistoryRecordId.value = entry.id
  persistChatHistoryRecords()
}

function openChatHistoryRecord(record: ChatHistoryRecord): void {
  if (chatLoading.value) return
  chatRequestSeq += 1
  pet.finishChatRequest()
  resetChatCopyFeedback()
  chatError.value = ''
  chatPendingText.value = ''
  chatRetryText.value = ''
  chatMessageSeq += 2
  chatSamplesOpen.value = false
  chatMessages.value = [
    {
      id: chatMessageSeq - 1,
      role: 'user',
      content: record.question,
    },
    {
      id: chatMessageSeq,
      role: 'assistant',
      content: record.answer,
      expression: record.expression,
      source: record.source,
      aiGenerated: record.aiGenerated,
      disclaimer: record.disclaimer || ASSISTANT_CHAT_DISCLAIMER,
      safetyGuidance: record.safetyGuidance,
    },
  ]
  activeHistoryRecordId.value = record.id
  void nextTick(scrollChatToBottom)
}

function deleteChatHistoryRecord(recordId: string): void {
  const next = chatHistoryRecords.value.filter((record) => record.id !== recordId)
  if (next.length === chatHistoryRecords.value.length) return
  chatHistoryRecords.value = next
  persistChatHistoryRecords()
  if (activeHistoryRecordId.value === recordId) {
    resetChatConversation()
  }
}

function onChatHistoryPointerDown(event: PointerEvent): void {
  if (event.button > 0) return
  const el = chatHistoryStripRef.value
  if (!el) return
  chatHistorySuppressClick = false
  const pointerId = event.pointerId ?? 0
  chatHistoryDragState = {
    pointerId,
    startX: event.clientX,
    startScrollLeft: el.scrollLeft,
    moved: false,
  }
  // 不在 pointerdown 时立即捕获指针：捕获后 mouseup/click 会重定向到记录条容器，导致点击记录按钮无法打开对话。
  // 等 pointermove 超过拖动阈值、真正开始横向拖动时再 setPointerCapture。
}

function onChatHistoryPointerMove(event: PointerEvent): void {
  const state = chatHistoryDragState
  if (!state || (event.pointerId ?? 0) !== state.pointerId) return
  const deltaX = event.clientX - state.startX
  if (!state.moved && Math.abs(deltaX) > CHAT_HISTORY_DRAG_THRESHOLD) {
    state.moved = true
    chatHistoryDragging.value = true
    const strip = chatHistoryStripRef.value
    if (strip && typeof strip.setPointerCapture === 'function' && event.pointerId !== undefined) {
      try {
        strip.setPointerCapture(event.pointerId)
      } catch {
        /* 忽略不支持指针捕获的环境 */
      }
    }
  }
  if (!state.moved) return
  if (event.cancelable) event.preventDefault()
  const el = chatHistoryStripRef.value
  if (el) {
    el.scrollLeft = state.startScrollLeft - deltaX
  }
}

function endChatHistoryDrag(event?: PointerEvent): void {
  const state = chatHistoryDragState
  if (!state) return
  if (event && (event.pointerId ?? 0) !== state.pointerId) return
  if (state.moved) {
    chatHistorySuppressClick = true
  }
  const el = chatHistoryStripRef.value
  if (el && typeof el.releasePointerCapture === 'function' && event?.pointerId !== undefined) {
    try {
      el.releasePointerCapture(event.pointerId)
    } catch {
      /* 忽略指针捕获释放异常 */
    }
  }
  chatHistoryDragState = null
  chatHistoryDragging.value = false
}

function onChatHistoryClickCapture(event: MouseEvent): void {
  if (!chatHistorySuppressClick) return
  chatHistorySuppressClick = false
  event.preventDefault()
  event.stopPropagation()
}

function onChatHistoryWheel(event: WheelEvent): void {
  const el = chatHistoryStripRef.value
  if (!el || el.scrollWidth <= el.clientWidth) return
  const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
  if (!delta) return
  el.scrollLeft += delta
  event.preventDefault()
}

async function sendChatMessage(rawText: string): Promise<void> {
  const text = rawText.trim()
  if (!text || chatLoading.value) {
    return
  }
  resetChatCopyFeedback()
  const seq = ++chatRequestSeq
  const history = chatHistoryPayload()
  chatLoading.value = true
  chatError.value = ''
  chatRetryText.value = ''
  chatPendingText.value = text
  pet.triggerChatSubmit(text)
  void nextTick(scrollChatToBottom)
  try {
    const locatedAdcode = weather.value?.located ? weather.value.adcode : undefined
    const response = await sendAssistantChat({
      message: text,
      history,
      ...(locatedAdcode ? { adcode: locatedAdcode } : {}),
    })
    if (seq !== chatRequestSeq) {
      return
    }
    const expression = response.emotion || response.source === 'SAFETY' ? chatExpression(response) : undefined
    const disclaimer = response.disclaimer || ASSISTANT_CHAT_DISCLAIMER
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
        expression,
        source: response.source,
        aiGenerated: response.aiGenerated,
        disclaimer,
        safetyGuidance: response.safetyGuidance,
      },
    )
    saveChatHistoryRecord({
      question: text,
      answer: response.reply,
      expression,
      source: response.source,
      aiGenerated: response.aiGenerated,
      disclaimer,
      safetyGuidance: response.safetyGuidance,
    })
    // 提问完成后示例问题保持隐藏，仅保留对话框标题旁的折叠箭头按需再展开。
    chatSamplesOpen.value = false
    // 对话时桌宠画布隐藏，表情在本条回复上播放，避免旧关键词逻辑把关心误播成应援。
    if (response.source === 'SAFETY' || !response.emotion) {
      pet.triggerChatResponse(response.reply, { source: response.source })
    } else {
      pet.finishChatRequest()
    }
    if (chatDraft.value.trim() === text) {
      chatDraft.value = ''
    }
  } catch (error) {
    if (seq !== chatRequestSeq) {
      return
    }
    pet.finishChatRequest()
    if (error instanceof ApiError && error.code === 'ASSISTANT_DISABLED') {
      emit('assistant-disabled')
      return
    }
    chatError.value = error instanceof ApiError && error.status === 404
      ? '问答服务暂时不可用，请稍后重试'
      : errorMessage(error, '问答暂时不可用，请稍后重试')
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

function clampChatDockHeight(height: number, max = CHAT_DOCK_MAX_HEIGHT): number {
  return Math.min(Math.max(CHAT_DOCK_MIN_HEIGHT, max), Math.max(CHAT_DOCK_MIN_HEIGHT, Math.round(height)))
}

function persistChatDockHeight(): void {
  try {
    window.localStorage.setItem(CHAT_DOCK_STORAGE_KEY, String(chatDockHeight.value))
  } catch {
    /* 忽略存储异常 */
  }
}

/** 在示例问题仍渲染时读取真实高度并缓存，隐藏后用于给对话容器补足高度。 */
function measureChatSamplesSlot(): void {
  const height = chatSamplesRef.value?.offsetHeight ?? 0
  if (height > 0) {
    chatSamplesSlotHeight.value = height
  }
}

/** 标题旁的折叠箭头：展开/收起示例问题；示例问题让出的空间由对话容器自动补齐。 */
function toggleChatSamples(): void {
  if (chatLoading.value) return
  measureChatSamplesSlot()
  chatSamplesOpen.value = !chatSamplesOpen.value
  void nextTick(() => {
    measureChatSamplesSlot()
    syncChatDockHeightBounds()
    if (chatDockActive.value && !chatDockManualHeight) {
      chatDockHeight.value = Math.max(CHAT_DOCK_MIN_HEIGHT, chatDockMaxHeight.value)
    }
    autoResizeChatInput()
  })
}

/** 根据抽屉实际可用高度计算对话问答容器的最大高度（示例问题展开时一并扣除其占用）。 */
function measureChatDockMaxHeight(): number {
  const dock = chatDockRef.value
  const panel = dock?.closest('.xiaoxi-panel') as HTMLElement | null
  if (panel && panel.clientHeight > 0) {
    const head = panel.querySelector<HTMLElement>('.xiaoxi-panel__head')
    const foot = panel.querySelector<HTMLElement>('.xiaoxi-panel__foot')
    const samples = panel.querySelector<HTMLElement>('.xiaoxi-chat-samples')
    const chrome = (head?.offsetHeight ?? 0) + (foot?.offsetHeight ?? 0) + (samples?.offsetHeight ?? 0)
    const bodyMin = Math.min(CHAT_BODY_MIN_HEIGHT, Math.floor(panel.clientHeight / 4))
    const available = panel.clientHeight - chrome - bodyMin
    // 真实布局可用高度超过 560 时不再截断：对话完成后容器占满问候区以下的抽屉空间。
    return Math.max(CHAT_DOCK_MIN_HEIGHT, Math.floor(available))
  }
  return CHAT_DOCK_MAX_HEIGHT
}

function syncChatDockHeightBounds(): void {
  chatDockMaxHeight.value = measureChatDockMaxHeight()
}

/**
 * 移动端软键盘弹起时，fixed 面板的 100dvh 可能被键盘遮挡（尤其 iOS Safari）。
 * 用 visualViewport 的真实可视高度与偏移把面板约束到键盘上方；桌面端/键盘关闭时清空内联样式。
 */
function updateChatViewport(): void {
  chatViewportRaf = undefined
  const vv = window.visualViewport
  if (!visible.value || !vv || vv.height <= 0) {
    chatViewportStyle.value = {}
    return
  }
  const keyboardOpen = window.innerHeight - vv.height > 120
  if (!keyboardOpen) {
    chatViewportStyle.value = {}
    return
  }
  chatViewportStyle.value = {
    top: `${Math.max(0, Math.round(vv.offsetTop))}px`,
    height: `${Math.round(vv.height)}px`,
    maxHeight: `${Math.round(vv.height)}px`,
    bottom: 'auto',
  }
  syncChatDockHeightBounds()
  autoResizeChatInput()
  if (chatDockActive.value) {
    void nextTick(() => {
      scrollChatToBottom()
      autoResizeChatInput()
    })
  }
}

function scheduleChatViewportSync(): void {
  if (typeof window.requestAnimationFrame !== 'function') {
    updateChatViewport()
    return
  }
  if (chatViewportRaf !== undefined) {
    return
  }
  chatViewportRaf = window.requestAnimationFrame(updateChatViewport)
}

function bindChatViewport(): void {
  const vv = window.visualViewport
  if (!vv) {
    return
  }
  vv.addEventListener('resize', scheduleChatViewportSync, { passive: true })
  vv.addEventListener('scroll', scheduleChatViewportSync, { passive: true })
  scheduleChatViewportSync()
}

function unbindChatViewport(): void {
  const vv = window.visualViewport
  if (vv) {
    vv.removeEventListener('resize', scheduleChatViewportSync)
    vv.removeEventListener('scroll', scheduleChatViewportSync)
  }
  if (chatViewportRaf !== undefined && typeof window.cancelAnimationFrame === 'function') {
    window.cancelAnimationFrame(chatViewportRaf)
  }
  chatViewportRaf = undefined
  chatViewportStyle.value = {}
}

/**
 * 无对话时容器无需为消息记录预留大段高度：
 * 若 localStorage 里还留着旧版拖到很高的高度（如 560px），打开面板时收回默认紧凑高度，
 * 避免标题/快捷问题/输入框贴顶、下方出现整块空白。
 */
function normalizeIdleChatDockHeight(): void {
  if (!chatDockEngaged.value && chatDockHeight.value > CHAT_DOCK_DEFAULT_HEIGHT) {
    chatDockHeight.value = CHAT_DOCK_DEFAULT_HEIGHT
    persistChatDockHeight()
  }
}

/** 有对话时展开为问候区以下全部可用高度；仅输入草稿时只小幅抬升。 */
function expandChatDockForActive(): void {
  const max = measureChatDockMaxHeight()
  chatDockMaxHeight.value = max
  const target = chatDockActive.value
    ? Math.max(CHAT_DOCK_MIN_HEIGHT, max)
    : Math.min(max, CHAT_DOCK_COMPOSE_HEIGHT)
  if (chatDockHeight.value < target) {
    chatDockHeight.value = target
  }
}

function setChatDockHeight(height: number, max = chatDockMaxHeight.value): void {
  const clamped = clampChatDockHeight(height, max)
  chatDockHeight.value = clamped
  // 自动展开期间用户主动拖拽/键盘调节时，以手动高度为准，清空草稿或会话后不回滚覆盖。
  if (chatDockEngaged.value) {
    chatDockManualHeight = true
    if (chatDockHeightBeforeCompose !== null) {
      chatDockHeightBeforeCompose = clamped
    }
  }
}

function cleanupChatDockResize(): void {
  window.removeEventListener('pointermove', onChatDockResizeMove)
  window.removeEventListener('pointerup', onChatDockResizeEnd)
  window.removeEventListener('pointercancel', onChatDockResizeEnd)
  document.body.classList.remove('xiaoxi-chat-resizing')
  chatDockResizeState = null
  chatDockResizing.value = false
}

function onChatDockResizeStart(event: PointerEvent): void {
  if (event.button > 0) {
    return
  }
  event.preventDefault()
  const maxHeight = measureChatDockMaxHeight()
  chatDockMaxHeight.value = maxHeight
  const offset = chatSamplesCompensation.value
  const maxLogical = Math.max(CHAT_DOCK_MIN_HEIGHT, maxHeight - offset)
  const measured = chatDockRef.value?.getBoundingClientRect().height || chatDockDisplayHeight.value
  chatDockResizeState = {
    pointerId: event.pointerId ?? 0,
    startY: event.clientY,
    startHeight: Math.min(maxLogical, Math.max(CHAT_DOCK_MIN_HEIGHT, Math.round(measured - offset))),
    maxHeight,
  }
  chatDockResizing.value = true
  document.body.classList.add('xiaoxi-chat-resizing')
  window.addEventListener('pointermove', onChatDockResizeMove)
  window.addEventListener('pointerup', onChatDockResizeEnd)
  window.addEventListener('pointercancel', onChatDockResizeEnd)
}

function onChatDockResizeMove(event: PointerEvent): void {
  const state = chatDockResizeState
  if (!state || (event.pointerId ?? 0) !== state.pointerId) {
    return
  }
  if (event.cancelable) {
    event.preventDefault()
  }
  // 向上拖动（clientY 变小）对话问答容器增高，向下拖动收缩
  setChatDockHeight(state.startHeight + (state.startY - event.clientY), state.maxHeight)
}

function onChatDockResizeEnd(): void {
  const hadState = chatDockResizeState !== null
  cleanupChatDockResize()
  if (hadState) {
    persistChatDockHeight()
    void nextTick(autoResizeChatInput)
  }
}

function onChatDockResizeKeydown(event: KeyboardEvent): void {
  const max = measureChatDockMaxHeight()
  chatDockMaxHeight.value = max
  switch (event.key) {
    case 'ArrowUp':
      event.preventDefault()
      setChatDockHeight(chatDockBaseHeight.value + CHAT_DOCK_RESIZE_STEP, max)
      persistChatDockHeight()
      break
    case 'ArrowDown':
      event.preventDefault()
      setChatDockHeight(chatDockBaseHeight.value - CHAT_DOCK_RESIZE_STEP, max)
      persistChatDockHeight()
      break
    case 'Home':
      event.preventDefault()
      setChatDockHeight(CHAT_DOCK_MIN_HEIGHT, max)
      persistChatDockHeight()
      break
    case 'End':
      event.preventDefault()
      setChatDockHeight(max, max)
      persistChatDockHeight()
      break
  }
}

function onChatDockResizeDoubleClick(): void {
  // 双击恢复默认高度，便于用户快速回到初始布局
  setChatDockHeight(CHAT_DOCK_DEFAULT_HEIGHT, measureChatDockMaxHeight())
  persistChatDockHeight()
}

function askChatQuestion(question: string): void {
  void sendChatMessage(question)
}

function retryChat(): void {
  if (chatRetryText.value) {
    void sendChatMessage(chatRetryText.value)
  }
}

function resetChatConversation(): void {
  chatRequestSeq += 1
  pet.finishChatRequest()
  resetChatCopyFeedback()
  chatMessages.value = []
  activeHistoryRecordId.value = null
  chatDraft.value = ''
  chatError.value = ''
  chatPendingText.value = ''
  chatRetryText.value = ''
  chatLoading.value = false
  // 当前没有进行中的对话时，重新打开抽屉回到“示例问题默认展开”的初始状态；有对话/查看历史记录时保持提问后的隐藏态。
  chatSamplesOpen.value = !hasConversation.value && !activeHistoryRecordId.value
  void nextTick(() => {
    if (!hasConversation.value) {
      setChatDockHeight(CHAT_DOCK_DEFAULT_HEIGHT, measureChatDockMaxHeight())
    }
  })
}

function clearChat(): void {
  chatHistoryRecords.value = []
  chatHistoryQuery.value = ''
  persistChatHistoryRecords()
  resetChatConversation()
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
    dismissGreeting()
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

/** 悬停/聚焦问候气泡时暂停问候倒计时与空闲归边倒计时；移出/失焦后恢复。 */
function onGreetingInteractStart(): void {
  pauseGreetingCountdown()
  clearAutoCollapseTimer()
}

function onGreetingInteractEnd(): void {
  resumeGreetingCountdown()
  scheduleAutoCollapse()
}

function dismissGreeting(): void {
  companion.clear()
  greetingVisible.value = false
  companionExpanded.value = false
  greetingPaused.value = false
  clearGreetingTimer()
  greetingRemaining = ASSISTANT_GREETING_DURATION
}

function dismissGreetingToday(): void {
  if (muted.value) {
    mutedInMemory = ''
    try {
      window.localStorage.removeItem(ASSISTANT_GREETING_DND_STORAGE_KEY)
    } catch { /* 受限存储中仅更新本页状态 */ }
    muted.value = false
    return
  }
  muteAssistantGreetingToday()
  if (!isAssistantGreetingMutedToday()) mutedInMemory = currentDateKey()
  muted.value = true
  dismissGreeting()
}

function showCompanion(expand = false, forceExpanded = false): void {
  if (visible.value || pet.dragging.value || pet.hidden.value) return
  pet.closeMenu()
  pet.touch()
  muted.value = remindersMuted()
  const paused = greetingPaused.value
  const wasVisible = greetingVisible.value
  // 定时提醒/首次打开默认折叠；卡片已展开时更新互动结果不把功能去收回，避免点一次动作就被折叠。
  if (!wasVisible || forceExpanded) companionExpanded.value = expand
  greetingVisible.value = true
  startGreetingCountdown(12_000)
  if (paused) pauseGreetingCountdown()
  scheduleAutoCollapse()
}

/** 气泡默认只展示问候；点击底部入口时才展开“摸摸头/日程/天气/达标 + 小析装扮”。 */
function toggleCompanionFeatures(): void {
  pet.touch()
  companionExpanded.value = !companionExpanded.value
}

function interact(topic: CompanionTopic): void {
  pet.touch()
  if (topic === 'pet') {
    const reaction = pokeReactions[pokeIndex++ % pokeReactions.length]
    pokeTick.value++
    // 摸摸头走独立通道（blinkSignal → 16 帧摸摸头雪碧图）；pet.react() 会把状态置为
    // react/happy，经 resolveAction 映射成 cheer（举花球）抢占摸摸头动画，故改用 pet.pat()。
    pet.pat()
    companion.say({ topic, title: '小析', ...reaction })
    return
  }
  void companion.ask(topic)
}

/** 点击表情按钮：立即播放对应行动流；动作锁/冷却由 useXiaoXiPet 的行动流状态机统一处理。 */
function playEmotion(actionId: XiaoXiActionFlowId): void {
  pet.touch()
  pet.playAction(actionId)
}

function cancelCompanionTimers(): void {
  // 悬停/长按计时已迁移到 useXiaoXiPet；这里保留为互动弹层/拖拽前的统一清理钩子。
}

/** 键盘 Shift+F10 / ↑ 或右键菜单“互动与换装”：展开互动与换装功能区并聚焦首个互动按钮。 */
function focusCompanionMenu(): void {
  if (pet.dragging.value) return
  cancelCompanionTimers()
  pet.closeMenu()
  showCompanion(true, true)
  void nextTick(() => greetingRef.value?.querySelector<HTMLButtonElement>('.xiaoxi-companion__action')?.focus())
}

function followCompanionLink(): void {
  const path = companionNote.value?.action?.path
  if (path) {
    dismissGreeting()
    go(path)
  } else {
    openFromGreeting()
  }
}

function maybeShowGreeting(): void {
  if (visible.value || pet.hidden.value || remindersMuted()) {
    return
  }
  companionExpanded.value = false
  greetingVisible.value = true
  startGreetingCountdown(ASSISTANT_GREETING_DURATION)
}

function openFromGreeting(): void {
  pet.touch()
  dismissGreeting()
  if (!visible.value) {
    visible.value = true
  }
}

/* --------------------------- 桌宠交互：摸头 / 散步 / 停靠 / 隐藏 --------------------------- */
function patPet(options: { inline?: boolean; closePanel?: boolean } = {}): { shown: boolean; text: string } {
  if (options.closePanel && visible.value) {
    closePanel()
  }
  const result = pet.pat()
  if (options.inline && result.shown) {
    // 抽屉打开时复用品牌戳一戳气泡（固定层气泡会被抽屉遮挡），冷却内不重复弹文案
    showReaction('happy', result.text, 2200)
    pokeTick.value += 1
  }
  return result
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && collapseMenuOpen.value) {
    event.preventDefault()
    collapseMenuOpen.value = false
    scheduleAutoCollapse()
    return
  }
  if (event.key === 'Escape' && greetingVisible.value) {
    if (greetingRef.value?.contains(document.activeElement)) pet.focusPet()
    dismissGreeting()
    return
  }
  if (event.key === 'Escape' && visible.value) {
    event.preventDefault()
    closePanel()
  }
}

watch(visible, (open) => {
  syncDockedBodyClass(open)
  pet.touch()
  if (!open) {
    collapseMenuOpen.value = false
  }
  if (open) {
    cancelCompanionTimers()
    dismissGreeting()
    greetingNow.value = new Date()
    chatDockManualHeight = false
    // 尚未提问（当前无对话/未在查看历史记录）时，打开抽屉始终恢复示例问题，不受本机旧历史记录或上次手动收起影响。
    if (!hasConversation.value && !activeHistoryRecordId.value) {
      chatSamplesOpen.value = true
    }
    bindChatViewport()
    void refreshAll()
    void nextTick(() => {
      measureChatSamplesSlot()
      syncChatDockHeightBounds()
      normalizeIdleChatDockHeight()
      if (chatDockActive.value) {
        expandChatDockForActive()
      }
      autoResizeChatInput()
    })
  } else {
    chatInputFocused.value = false
    chatDockManualHeight = false
    unbindChatViewport()
  }
  scheduleAutoCollapse()
})

watch([chatDraft, chatError, chatDockCompact, chatDockBaseHeight], autoResizeChatInput, { flush: 'post' })

// 输入草稿只小幅抬升并显示小占位；真正开始对话才展开到大面板并挤开其余功能，清空会话后回到默认紧凑高度。
watch([hasConversation, chatComposing], ([conversation, composing], [wasConversation, wasComposing]) => {
  if (!visible.value) {
    return
  }
  if (conversation === wasConversation && composing === wasComposing) {
    return
  }
  syncChatDockHeightBounds()
  const max = chatDockMaxHeight.value
  if (conversation) {
    if (!wasConversation) {
      chatDockManualHeight = false
      chatDockHeightBeforeCompose = null
    }
    if (!chatDockManualHeight) {
      const target = Math.max(CHAT_DOCK_MIN_HEIGHT, max)
      if (chatDockHeight.value < target) {
        chatDockHeight.value = target
      }
    }
  } else if (composing) {
    if (!wasComposing) {
      chatDockHeightBeforeCompose = chatDockBaseHeight.value
    }
    if (!chatDockManualHeight) {
      const target = Math.min(max, CHAT_DOCK_COMPOSE_HEIGHT)
      if (chatDockHeight.value < target) {
        chatDockHeight.value = target
      }
    }
  } else {
    const restore = chatDockHeightBeforeCompose ?? CHAT_DOCK_DEFAULT_HEIGHT
    chatDockHeightBeforeCompose = null
    if (!chatDockManualHeight) {
      // 精确恢复输入前的用户高度（包括 132/148px 紧凑高度）。
      chatDockHeight.value = clampChatDockHeight(restore, max)
    }
    chatDockManualHeight = false
  }
  void nextTick(() => {
    scrollChatToBottom()
    autoResizeChatInput()
  })
})

watch(autoCollapsePaused, (paused) => {
  if (!visible.value) {
    return
  }
  if (paused) {
    clearAutoCollapseTimer()
  } else {
    scheduleAutoCollapse()
  }
})

/**
 * 示例问题显隐后重新按真实布局计算对话容器上限与目标高度：
 * 发送提问时示例条被卸载，需等 DOM 更新后再测最大高度（否则会沿用示例条仍占位时的偏小上限）；
 * 展开态点击箭头展开示例问题时，同样为示例条让出高度，收起后再平滑回弹到展开高度。
 */
watch(showChatSamples, () => {
  if (!visible.value) {
    return
  }
  void nextTick(() => {
    measureChatSamplesSlot()
    syncChatDockHeightBounds()
    if (chatDockActive.value && !chatDockManualHeight) {
      chatDockHeight.value = Math.max(CHAT_DOCK_MIN_HEIGHT, chatDockMaxHeight.value)
    }
    autoResizeChatInput()
  })
})

watch(() => route.fullPath, () => {
  dismissGreeting()
  if (visible.value) {
    closePanel()
  }
})

watch(assistantSkin, (skin, oldSkin) => {
  if (skin === 'cartoon' && oldSkin !== 'cartoon') {
    preloadAssistantMascots()
    preloadAssistantPetMascots()
  }
})

/**
 * 散步开关/自动切换（宽屏默认开、窄屏默认关、减少动态效果强制关）：
 * 散步不再置底停靠，也不为桌宠给主内容底部让位；桌宠在用户放置的任意位置/高度自由行走。
 */
watch(
  [() => pet.patrolMode.value, pet.hidden, pet.edgeTab, visible],
  () => {
    scheduleAutoCollapse()
  },
  { immediate: true },
)

/** 窗口缩放时仅同步问答区高度约束；桌宠坐标/缩放由 useXiaoXiPet 统一钳制。 */
let stopPetEventBridge: (() => void) | undefined
/** 看板/打卡/报告页面的最小事件钩子 → 桌宠表情与气泡反馈。 */
function handleExternalPetEvent(event: XiaoXiPetExternalEvent): void {
  switch (event.type) {
    case 'check-in-done':
      pet.triggerCheckInDone(event.message)
      break
    case 'report-ready':
      pet.triggerReportReady(event.message)
      break
    case 'low-score':
      pet.triggerLowScore(event.message)
      break
    case 'heavy-load':
      pet.triggerHeavyLoad(event.message)
      break
    case 'hydrate':
      pet.triggerHydrate(event.message)
      break
    case 'happy':
      pet.triggerHappy(event.message)
      break
    case 'point-tip':
      pet.triggerPointTip(event.message)
      break
    case 'sprint-mode':
      pet.setSprintMode(event.on)
      break
  }
}

function handleWindowResize(): void {
  if (!visible.value) return
  measureChatSamplesSlot()
  syncChatDockHeightBounds()
  void nextTick(autoResizeChatInput)
}

onMounted(() => {
  if (assistantSkin.value === 'cartoon') {
    preloadAssistantMascots()
    preloadAssistantPetMascots()
  }
  stopPetEventBridge = onXiaoXiPetEvent(handleExternalPetEvent)
  // 场所页定位成功后同步刷新小析天气（使用内存中共享的定位坐标）
  stopLocationListener = onUserLocationFix(() => {
    void loadWeather()
  })
  window.addEventListener('keydown', handleKeydown)
  window.addEventListener('resize', handleWindowResize)
  document.addEventListener('pointerdown', handleOutsidePanelInteract, true)
  document.addEventListener('click', handleOutsidePanelInteract, true)
  void refreshAll()
  maybeShowGreeting()
  scheduleAutoCollapse()
})

onBeforeUnmount(() => {
  stopPetEventBridge?.()
  stopPetEventBridge = undefined
  stopLocationListener?.()
  stopLocationListener = undefined
  cancelCompanionTimers()
  resetChatCopyFeedback()
  chatRequestSeq += 1
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('resize', handleWindowResize)
  document.removeEventListener('pointerdown', handleOutsidePanelInteract, true)
  document.removeEventListener('click', handleOutsidePanelInteract, true)
  cleanupChatDockResize()
  unbindChatViewport()
  clearGreetingTimer()
  clearAutoCollapseTimer()
  syncDockedBodyClass(false)
  if (reactionTimer) window.clearTimeout(reactionTimer)
})
</script>

<template>
  <div
    class="xiaoxi-root"
    :data-pet-state="pet.state.value"
    :data-pet-frame="pet.frame.value"
    :data-pet-outfit="pet.outfit.value"
    :data-pet-patrol="pet.patrolMode.value ? 'on' : 'off'"
    :data-pet-scale="pet.scale.value"
    :data-pet-action="pet.actionState.value"
  >
    <!-- 桌宠悬浮层：无边框桌宠（任意位置悬浮/散步） + 悬停/摸摸头气泡 + 自定义右键菜单 + 闹钟 + 恢复入口。 -->
    <XiaoXiPetOverlay
      :pet="pet"
      :drawer-open="visible"
      :greeting-open="greetingVisible"
      :skin="assistantSkin"
      :mascot-state="mascotState"
      @open-main="openPanel"
      @open-companion="focusCompanionMenu"
    />

    <Transition name="xiaoxi-panel">
      <section
        v-if="visible"
        id="xiaoxi-panel"
        ref="panelRef"
        class="xiaoxi-panel"
        :class="`xiaoxi-skin--${assistantSkin}`"
        :style="chatViewportStyle"
        :data-xiaoxi-skin="assistantSkin"
        role="dialog"
        aria-label="小析助手"
        @pointerdown="scheduleAutoCollapse"
        @pointermove="scheduleAutoCollapse"
        @keydown="scheduleAutoCollapse"
        @wheel.passive="scheduleAutoCollapse"
        @touchstart.passive="scheduleAutoCollapse"
        @input="scheduleAutoCollapse"
        @focusin="scheduleAutoCollapse"
      >
        <header class="xiaoxi-panel__head">
          <div class="xiaoxi-brand">
            <button
              type="button"
              class="xiaoxi-brand__mascot"
              aria-label="戳一戳小析；双击摸摸头"
              title="戳一戳小析；双击摸摸头"
              @click="pokeMascot"
              @dblclick.stop="patPet({ inline: true })"
            >
              <XiaoXiMascot
                :state="displayMascotState"
                :skin="assistantSkin"
                :outfit="pet.outfit.value"
                :accessories="pet.accessoriesEnabled.value"
                alt="小析当前状态"
              />
            </button>
            <div class="xiaoxi-brand__text">
              <strong>小析</strong>
              <span>体质健康助手 · 仅本人数据</span>
            </div>
          </div>
          <div class="xiaoxi-panel__actions">
            <div ref="collapseControlRef" class="xiaoxi-collapse-control">
              <button
                type="button"
                class="xiaoxi-icon-btn xiaoxi-collapse-toggle"
                :class="{ 'is-open': collapseMenuOpen, 'is-pinned': autoCollapseDelay === 'always' }"
                data-testid="xiaoxi-collapse-delay-toggle"
                aria-haspopup="menu"
                :aria-expanded="collapseMenuOpen"
                aria-controls="xiaoxi-collapse-delay-menu"
                :aria-label="`收起时间：${autoCollapseDelayOption.label}`"
                :title="`收起时间：${autoCollapseDelayOption.label}`"
                @click.stop="toggleCollapseMenu"
              >
                <el-icon aria-hidden="true"><Timer /></el-icon>
              </button>
              <Transition name="xiaoxi-collapse-menu">
                <div
                  v-if="collapseMenuOpen"
                  id="xiaoxi-collapse-delay-menu"
                  class="xiaoxi-collapse-menu"
                  role="menu"
                  aria-label="自动收起时间"
                >
                  <p class="xiaoxi-collapse-menu__title">收起时间</p>
                  <button
                    v-for="option in ASSISTANT_COLLAPSE_DELAY_OPTIONS"
                    :key="option.value"
                    type="button"
                    class="xiaoxi-collapse-menu__option"
                    :class="{ 'is-active': autoCollapseDelay === option.value }"
                    role="menuitemradio"
                    :aria-checked="autoCollapseDelay === option.value"
                    :data-collapse-delay="option.value"
                    @click="selectCollapseDelay(option.value)"
                  >
                    <span>{{ option.label }}</span>
                    <el-icon v-if="autoCollapseDelay === option.value" class="xiaoxi-collapse-menu__check" aria-hidden="true">
                      <Check />
                    </el-icon>
                  </button>
                  <p class="xiaoxi-collapse-menu__hint">{{ autoCollapseDelayHint }}</p>
                </div>
              </Transition>
            </div>
            <button
              type="button"
              class="xiaoxi-icon-btn xiaoxi-skin-toggle"
              :class="{ 'is-cartoon': assistantSkin === 'cartoon' }"
              :aria-label="assistantSkin === 'default' ? '切换界面风格为卡通（当前默认）' : '切换界面风格为默认（当前卡通）'"
              :title="assistantSkin === 'default' ? '切换界面风格为卡通（当前默认）' : '切换界面风格为默认（当前卡通）'"
              @click="toggleAssistantSkin"
            >
              <el-icon aria-hidden="true"><Brush /></el-icon>
            </button>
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
                <XiaoXiMascot
                  :state="displayMascotState"
                  :skin="assistantSkin"
                  :outfit="pet.outfit.value"
                  :accessories="pet.accessoriesEnabled.value"
                />
              </span>
              <span class="xiaoxi-poke-bubble__text">{{ reactionText }}</span>
            </div>
          </Transition>
        </header>

        <div class="xiaoxi-panel__body">
          <!-- 整合后：欢迎区只保留动态问候；提问统一收敛到对话框上方「示例问题」，不再重复渲染快捷提问与本地摘要气泡。 -->
          <section class="xiaoxi-welcome" aria-label="小析问候">
            <p class="xiaoxi-welcome__greeting" role="status" aria-live="polite">{{ greeting }}</p>
          </section>

          <section class="xiaoxi-section" aria-label="今日天气与运动建议">
            <div class="xiaoxi-section__head">
              <h3>天气与运动建议</h3>
              <div class="xiaoxi-section__tools">
                <span v-if="weather" class="xiaoxi-muted">{{ weather.city }} · {{ weather.adcode }}</span>
                <button type="button" class="xiaoxi-link-btn" @click="go('/student/ext/venues')">附近运动场所</button>
              </div>
            </div>
            <div v-if="weatherError" class="xiaoxi-error" role="alert">
              <span>{{ weatherError }}</span>
              <button type="button" class="xiaoxi-link-btn" @click="loadWeather(true)">重试</button>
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
                <span v-if="weather.located && !weather.degraded" class="xiaoxi-chip">当前定位</span>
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
              <div class="xiaoxi-section__tools">
                <button type="button" class="xiaoxi-link-btn" @click="go('/student/growth/consents')">授权设置</button>
                <button
                  v-if="summary"
                  type="button"
                  class="xiaoxi-chip xiaoxi-chip--action"
                  @click="go('/notifications')"
                >
                  通知 · 未读 {{ summary.unreadNotifications }}
                </button>
              </div>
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
                    <div class="xiaoxi-section__tools">
                      <span class="xiaoxi-muted">{{ summary.todaySessions.length }} 个</span>
                      <button type="button" class="xiaoxi-link-btn" @click="go('/student/growth/plan')">今日计划</button>
                    </div>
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
                  <button
                    type="button"
                    class="xiaoxi-metric xiaoxi-metric--action"
                    title="查看饮食参考"
                    @click="go('/student/growth/meals')"
                  >
                    <span class="xiaoxi-metric__label">近 3 天饮食参考</span>
                    <strong class="xiaoxi-metric__value xiaoxi-metric__value--small">{{ dietText }}</strong>
                    <span class="xiaoxi-metric__sub">
                      <template v-if="summary.diet3d.authorized">
                        覆盖 {{ summary.diet3d.coverageDays }} 天 · {{ summary.diet3d.itemCount }} 道菜
                      </template>
                      <template v-else>开启营养授权后汇总</template>
                    </span>
                    <span class="xiaoxi-metric__link">
                      饮食参考
                      <el-icon aria-hidden="true"><ArrowRight /></el-icon>
                    </span>
                  </button>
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

          <section class="xiaoxi-section xiaoxi-mood" aria-label="状态参考提示">
            <details class="xiaoxi-mood__details">
              <summary class="xiaoxi-mood__summary">
                <span class="xiaoxi-mood__title">
                  <h3>状态参考</h3>
                  <span class="xiaoxi-chip">相关性参考</span>
                </span>
                <span class="xiaoxi-mood__toggle" aria-hidden="true">
                  <span class="xiaoxi-mood__toggle-open">展开</span>
                  <span class="xiaoxi-mood__toggle-close">收起</span>
                  <el-icon class="xiaoxi-mood__chevron"><ArrowDown /></el-icon>
                </span>
              </summary>
              <div class="xiaoxi-mood__body">
                <p class="xiaoxi-mood-intro">
                  选一个此刻的心情标签（可选），小析会结合已授权摘要生成 1–2 句状态参考。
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
              </div>
            </details>
          </section>

          <!-- 单滚动容器：仅放问候/天气/概览/状态等差异化信息卡片；页面入口已就近并入各卡片，不再重复单列快捷入口。 -->
        </div>

        <!-- 示例问题：首次空会话默认展示；提问后隐藏，标题行内箭头可直接收起，隐藏后由对话容器标题旁箭头按需展开。 -->
        <section
          v-if="showChatSamples"
          id="xiaoxi-chat-samples"
          ref="chatSamplesRef"
          class="xiaoxi-chat-samples"
          aria-label="示例问题"
        >
          <div class="xiaoxi-chat-samples__head">
            <span class="xiaoxi-chat-samples__label">示例问题</span>
            <button
              type="button"
              class="xiaoxi-chat__samples-toggle xiaoxi-chat-samples__collapse is-open"
              data-testid="xiaoxi-chat-samples-collapse"
              aria-expanded="true"
              aria-controls="xiaoxi-chat-samples"
              aria-label="收起示例问题"
              title="收起示例问题"
              @click="toggleChatSamples"
            >
              <el-icon aria-hidden="true"><ArrowDown /></el-icon>
            </button>
          </div>
          <div class="xiaoxi-chat-samples__list">
            <button
              v-for="question in chatQuickQuestions"
              :key="question"
              type="button"
              class="xiaoxi-chat__quick-item"
              :title="question"
              :disabled="chatLoading"
              @click="askChatQuestion(question)"
            >
              {{ question }}
            </button>
          </div>
        </section>

        <section
          ref="chatDockRef"
          class="xiaoxi-chat xiaoxi-chat--docked"
          :class="{
            'xiaoxi-chat--compact': chatDockCompact,
            'xiaoxi-chat--active': chatDockActive,
            'xiaoxi-chat--composing': chatDockComposing,
            'xiaoxi-chat--samples-hidden': !showChatSamples,
          }"
          :style="{ height: `${chatDockDisplayHeight}px`, maxHeight: `${chatDockMaxHeight}px` }"
          aria-label="历史对话"
          @transitionend="onChatDockTransitionEnd"
        >
          <div
            class="xiaoxi-chat__resize"
            :class="{ 'xiaoxi-chat__resize--active': chatDockResizing }"
            role="separator"
            aria-orientation="horizontal"
            aria-label="拖动调整历史对话区高度"
            :aria-valuemin="CHAT_DOCK_MIN_HEIGHT"
            :aria-valuemax="chatDockMaxHeight"
            :aria-valuenow="chatDockDisplayHeight"
            tabindex="0"
            title="上下拖动调整历史对话区高度，双击恢复默认"
            @pointerdown="onChatDockResizeStart"
            @dblclick="onChatDockResizeDoubleClick"
            @keydown="onChatDockResizeKeydown"
          >
            <span class="xiaoxi-chat__resize-grip" aria-hidden="true"></span>
          </div>
          <div class="xiaoxi-chat__history">
          <div class="xiaoxi-chat__head">
            <div class="xiaoxi-chat__heading">
              <h3>历史对话</h3>
              <button
                type="button"
                class="xiaoxi-chat__samples-toggle"
                :class="{ 'is-open': showChatSamples }"
                data-testid="xiaoxi-chat-samples-toggle"
                :aria-expanded="showChatSamples"
                aria-controls="xiaoxi-chat-samples"
                :aria-label="showChatSamples ? '收起示例问题' : '展开示例问题'"
                :title="showChatSamples ? '收起示例问题' : '展开示例问题'"
                :disabled="chatLoading"
                @click="toggleChatSamples"
              >
                <el-icon aria-hidden="true"><ArrowDown /></el-icon>
              </button>
            </div>
            <div class="xiaoxi-chat__history-bar">
              <label class="xiaoxi-chat__history-search">
                <el-icon aria-hidden="true"><Search /></el-icon>
                <input
                  v-model="chatHistoryQuery"
                  type="search"
                  class="xiaoxi-chat__history-search-input"
                  maxlength="40"
                  placeholder="搜索对话"
                  aria-label="搜索历史对话"
                  autocomplete="off"
                  @keydown.esc="chatHistoryQuery = ''"
                />
                <button
                  v-if="chatHistoryQuery"
                  type="button"
                  class="xiaoxi-chat__history-search-clear"
                  aria-label="清除搜索关键词"
                  @click.prevent="chatHistoryQuery = ''"
                >×</button>
              </label>
              <div
                v-if="filteredChatHistory.length"
                ref="chatHistoryStripRef"
                class="xiaoxi-chat__history-strip"
                :class="{ 'xiaoxi-chat__history-strip--dragging': chatHistoryDragging }"
                role="list"
                aria-label="历史对话记录（可左右拖动查看）"
                @pointerdown="onChatHistoryPointerDown"
                @pointermove="onChatHistoryPointerMove"
                @pointerup="endChatHistoryDrag"
                @pointercancel="endChatHistoryDrag"
                @click.capture="onChatHistoryClickCapture"
                @wheel="onChatHistoryWheel"
              >
                <div
                  v-for="record in filteredChatHistory"
                  :key="record.id"
                  class="xiaoxi-chat__history-item"
                  :class="{ 'is-active': activeHistoryRecordId === record.id }"
                  role="listitem"
                >
                  <button
                    type="button"
                    class="xiaoxi-chat__history-open"
                    :title="`查看对话：${record.question}`"
                    @click="openChatHistoryRecord(record)"
                  >{{ record.question }}</button>
                  <button
                    type="button"
                    class="xiaoxi-chat__history-delete"
                    :aria-label="`删除对话记录：${record.question}`"
                    title="删除这条记录"
                    @click.stop="deleteChatHistoryRecord(record.id)"
                  >×</button>
                </div>
              </div>
              <span v-else class="xiaoxi-chat__history-empty">
                {{ chatHistoryRecords.length ? '无匹配对话' : '暂无对话记录' }}
              </span>
            </div>
            <button
              type="button"
              class="xiaoxi-link-btn"
              :disabled="chatMessages.length === 0 && chatHistoryRecords.length === 0 && !chatLoading && !chatError"
              @click="clearChat"
            >
              清空对话
            </button>
          </div>
          <p v-if="chatDockComposing" class="xiaoxi-chat__composing" role="status">
            <span class="xiaoxi-chat__composing-dot" aria-hidden="true"></span>
            <span>正在输入… 发送后小析会结合你的脱敏摘要回答</span>
          </p>
          <section v-if="chatDockActive" ref="chatStreamRef" class="xiaoxi-chat__stream" aria-label="历史对话记录">
            <div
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
                  <span v-if="message.role === 'assistant'" class="xiaoxi-chat__avatar"
                        :class="{ 'xiaoxi-chat__avatar--flow': message.expression?.intensity === 3 }">
                    <XiaoXiReplyFace v-if="message.expression && (message.expression.emotion !== 'neutral' || message.expression.intensity > 1)"
                      v-bind="message.expression" :outfit="pet.outfit.value" />
                    <XiaoXiMascot v-else :state="message.expression ? 'idle' : displayMascotState"  :skin="assistantSkin" :outfit="pet.outfit.value"
                      :accessories="pet.accessoriesEnabled.value" />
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
                      <span class="xiaoxi-chat__source">
                        {{ assistantSourceLabel(message.source || 'RULE', Boolean(message.aiGenerated)) }}
                      </span>
                      <span v-if="message.source !== 'SAFETY'" class="xiaoxi-chat__meta-actions">
                        <button
                          type="button"
                          class="xiaoxi-chat__msg-action"
                          :aria-label="copiedMessageId === message.id && copyFeedback === 'copied' ? '已复制回复' : '复制回复'"
                          @click="copyChatMessage(message)"
                        >
                          {{ chatCopyLabel(message.id) }}
                        </button>
                        <button
                          v-if="message.id === lastAssistantMessageId && !chatLoading"
                          type="button"
                          class="xiaoxi-chat__msg-action"
                          title="使用同一问题重新生成一次回答"
                          @click="regenerateLastReply"
                        >
                          重新回答
                        </button>
                      </span>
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
                    <XiaoXiMascot
                  :state="displayMascotState"
                  :skin="assistantSkin"
                  :outfit="pet.outfit.value"
                  :accessories="pet.accessoriesEnabled.value"
                />
                  </span>
                  <span>小析正在思考…</span>
                </div>
              </template>
            </div>
          </section>
          <div v-if="chatError" class="xiaoxi-error xiaoxi-chat__error" role="alert">
            <span>{{ chatError }}</span>
            <button type="button" class="xiaoxi-link-btn" :disabled="chatLoading" @click="retryChat">重试</button>
          </div>
          <p class="xiaoxi-chat__hint">回答由 AI 或本地规则模板生成，仅供参考，不构成医疗或心理诊断。Enter 发送，Shift+Enter 换行。</p>
          </div>
          <div class="xiaoxi-chat__divider" aria-hidden="true"></div>
          <form class="xiaoxi-chat__form" @submit.prevent="handleSendChat">
            <div class="xiaoxi-chat__composer">
              <textarea
                ref="chatInputRef"
                v-model="chatDraft"
                class="xiaoxi-chat__input"
                rows="1"
                maxlength="500"
                placeholder="例如：我今天练什么？"
                aria-label="向小析提问"
                enterkeyhint="send"
                :disabled="chatLoading"
                @keydown.enter.exact="onChatInputEnter"
                @focus="onChatInputFocus"
                @blur="onChatInputBlur"
              />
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
          </form>
        </section>

        <footer class="xiaoxi-panel__foot">
          小析提供状态相关性参考，不构成医疗或心理诊断。
        </footer>
      </section>
    </Transition>

    <Transition name="xiaoxi-greeting">
      <aside
        v-if="greetingVisible && !visible"
        ref="greetingRef"
        class="xiaoxi-greeting"
        :class="`xiaoxi-skin--${assistantSkin}`"
        :data-xiaoxi-skin="assistantSkin"
        :style="greetingBubbleStyle"
        aria-label="小析互动与提醒"
        @click="openFromGreeting"
        @mouseenter="onGreetingInteractStart"
        @mouseleave="onGreetingInteractEnd"
        @focusin="onGreetingInteractStart"
        @focusout="onGreetingInteractEnd"
        @pointerdown="scheduleAutoCollapse"
      >
        <div class="xiaoxi-greeting__actions">
          <strong>{{ companionNote?.title ?? '小析' }}</strong>
          <button type="button" class="xiaoxi-greeting__dnd" @click.stop="dismissGreetingToday">
            {{ muted ? '恢复提醒' : '今日免打扰' }}
          </button>
          <button
            type="button" class="xiaoxi-greeting__close" aria-label="关闭问候气泡"
            title="关闭" @click.stop="dismissGreeting"
          >
            <el-icon aria-hidden="true"><Close /></el-icon>
          </button>
        </div>
        <div class="xiaoxi-greeting__body">
          <span class="xiaoxi-greeting__avatar" aria-hidden="true">
            <XiaoXiMascot
              :key="pokeTick"
              :state="displayMascotState"
              :skin="assistantSkin"
              :outfit="pet.outfit.value"
              :accessories="pet.accessoriesEnabled.value"
            />
          </span>
          <button type="button" class="xiaoxi-greeting__text" @click.stop="followCompanionLink">
            <span aria-live="polite">{{ companionNote?.text ?? proactiveGreeting.text }}</span>
            <span v-if="companionNote?.action" class="xiaoxi-companion__link">
              {{ companionNote.action.label }}<el-icon aria-hidden="true"><ArrowRight /></el-icon>
            </span>
          </button>
        </div>
        <button
          type="button"
          class="xiaoxi-greeting__features-toggle"
          data-testid="xiaoxi-greeting-more"
          :aria-expanded="companionExpanded"
          aria-controls="xiaoxi-greeting-features"
          :title="companionExpanded ? '收起互动与换装' : '展开互动与换装'"
          @click.stop="toggleCompanionFeatures"
        >
          <span>{{ companionExpanded ? '收起互动与换装' : '互动与换装' }}</span>
          <el-icon
            class="xiaoxi-greeting__features-chevron"
            :class="{ 'is-open': companionExpanded }"
            aria-hidden="true"
          >
            <ArrowDown />
          </el-icon>
        </button>
        <div
          v-if="companionExpanded"
          id="xiaoxi-greeting-features"
          class="xiaoxi-greeting__features"
          @click.stop
          @pointerdown.stop
        >
          <div class="xiaoxi-companion" role="group" aria-label="和小析互动">
            <button
              v-for="item in companionActions" :key="item.topic" type="button"
              class="xiaoxi-companion__action" :data-topic="item.topic"
              :aria-pressed="companionNote?.topic === item.topic"
              @click="interact(item.topic)"
            >
              <el-icon aria-hidden="true"><component :is="item.icon" /></el-icon>
              {{ item.label }}
            </button>
          </div>
          <div class="xiaoxi-emotion" role="group" aria-label="小析表情互动">
            <span class="xiaoxi-emotion__label">表情</span>
            <button
              v-for="item in emotionActions"
              :key="item.id"
              type="button"
              class="xiaoxi-emotion__action"
              :data-emotion="item.id"
              :data-testid="`xiaoxi-emotion-${item.id}`"
              :disabled="pet.actionState.value !== 'idle'"
              :title="`${item.label} · ${item.hint}`"
              @click="playEmotion(item.id)"
            >
              <span class="xiaoxi-emotion__icon" aria-hidden="true">{{ item.icon }}</span>
              {{ item.label }}
            </button>
          </div>
          <XiaoXiWardrobe
            :outfit="pet.outfit.value"
            :accessories="pet.accessoriesEnabled.value"
            :patrol="pet.patrolMode.value"
            :patrol-preference="pet.patrolPreference.value"
            :reduced-motion="pet.reducedMotion.value"
            :hidden="pet.hidden.value"
            @update:outfit="pet.setOutfit"
            @update:accessories="pet.setAccessoriesEnabled"
            @toggle-patrol="pet.togglePatrolMode"
            @dock="pet.dockToCorner"
            @hide="pet.hidePet"
          />
        </div>
      </aside>
    </Transition>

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

/* 摸摸头气泡：桌宠侧边 → 视口内钳制；不与正文抢位置。 */
.xiaoxi-pet-bubble {
  position: fixed;
  z-index: 38;
  display: flex;
  align-items: flex-start;
  gap: 6px;
  max-width: min(232px, calc(100vw - 24px));
  padding: 8px 11px;
  box-sizing: border-box;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-lg);
  background: var(--color-bg-surface);
  box-shadow: var(--shadow-popover);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: 1.55;
  overflow-wrap: anywhere;
  pointer-events: none;
}

.xiaoxi-pet-bubble__mark {
  flex: none;
  color: var(--color-primary);
  font-size: var(--text-xs);
  line-height: 1.55;
}

.xiaoxi-pet-bubble__text {
  min-width: 0;
}

/* 仅保留透明的拖动热区，角色本身没有球形底板。 */
.xiaoxi-fab {
  position: fixed;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 96px;
  height: 96px;
  padding: 0;
  box-sizing: border-box;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--color-text-primary);
  box-shadow: none;
  cursor: grab;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
  -webkit-tap-highlight-color: transparent;
  font: inherit;
  transition:
    opacity var(--motion-fast),
    background-color var(--motion-fast),
    border-color var(--motion-fast),
    transform var(--motion-fast);
}

.xiaoxi-fab--edge {
  width: 18px;
  height: 56px;
  border: 1px solid var(--color-primary-border);
  border-right: 0;
  border-radius: 9px 0 0 9px;
  background: color-mix(in srgb, var(--color-primary-soft) 72%, transparent);
  color: var(--color-primary);
  opacity: 0.7;
  cursor: ns-resize;
  animation: xiaoxi-edge-tab-in 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

@keyframes xiaoxi-edge-tab-in {
  from {
    opacity: 0;
    transform: translateX(10px);
  }
  to {
    opacity: 0.7;
    transform: translateX(0);
  }
}

.xiaoxi-fab--edge::after {
  display: none;
}

.xiaoxi-fab--dragging,
.xiaoxi-fab--lifted {
  cursor: grabbing;
  transition: none;
}

/* 散步模式：在用户放置的任意高度/位置水平行走，不再置底停靠。 */
.xiaoxi-fab--patrol:not(.xiaoxi-fab--dragging):not(.xiaoxi-fab--edge) {
  transition:
    top 240ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity var(--motion-fast),
    transform var(--motion-fast);
  will-change: left;
}

/* 散步时轻微上下起伏；使用独立 translate 属性，不覆盖卡通立绘既有 transform。全身桌宠由组件内部播放走路帧。 */
.xiaoxi-fab--walking:not(.xiaoxi-fab--edge):not(.xiaoxi-fab--pet) .xiaoxi-fab__mascot {
  /* 两步摆动已由 Q 版桌宠步态/Canvas 相位统一驱动；外层不再叠加 720ms 整身 bob，避免双时钟鬼畜。 */
  animation: none;
}

/* 摸摸头：react/happy 时轻跳一下；默认档 SVG 也有反馈。全身桌宠由组件内部播放摸摸头动作。 */
.xiaoxi-fab--reacting:not(.xiaoxi-fab--edge):not(.xiaoxi-fab--pet) .xiaoxi-fab__mascot {
  animation: xiaoxi-pat-hop 640ms cubic-bezier(0.22, 1, 0.36, 1) 1;
}

.xiaoxi-fab--pet-sleep:not(.xiaoxi-fab--edge) .xiaoxi-fab__mascot {
  opacity: 0.86;
}

@keyframes xiaoxi-walk-bob {
  0%,
  100% {
    translate: 0 0;
  }
  50% {
    translate: 0 -2.5px;
  }
}

@keyframes xiaoxi-pat-hop {
  0% {
    translate: 0 0;
  }
  35% {
    translate: 0 -7px;
  }
  65% {
    translate: 0 1px;
  }
  100% {
    translate: 0 0;
  }
}

.xiaoxi-fab--edge:hover,
.xiaoxi-fab--edge:focus-visible {
  opacity: 1;
  border-color: var(--color-primary);
  background: var(--color-bg-surface);
}

.xiaoxi-fab:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
}

/* 按压反馈只缩放内部精灵，避免覆盖/缩放 FAB 的 translate3d 命中框（散步时点击会脱靶）。 */
.xiaoxi-fab:not(.xiaoxi-fab--edge):active .xiaoxi-fab__mascot {
  scale: 0.96;
}

/* 普通桌宠悬停/聚焦不显示名字+套装气泡；仅收起后的侧边箭头保留“展开AI助手”提示。 */
.xiaoxi-fab::after {
  content: none;
  position: absolute;
  left: 50%;
  bottom: calc(100% + 8px);
  transform: translate(-50%, 4px);
  padding: 3px 9px;
  border-radius: var(--radius-pill);
  background: var(--color-text-primary);
  color: var(--color-bg-surface);
  font-size: var(--text-2xs);
  font-weight: 500;
  line-height: 1.5;
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  transition:
    opacity var(--motion-fast),
    transform var(--motion-fast);
}

.xiaoxi-fab:not(.xiaoxi-fab--dragging):hover::after,
.xiaoxi-fab:focus-visible::after {
  opacity: 1;
  transform: translate(-50%, 0);
}

.xiaoxi-greeting ~ .xiaoxi-fab::after {
  display: none;
}

.xiaoxi-fab.xiaoxi-skin--cartoon .xiaoxi-fab__mascot {
  width: 100%;
  height: 100%;
  transform: translateY(-4%) scale(1.08);
  transition: transform 180ms ease-out;
}

.xiaoxi-fab.xiaoxi-skin--cartoon:hover .xiaoxi-fab__mascot {
  transform: translateY(-6%) rotate(-5deg) scale(1.13);
}

.xiaoxi-fab.xiaoxi-skin--cartoon.xiaoxi-fab--dragging .xiaoxi-fab__mascot {
  transform: translateY(-6%) rotate(7deg) scale(1.08);
}

/* 全身桌宠拖动时由角色内部做被拎起的摇摆，外层保持正向，避免叠加双倍旋转。 */
.xiaoxi-fab.xiaoxi-skin--cartoon.xiaoxi-fab--pet.xiaoxi-fab--dragging .xiaoxi-fab__mascot {
  transform: translateY(-4%) scale(1.1);
}

.xiaoxi-fab__mascot {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 84px;
  height: 84px;
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
}

/* 折叠态不显示文字，仅保留给读屏与测试的文本 */
.xiaoxi-fab__label {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

/*
 * 展开态：右侧浮层抽屉（overlay）。固定定位、脱离主内容文档流，打开/关闭不改变主内容宽度；
 * 高度锁定为视口剩余高度（顶栏以下），内部采用“header + 单滚动区 + 固定输入区 + footer”的纵向 flex 结构。
 */
.xiaoxi-panel {
  --drawer-top: calc(var(--topbar-h, 0px) + 12px);
  --drawer-bottom: 12px;
  position: fixed;
  top: var(--drawer-top);
  right: 12px;
  bottom: var(--drawer-bottom);
  display: flex;
  flex-direction: column;
  /* 宽度按视口比例自适应（约 28%，下限 360px / 上限 440px）：1280 约 360px、1440 约 403px、1920 封顶 440px，避免大屏窄条、小屏过宽；移动端由下方媒体查询改为左右 8px 铺满。 */
  width: clamp(360px, 28vw, 440px);
  height: calc(100vh - var(--drawer-top) - var(--drawer-bottom));
  height: calc(100dvh - var(--drawer-top) - var(--drawer-bottom));
  max-width: calc(100vw - 24px);
  max-height: calc(100vh - var(--drawer-top) - var(--drawer-bottom));
  max-height: calc(100dvh - var(--drawer-top) - var(--drawer-bottom));
  border: 1px solid var(--color-hairline);
  border-radius: var(--radius-xl);
  background: var(--color-bg-surface);
  background: var(--color-bg-glass-strong);
  box-shadow: var(--shadow-popover);
  backdrop-filter: blur(22px) saturate(1.16);
  -webkit-backdrop-filter: blur(22px) saturate(1.16);
  overflow: hidden;
}

/* 宽屏统一与顶栏下沿对齐（顶部仅留 12px 安全间距），不再额外下移 96px 压缩抽屉高度。 */

.xiaoxi-greeting {
  position: fixed;
  z-index: 37;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: min(292px, calc(100vw - 24px));
  padding: 10px 12px 8px;
  box-sizing: border-box;
  overflow-y: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-lg);
  background: var(--color-bg-surface);
  box-shadow: var(--shadow-popover);
  cursor: pointer;
}

.xiaoxi-greeting__avatar {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  box-sizing: border-box;
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
}

.xiaoxi-greeting__body {
  flex: none;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
}

.xiaoxi-greeting__text {
  flex: 1;
  min-width: 0;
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

.xiaoxi-greeting__actions strong {
  margin-right: auto;
  font-size: var(--text-sm);
  color: var(--color-text-primary);
}

.xiaoxi-companion__link {
  display: flex;
  align-items: center;
  gap: 3px;
  margin-top: 3px;
  color: var(--color-primary);
  font-weight: 500;
}

.xiaoxi-greeting__features-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  box-sizing: border-box;
  margin: 0;
  padding: 6px 2px 0;
  border: 0;
  border-top: 1px solid var(--color-border-light);
  border-radius: 0;
  background: transparent;
  color: var(--color-text-tertiary);
  font: inherit;
  font-size: var(--text-2xs);
  font-weight: 500;
  line-height: 1.4;
  cursor: pointer;
  transition: color var(--motion-fast);
}

.xiaoxi-greeting__features-toggle:hover {
  color: var(--color-primary);
}

.xiaoxi-greeting__features-toggle:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
}

.xiaoxi-greeting__features-chevron {
  flex: none;
  font-size: 11px;
  transition: transform var(--motion-fast);
}

.xiaoxi-greeting__features-chevron.is-open {
  transform: rotate(180deg);
}

.xiaoxi-greeting__features {
  display: flex;
  flex-direction: column;
  gap: 7px;
  cursor: default;
}

.xiaoxi-greeting__features .xiaoxi-companion {
  padding-top: 0;
  border-top: 0;
}

.xiaoxi-companion {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
  padding-top: 7px;
  border-top: 1px solid var(--color-border-light);
  cursor: default;
}

.xiaoxi-companion__action,
.xiaoxi-emotion__action {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 48px;
  gap: 4px;
  padding: 4px;
  border: none;
  border-radius: var(--radius-md);
  color: var(--color-text-secondary);
  background: transparent;
  font: inherit;
  font-size: var(--text-xs);
  cursor: pointer;
}

.xiaoxi-companion__action .el-icon {
  color: var(--color-primary);
  font-size: 17px;
}

.xiaoxi-emotion__icon {
  font-size: 17px;
  line-height: 1;
}

.xiaoxi-companion__action:hover,
.xiaoxi-companion__action[aria-pressed="true"],
.xiaoxi-emotion__action:hover:not(:disabled) {
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.xiaoxi-companion__action:focus-visible,
.xiaoxi-emotion__action:focus-visible {
  outline: 2px solid var(--color-focus-ring);
}

.xiaoxi-emotion__action:disabled {
  opacity: 0.5;
  cursor: default;
}

.xiaoxi-emotion {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
  padding-top: 7px;
  border-top: 1px solid var(--color-border-light);
  cursor: default;
}

.xiaoxi-emotion__label {
  grid-column: 1 / -1;
  padding: 0 4px;
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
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
  z-index: 6;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: 14px 16px;
  border-bottom: 1px solid var(--color-hairline-soft);
  background: var(--color-bg-glass);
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
  width: 64px;
  height: 64px;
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
  top: 78px;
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
  width: 38px;
  height: 38px;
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

.xiaoxi-collapse-control {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.xiaoxi-collapse-toggle.is-open,
.xiaoxi-collapse-toggle.is-pinned {
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.xiaoxi-collapse-menu {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 176px;
  padding: 8px;
  box-sizing: border-box;
  border: 1px solid var(--color-hairline);
  border-radius: var(--radius-lg);
  background: var(--color-bg-surface);
  box-shadow: var(--shadow-popover);
}

.xiaoxi-collapse-menu__title {
  margin: 0;
  padding: 2px 8px 6px;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1.4;
}

.xiaoxi-collapse-menu__option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 7px 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-xs);
  line-height: 1.4;
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--motion-fast),
    color var(--motion-fast);
}

.xiaoxi-collapse-menu__option:hover {
  background: var(--color-bg-hover);
  color: var(--color-text-primary);
}

.xiaoxi-collapse-menu__option:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: -1px;
}

.xiaoxi-collapse-menu__option.is-active {
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-weight: 600;
}

.xiaoxi-collapse-menu__check {
  flex: none;
  font-size: 13px;
}

.xiaoxi-collapse-menu__hint {
  margin: 4px 4px 2px;
  padding-top: 6px;
  border-top: 1px solid var(--color-hairline-soft);
  color: var(--color-text-tertiary);
  font-size: 11px;
  line-height: 1.45;
}

.xiaoxi-collapse-menu-enter-active,
.xiaoxi-collapse-menu-leave-active {
  transition:
    opacity var(--motion-fast),
    transform var(--motion-fast);
}

.xiaoxi-collapse-menu-enter-from,
.xiaoxi-collapse-menu-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.98);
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

/* 风格切换按钮：卡通档高亮显示当前已启用，默认档保持中性线性图标。 */
.xiaoxi-skin-toggle.is-cartoon {
  border-color: var(--color-primary-border);
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

/* 1280 窄桌面抽屉（宽 360px）新增收起时间按钮后略收紧头部间距，保证品牌副标题完整显示。 */
@media (max-width: 1360px) {
  .xiaoxi-panel__head {
    gap: 6px;
    padding: 14px 12px;
  }

  .xiaoxi-brand {
    gap: 8px;
  }

  .xiaoxi-brand__mascot {
    width: 60px;
    height: 60px;
  }

  .xiaoxi-panel__actions {
    gap: 2px;
  }

  .xiaoxi-icon-btn {
    width: 28px;
    height: 30px;
  }
}

.xiaoxi-spin {
  animation: xiaoxi-spin 1s linear infinite;
}

/* 上方信息区滚动容器：问候/天气/概览/状态/快捷入口；对话消息在底部「对话问答」容器内独立滚动。 */
.xiaoxi-panel__body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  background: color-mix(in srgb, var(--color-bg-page) 82%, var(--color-bg-surface));
}

.xiaoxi-panel__body > * {
  flex: none;
  min-width: 0;
}

/* 对话消息流：位于底部对话问答容器内，独立滚动；容器高度可拖动调整。
 * 采用主流聊天界面的“消息贴近输入区”布局：
 * - 有消息时消息组贴近底部快捷问题/输入区（margin-top:auto），避免消息较少、容器拉高时
 *   在最后一条消息和输入区之间夹出一大段空白；消息变多超出后自动回到顶部正常滚动；
 * - 用 auto 外边距而非 justify-content:flex-end，内容溢出时不会被裁切。 */
.xiaoxi-chat__stream {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  scroll-behavior: smooth;
  margin: 0 0 8px;
  padding: 8px 2px 2px 0;
  border-top: 1px dashed var(--color-border-light);
}

.xiaoxi-welcome {
  /* 整合后不再套一层快捷提问卡片，只保留一条紧凑问候，减少与下方概览/示例问题的占位重复。 */
  min-width: 0;
}

.xiaoxi-welcome__greeting {
  margin: 0;
  padding: 8px 10px;
  border: 0;
  border-left: 2px solid var(--color-primary);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  background: var(--color-primary-soft);
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  line-height: 1.65;
  overflow-wrap: anywhere;
}

.xiaoxi-quick {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 8px;
}

.xiaoxi-quick__item {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-width: 0;
  min-height: 30px;
  padding: 5px 8px;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-pill);
  background: var(--color-bg-surface);
  color: var(--color-primary);
  font: inherit;
  font-size: var(--text-xs);
  line-height: 1.4;
  text-align: center;
  white-space: normal;
  overflow-wrap: anywhere;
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

.xiaoxi-reply__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
}

.xiaoxi-reply__ai-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  min-height: 24px;
  padding: 2px 9px;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-pill);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font: inherit;
  font-size: var(--text-xs);
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color var(--motion-fast),
    border-color var(--motion-fast);
}

.xiaoxi-reply__ai-btn:hover:not(:disabled) {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
}

.xiaoxi-reply__ai-btn:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
}

.xiaoxi-reply__ai-btn:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.xiaoxi-reply__ai-btn .el-icon {
  font-size: var(--text-2xs);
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
  padding: 14px;
  border: 1px solid var(--color-hairline);
  border-radius: var(--radius-xl);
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
  margin-bottom: 12px;
}

.xiaoxi-section__tools {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 2px 10px;
  min-width: 0;
}

.xiaoxi-section__tools .xiaoxi-muted {
  white-space: normal;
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

.xiaoxi-chip--action {
  font: inherit;
  font-size: var(--text-2xs);
  cursor: pointer;
  transition:
    border-color var(--motion-fast),
    color var(--motion-fast),
    background-color var(--motion-fast);
}

.xiaoxi-chip--action:hover {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.xiaoxi-chip--action:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 1px;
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
  padding-top: 12px;
  margin-top: 12px;
  border-top: 1px solid var(--color-border-light);
}

.xiaoxi-block:first-child {
  padding-top: 0;
  margin-top: 0;
  border-top: 0;
}

.xiaoxi-block__head {
  margin-bottom: 8px;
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

.xiaoxi-metric--action {
  appearance: none;
  text-align: left;
  font: inherit;
  color: inherit;
  cursor: pointer;
  transition:
    border-color var(--motion-fast),
    background-color var(--motion-fast);
}

.xiaoxi-metric--action:hover {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
}

.xiaoxi-metric--action:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 1px;
}

.xiaoxi-metric__link {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-top: 2px;
  color: var(--color-primary);
  font-size: var(--text-2xs);
  font-weight: 500;
}

.xiaoxi-metric__link .el-icon {
  font-size: 11px;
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

.xiaoxi-mood__summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  list-style: none;
  cursor: pointer;
  user-select: none;
}

.xiaoxi-mood__summary::-webkit-details-marker {
  display: none;
}

.xiaoxi-mood__summary:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 3px;
  border-radius: var(--radius-sm);
}

.xiaoxi-mood__title {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.xiaoxi-mood__title h3 {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-base);
  font-weight: 600;
}

.xiaoxi-mood__toggle {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex: none;
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
}

.xiaoxi-mood__toggle-close {
  display: none;
}

.xiaoxi-mood__details[open] .xiaoxi-mood__toggle-open {
  display: none;
}

.xiaoxi-mood__details[open] .xiaoxi-mood__toggle-close {
  display: inline;
}

.xiaoxi-mood__chevron {
  font-size: 12px;
  transition: transform 180ms ease;
}

.xiaoxi-mood__details[open] .xiaoxi-mood__chevron {
  transform: rotate(180deg);
}

.xiaoxi-mood__body {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--color-border-light);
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

/*
 * 底部「历史对话」容器：整块停靠在抽屉底部（位于上方信息滚动区之外、页脚之上）。
 * 外层高度只负责“会话区域”收纳：内部 .xiaoxi-chat__history（标题 + 消息/错误）为唯一可伸缩区域，
 * 输入框所在的 .xiaoxi-chat__form 始终固定在底部、不随收纳/拖拽被压缩或滚出视口。
 */
.xiaoxi-chat--docked {
  position: relative;
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  min-height: 0;
  box-sizing: border-box;
  padding: 18px 12px 2px;
  border-top: 1px solid var(--color-border);
  background: var(--color-bg-surface);
  box-shadow: 0 -6px 16px -12px rgba(0, 0, 0, 0.18);
  overflow: hidden;
  overscroll-behavior: contain;
  /* 收起更快（200ms 加速离场）；展开态由 .xiaoxi-chat--active 覆盖为 280ms 减速入场。 */
  transition:
    height 200ms cubic-bezier(0.4, 0, 0.2, 1),
    box-shadow 240ms ease;
  will-change: height;
}

/* 会话区域（历史标题 + 消息/错误）：随容器高度收缩/展开并独立滚动，输入区不在其中。 */
.xiaoxi-chat__history {
  flex: 1 1 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}

/* 收纳抽屉（历史会话）与固定输入区之间的边界线。 */
.xiaoxi-chat__divider {
  flex: none;
  height: 1px;
  margin: 0 0 6px;
  background: var(--color-border);
}

/* 输入文字小幅抬升、发送消息展开：参考底部弹层节拍，快起慢停、无回弹。 */
.xiaoxi-chat--docked.xiaoxi-chat--active,
.xiaoxi-chat--docked.xiaoxi-chat--composing {
  transition:
    height 280ms cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 240ms ease;
}

:global(body.xiaoxi-chat-resizing) {
  cursor: row-resize !important;
  user-select: none;
}

/* 手动拖拽期间禁用高度过渡，保证跟手。 */
:global(body.xiaoxi-chat-resizing) .xiaoxi-chat--docked {
  transition: none;
}

@media (prefers-reduced-motion: reduce) {
  .xiaoxi-chat--docked,
  .xiaoxi-chat--docked.xiaoxi-chat--active,
  .xiaoxi-chat--docked.xiaoxi-chat--composing {
    transition: none;
  }
}

/* 对话框上级的示例问题条：单行小胶囊，横向可滑动，尽量少占高度。 */
.xiaoxi-chat-samples {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  padding: 6px 12px 7px;
  border-top: 1px solid var(--color-hairline-soft);
  background: var(--color-bg-surface);
}

.xiaoxi-chat-samples__head {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  min-height: 18px;
}

.xiaoxi-chat-samples__label {
  margin: 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  line-height: 1.4;
  white-space: nowrap;
}

.xiaoxi-chat-samples__list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px 6px;
  width: 100%;
  min-width: 0;
}

.xiaoxi-chat-samples .xiaoxi-chat__quick-item {
  width: 100%;
  min-width: 0;
  min-height: 25px;
  padding: 2px 5px;
  font-size: var(--text-2xs);
  line-height: 1.45;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

@media (max-width: 420px) {
  .xiaoxi-chat-samples__list {
    display: flex;
    flex-wrap: nowrap;
    gap: 6px;
    overflow-x: auto;
    padding-bottom: 1px;
    scrollbar-width: none;
  }

  .xiaoxi-chat-samples__list::-webkit-scrollbar {
    display: none;
  }

  .xiaoxi-chat-samples .xiaoxi-chat__quick-item {
    flex: 0 0 auto;
    width: auto;
  }
}

/* 消息流首次出现：淡入 + 轻微上移，与高度过渡保持同一节奏；移除时立即卸载不拖延状态清理。 */
@keyframes xiaoxi-stream-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.xiaoxi-chat__stream {
  animation: xiaoxi-stream-in 180ms cubic-bezier(0.22, 1, 0.36, 1) 40ms both;
}

/* 紧凑态（用户把对话容器缩到阈值以下）：隐藏快捷推荐问题与提示语，只保留标题/记录条 + 输入框。 */
.xiaoxi-chat--compact {
  padding-top: 18px;
}

.xiaoxi-chat--compact .xiaoxi-chat__head {
  margin-bottom: 6px;
}

/* 空闲紧凑态只有“历史对话”标题行：在拖拽条与输入区分隔线之间垂直居中，避免标题贴顶、下方留出空段。 */
.xiaoxi-chat--compact:not(.xiaoxi-chat--active):not(.xiaoxi-chat--composing) .xiaoxi-chat__history {
  justify-content: center;
}

.xiaoxi-chat--compact:not(.xiaoxi-chat--active):not(.xiaoxi-chat--composing) .xiaoxi-chat__head {
  margin-bottom: 0;
}

/* 示例问题隐藏后的紧凑态：容器已向上接管原示例条高度，标题回到容器顶部，把留白留给会话区而不是悬在中间。 */
.xiaoxi-chat--compact.xiaoxi-chat--samples-hidden:not(.xiaoxi-chat--active):not(.xiaoxi-chat--composing) .xiaoxi-chat__history {
  justify-content: flex-start;
}

.xiaoxi-chat--compact.xiaoxi-chat--samples-hidden:not(.xiaoxi-chat--active):not(.xiaoxi-chat--composing) .xiaoxi-chat__head {
  margin-bottom: 8px;
}

.xiaoxi-chat--compact .xiaoxi-chat__hint {
  display: none;
}

.xiaoxi-chat__head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 8px;
}

.xiaoxi-chat__heading {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: none;
}

.xiaoxi-chat__heading h3 {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-base);
  font-weight: 600;
  white-space: nowrap;
}

/* 「历史对话」标题旁的折叠箭头：展开/收起示例问题，替代展开态里常驻的大块示例条。 */
.xiaoxi-chat__samples-toggle {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 1px solid var(--color-border-light);
  border-radius: 50%;
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  transition:
    color var(--motion-fast),
    border-color var(--motion-fast),
    background-color var(--motion-fast);
}

.xiaoxi-chat__samples-toggle:hover:not(:disabled) {
  border-color: var(--color-primary-border);
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.xiaoxi-chat__samples-toggle:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 1px;
}

.xiaoxi-chat__samples-toggle:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.xiaoxi-chat__samples-toggle .el-icon {
  font-size: 12px;
  transition: transform var(--motion-fast);
}

.xiaoxi-chat__samples-toggle.is-open .el-icon {
  transform: rotate(180deg);
}

/* 示例问题标题行内的收纳箭头：与标题文字同高的小圆钮，点击后收起整块示例问题。 */
.xiaoxi-chat__samples-toggle.xiaoxi-chat-samples__collapse {
  width: 18px;
  height: 18px;
  border-color: var(--color-border-light);
}

.xiaoxi-chat__samples-toggle.xiaoxi-chat-samples__collapse .el-icon {
  font-size: 11px;
}

/* 标题与“清空对话”之间的蓝框区域：搜索 + 可左右拖动查看的历史对话记录条。 */
.xiaoxi-chat__history-bar {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 4px;
}

.xiaoxi-chat__history-search {
  flex: none;
  display: flex;
  align-items: center;
  gap: 3px;
  box-sizing: border-box;
  width: 82px;
  height: 26px;
  padding: 0 4px 0 6px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-pill);
  background: var(--color-bg-muted);
  color: var(--color-text-tertiary);
  transition:
    border-color var(--motion-fast),
    background-color var(--motion-fast);
}

.xiaoxi-chat__history-search:focus-within {
  border-color: var(--color-primary);
  background: var(--color-bg-surface);
}

.xiaoxi-chat__history-search .el-icon {
  flex: none;
  font-size: 12px;
}

.xiaoxi-chat__history-search-input {
  flex: 1 1 0;
  width: 100%;
  min-width: 0;
  padding: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--color-text-primary);
  font: inherit;
  font-size: var(--text-2xs);
  line-height: 1.4;
}

.xiaoxi-chat__history-search-input::placeholder {
  color: var(--color-text-tertiary);
}

.xiaoxi-chat__history-search-input::-webkit-search-cancel-button {
  display: none;
}

.xiaoxi-chat__history-search-clear {
  flex: none;
  width: 16px;
  height: 16px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--color-border-light);
  color: var(--color-text-secondary);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
}

.xiaoxi-chat__history-strip {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 4px;
  overflow-x: auto;
  overflow-y: hidden;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
  -ms-overflow-style: none;
  touch-action: pan-x;
  cursor: grab;
  user-select: none;
}

.xiaoxi-chat__history-strip::-webkit-scrollbar {
  display: none;
}

.xiaoxi-chat__history-strip--dragging {
  cursor: grabbing;
}

.xiaoxi-chat__history-item {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  max-width: 148px;
  height: 26px;
  box-sizing: border-box;
  padding: 0 2px 0 8px;
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-pill);
  background: var(--color-bg-surface);
  color: var(--color-text-secondary);
  font-size: var(--text-2xs);
  line-height: 1.3;
}

.xiaoxi-chat__history-item.is-active {
  border-color: var(--color-primary-border);
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.xiaoxi-chat__history-open {
  min-width: 0;
  max-width: 116px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
}

.xiaoxi-chat__history-open:hover {
  color: var(--color-primary);
}

.xiaoxi-chat__history-delete {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  margin-left: 2px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--color-text-tertiary);
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}

.xiaoxi-chat__history-delete:hover {
  background: var(--color-danger-soft);
  color: var(--color-danger);
}

.xiaoxi-chat__history-empty {
  flex: 1 1 0;
  min-width: 0;
  overflow: hidden;
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.xiaoxi-chat__empty {
  flex: none;
  display: flex;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
  margin: auto 0;
}

.xiaoxi-chat__empty p {
  margin: 0;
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

/*
 * 快捷推荐问题：固定 2×2 等宽网格（与上方快捷提问对齐），
 * 4 个示例问题稳定两行、无孤立项、无横向滚动条；极窄宽度才省略并保留 title 提示。
 */
.xiaoxi-chat__quick {
  flex: none;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 8px;
  margin: 0 0 8px;
  padding: 0;
  overflow: visible;
}

.xiaoxi-chat__quick-item {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-width: 0;
  min-height: 30px;
  padding: 4px 8px;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-pill);
  background: var(--color-bg-surface);
  color: var(--color-primary);
  font: inherit;
  font-size: var(--text-2xs);
  line-height: 1.5;
  text-align: center;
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

/* 消息列表不再自行滚动：由外层 .xiaoxi-panel__body 统一滚动，避免嵌套滚动条与内容被裁切。 */
.xiaoxi-chat__messages {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  /* 少量消息时贴近底部快捷问题与输入区，多轮超出后再从顶部正常滚动 */
  margin: auto 0 0;
  padding: 0;
  overflow: visible;
}

.xiaoxi-chat__error {
  flex: none;
  margin: 0 0 8px;
  overflow-wrap: anywhere;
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
  width: 34px;
  height: 34px;
  box-sizing: border-box;
  padding: 1px;
  border-radius: 50%;
  border: 1px solid var(--color-primary-border);
  background: var(--color-primary-soft);
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
}

.xiaoxi-chat__avatar--flow {
  width: 48px;
  height: 106px;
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
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin-top: 6px;
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  line-height: 1.5;
}

.xiaoxi-chat__source {
  min-width: 0;
  overflow-wrap: anywhere;
}

.xiaoxi-chat__meta-actions {
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: 8px;
}

.xiaoxi-chat__msg-action {
  display: inline-flex;
  align-items: center;
  min-height: 20px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-primary);
  font: inherit;
  font-size: var(--text-2xs);
  font-weight: 500;
  cursor: pointer;
}

.xiaoxi-chat__msg-action:hover {
  color: var(--color-primary-hover);
  text-decoration: underline;
}

.xiaoxi-chat__msg-action:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
  border-radius: 2px;
}

/* 输入中占位：只渲染头像气泡，不占用消息条数（不计入对话记录）。 */
/* 输入中占位：只占一行小字，不渲染气泡/免责声明条，避免撑开排版。 */
.xiaoxi-chat__composing {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 6px;
  padding: 0 2px;
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  line-height: 1.5;
}

.xiaoxi-chat__composing-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-primary);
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
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 0;
  /* 输入区始终吸附在对话容器底部：展开/抬升/收起时输入框与发送按钮位置保持稳定。 */
  margin-top: auto;
}

/* 发送按钮内嵌在输入框右侧（红框位置）：输入区保持单行紧凑，多行时按钮贴右下角。 */
.xiaoxi-chat__composer {
  position: relative;
  display: block;
  width: 100%;
  min-width: 0;
}

/* 对话问答容器顶部拖拽条：收窄高度并贴近上边框，减少顶部留白，同时保留 16px 拖拽热区，不占用内部流式高度。 */
.xiaoxi-chat__resize {
  position: absolute;
  top: 2px;
  left: 0;
  right: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 16px;
  cursor: row-resize;
  touch-action: none;
}

/* 拖拽条与下方“历史对话/记录”之间增加一条浅色分层线，明确顶部抽屉按钮与内容区的层级。 */
.xiaoxi-chat__resize::after {
  content: '';
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 0;
  height: 1px;
  background: var(--color-border-light);
  pointer-events: none;
}

.xiaoxi-chat__resize-grip {
  width: 36px;
  height: 4px;
  border-radius: var(--radius-pill);
  background: var(--color-border);
  transition:
    width var(--motion-fast),
    background-color var(--motion-fast);
}

.xiaoxi-chat__resize:hover .xiaoxi-chat__resize-grip,
.xiaoxi-chat__resize--active .xiaoxi-chat__resize-grip {
  width: 48px;
  background: var(--color-primary);
}

.xiaoxi-chat__resize:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: -2px;
}

/* 输入框：默认单行，高度由 JS 按内容 scrollHeight 自动增长（34~132px），超过上限后框内滚动。 */
.xiaoxi-chat__input {
  display: block;
  width: 100%;
  height: 34px;
  min-height: 34px;
  max-height: 132px;
  box-sizing: border-box;
  resize: none;
  overflow-y: hidden;
  padding: 6px 100px 6px 10px;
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

.xiaoxi-chat__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-left: auto;
}

.xiaoxi-chat__send {
  position: absolute;
  right: 3px;
  bottom: 3px;
  z-index: 1;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 28px;
  min-height: 28px;
  padding: 0 9px;
  border: 1px solid var(--color-primary);
  border-radius: var(--radius-md);
  background: var(--color-primary);
  color: var(--color-bg-surface);
  font: inherit;
  font-size: var(--text-xs);
  font-weight: 500;
  line-height: 1;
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
  flex: none;
  margin: 0 0 4px;
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  line-height: 1.45;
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
  overflow-wrap: anywhere;
}

.xiaoxi-link__text small {
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  overflow-wrap: anywhere;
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

@media (max-height: 660px), (max-width: 360px) {
  .xiaoxi-panel {
    --drawer-top: calc(var(--topbar-h, 0px) + 8px);
    --drawer-bottom: 8px;
  }

  .xiaoxi-panel__head {
    padding: 7px 10px;
    gap: 6px;
  }

  .xiaoxi-brand__mascot {
    width: 46px;
    height: 46px;
  }

  .xiaoxi-panel__foot {
    padding: 4px 8px;
  }
}

@media (max-width: 767px) {
  .xiaoxi-panel {
    --drawer-top: calc(var(--topbar-h, 0px) + 8px);
    --drawer-bottom: 8px;
    left: 8px;
    right: 8px;
    width: auto;
    max-width: none;
  }
}

@media (max-height: 520px) {
  .xiaoxi-panel {
    overflow-y: auto;
  }

  .xiaoxi-panel__body {
    min-height: 64px;
    padding: 8px 12px;
  }

  .xiaoxi-chat__stream {
    flex: 1 1 0;
    min-height: 0;
  }

  .xiaoxi-chat__form {
    flex-direction: row;
    align-items: center;
    gap: 6px;
  }

  .xiaoxi-chat__composer {
    flex: 1;
    width: auto;
  }

  .xiaoxi-chat__input {
    min-width: 0;
    flex: 1;
  }
}

.xiaoxi-panel-enter-active {
  transition:
    opacity 180ms ease,
    transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
  transform-origin: right center;
}

.xiaoxi-panel-leave-active {
  pointer-events: none;
  transition:
    opacity 180ms ease,
    transform 240ms cubic-bezier(0.4, 0, 0.2, 1);
  transform-origin: right center;
}

.xiaoxi-panel-enter-from {
  opacity: 0;
  transform: translateX(48px);
}

.xiaoxi-panel-leave-to {
  opacity: 0;
  transform: translateX(100%);
}

@keyframes xiaoxi-spin {
  to {
    transform: rotate(360deg);
  }
}

/*
 * 界面风格：默认档（克制利落的专业工具感）与卡通档（柔和圆润的陪伴感）。
 * 两档统一使用 Q 版形象，只调整容器/卡片圆角、表面色与控件形态，不改宽高、padding、gap、字号、布局与停靠/拖拽逻辑。
 */
#xiaoxi-panel.xiaoxi-skin--default {
  border-color: var(--color-border-light);
  border-radius: 12px;
  background: var(--color-bg-surface);
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}

#xiaoxi-panel.xiaoxi-skin--default .xiaoxi-panel__head {
  background: var(--color-bg-surface);
}

#xiaoxi-panel.xiaoxi-skin--default .xiaoxi-section {
  border-radius: 10px;
  box-shadow: none;
}

#xiaoxi-panel.xiaoxi-skin--default .xiaoxi-brand__mascot,
#xiaoxi-panel.xiaoxi-skin--default .xiaoxi-poke-bubble__avatar,
#xiaoxi-panel.xiaoxi-skin--default .xiaoxi-chat__avatar,
.xiaoxi-greeting.xiaoxi-skin--default .xiaoxi-greeting__avatar,
.xiaoxi-fab.xiaoxi-skin--default .xiaoxi-fab__mascot {
  box-sizing: border-box;
  border: 1px solid var(--color-border-light);
  border-radius: 8px;
  background: var(--color-primary-soft);
}

#xiaoxi-panel.xiaoxi-skin--default .xiaoxi-chat__bubble,
#xiaoxi-panel.xiaoxi-skin--default .xiaoxi-chat__message--user .xiaoxi-chat__bubble {
  border-radius: var(--radius-md);
}

/* 欢迎问候与快捷回复气泡同样去掉尾巴小圆角，保持默认档气泡形态统一 */
#xiaoxi-panel.xiaoxi-skin--default .xiaoxi-welcome__greeting,
#xiaoxi-panel.xiaoxi-skin--default .xiaoxi-reply__question,
#xiaoxi-panel.xiaoxi-skin--default .xiaoxi-reply__answer {
  border-radius: var(--radius-md);
}

#xiaoxi-panel.xiaoxi-skin--default .xiaoxi-quick__item,
#xiaoxi-panel.xiaoxi-skin--default .xiaoxi-chat__quick-item,
#xiaoxi-panel.xiaoxi-skin--default .xiaoxi-chat__input,
#xiaoxi-panel.xiaoxi-skin--default .xiaoxi-chat__send,
#xiaoxi-panel.xiaoxi-skin--default .xiaoxi-chat__history-search,
#xiaoxi-panel.xiaoxi-skin--default .xiaoxi-chat__history-item {
  border-radius: 8px;
}

#xiaoxi-panel.xiaoxi-skin--default .xiaoxi-chat__samples-toggle {
  border-radius: 6px;
}

#xiaoxi-panel.xiaoxi-skin--default .xiaoxi-chat__resize-grip {
  border-radius: 2px;
}

#xiaoxi-panel.xiaoxi-skin--default .xiaoxi-chat-samples {
  background: var(--color-bg-surface);
}

.xiaoxi-greeting.xiaoxi-skin--default {
  border-radius: var(--radius-md);
}

/* 卡通档：更圆润的抽屉/卡片、顶部浅松绿晕染与胶囊化输入区，和默认档一眼可分。 */
#xiaoxi-panel.xiaoxi-skin--cartoon {
  border-color: var(--color-primary-border);
  border-radius: 22px;
}

#xiaoxi-panel.xiaoxi-skin--cartoon .xiaoxi-panel__head {
  background: linear-gradient(135deg, var(--color-primary-soft) 0%, transparent 72%);
}

#xiaoxi-panel.xiaoxi-skin--cartoon .xiaoxi-brand__text strong {
  color: var(--color-primary);
}

#xiaoxi-panel.xiaoxi-skin--cartoon .xiaoxi-section {
  border-radius: 16px;
}

#xiaoxi-panel.xiaoxi-skin--cartoon .xiaoxi-chat-samples {
  background: linear-gradient(180deg, var(--color-primary-soft) 0%, var(--color-bg-surface) 78%);
}

#xiaoxi-panel.xiaoxi-skin--cartoon .xiaoxi-chat__input {
  border-radius: 14px;
}

#xiaoxi-panel.xiaoxi-skin--cartoon .xiaoxi-chat__send,
#xiaoxi-panel.xiaoxi-skin--cartoon .xiaoxi-chat__history-search,
#xiaoxi-panel.xiaoxi-skin--cartoon .xiaoxi-chat__history-item {
  border-radius: var(--radius-pill);
}

@media (prefers-reduced-motion: reduce) {
  .xiaoxi-fab.xiaoxi-skin--cartoon .xiaoxi-fab__mascot {
    transition: none;
    transform: none !important;
  }

  .xiaoxi-panel-enter-active,
  .xiaoxi-panel-leave-active,
  .xiaoxi-greeting-enter-active,
  .xiaoxi-greeting-leave-active,
  .xiaoxi-bubble-enter-active,
  .xiaoxi-bubble-leave-active,
  .xiaoxi-collapse-menu-enter-active,
  .xiaoxi-collapse-menu-leave-active,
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

  .xiaoxi-fab--edge {
    animation: none;
  }

  /* 桌宠：系统减少动态效果时不播放走路/摸摸头动画，配合 useMascotPet 停止位移。 */
  .xiaoxi-fab--walking .xiaoxi-fab__mascot,
  .xiaoxi-fab--reacting .xiaoxi-fab__mascot {
    animation: none;
  }

  .xiaoxi-spin {
    animation: none;
  }

  .xiaoxi-chat__stream {
    scroll-behavior: auto;
    animation: none;
  }
}

/* 触屏/窄屏：角色仍保持较大，但适当收敛避免遮挡主内容；侧边标签维持原始 18×56 尺寸。 */
@media (max-width: 480px) {
  .xiaoxi-fab:not(.xiaoxi-fab--edge) {
    width: 84px;
    height: 84px;
  }

  .xiaoxi-chat__history-search {
    width: 66px;
    padding: 0 3px 0 5px;
  }

  .xiaoxi-chat__history-item {
    max-width: 122px;
  }

  .xiaoxi-chat__history-open {
    max-width: 90px;
  }
}

/* 触屏/窄屏：输入框字号保持 16px，避免 iOS Safari 聚焦自动放大导致页面跳抖。 */
@media (max-width: 767px), (pointer: coarse) {
  .xiaoxi-chat__input {
    font-size: 16px;
    line-height: 1.4;
    touch-action: manipulation;
  }

  .xiaoxi-chat__send,
  .xiaoxi-chat__quick-item {
    touch-action: manipulation;
  }
}
</style>

