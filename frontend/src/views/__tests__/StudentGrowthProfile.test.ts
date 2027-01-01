import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import StudentGrowthProfile from '@/views/student/StudentGrowthProfile.vue'
import type { DimensionView, EvidenceView, ProfileResponse } from '@/api/growth'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  getProfile: vi.fn(),
  simulateProfile: vi.fn(),
  listMyTests: vi.fn(),
  getMyTest: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push }),
}))

vi.mock('@/api/growth', () => ({
  getProfile: mocks.getProfile,
  simulateProfile: mocks.simulateProfile,
}))

vi.mock('@/api/student', () => ({
  listMyTests: mocks.listMyTests,
  getMyTest: mocks.getMyTest,
}))

// 用轻量桩替换真实 ECharts 容器，便于检查传给图表的 option / 数据表 / 长描述。
vi.mock('@/components/EChart.vue', () => ({
  default: {
    name: 'EChartStub',
    props: ['option', 'height', 'ariaLabel', 'ariaDescription', 'dataTable', 'exportName'],
    template: '<div class="echart-stub" />',
  },
}))

function ev(over: Partial<EvidenceView> = {}): EvidenceView {
  return {
    itemCode: 'run50',
    itemName: '50 米跑',
    unit: 's',
    direction: 'LOWER',
    value: 8,
    points: 80,
    weight: 0.4,
    contribution: 32,
    ruleId: 1,
    rangeLower: 8,
    rangeUpper: 9,
    simulated: false,
    ...over,
  }
}

function measuredDim(code: string, label: string, evidence: EvidenceView): DimensionView {
  return {
    code,
    label,
    definitionNote: '',
    directionNote: '',
    configuredItems: 1,
    measuredItems: 1,
    status: 'MEASURED',
    statusLabel: '已测',
    note: '配置的 1 个项目均有测量依据。',
    evidences: [evidence],
  }
}

function untestedDim(code: string, label: string): DimensionView {
  return {
    code,
    label,
    definitionNote: '',
    directionNote: '',
    configuredItems: 1,
    measuredItems: 0,
    status: 'UNTESTED',
    statusLabel: '未测',
    note: '本维度配置了 1 个项目，本次均未测量，不参与优势/短板判断。',
    evidences: [],
  }
}

function makeProfile(dimensions: DimensionView[]): ProfileResponse {
  return {
    testId: 2,
    batchName: '2026 年秋季学期模拟体测',
    term: '2026-2027 学年第一学期',
    revision: 1,
    groupCode: 'DEMO',
    ruleSetCode: 'DEMO_2024',
    ruleSetVersion: 1,
    demo: true,
    total: 86,
    definitionVersion: 'v1',
    dimensionVersionNote: '维度映射定义版本 v1；方向 LOWER 表示数值越小越好，HIGHER 表示越大越好。',
    dimensions,
    bodyDimensions: [untestedDim('BODY', '身体形态')],
    strengthItems: [],
    focusCandidates: [],
    focusTie: false,
    focusNote: '',
    baselineComparable: false,
    baselineNote: '',
    changes: [],
    notices: ['缺少测量依据的维度显示「未测」，未配置映射的维度显示「未配置」，不会编造数据。'],
  }
}

/** 与演示库 student_a 一致：只有速度、爆发力两维已测。 */
function partialProfile(): ProfileResponse {
  return makeProfile([
    measuredDim('SPEED', '速度', ev()),
    measuredDim(
      'EXPLOSIVE',
      '爆发力',
      ev({ itemCode: 'jump', itemName: '立定跳远', unit: 'cm', direction: 'HIGHER', value: 205, points: 90 }),
    ),
    untestedDim('ENDURANCE', '耐力'),
    untestedDim('FLEXIBILITY', '柔韧性'),
    untestedDim('STRENGTH', '力量'),
  ])
}

function fullProfile(): ProfileResponse {
  return makeProfile([
    measuredDim('SPEED', '速度', ev()),
    measuredDim(
      'EXPLOSIVE',
      '爆发力',
      ev({ itemCode: 'jump', itemName: '立定跳远', unit: 'cm', direction: 'HIGHER', value: 205, points: 90 }),
    ),
    measuredDim(
      'ENDURANCE',
      '耐力',
      ev({ itemCode: 'run1000', itemName: '1000 米跑', unit: 's', value: 240, points: 68 }),
    ),
    measuredDim(
      'FLEXIBILITY',
      '柔韧性',
      ev({ itemCode: 'sit_reach', itemName: '坐位体前屈', unit: 'cm', direction: 'HIGHER', value: 14, points: 74 }),
    ),
    measuredDim(
      'STRENGTH',
      '力量',
      ev({ itemCode: 'pullup', itemName: '引体向上', unit: '次', direction: 'HIGHER', value: 10, points: 61 }),
    ),
  ])
}

function mountPage() {
  return mount(StudentGrowthProfile, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  })
}

function flat(wrapper: ReturnType<typeof mountPage>): string {
  return wrapper.text().replace(/\s+/g, ' ')
}

describe('StudentGrowthProfile 素质分布画像（五角雷达）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.listMyTests.mockResolvedValue([])
    mocks.getMyTest.mockResolvedValue({ id: 2, results: [] })
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('部分维度已测时仍绘制五维雷达：未测维度标「未测」、取值保持 null 不补 0', async () => {
    mocks.getProfile.mockResolvedValue(partialProfile())
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    expect(flat(wrapper)).toContain('五维素质分布雷达画像')
    const chart = wrapper.findComponent({ name: 'EChartStub' })
    expect(chart.exists()).toBe(true)
    expect(chart.props('ariaLabel')).toBe('五维素质分布雷达画像')

    const option = chart.props('option') as {
      radar: { indicator: { name: string; max: number }[] }
      series: { type: string; data: { value: (number | null)[] }[] }[]
    }
    expect(option.series[0].type).toBe('radar')
    expect(option.radar.indicator.map((i) => i.name)).toEqual([
      '速度\n50 米跑',
      '爆发力\n立定跳远',
      '耐力\n未测',
      '柔韧性\n未测',
      '力量\n未测',
    ])
    expect(option.series[0].data[0].value).toEqual([80, 90, null, null, null])

    expect(chart.props('ariaDescription')).toContain('2/5 维已测')
    expect(chart.props('ariaDescription')).toContain('不按 0 分计')
    const table = chart.props('dataTable') as { rows: Record<string, string>[] }
    expect(table.rows).toHaveLength(5)
    expect(table.rows[2].score).toBe('未测')
    expect(table.rows[0].score).toBe('80.0 分')
    expect(chart.props('exportName')).toContain('体质素质分布画像')
  })

  it('五维齐全时绘制完整五角雷达并列出五维得分', async () => {
    mocks.getProfile.mockResolvedValue(fullProfile())
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    const chart = wrapper.findComponent({ name: 'EChartStub' })
    expect(chart.exists()).toBe(true)
    const option = chart.props('option') as {
      radar: { indicator: { name: string }[] }
      series: { type: string; data: { value: number[] }[] }[]
    }
    expect(option.series[0].type).toBe('radar')
    expect(option.radar.indicator.map((i) => i.name)).toEqual([
      '速度\n50 米跑',
      '爆发力\n立定跳远',
      '耐力\n1000 米跑',
      '柔韧性\n坐位体前屈',
      '力量\n引体向上',
    ])
    expect(option.series[0].data[0].value).toEqual([80, 90, 68, 74, 61])
    expect(chart.props('ariaDescription')).toBe(
      '五维素质雷达画像：速度 80.0 分、爆发力 90.0 分、耐力 68.0 分、柔韧性 74.0 分、力量 61.0 分。维度得分为该维度已测项目得分均值，满分 100 分，仅用于展示，不参与总分与排名。',
    )
  })

  it('五维卡片把评分依据放在状态标签上方并复用同款帮助提示，多项数值行结构保持一致', async () => {
    const profile = makeProfile([
      {
        ...measuredDim('SPEED', '速度', ev()),
        definitionNote: '以短距离计时项目为依据，用时越短表示表现越好。',
        directionNote: '越低越好（计时类）',
      },
      measuredDim('EXPLOSIVE', '爆发力', ev({ itemCode: 'jump', itemName: '立定跳远', unit: 'cm', value: 205, points: 50 })),
      {
        ...measuredDim('ENDURANCE', '耐力', ev({ itemCode: 'run1000', itemName: '1000 米跑', unit: 's', value: 240, points: 72 })),
        definitionNote: '以中长距离计时项目与肺活量等心肺耐力项目为依据。',
        directionNote: '按各项目分别判定',
        configuredItems: 2,
        measuredItems: 2,
        evidences: [
          ev({ itemCode: 'run1000', itemName: '1000 米跑', unit: 's', value: 240, points: 72 }),
          ev({ itemCode: 'vital_capacity', itemName: '肺活量', unit: 'mL', direction: 'HIGHER', value: 4100, points: 76 }),
        ],
      },
      measuredDim('FLEXIBILITY', '柔韧性', ev({ itemCode: 'sit_reach', itemName: '坐位体前屈', unit: 'cm', value: 15.2, points: 76 })),
      measuredDim('STRENGTH', '力量', ev({ itemCode: 'pullup', itemName: '引体向上', unit: '次', value: 12, points: 68 })),
    ])
    mocks.getProfile.mockResolvedValue(profile)
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    const cards = wrapper.findAll('.dim-card')
    expect(cards).toHaveLength(5)
    const speed = cards[0]
    // 评分依据提示位于状态标签上方，与页面说明共用 PageHelpTip 样式，不再在卡片正文铺开定义和方向。
    const aside = speed.get('.dim-card__aside')
    expect(aside.get('.el-tag').text()).toBe('已测')
    const basis = aside.get('.dim-card__basis .page-help')
    expect(basis.text()).toBe('评分依据')
    expect(aside.element.firstElementChild?.classList.contains('dim-card__basis')).toBe(true)
    expect(aside.element.lastElementChild?.classList.contains('el-tag')).toBe(true)
    expect(basis.attributes('aria-label')).toContain('以短距离计时项目为依据')
    expect(basis.attributes('aria-label')).toContain('方向：越低越好（计时类）')
    expect(speed.find('.dim-card__def').exists()).toBe(false)
    expect(speed.find('.dim-card__dir').exists()).toBe(false)

    const endurance = cards[2]
    const items = endurance.findAll('.dim-card__items > .dim-item')
    expect(items).toHaveLength(2)
    expect(items[0].findAll('span, strong, em').map((n) => n.text())).toEqual(['1000 米跑', '240 s', '72.0 分'])
    expect(items[1].findAll('span, strong, em').map((n) => n.text())).toEqual(['肺活量', '4100 mL', '76.0 分'])
  })

  it('全部维度未测时不绘制图表，显示空态说明', async () => {
    mocks.getProfile.mockResolvedValue(
      makeProfile([untestedDim('SPEED', '速度'), untestedDim('EXPLOSIVE', '爆发力')]),
    )
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    expect(wrapper.findComponent({ name: 'EChartStub' }).exists()).toBe(false)
    expect(flat(wrapper)).toContain('暂无可绘制评分的维度')
  })

  it('身体形态卡片补入身高与体重原始值，并与 BMI 同列表展示', async () => {
    const profile = makeProfile([measuredDim('SPEED', '速度', ev())])
    profile.bodyDimensions = [
      measuredDim('BODY', '身体形态', ev({ itemCode: 'bmi', itemName: 'BMI', unit: 'kg/m²', direction: 'RANGE', value: 22.2, points: 100 })),
    ]
    mocks.getProfile.mockResolvedValue(profile)
    mocks.getMyTest.mockResolvedValue({
      id: 2,
      results: [
        { itemCode: 'height', itemName: '身高', value: 175, unit: 'cm' },
        { itemCode: 'weight', itemName: '体重', value: 68, unit: 'kg' },
        { itemCode: 'bmi', itemName: 'BMI', value: 22.2, unit: 'kg/m²', points: 100 },
      ],
    })
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    expect(mocks.getMyTest).toHaveBeenCalledWith(2)
    const bodyRows = wrapper.findAll('.body-col .dim-item').map((row) => row.findAll('span, strong, em').map((n) => n.text()))
    expect(bodyRows).toEqual([
      ['身高', '175 cm'],
      ['体重', '68 kg'],
      ['BMI', '22.2 kg/m²', '100.0 分'],
    ])
  })

  it('身体形态卡片只展示一次标题，并按其余维度卡片格式提供评分依据帮助提示', async () => {
    const profile = makeProfile([measuredDim('SPEED', '速度', ev())])
    profile.bodyDimensions = [
      {
        ...measuredDim(
          'BODY',
          '身体形态',
          ev({ itemCode: 'bmi', itemName: 'BMI', unit: 'kg/m²', direction: 'RANGE', value: 22.2, points: 100 }),
        ),
        definitionNote: '形态类指标单列，不参与优势/短板排名。',
        directionNote: '区间型（不推断优劣方向）',
      },
    ]
    mocks.getProfile.mockResolvedValue(profile)
    mocks.getMyTest.mockResolvedValue({
      id: 2,
      results: [
        { itemCode: 'height', itemName: '身高', value: 175, unit: 'cm' },
        { itemCode: 'weight', itemName: '体重', value: 68, unit: 'kg' },
        { itemCode: 'bmi', itemName: 'BMI', value: 22.2, unit: 'kg/m²', points: 100 },
      ],
    })
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()

    const body = wrapper.find('.body-col')
    expect(body.findAll('h3').map((h) => h.text())).toEqual(['身体形态'])
    expect(body.find('.dim-card__code').text()).toBe('BODY')
    expect(body.find('.el-tag').text()).toBe('已测')
    const basis = body.find('.dim-card__basis .page-help')
    expect(basis.text()).toBe('评分依据')
    const bodyAside = body.find('.dim-card__aside')
    expect(bodyAside.element.firstElementChild?.classList.contains('dim-card__basis')).toBe(true)
    expect(bodyAside.element.lastElementChild?.classList.contains('el-tag')).toBe(true)
    expect(basis.attributes('aria-label')).toContain('形态类指标单列，不参与优势/短板排名。')
    expect(basis.attributes('aria-label')).toContain('方向：区间型（不推断优劣方向）')
    expect(body.find('.body-col__basis').exists()).toBe(false)
    expect(body.text()).not.toContain('辅助录入项')
    expect(body.find('.dim-card__note').text()).toBe('配置的 1 个项目均有测量依据。')
  })
})
