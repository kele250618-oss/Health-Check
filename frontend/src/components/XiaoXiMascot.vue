<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  assistantOutfit,
  assistantOutfitAsset,
  defaultAssistantMascotAsset,
  normalizeAssistantOutfit,
  type AssistantOutfitId,
} from '@/utils/assistantWardrobe'
import {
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
    /** 当前套装；缺省为运动装。 */
    outfit?: AssistantOutfitId
    /** 是否叠加头带/眼镜/睡帽等轻量配饰；套装徽标始终展示。 */
    accessories?: boolean
  }>(),
  {
    state: 'idle',
    alt: '',
    skin: 'default',
    outfit: 'default-sport',
    accessories: true,
  },
)

const failed = ref(false)
const useIdleFallback = ref(false)
/** 套装专属立绘缺失/加载失败时先回退默认套装对应状态图。 */
const useDefaultOutfitFallback = ref(false)
const resolvedState = computed<AssistantMascotState>(() => normalizeAssistantMascotState(props.state))
const resolvedSkin = computed<AssistantSkin>(() => normalizeAssistantSkin(props.skin))
const resolvedOutfitId = computed<AssistantOutfitId>(() => normalizeAssistantOutfit(props.outfit))
const resolvedOutfit = computed(() => assistantOutfit(resolvedOutfitId.value))
const src = computed(() => {
  const state: AssistantMascotState = useIdleFallback.value ? 'idle' : resolvedState.value
  if (useDefaultOutfitFallback.value) return defaultAssistantMascotAsset(state)
  return assistantOutfitAsset(resolvedOutfitId.value, state)
})
const accessoryIds = computed(() => (props.accessories ? resolvedOutfit.value.accessories : []))
function hasAccessory(id: string): boolean {
  return accessoryIds.value.includes(id as never)
}

// 状态、皮肤或套装切换时重新尝试加载；失败顺序：套装图 → 默认套装同状态图 → idle → 文字徽章
watch(
  [() => resolvedState.value, () => resolvedSkin.value, () => resolvedOutfitId.value],
  () => {
    failed.value = false
    useIdleFallback.value = false
    useDefaultOutfitFallback.value = false
  },
)

function handleImageError() {
  const hasOutfitSpecific = Boolean(resolvedOutfit.value.assets?.[resolvedState.value])
  if (hasOutfitSpecific && !useDefaultOutfitFallback.value) {
    useDefaultOutfitFallback.value = true
    return
  }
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
    :data-outfit="resolvedOutfitId"
    :data-accessories="props.accessories ? 'on' : 'off'"
    :style="{ '--outfit-accent': resolvedOutfit.accent }"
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

    <!-- 轻量配饰与套装徽标：纯 SVG 叠加，不新增图片资源；随立绘等比缩放。 -->
    <svg
      class="xiaoxi-mascot__accessory"
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
      draggable="false"
    >
      <g v-if="hasAccessory('headband')">
        <path d="M24 36 Q50 17 76 36" fill="none" stroke="var(--outfit-accent)" stroke-width="7" stroke-linecap="round" opacity="0.94" />
        <path d="M25 37 Q50 20 75 37" fill="none" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round" opacity="0.65" />
      </g>
      <g v-if="hasAccessory('glasses')">
        <circle cx="40" cy="50" r="9.5" fill="rgba(255,255,255,0.14)" stroke="#F7FBF9" stroke-width="2.2" />
        <circle cx="60" cy="50" r="9.5" fill="rgba(255,255,255,0.14)" stroke="#F7FBF9" stroke-width="2.2" />
        <path d="M49.5 50 H50.5 M30.5 48 L23 45 M69.5 48 L77 45" fill="none" stroke="#F7FBF9" stroke-width="2.2" stroke-linecap="round" />
      </g>
      <g v-if="hasAccessory('nightcap')">
        <path d="M28 34 Q34 9 63 11 Q76 12 82 22 Q62 20 45 29 Q36 33 34 40 Z" fill="var(--outfit-accent)" opacity="0.95" />
        <circle cx="82" cy="22" r="4.6" fill="#F7FBF9" />
      </g>
      <g v-if="hasAccessory('moon')">
        <path d="M85 9 A9 9 0 1 0 92 21 A7 7 0 1 1 85 9 Z" fill="#F6E7A8" />
        <circle cx="76" cy="10" r="1.6" fill="#F6E7A8" />
      </g>
      <g v-if="hasAccessory('whistle')">
        <circle cx="21" cy="82" r="9.5" fill="var(--outfit-accent)" />
        <circle cx="21" cy="82" r="4" fill="#F7FBF9" />
        <path d="M27 76 Q32 73 36 76" fill="none" stroke="var(--outfit-accent)" stroke-width="2.4" stroke-linecap="round" />
      </g>
      <g v-if="hasAccessory('dumbbell')">
        <rect x="8" y="76" width="7" height="15" rx="2.5" fill="var(--outfit-accent)" />
        <rect x="27" y="76" width="7" height="15" rx="2.5" fill="var(--outfit-accent)" />
        <rect x="15" y="81.5" width="12" height="4" rx="2" fill="var(--outfit-accent)" />
      </g>
      <g v-if="hasAccessory('clipboard')">
        <rect x="9" y="72" width="23" height="27" rx="4" fill="#F7FBF9" stroke="var(--outfit-accent)" stroke-width="2.6" />
        <rect x="16" y="68.5" width="9" height="6" rx="2" fill="var(--outfit-accent)" />
        <path d="M14 81 H27 M14 86 H27 M14 91 H23" fill="none" stroke="var(--outfit-accent)" stroke-width="1.7" stroke-linecap="round" />
      </g>
      <g class="xiaoxi-mascot__badge">
        <circle cx="81" cy="82" r="13" fill="var(--outfit-accent)" stroke="#FFFFFF" stroke-width="2" />
        <text x="81" y="86.6" text-anchor="middle" font-size="12.5" font-weight="700" fill="#FFFFFF">{{ resolvedOutfit.shortLabel }}</text>
      </g>
    </svg>
  </span>
</template>

<style scoped>
.xiaoxi-mascot {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
  pointer-events: none;
}

/* 配饰与徽标叠加层：只做视觉补充，不拦截点击、不参与布局。 */
.xiaoxi-mascot__accessory {
  position: absolute;
  inset: 0;
  z-index: 1;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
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

/* 深色主题下只用极轻的暗色投影托底，不用浅色描边/外发光，避免角色边缘出现白边 */
:global(html.dark .xiaoxi-mascot__img) {
  filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.24));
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