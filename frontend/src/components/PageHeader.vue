<script setup lang="ts">
import PageHelpTip from '@/components/PageHelpTip.vue'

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
      <div class="page-head__title-row">
        <h1><span>{{ title }}</span></h1>
        <slot name="title-right" />
      </div>
      <p v-if="description" class="print-description">{{ description }}</p>
    </div>
    <div v-if="description || $slots.actions" class="page-head__side">
      <PageHelpTip v-if="description" :content="description" />
      <div v-if="$slots.actions" class="page-head__actions">
        <slot name="actions" />
      </div>
    </div>
  </header>
</template>

<style scoped>
@media screen { .print-description { display: none; } }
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

/* 标题与 title-right 徽章同一行，但 h1 只承载标题文本，避免按钮文案进入页面标题 */
.page-head__title-row {
  margin-top: 6px;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.page-head h1 {
  margin: 0;
  font-size: var(--text-xl);
  line-height: 1.3;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--color-text-primary);
}

.page-head__side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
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
