<script setup lang="ts">
withDefaults(
  defineProps<{
    state: 'loading' | 'error' | 'empty'
    title?: string
    description?: string
    retryText?: string
  }>(),
  {
    title: '',
    description: '',
    retryText: '重新加载',
  },
)

const emit = defineEmits<{
  (event: 'retry'): void
}>()

function handleRetry(): void {
  emit('retry')
}
</script>

<template>
  <view class="state-panel" :class="`state-panel--${state}`">
    <view v-if="state === 'loading'" class="state-spinner" aria-hidden="true"></view>
    <view v-else class="state-mark" aria-hidden="true">{{ state === 'error' ? '!' : '—' }}</view>
    <text class="state-title">{{
      title || (state === 'loading' ? '加载中…' : state === 'error' ? '加载失败' : '暂无数据')
    }}</text>
    <text v-if="description" class="state-desc">{{ description }}</text>
    <button
      v-if="state === 'error'"
      class="btn btn-secondary btn-small btn-inline state-retry"
      @click="handleRetry"
    >
      {{ retryText }}
    </button>
    <view v-if="state !== 'loading' && $slots.default" class="state-extra">
      <slot />
    </view>
  </view>
</template>

<style scoped>
.state-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 56rpx 24rpx;
  text-align: center;
}

.state-panel--loading {
  padding: 48rpx 24rpx;
}

.state-spinner {
  width: 52rpx;
  height: 52rpx;
  margin-bottom: 22rpx;
  border: 6rpx solid #d9e6e4;
  border-top-color: #0f766e;
  border-radius: 50%;
  animation: state-spin 0.9s linear infinite;
}

@keyframes state-spin {
  to {
    transform: rotate(360deg);
  }
}

.state-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 84rpx;
  height: 84rpx;
  margin-bottom: 20rpx;
  border-radius: 50%;
  background-color: #eef2f7;
  color: #64748b;
  font-size: 38rpx;
  font-weight: 700;
}

.state-panel--error .state-mark {
  background-color: #fef2f2;
  color: #b91c1c;
}

.state-title {
  font-size: 30rpx;
  font-weight: 700;
  color: #334155;
  line-height: 1.5;
}

.state-desc {
  margin-top: 10rpx;
  max-width: 560rpx;
  font-size: 25rpx;
  color: #64748b;
  line-height: 1.65;
}

.state-retry {
  margin-top: 24rpx;
}

.state-extra {
  margin-top: 20rpx;
}
</style>
