import { flushPromises, shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppLayout from '@/layouts/AppLayout.vue'
import { useAuthStore } from '@/stores/auth'

const mocks = vi.hoisted(() => ({
  getUnreadCount: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
  route: { fullPath: '/notifications', path: '/notifications', meta: { title: '通知中心', eyebrow: '站内消息' } },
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

describe('AppLayout 通知未读刷新', () => {
  let visibilityState: DocumentVisibilityState

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    visibilityState = 'visible'
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibilityState,
    })
    window.requestAnimationFrame = vi.fn(() => 1) as unknown as typeof window.requestAnimationFrame
    window.cancelAnimationFrame = vi.fn()
    mocks.getUnreadCount.mockReset().mockResolvedValue({ unreadCount: 3 })
    mocks.replace.mockReset().mockResolvedValue(undefined)
    mocks.push.mockReset().mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    delete (document as unknown as { visibilityState?: DocumentVisibilityState }).visibilityState
  })

  it('可见时每 60s 刷新；隐藏暂停；回到可见立即刷新；退出登录与卸载后停止', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const auth = useAuthStore()
    auth.user = { id: 4, login: 'student_a', displayName: '学生甲', role: 'STUDENT' }
    auth.initialized = true

    const wrapper = shallowMount(AppLayout, {
      global: {
        plugins: [pinia],
        stubs: {
          RouterView: true,
          RouterLink: true,
          'el-icon': true,
          'el-button': true,
          'el-tooltip': true,
        },
      },
    })
    await flushPromises()
    expect(mocks.getUnreadCount).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(60_000)
    await flushPromises()
    expect(mocks.getUnreadCount).toHaveBeenCalledTimes(2)

    visibilityState = 'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
    await nextTick()
    await vi.advanceTimersByTimeAsync(60_000)
    await flushPromises()
    expect(mocks.getUnreadCount).toHaveBeenCalledTimes(2)

    visibilityState = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(mocks.getUnreadCount).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(60_000)
    await flushPromises()
    expect(mocks.getUnreadCount).toHaveBeenCalledTimes(4)

    auth.user = null
    await nextTick()
    await vi.advanceTimersByTimeAsync(60_000)
    await flushPromises()
    expect(mocks.getUnreadCount).toHaveBeenCalledTimes(4)

    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(60_000)
    await flushPromises()
    expect(mocks.getUnreadCount).toHaveBeenCalledTimes(4)
  })

  it('强制首次改密时不拉未读、不建立 SSE，并隐藏通知铃铛', async () => {
    class FakeEventSource {
      static instances: FakeEventSource[] = []
      constructor(public url: string) {
        FakeEventSource.instances.push(this)
      }
      addEventListener() {}
      close() {}
    }
    vi.stubGlobal('EventSource', FakeEventSource)
    const pinia = createPinia()
    setActivePinia(pinia)
    const auth = useAuthStore()
    auth.user = {
      id: 4,
      login: 'student_a',
      displayName: '学生甲',
      role: 'STUDENT',
      mustChangePassword: true,
    }
    auth.initialized = true

    const wrapper = shallowMount(AppLayout, {
      global: {
        plugins: [pinia],
        stubs: {
          RouterView: true,
          RouterLink: true,
          'el-icon': true,
          'el-button': true,
          'el-tooltip': true,
        },
      },
    })
    await flushPromises()
    expect(mocks.getUnreadCount).not.toHaveBeenCalled()
    expect(FakeEventSource.instances).toHaveLength(0)
    expect(wrapper.find('button.topbar__bell').exists()).toBe(false)
    wrapper.unmount()
  })

  it('SSE 推送未读数；退出登录与卸载后关闭连接', async () => {
    class FakeEventSource {
      static instances: FakeEventSource[] = []
      url: string
      closed = false
      onerror: ((event: Event) => void) | null = null
      private listeners = new Map<string, Array<(event: Event) => void>>()

      constructor(url: string) {
        this.url = url
        FakeEventSource.instances.push(this)
      }

      addEventListener(type: string, listener: (event: Event) => void) {
        const list = this.listeners.get(type) ?? []
        list.push(listener)
        this.listeners.set(type, list)
      }

      close() {
        this.closed = true
      }

      emitUnread(unreadCount: number) {
        const event = { data: JSON.stringify({ unreadCount }) } as MessageEvent
        for (const listener of this.listeners.get('unread') ?? []) listener(event as unknown as Event)
      }
    }
    vi.stubGlobal('EventSource', FakeEventSource)
    const pinia = createPinia()
    setActivePinia(pinia)
    const auth = useAuthStore()
    auth.user = { id: 4, login: 'student_a', displayName: '学生甲', role: 'STUDENT' }
    auth.initialized = true

    const wrapper = shallowMount(AppLayout, {
      global: {
        plugins: [pinia],
        stubs: {
          RouterView: true,
          RouterLink: true,
          'el-icon': true,
          'el-button': true,
          'el-tooltip': true,
        },
      },
    })
    await flushPromises()
    const stream = FakeEventSource.instances[0]
    expect(stream.url).toBe('/api/v1/notifications/stream')
    stream.emitUnread(9)
    await nextTick()
    expect(wrapper.find('button.topbar__bell').attributes('aria-label')).toContain('9 条未读')

    auth.user = null
    await nextTick()
    expect(stream.closed).toBe(true)

    wrapper.unmount()
    expect(stream.closed).toBe(true)
  })
})
