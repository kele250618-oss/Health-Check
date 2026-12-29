import MockAdapter from 'axios-mock-adapter'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { clearCsrfToken, http, setUnauthorizedHandler } from '@/api/http'
import { homePathForRole, useAuthStore } from '@/stores/auth'

const student = { id: 4, login: 'student_a', displayName: '学生甲', role: 'STUDENT' as const }
const teacher = { id: 2, login: 'teacher1', displayName: '王老师', role: 'TEACHER' as const }

describe('auth store 与角色首页映射', () => {
  let mock: MockAdapter

  beforeEach(() => {
    setActivePinia(createPinia())
    mock = new MockAdapter(http)
    clearCsrfToken()
    setUnauthorizedHandler(null)
  })

  afterEach(() => {
    mock.restore()
    clearCsrfToken()
    setUnauthorizedHandler(null)
  })

  it('按角色返回首页：学生 /student、教师 /teacher、管理员 /admin、普通用户 /general、院系教务 /academic-affairs', () => {
    expect(homePathForRole('STUDENT')).toBe('/student')
    expect(homePathForRole('TEACHER')).toBe('/teacher')
    expect(homePathForRole('ADMIN')).toBe('/admin')
    expect(homePathForRole('GENERAL_USER')).toBe('/general')
    expect(homePathForRole('ACADEMIC_AFFAIRS')).toBe('/academic-affairs')
    expect(homePathForRole(null)).toBe('/login')
  })

  it('登录成功后保存当前用户，并重新获取登录后轮换的 CSRF 令牌', async () => {
    let csrfCalls = 0
    mock.onGet(/\/auth\/csrf$/).reply(() => {
      csrfCalls += 1
      return [200, { token: `tok-${csrfCalls}`, headerName: 'X-XSRF-TOKEN', parameterName: '_csrf' }]
    })
    mock.onPost(/\/sessions$/).reply(200, student)

    const auth = useAuthStore()
    await auth.login('student_a', 'Demo@1234')
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.user).toEqual(student)
    expect(auth.role).toBe('STUDENT')
    expect(auth.homePath).toBe('/student')
    // 1 次用于登录前获取 CSRF，1 次用于登录成功后强制刷新
    expect(csrfCalls).toBe(2)
  })

  it('刷新恢复会话：bootstrap 通过 /me 恢复登录态；401 时清空用户但完成初始化', async () => {
    mock.onGet(/\/auth\/csrf$/).reply(200, { token: 'tok', headerName: 'X-XSRF-TOKEN', parameterName: '_csrf' })
    mock.onGet(/\/me$/).replyOnce(200, teacher)

    const auth = useAuthStore()
    await auth.bootstrap()
    expect(auth.initialized).toBe(true)
    expect(auth.user).toEqual(teacher)

    // 新会话启动时 /me 返回 401
    setActivePinia(createPinia())
    mock.reset()
    mock.onGet(/\/auth\/csrf$/).reply(200, { token: 'tok', headerName: 'X-XSRF-TOKEN', parameterName: '_csrf' })
    mock.onGet(/\/me$/).reply(401, { code: 'UNAUTHORIZED', message: '请先登录后再访问', fieldErrors: [] })
    const anonymous = useAuthStore()
    await anonymous.bootstrap()
    expect(anonymous.initialized).toBe(true)
    expect(anonymous.user).toBeNull()
    expect(anonymous.isAuthenticated).toBe(false)
  })

  it('退出后清空用户并刷新匿名 CSRF 令牌；即使退出接口网络失败也清理本地状态', async () => {
    mock.onGet(/\/auth\/csrf$/).reply(200, { token: 'tok-fresh', headerName: 'X-XSRF-TOKEN', parameterName: '_csrf' })
    mock.onDelete(/\/sessions\/current$/).reply(204)

    const auth = useAuthStore()
    auth.user = student
    auth.initialized = true
    await auth.logout()
    expect(auth.user).toBeNull()
    expect(auth.isAuthenticated).toBe(false)

    // 后端不可达：仍然清理本地登录态
    mock.reset()
    mock.onDelete(/\/sessions\/current$/).networkError()
    mock.onGet(/\/auth\/csrf$/).networkError()
    const auth2 = useAuthStore()
    auth2.user = student
    await expect(auth2.logout()).rejects.toBeTruthy()
    expect(auth2.user).toBeNull()
  })
})
