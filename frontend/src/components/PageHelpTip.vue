<script setup lang="ts">
import { QuestionFilled } from '@element-plus/icons-vue'

defineOptions({ inheritAttrs: false })

withDefaults(
  defineProps<{
    content: string
    label?: string
  }>(),
  { label: '页面说明' },
)
</script>

<template>
  <el-tooltip
    :content="content"
    placement="bottom-end"
    popper-class="page-help-popper"
    :show-after="120"
    :hide-after="0"
  >
    <button type="button" class="page-help" v-bind="$attrs" :aria-label="`查看${label}：${content}`">
      <el-icon><QuestionFilled /></el-icon>
      <span>{{ label }}</span>
    </button>
  </el-tooltip>
</template>

<style scoped>
.page-help {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-text-tertiary);
  font: inherit;
  font-size: var(--text-xs);
  line-height: 1.5;
  cursor: pointer;
}

.page-help .el-icon {
  font-size: 14px;
}

.page-help span {
  text-decoration: underline;
  text-underline-offset: 3px;
  text-decoration-thickness: 1px;
}

.page-help:hover,
.page-help:focus-visible {
  color: var(--color-primary);
}

:global(.page-help-popper.el-popper) {
  max-width: min(420px, calc(100vw - 32px));
  font-size: var(--text-sm);
  line-height: 1.7;
  white-space: pre-line;
}
</style>
