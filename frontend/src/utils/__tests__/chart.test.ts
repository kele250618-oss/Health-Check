import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useTheme } from '@/composables/useTheme'
import { chartPalette, chartTheme } from '@/utils/chart'

interface ThemeTooltip {
  backgroundColor: string
  borderColor: string
  borderWidth: number
  transitionDuration: number
  confine: boolean
  textStyle: { color: string }
  axisPointer: {
    lineStyle: { color: string }
    crossStyle: { color: string }
    shadowStyle: { color: string }
  }
}

interface ThemeShape {
  tooltip: ThemeTooltip
}

const mainCss = readFileSync(resolve(process.cwd(), 'src/styles/main.css'), 'utf8')

/** 从 main.css 指定选择器的第一个顶层块中提取 CSS 变量，避免测试里写死颜色值。 */
function varsFromBlock(source: string, selector: string): Record<string, string> {
  const selectorIndex = source.indexOf(`${selector} {`)
  if (selectorIndex < 0) throw new Error(`未找到 ${selector} 令牌块`)
  const open = source.indexOf('{', selectorIndex)
  const close = source.indexOf('\n}', open)
  const block = source.slice(open + 1, close)
  const vars: Record<string, string> = {}
  for (const match of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    vars[match[1]] = match[2].trim()
  }
  return vars
}

const lightVars = varsFromBlock(mainCss, ':root')
const darkVars = varsFromBlock(mainCss, 'html.dark')

function varsOfCurrentTheme(): Record<string, string> {
  return document.documentElement.classList.contains('dark') ? darkVars : lightVars
}

describe('图表主题：tooltip 不透明、无过渡、悬停带使用低透明度令牌', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.spyOn(window, 'getComputedStyle').mockImplementation((() => {
      const vars = varsOfCurrentTheme()
      return {
        getPropertyValue: (name: string) => vars[name] ?? '',
      } as unknown as CSSStyleDeclaration
    }) as typeof window.getComputedStyle)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    document.documentElement.classList.remove('dark')
    window.localStorage.clear()
  })

  function expectThemeFor(mode: 'light' | 'dark') {
    const { setMode } = useTheme()
    setMode(mode)
    const vars = mode === 'dark' ? darkVars : lightVars
    const palette = chartPalette()
    const theme = chartTheme() as unknown as ThemeShape

    expect(document.documentElement.classList.contains('dark')).toBe(mode === 'dark')
    expect(palette.hoverBand).toBe(vars['--chart-hover-band'])
    expect(theme.tooltip.backgroundColor).toBe(vars['--chart-surface'])
    expect(theme.tooltip.borderColor).toBe(vars['--color-border'])
    expect(theme.tooltip.textStyle.color).toBe(vars['--color-text-primary'])
    expect(theme.tooltip.transitionDuration).toBe(0)
    expect(theme.tooltip.confine).toBe(true)
    expect(theme.tooltip.axisPointer.lineStyle.color).toBe(vars['--chart-axis'])
    expect(theme.tooltip.axisPointer.crossStyle.color).toBe(vars['--chart-axis'])
    // 关键：悬停带用低透明度 --chart-hover-band，而不是不透明的 --chart-grid
    expect(theme.tooltip.axisPointer.shadowStyle.color).toBe(vars['--chart-hover-band'])
    expect(theme.tooltip.axisPointer.shadowStyle.color).not.toBe(vars['--chart-grid'])
    expect(theme.tooltip.axisPointer.shadowStyle.color).not.toBe(palette.grid)
    // 不引入模糊/毛玻璃类字段
    expect(theme.tooltip).not.toHaveProperty('backdropFilter')
    expect(theme.tooltip).not.toHaveProperty('filter')
    expect(
      Object.keys(theme.tooltip).filter((key) => /backdrop|blur|filter/i.test(key)),
    ).toEqual([])
  }

  it('浅色模式：shadowStyle 取 --chart-hover-band（低透明度），非 --chart-grid', () => {
    expect(lightVars['--chart-hover-band']).toBe('rgba(20, 32, 30, 0.06)')
    expect(lightVars['--chart-hover-band']).not.toBe(lightVars['--chart-grid'])
    expectThemeFor('light')
  })

  it('深色模式：shadowStyle 取深色 --chart-hover-band，背景仍为不透明 surface', () => {
    expect(darkVars['--chart-hover-band']).toBe('rgba(232, 236, 234, 0.08)')
    expect(darkVars['--chart-hover-band']).not.toBe(darkVars['--chart-grid'])
    expectThemeFor('dark')
  })
})
