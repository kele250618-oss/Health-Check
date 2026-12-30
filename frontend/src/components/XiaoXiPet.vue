<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch, type CSSProperties } from 'vue'
import {
  XIAO_XI_WAVE_FRAME_COUNT,
  XIAO_XI_WAVE_FRAME_MS,
  normalizeXiaoXiWardrobeAction,
  normalizeXiaoXiWardrobeOutfit,
  preloadXiaoXiWardrobeOutfit,
  warmXiaoXiWardrobeOutfit,
  xiaoXiWardrobeFrame,
  xiaoXiWardrobeFrameCandidates,
  xiaoXiWardrobeOutfitMeta,
  xiaoXiWardrobeWaveFrameCandidates,
  type XiaoXiPreloadHandle,
  type XiaoXiWardrobeFormat,
  type XiaoXiWardrobeLookupAction,
  type XiaoXiWardrobeOutfit,
} from '@/config/xiaoxiWardrobe'
import type { AssistantSkin } from '@/utils/assistant'

/**
 * 小析桌宠 4 套穿搭 × 16 动作（64 帧）逐帧渲染组件（桌宠唯一渲染事实源）。
 *
 * - 每帧为独立 320×320 webp（+ png fallback），统一脚底接触基线 y=300，
 *   `object-fit: contain` + `object-position: center bottom` 保证切换动作/穿搭不纵向跳动；
 * - 兼容旧 64 帧语义键与 12 帧别名（经 `normalizeXiaoXiWardrobeAction` 收敛到 16 动作）；
 * - 优先预加载当前穿搭 16 帧，其余穿搭切换时按需加载/懒解码；
 * - 加载失败链：当前帧 webp → 当前帧 png → 当前穿搭 idle → sport/idle → 「小析」文字徽章；
 * - 柔和椭圆地面阴影随 walk / run / happy / rest / air / sleep 与离地高度缩放变淡；
 * - 无圆形/帽子/被褥等生硬叠加层，气泡固定头顶上方；睡眠仅保留轻量渐进 ZZZ 与苏醒过渡。
 */
const props = withDefaults(
  defineProps<{
    /** 16 动作或旧 64 帧/12 帧语义键：idle / walk_a / greet / analyze / sleep_pillow ... */
    frame?: string | null
    /** 原生巡逻帧直传 URL（运动装 200×200 独立帧；不依赖 background-position 裁切）。 */
    frameSrc?: string | null
    /** 原生巡逻帧已预烘焙的像素朝向（方案 B）：非空时禁止再叠加 CSS scaleX(-1)。 */
    bakedFacing?: 'left' | 'right' | 'front' | null
    /** 原生巡逻帧视觉重心补偿（源帧 200×200 像素，正值向右）；与 Canvas anchorOffsetX 同源。 */
    anchorOffsetX?: number
    /** 当前穿搭：sport / casual / study / rest（兼容旧 default-sport/training/review）。 */
    outfit?: string | null
    /** 显式穿搭覆盖（优先于 outfit）。 */
    wardrobeOutfit?: string | null
    direction?: 'left' | 'right'
    dragging?: boolean
    reducedMotion?: boolean
    landing?: boolean
    waking?: boolean
    /** 兼容旧签名：自主眨眼信号（主 Canvas 视觉由 PetRenderer 叠加闭眼层；本 DOM 降级立绘不叠加程序化眼睑）。 */
    blinkSignal?: number
    panting?: boolean
    bubbleVisible?: boolean
    bubbleText?: string
    bubbleKind?: string
    bubblePlacement?: 'above' | 'below'
    /** 可选单帧 URL 覆盖：key 为动作/旧帧键，value 为可访问图片 URL。 */
    frameOverrides?: Record<string, string | undefined>
    skin?: AssistantSkin
    accessories?: boolean
    /** 外层缩放入口（默认 1；悬浮按钮已整体缩放时保持 1，避免二次缩放位移基线）。 */
    scale?: number
    alt?: string
    /** 是否启用 8 帧招手动作（主桌宠悬浮层开启；抽屉品牌头像等紧凑场景保持静态 greet 帧）。 */
    enableWave?: boolean
  }>(),
  {
    frame: 'idle',
    frameSrc: '',
    bakedFacing: null,
    anchorOffsetX: 0,
    outfit: 'sport',
    wardrobeOutfit: undefined,
    direction: 'right',
    dragging: false,
    reducedMotion: false,
    landing: false,
    waking: false,
    blinkSignal: 0,
    panting: false,
    bubbleVisible: false,
    bubbleText: '',
    bubbleKind: 'info',
    bubblePlacement: 'above',
    frameOverrides: () => ({}),
    skin: 'default',
    accessories: false,
    scale: 1,
    alt: '',
    enableWave: false,
  },
)

const activeOutfit = computed<XiaoXiWardrobeOutfit>(() =>
  normalizeXiaoXiWardrobeOutfit(props.wardrobeOutfit ?? props.outfit),
)
const outfitMeta = computed(() => xiaoXiWardrobeOutfitMeta(activeOutfit.value))
const rawAction = computed<XiaoXiWardrobeLookupAction>(() =>
  normalizeXiaoXiWardrobeAction(props.frame),
)
const resolvedScale = computed<number>(() => {
  const value = Number(props.scale)
  if (!Number.isFinite(value) || value <= 0) return 1
  return Math.min(2.5, Math.max(0.5, value))
})
const scaleStyle = computed<CSSProperties>(() => ({
  '--xiaoxi-pet-scale': String(resolvedScale.value),
}) as CSSProperties)
const rootStyle = computed<CSSProperties>(() => ({
  '--xiaoxi-pet-scale': String(resolvedScale.value),
  '--xiaoxi-outfit-accent': outfitMeta.value.accent,
}) as CSSProperties)

// ---------------------------------------------------------------- 当前穿搭 16 帧预加载；其他穿搭按需懒加载
let preloadHandle: XiaoXiPreloadHandle | null = null
function bindOutfitPreload(outfit: XiaoXiWardrobeOutfit): void {
  preloadHandle?.dispose()
  preloadHandle = preloadXiaoXiWardrobeOutfit(outfit)
}
watch(
  activeOutfit,
  (outfit) => {
    bindOutfitPreload(outfit)
  },
  { immediate: true },
)
watch(rawAction, (action) => {
  if (action === 'sleep') warmXiaoXiWardrobeOutfit('rest')
})

// ---------------------------------------------------------------- 睡眠过渡与苏醒（保持既有行为）
const SLEEP_ACTION: XiaoXiWardrobeLookupAction = 'sleep'
const isSleeping = computed<boolean>(() => rawAction.value === SLEEP_ACTION)
type SleepStage = 'awake' | 'deploy_prop' | 'tuck_in' | 'sleeping' | 'wake'
const DEPLOY_PROP_MS = 450
const TUCK_IN_MS = 350
const WAKE_TRANSITION_MS = 520
const sleepStage = ref<SleepStage>('awake')
const internalWaking = ref(false)
let deployTimer: number | undefined
let tuckTimer: number | undefined
let wakeTimer: number | undefined
function clearTimer(timer: number | undefined): undefined {
  if (timer !== undefined && typeof window !== 'undefined') window.clearTimeout(timer)
  return undefined
}
function clearSleepTimers(): void {
  deployTimer = clearTimer(deployTimer)
  tuckTimer = clearTimer(tuckTimer)
  wakeTimer = clearTimer(wakeTimer)
}
const isWaking = computed<boolean>(() => internalWaking.value || props.waking)

function startSleepSequence(): void {
  clearSleepTimers()
  internalWaking.value = false
  if (props.reducedMotion || typeof window === 'undefined') {
    sleepStage.value = 'sleeping'
    return
  }
  sleepStage.value = 'deploy_prop'
  deployTimer = window.setTimeout(() => {
    deployTimer = undefined
    if (!isSleeping.value) return
    sleepStage.value = 'tuck_in'
    tuckTimer = window.setTimeout(() => {
      tuckTimer = undefined
      if (isSleeping.value) sleepStage.value = 'sleeping'
    }, TUCK_IN_MS)
  }, DEPLOY_PROP_MS)
}

function startWakeSequence(): void {
  clearSleepTimers()
  if (props.reducedMotion || typeof window === 'undefined') {
    sleepStage.value = 'awake'
    internalWaking.value = false
    return
  }
  sleepStage.value = 'wake'
  internalWaking.value = true
  wakeTimer = window.setTimeout(() => {
    wakeTimer = undefined
    internalWaking.value = false
    if (!isSleeping.value) sleepStage.value = 'awake'
  }, WAKE_TRANSITION_MS)
}

watch(
  rawAction,
  (next, prev) => {
    const wasSleep = prev === SLEEP_ACTION
    const nextSleep = next === SLEEP_ACTION
    if (nextSleep) {
      if (!wasSleep || sleepStage.value === 'awake' || sleepStage.value === 'wake') startSleepSequence()
      return
    }
    if (wasSleep) startWakeSequence()
  },
  { immediate: true },
)

watch(
  () => props.reducedMotion,
  (reduced) => {
    if (!reduced) return
    clearSleepTimers()
    if (isSleeping.value) sleepStage.value = 'sleeping'
    else {
      sleepStage.value = 'awake'
      internalWaking.value = false
    }
  },
)

const isSleepBreathing = computed<boolean>(
  () => isSleeping.value && sleepStage.value === 'sleeping' && !props.reducedMotion && !props.dragging,
)
const showZzz = computed<boolean>(
  () => isSleeping.value && sleepStage.value === 'sleeping' && !props.reducedMotion,
)

// ---------------------------------------------------------------- 逐帧图片与回退链
interface DisplayCandidate {
  key: XiaoXiWardrobeLookupAction
  outfit: XiaoXiWardrobeOutfit
  action: XiaoXiWardrobeLookupAction
  format: XiaoXiWardrobeFormat | 'override'
  src: string
}

function cleanOverride(url: unknown): string {
  return typeof url === 'string' ? url.trim() : ''
}
function overrideFor(key: string): string {
  const overrides = props.frameOverrides ?? {}
  return cleanOverride(overrides[key])
}

/** 加载失败的图片 URL：跳过失败项，换帧/换穿搭时重新尝试。 */
const failedUrls = ref<string[]>([])
watch([activeOutfit, rawAction, () => props.frameSrc], () => {
  failedUrls.value = []
})

// ---------------------------------------------------------------- 8 帧「招手」动作（DOM 降级层）
// 与 Canvas 共用 140ms 帧时钟与 8 帧序列；触发源为悬停/问候、开心反馈、greet 行为、招手指令或帧预设。
const WAVE_TRIGGER_FRAMES = new Set([
  'wave_happy',
  'happy_wave',
  'greet_talk',
  'greet',
  'chat_greet',
  'bye_wave',
  'peek_edge',
  'wave',
])
const waveRawFrame = computed<string>(() => {
  const raw = typeof props.frame === 'string' ? props.frame.trim() : ''
  return WAVE_TRIGGER_FRAMES.has(raw) ? raw : ''
})
const waveActive = computed<boolean>(() =>
  props.enableWave
  && !props.reducedMotion
  && !props.dragging
  && !isSleeping.value
  && Boolean(waveRawFrame.value),
)
const waveFrameIndex = ref(0)
let waveTimer: number | undefined
function stopWaveClock(): void {
  if (waveTimer !== undefined && typeof window !== 'undefined') window.clearInterval(waveTimer)
  waveTimer = undefined
  waveFrameIndex.value = 0
}
function startWaveClock(): void {
  stopWaveClock()
  if (typeof window === 'undefined') return
  waveTimer = window.setInterval(() => {
    waveFrameIndex.value = (waveFrameIndex.value + 1) % XIAO_XI_WAVE_FRAME_COUNT
  }, XIAO_XI_WAVE_FRAME_MS)
}
watch(
  [waveRawFrame, waveActive],
  ([, active]) => {
    if (active) startWaveClock()
    else stopWaveClock()
  },
  { immediate: true },
)

const sourceCandidates = computed<DisplayCandidate[]>(() => {
  const list: DisplayCandidate[] = []
  const push = (item: DisplayCandidate) => {
    if (item.src && !list.some((existing) => existing.src === item.src)) list.push(item)
  }
  const requestedRaw = typeof props.frame === 'string' ? props.frame : ''
  const directFrameSrc = typeof props.frameSrc === 'string' ? props.frameSrc.trim() : ''
  const primaryOverride = overrideFor(rawAction.value) || (requestedRaw ? overrideFor(requestedRaw) : '')
  const idleOverride = overrideFor('idle')
  const built = xiaoXiWardrobeFrameCandidates(activeOutfit.value, rawAction.value)
  const builtItems: DisplayCandidate[] = built.map((candidate) => ({
    key: normalizeXiaoXiWardrobeAction(candidate.action),
    outfit: candidate.outfit,
    action: candidate.action,
    format: candidate.format,
    src: candidate.src,
  }))

  if (directFrameSrc) {
    push({ key: rawAction.value, outfit: activeOutfit.value, action: rawAction.value, format: 'override', src: directFrameSrc })
  }
  if (primaryOverride) {
    push({ key: rawAction.value, outfit: activeOutfit.value, action: rawAction.value, format: 'override', src: primaryOverride })
    if (idleOverride) push({ key: 'idle', outfit: activeOutfit.value, action: 'idle', format: 'override', src: idleOverride })
    for (const item of builtItems) push(item)
    return list
  }
  if (waveActive.value) {
    // 招手逐帧优先：webp → png；均失败后自动落到下方常规静态帧链，不会出现破图。
    for (const format of ['webp', 'png'] as const) {
      const [srcWebp, srcPng] = xiaoXiWardrobeWaveFrameCandidates(activeOutfit.value, waveFrameIndex.value)
      push({
        key: rawAction.value,
        outfit: activeOutfit.value,
        action: rawAction.value,
        format,
        src: format === 'webp' ? srcWebp : srcPng,
      })
    }
  }
  if (builtItems[0]) push(builtItems[0])
  if (idleOverride) push({ key: 'idle', outfit: activeOutfit.value, action: 'idle', format: 'override', src: idleOverride })
  for (let i = 1; i < builtItems.length; i += 1) push(builtItems[i])
  return list
})

const activeCandidate = computed<DisplayCandidate | null>(
  () => sourceCandidates.value.find((item) => !failedUrls.value.includes(item.src)) ?? null,
)
const displayKey = computed<XiaoXiWardrobeLookupAction | null>(() => activeCandidate.value?.key ?? null)
const displaySrc = computed<string>(() => activeCandidate.value?.src ?? '')
const displayMeta = computed(() =>
  xiaoXiWardrobeFrame(activeCandidate.value?.outfit ?? activeOutfit.value, activeCandidate.value?.action ?? rawAction.value),
)
type RenderMode = 'frame' | 'fallback' | 'text'
const renderMode = computed<RenderMode>(() => {
  const candidate = activeCandidate.value
  if (!candidate) return 'text'
  return candidate.src === sourceCandidates.value[0]?.src ? 'frame' : 'fallback'
})

const shadowMotion = computed(() => displayMeta.value.shadowMotion)
const shadowStyle = computed<CSSProperties>(() => {
  let scale = Number(displayMeta.value.shadowScale ?? 1)
  let opacity = Number(displayMeta.value.shadowOpacity ?? 0.9)
  switch (displayKey.value) {
    case 'walk_a':
    case 'walk_c':
      scale = 0.92
      opacity = 0.82
      break
    case 'walk_b':
      scale = 1.03
      opacity = 0.88
      break
    case 'run':
      scale = displayMeta.value.altitude > 0 ? 0.94 : 1.06
      opacity = displayMeta.value.altitude > 0 ? 0.68 : 0.84
      break
  }
  return {
    '--xiaoxi-shadow-scale': String(scale),
    '--xiaoxi-shadow-opacity': String(opacity),
    '--xiaoxi-shadow-lift': String(displayMeta.value.altitude),
  } as CSSProperties
})
const altitude = computed(() => Number(displayMeta.value.altitude ?? 0))
const altLabel = computed<string>(
  () => props.alt || displayMeta.value.label || '小析',
)

const LOCOMOTION_ACTIONS = new Set<XiaoXiWardrobeLookupAction>(['walk_a', 'walk_b', 'walk_c', 'run'])
const isLocomotionFrame = computed<boolean>(() =>
  Boolean(displayKey.value && LOCOMOTION_ACTIONS.has(displayKey.value)),
)
/** 原生预烘焙帧（含独立巡逻帧）：图片本身已带像素朝向，DOM 层不得再次水平翻转。 */
const preoriented = computed<boolean>(() => Boolean(props.frameSrc) || props.bakedFacing != null)
/** 朝向层：只有散步/慢跑等方向性位移且非预烘焙帧才允许翻转；旧素材默认朝左，故右向时翻面。 */
const facing = computed<1 | -1>(() =>
  !preoriented.value && isLocomotionFrame.value && props.direction === 'right' ? -1 : 1,
)
/** 步态层：与步帧同步的轻微重心倾斜/压缩，不做垂直跳动。 */
const gaitPose = computed<CSSProperties>(() => {
  if (preoriented.value || props.reducedMotion || props.dragging || isSleeping.value) return { transform: 'none' }
  switch (displayKey.value) {
    case 'walk_a':
      return { transform: 'rotate(-1.1deg) scaleY(0.992)' }
    case 'walk_b':
      return { transform: 'rotate(1.1deg) scaleY(0.992)' }
    case 'walk_c':
      return { transform: 'rotate(-0.5deg) scaleY(0.996)' }
    case 'run':
      return { transform: 'rotate(-1.3deg) scaleY(0.988)' }
    default:
      return { transform: 'none' }
  }
})
/**
 * 原生巡逻帧视觉重心补偿：源帧 200px 宽映射到容器 100% 宽，translateX 百分比 = offset / 200 * 100%。
 * 只做纯水平静态对齐，不参与朝向翻转（与 CSS scaleX(-1) 完全隔离在独立层级）。
 */
const stageStyle = computed<CSSProperties>(() => {
  const offset = typeof props.anchorOffsetX === 'number' && Number.isFinite(props.anchorOffsetX)
    ? props.anchorOffsetX
    : 0
  if (!offset) return {}
  return { transform: `translateX(${(offset / 200) * 100}%)` }
})

// ---------------------------------------------------------------- 多速率呼吸 / 喘气恢复（分层枢轴）
const CALM_BREATH_ACTIONS = new Set<XiaoXiWardrobeLookupAction>([
  'idle',
  'greet',
  'doubt',
  'analyze',
  'point_tip',
  'hydrate',
])
const isPanting = computed<boolean>(() => {
  if (props.reducedMotion || props.dragging || isSleeping.value) return false
  return Boolean(props.panting) || displayKey.value === 'exhausted'
})
const pantRecovering = ref(false)
let pantRecoverTimer: number | undefined
const PANT_RECOVER_MS = 2200
function clearPantRecoverTimer(): void {
  if (pantRecoverTimer !== undefined && typeof window !== 'undefined') {
    window.clearTimeout(pantRecoverTimer)
  }
  pantRecoverTimer = undefined
}
watch(isPanting, (nowPant, wasPant) => {
  clearPantRecoverTimer()
  if (nowPant) {
    pantRecovering.value = false
    return
  }
  if (wasPant && !props.reducedMotion && typeof window !== 'undefined') {
    pantRecovering.value = true
    pantRecoverTimer = window.setTimeout(() => {
      pantRecoverTimer = undefined
      pantRecovering.value = false
    }, PANT_RECOVER_MS)
  } else {
    pantRecovering.value = false
  }
})

const isCalmBreathing = computed<boolean>(() => {
  if (preoriented.value || props.reducedMotion || props.dragging || isSleeping.value || isPanting.value || pantRecovering.value) return false
  if (isWaking.value) return false
  return Boolean(displayKey.value && CALM_BREATH_ACTIONS.has(displayKey.value))
})
const isBreathing = computed<boolean>(() => isCalmBreathing.value || isSleepBreathing.value)
const breathMode = computed<'calm' | 'sleep' | 'pant' | 'recover' | 'none'>(() => {
  if (isPanting.value) return 'pant'
  if (pantRecovering.value) return 'recover'
  if (isSleepBreathing.value) return 'sleep'
  if (isCalmBreathing.value) return 'calm'
  return 'none'
})

function onImageError(): void {
  const failedSrc = displaySrc.value
  if (!failedSrc) return
  if (!failedUrls.value.includes(failedSrc)) {
    failedUrls.value = [...failedUrls.value, failedSrc]
  }
}

onBeforeUnmount(() => {
  clearSleepTimers()
  clearPantRecoverTimer()
  stopWaveClock()
  preloadHandle?.dispose()
  preloadHandle = null
})
</script>

<template>
  <div
    class="xiaoxi-pet"
    :class="[
      `xiaoxi-skin--${skin}`,
      `xiaoxi-outfit--${outfitMeta.id}`,
      {
        'is-dragging': dragging,
        'is-reduced-motion': reducedMotion,
        'is-flipped': facing === -1,
        'is-landing': landing,
        'is-breathing': isBreathing,
        'is-breathing-sleep': isSleepBreathing,
        'is-panting': isPanting,
        'is-recovering': pantRecovering && !isPanting,
        'is-sleeping': isSleeping,
        'is-waking': isWaking && !reducedMotion,
      },
    ]"
    :style="rootStyle"
    :data-frame="displayKey ?? 'text'"
    :data-requested-frame="rawAction"
    :data-direction="direction"
    :data-facing="facing === -1 ? 'left' : 'right'"
    :data-preoriented="preoriented ? 'true' : 'false'"
    :data-baked-facing="bakedFacing ?? ''"
    :data-skin="skin"
    :data-outfit="outfitMeta.id"
    :data-wardrobe-outfit="outfitMeta.id"
    :data-outfit-label="outfitMeta.label"
    :data-accessories="accessories ? 'on' : 'off'"
    :data-render-mode="renderMode"
    :data-motion="shadowMotion"
    :data-altitude="altitude"
    :data-sleeping="isSleeping ? 'true' : 'false'"
    :data-sleep-stage="sleepStage"
    :data-waking="isWaking && !reducedMotion ? 'true' : 'false'"
    :data-blink="'unavailable'"
    :data-breath="breathMode"
    :data-panting="isPanting ? 'true' : 'false'"
    :data-wave-active="waveActive ? 'true' : 'false'"
    :data-wave-index="waveActive ? String(waveFrameIndex) : undefined"
  >
    <Transition name="xiaoxi-pet-bubble-fade">
      <div
        v-if="bubbleVisible && bubbleText"
        class="xiaoxi-pet-bubble"
        :class="[
          `xiaoxi-pet-bubble--${bubbleKind}`,
          `xiaoxi-pet-bubble--${bubblePlacement}`,
        ]"
        :data-kind="bubbleKind"
        :data-placement="bubblePlacement"
        role="status"
        aria-live="polite"
      >
        <span class="xiaoxi-pet-bubble__mark" aria-hidden="true">✦</span>
        <span class="xiaoxi-pet-bubble__text">{{ bubbleText }}</span>
      </div>
    </Transition>

    <!-- 外层 scale → 地面阴影 → 朝向层（仅 locomotion 翻面）→ 步态层 → 呼吸层 → 逐帧舞台。 -->
    <div class="xiaoxi-pet__scale" :style="scaleStyle">
      <!-- 柔和椭圆地面阴影：不随朝向翻转；walk/run 与 altitude 同步缩放变淡。 -->
      <span
        class="xiaoxi-pet__shadow"
        :data-motion="shadowMotion"
        :data-frame="displayKey ?? 'text'"
        :style="shadowStyle"
        aria-hidden="true"
      ></span>

      <div class="xiaoxi-pet__facing" :class="{ 'is-flipped': facing === -1 }">
        <div class="xiaoxi-pet__gait" :style="gaitPose">
          <div
            class="xiaoxi-pet__breath"
            :class="{
              'is-breathing': isBreathing,
              'is-breathing-sleep': isSleepBreathing,
              'is-panting': isPanting,
              'is-recovering': pantRecovering && !isPanting,
              'is-waking': isWaking && !reducedMotion,
            }"
          >
            <div class="xiaoxi-pet__stage" :data-anchor-offset-x="props.anchorOffsetX" :style="stageStyle">
              <img
                v-if="displaySrc"
                :key="displaySrc"
                class="xiaoxi-pet__frame"
                :src="displaySrc"
                :alt="altLabel"
                :data-frame="displayKey"
                :data-format="activeCandidate?.format"
                :data-outfit="activeCandidate?.outfit"
                draggable="false"
                decoding="async"
                @dragstart.prevent
                @error="onImageError"
              />
              <span v-else class="xiaoxi-pet__fallback" role="img" :aria-label="altLabel">小析</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 睡眠渐进 ZZZ 粒子：仅 sleeping 阶段出现，z → Zz → Zzz 错峰上升。 -->
    <div
      v-if="showZzz"
      class="xiaoxi-pet__zzz"
      data-testid="xiaoxi-sleep-zzz"
      aria-hidden="true"
    >
      <i class="xiaoxi-pet__zzz-glyph xiaoxi-pet__zzz-glyph--1">z</i>
      <i class="xiaoxi-pet__zzz-glyph xiaoxi-pet__zzz-glyph--2">Zz</i>
      <i class="xiaoxi-pet__zzz-glyph xiaoxi-pet__zzz-glyph--3">Zzz</i>
    </div>

    <!-- 喘气汗珠粒子：仅 panting/exhausted 态出现。 -->
    <div
      v-if="isPanting && !reducedMotion"
      class="xiaoxi-pet__pant"
      data-testid="xiaoxi-pet-pant"
      aria-hidden="true"
    >
      <i class="xiaoxi-pet__pant-drop xiaoxi-pet__pant-drop--1"></i>
      <i class="xiaoxi-pet__pant-drop xiaoxi-pet__pant-drop--2"></i>
    </div>

    <!-- 苏醒过渡：离开 sleep 帧后 520ms 内短暂显示。 -->
    <span
      v-if="isWaking && !reducedMotion"
      class="xiaoxi-pet__yawn"
      data-testid="xiaoxi-pet-yawn"
      aria-hidden="true"
    >哈啊～</span>
  </div>
</template>

<style scoped>
.xiaoxi-pet {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  line-height: 0;
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
}

.xiaoxi-pet__scale {
  position: absolute;
  inset: 0;
  z-index: 1;
  transform: scale(var(--xiaoxi-pet-scale, 1));
  transform-origin: 50% 100%;
}

.xiaoxi-pet__facing {
  position: absolute;
  inset: 0;
  z-index: 1;
  transform-origin: 50% 100%;
  /* 翻面与步帧同帧硬切：不做 scaleX 补间，避免转身帧横向挤扁再展开的鬼畜感。 */
  transition: none;
}

.xiaoxi-pet__facing.is-flipped {
  transform: scaleX(-1);
}

.xiaoxi-pet__gait {
  position: absolute;
  inset: 0;
  transform-origin: 50% 100%;
  transition: transform 130ms linear;
  will-change: transform;
}

.xiaoxi-pet__breath {
  position: absolute;
  inset: 0;
  transform-origin: 50% 100%;
}

.xiaoxi-pet__breath.is-breathing {
  animation: xiaoxi-pet-breathe 3.8s ease-in-out infinite;
}

.xiaoxi-pet__breath.is-waking {
  animation: xiaoxi-pet-wake 520ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.xiaoxi-pet__stage {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  transform-origin: 50% 100%;
}

.xiaoxi-pet.is-dragging:not(.is-reduced-motion) .xiaoxi-pet__gait {
  transform: translateY(-4px) rotate(-2deg);
}

.xiaoxi-pet.is-dragging:not(.is-reduced-motion) .xiaoxi-pet__facing.is-flipped .xiaoxi-pet__gait {
  transform: translateY(-4px) rotate(2deg);
}

.xiaoxi-pet.is-landing .xiaoxi-pet__breath {
  animation: xiaoxi-pet-land 420ms cubic-bezier(0.22, 1, 0.36, 1) 1;
}

@keyframes xiaoxi-pet-breathe {
  0%,
  100% {
    transform: scaleY(0.975) scaleX(1);
  }
  50% {
    transform: scaleY(1.02) scaleX(0.995);
  }
}

@keyframes xiaoxi-pet-wake {
  0% {
    transform: translateY(2px) scaleY(0.96) rotate(0deg);
    opacity: 0.85;
  }
  42% {
    transform: translateY(-3px) scaleY(1.03) rotate(-1.2deg);
    opacity: 1;
  }
  72% {
    transform: translateY(0) scaleY(1.006) rotate(0.6deg);
  }
  100% {
    transform: translateY(0) scaleY(1) rotate(0deg);
    opacity: 1;
  }
}

@keyframes xiaoxi-pet-land {
  0% {
    transform: translateY(1.5px);
  }
  55% {
    transform: translateY(-1.5px);
  }
  100% {
    transform: translateY(0);
  }
}

/* ZZZ 粒子 */
.xiaoxi-pet__zzz {
  position: absolute;
  left: 56%;
  top: 4%;
  z-index: 4;
  width: 40%;
  height: 42%;
  pointer-events: none;
}

.xiaoxi-pet__zzz-glyph {
  position: absolute;
  left: 0;
  bottom: 0;
  font-family: var(--font-family-base, 'PingFang SC', 'Microsoft YaHei', sans-serif);
  font-weight: 700;
  line-height: 1;
  color: var(--color-primary, #1d7059);
  text-shadow: 0 1px 0 var(--color-bg-surface, #fff);
  opacity: 0;
  transform-origin: 50% 100%;
  animation: xiaoxi-sleep-z 4.2s ease-out infinite;
  will-change: transform, opacity;
}

.xiaoxi-pet__zzz-glyph--1 {
  font-size: 10px;
  animation-delay: 0s;
}

.xiaoxi-pet__zzz-glyph--2 {
  font-size: 11px;
  animation-delay: 1.25s;
}

.xiaoxi-pet__zzz-glyph--3 {
  font-size: 12.5px;
  animation-delay: 2.5s;
}

@keyframes xiaoxi-sleep-z {
  0% {
    opacity: 0;
    transform: translate3d(0, 4px, 0) scale(0.7);
  }
  12% {
    opacity: 0.9;
  }
  35% {
    opacity: 0.85;
    transform: translate3d(5px, -8px, 0) scale(0.92);
  }
  55% {
    opacity: 0.72;
    transform: translate3d(-2px, -17px, 0) scale(1.02);
  }
  78% {
    opacity: 0.38;
    transform: translate3d(4px, -25px, 0) scale(1.12);
  }
  100% {
    opacity: 0;
    transform: translate3d(1px, -34px, 0) scale(1.22);
  }
}

.xiaoxi-pet__yawn {
  position: absolute;
  left: 62%;
  top: 2%;
  z-index: 5;
  font-size: 10px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  color: var(--color-primary, #1d7059);
  pointer-events: none;
  animation: xiaoxi-pet-yawn 520ms ease-out both;
}

@keyframes xiaoxi-pet-yawn {
  0% {
    opacity: 0;
    transform: translate3d(0, 4px, 0) scale(0.9);
  }
  30% {
    opacity: 0.95;
  }
  100% {
    opacity: 0;
    transform: translate3d(2px, -10px, 0) scale(1.04);
  }
}

/* 喘气汗珠 */
.xiaoxi-pet__pant {
  position: absolute;
  right: 12%;
  top: 18%;
  z-index: 4;
  width: 20%;
  height: 28%;
  pointer-events: none;
}

.xiaoxi-pet__pant-drop {
  position: absolute;
  width: 5px;
  height: 7px;
  border-radius: 50% 50% 50% 50% / 62% 62% 38% 38%;
  background: var(--color-primary, #1d7059);
  opacity: 0;
  animation: xiaoxi-pant-drop 1.25s ease-out infinite;
}

.xiaoxi-pet__pant-drop--1 {
  left: 10%;
  top: 20%;
}

.xiaoxi-pet__pant-drop--2 {
  left: 58%;
  top: 0;
  animation-delay: 0.55s;
}

@keyframes xiaoxi-pant-drop {
  0% {
    opacity: 0;
    transform: translate3d(0, 0, 0) scale(0.7);
  }
  20% {
    opacity: 0.85;
  }
  100% {
    opacity: 0;
    transform: translate3d(5px, 11px, 0) scale(1);
  }
}

/* 逐帧 PNG/WebP：320×320 统一透明画布，contain + bottom 对齐，脚底基线一致不跳动。 */
.xiaoxi-pet__frame {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  object-position: center bottom;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
  image-rendering: auto;
  filter: drop-shadow(0 0 1px rgba(10, 58, 48, 0.16));
  transition: none !important;
  animation: none !important;
}

/* 深色模式：仅极克制的轻柔轮廓对比，不加霓虹发光。 */
:global(html.dark) .xiaoxi-pet__frame,
:global([data-theme='dark']) .xiaoxi-pet__frame {
  filter: drop-shadow(0 0 1.2px rgba(214, 240, 232, 0.2));
}

.xiaoxi-pet__fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44%;
  height: 44%;
  margin-bottom: 8%;
  padding: 0 8px;
  border-radius: 999px;
  background: var(--color-primary-soft, rgba(29, 112, 89, 0.12));
  color: var(--color-primary, #1d7059);
  font-size: var(--text-xs, 12px);
  font-weight: 600;
  line-height: 1.4;
  white-space: nowrap;
}

/* 柔和椭圆地面阴影：由帧元数据控制随 locomotion / altitude 缩放与变淡。 */
.xiaoxi-pet__shadow {
  position: absolute;
  left: 50%;
  bottom: 2.2%;
  z-index: 0;
  width: 50%;
  height: 8.5%;
  border-radius: 50%;
  background: radial-gradient(
    ellipse at center,
    rgba(16, 48, 42, 0.3) 0%,
    rgba(16, 48, 42, 0.13) 48%,
    rgba(16, 48, 42, 0) 74%
  );
  filter: blur(1px);
  transform: translateX(-50%) scaleX(var(--xiaoxi-shadow-scale, 1)) scaleY(calc(1 - var(--xiaoxi-shadow-lift, 0) * 0.18));
  opacity: var(--xiaoxi-shadow-opacity, 0.9);
  transform-origin: center bottom;
  transition:
    transform 140ms ease,
    opacity 140ms ease;
  pointer-events: none;
}

.xiaoxi-pet[data-motion='walk'] .xiaoxi-pet__shadow,
.xiaoxi-pet[data-motion='run'] .xiaoxi-pet__shadow {
  transition: none;
}

.xiaoxi-pet__shadow[data-motion='walk'] {
  /* 与 4 帧 × 220ms 步态周期同步：每 440ms 一次落脚阴影脉动。 */
  animation: xiaoxi-shadow-step 0.44s ease-in-out infinite;
}

.xiaoxi-pet__shadow[data-motion='run'] {
  animation: xiaoxi-shadow-step 0.28s ease-in-out infinite;
}

.xiaoxi-pet.is-breathing .xiaoxi-pet__shadow,
.xiaoxi-pet.is-sleeping .xiaoxi-pet__shadow {
  animation: xiaoxi-shadow-breathe 3.8s ease-in-out infinite;
}

@keyframes xiaoxi-shadow-step {
  0%,
  100% {
    transform: translateX(-50%) scaleX(calc(var(--xiaoxi-shadow-scale, 1) * 0.95));
    opacity: calc(var(--xiaoxi-shadow-opacity, 0.9) * 0.82);
  }
  50% {
    transform: translateX(-50%) scaleX(calc(var(--xiaoxi-shadow-scale, 1) * 1.06));
    opacity: var(--xiaoxi-shadow-opacity, 0.9);
  }
}

@keyframes xiaoxi-shadow-breathe {
  0%,
  100% {
    transform: translateX(-50%) scaleX(calc(var(--xiaoxi-shadow-scale, 1) * 0.94));
    opacity: calc(var(--xiaoxi-shadow-opacity, 0.9) * 0.8);
  }
  50% {
    transform: translateX(-50%) scaleX(calc(var(--xiaoxi-shadow-scale, 1) * 1.04));
    opacity: var(--xiaoxi-shadow-opacity, 0.9);
  }
}

.xiaoxi-pet-bubble {
  position: absolute;
  left: 50%;
  bottom: calc(100% + 6px);
  z-index: 45;
  display: flex;
  align-items: flex-start;
  gap: 6px;
  width: max-content;
  max-width: min(220px, calc(100vw - 24px));
  padding: 8px 11px;
  box-sizing: border-box;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-lg);
  background: var(--color-bg-surface);
  box-shadow: var(--shadow-popover);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: 1.55;
  text-align: left;
  white-space: normal;
  overflow-wrap: anywhere;
  transform: translateX(-50%);
  pointer-events: none;
}

.xiaoxi-pet-bubble--below {
  top: calc(100% + 6px);
  bottom: auto;
}

.xiaoxi-pet-bubble__mark {
  flex: none;
  color: var(--color-primary);
  font-size: var(--text-xs);
  line-height: 1.55;
}

.xiaoxi-pet-bubble__text {
  min-width: 0;
}

.xiaoxi-pet-bubble--care {
  border-color: var(--color-primary-border);
  background: var(--color-bg-surface);
}

.xiaoxi-pet-bubble--alarm {
  border-color: var(--color-primary);
}

.xiaoxi-pet-bubble-fade-enter-active,
.xiaoxi-pet-bubble-fade-leave-active {
  transition:
    opacity 160ms ease,
    transform 160ms ease;
}

.xiaoxi-pet-bubble-fade-enter-from,
.xiaoxi-pet-bubble-fade-leave-to {
  opacity: 0;
  transform: translate(-50%, 4px);
}

.xiaoxi-pet.is-reduced-motion .xiaoxi-pet__facing,
.xiaoxi-pet.is-reduced-motion .xiaoxi-pet__gait,
.xiaoxi-pet.is-reduced-motion .xiaoxi-pet__shadow {
  transition: none;
}

.xiaoxi-pet.is-reduced-motion .xiaoxi-pet__breath,
.xiaoxi-pet.is-reduced-motion .xiaoxi-pet__zzz-glyph,
.xiaoxi-pet.is-reduced-motion .xiaoxi-pet__yawn,
.xiaoxi-pet.is-reduced-motion .xiaoxi-pet__pant-drop,
.xiaoxi-pet.is-reduced-motion .xiaoxi-pet__shadow {
  animation: none !important;
}

.xiaoxi-pet.is-reduced-motion.is-dragging .xiaoxi-pet__gait,
.xiaoxi-pet.is-reduced-motion.is-dragging .xiaoxi-pet__facing.is-flipped .xiaoxi-pet__gait {
  transform: none;
}

@media (prefers-reduced-motion: reduce) {
  .xiaoxi-pet__facing,
  .xiaoxi-pet__gait,
  .xiaoxi-pet__shadow,
  .xiaoxi-pet__breath,
  .xiaoxi-pet__zzz-glyph,
  .xiaoxi-pet__yawn,
  .xiaoxi-pet__pant-drop,
  .xiaoxi-pet-bubble-fade-enter-active,
  .xiaoxi-pet-bubble-fade-leave-active {
    transition: none;
    animation: none;
  }
}
</style>
