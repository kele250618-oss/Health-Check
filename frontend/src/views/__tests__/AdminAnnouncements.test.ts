import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AdminAnnouncements from '@/views/admin/AdminAnnouncements.vue'

const mocks = vi.hoisted(() => ({
  listAnnouncements: vi.fn(),
  createAnnouncement: vi.fn(),
  updateAnnouncement: vi.fn(),
  publishAnnouncement: vi.fn(),
  revokeAnnouncement: vi.fn(),
  deleteAnnouncement: vi.fn(),
  restoreAnnouncement: vi.fn(),
}))

vi.mock('@/api/announcement', () => ({
  listAnnouncements: mocks.listAnnouncements,
  createAnnouncement: mocks.createAnnouncement,
  updateAnnouncement: mocks.updateAnnouncement,
  publishAnnouncement: mocks.publishAnnouncement,
  revokeAnnouncement: mocks.revokeAnnouncement,
  deleteAnnouncement: mocks.deleteAnnouncement,
  restoreAnnouncement: mocks.restoreAnnouncement,
}))

function announcement(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    title: '系统维护通知',
    content: '本周末将进行系统维护。',
    link: '/student',
    status: 'DRAFT',
    createdBy: 1,
    recipientCount: 0,
    createdAt: '2026-12-28T00:00:00',
    updatedAt: '2026-12-28T00:00:00',
    publishedAt: null,
    revokedAt: null,
    ...overrides,
  }
}

const wrappers: VueWrapper[] = []

async function mountPage() {
  const wrapper = mount(AdminAnnouncements, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  })
  await flushPromises()
  wrappers.push(wrapper)
  return wrapper
}

function rowByText(wrapper: VueWrapper, text: string) {
  return wrapper.findAll('.el-table__row').find((row) => row.text().includes(text))
}

function buttonByText(wrapper: VueWrapper, text: string) {
  return wrapper.findAll('button').find((button) => button.text().trim() === text)
}

function setDomInput(selector: string, value: string) {
  const element = document.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement | null
  expect(element).not.toBeNull()
  element!.value = value
  element!.dispatchEvent(new Event('input', { bubbles: true }))
}

function domButtonByText(text: string) {
  return Array.from(document.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === text,
  ) as HTMLButtonElement | undefined
}

describe('系统公告管理（ADMIN）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => {} }) as never)
    vi.spyOn(ElMessage, 'error').mockImplementation(() => ({ close: () => {} }) as never)
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    mocks.listAnnouncements.mockReset().mockResolvedValue([
      announcement({ id: 1, status: 'DRAFT', title: '系统维护通知' }),
      announcement({
        id: 2,
        status: 'PUBLISHED',
        title: '成绩发布安排',
        recipientCount: 8,
        publishedAt: '2026-12-28T00:10:00',
      }),
      announcement({ id: 3, status: 'REVOKED', title: '旧公告', recipientCount: 8, revokedAt: '2026-12-28T00:12:00' }),
    ])
    mocks.createAnnouncement.mockResolvedValue(announcement({ id: 4, title: '新公告' }))
    mocks.updateAnnouncement.mockResolvedValue(announcement({ id: 1, title: '系统维护通知（更新）' }))
    mocks.publishAnnouncement.mockResolvedValue(announcement({ id: 1, status: 'PUBLISHED', recipientCount: 8 }))
    mocks.revokeAnnouncement.mockResolvedValue(announcement({ id: 2, status: 'REVOKED', recipientCount: 8 }))
    mocks.deleteAnnouncement.mockResolvedValue(undefined)
    mocks.restoreAnnouncement.mockResolvedValue(announcement({ id: 3, status: 'PUBLISHED', recipientCount: 8 }))
  })

  afterEach(() => {
    wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
    vi.restoreAllMocks()
  })

  it('加载并渲染公告列表、状态、接收数与操作入口', async () => {
    const wrapper = await mountPage()
    expect(mocks.listAnnouncements).toHaveBeenCalledTimes(1)
    const text = wrapper.text()
    expect(text).toContain('系统公告')
    expect(text).toContain('系统维护通知')
    expect(text).toContain('成绩发布安排')
    expect(text).toContain('草稿')
    expect(text).toContain('已发布')
    expect(text).toContain('已撤回')
    expect(text).toContain('接收账号')
    expect(buttonByText(wrapper, '新建公告')).toBeDefined()
    expect(rowByText(wrapper, '系统维护通知')!.text()).toContain('发布')
    expect(rowByText(wrapper, '系统维护通知')!.text()).toContain('删除')
    expect(rowByText(wrapper, '成绩发布安排')!.text()).toContain('撤回')
    expect(rowByText(wrapper, '旧公告')!.text()).toContain('恢复')
  })

  it('保存新公告草稿并重新加载列表', async () => {
    const wrapper = await mountPage()
    await buttonByText(wrapper, '新建公告')!.trigger('click')
    await flushPromises()

    setDomInput('input[placeholder="请输入公告标题"]', '新公告')
    setDomInput('textarea[placeholder="请输入公告正文，支持换行"]', '公告正文')
    setDomInput('input[placeholder="例如 /student；仅支持 / 开头的站内路径"]', '/student/history')
    await flushPromises()
    domButtonByText('保存')!.click()
    await flushPromises()

    expect(mocks.createAnnouncement).toHaveBeenCalledWith({
      title: '新公告',
      content: '公告正文',
      link: '/student/history',
    })
    expect(mocks.listAnnouncements).toHaveBeenCalledTimes(2)
  })

  it('编辑草稿并保存修改', async () => {
    const wrapper = await mountPage()
    await rowByText(wrapper, '系统维护通知')!.findAll('button').find((b) => b.text().includes('编辑'))!.trigger('click')
    await flushPromises()
    expect((document.querySelector('input[placeholder="请输入公告标题"]') as HTMLInputElement).value)
      .toBe('系统维护通知')

    setDomInput('input[placeholder="请输入公告标题"]', '系统维护通知（更新）')
    await flushPromises()
    domButtonByText('保存')!.click()
    await flushPromises()

    expect(mocks.updateAnnouncement).toHaveBeenCalledWith(1, {
      title: '系统维护通知（更新）',
      content: '本周末将进行系统维护。',
      link: '/student',
    })
  })

  it('发布与撤回都需确认，成功后重新加载列表', async () => {
    const wrapper = await mountPage()
    await rowByText(wrapper, '系统维护通知')!.findAll('button').find((b) => b.text().includes('发布'))!.trigger('click')
    await flushPromises()
    expect(ElMessageBox.confirm).toHaveBeenCalled()
    expect(mocks.publishAnnouncement).toHaveBeenCalledWith(1)
    expect(mocks.listAnnouncements).toHaveBeenCalledTimes(2)

    await rowByText(wrapper, '成绩发布安排')!.findAll('button').find((b) => b.text().includes('撤回'))!.trigger('click')
    await flushPromises()
    expect(mocks.revokeAnnouncement).toHaveBeenCalledWith(2)
    expect(mocks.listAnnouncements).toHaveBeenCalledTimes(3)
  })

  it('删除草稿与恢复已撤回公告都需确认，成功后重新加载列表', async () => {
    const wrapper = await mountPage()
    await rowByText(wrapper, '系统维护通知')!.findAll('button').find((b) => b.text().includes('删除'))!.trigger('click')
    await flushPromises()
    expect(ElMessageBox.confirm).toHaveBeenCalled()
    expect(mocks.deleteAnnouncement).toHaveBeenCalledWith(1)
    expect(mocks.listAnnouncements).toHaveBeenCalledTimes(2)

    await rowByText(wrapper, '旧公告')!.findAll('button').find((b) => b.text().includes('恢复'))!.trigger('click')
    await flushPromises()
    expect(mocks.restoreAnnouncement).toHaveBeenCalledWith(3)
    expect(mocks.listAnnouncements).toHaveBeenCalledTimes(3)
  })
})
