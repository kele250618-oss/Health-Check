import { computed, effectScope, getCurrentInstance, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import type { AssistantSize, AssistantViewport } from '@/utils/assistant'
import { WalkController, WalkCycle } from '@/pet/walkController'
import {
  ASSISTANT_PAT_BUBBLE_MS,
  ASSISTANT_PAT_COOLDOWN_MS,
  ASSISTANT_PET_DOCK_BREAKPOINT,
  ASSISTANT_PET_SLEEP_AFTER_MS,
  ASSISTANT_PET_TRACK_BOTTOM,
  ASSISTANT_PET_TRACK_MARGIN,
  ASSISTANT_PET_WALK_SPEED,
  MASCOT_PET_STATES,
  assistantOutfit,
  assistantOutfits,
  assistantPatBubbleText,
  isAssistantPatrolEnabled,
  loadAssistantAccessories,
  loadAssistantHidden,
  loadAssistantOutfit,
  loadAssistantPatrolPreference,
  normalizeAssistantOutfit,
  saveAssistantAccessories,
  saveAssistantHidden,
  saveAssistantOutfit,
  saveAssistantPatrolPreference,
  type AssistantOutfitId,
  type AssistantPatrolPreference,
  type MascotPetState,
} from '@/utils/assistantWardrobe'

export interface MascotPetOptions {
  /** 当前视口尺寸（响应式）。 */
  viewport: Ref<AssistantViewport>
  /** 桌宠占位尺寸（默认 96×96；侧边箭头等形态由组件自行处理）。 */
  size: Ref<AssistantSize>
  /** 外部暂停原因：抽屉打开、拖动、悬停、互动弹层打开、归边箭头等。 */
  paused?: () => boolean
  /** AI 思考中（聊天请求 / 状态参考生成）。 */
  thinking?: () => boolean
  /** 测试可注入减少动态效果；真实环境读取 prefers-reduced-motion。 */
  reducedMotion?: () => boolean
  /** 安全停靠栏左边界（避开侧边栏）；默认 12px。 */
  trackLeft?: () => number
  now?: () => number
  speed?: number
  /** 可选速度倍率（如慢跑/冲刺巡逻）：在基础速度上动态乘以倍率，用于 12 帧桌宠的 run 状态。 */
  speedMultiplier?: () => number
  /** Canvas 接管巡逻时只提交停步/转向坐标，帧间位移交给合成层。 */
  paintPatrol?: (x: number, y: number) => boolean
  sleepAfterMs?: number
  patCooldownMs?: number
  patBubbleMs?: number
}

export interface MascotPetApi {
  readonly states: readonly MascotPetState[]
  state: Ref<MascotPetState>
  outfit: Ref<AssistantOutfitId>
  outfitConfig: Ref<ReturnType<typeof assistantOutfit>>
  outfits: typeof assistantOutfits
  accessoriesEnabled: Ref<boolean>
  hidden: Ref<boolean>
  patrolPreference: Ref<AssistantPatrolPreference>
  patrolMode: Ref<boolean>
  walking: Ref<boolean>
  reducedMotion: Ref<boolean>
  autoCollapseSuppressed: Ref<boolean>
  x: Ref<number>
  y: Ref<number>
  direction: Ref<-1 | 1>
  /** 到达轨道边界后的转向停顿（240ms 驻留，随后在 800ms 冷却允许时翻转朝向）；期间位置保持不变。 */
  turnPause: Ref<boolean>
  /** WalkCycle 当前相位 [0, 1)；独立于组件渲染，暂停/拖拽/聊天/思考时归零。 */
  walkPhase: Ref<number>
  /** 当前行走循环帧索引（显式同朝向帧数组取模，不混入转向正面帧）。 */
  walkFrameIndex: Ref<number>
  /** 当前行走循环帧键（如 walk_1..walk_4）。 */
  walkFrameKey: Ref<string>
  track: Ref<{ left: number; right: number; y: number }>
  patBubbleVisible: Ref<boolean>
  patBubbleText: Ref<string>
  react: () => void
  setOutfit: (outfit: AssistantOutfitId | string) => void
  setAccessoriesEnabled: (enabled: boolean) => void
  toggleAccessories: () => void
  togglePatrol: () => void
  setPatrolPreference: (preference: AssistantPatrolPreference) => void
  refreshBounds: (left?: number) => void
  setPatrolAnchor: (anchorX?: number) => void
  hide: () => void
  show: () => void
  pat: () => { shown: boolean; text: string }
  dismissPatBubble: () => void
  touch: () => void
  dispose: () => void
}

/**
 * 小析桌宠状态机与约束巡逻（composable）。
 *
 * - 状态：idle / walk / thinking / happy / sleep / react；展示时由组件映射到四态立绘。
 * - 巡逻：仅在安全停靠栏内水平移动，到达左右边界自动反向；拖动/抽屉打开/悬停/弹层打开/页面隐藏时暂停。
 * - 安全停靠：窄屏（<1280）默认不自动散步，停在右下角安全角落；宽屏默认在底部停靠栏散步。
 * - 减少动态效果：prefers-reduced-motion 下强制不散步、不移动（偏好仍保留，系统恢复后可继续）。
 * - 换装/配饰/散步/隐藏偏好写入 localStorage；摸摸头气泡带冷却，表情反馈不受冷却限制。
 * - 仅前端偏好与定时器，不读写任何业务数据或接口。
 */
export function useMascotPet(options: MascotPetOptions): MascotPetApi {
  const scope = effectScope()

  const api = scope.run((): MascotPetApi => {
    const now = options.now ?? (() => Date.now())
    const speed = options.speed ?? ASSISTANT_PET_WALK_SPEED
    const sleepAfterMs = options.sleepAfterMs ?? ASSISTANT_PET_SLEEP_AFTER_MS
    const patCooldownMs = options.patCooldownMs ?? ASSISTANT_PAT_COOLDOWN_MS
    const patBubbleMs = options.patBubbleMs ?? ASSISTANT_PAT_BUBBLE_MS

    const outfit = ref<AssistantOutfitId>(loadAssistantOutfit())
    const outfitConfig = computed(() => assistantOutfit(outfit.value))
    const accessoriesEnabled = ref(loadAssistantAccessories())
    const patrolPreference = ref<AssistantPatrolPreference>(loadAssistantPatrolPreference())
    const hidden = ref(loadAssistantHidden())

    // ---- 减少动态效果（系统偏好；可由 options 注入） ----
    const systemReduced = ref(false)
    let motionQuery: MediaQueryList | null = null
    const onMotionChange = (event: MediaQueryListEvent) => {
      systemReduced.value = event.matches
    }
    if (!options.reducedMotion && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
      systemReduced.value = motionQuery.matches
      if (typeof motionQuery.addEventListener === 'function') motionQuery.addEventListener('change', onMotionChange)
      else if (typeof motionQuery.addListener === 'function') motionQuery.addListener(onMotionChange)
    }
    const reducedMotion = computed(() => (options.reducedMotion ? options.reducedMotion() : systemReduced.value))

    // ---- 页面可见性：隐藏时不移动、不进入睡眠 ----
    const pageHidden = ref(typeof document !== 'undefined' ? document.hidden : false)
    const onVisibilityChange = () => {
      pageHidden.value = document.hidden
      if (pageHidden.value) cancelFrame()
    }
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange)

    // ---- 安全停靠栏轨道与位置 ----
    const trackLeft = ref(ASSISTANT_PET_TRACK_MARGIN)
    const track = computed(() => {
      const width = Math.max(1, options.size.value.width)
      const viewportWidth = Math.max(1, options.viewport.value.width)
      const maxLeft = Math.max(ASSISTANT_PET_TRACK_MARGIN, viewportWidth - width - ASSISTANT_PET_TRACK_MARGIN)
      const left = Math.min(Math.max(trackLeft.value, ASSISTANT_PET_TRACK_MARGIN), maxLeft)
      const right = Math.max(left, maxLeft)
      const viewportHeight = Math.max(1, options.viewport.value.height)
      const y = Math.max(ASSISTANT_PET_TRACK_MARGIN, viewportHeight - options.size.value.height - ASSISTANT_PET_TRACK_BOTTOM)
      return { left, right, y }
    })
    const x = ref(track.value.right)
    const y = ref(track.value.y)
    const direction = ref<-1 | 1>(-1)
    const TURN_PAUSE_MS = 240
    const TURN_COOLDOWN_MS = 800
    const DIRECTION_SUSTAIN_MS = 150
    const turnPause = ref(false)
    const walkPhase = ref(0)
    const walkFrameIndex = ref(0)
    const walkFrameKey = ref('walk_1')
    const walkController = new WalkController({
      x: x.value,
      y: y.value,
      facing: direction.value,
      // 220ms/帧 × 4 帧 = 880ms 一个完整步态周期（约 2.3 步/秒），与 64px/s 的桌面步速匹配，
      // 避免 150ms 高频切帧在小尺寸 Q 版上呈现“原地急促鬼畜”的观感。
      cycle: new WalkCycle({ frameIntervalMs: 220 }),
      turnHoldMs: TURN_PAUSE_MS,
      turnCooldownMs: TURN_COOLDOWN_MS,
      directionSustainMs: DIRECTION_SUSTAIN_MS,
    })
    /** 将纯控制器状态同步到 Vue ref（仅在值变化时写入，避免每帧无意义触发渲染）。 */
    function syncWalkView(): void {
      const snap = walkController.snapshot()
      if (direction.value !== snap.facing) direction.value = snap.facing
      if (turnPause.value !== snap.turning) turnPause.value = snap.turning
      if (walkPhase.value !== snap.phase) walkPhase.value = snap.phase
      if (walkFrameIndex.value !== snap.frameIndex) walkFrameIndex.value = snap.frameIndex
      if (walkFrameKey.value !== snap.frameKey) walkFrameKey.value = snap.frameKey
    }

    const patrolMode = computed(() =>
      !hidden.value && isAssistantPatrolEnabled(patrolPreference.value, options.viewport.value.width, reducedMotion.value),
    )
    const thinkingActive = computed(() => Boolean(options.thinking?.()))
    const externalPaused = computed(() => Boolean(options.paused?.()))
    const walking = computed(
      () => patrolMode.value && !pageHidden.value && !thinkingActive.value && !externalPaused.value,
    )
    /** 用户显式开启散步时不再 10 秒自动归边；自动/关闭/小屏默认仍保持既有空闲归边行为。 */
    const autoCollapseSuppressed = computed(
      () => patrolPreference.value === true && patrolMode.value && !hidden.value,
    )

    // ---- 行为状态与交互覆盖（react/happy） ----
    const override = ref<'react' | 'happy' | null>(null)
    const sleeping = ref(false)
    let reactTimer: number | undefined
    let happyTimer: number | undefined
    let sleepTimer: number | undefined
    const state = computed<MascotPetState>(() => {
      if (override.value) return override.value
      if (thinkingActive.value) return 'thinking'
      if (walking.value) return 'walk'
      if (sleeping.value) return 'sleep'
      return 'idle'
    })

    const idleEligible = computed(
      () => !walking.value && !thinkingActive.value && !override.value && !hidden.value && !pageHidden.value && !externalPaused.value,
    )
    function clearSleepTimer() {
      if (sleepTimer !== undefined) {
        window.clearTimeout(sleepTimer)
        sleepTimer = undefined
      }
    }
    function scheduleSleep() {
      clearSleepTimer()
      if (!idleEligible.value || sleeping.value) return
      sleepTimer = window.setTimeout(() => {
        sleepTimer = undefined
        if (idleEligible.value) sleeping.value = true
      }, sleepAfterMs)
    }
    watch(idleEligible, (eligible) => {
      if (!eligible) {
        sleeping.value = false
        clearSleepTimer()
      } else {
        scheduleSleep()
      }
    })

    // ---- 约束巡逻 rAF 循环 ----
    let rafId: number | undefined
    let lastFrame = 0
    let paintedX: number | undefined
    function commitPatrol() {
      if (paintedX === undefined) return
      x.value = paintedX
      paintedX = undefined
    }
    function cancelFrame() {
      commitPatrol()
      if (rafId !== undefined) {
        cancelAnimationFrame(rafId)
        rafId = undefined
      }
      lastFrame = 0
      // 进入暂停/悬停/拖拽/聊天/思考/隐藏时：立刻停步并清空步态累加器与转向候选，
      // 恢复时从 Contact 首帧重新开始，不残留半拍步频。
      walkController.pause()
      syncWalkView()
    }
    function frame(timestamp: number) {
      rafId = undefined
      if (!walking.value) {
        lastFrame = 0
        return
      }
      // 某些测试/旧环境 rAF 时间戳从 0 开始或缺失，回退到可注入时钟，保证位移可推进。
      const stamp = Number.isFinite(timestamp) && timestamp > 0 ? timestamp : now()
      if (!lastFrame) lastFrame = stamp
      const deltaSeconds = Math.min(0.05, Math.max(0, (stamp - lastFrame) / 1000))
      lastFrame = stamp
      advance(deltaSeconds)
      scheduleFrame()
    }
    function scheduleFrame() {
      if (rafId === undefined && walking.value) rafId = requestAnimationFrame(frame)
    }
    function advance(deltaSeconds: number) {
      if (deltaSeconds <= 0) return
      const { left, right, y: railY } = track.value
      const multiplier = Math.min(2, Math.max(0.25, options.speedMultiplier?.() ?? 1))
      // 所有朝向、边缘缓冲、冷却、步态相位均由 WalkController 统一闭环处理；
      // 这里不再根据 next >= right / next <= left 比较直接翻转 facing。
      const result = walkController.step(deltaSeconds * 1000, {
        bounds: { left, right, y: railY },
        speed,
        speedMultiplier: multiplier,
        active: walking.value,
      })
      syncWalkView()
      y.value = result.y
      if (options.paintPatrol?.(result.x, result.y)) {
        paintedX = result.x
        return
      }
      paintedX = undefined
      x.value = result.x
    }
    function clampToTrack() {
      const { left, right, y: railY } = track.value
      // 刷新边界只钳位，不根据边缘比较翻转朝向；贴边由下一步的 turn 缓冲接管。
      const snap = walkController.setBounds({ left, right, y: railY })
      x.value = snap.x
      y.value = railY
      syncWalkView()
    }
    watch(
      walking,
      (on) => {
        if (on) {
          clampToTrack()
          scheduleFrame()
        } else {
          cancelFrame()
        }
      },
      { immediate: true },
    )
    watch(
      [
        () => options.viewport.value.width,
        () => options.viewport.value.height,
        () => options.size.value.width,
        () => options.size.value.height,
      ],
      () => {
        refreshBounds()
      },
    )

    function refreshBounds(left?: number) {
      commitPatrol()
      if (typeof left === 'number' && Number.isFinite(left)) trackLeft.value = left
      else if (options.trackLeft) trackLeft.value = options.trackLeft()
      clampToTrack()
      if (walking.value) scheduleFrame()
    }

    /** 以给定横坐标进入/恢复停靠栏（纵向固定在安全停靠栏内）。 */
    function setPatrolAnchor(anchorX?: number) {
      refreshBounds()
      const nextX = typeof anchorX === 'number' && Number.isFinite(anchorX) ? anchorX : x.value
      const { left, right, y: railY } = track.value
      const clamped = Math.min(Math.max(nextX, left), right)
      let facing: -1 | 1
      if (clamped >= right - 0.5) facing = -1
      else if (clamped <= left + 0.5) facing = 1
      else facing = clamped > (left + right) / 2 ? -1 : 1
      paintedX = undefined
      const snap = walkController.setPosition(clamped, railY, facing)
      x.value = snap.x
      y.value = snap.y
      syncWalkView()
      if (walking.value) scheduleFrame()
    }

    // ---- 换装 / 配饰 ----
    function setOutfit(next: AssistantOutfitId | string) {
      outfit.value = normalizeAssistantOutfit(next)
      saveAssistantOutfit(outfit.value)
      touch()
    }
    function setAccessoriesEnabled(enabled: boolean) {
      accessoriesEnabled.value = enabled
      saveAssistantAccessories(enabled)
      touch()
    }
    function toggleAccessories() {
      setAccessoriesEnabled(!accessoriesEnabled.value)
    }

    // ---- 散步偏好 / 隐藏 ----
    function setPatrolPreference(preference: AssistantPatrolPreference) {
      patrolPreference.value = preference
      saveAssistantPatrolPreference(preference)
      touch()
    }
    function togglePatrol() {
      const current = isAssistantPatrolEnabled(patrolPreference.value, options.viewport.value.width, reducedMotion.value)
      setPatrolPreference(!current)
    }
    function hide() {
      hidden.value = true
      saveAssistantHidden(true)
      cancelFrame()
      clearSleepTimer()
      sleeping.value = false
      dismissPatBubble()
    }
    function show() {
      hidden.value = false
      saveAssistantHidden(false)
      touch()
    }

    // ---- 摸摸头（冷却只作用于气泡；react → happy 表情始终反馈） ----
    const patBubbleVisible = ref(false)
    const patBubbleText = ref('')
    let patIndex = 0
    let patCooldownUntil = 0
    let patBubbleTimer: number | undefined
    function clearOverrideTimers() {
      if (reactTimer !== undefined) {
        window.clearTimeout(reactTimer)
        reactTimer = undefined
      }
      if (happyTimer !== undefined) {
        window.clearTimeout(happyTimer)
        happyTimer = undefined
      }
    }
    function dismissPatBubble() {
      if (patBubbleTimer !== undefined) {
        window.clearTimeout(patBubbleTimer)
        patBubbleTimer = undefined
      }
      patBubbleVisible.value = false
    }
    /** 仅触发 react → happy 表情反馈，不展示摸摸头气泡（用于互动卡“摸摸头”，气泡由互动卡承担）。 */
    function react(): void {
      touch()
      sleeping.value = false
      clearOverrideTimers()
      override.value = 'react'
      reactTimer = window.setTimeout(() => {
        reactTimer = undefined
        override.value = 'happy'
        happyTimer = window.setTimeout(() => {
          happyTimer = undefined
          override.value = null
        }, 1500)
      }, 900)
    }
    function pat(): { shown: boolean; text: string } {
      react()
      const text = assistantPatBubbleText(patIndex)
      patIndex += 1
      let shown = false
      if (now() >= patCooldownUntil) {
        shown = true
        patCooldownUntil = now() + patCooldownMs
        patBubbleText.value = text
        patBubbleVisible.value = true
        if (patBubbleTimer !== undefined) window.clearTimeout(patBubbleTimer)
        patBubbleTimer = window.setTimeout(() => {
          patBubbleTimer = undefined
          patBubbleVisible.value = false
        }, patBubbleMs)
      }
      return { shown, text }
    }

    /** 任意轻量互动都会唤醒并重置睡眠计时。 */
    function touch() {
      sleeping.value = false
      clearSleepTimer()
      if (idleEligible.value) scheduleSleep()
    }

    // 初始即处于“可睡眠”状态（窄屏默认不散步且未悬停/未开面板）时开始计时。
    if (idleEligible.value) scheduleSleep()

    let disposed = false
    function dispose() {
      if (disposed) return
      disposed = true
      cancelFrame()
      clearOverrideTimers()
      clearSleepTimer()
      dismissPatBubble()
      if (motionQuery) {
        if (typeof motionQuery.removeEventListener === 'function') motionQuery.removeEventListener('change', onMotionChange)
        else if (typeof motionQuery.removeListener === 'function') motionQuery.removeListener(onMotionChange)
      }
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange)
      scope.stop()
    }

    return {
      states: MASCOT_PET_STATES,
      state,
      outfit,
      outfitConfig,
      outfits: assistantOutfits,
      accessoriesEnabled,
      hidden,
      patrolPreference,
      patrolMode,
      walking,
      reducedMotion,
      autoCollapseSuppressed,
      x,
      y,
      direction,
      turnPause,
      walkPhase,
      walkFrameIndex,
      walkFrameKey,
      track,
      patBubbleVisible,
      patBubbleText,
      react,
      setOutfit,
      setAccessoriesEnabled,
      toggleAccessories,
      togglePatrol,
      setPatrolPreference,
      refreshBounds,
      setPatrolAnchor,
      hide,
      show,
      pat,
      dismissPatBubble,
      touch,
      dispose,
    }
  })

  if (!api) throw new Error('useMascotPet 初始化失败')
  const instance = getCurrentInstance()
  if (instance) {
    onBeforeUnmount(() => api.dispose())
  }
  return api
}

export type { AssistantOutfitId, AssistantPatrolPreference, MascotPetState }
