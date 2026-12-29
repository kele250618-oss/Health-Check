<script setup lang="ts">
import { computed, ref } from 'vue'
import { onPullDownRefresh, onShow } from '@dcloudio/uni-app'
import { getGrowthStatus } from '@/api/growth'
import { getMe } from '@/api/auth'
import StatePanel from '@/components/StatePanel.vue'
import { useLogout } from '@/composables/useLogout'
import { useSessionStore } from '@/stores/session'
import type { GrowthStatusView, MeView } from '@/types/api'
import { formatDateWithWeekday, todayIso } from '@/utils/format'
import { isConsentActive } from '@/utils/labels'
import { ApiError } from '@/utils/request'

const session = useSessionStore()
const { loggingOut, confirmLogout } = useLogout()

const me = ref<MeView | null>(null)
const status = ref<GrowthStatusView | null>(null)
const loading = ref(false)
const statusLoading = ref(false)
const loadError = ref('')
const statusError = ref('')
let inFlight: Promise<void> | null = null

const todayLabel = formatDateWithWeekday(todayIso(), true)

const displayName = computed(() => me.value?.displayName || session.displayName)
const loginName = computed(() => me.value?.login || session.loginName)

/** 功能开关：优先取 status，其次取 /me 返回的 growthEnabled */
const growthEnabled = computed(() => {
  if (status.value) return status.value.enabled
  return session.growthEnabled === true
})

const trainingConsent = computed(() => {
  const list = status.value?.consents || []
  return list.find((item) => item.purpose === 'TRAINING') || null
})

const trainingActive = computed(() => isConsentActive(trainingConsent.value?.status))

const featureNote = computed(() => {
  if (status.value?.featureSwitchNote) return status.value.featureSwitchNote
  return ''
})

const eligibilityNotice = computed(() => {
  const current = status.value
  if (!current || !current.enabled) return ''
  if (current.eligibilityCode && current.eligibilityCode !== 'OK' && current.eligibilityMessage) {
    return current.eligibilityMessage
  }
  return ''
})

interface HomeEntry {
  key: string
  icon: string
  title: string
  desc: string
  badge: string
  action: () => void
}

const entries = computed<HomeEntry[]>(() => {
  const enabled = growthEnabled.value
  const consentKnown = status.value !== null
  const consentBadge = consentKnown && !trainingActive.value ? '需先授权' : ''
  return [
    {
      key: 'consent',
      icon: '授',
      title: '训练授权',
      desc: '查看各用途授权说明；开启“训练计划与打卡”授权后才能打卡',
      badge: enabled && consentKnown && !trainingActive.value ? '待开启' : '',
      action: goConsent,
    },
    {
      key: 'plan',
      icon: '计',
      title: '我的计划 / 日历',
      desc: '查看当前训练计划、今日课次与训练日历，进入打卡',
      badge: !enabled ? '未启用' : consentBadge,
      action: goPlan,
    },
    {
      key: 'logs',
      icon: '记',
      title: '打卡记录',
      desc: '查看最近的打卡结果、训练负荷与系统反馈',
      badge: !enabled ? '未启用' : consentBadge,
      action: goLogs,
    },
    {
      key: 'password',
      icon: '密',
      title: '修改密码',
      desc: '修改登录密码，修改成功后需使用新密码重新登录',
      badge: '',
      action: goPassword,
    },
    {
      key: 'profile',
      icon: '我',
      title: '我的',
      desc: '账号信息、关于与隐私说明',
      badge: '',
      action: goProfile,
    },
  ]
})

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
  return error.message || fallback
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

async function loadStatus(): Promise<void> {
  statusLoading.value = true
  statusError.value = ''
  try {
    const result = await getGrowthStatus()
    status.value = result
    session.setGrowthEnabled(result.enabled)
  } catch (error) {
    if (isRedirectError(error)) return
    if (error instanceof ApiError && error.code === 'GROWTH_DISABLED') {
      status.value = null
      session.setGrowthEnabled(false)
      statusError.value = ''
      return
    }
    statusError.value = errorText(error, '功能与授权状态加载失败')
  } finally {
    statusLoading.value = false
  }
}

async function doLoadAll(showLoading: boolean): Promise<void> {
  if (!guardSession()) return
  if (showLoading) loading.value = true
  loadError.value = ''
  try {
    const meResult = await getMe()
    me.value = meResult
    session.applyMe(meResult)
    if (meResult.mustChangePassword) {
      uni.reLaunch({ url: '/pages/password/index?forced=1' })
      return
    }
  } catch (error) {
    if (!isRedirectError(error)) loadError.value = errorText(error, '账号信息加载失败')
    return
  } finally {
    if (showLoading) loading.value = false
  }
  await loadStatus()
}

function loadAll(showLoading: boolean): Promise<void> {
  if (inFlight) return inFlight
  inFlight = doLoadAll(showLoading).finally(() => {
    inFlight = null
  })
  return inFlight
}

function retryLoad(): void {
  void loadAll(!me.value)
}

function retryStatus(): void {
  void loadStatus()
}

onShow(() => {
  // 首次进入显示加载态；从授权/打卡/我的返回时静默刷新，保持状态最新
  void loadAll(!me.value)
})

onPullDownRefresh(async () => {
  try {
    await loadAll(false)
  } finally {
    uni.stopPullDownRefresh()
  }
})

function goConsent(): void {
  uni.navigateTo({ url: '/pages/consent/index' })
}

function goPlan(): void {
  uni.navigateTo({ url: '/pages/plan/index' })
}

function goLogs(): void {
  uni.navigateTo({ url: '/pages/logs/index' })
}

function goPassword(): void {
  uni.navigateTo({ url: '/pages/password/index' })
}

function goProfile(): void {
  uni.navigateTo({ url: '/pages/profile/index' })
}
</script>

<template>
  <view class="page home-page">
    <StatePanel
      v-if="loading && !me"
      state="loading"
      title="正在加载账号信息…"
      description="请稍候"
    />
    <StatePanel
      v-else-if="loadError && !me"
      state="error"
      title="首页加载失败"
      :description="loadError"
      retry-text="重新加载"
      @retry="retryLoad"
    />

    <template v-else>
      <view v-if="loadError" class="alert alert-error" role="alert">
        <view class="alert-text">
          <text>{{ loadError }}</text>
          <view class="alert-action" role="button" @click="retryLoad">
            <text>点击重试</text>
          </view>
        </view>
      </view>

      <view class="home-head">
        <view class="home-head-main">
          <text class="home-greeting">你好，{{ displayName }}</text>
          <text class="home-account">账号：{{ loginName }} · 校内学生</text>
          <text class="home-date">{{ todayLabel }}</text>
        </view>
        <view class="profile-shortcut" role="button" hover-class="shortcut--hover" @click="goProfile">
          <text class="profile-shortcut-text">我的</text>
          <text class="profile-shortcut-arrow">›</text>
        </view>
      </view>

      <!-- 功能开关与训练授权状态 -->
      <view class="card status-card">
        <view class="row-between">
          <text class="section-title">综合提升平台</text>
          <text class="pill" :class="growthEnabled ? 'pill-success' : 'pill-neutral'">
            {{ growthEnabled ? '已启用' : '未启用' }}
          </text>
        </view>

        <view v-if="!growthEnabled" class="alert alert-warn mt-16 mb-0">
          <view class="alert-text">
            <text class="alert-title">综合提升平台未启用</text>
            <text>当前服务端已关闭训练计划与打卡功能，暂不能查看计划或提交打卡；如需开启请联系任课教师或管理员。</text>
          </view>
        </view>

        <template v-else>
          <text v-if="featureNote" class="section-desc mt-8">{{ featureNote }}</text>

          <view v-if="statusLoading && !status" class="status-loading">
            <view class="small-spinner" aria-hidden="true"></view>
            <text class="muted small">正在加载授权状态…</text>
          </view>

          <view v-else-if="statusError && !status" class="alert alert-error mt-16 mb-0" role="alert">
            <view class="alert-text">
              <text>{{ statusError }}</text>
              <view class="alert-action" role="button" @click="retryStatus">
                <text>重新加载授权状态</text>
              </view>
            </view>
          </view>

          <template v-else>
            <view class="consent-row mt-16">
              <view class="grow">
                <text class="consent-title">训练计划与打卡授权</text>
                <text class="consent-desc">用于查看训练计划、记录打卡与训练反馈</text>
              </view>
              <text class="pill consent-pill" :class="trainingActive ? 'pill-success' : 'pill-warn'">
                {{ trainingActive ? '已开启' : '未开启' }}
              </text>
            </view>

            <view v-if="status && !trainingActive" class="alert alert-warn mt-16 mb-0">
              <view class="alert-text">
                <text>完成训练打卡需要先开启“训练计划与打卡”授权</text>
                <view class="alert-action" role="button" @click="goConsent">
                  <text>去开启授权 ›</text>
                </view>
              </view>
            </view>

            <view v-if="eligibilityNotice" class="alert alert-info mt-16 mb-0">
              <text class="alert-text">{{ eligibilityNotice }}</text>
            </view>

            <view v-if="statusError && status" class="retry-row" role="button" @click="retryStatus">
              <text class="text-link small">授权状态刷新失败，点击重试</text>
            </view>
          </template>
        </template>
      </view>

      <!-- 功能入口 -->
      <view class="card entries-card">
        <view class="row-between entries-head">
          <text class="section-title">常用功能</text>
          <text class="muted small">训练打卡与账号</text>
        </view>
        <view class="entry-list">
          <view
            v-for="entry in entries"
            :key="entry.key"
            class="entry"
            role="button"
            hover-class="entry--hover"
            hover-stay-time="60"
            :aria-label="entry.title"
            @click="entry.action()"
          >
            <view class="entry-icon">
              <text class="entry-icon-text">{{ entry.icon }}</text>
            </view>
            <view class="entry-body">
              <view class="row row-wrap">
                <text class="entry-title">{{ entry.title }}</text>
                <text
                  v-if="entry.badge"
                  class="pill ml-12"
                  :class="entry.badge === '未启用' ? 'pill-neutral' : 'pill-warn'"
                  >{{ entry.badge }}</text
                >
              </view>
              <text class="entry-desc">{{ entry.desc }}</text>
            </view>
            <text class="entry-arrow">›</text>
          </view>
        </view>
      </view>

      <button
        class="btn btn-danger btn-block logout-btn"
        :class="{ 'is-disabled': loggingOut }"
        :disabled="loggingOut"
        @click="confirmLogout"
      >
        {{ loggingOut ? '正在退出…' : '退出登录' }}
      </button>

      <text class="home-footnote"
        >训练打卡仅用于校内体质健康促进；如训练中出现明显不适，请立即停止并联系老师或就医；本系统不替代医疗诊断。</text
      >
    </template>
  </view>
</template>

<style scoped>
.home-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 4rpx 8rpx 28rpx;
}

.home-head-main {
  flex: 1;
  min-width: 0;
}

.home-greeting {
  display: block;
  font-size: 46rpx;
  font-weight: 800;
  color: #0f172a;
  line-height: 1.35;
  word-break: break-word;
}

.home-account {
  display: block;
  margin-top: 10rpx;
  font-size: 26rpx;
  color: #475569;
  line-height: 1.55;
}

.home-date {
  display: block;
  margin-top: 4rpx;
  font-size: 23rpx;
  color: #94a3b8;
  line-height: 1.55;
}

.profile-shortcut {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  margin-left: 16rpx;
  padding: 14rpx 22rpx;
  border: 2rpx solid #dbe4ee;
  border-radius: 999rpx;
  background-color: #ffffff;
}

.shortcut--hover {
  background-color: #f1f5f9;
}

.profile-shortcut-text {
  font-size: 26rpx;
  font-weight: 700;
  color: #0f5f59;
  line-height: 1.4;
}

.profile-shortcut-arrow {
  margin-left: 6rpx;
  font-size: 30rpx;
  color: #0f5f59;
  line-height: 1;
}

.status-card {
  margin-bottom: 24rpx;
}

.consent-row {
  display: flex;
  align-items: center;
  padding: 20rpx;
  background-color: #f8fafc;
  border: 1rpx solid #eef2f7;
  border-radius: 18rpx;
}

.consent-title {
  display: block;
  font-size: 27rpx;
  font-weight: 700;
  color: #172033;
  line-height: 1.5;
}

.consent-desc {
  display: block;
  margin-top: 4rpx;
  font-size: 23rpx;
  color: #64748b;
  line-height: 1.55;
}

.consent-pill {
  flex-shrink: 0;
  margin-left: 16rpx;
}

.status-loading {
  display: flex;
  align-items: center;
  margin-top: 20rpx;
  padding: 8rpx 0;
}

.small-spinner {
  width: 28rpx;
  height: 28rpx;
  margin-right: 12rpx;
  border: 4rpx solid #d9e6e4;
  border-top-color: #0f766e;
  border-radius: 50%;
  animation: home-spin 0.9s linear infinite;
}

@keyframes home-spin {
  to {
    transform: rotate(360deg);
  }
}

.alert-action {
  margin-top: 10rpx;
  font-size: 25rpx;
  font-weight: 700;
  line-height: 1.5;
}

.retry-row {
  margin-top: 16rpx;
  padding: 4rpx 0;
}

.entries-card {
  padding: 28rpx 28rpx 8rpx;
}

.entries-head {
  margin-bottom: 4rpx;
}

.entry-list {
  margin-top: 4rpx;
}

.entry {
  display: flex;
  align-items: center;
  padding: 24rpx 0;
  border-bottom: 1rpx solid #eef2f7;
}

.entry:last-child {
  border-bottom: 0;
}

.entry--hover {
  background-color: #f8fafc;
}

.entry-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 76rpx;
  height: 76rpx;
  margin-right: 20rpx;
  border-radius: 22rpx;
  background-color: #e6f4f2;
}

.entry-icon-text {
  font-size: 32rpx;
  font-weight: 700;
  color: #0f5f59;
  line-height: 1;
}

.entry-body {
  flex: 1;
  min-width: 0;
}

.entry-title {
  font-size: 29rpx;
  font-weight: 700;
  color: #172033;
  line-height: 1.5;
}

.entry-desc {
  display: block;
  margin-top: 4rpx;
  font-size: 23rpx;
  color: #64748b;
  line-height: 1.55;
}

.entry-arrow {
  flex-shrink: 0;
  margin-left: 12rpx;
  font-size: 38rpx;
  color: #cbd5e1;
  line-height: 1;
}

.logout-btn {
  margin-top: 8rpx;
}

.home-footnote {
  display: block;
  margin-top: 24rpx;
  padding: 0 16rpx;
  font-size: 22rpx;
  color: #94a3b8;
  line-height: 1.7;
  text-align: center;
}
</style>
