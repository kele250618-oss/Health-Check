import { mount, flushPromises } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AdminClasses from '@/views/admin/AdminClasses.vue'

const mocks = vi.hoisted(() => ({
  addClassStudent: vi.fn(),
  addClassTeacher: vi.fn(),
  createClass: vi.fn(),
  getClassCandidates: vi.fn(),
  getClassMembers: vi.fn(),
  importClassMembers: vi.fn(),
  listAccessibleClasses: vi.fn(),
  previewClassMemberImport: vi.fn(),
  removeClassStudent: vi.fn(),
  removeClassTeacher: vi.fn(),
  updateClass: vi.fn(),
  replace: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ replace: mocks.replace }),
  useRoute: () => ({ query: {} }),
}))

vi.mock('@/api/admin', () => ({
  addClassStudent: mocks.addClassStudent,
  addClassTeacher: mocks.addClassTeacher,
  createClass: mocks.createClass,
  getClassCandidates: mocks.getClassCandidates,
  getClassMembers: mocks.getClassMembers,
  importClassMembers: mocks.importClassMembers,
  listAccessibleClasses: mocks.listAccessibleClasses,
  previewClassMemberImport: mocks.previewClassMemberImport,
  removeClassStudent: mocks.removeClassStudent,
  removeClassTeacher: mocks.removeClassTeacher,
  updateClass: mocks.updateClass,
}))

const classView = {
  id: 1,
  name: '2025级 体育教育 1 班',
  academicYear: '2026-2027',
  major: '体育教育',
  groupCode: 'DEMO',
  studentCount: 0,
  teacherCount: 0,
  createdAt: '2026-12-25T00:00:00',
}

function mountAdminClasses() {
  const pinia = createPinia()
  setActivePinia(pinia)
  return mount(AdminClasses, {
    global: { plugins: [pinia, ElementPlus] },
    attachTo: document.body,
  })
}

function findButton(text: string): HTMLButtonElement {
  const button = Array.from(document.body.querySelectorAll('button'))
    .find((item) => item.textContent?.includes(text))
  expect(button, `未找到按钮：${text}`).toBeTruthy()
  return button as HTMLButtonElement
}

describe('AdminClasses 班级名单批量导入', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.listAccessibleClasses.mockResolvedValue([classView])
    mocks.getClassMembers.mockResolvedValue({
      classInfo: classView,
      members: [],
    })
    mocks.getClassCandidates.mockResolvedValue({ students: [], teachers: [] })
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('预检得到逐行结果后确认导入，移除无效行并刷新班级成员', async () => {
    const content = '登录名\nstudent_ok\nstudent_missing'
    mocks.previewClassMemberImport.mockResolvedValue({
      rows: [
        { line: 2, login: 'student_ok', displayName: '学生甲', valid: true, errors: [] },
        { line: 3, login: 'student_missing', displayName: null, valid: false, errors: ['账号不存在'] },
      ],
      total: 2,
      validCount: 1,
      invalidCount: 1,
    })
    mocks.importClassMembers.mockResolvedValue({
      added: 1,
      skipped: 1,
      rows: [],
    })

    const wrapper = mountAdminClasses()
    await flushPromises()

    findButton('批量导入名单').click()
    await flushPromises()
    const textarea = document.body.querySelector('.import-textarea textarea') as HTMLTextAreaElement
    expect(textarea).toBeTruthy()
    textarea.value = content
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()

    findButton('预检（不写库）').click()
    await flushPromises()

    expect(mocks.previewClassMemberImport).toHaveBeenCalledWith(1, content)
    expect(document.body.textContent).toContain('有效 1')
    expect(document.body.textContent).toContain('账号不存在')
    expect(findButton('导入有效行').disabled).toBe(false)

    findButton('导入有效行').click()
    await flushPromises()

    expect(mocks.importClassMembers).toHaveBeenCalledWith(1, content)
    expect(mocks.listAccessibleClasses).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('预检无有效行时禁用确认导入', async () => {
    mocks.previewClassMemberImport.mockResolvedValue({
      rows: [{ line: 2, login: 'student_missing', displayName: null, valid: false, errors: ['账号不存在'] }],
      total: 1,
      validCount: 0,
      invalidCount: 1,
    })

    const wrapper = mountAdminClasses()
    await flushPromises()

    findButton('批量导入名单').click()
    await flushPromises()
    const textarea = document.body.querySelector('.import-textarea textarea') as HTMLTextAreaElement
    textarea.value = '登录名\nstudent_missing'
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()

    findButton('预检（不写库）').click()
    await flushPromises()

    expect(findButton('导入有效行').disabled).toBe(true)
    wrapper.unmount()
  })
})
