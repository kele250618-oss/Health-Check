/** 日期/时间展示工具：全部按本地日历解析 YYYY-MM-DD，避免 UTC 偏移导致跨天。 */

const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value)
}

export function parseIsoDate(value: string | null | undefined): Date | null {
  if (!value) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null
  return date
}

export function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

export function todayIso(): string {
  return toIsoDate(new Date())
}

export function addDays(iso: string, days: number): string {
  const date = parseIsoDate(iso) ?? new Date()
  date.setDate(date.getDate() + days)
  return toIsoDate(date)
}

/** 返回所在周的周一（周一为一周起点，与后端默认日历范围一致） */
export function mondayOfWeek(iso: string): string {
  const date = parseIsoDate(iso) ?? new Date()
  const weekday = date.getDay()
  const diff = weekday === 0 ? -6 : 1 - weekday
  date.setDate(date.getDate() + diff)
  return toIsoDate(date)
}

export function weekdayLabel(iso: string): string {
  const date = parseIsoDate(iso)
  return date ? WEEKDAY_NAMES[date.getDay()] : ''
}

export function formatMonthDay(iso: string): string {
  const date = parseIsoDate(iso)
  if (!date) return iso || '—'
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

/** 例：12月29日 周二（跨年时带年份） */
export function formatDateWithWeekday(iso: string, withYear = false): string {
  const date = parseIsoDate(iso)
  if (!date) return iso || '—'
  const base = `${date.getMonth() + 1}月${date.getDate()}日 ${WEEKDAY_NAMES[date.getDay()]}`
  return withYear ? `${date.getFullYear()}年${base}` : base
}

/** 例：12月29日 – 1月18日 */
export function formatRangeLabel(from: string, to: string): string {
  const start = parseIsoDate(from)
  const end = parseIsoDate(to)
  if (!start || !end) return `${from} – ${to}`
  const startText = `${start.getMonth() + 1}月${start.getDate()}日`
  const endText =
    start.getFullYear() === end.getFullYear()
      ? `${end.getMonth() + 1}月${end.getDate()}日`
      : `${end.getFullYear()}年${end.getMonth() + 1}月${end.getDate()}日`
  return `${startText} – ${endText}`
}

/** 将后端 LocalDateTime（ISO 字符串）格式化为 2026-12-29 10:20 */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return ''
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(value.trim())
  if (match) return `${match[1]}-${match[2]}-${match[3]} ${match[4]}:${match[5]}`
  return value
}

/** 从 2026-12-29T10:20:30 中提取 10:20 */
export function formatTime(value: string | null | undefined): string {
  if (!value) return ''
  const match = /(\d{2}:\d{2})/.exec(value)
  return match ? match[1] : value
}
