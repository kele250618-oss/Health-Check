import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElSelect } from 'element-plus'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminAnalytics from '@/views/admin/AdminAnalytics.vue'
import type { AdminAnalyticsResponse } from '@/api/types'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  getAdminAnalytics: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
  useRoute: () => ({ query: {} }),
}))

vi.mock('@/api/analytics', () => ({
  getAdminAnalytics: mocks.getAdminAnalytics,
}))

vi.mock('@/components/EChart.vue', () => ({
  default: {
    name: 'EChartStub',
    props: ['option', 'height', 'ariaLabel', 'ariaDescription', 'dataTable', 'exportName'],
    template: '<div class="echart-stub" />',
  },
}))

const gbLevel = {
  levelsEnabled: true,
  maxTotal: 120,
  gradeBands: [
    { name: '优秀', minTotal: 90 },
    { name: '良好', minTotal: 80 },
    { name: '及格', minTotal: 60 },
    { name: '不及格', minTotal: 0 },
  ],
}

const demoLevel = { levelsEnabled: false, maxTotal: 100, gradeBands: [] }

function makeData(overrides: Partial<AdminAnalyticsResponse> = {}): AdminAnalyticsResponse {
  return {
    generatedAt: '2026-12-26T01:00:00',
    selectedRuleSetId: 2,
    selectedTerm: null,
    selectedClassId: null,
    dimension: 'CLASS',
    ruleSet: {
      id: 2,
      code: 'GB_2014',
      name: '国家学生体质健康标准（2014年修订）',
      version: 1,
      demo: false,
      levelInfo: gbLevel,
    },
    sample: {
      totalStudents: 7,
      exempt: 1,
      pendingExemption: 0,
      expected: 6,
      tested: 6,
      validPublished: 6,
      pendingMakeup: 0,
    },
    metrics: {
      completionRate: { value: 1, numerator: 6, denominator: 6 },
      passRate: { value: 0.8333, numerator: 5, denominator: 6 },
      goodRate: { value: 0.5, numerator: 3, denominator: 6 },
      excellentRate: { value: 0.3333, numerator: 2, denominator: 6 },
      failRate: { value: 0.1667, numerator: 1, denominator: 6 },
      averageTotal: 82.5,
      note: null,
    },
    distributions: {
      grades: [
        { name: '优秀', count: 2, ratio: 0.3333 },
        { name: '良好', count: 3, ratio: 0.5 },
        { name: '及格', count: 1, ratio: 0.1667 },
        { name: '不及格', count: 0, ratio: 0 },
      ],
      scoreBands: [
        { name: '0–59.9', count: 0, ratio: 0 },
        { name: '60–69.9', count: 1, ratio: 0.1667 },
        { name: '70–79.9', count: 1, ratio: 0.1667 },
        { name: '80–89.9', count: 2, ratio: 0.3333 },
        { name: '90–99.9', count: 1, ratio: 0.1667 },
        { name: '100–109.9', count: 1, ratio: 0.1667 },
        { name: '110–120', count: 0, ratio: 0 },
      ],
    },
    items: [
      {
        itemCode: 'run50',
        itemName: '50 米跑',
        unit: 's',
        applicable: 6,
        n: 6,
        missing: 0,
        averagePoints: 82.5,
        passRate: { value: 0.8333, numerator: 5, denominator: 6 },
      },
      {
        itemCode: 'jump',
        itemName: '立定跳远',
        unit: 'cm',
        applicable: 6,
        n: 6,
        missing: 0,
        averagePoints: 88,
        passRate: { value: 1, numerator: 6, denominator: 6 },
      },
    ],
    groups: [
      {
        groupId: 1,
        key: '1',
        label: '2024级 社会体育指导与管理 1 班',
        subLabel: '2024-2025 · 社会体育指导与管理',
        sample: {
          totalStudents: 7,
          exempt: 1,
          pendingExemption: 0,
          expected: 6,
          tested: 6,
          validPublished: 6,
          pendingMakeup: 0,
        },
        passRate: { value: 0.8333, numerator: 5, denominator: 6 },
        goodRate: { value: 0.5, numerator: 3, denominator: 6 },
        excellentRate: { value: 0.3333, numerator: 2, denominator: 6 },
        averageTotal: 82.5,
        suppressed: false,
      },
    ],
    ruleSetCoverage: [
      {
        id: 2,
        code: 'GB_2014',
        name: '国家学生体质健康标准（2014年修订）',
        version: 1,
        enabled: true,
        demo: false,
        levelsEnabled: true,
        batchCount: 1,
        classCount: 1,
        validPublished: 6,
      },
      {
        id: 1,
        code: 'DEMO_2024',
        name: '演示规则（程序联调模拟数据）',
        version: 1,
        enabled: true,
        demo: true,
        levelsEnabled: false,
        batchCount: 1,
        classCount: 1,
        validPublished: 4,
      },
    ],
    dataQuality: { students: 7, missingSex: 0, missingGrade: 1 },
    modelQuality: {
      reportsCompleted: 4,
      reportsFallback: 2,
      reportsPending: 0,
      reportsSuperseded: 1,
      aiCalls: 5,
      aiFallbacks: 2,
      aiConflicts: 1,
    },
    classes: [{ id: 1, label: '2024级 社会体育指导与管理 1 班 · 2024-2025' }],
    ruleSets: [
      { id: 2, label: '国家学生体质健康标准（2014年修订） · GB_2014 v1' },
      { id: 1, label: '演示规则（程序联调模拟数据） · DEMO_2024 v1（模拟数据）' },
    ],
    terms: ['2026-2027 学年第一学期'],
    suppressed: false,
    suppressionReason: null,
    notes: [
      '统计范围为当前已发布版本；草稿、归档与已替代修订不纳入。',
      '有效样本：当前发布版总分非空且未批准免测的学生；比例分母均为有效样本数。',
    ],
    ...overrides,
  }
}

async function mountPage(data: AdminAnalyticsResponse) {
  mocks.getAdminAnalytics.mockResolvedValue(data)
  const wrapper = mount(AdminAnalytics, {
    global: { plugins: [ElementPlus] },
  })
  await flushPromises()
  return wrapper
}

describe('管理员全局统计分析页', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('展示 KPI、等级构成、分数段、单项率、分组对比与规则版本覆盖，不展示个人明细', async () => {
    const wrapper = await mountPage(makeData())

    expect(mocks.getAdminAnalytics).toHaveBeenCalledTimes(1)
    expect(wrapper.findAll('.metric')).toHaveLength(7)
    // KPI 标签与数值（后端 Rate 0~1 → 1 位百分数；样本数带“人”）
    expect(wrapper.findAll('.metric__label').map((label) => label.text().trim())).toEqual([
      '有效样本 n',
      '应测',
      '已测',
      '免测',
      '待补测',
      '及格率',
      '优秀率',
    ])
    const metricValue = (label: string) =>
      wrapper
        .findAll('.metric')
        .find((card) => card.find('.metric__label').text().trim() === label)
        ?.find('.metric__value')
        .text()
        .replace(/\s+/g, '')
    expect(metricValue('有效样本 n')).toBe('6人')
    expect(metricValue('应测')).toBe('6人')
    expect(metricValue('已测')).toBe('6人')
    expect(metricValue('免测')).toBe('1人')
    expect(metricValue('待补测')).toBe('0人')
    expect(metricValue('及格率')).toBe('83.3%')
    expect(metricValue('优秀率')).toBe('33.3%')
    const titles = wrapper.findAll('.chart-card h2').map((item) => item.text())
    expect(titles).toEqual(
      expect.arrayContaining(['等级构成', '总分数段', '单项得分≥60 比例', '各分组及格率', '规则版本覆盖']),
    )
    expect(wrapper.text()).toContain('国家学生体质健康标准（2014年修订）')
    expect(wrapper.text()).toContain('不展示个人排名')
    expect(wrapper.text()).toContain('分组数 1')
    // 治理区：规则版本覆盖、模型质量、数据质量
    expect(wrapper.text()).toContain('规则版本覆盖')
    expect(wrapper.text()).toContain('模型与报告质量（聚合）')
    expect(wrapper.text()).toContain('数据质量')
    expect(wrapper.text()).not.toContain('student_')
    expect(wrapper.text()).not.toContain('学生甲')
    expect(wrapper.text()).not.toContain('名次')
    expect(wrapper.text()).not.toContain('排行')
    const charts = wrapper.findAllComponents({ name: 'EChartStub' })
    expect(charts).toHaveLength(5)
    // 逐图 PNG 导出文件名带：图表名、规则版本、筛选范围（学期/班级/维度）与生成时间
    const exportNames = charts.map((chart) => chart.props('exportName') as string)
    expect(exportNames[0]).toContain('全校等级构成')
    for (const name of exportNames) {
      expect(name).toMatch(/\.png$/)
      expect(name).toContain('GB_2014-v1')
      expect(name).toContain('全部学期')
      expect(name).toContain('全部班级')
      expect(name).toContain('按班级')
      expect(name).toContain('20261226-0100')
      expect(name).not.toMatch(/[\\/:*?"<>|]/)
    }
    expect(mocks.push).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('规则版本覆盖为单系列横向条形图，不绘制整块轴阴影；其余图表保留轻量 shadow 轴提示', async () => {
    const wrapper = await mountPage(makeData())
    const charts = wrapper.findAllComponents({ name: 'EChartStub' })
    expect(charts).toHaveLength(5)
    const tooltips = charts.map((chart) => {
      const option = chart.props('option') as {
        tooltip?: { trigger?: string; axisPointer?: { type?: string }; formatter?: unknown }
      }
      return option.tooltip
    })
    // 等级构成、分数段、单项率、分组对比：保留 axis 触发 + shadow（配合低透明度 hoverBand）
    expect(tooltips.slice(0, 4).every((t) => t?.trigger === 'axis' && t?.axisPointer?.type === 'shadow')).toBe(true)
    // 规则版本覆盖：数据框仍为 axis 触发 + 原 formatter，但轴指示器为 none，避免整块阴影覆盖铺满轴宽的条形
    expect(tooltips[4]?.trigger).toBe('axis')
    expect(tooltips[4]?.axisPointer).toEqual({ type: 'none' })
    expect(typeof tooltips[4]?.formatter).toBe('function')
    wrapper.unmount()
  })

  it('筛选条件变化后按当前条件重新加载（规则版本/学期/班级/聚合维度）', async () => {
    const wrapper = await mountPage(makeData())
    expect(mocks.getAdminAnalytics).toHaveBeenLastCalledWith({
      ruleSetId: null,
      term: null,
      classId: null,
      dimension: 'CLASS',
    })

    const selects = wrapper.findAllComponents(ElSelect)
    expect(selects).toHaveLength(4)

    // 首次加载后 selectedRuleSetId 回填为 2，后续筛选沿用
    selects[1].vm.$emit('update:modelValue', '2026-2027 学年第一学期')
    selects[1].vm.$emit('change', '2026-2027 学年第一学期')
    await flushPromises()
    expect(mocks.getAdminAnalytics).toHaveBeenLastCalledWith({
      ruleSetId: 2,
      term: '2026-2027 学年第一学期',
      classId: null,
      dimension: 'CLASS',
    })

    selects[2].vm.$emit('update:modelValue', 1)
    selects[2].vm.$emit('change', 1)
    await flushPromises()
    expect(mocks.getAdminAnalytics).toHaveBeenLastCalledWith({
      ruleSetId: 2,
      term: '2026-2027 学年第一学期',
      classId: 1,
      dimension: 'CLASS',
    })

    selects[3].vm.$emit('update:modelValue', 'GRADE')
    selects[3].vm.$emit('change', 'GRADE')
    await flushPromises()
    expect(mocks.getAdminAnalytics).toHaveBeenLastCalledWith({
      ruleSetId: 2,
      term: '2026-2027 学年第一学期',
      classId: 1,
      dimension: 'GRADE',
    })

    selects[0].vm.$emit('update:modelValue', 1)
    selects[0].vm.$emit('change', 1)
    await flushPromises()
    expect(mocks.getAdminAnalytics).toHaveBeenLastCalledWith({
      ruleSetId: 1,
      term: '2026-2027 学年第一学期',
      classId: 1,
      dimension: 'GRADE',
    })
    wrapper.unmount()
  })

  it('打印本页调用 window.print；打印/导出入口带 no-print，图表卡片保留打印', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {})
    const wrapper = await mountPage(makeData())
    const printButton = wrapper.findAll('button').find((button) => button.text().includes('打印本页'))
    expect(printButton).toBeTruthy()
    expect(printButton!.classes()).toContain('no-print')
    await printButton!.trigger('click')
    expect(printSpy).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.analytics-toolbar').classes()).toContain('no-print')
    expect(wrapper.findAll('.chart-card').every((card) => !card.classes().includes('no-print'))).toBe(true)
    // 打印时仍保留范围/规则版本/生成时间等上下文
    expect(wrapper.find('.context-card').classes()).not.toContain('no-print')
    wrapper.unmount()
  })

  it('小样本抑制时隐藏 KPI 与分数图表，仍保留规则版本和模型治理信息', async () => {
    const wrapper = await mountPage(
      makeData({
        suppressed: true,
        suppressionReason: '有效已发布样本不足 5 人，已隐藏汇总指标与图表。',
        metrics: null,
        distributions: { grades: [], scoreBands: [] },
        items: [],
        groups: [],
        sample: {
          totalStudents: 5,
          exempt: 1,
          pendingExemption: 0,
          expected: 4,
          tested: 4,
          validPublished: 4,
          pendingMakeup: 0,
        },
      }),
    )

    expect(wrapper.findAll('.metric')).toHaveLength(0)
    expect(wrapper.text()).toContain('有效样本不足，已隐藏汇总指标与图表')
    expect(wrapper.text()).toContain('规则版本覆盖')
    expect(wrapper.text()).toContain('模型与报告质量（聚合）')
    expect(wrapper.text()).toContain('未设置年级')
    // 指标图（等级构成/分数段/单项率/分组对比）均不渲染；小样本抑制时也不提供任何图表 PNG 导出
    const charts = wrapper.findAllComponents({ name: 'EChartStub' })
    expect(charts).toHaveLength(1)
    expect(charts[0].props('exportName')).toBe('')
    for (const indicator of ['等级构成', '总分数段', '单项', '分组']) {
      expect(charts[0].props('exportName')).not.toContain(indicator)
    }
    const exportButton = wrapper.findAll('button').find((item) => item.text().includes('导出 CSV'))
    expect(exportButton?.attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('DEMO 规则不显示等级类指标与等级构成图，分组图改用有效样本数', async () => {
    const wrapper = await mountPage(
      makeData({
        selectedRuleSetId: 1,
        ruleSet: {
          id: 1,
          code: 'DEMO_2024',
          name: '演示规则（程序联调模拟数据）',
          version: 1,
          demo: true,
          levelInfo: demoLevel,
        },
        metrics: {
          completionRate: { value: 1, numerator: 6, denominator: 6 },
          passRate: null,
          goodRate: null,
          excellentRate: null,
          failRate: null,
          averageTotal: 79,
          note: '该规则版本未配置等级，不显示及格率、良好率、优秀率与等级构成。',
        },
        distributions: {
          grades: [],
          scoreBands: [{ name: '70–79.9', count: 6, ratio: 1 }],
        },
        groups: [
          {
            groupId: 1,
            key: '1',
            label: '2024级 社会体育指导与管理 1 班',
            subLabel: '2024-2025 · 社会体育指导与管理',
            sample: {
              totalStudents: 7,
              exempt: 1,
              pendingExemption: 0,
              expected: 6,
              tested: 6,
              validPublished: 6,
              pendingMakeup: 0,
            },
            passRate: null,
            goodRate: null,
            excellentRate: null,
            averageTotal: 79,
            suppressed: false,
          },
        ],
      }),
    )

    expect(wrapper.text()).toContain('该规则版本未配置等级')
    const titles = wrapper.findAll('.chart-card h2').map((item) => item.text())
    expect(titles).toContain('等级构成')
    expect(titles).toContain('各分组有效样本')
    expect(wrapper.findAll('.metric')).toHaveLength(5)
    expect(wrapper.findAllComponents({ name: 'EChartStub' })).toHaveLength(4)
    wrapper.unmount()
  })
})
