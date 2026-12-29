import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import ElementPlus from 'element-plus'
vi.mock('element-plus', async importOriginal => ({
  ...await importOriginal<typeof import('element-plus')>(),
  ElMessageBox: { prompt: async () => ({ value: ' 测试 ', action: 'confirm' }) },
}))
import EntryActions from '../teacher/EntryActions.vue'
import type { RosterRow } from '@/api/types'
import { applyForStudent } from '@/api/teacher'

vi.mock('@/api/teacher', () => ({ applyForStudent: vi.fn() }))
function render(row: Partial<RosterRow> = {}) {
  return mount(EntryActions, {
    global: { plugins: [ElementPlus] },
    props: { row: { studentId: 42, displayName: '测试', ...row } as RosterRow, batchId: 7, busy: false, closed: false },
  })
}
it('因故和无法测试只通知草稿处理，不申请免测', async () => {
  const wrapper = render()
  for (const button of wrapper.findAll('button').slice(0, 2)) await button.trigger('click')
  expect(wrapper.emitted('missing')?.map(a => a[1])).toEqual(['因故', '无法测试'])
  expect(applyForStudent).not.toHaveBeenCalled()
})
it('代申请绑定批次和学生', async () => {
  const wrapper = render()
  await wrapper.findAll('button')[2].trigger('click')
  await flushPromises()
  expect(applyForStudent).toHaveBeenCalledWith(7, 42, '测试')
  expect(wrapper.emitted('applied')).toHaveLength(1)

})
it('待审不可重复申请，已批准或发布不可快捷改动', () => {
  expect(render({ exemptionStatus: 'PENDING' }).text()).not.toContain('申请免测')
  expect(render({ exemptionStatus: 'APPROVED' }).findAll('button')).toHaveLength(0)
  expect(render({ testId: 1, status: 'PUBLISHED' }).findAll('button')).toHaveLength(0)
})
