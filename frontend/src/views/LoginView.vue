<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import { Lock, Right, User } from '@element-plus/icons-vue'
import AppLogo from '@/components/AppLogo.vue'
import DemoBadge from '@/components/DemoBadge.vue'
import StatePanel from '@/components/StatePanel.vue'
import { fetchDemoAccounts } from '@/api/auth'
import { ApiError } from '@/api/http'
import type { DemoAccount } from '@/api/types'
import { useTheme } from '@/composables/useTheme'
import { resolvePostLoginTarget } from '@/router/postLoginTarget'
import { useAuthStore } from '@/stores/auth'
import { ROLE_LABELS } from '@/utils/format'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const { resolvedTheme } = useTheme()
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

const passwordFocused = ref(false)
const capsLockOn = ref(false)
const showCapsLock = computed(() => passwordFocused.value && capsLockOn.value)
/** 开发环境保留加载/失败态；生产环境只在确实拿到演示账号时显示，避免初始化 loading 闪现。 */
const showDemoSection = computed(
  () =>
    demoAccounts.value.length > 0 ||
    (import.meta.env.DEV && (demoLoading.value || demoError.value.length > 0)),
)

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
  errorMessage.value = ''
  errorFields.value = []
  formRef.value?.clearValidate()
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
  const queryLogin = route.query.login
  if (typeof queryLogin === 'string' && queryLogin.trim()) {
    form.login = queryLogin.trim().slice(0, 50)
  }
  void loadDemoAccounts()
})
</script>

<template>
  <div class="login">
    <section class="login__story">
      <header class="story__top">
        <AppLogo :light="resolvedTheme === 'dark'" />
        <DemoBadge small text="演示规则 · 模拟数据" />
      </header>
      <div class="story__main">
        <h1>FitInsight</h1>
        <p class="story__lead">高校体质健康测试成绩记录、评分与解读</p>
      </div>
    </section>

    <section class="login__panel">
      <div class="login-card">
        <div class="login-card__mobile-brand"><AppLogo /></div>
        <div class="login-card__head">
          <h2>账号登录</h2>
          <p>高校体质健康测试成绩记录、评分与解读</p>
          <p class="login-card__guide">支持管理员分配账号或自助注册账号登录；忘记密码可通过邮箱/短信验证码自助找回；管理员重置后的首次登录须修改临时密码</p>
        </div>

        <div v-if="loginNotice" class="login-notice" role="status">
          <span>{{ loginNotice }}</span>
        </div>

        <div v-if="errorMessage" id="login-error" class="login-alert" role="alert">
          <strong>{{ errorMessage }}</strong>
          <ul v-if="errorFields.length">
            <li v-for="item in errorFields.slice(0, 3)" :key="item.field">{{ item.message }}</li>
          </ul>
        </div>

        <el-form ref="formRef" :model="form" :rules="rules" label-position="top" size="large" :aria-busy="submitting" @submit.prevent="submit">
          <el-form-item label="账号" prop="login">
            <el-input
              v-model="form.login"
              placeholder="请输入账号，例如 student_a"
              autocomplete="username"
              :prefix-icon="User"
              :aria-invalid="Boolean(errorMessage)"
              :aria-describedby="errorMessage ? 'login-error' : undefined"
              clearable
              @keyup.enter="submit"
            />
          </el-form-item>
          <el-form-item label="密码" prop="password">
            <el-input
              v-model="form.password"
              type="password"
              placeholder="请输入密码"
              autocomplete="current-password"
              show-password
              :prefix-icon="Lock"
              :aria-invalid="Boolean(errorMessage)"
              :aria-describedby="errorMessage ? 'login-error' : undefined"
              @focus="handlePasswordFocus"
              @blur="handlePasswordBlur"
              @keydown="handlePasswordKey"
              @keyup="handlePasswordKey"
              @keyup.enter="submit"
            />
            <div class="password-assist">
              <span class="caps-hint" role="status" aria-live="polite">
                <template v-if="showCapsLock">大写锁定已开启</template>
              </span>
              <RouterLink class="auth-link" to="/forgot-password">忘记密码？</RouterLink>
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
            <span>登录系统</span>
            <el-icon v-if="!submitting"><Right /></el-icon>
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
            <div v-else class="account-grid">
              <button
                v-for="account in demoAccounts"
                :key="account.login"
                type="button"
                class="account"
                :class="[`account--${account.role.toLowerCase()}`]"
                :title="`点击填入 ${account.login}`"
                @click="fillAccount(account)"
              >
                <span class="account__role">{{ ROLE_LABELS[account.role] }}</span>
                <span class="account__name">{{ account.displayName }}</span>
                <span class="account__login mono">{{ account.login }}</span>
                <span class="account__note">{{ account.note }}</span>
              </button>
            </div>
            <p v-if="!demoLoading && !demoError && demoAccounts.length > 0" class="demo-accounts__hint">
              点击账号卡片自动填入演示密码 <code>Demo@1234</code>。所有姓名与成绩均为虚构数据。
            </p>
          </div>
        </template>
      </div>
    </section>
  </div>
</template>

<style scoped>
/* 登录页：纯色分隔的两栏，左品牌信息、右登录表单；无渐变、无光斑、无插画 */
.login {
  height: 100vh;
  height: 100dvh;
  min-height: 0;
  overflow: hidden;
  grid-template-rows: minmax(0, 1fr);
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(460px, 1fr);
  background: var(--color-bg-page);
}

.login__story {
  min-height: 0;
  overflow-y: auto;
  scrollbar-gutter: stable;
  display: flex;
  flex-direction: column;
  padding: var(--space-6) 48px;
  color: var(--color-sidebar-text);
  background: var(--color-sidebar-bg);
}

.story__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
}

.story__main {
  margin: auto 0;
  padding: 40px 0;
  max-width: 480px;
}

.story__main h1 {
  font-size: var(--text-2xl);
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--color-sidebar-text-strong);
}

.story__lead {
  margin-top: var(--space-3);
  font-size: var(--text-md);
  line-height: 1.7;
  color: var(--color-sidebar-text);
}

.login__panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  padding: var(--space-6) 40px;
}

.login-card {
  flex: none;
  margin-block: auto;
  width: 100%;
  max-width: 440px;
  padding: 28px 32px;
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-card);
}

.login-card__mobile-brand {
  display: none;
  margin-bottom: var(--space-5);
}

.login-card__head h2 {
  font-size: var(--text-xl);
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--color-text-primary);
}

.login-card__head p {
  margin-top: 6px;
  font-size: var(--text-sm);
  line-height: 1.6;
  color: var(--color-text-tertiary);
}

.login-card__head .login-card__guide {
  margin-top: 2px;
  color: var(--color-text-secondary);
}

.login-notice {
  margin-top: var(--space-4);
  padding: 10px var(--space-3);
  border-radius: var(--radius-md);
  background: var(--color-primary-soft);
  border: 1px solid var(--color-primary-border);
  color: var(--color-primary);
  font-size: var(--text-sm);
  line-height: 1.6;
}

.login-alert {
  margin-top: var(--space-4);
  padding: 10px var(--space-3);
  border-radius: var(--radius-md);
  background: var(--color-danger-soft);
  border: 1px solid var(--color-danger-border);
  color: var(--color-danger);
  font-size: var(--text-sm);
}

.login-alert strong {
  font-weight: 600;
}

.login-alert ul {
  margin: 4px 0 0;
  padding-left: 18px;
  font-size: var(--text-xs);
}

.login-card :deep(.el-form) {
  margin-top: var(--space-4);
}

.login-card :deep(.el-form-item) {
  margin-bottom: var(--space-4);
}

.login-card :deep(.el-form-item__content) {
  flex-wrap: wrap;
}

/* 密码输入框下方辅助行固定高度，Caps Lock 提示出现/消失不挤动表单 */
.password-assist {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  width: 100%;
  min-height: 20px;
  margin-top: 2px;
  font-size: var(--text-sm);
  line-height: 1.5;
}

.password-assist .auth-link {
  margin-left: auto;
}

.caps-hint {
  color: var(--color-warning);
  font-size: var(--text-xs);
  font-weight: 500;
  white-space: nowrap;
}

.caps-hint:empty {
  display: none;
}

.auth-link {
  color: var(--color-primary);
  font-size: var(--text-sm);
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

.login-aux {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 4px;
  margin-top: var(--space-3);
  font-size: var(--text-sm);
  line-height: 1.6;
  color: var(--color-text-tertiary);
}

.login-submit {
  width: 100%;
  height: 42px;
  margin-top: 4px;
  font-size: var(--text-base);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.login-divider {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin: var(--space-4) 0 var(--space-3);
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  font-weight: 500;
}

.login-divider::before,
.login-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--color-border);
}

.demo-accounts :deep(.state-panel) {
  min-height: 104px;
}

.account-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2);
}

.account {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  padding: 8px 10px 8px 12px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-border);
  background: var(--color-bg-surface);
  color: var(--color-text-primary);
  text-align: left;
  cursor: pointer;
  transition: border-color var(--motion-fast), background-color var(--motion-fast);
  overflow: hidden;
}

.account::before {
  content: '';
  position: absolute;
  left: 0;
  top: 8px;
  bottom: 8px;
  width: 2px;
  background: var(--color-primary);
}

.account:hover {
  border-color: var(--color-border-strong);
  background: var(--color-bg-muted);
}

.account__role {
  font-size: var(--text-2xs);
  font-weight: 500;
  color: var(--color-text-tertiary);
}

.account__name {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
  line-height: 1.45;
}

.account__login {
  font-size: var(--text-2xs);
  color: var(--color-primary);
  line-height: 1.4;
}

.account__note {
  display: block;
  margin-top: 2px;
  font-size: var(--text-2xs);
  line-height: 1.45;
  color: var(--color-text-tertiary);
  white-space: normal;
  overflow-wrap: anywhere;
}

.demo-accounts__hint {
  margin-top: 10px;
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-text-tertiary);
}

.demo-accounts__hint code {
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  padding: 1px 5px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
}

@media (max-width: 1080px) {
  .login {
    height: auto;
    min-height: 100dvh;
    overflow: visible;
    grid-template-rows: auto;
    grid-template-columns: 1fr;
  }
  .login__story {
    display: none;
  }
  .login-card { margin: 0 auto; }
  .login__panel {
    display: block;
    overflow: visible;
    scrollbar-gutter: auto;
    padding: var(--space-5) var(--space-4);
  }
  .login-card__mobile-brand {
    display: block;
  }
}

@media (max-width: 520px) {
  .login-card {
    padding: var(--space-5) 18px;
  }
  .account-grid {
    grid-template-columns: 1fr;
  }
}
</style>
