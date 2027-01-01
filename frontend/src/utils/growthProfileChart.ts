import type { EChartsOption } from 'echarts'
import type { DimensionView } from '@/api/growth'
import { chartPalette, type ChartDataTable } from '@/utils/chart'
import { formatScore } from '@/utils/format'

export type ProfileChartPalette = ReturnType<typeof chartPalette>
export type ProfileChartMode = 'radar' | 'none'

/**
 * 单个维度的画像取值：
 * - score = 该维度「已测且已评分」项目的得分均值（保留 1 位小数），只用于分布画像展示；
 * - 没有已评分项目时为 null（未测），不按 0 分计；
 * - itemSummary = 该维度已评分项目的名称（如「50 米跑」），作为雷达轴名第二行；未测时为「未测」。
 */
export interface DimensionScoreView {
  code: string
  label: string
  status: string
  statusLabel: string
  score: number | null
  measuredItems: number
  configuredItems: number | null
  itemSummary: string
  /** 例如「50 米跑 80.0 分；立定跳远 90.0 分」，未测维度为空字符串 */
  evidenceText: string
}

/** 把画像接口返回的五个维度折算为分布画像取值（只读、不落库、不改变原接口语义）。 */
export function buildDimensionScores(dimensions: DimensionView[]): DimensionScoreView[] {
  return (dimensions || []).map((d) => {
    const scored = (d.evidences || []).filter(
      (e) => e.points !== null && e.points !== undefined && Number.isFinite(Number(e.points)),
    )
    const sum = scored.reduce((acc, e) => acc + Number(e.points), 0)
    const score = scored.length ? Math.round((sum / scored.length) * 10) / 10 : null
    return {
      code: d.code,
      label: d.label,
      status: d.status,
      statusLabel: d.statusLabel,
      score,
      measuredItems: d.measuredItems,
      configuredItems: d.configuredItems,
      itemSummary: scored.length ? scored.map((e) => e.itemName).join(' / ') : '未测',
      evidenceText: scored.map((e) => `${e.itemName} ${formatScore(e.points)} 分`).join('；'),
    }
  })
}

/**
 * 画像图形形态：只要有一个维度有得分就画五维雷达（五角图），
 * 未测维度在轴名与数据表中标注「未测」，不按 0 分计；全部未测时不绘制。
 */
export function profileChartMode(scores: DimensionScoreView[]): ProfileChartMode {
  if (!scores.length || scores.every((s) => s.score === null)) return 'none'
  return 'radar'
}

function chartMax(scores: DimensionScoreView[]): number {
  const maxScore = Math.max(0, ...scores.map((s) => s.score ?? 0))
  return maxScore <= 100 ? 100 : Math.ceil(maxScore / 10) * 10
}

/**
 * 五维素质分布雷达画像（五角图）。
 * 五个维度始终都画在图上；未测维度的取值传 null（ECharts 会落在中心），
 * 轴名明确写「未测」、tooltip 与数据表也标注未测，不能把中心位置读成 0 分。
 */
export function buildProfileRadarOption(scores: DimensionScoreView[], c: ProfileChartPalette): EChartsOption {
  const max = chartMax(scores)
  return {
    tooltip: {
      trigger: 'item',
      confine: true,
      formatter: () =>
        scores
          .map((s) => `${s.label}：${s.score === null ? '未测（不按 0 分计）' : `${formatScore(s.score)} 分`}`)
          .join('<br/>'),
    },
    radar: {
      center: ['50%', '54%'],
      radius: '68%',
      splitNumber: 4,
      indicator: scores.map((s) => ({ name: `${s.label}\n${s.itemSummary}`, max })),
      axisName: { color: c.textSecondary, fontSize: 12, lineHeight: 16 },
      axisLabel: { show: false },
      axisLine: { lineStyle: { color: c.grid } },
      splitLine: { lineStyle: { color: c.grid } },
      splitArea: { show: false },
    },
    series: [
      {
        type: 'radar',
        name: '维度得分',
        symbolSize: 7,
        lineStyle: { width: 2, color: c.primary },
        itemStyle: { color: c.primary },
        areaStyle: { color: c.primary, opacity: 0.22 },
        label: { show: true, color: c.textPrimary, fontSize: 11, fontWeight: 500 },
        data: [{ value: scores.map((s) => s.score), name: '维度得分（已测项目得分均值）' }],
      },
    ],
  }
}

/** 图表配套数据表（EChart 组件「查看数据表」抽屉与打印回退共用）。 */
export function buildProfileChartTable(scores: DimensionScoreView[]): ChartDataTable {
  return {
    caption: '维度得分分布数据表：维度得分 = 该维度已测项目得分均值（满分 100 分），仅用于展示，不参与总分与排名；未测维度标注「未测」，不按 0 分计。',
    columns: [
      { key: 'label', label: '维度' },
      { key: 'status', label: '状态' },
      { key: 'score', label: '维度得分（已测项目均值）', align: 'right' },
      { key: 'evidence', label: '已测项目得分' },
    ],
    rows: scores.map((s) => ({
      label: s.label,
      status: s.statusLabel,
      score: s.score === null ? '未测' : `${formatScore(s.score)} 分`,
      evidence: s.evidenceText || '—',
    })),
  }
}

/** 图表长描述（读屏与低视力用户，同步显示在图表下方）。 */
export function buildProfileChartDescription(scores: DimensionScoreView[]): string {
  if (profileChartMode(scores) === 'none') return '暂无可用于绘制分布画像的已评分维度。'
  const parts = scores.map((s) => `${s.label} ${s.score === null ? '未测' : `${formatScore(s.score)} 分`}`)
  const scoredCount = scores.filter((s) => s.score !== null).length
  if (scoredCount === scores.length) {
    return `五维素质雷达画像：${parts.join('、')}。维度得分为该维度已测项目得分均值，满分 100 分，仅用于展示，不参与总分与排名。`
  }
  return `五维素质雷达画像（${scoredCount}/${scores.length} 维已测）：${parts.join('、')}。未测维度在图中标注「未测」、不按 0 分计（连线收至中心仅为图形闭合）；已测维度按得分均值绘制，仅用于展示，不参与总分与排名。`
}

/** 图表标题。 */
export function profileChartTitle(mode: ProfileChartMode): string {
  return mode === 'radar' ? '五维素质分布雷达画像' : '素质分布画像'
}

/** 图表可访问短名称。 */
export function profileChartAriaLabel(mode: ProfileChartMode): string {
  return mode === 'radar' ? '五维素质分布雷达画像' : '素质分布画像'
}
