<script setup lang="ts">
import { computed } from 'vue'
import type { ReportResponse } from '@/api/types'
import { FALLBACK_REASON_LABELS, formatDateTime } from '@/utils/format'
import StatePanel from './StatePanel.vue'
import DemoBadge from './DemoBadge.vue'

const props = withDefaults(
  defineProps<{
    report: ReportResponse | null
    loading?: boolean
    showTechnical?: boolean
    demo?: boolean
    emptyTitle?: string
    emptyDescription?: string
  }>(),
  {
    loading: false,
    showTechnical: false,
    demo: false,
    emptyTitle: '尚未生成解释报告',
    emptyDescription: '生成后可在此预览报告；模型不可用时将自动使用固定模板，不影响成绩发布。',
  },
)

const pending = computed(() => props.loading || props.report?.status === 'PENDING')
const content = computed(() => (props.report?.status === 'PENDING' ? null : props.report?.content ?? null))
const isFallback = computed(() => props.report?.status === 'FALLBACK' || content.value?.source === 'TEMPLATE')
const fallbackLabel = computed(() => {
  const reason = props.report?.fallbackReason
  if (!reason) return '固定模板报告'
  return FALLBACK_REASON_LABELS[reason] || `固定模板报告（${reason}）`
})
</script>

<template>
  <section class="report hc-card">
    <header class="report__head">
      <div>
        <div class="eyebrow"><span class="eyebrow__line"></span>体测解读报告</div>
        <h3>优势与可关注项目</h3>
      </div>
      <div v-if="report && !pending" class="report__badges">
        <DemoBadge v-if="demo" small />
        <span class="report__source" :class="isFallback ? 'report__source--template' : 'report__source--model'">
          {{ isFallback ? '固定模板报告' : '模型生成报告' }}
        </span>
      </div>
    </header>

    <StatePanel
      v-if="pending"
      type="loading"
      compact
      title="报告生成中"
      description="正在依据已冻结的评分结果生成解释；模型超时或格式异常时会自动回退固定模板。"
    />

    <StatePanel
      v-else-if="!report || !content"
      type="empty"
      compact
      :title="emptyTitle"
      :description="emptyDescription"
    >
      <slot name="empty-action" />
    </StatePanel>

    <div v-else class="report__body">
      <div class="report__quote">
        <p>{{ content.summary }}</p>
        <div v-if="content.resolved" class="report__pair">
          <div class="report__pair-item report__pair-item--strength">
            <span>优势项目</span>
            <strong>{{ content.resolved.strengthName || '—' }}</strong>
          </div>
          <div class="report__pair-item report__pair-item--focus">
            <span>可关注项目</span>
            <strong>{{ content.resolved.focusName || '—' }}</strong>
          </div>
        </div>
      </div>

      <div class="report__grid">
        <div class="report__block">
          <div class="report__block-title">
            <span class="report__step">01</span> 引用事实
            <small>逐条可核对，数字由程序填入</small>
          </div>
          <ul v-if="content.resolved?.facts?.length" class="report__facts">
            <li v-for="fact in content.resolved.facts" :key="fact.code">
              <span class="report__code mono">{{ fact.code }}</span>
              <span>{{ fact.text }}</span>
            </li>
          </ul>
          <p v-else class="muted">当前报告为通用提示，未引用具体事实。</p>
        </div>

        <div class="report__block">
          <div class="report__block-title">
            <span class="report__step">02</span> 已审核建议
            <small>建议原文来自白名单，不对外部模型开放改写</small>
          </div>
          <div v-if="content.resolved?.tipText" class="report__tip">
            <div class="report__tip-head">
              <span class="report__code mono">{{ content.tip }}</span>
              <strong>{{ content.resolved.tipTitle }}</strong>
            </div>
            <p>{{ content.resolved.tipText }}</p>
          </div>
          <p v-else class="muted">暂无建议原文。</p>
        </div>
      </div>

      <footer class="report__foot">
        <span v-if="isFallback" class="report__fallback">
          <strong>{{ fallbackLabel }}</strong>
          <template v-if="report.errorDetail && showTechnical"> · {{ report.errorDetail }}</template>
        </span>
        <span v-else>
          模型：{{ report.modelName }} · 提示词 {{ report.promptVersion }} · 已通过字段、事实归属、强弱排序与建议白名单校验
        </span>
        <span class="report__time">
          {{ formatDateTime(report.reviewedAt || report.updatedAt) }}
          <template v-if="report.reviewedAt"> · 教师已预览复核</template>
        </span>
      </footer>
    </div>
  </section>
</template>

<style scoped>
.report {
  padding: 20px 24px;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.report__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.eyebrow__line {
  width: 16px;
  height: 2px;
  background: var(--color-border-strong);
  border-radius: 0;
}

.report__head h3 {
  margin-top: 4px;
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}

.report__badges {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.report__source {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  font-size: var(--text-xs);
  font-weight: 500;
  border: 1px solid var(--color-border);
}

.report__source--template {
  background: var(--color-info-soft);
  color: var(--color-info);
  border-color: var(--color-info-border);
}

.report__source--model {
  background: var(--color-primary-soft);
  color: var(--color-primary);
  border-color: var(--color-primary-border);
}

.report__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.report__quote {
  padding: var(--space-4) 18px;
  border-radius: var(--radius-lg);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
  border-left: 2px solid var(--color-primary);
}

.report__quote p {
  font-size: var(--text-md);
  line-height: 1.7;
  font-weight: 500;
  color: var(--color-text-primary);
}

.report__pair {
  margin-top: var(--space-3);
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.report__pair-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  font-size: var(--text-xs);
}

.report__pair-item span {
  color: var(--color-text-tertiary);
}

.report__pair-item strong {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}

.report__pair-item--strength strong {
  color: var(--color-primary);
}

.report__pair-item--focus strong {
  color: var(--color-warning);
}

.report__grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-3);
}

.report__block {
  padding: var(--space-4);
  border-radius: var(--radius-lg);
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
}

.report__block-title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
  margin-bottom: var(--space-3);
  flex-wrap: wrap;
}

.report__block-title small {
  font-weight: 400;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.report__step {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 20px;
  padding: 0 4px;
  border-radius: var(--radius-sm);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  font-weight: 600;
}

.report__facts {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.report__facts li {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.6;
}

.report__code {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  height: 20px;
  padding: 0 5px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
  color: var(--color-text-secondary);
  font-size: var(--text-2xs);
  font-weight: 500;
}

.report__tip-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: 6px;
}

.report__tip-head strong {
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--color-text-primary);
}

.report__tip p {
  font-size: var(--text-sm);
  line-height: 1.7;
  color: var(--color-text-secondary);
}

.report__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border);
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.6;
}

.report__fallback strong {
  color: var(--color-text-primary);
  font-weight: 500;
}

.report__time {
  white-space: nowrap;
}

@media (max-width: 820px) {
  .report__grid {
    grid-template-columns: 1fr;
  }
  .report {
    padding: var(--space-4);
  }
  .report__quote p {
    font-size: var(--text-base);
  }
}
</style>
