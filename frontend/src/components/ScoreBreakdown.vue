<script setup lang="ts">
import { computed } from 'vue'
import { WarningFilled } from '@element-plus/icons-vue'
import type { BreakdownView, ScoreItemView } from '@/api/types'
import { fixed, formatWeightPercent, intervalLabel, toNumber, trimNumber } from '@/utils/format'
import { itemDirectionLabel, itemPrecisionLabel, itemSexLabel, itemStageLabel } from '@/utils/itemMeta'
import StatePanel from './StatePanel.vue'

const props = withDefaults(
  defineProps<{
    results: ScoreItemView[]
    breakdown: BreakdownView
    missingItems?: string[]
    itemNames?: Record<string, string>
  }>(),
  { missingItems: () => [], itemNames: () => ({}) },
)

const scoredResults = computed(() => props.results)
const missingLabels = computed(() =>
  props.missingItems.map((code) => (props.itemNames[code] ? `${props.itemNames[code]}（${code}）` : code)),
)

const contributionChain = computed(() =>
  scoredResults.value
    .filter((item) => item.contribution !== null && item.contribution !== undefined)
    .map((item) => fixed(item.contribution, 4)),
)

const hasAdjustments = computed(
  () => (toNumber(props.breakdown.bonusPoints) || 0) !== 0 || (toNumber(props.breakdown.capApplied) || 0) !== 0,
)

function weightText(value: number | null): string {
  const n = toNumber(value)
  if (n === null) return '—'
  const two = n.toFixed(2)
  return Math.abs(Number(two) - n) < 1e-9 ? two : trimNumber(n, 4)
}

function barWidth(points: number | null): string {
  const n = toNumber(points)
  if (n === null) return '0%'
  return `${Math.max(0, Math.min(100, n))}%`
}

function pointsTone(points: number | null): string {
  const n = toNumber(points)
  if (n === null) return 'pending'
  if (n >= 90) return 'high'
  if (n >= 80) return 'good'
  if (n >= 60) return 'mid'
  return 'low'
}

function componentText(item: ScoreItemView): string {
  if (!item.components || item.components.length === 0) return ''
  return item.components
    .map((c) => `${props.itemNames[c.itemCode] || c.itemCode} × ${trimNumber(c.factor, 4)}`)
    .join(' + ')
}
</script>

<template>
  <section class="breakdown">
    <StatePanel
      v-if="results.length === 0"
      type="empty"
      compact
      title="尚未录入原始值"
      description="请逐条录入或通过 CSV 导入必测项目后计算评分。"
    />

    <template v-else>
      <div class="score-table">
        <div class="score-table__head" aria-hidden="true">
          <span>项目与原始值</span>
          <span>命中规则区间</span>
          <span class="right">得分</span>
          <span class="right">权重占比</span>
          <span class="right">加权贡献分</span>
        </div>

        <article
          v-for="(item, index) in scoredResults"
          :key="item.itemCode"
          class="score-row"
          :class="{ 'score-row--derived': item.derived }"
        >
          <div class="score-row__identity">
            <span class="score-row__index mono">{{ String(index + 1).padStart(2, '0') }}</span>
            <div class="score-row__name-wrap">
              <div class="score-row__name">
                <strong>{{ item.itemName }}</strong>
                <details><summary>项目编码</summary><code class="mono">{{ item.itemCode }}</code></details>
                <span v-if="item.derived" class="score-row__derived-tag">派生指标</span>
              </div>
              <div class="score-row__value">
                <b class="num">{{ fixed(item.value, 2).replace(/0$/, '') }}</b>
                <small>{{ item.unit }}</small>
                <span v-if="item.derived && componentText(item)" class="score-row__formula-source">
                  由 {{ componentText(item) }} 计算
                </span>
              </div>
              <div class="score-row__dict">
                <span v-if="item.category" class="score-row__dict-chip">{{ item.category }}</span>
                <span class="score-row__dict-chip">{{ itemPrecisionLabel(item) }}</span>
                <span class="score-row__dict-chip">{{ itemDirectionLabel(item.direction) }}</span>
                <span class="score-row__dict-chip">{{ itemSexLabel(item.sexScope) }} · {{ itemStageLabel(item.stageScope) }}</span>
              </div>
              <p v-if="item.standardSource || item.description" class="score-row__dict-source">
                <template v-if="item.standardSource">标准来源：{{ item.standardSource }}</template>
                <template v-if="item.standardSource && item.description">　</template>
                <template v-if="item.description">说明：{{ item.description }}</template>
              </p>
            </div>
          </div>

          <div class="score-row__cell" data-label="命中区间">
            <span v-if="item.points !== null" class="interval-chip mono">
              {{ intervalLabel(item.lower, item.upper, item.unit) }}
            </span>
            <span v-else class="muted">待评分</span>
          </div>

          <div class="score-row__cell right" data-label="得分">
            <span class="points" :class="`points--${pointsTone(item.points)}`">
              {{ item.points !== null ? fixed(item.points, 1) : '—' }}
            </span>
            <small v-if="item.points !== null">分</small>
          </div>

          <div class="score-row__cell right mono" data-label="权重占比">
            <span v-if="item.weight !== null" class="weight-cell">
              <b>{{ formatWeightPercent(item.weight) }}</b>
              <small>× {{ weightText(item.weight) }}</small>
            </span>
            <span v-else class="muted">—</span>
          </div>

          <div class="score-row__cell right mono score-row__contribution" data-label="加权贡献分">
            {{ item.contribution !== null ? fixed(item.contribution, 4) : '—' }}
          </div>

          <div class="score-row__bar" aria-hidden="true">
            <span :class="`score-row__bar-fill score-row__bar-fill--${pointsTone(item.points)}`" :style="{ width: barWidth(item.points) }"></span>
          </div>
        </article>
      </div>

      <div v-if="missingLabels.length" class="breakdown__missing" role="alert">
        <div class="breakdown__missing-icon" aria-hidden="true"><el-icon><WarningFilled /></el-icon></div>
        <div>
          <strong>缺少必测项目，总分保持为空</strong>
          <p>不得用零分代替缺项；请补全以下项目后重新计算评分，当前记录无法复核或发布。</p>
          <div class="breakdown__missing-tags">
            <span v-for="label in missingLabels" :key="label">{{ label }}</span>
          </div>
        </div>
      </div>

      <div class="summary">
        <div class="summary__formula">
          <div class="summary__label">加权计算过程</div>
          <template v-if="breakdown.rawTotal !== null && contributionChain.length">
            <p class="summary__chain mono">
              <template v-for="(part, i) in contributionChain" :key="i">
                <span>{{ part }}</span><em v-if="i < contributionChain.length - 1"> + </em>
              </template>
              <em> = </em><b>{{ fixed(breakdown.rawTotal, 4) }}</b>
            </p>
            <p class="summary__note">每项贡献分 = 命中区间得分 × 权重占比（如 40% 即 0.40）；求和时保留完整精度，仅在汇总后舍入。</p>
          </template>
          <p v-else class="summary__note">录入全部必测项目并计算评分后，将显示逐项加权求和过程。</p>

          <div v-if="hasAdjustments" class="summary__adjust">
            <span v-if="(toNumber(breakdown.bonusPoints) || 0) > 0" class="summary__adjust-chip summary__adjust-chip--bonus">
              正式规则加分 +{{ fixed(breakdown.bonusPoints, 2) }}
              <small v-if="breakdown.maxBonus !== null">上限 {{ trimNumber(breakdown.maxBonus, 2) }}</small>
            </span>
            <span v-if="(toNumber(breakdown.capApplied) || 0) > 0" class="summary__adjust-chip summary__adjust-chip--cap">
              封顶扣减 -{{ fixed(breakdown.capApplied, 2) }}
              <small v-if="breakdown.cap !== null">封顶分 {{ trimNumber(breakdown.cap, 2) }}</small>
            </span>
          </div>
        </div>

        <div class="summary__total" :class="{ 'summary__total--empty': breakdown.total === null }">
          <span class="summary__total-label">最终总分</span>
          <div class="summary__total-value num">
            <template v-if="breakdown.total !== null">
              {{ fixed(breakdown.total, 1) }}<small>分</small>
            </template>
            <template v-else>—<small>待补全</small></template>
          </div>
          <div v-if="breakdown.grade" class="summary__grade">
            等级 <strong>{{ breakdown.grade }}</strong>
          </div>
          <div class="summary__rounding">
            {{ breakdown.roundingMode === 'SUM_HALF_UP_1' ? '汇总后 HALF_UP 四舍五入保留 1 位小数' : breakdown.roundingMode }}
          </div>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.breakdown {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.score-table {
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-border);
  background: var(--color-bg-surface);
  overflow: hidden;
}

.score-table__head,
.score-row {
  display: grid;
  grid-template-columns: minmax(220px, 2.1fr) minmax(150px, 1.25fr) minmax(76px, 0.65fr) minmax(80px, 0.65fr) minmax(114px, 0.85fr);
  align-items: center;
  gap: 10px;
  padding: 0 18px;
}

.score-table__head {
  min-height: 40px;
  background: var(--color-bg-muted);
  border-bottom: 1px solid var(--color-border);
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-text-secondary);
}

.score-row {
  position: relative;
  padding-top: 14px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--color-border-light);
  transition: background-color var(--motion-fast);
}

.score-row:last-child {
  border-bottom: none;
}

.score-row:hover {
  background: var(--color-bg-hover);
}

/* 派生指标：用左描边 + 标签区分，不使用渐变底 */
.score-row--derived {
  background: var(--color-bg-muted);
  box-shadow: inset 2px 0 0 var(--color-info);
}

.score-row--derived:hover {
  background: var(--color-bg-hover);
}

.score-row__identity {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  min-width: 0;
}

.score-row__index {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin-top: 2px;
  border-radius: var(--radius-sm);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: var(--text-xs);
  font-weight: 500;
}

.score-row--derived .score-row__index {
  background: var(--color-info-soft);
  color: var(--color-info);
}

.score-row__name-wrap {
  min-width: 0;
}

.score-row__name {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.score-row__name strong {
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--color-text-primary);
}

.score-row__name code {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  background: var(--color-bg-muted);
  padding: 0 5px;
  border-radius: var(--radius-sm);
}

.score-row__derived-tag {
  font-size: var(--text-2xs);
  font-weight: 500;
  color: var(--color-info);
  background: var(--color-info-soft);
  padding: 0 6px;
  border-radius: var(--radius-sm);
}

.score-row__value {
  display: flex;
  align-items: baseline;
  gap: 5px;
  margin-top: 4px;
  flex-wrap: wrap;
}

.score-row__value b {
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--color-text-primary);
}

.score-row__value small {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  font-weight: 400;
}

.score-row__formula-source {
  font-size: var(--text-2xs);
  color: var(--color-info);
  background: var(--color-info-soft);
  padding: 0 5px;
  border-radius: var(--radius-sm);
  margin-left: 4px;
}

.score-row__dict {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 7px;
}

.score-row__dict-chip {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border-light);
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  line-height: 1.5;
}

.score-row__dict-source {
  margin: 5px 0 0;
  font-size: var(--text-2xs);
  line-height: 1.55;
  color: var(--color-text-tertiary);
  overflow-wrap: anywhere;
}

.score-row__cell {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.score-row__cell.right,
.score-table__head .right {
  text-align: right;
}

.interval-chip {
  display: inline-flex;
  padding: 2px 7px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  white-space: nowrap;
}

.points {
  font-size: var(--text-md);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.points--high {
  color: var(--color-success);
}

.points--good {
  color: var(--color-primary);
}

.points--mid {
  color: var(--color-warning);
}

.points--low {
  color: var(--color-danger);
}

.points--pending {
  color: var(--color-text-tertiary);
}

.score-row__cell small {
  margin-left: 2px;
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
}

.weight-cell {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}

.weight-cell b {
  color: var(--color-text-primary);
  font-weight: 600;
}

.weight-cell small {
  margin-left: 0;
}

.score-row__contribution {
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--color-text-primary);
}

.score-row__bar {
  grid-column: 1 / -1;
  height: 4px;
  border-radius: 0;
  background: var(--color-bg-hover);
  overflow: hidden;
  margin-top: 2px;
}

.score-row__bar-fill {
  display: block;
  height: 100%;
  transition: width 0.3s ease;
  background: var(--color-primary);
}

.score-row__bar-fill--high {
  background: var(--color-success);
}

.score-row__bar-fill--good {
  background: var(--color-primary);
}

.score-row__bar-fill--mid {
  background: var(--color-warning);
}

.score-row__bar-fill--low {
  background: var(--color-danger);
}

.score-row__bar-fill--pending {
  background: var(--color-border-strong);
}

.breakdown__missing {
  display: flex;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-xl);
  background: var(--color-danger-soft);
  border: 1px solid var(--color-danger-border);
  color: var(--color-danger);
}

.breakdown__missing-icon {
  flex: none;
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--color-danger);
  color: var(--color-bg-surface);
  font-size: var(--text-base);
}

.breakdown__missing strong {
  font-size: var(--text-base);
  font-weight: 600;
}

.breakdown__missing p {
  margin-top: 2px;
  font-size: var(--text-xs);
  line-height: 1.6;
}

.breakdown__missing-tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: var(--space-2);
}

.breakdown__missing-tags span {
  font-size: var(--text-xs);
  font-weight: 500;
  padding: 1px 8px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-surface);
  border: 1px solid var(--color-danger-border);
}

.summary {
  display: grid;
  grid-template-columns: minmax(0, 1.65fr) minmax(210px, 0.75fr);
  gap: var(--space-3);
}

.summary__formula {
  padding: var(--space-4) 18px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
}

.summary__label {
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--color-text-tertiary);
}

.summary__chain {
  margin-top: var(--space-2);
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px;
  font-size: var(--text-base);
  color: var(--color-text-primary);
  line-height: 1.9;
}

.summary__chain span {
  padding: 0 6px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  font-size: var(--text-sm);
}

.summary__chain em {
  font-style: normal;
  color: var(--color-text-tertiary);
  padding: 0 2px;
}

.summary__chain b {
  color: var(--color-primary);
  font-size: var(--text-md);
  font-weight: 600;
}

.summary__note {
  margin-top: 6px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.6;
}

.summary__adjust {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.summary__adjust-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  font-size: var(--text-xs);
  font-weight: 500;
}

.summary__adjust-chip small {
  font-weight: 400;
  opacity: 0.8;
}

.summary__adjust-chip--bonus {
  background: var(--color-success-soft);
  color: var(--color-success);
}

.summary__adjust-chip--cap {
  background: var(--color-warning-soft);
  color: var(--color-warning);
}

.summary__total {
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: var(--space-4) 18px;
  border-radius: var(--radius-xl);
  color: var(--color-bg-surface);
  background: var(--color-primary);
  border: 1px solid var(--color-primary);
}

.summary__total--empty {
  background: var(--color-bg-muted);
  border-color: var(--color-border);
  color: var(--color-text-secondary);
}

.summary__total-label {
  font-size: var(--text-xs);
  font-weight: 500;
  opacity: 0.85;
}

.summary__total-value {
  margin-top: 2px;
  font-size: var(--text-2xl);
  font-weight: 600;
  line-height: 1.2;
}

.summary__total-value small {
  margin-left: 5px;
  font-size: var(--text-xs);
  font-weight: 400;
  opacity: 0.85;
}

.summary__grade {
  margin-top: 2px;
  font-size: var(--text-xs);
  opacity: 0.9;
}

.summary__grade strong {
  font-size: var(--text-sm);
  font-weight: 600;
  margin-left: 4px;
  color: inherit;
}

.summary__rounding {
  margin-top: var(--space-2);
  font-size: var(--text-2xs);
  opacity: 0.75;
  line-height: 1.5;
}

@media (max-width: 960px) {
  .score-table__head {
    display: none;
  }
  .score-row {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    row-gap: var(--space-3);
    padding: 14px;
  }
  .score-row__identity {
    grid-column: 1 / -1;
  }
  .score-row__cell {
    text-align: left;
  }
  .score-row__cell::before {
    content: attr(data-label);
    display: block;
    margin-bottom: 2px;
    font-size: var(--text-2xs);
    font-weight: 500;
    color: var(--color-text-tertiary);
  }
  .score-row__cell.right {
    text-align: left;
  }
  .score-row__cell[data-label='命中区间'] {
    grid-column: 1 / -1;
  }
  .summary {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .score-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .score-row__cell[data-label='命中区间'] {
    grid-column: 1 / -1;
  }
  .summary__total-value {
    font-size: var(--text-xl);
  }
}
</style>
