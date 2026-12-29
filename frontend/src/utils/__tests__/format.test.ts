import { describe, expect, it } from 'vitest'
import {
  FALLBACK_REASON_LABELS,
  auditActionLabel,
  fieldErrorMap,
  firstFieldError,
  fixed,
  formatDateTime,
  formatDateTimeSeconds,
  formatRaw,
  formatRelativeTime,
  formatScore,
  formatSigned,
  formatWeightPercent,
  intervalLabel,
  trimNumber,
} from '@/utils/format'

describe('格式化与区间工具', () => {
  it('区间左闭右开显示，无上界显示 +∞', () => {
    expect(intervalLabel(8, 9, 's')).toBe('[8, 9) s')
    expect(intervalLabel(200, null, 'cm')).toBe('[200, +∞) cm')
    expect(intervalLabel(0, 180)).toBe('[0, 180)')
  })

  it('分数、变化值与原始值格式稳定', () => {
    expect(formatScore('86.0')).toBe('86.0')
    expect(formatScore(null)).toBe('—')
    expect(fixed(32, 4)).toBe('32.0000')
    expect(formatSigned(10)).toBe('+10.0')
    expect(formatSigned(-2.5)).toBe('-2.5')
    expect(formatSigned(null)).toBe('—')
    expect(formatRaw(8)).toBe('8.0')
    expect(formatRaw(205)).toBe('205.0')
    expect(trimNumber(0.4, 4)).toBe('0.4')
    expect(formatWeightPercent(0.4)).toBe('40%')
    expect(formatWeightPercent(0.1667)).toBe('16.67%')
    expect(formatWeightPercent(0.15)).toBe('15%')
    expect(formatWeightPercent(null)).toBe('—')
    expect(formatDateTime('2026-12-24T18:30:05')).toBe('2026-12-24 18:30')
    expect(formatDateTime(null)).toBe('—')
  })

  it('审计动作码均映射为中文标签', () => {
    const actions = [
      'ANALYTICS_OVERVIEW_VIEW',
      'ANALYTICS_BATCH_VIEW',
      'ANALYTICS_SMALL_SAMPLE_VIEW',
      'GROWTH_CLASS_SUMMARY_SMALL_GROUP_VIEW',
      'GROWTH_CONSENT_GRANT',
      'GROWTH_TEMPLATE_SUBMIT',
      'GROWTH_REVIEW_REVIEW',
      'FEATURE_FLAG_CHANGE',
      'MODEL_ROUTE_SWITCH',
      'USER_PROFILE_UPDATE',
      'USER_DISPLAY_NAME_UPDATE',
      'USER_PASSWORD_CHANGE',
      'USER_PASSWORD_RESET',
      'ANNOUNCEMENT_CREATE',
      'ANNOUNCEMENT_UPDATE',
      'ANNOUNCEMENT_PUBLISH',
      'ANNOUNCEMENT_REVOKE',
      'ANNOUNCEMENT_DELETE',
      'ANNOUNCEMENT_RESTORE',
    ]
    for (const action of actions) {
      expect(auditActionLabel(action)).not.toBe(action)
      expect(auditActionLabel(action)).toMatch(/[\u4e00-\u9fa5]/)
    }
    expect(auditActionLabel('CUSTOM_UNKNOWN')).toBe('CUSTOM_UNKNOWN')
  })

  it('字段错误列表转换为字段映射，模型回退原因具备中文说明', () => {
    const errors = [
      { field: 'jump.unit', message: '单位应为 cm' },
      { field: 'login', message: '请输入账号' },
    ]
    expect(fieldErrorMap(errors)).toEqual({ 'jump.unit': '单位应为 cm', login: '请输入账号' })
    expect(firstFieldError(errors, 'login')).toBe('请输入账号')
    expect(firstFieldError(errors, 'missing')).toBe('')
    expect(FALLBACK_REASON_LABELS.TIMEOUT).toContain('超时')
    expect(FALLBACK_REASON_LABELS.UNKNOWN_FACT).toContain('未知事实')
    expect(FALLBACK_REASON_LABELS.INVALID_JSON).toContain('非 JSON')
  })

  it('公告相对时间按分钟、小时、整天向下取整，非法/空日期回退 —', () => {
    const now = new Date(2026, 11, 27, 10, 0, 0)
    expect(formatRelativeTime('2026-12-27T09:59:30', now)).toBe('刚刚')
    expect(formatRelativeTime('2026-12-27T10:05:00', now)).toBe('刚刚')
    expect(formatRelativeTime('2026-12-27T09:30:00', now)).toBe('30 分钟前')
    expect(formatRelativeTime('2026-12-27T08:00:00', now)).toBe('2 小时前')
    expect(formatRelativeTime('2026-12-25T10:00:00', now)).toBe('2 天前')
    expect(formatRelativeTime('2026-08-25T10:00:00', now)).toBe('124 天前')
    expect(formatRelativeTime('', now)).toBe('—')
    expect(formatRelativeTime(null, now)).toBe('—')
    expect(formatRelativeTime('not-a-date', now)).toBe('—')
    expect(formatRelativeTime('2026-02-31T10:00:00', now)).toBe('—')
  })

  it('公告详情绝对时间按本地时间输出 YYYY/MM/DD HH:mm:ss', () => {
    expect(formatDateTimeSeconds('2026-12-24T18:29:22')).toBe('2026/12/24 18:29:22')
    expect(formatDateTimeSeconds('2026-12-24 18:29:22')).toBe('2026/12/24 18:29:22')
    expect(formatDateTimeSeconds('2026-12-24T18:29:05')).toBe('2026/12/24 18:29:05')
    expect(formatDateTimeSeconds('')).toBe('—')
    expect(formatDateTimeSeconds('invalid')).toBe('—')
    expect(formatDateTimeSeconds('2026-12-24T25:00:00')).toBe('—')
  })
})
