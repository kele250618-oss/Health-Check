import { flushPromises, shallowMount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { ElMessage } from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppLayout from '@/layouts/AppLayout.vue'
import { useAuthStore } from '@/stores/auth'
import type { AssistantStatusView } from '@/api/assistant'

const mocks = vi.hoisted(() => ({
  getUnreadCount: vi.fn(),
  fetchAssistantStatus: vi.fn(),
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
    fetchAssistantStatus: mocks.fetchAssistantStatus,
  }
})

const wrappers: VueWrapper[] = []

function mountLayout(role: 'STUDENT' | 'ADMIN' = 'STUDENT') {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  auth.user = { id: 4, login: role === 'STUDENT' ? 'student_a' : 'admin', displayName: '测试用户', role }
  auth.initialized = true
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
  })
  wrappers.push(wrapper)
  return wrapper
}

function assistantStub(wrapper: VueWrapper) {
  return wrapper.findComponent({ name: 'XiaoXiAssistant' })
}

describe('AppLayout 小析助手可用性入口', () => {
  let infoSpy: unknown

  beforeEach(() => {
    vi.clearAllMocks()
    window.requestAnimationFrame = vi.fn(() => 1) as unknown as typeof window.requestAnimationFrame
    window.cancelAnimationFrame = vi.fn()
    mocks.getUnreadCount.mockResolvedValue({ unreadCount: 0 })
    mocks.replace.mockResolvedValue(undefined)
    mocks.push.mockResolvedValue(undefined)
    infoSpy = vi.spyOn(ElMessage, 'info').mockImplementation(() => ({ close: () => {} }) as never)
  })

  afterEach(() => {
    wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
    vi.restoreAllMocks()
  })

  it('status 加载完成且 enabled=true 时才渲染小析入口', async () => {
    let resolveStatus!: (value: AssistantStatusView) => void
    mocks.fetchAssistantStatus.mockReturnValue(
      new Promise<AssistantStatusView>((resolve) => {
        resolveStatus = resolve
      }),
    )
    const wrapper = mountLayout()
    await flushPromises()
    expect(mocks.fetchAssistantStatus).toHaveBeenCalledTimes(1)
    expect(assistantStub(wrapper).exists()).toBe(false)

    resolveStatus({
      enabled: true,
      aiEnabled: true,
      modelMode: 'GLOBAL',
      modelLabel: '智谱 · glm-4-flash',
      reason: null,
    })
    await flushPromises()
    expect(assistantStub(wrapper).exists()).toBe(true)
  })

  it('管理员停用后不渲染小析入口；请求失败时静默降级不渲染', async () => {
    mocks.fetchAssistantStatus.mockResolvedValueOnce({
      enabled: false,
      aiEnabled: true,
      modelMode: 'GLOBAL',
      modelLabel: null,
      reason: '小析助手已被管理员停用',
    })
    let wrapper = mountLayout()
    await flushPromises()
    expect(assistantStub(wrapper).exists()).toBe(false)
    wrapper.unmount()

    mocks.fetchAssistantStatus.mockRejectedValueOnce(new Error('network down'))
    wrapper = mountLayout()
    await flushPromises()
    expect(assistantStub(wrapper).exists()).toBe(false)
  })

  it('收到 assistant-disabled 事件后隐藏入口并轻提示一次', async () => {
    mocks.fetchAssistantStatus.mockResolvedValue({
      enabled: true,
      aiEnabled: true,
      modelMode: 'GLOBAL',
      modelLabel: '智谱 · glm-4-flash',
      reason: null,
    })
    const wrapper = mountLayout()
    await flushPromises()
    const stub = assistantStub(wrapper)
    expect(stub.exists()).toBe(true)

    stub.vm.$emit('assistant-disabled')
    await flushPromises()
    expect(assistantStub(wrapper).exists()).toBe(false)
    expect(infoSpy).toHaveBeenCalledWith('小析助手已被管理员停用')
  })

  it('非学生角色不请求小析状态接口', async () => {
    const wrapper = mountLayout('ADMIN')
    await flushPromises()
    expect(mocks.fetchAssistantStatus).not.toHaveBeenCalled()
    expect(assistantStub(wrapper).exists()).toBe(false)
  })
})