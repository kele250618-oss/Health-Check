<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import { Hide, Lock, Right, User, View } from '@element-plus/icons-vue'
import AuthShell from '@/components/AuthShell.vue'
import DemoBadge from '@/components/DemoBadge.vue'
import StatePanel from '@/components/StatePanel.vue'
import { fetchDemoAccounts } from '@/api/auth'
import { ApiError } from '@/api/http'
import type { DemoAccount } from '@/api/types'
import { resolvePostLoginTarget } from '@/router/postLoginTarget'
import { useAuthStore } from '@/stores/auth'
import { ROLE_LABELS } from '@/utils/format'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const switchedFromAccount = computed(() => route.query.switched === '1')
const loginNotice = computed(() => {
  if (switchedFromAccount.value) return '已退出当前账号，请登录其他账号'
  if (route.query.registered === '1') return '账号注册成功，请使用新账号登录'
  if (route.query.reset === '1') return '密码重置成功，请使用新密码登录'
  return ''
})

const formRef = ref<FormInstance>()
const form = reactive({ login: '', password: '' })
const submitting = ref(false)
const errorMessage = ref('')
const errorFields = ref<{ field: string; message: string }[]>([])

const demoAccounts = ref<DemoAccount[]>([])
const demoLoading = ref(true)
const demoError = ref('')
const filledLogin = ref('')

const showPassword = ref(false)
const passwordFocused = ref(false)
const capsLockOn = ref(false)
const showCapsLock = computed(() => passwordFocused.value && capsLockOn.value)
/** 开发环境保留加载/失败态；生产环境只在确实拿到演示账号时显示，避免初始化 loading 闪现。 */
const showDemoSection = computed(
  () =>
    demoAccounts.value.length > 0 ||
    (import.meta.env.DEV && (demoLoading.value || demoError.value.length > 0)),
)

function togglePasswordVisibility() {
  showPassword.value = !showPassword.value
}

/** 手动改过账号或密码后，撤掉演示卡片上的「已填入」反馈。 */
function handleFormEdited() {
  filledLogin.value = ''
}

function handlePasswordKey(event: KeyboardEvent) {
  capsLockOn.value = event.getModifierState?.('CapsLock') ?? false
}

function handlePasswordFocus() {
  passwordFocused.value = true
}

function handlePasswordBlur() {
  passwordFocused.value = false
  capsLockOn.value = false
}

const rules: FormRules = {
  login: [
    { required: true, message: '请输入账号', trigger: 'blur' },
    { min: 3, max: 50, message: '账号长度为 3 至 50 个字符', trigger: 'blur' },
  ],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    { min: 8, max: 72, message: '密码长度为 8 至 72 个字符', trigger: 'blur' },
  ],
}

async function loadDemoAccounts() {
  demoLoading.value = true
  demoError.value = ''
  try {
    demoAccounts.value = await fetchDemoAccounts()
  } catch (error) {
    demoError.value = error instanceof ApiError ? error.message : '演示账号加载失败'
  } finally {
    demoLoading.value = false
  }
}

function fillAccount(account: DemoAccount) {
  form.login = account.login
  form.password = account.password
  filledLogin.value = account.login
  errorMessage.value = ''
  errorFields.value = []
  formRef.value?.clearValidate()
}

/**
 * 演示账号卡片只保留一句话权限标签：去掉后端 note 中的角色前缀（如「系统管理员：」），
 * 完整 note 仍通过 title 暴露；没有前缀的 note 原样展示。
 */
function permissionLabel(account: DemoAccount): string {
  const note = (account.note || '').trim()
  const match = note.match(/^[^：:]{1,20}[：:]\s*(.+)$/)
  return match ? match[1].trim() : note
}

/** 提交失败时把焦点移到首个错误字段（P-01）；兼容 Element Plus 输入框内部 input。 */
async function focusErrorField(field: string): Promise<void> {
  await nextTick()
  const target = document.querySelector<HTMLElement>(
    field === 'password' ? 'input[autocomplete="current-password"]' : 'input[autocomplete="username"]',
  )
  target?.focus()
}

async function submit() {
  if (submitting.value) return
  errorMessage.value = ''
  errorFields.value = []
  // 提交前做确定性校验，错误直接展示在表单顶部，便于键盘操作与自动化测试
  const localErrors: { field: string; message: string }[] = []
  const login = form.login.trim()
  if (!login) {
    localErrors.push({ field: 'login', message: '请输入账号' })
  } else if (login.length < 3 || login.length > 50) {
    localErrors.push({ field: 'login', message: '账号长度为 3 至 50 个字符' })
  }
  if (!form.password) {
    localErrors.push({ field: 'password', message: '请输入密码' })
  } else if (form.password.length < 8 || form.password.length > 72) {
    localErrors.push({ field: 'password', message: '密码长度为 8 至 72 位' })
  }
  if (localErrors.length > 0) {
    errorMessage.value = '请检查账号与密码填写'
    errorFields.value = localErrors
    await focusErrorField(localErrors[0].field)
    return
  }
  submitting.value = true
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) {
    submitting.value = false
    if (!errorMessage.value) {
      errorMessage.value = '请检查账号与密码填写'
    }
    return
  }
  try {
    const loggedIn = await auth.login(form.login.trim(), form.password)
    if (loggedIn.mustChangePassword) {
      // 管理员重置密码后的首次登录：明确提示并先改密，改密成功后再重新登录进入角色首页
      ElMessage.warning('首次登录须修改临时密码，请先完成改密')
      await router.replace({ name: 'account' })
      return
    }
    ElMessage.success('登录成功')
    if (switchedFromAccount.value) {
      // 切换账号入口不沿用旧账号的回跳目标，直接进入新账号角色首页
      await router.replace(auth.homePath)
    } else {
      await router.replace(resolvePostLoginTarget(router, auth, route.query.redirect))
    }
  } catch (error) {
    if (error instanceof ApiError) {
      errorMessage.value = error.message
      errorFields.value = error.fieldErrors
      const firstField = error.fieldErrors.find((item) => item.field === 'login' || item.field === 'password')?.field
      if (firstField) await focusErrorField(firstField)
    } else {
      errorMessage.value = '登录失败，请稍后重试'
    }
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  // 仅登录页生效：为全局 ElMessage 挂上登录页外观（退出成功「已安全退出」等顶部提示条）
  if (typeof document !== 'undefined') {
    document.body.classList.add('auth-login-page')
  }
  const queryLogin = route.query.login
  if (typeof queryLogin === 'string' && queryLogin.trim()) {
    form.login = queryLogin.trim().slice(0, 50)
  }
  void loadDemoAccounts()
})

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') {
    document.body.classList.remove('auth-login-page')
  }
})
</script>

<template>
  <AuthShell
    variant="login"
    eyebrow="FitInsight · 账号登录"
    title="FitInsight"
    title-id="login-title"
    lead="高校体质健康测试成绩记录、评分与解读"
    card-size="sm"
    :show-demo-badge="false"
  >
    <template #decor>
      <div class="login-decor" aria-hidden="true">
        <div class="login-decor__grid"></div>
        <svg
          class="login-decor__pulse"
          viewBox="0 0 820 360"
          fill="none"
          focusable="false"
          aria-hidden="true"
        >
          <path class="login-decor__pulse-line" d="M0 214h154l24-10 18-52 24 116 22-138 24 92 22-32 20 24h512" />
          <path
            class="login-decor__pulse-line login-decor__pulse-line--soft"
            d="M0 288h246l22-18 26 42 28-70 26 48 24-22 28 20h420"
          />
          <circle cx="640" cy="214" r="5" />
          <circle cx="694" cy="214" r="2.5" />
        </svg>
      </div>
    </template>

    <template #intro>
      <ul class="login-points">
        <li class="login-points__item">
          <span class="login-points__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false">
              <path d="M12 3.5 19 6v5.2c0 4.2-2.8 7.4-7 9-4.2-1.6-7-4.8-7-9V6l7-2.5Z" />
              <path d="m9.2 12.1 2 2 3.6-4" />
            </svg>
          </span>
          <span class="login-points__copy">
            <strong class="login-points__title">国标评分 · 规则可追溯</strong>
            <span class="login-points__desc">按《国家学生体质健康标准》评分，历史规则版本可追溯。</span>
          </span>
        </li>
        <li class="login-points__item">
          <span class="login-points__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false">
              <path d="M7 3.6h8.2L19 7.4v12a1.6 1.6 0 0 1-1.6 1.6H7A1.6 1.6 0 0 1 5.4 19.4V5.2A1.6 1.6 0 0 1 7 3.6Z" />
              <path d="M9 9h6M9 12.5h6M9 16h3.5" />
            </svg>
          </span>
          <span class="login-points__copy">
            <strong class="login-points__title">全程留痕 · 教师复核</strong>
            <span class="login-points__desc">成绩录入、复核与发布全程留痕，教师复核后展示。</span>
          </span>
        </li>
        <li class="login-points__item">
          <span class="login-points__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false">
              <path d="M5 7.5h7M16 7.5h3M5 12h3M12 12h7M5 16.5h9M17.5 16.5h1.5" />
              <circle cx="14" cy="7.5" r="2" fill="currentColor" stroke="none" />
              <circle cx="10" cy="12" r="2" fill="currentColor" stroke="none" />
              <circle cx="16" cy="16.5" r="2" fill="currentColor" stroke="none" />
            </svg>
          </span>
          <span class="login-points__copy">
            <strong class="login-points__title">训练与问答 · 按需开启</strong>
            <span class="login-points__desc">训练、饮食参考与小析问答按需开启，不影响体测主流程。</span>
          </span>
        </li>
      </ul>
    </template>

    <div class="login-card">
      <header class="login-card__head">
        <div class="login-card__title-row">
          <h2>账号登录</h2>
          <DemoBadge small text="演示规则 · 模拟数据" />
        </div>
        <p class="login-card__guide">支持管理员分配账号或自助注册账号登录；忘记密码可通过邮箱/短信验证码自助找回；管理员重置后的首次登录须修改临时密码</p>
      </header>

      <div v-if="loginNotice" class="login-notice" role="status">
        <span>{{ loginNotice }}</span>
      </div>

      <div v-if="errorMessage" id="login-error" class="login-alert" role="alert">
        <strong>{{ errorMessage }}</strong>
        <ul v-if="errorFields.length">
          <li v-for="item in errorFields.slice(0, 3)" :key="item.field">{{ item.message }}</li>
        </ul>
      </div>

      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-position="top"
        size="large"
        :aria-busy="submitting"
        @submit.prevent="submit"
      >
        <el-form-item label="账号" prop="login">
          <el-input
            v-model="form.login"
            placeholder="请输入账号，例如 student_a"
            autocomplete="username"
            :prefix-icon="User"
            :aria-invalid="Boolean(errorMessage)"
            :aria-describedby="errorMessage ? 'login-error' : undefined"
            clearable
            @input="handleFormEdited"
            @clear="handleFormEdited"
            @keyup.enter="submit"
          />
        </el-form-item>
        <el-form-item prop="password">
          <template #label>
            <span class="login-field__label">
              <span>密码</span>
              <RouterLink class="auth-link login-field__forgot" to="/forgot-password">忘记密码？</RouterLink>
            </span>
          </template>
          <el-input
            v-model="form.password"
            :type="showPassword ? 'text' : 'password'"
            placeholder="请输入密码"
            autocomplete="current-password"
            :prefix-icon="Lock"
            :aria-invalid="Boolean(errorMessage)"
            :aria-describedby="errorMessage ? 'login-error' : undefined"
            @input="handleFormEdited"
            @focus="handlePasswordFocus"
            @blur="handlePasswordBlur"
            @keydown="handlePasswordKey"
            @keyup="handlePasswordKey"
            @keyup.enter="submit"
          >
            <template #suffix>
              <button
                type="button"
                class="password-toggle"
                :aria-label="showPassword ? '隐藏密码' : '显示密码'"
                :aria-pressed="showPassword"
                :title="showPassword ? '隐藏密码' : '显示密码'"
                @mousedown.prevent
                @click="togglePasswordVisibility"
              >
                <el-icon aria-hidden="true">
                  <Hide v-if="showPassword" />
                  <View v-else />
                </el-icon>
              </button>
            </template>
          </el-input>
          <div class="password-assist">
            <span class="caps-hint" role="status" aria-live="polite">
              <template v-if="showCapsLock">大写锁定已开启</template>
            </span>
          </div>
        </el-form-item>
        <el-button
          class="login-submit"
          type="primary"
          size="large"
          native-type="button"
          :loading="submitting"
          :disabled="submitting"
          @click="submit"
        >
          <span class="login-submit__inner">
            <span>登录系统</span>
            <el-icon v-if="!submitting" aria-hidden="true"><Right /></el-icon>
          </span>
        </el-button>
      </el-form>

      <p class="login-aux">
        <span>还没有账号？</span>
        <RouterLink class="auth-link" to="/register">立即注册</RouterLink>
      </p>

      <template v-if="showDemoSection">
        <div class="login-divider"><span>开发环境演示账号</span></div>

        <div class="demo-accounts">
          <StatePanel
            v-if="demoLoading"
            type="loading"
            compact
            title="正在读取演示账号"
            description="账号由后端环境变量 APP_DEMO_ENABLED 控制，生产环境应关闭。"
          />
          <StatePanel
            v-else-if="demoError"
            type="error"
            compact
            title="演示账号加载失败"
            :description="demoError"
            @retry="loadDemoAccounts"
          />
          <div v-else class="account-grid" role="group" aria-label="演示账号快捷填充">
            <button
              v-for="account in demoAccounts"
              :key="account.login"
              type="button"
              class="account"
              :class="[`account--${account.role.toLowerCase()}`, { 'account--filled': filledLogin === account.login }]"
              :title="`点击填入 ${account.login}`"
              :aria-pressed="filledLogin === account.login"
              @click="fillAccount(account)"
            >
              <span class="account__top">
                <span class="account__role">{{ ROLE_LABELS[account.role] }}</span>
                <span class="account__filled">
                  <svg viewBox="0 0 12 12" fill="none" aria-hidden="true" focusable="false">
                    <path d="m2.2 6.2 2.4 2.4 5-5.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                  已填入
                </span>
              </span>
              <span class="account__name" :title="account.displayName">{{ account.displayName }}</span>
              <span class="account__meta">
                <span class="account__login mono">{{ account.login }}</span>
                <span class="account__note" :title="account.note">{{ permissionLabel(account) }}</span>
              </span>
            </button>
          </div>
          <p v-if="!demoLoading && !demoError && demoAccounts.length > 0" class="demo-accounts__hint">
            点击卡片自动填入默认密码 <code>Demo@1234</code>；所有姓名与成绩均为虚构数据。
          </p>
        </div>
      </template>
    </div>
  </AuthShell>
</template>

<style scoped>
/* ============================================================
   左侧品牌区：脉搏/趋势装饰与带图标的三条轻量特性
   ============================================================ */
.login-decor {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  color: var(--color-primary);
  pointer-events: none;
}

.login-decor__grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(to right, currentColor 1px, transparent 1px),
    linear-gradient(to bottom, currentColor 1px, transparent 1px);
  background-size: 46px 46px;
  opacity: 0.045;
  -webkit-mask-image: radial-gradient(ellipse at 32% 48%, #000 0%, transparent 72%);
  mask-image: radial-gradient(ellipse at 32% 48%, #000 0%, transparent 72%);
}

.login-decor__pulse {
  position: absolute;
  right: -7%;
  bottom: 7%;
  width: min(84%, 720px);
  height: auto;
  opacity: 0.065;
  overflow: visible;
}

.login-decor__pulse-line {
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.login-decor__pulse-line--soft {
  stroke-width: 1.2;
  opacity: 0.7;
}

.login-decor__pulse circle {
  fill: currentColor;
}

.login-points {
  display: grid;
  gap: clamp(14px, 2vh, 20px);
  max-width: 500px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.login-points__item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
}

.login-points__icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 11px;
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.login-points__icon svg {
  width: 19px;
  height: 19px;
}

.login-points__copy {
  display: block;
  min-width: 0;
  padding-top: 1px;
}

.login-points__title {
  display: block;
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.01em;
  color: var(--color-text-primary);
}

.login-points__desc {
  display: block;
  margin-top: 2px;
  font-size: var(--text-sm);
  line-height: 1.7;
  color: var(--color-text-secondary);
}

/* ============================================================
   登录卡片：标题/说明、表单与演示账号
   ============================================================ */
.login-card {
  min-width: 0;
}

.login-card__head h2 {
  margin: 0;
  font-size: var(--text-xl);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--color-text-primary);
}

.login-card__title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.login-card__guide {
  margin: 4px 0 0;
  font-size: var(--text-xs);
  line-height: 1.55;
  color: var(--color-text-secondary);
}

.login-notice {
  margin-top: 14px;
  padding: 9px 12px;
  border-radius: 10px;
  border: 1px solid var(--color-primary-border);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: var(--text-xs);
  line-height: 1.6;
}

.login-alert {
  margin-top: 14px;
  padding: 9px 12px;
  border-radius: 10px;
  border: 1px solid var(--color-danger-border);
  background: var(--color-danger-soft);
  color: var(--color-danger);
  font-size: var(--text-xs);
  line-height: 1.6;
}

.login-alert strong {
  font-weight: 600;
}

.login-alert ul {
  margin: 4px 0 0;
  padding-left: 18px;
  font-size: var(--text-2xs);
}

.login-card :deep(.el-form) {
  margin-top: 12px;
}

.login-card :deep(.el-form-item) {
  margin-bottom: 10px;
}

.login-card :deep(.el-form-item__content) {
  flex-wrap: wrap;
  line-height: normal;
}

.login-card :deep(.el-form-item__label) {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  width: 100%;
  height: auto;
  margin: 0;
  padding: 0 0 5px;
  font-size: var(--text-xs);
  font-weight: 500;
  line-height: 1.4;
  color: var(--color-text-secondary);
}

.login-field__label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.login-field__forgot {
  font-size: var(--text-xs);
  line-height: 1.4;
}

/* 输入框：统一 46px 高度；聚焦深绿描边 + 柔和外发光 */
.login-card :deep(.el-input) {
  --el-input-height: 46px;
  --el-input-border-color: var(--color-border);
  --el-input-hover-border-color: var(--color-border-strong);
  --el-input-focus-border-color: var(--color-primary);
}

.login-card :deep(.el-input__wrapper) {
  min-height: 46px;
  padding: 0 13px 0 14px;
  border-radius: 12px;
  background-color: var(--color-bg-surface);
  box-shadow: 0 0 0 1px var(--color-border) inset;
  transition: box-shadow var(--motion-fast), background-color var(--motion-fast);
}

.login-card :deep(.el-input__wrapper:hover) {
  box-shadow: 0 0 0 1px var(--color-border-strong) inset;
}

.login-card :deep(.el-input__wrapper.is-focus),
.login-card :deep(.el-input.is-focus .el-input__wrapper) {
  box-shadow: 0 0 0 1px var(--color-primary) inset, 0 0 0 4px var(--color-focus-ring);
}

.login-card :deep(.el-input__inner) {
  height: 44px;
  line-height: 44px;
  font-size: var(--text-base);
  color: var(--color-text-primary);
}

.login-card :deep(.el-input__inner::placeholder) {
  color: var(--color-text-tertiary);
  opacity: 1;
}

.login-card :deep(.el-input__prefix) {
  color: var(--color-text-tertiary);
  transition: color var(--motion-fast);
}

.login-card :deep(.el-input__wrapper.is-focus .el-input__prefix),
.login-card :deep(.el-input.is-focus .el-input__prefix) {
  color: var(--color-primary);
}

.login-card :deep(.el-input__suffix) {
  color: var(--color-text-tertiary);
}

.password-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  margin-right: -4px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  transition: color var(--motion-fast), background-color var(--motion-fast);
}

.password-toggle:hover {
  color: var(--color-primary);
  background: var(--color-primary-soft);
}

.password-toggle:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 1px;
}

.password-toggle .el-icon {
  font-size: 18px;
}

/* 密码输入框下方辅助行固定高度，Caps Lock 提示出现/消失不挤动表单 */
.password-assist {
  display: flex;
  align-items: center;
  width: 100%;
  min-height: 16px;
  margin-top: 2px;
  font-size: var(--text-xs);
  line-height: 1.4;
}

.caps-hint {
  color: var(--color-warning);
  font-size: var(--text-2xs);
  font-weight: 500;
  white-space: nowrap;
}

.caps-hint:empty {
  display: none;
}

.auth-link {
  color: var(--color-primary);
  font-size: var(--text-xs);
  font-weight: 500;
  text-decoration: none;
  border-radius: var(--radius-sm);
  white-space: nowrap;
}

.auth-link:hover {
  text-decoration: underline;
}

.auth-link:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.login-submit {
  width: 100%;
  height: 46px;
  margin-top: 2px;
  border-radius: 12px;
  border-color: var(--color-primary);
  background: var(--color-primary);
  color: var(--color-bg-surface);
  font-size: var(--text-base);
  font-weight: 600;
  transition:
    transform var(--motion-fast),
    box-shadow var(--motion-fast),
    background-color var(--motion-fast),
    border-color var(--motion-fast);
}

.login-submit:hover:not(.is-disabled) {
  border-color: var(--color-primary-hover);
  background: var(--color-primary-hover);
  transform: translateY(-1px);
  box-shadow: 0 12px 24px -16px var(--color-primary);
}

.login-submit:active:not(.is-disabled) {
  transform: translateY(0) scale(0.992);
  box-shadow: 0 6px 14px -12px var(--color-primary);
}

.login-submit:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.login-submit__inner {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.login-aux {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 4px;
  margin: 8px 0 0;
  font-size: var(--text-xs);
  line-height: 1.5;
  color: var(--color-text-tertiary);
}

.login-divider {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 12px 0 6px;
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  font-weight: 500;
  line-height: 1.5;
}

.login-divider::before,
.login-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--color-border-light);
}

.demo-accounts :deep(.state-panel) {
  min-height: 100px;
}

/* 演示账号：2 列紧凑网格，角色徽章 / 姓名 / 账号 / 一句话权限；点击后出现「已填入」 */
.account-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.account {
  --account-dot: var(--color-primary);

  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-width: 0;
  width: 100%;
  padding: 6px 9px 7px;
  border: 1px solid transparent;
  border-radius: 11px;
  background: var(--color-bg-muted);
  color: var(--color-text-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--motion-fast),
    border-color var(--motion-fast),
    transform var(--motion-fast),
    box-shadow var(--motion-fast);
}

.account--teacher {
  --account-dot: var(--color-info);
}

.account--student {
  --account-dot: var(--color-success);
}

.account:hover {
  border-color: var(--color-primary-border);
  background: var(--color-bg-hover);
  transform: translateY(-1px);
  box-shadow: 0 6px 14px -12px var(--color-overlay);
}

.account:active {
  transform: translateY(0) scale(0.995);
}

.account:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.account--filled {
  border-color: var(--color-primary-border);
  background: var(--color-primary-soft);
}

.account__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  width: 100%;
  min-height: 16px;
}

.account__role {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 7px;
  border-radius: var(--radius-pill);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: var(--text-2xs);
  font-weight: 500;
  line-height: 1.45;
  white-space: nowrap;
}

.account__role::before {
  content: '';
  flex: none;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--account-dot);
}

.account--filled .account__role {
  background: var(--color-bg-surface);
}

.account__filled {
  display: none;
  align-items: center;
  gap: 3px;
  color: var(--color-primary);
  font-size: var(--text-2xs);
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
}

.account--filled .account__filled {
  display: inline-flex;
  animation: account-filled-in 180ms cubic-bezier(0.2, 0, 0, 1);
}

.account__filled svg {
  flex: none;
  width: 12px;
  height: 12px;
}

.account__name {
  display: block;
  width: 100%;
  overflow: hidden;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account__meta {
  display: flex;
  align-items: baseline;
  gap: 6px;
  width: 100%;
  min-width: 0;
  font-size: var(--text-2xs);
  line-height: 1.35;
}

.account__login {
  flex: none;
  color: var(--color-primary);
  font-size: var(--text-2xs);
  line-height: 1.35;
  letter-spacing: -0.01em;
  white-space: nowrap;
}

.account__note {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.demo-accounts__hint {
  margin: 6px 0 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  line-height: 1.55;
}

.demo-accounts__hint code {
  padding: 1px 5px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
}

@keyframes account-filled-in {
  from {
    opacity: 0;
    transform: translateY(2px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* ============================================================
   登录页专用：退出成功等全局 ElMessage 作为顶部居中轻量提示条
   （仅 body.auth-login-page 存在时生效，不改动其他页面的消息样式）
   ============================================================ */
:global(body.auth-login-page .el-message) {
  min-width: 0;
  max-width: calc(100vw - 32px);
  padding: 9px 16px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-pill);
  background: var(--color-bg-surface);
  color: var(--color-text-primary);
  box-shadow:
    0 18px 44px -22px var(--color-overlay),
    0 4px 12px -8px var(--color-overlay);
}

:global(body.auth-login-page .el-message .el-message__content) {
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  line-height: 1.5;
}

@media (max-width: 1080px) {
  .login-decor {
    display: none;
  }

  .login-points {
    gap: 10px;
    max-width: 560px;
  }

  .login-points__icon {
    width: 32px;
    height: 32px;
    border-radius: 10px;
  }

  .login-points__icon svg {
    width: 17px;
    height: 17px;
  }

  .login-points__desc {
    font-size: var(--text-xs);
    line-height: 1.65;
  }
}

@media (max-width: 520px) {
  .login-card__head h2 {
    font-size: var(--text-lg);
  }

  .login-notice,
  .login-alert {
    padding: 8px 10px;
  }

  .login-card :deep(.el-form) {
    margin-top: 12px;
  }

  .login-divider {
    margin: 10px 0 6px;
  }

  .account-grid {
    gap: 6px;
  }

  .account {
    padding: 5px 8px 6px;
    border-radius: 10px;
  }

  .account__meta {
    gap: 4px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .login-points__icon,
  .password-toggle,
  .login-submit,
  .account {
    transition: none;
  }

  .login-submit:hover:not(.is-disabled),
  .login-submit:active:not(.is-disabled),
  .account:hover,
  .account:active {
    transform: none;
  }

  .account--filled .account__filled {
    animation: none;
  }
}
</style>
