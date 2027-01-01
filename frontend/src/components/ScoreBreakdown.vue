<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { ElPopover } from 'element-plus'
import { WarningFilled } from '@element-plus/icons-vue'
import type { BreakdownView, ScoreItemView } from '@/api/types'
import { fixed, formatWeightPercent, intervalLabel, toNumber, trimNumber } from '@/utils/format'
import { itemDirectionLabel, itemPrecisionLabel, itemSexLabel, itemStageLabel } from '@/utils/itemMeta'
import { auxiliaryTargetsFor, buildAuxiliaryTargetMap } from '@/utils/scoreAuxiliary'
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

const auxiliaryMap = computed(() => buildAuxiliaryTargetMap(props.results))
const auxiliaryNotices = computed(() => {
  const byCode = new Map(props.results.map((item) => [item.itemCode, item]))
  const notices: string[] = []
  for (const derived of props.results) {
    if (!derived.derived || !derived.components?.length) continue
    const componentItems = derived.components
      .map((c) => byCode.get(c.itemCode))
      .filter((item): item is ScoreItemView => Boolean(item))
    const hasAuxiliary = componentItems.some((item) => auxiliaryTargetsFor(item, auxiliaryMap.value).length > 0)
    if (!hasAuxiliary) continue
    const orderedComponents = props.results.filter((item) =>
      derived.components?.some((c) => c.itemCode === item.itemCode),
    )
    const names = (
      orderedComponents.length
        ? orderedComponents.map((item) => item.itemName)
        : derived.components.map(
            (c) => props.itemNames[c.itemCode] || byCode.get(c.itemCode)?.itemName || c.itemCode,
          )
    ).join('、')
    const parts = [`${names}仅作为计算 ${derived.itemName} 的辅助录入项，不单独计分`]
    if (derived.points !== null && derived.points !== undefined) {
      let detail = `${derived.itemName} 得 ${fixed(derived.points, 1)} 分`
      if (derived.weight !== null && derived.weight !== undefined) {
        detail += `，按 ${formatWeightPercent(derived.weight)} 权重计入总分`
      }
      if (derived.contribution !== null && derived.contribution !== undefined) {
        detail += `（加权贡献 ${fixed(derived.contribution, 4)} 分）`
      }
      parts.push(detail)
    } else {
      parts.push(`${derived.itemName}尚未评分`)
    }
    notices.push(`${parts.join('；')}。`)
  }
  return notices
})

function auxTargets(item: ScoreItemView) {
  return auxiliaryTargetsFor(item, auxiliaryMap.value)
}

function auxTargetNames(item: ScoreItemView): string {
  return auxTargets(item).map((target) => target.itemName).join('、')
}

interface ScoreDisplayRow {
  item: ScoreItemView
  index: number | null
  isChild: boolean
  parentCode: string | null
  children: ScoreItemView[]
  expandable: boolean
  expanded: boolean
}

const uid = useId()
const expandedTargets = ref<Record<string, boolean>>({})

/** 把辅助录入项归到对应派生指标（如 BMI）名下，主列表只保留计分项/派生指标。 */
const childrenByTarget = computed(() => {
  const map = new Map<string, ScoreItemView[]>()
  for (const item of props.results) {
    for (const target of auxTargets(item)) {
      if (target.itemCode === item.itemCode) continue
      const list = map.get(target.itemCode) || []
      if (!list.some((child) => child.itemCode === item.itemCode)) list.push(item)
      map.set(target.itemCode, list)
    }
  }
  return map
})

const nestedChildCodes = computed(() => {
  const resultCodes = new Set(props.results.map((item) => item.itemCode))
  const codes = new Set<string>()
  for (const [targetCode, children] of childrenByTarget.value) {
    if (!resultCodes.has(targetCode)) continue
    for (const child of children) codes.add(child.itemCode)
  }
  return codes
})

const topLevelResults = computed(() =>
  props.results.filter((item) => !nestedChildCodes.value.has(item.itemCode)),
)

const visibleRows = computed<ScoreDisplayRow[]>(() => {
  const rows: ScoreDisplayRow[] = []
  topLevelResults.value.forEach((item, index) => {
    const children = childrenByTarget.value.get(item.itemCode) || []
    const expanded = children.length > 0 && Boolean(expandedTargets.value[item.itemCode])
    rows.push({
      item,
      index: index + 1,
      isChild: false,
      parentCode: null,
      children,
      expandable: children.length > 0,
      expanded,
    })
    if (!expanded) return
    for (const child of children) {
      rows.push({
        item: child,
        index: null,
        isChild: true,
        parentCode: item.itemCode,
        children: [],
        expandable: false,
        expanded: false,
      })
    }
  })
  return rows
})

function toggleChildren(itemCode: string) {
  expandedTargets.value = { ...expandedTargets.value, [itemCode]: !expandedTargets.value[itemCode] }
  void nextTick(scheduleMeasureScoreRows)
}

function childNames(row: ScoreDisplayRow): string {
  return row.children.map((child) => child.itemName).join('、')
}

function rowAnchorId(parentCode: string, childCode: string): string {
  return `${uid}-score-child-${parentCode}-${childCode}`
}

/** 明细区默认完整展示前 5 条，其余项目通过内部滚动查看。 */
const SCORE_VISIBLE_ROWS = 5
const scoreRowsRef = ref<HTMLElement | null>(null)
const scoreBodyMaxHeight = ref<string | null>(null)
const hasScrollableRows = computed(() => topLevelResults.value.length > SCORE_VISIBLE_ROWS)
const scoreBodyStyle = computed(() => (scoreBodyMaxHeight.value ? { maxHeight: scoreBodyMaxHeight.value } : undefined))

/** 按当前实际行高量出前 5 条主项目的累计高度，保证响应式换行或字号变化后仍恰好显示 5 条。 */
function measureScoreRows() {
  const container = scoreRowsRef.value
  if (!container) return
  const rows = Array.from(container.querySelectorAll<HTMLElement>('.score-row:not(.score-row--child)'))
  if (rows.length <= SCORE_VISIBLE_ROWS) {
    scoreBodyMaxHeight.value = null
    return
  }
  const height = rows
    .slice(0, SCORE_VISIBLE_ROWS)
    .reduce((sum, row) => sum + row.getBoundingClientRect().height, 0)
  scoreBodyMaxHeight.value = height > 0.5 ? `${height}px` : null
}

let measureRaf = 0
function scheduleMeasureScoreRows() {
  if (typeof requestAnimationFrame !== 'function') {
    measureScoreRows()
    return
  }
  if (measureRaf) cancelAnimationFrame(measureRaf)
  measureRaf = requestAnimationFrame(() => {
    measureRaf = 0
    measureScoreRows()
  })
}

let scoreRowsResizeObserver: ResizeObserver | null = null

onMounted(() => {
  measureScoreRows()
  void nextTick(scheduleMeasureScoreRows)
  if (typeof ResizeObserver !== 'undefined' && scoreRowsRef.value) {
    scoreRowsResizeObserver = new ResizeObserver(scheduleMeasureScoreRows)
    scoreRowsResizeObserver.observe(scoreRowsRef.value)
  }
  window.addEventListener('resize', scheduleMeasureScoreRows)
})

onBeforeUnmount(() => {
  if (measureRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(measureRaf)
  scoreRowsResizeObserver?.disconnect()
  scoreRowsResizeObserver = null
  window.removeEventListener('resize', scheduleMeasureScoreRows)
})

watch(
  () => props.results,
  () => {
    void nextTick(scheduleMeasureScoreRows)
  },
  { deep: true },
)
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
      <div v-if="auxiliaryNotices.length" class="breakdown__aux-note" role="note">
        <span class="breakdown__aux-badge">辅助项说明</span>
        <div class="breakdown__aux-text">
          <p v-for="notice in auxiliaryNotices" :key="notice">{{ notice }}</p>
        </div>
      </div>
      <div class="score-table">
        <div class="score-table__head" aria-hidden="true">
          <span>项目与原始值</span>
          <span>命中规则区间</span>
          <span class="right">得分</span>
          <span class="right">权重占比</span>
          <span class="right">加权贡献分</span>
        </div>

        <div
          ref="scoreRowsRef"
          class="score-table__body"
          :class="{ 'score-table__body--scroll': hasScrollableRows }"
          :style="scoreBodyStyle"
          :tabindex="hasScrollableRows ? 0 : undefined"
          :aria-label="hasScrollableRows ? '评分明细列表，可滚动查看更多项目' : undefined"
        >
          <article
            v-for="row in visibleRows"
            :key="row.item.itemCode"
            :id="row.isChild && row.parentCode ? rowAnchorId(row.parentCode, row.item.itemCode) : undefined"
            class="score-row"
            :class="{
              'score-row--derived': row.item.derived,
              'score-row--auxiliary': auxTargets(row.item).length > 0,
              'score-row--child': row.isChild,
            }"
          >
          <div class="score-row__identity">
            <span class="score-row__index mono" :aria-hidden="row.isChild ? 'true' : undefined">{{ row.isChild ? '↳' : String(row.index ?? 0).padStart(2, '0') }}</span>
            <div class="score-row__name-wrap">
              <div class="score-row__name">
                <strong>{{ row.item.itemName }}</strong>
                <ElPopover
                  placement="bottom-start"
                  trigger="click"
                  :width="168"
                  :show-after="0"
                  :hide-after="0"
                  popper-class="score-code-popover"
                >
                  <template #reference>
                    <button
                      type="button"
                      class="score-row__code-trigger"
                      aria-haspopup="dialog"
                      :aria-label="`查看 ${row.item.itemName} 项目编码 ${row.item.itemCode}`"
                    >
                      <span>项目编码</span>
                      <span class="score-row__code-caret" aria-hidden="true"></span>
                    </button>
                  </template>
                  <div class="score-row__code-pop">
                    <span class="score-row__code-pop-label">{{ row.item.itemName }} · 项目编码</span>
                    <code class="score-row__code-pop-value mono">{{ row.item.itemCode }}</code>
                  </div>
                </ElPopover>
                <span v-if="row.item.derived" class="score-row__derived-tag">派生指标</span>
                <span v-if="auxTargets(row.item).length" class="score-row__aux-tag">辅助录入项</span>
                <button
                  v-if="row.expandable"
                  type="button"
                  class="score-row__expand-trigger"
                  :aria-expanded="row.expanded"
                  :aria-controls="row.children.map((child) => rowAnchorId(row.item.itemCode, child.itemCode)).join(' ')"
                  :aria-label="`${row.expanded ? '收起' : '展开'} ${row.item.itemName} 的辅助录入项：${childNames(row)}`"
                  @click="toggleChildren(row.item.itemCode)"
                >
                  <span class="score-row__expand-caret" aria-hidden="true"></span>
                  <span>{{ row.expanded ? '收起' : '展开' }}{{ childNames(row) }}</span>
                </button>
              </div>
              <div class="score-row__value">
                <b class="num">{{ fixed(row.item.value, 2).replace(/0$/, '') }}</b>
                <small>{{ row.item.unit }}</small>
                <span v-if="row.item.derived && componentText(row.item)" class="score-row__formula-source">
                  由 {{ componentText(row.item) }} 计算
                </span>
                <span v-if="auxTargets(row.item).length" class="score-row__formula-source">
                  用于计算 {{ auxTargetNames(row.item) }}
                </span>
              </div>
              <div class="score-row__dict">
                <span v-if="row.item.category" class="score-row__dict-chip">{{ row.item.category }}</span>
                <span class="score-row__dict-chip">{{ itemPrecisionLabel(row.item) }}</span>
                <span class="score-row__dict-chip">{{ itemDirectionLabel(row.item.direction) }}</span>
                <span class="score-row__dict-chip">{{ itemSexLabel(row.item.sexScope) }} · {{ itemStageLabel(row.item.stageScope) }}</span>
              </div>
              <p v-if="row.item.standardSource || row.item.description" class="score-row__dict-source">
                <template v-if="row.item.standardSource">标准来源：{{ row.item.standardSource }}</template>
                <template v-if="row.item.standardSource && row.item.description">　</template>
                <template v-if="row.item.description">说明：{{ row.item.description }}</template>
              </p>
            </div>
          </div>

          <div class="score-row__cell" data-label="命中区间">
            <span v-if="auxTargets(row.item).length" class="muted">计入 {{ auxTargetNames(row.item) }}</span>
            <span v-else-if="row.item.points !== null" class="interval-chip mono">
              {{ intervalLabel(row.item.lower, row.item.upper, row.item.unit) }}
            </span>
            <span v-else class="muted">待评分</span>
          </div>

          <div class="score-row__cell right" data-label="得分">
            <span class="points" :class="`points--${pointsTone(row.item.points)}`">
              {{ row.item.points !== null ? fixed(row.item.points, 1) : '—' }}
            </span>
            <small v-if="row.item.points !== null">分</small>
            <small v-else-if="auxTargets(row.item).length">不单独计分</small>
          </div>

          <div class="score-row__cell right mono" data-label="权重占比">
            <span v-if="row.item.weight !== null" class="weight-cell">
              <b>{{ formatWeightPercent(row.item.weight) }}</b>
              <small>× {{ weightText(row.item.weight) }}</small>
            </span>
            <span v-else-if="auxTargets(row.item).length" class="weight-cell">
              <b>—</b>
              <small>计入 {{ auxTargetNames(row.item) }}</small>
            </span>
            <span v-else class="muted">—</span>
          </div>

          <div class="score-row__cell right mono score-row__contribution" data-label="加权贡献分">
            {{ row.item.contribution !== null ? fixed(row.item.contribution, 4) : '—' }}
          </div>

          <div class="score-row__bar" aria-hidden="true">
            <span :class="`score-row__bar-fill score-row__bar-fill--${pointsTone(row.item.points)}`" :style="{ width: barWidth(row.item.points) }"></span>
          </div>
          </article>
        </div>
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

.breakdown__aux-note {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-xl);
  background: var(--color-warning-soft);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: 1.65;
}

.breakdown__aux-badge {
  flex: none;
  padding: 1px 8px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  color: var(--color-warning);
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1.6;
}

.breakdown__aux-text p {
  margin: 0;
}

.breakdown__aux-text p + p {
  margin-top: 4px;
}

.score-table {
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-border);
  background: var(--color-bg-surface);
  overflow: hidden;
}

/* 明细列表：默认展示前 5 条，超出部分在卡片内部滚动，表头保持固定 */
.score-table__body--scroll {
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}

.score-table__body--scroll:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: -2px;
}

.score-table__body--scroll::-webkit-scrollbar {
  width: 8px;
}

.score-table__body--scroll::-webkit-scrollbar-track {
  background: transparent;
}

.score-table__body--scroll::-webkit-scrollbar-thumb {
  background: var(--color-border-strong);
  border-radius: 999px;
  border: 2px solid var(--color-bg-surface);
}

.score-table__body--scroll::-webkit-scrollbar-thumb:hover {
  background: var(--color-text-tertiary);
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

/* 辅助录入项：作为派生指标的计算原料展示，不单独计分 */
.score-row--auxiliary {
  box-shadow: inset 2px 0 0 var(--color-warning);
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

.score-row__code-trigger {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin: -1px -4px;
  padding: 1px 4px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-primary);
  font: inherit;
  font-size: var(--text-2xs);
  line-height: 1.5;
  cursor: pointer;
  transition: background-color var(--motion-fast), color var(--motion-fast);
}

.score-row__code-trigger:hover {
  background: var(--color-primary-soft);
}

.score-row__code-trigger:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 1px;
}

.score-row__code-caret {
  width: 0;
  height: 0;
  border-left: 3px solid transparent;
  border-right: 3px solid transparent;
  border-top: 4px solid currentColor;
  opacity: 0.85;
}

.score-row__code-pop {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.score-row__code-pop-label {
  font-size: var(--text-2xs);
  line-height: 1.5;
  color: var(--color-text-tertiary);
}

.score-row__code-pop-value {
  align-self: flex-start;
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-muted);
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  font-weight: 600;
}

:global(.score-code-popover.el-popover) {
  padding: 8px 10px;
  border-radius: var(--radius-lg);
  border-color: var(--color-border);
  box-shadow: var(--shadow-popover);
}

.score-row__derived-tag {
  font-size: var(--text-2xs);
  font-weight: 500;
  color: var(--color-info);
  background: var(--color-info-soft);
  padding: 0 6px;
  border-radius: var(--radius-sm);
}

.score-row__aux-tag {
  font-size: var(--text-2xs);
  font-weight: 500;
  color: var(--color-warning);
  background: var(--color-warning-soft);
  padding: 0 6px;
  border-radius: var(--radius-sm);
}

/* 派生指标展开按钮：点击后在当前行下方展开其辅助录入项（如 BMI 的身高、体重） */
.score-row__expand-trigger {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 8px;
  border: 1px solid var(--color-primary-border);
  border-radius: 999px;
  background: var(--color-bg-surface);
  color: var(--color-primary);
  font: inherit;
  font-size: var(--text-2xs);
  font-weight: 500;
  line-height: 1.5;
  cursor: pointer;
  transition: background-color var(--motion-fast), border-color var(--motion-fast), color var(--motion-fast);
}

.score-row__expand-trigger:hover {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
  color: var(--color-primary-hover);
}

.score-row__expand-trigger:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 1px;
}

.score-row__expand-caret {
  width: 0;
  height: 0;
  border-top: 3px solid transparent;
  border-bottom: 3px solid transparent;
  border-left: 4px solid currentColor;
  transition: transform var(--motion-fast);
}

.score-row__expand-trigger[aria-expanded='true'] .score-row__expand-caret {
  transform: rotate(90deg);
}

/* 收纳到派生指标下的辅助录入子行：缩进 + 浅底，和主项目区分层级 */
.score-row--child {
  padding-left: 46px;
  background: var(--color-bg-surface);
  box-shadow: inset 2px 0 0 var(--color-warning);
}

.score-row--child:hover {
  background: var(--color-bg-hover);
}

.score-row--child .score-row__index {
  background: var(--color-warning-soft);
  color: var(--color-warning);
  font-size: var(--text-sm);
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
