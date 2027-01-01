import type { ScoreItemView } from '@/api/types'

export interface AuxiliaryTarget {
  itemCode: string
  itemName: string
  points: number | null
  weight: number | null
  contribution: number | null
}

/**
 * 收集派生指标的辅助录入项映射：如 BMI 的 components 为 weight、height。
 * 这些项目只作为计算原料，不单独计分，也不出现在加权求和链路中。
 */
export function buildAuxiliaryTargetMap(
  results: ScoreItemView[] | null | undefined,
): Map<string, AuxiliaryTarget[]> {
  const map = new Map<string, AuxiliaryTarget[]>()
  for (const derived of results || []) {
    if (!derived.derived || !derived.components?.length) continue
    const target: AuxiliaryTarget = {
      itemCode: derived.itemCode,
      itemName: derived.itemName,
      points: derived.points,
      weight: derived.weight,
      contribution: derived.contribution,
    }
    for (const component of derived.components) {
      const list = map.get(component.itemCode) || []
      list.push(target)
      map.set(component.itemCode, list)
    }
  }
  return map
}

/** 返回当前项目作为哪些派生指标的计算原料；已单独计分的项目不视为辅助项。 */
export function auxiliaryTargetsFor(
  item: ScoreItemView,
  targetMap: Map<string, AuxiliaryTarget[]>,
): AuxiliaryTarget[] {
  if (item.points !== null && item.points !== undefined) return []
  return targetMap.get(item.itemCode) || []
}

export function isAuxiliaryScoreItem(
  item: ScoreItemView,
  targetMap: Map<string, AuxiliaryTarget[]>,
): boolean {
  return auxiliaryTargetsFor(item, targetMap).length > 0
}
