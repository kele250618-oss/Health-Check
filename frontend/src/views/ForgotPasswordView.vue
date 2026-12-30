<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { confirmPasswordReset, fetchPublicAuthConfig, requestPasswordReset } from '@/api/auth'
import { ApiError } from '@/api/http'
import type { PasswordResetChannel, PublicAuthConfig } from '@/api/types'

const route = useRoute()
const router = useRouter()
const config = ref<PublicAuthConfig | null>(null)
const step = ref<1 | 2>(1)
const loading = ref(false)
const formError = ref('')
const infoMessage = ref('')
const cooldown = ref(0)
const formEl = ref<HTMLFormElement | null>(null)
let timer: number | undefined

const form = reactive({
  identifier: '',
  channel: 'EMAIL' as PasswordResetChannel,
  code: '',
  newPassword: '',
  confirmPassword: '',
})

const emailAvailable = computed(() => config.value?.emailAvailable !== false)
const smsAvailable = computed(() => config.value?.smsAvailable !== false)
const selectedAvailable = computed(() =>
  form.channel === 'EMAIL' ? emailAvailable.value : smsAvailable.value,
)
const channelLabel = computed(() => (form.channel === 'EMAIL' ? '邮箱' : '短信'))
const ttlMinutes = computed(() => config.value?.codeTtlMinutes ?? 10)
const devLogHint = computed(() => config.value?.devLogDelivery === true)
const guideText = computed(() => {
  const role = typeof route.query.role === 'string' ? route.query.role : ''
  if (role === 'student') return '学生：联系任课教师或院系教务登记，由系统管理员核验身份后重置临时密码。'
  if (role === 'teacher') return '教师：联系所在院系教务或教学负责人登记，由系统管理员重置临时密码。'
  if (role === 'admin') return '管理员：联系其他管理员或信息化主管部门处理，不能自行重置当前账号。'
  return '通用：联系任课教师、院系教务或系统管理员登记，由系统管理员核验身份后重置临时密码。'
})

onMounted(async () => {
  try {
    config.value = await fetchPublicAuthConfig()
    if (!emailAvailable.value && smsAvailable.value) {
      form.channel = 'SMS'
    }
  } catch {
    // 配置读取失败时允许提交，由后端返回实际通道可用状态
  }
})

onBeforeUnmount(() => {
  if (timer) window.clearInterval(timer)
})

async function focusField(field: string): Promise<void> {
  await nextTick()
  const target = formEl.value?.querySelector<HTMLElement>(`[name="${field}"]:not(:disabled)`)
    ?? formEl.value?.querySelector<HTMLElement>(`[name="${field}"]`)
  target?.focus()
}

function focusServerField(error: unknown, fields: readonly string[]): void {
  if (!(error instanceof ApiError)) return
  const field = error.fieldErrors.find((item) => fields.includes(item.field))?.field
  if (field) void focusField(field)
}

function startCooldown() {
  cooldown.value = Math.max(1, config.value?.resendCooldownSeconds ?? 60)
  if (timer) window.clearInterval(timer)
  timer = window.setInterval(() => {
    cooldown.value -= 1
    if (cooldown.value <= 0 && timer) {
      window.clearInterval(timer)
      timer = undefined
    }
  }, 1000)
}

async function submitRequest() {
  if (loading.value) return
  formError.value = ''
  infoMessage.value = ''
  if (!form.identifier.trim()) {
    formError.value = '请输入账号、邮箱或手机号。'
    await focusField('identifier')
    return
  }
  if (!selectedAvailable.value) {
    formError.value = `${channelLabel.value}找回暂未配置，请选择其他方式或联系管理员。`
    await focusField('channel')
    return
  }
  loading.value = true
  let movedToStep2 = false
  let serverError: unknown = null
  try {
    const result = await requestPasswordReset({
      identifier: form.identifier.trim(),
      channel: form.channel,
    })
    infoMessage.value = devLogHint.value
      ? `${result.message} 演示环境未配置邮件/短信时，验证码会写入后端日志。`
      : result.message
    step.value = 2
    startCooldown()
    movedToStep2 = true
  } catch (error) {
    formError.value = error instanceof Error ? error.message : '验证码发送失败，请稍后重试'
    serverError = error
  } finally {
    loading.value = false
  }
  if (movedToStep2) {
    // 等 loading 解除与第二步表单渲染完成后再聚焦验证码输入框
    await nextTick()
    await focusField('code')
  } else if (serverError) {
    focusServerField(serverError, ['identifier', 'channel'])
  }
}

async function submitConfirm() {
  if (loading.value) return
  formError.value = ''
  if (!/^\d{6}$/.test(form.code.trim())) {
    formError.value = '请输入 6 位数字验证码。'
    await focusField('code')
    return
  }
  if (form.newPassword.length < 8 || form.newPassword.length > 72) {
    formError.value = '新密码长度须为 8~72 位。'
    await focusField('newPassword')
    return
  }
  if (form.newPassword !== form.confirmPassword) {
    formError.value = '两次输入的新密码不一致。'
    await focusField('confirmPassword')
    return
  }
  loading.value = true
  let serverError: unknown = null
  try {
    await confirmPasswordReset({
      identifier: form.identifier.trim(),
      channel: form.channel,
      code: form.code.trim(),
      newPassword: form.newPassword,
      confirmPassword: form.confirmPassword,
    })
    await router.replace({ name: 'login', query: { reset: '1' } })
  } catch (error) {
    formError.value = error instanceof Error ? error.message : '密码重置失败，请稍后重试'
    serverError = error
  } finally {
    loading.value = false
  }
  if (serverError) {
    focusServerField(serverError, ['identifier', 'channel', 'code', 'newPassword', 'confirmPassword'])
  }
}

function changeAccount() {
  step.value = 1
  form.code = ''
  form.newPassword = ''
  form.confirmPassword = ''
  formError.value = ''
  infoMessage.value = ''
}
</script>

<template>
  <main class="reset-page" aria-labelledby="reset-title">
    <section class="reset-intro">
      <span class="reset-eyebrow">FitInsight · 账号安全</span>
      <h1 id="reset-title">忘记密码</h1>
      <p>
        输入注册时填写的账号、邮箱或手机号，选择已绑定的联系方式接收 6 位验证码，验证后设置新密码。
      </p>
      <ul class="reset-points">
        <li>验证码 {{ ttlMinutes }} 分钟内有效，只能使用一次。</li>
        <li>重置成功后，该账号其他已登录会话会自动失效。</li>
        <li>未绑定邮箱或手机号时，可展开下方线下办理指引。</li>
      </ul>

      <details class="reset-guide">
        <summary>无法自助找回？查看按角色线下指引</summary>
        <div class="reset-guide__body">
          <p>以下指引仅说明线下联络方式，不查询账号、不调用接口：</p>
          <p class="reset-guide__current" role="status">{{ guideText }}</p>
          <ul>
            <li><router-link :to="{ name: 'forgot-password', query: { role: 'student' } }">学生指引</router-link></li>
            <li><router-link :to="{ name: 'forgot-password', query: { role: 'teacher' } }">教师指引</router-link></li>
            <li><router-link :to="{ name: 'forgot-password', query: { role: 'admin' } }">管理员指引</router-link></li>
            <li><router-link :to="{ name: 'forgot-password' }">通用指引</router-link></li>
          </ul>
        </div>
      </details>

      <div class="reset-links">
        <router-link :to="{ name: 'login' }">返回登录</router-link>
        <router-link :to="{ name: 'register' }">没有账号？立即注册</router-link>
      </div>
    </section>

    <section class="reset-card">
      <header class="reset-card__head">
        <div>
          <h2>{{ step === 1 ? '获取验证码' : '验证并重置密码' }}</h2>
          <p v-if="step === 1">支持邮箱或短信验证码自助找回。</p>
          <p v-else>
            正在为 <strong>{{ form.identifier }}</strong> 通过{{ channelLabel }}验证码重置密码。
          </p>
        </div>
      </header>

      <p v-if="infoMessage" class="reset-info" role="status" aria-live="polite">{{ infoMessage }}</p>
      <p v-if="formError" id="reset-error" class="reset-error" role="alert">{{ formError }}</p>

      <form v-if="step === 1" ref="formEl" class="reset-form" novalidate :aria-busy="loading" @submit.prevent="submitRequest">
        <label class="reset-field">
          <span>账号 / 邮箱 / 手机号</span>
          <input
            v-model="form.identifier"
            class="reset-input"
            name="identifier"
            maxlength="120"
            autocomplete="username"
            placeholder="请输入登录名、注册邮箱或手机号"
            :disabled="loading"
            :aria-invalid="Boolean(formError)"
            :aria-describedby="formError ? 'reset-error' : undefined"
            required
          />
        </label>

        <fieldset class="reset-channels">
          <legend>找回方式</legend>
          <label class="reset-channel" :class="{ 'is-disabled': !emailAvailable }">
            <input v-model="form.channel" type="radio" name="channel" value="EMAIL" :disabled="!emailAvailable || loading" :aria-describedby="formError ? 'reset-error' : undefined" />
            <span>
              <strong>邮箱验证码</strong>
              <small>{{ emailAvailable ? '发送到账号绑定的邮箱' : '邮箱通道暂未配置' }}</small>
            </span>
          </label>
          <label class="reset-channel" :class="{ 'is-disabled': !smsAvailable }">
            <input v-model="form.channel" type="radio" name="channel" value="SMS" :disabled="!smsAvailable || loading" />
            <span>
              <strong>短信验证码</strong>
              <small>{{ smsAvailable ? '发送到账号绑定的手机号' : '短信通道暂未配置' }}</small>
            </span>
          </label>
        </fieldset>

        <button class="reset-submit" type="submit" :disabled="loading || !selectedAvailable">
          {{ loading ? '正在发送…' : '发送验证码' }}
        </button>
      </form>

      <form v-else ref="formEl" class="reset-form" novalidate :aria-busy="loading" @submit.prevent="submitConfirm">
        <label class="reset-field">
          <span>6 位验证码</span>
          <input
            v-model="form.code"
            class="reset-input reset-input--code"
            name="code"
            inputmode="numeric"
            maxlength="6"
            autocomplete="one-time-code"
            placeholder="请输入验证码"
            :disabled="loading"
            :aria-invalid="Boolean(formError)"
            :aria-describedby="formError ? 'reset-error' : undefined"
            required
          />
        </label>

        <label class="reset-field">
          <span>新密码</span>
          <input
            v-model="form.newPassword"
            class="reset-input"
            name="newPassword"
            type="password"
            maxlength="72"
            autocomplete="new-password"
            placeholder="8~72 位新密码"
            :disabled="loading"
            :aria-invalid="Boolean(formError)"
            :aria-describedby="formError ? 'reset-error' : undefined"
            required
          />
        </label>
        <label class="reset-field">
          <span>确认新密码</span>
          <input
            v-model="form.confirmPassword"
            class="reset-input"
            name="confirmPassword"
            type="password"
            maxlength="72"
            autocomplete="new-password"
            placeholder="再次输入新密码"
            :disabled="loading"
            :aria-invalid="Boolean(formError)"
            :aria-describedby="formError ? 'reset-error' : undefined"
            required
          />
        </label>

        <div class="reset-resend">
          <button
            type="button"
            class="reset-text-btn"
            :disabled="loading || cooldown > 0 || !selectedAvailable"
            @click="submitRequest"
          >
            {{ cooldown > 0 ? `${cooldown} 秒后可重新发送` : '重新发送验证码' }}
          </button>
          <button type="button" class="reset-text-btn" :disabled="loading" @click="changeAccount">
            更换账号 / 方式
          </button>
        </div>

        <button class="reset-submit" type="submit" :disabled="loading">
          {{ loading ? '正在提交…' : '重置密码' }}
        </button>
      </form>

      <footer class="reset-card__foot">
        <router-link :to="{ name: 'login' }">返回登录</router-link>
        <router-link :to="{ name: 'register' }">注册新账号</router-link>
      </footer>
    </section>
  </main>
</template>

<style scoped>
.reset-page {
  min-height: 100dvh;
  display: grid;
  grid-template-columns: minmax(0, 0.85fr) minmax(400px, 1fr);
  gap: clamp(24px, 5vw, 72px);
  align-items: center;
  padding: clamp(24px, 5vw, 56px);
  background:
    radial-gradient(circle at 14% 20%, rgba(45, 183, 169, 0.15), transparent 38%),
    radial-gradient(circle at 86% 84%, rgba(49, 95, 189, 0.14), transparent 42%),
    var(--el-bg-color-page);
}

.reset-intro {
  max-width: 540px;
  justify-self: end;
}

.reset-eyebrow {
  display: inline-block;
  margin-bottom: 14px;
  color: var(--el-color-primary);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.14em;
}

.reset-intro h1 {
  margin: 0 0 14px;
  font-size: clamp(30px, 4vw, 44px);
  letter-spacing: -0.03em;
}

.reset-intro p {
  margin: 0 0 18px;
  color: var(--el-text-color-secondary);
  line-height: 1.8;
}

.reset-points {
  margin: 0 0 18px;
  padding-left: 18px;
  display: grid;
  gap: 7px;
  color: var(--el-text-color-regular);
  line-height: 1.65;
}

.reset-guide {
  margin-bottom: 20px;
  padding: 12px 14px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
  background: var(--el-bg-color);
  font-size: 13px;
}

.reset-guide summary {
  cursor: pointer;
  font-weight: 600;
}

.reset-guide__body {
  margin-top: 10px;
  color: var(--el-text-color-secondary);
  line-height: 1.7;
}

.reset-guide__body ul {
  margin: 6px 0 0;
  padding-left: 18px;
  display: grid;
  gap: 4px;
}

.reset-guide__body a,
.reset-links a,
.reset-card__foot a {
  color: var(--el-color-primary);
  text-decoration: none;
}

.reset-guide__body a:hover,
.reset-links a:hover,
.reset-card__foot a:hover {
  text-decoration: underline;
}

.reset-links,
.reset-card__foot {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  font-size: 14px;
}

.reset-card {
  width: min(100%, 520px);
  justify-self: start;
  padding: clamp(24px, 4vw, 36px);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 20px;
  background: var(--el-bg-color);
  box-shadow: 0 24px 60px rgba(31, 45, 61, 0.1);
}

.reset-card__head h2 {
  margin: 0 0 4px;
  font-size: 22px;
  letter-spacing: -0.02em;
}

.reset-card__head p {
  margin: 0 0 20px;
  color: var(--el-text-color-secondary);
  font-size: 14px;
  line-height: 1.6;
}

.reset-info,
.reset-error {
  margin: 0 0 16px;
  padding: 10px 12px;
  border-radius: 10px;
  font-size: 13px;
  line-height: 1.6;
}

.reset-info {
  border: 1px solid rgba(34, 197, 94, 0.3);
  background: rgba(34, 197, 94, 0.08);
  color: var(--el-text-color-primary);
}

.reset-error {
  border: 1px solid rgba(239, 68, 68, 0.28);
  background: rgba(239, 68, 68, 0.08);
  color: var(--el-color-danger);
}

.reset-form {
  display: grid;
  gap: 15px;
}

.reset-field {
  display: grid;
  gap: 6px;
}

.reset-field > span,
.reset-channels legend {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-regular);
}

.reset-input {
  width: 100%;
  min-height: 42px;
  padding: 9px 12px;
  border: 1px solid var(--el-border-color);
  border-radius: 10px;
  background: var(--el-fill-color-blank);
  color: var(--el-text-color-primary);
  font: inherit;
  outline: none;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.reset-input:focus {
  border-color: var(--el-color-primary);
  box-shadow: 0 0 0 3px rgba(64, 158, 255, 0.16);
}

.reset-input--code {
  letter-spacing: 0.32em;
  font-size: 18px;
}

.reset-channels {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  border: 0;
}

.reset-channel {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color);
  border-radius: 10px;
  cursor: pointer;
}

.reset-channel.is-disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.reset-channel span {
  display: grid;
  gap: 2px;
}

.reset-channel small {
  color: var(--el-text-color-secondary);
}

.reset-resend {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.reset-text-btn {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--el-color-primary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.reset-text-btn:disabled {
  color: var(--el-text-color-disabled);
  cursor: not-allowed;
}

.reset-submit {
  width: 100%;
  min-height: 44px;
  border: 0;
  border-radius: 10px;
  background: var(--el-color-primary);
  color: #fff;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  transition: filter 0.2s ease, transform 0.2s ease;
}

.reset-submit:hover:not(:disabled) {
  filter: brightness(1.05);
  transform: translateY(-1px);
}

.reset-submit:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.reset-card__foot {
  justify-content: space-between;
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--el-border-color-lighter);
}

@media (max-width: 900px) {
  .reset-page {
    grid-template-columns: 1fr;
    align-content: start;
  }

  .reset-intro,
  .reset-card {
    justify-self: stretch;
    max-width: none;
    width: 100%;
  }
}
</style>