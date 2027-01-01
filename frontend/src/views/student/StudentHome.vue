<script setup lang="ts">
function printPage() { window.print() }
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import type { EChartsOption } from 'echarts'
import { ArrowRight, Calendar, Document, RefreshRight, WarningFilled } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import DemoBadge from '@/components/DemoBadge.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import ScoreBreakdown from '@/components/ScoreBreakdown.vue'
import ReportPanel from '@/components/ReportPanel.vue'
import EChart from '@/components/EChart.vue'
import GradeScaleBand from '@/components/GradeScaleBand.vue'
import { applyExemption, listMyBatches, listMyScorePublicity, listMyTests, getMyTest } from '@/api/student'
import { getCurrentPlan, getGrowthStatus } from '@/api/growth'
import type { GrowthStatus, PlanView } from '@/api/growth'
import { ApiError } from '@/api/http'
import type { MyTestSummary, ScoreItemView, StudentBatchView, StudentTestDetailResponse } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { fixed, formatDate, formatDateTime, formatRaw, formatScore, formatWeightPercent, intervalLabel, toNumber, trimNumber } from '@/utils/format'
import { buildGradeScale, findCurrentGrade, gradeToneIndex, nextGradeInfo } from '@/utils/analytics'
import { chartPalette, type ChartDataTable } from '@/utils/chart'
import { auxiliaryTargetsFor, buildAuxiliaryTargetMap, isAuxiliaryScoreItem, type AuxiliaryTarget } from '@/utils/scoreAuxiliary'
import { emitXiaoXiPetEvent } from '@/utils/xiaoXiPetBus'

const auth = useAuthStore()
const router = useRouter()

const loading = ref(true)
const loadError = ref('')
const tests = ref<MyTestSummary[]>([])
const batches = ref<StudentBatchView[]>([])
const detail = ref<StudentTestDetailResponse | null>(null)
const detailLoading = ref(false)
const detailError = ref('')

const latestTest = computed(() => tests.value[0] || null)

/**
 * 主卡内的紧凑等级定位：等级名称 + 距下一等级差距 + 分数在等级带上的位置。
 * 阈值/满分全部来自规则版本的 levelInfo（不硬编码）；规则配置了等级带（含 DEMO 演示等级带）时展示，
 * DEMO 当前等级追加“（演示）”并配合 DemoBadge 与下方等级带的演示说明，避免与正式等级混淆。
 */
const heroLevel = computed(() => {
  const info = detail.value?.levelInfo
  if (!info) return null
  const scale = buildGradeScale(info)
  const enabled = scale.levelsEnabled && scale.ranges.some((range) => range.configured)
  if (!enabled) return null
  const total = toNumber(detail.value?.total ?? latestTest.value?.total)
  const current = findCurrentGrade(scale.ranges, total)
  const position = nextGradeInfo(scale.ranges, total)
  const gapText = position?.current
    ? position.reachedTop
      ? '已达最高等级'
      : position.next && position.gap !== null
        ? `距「${position.next.name}」还差 ${formatScore(position.gap)} 分`
        : ''
    : ''
  const segments = scale.ranges
    .filter((range) => range.configured)
    .map((range) => ({
      name: range.name,
      tone: gradeToneIndex(scale.ranges, range),
      flex: Math.max(0.2, range.max - range.min),
    }))
  const isDemo = Boolean(detail.value?.isDemo)
  return {
    isDemo,
    totalText: total === null ? '—' : formatScore(total),
    maxText: trimNumber(scale.maxTotal, 2),
    percent: total === null ? 0 : Math.max(0, Math.min(100, (total / (scale.maxTotal || 100)) * 100)),
    currentName: current ? `${current.name}${isDemo ? '（演示）' : ''}` : '—',
    gapText,
    segments,
  }
})

function hasScore(item: ScoreItemView): boolean {
  return item.points !== null && item.points !== undefined
}

const auxiliaryMap = computed(() => buildAuxiliaryTargetMap(detail.value?.results))

function isAuxiliary(item: ScoreItemView): boolean {
  return isAuxiliaryScoreItem(item, auxiliaryMap.value)
}

function auxTargets(item: ScoreItemView): AuxiliaryTarget[] {
  return auxiliaryTargetsFor(item, auxiliaryMap.value)
}

function auxTargetNames(item: ScoreItemView): string {
  return auxTargets(item).map((target) => target.itemName).join('、')
}

const auxiliaryItems = computed(() => (detail.value?.results || []).filter((item) => isAuxiliary(item)))
const auxiliaryItemCount = computed(() => auxiliaryItems.value.length)
const scorableItems = computed(() => (detail.value?.results || []).filter((item) => !isAuxiliary(item)))
const scorableItemCount = computed(() => scorableItems.value.length)
const chartItems = computed(() => [...scorableItems.value].reverse())
const scoredItemCount = computed(() => scorableItems.value.filter((item) => hasScore(item)).length)
const unscoredItemCount = computed(() => scorableItemCount.value - scoredItemCount.value)
const itemChartHeight = computed(() => `${Math.max(200, chartItems.value.length * 30 + 44)}px`)

const auxiliarySummary = computed(() =>
  auxiliaryItems.value
    .map((item) => {
      const raw =
        item.value === null || item.value === undefined ? '未录入' : `${formatRaw(item.value)} ${item.unit}`
      return `${item.itemName} ${raw}（用于计算 ${auxTargetNames(item)}，不单独计分）`
    })
    .join('、'),
)

/** 派生指标（如 BMI）的辅助录入来源，悬浮窗内补充展示身高、体重等原始录入值。 */
function derivedComponentLines(item: ScoreItemView): string[] {
  if (!item.derived || !item.components?.length) return []
  const results = detail.value?.results || []
  const rank = (code: string) => (code === 'height' ? 0 : code === 'weight' ? 1 : 2)
  const ordered = [...item.components].sort((a, b) => rank(a.itemCode) - rank(b.itemCode))
  const lines: string[] = []
  for (const component of ordered) {
    const source = results.find((result) => result.itemCode === component.itemCode)
    if (!source || source.value === null || source.value === undefined) continue
    lines.push(`${source.itemName}：${formatRaw(source.value)} ${source.unit}`)
  }
  return lines
}

const chartOption = computed<EChartsOption>(() => {
  const items = chartItems.value
  const c = chartPalette()
  return {
    grid: { left: 4, right: 58, top: 8, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: unknown) => {
        const list = params as { dataIndex: number }[]
        if (!list?.length) return ''
        const item = items[list[0].dataIndex]
        if (!item) return ''
        const lines = [
          `原始值：${formatRaw(item.value)} ${item.unit}`,
          ...derivedComponentLines(item),
          `得分：${hasScore(item) ? `${formatScore(item.points)} 分` : '未测（不计入总分，不补 0）'}`,
        ]
        if (item.weight !== null && item.weight !== undefined) lines.push(`权重占比：${formatWeightPercent(item.weight)}`)
        if (item.contribution !== null && item.contribution !== undefined) {
          lines.push(`贡献分：${fixed(item.contribution, 4)}`)
        }
        const interval =
          item.lower !== null || item.upper !== null ? intervalLabel(item.lower, item.upper, item.unit) : '—'
        lines.push(`规则区间：${interval}`)
        if (item.derived) lines.push('派生指标：由系统按公式计算')
        return `${item.itemName}<br/>${lines.join('<br/>')}`
      },
    },
    xAxis: {
      type: 'value',
      min: 0,
      max: 100,
      axisLabel: { color: c.textSecondary, fontSize: 11, margin: 12 },
      splitLine: { lineStyle: { color: c.grid, type: 'dashed' } },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'category',
      data: items.map((item) => (hasScore(item) ? item.itemName : `${item.itemName}（未测）`)),
      axisLabel: { color: c.textPrimary, fontSize: 12, fontWeight: 500, margin: 12 },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: [
      {
        type: 'bar',
        barWidth: 14,
        showBackground: true,
        backgroundStyle: { color: c.grid, borderRadius: [0, 6, 6, 0] },
        // 缺测项保留为 null（不补 0），ECharts 不绘制柱体；y 轴标签与数据表显式标注“未测”。
        data: items.map((item) => ({
          value: hasScore(item) ? item.points : null,
          itemStyle: {
            color: item.derived ? c.tertiary : c.primary,
            borderRadius: [0, 6, 6, 0],
          },
        })),
        label: {
          show: true,
          position: 'right',
          formatter: (p: unknown) => {
            const idx = (p as { dataIndex?: number }).dataIndex ?? -1
            const item = items[idx]
            return item && hasScore(item) ? `${formatScore(item.points)} 分` : ''
          },
          color: c.textPrimary,
          fontWeight: 500,
          fontSize: 12,
        },
      },
    ],
  }
})

const itemTable = computed<ChartDataTable | null>(() => {
  const results = detail.value?.results || []
  if (!results.length) return null
  return {
    caption: `单项得分数据表（共 ${scorableItemCount.value} 个计分项，已评分 ${scoredItemCount.value} 项${
      unscoredItemCount.value ? `，未测 ${unscoredItemCount.value} 项` : ''
    }${auxiliaryItemCount.value ? `；另有 ${auxiliaryItemCount.value} 项辅助录入项不单独计分` : ''}；缺测不补 0）`,
    columns: [
      { key: 'itemName', label: '项目' },
      { key: 'raw', label: '原始值', align: 'right' },
      { key: 'interval', label: '规则区间' },
      { key: 'points', label: '得分', align: 'right' },
      { key: 'weight', label: '权重', align: 'right' },
      { key: 'contribution', label: '贡献分', align: 'right' },
    ],
    rows: chartItems.value.map((item) => ({
      itemName: `${item.itemName}${item.derived ? '（派生）' : ''}`,
      raw: item.value === null || item.value === undefined ? '未测' : `${formatRaw(item.value)} ${item.unit}`,
      interval:
        item.lower === null && item.upper === null ? '—' : intervalLabel(item.lower, item.upper, item.unit),
      points: hasScore(item) ? formatScore(item.points) : '未测',
      weight: item.weight === null || item.weight === undefined ? '—' : formatWeightPercent(item.weight),
      contribution:
        item.contribution === null || item.contribution === undefined ? '—' : fixed(item.contribution, 4),
    })),
  }
})

const itemChartDescription = computed(() => {
  const results = detail.value?.results || []
  if (!results.length) return ''
  const parts = chartItems.value.map((item) => {
    if (!hasScore(item)) {
      return `${item.itemName}未测，不计入总分，不按 0 分绘制`
    }
    const interval =
      item.lower === null && item.upper === null ? '' : `，规则区间 ${intervalLabel(item.lower, item.upper, item.unit)}`
    const weight = item.weight === null || item.weight === undefined ? '' : `，权重占比 ${formatWeightPercent(item.weight)}`
    const contribution =
      item.contribution === null || item.contribution === undefined ? '' : `，贡献分 ${fixed(item.contribution, 4)}`
    return `${item.itemName}原始值 ${formatRaw(item.value)} ${item.unit}，得分 ${formatScore(item.points)} 分${interval}${weight}${contribution}`
  })
  const auxText = auxiliaryItems.value.length ? `；辅助录入项：${auxiliarySummary.value}` : ''
  return `单项得分（共 ${scorableItemCount.value} 个计分项，已评分 ${scoredItemCount.value} 项${
    unscoredItemCount.value ? `，未测 ${unscoredItemCount.value} 项` : ''
  }${auxText}）：${parts.join('；')}。得分满分 100 分；缺测项不绘制、不补 0。`
})

const itemNameMap = computed(() => {
  const map: Record<string, string> = {}
  detail.value?.results.forEach((item) => {
    map[item.itemCode] = item.itemName
  })
  return map
})

async function loadAll() {
  loading.value = true
  loadError.value = ''
  detailError.value = ''
  void loadPublicitySummary()
  try {
    const [myTests, myBatches] = await Promise.all([listMyTests(), listMyBatches()])
    tests.value = myTests
    batches.value = myBatches
    detail.value = null
    if (latestTest.value) {
      detailLoading.value = true
      try {
        detail.value = await getMyTest(latestTest.value.id)
        maybeEmitLowScorePetEvent()
      } catch (error) {
        detailError.value = error instanceof ApiError ? error.message : '成绩详情加载失败'
      } finally {
        detailLoading.value = false
      }
    }
  } catch (error) {
    loadError.value = error instanceof ApiError ? error.message : '数据加载失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

let lowScorePetAlertKey = ''
/** 最小桌宠反馈钩子：仅当规则等级名显示不及格/待提高等偏低档位时提示 exhausted 鼓励；同一条记录只触发一次。 */
function maybeEmitLowScorePetEvent() {
  const level = heroLevel.value
  const levelName = level?.currentName || ''
  if (!level || level.isDemo || !levelName) return
  if (!/不及格|待提高|较差|薄弱|未达标|需努力/.test(levelName)) return
  const key = `${latestTest.value?.id ?? 'latest'}:${levelName}`
  if (key === lowScorePetAlertKey) return
  lowScorePetAlertKey = key
  emitXiaoXiPetEvent({
    type: 'low-score',
    message: `这次等级为「${levelName.replace(/（演示）$/, '')}」，别灰心，小析陪你按计划一点点补上来～`,
  })
}

async function loadDetailOnly() {
  if (!latestTest.value) return
  detailLoading.value = true
  detailError.value = ''
  try {
    detail.value = await getMyTest(latestTest.value.id)
  } catch (error) {
    detailError.value = error instanceof ApiError ? error.message : '成绩详情加载失败'
  } finally {
    detailLoading.value = false
  }
}

// 成绩下钻改为页签切换：单项得分与薄弱项 / 教师解读报告
const detailTab = ref<'breakdown' | 'report'>('breakdown')
const detailSectionRef = ref<HTMLElement | null>(null)

async function openDetailTab(tab: 'breakdown' | 'report') {
  detailTab.value = tab
  await nextTick()
  const reduceMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  detailSectionRef.value?.scrollIntoView({
    behavior: reduceMotion ? 'auto' : 'smooth',
    block: 'start',
  })
}

// ---------- 免测申请 ----------
const exemptionDialog = ref(false)
const exemptionTarget = ref<StudentBatchView | null>(null)
const exemptionFormRef = ref<FormInstance>()
const exemptionSubmitting = ref(false)
const exemptionError = ref('')
const exemptionForm = reactive({ reason: '' })
const exemptionRules: FormRules = {
  reason: [
    { required: true, message: '请填写免测原因', trigger: 'blur' },
    { max: 500, message: '免测原因不能超过 500 个字符', trigger: 'blur' },
  ],
}

function openExemption(batch: StudentBatchView) {
  exemptionTarget.value = batch
  exemptionForm.reason = ''
  exemptionError.value = ''
  exemptionDialog.value = true
}

async function submitExemption() {
  if (!exemptionTarget.value || exemptionSubmitting.value) return
  exemptionError.value = ''
  const valid = await exemptionFormRef.value?.validate().catch(() => false)
  if (!valid) return
  exemptionSubmitting.value = true
  try {
    await applyExemption(exemptionTarget.value.batchId, exemptionForm.reason.trim())
    ElMessage.success('免测申请已提交，等待教师审核')
    exemptionDialog.value = false
    batches.value = await listMyBatches()
  } catch (error) {
    exemptionError.value = error instanceof ApiError ? error.message : '提交失败，请稍后重试'
  } finally {
    exemptionSubmitting.value = false
  }
}

function exemptionLabel(status: string | null): string {
  if (status === 'PENDING') return '免测申请审核中'
  if (status === 'APPROVED') return '免测申请已通过'
  if (status === 'REJECTED') return '免测申请已驳回'
  return '未申请免测'
}

// ---------- 本期待办与直达（S-01）：公示摘要失败时静默降级为静态入口 ----------
const pendingConfirmCount = ref(0)
const pendingAppealCount = ref(0)
const publicityAvailable = ref(false)

const hasPendingScore = computed(() => pendingConfirmCount.value > 0 || pendingAppealCount.value > 0)

async function loadPublicitySummary() {
  try {
    const list = await listMyScorePublicity()
    pendingConfirmCount.value = list.filter((item) => item.canConfirm && !item.confirmed).length
    pendingAppealCount.value = list.filter((item) => item.appeal?.status === 'PENDING').length
    publicityAvailable.value = true
  } catch {
    pendingConfirmCount.value = 0
    pendingAppealCount.value = 0
    publicityAvailable.value = false
  }
}

const todoEntries = computed(() => [
  {
    key: 'score',
    title: '成绩确认与申诉',
    description: '查看公示期成绩，确认无误或对成绩发起申诉。',
    to: '/student/history?tab=appeals',
    badge:
      pendingConfirmCount.value > 0
        ? `待确认 ${pendingConfirmCount.value} 份`
        : pendingAppealCount.value > 0
          ? `申诉处理中 ${pendingAppealCount.value} 项`
          : '',
  },
  {
    key: 'plan',
    title: '本周训练计划',
    description: '查看本周训练安排并完成打卡。',
    to: '/student/growth/plan',
    badge: '',
  },
  {
    key: 'reviews',
    title: '每周复盘',
    description: '查看本周训练、饮食与身体反馈的复盘周报。',
    to: '/student/growth/reviews',
    badge: '',
  },
  {
    key: 'screening',
    title: '健康筛查与训练指南',
    description: '完成运动前健康筛查，了解适合自己的训练强度。',
    to: '/student/ext/training',
    badge: '',
  },
])

function goTodo(to: string) {
  router.push(to)
}

onMounted(() => {
  loadAll()
  loadGrowthEntry()
})

// ---------- 综合提升入口（今天做什么 → 为什么 → 完成后反馈） ----------
const growthStatus = ref<GrowthStatus | null>(null)
const growthPlan = ref<PlanView | null>(null)

const growthEntryText = computed(() => {
  const status = growthStatus.value
  if (!status) return ''
  if (!status.hasPublishedTest) return '发布一次体测成绩后，即可基于最近一次成绩生成体质画像与训练计划。'
  if (status.eligibilityCode === 'CONSENT_REQUIRED') return '完成三项用途授权后，可生成训练计划、饮食营养参考与每周复盘。'
  const plan = growthPlan.value
  if (!plan) return '尚未生成训练计划，可从“体质画像与情景模拟”开始，或直接创建每周计划。'
  const next = [...plan.sessions].filter((s) => ['SCHEDULED', 'RESCHEDULED'].includes(s.status)).sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))[0]
  if (plan.status === 'PAUSED') return `计划已暂停${plan.pauseReason === 'DISCOMFORT' ? '（身体不适）' : '（个人原因）'}，可在训练计划页申请恢复。`
  if (plan.status === 'FROZEN') return '计划已因授权撤回、成绩更新或模板下架被冻结，请到训练计划页查看原因并重新生成。'
  if (plan.status === 'EXPIRED') return '上一次训练计划所在周已结束并自动过期，不能继续打卡或执行；可到训练计划页查看历史记录或重新生成计划。'
  if (next) return `下一节：${next.date.slice(5)}（${WEEKDAYS[next.day] || ''}）${next.startTime ? next.startTime + ' ' : ''}${next.name} · 当前计划 ${plan.sessions.filter((s) => s.status === 'DONE').length}/${plan.sessions.length} 节已完成`
  return `本周计划 ${plan.sessions.length} 节已全部处理，去打卡或写周报看看本周反馈。`
})

const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

async function loadGrowthEntry() {
  try {
    const status = await getGrowthStatus()
    growthStatus.value = status
    if (status.enabled && status.growthModuleVisible) {
      try {
        growthPlan.value = await getCurrentPlan()
      } catch {
        growthPlan.value = null
      }
    }
  } catch {
    growthStatus.value = null
  }
}
</script>

<template>
  <div class="student-print page-wrap page-stack home-stack">
    <PageHeader
      eyebrow="学生端 · 个人体质档案"
      :title="`你好，${auth.user?.displayName || '同学'}`"
      description="只展示本人已发布的成绩，总分可下钻到原始值、规则区间、权重与贡献分。"
    >
      <template #actions>
        <el-button plain class="no-print" @click="printPage">打印本页</el-button>
        <el-button v-if="latestTest" plain :icon="RefreshRight" :loading="detailLoading" @click="loadDetailOnly">刷新成绩</el-button>
        <el-button type="primary" @click="router.push('/student/history')">
          历史与对比<el-icon aria-hidden="true" class="el-icon--right"><ArrowRight /></el-icon>
        </el-button>
      </template>
    </PageHeader>

    <section v-if="growthStatus?.enabled && growthStatus?.growthModuleVisible" class="growth-entry hc-card">
      <div class="growth-entry__main">
        <div class="eyebrow"><span class="eyebrow__line"></span>综合提升 · 今天做什么 → 为什么 → 完成后反馈</div>
        <h2>把一次体测成绩，变成每周可执行的训练与饮食安排</h2>
        <p>{{ growthEntryText }}</p>
      </div>
      <div class="growth-entry__actions">
        <el-button type="primary" @click="router.push('/student/growth')">
          进入综合提升工作台<el-icon aria-hidden="true" class="el-icon--right"><ArrowRight /></el-icon>
        </el-button>
      </div>
    </section>

    <StatePanel v-if="loading" type="loading" title="正在读取你的体质档案" description="正在查询当前已发布成绩、批次与免测状态。" />
    <StatePanel v-else-if="loadError" type="error" title="档案加载失败" :description="loadError" @retry="loadAll" />

    <template v-else>
      <!-- 有最新成绩 -->
      <template v-if="latestTest">
        <section v-if="detailLoading && !detail" class="hc-card hc-card--padded">
          <StatePanel type="loading" compact title="正在加载成绩详情" />
        </section>
        <template v-else>
          <div class="hero-grid">
            <article class="hero-card">              <div class="hero-card__top">
                <div>
                  <div class="hero-card__eyebrow">最近一次已发布成绩 · 修订 {{ latestTest.revision }}</div>
                  <h2>{{ latestTest.batchName }}</h2>
                  <p>{{ latestTest.term }} · {{ latestTest.className }}</p>
                </div>
                <div class="hero-card__tags">
                  <DemoBadge v-if="latestTest.ruleSetDemo || detail?.isDemo" />
                  <StatusTag v-if="latestTest.attemptType === 'MAKEUP'" status="MAKEUP" />
                </div>
              </div>

              <div class="hero-card__score">
                <div class="score-display">
                  <span class="score-display__label">体测总分</span>
                  <div class="score-display__value num">
                    {{ formatScore(latestTest.total) }}<small>分</small>
                  </div>
                  <div v-if="latestTest.grade" class="score-display__grade">等级 · {{ latestTest.grade }}</div>
                </div>
                <div class="hero-card__meta">
                  <div><span>发布日期</span><strong>{{ formatDateTime(latestTest.publishedAt) }}</strong></div>
                  <div><span>评分规则</span><strong>{{ latestTest.ruleSetName }} v{{ latestTest.ruleSetVersion }}</strong></div>
                  <div><span>评分项目</span><strong>{{ scorableItemCount }} 项</strong></div>
                  <div><span>解释报告</span><strong>{{ detail?.report ? (detail.report.status === 'COMPLETED' ? '模型报告' : '模板报告') : '暂未生成' }}</strong></div>
                </div>
              </div>

              <div v-if="heroLevel" class="hero-card__level" aria-label="等级定位">
                <div class="hero-card__level-head">
                  <span class="hero-card__level-heading">
                    <span class="hero-card__level-title">等级定位</span>
                    <DemoBadge v-if="heroLevel.isDemo" small />
                  </span>
                  <span class="hero-card__level-score">{{ heroLevel.totalText }} / {{ heroLevel.maxText }} 分</span>
                </div>
                <div class="hero-card__level-body">
                  <div class="hero-card__level-text">
                    <strong>{{ heroLevel.currentName }}</strong>
                    <span v-if="heroLevel.gapText">{{ heroLevel.gapText }}</span>
                  </div>
                  <div class="hero-card__level-track" aria-hidden="true">
                    <span
                      v-for="segment in heroLevel.segments"
                      :key="segment.name"
                      class="hero-card__level-seg"
                      :class="`hero-card__level-seg--tone-${segment.tone}`"
                      :style="{ flexGrow: segment.flex }"
                    ></span>
                    <i class="hero-card__level-marker" :style="{ left: `${heroLevel.percent}%` }"></i>
                  </div>
                </div>
              </div>

              <div class="hero-card__foot">
                <span>依据规则 {{ latestTest.ruleSetCode }} 冻结计算，总分与明细已随发布锁定。</span>
                <div class="hero-card__actions">
                  <button type="button" class="ghost-btn" @click="openDetailTab('breakdown')">查看单项拆解</button>
                  <button type="button" class="ghost-btn ghost-btn--accent" @click="openDetailTab('report')">阅读解读报告</button>
                </div>
              </div>
            </article>

            <article class="chart-card hc-card">
              <div class="section-head">
                <div>
                  <h3>单项得分一览</h3>
                </div>
                <div class="section-head__side">
                  <PageHelpTip
                    label="单项得分说明"
                    content="横轴为命中区间后的得分（0–100 分）。"
                  />
                </div>
              </div>
              <EChart
                v-if="chartItems.length"
                :option="chartOption"
                :height="itemChartHeight"
                :data-table="itemTable"
                :aria-description="itemChartDescription"
                description-collapsible
                aria-label="各评分项目得分条形图"
              />
              <StatePanel v-else type="empty" compact title="暂无评分明细" />
              <div class="chart-card__foot">
                <span><el-icon aria-hidden="true"><Document /></el-icon> 得分 × 权重 = 贡献分；缺测不补 0</span>
                <span>
                  <el-icon aria-hidden="true"><Calendar /></el-icon>
                  已评分 {{ scoredItemCount }}/{{ scorableItemCount }} 项
                  <template v-if="auxiliaryItemCount"> · 辅助项 {{ auxiliaryItemCount }} 项</template>
                  · {{ latestTest.ruleSetCode }} v{{ latestTest.ruleSetVersion }} · 发布 {{ formatDate(latestTest.publishedAt) }}
                </span>
              </div>
            </article>
          </div>

          <section ref="detailSectionRef" class="block">
            <div class="block__head">
              <div>
                <div class="eyebrow"><span class="eyebrow__line"></span>成绩下钻</div>
                <h2>单项得分与解读报告</h2>
              </div>
              <div class="block__head__side">
                <PageHelpTip
                  label="成绩下钻说明"
                  content="逐项拆解含原始值、规则区间、权重与贡献分；报告只依据已冻结的评分事实生成。"
                />
              </div>
            </div>
            <el-tabs v-model="detailTab" class="detail-tabs">
              <el-tab-pane label="单项得分与薄弱项" name="breakdown">
                <GradeScaleBand
                  v-if="detail"
                  :level-info="detail.levelInfo"
                  :total="detail.total"
                  :is-demo="detail.isDemo"
                  :rule-label="`${detail.ruleSetName} v${detail.ruleSetVersion}`"
                />
                <StatePanel v-if="detailError" type="error" compact title="成绩详情加载失败" :description="detailError" @retry="loadDetailOnly" />
                <div v-else-if="detail" class="hc-card hc-card--padded">
                  <ScoreBreakdown :results="detail.results" :breakdown="detail.breakdown" :item-names="itemNameMap" />
                </div>
              </el-tab-pane>
              <el-tab-pane label="教师解读报告" name="report">
                <ReportPanel
                  :report="detail?.report || null"
                  :demo="detail?.isDemo"
                  :empty-title="detailError ? '暂时无法读取报告' : '本次成绩暂未附带报告'"
                  :empty-description="detailError ? '请点击上方重试，或稍后刷新成绩。' : '教师已发布成绩，但报告仍在生成或未随本次发布提供；可联系任课教师确认。'"
                />
              </el-tab-pane>
            </el-tabs>
          </section>
        </template>
      </template>

      <!-- 无已发布成绩 -->
      <section v-else class="welcome-empty">
        <div class="welcome-empty__art" aria-hidden="true">
          <svg viewBox="0 0 220 160">
            <rect x="22" y="20" width="176" height="118" rx="6" class="empty-art__panel" />
            <rect x="42" y="42" width="66" height="10" rx="4" class="empty-art__accent" />
            <rect x="42" y="62" width="104" height="8" rx="4" class="empty-art__line" />
            <rect x="42" y="80" width="84" height="8" rx="4" class="empty-art__line" />
            <path d="M42 116l24-22 18 14 30-34 26 22" class="empty-art__trend" />
            <circle cx="140" cy="96" r="6" class="empty-art__dot" />
          </svg>
        </div>
        <div class="welcome-empty__text">
          <div class="eyebrow"><span class="eyebrow__line"></span>等待成绩发布</div>
          <h2>还没有已发布的体测成绩</h2>
          <p>
            教师完成录入、评分、复核并发布后，你的体测总分、单项规则依据和解读报告会出现在这里。
            在成绩发布前，可以先查看所在班级的体测批次，或按需提交免测申请。
          </p>
        </div>
      </section>

      <!-- 批次与免测 -->
      <section class="block">
            <div class="block__head block__head--row">
              <div>
                <div class="eyebrow"><span class="eyebrow__line"></span>测试安排</div>
                <h2>我的体测批次与免测申请</h2>
              </div>
              <div class="block__head__side">
                <PageHelpTip
                  label="免测说明"
                  content="免测申请由本人提交、任课教师审核，通过后该批次按免测处理。"
                />
              </div>
            </div>

        <StatePanel
          v-if="batches.length === 0"
          type="empty"
          title="暂无体测批次"
          description="你所在的班级尚未安排体测批次，请关注任课教师通知。"
        />
        <div v-else class="batch-grid">
          <article v-for="batch in batches" :key="batch.batchId" class="batch-card hc-card">
            <div class="batch-card__top">
              <div class="batch-card__title">
                <div class="batch-card__badges">
                  <StatusTag :status="batch.status" />
                  <DemoBadge v-if="batch.mode === 'DEMO'" small />
                </div>
                <h3>{{ batch.batchName }}</h3>
                <p>{{ batch.term }} · {{ batch.className }}</p>
              </div>
              <div class="batch-card__score">
                <template v-if="batch.hasPublished">
                  <span>已发布</span>
                  <strong class="num">{{ formatScore(batch.total) }}</strong>
                </template>
                <template v-else>
                  <span>成绩状态</span>
                  <strong class="batch-card__pending">未发布</strong>
                </template>
              </div>
            </div>

            <div class="batch-card__meta">
              <div><span>评分规则</span><strong>{{ batch.ruleSetName }}</strong></div>
              <div>
                <span>免测状态</span>
                <StatusTag v-if="batch.exemptionStatus" :status="batch.exemptionStatus" :label="exemptionLabel(batch.exemptionStatus)" />
                <strong v-else class="muted">未申请</strong>
              </div>
            </div>

            <div v-if="batch.exemptionReason" class="batch-card__reason">
              <span>申请原因</span>
              <p>{{ batch.exemptionReason }}</p>
            </div>

            <div class="batch-card__foot">
              <el-button
                v-if="batch.hasPublished && batch.testId"
                text
                type="primary"
                @click="openDetailTab('breakdown')"
              >
                查看本次成绩
              </el-button>
              <el-button
                v-else-if="batch.status === 'OPEN' && !['PENDING', 'APPROVED'].includes(batch.exemptionStatus || '')"
                type="primary"
                plain
                @click="openExemption(batch)"
              >
                {{ batch.exemptionStatus === 'REJECTED' ? '重新申请免测' : '申请免测' }}
              </el-button>
              <span v-else-if="batch.exemptionStatus === 'PENDING'" class="batch-card__hint">教师审核后将在此更新结果。</span>
              <span v-else-if="batch.exemptionStatus === 'APPROVED'" class="batch-card__hint batch-card__hint--ok">已批准免测，无需参加本次体测。</span>
              <span v-else class="batch-card__hint">批次已关闭，如未参加请联系任课教师安排补测。</span>
            </div>
          </article>
        </div>
      </section>

      <!-- 本期待办与直达（S-01） -->
      <section class="block todo-block" aria-labelledby="student-todo-title">
        <div class="block__head block__head--row">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>本期待办</div>
            <h2 id="student-todo-title">待办与快捷直达</h2>
          </div>
          <span v-if="hasPendingScore" class="todo-hint">
            <el-icon aria-hidden="true"><WarningFilled /></el-icon>
            {{ pendingConfirmCount > 0 ? `有 ${pendingConfirmCount} 份成绩待确认` : `有 ${pendingAppealCount} 项申诉正在处理中` }}
          </span>
        </div>
        <p v-if="!publicityAvailable" class="todo-empty">
          成绩公示状态暂时无法读取，不影响下方入口使用；可点击“成绩确认与申诉”查看详情。
        </p>
        <p v-else-if="!hasPendingScore" class="todo-empty">
          当前没有待确认的成绩或处理中的申诉，可按下方入口安排本周训练、复盘与健康筛查。
        </p>
        <div class="todo-grid">
          <button
            v-for="entry in todoEntries"
            :key="entry.key"
            type="button"
            class="todo-card"
            @click="goTodo(entry.to)"
          >
            <span class="todo-card__title">
              {{ entry.title }}
              <span v-if="entry.badge" class="todo-card__badge">{{ entry.badge }}</span>
            </span>
            <span class="todo-card__desc">{{ entry.description }}</span>
            <span class="todo-card__go">前往<el-icon aria-hidden="true"><ArrowRight /></el-icon></span>
          </button>
        </div>
      </section>
    </template>

    <!-- 免测申请对话框 -->
    <el-dialog v-model="exemptionDialog" title="提交免测申请" width="min(520px, 94vw)" destroy-on-close>
      <div v-if="exemptionTarget" class="dialog-batch">
        <strong>{{ exemptionTarget.batchName }}</strong>
        <span>{{ exemptionTarget.term }} · {{ exemptionTarget.className }}</span>
      </div>
      <div v-if="exemptionError" class="dialog-error" role="alert">{{ exemptionError }}</div>
      <el-form ref="exemptionFormRef" :model="exemptionForm" :rules="exemptionRules" label-position="right" label-width="96px">
        <el-form-item label="免测原因" prop="reason">
          <el-input
            v-model="exemptionForm.reason"
            type="textarea"
            :rows="4"
            maxlength="500"
            show-word-limit
            placeholder="请如实说明无法参加本次体测的原因，例如：因伤遵医嘱需暂停剧烈运动（请勿填写无关隐私）"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="exemptionDialog = false">取消</el-button>
        <el-button type="primary" :loading="exemptionSubmitting" @click="submitExemption">提交申请</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
/* 本页信息块较多，收紧纵向节奏 */
.home-stack.page-stack {
  gap: 12px;
}

.hero-grid > *, .hero-card__top > * {
  min-width: 0;
  overflow-wrap: anywhere;
}

/*
 * 两列卡片高度保持一致（align-items: stretch）：左右卡片同顶同底，
 * 卡片底部信息由各自 margin-top: auto 的 foot 区域贴底；右列略加宽以容纳数据表 6 列。
 */
.hero-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.42fr) minmax(340px, 0.95fr);
  gap: 18px;
  align-items: stretch;
}

.hero-card {
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 26px 28px 22px;
  border-radius: var(--radius-xl);
  color: var(--hero-text);
  background:
    radial-gradient(120% 130% at 92% 0%, var(--hero-surface-glow) 0%, transparent 48%),
    var(--hero-surface);
  border: 1px solid var(--hero-border);
  box-shadow: var(--hero-shadow);
  overflow: hidden;
}

.hero-card::after {
  content: '';
  position: absolute;
  right: -46px;
  bottom: -74px;
  z-index: 0;
  width: 220px;
  height: 220px;
  border: 1px solid var(--hero-border);
  border-radius: 50%;
  opacity: 0.55;
  pointer-events: none;
}

.hero-card__top {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  position: relative;
  z-index: 1;
}

.hero-card__eyebrow {
  font-size: var(--text-xs);
  font-weight: 500;
  letter-spacing: 0.04em;
  color: var(--hero-text-muted);
}

.hero-card h2 {
  margin-top: 8px;
  font-size: var(--text-xl);
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.025em;
  color: var(--hero-text);
  text-wrap: balance;
}

.hero-card__top p {
  margin-top: 5px;
  font-size: var(--text-sm);
  color: var(--hero-text-muted);
}

.hero-card__tags {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.hero-card__score {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 24px;
  flex-wrap: wrap;
  position: relative;
  z-index: 1;
}

.score-display {
  flex: none;
  min-width: 140px;
}

.score-display__label {
  font-size: var(--text-xs);
  font-weight: 500;
  letter-spacing: 0.02em;
  color: var(--hero-text-muted);
}

.score-display__value {
  margin-top: 4px;
  font-family: var(--font-sans);
  font-size: 42px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.045em;
  color: var(--hero-text);
  font-variant-numeric: tabular-nums;
}

.score-display__value small {
  margin-left: 6px;
  font-size: var(--text-sm);
  font-weight: 500;
  letter-spacing: 0;
  color: var(--hero-text-muted);
}

.score-display__grade {
  display: inline-flex;
  margin-top: 10px;
  padding: 3px 10px;
  border: 1px solid var(--hero-border);
  border-radius: var(--radius-pill);
  background: var(--hero-chip-bg);
  color: var(--hero-text);
  font-size: var(--text-xs);
  font-weight: 500;
  line-height: 1.5;
}

/* 紧凑等级定位：当前等级 + 距下一等级差距 + 等级带位置；文字承担语义，色带仅作辅助。 */
.hero-card__level {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid var(--hero-border);
  border-radius: var(--radius-lg);
  background: var(--hero-panel-bg);
  backdrop-filter: blur(8px);
}

.hero-card__level-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.hero-card__level-heading {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.hero-card__level-title {
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--hero-text);
}

.hero-card__level-score {
  font-size: var(--text-2xs);
  color: var(--hero-text-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.hero-card__level-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.hero-card__level-text {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 10px;
  min-width: 0;
}

.hero-card__level-text strong {
  font-size: var(--text-lg);
  font-weight: 600;
  line-height: 1.25;
  color: var(--hero-text);
}

.hero-card__level-text span {
  font-size: var(--text-xs);
  line-height: 1.5;
  color: var(--hero-text-muted);
  overflow-wrap: anywhere;
}

.hero-card__level-track {
  position: relative;
  display: flex;
  align-items: stretch;
  gap: 2px;
  height: 8px;
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.14);
}

.hero-card__level-seg {
  min-width: 0;
  border-radius: var(--radius-pill);
}

.hero-card__level-seg--tone-0 {
  background: rgba(244, 250, 248, 0.28);
}

.hero-card__level-seg--tone-1 {
  background: rgba(244, 250, 248, 0.45);
}

.hero-card__level-seg--tone-2 {
  background: rgba(196, 234, 221, 0.64);
}

.hero-card__level-seg--tone-3 {
  background: var(--hero-action-bg);
}

.hero-card__level-marker {
  position: absolute;
  top: 50%;
  width: 10px;
  height: 10px;
  border: 2px solid var(--hero-action-text);
  border-radius: 50%;
  background: var(--hero-text);
  box-shadow: 0 0 0 2px rgba(11, 71, 62, 0.55);
  transform: translate(-50%, -50%);
  pointer-events: none;
}

.hero-card__meta {
  flex: 1;
  min-width: 220px;
  display: grid;
  grid-template-columns: repeat(2, minmax(112px, 1fr));
  gap: 12px 18px;
  padding: 14px 16px;
  border: 1px solid var(--hero-border);
  border-radius: var(--radius-lg);
  background: var(--hero-panel-bg);
  backdrop-filter: blur(8px);
}

.hero-card__meta div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.hero-card__meta span {
  font-size: var(--text-2xs);
  color: var(--hero-text-muted);
}

.hero-card__meta strong {
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--hero-text);
  line-height: 1.45;
}

.hero-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  margin-top: auto;
  padding-top: 16px;
  border-top: 1px solid var(--hero-border);
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--hero-text-muted);
  position: relative;
  z-index: 1;
}

.hero-card__actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-left: auto;
}

.ghost-btn {
  border: 1px solid var(--hero-border);
  background: transparent;
  color: var(--hero-text);
  padding: 7px 13px;
  border-radius: var(--radius-md);
  font-size: var(--text-xs);
  font-weight: 500;
  line-height: 1.4;
  cursor: pointer;
  transition: background-color var(--motion-fast), border-color var(--motion-fast), color var(--motion-fast);
}

.ghost-btn:hover {
  background: var(--hero-chip-bg);
  border-color: var(--hero-text-muted);
}

.ghost-btn--accent {
  background: var(--hero-action-bg);
  border-color: var(--hero-action-bg);
  color: var(--hero-action-text);
}

.ghost-btn--accent:hover {
  background: var(--hero-chip-bg);
  border-color: var(--hero-border);
  color: var(--hero-text);
}

.chart-card {
  padding: 22px 22px 16px;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.chart-card .section-head {
  margin-bottom: 10px;
}

.chart-card .section-head h3 {
  font-size: var(--text-base);
  letter-spacing: -0.01em;
}

/* 图表区撑满卡片剩余高度，把「查看详情 / 查看数据表」操作行沉到页脚上方，避免按钮下方大片留白 */
.chart-card :deep(.echart) {
  flex: 1 1 auto;
  padding-bottom: 8px;
}

.chart-card :deep(.echart--collapsible) {
  grid-template-rows: auto 1fr;
  align-items: end;
}

.chart-card__foot {
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid var(--color-border-light);
  display: flex;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: var(--text-2xs);
  line-height: 1.55;
  color: var(--color-text-tertiary);
}

.chart-card__foot span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.block {
  display: flex;
  flex-direction: column;
  gap: 14px;
  scroll-margin-top: 88px;
}

.detail-tabs :deep(.el-tabs__header) {
  margin-bottom: 12px;
}

.detail-tabs :deep(.el-tab-pane) {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

/* 首页页签内压缩单项拆解行距（仅作用于本页，不影响历史页与教师端） */
.detail-tabs :deep(.score-row) {
  padding-top: 10px;
  padding-bottom: 10px;
}

.detail-tabs :deep(.summary__formula),
.detail-tabs :deep(.summary__total) {
  padding-top: 12px;
  padding-bottom: 12px;
}

.block__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.block__head h2 {
  margin-top: 6px;
  font-size: var(--text-md);
  font-weight: 600;
}

.block__head p {
  margin-top: 6px;
  max-width: 760px;
  font-size: var(--text-sm);
  line-height: 1.7;
  color: var(--color-text-tertiary);
}

.eyebrow__line {
  width: 16px;
  height: 2px;
  background: var(--color-border-strong);
  border-radius: 0;
}

.welcome-empty {
  display: flex;
  align-items: center;
  gap: 28px;
  padding: 30px 34px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
}

.welcome-empty__art {
  flex: none;
  width: 220px;
}

.welcome-empty__art svg {
  width: 100%;
  display: block;
}

.welcome-empty__text h2 {
  margin-top: 6px;
  font-size: var(--text-md);
  font-weight: 600;
}

.welcome-empty__text p {
  margin-top: 8px;
  max-width: 620px;
  font-size: var(--text-sm);
  line-height: 1.85;
  color: var(--color-text-tertiary);
}

.batch-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: 16px;
}

.batch-card {
  padding: 14px 16px 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.batch-card__top {
  display: flex;
  justify-content: space-between;
  gap: 14px;
}

.batch-card__badges {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}

.batch-card__title h3 {
  font-size: var(--text-base);
  font-weight: 600;
}

.batch-card__title p {
  margin-top: 3px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.batch-card__score {
  flex: none;
  text-align: right;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.batch-card__score span {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.batch-card__score strong {
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--color-primary);
  line-height: 1.2;
}

.batch-card__score .batch-card__pending {
  font-size: var(--text-base);
  color: var(--color-text-tertiary);
  padding-top: 4px;
}

.batch-card__meta {
  display: grid;
  grid-template-columns: 1.25fr 1fr;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
}

.batch-card__meta div {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
}

.batch-card__meta span:first-child {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.batch-card__meta strong {
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1.5;
}

.batch-card__reason {
  padding: 10px 12px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border-left: 2px solid var(--color-primary);
}

.batch-card__reason span {
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--color-text-tertiary);
}

.batch-card__reason p {
  margin-top: 2px;
  font-size: var(--text-xs);
  line-height: 1.65;
  color: var(--color-text-secondary);
}

.batch-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 32px;
  padding-top: 8px;
  border-top: 1px solid var(--color-border);
}

.batch-card__hint {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.5;
}

.batch-card__hint--ok {
  color: var(--color-success);
  font-weight: 500;
}

.dialog-batch {
  display: flex;
  flex-direction: column;
  padding: 10px 12px;
  margin-bottom: 12px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
}

.dialog-batch strong {
  font-size: var(--text-sm);
}

.dialog-batch span {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.dialog-error {
  margin-bottom: 12px;
  padding: 9px 12px;
  border-radius: var(--radius-xl);
  background: var(--color-danger-soft);
  border: 1px solid var(--color-danger-border);
  color: var(--color-danger);
  font-size: var(--text-sm);
}

@media (max-width: 1020px) {
  .hero-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 700px) {
  .hero-card {
    padding: 20px 18px 16px;
  }
  .hero-card__score {
    align-items: flex-start;
  }
  .score-display__value {
    font-size: 38px;
  }
  .welcome-empty {
    flex-direction: column;
    text-align: center;
    padding: 24px 18px;
  }
  .welcome-empty__art {
    width: 180px;
  }
  .batch-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
.welcome-empty__art .empty-art__panel {
  fill: var(--color-bg-muted);
  stroke: var(--color-border-strong);
  stroke-width: 1;
}

.welcome-empty__art .empty-art__accent {
  fill: var(--color-primary-soft);
}

.welcome-empty__art .empty-art__line {
  fill: var(--color-border);
}

.welcome-empty__art .empty-art__trend {
  fill: none;
  stroke: var(--color-primary);
  stroke-width: 3;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.welcome-empty__art .empty-art__dot {
  fill: var(--color-primary);
}

.growth-entry {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  flex-wrap: wrap;
  padding: 16px 20px;
  border-left: 3px solid var(--color-primary);
}

.growth-entry__main {
  flex: 1;
  min-width: 260px;
}

.growth-entry__main h2 {
  margin-top: 6px;
  font-size: var(--text-md);
  font-weight: 600;
}

.growth-entry__main p {
  margin-top: 6px;
  font-size: var(--text-sm);
  line-height: 1.7;
  color: var(--color-text-tertiary);
}

.growth-entry__actions {
  flex: none;
}
/* 本期待办与直达（S-01） */
.todo-block .block__head {
  align-items: center;
}

.todo-hint {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--color-warning-soft);
  color: var(--color-warning);
  font-size: var(--text-xs);
  font-weight: 500;
}

.todo-empty {
  margin: 0 0 4px;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: 1.6;
}

.todo-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.todo-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
  padding: 14px 16px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg, 12px);
  background: var(--color-bg-surface);
  color: var(--color-text-primary);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.18s ease, box-shadow 0.18s ease, transform 0.18s ease;
}

.todo-card:hover,
.todo-card:focus-visible {
  border-color: var(--color-primary);
  box-shadow: var(--shadow-card);
  transform: translateY(-1px);
}

.todo-card:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.todo-card__title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: 1.45;
}

.todo-card__badge {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--color-warning-soft);
  color: var(--color-warning);
  font-size: 12px;
  font-weight: 500;
}

.todo-card__desc {
  flex: 1;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.todo-card__go {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--color-primary);
  font-size: var(--text-xs);
  font-weight: 500;
}

@media (max-width: 1100px) {
  .todo-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .todo-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .todo-card {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .todo-card {
    transition: none;
  }

  .todo-card:hover,
  .todo-card:focus-visible {
    transform: none;
  }
}
</style>