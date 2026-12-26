<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Download } from '@element-plus/icons-vue'
import StatePanel from '@/components/StatePanel.vue'
import {
  exportNationalCsv,
  listAllBatches,
  listAllExemptions,
  type NationalExport,
} from '@/api/admin'
import type { BatchSummary, ExemptionView } from '@/api/types'
import { formatDateTime } from '@/utils/format'

/**
 * 免测与批次总览（AUD-10 只读过渡项）+ 国标上报样例导出入口（EXAM-05 样例部分）。
 * 均为只读展示：不改变任何业务状态；上报导出为样例格式（官方模板未确认前不对接官方平台）。
 */
const loading = ref(true)
const error = ref('')
const exemptions = ref<ExemptionView[]>([])
const batches = ref<BatchSummary[]>([])

/* ---- 免测总览：状态筛选 + 客户端分页（与「账号管理」一致的分页范式） ---- */
const PAGE_SIZES = [10, 20, 50, 100]
const EXEMPTION_STATUS_OPTIONS = [
  { value: '', label: '全部' },
  { value: 'PENDING', label: '待审核' },
  { value: 'APPROVED', label: '已通过' },
  { value: 'REJECTED', label: '未通过' },
] as const
const statusFilter = ref('')
const page = ref(1)
const size = ref(10)

const filteredExemptions = computed(() =>
  statusFilter.value ? exemptions.value.filter((e) => e.status === statusFilter.value) : exemptions.value,
)
const pagedExemptions = computed(() => {
  const start = (page.value - 1) * size.value
  return filteredExemptions.value.slice(start, start + size.value)
})
watch([statusFilter], () => {
  page.value = 1
})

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
  }
}

async function exportBatch(batch: BatchSummary) {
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

onMounted(load)
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div>
        <div class="eyebrow"><span class="eyebrow__line"></span>运营总览（只读）</div>
        <h1>免测与批次总览</h1>
        <p class="page-head__sub">
          全校免测申请与批次的只读总览；支持按批次导出国标上报样例 CSV（官方模板未确认前仅供校内核对）。
        </p>
      </div>
    </header>

    <StatePanel v-if="loading" type="loading" title="正在加载总览" description="正在读取全校免测申请与批次列表。" />
    <StatePanel v-else-if="error" type="error" title="总览加载失败" :description="error" @retry="load" />

    <template v-else>
      <!-- 免测总览 -->
      <section class="hc-card hc-card--padded">
        <div class="section-head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>免测申请</div>
            <h2>全校免测总览</h2>
            <p>共 {{ exemptions.length }} 条申请；仅展示与导出，审核请在对应批次工作台完成。</p>
          </div>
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
        <StatePanel
          v-if="filteredExemptions.length === 0"
          type="empty"
          compact
          title="没有符合筛选条件的免测申请"
        />
        <template v-else>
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
            <el-table-column label="状态" width="92">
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
            <p>批次状态请在教师端管理；此处可按批次导出国标上报样例 CSV 并查看数据校验告警。</p>
          </div>
        </div>
        <StatePanel v-if="batches.length === 0" type="empty" compact title="暂无批次" />
        <el-table v-else :data="batches" stripe size="small">
          <el-table-column label="批次" min-width="170">
            <template #default="{ row }">
              <span class="cell-main">{{ row.name }}</span>
              <span class="cell-sub">{{ row.term }}</span>
            </template>
          </el-table-column>
          <el-table-column label="班级" min-width="130">
            <template #default="{ row }">
              <span class="cell-main">{{ row.className }}</span>
            </template>
          </el-table-column>
          <el-table-column label="模式 / 规则" min-width="170">
            <template #default="{ row }">
              <span class="cell-main">{{ row.mode === 'FORMAL' ? '正式' : '演示' }} · {{ row.ruleSetCode }} v{{ row.ruleSetVersion }}</span>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="92">
            <template #default="{ row }">
              <el-tag size="small" :type="row.status === 'OPEN' ? 'success' : 'info'" effect="light">
                {{ batchStatusLabel[row.status] ?? row.status }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="上报样例" width="150">
            <template #default="{ row }">
              <el-button
                size="small"
                :icon="Download"
                :loading="exportingBatchId === row.id"
                @click="exportBatch(row)"
              >
                导出 CSV
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </section>
    </template>

    <!-- 上报导出结果弹窗 -->
    <el-dialog v-model="exportVisible" title="国标上报样例导出" width="560px">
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

.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
}

.page-head h1 {
  margin: 2px 0 0;
  font-size: var(--text-xl);
  font-weight: 600;
}

.page-head__sub {
  margin: 4px 0 0;
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
  max-width: 620px;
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
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}

.cell-sub {
  display: block;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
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
</style>
