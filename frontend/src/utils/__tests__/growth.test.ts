import { describe, expect, it } from 'vitest'
import {
  addMinutesToDateTime,
  formatLocalDateTime,
  outcomeLabel,
  parseLocalDateTime,
  planStatusLabel,
  toApiDateTime,
} from '@/utils/growth'

describe('成长模块状态标签', () => {
  it('计划状态显示为中文，未知值退回原值', () => {
    expect(planStatusLabel('ACTIVE')).toBe('执行中')
    expect(planStatusLabel('PAUSED')).toBe('已暂停')
    expect(planStatusLabel('COMPLETED')).toBe('已完成')
    expect(planStatusLabel('EXPIRED')).toBe('已过期')
    expect(planStatusLabel(null)).toBe('—')
    expect(planStatusLabel('UNKNOWN')).toBe('UNKNOWN')
  })

  it('课次打卡完成情况显示为中文', () => {
    expect(outcomeLabel('DONE')).toBe('已完成')
    expect(outcomeLabel('PARTIAL')).toBe('部分完成')
    expect(outcomeLabel('ABORTED')).toBe('中途停止')
    expect(outcomeLabel(null)).toBe('—')
  })
})

describe('训练计划日期时间辅助（秒级）', () => {
  it('解析并格式化本地日期时间，保留秒', () => {
    const date = parseLocalDateTime('2027-01-05 19:00:15')
    expect(date).not.toBeNull()
    expect(formatLocalDateTime(date!)).toBe('2027-01-05 19:00:15')
    expect(parseLocalDateTime('2027-01-05T19:00:15')).not.toBeNull()
    expect(parseLocalDateTime('2027-02-31 19:00:00')).toBeNull()
    expect(parseLocalDateTime('not-a-date')).toBeNull()
  })

  it('转后端 ISO 字符串并支持按分钟推算结束时间', () => {
    expect(toApiDateTime('2027-01-05 19:00:15')).toBe('2027-01-05T19:00:15')
    expect(addMinutesToDateTime('2027-01-05 19:00:15', 25)).toBe('2027-01-05 19:25:15')
    expect(addMinutesToDateTime('2027-12-31 23:50:00', 20)).toBe('2028-01-01 00:10:00')
  })
})
