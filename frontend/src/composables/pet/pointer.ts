/**
 * 拖拽与指针交互（drag / hover / click / 双击摸摸头 / 拎起悬空 / 戳一戳）。
 *
 * 职责边界：
 * - 指针按下/移动/抬起、侧边标签拖出与上下拖动、点击/双击摸摸头、悬停/聚焦与巡逻停顿；
 * - 拎起悬空（lifted）：Pointer Events 命中后 setPointerCapture；位移超过 6px 或鼠标/笔按住满 120ms
 *   才进入 lifted（短按轻点仍走原点击互动）；进入后暂停散步/掉头（dragging + action lock）、
 *   按水平拖拽速度切换 lifted_1..4 帧；松手/取消后停留在当前落点（任意高度自由悬浮）并恢复 idle/散步；
 * - 侧边箭头（edgeTab）只上下拖动或拖出，不走拎起帧；拖出成为桌宠后继续拖动同样进入 lifted 并留在落点；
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
  /** 处于拎起（抓取帧 / 拖拽）中；松手后原地定格并置 false。 */
  lifted: Ref<boolean>
  /** 兼容保留：自由落点不再坠回地面基线，恒为 false。 */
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

  // ---------------------------------------------------------------- 自由落点与微回弹（不再强制坠回底部）
  /** 松手落点定格瞬间触发组件 1 次微回弹。 */
  const landing = ref(false)
  let landingTimer: number | undefined
  let hoverLeaveTimer: number | undefined
  /** 拖拽/拎起期间及松手瞬间抑制悬停暂停：指针仍停在桌宠上时不立即把拖拽结束态压成 INTERACT，
   *  等指针真正离开（mouseleave）后再恢复悬停交互。 */
  let suppressHoverUntilLeave = false
  /** 拎起悬空帧状态（可见渲染层 XiaoXiRigCanvas 直接消费；PetCanvasRenderer 同步到旧 FSM）。 */
  const lifted = ref(false)
  /** 兼容保留：自由落点不再下坠，恒为 false。 */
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
  function cancelSettle(): void {
    settling.value = false
    resetLiftState()
  }
  /**
   * 拎起松手后定格在当前落点：
   * - 钳制在当前视口内（含顶部与左右边界）；
   * - 巡逻模式：保持松手 x/y，进入 IDLE 后在该位置继续自主散步（页面任意高度均可，不吸回底部）；
   * - 自由模式：保持自由落点站位（不吸附地面线）；
   * - 均同步本体站位记忆，刷新或退出散步后保留本次拖放位置。
   */
  function settleLiftedInPlace(): void {
    const dropped = clampAssistantPosition(position.value, ctx.activeBounds(), viewport.value, 0)
    position.value = dropped
    if (base.patrolMode.value) {
      // 拖拽结束：保持松手 x 与任意高度，在当前位置继续散步，不吸回页面底部。
      if (base.setPatrolAnchor) base.setPatrolAnchor(dropped.x, dropped.y)
      else base.endDrag?.(dropped.x, dropped.y, { snapToGround: false })
      position.value = { x: base.x.value, y: base.y.value }
    } else {
      // 非巡逻模式保持自由落点站位（既有规则），仅结束 DRAG 并回到 IDLE；
      // 自由站位允许贴视口边缘，不套用巡逻轨道的 12px 安全边距，因此保留 dropped 原值。
      base.endDrag?.(dropped.x, dropped.y, { snapToGround: false })
      position.value = dropped
    }
    ctx.savePosition(position.value)
    ctx.setLastEdgeY(null)
    lifted.value = false
    liftFalling.value = false
    liftFrameKey.value = 'lifted_1'
    liftVx.value = 0
    base.touch()
    triggerLandingBounce()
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
    // 进入拖拽即清理悬停暂停并屏蔽「松手瞬间指针仍在桌宠上」触发的 hover 暂停，保证松手先回 IDLE 吸附地面线。
    leaveHoverState()
    suppressHoverUntilLeave = true
    base.beginDrag?.()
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
    // 兜底取消同样结束 DRAG 状态（保持当前站位、回 IDLE），避免状态机滞留在拖拽态。
    base.endDrag?.()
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
    // 窗口失焦（alt-tab）或页面隐藏而丢失；监听失焦/隐藏，视同 pointercancel 原地定格在当前落点，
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
      // 从侧边箭头拖出成为桌宠后继续拖动：同样进入 lifted 拎起，松手留在当前落点。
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
    // 拖拽中只同步位置到自主行为控制器（DRAG 状态冻结速度/步频），供快照与恢复锚点使用。
    if (state.dragStarted) base.moveDrag?.(position.value.x, position.value.y)
  }

  /** 拖拽结束事件的公共形态（真实 PointerEvent 或兜底合成的取消信号）。 */
  type DragEndEvent = {
    type: 'pointerup' | 'pointercancel'
    pointerId?: number
  }

  /**
   * 兜底结束拖拽：pointerup 因指针在窗口/视口外松手（个别引擎不派发视口外坐标事件）、
   * 窗口失焦或页面隐藏而丢失时，视同 pointercancel 走统一的释放路径（原地定格落点、状态复位）。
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
      // 松手 / pointercancel：停留在当前落点 x/y，不吸附任何底部轨道。
      settleLiftedInPlace()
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
        // 兼容旧路径（未进入 lifted 的落点停留；正常桌宠拖拽都会先进入 lifted 并原地落位）。
        const dropped = clampAssistantPosition(
          position.value,
          ctx.activeBounds(),
          viewport.value,
          0,
        )
        position.value = dropped
        if (base.patrolMode.value) {
          // 拖拽松手：保持落点 x/y，在任意高度继续自主散步，不贴底。
          if (base.setPatrolAnchor) base.setPatrolAnchor(dropped.x, dropped.y)
          else base.endDrag?.(dropped.x, dropped.y, { snapToGround: false })
          position.value = { x: base.x.value, y: base.y.value }
        } else {
          // 非巡逻模式同样需要结束控制器 DRAG 状态并回到 IDLE。
          base.endDrag?.(dropped.x, dropped.y, { snapToGround: false })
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
    // 拖拽刚结束、指针仍停留在桌宠上：保持 IDLE + 地面吸附，不立即进入悬停暂停；离开后恢复。
    if (suppressHoverUntilLeave) {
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
    suppressHoverUntilLeave = false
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
    suppressHoverUntilLeave = false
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
