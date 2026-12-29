<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  ASSISTANT_MASCOT_ASSETS,
  normalizeAssistantMascotState,
  normalizeAssistantSkin,
  type AssistantMascotState,
  type AssistantSkin,
} from '@/utils/assistant'

const props = withDefaults(
  defineProps<{
    state?: AssistantMascotState | null
    alt?: string
    skin?: AssistantSkin
  }>(),
  {
    state: 'idle',
    alt: '',
    skin: 'default',
  },
)

const failed = ref(false)
const useIdleFallback = ref(false)
const resolvedState = computed<AssistantMascotState>(() => normalizeAssistantMascotState(props.state))
const resolvedSkin = computed<AssistantSkin>(() => normalizeAssistantSkin(props.skin))
const src = computed(() => {
  const state = useIdleFallback.value ? 'idle' : resolvedState.value
  return ASSISTANT_MASCOT_ASSETS[state] ?? ASSISTANT_MASCOT_ASSETS.idle
})

// 状态或皮肤切换时重新尝试加载该状态图片；非 idle 状态加载失败先回退默认 idle 图，idle 也失败才显示文字徽章
watch(
  [() => resolvedState.value, () => resolvedSkin.value],
  () => {
    failed.value = false
    useIdleFallback.value = false
  },
)

function handleImageError() {
  if (resolvedState.value !== 'idle' && !useIdleFallback.value) {
    useIdleFallback.value = true
    return
  }
  failed.value = true
}
</script>

<template>
  <span
    class="xiaoxi-mascot"
    :class="[`xiaoxi-mascot--${resolvedState}`, `xiaoxi-mascot--${resolvedSkin}`]"
    :data-state="resolvedState"
    :data-skin="resolvedSkin"
    draggable="false"
    @dragstart.prevent
  >
    <svg
      v-if="resolvedSkin === 'default'"
      class="xiaoxi-mascot__glyph"
      viewBox="0 0 32 32"
      role="img"
      :aria-label="alt || '小析'"
      focusable="false"
      aria-hidden="false"
    >
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="9"
        fill="var(--color-primary-soft)"
        stroke="var(--color-primary-border)"
        stroke-width="1"
      />
      <path
        d="M7 16.5h5l2.2-5.4 3.4 11 2.2-5.6H25"
        fill="none"
        stroke="var(--color-primary)"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <circle
        class="xiaoxi-mascot__status"
        :class="`xiaoxi-mascot__status--${resolvedState}`"
        cx="25.2"
        cy="7"
        r="2.4"
        fill="var(--color-primary)"
        stroke="var(--color-bg-surface)"
        stroke-width="1"
      />
    </svg>
    <template v-else>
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
        @error="handleImageError"
      />
    </template>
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

.xiaoxi-mascot__glyph {
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.xiaoxi-mascot__status--idle {
  fill: var(--color-primary);
}

.xiaoxi-mascot__status--happy {
  fill: var(--color-success);
}

.xiaoxi-mascot__status--remind {
  fill: var(--color-warning);
}

.xiaoxi-mascot__status--rest {
  fill: var(--color-info);
}

/* 深色主题下仅保留 1px 极轻柔轮廓对比，不加外发光/霓虹 */
:global(html.dark .xiaoxi-mascot__img) {
  filter: drop-shadow(0 0 1px rgba(233, 241, 239, 0.34));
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
.xiaoxi-mascot--cartoon.xiaoxi-mascot--idle {
  animation: mascot-bob 3s ease-in-out infinite;
}

.xiaoxi-mascot--cartoon.xiaoxi-mascot--happy {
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
  .xiaoxi-mascot--cartoon.xiaoxi-mascot--idle,
  .xiaoxi-mascot--cartoon.xiaoxi-mascot--happy {
    animation: none;
  }
}
</style>