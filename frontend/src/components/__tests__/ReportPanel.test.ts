import { mount } from '@vue/test-utils'
import { ElIcon } from 'element-plus'
import { describe, expect, it } from 'vitest'
import ReportPanel from '@/components/ReportPanel.vue'
import type { ReportResponse } from '@/api/types'

function report(overrides: Partial<ReportResponse> = {}): ReportResponse {
  return {
    id: 1,
    testId: 1,
    status: 'FALLBACK',
    modelName: 'template-v1',
    promptVersion: 'v1',
    fallbackReason: 'EXTERNAL_DISABLED',
    errorDetail: '外部模型调用默认关闭（配置模型：offline-demo-model），使用固定模板',
    content: {
      focus: 'run50',
      strength: 'jump',
      facts: ['F1', 'F2'],
      tip: 'T01',
      summary: '立定跳远表现相对较好，可优先关注50 米跑。',
      source: 'TEMPLATE',
      resolved: {
        facts: [
          { code: 'F1', kind: 'CURRENT', itemCode: 'run50', itemName: '50 米跑', points: '80.0', text: '50 米跑：80.0 分' },
          { code: 'F2', kind: 'CURRENT', itemCode: 'jump', itemName: '立定跳远', points: '90.0', text: '立定跳远：90.0 分' },
        ],
        focusName: '50 米跑',
        strengthName: '立定跳远',
        tipTitle: '短跑专项练习',
        tipText: '可采用 30 米加速跑与短距离间歇跑。',
      },
    },
    reviewedAt: '2026-12-24T18:30:00',
    createdAt: '2026-12-24T18:29:00',
    updatedAt: '2026-12-24T18:29:00',
    ...overrides,
  }
}

describe('ReportPanel 报告预览与回退展示', () => {
  it('模板回退报告：显示回退标识、事实编号、程序填入的分数与建议原文', () => {
    const wrapper = mount(ReportPanel, { global: { components: { ElIcon } }, props: { report: report(), demo: true, showTechnical: true } })
    const text = wrapper.text()
    expect(text).toContain('固定模板报告')
    expect(text).toContain('模拟数据')
    expect(text).toContain('立定跳远表现相对较好，可优先关注50 米跑。')
    expect(text).toContain('F1')
    expect(text).toContain('50 米跑：80.0 分')
    expect(text).toContain('F2')
    expect(text).toContain('立定跳远：90.0 分')
    expect(text).toContain('T01')
    expect(text).toContain('短跑专项练习')
    expect(text).toContain('可采用 30 米加速跑与短距离间歇跑。')
    expect(text).toContain('外部模型默认关闭，已使用固定模板')
    expect(text).toContain('教师已预览复核')
  })

  it('模型报告：显示模型生成标识与校验说明，不显示回退文案', () => {
    const modelReport = report({
      status: 'COMPLETED',
      modelName: 'fake-model',
      fallbackReason: null,
      errorDetail: null,
      content: { ...report().content!, source: 'MODEL', summary: '立定跳远表现较好，可优先关注短跑表现。' },
    })
    const wrapper = mount(ReportPanel, { global: { components: { ElIcon } }, props: { report: modelReport, showTechnical: true } })
    const text = wrapper.text()
    expect(text).toContain('模型生成报告')
    expect(text).toContain('已通过字段、事实归属、强弱排序与建议白名单校验')
    expect(text).not.toContain('固定模板报告')
    expect(text).not.toContain('外部模型默认关闭')
  })

  it('待生成中显示加载状态；未生成时显示空状态并允许通过插槽触发操作', () => {
    const pending = mount(ReportPanel, { global: { components: { ElIcon } }, props: { report: report({ status: 'PENDING', content: null }) } })
    expect(pending.text()).toContain('报告生成中')

    const empty = mount(ReportPanel, { global: { components: { ElIcon } },
      props: { report: null },
      slots: { 'empty-action': '<button class="gen-btn">生成解释报告</button>' },
    })
    expect(empty.text()).toContain('尚未生成解释报告')
    expect(empty.find('.gen-btn').exists()).toBe(true)
  })
})
