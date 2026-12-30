<script setup lang="ts">
function printPage() { window.print() }
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { EChartsOption } from 'echarts'
import { ArrowLeft, ArrowRight, DataAnalysis, RefreshRight, Sort } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import DemoBadge from '@/components/DemoBadge.vue'
import ScoreBreakdown from '@/components/ScoreBreakdown.vue'
import ReportPanel from '@/components/ReportPanel.vue'
import EChart from '@/components/EChart.vue'
import GradeScaleBand from '@/components/GradeScaleBand.vue'
import {
  compareMyTests,
  confirmMyScore,
  fetchMyTrend,
  getMyTest,
  listMyScorePublicity,
  listMyTests,
  submitScoreAppeal,
  withdrawScoreAppeal,
} from '@/api/student'
import { ApiError } from '@/api/http'
import type {
  ComparisonResponse,
  MyTestSummary,
  ScorePublicityView,
  StudentTestDetailResponse,
  TrendResponse,
} from '@/api/types'
import {
  STATUS_LABELS,
  formatDate,
  formatDateTime,
  formatRaw,
  formatScore,
  formatSigned,
  toNumber,
  trimNumber,
} from '@/utils/format'
import { chartPalette, type ChartDataTable } from '@/utils/chart'
import { gradeReferenceLines } from '@/utils/analytics'
import { readStringQuery, useRouteQuery } from '@/utils/queryState'

const route = useRoute()
const router = useRouter()
const routeQuery = useRouteQuery(route)
const HISTORY_TABS = ['compare', 'trend', 'records', 'appeals'] as const
type HistoryTab = (typeof HISTORY_TABS)[number]

// 页签默认「成绩对比」；只有一条记录时仅剩「全部记录」页签；支持 /student/history?tab=appeals 直达
const activeTab = ref<HistoryTab>(readStringQuery(route.query, 'tab', HISTORY_TABS, 'compare'))

const loading = ref(true)
const loadError = ref('')
const tests = ref<MyTestSummary[]>([])

const baseId = ref<number | null>(null)
const otherId = ref<number | null>(null)

const comparison = ref<ComparisonResponse | null>(null)
const compLoading = ref(false)
const compError = ref('')

const trend = ref<TrendResponse | null>(null)
const trendLoading = ref(false)
const trendError = ref('')

// ---------- EXAM-03 成绩确认与申诉 ----------
const publicity = ref<ScorePublicityView[]>([])
const publicityLoading = ref(false)
const publicityError = ref('')
const appealDialog = ref(false)
const appealTarget = ref<ScorePublicityView | null>(null)
const appealReason = ref('')
const appealSubmitting = ref(false)
const appealError = ref('')
const appealReasonLength = computed(() => appealReason.value.trim().length)
const appealReasonValid = computed(() => appealReasonLength.value >= 10 && appealReasonLength.value <= 500)

const trendPoints = computed(() => trend.value?.points || [])

const trendAxisRange = computed(() => {
  const numeric = trendPoints.value
    .map((p) => toNumber(p.total))
    .filter((value): value is number => value !== null)
  if (!numeric.length) return { min: 0, max: 100 }
  return {
    min: Math.max(0, Math.floor(Math.min(...numeric) - 6)),
    max: Math.max(100, Math.ceil(Math.max(...numeric) + 6)),
  }
})

/** 参考线阈值全部来自趋势基准规则版本的 levelInfo；无等级配置时为空。 */
const trendReferenceLines = computed(() => {
  const { min, max } = trendAxisRange.value
  return gradeReferenceLines(trend.value?.levelInfo).filter((line) => line.value >= min && line.value <= max)
})

const trendReferenceText = computed(() =>
  trendReferenceLines.value.map((line) => `${line.name} ${trimNumber(line.value, 2)}`).join(' / '),
)

const trendOption = computed<EChartsOption>(() => {
  const points = trendPoints.value
  const { min: yMin, max: yMax } = trendAxisRange.value
  const references = trendReferenceLines.value
  const c = chartPalette()
  return {
    grid: { left: 10, right: 22, top: 34, bottom: 8, containLabel: true },
    tooltip: {
      trigger: 'axis',
      formatter: (params: unknown) => {
        const list = params as { dataIndex: number }[]
        const p = points[list?.[0]?.dataIndex ?? -1]
        if (!p) return ''
        const total = toNumber(p.total)
        const type = STATUS_LABELS[p.attemptType] || p.attemptType
        return `${p.batchName}<br/>发布日期：${formatDate(p.publishedAt)}<br/>总分：${
          total === null ? '未生成' : `${formatScore(total)} 分`
        }${p.grade ? `<br/>等级：${p.grade}` : ''}<br/>类型：${type}`
      },
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: points.map((p) => {
        const date = formatDate(p.publishedAt).slice(5)
        const shortName = p.batchName.replace('模拟体测', '').replace('（历史对照）', '·历史').slice(0, 11)
        return `${date}\n${shortName}`
      }),
      axisLabel: { color: c.textSecondary, fontSize: 11, interval: 0, lineHeight: 15 },
      axisLine: { lineStyle: { color: c.grid } },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value',
      min: yMin,
      max: yMax,
      name: '总分',
      nameTextStyle: { color: c.textSecondary, fontSize: 11, padding: [0, 0, 0, 18] },
      axisLabel: { color: c.textSecondary, fontSize: 11 },
      splitLine: { lineStyle: { color: c.grid } },
    },
    series: [
      {
        type: 'line',
        smooth: false,
        // 不可比记录由后端排除；缺总分点不连线、不补 0。
        connectNulls: false,
        symbol: 'circle',
        symbolSize: 7,
        data: points.map((p) => ({
          value: toNumber(p.total),
          itemStyle: { color: c.primary, borderColor: c.surface, borderWidth: 2 },
        })),
        lineStyle: { width: 2, color: c.primary },
        itemStyle: { color: c.primary },
        label: {
          show: true,
          position: 'top',
          formatter: (p: unknown) => {
            const value = (p as { value?: number | null }).value
            return value === null || value === undefined ? '' : formatScore(value)
          },
          color: c.textPrimary,
          fontWeight: 500,
          fontSize: 12,
        },
        markLine: references.length
          ? {
              silent: true,
              symbol: 'none',
              lineStyle: { color: c.axis, type: 'dashed', width: 1 },
              label: { color: c.textSecondary, fontSize: 10, position: 'insideStartTop' },
              data: references.map((line) => ({
                yAxis: line.value,
                name: line.name,
                label: { formatter: `${line.name} ${trimNumber(line.value, 2)} 分` },
              })),
            }
          : undefined,
      },
    ],
  }
})

const trendTable = computed<ChartDataTable | null>(() => {
  const points = trendPoints.value
  if (!points.length) return null
  const rule = trend.value ? `${trend.value.ruleSetCode} v${trend.value.ruleSetVersion}` : ''
  return {
    caption: `可比批次总分趋势数据表（n=${points.length} 条同版本记录${rule ? `，规则版本 ${rule}` : ''}；不可比记录不纳入）`,
    columns: [
      { key: 'batchName', label: '批次' },
      { key: 'publishedAt', label: '发布日期' },
      { key: 'total', label: '总分', align: 'right' },
      { key: 'grade', label: '等级' },
      { key: 'attemptType', label: '类型' },
    ],
    rows: points.map((p) => {
      const total = toNumber(p.total)
      return {
        batchName: p.batchName,
        publishedAt: formatDate(p.publishedAt),
        total: total === null ? '未生成' : formatScore(total),
        grade: p.grade || '—',
        attemptType: STATUS_LABELS[p.attemptType] || p.attemptType,
      }
    }),
  }
})

const trendDescription = computed(() => {
  const points = trendPoints.value
  if (!points.length) return ''
  const parts = points.map((p) => {
    const total = toNumber(p.total)
    return `${formatDate(p.publishedAt)} ${p.batchName} ${total === null ? '未生成总分' : `${formatScore(total)} 分`}${
      p.grade ? `（${p.grade}）` : ''
    }`
  })
  const excluded = trend.value?.excludedCount ?? 0
  const refs = trendReferenceLines.value.length
    ? `等级参考线：${trendReferenceLines.value.map((line) => `${line.name} ${trimNumber(line.value, 2)} 分`).join('、')}。`
    : ''
  return `可比批次总分趋势：共 ${points.length} 条同规则版本记录，按发布日期由早到晚连接（折线不平滑）；${parts.join('；')}。${refs}${
    excluded > 0 ? `另有 ${excluded} 条不可比记录未纳入趋势线。` : ''
  }`
})

async function loadTests() {
  loading.value = true
  loadError.value = ''
  try {
    tests.value = await listMyTests()
    comparison.value = null
    trend.value = null
    // 少于两条记录时「成绩对比」「可比趋势」页签不渲染，需把默认页签落到「全部记录」，否则无页签高亮、内容区空白；
    // 但 ?tab=appeals 直达或用户已切到「成绩确认与申诉」时保留该页签。
    if (tests.value.length < 2 && activeTab.value !== 'appeals') {
      activeTab.value = 'records'
    }
    if (tests.value.length >= 2) {
      baseId.value = tests.value[1].id
      otherId.value = tests.value[0].id
    } else if (tests.value.length === 1) {
      baseId.value = tests.value[0].id
      otherId.value = null
    } else {
      baseId.value = null
      otherId.value = null
    }
  } catch (error) {
    loadError.value = error instanceof ApiError ? error.message : '历史成绩加载失败'
  } finally {
    loading.value = false
  }
}

async function loadPublicity() {
  if (publicityLoading.value) return
  publicityLoading.value = true
  publicityError.value = ''
  try {
    publicity.value = await listMyScorePublicity()
  } catch (error) {
    publicityError.value = error instanceof ApiError ? error.message : '成绩确认与申诉数据加载失败'
  } finally {
    publicityLoading.value = false
  }
}

function replacePublicity(updated: ScorePublicityView) {
  const index = publicity.value.findIndex((item) => item.testId === updated.testId)
  if (index >= 0) {
    publicity.value.splice(index, 1, updated)
  } else {
    publicity.value.unshift(updated)
  }
}

function publicityStatus(view: ScorePublicityView): { status: string; label: string } {
  if (view.appeal) {
    switch (view.appeal.status) {
      case 'PENDING':
        return { status: 'PENDING', label: '申诉待处理' }
      case 'ACCEPTED':
        return { status: 'ACCEPTED', label: '申诉已受理' }
      case 'REJECTED':
        return { status: 'REJECTED', label: '申诉已驳回' }
      case 'WITHDRAWN':
        return { status: 'WITHDRAWN', label: '申诉已撤回' }
      default:
        return { status: view.appeal.status, label: view.appeal.status }
    }
  }
  if (view.confirmed) return { status: 'APPROVED', label: '已确认无异议' }
  if (!view.inPublicityWindow) return { status: 'EXPIRED', label: '公示期已结束' }
  return { status: 'PENDING', label: '待确认' }
}

function appealHint(view: ScorePublicityView): string {
  if (!view.appeal) return ''
  switch (view.appeal.status) {
    case 'PENDING':
      return '申诉已提交，等待教师处理；处理前可撤回。'
    case 'ACCEPTED':
      return '已受理，等待教师更正并重新发布；公示期内仍可查看当前成绩。'
    case 'REJECTED':
      return `处理意见：${view.appeal.resolutionNote || '—'}`
    case 'WITHDRAWN':
      return '申诉已撤回；同一成绩版本不可再次提交申诉。'
    default:
      return ''
  }
}

async function confirmPublicity(view: ScorePublicityView) {
  if (!view.canConfirm) return
  try {
    await ElMessageBox.confirm(
      '确认后表示你对本次已发布成绩无异议，不会修改成绩；如仍有疑问，公示期内仍可申请复核。',
      '确认成绩',
      { confirmButtonText: '确认无异议', cancelButtonText: '再想想', type: 'info' },
    )
  } catch {
    return
  }
  try {
    const updated = await confirmMyScore(view.testId)
    replacePublicity(updated)
    ElMessage.success('已确认成绩无异议')
  } catch (error) {
    ElMessage.error(error instanceof ApiError ? error.message : '确认成绩失败，请稍后重试')
  }
}

function openAppeal(view: ScorePublicityView) {
  if (!view.canAppeal) return
  appealTarget.value = view
  appealReason.value = ''
  appealError.value = ''
  appealDialog.value = true
}

async function submitAppeal() {
  if (!appealTarget.value || appealSubmitting.value) return
  if (!appealReasonValid.value) {
    appealError.value = '申诉理由须为 10~500 个字符，请写明项目、原始成绩或疑问点'
    return
  }
  appealSubmitting.value = true
  appealError.value = ''
  try {
    await submitScoreAppeal(appealTarget.value.testId, appealReason.value.trim())
    ElMessage.success('申诉已提交，等待教师处理')
    appealDialog.value = false
    await loadPublicity()
  } catch (error) {
    appealError.value = error instanceof ApiError ? error.message : '提交申诉失败，请稍后重试'
  } finally {
    appealSubmitting.value = false
  }
}

async function withdrawPublicity(view: ScorePublicityView) {
  if (!view.appeal || !view.canWithdraw) return
  try {
    await ElMessageBox.confirm(
      '撤回后该成绩版本不可再次提交申诉；如仍有疑问，请在公示期内重新确认成绩状态或联系任课教师。',
      '撤回申诉',
      { confirmButtonText: '撤回申诉', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  try {
    await withdrawScoreAppeal(view.appeal.id)
    ElMessage.success('申诉已撤回')
    await loadPublicity()
  } catch (error) {
    ElMessage.error(error instanceof ApiError ? error.message : '撤回申诉失败，请稍后重试')
  }
}

async function loadComparison() {
  if (!baseId.value || !otherId.value || baseId.value === otherId.value) {
    comparison.value = null
    return
  }
  compLoading.value = true
  compError.value = ''
  try {
    comparison.value = await compareMyTests(baseId.value, otherId.value)
  } catch (error) {
    compError.value = error instanceof ApiError ? error.message : '对比数据加载失败'
  } finally {
    compLoading.value = false
  }
}

async function loadTrend() {
  if (!baseId.value) {
    trend.value = null
    return
  }
  trendLoading.value = true
  trendError.value = ''
  try {
    trend.value = await fetchMyTrend(baseId.value)
  } catch (error) {
    trendError.value = error instanceof ApiError ? error.message : '趋势数据加载失败'
  } finally {
    trendLoading.value = false
  }
}

watch([baseId, otherId], () => {
  if (baseId.value && otherId.value && baseId.value !== otherId.value) {
    loadComparison()
  } else {
    comparison.value = null
  }
})

watch(baseId, (value) => {
  if (value) loadTrend()
  else trend.value = null
})

function swapSelection() {
  if (baseId.value === null || otherId.value === null) return
  const tmp = baseId.value
  baseId.value = otherId.value
  otherId.value = tmp
}

function testLabel(test: MyTestSummary): string {
  return `${test.batchName} · ${formatScore(test.total)} 分 · ${formatDate(test.publishedAt)}`
}

function deltaClass(delta: number | null | undefined): string {
  if (delta === null || delta === undefined) return 'delta--flat'
  if (delta > 0) return 'delta--up'
  if (delta < 0) return 'delta--down'
  return 'delta--flat'
}

// ---------- 详情抽屉 ----------
const detailDrawer = ref(false)
const detailLoading = ref(false)
const detailError = ref('')
const activeSummary = ref<MyTestSummary | null>(null)
const activeDetail = ref<StudentTestDetailResponse | null>(null)

const detailNames = computed(() => {
  const map: Record<string, string> = {}
  activeDetail.value?.results.forEach((item) => {
    map[item.itemCode] = item.itemName
  })
  return map
})

async function openDetail(test: MyTestSummary) {
  activeSummary.value = test
  activeDetail.value = null
  detailError.value = ''
  detailDrawer.value = true
  detailLoading.value = true
  try {
    activeDetail.value = await getMyTest(test.id)
  } catch (error) {
    detailError.value = error instanceof ApiError ? error.message : '成绩详情加载失败'
  } finally {
    detailLoading.value = false
  }
}

async function retryDetail() {
  if (activeSummary.value) await openDetail(activeSummary.value)
}

watch(activeTab, (tab) => {
  // 双向同步 URL：默认 compare 省略；刷新/返回/复制链接可回到同一页签
  void routeQuery.replace({ tab }, { tab: 'compare' })
  if (tab === 'appeals') void loadPublicity()
})

watch(routeQuery.query, (query) => {
  const tab = readStringQuery(query, 'tab', HISTORY_TABS, 'compare')
  if (tab !== activeTab.value) activeTab.value = tab
})

onMounted(async () => {
  await loadTests()
  if (activeTab.value === 'appeals') await loadPublicity()
})
</script>

<template>
  <div class="student-print page-wrap page-stack">
    <PageHeader
      eyebrow="学生端 · 历史记录"
      title="历史成绩与可比趋势"
      description="仅展示你本人当前已发布的各批次成绩。只有分组、项目定义与评分规则版本相同的记录才绘制趋势，其余记录并列展示并注明原因。"
    >
      <template #actions>
        <el-button plain class="no-print" @click="printPage">打印本页</el-button>
        <el-button plain :icon="ArrowLeft" @click="router.push('/student')">返回我的档案</el-button>
        <el-button plain :icon="RefreshRight" :loading="loading" @click="loadTests">刷新</el-button>
      </template>
    </PageHeader>

    <StatePanel v-if="loading" type="loading" title="正在整理历史成绩" description="正在读取你本人当前已发布的体测记录。" />
    <StatePanel v-else-if="loadError" type="error" title="历史成绩加载失败" :description="loadError" @retry="loadTests" />

    <StatePanel
      v-else-if="tests.length === 0"
      type="empty"
      title="暂无已发布的历史成绩"
      description="教师完成首次评分、复核并发布后，这里会出现你的成绩记录与可比较趋势。"
    >
      <el-button type="primary" @click="router.push('/student')">返回我的档案</el-button>
    </StatePanel>

    <template v-else>
      <!-- 对比选择 -->
      <section class="hc-card compare-picker">
        <div class="compare-picker__intro">
          <div class="eyebrow"><span class="eyebrow__line"></span>两次成绩对比</div>
          <div class="compare-picker__title-row">
            <h2>选择基准与对比记录</h2>
            <PageHelpTip
              label="可比性说明"
              content="系统自动校验分组、规则版本与项目定义，再决定是否可比。"
            />
          </div>
          <p>已发布记录共 {{ tests.length }} 条。</p>
        </div>

        <div v-if="tests.length < 2" class="compare-picker__single">
          <el-icon aria-hidden="true"><DataAnalysis /></el-icon>
          <div>
            <strong>至少需要两条已发布成绩才能对比</strong>
            <span>当前只有一条记录，可先在下方查看该次成绩的单向拆解与报告。</span>
          </div>
        </div>

        <div v-else class="compare-picker__controls">
          <div class="picker-field">
            <label for="base-select">基准成绩（较早）</label>
            <el-select id="base-select" v-model="baseId" fit-input-width placeholder="选择基准成绩" size="large" style="width: 100%">
              <el-option class="picker-field__option"
                v-for="test in tests"
                :key="test.id"
                :label="testLabel(test)"
                :value="test.id"
                :disabled="test.id === otherId"
              />
            </el-select>
          </div>

          <button type="button" class="swap-btn" aria-label="交换对比顺序" title="交换基准与对比顺序" @click="swapSelection">
            <el-icon aria-hidden="true"><Sort /></el-icon>
          </button>

          <div class="picker-field">
            <label for="other-select">对比成绩（较新）</label>
            <el-select id="other-select" v-model="otherId" fit-input-width placeholder="选择对比成绩" size="large" style="width: 100%">
              <el-option class="picker-field__option"
                v-for="test in tests"
                :key="test.id"
                :label="testLabel(test)"
                :value="test.id"
                :disabled="test.id === baseId"
              />
            </el-select>
          </div>
        </div>
      </section>

      <!-- 成绩对比 / 可比趋势 / 全部记录 三页签；对比选择器常驻页签上方，页签内容默认急渲染不影响可达性 -->
      <el-tabs v-model="activeTab" class="history-tabs">
        <el-tab-pane v-if="tests.length >= 2" label="成绩对比" name="compare">
          <div class="compare-result">
        <StatePanel v-if="compLoading" type="loading" compact title="正在核对两次记录的可比性" />
        <StatePanel v-else-if="compError" type="error" compact title="对比数据加载失败" :description="compError" @retry="loadComparison" />

        <template v-else-if="comparison">
          <div class="result-card hc-card" :class="comparison.comparable ? 'result-card--comparable' : 'result-card--blocked'">
            <div class="result-card__status">
              <span class="result-card__pill" :class="comparison.comparable ? 'result-card__pill--ok' : 'result-card__pill--warn'">
                {{ comparison.comparable ? '可直接比较' : '不可直接比较' }}
              </span>
              <p v-if="comparison.comparable">{{ comparison.notes[0] }}</p>
              <p v-else>
                <strong>{{ comparison.reason }}</strong>
                <span>以下仅并列展示原始值与得分，不绘制跨版本趋势。</span>
              </p>
            </div>

            <div class="result-card__totals">
              <div class="total-side">
                <span>基准成绩</span>
                <strong class="num">{{ formatScore(comparison.baseTotal) }}</strong>
                <small>分</small>
              </div>
              <div class="total-delta" :class="deltaClass(comparison.totalDelta)">
                <span>总分变化</span>
                <strong class="num">{{ formatSigned(comparison.totalDelta) }}</strong>
              </div>
              <div class="total-side total-side--right">
                <span>对比成绩</span>
                <strong class="num">{{ formatScore(comparison.otherTotal) }}</strong>
                <small>分</small>
              </div>
            </div>
          </div>

          <div class="hc-card item-compare">
            <div class="section-head">
              <div>
                <h3>逐项对比</h3>
              </div>
              <div class="section-head__side">
                <PageHelpTip
                  label="逐项对比说明"
                  content="原始值、命中区间后的得分与加权贡献分并列展示；变化列为对比成绩减基准成绩。"
                />
              </div>
            </div>
            <div class="item-table-wrap">
              <table class="item-table">
                <thead>
                  <tr>
                    <th>项目</th>
                    <th>原始值（基准 → 对比）</th>
                    <th class="right">得分（基准）</th>
                    <th class="right">得分（对比）</th>
                    <th class="right">得分变化</th>
                    <th class="right">贡献分（基准）</th>
                    <th class="right">贡献分（对比）</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in comparison.items" :key="item.itemCode">
                    <td>
                      <strong>{{ item.itemName }}</strong>
                      <details><summary>项目编码</summary><code class="mono">{{ item.itemCode }}</code></details>
                    </td>
                    <td>
                      <span class="num">{{ formatRaw(item.baseValue) }}</span>
                      <small>{{ item.unit }}</small>
                      <span class="arrow">→</span>
                      <span class="num">{{ formatRaw(item.otherValue) }}</span>
                      <small>{{ item.unit }}</small>
                    </td>
                    <td class="right num">{{ formatScore(item.basePoints) }}</td>
                    <td class="right num">{{ formatScore(item.otherPoints) }}</td>
                    <td class="right">
                      <span class="delta-chip" :class="deltaClass(item.pointsDelta)">{{ formatSigned(item.pointsDelta) }}</span>
                    </td>
                    <td class="right num">{{ formatScore(item.baseContribution) }}</td>
                    <td class="right num">{{ formatScore(item.otherContribution) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </template>
          </div>
        </el-tab-pane>
        <el-tab-pane v-if="tests.length >= 2" label="可比趋势" name="trend">
          <div class="compare-result">
        <StatePanel v-if="compLoading" type="loading" compact title="正在核对两次记录的可比性" />
        <StatePanel v-else-if="compError" type="error" compact title="对比数据加载失败" :description="compError" @retry="loadComparison" />

        <template v-else-if="comparison">
          <!-- 趋势 -->
          <div class="trend-card hc-card">
            <div class="section-head">
              <div>
                <h3>可比批次趋势</h3>
              </div>
              <div class="section-head__side">
                <PageHelpTip
                  label="趋势说明"
                  :content="comparison.comparable
                    ? '以当前基准成绩的项目定义与规则版本为准，仅纳入同版本可比记录。'
                    : '当前两次记录不可比，因此不绘制趋势线；切换为同规则版本的基准成绩后可查看可比趋势。'"
                />
                <span v-if="trend && trend.excludedCount > 0" class="trend-card__excluded">
                  已排除 {{ trend.excludedCount }} 条不可比记录
                </span>
              </div>
            </div>

            <template v-if="comparison.comparable">
              <StatePanel v-if="trendLoading" type="loading" compact title="正在计算可比趋势" />
              <StatePanel v-else-if="trendError" type="error" compact title="趋势数据加载失败" :description="trendError" @retry="loadTrend" />
              <template v-else-if="trend">
                <div v-if="trend.points.length >= 2" class="trend-chart">
                  <EChart
                    :option="trendOption"
                    :data-table="trendTable"
                    :aria-description="trendDescription"
                    height="292px"
                    aria-label="可比批次体测总分趋势折线图"
                  />
                  <div class="trend-chart__legend">
                    <span>可比记录 {{ trend.comparableCount }} 条</span>
                    <span>评分规则 {{ trend.ruleSetCode }} v{{ trend.ruleSetVersion }}</span>
                    <span v-if="trendReferenceText">等级参考线：{{ trendReferenceText }}</span>
                  </div>
                </div>
                <StatePanel
                  v-else
                  type="empty"
                  compact
                  title="可比记录不足两次，不绘制趋势"
                  description="同一分组、项目定义与规则版本下至少需要两条已发布成绩才能形成趋势线。"
                />
                <div v-if="trend.excluded.length" class="trend-excluded-list">
                  <strong>未纳入趋势的记录</strong>
                  <ul>
                    <li v-for="item in trend.excluded" :key="item.testId">
                      <span>{{ item.batchName }}</span>
                      <small>{{ item.reason }}</small>
                    </li>
                  </ul>
                </div>
              </template>
            </template>
            <div v-else class="trend-blocked">
              <el-icon aria-hidden="true"><DataAnalysis /></el-icon>
              <p>不可比记录并列展示，不绘制趋势线。你可以将基准切换为与某次成绩同规则版本、同项目定义的记录来查看趋势。</p>
            </div>
          </div>
        </template>
          </div>
        </el-tab-pane>
        <el-tab-pane label="全部记录" name="records">
      <!-- 历史记录列表 -->
      <section class="history-section">
        <div class="section-head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>已发布记录</div>
            <h3>全部历史成绩</h3>
          </div>
          <div class="section-head__side">
            <PageHelpTip
              label="历史记录说明"
              content="仅展示各批次当前生效的已发布版本；被更正替代的旧版不会出现在学生历史中。"
            />
          </div>
        </div>

        <div class="history-list">
          <article
            v-for="(test, index) in tests"
            :key="test.id"
            class="history-card hc-card"
            :class="{ 'history-card--active': activeSummary?.id === test.id }"
          >
            <div class="history-card__date">
              <span>{{ formatDate(test.publishedAt).slice(0, 7) }}</span>
              <strong>{{ formatDate(test.publishedAt).slice(8, 10) }}</strong>
            </div>
            <div class="history-card__main">
              <div class="history-card__title">
                <h4>{{ test.batchName }}</h4>
                <span v-if="index === 0" class="latest-chip">最新</span>
                <DemoBadge v-if="test.ruleSetDemo || test.batchMode === 'DEMO'" small />
                <StatusTag v-if="test.attemptType === 'MAKEUP'" status="MAKEUP" />
              </div>
              <p>{{ test.term }} · {{ test.className }} · 修订 {{ test.revision }} · {{ test.ruleSetName }} v{{ test.ruleSetVersion }}</p>
              <div class="history-card__meta">
                <span>发布日期 {{ formatDateTime(test.publishedAt) }}</span>
                <span v-if="test.grade">等级 {{ test.grade }}</span>
                <span v-if="test.reportStatus">报告：{{ test.reportStatus === 'COMPLETED' ? '模型生成' : test.reportStatus === 'FALLBACK' ? '模板回退' : test.reportStatus }}</span>
              </div>
            </div>
            <div class="history-card__score">
              <span>总分</span>
              <strong class="num">{{ formatScore(test.total) }}</strong>
            </div>
            <div class="history-card__action">
              <el-button type="primary" plain @click="openDetail(test)">
                查看拆解与报告<el-icon aria-hidden="true" class="el-icon--right"><ArrowRight /></el-icon>
              </el-button>
            </div>
          </article>
        </div>
      </section>
        </el-tab-pane>
        <!-- ============ EXAM-03 成绩确认与申诉 ============ -->
        <el-tab-pane label="成绩确认与申诉" name="appeals">
          <div class="appeal-panel">
            <StatePanel
              v-if="publicityLoading"
              type="loading"
              compact
              title="正在读取成绩公示与申诉状态"
            />
            <StatePanel
              v-else-if="publicityError"
              type="error"
              compact
              title="成绩确认与申诉数据加载失败"
              :description="publicityError"
              @retry="loadPublicity"
            />
            <StatePanel
              v-else-if="publicity.length === 0"
              type="empty"
              compact
              title="暂无可确认或申诉的成绩"
              description="仅你本人当前已发布的成绩会出现在这里；教师完成评分、复核并发布后可查看公示截止时间并确认或申请复核。"
            />
            <template v-else>
              <div class="hc-card appeal-note">
                <strong>成绩确认与公示说明</strong>
                <p>
                  成绩发布后由后端按公示期开放确认与申诉（截止时间见每张卡片，前端不写死天数）。确认仅表示无异议，不修改成绩，也不影响公示期内申请复核；
                  每个成绩版本仅可提交一次申诉，撤回后不可再次提交。受理后教师将创建更正修订并重新发布；更正发布后原申诉办结，
                  新成绩会出现在“全部记录”，并通过站内通知告知（本页仅展示当前发布版本，不保留旧成绩上的“已更正”申诉状态）。
                </p>
              </div>
              <article v-for="view in publicity" :key="view.testId" class="hc-card appeal-card">
                <div class="appeal-card__head">
                  <div class="appeal-card__title">
                    <h3>{{ view.batchName }}</h3>
                    <span class="muted">{{ view.term }} · 修订 {{ view.revision }} · {{ STATUS_LABELS[view.attemptType] || view.attemptType }}</span>
                  </div>
                  <div class="appeal-card__score">
                    <span>总分</span>
                    <strong class="num">{{ formatScore(view.total) }}</strong>
                    <span v-if="view.grade" class="grade-chip">{{ view.grade }}</span>
                    <StatusTag :status="publicityStatus(view).status" :label="publicityStatus(view).label" />
                  </div>
                </div>

                <div class="appeal-card__meta">
                  <span>发布日期：{{ formatDateTime(view.publishedAt) }}</span>
                  <span>公示截止：{{ view.publicityEndsAt ? formatDateTime(view.publicityEndsAt) : '—' }}</span>
                  <span v-if="view.inPublicityWindow" class="appeal-window-open">公示期内</span>
                  <span v-else class="appeal-window-closed">公示期已结束</span>
                </div>

                <p v-if="view.appeal" class="appeal-card__hint">{{ appealHint(view) }}</p>
                <p v-if="view.appeal && view.appeal.reason" class="appeal-card__reason">
                  <span>申诉理由：</span>{{ view.appeal.reason }}
                </p>

                <div class="appeal-card__actions">
                  <el-button
                    type="primary"
                    :disabled="!view.canConfirm"
                    :loading="false"
                    @click="confirmPublicity(view)"
                  >
                    {{ view.confirmed ? '已确认' : '确认成绩' }}
                  </el-button>
                  <el-button v-if="view.canAppeal" plain @click="openAppeal(view)">申请复核</el-button>
                  <el-button v-if="view.canWithdraw" plain type="danger" @click="withdrawPublicity(view)">撤回申请</el-button>
                  <span v-if="!view.inPublicityWindow && !view.appeal" class="muted">公示期已结束，无法确认或申请复核。</span>
                  <span v-if="view.confirmed" class="appeal-confirmed-note">已确认无异议</span>
                </div>
              </article>
            </template>
          </div>
        </el-tab-pane>
      </el-tabs>
    </template>

    <!-- 详情抽屉 -->
    <el-drawer v-model="detailDrawer" size="min(560px, 96vw)" class="history-drawer" destroy-on-close>
      <template #header>
        <div class="drawer-head">
          <div class="eyebrow"><span class="eyebrow__line"></span>成绩详情</div>
          <h3>{{ activeSummary?.batchName || '体测成绩' }}</h3>
          <p v-if="activeSummary">
            {{ activeSummary.term }} · 发布于 {{ formatDateTime(activeSummary.publishedAt) }}
            <DemoBadge v-if="activeSummary.ruleSetDemo" small />
          </p>
        </div>
      </template>

      <div class="drawer-body">
        <StatePanel v-if="detailLoading" type="loading" title="正在读取成绩详情" />
        <StatePanel v-else-if="detailError" type="error" title="成绩详情加载失败" :description="detailError" @retry="retryDetail" />
        <template v-else-if="activeDetail">
          <div class="drawer-score">
            <div>
              <span>体测总分</span>
              <strong class="num">{{ formatScore(activeDetail.total) }}</strong>
              <small>分</small>
            </div>
            <div class="drawer-score__meta">
              <span>{{ activeDetail.ruleSetName }} v{{ activeDetail.ruleSetVersion }}</span>
              <span>{{ activeDetail.results.length }} 个评分项目</span>
              <span v-if="activeDetail.grade">等级 {{ activeDetail.grade }}</span>
            </div>
          </div>

          <GradeScaleBand
            :level-info="activeDetail.levelInfo"
            :total="activeDetail.total"
            :is-demo="activeDetail.isDemo"
            :rule-label="`${activeDetail.ruleSetName} v${activeDetail.ruleSetVersion}`"
          />

          <section class="drawer-section">
            <h4>单项得分与规则依据</h4>
            <ScoreBreakdown
              :results="activeDetail.results"
              :breakdown="activeDetail.breakdown"
              :item-names="detailNames"
            />
          </section>

          <section class="drawer-section">
            <h4>已发布解读报告</h4>
            <ReportPanel
              :report="activeDetail.report"
              :demo="activeDetail.isDemo"
              empty-title="本次成绩未附带报告"
              empty-description="该次成绩发布时未生成解释报告，可联系任课教师确认。"
            />
          </section>
        </template>
      </div>
    </el-drawer>

    <el-dialog
      v-model="appealDialog"
      title="申请成绩复核"
      width="min(560px, 94vw)"
      destroy-on-close
    >
      <div class="appeal-dialog">
        <p class="appeal-dialog__hint">
          将针对「{{ appealTarget?.batchName || '当前批次' }}」的当前发布成绩提交复核申请。请写明项目、原始成绩或疑问点；
          理由须为 10~500 字，每个成绩版本仅可提交一次，撤回后不可再次提交。
        </p>
        <el-input
          v-model="appealReason"
          type="textarea"
          :rows="5"
          maxlength="500"
          show-word-limit
          resize="vertical"
          placeholder="示例：50 米跑原始成绩与现场记录不一致，申请复核……"
          aria-label="成绩复核申诉理由"
        />
        <div class="appeal-dialog__meta">
          已输入 {{ appealReasonLength }} 字（10~500 字）
        </div>
        <p v-if="appealError" class="appeal-dialog__error" role="alert">{{ appealError }}</p>
      </div>
      <template #footer>
        <el-button @click="appealDialog = false">取消</el-button>
        <el-button
          type="primary"
          :loading="appealSubmitting"
          :disabled="!appealReasonValid"
          @click="submitAppeal"
        >
          提交复核申请
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.picker-field__option {
  height: auto;
  padding-block: var(--space-2);
  line-height: 1.5;
  white-space: normal;
  overflow-wrap: anywhere;
}

.eyebrow__line {
  width: 16px;
  height: 2px;
  background: var(--color-border-strong);
  border-radius: 0;
}

.history-tabs :deep(.el-tabs__content) {
  padding-top: 6px;
}

.compare-picker {
  padding: 22px 24px;
  display: grid;
  grid-template-columns: minmax(260px, 0.9fr) minmax(0, 1.4fr);
  gap: 24px;
  align-items: center;
}

.compare-picker__title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.compare-picker__intro h2 {
  margin-top: 6px;
  font-size: var(--text-lg);
  font-weight: 600;
  letter-spacing: -0.02em;
}

.compare-picker__intro p {
  margin-top: 6px;
  font-size: var(--text-xs);
  line-height: 1.65;
  color: var(--color-text-tertiary);
}

.compare-picker__single {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
  color: var(--color-text-secondary);
}

.compare-picker__single .el-icon {
  font-size: var(--text-xl);
  color: var(--color-primary);
}

.compare-picker__single div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.compare-picker__single strong {
  font-size: var(--text-sm);
}

.compare-picker__single span {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.compare-picker__controls {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: end;
  gap: 12px;
}

.picker-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.picker-field label {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.swap-btn {
  width: 40px;
  height: 40px;
  margin-bottom: 2px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-border-strong);
  background: var(--color-bg-muted);
  color: var(--color-primary-hover);
  cursor: pointer;
  transition: border-color var(--motion-fast), background-color var(--motion-fast), color var(--motion-fast);
}

.swap-btn:hover {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-bg-surface);
}

.compare-result {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.result-card {
  padding: 20px 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.result-card--comparable {
  background: var(--color-bg-surface);
  border-color: var(--color-primary-border);
}

.result-card--blocked {
  background: var(--color-bg-surface);
  border-color: var(--color-warning-border);
}

.result-card__status {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
}

.result-card__pill {
  flex: none;
  padding: 3px 12px;
  border-radius: var(--radius-xl);
  font-size: var(--text-xs);
  font-weight: 600;
}

.result-card__pill--ok {
  background: var(--color-success-soft);
  color: var(--color-success);
  border: 1px solid var(--color-success-border);
}

.result-card__pill--warn {
  background: var(--color-warning-soft);
  color: var(--color-warning);
  border: 1px solid var(--color-warning-border);
}

.result-card__status p {
  font-size: var(--text-sm);
  line-height: 1.7;
  color: var(--color-text-secondary);
}

.result-card__status p strong {
  display: block;
  color: var(--color-text-primary);
  font-weight: 600;
  margin-bottom: 2px;
}

.result-card__status p span {
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
}

.result-card__totals {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 20px;
  padding-top: 14px;
  border-top: 1px solid var(--color-border);
}

.total-side {
  display: flex;
  align-items: baseline;
  gap: 6px;
  flex-wrap: wrap;
}

.total-side span {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  margin-right: 4px;
}

.total-side strong {
  font-size: var(--text-2xl);
  font-weight: 600;
  letter-spacing: -0.03em;
  color: var(--color-text-primary);
  line-height: 1;
}

.total-side small {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.total-side--right {
  justify-content: flex-end;
}

.total-delta {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 8px 18px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
}

.total-delta span {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.total-delta strong {
  font-size: var(--text-lg);
  font-weight: 600;
  line-height: 1.2;
}

.delta--up {
  color: var(--color-success);
}

.delta--down {
  color: var(--color-warning);
}

.delta--flat {
  color: var(--color-text-tertiary);
}

.item-compare {
  padding: 20px 24px 18px;
}

.item-table-wrap {
  overflow-x: auto;
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-border);
}

.item-table {
  width: 100%;
  min-width: 720px;
  border-collapse: collapse;
  font-size: var(--text-sm);
}

.item-table th {
  text-align: left;
  padding: 10px 14px;
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: 600;
  white-space: nowrap;
  border-bottom: 1px solid var(--color-border);
}

.item-table th.right,
.item-table td.right {
  text-align: right;
}

.item-table td {
  padding: 12px 14px;
  border-bottom: 1px solid var(--color-bg-muted);
  vertical-align: middle;
  white-space: nowrap;
}

.item-table tr:last-child td {
  border-bottom: none;
}

.item-table td strong {
  display: block;
  font-weight: 600;
  color: var(--color-text-primary);
}

.item-table td code {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.item-table td small {
  margin-left: 3px;
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
}

.arrow {
  margin: 0 8px;
  color: var(--color-text-tertiary);
}

.delta-chip {
  display: inline-flex;
  justify-content: center;
  min-width: 48px;
  padding: 2px 8px;
  border-radius: var(--radius-xl);
  font-weight: 600;
  font-size: var(--text-xs);
  background: var(--color-bg-hover);
}

.delta-chip.delta--up {
  background: var(--color-success-soft);
}

.delta-chip.delta--down {
  background: var(--color-warning-soft);
}

.trend-card {
  padding: 20px 24px 18px;
}

.trend-card__excluded {
  flex: none;
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--color-warning);
  background: var(--color-warning-soft);
  padding: 4px 10px;
  border-radius: var(--radius-xl);
}

.trend-chart__legend {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding-top: 8px;
  margin-top: 4px;
  border-top: 1px solid var(--color-border);
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.trend-excluded-list {
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
}

.trend-excluded-list strong {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.trend-excluded-list ul {
  list-style: none;
  margin: 8px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.trend-excluded-list li {
  display: flex;
  flex-direction: column;
  gap: 1px;
  font-size: var(--text-xs);
}

.trend-excluded-list li span {
  font-weight: 600;
  color: var(--color-text-secondary);
}

.trend-excluded-list li small {
  color: var(--color-text-tertiary);
  line-height: 1.5;
}

.trend-blocked {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 20px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
  color: var(--color-text-secondary);
}

.trend-blocked .el-icon {
  flex: none;
  font-size: var(--text-xl);
  color: var(--color-warning);
}

.trend-blocked p {
  font-size: var(--text-sm);
  line-height: 1.7;
}

.history-section {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.history-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.history-card {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 18px;
  padding: 14px 18px;
  transition: border-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
}

.history-card:hover {
  border-color: var(--color-border-strong);
}

.history-card__date {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 58px;
  height: 58px;
  border-radius: var(--radius-xl);
  background: var(--color-primary-soft);
  color: var(--color-primary-hover);
  line-height: 1.15;
}

.history-card__date span {
  font-size: var(--text-2xs);
  font-family: var(--font-mono);
  opacity: 0.7;
}

.history-card__date strong {
  font-size: var(--text-lg);
  font-weight: 600;
  font-family: var(--font-mono);
}

.history-card__title {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}

.history-card__title h4 {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
  margin: 0;
}

.latest-chip {
  font-size: var(--text-2xs);
  font-weight: 600;
  padding: 1px 7px;
  border-radius: var(--radius-xl);
  background: var(--color-primary);
  color: var(--color-bg-surface);
  letter-spacing: 0.04em;
}

.history-card__main p {
  margin-top: 3px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.55;
}

.history-card__meta {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 3px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.history-card__score {
  text-align: right;
  display: flex;
  flex-direction: column;
  line-height: 1.15;
}

.history-card__score span {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.history-card__score strong {
  font-size: var(--text-xl);
  font-weight: 600;
  color: var(--color-primary-hover);
  letter-spacing: -0.02em;
}

.history-card__action {
  display: flex;
  justify-content: flex-end;
}

.drawer-head {
  min-width: 0;
  overflow-wrap: anywhere;
}

.drawer-head h3 {
  margin-top: 4px;
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}

.drawer-head p {
  margin-top: 2px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.drawer-body {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.drawer-score {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding: 16px 18px;
  border-radius: var(--radius-xl);
  background: var(--color-primary);
  color: var(--color-bg-surface);
}

.drawer-score > div:first-child {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.drawer-score span {
  font-size: var(--text-xs);
  color: var(--color-bg-surface);
  opacity: 0.78;
}

.drawer-score strong {
  font-size: var(--text-2xl);
  font-weight: 600;
  line-height: 1.15;
  color: var(--color-bg-surface);
}

.drawer-score small {
  font-size: var(--text-xs);
  color: var(--color-bg-surface);
  opacity: 0.8;
}

.drawer-score__meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  font-size: var(--text-xs);
  color: var(--color-bg-surface);
  opacity: 0.86;
}

.drawer-score__meta span {
  color: var(--color-bg-surface);
  opacity: 0.86;
}

.drawer-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.drawer-section > h4 {
  margin: 0;
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--color-text-primary);
}

@media (max-width: 1000px) {
  .compare-picker {
    grid-template-columns: 1fr;
    gap: 16px;
  }
  .history-card {
    grid-template-columns: 56px minmax(0, 1fr) auto;
  }
  .history-card__action {
    grid-column: 2 / -1;
    justify-content: flex-start;
  }
}

@media (max-width: 680px) {
  .compare-picker__controls {
    grid-template-columns: 1fr;
  }
  .swap-btn {
    justify-self: center;
    transform: rotate(90deg);
  }
  .result-card__totals {
    grid-template-columns: 1fr;
    gap: 10px;
  }
  .total-side--right {
    justify-content: flex-start;
  }
  .total-delta {
    flex-direction: row;
    justify-content: space-between;
    width: 100%;
  }
  .history-card {
    grid-template-columns: 52px minmax(0, 1fr);
    gap: 12px;
  }
  .history-card__score {
    grid-column: 2;
    text-align: left;
    flex-direction: row;
    align-items: baseline;
    gap: 6px;
  }
  .history-card__action {
    grid-column: 2;
  }
  .drawer-score__meta {
    align-items: flex-start;
  }
}

/* ---------- EXAM-03 成绩确认与申诉 ---------- */
.appeal-panel {
  display: grid;
  gap: var(--space-4);
  min-width: 0;
}
.appeal-note {
  padding: var(--space-4);
  display: grid;
  gap: 6px;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.7;
}
.appeal-note strong {
  color: var(--color-text);
}
.appeal-note p {
  margin: 0;
}
.appeal-card {
  padding: var(--space-4);
  display: grid;
  gap: 12px;
  min-width: 0;
}
.appeal-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.appeal-card__title {
  min-width: 0;
  display: grid;
  gap: 4px;
}
.appeal-card__title h3 {
  margin: 0;
  font-size: var(--text-base);
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.appeal-card__title .muted {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  overflow-wrap: anywhere;
}
.appeal-card__score {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}
.appeal-card__score strong {
  font-size: var(--text-xl);
  color: var(--color-text);
}
.appeal-card__score .num {
  font-variant-numeric: tabular-nums;
}
.grade-chip {
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
}
.appeal-card__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  overflow-wrap: anywhere;
}
.appeal-window-open {
  color: var(--color-success);
  font-weight: 500;
}
.appeal-window-closed {
  color: var(--color-text-secondary);
}
.appeal-card__hint {
  margin: 0;
  padding: 8px 10px;
  border-left: 2px solid var(--color-border-strong);
  background: var(--color-bg-muted);
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  overflow-wrap: anywhere;
}
.appeal-card__reason {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.65;
  overflow-wrap: anywhere;
}
.appeal-card__reason span {
  color: var(--color-text);
  font-weight: 500;
}
.appeal-card__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.appeal-card__actions .el-button + .el-button {
  margin-left: 0;
}
.appeal-confirmed-note {
  font-size: var(--text-xs);
  color: var(--color-success);
}
.appeal-dialog {
  display: grid;
  gap: 10px;
}
.appeal-dialog__hint {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.65;
}
.appeal-dialog__meta {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  text-align: right;
}
.appeal-dialog__error {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-danger);
  overflow-wrap: anywhere;
}
@media (max-width: 640px) {
  .appeal-card__head {
    flex-direction: column;
  }
  .appeal-card__score {
    justify-content: flex-start;
  }
}
</style>
