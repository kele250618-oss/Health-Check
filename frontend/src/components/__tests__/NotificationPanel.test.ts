import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ElementPlus, { ElMessage } from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import NotificationPanel from '@/components/NotificationPanel.vue'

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

function item(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    type: 'REPORT_PUBLISHED',
    title: '体测成绩已发布',
    content: '批次「2026 春季体测」修订 1 的成绩已发布。\n请到历史成绩中查看。',
    link: '/student/history',
    read: false,
    readAt: null,
    createdAt: '2026-12-24T18:29:22',
    ...overrides,
  }
}

const wrappers: VueWrapper[] = []

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
})

async function mountPanel(
  props: { visible: boolean; unreadCount: number } = { visible: true, unreadCount: 1 },
) {
  const wrapper = mount(NotificationPanel, {
    props,
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  })
  wrappers.push(wrapper)
  await flushPromises()
  return wrapper
}

function buttonByText(wrapper: VueWrapper, text: string) {
  return wrapper.findAll('button').find((button) => button.text().includes(text))
}

async function closeTopDialog(wrapper: VueWrapper) {
  const buttons = wrapper.findAll('button[aria-label="关闭公告"]')
  await buttons[buttons.length - 1].trigger('click')
  await flushPromises()
}

describe('公告中心弹层与公告详情（EXAM-04 交互升级）', () => {
  let successSpy: MockInstance<typeof ElMessage.success>
  let errorSpy: MockInstance<typeof ElMessage.error>

  beforeEach(() => {
    vi.clearAllMocks()
    successSpy = vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => {} }) as never)
    errorSpy = vi.spyOn(ElMessage, 'error').mockImplementation(() => ({ close: () => {} }) as never)
    mocks.push.mockResolvedValue(undefined)
    mocks.listNotifications.mockResolvedValue({
      items: [
        item({ id: 1, read: false }),
        item({
          id: 2,
          type: 'EXEMPTION_REVIEWED',
          title: '免测申请已通过',
          content: '您提交的免测申请已通过。',
          link: null,
          read: true,
          readAt: '2026-12-26T10:00:00',
        }),
      ],
      unreadCount: 1,
      total: 2,
    })
    mocks.markNotificationRead.mockImplementation(async (id: number) =>
      item({
        id,
        read: true,
        readAt: '2026-12-27T10:00:00',
        ...(id === 2
          ? { type: 'EXEMPTION_REVIEWED', title: '免测申请已通过', content: '您提交的免测申请已通过。', link: null }
          : {}),
      }),
    )
    mocks.markAllNotificationsRead.mockResolvedValue({ marked: 1 })
  })

  it('每次打开重新拉取 50 条公告，并展示未读/已读行与未读数', async () => {
    const wrapper = await mountPanel({ visible: false, unreadCount: 1 })
    expect(mocks.listNotifications).not.toHaveBeenCalled()

    await wrapper.setProps({ visible: true })
    await flushPromises()
    expect(mocks.listNotifications).toHaveBeenCalledTimes(1)
    expect(mocks.listNotifications).toHaveBeenCalledWith(50)
    expect(wrapper.find('.notice-head__sub').text()).toContain('1 未读')
    expect(wrapper.findAll('.notice-row')).toHaveLength(2)
    expect(wrapper.findAll('.notice-row--unread')).toHaveLength(1)
    expect(wrapper.text()).toContain('未读')
    expect(wrapper.text()).toContain('查看全部通知')

    await wrapper.setProps({ visible: false })
    mocks.listNotifications.mockResolvedValueOnce({
      items: [item({ id: 3, title: '新的公告', read: false })],
      unreadCount: 1,
      total: 1,
    })
    await wrapper.setProps({ visible: true })
    await flushPromises()
    expect(mocks.listNotifications).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('新的公告')
    expect(wrapper.text()).not.toContain('免测申请已通过')
  })

  it('点击未读行打开详情不自动标记已读，详情显示时间、正文与类型', async () => {
    const wrapper = await mountPanel()
    await wrapper.findAll('.notice-row')[0].trigger('click')
    await flushPromises()

    expect(mocks.markNotificationRead).not.toHaveBeenCalled()
    const detail = wrapper.find('.notice-detail')
    expect(detail.exists()).toBe(true)
    expect(detail.text()).toContain('体测成绩已发布')
    expect(detail.text()).toContain('批次「2026 春季体测」修订 1 的成绩已发布。')
    expect(detail.text()).toContain('请到历史成绩中查看。')
    expect(detail.text()).toContain('2026/12/24 18:29:22')
    expect(detail.text()).toContain('类型：成绩发布')
    expect(buttonByText(wrapper, '标记已读')).toBeDefined()
    expect(buttonByText(wrapper, '前往查看')).toBeUndefined()
  })

  it('标记已读后列表、详情和未读数同步，接口只调用一次', async () => {
    const wrapper = await mountPanel()
    await wrapper.findAll('.notice-row')[0].trigger('click')
    await flushPromises()

    const markButton = buttonByText(wrapper, '标记已读')
    expect(markButton).toBeDefined()
    await markButton!.trigger('click')
    await flushPromises()

    expect(mocks.markNotificationRead).toHaveBeenCalledTimes(1)
    expect(mocks.markNotificationRead).toHaveBeenCalledWith(1)
    expect(wrapper.find('.state-pill').text()).toBe('已读')
    expect(buttonByText(wrapper, '前往查看')).toBeDefined()
    expect(wrapper.findAll('.notice-row--unread')).toHaveLength(0)
    expect(buttonByText(wrapper, '标记已读')).toBeUndefined()
    const changes = wrapper.emitted('unread-change') || []
    expect(changes.at(-1)).toEqual([0])
  })

  it('全部已读成功后列表置已读、未读归零、按钮禁用并提示数量', async () => {
    const wrapper = await mountPanel()
    const markAllButton = buttonByText(wrapper, '全部已读')
    expect(markAllButton).toBeDefined()
    await markAllButton!.trigger('click')
    await flushPromises()

    expect(mocks.markAllNotificationsRead).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.notice-head__sub').text()).toContain('0 未读')
    expect(wrapper.findAll('.notice-row--unread')).toHaveLength(0)
    expect(successSpy).toHaveBeenCalledWith('已标记 1 条通知为已读')
    const disabledButton = buttonByText(wrapper, '全部已读')
    expect(disabledButton?.attributes('disabled')).toBeDefined()
    const changes = wrapper.emitted('unread-change') || []
    expect(changes.at(-1)).toEqual([0])
  })

  it('全部已读失败时保留未读状态并提示错误，可再次重试', async () => {
    mocks.markAllNotificationsRead.mockRejectedValueOnce(new Error('网络不可用'))
    const wrapper = await mountPanel()
    await buttonByText(wrapper, '全部已读')!.trigger('click')
    await flushPromises()

    expect(errorSpy).toHaveBeenCalled()
    expect(wrapper.find('.notice-head__sub').text()).toContain('1 未读')
    expect(wrapper.findAll('.notice-row--unread')).toHaveLength(1)

    await buttonByText(wrapper, '全部已读')!.trigger('click')
    await flushPromises()
    expect(mocks.markAllNotificationsRead).toHaveBeenCalledTimes(2)
    expect(wrapper.findAll('.notice-row--unread')).toHaveLength(0)
    expect(successSpy).toHaveBeenCalledWith('已标记 1 条通知为已读')
  })

  it('已读通知无合法站内链接不显示前往查看；站内链接跳转并关闭弹层', async () => {
    mocks.listNotifications.mockResolvedValueOnce({
      items: [
        item({ id: 1, read: true, content: '', link: 'https://evil.example/notice' }),
        item({ id: 2, title: '协议链接', read: true, link: '//evil.example/notice' }),
        item({ id: 3, title: '站内通知', read: true, link: '/student/history' }),
      ],
      unreadCount: 0,
      total: 3,
    })
    const wrapper = await mountPanel({ visible: true, unreadCount: 0 })

    await wrapper.findAll('.notice-row')[0].trigger('click')
    await flushPromises()
    expect(wrapper.find('.notice-detail').text()).toContain('暂无详细内容')
    expect(buttonByText(wrapper, '前往查看')).toBeUndefined()
    expect(buttonByText(wrapper, '已读')).toBeDefined()
    await closeTopDialog(wrapper)

    await wrapper.findAll('.notice-row')[1].trigger('click')
    await flushPromises()
    expect(buttonByText(wrapper, '前往查看')).toBeUndefined()
    await closeTopDialog(wrapper)

    await wrapper.findAll('.notice-row')[2].trigger('click')
    await flushPromises()
    const goButton = buttonByText(wrapper, '前往查看')
    expect(goButton).toBeDefined()
    await goButton!.trigger('click')
    await flushPromises()
    expect(mocks.push).toHaveBeenCalledWith('/student/history')
    expect(wrapper.emitted('update:visible')?.at(-1)).toEqual([false])
  })

  it('空列表显示空态；加载失败显示错误并可重试成功', async () => {
    mocks.listNotifications.mockResolvedValueOnce({ items: [], unreadCount: 0, total: 0 })
    const emptyWrapper = await mountPanel({ visible: true, unreadCount: 0 })
    expect(emptyWrapper.text()).toContain('暂无公告')

    mocks.listNotifications.mockRejectedValueOnce(new Error('网络不可用'))
    const errorWrapper = await mountPanel()
    expect(errorWrapper.text()).toContain('公告加载失败')
    expect(errorWrapper.text()).toContain('网络不可用')
    const retryButton = buttonByText(errorWrapper, '重新加载')
    expect(retryButton).toBeDefined()
    await retryButton!.trigger('click')
    await flushPromises()
    expect(mocks.listNotifications).toHaveBeenCalledTimes(3)
    expect(errorWrapper.findAll('.notice-row')).toHaveLength(2)
  })

  it('标记已读失败保留未读态并提示错误，可重试成功', async () => {
    mocks.markNotificationRead.mockRejectedValueOnce(new Error('标记失败'))
    const wrapper = await mountPanel()
    await wrapper.findAll('.notice-row')[0].trigger('click')
    await flushPromises()

    await buttonByText(wrapper, '标记已读')!.trigger('click')
    await flushPromises()
    expect(errorSpy).toHaveBeenCalled()
    expect(wrapper.find('.state-pill').text()).toBe('未读')
    expect(buttonByText(wrapper, '标记已读')).toBeDefined()
    expect(wrapper.findAll('.notice-row--unread')).toHaveLength(1)

    await buttonByText(wrapper, '标记已读')!.trigger('click')
    await flushPromises()
    expect(mocks.markNotificationRead).toHaveBeenCalledTimes(2)
    expect(wrapper.find('.state-pill').text()).toBe('已读')
    expect(wrapper.findAll('.notice-row--unread')).toHaveLength(0)
  })

  it('底部查看全部通知触发跳转入口并关闭弹层', async () => {
    const wrapper = await mountPanel()
    await buttonByText(wrapper, '查看全部通知')!.trigger('click')
    await flushPromises()
    expect(wrapper.emitted('open-all')).toHaveLength(1)
    expect(wrapper.emitted('update:visible')?.at(-1)).toEqual([false])
  })

  it('加载中显示骨架屏', async () => {
    let resolveLoad: (value: unknown) => void = () => {}
    mocks.listNotifications.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveLoad = resolve
      }),
    )
    const wrapper = mount(NotificationPanel, {
      props: { visible: true, unreadCount: 1 },
      global: { plugins: [ElementPlus] },
      attachTo: document.body,
    })
    wrappers.push(wrapper)
    await flushPromises()
    expect(wrapper.find('.el-skeleton').exists()).toBe(true)
    resolveLoad({
      items: [item({ id: 9, title: '加载完成' })],
      unreadCount: 1,
      total: 1,
    })
    await flushPromises()
    expect(wrapper.text()).toContain('加载完成')
    expect(wrapper.find('.el-skeleton').exists()).toBe(false)
  })
})
