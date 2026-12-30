/**
 * 提醒队列 / 闹钟（轻量单次提醒 + 系统通知 + 倒计时文本）。
 *
 * 职责边界：
 * - 拥有 alarm / alarmNow / notificationState 状态、1s 倒计时 tick、到点定时器与系统 Notification；
 * - 到点后经由 bubbles.say('alarm', ...) 弹桌宠提醒气泡，派发 `xiaoxi:alarm` 自定义事件并回调 onAlarmFire；
 * - `alarmDialogOpen` 由宿主（useXiaoXiPet）持有（暂停/行为机/placement 也依赖），本模块只读写它；
 * - 不包含行为大脑的 weather/todo 提醒（由 pet/behaviorBridge.ts 的 interruptReminder 负责）。
 */
import { computed, ref, type ComputedRef, type Ref } from 'vue'
import {
  ASSISTANT_ALARM_BUBBLE_MS,
  formatAssistantPetAlarmTime,
  nextAssistantAlarmAt,
  type AssistantPetAlarm,
} from '@/utils/assistantWardrobe'
import {
  loadAssistantPetAlarm,
  saveAssistantPetAlarm,
} from '@/composables/pet/persistence'
import type { PetBubbleKind } from '@/composables/pet/types'

export interface PetRemindersContext {
  now: () => number
  isDisposed: () => boolean
  alarmDialogOpen: Ref<boolean>
  options: {
    onAlarmOpen?: () => void
    onAlarmClose?: () => void
    onAlarmFire?: (alarm: AssistantPetAlarm) => void
    onInteract?: () => void
  }
  say: (kind: PetBubbleKind, text: string, duration: number) => void
  closeMenu: () => void
}

export interface PetRemindersApi {
  alarm: Ref<AssistantPetAlarm | null>
  alarmNow: Ref<number>
  alarmText: ComputedRef<string>
  notificationState: Ref<'unsupported' | NotificationPermission>
  openAlarmDialog: () => Promise<void>
  closeAlarmDialog: () => void
  setAlarmInMinutes: (minutes: number, label?: string) => AssistantPetAlarm | null
  setAlarmAtTime: (hhmm: string, label?: string) => AssistantPetAlarm | null
  clearAlarm: () => void
  requestNotificationPermission: () => Promise<'unsupported' | NotificationPermission>
  /** 初始化：若已持久化未来闹钟则启动定时器。 */
  init: () => void
  dispose: () => void
}

export function createPetReminders(ctx: PetRemindersContext): PetRemindersApi {
  const alarm = ref<AssistantPetAlarm | null>(loadAssistantPetAlarm(ctx.now()))
  const alarmNow = ref(ctx.now())
  const initialNotificationCtor = (globalThis as { Notification?: typeof Notification }).Notification
  const notificationState = ref<'unsupported' | NotificationPermission>(
    typeof initialNotificationCtor === 'function' ? initialNotificationCtor.permission : 'unsupported',
  )
  let alarmTimer: number | undefined
  let alarmTickTimer: number | undefined

  function formatAlarmCountdown(a: AssistantPetAlarm | null, nowMs = alarmNow.value): string {
    if (!a) return ''
    const remain = Math.max(0, a.at - nowMs)
    const minutes = Math.round(remain / 60_000)
    if (remain <= 60_000) return '不到 1 分钟后提醒'
    if (minutes < 60) return `${minutes} 分钟后提醒`
    const h = Math.floor(minutes / 60)
    const m = minutes % 60
    return m ? `${h} 小时 ${m} 分钟后提醒` : `${h} 小时后提醒`
  }
  const alarmText = computed(() => formatAlarmCountdown(alarm.value))
  function clearAlarmTimer(): void {
    if (alarmTimer !== undefined) {
      window.clearTimeout(alarmTimer)
      alarmTimer = undefined
    }
  }
  function clearAlarmTick(): void {
    if (alarmTickTimer !== undefined) {
      window.clearInterval(alarmTickTimer)
      alarmTickTimer = undefined
    }
  }
  function ensureAlarmTick(): void {
    if (alarmTickTimer !== undefined) return
    alarmTickTimer = window.setInterval(() => {
      alarmNow.value = ctx.now()
    }, 1000)
  }
  function pushSystemNotification(a: AssistantPetAlarm): void {
    try {
      const NotificationCtor = (globalThis as { Notification?: typeof Notification }).Notification
      if (typeof NotificationCtor === 'function' && NotificationCtor.permission === 'granted') {
        new NotificationCtor('小析提醒', {
          body: a.label || '到点啦，起来活动一下、喝口水吧～',
          tag: 'xiaoxi-pet-alarm',
        })
      }
    } catch {
      // 浏览器不支持或被拦截时仅使用页内气泡提醒
    }
  }
  function fireAlarm(): void {
    clearAlarmTimer()
    clearAlarmTick()
    const fired = alarm.value
    alarm.value = null
    saveAssistantPetAlarm(null)
    alarmNow.value = ctx.now()
    if (!fired) return
    const text = fired.label ? `⏰ ${fired.label}` : '⏰ 到点啦，起来活动一下、喝口水吧～'
    ctx.say('alarm', text, ASSISTANT_ALARM_BUBBLE_MS)
    pushSystemNotification(fired)
    try {
      window.dispatchEvent(new CustomEvent('xiaoxi:alarm', { detail: fired }))
    } catch {
      // ignore
    }
    ctx.options.onAlarmFire?.(fired)
  }
  function scheduleAlarmTimer(): void {
    clearAlarmTimer()
    if (!alarm.value) return
    const delay = alarm.value.at - ctx.now()
    if (delay <= 0) {
      fireAlarm()
      return
    }
    alarmTimer = window.setTimeout(() => {
      alarmTimer = undefined
      fireAlarm()
    }, delay)
    ensureAlarmTick()
  }
  function normalizeAlarmForNow(a: AssistantPetAlarm | null): AssistantPetAlarm | null {
    return a && a.at > ctx.now() ? a : null
  }
  function setAlarm(next: AssistantPetAlarm | null): AssistantPetAlarm | null {
    const normalized = normalizeAlarmForNow(next)
    alarm.value = normalized
    alarmNow.value = ctx.now()
    saveAssistantPetAlarm(normalized)
    scheduleAlarmTimer()
    if (normalized) ensureAlarmTick()
    else clearAlarmTick()
    return normalized
  }
  function setAlarmInMinutes(minutes: number, label = ''): AssistantPetAlarm | null {
    const mins = Math.max(1, Math.round(minutes))
    const at = ctx.now() + mins * 60_000
    const next: AssistantPetAlarm = {
      at,
      label: label.trim().slice(0, 40),
      time: formatAssistantPetAlarmTime(at),
      minutes: mins,
    }
    return setAlarm(next)
  }
  function setAlarmAtTime(hhmm: string, label = ''): AssistantPetAlarm | null {
    const at = nextAssistantAlarmAt(hhmm, ctx.now())
    if (at === null) return null
    return setAlarm({ at, label: label.trim().slice(0, 40), time: hhmm })
  }
  function clearAlarm(): void {
    setAlarm(null)
    ctx.alarmDialogOpen.value = false
    clearAlarmTick()
  }
  async function requestNotificationPermission(): Promise<'unsupported' | NotificationPermission> {
    try {
      const NotificationCtor = (globalThis as { Notification?: typeof Notification }).Notification
      if (typeof NotificationCtor !== 'function') {
        notificationState.value = 'unsupported'
        return 'unsupported'
      }
      if (NotificationCtor.permission === 'granted' || NotificationCtor.permission === 'denied') {
        notificationState.value = NotificationCtor.permission
        return NotificationCtor.permission
      }
      const result = await NotificationCtor.requestPermission()
      notificationState.value = result
      return result
    } catch {
      notificationState.value = 'unsupported'
      return 'unsupported'
    }
  }
  async function openAlarmDialog(): Promise<void> {
    ctx.closeMenu()
    ctx.alarmDialogOpen.value = true
    alarmNow.value = ctx.now()
    ensureAlarmTick()
    ctx.options.onAlarmOpen?.()
    try {
      const NotificationCtor = (globalThis as { Notification?: typeof Notification }).Notification
      if (typeof NotificationCtor === 'function') notificationState.value = NotificationCtor.permission
      else notificationState.value = 'unsupported'
    } catch {
      notificationState.value = 'unsupported'
    }
  }
  function closeAlarmDialog(): void {
    if (!ctx.alarmDialogOpen.value) return
    ctx.alarmDialogOpen.value = false
    if (alarm.value) scheduleAlarmTimer()
    else {
      clearAlarmTimer()
      clearAlarmTick()
    }
    ctx.options.onAlarmClose?.()
  }

  return {
    alarm,
    alarmNow,
    alarmText,
    notificationState,
    openAlarmDialog,
    closeAlarmDialog,
    setAlarmInMinutes,
    setAlarmAtTime,
    clearAlarm,
    requestNotificationPermission,
    init: () => {
      if (alarm.value) scheduleAlarmTimer()
    },
    dispose: () => {
      clearAlarmTimer()
      clearAlarmTick()
    },
  }
}
