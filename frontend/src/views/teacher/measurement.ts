import type { RequiredItem } from '@/api/types'

type Meta = Pick<RequiredItem, 'code' | 'decimalPlaces' | 'valueType' | 'allowNonPositive'>

export function precisionHint(item: Meta, rules: string) {
  const range = item.allowNonPositive ? '可为零或负数' : '结果须大于零'
  if (rules !== 'GB_2014') return range + '，最多两位小数'
  if (item.valueType === 'INTEGER') return range + '，舍去小数部分取整'
  const mode = item.code === 'run50' ? '第二位非零进位' : '四舍五入'
  return range + '，' + mode + '，保留 ' + item.decimalPlaces + ' 位小数'
}

export function validMeasurement(raw: string, item: Meta, rules: string) {
  if (!/^-?\d+(?:\.\d{1,2}0*)?$/.test(raw)) return false
  const value = Number(raw)
  if (!Number.isFinite(value)) return false
  if (item.allowNonPositive) return true
  if (rules !== 'GB_2014' || item.code === 'run50') return value > 0
  return item.valueType === 'INTEGER' ? value >= 1 : value >= 0.5 / 10 ** item.decimalPlaces
}
