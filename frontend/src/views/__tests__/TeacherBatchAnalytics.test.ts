import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElSelect } from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import TeacherBatchAnalytics from '@/views/teacher/TeacherBatchAnalytics.vue'
import { ApiError } from '@/api/http'
import type { AnalyticsResponse, RuleLevelInfo } from '@/api/types'
import type { ChartDataTable } from '@/utils/chart'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  getBatchAnalytics: vi.fn(),
  listBatches: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: '1' }, query: {} }),
  useRouter: () => ({ push: mocks.push }),
  RouterLink: { name: 'RouterLink', props: ['to'], template: '<a><slot /></a>' },
}))

vi.mock('@/api/analytics', () => ({
  getBatchAnalytics: mocks.getBatchAnalytics,
}))

vi.mock('@/api/teacher', () => ({
  listBatches: mocks.listBatches,
}))

vi.mock('@/components/EChart.vue', () => ({
  default: {
    name: 'EChartStub',
    props: ['option', 'height', 'ariaLabel', 'ariaDescription', 'dataTable'],
    template: '<div class="echart-stub" />',
  },
}))

const gbLevelInfo: RuleLevelInfo = {
  levelsEnabled: true,
  maxTotal: 120,
  gradeBands: [
    { name: '优秀', minTotal: 90 },
    { name: '良好', minTotal: 80 },
    { name: '及格', minTotal: 60 },
    { name: '不及格', minTotal: 0 },
  ],
}

const demoLevelInfo: RuleLevelInfo = { levelsEnabled: false, maxTotal: 100, gradeBands: [] }

const batches = [
  { id: 1, classId: 1, className: '25计科专本7班', name: '2026 秋季体测', term: '2026-2027-1' },
  { id: 2, classId: 2, className: '25计科专本8班', name: '2026 秋季体测（8班）', term: '2026-2027-1' },
]

const gbAnalytics: AnalyticsResponse = {
  scope: { role: 'TEACHER', classId: 1, className: '25计科专本7班', batchId: 1, batchName: '2026 秋季体测', term: '2026-2027-1' },
  ruleSet: {
    id: 2,
    code: 'GB_2014',
    name: '国家学生体质健康标准（2014年修订）',
    version: 1,
    demo: false,
    levelInfo: gbLevelInfo,
  },
  generatedAt: '2026-12-26T00:40:00',
  sample: { totalStudents: 7, exempt: 1, pendingExemption: 0, expected: 6, tested: 6, validPublished: 6, pendingMakeup: 0 },
  metrics: {
    completionRate: { value: 1.0, numerator: 6, denominator: 6 },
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
    { itemCode: 'run50', itemName: '50 米跑', unit: 's', applicable: 6, n: 6, missing: 0, averagePoints: 82.5, passRate: { value: 0.8333, numerator: 5, denominator: 6 } },
    { itemCode: 'jump', itemName: '立定跳远', unit: 'cm', applicable: 6, n: 6, missing: 0, averagePoints: 88.0, passRate: { value: 1.0, numerator: 6, denominator: 6 } },
    { itemCode: 'pullup', itemName: '引体向上', unit: '次', applicable: 6, n: 4, missing: 2, averagePoints: 61.0, passRate: { value: 0.5, numerator: 2, denominator: 4 } },
    { itemCode: 'vital', itemName: '肺活量', unit: 'ml', applicable: 6, n: 0, missing: 6, averagePoints: null, passRate: null },
  ],
  suppressed: false,
  suppressionReason: null,
  dataQuality: { students: 7, missingSex: 0, missingGrade: 1 },
  notes: [
    '统计范围为当前已发布版本；草稿、归档与已替代修订不纳入。',
    '有效样本：当前发布版总分非空且未批准免测的学生；比例分母均为有效样本数。',
  ],
}

const demoAnalytics: AnalyticsResponse = {
  scope: { role: 'TEACHER', classId: 1, className: '25计科专本7班', batchId: 1, batchName: '2026 秋季演示批次', term: '2026-2027-1' },
  ruleSet: { id: 1, code: 'DEMO_2024', name: 'DEMO 演示规则', version: 1, demo: true, levelInfo: demoLevelInfo },
  generatedAt: '2026-12-26T00:40:00',
  sample: { totalStudents: 7, exempt: 1, pendingExemption: 0, expected: 6, tested: 6, validPublished: 6, pendingMakeup: 0 },
  metrics: {
    completionRate: { value: 1.0, numerator: 6, denominator: 6 },
    passRate: null,
    goodRate: null,
    excellentRate: null,
    failRate: null,
    averageTotal: 82.5,
    note: '该规则版本未配置等级，不显示及格率、良好率、优秀率与等级构成。',
  },
  distributions: {
    grades: [],
    scoreBands: [
      { name: '0–59.9', count: 0, ratio: 0 },
      { name: '60–69.9', count: 1, ratio: 0.1667 },
      { name: '70–79.9', count: 2, ratio: 0.3333 },
      { name: '80–89.9', count: 2, ratio: 0.3333 },
      { name: '90–100', count: 1, ratio: 0.1667 },
    ],
  },
  items: [
    { itemCode: 'run50', itemName: '50 米跑', unit: 's', applicable: 6, n: 6, missing: 0, averagePoints: 82.5, passRate: { value: 0.8333, numerator: 5, denominator: 6 } },
    { itemCode: 'jump', itemName: '立定跳远', unit: 'cm', applicable: 6, n: 6, missing: 0, averagePoints: 85.0, passRate: { value: 0.8333, numerator: 5, denominator: 6 } },
  ],
  suppressed: false,
  suppressionReason: null,
  dataQuality: { students: 7, missingSex: 0, missingGrade: 1 },
  notes: [
    '统计范围为当前已发布版本；草稿、归档与已替代修订不纳入。',
    '该规则版本未配置等级，等级构成与等级类比率不显示。',
  ],
}

const suppressedAnalytics: AnalyticsResponse = {
  scope: { role: 'TEACHER', classId: 1, className: '25计科专本7班', batchId: 1, batchName: '2026 秋季体测', term: '2026-2027-1' },
  ruleSet: { id: 2, code: 'GB_2014', name: '国家学生体质健康标准（2014年修订）', version: 1, demo: false, levelInfo: gbLevelInfo },
  generatedAt: '2026-12-26T00:40:00',
  sample: { totalStudents: 5, exempt: 1, pendingExemption: 0, expected: 4, tested: 4, validPublished: 4, pendingMakeup: 0 },
  metrics: null,
  distributions: { grades: [], scoreBands: [] },
  items: [],
  suppressed: true,
  suppressionReason: '有效已发布样本不足 5 人，已隐藏汇总指标与图表。',
  dataQuality: { students: 5, missingSex: 0, missingGrade: 0 },
  notes: ['统计范围为当前已发布版本；草稿、归档与已替代修订不纳入。'],
}

const emptyAnalytics: AnalyticsResponse = {
  ...suppressedAnalytics,
  sample: { totalStudents: 5, exempt: 1, pendingExemption: 0, expected: 4, tested: 0, validPublished: 0, pendingMakeup: 4 },
  suppressionReason: '当前暂无有效的已发布成绩，无法生成统计。',
}

function mountPage() {
  return mount(TeacherBatchAnalytics, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  })
}

function flat(wrapper: ReturnType<typeof mountPage>): string {
  return wrapper.text().replace(/\s+/g, ' ')
}

function metricLabelTexts(wrapper: ReturnType<typeof mountPage>): string[] {
  return wrapper.findAll('.metric__label').map((label) => label.text().trim())
}

function metric(wrapper: ReturnType<typeof mountPage>, label: string) {
  const card = wrapper.findAll('.metric').find((item) => item.find('.metric__label').text().trim() === label)
  expect(card, `KPI「${label}」应存在`).toBeTruthy()
  return {
    value: card!.find('.metric__value').text().replace(/\s+/g, ''),
    hint: card!.find('.metric__hint').text(),
  }
}

function findButton(wrapper: ReturnType<typeof mountPage>, text: string) {
  const normalized = text.replace(/\s+/g, '')
  const button = wrapper.findAll('button').find((item) => item.text().replace(/\s+/g, '') === normalized)
  expect(button, `按钮「${text}」应存在`).toBeTruthy()
  return button!
}

describe('TeacherBatchAnalytics 教师班级/批次分析', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.listBatches.mockResolvedValue(batches)
    mocks.getBatchAnalytics.mockResolvedValue(gbAnalytics)
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('有等级配置：展示 6 项 KPI、等级构成/总分数段/单项达成率与 n/规则版本/生成时间，且不展示个人明细或名次', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    expect(mocks.getBatchAnalytics).toHaveBeenCalledWith(1)
    expect(mocks.listBatches).toHaveBeenCalledTimes(1)

    // KPI 与分子/分母提示
    expect(metricLabelTexts(wrapper)).toEqual(['应测', '已测', '免测', '待补测', '及格率', '优秀率'])
    expect(metric(wrapper, '应测')).toEqual({ value: '6人', hint: '班级 7 人 − 免测 1 人' })
    expect(metric(wrapper, '已测')).toEqual({ value: '6人', hint: '完成率 100.0% · 已测 6 / 应测 6 人' })
    expect(metric(wrapper, '免测')).toEqual({ value: '1人', hint: '免测审核通过，不计入应测' })
    expect(metric(wrapper, '待补测')).toEqual({ value: '0人', hint: '已全部完成' })
    expect(metric(wrapper, '及格率')).toEqual({
      value: '83.3%',
      hint: '达到「及格」及以上 5 / 6 人（阈值 ≥ 60 分）',
    })
    expect(metric(wrapper, '优秀率')).toEqual({
      value: '33.3%',
      hint: '「优秀」等级 2 / 6 人（阈值 ≥ 90 分）',
    })

    const text = flat(wrapper)
    expect(text).toContain('2026 秋季体测')
    expect(text).toContain('25计科专本7班')
    expect(text).toContain('GB_2014 v1')
    expect(text).toContain('有效样本 n')
    expect(text).toContain('平均总分')
    expect(text).toContain('82.5 分')
    expect(text).toContain('规则满分')
    expect(text).toContain('120 分')
    expect(text).toContain('未设置性别 0 人')
    expect(text).toContain('未设置年级 1 人')
    expect(text).toContain('在册学生 7 人')
    expect(text).toContain('生成时间 2026-12-26 00:40')
    expect(text).toContain('数据范围')
    expect(text).toContain('当前已发布版本')
    expect(text).toContain('统计范围为当前已发布版本')
    expect(text).toContain('指标口径：应测 = 班级学生数 − 已批准免测')
    // 不展示学生个人明细或名次
    expect(text).not.toContain('名次')
    expect(text).not.toContain('排行')
    expect(text).not.toContain('学生甲')

    // 三张图表：等级构成、总分数段、单项得分≥60 比例
    const charts = wrapper.findAllComponents({ name: 'EChartStub' })
    expect(charts).toHaveLength(3)
    expect(charts.map((chart) => chart.props('ariaLabel'))).toEqual([
      '等级构成条形图',
      '总分数段分布条形图',
      '各单项得分达到 60 分比例条形图',
    ])

    // 1) 等级构成
    const gradeOption = charts[0].props('option') as {
      xAxis: { data: string[] }
      series: { data: { value: number }[] }[]
      tooltip: { formatter: (params: { dataIndex: number }[]) => string }
    }
    expect(gradeOption.xAxis.data).toEqual(['优秀', '良好', '及格', '不及格'])
    expect(gradeOption.series[0].data.map((item) => item.value)).toEqual([2, 3, 1, 0])
    const gradeTooltip = gradeOption.tooltip.formatter([{ dataIndex: 0 }])
    expect(gradeTooltip).toContain('优秀')
    expect(gradeTooltip).toContain('人数：2 人')
    expect(gradeTooltip).toContain('占比：33.3%（n=6）')
    expect(gradeTooltip).toContain('等级阈值：≥ 90 分')
    const gradeTable = charts[0].props('dataTable') as ChartDataTable
    expect(gradeTable.caption).toContain('有效样本 n=6')
    expect(gradeTable.caption).toContain('GB_2014 v1')
    expect(gradeTable.rows).toHaveLength(4)
    expect(gradeTable.rows[0]).toMatchObject({ name: '优秀', count: '2 人', share: '33.3%', threshold: '≥ 90' })
    expect(charts[0].props('ariaDescription')).toContain('等级构成（有效样本 n=6）：优秀 2 人（33.3%）')

    // 2) 总分数段
    const bandOption = charts[1].props('option') as {
      xAxis: { data: string[]; axisLabel: { rotate: number } }
      series: { data: { value: number }[] }[]
      tooltip: { formatter: (params: { dataIndex: number }[]) => string }
    }
    expect(bandOption.xAxis.data).toHaveLength(7)
    expect(bandOption.xAxis.data[0]).toBe('0–59.9')
    expect(bandOption.xAxis.data[6]).toBe('110–120')
    expect(bandOption.xAxis.axisLabel.rotate).toBe(30)
    expect(bandOption.series[0].data.map((item) => item.value)).toEqual([0, 1, 1, 2, 1, 1, 0])
    expect(bandOption.tooltip.formatter([{ dataIndex: 3 }])).toContain('人数：2 人')
    expect(bandOption.tooltip.formatter([{ dataIndex: 3 }])).toContain('占比：33.3%（n=6）')
    const bandTable = charts[1].props('dataTable') as ChartDataTable
    expect(bandTable.rows).toHaveLength(7)
    expect(bandTable.caption).toContain('满分 120 分')
    expect(charts[1].props('ariaDescription')).toContain('总分数段分布（有效样本 n=6，满分 120 分）')

    // 3) 单项得分 ≥60 比例：按达成率升序、缺测项最后且不补 0
    const itemOption = charts[2].props('option') as {
      yAxis: { data: string[]; inverse: boolean }
      series: { data: { value: number | null }[] }[]
      tooltip: { formatter: (params: { dataIndex: number }[]) => string }
    }
    expect(itemOption.yAxis.inverse).toBe(true)
    expect(itemOption.yAxis.data).toEqual(['引体向上', '50 米跑', '立定跳远', '肺活量（未测）'])
    expect(itemOption.series[0].data.map((item) => item.value)).toEqual([50, 83.3, 100, null])
    expect(itemOption.series[0].data[3].value).not.toBe(0)

    const pullupTooltip = itemOption.tooltip.formatter([{ dataIndex: 0 }])
    expect(pullupTooltip).toContain('引体向上（单位 次）')
    expect(pullupTooltip).toContain('有效得分人数 n：4 人（适用 6 人，缺测 2 人）')
    expect(pullupTooltip).toContain('缺测不进入分母、不补 0')
    expect(pullupTooltip).toContain('得分 ≥60 人数：2 / 4 人')
    expect(pullupTooltip).toContain('得分 ≥60 比例：50.0%')
    expect(pullupTooltip).toContain('平均得分：61.0 分')
    const vitalTooltip = itemOption.tooltip.formatter([{ dataIndex: 3 }])
    expect(vitalTooltip).toContain('无有效得分，不计算比例')
    expect(vitalTooltip).not.toContain('0.0%')

    const itemTable = charts[2].props('dataTable') as ChartDataTable
    expect(itemTable.caption).toContain('缺测不进入分母、不补 0')
    const pullupRow = itemTable.rows.find((row) => row.itemName === '引体向上（次）')!
    expect(pullupRow).toMatchObject({
      applicable: '6 人',
      n: '4 人',
      missing: '2 人',
      pass: '2 / 4',
      passRate: '50.0%',
      average: '61.0 分',
    })
    const vitalRow = itemTable.rows.find((row) => row.itemName === '肺活量（ml）')!
    expect(vitalRow).toMatchObject({ applicable: '6 人', n: '0 人', missing: '6 人', pass: '—', passRate: '无有效得分', average: '—' })
    const itemDescription = charts[2].props('ariaDescription') as string
    expect(itemDescription).toContain('引体向上有效得分 4 人（适用 6 人，缺测 2 人）')
    expect(itemDescription).toContain('得分≥60 为 2/4 人（50.0%）')
    expect(itemDescription).toContain('肺活量有效得分 0 人（适用 6 人，缺测 6 人），无有效得分，不计算比例')

    // 所有图表卡片均标注 n / 规则版本 / 生成时间 / 数据范围
    const metas = wrapper.findAll('.chart-meta')
    expect(metas).toHaveLength(3)
    for (const meta of metas) {
      const metaText = meta.text().replace(/\s+/g, ' ')
      expect(metaText).toContain('有效样本 n = 6')
      expect(metaText).toContain('GB_2014 v1')
      expect(metaText).toContain('生成时间 2026-12-26 00:40')
      expect(metaText).toContain('数据范围：当前已发布版本')
    }
    wrapper.unmount()
  })

  it('DEMO/未配置等级：不显示及格率与优秀率 KPI、不渲染等级构成图，仅保留分数段与单项图', async () => {
    mocks.getBatchAnalytics.mockResolvedValue(demoAnalytics)
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    expect(metricLabelTexts(wrapper)).toEqual(['应测', '已测', '免测', '待补测'])
    const text = flat(wrapper)
    expect(text).toContain('该规则版本未配置等级')
    expect(text).toContain('DEMO 模拟规则')
    expect(text).toContain('不展示等级构成、及格率与优秀率')
    expect(text).toContain('DEMO_2024 v1')
    expect(text).toContain('未配置等级')

    const charts = wrapper.findAllComponents({ name: 'EChartStub' })
    expect(charts).toHaveLength(2)
    expect(charts.map((chart) => chart.props('ariaLabel'))).toEqual([
      '总分数段分布条形图',
      '各单项得分达到 60 分比例条形图',
    ])
    // 等级构成位置显示未配置说明
    const gradeCard = wrapper.findAll('.chart-card')[0]
    expect(gradeCard.text()).toContain('该规则版本未配置等级')
    expect(gradeCard.find('.echart-stub').exists()).toBe(false)
    wrapper.unmount()
  })

  it('小样本（suppressed=true）：整块隐藏 KPI 与图表，显示“样本不足，已隐藏”与后端原因', async () => {
    mocks.getBatchAnalytics.mockResolvedValue(suppressedAnalytics)
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    const text = flat(wrapper)
    expect(text).toContain('样本不足，已隐藏')
    expect(text).toContain('有效已发布样本不足 5 人，已隐藏汇总指标与图表。')
    expect(text).toContain('完成情况可到批次工作台查看')
    expect(text).toContain('样本不足仅为保护隐私，不代表无数据')
    expect(wrapper.findAll('button').find((b) => b.text().includes('打印本页'))!.attributes('disabled')).toBeDefined()
    expect(wrapper.findAll('button').find((b) => b.text().includes('导出 CSV'))!.attributes('disabled')).toBeDefined()
    expect(wrapper.findAll('.metric')).toHaveLength(0)
    expect(wrapper.find('.kpi-grid').exists()).toBe(false)
    expect(wrapper.findAll('.chart-card')).toHaveLength(0)
    expect(wrapper.findAllComponents({ name: 'EChartStub' })).toHaveLength(0)
    // 不展示 KPI 数值或图表标题
    expect(text).not.toContain('及格率')
    expect(text).not.toContain('优秀率')
    expect(text).not.toContain('应测')
    expect(text).not.toContain('平均总分')
    expect(text).not.toContain('等级构成')
    expect(text).not.toContain('总分数段')
    wrapper.unmount()
  })

  it('0 人样本（suppressed=true）：显示空态与后端原因，不以 0% 代替无数据', async () => {
    mocks.getBatchAnalytics.mockResolvedValue(emptyAnalytics)
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    const text = flat(wrapper)
    expect(text).toContain('暂无有效的已发布成绩')
    expect(text).toContain('当前暂无有效的已发布成绩，无法生成统计。')
    expect(text).toContain('样本不足，已隐藏')
    expect(text).toContain('不以 0% 代替“无数据”')
    expect(wrapper.findAll('.metric')).toHaveLength(0)
    expect(wrapper.findAllComponents({ name: 'EChartStub' })).toHaveLength(0)
    expect(text).not.toContain('0.0%')
    expect(text).not.toContain('及格率')
    expect(text).not.toContain('优秀率')
    wrapper.unmount()
  })

  it('接口失败显示错误态并可重试；403 提示后端错误信息', async () => {
    mocks.getBatchAnalytics.mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', '无权访问该批次'))
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    expect(flat(wrapper)).toContain('班级分析数据加载失败')
    expect(flat(wrapper)).toContain('无权访问该批次')
    expect(wrapper.findAllComponents({ name: 'EChartStub' })).toHaveLength(0)

    await wrapper.find('.state-panel__retry').trigger('click')
    await flushPromises()
    await nextTick()

    expect(mocks.getBatchAnalytics).toHaveBeenCalledTimes(2)
    expect(wrapper.findAllComponents({ name: 'EChartStub' })).toHaveLength(3)
    wrapper.unmount()
  })

  it('可切换授权批次、返回批次与返回教学工作台；刷新重新请求分析', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    const select = wrapper.findComponent(ElSelect)
    expect(select.exists()).toBe(true)
    expect(select.props('modelValue')).toBe(1)
    expect(flat(wrapper)).toContain('2026 秋季体测 · 25计科专本7班')

    select.vm.$emit('change', 2)
    await nextTick()
    expect(mocks.push).toHaveBeenCalledWith('/teacher/batches/2/analytics')

    mocks.push.mockClear()
    await findButton(wrapper, '返回批次工作台').trigger('click')
    expect(mocks.push).toHaveBeenCalledWith('/teacher/batches/1')

    mocks.push.mockClear()
    await findButton(wrapper, '返回教学工作台').trigger('click')
    expect(mocks.push).toHaveBeenCalledWith('/teacher')

    await findButton(wrapper, '刷新').trigger('click')
    await flushPromises()
    expect(mocks.getBatchAnalytics).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })
})
