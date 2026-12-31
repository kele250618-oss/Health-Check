<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { XiaoXiPetApi } from '@/composables/useXiaoXiPet'
import { PetAnimationFSM, clampPetDeltaMs, type PetStateId, type PetTimelineConfig } from '@/pet/PetAnimationFSM'
import timeline from '@/pet/pet_timeline_v5.json'
import { PET_VISUAL_SIZE, PetRenderer, type BlanketRenderState } from '@/pet/renderer'
import { PET_ANIMATION_STATES, type PetAnimationStateId } from '@/pet/animationConfig'
import { computeBlanketScene, computePatrolPoseMotion, computePoseMotion, easeInOutQuad, lerp, type PetPoseMotion } from '@/pet/renderMath'
import type { PetStatePayload, PetStateView } from '@/pet/petStateSync'
import type { PetEngineEventType } from '@/pet/engine'
import {
  XIAO_XI_WAVE_FRAME_COUNT,
  XIAO_XI_WAVE_FRAME_MS,
  normalizeXiaoXiWardrobeOutfit,
  xiaoXiWardrobeOutfitAtlasCandidates,
  xiaoXiWardrobeWaveStripCandidates,
  xiaoXiWavePose,
} from '@/config/xiaoxiWardrobe'
import {
  isXiaoXiPatrolBumpTurnFrameKey,
  isXiaoXiPatrolWalkFrameKey,
  resolveXiaoXiPatrolDraw,
  xiaoXiPatrolAnchorOffsetX,
  xiaoXiPatrolBakedFacing,
  xiaoXiPatrolOutfitSupportsPack,
  xiaoXiPatrolSheetCandidates,
  xiaoXiPatrolStateFrameKeys,
} from '@/config/xiaoxiPatrol'

const props = withDefaults(defineProps<{
  pet: XiaoXiPetApi
  drawerOpen: boolean
  debug: boolean
  /**
   * 是否绘制可见画面。小析网页端由 XiaoXiRigCanvas 承担可见渲染，
   * 本组件仅作为隐藏的状态机/同步引擎挂载；传 false 时只推进 FSM、不执行整屏 Canvas 绘制
   * （避免每帧重复渲染隐藏画布与睡眠被子/Zzz 特效造成掉帧）。
   */
  renderVisual?: boolean
}>(), { renderVisual: true })
const emit = defineEmits<{
  ready: [ok: boolean]
  /** Canvas 能力与会话就绪；随后图集加载完成并画出首帧才发出 visual-ready，用于切换隐藏 DOM 精灵。 */
  'visual-ready': [ok: boolean]
  action: [event: { type: PetEngineEventType; payload?: Record<string, unknown> }]
}>()
const canvas = ref<HTMLCanvasElement | null>(null)
const config = timeline as PetTimelineConfig
const pet = props.pet
const labels = {
  greet_chat: '问候', think_analyze: '分析', emotions_happy: '开心',
  emotions_negative: '惊讶', exhausted_hydrate: '休息补水', lifted: '拎起',
}
const motionKeys = {
  greet_chat: 'happy', think_analyze: 'thinking', emotions_happy: 'happy',
  emotions_negative: 'idle', exhausted_hydrate: 'idle', lifted: 'idle',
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
/** 最近一次实际送入 Canvas 的微物理姿态与重心补偿（供调试快照/实机采样）。 */
let lastMotion: PetPoseMotion = { scaleX: 1, scaleY: 1, rotation: 0, offsetX: 0, offsetY: 0, shadowScale: 1, shadowOpacity: 0.85 }
let lastAnchorOffsetX = 0
/** 最近一帧实际送入 Canvas 的原生巡逻绘制快照；与 lastMotion/lastAnchorOffsetX 同帧，避免调试采样把
 *  useMascotPet 已更新的下一帧 row 与上一帧已绘 motion 混配（一帧错位会被误读成微弹性/朝向异常）。 */
let lastPatrolPose = ''
let lastPatrolKey = ''
let lastPatrolMirror = false
let lastPatrolStageProgress = 0
/** 开发调试输出节流：状态/朝向/帧索引/x 变化后最多每 250ms 打印一次，避免逐帧刷屏。 */
let patrolDebugLogAt = 0
let patrolDebugLogKey = ''
/** 最近一帧巡逻状态与帧键区间是否匹配（WALK_* 只能画 walk_*；BUMP_TURN_* 只能画 bump/turn）。 */
let lastPatrolFrameGuardOk = true
/** 画布已因暂停/隐藏/后台而清空；恢复时先重绘，避免残留上一帧（重影）。 */
let canvasPaused = false
let touched = false, restored = false, pendingGrab = false, dragging = false, hidden = false
/** 拎起悬空（新 lifted 状态）是否由外层指针层驱动：与旧 grabbed 自由悬浮路径分开，保留旧测试语义。 */
let liftActive = false
/** 切换穿搭后等待新图集加载完成；期间清空画布并暂停绘制，绝不沿用旧穿搭图集画出串色帧。 */
let atlasSwitching = false
/** 图集就绪前不启动 Canvas 帧循环，避免首屏绘制程序化绿色占位球；由 DOM 精灵无缝兜底。 */
let disposed = false
let loopStarted = false
let visualNotified = false
/** 收起期间收到过真实的 active 变化：展开时仅对此类变化衔接抓取，避免仅因 edgeTab 展开而重新抓起。 */
let activeChangedWhileEdged = false
let seekX = 0
const sleepPhase = (s: PetStateId) => timeline.interactions.sleep_with_blanket.includes(s) || s === 'wake_up'
const fallPhase = (s: PetStateId) => timeline.interactions.drag_and_drop.includes(s)
const busy = () => sleepPhase(snap.state) || fallPhase(snap.state)
const progress = () => Math.min(1, snap.stateElapsedMs / (config.states[snap.state].durationMs ?? Infinity))
const ONE_SHOT_AMBIENT = new Set<PetStateId>(['greet_chat', 'emotions_happy', 'emotions_negative', 'exhausted_hydrate'])
/** 已播过的一次性环境动作锁存：触发条件不变时不重播（修复“反复触发同一个动作”）。 */
let ambientLatch: PetStateId | null = null
function patrolActive(): boolean {
  if (pet.state.value !== 'walk' || busy()) return false
  if (pet.dragging.value || pet.hovering.value || (pet.sprintMode?.value && !pet.turnPause.value)) return false
  const patrol = pet.patrolState?.value
  return patrol === 'walk' || patrol === 'turn'
}
function patrolDraw() {
  return resolveXiaoXiPatrolDraw(pet.walkFrameKey.value, !!renderer?.hasPatrol && xiaoXiPatrolOutfitSupportsPack(pet.outfit.value),
    facing(), pet.walkFrameIndex.value)
}
const basePose = (): string => {
  // 运动装独立巡逻帧（walk_r/l、bump、turn）与其余穿搭回退（walk_1/walk_2 + 转身镜像 / idle）统一在这里解析。
  if (patrolActive()) return patrolDraw().pose
  // 行为大脑自动动作：空闲态优先展示行为帧（动作结束后由 pet.behaviorPose 清空，回归时间线 idle）。
  const behavior = pet.behaviorPose.value
  if (behavior && snap.state === 'idle' && !busy() && !pet.hovering.value && !pet.dragging.value) return behavior
  if (snap.state === 'walk') {
    const walkFrames = config.states.walk.frames
    const index = Math.max(0, pet.walkFrameIndex.value) % Math.max(1, walkFrames.length)
    return walkFrames[index] ?? walkFrames[0] ?? 'walk_1'
  }
  return config.states[snap.state].frames[pet.reducedMotion.value ? 0 : snap.frameIndex]
}
// 8 帧「招手」：悬停问候、开心反馈、自动 greet 行为与右键帧预设「招手」共用同一套 140ms 帧时钟。
// 触发 key 变化（进入/退出问候）时从第 1 帧重新开始，不在每帧重置；reducedMotion 或条图未就绪时回退旧图集姿态。
let waveStartKey: string | null = null
let waveStartMs = 0
let lastNowMs = 0
function waveTriggerKey(base: string): string | null {
  if (pet.reducedMotion.value) return null
  if (pet.framePreset?.value === 'wave') return 'preset:wave'
  if (!renderer || typeof renderer.hasWave !== 'boolean' || !renderer.hasWave) return null
  if (snap.state === 'greet_chat' || snap.state === 'emotions_happy') return `state:${snap.state}`
  if (snap.state === 'idle' && (base === 'greet' || base === 'happy_wave' || base === 'greet_talk')) {
    return `pose:${base}`
  }
  return null
}
const pose = (nowMs = lastNowMs): string => {
  const base = basePose()
  const key = waveTriggerKey(base)
  if (!key) {
    waveStartKey = null
    waveStartMs = 0
    return base
  }
  const now = Number.isFinite(nowMs) ? nowMs : 0
  if (waveStartKey !== key) {
    waveStartKey = key
    waveStartMs = now
  }
  const index = Math.floor(Math.max(0, now - waveStartMs) / XIAO_XI_WAVE_FRAME_MS) % XIAO_XI_WAVE_FRAME_COUNT
  return xiaoXiWavePose(index)
}
// 朝向唯一来源是 pet.direction（WalkController 在 turn 缓冲结束后才翻面），不读取 FSM 自己比较边界得到的 facing。
// 注意：巡逻原生帧（含 turn_l/turn_r/bump_*）自带分阶段预烘焙朝向，renderer.ts 会强制 mirror=false，
// 此处的 facing 只服务旧图集/招手帧等未预烘焙姿态，不能再对原生巡逻帧生效。
const facing = () => pet.direction.value < 0 ? 'left' : 'right'
const signal = (type: PetEngineEventType) => emit('action', { type, payload: { x: Math.round(snap.x), y: Math.round(snap.y) } })

// 使用命中层的逻辑坐标。动画循环内不测量 DOM，也不回写 Vue 坐标。
function anchor() {
  const { x, y } = pet.visualPosition.value
  const { width, height } = pet.size.value
  // 脚底锚点跟随命中层当前坐标的底边，支持任意区域悬浮与浮空巡逻；
  // 仅限制不超过视口底部安全地面线（默认停靠栏/自由落点贴底时仍自动对齐）。
  const anchorY = Math.min(ground, y + height)
  return { x: (pet.canvasMotion.patrolX ?? x) + width / 2, y: anchorY }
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
  // 自由悬浮：松手直接回到 idle 并保留当前抓取坐标；不再进入 falling/impact_fall 强制坠回底部。
  // 下一帧 advance() 会按 anchor()（命中层落点）继续跟随，Canvas 与 DOM 命中区保持一致。
  fsm.releaseDragInPlace()
  snap = fsm.getSnapshot()
  signal('dragEnd')
}
/**
 * 拎起悬空（lifted）入口：位置仍由外层指针层写入 visualPosition，这里只接管旧 FSM 状态/动作锁/帧时钟，
 * 供调试快照与隐藏层保持同帧。与 grabbed/releaseDragInPlace 自由悬浮路径互不影响。
 */
function startLiftExternal() {
  if (snap.state === 'falling' || snap.state === 'impact_fall') {
    resetPosition(false)
  }
  touched = true
  ambientLatch = null
  liftActive = true
  const a = anchor()
  fsm.startLift(a.x, a.y)
  if (pet.liftFrameKey?.value) fsm.setLiftFrameKey(pet.liftFrameKey.value)
  snap = fsm.getSnapshot()
  blanket = groundBlanket()
  signal('dragStart')
}
/** 松手/取消：高于地面基线时交给 FSM falling（重力 980px/s² 落回地面基线），落地后恢复 idle。 */
function releaseLiftExternal() {
  if (!liftActive) return
  liftActive = false
  if (snap.state === 'lifted') {
    fsm.releaseLift()
  }
  snap = fsm.getSnapshot()
  signal('dragEnd')
}
/** 指针层已落地（切回底部锚点 + idle/散步）：旧层清回 idle，等待下一次拎起。 */
function finishLiftExternal() {
  if (liftActive) releaseLiftExternal()
  if (fallPhase(snap.state) || snap.state === 'lifted') {
    resetPosition(false)
  }
}
/**
 * 还原服务端状态。
 *
 * 只恢复服务端独有的睡着/被子状态；x / y / facing / scale 有意以本地为准：
 * - x / y 由本地已保存位置、当前视口、停靠栏/巡逻轨道与命中层共同约束，直接套用服务端坐标
 *   可能越界、脱离巡逻轨道或与命中层脱节；
 * - facing 由本地 WalkController 的实时朝向驱动，旧朝向回放会造成转向抽动；
 * - scale 以用户本地偏好（localStorage）为最高优先级，服务端旧值不得覆盖；
 * - touched / busy 时拒绝迟到快照，避免覆盖正在进行的拖拽、睡眠或用户操作。
 * 被子 x 仅做当前视口边界钳制后恢复。
 */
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
  const bounds = pet.patrolBounds?.value ?? { minX: 0, maxX: 0, trackWidth: 0, sidebarRight: 0 }
  const liveX = pet.canvasMotion?.patrolX ?? pet.x?.value ?? snap.x
  const patrolDrawInfo = patrolActive() ? patrolDraw() : null
  const renderDebug = renderer?.renderDebug
  return {
    ...getSyncPayload(), state, fps, vx: pet.turnPause.value ? 0 : Math.round(snap.vx), vy: Math.round(snap.vy), groundY: ground,
    stateLabel: state in labels ? labels[state as keyof typeof labels] : PET_ANIMATION_STATES[motionKey(state)].label,
    elapsedMs: snap.stateElapsedMs, progress: progress(), pose: pose(), blanket: { ...blanket },
    dpr: metrics?.dpr, canvasWidth: metrics?.width, canvasHeight: metrics?.height, atlasReady: renderer?.hasAtlas,
    patrolAtlasReady: renderer?.hasPatrol ?? false,
    patrolState: pet.patrolState?.value ?? 'idle',
    patrolStateId: pet.patrolStateId?.value ?? 'IDLE',
    walkElapsedMs: Math.round((pet.walkElapsedMs?.value ?? 0) * 100) / 100,
    walkFrameElapsedMs: Math.round((pet.patrolWalkFrameElapsedMs?.value ?? 0) * 100) / 100,
    patrolWalkFrameMs: pet.patrolWalkFrameMs?.value ?? 100,
    patrolFrameGuardOk: lastPatrolFrameGuardOk,
    patrolClearRect: renderDebug?.clearRect ?? null,
    patrolRenderAlpha: renderDebug?.alphaAfter ?? 1,
    patrolRenderComposite: renderDebug?.compositeAfter ?? 'source-over',
    patrolDrawRect: renderDebug?.lastDraw ?? null,
    patrolFrame: pet.walkFrameKey?.value ?? 'idle',
    patrolDrawPose: patrolDrawInfo?.pose ?? '',
    patrolMirror: patrolDrawInfo?.mirror ?? false,
    patrolBakedFacing: patrolDrawInfo ? xiaoXiPatrolBakedFacing(patrolDrawInfo.pose) : null,
    patrolRenderedPose: lastPatrolPose,
    patrolRenderedKey: lastPatrolKey,
    patrolRenderedMirror: lastPatrolMirror,
    patrolRenderedBakedFacing: lastPatrolPose ? xiaoXiPatrolBakedFacing(lastPatrolPose) : null,
    patrolRenderedStageProgress: Math.round(lastPatrolStageProgress * 1000) / 1000,
    patrolBounds: bounds,
    minX: bounds.minX, maxX: bounds.maxX, patrolX: liveX,
    distToLeft: Math.max(0, liveX - bounds.minX), distToRight: Math.max(0, bounds.maxX - liveX),
    targetX: pet.patrolTargetX?.value ?? null, walkPhase: pet.walkPhase?.value ?? 0,
    turnFrame: pet.turnPause.value ? pet.walkFrameKey.value : null,
    walkFrameIndex: pet.walkFrameIndex.value, direction: pet.direction.value,
    patrolMinX: bounds.minX,
    patrolMaxX: bounds.maxX,
    patrolTrackWidth: bounds.trackWidth,
    patrolDistToLeft: Math.max(0, liveX - bounds.minX),
    patrolDistToRight: Math.max(0, bounds.maxX - liveX),
    patrolTargetX: pet.patrolTargetX?.value ?? null,
    patrolVx: Math.round((pet.patrolVx?.value ?? 0) * 10) / 10,
    patrolDistanceAccumulated: Math.round((pet.patrolDistanceAccumulated?.value ?? 0) * 100) / 100,
    patrolSpeedFactor: Math.round((pet.patrolSpeedFactor?.value ?? 0) * 1000) / 1000,
    patrolTurnStageProgress: Math.round((pet.patrolTurnStageProgress?.value ?? 0) * 1000) / 1000,
    patrolAnchorOffsetX: lastAnchorOffsetX,
    motionOffsetX: Math.round(lastMotion.offsetX * 100) / 100,
    motionOffsetY: Math.round(lastMotion.offsetY * 100) / 100,
    motionScaleX: Math.round(lastMotion.scaleX * 1000) / 1000,
    motionScaleY: Math.round(lastMotion.scaleY * 1000) / 1000,
    motionRotation: Math.round(lastMotion.rotation * 1000) / 1000,
    patrolStep: pet.patrolStep?.value ?? 0,
    patrolTurnKind: pet.patrolTurnKind?.value ?? null,
    patrolTurnRemainingMs: pet.patrolTurnRemainingMs?.value ?? 0,
    patrolIdleRemainingMs: pet.patrolIdleRemainingMs?.value ?? 0,
    blink: renderer?.currentBlinkAmount ?? 0, blinkTotal: renderer?.blinkTotal ?? 0,
    supported: !!renderer, running: !!raf, externalDragging: dragging, restored, hidden, pendingGrab,
    lifted: liftActive || snap.state === 'lifted', liftActionLock: fsm.liftActionLock,
    liftFrameKey: pet.liftFrameKey?.value ?? snap.liftFrameKey, liftPhase: snap.liftPhase,
    liftElapsedMs: Math.round(snap.liftElapsedMs), liftVx: Math.round(snap.liftVx),
    liftFalling: Boolean(pet.liftFalling?.value),
    reducedMotion: pet.reducedMotion?.value ?? false, chain: sleepPhase(state) ? 'sleep_with_blanket' : fallPhase(state) ? 'drag_and_drop' : 'ambient',
  }
}
function ambient(): PetStateId {
  const state = pet.state.value
  if (state === 'thinking') return 'think_analyze'
  if (state === 'happy' || state === 'react') return 'emotions_happy'
  if (pet.hovering.value && !pet.reducedMotion.value) return 'greet_chat'
  if (pet.activityMode.value === 'leisure') return 'exhausted_hydrate'
  // 仅真正迈步时使用 walk 状态做起伏/步态；碰边转身与非边界静默驻留保持 idle 姿态，但由巡逻帧覆盖。
  if (state === 'walk') {
    const patrol = pet.patrolState?.value
    // 真实组合式函数始终提供 patrolState；旧测试桩缺省时按传统行走回退。
    if (patrol === undefined) return pet.turnPause?.value ? 'idle' : 'walk'
    return patrol === 'walk' && !pet.turnPause.value ? 'walk' : 'idle'
  }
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
  // 拎起帧由指针层统一决策（liftFrameKey）；FSM 只负责动作锁/时钟，此处对齐同一帧避免双时钟不同步。
  if (snap.state === 'lifted' && pet.liftFrameKey?.value) {
    fsm.setLiftFrameKey(pet.liftFrameKey.value)
    snap = fsm.getSnapshot()
  }
  if (snap.state === 'grabbed' || snap.state === 'lifted' || !busy()) {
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
  if (!renderer || disposed) return
  // 后台标签页：显式暂停推进与绘制并清空画布，同时取消 rAF；回前台由 visibilitychange 重新启动并 resetClock。
  if (typeof document !== 'undefined' && document.hidden) {
    if (!canvasPaused) {
      canvasPaused = true
      renderer.clear()
    }
    stopSyncLoopForInactive()
    return
  }
  const hide = props.drawerOpen || pet.hidden.value || pet.edgeTab.value
  if (hide) {
    // 抽屉/隐藏/收边/暂停期间：立即清空整幅画布一次，绝不保留上一帧造成“暂停残影/重影”，并停止 rAF。
    if (!canvasPaused) {
      canvasPaused = true
      if (props.renderVisual) renderer.clear()
    }
    hidden = true
    waveStartKey = null
    waveStartMs = 0
    // 图集已就绪时仍通知外层接管，避免恢复显示后仍停留 DOM 兜底层。
    if (!visualNotified) {
      visualNotified = true
      emit('visual-ready', true)
    }
    stopSyncLoopForInactive()
    return
  }
  raf = requestAnimationFrame(tick)
  // 统一 dt 钳制：最多 50ms（0.05s），与 WalkController/FSM 一致；后台切回或掉帧时不会一步跨多帧。
  const dt = previous ? clampPetDeltaMs(ts - previous, config.renderer.maxDeltaTimeMs) : 0
  previous = ts
  lastNowMs = ts
  if (!sample) sample = ts
  if (ts - sample >= 500) {
    fps = Math.round(frames * 10000 / (ts - sample)) / 10
    frames = 0
    sample = ts
  }
  frames++
  hidden = false
  canvasPaused = false
  advance(dt)
  // 新穿搭图集尚未就绪：画布已在切换瞬间清空，这里保持空白等待原子换肤，避免旧图集串色。
  if (atlasSwitching) return
  // 纯状态机/同步层模式：不执行整屏场景绘制（阴影、角色、被子、Zzz 等全部由可见渲染层负责）。
  if (!props.renderVisual) {
    if (!visualNotified) {
      visualNotified = true
      emit('visual-ready', true)
    }
    return
  }
  const state = motionKey(snap.state)
  const reducedMotion = pet.reducedMotion.value
  const elapsedMs = snap.stateElapsedMs
  const p = progress()
  const isPatrol = patrolActive()
  const patrolInfo = isPatrol ? patrolDraw() : null
  const nativePatrol = Boolean(patrolInfo?.nativePatrol)
  const patrolKey = isPatrol ? pet.walkFrameKey.value : ''
  // 最小运行时自检：普通散步只能画 walk_*；BUMP_TURN_* 只能画 bump/turn_*；混帧时在 debug 下给出明确告警。
  const patrolStateId = pet.patrolStateId?.value
  const walkStateActive = patrolStateId === 'WALK_LEFT' || patrolStateId === 'WALK_RIGHT'
  const bumpStateActive = patrolStateId === 'BUMP_TURN_LEFT' || patrolStateId === 'BUMP_TURN_RIGHT'
  const walkFrameGuardOk = !walkStateActive || !isPatrol || isXiaoXiPatrolWalkFrameKey(patrolKey)
  const bumpFrameGuardOk = !bumpStateActive || !isPatrol || isXiaoXiPatrolBumpTurnFrameKey(patrolKey)
  lastPatrolFrameGuardOk = walkFrameGuardOk && bumpFrameGuardOk
  if (props.debug && !lastPatrolFrameGuardOk) {
    console.warn('[XiaoXi] patrol frame/state mismatch', {
      patrolStateId, patrolKey, patrolPose: patrolInfo?.pose, facing: facing(),
    })
  }
  // 开发模式调试输出：仅调试面板打开（?xiaoxiPetDebug=1 / localStorage / Alt+Shift+P）时输出，
  // 便于核对 state、direction、frameIndex、x 是否随位移与折返同步；值未变化或间隔不足 250ms 不重复打印。
  if (props.debug && import.meta.env.DEV) {
    const liveX = Math.round(pet.canvasMotion?.patrolX ?? pet.x?.value ?? snap.x)
    const frameIndex = pet.walkFrameIndex.value
    const debugKey = `${patrolStateId}|${pet.direction.value}|${frameIndex}|${liveX}`
    if (debugKey !== patrolDebugLogKey && ts - patrolDebugLogAt >= 250) {
      patrolDebugLogKey = debugKey
      patrolDebugLogAt = ts
      // 按诊断口径同时输出当前状态帧表的长度与首尾帧名，便于核对 walk 区间绝不混入 bump/turn 帧。
      const seqKeys = patrolStateId ? xiaoXiPatrolStateFrameKeys(patrolStateId) : []
      console.debug('[XiaoXi][patrol]', {
        state: pet.state.value,
        patrolStateId,
        direction: pet.direction.value < 0 ? 'left' : 'right',
        frameIndex,
        x: liveX,
        frameKey: patrolKey,
        sequenceLength: seqKeys.length,
        firstFrame: seqKeys[0] ?? null,
        lastFrame: seqKeys[seqKeys.length - 1] ?? null,
        frameElapsedMs: Math.round((pet.patrolWalkFrameElapsedMs?.value ?? 0) * 10) / 10,
      })
    }
  }
  // GIF 已包含完整步姿，原生巡逻不叠加跳动、拉伸或压扁。
  // 非原生回退/非巡逻态沿用通用呼吸/摆动/下落姿态。
  // 缺独立巡逻帧的穿搭在「直行」时也要保留轻微步态上下起伏与阴影跟随，不能为了回退把 motion 全关掉导致角色平移滑行；
  // 转身阶段（state=idle）与真实 idle 仍收敛为呼吸，避免把行走起伏叠到转身帧上。
  const motion = nativePatrol
    ? computePatrolPoseMotion({
        frameKey: patrolKey,
        stageProgress: pet.patrolTurnStageProgress?.value ?? 0,
        reducedMotion: true,
      })
    : computePoseMotion({
        state,
        elapsedMs,
        progress: p,
        verticalSpeed: snap.vy,
        // 散步起伏使用 WalkController/WalkCycle 同一相位，避免独立正弦与步帧互相拍频造成鬼畜。
        phase: state === 'walk' ? pet.walkPhase?.value : undefined,
        reducedMotion: reducedMotion || (isPatrol && !nativePatrol && state !== 'walk'),
      })
  lastMotion = motion
  lastAnchorOffsetX = nativePatrol ? xiaoXiPatrolAnchorOffsetX(patrolKey) : 0
  lastPatrolPose = nativePatrol ? (patrolInfo?.pose ?? '') : ''
  lastPatrolKey = nativePatrol ? patrolKey : ''
  lastPatrolMirror = nativePatrol ? !!patrolInfo?.mirror : false
  lastPatrolStageProgress = nativePatrol ? (pet.patrolTurnStageProgress?.value ?? 0) : 0
  renderer.render({
    nowMs: ts, state, pose: pose(ts), poseIndex: isPatrol ? pet.walkFrameIndex.value : snap.frameIndex, motion, elapsedMs, progress: p,
    x: snap.x, y: snap.y, facing: facing(), mirror: patrolInfo?.mirror,
    anchorOffsetX: lastAnchorOffsetX,
    // Canvas 绘制尺寸以 pet.size（96×scale，与命中区/FAB/轨道完全一致）为准，
    // 不能直接用 128×scale 让角色比命中区宽度/高度大 1/3 而顶部锚点错位。
    scale: pet.size.value.width / PET_VISUAL_SIZE, groundY: ground,
    blanket, hidden, reducedMotion, debug: props.debug,
    effect: { dustProgress: state === 'impact_fall' ? p : null, zzz: state === 'sleeping_loop' && !reducedMotion },
  })
  // 第一帧真实图集已经落到 Canvas 后再交出控制权，避免隐藏 DOM 精灵后闪出空白或程序化占位图。
  if (!visualNotified) {
    visualNotified = true
    emit('visual-ready', true)
  }
}

function resetClock() { previous = frames = sample = 0 }

/**
 * 初始/首套图集就绪后启动 Canvas 帧循环（避免首帧闪出程序化占位图）。
 * 若首屏全部图集候选（含默认 v4）均加载失败，则以 allowProcedural=true 启动，
 * 由 PetRenderer 的程序化小析兜底绘制，保证极端离线/资源缺失时 Canvas 仍有输出。
 */
function startRenderLoop(allowProcedural = false): void {
  if (disposed || loopStarted || !renderer) return
  if (!allowProcedural && !renderer.hasAtlas) return
  loopStarted = true
  resetClock()
  raf = requestAnimationFrame(tick)
}

/** 非动画态（抽屉/隐藏/收边/后台）取消状态同步 rAF，避免后台继续空转；恢复时由 watcher/visibilitychange 重启。 */
function stopSyncLoopForInactive(): void {
  if (raf) {
    cancelAnimationFrame(raf)
    raf = 0
  }
  loopStarted = false
  previous = 0
}

function isSyncPausedState(): boolean {
  return props.drawerOpen || pet.hidden.value || pet.edgeTab.value || (typeof document !== 'undefined' && Boolean(document.hidden))
}

function resumeSyncLoopIfVisible(): void {
  if (disposed || !renderer || isSyncPausedState()) return
  startRenderLoop(!renderer.hasAtlas)
}

function onVisibilityChange(): void {
  resetClock()
  if (typeof document !== 'undefined' && document.hidden) {
    stopSyncLoopForInactive()
    return
  }
  resumeSyncLoopIfVisible()
}

let atlasRequest = 0
let waveRequest = 0
/**
 * 切换穿搭只替换图集纹理源：不重置当前 FSM 状态、帧进度、位置与缩放。
 * 切换开始时会先在 watcher 清空画布并暂停绘制，直到新图集解码完成，避免旧穿搭帧串色。
 */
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
/** 加载当前穿搭的 8 帧招手条图；webp/png 均失败时清空旧条图，让招手自动回退到当前穿搭图集姿态。 */
async function applyWaveStrip(outfit: string): Promise<void> {
  const currentRenderer = renderer
  if (!currentRenderer || typeof currentRenderer.loadWaveAtlas !== 'function') return
  const request = ++waveRequest
  for (const url of xiaoXiWardrobeWaveStripCandidates(outfit)) {
    const loaded = await currentRenderer.loadWaveAtlas(url)
    if (!renderer || request !== waveRequest) return
    if (loaded) return
  }
  if (!renderer || request !== waveRequest) return
  if (typeof currentRenderer.clearWaveAtlas === 'function') currentRenderer.clearWaveAtlas()
  waveStartKey = null
  waveStartMs = 0
}
let patrolRequest = 0
/** 仅运动装加载 13 帧独立巡逻条图；其他穿搭/全部候选失败时清空，渲染层回退各自 walk_1/walk_2 并按朝向镜像。 */
async function applyPatrolAtlas(outfit: string): Promise<void> {
  const current = renderer
  if (!current || typeof current.loadPatrolAtlas !== 'function') return
  const request = ++patrolRequest
  if (!xiaoXiPatrolOutfitSupportsPack(outfit)) {
    if (typeof current.clearPatrolAtlas === 'function') current.clearPatrolAtlas()
    return
  }
  for (const url of xiaoXiPatrolSheetCandidates(outfit)) {
    const loaded = await current.loadPatrolAtlas(url)
    if (!renderer || renderer !== current || request !== patrolRequest) return
    if (loaded) return
  }
  if (!renderer || renderer !== current || request !== patrolRequest) return
  if (typeof current.clearPatrolAtlas === 'function') current.clearPatrolAtlas()
}
// 抽屉/隐藏/收边切换：隐藏态由 tick 取消 rAF 并清屏；恢复可见时重启状态同步循环（后台标签页由 visibilitychange 处理）。
watch(
  [() => props.drawerOpen, () => pet.hidden.value, () => pet.edgeTab.value],
  () => {
    if (isSyncPausedState()) return
    resumeSyncLoopIfVisible()
  },
)
watch(pet.outfit, () => {
  const switchingOutfit = pet.outfit.value
  atlasSwitching = true
  // 先立刻清空旧穿搭画面：图集加载期间绝不继续用上一套衣服（例如运动装绿色帧）冒充当前穿搭。
  if (renderer && typeof renderer.clear === 'function') renderer.clear()
  void applyPatrolAtlas(switchingOutfit)
  void applyWaveStrip(switchingOutfit)
  void applyOutfitAtlas().then(() => {
    if (!renderer || pet.outfit.value !== switchingOutfit) return
    atlasSwitching = false
    if (renderer.hasAtlas) startRenderLoop()
  })
})
watch([pet.scale, pet.patrolMode], () => { if (renderer) resize() })
// 只在真正离开巡逻（关闭巡逻/收进侧栏）或开始拖拽时清空巡逻横坐标。
// 不能监听 walking=false：轻点/悬停/自然停步会短暂暂停步态，此时清空 patrolX 会让 Canvas 锚点、
// 命中 FAB 与可见角色瞬间脱节，散步中途点击就点不中（且画面跳回旧站位）。
watch(
  [() => pet.patrolMode.value, () => pet.edgeTab.value, () => pet.dragging.value],
  ([patrol, edge, draggingNow]) => {
    if (draggingNow || !patrol || edge) pet.canvasMotion.patrolX = undefined
  },
)
// pat / hover 的互动眨眼信号 → 立即触发一次 Canvas 眼睑动画；自然眨眼由 PetRenderer 按 nowMs 自主调度。
watch(() => pet.blinkSignal.value, () => {
  if (!renderer || pet.reducedMotion.value) return
  renderer.requestBlink()
})
// 新拎起状态（pet.lifted / pet.liftFalling / pet.liftFrameKey）：仅当 pet 提供这些字段时生效，
// 旧测试桩只切换 pet.dragging 时继续走 grabbed/releaseDragInPlace 兼容路径。
watch(() => Boolean(pet.lifted?.value), (liftNow) => {
  if (!renderer) return
  if (liftNow && !liftActive && !pet.edgeTab?.value) startLiftExternal()
  else if (!liftNow && liftActive) {
    if (fallPhase(snap.state) || snap.state === 'lifted') resetPosition(false)
    liftActive = false
  }
}, { flush: 'sync' })
watch(() => pet.liftFrameKey?.value, (key) => {
  if (key && liftActive) {
    fsm.setLiftFrameKey(key)
    snap = fsm.getSnapshot()
  }
})
watch(() => Boolean(pet.liftFalling?.value), (falling) => {
  if (falling && liftActive) releaseLiftExternal()
}, { flush: 'sync' })
watch([pet.dragging, pet.edgeTab], ([active, edge], [previousActive]) => {
  if (!renderer) return
  if (edge) {
    // 记录收起期间指针按下/松开的真实变化；仅展开时凭它衔接“从侧边标签拖出”，
    // 避免 active 未变时只因 edgeTab 切换而重抓或误发 dragEnd。
    if (active !== previousActive) activeChangedWhileEdged = active
    // 进入收回/侧边标签态：若内部仍在拖拽（含 falling/impact 中排队抓取），安全取消拖拽/跌落状态，
    // 不触发 falling/dragEnd 与任何交互上报；回到页面后由新的操作重新开始。
    const wasDragging = dragging
    dragging = false
    liftActive = false
    pendingGrab = false
    if (wasDragging || snap.state === 'grabbed' || fallPhase(snap.state)) resetPosition(false)
    return
  }
  // 仅响应 active 的真实变化：edgeTab 收起/展开本身不能触发 grab/release；
  // active 不变时（例如仍按住但已归边）不自动重新抓起，也不在无实际拖拽态时误发 dragEnd。
  const activeChanged = active !== previousActive
  const shouldGrabAfterEdge = activeChangedWhileEdged && active
  activeChangedWhileEdged = false
  if (active) {
    // 新版拎起路径（liftActive / pet.lifted）接管期间，旧 grabbed 自由悬浮不得抢占状态机。
    if ((activeChanged || shouldGrabAfterEdge) && !dragging && !liftActive && !pet.lifted?.value) grabFromExternal()
  } else if (dragging && (activeChanged || shouldGrabAfterEdge) && !liftActive && !pet.lifted?.value) {
    releaseFromExternal()
  }
}, { flush: 'sync' })
onMounted(() => {
  if (!canvas.value || typeof CanvasRenderingContext2D === 'undefined') {
    emit('ready', false)
    emit('visual-ready', false)
    return
  }
  renderer = new PetRenderer(canvas.value)
  if (!renderer.isSupported) {
    renderer = undefined
    emit('ready', false)
    emit('visual-ready', false)
    return
  }
  resize()
  pet.canvasMotion.enabled = true
  resetPosition(false)
  // 只请求当前穿搭，由 PetRenderer 缓存已解码图集。
  window.addEventListener('resize', resize)
  document.addEventListener('visibilitychange', onVisibilityChange)
  // Canvas 能力同步就绪（供引擎会话/持久化初始化）；视觉接管等图集首帧绘制完成后再由 visual-ready 通知。
  emit('ready', true)
  const initialOutfit = normalizeXiaoXiWardrobeOutfit(pet.outfit.value)
  void applyWaveStrip(initialOutfit)
  void (async () => {
    const currentRenderer = renderer
    if (!currentRenderer || disposed) return
    const patrolLoad = applyPatrolAtlas(initialOutfit)
    if (initialOutfit === 'sport') {
      // 运动装主图集沿用默认 /pet/v4/spritesheet_all.png（旧姿态/回退），另叠加载 13 帧独立巡逻条图
      await currentRenderer.loadAtlas()
    } else {
      // 非运动装：直接按目标穿搭图集候选加载；全部失败才回退默认图集，避免先加载默认再加载目标造成
      // 首屏重复加载与两次 buildPoseCache。
      await applyOutfitAtlas(true)
    }
    await patrolLoad
    if (disposed || !renderer || renderer !== currentRenderer) return
    startRenderLoop(!currentRenderer.hasAtlas)
  })()
})
onBeforeUnmount(() => {
  disposed = true
  pet.canvasMotion.enabled = false
  pet.canvasMotion.patrolX = undefined
  atlasRequest += 1
  waveRequest += 1
  patrolRequest += 1
  waveStartKey = null
  waveStartMs = 0
  cancelAnimationFrame(raf)
  window.removeEventListener('resize', resize)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  renderer?.destroy()
  renderer = undefined
})
defineExpose({ startSleepChain, wakeUp, triggerFall, resetPosition, restoreSnapshot, getSnapshot, getSyncPayload,
  grabFromExternal, releaseFromExternal, get isBusy() { return busy() }, get fsm() { return { pendingGrab } } })
</script>

<template>
  <canvas ref="canvas" class="xiaoxi-living__canvas" data-testid="xiaoxi-pet-canvas" aria-hidden="true" />
</template>
