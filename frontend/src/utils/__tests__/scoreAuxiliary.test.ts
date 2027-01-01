import { describe, expect, it } from 'vitest'
import type { ScoreItemView } from '@/api/types'
import { auxiliaryTargetsFor, buildAuxiliaryTargetMap, isAuxiliaryScoreItem } from '@/utils/scoreAuxiliary'

function item(overrides: Partial<ScoreItemView>): ScoreItemView {
  return {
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
    derived: false,
    components: [],
    ...overrides,
  }
}

describe('scoreAuxiliary 辅助录入项识别', () => {
  const height = item({})
  const weight = item({ itemCode: 'weight', itemName: '体重', value: 68, unit: 'kg' })
  const bmi = item({
    itemCode: 'bmi',
    itemName: 'BMI',
    value: 22.2,
    unit: 'kg/m²',
    ruleId: 8,
    points: 100,
    weight: 0.15,
    contribution: 15,
    derived: true,
    components: [
      { factor: 1, itemCode: 'weight' },
      { factor: 1, itemCode: 'height' },
    ],
  })

  it('从派生指标的 components 推导辅助录入项', () => {
    const map = buildAuxiliaryTargetMap([height, weight, bmi])
    expect(isAuxiliaryScoreItem(height, map)).toBe(true)
    expect(isAuxiliaryScoreItem(weight, map)).toBe(true)
    expect(isAuxiliaryScoreItem(bmi, map)).toBe(false)
    expect(auxiliaryTargetsFor(height, map)).toEqual([
      { itemCode: 'bmi', itemName: 'BMI', points: 100, weight: 0.15, contribution: 15 },
    ])
  })

  it('已计分项目即使被列为 component 也不按辅助项处理', () => {
    const scoredHeight = item({ points: 80, weight: 0.1, contribution: 8 })
    const map = buildAuxiliaryTargetMap([scoredHeight, bmi])
    expect(isAuxiliaryScoreItem(scoredHeight, map)).toBe(false)
  })

  it('空结果与无 components 的派生指标安全返回空映射', () => {
    expect(buildAuxiliaryTargetMap(null).size).toBe(0)
    const map = buildAuxiliaryTargetMap([item({ itemCode: 'bmi', derived: true, components: [] })])
    expect(map.size).toBe(0)
  })
})
