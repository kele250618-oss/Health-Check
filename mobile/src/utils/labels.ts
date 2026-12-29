import type { OutcomeCode } from '@/types/api'

/**
 * 中文文案映射：页面上不直接展示后端内部英文枚举。
 * 说明：结果文案按 APP-01 一期口径“已完成 / 部分完成 / 已跳过 / 中途停止”，
 * 与 PC 端个别旧文案（如“跳过/中止”）存在措辞差异，但提交值仍为 DONE/PARTIAL/SKIPPED/ABORTED。
 */
export const OUTCOME_LABELS: Record<string, string> = {
  DONE: '已完成',
  PARTIAL: '部分完成',
  SKIPPED: '已跳过',
  ABORTED: '中途停止',
}

export const OUTCOME_OPTIONS: Array<{ value: OutcomeCode; label: string }> = [
  { value: 'DONE', label: '已完成' },
  { value: 'PARTIAL', label: '部分完成' },
  { value: 'SKIPPED', label: '已跳过' },
  { value: 'ABORTED', label: '中途停止' },
]

export const PLAN_STATUS_LABELS: Record<string, string> = {
  ACTIVE: '执行中',
  PAUSED: '已暂停',
  FROZEN: '已冻结',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
}

export const SESSION_STATUS_LABELS: Record<string, string> = {
  SCHEDULED: '待打卡',
  CANCELLED: '已取消',
}

/** 原因编码仅作 reasonCode 提交，页面只展示中文选项；未知编码不暴露英文。 */
export const REASON_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'TIME_CONFLICT', label: '时间冲突' },
  { value: 'FATIGUE', label: '疲劳' },
  { value: 'DISCOMFORT', label: '身体不适' },
  { value: 'OTHER', label: '其他' },
]

export const REASON_LABELS: Record<string, string> = {
  TIME_CONFLICT: '时间冲突',
  FATIGUE: '疲劳',
  DISCOMFORT: '身体不适',
  OTHER: '其他',
}

const PURPOSE_FALLBACK: Record<string, string> = {
  PROFILE: '体质画像与目标模拟',
  TRAINING: '训练计划与打卡',
  NUTRITION: '饮食营养参考',
  LOCATION: '附近运动场所定位',
}

function isChineseText(value: string | null | undefined): boolean {
  return Boolean(value && /[\u4e00-\u9fa5]/.test(value))
}

export function outcomeLabel(outcome: string | null | undefined, fallback?: string | null): string {
  if (outcome && OUTCOME_LABELS[outcome]) return OUTCOME_LABELS[outcome]
  if (isChineseText(fallback)) return fallback as string
  return '—'
}

export function planStatusLabel(status: string | null | undefined, fallback?: string | null): string {
  if (status && PLAN_STATUS_LABELS[status]) return PLAN_STATUS_LABELS[status]
  if (isChineseText(fallback)) return fallback as string
  return '—'
}

export function sessionStatusLabel(status: string | null | undefined): string {
  if (status && SESSION_STATUS_LABELS[status]) return SESSION_STATUS_LABELS[status]
  return '—'
}

export function reasonLabel(code: string | null | undefined): string {
  if (!code) return ''
  return REASON_LABELS[code] || '其他原因'
}

export function purposeLabel(purpose: string, fallback?: string | null): string {
  if (isChineseText(fallback)) return fallback as string
  return PURPOSE_FALLBACK[purpose] || '授权用途'
}

/** 授权状态：ACTIVE 视为已开启；WITHDRAWN / NOT_GRANTED 均视为未开启当前授权 */
export function isConsentActive(status: string | null | undefined): boolean {
  return status === 'ACTIVE'
}
