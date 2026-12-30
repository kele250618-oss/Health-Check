<script setup lang="ts">
import type { Component } from 'vue'
import { useRouter } from 'vue-router'
import { Bell, User } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'

export interface RoleHomeItem {
  label?: string
  text: string
}

export interface RoleHomeSection {
  title: string
  icon: Component
  items: RoleHomeItem[]
}

const props = defineProps<{
  eyebrow: string
  title: string
  description: string
  gridLabel: string
  sections: RoleHomeSection[]
}>()

const router = useRouter()
</script>

<template>
  <div class="page-stack role-home">
    <PageHeader :eyebrow="props.eyebrow" :title="props.title" :description="props.description">
      <template #actions>
        <el-button :icon="User" @click="router.push('/account')">个人中心</el-button>
        <el-button type="primary" :icon="Bell" @click="router.push('/notifications')">站内通知</el-button>
      </template>
    </PageHeader>

    <section class="role-home__grid" :aria-label="props.gridLabel">
      <article v-for="section in props.sections" :key="section.title" class="hc-card hc-card--padded role-card">
        <div class="role-card__head">
          <el-icon aria-hidden="true"><component :is="section.icon" /></el-icon>
          <h2>{{ section.title }}</h2>
        </div>
        <ul>
          <li v-for="(item, index) in section.items" :key="index">
            <template v-if="item.label"><strong>{{ item.label }}：</strong></template>{{ item.text }}
          </li>
        </ul>
      </article>
    </section>
  </div>
</template>

<style scoped>
.role-home__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-4);
  align-items: stretch;
}

.role-card {
  min-width: 0;
}

.role-card__head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}

.role-card__head .el-icon {
  color: var(--color-primary);
  font-size: 18px;
}

.role-card__head h2 {
  margin: 0;
  font-size: var(--text-md);
  font-weight: 600;
  letter-spacing: 0;
  color: var(--color-text-primary);
}

.role-card ul {
  margin: 0;
  padding-left: 18px;
  display: grid;
  gap: var(--space-2);
  color: var(--color-text-secondary);
  line-height: 1.75;
  font-size: var(--text-base);
}

.role-card li::marker {
  color: var(--color-border-strong);
}

.role-card strong {
  color: var(--color-text-primary);
  font-weight: 600;
}

@media (max-width: 1100px) {
  .role-home__grid {
    grid-template-columns: 1fr;
  }
}
</style>