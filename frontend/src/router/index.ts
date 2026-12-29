import { createRouter, createWebHistory, type RouteLocationNormalized, type RouteRecordRaw } from 'vue-router'
import { homePathForRole } from '@/router/roleAccess'
import { useAuthStore } from '@/stores/auth'
import type { Role } from '@/api/types'

declare module 'vue-router' {
  interface RouteMeta {
    public?: boolean
    roles?: Role[]
    title?: string
    eyebrow?: string
    hideInMenu?: boolean
  }
}

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { public: true, title: '登录' },
  },
  {
    path: '/register',
    name: 'register',
    component: () => import('@/views/AccountOpenView.vue'),
    meta: { public: true, title: '注册账号' },
  },
  {
    path: '/forgot-password',
    name: 'forgot-password',
    component: () => import('@/views/ForgotPasswordView.vue'),
    meta: { public: true, title: '忘记密码' },
  },
  {
    path: '/',
    component: () => import('@/layouts/AppLayout.vue'),
    children: [
      {
        path: 'student',
        name: 'student-home',
        component: () => import('@/views/student/StudentHome.vue'),
        meta: { roles: ['STUDENT'], title: '我的体质档案', eyebrow: '学生端' },
      },
      {
        path: 'student/history',
        name: 'student-history',
        component: () => import('@/views/student/StudentHistory.vue'),
        meta: { roles: ['STUDENT'], title: '历史成绩与对比', eyebrow: '学生端' },
      },
      {
        path: 'student/growth',
        name: 'student-growth',
        component: () => import('@/views/student/StudentGrowthOverview.vue'),
        meta: { roles: ['STUDENT'], title: '综合提升工作台', eyebrow: '学生端 · 综合提升' },
      },
      {
        path: 'student/growth/consents',
        name: 'student-growth-consents',
        component: () => import('@/views/student/StudentGrowthConsents.vue'),
        meta: { roles: ['STUDENT'], title: '授权设置', eyebrow: '学生端 · 综合提升' },
      },
      {
        path: 'student/growth/profile',
        name: 'student-growth-profile',
        component: () => import('@/views/student/StudentGrowthProfile.vue'),
        meta: { roles: ['STUDENT'], title: '体质画像与情景模拟', eyebrow: '学生端 · 综合提升' },
      },
      {
        path: 'student/growth/plan',
        name: 'student-growth-plan',
        component: () => import('@/views/student/StudentGrowthPlan.vue'),
        meta: { roles: ['STUDENT'], title: '训练计划与打卡', eyebrow: '学生端 · 综合提升' },
      },
      {
        path: 'student/growth/meals',
        name: 'student-growth-meals',
        component: () => import('@/views/student/StudentGrowthMeals.vue'),
        meta: { roles: ['STUDENT'], title: '饮食营养参考', eyebrow: '学生端 · 营养参考' },
      },
      {
        path: 'student/growth/reviews',
        name: 'student-growth-reviews',
        component: () => import('@/views/student/StudentGrowthReviews.vue'),
        meta: { roles: ['STUDENT'], title: '每周复盘周报', eyebrow: '学生端 · 综合提升' },
      },
      {
        path: 'student/ext/report',
        name: 'student-ext-report',
        component: () => import('@/views/student/StudentExtReport.vue'),
        meta: { roles: ['STUDENT'], title: '体测报告分层解读', eyebrow: '学生端 · 分层解读' },
      },
      {
        path: 'student/ext/training',
        name: 'student-ext-training',
        component: () => import('@/views/student/StudentExtTraining.vue'),
        meta: { roles: ['STUDENT'], title: '健康筛查与训练指南', eyebrow: '学生端 · 训练指南' },
      },
      {
        path: 'student/ext/nutrition',
        name: 'student-ext-nutrition',
        component: () => import('@/views/student/StudentExtNutrition.vue'),
        meta: { roles: ['STUDENT'], title: '营养参考搭配', eyebrow: '学生端 · 营养参考' },
      },
      {
        path: 'student/ext/venues',
        name: 'student-ext-venues',
        component: () => import('@/views/student/StudentExtVenues.vue'),
        meta: { roles: ['STUDENT'], title: '附近运动场所', eyebrow: '学生端 · 运动场所' },
      },
      {
        path: 'teacher',
        name: 'teacher-home',
        component: () => import('@/views/teacher/TeacherHome.vue'),
        meta: { roles: ['TEACHER', 'ADMIN'], title: '学生体育测试成绩登记', eyebrow: '教师端' },
      },
      {
        path: 'teacher/batches/:id(\\d+)',
        name: 'teacher-batch',
        component: () => import('@/views/teacher/TeacherBatch.vue'),
        meta: { roles: ['TEACHER', 'ADMIN'], title: '批次工作台', eyebrow: '教师端', hideInMenu: true },
      },
      {
        path: 'teacher/batches/:id(\\d+)/analytics',
        name: 'teacher-batch-analytics',
        component: () => import('@/views/teacher/TeacherBatchAnalytics.vue'),
        meta: { roles: ['TEACHER', 'ADMIN'], title: '班级/批次分析', eyebrow: '教师端 · 班级分析', hideInMenu: true },
      },
      {
        path: 'teacher/tests/:id(\\d+)',
        name: 'teacher-test',
        component: () => import('@/views/teacher/TeacherTest.vue'),
        meta: { roles: ['TEACHER', 'ADMIN'], title: '评分与复核', eyebrow: '教师端', hideInMenu: true },
      },
      {
        path: 'teacher/growth/adjustments',
        name: 'teacher-growth-adjustments',
        component: () => import('@/views/teacher/TeacherGrowthAdjustments.vue'),
        meta: { roles: ['TEACHER', 'ADMIN'], title: '计划调整审核', eyebrow: '教师端 · 综合提升' },
      },
      {
        path: 'teacher/growth/reviews',
        name: 'teacher-growth-reviews',
        component: () => import('@/views/teacher/TeacherGrowthReviews.vue'),
        meta: { roles: ['TEACHER', 'ADMIN'], title: '周报解释复核', eyebrow: '教师端 · 综合提升' },
      },
      {
        path: 'teacher/growth/class',
        name: 'teacher-growth-class',
        component: () => import('@/views/teacher/TeacherGrowthClass.vue'),
        meta: { roles: ['TEACHER', 'ADMIN'], title: '班级成长汇总', eyebrow: '教师端 · 综合提升' },
      },
      {
        path: 'teacher/growth/templates',
        name: 'teacher-growth-templates',
        component: () => import('@/views/teacher/TeacherGrowthTemplates.vue'),
        meta: { roles: ['TEACHER', 'ADMIN'], title: '训练模板治理', eyebrow: '教师端 · 综合提升' },
      },
      {
        path: 'teacher/ext/prescriptions',
        name: 'teacher-ext-prescriptions',
        component: () => import('@/views/teacher/TeacherExtPrescriptions.vue'),
        meta: { roles: ['TEACHER', 'ADMIN'], title: '训练处方复核', eyebrow: '教师端 · 训练指南' },
      },
      {
        path: 'admin',
        name: 'admin-home',
        component: () => import('@/views/admin/AdminHome.vue'),
        meta: { roles: ['ADMIN'], title: '系统治理台', eyebrow: '管理端' },
      },
      {
        path: 'admin/analytics',
        name: 'admin-analytics',
        component: () => import('@/views/admin/AdminAnalytics.vue'),
        meta: { roles: ['ADMIN'], title: '统计分析与可视化', eyebrow: '管理端 · 统计分析' },
      },
      {
        path: 'admin/users',
        name: 'admin-users',
        component: () => import('@/views/admin/AdminUsers.vue'),
        meta: { roles: ['ADMIN'], title: '账号管理', eyebrow: '管理端' },
      },
      {
        path: 'admin/classes',
        name: 'admin-classes',
        component: () => import('@/views/admin/AdminClasses.vue'),
        meta: { roles: ['ADMIN'], title: '班级与授权', eyebrow: '管理端' },
      },
      {
        path: 'admin/items',
        name: 'admin-items',
        component: () => import('@/views/admin/AdminItems.vue'),
        meta: { roles: ['ADMIN'], title: '项目字典', eyebrow: '管理端' },
      },
      {
        path: 'admin/rules',
        name: 'admin-rules',
        component: () => import('@/views/admin/AdminRules.vue'),
        meta: { roles: ['ADMIN'], title: '评分规则版本', eyebrow: '管理端' },
      },
      {
        path: 'admin/rules/new',
        name: 'admin-rule-new',
        component: () => import('@/views/admin/AdminRuleEdit.vue'),
        meta: { roles: ['ADMIN'], title: '新建评分规则', eyebrow: '管理端', hideInMenu: true },
      },
      {
        path: 'admin/rules/:id(\\d+)',
        name: 'admin-rule-edit',
        component: () => import('@/views/admin/AdminRuleEdit.vue'),
        meta: { roles: ['ADMIN'], title: '规则版本详情', eyebrow: '管理端', hideInMenu: true },
      },
      {
        path: 'admin/audit',
        name: 'admin-audit',
        component: () => import('@/views/admin/AdminAudit.vue'),
        meta: { roles: ['ADMIN'], title: '审计日志', eyebrow: '管理端' },
      },
      {
        path: 'admin/announcements',
        name: 'admin-announcements',
        component: () => import('@/views/admin/AdminAnnouncements.vue'),
        meta: { roles: ['ADMIN'], title: '系统公告', eyebrow: '管理端 · 通知' },
      },
      {
        path: 'admin/growth/templates',
        name: 'admin-growth-templates',
        component: () => import('@/views/admin/AdminGrowthTemplates.vue'),
        meta: { roles: ['ADMIN'], title: '训练模板录入', eyebrow: '管理端 · 综合提升' },
      },
      {
        path: 'admin/growth/canteen',
        name: 'admin-growth-canteen',
        component: () => import('@/views/admin/AdminGrowthCanteen.vue'),
        meta: { roles: ['ADMIN'], title: '食堂菜品与供应', eyebrow: '管理端 · 综合提升' },
      },
      {
        path: 'admin/growth/foods',
        name: 'admin-growth-foods',
        component: () => import('@/views/admin/AdminGrowthFoodLibrary.vue'),
        meta: { roles: ['ADMIN'], title: '食物营养库', eyebrow: '管理端 · 营养数据' },
      },
      {
        path: 'admin/ext/model-console',
        name: 'admin-ext-model-console',
        component: () => import('@/views/admin/AdminExtModelConsole.vue'),
        meta: { roles: ['ADMIN'], title: '模型接入与切换控制台', eyebrow: '管理端 · 模型治理' },
      },
      {
        path: 'admin/overview',
        name: 'admin-ops-overview',
        component: () => import('@/views/admin/AdminOpsOverview.vue'),
        meta: { roles: ['ADMIN'], title: '免测与批次总览', eyebrow: '管理端 · 运营总览' },
      },
      {
        path: 'general',
        name: 'general-home',
        component: () => import('@/views/general/GeneralHome.vue'),
        meta: { roles: ['GENERAL_USER'], title: '普通用户首页', eyebrow: '普通用户端' },
      },
      {
        path: 'academic-affairs',
        name: 'academic-affairs-home',
        component: () => import('@/views/academic/AcademicAffairsHome.vue'),
        meta: { roles: ['ACADEMIC_AFFAIRS'], title: '院系教务首页', eyebrow: '院系教务端' },
      },
      {
        path: 'notifications',
        name: 'notifications',
        component: () => import('@/views/NotificationCenter.vue'),
        meta: {
          roles: ['STUDENT', 'TEACHER', 'ADMIN', 'GENERAL_USER', 'ACADEMIC_AFFAIRS'],
          title: '通知中心',
          eyebrow: '站内消息',
          hideInMenu: true,
        },
      },
      {
        path: 'account',
        name: 'account',
        component: () => import('@/views/AccountCenter.vue'),
        meta: {
          roles: ['STUDENT', 'TEACHER', 'ADMIN', 'GENERAL_USER', 'ACADEMIC_AFFAIRS'],
          title: '个人中心',
          eyebrow: '账号',
          hideInMenu: true,
        },
      },
    ],
  },
  {
    path: '/forbidden',
    name: 'forbidden',
    component: () => import('@/views/ForbiddenView.vue'),
    meta: { public: true, title: '权限不足' },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/views/NotFoundView.vue'),
    meta: { public: true, title: '页面不存在' },
  },
]

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * 浏览器后退/前进优先恢复之前滚动位置；带 hash 的锚点仅在目标元素存在时滚动，避免无效选择器报错；
 * 其余普通跳转仍回到顶部。
 */
export function resolveScrollBehavior(
  to: Pick<RouteLocationNormalized, 'hash'>,
  _from?: unknown,
  savedPosition?: { left?: number; top?: number } | null,
): { left?: number; top?: number; el?: string; behavior?: 'auto' | 'smooth' } | false {
  if (savedPosition) return savedPosition
  if (to.hash && typeof document !== 'undefined') {
    try {
      const target = document.querySelector(to.hash)
      if (target) {
        return { el: to.hash, top: 80, behavior: prefersReducedMotion() ? 'auto' : 'smooth' }
      }
    } catch {
      // 非法的 hash 选择器按普通导航处理
    }
  }
  return { top: 0 }
}

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: (to, from, savedPosition) => resolveScrollBehavior(to, from, savedPosition),
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()
  if (!auth.initialized) {
    await auth.bootstrap()
  }
  // 管理员重置密码后的强制首次改密：除个人中心外的一律先回改密页；
  // 未登录时公开说明页仍按下方 public 规则放行。
  if (auth.mustChangePassword) {
    if (to.name === 'account') return true
    return { name: 'account' }
  }
  if (to.path === '/') {
    return auth.isAuthenticated ? homePathForRole(auth.role) : { name: 'login' }
  }
  if (to.meta.public) {
    if (to.name === 'login' && auth.isAuthenticated) {
      return homePathForRole(auth.role)
    }
    return true
  }
  if (!auth.isAuthenticated) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }
  const roles = to.meta.roles
  if (roles && roles.length > 0 && auth.role && !roles.includes(auth.role)) {
    return { name: 'forbidden', query: { from: to.fullPath } }
  }
  return true
})

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · FitInsight` : 'FitInsight · 体质健康测试系统'
})

export { homePathForRole }
export default router
