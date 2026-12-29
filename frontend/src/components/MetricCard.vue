<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

const props = withDefaults(
  defineProps<{
    label: string
    value: string | number
    hint?: string
    tone?: 'primary' | 'accent' | 'info' | 'purple' | 'danger' | 'neutral'
    to?: string
    suffix?: string
    eyebrow?: string
  }>(),
  { hint: '', tone: 'primary', to: '', suffix: '', eyebrow: '' },
)

const wrapper = computed(() => (props.to ? RouterLink : 'div'))
const wrapperProps = computed(() => (props.to ? { to: props.to } : {}))
</script>

<template>
  <component
    :is="wrapper"
    v-bind="wrapperProps"
    class="metric"
    :class="[`metric--${tone}`, { 'metric--link': !!to }]"
  >
    <div class="metric__top">
      <span class="metric__label">{{ label }}</span>
      <span v-if="eyebrow" class="metric__eyebrow">{{ eyebrow }}</span>
      <span class="metric__icon" aria-hidden="true">
        <slot name="icon">
          <svg viewBox="0 0 24 24"><path d="M5 15l4.5-5 3.5 3 6-8" /><path d="M5 19h14" /></svg>
        </slot>
      </span>
    </div>
    <div class="metric__value num">
      {{ value }}<small v-if="suffix">{{ suffix }}</small>
    </div>
    <div v-if="hint" class="metric__hint">{{ hint }}</div>
  </component>
</template>

<style scoped>
.metric {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 16px 18px;
  min-height: 112px;
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-card);
  color: var(--color-text-primary);
  transition: border-color var(--motion-fast), background-color var(--motion-fast);
}

.metric--link:hover {
  border-color: var(--color-border-strong);
  background: var(--color-bg-muted);
}

.metric__top {
  display: flex;
  align-items: center;
  gap: 8px;
}

.metric__label {
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-text-secondary);
}

.metric__eyebrow {
  font-size: var(--text-2xs);
  font-weight: 500;
  color: var(--metric-color);
  background: var(--metric-soft);
  padding: 0 5px;
  border-radius: var(--radius-sm);
}

.metric__icon {
  margin-left: auto;
  width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-sm);
  background: var(--metric-soft);
  color: var(--metric-color);
  font-size: var(--text-md);
}

.metric__icon svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.metric__value {
  font-size: var(--text-xl);
  font-weight: 600;
  line-height: 1.2;
}

.metric__value small {
  margin-left: 4px;
  font-size: var(--text-xs);
  font-weight: 400;
  color: var(--color-text-tertiary);
}

.metric__hint {
  margin-top: auto;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.metric--primary {
  --metric-color: var(--color-primary);
  --metric-soft: var(--color-primary-soft);
}

.metric--accent {
  --metric-color: var(--color-warning);
  --metric-soft: var(--color-warning-soft);
}

.metric--info,
.metric--purple {
  --metric-color: var(--color-info);
  --metric-soft: var(--color-info-soft);
}

.metric--danger {
  --metric-color: var(--color-danger);
  --metric-soft: var(--color-danger-soft);
}

.metric--neutral {
  --metric-color: var(--color-text-secondary);
  --metric-soft: var(--color-bg-hover);
}
</style>
