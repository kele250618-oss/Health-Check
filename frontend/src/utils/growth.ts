/** 综合提升平台前端通用小工具（纯函数，便于单测） */

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`
}

/** 本地日期 YYYY-MM-DD（不使用 UTC，避免跨日偏移） */
export function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

export function todayIso(): string {
  return toIsoDate(new Date())
}

/** 取某天所在周的周一（ISO 周一为一周开始） */
export function mondayOf(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map((x) => Number(x))
  const date = new Date(y, (m || 1) - 1, d || 1)
  const dow = date.getDay() === 0 ? 7 : date.getDay()
  date.setDate(date.getDate() - (dow - 1))
  return toIsoDate(date)
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map((x) => Number(x))
  const date = new Date(y, (m || 1) - 1, d || 1)
  date.setDate(date.getDate() + days)
  return toIsoDate(date)
}

/** 本地日期时间：格式化为 YYYY-MM-DD HH:mm:ss（秒级，供 Element Plus 日期时间区间选择器展示） */
export function formatLocalDateTime(date: Date): string {
  return `${toIsoDate(date)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
}

/** 解析 YYYY-MM-DD HH:mm[:ss] 或 YYYY-MM-DDTHH:mm[:ss] 为本地 Date；非法返回 null */
export function parseLocalDateTime(value: string | null | undefined): Date | null {
  if (!value) return null
  const match = String(value)
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T])(\d{2}):(\d{2})(?::(\d{2}))?$/)
  if (!match) return null
  const [, y, m, d, hh, mm, ss] = match
  const date = new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss || '0'))
  if (Number.isNaN(date.getTime())) return null
  // 防止 2027-02-31 这类自动进位的非法日期
  if (
    date.getFullYear() !== Number(y) ||
    date.getMonth() !== Number(m) - 1 ||
    date.getDate() !== Number(d) ||
    date.getHours() !== Number(hh) ||
    date.getMinutes() !== Number(mm)
  ) {
    return null
  }
  return date
}

/** 表单展示值（YYYY-MM-DD HH:mm:ss）→ 后端 LocalDateTime 可解析的 ISO 字符串（YYYY-MM-DDTHH:mm:ss） */
export function toApiDateTime(value: string | null | undefined): string {
  if (!value) return ''
  return String(value).trim().replace(' ', 'T')
}

/** 给 YYYY-MM-DD HH:mm[:ss] 增加分钟数，返回同样带秒的展示字符串 */
export function addMinutesToDateTime(value: string, minutes: number): string {
  const date = parseLocalDateTime(value)
  if (!date) return ''
  date.setMinutes(date.getMinutes() + minutes)
  return formatLocalDateTime(date)
}

/** 分 → 元（两位小数） */
export function yuan(cents: number | null | undefined): string {
  if (cents === null || cents === undefined || Number.isNaN(Number(cents))) return '—'
  return (Number(cents) / 100).toFixed(2)
}

/** 元字符串 → 分（四舍五入到整数分），非法输入返回 null */
export function parseYuan(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0) return null
  return Math.round(n * 100)
}

/** 逗号分隔或 "NONE" 的存储串 → 数组 */
export function splitCsv(value?: string | null): string[] {
  if (!value) return []
  const text = value.trim()
  if (!text || text === 'NONE') return []
  return text
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== 'NONE')
}

export const WEEKDAY_LABELS: Record<number, string> = {
  1: '周一',
  2: '周二',
  3: '周三',
  4: '周四',
  5: '周五',
  6: '周六',
  7: '周日',
}

/** 周报/卡片语气 → el-tag type */
export function toneToTagType(tone: string | null | undefined): 'success' | 'warning' | 'info' | 'danger' | '' {
  switch (tone) {
    case 'good':
    case 'success':
      return 'success'
    case 'warn':
    case 'warning':
      return 'warning'
    case 'danger':
      return 'danger'
    case 'neutral':
    case 'muted':
      return 'info'
    default:
      return ''
  }
}

/** 计划/调整/周报等生长模块状态的中文标签（后端已返回 statusLabel 时优先使用后端值） */
export const GROWTH_STATUS_TONE: Record<string, string> = {
  ACTIVE: 'success',
  PAUSED: 'warning',
  FROZEN: 'info',
  COMPLETED: 'success',
  CANCELLED: 'neutral',
  EXPIRED: 'neutral',
  SCHEDULED: 'info',
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
  REVOKED: 'neutral',
  PENDING_REVIEW: 'warning',
  DRAFT: 'neutral',
  ENABLED: 'success',
  DISABLED: 'neutral',
  ON_SALE: 'success',
  SOLD_OUT: 'neutral',
  NOT_GRANTED: 'neutral',
  WITHDRAWN: 'warning',
}

/** 计划状态中文标签（与后端 GrowthLabels.PLAN_STATUS_LABELS 保持一致） */
export const GROWTH_PLAN_STATUS_LABELS: Record<string, string> = {
  ACTIVE: '执行中',
  PAUSED: '已暂停',
  FROZEN: '已冻结',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
  EXPIRED: '已过期',
}

/** 打卡完成情况中文标签 */
export const GROWTH_OUTCOME_LABELS: Record<string, string> = {
  DONE: '已完成',
  PARTIAL: '部分完成',
  SKIPPED: '未进行',
  ABORTED: '中途停止',
}

export function planStatusLabel(status: string | null | undefined): string {
  if (!status) return '—'
  return GROWTH_PLAN_STATUS_LABELS[status] || status
}

export function outcomeLabel(outcome: string | null | undefined): string {
  if (!outcome) return '—'
  return GROWTH_OUTCOME_LABELS[outcome] || outcome
}

export function genIdempotencyKey(): string {
  const c = typeof crypto !== 'undefined' ? (crypto as Crypto) : null
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  return `k-${Date.now()}-${Math.floor(Math.random() * 1e9)}`
}