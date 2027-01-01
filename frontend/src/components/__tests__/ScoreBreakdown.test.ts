import { mount } from '@vue/test-utils'
import { ElIcon } from 'element-plus'
import { describe, expect, it } from 'vitest'
import ScoreBreakdown from '@/components/ScoreBreakdown.vue'
import type { BreakdownView, ScoreItemView } from '@/api/types'

const items: ScoreItemView[] = [
  {
    itemCode: 'run50',
    itemName: '50 米跑',
    value: 8.0,
    unit: 's',
    ruleId: 2,
    lower: 8.0,
    upper: 9.0,
    points: 80.0,
    weight: 0.4,
    contribution: 32.0,
    derived: false,
    components: [],
    category: '速度',
    valueType: 'DECIMAL',
    decimalPlaces: 1,
    direction: 'LOWER_BETTER',
    allowNonPositive: false,
    sexScope: 'ALL',
    stageScope: 'ALL',
    standardSource: '《国家学生体质健康标准（2014年修订）》',
    description: '站立式起跑，计时保留 1 位小数',
  },
  {
    itemCode: 'jump',
    itemName: '立定跳远',
    value: 205.0,
    unit: 'cm',
    ruleId: 6,
    lower: 200.0,
    upper: null,
    points: 90.0,
    weight: 0.6,
    contribution: 54.0,
    derived: false,
    components: [],
  },
]

const breakdown: BreakdownView = {
  rawTotal: 86.0,
  bonusPoints: 0,
  capApplied: 0,
  total: 86.0,
  grade: null,
  roundingMode: 'SUM_HALF_UP_1',
  cap: null,
  maxBonus: null,
}

describe('ScoreBreakdown 评分拆解展示', () => {
  it('展示原始值、命中区间、权重、贡献分、加权算式与最终总分', () => {
    const wrapper = mount(ScoreBreakdown, { global: { components: { ElIcon } }, props: { results: items, breakdown } })
    const text = wrapper.text()
    expect(text).toContain('50 米跑')
    expect(text).toContain('8.0')
    expect(text).toContain('[8, 9) s')
    expect(text).toContain('80.0')
    expect(text).toContain('权重占比')
    expect(text).toContain('0.40')
    expect(text).toContain('40%')
    expect(text).toContain('60%')
    expect(text).toContain('32.0000')
    expect(text).toContain('立定跳远')
    expect(text).toContain('[200, +∞) cm')
    expect(text).toContain('54.0000')
    expect(text).toContain('32.0000')
    expect(text).toContain('86.0000')
    expect(text).toContain('86.0')
    expect(text).toContain('汇总后 HALF_UP 四舍五入保留 1 位小数')
    // 数据字典考核口径
    expect(text).toContain('速度')
    expect(text).toContain('小数 1 位')
    expect(text).toContain('越低越好')
    expect(text).toContain('不限性别 · 全学段')
    expect(text).toContain('标准来源：《国家学生体质健康标准（2014年修订）》')
    expect(text).toContain('站立式起跑，计时保留 1 位小数')
  })

  it('缺项时提示缺少必测项目且总分显示待补全，不出现 0 分替代', () => {
    const draftItems: ScoreItemView[] = [
      { ...items[0], points: null, ruleId: null, lower: null, upper: null, weight: null, contribution: null },
    ]
    const draftBreakdown: BreakdownView = { ...breakdown, rawTotal: null, total: null }
    const wrapper = mount(ScoreBreakdown, { global: { components: { ElIcon } },
      props: {
        results: draftItems,
        breakdown: draftBreakdown,
        missingItems: ['jump'],
        itemNames: { jump: '立定跳远' },
      },
    })
    const text = wrapper.text()
    expect(text).toContain('缺少必测项目')
    expect(text).toContain('立定跳远（jump）')
    expect(text).toContain('不得用零分代替缺项')
    expect(text).toContain('待补全')
    expect(text).not.toContain('最终总分86.0')
  })

  it('身高体重作为辅助录入项收纳在 BMI 下，点击展开按钮后展示用途与计分说明', async () => {
    const gbItems: ScoreItemView[] = [
      {
        ...items[0],
        itemCode: 'height',
        itemName: '身高',
        value: 175,
        unit: 'cm',
        ruleId: null,
        lower: null,
        upper: null,
        points: null,
        weight: null,
        contribution: null,
      },
      {
        ...items[0],
        itemCode: 'weight',
        itemName: '体重',
        value: 68,
        unit: 'kg',
        ruleId: null,
        lower: null,
        upper: null,
        points: null,
        weight: null,
        contribution: null,
      },
      {
        ...items[0],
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
      },
    ]
    const wrapper = mount(ScoreBreakdown, {
      global: { components: { ElIcon } },
      props: {
        results: gbItems,
        breakdown: { ...breakdown, rawTotal: 15, total: 15 },
        itemNames: { height: '身高', weight: '体重', bmi: 'BMI' },
      },
    })
    // 默认收纳：身高、体重不单独占主列表，只保留 BMI
    const collapsedRows = wrapper.findAll('.score-row')
    expect(collapsedRows).toHaveLength(1)
    expect(collapsedRows[0].find('.score-row__name strong').text()).toBe('BMI')
    let bmiRow = collapsedRows[0]
    expect(bmiRow.classes()).toContain('score-row--derived')
    expect(bmiRow.text()).toContain('由 体重 × 1 + 身高 × 1 计算')
    expect(bmiRow.text()).toContain('15%')
    // 项目编码改为可点击的下拉浮窗触发器，不再使用会撑高行的内联 details
    expect(wrapper.find('details').exists()).toBe(false)
    const codeTrigger = bmiRow.find('.score-row__code-trigger')
    expect(codeTrigger.exists()).toBe(true)
    expect(codeTrigger.text()).toContain('项目编码')
    expect(codeTrigger.attributes('aria-label')).toContain('查看 BMI 项目编码 bmi')

    // BMI 的展开按钮：默认收起，点击后在其下方展开身高、体重
    const expandTrigger = bmiRow.find('.score-row__expand-trigger')
    expect(expandTrigger.exists()).toBe(true)
    expect(expandTrigger.attributes('aria-expanded')).toBe('false')
    expect(expandTrigger.attributes('aria-label')).toContain('展开 BMI 的辅助录入项：身高、体重')
    expect(expandTrigger.text()).toContain('展开身高、体重')
    expect(expandTrigger.attributes('aria-controls')).toContain('score-child-bmi-height')
    expect(expandTrigger.attributes('aria-controls')).toContain('score-child-bmi-weight')

    await expandTrigger.trigger('click')
    const rows = wrapper.findAll('.score-row')
    expect(rows).toHaveLength(3)
    expect(rows.map((row) => row.find('.score-row__name strong').text())).toEqual(['BMI', '身高', '体重'])
    bmiRow = rows[0]
    expect(bmiRow.find('.score-row__expand-trigger').attributes('aria-expanded')).toBe('true')
    expect(bmiRow.find('.score-row__expand-trigger').text()).toContain('收起身高、体重')
    const heightRow = rows[1]
    const weightRow = rows[2]
    for (const childRow of [heightRow, weightRow]) {
      expect(childRow.classes()).toContain('score-row--child')
      expect(childRow.classes()).toContain('score-row--auxiliary')
      expect(childRow.text()).toContain('辅助录入项')
      expect(childRow.text()).toContain('用于计算 BMI')
      expect(childRow.text()).toContain('不单独计分')
      expect(childRow.text()).toContain('计入 BMI')
      expect(childRow.text()).not.toContain('待评分')
    }
    expect(heightRow.attributes('id')).toContain('score-child-bmi-height')
    expect(weightRow.attributes('id')).toContain('score-child-bmi-weight')
    const text = wrapper.text().replace(/\s+/g, ' ')
    expect(text).toContain('身高、体重仅作为计算 BMI 的辅助录入项，不单独计分')
    expect(text).toContain('BMI 得 100.0 分，按 15% 权重计入总分（加权贡献 15.0000 分）')
    expect(text).toContain('15.0000')

    // 再次点击收起
    await bmiRow.find('.score-row__expand-trigger').trigger('click')
    expect(wrapper.findAll('.score-row')).toHaveLength(1)
    expect(wrapper.find('.score-row__expand-trigger').attributes('aria-expanded')).toBe('false')
  })

  it('评分明细超过 5 条时启用内部滚动区域，全部行仍保留在可滚动列表中', () => {
    const manyItems: ScoreItemView[] = Array.from({ length: 7 }, (_, index) => ({
      ...items[0],
      itemCode: `item_${index + 1}`,
      itemName: `测试项目 ${index + 1}`,
    }))
    const wrapper = mount(ScoreBreakdown, {
      global: { components: { ElIcon } },
      props: { results: manyItems, breakdown },
    })
    expect(wrapper.findAll('.score-row')).toHaveLength(7)
    const body = wrapper.find('.score-table__body')
    expect(body.exists()).toBe(true)
    expect(body.classes()).toContain('score-table__body--scroll')
    expect(body.attributes('tabindex')).toBe('0')
    expect(body.attributes('aria-label')).toContain('可滚动查看更多项目')

    const fewWrapper = mount(ScoreBreakdown, {
      global: { components: { ElIcon } },
      props: { results: manyItems.slice(0, 5), breakdown },
    })
    expect(fewWrapper.find('.score-table__body').classes()).not.toContain('score-table__body--scroll')
    expect(fewWrapper.find('.score-table__body').attributes('tabindex')).toBeUndefined()
  })
})
