import { mount, flushPromises } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AdminUsers from '@/views/admin/AdminUsers.vue'
import { useAuthStore } from '@/stores/auth'

const mocks = vi.hoisted(() => ({
  listUsers: vi.fn(),
  createUser: vi.fn(),
  setUserEnabled: vi.fn(),
  updateUserProfile: vi.fn(),
  previewUserImport: vi.fn(),
  importUsers: vi.fn(),
}))

vi.mock('@/api/admin', () => ({
  listUsers: mocks.listUsers,
  createUser: mocks.createUser,
  setUserEnabled: mocks.setUserEnabled,
  updateUserProfile: mocks.updateUserProfile,
  previewUserImport: mocks.previewUserImport,
  importUsers: mocks.importUsers,
}))

function user(id: number, login: string, role: 'ADMIN' | 'TEACHER' | 'STUDENT') {
  return {
    id,
    login,
    displayName: `用户${id}`,
    role,
    sex: null,
    grade: null,
    enabled: true,
    createdAt: '2026-12-25T00:00:00',
  }
}

const pageOne = {
  items: [user(1, 'admin', 'ADMIN'), user(2, 'teacher1', 'TEACHER')],
  total: 45,
  page: 1,
  size: 20,
  totalPages: 3,
}

const pageTwo = {
  items: [user(4, 'student_a', 'STUDENT'), user(5, 'student_b', 'STUDENT')],
  total: 45,
  page: 2,
  size: 20,
  totalPages: 3,
}

function mountAdminUsers() {
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().user = { id: 1, login: 'admin', displayName: '系统管理员', role: 'ADMIN' }
  return mount(AdminUsers, {
    global: { plugins: [pinia, ElementPlus] },
    attachTo: document.body,
  })
}

describe('AdminUsers 账号列表服务端分页', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('首次加载请求第 1 页并展示总数与分页换页控件', async () => {
    mocks.listUsers.mockResolvedValue(pageOne)
    const wrapper = mountAdminUsers()
    await flushPromises()

    const firstCall = mocks.listUsers.mock.calls[0][0]
    expect(firstCall).toMatchObject({ page: 1, size: 20 })
    expect(firstCall.role).toBeUndefined()
    expect(firstCall.keyword).toBeUndefined()
    expect(wrapper.text()).toContain('共 45 个账号')
    expect(wrapper.text()).toContain('admin')
    expect(wrapper.find('.el-pagination').exists()).toBe(true)
    expect(wrapper.find('.el-pagination .btn-prev').exists()).toBe(true)
    expect(wrapper.find('.el-pagination .btn-next').exists()).toBe(true)
    expect(wrapper.find('.el-pagination .el-pager').exists()).toBe(true)
    wrapper.unmount()
  })

  it('点击下一页按钮重新请求第 2 页并替换当前页数据', async () => {
    mocks.listUsers.mockResolvedValueOnce(pageOne).mockResolvedValueOnce(pageTwo)
    const wrapper = mountAdminUsers()
    await flushPromises()

    await wrapper.find('.el-pagination .btn-next').trigger('click')
    await flushPromises()

    expect(mocks.listUsers).toHaveBeenCalledTimes(2)
    expect(mocks.listUsers.mock.calls[1][0]).toMatchObject({ page: 2, size: 20 })
    expect(wrapper.text()).toContain('student_a')
    expect(wrapper.text()).not.toContain('teacher1')
    wrapper.unmount()
  })
})
