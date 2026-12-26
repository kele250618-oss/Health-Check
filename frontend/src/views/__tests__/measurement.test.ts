import { expect, it } from 'vitest'
import { precisionHint, validMeasurement } from '../teacher/measurement'

const run = { code: 'run50', valueType: 'DECIMAL', decimalPlaces: 1, allowNonPositive: false } as const
it('区分演示与国标计时精度', () => {
  expect(precisionHint(run, 'DEMO_2024')).toContain('两位')
  expect(precisionHint(run, 'GB_2014')).toContain('非零进位')
  expect(validMeasurement('6.79', run, 'GB_2014')).toBe(true)
  expect(validMeasurement('6.791', run, 'GB_2014')).toBe(false)
})
it('取整后检查零值，保留体前屈负值', () => {
  const jump = { ...run, code: 'jump', valueType: 'INTEGER', decimalPlaces: 0 } as const
  expect(validMeasurement('0.9', jump, 'GB_2014')).toBe(false)
  expect(validMeasurement('205.9', jump, 'GB_2014')).toBe(true)
  expect(validMeasurement('-1.25', { ...run, code: 'sit_reach', allowNonPositive: true }, 'GB_2014')).toBe(true)
})
