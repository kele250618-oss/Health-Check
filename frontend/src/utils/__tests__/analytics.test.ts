import { describe, expect, it } from 'vitest'
import type { RuleLevelInfo } from '@/api/types'
import {
  buildChartExportName,
  buildGradeScale,
  countShareText,
  findCurrentGrade,
  findGradeThreshold,
  formatExportStamp,
  formatRate,
  formatRatio,
  gradeRangeLabel,
  gradeReferenceLines,
  gradeToneIndex,
  nextGradeInfo,
  rateCountText,
  ratePercent,
  sanitizeExportPart,
} from '@/utils/analytics'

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

describe('统计比例格式化（不把无数据写成 0%）', () => {
  it('Rate 使用后端 0~1 比例并保留 1 位小数；缺失 rate 显示 —', () => {
    expect(formatRate({ value: 0.8333, numerator: 5, denominator: 6 })).toBe('83.3%')
    expect(formatRate({ value: 1, numerator: 6, denominator: 6 })).toBe('100.0%')
    expect(formatRate({ value: 0, numerator: 0, denominator: 6 })).toBe('0.0%')
    expect(formatRate(null)).toBe('—')
    expect(formatRate({ value: null, numerator: null, denominator: null })).toBe('—')
    // value 缺失时用分子/分母回退
    expect(formatRate({ value: null, numerator: 1, denominator: 4 })).toBe('25.0%')
    expect(ratePercent({ value: 0.3333, numerator: 2, denominator: 6 })).toBe(33.3)
    expect(ratePercent(null)).toBeNull()
  })

  it('ratio 与分子/分母提示格式化', () => {
    expect(formatRatio(0.3333)).toBe('33.3%')
    expect(formatRatio(1)).toBe('100.0%')
    expect(formatRatio(null)).toBe('—')
    expect(countShareText({ count: 2, ratio: 0.3333 }, 6)).toBe('33.3%')
    expect(countShareText({ count: 2, ratio: null }, 6)).toBe('33.3%')
    expect(countShareText({ count: 0, ratio: null }, 0)).toBe('—')
    expect(rateCountText({ value: 0.8333, numerator: 5, denominator: 6 })).toBe('5 / 6 人')
    expect(rateCountText(null)).toBe('—')
  })
})

describe('等级带几何计算（阈值全部来自规则版本）', () => {
  it('按 minTotal 升序生成连续区间，最高等级上界为满分', () => {
    const model = buildGradeScale(gbLevelInfo)
    expect(model.levelsEnabled).toBe(true)
    expect(model.maxTotal).toBe(120)
    expect(model.ranges.map((range) => range.name)).toEqual(['不及格', '及格', '良好', '优秀'])
    expect(model.ranges.map((range) => [range.min, range.max, range.top])).toEqual([
      [0, 60, false],
      [60, 80, false],
      [80, 90, false],
      [90, 120, true],
    ])
  })

  it('DEMO/未配置等级不回退硬编码阈值，maxTotal 缺省为 100', () => {
    expect(buildGradeScale(demoLevelInfo)).toEqual({ levelsEnabled: false, maxTotal: 100, ranges: [] })
    expect(buildGradeScale({ levelsEnabled: true, maxTotal: 100, gradeBands: [] })).toEqual({
      levelsEnabled: false,
      maxTotal: 100,
      ranges: [],
    })
    expect(buildGradeScale({ levelsEnabled: true, maxTotal: 0, gradeBands: [] }).maxTotal).toBe(100)
    expect(buildGradeScale(null).levelsEnabled).toBe(false)
  })

  it('最低等级不从 0 开始时补“未配置等级”区间，band 不越界', () => {
    const model = buildGradeScale({
      levelsEnabled: true,
      maxTotal: 100,
      gradeBands: [
        { name: '优秀', minTotal: 90 },
        { name: '合格', minTotal: 60 },
        { name: '超出满分', minTotal: 150 },
      ],
    })
    expect(model.ranges.map((range) => [range.name, range.min, range.max, range.configured])).toEqual([
      ['未配置等级', 0, 60, false],
      ['合格', 60, 90, true],
      ['优秀', 90, 100, true],
    ])
  })

  it('当前等级按“达到下限即进入该等级”判定，并计算距离下一等级的差距', () => {
    const { ranges } = buildGradeScale(gbLevelInfo)
    expect(findCurrentGrade(ranges, 86)?.name).toBe('良好')
    expect(findCurrentGrade(ranges, 90)?.name).toBe('优秀')
    expect(findCurrentGrade(ranges, 120)?.name).toBe('优秀')
    expect(findCurrentGrade(ranges, 80)?.name).toBe('良好')
    expect(findCurrentGrade(ranges, 60)?.name).toBe('及格')
    expect(findCurrentGrade(ranges, 0)?.name).toBe('不及格')
    expect(findCurrentGrade(ranges, null)).toBeNull()

    const position = nextGradeInfo(ranges, 86)
    expect(position.current?.name).toBe('良好')
    expect(position.next?.name).toBe('优秀')
    expect(position.gap).toBe(4)
    expect(position.reachedTop).toBe(false)

    const top = nextGradeInfo(ranges, 90)
    expect(top.current?.name).toBe('优秀')
    expect(top.next).toBeNull()
    expect(top.gap).toBeNull()
    expect(top.reachedTop).toBe(true)

    expect(nextGradeInfo(ranges, null).current).toBeNull()
  })

  it('更换规则阈值后等级与差距同步变化（不写死 60/80/90）', () => {
    const customLevelInfo: RuleLevelInfo = {
      levelsEnabled: true,
      maxTotal: 150,
      gradeBands: [
        { name: '优秀', minTotal: 95 },
        { name: '良好', minTotal: 85 },
        { name: '合格', minTotal: 65 },
        { name: '待提高', minTotal: 0 },
      ],
    }
    const custom = buildGradeScale(customLevelInfo)
    expect(custom.maxTotal).toBe(150)
    expect(custom.ranges.map((range) => range.min)).toEqual([0, 65, 85, 95])
    const position = nextGradeInfo(custom.ranges, 86)
    expect(position.current?.name).toBe('良好')
    expect(position.next?.name).toBe('优秀')
    expect(position.gap).toBe(9)
    expect(findGradeThreshold(customLevelInfo, '及格', '合格')).toBe(65)
  })

  it('参考线/阈值读取：仅返回规则已配置的非零阈值；DEMO 返回空', () => {
    expect(gradeReferenceLines(gbLevelInfo)).toEqual([
      { name: '及格', value: 60 },
      { name: '良好', value: 80 },
      { name: '优秀', value: 90 },
    ])
    expect(gradeReferenceLines(demoLevelInfo)).toEqual([])
    expect(findGradeThreshold(gbLevelInfo, '及格', '合格')).toBe(60)
    expect(findGradeThreshold(gbLevelInfo, '优秀')).toBe(90)
    expect(findGradeThreshold(gbLevelInfo, '不存在')).toBeNull()
    expect(findGradeThreshold(demoLevelInfo, '及格')).toBeNull()
  })

  it('导出文件名带图表名、规则版本、筛选范围与生成时间（PNG/CSV）', () => {
    const png = buildChartExportName({
      chart: '全校等级构成',
      ruleSet: { code: 'GB_2014', version: 1 },
      scopeParts: ['2026-2027 学年第一学期', '全部班级', '按班级'],
      generatedAt: '2026-12-26T01:00:00',
    })
    expect(png).toBe('全校等级构成_GB_2014-v1_2026-2027_学年第一学期_全部班级_按班级_20261226-0100.png')

    const csv = buildChartExportName({
      chart: '统计分析',
      ruleSet: { code: 'DEMO_2024', version: 1 },
      scopeParts: ['全部学期', '某班/一班', '按专业'],
      generatedAt: '2026-12-26T01:00:00',
      extension: 'csv',
    })
    expect(csv).toBe('统计分析_DEMO_2024-v1_全部学期_某班_一班_按专业_20261226-0100.csv')

    // 非法字符清洗、无规则版本/无范围时的兜底
    expect(
      buildChartExportName({
        chart: '分组:对比?',
        ruleSet: null,
        scopeParts: [],
        generatedAt: '2026-12-26T01:00:00',
      }),
    ).toBe('分组_对比_规则_20261226-0100.png')
    expect(sanitizeExportPart('  a/b : c  ', '默认')).toBe('a_b_c')
    expect(sanitizeExportPart('', '全部')).toBe('全部')
    expect(formatExportStamp('2026-12-26T01:00:00')).toBe('20261226-0100')
    expect(formatExportStamp('')).toMatch(/^\d{8}-\d{4}$/)
  })

  it('等级色阶从低到高映射 0..3，区间说明使用下限阈值', () => {
    const { ranges } = buildGradeScale(gbLevelInfo)
    expect(ranges.map((range) => gradeToneIndex(ranges, range))).toEqual([0, 1, 2, 3])
    expect(ranges.map((range) => gradeRangeLabel(range))).toEqual(['≥ 0 分', '≥ 60 分', '≥ 80 分', '≥ 90 分'])
    const withFiller = buildGradeScale({
      levelsEnabled: true,
      maxTotal: 100,
      gradeBands: [{ name: '合格', minTotal: 60 }],
    }).ranges
    expect(gradeRangeLabel(withFiller[0])).toBe('0–<60 分')
    expect(gradeToneIndex(withFiller, withFiller[0])).toBe(0)
  })
})
