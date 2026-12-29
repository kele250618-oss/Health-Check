<script setup lang="ts">
import type { ApprovalTimelineStep } from '@/utils/approvalTimeline'

withDefaults(
  defineProps<{
    steps: ApprovalTimelineStep[]
    label?: string
    compact?: boolean
  }>(),
  { label: '审批时间轴', compact: false },
)
</script>

<template>
  <ol class="approval-timeline" :class="{ 'approval-timeline--compact': compact }" :aria-label="label">
    <li
      v-for="(step, index) in steps"
      :key="`${index}-${step.title}`"
      class="approval-step"
      :class="[`approval-step--${step.tone || 'neutral'}`, { 'approval-step--last': index === steps.length - 1 }]"
    >
      <span class="approval-step__dot" aria-hidden="true"></span>
      <div class="approval-step__body">
        <div class="approval-step__top">
          <strong class="approval-step__title">{{ step.title }}</strong>
          <span v-if="step.action" class="approval-step__action">{{ step.action }}</span>
        </div>
        <div v-if="step.actor || step.time" class="approval-step__meta">
          <span v-if="step.actor" class="approval-step__actor">{{ step.actor }}</span>
          <span v-if="step.actor && step.time" aria-hidden="true"> · </span>
          <time v-if="step.time" class="approval-step__time mono">{{ step.time }}</time>
        </div>
        <p v-if="step.comment" class="approval-step__comment">{{ step.comment }}</p>
      </div>
    </li>
  </ol>
</template>

<style scoped>
.approval-timeline {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
}

.approval-step {
  position: relative;
  display: flex;
  gap: var(--space-3);
  padding: 0 0 var(--space-4) 0;
}

.approval-step--last {
  padding-bottom: 0;
}

/* 竖线连接相邻节点，末端步骤不绘制 */
.approval-step::before {
  content: '';
  position: absolute;
  left: 3px;
  top: 14px;
  bottom: 0;
  width: 1px;
  background: var(--color-border);
}

.approval-step--last::before {
  display: none;
}

.approval-step__dot {
  position: relative;
  flex: none;
  width: 7px;
  height: 7px;
  margin-top: 7px;
  border-radius: 50%;
  background: var(--color-text-placeholder);
  box-shadow: 0 0 0 3px var(--color-bg-surface);
}

.approval-step--success .approval-step__dot {
  background: var(--color-success);
}

.approval-step--warning .approval-step__dot {
  background: var(--color-warning);
}

.approval-step--danger .approval-step__dot {
  background: var(--color-danger);
}

.approval-step--info .approval-step__dot {
  background: var(--color-info);
}

.approval-step__body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.approval-step__top {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 8px;
}

.approval-step__title {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
  line-height: 1.5;
}

.approval-step__action {
  font-size: var(--text-2xs);
  font-weight: 500;
  color: var(--color-text-tertiary);
}

.approval-step__meta {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  line-height: 1.5;
}

.approval-step__time {
  color: var(--color-text-tertiary);
}

.approval-step__comment {
  margin-top: 2px;
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-text-secondary);
  overflow-wrap: anywhere;
}

.approval-timeline--compact .approval-step {
  padding-bottom: var(--space-3);
}

.approval-timeline--compact .approval-step__title {
  font-size: var(--text-xs);
}
</style>
