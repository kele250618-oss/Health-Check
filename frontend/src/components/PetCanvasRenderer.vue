<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { XiaoXiPetApi } from '@/composables/useXiaoXiPet'
import { PetAnimationFSM, type PetStateId, type PetTimelineConfig } from '@/pet/PetAnimationFSM'
import timeline from '@/pet/pet_timeline_v5.json'
import { PetRenderer, type BlanketRenderState } from '@/pet/renderer'
import { PET_ANIMATION_STATES, type PetAnimationStateId } from '@/pet/animationConfig'
import { computeBlanketScene, computePoseMotion, easeInOutQuad, lerp } from '@/pet/renderMath'
import type { PetStatePayload, PetStateView } from '@/pet/petStateSync'
import type { PetEngineEventType } from '@/pet/engine'
import {
  XIAO_XI_WARDROBE_OUTFIT_LIST,
  normalizeXiaoXiWardrobeOutfit,
  preloadXiaoXiWardrobeOutfitAtlas,
  xiaoXiWardrobeOutfitAtlasCandidates,
} from '@/config/xiaoxiWardrobe'

const props = defineProps<{ pet: XiaoXiPetApi; drawerOpen: boolean; debug: boolean }>()
const emit = defineEmits<{
  ready: [ok: boolean]
  action: [event: { type: PetEngineEventType; payload?: Record<string, unknown> }]
}>()
const canvas = ref<HTMLCanvasElement | null>(null)
const config = timeline as PetTimelineConfig
const pet = props.pet
const labels = {
  greet_chat: '问候', think_analyze: '分析', emotions_happy: '开心',
  emotions_negative: '惊讶', exhausted_hydrate: '休息补水',
}
const motionKeys = {
  greet_chat: 'happy', think_analyze: 'thinking', emotions_happy: 'happy',
  emotions_negative: 'idle', exhausted_hydrate: 'idle',
} as const
function motionKey(state: PetStateId): PetAnimationStateId {
  return state in motionKeys ? motionKeys[state as keyof typeof motionKeys] : state as PetAnimationStateId
}

let renderer: PetRenderer | undefined
let viewport = { width: 1, height: 1 }
let ground = 0
function createFsm(options?: { initialX?: number; initialY?: number; groundY?: number; boundsWidth?: number }) {
  const next = new PetAnimationFSM(config, options)
  // 位移、朝向、边界转向全部由 WalkController 唯一驱动；FSM 只保留动画时钟与帧索引。
  next.externalDriver = true
  return next
}
let fsm = createFsm()
let snap = fsm.getSnapshot()
let blanket: BlanketRenderState = { x: 0, y: 0, mode: 'ground', visible: true, alpha: 1, coverProgress: 0 }
let raf = 0, frames = 0, fps = 0, sample = 0, previous = 0
let touched = false, restored = false, pendingGrab = false, dragging = false, hidden = false
let seekX = 0
const sleepPhase = (s: PetStateId) => timeline.interactions.sleep_with_blanket.includes(s) || s === 'wake_up'
const fallPhase = (s: PetStateId) => timeline.interactions.drag_and_drop.includes(s)
const busy = () => sleepPhase(snap.state) || fallPhase(snap.state)
const progress = () => Math.min(1, snap.stateElapsedMs / (config.states[snap.state].durationMs ?? Infinity))
const ONE_SHOT_AMBIENT = new Set<PetStateId>(['greet_chat', 'emotions_happy', 'emotions_negative', 'exhausted_hydrate'])
/** 已播过的一次性环境动作锁存：触发条件不变时不重播（修复“反复触发同一个动作”）。 */
let ambientLatch: PetStateId | null = null
const pose = () => {
  // 行为大脑自动动作：空闲态优先展示行为帧（动作结束后由 pet.behaviorPose 清空，回归时间线 idle）。
  const behavior = pet.behaviorPose.value
  if (behavior && snap.state === 'idle' && !busy() && !pet.hovering.value && !pet.dragging.value) return behavior
  if (snap.state === 'walk' && !pet.reducedMotion.value) {
    // 散步帧直接消费 WalkCycle 的同朝向帧索引，与 DOM 精灵同一套相位；不让 FSM 自己的 fps 另起一套时钟。
    const walkFrames = config.states.walk.frames
    const index = Math.max(0, pet.walkFrameIndex.value) % Math.max(1, walkFrames.length)
    return walkFrames[index] ?? walkFrames[0] ?? 'walk_1'
  }
  return config.states[snap.state].frames[pet.reducedMotion.value ? 0 : snap.frameIndex]
}
// 朝向唯一来源是 pet.direction（WalkController 在 turn 缓冲结束后才翻面），不读取 FSM 自己比较边界得到的 facing。
const facing = () => pet.direction.value < 0 ? 'left' : 'right'
const signal = (type: PetEngineEventType) => emit('action', { type, payload: { x: Math.round(snap.x), y: Math.round(snap.y) } })

// 使用命中层的逻辑坐标。动画循环内不测量 DOM，也不回写 Vue 坐标。
function anchor() {
  const { x, y } = pet.visualPosition.value
  const { width, height } = pet.size.value
  return { x: (pet.canvasMotion.patrolX ?? x) + width / 2, y: Math.min(ground, y + height) }
}
function groundBlanket() {
  const scene = computeBlanketScene(anchor(), viewport, { groundOffset: viewport.height - ground })
  return { ...scene.blanketHome, visible: false, mode: 'ground' as const, coverProgress: 0, alpha: 1 }
}
function resize() {
  viewport = { width: window.innerWidth, height: window.innerHeight }
  ground = Math.max(0, viewport.height - (pet.patrolMode.value ? 8 : 12))
  renderer?.resize(viewport.width, viewport.height, window.devicePixelRatio)
  fsm.resize(viewport.width, ground, pet.size.value.width / 2)
  snap = fsm.getSnapshot()
  blanket.x = Math.min(viewport.width, blanket.x)
  blanket.y = ground
}
function resetPosition(notify = true) {
  const a = anchor()
  fsm = createFsm({ initialX: a.x, initialY: a.y, groundY: ground, boundsWidth: viewport.width })
  fsm.resize(viewport.width, ground, pet.size.value.width / 2)
  fsm.follow(a.x, a.y, pet.direction.value < 0 ? -1 : 1, 0)
  snap = fsm.getSnapshot()
  pendingGrab = dragging = restored = false
  ambientLatch = null
  blanket = groundBlanket()
  if (notify) { touched = true; signal('reset') }
}
function startSleepChain() {
  if (busy()) return false
  touched = true
  ambientLatch = null
  fsm.requestState('idle')
  blanket = { ...groundBlanket(), visible: true }
  const a = anchor()
  const dx = blanket.x - a.x
  seekX = pet.reducedMotion.value ? a.x : a.x + Math.sign(dx) * Math.min(72, Math.abs(dx))
  const ok = fsm.triggerSleepWithBlanket(seekX)
  snap = fsm.getSnapshot()
  return ok
}
function wakeUp() {
  if (!sleepPhase(snap.state) || snap.state === 'wake_up') return false
  touched = true
  const ok = fsm.requestState('wake_up')
  snap = fsm.getSnapshot()
  return ok
}
function triggerFall() {
  if (fallPhase(snap.state)) return false
  touched = true
  blanket = groundBlanket()
  fsm.startDrag(anchor().x, Math.max(0, ground - 190))
  fsm.releaseDrag()
  snap = fsm.getSnapshot()
  signal('debugFall')
  return true
}
function grabFromExternal() {
  if (dragging) return
  touched = dragging = true
  ambientLatch = null
  if (snap.state === 'falling' || snap.state === 'impact_fall') { pendingGrab = true; return }
  const a = anchor()
  fsm.startDrag(a.x, a.y)
  snap = fsm.getSnapshot()
  blanket = groundBlanket()
  signal('dragStart')
}
function releaseFromExternal() {
  dragging = false
  if (snap.state !== 'grabbed') return
  // 松手瞬间的悬空位置由 grabbed 期间逐帧跟随命中层的 snap 持有；不能再读 anchor()——
  // canvasMotion 生效时命中层在 pointerup 会立即回到底部停靠位，若在此时 follow(anchor)
  // 会把下落起点错误压到地面，导致 falling/impact/recover 整条链路被跳过。
  fsm.releaseDrag()
  snap = fsm.getSnapshot()
  signal('dragEnd')
}
function restoreSnapshot(view: PetStateView) {
  if (!view.persisted || touched || busy() || !renderer) return
  restored = true
  blanket = { ...groundBlanket(), x: Math.max(0, Math.min(viewport.width, view.blanket.x)) }
  if (view.sleeping && pet.activityMode.value !== 'leisure') {
    fsm.requestState('idle')
    fsm.requestState('sleeping_loop')
    snap = fsm.getSnapshot()
    pet.setActivityMode('rest', { silent: true })
  }
}
function getSyncPayload(): PetStatePayload {
  const limit = (v: number, max: number) => Math.max(0, Math.min(4096, max, Math.round(v)))
  return {
    x: limit(snap.x, viewport.width), y: limit(snap.y, viewport.height), state: snap.state,
    facing: facing(), sleeping: snap.state === 'sleeping_loop', scale: Math.min(2, pet.scale.value),
    viewportWidth: Math.max(1, Math.min(8192, viewport.width)), viewportHeight: Math.max(1, Math.min(8192, viewport.height)),
    blanket: { x: limit(blanket.x, viewport.width), y: limit(blanket.y, viewport.height), visible: blanket.visible, unlocked: true },
  }
}
function getSnapshot() {
  const state = snap.state
  const metrics = renderer?.canvasMetrics
  return {
    ...getSyncPayload(), state, fps, vx: Math.round(snap.vx), vy: Math.round(snap.vy), groundY: ground,
    stateLabel: state in labels ? labels[state as keyof typeof labels] : PET_ANIMATION_STATES[motionKey(state)].label,
    elapsedMs: snap.stateElapsedMs, progress: progress(), pose: pose(), blanket: { ...blanket },
    dpr: metrics?.dpr, canvasWidth: metrics?.width, canvasHeight: metrics?.height, atlasReady: renderer?.hasAtlas,
    blink: renderer?.currentBlinkAmount ?? 0, blinkTotal: renderer?.blinkTotal ?? 0,
    supported: !!renderer, running: !!raf, externalDragging: dragging, restored, hidden, pendingGrab,
    reducedMotion: pet.reducedMotion.value, chain: sleepPhase(state) ? 'sleep_with_blanket' : fallPhase(state) ? 'drag_and_drop' : 'ambient',
  }
}
function ambient(): PetStateId {
  if (pet.reducedMotion.value) return 'idle'
  const state = pet.state.value
  if (state === 'thinking') return 'think_analyze'
  if (state === 'happy' || state === 'react') return 'emotions_happy'
  if (pet.hovering.value) return 'greet_chat'
  if (pet.activityMode.value === 'leisure') return 'exhausted_hydrate'
  // 边界转向驻留期间回 idle 缓冲；WalkController 翻面完成后再进入 walk，避免视觉上贴边抽动。
  if (state === 'walk') return pet.turnPause.value ? 'idle' : 'walk'
  return 'idle'
}

function advance(dt: number) {
  const before = snap.state
  const a = anchor()
  if (!busy()) {
    const desired = ambient()
    // 触发条件变化 → 解除“已播过”锁存，允许下一次同动作再次播放；
    // 触发条件保持（持续悬停 / 休闲 / 开心状态）时，One-shot 播完只回归 idle，避免反复重播同一动作。
    if (desired !== ambientLatch) ambientLatch = null
    if (desired !== before) {
      if (!(ambientLatch === desired && snap.state === 'idle' && ONE_SHOT_AMBIENT.has(desired))) {
        fsm.requestState('idle')
        fsm.requestState(desired)
      }
    }
  }
  snap = fsm.update(dt)
  if (snap.state === 'grabbed' || !busy()) {
    // 巡逻轨道和拖动由唯一一层命中区控制，避免两次积分。
    fsm.follow(a.x, a.y, pet.direction.value < 0 ? -1 : 1, dt)
  } else if (snap.state === 'grab_blanket') {
    const t = easeInOutQuad(progress())
    fsm.follow(lerp(seekX, a.x, t), a.y, seekX < a.x ? 1 : -1, dt)
    blanket = { ...blanket, x: lerp(seekX, a.x, t), y: a.y, mode: 'carry' }
  } else if (sleepPhase(snap.state) && snap.state !== 'seek_blanket') {
    fsm.follow(a.x, a.y, snap.facing, dt)
    const waking = snap.state === 'wake_up'
    const asleep = snap.state === 'sleeping_loop'
    blanket = { x: a.x, y: a.y, mode: waking ? 'throw' : asleep ? 'sleep' : 'cover', visible: true,
      coverProgress: asleep ? 1 : easeInOutQuad(waking ? 1 - progress() : progress()), alpha: 1 }
  }
  snap = fsm.getSnapshot()
  // 一次性环境动作自然播完回归 idle：锁存该动作，触发条件未变化前不再自动重播。
  if (before !== snap.state && snap.state === 'idle' && ONE_SHOT_AMBIENT.has(before)) ambientLatch = before
  if (!dragging && (busy() || fallPhase(before) || sleepPhase(before))) {
    const { width, height } = pet.size.value
    pet.canvasMotion.align(snap.x - width / 2, snap.y - height)
  }
  if (before === snap.state) return
  if (snap.state === 'sleeping_loop') signal('sleepComplete')
  if (before === 'wake_up') { blanket = groundBlanket(); signal('wakeComplete') }
  if (before === 'recover') signal('fallRecovered')
  if (snap.state === 'recover' && pendingGrab) {
    // 只有进入 recover 时用户仍按住拖拽（dragging === true）才把排队抓取衔接为 grabbed；
    // 若期间已提前松手，仅清空 pendingGrab，绝不调用 grabFromExternal()/releaseFromExternal()，
    // 避免误发 dragStart/dragEnd（以及后端 drag_drop 亲密度上报）。
    pendingGrab = false
    if (dragging) {
      dragging = false
      grabFromExternal()
    }
  }
}

function tick(ts: number) {
  if (!renderer) return
  raf = requestAnimationFrame(tick)
  // 后台标签页：显式暂停推进与绘制；visibilitychange 时 resetClock，回前台不跳帧。
  if (typeof document !== 'undefined' && document.hidden) {
    previous = 0
    return
  }
  const dt = previous ? Math.min(config.renderer.maxDeltaTimeMs, Math.max(0, ts - previous)) : 0
  previous = ts
  if (!sample) sample = ts
  if (ts - sample >= 500) {
    fps = Math.round(frames * 10000 / (ts - sample)) / 10
    frames = 0
    sample = ts
  }
  frames++
  const hide = props.drawerOpen || pet.hidden.value || pet.edgeTab.value
  if (hidden && hide) return
  hidden = hide
  if (!hidden) advance(dt)
  const state = motionKey(snap.state)
  const reducedMotion = pet.reducedMotion.value
  const elapsedMs = snap.stateElapsedMs
  const p = progress()
  const motion = computePoseMotion({ state, elapsedMs, progress: p, verticalSpeed: snap.vy, reducedMotion })
  renderer.render({
    nowMs: ts, state, pose: pose(), poseIndex: snap.frameIndex, motion, elapsedMs, progress: p,
    x: snap.x, y: snap.y, facing: facing(), scale: pet.scale.value, groundY: ground,
    blanket, hidden, reducedMotion, debug: props.debug,
    effect: { dustProgress: state === 'impact_fall' ? p : null, zzz: state === 'sleeping_loop' && !reducedMotion },
  })
}

function resetClock() { previous = frames = sample = 0 }

let atlasPreloads: ReturnType<typeof preloadXiaoXiWardrobeOutfitAtlas>[] = []
let atlasRequest = 0
/** 切换穿搭只替换图集纹理源：不重置当前 FSM 状态、帧进度、位置与缩放，加载完成前保留旧图集。 */
async function applyOutfitAtlas(fallbackToDefault = false): Promise<void> {
  if (!renderer) return
  const request = ++atlasRequest
  for (const url of xiaoXiWardrobeOutfitAtlasCandidates(pet.outfit.value)) {
    const loaded = await renderer.loadAtlas(url)
    if (!renderer || request !== atlasRequest) return
    if (loaded) return
  }
  // 首屏非运动装图集全部候选（webp/png）加载失败时，回退默认 /pet/v4/spritesheet_all.png。
  if (fallbackToDefault && renderer && request === atlasRequest) {
    await renderer.loadAtlas()
  }
}
watch(pet.outfit, () => { void applyOutfitAtlas() })
watch([pet.scale, pet.patrolMode], () => { if (renderer) resize() })
watch(pet.walking, () => { pet.canvasMotion.patrolX = undefined })
// pat / hover 的互动眨眼信号 → 立即触发一次 Canvas 眼睑动画；自然眨眼由 PetRenderer 按 nowMs 自主调度。
watch(() => pet.blinkSignal.value, () => {
  if (!renderer || pet.reducedMotion.value) return
  renderer.requestBlink()
})
watch([pet.dragging, pet.edgeTab], ([active, edge]) => {
  if (!renderer) return
  if (edge) {
    // 进入收回/侧边标签态：若内部仍在拖拽（含 falling/impact 中排队抓取），安全取消拖拽/跌落状态，
    // 不触发 falling/dragEnd 与任何交互上报；回到页面后由新的操作重新开始。
    const wasDragging = dragging
    dragging = false
    pendingGrab = false
    if (wasDragging || snap.state === 'grabbed' || fallPhase(snap.state)) resetPosition(false)
    return
  }
  // 仅在内部确实处于拖拽态时才响应松手，避免从 edgeTab=true 恢复为 false 时误调用 releaseFromExternal()。
  if (active) {
    if (!dragging) grabFromExternal()
  } else if (dragging) {
    releaseFromExternal()
  }
}, { flush: 'sync' })
onMounted(() => {
  if (!canvas.value || typeof CanvasRenderingContext2D === 'undefined') return emit('ready', false)
  renderer = new PetRenderer(canvas.value)
  if (!renderer.isSupported) { renderer = undefined; return emit('ready', false) }
  resize()
  pet.canvasMotion.enabled = true
  resetPosition(false)
  // 预加载 4 套 v6 图集（webp 优先、失败回退 png）；默认运动装沿用既有 v4 图集，保持离线降级路径。
  atlasPreloads = XIAO_XI_WARDROBE_OUTFIT_LIST.map((outfit) => preloadXiaoXiWardrobeOutfitAtlas(outfit.id))
  const initialOutfit = normalizeXiaoXiWardrobeOutfit(pet.outfit.value)
  void (async () => {
    const currentRenderer = renderer
    if (!currentRenderer) return
    if (initialOutfit === 'sport') {
      // 运动装沿用默认 /pet/v4/spritesheet_all.png（既有离线降级路径）
      await currentRenderer.loadAtlas()
      return
    }
    // 非运动装：直接按目标穿搭图集候选加载；全部失败才回退默认图集，避免先加载默认再加载目标造成
    // 首屏重复加载与两次 buildPoseCache。
    await applyOutfitAtlas(true)
  })()
  window.addEventListener('resize', resize)
  document.addEventListener('visibilitychange', resetClock)
  raf = requestAnimationFrame(tick)
  emit('ready', true)
})
onBeforeUnmount(() => {
  pet.canvasMotion.enabled = false
  pet.canvasMotion.patrolX = undefined
  atlasRequest += 1
  for (const handle of atlasPreloads) handle.dispose()
  atlasPreloads = []
  cancelAnimationFrame(raf)
  window.removeEventListener('resize', resize)
  document.removeEventListener('visibilitychange', resetClock)
  renderer?.destroy()
  renderer = undefined
})
defineExpose({ startSleepChain, wakeUp, triggerFall, resetPosition, restoreSnapshot, getSnapshot, getSyncPayload,
  grabFromExternal, releaseFromExternal, get isBusy() { return busy() }, get fsm() { return { pendingGrab } } })
</script>

<template>
  <canvas ref="canvas" class="xiaoxi-living__canvas" data-testid="xiaoxi-pet-canvas" aria-hidden="true" />
</template>
