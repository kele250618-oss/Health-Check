<script setup lang="ts">
import { computed } from 'vue'
import type { SessionView } from '@/types/api'
import { formatDateTime, formatDateWithWeekday, todayIso } from '@/utils/format'
import { outcomeLabel, sessionStatusLabel } from '@/utils/labels'

const props = defineProps<{
  session: SessionView
  /** 仅当前 ACTIVE 计划下 SCHEDULED 课次为 true */
  canCheckin: boolean
}>()

const emit = defineEmits<{
  (event: 'checkin', session: SessionView): void
}>()

const dateLabel = computed(() => formatDateWithWeekday(props.session.date))
const isToday = computed(() => props.session.date === todayIso())
const intensityText = computed(
  () => `参考强度 ${props.session.intensityLow}–${props.session.intensityHigh} / 10`,
)

const outcomeText = computed(() => {
  if (!props.session.log) return ''
  return outcomeLabel(props.session.log.outcome)
})

const outcomeTone = computed(() => {
  const outcome = props.session.log?.outcome
  if (outcome === 'DONE') return 'pill-success'
  if (outcome === 'PARTIAL') return 'pill-warn'
  if (outcome === 'ABORTED') return 'pill-danger'
  return 'pill-neutral'
})

const logMeta = computed(() => {
  const log = props.session.log
  if (!log) return ''
  const parts: string[] = []
  if (log.actualMinutes !== null && log.actualMinutes !== undefined) parts.push(`${log.actualMinutes} 分钟`)
  if (log.rpe !== null && log.rpe !== undefined) parts.push(`主观用力 ${log.rpe} / 10`)
  return parts.join(' · ')
})

const logTimeText = computed(() => formatDateTime(props.session.log?.updatedAt))

const showCheckin = computed(() => props.canCheckin && props.session.status === 'SCHEDULED')
const checkinLabel = computed(() => (props.session.log ? '查看 / 修改打卡' : '去打卡'))

function handleCheckin(): void {
  emit('checkin', props.session)
}
</script>

<template>
  <view
    class="session-card"
    :class="{
      'session-card--today': isToday,
      'session-card--cancelled': session.status === 'CANCELLED',
    }"
  >
    <view class="session-head">
      <view class="session-date-wrap">
        <text class="session-date">{{ dateLabel }}</text>
        <text v-if="isToday" class="pill pill-primary session-tag">今天</text>
        <text v-if="session.status === 'CANCELLED'" class="pill pill-neutral session-tag">已取消</text>
      </view>
      <text class="session-time">{{ session.startTime }}</text>
    </view>

    <text class="session-name">{{ session.name }}</text>

    <view class="session-meta">
      <text class="meta-text">{{ session.durationMinutes }} 分钟</text>
      <text v-if="session.venue" class="meta-dot">·</text>
      <text v-if="session.venue" class="meta-text">{{ session.venue }}</text>
      <text v-if="session.category" class="meta-dot">·</text>
      <text v-if="session.category" class="meta-text">{{ session.category }}</text>
    </view>
    <text class="session-intensity">{{ intensityText }}</text>

    <view v-if="session.log" class="session-log">
      <view class="row row-wrap">
        <text class="pill" :class="outcomeTone">已打卡：{{ outcomeText }}</text>
        <text v-if="logMeta" class="log-meta">{{ logMeta }}</text>
      </view>
      <view v-if="session.log.discomfort" class="log-discomfort">
        <text class="pill pill-warn">训练中出现身体不适</text>
      </view>
      <text v-if="logTimeText" class="log-time">最近更新：{{ logTimeText }}</text>
    </view>

    <view v-if="showCheckin || session.status === 'CANCELLED'" class="session-footer">
      <text v-if="session.status === 'CANCELLED'" class="session-hint">
        {{ sessionStatusLabel(session.status) }}，不能打卡。
      </text>
      <button
        v-if="showCheckin"
        class="btn btn-primary btn-small btn-inline session-action"
        @click="handleCheckin"
      >
        {{ checkinLabel }}
      </button>
    </view>
  </view>
</template>

<style scoped>
.session-card {
  padding: 24rpx;
  margin-bottom: 16rpx;
  background-color: #ffffff;
  border: 2rpx solid #e8eef5;
  border-radius: 22rpx;
}

.session-card--today {
  border-color: #99d5cf;
  background-color: #f7fdfc;
}

.session-card--cancelled {
  background-color: #f8fafc;
  opacity: 0.86;
}

.session-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.session-date-wrap {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  flex: 1;
  min-width: 0;
}

.session-date {
  font-size: 26rpx;
  font-weight: 700;
  color: #0f5f59;
  line-height: 1.5;
}

.session-tag {
  margin-left: 10rpx;
}

.session-time {
  flex-shrink: 0;
  margin-left: 12rpx;
  font-size: 30rpx;
  font-weight: 700;
  color: #0f172a;
  line-height: 1.4;
}

.session-name {
  display: block;
  margin-top: 12rpx;
  font-size: 32rpx;
  font-weight: 700;
  color: #172033;
  line-height: 1.45;
  word-break: break-word;
}

.session-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  margin-top: 10rpx;
}

.meta-text {
  font-size: 24rpx;
  color: #64748b;
  line-height: 1.6;
}

.meta-dot {
  margin: 0 8rpx;
  font-size: 24rpx;
  color: #cbd5e1;
  line-height: 1.6;
}

.session-intensity {
  display: block;
  margin-top: 6rpx;
  font-size: 23rpx;
  color: #94a3b8;
  line-height: 1.6;
}

.session-log {
  margin-top: 16rpx;
  padding: 16rpx 18rpx;
  background-color: #f8fafc;
  border: 1rpx solid #eef2f7;
  border-radius: 16rpx;
}

.log-meta {
  margin-left: 12rpx;
  font-size: 24rpx;
  color: #475569;
  line-height: 1.8;
}

.log-discomfort {
  margin-top: 8rpx;
}

.log-time {
  display: block;
  margin-top: 8rpx;
  font-size: 22rpx;
  color: #94a3b8;
  line-height: 1.6;
}

.session-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  margin-top: 18rpx;
}

.session-hint {
  font-size: 24rpx;
  color: #64748b;
  line-height: 1.6;
}

.session-action {
  margin-left: auto;
}
</style>
