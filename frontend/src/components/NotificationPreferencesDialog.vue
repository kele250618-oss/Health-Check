<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  getNotificationPreferences,
  NOTIFICATION_TYPE_LABELS,
  updateNotificationPreferences,
  type NotificationChannels,
  type NotificationPreferences,
} from '@/api/notification'

/**
 * 通知偏好/免打扰：只影响可选通知；系统公告与教师待办/成绩申诉处理为强制通知。
 * 免打扰支持按日时段：起止时间均为空表示全天；仅填写一端不允许保存。
 * 邮件/短信/微信当前没有发送服务，开关只保存偏好，不代表会实际送达。
 */
const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ (e: 'update:modelValue', value: boolean): void }>()

const DND_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/
const CHANNEL_OPTIONS: ReadonlyArray<{ key: keyof NotificationChannels; label: string }> = [
  { key: 'IN_APP', label: '站内' },
  { key: 'EMAIL', label: '邮件' },
  { key: 'SMS', label: '短信' },
  { key: 'WECHAT', label: '微信' },
]
const CHANNEL_KEYS = CHANNEL_OPTIONS.map((option) => option.key)

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const loading = ref(false)
const saving = ref(false)
const error = ref('')
const dndEnabled = ref(false)
const dndStartTime = ref<string | null>(null)
const dndEndTime = ref<string | null>(null)
const dndActive = ref(false)
const optionalTypes = ref<Record<string, boolean>>({})
const mandatoryTypes = ref<string[]>([])
const channels = ref<NotificationChannels>(defaultChannels())
const availableChannels = ref<string[]>([])
const unavailableChannels = ref<string[]>([])

function defaultChannels(): NotificationChannels {
  return { IN_APP: true, EMAIL: false, SMS: false, WECHAT: false }
}

function channelsFromResponse(value?: Partial<NotificationChannels> | null): NotificationChannels {
  return {
    IN_APP: value?.IN_APP ?? true,
    EMAIL: value?.EMAIL ?? false,
    SMS: value?.SMS ?? false,
    WECHAT: value?.WECHAT ?? false,
  }
}

/** 后端约定 HH:mm；兼容可能带秒的历史值，空字符串统一为 null。 */
function normalizeTime(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(trimmed)
  if (!match) return trimmed
  return `${match[1].padStart(2, '0')}:${match[2]}`
}

function isChannelKey(value: string): value is keyof NotificationChannels {
  return (CHANNEL_KEYS as readonly string[]).includes(value)
}

function isTimeFormatValid(value: string): boolean {
  return DND_TIME_PATTERN.test(value)
}

const typeLabel = (type: string) => NOTIFICATION_TYPE_LABELS[type] ?? type
const optionalOptions = computed(() =>
  Object.keys(optionalTypes.value).map((type) => ({ type, label: typeLabel(type) })))
const mandatoryLabels = computed(() => mandatoryTypes.value.map(typeLabel))

const normalizedStartTime = computed(() => normalizeTime(dndStartTime.value))
const normalizedEndTime = computed(() => normalizeTime(dndEndTime.value))

/** 只填写一端会形成无法解释的时段；即使 DND 关闭也必须拦截，不能静默丢弃。 */
const dndTimeError = computed(() => {
  const start = normalizedStartTime.value
  const end = normalizedEndTime.value
  if (Boolean(start) !== Boolean(end)) {
    return '请同时填写开始时间和结束时间，或都留空（全天免打扰）。'
  }
  if ((start && !isTimeFormatValid(start)) || (end && !isTimeFormatValid(end))) {
    return '时间格式应为 HH:mm，请重新选择。'
  }
  return ''
})

const dndTimeHint = computed(() => {
  if (!dndEnabled.value) return ''
  const start = normalizedStartTime.value
  const end = normalizedEndTime.value
  if (!start && !end) return '未填写起止时间，免打扰将全天生效（00:00–24:00）。'
  if (!start || !end) return ''
  if (start === end) return '开始和结束时间相同，免打扰将全天生效。'
  if (start > end) return `免打扰时段：每日 ${start} 至次日 ${end}（跨午夜）。`
  return `免打扰时段：每日 ${start} 至 ${end}。`
})

const dndTimeMessage = computed(() => dndTimeError.value || dndTimeHint.value)

const availableChannelSet = computed(() => new Set(availableChannels.value))
const unavailableChannelSet = computed(() => new Set(unavailableChannels.value))
const channelOptions = computed(() =>
  CHANNEL_OPTIONS.map((option) => ({
    ...option,
    unavailable:
      unavailableChannelSet.value.has(option.key) || !availableChannelSet.value.has(option.key),
  })),
)
const unavailableChannelHint = computed(() => {
  const labels = channelOptions.value.filter((option) => option.unavailable).map((option) => option.label)
  if (labels.length === 0) return ''
  return `${labels.join('、')}暂未接入发送服务：开关仅保存偏好，不会实际发送消息。`
})

const saveDisabled = computed(
  () => loading.value || optionalOptions.value.length === 0 || Boolean(dndTimeError.value),
)

function normalizeAvailability(result: NotificationPreferences): {
  available: string[]
  unavailable: string[]
} {
  const rawAvailable = Array.isArray(result.availableChannels) ? result.availableChannels : null
  const rawUnavailable = Array.isArray(result.unavailableChannels) ? result.unavailableChannels : null
  if (!rawAvailable && !rawUnavailable) {
    // 兼容未返回渠道能力的旧数据：站内可用，外部渠道一律标为未接入。
    return { available: ['IN_APP'], unavailable: ['EMAIL', 'SMS', 'WECHAT'] }
  }
  const available = new Set((rawAvailable ?? []).filter(isChannelKey))
  const unavailable = new Set((rawUnavailable ?? []).filter(isChannelKey))
  if (!rawAvailable) {
    CHANNEL_KEYS.forEach((key) => {
      if (!unavailable.has(key)) available.add(key)
    })
  }
  if (!rawUnavailable) {
    CHANNEL_KEYS.forEach((key) => {
      if (!available.has(key)) unavailable.add(key)
    })
  }
  CHANNEL_KEYS.forEach((key) => {
    if (!available.has(key)) unavailable.add(key)
    if (unavailable.has(key)) available.delete(key)
  })
  return {
    available: CHANNEL_KEYS.filter((key) => available.has(key)),
    unavailable: CHANNEL_KEYS.filter((key) => unavailable.has(key)),
  }
}

function applyPreferences(result: NotificationPreferences) {
  dndEnabled.value = Boolean(result.dndEnabled)
  dndStartTime.value = normalizeTime(result.dndStartTime)
  dndEndTime.value = normalizeTime(result.dndEndTime)
  dndActive.value = Boolean(result.dndActive)
  optionalTypes.value = { ...(result.optionalTypes ?? {}) }
  mandatoryTypes.value = [...(result.mandatoryTypes ?? [])]
  channels.value = channelsFromResponse(result.channels)
  const availability = normalizeAvailability(result)
  availableChannels.value = availability.available
  unavailableChannels.value = availability.unavailable
}

async function load() {
  loading.value = true
  error.value = ''
  dndEnabled.value = false
  dndStartTime.value = null
  dndEndTime.value = null
  dndActive.value = false
  optionalTypes.value = {}
  mandatoryTypes.value = []
  channels.value = defaultChannels()
  availableChannels.value = []
  unavailableChannels.value = []
  try {
    applyPreferences(await getNotificationPreferences())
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
  if (saving.value || dndTimeError.value) return
  saving.value = true
  error.value = ''
  try {
    const result = await updateNotificationPreferences({
      dndEnabled: dndEnabled.value,
      dndStartTime: normalizedStartTime.value,
      dndEndTime: normalizedEndTime.value,
      optionalTypes: { ...optionalTypes.value },
      channels: { ...channels.value },
    })
    applyPreferences(result)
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
      <div class="pref-dnd-group">
        <div class="pref-dnd">
          <div class="pref-dnd__text">
            <div class="pref-dnd__title">
              <strong>免打扰</strong>
              <el-tag v-if="dndActive && dndEnabled" size="small" type="warning" effect="plain">
                免打扰生效中
              </el-tag>
            </div>
            <p>开启后按设定时段暂停可选通知；系统公告与教师待办不受影响。</p>
            <p v-if="dndActive && dndEnabled" class="pref-dnd__active" role="status">
              当前处于免打扰时段，可选通知不会发送。
            </p>
          </div>
          <el-switch v-model="dndEnabled" aria-label="免打扰" />
        </div>

        <template v-if="dndEnabled">
          <div class="pref-schedule__times">
            <div class="pref-time-field">
              <label for="notification-dnd-start-time">开始时间</label>
              <el-time-picker
                id="notification-dnd-start-time"
                v-model="dndStartTime"
                format="HH:mm"
                value-format="HH:mm"
                placeholder="选择开始时间"
                clearable
                aria-label="免打扰开始时间"
              />
            </div>
            <div class="pref-time-field">
              <label for="notification-dnd-end-time">结束时间</label>
              <el-time-picker
                id="notification-dnd-end-time"
                v-model="dndEndTime"
                format="HH:mm"
                value-format="HH:mm"
                placeholder="选择结束时间"
                clearable
                aria-label="免打扰结束时间"
              />
            </div>
          </div>
          <p
            class="pref-schedule__hint"
            :class="{ 'pref-schedule__hint--error': Boolean(dndTimeError) }"
            role="status"
            aria-live="polite"
          >
            {{ dndTimeMessage }}
          </p>
        </template>
        <p
          v-else-if="dndTimeError"
          class="pref-schedule__hint pref-schedule__hint--error"
          role="alert"
        >
          {{ dndTimeError }} 请开启免打扰后补全或清空。
        </p>
      </div>

      <section class="pref-section" aria-label="可选通知类型">
        <h4>可选通知</h4>
        <p class="pref-section__hint">仅当站内渠道和该类型均开启且不在免打扰时段时生成通知；免打扰结束后不会补发。</p>
        <div v-for="option in optionalOptions" :key="option.type" class="pref-row">
          <span>{{ option.label }}</span>
          <el-switch
            v-model="optionalTypes[option.type]"
            :disabled="dndEnabled"
            :aria-label="`接收${option.label}`"
          />
        </div>
      </section>

      <section class="pref-section" aria-label="接收渠道">
        <h4>接收渠道</h4>
        <p class="pref-section__hint">渠道开关仅代表接收偏好；外部渠道的送达仍取决于服务是否接入。</p>
        <p v-if="unavailableChannelHint" class="pref-section__hint pref-section__hint--warning" role="note">
          {{ unavailableChannelHint }}
        </p>
        <div v-for="channel in channelOptions" :key="channel.key" class="pref-row">
          <span class="pref-row__label">
            {{ channel.label }}
            <el-tag v-if="channel.unavailable" size="small" type="warning" effect="plain">
              未接入
            </el-tag>
          </span>
          <el-switch
            v-model="channels[channel.key]"
            :aria-label="`${channel.label}渠道`"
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
        :disabled="saveDisabled"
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

.pref-dnd-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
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

.pref-dnd__text {
  min-width: 0;
}

.pref-dnd__title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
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

.pref-dnd .pref-dnd__active {
  color: var(--color-warning);
}

.pref-schedule__times {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}

.pref-time-field {
  display: flex;
  flex: 1 1 180px;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.pref-time-field label {
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
}

.pref-time-field :deep(.el-date-editor.el-input) {
  width: 100%;
  min-width: 0;
}

.pref-schedule__hint {
  margin: 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.6;
}

.pref-schedule__hint--error {
  color: var(--color-danger);
}

.pref-section h4 {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text-primary);
}

.pref-section__hint--warning {
  color: var(--color-warning);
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

.pref-row__label {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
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
