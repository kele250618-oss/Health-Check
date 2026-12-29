<script setup lang="ts">
import { computed, ref } from 'vue'
import { onPullDownRefresh, onShow } from '@dcloudio/uni-app'
import {
  getCurrentPlan,
  getGrowthStatus,
  getPlanCalendar,
} from '@/api/growth'
import SessionCard from '@/components/SessionCard.vue'
import StatePanel from '@/components/StatePanel.vue'
import { useSessionStore } from '@/stores/session'
import type { GrowthStatusView, PlanView, SessionView } from '@/types/api'
import {
  addDays,
  formatDateWithWeekday,
  formatDateTime,
  formatRangeLabel,
  mondayOfWeek,
  todayIso,
} from '@/utils/format'
import { isConsentActive, planStatusLabel } from '@/utils/labels'
import { ApiError } from '@/utils/request'

const session = useSessionStore()

const status = ref<GrowthStatusView | null>(null)
const plan = ref<PlanView | null>(null)
const calendar = ref<SessionView[]>([])
const loading = ref(false)
const loadError = ref('')
const calendarLoading = ref(false)
const calendarError = ref('')
const consentRequired = ref(false)
const growthDisabled = ref(false)
const rangeOffset = ref(0)

const today = todayIso()
let loadSeq = 0
let calendarSeq = 0

const trainingConsent = computed(
  () => (status.value?.consents || []).find((item) => item.purpose === 'TRAINING') || null,
)
const trainingActive = computed(() => isConsentActive(trainingConsent.value?.status))

const showDisabled = computed(() => growthDisabled.value || status.value?.enabled === false)
const showUnauthorized = computed(() => {
  if (showDisabled.value) return false
  if (consentRequired.value) return true
  return status.value?.enabled === true && !trainingActive.value
})

const eligibilityNotice = computed(() => {
  const current = status.value
  if (!current || !current.enabled) return ''
  if (current.eligibilityCode && current.eligibilityCode !== 'OK' && current.eligibilityMessage) {
    return current.eligibilityMessage
  }
  return ''
})

const rangeFrom = computed(() => addDays(mondayOfWeek(today), rangeOffset.value * 7))
const rangeTo = computed(() => addDays(rangeFrom.value, 20))
const rangeLabel = computed(() => formatRangeLabel(rangeFrom.value, rangeTo.value))

const planStatusText = computed(() => {
  if (!plan.value) return ''
  return planStatusLabel(plan.value.status, plan.value.statusLabel)
})

const planStatusTone = computed(() => {
  const value = plan.value?.status
  if (value === 'ACTIVE') return 'pill-success'
  if (value === 'PAUSED') return 'pill-warn'
  if (value === 'FROZEN') return 'pill-danger'
  return 'pill-neutral'
})

const planWeekStartText = computed(() => {
  if (!plan.value) return ''
  return formatDateWithWeekday(plan.value.weekStart)
})

const planBlock = computed<{ tone: 'warn' | 'danger'; title: string; text: string } | null>(() => {
  const current = plan.value
  if (!current || current.status === 'ACTIVE') return null
  if (current.status === 'PAUSED') {
    const parts = ['计划已暂停，暂不能打卡；如需恢复请按页面提示提交恢复申请。']
    if (current.pauseNote) parts.push(`备注：${current.pauseNote}`)
    parts.push('小程序一期仅展示暂停状态，暂不支持在此发起恢复。')
    return { tone: 'warn', title: '计划已暂停，暂不能打卡', text: parts.join(' ') }
  }
  if (current.status === 'FROZEN') {
    const reason = current.freezeReasonText || current.notices[0] || '计划已冻结，旧日志仍可追溯，但不能继续打卡或执行。'
    return {
      tone: 'danger',
      title: '计划已冻结，暂不能打卡',
      text: `${reason} 请按页面提示处理或联系老师。`,
    }
  }
  return {
    tone: 'warn',
    title: `当前计划状态：${planStatusText.value}`,
    text: current.editableNote || '当前计划不是进行中状态，暂不能打卡。',
  }
})

const sortedPlanSessions = computed<SessionView[]>(() => {
  const list = plan.value?.sessions || []
  return list
    .slice()
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) || (a.startTime || '').localeCompare(b.startTime || '') || a.id - b.id,
    )
})

const currentPlanSessionIds = computed(() => {
  const ids = new Set<string>()
  for (const item of plan.value?.sessions || []) ids.add(String(item.id))
  return ids
})

const todayPendingCount = computed(() => {
  if (!plan.value || plan.value.status !== 'ACTIVE') return 0
  return plan.value.sessions.filter(
    (item) => item.date === today && item.status === 'SCHEDULED',
  ).length
})

const calendarGroups = computed(() => {
  const grouped = new Map<string, SessionView[]>()
  for (const item of calendar.value) {
    const list = grouped.get(item.date) || []
    list.push(item)
    grouped.set(item.date, list)
  }
  return Array.from(grouped.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, items]) => ({
      date,
      label: formatDateWithWeekday(date),
      isToday: date === today,
      sessions: items
        .slice()
        .sort(
          (a, b) =>
            (a.startTime || '').localeCompare(b.startTime || '') || a.id - b.id,
        ),
    }))
})

const notices = computed(() => plan.value?.notices || [])

function isRedirectError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false
  return (
    error.status === 401 ||
    error.code === 'SESSION_EXPIRED' ||
    error.code === 'PASSWORD_CHANGE_REQUIRED' ||
    error.code === 'CONSENT_REQUIRED'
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

function clearPlanData(): void {
  plan.value = null
  calendar.value = []
}

async function loadAll(showLoading: boolean): Promise<void> {
  if (!guardSession()) return
  const seq = ++loadSeq
  // 使进行中的日历请求失效，避免旧范围结果覆盖
  calendarSeq += 1
  calendarLoading.value = false
  const shouldShowLoading = showLoading || (!status.value && !plan.value)
  if (shouldShowLoading) loading.value = true
  loadError.value = ''
  calendarError.value = ''
  consentRequired.value = false
  growthDisabled.value = false
  try {
    let statusResult: GrowthStatusView
    try {
      statusResult = await getGrowthStatus()
    } catch (error) {
      if (seq !== loadSeq) return
      if (error instanceof ApiError && error.code === 'GROWTH_DISABLED') {
        growthDisabled.value = true
        session.setGrowthEnabled(false)
        clearPlanData()
        return
      }
      if (isRedirectError(error)) return
      loadError.value = errorText(error, '计划与授权状态加载失败')
      return
    }
    if (seq !== loadSeq) return
    status.value = statusResult
    session.setGrowthEnabled(statusResult.enabled)

    if (!statusResult.enabled) {
      clearPlanData()
      return
    }
    const training = (statusResult.consents || []).find((item) => item.purpose === 'TRAINING')
    if (!isConsentActive(training?.status)) {
      consentRequired.value = true
      clearPlanData()
      return
    }

    const [planOutcome, calendarOutcome] = await Promise.allSettled([
      getCurrentPlan(),
      getPlanCalendar(rangeFrom.value, rangeTo.value),
    ])
    if (seq !== loadSeq) return

    let fatalPlanError = false
    if (planOutcome.status === 'fulfilled') {
      plan.value = planOutcome.value
    } else {
      const error = planOutcome.reason
      if (error instanceof ApiError && error.code === 'CONSENT_REQUIRED') {
        consentRequired.value = true
        clearPlanData()
        return
      }
      if (error instanceof ApiError && error.code === 'GROWTH_DISABLED') {
        growthDisabled.value = true
        clearPlanData()
        return
      }
      if (isRedirectError(error)) return
      fatalPlanError = true
      loadError.value = errorText(error, '当前计划加载失败')
    }

    if (calendarOutcome.status === 'fulfilled') {
      calendar.value = calendarOutcome.value || []
      calendarError.value = ''
    } else {
      const error = calendarOutcome.reason
      if (error instanceof ApiError && error.code === 'CONSENT_REQUIRED') {
        consentRequired.value = true
        clearPlanData()
        return
      }
      if (error instanceof ApiError && error.code === 'GROWTH_DISABLED') {
        growthDisabled.value = true
        clearPlanData()
        return
      }
      if (!isRedirectError(error) && !fatalPlanError) {
        calendarError.value = errorText(error, '训练日历加载失败')
      }
    }
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

async function loadCalendar(): Promise<void> {
  if (!status.value?.enabled || !trainingActive.value) return
  const seq = ++calendarSeq
  calendarLoading.value = true
  calendarError.value = ''
  try {
    const result = await getPlanCalendar(rangeFrom.value, rangeTo.value)
    if (seq !== calendarSeq) return
    calendar.value = result || []
  } catch (error) {
    if (seq !== calendarSeq) return
    if (error instanceof ApiError && error.code === 'CONSENT_REQUIRED') {
      consentRequired.value = true
      clearPlanData()
    } else if (error instanceof ApiError && error.code === 'GROWTH_DISABLED') {
      growthDisabled.value = true
      clearPlanData()
    } else if (!isRedirectError(error)) {
      calendarError.value = errorText(error, '训练日历加载失败')
    }
  } finally {
    if (seq === calendarSeq) calendarLoading.value = false
  }
}

function retryAll(): void {
  void loadAll(!plan.value)
}

function retryCalendar(): void {
  void loadCalendar()
}

onShow(() => {
  // 首次进入显示加载态；从打卡页/授权页返回时静默刷新计划与日历
  void loadAll(!plan.value && !status.value)
})

onPullDownRefresh(async () => {
  try {
    await loadAll(false)
  } finally {
    uni.stopPullDownRefresh()
  }
})

function canCheckin(item: SessionView): boolean {
  if (!plan.value || plan.value.status !== 'ACTIVE') return false
  if (showDisabled.value || showUnauthorized.value) return false
  if (item.status !== 'SCHEDULED') return false
  // 仅当前 ACTIVE 计划下的 SCHEDULED 课次允许进入打卡页
  return currentPlanSessionIds.value.has(String(item.id))
}

function goCheckin(item: SessionView): void {
  if (!canCheckin(item)) return
  uni.navigateTo({
    url: `/pages/checkin/index?sessionId=${encodeURIComponent(String(item.id))}&date=${encodeURIComponent(item.date)}`,
  })
}

function changeRange(delta: number): void {
  rangeOffset.value += delta
  void loadCalendar()
}

function resetRange(): void {
  if (rangeOffset.value === 0) return
  rangeOffset.value = 0
  void loadCalendar()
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
  <view class="page plan-page">
    <view class="page-head row-between">
      <view class="grow">
        <text class="page-title">我的计划与日历</text>
        <text class="page-subtitle">查看当前训练计划、今日课次与训练日历；待打卡课次可直接进入打卡页。</text>
      </view>
      <view class="head-refresh" role="button" @click="retryAll">
        <text class="text-link">刷新</text>
      </view>
    </view>

    <StatePanel
      v-if="loading"
      state="loading"
      title="正在加载训练计划…"
      description="正在同步计划、课次与授权状态"
    />

    <StatePanel
      v-else-if="loadError && !plan"
      state="error"
      title="计划加载失败"
      :description="loadError"
      retry-text="重新加载"
      @retry="retryAll"
    />

    <!-- 功能未启用 -->
    <view v-else-if="showDisabled" class="card">
      <StatePanel
        state="empty"
        title="综合提升平台未启用"
        description="当前服务端已关闭训练计划与打卡功能，暂不能查看计划或提交打卡；如需开启请联系任课教师或管理员。"
      />
      <view class="panel-actions">
        <button class="btn btn-secondary btn-small btn-inline" @click="goHome">返回首页</button>
      </view>
    </view>

    <!-- 未授权 -->
    <view v-else-if="showUnauthorized" class="card">
      <StatePanel
        state="empty"
        title="尚未开启训练授权"
        description="完成训练打卡需要先开启“训练计划与打卡”授权。开启后可查看当前计划、训练日历并提交打卡。"
      >
        <button class="btn btn-primary btn-small btn-inline" @click="goConsent">去开启训练授权</button>
      </StatePanel>
      <view class="alert alert-warn mb-0 mt-16">
        <text class="alert-text">撤回训练授权后，已生成的计划会按系统规则冻结，暂不能查看计划或打卡。</text>
      </view>
    </view>

    <template v-else>
      <view v-if="loadError" class="alert alert-error" role="alert">
        <view class="alert-text">
          <text>{{ loadError }}</text>
          <view class="alert-action" role="button" @click="retryAll"><text>点击重试</text></view>
        </view>
      </view>

      <!-- 无当前计划 -->
      <view v-if="!plan" class="card empty-plan-card">
        <StatePanel
          state="empty"
          title="暂无当前训练计划"
          description="当前没有可执行或可查看的训练计划。训练计划需以已发布体测成绩为基础，在 PC 端完成预览并确认后生成；小程序不自动生成计划。"
        />
        <view v-if="eligibilityNotice" class="alert alert-info mb-0 mt-8">
          <text class="alert-text">{{ eligibilityNotice }}</text>
        </view>
        <view class="panel-actions">
          <button class="btn btn-primary btn-small btn-inline" @click="goConsent">查看训练授权</button>
          <button class="btn btn-secondary btn-small btn-inline panel-action-gap" @click="goLogs">
            查看打卡记录
          </button>
        </view>
      </view>

      <!-- 当前计划 -->
      <template v-else>
        <view class="card plan-card">
          <view class="row-between">
            <text class="section-title">当前训练计划</text>
            <text class="pill" :class="planStatusTone">{{ planStatusText }}</text>
          </view>

          <view class="plan-facts">
            <view class="fact">
              <text class="fact-label">关注项目</text>
              <text class="fact-value">{{ plan.goalItemName || '—' }}</text>
            </view>
            <view class="fact">
              <text class="fact-label">计划周起始</text>
              <text class="fact-value">{{ planWeekStartText }}</text>
            </view>
            <view class="fact">
              <text class="fact-label">课次数量</text>
              <text class="fact-value">{{ plan.sessions.length }} 节</text>
            </view>
            <view v-if="plan.confirmedAt" class="fact">
              <text class="fact-label">确认时间</text>
              <text class="fact-value">{{ formatDateTime(plan.confirmedAt) }}</text>
            </view>
          </view>

          <view v-if="plan.status === 'ACTIVE' && todayPendingCount > 0" class="today-hint">
            <text class="today-hint-text">今天有 {{ todayPendingCount }} 节待打卡课次，完成后请及时打卡。</text>
          </view>

          <view v-if="notices.length" class="notices">
            <text class="notices-title">计划提示</text>
            <view v-for="(notice, index) in notices" :key="index" class="notice-item">
              <text class="notice-dot">•</text>
              <text class="notice-text">{{ notice }}</text>
            </view>
          </view>

          <text v-if="plan.editableNote" class="editable-note">{{ plan.editableNote }}</text>
        </view>

        <!-- 暂停 / 冻结 / 非进行中状态说明 -->
        <view
          v-if="planBlock"
          class="card block-card"
          :class="planBlock.tone === 'danger' ? 'card--danger' : 'card--warn'"
        >
          <view class="row-top">
            <view class="block-mark" :class="`block-mark--${planBlock.tone}`">
              <text>!</text>
            </view>
            <view class="grow">
              <text class="block-title">{{ planBlock.title }}</text>
              <text class="block-text">{{ planBlock.text }}</text>
            </view>
          </view>
          <view class="block-actions">
            <button class="btn btn-secondary btn-small btn-inline" @click="goLogs">查看打卡记录</button>
          </view>
        </view>

        <!-- 当前计划课次 -->
        <view class="section-head">
          <text class="section-title">当前计划课次</text>
          <text class="muted small">共 {{ sortedPlanSessions.length }} 节</text>
        </view>
        <view v-if="sortedPlanSessions.length === 0" class="card">
          <StatePanel
            state="empty"
            title="当前计划暂无课次"
            description="计划可能尚未排课或课次已全部调整，请稍后刷新或联系老师。"
          />
        </view>
        <view v-else>
          <SessionCard
            v-for="item in sortedPlanSessions"
            :key="item.id"
            :session="item"
            :can-checkin="canCheckin(item)"
            @checkin="goCheckin"
          />
        </view>
      </template>

      <!-- 训练日历 -->
      <view class="calendar-section">
        <view class="calendar-head">
          <view class="row-between">
            <text class="section-title">训练日历</text>
            <text class="muted small">{{ rangeLabel }}</text>
          </view>
          <view class="range-actions">
            <button
              class="btn btn-secondary btn-small btn-inline range-btn"
              :disabled="calendarLoading"
              @click="changeRange(-1)"
            >
              ‹ 上一周
            </button>
            <button
              class="btn btn-secondary btn-small btn-inline range-btn"
              :disabled="calendarLoading || rangeOffset === 0"
              @click="resetRange"
            >
              本周
            </button>
            <button
              class="btn btn-secondary btn-small btn-inline range-btn"
              :disabled="calendarLoading"
              @click="changeRange(1)"
            >
              下一周 ›
            </button>
          </view>
        </view>

        <view v-if="calendarLoading" class="calendar-loading">
          <view class="small-spinner" aria-hidden="true"></view>
          <text class="muted small">正在加载训练日历…</text>
        </view>

        <view v-else-if="calendarError" class="alert alert-error" role="alert">
          <view class="alert-text">
            <text>{{ calendarError }}</text>
            <view class="alert-action" role="button" @click="retryCalendar"><text>重新加载训练日历</text></view>
          </view>
        </view>

        <template v-else>
          <view v-if="calendarGroups.length === 0" class="card">
            <StatePanel
              state="empty"
              title="所选日期范围内暂无训练安排"
              description="可以切换上一周 / 下一周查看，或回到本周查看当前计划。"
            />
          </view>
          <view v-for="group in calendarGroups" :key="group.date" class="calendar-group">
            <view class="calendar-date-row">
              <text class="calendar-date">{{ group.label }}</text>
              <text v-if="group.isToday" class="pill pill-primary ml-8">今天</text>
              <text class="calendar-count">{{ group.sessions.length }} 节</text>
            </view>
            <SessionCard
              v-for="item in group.sessions"
              :key="item.id"
              :session="item"
              :can-checkin="canCheckin(item)"
              @checkin="goCheckin"
            />
          </view>
        </template>
      </view>

      <view class="bottom-actions">
        <button class="btn btn-secondary bottom-btn" @click="goLogs">打卡记录</button>
        <button class="btn btn-secondary bottom-btn bottom-btn--right" @click="goHome">返回首页</button>
      </view>
    </template>
  </view>
</template>

<style scoped>
.page-head {
  align-items: flex-start;
}

.head-refresh {
  flex-shrink: 0;
  margin-left: 16rpx;
  padding: 10rpx 6rpx;
}

.head-refresh .text-link {
  font-size: 27rpx;
  font-weight: 700;
}

.panel-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  margin-top: 12rpx;
}

.panel-action-gap {
  margin-left: 16rpx;
}

.plan-card {
  padding: 30rpx 28rpx;
}

.plan-facts {
  display: flex;
  flex-wrap: wrap;
  margin: 18rpx -10rpx 0;
}

.fact {
  display: flex;
  flex-direction: column;
  width: 50%;
  padding: 10rpx;
}

.fact-label {
  font-size: 22rpx;
  color: #94a3b8;
  line-height: 1.5;
}

.fact-value {
  margin-top: 2rpx;
  font-size: 27rpx;
  font-weight: 700;
  color: #172033;
  line-height: 1.45;
  word-break: break-word;
}

.today-hint {
  margin-top: 18rpx;
  padding: 16rpx 20rpx;
  border-radius: 16rpx;
  background-color: #e6f4f2;
}

.today-hint-text {
  font-size: 25rpx;
  font-weight: 600;
  color: #0f5f59;
  line-height: 1.6;
}

.notices {
  margin-top: 20rpx;
  padding: 18rpx 20rpx;
  border-radius: 16rpx;
  background-color: #f8fafc;
  border: 1rpx solid #eef2f7;
}

.notices-title {
  display: block;
  margin-bottom: 8rpx;
  font-size: 24rpx;
  font-weight: 700;
  color: #475569;
  line-height: 1.5;
}

.notice-item {
  display: flex;
  align-items: flex-start;
  margin-top: 4rpx;
}

.notice-dot {
  flex-shrink: 0;
  margin-right: 8rpx;
  font-size: 24rpx;
  color: #0f766e;
  line-height: 1.7;
}

.notice-text {
  flex: 1;
  min-width: 0;
  font-size: 24rpx;
  color: #475569;
  line-height: 1.7;
  word-break: break-word;
}

.editable-note {
  display: block;
  margin-top: 16rpx;
  font-size: 23rpx;
  color: #94a3b8;
  line-height: 1.65;
}

.block-card {
  padding: 26rpx 28rpx;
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
  justify-content: flex-end;
  margin-top: 16rpx;
}

.section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin: 28rpx 8rpx 16rpx;
}

.calendar-section {
  margin-top: 32rpx;
}

.calendar-head {
  margin-bottom: 16rpx;
  padding: 0 4rpx;
}

.range-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  margin: 12rpx -6rpx 0;
}

.range-btn {
  margin: 6rpx;
  min-height: 64rpx;
  padding: 0 22rpx;
  font-size: 25rpx;
  border-radius: 16rpx;
}

.calendar-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 28rpx 0;
}

.small-spinner {
  width: 28rpx;
  height: 28rpx;
  margin-right: 12rpx;
  border: 4rpx solid #d9e6e4;
  border-top-color: #0f766e;
  border-radius: 50%;
  animation: plan-spin 0.9s linear infinite;
}

@keyframes plan-spin {
  to {
    transform: rotate(360deg);
  }
}

.calendar-group {
  margin-bottom: 18rpx;
}

.calendar-date-row {
  display: flex;
  align-items: center;
  margin-bottom: 10rpx;
  padding: 0 6rpx;
}

.calendar-date {
  font-size: 28rpx;
  font-weight: 700;
  color: #334155;
  line-height: 1.5;
}

.calendar-count {
  margin-left: auto;
  font-size: 23rpx;
  color: #94a3b8;
  line-height: 1.5;
}

.alert-action {
  margin-top: 10rpx;
  font-size: 25rpx;
  font-weight: 700;
  line-height: 1.5;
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
