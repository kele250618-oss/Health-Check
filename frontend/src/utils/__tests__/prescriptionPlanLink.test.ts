import { describe, expect, it } from 'vitest'
import type { FittVpDraft, PrescriptionView } from '@/api/ext'
import {
  PRESCRIPTION_PLAN_ACTIVE_NOTICE,
  PRESCRIPTION_PLAN_DEFAULT_SLOT,
  PRESCRIPTION_PLAN_PREFILL_NOTICE,
  buildPrescriptionPlanPrefill,
  defaultPrescriptionPlanDays,
  parsePrescriptionPlanId,
  prescriptionPlanBlockReason,
} from '@/utils/prescriptionPlanLink'

function draft(overrides: Partial<FittVpDraft> = {}): FittVpDraft {
  return {
    focusItems: ['run50', 'jump'],
    frequency: { sessionsPerWeek: 3, note: '每周 3 次' },
    intensity: { rpeLow: 4, rpeHigh: 6, note: '中等强度' },
    time: { minutesLow: 20, minutesHigh: 45, note: '每次 20–45 分钟' },
    type: { aerobic: ['慢跑'], strength: ['自重深蹲'], flexibility: ['拉伸'] },
    volume: { weeklyMinutesLow: 60, weeklyMinutesHigh: 135, note: '每周累计' },
    progression: { note: '循序渐进' },
    safety: ['出现胸痛立即停止'],
    ...overrides,
  }
}

function prescription(overrides: Partial<PrescriptionView> = {}): PrescriptionView {
  return {
    id: 301,
    testId: 11,
    analysisOutputId: null,
    weaknessTags: 'run50',
    screeningLevel: 'LOW',
    fittVpDraft: draft(),
    referralAdvice: null,
    state: 'APPROVED',
    executable: true,
    reviewerId: 2,
    reviewerName: '王老师',
    reviewComment: '方案可行',
    reviewedAt: '2026-12-29T10:00:00',
    lockVersion: 1,
    createdAt: '2026-12-29T09:00:00',
    updatedAt: '2026-12-29T10:00:00',
    statusNote: null,
    disclaimer: null,
    ...overrides,
  }
}

describe('处方草案联动周计划：prescriptionId 与安全预填规则', () => {
  it('仅接受正整数 prescriptionId，拒绝空值、负数、小数和任意文本', () => {
    expect(parsePrescriptionPlanId('301')).toBe(301)
    expect(parsePrescriptionPlanId(' 301 ')).toBe(301)
    expect(parsePrescriptionPlanId(301)).toBe(301)
    expect(parsePrescriptionPlanId(['301', '302'])).toBe(301)
    for (const invalid of ['', '0', '-1', '3.5', 'abc', '301abc', '<script>', null, undefined, 0, -1, 3.5, Number.NaN]) {
      expect(parsePrescriptionPlanId(invalid), String(invalid)).toBeNull()
    }
  })

  it('拦截 HIGH、非 APPROVED 与缺少草案的记录', () => {
    expect(prescriptionPlanBlockReason(prescription())).toBeNull()
    expect(prescriptionPlanBlockReason(prescription({ screeningLevel: 'MEDIUM' }))).toBeNull()
    expect(prescriptionPlanBlockReason(prescription({ screeningLevel: 'HIGH' }))).toBe('HIGH')
    for (const state of ['DRAFT', 'PENDING_REVIEW', 'REJECTED', 'REFERRAL_ONLY']) {
      expect(prescriptionPlanBlockReason(prescription({ state })), state).toBe('NOT_APPROVED')
    }
    expect(prescriptionPlanBlockReason(prescription({ fittVpDraft: null }))).toBe('NO_DRAFT')
  })

  it('预填 focusItems[0]、sessionsPerWeek、minutesHigh，并自动带入默认可用星期与晚上时段', () => {
    expect(buildPrescriptionPlanPrefill(prescription(), ['run50', 'jump'])).toEqual({
      focus: 'run50',
      focusRequested: 'run50',
      focusAvailable: true,
      targetSessions: 3,
      maxMinutes: 45,
      days: [1, 3, 5],
      slot: 'EVENING',
    })
    expect(PRESCRIPTION_PLAN_DEFAULT_SLOT).toBe('EVENING')
  })

  it('默认可用星期按每周次数 1–7 错开并留出恢复间隔，异常值按 1–7 钳制', () => {
    expect(defaultPrescriptionPlanDays(1)).toEqual([3])
    expect(defaultPrescriptionPlanDays(2)).toEqual([2, 4])
    expect(defaultPrescriptionPlanDays(3)).toEqual([1, 3, 5])
    expect(defaultPrescriptionPlanDays(4)).toEqual([1, 2, 4, 6])
    expect(defaultPrescriptionPlanDays(5)).toEqual([1, 2, 3, 5, 6])
    expect(defaultPrescriptionPlanDays(6)).toEqual([1, 2, 3, 4, 5, 6])
    expect(defaultPrescriptionPlanDays(7)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(defaultPrescriptionPlanDays(0)).toEqual([3])
    expect(defaultPrescriptionPlanDays(99)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(defaultPrescriptionPlanDays(Number.NaN)).toEqual([2, 4])
  })

  it('关注项目不在当前可选列表、为空或列表尚未加载时留空，数值仍按边界钳制', () => {
    const missing = buildPrescriptionPlanPrefill(prescription(), ['jump'])
    expect(missing.focus).toBe('')
    expect(missing.focusRequested).toBe('run50')
    expect(missing.focusAvailable).toBe(false)
    expect(missing.targetSessions).toBe(3)
    expect(missing.maxMinutes).toBe(45)

    expect(buildPrescriptionPlanPrefill(prescription(), []).focus).toBe('')
    expect(
      buildPrescriptionPlanPrefill(
        prescription({ fittVpDraft: draft({ focusItems: ['  ', 'jump'] }) }),
        ['jump'],
      ),
    ).toMatchObject({
      focus: '',
      focusRequested: null,
    })
  })

  it('每周目标次数钳制在 1–7、单次时长上限钳制在 10–120，异常值用默认值', () => {
    const low = buildPrescriptionPlanPrefill(
      prescription({
        fittVpDraft: draft({
          frequency: { sessionsPerWeek: 0, note: '' },
          time: { minutesLow: 5, minutesHigh: 1, note: '' },
        }),
      }),
      ['run50'],
    )
    expect(low).toMatchObject({ targetSessions: 1, maxMinutes: 10 })

    const high = buildPrescriptionPlanPrefill(
      prescription({
        fittVpDraft: draft({
          frequency: { sessionsPerWeek: 99, note: '' },
          time: { minutesLow: 20, minutesHigh: 999, note: '' },
        }),
      }),
      ['run50'],
    )
    expect(high).toMatchObject({ targetSessions: 7, maxMinutes: 120 })

    const decimal = buildPrescriptionPlanPrefill(
      prescription({
        fittVpDraft: draft({
          frequency: { sessionsPerWeek: 3.9, note: '' },
          time: { minutesLow: 20, minutesHigh: 44.9, note: '' },
        }),
      }),
      ['run50'],
    )
    expect(decimal).toMatchObject({ targetSessions: 3, maxMinutes: 44 })

    const fallback = buildPrescriptionPlanPrefill(
      prescription({
        fittVpDraft: draft({
          frequency: { sessionsPerWeek: Number.NaN, note: '' },
          time: { minutesLow: 20, minutesHigh: undefined as unknown as number, note: '' },
        }),
      }),
      ['run50'],
    )
    expect(fallback).toMatchObject({ targetSessions: 2, maxMinutes: 20 })
    expect(buildPrescriptionPlanPrefill(prescription({ fittVpDraft: null }), ['run50'])).toMatchObject({
      focus: '',
      targetSessions: 2,
      maxMinutes: 20,
    })
  })

  it('顶部提示文案与需求约定一致', () => {
    expect(PRESCRIPTION_PLAN_PREFILL_NOTICE).toBe(
      '已按教师审核通过的训练指南自动带入关注项目、每周次数、单次时长上限与默认可用时段，并直接生成计划预览；如需调整时段、场地或器材可修改后重新预览，确认后才会生成本周计划。',
    )
    expect(PRESCRIPTION_PLAN_ACTIVE_NOTICE).toContain('本周已有生效中的训练计划（ACTIVE）')
    expect(PRESCRIPTION_PLAN_ACTIVE_NOTICE).toContain('下周')
    expect(PRESCRIPTION_PLAN_ACTIVE_NOTICE).toContain('409')
  })
})
