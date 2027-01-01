<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import type { XiaoXiPetApi } from '@/composables/useXiaoXiPet'
import { PET_DEBUG_STORAGE_KEY, resolvePetDebugEnabled } from '@/pet/debugFlag'
import PetCanvasRenderer from './PetCanvasRenderer.vue'
import XiaoXiRigCanvas from './XiaoXiRigCanvas.vue'
import type { PetDebugSnapshot, PetEngineEvent } from '@/pet/engine'
import type { PetStateId } from '@/pet/PetAnimationFSM'
import { PET_ANIMATION_STATES } from '@/pet/animationConfig'
import { PetStateSync, type PetInteractionType, type PetStateSyncStatus } from '@/pet/petStateSync'
import { petStateTransport } from '@/pet/petStateApi'

/**
 * 小析「拟真交互动画系统」Canvas 接入层。
 *
 * 职责边界：
 * - PetCanvasRenderer（v5 时间线、状态机与离屏绘制）接管主视觉、动作链、下落物理与场景道具；
 * - 既有透明 FAB 命中层继续承接点击/右键/拖拽指针捕获、菜单/气泡/闹钟/缩放/隐藏等既有能力；
 * - 本组件只做生命周期桥接、调试面板（5Hz 轮询，不逐帧写响应式）、低频持久化同步；
 * - 浏览器无 Canvas 2D（如 jsdom / 旧浏览器）时自动不启用 Canvas，既有 DOM 精灵层保持可见（666 项旧测试与旧 E2E 兼容）。
 */

const props = withDefaults(
  defineProps<{
    pet: XiaoXiPetApi
    drawerOpen: boolean
    /** 测试/调试强制开关；缺省按 DEV + ?xiaoxiPetDebug=1 / localStorage / 全局变量判定。 */
    debug?: boolean
  }>(),
  { debug: undefined },
)
const emit = defineEmits<{
  (e: 'ready', supported: boolean): void
  /** Canvas 图集首帧已绘制完成，外层可安全隐藏 DOM 精灵兜底层。 */
  (e: 'visual-ready', supported: boolean): void
}>()

const isDev = Boolean(import.meta.env.DEV)
const engineRef = ref<InstanceType<typeof PetCanvasRenderer> | null>(null)
const supported = ref(false)
const debugVisible = ref<boolean>(
  isDev && (props.debug ?? resolvePetDebugEnabled({ dev: true })),
)

interface DebugStats extends Omit<PetDebugSnapshot, 'state'> {
  walkPhase?: number
  turnFrame?: string | null
  state: PetStateId
  intimacy: number
  syncStatus: PetStateSyncStatus
  syncErrors: number
  lastInteraction: string
  autoNote: string
  /** 自主行为七态调试（来自 useMascotPet 单一事实源，而非旧引擎快照）。 */
  autonomyState?: string
  autonomyAction?: string
  autonomyFrame?: string
  autonomyIdleRemaining?: number
  autonomyWalkRemaining?: number
  autonomyTurnRemaining?: number
}

function emptyStats(): DebugStats {
  return {
    supported: false,
    running: false,
    atlasReady: false,
    dpr: 1,
    canvasWidth: 0,
    canvasHeight: 0,
    fps: 0,
    state: 'idle',
    stateLabel: PET_ANIMATION_STATES.idle.label,
    pose: 'idle',
    elapsedMs: 0,
    progress: 0,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    facing: 'right',
    scale: 1,
    groundY: 0,
    blanket: { x: 0, y: 0, visible: true, mode: 'ground', coverProgress: 0, alpha: 1 },
    sleeping: false,
    pendingGrab: false,
    chain: null,
    externalDragging: false,
    restored: false,
    reducedMotion: false,
    hidden: false,
    debug: false,
    patrolAtlasReady: false,
    patrolState: 'idle',
    patrolFrame: 'idle',
    patrolDrawPose: 'idle',
    patrolMirror: false,
    patrolBounds: { minX: 0, maxX: 0, trackWidth: 0, sidebarRight: 0 },
    patrolMinX: 0,
    patrolMaxX: 0,
    patrolTrackWidth: 0,
    patrolDistToLeft: 0,
    patrolDistToRight: 0,
    patrolTargetX: null,
    patrolStep: 0,
    patrolTurnKind: null,
    patrolTurnRemainingMs: 0,
    patrolIdleRemainingMs: 0,
    intimacy: 0,
    syncStatus: 'idle',
    syncErrors: 0,
    lastInteraction: '—',
    autoNote: '',
    autonomyState: 'IDLE',
    autonomyAction: 'idle',
    autonomyFrame: 'idle_1',
    autonomyIdleRemaining: 0,
    autonomyWalkRemaining: 0,
    autonomyTurnRemaining: 0,
  }
}
const stats = reactive<DebugStats>(emptyStats())

let engine: InstanceType<typeof PetCanvasRenderer> | null = null
let sync: PetStateSync | null = null
let debugTimer: number | undefined

let syncErrors = 0
let lastInteraction = '—'
let mounted = false

// ---------------------------------------------------------------- 低频同步（仅关键节点；失败静默降级）

function ensureSync(): PetStateSync {
  if (sync) return sync
  sync = new PetStateSync({
    transport: petStateTransport,
    getSnapshot: () => {
      if (!engine) throw new Error('桌宠已卸载')
      return engine.getSyncPayload()
    },
    debounceMs: 700,
    onStatus: () => {
      refreshStats()
    },
    onInteraction: (view) => {
      lastInteraction = `${view.type}${view.duplicate ? '(重放)' : ''} +${view.intimacyDelta}`
      refreshStats()
    },
    onError: () => {
      syncErrors += 1
      refreshStats()
    },
  })
  return sync
}

function recordInteraction(type: PetInteractionType, payload?: Record<string, unknown>): void {
  const client = ensureSync()
  client.recordInteraction(type, payload)
}

function onEngineEvent(event: Pick<PetEngineEvent, "type" | "payload">): void {
  if (!mounted || !supported.value) return
  const client = ensureSync()
  switch (event.type) {
    case 'sleepComplete':
      recordInteraction('sleep_with_blanket', event.payload)
      break
    case 'wakeComplete':
      recordInteraction('wake_up', { x: event.payload?.x, y: event.payload?.y })
      break
    case 'dragEnd':
      recordInteraction('drag_drop', event.payload)
      break
    case 'fallRecovered':
      recordInteraction('fall_recover', { x: event.payload?.x, y: event.payload?.y })
      break
    case 'reset':
      recordInteraction('reset_position', {})
      break
    case 'dragStart':
    case 'debugFall':
      client.scheduleStateSync()
      break
    default:
      break
  }
  refreshStats()
}

// ---------------------------------------------------------------- 调试面板（5Hz 轮询，不进入渲染循环）

function refreshStats(): void {
  if (!debugVisible.value) return
  // 后台标签页暂停调试轮询（可见时由 visibilitychange 重新刷新；不进入渲染循环）。
  if (typeof document !== 'undefined' && document.hidden) return
  if (!engine) {
    Object.assign(stats, { supported: supported.value, debug: debugVisible.value })
    return
  }
  const snapshot = engine.getSnapshot()
  Object.assign(stats, snapshot, {
    intimacy: sync?.intimacy ?? stats.intimacy,
    syncStatus: sync?.status ?? 'idle',
    syncErrors,
    lastInteraction,
    autoNote: snapshot.restored ? '已从后端恢复被子/睡眠' : '',
    autonomyState: props.pet.autonomyState?.value ?? 'IDLE',
    autonomyAction: props.pet.autonomyAction?.value ?? 'idle',
    autonomyFrame: props.pet.autonomyFrameKey?.value ?? 'idle_1',
    autonomyIdleRemaining: props.pet.patrolIdleRemainingMs?.value ?? 0,
    autonomyWalkRemaining: props.pet.autonomyWalkRemainingMs?.value ?? 0,
    autonomyTurnRemaining: props.pet.patrolTurnRemainingMs?.value ?? 0,
  })
}

function startDebugTimer(): void {
  stopDebugTimer()
  refreshStats()
  if (typeof window === 'undefined') return
  debugTimer = window.setInterval(refreshStats, 150)
}

function stopDebugTimer(): void {
  if (debugTimer !== undefined) {
    window.clearInterval(debugTimer)
    debugTimer = undefined
  }
}

function exposeDebugGlobal(): void {
  if (!isDev || typeof window === 'undefined' || !debugVisible.value || !engine) return
  ;(window as unknown as { __xiaoxiPetLiving?: unknown }).__xiaoxiPetLiving = {
    // getter：调试全局可能在 sync/engine 晚于此处创建或切换时被读取，避免把 null 快照进对象。
    get engine() {
      return engine
    },
    get sync() {
      return sync
    },
    get minX() { return props.pet.patrolBounds.value.minX },
    get maxX() { return props.pet.patrolBounds.value.maxX },
    get distToLeft() { return engine?.getSnapshot().distToLeft },
    get distToRight() { return engine?.getSnapshot().distToRight },
    get targetX() { return props.pet.patrolTargetX.value },
    get walkPhase() { return props.pet.walkPhase.value },
    get turnFrame() { return props.pet.turnPause.value ? props.pet.walkFrameKey.value : null },
    get autonomy() { return props.pet.getAutonomySnapshot() },
    triggerSleep: debugSleep,
    triggerWake: debugWake,
    triggerFall: debugFall,
    resetPosition: debugReset,
  }
}

function removeDebugGlobal(): void {
  if (typeof window === 'undefined') return
  try {
    delete (window as unknown as { __xiaoxiPetLiving?: unknown }).__xiaoxiPetLiving
  } catch {
    ;(window as unknown as { __xiaoxiPetLiving?: unknown }).__xiaoxiPetLiving = undefined
  }
}

function toggleDebug(): void {
  debugVisible.value = !debugVisible.value
  try {
    if (debugVisible.value) window.localStorage.setItem(PET_DEBUG_STORAGE_KEY, '1')
    else window.localStorage.removeItem(PET_DEBUG_STORAGE_KEY)
  } catch {
    // 存储受限时仅本次会话生效
  }
  if (debugVisible.value) {
    startDebugTimer()
    exposeDebugGlobal()
  } else {
    stopDebugTimer()
    removeDebugGlobal()
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (!isDev) return
  if (event.altKey && event.shiftKey && event.code === 'KeyP') {
    event.preventDefault()
    toggleDebug()
  }
}

// ---------------------------------------------------------------- 调试触发动作（与菜单/透明命中层共享引擎）

function debugSleep(): void {
  if (!engine || !supported.value) return
  if (props.pet.activityMode.value === 'rest') {
    // 菜单休息模式已触发链路；这里仅确保处于睡眠链路
    if (!engine.isBusy) engine.startSleepChain()
  } else {
    // 复用既有休息模式：暂停巡逻/停步 + 既有 zzZ 气泡 + 持久化；watcher 启动引擎睡眠链路。
    props.pet.setActivityMode('rest')
    if (!engine.isBusy && engine.startSleepChain()) sync?.scheduleStateSync()
  }
  refreshStats()
}

function debugWake(): void {
  if (!engine || !supported.value) return
  if (props.pet.activityMode.value === 'rest') {
    props.pet.setActivityMode(null)
  } else {
    engine.wakeUp()
  }
  refreshStats()
}

function debugFall(): void {
  if (!engine || !supported.value) return
  if (props.pet.activityMode.value === 'rest') {
    // 先退出休息偏好（避免 watcher 立刻唤醒），再强制进入跌落链路
    props.pet.setActivityMode(null, { silent: true })
  }
  if (engine.triggerFall()) sync?.scheduleStateSync()
  refreshStats()
}

function debugReset(): void {
  if (!engine || !supported.value) return
  if (props.pet.activityMode.value === 'rest') props.pet.setActivityMode(null, { silent: true })
  engine.resetPosition()
  void props.pet.dockToCorner().catch(() => undefined)
  refreshStats()
}

function debugAction(actionId: 'neutral_wave' | 'happy' | 'angry_pout' | 'sad'): void {
  const ok = props.pet.playAction?.(actionId) ?? false
  stats.autoNote = ok
    ? `行动流 ${actionId} 播放中`
    : `行动流 ${actionId} 已拒绝（${props.pet.actionRejectReason?.value ?? 'locked'}）`
  refreshStats()
}

// ---------------------------------------------------------------- 既有行为桥接（仅状态级 watch，不逐帧）

watch(
  () => props.pet.activityMode.value,
  (mode, previous) => {
    if (!engine || !supported.value) return
    if (mode === 'rest') {
      if (engine.startSleepChain()) sync?.scheduleStateSync()
    } else if (previous === 'rest') {
      engine.wakeUp()
    }
    refreshStats()
  },
)
watch(
  () => [props.pet.hidden.value, props.pet.edgeTab.value, props.drawerOpen, props.pet.scale.value],
  () => {
    refreshStats()
  },
)

// ---------------------------------------------------------------- 生命周期

let sessionInitialized = false

function initEngineSession(): void {
  if (!mounted || sessionInitialized || !supported.value || !engine) return
  sessionInitialized = true
  const client = ensureSync()
  if (debugVisible.value) {
    startDebugTimer()
    exposeDebugGlobal()
  }
  // 本地休息偏好无需等待网络，迟到的快照不能覆盖新的操作。
  if (props.pet.activityMode.value === 'rest') engine.startSleepChain()
  void client.init().then(view => {
    if (mounted && view) engine?.restoreSnapshot(view)
    refreshStats()
  })
}

function onReady(ok: boolean) {
  supported.value = ok
  emit('ready', ok)
  // 兼容同步 ready 的旧路径；异步就绪时在 onMounted 后由 initEngineSession 兜底初始化。
  if (ok) initEngineSession()
  refreshStats()
}

function onVisualReady(ok: boolean) {
  emit('visual-ready', ok)
}

onMounted(() => {
  mounted = true
  engine = engineRef.value
  if (isDev) window.addEventListener('keydown', onKeydown)
  if (supported.value) initEngineSession()
})

onBeforeUnmount(() => {
  mounted = false
  sessionInitialized = false
  stopDebugTimer()
  if (typeof window !== 'undefined') window.removeEventListener('keydown', onKeydown)
  removeDebugGlobal()
  try {
    sync?.dispose()
  } catch {
    // ignore
  }
  sync = null
  engine = null
})

const syncBadge = computed(() => {
  if (stats.syncStatus === 'online') return '在线 · 已同步'
  if (stats.syncStatus === 'offline') return '离线 · 本地降级'
  return '初始化中'
})
const blanketSummary = computed(() => {
  const b = stats.blanket
  return `${b.mode}${b.visible ? '' : '（隐藏）'} · ${Math.round(b.x)},${Math.round(b.y)} · 盖 ${Math.round(b.coverProgress * 100)}%`
})
const patrolSummary = computed(() => {
  const state = stats.patrolState ?? 'idle'
  const frame = stats.patrolFrame || 'idle'
  const drawn = stats.patrolDrawPose || 'idle'
  return `${state} · ${frame} → ${drawn}${stats.patrolMirror ? '（镜像）' : ''}`
})
const patrolTrackSummary = computed(() => {
  const round = (v: number | undefined) => Math.round(Number(v) || 0)
  return `轨道 [${round(stats.patrolMinX)}, ${round(stats.patrolMaxX)}] · 宽 ${round(stats.patrolTrackWidth)} · 左剩 ${round(stats.patrolDistToLeft)} / 右剩 ${round(stats.patrolDistToRight)}`
})
const patrolPlanSummary = computed(() => {
  const round = (v: number | undefined) => Math.round(Number(v) || 0)
  const target = stats.patrolTargetX == null ? '—' : String(round(stats.patrolTargetX))
  const turn = stats.patrolTurnKind
    ? `${stats.patrolTurnKind} ${round(stats.patrolTurnRemainingMs)}ms`
    : `—`
  const atlas = stats.patrolAtlasReady ? '就绪' : '回退'
  return `目标 ${target} · 步距 ${round(stats.patrolStep)} · 转身 ${turn} · 驻留 ${round(stats.patrolIdleRemainingMs)}ms · 图集 ${atlas}`
})
</script>

<template>
  <div class="xiaoxi-living" :class="{ 'is-debug': debugVisible }" data-testid="xiaoxi-pet-living">
    <PetCanvasRenderer ref="engineRef" class="xiaoxi-legacy-hidden" :pet="pet" :drawer-open="drawerOpen" :debug="debugVisible"
      :render-visual="false" @ready="onReady" @visual-ready="onVisualReady" @action="onEngineEvent" />
    <XiaoXiRigCanvas :pet="pet" :drawer-open="drawerOpen" />
    <section
      v-if="debugVisible"
      class="xiaoxi-pet-debug"
      data-testid="xiaoxi-pet-debug-panel"
      aria-label="小析拟真动画调试台"
    >
      <header class="xiaoxi-pet-debug__head">
        <span class="xiaoxi-pet-debug__dot" :class="{ 'is-on': stats.running }" aria-hidden="true" />
        <strong>小析 · 拟真动画调试台</strong>
        <span class="xiaoxi-pet-debug__hint">Alt+Shift+P</span>
      </header>
      <div class="xiaoxi-pet-debug__grid">
        <div class="xiaoxi-pet-debug__cell">
          <label>FPS</label>
          <b data-testid="pet-debug-fps" :data-fps="stats.fps">{{ stats.fps > 0 ? stats.fps.toFixed(1) : '—' }}</b>
        </div>
        <div class="xiaoxi-pet-debug__cell">
          <label>当前状态</label>
          <b data-testid="pet-debug-state" :data-state="stats.state">{{ stats.stateLabel }}</b>
          <small>{{ stats.state }} · {{ stats.pose }} · {{ Math.round(stats.progress * 100) }}%</small>
        </div>
        <div class="xiaoxi-pet-debug__cell xiaoxi-pet-debug__cell--wide">
          <label>坐标 / 速度</label>
          <b data-testid="pet-debug-coords" :data-x="stats.x" :data-y="stats.y" :data-ground="stats.groundY">
            x {{ stats.x }} · y {{ stats.y }} <small>（地面 {{ stats.groundY }}）</small>
          </b>
          <small data-testid="pet-debug-velocity" :data-vx="stats.vx" :data-vy="stats.vy">
            vx {{ stats.vx }} px/s · vy {{ stats.vy }} px/s · 朝向 {{ stats.facing }}
          </small>
        </div>
        <div class="xiaoxi-pet-debug__cell xiaoxi-pet-debug__cell--wide">
          <label>散步巡逻</label>
          <b
            data-testid="pet-debug-patrol"
            :data-patrol-state="stats.patrolState"
            :data-walk-phase="stats.walkPhase"
            :data-turn-frame="stats.turnFrame ?? ''"
            :data-patrol-frame="stats.patrolFrame"
            :data-patrol-draw="stats.patrolDrawPose"
            :data-patrol-atlas="stats.patrolAtlasReady ? 'true' : 'false'"
          >{{ patrolSummary }} · 相位 {{ (stats.walkPhase ?? 0).toFixed(2) }}</b>
          <small
            data-testid="pet-debug-patrol-bounds"
            :data-min-x="stats.patrolMinX"
            :data-max-x="stats.patrolMaxX"
            :data-track-width="stats.patrolTrackWidth"
            :data-dist-left="stats.patrolDistToLeft"
            :data-dist-right="stats.patrolDistToRight"
          >{{ patrolTrackSummary }}</small>
          <small
            data-testid="pet-debug-patrol-plan"
            :data-target-x="stats.patrolTargetX ?? ''"
            :data-step="stats.patrolStep"
            :data-turn-kind="stats.patrolTurnKind ?? ''"
            :data-turn-remaining="stats.patrolTurnRemainingMs"
            :data-idle-remaining="stats.patrolIdleRemainingMs"
          >{{ patrolPlanSummary }}</small>
          <small
            data-testid="pet-debug-autonomy"
            :data-autonomy-state="stats.autonomyState"
            :data-autonomy-action="stats.autonomyAction"
            :data-autonomy-frame="stats.autonomyFrame"
            :data-idle-remaining="stats.autonomyIdleRemaining"
            :data-walk-remaining="stats.autonomyWalkRemaining"
            :data-turn-remaining="stats.autonomyTurnRemaining"
          >自主 {{ stats.autonomyState }} · {{ stats.autonomyAction }} · {{ stats.autonomyFrame }} · 待机 {{ Math.round(stats.autonomyIdleRemaining ?? 0) }}ms / 散步 {{ Math.round(stats.autonomyWalkRemaining ?? 0) }}ms / 转身 {{ Math.round(stats.autonomyTurnRemaining ?? 0) }}ms</small>
        </div>
        <div class="xiaoxi-pet-debug__cell xiaoxi-pet-debug__cell--wide">
          <label>被子场景</label>
          <b data-testid="pet-debug-blanket">{{ blanketSummary }}</b>
          <small>拖拽/排队：{{ stats.externalDragging ? '拖拽中' : stats.pendingGrab ? '再次抓取排队中' : '空闲' }}</small>
        </div>
        <div class="xiaoxi-pet-debug__cell">
          <label>渲染</label>
          <b data-testid="pet-debug-render">DPR {{ stats.dpr }} · {{ stats.canvasWidth }}×{{ stats.canvasHeight }}</b>
          <small>Atlas {{ stats.atlasReady ? '已缓存' : '加载中/降级' }}</small>
        </div>
        <div class="xiaoxi-pet-debug__cell">
          <label>持久化</label>
          <b data-testid="pet-debug-sync" :data-status="stats.syncStatus">{{ syncBadge }}</b>
          <small>亲密度 {{ stats.intimacy }} · 最近：{{ stats.lastInteraction }}</small>
        </div>
      </div>
      <div class="xiaoxi-pet-debug__actions">
        <button type="button" data-debug-action="sleep" data-testid="pet-debug-sleep" @click="debugSleep">盖被子睡觉</button>
        <button type="button" data-debug-action="wake" data-testid="pet-debug-wake" @click="debugWake">唤醒</button>
        <button type="button" data-debug-action="fall" data-testid="pet-debug-fall" @click="debugFall">触发跌落</button>
        <button type="button" data-debug-action="reset" data-testid="pet-debug-reset" @click="debugReset">重置位置</button>
        <button type="button" data-debug-action="neutral_wave" data-testid="pet-debug-action-neutral-wave" @click="debugAction('neutral_wave')">轻柔招呼</button>
        <button type="button" data-debug-action="happy" data-testid="pet-debug-action-happy" @click="debugAction('happy')">开心喜乐</button>
        <button type="button" data-debug-action="angry_pout" data-testid="pet-debug-action-angry-pout" @click="debugAction('angry_pout')">认真提醒</button>
        <button type="button" data-debug-action="sad" data-testid="pet-debug-action-sad" @click="debugAction('sad')">低落难过</button>
      </div>
      <p v-if="!stats.supported" class="xiaoxi-pet-debug__warn">当前环境不支持 Canvas 2D，已回退既有 DOM 精灵层。</p>
      <p v-else-if="stats.autoNote" class="xiaoxi-pet-debug__note">{{ stats.autoNote }}</p>
    </section>
  </div>
</template>

<style scoped>
.xiaoxi-living {
  position: fixed;
  inset: 0;
  z-index: 1;
  pointer-events: none;
}

.xiaoxi-living__canvas {
  display: block;
  width: 100vw;
  height: 100vh;
  pointer-events: none;
}

.xiaoxi-pet-debug {
  position: fixed;
  right: 14px;
  top: 88px;
  z-index: 60;
  width: min(330px, calc(100vw - 28px));
  padding: 10px 12px 11px;
  box-sizing: border-box;
  border: 1px solid rgba(122, 209, 184, 0.35);
  border-radius: 12px;
  background: rgba(17, 38, 34, 0.97);
  box-shadow: 0 10px 28px rgba(7, 24, 20, 0.32);
  color: #e8f5ef;
  font-size: 11px;
  line-height: 1.45;
  pointer-events: auto;
  /* 调试台覆盖在逐帧重绘的全屏透明画布之上：不使用 backdrop-filter，避免每帧重算模糊导致查看四套穿搭时掉帧。 */
}

.xiaoxi-pet-debug__head {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 8px;
  font-size: 12px;
}

.xiaoxi-pet-debug__head strong {
  flex: 1;
  min-width: 0;
  font-weight: 650;
  letter-spacing: 0.01em;
}

.xiaoxi-pet-debug__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #d98a55;
  box-shadow: 0 0 0 3px rgba(217, 138, 85, 0.18);
}

.xiaoxi-pet-debug__dot.is-on {
  background: #67d7a9;
  box-shadow: 0 0 0 3px rgba(103, 215, 169, 0.18);
}

.xiaoxi-pet-debug__hint {
  color: rgba(232, 245, 239, 0.45);
  font-size: 10px;
}

.xiaoxi-pet-debug__grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px 8px;
}

.xiaoxi-pet-debug__cell {
  min-width: 0;
  padding: 5px 7px;
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.055);
}

.xiaoxi-pet-debug__cell--wide {
  grid-column: span 2;
}

.xiaoxi-pet-debug__cell label {
  display: block;
  color: rgba(232, 245, 239, 0.52);
  font-size: 10px;
  letter-spacing: 0.04em;
}

.xiaoxi-pet-debug__cell b {
  display: block;
  overflow: hidden;
  color: #f4fffa;
  font-size: 12px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.xiaoxi-pet-debug__cell small {
  display: block;
  overflow: hidden;
  color: rgba(232, 245, 239, 0.62);
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.xiaoxi-pet-debug__actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  margin-top: 9px;
}

.xiaoxi-pet-debug__actions button {
  min-height: 30px;
  padding: 5px 8px;
  border: 1px solid rgba(122, 209, 184, 0.34);
  border-radius: 8px;
  background: rgba(122, 209, 184, 0.14);
  color: #eafff7;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition:
    background-color 140ms ease,
    border-color 140ms ease;
}

.xiaoxi-pet-debug__actions button:hover,
.xiaoxi-pet-debug__actions button:focus-visible {
  border-color: rgba(122, 209, 184, 0.8);
  background: rgba(122, 209, 184, 0.28);
  outline: none;
}

.xiaoxi-pet-debug__actions button[data-debug-action='fall'] {
  border-color: rgba(240, 168, 108, 0.5);
  background: rgba(240, 168, 108, 0.14);
}

.xiaoxi-pet-debug__warn,
.xiaoxi-pet-debug__note {
  margin: 7px 0 0;
  color: rgba(255, 214, 170, 0.9);
  font-size: 10px;
}

@media (max-width: 640px) {
  .xiaoxi-pet-debug {
    right: 8px;
    top: 72px;
    width: min(300px, calc(100vw - 16px));
  }
}
</style>

<style scoped>
.xiaoxi-legacy-hidden {
  opacity: 0 !important;
}
</style>
