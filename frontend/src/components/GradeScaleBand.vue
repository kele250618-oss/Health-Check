<script setup lang="ts">
import { computed } from 'vue'
import DemoBadge from '@/components/DemoBadge.vue'
import type { RuleLevelInfo } from '@/api/types'
import { formatScore, toNumber, trimNumber } from '@/utils/format'
import {
  buildGradeScale,
  findCurrentGrade,
  gradeRangeLabel,
  gradeToneIndex,
  nextGradeInfo,
  type GradeRange,
} from '@/utils/analytics'

/**
 * 总分等级带：阈值、满分与等级说明全部取自规则版本的 levelInfo（RuleLevelInfo），不硬编码 60/80/90。
 * 仅 levelsEnabled=true 时展示等级带；未配置等级时明确显示“该规则版本未配置等级”。
 * DEMO 可配置演示等级带，此时当前等级追加“（演示）”并展示演示说明，避免与正式等级混淆。
 * 视觉色带 aria-hidden，等级名称、阈值、当前分数与差距均以文字和图例呈现，不依赖颜色。
 */
const props = withDefaults(
  defineProps<{
    levelInfo?: RuleLevelInfo | null
    total?: number | null
    isDemo?: boolean
    ruleLabel?: string
  }>(),
  { levelInfo: null, total: null, isDemo: false, ruleLabel: '' },
)

const scale = computed(() => buildGradeScale(props.levelInfo))
const enabled = computed(() => scale.value.levelsEnabled && scale.value.ranges.some((range) => range.configured))
const totalValue = computed(() => toNumber(props.total))
const currentRange = computed<GradeRange | null>(() => findCurrentGrade(scale.value.ranges, totalValue.value))
const position = computed(() => nextGradeInfo(scale.value.ranges, totalValue.value))

/** DEMO 规则的当前等级名称显式追加“（演示）”，防止被误读为正式等级。 */
const currentGradeText = computed(() => {
  const name = currentRange.value?.name || '—'
  return props.isDemo && currentRange.value ? `${name}（演示）` : name
})

/** 等级说明取规则版本 policyNotes；DEMO 未配置说明时给兜底提示，确保模拟标识不丢失。 */
const policyNotes = computed<string[]>(() => {
  const notes = (props.levelInfo?.policyNotes || [])
    .map((note) => (typeof note === 'string' ? note.trim() : ''))
    .filter(Boolean)
  if (props.isDemo && notes.length === 0) {
    return ['演示等级仅按国标总分区间模拟，不作为正式体测评定依据，不进入优秀率等统计。']
  }
  return notes
})

const gapText = computed(() => {
  if (totalValue.value === null || !position.value.current) return ''
  if (position.value.reachedTop) return '已达最高等级'
  if (position.value.next && position.value.gap !== null) {
    return `距「${position.value.next.name}」还差 ${formatScore(position.value.gap)} 分`
  }
  return ''
})

const markerPercent = computed<number | null>(() => {
  if (totalValue.value === null || scale.value.maxTotal <= 0) return null
  const pct = (totalValue.value / scale.value.maxTotal) * 100
  return Math.max(0, Math.min(100, pct))
})

const markerAlign = computed<'left' | 'center' | 'right'>(() => {
  if (markerPercent.value === null) return 'center'
  if (markerPercent.value >= 82) return 'right'
  if (markerPercent.value <= 18) return 'left'
  return 'center'
})

const ticks = computed(() => {
  const values = new Set<number>([0, scale.value.maxTotal])
  for (const range of scale.value.ranges) {
    if (range.configured) values.add(range.min)
  }
  const sorted = [...values].sort((a, b) => a - b)
  return sorted.map((value, index) => ({
    value,
    label: trimNumber(value, 2),
    percent: Math.max(0, Math.min(100, (value / scale.value.maxTotal) * 100)),
    first: index === 0,
    last: index === sorted.length - 1,
  }))
})

function segmentTone(range: GradeRange): number {
  return gradeToneIndex(scale.value.ranges, range)
}

/**
 * 色带内文字：仅在区间足够宽且对比度达标时显示。
 * tone-2（--chart-2 中绿）与文字对比不足 4.5:1，因此不在色块内叠字，由图例与文字说明承担名称。
 */
function showSegmentLabel(range: GradeRange): boolean {
  if (!range.configured) return false
  const ratio = (range.max - range.min) / scale.value.maxTotal
  return ratio >= 0.09 && segmentTone(range) !== 2
}

function isCurrent(range: GradeRange): boolean {
  return !!currentRange.value && currentRange.value.name === range.name && currentRange.value.min === range.min
}
</script>

<template>
  <section class="grade-band hc-card" aria-label="总分等级定位">
    <header class="grade-band__head">
      <div>
        <div class="eyebrow"><span class="eyebrow__line"></span>总分等级定位</div>
        <h3>等级带与当前分数位置</h3>
      </div>
      <div class="grade-band__meta">
        <span v-if="ruleLabel">规则 {{ ruleLabel }}</span>
        <span v-if="enabled">满分 {{ trimNumber(scale.maxTotal, 2) }} 分</span>
        <DemoBadge v-if="isDemo" small />
      </div>
    </header>

    <div v-if="!enabled" class="grade-band__unconfigured" role="note">
      <strong>该规则版本未配置等级</strong>
      <p v-if="isDemo">
        当前为 DEMO 模拟规则，仅用于流程验证，未配置等级区间；仅展示总分，不显示等级带、及格率与优秀率。
      </p>
      <p v-else>当前规则版本未配置等级区间；仅展示总分，不显示等级带与等级类指标。</p>
    </div>

    <template v-else>
      <p class="grade-band__summary">
        <template v-if="totalValue !== null">
          当前总分 <strong class="num">{{ formatScore(totalValue) }}</strong> 分，等级
          <strong>{{ currentGradeText }}</strong>
          <template v-if="gapText">，{{ gapText }}</template>。
        </template>
        <template v-else>当前尚无总分，暂无法定位等级。</template>
        <span class="grade-band__summary-note">等级带按满分 {{ trimNumber(scale.maxTotal, 2) }} 分展示，阈值取自当前规则版本。</span>
      </p>

      <div class="grade-band__track-wrap">
        <div
          v-if="markerPercent !== null"
          class="grade-band__marker"
          :style="{ left: markerPercent + '%' }"
          aria-hidden="true"
        >
          <span class="grade-band__marker-label" :class="`grade-band__marker-label--${markerAlign}`">
            <span class="num">{{ formatScore(totalValue) }}</span> 分
          </span>
          <span class="grade-band__marker-pin"></span>
        </div>

        <div class="grade-band__track" aria-hidden="true">
          <span
            v-for="range in scale.ranges"
            :key="`${range.name}-${range.min}`"
            class="grade-band__seg"
            :class="[
              `grade-band__seg--tone-${segmentTone(range)}`,
              { 'grade-band__seg--unconfigured': !range.configured },
            ]"
            :style="{ flexGrow: Math.max(range.max - range.min, 0) }"
          >
            <span v-if="showSegmentLabel(range)" class="grade-band__seg-label">{{ range.name }}</span>
          </span>
        </div>

        <div class="grade-band__ticks" aria-hidden="true">
          <span
            v-for="tick in ticks"
            :key="tick.value"
            class="grade-band__tick"
            :class="{ 'grade-band__tick--first': tick.first, 'grade-band__tick--last': tick.last }"
            :style="{ left: tick.percent + '%' }"
          >
            {{ tick.label }}
          </span>
        </div>
      </div>

      <ul class="grade-band__legend" aria-label="等级区间与阈值">
        <li
          v-for="range in scale.ranges"
          :key="`legend-${range.name}-${range.min}`"
          class="grade-band__legend-item"
          :class="{ 'is-current': isCurrent(range), 'is-unconfigured': !range.configured }"
        >
          <span
            class="grade-band__swatch"
            :class="[
              `grade-band__swatch--tone-${segmentTone(range)}`,
              { 'grade-band__swatch--unconfigured': !range.configured },
            ]"
            aria-hidden="true"
          ></span>
          <span class="grade-band__legend-name">{{ range.name }}</span>
          <span class="grade-band__legend-range">{{ gradeRangeLabel(range) }}</span>
          <span v-if="isCurrent(range)" class="grade-band__current-chip">当前</span>
        </li>
      </ul>

      <ul v-if="policyNotes.length" class="grade-band__policy" aria-label="等级评定说明">
        <li v-for="note in policyNotes" :key="note">{{ note }}</li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.grade-band {
  padding: 18px 22px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.grade-band__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.eyebrow__line {
  width: 16px;
  height: 2px;
  background: var(--color-border-strong);
  border-radius: 0;
}

.grade-band__head h3 {
  margin-top: 4px;
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}

.grade-band__meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.grade-band__unconfigured {
  padding: 12px 14px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
}

.grade-band__unconfigured strong {
  display: block;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}

.grade-band__unconfigured p {
  margin-top: 4px;
  font-size: var(--text-xs);
  line-height: 1.65;
  color: var(--color-text-tertiary);
}

.grade-band__summary {
  font-size: var(--text-sm);
  line-height: 1.7;
  color: var(--color-text-secondary);
}

.grade-band__summary strong {
  color: var(--color-text-primary);
  font-weight: 600;
}

.grade-band__summary-note {
  display: block;
  margin-top: 2px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.grade-band__track-wrap {
  position: relative;
  padding-top: 28px;
  padding-bottom: 18px;
  min-width: 0;
}

.grade-band__marker {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 0;
  z-index: 1;
  pointer-events: none;
}

.grade-band__marker-pin {
  position: absolute;
  top: 24px;
  left: 0;
  width: 2px;
  height: 20px;
  border-radius: var(--radius-sm);
  background: var(--color-text-primary);
  transform: translateX(-50%);
}

.grade-band__marker-label {
  position: absolute;
  top: 0;
  left: 0;
  transform: translateX(-50%);
  white-space: nowrap;
  padding: 1px 8px;
  border-radius: var(--radius-sm);
  background: var(--color-text-primary);
  color: var(--color-bg-surface);
  font-size: var(--text-2xs);
  font-weight: 600;
  line-height: 1.6;
}

.grade-band__marker-label--left {
  transform: translateX(0);
}

.grade-band__marker-label--right {
  transform: translateX(-100%);
}

.grade-band__track {
  display: flex;
  align-items: stretch;
  width: 100%;
  height: 14px;
  border-radius: var(--radius-sm);
  overflow: hidden;
  background: var(--color-bg-hover);
  border: 1px solid var(--color-border);
}

.grade-band__seg {
  flex-basis: 0;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-right: 1px solid var(--color-bg-surface);
}

.grade-band__seg:last-child {
  border-right: none;
}

.grade-band__seg-label {
  font-size: var(--text-2xs);
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
}

.grade-band__seg--tone-0,
.grade-band__swatch--tone-0 {
  background: var(--chart-4);
}

.grade-band__seg--tone-1,
.grade-band__swatch--tone-1 {
  background: var(--chart-3);
}

.grade-band__seg--tone-2,
.grade-band__swatch--tone-2 {
  background: var(--chart-2);
}

.grade-band__seg--tone-3,
.grade-band__swatch--tone-3 {
  background: var(--chart-1);
}

.grade-band__seg--tone-0 .grade-band__seg-label,
.grade-band__seg--tone-1 .grade-band__seg-label {
  color: var(--color-text-primary);
}

/* 深色主题下浅色图表色块需要深色文字承载，避免浅字叠浅底 */
:global(html.dark) .grade-band__seg--tone-0 .grade-band__seg-label,
:global(html.dark) .grade-band__seg--tone-1 .grade-band__seg-label {
  color: var(--color-bg-page);
}

.grade-band__seg--tone-3 .grade-band__seg-label {
  color: var(--color-bg-surface);
}

.grade-band__seg--unconfigured,
.grade-band__swatch--unconfigured {
  background: var(--color-bg-hover);
}

.grade-band__ticks {
  position: relative;
  height: 16px;
  margin-top: 4px;
}

.grade-band__tick {
  position: absolute;
  top: 0;
  transform: translateX(-50%);
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  line-height: 1.4;
  color: var(--color-text-secondary);
  white-space: nowrap;
}

.grade-band__tick--first {
  transform: translateX(0);
}

.grade-band__tick--last {
  transform: translateX(-100%);
}

.grade-band__legend {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
}

.grade-band__legend-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
  background: var(--color-bg-surface);
  font-size: var(--text-2xs);
  color: var(--color-text-secondary);
}

.grade-band__legend-item.is-current {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
  color: var(--color-text-primary);
}

.grade-band__legend-item.is-unconfigured {
  border-style: dashed;
}

.grade-band__swatch {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 2px;
  border: 1px solid var(--color-border);
}

.grade-band__legend-name {
  font-weight: 600;
  color: var(--color-text-primary);
}

.grade-band__legend-range {
  font-family: var(--font-mono);
}

.grade-band__current-chip {
  font-size: var(--text-2xs);
  font-weight: 600;
  padding: 0 5px;
  border-radius: var(--radius-sm);
  background: var(--color-primary);
  color: var(--color-bg-surface);
}

.grade-band__policy {
  list-style: none;
  margin: 2px 0 0;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-border);
  background: var(--color-bg-muted);
  font-size: var(--text-2xs);
  line-height: 1.65;
  color: var(--color-text-secondary);
}

.grade-band__policy li {
  position: relative;
  padding-left: 11px;
}

.grade-band__policy li::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0.72em;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--color-border-strong);
}

@media (max-width: 640px) {
  .grade-band {
    padding: 16px 14px 14px;
  }
  .grade-band__track-wrap {
    padding-top: 30px;
  }
  .grade-band__legend {
    gap: 6px 8px;
  }
}
</style>
