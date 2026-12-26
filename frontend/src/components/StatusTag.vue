<script setup lang="ts">
import { computed } from 'vue'
import { STATUS_LABELS, STATUS_TONES } from '@/utils/format'

const props = withDefaults(
  defineProps<{
    status: string | null | undefined
    label?: string
    subtle?: boolean
    dot?: boolean
  }>(),
  { label: '', subtle: false, dot: true },
)

const text = computed(() => {
  if (!props.status) return props.label || '—'
  return props.label || STATUS_LABELS[props.status] || props.status
})

const tone = computed(() => STATUS_TONES[props.status || ''] || 'neutral')
</script>

<template>
  <span class="tag" :class="[`tag--${tone}`, { 'tag--subtle': subtle }]">
    <i v-if="dot" class="tag__dot" aria-hidden="true"></i>{{ text }}
  </span>
</template>

<style scoped>
/* 四种成绩状态均同时保留文字 + 圆点，不单靠颜色区分 */
.tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  font-size: var(--text-xs);
  font-weight: 500;
  line-height: 1.5;
  white-space: nowrap;
  border: 1px solid var(--color-border);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
}

.tag__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex: none;
}

.tag--success {
  color: var(--color-success);
  background: var(--color-success-soft);
  border-color: var(--color-success-border);
}

.tag--info,
.tag--purple {
  color: var(--color-info);
  background: var(--color-info-soft);
  border-color: var(--color-info-border);
}

.tag--warning {
  color: var(--color-warning);
  background: var(--color-warning-soft);
  border-color: var(--color-warning-border);
}

.tag--danger {
  color: var(--color-danger);
  background: var(--color-danger-soft);
  border-color: var(--color-danger-border);
}

.tag--subtle {
  background: transparent;
  border-color: transparent;
  padding-left: 0;
  padding-right: 0;
}
</style>
