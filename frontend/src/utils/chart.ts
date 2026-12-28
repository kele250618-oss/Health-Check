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

import { themeState } from '@/composables/useTheme'

/** 图表配色统一从主题语义令牌读取，保证颜色只在 styles/main.css 中维护。 */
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
  hoverBand: string
  border: string
  textPrimary: string
  textSecondary: string
} {
  // 读取响应式主题状态，切换主题时使用 chartPalette 的 option computed 会重新计算
  void themeState.resolvedTheme.value
  return {
    primary: cssVar('--chart-1'),
    secondary: cssVar('--chart-2'),
    tertiary: cssVar('--chart-3'),
    neutral: cssVar('--chart-4'),
    grid: cssVar('--chart-grid'),
    axis: cssVar('--chart-axis'),
    surface: cssVar('--chart-surface'),
    hoverBand: cssVar('--chart-hover-band'),
    border: cssVar('--color-border'),
    textPrimary: cssVar('--color-text-primary'),
    textSecondary: cssVar('--color-text-secondary'),
  }
}

/** ECharts 主题对象：统一 tooltip、图例、坐标轴与导出背景，避免深色下残留白底。 */
export function chartTheme(): Record<string, unknown> {
  const palette = chartPalette()
  return {
    color: [palette.primary, palette.secondary, palette.tertiary, palette.neutral],
    backgroundColor: palette.surface,
    textStyle: { color: palette.textPrimary },
    legend: {
      textStyle: { color: palette.textSecondary },
    },
    tooltip: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderWidth: 1,
      transitionDuration: 0,
      confine: true,
      textStyle: { color: palette.textPrimary },
      axisPointer: {
        lineStyle: { color: palette.axis },
        crossStyle: { color: palette.axis },
        // 悬停带使用低透明度令牌，不再用不透明网格色，避免覆盖柱子/网格线
        shadowStyle: { color: palette.hoverBand },
      },
    },
    categoryAxis: {
      axisLine: { lineStyle: { color: palette.grid } },
      axisLabel: { color: palette.textSecondary },
      splitLine: { lineStyle: { color: palette.grid } },
    },
    valueAxis: {
      axisLine: { lineStyle: { color: palette.grid } },
      axisLabel: { color: palette.textSecondary },
      splitLine: { lineStyle: { color: palette.grid } },
    },
  }
}
