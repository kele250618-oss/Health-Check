<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { EChartsOption } from 'echarts'
import {
  ArrowLeft,
  CircleCheck,
  DataAnalysis,
  DocumentChecked,
  Download,
  Histogram,
  Printer,
  RefreshRight,
  UserFilled,
  Warning,
} from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import MetricCard from '@/components/MetricCard.vue'
import StatePanel from '@/components/StatePanel.vue'
import DemoBadge from '@/components/DemoBadge.vue'
import EChart from '@/components/EChart.vue'
import { getBatchAnalytics } from '@/api/analytics'
import { listBatches } from '@/api/teacher'
import { ApiError } from '@/api/http'
import type { AnalyticsCount, AnalyticsItemStat, AnalyticsResponse, BatchSummary } from '@/api/types'
import { downloadBlob, formatDateTime, formatScore, toNumber, trimNumber } from '@/utils/format'
import { chartPalette, type ChartDataTable } from '@/utils/chart'
import {
  countShareText,
  findGradeThreshold,
  formatRate,
  rateCountText,
  ratePercent,
} from '@/utils/analytics'

const route = useRoute()
const router = useRouter()
const batchId = computed(() => Number(route.params.id))

const loading = ref(true)
const loadError = ref('')
const analytics = ref<AnalyticsResponse | null>(null)
const batches = ref<BatchSummary[]>([])

const ruleSet = computed(() => analytics.value?.ruleSet ?? null)
const levelInfo = computed(() => ruleSet.value?.levelInfo ?? { levelsEnabled: false, maxTotal: 100, gradeBands: [] })
const levelsEnabled = computed(
  () => levelInfo.value.levelsEnabled === true && (levelInfo.value.gradeBands || []).length > 0,
)
const sample = computed(() => analytics.value?.sample ?? null)
const metrics = computed(() => analytics.value?.metrics ?? null)
const dataQuality = computed(() => analytics.value?.dataQuality ?? null)
const notes = computed(() => analytics.value?.notes || [])
const suppressed = computed(() => analytics.value?.suppressed === true)
const validSample = computed(() => sample.value?.validPublished ?? 0)
const noPublishedSample = computed(() => !suppressed.value && validSample.value === 0)

const showKpi = computed(() => !!analytics.value && !suppressed.value)
const showRateKpis = computed(() => showKpi.value && levelsEnabled.value && validSample.value > 0)

const passThreshold = computed(() => findGradeThreshold(levelInfo.value, '及格', '合格'))
const excellentThreshold = computed(() => findGradeThreshold(levelInfo.value, '优秀'))

const ruleSetText = computed(() => {
  const rule = ruleSet.value
  if (!rule) return '—'
  return `${rule.code} v${rule.version} · ${rule.name}`
})
const maxTotalText = computed(() => trimNumber(levelInfo.value.maxTotal, 2))

const currentSummary = computed(() => batches.value.find((item) => item.id === batchId.value) || null)

const pageTitle = computed(() => analytics.value?.scope.batchName || currentSummary.value?.name || '班级/批次分析')
const pageDescription = computed(() => {
  const view = analytics.value
  if (view) {
    return `${view.scope.className || '—'} · ${view.scope.term || '—'} · 仅展示当前已发布版本的群体聚合，不含学生姓名、学号与个人明细，也不展示个人成绩榜。`
  }
  const summary = currentSummary.value
  return summary
    ? `${summary.className} · ${summary.term} · 仅展示当前已发布版本的群体聚合，不含学生姓名、学号与个人明细，也不展示个人成绩榜。`
    : '查看授权班级在当前已发布版本下的完成情况、等级构成、总分数段与单项达成率。'
})

const batchOptions = computed(() => {
  const options = batches.value.map((item) => ({ id: item.id, label: `${item.name} · ${item.className}` }))
  const view = analytics.value
  if (view && !options.some((item) => item.id === view.scope.batchId)) {
    options.unshift({ id: view.scope.batchId, label: `${view.scope.batchName} · ${view.scope.className || '—'}` })
  }
  if (batchId.value && !options.some((item) => item.id === batchId.value)) {
    options.unshift({ id: batchId.value, label: `批次 #${batchId.value}` })
  }
  return options
})

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const [view, batchList] = await Promise.all([
      getBatchAnalytics(batchId.value),
      // 批次选择器加载失败不应阻断分析主体；当前批次会由分析响应补入选项。
      listBatches().catch(() => [] as BatchSummary[]),
    ])
    analytics.value = view
    batches.value = batchList
  } catch (error) {
    analytics.value = null
    loadError.value = error instanceof ApiError ? error.message : '班级分析数据加载失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

function onBatchChange(value: unknown) {
  const nextId = Number(value)
  if (!Number.isFinite(nextId) || nextId <= 0 || nextId === batchId.value) return
  router.push(`/teacher/batches/${nextId}/analytics`)
}

function goBatch() {
  router.push(`/teacher/batches/${batchId.value}`)
}

function goHome() {
  router.push('/teacher')
}

watch(batchId, () => {
  load()
})

onMounted(load)

// ---------- 概览与口径 ----------
const suppressedTitle = computed(() => (validSample.value === 0 ? '暂无有效的已发布成绩' : '样本不足，已隐藏'))

const suppressionDescription = computed(() => {
  const view = analytics.value
  if (!view) return ''
  const empty = view.sample.validPublished === 0
  const fallback = empty ? '当前暂无有效的已发布成绩，无法生成统计。' : '有效已发布样本不足，已隐藏汇总指标与图表。'
  const reason = view.suppressionReason || fallback
  if (empty) {
    return `${reason} 样本不足，已隐藏：本页不展示汇总指标与图表，也不以 0% 代替“无数据”；待教师完成评分、复核并发布、有效样本达到抑制阈值后，这里会自动更新。完成情况可到批次工作台查看。样本不足仅为保护隐私，不代表无数据；可返回批次工作台查看个人记录。`
  }
  return `${reason} 样本不足，已隐藏：为避免在小班中反推个人，本页已整块隐藏汇总指标与全部图表；完成情况可到批次工作台查看，待有效样本达到抑制阈值后再查看分析。样本不足仅为保护隐私，不代表无数据；可返回批次工作台查看个人记录。`
})

const completionHint = computed(() => {
  const s = sample.value
  if (!s) return ''
  if (s.expected <= 0) return '暂无到期任务（应测为 0）'
  return `完成率 ${formatRate(metrics.value?.completionRate)} · 已测 ${s.tested} / 应测 ${s.expected} 人`
})

const passHint = computed(() => {
  if (!metrics.value?.passRate) return '规则版本未提供可用的「及格」等级阈值'
  const threshold = passThreshold.value
  return `达到「及格」及以上 ${rateCountText(metrics.value.passRate)}${
    threshold !== null ? `（阈值 ≥ ${trimNumber(threshold, 2)} 分）` : ''
  }`
})

const excellentHint = computed(() => {
  if (!metrics.value?.excellentRate) return '规则版本未提供可用的「优秀」等级阈值'
  const threshold = excellentThreshold.value
  return `「优秀」等级 ${rateCountText(metrics.value.excellentRate)}${
    threshold !== null ? `（阈值 ≥ ${trimNumber(threshold, 2)} 分）` : ''
  }`
})

const noticeText = computed(() => {
  if (!analytics.value) return ''
  if (noPublishedSample.value) {
    return metrics.value?.note || '暂无当前已发布的成绩。'
  }
  if (!levelsEnabled.value) {
    return metrics.value?.note || '该规则版本未配置等级，不显示及格率、良好率、优秀率与等级构成。'
  }
  return metrics.value?.note || ''
})

const averageTotalText = computed(() => {
  const value = metrics.value?.averageTotal
  return value === null || value === undefined ? '—' : `${formatScore(value)} 分`
})

const dataQualityHint = computed(() => {
  const dq = dataQuality.value
  if (!dq) return ''
  return `未设置性别 ${dq.missingSex} 人、未设置年级 ${dq.missingGrade} 人（在册学生 ${dq.students} 人）；未设置项单列计数，不参与对应分组分析，不强行推断。`
})

// ---------- 等级构成 ----------
const gradeRows = computed<AnalyticsCount[]>(() => analytics.value?.distributions.grades || [])

const gradeThresholdMap = computed<Record<string, number>>(() => {
  const map: Record<string, number> = {}
  for (const band of levelInfo.value.gradeBands || []) {
    const name = typeof band?.name === 'string' ? band.name : ''
    const value = toNumber(band?.minTotal)
    if (name && value !== null) map[name] = value
  }
  return map
})

const gradeChartOption = computed<EChartsOption>(() => {
  const rows = gradeRows.value
  const total = validSample.value
  const c = chartPalette()
  const colors = [c.primary, c.secondary, c.tertiary, c.neutral]
  return {
    grid: { left: 8, right: 12, top: 34, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? (params as { dataIndex?: number }[]) : []
        const row = rows[list[0]?.dataIndex ?? -1]
        if (!row) return ''
        const threshold = gradeThresholdMap.value[row.name]
        return `${row.name}<br/>人数：${row.count} 人<br/>占比：${countShareText(row, total)}（n=${total}）${
          threshold !== undefined ? `<br/>等级阈值：≥ ${trimNumber(threshold, 2)} 分` : ''
        }`
      },
    },
    xAxis: {
      type: 'category',
      data: rows.map((row) => row.name),
      axisLabel: { color: c.textSecondary, fontSize: 11, interval: 0 },
      axisLine: { lineStyle: { color: c.grid } },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      name: '人数',
      nameTextStyle: { color: c.textSecondary, fontSize: 11, padding: [0, 0, 0, 12] },
      axisLabel: { color: c.textSecondary, fontSize: 11 },
      splitLine: { lineStyle: { color: c.grid } },
    },
    series: [
      {
        type: 'bar',
        barWidth: rows.length > 4 ? 28 : 38,
        data: rows.map((row, index) => ({
          value: row.count,
          itemStyle: { color: colors[index % colors.length], borderRadius: [4, 4, 0, 0] },
        })),
        label: {
          show: true,
          position: 'top',
          formatter: (p: unknown) => {
            const idx = (p as { dataIndex?: number }).dataIndex ?? -1
            const row = rows[idx]
            return row ? `${row.count} 人\n${countShareText(row, total)}` : ''
          },
          color: c.textPrimary,
          fontSize: 11,
          fontWeight: 500,
          lineHeight: 14,
        },
      },
    ],
  }
})

const gradeTable = computed<ChartDataTable | null>(() => {
  const rows = gradeRows.value
  if (!rows.length) return null
  return {
    caption: `等级构成数据表（有效样本 n=${validSample.value}；阈值来自规则版本 ${ruleSetText.value}）`,
    columns: [
      { key: 'name', label: '等级' },
      { key: 'count', label: '人数', align: 'right' },
      { key: 'share', label: '占比', align: 'right' },
      { key: 'threshold', label: '等级阈值（分）', align: 'right' },
    ],
    rows: rows.map((row) => ({
      name: row.name,
      count: `${row.count} 人`,
      share: countShareText(row, validSample.value),
      threshold: gradeThresholdMap.value[row.name] !== undefined ? `≥ ${trimNumber(gradeThresholdMap.value[row.name], 2)}` : '—',
    })),
  }
})

const gradeDescription = computed(() => {
  const rows = gradeRows.value
  if (!rows.length) return ''
  return `等级构成（有效样本 n=${validSample.value}）：${rows
    .map((row) => `${row.name} ${row.count} 人（${countShareText(row, validSample.value)}）`)
    .join('、')}。占比分母为有效已发布样本数；等级阈值来自规则版本 ${ruleSetText.value}，不硬编码。`
})

// ---------- 总分数段 ----------
const bandRows = computed<AnalyticsCount[]>(() => analytics.value?.distributions.scoreBands || [])

const bandChartOption = computed<EChartsOption>(() => {
  const rows = bandRows.value
  const total = validSample.value
  const c = chartPalette()
  return {
    grid: { left: 8, right: 12, top: 30, bottom: 6, containLabel: true },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? (params as { dataIndex?: number }[]) : []
        const row = rows[list[0]?.dataIndex ?? -1]
        if (!row) return ''
        return `${row.name} 分<br/>人数：${row.count} 人<br/>占比：${countShareText(row, total)}（n=${total}）`
      },
    },
    xAxis: {
      type: 'category',
      data: rows.map((row) => row.name),
      axisLabel: {
        color: c.textSecondary,
        fontSize: 10,
        interval: 0,
        rotate: rows.length > 5 ? 30 : 0,
        lineHeight: 13,
      },
      axisLine: { lineStyle: { color: c.grid } },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      name: '人数',
      nameTextStyle: { color: c.textSecondary, fontSize: 11, padding: [0, 0, 0, 12] },
      axisLabel: { color: c.textSecondary, fontSize: 11 },
      splitLine: { lineStyle: { color: c.grid } },
    },
    series: [
      {
        type: 'bar',
        barWidth: rows.length > 6 ? 22 : 32,
        data: rows.map((row) => ({ value: row.count, itemStyle: { color: c.primary, borderRadius: [4, 4, 0, 0] } })),
        label: {
          show: true,
          position: 'top',
          formatter: (p: unknown) => {
            const idx = (p as { dataIndex?: number }).dataIndex ?? -1
            const row = rows[idx]
            return row ? `${row.count} 人` : ''
          },
          color: c.textPrimary,
          fontSize: 11,
          fontWeight: 500,
        },
      },
    ],
  }
})

const bandTable = computed<ChartDataTable | null>(() => {
  const rows = bandRows.value
  if (!rows.length) return null
  return {
    caption: `总分数段分布数据表（有效样本 n=${validSample.value}；满分 ${maxTotalText.value} 分）`,
    columns: [
      { key: 'name', label: '分数段（分）' },
      { key: 'count', label: '人数', align: 'right' },
      { key: 'share', label: '占比', align: 'right' },
    ],
    rows: rows.map((row) => ({
      name: row.name,
      count: `${row.count} 人`,
      share: countShareText(row, validSample.value),
    })),
  }
})

const bandDescription = computed(() => {
  const rows = bandRows.value
  if (!rows.length) return ''
  return `总分数段分布（有效样本 n=${validSample.value}，满分 ${maxTotalText.value} 分）：${rows
    .map((row) => `${row.name} 分 ${row.count} 人（${countShareText(row, validSample.value)}）`)
    .join('、')}。只统计当前已发布版本中总分非空的学生。`
})

// ---------- 单项得分 ≥60 比例 ----------
const sortedItems = computed<AnalyticsItemStat[]>(() => {
  const rows = [...(analytics.value?.items || [])]
  return rows.sort((a, b) => {
    const aPct = ratePercent(a.passRate)
    const bPct = ratePercent(b.passRate)
    if (aPct === null && bPct === null) return a.itemName.localeCompare(b.itemName, 'zh-CN')
    if (aPct === null) return 1
    if (bPct === null) return -1
    return aPct - bPct || a.itemName.localeCompare(b.itemName, 'zh-CN')
  })
})

const itemChartHeight = computed(() => `${Math.max(220, sortedItems.value.length * 46 + 64)}px`)

function itemHasRate(item: AnalyticsItemStat): boolean {
  // 分母 n=0 时无论 payload 如何都不计算比例，避免把无数据画成 0%
  return item.n > 0 && ratePercent(item.passRate) !== null
}

function itemAxisLabel(item: AnalyticsItemStat): string {
  if (itemHasRate(item)) return item.itemName
  return item.missing > 0 ? `${item.itemName}（未测）` : `${item.itemName}（无有效得分）`
}

const itemChartOption = computed<EChartsOption>(() => {
  const rows = sortedItems.value
  const c = chartPalette()
  return {
    grid: { left: 4, right: 64, top: 8, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? (params as { dataIndex?: number }[]) : []
        const row = rows[list[0]?.dataIndex ?? -1]
        if (!row) return ''
        const lines = [
          `有效得分人数 n：${row.n} 人（适用 ${row.applicable} 人，缺测 ${row.missing} 人）`,
          `缺测不进入分母、不补 0`,
        ]
        if (itemHasRate(row) && row.passRate) {
          lines.push(`得分 ≥60 人数：${row.passRate.numerator ?? '—'} / ${row.passRate.denominator ?? '—'} 人`)
          lines.push(`得分 ≥60 比例：${formatRate(row.passRate)}`)
        } else {
          lines.push('得分 ≥60 比例：无有效得分，不计算比例')
        }
        if (row.averagePoints !== null && row.averagePoints !== undefined) {
          lines.push(`平均得分：${formatScore(row.averagePoints)} 分`)
        }
        return `${row.itemName}（单位 ${row.unit}）<br/>${lines.join('<br/>')}`
      },
    },
    xAxis: {
      type: 'value',
      min: 0,
      max: 100,
      axisLabel: { color: c.textSecondary, fontSize: 11, formatter: '{value}%' },
      splitLine: { lineStyle: { color: c.grid } },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: rows.map((row) => itemAxisLabel(row)),
      axisLabel: {
        color: c.textPrimary,
        fontSize: 11,
        fontWeight: 500,
        width: 108,
        overflow: 'break',
        lineHeight: 14,
      },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: [
      {
        type: 'bar',
        barWidth: 16,
        data: rows.map((row) => {
          const pct = itemHasRate(row) ? ratePercent(row.passRate) : null
          return {
            value: pct,
            itemStyle: { color: c.primary, borderRadius: [0, 4, 4, 0] },
          }
        }),
        label: {
          show: true,
          position: 'right',
          formatter: (p: unknown) => {
            const idx = (p as { dataIndex?: number }).dataIndex ?? -1
            const row = rows[idx]
            return row && itemHasRate(row) && row.passRate ? formatRate(row.passRate) : ''
          },
          color: c.textPrimary,
          fontSize: 11,
          fontWeight: 500,
        },
      },
    ],
  }
})

const itemTable = computed<ChartDataTable | null>(() => {
  const rows = sortedItems.value
  if (!rows.length) return null
  return {
    caption: `单项得分≥60 比例数据表（分母为单项有效得分人数 n；缺测不进入分母、不补 0）`,
    columns: [
      { key: 'itemName', label: '项目' },
      { key: 'applicable', label: '适用人数', align: 'right' },
      { key: 'n', label: '有效人数 n', align: 'right' },
      { key: 'missing', label: '缺测', align: 'right' },
      { key: 'pass', label: '≥60 人数', align: 'right' },
      { key: 'passRate', label: '≥60 比例', align: 'right' },
      { key: 'average', label: '平均分', align: 'right' },
    ],
    rows: rows.map((row) => ({
      itemName: `${row.itemName}（${row.unit}）`,
      applicable: `${row.applicable} 人`,
      n: `${row.n} 人`,
      missing: `${row.missing} 人`,
      pass: itemHasRate(row) && row.passRate ? `${row.passRate.numerator ?? '—'} / ${row.passRate.denominator ?? '—'}` : '—',
      passRate: itemHasRate(row) && row.passRate ? formatRate(row.passRate) : '无有效得分',
      average:
        row.averagePoints === null || row.averagePoints === undefined ? '—' : `${formatScore(row.averagePoints)} 分`,
    })),
  }
})

const itemDescription = computed(() => {
  const rows = sortedItems.value
  if (!rows.length) return ''
  const parts = rows.map((row) => {
    const base = `${row.itemName}有效得分 ${row.n} 人（适用 ${row.applicable} 人，缺测 ${row.missing} 人）`
    if (!itemHasRate(row) || !row.passRate) return `${base}，无有效得分，不计算比例`
    const average =
      row.averagePoints === null || row.averagePoints === undefined ? '' : `，平均得分 ${formatScore(row.averagePoints)} 分`
    return `${base}，得分≥60 为 ${row.passRate.numerator ?? '—'}/${row.passRate.denominator ?? '—'} 人（${formatRate(row.passRate)}）${average}`
  })
  return `单项得分≥60 比例（按达成率由低到高排列；分母为该项已有有效得分的学生数，缺测不进入分母、不补 0）：${parts.join('；')}。`
})

// ---------------------------------------------------------------------------
// 导出与打印：只导出当前已授权、已通过小样本抑制的聚合结果，不含个人明细
// ---------------------------------------------------------------------------

const canExport = computed(() => !!analytics.value && !suppressed.value && validSample.value > 0)

function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '""'
  return `"${String(value).replace(/"/g, '""')}"`
}

function csvRows(rows: (string | number | null | undefined)[][]): string {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
}

function csvSection(title: string, headers: string[], rows: (string | number | null | undefined)[][]): string {
  return csvRows([[title], headers, ...rows])
}

function printPage() {
  window.print()
}

function exportCsv() {
  const view = analytics.value
  if (!view || !canExport.value) return
  const sections: string[] = []
  sections.push(
    csvRows([
      ['导出时间', new Date().toLocaleString('zh-CN', { hour12: false })],
      ['生成时间', view.generatedAt],
      ['班级', view.scope.className || '—'],
      ['批次', view.scope.batchName || '—'],
      ['学期', view.scope.term || '—'],
      ['规则版本', ruleSetText.value],
      ['有效样本 n', view.sample.validPublished],
      ['数据范围', '当前已发布版本；不含草稿、归档、已替代修订；仅聚合结果，不含学生姓名、学号与个人明细'],
      ['小样本规则', '有效已发布样本不足 5 人时隐藏指标；比例分母为有效样本或对应单项有效人数'],
    ]),
  )
  sections.push(
    csvSection(
      '样本与核心指标',
      ['指标', '值'],
      [
        ['在册学生', view.sample.totalStudents],
        ['免测', view.sample.exempt],
        ['应测', view.sample.expected],
        ['已测', view.sample.tested],
        ['待补测', view.sample.pendingMakeup],
        ['有效样本 n', view.sample.validPublished],
        ['完成率', formatRate(view.metrics?.completionRate)],
        ['平均总分', averageTotalText.value],
        ['及格率', levelsEnabled.value ? formatRate(view.metrics?.passRate) : '规则未配置等级'],
        ['良好率', levelsEnabled.value ? formatRate(view.metrics?.goodRate) : '规则未配置等级'],
        ['优秀率', levelsEnabled.value ? formatRate(view.metrics?.excellentRate) : '规则未配置等级'],
      ],
    ),
  )
  if (levelsEnabled.value && gradeRows.value.length) {
    sections.push(
      csvSection(
        '等级构成',
        ['等级', '人数', '占比', '等级阈值'],
        gradeRows.value.map((row) => [
          row.name,
          row.count,
          countShareText(row, view.sample.validPublished),
          gradeThresholdMap.value[row.name] !== undefined ? `≥ ${trimNumber(gradeThresholdMap.value[row.name], 2)}` : '—',
        ]),
      ),
    )
  }
  if (bandRows.value.length) {
    sections.push(
      csvSection(
        '总分数段',
        ['分数段', '人数', '占比'],
        bandRows.value.map((row) => [row.name, row.count, countShareText(row, view.sample.validPublished)]),
      ),
    )
  }
  if (sortedItems.value.length) {
    sections.push(
      csvSection(
        '单项得分≥60 比例',
        ['项目', '单位', '适用人数', '有效人数 n', '缺测', '≥60 人数', '≥60 比例', '平均分'],
        sortedItems.value.map((row) => [
          row.itemName,
          row.unit,
          row.applicable,
          row.n,
          row.missing,
          itemHasRate(row) ? row.passRate?.numerator ?? '—' : '—',
          itemHasRate(row) ? formatRate(row.passRate) : '无有效得分',
          row.averagePoints === null || row.averagePoints === undefined ? '—' : formatScore(row.averagePoints),
        ]),
      ),
    )
  }
  if (notes.value.length) {
    sections.push(csvRows([['口径说明'], ...notes.value.map((note) => [note])]))
  }
  const date = new Date().toISOString().slice(0, 10)
  const filename = `班级分析_${view.scope.className || '班级'}_${view.ruleSet?.code || '规则'}_${date}.csv`
  const blob = new Blob(['\ufeff' + sections.join('\r\n\r\n')], { type: 'text/csv;charset=utf-8' })
  downloadBlob(blob, filename)
}
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader eyebrow="教师端 · 班级/批次分析" :title="pageTitle" :description="pageDescription">
      <template #actions>
        <el-button class="no-print" plain :icon="ArrowLeft" @click="goBatch">返回批次工作台</el-button>
        <el-button class="no-print" plain @click="goHome">返回教学工作台</el-button>
        <el-button class="no-print" plain :icon="Printer" :disabled="!canExport" :title="canExport ? '打印当前批次聚合分析' : '小样本或暂无数据时不可打印'" @click="printPage">打印本页</el-button>
        <el-button
          class="no-print"
          plain
          :icon="Download"
          :disabled="!canExport"
          :title="canExport ? '导出当前批次聚合分析' : '小样本或暂无数据时不可导出'"
          @click="exportCsv"
        >
          导出 CSV
        </el-button>
        <el-button class="no-print" plain :icon="RefreshRight" :loading="loading" @click="load">刷新</el-button>
      </template>
    </PageHeader>

    <section class="hc-card analytics-toolbar no-print" aria-label="批次选择与数据范围">
      <div class="analytics-toolbar__picker">
        <label for="analytics-batch-select">切换教师授权批次</label>
        <el-select
          id="analytics-batch-select"
          :model-value="batchId"
          aria-label="切换教师授权批次"
          placeholder="选择已授权批次"
          style="width: 100%"
          @change="onBatchChange"
        >
          <el-option v-for="item in batchOptions" :key="item.id" :label="item.label" :value="item.id" />
        </el-select>
        <p class="analytics-toolbar__hint">仅列出您已获授权的批次；切换后按所选批次重新汇总，未授权批次由后端返回 403。</p>
      </div>
      <div class="analytics-toolbar__meta">
        <div>
          <span>数据范围</span>
          <strong>当前已发布版本（不混入草稿、归档与已替代修订）</strong>
        </div>
        <div>
          <span>规则版本</span>
          <strong>
            {{ ruleSetText }}
            <DemoBadge v-if="ruleSet?.demo" small />
          </strong>
        </div>
        <div>
          <span>生成时间</span>
          <strong>{{ analytics ? formatDateTime(analytics.generatedAt) : '—' }}</strong>
        </div>
      </div>
    </section>

    <StatePanel v-if="loading" type="loading" title="正在汇总班级分析" description="正在按当前已发布版本计算样本、等级构成、分数段与单项达成率。" />
    <StatePanel v-else-if="loadError" type="error" title="班级分析数据加载失败" :description="loadError" @retry="load" />

    <template v-else-if="analytics">
      <!-- 小样本抑制：整块隐藏 KPI 与图表，显示“样本不足，已隐藏” -->
      <StatePanel
        v-if="suppressed"
        type="empty"
        :title="suppressedTitle"
        :description="suppressionDescription"
      >
        <el-button plain :icon="ArrowLeft" @click="goBatch">返回批次工作台查看完成情况</el-button>
      </StatePanel>

      <template v-else>
        <!-- KPI -->
        <section class="kpi-grid" aria-label="关键指标">
          <MetricCard
            label="应测"
            :value="sample?.expected ?? 0"
            suffix="人"
            tone="primary"
            :hint="sample ? `班级 ${sample.totalStudents} 人 − 免测 ${sample.exempt} 人` : ''"
          >
            <template #icon><el-icon aria-hidden="true"><UserFilled /></el-icon></template>
          </MetricCard>
          <MetricCard
            label="已测"
            :value="sample?.tested ?? 0"
            suffix="人"
            tone="info"
            :hint="completionHint"
          >
            <template #icon><el-icon aria-hidden="true"><CircleCheck /></el-icon></template>
          </MetricCard>
          <MetricCard
            label="免测"
            :value="sample?.exempt ?? 0"
            suffix="人"
            tone="neutral"
            :hint="
              sample
                ? `免测审核通过，不计入应测${sample.pendingExemption > 0 ? `；另有 ${sample.pendingExemption} 人待审核` : ''}`
                : ''
            "
          >
            <template #icon><el-icon aria-hidden="true"><DocumentChecked /></el-icon></template>
          </MetricCard>
          <MetricCard
            label="待补测"
            :value="sample?.pendingMakeup ?? 0"
            suffix="人"
            :tone="(sample?.pendingMakeup ?? 0) > 0 ? 'accent' : 'neutral'"
            :hint="sample ? (sample.pendingMakeup > 0 ? `应测 ${sample.expected} − 已测 ${sample.tested}` : '已全部完成') : ''"
          >
            <template #icon><el-icon aria-hidden="true"><Warning /></el-icon></template>
          </MetricCard>
          <MetricCard
            v-if="showRateKpis"
            label="及格率"
            :value="formatRate(metrics?.passRate)"
            tone="primary"
            :hint="passHint"
          >
            <template #icon><el-icon aria-hidden="true"><Histogram /></el-icon></template>
          </MetricCard>
          <MetricCard
            v-if="showRateKpis"
            label="优秀率"
            :value="formatRate(metrics?.excellentRate)"
            tone="purple"
            :hint="excellentHint"
          >
            <template #icon><el-icon aria-hidden="true"><DataAnalysis /></el-icon></template>
          </MetricCard>
        </section>

        <!-- 口径与数据质量 -->
        <section class="hc-card context-card" aria-label="口径与数据质量">
          <div class="context-card__row">
            <div class="context-card__fact">
              <span>有效样本 n</span>
              <strong class="num">{{ validSample }}</strong>
            </div>
            <div class="context-card__fact">
              <span>平均总分</span>
              <strong class="num">{{ averageTotalText }}</strong>
            </div>
            <div class="context-card__fact">
              <span>规则满分</span>
              <strong class="num">{{ maxTotalText }} 分</strong>
            </div>
            <div class="context-card__fact">
              <span>等级配置</span>
              <strong>{{ levelsEnabled ? '已配置等级' : '未配置等级' }}</strong>
            </div>
          </div>
          <p v-if="noticeText" class="context-card__notice" role="note">{{ noticeText }}</p>
          <div v-if="dataQuality" class="context-card__dq">
            <span class="context-card__dq-label">数据质量</span>
            <span>未设置性别 <b class="num">{{ dataQuality.missingSex }}</b> 人</span>
            <span>未设置年级 <b class="num">{{ dataQuality.missingGrade }}</b> 人</span>
            <span>在册学生 <b class="num">{{ dataQuality.students }}</b> 人</span>
          </div>
          <p v-if="dataQualityHint" class="context-card__dq-hint">{{ dataQualityHint }}</p>
          <p class="context-card__compliance">
            本页仅展示当前已发布版本的群体聚合，统计数字由服务端计算、不调用模型生成；不返回学生姓名、学号与个人明细，也不展示个人成绩榜。
            小样本时 KPI 与图表整块隐藏，不以 0% 代替“无数据”。
          </p>
        </section>

        <!-- n=0：空态，不画图、不显示 0% -->
        <StatePanel
          v-if="noPublishedSample"
          type="empty"
          title="暂无当前已发布的成绩"
          description="当前批次还没有总分非空的当前已发布记录，因此不展示等级构成、总分数段与单项达成率。待教师完成评分、复核并发布后，这里会自动更新；不会用 0% 代替“无数据”。"
        >
          <el-button plain :icon="ArrowLeft" @click="goBatch">返回批次工作台</el-button>
        </StatePanel>

        <template v-else>
          <section class="charts-grid" aria-label="班级分析图表">
            <!-- 等级构成 -->
            <article class="hc-card chart-card">
              <div class="section-head">
                <div>
                  <h2>等级构成</h2>
                </div>
                <div class="section-head__side">
                  <PageHelpTip
                    label="等级构成说明"
                    :content="`各等级人数与占比；占比分母为有效已发布样本 n=${validSample}，阈值来自规则版本。`"
                  />
                </div>
              </div>
              <template v-if="levelsEnabled">
                <EChart
                  v-if="gradeRows.length"
                  :option="gradeChartOption"
                  :data-table="gradeTable"
                  :aria-description="gradeDescription"
                  export-name="班级等级构成"
                  height="252px"
                  aria-label="等级构成条形图"
                />
                <StatePanel v-else type="empty" compact title="暂无等级构成数据" description="当前有效样本中没有可汇总的等级记录。" />
              </template>
              <StatePanel
                v-else
                type="empty"
                compact
                title="该规则版本未配置等级"
                description="DEMO 模拟规则或未配置等级区间的规则版本不展示等级构成、及格率与优秀率；仅展示总分数段与单项达成率。"
              />
              <p class="chart-meta">
                <span>有效样本 n = {{ validSample }}</span>
                <span>规则版本 {{ ruleSetText }}</span>
                <span>生成时间 {{ formatDateTime(analytics.generatedAt) }}</span>
                <span>数据范围：当前已发布版本</span>
              </p>
            </article>

            <!-- 总分数段 -->
            <article class="hc-card chart-card">
              <div class="section-head">
                <div>
                  <h2>总分数段</h2>
                </div>
                <div class="section-head__side">
                  <PageHelpTip
                    label="总分数段说明"
                    :content="`按规则版本满分 ${maxTotalText} 分分段；柱高为人数，占比分母为 n=${validSample}。`"
                  />
                </div>
              </div>
              <EChart
                v-if="bandRows.length"
                :option="bandChartOption"
                :data-table="bandTable"
                :aria-description="bandDescription"
                export-name="班级总分数段分布"
                :height="bandRows.length > 5 ? '276px' : '252px'"
                aria-label="总分数段分布条形图"
              />
              <StatePanel v-else type="empty" compact title="暂无分数段数据" description="当前有效样本中没有可汇总的总分。" />
              <p class="chart-meta">
                <span>有效样本 n = {{ validSample }}</span>
                <span>规则版本 {{ ruleSetText }}</span>
                <span>生成时间 {{ formatDateTime(analytics.generatedAt) }}</span>
                <span>数据范围：当前已发布版本</span>
              </p>
            </article>

            <!-- 单项得分 ≥60 比例 -->
            <article class="hc-card chart-card chart-card--wide">
              <div class="section-head">
                <div>
                  <h2>单项得分≥60 比例</h2>
                </div>
                <div class="section-head__side">
                  <PageHelpTip
                    label="单项得分说明"
                    content="横向条形按达成率由低到高排列，优先关注靠前项目；分母为该项已有有效得分的学生数（n），缺测不进入分母、不补 0。"
                  />
                </div>
              </div>
              <EChart
                v-if="sortedItems.length"
                :option="itemChartOption"
                :data-table="itemTable"
                :aria-description="itemDescription"
                export-name="班级单项得分达标比例"
                :height="itemChartHeight"
                aria-label="各单项得分达到 60 分比例条形图"
              />
              <StatePanel v-else type="empty" compact title="暂无单项统计" description="当前有效样本中没有可统计的单项得分；缺测不计入分母，也不补 0。" />
              <p class="chart-meta">
                <span>有效样本 n = {{ validSample }}</span>
                <span>规则版本 {{ ruleSetText }}</span>
                <span>生成时间 {{ formatDateTime(analytics.generatedAt) }}</span>
                <span>数据范围：当前已发布版本</span>
              </p>
            </article>
          </section>

          <!-- 口径说明 -->
          <section v-if="notes.length" class="hc-card notes-card" aria-label="口径说明">
            <div class="section-head">
              <div>
                <h2>口径说明</h2>
              </div>
              <div class="section-head__side">
                <PageHelpTip
                  label="口径来源说明"
                  content="以下口径由服务端随分析结果返回，页面不改写统计数字。"
                />
              </div>
            </div>
            <ul class="notes-list">
              <li v-for="(note, index) in notes" :key="index">{{ note }}</li>
            </ul>
            <p class="notes-card__extra">
              指标口径：应测 = 班级学生数 − 已批准免测；已测 = 具有当前发布版成绩的学生数；待补测 = 应测 − 已测；
              有效样本 n = 当前发布版中总分非空且未批准免测的学生数；单项比例分母为该项已有有效得分的学生数。
            </p>
          </section>
        </template>
      </template>
    </template>
  </div>
</template>

<style scoped>
.analytics-toolbar {
  display: grid;
  grid-template-columns: minmax(240px, 0.9fr) minmax(0, 1.6fr);
  gap: 18px 24px;
  padding: 18px 22px;
  align-items: start;
}

.analytics-toolbar__picker {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.analytics-toolbar__picker label {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.analytics-toolbar__hint {
  font-size: var(--text-2xs);
  line-height: 1.6;
  color: var(--color-text-tertiary);
}

.analytics-toolbar__meta {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px 18px;
}

.analytics-toolbar__meta > div {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.analytics-toolbar__meta span {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.analytics-toolbar__meta strong {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1.55;
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 12px;
}

.kpi-grid :deep(.metric) {
  min-height: 118px;
  padding: 14px 16px;
}

.kpi-grid :deep(.metric__value) {
  font-size: var(--text-xl);
}

.context-card {
  padding: 16px 22px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.context-card__row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 28px;
}

.context-card__fact {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.context-card__fact span {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.context-card__fact strong {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}

.context-card__notice {
  padding: 8px 12px;
  border-radius: var(--radius-md);
  background: var(--color-warning-soft);
  border: 1px solid var(--color-warning-border);
  color: var(--color-warning);
  font-size: var(--text-xs);
  line-height: 1.65;
}

.context-card__dq {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 16px;
  padding-top: 8px;
  border-top: 1px solid var(--color-border-light);
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.context-card__dq-label {
  font-weight: 600;
  color: var(--color-text-primary);
}

.context-card__dq b {
  font-weight: 600;
  color: var(--color-text-primary);
}

.context-card__dq-hint {
  font-size: var(--text-2xs);
  line-height: 1.6;
  color: var(--color-text-tertiary);
}

.context-card__compliance {
  font-size: var(--text-2xs);
  line-height: 1.65;
  color: var(--color-text-tertiary);
}

.charts-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  align-items: start;
}

.chart-card {
  padding: 18px 20px 14px;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.chart-card--wide {
  grid-column: 1 / -1;
}

.chart-card .section-head {
  margin-bottom: 8px;
}

.chart-card .section-head p {
  line-height: 1.65;
}

.chart-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--color-border);
  font-size: var(--text-2xs);
  line-height: 1.6;
  color: var(--color-text-tertiary);
}

.chart-meta span {
  overflow-wrap: anywhere;
}

.notes-card {
  padding: 18px 22px;
}

.notes-list {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: var(--text-xs);
  line-height: 1.7;
  color: var(--color-text-secondary);
}

.notes-card__extra {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--color-border-light);
  font-size: var(--text-xs);
  line-height: 1.7;
  color: var(--color-text-tertiary);
}

@media (max-width: 1000px) {
  .analytics-toolbar {
    grid-template-columns: 1fr;
    gap: 14px;
  }
  .analytics-toolbar__meta {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .charts-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .analytics-toolbar {
    padding: 14px;
  }
  .analytics-toolbar__meta {
    grid-template-columns: 1fr;
    gap: 8px;
  }
  .context-card {
    padding: 14px;
  }
  .chart-card {
    padding: 14px 12px 12px;
  }
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .kpi-grid :deep(.metric) {
    min-height: 104px;
    padding: 12px;
  }
  .kpi-grid :deep(.metric__value) {
    font-size: var(--text-lg);
  }
  .notes-card {
    padding: 14px;
  }
}
</style>
