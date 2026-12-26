import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import NotificationCenter from '@/views/NotificationCenter.vue'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  listNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push }),
}))

vi.mock('@/api/notification', () => ({
  listNotifications: mocks.listNotifications,
  markNotificationRead: mocks.markNotificationRead,
  markAllNotificationsRead: mocks.markAllNotificationsRead,
  NOTIFICATION_TYPE_LABELS: {
    REPORT_PUBLISHED: '成绩发布',
    EXEMPTION_REVIEWED: '免测审核',
    MAKEUP_CREATED: '补测安排',
    SYSTEM: '系统通知',
  },
}))

function item(overrides: Record<string, unknown>) {
  return {
    id: 1,
    type: 'REPORT_PUBLISHED',
    title: '体测成绩已发布',
    content: '批次「2026 春季体测」修订 1 的成绩已发布。',
    link: '/student/history',
    read: false,
    readAt: null,
    createdAt: '2026-12-27T00:50:00',
    ...overrides,
  }
}

async function mountCenter() {
  const wrapper = mount(NotificationCenter, { global: { plugins: [ElementPlus] } })
  await flushPromises()
  return wrapper
}

describe('通知中心（EXAM-04 站内）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.listNotifications.mockResolvedValue({
      items: [
        item({ id: 1, read: false }),
        item({ id: 2, type: 'EXEMPTION_REVIEWED', title: '免测申请已通过', link: null, read: true }),
      ],
      unreadCount: 1,
      total: 2,
    })
    mocks.markNotificationRead.mockResolvedValue(item({ id: 1, read: true }))
    mocks.markAllNotificationsRead.mockResolvedValue({ marked: 1 })
  })

  it('渲染通知列表、类型标签与未读数；未读条目带前往入口', async () => {
    const wrapper = await mountCenter()
    const text = wrapper.text()
    expect(text).toContain('体测成绩已发布')
    expect(text).toContain('免测申请已通过')
    expect(text).toContain('成绩发布')
    expect(text).toContain('未读 1')
    expect(text).toContain('前往查看')
  })

  it('点击未读条目标记已读并跳转链接；已读且无链接条目仅展示', async () => {
    const wrapper = await mountCenter()
    const buttons = wrapper.findAll('button.notice')
    expect(buttons).toHaveLength(2)
    await buttons[0].trigger('click')
    await flushPromises()
    expect(mocks.markNotificationRead).toHaveBeenCalledWith(1)
    expect(mocks.push).toHaveBeenCalledWith('/student/history')

    mocks.push.mockClear()
    mocks.markNotificationRead.mockClear()
    await buttons[1].trigger('click')
    await flushPromises()
    expect(mocks.markNotificationRead).not.toHaveBeenCalled()
    expect(mocks.push).not.toHaveBeenCalled()
  })

  it('全部已读调用接口并清零未读计数', async () => {
    const wrapper = await mountCenter()
    const markAllButton = wrapper.find('.mark-all')
    expect((markAllButton.element as HTMLButtonElement).disabled).toBe(false)
    await markAllButton.trigger('click')
    await flushPromises()
    expect(mocks.markAllNotificationsRead).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('未读 0')
  })

  it('空态与错误态分别展示，错误态支持重试', async () => {
    mocks.listNotifications.mockResolvedValueOnce({ items: [], unreadCount: 0, total: 0 })
    const emptyWrapper = await mountCenter()
    expect(emptyWrapper.text()).toContain('暂无通知')

    mocks.listNotifications.mockRejectedValueOnce(new Error('网络不可用'))
    const errorWrapper = mount(NotificationCenter, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    expect(errorWrapper.text()).toContain('通知加载失败')
    expect(errorWrapper.text()).toContain('网络不可用')
  })
})
