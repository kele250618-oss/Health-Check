<script setup lang="ts">
import { computed, ref } from 'vue'
import { expressions, type ChatExpression } from '@/pet/chatExpression'
import { XIAO_XI_ACTION_LIBRARY, resolveXiaoXiActionSpriteUrl } from '@/config/xiaoxiActionFlow'

const props = defineProps<ChatExpression>()
const expression = computed(() => expressions[props.emotion])
const action = computed(() => XIAO_XI_ACTION_LIBRARY[expression.value.action])
const ready = ref(false)
const failed = ref(false)
</script>

<template>
  <span class="reply-face" :data-emotion="emotion" :data-intensity="intensity"
        :class="{ ready }" role="img" :aria-label="'小析 · ' + expression.label">
    <span class="crop">
      <img v-if="!failed" :src="resolveXiaoXiActionSpriteUrl(action.sprite)" alt="" draggable="false"
           :style="{ animationDuration: action.frameCount / action.fps + 's' }"
           @load="ready = true" @error="failed = true" />
      <span v-if="!ready">析</span>
    </span>
    <b v-if="expression.mark">{{ expression.mark }}</b>
  </span>
</template>

<style scoped>
.reply-face { display: inline-block; position: relative; width: 32px; height: 32px; flex: none; }
.crop { display: grid; place-items: center; position: relative; overflow: hidden; width: 100%; height: 100%; border-radius: 50%; }
.crop img { position: absolute; left: 0; top: -10px; width: 400%; height: auto; max-width: none; }
/* 低强度保留动作中段的表情，避开各组相似的预备姿势。 */
.reply-face:not([data-intensity="3"]) .crop img { transform: translateX(-50%); }
[data-intensity="3"] { width: 44px; height: 99px; }
[data-intensity="3"] .crop { border-radius: 0; }
[data-intensity="3"] .crop img { top: 0; }
.reply-face b { position: absolute; right: -4px; top: -6px; color: #975400; background: #fff3cd; font: bold 11px/14px sans-serif; border-radius: 7px; padding: 0 2px; }
[data-emotion="sad"] b { background: #e7efff; color: #365883; }
[data-emotion="angry"] b { background: #ffe7dd; color: #983d23; }
@media (prefers-reduced-motion: no-preference) {
  .ready[data-intensity="2"] { animation: nod .55s ease-in-out; }
  .ready[data-intensity="3"] .crop img { animation-name: flow; animation-timing-function: steps(4, end); }
  .ready[data-emotion="surprised"]:not([data-intensity="1"]) { animation: startle .65s ease-out; }
}
@keyframes nod { 45% { transform: translateY(3px) rotate(-6deg); } }
@keyframes startle { 30% { transform: translateY(-5px) scale(1.14); } 65% { transform: scale(.96); } }
@keyframes flow { to { transform: translateX(-100%); } }
</style>
