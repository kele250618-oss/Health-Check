<script setup lang="ts">
import EntryActions from './EntryActions.vue'
import { precisionHint, precisionModeLabel, validMeasurement } from './measurement'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { FormInstance, FormRules } from 'element-plus'
import {
  ArrowLeft,
  Check,
  Close,
  DataAnalysis,
  Download,
  EditPen,
  Files,
  RefreshRight,
  Search,
  UploadFilled,
  Warning,
} from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import DemoBadge from '@/components/DemoBadge.vue'
import {
  acceptScoreAppeal,
  commitCsv,
  createTest,
  downloadCsvTemplate,
  getBatch,
  getBatchRoster,
  getRuleSet,
  getTest,
  listBatchScoreAppeals,
  previewCsv,
  publishTest,
  rejectScoreAppeal,
  reviewExemption,
  scoreTest,
  updateBatchStatus,
  updateTestResults,
} from '@/api/teacher'
import { ApiError } from '@/api/http'
import type {
  BatchDetail,
  CsvCommitResponse,
  CsvPreviewResponse,
  CsvRowError,
  ExemptionView,
  RosterRow,
  RuleSetDetail,
  ScoreAppealStaffView,
  TestDetailResponse,
} from '@/api/types'
import {
  STATUS_LABELS,
  downloadBlob,
  fieldErrorMap,
  firstFieldError,
  formatDateTime,
  formatRaw,
  formatScore,
  formatSigned,
  formatWeightPercent,
  trimNumber,
} from '@/utils/format'
import { readStringQuery, useRouteQuery } from '@/utils/queryState'
import { useUnsavedChanges } from '@/composables/useUnsavedChanges'

const route = useRoute()
const router = useRouter()
const routeQuery = useRouteQuery(route)
const BATCH_TABS = ['roster', 'entry', 'import', 'exemptions', 'appeals'] as const
type BatchTab = (typeof BATCH_TABS)[number]
const batchId = computed(() => Number(route.params.id))

const loading = ref(true)
const loadError = ref('')
const batch = ref<BatchDetail | null>(null)
const roster = ref<RosterRow[]>([])
const activeTab = ref<BatchTab>('roster')
const statusLoading = ref(false)
const refreshedAt = ref('')

// ==================== 规则集权重（当前批次只加载一次） ====================
const ruleSetDetail = ref<RuleSetDetail | null>(null)
const ruleSetLoading = ref(false)
const ruleSetFailed = ref(false)
let ruleSetLoadingId: number | null = null
let ruleSetRequestSeq = 0

async function ensureRuleSet(id: number) {
  if (!id) {
    ruleSetDetail.value = null
    ruleSetFailed.value = false
    return
  }
  // 同一规则集已加载成功则直接复用；切换学生不会重复请求规则集
  if (ruleSetDetail.value?.id === id && !ruleSetFailed.value) return
  if (ruleSetLoadingId === id) return
  const seq = ++ruleSetRequestSeq
  ruleSetLoadingId = id
  ruleSetLoading.value = true
  ruleSetFailed.value = false
  try {
    const detail = await getRuleSet(id)
    if (seq === ruleSetRequestSeq) {
      ruleSetDetail.value = detail
      ruleSetFailed.value = false
    }
  } catch {
    // 规则明细加载失败不阻塞录入/申诉等主流程，权重降级显示“—”
    if (seq === ruleSetRequestSeq) {
      ruleSetDetail.value = null
      ruleSetFailed.value = true
    }
  } finally {
    if (seq === ruleSetRequestSeq) {
      ruleSetLoading.value = false
      ruleSetLoadingId = null
    }
  }
}

function resetRuleSet() {
  ruleSetRequestSeq += 1
  ruleSetLoadingId = null
  ruleSetLoading.value = false
  ruleSetFailed.value = false
  ruleSetDetail.value = null
}

async function loadAll(showLoading = true) {
  if (showLoading) {
    loading.value = true
    loadError.value = ''
  }
  try {
    const [detail, rows] = await Promise.all([getBatch(batchId.value), getBatchRoster(batchId.value)])
    batch.value = detail
    roster.value = rows
    refreshedAt.value = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    void ensureRuleSet(detail.ruleSetId)
    if (showLoading) loadError.value = ''
  } catch (error) {
    const message = error instanceof ApiError ? error.message : '批次数据加载失败'
    if (showLoading) loadError.value = message
    else ElMessage.error(message)
  } finally {
    if (showLoading) loading.value = false
  }
}

async function refreshQuietly() {
  const [detail, rows] = await Promise.all([getBatch(batchId.value), getBatchRoster(batchId.value)])
  batch.value = detail
  roster.value = rows
  refreshedAt.value = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  void ensureRuleSet(detail.ruleSetId)
}

async function toggleBatchStatus() {
  if (!batch.value || statusLoading.value) return
  const target: 'OPEN' | 'CLOSED' = batch.value.status === 'OPEN' ? 'CLOSED' : 'OPEN'
  try {
    await ElMessageBox.confirm(
      target === 'CLOSED'
        ? '关闭批次后将不能新增常规录入或 CSV 导入，但仍可处理免测审核与创建补测记录。'
        : '重新开放批次后，可继续新增常规录入与 CSV 导入。',
      target === 'CLOSED' ? '关闭批次' : '重新开放批次',
      { confirmButtonText: target === 'CLOSED' ? '确认关闭' : '确认开放', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  statusLoading.value = true
  try {
    batch.value = await updateBatchStatus(batchId.value, target)
    ElMessage.success(target === 'CLOSED' ? '批次已关闭' : '批次已重新开放')
    await refreshQuietly()
  } catch (error) {
    ElMessage.error(error instanceof ApiError ? error.message : '状态更新失败')
  } finally {
    statusLoading.value = false
  }
}

// ==================== 学生名单 ====================
const keyword = ref('')
const statusFilter = ref('ALL')

const filteredRoster = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return roster.value.filter((row) => {
    if (kw && !row.login.toLowerCase().includes(kw) && !row.displayName.toLowerCase().includes(kw)) return false
    const key = row.status || 'NOT_STARTED'
    if (statusFilter.value !== 'ALL' && key !== statusFilter.value) return false
    return true
  })
})

function statusKey(row: RosterRow): string {
  return row.status || 'NOT_STARTED'
}

function reportStatusText(status: string | null | undefined): string {
  if (!status) return '—'
  if (status === 'PENDING') return '生成中'
  if (status === 'COMPLETED') return '模型报告'
  if (status === 'FALLBACK') return '模板回退'
  return STATUS_LABELS[status] || status
}

function exemptionStatusLabel(status: string | null): string {
  if (status === 'PENDING') return '免测待审'
  if (status === 'APPROVED') return '免测通过'
  if (status === 'REJECTED') return '免测驳回'
  return ''
}

function entryOptionLabel(row: RosterRow): string {
  const status = row.status ? STATUS_LABELS[row.status] || row.status : '未开始'
  const ex = row.exemptionStatus === 'APPROVED' ? ' · 已免测' : row.exemptionStatus === 'PENDING' ? ' · 免测待审' : ''
  return `${row.displayName}（${row.login}）· ${status}${ex}`
}

function canOpenEntry(row: RosterRow): boolean {
  return row.exemptionStatus !== 'APPROVED'
}

// ==================== 逐条录入 ====================
const entryStudentId = ref<number | null>(null)
const entryDetail = ref<TestDetailResponse | null>(null)
const entryLoading = ref(false)
const entryAction = ref<'save' | 'score' | null>(null)
const entryError = ref('')
const entryFieldErrors = ref<Record<string, string>>({})
const entryValues = reactive<Record<string, string>>({})
const entrySavedValues = ref<Record<string, string>>({})
const entryAttempt = ref<'REGULAR' | 'MAKEUP'>('REGULAR')

const entryStudentRow = computed(() => roster.value.find((r) => r.studentId === entryStudentId.value) || null)
// 国标按“年级 + 性别”分组（如 UG1_M），逐条录入的项目随所选学生分组变化
const entryGroupCode = computed(() => entryDetail.value?.groupCode || entryStudentRow.value?.groupCode || batch.value?.groupCode || '')
const entryItems = computed(() => {
  const b = batch.value
  if (!b) return []
  const groupItems = entryGroupCode.value ? b.groupRequiredItems?.[entryGroupCode.value] : undefined
  if (entryStudentRow.value && b.ruleSetCode === 'GB_2014') return groupItems ?? []
  return groupItems ?? b.requiredItems ?? []
})
const baseItems = computed(() => entryItems.value.filter((item) => !item.derived))
const derivedItems = computed(() => entryItems.value.filter((item) => item.derived))
const entryApprovedExempt = computed(() => entryStudentRow.value?.exemptionStatus === 'APPROVED')
const entryEditable = computed(() => {
  if (!entryStudentRow.value || entryApprovedExempt.value) return false
  if (!entryDetail.value) return true
  return ['DRAFT', 'SCORED'].includes(entryDetail.value.status)
})

// 当前批次精度规则模式：演示规则（两位小数） / 正式国标（进位/取整）
const precisionMode = computed(() => precisionModeLabel(batch.value?.ruleSetCode || ''))

// 按当前学生分组匹配规则集明细；同一 itemCode 有多条区间规则时只取第一条权重
const weightByItemCode = computed(() => {
  const weights = new Map<string, number>()
  const rules = ruleSetDetail.value?.rules || []
  const group = (entryGroupCode.value || '').trim().toUpperCase()
  if (!group || !rules.length) return weights
  const seen = new Set<string>()
  for (const rule of rules) {
    if (!rule || !rule.itemCode || (rule.groupCode || '').trim().toUpperCase() !== group) continue
    if (seen.has(rule.itemCode)) continue
    seen.add(rule.itemCode)
    const weight = Number(rule.weight)
    if (Number.isFinite(weight)) weights.set(rule.itemCode, weight)
  }
  return weights
})

// 规则集权重以“权重占比”百分比展示（0.4 → 40%，0.1667 → 16.67%）
function formatWeight(weight: number | null | undefined): string {
  return formatWeightPercent(weight)
}

function clearEntryValues() {
  for (const key of Object.keys(entryValues)) {
    delete entryValues[key]
  }
  entrySavedValues.value = {}
}

function displayMeasurement(code: string, value: number) {
  const b = batch.value
  if (b?.ruleSetCode === 'GB_2014' && b.requiredItems.some(i => i.code === code && i.valueType === 'INTEGER')
      && Number.isInteger(Number(value))) return String(Number(value))
  return formatRaw(value)
}

function fillEntryValues(detail: TestDetailResponse | null) {
  clearEntryValues()
  for (const item of baseItems.value) {
    const saved = detail?.results.find((r) => r.itemCode === item.code && !r.derived)
    entryValues[item.code] = saved ? displayMeasurement(item.code, saved.value) : ''
  }
  entrySavedValues.value = { ...entryValues }
}

function chooseDefaultEntryStudent(): number | null {
  const pending = roster.value.find((row) => row.exemptionStatus !== 'APPROVED' && !row.testId)
  if (pending) return pending.studentId
  const draft = roster.value.find(
    (row) => row.exemptionStatus !== 'APPROVED' && ['DRAFT', 'SCORED'].includes(row.status || ''),
  )
  if (draft) return draft.studentId
  return roster.value.find((row) => row.exemptionStatus !== 'APPROVED')?.studentId ?? null
}

async function loadEntryStudent(studentId: number) {
  entryStudentId.value = studentId
  entryDetail.value = null
  entryError.value = ''
  entryFieldErrors.value = {}
  entryAttempt.value = batch.value?.status === 'CLOSED' ? 'MAKEUP' : 'REGULAR'
  fillEntryValues(null)
  const row = roster.value.find((item) => item.studentId === studentId)
  if (!row || row.exemptionStatus === 'APPROVED' || !row.testId) {
    return
  }
  entryLoading.value = true
  try {
    const detail = await getTest(row.testId)
    entryDetail.value = detail
    entryAttempt.value = detail.attemptType
    fillEntryValues(detail)
  } catch (error) {
    entryError.value = error instanceof ApiError ? error.message : '读取该生草稿失败'
  } finally {
    entryLoading.value = false
  }
}

function openEntry(studentId?: number) {
  activeTab.value = 'entry'
  const target = studentId ?? chooseDefaultEntryStudent()
  if (target) {
    loadEntryStudent(target)
  } else {
    entryStudentId.value = null
    entryDetail.value = null
    fillEntryValues(null)
  }
}

function onEntryStudentChange(value: number) {
  loadEntryStudent(value)
}

function clearEntryFieldError(code: string) {
  if (entryFieldErrors.value[code]) {
    const next = { ...entryFieldErrors.value }
    delete next[code]
    entryFieldErrors.value = next
  }
}

function resetEntryValues() {
  entryError.value = ''
  entryFieldErrors.value = {}
  fillEntryValues(entryDetail.value)
}

function goTestDetail(id: number) {
  void router.push({ path: `/teacher/tests/${id}`, query: { fromTab: activeTab.value } })
}

const missingBusy = ref(false)
async function markMissing(row: RosterRow, reason: string) {
  if (missingBusy.value || entryAction.value || entryLoading.value) return
  missingBusy.value = true
  const selected = row.studentId === entryStudentId.value
  try {
    const detail = selected && entryDetail.value ? entryDetail.value : row.testId ? await getTest(row.testId) : null
    if (detail && (detail.status !== 'DRAFT' || !detail.missingItems.length)) {
      ElMessage.warning('仅缺少必测项的草稿可待补测')
      return
    }
    if (selected && baseItems.value.some(i => entryValues[i.code]?.trim())) {
      if (baseItems.value.every(i => entryValues[i.code]?.trim())) {
        ElMessage.warning('必测项已填齐，请保存或评分')
        return
      }
      if (detail?.results.some(i => !i.derived && !entryValues[i.itemCode]?.trim())) {
        ElMessage.warning('已有成绩被清空，请先核对并保存草稿')
        return
      }
      await saveEntry(false)
      if (entryError.value) return
    } else if (!detail) {
      const draft = await createTest(batchId.value, row.studentId,
        selected ? entryAttempt.value : batch.value?.status === 'CLOSED' ? 'MAKEUP' : 'REGULAR')
      if (selected) entryDetail.value = draft
      await refreshQuietly()
    }
    ElMessage.success(row.displayName + ' · ' + reason + '，草稿待补测。缺项留空，严禁 0 分替代缺项，原因不单独保存。')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '草稿处理失败')
  } finally {
    missingBusy.value = false
  }
}

async function saveEntry(alsoScore: boolean) {
  if (!batch.value || !entryStudentId.value || entryAction.value) return
  entryError.value = ''
  const localErrors: Record<string, string> = {}
  const payload: { itemCode: string; value: number; unit: string }[] = []
  for (const item of baseItems.value) {
    const raw = (entryValues[item.code] ?? '').trim()
    if (!raw) continue
    if (!validMeasurement(raw, item, batch.value.ruleSetCode)) {
      localErrors[item.code] = '输入格式不正确：' + precisionHint(item, batch.value.ruleSetCode)
      continue
    }
    payload.push({ itemCode: item.code, value: Number(raw), unit: item.unit })
  }
  if (Object.keys(localErrors).length > 0) {
    entryFieldErrors.value = localErrors
    entryError.value = '录入值格式不正确，请修正标红的项目后重试'
    return
  }
  if (payload.length === 0) {
    entryError.value = '请至少填写一个必测项目的原始值'
    return
  }
  entryAction.value = alsoScore ? 'score' : 'save'
  entryFieldErrors.value = {}
  try {
    let detail = entryDetail.value
    if (!detail) {
      detail = await createTest(batchId.value, entryStudentId.value, entryAttempt.value)
      entryDetail.value = detail
    }
    const saved = await updateTestResults(detail.id, payload)
    entryDetail.value = saved
    fillEntryValues(saved)
    if (alsoScore) {
      try {
        const scored = await scoreTest(saved.id)
        entryDetail.value = scored
        fillEntryValues(scored)
        ElMessage.success(`评分完成，总分 ${formatScore(scored.total)} 分`)
      } catch (error) {
        if (error instanceof ApiError) {
          entryError.value =
            error.message + (error.fieldErrors.length ? `（${error.fieldErrors.map((f) => f.message).join('；')}）` : '')
          entryFieldErrors.value = fieldErrorMap(error.fieldErrors)
        } else {
          entryError.value = '计算评分失败，请稍后重试'
        }
      }
    } else {
      ElMessage.success('草稿已保存')
    }
    await refreshQuietly()
  } catch (error) {
    if (error instanceof ApiError) {
      entryError.value = error.message
      entryFieldErrors.value = fieldErrorMap(error.fieldErrors)
    } else {
      entryError.value = '保存失败，请稍后重试'
    }
    try {
      await refreshQuietly()
    } catch {
      // 忽略二次刷新异常
    }
  } finally {
    entryAction.value = null
  }
}

// ==================== CSV 导入 ====================
const fileInput = ref<HTMLInputElement | null>(null)
const importFile = ref<File | null>(null)
const preview = ref<CsvPreviewResponse | null>(null)
const previewLoading = ref(false)
const previewError = ref('')
const commitLoading = ref(false)
const commitError = ref('')
const commitResult = ref<CsvCommitResponse | null>(null)
const dragOver = ref(false)
const templateLoading = ref(false)

// ==================== 未保存离开保护（T-01）：手工录入修改或 CSV 预检/导入草稿未提交 ====================
const entryDraftDirty = computed(
  () =>
    entryStudentId.value !== null &&
    Object.keys(entrySavedValues.value).some((key) => (entryValues[key] ?? '') !== entrySavedValues.value[key]),
)
const csvDraftDirty = computed(
  () => commitResult.value === null && (preview.value !== null || previewLoading.value),
)
const hasUnsavedBatchChanges = computed(() => entryDraftDirty.value || csvDraftDirty.value)
useUnsavedChanges({
  isDirty: () => hasUnsavedBatchChanges.value,
  title: '有未保存的批次录入',
  message: '当前手工录入或 CSV 导入草稿尚未提交，离开后修改将丢失。是否放弃修改并离开？',
})

// ==================== 批次流程阶段导航（T-01）：只使用现有批次统计/名单/免测数据 ====================
type BatchFlowStep = {
  key: string
  label: string
  hint: string
  tab?: BatchTab
  to?: string
}

const batchFlowSteps = computed<BatchFlowStep[]>(() => {
  const b = batch.value
  if (!b) return []
  const rosterCount = roster.value.length || b.stats.totalStudents
  const unregistered = roster.value.filter((row) => row.exemptionStatus !== 'APPROVED' && !row.testId).length
  return [
    { key: 'roster', label: '学生名单', hint: `${rosterCount} 人`, tab: 'roster' },
    { key: 'entry', label: '逐条录入', hint: unregistered > 0 ? `未建档 ${unregistered} 人` : `草稿 ${b.stats.draftCount} · 已评分 ${b.stats.scoredCount}`, tab: 'entry' },
    { key: 'import', label: 'CSV 导入', hint: b.status === 'CLOSED' ? '批次已关闭' : '预检后确认导入', tab: 'import' },
    { key: 'exemptions', label: '免测审核', hint: `待审核 ${b.stats.pendingExemptionCount} 件`, tab: 'exemptions' },
    { key: 'appeals', label: '成绩申诉', hint: '确认 · 申诉 · 更正', tab: 'appeals' },
    { key: 'analytics', label: '评分复核与分析', hint: `已复核待发布 ${b.stats.reviewedCount} · 已测 ${b.stats.testedCount}`, to: `/teacher/batches/${batchId.value}/analytics` },
  ]
})

function goFlowStep(step: BatchFlowStep) {
  if (step.to) {
    void router.push(step.to)
    return
  }
  if (!step.tab) return
  activeTab.value = step.tab
  onTabChange(step.tab)
}

const groupedErrors = computed(() => {
  const groups: { rowNumber: number; items: CsvRowError[] }[] = []
  const map = new Map<number, CsvRowError[]>()
  for (const err of preview.value?.errors || []) {
    if (!map.has(err.rowNumber)) {
      map.set(err.rowNumber, [])
      groups.push({ rowNumber: err.rowNumber, items: map.get(err.rowNumber)! })
    }
    map.get(err.rowNumber)!.push(err)
  }
  return groups
})

const csvFieldLabels: Record<string, string> = {
  row: '整行',
  student_login: 'student_login',
  item_code: 'item_code',
  value: 'value',
  unit: 'unit',
  file: '文件',
  header: '表头',
}

function triggerFilePick() {
  if (batch.value?.status === 'CLOSED') return
  fileInput.value?.click()
}

function onFileInputChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) handleCsvFile(file)
  input.value = ''
}

function onDrop(event: DragEvent) {
  dragOver.value = false
  if (batch.value?.status === 'CLOSED') return
  const file = event.dataTransfer?.files?.[0]
  if (file) handleCsvFile(file)
}

async function handleCsvFile(file: File) {
  previewError.value = ''
  commitError.value = ''
  commitResult.value = null
  preview.value = null
  if (!file.name.toLowerCase().endsWith('.csv')) {
    previewError.value = '仅支持 .csv 文件，请使用模板另存为 UTF-8 编码的 CSV。'
    return
  }
  if (file.size > 1024 * 1024) {
    previewError.value = 'CSV 文件不能超过 1 MB，请拆分后再上传。'
    return
  }
  importFile.value = file
  previewLoading.value = true
  try {
    preview.value = await previewCsv(batchId.value, file)
  } catch (error) {
    if (error instanceof ApiError) {
      previewError.value = error.message + (error.fieldErrors.length ? `：${error.fieldErrors.map((f) => f.message).join('；')}` : '')
    } else {
      previewError.value = '预检失败，请稍后重试'
    }
  } finally {
    previewLoading.value = false
  }
}

function resetImport() {
  importFile.value = null
  preview.value = null
  previewError.value = ''
  commitError.value = ''
  commitResult.value = null
  previewLoading.value = false
}

async function confirmImport() {
  if (!preview.value || preview.value.status !== 'READY' || commitLoading.value) return
  commitLoading.value = true
  commitError.value = ''
  try {
    const result = await commitCsv(batchId.value, {
      previewId: preview.value.previewId,
      digest: preview.value.digest,
    })
    commitResult.value = result
    ElMessage.success(result.replayed ? '该预检已导入过，已返回原导入结果' : `已创建/追加草稿并导入 ${result.importedRows} 行明细`)
    await refreshQuietly()
  } catch (error) {
    commitError.value = error instanceof ApiError ? error.message : '确认导入失败，请稍后重试'
  } finally {
    commitLoading.value = false
  }
}

async function downloadTemplate() {
  if (templateLoading.value) return
  templateLoading.value = true
  try {
    const blob = await downloadCsvTemplate(batchId.value)
    downloadBlob(blob, `batch-${batchId.value}-template.csv`)
    ElMessage.success('CSV 模板已开始下载')
  } catch (error) {
    ElMessage.error(error instanceof ApiError ? error.message : '模板下载失败')
  } finally {
    templateLoading.value = false
  }
}

// ==================== 免测审核 ====================
const exemptionFilter = ref('ALL')
const filteredExemptions = computed(() => {
  const list = batch.value?.exemptions || []
  if (exemptionFilter.value === 'ALL') return list
  return list.filter((e) => e.status === exemptionFilter.value)
})

const pendingExemptionCount = computed(
  () => (batch.value?.exemptions || []).filter((e) => e.status === 'PENDING').length,
)

const reviewDialog = ref(false)
const reviewTarget = ref<ExemptionView | null>(null)
const reviewApproved = ref(true)
const reviewFormRef = ref<FormInstance>()
const reviewSubmitting = ref(false)
const reviewError = ref('')
const reviewForm = reactive({ comment: '' })
const reviewRules: FormRules = {
  comment: [
    {
      validator: (_rule, value: string, callback) => {
        const text = (value || '').trim()
        if (!reviewApproved.value && !text) {
          callback(new Error('驳回申请时请填写原因，便于学生理解'))
        } else if (text.length > 500) {
          callback(new Error('审核意见不能超过 500 个字符'))
        } else {
          callback()
        }
      },
      trigger: 'blur',
    },
  ],
}

function openReview(exemption: ExemptionView, approved: boolean) {
  reviewTarget.value = exemption
  reviewApproved.value = approved
  reviewForm.comment = ''
  reviewError.value = ''
  reviewDialog.value = true
}

async function submitReview() {
  if (!reviewTarget.value || reviewSubmitting.value) return
  reviewError.value = ''
  const valid = await reviewFormRef.value?.validate().catch(() => false)
  if (!valid) return
  reviewSubmitting.value = true
  try {
    await reviewExemption(reviewTarget.value.id, {
      approved: reviewApproved.value,
      comment: reviewForm.comment.trim() || undefined,
    })
    ElMessage.success(reviewApproved.value ? '已批准免测申请' : '已驳回免测申请')
    reviewDialog.value = false
    await refreshQuietly()
  } catch (error) {
    reviewError.value = error instanceof ApiError ? error.message : '审核失败，请稍后重试'
  } finally {
    reviewSubmitting.value = false
  }
}

function exemptionLabel(status: string): string {
  if (status === 'PENDING') return '待审核'
  if (status === 'APPROVED') return '已批准'
  if (status === 'REJECTED') return '已驳回'
  return status
}

// ==================== EXAM-03 成绩申诉 ====================
const appeals = ref<ScoreAppealStaffView[]>([])
const appealStatusFilter = ref('ALL')
const appealKeyword = ref('')
const appealLoading = ref(false)
const appealError = ref('')
const pendingAppealCount = computed(() => appeals.value.filter((row) => row.status === 'PENDING').length)

const appealActionDialog = ref(false)
const appealActionMode = ref<'accept' | 'reject'>('reject')
const appealActionTarget = ref<ScoreAppealStaffView | null>(null)
const appealActionNote = ref('')
const appealActionError = ref('')
const appealActionSubmitting = ref(false)
const appealActionNoteLength = computed(() => appealActionNote.value.trim().length)
const appealActionNoteValid = computed(() => appealActionNoteLength.value >= 2 && appealActionNoteLength.value <= 500)

function appealStatusLabel(status: string): string {
  if (status === 'PENDING') return '待处理'
  if (status === 'ACCEPTED') return '已受理'
  if (status === 'REJECTED') return '已驳回'
  if (status === 'WITHDRAWN') return '已撤回'
  if (status === 'CORRECTED') return '已更正'
  return status
}

async function loadAppeals() {
  appealLoading.value = true
  appealError.value = ''
  try {
    appeals.value = await listBatchScoreAppeals(batchId.value, {
      status: appealStatusFilter.value === 'ALL' ? undefined : appealStatusFilter.value,
      keyword: appealKeyword.value,
    })
  } catch (error) {
    appealError.value = error instanceof ApiError ? error.message : '成绩申诉加载失败'
  } finally {
    appealLoading.value = false
  }
}

function openAppealAction(row: ScoreAppealStaffView, mode: 'accept' | 'reject') {
  if (row.status !== 'PENDING') return
  appealActionTarget.value = row
  appealActionMode.value = mode
  appealActionNote.value = ''
  appealActionError.value = ''
  appealActionDialog.value = true
}

async function submitAppealAction() {
  if (!appealActionTarget.value || appealActionSubmitting.value) return
  if (!appealActionNoteValid.value) {
    appealActionError.value = '处理意见须为 2~500 个字符'
    return
  }
  appealActionSubmitting.value = true
  appealActionError.value = ''
  const target = appealActionTarget.value
  try {
    if (appealActionMode.value === 'reject') {
      await rejectScoreAppeal(target.id, appealActionNote.value.trim())
      ElMessage.success('已驳回成绩申诉')
      appealActionDialog.value = false
      await loadAppeals()
    } else {
      const result = await acceptScoreAppeal(target.id, appealActionNote.value.trim())
      ElMessage.success('已受理并创建更正修订')
      appealActionDialog.value = false
      await router.push({ path: `/teacher/tests/${result.revisionTestId}`, query: { fromTab: activeTab.value } })
    }
  } catch (error) {
    appealActionError.value =
      error instanceof ApiError ? error.message : appealActionMode.value === 'accept' ? '受理失败，请稍后重试' : '驳回失败，请稍后重试'
  } finally {
    appealActionSubmitting.value = false
  }
}

function goAppealRevision(row: ScoreAppealStaffView) {
  if (row.revisionTestId) {
    void router.push({ path: `/teacher/tests/${row.revisionTestId}`, query: { fromTab: activeTab.value } })
  }
}

watch([appealStatusFilter, appealKeyword], () => {
  if (activeTab.value === 'appeals') void loadAppeals()
})

function onTabChange(name: string | number) {
  if (name === 'entry') {
    if (!entryStudentId.value) {
      const target = chooseDefaultEntryStudent()
      if (target) loadEntryStudent(target)
    }
  }
  if (name === 'appeals') {
    void loadAppeals()
  }
}

// 学生卡片/录入卡片的“去免测审核”快捷入口：切到免测审核页签
function goExemptions() {
  activeTab.value = 'exemptions'
}

// 路由切换批次时重新加载
watch(
  batchId,
  () => {
    resetImport()
    resetRuleSet()
    entryStudentId.value = null
    entryDetail.value = null
    clearEntryValues()
    keyword.value = ''
    statusFilter.value = 'ALL'
    exemptionFilter.value = 'ALL'
    appealStatusFilter.value = 'ALL'
    appealKeyword.value = ''
    appeals.value = []
    activeTab.value = 'roster'
    loadAll()
  },
)

// 页签与 URL query 双向同步：默认 roster 省略，刷新/从首页或通知进入可回到对应页签
watch(activeTab, (tab) => {
  void routeQuery.replace({ tab }, { tab: 'roster' })
})

watch(routeQuery.query, (query) => {
  const tab = readStringQuery(query, 'tab', BATCH_TABS, 'roster')
  if (tab !== activeTab.value) {
    activeTab.value = tab
    onTabChange(tab)
  }
})

onMounted(() => {
  activeTab.value = readStringQuery(route.query, 'tab', BATCH_TABS, 'roster')
  loadAll().then(() => {
    if (activeTab.value === 'entry') {
      const studentId = Number(route.query.studentId)
      const target = Number.isFinite(studentId) && studentId > 0 ? studentId : chooseDefaultEntryStudent()
      if (target) loadEntryStudent(target)
    }
    if (activeTab.value === 'appeals') {
      void loadAppeals()
    }
  })
})
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="教师端 · 批次工作台"
      :title="batch?.name || '批次工作台'"
      :description="batch ? `${batch.term} · ${batch.className} · 班级分组 ${batch.groupCode}` : '管理该批次的录入、导入、评分复核与免测审核。'"
    >
      <template #actions>
        <el-button plain :icon="ArrowLeft" @click="router.push('/teacher')">返回工作台</el-button>
        <el-button plain :icon="RefreshRight" :loading="loading" @click="loadAll()">刷新</el-button>
        <el-button
          v-if="batch"
          plain
          :icon="DataAnalysis"
          @click="router.push(`/teacher/batches/${batchId}/analytics`)"
        >
          分析看板
        </el-button>
        <el-button
          v-if="batch"
          :type="batch.status === 'OPEN' ? 'default' : 'primary'"
          :loading="statusLoading"
          @click="toggleBatchStatus"
        >
          {{ batch.status === 'OPEN' ? '关闭批次' : '重新开放批次' }}
        </el-button>
      </template>
    </PageHeader>

    <StatePanel v-if="loading" type="loading" title="正在载入批次工作台" description="正在读取批次信息、班级名单与免测申请。" />
    <StatePanel v-else-if="loadError" type="error" title="批次无法访问" :description="loadError" @retry="loadAll()">
      <el-button plain @click="router.push('/teacher')">返回教学工作台</el-button>
    </StatePanel>

    <template v-else-if="batch">
      <!-- 批次概览 -->
      <section class="batch-hero hc-card">
        <div class="batch-hero__main">
          <div class="batch-hero__tags">
            <StatusTag :status="batch.status" />
            <DemoBadge v-if="batch.isDemo" />
            <span class="rule-chip">{{ batch.ruleSetCode }} v{{ batch.ruleSetVersion }} · {{ batch.ruleSetName }}</span>
          </div>
          <p class="batch-hero__desc">
            应测人数按“班级学生数 − 已批准免测人数”计算；已测人数仅统计已有当前发布版成绩的学生；
            待补测包含尚未录入与仍在处理中的学生。更新于 {{ refreshedAt || '—' }}。
          </p>
          <div v-if="batch.status === 'CLOSED'" class="batch-hero__closed">
            <el-icon><Warning /></el-icon>
            批次已关闭：不能新增常规体测或导入 CSV，仍可创建补测记录、审核免测，并处理已有草稿与更正修订。
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat stat--primary">
            <span>应测</span>
            <strong class="num">{{ batch.stats.expectedCount }}</strong>
            <small>班级 {{ batch.stats.totalStudents }} 人 − 免测 {{ batch.stats.exemptCount }} 人</small>
          </div>
          <div class="stat stat--success">
            <span>已测</span>
            <strong class="num">{{ batch.stats.testedCount }}</strong>
            <small>已有当前发布版成绩</small>
          </div>
          <div class="stat stat--accent">
            <span>免测</span>
            <strong class="num">{{ batch.stats.exemptCount }}</strong>
            <small>免测审核通过</small>
          </div>
          <div class="stat stat--warn">
            <span>待补测</span>
            <strong class="num">{{ batch.stats.pendingMakeupCount }}</strong>
            <small>应测 − 已测</small>
          </div>
        </div>

        <div class="stats-sub">
          <span>未开始 <b class="num">{{ batch.stats.notStartedCount }}</b></span>
          <span>草稿 <b class="num">{{ batch.stats.draftCount }}</b></span>
          <span>已评分待复核 <b class="num">{{ batch.stats.scoredCount }}</b></span>
          <span>已复核待发布 <b class="num">{{ batch.stats.reviewedCount }}</b></span>
          <span>免测待审核 <b class="num">{{ batch.stats.pendingExemptionCount }}</b></span>
          <span>历史归档 <b class="num">{{ batch.stats.archivedCount }}</b></span>
        </div>
      </section>

      <!-- 批次流程阶段导航（T-01）：计数均来自现有批次统计/名单，不伪造 -->
      <nav class="batch-flow hc-card" aria-label="批次流程阶段导航">
        <span class="batch-flow__label">批次流程</span>
        <ol class="batch-flow__list">
          <li v-for="(step, index) in batchFlowSteps" :key="step.key" class="batch-flow__item">
            <button
              type="button"
              class="batch-flow__step"
              :class="{ 'is-active': step.tab ? activeTab === step.tab : false }"
              :aria-current="step.tab ? (activeTab === step.tab ? 'step' : undefined) : undefined"
              @click="goFlowStep(step)"
            >
              <span class="batch-flow__index">{{ index + 1 }}</span>
              <span class="batch-flow__text">
                <strong>{{ step.label }}</strong>
                <small>{{ step.hint }}</small>
              </span>
            </button>
          </li>
        </ol>
      </nav>

      <el-tabs v-model="activeTab" class="batch-tabs" @tab-change="onTabChange">
        <!-- ============ 名单 ============ -->
        <el-tab-pane label="学生名单与进度" name="roster">
          <section class="hc-card hc-card--padded">
            <div class="table-toolbar">
              <div class="table-toolbar__left">
                <el-input
                  v-model="keyword"
                  placeholder="搜索姓名或账号"
                  clearable
                  :prefix-icon="Search"
                  style="width: 230px"
                />
                <el-select v-model="statusFilter" style="width: 160px">
                  <el-option label="全部状态" value="ALL" />
                  <el-option label="未开始" value="NOT_STARTED" />
                  <el-option label="草稿" value="DRAFT" />
                  <el-option label="已评分" value="SCORED" />
                  <el-option label="已复核" value="REVIEWED" />
                  <el-option label="已发布" value="PUBLISHED" />
                </el-select>
                <span class="table-toolbar__count">共 {{ filteredRoster.length }} / {{ roster.length }} 人</span>
              </div>
              <div class="table-toolbar__right">
                <el-button plain :icon="Download" :loading="templateLoading" @click="downloadTemplate">下载 CSV 模板</el-button>
                <el-button type="primary" plain :icon="EditPen" @click="openEntry()">逐条录入</el-button>
              </div>
            </div>

            <p class="roster-note">
              <el-icon><Warning /></el-icon>
              <span>快捷标记“因故 / 无法测试”只会保留缺项草稿并提示待补测，严禁 0 分替代缺项；免测申请可代学生提交，审核请到“免测审核”页签。</span>
            </p>

            <StatePanel
              v-if="roster.length === 0"
              type="empty"
              title="班级暂无学生"
              description="请先由管理员在“班级与授权”中为该班级加入学生。"
            />
            <StatePanel
              v-else-if="filteredRoster.length === 0"
              type="empty"
              compact
              title="没有找到匹配结果"
              description="调整筛选条件后重试。"
            />

            <div v-else class="table-shell">
              <el-table :data="filteredRoster" style="width: 100%">
                <el-table-column label="学生" min-width="200">
                  <template #default="{ row }">
                    <div class="student-cell">
                      <span class="student-cell__avatar">{{ row.displayName.slice(0, 1) }}</span>
                      <div>
                        <strong>{{ row.displayName }}</strong>
                        <small>{{ row.login }} · 学生分组 {{ row.groupCode }}</small>
                      </div>
                    </div>
                  </template>
                </el-table-column>
                <el-table-column label="当前进度" min-width="150">
                  <template #default="{ row }">
                    <div class="status-cell">
                      <StatusTag v-if="row.status" :status="row.status" />
                      <StatusTag v-else :status="null" label="未开始" />
                      <StatusTag
                        v-if="row.exemptionStatus"
                        :status="row.exemptionStatus"
                        :label="exemptionStatusLabel(row.exemptionStatus)"
                      />
                    </div>
                  </template>
                </el-table-column>
                <el-table-column label="修订 / 类型" min-width="110">
                  <template #default="{ row }">
                    <template v-if="row.testId">
                      <span class="num">第 {{ row.revision }} 版</span>
                      <StatusTag v-if="row.attemptType === 'MAKEUP'" status="MAKEUP" />
                    </template>
                    <span v-else class="muted">—</span>
                  </template>
                </el-table-column>
                <el-table-column label="总分" min-width="92" align="right">
                  <template #default="{ row }">
                    <strong v-if="row.total !== null" class="num score-cell">{{ formatScore(row.total) }}</strong>
                    <span v-else class="muted">—</span>
                  </template>
                </el-table-column>
                <el-table-column label="报告" min-width="100">
                  <template #default="{ row }">
                    <span v-if="row.latestReportStatus" class="muted">{{ reportStatusText(row.latestReportStatus) }}</span>
                    <span v-else class="muted">—</span>
                  </template>
                </el-table-column>
                <el-table-column label="操作" min-width="250" fixed="right">
                  <template #default="{ row }">
                    <div class="batch-actions">
                      <EntryActions :row="row" :batch-id="batchId" :closed="batch.status === 'CLOSED'"
                        :busy="missingBusy || entryLoading || !!entryAction" @missing="markMissing" @applied="loadAll(false)"
                        @open-exemptions="goExemptions" />
                      <div class="table-actions">
                        <template v-if="row.exemptionStatus === 'APPROVED'">
                          <span class="muted">免测已通过</span>
                        </template>
                        <template v-else-if="row.testId">
                          <el-button type="primary" link @click="goTestDetail(row.testId)">
                            {{ row.status === 'PUBLISHED' ? '查看成绩' : '继续处理' }}
                          </el-button>
                          <el-button v-if="['DRAFT', 'SCORED'].includes(row.status)" link @click="openEntry(row.studentId)">快速录入</el-button>
                        </template>
                        <template v-else>
                          <el-button type="primary" link @click="openEntry(row.studentId)">
                            {{ batch.status === 'CLOSED' ? '创建补测' : '录入成绩' }}
                          </el-button>
                        </template>
                      </div>
                    </div>
                  </template>
                </el-table-column>
              </el-table>
            </div>
          </section>
        </el-tab-pane>

        <!-- ============ 逐条录入 ============ -->
        <el-tab-pane label="逐条录入" name="entry">
          <div class="entry-grid">
            <section class="hc-card hc-card--padded">
              <div class="section-head">
                <div>
                  <h3>逐条录入原始值</h3>
                </div>
                <div class="section-head__side">
                  <PageHelpTip
                    label="录入说明"
                    content="选择学生后填写必测项目，可先保存草稿，再计算评分；缺项时不会生成误导性总分。无法测试请使用“因故 / 无法测试”留空待补测，或申请免测并到“免测审核”处理；严禁 0 分替代缺项。"
                  />
                </div>
              </div>

              <div
                class="precision-banner"
                :class="batch.ruleSetCode === 'GB_2014' ? 'precision-banner--formal' : 'precision-banner--demo'"
                data-testid="entry-precision-mode"
              >
                <span class="precision-banner__tag">当前精度规则</span>
                <strong>{{ precisionMode }}</strong>
                <small v-if="batch.ruleSetCode === 'GB_2014'">
                  原始值最多两位有效小数；评分按国标进位/取整（run50 第二位非零进位，其余四舍五入，整数项目舍去小数取整），下方各项目提示为具体保留位数。
                </small>
                <small v-else>
                  原始值最多两位小数；按演示规则判定，不执行国标进位/取整（不区分项目类型统一最多两位小数）。
                </small>
              </div>

              <div class="entry-picker">
                <label for="entry-student">选择学生</label>
                <el-select
                  id="entry-student"
                  :disabled="!!entryAction || missingBusy || entryLoading"
                  v-model="entryStudentId"
                  filterable
                  placeholder="按姓名或账号搜索学生"
                  style="width: 100%"
                  @change="onEntryStudentChange"
                >
                  <el-option
                    v-for="row in roster"
                    :key="row.studentId"
                    :label="entryOptionLabel(row)"
                    :value="row.studentId"
                  />
                </el-select>
              </div>

              <StatePanel
                v-if="!entryStudentId"
                type="empty"
                compact
                title="请选择一名学生开始录入"
                description="系统会自动读取该生在本批次的草稿；若尚未建档，保存时会自动创建草稿。"
              />

              <template v-else>
                <div v-if="entryStudentRow" class="entry-strip">
                  <span class="student-cell__avatar">{{ entryStudentRow.displayName.slice(0, 1) }}</span>
                  <div class="grow">
                    <strong>{{ entryStudentRow.displayName }} <small class="mono">{{ entryStudentRow.login }}</small></strong>
                    <small class="entry-group">学生评分分组 {{ entryGroupCode }}</small>
                    <EntryActions :row="entryStudentRow" :batch-id="batchId" :closed="batch.status === 'CLOSED'"
                      :busy="missingBusy || entryLoading || !!entryAction" @missing="markMissing" @applied="loadAll(false)"
                      @open-exemptions="goExemptions" />
                    <small v-if="entryDetail?.status === 'DRAFT' && entryDetail.missingItems.length">
                      待补测 · 缺项留空，不计零分，严禁 0 分替代缺项
                    </small>
                    <div class="entry-strip__tags">
                      <StatusTag v-if="entryDetail" :status="entryDetail.status" />
                      <StatusTag v-else :status="null" label="尚未建档" />
                      <StatusTag v-if="entryDetail" :status="entryDetail.attemptType" />
                      <StatusTag
                        v-if="entryStudentRow.exemptionStatus"
                        :status="entryStudentRow.exemptionStatus"
                        :label="exemptionStatusLabel(entryStudentRow.exemptionStatus)"
                      />
                    </div>
                  </div>
                  <el-button v-if="entryDetail" text type="primary" @click="goTestDetail(entryDetail.id)">
                    完整评分与复核页
                  </el-button>
                </div>

                <div v-if="entryApprovedExempt" class="entry-blocked">
                  <el-icon><Warning /></el-icon>
                  <div>
                    <strong>该生免测申请已批准，无需录入成绩</strong>
                    <p>免测通过的学生不计入应测人数，系统也会拒绝为其保存成绩或发布体测结果。</p>
                  </div>
                </div>

                <StatePanel v-else-if="entryLoading" type="loading" compact title="正在读取该生已有草稿" />

                <template v-else>
                  <div v-if="!entryDetail" class="attempt-row">
                    <div>
                      <strong>建档类型</strong>
                      <small v-if="batch.status === 'CLOSED'">批次已关闭，只能创建补测记录。</small>
                      <small v-else>常规缺考学生可选择“补测”，补测发布后将替代旧的当前版本。</small>
                    </div>
                    <el-radio-group v-model="entryAttempt" :disabled="batch.status === 'CLOSED'">
                      <el-radio-button value="REGULAR" :disabled="batch.status === 'CLOSED'">常规体测</el-radio-button>
                      <el-radio-button value="MAKEUP">补测</el-radio-button>
                    </el-radio-group>
                  </div>

                  <div v-if="entryDetail && !entryEditable" class="entry-readonly">
                    <div class="grow">
                      <strong>当前状态为“{{ STATUS_LABELS[entryDetail.status] || entryDetail.status }}”，录入值已只读</strong>
                      <p>请进入详情页查看计算过程、报告预览，或执行复核、发布与更正修订。</p>
                    </div>
                    <el-button type="primary" @click="goTestDetail(entryDetail.id)">进入详情页</el-button>
                  </div>

                  <div class="entry-items" :class="{ 'entry-items--disabled': !entryEditable }">
                    <div
                      v-for="item in baseItems"
                      :key="item.code"
                      class="entry-item"
                      :class="{ 'entry-item--invalid': entryFieldErrors[item.code] || entryFieldErrors[`${item.code}.unit`] }"
                    >
                      <div class="entry-item__head">
                        <div>
                          <strong>{{ item.name }}</strong>
                          <code class="mono">{{ item.code }}</code>
                        </div>
                        <span class="entry-item__unit">单位 {{ item.unit }}</span>
                      </div>
                      <el-input
                        v-model="entryValues[item.code]"
                        size="large"
                        :disabled="!entryEditable || !!entryAction || missingBusy"
                        inputmode="decimal"
                        :placeholder="precisionHint(item, batch.ruleSetCode)"
                        :aria-label="`${item.name}原始值`"
                        @input="clearEntryFieldError(item.code)"
                      >
                        <template #append>{{ item.unit }}</template>
                      </el-input>
                      <small
                        v-if="entryFieldErrors[item.code] || entryFieldErrors[`${item.code}.unit`]"
                        class="entry-item__error"
                      >
                        {{ entryFieldErrors[item.code] || entryFieldErrors[`${item.code}.unit`] }}
                      </small>
                      <small v-else class="entry-item__hint">
                        {{ precisionHint(item, batch.ruleSetCode) }}。{{
                          batch.ruleSetCode === 'GB_2014'
                            ? (item.description || '按正式国标评分规则判定，单位固定。')
                            : '按本批次演示规则判定，单位固定。'
                        }}
                      </small>
                    </div>
                  </div>

                  <div v-if="derivedItems.length" class="derived-hint">
                    <strong>派生指标（由系统自动计算）</strong>
                    <span v-for="item in derivedItems" :key="item.code">{{ item.name }}（{{ item.code }}）</span>
                  </div>

                  <div v-if="entryError" class="form-error" role="alert">
                    <strong>{{ entryError }}</strong>
                  </div>

                  <div v-if="entryDetail && entryDetail.total !== null" class="entry-saved">
                    <div>
                      <span>已保存评分结果</span>
                      <strong class="num">{{ formatScore(entryDetail.total) }} 分</strong>
                      <small v-if="entryDetail.grade">等级 {{ entryDetail.grade }}</small>
                      <small v-else-if="entryDetail.isDemo">模拟数据，非正式标准</small>
                    </div>
                    <el-button type="primary" plain @click="goTestDetail(entryDetail.id)">查看拆解 / 生成报告 / 复核</el-button>
                  </div>
                  <div v-else-if="entryDetail" class="entry-saved entry-saved--draft">
                    <div>
                      <span>草稿已保存</span>
                      <strong>尚未完成评分</strong>
                      <small>补全必测项目后点击“保存并计算评分”。</small>
                    </div>
                    <el-button plain @click="goTestDetail(entryDetail.id)">进入详情页</el-button>
                  </div>

                  <div v-if="entryEditable" class="entry-actions">
                    <el-button plain :disabled="!!entryAction || missingBusy" @click="resetEntryValues">重置填写</el-button>
                    <el-button
                      type="primary"
                      plain
                      :loading="entryAction === 'save'"
                      :disabled="!!entryAction || missingBusy"
                      @click="saveEntry(false)"
                    >
                      保存草稿
                    </el-button>
                    <el-button
                      type="primary"
                      :loading="entryAction === 'score'"
                      :disabled="!!entryAction || missingBusy"
                      @click="saveEntry(true)"
                    >
                      保存并计算评分
                    </el-button>
                  </div>
                </template>
              </template>
            </section>

            <aside class="entry-side">
              <section class="hc-card side-card">
                <div class="section-head">
                  <div>
                    <h3>本批次评分项目</h3>
                    <p>规则 {{ batch.ruleSetCode }} v{{ batch.ruleSetVersion }} · 学生分组 {{ entryGroupCode || '—' }}</p>
                    <p v-if="ruleSetLoading" class="item-spec__note">正在读取当前规则集的权重占比…</p>
                    <p v-else-if="ruleSetFailed" class="item-spec__note">规则明细加载失败，权重占比暂显示“—”，不影响录入与评分。</p>
                    <p v-if="entryStudentRow && !baseItems.length">该生分组无匹配项目，请核对性别、年级及规则集。</p>
                  </div>
                  <div class="section-head__side">
                    <PageHelpTip
                      label="评分项目说明"
                      :content="`项目来源于当前批次绑定的规则集，从考核数据字典 items 选配。未纳入规则集的项目不出现在录入表单。权重占比按当前规则集与学生分组（${entryGroupCode || '—'}）的规则配置读取：同一项目在不同规则集或分组下权重占比可能不同，权重随规则集/分组配置，不在项目字典中维护。`"
                    />
                  </div>
                </div>
                <ul class="item-spec">
                  <li v-for="item in entryItems" :key="item.code" :class="{ derived: item.derived }">
                    <div class="item-spec__name">
                      <strong>{{ item.name }}</strong>
                      <code class="mono">{{ item.code }}</code>
                    </div>
                    <div class="item-spec__meta">
                      <span>{{ item.derived ? '派生指标' : `录入单位：${item.unit}` }}</span>
                      <span
                        class="item-spec__weight"
                        :class="{ 'item-spec__weight--missing': weightByItemCode.get(item.code) === undefined }"
                        :data-testid="`item-weight-${item.code}`"
                      >
                        权重占比 {{ formatWeight(weightByItemCode.get(item.code)) }}
                      </span>
                    </div>
                  </li>
                </ul>
                <p class="item-spec__foot">
                  无法测试请使用“因故 / 无法测试”留空待补测，或申请免测后到“免测审核”处理；严禁 0 分替代缺项。
                </p>
              </section>

              <div class="demo-strip">
                <el-icon><EditPen /></el-icon>
                <span>计时以秒（s）录入，距离以厘米（cm）录入；单位不符会直接报错，不会静默换算。</span>
              </div>
            </aside>
          </div>
        </el-tab-pane>

        <!-- ============ CSV 导入 ============ -->
        <el-tab-pane label="CSV 导入" name="import">
          <div class="import-grid">
            <section class="hc-card hc-card--padded">
              <div class="section-head">
                <div>
                  <h3>上传 CSV 预检与确认导入</h3>
                </div>
                <div class="section-head__side">
                  <PageHelpTip
                    label="导入说明"
                    content="先预检再确认：预检列出每个错误所在行号；确认导入具备幂等性，同一预检编号重复提交只产生一组明细。"
                  />
                  <el-button plain :icon="Download" :loading="templateLoading" @click="downloadTemplate">下载空白模板</el-button>
                </div>
              </div>

              <div v-if="batch.status === 'CLOSED'" class="entry-blocked">
                <el-icon><Warning /></el-icon>
                <div>
                  <strong>批次已关闭，不能导入 CSV</strong>
                  <p>如需为缺考学生补录，请在“逐条录入”中创建补测记录。</p>
                </div>
              </div>

              <template v-else>
                <div
                  class="dropzone"
                  :class="{ 'dropzone--over': dragOver, 'dropzone--disabled': previewLoading }"
                  role="button"
                  tabindex="0"
                  @click="triggerFilePick"
                  @keyup.enter="triggerFilePick"
                  @dragover.prevent="dragOver = true"
                  @dragleave.prevent="dragOver = false"
                  @drop.prevent="onDrop"
                >
                  <span class="dropzone__icon"><el-icon><UploadFilled /></el-icon></span>
                  <div>
                    <strong>{{ previewLoading ? '正在解析并预检…' : '点击选择或拖拽 CSV 文件到此处' }}</strong>
                    <small>UTF-8 编码，表头必须为 student_login,item_code,value,unit；文件不超过 1 MB。数值精度按“{{ precisionMode }}”校验。</small>
                  </div>
                  <input
                    ref="fileInput"
                    type="file"
                    accept=".csv,text/csv"
                    class="dropzone__input"
                    @change="onFileInputChange"
                  />
                </div>

                <div v-if="importFile" class="import-file">
                  <el-icon><Files /></el-icon>
                  <span class="grow">{{ importFile.name }}（{{ (importFile.size / 1024).toFixed(1) }} KB）</span>
                  <el-button text size="small" @click="resetImport">重新选择</el-button>
                </div>

                <div v-if="previewError" class="form-error" role="alert">
                  <strong>{{ previewError }}</strong>
                </div>

                <StatePanel v-if="previewLoading" type="loading" compact title="正在预检 CSV" description="逐行校验字段、单位、精度、重复行与已有成绩状态。" />

                <template v-else-if="preview">
                  <div class="preview-summary" :class="`preview-summary--${preview.status.toLowerCase()}`">
                    <div class="preview-summary__status">
                      <StatusTag :status="preview.status" />
                      <strong>{{ preview.status === 'READY' ? '预检通过，可确认导入' : '预检未通过，请修正后重新上传' }}</strong>
                    </div>
                    <div class="preview-summary__nums">
                      <span>数据行 <b class="num">{{ preview.totalRows }}</b></span>
                      <span>可导入 <b class="num">{{ preview.validRows }}</b></span>
                      <span>错误 <b class="num">{{ preview.errorCount }}</b></span>
                    </div>
                    <div class="preview-summary__meta">
                      <span>预检编号 <code class="mono">{{ preview.previewId }}</code></span>
                      <span>文件摘要 <code class="mono break" title="SHA-256">{{ preview.digest }}</code></span>
                      <span>有效期至 {{ formatDateTime(preview.expiresAt) }}</span>
                    </div>
                  </div>

                  <div v-if="groupedErrors.length" class="preview-errors">
                    <h4>按行错误清单（{{ groupedErrors.length }} 行有问题）</h4>
                    <div v-for="group in groupedErrors" :key="group.rowNumber" class="error-row">
                      <span class="error-row__line">第 {{ group.rowNumber }} 行</span>
                      <div class="error-row__items">
                        <div v-for="(err, i) in group.items" :key="i" class="error-row__item">
                          <span class="error-row__field mono">{{ csvFieldLabels[err.field] || err.field }}</span>
                          <p>{{ err.message }}</p>
                          <small v-if="err.relatedRowNumbers && err.relatedRowNumbers.length > 1">
                            涉及行号：第 {{ err.relatedRowNumbers.join('、') }} 行
                          </small>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div v-if="preview.rows.length" class="preview-rows">
                    <h4>预检通过的数据行（{{ preview.rows.length }} 行）</h4>
                    <div class="table-shell">
                      <el-table :data="preview.rows" size="small" style="width: 100%">
                        <el-table-column prop="rowNumber" label="行号" width="72" />
                        <el-table-column label="学生" min-width="160">
                          <template #default="{ row }">{{ row.studentName }} <span class="muted mono">{{ row.studentLogin }}</span></template>
                        </el-table-column>
                        <el-table-column label="项目" min-width="150">
                          <template #default="{ row }">{{ row.itemName }} <span class="muted mono">{{ row.itemCode }}</span></template>
                        </el-table-column>
                        <el-table-column label="原始值" width="110" align="right">
                          <template #default="{ row }"><span class="num">{{ displayMeasurement(row.itemCode, row.value) }} {{ row.unit }}</span></template>
                        </el-table-column>
                      </el-table>
                    </div>
                  </div>

                  <div v-if="commitError" class="form-error" role="alert"><strong>{{ commitError }}</strong></div>

                  <div v-if="commitResult" class="commit-success">
                    <div class="commit-success__icon"><el-icon><Check /></el-icon></div>
                    <div>
                      <strong>{{ commitResult.replayed ? '重复提交同一预检编号：已返回原导入结果' : '确认导入成功' }}</strong>
                      <p>
                        新建草稿 {{ commitResult.createdTests }} 份，追加草稿 {{ commitResult.updatedTests }} 份，导入明细
                        {{ commitResult.importedRows }} 行。同一预检编号再次提交不会产生重复明细。
                      </p>
                      <div class="commit-success__actions">
                        <el-button type="primary" plain @click="activeTab = 'roster'">查看学生名单</el-button>
                        <el-button plain @click="resetImport">继续导入其他文件</el-button>
                      </div>
                    </div>
                  </div>

                  <div v-else-if="preview.status === 'READY'" class="preview-actions">
                    <el-button plain @click="resetImport">重新选择文件</el-button>
                    <el-button type="primary" :loading="commitLoading" @click="confirmImport">确认导入（仅一次生效）</el-button>
                  </div>
                </template>
              </template>
            </section>

            <aside class="entry-side">
              <section class="hc-card side-card">
                <div class="section-head">
                  <div>
                    <h3>CSV 格式与校验规则</h3>
                  </div>
                  <div class="section-head__side">
                    <PageHelpTip
                      label="模板说明"
                      content="模板与示例文件均使用虚构数据。"
                    />
                  </div>
                </div>
                <ul class="help-list">
                  <li><b>表头固定</b><span><code>student_login,item_code,value,unit</code>，顺序不可调整。</span></li>
                  <li><b>账号归属</b><span>学生必须属于本批次班级且账号启用，否则按行报错。</span></li>
                  <li><b>项目与单位</b><span>只能填写本分组必测项目；单位必须与规则一致（如 cm），填 m 会提示修正并禁止静默换算。</span></li>
                  <li data-testid="csv-precision-mode">
                    <b>数值精度</b>
                    <span>
                      <strong>{{ precisionMode }}</strong>：{{
                        batch.ruleSetCode === 'GB_2014'
                          ? '原始值最多两位有效小数；评分按国标进位/取整（run50 第二位非零进位，其余四舍五入，整数项目舍去小数取整）。'
                          : '原始值最多两位小数；按演示规则判定，不执行国标进位/取整。'
                      }}下方按项目列出具体数值要求。
                    </span>
                  </li>
                  <li v-for="item in batch.requiredItems.filter(i => !i.derived)" :key="item.code">
                    <b>{{ item.name }}（{{ item.unit }}）</b><span>{{ precisionHint(item, batch.ruleSetCode) }}</span>
                  </li>
                  <li><b>重复冲突</b><span>同一学生同一项目重复出现时，预检会返回所有涉及行号。</span></li>
                  <li><b>已有成绩</b><span>已发布/已复核成绩不能直接导入；仅可追加到草稿，且不能与草稿已有值冲突。</span></li>
                </ul>
                <div class="sample-links">
                  <a href="/examples/demo_scores.csv" download>下载有效示例 CSV</a>
                  <a href="/examples/demo_scores_errors.csv" download>下载含错示例 CSV（单位 m / 重复行）</a>
                </div>
              </section>
            </aside>
          </div>
        </el-tab-pane>

        <!-- ============ 免测审核 ============ -->
        <el-tab-pane name="exemptions">
          <template #label>
            免测审核
            <span v-if="pendingExemptionCount > 0" class="tab-badge">{{ pendingExemptionCount }}</span>
          </template>
          <section class="hc-card hc-card--padded">
            <div class="table-toolbar">
              <div class="table-toolbar__left">
                <el-radio-group v-model="exemptionFilter">
                  <el-radio-button value="ALL">全部</el-radio-button>
                  <el-radio-button value="PENDING">待审核</el-radio-button>
                  <el-radio-button value="APPROVED">已批准</el-radio-button>
                  <el-radio-button value="REJECTED">已驳回</el-radio-button>
                </el-radio-group>
                <span class="table-toolbar__count">{{ filteredExemptions.length }} 条申请</span>
              </div>
              <div class="table-toolbar__right">
                <PageHelpTip
                  label="免测说明"
                  content="免测申请由学生本人在个人首页提交，仅本人、本班授权教师与管理员可见。批准后学生按免测处理，不计入应测人数，且系统会拒绝其体测评分与发布。"
                />
              </div>
            </div>

            <StatePanel
              v-if="filteredExemptions.length === 0"
              type="empty"
              compact
              title="暂无记录"
              description="调整筛选条件后重试；学生提交免测申请后会显示在这里。"
            />

            <div v-else class="table-shell">
              <el-table :data="filteredExemptions" style="width: 100%">
                <el-table-column label="学生" min-width="150">
                  <template #default="{ row }">
                    <strong>{{ row.studentName }}</strong>
                    <div class="muted mono">{{ row.studentLogin }}</div>
                  </template>
                </el-table-column>
                <el-table-column label="免测原因" min-width="230">
                  <template #default="{ row }"><span class="reason-text reason-text--wrap">{{ row.reason }}</span></template>
                </el-table-column>
                <el-table-column label="状态" min-width="110">
                  <template #default="{ row }">
                    <StatusTag :status="row.status" :label="exemptionLabel(row.status)" />
                  </template>
                </el-table-column>
                <el-table-column label="申请 / 审核信息" min-width="210">
                  <template #default="{ row }">
                    <div class="review-meta">
                      <span>申请：{{ row.appliedByName || '学生本人' }} · {{ formatDateTime(row.createdAt) }}</span>
                      <span v-if="row.reviewedAt">
                        审核：{{ row.reviewedByName || '—' }} · {{ formatDateTime(row.reviewedAt) }}
                      </span>
                      <span v-if="row.reviewComment" class="review-meta__comment">意见：{{ row.reviewComment }}</span>
                    </div>
                  </template>
                </el-table-column>
                <el-table-column label="操作" min-width="160" fixed="right">
                  <template #default="{ row }">
                    <div v-if="row.status === 'PENDING'" class="table-actions">
                      <el-button type="primary" link :icon="Check" @click="openReview(row, true)">批准</el-button>
                      <el-button type="danger" link :icon="Close" @click="openReview(row, false)">驳回</el-button>
                    </div>
                    <span v-else class="muted">已处理</span>
                  </template>
                </el-table-column>
              </el-table>
            </div>
          </section>
        </el-tab-pane>

        <!-- ============ EXAM-03 成绩申诉 ============ -->
        <el-tab-pane name="appeals">
          <template #label>
            成绩申诉
            <span v-if="pendingAppealCount > 0" class="tab-badge">{{ pendingAppealCount }}</span>
          </template>
          <section class="hc-card hc-card--padded">
            <div class="table-toolbar">
              <div class="table-toolbar__left">
                <el-select v-model="appealStatusFilter" style="width: 150px" aria-label="申诉状态筛选" data-testid="appeal-status-filter">
                  <el-option label="全部状态" value="ALL" />
                  <el-option label="待处理" value="PENDING" />
                  <el-option label="已受理" value="ACCEPTED" />
                  <el-option label="已驳回" value="REJECTED" />
                  <el-option label="已撤回" value="WITHDRAWN" />
                  <el-option label="已更正" value="CORRECTED" />
                </el-select>
                <el-input
                  v-model="appealKeyword"
                  placeholder="搜索学生姓名或学号"
                  clearable
                  :prefix-icon="Search"
                  style="width: 230px"
                />
                <span class="table-toolbar__count">{{ appeals.length }} 条申诉</span>
              </div>
              <div class="table-toolbar__right">
                <PageHelpTip
                  label="成绩申诉说明"
                  content="学生仅可在成绩公示期内对本人当前已发布成绩提交一次申诉；待处理申诉可撤回。教师受理后将创建新的草稿更正修订，需继续完成评分、复核与发布；更正修订发布后原申诉自动办结并通知学生。"
                />
                <el-button plain :icon="RefreshRight" :loading="appealLoading" @click="loadAppeals">刷新</el-button>
              </div>
            </div>

            <StatePanel v-if="appealLoading" type="loading" compact title="正在加载成绩申诉" />
            <StatePanel
              v-else-if="appealError"
              type="error"
              compact
              title="成绩申诉加载失败"
              :description="appealError"
              @retry="loadAppeals"
            />
            <StatePanel
              v-else-if="appeals.length === 0"
              type="empty"
              compact
              title="暂无成绩申诉"
              description="学生提交成绩复核申请后会显示在这里；可调整状态或关键词筛选。"
            />

            <div v-else class="table-shell">
              <el-table :data="appeals" style="width: 100%">
                <el-table-column label="学生" min-width="140">
                  <template #default="{ row }">
                    <strong>{{ row.studentName || '—' }}</strong>
                    <div class="muted mono">{{ row.studentLogin }}</div>
                  </template>
                </el-table-column>
                <el-table-column label="成绩" min-width="170">
                  <template #default="{ row }">
                    <div class="appeal-score-cell">
                      <strong class="num">{{ formatScore(row.total) }} 分</strong>
                      <span v-if="row.grade" class="muted">{{ row.grade }}</span>
                      <span class="muted">修订 {{ row.testRevision }} · {{ STATUS_LABELS[row.attemptType] || row.attemptType }}</span>
                    </div>
                  </template>
                </el-table-column>
                <el-table-column label="申诉理由" min-width="240">
                  <template #default="{ row }">
                    <el-tooltip
                      :content="row.reason"
                      placement="top"
                      :show-after="300"
                      :popper-style="{ maxWidth: 'min(420px, calc(100vw - 32px))', overflowWrap: 'anywhere', whiteSpace: 'normal' }"
                    >
                      <span class="reason-text appeal-reason-text">{{ row.reason }}</span>
                    </el-tooltip>
                  </template>
                </el-table-column>
                <el-table-column label="状态" min-width="100">
                  <template #default="{ row }">
                    <StatusTag :status="row.status" :label="appealStatusLabel(row.status)" />
                  </template>
                </el-table-column>
                <el-table-column label="提交 / 处理信息" min-width="220">
                  <template #default="{ row }">
                    <div class="review-meta">
                      <span>提交：{{ formatDateTime(row.createdAt) }}</span>
                      <span v-if="row.resolvedAt">
                        处理：{{ row.resolvedByName || '—' }} · {{ formatDateTime(row.resolvedAt) }}
                      </span>
                      <span v-if="row.resolutionNote" class="review-meta__comment">意见：{{ row.resolutionNote }}</span>
                    </div>
                  </template>
                </el-table-column>
                <el-table-column label="操作" min-width="190" fixed="right">
                  <template #default="{ row }">
                    <div v-if="row.status === 'PENDING'" class="table-actions">
                      <el-button type="primary" link :icon="Check" @click="openAppealAction(row, 'accept')">受理更正</el-button>
                      <el-button type="danger" link :icon="Close" @click="openAppealAction(row, 'reject')">驳回</el-button>
                    </div>
                    <div v-else-if="row.status === 'ACCEPTED'" class="table-actions">
                      <el-button type="primary" link :icon="EditPen" @click="goAppealRevision(row)">去处理修订</el-button>
                    </div>
                    <div v-else-if="row.status === 'CORRECTED' && row.revisionTestId" class="table-actions">
                      <el-button type="primary" link @click="goAppealRevision(row)">查看更正成绩</el-button>
                    </div>
                    <span v-else class="muted">只读</span>
                  </template>
                </el-table-column>
              </el-table>
            </div>
          </section>
        </el-tab-pane>
      </el-tabs>
    </template>

    <!-- 免测审核对话框 -->
    <el-dialog
      v-model="reviewDialog"
      :title="reviewApproved ? '批准免测申请' : '驳回免测申请'"
      width="min(520px, 94vw)"
      destroy-on-close
    >
      <div v-if="reviewTarget" class="review-target">
        <div>
          <strong>{{ reviewTarget.studentName }}</strong>
          <span class="mono">{{ reviewTarget.studentLogin }}</span>
        </div>
        <p>申请原因：{{ reviewTarget.reason }}</p>
      </div>
      <div v-if="reviewError" class="dialog-error" role="alert">{{ reviewError }}</div>
      <el-form ref="reviewFormRef" :model="reviewForm" :rules="reviewRules" label-position="right" label-width="96px">
        <el-form-item :label="reviewApproved ? '审核意见' : '驳回原因'" prop="comment" :required="!reviewApproved">
          <el-input
            v-model="reviewForm.comment"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
            :placeholder="reviewApproved ? '可补充说明，例如：材料齐全，同意免测。' : '请说明驳回原因，便于学生补正或联系教师。'"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="reviewDialog = false">取消</el-button>
        <el-button :type="reviewApproved ? 'primary' : 'danger'" :loading="reviewSubmitting" @click="submitReview">
          {{ reviewApproved ? '确认批准' : '确认驳回' }}
        </el-button>
      </template>
    </el-dialog>

    <!-- EXAM-03 成绩申诉处理对话框 -->
    <el-dialog
      v-model="appealActionDialog"
      :title="appealActionMode === 'accept' ? '受理成绩申诉并创建更正修订' : '驳回成绩申诉'"
      width="min(540px, 94vw)"
      destroy-on-close
    >
      <div class="appeal-action-dialog">
        <p v-if="appealActionTarget" class="appeal-action-dialog__summary">
          学生：<strong>{{ appealActionTarget.studentName || '—' }}</strong>
          <span class="mono">{{ appealActionTarget.studentLogin }}</span>
          · 成绩 {{ formatScore(appealActionTarget.total) }} 分
          <template v-if="appealActionTarget.grade">（{{ appealActionTarget.grade }}）</template>
        </p>
        <p class="appeal-action-dialog__reason">
          <span>申诉理由：</span>{{ appealActionTarget?.reason }}
        </p>
        <p v-if="appealActionMode === 'accept'" class="appeal-action-dialog__hint">
          受理后将创建一条 DRAFT 更正修订并进入评分、复核、发布流程；申诉变为“已受理”，待更正修订发布后自动办结为“已更正”并通知学生。
          若该生已有进行中的更正修订，本次受理会被拒绝且申诉保持待处理。
        </p>
        <p v-else class="appeal-action-dialog__hint">
          驳回后维持原成绩，申诉变为“已驳回”并通知学生；驳回意见将展示给学生。
        </p>
        <label class="appeal-action-dialog__label" for="appeal-action-note">
          处理意见（2~500 字，必填）
        </label>
        <el-input
          id="appeal-action-note"
          v-model="appealActionNote"
          type="textarea"
          :rows="4"
          maxlength="500"
          show-word-limit
          resize="vertical"
          :placeholder="appealActionMode === 'accept' ? '例如：同意受理，将核对原始记录并更正成绩。' : '例如：原始记录与成绩一致，维持原成绩。'"
        />
        <div class="appeal-action-dialog__meta">已输入 {{ appealActionNoteLength }} 字（2~500 字）</div>
        <p v-if="appealActionError" class="appeal-action-dialog__error" role="alert">{{ appealActionError }}</p>
      </div>
      <template #footer>
        <el-button @click="appealActionDialog = false">取消</el-button>
        <el-button
          :type="appealActionMode === 'accept' ? 'primary' : 'danger'"
          :loading="appealActionSubmitting"
          :disabled="!appealActionNoteValid"
          @click="submitAppealAction"
        >
          {{ appealActionMode === 'accept' ? '确认受理并创建修订' : '确认驳回' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.batch-hero {
  padding: 24px 28px 22px;
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.batch-hero__tags {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.rule-chip {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-secondary);
  background: var(--color-bg-muted);
  border: 0;
  padding: 2px 9px;
  border-radius: var(--radius-xl);
}

.batch-hero__desc {
  margin-top: 9px;
  max-width: 900px;
  font-size: var(--text-xs);
  line-height: 1.7;
  color: var(--color-text-tertiary);
}

.batch-hero__closed {
  margin-top: 10px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  background: var(--color-warning-soft);
  border: 0;
  border-left: 3px solid var(--color-warning-border);
  color: var(--color-warning);
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1.6;
}

/* 主数据区：应测人数作为视觉重心，其余三项紧凑排列，避免四列等宽堆叠 */
.stats-grid {
  display: grid;
  grid-template-columns: 1.35fr repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.stat {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 14px 16px 12px;
  border-radius: var(--radius-lg);
  border: 0;
  background: var(--color-bg-muted);
  overflow: hidden;
}

.stat::before {
  content: '';
  position: absolute;
  left: 0;
  top: 14px;
  bottom: 14px;
  width: 3px;
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  background: var(--stat-color, var(--color-primary));
}

.stat span {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.stat strong {
  font-size: var(--text-2xl);
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: -0.03em;
  color: var(--stat-color, var(--color-primary-hover));
}

.stat small {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.stat--primary {
  --stat-color: var(--color-primary);
}

.stat--success {
  --stat-color: var(--color-success);
}

.stat--accent {
  --stat-color: var(--color-warning);
}

.stat--warn {
  --stat-color: var(--color-warning);
}

.stats-sub {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 20px;
  padding-top: 12px;
  border-top: 1px solid var(--color-border);
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.stats-sub b {
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  margin-left: 3px;
}

.batch-tabs :deep(.el-tabs__header) {
  margin-bottom: 18px;
}

.batch-tabs :deep(.el-tabs__content) {
  overflow: visible;
}

.tab-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  margin-left: 5px;
  padding: 0 5px;
  border-radius: var(--radius-xl);
  background: var(--color-danger);
  color: var(--color-bg-surface);
  font-size: var(--text-2xs);
  font-weight: 600;
  line-height: 1;
}

.table-toolbar {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.table-toolbar__left,
.table-toolbar__right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.table-toolbar__count {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.roster-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: -4px 0 14px;
  padding: 8px 11px;
  border-radius: var(--radius-md);
  background: var(--color-warning-soft);
  border: 0;
  border-left: 3px solid var(--color-warning-border);
  color: var(--color-warning);
  font-size: var(--text-2xs);
  line-height: 1.6;
}

.roster-note .el-icon {
  flex: none;
  margin-top: 3px;
}

.roster-note span {
  min-width: 0;
  overflow-wrap: anywhere;
}

.batch-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.student-cell {
  display: flex;
  align-items: center;
  gap: 10px;
}

.student-cell__avatar {
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: var(--radius-xl);
  background: var(--color-primary-soft);
  color: var(--color-primary-hover);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-weight: 600;
  font-size: var(--text-base);
}

.student-cell div {
  display: flex;
  flex-direction: column;
  line-height: 1.4;
}

.student-cell strong {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
}

.student-cell small {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.status-cell {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.score-cell {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-primary-hover);
}

/* -------- entry -------- */
.entry-grid,
.import-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.75fr) minmax(280px, 0.8fr);
  gap: 18px;
  align-items: start;
}

.precision-banner {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 10px;
  padding: 10px 12px;
  margin-bottom: 14px;
  border-radius: var(--radius-md);
  border: 0;
  border-left: 3px solid var(--color-border);
  font-size: var(--text-xs);
  line-height: 1.6;
}

.precision-banner--demo {
  background: var(--color-warning-soft);
  border-left-color: var(--color-warning-border);
  color: var(--color-warning);
}

.precision-banner--formal {
  background: var(--color-primary-soft);
  border-left-color: var(--color-primary-border);
  color: var(--color-primary-hover);
}

.precision-banner__tag {
  flex: none;
  padding: 2px 8px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-surface);
  color: var(--color-text-secondary);
  font-size: var(--text-2xs);
  font-weight: 600;
}

.precision-banner strong {
  font-size: var(--text-sm);
  font-weight: 600;
}

.precision-banner small {
  flex: 1 1 100%;
  min-width: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-2xs);
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.entry-picker {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 16px;
}

.entry-picker label {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.entry-strip {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  margin-bottom: 14px;
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  border: 0;
}

.entry-group {
  display: inline-block;
  margin-inline-start: 8px;
  color: var(--color-text-secondary);
}

.entry-strip strong {
  font-size: var(--text-base);
  color: var(--color-text-primary);
}

.entry-strip strong small {
  font-weight: 500;
  color: var(--color-text-tertiary);
  margin-left: 4px;
}

.entry-strip__tags {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
  margin-top: 4px;
}

.entry-blocked {
  display: flex;
  gap: 10px;
  padding: 14px 16px;
  border-radius: var(--radius-md);
  background: var(--color-warning-soft);
  border: 0;
  border-left: 3px solid var(--color-warning-border);
  color: var(--color-warning);
  line-height: 1.65;
}

.entry-blocked .el-icon {
  flex: none;
  margin-top: 3px;
  font-size: var(--text-md);
}

.entry-blocked strong {
  font-size: var(--text-sm);
}

.entry-blocked p {
  font-size: var(--text-xs);
}

.attempt-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 14px;
  margin-bottom: 14px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border-strong);
}

.attempt-row div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.attempt-row strong {
  font-size: var(--text-sm);
}

.attempt-row small {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.entry-readonly {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  margin-bottom: 14px;
  border-radius: var(--radius-xl);
  background: var(--color-info-soft);
  border: 1px solid var(--color-info-border);
  color: var(--color-info);
}

.entry-readonly strong {
  font-size: var(--text-sm);
}

.entry-readonly p {
  margin-top: 2px;
  font-size: var(--text-xs);
  line-height: 1.6;
}

.entry-items {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.entry-items--disabled {
  opacity: 0.75;
}

.entry-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px;
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-border);
  background: var(--color-bg-surface);
}

.entry-item--invalid {
  border-color: var(--color-danger-border);
  background: var(--color-danger-soft);
}

.entry-item__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.entry-item__head strong {
  font-size: var(--text-base);
  color: var(--color-text-primary);
}

.entry-item__head code {
  margin-left: 6px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  background: var(--color-bg-muted);
  padding: 1px 6px;
  border-radius: var(--radius-md);
}

.entry-item__unit {
  flex: none;
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--color-primary-hover);
  background: var(--color-primary-soft);
  padding: 2px 8px;
  border-radius: var(--radius-xl);
}

.entry-item__hint {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  line-height: 1.55;
}

.entry-item__error {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-danger);
  line-height: 1.5;
}

.derived-hint {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: var(--radius-xl);
  background: var(--color-info-soft);
  border: 1px solid var(--color-info-border);
  color: var(--color-info);
  font-size: var(--text-xs);
}

.derived-hint strong {
  width: 100%;
  font-size: var(--text-xs);
}

.derived-hint span {
  padding: 1px 8px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-surface);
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

.entry-saved {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: var(--radius-xl);
  background: var(--color-primary-soft);
  border: 1px solid var(--color-primary-border);
}

.entry-saved div {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.entry-saved span {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.entry-saved strong {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-primary-hover);
}

.entry-saved small {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.entry-saved--draft {
  background: var(--color-bg-muted);
  border-color: var(--color-border);
}

.entry-saved--draft strong {
  font-size: var(--text-base);
  color: var(--color-text-primary);
}

.entry-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--color-border);
}

.entry-side {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.side-card {
  padding: 18px 18px 16px;
}

.item-spec {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.item-spec li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 10px;
  padding: 9px 11px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
}

.item-spec__name {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}

.item-spec__meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  margin-left: auto;
  max-width: 100%;
  text-align: right;
}

.item-spec__meta > span {
  font-size: var(--text-2xs);
  line-height: 1.45;
  color: var(--color-text-tertiary);
  white-space: nowrap;
}

.item-spec__meta > .item-spec__weight {
  font-weight: 600;
  color: var(--color-primary-hover);
  font-variant-numeric: tabular-nums;
}

.item-spec__meta > .item-spec__weight--missing {
  font-weight: 500;
  color: var(--color-text-tertiary);
}

.item-spec strong {
  font-size: var(--text-sm);
}

.item-spec code {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.item-spec__note {
  color: var(--color-warning) !important;
  font-size: var(--text-2xs) !important;
  line-height: 1.55;
}

.item-spec__foot {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--color-border);
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  line-height: 1.65;
}

.item-spec li.derived {
  background: var(--color-info-soft);
  border-color: var(--color-info-border);
}

/* -------- import -------- */
.dropzone {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 20px;
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-border-strong);
  background: var(--color-bg-muted);
  cursor: pointer;
  transition: border-color var(--motion-fast), background-color var(--motion-fast);
}

.dropzone:hover,
.dropzone--over {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
}

.dropzone--disabled {
  pointer-events: none;
  opacity: 0.7;
}

.dropzone__icon {
  flex: none;
  width: 48px;
  height: 48px;
  border-radius: var(--radius-xl);
  background: var(--color-primary-soft);
  color: var(--color-primary-hover);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: var(--text-xl);
}

.dropzone div {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.dropzone strong {
  font-size: var(--text-base);
  color: var(--color-text-primary);
}

.dropzone small {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.6;
}

.dropzone__input {
  display: none;
}

.import-file {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  padding: 8px 12px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.preview-summary {
  margin-top: 16px;
  padding: 14px 16px;
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-border);
  background: var(--color-bg-muted);
}

.preview-summary--ready {
  background: var(--color-primary-soft);
  border-color: var(--color-primary-border);
}

.preview-summary--invalid {
  background: var(--color-bg-muted);
  border-color: var(--color-danger-border);
}

.preview-summary__status {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.preview-summary__status strong {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
}

.preview-summary__nums {
  display: flex;
  gap: 18px;
  flex-wrap: wrap;
  margin-top: 10px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.preview-summary__nums b {
  font-size: var(--text-md);
  color: var(--color-text-primary);
  margin-left: 3px;
}

.preview-summary__meta {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-top: 10px;
  padding-top: 9px;
  border-top: 1px solid var(--color-border-strong);
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  line-height: 1.6;
}

.preview-summary__meta code {
  font-size: var(--text-2xs);
  color: var(--color-text-secondary);
  background: var(--color-bg-muted);
  padding: 1px 5px;
  border-radius: var(--radius-sm);
}

.preview-summary__meta code.break {
  word-break: break-all;
}

.preview-errors {
  margin-top: 16px;
}

.preview-errors h4,
.preview-rows h4 {
  margin: 0 0 10px;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}

.error-row {
  display: flex;
  gap: 12px;
  padding: 10px 12px;
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-danger-border);
  background: var(--color-bg-surface);
  margin-bottom: 8px;
}

.error-row__line {
  flex: none;
  align-self: flex-start;
  padding: 3px 9px;
  border-radius: var(--radius-xl);
  background: var(--color-danger);
  color: var(--color-bg-surface);
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  font-weight: 600;
  white-space: nowrap;
}

.error-row__items {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.error-row__item {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}

.error-row__field {
  flex: none;
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--color-danger);
  background: var(--color-danger-soft);
  padding: 1px 6px;
  border-radius: var(--radius-md);
}

.error-row__item p {
  font-size: var(--text-xs);
  color: var(--color-danger);
  line-height: 1.6;
}

.error-row__item small {
  font-size: var(--text-2xs);
  color: var(--color-danger);
  font-weight: 600;
}

.preview-rows {
  margin-top: 18px;
}

.preview-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--color-border);
}

.commit-success {
  display: flex;
  gap: 12px;
  margin-top: 16px;
  padding: 14px 16px;
  border-radius: var(--radius-xl);
  background: var(--color-success-soft);
  border: 1px solid var(--color-success-border);
  color: var(--color-success);
}

.commit-success__icon {
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--color-success);
  color: var(--color-bg-surface);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.commit-success strong {
  font-size: var(--text-sm);
}

.commit-success p {
  margin-top: 3px;
  font-size: var(--text-xs);
  line-height: 1.65;
  color: var(--color-success);
}

.commit-success__actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 10px;
}

.help-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.help-list li {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--color-border);
}

.help-list li:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

.help-list b {
  font-size: var(--text-xs);
  color: var(--color-text-primary);
}

.help-list span {
  font-size: var(--text-xs);
  line-height: 1.65;
  color: var(--color-text-tertiary);
}

.help-list code {
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  background: var(--color-bg-muted);
  padding: 1px 5px;
  border-radius: var(--radius-sm);
  color: var(--color-warning);
}

.sample-links {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--color-border);
  font-size: var(--text-xs);
  font-weight: 600;
}

/* -------- exemptions -------- */
.reason-text {
  font-size: var(--text-xs);
  line-height: 1.65;
  color: var(--color-text-secondary);
}

.review-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  line-height: 1.5;
}

/* 表格单元格：超出列宽时单行省略，不折行、不改列宽与行高 */
.table-shell :deep(.cell) {
  white-space: nowrap;
}

.student-cell div {
  min-width: 0;
}

.student-cell strong,
.student-cell small {
  display: block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.table-shell :deep(.cell > strong),
.table-shell :deep(.cell > div.muted) {
  display: block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.table-shell :deep(.reason-text) {
  display: block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 免测审核原因属于关键审核信息，完整换行展示，不做单行省略 */
.table-shell :deep(.reason-text--wrap) {
  white-space: normal;
  overflow-wrap: anywhere;
  overflow: visible;
  text-overflow: clip;
}

.review-meta span {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.review-meta__comment {
  color: var(--color-text-secondary);
}

.review-target {
  padding: 12px 14px;
  margin-bottom: 14px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
}

.review-target div {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
}

.review-target strong {
  font-size: var(--text-base);
}

.review-target span {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.review-target p {
  margin-top: 5px;
  font-size: var(--text-xs);
  line-height: 1.65;
  color: var(--color-text-secondary);
}

.dialog-error {
  margin-bottom: 14px;
  padding: 10px 12px;
  border-radius: var(--radius-xl);
  background: var(--color-danger-soft);
  border: 1px solid var(--color-danger-border);
  color: var(--color-danger);
  font-size: var(--text-sm);
  line-height: 1.6;
}

@media (max-width: 1100px) {
  .entry-grid,
  .import-grid {
    grid-template-columns: 1fr;
  }
  .entry-side {
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-items: start;
  }
}

@media (max-width: 800px) {
  .stats-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .entry-items {
    grid-template-columns: 1fr;
  }
  .entry-side {
    grid-template-columns: 1fr;
  }
}

/* ---------- EXAM-03 成绩申诉 ---------- */
.appeal-score-cell {
  display: grid;
  gap: 2px;
  font-size: var(--text-sm);
  min-width: 0;
}
.appeal-score-cell .num {
  font-variant-numeric: tabular-nums;
  color: var(--color-text);
}
.appeal-reason-text {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
  cursor: default;
}
.appeal-action-dialog {
  display: grid;
  gap: 10px;
}
.appeal-action-dialog__summary {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text);
  overflow-wrap: anywhere;
}
.appeal-action-dialog__summary .mono {
  margin: 0 4px;
  color: var(--color-text-secondary);
}
.appeal-action-dialog__reason {
  margin: 0;
  padding: 8px 10px;
  background: var(--color-bg-muted);
  border-left: 2px solid var(--color-border-strong);
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.65;
  overflow-wrap: anywhere;
}
.appeal-action-dialog__reason span {
  color: var(--color-text);
  font-weight: 500;
}
.appeal-action-dialog__hint {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.65;
}
.appeal-action-dialog__label {
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-text);
}
.appeal-action-dialog__meta {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  text-align: right;
}
.appeal-action-dialog__error {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-danger);
  overflow-wrap: anywhere;
}
/* 批次流程阶段导航（T-01） */
.batch-flow {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 16px;
}

.batch-flow__label {
  flex: none;
  padding-top: 8px;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
}

.batch-flow__list {
  flex: 1;
  min-width: 0;
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 8px;
}

.batch-flow__item {
  min-width: 0;
}

.batch-flow__step {
  width: 100%;
  min-width: 0;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md, 8px);
  background: var(--color-bg-surface);
  color: var(--color-text-primary);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.18s ease, background-color 0.18s ease;
}

.batch-flow__step:hover,
.batch-flow__step:focus-visible {
  border-color: var(--color-primary);
}

.batch-flow__step:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.batch-flow__step.is-active {
  border-color: var(--color-primary);
  background: var(--color-primary-soft, rgba(15, 76, 129, 0.06));
}

.batch-flow__index {
  flex: none;
  width: 20px;
  height: 20px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--color-bg-muted, #f2f4f7);
  color: var(--color-text-secondary);
  font-size: 12px;
  font-weight: 600;
}

.batch-flow__step.is-active .batch-flow__index {
  background: var(--color-primary);
  color: var(--color-bg-surface);
}

.batch-flow__text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.batch-flow__text strong {
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.batch-flow__text small {
  color: var(--color-text-secondary);
  font-size: 12px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

@media (max-width: 1100px) {
  .batch-flow__list {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .batch-flow {
    flex-direction: column;
    gap: 8px;
  }

  .batch-flow__label {
    padding-top: 0;
  }

  .batch-flow__list {
    width: 100%;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>