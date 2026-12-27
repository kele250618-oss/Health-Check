<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  getNotificationPreferences,
  NOTIFICATION_TYPE_LABELS,
  updateNotificationPreferences,
} from '@/api/notification'

/**
 * 通知偏好/免打扰：只影响可选通知；系统公告与教师待办/成绩申诉处理为强制通知。
 * 免打扰开启时暂停所有可选通知，关闭后按各类型开关恢复。
 */
const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ (e: 'update:modelValue', value: boolean): void }>()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const loading = ref(false)
const saving = ref(false)
const error = ref('')
const dndEnabled = ref(false)
const optionalTypes = ref<Record<string, boolean>>({})
const mandatoryTypes = ref<string[]>([])

const typeLabel = (type: string) => NOTIFICATION_TYPE_LABELS[type] ?? type
const optionalOptions = computed(() =>
  Object.keys(optionalTypes.value).map((type) => ({ type, label: typeLabel(type) })))
const mandatoryLabels = computed(() => mandatoryTypes.value.map(typeLabel))

async function load() {
  loading.value = true
  error.value = ''
  dndEnabled.value = false
  optionalTypes.value = {}
  mandatoryTypes.value = []
  try {
    const result = await getNotificationPreferences()
    dndEnabled.value = result.dndEnabled
    optionalTypes.value = { ...result.optionalTypes }
    mandatoryTypes.value = result.mandatoryTypes
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : '通知偏好加载失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) void load()
  },
  { immediate: true },
)

async function save() {
  if (saving.value) return
  saving.value = true
  error.value = ''
  try {
    const result = await updateNotificationPreferences({
      dndEnabled: dndEnabled.value,
      optionalTypes: { ...optionalTypes.value },
    })
    dndEnabled.value = result.dndEnabled
    optionalTypes.value = { ...result.optionalTypes }
    mandatoryTypes.value = result.mandatoryTypes
    ElMessage.success('通知偏好已保存')
    visible.value = false
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : '通知偏好保存失败，请稍后重试'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <el-dialog v-model="visible" title="通知偏好" width="min(560px, 94vw)" destroy-on-close>
    <div v-if="loading" class="pref-state" aria-live="polite">正在读取通知偏好…</div>
    <div v-else-if="error && mandatoryTypes.length === 0 && Object.keys(optionalTypes).length === 0" class="pref-state pref-state--error" role="alert">
      <p>{{ error }}</p>
      <el-button type="primary" plain @click="load">重试</el-button>
    </div>
    <div v-else class="pref-body">
      <div class="pref-dnd">
        <div>
          <strong>免打扰</strong>
          <p>开启后暂停所有可选通知；系统公告与教师待办不受影响。</p>
        </div>
        <el-switch v-model="dndEnabled" aria-label="免打扰" />
      </div>

      <section class="pref-section" aria-label="可选通知类型">
        <h4>可选通知</h4>
        <p class="pref-section__hint">关闭或免打扰期间不生成对应站内通知，结束后不会补发。</p>
        <div v-for="option in optionalOptions" :key="option.type" class="pref-row">
          <span>{{ option.label }}</span>
          <el-switch
            v-model="optionalTypes[option.type]"
            :disabled="dndEnabled"
            :aria-label="`接收${option.label}`"
          />
        </div>
      </section>

      <section class="pref-section pref-section--mandatory" aria-label="始终接收的通知">
        <h4>始终接收</h4>
        <p class="pref-section__hint">这些通知与公告涉及待办或必须传达的信息，不可关闭。</p>
        <div class="pref-tags">
          <el-tag v-for="label in mandatoryLabels" :key="label" size="small" effect="plain">
            {{ label }}
          </el-tag>
        </div>
      </section>

      <p v-if="error" class="pref-error" role="alert">{{ error }}</p>
    </div>
    <template #footer>
      <el-button :disabled="saving" @click="visible = false">取消</el-button>
      <el-button
        type="primary"
        :loading="saving"
        :disabled="loading || optionalOptions.length === 0"
        @click="save"
      >
        保存
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.pref-state {
  min-height: 120px;
  display: grid;
  place-items: center;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
}

.pref-state--error {
  gap: var(--space-3);
}

.pref-state--error p {
  margin: 0;
  color: var(--color-danger);
}

.pref-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.pref-dnd {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-subtle);
}

.pref-dnd strong {
  color: var(--color-text-primary);
  font-size: var(--text-sm);
}

.pref-dnd p,
.pref-section__hint {
  margin: 4px 0 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.6;
}

.pref-section h4 {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text-primary);
}

.pref-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: 8px 0;
  border-bottom: 1px solid var(--color-border-light);
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.pref-row:last-child {
  border-bottom: 0;
}

.pref-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: var(--space-2);
}

.pref-error {
  margin: 0;
  color: var(--color-danger);
  font-size: var(--text-sm);
  line-height: 1.6;
}
</style>
