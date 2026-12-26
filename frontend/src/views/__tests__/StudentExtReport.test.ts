import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { expect, it, vi } from 'vitest'
import StudentExtReport from '../student/StudentExtReport.vue'

const state = vi.hoisted(() => ({ conflict: false }))
vi.mock('@/api/ext', () => {
  function ai() {
    return {
      status: state.conflict ? 'CONFLICT' : 'SUCCESS',
      aiGenerated: true,
      conflicts: state.conflict ? [{ itemCode: 'run50', claimed: '100', actual: '95', message: '分值不同' }] : [],
      output: { summary: '参考原文' },
    }
  }
  return {
    getLayeredReport: async () => ({ measured: [], ruleResult: [], total: 95, ai: ai(), conflicts: ai().conflicts }),
    getQualityEvaluation: async () => ({ ai: ai() }),
  }
})
for (const conflict of [true, false]) {
  it(conflict ? '两层均提示冲突并保留原文' : '无冲突时不误报', async () => {
    state.conflict = conflict
    const wrapper = mount(StudentExtReport, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    expect(wrapper.text()).toContain('参考原文')
    expect(wrapper.text()).not.toContain('自动拦截')
    const boxes = wrapper.findAll('.conflict-box')
    expect(boxes).toHaveLength(conflict ? 2 : 0)
    for (const box of boxes) {
      expect(box.text()).toContain('冲突仅提示，以规则层为准')
      expect(box.text()).toContain('分值不同')
      expect(box.text()).toContain('95')
    }
    wrapper.unmount()
  })
}
