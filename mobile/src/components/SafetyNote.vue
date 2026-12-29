<script setup lang="ts">
// 打卡页固定安全提示：文案与需求文档一致，不提供医疗诊断、减重目标或补剂建议。
</script>

<template>
  <view class="safety-note" role="note">
    <text class="safety-label">安全提示</text>
    <text class="safety-text">如训练中出现明显不适，请立即停止并联系老师或就医；本系统不替代医疗诊断</text>
  </view>
</template>

<style scoped>
.safety-note {
  display: flex;
  align-items: flex-start;
  padding: 22rpx 24rpx;
  border: 1rpx solid #fde68a;
  border-radius: 20rpx;
  background-color: #fffbeb;
}

.safety-label {
  flex-shrink: 0;
  margin-right: 14rpx;
  padding: 2rpx 12rpx;
  border-radius: 10rpx;
  background-color: #f59e0b;
  color: #ffffff;
  font-size: 22rpx;
  font-weight: 700;
  line-height: 1.7;
}

.safety-text {
  flex: 1;
  min-width: 0;
  font-size: 25rpx;
  color: #78350f;
  line-height: 1.65;
}
</style>
