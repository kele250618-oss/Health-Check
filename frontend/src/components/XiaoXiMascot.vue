<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ASSISTANT_MASCOT_ASSETS, type AssistantMascotState } from '@/utils/assistant'

const props = withDefaults(
  defineProps<{
    state?: AssistantMascotState
    alt?: string
  }>(),
  {
    state: 'idle',
    alt: '',
  },
)

const failed = ref(false)
const src = computed(() => ASSISTANT_MASCOT_ASSETS[props.state] ?? ASSISTANT_MASCOT_ASSETS.idle)

// 某个状态的图片加载失败后显示文字徽章；切换状态时重新尝试加载新图
watch(
  () => props.state,
  () => {
    failed.value = false
  },
)
</script>

<template>
  <span
    class="xiaoxi-mascot"
    :class="`xiaoxi-mascot--${state}`"
    :data-state="state"
    draggable="false"
    @dragstart.prevent
  >
    <span
      v-if="failed"
      class="xiaoxi-mascot__fallback"
      role="img"
      :aria-label="alt || '小析'"
      draggable="false"
    >小析</span>
    <img
      v-else
      class="xiaoxi-mascot__img"
      :src="src"
      :alt="alt"
      draggable="false"
      decoding="async"
      @dragstart.prevent
      @error="failed = true"
    />
  </span>
</template>

<style scoped>
.xiaoxi-mascot {
  display: block;
  width: 100%;
  height: 100%;
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
  pointer-events: none;
}

.xiaoxi-mascot__img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  object-position: center;
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
  pointer-events: none;
}

.xiaoxi-mascot__fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  border-radius: var(--radius-pill);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: 0.04em;
  user-select: none;
  -webkit-user-select: none;
  pointer-events: none;
}

/* 克制微动效：待机轻柔浮动 3s（0 → -3px）；happy 切换时只弹跳一次；remind/rest 静止 */
.xiaoxi-mascot--idle {
  animation: mascot-bob 3s ease-in-out infinite;
}

.xiaoxi-mascot--happy {
  animation: mascot-hop 0.65s cubic-bezier(0.22, 1, 0.36, 1) 1;
}

@keyframes mascot-bob {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-3px);
  }
}

@keyframes mascot-hop {
  0% {
    transform: translateY(0) scale(1);
  }
  35% {
    transform: translateY(-5px) scale(1.03);
  }
  65% {
    transform: translateY(0) scale(0.99);
  }
  82% {
    transform: translateY(-1.5px) scale(1.01);
  }
  100% {
    transform: translateY(0) scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .xiaoxi-mascot--idle,
  .xiaoxi-mascot--happy {
    animation: none;
  }
}
</style>