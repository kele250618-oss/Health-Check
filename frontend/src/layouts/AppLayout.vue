<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  Apple,
  ArrowLeft,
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
  Location,
  Memo,
  Notebook,
  Odometer,
  Setting,
  SwitchButton,
  Tickets,
  TrendCharts,
  User,
  UserFilled,
} from '@element-plus/icons-vue'
import AppLogo from '@/components/AppLogo.vue'
import DemoBadge from '@/components/DemoBadge.vue'
import NotificationPanel from '@/components/NotificationPanel.vue'
import { getUnreadCount } from '@/api/notification'
import { useAuthStore } from '@/stores/auth'
import { ROLE_LABELS } from '@/utils/format'

interface MenuItem {
  to: string
  label: string
  icon: typeof DataAnalysis
  match: string
  badge?: string
}

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const loggingOut = ref(false)
const unreadCount = ref(0)
const notificationPanelVisible = ref(false)
const notificationBellRef = ref<HTMLButtonElement | null>(null)

/** 桌面端侧边栏折叠偏好：首屏渲染前同步读取，避免先展开再折叠的闪烁。 */
const SIDEBAR_STORAGE_KEY = 'hc.sidebar.collapsed'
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
const isMobile = ref(mobileMedia?.matches ?? false)
const shellReady = ref(false)
const sidebarSwitching = ref(false)
const sidebarCloseRef = ref<HTMLButtonElement | null>(null)
const topbarMenuRef = ref<HTMLButtonElement | null>(null)
let shellReadyFrame: number | null = null
let switchingTimer: number | null = null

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

function handleWindowKeydown(event: KeyboardEvent) {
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

/** 公告未读红点（EXAM-04）：进入应用与切换页面时刷新，公告弹层内操作后通过 unread-change 即时同步。 */
async function refreshUnread() {
  if (!auth.isAuthenticated) return
  try {
    const result = await getUnreadCount()
    unreadCount.value = result.unreadCount
  } catch {
    // 角标获取失败保持原值，不打扰主流程
  }
}

watch(
  () => route.fullPath,
  () => {
    if (mobileOpen.value) closeMobile()
    if (notificationPanelVisible.value) notificationPanelVisible.value = false
    refreshUnread()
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
  mobileMedia?.addEventListener('change', handleMobileMediaChange)
  window.addEventListener('keydown', handleWindowKeydown)
  // 首帧画完后再开启宽度过渡，避免首屏折叠态播放动画
  shellReadyFrame = window.requestAnimationFrame(() => {
    shellReadyFrame = null
    shellReady.value = true
  })
})

onBeforeUnmount(() => {
  if (shellReadyFrame !== null) window.cancelAnimationFrame(shellReadyFrame)
  if (switchingTimer !== null) window.clearTimeout(switchingTimer)
  mobileMedia?.removeEventListener('change', handleMobileMediaChange)
  window.removeEventListener('keydown', handleWindowKeydown)
})

function openNotifications() {
  notificationPanelVisible.value = true
}

function openNotificationCenter() {
  notificationPanelVisible.value = false
  void router.push('/notifications')
}

function setUnreadCount(value: number) {
  unreadCount.value = Math.max(0, value)
}

const role = computed(() => auth.role)

const menus = computed<MenuItem[]>(() => {
  if (role.value === 'STUDENT') {
    return [
      { to: '/student', label: '我的体质档案', icon: Odometer, match: '/student' },
      { to: '/student/history', label: '历史成绩与对比', icon: TrendCharts, match: '/student/history' },
      { to: '/student/growth', label: '综合提升工作台', icon: Compass, match: '/student/growth' },
      { to: '/student/growth/plan', label: '训练计划与打卡', icon: Calendar, match: '/student/growth/plan' },
      { to: '/student/growth/profile', label: '体质画像与模拟', icon: DataAnalysis, match: '/student/growth/profile' },
      { to: '/student/growth/meals', label: '饮食营养参考', icon: KnifeFork, match: '/student/growth/meals' },
      { to: '/student/growth/reviews', label: '每周复盘周报', icon: Memo, match: '/student/growth/reviews' },
      { to: '/student/growth/consents', label: '授权设置', icon: Setting, match: '/student/growth/consents' },
      { to: '/student/ext/report', label: '体测报告分层解读', icon: Document, match: '/student/ext/report' },
      { to: '/student/ext/training', label: '健康筛查与训练指南', icon: FirstAidKit, match: '/student/ext/training' },
      { to: '/student/ext/nutrition', label: '营养参考搭配', icon: Apple, match: '/student/ext/nutrition' },
      { to: '/student/ext/venues', label: '附近运动场所', icon: Location, match: '/student/ext/venues' },
    ]
  }
  if (role.value === 'TEACHER') {
    return [
      { to: '/teacher', label: '学生成绩登记', icon: Histogram, match: '/teacher' },
      { to: '/teacher/growth/adjustments', label: '计划调整审核', icon: EditPen, match: '/teacher/growth/adjustments' },
      { to: '/teacher/growth/reviews', label: '周报解释复核', icon: Memo, match: '/teacher/growth/reviews' },
      { to: '/teacher/growth/class', label: '班级成长汇总', icon: DataAnalysis, match: '/teacher/growth/class' },
      { to: '/teacher/growth/templates', label: '训练模板治理', icon: Setting, match: '/teacher/growth/templates' },
      { to: '/teacher/ext/prescriptions', label: '训练处方复核', icon: FirstAidKit, match: '/teacher/ext/prescriptions' },
    ]
  }
  if (role.value === 'ADMIN') {
    return [
      { to: '/admin', label: '系统治理台', icon: Odometer, match: '/admin' },
      { to: '/admin/analytics', label: '统计分析与可视化', icon: DataAnalysis, match: '/admin/analytics' },
      { to: '/admin/users', label: '账号管理', icon: User, match: '/admin/users' },
      { to: '/admin/classes', label: '班级与授权', icon: Collection, match: '/admin/classes' },
      { to: '/admin/items', label: '项目字典', icon: Notebook, match: '/admin/items' },
      { to: '/admin/rules', label: '评分规则版本', icon: Setting, match: '/admin/rules' },
      { to: '/admin/audit', label: '审计日志', icon: Document, match: '/admin/audit' },
      { to: '/admin/overview', label: '免测与批次总览', icon: Tickets, match: '/admin/overview' },
      { to: '/admin/growth/templates', label: '训练模板录入', icon: Memo, match: '/admin/growth/templates' },
      { to: '/admin/growth/canteen', label: '食堂菜品与供应', icon: Bowl, match: '/admin/growth/canteen' },
      { to: '/admin/growth/foods', label: '食物营养库', icon: Food, match: '/admin/growth/foods' },
      { to: '/admin/ext/model-console', label: '模型接入与切换控制台', icon: Connection, match: '/admin/ext/model-console' },
      { to: '/teacher', label: '体测教学视角', icon: Histogram, match: '/teacher', badge: '业务' },
      { to: '/teacher/growth/class', label: '班级成长汇总（治理视角）', icon: DataAnalysis, match: '/teacher/growth/class' },
    ]
  }
  return []
})

const roleLabel = computed(() => (role.value ? `${ROLE_LABELS[role.value]}端` : ''))
const userInitial = computed(() => (auth.user?.displayName || '访').slice(0, 1))
const currentTitle = computed(() => route.meta.title || '工作台')
const currentEyebrow = computed(() => route.meta.eyebrow || roleLabel.value)

function isActive(item: MenuItem): boolean {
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

async function handleLogout() {
  if (loggingOut.value) return
  try {
    await ElMessageBox.confirm('退出后需重新登录才能继续查看成绩与教学数据。', '退出登录', {
      confirmButtonText: '退出登录',
      cancelButtonText: '继续使用',
      type: 'warning',
    })
  } catch {
    return
  }
  loggingOut.value = true
  try {
    try {
      await auth.logout()
    } catch {
      // 后端不可达时本地登录态已在 store 中清理
    }
    ElMessage.success('已安全退出')
    await router.replace({ name: 'login' })
  } finally {
    loggingOut.value = false
  }
}
</script>

<template>
  <div
    class="shell"
    :class="{ 'shell--collapsed': desktopCollapsed, 'shell--ready': shellReady }"
  >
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
        <AppLogo light />
        <button
          ref="sidebarCloseRef"
          class="sidebar__close"
          type="button"
          aria-label="收起菜单"
          @click="closeMobile(true)"
        >
          <el-icon><Fold /></el-icon>
        </button>
      </div>

      <div class="sidebar__role">
        <span class="sidebar__role-dot"></span>
        <span class="sidebar__role-label">{{ roleLabel }}工作区</span>
        <span class="sidebar__role-code">{{ auth.user?.login }}</span>
      </div>

      <nav class="sidebar__nav" aria-label="主菜单">
        <div class="sidebar__section-title">功能菜单</div>
        <el-tooltip
          v-for="item in menus"
          :key="item.to + item.label"
          :content="item.label"
          placement="right"
          :disabled="!desktopCollapsed"
          :show-after="120"
          :hide-after="0"
        >
          <RouterLink
            :to="item.to"
            class="menu-item"
            :class="{ 'menu-item--active': isActive(item) }"
            :title="item.label"
          >
            <el-icon class="menu-item__icon"><component :is="item.icon" /></el-icon>
            <span class="menu-item__label">{{ item.label }}</span>
            <em v-if="item.badge" class="menu-item__badge">{{ item.badge }}</em>
          </RouterLink>
        </el-tooltip>
      </nav>

      <div class="sidebar__note">
        <DemoBadge small text="演示环境" />
        <p><strong>DEMO_2024</strong> 仅供模拟演示。评分规则以批次绑定的版本为准。</p>
      </div>

      <div class="sidebar__foot">
        <span>FitInsight v1.0.0</span>
        <span>Spring Boot · Vue 3</span>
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
            <el-icon><Expand /></el-icon>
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
            <el-icon><component :is="collapsed ? Expand : Fold" /></el-icon>
          </button>
          <div class="topbar__crumb">
            <span>{{ currentEyebrow }}</span>
            <i>/</i>
            <strong>{{ currentTitle }}</strong>
          </div>
        </div>

        <div class="topbar__right">
          <button
            ref="notificationBellRef"
            class="topbar__bell"
            type="button"
            aria-haspopup="dialog"
            :aria-expanded="notificationPanelVisible"
            :aria-label="unreadCount > 0 ? `打开公告，${unreadCount} 条未读` : '打开公告'"
            :title="unreadCount > 0 ? `${unreadCount} 条未读通知` : '通知中心'"
            @click="openNotifications"
          >
            <el-icon><Bell /></el-icon>
            <span v-if="unreadCount > 0" class="topbar__bell-dot" aria-hidden="true"></span>
          </button>
          <span class="topbar__role">{{ roleLabel }}</span>
          <div class="topbar__user">
            <span class="topbar__avatar">{{ userInitial }}</span>
            <span class="topbar__user-text">
              <strong>{{ auth.user?.displayName || '未登录' }}</strong>
              <small>{{ auth.user?.login }}</small>
            </span>
          </div>
          <el-button text class="topbar__logout" :loading="loggingOut" @click="handleLogout">
            <el-icon v-if="!loggingOut"><SwitchButton /></el-icon>
            <span>退出</span>
          </el-button>
        </div>
      </header>

      <main class="content">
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
</template>

<style scoped>
.shell {
  min-height: 100vh;
  --sidebar-current-w: var(--sidebar-w);
}

.shell--collapsed {
  --sidebar-current-w: var(--sidebar-w-collapsed);
}

/* ---------- 侧栏：纯色深底，无渐变/点阵/投影 ---------- */
.sidebar {
  position: fixed;
  inset: 0 auto 0 0;
  width: var(--sidebar-current-w);
  z-index: 40;
  display: flex;
  flex-direction: column;
  padding: var(--space-5) 14px 16px;
  color: var(--color-sidebar-text);
  background: var(--color-sidebar-bg);
  overflow-y: auto;
  overflow-x: hidden;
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
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 6px 20px;
}

.sidebar__brand :deep(.brand) {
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
  display: none;
  border: 1px solid var(--color-sidebar-border);
  background: transparent;
  color: var(--color-sidebar-text);
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.sidebar__role {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 6px 16px;
  padding: 8px 10px;
  border-radius: var(--radius-md);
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
  max-width: 160px;
}

.sidebar__role-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-sidebar-accent);
}

.sidebar__role-code {
  max-width: 80px;
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  color: var(--color-sidebar-text-muted);
}

.sidebar__nav {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sidebar__section-title {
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

.menu-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 40px;
  padding: 0 10px 0 12px;
  border-radius: var(--radius-md);
  color: var(--color-sidebar-text);
  font-size: var(--text-base);
  font-weight: 500;
  transition:
    background-color 0.16s ease,
    color 0.16s ease,
    padding-left 220ms cubic-bezier(0.2, 0, 0, 1),
    padding-right 220ms cubic-bezier(0.2, 0, 0, 1);
}

.menu-item:hover {
  background: var(--color-sidebar-hover);
  color: var(--color-sidebar-text-strong);
}

/* 激活态：浅一档底色 + 2px 左侧主色指示条（全站统一，不用渐变） */
.menu-item--active,
.menu-item--active:hover {
  background: var(--color-sidebar-active);
  color: var(--color-sidebar-text-strong);
}

.menu-item--active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 9px;
  bottom: 9px;
  width: 2px;
  border-radius: var(--radius-sm);
  background: var(--color-sidebar-accent);
}

.menu-item__icon {
  flex: none;
  width: 16px;
  height: 16px;
  font-size: var(--text-md);
  color: inherit;
}

.menu-item__label {
  display: block;
  flex: 0 1 auto;
  width: 100%;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  transition:
    opacity 120ms ease,
    width 220ms cubic-bezier(0.2, 0, 0, 1);
}

.menu-item em {
  flex: none;
  margin-left: auto;
  font-style: normal;
  font-size: var(--text-2xs);
  font-weight: 500;
  padding: 1px 5px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-sidebar-border);
  color: var(--color-sidebar-text-muted);
}

/* 侧栏底部说明：低对比度纯文本，模拟数据徽章保持清晰 */
.sidebar__note {
  max-height: 160px;
  margin-top: var(--space-5);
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
  margin-top: var(--space-2);
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-sidebar-text-muted);
}

.sidebar__note strong {
  color: var(--color-sidebar-text);
  font-family: var(--font-mono);
  font-weight: 500;
}

.sidebar__foot {
  max-height: 80px;
  margin-top: auto;
  padding: 20px 8px 2px;
  display: flex;
  justify-content: space-between;
  gap: 8px;
  overflow: hidden;
  font-size: var(--text-2xs);
  color: var(--color-sidebar-text-muted);
  transition:
    max-height 220ms cubic-bezier(0.2, 0, 0, 1),
    padding 220ms cubic-bezier(0.2, 0, 0, 1),
    opacity 120ms ease,
    visibility 0s linear 0s;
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

/* ---------- 顶栏：实色白底 + 1px 底边，无毛玻璃 ---------- */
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
  background: var(--color-bg-surface);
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
    border-color 0.16s ease,
    color 0.16s ease;
}

.topbar__collapse:hover {
  border-color: var(--color-primary);
  color: var(--color-primary);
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
  gap: var(--space-4);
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

/* 通知铃铛：与角色胶囊同排，未读以纯色红点提示 */
.topbar__bell {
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

.topbar__bell:hover {
  color: var(--color-primary);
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

.topbar__user {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-left: var(--space-4);
  border-left: 1px solid var(--color-border);
  min-width: 0;
}

.topbar__avatar {
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-sm);
  background: var(--color-primary);
  color: var(--color-bg-surface);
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
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  font-family: var(--font-mono);
}

.topbar__logout {
  color: var(--color-text-secondary);
  font-weight: 500;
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

.shell--collapsed .sidebar__brand :deep(.brand) {
  gap: 0;
}

.shell--collapsed .sidebar__brand :deep(.brand__text) {
  max-width: 0;
  opacity: 0;
  pointer-events: none;
}

.shell--collapsed .sidebar__role {
  margin: 0 0 16px;
  padding: 8px 0;
  justify-content: center;
  gap: 0;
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
  width: 40px;
  justify-content: center;
  gap: 0;
  padding-left: 0;
  padding-right: 0;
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

.shell--collapsed .sidebar__note {
  max-height: 0;
  margin-top: 0;
  padding-top: 0;
  padding-bottom: 0;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition:
    max-height 220ms cubic-bezier(0.2, 0, 0, 1),
    margin-top 220ms cubic-bezier(0.2, 0, 0, 1),
    padding 220ms cubic-bezier(0.2, 0, 0, 1),
    opacity 120ms ease,
    visibility 0s linear 220ms;
}

.shell--collapsed .sidebar__foot {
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
    padding: 0 var(--space-4);
  }
  .topbar__role {
    display: none;
  }
  .topbar__user-text small {
    display: none;
  }
  .topbar__logout span {
    display: none;
  }
  .content {
    padding: var(--space-4) var(--space-4) var(--space-6);
  }
}
</style>
