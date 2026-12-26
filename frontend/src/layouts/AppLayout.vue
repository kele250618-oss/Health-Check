<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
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
const mobileOpen = ref(false)
const loggingOut = ref(false)
const unreadCount = ref(0)

/** 通知未读角标（EXAM-04）：进入应用与切换页面时刷新，通知中心内操作后回到任意页会自动同步。 */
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
    mobileOpen.value = false
    refreshUnread()
  },
)

onMounted(refreshUnread)

function goNotifications() {
  void router.push('/notifications')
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
  <div class="shell">
    <div v-if="mobileOpen" class="shell__backdrop" @click="mobileOpen = false"></div>

    <aside class="sidebar" :class="{ 'sidebar--open': mobileOpen }">
      <div class="sidebar__brand">
        <AppLogo light />
        <button class="sidebar__close" type="button" aria-label="收起菜单" @click="mobileOpen = false">
          <el-icon><Fold /></el-icon>
        </button>
      </div>

      <div class="sidebar__role">
        <span class="sidebar__role-dot"></span>
        <span>{{ roleLabel }}工作区</span>
        <span class="sidebar__role-code">{{ auth.user?.login }}</span>
      </div>

      <nav class="sidebar__nav" aria-label="主菜单">
        <div class="sidebar__section-title">功能菜单</div>
        <RouterLink
          v-for="item in menus"
          :key="item.to + item.label"
          :to="item.to"
          class="menu-item"
          :class="{ 'menu-item--active': isActive(item) }"
        >
          <el-icon class="menu-item__icon"><component :is="item.icon" /></el-icon>
          <span>{{ item.label }}</span>
          <em v-if="item.badge">{{ item.badge }}</em>
        </RouterLink>
      </nav>

      <div class="sidebar__note">
        <DemoBadge small text="演示环境" />
        <p><strong>DEMO_2024</strong> 仅供模拟演示。评分规则以批次绑定的版本为准。</p>
      </div>

      <div class="sidebar__foot">
        <span>体测析 v1.0.0</span>
        <span>Spring Boot · Vue 3</span>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <div class="topbar__left">
          <button class="topbar__menu" type="button" aria-label="打开菜单" @click="mobileOpen = true">
            <el-icon><Expand /></el-icon>
          </button>
          <div class="topbar__crumb">
            <span>{{ currentEyebrow }}</span>
            <i>/</i>
            <strong>{{ currentTitle }}</strong>
          </div>
        </div>

        <div class="topbar__right">
          <button
            class="topbar__bell"
            type="button"
            aria-label="打开通知中心"
            :title="unreadCount > 0 ? `${unreadCount} 条未读通知` : '通知中心'"
            @click="goNotifications"
          >
            <el-icon><Bell /></el-icon>
            <span v-if="unreadCount > 0" class="topbar__bell-badge">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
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
</template>

<style scoped>
.shell {
  min-height: 100vh;
}

/* ---------- 侧栏：纯色深底，无渐变/点阵/投影 ---------- */
.sidebar {
  position: fixed;
  inset: 0 auto 0 0;
  width: var(--sidebar-w);
  z-index: 40;
  display: flex;
  flex-direction: column;
  padding: var(--space-5) 14px 16px;
  color: var(--color-sidebar-text);
  background: var(--color-sidebar-bg);
  overflow-y: auto;
}

.sidebar__brand {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 6px 20px;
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
}

.sidebar__role-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-sidebar-accent);
}

.sidebar__role-code {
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
  padding: 0 10px 8px;
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--color-sidebar-text-muted);
}

.menu-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  height: 40px;
  padding: 0 10px 0 12px;
  border-radius: var(--radius-md);
  color: var(--color-sidebar-text);
  font-size: var(--text-base);
  font-weight: 500;
  transition: background-color 0.16s ease, color 0.16s ease;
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
  font-size: var(--text-md);
  color: inherit;
}

.menu-item em {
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
  margin-top: var(--space-5);
  padding: 0 8px;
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
  margin-top: auto;
  padding: 20px 8px 2px;
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--text-2xs);
  color: var(--color-sidebar-text-muted);
}

.main {
  margin-left: var(--sidebar-w);
  min-height: 100vh;
  display: flex;
  flex-direction: column;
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

/* 通知铃铛：与角色胶囊同排，未读数为胶囊角标 */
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

.topbar__bell-badge {
  position: absolute;
  top: -6px;
  right: -8px;
  min-width: 16px;
  padding: 0 4px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-pill);
  background: var(--color-danger, var(--color-primary));
  color: var(--color-bg-surface);
  font-size: 10px;
  font-weight: 600;
  line-height: 1;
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

@media (max-width: 1100px) {
  .sidebar {
    transform: translateX(-105%);
    transition: transform 0.2s ease;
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
  .topbar__menu {
    display: inline-flex;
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
