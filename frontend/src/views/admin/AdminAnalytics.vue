<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { EChartsOption } from 'echarts'
import {
  ArrowLeft,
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
import { getAdminAnalytics } from '@/api/analytics'
import { ApiError } from '@/api/http'
import type {
  AdminAnalyticsGroupStat,
  AdminAnalyticsResponse,
  AnalyticsCount,
  AnalyticsDimension,
  AnalyticsItemStat,
  RuleLevelInfo,
} from '@/api/types'
import { downloadBlob, formatDateTime, formatScore, toNumber, trimNumber } from '@/utils/format'
import { chartPalette, type ChartDataTable } from '@/utils/chart'
import {
  buildChartExportName,
  countShareText,
  findGradeThreshold,
  formatRate,
  rateCountText,
  ratePercent,
} from '@/utils/analytics'
import { readPositiveIntQuery, readStringQuery, useRouteQuery } from '@/utils/queryState'

const route = useRoute()
const router = useRouter()
const DIMENSION_VALUES = ['CLASS', 'MAJOR', 'YEAR', 'GRADE'] as const

const loading = ref(true)
const loadError = ref('')
const data = ref<AdminAnalyticsResponse | null>(null)

const rawRuleSetId = readPositiveIntQuery(route.query, 'ruleSetId', 0)
const ruleSetId = ref<number | null>(rawRuleSetId > 0 ? rawRuleSetId : null)
const term = ref(typeof route.query.term === 'string' ? route.query.term.slice(0, 30) : '')
const rawClassId = readPositiveIntQuery(route.query, 'classId', 0)
const classId = ref<number | null>(rawClassId > 0 ? rawClassId : null)
const dimension = ref<AnalyticsDimension>(readStringQuery(route.query, 'dimension', DIMENSION_VALUES, 'CLASS'))
const routeQuery = useRouteQuery(route)

function syncAnalyticsQuery() {
  void routeQuery.replace(
    {
      ruleSetId: ruleSetId.value ?? null,
      term: term.value || '',
      classId: classId.value ?? null,
      dimension: dimension.value,
    },
    { ruleSetId: null, term: '', classId: null, dimension: 'CLASS' },
  )
}

const dimOptions: { value: AnalyticsDimension; label: string }[] = [
  { value: 'CLASS', label: '按班级' },
  { value: 'MAJOR', label: '按专业' },
  { value: 'YEAR', label: '按学年' },
  { value: 'GRADE', label: '按年级' },
]

const demoLevel: RuleLevelInfo = { levelsEnabled: false, maxTotal: 100, gradeBands: [] }

const ruleSetOptions = computed(() => data.value?.ruleSets || [])
const classOptions = computed(() => data.value?.classes || [])
const termOptions = computed(() => data.value?.terms || [])
const selectedRuleSet = computed(() => data.value?.ruleSet || null)
const levelInfo = computed(() => selectedRuleSet.value?.levelInfo || demoLevel)
const levelsEnabled = computed(
  () => levelInfo.value.levelsEnabled === true && (levelInfo.value.gradeBands || []).length > 0,
)
const sample = computed(() => data.value?.sample || null)
const metrics = computed(() => data.value?.metrics || null)
const groups = computed<AdminAnalyticsGroupStat[]>(() => data.value?.groups || [])
const items = computed<AnalyticsItemStat[]>(() => data.value?.items || [])
const coverage = computed(() => data.value?.ruleSetCoverage || [])
const modelQuality = computed(() => data.value?.modelQuality || null)
const dataQuality = computed(() => data.value?.dataQuality || null)
const notes = computed(() => data.value?.notes || [])
const suppressed = computed(() => data.value?.suppressed === true)
const validSample = computed(() => sample.value?.validPublished ?? 0)
const noPublishedSample = computed(() => !!data.value && !suppressed.value && validSample.value === 0)
const showKpi = computed(() => !!data.value && !suppressed.value)
const showRateKpis = computed(() => showKpi.value && levelsEnabled.value && validSample.value > 0)

const ruleSetText = computed(() => {
  const rule = selectedRuleSet.value
  if (!rule) return '—'
  return `${rule.code} v${rule.version} · ${rule.name}`
})
const maxTotalText = computed(() => trimNumber(levelInfo.value.maxTotal, 2))
const dimensionLabel = computed(() => dimOptions.find((item) => item.value === data.value?.dimension)?.label || '按班级')
const classFilterText = computed(() => {
  if (!classId.value) return '全部班级'
  return classOptions.value.find((item) => item.id === classId.value)?.label || `班级 #${classId.value}`
})
const termFilterText = computed(() => term.value || '全部学期')
const filterSummary = computed(
  () => `${ruleSetText.value}；${termFilterText.value}；${classFilterText.value}；${dimensionLabel.value}`,
)

/** 导出文件名范围段：学期 + 班级 + 聚合维度；规则版本与生成时间由 buildChartExportName 统一拼接。 */
const exportScopeParts = computed(() => [termFilterText.value, classFilterText.value, dimensionLabel.value])

/** 逐图 PNG / CSV 文件名：`图表名_规则版本_学期_班级_维度_生成时间.ext`。 */
function chartExportName(chart: string, extension: 'png' | 'csv' = 'png'): string {
  return buildChartExportName({
    chart,
    ruleSet: selectedRuleSet.value,
    scopeParts: exportScopeParts.value,
    generatedAt: data.value?.generatedAt,
    extension,
  })
}

const exportNames = computed(() => ({
  grade: chartExportName('全校等级构成'),
  band: chartExportName('全校总分数段分布'),
  item: chartExportName('各单项得分达标比例'),
  group: chartExportName('分组统计对比'),
  coverage: chartExportName('规则版本覆盖'),
  csv: chartExportName('统计分析', 'csv'),
}))

const passThreshold = computed(() => findGradeThreshold(levelInfo.value, '及格', '合格'))
const excellentThreshold = computed(() => findGradeThreshold(levelInfo.value, '优秀'))

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const view = await getAdminAnalytics({
      ruleSetId: ruleSetId.value,
      term: term.value || null,
      classId: classId.value,
      dimension: dimension.value,
    })
    data.value = view
    if (ruleSetId.value === null && view.selectedRuleSetId !== null) {
      ruleSetId.value = view.selectedRuleSetId
    }
    syncAnalyticsQuery()
  } catch (error) {
    data.value = null
    loadError.value = error instanceof ApiError ? error.message : '全局分析数据加载失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

watch(routeQuery.query, (query) => {
  const nextRuleRaw = readPositiveIntQuery(query, 'ruleSetId', 0)
  const nextRule = nextRuleRaw > 0 ? nextRuleRaw : null
  const nextTerm = typeof query.term === 'string' ? query.term.slice(0, 30) : ''
  const nextClassRaw = readPositiveIntQuery(query, 'classId', 0)
  const nextClass = nextClassRaw > 0 ? nextClassRaw : null
  const nextDimension = readStringQuery(query, 'dimension', DIMENSION_VALUES, 'CLASS')
  const changed =
    nextRule !== ruleSetId.value ||
    nextTerm !== term.value ||
    nextClass !== classId.value ||
    nextDimension !== dimension.value
  if (!changed) return
  ruleSetId.value = nextRule
  term.value = nextTerm
  classId.value = nextClass
  dimension.value = nextDimension
  void load()
})

function goHome() {
  router.push('/admin')
}

function printPage() {
  // 打印前展开「口径说明」，避免折叠内容缺失；打印仍为同步调用
  notesOpen.value = ['notes']
  return nextTick().then(() => {
    window.print()
  })
}

// 口径说明默认折叠，节省版面；打印时自动展开
const notesOpen = ref<string[]>([])

const averageTotalText = computed(() => {
  const value = metrics.value?.averageTotal
  return value === null || value === undefined ? '—' : `${formatScore(value)} 分`
})

const noticeText = computed(() => {
  if (!data.value) return ''
  if (noPublishedSample.value) return metrics.value?.note || '所选范围内暂无当前已发布成绩。'
  if (!levelsEnabled.value && !suppressed.value) {
    return metrics.value?.note || '该规则版本未配置等级，不显示及格率、良好率、优秀率与等级构成。'
  }
  return metrics.value?.note || ''
})

const suppressedTitle = computed(() =>
  validSample.value === 0 ? '暂无有效的已发布成绩' : '有效样本不足，已隐藏汇总指标与图表',
)

const suppressionDescription = computed(() => {
  if (!data.value) return ''
  const base = data.value.suppressionReason || `有效已发布样本不足 5 人，已隐藏汇总指标与图表。`
  if (validSample.value === 0) {
    return `${base} 本页不展示 KPI、分数段、单项率和分组指标；规则版本覆盖、模型质量与数据质量等治理信息仍可查看。待教师完成评分、复核并发布后，这里会自动更新。`
  }
  return `${base} 为避免在小组中反推个人，本页不展示 KPI、分数段、单项率和分组指标；规则版本覆盖、模型质量与数据质量等治理信息仍可查看。`
})

// ---------------------------------------------------------------------------
// 分布图表
// ---------------------------------------------------------------------------

const gradeRows = computed<AnalyticsCount[]>(() => data.value?.distributions.grades || [])
const bandRows = computed<AnalyticsCount[]>(() => data.value?.distributions.scoreBands || [])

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
      threshold:
        gradeThresholdMap.value[row.name] !== undefined
          ? `≥ ${trimNumber(gradeThresholdMap.value[row.name], 2)}`
          : '—',
    })),
  }
})

const gradeDescription = computed(() => {
  const rows = gradeRows.value
  if (!rows.length) return ''
  return `等级构成（有效样本 n=${validSample.value}）：${rows
    .map((row) => `${row.name} ${row.count} 人（${countShareText(row, validSample.value)}）`)
    .join('、')}。占比分母为有效已发布样本数，等级阈值来自规则版本，不硬编码。`
})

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

// ---------------------------------------------------------------------------
// 单项达成率
// ---------------------------------------------------------------------------

function itemHasRate(item: AnalyticsItemStat): boolean {
  return item.n > 0 && ratePercent(item.passRate) !== null
}

const sortedItems = computed<AnalyticsItemStat[]>(() => {
  const rows = [...items.value]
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

const itemAxisLabel = (item: AnalyticsItemStat): string => {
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
          '缺测不进入分母、不补 0',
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
        data: rows.map((row) => ({
          value: itemHasRate(row) ? ratePercent(row.passRate) : null,
          itemStyle: { color: c.primary, borderRadius: [0, 4, 4, 0] },
        })),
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
    caption: '单项得分≥60 比例数据表（分母为单项有效得分人数 n；缺测不进入分母、不补 0）',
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
      pass:
        itemHasRate(row) && row.passRate
          ? `${row.passRate.numerator ?? '—'} / ${row.passRate.denominator ?? '—'}`
          : '—',
      passRate: itemHasRate(row) && row.passRate ? formatRate(row.passRate) : '无有效得分',
      average:
        row.averagePoints === null || row.averagePoints === undefined
          ? '—'
          : `${formatScore(row.averagePoints)} 分`,
    })),
  }
})

const itemDescription = computed(() => {
  const rows = sortedItems.value
  if (!rows.length) return ''
  const parts = rows.map((row) => {
    const base = `${row.itemName}有效得分 ${row.n} 人（适用 ${row.applicable} 人，缺测 ${row.missing} 人）`
    if (!itemHasRate(row) || !row.passRate) return `${base}，无有效得分，不计算比例`
    return `${base}，得分≥60 为 ${row.passRate.numerator ?? '—'}/${row.passRate.denominator ?? '—'} 人（${formatRate(row.passRate)}）`
  })
  return `单项得分≥60 比例（按达成率由低到高排列；分母为该项已有有效得分的学生数，缺测不进入分母、不补 0）：${parts.join('；')}。`
})

// ---------------------------------------------------------------------------
// 分组对比
// ---------------------------------------------------------------------------

const groupChartHeight = computed(() => `${Math.max(240, groups.value.length * 52 + 72)}px`)
const groupChartTitle = computed(() => (levelsEnabled.value ? '各分组及格率' : '各分组有效样本'))
const groupChartSubtitle = computed(() =>
  levelsEnabled.value
    ? '条形为达到「及格」等级及以上的比例，标签附有效样本量；不排名，仅用于发现差距。'
    : '该规则版本未配置等级，按分组展示有效已发布样本数，不计算及格率。',
)

function groupHasRate(group: AdminAnalyticsGroupStat): boolean {
  return levelsEnabled.value && group.sample.validPublished > 0 && ratePercent(group.passRate) !== null
}

const groupChartOption = computed<EChartsOption>(() => {
  const rows = groups.value
  const c = chartPalette()
  const showRate = levelsEnabled.value
  return {
    grid: { left: 4, right: 60, top: 8, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? (params as { dataIndex?: number }[]) : []
        const row = rows[list[0]?.dataIndex ?? -1]
        if (!row) return ''
        const lines = [
          `有效样本 n：${row.sample.validPublished} 人`,
          `应测：${row.sample.expected} 人；已测：${row.sample.tested} 人；免测：${row.sample.exempt} 人`,
        ]
        if (showRate && groupHasRate(row)) {
          lines.push(`及格率：${formatRate(row.passRate)}（${rateCountText(row.passRate)}）`)
        } else if (showRate) {
          lines.push('及格率：样本不足或未配置等级，不计算')
        }
        if (row.averageTotal !== null && row.averageTotal !== undefined) {
          lines.push(`平均总分：${formatScore(row.averageTotal)} 分`)
        }
        return `${row.label}<br/>${lines.join('<br/>')}`
      },
    },
    xAxis: {
      type: 'value',
      min: 0,
      ...(showRate ? { max: 100 } : {}),
      axisLabel: {
        color: c.textSecondary,
        fontSize: 11,
        formatter: showRate ? '{value}%' : '{value}',
      },
      splitLine: { lineStyle: { color: c.grid } },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: rows.map((row) => row.label),
      axisLabel: {
        color: c.textPrimary,
        fontSize: 11,
        fontWeight: 500,
        width: 160,
        overflow: 'break',
        lineHeight: 14,
      },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: [
      {
        type: 'bar',
        barWidth: 18,
        data: rows.map((row) => ({
          value: showRate
            ? groupHasRate(row)
              ? ratePercent(row.passRate)
              : null
            : row.sample.validPublished,
          itemStyle: { color: showRate ? c.primary : c.secondary, borderRadius: [0, 4, 4, 0] },
        })),
        label: {
          show: true,
          position: 'right',
          formatter: (p: unknown) => {
            const idx = (p as { dataIndex?: number }).dataIndex ?? -1
            const row = rows[idx]
            if (!row) return ''
            if (showRate) {
              return groupHasRate(row) ? formatRate(row.passRate) : '样本不足'
            }
            return `${row.sample.validPublished} 人`
          },
          color: c.textPrimary,
          fontSize: 11,
          fontWeight: 500,
        },
      },
    ],
  }
})

const groupTable = computed<ChartDataTable | null>(() => {
  if (!groups.value.length) return null
  return {
    caption: `分组统计表（${dimensionLabel.value}；有效样本不足 5 人的分组已隐藏比例）`,
    columns: [
      { key: 'label', label: '分组' },
      { key: 'students', label: '在册人数', align: 'right' },
      { key: 'expected', label: '应测', align: 'right' },
      { key: 'valid', label: '有效样本', align: 'right' },
      { key: 'passRate', label: '及格率', align: 'right' },
      { key: 'excellentRate', label: '优秀率', align: 'right' },
      { key: 'average', label: '平均总分', align: 'right' },
      { key: 'state', label: '说明' },
    ],
    rows: groups.value.map((row) => ({
      label: row.subLabel ? `${row.label}（${row.subLabel}）` : row.label,
      students: `${row.sample.totalStudents} 人`,
      expected: `${row.sample.expected} 人`,
      valid: `${row.sample.validPublished} 人`,
      passRate: row.suppressed ? '样本不足，已隐藏' : formatRate(row.passRate),
      excellentRate: row.suppressed ? '样本不足，已隐藏' : formatRate(row.excellentRate),
      average:
        row.averageTotal === null || row.averageTotal === undefined ? '—' : `${formatScore(row.averageTotal)} 分`,
      state: row.suppressed ? '有效样本 <5，已隐藏指标' : !levelsEnabled.value ? '规则未配置等级' : '—',
    })),
  }
})

const groupDescription = computed(() => {
  if (!groups.value.length) return ''
  const parts = groups.value.map((row) => {
    const base = `${row.label}有效样本 ${row.sample.validPublished} 人（应测 ${row.sample.expected} 人）`
    if (row.suppressed) return `${base}，样本不足，已隐藏比例`
    if (!levelsEnabled.value) return `${base}，规则未配置等级`
    return `${base}，及格率 ${formatRate(row.passRate)}`
  })
  return `分组对比（${dimensionLabel.value}）：${parts.join('；')}。比例分母为各组有效已发布样本数，不排名。`
})

// ---------------------------------------------------------------------------
// 规则版本覆盖
// ---------------------------------------------------------------------------

const coverageChartOption = computed<EChartsOption>(() => {
  const rows = coverage.value
  const c = chartPalette()
  return {
    grid: { left: 4, right: 56, top: 8, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis',
      // 单系列横向条形图常铺满轴宽，不画整块轴阴影，仅保留数据提示框
      axisPointer: { type: 'none' },
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? (params as { dataIndex?: number }[]) : []
        const row = rows[list[0]?.dataIndex ?? -1]
        if (!row) return ''
        return `${row.code} v${row.version}${row.demo ? '（模拟数据）' : ''}<br/>有效样本：${row.validPublished}<br/>批次：${row.batchCount}；班级：${row.classCount}<br/>等级配置：${row.levelsEnabled ? '已配置' : '未配置'}`
      },
    },
    xAxis: {
      type: 'value',
      min: 0,
      axisLabel: { color: c.textSecondary, fontSize: 11 },
      splitLine: { lineStyle: { color: c.grid } },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: rows.map((row) => `${row.code} v${row.version}${row.demo ? '（模拟）' : ''}`),
      axisLabel: {
        color: c.textPrimary,
        fontSize: 11,
        fontWeight: 500,
        width: 132,
        overflow: 'break',
        lineHeight: 14,
      },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: [
      {
        type: 'bar',
        barWidth: 18,
        data: rows.map((row) => ({
          value: row.validPublished,
          itemStyle: { color: row.demo ? c.neutral : c.primary, borderRadius: [0, 4, 4, 0] },
        })),
        label: {
          show: true,
          position: 'right',
          formatter: (p: unknown) => {
            const idx = (p as { dataIndex?: number }).dataIndex ?? -1
            const row = rows[idx]
            return row ? `${row.validPublished} 人` : ''
          },
          color: c.textPrimary,
          fontSize: 11,
          fontWeight: 500,
        },
      },
    ],
  }
})

const coverageTable = computed<ChartDataTable | null>(() => {
  if (!coverage.value.length) return null
  return {
    caption: '规则版本覆盖数据表（有效样本只计当前已发布且未批准免测的记录）',
    columns: [
      { key: 'version', label: '规则版本' },
      { key: 'state', label: '状态' },
      { key: 'levels', label: '等级配置' },
      { key: 'batches', label: '批次数', align: 'right' },
      { key: 'classes', label: '班级数', align: 'right' },
      { key: 'valid', label: '有效样本', align: 'right' },
    ],
    rows: coverage.value.map((row) => ({
      version: `${row.code} v${row.version}`,
      state: `${row.enabled ? '已启用' : '草稿'}${row.demo ? ' · 模拟数据' : ''}`,
      levels: row.levelsEnabled ? '已配置' : '未配置',
      batches: `${row.batchCount}`,
      classes: `${row.classCount}`,
      valid: `${row.validPublished}`,
    })),
  }
})

const coverageDescription = computed(() => {
  if (!coverage.value.length) return ''
  return `规则版本覆盖：${coverage.value
    .map(
      (row) =>
        `${row.code} v${row.version}（${row.enabled ? '已启用' : '草稿'}${row.demo ? '，模拟数据' : ''}）批次 ${row.batchCount} 个、班级 ${row.classCount} 个、有效样本 ${row.validPublished} 人`,
    )
    .join('；')}。不同规则版本不合并计算趋势或等级。`
})

// ---------------------------------------------------------------------------
// CSV 导出
// ---------------------------------------------------------------------------

const canExport = computed(() => !!data.value && !suppressed.value && validSample.value > 0)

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

function exportCsv() {
  const view = data.value
  if (!view || !canExport.value) return
  const sections: string[] = []
  sections.push(
    csvRows([
      ['导出时间', new Date().toLocaleString('zh-CN', { hour12: false })],
      ['生成时间', view.generatedAt],
      ['规则版本', ruleSetText.value],
      ['学期筛选', termFilterText.value],
      ['班级筛选', classFilterText.value],
      ['聚合维度', dimensionLabel.value],
      ['有效样本 n', view.sample.validPublished],
      ['数据范围', '当前已发布版本；不含草稿、归档、已替代修订；聚合结果不含学生个人明细'],
      ['小样本规则', '有效已发布样本不足 5 人时隐藏指标；比例分母为有效样本或对应单项有效人数'],
    ]),
  )
  sections.push(
    csvSection(
      '样本与核心指标',
      ['指标', '值'],
      [
        ['在册学生记录', view.sample.totalStudents],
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
  if (groups.value.length) {
    sections.push(
      csvSection(
        `分组统计（${dimensionLabel.value}）`,
        ['分组', '在册', '应测', '已测', '有效样本', '及格率', '良好率', '优秀率', '平均总分', '说明'],
        groups.value.map((row) => [
          row.subLabel ? `${row.label}（${row.subLabel}）` : row.label,
          row.sample.totalStudents,
          row.sample.expected,
          row.sample.tested,
          row.sample.validPublished,
          row.suppressed ? '样本不足，已隐藏' : formatRate(row.passRate),
          row.suppressed ? '样本不足，已隐藏' : formatRate(row.goodRate),
          row.suppressed ? '样本不足，已隐藏' : formatRate(row.excellentRate),
          row.averageTotal === null || row.averageTotal === undefined ? '—' : formatScore(row.averageTotal),
          row.suppressed ? '有效样本 <5' : !levelsEnabled.value ? '规则未配置等级' : '—',
        ]),
      ),
    )
  }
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
  if (coverage.value.length) {
    sections.push(
      csvSection(
        '规则版本覆盖',
        ['规则版本', '状态', '模拟数据', '等级配置', '批次数', '班级数', '有效样本'],
        coverage.value.map((row) => [
          `${row.code} v${row.version}`,
          row.enabled ? '已启用' : '草稿',
          row.demo ? '是' : '否',
          row.levelsEnabled ? '已配置' : '未配置',
          row.batchCount,
          row.classCount,
          row.validPublished,
        ]),
      ),
    )
  }
  if (modelQuality.value && dataQuality.value) {
    sections.push(
      csvSection(
        '模型质量与数据质量（仅聚合计数）',
        ['指标', '值'],
        [
          ['报告完成', modelQuality.value.reportsCompleted],
          ['报告模板回退', modelQuality.value.reportsFallback],
          ['报告待处理', modelQuality.value.reportsPending],
          ['报告已被替代', modelQuality.value.reportsSuperseded],
          ['模型调用', modelQuality.value.aiCalls],
          ['规则回退', modelQuality.value.aiFallbacks],
          ['事实冲突', modelQuality.value.aiConflicts],
          ['在册学生', dataQuality.value.students],
          ['未设置性别', dataQuality.value.missingSex],
          ['未设置年级', dataQuality.value.missingGrade],
        ],
      ),
    )
  }
  if (notes.value.length) {
    sections.push(csvRows([['口径说明'], ...notes.value.map((note) => [note])]))
  }
  const blob = new Blob(['\ufeff' + sections.join('\r\n\r\n')], { type: 'text/csv;charset=utf-8' })
  downloadBlob(blob, exportNames.value.csv)
}

onMounted(load)
</script>

<template>
  <div class="page-wrap page-stack admin-analytics">
    <PageHeader
      eyebrow="管理端 · 统计分析与可视化"
      title="全校体测数据治理与群体分析"
      description="按规则版本、学期、班级与聚合维度查看完成情况、等级构成、分数段和单项达成率；仅展示聚合结果，不返回学生姓名、学号或个人明细，不展示个人排名。"
    >
      <template #actions>
        <el-button class="no-print" plain :icon="ArrowLeft" @click="goHome">返回治理台</el-button>
        <el-button class="no-print" plain :icon="Printer" :disabled="!canExport" :title="canExport ? '打印当前筛选范围的聚合分析' : '小样本或暂无数据时不可打印'" @click="printPage">打印本页</el-button>
        <el-button
          class="no-print"
          plain
          :icon="Download"
          :disabled="!canExport"
          :title="canExport ? '导出当前筛选条件下的聚合数据' : '小样本或暂无数据时不可导出'"
          @click="exportCsv"
        >
          导出 CSV
        </el-button>
        <el-button class="no-print" plain :icon="RefreshRight" :loading="loading" @click="load">刷新</el-button>
      </template>
    </PageHeader>

    <section class="hc-card analytics-toolbar no-print" aria-label="统计筛选条件">
      <div class="analytics-toolbar__field">
        <label for="admin-rule-set">规则版本</label>
        <el-select
          id="admin-rule-set"
          v-model="ruleSetId"
          fit-input-width
          aria-label="筛选规则版本"
          placeholder="选择规则版本"
          style="width: 100%"
          :clearable="false"
          @change="load"
        >
          <el-option class="analytics-toolbar__option" v-for="item in ruleSetOptions" :key="item.id" :label="item.label" :value="item.id" />
        </el-select>
        <p class="analytics-toolbar__hint">不同规则版本不合并计算等级与趋势；DEMO 规则标记为模拟数据。</p>
      </div>
      <div class="analytics-toolbar__field">
        <label for="admin-term">学期</label>
        <el-select id="admin-term" v-model="term" fit-input-width aria-label="筛选学期" placeholder="全部学期" clearable style="width: 100%" @change="load">
          <el-option class="analytics-toolbar__option" v-for="item in termOptions" :key="item" :label="item" :value="item" />
        </el-select>
      </div>
      <div class="analytics-toolbar__field">
        <label for="admin-class">班级</label>
        <el-select id="admin-class" v-model="classId" fit-input-width aria-label="筛选班级" placeholder="全部班级" clearable style="width: 100%" @change="load">
          <el-option class="analytics-toolbar__option" v-for="item in classOptions" :key="item.id" :label="item.label" :value="item.id" />
        </el-select>
      </div>
      <div class="analytics-toolbar__field">
        <label for="admin-dimension">聚合维度</label>
        <el-select id="admin-dimension" v-model="dimension" aria-label="选择聚合维度" style="width: 100%" @change="load">
          <el-option v-for="item in dimOptions" :key="item.value" :label="item.label" :value="item.value" />
        </el-select>
        <p class="analytics-toolbar__hint">每个班级取所选规则版本下最新批次；专业/学年/年级为跨班聚合。</p>
      </div>
      <div class="analytics-toolbar__summary">
        <span>当前范围</span>
        <strong>{{ filterSummary }}</strong>
        <small v-if="loading">正在更新聚合结果…</small>
        <small class="analytics-toolbar__export-hint">
          图表 PNG 可逐图导出，文件名自动带规则版本、筛选范围与生成时间；小样本抑制时不导出图表 PNG。
        </small>
      </div>
    </section>

    <StatePanel
      v-if="loading && !data"
      type="loading"
      title="正在汇总全校统计"
      description="正在读取规则版本、批次、成员与当前已发布成绩，并按所选维度聚合。"
    />
    <StatePanel
      v-else-if="loadError"
      type="error"
      title="全局分析数据加载失败"
      :description="loadError"
      @retry="load"
    />

    <template v-else-if="data">
      <!-- 小样本抑制 -->
      <StatePanel
        v-if="suppressed"
        type="empty"
        compact
        :title="suppressedTitle"
        :description="suppressionDescription"
      />

      <!-- KPI -->
      <section v-if="showKpi" class="kpi-grid" aria-label="关键指标">
        <MetricCard
          label="有效样本 n"
          :value="sample?.validPublished ?? 0"
          suffix="人"
          tone="primary"
          hint="当前已发布版本中总分非空且未批准免测的学生记录"
        >
          <template #icon><el-icon aria-hidden="true"><DocumentChecked /></el-icon></template>
        </MetricCard>
        <MetricCard
          label="应测"
          :value="sample?.expected ?? 0"
          suffix="人"
          tone="info"
          :hint="sample ? `${sample.totalStudents} 条在册记录 − 免测 ${sample.exempt} 条` : ''"
        >
          <template #icon><el-icon aria-hidden="true"><UserFilled /></el-icon></template>
        </MetricCard>
        <MetricCard
          label="已测"
          :value="sample?.tested ?? 0"
          suffix="人"
          tone="info"
          :hint="metrics?.completionRate ? `完成率 ${formatRate(metrics.completionRate)}` : '暂无到期任务'"
        >
          <template #icon><el-icon aria-hidden="true"><DocumentChecked /></el-icon></template>
        </MetricCard>
        <MetricCard
          label="免测"
          :value="sample?.exempt ?? 0"
          suffix="人"
          tone="neutral"
          :hint="sample ? `已批准；另有 ${sample.pendingExemption} 条待审核` : ''"
        >
          <template #icon><el-icon aria-hidden="true"><DocumentChecked /></el-icon></template>
        </MetricCard>
        <MetricCard
          label="待补测"
          :value="sample?.pendingMakeup ?? 0"
          suffix="人"
          :tone="(sample?.pendingMakeup ?? 0) > 0 ? 'accent' : 'neutral'"
          :hint="sample ? '应测 − 已测' : ''"
        >
          <template #icon><el-icon aria-hidden="true"><Warning /></el-icon></template>
        </MetricCard>
        <MetricCard
          v-if="showRateKpis"
          label="及格率"
          :value="formatRate(metrics?.passRate)"
          tone="primary"
          :hint="
            metrics?.passRate
              ? `达到「及格」及以上 ${rateCountText(metrics.passRate)}${
                  passThreshold !== null ? `（阈值 ≥ ${trimNumber(passThreshold, 2)} 分）` : ''
                }`
              : '规则版本未提供可用的「及格」阈值'
          "
        >
          <template #icon><el-icon aria-hidden="true"><Histogram /></el-icon></template>
        </MetricCard>
        <MetricCard
          v-if="showRateKpis"
          label="优秀率"
          :value="formatRate(metrics?.excellentRate)"
          tone="purple"
          :hint="
            metrics?.excellentRate
              ? `「优秀」${rateCountText(metrics.excellentRate)}${
                  excellentThreshold !== null ? `（阈值 ≥ ${trimNumber(excellentThreshold, 2)} 分）` : ''
                }`
              : '规则版本未提供可用的「优秀」阈值'
          "
        >
          <template #icon><el-icon aria-hidden="true"><DataAnalysis /></el-icon></template>
        </MetricCard>
      </section>

      <!-- 口径与数据质量 -->
      <section v-if="data" class="hc-card context-card" aria-label="口径与数据质量">
        <div class="context-card__row">
          <div class="context-card__fact">
            <span>规则版本</span>
            <strong>
              {{ ruleSetText }}
              <DemoBadge v-if="selectedRuleSet?.demo" small />
            </strong>
          </div>
          <div class="context-card__fact">
            <span>聚合维度</span>
            <strong>{{ dimensionLabel }}</strong>
          </div>
          <div class="context-card__fact">
            <span>规则满分</span>
            <strong class="num">{{ maxTotalText }} 分</strong>
          </div>
          <div class="context-card__fact">
            <span>平均总分</span>
            <strong class="num">{{ averageTotalText }}</strong>
          </div>
          <div class="context-card__fact">
            <span>生成时间</span>
            <strong>{{ formatDateTime(data.generatedAt) }}</strong>
          </div>
        </div>
        <p v-if="noticeText" class="context-card__notice" role="note">{{ noticeText }}</p>
        <p v-if="dataQuality" class="context-card__dq">
          数据质量：在册学生 <b class="num">{{ dataQuality.students }}</b> 人，未设置性别
          <b class="num">{{ dataQuality.missingSex }}</b> 人，未设置年级
          <b class="num">{{ dataQuality.missingGrade }}</b> 人；未设置项单列计数，不参与对应分组分析，不强行推断。
        </p>
        <p class="context-card__compliance">
          统计数字由服务端确定性聚合，不调用模型生成；本页不返回学生姓名、学号或个人明细，也不提供个人排名。
          小样本时汇总指标与图表整块隐藏，不以 0% 代替“无数据”。
        </p>
      </section>

      <StatePanel
        v-if="noPublishedSample"
        type="empty"
        title="所选范围内暂无当前已发布成绩"
        description="请切换规则版本、学期或班级，或待教师完成评分、复核并发布后再查看。小样本或空范围不会用 0% 代替“无数据”。"
      />

      <template v-if="showKpi && !noPublishedSample && !suppressed">
        <section class="charts-grid" aria-label="全校分析图表">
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
                :export-name="exportNames.grade"
                height="228px"
                aria-label="全校等级构成条形图"
              />
              <StatePanel
                v-else
                type="empty"
                compact
                title="暂无等级构成数据"
                description="当前有效样本中没有可汇总的等级记录。"
              />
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
              <span>生成时间 {{ formatDateTime(data.generatedAt) }}</span>
            </p>
          </article>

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
              :export-name="exportNames.band"
              :height="bandRows.length > 5 ? '252px' : '228px'"
              aria-label="全校总分数段分布条形图"
            />
            <StatePanel
              v-else
              type="empty"
              compact
              title="暂无分数段数据"
              description="当前有效样本中没有可汇总的总分。"
            />
            <p class="chart-meta">
              <span>有效样本 n = {{ validSample }}</span>
              <span>规则版本 {{ ruleSetText }}</span>
              <span>生成时间 {{ formatDateTime(data.generatedAt) }}</span>
            </p>
          </article>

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
              :export-name="exportNames.item"
              :height="itemChartHeight"
              aria-label="各单项得分达到 60 分比例条形图"
            />
            <StatePanel
              v-else
              type="empty"
              compact
              title="暂无单项统计"
              description="当前有效样本中没有可统计的单项得分；缺测不计入分母，也不补 0。"
            />
            <p class="chart-meta">
              <span>有效样本 n = {{ validSample }}</span>
              <span>规则版本 {{ ruleSetText }}</span>
              <span>生成时间 {{ formatDateTime(data.generatedAt) }}</span>
            </p>
          </article>

          <article class="hc-card chart-card chart-card--wide">
            <div class="section-head">
              <div>
                <h2>{{ groupChartTitle }}</h2>
              </div>
              <div class="section-head__side">
                <PageHelpTip label="分组对比说明" :content="groupChartSubtitle" />
              </div>
            </div>
            <EChart
              v-if="groups.length"
              :option="groupChartOption"
              :data-table="groupTable"
              :aria-description="groupDescription"
              :export-name="exportNames.group"
              :height="groupChartHeight"
              :aria-label="`${groupChartTitle}条形图`"
            />
            <StatePanel
              v-else
              type="empty"
              compact
              title="暂无分组数据"
              description="请调整规则版本、学期或班级筛选。"
            />
            <p class="chart-meta">
              <span>聚合维度 {{ dimensionLabel }}</span>
              <span>分组数 {{ groups.length }}</span>
              <span>不展示个人排名</span>
            </p>
          </article>
        </section>
      </template>

      <!-- 治理信息：即使小样本抑制，也保留规则版本覆盖与模型质量等非个人聚合 -->
      <section class="charts-grid governance-grid" aria-label="治理与质量">
        <article class="hc-card chart-card">
          <div class="section-head">
            <div>
              <h2>规则版本覆盖</h2>
            </div>
            <div class="section-head__side">
              <PageHelpTip
                label="覆盖说明"
                content="各规则版本使用的批次数、班级数与当前有效样本数；不同规则版本不合并计算等级与趋势。"
              />
            </div>
          </div>
          <EChart
            v-if="coverage.length"
            :option="coverageChartOption"
            :data-table="coverageTable"
            :aria-description="coverageDescription"
            :export-name="suppressed ? '' : exportNames.coverage"
            :height="`${Math.max(200, coverage.length * 48 + 72)}px`"
            aria-label="规则版本覆盖条形图"
          />
          <StatePanel
            v-else
            type="empty"
            compact
            title="暂无规则版本数据"
            description="尚未配置评分规则版本。"
          />
        </article>

        <article v-if="modelQuality" class="hc-card governance-card">
          <div class="section-head">
            <div>
              <h2>模型与报告质量（聚合）</h2>
            </div>
            <div class="section-head__side">
              <PageHelpTip
                label="质量说明"
                content="只展示状态计数，不包含提示词、模型输入输出、学生事实或健康隐私。"
              />
            </div>
          </div>
          <div class="fact-grid">
            <div><span>报告完成</span><strong class="num">{{ modelQuality.reportsCompleted }}</strong></div>
            <div><span>报告模板回退</span><strong class="num">{{ modelQuality.reportsFallback }}</strong></div>
            <div><span>报告待处理</span><strong class="num">{{ modelQuality.reportsPending }}</strong></div>
            <div><span>报告已替代</span><strong class="num">{{ modelQuality.reportsSuperseded }}</strong></div>
            <div><span>模型调用</span><strong class="num">{{ modelQuality.aiCalls }}</strong></div>
            <div><span>规则回退</span><strong class="num">{{ modelQuality.aiFallbacks }}</strong></div>
            <div><span>事实冲突</span><strong class="num">{{ modelQuality.aiConflicts }}</strong></div>
          </div>
          <p class="governance-card__note">
            模型不支持生成、修改统计数字或等级；统计结果始终由服务端规则与聚合逻辑计算。
          </p>
        </article>
      </section>

      <section v-if="notes.length" class="hc-card notes-card" aria-label="口径说明">
        <el-collapse v-model="notesOpen" class="notes-collapse">
          <el-collapse-item name="notes">
            <template #title>
              <div class="section-head notes-collapse__head">
                <div>
                  <h2>口径说明</h2>
                </div>
                <div class="section-head__side">
                  <PageHelpTip
                    label="口径来源说明"
                    content="以下口径由服务端随分析结果返回，页面不改写统计数字；点击展开全部口径。"
                  />
                </div>
              </div>
            </template>
            <ul class="notes-list">
              <li v-for="(note, index) in notes" :key="index">{{ note }}</li>
            </ul>
            <p class="notes-card__extra">
              指标口径：应测 = 在册学生记录数 − 已批准免测；已测 = 具有当前发布版成绩的记录数；待补测 = 应测 − 已测；
              有效样本 n = 当前发布版中总分非空且未批准免测的记录数；单项比例分母为该项已有有效得分的学生数。
            </p>
          </el-collapse-item>
        </el-collapse>
      </section>
    </template>
  </div>
</template>

<style scoped>
.analytics-toolbar__option {
  height: auto;
  padding-block: var(--space-2);
  line-height: 1.5;
  white-space: normal;
  overflow-wrap: anywhere;
}

.analytics-toolbar {
  display: grid;
  grid-template-columns: repeat(4, minmax(160px, 1fr));
  gap: 12px 20px;
  padding: 14px 20px;
  align-items: start;
}

.analytics-toolbar__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.analytics-toolbar__field label {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.analytics-toolbar__hint {
  margin: 0;
  font-size: var(--text-2xs);
  line-height: 1.55;
  color: var(--color-text-tertiary);
}

.analytics-toolbar__summary {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 10px;
  padding-top: 12px;
  border-top: 1px solid var(--color-border);
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.analytics-toolbar__summary strong {
  color: var(--color-text-primary);
  font-weight: 500;
  overflow-wrap: anywhere;
}

.analytics-toolbar__summary small {
  color: var(--color-primary);
}

.analytics-toolbar__summary .analytics-toolbar__export-hint {
  flex-basis: 100%;
  color: var(--color-text-tertiary);
  line-height: 1.55;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 12px;
}

.kpi-grid :deep(.metric) {
  min-height: 104px;
  padding: 12px 14px;
}

.kpi-grid :deep(.metric__value) {
  font-size: var(--text-xl);
}

.context-card {
  padding: 14px 22px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.context-card__row {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 10px 18px;
}

.context-card__fact {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.context-card__fact span {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.context-card__fact strong {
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

.context-card__notice {
  margin: 0;
  padding: 8px 10px;
  border-radius: var(--radius-md);
  background: var(--color-warning-soft);
  border: 1px solid var(--color-warning-border);
  color: var(--color-warning);
  font-size: var(--text-xs);
  line-height: 1.65;
}

.context-card__dq,
.context-card__compliance {
  margin: 0;
  font-size: var(--text-xs);
  line-height: 1.7;
  color: var(--color-text-tertiary);
}

.context-card__dq b {
  color: var(--color-text-primary);
}

.context-card__compliance {
  padding-top: 8px;
  border-top: 1px solid var(--color-border);
}

.charts-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  align-items: start;
}

.chart-card {
  padding: 14px 16px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.chart-card--wide {
  grid-column: 1 / -1;
}

.chart-card .section-head {
  margin-bottom: 4px;
}

.chart-card .section-head p {
  max-width: 820px;
  font-size: var(--text-xs);
  line-height: 1.65;
  color: var(--color-text-tertiary);
}

.chart-meta {
  margin: 4px 0 0;
  padding-top: 8px;
  border-top: 1px solid var(--color-border);
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.governance-grid {
  margin-top: 2px;
}

.governance-card {
  padding: 18px 20px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.fact-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
  gap: 10px;
}

.fact-grid > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
}

.fact-grid span {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.fact-grid strong {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
  line-height: 1.3;
}

.governance-card__note {
  margin: 0;
  font-size: var(--text-xs);
  line-height: 1.65;
  color: var(--color-text-tertiary);
}

.notes-card {
  padding: 8px 22px 10px;
}

.notes-collapse :deep(.el-collapse-item__header) {
  height: auto;
  padding: 10px 0;
}

.notes-collapse :deep(.el-collapse-item__content) {
  padding-bottom: 14px;
}

.notes-collapse__head .section-head,
.notes-collapse .section-head {
  margin: 0;
}

.notes-list {
  margin: 10px 0 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: var(--text-xs);
  line-height: 1.7;
  color: var(--color-text-secondary);
}

.notes-card__extra {
  margin: 12px 0 0;
  padding-top: 10px;
  border-top: 1px solid var(--color-border);
  font-size: var(--text-xs);
  line-height: 1.7;
  color: var(--color-text-tertiary);
}

@media (max-width: 1180px) {
  .analytics-toolbar {
    grid-template-columns: repeat(2, minmax(160px, 1fr));
  }

  .context-card__row {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 900px) {
  .charts-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .analytics-toolbar {
    grid-template-columns: 1fr;
  }

  .context-card__row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .chart-card,
  .governance-card,
  .context-card,
  .notes-card {
    padding-left: 16px;
    padding-right: 16px;
  }
}

@media print {
  .no-print {
    display: none !important;
  }

  .charts-grid {
    grid-template-columns: 1fr;
    gap: 10px;
  }

  .kpi-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .context-card__row {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .chart-card,
  .governance-card,
  .context-card,
  .notes-card {
    box-shadow: none;
    break-inside: avoid;
  }

  .chart-card {
    padding: 12px 14px;
  }

  .chart-card .section-head p,
  .context-card__compliance,
  .notes-list {
    color: var(--color-text-secondary);
  }
}
</style>
