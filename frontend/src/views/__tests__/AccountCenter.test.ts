import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { nextTick, reactive } from 'vue'
import { ApiError } from '@/api/http'
import type { NotificationItem } from '@/api/notification'
import type { CurrentUser } from '@/api/types'
import NotificationPreferencesDialog from '@/components/NotificationPreferencesDialog.vue'
import PageHeader from '@/components/PageHeader.vue'
import { useTheme } from '@/composables/useTheme'
import { useAuthStore } from '@/stores/auth'
import AccountCenter from '@/views/AccountCenter.vue'

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  updateMyProfile: vi.fn(),
  changeMyPassword: vi.fn(),
  fetchDashboard: vi.fn(),
  logoutApi: vi.fn(),
  fetchMe: vi.fn(),
  loginApi: vi.fn(),
  refreshCsrfToken: vi.fn(),
  clearCsrfToken: vi.fn(),
  getUnreadCount: vi.fn(),
  listNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  getNotificationPreferences: vi.fn(),
  updateNotificationPreferences: vi.fn(),
  listConsents: vi.fn(),
}))

const route = reactive({
  query: {} as Record<string, string>,
})

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ replace: mocks.replace, push: mocks.push }),
}))

vi.mock('@/api/auth', () => ({
  updateMyProfile: mocks.updateMyProfile,
  changeMyPassword: mocks.changeMyPassword,
  fetchDashboard: mocks.fetchDashboard,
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

vi.mock('@/api/notification', () => ({
  getUnreadCount: mocks.getUnreadCount,
  listNotifications: mocks.listNotifications,
  queryNotifications: vi.fn(),
  markNotificationRead: mocks.markNotificationRead,
  markNotificationUnread: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  deleteNotification: vi.fn(),
  restoreNotification: vi.fn(),
  getNotificationPreferences: mocks.getNotificationPreferences,
  updateNotificationPreferences: mocks.updateNotificationPreferences,
  NOTIFICATION_TYPE_LABELS: {
    SYSTEM: '系统通知',
    REPORT_PUBLISHED: '成绩发布',
  },
}))

vi.mock('@/api/growth', () => ({
  listConsents: mocks.listConsents,
}))

const student: CurrentUser = { id: 4, login: 'student_a', displayName: '学生甲', role: 'STUDENT' }
const teacher: CurrentUser = { id: 5, login: 'teacher_1', displayName: '教师甲', role: 'TEACHER' }
const admin: CurrentUser = { id: 1, login: 'admin', displayName: '系统管理员', role: 'ADMIN' }

const notificationUnread: NotificationItem = {
  id: 1,
  type: 'SYSTEM',
  title: '系统公告',
  content: null,
  link: '/notifications',
  read: false,
  readAt: null,
  createdAt: '2026-12-28T10:00:00',
}

const notificationRead: NotificationItem = {
  id: 2,
  type: 'REPORT_PUBLISHED',
  title: '成绩已发布',
  content: null,
  link: null,
  read: true,
  readAt: '2026-12-27T09:00:00',
  createdAt: '2026-12-27T09:00:00',
}

const notificationPreferences = {
  dndEnabled: false,
  dndStartTime: null,
  dndEndTime: null,
  dndActive: false,
  optionalTypes: { REPORT_PUBLISHED: true },
  mandatoryTypes: ['SYSTEM'],
  channels: { IN_APP: true, EMAIL: false, SMS: false, WECHAT: false },
  availableChannels: ['IN_APP'],
  unavailableChannels: ['EMAIL', 'SMS', 'WECHAT'],
}

const wrappers: VueWrapper[] = []
const { setMode: setThemeMode } = useTheme()
let successSpy: MockInstance<typeof ElMessage.success>
let confirmSpy: MockInstance<typeof ElMessageBox.confirm>

function mountPage(user: CurrentUser | null = { ...student }, tab?: string) {
  route.query = tab ? { tab } : {}
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  auth.user = user
  auth.initialized = true
  if (user) {
    mocks.updateMyProfile.mockImplementation(async (payload: { displayName: string }) => ({
      ...user,
      displayName: payload.displayName,
    }))
  }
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

function tabByText(wrapper: VueWrapper, text: string) {
  return wrapper.findAll('[role="tab"]').find((tab) => tab.text().trim() === text)
}

async function switchTab(wrapper: VueWrapper, text: string) {
  const tab = tabByText(wrapper, text)
  expect(tab).toBeTruthy()
  await tab!.trigger('click')
  await flushPromises()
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

describe('AccountCenter 个人中心', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    route.query = {}
    setThemeMode('system')

    mocks.replace.mockResolvedValue(undefined)
    mocks.push.mockResolvedValue(undefined)
    mocks.changeMyPassword.mockResolvedValue(undefined)
    mocks.fetchDashboard.mockResolvedValue({
      role: 'STUDENT',
      metrics: { publishedTests: 2, openBatches: 1, pendingExemptions: 0 },
    })
    mocks.logoutApi.mockResolvedValue(undefined)
    mocks.refreshCsrfToken.mockResolvedValue('tok')
    mocks.getUnreadCount.mockResolvedValue({ unreadCount: 0 })
    mocks.listNotifications.mockResolvedValue({ items: [], unreadCount: 0, total: 0 })
    mocks.markNotificationRead.mockImplementation(async (id: number) => ({
      ...notificationUnread,
      id,
      read: true,
      readAt: '2026-12-28T10:01:00',
    }))
    mocks.getNotificationPreferences.mockResolvedValue(notificationPreferences)
    mocks.updateNotificationPreferences.mockResolvedValue(notificationPreferences)
    mocks.listConsents.mockResolvedValue([])

    successSpy = vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => {} }) as never)
    confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
  })

  afterEach(() => {
    wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('渲染身份卡与 5 个页签，默认个人资料，只读身份字段不可编辑', async () => {
    const { wrapper } = mountPage()
    await flushPromises()

    expect(wrapper.find('h1').text()).toContain('个人中心')
    expect(wrapper.findComponent(PageHeader).props('description')).toBe(
      '管理个人资料、账号安全、消息通知与界面偏好',
    )
    expect(wrapper.find('.identity-avatar').text()).toBe('学')
    expect(wrapper.find('.identity-name').text()).toBe('学生甲')
    expect(wrapper.find('.identity-role').text()).toBe('学生')
    expect(wrapper.find('.identity-login').text()).toBe('student_a')
    expect(wrapper.find('.identity-status').text()).toContain('正常')
    expect(wrapper.find('.identity-logout').text()).toContain('退出登录')

    const tabs = wrapper.findAll('[role="tab"]')
    expect(tabs.map((tab) => tab.text().trim())).toEqual([
      '个人资料',
      '账号安全',
      '消息与偏好',
      '我的数据',
      '隐私与帮助',
    ])
    expect(wrapper.find('[role="tablist"]').exists()).toBe(true)
    expect(wrapper.find('#account-tab-profile').attributes('aria-selected')).toBe('true')
    expect(wrapper.find('#account-tab-profile').attributes('aria-controls')).toBe(
      'account-panel-profile',
    )
    expect(wrapper.find('#account-panel-profile').attributes('role')).toBe('tabpanel')

    const meta = wrapper.find('.account-meta').text()
    expect(meta).toContain('student_a')
    expect(meta).toContain('学生')
    expect(meta).toContain('管理员')
    expect(meta).toContain('不可自行修改')
    expect(wrapper.find('select').exists()).toBe(false)
    for (const name of ['sex', 'grade', 'class', 'role']) {
      expect(wrapper.find(`input[name="${name}"]`).exists()).toBe(false)
    }
    expect(wrapper.find('input[name="displayName"]').exists()).toBe(true)
    expect(wrapper.findAll('input[autocomplete="current-password"]')).toHaveLength(1)
    expect(wrapper.findAll('input[autocomplete="new-password"]')).toHaveLength(2)
    expect(wrapper.text()).not.toContain('上传头像')

    expect(mocks.getUnreadCount).not.toHaveBeenCalled()
    expect(mocks.listNotifications).not.toHaveBeenCalled()
    expect(mocks.fetchDashboard).not.toHaveBeenCalled()
    expect(mocks.listConsents).not.toHaveBeenCalled()
  })

  it('?tab=security 打开账号安全，非法 tab 回退个人资料', async () => {
    const first = mountPage({ ...student }, 'security').wrapper
    await flushPromises()
    expect(first.find('#account-tab-security').attributes('aria-selected')).toBe('true')
    expect(first.text()).toContain('由系统管理员核验身份后重置密码')
    expect(first.text()).toContain('首次登录后须先修改密码')
    expect(first.text()).not.toContain('如忘记密码请联系管理员或院系教务')
    first.unmount()
    wrappers.splice(wrappers.indexOf(first), 1)

    const second = mountPage({ ...student }, 'not-a-tab').wrapper
    await flushPromises()
    expect(second.find('#account-tab-profile').attributes('aria-selected')).toBe('true')
  })

  it('强制首次改密账号默认进入账号安全页，隐藏其他页签并显示改密提示', async () => {
    const { wrapper } = mountPage({ ...student, mustChangePassword: true }, 'profile')
    await flushPromises()

    expect(wrapper.find('.must-change-alert').exists()).toBe(true)
    expect(wrapper.text()).toContain('管理员已重置你的密码，请先修改密码后继续使用')
    expect(wrapper.text()).toContain('首次登录须修改密码')
    expect(wrapper.find('[role="tablist"]').exists()).toBe(false)
    expect(wrapper.find('#account-panel-security').isVisible()).toBe(true)
    expect(wrapper.find('#account-panel-profile').isVisible()).toBe(false)
    expect(mocks.getUnreadCount).not.toHaveBeenCalled()
    expect(mocks.fetchDashboard).not.toHaveBeenCalled()
  })

  it('强制首次改密：用临时密码完成改密后退出并跳转登录页', async () => {
    const { wrapper, auth } = mountPage({ ...student, mustChangePassword: true }, 'profile')
    await flushPromises()

    await fillPasswords(wrapper, {
      current: 'Temp!1234567890ab',
      next: 'NewPass!456',
      confirm: 'NewPass!456',
    })
    await buttonByText(wrapper, '修改密码')!.trigger('click')
    await flushPromises()
    await flushPromises()

    expect(mocks.changeMyPassword).toHaveBeenCalledWith({
      currentPassword: 'Temp!1234567890ab',
      newPassword: 'NewPass!456',
      confirmPassword: 'NewPass!456',
    })
    expect(successSpy).toHaveBeenCalledWith('密码已修改，请重新登录')
    expect(mocks.logoutApi).toHaveBeenCalledTimes(1)
    expect(auth.user).toBeNull()
    expect(mocks.replace).toHaveBeenCalledWith({ name: 'login' })
  })

  it('点击页签同步查询参数，支持键盘左右切换与查询参数驱动', async () => {
    const { wrapper } = mountPage()
    await flushPromises()

    await switchTab(wrapper, '账号安全')
    expect(wrapper.find('#account-tab-security').attributes('aria-selected')).toBe('true')
    expect(mocks.replace).toHaveBeenCalledWith({ query: { tab: 'security' } })

    await wrapper.find('[role="tablist"]').trigger('keydown', { key: 'ArrowLeft' })
    await nextTick()
    await nextTick()
    expect(wrapper.find('#account-tab-profile').attributes('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(wrapper.find('#account-tab-profile').element)

    route.query = { tab: 'data' }
    await nextTick()
    await flushPromises()
    expect(wrapper.find('#account-tab-data').attributes('aria-selected')).toBe('true')
  })

  it('显示名未修改时按钮禁用，保存成功后更新 auth.user 与身份卡', async () => {
    const { wrapper, auth } = mountPage()
    await flushPromises()
    const saveButton = buttonByText(wrapper, '保存显示名')!
    expect(saveButton.attributes('disabled')).toBeDefined()
    expect(wrapper.find('.account-field-hint').text()).toContain('显示名未变化')

    const nameInput = wrapper.find('input[autocomplete="name"]')
    expect((nameInput.element as HTMLInputElement).value).toBe('学生甲')
    await nameInput.setValue('  新名字  ')
    await nextTick()
    expect(saveButton.attributes('disabled')).toBeUndefined()
    await saveButton.trigger('click')
    await flushPromises()

    expect(mocks.updateMyProfile).toHaveBeenCalledWith({ displayName: '新名字' })
    expect(auth.user?.displayName).toBe('新名字')
    expect(wrapper.find('.identity-name').text()).toBe('新名字')
    expect((nameInput.element as HTMLInputElement).value).toBe('新名字')
    expect(successSpy).toHaveBeenCalledWith('显示名已更新')
  })

  it('显示名必填/长度校验与后端字段错误均不修改本地用户', async () => {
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

    mocks.updateMyProfile.mockRejectedValueOnce(
      new ApiError(422, 'VALIDATION_ERROR', '请求参数校验失败', [
        { field: 'displayName', message: '显示名已被占用' },
      ]),
    )
    await nameInput.setValue('超长名称')
    await buttonByText(wrapper, '保存显示名')!.trigger('click')
    await waitForFormError()
    expect(wrapper.text()).toContain('显示名已被占用')
    expect(auth.user?.displayName).toBe('学生甲')
  })

  it('密码必填、8~72 位长度与两次输入一致校验失败时不请求接口', async () => {
    const { wrapper } = mountPage({ ...student }, 'security')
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

  it('密码强度实时更新，未满足全部规则时给出校验错误且不提交', async () => {
    const { wrapper } = mountPage({ ...student }, 'security')
    await flushPromises()
    await fillPasswords(wrapper, {
      current: 'OldPass!123',
      next: 'abcdefgh',
      confirm: 'abcdefgh',
    })

    expect(wrapper.find('.password-strength__label').text()).toBe('中')
    expect(wrapper.findAll('.password-rule.is-met')).toHaveLength(2)
    await buttonByText(wrapper, '修改密码')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('密码强度不足，请满足上方全部规则后再提交')
    expect(mocks.changeMyPassword).not.toHaveBeenCalled()

    await fillPasswords(wrapper, { next: 'NewPass!456', confirm: 'NewPass!456' })
    expect(wrapper.find('.password-strength__label').text()).toBe('强')
    expect(wrapper.findAll('.password-rule.is-met')).toHaveLength(3)
  })

  it('当前密码错误时展示后端 422 INVALID_CURRENT_PASSWORD 错误', async () => {
    mocks.changeMyPassword.mockRejectedValueOnce(
      new ApiError(422, 'INVALID_CURRENT_PASSWORD', '当前密码不正确', [
        { field: 'currentPassword', message: '当前密码不正确' },
      ]),
    )
    const { wrapper } = mountPage({ ...student }, 'security')
    await flushPromises()
    await fillPasswords(wrapper, {
      current: 'WrongPass!999',
      next: 'NewPass!456',
      confirm: 'NewPass!456',
    })
    await buttonByText(wrapper, '修改密码')!.trigger('click')
    await waitForFormError()

    expect(wrapper.text()).toContain('当前密码不正确')
    expect(mocks.changeMyPassword).toHaveBeenCalledTimes(1)
    expect(mocks.logoutApi).not.toHaveBeenCalled()
    expect(mocks.replace).not.toHaveBeenCalled()
  })

  it('改密遇到 403 或网络错误时展示清楚提示且不登出', async () => {
    const { wrapper } = mountPage({ ...student }, 'security')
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
    const { wrapper, auth } = mountPage({ ...student }, 'security')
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

  it('退出登录复用顶栏确认文案，取消不退出、确认后回登录页', async () => {
    const { wrapper, auth } = mountPage()
    await flushPromises()

    confirmSpy.mockRejectedValueOnce('cancel' as never)
    await wrapper.find('.identity-logout').trigger('click')
    await flushPromises()
    expect(mocks.logoutApi).not.toHaveBeenCalled()
    expect(auth.user?.displayName).toBe('学生甲')

    await wrapper.find('.identity-logout').trigger('click')
    await flushPromises()
    expect(confirmSpy).toHaveBeenCalledWith(
      '退出后需重新登录才能继续查看成绩与教学数据。',
      '退出登录',
      { confirmButtonText: '退出登录', cancelButtonText: '继续使用', confirmButtonType: 'danger' },
    )
    expect(mocks.logoutApi).toHaveBeenCalledTimes(1)
    expect(successSpy).toHaveBeenCalledWith('已安全退出')
    expect(auth.user).toBeNull()
    expect(mocks.replace).toHaveBeenCalledWith({ name: 'login' })
  })

  it('通知摘要显示未读数与最近 5 条，点击通知标记已读并跳转链接', async () => {
    mocks.getUnreadCount
      .mockResolvedValueOnce({ unreadCount: 2 })
      .mockResolvedValueOnce({ unreadCount: 1 })
    mocks.listNotifications.mockResolvedValue({
      items: [notificationUnread, notificationRead],
      unreadCount: 2,
      total: 2,
    })
    const { wrapper } = mountPage({ ...student }, 'notifications')
    await flushPromises()

    expect(mocks.getUnreadCount).toHaveBeenCalledTimes(1)
    expect(mocks.listNotifications).toHaveBeenCalledWith(5)
    expect(wrapper.find('.notification-summary__value').text()).toBe('2')
    expect(wrapper.findAll('.notification-item')).toHaveLength(2)
    expect(wrapper.text()).toContain('系统通知')
    expect(wrapper.text()).toContain('系统公告')
    expect(wrapper.findAll('.notification-item.is-unread')).toHaveLength(1)
    expect(wrapper.find('.notification-item__dot.is-visible').exists()).toBe(true)

    await wrapper.findAll('.notification-item')[0].trigger('click')
    await flushPromises()
    expect(mocks.markNotificationRead).toHaveBeenCalledWith(1)
    expect(mocks.getUnreadCount).toHaveBeenCalledTimes(2)
    expect(mocks.push).toHaveBeenCalledWith('/notifications')
    expect(wrapper.find('.notification-summary__value').text()).toBe('1')
    expect(wrapper.findAll('.notification-item.is-unread')).toHaveLength(0)
  })

  it('通知加载失败只影响通知卡片并支持重试', async () => {
    mocks.listNotifications.mockRejectedValueOnce(new Error('通知服务不可用'))
    const { wrapper } = mountPage({ ...student }, 'notifications')
    await flushPromises()

    expect(wrapper.find('.account-inline-state--error').text()).toContain('通知服务不可用')
    expect(wrapper.text()).toContain('通知偏好')
    expect(wrapper.text()).toContain('外观')

    mocks.listNotifications.mockResolvedValueOnce({
      items: [notificationUnread],
      unreadCount: 1,
      total: 1,
    })
    await wrapper.find('.account-inline-state--error button').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.notification-item')).toHaveLength(1)
  })

  it('通知偏好按钮打开现有通知偏好弹窗', async () => {
    const { wrapper } = mountPage({ ...student }, 'notifications')
    await flushPromises()

    const prefsButton = wrapper
      .findAll('button')
      .find((button) => button.text().trim() === '通知偏好')
    expect(prefsButton).toBeTruthy()
    await prefsButton!.trigger('click')
    await flushPromises()

    const dialog = wrapper.findComponent(NotificationPreferencesDialog)
    expect(dialog.props('modelValue')).toBe(true)
    expect(mocks.getNotificationPreferences).toHaveBeenCalled()
  })

  it('外观三选一即时切换并持久化，和 useTheme 共享状态', async () => {
    const { wrapper } = mountPage({ ...student }, 'notifications')
    await flushPromises()

    expect(wrapper.find('.appearance-option.is-active').text()).toContain('跟随系统')
    const dark = wrapper.findAll('.appearance-option').find((option) => option.text().includes('深色'))!
    await dark.trigger('click')
    await nextTick()
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(window.localStorage.getItem('hc.theme')).toBe('dark')
    expect(wrapper.find('.appearance-option.is-active').text()).toContain('深色')
    expect(wrapper.text()).toContain('当前：深色')

    const systemOption = wrapper
      .findAll('.appearance-option')
      .find((option) => option.text().includes('跟随系统'))!
    await systemOption.trigger('click')
    await nextTick()
    expect(window.localStorage.getItem('hc.theme')).toBe('system')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })

  it('学生我的数据展示实际指标与角色快捷入口', async () => {
    mocks.fetchDashboard.mockResolvedValue({
      role: 'STUDENT',
      metrics: { publishedTests: 2, openBatches: 1, pendingExemptions: 0, ignored: 9 },
    })
    const { wrapper } = mountPage({ ...student }, 'data')
    await flushPromises()

    expect(mocks.fetchDashboard).toHaveBeenCalledTimes(1)
    expect(wrapper.findAll('.account-metric')).toHaveLength(3)
    expect(wrapper.text()).toContain('已发布体测')
    expect(wrapper.text()).not.toContain('ignored')

    const shortcuts = wrapper.findAll('.shortcut')
    expect(shortcuts).toHaveLength(7)
    expect(shortcuts.map((item) => item.text())).toEqual(
      expect.arrayContaining([
        expect.stringContaining('我的体质档案'),
        expect.stringContaining('授权设置'),
      ]),
    )
    expect(shortcuts.map((item) => item.text()).some((text) => text.includes('系统治理台'))).toBe(false)
    await shortcuts[0].trigger('click')
    expect(mocks.push).toHaveBeenCalledWith('/student')
  })

  it.each([
    {
      label: '教师',
      user: teacher,
      metrics: { classes: 2, students: 30, scoredTests: 1, pendingExemptions: 0 },
      expected: '学生成绩登记',
      absent: '我的体质档案',
    },
    {
      label: '管理员',
      user: admin,
      metrics: { users: 10, classes: 2, tests: 5, enabledRuleSets: 1 },
      expected: '系统治理台',
      absent: '学生成绩登记',
    },
  ])('$label 我的数据展示对应快捷入口', async ({ user, metrics, expected, absent }) => {
    mocks.fetchDashboard.mockResolvedValue({ role: user.role, metrics })
    const { wrapper } = mountPage({ ...user }, 'data')
    await flushPromises()

    expect(wrapper.findAll('.account-metric')).toHaveLength(4)
    const shortcutTexts = wrapper.findAll('.shortcut').map((item) => item.text())
    expect(shortcutTexts.some((text) => text.includes(expected))).toBe(true)
    expect(shortcutTexts.some((text) => text.includes(absent))).toBe(false)
  })

  it('概览加载失败时保留快捷入口并可重试', async () => {
    mocks.fetchDashboard.mockRejectedValueOnce(new Error('概览服务不可用'))
    const { wrapper } = mountPage({ ...student }, 'data')
    await flushPromises()

    expect(wrapper.text()).toContain('概览服务不可用')
    expect(wrapper.findAll('.shortcut').length).toBeGreaterThan(0)
    mocks.fetchDashboard.mockResolvedValueOnce({
      role: 'STUDENT',
      metrics: { publishedTests: 1, openBatches: 0, pendingExemptions: 0 },
    })
    await wrapper.find('.account-inline-state--error button').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.account-metric')).toHaveLength(3)
  })

  it('学生隐私页展示授权摘要并可前往管理授权', async () => {
    mocks.listConsents.mockResolvedValue([
      {
        purpose: 'PROFILE',
        label: '体质画像',
        description: '用于生成本人体质画像说明',
        status: 'ACTIVE',
        statusLabel: '已开启',
        version: 'v1',
        grantedAt: null,
        withdrawnAt: null,
      },
      {
        purpose: 'TRAINING',
        label: '训练计划',
        description: '用于生成个性化训练计划',
        status: 'WITHDRAWN',
        statusLabel: '已撤回',
        version: 'v1',
        grantedAt: null,
        withdrawnAt: null,
      },
    ])
    const { wrapper } = mountPage({ ...student }, 'privacy')
    await flushPromises()

    expect(mocks.listConsents).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.account-consent-card').exists()).toBe(true)
    expect(wrapper.text()).toContain('体质画像')
    expect(wrapper.text()).toContain('已开启')
    expect(wrapper.find('.consent-status.is-active').exists()).toBe(true)
    await buttonByText(wrapper, '管理授权')!.trigger('click')
    expect(mocks.push).toHaveBeenCalledWith('/student/growth/consents')
  })

  it.each([teacher, admin])('$role 不展示学生授权且不调用授权接口', async (user) => {
    const { wrapper } = mountPage({ ...user }, 'privacy')
    await flushPromises()
    expect(wrapper.find('.account-consent-card').exists()).toBe(false)
    expect(mocks.listConsents).not.toHaveBeenCalled()
  })

  it('学生授权加载失败时说明原因并保留管理授权入口', async () => {
    mocks.listConsents.mockRejectedValueOnce(new Error('授权服务不可用'))
    const { wrapper } = mountPage({ ...student }, 'privacy')
    await flushPromises()

    expect(wrapper.find('.account-consent-card').text()).toContain('授权服务不可用')
    expect(buttonByText(wrapper, '管理授权')).toBeTruthy()
  })

  it('隐私说明、常见问题和关于系统齐全，FAQ 默认收起', async () => {
    const { wrapper } = mountPage({ ...student }, 'privacy')
    await flushPromises()
    const text = wrapper.text()

    expect(text).toContain('数据使用与隐私说明')
    expect(text).toContain('账号与体测数据用于教学、评分、复核与体质评价')
    expect(text).toContain('定位仅用于当次附近运动场所查询，不保存实时位置')
    expect(text).toContain('FitInsight 体质健康测试系统')
    expect(text).toContain('v1.0.0')
    expect(text).toContain('Spring Boot + Vue 3')
    expect(text).toContain('DEMO_2024 仅用于模拟演示')
    expect(text).toContain('请联系任课教师、院系教务或系统管理员')
    expect(text).toContain('由系统管理员核验身份后重置密码')
    expect(text).toContain('首次登录后须先修改密码')
    expect(text).not.toContain('暂未开放后台自助重置密码入口')
    expect(text).not.toContain('请联系管理员或院系教务重置')
    expect(wrapper.findAll('a[href^="http"]')).toHaveLength(0)
    const details = wrapper.findAll('details')
    expect(details).toHaveLength(6)
    expect(details.every((detail) => detail.attributes('open') === undefined)).toBe(true)
    expect(text).not.toContain('上传头像')
    expect(text).not.toContain('绑定手机')
    expect(text).not.toContain('意见反馈')
  })

  it('无本地用户时展示空态并可前往登录，不发起页面数据请求', async () => {
    const { wrapper } = mountPage(null)
    await flushPromises()

    expect(wrapper.text()).toContain('未登录或账号不可用')
    expect(wrapper.find('[role="tablist"]').exists()).toBe(false)
    expect(mocks.getUnreadCount).not.toHaveBeenCalled()
    expect(mocks.listNotifications).not.toHaveBeenCalled()
    expect(mocks.fetchDashboard).not.toHaveBeenCalled()
    expect(mocks.listConsents).not.toHaveBeenCalled()
    await buttonByText(wrapper, '前往登录')!.trigger('click')
    await flushPromises()
    expect(mocks.replace).toHaveBeenCalledWith({ name: 'login' })
  })
})
