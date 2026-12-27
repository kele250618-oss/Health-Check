import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ElementPlus, { ElMessage } from 'element-plus'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { ApiError } from '@/api/http'
import type { CurrentUser } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import AccountCenter from '@/views/AccountCenter.vue'

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  updateMyProfile: vi.fn(),
  changeMyPassword: vi.fn(),
  logoutApi: vi.fn(),
  fetchMe: vi.fn(),
  loginApi: vi.fn(),
  refreshCsrfToken: vi.fn(),
  clearCsrfToken: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ replace: mocks.replace }),
}))

vi.mock('@/api/auth', () => ({
  updateMyProfile: mocks.updateMyProfile,
  changeMyPassword: mocks.changeMyPassword,
  logoutApi: mocks.logoutApi,
  fetchMe: mocks.fetchMe,
  loginApi: mocks.loginApi,
}))

vi.mock('@/api/http', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/http')>()
  return {
    ...actual,
    refreshCsrfToken: mocks.refreshCsrfToken,
    clearCsrfToken: mocks.clearCsrfToken,
  }
})

const student: CurrentUser = { id: 4, login: 'student_a', displayName: '学生甲', role: 'STUDENT' }
const wrappers: VueWrapper[] = []
let successSpy: MockInstance<typeof ElMessage.success>

function mountPage(user: CurrentUser | null = { ...student }) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  auth.user = user
  auth.initialized = true
  const wrapper = mount(AccountCenter, {
    global: { plugins: [pinia, ElementPlus] },
    attachTo: document.body,
  })
  wrappers.push(wrapper)
  return { wrapper, auth }
}

function buttonByText(wrapper: VueWrapper, text: string) {
  return wrapper.findAll('button').find((button) => button.text().includes(text))
}

async function waitForFormError() {
  // Element Plus form-item 的错误提示有 100ms 防抖
  await flushPromises()
  await new Promise<void>((resolve) => setTimeout(resolve, 150))
}

async function fillPasswords(
  wrapper: VueWrapper,
  values: { current?: string; next?: string; confirm?: string },
) {
  const current = wrapper.find('input[autocomplete="current-password"]')
  const newInputs = wrapper.findAll('input[autocomplete="new-password"]')
  if (values.current !== undefined) await current.setValue(values.current)
  if (values.next !== undefined) await newInputs[0].setValue(values.next)
  if (values.confirm !== undefined) await newInputs[1].setValue(values.confirm)
}

describe('AccountCenter 个人中心与自助改密', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.replace.mockResolvedValue(undefined)
    mocks.refreshCsrfToken.mockResolvedValue('tok')
    mocks.logoutApi.mockResolvedValue(undefined)
    mocks.updateMyProfile.mockImplementation(async (payload: { displayName: string }) => ({
      ...student,
      displayName: payload.displayName,
    }))
    mocks.changeMyPassword.mockResolvedValue(undefined)
    successSpy = vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => {} }) as never)
  })

  afterEach(() => {
    wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  })

  it('渲染账号信息：登录名、显示名、角色中文名与不可修改说明', async () => {
    const { wrapper } = mountPage()
    await flushPromises()

    const meta = wrapper.find('.account-meta').text()
    expect(meta).toContain('student_a')
    expect(meta).toContain('学生')
    expect(meta).toContain('不可自行修改')
    expect(wrapper.find('h1').text()).toContain('个人中心')
    const nameInput = wrapper.find('input[autocomplete="name"]')
    expect((nameInput.element as HTMLInputElement).value).toBe('学生甲')
    expect(wrapper.findAll('input[autocomplete="current-password"]')).toHaveLength(1)
    expect(wrapper.findAll('input[autocomplete="new-password"]')).toHaveLength(2)
  })

  it('显示名必填/长度校验，保存成功后更新 auth.user 与表单', async () => {
    const { wrapper, auth } = mountPage()
    await flushPromises()
    const nameInput = wrapper.find('input[autocomplete="name"]')

    await nameInput.setValue('   ')
    await buttonByText(wrapper, '保存显示名')!.trigger('click')
    await waitForFormError()
    expect(wrapper.text()).toContain('请输入显示名')
    expect(mocks.updateMyProfile).not.toHaveBeenCalled()

    await nameInput.setValue('显'.repeat(51))
    await buttonByText(wrapper, '保存显示名')!.trigger('click')
    await waitForFormError()
    expect(wrapper.text()).toContain('显示名不能超过 50 个字符')
    expect(mocks.updateMyProfile).not.toHaveBeenCalled()

    await nameInput.setValue('  新名字  ')
    await buttonByText(wrapper, '保存显示名')!.trigger('click')
    await flushPromises()
    expect(mocks.updateMyProfile).toHaveBeenCalledWith({ displayName: '新名字' })
    expect(auth.user?.displayName).toBe('新名字')
    expect((nameInput.element as HTMLInputElement).value).toBe('新名字')
    expect(successSpy).toHaveBeenCalledWith('显示名已更新')
  })

  it('后端显示名 422 字段错误展示在对应表单项且不改本地用户', async () => {
    mocks.updateMyProfile.mockRejectedValueOnce(
      new ApiError(422, 'VALIDATION_ERROR', '请求参数校验失败', [
        { field: 'displayName', message: '显示名不能超过 50 个字符' },
      ]),
    )
    const { wrapper, auth } = mountPage()
    await flushPromises()
    await wrapper.find('input[autocomplete="name"]').setValue('超长名称')
    await buttonByText(wrapper, '保存显示名')!.trigger('click')
    await waitForFormError()

    expect(wrapper.text()).toContain('显示名不能超过 50 个字符')
    expect(auth.user?.displayName).toBe('学生甲')
  })

  it('密码必填、8~72 位长度与两次输入一致前端校验失败时不请求接口', async () => {
    const { wrapper } = mountPage()
    await flushPromises()

    await buttonByText(wrapper, '修改密码')!.trigger('click')
    await waitForFormError()
    expect(wrapper.text()).toContain('请输入当前密码')
    expect(wrapper.text()).toContain('请输入新密码')
    expect(wrapper.text()).toContain('请再次输入新密码')
    expect(mocks.changeMyPassword).not.toHaveBeenCalled()

    await fillPasswords(wrapper, { current: 'OldPass!123', next: 'short', confirm: 'short' })
    await buttonByText(wrapper, '修改密码')!.trigger('click')
    await waitForFormError()
    expect(wrapper.text()).toContain('密码长度须为 8~72 位')
    expect(mocks.changeMyPassword).not.toHaveBeenCalled()

    await fillPasswords(wrapper, { current: 'OldPass!123', next: 'x'.repeat(73), confirm: 'x'.repeat(73) })
    await buttonByText(wrapper, '修改密码')!.trigger('click')
    await waitForFormError()
    expect(wrapper.text()).toContain('密码长度须为 8~72 位')
    expect(mocks.changeMyPassword).not.toHaveBeenCalled()

    await fillPasswords(wrapper, {
      current: 'OldPass!123',
      next: 'NewPass!456',
      confirm: 'NewPass!457',
    })
    await buttonByText(wrapper, '修改密码')!.trigger('click')
    await waitForFormError()
    expect(wrapper.text()).toContain('两次输入的新密码不一致')
    expect(mocks.changeMyPassword).not.toHaveBeenCalled()
  })

  it('当前密码错误时展示后端 422 INVALID_CURRENT_PASSWORD 错误', async () => {
    mocks.changeMyPassword.mockRejectedValueOnce(
      new ApiError(422, 'INVALID_CURRENT_PASSWORD', '当前密码不正确', [
        { field: 'currentPassword', message: '当前密码不正确' },
      ]),
    )
    const { wrapper } = mountPage()
    await flushPromises()
    await fillPasswords(wrapper, {
      current: 'WrongPass!999',
      next: 'NewPass!456',
      confirm: 'NewPass!456',
    })
    await buttonByText(wrapper, '修改密码')!.trigger('click')
    await waitForFormError()

    expect(wrapper.text()).toContain('当前密码不正确')
    expect(wrapper.text()).not.toContain('newPassword is required')
    expect(wrapper.text()).not.toContain('confirmPassword is required')
    expect(mocks.changeMyPassword).toHaveBeenCalledTimes(1)
    expect(mocks.logoutApi).not.toHaveBeenCalled()
    expect(mocks.replace).not.toHaveBeenCalled()
  })

  it('改密遇到 403 或网络错误时展示清楚提示且不登出', async () => {
    const { wrapper } = mountPage()
    await flushPromises()
    await fillPasswords(wrapper, {
      current: 'OldPass!123',
      next: 'NewPass!456',
      confirm: 'NewPass!456',
    })

    mocks.changeMyPassword.mockRejectedValueOnce(
      new ApiError(403, 'CSRF_INVALID', '安全令牌缺失或已失效，请刷新令牌后重试'),
    )
    await buttonByText(wrapper, '修改密码')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('安全令牌缺失或已失效，请刷新令牌后重试')
    expect(mocks.logoutApi).not.toHaveBeenCalled()

    mocks.changeMyPassword.mockRejectedValueOnce(
      new ApiError(0, 'NETWORK_ERROR', '无法连接服务器，请确认后端服务已启动'),
    )
    await buttonByText(wrapper, '修改密码')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('无法连接服务器，请确认后端服务已启动')
    expect(mocks.logoutApi).not.toHaveBeenCalled()
    expect(mocks.replace).not.toHaveBeenCalled()
  })

  it('改密成功：提示、调用 auth.logout() 并跳转登录页', async () => {
    const { wrapper, auth } = mountPage()
    await flushPromises()
    await fillPasswords(wrapper, {
      current: 'OldPass!123',
      next: 'NewPass!456',
      confirm: 'NewPass!456',
    })

    await buttonByText(wrapper, '修改密码')!.trigger('click')
    await flushPromises()
    await flushPromises()

    expect(mocks.changeMyPassword).toHaveBeenCalledWith({
      currentPassword: 'OldPass!123',
      newPassword: 'NewPass!456',
      confirmPassword: 'NewPass!456',
    })
    expect(successSpy).toHaveBeenCalledWith('密码已修改，请重新登录')
    expect(mocks.logoutApi).toHaveBeenCalledTimes(1)
    expect(auth.user).toBeNull()
    expect(mocks.replace).toHaveBeenCalledWith({ name: 'login' })
  })

  it('无本地用户时展示 StatePanel 空态并可前往登录', async () => {
    const { wrapper } = mountPage(null)
    await flushPromises()
    expect(wrapper.text()).toContain('未登录或账号不可用')
    await buttonByText(wrapper, '前往登录')!.trigger('click')
    await flushPromises()
    expect(mocks.replace).toHaveBeenCalledWith({ name: 'login' })
  })
})
