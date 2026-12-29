<script setup lang="ts">
import { reactive, ref } from 'vue'
import { onBackPress, onLoad, onShow } from '@dcloudio/uni-app'
import { changeMyPassword } from '@/api/auth'
import { useSessionStore } from '@/stores/session'
import { ApiError } from '@/utils/request'

const session = useSessionStore()

const form = reactive({
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
})

const fieldErrors = reactive({
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
})

const pageError = ref('')
const forced = ref(false)
const submitting = ref(false)
const changed = ref(false)
let redirectTimer: ReturnType<typeof setTimeout> | null = null

onLoad((options) => {
  const forcedParam = options?.forced
  if (forcedParam === '1' || forcedParam === 'true' || forcedParam === 1 || forcedParam === true) {
    forced.value = true
  }
})

onShow(() => {
  // 强制改密页与“我的-修改密码”共用：必须先有登录会话
  if (!session.isAuthenticated) {
    if (!changed.value) uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  if (session.mustChangePassword) forced.value = true
})

// 强制改密期间禁止通过系统返回键/浏览器后退离开（非强制模式保持正常返回）
onBackPress(() => {
  if (forced.value && !changed.value) {
    uni.showToast({ title: '请先修改密码后再继续使用', icon: 'none' })
    return true
  }
  return false
})

function goBack(): void {
  if (forced.value) return
  const pages = getCurrentPages()
  if (pages.length > 1) {
    uni.navigateBack()
  } else {
    uni.reLaunch({ url: '/pages/home/index' })
  }
}

function clearFieldError(field: 'currentPassword' | 'newPassword' | 'confirmPassword'): void {
  if (fieldErrors[field]) fieldErrors[field] = ''
  if (pageError.value) pageError.value = ''
}

function clearAllErrors(): void {
  fieldErrors.currentPassword = ''
  fieldErrors.newPassword = ''
  fieldErrors.confirmPassword = ''
  pageError.value = ''
}

function validate(): boolean {
  clearAllErrors()
  const current = form.currentPassword
  const next = form.newPassword
  const confirm = form.confirmPassword
  let ok = true
  if (!current) {
    fieldErrors.currentPassword = '请输入原密码'
    ok = false
  }
  if (!next) {
    fieldErrors.newPassword = '请输入新密码'
    ok = false
  } else if (next.length < 8 || next.length > 72) {
    fieldErrors.newPassword = '新密码长度需为 8～72 位'
    ok = false
  } else if (current && next === current) {
    fieldErrors.newPassword = '新密码不能与原密码相同'
    ok = false
  }
  if (!confirm) {
    fieldErrors.confirmPassword = '请再次输入新密码'
    ok = false
  } else if (next && confirm !== next) {
    fieldErrors.confirmPassword = '两次输入的新密码不一致'
    ok = false
  }
  return ok
}

function applyError(error: unknown): void {
  clearAllErrors()
  if (!(error instanceof ApiError)) {
    pageError.value = '修改密码失败，请稍后重试'
    return
  }
  if (error.code === 'INVALID_CURRENT_PASSWORD') {
    fieldErrors.currentPassword = error.fieldErrors[0]?.message || '原密码不正确，请重新输入'
    return
  }
  if (error.code === 'PASSWORD_UNCHANGED') {
    fieldErrors.newPassword = '新密码不能与原密码相同'
    return
  }
  if (error.code === 'VALIDATION_ERROR') {
    let mapped = false
    for (const item of error.fieldErrors) {
      if (item.field === 'currentPassword') {
        fieldErrors.currentPassword = item.message
        mapped = true
      } else if (item.field === 'newPassword') {
        fieldErrors.newPassword = item.message
        mapped = true
      } else if (item.field === 'confirmPassword') {
        fieldErrors.confirmPassword = item.message
        mapped = true
      }
    }
    if (!mapped) pageError.value = error.message || '请检查填写内容是否符合要求'
    return
  }
  if (error.code === 'NETWORK_ERROR') {
    pageError.value = '网络连接失败，请稍后重试'
    return
  }
  if (error.status === 401) {
    pageError.value = '登录已失效，请重新登录'
    return
  }
  pageError.value = error.message || '修改密码失败，请稍后重试'
}

function backToLogin(): void {
  if (redirectTimer) {
    clearTimeout(redirectTimer)
    redirectTimer = null
  }
  uni.reLaunch({ url: '/pages/login/index' })
}

async function handleSubmit(): Promise<void> {
  if (submitting.value || changed.value) return
  if (!validate()) return
  submitting.value = true
  try {
    await changeMyPassword({
      currentPassword: form.currentPassword,
      newPassword: form.newPassword,
      confirmPassword: form.confirmPassword,
    })
    // 后端改密成功后会撤销全部 Refresh Token；这里清理本地会话并回登录页，要求用新密码重新登录。
    session.clearSession()
    changed.value = true
    uni.showToast({ title: '密码已修改，请使用新密码重新登录', icon: 'none', duration: 2200 })
    redirectTimer = setTimeout(() => {
      uni.reLaunch({ url: '/pages/login/index' })
    }, 1200)
  } catch (error) {
    applyError(error)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <view class="page password-page">
    <view v-if="!forced" class="back-link" role="button" @click="goBack">
      <text>‹ 返回</text>
    </view>

    <view class="page-head">
      <text class="page-title">{{ forced ? '修改初始密码' : '修改密码' }}</text>
      <text class="page-subtitle">{{
        forced
          ? '当前账号使用临时密码或首次登录，请先修改密码后再使用训练计划与打卡。'
          : '修改成功后当前登录会失效，请使用新密码重新登录。'
      }}</text>
    </view>

    <view v-if="forced && !changed" class="alert alert-warn">
      <text class="alert-text">为保障账号安全，修改密码前暂不能查看计划或提交打卡；修改成功后将返回登录页。</text>
    </view>

    <view v-if="changed" class="card success-card">
      <view class="success-mark" aria-hidden="true"><text class="success-mark-char">✓</text></view>
      <text class="success-title">密码已修改</text>
      <text class="success-desc">请使用新密码重新登录，正在返回登录页…</text>
      <button class="btn btn-primary btn-block success-btn" @click="backToLogin">立即返回登录</button>
    </view>

    <view v-else class="card">
      <view class="account-line">
        <text class="account-label">当前账号</text>
        <text class="account-value">{{ session.displayName }}（{{ session.loginName }}）</text>
      </view>
      <view class="divider"></view>

      <view class="field">
        <text class="field-label">{{ forced ? '原密码（临时密码）' : '原密码' }}</text>
        <input
          v-model="form.currentPassword"
          class="input"
          :class="{ 'input--error': fieldErrors.currentPassword }"
          type="text"
          :password="true"
          :placeholder="forced ? '请输入管理员发放的临时密码' : '请输入当前密码'"
          placeholder-style="color:#94a3b8"
          maxlength="72"
          :disabled="submitting"
          confirm-type="next"
          @input="clearFieldError('currentPassword')"
        />
        <text v-if="fieldErrors.currentPassword" class="field-error">{{ fieldErrors.currentPassword }}</text>
      </view>

      <view class="field">
        <view class="field-label-row">
          <text class="field-label">新密码</text>
          <text class="field-optional">8～72 位</text>
        </view>
        <input
          v-model="form.newPassword"
          class="input"
          :class="{ 'input--error': fieldErrors.newPassword }"
          type="text"
          :password="true"
          placeholder="请输入新密码（8～72 位）"
          placeholder-style="color:#94a3b8"
          maxlength="72"
          :disabled="submitting"
          confirm-type="next"
          @input="clearFieldError('newPassword')"
        />
        <text v-if="fieldErrors.newPassword" class="field-error">{{ fieldErrors.newPassword }}</text>
        <text v-else class="field-hint">请使用与临时密码不同的新密码，并妥善保管。</text>
      </view>

      <view class="field">
        <text class="field-label">确认新密码</text>
        <input
          v-model="form.confirmPassword"
          class="input"
          :class="{ 'input--error': fieldErrors.confirmPassword }"
          type="text"
          :password="true"
          placeholder="请再次输入新密码"
          placeholder-style="color:#94a3b8"
          maxlength="72"
          :disabled="submitting"
          confirm-type="done"
          @input="clearFieldError('confirmPassword')"
          @confirm="handleSubmit"
        />
        <text v-if="fieldErrors.confirmPassword" class="field-error">{{ fieldErrors.confirmPassword }}</text>
      </view>

      <view v-if="pageError" class="alert alert-error" role="alert">
        <text class="alert-text">{{ pageError }}</text>
      </view>

      <button
        class="btn btn-primary btn-block"
        :class="{ 'is-disabled': submitting }"
        :disabled="submitting"
        @click="handleSubmit"
      >
        {{ submitting ? '提交中…' : '确认修改' }}
      </button>

      <text class="form-note">修改成功后，当前账号在所有设备上的旧登录都会失效，需要重新登录。</text>
    </view>

    <view class="card card--flat">
      <text class="section-title">密码安全提示</text>
      <text class="section-desc"
        >新密码长度需为 8～72 位，请勿继续使用临时密码或过于简单的组合。本小程序只保存登录令牌，不保存你的密码。</text
      >
    </view>
  </view>
</template>

<style scoped>
.password-page {
  padding-top: 24rpx;
}

.account-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.account-label {
  flex-shrink: 0;
  font-size: 25rpx;
  color: #64748b;
}

.account-value {
  margin-left: 16rpx;
  font-size: 27rpx;
  font-weight: 600;
  color: #172033;
  text-align: right;
  word-break: break-all;
}

.form-note {
  display: block;
  margin-top: 20rpx;
  font-size: 23rpx;
  color: #64748b;
  line-height: 1.65;
}

.success-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 56rpx 32rpx 40rpx;
  text-align: center;
}

.success-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 112rpx;
  height: 112rpx;
  margin-bottom: 24rpx;
  border-radius: 50%;
  background-color: #ecfdf5;
  border: 4rpx solid #a7f3d0;
}

.success-mark-char {
  font-size: 54rpx;
  font-weight: 700;
  color: #059669;
  line-height: 1;
}

.success-title {
  font-size: 36rpx;
  font-weight: 700;
  color: #0f172a;
  line-height: 1.5;
}

.success-desc {
  margin-top: 12rpx;
  font-size: 26rpx;
  color: #64748b;
  line-height: 1.65;
}

.success-btn {
  margin-top: 36rpx;
}
</style>
