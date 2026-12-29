<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch, type Component } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  ArrowRight,
  Calendar,
  Check,
  Collection,
  Connection,
  DataAnalysis,
  Document,
  EditPen,
  FirstAidKit,
  Histogram,
  KnifeFork,
  Loading,
  Location,
  Memo,
  Minus,
  Monitor,
  Moon,
  Odometer,
  Setting,
  Sunny,
  SwitchButton,
  TrendCharts,
  User,
} from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import StatePanel from '@/components/StatePanel.vue'
import NotificationPreferencesDialog from '@/components/NotificationPreferencesDialog.vue'
import { changeMyPassword, fetchDashboard, updateMyProfile } from '@/api/auth'
import { ApiError } from '@/api/http'
import {
  getUnreadCount,
  listNotifications,
  markNotificationRead,
  NOTIFICATION_TYPE_LABELS,
  type NotificationItem,
} from '@/api/notification'
import { listConsents, type ConsentView } from '@/api/growth'
import { useTheme, type ThemeMode } from '@/composables/useTheme'
import { useAuthStore } from '@/stores/auth'
import { ROLE_LABELS, firstFieldError, formatDateTime, formatRelativeTime } from '@/utils/format'

type AccountTabKey = 'profile' | 'security' | 'notifications' | 'data' | 'privacy'
type PasswordField = 'currentPassword' | 'newPassword' | 'confirmPassword'
type DashboardMetricKey = string

interface AccountTab {
  key: AccountTabKey
  label: string
}

interface ShortcutItem {
  key: string
  label: string
  description: string
  to: string
  icon: Component
}

interface DashboardMetric {
  key: DashboardMetricKey
  label: string
  hint: string
  value: number
}

const tabs: ReadonlyArray<AccountTab> = [
  { key: 'profile', label: '个人资料' },
  { key: 'security', label: '账号安全' },
  { key: 'notifications', label: '消息与偏好' },
  { key: 'data', label: '我的数据' },
  { key: 'privacy', label: '隐私与帮助' },
]

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const {
  mode: themeMode,
  setMode: setThemeMode,
} = useTheme()

const THEME_OPTIONS: ReadonlyArray<{
  value: ThemeMode
  label: string
  description: string
  icon: Component
}> = [
  { value: 'system', label: '跟随系统', description: '按设备系统设置自动切换', icon: Monitor },
  { value: 'light', label: '浅色', description: '始终使用浅色界面', icon: Sunny },
  { value: 'dark', label: '深色', description: '始终使用深色界面', icon: Moon },
]

const ROLE_DESCRIPTIONS: Record<string, string> = {
  STUDENT: '学生：查看本人成绩、训练与饮食参考；身份与体测分组信息由管理员维护，不可自行修改。',
  TEACHER: '教师：组织授权班级体测、成绩复核与成长治理；身份信息由管理员维护，不可自行修改。',
  ADMIN: '管理员：维护账号、班级、项目、评分规则与系统配置；身份信息由管理员维护，不可自行修改。',
  GENERAL_USER: '普通用户：可查看普通用户首页、个人中心与站内通知；不开放校内体测成绩、班级与学生个人数据。',
  ACADEMIC_AFFAIRS: '院系教务：可查看院系教务首页、个人中心与站内通知；学生成绩、班级授权与账号治理仍由任课教师和管理员处理。',
}

const shortcutItems = computed<ShortcutItem[]>(() => {
  if (auth.role === 'STUDENT') {
    return [
      { key: 'student-home', label: '我的体质档案', description: '查看最近一次已发布成绩与各项目分解', to: '/student', icon: Odometer },
      { key: 'student-history', label: '历史成绩与对比', description: '查看历史记录与可比趋势', to: '/student/history', icon: TrendCharts },
      { key: 'student-plan', label: '训练计划与打卡', description: '查看训练计划并记录完成情况', to: '/student/growth/plan', icon: Calendar },
      { key: 'student-training', label: '健康筛查与训练指南', description: '查看健康筛查风险与训练注意事项', to: '/student/ext/training', icon: FirstAidKit },
      { key: 'student-meals', label: '饮食营养参考', description: '查看日常与外出就餐营养参考', to: '/student/growth/meals', icon: KnifeFork },
      { key: 'student-venues', label: '附近运动场所', description: '按当前位置查找附近可运动场所', to: '/student/ext/venues', icon: Location },
      { key: 'student-consents', label: '授权设置', description: '管理训练、营养与画像相关授权', to: '/student/growth/consents', icon: Setting },
    ]
  }
  if (auth.role === 'TEACHER') {
    return [
      { key: 'teacher-home', label: '学生成绩登记', description: '进入授权班级的成绩录入与批次管理', to: '/teacher', icon: Histogram },
      { key: 'teacher-adjustments', label: '计划调整审核', description: '审核学生训练计划调整申请', to: '/teacher/growth/adjustments', icon: EditPen },
      { key: 'teacher-reviews', label: '周报解释复核', description: '复核学生周报解释内容', to: '/teacher/growth/reviews', icon: Memo },
      { key: 'teacher-templates', label: '训练模板治理', description: '审核与维护训练模板', to: '/teacher/growth/templates', icon: Setting },
      { key: 'teacher-prescriptions', label: '训练处方复核', description: '复核外部扩展训练处方', to: '/teacher/ext/prescriptions', icon: FirstAidKit },
      { key: 'teacher-class', label: '班级成长汇总', description: '查看授权班级成长汇总', to: '/teacher/growth/class', icon: DataAnalysis },
    ]
  }
  if (auth.role === 'ADMIN') {
    return [
      { key: 'admin-home', label: '系统治理台', description: '查看全局治理概览', to: '/admin', icon: Odometer },
      { key: 'admin-analytics', label: '统计分析与可视化', description: '查看全校统计分析与图表', to: '/admin/analytics', icon: DataAnalysis },
      { key: 'admin-users', label: '账号管理', description: '维护账号、角色与班级归属', to: '/admin/users', icon: User },
      { key: 'admin-classes', label: '班级与授权', description: '维护班级与教师授权', to: '/admin/classes', icon: Collection },
      { key: 'admin-audit', label: '审计日志', description: '查看系统操作审计记录', to: '/admin/audit', icon: Document },
      { key: 'admin-model', label: '模型接入与切换控制台', description: '查看模型渠道与灰度开关', to: '/admin/ext/model-console', icon: Connection },
    ]
  }
  if (auth.role === 'GENERAL_USER') {
    return [
      { key: 'general-home', label: '普通用户首页', description: '查看普通用户可用的功能说明', to: '/general', icon: Odometer },
      { key: 'account-security', label: '账号安全', description: '修改当前账号密码', to: '/account?tab=security', icon: Setting },
    ]
  }
  if (auth.role === 'ACADEMIC_AFFAIRS') {
    return [
      { key: 'academic-home', label: '院系教务首页', description: '查看院系教务角色说明与可用入口', to: '/academic-affairs', icon: Collection },
      { key: 'account-security', label: '账号安全', description: '修改当前账号密码', to: '/account?tab=security', icon: Setting },
    ]
  }
  return []
})

const dashboardMetricDescriptors = computed<ReadonlyArray<{ key: string; label: string; hint: string }>>(() => {
  if (auth.role === 'STUDENT') {
    return [
      { key: 'publishedTests', label: '已发布体测', hint: '当前生效的已发布成绩记录' },
      { key: 'openBatches', label: '开放批次', hint: '当前可参与或查看的体测批次' },
      { key: 'pendingExemptions', label: '待审免测', hint: '本人提交且仍在审核中的免测申请' },
    ]
  }
  if (auth.role === 'TEACHER') {
    return [
      { key: 'classes', label: '授权班级', hint: '管理员已授权的班级数量' },
      { key: 'students', label: '学生人数', hint: '授权班级内的学生数量' },
      { key: 'scoredTests', label: '待复核成绩', hint: '已评分，等待复核的记录' },
      { key: 'pendingExemptions', label: '待审核免测', hint: '授权班级内待处理的免测申请' },
    ]
  }
  if (auth.role === 'ADMIN') {
    return [
      { key: 'users', label: '账号总数', hint: '系统内全部账号数量' },
      { key: 'classes', label: '班级数', hint: '系统内班级总数' },
      { key: 'tests', label: '体测记录', hint: '系统内全部体测记录' },
      { key: 'enabledRuleSets', label: '已启用规则版本', hint: '可用于正式评分的规则版本' },
    ]
  }
  return []
})

const faqs = [
  {
    question: '忘记密码或修改密码后为什么要重新登录？',
    answer:
      '如忘记密码，可在登录页「忘记密码」使用账号已绑定的邮箱或手机号通过验证码自助重置；未绑定联系方式或无法自助找回时，联系任课教师、院系教务或系统管理员线下登记，由系统管理员核验身份后重置密码并发放临时密码。首次登录后须先修改密码；修改密码或自助重置后，当前账号的其他已登录会话会失效，需要使用新密码重新登录。',
  },
  {
    question: '显示名怎么改？',
    answer:
      '在“个人资料”页签修改显示名并保存，显示名需为 1～50 个字符。登录名、角色等身份信息不能在此修改。',
  },
  {
    question: '为什么性别、年级、班级不能改？',
    answer:
      '这些字段影响国标分组、体测归属与成绩统计，由管理员和院系维护。如发现信息有误，请联系管理员或所在院系更正。',
  },
  {
    question: '通知在哪里看？',
    answer:
      '顶部铃铛可查看最近公告与通知；通知中心页面可筛选、分页查看全部站内通知；在“消息与偏好”页签可设置通知偏好与免打扰。',
  },
  {
    question: '学生授权在哪里设置？',
    answer:
      '学生可在“隐私与帮助”页签查看授权状态摘要，或直接前往“授权设置”页面管理训练、营养与画像相关授权。',
  },
  {
    question: '附近运动场所的位置是否保存？',
    answer:
      '定位仅用于当次附近场所查询，不保存实时位置；页面只展示本次查询结果与图片说明。',
  },
]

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
const loggingOut = ref(false)

const notificationsLoading = ref(false)
const notificationsLoaded = ref(false)
const notificationsError = ref('')
const notificationActionError = ref('')
const notificationBusyId = ref<number | null>(null)
const notificationPreferencesVisible = ref(false)
const unreadCount = ref(0)
const recentNotifications = ref<NotificationItem[]>([])

const dashboardLoading = ref(false)
const dashboardLoaded = ref(false)
const dashboardError = ref('')
const dashboardSource = ref<Record<string, number>>({})

const consentsLoading = ref(false)
const consentsLoaded = ref(false)
const consentsError = ref('')
const consents = ref<ConsentView[]>([])

const mustChangePassword = computed(() => auth.user?.mustChangePassword === true)
const tablistRef = ref<HTMLElement | null>(null)
const activeTab = ref<AccountTabKey>(mustChangePassword.value ? 'security' : normalizeTab(route.query.tab))

const roleLabel = computed(() => {
  const role = auth.user?.role
  return role ? (ROLE_LABELS[role] || role) : '—'
})

const roleDescription = computed(() => {
  const role = auth.user?.role
  return role ? (ROLE_DESCRIPTIONS[role] || '身份信息由管理员维护，不可自行修改。') : '—'
})

const userInitial = computed(() => {
  const name = auth.user?.displayName?.trim() || ''
  const first = Array.from(name)[0]
  return first || '—'
})

const nameChanged = computed(() => (profileForm.displayName.trim() || '') !== (auth.user?.displayName || ''))

const currentThemeLabel = computed(
  () => THEME_OPTIONS.find((option) => option.value === themeMode.value)?.label || '跟随系统',
)

const passwordRules = computed(() => {
  const value = passwordForm.newPassword
  return [
    {
      key: 'length',
      label: '至少 8 位',
      met: value.length >= 8,
    },
    {
      key: 'mix',
      label: '建议同时包含字母与数字',
      met: value.length > 0 && /[A-Za-z]/.test(value) && /\d/.test(value),
    },
    {
      key: 'different',
      label: '建议与登录名不同',
      met: value.length > 0 && value !== (auth.user?.login || ''),
    },
  ]
})

const passwordStrength = computed(() => {
  const value = passwordForm.newPassword
  const lengthMet = passwordRules.value[0]?.met ?? false
  const mixMet = passwordRules.value[1]?.met ?? false
  const differentMet = passwordRules.value[2]?.met ?? false
  const allSatisfied = lengthMet && mixMet && differentMet
  if (!value) return { label: '弱', tone: 'weak', allSatisfied: false }
  if (allSatisfied) return { label: '强', tone: 'strong', allSatisfied: true }
  if (lengthMet && (mixMet || differentMet)) {
    return { label: '中', tone: 'medium', allSatisfied: false }
  }
  return { label: '弱', tone: 'weak', allSatisfied: false }
})

const visibleMetrics = computed<DashboardMetric[]>(() => {
  const source = dashboardSource.value
  return dashboardMetricDescriptors.value
    .filter((item) => typeof source[item.key] === 'number')
    .map((item) => ({ ...item, value: source[item.key] }))
})

function normalizeTab(value: unknown): AccountTabKey {
  const candidate = Array.isArray(value) ? value[0] : value
  return typeof candidate === 'string' && tabs.some((tab) => tab.key === candidate)
    ? (candidate as AccountTabKey)
    : 'profile'
}

function tabId(key: AccountTabKey): string {
  return `account-tab-${key}`
}

function panelId(key: AccountTabKey): string {
  return `account-panel-${key}`
}

function selectTab(key: AccountTabKey) {
  if (mustChangePassword.value && key !== 'security') return
  activeTab.value = key
  const current = Array.isArray(route.query.tab) ? route.query.tab[0] : route.query.tab
  if (current !== key) {
    void router.replace({ query: { ...route.query, tab: key } })
  }
}

function handleTabKeydown(event: KeyboardEvent) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  const currentIndex = tabs.findIndex((tab) => tab.key === activeTab.value)
  if (currentIndex < 0) return
  let nextIndex = currentIndex
  if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length
  else if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length
  else if (event.key === 'Home') nextIndex = 0
  else if (event.key === 'End') nextIndex = tabs.length - 1
  event.preventDefault()
  const next = tabs[nextIndex]
  if (!next) return
  selectTab(next.key)
  void nextTick(() => {
    const buttons = tablistRef.value?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
    buttons?.[nextIndex]?.focus()
  })
}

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
  if (savingName.value || !nameChanged.value) return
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

  if (
    passwordErrors.currentPassword ||
    passwordErrors.newPassword ||
    passwordErrors.confirmPassword
  ) {
    return false
  }
  if (!passwordStrength.value.allSatisfied) {
    passwordFormError.value = '密码强度不足，请满足上方全部规则后再提交'
    return false
  }
  return true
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

async function handleLogout() {
  if (loggingOut.value) return
  try {
    await ElMessageBox.confirm(
      '退出后需重新登录才能继续查看成绩与教学数据。',
      '退出登录',
      {
        confirmButtonText: '退出登录',
        cancelButtonText: '继续使用',
        confirmButtonType: 'danger',
      },
    )
  } catch {
    return
  }
  loggingOut.value = true
  try {
    try {
      await auth.logout()
    } catch {
      // 本地登录态已在 auth.logout 中清理，退出接口失败不阻塞回到登录页
    }
    ElMessage.success('已安全退出')
    await router.replace({ name: 'login' })
  } finally {
    loggingOut.value = false
  }
}

function goLogin() {
  void router.replace({ name: 'login' })
}

function goPath(path: string) {
  void router.push(path)
}

function goNotificationCenter() {
  void router.push('/notifications')
}

function isInternalLink(link: string | null | undefined): link is string {
  return typeof link === 'string' && link.startsWith('/') && !link.startsWith('//')
}

function notificationTypeLabel(type: string) {
  return NOTIFICATION_TYPE_LABELS[type] || type
}

function consentStatusClass(status: string): string {
  if (status === 'ACTIVE') return 'is-active'
  if (status === 'WITHDRAWN') return 'is-warn'
  return 'is-muted'
}

async function loadNotifications(force = false) {
  if (!auth.user || notificationsLoading.value) return
  if (notificationsLoaded.value && !force) return
  notificationsLoading.value = true
  notificationsError.value = ''
  notificationActionError.value = ''
  try {
    const [unread, page] = await Promise.all([
      getUnreadCount(),
      listNotifications(5),
    ])
    unreadCount.value = Math.max(0, unread.unreadCount)
    recentNotifications.value = (page.items || []).slice(0, 5)
    notificationsLoaded.value = true
  } catch (error) {
    notificationsLoaded.value = false
    notificationsError.value = error instanceof Error ? error.message : '通知加载失败，请稍后重试'
  } finally {
    notificationsLoading.value = false
  }
}

async function openNotification(item: NotificationItem) {
  if (notificationBusyId.value !== null) return
  notificationActionError.value = ''
  notificationBusyId.value = item.id
  const wasUnread = !item.read
  try {
    await markNotificationRead(item.id)
    recentNotifications.value = recentNotifications.value.map((entry) =>
      entry.id === item.id ? { ...entry, read: true } : entry,
    )
    try {
      const unread = await getUnreadCount()
      unreadCount.value = Math.max(0, unread.unreadCount)
    } catch {
      if (wasUnread) unreadCount.value = Math.max(0, unreadCount.value - 1)
    }
  } catch (error) {
    notificationActionError.value = error instanceof Error ? error.message : '标记已读失败，请稍后重试'
    return
  } finally {
    notificationBusyId.value = null
  }
  if (isInternalLink(item.link)) {
    await router.push(item.link)
  }
}

async function loadDashboard(force = false) {
  if (!auth.user || dashboardLoading.value) return
  if (dashboardLoaded.value && !force) return
  dashboardLoading.value = true
  dashboardError.value = ''
  try {
    const result = await fetchDashboard()
    dashboardSource.value = result.metrics || {}
    dashboardLoaded.value = true
  } catch (error) {
    dashboardLoaded.value = false
    dashboardError.value = error instanceof Error ? error.message : '概览数据加载失败，请稍后重试'
  } finally {
    dashboardLoading.value = false
  }
}

async function loadConsents(force = false) {
  if (auth.role !== 'STUDENT' || consentsLoading.value) return
  if (consentsLoaded.value && !force) return
  consentsLoading.value = true
  consentsError.value = ''
  try {
    consents.value = await listConsents()
    consentsLoaded.value = true
  } catch (error) {
    consentsLoaded.value = false
    consentsError.value =
      error instanceof Error ? error.message : '授权状态加载失败，你仍可前往授权设置查看'
  } finally {
    consentsLoading.value = false
  }
}

function handleThemeMode(next: ThemeMode) {
  setThemeMode(next)
}

watch(
  () => route.query.tab,
  (value) => {
    if (mustChangePassword.value) {
      activeTab.value = 'security'
      return
    }
    activeTab.value = normalizeTab(value)
  },
)

// 强制改密状态可能在会话恢复/切换账号后到达：一旦为真立即锁定“账号安全”，避免闪现其他页签。
watch(
  mustChangePassword,
  (forced) => {
    if (forced) activeTab.value = 'security'
  },
  { immediate: true },
)

watch(
  () => auth.user?.displayName,
  (value) => {
    if (value && !savingName.value) profileForm.displayName = value
  },
)

watch(
  [activeTab, () => auth.user?.id],
  () => {
    if (!auth.user) return
    if (activeTab.value === 'notifications') void loadNotifications()
    else if (activeTab.value === 'data') void loadDashboard()
    else if (activeTab.value === 'privacy' && auth.role === 'STUDENT') void loadConsents()
  },
  { immediate: true },
)
</script>

<template>
  <div class="account-page">
    <PageHeader
      eyebrow="账号"
      title="个人中心"
      description="管理个人资料、账号安全、消息通知与界面偏好"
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
      <section
        class="hc-card hc-card--padded account-identity"
        aria-labelledby="account-identity-title"
      >
        <div class="identity-main">
          <div class="identity-avatar" aria-hidden="true">{{ userInitial }}</div>
          <div class="identity-text">
            <h2 id="account-identity-title" class="identity-name">
              {{ auth.user.displayName || '—' }}
            </h2>
            <div class="identity-meta">
              <span class="identity-role">{{ roleLabel }}</span>
              <span class="identity-login mono">{{ auth.user.login }}</span>
              <span class="identity-status">
                <i aria-hidden="true"></i>账号状态：正常
              </span>
            </div>
          </div>
        </div>
        <el-button
          class="identity-logout"
          plain
          :icon="SwitchButton"
          :loading="loggingOut"
          :disabled="loggingOut"
          @click="handleLogout"
        >
          退出登录
        </el-button>
      </section>

      <el-alert
        v-if="mustChangePassword"
        class="must-change-alert"
        type="warning"
        :closable="false"
        show-icon
        title="管理员已重置你的密码，请先修改密码后继续使用"
        description="首次登录须修改密码。修改成功后需使用新密码重新登录；完成前其他业务页面暂不可用。"
      />

      <nav
        v-if="!mustChangePassword"
        ref="tablistRef"
        class="account-tabs"
        role="tablist"
        aria-label="个人中心分区"
        @keydown="handleTabKeydown"
      >
        <button
          v-for="tab in tabs"
          :key="tab.key"
          :id="tabId(tab.key)"
          class="account-tab"
          :class="{ 'account-tab--active': activeTab === tab.key }"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.key"
          :aria-controls="panelId(tab.key)"
          :tabindex="activeTab === tab.key ? 0 : -1"
          @click="selectTab(tab.key)"
        >
          {{ tab.label }}
        </button>
      </nav>

      <div class="account-panels">
        <section
          v-show="activeTab === 'profile'"
          :id="panelId('profile')"
          class="account-panel"
          role="tabpanel"
          :aria-labelledby="tabId('profile')"
          tabindex="0"
        >
          <div class="account-two-col">
            <section class="hc-card hc-card--padded account-card">
              <header class="section-head">
                <div>
                  <h2>账号信息</h2>
                </div>
                <div class="section-head__side">
                  <PageHelpTip
                    label="账号信息说明"
                    content="登录名和角色由管理员维护，不可自行修改。"
                  />
                </div>
              </header>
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
                  <dd>{{ roleDescription }}</dd>
                </div>
              </dl>
              <p class="account-note">
                登录名、角色、性别、年级、班级等身份与体测分组信息由管理员维护，不可自行修改；
                如有误请联系管理员或院系更正。
              </p>
            </section>

            <section class="hc-card hc-card--padded account-card">
              <header class="section-head">
                <div>
                  <h2>显示名</h2>
                </div>
                <div class="section-head__side">
                  <PageHelpTip
                    label="显示名说明"
                    content="显示名用于页面与顶栏展示，修改后立即生效。"
                  />
                </div>
              </header>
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
                <p v-if="profileFormError" class="account-form__error" role="alert">
                  {{ profileFormError }}
                </p>
                <div class="account-form__actions">
                  <span v-if="!nameChanged" class="account-field-hint">显示名未变化</span>
                  <el-button
                    type="primary"
                    :loading="savingName"
                    :disabled="savingName || !nameChanged"
                    native-type="button"
                    @click="saveDisplayName"
                  >
                    保存显示名
                  </el-button>
                </div>
              </el-form>
            </section>
          </div>
        </section>

        <section
          v-show="activeTab === 'security'"
          :id="panelId('security')"
          class="account-panel"
          role="tabpanel"
          :aria-labelledby="tabId('security')"
          tabindex="0"
        >
          <div class="account-two-col">
            <section class="hc-card hc-card--padded account-card">
              <header class="section-head">
                <div>
                  <h2>修改密码</h2>
                </div>
                <div class="section-head__side">
                  <PageHelpTip
                    label="密码说明"
                    content="修改成功后需要重新登录，其他已登录会话将失效。"
                  />
                </div>
              </header>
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

                <div class="password-strength" aria-live="polite">
                  <div class="password-strength__head">
                    <span>密码强度</span>
                    <strong class="password-strength__label" :class="`is-${passwordStrength.tone}`">
                      {{ passwordStrength.label }}
                    </strong>
                  </div>
                  <ul class="password-rules">
                    <li
                      v-for="rule in passwordRules"
                      :key="rule.key"
                      class="password-rule"
                      :class="{ 'is-met': rule.met }"
                    >
                      <el-icon aria-hidden="true">
                        <component :is="rule.met ? Check : Minus" />
                      </el-icon>
                      <span>{{ rule.label }}</span>
                    </li>
                  </ul>
                  <p class="account-note">
                    全部规则满足后才能提交修改；前端提示不替代后端校验。
                  </p>
                </div>

                <p v-if="passwordFormError" class="account-form__error" role="alert">
                  {{ passwordFormError }}
                </p>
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

            <div class="account-side-stack">
              <section class="hc-card hc-card--padded account-card">
                <header class="section-head">
                  <div>
                    <h2>当前会话与安全说明</h2>
                  </div>
                  <div class="section-head__side">
                    <PageHelpTip
                      label="会话说明"
                      content="本系统仅展示当前浏览器会话状态。"
                    />
                  </div>
                </header>
                <p class="session-status">
                  <span class="session-dot" aria-hidden="true"></span>当前浏览器会话已登录
                </p>
                <ul class="security-list">
                  <li>修改密码后，该账号的其他已登录会话将失效。</li>
                  <li>本页面不会保存密码，请使用浏览器密码管理器妥善保管。</li>
                  <li>本系统不展示 IP、设备或最近登录时间；如忘记密码，可通过登录页「忘记密码」使用已绑定的邮箱或手机号自助找回，也可联系任课教师、院系教务或系统管理员线下登记，由系统管理员核验身份后重置密码。</li>
                </ul>
                <div class="account-form__actions account-form__actions--start">
                  <el-button
                    text
                    type="danger"
                    :icon="SwitchButton"
                    :loading="loggingOut"
                    :disabled="loggingOut"
                    @click="handleLogout"
                  >
                    退出登录
                  </el-button>
                </div>
              </section>
            </div>
          </div>
        </section>

        <section
          v-show="activeTab === 'notifications'"
          :id="panelId('notifications')"
          class="account-panel"
          role="tabpanel"
          :aria-labelledby="tabId('notifications')"
          tabindex="0"
        >
          <div class="account-notifications-layout">
            <section class="hc-card hc-card--padded account-card">
              <header class="section-head">
                <div>
                  <h2>通知摘要</h2>
                </div>
                <div class="section-head__side">
                  <PageHelpTip
                    label="通知摘要说明"
                    content="查看未读数量和最近 5 条站内通知。"
                  />
                  <el-button text type="primary" @click="goNotificationCenter">查看全部通知</el-button>
                </div>
              </header>

              <div v-if="notificationsLoading" class="account-inline-state">
                <el-icon class="is-loading" aria-hidden="true"><Loading /></el-icon>
                <span>正在加载通知…</span>
              </div>
              <div
                v-else-if="notificationsError"
                class="account-inline-state account-inline-state--error"
                role="alert"
              >
                <span>{{ notificationsError }}</span>
                <el-button text type="primary" @click="loadNotifications(true)">重试</el-button>
              </div>
              <template v-else>
                <div class="notification-summary">
                  <div class="notification-summary__main">
                    <span class="notification-summary__label">未读通知</span>
                    <strong class="notification-summary__value">{{ unreadCount }}</strong>
                  </div>
                  <span class="notification-summary__hint">最近 {{ recentNotifications.length }} 条</span>
                </div>
                <ul v-if="recentNotifications.length" class="notification-list">
                  <li v-for="item in recentNotifications" :key="item.id">
                    <button
                      type="button"
                      class="notification-item"
                      :class="{ 'is-unread': !item.read }"
                      :disabled="notificationBusyId !== null"
                      :aria-busy="notificationBusyId === item.id"
                      @click="openNotification(item)"
                    >
                      <span
                        class="notification-item__dot"
                        :class="{ 'is-visible': !item.read }"
                        aria-hidden="true"
                      ></span>
                      <span class="notification-item__body">
                        <span class="notification-item__meta">
                          <span class="notification-item__type">{{ notificationTypeLabel(item.type) }}</span>
                          <span class="notification-item__time" :title="formatDateTime(item.createdAt)">
                            {{ formatRelativeTime(item.createdAt) }}
                          </span>
                        </span>
                        <span class="notification-item__title">{{ item.title }}</span>
                      </span>
                      <el-icon
                        v-if="isInternalLink(item.link)"
                        class="notification-item__arrow"
                        aria-hidden="true"
                      >
                        <ArrowRight />
                      </el-icon>
                    </button>
                  </li>
                </ul>
                <p v-else class="account-empty">暂无通知</p>
              </template>
              <p v-if="notificationActionError" class="account-form__error" role="alert">
                {{ notificationActionError }}
              </p>
            </section>

            <div class="account-side-stack">
              <section class="hc-card hc-card--padded account-card">
                <header class="section-head">
                  <div>
                    <h2>通知偏好</h2>
                  </div>
                  <div class="section-head__side">
                    <PageHelpTip
                      label="通知偏好说明"
                      content="设置通知类型、免打扰时段与渠道偏好。"
                    />
                  </div>
                </header>
                <p class="account-note">
                  当前站内通知为可用渠道；邮件、短信、微信仅保存偏好，暂不实际发送。
                </p>
                <div class="account-form__actions account-form__actions--start">
                  <el-button
                    type="primary"
                    plain
                    :icon="Setting"
                    @click="notificationPreferencesVisible = true"
                  >
                    通知偏好
                  </el-button>
                </div>
              </section>

              <section class="hc-card hc-card--padded account-card">
                <header class="section-head">
                  <div>
                    <h2>外观</h2>
                    <p>当前：{{ currentThemeLabel }}</p>
                  </div>
                </header>
                <div class="appearance-options" role="radiogroup" aria-label="外观模式">
                  <button
                    v-for="option in THEME_OPTIONS"
                    :key="option.value"
                    type="button"
                    class="appearance-option"
                    :class="{ 'is-active': themeMode === option.value }"
                    role="radio"
                    :aria-checked="themeMode === option.value"
                    @click="handleThemeMode(option.value)"
                  >
                    <el-icon class="appearance-option__icon" aria-hidden="true">
                      <component :is="option.icon" />
                    </el-icon>
                    <span class="appearance-option__text">
                      <strong>{{ option.label }}</strong>
                      <small>{{ option.description }}</small>
                    </span>
                    <el-icon
                      v-if="themeMode === option.value"
                      class="appearance-option__check"
                      aria-hidden="true"
                    >
                      <Check />
                    </el-icon>
                  </button>
                </div>
                <p class="account-note">
                  侧边栏折叠状态与菜单分组展开状态由界面自动保存，此处仅作说明，不提供重置按钮。
                </p>
              </section>
            </div>
          </div>
        </section>

        <section
          v-show="activeTab === 'data'"
          :id="panelId('data')"
          class="account-panel"
          role="tabpanel"
          :aria-labelledby="tabId('data')"
          tabindex="0"
        >
          <div class="account-data">
            <section class="hc-card hc-card--padded account-card">
              <header class="section-head">
                <div>
                  <h2>概览</h2>
                </div>
                <div class="section-head__side">
                  <PageHelpTip
                    label="概览说明"
                    content="来自当前账号工作台的实时指标。"
                  />
                </div>
              </header>
              <div v-if="dashboardLoading" class="account-inline-state">
                <el-icon class="is-loading" aria-hidden="true"><Loading /></el-icon>
                <span>正在加载概览数据…</span>
              </div>
              <div
                v-else-if="dashboardError"
                class="account-inline-state account-inline-state--error"
                role="alert"
              >
                <span>{{ dashboardError }}</span>
                <el-button text type="primary" @click="loadDashboard(true)">重试</el-button>
              </div>
              <div v-else-if="visibleMetrics.length" class="metric-grid">
                <div v-for="metric in visibleMetrics" :key="metric.key" class="hc-card account-metric">
                  <span class="account-metric__label">{{ metric.label }}</span>
                  <strong class="account-metric__value num">{{ metric.value }}</strong>
                  <p class="account-metric__hint">{{ metric.hint }}</p>
                </div>
              </div>
              <p v-else-if="dashboardLoaded" class="account-empty">暂无概览指标</p>
            </section>

            <section class="account-card">
              <header class="section-head">
                <div>
                  <h2>快捷入口</h2>
                </div>
                <div class="section-head__side">
                  <PageHelpTip
                    label="快捷入口说明"
                    content="仅展示当前角色可访问的功能。"
                  />
                </div>
              </header>
              <div class="shortcut-grid">
                <button
                  v-for="item in shortcutItems"
                  :key="item.key"
                  type="button"
                  class="shortcut"
                  @click="goPath(item.to)"
                >
                  <el-icon class="shortcut__icon" aria-hidden="true">
                    <component :is="item.icon" />
                  </el-icon>
                  <span class="shortcut__text">
                    <strong>{{ item.label }}</strong>
                    <small>{{ item.description }}</small>
                  </span>
                  <el-icon class="shortcut__arrow" aria-hidden="true"><ArrowRight /></el-icon>
                </button>
              </div>
            </section>
          </div>
        </section>

        <section
          v-show="activeTab === 'privacy'"
          :id="panelId('privacy')"
          class="account-panel"
          role="tabpanel"
          :aria-labelledby="tabId('privacy')"
          tabindex="0"
        >
          <div class="account-privacy">
            <section
              v-if="auth.role === 'STUDENT'"
              class="hc-card hc-card--padded account-card account-consent-card"
            >
              <header class="section-head">
                <div>
                  <h2>授权设置</h2>
                </div>
                <div class="section-head__side">
                  <PageHelpTip
                    label="授权说明"
                    content="以下为已有的成长数据授权项，授权开关请前往授权设置页面管理。"
                  />
                </div>
              </header>
              <div v-if="consentsLoading" class="account-inline-state">
                <el-icon class="is-loading" aria-hidden="true"><Loading /></el-icon>
                <span>正在加载授权状态…</span>
              </div>
              <div
                v-else-if="consentsError"
                class="account-inline-state account-inline-state--error"
                role="alert"
              >
                <span>{{ consentsError }}</span>
                <el-button text type="primary" @click="loadConsents(true)">重试</el-button>
              </div>
              <ul v-else-if="consents.length" class="consent-list">
                <li v-for="consent in consents" :key="consent.purpose" class="consent-row">
                  <div class="consent-row__main">
                    <strong>{{ consent.label }}</strong>
                    <small>{{ consent.description }}</small>
                  </div>
                  <span class="consent-status" :class="consentStatusClass(consent.status)">
                    {{ consent.statusLabel }}
                  </span>
                </li>
              </ul>
              <p v-else-if="consentsLoaded" class="account-empty">暂无授权项</p>
              <div class="account-form__actions account-form__actions--start">
                <el-button type="primary" plain @click="goPath('/student/growth/consents')">
                  管理授权
                </el-button>
              </div>
            </section>

            <div class="account-two-col">
              <section class="hc-card hc-card--padded account-card">
                <header class="section-head">
                  <div>
                    <h2>数据使用与隐私说明</h2>
                  </div>
                  <div class="section-head__side">
                    <PageHelpTip
                      label="隐私说明"
                      content="本系统仅按教学与体质评价需要处理数据。"
                    />
                  </div>
                </header>
                <ul class="privacy-list">
                  <li>账号与体测数据用于教学、评分、复核与体质评价。</li>
                  <li>定位仅用于当次附近运动场所查询，不保存实时位置。</li>
                  <li>授权数据仅在授权范围内用于训练、营养与画像功能。</li>
                  <li>你可以联系管理员或院系查阅、更正本人信息。</li>
                </ul>
                <p v-if="auth.role === 'ADMIN'" class="account-note">
                  管理员的操作会记录审计日志，用于系统安全审计与问题追溯。
                </p>
              </section>

              <section class="hc-card hc-card--padded account-card">
                <header class="section-head">
                  <div>
                    <h2>关于系统</h2>
                  </div>
                  <div class="section-head__side">
                    <PageHelpTip
                      label="系统说明"
                      content="项目版本与环境说明。"
                    />
                  </div>
                </header>
                <dl class="about-list">
                  <div>
                    <dt>系统名称</dt>
                    <dd>FitInsight 体质健康测试系统</dd>
                  </div>
                  <div>
                    <dt>版本</dt>
                    <dd>v1.0.0</dd>
                  </div>
                  <div>
                    <dt>技术栈</dt>
                    <dd>Spring Boot + Vue 3</dd>
                  </div>
                  <div>
                    <dt>演示声明</dt>
                    <dd>DEMO_2024 仅用于模拟演示，评分规则以批次绑定版本为准。</dd>
                  </div>
                  <div>
                    <dt>联系指引</dt>
                    <dd>如遇账号、权限或数据问题，请联系任课教师、院系教务或系统管理员。</dd>
                  </div>
                </dl>
              </section>
            </div>

            <section class="hc-card hc-card--padded account-card">
              <header class="section-head">
                <div>
                  <h2>常见问题</h2>
                </div>
                <div class="section-head__side">
                  <PageHelpTip
                    label="常见问题说明"
                    content="点击问题展开查看说明。"
                  />
                </div>
              </header>
              <div class="faq-list">
                <details v-for="faq in faqs" :key="faq.question" class="faq-item">
                  <summary>{{ faq.question }}</summary>
                  <p>{{ faq.answer }}</p>
                </details>
              </div>
            </section>
          </div>
        </section>
      </div>

      <NotificationPreferencesDialog v-model="notificationPreferencesVisible" />
    </template>
  </div>
</template>

<style scoped>
.account-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}

.account-card {
  min-width: 0;
}

.account-card .section-head {
  margin-bottom: var(--space-3);
}

/* ---------- 身份卡 ---------- */
.account-identity {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
}

.identity-main {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  min-width: 0;
}

.identity-avatar {
  flex: none;
  width: 60px;
  height: 60px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  border: 1px solid var(--color-primary-border);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: var(--text-xl);
  font-weight: 600;
  line-height: 1;
}

.identity-text {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.identity-name {
  margin: 0;
  font-size: var(--text-md);
  font-weight: 600;
  line-height: 1.3;
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}

.identity-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-3);
  min-width: 0;
}

.identity-role {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-pill);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: var(--text-xs);
  font-weight: 500;
}

.identity-login {
  min-width: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  overflow-wrap: anywhere;
}

.identity-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
}

.identity-status i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-success);
}

.identity-logout {
  flex: none;
}

/* ---------- 强制首次改密提示 ---------- */
.must-change-alert {
  margin-bottom: var(--space-3);
}

/* ---------- 页签 ---------- */
.account-tabs {
  display: flex;
  gap: var(--space-5);
  max-width: 100%;
  overflow-x: auto;
  border-bottom: 1px solid var(--color-border);
  scrollbar-width: thin;
}

.account-tab {
  position: relative;
  flex: 0 0 auto;
  padding: 10px 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-base);
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: color var(--motion-fast);
}

.account-tab:hover {
  color: var(--color-text-primary);
}

.account-tab:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.account-tab--active {
  color: var(--color-text-primary);
}

.account-tab--active::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  background: var(--color-primary);
}

.account-panels {
  min-width: 0;
}

.account-panel {
  min-width: 0;
}

.account-panel:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.account-two-col {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-4);
  align-items: start;
}

.account-side-stack {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}

.account-notifications-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: var(--space-4);
  align-items: start;
}

.account-data,
.account-privacy {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}

/* ---------- 通用文本、状态与表单 ---------- */
.account-note {
  margin: var(--space-3) 0 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.65;
}

.account-empty {
  margin: var(--space-3) 0 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-sm);
}

.account-inline-state {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: var(--space-2);
  min-height: 56px;
  padding: var(--space-2) 0;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
}

.account-inline-state--error {
  flex-wrap: wrap;
  color: var(--color-danger);
}

.account-meta,
.about-list {
  display: grid;
  gap: var(--space-3);
  margin: 0;
  padding: 0;
}

.account-meta > div,
.about-list > div {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-4);
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--color-border-light);
}

.account-meta > div:last-child,
.about-list > div:last-child {
  padding-bottom: 0;
  border-bottom: 0;
}

.account-meta dt,
.about-list dt {
  flex: 0 0 auto;
  color: var(--color-text-tertiary);
  font-size: var(--text-sm);
}

.account-meta dd,
.about-list dd {
  margin: 0;
  min-width: 0;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  line-height: 1.55;
  text-align: right;
  overflow-wrap: anywhere;
}

.account-form {
  display: flex;
  flex-direction: column;
}

.account-form__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-3);
  margin-top: var(--space-1);
}

.account-form__actions--start {
  justify-content: flex-start;
}

.account-field-hint {
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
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

/* ---------- 密码强度 ---------- */
.password-strength {
  margin: 0 0 var(--space-4);
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
}

.password-strength__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
}

.password-strength__label {
  font-size: var(--text-sm);
  font-weight: 600;
}

.password-strength__label.is-weak {
  color: var(--color-danger);
}

.password-strength__label.is-medium {
  color: var(--color-warning);
}

.password-strength__label.is-strong {
  color: var(--color-success);
}

.password-rules {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: var(--space-3) 0 0;
  padding: 0;
  list-style: none;
}

.password-rule {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.5;
}

.password-rule .el-icon {
  flex: none;
  font-size: var(--text-sm);
}

.password-rule.is-met {
  color: var(--color-text-secondary);
}

.password-rule.is-met .el-icon {
  color: var(--color-success);
}

.password-strength .account-note {
  margin-top: var(--space-2);
}

/* ---------- 安全说明 ---------- */
.session-status {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 var(--space-3);
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: 500;
}

.session-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-success);
}

.security-list,
.privacy-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.security-list li,
.privacy-list li {
  position: relative;
  padding-left: 14px;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: 1.65;
}

.security-list li::before,
.privacy-list li::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0.7em;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--color-text-tertiary);
}

/* ---------- 通知摘要 ---------- */
.notification-summary {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--color-border-light);
}

.notification-summary__main {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
}

.notification-summary__label {
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
}

.notification-summary__value {
  color: var(--color-text-primary);
  font-size: var(--text-xl);
  font-weight: 600;
  line-height: 1;
}

.notification-summary__hint {
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
}

.notification-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.notification-list > li {
  border-bottom: 1px solid var(--color-border-light);
}

.notification-list > li:last-child {
  border-bottom: 0;
}

.notification-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  width: 100%;
  padding: 12px 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--motion-fast);
}

.notification-item:hover:not(:disabled) {
  background: var(--color-bg-hover);
}

.notification-item:disabled {
  cursor: default;
}

.notification-item:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.notification-item__dot {
  flex: none;
  width: 6px;
  height: 6px;
  margin-top: 7px;
  border-radius: 50%;
  background: transparent;
}

.notification-item__dot.is-visible {
  background: var(--color-primary);
}

.notification-item__body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1 1 auto;
  min-width: 0;
}

.notification-item__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.notification-item__type {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  font-size: var(--text-2xs);
  line-height: 1.5;
}

.notification-item__time {
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
}

.notification-item__title {
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: 500;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.notification-item.is-unread .notification-item__title {
  font-weight: 600;
}

.notification-item__arrow {
  flex: none;
  margin-top: 1px;
  color: var(--color-text-tertiary);
  font-size: var(--text-sm);
}

/* ---------- 外观选项 ---------- */
.appearance-options {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.appearance-option {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-secondary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--motion-fast),
    border-color var(--motion-fast),
    color var(--motion-fast);
}

.appearance-option:hover {
  border-color: var(--color-border-strong);
  color: var(--color-text-primary);
}

.appearance-option:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.appearance-option.is-active {
  border-color: var(--color-primary-border);
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.appearance-option__icon {
  flex: none;
  font-size: var(--text-md);
}

.appearance-option__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1 1 auto;
  min-width: 0;
}

.appearance-option__text strong {
  font-size: var(--text-sm);
  font-weight: 500;
}

.appearance-option__text small {
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.4;
}

.appearance-option__check {
  flex: none;
  color: var(--color-primary);
  font-size: var(--text-md);
}

/* ---------- 我的数据 ---------- */
.metric-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: var(--space-3);
}

.account-metric {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 14px 16px;
  box-shadow: none;
}

.account-metric__label {
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
}

.account-metric__value {
  color: var(--color-text-primary);
  font-size: var(--text-xl);
  font-weight: 600;
  line-height: 1.2;
}

.account-metric__hint {
  margin: 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.45;
}

.shortcut-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: var(--space-3);
}

.shortcut {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  width: 100%;
  padding: 14px 16px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-surface);
  color: var(--color-text-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--motion-fast),
    border-color var(--motion-fast);
}

.shortcut:hover {
  border-color: var(--color-border-strong);
  background: var(--color-bg-hover);
}

.shortcut:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.shortcut__icon {
  flex: none;
  width: 30px;
  height: 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-md);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: var(--text-md);
}

.shortcut__text {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1 1 auto;
  min-width: 0;
}

.shortcut__text strong {
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: 1.4;
}

.shortcut__text small {
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.5;
}

.shortcut__arrow {
  flex: none;
  margin-top: 4px;
  color: var(--color-text-tertiary);
  font-size: var(--text-sm);
}

/* ---------- 授权、FAQ 与关于 ---------- */
.consent-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.consent-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-4);
  padding: 10px 0;
  border-bottom: 1px solid var(--color-border-light);
}

.consent-row:last-child {
  border-bottom: 0;
}

.consent-row__main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.consent-row__main strong {
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: 500;
}

.consent-row__main small {
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.consent-status {
  flex: none;
  padding: 2px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-pill);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: 500;
  white-space: nowrap;
}

.consent-status.is-active {
  border-color: var(--color-success-border);
  background: var(--color-success-soft);
  color: var(--color-success);
}

.consent-status.is-warn {
  border-color: var(--color-warning-border);
  background: var(--color-warning-soft);
  color: var(--color-warning);
}

.consent-status.is-muted {
  color: var(--color-text-tertiary);
}

.faq-list {
  display: flex;
  flex-direction: column;
}

.faq-item {
  border-bottom: 1px solid var(--color-border-light);
}

.faq-item:last-child {
  border-bottom: 0;
}

.faq-item summary {
  display: flex;
  align-items: center;
  min-height: 44px;
  padding: 2px 0;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: 500;
  line-height: 1.5;
  cursor: pointer;
}

.faq-item summary:hover {
  color: var(--color-primary);
}

.faq-item summary:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.faq-item p {
  margin: 0 0 var(--space-3);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: 1.7;
}

@media (max-width: 1024px) {
  .account-two-col,
  .account-notifications-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 768px) {
  .account-tabs {
    gap: var(--space-4);
  }

  .shortcut-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 640px) {
  .account-identity {
    align-items: stretch;
    flex-direction: column;
  }

  .identity-main {
    align-items: flex-start;
  }

  .identity-avatar {
    width: 52px;
    height: 52px;
    font-size: var(--text-lg);
  }

  .identity-logout {
    width: 100%;
  }

  .account-meta > div,
  .about-list > div {
    flex-direction: column;
    gap: var(--space-1);
  }

  .account-meta dd,
  .about-list dd {
    text-align: left;
  }

  .account-form__actions {
    align-items: stretch;
    flex-direction: column;
  }

  .account-form__actions :deep(.el-button) {
    width: 100%;
  }

  .notification-summary {
    align-items: flex-start;
    flex-direction: column;
  }

  .consent-row {
    flex-direction: column;
    gap: var(--space-2);
  }
}
</style>
