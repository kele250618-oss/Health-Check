import { mount, flushPromises } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LoginView from '@/views/LoginView.vue'
import { useAuthStore } from '@/stores/auth'

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  fetchDemoAccounts: vi.fn(),
  loginApi: vi.fn(),
  logoutApi: vi.fn(),
  fetchMe: vi.fn(),
  refreshCsrfToken: vi.fn(),
  clearCsrfToken: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ replace: mocks.replace }),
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
