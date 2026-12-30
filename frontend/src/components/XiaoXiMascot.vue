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
  ASSISTANT_PET_ASSETS,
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
    outfit?: AssistantOutfitId | string
    /** 是否叠加头带/眼镜/睡帽等轻量配饰；套装徽标始终展示。 */
    accessories?: boolean
    /**
     * avatar：对话头像/品牌头像，继续使用半身四态贴图；
     * pet：收起态桌宠/散步态，使用全身立绘与两帧行走动画，避免“只有一个头在飘”。
     */
    variant?: 'avatar' | 'pet'
    /** 桌宠行为状态（idle/walk/thinking/happy/sleep/react），仅 variant=pet 时用于动作与睡眠特效。 */
    petState?: string | null
    /** 是否正在散步：true 时切换两帧交替行走，并按 direction 水平翻转。 */
    walking?: boolean
    /** 行走朝向；生成的行走帧朝右，向左时组件自动水平翻转。 */
    direction?: 'left' | 'right'
    /** 是否正在被拖动：触发被拎起时的轻微摇摆。 */
    dragging?: boolean
    /** 可选：桌宠状态专属立绘覆盖（idle/happy/walk/thinking/sleep）；失败回退默认套装同状态图。 */
    sprite?: string
    /** 摸摸头/悬停时叠加腮红，表达 happy/blushing 状态。 */
    blush?: boolean
  }>(),
  {
    state: 'idle',
    alt: '',
    skin: 'default',
    outfit: 'default-sport',
    accessories: true,
    variant: 'avatar',
    petState: null,
    walking: false,
    direction: 'left',
    dragging: false,
    sprite: '',
    blush: false,
  },
)

const failed = ref(false)
const useIdleFallback = ref(false)
/** 套装专属立绘缺失/加载失败时先回退默认套装对应状态图。 */
const useDefaultOutfitFallback = ref(false)
// 行走两帧加载失败时隐藏该帧，保留待机底图，避免出现破图图标。
const walkFrameFailed = ref({ a: false, b: false })
function handleWalkFrameError(frame: 'a' | 'b') {
  walkFrameFailed.value[frame] = true
}
const resolvedState = computed<AssistantMascotState>(() => normalizeAssistantMascotState(props.state))
const resolvedSkin = computed<AssistantSkin>(() => normalizeAssistantSkin(props.skin))
const resolvedOutfitId = computed<AssistantOutfitId>(() => normalizeAssistantOutfit(props.outfit))
const resolvedOutfit = computed(() => assistantOutfit(resolvedOutfitId.value))
const isPetVariant = computed(() => props.variant === 'pet' && resolvedSkin.value === 'cartoon')
const resolvedPetState = computed(() => props.petState || 'idle')

const src = computed(() => {
  const state: AssistantMascotState = useIdleFallback.value ? 'idle' : resolvedState.value
  if (useDefaultOutfitFallback.value) return defaultAssistantMascotAsset(state)
  // 状态专属立绘（桌宠 walk/thinking/sleep 等）优先；缺省时回退套装/默认四态立绘。
  if (props.sprite && !useIdleFallback.value) return props.sprite
  return assistantOutfitAsset(resolvedOutfitId.value, state)
})
/** 桌宠全身立绘：与头像半身图分开；优先状态专属 sprite（walk/thinking/sleep），失败回退默认状态图→idle→文字徽章。 */
const petSrc = computed(() => {
  const state: AssistantMascotState = useIdleFallback.value ? 'idle' : resolvedState.value
  if (props.sprite && !useIdleFallback.value && !useDefaultOutfitFallback.value) return props.sprite
  return ASSISTANT_PET_ASSETS[state] || ASSISTANT_PET_ASSETS.idle
})
const accessoryIds = computed(() => (props.accessories ? resolvedOutfit.value.accessories : []))
function hasAccessory(id: string): boolean {
  return accessoryIds.value.includes(id as never)
}

// 状态、皮肤或套装切换时重新尝试加载；失败顺序：套装图 → 默认套装同状态图 → idle → 文字徽章
watch(
  [() => resolvedState.value, () => resolvedSkin.value, () => resolvedOutfitId.value, () => props.sprite],
  () => {
    failed.value = false
    useIdleFallback.value = false
    useDefaultOutfitFallback.value = false
    walkFrameFailed.value = { a: false, b: false }
  },
)

function handleImageError() {
  // 状态专属立绘（sprite）加载失败：先回退默认套装对应状态图，再回退 idle，最后文字徽章。
  if (props.sprite && !useDefaultOutfitFallback.value) {
    useDefaultOutfitFallback.value = true
    return
  }
  const hasOutfitSpecific = Boolean(resolvedOutfit.value.assets?.[resolvedState.value])
  if (!props.sprite && hasOutfitSpecific && !useDefaultOutfitFallback.value) {
    useDefaultOutfitFallback.value = true
    return
  }
  if (resolvedState.value !== 'idle' && !useIdleFallback.value) {
    useIdleFallback.value = true
    return
  }
  failed.value = true
}

function handlePetImageError() {
  // 状态专属 sprite 失败：先回退默认套装对应状态图，再回退 idle，最后文字徽章。
  if (props.sprite && !useDefaultOutfitFallback.value) {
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
    :class="[
      `xiaoxi-mascot--${resolvedState}`,
      `xiaoxi-mascot--${resolvedSkin}`,
      {
        'xiaoxi-mascot--pet': isPetVariant,
        'xiaoxi-mascot--pet-walking': isPetVariant && props.walking,
        'xiaoxi-mascot--pet-sleeping': isPetVariant && resolvedPetState === 'sleep',
        'xiaoxi-mascot--pet-dragging': isPetVariant && props.dragging,
        'xiaoxi-mascot--pet-reacting': isPetVariant && (resolvedPetState === 'react' || resolvedPetState === 'happy'),
        'xiaoxi-mascot--blushing': props.blush,
      },
    ]"
    :data-state="resolvedState"
    :data-skin="resolvedSkin"
    :data-outfit="resolvedOutfitId"
    :data-accessories="props.accessories ? 'on' : 'off'"
    :data-pet-state="isPetVariant ? resolvedPetState : undefined"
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
    <template v-else-if="isPetVariant">
      <span v-if="failed" class="xiaoxi-mascot__fallback" role="img" :aria-label="alt || '小析'">小析</span>
      <span v-else class="xiaoxi-mascot__pet">
        <span class="xiaoxi-mascot__pet-shadow" aria-hidden="true"></span>
        <span class="xiaoxi-mascot__pet-flip" :data-direction="props.direction">
          <span class="xiaoxi-mascot__pet-body">
            <img
              class="xiaoxi-mascot__img xiaoxi-mascot__img--idle"
              :src="petSrc"
              :alt="alt"
              draggable="false"
              decoding="async"
              @dragstart.prevent
              @error="handlePetImageError"
            />
            <img
              v-if="props.walking && !walkFrameFailed.a"
              class="xiaoxi-mascot__img xiaoxi-mascot__img--walk-a"
              :src="ASSISTANT_PET_ASSETS.walkA"
              alt=""
              draggable="false"
              decoding="async"
              @dragstart.prevent
              @error="handleWalkFrameError('a')"
            />
            <img
              v-if="props.walking && !walkFrameFailed.b"
              class="xiaoxi-mascot__img xiaoxi-mascot__img--walk-b"
              :src="ASSISTANT_PET_ASSETS.walkB"
              alt=""
              draggable="false"
              decoding="async"
              @dragstart.prevent
              @error="handleWalkFrameError('b')"
            />

          </span>
        </span>

        <span v-if="resolvedPetState === 'sleep'" class="xiaoxi-mascot__pet-zzz" aria-hidden="true">
          <i>z</i><i>z</i><i>z</i>
        </span>
        <span
          v-if="resolvedPetState === 'react' || resolvedPetState === 'happy'"
          class="xiaoxi-mascot__pet-spark"
          aria-hidden="true"
        >✦</span>
        <span v-if="props.blush" class="xiaoxi-mascot__pet-blush" aria-hidden="true"><i></i><i></i></span>
      </span>
    </template>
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
    <span v-if="props.blush && !isPetVariant" class="xiaoxi-mascot__blush" aria-hidden="true"><i></i><i></i></span>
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

/* ------------------------- 桌宠全身立绘与动作 ------------------------- */

/* 全身桌宠不再使用半身贴图的整体浮动，改为角色内部骨骼式动画。 */
.xiaoxi-mascot--pet.xiaoxi-mascot--cartoon {
  animation: none;
}

.xiaoxi-mascot__pet {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
}

.xiaoxi-mascot__pet-shadow {
  position: absolute;
  left: 50%;
  bottom: 5%;
  z-index: 0;
  width: 42%;
  height: 7%;
  border-radius: 50%;
  background: radial-gradient(ellipse at center, rgba(24, 55, 45, 0.2) 0%, rgba(24, 55, 45, 0.07) 55%, transparent 76%);
  filter: blur(1px);
  transform: translateX(-50%);
  transition: transform 200ms ease, opacity 200ms ease;
}

.xiaoxi-mascot__pet-flip {
  position: absolute;
  inset: 0;
  z-index: 1;
  transform-origin: 50% 88%;
  transition: transform 160ms ease;
}

/* 行走帧朝右绘制；向左行走时水平镜像，角色始终朝行进方向。 */
.xiaoxi-mascot__pet-flip[data-direction='left'] {
  transform: scaleX(-1);
}

.xiaoxi-mascot__pet-body {
  position: absolute;
  inset: 0;
  display: block;
  transform-origin: 50% 90%;
  will-change: transform;
}

.xiaoxi-mascot__pet .xiaoxi-mascot__img {
  position: absolute;
  inset: 0;
}

.xiaoxi-mascot__img--walk-a,
.xiaoxi-mascot__img--walk-b {
  opacity: 0;
}

/* 待机：轻微呼吸起伏，不再像贴纸一样上下平移 */
.xiaoxi-mascot--pet.xiaoxi-mascot--idle:not(.xiaoxi-mascot--pet-walking):not(.xiaoxi-mascot--pet-dragging) .xiaoxi-mascot__pet-body {
  animation: pet-breathe 3.2s ease-in-out infinite;
}

@keyframes pet-breathe {
  0%,
  100% {
    transform: translateY(0) scale(1);
  }
  50% {
    transform: translateY(-0.8%) scaleY(1.012) scaleX(0.996);
  }
}

/* 散步：两帧交替迈步 + 身体左右重心转移 + 地面影子压缩，肉眼可见腿脚和手臂在摆动 */
.xiaoxi-mascot--pet-walking .xiaoxi-mascot__img--idle {
  opacity: 0;
}

.xiaoxi-mascot--pet-walking .xiaoxi-mascot__img--walk-a {
  animation: pet-walk-frame-a 480ms steps(1, end) infinite;
}

.xiaoxi-mascot--pet-walking .xiaoxi-mascot__img--walk-b {
  animation: pet-walk-frame-b 480ms steps(1, end) infinite;
}

.xiaoxi-mascot--pet-walking .xiaoxi-mascot__pet-body {
  animation: pet-walk-sway 480ms ease-in-out infinite;
}

.xiaoxi-mascot--pet-walking .xiaoxi-mascot__pet-shadow {
  animation: pet-walk-shadow 480ms ease-in-out infinite;
}

@keyframes pet-walk-frame-a {
  0%,
  49.9% {
    opacity: 1;
  }
  50%,
  100% {
    opacity: 0;
  }
}

@keyframes pet-walk-frame-b {
  0%,
  49.9% {
    opacity: 0;
  }
  50%,
  100% {
    opacity: 1;
  }
}

@keyframes pet-walk-sway {
  0%,
  100% {
    transform: translateY(0) rotate(-1.4deg);
  }
  25% {
    transform: translateY(-2.4%) rotate(0deg);
  }
  50% {
    transform: translateY(0) rotate(1.4deg);
  }
  75% {
    transform: translateY(-2.4%) rotate(0deg);
  }
}

@keyframes pet-walk-shadow {
  0%,
  100% {
    transform: translateX(-50%) scaleX(1);
    opacity: 0.82;
  }
  25%,
  75% {
    transform: translateX(-50%) scaleX(0.84);
    opacity: 0.5;
  }
  50% {
    transform: translateX(-50%) scaleX(1);
    opacity: 0.82;
  }
}

/* 开心/摸摸头：开心立绘（竖大拇指）+ 更有弹性的跳跃 + 星光 */
.xiaoxi-mascot--pet.xiaoxi-mascot--happy .xiaoxi-mascot__pet-body {
  animation: pet-happy-hop 640ms cubic-bezier(0.22, 1, 0.36, 1) 1;
}

.xiaoxi-mascot__pet-spark {
  position: absolute;
  top: 6%;
  right: 10%;
  z-index: 4;
  color: var(--outfit-accent);
  font-size: 14px;
  line-height: 1;
  opacity: 0;
  pointer-events: none;
  text-shadow: 0 0 0 #fff;
}

.xiaoxi-mascot__pet-spark::after {
  content: '✧';
  position: absolute;
  top: 10px;
  left: -9px;
  font-size: 9px;
  opacity: 0.8;
}

.xiaoxi-mascot--pet-reacting .xiaoxi-mascot__pet-spark {
  animation: pet-spark-pop 700ms ease-out 1;
}

@keyframes pet-happy-hop {
  0% {
    transform: translateY(0) scale(1);
  }
  30% {
    transform: translateY(-9%) rotate(-2deg) scale(1.04);
  }
  55% {
    transform: translateY(0) scale(0.98);
  }
  75% {
    transform: translateY(-3%) scale(1.02);
  }
  100% {
    transform: translateY(0) scale(1);
  }
}

@keyframes pet-spark-pop {
  0% {
    opacity: 0;
    transform: translateY(6px) scale(0.6) rotate(-12deg);
  }
  35% {
    opacity: 1;
    transform: translateY(-2px) scale(1.15) rotate(4deg);
  }
  100% {
    opacity: 0;
    transform: translateY(-10px) scale(0.9) rotate(12deg);
  }
}

/* 睡眠：坐姿喝水立绘 + 缓慢呼吸 + 飘出的 Zzz */
.xiaoxi-mascot--pet-sleeping .xiaoxi-mascot__pet-body {
  animation: pet-sleep-breathe 3.6s ease-in-out infinite;
}

.xiaoxi-mascot__pet-zzz {
  position: absolute;
  top: 8%;
  right: 12%;
  z-index: 4;
  display: flex;
  align-items: flex-end;
  gap: 1px;
  pointer-events: none;
}

.xiaoxi-mascot__pet-zzz i {
  font-style: normal;
  font-weight: 700;
  line-height: 1;
  color: var(--outfit-accent);
  opacity: 0;
  animation: pet-zzz-float 2.4s ease-in-out infinite;
}

.xiaoxi-mascot__pet-zzz i:nth-child(1) {
  font-size: 8px;
}

.xiaoxi-mascot__pet-zzz i:nth-child(2) {
  font-size: 10px;
  animation-delay: 0.45s;
}

.xiaoxi-mascot__pet-zzz i:nth-child(3) {
  font-size: 12px;
  animation-delay: 0.9s;
}

@keyframes pet-sleep-breathe {
  0%,
  100% {
    transform: translateY(0) scale(1);
  }
  50% {
    transform: translateY(1.2%) scale(1.015, 0.988);
  }
}

@keyframes pet-zzz-float {
  0% {
    opacity: 0;
    transform: translate(0, 4px) scale(0.8);
  }
  30% {
    opacity: 0.8;
  }
  100% {
    opacity: 0;
    transform: translate(6px, -10px) scale(1.08);
  }
}

/* 被拖动：像被拎起一样轻轻晃悠，影子缩小变淡 */
.xiaoxi-mascot--pet-dragging .xiaoxi-mascot__pet-body {
  animation: pet-dangle 520ms ease-in-out infinite alternate;
}

.xiaoxi-mascot--pet-dragging .xiaoxi-mascot__pet-shadow {
  opacity: 0.22;
  transform: translateX(-50%) scale(0.68);
  animation: none;
}

@keyframes pet-dangle {
  from {
    transform: translateY(-3%) rotate(-8deg);
  }
  to {
    transform: translateY(-1%) rotate(8deg);
  }
}

.xiaoxi-mascot__accessory--pet {
  z-index: 2;
}

/* 套装徽标放在翻转层外，角色转身时文字不镜像 */
.xiaoxi-mascot__pet-badge {
  position: absolute;
  right: 4%;
  bottom: 5%;
  z-index: 5;
  display: grid;
  place-items: center;
  width: 20%;
  min-width: 15px;
  max-width: 21px;
  aspect-ratio: 1;
  border-radius: 50%;
  border: 2px solid #ffffff;
  background: var(--outfit-accent);
  color: #ffffff;
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
  box-shadow: 0 1px 3px rgba(20, 45, 38, 0.22);
  pointer-events: none;
  user-select: none;
}

/* 摸摸头/悬停腮红：轻量两团柔光，提示 happy/blushing；不遮住表情。 */
.xiaoxi-mascot__pet-blush {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
}

.xiaoxi-mascot__pet-blush i,
.xiaoxi-mascot__blush i {
  position: absolute;
  width: 13%;
  height: 6.5%;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 128, 140, 0.78) 0%, rgba(255, 128, 140, 0) 72%);
  filter: blur(0.3px);
}

.xiaoxi-mascot__pet-blush i:first-child {
  left: 27%;
  top: 33%;
}

.xiaoxi-mascot__pet-blush i:last-child {
  right: 27%;
  top: 33%;
}

.xiaoxi-mascot__blush {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
}

.xiaoxi-mascot__blush i:first-child {
  left: 20%;
  top: 52%;
}

.xiaoxi-mascot__blush i:last-child {
  right: 20%;
  top: 52%;
}

@media (prefers-reduced-motion: reduce) {
  .xiaoxi-mascot--cartoon.xiaoxi-mascot--idle,
  .xiaoxi-mascot--cartoon.xiaoxi-mascot--happy {
    animation: none;
  }

  .xiaoxi-mascot__pet-body,
  .xiaoxi-mascot__pet-shadow,
  .xiaoxi-mascot__pet-spark,
  .xiaoxi-mascot__pet-zzz i {
    animation: none !important;
  }

  .xiaoxi-mascot--pet-walking .xiaoxi-mascot__img--idle {
    opacity: 1;
  }

  .xiaoxi-mascot--pet-walking .xiaoxi-mascot__img--walk-a,
  .xiaoxi-mascot--pet-walking .xiaoxi-mascot__img--walk-b {
    display: none;
  }
}
</style>