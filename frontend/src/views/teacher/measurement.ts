import type { RequiredItem } from '@/api/types'

type Meta = Pick<RequiredItem, 'code' | 'decimalPlaces' | 'valueType' | 'allowNonPositive'>

/**
 * 当前批次的精度规则模式文案。
 * - 演示规则（非 GB_2014）：仅限制最多两位小数，不做国标进位/取整；
 * - 正式国标（GB_2014）：按项目类型执行进位/取整后保留规定小数位。
 */
export function precisionModeLabel(rules: string): string {
  return rules === 'GB_2014' ? '正式国标（进位/取整）' : '演示规则（两位小数）'
}

const CEILING_TIME_CODES = new Set(['run50', 'shuttle_run_50x8'])

export function precisionHint(item: Meta, rules: string) {
  const range = item.allowNonPositive ? '可为零或负数' : '结果须大于零'
  const modeLabel = precisionModeLabel(rules)
  if (rules !== 'GB_2014') return modeLabel + '：' + range + '，最多两位小数'
  if (item.valueType === 'INTEGER') return modeLabel + '：' + range + '，最多两位小数，舍去小数部分取整'
  const mode = CEILING_TIME_CODES.has(item.code) ? '第二位非零进位' : '四舍五入'
  return modeLabel + '：' + range + '，最多两位小数，' + mode + '，保留 ' + item.decimalPlaces + ' 位小数'
}

export function validMeasurement(raw: string, item: Meta, rules: string) {
  if (!/^-?\d+(?:\.\d{1,2}0*)?$/.test(raw)) return false
  const value = Number(raw)
  if (!Number.isFinite(value)) return false
  if (item.allowNonPositive) return true
  if (rules !== 'GB_2014' || CEILING_TIME_CODES.has(item.code)) return value > 0
  return item.valueType === 'INTEGER' ? value >= 1 : value >= 0.5 / 10 ** item.decimalPlaces
}
