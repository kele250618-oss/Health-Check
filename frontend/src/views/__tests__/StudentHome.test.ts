import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import StudentHome from '@/views/student/StudentHome.vue'
import { useAuthStore } from '@/stores/auth'
import type { ChartDataTable } from '@/utils/chart'
import type { RuleLevelInfo, ScoreItemView, StudentTestDetailResponse } from '@/api/types'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  listMyTests: vi.fn(),
  listMyBatches: vi.fn(),
  listMyScorePublicity: vi.fn(),
  getMyTest: vi.fn(),
  applyExemption: vi.fn(),
  getGrowthStatus: vi.fn(),
  getCurrentPlan: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push }),
}))

vi.mock('@/api/student', () => ({
  listMyTests: mocks.listMyTests,
  listMyBatches: mocks.listMyBatches,
  listMyScorePublicity: mocks.listMyScorePublicity,
  getMyTest: mocks.getMyTest,
  applyExemption: mocks.applyExemption,
}))

vi.mock('@/api/growth', () => ({
  getGrowthStatus: mocks.getGrowthStatus,
  getCurrentPlan: mocks.getCurrentPlan,
}))

// 用轻量桩替换真实 ECharts 容器，便于检查传给图表的 option / 数据表 / 长描述。
vi.mock('@/components/EChart.vue', () => ({
  default: {
    name: 'EChartStub',
    props: {
      option: null,
      height: null,
      ariaLabel: null,
      ariaDescription: null,
      dataTable: null,
      descriptionCollapsible: Boolean,
    },
    template: '<div class="echart-stub" />',
  },
}))

const publishedAt = '2026-12-20T10:00:00'

const summary = {
  id: 101,
  batchId: 1,
  batchName: '2026 秋季演示批次',
  term: '2026-2027-1',
  batchMode: 'DEMO' as const,
  ruleSetId: 1,
  ruleSetCode: 'DEMO_2024',
  ruleSetName: 'DEMO 演示规则',
  ruleSetVersion: 1,
  ruleSetDemo: true,
  className: '25计科专本7班',
  revision: 1,
  attemptType: 'REGULAR' as const,
  total: 86.0,
  grade: null,
  publishedAt,
  createdAt: publishedAt,
  reportStatus: 'FALLBACK',
}

const demoLevelInfo: RuleLevelInfo = { levelsEnabled: false, maxTotal: 100, gradeBands: [] }

const demoBandsLevelInfo: RuleLevelInfo = {
  levelsEnabled: true,
  maxTotal: 100,
  gradeBands: [
    { name: '优秀', minTotal: 90 },
    { name: '良好', minTotal: 80 },
    { name: '及格', minTotal: 60 },
    { name: '不及格', minTotal: 0 },
  ],
  policyNotes: ['演示等级仅用于界面流程演示，不作为正式体测评定依据，不进入优秀率等统计。'],
}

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

function item(overrides: Partial<ScoreItemView>): ScoreItemView {
  return {
    itemCode: 'run50',
    itemName: '50 米跑',
    value: 8.0,
    unit: 's',
    ruleId: 1,
    lower: 8.0,
    upper: 9.0,
    points: 80,
    weight: 0.4,
    contribution: 32,
    derived: false,
    components: [],
    ...overrides,
  }
}

const results: ScoreItemView[] = [
  item({}),
  item({
    itemCode: 'jump',
    itemName: '立定跳远',
    value: 205,
    unit: 'cm',
    ruleId: 2,
    lower: 200,
    upper: null,
    points: 90,
    weight: 0.6,
    contribution: 54,
  }),
  // 缺测项：points 保持 null，图表不得补 0
  item({
    itemCode: 'vital',
    itemName: '肺活量',
    value: null as unknown as number,
    unit: 'ml',
    ruleId: null,
    lower: null,
    upper: null,
    points: null,
    weight: null,
    contribution: null,
  }),
]

function makeDetail(levelInfo: RuleLevelInfo): StudentTestDetailResponse {
  return {
    id: 101,
    batchId: 1,
    batchName: '2026 秋季演示批次',
    term: '2026-2027-1',
    batchMode: 'DEMO',
    classId: 1,
    className: '25计科专本7班',
    revision: 1,
    attemptType: 'REGULAR',
    ruleSetId: 1,
    ruleSetCode: 'DEMO_2024',
    ruleSetName: 'DEMO 演示规则',
    ruleSetVersion: 1,
    isDemo: true,
    roundingMode: 'SUM_HALF_UP_1',
    total: 86.0,
    bonusPoints: 0,
    grade: null,
    publishedAt,
    results,
    breakdown: {
      rawTotal: 86,
      bonusPoints: 0,
      capApplied: 0,
      total: 86,
      grade: null,
      roundingMode: 'SUM_HALF_UP_1',
      cap: null,
      maxBonus: null,
    },
    report: null,
    levelInfo,
  }
}

function mountPage() {
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().user = { id: 4, login: 'student_a', displayName: '学生甲', role: 'STUDENT' }
  return mount(StudentHome, {
    global: { plugins: [pinia, ElementPlus] },
    attachTo: document.body,
  })
}

function flat(wrapper: ReturnType<typeof mountPage>): string {
  return wrapper.text().replace(/\s+/g, ' ')
}

describe('StudentHome 学生图表与等级带', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.listMyTests.mockResolvedValue([summary])
    mocks.listMyBatches.mockResolvedValue([])
    mocks.listMyScorePublicity.mockResolvedValue([])
    mocks.getGrowthStatus.mockResolvedValue({ enabled: false })
    mocks.getCurrentPlan.mockResolvedValue(null)
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('单项图 tooltip 含原始值/单位/得分/权重/贡献/规则区间，缺测不补 0，并提供数据表与长描述', async () => {
    mocks.getMyTest.mockResolvedValue(makeDetail(demoLevelInfo))
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    expect(mocks.getMyTest).toHaveBeenCalledWith(101)
    const chart = wrapper.findComponent({ name: 'EChartStub' })
    expect(chart.exists()).toBe(true)
    expect(chart.props('ariaLabel')).toBe('各评分项目得分条形图')
    expect(chart.props('descriptionCollapsible')).toBe(true)

    const option = chart.props('option') as {
      series: {
        data: { value: number | null }[]
        label: { formatter: (p: { dataIndex?: number; value?: number | null }) => string }
      }[]
      yAxis: { data: string[] }
      tooltip: { formatter: (params: { dataIndex: number }[]) => string }
    }
    // 结果反转为 [肺活量(未测), 立定跳远, 50 米跑]
    const data = option.series[0].data
    expect(data).toHaveLength(3)
    expect(data[0].value).toBeNull()
    expect(data[0].value).not.toBe(0)
    expect(data[1].value).toBe(90)
    expect(data[2].value).toBe(80)
    expect(option.yAxis.data[0]).toContain('未测')
    expect(option.yAxis.data[1]).toBe('立定跳远')

    const runTooltip = option.tooltip.formatter([{ dataIndex: 2 }])
    expect(runTooltip).toContain('50 米跑')
    expect(runTooltip).toContain('原始值：8.0 s')
    expect(runTooltip).toContain('得分：80.0 分')
    expect(runTooltip).toContain('权重占比：40%')
    expect(runTooltip).toContain('贡献分：32.0000')
    expect(runTooltip).toContain('规则区间：[8, 9) s')

    const jumpTooltip = option.tooltip.formatter([{ dataIndex: 1 }])
    expect(jumpTooltip).toContain('原始值：205.0 cm')
    expect(jumpTooltip).toContain('规则区间：[200, +∞) cm')

    const missingTooltip = option.tooltip.formatter([{ dataIndex: 0 }])
    expect(missingTooltip).toContain('未测（不计入总分，不补 0）')
    expect(missingTooltip).toContain('规则区间：—')
    expect(missingTooltip).not.toContain('得分：0')
    expect(missingTooltip).not.toContain('0.0 分')

    // 缺测项无柱体、无标签，不显示 0 分
    const label = option.series[0].label.formatter
    expect(label({ dataIndex: 0, value: null })).toBe('')
    expect(label({ dataIndex: 2, value: 80 })).toBe('80.0 分')

    // 数据表回退：原始值/单位、区间、得分、权重、贡献；缺测显式写“未测”
    const table = chart.props('dataTable') as ChartDataTable
    expect(table.caption).toContain('已评分 2 项')
    expect(table.caption).toContain('未测 1 项')
    expect(table.caption).toContain('缺测不补 0')
    const runRow = table.rows.find((row) => row.itemName === '50 米跑')!
    expect(runRow.raw).toBe('8.0 s')
    expect(runRow.interval).toBe('[8, 9) s')
    expect(runRow.points).toBe('80.0')
    expect(runRow.weight).toBe('40%')
    expect(runRow.contribution).toBe('32.0000')
    const missingRow = table.rows.find((row) => row.itemName === '肺活量')!
    expect(missingRow.raw).toBe('未测')
    expect(missingRow.points).toBe('未测')
    expect(missingRow.weight).toBe('—')
    expect(missingRow.contribution).toBe('—')

    const description = chart.props('ariaDescription') as string
    expect(description).toContain('肺活量未测，不计入总分，不按 0 分绘制')
    expect(description).toContain('缺测项不绘制、不补 0')
    expect(description).toContain('规则区间 [8, 9) s')
    expect(description).toContain('权重占比 40%')

    // 图表标注 n / 规则版本 / 发布日期
    const text = flat(wrapper)
    expect(text).toContain('已评分 2/3 项')
    expect(text).toContain('DEMO_2024 v1')
    expect(text).toContain('发布 2026-12-20')

    // DEMO 规则未配置等级：显示提示，不渲染等级带
    expect(text).toContain('该规则版本未配置等级')
    expect(text).toContain('DEMO 模拟规则')
    expect(wrapper.find('.grade-band__track').exists()).toBe(false)

    // 主卡内的紧凑等级定位：DEMO 未配置等级带时不在首屏重复显示空占位，统一由下方等级带卡片说明
    expect(wrapper.find('.hero-card__level').exists()).toBe(false)
    expect(text).not.toContain('未配置等级带')
    expect(text).not.toContain('演示规则仅用于流程演示，不映射正式等级')
    wrapper.unmount()
  })

  it('身高体重作为 BMI 辅助录入项展示原始值与权重来源，不计入未测项，真实缺测仍不补 0', async () => {
    const gbDetail = {
      ...makeDetail(gbLevelInfo),
      total: 47.0,
      results: [
        item({ itemCode: 'height', itemName: '身高', value: 175, unit: 'cm', ruleId: null, lower: null, upper: null, points: null, weight: null, contribution: null }),
        item({ itemCode: 'weight', itemName: '体重', value: 68, unit: 'kg', ruleId: null, lower: null, upper: null, points: null, weight: null, contribution: null }),
        item({
          itemCode: 'bmi',
          itemName: 'BMI',
          value: 22.2,
          unit: 'kg/m²',
          ruleId: 8,
          lower: null,
          upper: 23.9,
          points: 100,
          weight: 0.15,
          contribution: 15,
          derived: true,
          components: [
            { factor: 1, itemCode: 'weight' },
            { factor: 1, itemCode: 'height' },
          ],
        }),
        item({}),
        item({
          itemCode: 'vital',
          itemName: '肺活量',
          value: null as unknown as number,
          unit: 'ml',
          ruleId: null,
          lower: null,
          upper: null,
          points: null,
          weight: null,
          contribution: null,
        }),
      ],
    }
    mocks.getMyTest.mockResolvedValue(gbDetail)
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    const chart = wrapper.findComponent({ name: 'EChartStub' })
    const option = chart.props('option') as {
      series: { data: { value: number | null }[] }[]
      yAxis: { data: string[] }
      tooltip: { formatter: (params: { dataIndex: number }[]) => string }
    }
    // 辅助项不画入得分柱状图：仅保留 BMI、50 米跑与真正缺测的肺活量
    expect(option.yAxis.data).toEqual(['肺活量（未测）', '50 米跑', 'BMI'])
    expect(option.series[0].data.map((d) => d.value)).toEqual([null, 80, 100])

    // BMI 悬浮窗补充展示计算来源：身高、体重（按身高在前展示）
    const bmiTooltip = option.tooltip.formatter([{ dataIndex: 2 }])
    expect(bmiTooltip).toContain('原始值：22.2 kg/m²')
    expect(bmiTooltip).toContain('身高：175.0 cm')
    expect(bmiTooltip).toContain('体重：68.0 kg')
    expect(bmiTooltip.indexOf('身高：')).toBeLessThan(bmiTooltip.indexOf('体重：'))
    expect(bmiTooltip).toContain('派生指标：由系统按公式计算')
    const runTooltip = option.tooltip.formatter([{ dataIndex: 1 }])
    expect(runTooltip).not.toContain('身高：')
    expect(runTooltip).not.toContain('体重：')

    const table = chart.props('dataTable') as ChartDataTable
    expect(table.caption).toContain('共 3 个计分项')
    expect(table.caption).toContain('已评分 2 项')
    expect(table.caption).toContain('未测 1 项')
    expect(table.caption).toContain('另有 2 项辅助录入项不单独计分')
    expect(table.rows.find((row) => row.itemName === '身高')).toBeUndefined()
    expect(table.rows.find((row) => row.itemName === '体重')).toBeUndefined()

    const description = chart.props('ariaDescription') as string
    expect(description).toContain('身高 175.0 cm（用于计算 BMI，不单独计分）、体重 68.0 kg（用于计算 BMI，不单独计分）')
    expect(description).toContain('肺活量未测，不计入总分，不按 0 分绘制')

    const text = flat(wrapper)
    expect(text).toMatch(/评分项目\s*3 项/)
    expect(text).toContain('已评分 2/3 项 · 辅助项 2 项')
    const chartText = wrapper.find('.chart-card').text()
    expect(wrapper.find('.chart-card__aux').exists()).toBe(false)
    expect(chartText).not.toContain('辅助录入项')
    expect(chartText).not.toContain('身高 175.0 cm')
    expect(chartText).not.toContain('体重 68.0 kg')
    expect(chartText).not.toContain('不单独计分；BMI')
    expect(text).toContain('身高、体重仅作为计算 BMI 的辅助录入项，不单独计分')
    expect(text).not.toContain('身高（未测）')
    expect(text).not.toContain('体重（未测）')
    wrapper.unmount()
  })

  it('本期待办区展示待确认成绩徽标，快捷入口跳转对应页面', async () => {
    mocks.getMyTest.mockResolvedValue(makeDetail(demoLevelInfo))
    mocks.listMyScorePublicity.mockResolvedValue([
      { testId: 101, confirmed: false, canConfirm: true, inPublicityWindow: true, appeal: null },
      { testId: 102, confirmed: false, canConfirm: false, inPublicityWindow: false, appeal: { status: 'PENDING' } },
    ])
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    const text = flat(wrapper)
    expect(text).toContain('待办与快捷直达')
    expect(text).toContain('有 1 份成绩待确认')
    const cards = wrapper.findAll('.todo-card')
    expect(cards).toHaveLength(4)
    expect(cards[0].text()).toContain('待确认 1 份')
    await cards[0].trigger('click')
    expect(mocks.push).toHaveBeenCalledWith('/student/history?tab=appeals')
    await cards[1].trigger('click')
    expect(mocks.push).toHaveBeenCalledWith('/student/growth/plan')
    await cards[2].trigger('click')
    expect(mocks.push).toHaveBeenCalledWith('/student/growth/reviews')
    await cards[3].trigger('click')
    expect(mocks.push).toHaveBeenCalledWith('/student/ext/training')
    wrapper.unmount()
  })

  it('公示摘要接口失败时静默降级为静态入口，有待确认与无待办均有明确说明', async () => {
    mocks.getMyTest.mockResolvedValue(makeDetail(demoLevelInfo))
    mocks.listMyScorePublicity.mockRejectedValue(new Error('network down'))
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()
    expect(flat(wrapper)).toContain('成绩公示状态暂时无法读取')
    expect(wrapper.findAll('.todo-card')).toHaveLength(4)
    expect(wrapper.findAll('.todo-card__badge')).toHaveLength(0)
    wrapper.unmount()

    mocks.listMyScorePublicity.mockResolvedValue([
      { testId: 101, confirmed: false, canConfirm: false, inPublicityWindow: false, appeal: { status: 'PENDING' } },
    ])
    const second = mountPage()
    await flushPromises()
    await nextTick()
    expect(flat(second)).toContain('有 1 项申诉正在处理中')
    expect(flat(second)).toContain('申诉处理中 1 项')
    second.unmount()

    mocks.listMyScorePublicity.mockResolvedValue([])
    const third = mountPage()
    await flushPromises()
    await nextTick()
    expect(flat(third)).toContain('当前没有待确认的成绩或处理中的申诉')
    third.unmount()
  })

  it('有等级配置时在总分区显示等级带、当前等级与距下一等级差距', async () => {
    mocks.getMyTest.mockResolvedValue(makeDetail(gbLevelInfo))
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    const text = flat(wrapper)
    expect(text).toContain('等级带与当前分数位置')
    expect(text).toContain('当前总分 86.0 分')
    expect(text).toContain('等级 良好')
    expect(text).toContain('距「优秀」还差 4.0 分')
    expect(text).toContain('满分 120 分')
    expect(text).not.toContain('该规则版本未配置等级')
    expect(wrapper.find('.grade-band__legend-item.is-current').text()).toContain('良好')
    expect(wrapper.findAll('.grade-band__legend-item')).toHaveLength(4)
    // 主卡紧凑等级定位：当前等级 + 距下一等级差距 + 4 段等级带 + 分数位置
    const heroLevel = wrapper.find('.hero-card__level')
    expect(heroLevel.exists()).toBe(true)
    expect(heroLevel.text()).toContain('良好')
    expect(heroLevel.text()).toContain('距「优秀」还差 4.0 分')
    expect(heroLevel.text()).toContain('86.0 / 120 分')
    expect(heroLevel.findAll('.hero-card__level-seg')).toHaveLength(4)
    // 图表仍正常渲染
    expect(wrapper.findComponent({ name: 'EChartStub' }).exists()).toBe(true)
    wrapper.unmount()
  })

  it('DEMO 配置演示等级带：主卡与等级带展示“良好（演示）”及差距，不出现未配置占位', async () => {
    mocks.getMyTest.mockResolvedValue(makeDetail(demoBandsLevelInfo))
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    const text = flat(wrapper)
    expect(text).not.toContain('该规则版本未配置等级')
    expect(text).toContain('当前总分 86.0 分')
    expect(text).toContain('等级 良好（演示）')
    expect(text).toContain('距「优秀」还差 4.0 分')
    expect(text).toContain('演示等级仅用于界面流程演示，不作为正式体测评定依据，不进入优秀率等统计。')

    const heroLevel = wrapper.find('.hero-card__level')
    expect(heroLevel.exists()).toBe(true)
    expect(heroLevel.text()).toContain('86.0 / 100 分')
    expect(heroLevel.text()).toContain('良好（演示）')
    expect(heroLevel.text()).toContain('距「优秀」还差 4.0 分')
    expect(heroLevel.text()).toContain('模拟数据')
    expect(heroLevel.findAll('.hero-card__level-seg')).toHaveLength(4)
    expect(wrapper.findAll('.grade-band__legend-item')).toHaveLength(4)
    expect(wrapper.find('.grade-band__policy').exists()).toBe(true)
    wrapper.unmount()
  })

  it('点击查看单项拆解/阅读解读报告切换对应页签并滚动到成绩下钻区', async () => {
    mocks.getMyTest.mockResolvedValue(makeDetail(gbLevelInfo))
    const scrollSpy = vi.fn()
    const originalScrollIntoView = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = scrollSpy
    try {
      const wrapper = mountPage()
      await flushPromises()
      await nextTick()

      const tabs = wrapper.findAll('button.ghost-btn')
      const breakdownBtn = tabs.find((b) => b.text() === '查看单项拆解')
      const reportBtn = tabs.find((b) => b.text() === '阅读解读报告')
      expect(breakdownBtn).toBeTruthy()
      expect(reportBtn).toBeTruthy()

      await reportBtn!.trigger('click')
      await flushPromises()
      await nextTick()
      expect(wrapper.find('.el-tabs__item.is-active').text()).toBe('教师解读报告')
      expect(scrollSpy).toHaveBeenCalledTimes(1)
      expect(scrollSpy.mock.instances[0]).toBe(wrapper.find('.block').element)
      expect(scrollSpy).toHaveBeenLastCalledWith({ behavior: 'smooth', block: 'start' })

      await breakdownBtn!.trigger('click')
      await flushPromises()
      await nextTick()
      expect(wrapper.find('.el-tabs__item.is-active').text()).toBe('单项得分与薄弱项')
      expect(scrollSpy).toHaveBeenCalledTimes(2)
      expect(scrollSpy.mock.instances[1]).toBe(wrapper.find('.block').element)
      wrapper.unmount()
    } finally {
      if (originalScrollIntoView) {
        Element.prototype.scrollIntoView = originalScrollIntoView
      } else {
        delete (Element.prototype as unknown as Record<string, unknown>).scrollIntoView
      }
    }
  })
})
