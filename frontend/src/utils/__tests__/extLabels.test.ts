import { describe, expect, it, vi } from 'vitest'

vi.mock('@/api/admin', () => ({
  listItems: () =>
    Promise.resolve([
      { code: 'run50', name: '50 米跑' },
      { code: 'jump', name: '立定跳远' },
    ]),
}))

import { itemLabel, itemNames, loadItemNameMap, rpeLevelLabel } from '@/utils/extLabels'

describe('训练指南中文标签工具', () => {
  it('项目编码转中文名并保留原编码', async () => {
    const map = await loadItemNameMap()
    expect(map.run50).toBe('50 米跑')
    expect(itemLabel('run50', map)).toBe('50 米跑（run50）')
    expect(itemLabel('unknown', map)).toBe('unknown')
    expect(itemNames('run50,jump', map)).toBe('50 米跑（run50）、立定跳远（jump）')
    expect(itemNames(null, map)).toBe('')
  })

  it('RPE 分值转中文强度描述', () => {
    expect(rpeLevelLabel(2, 2)).toBe('很轻松')
    expect(rpeLevelLabel(2, 4)).toBe('轻松～中等')
    expect(rpeLevelLabel(2, 6)).toBe('中等～有点吃力')
    expect(rpeLevelLabel(6, 8)).toBe('较吃力')
    expect(rpeLevelLabel(null, null)).toBe('—')
  })
})