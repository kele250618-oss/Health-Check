/**
 * 位置与巡逻停靠钳制（patrol / clamp / edgeTab / scale / dock / hide）。
 *
 * 职责边界：
 * - 拥有巡逻节奏（短走→自然停步→继续）、巡逻/拖拽/贴边派生位置（visualPosition/visualSize/fabStyle/fabClassNames）；
 * - 负责视口变化/缩放/巡逻开关/停靠/隐藏/恢复/侧边标签（collapseToEdge/returnFromEdge/dockToCorner/hidePet/restorePet）的位置钳制；
 * - 负责初始站位（巡逻锚点 / 隐藏态侧边标签）与 last-x 节流持久化、main 区域 ResizeObserver、window resize；
 * - 不包含拖拽指针与重力回弹（由 pet/pointer.ts 持有）：通过 forward `getPointer()` 调用 cancelSettle / disarm / 清理拖拽 / 悬停态清理，
 *   模块间无相互 import，依赖方向恒为 useXiaoXiPet → pet/* → config/utils。
 */
import { computed, nextTick, watch, type ComputedRef, type Ref } from 'vue'
import type { MascotPetApi } from '@/composables/useMascotPet'
import {
  clampAssistantPosition,
  saveAssistantPosition,
  type AssistantPosition,
  type AssistantSize,
  type AssistantViewport,
} from '@/utils/assistant'
import {
  ASSISTANT_EDGE_TAB_SIZE,
  isAssistantPatrolEnabled,
  normalizeAssistantPetScale,
  saveAssistantPetLastX,
  saveAssistantPetScale,
  type AssistantPetScale,
} from '@/utils/assistantWardrobe'
import type { XiaoXiPetActivityMode } from '@/config/xiaoxiFrames'
import { LAST_X_SAVE_DEBOUNCE_MS } from '@/composables/pet/persistence'
import type { PetBubbleKind } from '@/composables/pet/types'

const EDGE_TAB = ASSISTANT_EDGE_TAB_SIZE

/** placement 需要的 pointer 能力（由 pet/pointer.ts 实现；仅运行期调用，初始化阶段不触发）。 */
export interface PetPlacementPointerHooks {
  cancelSettle: () => void
  disarmDoubleClick: () => void
  clearHoldTimer: () => void
  cancelActiveDrag: () => void
  /** 清理悬停态：hovering=false、清除离开延迟计时器、hoverPatrolHold=false，并在悬停中时解除 click 打断。 */
  leaveHoverState: () => void
}

export interface PetPlacementContext {
  viewport: Ref<AssistantViewport>
  scale: Ref<AssistantPetScale>
  baseSize: ComputedRef<number>
  size: ComputedRef<AssistantSize>
  position: Ref<AssistantPosition>
  homePosition: Ref<AssistantPosition>
  edgeTab: Ref<boolean>
  dragging: Ref<boolean>
  settling: Ref<boolean>
  pressed: Ref<boolean>
  hovering: Ref<boolean>
  hoverPatrolHold: Ref<boolean>
  waking: Ref<boolean>
  activityMode: Ref<XiaoXiPetActivityMode>
  menuOpen: Ref<boolean>
  alarmDialogOpen: Ref<boolean>
  alwaysOnTop: Ref<boolean>
  canvasMotion: { enabled: boolean; patrolX?: number; align: (x: number, y: number) => void }
  base: MascotPetApi
  options: {
    onInteract?: () => void
    onDock?: () => void
    onHide?: () => void
    onRestored?: () => void
    /** 显式开启散步后通知外层收起首屏问候气泡，避免问候暂留把散步再压住几秒。 */
    onPatrolEnabled?: () => void
  }
  isDisposed: () => boolean
  getFabEl: () => HTMLElement | null
  petTrackLeft: () => number
  getPointer: () => PetPlacementPointerHooks | null
  wakeFromRestMode: () => void
  clearCues: () => void
  suggestWardrobeOutfit: (context: string, options?: { silent?: boolean }) => unknown
  setActivityMode: (mode: string | null, options?: { silent?: boolean }) => void
  say: (kind: PetBubbleKind, text: string, duration: number) => void
  dismissBubble: () => void
  resetHoverCooldown: () => void
  resolveBehaviorClick: () => void
  closeMenu: () => void
  closeAlarmDialog: () => void
  clampMenuPosition: () => void
}

export interface PetPlacementApi {
  patrolStyleActive: ComputedRef<boolean>
  visualPosition: ComputedRef<AssistantPosition>
  visualSize: ComputedRef<AssistantSize>
  fabDocked: ComputedRef<boolean>
  /** 当前巡逻是否处于默认底部停靠栏（拖到页面其他高度悬浮巡逻时为 false）。 */
  patrolDockedAtBottom: ComputedRef<boolean>
  fabStyle: ComputedRef<Record<string, string>>
  fabClassNames: ComputedRef<Record<string, boolean>>
  petTrackLeft: () => number
  activeBounds: () => AssistantSize
  restoreHomeStaging: () => void
  setLastEdgeY: (y: number | null) => void
  clampPositionToViewport: () => void
  setScale: (next: AssistantPetScale) => void
  togglePatrolMode: () => void
  /** 点击巡逻中小人：仅退出本次页面会话的散步，不覆盖持久化偏好，刷新后仍可自动散步。 */
  exitPatrolForSession: () => void
  collapseToEdge: () => void
  returnFromEdge: () => void
  dockToCorner: () => Promise<void>
  hidePet: () => void
  restorePet: () => void
  handleWindowResize: () => void
  dispose: () => void
}

export function createPetPlacement(ctx: PetPlacementContext): PetPlacementApi {
  const {
    viewport, scale, baseSize, size, position, homePosition, edgeTab, dragging, settling, pressed, hovering,
    waking, activityMode, menuOpen, alwaysOnTop, canvasMotion, base, options,
  } = ctx

  /** 非巡逻模式下用户给小析选定的原始站位；贴边箭头/打开面板都不能覆盖它。 */
  /** 侧边箭头最近一次停留的高度；独立于小析本体站位记忆。 */
  let lastEdgeY: number | null = null
  let lastXSaveTimer: number | undefined
  let mainObserver: ResizeObserver | null = null
  /** 退出散步时暂存的实时左缘：patrolMode watcher 落位时优先使用，避免读回尚未 commit 的 base.x。 */
  let pendingPatrolExitX: number | null = null

  function setLastEdgeY(y: number | null): void {
    lastEdgeY = y
  }

  function activeBounds(): AssistantSize {
    return edgeTab.value ? { width: baseSize.value, height: EDGE_TAB.height } : size.value
  }

  const patrolAtBottom = computed(() => base.patrolAtBottom?.value ?? true)
  const patrolStyleActive = computed(
    () => base.patrolMode.value && !dragging.value && !settling.value && !edgeTab.value && !base.hidden.value,
  )
  // Canvas 逐帧 align 使用 --xiaoxi-pet-x/y；锚点/停步/拖拽落点等非逐帧位置变化时同步变量，
  // 保证 var() 模板不会沿用旧坐标，同时重渲染不产生瞬移。
  watch(
    [() => base.x.value, () => base.y.value, () => base.patrolMode.value, patrolStyleActive],
    () => {
      const fabEl = ctx.getFabEl()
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
    base.refreshBounds(ctx.petTrackLeft())
    base.setPatrolAnchor(position.value.x, position.value.y)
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

  // ---------------------------------------------------------------- 位置恢复 / 缩放 / 巡逻 / 归边 / 停靠 / 隐藏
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
      base.refreshBounds(ctx.petTrackLeft())
      base.setPatrolAnchor(patrolStyleActive.value ? base.x.value : position.value.x, base.y.value)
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
    if (menuOpen.value) void nextTick(ctx.clampMenuPosition)
  }
  function togglePatrolMode(): void {
    // 「运动休闲 / 休息模式」与散步互斥：从手动模式切回散步时先清除手动模式。
    if (activityMode.value !== null) {
      const keepPatrolling = base.patrolMode.value
      ctx.setActivityMode(null, { silent: true })
      if (keepPatrolling) {
        ctx.getPointer()?.cancelSettle()
        edgeTab.value = false
        base.refreshBounds(ctx.petTrackLeft())
        base.setPatrolAnchor(position.value.x, position.value.y)
        position.value = { x: base.x.value, y: base.y.value }
        options.onPatrolEnabled?.()
        options.onInteract?.()
        return
      }
    }
    const wasPatrolling = base.patrolMode.value
    // 巡逻中逐帧位移写入 canvasMotion.patrolX，base.x 要等 cancelFrame/commitPatrol 才落库；
    // 关闭散步必须在切换前捕获实时左缘，否则退出瞬间会跳回上一处已提交坐标。
    const livePatrolX = typeof canvasMotion.patrolX === 'number' && Number.isFinite(canvasMotion.patrolX)
      ? canvasMotion.patrolX
      : base.x.value
    const livePatrolY = base.y.value
    if (wasPatrolling) pendingPatrolExitX = livePatrolX
    base.togglePatrol()
    const nowPatrolling = base.patrolMode.value
    if (!nowPatrolling && wasPatrolling) {
      canvasMotion.patrolX = undefined
      position.value = clampAssistantPosition(
        { x: livePatrolX, y: livePatrolY },
        size.value,
        viewport.value,
        0,
      )
      homePosition.value = { ...position.value }
      lastEdgeY = null
      saveAssistantPosition(position.value)
      options.onInteract?.()
    } else if (nowPatrolling) {
      pendingPatrolExitX = null
      // 进入巡逻：先取消自由模式可能仍在进行的落体残余，再立刻吸附回停靠栏地面线并刷新巡逻锚点。
      ctx.getPointer()?.cancelSettle()
      edgeTab.value = false
      ctx.suggestWardrobeOutfit('patrol', { silent: true })
      base.refreshBounds(ctx.petTrackLeft())
      base.setPatrolAnchor(position.value.x, position.value.y)
      position.value = { x: base.x.value, y: base.y.value }
      options.onPatrolEnabled?.()
      options.onInteract?.()
    } else {
      options.onInteract?.()
    }
    if (base.reducedMotion.value && base.patrolPreference.value === true) {
      ctx.say('info', '已开启桌面散步（遵循减少动态效果，使用简化步态）', 3000)
    }
  }
  /**
   * 点击巡逻中的小人：原地退出散步但保留持久化 patrolPreference。
   * 这样一次点击不会把用户偏好永久写成 off，刷新页面后仍按原偏好恢复散步；
   * 当前会话里右键菜单“散步模式”读取的是生效中的 patrolMode，可立即重新开启。
   */
  function exitPatrolForSession(): void {
    if (!base.patrolMode.value) return
    const livePatrolX = typeof canvasMotion.patrolX === 'number' && Number.isFinite(canvasMotion.patrolX)
      ? canvasMotion.patrolX
      : base.x.value
    const livePatrolY = base.y.value
    pendingPatrolExitX = livePatrolX
    base.dismissPatrolForSession()
    canvasMotion.patrolX = undefined
    position.value = clampAssistantPosition(
      { x: livePatrolX, y: livePatrolY },
      size.value,
      viewport.value,
      0,
    )
    homePosition.value = { ...position.value }
    lastEdgeY = null
    saveAssistantPosition(position.value)
    options.onInteract?.()
  }
  /**
   * 空闲归边：收为右侧边缘标签（侧边栏）。
   * - 巡逻中：贴右下底部安全线（底边距 = 巡逻地面偏移 8px），不再悬浮在旧停靠栏顶部；
   * - 自由站位：与桌宠脚底（地面线）对齐，保留其垂直位置/箭头拖动记忆，不改写本体站位；
   * - 同时清理悬停态与气泡，避免收起后残留 hover 气泡/悬停动画。
   */
  function collapseToEdge(): void {
    ctx.dismissBubble()
    ctx.getPointer()?.leaveHoverState()
    ctx.resetHoverCooldown()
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
    ctx.closeMenu()
    ctx.closeAlarmDialog()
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
    base.refreshBounds(ctx.petTrackLeft())
    base.touch()
    options.onDock?.()
    options.onInteract?.()
  }
  function hidePet(): void {
    const pointer = ctx.getPointer()
    pointer?.cancelSettle()
    // 隐藏=收进右侧侧边栏：复用空闲归边路径（边缘标签即恢复入口），不再切到独立恢复胶囊。
    collapseToEdge()
    base.hide()
    ctx.closeMenu()
    ctx.closeAlarmDialog()
    ctx.dismissBubble()
    pointer?.disarmDoubleClick()
    pointer?.clearHoldTimer()
    pressed.value = false
    dragging.value = false
    pointer?.cancelActiveDrag()
    options.onHide?.()
  }
  function restorePet(): void {
    ctx.getPointer()?.cancelSettle()
    base.show()
    edgeTab.value = false
    ctx.closeMenu()
    base.refreshBounds(ctx.petTrackLeft())
    if (base.patrolMode.value) {
      position.value = clampAssistantPosition(
        { x: base.x.value, y: base.y.value },
        size.value,
        viewport.value,
        0,
      )
      homePosition.value = { ...position.value }
      base.setPatrolAnchor(position.value.x, position.value.y)
    } else {
      position.value = clampAssistantPosition(homePosition.value, size.value, viewport.value, 0)
      homePosition.value = { ...position.value }
    }
    base.touch()
    options.onRestored?.()
    options.onInteract?.()
  }

  // ---------------------------------------------------------------- 位置/视口联动
  function handleWindowResize(): void {
    ctx.getPointer()?.cancelSettle()
    const keepRight = edgeTab.value || fabDocked.value
    viewport.value = {
      width: (typeof window !== 'undefined' && window.innerWidth) || 1024,
      height: (typeof window !== 'undefined' && window.innerHeight) || 768,
    }
    base.refreshBounds(ctx.petTrackLeft())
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
    if (menuOpen.value) ctx.closeMenu()
  }
  function observeMainBounds(): void {
    if (typeof ResizeObserver === 'undefined' || typeof document === 'undefined') return
    const main = document.querySelector('.main')
    if (!main) return
    mainObserver = new ResizeObserver(() => {
      base.refreshBounds(ctx.petTrackLeft())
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
        pendingPatrolExitX = null
        ctx.getPointer()?.cancelSettle()
        edgeTab.value = false
        base.refreshBounds(ctx.petTrackLeft())
        base.setPatrolAnchor(position.value.x, position.value.y)
        position.value = { x: base.x.value, y: base.y.value }
      } else if (wasOn && !base.hidden.value && !edgeTab.value) {
        const exitX = pendingPatrolExitX ?? base.x.value
        pendingPatrolExitX = null
        position.value = clampAssistantPosition(
          { x: exitX, y: base.y.value },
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
      const pointer = ctx.getPointer()
      pointer?.cancelSettle()
      // 隐藏统一保留右侧边缘标签；不再把 edgeTab 关掉露出旧恢复胶囊。
      edgeTab.value = true
      ctx.closeMenu()
      ctx.closeAlarmDialog()
      ctx.dismissBubble()
      pointer?.disarmDoubleClick()
      pointer?.cancelActiveDrag()
    }
  })

  // 最后一次安全横坐标（非贴边、非拖拽中的自由站位）节流写入 localStorage，刷新/重挂载后恢复。
  if (typeof window !== 'undefined') {
    watch(
      () => homePosition.value.x,
      () => {
        if (ctx.isDisposed() || edgeTab.value || dragging.value) return
        if (lastXSaveTimer !== undefined) {
          window.clearTimeout(lastXSaveTimer)
          lastXSaveTimer = undefined
        }
        lastXSaveTimer = window.setTimeout(() => {
          lastXSaveTimer = undefined
          if (ctx.isDisposed() || edgeTab.value || dragging.value) return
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

  if (typeof window !== 'undefined') window.addEventListener('resize', handleWindowResize)
  observeMainBounds()

  function dispose(): void {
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
    mainObserver?.disconnect()
    mainObserver = null
    if (typeof window !== 'undefined') window.removeEventListener('resize', handleWindowResize)
  }

  return {
    patrolStyleActive,
    visualPosition,
    visualSize,
    fabDocked,
    patrolDockedAtBottom: patrolAtBottom,
    fabStyle,
    fabClassNames,
    petTrackLeft: ctx.petTrackLeft,
    activeBounds,
    restoreHomeStaging,
    setLastEdgeY,
    clampPositionToViewport,
    setScale,
    togglePatrolMode,
    exitPatrolForSession,
    collapseToEdge,
    returnFromEdge,
    dockToCorner,
    hidePet,
    restorePet,
    handleWindowResize,
    dispose,
  }
}
