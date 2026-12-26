import { describe, expect, it } from 'vitest'
import { outcomeLabel, planStatusLabel } from '@/utils/growth'

describe('成长模块状态标签', () => {
  it('计划状态显示为中文，未知值退回原值', () => {
    expect(planStatusLabel('ACTIVE')).toBe('执行中')
    expect(planStatusLabel('PAUSED')).toBe('已暂停')
    expect(planStatusLabel('COMPLETED')).toBe('已完成')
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
