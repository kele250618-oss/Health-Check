import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElMessageBox } from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import StudentHistory from '@/views/student/StudentHistory.vue'
import type { ChartDataTable } from '@/utils/chart'
import type { RuleLevelInfo, ScorePublicityView, StudentTestDetailResponse } from '@/api/types'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  routeQuery: {} as Record<string, string>,
  listMyTests: vi.fn(),
  compareMyTests: vi.fn(),
  fetchMyTrend: vi.fn(),
  getMyTest: vi.fn(),
  listMyScorePublicity: vi.fn(),
  confirmMyScore: vi.fn(),
  submitScoreAppeal: vi.fn(),
  withdrawScoreAppeal: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
  useRoute: () => ({ query: mocks.routeQuery }),
}))

vi.mock('@/api/student', () => ({
  listMyTests: mocks.listMyTests,
  compareMyTests: mocks.compareMyTests,
  fetchMyTrend: mocks.fetchMyTrend,
  getMyTest: mocks.getMyTest,
  listMyScorePublicity: mocks.listMyScorePublicity,
  confirmMyScore: mocks.confirmMyScore,
  submitScoreAppeal: mocks.submitScoreAppeal,
  withdrawScoreAppeal: mocks.withdrawScoreAppeal,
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

function publicity(overrides: Partial<ScorePublicityView> = {}): ScorePublicityView {
  return {
    testId: 12,
    batchId: 2,
    batchName: '2026 秋季体测',
    term: '2026-2027-1',
    revision: 1,
    attemptType: 'MAKEUP',
    total: 91,
    grade: '优秀',
    publishedAt: '2026-12-20T10:00:00',
    publicityEndsAt: '2026-12-27T10:00:00',
    inPublicityWindow: true,
    confirmed: false,
    confirmedAt: null,
    appeal: null,
    canConfirm: true,
    canAppeal: true,
    canWithdraw: false,
    ...overrides,
  }
}

function appeal(overrides: Record<string, unknown> = {}) {
  return {
    id: 31,
    testId: 12,
    batchId: 2,
    studentId: 4,
    studentName: '学生甲',
    studentLogin: 'student_a',
    reason: '50 米跑原始成绩与预期不一致，申请复核',
    status: 'PENDING',
    resolutionNote: null,
    resolvedBy: null,
    resolvedByName: null,
    resolvedAt: null,
    revisionTestId: null,
    revisionTestRevision: null,
    revisionTestStatus: null,
    createdAt: '2026-12-21T10:00:00',
    ...overrides,
  }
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
    mocks.replace.mockReset().mockResolvedValue(undefined)
    mocks.routeQuery = {}
    mocks.listMyTests.mockResolvedValue(tests)
    mocks.compareMyTests.mockResolvedValue(comparable)
    mocks.fetchMyTrend.mockResolvedValue(trend)
    mocks.getMyTest.mockResolvedValue(detail)
    mocks.listMyScorePublicity.mockResolvedValue([])
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('?tab=trend 直达“可比趋势”页签，tab 白名单包含 trend 且不会被回退为成绩对比', async () => {
    mocks.routeQuery = { tab: 'trend' }
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()
    const trendTab = wrapper.findAll('.el-tabs__item').find((item) => item.text().includes('可比趋势'))
    expect(trendTab).toBeTruthy()
    expect(trendTab!.classes()).toContain('is-active')
    expect(wrapper.find('.el-tabs__item.is-active').text()).toContain('可比趋势')
    expect(wrapper.findAllComponents({ name: 'EChartStub' }).length).toBeGreaterThan(0)
    wrapper.unmount()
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

  it('仅一条记录时只剩「全部记录」与「成绩确认与申诉」页签，且「全部记录」默认选中', async () => {
    mocks.listMyTests.mockResolvedValue([tests[0]])
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    // 只有一条记录时「成绩对比」「可比趋势」不渲染；全部记录与 EXAM-03 申诉页签保留，默认落在全部记录
    const tabItems = wrapper.findAll('.el-tabs__item')
    expect(tabItems).toHaveLength(2)
    expect(tabItems[0].text()).toContain('全部记录')
    expect(tabItems[0].classes()).toContain('is-active')
    expect(tabItems[1].text()).toContain('成绩确认与申诉')
    wrapper.unmount()
  })

  it('?tab=appeals 直达“成绩确认与申诉”页签并加载公示状态；已确认时按钮禁用', async () => {
    mocks.routeQuery = { tab: 'appeals' }
    mocks.listMyScorePublicity.mockResolvedValue([
      publicity({ testId: 12, confirmed: true, confirmedAt: '2026-12-21T09:00:00', canConfirm: false }),
      publicity({ testId: 11, batchId: 1, batchName: '2026 春季体测', total: 82, grade: '良好' }),
    ])
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    expect(mocks.listMyScorePublicity).toHaveBeenCalledTimes(1)
    const tab = wrapper.findAll('.el-tabs__item').find((item) => item.text().includes('成绩确认与申诉'))
    expect(tab).toBeTruthy()
    expect(tab!.classes()).toContain('is-active')
    const text = flat(wrapper)
    expect(text).toContain('公示截止')
    expect(text).toContain('已确认无异议')
    expect(text).toContain('2026 春季体测')
    // 2026-12-28 口径 A：学生页仅展示当前发布版本；更正后通过通知与“全部记录”新成绩查看，不承诺本页显示“已更正”。
    expect(text).toContain('新成绩会出现在“全部记录”')
    expect(text).not.toContain('本页状态自动更新为“已更正”')

    const buttons = Array.from(document.body.querySelectorAll('button'))
    const confirmedButton = buttons.find((button) => (button.textContent || '').replace(/\s+/g, '') === '已确认') as HTMLButtonElement
    expect(confirmedButton).toBeTruthy()
    expect(confirmedButton.disabled).toBe(true)
    const pendingConfirm = buttons.find((button) => (button.textContent || '').replace(/\s+/g, '') === '确认成绩') as HTMLButtonElement
    expect(pendingConfirm).toBeTruthy()
    expect(pendingConfirm.disabled).toBe(false)
    wrapper.unmount()
  })

  it('切换到“成绩确认与申诉”时把页签写回 URL，其他 query 参数保留', async () => {
    mocks.routeQuery = { source: 'notice' }
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    const appealTab = wrapper.findAll('.el-tabs__item').find((item) => item.text().includes('成绩确认与申诉'))
    expect(appealTab).toBeTruthy()
    await appealTab!.trigger('click')
    await flushPromises()
    await nextTick()

    expect(mocks.replace).toHaveBeenCalledWith({ query: { source: 'notice', tab: 'appeals' } })
    expect(mocks.listMyScorePublicity).toHaveBeenCalled()
    wrapper.unmount()
  })

  it('确认成绩：二次确认后调用接口并更新为已确认', async () => {
    mocks.routeQuery = { tab: 'appeals' }
    mocks.listMyScorePublicity.mockResolvedValue([publicity()])
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    mocks.confirmMyScore.mockResolvedValue(
      publicity({ confirmed: true, confirmedAt: '2026-12-21T09:00:00', canConfirm: false }),
    )
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    const button = Array.from(document.body.querySelectorAll('button')).find(
      (item) => (item.textContent || '').replace(/\s+/g, '') === '确认成绩',
    ) as HTMLButtonElement
    button.click()
    await flushPromises()
    await nextTick()

    expect(confirmSpy).toHaveBeenCalled()
    expect(mocks.confirmMyScore).toHaveBeenCalledWith(12)
    expect(flat(wrapper)).toContain('已确认无异议')
    expect((button.textContent || '').replace(/\s+/g, '')).toBe('已确认')
    confirmSpy.mockRestore()
    wrapper.unmount()
  })

  it('申请复核：10~500 字校验，提交成功后刷新列表为待处理', async () => {
    mocks.routeQuery = { tab: 'appeals' }
    mocks.listMyScorePublicity.mockResolvedValueOnce([publicity()])
    mocks.listMyScorePublicity.mockResolvedValueOnce([
      publicity({ appeal: appeal() as never, canAppeal: false, canWithdraw: true }),
    ])
    mocks.submitScoreAppeal.mockResolvedValue(appeal() as never)
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    const open = Array.from(document.body.querySelectorAll('button')).find(
      (item) => (item.textContent || '').replace(/\s+/g, '') === '申请复核',
    ) as HTMLButtonElement
    open.click()
    await flushPromises()
    await nextTick()

    const textarea = document.body.querySelector('.appeal-dialog textarea') as HTMLTextAreaElement
    expect(textarea).toBeTruthy()
    textarea.value = '太短'
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    let submit = Array.from(document.body.querySelectorAll('button')).find(
      (item) => (item.textContent || '').replace(/\s+/g, '') === '提交复核申请',
    ) as HTMLButtonElement
    expect(submit.disabled).toBe(true)

    const reason = '50 米跑原始成绩与现场记录不一致，申请复核'
    textarea.value = reason
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    submit = Array.from(document.body.querySelectorAll('button')).find(
      (item) => (item.textContent || '').replace(/\s+/g, '') === '提交复核申请',
    ) as HTMLButtonElement
    expect(submit.disabled).toBe(false)
    submit.click()
    await flushPromises()
    await nextTick()

    expect(mocks.submitScoreAppeal).toHaveBeenCalledWith(12, reason)
    expect(mocks.listMyScorePublicity).toHaveBeenCalledTimes(2)
    expect(flat(wrapper)).toContain('申诉待处理')
    expect(flat(wrapper)).toContain('申诉已提交，等待教师处理')
    wrapper.unmount()
  })

  it('撤回申请：二次确认后调用撤回接口并刷新状态', async () => {
    mocks.routeQuery = { tab: 'appeals' }
    const pending = publicity({ appeal: appeal() as never, canAppeal: false, canWithdraw: true })
    const withdrawn = publicity({
      appeal: appeal({ status: 'WITHDRAWN', resolvedAt: '2026-12-21T11:00:00' }) as never,
      canAppeal: false,
      canWithdraw: false,
    })
    mocks.listMyScorePublicity.mockResolvedValueOnce([pending])
    mocks.listMyScorePublicity.mockResolvedValueOnce([withdrawn])
    mocks.withdrawScoreAppeal.mockResolvedValue(appeal({ status: 'WITHDRAWN' }) as never)
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    const button = Array.from(document.body.querySelectorAll('button')).find(
      (item) => (item.textContent || '').replace(/\s+/g, '') === '撤回申请',
    ) as HTMLButtonElement
    button.click()
    await flushPromises()
    await nextTick()

    expect(confirmSpy).toHaveBeenCalled()
    expect(mocks.withdrawScoreAppeal).toHaveBeenCalledWith(31)
    expect(flat(wrapper)).toContain('申诉已撤回')
    confirmSpy.mockRestore()
    wrapper.unmount()
  })

  it('公示/申诉加载失败展示错误态', async () => {
    mocks.routeQuery = { tab: 'appeals' }
    mocks.listMyScorePublicity.mockRejectedValueOnce(new Error('boom'))
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()
    expect(flat(wrapper)).toContain('成绩确认与申诉数据加载失败')
    wrapper.unmount()
  })
})
