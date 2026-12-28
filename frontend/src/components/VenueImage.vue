<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { PictureFilled, Picture } from '@element-plus/icons-vue'

const LOAD_TIMEOUT_MS = 8000

const props = defineProps<{
  photoUrl?: string | null
  photoStatus?: string | null
  placeholderPath?: string | null
  placeholderLabel?: string | null
}>()

type Phase = 'loading' | 'loaded' | 'error'
const phase = ref<Phase>('loading')
const currentSrc = ref('')
const placeholderBroken = ref(false)
let timeoutTimer: ReturnType<typeof setTimeout> | null = null

const hasRealPhoto = computed(() => props.photoStatus === 'VALID' && !!props.photoUrl)
const fallbackSrc = computed(() => props.placeholderPath || '/static/placeholders/default_venue.png')
const label = computed(() => props.placeholderLabel || '示意图/暂无图片')

function normalizePhotoUrl(url: string): string {
  // 高德部分商家图返回 http://，HTTPS 部署下会被混合内容策略拦截
  return url.replace(/^http:\/\//i, 'https://')
}

function clearTimer() {
  if (timeoutTimer !== null) {
    clearTimeout(timeoutTimer)
    timeoutTimer = null
  }
}

function startTimeout() {
  clearTimer()
  timeoutTimer = setTimeout(() => {
    if (phase.value === 'loading' && currentSrc.value !== fallbackSrc.value) {
      phase.value = 'error'
      currentSrc.value = fallbackSrc.value
    }
  }, LOAD_TIMEOUT_MS)
}

function reset() {
  clearTimer()
  placeholderBroken.value = false
  if (hasRealPhoto.value) {
    phase.value = 'loading'
    currentSrc.value = normalizePhotoUrl(props.photoUrl as string)
  } else {
    phase.value = 'loaded'
    currentSrc.value = fallbackSrc.value
  }
}

watch(
  () => [props.photoUrl, props.photoStatus, props.placeholderPath],
  () => reset(),
  { immediate: true },
)

onBeforeUnmount(() => clearTimer())

function handleLoad() {
  clearTimer()
  if (currentSrc.value === fallbackSrc.value) {
    // 真实图片失败后切到占位图：占位图加载成功不能把错误态改回正常态
    phase.value = hasRealPhoto.value ? 'error' : 'loaded'
    return
  }
  phase.value = 'loaded'
}

function handleError() {
  clearTimer()
  if (currentSrc.value === fallbackSrc.value) {
    placeholderBroken.value = true
    phase.value = 'error'
    return
  }
  // 真实图片加载失败：切换到本地占位图，展示“图片加载失败”态
  phase.value = 'error'
  currentSrc.value = fallbackSrc.value
}

function retry() {
  clearTimer()
  placeholderBroken.value = false
  if (hasRealPhoto.value) {
    const photoUrl = normalizePhotoUrl(props.photoUrl as string)
    phase.value = 'loading'
    currentSrc.value = `${photoUrl}${photoUrl.includes('?') ? '&' : '?'}retry=${Date.now()}`
  } else {
    phase.value = 'loaded'
    currentSrc.value = fallbackSrc.value
  }
}

const showFallbackBadge = computed(() => !hasRealPhoto.value || phase.value === 'error')
const showRealAttribution = computed(() => hasRealPhoto.value && phase.value === 'loaded' && currentSrc.value !== fallbackSrc.value)
const badgeText = computed(() => {
  if (!hasRealPhoto.value) {
    return props.photoStatus === 'INVALID' ? '图片来源无效 · 示意图/暂无图片' : '示意图/暂无图片'
  }
  return phase.value === 'error' ? '加载失败/超时 · 示意图/暂无图片' : ''
})
</script>

<template>
  <div class="venue-image" :class="`venue-image--${phase}`">
    <img
      v-if="!placeholderBroken"
      :src="currentSrc"
      :alt="showFallbackBadge ? label : '场所实景图片'"
      class="venue-image__img"
      :class="{ 'venue-image__img--placeholder': showFallbackBadge }"
      loading="lazy"
      decoding="async"
      @loadstart="startTimeout"
      @load="handleLoad"
      @error="handleError"
    />
    <div v-if="phase === 'loading'" class="venue-image__loading" aria-label="图片加载中">
      <el-icon class="is-loading"><Picture /></el-icon>
      <span>正在加载场所图片…</span>
    </div>
    <div v-else-if="placeholderBroken" class="venue-image__broken">
      <el-icon><PictureFilled /></el-icon>
      <span>{{ label }}</span>
    </div>
    <span v-if="showRealAttribution" class="venue-image__badge">图片来源：高德地图</span>
    <span v-else-if="showFallbackBadge && !placeholderBroken" class="venue-image__badge">{{ badgeText }}</span>
    <button
      v-if="phase === 'error' && hasRealPhoto"
      type="button"
      class="venue-image__retry"
      @click="retry"
    >
      重试
    </button>
  </div>
</template>

<style scoped>
.venue-image {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-border);
  background: var(--color-bg-muted);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}

.venue-image__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

/* 占位图/失败回退图完整展示，不裁切、不拉伸；真实照片仍为 cover 铺满 */
.venue-image__img--placeholder {
  object-fit: contain;
  background: var(--color-bg-muted);
}

/* 浅色占位图在深色界面压暗，避免整块白底造成刺眼观感 */
:global(html.dark) .venue-image__img--placeholder {
  filter: brightness(0.4) saturate(0.75);
}

.venue-image__loading {
  position: absolute;
  inset: 0;
  z-index: 1;
  background: var(--color-bg-muted);
}

.venue-image__loading,
.venue-image__broken {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  width: 100%;
  height: 100%;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  background: var(--color-bg-muted);
}

.venue-image__loading .el-icon,
.venue-image__broken .el-icon {
  font-size: var(--text-xl);
}

.venue-image__badge {
  position: absolute;
  left: var(--space-2);
  bottom: var(--space-2);
  max-width: calc(100% - 2 * var(--space-2));
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  font-size: var(--text-2xs);
  color: var(--color-text-primary);
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.venue-image__retry {
  position: absolute;
  right: var(--space-2);
  bottom: var(--space-2);
  padding: 3px 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border-strong);
  background: var(--color-bg-surface);
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  cursor: pointer;
}

.venue-image__retry:hover {
  border-color: var(--color-primary);
  color: var(--color-primary);
}
</style>