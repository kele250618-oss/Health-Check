import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import AdminAnalytics from '@/views/admin/AdminAnalytics.vue'
import EChart from '@/components/EChart.vue'
import type { AdminAnalyticsResponse } from '@/api/types'
import type { ChartDataTable } from '@/utils/chart'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  getAdminAnalytics: vi.fn(),
  init: vi.fn(),
  setOption: vi.fn(),
  resize: vi.fn(),
  dispose: vi.fn(),
  getDataURL: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
  useRoute: () => ({ query: {} }),
  RouterLink: { name: 'RouterLink', props: ['to'], template: '<a><slot /></a>' },
}))

vi.mock('@/api/analytics', () => ({
  getAdminAnalytics: mocks.getAdminAnalytics,
}))

// 使用真实 EChart 组件 + mock ECharts 实例，端到端验证“导出 PNG”按钮点击与下载行为。
// R10 按需引入后 EChart 从 echarts/core 与子路径模块导入，需同步 mock 各入口。
vi.mock('echarts/core', () => ({
  init: mocks.init,
  use: vi.fn(),
}))
vi.mock('echarts/charts', () => ({ BarChart: vi.fn(), LineChart: vi.fn() }))
vi.mock('echarts/components', () => ({
  AriaComponent: vi.fn(),
  GridComponent: vi.fn(),
  LegendComponent: vi.fn(),
  MarkLineComponent: vi.fn(),
  TooltipComponent: vi.fn(),
}))
vi.mock('echarts/renderers', () => ({ CanvasRenderer: vi.fn() }))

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

const originalCreateObjectURL = URL.createObjectURL
const originalRevokeObjectURL = URL.revokeObjectURL
let downloads: string[] = []
let blobs: Blob[] = []
let clickSpy: ReturnType<typeof vi.spyOn>

function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })
}

async function mountPage(data: AdminAnalyticsResponse = makeData()) {
  mocks.getAdminAnalytics.mockResolvedValue(data)
  const wrapper = mount(AdminAnalytics, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  })
  await flushPromises()
  return wrapper
}

function exportButtons(wrapper: ReturnType<typeof mount>) {
  return wrapper.findAll('button').filter((button) => button.text().includes('导出 PNG'))
}

describe('AdminAnalytics PNG/CSV 导出与打印/无障碍收尾', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    downloads = []
    blobs = []
    mocks.getDataURL.mockReturnValue('data:image/png;base64,AAAA')
    mocks.init.mockReturnValue({
      setOption: mocks.setOption,
      resize: mocks.resize,
      dispose: mocks.dispose,
      getDataURL: mocks.getDataURL,
    })
    mocks.getAdminAnalytics.mockResolvedValue(makeData())
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn((blob: Blob) => {
        blobs.push(blob)
        return 'blob:mock'
      }),
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(),
    })
    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download)
    })
  })

  afterEach(() => {
    clickSpy.mockRestore()
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: originalCreateObjectURL,
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: originalRevokeObjectURL,
    })
    document.body.innerHTML = ''
  })

  it('逐图导出 PNG：点击按钮调用 ECharts getDataURL，文件名带图表名/规则版本/筛选范围/生成时间', async () => {
    const wrapper = await mountPage()
    const charts = wrapper.findAllComponents(EChart)
    expect(charts).toHaveLength(5)
    expect(exportButtons(wrapper)).toHaveLength(5)
    expect(mocks.getDataURL).not.toHaveBeenCalled()

    for (const button of exportButtons(wrapper)) {
      await button.trigger('click')
    }

    expect(mocks.getDataURL).toHaveBeenCalledTimes(5)
    expect(mocks.getDataURL.mock.calls[0][0]).toEqual(expect.objectContaining({ type: 'png', pixelRatio: 2 }))
    expect(downloads).toEqual([
      '全校等级构成_GB_2014-v1_全部学期_全部班级_按班级_20261226-0100.png',
      '全校总分数段分布_GB_2014-v1_全部学期_全部班级_按班级_20261226-0100.png',
      '各单项得分达标比例_GB_2014-v1_全部学期_全部班级_按班级_20261226-0100.png',
      '分组统计对比_GB_2014-v1_全部学期_全部班级_按班级_20261226-0100.png',
      '规则版本覆盖_GB_2014-v1_全部学期_全部班级_按班级_20261226-0100.png',
    ])
    for (const name of downloads) {
      expect(name).not.toMatch(/[\\/:*?"<>|]/)
    }
    wrapper.unmount()
  })

  it('小样本 suppressed：指标图不渲染也不可导出；治理信息保留，全部图表 PNG 与 CSV 均不可导出', async () => {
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
        dataQuality: { students: 5, missingSex: 0, missingGrade: 1 },
      }),
    )

    expect(wrapper.findAll('.metric')).toHaveLength(0)
    const charts = wrapper.findAllComponents(EChart)
    expect(charts).toHaveLength(1)
    // 仅治理用“规则版本覆盖”图保留；没有任何导出 PNG 按钮，getDataURL 不会被调用
    expect(exportButtons(wrapper)).toHaveLength(0)
    expect(mocks.getDataURL).not.toHaveBeenCalled()
    expect(downloads).toEqual([])
    expect((charts[0].props('ariaLabel') as string)).toBe('规则版本覆盖条形图')
    expect((charts[0].props('ariaDescription') as string)).toContain('规则版本覆盖')
    expect((charts[0].props('dataTable') as ChartDataTable).rows.length).toBe(2)

    const csvButton = wrapper.findAll('button').find((button) => button.text().includes('导出 CSV'))
    expect(csvButton?.attributes('disabled')).toBeDefined()
    expect(wrapper.findAll('button').some((button) => button.text().includes('导出 CSV'))).toBe(true)

    const text = wrapper.text()
    expect(text).toContain('有效样本不足，已隐藏汇总指标与图表')
    expect(text).toContain('规则版本覆盖')
    expect(text).toContain('模型与报告质量（聚合）')
    expect(text).toContain('未设置年级')
    wrapper.unmount()
  })

  it('导出 CSV：内容含筛选范围/规则版本/生成时间与各聚合区，且不含个人明细或名次', async () => {
    const wrapper = await mountPage()
    const csvButton = wrapper.findAll('button').find((button) => button.text().includes('导出 CSV'))
    expect(csvButton).toBeTruthy()
    await csvButton!.trigger('click')

    expect(blobs).toHaveLength(1)
    expect(blobs[0].type).toContain('text/csv')
    expect(downloads).toEqual(['统计分析_GB_2014-v1_全部学期_全部班级_按班级_20261226-0100.csv'])

    const text = await readBlob(blobs[0])
    // 范围、规则版本、生成时间
    expect(text).toContain('"生成时间","2026-12-26T01:00:00"')
    expect(text).toContain('"规则版本","GB_2014 v1 · 国家学生体质健康标准（2014年修订）"')
    expect(text).toContain('"学期筛选","全部学期"')
    expect(text).toContain('"班级筛选","全部班级"')
    expect(text).toContain('"聚合维度","按班级"')
    expect(text).toContain('"数据范围","当前已发布版本')
    // 样本与 KPI
    expect(text).toContain('"有效样本 n","6"')
    expect(text).toContain('"应测","6"')
    expect(text).toContain('"完成率","100.0%"')
    expect(text).toContain('"及格率","83.3%"')
    expect(text).toContain('"良好率","50.0%"')
    expect(text).toContain('"优秀率","33.3%"')
    // 等级构成 / 分数段 / 单项 / 治理
    expect(text).toContain('"等级构成"')
    expect(text).toContain('"优秀","2","33.3%","≥ 90"')
    expect(text).toContain('"总分数段"')
    expect(text).toContain('"0–59.9","0","0.0%"')
    expect(text).toContain('"单项得分≥60 比例"')
    expect(text).toContain('"50 米跑","s","6","6","0","5","83.3%","82.5"')
    expect(text).toContain('"规则版本覆盖"')
    expect(text).toContain('"DEMO_2024 v1","已启用","是","未配置","1","1","4"')
    expect(text).toContain('"模型质量与数据质量（仅聚合计数）"')
    expect(text).toContain('"报告完成","4"')
    expect(text).toContain('"未设置年级","1"')
    // 无个人明细/名次字段
    expect(text).not.toContain('student_')
    expect(text).not.toContain('学生甲')
    expect(text).not.toContain('排名')
    expect(text).not.toContain('名次')
    expect(text).toContain('聚合结果不含学生个人明细')
    wrapper.unmount()
  })

  it('图表具备短/长描述与数据表回退；分组表只有群体标签与统计列，无姓名/学号/名次列', async () => {
    const wrapper = await mountPage()
    const charts = wrapper.findAllComponents(EChart)
    expect(charts).toHaveLength(5)
    for (const chart of charts) {
      expect((chart.props('ariaLabel') as string).length).toBeGreaterThan(0)
      expect((chart.props('ariaDescription') as string).length).toBeGreaterThan(10)
      const table = chart.props('dataTable') as ChartDataTable
      expect(table.columns.length).toBeGreaterThan(0)
      expect(table.rows.length).toBeGreaterThan(0)
    }
    expect(wrapper.findAll('.echart__description').length).toBe(5)
    expect(wrapper.findAll('.echart__table-wrap').length).toBe(5)

    const groupChart = charts[3]
    expect(groupChart.props('ariaLabel')).toBe('各分组及格率条形图')
    expect(groupChart.props('ariaDescription')).toContain('不排名')
    const groupTable = groupChart.props('dataTable') as ChartDataTable
    expect(groupTable.columns.map((column) => column.label)).toEqual([
      '分组',
      '在册人数',
      '应测',
      '有效样本',
      '及格率',
      '优秀率',
      '平均总分',
      '说明',
    ])
    expect(groupTable.columns.map((column) => column.label).join(',')).not.toMatch(/姓名|学号|排名|名次/)
    expect(String(groupTable.rows[0].label)).toContain('2024级 社会体育指导与管理 1 班')

    // 治理区数据表与模型质量计数（仅聚合计数）
    const coverageChart = charts[4]
    const coverageTable = coverageChart.props('dataTable') as ChartDataTable
    expect(coverageTable.rows).toHaveLength(2)
    expect(coverageTable.rows[0].version).toBe('GB_2014 v1')
    expect(coverageTable.rows[1].state).toContain('模拟数据')
    expect(wrapper.findAll('.fact-grid strong').map((item) => item.text())).toEqual(['4', '2', '0', '1', '5', '2', '1'])
    expect(wrapper.text()).toContain('规则版本覆盖')
    expect(wrapper.text()).toContain('模型与报告质量（聚合）')

    const text = wrapper.text()
    expect(text).not.toContain('student_')
    expect(text).not.toContain('学生甲')
    expect(text).not.toContain('学号：')
    wrapper.unmount()
  })

  it('打印前自动展开全部图表数据表、打印后恢复；页头操作与筛选区为 no-print，图表卡片保留打印', async () => {
    const wrapper = await mountPage()
    const regions = () => wrapper.findAll('.echart__table-wrap')
    expect(regions()).toHaveLength(5)
    expect(regions().every((region) => (region.element as HTMLElement).style.display === 'none')).toBe(true)

    window.dispatchEvent(new Event('beforeprint'))
    await nextTick()
    expect(regions().every((region) => (region.element as HTMLElement).style.display !== 'none')).toBe(true)

    window.dispatchEvent(new Event('afterprint'))
    await nextTick()
    expect(regions().every((region) => (region.element as HTMLElement).style.display === 'none')).toBe(true)

    expect(wrapper.find('.analytics-toolbar').classes()).toContain('no-print')
    expect(wrapper.findAll('.page-head__actions .no-print').length).toBe(4)
    expect(wrapper.findAll('.chart-card').some((card) => card.classes().includes('no-print'))).toBe(false)
    expect(wrapper.find('.context-card').classes()).not.toContain('no-print')
    wrapper.unmount()
  })
})
