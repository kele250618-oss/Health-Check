/**
 * 拖拽与指针交互（drag / hover / click / 双击摸摸头 / 拎起悬空 / 戳一戳）。
 *
 * 职责边界：
 * - 指针按下/移动/抬起、侧边标签拖出与上下拖动、点击/双击摸摸头、悬停/聚焦与巡逻停顿；
 * - 拎起悬空（lifted）：Pointer Events 命中后 setPointerCapture；位移超过 6px 或鼠标/笔按住满 120ms
 *   才进入 lifted（短按轻点仍走原点击互动）；进入后暂停散步/掉头（dragging + action lock）、
 *   按水平拖拽速度切换 lifted_1..4 帧；松手/取消后按重力加速平滑落回地面基线并恢复 idle/散步；
 * - 侧边箭头（edgeTab）只上下拖动或拖出，不走拎起帧；拖出成为桌宠后继续拖动同样进入 lifted 并落地；
 * - 戳一戳（2s ≥5 次 → dizzy_spin）与单击问候/摸摸头文案触发；
 * - 不直接读写 localStorage/菜单/闹钟/位置钳制：全部通过 useXiaoXiPet 注入的回调与 placement/bubbles/behavior 完成。
 * 模块间无相互 import；依赖方向 useXiaoXiPet → pet/* → config/utils。
 */
import { nextTick, ref, type ComputedRef, type Ref } from 'vue'
import type { MascotPetApi } from '@/composables/useMascotPet'
import {
  ASSISTANT_DRAG_THRESHOLD,
  clampAssistantPosition,
  snapAssistantPosition,
  type AssistantPosition,
  type AssistantSize,
  type AssistantViewport,
} from '@/utils/assistant'
import {
  ASSISTANT_EDGE_TAB_SIZE,
  ASSISTANT_HOVER_BUBBLE_MS,
  ASSISTANT_PAT_BUBBLE_MS,
} from '@/utils/assistantWardrobe'
import {
  XIAO_XI_OUTFIT_LIFTED_GRAB_MS,
  XIAO_XI_OUTFIT_LIFT_VX_FRESH_MS,
  resolveXiaoXiOutfitLiftedState,
  type XiaoXiLiftedFrameKey,
} from '@/config/xiaoxiOutfits'
import type { PetBubbleKind } from '@/composables/pet/types'

const EDGE_TAB = ASSISTANT_EDGE_TAB_SIZE
const HOVER_LEAVE_DEBOUNCE_MS = 150
/** 拎起判定距离（px）：超过 6px 或鼠标/笔按住满 120ms 才进入 lifted，短按轻点仍保留点击互动。 */
export const ASSISTANT_LIFT_DISTANCE_PX = 6
/** 拎起判定按住时长（ms，仅鼠标/笔；触屏长按仍打开右键菜单）。 */
export const ASSISTANT_LIFT_HOLD_MS = 120
/** 松手后重力落回地面基线的加速度（px/s²）。 */
export const ASSISTANT_LIFT_FALL_GRAVITY = 2600

export interface PetPointerBehavior {
  interrupt: (payload: { kind: 'drag' | 'click' }) => unknown
  resolveInterrupt: (kind: 'drag' | 'click') => unknown
}

export interface PetPointerBubbles {
  say: (kind: PetBubbleKind, text: string, duration: number) => void
  sayWithCooldown: (key: string, kind: PetBubbleKind, text: string, durationMs: number, cooldownMs: number) => boolean
  dismissBubble: () => void
  nextPatMessage: () => { shown: boolean; text: string; frame: 'wave_happy' | 'heart_hands' }
  nextClickGreeting: () => string | null
  nextHoverLine: (canShow: boolean) => string | null
}

export interface PetPointerContext {
  now: () => number
  isDisposed: () => boolean
  base: MascotPetApi
  options: {
    drawerOpen?: () => boolean
    panelOpen?: () => boolean
    onPointerDown?: () => void
    onDragStart?: () => void
    onDragEnd?: () => void
    onOpenMain?: () => void
    onCloseMain?: () => void
    onInteract?: () => void
  }
  /** 散步中点击小人：直接退出散步模式并在当前位置站定，不打开抽屉/问候。 */
  exitPatrol?: () => void
  viewport: Ref<AssistantViewport>
  size: Ref<AssistantSize>
  baseSize: ComputedRef<number>
  position: Ref<AssistantPosition>
  edgeTab: Ref<boolean>
  dragging: Ref<boolean>
  settling: Ref<boolean>
  pressed: Ref<boolean>
  hovering: Ref<boolean>
  hoverPatrolHold: Ref<boolean>
  menuOpen: Ref<boolean>
  bubbleKind: Ref<PetBubbleKind>
  canvasMotion: { enabled: boolean; patrolX?: number; align: (x: number, y: number) => void }
  getFabEl: () => HTMLElement | null
  getVisualPosition: () => AssistantPosition
  petTrackLeft: () => number
  activeBounds: () => AssistantSize
  restoreHomeStaging: () => void
  setLastEdgeY: (y: number | null) => void
  savePosition: (position: AssistantPosition) => void
  behavior: PetPointerBehavior
  bubbles: PetPointerBubbles
  playCues: (cues: Array<{ frame: string; durationMs?: number; minHoldMs?: number }>, options?: { interrupt?: boolean }) => void
  playBridgeChain: (frame: string, includeHead?: boolean) => void
  transitionTo: (nextState: string, opts?: { durationMs?: number; minHoldMs?: number; interrupt?: boolean; bridge?: boolean | string[] }) => void
  triggerPantingRecovery: (durationMs?: number) => void
  triggerBlink: () => void
  wakeFromRestMode: () => void
  openMenu: (event?: { clientX?: number; clientY?: number }) => void
  closeMenu: () => void
}

export interface PetPointerApi {
  landing: Ref<boolean>
  /** 处于拎起悬空（抓取帧 / 拖拽 / 自由落体落地前）中；落地后切回地面锚点并置 false。 */
  lifted: Ref<boolean>
  /** 已松手、正在重力落回地面基线过程中。 */
  liftFalling: Ref<boolean>
  /** 当前拎起帧键：lifted_1 惊讶抓起 / lifted_2 左晃 / lifted_3 右晃 / lifted_4 闭眼悬停。 */
  liftFrameKey: Ref<XiaoXiLiftedFrameKey>
  /** 最近一次水平拖拽速度（px/s，正值向右；静止 120ms 后归零）。 */
  liftVx: Ref<number>
  cancelSettle: () => void
  clearLandingTimer: () => void
  onPointerDown: (event: PointerEvent) => void
  onPointerMove: (event: PointerEvent) => void
  onPointerUp: (event: PointerEvent) => void
  onTouchEnd: (event: TouchEvent) => void
  onClick: (event?: MouseEvent) => void
  onHoverStart: () => void
  onHoverEnd: () => void
  onFocus: () => void
  onBlur: () => void
  pat: () => { shown: boolean; text: string }
  registerPoke: () => boolean
  triggerDizzySpin: (message?: string) => void
  /** 清理悬停态（归边/隐藏时）：hovering=false、clearHoverLeaveTimer、hoverPatrolHold=false，悬停中则解除 click 打断。 */
  leaveHoverState: () => void
  disarmDoubleClick: () => void
  clearHoldTimer: () => void
  cancelActiveDrag: () => void
  dispose: () => void
}

export function createPetPointer(ctx: PetPointerContext): PetPointerApi {
  const {
    base, options, viewport, size, baseSize, position, edgeTab, dragging, settling, pressed, hovering,
    hoverPatrolHold, menuOpen, bubbleKind, canvasMotion, behavior, bubbles,
  } = ctx

  // ---------------------------------------------------------------- 重落回地面 / 底部停靠栏（settle / landing）
  interface SettleState {
    mode: 'dock' | 'lift'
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
  let hoverLeaveTimer: number | undefined
  /** 拎起悬空帧状态（可见渲染层 XiaoXiRigCanvas 直接消费；PetCanvasRenderer 同步到旧 FSM）。 */
  const lifted = ref(false)
  const liftFalling = ref(false)
  const liftFrameKey = ref<XiaoXiLiftedFrameKey>('lifted_1')
  const liftVx = ref(0)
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
      if (ctx.isDisposed()) return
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
  function cancelSettle(options: { keepLift?: boolean } = {}): void {
    clearSettleHandles()
    settleState = null
    settling.value = false
    if (!options.keepLift) resetLiftState()
  }
  function applyDockResult(target: AssistantPosition, dropHeight: number, dockOptions: { dragCue?: boolean } = {}): void {
    const withCue = dockOptions.dragCue !== false
    position.value = target
    if (base.patrolMode.value) {
      base.setPatrolAnchor(target.x, target.y)
      position.value = { x: base.x.value, y: base.y.value }
    } else {
      ctx.savePosition(target)
    }
    ctx.setLastEdgeY(null)
    base.touch()
    // 落到底部停靠栏：触发一次柔和回弹；从较高处坠落再桥接 dizzy→idle 缓冲，避免动作硬切。
    triggerLandingBounce()
    if (withCue && !base.reducedMotion.value && dropHeight >= 60) {
      // 从高处拖拽落回后触发喘气恢复（配合落地缓冲动作）。
      ctx.triggerPantingRecovery(3000)
      ctx.transitionTo('dizzy_spin', { durationMs: 1100, minHoldMs: 850, bridge: ['pant_bend'], interrupt: true })
      bubbles.sayWithCooldown('drag-landing', 'care', '落地啦，小析先缓一缓～', 1800, 4000)
    }
  }
  /**
   * 松手后重力回到底部停靠栏：先加速下坠，再落地一次柔和回弹；
   * prefers-reduced-motion 开启时取消动画并直接停靠，不做移动过渡。
   */
  function settleToBottomDock(): void {
    cancelSettle()
    base.refreshBounds(ctx.petTrackLeft())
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
      mode: 'dock',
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

  /** 拎起松手后的地面基线（公共视口底部安全线）：巡逻模式贴 8px 停靠，自由模式贴 12px 地面线。 */
  function resolveLiftGroundTarget(): { target: AssistantPosition; dropHeight: number } {
    base.refreshBounds(ctx.petTrackLeft())
    const rail = base.track.value
    const box = ctx.activeBounds()
    const viewportValue = viewport.value
    const patrol = base.patrolMode.value
    const groundY = Math.max(12, viewportValue.height - box.height - (patrol ? 8 : 12))
    const startX = position.value.x
    const startY = position.value.y
    const targetX = patrol
      ? Math.min(Math.max(startX, rail.left), rail.right)
      : Math.min(Math.max(startX, 0), Math.max(0, viewportValue.width - box.width))
    const target: AssistantPosition = { x: targetX, y: groundY }
    return { target, dropHeight: Math.max(0, groundY - startY) }
  }

  /**
   * 拎起释放后重力落回地面基线（不瞬移）：
   * - 下坠阶段按 y ∝ t² 匀加速（等效重力加速度 ASSISTANT_LIFT_FALL_GRAVITY）；
   * - 触地后一次轻微回弹并结算到地面基线（巡逻模式重新锚定底部停靠栏 / 自由模式写入站位记忆）；
   * - 落地瞬间切回地面底部锚点 + idle/散步（lifted=false），prefers-reduced-motion 时直接落位。
   */
  function settleLiftedFall(): void {
    cancelSettle({ keepLift: true })
    const { target, dropHeight } = resolveLiftGroundTarget()
    const startX = position.value.x
    const startY = position.value.y
    const finishLanding = () => {
      lifted.value = false
      liftFalling.value = false
      liftVx.value = 0
      applyDockResult(target, dropHeight, { dragCue: false })
    }
    if (base.reducedMotion.value || dropHeight <= 0.5) {
      position.value = { x: target.x, y: target.y }
      finishLanding()
      return
    }
    settling.value = true
    // 匀加速下落时间 t = sqrt(2h/g)，总时长包含触地后约 22% 的微回弹缓冲。
    const fallSeconds = Math.sqrt((2 * dropHeight) / ASSISTANT_LIFT_FALL_GRAVITY)
    const duration = Math.min(1100, Math.max(240, fallSeconds * 1000 * 1.28))
    const state: SettleState = {
      mode: 'lift',
      startX,
      startY,
      targetX: target.x,
      targetY: target.y,
      startedAt: null,
      duration,
      bounceHeight: Math.min(26, 8 + dropHeight * 0.12),
      dropHeight,
    }
    settleState = state

    const finish = () => {
      if (settleState !== state) return
      clearSettleHandles()
      settleState = null
      settling.value = false
      finishLanding()
    }
    const step = (timestamp: number) => {
      if (settleState !== state) return
      if (state.startedAt === null) state.startedAt = timestamp
      const elapsed = Math.max(0, timestamp - state.startedAt)
      const t = Math.min(1, elapsed / state.duration)
      const fallT = Math.min(1, t / 0.78)
      const fallEase = fallT * fallT
      const x = state.startX + (state.targetX - state.startX) * (1 - Math.pow(1 - fallT, 2))
      let y = state.startY + (state.targetY - state.startY) * fallEase
      if (t > 0.78) {
        const u = Math.min(1, (t - 0.78) / 0.22)
        y = state.targetY - Math.sin(Math.PI * u) * state.bounceHeight * (1 - 0.4 * u)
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

  // ---------------------------------------------------------------- 拖拽状态 & 指针事件
  interface DragState {
    pointerId: number
    startX: number
    startY: number
    originX: number
    originY: number
    moved: boolean
    lifted: boolean
    dragStarted: boolean
    lastX: number
    lastMoveAt: number
  }
  let dragState: DragState | null = null
  let suppressClickTimer: number | undefined
  let holdTimer: number | undefined
  let held = false
  let liftStartedAt = 0
  let liftGrabTimer: number | undefined
  let liftVxResetTimer: number | undefined
  let liftHoldTimer: number | undefined

  function clearLiftTimers(): void {
    if (liftGrabTimer !== undefined) {
      window.clearTimeout(liftGrabTimer)
      liftGrabTimer = undefined
    }
    if (liftVxResetTimer !== undefined) {
      window.clearTimeout(liftVxResetTimer)
      liftVxResetTimer = undefined
    }
    if (liftHoldTimer !== undefined) {
      window.clearTimeout(liftHoldTimer)
      liftHoldTimer = undefined
    }
  }
  function resetLiftState(): void {
    clearLiftTimers()
    lifted.value = false
    liftFalling.value = false
    liftFrameKey.value = 'lifted_1'
    liftVx.value = 0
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
    window.removeEventListener('blur', onDragPointerLost)
    document.removeEventListener('visibilitychange', onDragVisibilityLost)
  }
  function clearHoldTimer(): void {
    if (holdTimer !== undefined) {
      window.clearTimeout(holdTimer)
      holdTimer = undefined
    }
  }
  function notifyDragStart(state: DragState): void {
    if (state.dragStarted) return
    state.dragStarted = true
    dragging.value = true
    // 拖拽/拎起为最高优先级打断（100）：接管自动动作与提醒/睡眠打断，松手落地后重新进入安静期。
    behavior.interrupt({ kind: 'drag' })
    options.onDragStart?.()
    base.touch()
  }
  function refreshLiftFrame(elapsedOverride?: number): void {
    const elapsed = typeof elapsedOverride === 'number'
      ? elapsedOverride
      : Math.max(0, ctx.now() - liftStartedAt)
    liftFrameKey.value = resolveXiaoXiOutfitLiftedState({ elapsedMs: elapsed, vx: liftVx.value }).frameKey
  }
  /**
   * 进入 lifted 拎起状态：暂停自动散步/边界掉头（dragging=true → 巡逻由 interactionPaused 暂停 + FSM 动作锁），
   * 先播 lifted_1（惊讶抓起）120ms，再由水平速度驱动 lifted_2/3/4。
   */
  function enterLift(): void {
    if (lifted.value || edgeTab.value) return
    const state = dragState
    if (!state) return
    clearHoldTimer()
    clearLiftTimers()
    lifted.value = true
    liftFalling.value = false
    liftVx.value = 0
    liftFrameKey.value = 'lifted_1'
    liftStartedAt = ctx.now()
    state.lifted = true
    notifyDragStart(state)
    liftGrabTimer = window.setTimeout(() => {
      liftGrabTimer = undefined
      if (!lifted.value || liftFalling.value) return
      refreshLiftFrame(XIAO_XI_OUTFIT_LIFTED_GRAB_MS)
    }, XIAO_XI_OUTFIT_LIFTED_GRAB_MS)
  }
  function cancelActiveDrag(): void {
    if (!dragState) return
    clearHoldTimer()
    cleanupDragListeners()
    dragState = null
    dragging.value = false
    pressed.value = false
    resetLiftState()
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.button > 0 || dragState) return
    const walkingX = canvasMotion.patrolX
    ctx.wakeFromRestMode()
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
        ctx.openMenu({ clientX: event.clientX, clientY: event.clientY })
      }, 520)
    }
    // 命中区域按下即捕获指针：拖出 FAB 命中框/窗口边缘仍持续收到 pointermove/up（仅真实指针事件可捕获）。
    if (event.isTrusted && typeof event.pointerId === 'number') {
      try {
        ctx.getFabEl()?.setPointerCapture?.(event.pointerId)
      } catch {
        // 某些环境（旧 WebView / 已卸载节点）不支持指针捕获，退回 window 监听。
      }
    }
    if (base.patrolMode.value && !edgeTab.value) {
      position.value = { x: walkingX ?? base.x.value, y: base.y.value }
    }
    const origin = walkingX !== undefined ? position.value : ctx.getVisualPosition()
    dragState = {
      pointerId: event.pointerId ?? 0,
      startX: event.clientX,
      startY: event.clientY,
      originX: edgeTab.value ? position.value.x : origin.x,
      originY: edgeTab.value ? position.value.y : origin.y,
      moved: false,
      lifted: false,
      dragStarted: false,
      lastX: event.clientX,
      lastMoveAt: ctx.now(),
    }
    // 鼠标/笔按住满 120ms 也进入拎起（触屏长按 520ms 仍打开右键菜单，不触发时间型拎起）。
    if (event.pointerType !== 'touch' && !edgeTab.value) {
      liftHoldTimer = window.setTimeout(() => {
        liftHoldTimer = undefined
        const state = dragState
        if (!state || state.lifted || state.moved || held || edgeTab.value) return
        enterLift()
      }, ASSISTANT_LIFT_HOLD_MS)
    }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
    // 兜底：pointerup 可能因指针在视口/窗口外松手（个别引擎不派发视口外坐标事件）、
    // 窗口失焦（alt-tab）或页面隐藏而丢失；监听失焦/隐藏，视同 pointercancel 重力落地，
    // 避免宠物永久卡在 lifted 悬空状态。
    window.addEventListener('blur', onDragPointerLost)
    document.addEventListener('visibilitychange', onDragVisibilityLost)
  }

  function onPointerMove(event: PointerEvent): void {
    const state = dragState
    if (!state || (event.pointerId ?? 0) !== state.pointerId) return
    const dx = event.clientX - state.startX
    const dy = event.clientY - state.startY
    if (!state.moved && !state.lifted) {
      const distance = Math.hypot(dx, dy)
      if (edgeTab.value) {
        if (distance < ASSISTANT_DRAG_THRESHOLD) return
        state.moved = true
        clearHoldTimer()
        notifyDragStart(state)
      } else {
        // 位移超过 6px 才进入拎起；小于阈值的轻点保留原点击/双击互动。
        if (distance < ASSISTANT_LIFT_DISTANCE_PX) return
        state.moved = true
        state.lastX = event.clientX
        state.lastMoveAt = ctx.now()
        enterLift()
      }
    }
    if (event.cancelable) event.preventDefault()
    const wasEdgeTab = edgeTab.value
    // 从侧边箭头向左拖出：恢复动画角色精灵并继续自由拖动（隐藏态一并清除）
    if (wasEdgeTab && dx <= -18 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (base.hidden.value) base.show()
      edgeTab.value = false
      hovering.value = false
    }
    if (wasEdgeTab && !edgeTab.value) {
      // 从侧边箭头拖出成为桌宠后继续拖动：同样进入 lifted 拎起，松手重力落回地面基线。
      state.lastX = event.clientX
      state.lastMoveAt = ctx.now()
      enterLift()
    }
    if (lifted.value && !liftFalling.value && !edgeTab.value) {
      // 水平拖拽速度（px/s）：向左快速拖 → lifted_2 左晃，向右快速拖 → lifted_3 右晃，慢速/停住 → lifted_4 悬停。
      const nowMs = ctx.now()
      const dt = Math.max(8, nowMs - state.lastMoveAt)
      const instVx = ((event.clientX - state.lastX) / dt) * 1000
      state.lastX = event.clientX
      state.lastMoveAt = nowMs
      const smooth = Number.isFinite(instVx) ? liftVx.value * 0.35 + instVx * 0.65 : 0
      liftVx.value = Math.max(-2400, Math.min(2400, smooth))
      const elapsed = nowMs - liftStartedAt
      if (elapsed >= XIAO_XI_OUTFIT_LIFTED_GRAB_MS) refreshLiftFrame(elapsed)
      if (liftVxResetTimer !== undefined) window.clearTimeout(liftVxResetTimer)
      liftVxResetTimer = window.setTimeout(() => {
        liftVxResetTimer = undefined
        if (!lifted.value || liftFalling.value) return
        liftVx.value = 0
        refreshLiftFrame(Math.max(XIAO_XI_OUTFIT_LIFTED_GRAB_MS, ctx.now() - liftStartedAt))
      }, XIAO_XI_OUTFIT_LIFT_VX_FRESH_MS)
    }
    const x = edgeTab.value ? viewport.value.width - baseSize.value : state.originX + dx
    position.value = clampAssistantPosition(
      { x, y: state.originY + dy },
      ctx.activeBounds(),
      viewport.value,
      0,
    )
  }

  /** 拖拽结束事件的公共形态（真实 PointerEvent 或兜底合成的取消信号）。 */
  type DragEndEvent = {
    type: 'pointerup' | 'pointercancel'
    pointerId?: number
  }

  /**
   * 兜底结束拖拽：pointerup 因指针在窗口/视口外松手（个别引擎不派发视口外坐标事件）、
   * 窗口失焦或页面隐藏而丢失时，视同 pointercancel 走统一的释放路径（重力落地、状态复位）。
   * 不构造合成 PointerEvent，直接传公共形态对象，避免依赖 PointerEvent 构造器。
   */
  function abortDragAsCancel(): void {
    const state = dragState
    if (!state) return
    onPointerUp({ type: 'pointercancel', pointerId: state.pointerId })
  }
  function onDragPointerLost(): void {
    abortDragAsCancel()
  }
  function onDragVisibilityLost(): void {
    if (!document.hidden) return
    abortDragAsCancel()
  }

  function onPointerUp(event: PointerEvent | DragEndEvent): void {
    const state = dragState
    if (!state || (event.pointerId ?? 0) !== state.pointerId) return
    clearHoldTimer()
    clearLiftTimers()
    const moved = state.moved
    const wasLifted = state.lifted || lifted.value
    cleanupDragListeners()
    dragState = null
    dragging.value = false
    pressed.value = false
    // 松手结束拖拽打断；落地回弹期间行为机保持安静期，不会立刻抽动作。
    behavior.resolveInterrupt('drag')
    base.touch()
    if (wasLifted && !edgeTab.value) {
      // 松手 / pointercancel：保持顶部抓取锚点，重力平滑落回地面基线（不瞬移），
      // 落地瞬间切回底部锚点 {0.5, 1.0} 并恢复 idle / 散步。
      liftFalling.value = true
      liftVx.value = 0
      liftFrameKey.value = 'lifted_1'
      settleLiftedFall()
      options.onDragEnd?.()
      if (event.type === 'pointerup') {
        suppressClickTimer = window.setTimeout(clearDragClickGuard, 400)
      }
      return
    }
    resetLiftState()
    if (moved) {
      if (edgeTab.value) {
        // 只上下拖侧边箭头：记住箭头高度，不改写小析本体的自由站位。
        position.value = snapAssistantPosition(
          position.value,
          ctx.activeBounds(),
          viewport.value,
          0,
          0,
        )
        ctx.setLastEdgeY(position.value.y)
      } else {
        // 兼容旧路径（未进入 lifted 的落点停留；正常桌宠拖拽都会先进入 lifted 并落地）。
        const dropped = clampAssistantPosition(
          position.value,
          ctx.activeBounds(),
          viewport.value,
          0,
        )
        position.value = dropped
        if (base.patrolMode.value) {
          base.setPatrolAnchor(dropped.x, dropped.y)
          position.value = { x: base.x.value, y: base.y.value }
        }
        ctx.savePosition(position.value)
        ctx.setLastEdgeY(null)
        base.touch()
        triggerLandingBounce()
      }
    }
    options.onDragEnd?.()
    if ((moved || held) && event.type === 'pointerup') {
      suppressClickTimer = window.setTimeout(clearDragClickGuard, 400)
    }
  }

  function onTouchEnd(event: TouchEvent): void {
    // 侧边箭头轻触打开抽屉；快速滑动后的下一次轻触可能不产生 click，只接管箭头上的轻触。
    if (!edgeTab.value || held || !event.cancelable || event.touches.length || dragState || suppressClickTimer !== undefined) {
      return
    }
    event.preventDefault()
    ctx.restoreHomeStaging()
    base.touch()
    options.onOpenMain?.()
  }

  // ---------------------------------------------------------------- 双击摸摸头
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
    const rect = ctx.getFabEl()?.getBoundingClientRect()
    if (rect && rect.width > 0 && rect.height > 0) {
      return { x: rect.left, y: rect.top, width: rect.width, height: rect.height }
    }
    if (edgeTab.value) {
      return { x: viewport.value.width - EDGE_TAB.width, y: position.value.y, width: EDGE_TAB.width, height: EDGE_TAB.height }
    }
    const visual = ctx.getVisualPosition()
    return { x: visual.x, y: visual.y, width: size.value.width, height: size.value.height }
  }
  function insideClickWindow(event: { clientX?: number; clientY?: number }): boolean {
    const armed = clickWindow
    if (!armed) return false
    if (ctx.now() - armed.at > 320) return false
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
    clickSuppressUntil = ctx.now() + 460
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
    if (ctx.now() <= clickSuppressUntil) {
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
    clickWindow = { at: ctx.now(), ...hitRect, opened }
    window.addEventListener('pointerdown', onSecondPointer, true)
    window.addEventListener('click', onSecondClick, true)
    clickWindowTimer = window.setTimeout(() => disarmDoubleClick(), 360)
  }

  // ---------------------------------------------------------------- 摸摸头 / 点击问候 / 戳一戳
  function pat(): { shown: boolean; text: string } {
    ctx.wakeFromRestMode()
    behavior.interrupt({ kind: 'click' })
    // 摸摸头走独立通道（blinkSignal → 16 帧摸摸头雪碧图），不再复用 react/happy 表情：
    // base.react() 会把 state 置为 react/happy，经 resolveAction 映射成 cheer（举花球），
    // 并通过 action 通道抢占/关闭 headpat 动画；playCues(wave_happy/heart_hands) 同理属于表情帧通道。
    if (!base.reducedMotion.value) ctx.triggerBlink()
    const { shown, text } = bubbles.nextPatMessage()
    if (shown) bubbles.say('pat', text, ASSISTANT_PAT_BUBBLE_MS)
    return { shown, text }
  }
  /** 单击/轻拍：短问候气泡 + happy 挥手（3 秒冷却、2.2 秒自动收起；完整对话仍在抽屉）。 */
  function greetOnClick(): void {
    ctx.wakeFromRestMode()
    behavior.interrupt({ kind: 'click' })
    const greeting = bubbles.nextClickGreeting()
    if (greeting === null) return
    ctx.playCues([{ frame: 'wave_happy', durationMs: 900, minHoldMs: 600 }], { interrupt: true })
    bubbles.say('chat', greeting, 2200)
    base.touch()
  }
  const pokeTimestamps: number[] = []
  function triggerDizzySpin(message?: string): void {
    ctx.playBridgeChain('dizzy_spin')
    bubbles.sayWithCooldown(
      'dizzy-poke',
      'care',
      message ?? '别戳啦～小析转圈圈啦，缓一缓再看～',
      2200,
      1400,
    )
    base.touch()
  }
  function registerPoke(): boolean {
    const current = ctx.now()
    pokeTimestamps.push(current)
    while (pokeTimestamps.length && current - pokeTimestamps[0] > 2000) pokeTimestamps.shift()
    if (pokeTimestamps.length >= 5) {
      pokeTimestamps.length = 0
      triggerDizzySpin()
      return true
    }
    return false
  }

  function onClick(_event?: MouseEvent): void {
    if (suppressClickTimer !== undefined) {
      clearDragClickGuard()
      return
    }
    if (menuOpen.value) {
      ctx.closeMenu()
      return
    }
    // 散步中点击小人：直接退出散步模式并原地站定（不触发问候/打开抽屉）。
    if (base.patrolMode.value && !edgeTab.value) {
      ctx.wakeFromRestMode()
      base.touch()
      ctx.exitPatrol?.()
      return
    }
    ctx.wakeFromRestMode()
    base.touch()
    options.onInteract?.()
    if (edgeTab.value) {
      // 收起箭头点击展开：清理悬停/停顿残留，避免把 hover 气泡或悬停动画带进抽屉。
      if (hovering.value) behavior.resolveInterrupt('click')
      hovering.value = false
      clearHoverLeaveTimer()
      hoverPatrolHold.value = false
      if (bubbleKind.value === 'hover') bubbles.dismissBubble()
      ctx.restoreHomeStaging()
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

  // ---------------------------------------------------------------- 悬停 / 聚焦（含巡逻停顿防抖）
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
    behavior.interrupt({ kind: 'click' })
    holdPatrolForHover(false)
    base.touch()
    // 注意：这里不能再触发 blinkSignal——该信号已被摸摸头动画通道占用（仅 pat() 递增），
    // 悬停/触碰若递增会直接播放摸头雪碧图，抢占招手等行动流（实测反馈「一碰就摸头」）。
    options.onInteract?.()
    const hoverText = bubbles.nextHoverLine(!menuOpen.value && !base.hidden.value)
    if (hoverText !== null) bubbles.say('hover', hoverText, ASSISTANT_HOVER_BUBBLE_MS)
  }
  function onHoverEnd(): void {
    hovering.value = false
    if (edgeTab.value) return
    // 移开后结束互动打断，重新进入 8–20s 安静期。
    behavior.resolveInterrupt('click')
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
  /** 归边/隐藏时清理悬停态（由 placement.collapseToEdge 调用）。 */
  function leaveHoverState(): void {
    if (hovering.value) behavior.resolveInterrupt('click')
    hovering.value = false
    clearHoverLeaveTimer()
    hoverPatrolHold.value = false
  }

  function dispose(): void {
    cancelSettle()
    clearLandingTimer()
    clearHoldTimer()
    clearLiftTimers()
    clearDragClickGuard()
    disarmDoubleClick()
    clearHoverLeaveTimer()
    cleanupDragListeners()
  }

  return {
    landing,
    lifted,
    liftFalling,
    liftFrameKey,
    liftVx,
    cancelSettle,
    clearLandingTimer,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onTouchEnd,
    onClick,
    onHoverStart,
    onHoverEnd,
    onFocus,
    onBlur,
    pat,
    registerPoke,
    triggerDizzySpin,
    leaveHoverState,
    disarmDoubleClick,
    clearHoldTimer,
    cancelActiveDrag,
    dispose,
  }
}
