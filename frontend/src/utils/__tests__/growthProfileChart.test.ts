import { describe, expect, it } from 'vitest'
import type { DimensionView, EvidenceView } from '@/api/growth'
import { chartPalette } from '@/utils/chart'
import {
  buildDimensionScores,
  buildProfileChartDescription,
  buildProfileChartTable,
  buildProfileRadarOption,
  profileChartAriaLabel,
  profileChartMode,
  profileChartTitle,
} from '@/utils/growthProfileChart'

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

function dim(code: string, label: string, over: Partial<DimensionView> = {}): DimensionView {
  return {
    code,
    label,
    definitionNote: '',
    directionNote: '',
    configuredItems: 1,
    measuredItems: 0,
    status: 'UNTESTED',
    statusLabel: '未测',
    note: '',
    evidences: [],
    ...over,
  }
}

function measured(code: string, label: string, evidence: EvidenceView): DimensionView {
  return dim(code, label, {
    status: 'MEASURED',
    statusLabel: '已测',
    measuredItems: 1,
    evidences: [evidence],
  })
}

/** 与演示库一致：只有速度、爆发力两维已测，其余三维未测。 */
function partialDimensions(): DimensionView[] {
  return [
    measured('SPEED', '速度', ev()),
    measured('EXPLOSIVE', '爆发力', ev({ itemCode: 'jump', itemName: '立定跳远', unit: 'cm', direction: 'HIGHER', value: 205, points: 90 })),
    dim('ENDURANCE', '耐力'),
    dim('FLEXIBILITY', '柔韧性'),
    dim('STRENGTH', '力量'),
  ]
}

/** 五维都有已测得分。 */
function fullDimensions(): DimensionView[] {
  return [
    measured('SPEED', '速度', ev()),
    measured('EXPLOSIVE', '爆发力', ev({ itemCode: 'jump', itemName: '立定跳远', unit: 'cm', direction: 'HIGHER', value: 205, points: 90 })),
    measured('ENDURANCE', '耐力', ev({ itemCode: 'run1000', itemName: '1000 米跑', unit: 's', value: 240, points: 68 })),
    measured('FLEXIBILITY', '柔韧性', ev({ itemCode: 'sit_reach', itemName: '坐位体前屈', unit: 'cm', direction: 'HIGHER', value: 14, points: 74 })),
    measured('STRENGTH', '力量', ev({ itemCode: 'pullup', itemName: '引体向上', unit: '次', direction: 'HIGHER', value: 10, points: 61 })),
  ]
}

describe('体质画像维度得分折算', () => {
  it('维度得分为已测项目得分均值（保留 1 位小数）', () => {
    const d = dim('SPEED', '速度', {
      status: 'MEASURED',
      statusLabel: '已测',
      measuredItems: 2,
      configuredItems: 2,
      evidences: [ev({ points: 80 }), ev({ itemCode: 'run50b', itemName: '50 米折返跑', points: 85 })],
    })
    const [s] = buildDimensionScores([d])
    expect(s.score).toBe(82.5)
    expect(s.itemSummary).toBe('50 米跑 / 50 米折返跑')
    expect(s.evidenceText).toBe('50 米跑 80.0 分；50 米折返跑 85.0 分')
  })

  it('未评分（points 为 null）的已测证据不计入均值，维度得分为 null 并标为未测', () => {
    const partial = dim('ENDURANCE', '耐力', {
      status: 'MEASURED',
      statusLabel: '已测',
      measuredItems: 1,
      evidences: [ev({ itemCode: 'run1000', itemName: '1000 米跑', points: null })],
    })
    const [s] = buildDimensionScores([partial])
    expect(s.score).toBeNull()
    expect(s.itemSummary).toBe('未测')
    expect(s.evidenceText).toBe('')
  })

  it('未测维度得分为 null，不补 0', () => {
    const scores = buildDimensionScores(partialDimensions())
    expect(scores.map((s) => s.score)).toEqual([80, 90, null, null, null])
    expect(scores[2].itemSummary).toBe('未测')
    expect(scores[2].statusLabel).toBe('未测')
  })
})

describe('画像图形形态（五角雷达）', () => {
  it('部分维度已测也画五维雷达，不切换条形图', () => {
    expect(profileChartMode(buildDimensionScores(partialDimensions()))).toBe('radar')
  })

  it('五维齐全时画五维雷达', () => {
    expect(profileChartMode(buildDimensionScores(fullDimensions()))).toBe('radar')
  })

  it('全部维度都未测时不绘制', () => {
    const none = [dim('SPEED', '速度'), dim('EXPLOSIVE', '爆发力')]
    expect(profileChartMode(buildDimensionScores(none))).toBe('none')
    expect(profileChartMode([])).toBe('none')
  })
})

describe('五维雷达 option', () => {
  it('五个维度都作为指标，未测轴名标注「未测」，取值保持 null 不补 0', () => {
    const scores = buildDimensionScores(partialDimensions())
    const opt = buildProfileRadarOption(scores, chartPalette())
    const radar = opt.radar as { indicator: { name: string; max: number }[] }
    expect(radar.indicator.map((i) => i.name)).toEqual([
      '速度\n50 米跑',
      '爆发力\n立定跳远',
      '耐力\n未测',
      '柔韧性\n未测',
      '力量\n未测',
    ])
    expect(radar.indicator.every((i) => i.max === 100)).toBe(true)

    const series = (opt.series as { type: string; data: { value: (number | null)[] }[] }[])[0]
    expect(series.type).toBe('radar')
    expect(series.data[0].value).toEqual([80, 90, null, null, null])
    expect(series.data[0].value.slice(2).every((v) => v === null)).toBe(true)
  })

  it('五维齐全时取值为各维度得分', () => {
    const scores = buildDimensionScores(fullDimensions())
    const opt = buildProfileRadarOption(scores, chartPalette())
    const series = (opt.series as { data: { value: number[] }[] }[])[0]
    expect(series.data[0].value).toEqual([80, 90, 68, 74, 61])
  })

  it('tooltip 对未测维度明确写「未测（不按 0 分计）」', () => {
    const scores = buildDimensionScores(partialDimensions())
    const opt = buildProfileRadarOption(scores, chartPalette())
    const tooltip = opt.tooltip as { formatter: () => string }
    const text = tooltip.formatter()
    expect(text).toContain('速度：80.0 分')
    expect(text).toContain('耐力：未测（不按 0 分计）')
    expect(text).not.toContain('耐力：0')
  })

  it('维度得分超过 100 时坐标上限随之上调', () => {
    const scores = buildDimensionScores([
      measured('SPEED', '速度', ev({ points: 105 })),
      dim('EXPLOSIVE', '爆发力'),
    ])
    const opt = buildProfileRadarOption(scores, chartPalette())
    const radar = opt.radar as { indicator: { max: number }[] }
    expect(radar.indicator[0].max).toBe(110)
  })
})

describe('画像数据表、描述与标题', () => {
  const scores = buildDimensionScores(partialDimensions())

  it('数据表把未测维度标成「未测」并说明不按 0 分计', () => {
    const table = buildProfileChartTable(scores)
    expect(table.rows).toHaveLength(5)
    expect(table.rows[0]).toMatchObject({ label: '速度', status: '已测', score: '80.0 分', evidence: '50 米跑 80.0 分' })
    expect(table.rows[2]).toMatchObject({ label: '耐力', status: '未测', score: '未测', evidence: '—' })
    expect(table.caption).toContain('不按 0 分计')
  })

  it('部分维度未测时，长描述标注已测维度数与未测语义', () => {
    const text = buildProfileChartDescription(scores)
    expect(text).toContain('2/5 维已测')
    expect(text).toContain('耐力 未测')
    expect(text).toContain('不按 0 分计')
  })

  it('五维齐全时，长描述列出五维得分', () => {
    const text = buildProfileChartDescription(buildDimensionScores(fullDimensions()))
    expect(text).toBe(
      '五维素质雷达画像：速度 80.0 分、爆发力 90.0 分、耐力 68.0 分、柔韧性 74.0 分、力量 61.0 分。维度得分为该维度已测项目得分均值，满分 100 分，仅用于展示，不参与总分与排名。',
    )
  })

  it('标题与可访问名称', () => {
    expect(profileChartTitle('radar')).toBe('五维素质分布雷达画像')
    expect(profileChartTitle('none')).toBe('素质分布画像')
    expect(profileChartAriaLabel('radar')).toBe('五维素质分布雷达画像')
    expect(profileChartAriaLabel('none')).toBe('素质分布画像')
  })
})
