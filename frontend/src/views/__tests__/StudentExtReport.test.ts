import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { beforeEach, expect, it, vi } from 'vitest'
import StudentExtReport from '../student/StudentExtReport.vue'

const state = vi.hoisted(() => ({ conflict: false, fallback: false, noAi: false }))
vi.mock('@/api/ext', () => {
  function ai() {
    return {
      id: 1,
      status: state.conflict ? 'CONFLICT' : state.fallback ? 'FALLBACK_RULE' : 'SUCCESS',
      providerCode: state.fallback ? null : 'DEEPSEEK',
      actualModelVersion: state.fallback ? null : 'deepseek-v4.1-flash',
      promptVersion: 'report-explain-v1',
      isFallbackSwitch: false,
      aiGenerated: !state.fallback,
      contentDigest: 'sha256-demo-digest-0001',
      conflicts: state.conflict ? [{ itemCode: 'run50', claimed: '100', actual: '95', message: '分值不同' }] : [],
      output: { summary: '参考原文' },
      disclaimerText: 'AI 解读仅供参考，不作为诊断依据。',
      createdAt: '2026-12-29T10:00:00',
    }
  }
  const measured = [
    {
      itemCode: 'run50',
      itemName: '50 米跑',
      value: 8.0,
      unit: '秒',
      category: '速度',
      valueType: 'DECIMAL',
      decimalPlaces: 1,
      direction: 'LOWER_BETTER',
      sexScope: 'ALL',
      stageScope: 'ALL',
      standardSource: 'GB 2014',
      description: '50 米跑测试',
    },
  ]
  const ruleResult = [
    {
      itemCode: 'run50',
      itemName: '50 米跑',
      points: 86,
      weight: 0.4,
      contribution: 34.4,
      rangeLower: 8.0,
      rangeUpper: 8.1,
    },
  ]
  return {
    getLayeredReport: async () => ({
      testId: 12,
      batchId: 3,
      total: 95,
      grade: '良好',
      ruleSetId: 1,
      measured,
      ruleResult,
      ai: state.noAi ? null : ai(),
      conflicts: state.noAi ? [] : ai().conflicts,
    }),
    getQualityEvaluation: async () => ({ testId: 12, ai: state.noAi ? null : ai() }),
  }
})

beforeEach(() => {
  state.conflict = false
  state.fallback = false
  state.noAi = false
})

async function mountReport() {
  const wrapper = mount(StudentExtReport, { global: { plugins: [ElementPlus] } })
  await flushPromises()
  return wrapper
}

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

it('打印页脚仅打印显示，含三层结构、AI生成标识、模型名、Prompt 版本、生成时间与校验摘要', async () => {
  const wrapper = await mountReport()
  const footer = wrapper.find('.print-footer')
  expect(footer.exists()).toBe(true)
  expect(footer.classes()).toContain('print-only')
  const text = footer.text()

  // 三层结构 + 条目数/总分/等级
  expect(text).toContain('第一层 · 实测结果')
  expect(text).toContain('共 1 项实测记录')
  expect(text).toContain('第二层 · 规则计算结果')
  expect(text).toContain('1 项规则得分')
  expect(text).toContain('总分 95.0')
  expect(text).toContain('等级 良好')
  expect(text).toContain('第三层 · AI 参考建议')

  // 显式 AI 生成标识与生成元数据
  expect(footer.find('.ai-explicit-mark').text()).toBe('AI生成')
  expect(text).toContain('模型名：deepseek-v4.1-flash')
  expect(text).toContain('Prompt 版本：report-explain-v1')
  expect(text).toContain('生成时间：2026-12-29 10:00')

  // 校验摘要：状态/冲突/回退/内容摘要
  expect(text).toContain('校验摘要')
  expect(text).toContain('SUCCESS（AI 生成完成）')
  expect(text).toContain('数值冲突')
  expect(text).toContain('0 项（无数值冲突）')
  expect(text).toContain('未回退')
  expect(text).toContain('内容摘要（SHA-256）')
  expect(text).toContain('sha256-demo-digest-0001')

  // 页面操作按钮仍带 no-print，打印时由 @media print 隐藏
  expect(wrapper.findAll('.no-print').length).toBeGreaterThan(0)
  wrapper.unmount()
})

it('冲突场景打印页脚展示冲突数量、回退校验与冲突明细', async () => {
  state.conflict = true
  const wrapper = await mountReport()
  const footer = wrapper.find('.print-footer')
  const text = footer.text()

  expect(footer.find('.ai-explicit-mark').text()).toBe('AI生成')
  expect(text).toContain('CONFLICT（存在数值冲突）')
  expect(text).toContain('1 项（仅提示，以规则层为准）')
  expect(text).toContain('冲突仅提示，不采信冲突数值')
  expect(text).toContain('冲突明细')
  expect(text).toContain('run50')
  expect(text).toMatch(/模型声称\s*100，规则实际\s*95/)
  expect(text).toContain('分值不同')
  expect(text).toContain('sha256-demo-digest-0001')
  wrapper.unmount()
})

it('纯规则回退场景打印页脚明确标注非AI生成与回退校验', async () => {
  state.fallback = true
  const wrapper = await mountReport()
  const footer = wrapper.find('.print-footer')
  const text = footer.text()

  expect(footer.find('.ai-explicit-mark').text()).toBe('纯规则回退（非AI生成）')
  expect(text).toContain('模型名：—（规则模板）')
  expect(text).toContain('Prompt 版本：report-explain-v1')
  expect(text).toContain('生成时间：2026-12-29 10:00')
  expect(text).toContain('FALLBACK_RULE（纯规则回退）')
  expect(text).toContain('纯规则回退，未包含大模型生成内容')
  expect(text).toContain('0 项（无数值冲突）')
  expect(text).toContain('sha256-demo-digest-0001')
  wrapper.unmount()
})

it('尚无 AI 输出时打印页脚明确说明无模型信息与校验摘要', async () => {
  state.noAi = true
  const wrapper = await mountReport()
  const footer = wrapper.find('.print-footer')
  expect(footer.exists()).toBe(true)
  const text = footer.text()

  expect(footer.find('.ai-explicit-mark').text()).toBe('尚无 AI 参考建议')
  expect(text).toContain('0 份 · 尚无 AI 参考建议')
  expect(text).toContain('尚未生成 AI 参考建议，无模型名、Prompt 版本与生成时间。')
  expect(text).toContain('校验摘要')
  expect(text).toContain('尚无 AI 输出：无 AI 状态、数值冲突、回退/降级与内容摘要可校验')
  expect(text).not.toContain('deepseek-v4.1-flash')
  expect(text).not.toContain('sha256-demo-digest-0001')
  expect(text).not.toContain('report-explain-v1')

  // 屏幕态第三层的空态说明保持不回归
  expect(wrapper.text()).toContain('尚未生成 AI 参考解读')
  wrapper.unmount()
})
