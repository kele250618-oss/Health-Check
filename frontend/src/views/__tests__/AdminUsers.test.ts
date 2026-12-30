import { mount, flushPromises } from '@vue/test-utils'
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import AdminUsers from '@/views/admin/AdminUsers.vue'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'

const mocks = vi.hoisted(() => ({
  listUsers: vi.fn(),
  createUser: vi.fn(),
  setUserEnabled: vi.fn(),
  updateUserProfile: vi.fn(),
  previewUserImport: vi.fn(),
  importUsers: vi.fn(),
  resetUserPassword: vi.fn(),
  replace: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ replace: mocks.replace }),
  useRoute: () => ({ query: {} }),
}))

vi.mock('@/api/admin', () => ({
  listUsers: mocks.listUsers,
  createUser: mocks.createUser,
  setUserEnabled: mocks.setUserEnabled,
  updateUserProfile: mocks.updateUserProfile,
  previewUserImport: mocks.previewUserImport,
  importUsers: mocks.importUsers,
  resetUserPassword: mocks.resetUserPassword,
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
  items: [
    user(1, 'admin', 'ADMIN'),
    user(2, 'teacher1', 'TEACHER'),
    { ...user(6, 'disabled_teacher', 'TEACHER'), enabled: false },
  ],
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
    vi.restoreAllMocks()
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

  it('管理员重置他人密码：不显示本人入口，确认后只展示一次临时密码', async () => {
    mocks.listUsers.mockResolvedValue(pageOne)
    mocks.resetUserPassword.mockResolvedValue({
      userId: 2,
      login: 'teacher1',
      displayName: '用户2',
      temporaryPassword: 'Temp!23456789012',
      mustChangePassword: true,
    })
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => {} }) as never)
    const wrapper = mountAdminUsers()
    await flushPromises()

    const rows = wrapper.findAll('.el-table__body tbody tr')
    const selfRow = rows.find((row) => row.text().includes('admin'))!
    const teacherRow = rows.find((row) => row.text().includes('teacher1'))!
    const disabledRow = rows.find((row) => row.text().includes('disabled_teacher'))!
    expect(selfRow.findAll('button').some((button) => button.text().includes('重置密码'))).toBe(false)
    expect(disabledRow.findAll('button').some((button) => button.text().includes('重置密码'))).toBe(false)
    expect(selfRow.text()).toContain('不可重置/停用自己')

    const resetButton = teacherRow.findAll('button').find((button) => button.text().includes('重置密码'))
    expect(resetButton).toBeTruthy()
    await resetButton!.trigger('click')
    await flushPromises()
    expect(mocks.resetUserPassword).toHaveBeenCalledWith(2)
    expect(document.body.textContent).toContain('临时密码（仅显示一次）')
    const passwordInput = document.querySelector('.reset-result__password input') as HTMLInputElement
    expect(passwordInput.value).toBe('Temp!23456789012')
    expect(document.body.textContent).toContain('首次使用临时密码登录后，必须先修改密码')
    wrapper.unmount()
  })

  it('取消重置不发请求；接口错误显示后端提示', async () => {
    mocks.listUsers.mockResolvedValue(pageOne)
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm')
    const errorSpy = vi.spyOn(ElMessage, 'error').mockImplementation(() => ({ close: () => {} }) as never)
    const wrapper = mountAdminUsers()
    await flushPromises()
    const teacherRow = wrapper.findAll('.el-table__body tbody tr').find((row) => row.text().includes('teacher1'))!
    const resetButton = teacherRow.findAll('button').find((button) => button.text().includes('重置密码'))!

    confirmSpy.mockRejectedValueOnce('cancel' as never)
    await resetButton.trigger('click')
    await flushPromises()
    expect(mocks.resetUserPassword).not.toHaveBeenCalled()

    mocks.resetUserPassword.mockRejectedValueOnce(new ApiError(422, 'USER_DISABLED', '账号已停用，不能重置密码'))
    confirmSpy.mockResolvedValueOnce('confirm' as never)
    await resetButton.trigger('click')
    await flushPromises()
    expect(mocks.resetUserPassword).toHaveBeenCalledWith(2)
    expect(errorSpy).toHaveBeenCalledWith('账号已停用，不能重置密码')
    wrapper.unmount()
  })

  it('覆盖 403/404/409/422 与网络错误提示，且失败时不显示临时密码弹窗', async () => {
    mocks.listUsers.mockResolvedValue(pageOne)
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    const errorSpy = vi.spyOn(ElMessage, 'error').mockImplementation(() => ({ close: () => {} }) as never)
    const wrapper = mountAdminUsers()
    await flushPromises()
    const teacherRow = wrapper.findAll('.el-table__body tbody tr').find((row) => row.text().includes('teacher1'))!
    const resetButton = teacherRow.findAll('button').find((button) => button.text().includes('重置密码'))!

    const cases: Array<[number, string, string]> = [
      [403, 'FORBIDDEN', '无权限执行该操作'],
      [404, 'USER_NOT_FOUND', '账号不存在'],
      [409, 'USER_STATE_CHANGED', '账号状态已变化，请刷新后重试'],
      [422, 'CANNOT_RESET_SELF', '不能通过该功能重置当前登录账号，请前往个人中心修改密码'],
    ]
    for (const [status, code, message] of cases) {
      mocks.resetUserPassword.mockRejectedValueOnce(new ApiError(status, code, message))
      await resetButton.trigger('click')
      await flushPromises()
      expect(errorSpy).toHaveBeenLastCalledWith(message)
      expect(document.querySelector('.reset-result')).toBeNull()
    }

    mocks.resetUserPassword.mockRejectedValueOnce(new Error('Network Error'))
    await resetButton.trigger('click')
    await flushPromises()
    expect(errorSpy).toHaveBeenLastCalledWith('重置密码失败，请稍后重试')
    expect(confirmSpy).toHaveBeenCalledTimes(cases.length + 1)
    wrapper.unmount()
  })

  it('临时密码支持复制，关闭弹窗后从页面清空，不写入浏览器存储', async () => {
    mocks.listUsers.mockResolvedValue(pageOne)
    mocks.resetUserPassword.mockResolvedValue({
      userId: 2,
      login: 'teacher1',
      displayName: '用户2',
      temporaryPassword: 'Temp!23456789012',
      mustChangePassword: true,
    })
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    const successSpy = vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => {} }) as never)
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    window.localStorage.clear()
    window.sessionStorage.clear()
    const wrapper = mountAdminUsers()
    await flushPromises()
    const teacherRow = wrapper.findAll('.el-table__body tbody tr').find((row) => row.text().includes('teacher1'))!
    await teacherRow.findAll('button').find((button) => button.text().includes('重置密码'))!.trigger('click')
    await flushPromises()

    const copyButton = Array.from(document.body.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('复制临时密码'),
    ) as HTMLButtonElement
    expect(copyButton).toBeTruthy()
    copyButton.click()
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('Temp!23456789012')
    expect(successSpy).toHaveBeenCalledWith('临时密码已复制')

    const closeButton = Array.from(document.body.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('我已告知，关闭'),
    ) as HTMLButtonElement
    closeButton.click()
    await flushPromises()
    await nextTick()
    expect(document.querySelector('.reset-result')).toBeNull()
    expect(document.body.textContent).not.toContain('Temp!23456789012')
    expect(window.localStorage.length).toBe(0)
    expect(window.sessionStorage.length).toBe(0)
    wrapper.unmount()
    delete (navigator as unknown as { clipboard?: unknown }).clipboard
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
