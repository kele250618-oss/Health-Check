import { computed, effectScope, getCurrentInstance, onBeforeUnmount, ref, watch, type ComputedRef, type Ref } from 'vue'
import type { AssistantSize, AssistantViewport } from '@/utils/assistant'
import {
  WalkController,
  PATROL_TRACK_MIN_WIDTH,
  computePatrolTrack,
  type WalkMotionState,
} from '@/pet/walkController'
import type { XiaoxiPatrolTurnKind } from '@/config/xiaoxiPatrol'
import { PET_PATROL_STATES, type PetPatrolStateId } from '@/pet/PetAnimationFSM'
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
  /**
   * 主内容区 `.main` 原始 left 坐标（由 useXiaoXiPet 在挂载/resize/侧栏变化时事件式读取并缓存）。
   * 控制器只用缓存值计算安全轨道，不在 rAF 内测 DOM。
   */
  sidebarRight?: () => number
  /** @deprecated 兼容别名；语义与 sidebarRight 相同（原始 .main.left，不含安全边距）。 */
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
  /** 非边界到达 targetX 后的静默驻留时长（ms）；默认 6500ms。 */
  patrolIdleMs?: number
  /** 散步单帧间隔（ms），默认 100；控制器会钳制在 [80, 200]ms。 */
  patrolWalkFrameMs?: number
  /** 可注入随机数（单测控制步距与驻留后的同向/反向选择）。 */
  random?: () => number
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
  /** 控制器是否处于 turn（边界四段 540ms 或驻留后 2 帧温和转身，期间 vx=0、x 不动）。 */
  turnPause: Ref<boolean>
  /** 控制器实时速度（px/s，带符号；起步加速/近边界减速时为非满速小数）。 */
  patrolVx: Ref<number>
  /** 当前一次 walk 状态内累计真实位移（px，仅诊断；动画帧切换已与位移解耦）。 */
  patrolDistanceAccumulated: Ref<number>
  /** 当前实际速度 / 基础速度（0..1，用于诊断起步与近边界减速曲线）。 */
  patrolSpeedFactor: Ref<number>
  /** 当前转身阶段内部进度 0..1（驱动 bump_brake 压扁 / bump_pivot 小跳微弹性）。 */
  patrolTurnStageProgress: Ref<number>
  /** 控制器真实巡逻阶段（兼容旧值）：idle（含非边界静默驻留）/ walk / turn。 */
  patrolState: Ref<WalkMotionState>
  /** 独立巡逻状态：IDLE / WALK_LEFT / WALK_RIGHT / BUMP_TURN_LEFT / BUMP_TURN_RIGHT（行走与碰边转身严格拆分）。 */
  patrolStateId: Ref<PetPatrolStateId>
  /** 当前巡逻状态的帧累加器（ms）；状态切换时归零。 */
  walkElapsedMs: Ref<number>
  /** 当前散步帧在帧间隔内已播放时长（ms）。 */
  patrolWalkFrameElapsedMs: Ref<number>
  /** 当前散步帧间隔（ms，默认 100，已钳制到 [80, 200]）。 */
  patrolWalkFrameMs: Ref<number>
  /** WalkCycle 当前相位 [0, 1)；独立于组件渲染，暂停/拖拽/聊天/思考时归零。 */
  walkPhase: Ref<number>
  /** 当前行走循环帧索引（显式同朝向帧数组取模，不混入转向帧）。 */
  walkFrameIndex: Ref<number>
  /** 当前巡逻帧键（walk_r_* / walk_l_* / bump_* / turn_*；idle 时为 idle）。 */
  walkFrameKey: Ref<string>
  track: Ref<{ left: number; right: number; y: number }>
  /** 当前巡逻高度是否仍位于默认底部安全停靠栏（被拖到页面其他高度悬浮时为 false）。 */
  patrolAtBottom?: ComputedRef<boolean>
  /** 当前缓存边界：minX/maxX/trackWidth/sidebarRight（供调试台与测试读取）。 */
  patrolBounds: Ref<{ minX: number; maxX: number; trackWidth: number; sidebarRight: number }>
  patrolTargetX: Ref<number | null>
  patrolStep: Ref<number>
  patrolTurnKind: Ref<XiaoxiPatrolTurnKind | null>
  patrolTurnRemainingMs: Ref<number>
  patrolIdleRemainingMs: Ref<number>
  patBubbleVisible: Ref<boolean>
  patBubbleText: Ref<string>
  react: () => void
  setOutfit: (outfit: AssistantOutfitId | string) => void
  setAccessoriesEnabled: (enabled: boolean) => void
  toggleAccessories: () => void
  togglePatrol: () => void
  /** 仅本次页面会话退出散步（用户点击巡逻中的小人）：不写 localStorage，刷新后仍按既有偏好自动恢复散步。 */
  dismissPatrolForSession: () => void
  setPatrolPreference: (preference: AssistantPatrolPreference) => void
  refreshBounds: (left?: number) => void
  setPatrolAnchor: (anchorX?: number, anchorY?: number) => void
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
    // 点击小人退出散步只暂停本次会话，绝不覆盖持久化偏好（否则刷新后小析再也不会散步）。
    const patrolSessionDismissed = ref(false)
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

    // ---- 安全停靠栏轨道与位置（sidebarRight 仅在挂载/resize/侧栏变化时刷新并缓存） ----
    const readSidebarRight = (): number => {
      const source = options.sidebarRight ?? options.trackLeft
      if (!source) return 0
      const value = source()
      return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
    }
    const sidebarRightValue = ref(readSidebarRight())
    const patrolBounds = computed(() => {
      const width = Math.max(1, options.size.value.width)
      const viewportWidth = Math.max(1, options.viewport.value.width)
      return computePatrolTrack({
        viewportWidth,
        petWidth: width,
        sidebarRight: sidebarRightValue.value,
      })
    })
    const bottomTrackY = computed(() => {
      const viewportHeight = Math.max(1, options.viewport.value.height)
      return Math.max(ASSISTANT_PET_TRACK_MARGIN, viewportHeight - options.size.value.height - ASSISTANT_PET_TRACK_BOTTOM)
    })
    /** 用户拖放后的自由巡逻高度；null 表示沿用默认底部安全停靠栏。 */
    const patrolY = ref<number | null>(null)
    const PATROL_DOCK_SNAP_PX = 24
    const clampPatrolY = (value: number): number =>
      Math.min(bottomTrackY.value, Math.max(ASSISTANT_PET_TRACK_MARGIN, value))
    const track = computed(() => {
      const bottomY = bottomTrackY.value
      const y = patrolY.value === null ? bottomY : clampPatrolY(patrolY.value)
      return { left: patrolBounds.value.minX, right: patrolBounds.value.maxX, y }
    })
    const patrolAtBottom = computed(() => track.value.y >= bottomTrackY.value - 0.5)
    const x = ref(track.value.right)
    const y = ref(track.value.y)
    const direction = ref<-1 | 1>(-1)
    const turnPause = ref(false)
    const patrolVx = ref(0)
    const patrolDistanceAccumulated = ref(0)
    const patrolSpeedFactor = ref(0)
    const patrolTurnStageProgress = ref(0)
    const patrolState = ref<WalkMotionState>('idle')
    const patrolStateId = ref<PetPatrolStateId>(PET_PATROL_STATES.IDLE)
    const walkElapsedMs = ref(0)
    const patrolWalkFrameElapsedMs = ref(0)
    const patrolWalkFrameMs = ref(100)
    const walkPhase = ref(0)
    const walkFrameIndex = ref(0)
    const walkFrameKey = ref('idle')
    const patrolTargetX = ref<number | null>(null)
    const patrolStep = ref(0)
    const patrolTurnKind = ref<XiaoxiPatrolTurnKind | null>(null)
    const patrolTurnRemainingMs = ref(0)
    const patrolIdleRemainingMs = ref(0)
    const walkController = new WalkController({
      x: x.value,
      y: y.value,
      facing: direction.value,
      bounds: { left: track.value.left, right: track.value.right, y: track.value.y },
      speed,
      patrolIdleMs: options.patrolIdleMs,
      walkFrameMs: options.patrolWalkFrameMs,
      random: options.random,
    })
    /** 将纯控制器状态同步到 Vue ref（仅在值变化时写入，避免每帧无意义触发渲染）。 */
    function syncWalkView(snap = walkController.snapshot()): void {
      if (direction.value !== snap.facing) direction.value = snap.facing
      if (turnPause.value !== snap.turning) turnPause.value = snap.turning
      if (patrolState.value !== snap.state) patrolState.value = snap.state
      if (patrolStateId.value !== snap.patrolStateId) patrolStateId.value = snap.patrolStateId
      if (Math.abs(walkElapsedMs.value - snap.walkElapsedMs) > 1e-3) walkElapsedMs.value = snap.walkElapsedMs
      if (Math.abs(patrolWalkFrameElapsedMs.value - snap.walkFrameElapsedMs) > 1e-3) {
        patrolWalkFrameElapsedMs.value = snap.walkFrameElapsedMs
      }
      if (patrolWalkFrameMs.value !== snap.walkFrameMs) patrolWalkFrameMs.value = snap.walkFrameMs
      if (Math.abs(patrolVx.value - snap.vx) > 1e-3) patrolVx.value = snap.vx
      if (Math.abs(patrolDistanceAccumulated.value - snap.distanceAccumulated) > 1e-3) {
        patrolDistanceAccumulated.value = snap.distanceAccumulated
      }
      if (Math.abs(patrolSpeedFactor.value - snap.speedFactor) > 1e-3) patrolSpeedFactor.value = snap.speedFactor
      if (Math.abs(patrolTurnStageProgress.value - snap.turnStageProgress) > 1e-4) {
        patrolTurnStageProgress.value = snap.turnStageProgress
      }
      if (walkPhase.value !== snap.phase) walkPhase.value = snap.phase
      if (walkFrameIndex.value !== snap.frameIndex) walkFrameIndex.value = snap.frameIndex
      if (walkFrameKey.value !== snap.frameKey) walkFrameKey.value = snap.frameKey
      if (patrolTargetX.value !== snap.targetX) patrolTargetX.value = snap.targetX
      if (patrolStep.value !== snap.stepDistance) patrolStep.value = snap.stepDistance
      if (patrolTurnKind.value !== snap.turnKind) patrolTurnKind.value = snap.turnKind
      if (patrolTurnRemainingMs.value !== snap.turnRemainingMs) patrolTurnRemainingMs.value = snap.turnRemainingMs
      if (patrolIdleRemainingMs.value !== snap.idleRemainingMs) patrolIdleRemainingMs.value = snap.idleRemainingMs
    }
    syncWalkView()

    const patrolMode = computed(() =>
      !hidden.value
      && !patrolSessionDismissed.value
      && isAssistantPatrolEnabled(patrolPreference.value, options.viewport.value.width, reducedMotion.value),
    )
    const thinkingActive = computed(() => Boolean(options.thinking?.()))
    const externalPaused = computed(() => Boolean(options.paused?.()))
    const walking = computed(
      () =>
        patrolMode.value
        && !reducedMotion.value
        && !pageHidden.value
        && !thinkingActive.value
        && !externalPaused.value,
    )
    // 自动与手动巡逻都持续往返，关闭散步后才恢复空闲归边。
    const autoCollapseSuppressed = computed(() => patrolMode.value)

    // ---- 行为状态与交互覆盖（react/happy） ----
    const override = ref<'react' | 'happy' | null>(null)
    const sleeping = ref(false)
    let reactTimer: number | undefined
    let happyTimer: number | undefined
    let sleepTimer: number | undefined
    const state = computed<MascotPetState>(() => {
      if (override.value) return override.value
      if (thinkingActive.value) return 'thinking'
      if (walking.value && patrolIdleRemainingMs.value <= 0 && patrolBounds.value.trackWidth >= PATROL_TRACK_MIN_WIDTH) return 'walk'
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
      const multiplier = Math.min(2, Math.max(0.25, options.speedMultiplier?.() ?? 1))
      // 所有朝向、边缘缓冲、冷却、步态相位均由 WalkController 统一闭环处理；
      // 这里不再根据 next >= right / next <= left 比较直接翻转 facing。
      const result = walkController.step(deltaSeconds * 1000, {
        fullPatrol: true,
        speed,
        speedMultiplier: multiplier,
        active: walking.value,
        reducedMotion: reducedMotion.value,
      })
      syncWalkView(result)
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
      // 刷新边界立即钳位；若轨道过窄控制器自动退回 idle；贴边由下一步碰边转身接管。
      const snap = walkController.setBounds({ left, right, y: railY })
      if (patrolMode.value && !externalPaused.value) options.paintPatrol?.(snap.x, railY)
      if (snap.x !== x.value) x.value = snap.x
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
      // 事件式刷新：参数优先（placement 在 resize/侧栏 ResizeObserver 中传入原始 .main.left），
      // 否则调用 options.sidebarRight() 读取一次并缓存；rAF 内只读 computed 缓存。
      const nextSidebarRight = typeof left === 'number' && Number.isFinite(left) ? Math.max(0, left) : readSidebarRight()
      if (sidebarRightValue.value !== nextSidebarRight) sidebarRightValue.value = nextSidebarRight
      clampToTrack()
      if (walking.value) scheduleFrame()
    }

    /**
     * 以给定坐标进入/恢复巡逻：
     * - anchorY 省略或贴近底部停靠线 → 回到默认底部安全停靠栏；
     * - anchorY 远离底部 → 保持用户拖放后的自由悬浮高度，在该高度继续水平散步。
     */
    function setPatrolAnchor(anchorX?: number, anchorY?: number) {
      commitPatrol()
      if (typeof anchorY === 'number' && Number.isFinite(anchorY)) {
        patrolY.value = Math.abs(anchorY - bottomTrackY.value) <= PATROL_DOCK_SNAP_PX
          ? null
          : clampPatrolY(anchorY)
      }
      const nextX = typeof anchorX === 'number' && Number.isFinite(anchorX) ? anchorX : x.value
      const { left, right, y: railY } = track.value
      const clamped = Math.min(Math.max(nextX, left), right)
      let facing: -1 | 1
      if (clamped >= right - 0.5) facing = -1
      else if (clamped <= left + 0.5) facing = 1
      else facing = clamped > (left + right) / 2 ? -1 : 1
      paintedX = undefined
      const snap = walkController.setPosition(clamped, railY, facing)
      if (patrolMode.value) options.paintPatrol?.(snap.x, railY)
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
      patrolSessionDismissed.value = false
      patrolPreference.value = preference
      saveAssistantPatrolPreference(preference)
      touch()
    }
    function togglePatrol() {
      // 以当前生效的 patrolMode 为准：点击退出后 patrolMode=false（但仍保留持久化 on），
      // 菜单“散步模式”点一下应能直接重新开启，而不是再次写成 off。
      const current = patrolMode.value
      patrolSessionDismissed.value = false
      setPatrolPreference(!current)
    }
    function dismissPatrolForSession() {
      if (!patrolMode.value) return
      patrolSessionDismissed.value = true
      touch()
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
      patrolVx,
      patrolDistanceAccumulated,
      patrolSpeedFactor,
      patrolTurnStageProgress,
      patrolState,
      patrolStateId,
      walkElapsedMs,
      patrolWalkFrameElapsedMs,
      patrolWalkFrameMs,
      walkPhase,
      walkFrameIndex,
      walkFrameKey,
      track,
      patrolBounds,
      patrolAtBottom,
      patrolTargetX,
      patrolStep,
      patrolTurnKind,
      patrolTurnRemainingMs,
      patrolIdleRemainingMs,
      patBubbleVisible,
      patBubbleText,
      react,
      setOutfit,
      setAccessoriesEnabled,
      toggleAccessories,
      togglePatrol,
      dismissPatrolForSession,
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
