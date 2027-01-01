import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import router from '@/router'
import { useAuthStore } from '@/stores/auth'
import type { CurrentUser } from '@/api/types'
// 测试侧预热：全量并行时首次 beforeEach 的 router.replace('/login') 会懒加载登录页；
// 预热模块可避免冷启动编译挤占 30s hook 预算。此处不改业务路由的懒加载实现。
import '@/views/LoginView.vue'
// 已登录重定向用例会首次懒加载 AppLayout 与各角色首页；一并预热，避免全量并行冷启动时
// 在测试用例默认 30s 预算内等待大模块图编译而偶发超时（单文件复跑正常）。
import '@/layouts/AppLayout.vue'
import '@/views/student/StudentHome.vue'
import '@/views/teacher/TeacherHome.vue'
import '@/views/ForbiddenView.vue'
import '@/views/NotFoundView.vue'

const student: CurrentUser = { id: 4, login: 'student_a', displayName: '学生甲', role: 'STUDENT' }
const teacher: CurrentUser = { id: 2, login: 'teacher1', displayName: '王老师', role: 'TEACHER' }
const admin: CurrentUser = { id: 1, login: 'admin', displayName: '系统管理员', role: 'ADMIN' }
const general: CurrentUser = { id: 5, login: 'general_a', displayName: '普通用户甲', role: 'GENERAL_USER' }
const academic: CurrentUser = { id: 6, login: 'academic_a', displayName: '院系教务甲', role: 'ACADEMIC_AFFAIRS' }

function setUser(user: CurrentUser | null) {
  const auth = useAuthStore()
  auth.initialized = true
  auth.user = user
}

describe('路由守卫：登录态、角色边界与静态页', () => {
  // 全量并行冷启动曾出现 beforeEach 30s 超时（单文件 7/7 通过）；预热后再保留 60s 安全预算。
  beforeEach(
    async () => {
      setActivePinia(createPinia())
      setUser(null)
      if (router.currentRoute.value.name !== 'login') {
        await router.replace('/login')
      }
    },
    60_000,
  )

  it('未登录访问受保护页面重定向到登录页并携带 redirect', async () => {
    await router.push('/teacher')
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/teacher')
  })

  it('学生访问教师端或管理端 -> 403 权限不足页，并记录来源路径', async () => {
    setUser(student)
    await router.push('/teacher/batches/1')
    expect(router.currentRoute.value.name).toBe('forbidden')
    expect(router.currentRoute.value.query.from).toBe('/teacher/batches/1')

    await router.push('/admin/rules')
    expect(router.currentRoute.value.name).toBe('forbidden')
    expect(router.currentRoute.value.query.from).toBe('/admin/rules')
  })

  it('教师不能访问学生端与管理端；管理员可进入治理台并可使用教学视角', async () => {
    setUser(teacher)
    await router.push('/student/history')
    expect(router.currentRoute.value.name).toBe('forbidden')

    await router.push('/admin/users')
    expect(router.currentRoute.value.name).toBe('forbidden')

    await router.push('/teacher')
    expect(router.currentRoute.value.name).toBe('teacher-home')

    setActivePinia(createPinia())
    setUser(admin)
    await router.push('/admin/users')
    expect(router.currentRoute.value.name).toBe('admin-users')

    await router.push('/teacher')
    expect(router.currentRoute.value.name).toBe('teacher-home')
  })

  it('批次分析路由仅教师/管理员可访问，学生访问进入权限不足页', async () => {
    const resolved = router.resolve('/teacher/batches/1/analytics')
    expect(resolved.name).toBe('teacher-batch-analytics')
    expect(resolved.meta.roles).toEqual(['TEACHER', 'ADMIN'])
    expect(resolved.meta.title).toBe('班级/批次分析')

    setActivePinia(createPinia())
    setUser(student)
    await router.push('/teacher/batches/1/analytics')
    expect(router.currentRoute.value.name).toBe('forbidden')
    expect(router.currentRoute.value.query.from).toBe('/teacher/batches/1/analytics')
  })

  it('普通用户与院系教务进入各自首页，越权访问其他角色页面进入 403', async () => {
    setActivePinia(createPinia())
    setUser(general)
    await router.push('/general')
    expect(router.currentRoute.value.name).toBe('general-home')
    await router.push('/student')
    expect(router.currentRoute.value.name).toBe('forbidden')

    setActivePinia(createPinia())
    setUser(academic)
    await router.push('/academic-affairs')
    expect(router.currentRoute.value.name).toBe('academic-affairs-home')
    await router.push('/teacher')
    expect(router.currentRoute.value.name).toBe('forbidden')
  })

  it('/account 个人中心：三种角色可访问，未登录访问重定向登录并携带 redirect', async () => {
    setUser(null)
    await router.push('/account')
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/account')

    for (const user of [student, teacher, admin]) {
      setActivePinia(createPinia())
      setUser(user)
      await router.push('/account')
      expect(router.currentRoute.value.name).toBe('account')
      expect(router.currentRoute.value.path).toBe('/account')
    }
  })

  it('管理员重置后的强制首次改密账号只允许进入个人中心，其他页面先回改密页', async () => {
    setActivePinia(createPinia())
    setUser({ ...student, mustChangePassword: true })

    await router.push('/student')
    expect(router.currentRoute.value.name).toBe('account')

    await router.push('/teacher')
    expect(router.currentRoute.value.name).toBe('account')

    await router.push('/login')
    expect(router.currentRoute.value.name).toBe('account')

    await router.push('/')
    expect(router.currentRoute.value.name).toBe('account')

    await router.push('/account')
    expect(router.currentRoute.value.name).toBe('account')

    // 强制改密期间除个人中心外全部回改密页，公开说明页也不例外
    await router.push('/register')
    expect(router.currentRoute.value.name).toBe('account')
    await router.push('/forgot-password')
    expect(router.currentRoute.value.name).toBe('account')
    await router.push('/student/history?tab=appeals')
    expect(router.currentRoute.value.name).toBe('account')
  })

  it('未登录可访问注册账号与忘记密码公开页，路由名称、路径与标题正确', async () => {
    setUser(null)
    await router.push('/register')
    expect(router.currentRoute.value.name).toBe('register')
    expect(router.currentRoute.value.path).toBe('/register')
    expect(router.currentRoute.value.meta.public).toBe(true)
    expect(router.currentRoute.value.meta.title).toBe('注册账号')
    expect(document.title).toBe('注册账号 · FitInsight')

    await router.push('/forgot-password')
    expect(router.currentRoute.value.name).toBe('forgot-password')
    expect(router.currentRoute.value.path).toBe('/forgot-password')
    expect(router.currentRoute.value.meta.public).toBe(true)
    expect(router.currentRoute.value.meta.title).toBe('忘记密码')
    expect(document.title).toBe('忘记密码 · FitInsight')

    // 不存在的路径仍走 404
    await router.push('/register/no-such-path')
    expect(router.currentRoute.value.name).toBe('not-found')
  })

  it('已登录用户访问登录页会回到对应角色首页；未知路径显示 404', async () => {
    setUser(null)
    await router.push('/forbidden')
    expect(router.currentRoute.value.name).toBe('forbidden')

    setActivePinia(createPinia())
    setUser(student)
    await router.push('/login')
    expect(router.currentRoute.value.path).toBe('/student')
    expect(router.currentRoute.value.name).toBe('student-home')

    await router.push('/forbidden')
    setActivePinia(createPinia())
    setUser(teacher)
    await router.push('/login')
    expect(router.currentRoute.value.path).toBe('/teacher')

    await router.push('/no-such-page')
    expect(router.currentRoute.value.name).toBe('not-found')
  }, 60_000)
})
