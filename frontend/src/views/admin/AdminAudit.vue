<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RefreshRight, Search } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import StatePanel from '@/components/StatePanel.vue'
import { listAuditLogs } from '@/api/admin'
import { ApiError } from '@/api/http'
import type { AuditLogView } from '@/api/types'
import { auditActionLabel, formatDateTime } from '@/utils/format'

const loading = ref(true)
const loadError = ref('')
const logs = ref<AuditLogView[]>([])
const keyword = ref('')
const actionFilter = ref('ALL')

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

async function loadLogs() {
  loading.value = true
  loadError.value = ''
  try {
    logs.value = await listAuditLogs(300)
  } catch (error) {
    loadError.value = error instanceof ApiError ? error.message : '审计日志加载失败'
  } finally {
    loading.value = false
  }
}

onMounted(loadLogs)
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
          <span class="toolbar__count">显示 {{ filteredLogs.length }} / {{ logs.length }} 条（最近 300 条）</span>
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
        <el-table :data="filteredLogs" style="width: 100%">
          <el-table-column label="时间" min-width="160">
            <template #default="{ row }"><span class="num">{{ formatDateTime(row.createdAt) }}</span></template>
          </el-table-column>
          <el-table-column label="操作人" min-width="150">
            <template #default="{ row }">
              <strong>{{ row.actorName || '系统任务' }}</strong>
              <div v-if="row.actorLogin" class="sub mono">{{ row.actorLogin }}</div>
            </template>
          </el-table-column>
          <el-table-column label="动作" min-width="150">
            <template #default="{ row }">
              <span class="action-chip">{{ auditActionLabel(row.action) }}</span>
              <div class="sub mono">{{ row.action }}</div>
            </template>
          </el-table-column>
          <el-table-column label="对象" min-width="130">
            <template #default="{ row }">
              <span class="mono">{{ row.targetType }}<template v-if="row.targetId"> #{{ row.targetId }}</template></span>
            </template>
          </el-table-column>
          <el-table-column label="说明 / 原因" min-width="320">
            <template #default="{ row }"><span class="reason">{{ row.reason || '—' }}</span></template>
          </el-table-column>
        </el-table>
      </div>
    </section>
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

.action-chip {
  display: inline-flex;
  padding: 2px 9px;
  border-radius: var(--radius-lg);
  background: var(--color-primary-soft);
  color: var(--color-primary-hover);
  font-size: var(--text-xs);
  font-weight: 600;
}

.sub {
  margin-top: 2px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.reason {
  font-size: var(--text-xs);
  line-height: 1.65;
  color: var(--color-text-secondary);
  word-break: break-word;
}
</style>
