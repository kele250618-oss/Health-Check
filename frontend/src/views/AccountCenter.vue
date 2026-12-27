<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import PageHeader from '@/components/PageHeader.vue'
import StatePanel from '@/components/StatePanel.vue'
import { changeMyPassword, updateMyProfile } from '@/api/auth'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import { ROLE_LABELS, firstFieldError } from '@/utils/format'

type PasswordField = 'currentPassword' | 'newPassword' | 'confirmPassword'

const router = useRouter()
const auth = useAuthStore()

const profileForm = reactive({ displayName: auth.user?.displayName ?? '' })
const displayNameError = ref('')
const profileFormError = ref('')
const savingName = ref(false)

const passwordForm = reactive({
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
})
const passwordErrors = reactive<Record<PasswordField, string>>({
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
})
const passwordFormError = ref('')
const savingPassword = ref(false)

const roleLabel = computed(() => {
  const role = auth.user?.role
  return role ? (ROLE_LABELS[role] || role) : '—'
})

watch(
  () => auth.user?.displayName,
  (value) => {
    if (value && !savingName.value) profileForm.displayName = value
  },
)

function validateDisplayName(): string {
  const value = profileForm.displayName.trim()
  if (!value) return '请输入显示名'
  if (value.length > 50) return '显示名不能超过 50 个字符'
  return ''
}

function clearNameError() {
  displayNameError.value = ''
  profileFormError.value = ''
}

async function saveDisplayName() {
  if (savingName.value) return
  displayNameError.value = validateDisplayName()
  profileFormError.value = ''
  if (displayNameError.value) return

  savingName.value = true
  try {
    const updated = await updateMyProfile({ displayName: profileForm.displayName.trim() })
    auth.user = updated
    profileForm.displayName = updated.displayName
    ElMessage.success('显示名已更新')
  } catch (error) {
    if (error instanceof ApiError) {
      const fieldMessage = firstFieldError(error.fieldErrors, 'displayName')
      if (fieldMessage) {
        displayNameError.value = fieldMessage
      } else {
        profileFormError.value = error.message || '保存失败，请稍后重试'
      }
    } else {
      profileFormError.value = '保存失败，请稍后重试'
    }
  } finally {
    savingName.value = false
  }
}

function clearPasswordError(field: PasswordField) {
  passwordErrors[field] = ''
  passwordFormError.value = ''
}

function validatePasswordForm(): boolean {
  passwordErrors.currentPassword = passwordForm.currentPassword ? '' : '请输入当前密码'

  if (!passwordForm.newPassword) {
    passwordErrors.newPassword = '请输入新密码'
  } else if (passwordForm.newPassword.length < 8 || passwordForm.newPassword.length > 72) {
    passwordErrors.newPassword = '密码长度须为 8~72 位'
  } else {
    passwordErrors.newPassword = ''
  }

  if (!passwordForm.confirmPassword) {
    passwordErrors.confirmPassword = '请再次输入新密码'
  } else if (
    passwordForm.newPassword &&
    passwordForm.confirmPassword !== passwordForm.newPassword
  ) {
    passwordErrors.confirmPassword = '两次输入的新密码不一致'
  } else {
    passwordErrors.confirmPassword = ''
  }

  return !passwordErrors.currentPassword && !passwordErrors.newPassword && !passwordErrors.confirmPassword
}

function resetPasswordForm() {
  passwordForm.currentPassword = ''
  passwordForm.newPassword = ''
  passwordForm.confirmPassword = ''
  passwordErrors.currentPassword = ''
  passwordErrors.newPassword = ''
  passwordErrors.confirmPassword = ''
  passwordFormError.value = ''
}

function applyPasswordApiError(error: ApiError) {
  let matchedField = false
  for (const field of ['currentPassword', 'newPassword', 'confirmPassword'] as const) {
    const message = firstFieldError(error.fieldErrors, field)
    if (message) {
      passwordErrors[field] = message
      matchedField = true
    }
  }
  if (!matchedField && error.code === 'INVALID_CURRENT_PASSWORD') {
    passwordErrors.currentPassword = error.message
    matchedField = true
  }
  if (!matchedField && error.code === 'PASSWORD_UNCHANGED') {
    passwordErrors.newPassword = error.message
    matchedField = true
  }
  if (!matchedField) {
    passwordFormError.value =
      error.status === 403
        ? error.message || '当前会话校验失败，请刷新页面后重试'
        : error.message || '修改失败，请稍后重试'
  }
}

async function submitPassword() {
  if (savingPassword.value) return
  passwordFormError.value = ''
  if (!validatePasswordForm()) return

  savingPassword.value = true
  try {
    await changeMyPassword({
      currentPassword: passwordForm.currentPassword,
      newPassword: passwordForm.newPassword,
      confirmPassword: passwordForm.confirmPassword,
    })
    ElMessage.success('密码已修改，请重新登录')
    resetPasswordForm()
    try {
      await auth.logout()
    } catch {
      // 本地登录态已在 auth.logout 中清理，退出接口失败不阻塞回到登录页
    }
    await router.replace({ name: 'login' })
  } catch (error) {
    if (error instanceof ApiError) {
      applyPasswordApiError(error)
    } else {
      passwordFormError.value = '修改失败，请稍后重试'
    }
  } finally {
    savingPassword.value = false
  }
}

function goLogin() {
  void router.replace({ name: 'login' })
}
</script>

<template>
  <div class="account-page">
    <PageHeader
      eyebrow="账号"
      title="个人中心"
      description="查看账号信息，修改显示名与登录密码；登录名和角色由管理员维护。"
    />

    <StatePanel
      v-if="!auth.user"
      type="empty"
      title="未登录或账号不可用"
      description="请重新登录后进入个人中心。"
    >
      <el-button type="primary" @click="goLogin">前往登录</el-button>
    </StatePanel>

    <template v-else>
      <div class="account-grid">
        <section class="hc-card hc-card--padded account-card" aria-labelledby="account-info-title">
          <div class="section-head">
            <div>
              <h2 id="account-info-title">账号信息</h2>
              <p>登录名和角色由管理员维护，不可自行修改；显示名可自行更新。</p>
            </div>
          </div>

          <dl class="account-meta">
            <div>
              <dt>登录名</dt>
              <dd class="mono">{{ auth.user.login }}</dd>
            </div>
            <div>
              <dt>角色</dt>
              <dd>{{ roleLabel }}</dd>
            </div>
            <div>
              <dt>角色说明</dt>
              <dd>不可自行修改，如需调整请联系管理员</dd>
            </div>
          </dl>

          <el-form
            class="account-form"
            :model="profileForm"
            label-position="top"
            @submit.prevent="saveDisplayName"
          >
            <el-form-item label="显示名" :error="displayNameError" prop="displayName">
              <el-input
                id="account-display-name"
                v-model="profileForm.displayName"
                name="displayName"
                autocomplete="name"
                aria-required="true"
                placeholder="请输入 1～50 个字符的显示名"
                :disabled="savingName"
                @input="clearNameError"
                @keyup.enter="saveDisplayName"
              />
            </el-form-item>
            <p v-if="profileFormError" class="account-form__error" role="alert">{{ profileFormError }}</p>
            <div class="account-form__actions">
              <el-button
                type="primary"
                :loading="savingName"
                :disabled="savingName"
                native-type="button"
                @click="saveDisplayName"
              >
                保存显示名
              </el-button>
            </div>
          </el-form>
        </section>

        <section class="hc-card hc-card--padded account-card" aria-labelledby="account-password-title">
          <div class="section-head">
            <div>
              <h2 id="account-password-title">修改密码</h2>
              <p>修改成功后需要重新登录，请使用新密码登录。</p>
            </div>
          </div>

          <el-form
            class="account-form"
            :model="passwordForm"
            label-position="top"
            @submit.prevent="submitPassword"
          >
            <el-form-item label="当前密码" :error="passwordErrors.currentPassword" prop="currentPassword">
              <el-input
                id="account-current-password"
                v-model="passwordForm.currentPassword"
                name="currentPassword"
                type="password"
                show-password
                autocomplete="current-password"
                aria-required="true"
                placeholder="请输入当前密码"
                :disabled="savingPassword"
                @input="clearPasswordError('currentPassword')"
                @keyup.enter="submitPassword"
              />
            </el-form-item>
            <el-form-item label="新密码" :error="passwordErrors.newPassword" prop="newPassword">
              <el-input
                id="account-new-password"
                v-model="passwordForm.newPassword"
                name="newPassword"
                type="password"
                show-password
                autocomplete="new-password"
                aria-required="true"
                placeholder="请输入 8～72 位新密码"
                :disabled="savingPassword"
                @input="clearPasswordError('newPassword')"
                @keyup.enter="submitPassword"
              />
            </el-form-item>
            <el-form-item label="确认新密码" :error="passwordErrors.confirmPassword" prop="confirmPassword">
              <el-input
                id="account-confirm-password"
                v-model="passwordForm.confirmPassword"
                name="confirmPassword"
                type="password"
                show-password
                autocomplete="new-password"
                aria-required="true"
                placeholder="请再次输入新密码"
                :disabled="savingPassword"
                @input="clearPasswordError('confirmPassword')"
                @keyup.enter="submitPassword"
              />
            </el-form-item>
            <p v-if="passwordFormError" class="account-form__error" role="alert">{{ passwordFormError }}</p>
            <div class="account-form__actions">
              <el-button
                type="primary"
                :loading="savingPassword"
                :disabled="savingPassword"
                native-type="button"
                @click="submitPassword"
              >
                修改密码
              </el-button>
            </div>
          </el-form>
        </section>
      </div>

      <p class="account-hint">
        密码须为 8～72 位；修改成功后该账号的其他已登录会话会失效，当前页面会退出并要求使用新密码重新登录。本页面不提供管理员重置密码、找回密码或强制首次改密。
      </p>
    </template>
  </div>
</template>

<style scoped>
.account-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.account-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4);
  align-items: start;
}

.account-card {
  min-width: 0;
}

.account-card .section-head {
  margin-bottom: var(--space-3);
}

.account-meta {
  display: grid;
  gap: var(--space-3);
  margin: 0 0 var(--space-4);
  padding: 0;
}

.account-meta > div {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-4);
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--color-border-light);
}

.account-meta > div:last-child {
  padding-bottom: 0;
  border-bottom: 0;
}

.account-meta dt {
  flex: 0 0 auto;
  color: var(--color-text-tertiary);
  font-size: var(--text-sm);
}

.account-meta dd {
  margin: 0;
  min-width: 0;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  line-height: 1.5;
  text-align: right;
  overflow-wrap: anywhere;
}

.account-form {
  display: flex;
  flex-direction: column;
}

.account-form__actions {
  display: flex;
  justify-content: flex-end;
  margin-top: var(--space-1);
}

.account-form__error {
  margin: 0 0 var(--space-3);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-danger-border);
  border-radius: var(--radius-md);
  background: var(--color-danger-soft);
  color: var(--color-danger);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.account-hint {
  margin: 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.6;
}

@media (max-width: 900px) {
  .account-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 480px) {
  .account-meta > div {
    flex-direction: column;
    gap: var(--space-1);
  }

  .account-meta dd {
    text-align: left;
  }

  .account-form__actions {
    justify-content: stretch;
  }

  .account-form__actions :deep(.el-button) {
    width: 100%;
  }
}
</style>
