<script setup lang="ts">
import { WarningFilled } from '@element-plus/icons-vue'

withDefaults(defineProps<{ text?: string; small?: boolean }>(), { text: '模拟数据', small: false })
</script>

<template>
  <span class="demo-badge" :class="{ 'demo-badge--small': small }" title="演示规则与虚构数据，不能作为正式评分标准">
    <span class="demo-badge__glyph" aria-hidden="true"><el-icon><WarningFilled /></el-icon></span>{{ text }}
  </span>
</template>

<style scoped>
.demo-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 9px 2px 5px;
  border-radius: var(--radius-pill);
  background: var(--color-demo-bg);
  border: 1px solid var(--color-demo-border);
  color: var(--color-demo-fg);
  font-size: var(--text-xs);
  font-weight: 500;
  white-space: nowrap;
}

.demo-badge__glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--color-demo-border);
  color: var(--color-demo-fg);
  font-size: var(--text-2xs);
  line-height: 1;
}

.demo-badge--small {
  font-size: var(--text-2xs);
  padding: 1px 8px 1px 4px;
}
</style>
