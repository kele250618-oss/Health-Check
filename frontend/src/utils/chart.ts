/** 图表数据表回退：列定义、行数据与可选标题。单元格值应已格式化为展示文本。 */
export interface ChartTableColumn {
  key: string
  label: string
  align?: 'left' | 'right' | 'center'
}

export type ChartTableRow = Record<string, string | number | null | undefined>

export interface ChartDataTable {
  caption?: string
  columns: ChartTableColumn[]
  rows: ChartTableRow[]
}

/** 图表配色统一从 :root 语义令牌读取，保证颜色只在 styles/main.css 中维护。 */
export function cssVar(name: string): string {
  if (typeof document === 'undefined') return ''
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

/** 数据可视化调色：主色 + 两个同色系 + 一个中性灰（禁止彩虹色）。 */
export function chartPalette(): {
  primary: string
  secondary: string
  tertiary: string
  neutral: string
  grid: string
  axis: string
  surface: string
  textPrimary: string
  textSecondary: string
} {
  return {
    primary: cssVar('--chart-1'),
    secondary: cssVar('--chart-2'),
    tertiary: cssVar('--chart-3'),
    neutral: cssVar('--chart-4'),
    grid: cssVar('--chart-grid'),
    axis: cssVar('--chart-axis'),
    surface: cssVar('--chart-surface'),
    textPrimary: cssVar('--color-text-primary'),
    textSecondary: cssVar('--color-text-secondary'),
  }
}
