<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Download, Printer } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import StatePanel from '@/components/StatePanel.vue'
import {
  exportNationalCsv,
  getAdminTeacherWorkload,
  listAllBatches,
  listAllExemptions,
  type NationalExport,
} from '@/api/admin'
import type { AdminTeacherWorkload, BatchSummary, ExemptionView } from '@/api/types'
import { formatRate } from '@/utils/analytics'
import { formatDateTime } from '@/utils/format'
import { readPositiveIntQuery, readStringQuery, useRouteQuery } from '@/utils/queryState'

/**
 * 免测与批次总览（AUD-10 只读过渡项）+ 国标上报样例导出入口（EXAM-05 样例部分）。
 * 均为只读展示：不改变任何业务状态；上报导出为样例格式（官方模板未确认前不对接官方平台）。
 */
const route = useRoute()
const routeQuery = useRouteQuery(route)
const PAGE_SIZES = [10, 20, 50, 100]
const PAGE_SIZE_VALUES = PAGE_SIZES.map((item) => String(item))
const EXEMPTION_STATUS_OPTIONS = [
  { value: '', label: '全部' },
  { value: 'PENDING', label: '待审核' },
  { value: 'APPROVED', label: '已通过' },
  { value: 'REJECTED', label: '未通过' },
] as const
const STATUS_VALUES = ['PENDING', 'APPROVED', 'REJECTED']
const loading = ref(true)
const error = ref('')
const exemptions = ref<ExemptionView[]>([])
const batches = ref<BatchSummary[]>([])
const generatedAt = ref(formatDateTime(new Date().toISOString()))

/* ---- FR-08 体测组织进度与教师工作量：独立只读状态，不阻塞原免测/批次加载 ---- */
const selectedTerm = ref(typeof route.query.term === 'string' ? route.query.term.slice(0, 30) : '')
const workload = ref<AdminTeacherWorkload | null>(null)
const workloadLoading = ref(true)
const workloadError = ref('')
let workloadRequestSeq = 0

const filteredBatches = computed(() =>
  selectedTerm.value ? batches.value.filter((batch) => batch.term === selectedTerm.value) : batches.value,
)

const summaryMetrics = computed(() => {
  const summary = workload.value?.summary
  if (!summary) return []
  return [
    { label: '教师账号数', value: String(summary.teacherCount) },
    { label: '体测批次', value: String(summary.batchCount) },
    { label: '覆盖班级', value: String(summary.classCount) },
    { label: '应测', value: String(summary.expectedCount) },
    { label: '已测（已发布）', value: String(summary.testedCount) },
    { label: '待补测', value: String(summary.pendingMakeupCount) },
    { label: '完成率', value: formatRate(summary.completionRate) },
  ]
})

/* ---- 免测总览：状态筛选 + 客户端分页（与「账号管理」一致的分页范式） ---- */
const statusFilter = ref(readStringQuery(route.query, 'status', STATUS_VALUES, ''))
const page = ref(readPositiveIntQuery(route.query, 'page', 1))
const size = ref(Number(readStringQuery(route.query, 'size', PAGE_SIZE_VALUES, '10')))
let suppressFilterReset = false

function syncOpsQuery() {
  void routeQuery.replace(
    {
      term: selectedTerm.value,
      status: statusFilter.value,
      page: page.value,
      size: String(size.value),
    },
    { term: '', status: '', page: 1, size: '10' },
  )
}

const filteredExemptions = computed(() =>
  statusFilter.value ? exemptions.value.filter((e) => e.status === statusFilter.value) : exemptions.value,
)
const pagedExemptions = computed(() => {
  const start = (page.value - 1) * size.value
  return filteredExemptions.value.slice(start, start + size.value)
})
watch([statusFilter], () => {
  if (!suppressFilterReset) page.value = 1
  syncOpsQuery()
})
watch(page, syncOpsQuery)
watch(size, () => {
  if (!suppressFilterReset) page.value = 1
  syncOpsQuery()
})
watch([() => filteredExemptions.value.length, size], () => {
  const maxPage = Math.max(1, Math.ceil(filteredExemptions.value.length / size.value))
  if (page.value > maxPage) page.value = maxPage
})
watch(routeQuery.query, async (query) => {
  const nextTerm = typeof query.term === 'string' ? query.term.slice(0, 30) : ''
  const nextStatus = readStringQuery(query, 'status', STATUS_VALUES, '')
  const nextPage = readPositiveIntQuery(query, 'page', 1)
  const nextSize = Number(readStringQuery(query, 'size', PAGE_SIZE_VALUES, '10'))
  const termChanged = nextTerm !== selectedTerm.value
  suppressFilterReset = true
  if (termChanged) selectedTerm.value = nextTerm
  if (nextStatus !== statusFilter.value) statusFilter.value = nextStatus
  if (nextSize !== size.value) size.value = nextSize
  if (nextPage !== page.value) page.value = nextPage
  await nextTick()
  suppressFilterReset = false
  if (termChanged) void loadWorkload()
})

const filterSummaryText = computed(() => {
  const termText = selectedTerm.value || '全部学期'
  const statusText = EXEMPTION_STATUS_OPTIONS.find((item) => item.value === statusFilter.value)?.label || '全部'
  return `当前筛选：学期 ${termText} · 免测状态 ${statusText} · 生成时间 ${generatedAt.value}`
})

function exportSummaryCsv() {
  const cell = (value: string | number | null | undefined) => `"${String(value ?? '').replace(/"/g, '""')}"`
  const rows: (string | number | null | undefined)[][] = [
    ['运营总览摘要'],
    ['导出时间', new Date().toLocaleString('zh-CN', { hour12: false })],
    ['生成时间', generatedAt.value],
    ['学期筛选', selectedTerm.value || '全部学期'],
    ['免测状态筛选', EXEMPTION_STATUS_OPTIONS.find((item) => item.value === statusFilter.value)?.label || '全部'],
    ['数据范围', '仅当前页面已加载的只读聚合与列表摘要；不含学生姓名、学号或联系方式'],
    [],
    ['免测汇总', '数量'],
    ['全部免测', exemptions.value.length],
    ...EXEMPTION_STATUS_OPTIONS.filter((item) => item.value).map((item) => [
      `免测-${item.label}`,
      exemptions.value.filter((row) => row.status === item.value).length,
    ]),
    ['当前筛选免测数', filteredExemptions.value.length],
    [],
    ['教师工作量摘要', '值'],
    ...summaryMetrics.value.map((metric) => [metric.label, metric.value]),
    [],
    ['批次', '班级', '学期', '状态', '应测', '已测', '待补测', '完成率'],
    ...filteredBatches.value.map((batch) => [
      batch.name,
      batch.className,
      batch.term,
      batchStatusLabel[batch.status] || batch.status,
      batchMetric(batch, 'expectedCount'),
      batchMetric(batch, 'testedCount'),
      batchMetric(batch, 'pendingMakeupCount'),
      batchCompletionText(batch),
    ]),
  ]
  const csv = rows.map((row) => row.map(cell).join(',')).join('\r\n')
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `运营总览摘要_${selectedTerm.value || '全部学期'}_${new Date().toISOString().slice(0, 10)}.csv`
  anchor.click()
  URL.revokeObjectURL(url)
}

function printOverview() {
  window.print()
}

const exemptionStatusLabel: Record<string, string> = {
  PENDING: '待审核',
  APPROVED: '已通过',
  REJECTED: '未通过',
}
const exemptionStatusTag = (status: string) =>
  ({ PENDING: 'warning', APPROVED: 'success', REJECTED: 'danger' })[status] ?? 'info'

/* ---- 上报样例导出 ---- */
const exportingBatchId = ref<number | null>(null)
const exportResult = ref<NationalExport | null>(null)
const exportVisible = ref(false)

async function load() {
  loading.value = true
  error.value = ''
  try {
    const [exemptionList, batchList] = await Promise.all([listAllExemptions(), listAllBatches()])
    exemptions.value = exemptionList
    batches.value = batchList
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : '总览数据加载失败，请稍后重试'
  } finally {
    loading.value = false
    generatedAt.value = formatDateTime(new Date().toISOString())
    syncOpsQuery()
  }
}

async function loadWorkload() {
  const seq = ++workloadRequestSeq
  workloadLoading.value = true
  workloadError.value = ''
  try {
    const data = await getAdminTeacherWorkload(selectedTerm.value || undefined)
    if (seq !== workloadRequestSeq) return
    workload.value = data
    selectedTerm.value = data.selectedTerm ?? ''
    generatedAt.value = formatDateTime(new Date().toISOString())
  } catch (ex) {
    if (seq !== workloadRequestSeq) return
    workloadError.value = ex instanceof Error ? ex.message : '教师工作量加载失败，请稍后重试'
  } finally {
    if (seq === workloadRequestSeq) {
      workloadLoading.value = false
      syncOpsQuery()
    }
  }
}

function handleTermChange() {
  void loadWorkload()
}

function batchMetric(
  row: BatchSummary,
  key: 'expectedCount' | 'testedCount' | 'pendingMakeupCount',
): number {
  const value = row.stats?.[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function percentText(numerator: number, denominator: number): string {
  if (!Number.isFinite(denominator) || denominator <= 0) return '—'
  return `${(Math.round((numerator / denominator) * 1000) / 10).toFixed(1)}%`
}

function batchCompletionText(row: BatchSummary): string {
  return percentText(batchMetric(row, 'testedCount'), batchMetric(row, 'expectedCount'))
}

let exportTrigger: HTMLElement | null = null
async function exportBatch(batch: BatchSummary, event: MouseEvent) {
  exportTrigger = event.currentTarget as HTMLElement
  exportingBatchId.value = batch.id
  try {
    const payload = await exportNationalCsv(batch.id)
    exportResult.value = payload
    exportVisible.value = true
  } catch (ex) {
    ElMessage.error(ex instanceof Error ? ex.message : '上报样例导出失败，请稍后重试')
  } finally {
    exportingBatchId.value = null
  }
}

function downloadCsv(payload: NationalExport) {
  const blob = new Blob([payload.csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = payload.fileName
  anchor.click()
  URL.revokeObjectURL(url)
}

const batchStatusLabel: Record<string, string> = { OPEN: '进行中', CLOSED: '已关闭' }

onMounted(() => {
  void load()
  void loadWorkload()
})
</script>

<template>
  <div class="page">
    <PageHeader
      eyebrow="运营总览（只读）"
      title="免测与批次总览"
      description="全校免测、批次与体测组织进度/教师工作量的只读总览；支持按批次导出国标上报样例 CSV（官方模板未确认前仅供校内核对）。"
    >
      <template #actions>
        <el-button class="no-print" plain :icon="Printer" @click="printOverview">打印本页</el-button>
        <el-button class="no-print" plain :icon="Download" @click="exportSummaryCsv">导出总览摘要</el-button>
      </template>
    </PageHeader>

    <p class="ops-filter-summary hc-card" role="status">{{ filterSummaryText }}</p>

    <!-- FR-08 体测组织进度与教师工作量：与下方原列表并行加载、独立错误重试 -->
    <section class="hc-card hc-card--padded workload-section">
      <div class="section-head workload-head">
        <div>
          <div class="eyebrow"><span class="eyebrow__line"></span>FR-08 · 体测组织</div>
          <h2>体测组织进度与教师工作量</h2>
        </div>
        <div class="section-head__side">
          <PageHelpTip
            label="工作量说明"
            content="按学期查看教师负责批次、授权班级与全校体测完成进度；仅聚合计数，不含学生个人明细。"
          />
          <div class="workload-tools">
            <label class="workload-term">
              <span>学期筛选</span>
              <el-select
                v-model="selectedTerm"
                class="workload-term__select"
                aria-label="学期筛选"
                placeholder="全部学期"
                @change="handleTermChange"
              >
                <el-option label="全部学期" value="" />
                <el-option
                  v-for="term in workload?.availableTerms ?? []"
                  :key="term"
                  :label="term"
                  :value="term"
                />
              </el-select>
            </label>
            <span v-if="workloadLoading && workload" class="workload-refreshing" role="status">正在刷新…</span>
          </div>
        </div>
      </div>

      <StatePanel
        v-if="!workload && workloadLoading"
        type="loading"
        compact
        title="正在加载教师工作量"
        description="正在聚合各学期的批次、教师与完成进度。"
      />
      <StatePanel
        v-else-if="workloadError"
        type="error"
        compact
        title="教师工作量加载失败"
        :description="workloadError"
        @retry="loadWorkload"
      />
      <div v-else-if="workload" class="workload-content">
        <dl class="workload-metrics" aria-label="体测组织汇总指标">
          <div v-for="metric in summaryMetrics" :key="metric.label" class="workload-metric">
            <dt>{{ metric.label }}</dt>
            <dd>{{ metric.value }}</dd>
          </div>
        </dl>

        <div class="workload-table-head">
          <h3>教师工作量</h3>
          <span class="workload-table-head__hint">按负责批次创建人归属</span>
        </div>

        <StatePanel
          v-if="workload.teachers.length === 0"
          type="empty"
          compact
          title="暂无教师数据"
        />
        <div v-else class="table-scroll table-scroll--workload">
          <el-table
            :data="workload.teachers"
            row-key="teacherId"
            class="workload-table"
            stripe
            size="small"
          >
            <el-table-column label="教师" min-width="180">
              <template #default="{ row }">
                <span class="cell-main">{{ row.displayName }}</span>
                <span class="cell-sub">{{ row.login }}</span>
                <el-tag
                  v-if="!row.enabled"
                  size="small"
                  type="info"
                  effect="light"
                  class="teacher-disabled-tag"
                >
                  已停用
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="授权班级" min-width="220">
              <template #default="{ row }">
                <span class="cell-main">{{ row.authorizedClassCount }} 个</span>
                <el-tooltip
                  :content="row.authorizedClassNames.join('、')"
                  :disabled="row.authorizedClassNames.length === 0"
                  placement="top"
                  :show-after="300"
                >
                  <span class="cell-sub workload-classes">
                    {{ row.authorizedClassNames.length ? row.authorizedClassNames.join('、') : '—' }}
                  </span>
                </el-tooltip>
              </template>
            </el-table-column>
            <el-table-column label="负责批次" width="88" align="right">
              <template #default="{ row }">{{ row.batchCount }}</template>
            </el-table-column>
            <el-table-column label="覆盖班级" width="88" align="right">
              <template #default="{ row }">{{ row.batchClassCount }}</template>
            </el-table-column>
            <el-table-column label="应测" width="80" align="right">
              <template #default="{ row }">{{ row.expectedCount }}</template>
            </el-table-column>
            <el-table-column label="已测（已发布）" width="118" align="right">
              <template #default="{ row }">{{ row.testedCount }}</template>
            </el-table-column>
            <el-table-column label="待补测" width="88" align="right">
              <template #default="{ row }">{{ row.pendingMakeupCount }}</template>
            </el-table-column>
            <el-table-column label="免测通过" width="88" align="right">
              <template #default="{ row }">{{ row.exemptCount }}</template>
            </el-table-column>
            <el-table-column label="完成率" width="88" align="right">
              <template #default="{ row }">{{ formatRate(row.completionRate) }}</template>
            </el-table-column>
          </el-table>
        </div>

        <ul v-if="workload.notes.length" class="workload-notes" aria-label="统计规范说明">
          <li v-for="(note, index) in workload.notes" :key="index">{{ note }}</li>
        </ul>
      </div>
    </section>

    <StatePanel v-if="loading" type="loading" title="正在加载总览" description="正在读取全校免测申请与批次列表。" />
    <StatePanel v-else-if="error" type="error" title="总览加载失败" :description="error" @retry="load" />

    <template v-else>
      <!-- 免测总览 -->
      <section class="hc-card hc-card--padded">
        <div class="section-head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>免测申请</div>
            <h2>全校免测总览</h2>
            <p>共 {{ exemptions.length }} 条申请。</p>
          </div>
          <div class="section-head__side">
            <PageHelpTip
              label="免测总览说明"
              content="仅展示与导出，审核请在对应批次工作台完成。"
            />
            <el-radio-group v-model="statusFilter" size="small">
              <el-radio-button
                v-for="option in EXEMPTION_STATUS_OPTIONS"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </el-radio-button>
            </el-radio-group>
          </div>
        </div>
        <StatePanel
          v-if="filteredExemptions.length === 0"
          type="empty"
          compact
          title="没有符合筛选条件的免测申请"
        />
        <template v-else>
          <div class="table-scroll table-scroll--exemptions">
            <el-table :data="pagedExemptions" stripe size="small">
              <el-table-column label="批次" min-width="140">
              <template #default="{ row }">
                <span class="cell-main">{{ row.batchName }}</span>
              </template>
            </el-table-column>
            <el-table-column label="学生" min-width="130">
              <template #default="{ row }">
                <span class="cell-main">{{ row.studentName }}</span>
                <span class="cell-sub">{{ row.studentLogin }}</span>
              </template>
            </el-table-column>
            <el-table-column label="申请原因" min-width="180" show-overflow-tooltip>
              <template #default="{ row }">
                <span class="cell-main">{{ row.reason }}</span>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="80">
              <template #default="{ row }">
                <el-tag size="small" :type="exemptionStatusTag(row.status)" effect="light">
                  {{ exemptionStatusLabel[row.status] ?? row.status }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="审核意见" min-width="150" show-overflow-tooltip>
              <template #default="{ row }">
                <span class="cell-main">{{ row.reviewComment || (row.status === 'PENDING' ? '—' : '无') }}</span>
                <span v-if="row.reviewedByName" class="cell-sub">{{ row.reviewedByName }}</span>
              </template>
            </el-table-column>
            <el-table-column label="申请时间" width="150">
              <template #default="{ row }">
                <span class="cell-sub">{{ formatDateTime(row.createdAt) }}</span>
              </template>
            </el-table-column>
            </el-table>
          </div>
          <div class="pagination-bar">
            <el-pagination
              v-model:current-page="page"
              v-model:page-size="size"
              :total="filteredExemptions.length"
              :page-sizes="PAGE_SIZES"
              layout="total, sizes, prev, pager, next"
              background
            />
          </div>
        </template>
      </section>

      <!-- 批次列表 + 上报导出 -->
      <section class="hc-card hc-card--padded">
        <div class="section-head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>批次与上报</div>
            <h2>批次列表（只读）</h2>
          </div>
          <div class="section-head__side">
            <PageHelpTip
              label="批次列表说明"
              content="批次状态请在教师端管理；此处可按批次导出国标上报样例 CSV 并查看数据校验告警。"
            />
          </div>
        </div>
        <StatePanel
          v-if="filteredBatches.length === 0"
          type="empty"
          compact
          :title="selectedTerm ? '该学期暂无批次' : '暂无批次'"
        />
        <div v-else class="table-scroll table-scroll--batches">
          <el-table :data="filteredBatches" class="batch-table" stripe size="small">
            <el-table-column label="批次" min-width="150">
              <template #default="{ row }">
                <span class="cell-main">{{ row.name }}</span>
                <span class="cell-sub">{{ row.term }}</span>
              </template>
            </el-table-column>
            <el-table-column label="班级" min-width="116">
              <template #default="{ row }">
                <span class="cell-main">{{ row.className }}</span>
              </template>
            </el-table-column>
            <el-table-column label="负责教师" min-width="104">
              <template #default="{ row }">
                <span class="cell-main">{{ row.createdByName || '管理员/未指定' }}</span>
              </template>
            </el-table-column>
            <el-table-column label="模式 / 规则" min-width="156">
              <template #default="{ row }">
                <span class="cell-main">{{ row.mode === 'FORMAL' ? '正式' : '演示' }} · {{ row.ruleSetCode }} v{{ row.ruleSetVersion }}</span>
              </template>
            </el-table-column>
            <el-table-column label="应测" width="60" align="right">
              <template #default="{ row }">{{ batchMetric(row, 'expectedCount') }}</template>
            </el-table-column>
            <el-table-column label="已测/已发布" width="104" align="right">
              <template #default="{ row }">{{ batchMetric(row, 'testedCount') }}</template>
            </el-table-column>
            <el-table-column label="待补测" width="72" align="right">
              <template #default="{ row }">{{ batchMetric(row, 'pendingMakeupCount') }}</template>
            </el-table-column>
            <el-table-column label="完成率" width="72" align="right">
              <template #default="{ row }">{{ batchCompletionText(row) }}</template>
            </el-table-column>
            <el-table-column label="状态" width="80">
              <template #default="{ row }">
                <el-tag size="small" :type="row.status === 'OPEN' ? 'success' : 'info'" effect="light">
                  {{ batchStatusLabel[row.status] ?? row.status }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="上报样例" width="140">
              <template #default="{ row }">
                <el-button
                  size="small"
                  :icon="Download"
                  :loading="exportingBatchId === row.id"
                  @click="exportBatch(row, $event)"
                >
                  导出 CSV
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </section>
    </template>

    <!-- 上报导出结果弹窗 -->
    <el-dialog v-model="exportVisible" @closed="exportTrigger?.focus()" title="国标上报样例导出" width="min(560px, 94vw)">
      <template v-if="exportResult">
        <el-alert
          type="info"
          :closable="false"
          show-icon
          class="export-scope"
          :title="exportResult.scopeNote"
        />
        <p class="export-meta">
          文件 {{ exportResult.fileName }} · 数据 {{ exportResult.rowCount }} 行 · 规则
          {{ exportResult.ruleSetCode }} v{{ exportResult.ruleSetVersion }} · 生成于
          {{ exportResult.generatedAt }}
        </p>
        <div v-if="exportResult.warnings.length" class="export-warnings">
          <p class="export-warnings__title">数据校验提示</p>
          <ul>
            <li v-for="(warning, index) in exportResult.warnings" :key="index">{{ warning }}</li>
          </ul>
        </div>
        <p v-else class="export-warnings export-warnings--ok">数据校验通过：未发现缺失性别/年级、未发布记录或免测冲突。</p>
      </template>
      <template #footer>
        <el-button @click="exportVisible = false">关闭</el-button>
        <el-button type="primary" :icon="Download" @click="exportResult && downloadCsv(exportResult)">
          下载 CSV
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.section-head h2 {
  margin: 2px 0 0;
  font-size: var(--text-lg);
  font-weight: 600;
}

.section-head p {
  margin: 4px 0 0;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.cell-main {
  display: block;
  white-space: normal;
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}

.cell-sub {
  display: block;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.table-scroll {
  width: 100%;
  max-width: 100%;
  overflow-x: auto;
}

.table-scroll--exemptions :deep(.el-table) {
  min-width: 860px;
}

.table-scroll--batches :deep(.el-table) {
  min-width: 1054px;
}

.table-scroll--workload :deep(.el-table) {
  min-width: 1060px;
}

.workload-tools {
  display: flex;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.workload-term {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 240px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.workload-term__select {
  width: 240px;
}

.workload-refreshing {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.workload-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.workload-metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(132px, 1fr));
  gap: var(--space-2);
  margin: 0;
}

.workload-metric {
  min-width: 0;
  margin: 0;
  padding: var(--space-3);
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
}

.workload-metric dt {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.workload-metric dd {
  margin: var(--space-1) 0 0;
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
}

.workload-table-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.workload-table-head h3 {
  margin: 0;
  font-size: var(--text-base);
  font-weight: 600;
}

.workload-table-head__hint {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.workload-classes {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.teacher-disabled-tag {
  margin-top: var(--space-1);
}

.workload-notes {
  margin: 0;
  padding-left: 18px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.7;
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
  padding-top: var(--space-3);
}

.export-scope {
  margin-bottom: var(--space-3);
}

.export-meta {
  margin: 0 0 var(--space-3);
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.export-warnings {
  margin: 0;
  padding: var(--space-3);
  border: 1px solid var(--color-warning-border, var(--color-border));
  border-radius: var(--radius-md);
  background: var(--color-warning-soft, var(--color-bg-subtle));
}

.export-warnings--ok {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.export-warnings__title {
  margin: 0 0 var(--space-2);
  font-size: var(--text-sm);
  font-weight: 600;
}

.export-warnings ul {
  margin: 0;
  padding-left: 18px;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  line-height: 1.7;
}

@media (max-width: 640px) {
  .workload-tools {
    width: 100%;
  }

  .workload-term {
    width: 100%;
    min-width: 0;
  }

  .workload-term__select {
    width: 100%;
  }
}
/* A-04 当前筛选与生成时间摘要 */
.ops-filter-summary {
  margin: 0;
  padding: 10px 16px;
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-text-secondary);
  overflow-wrap: anywhere;
}
</style>