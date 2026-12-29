import { onBeforeUnmount, onMounted, shallowRef } from 'vue'
import type { AssistantDailySummaryView, AssistantWeatherView } from '@/api/assistant'
import { listMyTests } from '@/api/student'
import { isAssistantGreetingMutedToday } from '@/utils/assistant'
import {
  pendingNote, progressNote, scheduleNote, weatherNote,
  type CompanionNote, type CompanionTopic,
} from '@/utils/assistantCompanion'

const MINUTE = 60_000

interface CompanionOptions {
  summary: () => AssistantDailySummaryView | null
  weather: () => AssistantWeatherView | null
  refresh: () => Promise<void>
  lastRefresh: () => number
  busy: () => boolean
  show: () => void
}

export function useAssistantCompanion(options: CompanionOptions) {
  const note = shallowRef<CompanionNote | null>(null)
  const shown = new Set<string>()
  let lastNotice = 0
  let request = 0
  let polling = false
  let stopped = false
  let timer: number | undefined

  function clear() {
    request++
    note.value = null
  }

  function say(message: CompanionNote) {
    clear()
    note.value = message
    options.show()
  }

  async function ask(topic: Exclude<CompanionTopic, 'pet'>) {
    const title = { schedule: '今日日程', weather: '天气提醒', progress: '达标进度' }[topic]
    say({ topic, title, state: 'remind', text: '正在查看…' })
    const seq = request
    // 成绩只在本人主动查看时读取，不进入自动气泡或本地存储。
    const [test] = await Promise.all([
      topic === 'progress' ? listMyTests().then(rows => rows[0] ?? null).catch(() => undefined) : null,
      options.refresh(),
    ])
    if (seq !== request) return
    const now = new Date()
    note.value = topic === 'schedule' ? scheduleNote(options.summary(), now)
      : topic === 'weather' ? weatherNote(options.weather(), now)
        : progressNote(options.summary(), test, now)
  }

  function quiet() {
    return stopped || document.hidden || options.busy() || isAssistantGreetingMutedToday()
      || document.activeElement?.matches('input, textarea, [contenteditable="true"]')
  }

  async function check() {
    if (polling || quiet()) return
    polling = true
    try {
      const age = Date.now() - options.lastRefresh()
      // 本地每分钟检查。仅在长时间未刷新或即将发出提醒时重新确认，防止提醒已经打卡的课次。
      const next = () => pendingNote(options.summary(), options.weather(), new Date(), shown)
      if (age >= 15 * MINUTE || (age >= MINUTE && next())) await options.refresh()
      if (quiet()) return
      const candidate = next()
      if (!candidate || (lastNotice && Date.now() - lastNotice < 5 * MINUTE)) return
      shown.add(candidate.key)
      lastNotice = Date.now()
      say(candidate.note)
    } finally {
      polling = false
    }
  }

  onMounted(() => {
    timer = window.setInterval(check, MINUTE)
    document.addEventListener('visibilitychange', check)
  })
  onBeforeUnmount(() => {
    stopped = true
    clear()
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', check)
  })
  return { note, say, ask, clear }
}
