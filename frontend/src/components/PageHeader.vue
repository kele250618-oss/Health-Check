<script setup lang="ts">
withDefaults(
  defineProps<{
    eyebrow?: string
    title: string
    description?: string
  }>(),
  { eyebrow: '', description: '' },
)
</script>

<template>
  <header class="page-head">
    <div class="page-head__text">
      <div v-if="eyebrow" class="eyebrow"><span class="eyebrow__line"></span>{{ eyebrow }}</div>
      <h1>
        <span>{{ title }}</span>
        <slot name="title-right" />
      </h1>
      <p v-if="description">{{ description }}</p>
    </div>
    <div v-if="$slots.actions" class="page-head__actions">
      <slot name="actions" />
    </div>
  </header>
</template>

<style scoped>
.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
}

.eyebrow__line {
  width: 16px;
  height: 2px;
  background: var(--color-border-strong);
  border-radius: 0;
}

.page-head h1 {
  margin-top: 6px;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
  font-size: var(--text-xl);
  line-height: 1.3;
  font-weight: 600;
  letter-spacing: 0;
  color: var(--color-text-primary);
}

.page-head p {
  margin-top: 6px;
  max-width: 720px;
  color: var(--color-text-tertiary);
  font-size: var(--text-base);
}

.page-head__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

@media (max-width: 640px) {
  .page-head {
    align-items: flex-start;
  }
}
</style>
