<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  Apple,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bell,
  Bowl,
  Calendar,
  Collection,
  Compass,
  Connection,
  DataAnalysis,
  Document,
  EditPen,
  Expand,
  FirstAidKit,
  Fold,
  Food,
  Histogram,
  KnifeFork,
  Loading,
  Location,
  Memo,
  Moon,
  Notebook,
  Odometer,
  Setting,
  Sunny,
  Switch,
  SwitchButton,
  Tickets,
  TrendCharts,
  User,
  UserFilled,
} from '@element-plus/icons-vue'
import AppLogo from '@/components/AppLogo.vue'
import DemoBadge from '@/components/DemoBadge.vue'
import FeatureSearch from '@/components/FeatureSearch.vue'
import NotificationPanel from '@/components/NotificationPanel.vue'
import XiaoXiAssistant from '@/components/XiaoXiAssistant.vue'
import { getUnreadCount } from '@/api/notification'
import { fetchAssistantStatus } from '@/api/assistant'
import { useTheme } from '@/composables/useTheme'
import { useAuthStore } from '@/stores/auth'
import { ROLE_LABELS } from '@/utils/format'

interface MenuItem {
  to: string
  label: string
  icon: typeof DataAnalysis
  match: string
  badge?: string
}

interface MenuGroup {
  key: string
  title: string
  items: MenuItem[]
}

interface MenuSection {
  /** 无标题分组：直接平铺的顶层入口（可空） */
  items: MenuItem[]
  /** 可折叠分组（可多个，可空） */
  groups: MenuGroup[]
  /** 该段之后是否渲染分割线 */
  dividerAfter?: boolean
}

type SessionTerminationReason = 'switch' | 'logout'

const route = useRoute()
const mainContent = ref<HTMLElement | null>(null)
watch(() => route.path, () => {
  mainContent.value?.focus({ preventScroll: true })
}, { flush: 'post' })
const router = useRouter()
const auth = useAuthStore()
const {
  mode: themeMode,
  resolvedTheme,
  setMode: setThemeMode,
  toggleTheme,
} = useTheme()
const themeModeOptions = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
] as const
const themeToggleLabel = computed(() =>
  resolvedTheme.value === 'dark' ? '切换到浅色模式' : '切换到深色模式',
)
const mustChangePassword = computed(() => auth.user?.mustChangePassword === true)
const assistantEnabled = ref(false)
let assistantStatusRequestId = 0
const assistantVisible = computed(
  () => auth.isAuthenticated && auth.role === 'STUDENT' && !mustChangePassword.value && assistantEnabled.value,
)
const unreadCount = ref(0)
const notificationPanelVisible = ref(false)
const notificationBellRef = ref<HTMLButtonElement | null>(null)
const accountMenuOpen = ref(false)
const accountMenuRootRef = ref<HTMLDivElement | null>(null)
const accountMenuTriggerRef = ref<HTMLButtonElement | null>(null)
const accountMenuRef = ref<HTMLDivElement | null>(null)
const sessionPending = ref<SessionTerminationReason | null>(null)
const sessionBusy = computed(() => sessionPending.value !== null)
const UNREAD_REFRESH_INTERVAL_MS = 60_000

/** 桌面端侧边栏折叠偏好：首屏渲染前同步读取，避免先展开再折叠的闪烁。 */
const SIDEBAR_STORAGE_KEY = 'hc.sidebar.collapsed'
/** 分组展开偏好按角色隔离持久化，键形如 hc.sidebar.groups.ADMIN。 */
const SIDEBAR_GROUP_STORAGE_PREFIX = 'hc.sidebar.groups.'
const mobileMedia = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  ? window.matchMedia('(max-width: 1100px)')
  : null

function readSidebarCollapsed(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function saveSidebarCollapsed(value: boolean) {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, value ? '1' : '0')
    }
  } catch {
    // 隐私模式/存储受限时只影响本地偏好，不阻塞使用
  }
}

const mobileOpen = ref(false)
const collapsed = ref(readSidebarCollapsed())
const expandedGroups = ref<Record<string, boolean>>({})
const isMobile = ref(mobileMedia?.matches ?? false)
const shellReady = ref(false)
const sidebarSwitching = ref(false)
const sidebarCloseRef = ref<HTMLButtonElement | null>(null)
const topbarMenuRef = ref<HTMLButtonElement | null>(null)
let shellReadyFrame: number | null = null
let switchingTimer: number | null = null
let unreadTimer: number | null = null
let unreadStream: EventSource | null = null

/** 折叠只作用于桌面端；窗口进入 ≤1100px 时忽略，回到桌面端后恢复。 */
const desktopCollapsed = computed(() => collapsed.value && !isMobile.value)

function notifyChartResize() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('resize'))
}

function openMobile() {
  mobileOpen.value = true
  void nextTick(() => sidebarCloseRef.value?.focus())
}

function closeMobile(returnFocus = false) {
  if (!mobileOpen.value) return
  mobileOpen.value = false
  if (returnFocus) {
    void nextTick(() => topbarMenuRef.value?.focus())
  }
}

function closeAccountMenu(returnFocus = false) {
  if (!accountMenuOpen.value) return
  accountMenuOpen.value = false
  if (returnFocus) {
    void nextTick(() => accountMenuTriggerRef.value?.focus())
  }
}

function getAccountMenuItems(): HTMLButtonElement[] {
  if (!accountMenuRef.value) return []
  return Array.from(
    accountMenuRef.value.querySelectorAll<HTMLButtonElement>(
      'button[role="menuitem"]:not([disabled]), button[role="menuitemradio"]:not([disabled])',
    ),
  )
}

function focusAccountMenuItem(position: 'first' | 'last') {
  const items = getAccountMenuItems()
  if (items.length === 0) return
  const target = position === 'first' ? items[0] : items[items.length - 1]
  target.focus()
}

function openAccountMenu(focusPosition: 'first' | 'last' = 'first') {
  accountMenuOpen.value = true
  void nextTick(() => focusAccountMenuItem(focusPosition))
}

function toggleAccountMenu() {
  if (accountMenuOpen.value) closeAccountMenu()
  else openAccountMenu()
}

function handleAccountTriggerKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    openAccountMenu(event.key === 'ArrowUp' ? 'last' : 'first')
    return
  }
  if (event.key === 'Escape' && accountMenuOpen.value) {
    event.preventDefault()
    closeAccountMenu(true)
  }
}

function handleAccountMenuKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    closeAccountMenu(true)
    return
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  const items = getAccountMenuItems()
  if (items.length === 0) return
  event.preventDefault()
  const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement)
  let nextIndex = currentIndex
  if (event.key === 'Home') {
    nextIndex = 0
  } else if (event.key === 'End') {
    nextIndex = items.length - 1
  } else if (event.key === 'ArrowDown') {
    nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length
  } else {
    nextIndex = currentIndex < 0 ? items.length - 1 : (currentIndex - 1 + items.length) % items.length
  }
  items[nextIndex]?.focus()
}

function handleAccountFocusOut(event: FocusEvent) {
  if (!accountMenuOpen.value) return
  const next = event.relatedTarget as Node | null
  if (next && accountMenuRootRef.value?.contains(next)) return
  accountMenuOpen.value = false
}

function handleDocumentPointerDown(event: PointerEvent) {
  if (!accountMenuOpen.value) return
  const target = event.target
  if (target instanceof Node && accountMenuRootRef.value?.contains(target)) return
  accountMenuOpen.value = false
}

function handleWindowKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && accountMenuOpen.value) {
    event.preventDefault()
    closeAccountMenu(true)
    return
  }
  if (event.key === 'Escape' && mobileOpen.value) {
    event.preventDefault()
    closeMobile(true)
  }
}

function handleMobileMediaChange(event: MediaQueryListEvent) {
  isMobile.value = event.matches
  if (!event.matches) mobileOpen.value = false
}

function toggleCollapsed() {
  if (isMobile.value) return
  collapsed.value = !collapsed.value
  saveSidebarCollapsed(collapsed.value)
  sidebarSwitching.value = true
  if (switchingTimer !== null) window.clearTimeout(switchingTimer)
  switchingTimer = window.setTimeout(() => {
    switchingTimer = null
    sidebarSwitching.value = false
    // 宽度过渡结束后通知 EChart（其 ResizeObserver/rAF 会合并到同一帧，最终尺寸正确）
    notifyChartResize()
  }, 240)
}

/** 小析助手可用性：初始加载/失败均不渲染入口，避免停用状态下闪现；登录后、路由切换、可见与 60s 轮询时刷新。 */
async function refreshAssistantStatus() {
  if (!auth.isAuthenticated || auth.role !== 'STUDENT' || mustChangePassword.value) {
    assistantEnabled.value = false
    return
  }
  const requestId = ++assistantStatusRequestId
  try {
    const status = await fetchAssistantStatus()
    if (requestId !== assistantStatusRequestId) return
    assistantEnabled.value = status.enabled === true
  } catch {
    if (requestId !== assistantStatusRequestId) return
    assistantEnabled.value = false
  }
}

function handleAssistantDisabled() {
  assistantStatusRequestId += 1
  assistantEnabled.value = false
  ElMessage.info('小析助手已被管理员停用')
}

/** 公告未读红点（EXAM-04）：进入应用与切换页面时刷新，公告弹层内操作后通过 unread-change 即时同步。 */
async function refreshUnread() {
  if (!auth.isAuthenticated || mustChangePassword.value) return
  try {
    const result = await getUnreadCount()
    unreadCount.value = result.unreadCount
  } catch {
    // 角标获取失败保持原值，不打扰主流程
  }
}

/** 顶部未读红点 60s 轻量刷新：仅登录且页面可见时轮询，隐藏即暂停。 */
function stopUnreadPolling() {
  if (unreadTimer !== null) {
    window.clearInterval(unreadTimer)
    unreadTimer = null
  }
}

function startUnreadPolling() {
  stopUnreadPolling()
  if (!auth.isAuthenticated || mustChangePassword.value || typeof document === 'undefined' || document.visibilityState !== 'visible') return
  unreadTimer = window.setInterval(() => {
    if (auth.isAuthenticated && document.visibilityState === 'visible') {
      void refreshUnread()
      void refreshAssistantStatus()
    }
  }, UNREAD_REFRESH_INTERVAL_MS)
}

/** 未读数实时增量（SSE）；EventSource 自动重连，60s 轮询保留为降级。 */
function stopUnreadStream() {
  if (unreadStream !== null) {
    unreadStream.close()
    unreadStream = null
  }
}

function startUnreadStream() {
  stopUnreadStream()
  if (!auth.isAuthenticated || mustChangePassword.value || typeof EventSource === 'undefined') return
  const source = new EventSource('/api/v1/notifications/stream')
  unreadStream = source
  source.addEventListener('unread', (event) => {
    if (unreadStream !== source) return
    try {
      const payload = JSON.parse((event as MessageEvent).data) as { unreadCount?: unknown }
      if (typeof payload.unreadCount === 'number') {
        unreadCount.value = Math.max(0, payload.unreadCount)
      }
    } catch {
      // 格式异常忽略，轮询仍会校正未读数
    }
  })
  source.onerror = () => {
    // 由浏览器 EventSource 自动重连；60s 轮询兜底，不主动断开
  }
}

function handleVisibilityChange() {
  if (typeof document === 'undefined') return
  if (document.visibilityState === 'visible') {
    if (auth.isAuthenticated && !mustChangePassword.value) {
      void refreshUnread()
      void refreshAssistantStatus()
      startUnreadPolling()
    } else {
      stopUnreadPolling()
    }
  } else {
    stopUnreadPolling()
  }
}

/** 移动端抽屉展开期间锁定页面滚动，避免遮罩后页面随触摸/滚轮滚动；关闭或卸载时恢复。 */
watch(mobileOpen, (open) => {
  if (typeof document === 'undefined') return
  document.body.classList.toggle('sidebar-open', open)
})

watch(
  () => route.fullPath,
  () => {
    closeAccountMenu()
    if (mobileOpen.value) closeMobile()
    if (notificationPanelVisible.value) notificationPanelVisible.value = false
    expandActiveGroup()
    refreshUnread()
    void refreshAssistantStatus()
  },
)

watch(
  () => auth.isAuthenticated,
  (authenticated) => {
    if (authenticated) {
      startUnreadPolling()
      startUnreadStream()
      void refreshAssistantStatus()
    } else {
      assistantStatusRequestId += 1
      assistantEnabled.value = false
      stopUnreadPolling()
      stopUnreadStream()
      closeAccountMenu()
      notificationPanelVisible.value = false
      unreadCount.value = 0
    }
  },
)

/** 公告弹层关闭后，把焦点交还顶栏铃铛按钮（N8）。 */
watch(notificationPanelVisible, async (open) => {
  if (!open) {
    await nextTick()
    notificationBellRef.value?.focus()
  }
})

onMounted(() => {
  void refreshUnread()
  void refreshAssistantStatus()
  startUnreadPolling()
  startUnreadStream()
  mobileMedia?.addEventListener('change', handleMobileMediaChange)
  window.addEventListener('keydown', handleWindowKeydown)
  document.addEventListener('visibilitychange', handleVisibilityChange)
  document.addEventListener('pointerdown', handleDocumentPointerDown, true)
  // 首帧画完后再开启宽度过渡，避免首屏折叠态播放动画
  shellReadyFrame = window.requestAnimationFrame(() => {
    shellReadyFrame = null
    shellReady.value = true
  })
})

onBeforeUnmount(() => {
  if (shellReadyFrame !== null) window.cancelAnimationFrame(shellReadyFrame)
  if (switchingTimer !== null) window.clearTimeout(switchingTimer)
  stopUnreadPolling()
  stopUnreadStream()
  mobileMedia?.removeEventListener('change', handleMobileMediaChange)
  window.removeEventListener('keydown', handleWindowKeydown)
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  document.removeEventListener('pointerdown', handleDocumentPointerDown, true)
  if (typeof document !== 'undefined') document.body.classList.remove('sidebar-open')
})

function openNotifications() {
  closeAccountMenu()
  notificationPanelVisible.value = true
}

function openNotificationCenter() {
  closeAccountMenu()
  notificationPanelVisible.value = false
  void router.push('/notifications')
}

function setUnreadCount(value: number) {
  unreadCount.value = Math.max(0, value)
}

const role = computed(() => auth.role)

const menus = computed<MenuSection[]>(() => {
  if (role.value === 'STUDENT') {
    return [
      {
        items: [
          { to: '/student', label: '我的体质档案', icon: Odometer, match: '/student' },
          { to: '/student/history', label: '历史成绩与对比', icon: TrendCharts, match: '/student/history' },
          { to: '/student/ext/report', label: '体测报告分层解读', icon: Document, match: '/student/ext/report' },
        ],
        groups: [],
        dividerAfter: true,
      },
      {
        items: [],
        groups: [
          {
            key: 'student-growth',
            title: '综合提升',
            items: [
              { to: '/student/growth', label: '综合提升工作台', icon: Compass, match: '/student/growth' },
              { to: '/student/growth/plan', label: '训练计划与打卡', icon: Calendar, match: '/student/growth/plan' },
              { to: '/student/growth/profile', label: '体质画像与模拟', icon: DataAnalysis, match: '/student/growth/profile' },
              { to: '/student/growth/meals', label: '饮食营养参考', icon: KnifeFork, match: '/student/growth/meals' },
              { to: '/student/growth/reviews', label: '每周复盘周报', icon: Memo, match: '/student/growth/reviews' },
            ],
          },
          {
            key: 'student-health',
            title: '健康指导',
            items: [
              { to: '/student/ext/training', label: '健康筛查与训练指南', icon: FirstAidKit, match: '/student/ext/training' },
              { to: '/student/ext/nutrition', label: '营养参考搭配', icon: Apple, match: '/student/ext/nutrition' },
              { to: '/student/ext/venues', label: '附近运动场所', icon: Location, match: '/student/ext/venues' },
            ],
          },
        ],
        dividerAfter: true,
      },
      {
        items: [
          { to: '/student/growth/consents', label: '授权设置', icon: Setting, match: '/student/growth/consents' },
        ],
        groups: [],
      },
    ]
  }
  if (role.value === 'TEACHER') {
    return [
      {
        items: [{ to: '/teacher', label: '学生成绩登记', icon: Histogram, match: '/teacher' }],
        groups: [],
        dividerAfter: true,
      },
      {
        items: [],
        groups: [
          {
            key: 'teacher-teaching',
            title: '教学与成长',
            items: [
              { to: '/teacher/growth/adjustments', label: '计划调整审核', icon: EditPen, match: '/teacher/growth/adjustments' },
              { to: '/teacher/growth/reviews', label: '周报解释复核', icon: Memo, match: '/teacher/growth/reviews' },
              { to: '/teacher/growth/class', label: '班级成长汇总', icon: DataAnalysis, match: '/teacher/growth/class' },
            ],
          },
          {
            key: 'teacher-training',
            title: '训练治理',
            items: [
              { to: '/teacher/growth/templates', label: '训练模板治理', icon: Setting, match: '/teacher/growth/templates' },
              { to: '/teacher/ext/prescriptions', label: '训练处方复核', icon: FirstAidKit, match: '/teacher/ext/prescriptions' },
            ],
          },
        ],
      },
    ]
  }
  if (role.value === 'ADMIN') {
    return [
      {
        items: [
          { to: '/admin', label: '系统治理台', icon: Odometer, match: '/admin' },
          { to: '/admin/analytics', label: '统计分析与可视化', icon: DataAnalysis, match: '/admin/analytics' },
          { to: '/admin/overview', label: '免测与批次总览', icon: Tickets, match: '/admin/overview' },
        ],
        groups: [],
        dividerAfter: true,
      },
      {
        items: [],
        groups: [
          {
            key: 'admin-training',
            title: '训练与营养',
            items: [
              { to: '/admin/growth/templates', label: '训练模板录入', icon: Memo, match: '/admin/growth/templates' },
              { to: '/admin/growth/canteen', label: '食堂菜品与供应', icon: Bowl, match: '/admin/growth/canteen' },
              { to: '/admin/growth/foods', label: '食物营养库', icon: Food, match: '/admin/growth/foods' },
            ],
          },
          {
            key: 'admin-teaching',
            title: '教学视角',
            items: [
              { to: '/teacher', label: '体测教学视角', icon: Histogram, match: '/teacher', badge: '业务' },
              { to: '/teacher/growth/class', label: '班级成长汇总（治理视角）', icon: DataAnalysis, match: '/teacher/growth/class' },
            ],
          },
          {
            key: 'admin-access',
            title: '基础与权限',
            items: [
              { to: '/admin/users', label: '账号管理', icon: User, match: '/admin/users' },
              { to: '/admin/classes', label: '班级与授权', icon: Collection, match: '/admin/classes' },
              { to: '/admin/items', label: '项目字典', icon: Notebook, match: '/admin/items' },
              { to: '/admin/rules', label: '评分规则版本', icon: Setting, match: '/admin/rules' },
            ],
          },
          {
            key: 'admin-ops',
            title: '系统运维',
            items: [
              { to: '/admin/audit', label: '审计日志', icon: Document, match: '/admin/audit' },
              { to: '/admin/announcements', label: '系统公告', icon: Bell, match: '/admin/announcements' },
              { to: '/admin/ext/model-console', label: '模型接入与切换控制台', icon: Connection, match: '/admin/ext/model-console' },
            ],
          },
        ],
      },
    ]
  }
  if (role.value === 'GENERAL_USER') {
    return [
      {
        items: [{ to: '/general', label: '普通用户首页', icon: Odometer, match: '/general' }],
        groups: [],
      },
    ]
  }
  if (role.value === 'ACADEMIC_AFFAIRS') {
    return [
      {
        items: [{ to: '/academic-affairs', label: '院系教务首页', icon: Collection, match: '/academic-affairs' }],
        groups: [],
      },
    ]
  }
  return []
})

const roleLabel = computed(() => (role.value ? `${ROLE_LABELS[role.value]}端` : ''))
const userInitial = computed(() => (auth.user?.displayName || '访').slice(0, 1))
const currentTitle = computed(() => route.meta.title || '工作台')
const currentEyebrow = computed(() => route.meta.eyebrow || roleLabel.value)

function matchesMenuItem(item: MenuItem): boolean {
  // 精确匹配优先：先比较完整路径，避免「我的体质档案 /student」在子页面被误点亮
  if (route.path === item.match) return true
  if (item.match === '/admin' || item.match === '/student' || item.match === '/teacher') {
    // 根入口只对自身或非综合提升子页面点亮（体测批次/试卷详情保持原有行为）
    if (route.path.startsWith(item.match + '/')) {
      if (item.match === '/student') {
        return !route.path.startsWith('/student/growth') && !route.path.startsWith('/student/ext')
      }
      if (item.match === '/admin') {
        return !route.path.startsWith('/admin/growth')
          && !route.path.startsWith('/admin/ext')
          && !route.path.startsWith('/admin/analytics')
          && !route.path.startsWith('/admin/overview')
      }
      return !route.path.startsWith(item.match + '/growth')
    }
    return false
  }
  return route.path.startsWith(item.match + '/')
}

const menuSections = computed<MenuSection[]>(() =>
  menus.value.filter((section) => section.items.length > 0 || section.groups.length > 0),
)
const menuGroups = computed<MenuGroup[]>(() =>
  menuSections.value.flatMap((section) => section.groups),
)
const flatMenuItems = computed<MenuItem[]>(() =>
  menuSections.value.flatMap((section) => [
    ...section.items,
    ...section.groups.flatMap((group) => group.items),
  ]),
)

/**
 * 唯一激活项：顶层根入口（/admin、/student、/teacher）也会匹配其子路由，
 * 但只允许路径最具体的菜单项高亮，避免顶层入口与子项同时出现两个激活胶囊。
 */
const activeMenuItem = computed<MenuItem | null>(() => {
  let best: MenuItem | null = null
  let bestScore = -1
  for (const item of flatMenuItems.value) {
    if (!matchesMenuItem(item)) continue
    const score = (route.path === item.match ? 1_000_000 : 0) + item.match.length
    if (score > bestScore) {
      best = item
      bestScore = score
    }
  }
  return best
})

function isActive(item: MenuItem): boolean {
  return activeMenuItem.value === item
}

function groupStorageKey(roleValue: string): string {
  return `${SIDEBAR_GROUP_STORAGE_PREFIX}${roleValue}`
}

/** 读取分组展开偏好；内容缺失或损坏时交由默认展开规则处理。 */
function readGroupExpansion(roleValue: string): Record<string, unknown> {
  try {
    if (typeof window === 'undefined') return {}
    const raw = window.localStorage.getItem(groupStorageKey(roleValue))
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    // 存储不可读时回退到默认展开规则
  }
  return {}
}

function persistGroupExpansion() {
  const roleValue = role.value
  if (!roleValue) return
  try {
    if (typeof window === 'undefined') return
    const state: Record<string, boolean> = {}
    for (const group of menuGroups.value) {
      state[group.key] = expandedGroups.value[group.key] === true
    }
    window.localStorage.setItem(groupStorageKey(roleValue), JSON.stringify(state))
  } catch {
    // 隐私模式/存储受限时只影响本地偏好，不阻塞使用
  }
}

/** 当前路由对应的菜单项可能有多个前缀命中（如 /admin 与 /admin/users），取匹配最具体的那个。 */
function activeGroupKey(): string | null {
  let active: { key: string; matchLength: number } | null = null
  for (const group of menuGroups.value) {
    for (const item of group.items) {
      if (!isActive(item)) continue
      if (!active || item.match.length > active.matchLength) {
        active = { key: group.key, matchLength: item.match.length }
      }
    }
  }
  return active?.key ?? null
}

function groupIsActive(group: MenuGroup): boolean {
  return group.key === activeGroupKey()
}

function isGroupExpanded(key: string): boolean {
  return expandedGroups.value[key] === true
}

/** 首屏默认只展开当前路由所在分组；已有持久化偏好时优先沿用用户选择。 */
function initializeGroupExpansion() {
  const roleValue = role.value
  const groups = menuGroups.value
  if (!roleValue || groups.length === 0) {
    expandedGroups.value = {}
    return
  }
  const saved = readGroupExpansion(roleValue)
  const activeKey = activeGroupKey()
  const next: Record<string, boolean> = {}
  for (const group of groups) {
    const savedValue = saved[group.key]
    next[group.key] = typeof savedValue === 'boolean'
      ? savedValue
      : group.key === activeKey
  }
  expandedGroups.value = next
  // 不把“默认展开/默认收起”写入 localStorage：只有用户点击分组或路由变化触发
  // 的展开才持久化，避免首次进入顶层入口时把未访问分组写死为 false，
  // 导致之后直接刷新到该分组页面时被误判为“用户手动收起”。
}

/** 路由切换时展开目标分组；手动收起当前分组不会立即被强行展开。 */
function expandActiveGroup() {
  const key = activeGroupKey()
  if (!key || isGroupExpanded(key)) return
  expandedGroups.value = { ...expandedGroups.value, [key]: true }
  persistGroupExpansion()
}

function toggleGroup(key: string) {
  if (!menuGroups.value.some((group) => group.key === key)) return
  expandedGroups.value = {
    ...expandedGroups.value,
    [key]: !isGroupExpanded(key),
  }
  persistGroupExpansion()
}

function handleGroupKeydown(event: KeyboardEvent, key: string) {
  if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return
  event.preventDefault()
  toggleGroup(key)
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/** 分组展开/收起：0 与内容实际高度之间做 180ms 高度 + 透明度过渡；不支持 WAAPI 或用户要求减弱动效时直接完成。 */
function animateGroupPanel(el: Element, done: () => void, expand: boolean) {
  const node = el as HTMLElement
  if (prefersReducedMotion() || typeof node.animate !== 'function') {
    done()
    return
  }
  const contentHeight = node.scrollHeight
  node.style.overflow = 'hidden'
  const animation = node.animate(
    [
      { height: expand ? '0px' : `${contentHeight}px`, opacity: expand ? 0 : 1 },
      { height: expand ? `${contentHeight}px` : '0px', opacity: expand ? 1 : 0 },
    ],
    { duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
  )
  const finish = () => {
    if (expand) node.style.overflow = ''
    done()
  }
  animation.onfinish = finish
  animation.oncancel = finish
}

function onGroupPanelEnter(el: Element, done: () => void) {
  animateGroupPanel(el, done, true)
}

function onGroupPanelLeave(el: Element, done: () => void) {
  animateGroupPanel(el, done, false)
}

function groupHeaderId(key: string): string {
  return `sidebar-group-header-${key}`
}

function groupPanelId(key: string): string {
  return `sidebar-group-${key}`
}

watch(
  () => role.value,
  () => initializeGroupExpansion(),
  { immediate: true },
)

interface SessionTerminationConfirm {
  title: string
  message: string
  confirmButtonText: string
  cancelButtonText: string
}

const SESSION_TERMINATION_CONFIRM: Record<SessionTerminationReason, SessionTerminationConfirm> = {
  switch: {
    title: '切换账号',
    message: '切换账号会退出当前账号并返回登录页，请重新登录其他账号。未保存的修改将丢失。',
    confirmButtonText: '切换账号',
    cancelButtonText: '取消',
  },
  logout: {
    title: '退出登录',
    message: '退出后需重新登录才能继续查看成绩与教学数据。',
    confirmButtonText: '退出登录',
    cancelButtonText: '继续使用',
  },
}

/** 切换账号与退出登录共用一次会话终止流程：单一 pending 防重复，清理后统一回登录页。 */
async function terminateSession(reason: SessionTerminationReason) {
  if (sessionPending.value) return
  closeAccountMenu(true)
  sessionPending.value = reason
  const confirm = SESSION_TERMINATION_CONFIRM[reason]
  try {
    try {
      await ElMessageBox.confirm(confirm.message, confirm.title, {
        confirmButtonText: confirm.confirmButtonText,
        cancelButtonText: confirm.cancelButtonText,
        confirmButtonType: reason === 'logout' ? 'danger' : 'primary',
      })
    } catch {
      return
    }
    closeAccountMenu()
    notificationPanelVisible.value = false
    unreadCount.value = 0
    stopUnreadPolling()
    try {
      await auth.logout()
    } catch {
      // 退出接口失败时，auth.logout() 的 finally 已清理本地用户与 CSRF，仍继续返回登录页
    }
    if (reason === 'logout') {
      ElMessage.success('已安全退出')
      await router.replace({ name: 'login' })
      return
    }
    await router.replace({ name: 'login', query: { switched: '1' } })
  } finally {
    sessionPending.value = null
  }
}

function handleSwitchAccount() {
  void terminateSession('switch')
}

function handleLogout() {
  void terminateSession('logout')
}

function goAccountCenter() {
  closeAccountMenu()
  void router.push('/account')
}
</script>

<template>
  <div
    class="shell"
    :class="{ 'shell--collapsed': desktopCollapsed, 'shell--ready': shellReady }"
  >
    <a class="skip-main no-print" href="#main" @click.prevent="mainContent?.focus()">跳至主内容</a>
    <Transition name="backdrop">
      <div v-if="mobileOpen" class="shell__backdrop" @click="closeMobile(true)"></div>
    </Transition>

    <aside
      id="app-sidebar"
      class="sidebar"
      :class="{ 'sidebar--open': mobileOpen, 'sidebar--switching': sidebarSwitching }"
      :inert="isMobile && !mobileOpen"
      :aria-hidden="isMobile && !mobileOpen ? 'true' : undefined"
    >
      <div class="sidebar__brand">
        <AppLogo :light="resolvedTheme === 'dark'" />
        <button
          ref="sidebarCloseRef"
          class="sidebar__close"
          type="button"
          aria-label="收起菜单"
          @click="closeMobile(true)"
        >
          <el-icon aria-hidden="true"><Fold /></el-icon>
        </button>
      </div>

      <div class="sidebar__role">
        <span class="sidebar__role-dot"></span>
        <span class="sidebar__role-label">{{ roleLabel }}工作区</span>
        <span class="sidebar__role-code">{{ auth.user?.login }}</span>
      </div>

      <div class="sidebar__divider sidebar__divider--role" role="separator"></div>

      <nav class="sidebar__nav" aria-label="主菜单">
        <div class="sidebar__section-title">功能菜单</div>

        <!-- 桌面端整体折叠：不渲染分组标题，所有入口以图标 + tooltip 平铺 -->
        <template v-if="desktopCollapsed">
          <el-tooltip
            v-for="item in flatMenuItems"
            :key="item.to + item.label"
            :content="item.label"
            placement="right"
            :disabled="!desktopCollapsed"
            :show-after="120"
            :hide-after="0"
          >
            <RouterLink
              :to="item.to"
              class="menu-item menu-item--top"
              :class="{ 'menu-item--active': isActive(item) }"
              :title="desktopCollapsed ? undefined : item.label"
            >
              <el-icon aria-hidden="true" class="menu-item__icon"><component :is="item.icon" /></el-icon>
              <span class="menu-item__label">{{ item.label }}</span>
              <em v-if="item.badge" class="menu-item__badge">{{ item.badge }}</em>
            </RouterLink>
          </el-tooltip>
        </template>

        <template v-else>
          <template v-for="(section, sectionIndex) in menuSections" :key="`section:${sectionIndex}`">
            <el-tooltip
              v-for="item in section.items"
              :key="`top:${item.to}:${item.label}`"
              :content="item.label"
              placement="right"
              :disabled="!desktopCollapsed"
              :show-after="120"
              :hide-after="0"
            >
              <RouterLink
                :to="item.to"
                class="menu-item menu-item--top"
                :class="{ 'menu-item--active': isActive(item) }"
                :title="desktopCollapsed ? undefined : item.label"
              >
                <el-icon aria-hidden="true" class="menu-item__icon"><component :is="item.icon" /></el-icon>
                <span class="menu-item__label">{{ item.label }}</span>
                <em v-if="item.badge" class="menu-item__badge">{{ item.badge }}</em>
              </RouterLink>
            </el-tooltip>

            <div v-for="group in section.groups" :key="`group:${group.key}`" class="menu-group">
              <button
                :id="groupHeaderId(group.key)"
                class="menu-group__header"
                :class="{
                  'menu-group__header--active':
                    !isGroupExpanded(group.key) && groupIsActive(group),
                }"
                type="button"
                :aria-expanded="isGroupExpanded(group.key)"
                :aria-controls="groupPanelId(group.key)"
                @click="toggleGroup(group.key)"
                @keydown="handleGroupKeydown($event, group.key)"
              >
                <span class="menu-group__title">{{ group.title }}</span>
                <span
                  v-if="!isGroupExpanded(group.key) && groupIsActive(group)"
                  class="menu-group__active"
                  aria-hidden="true"
                ></span>
                <el-icon class="menu-group__arrow" aria-hidden="true">
                  <component :is="isGroupExpanded(group.key) ? ArrowDown : ArrowRight" />
                </el-icon>
              </button>
              <div
                :id="groupPanelId(group.key)"
                class="menu-group__items"
                :class="{ 'menu-group__items--open': isGroupExpanded(group.key) }"
                role="group"
                :aria-labelledby="groupHeaderId(group.key)"
              >
                <Transition
                  name="menu-collapse"
                  @enter="onGroupPanelEnter"
                  @leave="onGroupPanelLeave"
                >
                  <div v-if="isGroupExpanded(group.key)" class="menu-group__items-inner">
                    <el-tooltip
                      v-for="item in group.items"
                      :key="`child:${item.to}:${item.label}`"
                      :content="item.label"
                      placement="right"
                      :disabled="!desktopCollapsed"
                      :show-after="120"
                      :hide-after="0"
                    >
                      <RouterLink
                        :to="item.to"
                        class="menu-item menu-item--child"
                        :class="{ 'menu-item--active': isActive(item) }"
                        :title="desktopCollapsed ? undefined : item.label"
                      >
                        <el-icon aria-hidden="true" class="menu-item__icon"><component :is="item.icon" /></el-icon>
                        <span class="menu-item__label">{{ item.label }}</span>
                        <em v-if="item.badge" class="menu-item__badge">{{ item.badge }}</em>
                      </RouterLink>
                    </el-tooltip>
                  </div>
                </Transition>
              </div>
            </div>

            <div
              v-if="section.dividerAfter"
              :key="`divider:${sectionIndex}`"
              class="sidebar__divider"
              role="separator"
            ></div>
          </template>
        </template>
      </nav>

      <div class="sidebar__bottom">
        <div class="sidebar__note">
          <DemoBadge small text="演示环境" />
          <p><strong>DEMO_2024</strong> 仅供模拟演示，规则以批次绑定版本为准。</p>
        </div>

        <div class="sidebar__foot">
          <span>FitInsight v1.0.0</span>
          <span>Spring Boot · Vue 3</span>
        </div>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <div class="topbar__left">
          <button
            ref="topbarMenuRef"
            class="topbar__menu"
            type="button"
            aria-label="打开菜单"
            aria-controls="app-sidebar"
            :aria-expanded="mobileOpen"
            @click="openMobile"
          >
            <el-icon aria-hidden="true"><Expand /></el-icon>
          </button>
          <button
            class="topbar__collapse"
            type="button"
            :aria-label="collapsed ? '展开菜单' : '折叠菜单'"
            :aria-expanded="!collapsed"
            aria-controls="app-sidebar"
            :title="collapsed ? '展开菜单' : '折叠菜单'"
            @click="toggleCollapsed"
          >
            <el-icon aria-hidden="true"><component :is="collapsed ? Expand : Fold" /></el-icon>
          </button>
          <div class="topbar__crumb">
            <span>{{ currentEyebrow }}</span>
            <i>/</i>
            <strong :title="currentTitle">{{ currentTitle }}</strong>
          </div>
        </div>

        <div class="topbar__right">
          <FeatureSearch />
          <button
            class="topbar__theme"
            type="button"
            :aria-label="themeToggleLabel"
            :title="themeToggleLabel"
            @click="toggleTheme"
          >
            <el-icon aria-hidden="true">
              <component :is="resolvedTheme === 'dark' ? Sunny : Moon" />
            </el-icon>
          </button>
          <button
            v-if="!mustChangePassword"
            ref="notificationBellRef"
            class="topbar__bell"
            type="button"
            aria-haspopup="dialog"
            :aria-expanded="notificationPanelVisible"
            :aria-label="unreadCount > 0 ? `打开公告，${unreadCount} 条未读` : '打开公告'"
            :title="unreadCount > 0 ? `${unreadCount} 条未读通知` : '通知中心'"
            @click="openNotifications"
          >
            <el-icon aria-hidden="true"><Bell /></el-icon>
            <span v-if="unreadCount > 0" class="topbar__bell-dot" aria-hidden="true"></span>
          </button>
          <span class="topbar__role">{{ roleLabel }}</span>
          <div
            ref="accountMenuRootRef"
            class="topbar__account"
            @focusout="handleAccountFocusOut"
          >
            <button
              ref="accountMenuTriggerRef"
              class="topbar__user topbar__account-trigger"
              :class="{ 'topbar__user--active': route.path === '/account' }"
              type="button"
              aria-haspopup="menu"
              :aria-expanded="accountMenuOpen"
              aria-controls="account-menu"
              :aria-label="`账户菜单：${auth.user?.displayName || '未登录'}`"
              title="账户菜单"
              @click="toggleAccountMenu"
              @keydown="handleAccountTriggerKeydown"
            >
              <span class="topbar__avatar">{{ userInitial }}</span>
              <span class="topbar__user-text">
                <strong>{{ auth.user?.displayName || '未登录' }}</strong>
                <small>{{ auth.user?.login }}</small>
              </span>
              <el-icon class="topbar__account-chevron" aria-hidden="true">
                <component :is="accountMenuOpen ? ArrowUp : ArrowDown" />
              </el-icon>
            </button>
            <div
              v-if="accountMenuOpen"
              id="account-menu"
              ref="accountMenuRef"
              class="account-menu"
              role="menu"
              aria-label="账户菜单"
              @keydown="handleAccountMenuKeydown"
            >
              <button
                type="button"
                class="account-menu__item"
                role="menuitem"
                :disabled="sessionBusy"
                @click="goAccountCenter"
              >
                <el-icon aria-hidden="true"><User /></el-icon>
                <span class="account-menu__label">个人中心</span>
              </button>
              <button
                type="button"
                class="account-menu__item"
                role="menuitem"
                :disabled="sessionBusy"
                :aria-busy="sessionPending === 'switch'"
                @click="handleSwitchAccount"
              >
                <el-icon
                  v-if="sessionPending === 'switch'"
                  class="account-menu__spinner"
                  aria-hidden="true"
                >
                  <Loading />
                </el-icon>
                <el-icon v-else aria-hidden="true"><Switch /></el-icon>
                <span class="account-menu__label">切换账号</span>
              </button>
              <div class="account-menu__divider" role="separator"></div>
              <button
                type="button"
                class="account-menu__item account-menu__item--danger topbar__logout"
                role="menuitem"
                :disabled="sessionBusy"
                :aria-busy="sessionPending === 'logout'"
                @click="handleLogout"
              >
                <el-icon
                  v-if="sessionPending === 'logout'"
                  class="account-menu__spinner"
                  aria-hidden="true"
                >
                  <Loading />
                </el-icon>
                <el-icon v-else aria-hidden="true"><SwitchButton /></el-icon>
                <span class="account-menu__label">退出登录</span>
              </button>
              <div class="account-menu__divider" role="separator"></div>
              <div class="account-menu__appearance" role="group" aria-label="外观">
                <span class="account-menu__appearance-title">外观</span>
                <div class="account-menu__appearance-options">
                  <button
                    v-for="option in themeModeOptions"
                    :key="option.value"
                    type="button"
                    class="account-menu__appearance-option"
                    :class="{
                      'account-menu__appearance-option--active': themeMode === option.value,
                    }"
                    role="menuitemradio"
                    :aria-checked="themeMode === option.value"
                    @click="setThemeMode(option.value)"
                  >
                    {{ option.label }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main id="main" ref="mainContent" class="content" tabindex="-1">
        <RouterView v-slot="{ Component }">
          <Transition name="fade-up" mode="out-in">
            <component :is="Component" :key="route.fullPath" />
          </Transition>
        </RouterView>
      </main>
    </div>
  </div>

  <NotificationPanel
    v-model:visible="notificationPanelVisible"
    :unread-count="unreadCount"
    @unread-change="setUnreadCount"
    @open-all="openNotificationCenter"
  />

  <XiaoXiAssistant v-if="assistantVisible" @assistant-disabled="handleAssistantDisabled" />
</template>

<style scoped>
/* 移动端抽屉打开时锁定页面滚动（由脚本 watch(mobileOpen) 切换类名） */
:global(body.sidebar-open) {
  overflow: hidden;
}

.shell {
  min-height: 100vh;
  --sidebar-current-w: var(--sidebar-w);
}

.shell--collapsed {
  --sidebar-current-w: var(--sidebar-w-collapsed);
}

/* ---------- 侧栏：浅色为浅灰底 + 右分隔线，深色为近黑纯色，无渐变/点阵/投影 ---------- */
.sidebar {
  box-sizing: border-box;
  position: fixed;
  inset: 0 auto 0 0;
  width: var(--sidebar-current-w);
  height: 100vh;
  /* 移动端浏览器工具栏伸缩时以动态视口高度为准，失败时回退 100vh */
  height: 100dvh;
  z-index: 40;
  display: flex;
  flex-direction: column;
  /* 底部说明区改为独立 flex 行贴底，侧栏底部不再保留内边距 */
  padding: var(--space-5) 14px 0;
  color: var(--color-sidebar-text);
  background: var(--color-sidebar-bg);
  border-right: 1px solid var(--color-sidebar-border);
  /* 侧栏自身不滚动：品牌/角色固定在顶部，菜单区独立滚动，说明与版本固定在底部 */
  overflow: hidden;
}

.sidebar--switching {
  will-change: width;
}

/* 首屏不播放宽度过渡；.shell--ready 在挂载后的第一帧才添加 */
.shell--ready .sidebar {
  transition:
    width 220ms cubic-bezier(0.2, 0, 0, 1),
    padding-left 220ms cubic-bezier(0.2, 0, 0, 1),
    padding-right 220ms cubic-bezier(0.2, 0, 0, 1);
}

.sidebar__brand {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 6px 18px;
}

.sidebar__brand :deep(.brand) {
  min-width: 0;
  gap: 10px;
  transition: gap 220ms cubic-bezier(0.2, 0, 0, 1);
}

.sidebar__brand :deep(.brand__text) {
  max-width: 180px;
  overflow: hidden;
  white-space: nowrap;
  transition:
    opacity 120ms ease,
    max-width 220ms cubic-bezier(0.2, 0, 0, 1);
}

.sidebar__close {
  flex: none;
  display: none;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--color-sidebar-border);
  background: transparent;
  color: var(--color-sidebar-text);
  width: 32px;
  height: 32px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition:
    background-color var(--motion-fast),
    border-color var(--motion-fast),
    color var(--motion-fast);
}

.sidebar__close:hover {
  background: var(--color-sidebar-hover);
  color: var(--color-sidebar-text-strong);
}

.sidebar__close:focus-visible {
  outline: 2px solid var(--color-sidebar-accent);
  outline-offset: 2px;
}

.sidebar__role {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 6px var(--space-2);
  padding: 8px;
  border-radius: var(--radius-pill);
  background: var(--color-sidebar-hover);
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--color-sidebar-text);
  transition:
    margin 220ms cubic-bezier(0.2, 0, 0, 1),
    padding 220ms cubic-bezier(0.2, 0, 0, 1),
    gap 220ms cubic-bezier(0.2, 0, 0, 1);
}

.sidebar__role-label,
.sidebar__role-code {
  overflow: hidden;
  white-space: nowrap;
  transition:
    opacity 120ms ease,
    max-width 220ms cubic-bezier(0.2, 0, 0, 1);
}

.sidebar__role-label {
  min-width: 0;
  text-overflow: ellipsis;
  max-width: 160px;
}

.sidebar__role-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-sidebar-accent);
}

.sidebar__role-code {
  flex: none;
  max-width: 84px;
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  color: var(--color-sidebar-text-muted);
}

.sidebar__divider {
  flex: none;
  height: 1px;
  margin: var(--space-2) var(--space-2);
  background: var(--color-sidebar-border);
}

.sidebar__divider--role {
  margin: 0 var(--space-2) var(--space-2);
}

.sidebar__nav {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  gap: 4px;
  /* 唯一滚动区：品牌/角色固定在顶部、说明/版本固定在底部，只有菜单区滚动；
     滚动条完整落在菜单区高度内，不会被底部说明遮挡 */
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  /* 始终为 6px 滚动条预留槽位，再用负右边距把槽位移入侧栏 14px 内边距：
     菜单内容可用宽度在“有滚动条 / 无滚动条”两种状态下完全一致，行内元素不跳动 */
  scrollbar-gutter: stable;
  margin-right: -6px;
  padding-bottom: var(--space-2);
}

/* Chromium / Edge：只用 ::-webkit-scrollbar 自定义 6px 细滚动条，隐藏原生上下箭头按钮 */
.sidebar__nav::-webkit-scrollbar {
  width: 6px;
}

.sidebar__nav::-webkit-scrollbar-button {
  display: none;
  width: 0;
  height: 0;
}

.sidebar__nav::-webkit-scrollbar-track {
  background: transparent;
}

.sidebar__nav::-webkit-scrollbar-thumb {
  background: var(--color-scrollbar);
  border-radius: var(--radius-pill);
}

.sidebar__nav::-webkit-scrollbar-thumb:hover {
  background: var(--color-text-tertiary);
}

.sidebar__nav::-webkit-scrollbar-corner {
  background: transparent;
}

/* Firefox（不支持 ::-webkit-scrollbar）：仅在此分支使用标准细滚动条，Chromium 不命中 */
@supports not selector(::-webkit-scrollbar) {
  .sidebar__nav {
    scrollbar-width: thin;
    scrollbar-color: var(--color-scrollbar) transparent;
  }

  .shell--collapsed .sidebar__nav {
    scrollbar-width: none;
  }
}

.sidebar__section-title {
  /* 作为滚动容器的直接 flex 子项必须禁止收缩，否则菜单超高时标题/菜单行会被压扁 */
  flex: none;
  max-height: 32px;
  padding: 0 10px 8px;
  overflow: hidden;
  white-space: nowrap;
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--color-sidebar-text-muted);
  transition:
    max-height 220ms cubic-bezier(0.2, 0, 0, 1),
    padding 220ms cubic-bezier(0.2, 0, 0, 1),
    opacity 120ms ease,
    visibility 0s linear 0s;
}

.menu-group {
  flex: none;
  display: flex;
  flex-direction: column;
}

.menu-group + .menu-group {
  margin-top: var(--space-3);
}

/* 分组标题：整行 40px 可点击行，浅底胶囊 hover，展开时显示箭头 */
.menu-group__header {
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  height: var(--menu-row-height);
  padding: 0 var(--menu-inline-padding);
  border: 0;
  border-radius: var(--radius-lg);
  background: transparent;
  color: var(--color-sidebar-text-muted);
  font: inherit;
  font-size: var(--text-base);
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--motion-fast),
    color var(--motion-fast);
}

.menu-group__header:hover {
  background: var(--color-sidebar-hover);
  color: var(--color-sidebar-text-strong);
}

.menu-group__header:focus-visible {
  outline: 2px solid var(--color-sidebar-accent);
  outline-offset: -2px;
}

.menu-group__header--active .menu-group__title {
  color: var(--color-sidebar-text-strong);
  font-weight: 600;
}

.menu-group__title {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.menu-group__active {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--color-sidebar-accent);
}

.menu-group__arrow {
  flex: none;
  width: var(--menu-arrow-size);
  height: var(--menu-arrow-size);
  font-size: var(--menu-arrow-size);
  color: currentColor;
}

.menu-group__items {
  position: relative;
  margin-top: var(--menu-item-gap);
}

.menu-group__items-inner {
  display: flex;
  flex-direction: column;
  gap: var(--menu-item-gap);
}

/* 子项左侧 1px 竖向引导线；仅展开时显示（距侧栏左约 20px） */
.menu-group__items--open::before {
  content: '';
  position: absolute;
  left: var(--menu-guide-offset);
  top: var(--menu-guide-inset);
  bottom: var(--menu-guide-inset);
  width: 1px;
  background: var(--color-sidebar-border);
}

/* 分组成员相对顶层菜单项向右缩进，整行保留胶囊激活态与 badge 结构 */
.menu-item.menu-item--child {
  height: var(--menu-child-height);
  padding-left: var(--menu-child-indent);
  font-size: var(--text-sm);
}

.menu-item {
  position: relative;
  /* 禁止在菜单超高时被压缩：行高必须严格保持 40px / 38px */
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--menu-gap);
  width: 100%;
  height: var(--menu-row-height);
  padding: 0 var(--menu-inline-padding) 0 var(--menu-top-indent);
  border-radius: var(--radius-lg);
  color: var(--color-sidebar-text);
  font-size: var(--text-base);
  font-weight: 500;
  transition:
    background-color var(--motion-fast),
    color var(--motion-fast),
    padding-left 220ms cubic-bezier(0.2, 0, 0, 1),
    padding-right 220ms cubic-bezier(0.2, 0, 0, 1);
}

.menu-item:hover {
  background: var(--color-sidebar-hover);
  color: var(--color-sidebar-text-strong);
}

/* 激活态：柔和翡翠底色 + 左侧细指示条，文字与图标使用主色，不使用厚重色块 */
.menu-item--active,
.menu-item--active:hover {
  background: var(--color-sidebar-active);
  color: var(--color-primary);
  font-weight: 600;
}

.menu-item--active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  width: 3px;
  height: 18px;
  border-radius: 0 3px 3px 0;
  background: var(--color-sidebar-accent);
  transform: translateY(-50%);
}

.menu-item:focus-visible {
  outline: 2px solid var(--color-sidebar-accent);
  outline-offset: -2px;
}

.menu-item__icon {
  flex: none;
  width: var(--menu-icon-size);
  height: var(--menu-icon-size);
  font-size: var(--menu-icon-size);
  color: inherit;
}

.menu-item--child .menu-item__icon {
  width: var(--menu-child-icon-size);
  height: var(--menu-child-icon-size);
  font-size: var(--menu-child-icon-size);
}

.menu-item__label {
  display: block;
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  transition:
    opacity 120ms ease,
    width 220ms cubic-bezier(0.2, 0, 0, 1);
}

.menu-item__badge,
.menu-item em {
  flex: none;
  margin-left: auto;
  font-style: normal;
  font-size: var(--text-2xs);
  font-weight: 500;
  line-height: 1.5;
  padding: 1px 6px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-primary-border);
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

/* 底部说明/版本：flex 列尾部固定行，贴在侧栏底部并通栏显示分隔线；
   与菜单滚动区并列而非覆盖，滚动条与最后一项不会被遮挡 */
.sidebar__bottom {
  flex: none;
  margin: 0 -14px;
  padding: 12px 14px 16px;
  background: var(--color-sidebar-bg);
  border-top: 1px solid var(--color-sidebar-border);
}

/* 侧栏底部说明：低对比度纯文本，模拟数据徽章保持清晰 */
.sidebar__note {
  flex: none;
  max-height: 84px;
  margin-top: 0;
  padding: 0 8px;
  overflow: hidden;
  transition:
    max-height 220ms cubic-bezier(0.2, 0, 0, 1),
    margin-top 220ms cubic-bezier(0.2, 0, 0, 1),
    padding 220ms cubic-bezier(0.2, 0, 0, 1),
    opacity 120ms ease,
    visibility 0s linear 0s;
}

.sidebar__note p {
  margin-top: 5px;
  font-size: var(--text-2xs);
  line-height: 1.5;
  color: var(--color-sidebar-text-muted);
}

.sidebar__note strong {
  margin-right: 4px;
  color: var(--color-sidebar-text);
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  font-weight: 500;
}

.sidebar__foot {
  flex: none;
  max-height: 64px;
  padding: 10px 8px 0;
  display: flex;
  flex-wrap: nowrap;
  justify-content: space-between;
  gap: 8px;
  overflow: hidden;
  white-space: nowrap;
  font-size: var(--text-2xs);
  color: var(--color-sidebar-text-muted);
  opacity: 0.82;
  transition:
    max-height 220ms cubic-bezier(0.2, 0, 0, 1),
    padding 220ms cubic-bezier(0.2, 0, 0, 1),
    opacity 120ms ease,
    visibility 0s linear 0s;
}

.sidebar__foot > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.main {
  margin-left: var(--sidebar-current-w);
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.shell--ready .main {
  transition: margin-left 220ms cubic-bezier(0.2, 0, 0, 1);
}

/*
 * 小析面板为右侧浮层抽屉（position: fixed），不参与主内容布局：
 * 打开/关闭面板不再改变 .main 的宽度或 padding，避免挤压 5 列事实卡片与表格。
 * 抽屉宽度/层级/单滚动容器样式统一在 XiaoXiAssistant.vue 内维护。
 *
 * 桌面散步模式（body.assistant-patrol-on）下，桌宠只走底部 112px 安全停靠栏；
 * 主内容底部让出同等高度，确保滚动到页尾时分数卡/表格/主按钮不被停靠栏覆盖。
 * 窄屏默认不开启散步，因此不会默认产生底部留白。
 */
body.assistant-patrol-on .main {
  padding-bottom: var(--assistant-pet-dock-h, 112px);
}

/* ---------- 顶栏：与页面底色融合 + 1px 底边，无毛玻璃 ---------- */
.topbar {
  position: sticky;
  top: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  height: var(--topbar-h);
  padding: 0 var(--space-5);
  background: var(--color-bg-page);
  border-bottom: 1px solid var(--color-border);
}

.topbar__left {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}

.topbar__menu {
  display: none;
  flex: none;
  border: 1px solid var(--color-border);
  background: var(--color-bg-surface);
  color: var(--color-text-primary);
  width: 32px;
  height: 32px;
  border-radius: var(--radius-md);
  cursor: pointer;
  align-items: center;
  justify-content: center;
}

.topbar__collapse {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-surface);
  color: var(--color-text-secondary);
  cursor: pointer;
  transition:
    border-color var(--motion-fast),
    color var(--motion-fast);
}

.topbar__menu:hover,
.topbar__collapse:hover {
  border-color: var(--color-primary);
  color: var(--color-primary);
}

.topbar__menu:focus-visible,
.topbar__collapse:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
  border-color: var(--color-primary);
}

.topbar__crumb {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
  white-space: nowrap;
  min-width: 0;
}

.topbar__crumb i {
  font-style: normal;
  color: var(--color-border-strong);
  flex-shrink: 0;
}

.topbar__crumb > span {
  flex-shrink: 0;
}

.topbar__crumb strong {
  color: var(--color-text-primary);
  font-weight: 600;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.topbar__right {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-shrink: 0;
}

.topbar__role {
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: var(--text-xs);
  font-weight: 500;
}

/* 顶栏工具按钮：通知铃铛与主题切换同尺寸同边框，未读以纯色圆点提示 */
.topbar__bell,
.topbar__theme {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-surface);
  color: var(--color-text-secondary);
  cursor: pointer;
}

.topbar__bell:hover,
.topbar__theme:hover {
  color: var(--color-primary);
  border-color: var(--color-primary);
}

.topbar__bell:focus-visible,
.topbar__theme:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
  border-color: var(--color-primary);
}

.topbar__bell-dot {
  position: absolute;
  top: 2px;
  right: 2px;
  box-sizing: content-box;
  width: 8px;
  height: 8px;
  border: 1px solid var(--color-bg-surface);
  border-radius: var(--radius-pill);
  background: var(--color-danger);
}

.topbar__account {
  position: relative;
  flex: 0 0 auto;
}

.topbar__user {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px var(--space-2);
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  min-width: 0;
  color: inherit;
  font: inherit;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
  transition: background-color var(--motion-fast);
}

.topbar__user:hover,
.topbar__account-trigger[aria-expanded='true'] {
  background: var(--color-bg-hover);
}

.topbar__user:active {
  background: var(--color-bg-hover);
}

.topbar__user:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.topbar__user--active {
  background: var(--color-primary-soft);
}

.topbar__avatar {
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-hover);
  color: var(--color-text-secondary);
  font-weight: 600;
  font-size: var(--text-sm);
}

.topbar__user-text {
  display: flex;
  flex-direction: column;
  line-height: 1.3;
}

.topbar__user-text strong {
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-text-primary);
  white-space: nowrap;
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.topbar__user-text small {
  max-width: 120px;
  overflow: hidden;
  color: var(--color-text-tertiary);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.topbar__account-chevron {
  flex: none;
  color: var(--color-text-tertiary);
  font-size: var(--text-base);
}

/* ---------- 账户菜单：白底实色弹层，危险项单独着色 ---------- */
.account-menu {
  position: absolute;
  top: calc(100% + var(--space-2));
  right: 0;
  z-index: 50;
  width: 216px;
  max-width: calc(100vw - var(--space-4));
  padding: var(--space-2);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-surface);
  box-shadow: var(--shadow-popover);
}

.account-menu__item {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  min-height: 36px;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-primary);
  font: inherit;
  font-size: var(--text-sm);
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--motion-fast),
    color var(--motion-fast);
}

.account-menu__item:hover:not(:disabled) {
  background: var(--color-bg-hover);
}

.account-menu__item:active:not(:disabled) {
  background: var(--color-bg-hover);
}

.account-menu__item:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: -2px;
}

.account-menu__item:disabled {
  color: var(--color-text-tertiary);
  cursor: not-allowed;
  opacity: 0.7;
}

.account-menu__item .el-icon {
  flex: none;
  font-size: var(--text-md);
}

.account-menu__label {
  flex: 1 1 auto;
  min-width: 0;
}

.account-menu__item--danger {
  color: var(--color-danger);
}

.account-menu__divider {
  height: 1px;
  margin: var(--space-1) 0;
  background: var(--color-border-light);
}

.account-menu__spinner {
  animation: hc-spin 1s linear infinite;
}

/* 账户菜单内嵌外观切换：三个等宽小按钮，复用同一 useTheme 状态 */
.account-menu__appearance {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-1) 4px 2px;
}

.account-menu__appearance-title {
  padding-left: 2px;
  font-size: var(--text-2xs);
  font-weight: 500;
  color: var(--color-text-tertiary);
}

.account-menu__appearance-options {
  display: flex;
  gap: 4px;
}

.account-menu__appearance-option {
  flex: 1 1 0;
  min-width: 0;
  min-height: 28px;
  padding: 2px 4px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-2xs);
  cursor: pointer;
  transition:
    background-color var(--motion-fast),
    border-color var(--motion-fast),
    color var(--motion-fast);
}

.account-menu__appearance-option:hover {
  border-color: var(--color-border-strong);
  color: var(--color-text-primary);
}

.account-menu__appearance-option:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: -2px;
}

.account-menu__appearance-option--active {
  border-color: var(--color-primary-border);
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.content {
  flex: 1;
  width: 100%;
  max-width: calc(var(--content-max) + 2 * var(--space-5));
  margin: 0 auto;
  padding: var(--space-5);
}

.shell__backdrop {
  display: none;
}

/* ---------- 桌面端折叠态：只留图标与激活指示条 ---------- */
.shell--collapsed .sidebar {
  padding-left: 12px;
  padding-right: 12px;
}

.shell--collapsed .sidebar__brand {
  justify-content: center;
  padding-left: 0;
  padding-right: 0;
}

/* 折叠态菜单区仍可纵向滚动，但不显示滚动条，避免 64px 宽度下挤占图标居中区域；
   取消负右边距与稳定槽位，保证 40px 行宽内图标/激活胶囊保持居中 */
.shell--collapsed .sidebar__nav {
  margin-right: 0;
  padding-bottom: 0;
  scrollbar-gutter: auto;
}

.shell--collapsed .sidebar__nav::-webkit-scrollbar {
  display: none;
}

.shell--collapsed .sidebar__brand :deep(.brand) {
  gap: 0;
}

.shell--collapsed .sidebar__brand :deep(.brand__text) {
  max-width: 0;
  opacity: 0;
  pointer-events: none;
}

.shell--collapsed .sidebar__role {
  /* 折叠时只保留角色状态圆点，去掉胶囊底色，避免呈现成无文字的孤立按钮 */
  margin: 0 0 14px;
  padding: 2px 0;
  height: 10px;
  justify-content: center;
  gap: 0;
  border-radius: 0;
  background: transparent;
}

.shell--collapsed .sidebar__role-label,
.shell--collapsed .sidebar__role-code {
  max-width: 0;
  opacity: 0;
  pointer-events: none;
}

.shell--collapsed .sidebar__role-code {
  margin-left: 0;
}

.shell--collapsed .sidebar__divider {
  display: none;
}

.shell--collapsed .sidebar__section-title {
  max-height: 0;
  padding-top: 0;
  padding-bottom: 0;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition:
    max-height 220ms cubic-bezier(0.2, 0, 0, 1),
    padding 220ms cubic-bezier(0.2, 0, 0, 1),
    opacity 120ms ease,
    visibility 0s linear 220ms;
}

.shell--collapsed .menu-item {
  width: 100%;
  height: var(--menu-row-height);
  justify-content: center;
  gap: 0;
  padding-left: 0;
  padding-right: 0;
}

.shell--collapsed .menu-item--active::before {
  display: none;
}

.shell--collapsed .menu-item__label {
  flex: 0 0 0;
  width: 0;
  opacity: 0;
  pointer-events: none;
}

.shell--collapsed .menu-item__badge {
  display: none;
}

.shell--collapsed .sidebar__bottom {
  display: none;
}

/* 移动端遮罩淡入淡出；离开时由 Transition 保留到动画结束 */
.backdrop-enter-active,
.backdrop-leave-active {
  transition: opacity 180ms ease;
}

.backdrop-enter-from,
.backdrop-leave-to {
  opacity: 0;
}

@media (max-width: 1100px) {
  .sidebar {
    width: var(--sidebar-w);
    transform: translateX(-105%);
    transition: transform 240ms cubic-bezier(0.2, 0, 0, 1);
  }
  .shell--ready .sidebar {
    transition: transform 240ms cubic-bezier(0.2, 0, 0, 1);
  }
  .sidebar--open {
    transform: translateX(0);
  }
  .sidebar__close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .shell__backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 35;
    background: var(--color-overlay);
  }
  .main {
    margin-left: 0;
  }
  .shell--ready .main {
    transition: none;
  }
  .topbar__menu {
    display: inline-flex;
  }
  .topbar__collapse {
    display: none;
  }
}

@media (max-width: 768px) {
  .topbar {
    padding: 0 var(--space-2);
    height: auto;
    min-height: var(--topbar-h);
  }
  .topbar,
  .topbar__left,
  .topbar__right {
    gap: var(--space-2);
  }
  .topbar__user {
    padding: 4px var(--space-2);
  }
  .topbar__crumb {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0 var(--space-1);
  }
  .topbar__crumb > span {
    grid-column: 1 / -1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: var(--text-xs);
    white-space: nowrap;
  }
  .topbar__role {
    display: none;
  }
  .topbar__user-text small {
    display: none;
  }
  .content {
    padding: var(--space-4) var(--space-4) var(--space-6);
  }
}
</style>
