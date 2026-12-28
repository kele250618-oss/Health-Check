<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, RefreshRight, Warning } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import DemoBadge from '@/components/DemoBadge.vue'
import { cloneRuleSet, listRuleSets } from '@/api/admin'
import { ApiError } from '@/api/http'
import type { RuleSetSummary } from '@/api/types'
import { formatDateTime } from '@/utils/format'

const router = useRouter()
const loading = ref(true)
const loadError = ref('')
const ruleSets = ref<RuleSetSummary[]>([])
const cloningId = ref<number | null>(null)
const constraintDialogVisible = ref(false)

const draftCount = computed(() => ruleSets.value.filter((r) => r.status === 'DRAFT').length)
const enabledCount = computed(() => ruleSets.value.filter((r) => r.status === 'ENABLED').length)

async function loadRules() {
  loading.value = true
  loadError.value = ''
  try {
    ruleSets.value = await listRuleSets(false)
  } catch (error) {
    loadError.value = error instanceof ApiError ? error.message : '评分规则列表加载失败'
  } finally {
    loading.value = false
  }
}

function openRule(rule: RuleSetSummary) {
  router.push(`/admin/rules/${rule.id}`)
}

async function handleClone(rule: RuleSetSummary) {
  if (cloningId.value) return
  try {
    await ElMessageBox.confirm(
      `将把 ${rule.code} v${rule.version} 的全部区间、权重与${rule.isDemo ? '演示标识' : '正式配置'}复制为新的草稿版本 v${rule.version + 1}。原版本保持不变。是否继续？`,
      '复制为新版本',
      { confirmButtonText: '复制为草稿', cancelButtonText: '取消', type: 'info' },
    )
  } catch {
    return
  }
  cloningId.value = rule.id
  try {
    const created = await cloneRuleSet(rule.id)
    ElMessage.success(`已创建草稿版本 ${created.code} v${created.version}`)
    await router.push(`/admin/rules/${created.id}`)
  } catch (error) {
    ElMessage.error(error instanceof ApiError ? error.message : '复制规则版本失败')
  } finally {
    cloningId.value = null
  }
}

onMounted(loadRules)
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="管理端 · 评分规则版本"
      title="评分规则与版本治理"
      description="维护评分规则草稿、校验与版本启用。"
    >
      <template #title-right>
        <button type="button" class="constraint-badge" aria-label="查看评分规则校验与版本约束" @click="constraintDialogVisible = true">
          <el-icon><Warning /></el-icon>
          <span>校验与约束</span>
        </button>
      </template>
      <template #actions>
        <el-button plain :icon="RefreshRight" :loading="loading" @click="loadRules">刷新</el-button>
        <el-button type="primary" :icon="Plus" @click="router.push('/admin/rules/new')">新建规则</el-button>
      </template>
    </PageHeader>

    <el-dialog v-model="constraintDialogVisible" title="评分规则校验与版本约束" width="min(560px, 94vw)">
      <section class="constraint-section">
        <h3>版本管理约束</h3>
        <p>评分规则按版本管理：草稿可编辑；启用前必须通过区间连续性、权重合计与样例校验；已启用版本只读，修订须复制为新版本；历史批次始终锁定其创建时的版本。</p>
      </section>
      <section class="constraint-section">
        <h3>校验与数据约束</h3>
        <ul>
          <li>首段区间下限必须 ≤ 0，按左闭右开连续覆盖、无重叠无空档，且最后一段无上界。</li>
          <li>同一项目各区间的单位须一致且与项目字典一致，权重须一致；按项目去重后分组权重合计必须等于 1.0000。</li>
          <li>两位小数精度下，每个区间必须存在可录入样例并唯一命中一个区间；分值须在 0～100 之间。</li>
          <li>正式规则还必须完整配置封顶、加分上限、等级、加分规则数组与派生指标数组，否则禁止启用或发布。</li>
        </ul>
      </section>
      <template #footer>
        <el-button type="primary" @click="constraintDialogVisible = false">知道了</el-button>
      </template>
    </el-dialog>

    <div class="summary-row">
      <div class="summary-chip"><span>全部版本</span><strong class="num">{{ ruleSets.length }}</strong></div>
      <div class="summary-chip summary-chip--draft"><span>草稿</span><strong class="num">{{ draftCount }}</strong></div>
      <div class="summary-chip summary-chip--enabled"><span>已启用（只读）</span><strong class="num">{{ enabledCount }}</strong></div>
    </div>

    <section class="hc-card hc-card--padded">
      <StatePanel v-if="loading" type="loading" title="正在加载评分规则版本" />
      <StatePanel v-else-if="loadError" type="error" title="评分规则列表加载失败" :description="loadError" @retry="loadRules" />
      <StatePanel
        v-else-if="ruleSets.length === 0"
        type="empty"
        title="还没有评分规则"
        description="新建草稿规则，配置项目区间与权重，校验通过后启用即可用于创建批次。"
      >
        <el-button type="primary" :icon="Plus" @click="router.push('/admin/rules/new')">新建规则</el-button>
      </StatePanel>

      <div v-else class="table-shell">
        <el-table :data="ruleSets" style="width: 100%">
          <el-table-column label="规则版本" min-width="200">
            <template #default="{ row }">
              <div class="rule-title">
                <strong>{{ row.name }}</strong>
                <div class="rule-title__tags">
                  <code class="mono">{{ row.code }} · v{{ row.version }}</code>
                  <DemoBadge v-if="row.isDemo" small />
                </div>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="状态" min-width="96">
            <template #default="{ row }"><StatusTag :status="row.status" /></template>
          </el-table-column>
          <el-table-column label="来源与适用范围" min-width="220">
            <template #default="{ row }">
              <div class="source-cell">
                <span>{{ row.source || '—' }}</span>
                <small>{{ row.scope || '—' }}</small>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="结构" min-width="160">
            <template #default="{ row }">
              <span class="struct-text">{{ row.ruleCount }} 条区间 · {{ row.itemCount }} 个项目</span>
              <small class="struct-sub">分组 {{ row.groups.join('、') || '—' }}</small>
            </template>
          </el-table-column>
          <el-table-column label="创建 / 启用" min-width="160">
            <template #default="{ row }">
              <div class="source-cell">
                <span>{{ row.createdByName || '—' }}</span>
                <small>创建 {{ formatDateTime(row.createdAt) }}</small>
                <small v-if="row.publishedAt">启用 {{ formatDateTime(row.publishedAt) }}</small>
                <small v-else>尚未启用</small>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="操作" min-width="200" fixed="right">
            <template #default="{ row }">
              <div class="table-actions">
                <el-button link type="primary" @click="openRule(row)">{{ row.status === 'DRAFT' ? '编辑草稿' : '查看版本' }}</el-button>
                <el-button link type="primary" :loading="cloningId === row.id" @click="handleClone(row)">复制为新版本</el-button>
              </div>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </section>
  </div>
</template>

<style scoped>
.constraint-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: var(--radius-pill);
  background: var(--color-demo-bg);
  border: 1px solid var(--color-demo-border);
  color: var(--color-demo-fg);
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1.5;
  cursor: pointer;
}
.constraint-badge .el-icon {
  font-size: var(--text-base);
}
.constraint-badge:hover {
  background: var(--color-demo-border);
}
.constraint-section + .constraint-section {
  margin-top: 18px;
}

.constraint-section h3 {
  margin: 0 0 6px;
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: 1.6;
  color: var(--color-text-primary);
}

.constraint-section p,
.constraint-section ul {
  margin: 0;
  font-size: var(--text-sm);
  line-height: 1.7;
  color: var(--color-text-secondary);
}

.constraint-section ul {
  padding-left: 20px;
}

.constraint-section li + li {
  margin-top: 4px;
}

.summary-row {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}

.summary-chip {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 9px 15px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  box-shadow: var(--shadow-card);
}

.summary-chip span {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.summary-chip strong {
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--color-text-primary);
}

.summary-chip--draft strong {
  color: var(--color-warning);
}

.summary-chip--enabled strong {
  color: var(--color-primary-hover);
}

.rule-title {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.rule-title strong {
  font-size: var(--text-base);
  color: var(--color-text-primary);
  line-height: 1.5;
}

.rule-title__tags {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.rule-title__tags code {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  background: var(--color-bg-muted);
  padding: 1px 6px;
  border-radius: var(--radius-md);
}

.source-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  line-height: 1.5;
}

.source-cell span {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.source-cell small {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.struct-text {
  display: block;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.struct-sub {
  display: block;
  margin-top: 2px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

/* 表格单元格：规则名称、来源与分组信息换行完整展示，不做单行省略 */
.table-shell :deep(.cell) {
  white-space: normal;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.rule-title strong,
.source-cell span,
.source-cell small,
.struct-text,
.struct-sub {
  max-width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>
