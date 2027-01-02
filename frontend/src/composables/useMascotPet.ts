import { computed, effectScope, getCurrentInstance, onBeforeUnmount, ref, watch, type ComputedRef, type Ref } from 'vue'
import type { AssistantSize, AssistantViewport } from '@/utils/assistant'
import { PATROL_TRACK_MIN_WIDTH, computePatrolTrack, type WalkMotionState } from '@/pet/walkController'
import type { XiaoxiPatrolTurnKind } from '@/config/xiaoxiPatrol'
import { PET_PATROL_STATES, type PetPatrolStateId } from '@/pet/PetAnimationFSM'
import {
  XIAOXI_AUTONOMY_RULES,
  XIAOXI_AUTONOMY_STATES,
  XiaoxiAutonomyController,
  type XiaoxiAutonomyAction,
  type XiaoxiAutonomySnapshot,
  type XiaoxiAutonomyState,
  type XiaoxiBakedFacing,
} from '@/composables/pet/xiaoxiAutonomy'
import {
  ASSISTANT_PAT_BUBBLE_MS,
  ASSISTANT_PAT_COOLDOWN_MS,
  ASSISTANT_PET_DEFAULT_Y_RATIO,
  ASSISTANT_PET_DOCK_BREAKPOINT,
  ASSISTANT_PET_SLEEP_AFTER_MS,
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
  /** 休息/睡眠/休闲模式：进入 REST 状态（暂停巡逻，播 rest 帧）。 */
  resting?: () => boolean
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
  /** 可注入时钟（历史兼容；rAF 帧时钟统一走 performance.now()）。 */
  now?: () => number
  speed?: number
  /** 可选速度倍率（如慢跑/冲刺巡逻）：在基础速度上动态乘以倍率，用于 12 帧桌宠的 run 状态。 */
  speedMultiplier?: () => number
  /** Canvas 接管巡逻时只提交停步/转向坐标，帧间位移交给合成层。 */
  paintPatrol?: (x: number, y: number) => boolean
  sleepAfterMs?: number
  patCooldownMs?: number
  patBubbleMs?: number
  /** 非边界静默驻留时长（ms）；兼容旧配置保留，自主行为以 IDLE 2–5s 随机等待为准。 */
  patrolIdleMs?: number
  /** 兼容旧配置保留：散步单帧间隔由自主行为帧配置（XIAOXI_AUTONOMY_ANIMATION_CONFIG）决定。 */
  patrolWalkFrameMs?: number
  /** 可注入随机数（单测控制 IDLE 等待、散步时长与方向选择）。 */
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
  /** 自主行为七态：IDLE / WALK_LEFT / WALK_RIGHT / TURN / DRAG / INTERACT / REST。 */
  autonomyState: Ref<XiaoxiAutonomyState>
  /** 当前自主行为动作（idle/walkLeft/walkRight/turnLeft/turnRight/...），与帧配置一致。 */
  autonomyAction: Ref<XiaoxiAutonomyAction>
  /** 当前帧键（按 穿搭×动作 配置的帧序列，与位移解耦）。 */
  autonomyFrameKey: Ref<string>
  /** 当前帧烘焙朝向（left/right/front）；用于验证禁止二次镜像。 */
  autonomyFrameFacing: Ref<XiaoxiBakedFacing | null>
  /** 状态朝向与当前帧烘焙朝向是否相反（仅诊断；渲染层不得再叠加翻转）。 */
  autonomyMirror: Ref<boolean>
  /** 本次散步剩余时间（ms，诊断交互恢复节奏）。 */
  autonomyWalkRemainingMs: Ref<number>
  /** 读取上一次自主行为完整快照（诊断/单测；不触发响应式更新）。 */
  getAutonomySnapshot: () => XiaoxiAutonomySnapshot | null
  /** 进入拖拽（最高优先级 DRAG）：停止巡逻与步频推进，仅更新位置。 */
  beginDrag: () => void
  /** 拖拽移动中：只同步位置到控制器（DRAG 不推进速度与步频）。 */
  moveDrag: (x: number, y: number) => void
  /** 拖拽结束：先回 IDLE，保持松手位置，并按需平滑吸附地面线（不强制回侧边栏）。 */
  endDrag: (x?: number, y?: number, options?: { snapToGround?: boolean }) => void
  /** 控制器是否处于 turn（边界转身 720ms，期间 vx=0、x 不动）。 */
  turnPause: Ref<boolean>
  /** 控制器实时速度（px/s，带符号；起步加速/近边界减速时为非满速小数）。 */
  patrolVx: Ref<number>
  /** 当前一次 walk 状态内累计真实位移（px，仅诊断；动画帧切换与位移解耦）。 */
  patrolDistanceAccumulated: Ref<number>
  /** 当前实际速度 / 基础速度（0..1，用于诊断起步与近边界减速曲线）。 */
  patrolSpeedFactor: Ref<number>
  /** 当前转身内部进度 0..1（诊断/兼容）。 */
  patrolTurnStageProgress: Ref<number>
  /** 控制器真实巡逻阶段（兼容旧值）：idle（含 IDLE 等待）/ walk / turn。 */
  patrolState: Ref<WalkMotionState>
  /** 独立巡逻状态：IDLE / WALK_LEFT / WALK_RIGHT / BUMP_TURN_LEFT / BUMP_TURN_RIGHT。 */
  patrolStateId: Ref<PetPatrolStateId>
  /** 当前行走帧的独立时间累加值（ms，由动画播放器按 dt 累计，与位移无关）。 */
  walkElapsedMs: Ref<number>
  /** 当前帧在帧时长内已播放时长（ms）。 */
  patrolWalkFrameElapsedMs: Ref<number>
  /** 当前帧时长（ms，来自帧配置）。 */
  patrolWalkFrameMs: Ref<number>
  /** WalkCycle 当前相位 [0, 1)；由帧序号与帧内进度计算，不读位移。 */
  walkPhase: Ref<number>
  /** 当前行走循环帧索引（显式同朝向帧数组，不混入转向帧）。 */
  walkFrameIndex: Ref<number>
  /** 当前巡逻帧键（walk_r_* / walk_l_* / turn_* / idle_*；与动画播放器一致）。 */
  walkFrameKey: Ref<string>
  track: Ref<{ left: number; right: number; y: number }>
  /** 诊断用：当前巡逻高度是否贴近视口最下方（不再用于停靠栏）。 */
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

/** rAF 帧时钟：优先 performance.now()（与 rAF 时间戳同一时间原点），缺失/非有限时回退回调时间戳。 */
function resolveFrameNowMs(rAFTimeMs: number, fallbackNow: () => number): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    const value = performance.now()
    if (Number.isFinite(value)) return value
  }
  if (Number.isFinite(rAFTimeMs) && rAFTimeMs > 0) return rAFTimeMs
  return fallbackNow()
}

/**
 * 小析桌宠状态机与自主行为（composable）。
 *
 * 分层（唯一事实源：composables/pet/xiaoxiAutonomy.ts）：
 * - 行为状态机：IDLE（随机等待 2–5s）↔ WALK_LEFT/WALK_RIGHT（随机散步 3–7s）↔ TURN（720ms）；
 *   拖拽 DRAG / 交互 INTERACT / 休息 REST 为高优先级覆盖，结束后回 IDLE；
 * - 移动层：x / 速度 / 180ms ease-out 起步 / 距边界 36px 减速至 35% / 平滑刹停 / 地面线吸附；
 * - 动画层：独立时间累加器按 穿搭×动作 帧配置推进（不使用 setInterval/setTimeout 切帧）；
 * - rAF 统一使用 performance.now() 计算 dt，并钳制 ≤50ms；页面隐藏/组件卸载/停止时取消 rAF，恢复时重置 lastTime。
 *
 * 该 composable 仍把状态映射到既有 MascotPetApi 的 ref 字段（x/y/direction/patrolStateId/walkFrameKey…），
 * 供可见 Canvas / 降级立绘 / 调试台沿用，不改动业务数据与接口。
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

    // ---- 页面可见性：隐藏时不移动、不进入睡眠，并取消 rAF ----
    const pageHidden = ref(typeof document !== 'undefined' ? document.hidden : false)
    const onVisibilityChange = () => {
      pageHidden.value = document.hidden
      if (pageHidden.value) cancelFrame()
    }
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange)

    // ---- 自由移动轨道（横向受侧栏轨道约束，纵向可在视口内任意高度） ----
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
    /** 视口内允许的最小/最大纵向站位（脚底对齐的 FAB 左上缘 y），不吸附底部停靠栏。 */
    const maxPatrolY = computed(() => {
      const viewportHeight = Math.max(1, options.viewport.value.height)
      return Math.max(ASSISTANT_PET_TRACK_MARGIN, viewportHeight - options.size.value.height - ASSISTANT_PET_TRACK_MARGIN)
    })
    /** 未指定锚点时的自由默认高度（页面中段偏下，仅作初始站位，不锁底）。 */
    const defaultPatrolY = computed(() => {
      const viewportHeight = Math.max(1, options.viewport.value.height)
      const rawMaxY = Math.max(0, viewportHeight - options.size.value.height)
      return Math.min(maxPatrolY.value, Math.max(ASSISTANT_PET_TRACK_MARGIN, Math.round(rawMaxY * ASSISTANT_PET_DEFAULT_Y_RATIO)))
    })
    /** 自主散步时保留的垂直站位；null 仅在外部尚未调用 setPatrolAnchor 时使用默认自由高度。 */
    const patrolY = ref<number | null>(null)
    const clampPatrolY = (value: number): number => {
      const maxY = maxPatrolY.value
      return Math.min(maxY, Math.max(ASSISTANT_PET_TRACK_MARGIN, value))
    }
    /** 当前巡逻脚底基线：用户在任意高度拖放/选择的位置，不强制回落页面底部。 */
    const track = computed(() => ({
      left: patrolBounds.value.minX,
      right: patrolBounds.value.maxX,
      y: patrolY.value === null ? defaultPatrolY.value : clampPatrolY(patrolY.value),
    }))
    /** 诊断用：当前位置是否贴近视口最下方（不再用于停靠栏显隐或主内容让位）。 */
    const patrolAtBottom = computed(() => y.value >= maxPatrolY.value - 0.5)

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
    const autonomyState = ref<XiaoxiAutonomyState>(XIAOXI_AUTONOMY_STATES.IDLE)
    const autonomyAction = ref<XiaoxiAutonomyAction>('idle')
    const autonomyFrameKey = ref('idle_1')
    const autonomyFrameFacing = ref<XiaoxiBakedFacing | null>(null)
    const autonomyMirror = ref(false)
    const autonomyWalkRemainingMs = ref(0)

    // ---- 自主行为内核：状态机 + 移动 + 朝向门控 + 帧动画（纯 TS，唯一事实源） ----
    const controller = new XiaoxiAutonomyController({
      x: x.value,
      groundY: track.value.y,
      bounds: { minX: track.value.left, maxX: track.value.right },
      outfit: outfit.value,
      speedPxPerSec: speed,
      random: options.random,
    })
    let lastSnapshot: XiaoxiAutonomySnapshot | null = null
    let lastSnapX = controller.positionX
    let distanceAccumulated = 0
    let dragActive = false

    function patrolStateIdFor(state: XiaoxiAutonomyState, facing: -1 | 1): PetPatrolStateId {
      if (state === XIAOXI_AUTONOMY_STATES.WALK_RIGHT) return PET_PATROL_STATES.WALK_RIGHT
      if (state === XIAOXI_AUTONOMY_STATES.WALK_LEFT) return PET_PATROL_STATES.WALK_LEFT
      if (state === XIAOXI_AUTONOMY_STATES.TURN) {
        // 转身期间 facing 仍为旧朝向：旧朝向右（+1）→ 右边界右转左；旧朝向左（-1）→ 左边界左转右。
        return facing > 0 ? PET_PATROL_STATES.BUMP_TURN_RIGHT : PET_PATROL_STATES.BUMP_TURN_LEFT
      }
      return PET_PATROL_STATES.IDLE
    }

    /** 将纯控制器快照同步到 Vue ref（仅在值变化时写入，避免每帧无意义触发渲染）。 */
    function syncAutonomyView(snap: XiaoxiAutonomySnapshot): void {
      lastSnapshot = snap
      const facing: -1 | 1 = snap.facing
      const state = snap.state
      const animation = snap.animation
      const motion = snap.motion
      if (autonomyState.value !== state) autonomyState.value = state
      if (direction.value !== facing) direction.value = facing
      const turning = state === XIAOXI_AUTONOMY_STATES.TURN
      if (turnPause.value !== turning) turnPause.value = turning
      const motionState: WalkMotionState =
        state === XIAOXI_AUTONOMY_STATES.WALK_LEFT || state === XIAOXI_AUTONOMY_STATES.WALK_RIGHT
          ? 'walk'
          : turning
            ? 'turn'
            : 'idle'
      if (patrolState.value !== motionState) patrolState.value = motionState
      const stateId = patrolStateIdFor(state, facing)
      if (patrolStateId.value !== stateId) patrolStateId.value = stateId
      if (autonomyAction.value !== animation.action) autonomyAction.value = animation.action
      if (autonomyFrameKey.value !== animation.frameKey) autonomyFrameKey.value = animation.frameKey
      if (autonomyFrameFacing.value !== snap.frameFacing) autonomyFrameFacing.value = snap.frameFacing
      if (autonomyMirror.value !== snap.frameMirror) autonomyMirror.value = snap.frameMirror
      if (autonomyWalkRemainingMs.value !== snap.walkRemainingMs) {
        autonomyWalkRemainingMs.value = snap.walkRemainingMs
      }
      // 行走相位完全由独立帧时钟决定：frameIndex * frameMs + 帧内已播放时间，不读取位移。
      const isWalkAction = animation.action === 'walkLeft' || animation.action === 'walkRight'
      const elapsed = isWalkAction
        ? animation.frameIndex * animation.frameMs + animation.elapsedInFrameMs
        : animation.elapsedInFrameMs
      if (Math.abs(walkElapsedMs.value - elapsed) > 1e-3) walkElapsedMs.value = elapsed
      if (Math.abs(patrolWalkFrameElapsedMs.value - animation.elapsedInFrameMs) > 1e-3) {
        patrolWalkFrameElapsedMs.value = animation.elapsedInFrameMs
      }
      if (patrolWalkFrameMs.value !== animation.frameMs) patrolWalkFrameMs.value = animation.frameMs
      const phase = ((animation.frameIndex + Math.min(1, animation.elapsedInFrameMs / Math.max(1, animation.frameMs)))
        / Math.max(1, animation.frameCount)) % 1
      if (Math.abs(walkPhase.value - phase) > 1e-4) walkPhase.value = phase
      if (walkFrameIndex.value !== animation.frameIndex) walkFrameIndex.value = animation.frameIndex
      if (walkFrameKey.value !== animation.frameKey) walkFrameKey.value = animation.frameKey
      if (Math.abs(patrolVx.value - motion.vx) > 1e-3) patrolVx.value = motion.vx
      const dx = Math.abs(motion.x - lastSnapX)
      lastSnapX = motion.x
      if (!isWalkAction) distanceAccumulated = 0
      else distanceAccumulated += dx
      if (Math.abs(patrolDistanceAccumulated.value - distanceAccumulated) > 1e-3) {
        patrolDistanceAccumulated.value = distanceAccumulated
      }
      if (Math.abs(patrolSpeedFactor.value - motion.speedFactor) > 1e-3) patrolSpeedFactor.value = motion.speedFactor
      const turnDurationMs = XIAOXI_AUTONOMY_RULES.turnDurationMs
      const turnProgress = turning
        ? Math.max(0, Math.min(1, 1 - snap.turnRemainingMs / Math.max(1, turnDurationMs)))
        : 0
      if (Math.abs(patrolTurnStageProgress.value - turnProgress) > 1e-4) patrolTurnStageProgress.value = turnProgress
      const targetX =
        state === XIAOXI_AUTONOMY_STATES.WALK_RIGHT
          ? patrolBounds.value.maxX
          : state === XIAOXI_AUTONOMY_STATES.WALK_LEFT
            ? patrolBounds.value.minX
            : null
      if (patrolTargetX.value !== targetX) patrolTargetX.value = targetX
      if (patrolStep.value !== 0) patrolStep.value = 0
      const turnKind: XiaoxiPatrolTurnKind | null = turning
        ? facing > 0 ? 'rightToLeft' : 'leftToRight'
        : null
      if (patrolTurnKind.value !== turnKind) patrolTurnKind.value = turnKind
      if (patrolTurnRemainingMs.value !== snap.turnRemainingMs) patrolTurnRemainingMs.value = snap.turnRemainingMs
      if (patrolIdleRemainingMs.value !== snap.idleRemainingMs) patrolIdleRemainingMs.value = snap.idleRemainingMs
    }

    /** 不推进时间，仅从控制器同步当前视图（初始化/事件式更新使用）。 */
    function syncFromController(): XiaoxiAutonomySnapshot {
      const snap = controller.update(0)
      syncAutonomyView(snap)
      return snap
    }

    const patrolMode = computed(() =>
      !hidden.value
      && !patrolSessionDismissed.value
      && isAssistantPatrolEnabled(patrolPreference.value, options.viewport.value.width, reducedMotion.value),
    )
    const thinkingActive = computed(() => Boolean(options.thinking?.()))
    const externalPaused = computed(() => Boolean(options.paused?.()))
    /** 巡逻循环是否应运行（交互暂停期间仍保留 rAF，以便状态机进入 INTERACT / 松手后吸附地面线）。 */
    const patrolLoopActive = computed(
      () =>
        patrolMode.value
        && !reducedMotion.value
        && !pageHidden.value
        && !thinkingActive.value,
    )
    const walking = computed(
      () =>
        patrolLoopActive.value
        && !externalPaused.value,
    )
    // 自动与手动巡逻都持续往返，关闭散步后才恢复空闲归边。
    const autoCollapseSuppressed = computed(() => patrolMode.value)
    const trackTooNarrow = computed(() => patrolBounds.value.trackWidth < PATROL_TRACK_MIN_WIDTH)

    /** 外部交互/拖拽/休息/窄轨等原因统一同步进状态机（高优先级覆盖，不直接停表）。 */
    function applyExternalState(): void {
      // 休息/睡眠模式（REST）优先于普通交互暂停：避免 activityMode 同时触发 externalPaused
      // 把状态压成 INTERACT 并冻结 rest 帧动画（REST 状态下动画应继续播放 rest 帧）。
      const restingActive = Boolean(options.resting?.())
      controller.setRest(restingActive)
      const interacting =
        !patrolMode.value
        || pageHidden.value
        || reducedMotion.value
        || thinkingActive.value
        || trackTooNarrow.value
        || (externalPaused.value && !dragActive && !restingActive)
      controller.setInteraction(interacting)
    }

    // ---- 行为状态与交互覆盖（react/happy） ----
    const override = ref<'react' | 'happy' | null>(null)
    const sleeping = ref(false)
    let reactTimer: number | undefined
    let happyTimer: number | undefined
    let sleepTimer: number | undefined
    const state = computed<MascotPetState>(() => {
      if (override.value) return override.value
      if (thinkingActive.value) return 'thinking'
      if (
        walking.value
        && (autonomyState.value === XIAOXI_AUTONOMY_STATES.WALK_LEFT
          || autonomyState.value === XIAOXI_AUTONOMY_STATES.WALK_RIGHT
          || autonomyState.value === XIAOXI_AUTONOMY_STATES.TURN)
      ) {
        return 'walk'
      }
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

    // ---- 自主巡逻 rAF 循环（performance.now() + dt ≤ 50ms） ----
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
      // 页面重新可见/恢复巡逻时重置 lastTime，避免跨隐藏区间累计大 dt。
      lastFrame = 0
    }
    function scheduleFrame() {
      if (rafId === undefined && patrolLoopActive.value) rafId = requestAnimationFrame(frame)
    }
    function frame(_timestamp: number) {
      rafId = undefined
      if (!patrolLoopActive.value) {
        lastFrame = 0
        return
      }
      const stamp = resolveFrameNowMs(_timestamp, now)
      if (!lastFrame) lastFrame = stamp
      const rawDeltaMs = Math.max(0, stamp - lastFrame)
      const dtMs = Math.min(rawDeltaMs, XIAOXI_AUTONOMY_RULES.maxDeltaMs)
      lastFrame = stamp
      applyExternalState()
      advance(dtMs)
      scheduleFrame()
    }
    function advance(dtMs: number) {
      const multiplier = Math.min(2, Math.max(0.25, options.speedMultiplier?.() ?? 1))
      controller.setSpeed(speed * multiplier)
      const snap = controller.update(dtMs)
      syncAutonomyView(snap)
      y.value = snap.motion.y
      if (options.paintPatrol?.(snap.motion.x, snap.motion.y)) {
        paintedX = snap.motion.x
        return
      }
      paintedX = undefined
      x.value = snap.motion.x
    }

    function clampToTrack() {
      if (patrolY.value !== null) {
        patrolY.value = clampPatrolY(patrolY.value)
      }
      const { left, right, y: railY } = track.value
      // 刷新边界立即钳位；y 保持当前巡逻高度（拖拽吸附进行中由控制器继续缓动）。
      controller.setBounds({ minX: left, maxX: right }, railY)
      const snap = syncFromController()
      if (patrolMode.value && !externalPaused.value && !dragActive) options.paintPatrol?.(snap.motion.x, snap.motion.y)
      if (snap.motion.x !== x.value) x.value = snap.motion.x
      y.value = snap.motion.y
    }
    watch(
      patrolLoopActive,
      (on) => {
        if (on) {
          lastFrame = 0
          applyExternalState()
          clampToTrack()
          scheduleFrame()
        } else {
          cancelFrame()
          applyExternalState()
          // 页面隐藏/减少动态/停止巡逻时 rAF 已取消：立刻同步一次七态视图，保证交互态可观测一致。
          if (!dragActive) syncFromController()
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
    watch(outfit, (next) => {
      controller.setOutfit(next)
      syncFromController()
    })

    watch(
      [
        externalPaused,
        thinkingActive,
        patrolMode,
        reducedMotion,
        trackTooNarrow,
        () => Boolean(options.resting?.()),
      ],
      () => {
        // 交互/暂停/休息/窄轨切换立即反映到七态状态机与响应式视图，不等下一次 rAF 帧。
        applyExternalState()
        if (!dragActive) syncFromController()
        if (patrolLoopActive.value) scheduleFrame()
      },
      { flush: 'sync' },
    )

    function refreshBounds(left?: number) {
      commitPatrol()
      // 事件式刷新：参数优先（placement 在 resize/侧栏 ResizeObserver 中传入原始 .main.left），
      // 否则调用 options.sidebarRight() 读取一次并缓存；rAF 内只读 computed 缓存。
      const nextSidebarRight = typeof left === 'number' && Number.isFinite(left) ? Math.max(0, left) : readSidebarRight()
      if (sidebarRightValue.value !== nextSidebarRight) sidebarRightValue.value = nextSidebarRight
      clampToTrack()
      if (patrolLoopActive.value) scheduleFrame()
    }

    /** 拖拽开始：立即进入 DRAG（最高优先级），冻结步频与巡逻，只更新位置。 */
    function beginDrag() {
      commitPatrol()
      dragActive = true
      paintedX = undefined
      controller.setInteraction(false)
      controller.startDrag(x.value, y.value)
      const snap = controller.update(0)
      syncAutonomyView(snap)
      y.value = snap.motion.y
    }

    /** 拖拽移动中：仅同步位置到控制器（DRAG 状态不推进速度、加速度与步频）。 */
    function moveDrag(nextX: number, nextY: number) {
      if (!dragActive) return
      controller.moveDrag(nextX, nextY)
      const snap = controller.update(0)
      syncAutonomyView(snap)
      x.value = snap.motion.x
      y.value = snap.motion.y
    }

    /**
     * 拖拽结束：先进入 IDLE、保持松手位置；仅显式 snapToGround 时平滑回到当前巡逻高度（180ms ease-out）；不强制回侧边栏。
     * snapToGround=false 用于任意位置自由落点（不吸附任何地面/底部轨道）。
     */
    function endDrag(nextX?: number, nextY?: number, endOptions: { snapToGround?: boolean } = {}) {
      commitPatrol()
      dragActive = false
      paintedX = undefined
      const groundY = track.value.y
      const targetX = typeof nextX === 'number' && Number.isFinite(nextX) ? nextX : x.value
      const targetY = typeof nextY === 'number' && Number.isFinite(nextY) ? nextY : y.value
      controller.setInteraction(false)
      controller.setPosition(targetX, targetY)
      const snapToGround = endOptions.snapToGround !== false && Math.abs(targetY - groundY) > 0.5
      controller.endDrag(targetX, targetY, { snapToGround })
      const snap = syncFromController()
      x.value = snap.motion.x
      y.value = snap.motion.y
      if (patrolMode.value && !externalPaused.value) options.paintPatrol?.(snap.motion.x, snap.motion.y)
      if (patrolLoopActive.value) scheduleFrame()
    }

    /**
     * 进入/恢复巡逻锚点（启动恢复、开启散步、拖拽松手、缩放等非吸附场景）：
     * 保持锚点 x（钳制入轨道）与传入的自由高度 y（仅钳制在视口内），不播放吸附动画、不回落底部。
     */
    function setPatrolAnchor(anchorX?: number, anchorY?: number) {
      if (typeof anchorY === 'number' && Number.isFinite(anchorY)) {
        patrolY.value = clampPatrolY(anchorY)
      } else if (patrolY.value !== null) {
        patrolY.value = clampPatrolY(patrolY.value)
      }
      const targetX = typeof anchorX === 'number' && Number.isFinite(anchorX) ? anchorX : x.value
      const { left, right, y: groundY } = track.value
      controller.setInteraction(false)
      controller.setBounds({ minX: left, maxX: right }, groundY)
      controller.setPosition(targetX, groundY)
      dragActive = false // 自由落点也会结束拖拽，恢复后续悬停与面板暂停。
      controller.endDrag(targetX, groundY, { snapToGround: false })
      const snap = syncFromController()
      x.value = snap.motion.x
      y.value = snap.motion.y
      if (patrolMode.value && !externalPaused.value) options.paintPatrol?.(snap.motion.x, snap.motion.y)
      if (patrolLoopActive.value) scheduleFrame()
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
      autonomyState,
      autonomyAction,
      autonomyFrameKey,
      autonomyFrameFacing,
      autonomyMirror,
      autonomyWalkRemainingMs,
      getAutonomySnapshot: () => lastSnapshot,
      beginDrag,
      moveDrag,
      endDrag,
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
