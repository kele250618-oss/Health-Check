<script setup lang="ts">
import { computed, ref } from 'vue'
import { expressions, type ChatExpression } from '@/pet/chatExpression'
import { assistantOutfitAsset, normalizeAssistantOutfit } from '@/utils/assistantWardrobe'
import type { AssistantMascotState } from '@/utils/assistant'

/**
 * 对话回复表情头像：不再裁运动装 4 帧行动流素材（换到训练/复习/休息装时会串运动装画风），
 * 统一改用当前穿搭的四态 Q 版头像（与问候/品牌头像、当前穿搭桌宠同一素材族）。
 * 情绪→头像态：开心→happy，生气→remind，难过→rest（闭眼低垂），平静/惊讶→idle；情绪标记仍由 b 标签表达。
 */
const props = defineProps<ChatExpression & { outfit?: string | null }>()
const expression = computed(() => expressions[props.emotion])
const ready = ref(false)
const failed = ref(false)

const AVATAR_STATE: Record<ChatExpression['emotion'], AssistantMascotState> = {
  neutral: 'idle',
  happy: 'happy',
  angry: 'remind',
  sad: 'rest',
  surprised: 'idle',
}
const src = computed(() => assistantOutfitAsset(normalizeAssistantOutfit(props.outfit ?? 'default-sport'), AVATAR_STATE[props.emotion]))
</script>

<template>
  <span class="reply-face" :data-emotion="emotion" :data-intensity="intensity"
        :class="{ ready }" role="img" :aria-label="'小析 · ' + expression.label">
    <span class="crop">
      <img v-if="!failed" :src="src" alt="" draggable="false"
           @load="ready = true" @error="failed = true" />
      <span v-if="!ready">析</span>
    </span>
    <b v-if="expression.mark">{{ expression.mark }}</b>
  </span>
</template>

<style scoped>
.reply-face { display: inline-block; position: relative; width: 34px; height: 34px; flex: none; }
.crop { display: grid; place-items: center; position: relative; overflow: hidden; width: 100%; height: 100%; border-radius: 50%; }
.crop img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
/* 高强度情绪保留外层放大与轻弹动，头像图本身仍是同一套 Q 版徽章。 */
[data-intensity="3"] { width: 44px; height: 44px; }
.reply-face b { position: absolute; right: -4px; top: -6px; color: #975400; background: #fff3cd; font: bold 11px/14px sans-serif; border-radius: 7px; padding: 0 2px; }
[data-emotion="sad"] b { background: #e7efff; color: #365883; }
[data-emotion="angry"] b { background: #ffe7dd; color: #983d23; }
@media (prefers-reduced-motion: no-preference) {
  .ready[data-intensity="2"] { animation: nod .55s ease-in-out; }
  .ready[data-emotion="surprised"]:not([data-intensity="1"]) { animation: startle .65s ease-out; }
  .ready[data-intensity="3"] { animation: pop .55s ease-out; }
}
@keyframes nod { 45% { transform: translateY(3px) rotate(-6deg); } }
@keyframes startle { 30% { transform: translateY(-5px) scale(1.14); } 65% { transform: scale(.96); } }
@keyframes pop { 35% { transform: scale(1.16); } 70% { transform: scale(.98); } }
</style>
