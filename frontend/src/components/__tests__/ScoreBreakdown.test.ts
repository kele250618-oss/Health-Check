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
})
