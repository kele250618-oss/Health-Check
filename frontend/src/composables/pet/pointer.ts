/**
 * 拖拽与指针交互（drag / hover / click / 双击摸摸头 / 任意位置自由悬浮 / 戳一戳）。
 *
 * 职责边界：
 * - 指针按下/移动/抬起、侧边标签拖出与上下拖动、点击/双击摸摸头、悬停/聚焦与巡逻停顿；
 * - 松手后保留落点并提交位置（巡逻模式按落点重新锚定巡逻高度），不再强制重力落到底部停靠栏；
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
import type { PetBubbleKind } from '@/composables/pet/types'

const EDGE_TAB = ASSISTANT_EDGE_TAB_SIZE
const HOVER_LEAVE_DEBOUNCE_MS = 150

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

  // ---------------------------------------------------------------- 重力落回底部停靠栏（settle / landing）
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
  let hoverLeaveTimer: number | undefined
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
  function cancelSettle(): void {
    clearSettleHandles()
    settleState = null
    settling.value = false
  }
  function applyDockResult(target: AssistantPosition, dropHeight: number): void {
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
    if (!base.reducedMotion.value && dropHeight >= 60) {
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

  // ---------------------------------------------------------------- 拖拽状态 & 指针事件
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
  function cancelActiveDrag(): void {
    if (!dragState) return
    clearHoldTimer()
    cleanupDragListeners()
    dragState = null
    dragging.value = false
    pressed.value = false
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
    if (edgeTab.value && event.isTrusted) {
      ctx.getFabEl()?.setPointerCapture?.(event.pointerId)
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
      behavior.interrupt({ kind: 'drag' })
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
      ctx.activeBounds(),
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
    behavior.resolveInterrupt('drag')
    base.touch()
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
        // 自由悬浮：松手即停在当前落点（不强制下坠回底部停靠栏）。
        // 巡逻模式下同时把新的横纵坐标作为巡逻锚点，后续在该高度继续水平散步。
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
    base.react()
    if (!base.reducedMotion.value) ctx.triggerBlink()
    const { shown, text, frame: patFrame } = bubbles.nextPatMessage()
    ctx.playCues([{ frame: patFrame }], { interrupt: true })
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
    if (!base.reducedMotion.value) ctx.triggerBlink()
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
    clearDragClickGuard()
    disarmDoubleClick()
    clearHoverLeaveTimer()
    cleanupDragListeners()
  }

  return {
    landing,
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
