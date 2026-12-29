import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import NotificationCenter from '@/views/NotificationCenter.vue'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  currentRoute: null as null | { value: { query: Record<string, unknown> } },
  queryNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markNotificationUnread: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  deleteNotification: vi.fn(),
  restoreNotification: vi.fn(),
  getNotificationPreferences: vi.fn(),
  updateNotificationPreferences: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({
    push: mocks.push,
    replace: mocks.replace,
    get currentRoute() {
      return mocks.currentRoute
    },
  }),
}))

vi.mock('@/api/notification', () => ({
  queryNotifications: mocks.queryNotifications,
  markNotificationRead: mocks.markNotificationRead,
  markNotificationUnread: mocks.markNotificationUnread,
  markAllNotificationsRead: mocks.markAllNotificationsRead,
  deleteNotification: mocks.deleteNotification,
  restoreNotification: mocks.restoreNotification,
  getNotificationPreferences: mocks.getNotificationPreferences,
  updateNotificationPreferences: mocks.updateNotificationPreferences,
  NOTIFICATION_TYPE_LABELS: {
    REPORT_PUBLISHED: '成绩发布',
    EXEMPTION_REVIEWED: '免测审核',
    MAKEUP_CREATED: '补测安排',
    SYSTEM: '系统通知',
    EXEMPTION_SUBMITTED: '免测申请',
    GROWTH_ADJUSTMENT_REQUESTED: '计划调整',
    GROWTH_RESUME_REQUESTED: '计划恢复',
    SCORE_APPEAL_SUBMITTED: '成绩申诉',
    SCORE_APPEAL_ACCEPTED: '申诉受理',
    SCORE_APPEAL_REJECTED: '申诉驳回',
    SCORE_APPEAL_CORRECTED: '成绩更正',
    GROWTH_REVIEW_SUBMITTED: '周报待复核',
  },
}))

function item(overrides: Record<string, unknown> = {}) {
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

function defaultItems() {
  return [
    item({ id: 1, read: false }),
    item({
      id: 2,
      type: 'EXEMPTION_REVIEWED',
      title: '免测申请已通过',
      link: null,
      read: true,
    }),
  ]
}

function tenItems() {
  return Array.from({ length: 10 }, (_, index) =>
    item({
      id: 101 + index,
      title: `分页通知${index + 1}`,
      read: index % 2 === 0,
      link: null,
    }),
  )
}

function page(overrides: Record<string, unknown> = {}) {
  return {
    items: defaultItems(),
    unreadCount: 1,
    total: 2,
    page: 1,
    size: 10,
    ...overrides,
  }
}

async function mountCenter() {
  const wrapper = mount(NotificationCenter, { global: { plugins: [ElementPlus] } })
  await flushPromises()
  return wrapper
}

function buttonByText(wrapper: ReturnType<typeof mount>, text: string) {
  return wrapper.findAll('button').find((button) => button.text().includes(text))
}

describe('通知中心（EXAM-04 站内）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.currentRoute = ref({ query: {} })
    mocks.replace.mockReset().mockResolvedValue(undefined)
    mocks.push.mockReset().mockResolvedValue(undefined)
    mocks.queryNotifications.mockReset().mockResolvedValue(page())
    mocks.markNotificationRead.mockReset().mockResolvedValue(item({ id: 1, read: true }))
    mocks.markNotificationUnread.mockReset().mockResolvedValue(
      item({ id: 2, type: 'EXEMPTION_REVIEWED', title: '免测申请已通过', link: null, read: false }),
    )
    mocks.markAllNotificationsRead.mockReset().mockResolvedValue({ marked: 1 })
    mocks.deleteNotification.mockReset().mockResolvedValue(undefined)
    mocks.restoreNotification.mockReset().mockResolvedValue(item({ id: 3, title: '已归档通知', read: true }))
    mocks.getNotificationPreferences.mockReset().mockResolvedValue({
      dndEnabled: false,
      optionalTypes: { REPORT_PUBLISHED: true },
      mandatoryTypes: ['SYSTEM'],
    })
    mocks.updateNotificationPreferences.mockReset().mockResolvedValue({
      dndEnabled: false,
      optionalTypes: { REPORT_PUBLISHED: true },
      mandatoryTypes: ['SYSTEM'],
    })
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
  })

  afterEach(async () => {
    // 通知操作会触发 ElMessage 过渡；先关闭消息并等待过渡收尾，避免 rAF 在 jsdom 销毁后仍被调度。
    ElMessage.closeAll()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 35))
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('渲染服务端分页结果与全局未读数；默认每页 10 条且 total 不超过页大小时隐藏分页器', async () => {
    const wrapper = await mountCenter()
    expect(mocks.queryNotifications).toHaveBeenCalledWith({
      page: 1,
      size: 10,
      type: null,
      unreadOnly: false,
    })
    const text = wrapper.text()
    expect(text).toContain('体测成绩已发布')
    expect(text).toContain('免测申请已通过')
    expect(text).toContain('成绩发布')
    expect(text).toContain('共 2 条')
    expect(text).toContain('未读 1 条（全部通知）')
    expect(text).toContain('前往查看')
    expect(text).not.toContain('最近通知（50 条）')
    const tabs = wrapper.findAll('.el-tabs__item')
    expect(tabs).toHaveLength(3)
    expect(tabs[0].text()).toContain('全部')
    expect(tabs[1].text()).toContain('未读')
    expect(tabs[1].text()).toContain('1')
    expect(wrapper.find('.pagination-bar').exists()).toBe(false)
  })

  it('未读页签与类型筛选都向服务端发请求；切换筛选时页码重置为 1', async () => {
    mocks.queryNotifications.mockResolvedValue(
      page({ items: tenItems(), unreadCount: 3, total: 12, page: 1, size: 10 }),
    )
    const wrapper = await mountCenter()

    const pager = wrapper.findComponent({ name: 'ElPagination' })
    expect(pager.exists()).toBe(true)
    pager.vm.$emit('current-change', 2)
    await flushPromises()
    expect(mocks.queryNotifications).toHaveBeenLastCalledWith({
      page: 2,
      size: 10,
      type: null,
      unreadOnly: false,
    })

    mocks.queryNotifications.mockResolvedValueOnce(
      page({ items: [], unreadCount: 3, total: 0, page: 1, size: 10 }),
    )
    await wrapper.findAll('.el-tabs__item')[1].trigger('click')
    await flushPromises()
    expect(mocks.queryNotifications).toHaveBeenLastCalledWith({
      page: 1,
      size: 10,
      type: null,
      unreadOnly: true,
    })

    mocks.queryNotifications.mockResolvedValueOnce(
      page({ items: [], unreadCount: 3, total: 0, page: 1, size: 10 }),
    )
    const select = wrapper.findComponent({ name: 'ElSelect' })
    expect(select.exists()).toBe(true)
    select.vm.$emit('update:modelValue', 'SYSTEM')
    await flushPromises()
    expect(mocks.queryNotifications).toHaveBeenLastCalledWith({
      page: 1,
      size: 10,
      type: 'SYSTEM',
      unreadOnly: true,
    })
  })

  it('页签与类型从 URL 恢复，切换后写回 URL 并省略默认值、保留其他筛选', async () => {
    mocks.currentRoute = ref({ query: { tab: 'unread', type: 'SYSTEM' } })
    mocks.queryNotifications.mockResolvedValue(page({ items: [], unreadCount: 2, total: 0 }))
    const wrapper = await mountCenter()

    expect(mocks.queryNotifications).toHaveBeenCalledWith({
      page: 1,
      size: 10,
      type: 'SYSTEM',
      unreadOnly: true,
    })
    expect(wrapper.findAll('.el-tabs__item')[1].classes()).toContain('is-active')

    mocks.queryNotifications.mockResolvedValue(page({ items: [], unreadCount: 2, total: 0 }))
    await wrapper.findAll('.el-tabs__item')[0].trigger('click')
    await flushPromises()
    expect(mocks.queryNotifications).toHaveBeenLastCalledWith({
      page: 1,
      size: 10,
      type: 'SYSTEM',
      unreadOnly: false,
    })
    // tab 回到默认值 all 被省略；type 仍为 SYSTEM 被保留
    expect(mocks.replace).toHaveBeenLastCalledWith({ query: { type: 'SYSTEM' } })
    wrapper.unmount()
  })

  it('外部 query 变化（如浏览器后退）会同步到当前页签并重新加载', async () => {
    const wrapper = await mountCenter()
    expect(mocks.queryNotifications).toHaveBeenCalledTimes(1)

    mocks.currentRoute!.value = { query: { tab: 'archived' } }
    await nextTick()
    await flushPromises()
    expect(wrapper.findAll('.el-tabs__item')[2].classes()).toContain('is-active')
    expect(mocks.queryNotifications).toHaveBeenLastCalledWith({
      page: 1,
      size: 10,
      type: null,
      unreadOnly: false,
      archivedOnly: true,
    })
    wrapper.unmount()
  })

  it('分页器显示总数；翻页与改每页大小都重新请求服务端', async () => {
    mocks.queryNotifications.mockResolvedValue(
      page({ items: tenItems(), unreadCount: 2, total: 12, page: 1, size: 10 }),
    )
    const wrapper = await mountCenter()
    expect(wrapper.find('.pagination-bar').exists()).toBe(true)
    expect(wrapper.text()).toContain('共 12 条')

    const pager = wrapper.findComponent({ name: 'ElPagination' })
    pager.vm.$emit('current-change', 2)
    await flushPromises()
    expect(mocks.queryNotifications).toHaveBeenLastCalledWith({
      page: 2,
      size: 10,
      type: null,
      unreadOnly: false,
    })

    mocks.queryNotifications.mockResolvedValueOnce(
      page({ items: tenItems(), unreadCount: 2, total: 12, page: 1, size: 20 }),
    )
    // 加载态会卸载列表区再重建分页器，因此重新查找当前实例。
    wrapper.findComponent({ name: 'ElPagination' }).vm.$emit('size-change', 20)
    await flushPromises()
    expect(mocks.queryNotifications).toHaveBeenLastCalledWith({
      page: 1,
      size: 20,
      type: null,
      unreadOnly: false,
    })
  })

  it('点击未读条目标记已读并跳转站内链接；已读无链接条目仅展示', async () => {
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

  it('已读条目点击站内链接直接跳转；非站内 link 不渲染前往查看且不跳转', async () => {
    mocks.queryNotifications.mockResolvedValue(
      page({
        items: [
          item({ id: 21, title: '站外链接', link: '//evil.example/path', read: true }),
          item({ id: 22, title: '站内链接', link: '/student/history', read: true }),
        ],
        unreadCount: 0,
        total: 2,
      }),
    )
    const wrapper = await mountCenter()
    const buttons = wrapper.findAll('button.notice')
    expect(buttons[0].text()).not.toContain('前往查看')
    expect(buttons[1].text()).toContain('前往查看')

    await buttons[0].trigger('click')
    await flushPromises()
    expect(mocks.push).not.toHaveBeenCalled()

    await buttons[1].trigger('click')
    await flushPromises()
    expect(mocks.push).toHaveBeenCalledWith('/student/history')
  })

  it('行内标记未读成功后未读计数 +1 并重新加载当前页，不触发跳转', async () => {
    const wrapper = await mountCenter()
    const action = wrapper.find('.notice__unread-action')
    expect(action.exists()).toBe(true)
    expect(mocks.queryNotifications).toHaveBeenCalledTimes(1)

    mocks.markNotificationUnread.mockResolvedValue(
      item({ id: 2, type: 'EXEMPTION_REVIEWED', title: '免测申请已通过', link: null, read: false }),
    )
    mocks.queryNotifications.mockResolvedValueOnce(
      page({
        items: [
          item({ id: 1, read: false }),
          item({
            id: 2,
            type: 'EXEMPTION_REVIEWED',
            title: '免测申请已通过',
            link: null,
            read: false,
          }),
        ],
        unreadCount: 2,
        total: 2,
      }),
    )

    await action.trigger('click')
    await flushPromises()
    expect(mocks.markNotificationUnread).toHaveBeenCalledWith(2)
    expect(mocks.markNotificationRead).not.toHaveBeenCalled()
    expect(mocks.push).not.toHaveBeenCalled()
    expect(mocks.queryNotifications).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('未读 2 条（全部通知）')
  })

  it('删除通知需确认，成功后更新未读数并重新加载当前页', async () => {
    const wrapper = await mountCenter()
    expect(wrapper.findAll('.notice__delete-action')).toHaveLength(2)
    mocks.queryNotifications.mockResolvedValueOnce(
      page({
        items: [item({ id: 2, type: 'EXEMPTION_REVIEWED', title: '免测申请已通过', link: null, read: true })],
        unreadCount: 0,
        total: 1,
      }),
    )

    await wrapper.findAll('.notice__delete-action')[0].trigger('click')
    await flushPromises()
    expect(ElMessageBox.confirm).toHaveBeenCalled()
    expect(mocks.deleteNotification).toHaveBeenCalledWith(1)
    expect(mocks.push).not.toHaveBeenCalled()
    expect(mocks.queryNotifications).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('共 1 条')
    expect(wrapper.text()).toContain('未读 0 条（全部通知）')
  })

  it('已归档页签请求 archivedOnly，仅显示恢复操作；恢复后重新加载', async () => {
    const wrapper = await mountCenter()
    mocks.queryNotifications
      .mockResolvedValueOnce(
        page({
          items: [item({ id: 3, title: '已归档通知', read: false, link: '/student/history' })],
          unreadCount: 1,
          total: 1,
        }),
      )
      .mockResolvedValueOnce(page({ items: [], unreadCount: 0, total: 0 }))

    await wrapper.findAll('.el-tabs__item')[2].trigger('click')
    await flushPromises()
    expect(mocks.queryNotifications).toHaveBeenLastCalledWith({
      page: 1,
      size: 10,
      type: null,
      unreadOnly: false,
      archivedOnly: true,
    })
    expect(wrapper.find('button.notice').attributes('disabled')).toBeDefined()
    expect(wrapper.findAll('.notice__delete-action')).toHaveLength(0)
    expect(wrapper.findAll('.notice__unread-action')).toHaveLength(0)
    expect(wrapper.findAll('.notice__restore-action')).toHaveLength(1)

    await wrapper.find('.notice__restore-action').trigger('click')
    await flushPromises()
    expect(mocks.restoreNotification).toHaveBeenCalledWith(3)
    expect(mocks.queryNotifications).toHaveBeenCalledTimes(3)
    expect(wrapper.text()).toContain('暂无归档通知')
  })

  it('标记未读失败时提示错误且不改变列表状态', async () => {
    const errorSpy = vi.spyOn(ElMessage, 'error').mockImplementation(() => ({ close: () => {} }) as never)
    const wrapper = await mountCenter()
    mocks.markNotificationUnread.mockRejectedValueOnce(new Error('网络不可用'))

    await wrapper.find('.notice__unread-action').trigger('click')
    await flushPromises()
    expect(errorSpy).toHaveBeenCalledWith('网络不可用')
    expect(mocks.queryNotifications).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('未读 1 条（全部通知）')
  })

  it('全部已读成功后当前列表项全部置已读且未读数清零', async () => {
    const wrapper = await mountCenter()
    const markAllButton = wrapper.find('.mark-all')
    expect((markAllButton.element as HTMLButtonElement).disabled).toBe(false)
    expect(wrapper.findAll('.notice__unread-action')).toHaveLength(1)

    await markAllButton.trigger('click')
    await flushPromises()
    expect(mocks.markAllNotificationsRead).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('未读 0 条（全部通知）')
    expect(wrapper.findAll('.notice__unread-action')).toHaveLength(2)
    expect(mocks.queryNotifications).toHaveBeenCalledTimes(1)
  })

  it('处于未读页签时执行全部已读会重新加载当前筛选', async () => {
    const wrapper = await mountCenter()
    await wrapper.findAll('.el-tabs__item')[1].trigger('click')
    await flushPromises()

    mocks.queryNotifications.mockResolvedValueOnce(
      page({ items: [], unreadCount: 0, total: 0, page: 1, size: 10 }),
    )
    await wrapper.find('.mark-all').trigger('click')
    await flushPromises()
    expect(mocks.markAllNotificationsRead).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('当前筛选下没有通知')
    expect(mocks.queryNotifications).toHaveBeenLastCalledWith({
      page: 1,
      size: 10,
      type: null,
      unreadOnly: true,
    })
    expect(mocks.queryNotifications).toHaveBeenCalledTimes(3)
  })

  it('无通知时显示暂无通知；筛选无结果时显示当前筛选空态并可清除筛选', async () => {
    mocks.queryNotifications.mockResolvedValueOnce(
      page({ items: [], unreadCount: 0, total: 0 }),
    )
    const emptyWrapper = await mountCenter()
    expect(emptyWrapper.text()).toContain('暂无通知')
    expect(emptyWrapper.text()).not.toContain('当前筛选下没有通知')
    emptyWrapper.unmount()

    mocks.queryNotifications.mockReset().mockResolvedValue(page())
    const filterWrapper = await mountCenter()
    mocks.queryNotifications.mockResolvedValueOnce(
      page({ items: [], unreadCount: 1, total: 0 }),
    )
    const select = filterWrapper.findComponent({ name: 'ElSelect' })
    select.vm.$emit('update:modelValue', 'SYSTEM')
    await flushPromises()
    expect(filterWrapper.text()).toContain('当前筛选下没有通知')
    expect(filterWrapper.text()).toContain('清除筛选')

    mocks.queryNotifications.mockResolvedValueOnce(page())
    await buttonByText(filterWrapper, '清除筛选')!.trigger('click')
    await flushPromises()
    expect(mocks.queryNotifications).toHaveBeenLastCalledWith({
      page: 1,
      size: 10,
      type: null,
      unreadOnly: false,
    })
    expect(filterWrapper.text()).toContain('共 2 条')
  })

  it('错误态展示失败说明并支持重试', async () => {
    mocks.queryNotifications.mockRejectedValueOnce(new Error('网络不可用'))
    const wrapper = await mountCenter()
    expect(wrapper.text()).toContain('通知加载失败')
    expect(wrapper.text()).toContain('网络不可用')

    mocks.queryNotifications.mockResolvedValueOnce(page())
    expect(mocks.queryNotifications).toHaveBeenCalledTimes(1)
    await wrapper.find('.state-panel__retry').trigger('click')
    await flushPromises()
    expect(mocks.queryNotifications).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('体测成绩已发布')
  })

  it('成绩申诉四类通知展示中文类型标签', async () => {
    mocks.queryNotifications.mockResolvedValueOnce(
      page({
        items: [
          item({ id: 41, type: 'SCORE_APPEAL_SUBMITTED', title: '有新的成绩申诉待处理' }),
          item({ id: 42, type: 'SCORE_APPEAL_ACCEPTED', title: '成绩申诉已受理' }),
          item({ id: 43, type: 'SCORE_APPEAL_REJECTED', title: '成绩申诉已驳回' }),
          item({ id: 44, type: 'SCORE_APPEAL_CORRECTED', title: '成绩更正已发布' }),
        ],
      }),
    )
    const wrapper = await mountCenter()
    const text = wrapper.text()
    expect(text).toContain('成绩申诉')
    expect(text).toContain('申诉受理')
    expect(text).toContain('申诉驳回')
    expect(text).toContain('成绩更正')
  })
})
