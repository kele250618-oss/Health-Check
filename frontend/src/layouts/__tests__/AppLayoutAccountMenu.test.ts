import { flushPromises, shallowMount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { ElMessage, ElMessageBox } from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { nextTick } from 'vue'
import NotificationPanel from '@/components/NotificationPanel.vue'
import AppLayout from '@/layouts/AppLayout.vue'
import { useAuthStore } from '@/stores/auth'

const mocks = vi.hoisted(() => ({
  getUnreadCount: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
  route: { fullPath: '/student', path: '/student', meta: { title: '我的体质档案', eyebrow: '学生端' } },
}))

vi.mock('vue-router', () => ({
  useRoute: () => mocks.route,
  useRouter: () => ({ replace: mocks.replace, push: mocks.push }),
}))

vi.mock('@/api/notification', () => ({
  getUnreadCount: mocks.getUnreadCount,
  listNotifications: vi.fn(),
  queryNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markNotificationUnread: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  NOTIFICATION_TYPE_LABELS: {},
}))

vi.mock('@/api/assistant', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/assistant')>()
  return {
    ...actual,
    fetchAssistantStatus: vi.fn().mockResolvedValue({
      enabled: false,
      aiEnabled: true,
      modelMode: 'GLOBAL',
      modelLabel: null,
      reason: '测试默认隐藏',
    }),
  }
})

const student = { id: 4, login: 'student_a', displayName: '学生甲', role: 'STUDENT' as const }
const wrappers: VueWrapper[] = []
let confirmSpy: MockInstance<typeof ElMessageBox.confirm>
let successSpy: MockInstance<typeof ElMessage.success>

function mountLayout() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  auth.user = { ...student }
  auth.initialized = true
  const logoutSpy = vi.spyOn(auth, 'logout').mockResolvedValue(undefined)
  const wrapper = shallowMount(AppLayout, {
    global: {
      plugins: [pinia],
      stubs: {
        RouterView: true,
        RouterLink: true,
        'el-icon': true,
        'el-tooltip': true,
      },
    },
    attachTo: document.body,
  })
  wrappers.push(wrapper)
  return { wrapper, auth, logoutSpy }
}

async function openMenu(wrapper: VueWrapper) {
  await wrapper.find('.topbar__account-trigger').trigger('click')
  await nextTick()
}

function menuItems(wrapper: VueWrapper) {
  return wrapper.findAll('[role="menuitem"]')
}

describe('AppLayout 账户菜单、切换账号与退出登录', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    })
    window.requestAnimationFrame = vi.fn(() => 1) as unknown as typeof window.requestAnimationFrame
    window.cancelAnimationFrame = vi.fn()
    mocks.getUnreadCount.mockReset().mockResolvedValue({ unreadCount: 3 })
    mocks.replace.mockReset().mockResolvedValue(undefined)
    mocks.push.mockReset().mockResolvedValue(undefined)
    confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    successSpy = vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => {} }) as never)
  })

  afterEach(() => {
    wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
    document.body.innerHTML = ''
    vi.useRealTimers()
    vi.restoreAllMocks()
    delete (document as unknown as { visibilityState?: DocumentVisibilityState }).visibilityState
  })

  it('点击触发器展开菜单，依次展示个人中心、切换账号和危险色退出登录项', async () => {
    const { wrapper } = mountLayout()
    await flushPromises()
    const trigger = wrapper.find('.topbar__account-trigger')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('#account-menu').exists()).toBe(false)
    expect(trigger.text()).toContain('学生甲')
    expect(trigger.text()).toContain('student_a')

    await openMenu(wrapper)
    expect(trigger.attributes('aria-expanded')).toBe('true')
    const items = menuItems(wrapper)
    expect(items).toHaveLength(3)
    expect(items.map((item) => item.text().replace(/\s+/g, ''))).toEqual([
      '个人中心',
      '切换账号',
      '退出登录',
    ])
    expect(wrapper.find('.account-menu__divider').exists()).toBe(true)
    expect(wrapper.find('.topbar__logout').classes()).toContain('account-menu__item--danger')
  })

  it('点击个人中心关闭菜单并跳转 /account', async () => {
    const { wrapper } = mountLayout()
    await flushPromises()
    await openMenu(wrapper)
    await menuItems(wrapper)[0].trigger('click')
    await flushPromises()

    expect(mocks.push).toHaveBeenCalledWith('/account')
    expect(wrapper.find('#account-menu').exists()).toBe(false)
    expect(wrapper.find('.topbar__account-trigger').attributes('aria-expanded')).toBe('false')
  })

  it('切换账号确认后只调用一次 auth.logout，清理通知并跳到 /login?switched=1', async () => {
    const { wrapper, logoutSpy } = mountLayout()
    await flushPromises()
    expect(mocks.getUnreadCount).toHaveBeenCalledTimes(1)
    await wrapper.find('.topbar__bell').trigger('click')
    await nextTick()
    const panel = wrapper.findComponent(NotificationPanel)
    expect(panel.props('visible')).toBe(true)
    expect(panel.props('unreadCount')).toBe(3)
    expect(wrapper.find('.topbar__bell-dot').exists()).toBe(true)

    await openMenu(wrapper)
    await menuItems(wrapper)[1].trigger('click')
    await flushPromises()
    await nextTick()

    expect(confirmSpy).toHaveBeenCalledWith(
      '切换账号会退出当前账号并返回登录页，请重新登录其他账号。未保存的修改将丢失。',
      '切换账号',
      { confirmButtonText: '切换账号', cancelButtonText: '取消', confirmButtonType: 'primary' },
    )
    expect(logoutSpy).toHaveBeenCalledTimes(1)
    expect(mocks.replace).toHaveBeenCalledWith({ name: 'login', query: { switched: '1' } })
    expect(wrapper.find('#account-menu').exists()).toBe(false)
    expect(panel.props('visible')).toBe(false)
    expect(panel.props('unreadCount')).toBe(0)
    expect(wrapper.find('.topbar__bell-dot').exists()).toBe(false)

    await vi.advanceTimersByTimeAsync(60_000)
    await flushPromises()
    expect(mocks.getUnreadCount).toHaveBeenCalledTimes(1)
  })

  it('退出登录确认后提示并跳转 /login，同时清理通知、未读与轮询', async () => {
    const { wrapper, logoutSpy } = mountLayout()
    await flushPromises()
    await wrapper.find('.topbar__bell').trigger('click')
    await nextTick()
    const panel = wrapper.findComponent(NotificationPanel)

    await openMenu(wrapper)
    await wrapper.find('.topbar__logout').trigger('click')
    await flushPromises()
    await nextTick()

    expect(confirmSpy).toHaveBeenCalledWith(
      '退出后需重新登录才能继续查看成绩与教学数据。',
      '退出登录',
      { confirmButtonText: '退出登录', cancelButtonText: '继续使用', confirmButtonType: 'danger' },
    )
    expect(logoutSpy).toHaveBeenCalledTimes(1)
    expect(successSpy).toHaveBeenCalledWith('已安全退出')
    expect(mocks.replace).toHaveBeenCalledWith({ name: 'login' })
    expect(wrapper.find('#account-menu').exists()).toBe(false)
    expect(panel.props('visible')).toBe(false)
    expect(panel.props('unreadCount')).toBe(0)
    expect(wrapper.find('.topbar__bell-dot').exists()).toBe(false)

    await vi.advanceTimersByTimeAsync(60_000)
    await flushPromises()
    expect(mocks.getUnreadCount).toHaveBeenCalledTimes(1)
  })

  it('退出接口失败时仍回到登录页', async () => {
    const { wrapper, logoutSpy } = mountLayout()
    await flushPromises()
    logoutSpy.mockRejectedValueOnce(new Error('network down'))

    await openMenu(wrapper)
    await wrapper.find('.topbar__logout').trigger('click')
    await flushPromises()
    await nextTick()

    expect(logoutSpy).toHaveBeenCalledTimes(1)
    expect(mocks.replace).toHaveBeenCalledWith({ name: 'login' })
  })

  it('确认框未决时处于 busy：菜单项禁用并显示 loading，不重复弹确认框', async () => {
    const { wrapper, logoutSpy } = mountLayout()
    await flushPromises()
    let releaseConfirm: (() => void) | undefined
    confirmSpy.mockImplementation(
      () =>
        new Promise((resolve) => {
          releaseConfirm = () => resolve('confirm' as never)
        }),
    )

    await openMenu(wrapper)
    await menuItems(wrapper)[1].trigger('click')
    await nextTick()
    expect(wrapper.find('#account-menu').exists()).toBe(false)

    await openMenu(wrapper)
    const items = menuItems(wrapper)
    expect(items.every((item) => item.attributes('disabled') !== undefined)).toBe(true)
    expect(wrapper.find('.account-menu__spinner').exists()).toBe(true)
    await items[1].trigger('click')
    expect(confirmSpy).toHaveBeenCalledTimes(1)

    releaseConfirm?.()
    await flushPromises()
    await nextTick()

    expect(logoutSpy).toHaveBeenCalledTimes(1)
    expect(mocks.replace).toHaveBeenCalledWith({ name: 'login', query: { switched: '1' } })
  })

  it('取消切换确认不会退出，pending 清除后可再次打开菜单', async () => {
    const { wrapper, logoutSpy } = mountLayout()
    await flushPromises()
    confirmSpy.mockRejectedValueOnce('cancel' as never)

    await openMenu(wrapper)
    await menuItems(wrapper)[1].trigger('click')
    await flushPromises()
    await nextTick()

    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(logoutSpy).not.toHaveBeenCalled()
    expect(mocks.replace).not.toHaveBeenCalled()
    expect(wrapper.find('#account-menu').exists()).toBe(false)

    await openMenu(wrapper)
    expect(menuItems(wrapper).every((item) => item.attributes('disabled') === undefined)).toBe(true)
  })

  it('点击外部区域或按 Esc 可关闭菜单，Esc 将焦点还给触发器', async () => {
    const { wrapper } = mountLayout()
    await flushPromises()
    const trigger = wrapper.find('.topbar__account-trigger')

    await openMenu(wrapper)
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await nextTick()
    expect(wrapper.find('#account-menu').exists()).toBe(false)

    await openMenu(wrapper)
    await nextTick()
    await wrapper.find('#account-menu').trigger('keydown', { key: 'Escape' })
    await nextTick()
    expect(wrapper.find('#account-menu').exists()).toBe(false)
    expect(document.activeElement).toBe(trigger.element)
  })

  it('支持键盘展开并用方向键在菜单项间移动', async () => {
    const { wrapper } = mountLayout()
    await flushPromises()
    const trigger = wrapper.find('.topbar__account-trigger')

    await trigger.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    await nextTick()
    const items = menuItems(wrapper)
    expect(items).toHaveLength(3)
    expect(document.activeElement).toBe(items[0].element)

    await wrapper.find('#account-menu').trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(items[1].element)
  })
})
