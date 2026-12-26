<script setup lang="ts">
withDefaults(
  defineProps<{
    light?: boolean
    compact?: boolean
  }>(),
  { light: false, compact: false },
)
</script>

<template>
  <div class="brand" :class="{ 'brand--light': light, 'brand--compact': compact }">
    <span class="brand__mark" aria-hidden="true">
      <svg viewBox="0 0 44 44" role="presentation">
        <rect x="1" y="1" width="42" height="42" rx="8" class="brand__bg" />
        <path d="M11 24.5l6.2-7.5 5.4 4.6 9.4-11" class="brand__line" />
        <circle cx="32" cy="10.6" r="3.1" class="brand__dot" />
        <path d="M11 31.2h22" class="brand__base" />
      </svg>
    </span>
    <span class="brand__text">
      <strong>FitInsight</strong>
      <span v-if="!compact">体质健康测试系统</span>
    </span>
  </div>
</template>

<style scoped>
.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--color-text-primary);
}

.brand__mark {
  width: 36px;
  height: 36px;
  flex: none;
  display: inline-flex;
}

.brand__mark svg {
  width: 100%;
  height: 100%;
  overflow: visible;
}

.brand__bg {
  fill: var(--color-primary);
}

.brand__line {
  fill: none;
  stroke: var(--color-bg-surface);
  stroke-width: 3;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.brand__dot {
  fill: var(--color-bg-surface);
}

.brand__base {
  fill: none;
  stroke: var(--color-primary-border);
  stroke-width: 2;
  stroke-linecap: round;
}

.brand__text {
  display: flex;
  flex-direction: column;
  line-height: 1.2;
}

.brand__text strong {
  font-size: var(--text-lg);
  font-weight: 600;
  letter-spacing: 0.06em;
}

.brand__text span {
  margin-top: 2px;
  font-size: var(--text-2xs);
  letter-spacing: 0.08em;
  color: var(--color-text-tertiary);
}

.brand--light {
  color: var(--color-sidebar-text-strong);
}

.brand--light .brand__bg {
  fill: var(--color-sidebar-active);
}

.brand--light .brand__base {
  stroke: var(--color-sidebar-accent);
}

.brand--light .brand__text span {
  color: var(--color-sidebar-text-muted);
}

.brand--compact .brand__mark {
  width: 32px;
  height: 32px;
}
</style>
