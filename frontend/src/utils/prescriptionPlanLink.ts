import type { PrescriptionView } from '@/api/ext'

/**
 * 已审核 FITT-VP 处方草案 → 每周训练计划预览页的安全预填（方案 A）。
 * 周计划页只接收 prescriptionId；目标页通过现有接口重新拉取并校验，禁止用 query 裸传预填参数。
 */

export const PRESCRIPTION_PLAN_PREFILL_NOTICE =
  '已按教师审核通过的处方草案预填目标与时长；最终课表仍由已审核动作模板与规则算法生成，请补充本周有空时段与器材后点击预览。'

export const PRESCRIPTION_PLAN_ACTIVE_NOTICE =
  '本周已有生效中的训练计划（ACTIVE），系统不会静默覆盖已有计划；建议切换至下周生成预览，避免提交时触发 409 冲突。'

export const PRESCRIPTION_PLAN_SESSIONS_MIN = 1
export const PRESCRIPTION_PLAN_SESSIONS_MAX = 7
export const PRESCRIPTION_PLAN_MINUTES_MIN = 10
export const PRESCRIPTION_PLAN_MINUTES_MAX = 120
export const PRESCRIPTION_PLAN_DEFAULT_SESSIONS = 2
export const PRESCRIPTION_PLAN_DEFAULT_MINUTES = 20

export interface PrescriptionPlanPrefill {
  /** 可直接填入表单的关注项目；不在当前可选列表中时为空字符串。 */
  focus: string
  /** 草案原始关注项目，仅用于提示。 */
  focusRequested: string | null
  focusAvailable: boolean
  targetSessions: number
  maxMinutes: number
}

export type PrescriptionPlanBlockReason = 'HIGH' | 'NOT_APPROVED' | 'NO_DRAFT' | null

/** 仅接受正整数形式的 prescriptionId；数组只取首项，拒绝空值、小数、负数和任意文本。 */
export function parsePrescriptionPlanId(raw: unknown): number | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null
  }
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (!/^[1-9]\d*$/.test(text)) return null
  const parsed = Number(text)
  return Number.isSafeInteger(parsed) ? parsed : null
}

/** 预填前先拦截高风险、未通过教师复核与缺少草案的记录。 */
export function prescriptionPlanBlockReason(
  prescription: Pick<PrescriptionView, 'state' | 'screeningLevel' | 'fittVpDraft'>,
): PrescriptionPlanBlockReason {
  if (prescription.screeningLevel === 'HIGH') return 'HIGH'
  if (prescription.state !== 'APPROVED') return 'NOT_APPROVED'
  if (!prescription.fittVpDraft) return 'NO_DRAFT'
  return null
}

export function clampPrescriptionPlanNumber(value: unknown, min: number, max: number, fallback: number): number {
  const numeric = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(numeric)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(numeric)))
}

/** 生成安全预填值：关注项目必须在当前可选项目列表内，否则留空由学生手动选择。 */
export function buildPrescriptionPlanPrefill(
  prescription: Pick<PrescriptionView, 'fittVpDraft'>,
  availableFocusCodes: readonly string[],
): PrescriptionPlanPrefill {
  const draft = prescription.fittVpDraft
  const firstFocus = Array.isArray(draft?.focusItems) ? draft.focusItems[0] : undefined
  const focusRequested =
    typeof firstFocus === 'string' && firstFocus.trim().length > 0 ? firstFocus.trim() : null
  const focusAvailable = Boolean(focusRequested) && availableFocusCodes.includes(focusRequested as string)
  return {
    focus: focusAvailable ? (focusRequested as string) : '',
    focusRequested,
    focusAvailable,
    targetSessions: clampPrescriptionPlanNumber(
      draft?.frequency?.sessionsPerWeek,
      PRESCRIPTION_PLAN_SESSIONS_MIN,
      PRESCRIPTION_PLAN_SESSIONS_MAX,
      PRESCRIPTION_PLAN_DEFAULT_SESSIONS,
    ),
    maxMinutes: clampPrescriptionPlanNumber(
      draft?.time?.minutesHigh,
      PRESCRIPTION_PLAN_MINUTES_MIN,
      PRESCRIPTION_PLAN_MINUTES_MAX,
      PRESCRIPTION_PLAN_DEFAULT_MINUTES,
    ),
  }
}
