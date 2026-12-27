import { mount, flushPromises } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LoginView from '@/views/LoginView.vue'
import { useAuthStore } from '@/stores/auth'

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  resolve: vi.fn(),
  routeQuery: {} as Record<string, unknown>,
  fetchDemoAccounts: vi.fn(),
  loginApi: vi.fn(),
  logoutApi: vi.fn(),
  fetchMe: vi.fn(),
  refreshCsrfToken: vi.fn(),
  clearCsrfToken: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: mocks.routeQuery }),
  useRouter: () => ({ replace: mocks.replace, resolve: mocks.resolve }),
}))

vi.mock('@/api/auth', () => ({
  fetchDemoAccounts: mocks.fetchDemoAccounts,
  loginApi: mocks.loginApi,
  logoutApi: mocks.logoutApi,
  fetchMe: mocks.fetchMe,
}))

vi.mock('@/api/http', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/http')>()
  return {
    ...actual,
    refreshCsrfToken: mocks.refreshCsrfToken,
    clearCsrfToken: mocks.clearCsrfToken,
  }
})

const demoAccounts = [
  { login: 'student_a', password: 'Demo@1234', displayName: '学生甲', role: 'STUDENT' as const, note: '主演示学生' },
  { login: 'teacher1', password: 'Demo@1234', displayName: '王老师', role: 'TEACHER' as const, note: '演示教师' },
]
const studentUser = { id: 4, login: 'student_a', displayName: '学生甲', role: 'STUDENT' as const }

function mountLogin() {
  const pinia = createPinia()
  setActivePinia(pinia)
  return mount(LoginView, {
    global: { plugins: [pinia, ElementPlus] },
    attachTo: document.body,
  })
}

describe('LoginView 登录表单、演示账号与异常状态', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.routeQuery = {}
    mocks.resolve.mockReset()
    mocks.fetchDemoAccounts.mockResolvedValue(demoAccounts)
    mocks.refreshCsrfToken.mockResolvedValue('tok')
    mocks.loginApi.mockResolvedValue(studentUser)
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('加载演示账号；未填写直接提交时显示表单校验错误且不调用登录接口', async () => {
    const wrapper = mountLogin()
    await flushPromises()
    expect(wrapper.text()).toContain('开发环境演示账号')
    expect(wrapper.text()).toContain('学生甲')
    expect(wrapper.text()).toContain('teacher1')

    await wrapper.find('.login-submit').trigger('click')
    await flushPromises()
    expect(wrapper.find('.login-alert').text()).toContain('请检查账号与密码填写')
    expect(wrapper.find('.login-alert').text()).toContain('请输入账号')
    expect(wrapper.find('.login-alert').text()).toContain('请输入密码')
    expect(mocks.loginApi).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('点击演示账号卡片填入账号与密码，提交后登录并跳转到角色首页', async () => {
    const wrapper = mountLogin()
    await flushPromises()
    await wrapper.find('.account').trigger('click')
    const loginInput = wrapper.find('input[autocomplete="username"]').element as HTMLInputElement
    const passwordInput = wrapper.find('input[autocomplete="current-password"]').element as HTMLInputElement
    expect(loginInput.value).toBe('student_a')
    expect(passwordInput.value).toBe('Demo@1234')

    await wrapper.find('.login-submit').trigger('click')
    await flushPromises()
    await flushPromises()
    expect(mocks.loginApi).toHaveBeenCalledTimes(1)
    expect(mocks.loginApi).toHaveBeenCalledWith('student_a', 'Demo@1234')
    expect(useAuthStore().user).toEqual(studentUser)
    expect(mocks.replace).toHaveBeenCalledWith('/student')
    wrapper.unmount()
  })

  it('带无权限 redirect 登录时回退当前角色首页，不进入越权页面', async () => {
    mocks.routeQuery = { redirect: '/admin/users' }
    mocks.resolve.mockReturnValue({
      path: '/admin/users',
      fullPath: '/admin/users',
      name: 'admin-users',
      meta: { roles: ['ADMIN'] },
      matched: [{ name: 'admin-users', meta: { roles: ['ADMIN'] } }],
    })
    const wrapper = mountLogin()
    await flushPromises()
    await wrapper.find('.account').trigger('click')
    await wrapper.find('.login-submit').trigger('click')
    await flushPromises()
    await flushPromises()
    expect(mocks.resolve).toHaveBeenCalledWith('/admin/users')
    expect(mocks.replace).toHaveBeenCalledWith('/student')
    expect(mocks.replace).not.toHaveBeenCalledWith('/admin/users')
    wrapper.unmount()
  })

  it('带 query/hash 的合法 redirect 登录后完整保留路径', async () => {
    mocks.routeQuery = { redirect: '/student/history?tab=trend&range=2#latest' }
    mocks.resolve.mockReturnValue({
      path: '/student/history',
      fullPath: '/student/history?tab=trend&range=2#latest',
      name: 'student-history',
      meta: { roles: ['STUDENT'] },
      matched: [{ name: 'student-history', meta: { roles: ['STUDENT'] } }],
    })
    const wrapper = mountLogin()
    await flushPromises()
    await wrapper.find('.account').trigger('click')
    await wrapper.find('.login-submit').trigger('click')
    await flushPromises()
    await flushPromises()
    expect(mocks.resolve).toHaveBeenCalledWith('/student/history?tab=trend&range=2#latest')
    expect(mocks.replace).toHaveBeenCalledWith('/student/history?tab=trend&range=2#latest')
    wrapper.unmount()
  })

  it('切换账号返回登录页时在表单顶部显示主色提示而不是错误提示', async () => {
    mocks.routeQuery = { switched: '1' }
    const wrapper = mountLogin()
    await flushPromises()
    const notice = wrapper.find('.login-notice')
    expect(notice.exists()).toBe(true)
    expect(notice.text()).toContain('已退出当前账号，请登录其他账号')
    expect(notice.classes()).not.toContain('login-alert')
    expect(wrapper.find('.login-alert').exists()).toBe(false)
    wrapper.unmount()
  })

  it('switched=1 且带 redirect 时登录成功忽略回跳，仍进入新角色首页', async () => {
    mocks.routeQuery = { switched: '1', redirect: '/student/history' }
    mocks.resolve.mockReturnValue({
      path: '/student/history',
      fullPath: '/student/history',
      name: 'student-history',
      meta: { roles: ['STUDENT'] },
      matched: [{ name: 'student-history', meta: { roles: ['STUDENT'] } }],
    })
    const wrapper = mountLogin()
    await flushPromises()
    await wrapper.find('.account').trigger('click')
    await wrapper.find('.login-submit').trigger('click')
    await flushPromises()
    await flushPromises()
    expect(mocks.replace).toHaveBeenCalledWith('/student')
    expect(mocks.replace).not.toHaveBeenCalledWith('/student/history')
    wrapper.unmount()
  })

  it('账号或密码错误时展示后端错误消息且不跳转', async () => {
    const { ApiError } = await import('@/api/http')
    mocks.loginApi.mockRejectedValue(new ApiError(401, 'INVALID_CREDENTIALS', '账号或密码错误'))
    const wrapper = mountLogin()
    await flushPromises()
    await wrapper.find('.account').trigger('click')
    await wrapper.find('.login-submit').trigger('click')
    await flushPromises()
    await flushPromises()
    expect(wrapper.find('.login-alert').text()).toContain('账号或密码错误')
    expect(mocks.replace).not.toHaveBeenCalled()
    expect(useAuthStore().user).toBeNull()
    wrapper.unmount()
  })

  it('演示账号加载失败显示失败状态并可重试成功', async () => {
    const { ApiError } = await import('@/api/http')
    mocks.fetchDemoAccounts.mockReset()
    mocks.fetchDemoAccounts
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', '无法连接服务器，请确认后端服务已启动'))
      .mockResolvedValueOnce(demoAccounts)
    const wrapper = mountLogin()
    await flushPromises()
    expect(wrapper.text()).toContain('演示账号加载失败')
    expect(wrapper.text()).toContain('无法连接服务器')
    await wrapper.find('.state-panel__retry').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('学生甲')
    expect(mocks.fetchDemoAccounts).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })
})
