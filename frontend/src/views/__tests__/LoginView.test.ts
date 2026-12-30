import { mount, flushPromises } from '@vue/test-utils'
import ElementPlus, { ElMessage } from 'element-plus'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import LoginView from '@/views/LoginView.vue'
import { useAuthStore } from '@/stores/auth'

const RouterLinkStub = defineComponent({
  name: 'RouterLink',
  props: { to: { type: [String, Object], required: true } },
  setup(props, { slots }) {
    return () => {
      const to = typeof props.to === 'string' ? props.to : ''
      return h('a', { href: to, 'data-to': to }, slots.default?.())
    }
  },
})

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
    global: {
      plugins: [pinia, ElementPlus],
      stubs: { RouterLink: RouterLinkStub },
    },
    attachTo: document.body,
  })
}

/** 在密码框上派发带 Caps Lock 状态的键盘事件（jsdom 的 KeyboardEvent 不支持 modifier 状态）。 */
function dispatchCapsLockKey(input: HTMLInputElement, type: 'keydown' | 'keyup', on: boolean) {
  const event = new KeyboardEvent(type, { key: 'CapsLock', bubbles: true, cancelable: true })
  Object.defineProperty(event, 'getModifierState', {
    configurable: true,
    value: (key: string) => key === 'CapsLock' && on,
  })
  input.dispatchEvent(event)
}

describe('LoginView 登录表单、演示账号与异常状态', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => {} }) as never)
    mocks.routeQuery = {}
    mocks.resolve.mockReset()
    mocks.fetchDemoAccounts.mockResolvedValue(demoAccounts)
    mocks.refreshCsrfToken.mockResolvedValue('tok')
    mocks.loginApi.mockResolvedValue(studentUser)
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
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
    // P-01：错误提示通过 aria-describedby 关联输入框，提交失败后焦点回到首个错误字段
    expect(wrapper.get('#login-error').attributes('role')).toBe('alert')
    const loginInput = wrapper.find('input[autocomplete="username"]')
    const passwordInput = wrapper.find('input[autocomplete="current-password"]')
    expect(loginInput.attributes('aria-describedby')).toBe('login-error')
    expect(passwordInput.attributes('aria-describedby')).toBe('login-error')
    expect(loginInput.attributes('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(loginInput.element)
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

  it('管理员重置后的临时密码首次登录提示改密并直接跳转个人中心', async () => {
    const warningSpy = vi.spyOn(ElMessage, 'warning').mockImplementation(() => ({ close: () => {} }) as never)
    mocks.loginApi.mockResolvedValue({ ...studentUser, mustChangePassword: true })
    const wrapper = mountLogin()
    await flushPromises()
    await wrapper.find('.account').trigger('click')
    await wrapper.find('.login-submit').trigger('click')
    await flushPromises()
    await flushPromises()
    expect(useAuthStore().user?.mustChangePassword).toBe(true)
    expect(warningSpy).toHaveBeenCalledWith('首次登录须修改临时密码，请先完成改密')
    expect(mocks.replace).toHaveBeenCalledWith({ name: 'account' })
    expect(mocks.replace).not.toHaveBeenCalledWith('/student')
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
    expect(wrapper.get('.login-alert').attributes('role')).toBe('alert')
    expect(wrapper.find('input[autocomplete="current-password"]').exists()).toBe(true)
    expect(wrapper.find('input[autocomplete="username"]').attributes('aria-describedby')).toBe('login-error')
    expect(wrapper.find('input[autocomplete="current-password"]').attributes('aria-describedby')).toBe('login-error')
    // 通用错误信息不区分账号不存在/密码错误，且保留用户已填账号
    const loginInput = wrapper.find('input[autocomplete="username"]').element as HTMLInputElement
    expect(loginInput.value).toBe('student_a')
    expect(wrapper.text()).not.toContain('账号不存在')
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

  it('生产环境读取演示账号时不闪现演示区，返回账号后才展示', async () => {
    vi.stubEnv('DEV', false)
    let resolveDemo: (accounts: typeof demoAccounts) => void = () => {}
    mocks.fetchDemoAccounts.mockImplementation(
      () =>
        new Promise<typeof demoAccounts>((resolve) => {
          resolveDemo = resolve
        }),
    )
    const wrapper = mountLogin()
    await nextTick()
    expect(wrapper.find('.login-divider').exists()).toBe(false)
    expect(wrapper.find('.demo-accounts').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('开发环境演示账号')

    resolveDemo(demoAccounts)
    await flushPromises()
    expect(wrapper.text()).toContain('开发环境演示账号')
    expect(wrapper.text()).toContain('学生甲')
    wrapper.unmount()
  })

  it('提供忘记密码与账号开通说明公开入口，并保留密码框属性与头部登录说明', async () => {
    const wrapper = mountLogin()
    await flushPromises()
    const forgot = wrapper.find('a[href="/forgot-password"]')
    expect(forgot.exists()).toBe(true)
    expect(forgot.text()).toBe('忘记密码？')
    const open = wrapper.find('a[href="/register"]')
    expect(open.exists()).toBe(true)
    expect(open.text()).toBe('立即注册')
    expect(wrapper.text()).toContain('还没有账号？')
    expect(wrapper.text()).toContain('支持管理员分配账号或自助注册账号登录')
    expect(wrapper.text()).toContain('忘记密码可通过邮箱/短信验证码自助找回')
    expect(wrapper.text()).toContain('管理员重置后的首次登录须修改临时密码')
    expect(wrapper.text()).not.toContain('查看账号开通说明')
    expect(wrapper.text()).not.toContain('记住我')
    expect(wrapper.find('form').exists()).toBe(true)
    const password = wrapper.find('input[autocomplete="current-password"]')
    expect(password.exists()).toBe(true)
    expect(password.attributes('type')).toBe('password')
    expect(password.attributes('autocomplete')).toBe('current-password')
    expect(wrapper.find('input[autocomplete="username"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('密码框聚焦且大写锁定时显示 Caps Lock 提示，失焦或关闭大写后隐藏', async () => {
    const wrapper = mountLogin()
    await flushPromises()
    const password = wrapper.find('input[autocomplete="current-password"]')
    const input = password.element as HTMLInputElement

    // 未聚焦时即使按键事件报告 CapsLock，也不显示
    dispatchCapsLockKey(input, 'keyup', true)
    await nextTick()
    expect(wrapper.find('.caps-hint').text()).toBe('')

    await password.trigger('focus')
    dispatchCapsLockKey(input, 'keydown', true)
    await nextTick()
    expect(wrapper.find('.caps-hint').text()).toBe('大写锁定已开启')
    expect(wrapper.find('.caps-hint').attributes('role')).toBe('status')
    expect(wrapper.find('.caps-hint').attributes('aria-live')).toBe('polite')

    dispatchCapsLockKey(input, 'keyup', false)
    await nextTick()
    expect(wrapper.find('.caps-hint').text()).toBe('')

    dispatchCapsLockKey(input, 'keyup', true)
    await nextTick()
    expect(wrapper.find('.caps-hint').text()).toBe('大写锁定已开启')

    await password.trigger('blur')
    await nextTick()
    expect(wrapper.find('.caps-hint').text()).toBe('')
    wrapper.unmount()
  })

  it('演示账号为空且加载完成、无错误时隐藏演示区分隔线与空态提示', async () => {
    mocks.fetchDemoAccounts.mockResolvedValue([])
    const wrapper = mountLogin()
    await flushPromises()
    expect(wrapper.find('.login-divider').exists()).toBe(false)
    expect(wrapper.find('.demo-accounts').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('开发环境演示账号')
    expect(wrapper.text()).not.toContain('当前环境未开放演示账号')
    // 登录表单与公开入口仍正常保留
    expect(wrapper.find('input[autocomplete="username"]').exists()).toBe(true)
    expect(wrapper.find('.login-submit').exists()).toBe(true)
    expect(wrapper.find('a[href="/register"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('密码框显示/隐藏按钮可切换输入类型、标签与按压状态', async () => {
    const wrapper = mountLogin()
    await flushPromises()
    const password = wrapper.find('input[autocomplete="current-password"]')
    expect(password.attributes('type')).toBe('password')
    const toggle = wrapper.find('.password-toggle')
    expect(toggle.exists()).toBe(true)
    expect(toggle.attributes('type')).toBe('button')
    expect(toggle.attributes('aria-label')).toBe('显示密码')
    expect(toggle.attributes('aria-pressed')).toBe('false')

    await toggle.trigger('click')
    await nextTick()
    expect(password.attributes('type')).toBe('text')
    expect(toggle.attributes('aria-label')).toBe('隐藏密码')
    expect(toggle.attributes('aria-pressed')).toBe('true')

    await toggle.trigger('click')
    await nextTick()
    expect(password.attributes('type')).toBe('password')
    expect(toggle.attributes('aria-label')).toBe('显示密码')
    wrapper.unmount()
  })

  it('点击演示账号显示「已填入」微反馈，手动修改后清除', async () => {
    const wrapper = mountLogin()
    await flushPromises()
    const card = wrapper.find('.account')
    expect(card.classes()).not.toContain('account--filled')
    expect(card.attributes('aria-pressed')).toBe('false')

    await card.trigger('click')
    await nextTick()
    expect(card.classes()).toContain('account--filled')
    expect(card.attributes('aria-pressed')).toBe('true')
    expect(card.find('.account__filled').text()).toContain('已填入')
    expect((wrapper.find('input[autocomplete="username"]').element as HTMLInputElement).value).toBe('student_a')

    await wrapper.find('input[autocomplete="username"]').setValue('student_a2')
    await nextTick()
    expect(card.classes()).not.toContain('account--filled')
    expect(card.attributes('aria-pressed')).toBe('false')
    wrapper.unmount()
  })

  it('演示账号卡片权限标签去掉角色前缀，仅展示一句话权限', async () => {
    mocks.fetchDemoAccounts.mockResolvedValue([
      {
        login: 'teacher1',
        password: 'Demo@1234',
        displayName: '王老师',
        role: 'TEACHER' as const,
        note: '演示教师：已授权 1 个班级',
      },
    ])
    const wrapper = mountLogin()
    await flushPromises()
    const card = wrapper.find('.account')
    expect(card.find('.account__role').text()).toBe('教师')
    expect(card.find('.account__name').text()).toBe('王老师')
    expect(card.find('.account__login').text()).toBe('teacher1')
    expect(card.find('.account__note').text()).toBe('已授权 1 个班级')
    expect(card.find('.account__note').attributes('title')).toBe('演示教师：已授权 1 个班级')
    wrapper.unmount()
  })

  it('登录页启用专用外壳，演示规则徽章移动到登录卡片顶部', async () => {
    const wrapper = mountLogin()
    await flushPromises()
    expect(wrapper.find('.auth-shell').classes()).toContain('auth-shell--login')
    expect(wrapper.find('.login-card .demo-badge').exists()).toBe(true)
    expect(wrapper.find('.auth-shell__top .demo-badge').exists()).toBe(false)
    expect(wrapper.text()).toContain('演示规则 · 模拟数据')
    // 退出成功等全局 ElMessage 在登录页激活期间应用专用顶部提示条样式
    expect(document.body.classList.contains('auth-login-page')).toBe(true)
    wrapper.unmount()
    expect(document.body.classList.contains('auth-login-page')).toBe(false)
  })
})
