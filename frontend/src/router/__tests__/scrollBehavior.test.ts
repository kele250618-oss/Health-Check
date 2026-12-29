import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveScrollBehavior } from '@/router'

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('resolveScrollBehavior 返回滚动恢复', () => {
  it('浏览器前进/后退存在 savedPosition 时原样返回', () => {
    const saved = { left: 0, top: 320 }
    expect(resolveScrollBehavior({ hash: '' }, {}, saved)).toBe(saved)
  })

  it('普通跳转回到顶部', () => {
    expect(resolveScrollBehavior({ hash: '' })).toEqual({ top: 0 })
  })

  it('hash 目标存在时滚动到锚点并带顶部偏移', () => {
    const target = document.createElement('div')
    target.id = 'report-section'
    document.body.appendChild(target)
    const result = resolveScrollBehavior({ hash: '#report-section' })
    expect(result).toMatchObject({ el: '#report-section', top: 80 })
    expect(['auto', 'smooth']).toContain((result as { behavior: string }).behavior)
  })

  it('hash 目标不存在或选择器非法时安全回退顶部', () => {
    expect(resolveScrollBehavior({ hash: '#missing' })).toEqual({ top: 0 })
    expect(resolveScrollBehavior({ hash: '#bad[id' })).toEqual({ top: 0 })
  })

  it('尊重 prefers-reduced-motion：减少动态效果时使用 auto', () => {
    const target = document.createElement('div')
    target.id = 'section'
    document.body.appendChild(target)
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }))
    const result = resolveScrollBehavior({ hash: '#section' })
    expect(result).toMatchObject({ el: '#section', top: 80, behavior: 'auto' })
    vi.unstubAllGlobals()
  })
})