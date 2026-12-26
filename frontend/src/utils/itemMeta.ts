import type { ItemDirection, ItemSexScope, ItemValueType } from '@/api/types'

export interface ItemMetaLike {
  valueType?: ItemValueType | string | null
  decimalPlaces?: number | null
  allowNonPositive?: boolean | null
  direction?: ItemDirection | string | null
  sexScope?: ItemSexScope | string | null
  stageScope?: string | null
}

const STAGE_LABELS: Record<string, string> = {
  PRIMARY: '小学',
  JUNIOR: '初中',
  SENIOR: '高中',
  UNIVERSITY: '大学',
}

export function itemPrecisionLabel(item: ItemMetaLike): string {
  const type = item.valueType || 'DECIMAL'
  const base = type === 'INTEGER'
    ? '整数'
    : type === 'DERIVED'
      ? `派生指标（${item.decimalPlaces ?? 1} 位小数）`
      : `小数 ${item.decimalPlaces ?? 1} 位`
  return item.allowNonPositive ? `${base} · 可录 0/负值` : base
}

export function itemDirectionLabel(direction?: string | null): string {
  switch (direction) {
    case 'HIGHER_BETTER': return '越高越好'
    case 'LOWER_BETTER': return '越低越好'
    case 'TARGET_RANGE': return '区间达标'
    case 'NEUTRAL': return '不比较高下'
    default: return '口径未配置'
  }
}

export function itemSexLabel(scope?: string | null): string {
  switch (scope) {
    case 'MALE': return '仅男生'
    case 'FEMALE': return '仅女生'
    case 'ALL': return '不限性别'
    default: return '性别未配置'
  }
}

export function itemStageLabel(scope?: string | null): string {
  if (!scope || !scope.trim()) return '全学段'
  const stages = scope.split(',').map((s) => s.trim()).filter(Boolean)
  if (stages.includes('ALL')) return '全学段'
  const labels = stages.map((s) => STAGE_LABELS[s] || s)
  return labels.length ? labels.join('、') : '全学段'
}