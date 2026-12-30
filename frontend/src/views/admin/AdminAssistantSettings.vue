<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { RefreshRight, Setting } from '@element-plus/icons-vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import {
  getAssistantConfig,
  updateAssistantConfig,
  type AssistantConfigView,
  type AssistantModelMode,
} from '@/api/ext'
import { ApiError } from '@/api/http'

const emit = defineEmits<{
  (e: 'go-channels'): void
}>()

const HEALTH_LABELS: Record<string, string> = { HEALTHY: '健康', UNHEALTHY: '不可用', UNKNOWN: '未探测' }
const SOURCE_LABELS: Record<string, string> = {
  SPECIFIC: '指定渠道',
  GLOBAL_DEFAULT: '全局默认',
  FALLBACK: '备用回退',
  NONE: '无可用渠道',
}

const loading = ref(true)
const loadError = ref('')
const saving = ref(false)
const saveError = ref('')
const config = ref<AssistantConfigView | null>(null)

const form = reactive({
  enabled: true,
  modelMode: 'GLOBAL' as AssistantModelMode,
  providerId: null as number | null,
})

const providers = computed(() => config.value?.providers || [])

const effectiveModelText = computed(() => {
  const cfg = config.value
  if (!cfg) return '未知'
  if (!cfg.effectiveModelLabel) return '暂无可用模型渠道（将回退规则问答）'
  if (cfg.effectiveSource === 'GLOBAL_DEFAULT') return `跟随全局默认：${cfg.effectiveModelLabel}`
  if (cfg.effectiveSource === 'FALLBACK') return `降级备用：${cfg.effectiveModelLabel}`
  return cfg.effectiveModelLabel
})

const selectedProviderUnavailable = computed(() => {
  if (!config.value) return false
  if (config.value.modelMode !== 'SPECIFIC' || config.value.providerId == null) return false
  return !providers.value.some((item) => item.id === config.value?.providerId)
})

function providerLabel(item: { providerName: string; modelName: string; healthStatus: string }): string {
  return `${item.providerName} · ${item.modelName}（${HEALTH_LABELS[item.healthStatus] || item.healthStatus}）`
}

function messageOf(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    const fieldMessage = error.fieldErrors?.[0]?.message
    return fieldMessage || error.message || fallback
  }
  return error instanceof Error && error.message ? error.message : fallback
}

function syncForm(cfg: AssistantConfigView): void {
  form.enabled = cfg.enabled === true
  form.modelMode = cfg.modelMode === 'SPECIFIC' ? 'SPECIFIC' : 'GLOBAL'
  form.providerId = cfg.providerId ?? null
}

async function loadConfig(): Promise<void> {
  loading.value = true
  loadError.value = ''
  saveError.value = ''
  try {
    const result = await getAssistantConfig()
    config.value = result
    syncForm(result)
  } catch (error) {
    loadError.value = messageOf(error, '小析助手配置加载失败，请稍后重试')
    config.value = null
  } finally {
    loading.value = false
  }
}

function selectMode(mode: AssistantModelMode): void {
  form.modelMode = mode
  if (mode === 'GLOBAL') {
    form.providerId = null
  } else if (form.providerId == null && providers.value.length > 0) {
    form.providerId = providers.value[0].id
  }
}

function handleModeValue(value: string | number | boolean | undefined): void {
  selectMode(value === 'SPECIFIC' ? 'SPECIFIC' : 'GLOBAL')
}

async function handleSave(): Promise<void> {
  if (saving.value || !config.value) return
  saveError.value = ''
  if (form.modelMode === 'SPECIFIC' && form.providerId == null) {
    saveError.value = '选择指定模型渠道时，请先选择要接入的模型渠道。'
    ElMessage.warning(saveError.value)
    return
  }
  if (config.value.enabled && !form.enabled) {
    try {
      await ElMessageBox.confirm(
        '停用后学生端将隐藏小析入口，问答与状态提示接口暂停使用；体测、报告、训练、饮食等主流程不受影响。',
        '停用小析 AI 助手',
        {
          confirmButtonText: '确认停用',
          cancelButtonText: '取消',
          type: 'warning',
        },
      )
    } catch {
      return
    }
  }
  saving.value = true
  try {
    const updated = await updateAssistantConfig({
      enabled: form.enabled,
      modelMode: form.modelMode,
      providerId: form.modelMode === 'SPECIFIC' ? form.providerId : null,
    })
    config.value = updated
    syncForm(updated)
    ElMessage.success('小析助手设置已保存，约 10 秒内生效')
  } catch (error) {
    saveError.value = messageOf(error, '小析助手设置保存失败，请稍后重试')
    ElMessage.error(saveError.value)
  } finally {
    saving.value = false
  }
}

onMounted(loadConfig)
</script>

<template>
  <section class="panel assistant-panel" aria-label="小析 AI 助手设置">
    <div class="panel__head">
      <div>
        <h2>小析 AI 助手</h2>
        <p>控制学生端小析入口是否启用，以及小析调用哪个模型渠道。模型密钥与连通性仍在「模型渠道」中维护。</p>
      </div>
      <div class="assistant-panel__actions">
        <PageHelpTip
          label="小析助手说明"
          content="总开关关闭后学生端入口隐藏，问答与状态提示接口返回 403；天气与每日摘要接口不受影响。指定模型渠道会同时作用于对话问答和状态参考提示，保存后约 10 秒内生效。"
        />
        <el-button :loading="loading" @click="loadConfig">
          <el-icon><RefreshRight /></el-icon><span>刷新</span>
        </el-button>
      </div>
    </div>

    <StatePanel v-if="loading && !config" type="loading" compact />

    <StatePanel
      v-else-if="loadError"
      type="error"
      title="小析助手配置加载失败"
      :description="loadError"
      retry-text="重试加载"
      @retry="loadConfig"
    />

    <template v-else-if="config">
      <div class="assistant-summary" aria-label="当前运行状态">
        <div class="summary-card">
          <span class="summary-card__label">运行状态</span>
          <div class="summary-card__value">
            <StatusTag
              :status="config.enabled ? 'ENABLED' : 'ARCHIVED'"
              :label="config.enabled ? '已启用' : '已停用'"
            />
          </div>
        </div>
        <div class="summary-card summary-card--wide">
          <span class="summary-card__label">当前生效模型</span>
          <strong class="summary-card__value">{{ effectiveModelText }}</strong>
        </div>
        <div class="summary-card">
          <span class="summary-card__label">模型来源</span>
          <strong class="summary-card__value">{{ SOURCE_LABELS[config.effectiveSource] || config.effectiveSource || '未知' }}</strong>
        </div>
      </div>

      <div v-if="selectedProviderUnavailable" class="assistant-notice assistant-notice--warning" role="alert">
        所选渠道已停用或不可用，请重新选择可用渠道，或切回「跟随全局默认模型」。
      </div>

      <div class="assistant-form">
        <div class="assistant-field assistant-field--switch">
          <div class="assistant-field__head">
            <strong>启用小析 AI 助手</strong>
            <span>学生端学生账号可见小析悬浮入口并可使用问答、状态参考；关闭后隐藏入口并暂停相关接口。</span>
          </div>
          <el-switch
            v-model="form.enabled"
            class="assistant-enabled-switch"
            active-text="已启用"
            inactive-text="已停用"
            :disabled="saving"
          />
        </div>

        <div class="assistant-field">
          <div class="assistant-field__head">
            <strong>接入模型</strong>
            <span>跟随全局默认不需要单独选择渠道；指定模型渠道会同时用于「对话问答」与「状态参考提示」。</span>
          </div>
          <el-radio-group
            :model-value="form.modelMode"
            class="assistant-mode"
            :disabled="saving"
            @update:model-value="handleModeValue"
          >
            <el-radio-button value="GLOBAL">跟随全局默认模型</el-radio-button>
            <el-radio-button value="SPECIFIC">指定模型渠道</el-radio-button>
          </el-radio-group>
        </div>

        <div v-if="form.modelMode === 'SPECIFIC'" class="assistant-field assistant-field--provider">
          <div class="assistant-field__head">
            <strong>选择模型渠道</strong>
            <span>仅列出已启用渠道；未探测或探测不健康的渠道会在保存前校验或触发探测。</span>
          </div>
          <el-select
            v-model="form.providerId"
            class="assistant-provider-select"
            placeholder="请选择已启用模型渠道"
            :disabled="saving || providers.length === 0"
          >
            <el-option
              v-for="item in providers"
              :key="item.id"
              :label="providerLabel(item)"
              :value="item.id"
            />
          </el-select>
        </div>

        <div v-if="providers.length === 0" class="assistant-notice assistant-notice--empty">
          <el-icon><Setting /></el-icon>
          <span>尚未配置可用模型渠道。可先到「模型渠道」新增、启用并探测渠道，再回来指定小析接入模型。</span>
          <el-button type="primary" plain size="small" @click="emit('go-channels')">前往模型渠道</el-button>
        </div>

        <p v-if="saveError" class="assistant-error" role="alert">{{ saveError }}</p>

        <div class="assistant-actions">
          <el-button type="primary" class="assistant-save" :loading="saving" :disabled="loading" @click="handleSave">
            保存设置
          </el-button>
          <span class="assistant-actions__hint">保存会写入审计日志；停用前需二次确认。</span>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.panel {
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  padding: 20px;
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.panel__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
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
  line-height: 1.6;
  max-width: 780px;
}

.assistant-panel__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.assistant-summary {
  display: grid;
  grid-template-columns: minmax(120px, 0.8fr) minmax(220px, 1.6fr) minmax(120px, 0.8fr);
  gap: var(--space-3);
}

.summary-card {
  background: var(--color-bg-muted);
  border-radius: var(--radius-xl);
  padding: var(--space-3) var(--space-4);
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.summary-card__label {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.summary-card__value {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  line-height: 1.5;
  word-break: break-word;
}

.assistant-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding-top: var(--space-2);
}

.assistant-field {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.assistant-field--switch {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-border-subtle, var(--color-border));
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
}

.assistant-field__head {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.assistant-field__head strong {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
}

.assistant-field__head span {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.5;
}

.assistant-provider-select {
  width: min(520px, 100%);
}

.assistant-notice {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.assistant-notice--warning {
  color: var(--color-warning);
  background: var(--color-warning-soft);
}

.assistant-notice--empty {
  color: var(--color-text-secondary, var(--color-text-primary));
  background: var(--color-bg-muted);
}

.assistant-error {
  color: var(--color-danger);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.assistant-actions {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding-top: var(--space-1);
}

.assistant-actions__hint {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

@media (max-width: 900px) {
  .assistant-summary {
    grid-template-columns: 1fr;
  }

  .assistant-field--switch {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>