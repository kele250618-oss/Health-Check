<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { RefreshRight, Search, View } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import StatePanel from '@/components/StatePanel.vue'
import { listAuditLogs } from '@/api/admin'
import { ApiError } from '@/api/http'
import type { AuditLogView } from '@/api/types'
import { auditReasonSummary, parseAuditReason } from '@/utils/auditReason'
import { auditActionLabel, formatDateTime } from '@/utils/format'
import { readPositiveIntQuery, readStringQuery, useRouteQuery } from '@/utils/queryState'

const route = useRoute()
const routeQuery = useRouteQuery(route)
const PAGE_SIZES = [10, 20, 50, 100]
const PAGE_SIZE_VALUES = PAGE_SIZES.map((item) => String(item))
const rawAction = typeof route.query.action === 'string' && /^[A-Z0-9_]{1,64}$/.test(route.query.action)
  ? route.query.action
  : 'ALL'
const loading = ref(true)
const loadError = ref('')
const logs = ref<AuditLogView[]>([])
const keyword = ref(typeof route.query.keyword === 'string' ? route.query.keyword.slice(0, 80) : '')
const actionFilter = ref(rawAction)
const page = ref(readPositiveIntQuery(route.query, 'page', 1))
const size = ref(Number(readStringQuery(route.query, 'size', PAGE_SIZE_VALUES, '10')))
let suppressFilterReset = false

function syncAuditQuery() {
  void routeQuery.replace(
    { keyword: keyword.value.trim(), action: actionFilter.value, page: page.value, size: String(size.value) },
    { keyword: '', action: 'ALL', page: 1, size: '10' },
  )
}

const actionOptions = computed(() => {
  const unique = Array.from(new Set(logs.value.map((log) => log.action)))
  return unique.sort((a, b) => auditActionLabel(a).localeCompare(auditActionLabel(b), 'zh-CN'))
})

const filteredLogs = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return logs.value.filter((log) => {
    if (actionFilter.value !== 'ALL' && log.action !== actionFilter.value) return false
    if (!kw) return true
    const haystack = `${log.actorName || ''} ${log.actorLogin || ''} ${auditActionLabel(log.action)} ${log.action} ${log.reason || ''} ${log.targetType} ${log.targetId ?? ''}`.toLowerCase()
    return haystack.includes(kw)
  })
})

// 与「账号与角色」页一致的分页范式：过滤结果客户端分页，避免整表长滚动；
// 审计行默认 10/页并配合单行紧凑单元格，保证整页约 1.2 屏内读完
const pagedLogs = computed(() =>
  filteredLogs.value.slice((page.value - 1) * size.value, page.value * size.value),
)
watch([keyword, actionFilter], () => {
  if (!suppressFilterReset) page.value = 1
  syncAuditQuery()
})
watch(size, () => {
  if (!suppressFilterReset) page.value = 1
  syncAuditQuery()
})
watch(page, () => syncAuditQuery())
watch([() => filteredLogs.value.length, size], () => {
  const maxPage = Math.max(1, Math.ceil(filteredLogs.value.length / size.value))
  if (page.value > maxPage) page.value = maxPage
})
watch(routeQuery.query, async (query) => {
  const nextKeyword = typeof query.keyword === 'string' ? query.keyword.slice(0, 80) : ''
  const raw = typeof query.action === 'string' && /^[A-Z0-9_]{1,64}$/.test(query.action) ? query.action : 'ALL'
  const nextPage = readPositiveIntQuery(query, 'page', 1)
  const nextSize = Number(readStringQuery(query, 'size', PAGE_SIZE_VALUES, '10'))
  suppressFilterReset = true
  if (nextKeyword !== keyword.value) keyword.value = nextKeyword
  if (raw !== actionFilter.value) actionFilter.value = raw
  if (nextSize !== size.value) size.value = nextSize
  if (nextPage !== page.value) page.value = nextPage
  await nextTick()
  suppressFilterReset = false
})

async function loadLogs() {
  loading.value = true
  loadError.value = ''
  try {
    logs.value = await listAuditLogs(300)
    if (actionFilter.value !== 'ALL' && !actionOptions.value.includes(actionFilter.value)) {
      actionFilter.value = 'ALL'
    }
    syncAuditQuery()
  } catch (error) {
    loadError.value = error instanceof ApiError ? error.message : '审计日志加载失败'
  } finally {
    loading.value = false
  }
}

onMounted(loadLogs)

// 审计说明详情抽屉：右侧结构化展示字段与风险提示
const detailVisible = ref(false)
const selectedLog = ref<AuditLogView | null>(null)
const parsed = computed(() => parseAuditReason(selectedLog.value?.reason))

function openDetail(log: AuditLogView) {
  selectedLog.value = log
  detailVisible.value = true
}

// 字段值展示：布尔、null/空统一为可读文本
function fieldValue(key: string, value: string): string {
  if (key === 'suppressed') return value === 'true' ? '是' : '否'
  if (value === '' || value === 'null' || value === 'undefined') return '—'
  return value
}
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="管理端 · 审计日志"
      title="操作审计与追溯"
      description="登录退出、账号与授权变更、规则启用、成绩发布、更正修订与免测审核均写入审计日志；日志不记录整份模型输入。"
    >
      <template #actions>
        <el-button plain :icon="RefreshRight" :loading="loading" @click="loadLogs">刷新</el-button>
      </template>
    </PageHeader>

    <section class="hc-card hc-card--padded">
      <div class="toolbar">
        <div class="toolbar__left">
          <el-input v-model="keyword" placeholder="搜索操作人、动作或说明" clearable :prefix-icon="Search" style="width: 280px" />
          <el-select v-model="actionFilter" style="width: 190px">
            <el-option label="全部动作" value="ALL" />
            <el-option v-for="action in actionOptions" :key="action" :label="auditActionLabel(action)" :value="action" />
          </el-select>
          <span class="toolbar__count">共 {{ filteredLogs.length }} 条（{{ logs.length }} 条中筛选，最近 300 条）</span>
        </div>
      </div>

      <StatePanel v-if="loading" type="loading" title="正在加载审计日志" />
      <StatePanel v-else-if="loadError" type="error" title="审计日志加载失败" :description="loadError" @retry="loadLogs" />
      <StatePanel
        v-else-if="filteredLogs.length === 0"
        type="empty"
        title="没有找到匹配结果"
        description="调整筛选条件后重试。"
      />
      <div v-else class="table-shell">
        <el-table :data="pagedLogs" style="width: 100%">
          <el-table-column label="时间" min-width="160">
            <template #default="{ row }"><span class="num">{{ formatDateTime(row.createdAt) }}</span></template>
          </el-table-column>
          <el-table-column label="操作人" min-width="140">
            <template #default="{ row }">
              <span
                class="actor-cell"
                :title="`${row.actorName || '系统任务'}${row.actorLogin ? ' ' + row.actorLogin : ''}`"
              >
                <strong>{{ row.actorName || '系统任务' }}</strong>
                <span v-if="row.actorLogin" class="sub mono">{{ row.actorLogin }}</span>
              </span>
            </template>
          </el-table-column>
          <el-table-column label="动作" min-width="130">
            <template #default="{ row }">
              <span class="action-chip" :title="row.action">{{ auditActionLabel(row.action) }}</span>
            </template>
          </el-table-column>
          <el-table-column label="对象" min-width="130">
            <template #default="{ row }">
              <span class="mono target-cell">{{ row.targetType }}<template v-if="row.targetId"> #{{ row.targetId }}</template></span>
            </template>
          </el-table-column>
          <el-table-column label="说明 / 原因" min-width="300">
            <template #default="{ row }">
              <div class="reason-cell">
                <span class="reason" :title="auditReasonSummary(row.reason)">{{ auditReasonSummary(row.reason) }}</span>
                <el-button
                  v-if="row.reason && row.reason.trim().length > 0"
                  link
                  type="primary"
                  class="reason-link"
                  :icon="View"
                  @click="openDetail(row)"
                >
                  详情
                </el-button>
              </div>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <div v-if="!loading && !loadError && filteredLogs.length > 0" class="pagination-bar">
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="size"
          :page-sizes="PAGE_SIZES"
          :total="filteredLogs.length"
          background
          layout="total, sizes, prev, pager, next, jumper"
        />
      </div>
    </section>

    <el-drawer v-model="detailVisible" size="min(560px, 96vw)" class="audit-drawer" destroy-on-close>
      <template #header>
        <div class="drawer-head">
          <div class="eyebrow">审计详情</div>
          <h3>{{ selectedLog ? auditActionLabel(selectedLog.action) : '审计详情' }}</h3>
          <p v-if="selectedLog" class="mono">{{ selectedLog.action }}</p>
        </div>
      </template>

      <div v-if="selectedLog" class="drawer-body">
        <section class="drawer-section">
          <h4>基本信息</h4>
          <dl class="audit-meta">
            <dt>时间</dt>
            <dd class="num">{{ formatDateTime(selectedLog.createdAt) }}</dd>
            <dt>操作人</dt>
            <dd>
              {{ selectedLog.actorName || '系统任务' }}
              <span v-if="selectedLog.actorLogin" class="mono sub">{{ selectedLog.actorLogin }}</span>
            </dd>
            <dt>对象</dt>
            <dd class="mono">
              {{ selectedLog.targetType }}<template v-if="selectedLog.targetId"> #{{ selectedLog.targetId }}</template>
            </dd>
          </dl>
        </section>

        <section v-if="parsed.riskText || parsed.suppressed" class="drawer-section">
          <h4>风险提示</h4>
          <div class="risk-banner">
            <p v-if="parsed.riskText">{{ parsed.riskText }}</p>
            <p v-if="parsed.suppressed" class="risk-note">已触发小样本抑制：有效样本不足 5 人，汇总指标与图表被隐藏。</p>
          </div>
        </section>

        <section class="drawer-section">
          <h4>详细资料</h4>
          <template v-if="parsed.structured && parsed.entries.length > 0">
            <dl class="audit-fields">
              <template v-for="e in parsed.entries" :key="e.key">
                <dt>{{ e.label }}</dt>
                <dd :class="{ 'is-warning': e.key === 'suppressed' && e.value === 'true' }">
                  {{ fieldValue(e.key, e.value) }}
                </dd>
              </template>
            </dl>
          </template>
          <p v-else class="reason">{{ selectedLog.reason || '—' }}</p>
        </section>
      </div>
    </el-drawer>
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.toolbar__left {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.toolbar__count {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
  max-width: 100%;
  overflow-x: auto;
}

.pagination-bar :deep(.el-pagination) {
  flex-wrap: wrap;
  row-gap: 8px;
}

.action-chip {
  display: inline-block;
  box-sizing: border-box;
  max-width: 100%;
  padding: 2px 9px;
  border-radius: var(--radius-xl);
  background: var(--color-primary-soft);
  color: var(--color-primary-hover);
  font-size: var(--text-xs);
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  vertical-align: middle;
}

.actor-cell {
  display: block;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.target-cell {
  display: block;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sub {
  margin-left: 6px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.reason {
  font-size: var(--text-xs);
  line-height: 1.65;
  color: var(--color-text-secondary);
  word-break: break-word;
}

/* ---------- 审计详情抽屉 ---------- */
.reason-cell {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  column-gap: 10px;
}

.reason-cell .reason {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  word-break: normal;
}

.reason-link {
  padding: 0;
  height: auto;
  min-height: 0;
  font-size: var(--text-xs);
}

.drawer-head {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.drawer-head h3 {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--color-text-primary);
}

.drawer-head p {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.drawer-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.drawer-section h4 {
  margin: 0 0 var(--space-3);
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.audit-meta,
.audit-fields {
  margin: 0;
  display: grid;
  grid-template-columns: 116px 1fr;
  gap: 10px 16px;
  padding: 14px 16px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
}

.audit-meta dt,
.audit-fields dt {
  color: var(--color-text-tertiary);
  font-size: var(--text-sm);
}

.audit-meta dd,
.audit-fields dd {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  word-break: break-word;
}

.audit-fields dd.is-warning {
  color: var(--color-warning);
  font-weight: 600;
}

.risk-banner {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border: 1px solid var(--color-warning-border);
  border-radius: var(--radius-md);
  background: var(--color-warning-soft);
}

.risk-banner p {
  margin: 0;
  font-size: var(--text-sm);
  line-height: 1.6;
  color: var(--color-warning);
  font-weight: 500;
}

.risk-banner .risk-note {
  color: var(--color-text-secondary);
  font-weight: 400;
}
</style>
