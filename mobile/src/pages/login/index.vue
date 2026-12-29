<script setup lang="ts">
import { reactive, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { loginStudent } from '@/api/auth'
import { useSessionStore } from '@/stores/session'
import { ApiError } from '@/utils/request'

const session = useSessionStore()

const form = reactive({
  login: '',
  password: '',
})

const errorMessage = ref('')
const submitting = ref(false)
const showPassword = ref(false)

onShow(() => {
  // 已有有效本地会话时直接进入：强制改密优先，否则首页；失效 Token 会在首页请求时被清理并回到登录页。
  if (submitting.value) return
  if (session.isAuthenticated) {
    if (session.mustChangePassword) {
      uni.reLaunch({ url: '/pages/password/index?forced=1' })
    } else {
      uni.reLaunch({ url: '/pages/home/index' })
    }
  }
})

function clearError(): void {
  if (errorMessage.value) errorMessage.value = ''
}

function loginErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return '登录失败，请稍后重试'
  switch (error.code) {
    case 'INVALID_CREDENTIALS':
      return '账号或密码错误，请重新输入'
    case 'STUDENT_ONLY':
      return '该账号不是校内学生账号，请使用校内 PC 端登录'
    case 'ACCOUNT_DISABLED':
      return '账号已停用，请联系任课教师或管理员处理'
    case 'TOO_MANY_ATTEMPTS':
      return '尝试次数过多，请稍后再试'
    case 'VALIDATION_ERROR': {
      const detail = error.fieldErrors[0]?.message
      return detail || '请检查账号和密码是否填写正确'
    }
    case 'NETWORK_ERROR':
      return '网络连接失败，请稍后重试'
    default:
      return error.message || '登录失败，请稍后重试'
  }
}

async function handleSubmit(): Promise<void> {
  if (submitting.value) return
  errorMessage.value = ''
  const login = form.login.trim()
  const password = form.password
  if (!login) {
    errorMessage.value = '请输入账号或学号'
    return
  }
  if (!password) {
    errorMessage.value = '请输入登录密码'
    return
  }
  if (password.length > 72) {
    errorMessage.value = '密码长度不能超过 72 位'
    return
  }
  submitting.value = true
  try {
    const result = await loginStudent(login, password)
    session.applyAuth(result)
    if (result.user.mustChangePassword) {
      // 临时密码登录：必须先改密，不能进入计划/打卡页面
      uni.reLaunch({ url: '/pages/password/index?forced=1' })
    } else {
      uni.reLaunch({ url: '/pages/home/index' })
    }
  } catch (error) {
    errorMessage.value = loginErrorMessage(error)
  } finally {
    submitting.value = false
  }
}

function togglePassword(): void {
  showPassword.value = !showPassword.value
}
</script>

<template>
  <view class="page login-page">
    <view class="login-hero">
      <view class="brand-mark">
        <text class="brand-char">体</text>
      </view>
      <text class="login-title">校内学生登录</text>
      <text class="login-subtitle">使用学校统一账号登录，查看训练计划并完成训练打卡</text>
      <view class="hero-tag">
        <text class="hero-tag-text">学生移动端 · 训练打卡</text>
      </view>
    </view>

    <view class="card login-card">
      <view class="field">
        <text class="field-label">账号 / 学号</text>
        <input
          v-model="form.login"
          class="input"
          type="text"
          placeholder="请输入账号或学号"
          placeholder-style="color:#94a3b8"
          maxlength="50"
          :disabled="submitting"
          confirm-type="next"
          @input="clearError"
        />
      </view>

      <view class="field">
        <view class="field-label-row">
          <text class="field-label">密码</text>
          <text class="field-optional">8～72 位</text>
        </view>
        <view class="input-wrap">
          <input
            v-model="form.password"
            class="input input--with-action"
            type="text"
            :password="!showPassword"
            placeholder="请输入登录密码"
            placeholder-style="color:#94a3b8"
            maxlength="72"
            :disabled="submitting"
            confirm-type="done"
            @input="clearError"
            @confirm="handleSubmit"
          />
          <view class="input-action" role="button" aria-label="切换密码显示" @click="togglePassword">
            <text>{{ showPassword ? '隐藏' : '显示' }}</text>
          </view>
        </view>
      </view>

      <view v-if="errorMessage" class="alert alert-error login-error" role="alert">
        <text class="alert-text">{{ errorMessage }}</text>
      </view>

      <button
        class="btn btn-primary btn-block login-submit"
        :class="{ 'is-disabled': submitting }"
        :disabled="submitting"
        @click="handleSubmit"
      >
        {{ submitting ? '登录中…' : '登录' }}
      </button>

      <view class="login-tips">
        <text class="login-tip">仅限校内学生账号登录，不提供自助注册。</text>
        <text class="login-tip">忘记密码或账号已停用，请联系任课教师或管理员处理。</text>
      </view>
    </view>

    <view class="login-footer">
      <text class="login-footer-text">基于大模型的体质健康测试系统 · 学生移动端</text>
      <text class="login-footer-text">训练打卡仅用于校内体质健康促进，不替代医疗诊断</text>
    </view>
  </view>
</template>

<style scoped>
.login-page {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  padding-top: 56rpx;
}

.login-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 16rpx 16rpx 40rpx;
  text-align: center;
}

.brand-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 112rpx;
  height: 112rpx;
  margin-bottom: 24rpx;
  border-radius: 32rpx;
  background: linear-gradient(145deg, #0f766e 0%, #14b8a6 100%);
  box-shadow: 0 16rpx 36rpx rgba(15, 118, 110, 0.28);
}

.brand-char {
  font-size: 54rpx;
  font-weight: 800;
  color: #ffffff;
  line-height: 1;
}

.login-title {
  font-size: 48rpx;
  font-weight: 800;
  color: #0f172a;
  line-height: 1.35;
  letter-spacing: 1rpx;
}

.login-subtitle {
  margin-top: 14rpx;
  max-width: 580rpx;
  font-size: 27rpx;
  color: #64748b;
  line-height: 1.65;
}

.hero-tag {
  margin-top: 22rpx;
  padding: 8rpx 22rpx;
  border-radius: 999rpx;
  background-color: #e6f4f2;
}

.hero-tag-text {
  font-size: 23rpx;
  font-weight: 600;
  color: #0f5f59;
  letter-spacing: 1rpx;
}

.login-card {
  padding: 36rpx 32rpx 32rpx;
}

.login-error {
  margin-top: -4rpx;
}

.login-submit {
  margin-top: 8rpx;
  min-height: 96rpx;
  font-size: 32rpx;
  letter-spacing: 4rpx;
}

.login-tips {
  margin-top: 28rpx;
  padding-top: 24rpx;
  border-top: 1rpx solid #eef2f7;
}

.login-tip {
  display: block;
  font-size: 24rpx;
  color: #64748b;
  line-height: 1.7;
}

.login-tip + .login-tip {
  margin-top: 6rpx;
}

.login-footer {
  margin-top: auto;
  padding: 44rpx 16rpx 12rpx;
  text-align: center;
}

.login-footer-text {
  display: block;
  font-size: 22rpx;
  color: #94a3b8;
  line-height: 1.7;
}
</style>
