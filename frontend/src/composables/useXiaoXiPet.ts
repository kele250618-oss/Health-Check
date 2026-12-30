import { computed, getCurrentInstance, nextTick, onBeforeUnmount, ref, watch, type ComputedRef, type Ref } from 'vue'
import { useMascotPet, type MascotPetApi } from '@/composables/useMascotPet'
import {
  isClarifyingQuestion,
  loadXiaoXiPetActivityMode,
  normalizeXiaoXiPetActivityMode,
  saveXiaoXiPetActivityMode,
  shouldFollowPointTip,
  type XiaoXiPetActivityMode,
} from '@/config/xiaoxiFrames'
import {
  XIAO_XI_64_FRAME_IDS,
  XIAO_XI_64_FRAME_MAP,
  XIAO_XI_64_LOOPS,
  getXiaoXiFramePreset,
  loadXiaoXiFramePreset,
  normalizeXiaoXi64Frame,
  normalizeXiaoXiFramePreset,
  saveXiaoXiFramePreset,
  type XiaoXi64LoopName,
  type XiaoXiFrame64Key,
  type XiaoXiFrame64Meta,
  type XiaoXiFramePresetId,
} from '@/config/xiaoxiFrames64'
import {
  XIAO_XI_WARDROBE_OUTFIT_LIST,
  loadXiaoXiWardrobeManual,
  loadXiaoXiWardrobeOutfit,
  normalizeXiaoXiWardrobeAction,
  normalizeXiaoXiWardrobeOutfit,
  preloadXiaoXiWardrobeOutfit,
  saveXiaoXiWardrobeManual,
  saveXiaoXiWardrobeOutfit,
  suggestXiaoXiWardrobeOutfit,
  xiaoXiWardrobeFrame,
  xiaoXiWardrobeOutfitMeta,
  type XiaoXiPreloadHandle,
  type XiaoXiWardrobeFrameMeta,
  type XiaoXiWardrobeLookupAction,
  type XiaoXiWardrobeOutfit,
  type XiaoXiWardrobeOutfitMeta,
  type XiaoXiWardrobeSuggestionContext,
} from '@/config/xiaoxiWardrobe'

export type XiaoXiPetFrame = XiaoXiFrame64Key
export type {
  XiaoXiWardrobeLookupAction,
  XiaoXiWardrobeOutfit,
  XiaoXiWardrobeOutfitMeta,
  XiaoXiWardrobeSuggestionContext,
}
import {
  ASSISTANT_DRAG_THRESHOLD,
  ASSISTANT_FAB_MARGIN,
  clampAssistantPosition,
  loadAssistantPosition,
  saveAssistantPosition,
  snapAssistantPosition,
  type AssistantPosition,
  type AssistantSize,
  type AssistantViewport,
} from '@/utils/assistant'
import {
  ASSISTANT_ALARM_BUBBLE_MS,
  ASSISTANT_EDGE_TAB_SIZE,
  ASSISTANT_HOVER_BUBBLE_COOLDOWN_MS,
  ASSISTANT_HOVER_BUBBLE_MS,
  ASSISTANT_PAT_BUBBLE_MS,
  ASSISTANT_PAT_COOLDOWN_MS,
  ASSISTANT_PET_BASE_SIZE,
  ASSISTANT_PET_COMPACT_SIZE,
  ASSISTANT_PET_ALARM_STORAGE_KEY,
  ASSISTANT_PET_SCALE_STORAGE_KEY,
  ASSISTANT_PET_SLEEP_AFTER_MS,
  ASSISTANT_PET_TOP_TIER_STORAGE_KEY,
  ASSISTANT_PET_WALK_SPEED,
  ASSISTANT_PET_TRACK_BOTTOM,
  ASSISTANT_PET_TRACK_MARGIN,
  assistantClickGreetingText,
  assistantHoverBubbleText,
  assistantPatBubbleText,
  MASCOT_SLEEP_BUBBLE_TEXT,
  formatAssistantPetAlarmTime,
  isAssistantPatrolEnabled,
  loadAssistantAlwaysOnTop,
  loadAssistantPetAlarm,
  loadAssistantPetLastX,
  loadAssistantPetScale,
  nextAssistantAlarmAt,
  normalizeAssistantPetAlarm,
  normalizeAssistantPetScale,
  saveAssistantAlwaysOnTop,
  saveAssistantPetAlarm,
  saveAssistantPetLastX,
  saveAssistantPetScale,
  type AssistantOutfitId,
  type AssistantPatrolPreference,
  type AssistantPetAlarm,
  type AssistantPetScale,
  type MascotPetState,
} from '@/utils/assistantWardrobe'
import {
  PET_BEHAVIOR_INTERRUPTS,
  createPetBehaviorMachine,
  type PetBehaviorActionId,
  type PetBehaviorDirective,
  type PetBehaviorMachine,
  type PetBehaviorSnapshot,
  type PetBehaviorState,
} from '@/utils/petBehavior'

export type XiaoXiPetBubbleKind = 'hover' | 'pat' | 'alarm' | 'info' | 'chat' | 'care' | 'cheer'

export interface XiaoXiTransitionOptions {
  /** 当前帧保持时长（ms）；缺省取该帧默认时长。 */
  durationMs?: number
  /** 最短停留时长（ms，建议反应帧 600–1200ms）；窗口内默认排队不硬切。 */
  minHoldMs?: number
  /** true 立即打断当前帧/队列；默认 false 遵循最短停留并排队。 */
  interrupt?: boolean
  /** 桥接链：true 使用默认桥接（fall_air→dizzy_spin→pant_bend、pant_bend→drink_bottle），或显式指定后续帧。 */
  bridge?: boolean | Array<XiaoXiPetFrame | string>
  /** false 等价于 interrupt=true。 */
  queue?: boolean
}

export interface XiaoXiPetOptions {
  /** 抽屉（或互动弹层等外部浮层）打开时暂停散步并隐藏桌宠。 */
  drawerOpen?: () => boolean
  /** 仅主抽屉是否打开（用于单击/双击判定；互动弹层打开不算主菜单已开）。 */
  panelOpen?: () => boolean
  thinking?: () => boolean
  /** 外部澄清状态（如抽屉正在等待用户补充信息）；与内置问题含糊度判断取或。 */
  clarifying?: () => boolean
  onOpenMain?: () => void
  onCloseMain?: () => void
  onCompanion?: () => void
  /** 指针按下：父级清空自动归边与互动倒计时。 */
  onPointerDown?: () => void
  onDragStart?: () => void
  onDragEnd?: () => void
  onMenuOpen?: () => void
  onMenuClose?: () => void
  onAlarmOpen?: () => void
  onAlarmClose?: () => void
  onInteract?: () => void
  onDock?: () => void
  onHide?: () => void
  onRestored?: () => void
  onAlarmFire?: (alarm: AssistantPetAlarm) => void
  onAlwaysOnTop?: (on: boolean) => void
  now?: () => number
}

export interface XiaoXiPetApi extends Omit<MascotPetApi, 'outfit' | 'outfitConfig' | 'outfits' | 'setOutfit'> {
  scale: Ref<AssistantPetScale>
  size: Ref<AssistantSize>
  baseSize: Ref<number>
  position: Ref<AssistantPosition>
  viewport: Ref<AssistantViewport>
  visualPosition: Ref<AssistantPosition>
  visualSize: Ref<AssistantSize>
  edgeTab: Ref<boolean>
  dragging: Ref<boolean>
  hovering: Ref<boolean>
  /** 散步节奏中的自然停步（短巡逻 → idle 呼吸 → 继续巡逻）。 */
  patrolIdle: Ref<boolean>
  fabStyle: Ref<Record<string, string>>
  fabDocked: Ref<boolean>
  fabClassNames: Ref<Record<string, boolean>>
  blushing: Ref<boolean>
  overlayState: Ref<MascotPetState>
  /** 64 帧（8×8）动作图当前帧语义键（单一事实源），如 idle / walk_1..4 / greet_talk / pom_cheer 等。 */
  frame: Ref<XiaoXiPetFrame>
  /** 当前帧完整元数据（行优先序号、320×320 PNG 路径、时长、最短停留、阴影/离地档位等）。 */
  frameMeta: ComputedRef<XiaoXiFrame64Meta>
  frameStates: readonly XiaoXiPetFrame[]
  /** 行为大脑（纯 TS utils/petBehavior.ts）：自动闲置动作与提醒打断的状态 / 当前意图。 */
  behaviorState: Ref<PetBehaviorState>
  behaviorAction: Ref<PetBehaviorActionId | null>
  behaviorPose: ComputedRef<string | null>
  behaviorDirective: Ref<PetBehaviorDirective | null>
  behaviorSnapshot: () => PetBehaviorSnapshot | null
  behaviorForceAuto: () => PetBehaviorDirective | null
  /** 天气/待办提醒高优先级打断（文案映射见 utils/petBehavior.ts）。 */
  interruptReminder: (payload: {
    kind: 'reminder-weather' | 'reminder-todo'
    weather?: string | null
    todoCount?: number
    message?: string | null
  }) => PetBehaviorDirective | null
  /** 新 4 套穿搭（sport / casual / study / rest）单一事实源：持久化到 localStorage。 */
  outfit: Ref<XiaoXiWardrobeOutfit>
  outfitConfig: ComputedRef<XiaoXiWardrobeOutfitMeta>
  outfits: typeof XIAO_XI_WARDROBE_OUTFIT_LIST
  /** 手动切换穿搭（持久化，手动选择后不再被上下文自动建议覆盖）。 */
  setOutfit: (outfit: string, options?: { manual?: boolean; silent?: boolean }) => void
  wardrobeOutfit: Ref<XiaoXiWardrobeOutfit>
  wardrobeOutfitConfig: ComputedRef<XiaoXiWardrobeOutfitMeta>
  wardrobeOutfits: typeof XIAO_XI_WARDROBE_OUTFIT_LIST
  /** 是否已由用户手动选择过穿搭（手动优先于自动建议）。 */
  wardrobeManual: Ref<boolean>
  setWardrobeOutfit: (outfit: string, options?: { manual?: boolean; silent?: boolean }) => void
  /** 上下文自动建议穿搭：手动选择后直接保持当前穿搭。 */
  suggestWardrobeOutfit: (
    context: XiaoXiWardrobeSuggestionContext | string,
    options?: { silent?: boolean },
  ) => XiaoXiWardrobeOutfit
  /** 当前对外 16 动作语义键（sleep 为 rest/f15 安全别名）。 */
  wardrobeAction: ComputedRef<XiaoXiWardrobeLookupAction>
  /** 当前对外穿搭帧元数据（webp/png 路径、脚底基线画布、时长、阴影/离地档位、桥接帧等）。 */
  wardrobeFrame: ComputedRef<XiaoXiWardrobeFrameMeta>
  /** 「穿搭与帧预设」当前选择（auto/calm/walking/focus/cheer/rest），持久化到 localStorage。 */
  framePreset: Ref<XiaoXiFramePresetId>
  setFramePreset: (preset: XiaoXiFramePresetId | string) => void
  /** 过渡到指定 64 帧状态：带最短停留保护、可选桥接帧（fall_air→dizzy_spin→pant_bend、pant_bend→drink_bottle）与排队。 */
  transitionTo: (nextState: XiaoXiPetFrame | string, opts?: XiaoXiTransitionOptions) => void
  /** 拖拽松手后的重力回弹到底部停靠动画进行中。 */
  settling: Ref<boolean>
  /** 重力落地瞬间的 1 次微回弹动画触发。 */
  landing: Ref<boolean>
  /** 从睡眠/休息唤醒的短暂苏醒过渡中（期间暂停巡逻）。 */
  waking: Ref<boolean>
  /** 自主眨眼触发信号：递增即让渲染层立即眨一次眼（pat / hover 唤醒等反应耦合）。 */
  blinkSignal: Ref<number>
  triggerBlink: () => void
  /** 运动后 / 低分 / 高负荷 / 冲刺结束 / 高处落地后的喘气恢复态；到点自动缓回平静呼吸。 */
  panting: Ref<boolean>
  /** 记录一次戳一戳；2 秒内累计 >= 5 次触发 dizzy 并返回 true。 */
  registerPoke: () => boolean
  triggerDizzySpin: (message?: string) => void
  activityMode: Ref<XiaoXiPetActivityMode>
  sprintMode: Ref<boolean>
  setActivityMode: (mode: XiaoXiPetActivityMode | string, options?: { silent?: boolean }) => void
  toggleLeisureMode: () => void
  toggleRestMode: () => void
  setSprintMode: (on: boolean) => void
  playCue: (frame: XiaoXiPetFrame | string, durationMs?: number) => void
  playCues: (
    cues: Array<{ frame: XiaoXiPetFrame | string; durationMs?: number; minHoldMs?: number }>,
    options?: { interrupt?: boolean },
  ) => void
  clearCues: () => void
  finishChatRequest: () => void
  triggerGreet: (message?: string) => void
  triggerAiThinking: (clarifying?: boolean) => void
  triggerChatSubmit: (question: string) => void
  triggerChatResponse: (reply: unknown, options?: { pointTip?: boolean; source?: string }) => void
  triggerHappy: (message?: string) => void
  triggerPointTip: (message?: string) => void
  triggerAlert: (message?: string) => void
  triggerExhausted: (message?: string) => void
  triggerHydrate: (message?: string) => void
  triggerCheckInDone: (message?: string) => void
  triggerReportReady: (message?: string) => void
  triggerLowScore: (message?: string) => void
  triggerHeavyLoad: (message?: string) => void
  dismissBubble: () => void
  bubbleVisible: Ref<boolean>
  bubbleText: Ref<string>
  bubbleKind: Ref<XiaoXiPetBubbleKind>
  bubbleStyle: Ref<Record<string, string>>
  menuOpen: Ref<boolean>
  menuX: Ref<number>
  menuY: Ref<number>
  alwaysOnTop: Ref<boolean>
  alarm: Ref<AssistantPetAlarm | null>
  alarmDialogOpen: Ref<boolean>
  alarmNow: Ref<number>
  alarmText: Ref<string>
  notificationState: Ref<'unsupported' | NotificationPermission>
  setFabElement: (el: HTMLElement | null) => void
  canvasMotion: {
    enabled: boolean
    patrolX?: number
    align: (x: number, y: number) => void
  }
  setMenuElement: (el: HTMLElement | null) => void
  setAlarmDialogElement: (el: HTMLElement | null) => void
  onPointerDown: (event: PointerEvent) => void
  onClick: (event?: MouseEvent) => void
  onTouchEnd: (event: TouchEvent) => void
  onHoverStart: () => void
  onHoverEnd: () => void
  onFocus: () => void
  onBlur: () => void
  focusPet: () => void
  setScale: (scale: AssistantPetScale) => void
  togglePatrolMode: () => void
  collapseToEdge: () => void
  returnFromEdge: () => void
  dockToCorner: () => Promise<void>
  hidePet: () => void
  restorePet: () => void
  openMenu: (event?: { clientX?: number; clientY?: number }) => void
  closeMenu: () => void
  openAlarmDialog: () => void
  closeAlarmDialog: () => void
  setAlarmInMinutes: (minutes: number, label?: string) => AssistantPetAlarm | null
  setAlarmAtTime: (hhmm: string, label?: string) => AssistantPetAlarm | null
  clearAlarm: () => void
  requestNotificationPermission: () => Promise<'unsupported' | NotificationPermission>
  toggleAlwaysOnTop: () => void
  setAlwaysOnTop: (on: boolean) => void
  dispose: () => void
}

const EDGE_TAB = ASSISTANT_EDGE_TAB_SIZE

/**
 * 小析桌宠交互总控：状态机/巡逻（复用 useMascotPet）+ 悬浮定位与 GPU 缩放 + 拖拽 + 右键菜单
 * + 闹钟 + 悬停/摸摸头气泡 + 最上层显示。全部为前端 UI/偏好，不触达业务接口与数据。
 */
export function useXiaoXiPet(options: XiaoXiPetOptions = {}): XiaoXiPetApi {
  const now = options.now ?? (() => Date.now())
  let disposed = false
  /** 页面不可见（后台标签页）时暂停行为定时器、帧循环与巡逻；回前台按剩余时长续跑。 */
  const pageHidden = ref(typeof document !== 'undefined' ? document.hidden : false)

  // ---------------------------------------------------------------- 视口与缩放
  const viewport = ref<AssistantViewport>({
    width: typeof window === 'undefined' ? 1024 : window.innerWidth || 1024,
    height: typeof window === 'undefined' ? 768 : window.innerHeight || 768,
  })
  const scale = ref<AssistantPetScale>(loadAssistantPetScale())
  const baseSize = computed(() => (viewport.value.width <= 480 ? ASSISTANT_PET_COMPACT_SIZE : ASSISTANT_PET_BASE_SIZE))
  const size = computed<AssistantSize>(() => ({
    width: Math.round(baseSize.value * scale.value),
    height: Math.round(baseSize.value * scale.value),
  }))

  // ---------------------------------------------------------------- 位置（顶部左缘坐标）与拖拽
  const initialSize = size.value
  const initialSaved = loadAssistantPosition()
  const initialFallback: AssistantPosition = {
    x: viewport.value.width - initialSize.width,
    y: viewport.value.height - initialSize.height - 12,
  }
  const persistedLastX = loadAssistantPetLastX()
  const initialPosition: AssistantPosition =
    initialSaved ?? (persistedLastX !== null ? { x: persistedLastX, y: initialFallback.y } : initialFallback)
  const position = ref<AssistantPosition>(
    clampAssistantPosition(initialPosition, initialSize, viewport.value, 0),
  )
  const edgeTab = ref(false)
  /** 非巡逻模式下用户给小析选定的原始站位；贴边箭头/打开面板都不能覆盖它。 */
  const homePosition = ref<AssistantPosition>({ ...position.value })
  /** 侧边箭头最近一次停留的高度；独立于小析本体站位记忆。 */
  let lastEdgeY: number | null = null
  const dragging = ref(false)
  /** 松手后的重力落到底部停靠栏动画中（含回弹）。 */
  const settling = ref(false)
  const pressed = ref(false)
  const hovering = ref(false)
  let fabEl: HTMLElement | null = null
  const canvasMotion: XiaoXiPetApi['canvasMotion'] = {
    enabled: false,
    align(x, y) {
      if (fabEl && !edgeTab.value) {
        // 写入 CSS 变量，供 fabStyle 的编译期 transform 模板引用：
        // 组件因帧号/文案重渲染时 Vue 只会重新套用同一个 var() 模板，不会用陈旧 base.x 覆盖逐帧位移。
        fabEl.style.setProperty('--xiaoxi-pet-x', `${x}px`)
        fabEl.style.setProperty('--xiaoxi-pet-y', `${y}px`)
        fabEl.style.transform = `translate3d(var(--xiaoxi-pet-x), var(--xiaoxi-pet-y), 0) scale(${scale.value})`
      }
    },
  }
  let menuEl: HTMLElement | null = null
  let alarmDialogEl: HTMLElement | null = null

  function petTrackLeft(): number {
    if (typeof document === 'undefined') return ASSISTANT_PET_TRACK_MARGIN
    const main = document.querySelector('.main') as HTMLElement | null
    const rect = main?.getBoundingClientRect()
    if (rect && Number.isFinite(rect.left) && rect.left > 0) return Math.ceil(rect.left) + ASSISTANT_PET_TRACK_MARGIN
    return ASSISTANT_PET_TRACK_MARGIN
  }

  // ---------------------------------------------------------------- 菜单 / 闹钟 / 最上层状态（先声明供 paused 使用）
  const menuOpen = ref(false)
  const menuX = ref(0)
  const menuY = ref(0)
  const alarmDialogOpen = ref(false)
  const alarm = ref<AssistantPetAlarm | null>(loadAssistantPetAlarm(now()))
  const alarmNow = ref(now())
  const alwaysOnTop = ref(loadAssistantAlwaysOnTop())
  const initialNotificationCtor = (globalThis as { Notification?: typeof Notification }).Notification
  const notificationState = ref<'unsupported' | NotificationPermission>(
    typeof initialNotificationCtor === 'function' ? initialNotificationCtor.permission : 'unsupported',
  )
  let alarmTimer: number | undefined
  let alarmTickTimer: number | undefined
  let bubbleTimer: number | undefined
  let clickFlashTimer: number | undefined
  let lastXSaveTimer: number | undefined
  const LAST_X_SAVE_DEBOUNCE_MS = 350

  // 手动「运动休闲 / 休息模式」持久偏好（与散步模式互斥，切换散步时自动让位）。
  const activityMode = ref<XiaoXiPetActivityMode>(loadXiaoXiPetActivityMode())
  // 慢跑/冲刺巡逻：可由外部事件或测试切换；开启时巡逻速度提升且使用 run 帧。
  const sprintMode = ref(false)
  /** 悬停/聚焦离开后延迟 150ms 才恢复散步，避免鼠标掠过边缘时巡逻抖动闪烁。 */
  const hoverPatrolHold = ref(false)
  const HOVER_LEAVE_DEBOUNCE_MS = 150
  let hoverLeaveTimer: number | undefined
  /** 从睡眠/休息唤醒的短暂过渡（哈欠/苏醒），期间暂停巡逻，过渡结束后再恢复 idle/walk。 */
  const waking = ref(false)
  const WAKE_TRANSITION_MS = 520
  let wakeTimer: number | undefined
  /** 自主眨眼反应信号（递增触发一次眨眼）与运动后喘气恢复态。 */
  const blinkSignal = ref(0)
  function triggerBlink(): void {
    if (disposed) return
    blinkSignal.value += 1
  }
  const panting = ref(false)
  const PANT_RECOVERY_MS = 3000
  let pantingTimer: number | undefined
  function clearPantingTimer(): void {
    if (pantingTimer !== undefined && typeof window !== 'undefined') {
      window.clearTimeout(pantingTimer)
    }
    pantingTimer = undefined
  }
  function stopPantingRecovery(): void {
    clearPantingTimer()
    panting.value = false
  }
  function triggerPantingRecovery(durationMs = PANT_RECOVERY_MS): void {
    if (disposed || base.reducedMotion.value || typeof window === 'undefined') return
    clearPantingTimer()
    panting.value = true
    pantingTimer = window.setTimeout(() => {
      pantingTimer = undefined
      panting.value = false
    }, durationMs)
  }
  /** 散步节奏：短巡逻后自然停步（idle 呼吸），再继续巡逻；交互/菜单/抽屉期间不推进。 */
  const patrolIdle = ref(false)
  const PATROL_WALK_MS = 4200
  const PATROL_IDLE_MS = 6500
  let patrolWalkTimer: number | undefined
  let patrolIdleTimer: number | undefined

  /** 交互/外部浮层造成的暂停（不含自然停步）。 */
  const interactionPaused = computed(
    () =>
      Boolean(options.drawerOpen?.()) ||
      dragging.value ||
      settling.value ||
      pressed.value ||
      hoverPatrolHold.value ||
      menuOpen.value ||
      alarmDialogOpen.value ||
      edgeTab.value ||
      waking.value ||
      activityMode.value !== null,
  )

  const paused = computed(() => interactionPaused.value || patrolIdle.value)

  // ---------------------------------------------------------------- 桌宠基础状态机 / 巡逻 / 换装
  const base = useMascotPet({
    paintPatrol(x, y) {
      if (!canvasMotion.enabled || !fabEl) return false
      canvasMotion.patrolX = x
      canvasMotion.align(x, y)
      return true
    },
    viewport,
    size,
    paused: () => paused.value,
    thinking: options.thinking,
    trackLeft: petTrackLeft,
    speed: ASSISTANT_PET_WALK_SPEED,
    speedMultiplier: () => (sprintMode.value ? 1.45 : 1),
    sleepAfterMs: ASSISTANT_PET_SLEEP_AFTER_MS,
    patCooldownMs: ASSISTANT_PAT_COOLDOWN_MS,
    patBubbleMs: ASSISTANT_PAT_BUBBLE_MS,
  })

  // ---------------------------------------------------------------- 4 套穿搭（sport / casual / study / rest）
  const wardrobeOutfit = ref<XiaoXiWardrobeOutfit>(loadXiaoXiWardrobeOutfit())
  const wardrobeOutfitConfig = computed<XiaoXiWardrobeOutfitMeta>(() =>
    xiaoXiWardrobeOutfitMeta(wardrobeOutfit.value),
  )
  const wardrobeOutfits = XIAO_XI_WARDROBE_OUTFIT_LIST
  /** 手动选择后固定，不再被上下文自动建议覆盖；换新 localStorage key 后默认自动建议。 */
  const wardrobeManual = ref<boolean>(loadXiaoXiWardrobeManual())
  /** 仅预加载当前穿搭 16 帧；其他穿搭在切换/进入上下文时懒加载解码。 */
  let wardrobePreload: XiaoXiPreloadHandle | null = preloadXiaoXiWardrobeOutfit(wardrobeOutfit.value)
  function bindWardrobePreload(next: XiaoXiWardrobeOutfit): void {
    wardrobePreload?.dispose()
    wardrobePreload = preloadXiaoXiWardrobeOutfit(next)
  }
  if (typeof window !== 'undefined') {
    // 同步旧立绘/换装组件使用的 legacy 套装 ID，避免抽屉立绘与桌面精灵穿搭不一致。
    base.setOutfit(wardrobeOutfitConfig.value.legacyId)
  }
  function setWardrobeOutfit(
    outfit: string,
    outfitOptions: { manual?: boolean; silent?: boolean } = {},
  ): void {
    const normalized = normalizeXiaoXiWardrobeOutfit(outfit)
    const changed = normalized !== wardrobeOutfit.value
    wardrobeOutfit.value = normalized
    if (outfitOptions.manual !== false) {
      wardrobeManual.value = true
      saveXiaoXiWardrobeManual(true)
    }
    saveXiaoXiWardrobeOutfit(normalized)
    if (typeof window !== 'undefined') {
      base.setOutfit(xiaoXiWardrobeOutfitMeta(normalized).legacyId)
    }
    if (changed) {
      bindWardrobePreload(normalized)
      clearCues()
      base.touch()
    }
    if (!outfitOptions.silent) {
      const meta = xiaoXiWardrobeOutfitMeta(normalized)
      sayWithCooldown(`outfit-${normalized}`, 'info', `小析换上了${meta.label}～${meta.description}`, 2200, 2500)
    }
    options.onInteract?.()
  }
  const setOutfit = setWardrobeOutfit
  function suggestWardrobeOutfit(
    context: XiaoXiWardrobeSuggestionContext | string,
    suggestOptions: { silent?: boolean } = {},
  ): XiaoXiWardrobeOutfit {
    if (disposed || wardrobeManual.value) return wardrobeOutfit.value
    const suggested = suggestXiaoXiWardrobeOutfit(context, wardrobeOutfit.value)
    if (suggested !== wardrobeOutfit.value) {
      setWardrobeOutfit(suggested, { manual: false, silent: true })
      if (!suggestOptions.silent) {
        const meta = xiaoXiWardrobeOutfitMeta(suggested)
        sayWithCooldown(`outfit-suggest-${suggested}`, 'info', `看你现在在忙，小析换上了${meta.label}～`, 2000, 4000)
      }
    }
    return wardrobeOutfit.value
  }

  /** 进入手动模式（尤其休息/拿出被子睡觉）前：暂停并清掉旧提示帧，准备重新走睡眠/休闲序列。 */
  function wakeFromRestMode(): void {
    if (disposed || activityMode.value !== 'rest') return
    activityMode.value = null
    saveXiaoXiPetActivityMode(null)
    clearCues()
    behaviorMachine?.resolveInterrupt('sleep')
    base.touch()
  }

  function clearPatrolCycleTimers(): void {
    if (patrolWalkTimer !== undefined) {
      window.clearTimeout(patrolWalkTimer)
      patrolWalkTimer = undefined
    }
    if (patrolIdleTimer !== undefined) {
      window.clearTimeout(patrolIdleTimer)
      patrolIdleTimer = undefined
    }
  }
  /** 走一小段 → 自然停步 idle 呼吸 → 继续走；暂停/隐藏/休息/减少动态效果时不推进。 */
  function schedulePatrolWalk(): void {
    if (patrolWalkTimer !== undefined || patrolIdle.value) return
    patrolWalkTimer = window.setTimeout(() => {
      patrolWalkTimer = undefined
      if (patrolIdle.value || interactionPaused.value) return
      if (!base.patrolMode.value || base.hidden.value || base.reducedMotion.value || activityMode.value !== null) return
      patrolIdle.value = true
      base.touch()
      patrolIdleTimer = window.setTimeout(() => {
        patrolIdleTimer = undefined
        if (interactionPaused.value || !base.patrolMode.value || base.hidden.value || base.reducedMotion.value || activityMode.value !== null) return
        patrolIdle.value = false
        base.touch()
        schedulePatrolWalk()
      }, PATROL_IDLE_MS)
    }, PATROL_WALK_MS)
  }
  const patrolCycleEligible = computed(
    () =>
      base.patrolMode.value &&
      !base.reducedMotion.value &&
      !base.hidden.value &&
      !pageHidden.value &&
      activityMode.value === null &&
      !edgeTab.value &&
      !settling.value &&
      !waking.value,
  )
  watch(
    [patrolCycleEligible, interactionPaused],
    ([eligible, blocked]) => {
      if (!eligible || blocked) {
        clearPatrolCycleTimers()
        // 任何交互打断都结束当前停步；交互结束后重新走一小段再停。
        patrolIdle.value = false
        return
      }
      schedulePatrolWalk()
    },
    { immediate: true },
  )

  const patrolStyleActive = computed(
    () => base.patrolMode.value && !dragging.value && !settling.value && !edgeTab.value && !base.hidden.value,
  )
  // Canvas 逐帧 align 使用 --xiaoxi-pet-x/y；锚点/停步/拖拽落点等非逐帧位置变化时同步变量，
  // 保证 var() 模板不会沿用旧坐标，同时重渲染不产生瞬移。
  watch(
    [() => base.x.value, () => base.y.value, () => base.patrolMode.value, patrolStyleActive],
    () => {
      if (!fabEl || edgeTab.value || !patrolStyleActive.value) return
      fabEl.style.setProperty('--xiaoxi-pet-x', `${base.x.value}px`)
      fabEl.style.setProperty('--xiaoxi-pet-y', `${base.y.value}px`)
    },
    { flush: 'sync' },
  )
  const visualPosition = computed<AssistantPosition>(() =>
    patrolStyleActive.value ? { x: base.x.value, y: base.y.value } : { x: position.value.x, y: position.value.y },
  )
  const visualSize = computed<AssistantSize>(() => (edgeTab.value ? { ...EDGE_TAB } : size.value))
  const fabDocked = computed(
    () => visualPosition.value.x + visualSize.value.width >= viewport.value.width - 1,
  )

  /**
   * 桌宠定位：普通/巡逻态用 `translate3d(x, y, 0) scale(s)` 做水平位移与缩放（GPU 合成），
   * 底边始终对齐各模式的地面基线（安全停靠带或安全角）；侧边箭头保留 right/top 贴边定位。
   * 同时通过 `data-pet-x/y` 暴露坐标，旧测试/验收读取该属性而非 left/top。
   */
  const fabStyle = computed<Record<string, string>>((): Record<string, string> => {
    if (edgeTab.value) {
      return {
        right: '0px',
        top: `${position.value.y}px`,
        transform: 'translate3d(0, 0, 0)',
        transformOrigin: 'top right',
      }
    }
    const visual = patrolStyleActive.value ? { x: base.x.value, y: base.y.value } : position.value
    const transform = patrolStyleActive.value
      ? `translate3d(var(--xiaoxi-pet-x, ${visual.x}px), var(--xiaoxi-pet-y, ${visual.y}px), 0) scale(${scale.value})`
      : `translate3d(${visual.x}px, ${visual.y}px, 0) scale(${scale.value})`
    return {
      left: '0px',
      top: '0px',
      transform,
      transformOrigin: 'top left',
    }
  })

  const fabClassNames = computed<Record<string, boolean>>(() => ({
    'xiaoxi-fab--docked': fabDocked.value,
    'xiaoxi-fab--edge': edgeTab.value,
    'xiaoxi-fab--dragging': dragging.value,
    'xiaoxi-fab--settling': settling.value,
    'xiaoxi-fab--patrol': base.patrolMode.value,
    'xiaoxi-fab--walking': base.state.value === 'walk' && !base.turnPause.value,
    'xiaoxi-fab--turning': base.turnPause.value,
    'xiaoxi-fab--waking': waking.value,
    'xiaoxi-fab--pet-sleep': base.state.value === 'sleep',
    'xiaoxi-fab--reacting': base.state.value === 'react',
    'xiaoxi-fab--hovering': hovering.value,
    'xiaoxi-fab--top-tier': alwaysOnTop.value,
  }))

  // 初始若处于巡逻模式：以当前位置为锚点进入安全停靠栏
  if (base.patrolMode.value) {
    base.refreshBounds(petTrackLeft())
    base.setPatrolAnchor(position.value.x)
    position.value = { x: base.x.value, y: base.y.value }
  }
  // 隐藏态（含刷新恢复）统一收进右侧侧边栏边缘标签，不再渲染独立的右下恢复胶囊。
  if (base.hidden.value) {
    const hiddenPatrolLike = isAssistantPatrolEnabled(
      base.patrolPreference.value,
      viewport.value.width,
      base.reducedMotion.value,
    )
    const hiddenEdgeY = hiddenPatrolLike
      ? Math.max(0, viewport.value.height - EDGE_TAB.height - 8)
      : homePosition.value.y + size.value.height - EDGE_TAB.height
    edgeTab.value = true
    position.value = clampAssistantPosition(
      { x: viewport.value.width - baseSize.value, y: hiddenEdgeY },
      { width: baseSize.value, height: EDGE_TAB.height },
      viewport.value,
      0,
    )
    lastEdgeY = position.value.y
  }

  // ---------------------------------------------------------------- 语音气泡（悬停 / 摸摸头 / 闹钟）
  const bubbleVisible = ref(false)
  const bubbleText = ref('')
  const bubbleKind = ref<XiaoXiPetBubbleKind>('info')
  let hoverCooldownUntil = 0
  let patCooldownUntil = 0
  let hoverLineIndex = 0
  let patLineIndex = 0

  function clearBubbleTimer() {
    if (bubbleTimer !== undefined) {
      window.clearTimeout(bubbleTimer)
      bubbleTimer = undefined
    }
  }
  function dismissBubble() {
    clearBubbleTimer()
    bubbleVisible.value = false
  }
  function say(kind: XiaoXiPetBubbleKind, text: string, duration: number): void {
    // 收回右侧边缘标签时只保留“展开小析”tooltip，任何业务/悬停/提醒气泡都不能贴边冒出。
    if (edgeTab.value) return
    clearBubbleTimer()
    bubbleKind.value = kind
    bubbleText.value = text
    bubbleVisible.value = true
    bubbleTimer = window.setTimeout(() => {
      bubbleTimer = undefined
      bubbleVisible.value = false
    }, duration)
  }
  /** 业务/状态提示气泡统一定时自动收起，并按 key 做冷却，避免连续事件刷屏。 */
  const bubbleLastShownAt = new Map<string, number>()
  function sayWithCooldown(
    key: string,
    kind: XiaoXiPetBubbleKind,
    text: string,
    durationMs: number,
    cooldownMs: number,
  ): boolean {
    const current = now()
    const last = bubbleLastShownAt.get(key)
    if (last !== undefined && current - last < cooldownMs) return false
    bubbleLastShownAt.set(key, current)
    say(kind, text, durationMs)
    return true
  }
  function pat(): { shown: boolean; text: string } {
    wakeFromRestMode()
    behaviorMachine?.interrupt({ kind: 'click' })
    base.react()
    if (!base.reducedMotion.value) triggerBlink()
    const patFrame: XiaoXiPetFrame = patLineIndex % 2 === 0 ? 'wave_happy' : 'heart_hands'
    playCues([{ frame: patFrame }], { interrupt: true })
    const text = assistantPatBubbleText(patLineIndex)
    patLineIndex += 1
    let shown = false
    if (now() >= patCooldownUntil) {
      shown = true
      patCooldownUntil = now() + ASSISTANT_PAT_COOLDOWN_MS
      say('pat', text, ASSISTANT_PAT_BUBBLE_MS)
    }
    return { shown, text }
  }

  /** 单击/轻拍：短问候气泡 + happy 挥手（3 秒冷却、2.2 秒自动收起；完整对话仍在抽屉）。 */
  let clickGreetIndex = 0
  let clickGreetCooldownUntil = 0
  function greetOnClick(): void {
    wakeFromRestMode()
    behaviorMachine?.interrupt({ kind: 'click' })
    if (now() < clickGreetCooldownUntil) return
    clickGreetCooldownUntil = now() + 3000
    playCues([{ frame: 'wave_happy', durationMs: 900, minHoldMs: 600 }], { interrupt: true })
    say('chat', assistantClickGreetingText(clickGreetIndex), 2200)
    clickGreetIndex += 1
    base.touch()
  }

  /** 悬停/轻点：happy + 腮红 + 短句气泡（7 秒冷却、2.4 秒自动收起）。 */
  const clickHappy = ref(false)
  function startClickHappy(): void {
    clickHappy.value = true
    if (clickFlashTimer !== undefined) window.clearTimeout(clickFlashTimer)
    clickFlashTimer = window.setTimeout(() => {
      clickFlashTimer = undefined
      clickHappy.value = false
    }, 1200)
  }
  function clearHoverLeaveTimer(): void {
    if (hoverLeaveTimer !== undefined) {
      window.clearTimeout(hoverLeaveTimer)
      hoverLeaveTimer = undefined
    }
  }
  function holdPatrolForHover(delayLeave: boolean): void {
    clearHoverLeaveTimer()
    if (!delayLeave) {
      hoverPatrolHold.value = true
      return
    }
    hoverLeaveTimer = window.setTimeout(() => {
      hoverLeaveTimer = undefined
      hoverPatrolHold.value = false
    }, HOVER_LEAVE_DEBOUNCE_MS)
  }
  function onHoverStart(): void {
    // 收回为右侧边缘标签时：悬停只做标签高亮/“展开小析”tooltip，不再弹桌宠气泡、不进入悬停态。
    if (edgeTab.value) {
      hovering.value = false
      return
    }
    hovering.value = true
    // 悬停属于「点击互动」级高优先级打断：打断自动闲置动作与安静期，避免悬停期间抽动作。
    behaviorMachine?.interrupt({ kind: 'click' })
    holdPatrolForHover(false)
    base.touch()
    if (!base.reducedMotion.value) triggerBlink()
    options.onInteract?.()
    if (!menuOpen.value && !base.hidden.value && now() >= hoverCooldownUntil) {
      hoverCooldownUntil = now() + ASSISTANT_HOVER_BUBBLE_COOLDOWN_MS
      const text = assistantHoverBubbleText(hoverLineIndex)
      hoverLineIndex += 1
      say('hover', text, ASSISTANT_HOVER_BUBBLE_MS)
    }
  }
  function onHoverEnd(): void {
    hovering.value = false
    if (edgeTab.value) return
    // 移开后结束互动打断，重新进入 8–20s 安静期。
    behaviorMachine?.resolveInterrupt('click')
    holdPatrolForHover(true)
    base.touch()
  }
  function onFocus(): void {
    if (edgeTab.value) return
    hovering.value = true
    holdPatrolForHover(false)
    base.touch()
    options.onInteract?.()
  }
  function onBlur(): void {
    hovering.value = false
    if (edgeTab.value) return
    holdPatrolForHover(true)
  }

  const blushing = computed(
    () => hovering.value || clickHappy.value || base.state.value === 'react' || base.state.value === 'happy',
  )
  const overlayState = computed<MascotPetState>(() => {
    const state = base.state.value
    if (state === 'react' || state === 'happy') return 'happy'
    if (state === 'thinking' || state === 'sleep') return state
    if (hovering.value || clickHappy.value) return 'happy'
    return state === 'walk' ? 'walk' : 'idle'
  })

  // ---------------------------------------------------------------- 64 帧（8×8）动作图状态机（预加载 / 最短停留 / 循环 / 桥接）
  const frameStates = XIAO_XI_64_FRAME_IDS
  // 当前穿搭 16 帧已在初始化时预加载（见 bindWardrobePreload）；其余穿搭按需懒加载。

  /** 每帧默认保持时长（ms）与最短停留时长直接取 64 帧配置单一事实源。 */
  const FRAME_DURATION_MS = Object.fromEntries(
    XIAO_XI_64_FRAME_IDS.map((key) => [key, XIAO_XI_64_FRAME_MAP[key].durationMs]),
  ) as Record<XiaoXiPetFrame, number>
  const FRAME_MIN_HOLD_MS = Object.fromEntries(
    XIAO_XI_64_FRAME_IDS.map((key) => [key, XIAO_XI_64_FRAME_MAP[key].minHoldMs]),
  ) as Record<XiaoXiPetFrame, number>

  /** 默认桥接链：落地冲击 fall_air→dizzy_spin→pant_bend；疲惫恢复 pant_bend→drink_bottle。 */
  const XIAO_XI_DEFAULT_BRIDGES: Partial<Record<XiaoXiPetFrame, readonly XiaoXiPetFrame[]>> = {
    fall_air: ['dizzy_spin', 'pant_bend'],
    dizzy_spin: ['pant_bend'],
    bonk_wall: ['dizzy_spin'],
    pant_bend: ['drink_bottle'],
  }

  interface FrameCue {
    frame: XiaoXiPetFrame | string
    durationMs?: number
    minHoldMs?: number
  }
  const activeCue = ref<XiaoXiPetFrame | null>(null)
  const frameCues: FrameCue[] = []
  let cueTimer: number | undefined
  let activeCueMinHoldUntil = 0

  function clearCueTimer(): void {
    if (cueTimer !== undefined) {
      window.clearTimeout(cueTimer)
      cueTimer = undefined
    }
  }
  function clearCues(): void {
    clearCueTimer()
    frameCues.length = 0
    activeCue.value = null
    activeCueMinHoldUntil = 0
  }
  function activateCue(cue: FrameCue): void {
    const key = normalizeXiaoXi64Frame(cue.frame)
    const duration = Math.max(16, cue.durationMs ?? FRAME_DURATION_MS[key])
    const minHold = Math.max(16, Math.min(duration, cue.minHoldMs ?? FRAME_MIN_HOLD_MS[key]))
    activeCue.value = key
    activeCueMinHoldUntil = now() + minHold
    clearCueTimer()
    if (typeof window === 'undefined') return
    cueTimer = window.setTimeout(() => {
      cueTimer = undefined
      shiftCue()
    }, duration)
  }
  function shiftCue(): void {
    const next = frameCues.shift()
    if (!next) {
      activeCue.value = null
      activeCueMinHoldUntil = 0
      return
    }
    activateCue(next)
  }
  /**
   * 播放临时表情队列：
   * - 默认尊重当前表情的最短停留（minHold）：仍在窗口内时只替换待播队列，不硬切打断；
   * - interrupt=true 时立即打断（用于拖拽/桥接/预设等强反馈）；
   * - 队列播完后自动回到基础状态循环（走路/跑步/睡眠/待机等）。
   */
  function playCues(cues: FrameCue[], playOptions: { interrupt?: boolean } = {}): void {
    const normalized: Array<{ frame: XiaoXiPetFrame; durationMs?: number; minHoldMs?: number }> = cues.map((cue) => ({
      frame: normalizeXiaoXi64Frame(cue.frame),
      durationMs: cue.durationMs,
      minHoldMs: cue.minHoldMs,
    }))
    if (activeCue.value && now() < activeCueMinHoldUntil && !playOptions.interrupt) {
      frameCues.length = 0
      frameCues.push(...normalized)
      if (!normalized.length) return
      const remaining = Math.max(16, activeCueMinHoldUntil - now())
      clearCueTimer()
      if (typeof window !== 'undefined') {
        cueTimer = window.setTimeout(() => {
          cueTimer = undefined
          shiftCue()
        }, remaining)
      }
      return
    }
    clearCues()
    if (!normalized.length) return
    frameCues.push(...normalized)
    shiftCue()
  }
  function playCue(frame: XiaoXiPetFrame | string, durationMs?: number): void {
    playCues([{ frame: normalizeXiaoXi64Frame(frame), durationMs }])
  }

  /**
   * 统一过渡入口：transitionTo(nextState, opts)。
   * - 反应帧默认带最短停留，窗口内排队；
   * - bridge=true 自动追加默认桥接帧（fall_air→dizzy→idle；exhausted→hydrate）；
   * - bridge 传入数组可自定义出口/缓冲帧；interrupt=true 或 queue=false 立即打断。
   */
  function transitionTo(nextState: XiaoXiPetFrame | string, opts: XiaoXiTransitionOptions = {}): void {
    const target = normalizeXiaoXi64Frame(nextState)
    const bridgeList: XiaoXiPetFrame[] = []
    if (opts.bridge === true) {
      bridgeList.push(...(XIAO_XI_DEFAULT_BRIDGES[target] ?? []))
    } else if (Array.isArray(opts.bridge)) {
      bridgeList.push(...opts.bridge.map((item) => normalizeXiaoXi64Frame(item)))
    }
    const cues: FrameCue[] = [
      { frame: target, durationMs: opts.durationMs, minHoldMs: opts.minHoldMs },
      ...bridgeList.map((frame) => ({ frame })),
    ]
    const interrupt = opts.interrupt === true || opts.queue === false
    playCues(cues, { interrupt })
  }

  /** 按默认桥接链播放（fall_air → dizzy_spin → pant_bend；bonk_wall → dizzy_spin；dizzy_spin → pant_bend）。 */
  function playBridgeChain(frame: XiaoXiPetFrame | string, includeHead = true): void {
    const key = normalizeXiaoXi64Frame(frame)
    const chain: readonly XiaoXiPetFrame[] = key === 'fall_air'
      ? ['fall_air', 'dizzy_spin', 'pant_bend']
      : key === 'dizzy_spin'
        ? ['dizzy_spin', 'pant_bend']
        : key === 'pant_bend'
          ? ['pant_bend', 'drink_bottle']
          : [key]
    const keys = includeHead ? chain : chain.slice(1)
    if (!keys.length) return
    playCues(keys.map((item) => ({ frame: item })), { interrupt: true })
  }

  // ---------------------------------------------------------------- 行为大脑接入（纯 TS utils/petBehavior.ts）
  // 自动闲置动作 + 提醒打断的统一意图出口；渲染层通过 rawFrame（DOM 逐帧）与 behaviorPose（Canvas）消费。
  const behaviorDirective = ref<PetBehaviorDirective | null>(null)
  const behaviorState = ref<PetBehaviorState>('stopped')
  const behaviorAction = ref<PetBehaviorActionId | null>(null)
  const behaviorPose = computed<string | null>(() => behaviorDirective.value?.pose ?? null)
  let behaviorMachine: PetBehaviorMachine | null = null

  // 提交问题：先 doubt 反馈，再进入流式帧循环（note_taking / inspect_lens），完成后播报结果帧。
  type ChatSubmitPhase = 'idle' | 'think' | 'stream'
  const chatSubmitActive = ref(false)
  const chatSubmitPhase = ref<ChatSubmitPhase>('idle')
  const streamPrimary = ref<XiaoXiPetFrame>('memo_chat')
  let submitTimer: number | undefined
  const clarifyingQuestion = ref(false)
  function clearSubmitTimer(): void {
    if (submitTimer !== undefined) {
      window.clearTimeout(submitTimer)
      submitTimer = undefined
    }
  }
  function finishChatRequest(): void {
    clearSubmitTimer()
    chatSubmitActive.value = false
    chatSubmitPhase.value = 'idle'
    clarifyingQuestion.value = false
  }

  // 「穿搭与帧预设」：固定在某个演示帧组；自动模式下跟随交互/业务状态。
  const framePreset = ref<XiaoXiFramePresetId>(loadXiaoXiFramePreset())
  type FrameLoopName = XiaoXi64LoopName | 'analyze'
  const XIAO_XI_FAST_LOOPS: Record<FrameLoopName, readonly XiaoXiPetFrame[]> = {
    walk: XIAO_XI_64_LOOPS.walk,
    run: XIAO_XI_64_LOOPS.run,
    sleep: XIAO_XI_64_LOOPS.sleep,
    stream: XIAO_XI_64_LOOPS.stream,
    leisure: XIAO_XI_64_LOOPS.leisure,
    presetFocus: XIAO_XI_64_LOOPS.presetFocus,
    presetCheer: XIAO_XI_64_LOOPS.presetCheer,
    analyze: ['lens_scan', 'memo_chat'],
  }

  const activeLoopName = computed<FrameLoopName | null>(() => {
    if (activeCue.value) return null
    if (chatSubmitActive.value) return chatSubmitPhase.value === 'stream' ? 'stream' : null
    const preset = framePreset.value
    if (preset === 'walking') return 'walk'
    if (preset === 'focus') return 'presetFocus'
    if (preset === 'cheer') return 'presetCheer'
    if (preset === 'rest') return 'sleep'
    if (preset === 'calm') return null
    if (activityMode.value === 'rest') return 'sleep'
    if (activityMode.value === 'leisure') return 'leisure'
    if (base.state.value === 'thinking') {
      return clarifyingQuestion.value || options.clarifying?.() ? null : 'analyze'
    }
    if (base.state.value === 'walk' && !base.reducedMotion.value) {
      // 边界转向驻留期间停步并回到 idle 帧做短暂缓冲，翻面后再继续步态循环。
      if (base.turnPause.value) return null
      // 慢跑仍由外部 110ms 循环计时器驱动；普通散步由 WalkController 的独立相位驱动，
      // 这里不注册 walk 定时器，避免两套时钟抢帧或随渲染重置。
      return sprintMode.value ? 'run' : null
    }
    if (base.state.value === 'sleep') return 'sleep'
    return null
  })
  const loopIndex = ref(0)
  let loopTimer: number | undefined
  let loopSignature = ''
  function stopLoopTicker(): void {
    if (loopTimer !== undefined) {
      window.clearTimeout(loopTimer)
      loopTimer = undefined
    }
  }
  function resolveLoopFrames(name: FrameLoopName | null): readonly XiaoXiPetFrame[] {
    if (!name) return []
    if (name === 'stream') {
      const primary = streamPrimary.value
      return [primary, primary === 'lens_scan' ? 'memo_chat' : 'lens_scan']
    }
    return XIAO_XI_FAST_LOOPS[name]
  }
  /** 散步 150ms 步进（walk_1..walk_4）；慢跑 110ms 步进（run_1..run_3）；其余按帧时长节流。 */
  const WALK_STEP_INTERVAL_MS = 180
  const RUN_STEP_INTERVAL_MS = 110
  watch(
    () => {
      // 后台标签页暂停帧切换定时器；回前台由签名恢复触发重新计时。
      if (pageHidden.value) return ''
      const name = activeLoopName.value
      if (!name) return ''
      const frames = resolveLoopFrames(name)
      return `${name}:${frames.join(',')}`
    },
    (signature) => {
      stopLoopTicker()
      loopIndex.value = 0
      loopSignature = signature
      if (!signature || typeof window === 'undefined') return
      const [name, keys] = signature.split(':')
      const frames = keys.split(',') as XiaoXiPetFrame[]
      if (frames.length <= 1) return
      const loopName = name as FrameLoopName
      const scheduleNext = () => {
        if (disposed || loopSignature !== signature) return
        const delay = loopName === 'walk'
          ? WALK_STEP_INTERVAL_MS
          : loopName === 'run'
            ? RUN_STEP_INTERVAL_MS
            : loopName === 'stream'
              ? 620
              : loopName === 'analyze'
                ? 760
                : loopName === 'presetFocus'
                  ? 900
                  : 1150
        loopTimer = window.setTimeout(() => {
          loopTimer = undefined
          if (disposed || loopSignature !== signature) return
          loopIndex.value = (loopIndex.value + 1) % frames.length
          scheduleNext()
        }, delay)
      }
      scheduleNext()
    },
    { immediate: true },
  )

  /** 当前对外 64 帧语义键（唯一消费出口）。 */
  const rawFrame = computed<XiaoXiPetFrame>(() => {
    if (activeCue.value) return activeCue.value
    // 拖拽与重力下落：使用 fall_air；落地后由桥接链（dizzy_spin → pant_bend）接管缓冲。
    if (dragging.value || settling.value) return 'fall_air'
    if (chatSubmitActive.value) {
      if (chatSubmitPhase.value === 'think') return 'think_q'
      const streamFrames = resolveLoopFrames('stream')
      return streamFrames[loopIndex.value % streamFrames.length] ?? streamPrimary.value
    }
    const preset = framePreset.value
    if (preset !== 'auto') {
      if (preset === 'calm') return 'idle'
      const presetFrames = resolveLoopFrames(activeLoopName.value)
      if (presetFrames.length) return presetFrames[loopIndex.value % presetFrames.length]
      return 'idle'
    }
    if (activityMode.value !== null) {
      const activityFrames = resolveLoopFrames(activeLoopName.value)
      if (activityFrames.length) return activityFrames[loopIndex.value % activityFrames.length]
    }
    const state = base.state.value
    if (state === 'react' || state === 'happy') return 'pom_cheer'
    if (state === 'thinking') {
      if (clarifyingQuestion.value || options.clarifying?.()) return 'think_q'
      const analyzeFrames = resolveLoopFrames('analyze')
      return analyzeFrames[loopIndex.value % analyzeFrames.length] ?? 'lens_scan'
    }
    // 悬停/轻点：开心挥手 + 短句气泡；clickHappy 时比心反馈。
    if (clickHappy.value) return 'heart_hands'
    if (hovering.value) return 'wave_happy'
    if (state === 'walk') {
      if (base.reducedMotion.value || base.turnPause.value) return 'idle'
      if (sprintMode.value) {
        const runFrames = resolveLoopFrames('run')
        return runFrames[loopIndex.value % runFrames.length] ?? 'run_1'
      }
      const walkFrames = resolveLoopFrames('walk')
      // 显式按 WalkCycle 同朝向帧索引取样；相位由 rAF 累加器推进，不由 Vue 渲染重置。
      return walkFrames[base.walkFrameIndex.value % walkFrames.length] ?? 'walk_1'
    }
    if (state === 'sleep') {
      const sleepFrames = resolveLoopFrames('sleep')
      return sleepFrames[loopIndex.value % sleepFrames.length] ?? 'sleep_pillow'
    }
    // 行为大脑自动闲置动作 / 天气·待办提醒：仅当基础状态为 idle 时展示；
    // 走路、思考、睡眠、悬停、点击互动等更高优先级状态由上面的分支接管。
    if (behaviorDirective.value) return behaviorDirective.value.frame as XiaoXiPetFrame
    return 'idle'
  })
  const frame = computed<XiaoXiPetFrame>(() => rawFrame.value)
  const frameMeta = computed<XiaoXiFrame64Meta>(() => XIAO_XI_64_FRAME_MAP[rawFrame.value])
  /** 新 16 动作语义键：把内部旧 64 帧键收敛到 4 套穿搭切图的动作列（sleep → rest/f15）。 */
  const wardrobeAction = computed<XiaoXiWardrobeLookupAction>(() =>
    normalizeXiaoXiWardrobeAction(rawFrame.value),
  )
  const wardrobeFrame = computed<XiaoXiWardrobeFrameMeta>(() =>
    xiaoXiWardrobeFrame(wardrobeOutfit.value, wardrobeAction.value),
  )

  function clearWakeTimer(): void {
    if (wakeTimer !== undefined) {
      window.clearTimeout(wakeTimer)
      wakeTimer = undefined
    }
  }
  /** 睡眠/休息 → 苏醒：短暂惊讶过渡（surprised）期间暂停巡逻，不硬切回 idle/walk。 */
  function beginWakeTransition(): void {
    if (disposed || base.reducedMotion.value) return
    waking.value = true
    clearWakeTimer()
    wakeTimer = window.setTimeout(() => {
      wakeTimer = undefined
      waking.value = false
    }, WAKE_TRANSITION_MS)
    if (!activeCue.value) {
      playCues(
        [{ frame: 'yawn_stretch', durationMs: WAKE_TRANSITION_MS, minHoldMs: Math.min(WAKE_TRANSITION_MS, 600) }],
        { interrupt: true },
      )
    }
  }
  const SLEEP_FRAME_KEYS = new Set<XiaoXiFrame64Key>(['sleep_pillow', 'sleep_blanket', 'nod_doze'])
  watch(
    () => frame.value,
    (next, prev) => {
      if (SLEEP_FRAME_KEYS.has(prev) && !SLEEP_FRAME_KEYS.has(next)) {
        if (!waking.value) beginWakeTransition()
      } else if (SLEEP_FRAME_KEYS.has(next)) {
        clearWakeTimer()
        waking.value = false
      }
    },
  )

  // 睡眠/休息模式：轻量 zzZ 气泡（自动收起，不常驻徽标）；睡眠期间每 9 秒续一次。
  let sleepBubbleTimer: number | undefined
  function clearSleepBubbleLoop(): void {
    if (sleepBubbleTimer !== undefined) {
      window.clearInterval(sleepBubbleTimer)
      sleepBubbleTimer = undefined
    }
  }
  function showSleepBubble(): void {
    if (base.hidden.value) return
    say('info', MASCOT_SLEEP_BUBBLE_TEXT, 3000)
  }
  const isSleepingNow = computed(
    () =>
      SLEEP_FRAME_KEYS.has(rawFrame.value) ||
      base.state.value === 'sleep' ||
      activityMode.value === 'rest',
  )
  watch(
    isSleepingNow,
    (sleeping) => {
      clearSleepBubbleLoop()
      if (!sleeping) return
      if (!bubbleVisible.value || bubbleKind.value === 'info') showSleepBubble()
      sleepBubbleTimer = window.setInterval(() => {
        if (!isSleepingNow.value || base.hidden.value || pageHidden.value) return
        if (!bubbleVisible.value || bubbleKind.value === 'info') showSleepBubble()
      }, 9000)
    },
    { immediate: true },
  )

  // ---------------------------------------------------------------- 行为大脑：自动闲置动作 + 高优先级打断
  /**
   * 仅当小析处于“安静待机、页面可见、无浮层/无活动模式/无外部帧”时，行为机才运行：
   * 安静期 8–20s → 抽 1 个不重复 One-shot → 播完回归 idle；
   * 走路/思考/悬停/点击/睡眠/拖拽/弹层/后台标签页期间暂停（保留剩余时长，恢复后续跑）。
   */
  const behaviorEligible = computed(
    () =>
      !disposed &&
      !pageHidden.value &&
      !base.reducedMotion.value &&
      !base.hidden.value &&
      !edgeTab.value &&
      !activeCue.value &&
      !chatSubmitActive.value &&
      !menuOpen.value &&
      !alarmDialogOpen.value &&
      activityMode.value === null &&
      framePreset.value === 'auto' &&
      base.state.value === 'idle' &&
      !(options.drawerOpen?.() ?? false) &&
      !(options.panelOpen?.() ?? false),
  )
  behaviorMachine = createPetBehaviorMachine({
    now: () => now(),
    onStateChange: (state) => {
      behaviorState.value = state
    },
    onQuietScheduled: () => {
      // 进入 quiet（动作播完 / 打断解除 / 兜底 idle）→ 清除当前动作意图，回归待机帧。
      behaviorDirective.value = null
      behaviorAction.value = null
    },
    onAction: (directive) => {
      behaviorDirective.value = directive
      behaviorAction.value = directive.action
    },
    onIdle: () => {
      behaviorDirective.value = null
      behaviorAction.value = null
    },
  })
  watch(
    behaviorEligible,
    (eligible) => {
      const machine = behaviorMachine
      if (!machine) return
      if (eligible) {
        // 停止 → 新开安静期；暂停（走路/思考/弹层/后台等）→ 按剩余时长续跑。
        if (machine.stateValue === 'stopped') machine.start()
        else if (machine.stateValue === 'paused') machine.resume()
      } else if (machine.stateValue !== 'stopped' && machine.stateValue !== 'paused') {
        machine.pause()
      }
    },
    { immediate: true },
  )
  /** 调试 / 验收：强制立刻抽取一次自动动作（跳过安静期；暂停或打断中返回 null）。 */
  function behaviorForceAuto(): PetBehaviorDirective | null {
    return behaviorMachine?.forceAuto() ?? null
  }
  function behaviorSnapshot(): PetBehaviorSnapshot | null {
    return behaviorMachine?.snapshot() ?? null
  }
  /**
   * 天气 / 待办提醒：高优先级打断当前自动动作或安静期，播报提醒气泡并播放对应提醒帧。
   * 休息模式会让行为机暂停，先唤醒并恢复后打断，确保提醒能接管画面与气泡。
   */
  function interruptReminder(payload: {
    kind: 'reminder-weather' | 'reminder-todo'
    weather?: string | null
    todoCount?: number
    message?: string | null
  }): PetBehaviorDirective | null {
    const machine = behaviorMachine
    if (!machine) return null
    wakeFromRestMode()
    if (machine.stateValue === 'paused') machine.resume()
    const directive = machine.interrupt({
      kind: payload.kind,
      weather: payload.weather ?? null,
      todoCount: payload.todoCount,
      message: payload.message ?? null,
    })
    if (!directive) return null
    base.touch()
    options.onInteract?.()
    if (directive.bubble) {
      say('info', directive.bubble.text, PET_BEHAVIOR_INTERRUPTS[payload.kind].bubbleDurationMs || 4200)
    }
    return directive
  }
  const onPageVisibilityChange = (): void => {
    pageHidden.value = typeof document !== 'undefined' ? document.hidden : false
  }

  // 主 AI 抽屉打开 → greet 打招呼（问候气泡/互动弹层不算主抽屉，不抢待机帧）。
  watch(
    () => Boolean(options.panelOpen ? options.panelOpen() : options.drawerOpen?.()),
    (open, wasOpen) => {
      if (open && !wasOpen) {
        wakeFromRestMode()
        playCues([{ frame: 'greet_talk', durationMs: 950, minHoldMs: 650 }], { interrupt: true })
      }
    },
  )

  function setFramePreset(preset: XiaoXiFramePresetId | string): void {
    const normalized = normalizeXiaoXiFramePreset(preset)
    framePreset.value = normalized
    saveXiaoXiFramePreset(normalized)
    if (normalized !== 'auto' && activityMode.value !== null) {
      // 帧预设与「运动休闲/休息模式」互斥：演示预设优先，避免两套循环互相抢帧。
      activityMode.value = null
      saveXiaoXiPetActivityMode(null)
    }
    clearCues()
    base.touch()
    const option = getXiaoXiFramePreset(normalized)
    say('info', `帧预设已切换为「${option.label}」：${option.description}`, 2200)
    options.onInteract?.()
  }

  // 快速戳一戳（2 秒内 >= 5 次）→ dizzy_spin（并桥接到 pant_bend 缓冲）。
  const pokeTimestamps: number[] = []
  function triggerDizzySpin(message?: string): void {
    playBridgeChain('dizzy_spin')
    sayWithCooldown(
      'dizzy-poke',
      'care',
      message ?? '别戳啦～小析转圈圈啦，缓一缓再看～',
      2200,
      1400,
    )
    base.touch()
  }
  function registerPoke(): boolean {
    const current = now()
    pokeTimestamps.push(current)
    while (pokeTimestamps.length && current - pokeTimestamps[0] > 2000) pokeTimestamps.shift()
    if (pokeTimestamps.length >= 5) {
      pokeTimestamps.length = 0
      triggerDizzySpin()
      return true
    }
    return false
  }

  function setActivityMode(
    mode: XiaoXiPetActivityMode | string,
    modeOptions: { silent?: boolean } = {},
  ): void {
    const previousMode = activityMode.value
    const normalized = normalizeXiaoXiPetActivityMode(mode)
    activityMode.value = normalized
    saveXiaoXiPetActivityMode(normalized)
    // 休息模式 = 睡眠高优先级打断（70）：进入时接管自动动作；退出时解除并重新进入安静期。
    if (normalized === 'rest') {
      behaviorMachine?.interrupt({ kind: 'sleep' })
    } else if (previousMode === 'rest') {
      behaviorMachine?.resolveInterrupt('sleep')
    }
    if (normalized === null) {
      // 关闭运动休闲/休息模式：清掉活动提示帧，让画面立即回到待机或巡逻态；
      // 若刚才正处于睡眠帧，帧监听会接管并播放 yawn_stretch 苏醒过渡。
      clearCues()
      if (previousMode !== null && normalized === null) dismissBubble()
    }
    if (normalized !== null && framePreset.value !== 'auto') {
      framePreset.value = 'auto'
      saveXiaoXiFramePreset('auto')
    }
    base.touch()
    if (normalized === 'leisure') {
      suggestWardrobeOutfit('leisure', { silent: true })
      playCues([{ frame: 'drink_bottle', durationMs: 1900, minHoldMs: 900 }], { interrupt: true })
    } else if (normalized === 'rest') {
      suggestWardrobeOutfit('sleep', { silent: true })
      // 拿出被子睡觉：立即进入睡眠帧，由 XiaoXiPet 播放 deploy_prop(450ms) → tuck_in(350ms) → sleeping 呼吸 + 渐进 ZZZ。
      playCues(
        [{ frame: 'sleep_pillow', durationMs: 1800, minHoldMs: 850 }],
        { interrupt: true },
      )
    }
    if (!modeOptions.silent) {
      if (normalized === 'leisure') {
        say('info', '运动休闲模式开启：喝口水、拉伸一下，劳逸结合～', 2800)
      } else if (normalized === 'rest') {
        say('info', MASCOT_SLEEP_BUBBLE_TEXT, 3000)
      }
    }
    options.onInteract?.()
  }
  function toggleLeisureMode(): void {
    setActivityMode(activityMode.value === 'leisure' ? null : 'leisure')
  }
  function toggleRestMode(): void {
    setActivityMode(activityMode.value === 'rest' ? null : 'rest')
  }
  function setSprintMode(on: boolean): void {
    const wasSprinting = sprintMode.value
    sprintMode.value = Boolean(on)
    // 冲刺刚结束：进入短暂喘气恢复（不强制换帧，由渲染层在奔跑帧结束后自然缓回）。
    if (wasSprinting && !sprintMode.value) triggerPantingRecovery(2600)
    base.touch()
    options.onInteract?.()
  }

  function triggerGreet(message?: string): void {
    wakeFromRestMode()
    transitionTo('greet_talk', { durationMs: 1000, minHoldMs: 650, interrupt: true })
    if (message) sayWithCooldown('greet_talk', 'chat', message, 2100, 1500)
    base.touch()
  }

  function triggerAiThinking(clarifying = false): void {
    wakeFromRestMode()
    suggestWardrobeOutfit('ai-qa', { silent: true })
    transitionTo(clarifying ? 'think_q' : 'lens_scan', { durationMs: 1600, minHoldMs: 650 })
    base.touch()
  }

  function triggerChatSubmit(question: string): void {
    wakeFromRestMode()
    suggestWardrobeOutfit('ai-qa', { silent: true })
    const vague = isClarifyingQuestion(question) || Boolean(options.clarifying?.())
    clarifyingQuestion.value = vague
    clearCues()
    clearSubmitTimer()
    chatSubmitActive.value = true
    chatSubmitPhase.value = 'think'
    const analyticQuestion = /成绩|得分|分数|报告|数据|分析|图表|短板|趋势|心率|体测|指标/.test(question)
    streamPrimary.value = analyticQuestion ? 'lens_scan' : 'memo_chat'
    if (typeof window !== 'undefined') {
      submitTimer = window.setTimeout(() => {
        submitTimer = undefined
        if (chatSubmitActive.value) chatSubmitPhase.value = 'stream'
      }, 650)
    }
    // 提交问题 → doubt 疑惑/确认反馈，随后进入 note_taking / inspect_lens 流式思考循环。
    playCues([{ frame: 'think_q', durationMs: 650, minHoldMs: 650 }], { interrupt: true })
    sayWithCooldown(
      'chat-submit',
      'chat',
      vague ? '小析想先确认一下你的问题～' : '收到，小析来看看～',
      1900,
      1200,
    )
    base.touch()
  }

  function triggerChatResponse(
    reply: unknown,
    responseOptions: { pointTip?: boolean; source?: string } = {},
  ): void {
    wakeFromRestMode()
    finishChatRequest()
    const text =
      typeof reply === 'string'
        ? reply
        : reply && typeof reply === 'object' && typeof (reply as { reply?: unknown }).reply === 'string'
          ? (reply as { reply: string }).reply
          : ''
    if (responseOptions.source === 'SAFETY') {
      playCues([{ frame: 'warn_sign', durationMs: 1400, minHoldMs: 900 }], { interrupt: true })
      sayWithCooldown('chat-response', 'care', '小析看到你的问题了，先按安全提示照顾好自己～', 2300, 2000)
      base.touch()
      return
    }
    const pointTip = responseOptions.pointTip ?? shouldFollowPointTip(text)
    const primaryCue: FrameCue = pointTip
      ? { frame: 'chart_pitch', durationMs: 1400, minHoldMs: 750 }
      : { frame: 'pom_cheer', durationMs: 1100, minHoldMs: 750 }
    playCues([primaryCue], { interrupt: true })
    sayWithCooldown(
      'chat-response',
      'cheer',
      pointTip ? '分析好啦，小析给你划个重点～' : '回答整理好啦，看看有没有帮到你～',
      2300,
      2000,
    )
    base.touch()
  }

  function triggerHappy(message?: string): void {
    wakeFromRestMode()
    playCues([{ frame: 'pom_cheer', durationMs: 1000, minHoldMs: 750 }], { interrupt: true })
    if (message) sayWithCooldown('wave_happy', 'cheer', message, 2100, 1500)
    base.touch()
  }
  function triggerPointTip(message?: string): void {
    wakeFromRestMode()
    playCues([{ frame: 'chart_pitch', durationMs: 1300, minHoldMs: 750 }], { interrupt: true })
    if (message) sayWithCooldown('point-tip', 'info', message, 2100, 1500)
    base.touch()
  }
  function triggerAlert(message?: string): void {
    wakeFromRestMode()
    playCues(
      [
        { frame: 'warn_sign', durationMs: 1500, minHoldMs: 950 },
        { frame: 'chart_pitch', durationMs: 1200, minHoldMs: 700 },
      ],
      { interrupt: true },
    )
    sayWithCooldown(
      'alert',
      'alarm',
      message ?? '小析提醒你留意一下这项数据，有冲突或异常记得先核对～',
      2800,
      12000,
    )
    base.touch()
  }
  function triggerExhausted(message?: string): void {
    wakeFromRestMode()
    suggestWardrobeOutfit('sleep', { silent: true })
    transitionTo('pant_bend', { durationMs: 1800, minHoldMs: 950, bridge: true, interrupt: true })
    triggerPantingRecovery(3200)
    sayWithCooldown(
      'pant_bend',
      'care',
      message ?? '训练量有点大，记得补水拉伸、好好休息～',
      2800,
      20000,
    )
    base.touch()
  }
  function triggerHeavyLoad(message?: string): void {
    triggerExhausted(message ?? '训练量有点大，记得补水拉伸、好好休息～')
  }
  function triggerLowScore(message?: string): void {
    wakeFromRestMode()
    suggestWardrobeOutfit('sleep', { silent: true })
    triggerPantingRecovery(3000)
    playCues(
      [
        { frame: 'pant_bend', durationMs: 1800, minHoldMs: 950 },
        { frame: 'drink_bottle', durationMs: 1600, minHoldMs: 800 },
      ],
      { interrupt: true },
    )
    sayWithCooldown(
      'low-score',
      'care',
      message ?? '这次成绩不太理想，别灰心，小析陪你一点点补上来～',
      2800,
      20000,
    )
    base.touch()
  }
  function triggerHydrate(message?: string): void {
    wakeFromRestMode()
    playCues([{ frame: 'drink_bottle', durationMs: 2200, minHoldMs: 900 }], { interrupt: true })
    sayWithCooldown(
      'drink_bottle',
      'care',
      message ?? '喝口水、活动一下肩颈，劳逸结合～',
      2400,
      15000,
    )
    base.touch()
  }
  function triggerCheckInDone(message?: string): void {
    wakeFromRestMode()
    suggestWardrobeOutfit('checkin', { silent: true })
    playCues(
      [
        { frame: 'pom_cheer', durationMs: 1300, minHoldMs: 850 },
        { frame: 'cheer_open', durationMs: 950, minHoldMs: 750 },
      ],
      { interrupt: true },
    )
    sayWithCooldown('checkin', 'cheer', message ?? '打卡完成！今天又向前一步～', 2400, 3000)
    base.touch()
  }
  function triggerReportReady(message?: string): void {
    wakeFromRestMode()
    suggestWardrobeOutfit('checkin', { silent: true })
    playCues(
      [
        { frame: 'medal_show', durationMs: 1150, minHoldMs: 850 },
        { frame: 'pom_cheer', durationMs: 1200, minHoldMs: 850 },
        { frame: 'cheer_open', durationMs: 950, minHoldMs: 750 },
      ],
      { interrupt: true },
    )
    sayWithCooldown('report', 'cheer', message ?? '报告生成好啦，小析帮你划重点～', 2400, 3000)
    base.touch()
  }

  const bubbleStyle = computed<Record<string, string>>((): Record<string, string> => {
    const width = Math.min(232, Math.max(150, viewport.value.width - 24))
    const visual = visualPosition.value
    const vSize = visualSize.value
    const centerY = visual.y + vSize.height / 2
    const top = Math.max(8, Math.min(viewport.value.height - 72, centerY - 26))
    const leftCandidate = visual.x - width - 10
    if (leftCandidate >= 8) return { left: `${leftCandidate}px`, top: `${top}px`, width: `${width}px` }
    const rightCandidate = visual.x + vSize.width + 10
    if (rightCandidate + width <= viewport.value.width - 8) {
      return { left: `${rightCandidate}px`, top: `${top}px`, width: `${width}px` }
    }
    const left = Math.min(
      Math.max(visual.x + vSize.width / 2 - width / 2, 8),
      Math.max(8, viewport.value.width - width - 8),
    )
    if (visual.y >= 110) {
      return { left: `${left}px`, bottom: `${viewport.value.height - visual.y + 10}px`, width: `${width}px` }
    }
    return { left: `${left}px`, top: `${Math.min(viewport.value.height - 72, visual.y + vSize.height + 10)}px`, width: `${width}px` }
  })

  // ---------------------------------------------------------------- 拖拽重力落回底部停靠栏
  interface SettleState {
    startX: number
    startY: number
    targetX: number
    targetY: number
    startedAt: number | null
    duration: number
    bounceHeight: number
    dropHeight: number
  }
  let settleState: SettleState | null = null
  let settleRaf: number | undefined
  let settleTimeout: number | undefined
  /** 松手落地瞬间触发组件 1 次微回弹（与 CSS/状态机 fall_air→dizzy/idle 桥接同步）。 */
  const landing = ref(false)
  let landingTimer: number | undefined
  function clearLandingTimer(): void {
    if (landingTimer !== undefined) {
      if (typeof window !== 'undefined') window.clearTimeout(landingTimer)
      landingTimer = undefined
    }
  }
  function triggerLandingBounce(): void {
    if (base.reducedMotion.value || typeof window === 'undefined') return
    clearLandingTimer()
    landing.value = false
    void nextTick(() => {
      if (disposed) return
      landing.value = true
      landingTimer = window.setTimeout(() => {
        landingTimer = undefined
        landing.value = false
      }, 460)
    })
  }

  function clearSettleHandles(): void {
    if (settleRaf !== undefined) {
      const caf = (globalThis as { cancelAnimationFrame?: (id: number) => void }).cancelAnimationFrame
      if (typeof caf === 'function') caf(settleRaf)
      settleRaf = undefined
    }
    if (settleTimeout !== undefined) {
      if (typeof window !== 'undefined') window.clearTimeout(settleTimeout)
      settleTimeout = undefined
    }
  }
  function cancelSettle(): void {
    clearSettleHandles()
    settleState = null
    settling.value = false
  }
  function applyDockResult(target: AssistantPosition, dropHeight: number): void {
    position.value = target
    if (base.patrolMode.value) {
      base.setPatrolAnchor(target.x)
      position.value = { x: base.x.value, y: base.y.value }
    } else {
      homePosition.value = { ...target }
      saveAssistantPosition(target)
    }
    lastEdgeY = null
    base.touch()
    // 落到底部停靠栏：触发一次柔和回弹；从较高处坠落再桥接 dizzy→idle 缓冲，避免动作硬切。
    triggerLandingBounce()
    if (!base.reducedMotion.value && dropHeight >= 60) {
      // 从高处拖拽落回后触发喘气恢复（配合落地缓冲动作）。
      triggerPantingRecovery(3000)
      transitionTo('dizzy_spin', { durationMs: 1100, minHoldMs: 850, bridge: ['pant_bend'], interrupt: true })
      sayWithCooldown('drag-landing', 'care', '落地啦，小析先缓一缓～', 1800, 4000)
    }
  }
  /**
   * 松手后重力回到底部停靠栏：先加速下坠，再落地一次柔和回弹；
   * prefers-reduced-motion 开启时取消动画并直接停靠，不做移动过渡。
   */
  function settleToBottomDock(): void {
    cancelSettle()
    base.refreshBounds(petTrackLeft())
    const rail = base.track.value
    const target: AssistantPosition = {
      x: Math.min(Math.max(position.value.x, rail.left), rail.right),
      y: rail.y,
    }
    const startX = position.value.x
    const startY = position.value.y
    const dropHeight = Math.max(0, target.y - startY)
    const distance = Math.hypot(target.x - startX, target.y - startY)
    if (canvasMotion.enabled || base.reducedMotion.value || distance <= 0.5) {
      applyDockResult(target, dropHeight)
      return
    }
    settling.value = true
    const duration = Math.min(760, Math.max(360, 280 + Math.sqrt(dropHeight) * 18 + Math.min(220, distance * 0.12)))
    const state: SettleState = {
      startX,
      startY,
      targetX: target.x,
      targetY: target.y,
      startedAt: null,
      duration,
      bounceHeight: Math.min(34, 10 + dropHeight * 0.1),
      dropHeight,
    }
    settleState = state

    const finish = () => {
      if (settleState !== state) return
      clearSettleHandles()
      settleState = null
      settling.value = false
      applyDockResult(target, dropHeight)
    }
    const step = (timestamp: number) => {
      if (settleState !== state) return
      if (state.startedAt === null) state.startedAt = timestamp
      const elapsed = Math.max(0, timestamp - state.startedAt)
      const t = Math.min(1, elapsed / state.duration)
      const fallT = Math.min(1, t / 0.72)
      const fallEase = fallT * fallT
      const x = state.startX + (state.targetX - state.startX) * (1 - Math.pow(1 - t, 3))
      let y = state.startY + (state.targetY - state.startY) * fallEase
      if (t > 0.72) {
        const u = (t - 0.72) / 0.28
        y = state.targetY - Math.sin(Math.PI * u) * state.bounceHeight * (1 - 0.35 * u)
      }
      position.value = { x, y }
      if (t >= 1) {
        finish()
        return
      }
      scheduleNextSettleTick()
    }
    const scheduleNextSettleTick = () => {
      if (settleState !== state) return
      const raf = (globalThis as { requestAnimationFrame?: (cb: FrameRequestCallback) => number }).requestAnimationFrame
      if (typeof raf === 'function') {
        settleRaf = raf(step)
      } else if (typeof window !== 'undefined') {
        settleTimeout = window.setTimeout(() => {
          settleTimeout = undefined
          step(Date.now())
        }, 16)
      } else {
        finish()
      }
    }
    scheduleNextSettleTick()
  }

  // ---------------------------------------------------------------- 拖拽 / 归边 / 点击 / 双击摸摸头
  let dragState: {
    pointerId: number
    startX: number
    startY: number
    originX: number
    originY: number
    moved: boolean
  } | null = null
  let suppressClickTimer: number | undefined
  let holdTimer: number | undefined
  let held = false

  function activeBounds(): AssistantSize {
    return edgeTab.value ? { width: baseSize.value, height: EDGE_TAB.height } : size.value
  }
  function clearDragClickGuard(): void {
    if (suppressClickTimer !== undefined) {
      window.clearTimeout(suppressClickTimer)
      suppressClickTimer = undefined
    }
  }
  function cleanupDragListeners(): void {
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerUp)
  }
  function clearHoldTimer(): void {
    if (holdTimer !== undefined) {
      window.clearTimeout(holdTimer)
      holdTimer = undefined
    }
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.button > 0 || dragState) return
    const walkingX = canvasMotion.patrolX
    wakeFromRestMode()
    cancelSettle()
    clearDragClickGuard()
    options.onPointerDown?.()
    pressed.value = true
    base.touch()
    held = false
    if (event.pointerType === 'touch') {
      holdTimer = window.setTimeout(() => {
        holdTimer = undefined
        held = true
        openMenu({ clientX: event.clientX, clientY: event.clientY })
      }, 520)
    }
    if (edgeTab.value && event.isTrusted) {
      fabEl?.setPointerCapture?.(event.pointerId)
    }
    if (base.patrolMode.value && !edgeTab.value) {
      position.value = { x: walkingX ?? base.x.value, y: base.y.value }
    }
    const origin = walkingX !== undefined ? position.value : visualPosition.value
    dragState = {
      pointerId: event.pointerId ?? 0,
      startX: event.clientX,
      startY: event.clientY,
      originX: edgeTab.value ? position.value.x : origin.x,
      originY: edgeTab.value ? position.value.y : origin.y,
      moved: false,
    }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
  }

  function onPointerMove(event: PointerEvent): void {
    const state = dragState
    if (!state || (event.pointerId ?? 0) !== state.pointerId) return
    const dx = event.clientX - state.startX
    const dy = event.clientY - state.startY
    if (!state.moved) {
      if (Math.hypot(dx, dy) < ASSISTANT_DRAG_THRESHOLD) return
      state.moved = true
      clearHoldTimer()
      dragging.value = true
      // 拖拽为最高优先级打断（100）：接管自动动作与提醒/睡眠打断，松手后重新进入安静期。
      behaviorMachine?.interrupt({ kind: 'drag' })
      options.onDragStart?.()
    }
    if (event.cancelable) event.preventDefault()
    // 从侧边箭头向左拖出：恢复动画角色精灵并继续自由拖动（隐藏态一并清除）
    if (edgeTab.value && dx <= -18 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (base.hidden.value) base.show()
      edgeTab.value = false
      hovering.value = false
    }
    const x = edgeTab.value ? viewport.value.width - baseSize.value : state.originX + dx
    position.value = clampAssistantPosition(
      { x, y: state.originY + dy },
      activeBounds(),
      viewport.value,
      0,
    )
  }

  function onPointerUp(event: PointerEvent): void {
    const state = dragState
    if (!state || (event.pointerId ?? 0) !== state.pointerId) return
    clearHoldTimer()
    const moved = state.moved
    cleanupDragListeners()
    dragState = null
    dragging.value = false
    pressed.value = false
    // 松手结束拖拽打断；落地回弹期间行为机保持安静期，不会立刻抽动作。
    behaviorMachine?.resolveInterrupt('drag')
    base.touch()
    if (moved) {
      if (edgeTab.value) {
        // 只上下拖侧边箭头：记住箭头高度，不改写小析本体的自由站位。
        position.value = snapAssistantPosition(
          position.value,
          activeBounds(),
          viewport.value,
          0,
          0,
        )
        lastEdgeY = position.value.y
      } else {
        // 松手后由重力回弹到底部安全停靠栏（拖拽期间可临时移开以查看被挡住的分数/表格，松手后回到安全轨道）。
        settleToBottomDock()
      }
    }
    options.onDragEnd?.()
    if ((moved || held) && event.type === 'pointerup') {
      suppressClickTimer = window.setTimeout(clearDragClickGuard, 400)
    }
  }

  /** 从侧边箭头打开抽屉，或关闭抽屉回到本体时：恢复小析原本站位（巡逻时回到当前巡逻点）。 */
  function restoreHomeStaging(): void {
    // 隐藏态点击侧边箭头/拖出即视为恢复，清除 hidden 持久化，避免关闭抽屉后又只剩边缘标签。
    if (base.hidden.value) base.show()
    edgeTab.value = false
    if (base.patrolMode.value) {
      position.value = { x: base.x.value, y: base.y.value }
    } else {
      position.value = clampAssistantPosition(
        { ...homePosition.value },
        size.value,
        viewport.value,
        0,
      )
    }
  }

  function onTouchEnd(event: TouchEvent): void {
    // 侧边箭头轻触打开抽屉；快速滑动后的下一次轻触可能不产生 click，只接管箭头上的轻触。
    if (!edgeTab.value || held || !event.cancelable || event.touches.length || dragState || suppressClickTimer !== undefined) {
      return
    }
    event.preventDefault()
    restoreHomeStaging()
    base.touch()
    options.onOpenMain?.()
  }

  /* ------------------------------- 双击摸摸头 ------------------------------- */
  interface ClickWindow {
    at: number
    x: number
    y: number
    width: number
    height: number
    opened: boolean
  }
  let clickWindow: ClickWindow | null = null
  let clickWindowTimer: number | undefined
  let clickSuppressUntil = 0

  function currentHitRect(): { x: number; y: number; width: number; height: number } {
    const rect = fabEl?.getBoundingClientRect()
    if (rect && rect.width > 0 && rect.height > 0) {
      return { x: rect.left, y: rect.top, width: rect.width, height: rect.height }
    }
    if (edgeTab.value) {
      return { x: viewport.value.width - EDGE_TAB.width, y: position.value.y, width: EDGE_TAB.width, height: EDGE_TAB.height }
    }
    const visual = visualPosition.value
    return { x: visual.x, y: visual.y, width: size.value.width, height: size.value.height }
  }
  function insideClickWindow(event: { clientX?: number; clientY?: number }): boolean {
    const armed = clickWindow
    if (!armed) return false
    if (now() - armed.at > 320) return false
    const cx = Number(event.clientX) || 0
    const cy = Number(event.clientY) || 0
    return (
      cx >= armed.x - 26
      && cx <= armed.x + armed.width + 26
      && cy >= armed.y - 26
      && cy <= armed.y + armed.height + 26
    )
  }
  function disarmDoubleClick(): void {
    if (clickWindowTimer !== undefined) {
      window.clearTimeout(clickWindowTimer)
      clickWindowTimer = undefined
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', onSecondPointer, true)
      window.removeEventListener('click', onSecondClick, true)
    }
    clickWindow = null
    clickSuppressUntil = 0
  }
  function triggerPatFromDoubleClick(): void {
    const armed = clickWindow
    if (!armed) return
    clickWindow = null
    clickSuppressUntil = now() + 460
    if (typeof window !== 'undefined') window.removeEventListener('pointerdown', onSecondPointer, true)
    if (clickWindowTimer !== undefined) {
      window.clearTimeout(clickWindowTimer)
      clickWindowTimer = undefined
    }
    // 首次点击已打开抽屉：第二击按“摸摸头”处理并收回抽屉；若抽屉本来就开着则只触发摸摸头。
    const panelOpen = options.panelOpen ? options.panelOpen() : Boolean(options.drawerOpen?.())
    const shouldClose = armed.opened && panelOpen
    if (shouldClose) options.onCloseMain?.()
    pat()
    if (typeof window !== 'undefined') {
      clickWindowTimer = window.setTimeout(() => disarmDoubleClick(), 480)
    }
  }
  function onSecondPointer(event: PointerEvent): void {
    if (!insideClickWindow(event)) return
    event.preventDefault()
    event.stopPropagation()
    triggerPatFromDoubleClick()
  }
  function onSecondClick(event: MouseEvent): void {
    if (now() <= clickSuppressUntil) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (!insideClickWindow(event)) return
    event.preventDefault()
    event.stopPropagation()
    triggerPatFromDoubleClick()
  }
  function armDoubleClick(opened: boolean, hitRect: { x: number; y: number; width: number; height: number }): void {
    if (typeof window === 'undefined') return
    disarmDoubleClick()
    clickWindow = { at: now(), ...hitRect, opened }
    window.addEventListener('pointerdown', onSecondPointer, true)
    window.addEventListener('click', onSecondClick, true)
    clickWindowTimer = window.setTimeout(() => disarmDoubleClick(), 360)
  }

  function onClick(event?: MouseEvent): void {
    if (suppressClickTimer !== undefined) {
      clearDragClickGuard()
      return
    }
    if (menuOpen.value) {
      closeMenu()
      return
    }
    wakeFromRestMode()
    base.touch()
    options.onInteract?.()
    if (edgeTab.value) {
      // 收起箭头点击展开：清理悬停/停顿残留，避免把 hover 气泡或悬停动画带进抽屉。
      if (hovering.value) behaviorMachine?.resolveInterrupt('click')
      hovering.value = false
      clearHoverLeaveTimer()
      hoverPatrolHold.value = false
      if (bubbleKind.value === 'hover') dismissBubble()
      restoreHomeStaging()
      options.onOpenMain?.()
      return
    }
    // 2 秒内连戳 >= 5 次：触发 dizzy_spin（并由桥接帧过渡到 pant_bend），不再切换抽屉。
    if (registerPoke()) return
    // 轻点切换主抽屉：已展开时再点关闭；关闭后回到精灵形态（由外层 outside-click 统一收纳）。
    if (options.panelOpen?.()) {
      options.onCloseMain?.()
      return
    }
    // 未展开：先给一小句问候 + happy 挥手，再打开对话抽屉；同时布防 320ms 双击摸摸头判定。
    greetOnClick()
    const hitRect = currentHitRect()
    options.onOpenMain?.()
    armDoubleClick(true, hitRect)
  }

  // ---------------------------------------------------------------- 右键菜单（outside / Esc / scroll 关闭）
  function clampMenuPosition(): void {
    const width = menuEl?.offsetWidth || 224
    const height = menuEl?.offsetHeight || 320
    menuX.value = Math.max(8, Math.min(menuX.value, Math.max(8, viewport.value.width - width - 8)))
    menuY.value = Math.max(8, Math.min(menuY.value, Math.max(8, viewport.value.height - height - 8)))
  }
  function onMenuOutsidePointer(event: Event): void {
    if (!menuOpen.value) return
    const target = event.target
    if (target instanceof Node && menuEl?.contains(target)) return
    closeMenu()
  }
  function onMenuKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return
    if (menuOpen.value) {
      event.preventDefault()
      event.stopPropagation()
      closeMenu()
      options.onInteract?.()
      return
    }
    if (alarmDialogOpen.value) {
      event.preventDefault()
      event.stopPropagation()
      closeAlarmDialog()
    }
  }
  function onMenuScroll(event?: Event): void {
    if (!menuOpen.value) return
    // 菜单自身滚动（极窄视口）不关闭；页面/容器滚动立即关闭右键菜单。
    const target = event?.target
    if (target instanceof Node && menuEl?.contains(target)) return
    closeMenu()
  }
  function onMenuResize(): void {
    if (menuOpen.value) closeMenu()
  }
  function openMenu(event?: { clientX?: number; clientY?: number }): void {
    const fallbackX = visualPosition.value.x + visualSize.value.width * 0.5
    const fallbackY = visualPosition.value.y + visualSize.value.height * 0.75
    const cx = Number.isFinite(Number(event?.clientX)) && event?.clientX ? Number(event.clientX) : fallbackX
    const cy = Number.isFinite(Number(event?.clientY)) && event?.clientY ? Number(event.clientY) : fallbackY
    menuX.value = cx
    menuY.value = cy
    menuOpen.value = true
    base.touch()
    options.onMenuOpen?.()
    void nextTick(() => {
      if (menuOpen.value) clampMenuPosition()
    })
  }
  function closeMenu(): void {
    if (!menuOpen.value) return
    menuOpen.value = false
    options.onMenuClose?.()
  }
  function toggleMenu(event?: { clientX?: number; clientY?: number }): void {
    if (menuOpen.value) closeMenu()
    else openMenu(event)
  }

  // ---------------------------------------------------------------- 闹钟（轻量单次提醒）
  function formatAlarmCountdown(a: AssistantPetAlarm | null, nowMs = alarmNow.value): string {
    if (!a) return ''
    const remain = Math.max(0, a.at - nowMs)
    const minutes = Math.round(remain / 60_000)
    if (remain <= 60_000) return '不到 1 分钟后提醒'
    if (minutes < 60) return `${minutes} 分钟后提醒`
    const h = Math.floor(minutes / 60)
    const m = minutes % 60
    return m ? `${h} 小时 ${m} 分钟后提醒` : `${h} 小时后提醒`
  }
  const alarmText = computed(() => formatAlarmCountdown(alarm.value))
  function clearAlarmTimer(): void {
    if (alarmTimer !== undefined) {
      window.clearTimeout(alarmTimer)
      alarmTimer = undefined
    }
  }
  function clearAlarmTick(): void {
    if (alarmTickTimer !== undefined) {
      window.clearInterval(alarmTickTimer)
      alarmTickTimer = undefined
    }
  }
  function ensureAlarmTick(): void {
    if (alarmTickTimer !== undefined) return
    alarmTickTimer = window.setInterval(() => {
      alarmNow.value = now()
    }, 1000)
  }
  function pushSystemNotification(a: AssistantPetAlarm): void {
    try {
      const NotificationCtor = (globalThis as { Notification?: typeof Notification }).Notification
      if (typeof NotificationCtor === 'function' && NotificationCtor.permission === 'granted') {
        new NotificationCtor('小析提醒', {
          body: a.label || '到点啦，起来活动一下、喝口水吧～',
          tag: 'xiaoxi-pet-alarm',
        })
      }
    } catch {
      // 浏览器不支持或被拦截时仅使用页内气泡提醒
    }
  }
  function fireAlarm(): void {
    clearAlarmTimer()
    clearAlarmTick()
    const fired = alarm.value
    alarm.value = null
    saveAssistantPetAlarm(null)
    alarmNow.value = now()
    if (!fired) return
    const text = fired.label ? `⏰ ${fired.label}` : '⏰ 到点啦，起来活动一下、喝口水吧～'
    say('alarm', text, ASSISTANT_ALARM_BUBBLE_MS)
    pushSystemNotification(fired)
    try {
      window.dispatchEvent(new CustomEvent('xiaoxi:alarm', { detail: fired }))
    } catch {
      // ignore
    }
    options.onAlarmFire?.(fired)
  }
  function scheduleAlarmTimer(): void {
    clearAlarmTimer()
    if (!alarm.value) return
    const delay = alarm.value.at - now()
    if (delay <= 0) {
      fireAlarm()
      return
    }
    alarmTimer = window.setTimeout(() => {
      alarmTimer = undefined
      fireAlarm()
    }, delay)
    ensureAlarmTick()
  }
  function normalizeAlarmForNow(a: AssistantPetAlarm | null): AssistantPetAlarm | null {
    return a && a.at > now() ? a : null
  }
  function setAlarm(next: AssistantPetAlarm | null): AssistantPetAlarm | null {
    const normalized = normalizeAlarmForNow(next)
    alarm.value = normalized
    alarmNow.value = now()
    saveAssistantPetAlarm(normalized)
    scheduleAlarmTimer()
    if (normalized) ensureAlarmTick()
    else clearAlarmTick()
    return normalized
  }
  function setAlarmInMinutes(minutes: number, label = ''): AssistantPetAlarm | null {
    const mins = Math.max(1, Math.round(minutes))
    const at = now() + mins * 60_000
    const next: AssistantPetAlarm = {
      at,
      label: label.trim().slice(0, 40),
      time: formatAssistantPetAlarmTime(at),
      minutes: mins,
    }
    return setAlarm(next)
  }
  function setAlarmAtTime(hhmm: string, label = ''): AssistantPetAlarm | null {
    const at = nextAssistantAlarmAt(hhmm, now())
    if (at === null) return null
    return setAlarm({ at, label: label.trim().slice(0, 40), time: hhmm })
  }
  function clearAlarm(): void {
    setAlarm(null)
    alarmDialogOpen.value = false
    clearAlarmTick()
  }
  async function requestNotificationPermission(): Promise<'unsupported' | NotificationPermission> {
    try {
      const NotificationCtor = (globalThis as { Notification?: typeof Notification }).Notification
      if (typeof NotificationCtor !== 'function') {
        notificationState.value = 'unsupported'
        return 'unsupported'
      }
      if (NotificationCtor.permission === 'granted' || NotificationCtor.permission === 'denied') {
        notificationState.value = NotificationCtor.permission
        return NotificationCtor.permission
      }
      const result = await NotificationCtor.requestPermission()
      notificationState.value = result
      return result
    } catch {
      notificationState.value = 'unsupported'
      return 'unsupported'
    }
  }
  async function openAlarmDialog(): Promise<void> {
    closeMenu()
    alarmDialogOpen.value = true
    alarmNow.value = now()
    ensureAlarmTick()
    options.onAlarmOpen?.()
    try {
      const NotificationCtor = (globalThis as { Notification?: typeof Notification }).Notification
      if (typeof NotificationCtor === 'function') notificationState.value = NotificationCtor.permission
      else notificationState.value = 'unsupported'
    } catch {
      notificationState.value = 'unsupported'
    }
  }
  function closeAlarmDialog(): void {
    if (!alarmDialogOpen.value) return
    alarmDialogOpen.value = false
    if (alarm.value) scheduleAlarmTimer()
    else {
      clearAlarmTimer()
      clearAlarmTick()
    }
    options.onAlarmClose?.()
  }

  // ---------------------------------------------------------------- 最上层显示（CSS 层级 + 宿主 hook）
  function applyAlwaysOnTop(on: boolean): void {
    const g = globalThis as {
      __xiaoxiSetAlwaysOnTop?: (value: boolean) => void
      __TAURI__?: { window?: { getCurrentWindow?: () => { setAlwaysOnTop?: (value: boolean) => unknown } } }
      dispatchEvent?: (event: Event) => boolean
    }
    try {
      if (typeof g.__xiaoxiSetAlwaysOnTop === 'function') g.__xiaoxiSetAlwaysOnTop(on)
      else g.__TAURI__?.window?.getCurrentWindow?.()?.setAlwaysOnTop?.(on)
    } catch {
      // 宿主不支持时仅使用 Web 高层级
    }
    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('xiaoxi:always-on-top', { detail: { on } }))
      }
    } catch {
      // ignore
    }
    options.onAlwaysOnTop?.(on)
  }
  function setAlwaysOnTop(on: boolean): void {
    alwaysOnTop.value = on
    saveAssistantAlwaysOnTop(on)
    applyAlwaysOnTop(on)
    base.touch()
    options.onInteract?.()
  }
  function toggleAlwaysOnTop(): void {
    setAlwaysOnTop(!alwaysOnTop.value)
  }

  // ---------------------------------------------------------------- 缩放 / 巡逻 / 停靠 / 隐藏
  function clampPositionToViewport(): void {
    if (edgeTab.value) {
      position.value = clampAssistantPosition(position.value, { width: baseSize.value, height: EDGE_TAB.height }, viewport.value, 0)
      homePosition.value = clampAssistantPosition(homePosition.value, size.value, viewport.value, 0)
      lastEdgeY = position.value.y
    } else {
      position.value = clampAssistantPosition(homePosition.value, size.value, viewport.value, 0)
      homePosition.value = { ...position.value }
    }
  }
  function setScale(next: AssistantPetScale): void {
    const normalized = normalizeAssistantPetScale(next)
    scale.value = normalized
    saveAssistantPetScale(normalized)
    base.touch()
    options.onInteract?.()
    // 尺寸变化后：巡逻轨道由 useMascotPet 监听 size 自动重算；自由位置重新钳制，保证不裁切。
    if (base.patrolMode.value && !edgeTab.value) {
      base.refreshBounds(petTrackLeft())
      base.setPatrolAnchor(patrolStyleActive.value ? base.x.value : position.value.x)
      position.value = { x: base.x.value, y: base.y.value }
    } else if (edgeTab.value) {
      homePosition.value = clampAssistantPosition(homePosition.value, size.value, viewport.value, 0)
      position.value = clampAssistantPosition(
        { x: viewport.value.width - baseSize.value, y: position.value.y },
        { width: baseSize.value, height: EDGE_TAB.height },
        viewport.value,
        0,
      )
      lastEdgeY = position.value.y
      saveAssistantPosition(homePosition.value)
    } else {
      position.value = clampAssistantPosition(homePosition.value, size.value, viewport.value, 0)
      homePosition.value = { ...position.value }
      lastEdgeY = null
      saveAssistantPosition(position.value)
    }
    if (menuOpen.value) void nextTick(clampMenuPosition)
  }
  function togglePatrolMode(): void {
    // 「运动休闲 / 休息模式」与散步互斥：从手动模式切回散步时先清除手动模式。
    if (activityMode.value !== null) {
      const keepPatrolling = base.patrolMode.value
      setActivityMode(null, { silent: true })
      if (keepPatrolling) {
        edgeTab.value = false
        base.refreshBounds(petTrackLeft())
        base.setPatrolAnchor(patrolStyleActive.value ? base.x.value : position.value.x)
        options.onInteract?.()
        return
      }
    }
    const wasPatrolling = base.patrolMode.value
    base.togglePatrol()
    const nowPatrolling = base.patrolMode.value
    if (!nowPatrolling && wasPatrolling) {
      position.value = clampAssistantPosition(
        { x: base.x.value, y: base.y.value },
        size.value,
        viewport.value,
        0,
      )
      homePosition.value = { ...position.value }
      lastEdgeY = null
      saveAssistantPosition(position.value)
      options.onInteract?.()
    } else if (nowPatrolling) {
      edgeTab.value = false
      suggestWardrobeOutfit('patrol', { silent: true })
      base.refreshBounds(petTrackLeft())
      base.setPatrolAnchor(patrolStyleActive.value ? base.x.value : position.value.x)
      options.onInteract?.()
    } else {
      options.onInteract?.()
    }
    if (base.reducedMotion.value && base.patrolPreference.value === true) {
      say('info', '已开启桌面散步偏好；系统“减少动态效果”开启期间不会移动', 3600)
    }
  }
  /**
   * 空闲归边：收为右侧边缘标签（侧边栏）。
   * - 巡逻中：贴右下底部安全线（底边距 = 巡逻地面偏移 8px），不再悬浮在旧停靠栏顶部；
   * - 自由站位：与桌宠脚底（地面线）对齐，保留其垂直位置/箭头拖动记忆，不改写本体站位；
   * - 同时清理悬停态与气泡，避免收起后残留 hover 气泡/悬停动画。
   */
  function collapseToEdge(): void {
    dismissBubble()
    if (hovering.value) behaviorMachine?.resolveInterrupt('click')
    hovering.value = false
    clearHoverLeaveTimer()
    hoverPatrolHold.value = false
    const edgeSize = { width: baseSize.value, height: EDGE_TAB.height }
    let edgeY: number
    if (base.patrolMode.value) {
      edgeY = Math.max(0, viewport.value.height - EDGE_TAB.height - 8)
    } else if (edgeTab.value) {
      edgeY = position.value.y
    } else if (lastEdgeY !== null) {
      edgeY = lastEdgeY
    } else {
      edgeY = homePosition.value.y + size.value.height - EDGE_TAB.height
    }
    edgeTab.value = true
    hoverCooldownUntil = 0
    position.value = clampAssistantPosition(
      { x: viewport.value.width - baseSize.value, y: edgeY },
      edgeSize,
      viewport.value,
      0,
    )
    lastEdgeY = position.value.y
  }
  /** 关闭抽屉后回到精灵形态：散步时回停靠栏，否则回到用户放置的原始站位。 */
  function returnFromEdge(): void {
    restoreHomeStaging()
    saveAssistantPosition(position.value)
  }
  async function dockToCorner(): Promise<void> {
    base.setPatrolPreference(false)
    edgeTab.value = false
    closeMenu()
    closeAlarmDialog()
    // 等 patrolMode 监听把位置同步到停靠栏后，再落到右下角安全区。
    await nextTick()
    const corner = clampAssistantPosition(
      {
        x: viewport.value.width - size.value.width,
        y: viewport.value.height - size.value.height - 12,
      },
      size.value,
      viewport.value,
      0,
    )
    position.value = corner
    homePosition.value = { ...corner }
    lastEdgeY = null
    saveAssistantPosition(corner)
    base.refreshBounds(petTrackLeft())
    base.touch()
    options.onDock?.()
    options.onInteract?.()
  }
  function hidePet(): void {
    cancelSettle()
    // 隐藏=收进右侧侧边栏：复用空闲归边路径（边缘标签即恢复入口），不再切到独立恢复胶囊。
    collapseToEdge()
    base.hide()
    closeMenu()
    closeAlarmDialog()
    dismissBubble()
    disarmDoubleClick()
    clearHoldTimer()
    pressed.value = false
    dragging.value = false
    if (dragState) {
      cleanupDragListeners()
      dragState = null
    }
    options.onHide?.()
  }
  function restorePet(): void {
    cancelSettle()
    base.show()
    edgeTab.value = false
    closeMenu()
    base.refreshBounds(petTrackLeft())
    if (base.patrolMode.value) {
      position.value = clampAssistantPosition(
        { x: base.x.value, y: base.y.value },
        size.value,
        viewport.value,
        0,
      )
      homePosition.value = { ...position.value }
      base.setPatrolAnchor(position.value.x)
    } else {
      position.value = clampAssistantPosition(homePosition.value, size.value, viewport.value, 0)
      homePosition.value = { ...position.value }
    }
    base.touch()
    options.onRestored?.()
    options.onInteract?.()
  }
  function focusPet(): void {
    fabEl?.focus?.()
  }
  function setFabElement(el: HTMLElement | null): void {
    fabEl = el
  }
  function setMenuElement(el: HTMLElement | null): void {
    menuEl = el
    if (el && menuOpen.value) void nextTick(clampMenuPosition)
  }
  function setAlarmDialogElement(el: HTMLElement | null): void {
    alarmDialogEl = el
  }

  // ---------------------------------------------------------------- 位置/视口联动
  function handleWindowResize(): void {
    cancelSettle()
    const keepRight = edgeTab.value || fabDocked.value
    viewport.value = {
      width: (typeof window !== 'undefined' && window.innerWidth) || 1024,
      height: (typeof window !== 'undefined' && window.innerHeight) || 768,
    }
    base.refreshBounds(petTrackLeft())
    if (base.patrolMode.value && !edgeTab.value) {
      position.value = { x: base.x.value, y: base.y.value }
    } else if (edgeTab.value) {
      homePosition.value = clampAssistantPosition(homePosition.value, size.value, viewport.value, 0)
      position.value = clampAssistantPosition(
        { x: viewport.value.width - baseSize.value, y: position.value.y },
        size.value,
        viewport.value,
        0,
      )
      lastEdgeY = position.value.y
    } else {
      const home = clampAssistantPosition(homePosition.value, size.value, viewport.value, 0)
      const nextHome = keepRight
        ? clampAssistantPosition(
            { x: viewport.value.width - baseSize.value, y: home.y },
            size.value,
            viewport.value,
            0,
          )
        : home
      homePosition.value = nextHome
      position.value = { ...nextHome }
    }
    if (menuOpen.value) closeMenu()
  }
  let mainObserver: ResizeObserver | null = null
  function observeMainBounds(): void {
    if (typeof ResizeObserver === 'undefined' || typeof document === 'undefined') return
    const main = document.querySelector('.main')
    if (!main) return
    mainObserver = new ResizeObserver(() => {
      base.refreshBounds(petTrackLeft())
      if (base.patrolMode.value && !edgeTab.value && !dragging.value) {
        position.value = { x: base.x.value, y: base.y.value }
      } else {
        clampPositionToViewport()
      }
    })
    mainObserver.observe(main)
  }

  watch(
    () => base.patrolMode.value,
    (on, wasOn) => {
      if (on) {
        edgeTab.value = false
        base.refreshBounds(petTrackLeft())
        base.setPatrolAnchor(position.value.x)
        position.value = { x: base.x.value, y: base.y.value }
      } else if (wasOn && !base.hidden.value && !edgeTab.value) {
        position.value = clampAssistantPosition(
          { x: base.x.value, y: base.y.value },
          size.value,
          viewport.value,
          0,
        )
        homePosition.value = { ...position.value }
        lastEdgeY = null
      }
    },
  )
  watch(base.hidden, (hidden) => {
    if (hidden) {
      cancelSettle()
      // 隐藏统一保留右侧边缘标签；不再把 edgeTab 关掉露出旧恢复胶囊。
      edgeTab.value = true
      closeMenu()
      closeAlarmDialog()
      dismissBubble()
      disarmDoubleClick()
      if (dragState) {
        cleanupDragListeners()
        dragState = null
        dragging.value = false
        pressed.value = false
      }
    }
  })

  // 最后一次安全横坐标（非贴边、非拖拽中的自由站位）节流写入 localStorage，刷新/重挂载后恢复。
  if (typeof window !== 'undefined') {
    watch(
      () => homePosition.value.x,
      (x) => {
        if (disposed || edgeTab.value || dragging.value) return
        if (lastXSaveTimer !== undefined) {
          window.clearTimeout(lastXSaveTimer)
          lastXSaveTimer = undefined
        }
        lastXSaveTimer = window.setTimeout(() => {
          lastXSaveTimer = undefined
          if (disposed || edgeTab.value || dragging.value) return
          const safe = clampAssistantPosition(
            { x: homePosition.value.x, y: homePosition.value.y },
            size.value,
            viewport.value,
            0,
          )
          saveAssistantPetLastX(safe.x)
        }, LAST_X_SAVE_DEBOUNCE_MS)
      },
      { immediate: true },
    )
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('resize', handleWindowResize)
    window.addEventListener('pointerdown', onMenuOutsidePointer, true)
    window.addEventListener('keydown', onMenuKeydown, true)
    window.addEventListener('scroll', onMenuScroll, true)
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onPageVisibilityChange)
    if (import.meta.env.DEV) {
      // 开发/自动化验收钩子：只读行为快照 + 强制抽一次自动动作（生产构建不挂载）。
      ;(window as unknown as Record<string, unknown>).__XIAOXI_PET_BEHAVIOR__ = {
        snapshot: () => behaviorSnapshot(),
        forceAuto: () => behaviorForceAuto(),
        interruptReminder: (payload: Parameters<typeof interruptReminder>[0]) => interruptReminder(payload),
      }
    }
  }
  observeMainBounds()
  if (alarm.value) scheduleAlarmTimer()
  if (alwaysOnTop.value) applyAlwaysOnTop(true)

  function dispose(): void {
    if (disposed) return
    disposed = true
    if (lastXSaveTimer !== undefined) {
      window.clearTimeout(lastXSaveTimer)
      lastXSaveTimer = undefined
    }
    try {
      saveAssistantPetLastX(
        clampAssistantPosition(homePosition.value, size.value, viewport.value, 0).x,
      )
    } catch {
      // 忽略卸载时的存储异常
    }
    behaviorMachine?.stop()
    behaviorMachine = null
    behaviorState.value = 'stopped'
    behaviorDirective.value = null
    behaviorAction.value = null
    clearPatrolCycleTimers()
    clearSleepBubbleLoop()
    clearBubbleTimer()
    clearCues()
    clearSubmitTimer()
    stopLoopTicker()
    clearWakeTimer()
    clearPantingTimer()
    clearHoverLeaveTimer()
    cancelSettle()
    clearLandingTimer()
    wardrobePreload?.dispose()
    wardrobePreload = null
    clearAlarmTimer()
    clearAlarmTick()
    clearHoldTimer()
    clearDragClickGuard()
    disarmDoubleClick()
    if (clickFlashTimer !== undefined) {
      window.clearTimeout(clickFlashTimer)
      clickFlashTimer = undefined
    }
    cleanupDragListeners()
    mainObserver?.disconnect()
    mainObserver = null
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', handleWindowResize)
      window.removeEventListener('pointerdown', onMenuOutsidePointer, true)
      window.removeEventListener('keydown', onMenuKeydown, true)
      window.removeEventListener('scroll', onMenuScroll, true)
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onPageVisibilityChange)
      if (import.meta.env.DEV) {
        delete (window as unknown as Record<string, unknown>).__XIAOXI_PET_BEHAVIOR__
      }
    }
    base.dispose()
  }

  if (getCurrentInstance()) onBeforeUnmount(dispose)

  return {
    ...base,
    outfit: wardrobeOutfit,
    outfitConfig: wardrobeOutfitConfig,
    outfits: wardrobeOutfits,
    setOutfit,
    wardrobeOutfit,
    wardrobeOutfitConfig,
    wardrobeOutfits,
    wardrobeManual,
    setWardrobeOutfit,
    suggestWardrobeOutfit,
    wardrobeAction,
    wardrobeFrame,
    scale,
    size,
    baseSize,
    position,
    viewport,
    visualPosition,
    visualSize,
    edgeTab,
    dragging,
    hovering,
    patrolIdle,
    fabStyle,
    fabDocked,
    fabClassNames,
    blushing,
    overlayState,
    frame,
    frameMeta,
    frameStates,
    behaviorState,
    behaviorAction,
    behaviorPose,
    behaviorDirective,
    behaviorSnapshot,
    behaviorForceAuto,
    interruptReminder,
    framePreset,
    setFramePreset,
    transitionTo,
    settling,
    landing,
    waking,
    blinkSignal,
    triggerBlink,
    panting,
    registerPoke,
    triggerDizzySpin,
    activityMode,
    sprintMode,
    setActivityMode,
    toggleLeisureMode,
    toggleRestMode,
    setSprintMode,
    playCue,
    playCues,
    clearCues,
    finishChatRequest,
    triggerGreet,
    triggerAiThinking,
    triggerChatSubmit,
    triggerChatResponse,
    triggerHappy,
    triggerPointTip,
    triggerAlert,
    triggerExhausted,
    triggerHydrate,
    triggerCheckInDone,
    triggerReportReady,
    triggerLowScore,
    triggerHeavyLoad,
    dismissBubble,
    bubbleVisible,
    bubbleText,
    bubbleKind,
    bubbleStyle,
    menuOpen,
    menuX,
    menuY,
    alwaysOnTop,
    alarm,
    alarmDialogOpen,
    alarmNow,
    alarmText,
    notificationState,
    canvasMotion,
    setFabElement,
    setMenuElement,
    setAlarmDialogElement,
    onPointerDown,
    onClick,
    onTouchEnd,
    onHoverStart,
    onHoverEnd,
    onFocus,
    onBlur,
    focusPet,
    setScale,
    togglePatrolMode,
    togglePatrol: togglePatrolMode,
    collapseToEdge,
    returnFromEdge,
    dockToCorner,
    hidePet,
    restorePet,
    hide: hidePet,
    show: restorePet,
    pat,
    openMenu,
    closeMenu,
    openAlarmDialog,
    closeAlarmDialog,
    setAlarmInMinutes,
    setAlarmAtTime,
    clearAlarm,
    requestNotificationPermission,
    toggleAlwaysOnTop,
    setAlwaysOnTop,
    dispose,
  }
}

export type { AssistantOutfitId, AssistantPatrolPreference, AssistantPetScale, MascotPetState }
export type { XiaoXiPetActivityMode }

