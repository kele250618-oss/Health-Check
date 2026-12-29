<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  ArrowLeft,
  CircleCheck,
  Clock,
  Delete,
  DocumentChecked,
  EditPen,
  RefreshRight,
  Warning,
} from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import DemoBadge from '@/components/DemoBadge.vue'
import ScoreBreakdown from '@/components/ScoreBreakdown.vue'
import ReportPanel from '@/components/ReportPanel.vue'
import {
  createRevision,
  createTestReport,
  deleteDraft,
  getBatch,
  getReport,
  getTest,
  publishTest,
  reviewTest,
  scoreTest,
  updateTestResults,
} from '@/api/teacher'
import { ApiError } from '@/api/http'
import type {
  BatchDetail,
  ReportResponse,
  TestDetailResponse,
  TestRevisionSummary,
} from '@/api/types'
import {
  STATUS_LABELS,
  fieldErrorMap,
  firstFieldError,
  formatDateTime,
  formatRaw,
  formatScore,
} from '@/utils/format'
import { useUnsavedChanges } from '@/composables/useUnsavedChanges'

const route = useRoute()
const router = useRouter()
const testId = computed(() => Number(route.params.id))

const loading = ref(true)
const loadError = ref('')
const detail = ref<TestDetailResponse | null>(null)
const batch = ref<BatchDetail | null>(null)
const actionError = ref('')
const actionLoading = ref<'score' | 'review' | 'publish' | 'revise' | 'delete' | 'raw' | 'report' | null>(null)

let alive = true
let pollEpoch = 0

// 国标按“年级 + 性别”分组（如 UG1_M），必测项目随分组变化；旧规则集只有班级分组时回退 requiredItems
const batchItems = computed(() => {
  const b = batch.value
  if (!b) return []
  const groupCode = detail.value?.groupCode
  const groupItems = groupCode ? b.groupRequiredItems?.[groupCode] : undefined
  return groupItems && groupItems.length ? groupItems : b.requiredItems || []
})
const baseItems = computed(() => batchItems.value.filter((item) => !item.derived))
const itemNameMap = computed(() => {
  const map: Record<string, string> = {}
  batch.value?.requiredItems.forEach((item) => {
    map[item.code] = item.name
  })
  Object.values(batch.value?.groupRequiredItems || {}).forEach((list) => {
    list.forEach((item) => {
      map[item.code] = item.name
    })
  })
  detail.value?.results.forEach((item) => {
    map[item.itemCode] = item.itemName
  })
  return map
})

const missingNames = computed(() => (detail.value?.missingItems || []).map((code) => itemNameMap.value[code] || code))

const flowSteps = [
  { key: 'DRAFT', label: '草稿', hint: '录入原始值' },
  { key: 'SCORED', label: '已评分', hint: '生成并预览报告' },
  { key: 'REVIEWED', label: '已复核', hint: '等待发布' },
  { key: 'PUBLISHED', label: '已发布', hint: '学生可见' },
]

const flowIndex = computed(() => {
  if (!detail.value) return 0
  if (detail.value.status === 'ARCHIVED') return 4
  return flowSteps.findIndex((s) => s.key === detail.value!.status)
})

const currentPublishedRevision = computed<TestRevisionSummary | null>(
  () => detail.value?.revisions.find((r) => r.isCurrent && r.status === 'PUBLISHED') || null,
)
const baseRevision = computed<TestRevisionSummary | null>(
  () => detail.value?.revisions.find((r) => r.id === detail.value?.baseTestId) || null,
)
const isRevisionDraft = computed(
  () => !!detail.value && detail.value.status === 'DRAFT' && detail.value.baseTestId !== null,
)

const canEditRaw = computed(
  () => !!detail.value && ['DRAFT', 'SCORED'].includes(detail.value.status),
)
const editableStatus = computed(() => ['DRAFT', 'SCORED'].includes(detail.value?.status || ''))

const reportFinished = computed(() => {
  const r = detail.value?.report
  return !!r && ['COMPLETED', 'FALLBACK'].includes(r.status)
})
const reportPending = computed(() => detail.value?.report?.status === 'PENDING')

const reportGenerating = ref(false)

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function pollReport(reportId: number, epoch: number) {
  try {
    for (let i = 0; i < 45; i++) {
      if (!alive || epoch !== pollEpoch) return
      const report: ReportResponse = await getReport(reportId)
      if (!alive || epoch !== pollEpoch) return
      if (report.status !== 'PENDING') {
        const wasFallback = report.status === 'FALLBACK'
        await refreshDetail(false, epoch)
        if (alive && epoch === pollEpoch) {
          ElMessage.success(wasFallback ? '模型未返回可用结果，已回退固定模板报告，请预览' : '模型报告已生成并通过校验，请预览')
        }
        return
      }
      await sleep(600)
    }
    if (alive && epoch === pollEpoch) {
      actionError.value = '报告生成等待超时，请点击“刷新”查看最新状态或重新生成。'
    }
  } catch (error) {
    if (alive && epoch === pollEpoch) {
      actionError.value = error instanceof ApiError ? error.message : '查询报告状态失败'
    }
  } finally {
    if (alive && epoch === pollEpoch) {
      reportGenerating.value = false
      if (actionLoading.value === 'report') actionLoading.value = null
    }
  }
}

async function refreshDetail(syncEdits = false, epoch?: number) {
  const currentEpoch = epoch ?? pollEpoch
  try {
    const fresh = await getTest(testId.value)
    if (!alive || currentEpoch !== pollEpoch) return
    detail.value = fresh
    if (syncEdits) fillEditValues()
  } catch (error) {
    if (alive && currentEpoch === pollEpoch) {
      actionError.value = error instanceof ApiError ? error.message : '刷新成绩详情失败'
    }
  }
}

async function loadAll() {
  const epoch = ++pollEpoch
  loading.value = true
  loadError.value = ''
  actionError.value = ''
  reportGenerating.value = false
  try {
    const d = await getTest(testId.value)
    if (!alive || epoch !== pollEpoch) return
    const b = await getBatch(d.batchId)
    if (!alive || epoch !== pollEpoch) return
    detail.value = d
    batch.value = b
    fillEditValues()
    if (d.report?.status === 'PENDING') {
      reportGenerating.value = true
      pollReport(d.report.id, epoch)
    }
  } catch (error) {
    if (error instanceof ApiError) {
      loadError.value = error.message
    } else {
      loadError.value = '成绩详情加载失败，请稍后重试'
    }
  } finally {
    if (alive && epoch === pollEpoch) loading.value = false
  }
}

// ==================== 原始值修改 ====================
const editValues = reactive<Record<string, string>>({})
const editErrors = ref<Record<string, string>>({})
const editError = ref('')
const savedEditValues = ref<Record<string, string>>({})

function fillEditValues() {
  for (const key of Object.keys(editValues)) delete editValues[key]
  for (const item of baseItems.value) {
    const saved = detail.value?.results.find((r) => r.itemCode === item.code && !r.derived)
    editValues[item.code] = saved ? formatRaw(saved.value) : ''
  }
  savedEditValues.value = { ...editValues }
  editErrors.value = {}
  editError.value = ''
}

function clearEditField(code: string) {
  if (editErrors.value[code]) {
    const next = { ...editErrors.value }
    delete next[code]
    editErrors.value = next
  }
}

async function saveRawEdits() {
  if (!detail.value || actionLoading.value) return
  if (!detail.value.canEdit) return
  editError.value = ''
  const localErrors: Record<string, string> = {}
  const payload: { itemCode: string; value: number; unit: string }[] = []
  for (const item of baseItems.value) {
    const raw = (editValues[item.code] ?? '').trim()
    if (!raw) continue
    const allowNegative = !!item.allowNonPositive
    const pattern = allowNegative ? /^-?\d+(\.\d{1,2})?$/ : /^\d+(\.\d{1,2})?$/
    if (!pattern.test(raw) || (!allowNegative && Number(raw) <= 0)) {
      localErrors[item.code] = allowNegative
        ? '请输入数字（可为 0 或负数），最多保留两位小数'
        : '请输入大于 0 的数字，最多保留两位小数'
      continue
    }
    payload.push({ itemCode: item.code, value: Number(raw), unit: item.unit })
  }
  if (Object.keys(localErrors).length) {
    editErrors.value = localErrors
    editError.value = '录入值格式不正确，请修正后重试'
    return
  }
  if (detail.value.status === 'SCORED') {
    try {
      await ElMessageBox.confirm(
        '修改已评分记录的录入值后，成绩将回到草稿状态，需要重新计算评分、重新生成报告并再次复核。是否继续？',
        '修改已评分记录',
        { confirmButtonText: '继续修改', cancelButtonText: '取消', type: 'warning' },
      )
    } catch {
      return
    }
  }
  actionLoading.value = 'raw'
  try {
    const updated = await updateTestResults(detail.value.id, payload)
    detail.value = updated
    fillEditValues()
    await refreshBatchQuietly()
    ElMessage.success(payload.length === 0 ? '已清空录入值，记录回到草稿' : '录入值已保存，记录回到草稿状态')
  } catch (error) {
    if (error instanceof ApiError) {
      editError.value = error.message
      editErrors.value = fieldErrorMap(error.fieldErrors)
    } else {
      editError.value = '保存录入值失败，请稍后重试'
    }
  } finally {
    actionLoading.value = null
  }
}

async function refreshBatchQuietly() {
  if (!detail.value) return
  try {
    batch.value = await getBatch(detail.value.batchId)
  } catch {
    // 批次统计刷新失败不影响当前详情
  }
}

// ==================== 评分 ====================
async function handleScore() {
  if (!detail.value || actionLoading.value) return
  actionError.value = ''
  actionLoading.value = 'score'
  try {
    const updated = await scoreTest(detail.value.id)
    detail.value = updated
    fillEditValues()
    await refreshBatchQuietly()
    ElMessage.success(`评分完成，总分 ${formatScore(updated.total)} 分`)
  } catch (error) {
    if (error instanceof ApiError) {
      actionError.value =
        error.message + (error.fieldErrors.length ? `（${error.fieldErrors.map((f) => f.message).join('；')}）` : '')
      if (error.code === 'MISSING_ITEMS') {
        await refreshDetail(true)
      } else if (error.code === 'VERSION_CONFLICT') {
        await refreshDetail(false)
      }
    } else {
      actionError.value = '计算评分失败，请稍后重试'
    }
  } finally {
    actionLoading.value = null
  }
}

// ==================== 报告 ====================
async function generateReport() {
  if (!detail.value || actionLoading.value === 'report') return
  const epoch = pollEpoch
  actionError.value = ''
  actionLoading.value = 'report'
  reportGenerating.value = true
  try {
    const task = await createTestReport(detail.value.id)
    await pollReport(task.reportId, epoch)
  } catch (error) {
    reportGenerating.value = false
    actionLoading.value = null
    actionError.value = error instanceof ApiError ? error.message : '创建报告任务失败，请稍后重试'
  }
}

// ==================== 复核 ====================
const reviewDialog = ref(false)
const reviewComment = ref('')
const reviewError = ref('')

// ---------- 未保存离开保护（T-02）：复核意见草稿或未保存的原始值修改 ----------
const editDraftDirty = computed(() =>
  Object.keys(savedEditValues.value).some((key) => (editValues[key] ?? '') !== savedEditValues.value[key]),
)
const hasUnsavedTestChanges = computed(
  () => editDraftDirty.value || (reviewDialog.value && reviewComment.value !== ''),
)
useUnsavedChanges({
  isDirty: () => hasUnsavedTestChanges.value,
  title: '有未保存的成绩修改',
  message: '当前录入或复核意见尚未保存，离开后修改将丢失。是否放弃修改并离开？',
})

function openReviewDialog() {
  reviewComment.value = ''
  reviewError.value = ''
  reviewDialog.value = true
}

async function submitReview() {
  if (!detail.value || actionLoading.value === 'review') return
  reviewError.value = ''
  actionLoading.value = 'review'
  try {
    const updated = await reviewTest(detail.value.id, detail.value.lockVersion, reviewComment.value.trim() || undefined)
    detail.value = updated
    fillEditValues()
    reviewDialog.value = false
    await refreshBatchQuietly()
    ElMessage.success('复核通过，成绩进入待发布状态')
  } catch (error) {
    if (error instanceof ApiError) {
      reviewError.value = error.message
      if (error.status === 409) {
        await refreshDetail(false)
      }
    } else {
      reviewError.value = '复核失败，请稍后重试'
    }
  } finally {
    actionLoading.value = null
  }
}

// ==================== 发布 ====================
async function handlePublish() {
  if (!detail.value || actionLoading.value) return
  const hasOld = !!currentPublishedRevision.value
  try {
    await ElMessageBox.confirm(
      hasOld
        ? `发布修订 ${detail.value.revision} 后，学生将立即看到新成绩，当前发布版本（修订 ${currentPublishedRevision.value?.revision}）会被归档并保留追溯。是否继续？`
        : '发布后学生端立即可见本次成绩与已复核报告；发布事务会校验版本号，避免并发覆盖。是否继续？',
      '发布成绩',
      { confirmButtonText: '确认发布', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  actionError.value = ''
  actionLoading.value = 'publish'
  try {
    const updated = await publishTest(detail.value.id, detail.value.lockVersion)
    detail.value = updated
    fillEditValues()
    await refreshBatchQuietly()
    ElMessage.success('成绩已发布，学生端现在可见')
  } catch (error) {
    if (error instanceof ApiError) {
      actionError.value = error.message
      if (error.code === 'VERSION_CONFLICT' || error.status === 409) {
        await refreshDetail(false)
      }
    } else {
      actionError.value = '发布失败，请稍后重试'
    }
  } finally {
    actionLoading.value = null
  }
}

// ==================== 更正修订 ====================
const revisionDialog = ref(false)
const revisionReason = ref('')
const revisionError = ref('')
const revisionSubmitting = ref(false)

function openRevisionDialog() {
  revisionReason.value = ''
  revisionError.value = ''
  revisionDialog.value = true
}

async function submitRevision() {
  if (!detail.value || revisionSubmitting.value) return
  const reason = revisionReason.value.trim()
  if (!reason) {
    revisionError.value = '更正已发布成绩必须填写原因'
    return
  }
  if (reason.length > 500) {
    revisionError.value = '更正原因不能超过 500 个字符'
    return
  }
  revisionSubmitting.value = true
  revisionError.value = ''
  try {
    const created = await createRevision(detail.value.id, reason)
    revisionDialog.value = false
    ElMessage.success(`已创建修订 ${created.revision} 草稿，旧版仍为学生可见版本`)
    await router.push(`/teacher/tests/${created.id}`)
  } catch (error) {
    revisionError.value = error instanceof ApiError ? error.message : '创建修订失败，请稍后重试'
  } finally {
    revisionSubmitting.value = false
  }
}

// ==================== 删除草稿 / 导航 ====================
async function handleDeleteDraft() {
  if (!detail.value || actionLoading.value) return
  try {
    await ElMessageBox.confirm(
      '删除后该草稿及其录入明细将不可恢复，不会产生修订记录。是否删除？',
      '删除草稿',
      { confirmButtonText: '删除草稿', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  actionLoading.value = 'delete'
  actionError.value = ''
  try {
    await deleteDraft(detail.value.id)
    ElMessage.success('草稿已删除')
    await router.replace(`/teacher/batches/${detail.value.batchId}`)
  } catch (error) {
    actionError.value = error instanceof ApiError ? error.message : '删除草稿失败'
  } finally {
    actionLoading.value = null
  }
}

function goRevision(id: number) {
  router.push(`/teacher/tests/${id}`)
}

// 返回所属批次仅使用内部路径与当前成绩上下文中的 batchId，来源页签只接受白名单值，不接受任意外部 URL。
const BATCH_RETURN_TABS = ['roster', 'entry', 'import', 'exemptions', 'appeals'] as const

function batchReturnLocation(): string | { path: string; query: { tab: string } } {
  const batchId = detail.value?.batchId
  if (!batchId) return '/teacher'
  const raw = route.query.fromTab
  const tab = typeof raw === 'string' && (BATCH_RETURN_TABS as readonly string[]).includes(raw) ? raw : ''
  return tab ? { path: `/teacher/batches/${batchId}`, query: { tab } } : `/teacher/batches/${batchId}`
}

function goBatch() {
  void router.push(batchReturnLocation())
}

watch(
  () => route.params.id,
  () => {
    if (route.name === 'teacher-test') loadAll()
  },
)

onMounted(loadAll)
onBeforeUnmount(() => {
  alive = false
  pollEpoch++
})
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="教师端 · 评分与复核"
      :title="detail ? `${detail.studentName} · 修订 ${detail.revision}` : '成绩详情'"
      :description="detail && batch ? `${detail.batchName} · ${detail.className} · ${detail.ruleSetCode} v${detail.ruleSetVersion} · 分组 ${detail.groupCode}` : '查看计算过程、生成报告预览并完成复核与发布。'"
    >
      <template #actions>
        <el-button plain :icon="ArrowLeft" @click="goBatch">返回批次工作台</el-button>
        <el-button plain :icon="RefreshRight" :loading="loading" @click="loadAll">刷新</el-button>
      </template>
    </PageHeader>

    <StatePanel v-if="loading" type="loading" title="正在读取成绩详情与评分过程" />
    <StatePanel v-else-if="loadError" type="error" title="成绩记录无法访问" :description="loadError" @retry="loadAll">
      <el-button plain @click="router.push('/teacher')">返回教学工作台</el-button>
    </StatePanel>

    <template v-else-if="detail && batch">
      <!-- 顶部概览 -->
      <section class="hero hc-card">
        <div class="hero__student">
          <span class="hero__avatar">{{ detail.studentName.slice(0, 1) }}</span>
          <div>
            <div class="hero__tags">
              <StatusTag :status="detail.status" />
              <StatusTag :status="detail.attemptType" />
              <DemoBadge v-if="detail.isDemo" />
              <span v-if="detail.isCurrent && detail.status === 'PUBLISHED'" class="hero__current">当前发布版</span>
            </div>
            <h2>{{ detail.studentName }} <small class="mono">{{ detail.studentLogin }}</small></h2>
            <p>{{ detail.batchName }} · {{ detail.className }} · 数据版本 v{{ detail.lockVersion }}</p>
          </div>
        </div>

        <div class="hero__score">
          <span>当前总分</span>
          <div class="hero__score-value num">
            <template v-if="detail.total !== null">{{ formatScore(detail.total) }}<small>分</small></template>
            <template v-else>—<small>待补全</small></template>
          </div>
          <div class="hero__score-meta">
            <span v-if="detail.grade">等级 {{ detail.grade }}</span>
            <span v-else-if="detail.isDemo">模拟数据 · 非正式标准</span>
            <span v-if="detail.total !== null && detail.breakdown.bonusPoints > 0">加分 +{{ formatScore(detail.breakdown.bonusPoints) }}</span>
          </div>
        </div>

        <div class="flow">
          <div
            v-for="(step, index) in flowSteps"
            :key="step.key"
            class="flow__step"
            :class="{
              'flow__step--done': index < flowIndex,
              'flow__step--active': index === flowIndex && detail.status !== 'ARCHIVED',
              'flow__step--archived': detail.status === 'ARCHIVED',
            }"
          >
            <span class="flow__dot">
              <el-icon v-if="index < flowIndex"><CircleCheck /></el-icon>
              <template v-else>{{ index + 1 }}</template>
            </span>
            <div>
              <strong>{{ step.label }}</strong>
              <small>{{ step.hint }}</small>
            </div>
          </div>
          <div v-if="detail.status === 'ARCHIVED'" class="flow__archived-note">
            当前版本已归档，仅作追溯；学生端只展示当前发布版。
          </div>
        </div>

        <div v-if="isRevisionDraft" class="revision-banner">
          <el-icon><EditPen /></el-icon>
          <div>
            <strong>这是针对已发布成绩的更正修订草稿</strong>
            <span v-if="baseRevision">基准版本为修订 {{ baseRevision.revision }}。在新修订完成评分、复核并发布前，学生仍看到旧版成绩，旧报告只绑定旧版。</span>
            <span v-else>新修订发布前，学生仍看到旧的当前发布版本。</span>
          </div>
          <el-button v-if="baseRevision" text type="primary" @click="goRevision(baseRevision.id)">查看旧版</el-button>
        </div>
      </section>

      <div class="review-grid">
        <div class="review-main">
          <!-- 评分过程 -->
          <section class="hc-card hc-card--padded">
            <div class="section-head">
              <div>
                <div class="eyebrow"><span class="eyebrow__line"></span>评分过程</div>
                <h2>单项得分、区间与加权贡献分</h2>
              </div>
              <div class="section-head__side">
                <PageHelpTip
                  label="评分说明"
                  content="评分由后端使用批次锁定的规则版本计算，所有分值、命中规则编号与贡献分均持久化保存。"
                />
                <el-button
                  v-if="detail.status === 'DRAFT'"
                  type="primary"
                  :loading="actionLoading === 'score'"
                  :disabled="detail.missingItems.length > 0 || !!actionLoading"
                  @click="handleScore"
                >
                  计算评分
                </el-button>
              </div>
            </div>

            <div v-if="detail.status === 'DRAFT' && detail.missingItems.length > 0" class="missing-banner">
              <el-icon><Warning /></el-icon>
              <div>
                <strong>缺少必测项目：{{ missingNames.join('、') }}</strong>
                <span>总分保持为空，无法复核或发布；请在下方补全录入值后保存并计算评分。</span>
              </div>
            </div>

            <ScoreBreakdown
              :results="detail.results"
              :breakdown="detail.breakdown"
              :missing-items="detail.missingItems"
              :item-names="itemNameMap"
            />
          </section>

          <!-- 修改录入值 -->
          <section v-if="canEditRaw" class="hc-card hc-card--padded">
            <div class="section-head">
              <div>
                <div class="eyebrow"><span class="eyebrow__line"></span>原始值</div>
                <h2>{{ detail.status === 'SCORED' ? '修改录入值并重新评分' : '补充或修改录入值' }}</h2>
                <p v-if="!detail.canEdit">批次已关闭，未发布的常规草稿不可再修改录入值；可改由补测流程处理。</p>
              </div>
              <div class="section-head__side">
                <PageHelpTip
                  label="录入说明"
                  content="单位固定为项目字典计量单位，禁止自动换算；修改已评分记录会回到草稿并作废旧报告。"
                />
                <el-button
                  v-if="detail.canEdit"
                  plain
                  size="small"
                  :disabled="!!actionLoading"
                  @click="fillEditValues"
                >
                  恢复为已保存值
                </el-button>
              </div>
            </div>

            <div v-if="!detail.canEdit" class="locked-banner">
              <el-icon><Warning /></el-icon>
              <span>当前草稿属于已关闭批次的常规体测，只能进行计算评分/查看；如需补录，请返回批次工作台使用“补测”。</span>
            </div>

            <template v-else>
              <div class="raw-grid">
                <div
                  v-for="item in baseItems"
                  :key="item.code"
                  class="raw-item"
                  :class="{ 'raw-item--invalid': editErrors[item.code] || editErrors[`${item.code}.unit`] }"
                >
                  <div class="raw-item__head">
                    <div>
                      <strong>{{ item.name }}</strong>
                      <code class="mono">{{ item.code }}</code>
                    </div>
                    <span>单位 {{ item.unit }}</span>
                  </div>
                  <el-input
                    v-model="editValues[item.code]"
                    size="large"
                    inputmode="decimal"
                    :placeholder="item.allowNonPositive ? '留空表示缺项（可为 0 或负数）' : '留空表示缺项'"
                    @input="clearEditField(item.code)"
                  >
                    <template #append>{{ item.unit }}</template>
                  </el-input>
                  <small v-if="editErrors[item.code] || editErrors[`${item.code}.unit`]" class="raw-item__error">
                    {{ editErrors[item.code] || editErrors[`${item.code}.unit`] }}
                  </small>
                </div>
              </div>

              <div v-if="editError" class="form-error" role="alert">
                <strong>{{ editError }}</strong>
                <ul v-if="Object.keys(editErrors).length > 1">
                  <li v-for="(msg, field) in editErrors" :key="field">{{ msg }}</li>
                </ul>
              </div>

              <div class="raw-actions">
                <el-button
                  type="primary"
                  :loading="actionLoading === 'raw'"
                  :disabled="!!actionLoading"
                  @click="saveRawEdits"
                >
                  {{ detail.status === 'SCORED' ? '保存修改并回到草稿' : '保存录入值' }}
                </el-button>
              </div>
            </template>
          </section>

          <!-- 报告预览 -->
          <div class="report-section">
            <div class="section-head report-section__head">
              <div>
                <div class="eyebrow"><span class="eyebrow__line"></span>报告预览</div>
                <h2>报告只绑定当前修订版本</h2>
              </div>
              <div class="section-head__side">
                <PageHelpTip
                  label="报告说明"
                  content="报告生成状态独立管理；模型超时、非 JSON 或引用错误时自动回退固定模板，不影响成绩发布。"
                />
                <el-button
                  v-if="detail.status === 'SCORED' && !reportGenerating"
                  :type="reportFinished ? 'default' : 'primary'"
                  :plain="reportFinished"
                  :loading="actionLoading === 'report'"
                  :disabled="!!actionLoading"
                  @click="generateReport"
                >
                  {{ reportFinished ? '重新生成报告' : '生成解释报告' }}
                </el-button>
                <span v-else-if="reportGenerating" class="generating-chip">报告生成中…</span>
              </div>
            </div>

            <div v-if="actionError && !reviewDialog && !revisionDialog" class="form-error" role="alert">
              <strong>{{ actionError }}</strong>
            </div>

            <ReportPanel
              :report="detail.report"
              :loading="reportGenerating"
              :show-technical="true"
              :demo="detail.isDemo"
              :empty-title="detail.status === 'DRAFT' ? '请先完成评分' : '尚未生成解释报告'"
              :empty-description="detail.status === 'DRAFT' ? '计算评分并得到总分后，才能依据冻结的评分事实生成解读报告。' : '点击右侧按钮生成报告；模型默认关闭外部调用时会直接回退固定模板，仍可预览并继续复核。'"
            >
              <template #empty-action>
                <el-button
                  v-if="detail.status === 'SCORED'"
                  type="primary"
                  :loading="reportGenerating || actionLoading === 'report'"
                  @click="generateReport"
                >
                  生成解释报告
                </el-button>
              </template>
            </ReportPanel>
          </div>
        </div>

        <aside class="review-side">
          <!-- 流程操作 -->
          <section class="hc-card side-card">
            <div class="section-head">
              <div>
                <h3>流程操作</h3>
              </div>
              <div class="section-head__side">
                <PageHelpTip
                  label="流程说明"
                  content="状态与版本校验在事务中完成，冲突返回 409。"
                />
              </div>
            </div>

            <div v-if="actionError && !reviewDialog && !revisionDialog" class="side-error" role="alert">{{ actionError }}</div>

            <template v-if="detail.status === 'DRAFT'">
              <div class="side-note">
                <template v-if="detail.missingItems.length > 0">
                  还缺 <strong>{{ missingNames.join('、') }}</strong>，补全并保存后才能计算评分。
                </template>
                <template v-else>录入值已完整，可计算评分；评分仅按批次锁定规则版本计算。</template>
              </div>
              <el-button
                class="side-btn"
                type="primary"
                size="large"
                :loading="actionLoading === 'score'"
                :disabled="detail.missingItems.length > 0 || !!actionLoading"
                @click="handleScore"
              >
                计算评分
              </el-button>
              <el-button class="side-btn" plain :icon="Delete" :loading="actionLoading === 'delete'" :disabled="!!actionLoading" @click="handleDeleteDraft">
                删除草稿
              </el-button>
            </template>

            <template v-else-if="detail.status === 'SCORED'">
              <div class="side-note" :class="{ 'side-note--ok': reportFinished }">
                <template v-if="!reportFinished">
                  请先生成并阅读左侧报告预览。报告未完成前不能复核；系统只在教师复核后才允许学生查看。
                </template>
                <template v-else>
                  报告已生成并完成事实与白名单校验。确认预览无误后，可复核通过并锁定当前成绩。
                </template>
              </div>
              <el-button
                class="side-btn"
                type="primary"
                size="large"
                :disabled="!reportFinished || !!actionLoading || reportGenerating"
                @click="openReviewDialog"
              >
                确认复核通过
              </el-button>
              <p v-if="!reportFinished" class="side-hint">复核按钮将在报告生成完成后启用。</p>
            </template>

            <template v-else-if="detail.status === 'REVIEWED'">
              <div class="side-note side-note--ok">
                已由 {{ detail.reviewedByName || '教师' }} 于 {{ formatDateTime(detail.reviewedAt) }} 复核通过。发布后学生立即可见；若存在旧版，将同时归档旧版并写入审计。
              </div>
              <el-button
                class="side-btn"
                type="primary"
                size="large"
                :loading="actionLoading === 'publish'"
                :disabled="!!actionLoading"
                @click="handlePublish"
              >
                发布成绩
              </el-button>
            </template>

            <template v-else-if="detail.status === 'PUBLISHED'">
              <div class="side-note side-note--ok">
                已于 {{ formatDateTime(detail.publishedAt) }} 由 {{ detail.publishedByName || '教师' }} 发布，当前学生端可见。
                如需更正，请填写原因并创建新修订；新修订发布前旧版仍保持可见。
              </div>
              <el-button class="side-btn" type="primary" size="large" :icon="EditPen" @click="openRevisionDialog">
                创建更正修订
              </el-button>
            </template>

            <template v-else-if="detail.status === 'ARCHIVED'">
              <div class="side-note">
                该版本已被新修订替代并归档，仅保留追溯；旧报告不会绑定到新成绩。
              </div>
              <el-button
                v-if="currentPublishedRevision"
                class="side-btn"
                type="primary"
                size="large"
                @click="goRevision(currentPublishedRevision.id)"
              >
                查看当前生效修订 {{ currentPublishedRevision.revision }}
              </el-button>
            </template>
          </section>

          <!-- 元信息 -->
          <section class="hc-card side-card">
            <div class="section-head">
              <div><h3>记录信息</h3></div>
            </div>
            <dl class="meta-list">
              <div><dt>记录编号</dt><dd class="mono">#{{ detail.id }}</dd></div>
              <div><dt>批次 / 班级</dt><dd>{{ detail.batchName }}<br /><span>{{ detail.className }}</span></dd></div>
              <div><dt>规则版本</dt><dd>{{ detail.ruleSetName }}<br /><span>{{ detail.ruleSetCode }} v{{ detail.ruleSetVersion }} · 分组 {{ detail.groupCode }}</span></dd></div>
              <div><dt>舍入方式</dt><dd>{{ detail.roundingMode === 'SUM_HALF_UP_1' ? '汇总后 HALF_UP 保留 1 位小数' : detail.roundingMode }}</dd></div>
              <div><dt>建档</dt><dd>{{ detail.createdByName || '—' }}<br /><span>{{ formatDateTime(detail.createdAt) }}</span></dd></div>
              <div><dt>评分时间</dt><dd>{{ formatDateTime(detail.scoredAt) }}</dd></div>
              <div v-if="detail.reviewedAt"><dt>复核</dt><dd>{{ detail.reviewedByName || '—' }}<br /><span>{{ formatDateTime(detail.reviewedAt) }}</span></dd></div>
              <div v-if="detail.reviewComment"><dt>复核意见</dt><dd>{{ detail.reviewComment }}</dd></div>
              <div v-if="detail.publishedAt"><dt>发布</dt><dd>{{ detail.publishedByName || '—' }}<br /><span>{{ formatDateTime(detail.publishedAt) }}</span></dd></div>
              <div v-if="detail.archivedAt"><dt>归档</dt><dd>{{ formatDateTime(detail.archivedAt) }}</dd></div>
              <div v-if="detail.exemptionStatus"><dt>免测状态</dt><dd><StatusTag :status="detail.exemptionStatus" /></dd></div>
            </dl>
          </section>

          <!-- 修订历史 -->
          <section class="hc-card side-card">
            <div class="section-head">
              <div>
                <h3>修订链</h3>
                <p>共 {{ detail.revisions.length }} 个版本。</p>
              </div>
              <div class="section-head__side">
                <PageHelpTip
                  label="修订说明"
                  content="保留每次修订的状态与时间。"
                />
              </div>
            </div>
            <ul class="revision-list">
              <li
                v-for="rev in detail.revisions"
                :key="rev.id"
                class="revision-item"
                :class="{ 'revision-item--active': rev.id === detail.id, 'revision-item--current': rev.isCurrent && rev.status === 'PUBLISHED' }"
              >
                <div class="revision-item__main">
                  <div class="revision-item__head">
                    <strong>修订 {{ rev.revision }}</strong>
                    <StatusTag :status="rev.status" />
                    <span v-if="rev.isCurrent && rev.status === 'PUBLISHED'" class="revision-item__current">当前发布</span>
                    <StatusTag v-if="rev.attemptType === 'MAKEUP'" status="MAKEUP" />
                  </div>
                  <span class="revision-item__meta">
                    总分 {{ rev.total !== null ? formatScore(rev.total) : '—' }} · 新建 {{ formatDateTime(rev.createdAt) }}
                    <template v-if="rev.publishedAt"> · 发布 {{ formatDateTime(rev.publishedAt) }}</template>
                  </span>
                </div>
                <el-button v-if="rev.id !== detail.id" text type="primary" size="small" @click="goRevision(rev.id)">查看</el-button>
                <span v-else class="revision-item__here">当前</span>
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </template>

    <!-- 复核对话框 -->
    <el-dialog v-model="reviewDialog" title="确认复核通过" width="min(520px, 94vw)" destroy-on-close>
      <div v-if="detail" class="dialog-summary">
        <strong>{{ detail.studentName }} · 修订 {{ detail.revision }}</strong>
        <span>总分 {{ formatScore(detail.total) }} 分 · 报告：{{ detail.report?.status === 'COMPLETED' ? '模型生成' : '固定模板' }}</span>
        <p>复核通过后成绩进入“已复核”，录入值锁定；发布前学生仍不可见。报告已在本页预览确认。</p>
      </div>
      <div v-if="reviewError" class="dialog-error" role="alert">{{ reviewError }}</div>
      <el-form label-position="right" label-width="96px">
        <el-form-item label="复核意见">
          <el-input v-model="reviewComment" type="textarea" :rows="3" maxlength="500" show-word-limit placeholder="例如：评分依据与报告预览核对无误。" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="reviewDialog = false">取消</el-button>
        <el-button type="primary" :loading="actionLoading === 'review'" @click="submitReview">确认复核通过</el-button>
      </template>
    </el-dialog>

    <!-- 更正修订对话框 -->
    <el-dialog v-model="revisionDialog" title="创建更正修订" width="min(540px, 94vw)" destroy-on-close>
      <div v-if="detail" class="dialog-summary">
        <strong>当前发布修订 {{ detail.revision }} 将保持不变</strong>
        <p>创建修订后会生成新的草稿并复制原始录入值；新修订完成评分、复核并发布前，学生仍看到旧版，旧报告不会被绑定到新成绩。</p>
      </div>
      <div v-if="revisionError" class="dialog-error" role="alert">{{ revisionError }}</div>
      <el-form label-position="right" label-width="96px">
        <el-form-item label="更正原因" required>
          <el-input v-model="revisionReason" type="textarea" :rows="3" maxlength="500" show-word-limit placeholder="例如：现场计时记录复核后更正，50 米跑由 8.0 秒改为 7.9 秒。" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="revisionDialog = false">取消</el-button>
        <el-button type="primary" :loading="revisionSubmitting" @click="submitRevision">创建修订草稿</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.eyebrow__line {
  width: 22px;
  height: 2px;
  background: var(--color-primary);
  border-radius: var(--radius-xl);
}

.hero {
  padding: 20px 24px;
  display: grid;
  grid-template-columns: minmax(260px, 1.35fr) auto minmax(320px, 1.5fr);
  gap: 20px 26px;
  align-items: center;
}

.hero__student {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.hero__avatar {
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: var(--radius-md);
  background: var(--color-primary);
  color: var(--color-bg-surface);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: var(--text-lg);
  font-weight: 600;
}

.hero__tags {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 5px;
}

.hero__current {
  font-size: var(--text-2xs);
  font-weight: 600;
  padding: 2px 8px;
  border-radius: var(--radius-xl);
  background: var(--color-primary);
  color: var(--color-bg-surface);
}

.hero__student h2 {
  font-size: var(--text-lg);
  font-weight: 600;
  letter-spacing: -0.015em;
  color: var(--color-text-primary);
}

.hero__student h2 small {
  margin-left: 4px;
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--color-text-tertiary);
}

.hero__student p {
  margin-top: 3px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.55;
}

.hero__score {
  padding: 0 20px;
  border-left: 1px solid var(--color-border);
  border-right: 1px solid var(--color-border);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-width: 150px;
}

.hero__score > span {
  font-size: var(--text-2xs);
  letter-spacing: 0.05em;
  color: var(--color-text-tertiary);
}

.hero__score-value {
  font-size: var(--text-2xl);
  font-weight: 600;
  line-height: 1.15;
  color: var(--color-primary);
}

.hero__score-value small {
  margin-left: 4px;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-tertiary);
  letter-spacing: 0;
}

.hero__score-meta {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  justify-content: center;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.flow {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  position: relative;
}

.flow__step {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 9px 8px;
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-border);
  background: var(--color-bg-muted);
  opacity: 0.75;
}

.flow__dot {
  flex: none;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--color-border-light);
  color: var(--color-text-tertiary);
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  font-weight: 600;
}

.flow__step div {
  display: flex;
  flex-direction: column;
  line-height: 1.35;
  min-width: 0;
}

.flow__step strong {
  font-size: var(--text-xs);
  color: var(--color-text-primary);
  white-space: nowrap;
}

.flow__step small {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  line-height: 1.4;
}

.flow__step--done {
  opacity: 1;
  border-color: var(--color-primary-border);
  background: var(--color-primary-soft);
}

.flow__step--done .flow__dot {
  background: var(--color-primary);
  color: var(--color-bg-surface);
}

.flow__step--active {
  opacity: 1;
  border-color: var(--color-border-strong);
  background: var(--color-bg-surface);
}

.flow__step--active .flow__dot {
  background: var(--color-primary);
  color: var(--color-bg-surface);
}

.flow__step--archived {
  opacity: 0.6;
}

.flow__archived-note {
  grid-column: 1 / -1;
  font-size: var(--text-2xs);
  color: var(--color-danger);
  background: var(--color-danger-soft);
  border: 1px solid var(--color-danger-border);
  border-radius: var(--radius-xl);
  padding: 6px 9px;
  line-height: 1.5;
}

.revision-banner {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 13px;
  border-radius: var(--radius-xl);
  background: var(--color-warning-soft);
  border: 1px solid var(--color-warning-border);
  color: var(--color-warning);
}

.revision-banner > .el-icon {
  flex: none;
  font-size: var(--text-md);
}

.revision-banner div {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}

.revision-banner strong {
  font-size: var(--text-xs);
}

.revision-banner span {
  font-size: var(--text-xs);
  line-height: 1.55;
}

.review-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.72fr) minmax(300px, 0.78fr);
  gap: 18px;
  align-items: start;
}

.review-main {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
}

.review-side {
  display: flex;
  flex-direction: column;
  gap: 16px;
  position: sticky;
  top: 86px;
}

.side-card {
  padding: 18px 18px 16px;
}

.side-btn {
  width: 100%;
  margin-bottom: 9px;
}

.side-note {
  padding: 11px 13px;
  margin-bottom: 13px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
  font-size: var(--text-xs);
  line-height: 1.7;
  color: var(--color-text-secondary);
}

.side-note strong {
  color: var(--color-warning);
}

.side-note--ok {
  background: var(--color-success-soft);
  border-color: var(--color-success-border);
  color: var(--color-success);
}

.side-note--ok strong {
  color: var(--color-success);
}

.side-hint {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  line-height: 1.5;
  text-align: center;
}

.side-error {
  padding: 9px 11px;
  margin-bottom: 11px;
  border-radius: var(--radius-xl);
  background: var(--color-danger-soft);
  border: 1px solid var(--color-danger-border);
  color: var(--color-danger);
  font-size: var(--text-xs);
  line-height: 1.6;
}

.missing-banner,
.locked-banner {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  margin-bottom: 14px;
  border-radius: var(--radius-xl);
  background: var(--color-danger-soft);
  border: 1px solid var(--color-danger-border);
  color: var(--color-danger);
  font-size: var(--text-xs);
  line-height: 1.6;
}

.locked-banner {
  background: var(--color-warning-soft);
  border-color: var(--color-warning-border);
  color: var(--color-warning);
  margin-bottom: 0;
}

.missing-banner .el-icon,
.locked-banner .el-icon {
  flex: none;
  margin-top: 2px;
  font-size: var(--text-md);
}

.missing-banner div {
  display: flex;
  flex-direction: column;
}

.missing-banner strong {
  font-size: var(--text-sm);
}

.raw-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.raw-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 13px 14px;
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-border);
  background: var(--color-bg-surface);
}

.raw-item--invalid {
  border-color: var(--color-danger-border);
  background: var(--color-danger-soft);
}

.raw-item__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.raw-item__head strong {
  font-size: var(--text-base);
  color: var(--color-text-primary);
}

.raw-item__head code {
  margin-left: 6px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.raw-item__head span {
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--color-primary-hover);
  background: var(--color-primary-soft);
  padding: 2px 8px;
  border-radius: var(--radius-xl);
  white-space: nowrap;
}

.raw-item__error {
  font-size: var(--text-xs);
  color: var(--color-danger);
  font-weight: 600;
}

.raw-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 16px;
}

.form-error {
  margin-top: 14px;
  padding: 11px 14px;
  border-radius: var(--radius-xl);
  background: var(--color-danger-soft);
  border: 1px solid var(--color-danger-border);
  color: var(--color-danger);
  font-size: var(--text-sm);
  line-height: 1.65;
}

.form-error ul {
  margin: 4px 0 0;
  padding-left: 18px;
  font-size: var(--text-xs);
}

.report-section__head {
  align-items: flex-start;
}

.generating-chip {
  flex: none;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-warning);
  background: var(--color-warning-soft);
  padding: 5px 11px;
  border-radius: var(--radius-xl);
}

.meta-list {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.meta-list > div {
  display: grid;
  grid-template-columns: 84px minmax(0, 1fr);
  gap: 8px;
  align-items: start;
  padding-bottom: 9px;
  border-bottom: 1px solid var(--color-border);
}

.meta-list > div:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

.meta-list dt {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  font-weight: 600;
}

.meta-list dd {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  line-height: 1.55;
  word-break: break-word;
}

.meta-list dd span {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.revision-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.revision-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 11px;
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-border);
  background: var(--color-bg-muted);
}

.revision-item--active {
  border-color: var(--color-primary-border);
  background: var(--color-primary-soft);
}

.revision-item--current {
  background: var(--color-primary-soft);
}

.revision-item__main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.revision-item__head {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.revision-item__head strong {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
}

.revision-item__current {
  font-size: var(--text-2xs);
  font-weight: 600;
  padding: 1px 6px;
  border-radius: var(--radius-xl);
  background: var(--color-primary);
  color: var(--color-bg-surface);
}

.revision-item__meta {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  line-height: 1.5;
}

.revision-item__here {
  flex: none;
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--color-primary);
}

.dialog-summary {
  padding: 12px 14px;
  margin-bottom: 14px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
}

.dialog-summary strong {
  display: block;
  font-size: var(--text-sm);
  color: var(--color-text-primary);
}

.dialog-summary span {
  display: block;
  margin-top: 2px;
  font-size: var(--text-xs);
  color: var(--color-primary-hover);
  font-weight: 600;
}

.dialog-summary p {
  margin-top: 6px;
  font-size: var(--text-xs);
  line-height: 1.65;
  color: var(--color-text-tertiary);
}

.dialog-error {
  margin-bottom: 13px;
  padding: 10px 12px;
  border-radius: var(--radius-xl);
  background: var(--color-danger-soft);
  border: 1px solid var(--color-danger-border);
  color: var(--color-danger);
  font-size: var(--text-sm);
  line-height: 1.6;
}

@media (max-width: 1180px) {
  .hero {
    grid-template-columns: 1fr auto;
  }
  .flow {
    grid-column: 1 / -1;
    order: 5;
  }
  .review-grid {
    grid-template-columns: 1fr;
  }
  .review-side {
    position: static;
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-items: start;
  }
  .review-side > :first-child {
    grid-column: 1 / -1;
  }
}

@media (max-width: 780px) {
  .hero {
    grid-template-columns: 1fr;
  }
  .hero__score {
    border-left: none;
    border-right: none;
    border-top: 1px solid var(--color-border);
    border-bottom: 1px solid var(--color-border);
    padding: 12px 0;
    align-items: flex-start;
  }
  .flow {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .raw-grid {
    grid-template-columns: 1fr;
  }
  .review-side {
    grid-template-columns: 1fr;
  }
}
</style>
