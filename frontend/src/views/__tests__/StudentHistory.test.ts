import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import StudentHistory from '@/views/student/StudentHistory.vue'
import type { ChartDataTable } from '@/utils/chart'
import type { RuleLevelInfo, StudentTestDetailResponse } from '@/api/types'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  listMyTests: vi.fn(),
  compareMyTests: vi.fn(),
  fetchMyTrend: vi.fn(),
  getMyTest: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push }),
}))

vi.mock('@/api/student', () => ({
  listMyTests: mocks.listMyTests,
  compareMyTests: mocks.compareMyTests,
  fetchMyTrend: mocks.fetchMyTrend,
  getMyTest: mocks.getMyTest,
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

function summary(overrides: Record<string, unknown>) {
  return {
    id: 11,
    batchId: 1,
    batchName: '2026 春季体测',
    term: '2025-2026-2',
    batchMode: 'FORMAL',
    ruleSetId: 2,
    ruleSetCode: 'GB_2014',
    ruleSetName: '国家学生体质健康标准（2014年修订）',
    ruleSetVersion: 1,
    ruleSetDemo: false,
    className: '25计科专本7班',
    revision: 1,
    attemptType: 'REGULAR',
    total: 82,
    grade: '良好',
    publishedAt: '2026-06-20T10:00:00',
    createdAt: '2026-06-20T10:00:00',
    reportStatus: null,
    ...overrides,
  }
}

const tests = [
  summary({ id: 12, batchId: 2, batchName: '2026 秋季体测', total: 91, grade: '优秀', publishedAt: '2026-12-20T10:00:00', attemptType: 'MAKEUP' }),
  summary({ id: 11, batchId: 1 }),
  summary({ id: 10, batchId: 0, batchName: '2025 旧规则体测', total: 75, grade: null, publishedAt: '2025-12-20T10:00:00' }),
]

const comparable = {
  comparable: true,
  reason: null,
  baseTestId: 11,
  otherTestId: 12,
  baseTotal: 82,
  otherTotal: 91,
  totalDelta: 9,
  notes: ['两次记录分组、项目定义与规则版本一致，可直接比较。'],
  items: [
    {
      itemCode: 'run50',
      itemName: '50 米跑',
      unit: 's',
      baseValue: 8.2,
      otherValue: 7.9,
      basePoints: 80,
      otherPoints: 90,
      baseContribution: 16,
      otherContribution: 18,
      pointsDelta: 10,
    },
  ],
}

const incomparable = {
  comparable: false,
  reason: '评分规则版本不同',
  baseTestId: 11,
  otherTestId: 12,
  baseTotal: 82,
  otherTotal: 91,
  totalDelta: null,
  notes: [],
  items: [],
}

const trend = {
  baseTestId: 11,
  ruleSetCode: 'GB_2014',
  ruleSetVersion: 1,
  comparableCount: 2,
  excludedCount: 1,
  points: [
    { testId: 11, batchId: 1, batchName: '2026 春季体测', publishedAt: '2026-06-20T10:00:00', total: 82, grade: '良好', attemptType: 'REGULAR' },
    { testId: 12, batchId: 2, batchName: '2026 秋季体测', publishedAt: '2026-12-20T10:00:00', total: 91, grade: '优秀', attemptType: 'MAKEUP' },
  ],
  excluded: [{ testId: 10, batchName: '2025 旧规则体测', reason: '评分规则版本不同' }],
  levelInfo: gbLevelInfo,
}

const detail: StudentTestDetailResponse = {
  id: 12,
  batchId: 2,
  batchName: '2026 秋季体测',
  term: '2026-2027-1',
  batchMode: 'FORMAL',
  classId: 1,
  className: '25计科专本7班',
  revision: 1,
  attemptType: 'MAKEUP',
  ruleSetId: 2,
  ruleSetCode: 'GB_2014',
  ruleSetName: '国家学生体质健康标准（2014年修订）',
  ruleSetVersion: 1,
  isDemo: false,
  roundingMode: 'SUM_HALF_UP_1',
  total: 91,
  bonusPoints: 0,
  grade: '优秀',
  publishedAt: '2026-12-20T10:00:00',
  results: [],
  breakdown: {
    rawTotal: 91,
    bonusPoints: 0,
    capApplied: 0,
    total: 91,
    grade: '优秀',
    roundingMode: 'SUM_HALF_UP_1',
    cap: 120,
    maxBonus: 20,
  },
  report: null,
  levelInfo: gbLevelInfo,
}

function mountPage() {
  return mount(StudentHistory, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  })
}

function flat(wrapper: ReturnType<typeof mountPage>): string {
  return wrapper.text().replace(/\s+/g, ' ')
}

describe('StudentHistory 可比趋势与不可比提示', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.listMyTests.mockResolvedValue(tests)
    mocks.compareMyTests.mockResolvedValue(comparable)
    mocks.fetchMyTrend.mockResolvedValue(trend)
    mocks.getMyTest.mockResolvedValue(detail)
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('趋势图提供数据表与长描述，等级参考线来自规则版本，并保留不可比记录说明', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    expect(mocks.compareMyTests).toHaveBeenCalledWith(11, 12)
    expect(mocks.fetchMyTrend).toHaveBeenCalledWith(11)

    const chart = wrapper.findComponent({ name: 'EChartStub' })
    expect(chart.exists()).toBe(true)
    expect(chart.props('ariaLabel')).toBe('可比批次体测总分趋势折线图')

    const option = chart.props('option') as {
      series: {
        connectNulls: boolean
        smooth: boolean
        data: { value: number | null }[]
        markLine?: { data: { yAxis: number; label: { formatter: string } }[] }
      }[]
      tooltip: { formatter: (params: { dataIndex: number }[]) => string }
    }
    expect(option.series[0].connectNulls).toBe(false)
    expect(option.series[0].smooth).toBe(false)
    expect(option.series[0].data.map((point) => point.value)).toEqual([82, 91])
    // 纵轴范围 76–100，参考线只保留落在轴范围内的 80/90（60 分线在轴外不绘制，阈值仍来自 levelInfo）
    expect(option.series[0].markLine?.data.map((line) => line.yAxis)).toEqual([80, 90])
    expect(option.series[0].markLine?.data[0].label.formatter).toBe('良好 80 分')

    const tooltip = option.tooltip.formatter([{ dataIndex: 1 }])
    expect(tooltip).toContain('2026 秋季体测')
    expect(tooltip).toContain('总分：91.0 分')
    expect(tooltip).toContain('等级：优秀')
    expect(tooltip).toContain('类型：补测')

    const table = chart.props('dataTable') as ChartDataTable
    expect(table.caption).toContain('n=2')
    expect(table.caption).toContain('GB_2014 v1')
    expect(table.rows).toHaveLength(2)
    expect(table.rows[1].total).toBe('91.0')
    expect(table.rows[1].grade).toBe('优秀')
    expect(table.rows[1].attemptType).toBe('补测')
    expect(table.rows[0].publishedAt).toBe('2026-06-20')

    const description = chart.props('ariaDescription') as string
    expect(description).toContain('等级参考线：良好 80 分、优秀 90 分')
    expect(description).toContain('另有 1 条不可比记录未纳入趋势线')
    expect(description).toContain('折线不平滑')

    const text = flat(wrapper)
    expect(text).toContain('已排除 1 条不可比记录')
    expect(text).toContain('2025 旧规则体测')
    expect(text).toContain('评分规则版本不同')
    expect(text).toContain('等级参考线：良好 80 / 优秀 90')
    wrapper.unmount()
  })

  it('不可比记录保持“不可直接比较”提示，不绘制趋势线', async () => {
    mocks.compareMyTests.mockResolvedValue(incomparable)
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    const text = flat(wrapper)
    expect(text).toContain('不可直接比较')
    expect(text).toContain('评分规则版本不同')
    expect(text).toContain('以下仅并列展示原始值与得分，不绘制跨版本趋势。')
    expect(text).toContain('不可比记录并列展示，不绘制趋势线。')
    expect(wrapper.findAllComponents({ name: 'EChartStub' })).toHaveLength(0)
    wrapper.unmount()
  })

  it('历史详情抽屉按 levelInfo 展示等级带（总分区不变）', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    const detailButton = wrapper
      .findAll('button')
      .find((button) => button.text().replace(/\s+/g, '').includes('查看拆解与报告'))
    expect(detailButton).toBeTruthy()
    await detailButton!.trigger('click')
    await flushPromises()
    await nextTick()

    expect(mocks.getMyTest).toHaveBeenCalledWith(12)
    const bodyText = (document.body.textContent || '').replace(/\s+/g, ' ')
    expect(bodyText).toContain('等级带与当前分数位置')
    expect(bodyText).toContain('当前总分 91.0 分，等级 优秀，已达最高等级。')
    expect(bodyText).toContain('≥ 90 分')
    wrapper.unmount()
  })

  it('仅一条记录时只剩「全部记录」页签且默认选中，避免无高亮与内容空白', async () => {
    mocks.listMyTests.mockResolvedValue([tests[0]])
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    // 只有「全部记录」一个页签，且它是激活态（默认 activeTab 已从 compare 落到 records）
    const tabItems = wrapper.findAll('.el-tabs__item')
    expect(tabItems).toHaveLength(1)
    expect(tabItems[0].text()).toContain('全部记录')
    expect(tabItems[0].classes()).toContain('is-active')
    wrapper.unmount()
  })
})
