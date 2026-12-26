/**
 * 训练指南（ext 模块）展示用中文标签工具：
 * 1) 体测项目编码 → 中文名（如 run50 → 50 米跑），避免页面直接暴露内部编码；
 * 2) RPE（主观疲劳感觉，0–10 分）→ 中文强度描述。
 */
import { listItems } from '@/api/admin'

let itemNameCache: Promise<Record<string, string>> | null = null

/** 加载体测项目 编码→中文名 映射；失败时返回空映射，调用方回退显示原编码 */
export function loadItemNameMap(): Promise<Record<string, string>> {
  if (!itemNameCache) {
    itemNameCache = listItems()
      .then((items) => {
        const map: Record<string, string> = {}
        for (const it of items) {
          if (it && it.code && it.name) map[it.code] = it.name
        }
        return map
      })
      .catch(() => ({}))
  }
  return itemNameCache
}

/** 单个编码 → “50 米跑（run50）”；字典没有该编码时原样返回编码 */
export function itemLabel(code: string, nameMap: Record<string, string>): string {
  const name = nameMap[code]
  return name ? `${name}（${code}）` : code
}

/** 逗号分隔的编码串 → “50 米跑（run50）、立定跳远（jump）” */
export function itemNames(raw: string | null | undefined, nameMap: Record<string, string>): string {
  if (!raw) return ''
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((code) => itemLabel(code, nameMap))
    .join('、')
}

/** RPE 分值区间 → 中文强度描述（0–10 分，分数越高越累） */
export function rpeLevelLabel(low: number | null | undefined, high: number | null | undefined): string {
  if ((low === null || low === undefined) && (high === null || high === undefined)) return '—'
  const lo = Number.isFinite(Number(low)) ? Number(low) : 0
  const hi = Number.isFinite(Number(high)) ? Number(high) : lo
  const top = Math.max(lo, hi)
  if (top <= 2) return '很轻松'
  if (top <= 4) return '轻松～中等'
  if (top <= 6) return '中等～有点吃力'
  return '较吃力'
}