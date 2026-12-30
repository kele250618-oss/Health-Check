<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Edit, Plus, RefreshRight, Switch } from '@element-plus/icons-vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import {
  getExtFeatureFlags,
  updateExtFeatureFlag,
  type ExtFeatureFlag,
  type ExtFeatureFlagUpdateRequest,
} from '@/api/ext'
import { ApiError } from '@/api/http'
import { formatDateTime } from '@/utils/format'

const KNOWN_FLAGS = [
  { flagKey: 'V2_ASSISTANT_ENABLED', label: '小析 AI 助手总开关' },
  { flagKey: 'V2_REPORT_AI', label: '分层报告 AI 解读' },
  { flagKey: 'V2_QUALITY_EVAL', label: '综合素质评价' },
  { flagKey: 'V2_PRESCRIPTION', label: 'FITT-VP 运动处方' },
  { flagKey: 'V2_NUTRITION', label: '营养参考' },
  { flagKey: 'V2_VENUE', label: '附近运动场所' },
] as const

const KNOWN_FLAG_LABELS: Record<string, string> = Object.fromEntries(
  KNOWN_FLAGS.map((item) => [item.flagKey, item.label]),
)

type FlagErrorKind = 'FORBIDDEN' | 'VALIDATION' | 'NETWORK' | 'OTHER'

const flags = ref<ExtFeatureFlag[]>([])
const loading = ref(true)
const loadError = ref('')
const loadErrorKind = ref<FlagErrorKind | null>(null)
const saveError = ref('')
const saving = ref(false)
const formVisible = ref(false)

const form = reactive({
  flagKey: 'V2_REPORT_AI',
  scopeType: 'GLOBAL' as 'GLOBAL' | 'CLASS',
  scopeKey: '*',
  enabled: true,
  description: '',
})

watch(
  () => form.scopeType,
  (scope) => {
    if (scope === 'GLOBAL') {
      form.scopeKey = '*'
    } else if (form.scopeKey === '*') {
      form.scopeKey = ''
    }
  },
)

const flagKeyOptions = computed(() => {
  const seen = new Set<string>()
  const options: { value: string; label: string }[] = []
  for (const item of KNOWN_FLAGS) {
    seen.add(item.flagKey)
    options.push({ value: item.flagKey, label: item.label })
  }
  for (const row of flags.value) {
    if (!row.flagKey || seen.has(row.flagKey)) continue
    seen.add(row.flagKey)
    options.push({ value: row.flagKey, label: `${row.flagKey}（未登记）` })
  }
  return options
})

const knownFlagSummaries = computed(() =>
  KNOWN_FLAGS.map((item) => {
    const rows = flags.value.filter((row) => row.flagKey === item.flagKey)
    const hasGlobal = rows.some((row) => row.scopeType === 'GLOBAL')
    const classCount = rows.filter((row) => row.scopeType === 'CLASS').length
    return {
      flagKey: item.flagKey,
      label: item.label,
      count: rows.length,
      configured: rows.length > 0,
      hasGlobal,
      classCount,
      statusLabel: rows.length === 0 ? '未配置（默认启用）' : `已配置 ${rows.length} 条`,
    }
  }),
)

function flagDisplayName(flagKey: string): string {
  return KNOWN_FLAG_LABELS[flagKey] || flagKey
}

function isKnownFlag(flagKey: string): boolean {
  return Object.prototype.hasOwnProperty.call(KNOWN_FLAG_LABELS, flagKey)
}

function canEditRow(row: ExtFeatureFlag): boolean {
  return row.scopeType === 'GLOBAL' || row.scopeType === 'CLASS'
}

function classifyError(err: unknown): FlagErrorKind {
  if (err instanceof ApiError) {
    if (err.status === 403) return 'FORBIDDEN'
    if (err.status === 422) return 'VALIDATION'
    if (err.status === 0 || err.code === 'NETWORK_ERROR' || err.code === 'TIMEOUT') return 'NETWORK'
    return 'OTHER'
  }
  if (err instanceof Error && /network|timeout|failed to fetch/i.test(err.message)) return 'NETWORK'
  return 'OTHER'
}

function describeError(err: unknown, mode: 'load' | 'save'): { title: string; description: string } {
  const kind = classifyError(err)
  const raw = err instanceof ApiError || err instanceof Error ? err.message : ''
  if (kind === 'FORBIDDEN') {
    return {
      title: '权限不足',
      description: `无权限${mode === 'load' ? '查看' : '修改'}灰度开关：仅管理员可操作${raw ? `（${raw}）` : ''}`,
    }
  }
  if (kind === 'VALIDATION') {
    const fieldMessage = err instanceof ApiError ? err.fieldErrors?.[0]?.message : ''
    return {
      title: '参数校验失败',
      description: `提交参数有误：${fieldMessage || raw || '请检查开关键、作用域与说明后重试'}`,
    }
  }
  if (kind === 'NETWORK') {
    return {
      title: '网络连接失败',
      description: `${raw || '无法连接服务器'}，请确认后端服务与网络后重试`,
    }
  }
  return {
    title: mode === 'load' ? '开关列表加载失败' : '保存失败',
    description: raw || '请求失败，请稍后重试',
  }
}

async function loadFlags() {
  loading.value = true
  loadError.value = ''
  loadErrorKind.value = null
  try {
    flags.value = await getExtFeatureFlags()
  } catch (err) {
    loadErrorKind.value = classifyError(err)
    const info = describeError(err, 'load')
    loadError.value = `${info.title}：${info.description}`
    if (loadErrorKind.value === 'FORBIDDEN') flags.value = []
  } finally {
    loading.value = false
  }
}

function resetForm(flagKey?: string) {
  form.flagKey = flagKey || KNOWN_FLAGS[0].flagKey
  form.scopeType = 'GLOBAL'
  form.scopeKey = '*'
  form.enabled = true
  form.description = ''
  saveError.value = ''
}

function openCreateForm() {
  resetForm()
  formVisible.value = true
}

function openEditForm(row: ExtFeatureFlag) {
  if (!canEditRow(row)) return
  form.flagKey = row.flagKey
  form.scopeType = row.scopeType === 'CLASS' ? 'CLASS' : 'GLOBAL'
  form.scopeKey = row.scopeType === 'CLASS' ? row.scopeKey : '*'
  form.enabled = row.enabled
  form.description = row.description || ''
  saveError.value = ''
  formVisible.value = true
}

function cancelForm() {
  formVisible.value = false
  saveError.value = ''
}

function validateForm(): string {
  if (!form.flagKey.trim()) return '请选择开关键'
  if (form.flagKey.trim().length > 64) return '开关键长度不超过 64'
  if (form.scopeType !== 'GLOBAL' && form.scopeType !== 'CLASS') return '作用域仅支持 GLOBAL/CLASS'
  if (form.scopeType === 'GLOBAL') {
    if (form.scopeKey !== '*') return 'GLOBAL 作用域键固定为 *'
  } else {
    const key = form.scopeKey.trim()
    if (!/^[1-9]\d*$/.test(key)) return 'CLASS 作用域键必须为正整数班级 ID（如 1、12）'
    if (key.length > 64) return '作用域键长度不超过 64'
  }
  if (form.description.length > 250) return '说明最多 250 字'
  return ''
}

async function handleSave() {
  if (saving.value) return
  saveError.value = ''
  const validation = validateForm()
  if (validation) {
    saveError.value = validation
    ElMessage.warning(validation)
    return
  }
  const flagKey = form.flagKey.trim()
  const scopeKey = form.scopeType === 'GLOBAL' ? '*' : form.scopeKey.trim()
  const description = form.description.trim() ? form.description.trim() : null
  const payload: ExtFeatureFlagUpdateRequest = {
    scopeType: form.scopeType,
    scopeKey,
    enabled: form.enabled,
    description,
  }
  const stateLabel = form.enabled ? '启用' : '停用（回退纯规则）'
  try {
    await ElMessageBox.confirm(
      `将「${flagDisplayName(flagKey)}（${flagKey}）」在 ${form.scopeType}:${scopeKey} 保存为${stateLabel}。` +
        '保存会覆盖该组合的开关配置并写入审计，清空 10 秒缓存后生效；停用即回退纯规则，不会创建或删除配置行。',
      '确认保存灰度开关',
      {
        confirmButtonText: '确认保存',
        cancelButtonText: '取消',
        type: form.enabled ? 'info' : 'warning',
      },
    )
  } catch {
    return
  }
  saving.value = true
  try {
    await updateExtFeatureFlag(flagKey, payload)
    ElMessage.success(`灰度开关已保存（${stateLabel}），约 10 秒内生效`)
    formVisible.value = false
    await loadFlags()
  } catch (err) {
    const info = describeError(err, 'save')
    saveError.value = `${info.title}：${info.description}`
    ElMessage.error(saveError.value)
  } finally {
    saving.value = false
  }
}

onMounted(loadFlags)
</script>

<template>
  <section class="panel flags-panel">
    <div class="panel__head flags-panel__head">
      <div>
        <h2>灰度开关与回退</h2>
      </div>
      <div class="flags-panel__actions">
        <PageHelpTip
          label="灰度说明"
          content="V2 扩展能力灰度开关：CLASS 按班级 ID 覆盖且优先于 GLOBAL；未配置默认启用；回退方式只有停用（enabled=false）并回退纯规则，系统不提供删除开关接口。"
        />
        <el-button :loading="loading" @click="loadFlags"><el-icon><RefreshRight /></el-icon><span>刷新开关</span></el-button>
        <el-button type="primary" :disabled="loading || loadErrorKind === 'FORBIDDEN'" @click="openCreateForm">
          <el-icon><Plus /></el-icon><span>新增/修改开关</span>
        </el-button>
      </div>
    </div>

    <div class="known-grid" aria-label="已知灰度开关">
      <div v-for="item in knownFlagSummaries" :key="item.flagKey" class="known-card">
        <div class="cell-main">
          <strong>{{ item.label }}</strong>
          <span class="mono cell-sub">{{ item.flagKey }}</span>
        </div>
        <StatusTag
          :status="item.configured ? 'ENABLED' : 'DRAFT'"
          :label="item.statusLabel"
          subtle
        />
        <span class="cell-sub">
          <template v-if="!item.configured">未配置（默认启用），可按需为全局或班级启用/停用</template>
          <template v-else>
            GLOBAL {{ item.hasGlobal ? '已配置' : '未配置（默认启用）' }} · CLASS {{ item.classCount }} 条
          </template>
        </span>
      </div>
    </div>

    <StatePanel v-if="loading && flags.length === 0" type="loading" compact />
    <StatePanel
      v-else-if="loadError"
      type="error"
      :title="loadErrorKind === 'FORBIDDEN' ? '无权限查看灰度开关' : '灰度开关加载失败'"
      :description="loadError"
      :retry-text="loadErrorKind === 'NETWORK' ? '重试加载' : '重新加载'"
      @retry="loadFlags"
    />

    <template v-else>
      <StatePanel
        v-if="flags.length === 0"
        type="empty"
        compact
        title="尚未配置灰度开关"
        description="当前所有已知开关均未配置并默认启用；可使用右上角「新增/修改开关」新增 GLOBAL 或 CLASS 配置。"
      />
      <el-table v-else :data="flags" size="small" stripe>
        <el-table-column label="开关" min-width="170">
          <template #default="{ row }">
            <div class="cell-main">
              <strong>{{ flagDisplayName(row.flagKey) }}</strong>
              <span v-if="isKnownFlag(row.flagKey)" class="mono cell-sub">{{ row.flagKey }}</span>
              <span v-else class="cell-sub">未登记开关 · 超出已知清单，按原样展示与操作</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="作用域" min-width="150">
          <template #default="{ row }">
            <div class="cell-main">
              <span class="mono">{{ row.scopeType }}:{{ row.scopeKey }}</span>
              <span v-if="row.scopeType === 'CLASS'" class="cell-sub cell-sub--hint">优先于 GLOBAL</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="160">
          <template #default="{ row }">
            <StatusTag
              :status="row.enabled ? 'ENABLED' : 'ARCHIVED'"
              :label="row.enabled ? '已启用' : '已停用（回退纯规则）'"
            />
          </template>
        </el-table-column>
        <el-table-column label="说明" min-width="180">
          <template #default="{ row }">
            <span class="cell-sub">{{ row.description || '—' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="更新人" min-width="100">
          <template #default="{ row }">
            <span class="cell-sub">{{ row.updatedBy === null || row.updatedBy === undefined ? '—' : `用户 #${row.updatedBy}` }}</span>
          </template>
        </el-table-column>
        <el-table-column label="更新时间" min-width="140">
          <template #default="{ row }">
            <span class="cell-sub">{{ formatDateTime(row.updatedAt) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="110" fixed="right">
          <template #default="{ row }">
            <el-button
              v-if="canEditRow(row)"
              size="small"
              text
              @click="openEditForm(row)"
            >
              <el-icon><Edit /></el-icon><span>编辑/回退</span>
            </el-button>
            <span v-else class="cell-sub">仅支持 GLOBAL/CLASS</span>
          </template>
        </el-table-column>
      </el-table>
    </template>

    <div v-if="formVisible" class="flag-form">
      <div class="flag-form__head">
        <h3>新增或修改开关</h3>
        <div class="section-head__side">
          <PageHelpTip
            label="保存说明"
            content="同一 flagKey + 作用域仅一条配置，保存会覆盖启用状态与说明；需要回退时将启用状态关闭为「停用（回退纯规则）」。"
          />
        </div>
      </div>
      <div class="flag-form__grid">
        <label class="field">
          <span>开关键</span>
          <el-select v-model="form.flagKey" aria-label="开关键" :disabled="saving">
            <el-option
              v-for="opt in flagKeyOptions"
              :key="opt.value"
              :label="`${opt.label}（${opt.value}）`"
              :value="opt.value"
            />
          </el-select>
        </label>
        <label class="field">
          <span>作用域</span>
          <el-select v-model="form.scopeType" aria-label="作用域" :disabled="saving">
            <el-option label="GLOBAL（全局，优先级低）" value="GLOBAL" />
            <el-option label="CLASS（按班级，优先于 GLOBAL）" value="CLASS" />
          </el-select>
        </label>
        <label class="field">
          <span>作用域键（GLOBAL 固定 *；CLASS 填正整数班级 ID）</span>
          <el-input
            v-model="form.scopeKey"
            aria-label="作用域键"
            :disabled="form.scopeType === 'GLOBAL' || saving"
            :placeholder="form.scopeType === 'GLOBAL' ? '*' : '例如 1'"
            maxlength="64"
          />
        </label>
        <label class="field field--switch">
          <span>启用状态（关闭即回退纯规则）</span>
          <el-switch v-model="form.enabled" active-text="启用" inactive-text="停用（回退）" :disabled="saving" />
        </label>
        <label class="field field--full">
          <span>说明（最多 250 字，写入开关记录与审计）</span>
          <el-input
            v-model="form.description"
            type="textarea"
            :rows="2"
            maxlength="250"
            show-word-limit
            aria-label="开关说明"
            :disabled="saving"
          />
        </label>
      </div>
      <p class="dialog-hint">
        停用后对应能力（分层报告 AI 解读 / 综合素质评价 / FITT-VP 运动处方 / 营养参考 / 附近运动场所）回退为纯规则或本地模板；
        服务端缓存默认 10 秒，保存后约 10 秒内生效；数据库异常时也按停用处理。不会删除已有配置记录。
      </p>
      <p v-if="saveError" class="flag-form__error" role="alert">{{ saveError }}</p>
      <div class="flag-form__actions">
        <el-button :disabled="saving" @click="cancelForm">取消</el-button>
        <el-button type="primary" :loading="saving" @click="handleSave">
          <el-icon><Switch /></el-icon><span>保存开关</span>
        </el-button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.flags-panel {
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  padding: var(--space-4);
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.panel__head h2 {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}

.panel__head p {
  margin-top: 4px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.5;
}

.flags-panel__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
}

.flags-panel__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.known-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(190px, 100%), 1fr));
  gap: var(--space-3);
}

.known-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: var(--space-3);
  border-radius: var(--radius-md);
  border: 1px solid var(--color-border-light);
  background: var(--color-bg-muted);
}

.cell-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  line-height: 1.45;
}

.cell-main strong {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}

.cell-sub {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  word-break: break-all;
}

.cell-sub--hint {
  color: var(--color-info);
}

.mono {
  font-family: var(--font-mono);
}

.flag-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-3);
  border-radius: var(--radius-md);
  border: 1px solid var(--color-border);
  background: var(--color-bg-muted);
}

.flag-form__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.flag-form__head h3 {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}

.flag-form__head p {
  margin-top: 4px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.5;
}

.flag-form__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
  align-items: end;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.field :deep(.el-input-number),
.field :deep(.el-select) {
  width: 100%;
}

.field--full {
  grid-column: 1 / -1;
}

.field--switch {
  justify-content: flex-start;
}

.dialog-hint {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.6;
  border-top: 1px dashed var(--color-border);
  padding-top: var(--space-2);
}

.flag-form__error {
  font-size: var(--text-xs);
  color: var(--color-danger);
  background: var(--color-danger-soft);
  border: 1px solid var(--color-danger-border);
  border-radius: var(--radius-sm);
  padding: var(--space-2);
  line-height: 1.5;
}

.flag-form__actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}

@media (max-width: 700px) {
  .flag-form__grid {
    grid-template-columns: 1fr;
  }
}

/* 表格单元格：超出列宽时单行省略，不折行、不改列宽与行高 */
:deep(.el-table .cell) {
  white-space: nowrap;
}

:deep(.el-table .cell-main > *) {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

:deep(.el-table .cell > .cell-sub) {
  display: block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
