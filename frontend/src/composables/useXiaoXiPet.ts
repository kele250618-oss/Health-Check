import { XIAO_XI_SPORT_RELAX_TOTAL_MS } from '@/config/xiaoxiSportRelax'
import { isOneShot, resolveAction, XIAO_XI_WAVE_FRAME_MS, XIAO_XI_CHEER_FRAME_MS, type Action } from '@/pet/actions'
import { computed, getCurrentInstance, nextTick, onBeforeUnmount, ref, watch, type ComputedRef, type Ref } from 'vue'
import { useMascotPet, type MascotPetApi } from '@/composables/useMascotPet'
import {
  isClarifyingQuestion,
  normalizeXiaoXiPetActivityMode,
  shouldFollowPointTip,
  type XiaoXiPetActivityMode,
} from '@/config/xiaoxiFrames'
import {
  XIAO_XI_64_FRAME_IDS,
  XIAO_XI_64_FRAME_MAP,
  XIAO_XI_64_LOOPS,
  getXiaoXiFramePreset,
  normalizeXiaoXi64Frame,
  normalizeXiaoXiFramePreset,
  type XiaoXi64LoopName,
  type XiaoXiFrame64Key,
  type XiaoXiFrame64Meta,
  type XiaoXiFramePresetId,
} from '@/config/xiaoxiFrames64'
import {
  XIAO_XI_WARDROBE_OUTFIT_LIST,
  normalizeXiaoXiWardrobeAction,
  normalizeXiaoXiWardrobeOutfit,
  suggestXiaoXiWardrobeOutfit,
  xiaoXiWardrobeFrame,
  xiaoXiWardrobeOutfitMeta,
  type XiaoXiWardrobeFrameMeta,
  type XiaoXiWardrobeLookupAction,
  type XiaoXiWardrobeOutfit,
  type XiaoXiWardrobeOutfitMeta,
  type XiaoXiWardrobeSuggestionContext,
} from '@/config/xiaoxiWardrobe'
import type { XiaoXiLiftedFrameKey } from '@/config/xiaoxiOutfits'
import {
  getXiaoXiActionFlow,
  resolveXiaoXiActionTotalDurationMs,
  resolveXiaoXiActionTransitionMs,
  type XiaoXiActionFlowId,
} from '@/config/xiaoxiActionFlow'
import {
  nextXiaoXiAutoAction,
  nextXiaoXiAutoActionQuietMs,
  XIAO_XI_AUTO_ACTION_HISTORY_SIZE,
} from '@/pet/xiaoxiAutoActions'
import {
  XiaoXiActionFlowMachine,
  type XiaoXiActionFlowSnapshot,
  type XiaoXiActionRejectReason,
  type XiaoXiActionState,
} from '@/pet/xiaoxiActionFlowMachine'
import {
  XIAOXI_PATROL_FALLBACK_WALK_POSES,
  isXiaoXiPatrolFrameKey,
  xiaoXiPatrolAnchorOffsetX,
  xiaoXiPatrolBakedFacing,
  xiaoXiPatrolFallbackWalkPoseByIndex,
  xiaoXiPatrolFrameUrl,
  xiaoXiPatrolOutfitSupportsPack,
  type XiaoxiPatrolBakedFacing,
} from '@/config/xiaoxiPatrol'

export type XiaoXiPetFrame = XiaoXiFrame64Key
export type {
  XiaoXiWardrobeLookupAction,
  XiaoXiWardrobeOutfit,
  XiaoXiWardrobeOutfitMeta,
  XiaoXiWardrobeSuggestionContext,
}
import {
  type AssistantPosition,
  type AssistantSize,
  type AssistantViewport,
} from '@/utils/assistant'
import {
  ASSISTANT_PAT_BUBBLE_MS,
  ASSISTANT_PAT_COOLDOWN_MS,
  ASSISTANT_PET_BASE_SIZE,
  ASSISTANT_PET_COMPACT_SIZE,
  ASSISTANT_PET_SLEEP_AFTER_MS,
  ASSISTANT_PET_WALK_SPEED,
  MASCOT_SLEEP_BUBBLE_TEXT,
  type AssistantOutfitId,
  type AssistantPatrolPreference,
  type AssistantPetAlarm,
  type AssistantPetScale,
  type MascotPetState,
} from '@/utils/assistantWardrobe'
import { createPetBubbles } from '@/composables/pet/bubbles'
import { createPetPlacement } from '@/composables/pet/placement'
import { createPetReminders } from '@/composables/pet/reminders'
import { createPetPointer, type PetPointerApi } from '@/composables/pet/pointer'
import type { PetBubbleKind } from '@/composables/pet/types'
import {
  loadAssistantPetScale,
  loadXiaoXiFramePreset,
  loadXiaoXiPetActivityMode,
  loadXiaoXiWardrobeManual,
  loadXiaoXiWardrobeOutfit,
  resolveInitialPetPosition,
  saveAssistantPosition,
  saveXiaoXiFramePreset,
  saveXiaoXiPetActivityMode,
  saveXiaoXiWardrobeManual,
  saveXiaoXiWardrobeOutfit,
} from '@/composables/pet/persistence'
import {
  type PetBehaviorActionId,
  type PetBehaviorDirective,
  type PetBehaviorSnapshot,
  type PetBehaviorState,
} from '@/utils/petBehavior'
import { createPetBehaviorBridge } from '@/composables/pet/behaviorBridge'

export type XiaoXiPetBubbleKind = PetBubbleKind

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
  /** 右键菜单显式开启散步：通知外层收起首屏问候气泡，避免问候占位继续暂停散步。 */
  onPatrolEnabled?: () => void
  onAlarmFire?: (alarm: AssistantPetAlarm) => void
  now?: () => number
  /** 可注入随机数（自主行为 IDLE 等待、散步时长与方向；单测用于确定性推进）。 */
  random?: () => number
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
  /** @deprecated 已取消底部停靠栏与停靠态，保留字段恒为 false 以兼容旧调用方。 */
  patrolDockedAtBottom: ComputedRef<boolean>
  fabClassNames: Ref<Record<string, boolean>>
  blushing: Ref<boolean>
  overlayState: Ref<MascotPetState>
  /** 64 帧（8×8）动作图当前帧语义键（单一事实源），如 idle / walk_1..4 / greet_talk / pom_cheer 等。 */
  frame: Ref<XiaoXiPetFrame>
  action: Ref<Action>
  finishOneShot: (action: Action) => void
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
  /** 当前实际巡逻帧键（walk_r_* / walk_l_* / bump_* / turn_*；非巡逻态为空串）。 */
  patrolFrameKey: ComputedRef<string>
  /** DOM 回退层专用：运动装 200×200 原生巡逻帧 URL（其他穿搭/非巡逻态为空串）。 */
  patrolDomFrameSrc: ComputedRef<string>
  /** DOM 回退层专用：原生巡逻帧已预烘焙的像素朝向；非原生帧为 null。 */
  patrolDomBakedFacing: ComputedRef<XiaoxiPatrolBakedFacing | null>
  /** DOM 回退层专用：原生巡逻帧视觉重心补偿（源帧 200×200 像素，正值向右）；无补偿为 0。 */
  patrolDomAnchorOffsetX: ComputedRef<number>
  /** DOM 回退层专用：无独立素材时映射到旧 Q 版 walk_a/b/c 或 idle 的动作键。 */
  patrolDomFrame: ComputedRef<XiaoXiPetFrame>
  /** DOM 回退层专用：按帧键阶段（旧朝向→正向→新朝向）给出的镜像方向；原生预烘焙帧返回 null。 */
  patrolDomDirection: ComputedRef<'left' | 'right' | null>
  /** 「穿搭与帧预设」当前选择（auto/calm/walking/focus/cheer/rest），持久化到 localStorage。 */
  framePreset: Ref<XiaoXiFramePresetId>
  setFramePreset: (preset: XiaoXiFramePresetId | string, options?: { silent?: boolean }) => void
  /** 过渡到指定 64 帧状态：带最短停留保护、可选桥接帧（fall_air→dizzy_spin→pant_bend、pant_bend→drink_bottle）与排队。 */
  transitionTo: (nextState: XiaoXiPetFrame | string, opts?: XiaoXiTransitionOptions) => void
  /** 拖拽松手后的重力回弹到底部停靠动画进行中。 */
  settling: Ref<boolean>
  /** 拎起悬空（抓起帧 / 拖拽 / 松手后自由落体）中；落地切回地面底部锚点并恢复 idle/散步。 */
  lifted: Ref<boolean>
  /** 已松手、正在重力落回地面基线过程中。 */
  liftFalling: Ref<boolean>
  /** 当前拎起帧键：lifted_1 惊讶抓起 / lifted_2 左晃 / lifted_3 右晃 / lifted_4 闭眼悬停。 */
  liftFrameKey: Ref<XiaoXiLiftedFrameKey>
  /** 最近一次水平拖拽速度（px/s，正值向右；静止 120ms 后归零）。 */
  liftVx: Ref<number>
  /** 重力落地瞬间的 1 次微回弹动画触发。 */
  landing: Ref<boolean>
  /** 行动流库当前状态：'idle' 或正在播放的行动流 id（neutral_wave / happy / angry_pout / sad）。 */
  actionState: Ref<XiaoXiActionState>
  /** 最近一次 playAction 被拒原因（成功或尚未请求时为 null）。 */
  actionRejectReason: Ref<XiaoXiActionRejectReason | null>
  /** 请求播放行动流：播放中动作锁拒绝抢占，播完冷却期内拒绝连点；成功返回 true。 */
  playAction: (actionId: string) => boolean
  /** 由可见渲染层每帧调用：按钳制后的 dt 推进行动流状态机并返回当前帧快照。 */
  tickActionFlow: (rawDtMs: number) => XiaoXiActionFlowSnapshot
  /** 只读行动流调试快照。 */
  getActionFlowSnapshot: () => XiaoXiActionFlowSnapshot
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
  autoExercise: Ref<'off' | 'brisk' | 'relax'>
  finishAutoExercise: () => void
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
  dispose: () => void
}

/**
 * 小析桌宠交互总控：状态机/巡逻（复用 useMascotPet）+ 悬浮定位与 GPU 缩放 + 拖拽 + 右键菜单
 * + 闹钟 + 悬停/摸摸头气泡。全部为页面内前端 UI/偏好，不触达业务接口与数据，也不调用桌面窗口能力。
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
  const position = ref<AssistantPosition>(resolveInitialPetPosition(viewport.value, size.value))
  const edgeTab = ref(false)
  /** 非巡逻模式下用户给小析选定的原始站位；贴边箭头/打开面板都不能覆盖它。 */
  const homePosition = ref<AssistantPosition>({ ...position.value })
  /** 侧边箭头最近一次停留的高度；独立于小析本体站位记忆。 */
  const dragging = ref(false)
  /** 松手后的落点定格/微回弹中（不再坠回底部停靠栏）。 */
  const settling = ref(false)
  const pressed = ref(false)
  const hovering = ref(false)
  let fabEl: HTMLElement | null = null
  /** 逐帧巡逻写入去重：x/y/scale 未变化时不重复写样式；transform 仅在尚未切到 var() 模板或缩放变化时写一次。 */
  let lastAlignedX: number | undefined
  let lastAlignedY: number | undefined
  let lastAlignedScale: number | undefined
  const canvasMotion: XiaoXiPetApi['canvasMotion'] = {
    enabled: false,
    align(x, y) {
      if (!fabEl || edgeTab.value) return
      // 写入 CSS 变量，供 fabStyle 的编译期 transform 模板引用：
      // 组件因帧号/文案重渲染时 Vue 只会重新套用同一个 var() 模板，不会用陈旧 base.x 覆盖逐帧位移。
      if (lastAlignedX !== x) {
        fabEl.style.setProperty('--xiaoxi-pet-x', `${x}px`)
        lastAlignedX = x
      }
      if (lastAlignedY !== y) {
        fabEl.style.setProperty('--xiaoxi-pet-y', `${y}px`)
        lastAlignedY = y
      }
      // 巡逻态 fabStyle 已输出 translate3d(var(--xiaoxi-pet-x), var(--xiaoxi-pet-y), 0) scale(...)，
      // 后续每帧只需更新变化的 CSS 变量；仅在首次进入巡逻/缩放变化/被非 var 模板覆盖时重写 transform。
      if (lastAlignedScale !== scale.value || !fabEl.style.transform.includes('var(--xiaoxi-pet-x')) {
        fabEl.style.transform = `translate3d(var(--xiaoxi-pet-x), var(--xiaoxi-pet-y), 0) scale(${scale.value})`
        lastAlignedScale = scale.value
      }
    },
  }
  let menuEl: HTMLElement | null = null

  // ---------------------------------------------------------------- 菜单 / 闹钟状态（先声明供 paused 使用）
  const menuOpen = ref(false)
  const menuX = ref(0)
  const menuY = ref(0)
  const alarmDialogOpen = ref(false)

  // 手动「运动休闲 / 休息模式」持久偏好（与散步模式互斥，切换散步时自动让位）。
  const activityMode = ref<XiaoXiPetActivityMode>(loadXiaoXiPetActivityMode())
  // 「穿搭与帧预设」：固定在某个演示帧组；自动模式下跟随交互/业务状态。
  // 固定站立/招手/睡眠预设期间暂停巡逻位移；散步循环预设保留选中态并由 WalkController 驱动往返。
  const savedPreset = loadXiaoXiFramePreset()
  const framePreset = ref<XiaoXiFramePresetId>(savedPreset)
  // 慢跑/冲刺巡逻：可由外部事件或测试切换；开启时巡逻速度提升且使用 run 帧。
  const sprintMode = ref(false)
  /** 悬停/聚焦离开后延迟 150ms 才恢复散步，避免鼠标掠过边缘时巡逻抖动闪烁。 */
  const hoverPatrolHold = ref(false)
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
  function triggerPantingRecovery(durationMs = PANT_RECOVERY_MS): void {
    if (disposed || base.reducedMotion.value || typeof window === 'undefined') return
    clearPantingTimer()
    panting.value = true
    pantingTimer = window.setTimeout(() => {
      pantingTimer = undefined
      panting.value = false
    }, durationMs)
  }
  /** 行动流播放期间暂停散步位移：原地做完动作再自然继续巡逻，避免边滑步边播动作。 */
  const autoExercise = ref<'off' | 'brisk' | 'relax'>('off')
  const autoActionHold = ref(false)
  /** 散步节奏：短巡逻后自然停步（idle 呼吸），再继续巡逻；交互/菜单/抽屉期间不推进。 */
  /** 交互/外部浮层造成的暂停（不含自然停步）。 */
  const interactionPaused = computed(
    () =>
      Boolean(options.drawerOpen?.()) ||
      autoExercise.value === 'relax' ||
      autoActionHold.value ||
      dragging.value ||
      settling.value ||
      pressed.value ||
      hoverPatrolHold.value ||
      menuOpen.value ||
      alarmDialogOpen.value ||
      edgeTab.value ||
      waking.value ||
      activityMode.value !== null ||
      (framePreset.value !== 'auto' && framePreset.value !== 'walking'),
  )


  /**
   * 主内容区 `.main` 的原始 left 坐标（无侧栏/窄屏 <768 返回 0）。
   * 仅由 placement 的 ResizeObserver / resize 事件调用并缓存，rAF 内不测 DOM。
   */
  function petTrackLeft(): number {
    if (typeof document === 'undefined' || typeof window === 'undefined') return 0
    const viewportWidth = window.innerWidth || document.documentElement?.clientWidth || 0
    if (viewportWidth < 768) return 0
    const main = document.querySelector('.main') as HTMLElement | null
    const rect = main?.getBoundingClientRect()
    if (rect && Number.isFinite(rect.left) && rect.left > 0) return rect.left
    return 0
  }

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
    paused: () => interactionPaused.value,
    resting: () => activityMode.value !== null,
    thinking: options.thinking,
    sidebarRight: petTrackLeft,
    speed: ASSISTANT_PET_WALK_SPEED,
    speedMultiplier: () => (sprintMode.value ? 1.45 : autoExercise.value === 'brisk' ? 1.25 : 1),
    sleepAfterMs: ASSISTANT_PET_SLEEP_AFTER_MS,
    patCooldownMs: ASSISTANT_PAT_COOLDOWN_MS,
    patBubbleMs: ASSISTANT_PAT_BUBBLE_MS,
    random: options.random,
  })

  // ---------------------------------------------------------------- 4 套穿搭（sport / casual / study / rest）
  const wardrobeOutfit = ref<XiaoXiWardrobeOutfit>(loadXiaoXiWardrobeOutfit())
  const wardrobeOutfitConfig = computed<XiaoXiWardrobeOutfitMeta>(() =>
    xiaoXiWardrobeOutfitMeta(wardrobeOutfit.value),
  )
  const wardrobeOutfits = XIAO_XI_WARDROBE_OUTFIT_LIST
  /** 手动选择后固定，不再被上下文自动建议覆盖；换新 localStorage key 后默认自动建议。 */
  const wardrobeManual = ref<boolean>(loadXiaoXiWardrobeManual())
  // 旧版 64 帧衣柜逐帧图（src/assets/mascot/xiaoxi/wardrobe）已随旧 DOM 精灵组件一起下架，
  // 不再在初始化/换装时 new Image() 预热旧帧；新立绘与动作图集由各自的 Canvas / 四态立绘组件按需加载。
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
      clearCues()
      base.touch()
    }
    if (!outfitOptions.silent) {
      const meta = xiaoXiWardrobeOutfitMeta(normalized)
      sayWithCooldown(`outfit-${normalized}`, 'info', `小析换上了${meta.label}～${meta.description}`, 2200, 2500)
    }
    if (outfitOptions.manual !== false) options.onInteract?.()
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

  // ---------------------------------------------------------------- 位置与巡逻停靠（pet/placement.ts）
  // 巡逻节奏 / 钳制 / 缩放 / 归边 / 停靠 / 隐藏 / 视口联动统一由 placement 持有；
  // 指针/重力回弹在 pointer 中，通过 forward getPointer 协作，避免模块间循环依赖。
  let pointerApi: PetPointerApi | null = null
  const placement = createPetPlacement({
    viewport,
    scale,
    baseSize,
    size,
    position,
    homePosition,
    edgeTab,
    dragging,
    settling,
    pressed,
    hovering,
    hoverPatrolHold,
    waking,
    activityMode,
    menuOpen,
    alarmDialogOpen,
    canvasMotion,
    base,
    options,
    isDisposed: () => disposed,
    getFabEl: () => fabEl,
    petTrackLeft,
    getPointer: () => pointerApi,
    wakeFromRestMode,
    clearCues,
    suggestWardrobeOutfit,
    setActivityMode,
    say: (...args) => say(...args),
    dismissBubble: () => dismissBubble(),
    resetHoverCooldown: () => resetHoverCooldown(),
    resolveBehaviorClick: () => behaviorMachine?.resolveInterrupt('click'),
    closeMenu: () => closeMenu(),
    closeAlarmDialog: () => closeAlarmDialog(),
    clampMenuPosition: () => clampMenuPosition(),
  })
  const {
    visualPosition,
    visualSize,
    fabDocked,
    patrolDockedAtBottom,
    fabStyle,
    fabClassNames,
    activeBounds,
    restoreHomeStaging,
    setLastEdgeY,
    setScale,
    togglePatrolMode: togglePlacementPatrolMode,
    exitPatrolForSession,
    collapseToEdge,
    returnFromEdge,
    dockToCorner,
    hidePet,
    restorePet,
  } = placement

  // ---------------------------------------------------------------- 语音气泡（悬停 / 摸摸头 / 闹钟 / 业务提示）
  // 气泡状态、自动收起、冷却表、文案轮换与定位统一由 pet/bubbles.ts 持有。
  const bubbles = createPetBubbles({
    now,
    isEdge: () => edgeTab.value,
    viewport,
    visualPosition,
    visualSize,
  })
  const {
    bubbleVisible,
    bubbleText,
    bubbleKind,
    bubbleStyle,
    say,
    sayWithCooldown,
    dismissBubble,
    clearBubbleTimer,
    resetHoverCooldown,
  } = bubbles

  // ---------------------------------------------------------------- 提醒队列 / 闹钟（pet/reminders.ts）
  const reminders = createPetReminders({
    now,
    isDisposed: () => disposed,
    alarmDialogOpen,
    options,
    say,
    closeMenu: () => closeMenu(),
  })
  const {
    alarm,
    alarmNow,
    alarmText,
    notificationState,
    openAlarmDialog,
    closeAlarmDialog,
    setAlarmInMinutes,
    setAlarmAtTime,
    clearAlarm,
    requestNotificationPermission,
  } = reminders

  /** 悬停/轻点开心态（保持 ref 供模板/测试观察；交互触发逻辑在 pet/pointer.ts）。 */
  const clickHappy = ref(false)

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

  // ---------------------------------------------------------------- 64 帧（8×8）动作图状态机（最短停留 / 循环 / 桥接）
  const frameStates = XIAO_XI_64_FRAME_IDS
  // 仅保留语义帧元数据与时长/桥接配置；旧 64 帧逐帧 PNG（frames-64）已随旧 DOM 精灵组件下架，不再预加载。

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

  // ---------------------------------------------------------------- 行为大脑接入（PetBehaviorMachine + visibilitychange）
  // 自动闲置动作 + 提醒打断的统一意图出口；状态/生命周期/页面可见性监听由 pet/behaviorBridge.ts 持有。
  // 渲染层通过 rawFrame（DOM 逐帧）与 behaviorPose（Canvas）消费。
  const behavior = createPetBehaviorBridge({
    isDisposed: () => disposed,
    now,
    base,
    pageHidden,
    edgeTab,
    menuOpen,
    alarmDialogOpen,
    activityMode: activityMode as unknown as Ref<unknown>,
    activeCue: activeCue as unknown as Ref<unknown>,
    chatSubmitActive,
    framePreset,
    options,
    wakeFromRestMode,
    playCues,
    say,
  })
  const {
    behaviorDirective,
    behaviorState,
    behaviorAction,
    behaviorPose,
    behaviorMachine,
    behaviorForceAuto,
    behaviorSnapshot,
    interruptReminder: requestReminder,
  } = behavior
  // ---------------------------------------------------------------- 拖拽 / 指针 / 悬停 / 双击 / 落栏回弹（pet/pointer.ts）
  pointerApi = createPetPointer({
    now,
    isDisposed: () => disposed,
    base,
    options,
    viewport,
    size,
    baseSize,
    position,
    edgeTab,
    dragging,
    settling,
    pressed,
    hovering,
    hoverPatrolHold,
    menuOpen,
    bubbleKind,
    canvasMotion,
    getFabEl: () => fabEl,
    getVisualPosition: () => visualPosition.value,
    petTrackLeft,
    activeBounds,
    restoreHomeStaging,
    setLastEdgeY,
    savePosition: (next) => {
      // 拖放到任意位置后同步本体站位记忆，避免侧边收起再展开时跳回旧位置。
      homePosition.value = { ...next }
      saveAssistantPosition(next)
    },
    behavior: behaviorMachine,
    bubbles,
    playCues,
    playBridgeChain,
    transitionTo,
    triggerPantingRecovery,
    triggerBlink,
    wakeFromRestMode,
    openMenu: (event) => openMenu(event),
    closeMenu: () => closeMenu(),
    exitPatrol: () => exitPatrolForSession(),
  })
  const {
    landing,
    lifted,
    liftFalling,
    liftFrameKey,
    liftVx,
    onPointerDown,
    onTouchEnd,
    onClick,
    onHoverStart,
    onHoverEnd,
    onFocus,
    onBlur,
    pat,
    registerPoke,
    triggerDizzySpin,
  } = pointerApi

  // ---------------------------------------------------------------- 行动流库（neutral_wave / happy / angry_pout / sad；动作锁 + 冷却）
  // 时钟由可见渲染层每帧调用 tickActionFlow(dt) 推进（dt 在状态机内部钳制 ≤50ms）；
  // 这里只暴露最小响应式状态（仅开始/结束瞬间变更，不逐帧写 ref）与调用入口。
  const actionState = ref<XiaoXiActionState>('idle')
  const actionRejectReason = ref<XiaoXiActionRejectReason | null>(null)
  const actionMachine = new XiaoXiActionFlowMachine({
    onStateChange: (state) => {
      actionState.value = state
      autoActionHold.value = state !== 'idle'
    },
    onReject: (reason) => {
      actionRejectReason.value = reason
    },
  })

  function interruptReminder(payload: Parameters<typeof requestReminder>[0]) {
    const directive = requestReminder(payload)
    if (directive && !base.reducedMotion.value && !pageHidden.value && !dragging.value && !lifted.value) {
      if (autoActionFallbackTimer !== undefined) {
        clearAutoActionFallbackTimer()
        actionMachine.cancel()
      }
      // 常规表情结束后的冷却不应吞掉高优先级的天气或待办提醒。
      if (actionState.value === 'idle') actionMachine.reset()
      playAction('remind')
    }
    return directive
  }

  /**
   * 右键显式模式（散步/运动休闲/休息/固定帧预设）切换时立即收回行动流：
   * 清掉自主动作兜底定时器和动作锁，防止残留行动流在 Canvas 中压住用户刚选的模式。
   */
  function cancelActiveActionFlowForUserMode(): void {
    clearAutoActionFallbackTimer()
    actionMachine.cancel()
    autoActionHold.value = false
    finishAutoExercise()
  }

  function playAction(actionId: string): boolean {
    if (disposed || base.hidden.value || edgeTab.value) {
      actionRejectReason.value = 'locked'
      return false
    }
    // 拎起/拖拽期间优先保持拖拽动画，不允许行动流抢占。
    if (lifted.value || dragging.value) {
      actionRejectReason.value = 'locked'
      return false
    }
    if (!getXiaoXiActionFlow(actionId)) {
      actionRejectReason.value = 'unknown'
      return false
    }
    const ok = actionMachine.play(actionId)
    if (ok) {
      actionRejectReason.value = null
      // 手动表情也参与下一次自主抽取的冷却，用户主动点同一动作仍然允许。
      autoActionRecent.push(actionId)
      while (autoActionRecent.length > XIAO_XI_AUTO_ACTION_HISTORY_SIZE) autoActionRecent.shift()
    }
    return ok
  }

  // 画布在面板展开或后台可能暂停，避免提醒持有巡逻锁。
  let reminderTimer: number | undefined
  watch(actionState, state => {
    if (reminderTimer !== undefined) window.clearTimeout(reminderTimer)
    reminderTimer = undefined
    if (state === 'remind' && typeof window !== 'undefined') {
      const flow = getXiaoXiActionFlow('remind')!
      reminderTimer = window.setTimeout(() => {
        if (!disposed && actionState.value === 'remind') actionMachine.cancel()
      }, (resolveXiaoXiActionTotalDurationMs(flow) ?? 1000) + 600)
    }
  }, { flush: 'sync' })
  watch(wardrobeOutfit, () => {
    if (actionState.value === 'remind' || actionState.value === 'wave') actionMachine.cancel()
  })
  function tickActionFlow(rawDtMs: number): XiaoXiActionFlowSnapshot {
    return actionMachine.update(rawDtMs)
  }

  function getActionFlowSnapshot(): XiaoXiActionFlowSnapshot {
    return actionMachine.snapshot
  }

  // ---------------------------------------------------------------- 自动散步期间的自主动作（无需人工干预）
  // 现有自动巡逻是 fullPatrol（触边持续往返、不中途驻留），行为大脑要求 base.state==='idle'，
  // 因此散步期间不会触发任何闲置动作。这里在「自动模式 + 正在散步 + 页面可见且无浮层/交互」时
  // 按 8–20s 随机安静期复用行动流库 playAction 自动播一条单次动作，播完恢复散步。
  // 不调用后端或外部模型 API：纯前端本地定时 + 当前穿搭行动流，离线/弱网也能工作。
  const autoActionRecent: string[] = []
  const lastAutoAction = ref<XiaoXiActionFlowId | null>(null)
  let autoActionTimer: number | undefined
  /** 兜底结束定时器：Canvas 不可见/未挂载导致 tickActionFlow 未推进时，到点自动收回行动流并恢复散步。 */
  let autoActionFallbackTimer: number | undefined
  const autoContextFree = computed(
    () =>
      !disposed &&
      !pageHidden.value &&
      !base.reducedMotion.value &&
      !base.hidden.value &&
      !edgeTab.value &&
      !dragging.value &&
      !settling.value &&
      !pressed.value &&
      !hovering.value &&
      !hoverPatrolHold.value &&
      !menuOpen.value &&
      !alarmDialogOpen.value &&
      !waking.value &&
      activityMode.value === null &&
      // 「散步循环」预设与自动模式共用同一套巡逻，不能静默关闭自主动作；
      // 仅显式固定演示预设（站立/招手/应援/专注/放松/睡觉）才暂停自动行为。
      (framePreset.value === 'auto' || framePreset.value === 'walking') &&
      base.patrolMode.value &&
      // 新自主行为按 IDLE(2–5s) ↔ WALK(3–7s) 循环，单次散步不足 8–20s 安静期：
      // 自动行动流只在自动巡逻的待机/散步阶段累计安静期，不能因一次 IDLE 切换清空计时。
      !sprintMode.value &&
      !lifted.value &&
      !behaviorAction.value &&
      !activeCue.value &&
      !chatSubmitActive.value &&
      !(options.drawerOpen?.() ?? false) &&
      !(options.panelOpen?.() ?? false),
  )
  // 仅取消自主发起的行动流，手动动作仍由原有动作锁管理。
  watch(autoContextFree, free => {
    if (!free && autoActionFallbackTimer !== undefined) {
      clearAutoActionFallbackTimer()
      actionMachine.cancel()
    }
  })
  const autoActionEligible = computed(() => autoContextFree.value && actionState.value === 'idle' && autoExercise.value === 'off' &&
    (base.state.value === 'walk' || base.state.value === 'idle'))
  // 起步/停步的半程转身过渡（以及边界转身）期间不能发起自主动作流，否则行动流会把 FSM 压成 INTERACT
  // 并清空 gaitTransition，导致转身帧图只播 1 帧就被打断/跳回正面。
  const gaitTurnActive = computed(() => base.autonomyAction.value === 'turnLeft' || base.autonomyAction.value === 'turnRight')

  // 自主运动不写入用户的冲刺、休息或预设偏好。每两到三次表情后安排一次。
  let flowsUntilExercise = 2
  let deferCount = 0
  let exerciseTimer: number | undefined
  function finishAutoExercise() {
    if (exerciseTimer !== undefined) window.clearTimeout(exerciseTimer)
    exerciseTimer = undefined
    autoExercise.value = 'off'
  }
  function startAutoExercise(): boolean {
    if (!autoActionEligible.value || base.turnPause.value || gaitTurnActive.value || framePreset.value !== 'auto' ||
        base.patrolState.value !== 'walk' || (base.getAutonomySnapshot()?.walkRemainingMs ?? 0) < 1300) return false
    flowsUntilExercise = 2 + Number(Math.random() >= 0.5)
    autoExercise.value = 'brisk'
    exerciseTimer = window.setTimeout(() => {
      if (disposed || !autoContextFree.value || base.turnPause.value) return finishAutoExercise()
      autoExercise.value = 'relax'
      // 正常收尾由 Canvas 发出。低帧率或无画布页面也不能永久锁住巡逻。
      exerciseTimer = window.setTimeout(finishAutoExercise, XIAO_XI_SPORT_RELAX_TOTAL_MS + 1500)
    }, 1200)
    return true
  }
  watch(() => [autoContextFree.value && actionState.value === 'idle', framePreset.value, base.turnPause.value, base.patrolState.value,
    wardrobeOutfit.value] as const, ([free, preset, turning, motion, outfit], old) => {
    if (autoExercise.value !== 'off' && (!free || preset !== 'auto' || turning || outfit !== old[4] ||
        (autoExercise.value === 'brisk' && motion !== 'walk'))) finishAutoExercise()
  })
  function clearAutoActionTimer(): void {
    if (autoActionTimer !== undefined && typeof window !== 'undefined') {
      window.clearTimeout(autoActionTimer)
    }
    autoActionTimer = undefined
  }
  function clearAutoActionFallbackTimer(): void {
    if (autoActionFallbackTimer !== undefined && typeof window !== 'undefined') {
      window.clearTimeout(autoActionFallbackTimer)
    }
    autoActionFallbackTimer = undefined
  }
  function runAutoAction(): XiaoXiActionFlowId | null {
    if (disposed || !autoActionEligible.value || base.turnPause.value || gaitTurnActive.value) return null
    const next = nextXiaoXiAutoAction(autoActionRecent)
    if (!next || !playAction(next)) return null
    flowsUntilExercise = Math.max(0, flowsUntilExercise - 1)
    lastAutoAction.value = next
    clearAutoActionFallbackTimer()
    if (typeof window !== 'undefined') {
      const flow = getXiaoXiActionFlow(next)
      const durationMs = flow ? Math.max(300, Math.round(resolveXiaoXiActionTotalDurationMs(flow) ?? (flow.frameCount / flow.fps) * 1000)) : 1200
      autoActionFallbackTimer = window.setTimeout(() => {
        autoActionFallbackTimer = undefined
        if (disposed) return
        if (actionState.value === next) {
          actionMachine.cancel()
          autoActionHold.value = false
        }
      }, durationMs + 260)
    }
    return next
  }
  watch(actionState, (state) => {
    if (state === 'idle') clearAutoActionFallbackTimer()
  }, { flush: 'sync' })
  function dispatchAutoAction(): void {
    autoActionTimer = undefined
    if (disposed || !autoActionEligible.value) return
    const due = flowsUntilExercise === 0 && framePreset.value === 'auto'
    if (due && deferCount === 0 && base.patrolState.value === 'idle' && !wardrobeManual.value &&
        wardrobeOutfit.value !== 'sport' && wardrobeOutfit.value !== 'casual') {
      // 只在驻留时按运动场景选装，不在移动中换衣，也不改变手动锁。
      setWardrobeOutfit(Math.random() < 0.5 ? 'sport' : 'casual', { manual: false, silent: true })
    }
    if (due && startAutoExercise()) return
    // 保留已经等完的安静期。等转身结束或下一段散步，最多额外等待 8 秒寻找快走机会。
    if (base.turnPause.value || gaitTurnActive.value || (due && deferCount < 32)) {
      deferCount++
      autoActionTimer = window.setTimeout(dispatchAutoAction, 250)
      return
    }
    if (!runAutoAction() && autoActionEligible.value) scheduleAutoAction()
  }
  function scheduleAutoAction(): void {
    clearAutoActionTimer()
    if (disposed || !autoActionEligible.value || typeof window === 'undefined') return
    deferCount = 0
    autoActionTimer = window.setTimeout(dispatchAutoAction, nextXiaoXiAutoActionQuietMs())
  }
  watch(
    autoActionEligible,
    (eligible) => {
      if (eligible) scheduleAutoAction()
      else clearAutoActionTimer()
    },
    { immediate: true },
  )
  function autoActionSnapshot(): {
    exercise: string
    eligible: boolean
    scheduled: boolean
    lastAction: XiaoXiActionFlowId | null
    recent: string[]
    actionState: XiaoXiActionState
  } {
    return {
      exercise: autoExercise.value,
      eligible: autoActionEligible.value,
      scheduled: autoActionTimer !== undefined,
      lastAction: lastAutoAction.value,
      recent: [...autoActionRecent],
      actionState: actionState.value,
    }
  }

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
    // 散步循环由 WalkController 的位移相位驱动（rawFrame 直接消费 walkFrameKey），不注册 64 帧定时器。
    if (preset === 'walking') return null
    if (preset === 'wave') return null
    if (preset === 'focus') return 'presetFocus'
    if (preset === 'cheer') return 'presetCheer'
    if (preset === 'sport_relax') return 'leisure'
    if (preset === 'rest') return 'sleep'
    if (preset === 'calm') return null
    if (activityMode.value === 'rest') return 'sleep'
    if (activityMode.value === 'leisure') return 'leisure'
    if (base.state.value === 'thinking') {
      return clarifyingQuestion.value || options.clarifying?.() ? null : 'analyze'
    }
    if (base.state.value === 'walk') {
      // 边界转向驻留期间停步并回到 idle 帧做短暂缓冲，翻面后再继续步态循环。
      // 减少动态效果下显式开启的散步仍需要切换步帧，否则 Canvas/DOM 会停在待机帧看起来“没反应”。
      if (base.turnPause.value) return null
      // 慢跑仍由外部 110ms 循环计时器驱动；普通散步由 WalkController 的独立相位驱动，
      // 这里不注册 walk 定时器，避免两套时钟抢帧或随渲染重置。
      return sprintMode.value ? 'run' : null
    }
    if (base.state.value === 'sleep') return 'sleep'
    return null
  })
  const loopIndex = ref(0)
  let loopRaf: number | undefined
  let loopSignature = ''
  let loopElapsedMs = 0
  let loopIntervalMs = 0
  let loopFrameCount = 0
  function stopLoopTicker(): void {
    if (loopRaf !== undefined && typeof window !== 'undefined') {
      window.cancelAnimationFrame(loopRaf)
    }
    loopRaf = undefined
    loopElapsedMs = 0
    loopIntervalMs = 0
    loopFrameCount = 0
  }
  function resolveLoopFrames(name: FrameLoopName | null): readonly XiaoXiPetFrame[] {
    if (!name) return []
    if (name === 'stream') {
      const primary = streamPrimary.value
      return [primary, primary === 'lens_scan' ? 'memo_chat' : 'lens_scan']
    }
    return XIAO_XI_FAST_LOOPS[name]
  }
  /** 散步 220ms 步进（walk_1..walk_3 直行，walk_4 仅在边界转身缓冲显示）；慢跑 110ms 步进（run_1..run_3）；其余按帧时长节流。 */
  const WALK_STEP_INTERVAL_MS = 220
  const RUN_STEP_INTERVAL_MS = 110
  watch(
    () => {
      // 后台标签页暂停帧切换；回前台由签名恢复触发重新计时（rAF 回到前台后重置基准）。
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
      if (!signature || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return
      const [name, keys] = signature.split(':')
      const frames = keys.split(',') as XiaoXiPetFrame[]
      if (frames.length <= 1) return
      const loopName = name as FrameLoopName
      loopIntervalMs = loopName === 'walk'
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
      loopFrameCount = frames.length
      loopElapsedMs = 0
      let lastTs = 0
      let firstTick = true
      const tick = (ts: number): void => {
        loopRaf = undefined
        if (disposed || loopSignature !== signature || pageHidden.value) return
        // 以启动时刻为时间基准：首帧回调也计入约 1 帧（≤16ms）的已过时长，
        // 避免循环启动到首帧之间被“吃掉”一帧导致首帧切换偏晚。
        if (firstTick) {
          firstTick = false
          lastTs = ts - 16
        }
        // 帧相位由独立时间累加器推进，dt 钳制 ≤50ms；与位移完全解耦，页面卡顿/后台切回不跳帧。
        const delta = Math.min(50, Math.max(0, ts - lastTs))
        lastTs = ts
        loopElapsedMs += delta
        while (loopElapsedMs >= loopIntervalMs) {
          loopElapsedMs -= loopIntervalMs
          loopIndex.value = (loopIndex.value + 1) % loopFrameCount
        }
        loopRaf = window.requestAnimationFrame(tick)
      }
      loopRaf = window.requestAnimationFrame(tick)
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
    if (preset !== 'auto' && preset !== 'walking') {
      if (preset === 'calm') return 'idle'
      // 8 帧招手独立于 64 帧集合：DOM 层识别 wave_happy 播放 8 帧，Canvas 层由 framePreset==='wave' 驱动单次播放。
      if (preset === 'wave') return 'wave_happy'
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
      if (sprintMode.value) {
        const runFrames = resolveLoopFrames('run')
        return runFrames[loopIndex.value % runFrames.length] ?? 'run_1'
      }
      // 直接消费自主控制器的散步与五帧转身帧键。
      // 非边界静默驻留时控制器 state=idle，此时回落到 idle，而不是反复播放 walk 首帧。
      if (base.patrolState.value === 'walk' || base.patrolState.value === 'turn') {
        return base.walkFrameKey.value as unknown as XiaoXiPetFrame
      }
      return 'idle'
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
  const frameMeta = computed<XiaoXiFrame64Meta>(
    () => XIAO_XI_64_FRAME_MAP[rawFrame.value] ?? XIAO_XI_64_FRAME_MAP.idle,
  )
  /** 新 16 动作语义键：把内部旧 64 帧键收敛到 4 套穿搭切图的动作列（sleep → rest/f15）。 */
  const wardrobeAction = computed<XiaoXiWardrobeLookupAction>(() =>
    normalizeXiaoXiWardrobeAction(rawFrame.value),
  )
  const wardrobeFrame = computed<XiaoXiWardrobeFrameMeta>(() =>
    xiaoXiWardrobeFrame(wardrobeOutfit.value, wardrobeAction.value),
  )

  /**
   * 自主行为帧键 → 旧版 13 帧巡逻条图键（仅 DOM 降级层兼容使用；可见 Canvas 直接消费穿搭帧键）。
   * - 4 帧闭环步态 walk_r_1..4 / walk_l_1..4 收敛为旧四拍 walk_1→2→3→2；
   * - 5 帧转身 turn_r2l_1..5 / turn_l2r_1..5 复用两侧原图 brake→pivot→front→反向 pivot→反向 brake。
   */
  const PATROL_LEGACY_WALK_BEAT = [1, 2, 3, 2] as const
  function toLegacyPatrolFrameKey(frameKey: string): string {
    const walkMatch = /^walk_([rl])_(\d+)$/.exec(frameKey)
    if (walkMatch) {
      const col = Math.max(1, Number(walkMatch[2]) || 1)
      const beat = PATROL_LEGACY_WALK_BEAT[(col - 1) % PATROL_LEGACY_WALK_BEAT.length]
      return `walk_${walkMatch[1]}_${beat}`
    }
    const turnMatch = /^turn_([rl]2[rl])_(\d+)$/.exec(frameKey)
    if (turnMatch) {
      const steps = turnMatch[1] === 'r2l'
        ? ['bump_r_brake', 'bump_r_pivot', 'turn_front', 'bump_l_pivot', 'bump_l_brake']
        : ['bump_l_brake', 'bump_l_pivot', 'turn_front', 'bump_r_pivot', 'bump_r_brake']
      const index = Math.min(steps.length - 1, Math.max(0, (Number(turnMatch[2]) || 1) - 1))
      return steps[index]!
    }
    return frameKey
  }
  /** 当前是否处于由自主行为状态机驱动的实际巡逻（行走或转身，不含 IDLE 等待）。 */
  const patrolFrameActive = computed<boolean>(() => {
    if (base.state.value !== 'walk' || (sprintMode.value && !base.turnPause.value)) return false
    if (dragging.value || settling.value || chatSubmitActive.value) return false
    if ((framePreset.value !== 'auto' && framePreset.value !== 'walking') || activityMode.value !== null) return false
    return base.patrolState.value === 'walk' || base.patrolState.value === 'turn'
  })
  /** DOM 降级层使用的旧版 13 帧巡逻条图键（由自主行为帧键映射）。 */
  const patrolFrameKey = computed<string>(() => (patrolFrameActive.value ? toLegacyPatrolFrameKey(base.walkFrameKey.value) : ''))
  /**
   * DOM 回退层：支持独立巡逻条图的穿搭走 200×200 巡逻帧 URL；
   * 其余穿搭行走回退旧 Q 版走姿，无独立转身帧时回退该穿搭 idle 正面帧（不跨穿搭串素材）。
   */
  const patrolDomFrameSrc = computed<string>(() => {
    if (!patrolFrameActive.value) return ''
    const key = patrolFrameKey.value
    if (!xiaoXiPatrolOutfitSupportsPack(wardrobeOutfit.value)) return ''
    return xiaoXiPatrolFrameUrl(wardrobeOutfit.value, key, 'webp')
  })
  const patrolDomBakedFacing = computed<XiaoxiPatrolBakedFacing | null>(() => {
    if (!patrolFrameActive.value) return null
    if (!xiaoXiPatrolOutfitSupportsPack(wardrobeOutfit.value)) return null
    return xiaoXiPatrolBakedFacing(patrolFrameKey.value)
  })
  const patrolDomAnchorOffsetX = computed<number>(() => {
    if (!patrolFrameActive.value) return 0
    if (!xiaoXiPatrolOutfitSupportsPack(wardrobeOutfit.value)) return 0
    return xiaoXiPatrolAnchorOffsetX(patrolFrameKey.value)
  })
  const patrolDomFrame = computed<XiaoXiPetFrame>(() => {
    if (!patrolFrameActive.value) return rawFrame.value
    const key = patrolFrameKey.value
    if (xiaoXiPatrolOutfitSupportsPack(wardrobeOutfit.value) && isXiaoXiPatrolFrameKey(key)) {
      return 'idle'
    }
    if (base.patrolState.value === 'walk' && key.startsWith('walk_')) {
      return (xiaoXiPatrolFallbackWalkPoseByIndex(base.walkFrameIndex.value, key) ??
        XIAOXI_PATROL_FALLBACK_WALK_POSES[0]) as XiaoXiPetFrame
    }
    // 当前穿搭无独立转身帧：回退该穿搭 idle 正面帧（不再镜像旧走姿做分阶段转身）。
    return 'idle'
  })
  /**
   * DOM 回退层的镜像方向：原生巡逻帧已预烘焙朝向，恒为 null；
   * 其余穿搭仅在行走态按移动方向单次镜像（转身回退 idle 正面帧，不镜像）。
   */
  const patrolDomDirection = computed<'left' | 'right' | null>(() => {
    if (!patrolFrameActive.value) return null
    const key = patrolFrameKey.value
    if (xiaoXiPatrolOutfitSupportsPack(wardrobeOutfit.value) && isXiaoXiPatrolFrameKey(key)) return null
    if (base.patrolState.value === 'walk' && key.startsWith('walk_')) {
      return base.direction.value < 0 ? 'left' : 'right'
    }
    return null
  })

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

  // 行为机 watch 在帧/睡眠 watch 之后挂载，保持与拆分前一致的触发顺序。
  behavior.attach()

  // 同一次悬停或同一串打卡提示只演一次。触发源消失后，下次事件可再次播放。
  const requestedAction = computed<Action>(() => {
    if (framePreset.value === 'auto') {
      if (actionState.value === 'neutral_wave') return 'wave'
      if (actionState.value === 'happy') return 'cheer'
    }
    return resolveAction(framePreset.value, activityMode.value, base.state.value,
      frame.value, base.patrolState.value, clickHappy.value || hovering.value)
  })
  const completed = ref<Action>()
  watch(requestedAction, () => { completed.value = undefined }, { flush: 'sync' })
  const action = computed<Action>(() => completed.value === requestedAction.value ? 'idle' : requestedAction.value)

  function finishOneShot(played: Action): void {
    if (!isOneShot(played)) return
    // 自动模式的一次性动作可判定完成；「招手」「元气应援」显式预设也只播一轮后回到跟随状态。
    // 其余显式帧预设（安静陪伴/专注分析/运动休闲/休息）仍保持持续演示，不被一次性逻辑重置。
    const oneShotPreset = framePreset.value === played
    if (framePreset.value !== 'auto' && !oneShotPreset) return
    if (requestedAction.value !== played) return
    completed.value = played
    if (oneShotPreset) {
      framePreset.value = 'auto'
      // 菜单引发的悬停或尚未结束的旧提示不能紧接着再播一段。
      if (isOneShot(requestedAction.value)) completed.value = requestedAction.value
      saveXiaoXiFramePreset('auto')
      clearOneShotPresetTimer()
    }
  }

  /** 招手和应援预设只播放一轮，即使可见 Canvas 未运行/不可见也按时回到跟随状态。 */
  let oneShotPresetTimer: number | undefined
  function clearOneShotPresetTimer(): void {
    if (oneShotPresetTimer !== undefined) {
      window.clearTimeout(oneShotPresetTimer)
      oneShotPresetTimer = undefined
    }
  }
  function scheduleOneShotPresetFinish(): void {
    clearOneShotPresetTimer()
    const preset = framePreset.value
    if (typeof window === 'undefined' || !isOneShot(preset)) return
    const frameMs = 8 * (preset === 'wave' ? XIAO_XI_WAVE_FRAME_MS : XIAO_XI_CHEER_FRAME_MS)
    // wave 入场缓冲与 Canvas 时钟对齐（reducedMotion 下跳过缓冲），避免兜底定时器提前截断末帧。
    const transitionMs = preset === 'wave' && !base.reducedMotion.value
      ? 2 * resolveXiaoXiActionTransitionMs(getXiaoXiActionFlow('wave'))
      : 0
    const settle = (): void => {
      // 真实页面挂载了可见 Canvas 时，由 Canvas 在最后一帧播完后调用 finishOneShot 为主；
      // 兜底定时器多等 600ms 素材加载/挂载宽限，避免慢加载的穿搭 wave 图集在 f7 前被提前截断。
      // 无 Canvas 的纯 DOM/单测环境（或 Canvas 被抽屉/隐藏清空未推进）仍按原准确时长兜底结束。
      const canvas = typeof document !== 'undefined' ? document.querySelector('.xiaoxi-rig-canvas') : null
      const hasLiveCanvas = Boolean(canvas && (canvas as HTMLCanvasElement).width > 0 && (canvas as HTMLCanvasElement).height > 0)
      if (hasLiveCanvas && framePreset.value === preset) {
        oneShotPresetTimer = window.setTimeout(() => {
          oneShotPresetTimer = undefined
          if (framePreset.value === preset) finishOneShot(preset)
        }, 600)
        return
      }
      finishOneShot(preset)
    }
    oneShotPresetTimer = window.setTimeout(() => {
      oneShotPresetTimer = undefined
      settle()
    }, frameMs + transitionMs)
  }
  watch(framePreset, scheduleOneShotPresetFinish, { immediate: true })

  // 散步循环预设与巡逻绑定：点击退出散步、右键关闭散步或窗口缩窄导致巡逻停止时回到自动跟随，
  // 避免菜单仍勾选“散步循环”但小人原地不动。
  watch(
    () => base.patrolMode.value,
    (on) => {
      if (on || framePreset.value !== 'walking') return
      framePreset.value = 'auto'
      saveXiaoXiFramePreset('auto')
    },
  )

  if (savedPreset === 'walking' && !base.patrolMode.value) togglePatrolMode()

  function setFramePreset(preset: XiaoXiFramePresetId | string, presetOptions: { silent?: boolean } = {}): void {
    const normalized = normalizeXiaoXiFramePreset(preset)
    cancelActiveActionFlowForUserMode()
    completed.value = undefined
    if (normalized !== 'auto' && activityMode.value !== null) {
      // 帧预设与「运动休闲/休息模式」互斥：演示预设优先，走统一出口以正确解除睡觉打断。
      setActivityMode(null, { silent: true })
    }
    // 单次预设结束后清除选择，其余预设保持选中。
    framePreset.value = normalized
    saveXiaoXiFramePreset(normalized)
    if (normalized === 'walking') {
      // 菜单点击后指针可能还停在原菜单/悬浮球命中区，清掉悬停保活避免散步延迟数秒才起步。
      hoverPatrolHold.value = false
      if (!base.patrolMode.value) togglePatrolMode()
    }
    clearCues()
    base.touch()
    if (!presetOptions.silent) {
      const option = getXiaoXiFramePreset(normalized)
      say('info', `帧预设已切换为「${option.label}」：${option.description}`, 2200)
    }
    options.onInteract?.()
  }

  /**
   * 右键菜单/换装面板的「散步模式」开关。
   * 固定帧预设（安静陪伴、专注分析、休息睡眠等）以及「运动休闲/休息模式」都会压住巡逻位移；
   * 若只切换 patrolMode，菜单会显示「开」但小人被预设/活动模式压住不走，看起来像散步模式消失。
   * 因此点击开启时先恢复跟随状态（auto）并退出活动模式，取消残留行动流，再确保巡逻开启；
   * 当前确实处于可走动的巡逻态时，点击仍按原行为退出并停在当前位置。
   */
  function togglePatrolMode(): void {
    const fixedPresetBlocking = framePreset.value !== 'auto' && framePreset.value !== 'walking'
    const activityBlocking = activityMode.value !== null
    if (base.patrolMode.value && !fixedPresetBlocking && !activityBlocking) {
      togglePlacementPatrolMode()
      return
    }
    cancelActiveActionFlowForUserMode()
    hoverPatrolHold.value = false
    if (fixedPresetBlocking) {
      completed.value = undefined
      clearOneShotPresetTimer()
      framePreset.value = 'auto'
      saveXiaoXiFramePreset('auto')
    }
    if (activityBlocking) {
      setActivityMode(null, { silent: true })
    }
    if (!base.patrolMode.value) {
      togglePlacementPatrolMode()
    } else {
      // 巡逻开关原本就是开的，只是被固定预设/活动模式暂停；清掉拦截后刷新轨道并继续散步。
      base.refreshBounds(petTrackLeft())
      base.touch()
    }
  }

  function setActivityMode(
    mode: XiaoXiPetActivityMode | string,
    modeOptions: { silent?: boolean } = {},
  ): void {
    const previousMode = activityMode.value
    const normalized = normalizeXiaoXiPetActivityMode(mode)
    if (normalized !== null) cancelActiveActionFlowForUserMode()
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
  function setAlarmDialogElement(_el: HTMLElement | null): void {
    // 保留兼容 setter；当前无 DOM 读取需求（弹窗定位由组件自身负责）。
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('pointerdown', onMenuOutsidePointer, true)
    window.addEventListener('keydown', onMenuKeydown, true)
    window.addEventListener('scroll', onMenuScroll, true)
    if (import.meta.env.DEV) {
      // 开发/自动化验收钩子：只读行为快照 + 强制抽一次自动动作（生产构建不挂载）。
      ;(window as unknown as Record<string, unknown>).__XIAOXI_PET_BEHAVIOR__ = {
        snapshot: () => behaviorSnapshot(),
        forceAuto: () => behaviorForceAuto(),
        interruptReminder: (payload: Parameters<typeof interruptReminder>[0]) => interruptReminder(payload),
      }
      // 开发/自动化验收钩子：行动流库预览与核对（生产构建不挂载）。
      ;(window as unknown as Record<string, unknown>).__XIAOXI_ACTION_FLOW__ = {
        play: (id: string) => playAction(id),
        stop: () => {
          actionMachine.cancel()
          actionRejectReason.value = null
        },
        snapshot: () => getActionFlowSnapshot(),
        rejectReason: () => actionRejectReason.value,
      }
      // 开发/自动化验收钩子：自动散步期间的自主动作调度（只读快照 + 立即强制抽一次）。
      ;(window as unknown as Record<string, unknown>).__XIAOXI_PET_AUTO__ = {
        snapshot: () => autoActionSnapshot(),
        force: () => runAutoAction(),
        exercise: () => startAutoExercise(),
      }
      // 开发/自动化验收钩子：自主行为七态快照（状态/朝向/运动/动画，只读）。
      ;(window as unknown as Record<string, unknown>).__XIAOXI_PET_AUTONOMY__ = {
        snapshot: () => base.getAutonomySnapshot(),
      }
    }
  }
  reminders.init()

  function dispose(): void {
    if (disposed) return
    disposed = true
    behavior.dispose()
    pointerApi?.dispose()
    placement.dispose()
    clearSleepBubbleLoop()
    clearBubbleTimer()
    clearCues()
    clearSubmitTimer()
    clearAutoActionTimer()
    clearAutoActionFallbackTimer()
    stopLoopTicker()
    clearWakeTimer()
    clearPantingTimer()
    clearOneShotPresetTimer()
    finishAutoExercise()
    if (reminderTimer !== undefined) window.clearTimeout(reminderTimer)
    actionMachine.reset()
    reminders.dispose()
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', onMenuOutsidePointer, true)
      window.removeEventListener('keydown', onMenuKeydown, true)
      window.removeEventListener('scroll', onMenuScroll, true)
      if (import.meta.env.DEV) {
        delete (window as unknown as Record<string, unknown>).__XIAOXI_PET_BEHAVIOR__
        delete (window as unknown as Record<string, unknown>).__XIAOXI_ACTION_FLOW__
        delete (window as unknown as Record<string, unknown>).__XIAOXI_PET_AUTO__
        delete (window as unknown as Record<string, unknown>).__XIAOXI_PET_AUTONOMY__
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
    patrolFrameKey,
    patrolDomFrameSrc,
    patrolDomBakedFacing,
    patrolDomAnchorOffsetX,
    patrolDomFrame,
    patrolDomDirection,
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
    patrolIdle: computed(() => base.patrolIdleRemainingMs.value > 0),
    fabStyle,
    fabDocked,
    patrolDockedAtBottom,
    fabClassNames,
    blushing,
    overlayState,
    frame,
    action,
    finishOneShot,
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
    lifted,
    liftFalling,
    liftFrameKey,
    liftVx,
    landing,
    actionState,
    actionRejectReason,
    playAction,
    tickActionFlow,
    getActionFlowSnapshot,
    waking,
    blinkSignal,
    triggerBlink,
    panting,
    registerPoke,
    triggerDizzySpin,
    activityMode,
    autoExercise,
    finishAutoExercise,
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
    dispose,
  }
}

export type { AssistantOutfitId, AssistantPatrolPreference, AssistantPetScale, MascotPetState }
export type { XiaoXiPetActivityMode }

