<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getGrowthConsents, getGrowthStatus, grantConsent, withdrawConsent } from '@/api/growth'
import StatePanel from '@/components/StatePanel.vue'
import { useSessionStore } from '@/stores/session'
import type { ConsentView, GrowthStatusView } from '@/types/api'
import { formatDateTime } from '@/utils/format'
import { isConsentActive, purposeLabel } from '@/utils/labels'
import { ApiError } from '@/utils/request'

const session = useSessionStore()

const status = ref<GrowthStatusView | null>(null)
const consents = ref<ConsentView[]>([])
const loading = ref(false)
const loadError = ref('')
const actionError = ref('')
const acting = ref('')
let inFlight: Promise<void> | null = null

const enabled = computed(() => status.value?.enabled === true)

const trainingConsent = computed(
  () => consents.value.find((item) => item.purpose === 'TRAINING') || null,
)
const trainingActive = computed(() => isConsentActive(trainingConsent.value?.status))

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

async function doLoad(): Promise<void> {
  if (!guardSession()) return
  const showLoading = !status.value
  if (showLoading) loading.value = true
  loadError.value = ''
  actionError.value = ''
  try {
    const statusResult = await getGrowthStatus()
    status.value = statusResult
    session.setGrowthEnabled(statusResult.enabled)
    consents.value = statusResult.consents || []
    if (statusResult.enabled) {
      try {
        // 以 /consents 的最新结果为准；失败时保留 /status 中的授权列表
        consents.value = await getGrowthConsents()
      } catch (error) {
        if (isRedirectError(error)) return
        if (error instanceof ApiError && error.code === 'GROWTH_DISABLED') {
          // 状态在两次请求之间被关闭：按未启用展示
          status.value = { ...statusResult, enabled: false }
          session.setGrowthEnabled(false)
        }
      }
    }
  } catch (error) {
    if (!isRedirectError(error)) loadError.value = errorText(error, '授权信息加载失败')
  } finally {
    if (showLoading) loading.value = false
  }
}

function load(): Promise<void> {
  if (inFlight) return inFlight
  inFlight = doLoad().finally(() => {
    inFlight = null
  })
  return inFlight
}

onShow(() => {
  void load()
})

function applyUpdated(updated: ConsentView): void {
  const index = consents.value.findIndex((item) => item.purpose === updated.purpose)
  if (index >= 0) {
    const next = consents.value.slice()
    next.splice(index, 1, updated)
    consents.value = next
  } else {
    consents.value = [...consents.value, updated]
  }
}

function statusPillClass(item: ConsentView): string {
  if (isConsentActive(item.status)) return 'pill-success'
  if (item.status === 'WITHDRAWN') return 'pill-warn'
  return 'pill-neutral'
}

function statusText(item: ConsentView): string {
  if (isConsentActive(item.status)) return item.statusLabel || '已授权'
  if (item.status === 'WITHDRAWN') return item.statusLabel || '已撤回'
  return item.statusLabel || '未授权'
}

function grantLabel(item: ConsentView): string {
  if (acting.value === item.purpose) return '开启中…'
  if (item.status === 'WITHDRAWN') return '重新开启'
  return '同意并开启'
}

function withdrawLabel(item: ConsentView): string {
  if (acting.value === item.purpose) return '撤回中…'
  return '撤回授权'
}

function timeLine(item: ConsentView): string {
  const parts: string[] = []
  if (item.version) parts.push(`授权版本 ${item.version}`)
  if (item.grantedAt) parts.push(`最近授权：${formatDateTime(item.grantedAt)}`)
  if (item.withdrawnAt) parts.push(`最近撤回：${formatDateTime(item.withdrawnAt)}`)
  return parts.join(' · ')
}

async function handleGrant(item: ConsentView): Promise<void> {
  if (!enabled.value || acting.value) return
  actionError.value = ''
  acting.value = item.purpose
  try {
    const updated = await grantConsent(item.purpose, item.version || 'v1')
    applyUpdated(updated)
    uni.showToast({
      title:
        item.purpose === 'TRAINING' ? '已开启“训练计划与打卡”授权' : `已开启“${purposeLabel(item.purpose, item.label)}”授权`,
      icon: 'none',
      duration: 2000,
    })
  } catch (error) {
    if (!isRedirectError(error)) actionError.value = errorText(error, '开启授权失败，请稍后重试')
  } finally {
    acting.value = ''
  }
}

function handleWithdraw(item: ConsentView): void {
  if (!enabled.value || acting.value) return
  const isTraining = item.purpose === 'TRAINING'
  const name = purposeLabel(item.purpose, item.label)
  uni.showModal({
    title: isTraining ? '撤回训练授权' : `撤回“${name}”授权`,
    content: isTraining
      ? '撤回后，训练计划将按系统规则停止执行（已生成的计划会被冻结），暂不能查看计划或提交打卡；可随时重新开启。确认撤回？'
      : '撤回后，与该用途相关的功能将不可用；可随时重新开启。确认撤回？',
    confirmText: '确认撤回',
    cancelText: '暂不撤回',
    confirmColor: '#b91c1c',
    success: (result) => {
      if (result.confirm) void doWithdraw(item)
    },
  })
}

async function doWithdraw(item: ConsentView): Promise<void> {
  if (acting.value) return
  actionError.value = ''
  acting.value = item.purpose
  try {
    const updated = await withdrawConsent(item.purpose)
    applyUpdated(updated)
    uni.showToast({
      title: item.purpose === 'TRAINING' ? '已撤回训练授权' : `已撤回“${purposeLabel(item.purpose, item.label)}”授权`,
      icon: 'none',
      duration: 2000,
    })
  } catch (error) {
    if (!isRedirectError(error)) actionError.value = errorText(error, '撤回授权失败，请稍后重试')
  } finally {
    acting.value = ''
  }
}

function goPlan(): void {
  uni.navigateTo({ url: '/pages/plan/index' })
}

function goHome(): void {
  uni.reLaunch({ url: '/pages/home/index' })
}

function retry(): void {
  void load()
}
</script>

<template>
  <view class="page consent-page">
    <view class="page-head">
      <text class="page-title">训练授权</text>
      <text class="page-subtitle"
        >查看并管理各用途的数据使用授权。开启“训练计划与打卡”授权后，才能查看训练计划并提交打卡；可随时撤回。</text
      >
    </view>

    <StatePanel
      v-if="loading && !status"
      state="loading"
      title="正在加载授权信息…"
      description="请稍候"
    />
    <StatePanel
      v-else-if="loadError && !status"
      state="error"
      title="授权信息加载失败"
      :description="loadError"
      retry-text="重新加载"
      @retry="retry"
    />

    <template v-else>
      <view v-if="loadError" class="alert alert-error" role="alert">
        <view class="alert-text">
          <text>{{ loadError }}</text>
          <view class="alert-action" role="button" @click="retry"><text>点击重试</text></view>
        </view>
      </view>

      <view v-if="status && !enabled" class="alert alert-warn">
        <view class="alert-text">
          <text class="alert-title">综合提升平台未启用</text>
          <text>当前服务端已关闭综合提升平台，授权开启与撤回暂不可用；下方仍展示各用途说明与当前授权状态。</text>
        </view>
      </view>

      <template v-else-if="enabled">
        <view v-if="!trainingActive" class="alert alert-warn">
          <view class="alert-text">
            <text class="alert-title">尚未开启训练授权</text>
            <text>完成训练打卡需要先开启“训练计划与打卡”授权</text>
          </view>
        </view>

        <view v-else class="alert alert-success">
          <view class="alert-text">
            <text class="alert-title">训练计划与打卡授权已开启</text>
            <text>可以查看当前训练计划、训练日历并提交打卡。撤回授权后计划将按系统规则停止执行。</text>
            <view class="alert-action" role="button" @click="goPlan"><text>查看我的计划 / 日历 ›</text></view>
          </view>
        </view>
      </template>

      <view v-if="actionError" class="alert alert-error" role="alert">
        <text class="alert-text">{{ actionError }}</text>
      </view>

      <view
        v-for="item in consents"
        :key="item.purpose"
        class="card consent-card"
        :class="{ 'consent-card--training': item.purpose === 'TRAINING' }"
      >
        <view class="consent-head">
          <view class="consent-title-wrap">
            <text class="consent-title">{{ purposeLabel(item.purpose, item.label) }}</text>
            <text
              v-if="item.purpose === 'TRAINING'"
              class="pill pill-primary consent-tag"
              >打卡必需</text
            >
          </view>
          <text class="pill" :class="statusPillClass(item)">{{ statusText(item) }}</text>
        </view>

        <text class="consent-desc">{{ item.description }}</text>
        <text v-if="timeLine(item)" class="consent-meta">{{ timeLine(item) }}</text>

        <view class="consent-actions">
          <template v-if="enabled">
            <button
              v-if="isConsentActive(item.status)"
              class="btn btn-danger btn-small btn-inline"
              :class="{ 'is-disabled': acting === item.purpose }"
              :disabled="acting !== ''"
              @click="handleWithdraw(item)"
            >
              {{ withdrawLabel(item) }}
            </button>
            <button
              v-else
              class="btn btn-primary btn-small btn-inline"
              :class="{ 'is-disabled': acting === item.purpose }"
              :disabled="acting !== ''"
              @click="handleGrant(item)"
            >
              {{ grantLabel(item) }}
            </button>
          </template>
          <template v-else>
            <button class="btn btn-secondary btn-small btn-inline" disabled>平台未启用</button>
          </template>
        </view>
      </view>

      <view v-if="!loading && !loadError && consents.length === 0" class="card">
        <StatePanel
          state="empty"
          title="暂无授权项"
          description="未能获取到授权用途列表，请稍后重试。"
          retry-text="重新加载"
          @retry="retry"
        />
      </view>

      <view class="card card--flat consent-note-card">
        <text class="section-title">授权说明</text>
        <text class="section-desc"
          >授权按用途分别管理，你可以只开启需要的用途。撤回“训练计划与打卡”授权后，已生成的训练计划将按系统规则冻结，暂不能查看计划或打卡；重新开启授权后可继续使用。操作会记录在系统审计日志中。</text
        >
        <text class="section-desc consent-safety">训练计划与反馈仅用于校内体质健康促进，不替代医疗诊断。</text>
      </view>

      <button class="btn btn-secondary btn-block consent-back" @click="goHome">返回首页</button>
    </template>
  </view>
</template>

<style scoped>
.consent-card {
  padding: 28rpx;
  margin-bottom: 20rpx;
}

.consent-card--training {
  border-color: #b7e3de;
  background-color: #fbfefd;
}

.consent-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}

.consent-title-wrap {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  flex: 1;
  min-width: 0;
  margin-right: 12rpx;
}

.consent-title {
  font-size: 31rpx;
  font-weight: 700;
  color: #172033;
  line-height: 1.45;
  word-break: break-word;
}

.consent-tag {
  margin-left: 10rpx;
}

.consent-desc {
  display: block;
  margin-top: 12rpx;
  font-size: 25rpx;
  color: #475569;
  line-height: 1.7;
  word-break: break-word;
}

.consent-meta {
  display: block;
  margin-top: 12rpx;
  font-size: 22rpx;
  color: #94a3b8;
  line-height: 1.6;
  word-break: break-word;
}

.consent-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  margin-top: 20rpx;
  padding-top: 18rpx;
  border-top: 1rpx solid #eef2f7;
}

.alert-action {
  margin-top: 10rpx;
  font-size: 25rpx;
  font-weight: 700;
  line-height: 1.5;
}

.consent-note-card {
  margin-top: 8rpx;
}

.consent-safety {
  margin-top: 12rpx;
}

.consent-back {
  margin-top: 8rpx;
}
</style>
