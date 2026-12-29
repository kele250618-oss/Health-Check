<script setup lang="ts">
import { ElSkeleton } from 'element-plus'

withDefaults(
  defineProps<{
    type: 'loading' | 'empty' | 'error'
    title?: string
    description?: string
    retryText?: string
    compact?: boolean
  }>(),
  { title: '', description: '', retryText: '重新加载', compact: false },
)

defineEmits<{ (e: 'retry'): void }>()
</script>

<template>
  <div class="state-panel" :class="[`state-panel--${type}`, { 'state-panel--compact': compact }]" role="status">
    <!-- 加载态：骨架屏（默认 5 行），不再使用全屏/旋转圆环 -->
    <div v-if="type === 'loading'" class="state-panel__skeleton" aria-hidden="true">
      <ElSkeleton :rows="compact ? 3 : 5" animated />
    </div>
    <div v-else class="state-panel__icon" aria-hidden="true">
      <svg v-if="type === 'empty'" viewBox="0 0 48 48">
        <rect x="7" y="10" width="34" height="28" rx="4" fill="none" stroke="currentColor" stroke-width="2" />
        <path d="M7 26h9l2.5 5h11L32 26h9" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
        <path d="M18 18h12" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
      <svg v-else viewBox="0 0 48 48">
        <path d="M24 7l16 6v11c0 9.5-6.4 15.8-16 18-9.6-2.2-16-8.5-16-18V13l16-6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
        <path d="M24 17v9" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
        <circle cx="24" cy="32" r="1.6" fill="currentColor" />
      </svg>
    </div>
    <div class="state-panel__body">
      <strong v-if="title">{{ title }}</strong>
      <p v-if="description">{{ description }}</p>
      <div v-if="$slots.default || type === 'error'" class="state-panel__actions">
        <slot>
          <button type="button" class="state-panel__retry" @click="$emit('retry')">{{ retryText }}</button>
        </slot>
      </div>
    </div>
  </div>
</template>

<style scoped>
.state-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  text-align: center;
  padding: 40px 24px;
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-border);
  background: var(--color-bg-surface);
  color: var(--color-text-secondary);
  min-height: 180px;
}

.state-panel--compact {
  padding: 20px 16px;
  min-height: 112px;
  gap: var(--space-2);
}

.state-panel--loading {
  align-items: stretch;
  text-align: left;
  background: var(--color-bg-surface);
}

.state-panel--error {
  border-color: var(--color-danger-border);
  background: var(--color-danger-soft);
}

.state-panel__skeleton {
  width: 100%;
  max-width: 560px;
  margin: 0 auto;
}

.state-panel__icon {
  width: 40px;
  height: 40px;
  color: var(--color-text-tertiary);
}

.state-panel--error .state-panel__icon {
  color: var(--color-danger);
}

.state-panel__icon svg {
  width: 100%;
  height: 100%;
}

.state-panel__body {
  max-width: 520px;
  margin: 0 auto;
}

.state-panel--loading .state-panel__body {
  margin-top: var(--space-2);
}

.state-panel__body strong {
  display: block;
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--color-text-primary);
}

.state-panel__body p {
  margin-top: var(--space-1);
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
  line-height: 1.6;
}

.state-panel__actions {
  margin-top: var(--space-3);
}

.state-panel__retry {
  border: 1px solid var(--color-border-strong);
  color: var(--color-text-primary);
  background: var(--color-bg-surface);
  padding: 6px 14px;
  border-radius: var(--radius-md);
  font-weight: 500;
  font-size: var(--text-sm);
  cursor: pointer;
  transition: background-color var(--motion-fast), border-color var(--motion-fast), color var(--motion-fast);
}

.state-panel__retry:hover {
  border-color: var(--color-primary);
  color: var(--color-primary);
  background: var(--color-primary-soft);
}
</style>
