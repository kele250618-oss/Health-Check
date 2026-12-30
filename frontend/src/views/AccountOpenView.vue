<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import AuthShell from '@/components/AuthShell.vue'
import { fetchPublicAuthConfig, registerAccount } from '@/api/auth'
import { ApiError } from '@/api/http'
import type { PublicAuthConfig, RegisterPayload, Role } from '@/api/types'

type RegisterRole = Exclude<Role, 'ADMIN'>

const ROLE_OPTIONS: ReadonlyArray<{ value: RegisterRole; label: string; hint: string }> = [
  { value: 'STUDENT', label: '学生', hint: '需填写性别与年级，登录后可查看本人已发布体测数据' },
  { value: 'TEACHER', label: '教师', hint: '登录后仅可按管理员授权班级开展教学，未授权时无班级数据' },
  { value: 'ACADEMIC_AFFAIRS', label: '院系教务', hint: '查看院系教务首页、个人中心与站内通知' },
  { value: 'GENERAL_USER', label: '普通用户', hint: '使用个人中心与站内通知，不访问校内体测数据' },
]

const router = useRouter()
const config = ref<PublicAuthConfig | null>(null)
const loading = ref(false)
const formError = ref('')
const formEl = ref<HTMLFormElement | null>(null)
/** 字段级错误（P-01）：就近展示并通过 aria-describedby 关联输入框，提交失败聚焦首个错误字段。 */
const fieldErrors = reactive<Record<string, string>>({})
const FOCUS_FIELDS = ['login', 'displayName', 'role', 'sex', 'grade', 'email', 'phone', 'password', 'confirmPassword'] as const

const form = reactive({
  login: '',
  displayName: '',
  role: 'STUDENT' as RegisterRole,
  sex: '' as '' | 'MALE' | 'FEMALE',
  grade: '' as '' | 'UG1' | 'UG2' | 'UG3' | 'UG4',
  email: '',
  phone: '',
  password: '',
  confirmPassword: '',
})

const registrationEnabled = computed(() => config.value?.registrationEnabled !== false)
const availableRoles = computed(() => {
  const allowed = config.value?.registrationRoles
  if (!allowed || allowed.length === 0) return ROLE_OPTIONS
  return ROLE_OPTIONS.filter((item) => allowed.includes(item.value))
})
const selectedRoleHint = computed(() => ROLE_OPTIONS.find((item) => item.value === form.role)?.hint ?? '')
const isStudent = computed(() => form.role === 'STUDENT')

// 密码规则与后端 RegisterRequest 的 @Size(min=8,max=72) 及“两次输入一致”保持同一口径，不额外增加复杂度要求。
const passwordLengthOk = computed(() => form.password.length >= 8 && form.password.length <= 72)
const passwordMatchOk = computed(
  () => form.password.length > 0 && form.confirmPassword.length > 0 && form.password === form.confirmPassword,
)
const passwordRuleStatus = computed(() => {
  if (!form.password && !form.confirmPassword) return '请输入密码，规则会随输入实时更新。'
  if (!passwordLengthOk.value) return '密码长度须为 8～72 位。'
  if (!passwordMatchOk.value) return form.confirmPassword ? '两次输入的密码不一致。' : '请再次输入密码以确认一致。'
  return '密码符合要求。'
})

function clearFieldError(field: string): void {
  if (fieldErrors[field]) delete fieldErrors[field]
}

function clearFieldErrors(): void {
  for (const key of Object.keys(fieldErrors)) delete fieldErrors[key]
}

function describedBy(field: string, extra?: string): string | undefined {
  const ids = [extra, fieldErrors[field] ? `register-${field}-error` : ''].filter(Boolean)
  return ids.length ? ids.join(' ') : undefined
}

async function focusField(field: string): Promise<void> {
  await nextTick()
  const target = formEl.value?.querySelector<HTMLElement>(`[name="${field}"]`)
  target?.focus()
}

onMounted(async () => {
  try {
    config.value = await fetchPublicAuthConfig()
  } catch {
    // 公开配置读取失败不阻塞表单展示，提交时由后端最终校验注册开关与角色
  }
})

function collectErrors(): Array<{ field: string; message: string }> {
  const errors: Array<{ field: string; message: string }> = []
  const add = (field: string, message: string): void => {
    if (!errors.some((item) => item.field === field)) errors.push({ field, message })
  }
  if (!/^[A-Za-z0-9_.-]{3,30}$/.test(form.login.trim())) {
    add('login', '账号须为 3~30 位字母、数字、点、下划线或连字符。')
  }
  if (!form.displayName.trim()) add('displayName', '请输入姓名。')
  if (isStudent.value && !form.sex) add('sex', '学生账号请选择性别。')
  if (isStudent.value && !form.grade) add('grade', '学生账号请选择年级。')
  const email = form.email.trim()
  const phone = form.phone.trim()
  if (!email && !phone) add('email', '请至少填写邮箱或手机号，用于找回密码。')
  if (email && !/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) {
    add('email', '邮箱格式不正确。')
  }
  if (phone && !/^1[3-9]\d{9}$/.test(phone)) add('phone', '手机号须为 11 位中国大陆手机号。')
  if (form.password.length < 8 || form.password.length > 72) add('password', '密码长度须为 8~72 位。')
  if (form.password !== form.confirmPassword) add('confirmPassword', '两次输入的密码不一致。')
  return errors
}

async function submitRegister() {
  if (loading.value) return
  clearFieldErrors()
  formError.value = ''
  if (!registrationEnabled.value) {
    formError.value = '公开自助注册暂未开放，请联系管理员开通账号。'
    return
  }
  const errors = collectErrors()
  if (errors.length) {
    for (const item of errors) fieldErrors[item.field] = item.message
    formError.value = errors[0].message
    await focusField(errors[0].field)
    return
  }
  const payload: RegisterPayload = {
    login: form.login.trim(),
    displayName: form.displayName.trim(),
    role: form.role,
    password: form.password,
    confirmPassword: form.confirmPassword,
    email: form.email.trim() || undefined,
    phone: form.phone.trim() || undefined,
    sex: isStudent.value ? (form.sex as 'MALE' | 'FEMALE') : undefined,
    grade: isStudent.value ? (form.grade as 'UG1' | 'UG2' | 'UG3' | 'UG4') : undefined,
  }
  loading.value = true
  try {
    const result = await registerAccount(payload)
    ElMessage.success(result.message || '注册成功，请使用新账号登录')
    await router.replace({ name: 'login', query: { registered: '1', login: result.login } })
  } catch (error) {
    if (error instanceof ApiError) {
      formError.value = error.message || '注册失败，请稍后重试'
      for (const item of error.fieldErrors) {
        if (item.field && item.message) fieldErrors[item.field] = item.message
      }
      const firstField = error.fieldErrors.find((item) =>
        (FOCUS_FIELDS as readonly string[]).includes(item.field),
      )?.field
      if (firstField) await focusField(firstField)
    } else {
      formError.value = error instanceof Error ? error.message : '注册失败，请稍后重试'
    }
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <AuthShell
    card-size="lg"
    title-id="register-title"
    eyebrow="FitInsight · 公开账号"
    title="注册账号"
    lead="本系统已开放公开自助注册。填写账号与联系方式后即可登录，用于后续通过邮箱或短信验证码自助找回密码。"
  >
    <template #intro>
      <ul class="register-points">
        <li>管理员账号不开放公开注册，避免治理权限外泄。</li>
        <li>学生账号需补充性别与年级，用于按国标规则分组。</li>
        <li>普通用户 / 院系教务仅开放对应首页、个人中心与站内通知。</li>
        <li>邮箱或手机号至少填写一项，作为找回密码联系方式。</li>
      </ul>
    </template>

    <div class="register-card">
      <header class="register-card__head">
        <div>
          <h2>填写注册信息</h2>
          <p>带 <span aria-hidden="true">*</span> 项为必填项。</p>
        </div>
      </header>

      <p v-if="!registrationEnabled" class="register-alert" role="status">
        公开自助注册暂未开放，请联系系统管理员开通账号。
      </p>
      <p v-if="formError" class="register-error" role="alert">{{ formError }}</p>

      <form ref="formEl" class="register-form" novalidate :aria-busy="loading" @submit.prevent="submitRegister">
        <div class="register-grid">
          <label class="register-field">
            <span>账号 <em>*</em></span>
            <input
              v-model="form.login"
              class="register-input"
              name="login"
              maxlength="30"
              autocomplete="username"
              placeholder="3~30 位字母、数字、点或下划线"
              :disabled="!registrationEnabled || loading"
              :aria-invalid="Boolean(fieldErrors.login)"
              :aria-describedby="describedBy('login')"
              @input="clearFieldError('login')"
              required
            />
            <p v-if="fieldErrors.login" id="register-login-error" class="register-field-error">
              {{ fieldErrors.login }}
            </p>
          </label>
          <label class="register-field">
            <span>姓名 <em>*</em></span>
            <input
              v-model="form.displayName"
              class="register-input"
              name="displayName"
              maxlength="50"
              autocomplete="name"
              placeholder="用于页面展示的姓名"
              :disabled="!registrationEnabled || loading"
              :aria-invalid="Boolean(fieldErrors.displayName)"
              :aria-describedby="describedBy('displayName')"
              @input="clearFieldError('displayName')"
              required
            />
            <p v-if="fieldErrors.displayName" id="register-displayName-error" class="register-field-error">
              {{ fieldErrors.displayName }}
            </p>
          </label>
        </div>

        <label class="register-field">
          <span>账号角色 <em>*</em></span>
          <select
            v-model="form.role"
            class="register-input"
            name="role"
            :disabled="!registrationEnabled || loading"
            :aria-invalid="Boolean(fieldErrors.role)"
            :aria-describedby="describedBy('role')"
            @change="clearFieldError('role')"
          >
            <option v-for="item in availableRoles" :key="item.value" :value="item.value">{{ item.label }}</option>
          </select>
          <small class="register-help">{{ selectedRoleHint }}</small>
          <p v-if="fieldErrors.role" id="register-role-error" class="register-field-error">
            {{ fieldErrors.role }}
          </p>
        </label>

        <div v-if="isStudent" class="register-grid">
          <label class="register-field">
            <span>性别 <em>*</em></span>
            <select
              v-model="form.sex"
              class="register-input"
              name="sex"
              :disabled="loading"
              :aria-invalid="Boolean(fieldErrors.sex)"
              :aria-describedby="describedBy('sex')"
              @change="clearFieldError('sex')"
            >
              <option value="">请选择性别</option>
              <option value="MALE">男</option>
              <option value="FEMALE">女</option>
            </select>
            <p v-if="fieldErrors.sex" id="register-sex-error" class="register-field-error">
              {{ fieldErrors.sex }}
            </p>
          </label>
          <label class="register-field">
            <span>年级 <em>*</em></span>
            <select
              v-model="form.grade"
              class="register-input"
              name="grade"
              :disabled="loading"
              :aria-invalid="Boolean(fieldErrors.grade)"
              :aria-describedby="describedBy('grade')"
              @change="clearFieldError('grade')"
            >
              <option value="">请选择年级</option>
              <option value="UG1">大一</option>
              <option value="UG2">大二</option>
              <option value="UG3">大三</option>
              <option value="UG4">大四</option>
            </select>
            <p v-if="fieldErrors.grade" id="register-grade-error" class="register-field-error">
              {{ fieldErrors.grade }}
            </p>
          </label>
        </div>

        <div class="register-grid">
          <label class="register-field">
            <span>邮箱</span>
            <input
              v-model="form.email"
              class="register-input"
              name="email"
              type="email"
              maxlength="120"
              autocomplete="email"
              placeholder="用于接收找回密码验证码"
              :disabled="!registrationEnabled || loading"
              :aria-invalid="Boolean(fieldErrors.email)"
              :aria-describedby="describedBy('email')"
              @input="clearFieldError('email')"
            />
            <p v-if="fieldErrors.email" id="register-email-error" class="register-field-error">
              {{ fieldErrors.email }}
            </p>
          </label>
          <label class="register-field">
            <span>手机号</span>
            <input
              v-model="form.phone"
              class="register-input"
              name="phone"
              inputmode="numeric"
              maxlength="11"
              autocomplete="tel"
              placeholder="11 位手机号"
              :disabled="!registrationEnabled || loading"
              :aria-invalid="Boolean(fieldErrors.phone)"
              :aria-describedby="describedBy('phone')"
              @input="clearFieldError('phone')"
            />
            <p v-if="fieldErrors.phone" id="register-phone-error" class="register-field-error">
              {{ fieldErrors.phone }}
            </p>
          </label>
        </div>
        <p class="register-help register-help--block">邮箱和手机号至少填写一项，后续忘记密码时可按对应方式接收验证码。</p>

        <div id="register-password-rules" class="register-rules">
          <span class="register-rules__title">密码规则</span>
          <ul class="register-rules__list">
            <li :class="{ 'is-met': passwordLengthOk }">
              <span class="register-rules__mark" aria-hidden="true">{{ passwordLengthOk ? '✓' : '·' }}</span>
              8～72 位
            </li>
            <li :class="{ 'is-met': passwordMatchOk }">
              <span class="register-rules__mark" aria-hidden="true">{{ passwordMatchOk ? '✓' : '·' }}</span>
              两次输入一致
            </li>
          </ul>
          <p class="register-rules__status" role="status" aria-live="polite">{{ passwordRuleStatus }}</p>
        </div>

        <div class="register-grid">
          <label class="register-field">
            <span>密码 <em>*</em></span>
            <input
              v-model="form.password"
              class="register-input"
              name="password"
              type="password"
              maxlength="72"
              autocomplete="new-password"
              placeholder="8~72 位密码"
              :disabled="!registrationEnabled || loading"
              :aria-invalid="Boolean(fieldErrors.password)"
              :aria-describedby="describedBy('password', 'register-password-rules')"
              @input="clearFieldError('password')"
              required
            />
            <p v-if="fieldErrors.password" id="register-password-error" class="register-field-error">
              {{ fieldErrors.password }}
            </p>
          </label>
          <label class="register-field">
            <span>确认密码 <em>*</em></span>
            <input
              v-model="form.confirmPassword"
              class="register-input"
              name="confirmPassword"
              type="password"
              maxlength="72"
              autocomplete="new-password"
              placeholder="再次输入密码"
              :disabled="!registrationEnabled || loading"
              :aria-invalid="Boolean(fieldErrors.confirmPassword)"
              :aria-describedby="describedBy('confirmPassword', 'register-password-rules')"
              @input="clearFieldError('confirmPassword')"
              required
            />
            <p v-if="fieldErrors.confirmPassword" id="register-confirmPassword-error" class="register-field-error">
              {{ fieldErrors.confirmPassword }}
            </p>
          </label>
        </div>

        <button class="register-submit" type="submit" :disabled="!registrationEnabled || loading">
          {{ loading ? '正在注册…' : '注册账号' }}
        </button>
      </form>

      <footer class="register-card__foot">
        <router-link :to="{ name: 'login' }">返回登录</router-link>
        <router-link :to="{ name: 'forgot-password' }">忘记密码？</router-link>
      </footer>
    </div>
  </AuthShell>
</template>

<style scoped>
.register-points {
  margin: 0;
  padding-left: 18px;
  display: grid;
  gap: var(--space-2);
  color: var(--color-sidebar-text);
  font-size: var(--text-sm);
  line-height: 1.7;
}

.register-points li::marker {
  color: var(--color-sidebar-text-muted);
}

.register-card {
  min-width: 0;
}

.register-card__foot {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-4);
  font-size: var(--text-base);
}

.register-card__foot a {
  color: var(--color-primary);
  font-weight: 500;
  text-decoration: none;
}

.register-card__foot a:hover {
  text-decoration: underline;
}

.register-card__foot a:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.register-card__head h2 {
  margin: 0 0 4px;
  font-size: var(--text-xl);
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--color-text-primary);
}

.register-card__head p {
  margin: 0 0 20px;
  color: var(--color-text-tertiary);
  font-size: var(--text-sm);
  line-height: 1.6;
}

.register-card__head p span,
.register-field em {
  color: var(--el-color-danger);
  font-style: normal;
}

.register-alert,
.register-error {
  margin: 0 0 16px;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  line-height: 1.6;
}

.register-alert {
  border: 1px solid var(--color-warning-border);
  background: var(--color-warning-soft);
  color: var(--color-warning);
}

.register-error {
  border: 1px solid var(--color-danger-border);
  background: var(--color-danger-soft);
  color: var(--color-danger);
}

.register-form {
  display: grid;
  gap: 16px;
}

.register-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.register-field {
  display: grid;
  gap: 6px;
  min-width: 0;
}

.register-field > span {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-regular);
}

.register-input {
  width: 100%;
  min-height: 42px;
  padding: 9px 12px;
  border: 1px solid var(--el-border-color);
  border-radius: var(--radius-md);
  background: var(--el-fill-color-blank);
  color: var(--el-text-color-primary);
  font: inherit;
  outline: none;
  transition: border-color var(--motion-fast), box-shadow var(--motion-fast);
}

.register-input:focus {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 3px var(--color-focus-ring);
}

.register-input:disabled {
  cursor: not-allowed;
  opacity: 0.65;
}

.register-input[aria-invalid='true'] {
  border-color: var(--color-danger);
  box-shadow: 0 0 0 3px var(--color-danger-border);
}

.register-field-error {
  margin: 0;
  color: var(--el-color-danger);
  font-size: 12px;
  line-height: 1.55;
}

.register-rules {
  display: grid;
  gap: 6px;
  margin: -4px 0 0;
  padding: 10px 12px;
  border: 1px dashed var(--el-border-color);
  border-radius: var(--radius-md);
  background: var(--el-fill-color-light);
}

.register-rules__title {
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-regular);
}

.register-rules__list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.register-rules__list li {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.register-rules__list li.is-met {
  color: var(--el-color-success);
}

.register-rules__mark {
  font-weight: 700;
}

.register-rules__status {
  margin: 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--el-text-color-secondary);
}

.register-help {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.55;
}

.register-help--block {
  margin: -8px 0 0;
}

.register-submit {
  width: 100%;
  min-height: 42px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--color-primary);
  color: var(--color-bg-surface);
  font: inherit;
  font-size: var(--text-base);
  font-weight: 500;
  cursor: pointer;
  transition: background-color var(--motion-fast);
}

.register-submit:hover:not(:disabled) {
  background: var(--color-primary-hover);
}

.register-submit:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.register-card__foot {
  justify-content: space-between;
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--el-border-color-lighter);
}

@media (max-width: 560px) {
  .register-grid {
    grid-template-columns: 1fr;
  }
}
</style>