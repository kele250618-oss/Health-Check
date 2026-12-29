import { expect, it } from 'vitest'
import { precisionHint, precisionModeLabel, validMeasurement } from '../teacher/measurement'

const run = { code: 'run50', valueType: 'DECIMAL', decimalPlaces: 1, allowNonPositive: false } as const
it('区分演示与国标计时精度', () => {
  expect(precisionHint(run, 'DEMO_2024')).toContain('两位')
  expect(precisionHint(run, 'GB_2014')).toContain('非零进位')
  expect(validMeasurement('6.79', run, 'GB_2014')).toBe(true)
  expect(validMeasurement('6.791', run, 'GB_2014')).toBe(false)
})
it('取整后检查零值，保留体前屈负值，立定跳远与往返跑保留小数', () => {
  const pullup = { ...run, code: 'pullup', valueType: 'INTEGER', decimalPlaces: 0 } as const
  expect(validMeasurement('0.9', pullup, 'GB_2014')).toBe(false)
  expect(validMeasurement('19', pullup, 'GB_2014')).toBe(true)
  const jump = { ...run, code: 'jump', valueType: 'DECIMAL', decimalPlaces: 1 } as const
  expect(validMeasurement('205.9', jump, 'GB_2014')).toBe(true)
  expect(validMeasurement('-1.25', { ...run, code: 'sit_reach', allowNonPositive: true }, 'GB_2014')).toBe(true)
})
it('precisionHint 显式标注规则模式，并保留现有精度细节', () => {
  // 演示规则（含非 GB_2014 的自定义规则集编码）
  for (const rules of ['DEMO_2024', 'CUSTOM_RULE']) {
    const hint = precisionHint(run, rules)
    expect(hint).toContain('演示规则（两位小数）')
    expect(hint).toContain('最多两位小数')
    expect(hint).not.toContain('正式国标（进位/取整）')
  }

  // 正式国标：run50 第二位非零进位、保留 N 位；整数项目舍去小数取整
  const gbRun = precisionHint(run, 'GB_2014')
  expect(gbRun).toContain('正式国标（进位/取整）')
  expect(gbRun).toContain('第二位非零进位')
  expect(gbRun).toContain('保留 1 位小数')
  expect(gbRun).toContain('两位')

  const pullup = { ...run, code: 'pullup', valueType: 'INTEGER', decimalPlaces: 0 } as const
  const gbPullup = precisionHint(pullup, 'GB_2014')
  expect(gbPullup).toContain('正式国标（进位/取整）')
  expect(gbPullup).toContain('舍去小数部分取整')

  const jump = { ...run, code: 'jump', valueType: 'DECIMAL', decimalPlaces: 1 } as const
  const gbJump = precisionHint(jump, 'GB_2014')
  expect(gbJump).toContain('正式国标（进位/取整）')
  expect(gbJump).toContain('四舍五入')
  expect(gbJump).toContain('保留 1 位小数')

  const shuttle = { ...run, code: 'shuttle_run_50x8', valueType: 'DECIMAL', decimalPlaces: 1 } as const
  expect(precisionHint(shuttle, 'GB_2014')).toContain('第二位非零进位')

  const sitReach = { ...run, code: 'sit_reach', valueType: 'DECIMAL', decimalPlaces: 1, allowNonPositive: true } as const
  const gbSitReach = precisionHint(sitReach, 'GB_2014')
  expect(gbSitReach).toContain('正式国标（进位/取整）')
  expect(gbSitReach).toContain('四舍五入')
  expect(gbSitReach).toContain('可为零或负数')
})

it('precisionModeLabel 显式区分演示规则与正式国标', () => {
  expect(precisionModeLabel('DEMO_2024')).toBe('演示规则（两位小数）')
  expect(precisionModeLabel('CUSTOM_RULE')).toBe('演示规则（两位小数）')
  expect(precisionModeLabel('GB_2014')).toBe('正式国标（进位/取整）')
})
