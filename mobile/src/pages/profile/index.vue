<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getMe } from '@/api/auth'
import StatePanel from '@/components/StatePanel.vue'
import { useLogout } from '@/composables/useLogout'
import { useSessionStore } from '@/stores/session'
import type { MeView } from '@/types/api'
import { ApiError } from '@/utils/request'

const APP_VERSION = '1.0.0'

const session = useSessionStore()
const { loggingOut, confirmLogout } = useLogout()

const me = ref<MeView | null>(null)
const loading = ref(false)
const loadError = ref('')
let inFlight: Promise<void> | null = null

const growthEnabled = computed(() => {
  if (me.value) return me.value.growthEnabled
  return session.growthEnabled === true
})

const roleText = computed(() => {
  if (me.value?.role === 'STUDENT') return '校内学生'
  return '校内学生'
})

const avatarText = computed(() => {
  const name = me.value?.displayName || session.displayName || '学'
  const chars = Array.from(name.trim())
  return chars.length > 0 ? chars[0] : '学'
})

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

function isRedirectError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false
  return (
    error.status === 401 ||
    error.code === 'SESSION_EXPIRED' ||
    error.code === 'PASSWORD_CHANGE_REQUIRED' ||
    error.code === 'CONSENT_REQUIRED'
  )
}

function errorText(error: unknown): string {
  if (!(error instanceof ApiError)) return '账号信息加载失败，请稍后重试'
  if (error.code === 'NETWORK_ERROR') return '网络连接失败，请稍后重试'
  return error.message || '账号信息加载失败，请稍后重试'
}

async function doLoad(showLoading: boolean): Promise<void> {
  if (!guardSession()) return
  if (showLoading) loading.value = true
  loadError.value = ''
  try {
    const result = await getMe()
    me.value = result
    session.applyMe(result)
    if (result.mustChangePassword) {
      uni.reLaunch({ url: '/pages/password/index?forced=1' })
    }
  } catch (error) {
    if (!isRedirectError(error)) loadError.value = errorText(error)
  } finally {
    if (showLoading) loading.value = false
  }
}

function load(showLoading: boolean): Promise<void> {
  if (inFlight) return inFlight
  inFlight = doLoad(showLoading).finally(() => {
    inFlight = null
  })
  return inFlight
}

onShow(() => {
  void load(!me.value)
})

function retry(): void {
  void load(true)
}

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

function goHome(): void {
  uni.reLaunch({ url: '/pages/home/index' })
}
</script>

<template>
  <view class="page profile-page">
    <view class="page-head">
      <text class="page-title">我的</text>
      <text class="page-subtitle">账号信息、密码与隐私说明；本页不提供训练计划调整或医疗相关建议。</text>
    </view>

    <!-- 账号信息 -->
    <view v-if="loading && !me" class="card">
      <StatePanel state="loading" title="正在加载账号信息…" description="请稍候" />
    </view>
    <view v-else-if="loadError && !me" class="card">
      <StatePanel
        state="error"
        title="账号信息加载失败"
        :description="loadError"
        retry-text="重新加载"
        @retry="retry"
      />
    </view>
    <template v-else>
      <view v-if="loadError" class="alert alert-error" role="alert">
        <view class="alert-text">
          <text>{{ loadError }}</text>
          <view class="alert-action" role="button" @click="retry"><text>点击重试</text></view>
        </view>
      </view>

      <view v-if="me" class="card account-card">
        <view class="account-top">
          <view class="avatar" aria-hidden="true">
            <text class="avatar-text">{{ avatarText }}</text>
          </view>
          <view class="grow">
            <text class="account-name">{{ me.displayName }}</text>
            <text class="account-login">账号：{{ me.login }}</text>
            <view class="account-tags">
              <text class="pill pill-primary">{{ roleText }}</text>
              <text class="pill ml-8" :class="growthEnabled ? 'pill-success' : 'pill-neutral'">
                综合提升平台{{ growthEnabled ? '已启用' : '未启用' }}
              </text>
            </view>
          </view>
        </view>

        <view class="divider"></view>

        <view class="info-row">
          <text class="info-label">登录账号</text>
          <text class="info-value">{{ me.login }}</text>
        </view>
        <view class="info-row">
          <text class="info-label">账号身份</text>
          <text class="info-value">{{ roleText }}（仅可使用训练计划与打卡）</text>
        </view>
        <view class="info-row">
          <text class="info-label">综合提升平台</text>
          <text class="info-value">{{ growthEnabled ? '已启用，可查看计划并打卡' : '未启用，训练计划与打卡暂不可用' }}</text>
        </view>
        <view class="info-row">
          <text class="info-label">密码状态</text>
          <text class="info-value">{{ me.mustChangePassword ? '需先修改密码' : '正常' }}</text>
        </view>

        <view v-if="!growthEnabled" class="alert alert-warn mt-16 mb-0">
          <text class="alert-text">综合提升平台当前未启用，训练计划与打卡暂不可用；如需开启请联系任课教师或管理员。</text>
        </view>
      </view>
    </template>

    <!-- 快捷入口 -->
    <view class="card entries-card">
      <view class="entries-head">
        <text class="section-title">账号与训练</text>
      </view>
      <view class="entry-list">
        <view class="entry" role="button" hover-class="entry--hover" hover-stay-time="60" @click="goConsent">
          <view class="entry-icon"><text class="entry-icon-text">授</text></view>
          <view class="entry-body">
            <text class="entry-title">训练授权</text>
            <text class="entry-desc">管理各用途授权；训练打卡需开启“训练计划与打卡”授权</text>
          </view>
          <text class="entry-arrow">›</text>
        </view>
        <view class="entry" role="button" hover-class="entry--hover" hover-stay-time="60" @click="goPlan">
          <view class="entry-icon"><text class="entry-icon-text">计</text></view>
          <view class="entry-body">
            <text class="entry-title">我的计划 / 日历</text>
            <text class="entry-desc">查看当前训练计划与训练日历</text>
          </view>
          <text class="entry-arrow">›</text>
        </view>
        <view class="entry" role="button" hover-class="entry--hover" hover-stay-time="60" @click="goLogs">
          <view class="entry-icon"><text class="entry-icon-text">记</text></view>
          <view class="entry-body">
            <text class="entry-title">打卡记录</text>
            <text class="entry-desc">查看最近打卡结果与系统反馈</text>
          </view>
          <text class="entry-arrow">›</text>
        </view>
        <view class="entry" role="button" hover-class="entry--hover" hover-stay-time="60" @click="goPassword">
          <view class="entry-icon"><text class="entry-icon-text">密</text></view>
          <view class="entry-body">
            <text class="entry-title">修改密码</text>
            <text class="entry-desc">修改登录密码，修改成功后需使用新密码重新登录</text>
          </view>
          <text class="entry-arrow">›</text>
        </view>
      </view>
    </view>

    <!-- 退出登录 -->
    <button
      class="btn btn-danger btn-block logout-btn"
      :class="{ 'is-disabled': loggingOut }"
      :disabled="loggingOut"
      @click="confirmLogout"
    >
      {{ loggingOut ? '正在退出…' : '退出登录' }}
    </button>
    <text class="logout-note">退出时会调用服务端接口撤销当前设备的登录状态，并清除本机保存的登录令牌。</text>

    <!-- 关于与隐私说明占位 -->
    <view class="card about-card">
      <text class="section-title">关于本小程序</text>
      <text class="about-app-name">体质健康打卡 · 学生移动端</text>
      <text class="about-version">版本 {{ APP_VERSION }}（APP-01 一期）</text>
      <text class="section-desc about-text"
        >用于校内学生查看训练计划、完成训练打卡并查看系统反馈；训练计划、课次与打卡记录与 PC 端共用同一套数据，本小程序不维护独立打卡库，也不提供普通用户注册或公开内容。</text
      >
      <text class="section-desc about-text"
        >本小程序是《基于大模型的体质健康测试系统设计与实现》的移动端配套入口，仅用于校内体质健康促进场景。</text
      >
    </view>

    <view class="card privacy-card">
      <text class="section-title">隐私说明（占位）</text>
      <text class="section-desc privacy-text"
        >1. 本机仅保存登录令牌（Access Token / Refresh Token）、必要的用户摘要与随机生成的设备标识，用于保持登录与设备维度退出；不保存账号密码或临时密码。</text
      >
      <text class="section-desc privacy-text"
        >2. 训练授权按用途分别管理，开启或撤回以你本人在“训练授权”页的操作为准；训练计划与打卡数据由校内系统统一存储，仅本人与授权教师可见。</text
      >
      <text class="section-desc privacy-text"
        >3. 不采集通讯录、相册、麦克风等与训练打卡无关的信息；不接入广告、支付、社区或排行功能。</text
      >
      <text class="section-desc privacy-text"
        >4. 本小程序不提供医疗诊断、减重目标或补剂建议；如训练中出现明显不适，请立即停止并联系老师或就医。完整隐私政策以学校正式发布版本为准。</text
      >
    </view>

    <button class="btn btn-secondary btn-block home-btn" @click="goHome">返回首页</button>
    <text class="profile-footnote">基于大模型的体质健康测试系统 · 学生移动端</text>
  </view>
</template>

<style scoped>
.alert-action {
  margin-top: 10rpx;
  font-size: 25rpx;
  font-weight: 700;
  line-height: 1.5;
}

.account-card {
  padding: 30rpx 28rpx;
}

.account-top {
  display: flex;
  align-items: center;
}

.avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 108rpx;
  height: 108rpx;
  margin-right: 24rpx;
  border-radius: 32rpx;
  background: linear-gradient(145deg, #0f766e 0%, #14b8a6 100%);
  box-shadow: 0 12rpx 28rpx rgba(15, 118, 110, 0.24);
}

.avatar-text {
  font-size: 48rpx;
  font-weight: 800;
  color: #ffffff;
  line-height: 1;
}

.account-name {
  display: block;
  font-size: 36rpx;
  font-weight: 700;
  color: #0f172a;
  line-height: 1.4;
  word-break: break-word;
}

.account-login {
  display: block;
  margin-top: 6rpx;
  font-size: 25rpx;
  color: #64748b;
  line-height: 1.55;
  word-break: break-all;
}

.account-tags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  margin-top: 12rpx;
}

.info-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 12rpx 0;
}

.info-label {
  flex-shrink: 0;
  width: 190rpx;
  font-size: 25rpx;
  color: #64748b;
  line-height: 1.65;
}

.info-value {
  flex: 1;
  min-width: 0;
  font-size: 26rpx;
  font-weight: 600;
  color: #172033;
  line-height: 1.65;
  text-align: right;
  word-break: break-word;
}

.entries-card {
  padding: 28rpx 28rpx 8rpx;
}

.entries-head {
  margin-bottom: 4rpx;
}

.entry {
  display: flex;
  align-items: center;
  padding: 22rpx 0;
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
  width: 72rpx;
  height: 72rpx;
  margin-right: 20rpx;
  border-radius: 20rpx;
  background-color: #e6f4f2;
}

.entry-icon-text {
  font-size: 30rpx;
  font-weight: 700;
  color: #0f5f59;
  line-height: 1;
}

.entry-body {
  flex: 1;
  min-width: 0;
}

.entry-title {
  display: block;
  font-size: 28rpx;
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

.logout-note {
  display: block;
  margin: 14rpx 8rpx 28rpx;
  font-size: 23rpx;
  color: #94a3b8;
  line-height: 1.65;
}

.about-card,
.privacy-card {
  padding: 30rpx 28rpx;
}

.about-app-name {
  display: block;
  margin-top: 16rpx;
  font-size: 30rpx;
  font-weight: 700;
  color: #0f5f59;
  line-height: 1.5;
}

.about-version {
  display: block;
  margin-top: 4rpx;
  font-size: 23rpx;
  color: #94a3b8;
  line-height: 1.55;
}

.about-text {
  margin-top: 14rpx;
}

.privacy-text {
  margin-top: 14rpx;
}

.privacy-text:first-of-type {
  margin-top: 16rpx;
}

.home-btn {
  margin-top: 8rpx;
}

.profile-footnote {
  display: block;
  margin-top: 24rpx;
  font-size: 22rpx;
  color: #94a3b8;
  line-height: 1.7;
  text-align: center;
}
</style>
