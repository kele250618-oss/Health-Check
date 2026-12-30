import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PublicAuthConfig } from '@/api/types'

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  route: { query: {} as Record<string, string> },
  messageSuccess: vi.fn(),
  messageError: vi.fn(),
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return {
    ...actual,
    useRouter: () => ({ replace: mocks.replace, push: mocks.push }),
    useRoute: () => mocks.route,
  }
})

vi.mock('element-plus', async (importOriginal) => {
  const actual = await importOriginal<typeof import('element-plus')>()
  return {
    ...actual,
    ElMessage: { success: mocks.messageSuccess, error: mocks.messageError },
  }
})

vi.mock('@/api/auth', () => ({
  fetchPublicAuthConfig: vi.fn(),
  registerAccount: vi.fn(),
  requestPasswordReset: vi.fn(),
  confirmPasswordReset: vi.fn(),
}))

import AccountOpenView from '@/views/AccountOpenView.vue'
import ForgotPasswordView from '@/views/ForgotPasswordView.vue'
import { confirmPasswordReset, fetchPublicAuthConfig, registerAccount, requestPasswordReset } from '@/api/auth'

const mockedConfig = vi.mocked(fetchPublicAuthConfig)
const mockedRegister = vi.mocked(registerAccount)
const mockedRequestReset = vi.mocked(requestPasswordReset)
const mockedConfirmReset = vi.mocked(confirmPasswordReset)

const baseConfig: PublicAuthConfig = {
  registrationEnabled: true,
  registrationRoles: ['STUDENT', 'TEACHER', 'ACADEMIC_AFFAIRS', 'GENERAL_USER'],
  emailAvailable: true,
  smsAvailable: true,
  devLogDelivery: true,
  codeTtlMinutes: 10,
  resendCooldownSeconds: 60,
}

const RouterLinkStub = {
  props: ['to'],
  template: '<a><slot /></a>',
}

function mountOptions() {
  return {
    global: {
      stubs: {
        RouterLink: RouterLinkStub,
        'router-link': RouterLinkStub,
      },
    },
  }
}

describe('公开认证页：注册账号 / 忘记密码', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.route.query = {}
    mockedConfig.mockResolvedValue({ ...baseConfig })
    mockedRegister.mockResolvedValue({
      id: 1,
      login: 'new_student',
      displayName: '新同学',
      role: 'STUDENT',
      message: '注册成功，请使用新账号登录',
    })
    mockedRequestReset.mockResolvedValue({
      message: '如果账号存在且已绑定该联系方式，验证码已发送，请在有效期内完成验证。',
    })
    mockedConfirmReset.mockResolvedValue({ message: '密码重置成功，请使用新密码登录' })
  })

  it('注册页展示开放角色与联系方式要求，提交学生注册后跳回登录页并带入账号', async () => {
    const wrapper = mount(AccountOpenView, mountOptions())
    await flushPromises()

    const roleOptions = wrapper.find('select[name="role"]').findAll('option').map((item) => item.text())
    expect(roleOptions).toEqual(expect.arrayContaining(['学生', '教师', '院系教务', '普通用户']))
    expect(wrapper.text()).toContain('邮箱和手机号至少填写一项')

    await wrapper.find('input[name="login"]').setValue('new_student')
    await wrapper.find('input[name="displayName"]').setValue('新同学')
    await wrapper.find('select[name="sex"]').setValue('FEMALE')
    await wrapper.find('select[name="grade"]').setValue('UG2')
    await wrapper.find('input[name="email"]').setValue('new_student@example.com')
    await wrapper.find('input[name="password"]').setValue('NewPass!123')
    await wrapper.find('input[name="confirmPassword"]').setValue('NewPass!123')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(mockedRegister).toHaveBeenCalledWith({
      login: 'new_student',
      displayName: '新同学',
      role: 'STUDENT',
      password: 'NewPass!123',
      confirmPassword: 'NewPass!123',
      email: 'new_student@example.com',
      phone: undefined,
      sex: 'FEMALE',
      grade: 'UG2',
    })
    expect(mocks.messageSuccess).toHaveBeenCalledWith('注册成功，请使用新账号登录')
    expect(mocks.replace).toHaveBeenCalledWith({
      name: 'login',
      query: { registered: '1', login: 'new_student' },
    })
    wrapper.unmount()
  })

  it('注册页未填写邮箱/手机号、密码不一致或后端报错时阻止提交并显示错误', async () => {
    const wrapper = mount(AccountOpenView, mountOptions())
    await flushPromises()

    await wrapper.find('input[name="login"]').setValue('new_user')
    await wrapper.find('input[name="displayName"]').setValue('新用户')
    await wrapper.find('select[name="sex"]').setValue('MALE')
    await wrapper.find('select[name="grade"]').setValue('UG1')
    await wrapper.find('input[name="password"]').setValue('NewPass!123')
    await wrapper.find('input[name="confirmPassword"]').setValue('NewPass!123')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('请至少填写邮箱或手机号')
    expect(mockedRegister).not.toHaveBeenCalled()

    await wrapper.find('input[name="email"]').setValue('new_user@example.com')
    mockedRegister.mockRejectedValueOnce(new Error('账号已存在'))
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('账号已存在')
    wrapper.unmount()
  })

  it('忘记密码：请求验证码后进入第二步，提交 6 位验证码与新密码后跳回登录页', async () => {
    const wrapper = mount(ForgotPasswordView, mountOptions())
    await flushPromises()

    await wrapper.find('input[name="identifier"]').setValue('new_user')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(mockedRequestReset).toHaveBeenCalledWith({ identifier: 'new_user', channel: 'EMAIL' })
    expect(wrapper.text()).toContain('验证并重置密码')
    expect(wrapper.text()).toContain('演示环境未配置邮件/短信时，验证码会写入后端日志')

    await wrapper.find('input[name="code"]').setValue('123456')
    await wrapper.find('input[name="newPassword"]').setValue('ResetPass!456')
    await wrapper.find('input[name="confirmPassword"]').setValue('ResetPass!456')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(mockedConfirmReset).toHaveBeenCalledWith({
      identifier: 'new_user',
      channel: 'EMAIL',
      code: '123456',
      newPassword: 'ResetPass!456',
      confirmPassword: 'ResetPass!456',
    })
    expect(mocks.replace).toHaveBeenCalledWith({ name: 'login', query: { reset: '1' } })
    wrapper.unmount()
  })

  it('忘记密码：邮箱通道不可用时禁用邮箱选项并自动切换到可用短信通道', async () => {
    mockedConfig.mockResolvedValue({
      ...baseConfig,
      emailAvailable: false,
      smsAvailable: true,
      devLogDelivery: false,
    })
    const wrapper = mount(ForgotPasswordView, mountOptions())
    await flushPromises()

    const emailRadio = wrapper.find('input[value="EMAIL"]')
    const smsRadio = wrapper.find('input[value="SMS"]')
    expect(emailRadio.attributes('disabled')).toBeDefined()
    expect((smsRadio.element as HTMLInputElement).checked).toBe(true)
    expect(wrapper.text()).toContain('邮箱通道暂未配置')

    await wrapper.find('input[name="identifier"]').setValue('13800138000')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedRequestReset).toHaveBeenCalledWith({ identifier: '13800138000', channel: 'SMS' })
    wrapper.unmount()
  })

  it('忘记密码：按角色参数展示线下指引，未知角色回退通用指引', async () => {
    mocks.route.query = { role: 'teacher' }
    let wrapper = mount(ForgotPasswordView, mountOptions())
    await flushPromises()
    expect(wrapper.text()).toContain('教师：联系所在院系教务或教学负责人')
    wrapper.unmount()

    mocks.route.query = { role: 'student' }
    wrapper = mount(ForgotPasswordView, mountOptions())
    await flushPromises()
    expect(wrapper.text()).toContain('学生：联系任课教师或院系教务登记')
    wrapper.unmount()

    mocks.route.query = { role: 'unknown' }
    wrapper = mount(ForgotPasswordView, mountOptions())
    await flushPromises()
    expect(wrapper.text()).toContain('通用：联系任课教师、院系教务或系统管理员登记')
    wrapper.unmount()
  })

  it('忘记密码：验证码格式与新密码不一致在本地拦截，不调用确认接口', async () => {
    const wrapper = mount(ForgotPasswordView, mountOptions())
    await flushPromises()

    await wrapper.find('input[name="identifier"]').setValue('new_user')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    await wrapper.find('input[name="code"]').setValue('12')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('请输入 6 位数字验证码')
    expect(mockedConfirmReset).not.toHaveBeenCalled()

    await wrapper.find('input[name="code"]').setValue('123456')
    await wrapper.find('input[name="newPassword"]').setValue('ResetPass!456')
    await wrapper.find('input[name="confirmPassword"]').setValue('Different!456')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('两次输入的新密码不一致')
    expect(mockedConfirmReset).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('P-01 注册页：输入前展示密码规则清单，随输入用 aria-live 更新并关联密码框', async () => {
    const wrapper = mount(AccountOpenView, { ...mountOptions(), attachTo: document.body })
    await flushPromises()

    const rules = wrapper.find('#register-password-rules')
    expect(rules.exists()).toBe(true)
    expect(rules.text()).toContain('密码规则')
    expect(rules.text()).toContain('8～72 位')
    expect(rules.text()).toContain('两次输入一致')
    expect(rules.text()).toContain('请输入密码')
    expect(rules.find('.register-rules__status').attributes('aria-live')).toBe('polite')
    expect(wrapper.find('input[name="password"]').attributes('aria-describedby')).toContain('register-password-rules')
    expect(wrapper.find('input[name="confirmPassword"]').attributes('aria-describedby')).toContain('register-password-rules')

    await wrapper.find('input[name="password"]').setValue('short')
    expect(rules.text()).toContain('密码长度须为 8～72 位')
    await wrapper.find('input[name="password"]').setValue('NewPass!123')
    expect(rules.text()).toContain('请再次输入密码')
    await wrapper.find('input[name="confirmPassword"]').setValue('NewPass!123')
    expect(rules.text()).toContain('密码符合要求')
    await wrapper.find('input[name="confirmPassword"]').setValue('Other!1234')
    expect(rules.text()).toContain('两次输入的密码不一致')
    wrapper.unmount()
  })

  it('P-01 注册页：字段错误就近显示、aria-describedby 关联并聚焦首个错误字段', async () => {
    const wrapper = mount(AccountOpenView, { ...mountOptions(), attachTo: document.body })
    await flushPromises()

    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('#register-login-error').text()).toContain('账号须为 3~30 位')
    const loginInput = wrapper.find('input[name="login"]')
    expect(loginInput.attributes('aria-invalid')).toBe('true')
    expect(loginInput.attributes('aria-describedby')).toContain('register-login-error')
    expect(document.activeElement).toBe(loginInput.element)

    // 修改后字段错误清除；补齐必填但缺少联系方式时聚焦邮箱字段
    await loginInput.setValue('new_user')
    expect(wrapper.find('#register-login-error').exists()).toBe(false)
    await wrapper.find('input[name="displayName"]').setValue('新用户')
    await wrapper.find('select[name="sex"]').setValue('MALE')
    await wrapper.find('select[name="grade"]').setValue('UG1')
    await wrapper.find('input[name="password"]').setValue('NewPass!123')
    await wrapper.find('input[name="confirmPassword"]').setValue('NewPass!123')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    const emailInput = wrapper.find('input[name="email"]')
    expect(wrapper.find('#register-email-error').text()).toContain('请至少填写邮箱或手机号')
    expect(emailInput.attributes('aria-invalid')).toBe('true')
    expect(emailInput.attributes('aria-describedby')).toContain('register-email-error')
    expect(document.activeElement).toBe(emailInput.element)
    expect(mockedRegister).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('P-01 忘记密码：校验失败聚焦首个错误字段并关联 aria-describedby 提示', async () => {
    const wrapper = mount(ForgotPasswordView, { ...mountOptions(), attachTo: document.body })
    await flushPromises()

    await wrapper.find('form').trigger('submit')
    await flushPromises()
    const identifier = wrapper.find('input[name="identifier"]')
    expect(wrapper.find('#reset-error').text()).toContain('请输入账号、邮箱或手机号')
    expect(identifier.attributes('aria-describedby')).toBe('reset-error')
    expect(identifier.attributes('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(identifier.element)

    await identifier.setValue('new_user')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    const code = wrapper.find('input[name="code"]')
    expect(code.exists()).toBe(true)
    expect(document.activeElement).toBe(code.element)

    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('#reset-error').text()).toContain('请输入 6 位数字验证码')
    expect(code.attributes('aria-describedby')).toBe('reset-error')
    expect(document.activeElement).toBe(code.element)

    await code.setValue('123456')
    await wrapper.find('input[name="newPassword"]').setValue('short')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('#reset-error').text()).toContain('新密码长度须为 8~72 位')
    expect(document.activeElement).toBe(wrapper.find('input[name="newPassword"]').element)

    await wrapper.find('input[name="newPassword"]').setValue('ResetPass!456')
    await wrapper.find('input[name="confirmPassword"]').setValue('Different!456')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('#reset-error').text()).toContain('两次输入的新密码不一致')
    expect(document.activeElement).toBe(wrapper.find('input[name="confirmPassword"]').element)
    expect(mockedConfirmReset).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})