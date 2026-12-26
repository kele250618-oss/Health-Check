import type { GradeBand, Rate, RuleLevelInfo } from '@/api/types'
import { toNumber, trimNumber } from '@/utils/format'

/**
 * 统计分析展示工具：只做格式化与“从规则版本读取阈值”的等级带几何计算，
 * 不重新计算后端已返回的比例（Rate.value 为 0~1 四位小数）。
 */

/** 把 0~1 的比例转换为保留 1 位小数的百分数（0~100）；无法计算时返回 null。 */
export function ratePercent(rate: Rate | null | undefined): number | null {
  if (!rate) return null
  let value = toNumber(rate.value)
  if (value === null) {
    const numerator = toNumber(rate.numerator)
    const denominator = toNumber(rate.denominator)
    if (numerator === null || denominator === null || denominator <= 0) return null
    value = numerator / denominator
  }
  return Math.round(value * 1000) / 10
}

/** Rate -> "83.3%" / "—"（保留 1 位小数，不使用 0% 代替无数据）。 */
export function formatRate(rate: Rate | null | undefined): string {
  const pct = ratePercent(rate)
  return pct === null ? '—' : `${pct.toFixed(1)}%`
}

/** 0~1 的 ratio -> "33.3%" / "—"。 */
export function formatRatio(ratio: number | null | undefined): string {
  const value = toNumber(ratio)
  if (value === null) return '—'
  return `${(Math.round(value * 1000) / 10).toFixed(1)}%`
}

/** 分布项占比：优先使用后端 ratio，缺失时按 count / 有效样本数计算；分母为 0 时显示“—”。 */
export function countShareText(item: { count: number; ratio?: number | null }, total: number): string {
  if (item.ratio !== null && item.ratio !== undefined) return formatRatio(item.ratio)
  if (!Number.isFinite(total) || total <= 0) return '—'
  return `${(Math.round((item.count / total) * 1000) / 10).toFixed(1)}%`
}

/** Rate -> "5 / 6 人" / "—"，用于分子/分母提示。 */
export function rateCountText(rate: Rate | null | undefined): string {
  if (!rate || rate.numerator === null || rate.numerator === undefined || rate.denominator === null || rate.denominator === undefined) {
    return '—'
  }
  return `${rate.numerator} / ${rate.denominator} 人`
}

export interface GradeRange {
  name: string
  min: number
  max: number
  /** 是否为最高等级区间（上界包含满分） */
  top: boolean
  /** 是否为规则未配置的兜底填充区间（如最低等级不从 0 开始） */
  configured: boolean
}

export interface GradeScaleModel {
  levelsEnabled: boolean
  maxTotal: number
  ranges: GradeRange[]
}

/**
 * 按规则版本返回的 RuleLevelInfo 生成等级带：阈值与满分全部来自后端，不写死 60/80/90。
 * gradeBands 顺序不敏感（后端按 minTotal 降序返回，这里按升序重排）。
 */
export function buildGradeScale(levelInfo: RuleLevelInfo | null | undefined): GradeScaleModel {
  const maxRaw = toNumber(levelInfo?.maxTotal)
  const maxTotal = maxRaw !== null && maxRaw > 0 ? maxRaw : 100
  if (!levelInfo || levelInfo.levelsEnabled !== true) {
    return { levelsEnabled: false, maxTotal, ranges: [] }
  }
  const seen = new Set<number>()
  const bands: GradeBand[] = []
  for (const band of levelInfo.gradeBands || []) {
    const name = typeof band?.name === 'string' ? band.name.trim() : ''
    const min = toNumber(band?.minTotal)
    if (!name || min === null || min < 0 || min > maxTotal || seen.has(min)) continue
    seen.add(min)
    bands.push({ name, minTotal: min })
  }
  bands.sort((a, b) => a.minTotal - b.minTotal)
  if (bands.length === 0) {
    return { levelsEnabled: false, maxTotal, ranges: [] }
  }

  const ranges: GradeRange[] = []
  if (bands[0].minTotal > 0) {
    ranges.push({ name: '未配置等级', min: 0, max: bands[0].minTotal, top: false, configured: false })
  }
  bands.forEach((band, index) => {
    const next = bands[index + 1]
    const top = !next
    const upper = next ? Math.min(next.minTotal, maxTotal) : maxTotal
    ranges.push({ name: band.name, min: band.minTotal, max: upper, top, configured: true })
  })
  return { levelsEnabled: true, maxTotal, ranges }
}

/** 为总分找到当前命中的等级区间（边界取“达到下限即进入该等级”，最高等级包含满分）。 */
export function findCurrentGrade(ranges: GradeRange[], total: number | null | undefined): GradeRange | null {
  const value = toNumber(total)
  if (value === null || ranges.length === 0) return null
  for (const range of ranges) {
    if (value >= range.min && (range.top ? value >= range.min : value < range.max)) {
      return range
    }
  }
  return value > ranges[ranges.length - 1].max ? ranges[ranges.length - 1] : ranges[0]
}

export interface GradePosition {
  current: GradeRange | null
  next: GradeRange | null
  /** 距离下一等级还差多少分（保留 1 位小数） */
  gap: number | null
  reachedTop: boolean
}

/** 计算当前等级、下一等级与差距；到达最高已配置等级时 reachedTop=true。 */
export function nextGradeInfo(ranges: GradeRange[], total: number | null | undefined): GradePosition {
  const current = findCurrentGrade(ranges, total)
  if (!current) return { current: null, next: null, gap: null, reachedTop: false }
  const index = ranges.indexOf(current)
  let next: GradeRange | null = null
  for (let i = index + 1; i < ranges.length; i++) {
    if (ranges[i].configured) {
      next = ranges[i]
      break
    }
  }
  if (!next) {
    return { current, next: null, gap: null, reachedTop: current.configured }
  }
  const value = toNumber(total) ?? 0
  return {
    current,
    next,
    gap: Math.max(0, Math.round((next.min - value) * 10) / 10),
    reachedTop: false,
  }
}

/**
 * 等级色阶：按等级从低到高映射到 --chart-4 → --chart-1（中性灰 → 深松绿）。
 * 颜色只是冗余编码，等级名称/阈值/当前值同时以文字与数据表呈现。
 */
export function gradeToneIndex(ranges: GradeRange[], range: GradeRange | null): number {
  if (!range) return 0
  if (!range.configured) return 0
  const configured = ranges.filter((item) => item.configured)
  const index = configured.indexOf(range)
  if (index < 0) return 0
  if (configured.length <= 1) return 3
  return Math.round((index * 3) / (configured.length - 1))
}

/** 等级区间说明：根据下限阈值展示（不断言上限，避免把 59.9 之类阈值写死）。 */
export function gradeRangeLabel(range: GradeRange): string {
  if (!range.configured) {
    return `${trimNumber(range.min, 2)}–<${trimNumber(range.max, 2)} 分`
  }
  return `≥ ${trimNumber(range.min, 2)} 分`
}

export interface GradeReference {
  name: string
  value: number
}

// ---------------------------------------------------------------------------
// 导出文件名（PNG / CSV）：统一带图表名、规则版本、筛选范围与生成时间
// ---------------------------------------------------------------------------

export interface ChartExportNameOptions {
  chart: string
  ruleSet?: { code?: string | null; version?: number | null } | null
  /** 范围：学期、班级、聚合维度等筛选条件文本 */
  scopeParts?: (string | null | undefined)[]
  generatedAt?: string | null
  extension?: 'png' | 'csv'
}

/** 清洗文件名片段：替换路径/系统非法字符与空白，避免文件名注入或截断异常。 */
export function sanitizeExportPart(value: string | null | undefined, fallback = '全部'): string {
  const cleaned = String(value ?? '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
  return (cleaned || fallback).slice(0, 60)
}

/** 生成时间 → `YYYYMMDD-HHmm`（取服务端 generatedAt；缺失/非法时回退当前时间）。 */
export function formatExportStamp(value?: string | null): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(value || '')
  if (match) return `${match[1]}${match[2]}${match[3]}-${match[4]}${match[5]}`
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`
}

/**
 * 生成图表/表格导出文件名：`图表名_规则版本_学期_班级_聚合维度_时间戳.ext`。
 * 例如：`全校等级构成_GB_2014-v1_2026-2027_学年第一学期_全部班级_按班级_20261226-0100.png`。
 */
export function buildChartExportName(options: ChartExportNameOptions): string {
  const chartPart = sanitizeExportPart(options.chart, '图表')
  const rule = options.ruleSet
  const ruleCode = sanitizeExportPart(rule?.code || '规则', '规则')
  const rulePart =
    rule?.version !== null && rule?.version !== undefined ? `${ruleCode}-v${rule.version}` : ruleCode
  const scopePart = (options.scopeParts || [])
    .map((part) => sanitizeExportPart(part, ''))
    .filter((part) => part.length > 0)
    .join('_')
  const stamp = formatExportStamp(options.generatedAt)
  const extension = options.extension === 'csv' ? 'csv' : 'png'
  return [chartPart, rulePart, scopePart, stamp].filter(Boolean).join('_') + `.${extension}`
}

/** 按等级名称读取阈值（如 及格/合格、优秀）；规则未配置时返回 null，不回退到 60/80/90。 */
export function findGradeThreshold(levelInfo: RuleLevelInfo | null | undefined, ...names: string[]): number | null {
  if (!levelInfo || levelInfo.levelsEnabled !== true) return null
  for (const name of names) {
    for (const band of levelInfo.gradeBands || []) {
      if (band?.name === name) {
        const value = toNumber(band.minTotal)
        if (value !== null) return value
      }
    }
  }
  return null
}

/** 从规则版本等级契约提取参考线阈值（排除 0 分底线；阈值全部来自规则版本，不硬编码）。 */
export function gradeReferenceLines(levelInfo: RuleLevelInfo | null | undefined): GradeReference[] {
  if (!levelInfo || levelInfo.levelsEnabled !== true) return []
  const lines: GradeReference[] = []
  for (const band of levelInfo.gradeBands || []) {
    const name = typeof band?.name === 'string' ? band.name.trim() : ''
    const value = toNumber(band?.minTotal)
    if (name && value !== null && value > 0) {
      lines.push({ name, value })
    }
  }
  return lines.sort((a, b) => a.value - b.value)
}
