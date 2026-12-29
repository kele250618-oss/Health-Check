<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import {
  getCurrentPlan,
  getPlanCalendar,
  submitSessionLog,
} from '@/api/growth'
import SafetyNote from '@/components/SafetyNote.vue'
import StatePanel from '@/components/StatePanel.vue'
import { useSessionStore } from '@/stores/session'
import type {
  LogRequest,
  LogResponse,
  OutcomeCode,
  PlanView,
  SessionLogView,
  SessionView,
} from '@/types/api'
import {
  formatDateWithWeekday,
  formatDateTime,
} from '@/utils/format'
import {
  OUTCOME_OPTIONS,
  REASON_OPTIONS,
  outcomeLabel,
  planStatusLabel,
  sessionStatusLabel,
} from '@/utils/labels'
import { ApiError } from '@/utils/request'

const session = useSessionStore()

const sessionId = ref('')
const dateHint = ref('')

const plan = ref<PlanView | null>(null)
const currentSession = ref<SessionView | null>(null)
const foundVia = ref<'plan' | 'calendar' | ''>('')
const existingLog = ref<SessionLogView | null>(null)
const expectedVersion = ref<number | null>(null)

const loading = ref(false)
const loadError = ref('')
const notFound = ref(false)
const consentRequired = ref(false)
const growthDisabled = ref(false)

const submitting = ref(false)
const result = ref<LogResponse | null>(null)
const conflictMessage = ref('')
const formError = ref('')
const needRefresh = ref(false)
const blockedOverride = ref<{ tone: 'warn' | 'danger'; title: string; text: string } | null>(null)

let loadSeq = 0

const form = reactive({
  outcome: '' as OutcomeCode | '',
  actualMinutes: '',
  rpe: '',
  discomfort: false,
  reasonCode: '',
})

const fieldErrors = reactive({
  outcome: '',
  actualMinutes: '',
  rpe: '',
  reasonCode: '',
})

interface SessionLookup {
  plan: PlanView | null
  session: SessionView
  foundVia: 'plan' | 'calendar'
}

function isOutcomeCode(value: string): value is OutcomeCode {
  return value === 'DONE' || value === 'PARTIAL' || value === 'SKIPPED' || value === 'ABORTED'
}

function isRedirectError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false
  return (
    error.status === 401 ||
    error.code === 'SESSION_EXPIRED' ||
    error.code === 'PASSWORD_CHANGE_REQUIRED'
  )
}

function errorText(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError)) return fallback
  if (error.code === 'NETWORK_ERROR') return '网络连接失败，请稍后重试'
  if (error.code === 'GROWTH_DISABLED') return '综合提升平台未启用'
  const fieldMessage = error.fieldErrors[0]?.message || ''
  return error.message || fieldMessage || fallback
}

function guardSession(): boolean {
  if (!session.isAuthenticated) {
    uni.reLaunch({ url: '/pages/login/index' })
    return false
  }
  if (session.mustChangePassword) {
    uni.reLaunch({ url: '/pages/password/index?forced=1' })
    return false
  }
  return true
}

onLoad((options) => {
  const rawId = options?.sessionId
  sessionId.value = rawId === undefined || rawId === null ? '' : String(rawId).trim()
  const rawDate = options?.date
  const dateText = rawDate === undefined || rawDate === null ? '' : String(rawDate).trim()
  dateHint.value = /^\d{4}-\d{2}-\d{2}$/.test(dateText) ? dateText : ''
})

onShow(() => {
  // 首次进入显示加载态；从授权页返回后重新以服务端记录为准
  void loadSession(!currentSession.value)
})

const needsMetrics = computed(() => {
  const outcome = form.outcome
  if (outcome === 'DONE' || outcome === 'PARTIAL') return true
  if (outcome === 'ABORTED') return !form.discomfort
  return false
})

const reasonOptions = computed(() => {
  const list = REASON_OPTIONS.slice()
  for (const raw of [existingLog.value?.reasonCode, form.reasonCode]) {
    if (raw && !list.some((item) => item.value === raw)) {
      list.push({ value: raw, label: '其他原因' })
    }
  }
  return list
})

/** 当前不能提交的原因：课次取消 / 当前计划暂停、冻结或非进行中；409 冲突也会写入 blockedOverride */
const blockedInfo = computed<{ tone: 'warn' | 'danger'; title: string; text: string } | null>(() => {
  if (blockedOverride.value) return blockedOverride.value
  const current = currentSession.value
  if (!current) return null
  if (current.status !== 'SCHEDULED') {
    return {
      tone: 'danger',
      title: '该课次已取消，不能打卡',
      text: '该课次已取消，不能打卡；请返回计划页查看其他训练安排。',
    }
  }
  if (foundVia.value === 'plan' && plan.value && plan.value.status !== 'ACTIVE') {
    if (plan.value.status === 'PAUSED') {
      return {
        tone: 'warn',
        title: '计划已暂停，暂不能打卡',
        text: '计划已暂停，暂不能打卡；如需恢复请按页面提示提交恢复申请。',
      }
    }
    if (plan.value.status === 'FROZEN') {
      return {
        tone: 'danger',
        title: '计划已冻结，暂不能打卡',
        text: plan.value.freezeReasonText || '计划已冻结，旧日志仍可追溯，但不能继续打卡或执行。',
      }
    }
    return {
      tone: 'warn',
      title: `当前计划状态：${planStatusLabel(plan.value.status, plan.value.statusLabel)}`,
      text: plan.value.editableNote || '当前计划不是进行中状态，暂不能打卡。',
    }
  }
  return null
})

const idempotentHint = computed(() => {
  const current = result.value
  if (!current) return false
  return /幂等/.test(`${current.decisionMessage || ''} ${current.message || ''}`)
})

const pausedMessage = computed(() => {
  const current = result.value
  if (!current) return ''
  if (current.pausedNow) {
    return '本次打卡报告身体不适，系统已按既有规则暂停本周计划。请先休息；恢复前需由你提交恢复申请并经教师确认，系统不会自动加量。'
  }
  if (current.planPaused) {
    return '计划当前处于暂停状态，暂不能继续打卡；如需恢复请按页面提示提交恢复申请。'
  }
  return ''
})

const loadUnitsText = computed(() => {
  const current = result.value
  if (!current) return ''
  if (current.loadUnits === null || current.loadUnits === undefined) return '—（未采集时长或主观用力）'
  return `${current.loadUnits}（分钟 × 主观用力）`
})

const planLoadUnitsText = computed(() => {
  const current = result.value
  if (!current) return ''
  if (current.planLoadUnits === null || current.planLoadUnits === undefined) return '—'
  return `${current.planLoadUnits}${current.planLoadComplete ? '' : '（部分课次未填，暂不完整）'}`
})

function clearFieldError(field: 'outcome' | 'actualMinutes' | 'rpe' | 'reasonCode'): void {
  if (fieldErrors[field]) fieldErrors[field] = ''
  if (formError.value) formError.value = ''
  if (needRefresh.value) needRefresh.value = false
}

function clearAllErrors(): void {
  fieldErrors.outcome = ''
  fieldErrors.actualMinutes = ''
  fieldErrors.rpe = ''
  fieldErrors.reasonCode = ''
  formError.value = ''
  needRefresh.value = false
}

function syncFormFromLog(log: SessionLogView | null): void {
  clearAllErrors()
  if (!log) {
    form.outcome = ''
    form.actualMinutes = ''
    form.rpe = ''
    form.discomfort = false
    form.reasonCode = ''
    return
  }
  form.outcome = isOutcomeCode(log.outcome) ? log.outcome : ''
  form.actualMinutes = log.actualMinutes === null || log.actualMinutes === undefined ? '' : String(log.actualMinutes)
  form.rpe = log.rpe === null || log.rpe === undefined ? '' : String(log.rpe)
  form.discomfort = Boolean(log.discomfort)
  form.reasonCode = log.reasonCode || ''
}

function applyLookup(lookup: SessionLookup, syncForm: boolean): void {
  plan.value = lookup.plan
  currentSession.value = lookup.session
  foundVia.value = lookup.foundVia
  existingLog.value = lookup.session.log
  expectedVersion.value = lookup.session.log ? lookup.session.log.version : null
  if (syncForm) syncFormFromLog(lookup.session.log)
}

async function fetchSessionRecord(): Promise<SessionLookup | null> {
  const id = String(sessionId.value)
  if (!id) return null
  // 当前计划：不存在时返回 null；未授权/未启用直接抛出，由调用方处理
  const currentPlan = await getCurrentPlan()
  if (currentPlan) {
    const match = currentPlan.sessions.find((item) => String(item.id) === id)
    if (match) return { plan: currentPlan, session: match, foundVia: 'plan' }
  }
  // 兜底：从训练日历（先按 date 参数精确查询，再按默认范围）查找课次，兼容从日历进入或历史计划课次
  const ranges: Array<{ from?: string; to?: string }> = []
  if (dateHint.value) ranges.push({ from: dateHint.value, to: dateHint.value })
  ranges.push({})
  for (const range of ranges) {
    try {
      const list = await getPlanCalendar(range.from, range.to)
      const match = list.find((item) => String(item.id) === id)
      if (match) return { plan: currentPlan, session: match, foundVia: 'calendar' }
    } catch (error) {
      if (error instanceof ApiError && (error.code === 'CONSENT_REQUIRED' || error.code === 'GROWTH_DISABLED')) {
        throw error
      }
      if (isRedirectError(error)) throw error
      if (error instanceof ApiError && error.code === 'NETWORK_ERROR') throw error
      // 其他日历查询失败：继续尝试下一个范围
    }
  }
  return null
}

function handleLoadError(error: unknown): void {
  if (error instanceof ApiError) {
    if (error.code === 'CONSENT_REQUIRED') {
      consentRequired.value = true
      return
    }
    if (error.code === 'GROWTH_DISABLED') {
      growthDisabled.value = true
      return
    }
    if (error.code === 'SESSION_NOT_FOUND') {
      notFound.value = true
      return
    }
    if (error.code === 'PASSWORD_CHANGE_REQUIRED' || error.status === 401 || error.code === 'SESSION_EXPIRED') {
      return
    }
    if (error.code === 'NETWORK_ERROR') {
      loadError.value = '网络连接失败，请稍后重试'
      return
    }
    loadError.value = error.message || '打卡信息加载失败，请稍后重试'
    return
  }
  loadError.value = '打卡信息加载失败，请稍后重试'
}

async function loadSession(showLoading: boolean): Promise<void> {
  if (!guardSession()) return
  if (loading.value) return
  const seq = ++loadSeq
  const shouldShowLoading = showLoading || !currentSession.value
  if (shouldShowLoading) loading.value = true
  loadError.value = ''
  notFound.value = false
  consentRequired.value = false
  growthDisabled.value = false
  blockedOverride.value = null
  conflictMessage.value = ''
  if (!sessionId.value) {
    loading.value = false
    loadError.value = '缺少课次参数，请从计划或日历进入打卡页。'
    return
  }
  try {
    const lookup = await fetchSessionRecord()
    if (seq !== loadSeq) return
    if (!lookup) {
      currentSession.value = null
      notFound.value = true
      return
    }
    applyLookup(lookup, true)
  } catch (error) {
    if (seq !== loadSeq) return
    handleLoadError(error)
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

function refreshLatest(): void {
  if (loading.value) return
  conflictMessage.value = ''
  formError.value = ''
  needRefresh.value = false
  void loadSession(true)
}

function retryLoad(): void {
  void loadSession(true)
}

function selectOutcome(value: OutcomeCode): void {
  if (submitting.value) return
  form.outcome = value
  fieldErrors.outcome = ''
  fieldErrors.actualMinutes = ''
  fieldErrors.rpe = ''
  if (formError.value) formError.value = ''
  if (needRefresh.value) needRefresh.value = false
}

function onDiscomfortChange(event: unknown): void {
  const detail = (event as { detail?: { value?: boolean } }).detail
  form.discomfort = Boolean(detail?.value)
  fieldErrors.actualMinutes = ''
  fieldErrors.rpe = ''
  if (formError.value) formError.value = ''
}

function selectReason(value: string): void {
  if (submitting.value) return
  form.reasonCode = value
  fieldErrors.reasonCode = ''
  if (formError.value) formError.value = ''
}

function isValidMinutes(raw: string): boolean {
  if (!/^\d+$/.test(raw)) return false
  const value = Number(raw)
  return value >= 1 && value <= 600
}

function isValidRpe(raw: string): boolean {
  if (!/^\d+$/.test(raw)) return false
  const value = Number(raw)
  return value >= 0 && value <= 10
}

function validateForm(): boolean {
  fieldErrors.outcome = ''
  fieldErrors.actualMinutes = ''
  fieldErrors.rpe = ''
  fieldErrors.reasonCode = ''
  formError.value = ''
  let ok = true
  if (!form.outcome) {
    fieldErrors.outcome = '请选择打卡结果'
    ok = false
  }
  if (form.outcome && form.outcome !== 'SKIPPED') {
    const minutesText = String(form.actualMinutes ?? '').trim()
    const rpeText = String(form.rpe ?? '').trim()
    if (needsMetrics.value) {
      if (!minutesText) {
        fieldErrors.actualMinutes = '请填写实际训练时长'
        ok = false
      } else if (!isValidMinutes(minutesText)) {
        fieldErrors.actualMinutes = '实际训练时长需为 1～600 的整数（分钟）'
        ok = false
      }
      if (!rpeText) {
        fieldErrors.rpe = '请填写主观用力程度'
        ok = false
      } else if (!isValidRpe(rpeText)) {
        fieldErrors.rpe = '主观用力程度需为 0～10 的整数'
        ok = false
      }
    } else {
      // 中途停止且报告身体不适时，时长/RPE 可留空；如填写仍需满足范围
      if (minutesText && !isValidMinutes(minutesText)) {
        fieldErrors.actualMinutes = '实际训练时长需为 1～600 的整数（分钟）'
        ok = false
      }
      if (rpeText && !isValidRpe(rpeText)) {
        fieldErrors.rpe = '主观用力程度需为 0～10 的整数'
        ok = false
      }
    }
  }
  if (!ok) formError.value = '请检查标红的填写项后再提交'
  return ok
}

function buildPayload(): LogRequest {
  const outcome = form.outcome as OutcomeCode
  const payload: LogRequest = {
    outcome,
    discomfort: form.discomfort,
  }
  if (outcome !== 'SKIPPED') {
    const minutesText = String(form.actualMinutes ?? '').trim()
    const rpeText = String(form.rpe ?? '').trim()
    if (minutesText !== '') payload.actualMinutes = Number(minutesText)
    if (rpeText !== '') payload.rpe = Number(rpeText)
  }
  if (form.reasonCode) payload.reasonCode = form.reasonCode
  if (expectedVersion.value !== null && expectedVersion.value !== undefined) {
    payload.expectedVersion = expectedVersion.value
  }
  return payload
}

function scrollToTop(): void {
  uni.pageScrollTo({ scrollTop: 0, duration: 250 })
}

function applyResult(response: LogResponse): void {
  result.value = response
  formError.value = ''
  needRefresh.value = false
  conflictMessage.value = ''
  blockedOverride.value = null
  if (response.session) {
    currentSession.value = response.session
  }
  if (response.log) {
    existingLog.value = response.log
    expectedVersion.value = response.log.version
  } else {
    expectedVersion.value = response.sessionVersion
  }
}

async function refreshAfterSubmit(): Promise<void> {
  // 打卡成功后立即刷新计划/课次状态（如身体不适导致计划暂停）；失败不阻塞结果展示
  try {
    const lookup = await fetchSessionRecord()
    if (!lookup) return
    plan.value = lookup.plan
    currentSession.value = lookup.session
    foundVia.value = lookup.foundVia
    existingLog.value = lookup.session.log
    if (lookup.session.log) {
      expectedVersion.value = lookup.session.log.version
    }
  } catch {
    // 结果卡片已基于提交响应展示；用户可返回计划页或刷新获取最新状态
  }
}

function blockBy409(title: string, text: string, tone: 'warn' | 'danger' = 'warn'): void {
  blockedOverride.value = { tone, title, text }
  formError.value = ''
  needRefresh.value = false
  uni.showModal({
    title,
    content: text,
    confirmText: '返回计划页',
    cancelText: '留在此页',
    success: (modalResult) => {
      if (modalResult.confirm) goPlan()
    },
  })
}

async function handleSubmitError(error: unknown): Promise<void> {
  if (!(error instanceof ApiError)) {
    formError.value = '提交打卡失败，请稍后重试'
    return
  }
  if (error.code === 'VERSION_CONFLICT') {
    conflictMessage.value = '打卡记录已被更新，请刷新后重试'
    formError.value = ''
    needRefresh.value = false
    // 提示后立即重新加载最新记录与版本号
    try {
      const lookup = await fetchSessionRecord()
      if (lookup) {
        plan.value = lookup.plan
        currentSession.value = lookup.session
        foundVia.value = lookup.foundVia
        existingLog.value = lookup.session.log
        expectedVersion.value = lookup.session.log ? lookup.session.log.version : null
        syncFormFromLog(lookup.session.log)
        blockedOverride.value = null
      }
    } catch {
      // 保留冲突提示与“刷新最新数据”按钮，由用户手动重试
    }
    return
  }
  if (error.code === 'PLAN_PAUSED') {
    blockBy409('计划已暂停，暂不能打卡', '计划已暂停，暂不能打卡；如需恢复请按页面提示提交恢复申请。')
    return
  }
  if (error.code === 'PLAN_FROZEN') {
    blockBy409('计划已冻结，暂不能打卡', error.message || '计划已冻结，旧日志仍可追溯，但不能继续打卡或执行。', 'danger')
    return
  }
  if (error.code === 'PLAN_NOT_ACTIVE') {
    blockBy409('当前计划不是进行中状态', error.message || '当前计划不是进行中状态，暂不能打卡。')
    return
  }
  if (error.code === 'SESSION_CANCELLED') {
    blockBy409('该课次已取消，不能打卡', error.message || '该课次已取消，不能打卡；请返回计划页查看其他训练安排。', 'danger')
    return
  }
  if (error.code === 'CONSENT_REQUIRED') {
    // request.ts 已跳转训练授权页；返回后 onShow 会重新加载
    consentRequired.value = true
    return
  }
  if (error.code === 'GROWTH_DISABLED') {
    growthDisabled.value = true
    return
  }
  if (error.code === 'SESSION_NOT_FOUND') {
    notFound.value = true
    return
  }
  if (error.code === 'VALIDATION_ERROR') {
    let mapped = false
    for (const item of error.fieldErrors) {
      if (item.field === 'outcome') {
        fieldErrors.outcome = item.message
        mapped = true
      } else if (item.field === 'actualMinutes') {
        fieldErrors.actualMinutes = item.message
        mapped = true
      } else if (item.field === 'rpe') {
        fieldErrors.rpe = item.message
        mapped = true
      } else if (item.field === 'reasonCode') {
        fieldErrors.reasonCode = item.message
        mapped = true
      }
    }
    formError.value = mapped ? '请检查标红的填写项后再提交' : error.message || '打卡内容不符合要求，请检查后重试'
    return
  }
  if (error.code === 'NETWORK_ERROR') {
    formError.value = '网络连接失败，请稍后重试。结果未知，请刷新确认。'
    needRefresh.value = true
    return
  }
  if (error.status === 401 || error.code === 'SESSION_EXPIRED' || error.code === 'PASSWORD_CHANGE_REQUIRED') {
    return
  }
  formError.value = error.message || '提交打卡失败，请稍后重试'
}

async function handleSubmit(): Promise<void> {
  if (submitting.value) return
  if (!currentSession.value || !sessionId.value) return
  if (blockedInfo.value || consentRequired.value || growthDisabled.value || notFound.value) return
  conflictMessage.value = ''
  if (!validateForm()) return
  submitting.value = true
  needRefresh.value = false
  try {
    const response = await submitSessionLog(currentSession.value.id, buildPayload())
    applyResult(response)
    await refreshAfterSubmit()
    scrollToTop()
  } catch (error) {
    await handleSubmitError(error)
  } finally {
    submitting.value = false
  }
}

function goPlan(): void {
  const pages = getCurrentPages()
  if (pages.length > 1) {
    uni.navigateBack({
      fail: () => {
        uni.reLaunch({ url: '/pages/plan/index' })
      },
    })
  } else {
    uni.reLaunch({ url: '/pages/plan/index' })
  }
}

function goLogs(): void {
  uni.navigateTo({ url: '/pages/logs/index' })
}

function goConsent(): void {
  uni.navigateTo({ url: '/pages/consent/index' })
}

function goHome(): void {
  uni.reLaunch({ url: '/pages/home/index' })
}
</script>

<template>
  <view class="page checkin-page">
    <view class="page-head">
      <text class="page-title">训练打卡</text>
      <text class="page-subtitle">按真实完成情况填写；提交后由系统给出训练反馈与后续提示。</text>
    </view>

    <!-- 固定安全提示 -->
    <SafetyNote class="page-safety" />

    <!-- 初始加载 -->
    <StatePanel
      v-if="loading && !loadError && !notFound"
      state="loading"
      title="正在加载课次信息…"
      description="正在同步计划与打卡记录"
    />

    <!-- 加载失败（无可用课次数据） -->
    <template v-else-if="loadError && !currentSession">
      <view class="card">
        <StatePanel
          state="error"
          title="课次加载失败"
          :description="loadError"
          retry-text="重新加载"
          @retry="retryLoad"
        />
        <view class="panel-actions">
          <button class="btn btn-secondary btn-small btn-inline" @click="goPlan">返回计划页</button>
        </view>
      </view>
    </template>

    <!-- 课次不存在 -->
    <view v-else-if="notFound" class="card">
      <StatePanel
        state="empty"
        title="未找到该课次"
        description="该课次可能不属于当前账号、已被调整或不在当前计划中。请返回计划页重新选择课次。"
      >
        <button class="btn btn-primary btn-small btn-inline" @click="goPlan">返回计划页</button>
      </StatePanel>
    </view>

    <!-- 未授权 -->
    <view v-else-if="consentRequired" class="card">
      <StatePanel
        state="empty"
        title="尚未开启训练授权"
        description="完成训练打卡需要先开启“训练计划与打卡”授权。开启后可查看计划并提交打卡。"
      >
        <button class="btn btn-primary btn-small btn-inline" @click="goConsent">去开启训练授权</button>
      </StatePanel>
    </view>

    <!-- 功能未启用 -->
    <view v-else-if="growthDisabled" class="card">
      <StatePanel
        state="empty"
        title="综合提升平台未启用"
        description="当前服务端已关闭训练计划与打卡功能，暂不能提交打卡；如需开启请联系任课教师或管理员。"
      >
        <button class="btn btn-secondary btn-small btn-inline" @click="goHome">返回首页</button>
      </StatePanel>
    </view>

    <!-- 课次详情与打卡表单 -->
    <template v-else-if="currentSession">
      <view v-if="loadError" class="alert alert-error" role="alert">
        <view class="alert-text">
          <text>{{ loadError }}</text>
          <view class="alert-action" role="button" @click="retryLoad"><text>点击重试</text></view>
        </view>
      </view>

      <!-- 提交结果 -->
      <view
        v-if="result"
        class="card result-card"
        :class="result.pausedNow || result.planPaused ? 'card--warn' : 'result-card--ok'"
      >
        <view class="row-between">
          <text class="result-title">{{ idempotentHint ? '已返回原打卡记录' : '本次打卡已记录' }}</text>
          <text class="pill" :class="idempotentHint ? 'pill-info' : result.pausedNow ? 'pill-warn' : 'pill-success'">
            {{ outcomeLabel(result.log.outcome, result.log.outcome) }}
          </text>
        </view>

        <view v-if="idempotentHint" class="alert alert-info mt-16 mb-0">
          <text class="alert-text">该课次已有相同打卡记录，未重复累计。</text>
        </view>

        <view class="result-feedback mt-16">
          <text class="result-label">系统反馈</text>
          <text class="result-message">{{ result.decisionMessage || '打卡结果已保存。' }}</text>
        </view>

        <view v-if="pausedMessage" class="alert alert-warn mt-16 mb-0" role="alert">
          <view class="alert-text">
            <text class="alert-title">安全提示</text>
            <text>{{ pausedMessage }}</text>
          </view>
        </view>

        <view class="result-metrics">
          <view class="metric-row">
            <text class="metric-label">本次参考负荷</text>
            <text class="metric-value">{{ loadUnitsText }}</text>
          </view>
          <view class="metric-row">
            <text class="metric-label">本周累计参考负荷</text>
            <text class="metric-value">{{ planLoadUnitsText }}</text>
          </view>
        </view>

        <text v-if="result.adjustmentHint" class="result-hint">{{ result.adjustmentHint }}</text>

        <view v-if="result.lighterCandidates && result.lighterCandidates.length" class="lighter-box">
          <text class="lighter-title"
            >较轻替代参考（小程序一期仅展示；如需调整，请按老师指引在 PC 端处理）</text
          >
          <view
            v-for="(candidate, index) in result.lighterCandidates"
            :key="candidate.code || index"
            class="lighter-item"
          >
            <text class="lighter-name">{{ candidate.name }}</text>
            <text class="lighter-meta"
              >{{ candidate.durationMinutes }} 分钟 · 强度上限 {{ candidate.intensityHigh }}</text
            >
          </view>
        </view>

        <view class="result-actions">
          <button class="btn btn-primary btn-small btn-inline" @click="goPlan">返回计划页</button>
          <button class="btn btn-secondary btn-small btn-inline result-action-gap" @click="goLogs">
            查看打卡记录
          </button>
        </view>
      </view>

      <!-- 版本冲突提示 -->
      <view v-if="conflictMessage" class="alert alert-warn" role="alert">
        <view class="alert-text">
          <text class="alert-title">打卡记录已更新</text>
          <text>{{ conflictMessage }}</text>
          <view class="alert-action" role="button" @click="refreshLatest">
            <text>刷新最新数据</text>
          </view>
        </view>
      </view>

      <!-- 课次摘要 -->
      <view class="card session-card">
        <view class="row-between">
          <text class="session-date">{{ formatDateWithWeekday(currentSession.date) }}</text>
          <text
            class="pill"
            :class="currentSession.status === 'CANCELLED' ? 'pill-neutral' : 'pill-primary'"
            >{{ sessionStatusLabel(currentSession.status) }}</text
          >
        </view>
        <text class="session-name">{{ currentSession.name }}</text>
        <view class="session-meta">
          <text class="meta-text">{{ currentSession.startTime }} 开始</text>
          <text class="meta-dot">·</text>
          <text class="meta-text">建议 {{ currentSession.durationMinutes }} 分钟</text>
          <template v-if="currentSession.venue">
            <text class="meta-dot">·</text>
            <text class="meta-text">{{ currentSession.venue }}</text>
          </template>
          <template v-if="currentSession.category">
            <text class="meta-dot">·</text>
            <text class="meta-text">{{ currentSession.category }}</text>
          </template>
        </view>
        <text class="session-intensity"
          >参考强度 {{ currentSession.intensityLow }}–{{ currentSession.intensityHigh }} / 10</text
        >
        <text v-if="currentSession.description" class="session-desc">{{ currentSession.description }}</text>
        <view
          v-if="foundVia === 'plan' && plan && plan.status !== 'ACTIVE' && !result"
          class="plan-state-line"
        >
          <text class="pill" :class="plan.status === 'FROZEN' ? 'pill-danger' : 'pill-warn'"
            >计划状态：{{ planStatusLabel(plan.status, plan.statusLabel) }}</text
          >
        </view>
      </view>

      <!-- 不能打卡的状态说明 -->
      <view
        v-if="blockedInfo"
        class="card block-card"
        :class="blockedInfo.tone === 'danger' ? 'card--danger' : 'card--warn'"
      >
        <view class="row-top">
          <view class="block-mark" :class="`block-mark--${blockedInfo.tone}`"><text>!</text></view>
          <view class="grow">
            <text class="block-title">{{ blockedInfo.title }}</text>
            <text class="block-text">{{ blockedInfo.text }}</text>
          </view>
        </view>
        <view class="block-actions">
          <button class="btn btn-primary btn-small btn-inline" @click="goPlan">返回计划页</button>
          <button class="btn btn-secondary btn-small btn-inline block-action-gap" @click="goLogs">
            查看打卡记录
          </button>
        </view>
      </view>

      <!-- 打卡表单 -->
      <view v-if="!blockedInfo" class="card form-card">
        <view class="row-between">
          <text class="section-title">{{ existingLog ? '修改打卡记录' : '填写打卡内容' }}</text>
          <text v-if="existingLog" class="muted small">将更新原记录</text>
        </view>

        <view v-if="existingLog && !result" class="alert alert-info mt-16 mb-16">
          <text class="alert-text"
            >该课次已打卡：{{ outcomeLabel(existingLog.outcome) }}，最近更新
            {{ formatDateTime(existingLog.updatedAt) || '—' }}。重新提交将更新原记录，并携带当前版本号。</text
          >
        </view>
        <view v-if="result && result.pausedNow === false && !result.planPaused" class="alert alert-info mt-16 mb-16">
          <text class="alert-text">如需更正本次打卡，可调整下方内容后再次提交；系统会更新原记录并保留版本记录。</text>
        </view>

        <view class="field">
          <text class="field-label">打卡结果</text>
          <view class="outcome-grid">
            <view
              v-for="option in OUTCOME_OPTIONS"
              :key="option.value"
              class="outcome-option"
              :class="{ 'outcome-option--active': form.outcome === option.value }"
              role="radio"
              :aria-checked="form.outcome === option.value"
              @click="selectOutcome(option.value)"
            >
              <text class="outcome-option-text">{{ option.label }}</text>
            </view>
          </view>
          <text v-if="fieldErrors.outcome" class="field-error">{{ fieldErrors.outcome }}</text>
          <text v-else class="field-hint">请按真实完成情况选择；选择“已跳过”时不采集时长与主观用力程度。</text>
        </view>

        <view v-if="form.outcome === 'SKIPPED'" class="alert alert-info mb-16">
          <text class="alert-text">“已跳过”不采集实际训练时长与主观用力程度；如有原因可在下方选择。</text>
        </view>

        <template v-else-if="form.outcome">
          <view class="field">
            <view class="field-label-row">
              <text class="field-label">实际训练时长（分钟）</text>
              <text class="field-optional">{{ needsMetrics ? '必填 · 1～600 的整数' : '选填' }}</text>
            </view>
            <input
              v-model="form.actualMinutes"
              class="input"
              :class="{ 'input--error': fieldErrors.actualMinutes }"
              type="number"
              placeholder="请输入实际训练分钟数"
              placeholder-style="color:#94a3b8"
              maxlength="4"
              :disabled="submitting"
              @input="clearFieldError('actualMinutes')"
            />
            <text v-if="fieldErrors.actualMinutes" class="field-error">{{ fieldErrors.actualMinutes }}</text>
            <text v-else class="field-hint">{{ needsMetrics ? '请填写 1～600 的整数分钟数。' : '中途停止且报告身体不适时可留空；如填写需在 1～600 之间。' }}</text>
          </view>

          <view class="field">
            <view class="field-label-row">
              <text class="field-label">主观用力程度（0～10，越大越吃力）</text>
              <text class="field-optional">{{ needsMetrics ? '必填 · 0～10 的整数' : '选填' }}</text>
            </view>
            <input
              v-model="form.rpe"
              class="input"
              :class="{ 'input--error': fieldErrors.rpe }"
              type="number"
              placeholder="0 为毫不费力，10 为极限"
              placeholder-style="color:#94a3b8"
              maxlength="2"
              :disabled="submitting"
              @input="clearFieldError('rpe')"
            />
            <text v-if="fieldErrors.rpe" class="field-error">{{ fieldErrors.rpe }}</text>
            <text v-else class="field-hint">{{ needsMetrics ? '0 表示毫不费力，10 表示极限；请按本次真实感受填写。' : '中途停止且报告身体不适时可留空；如填写需为 0～10 的整数。' }}</text>
          </view>
        </template>

        <view class="field">
          <view class="row-between discomfort-row">
            <view class="grow">
              <text class="field-label field-label--inline">训练中是否出现身体不适</text>
              <text class="field-hint">如出现明显不适，请立即停止并联系老师或就医；选择“是”后系统会按既有规则评估是否暂停计划。</text>
            </view>
            <switch
              class="discomfort-switch"
              :checked="form.discomfort"
              color="#0f766e"
              :disabled="submitting"
              @change="onDiscomfortChange"
            />
          </view>
          <view class="discomfort-state">
            <text class="pill" :class="form.discomfort ? 'pill-warn' : 'pill-neutral'">{{
              form.discomfort ? '已选择：是（出现身体不适）' : '已选择：否'
            }}</text>
          </view>
        </view>

        <view class="field">
          <view class="field-label-row">
            <text class="field-label">原因（可选）</text>
            <text class="field-optional">仅作原因记录</text>
          </view>
          <view class="chip-row">
            <view
              class="chip"
              :class="{ 'chip--active': form.reasonCode === '' }"
              role="radio"
              :aria-checked="form.reasonCode === ''"
              @click="selectReason('')"
            >
              <text>不填写</text>
            </view>
            <view
              v-for="option in reasonOptions"
              :key="option.value"
              class="chip"
              :class="{ 'chip--active': form.reasonCode === option.value }"
              role="radio"
              :aria-checked="form.reasonCode === option.value"
              @click="selectReason(option.value)"
            >
              <text>{{ option.label }}</text>
            </view>
          </view>
          <text v-if="fieldErrors.reasonCode" class="field-error">{{ fieldErrors.reasonCode }}</text>
          <text v-else class="field-hint">可说明本次未完成或调整的原因，不填写也可以提交。</text>
        </view>

        <view v-if="formError" class="alert alert-error" role="alert">
          <view class="alert-text">
            <text>{{ formError }}</text>
            <view v-if="needRefresh" class="alert-action" role="button" @click="refreshLatest">
              <text>刷新最新数据</text>
            </view>
          </view>
        </view>

        <button
          class="btn btn-primary btn-block submit-btn"
          :class="{ 'is-disabled': submitting }"
          :disabled="submitting"
          @click="handleSubmit"
        >
          {{ submitting ? '正在提交…' : existingLog ? '更新打卡记录' : '提交打卡' }}
        </button>
        <text class="submit-note">提交即表示你确认以上内容为本次训练的真实情况；重复提交相同内容不会重复累计。</text>
      </view>

      <view class="bottom-actions">
        <button class="btn btn-secondary bottom-btn" @click="goPlan">返回计划页</button>
        <button class="btn btn-secondary bottom-btn bottom-btn--right" @click="goLogs">查看打卡记录</button>
      </view>
    </template>

    <view v-else class="card">
      <StatePanel
        state="empty"
        title="暂无可打卡课次"
        description="请从计划或训练日历进入打卡页。"
      >
        <button class="btn btn-primary btn-small btn-inline" @click="goPlan">返回计划页</button>
      </StatePanel>
    </view>
  </view>
</template>

<style scoped>
.page-safety {
  margin-bottom: 24rpx;
}

.alert-action {
  margin-top: 10rpx;
  font-size: 25rpx;
  font-weight: 700;
  line-height: 1.5;
}

.panel-actions {
  display: flex;
  justify-content: center;
  margin-top: 12rpx;
}

/* ---------- 结果卡片 ---------- */
.result-card {
  padding: 30rpx 28rpx;
}

.result-card--ok {
  border-color: #a7f3d0;
  background-color: #fbfffd;
}

.result-title {
  flex: 1;
  min-width: 0;
  font-size: 34rpx;
  font-weight: 700;
  color: #0f172a;
  line-height: 1.45;
}

.result-feedback {
  padding: 20rpx 22rpx;
  border-radius: 18rpx;
  background-color: #f8fafc;
  border: 1rpx solid #eef2f7;
}

.result-label {
  display: block;
  margin-bottom: 6rpx;
  font-size: 23rpx;
  font-weight: 700;
  color: #64748b;
  line-height: 1.5;
}

.result-message {
  display: block;
  font-size: 28rpx;
  font-weight: 600;
  color: #172033;
  line-height: 1.7;
  word-break: break-word;
}

.result-metrics {
  margin-top: 18rpx;
  padding: 18rpx 22rpx;
  border-radius: 18rpx;
  background-color: #f8fafc;
  border: 1rpx solid #eef2f7;
}

.metric-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}

.metric-row + .metric-row {
  margin-top: 12rpx;
  padding-top: 12rpx;
  border-top: 1rpx dashed #e2e8f0;
}

.metric-label {
  flex-shrink: 0;
  width: 210rpx;
  font-size: 24rpx;
  color: #64748b;
  line-height: 1.6;
}

.metric-value {
  flex: 1;
  min-width: 0;
  font-size: 25rpx;
  font-weight: 600;
  color: #172033;
  line-height: 1.6;
  text-align: right;
  word-break: break-word;
}

.result-hint {
  display: block;
  margin-top: 16rpx;
  font-size: 25rpx;
  color: #475569;
  line-height: 1.65;
}

.lighter-box {
  margin-top: 16rpx;
  padding: 18rpx 20rpx;
  border-radius: 18rpx;
  background-color: #f8fafc;
  border: 1rpx dashed #cbd5e1;
}

.lighter-title {
  display: block;
  margin-bottom: 8rpx;
  font-size: 23rpx;
  color: #64748b;
  line-height: 1.6;
}

.lighter-item {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  padding: 8rpx 0;
}

.lighter-name {
  font-size: 26rpx;
  font-weight: 600;
  color: #172033;
  line-height: 1.55;
}

.lighter-meta {
  font-size: 23rpx;
  color: #64748b;
  line-height: 1.55;
}

.result-actions {
  display: flex;
  flex-wrap: wrap;
  margin-top: 22rpx;
}

.result-action-gap {
  margin-left: 16rpx;
}

/* ---------- 课次摘要 ---------- */
.session-card {
  padding: 28rpx;
}

.session-date {
  font-size: 27rpx;
  font-weight: 700;
  color: #0f5f59;
  line-height: 1.5;
}

.session-name {
  display: block;
  margin-top: 12rpx;
  font-size: 34rpx;
  font-weight: 700;
  color: #172033;
  line-height: 1.45;
  word-break: break-word;
}

.session-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  margin-top: 10rpx;
}

.meta-text {
  font-size: 24rpx;
  color: #64748b;
  line-height: 1.6;
}

.meta-dot {
  margin: 0 8rpx;
  font-size: 24rpx;
  color: #cbd5e1;
  line-height: 1.6;
}

.session-intensity {
  display: block;
  margin-top: 6rpx;
  font-size: 23rpx;
  color: #94a3b8;
  line-height: 1.6;
}

.session-desc {
  display: block;
  margin-top: 14rpx;
  padding-top: 14rpx;
  border-top: 1rpx dashed #e2e8f0;
  font-size: 25rpx;
  color: #475569;
  line-height: 1.7;
  word-break: break-word;
}

.plan-state-line {
  margin-top: 14rpx;
}

/* ---------- 状态拦截 ---------- */
.block-card {
  padding: 28rpx;
}

.block-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 52rpx;
  height: 52rpx;
  margin-right: 18rpx;
  border-radius: 50%;
  font-size: 30rpx;
  font-weight: 800;
  line-height: 1;
}

.block-mark--warn {
  background-color: #ffedd5;
  color: #c2410c;
}

.block-mark--danger {
  background-color: #fee2e2;
  color: #b91c1c;
}

.block-title {
  display: block;
  font-size: 30rpx;
  font-weight: 700;
  color: #172033;
  line-height: 1.45;
}

.block-text {
  display: block;
  margin-top: 8rpx;
  font-size: 25rpx;
  color: #475569;
  line-height: 1.7;
  word-break: break-word;
}

.block-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  margin-top: 18rpx;
}

.block-action-gap {
  margin-left: 16rpx;
}

/* ---------- 表单 ---------- */
.form-card {
  padding: 30rpx 28rpx;
}

.outcome-grid {
  display: flex;
  flex-wrap: wrap;
  margin: -6rpx;
}

.outcome-option {
  display: flex;
  align-items: center;
  justify-content: center;
  width: calc(50% - 12rpx);
  margin: 6rpx;
  padding: 20rpx 12rpx;
  border: 2rpx solid #e2e8f0;
  border-radius: 18rpx;
  background-color: #ffffff;
  text-align: center;
}

.outcome-option--active {
  border-color: #0f766e;
  background-color: #e6f4f2;
}

.outcome-option-text {
  font-size: 28rpx;
  font-weight: 600;
  color: #334155;
  line-height: 1.4;
}

.outcome-option--active .outcome-option-text {
  color: #0f5f59;
  font-weight: 700;
}

.field-label--inline {
  margin-bottom: 0;
}

.discomfort-row {
  align-items: center;
}

.discomfort-switch {
  flex-shrink: 0;
  margin-left: 20rpx;
  transform: scale(0.9);
  transform-origin: right center;
}

.discomfort-state {
  margin-top: 12rpx;
}

.submit-btn {
  margin-top: 8rpx;
}

.submit-note {
  display: block;
  margin-top: 16rpx;
  font-size: 23rpx;
  color: #94a3b8;
  line-height: 1.65;
}

.bottom-actions {
  display: flex;
  margin-top: 28rpx;
}

.bottom-btn {
  flex: 1;
  width: auto;
  min-height: 84rpx;
  font-size: 27rpx;
}

.bottom-btn--right {
  margin-left: 16rpx;
}
</style>
