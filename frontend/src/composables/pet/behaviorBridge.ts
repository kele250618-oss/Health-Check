/**
 * 行为大脑桥接（PetBehaviorMachine + visibilitychange）。
 *
 * 职责边界：
 * - 拥有行为大脑状态（state / directive / action / pose）与 PetBehaviorMachine 生命周期；
 * - 计算 behaviorEligible（安静待机、页面可见、无浮层/活动模式/外部帧），控制 start/resume/pause；
 * - 承接天气/待办提醒打断 interruptReminder 与主抽屉打开时的 greet 问候；
 * - 监听 document.visibilitychange 维护 pageHidden；dispose 时停止行为机并移除监听。
 *
 * 不直接操作位置/拖拽/气泡展示：基础状态、气泡、帧播放与唤起由 useXiaoXiPet 通过回调注入；
 * 对外提供 `behaviorMachine` 轻量门面，保持原 `behaviorMachine?.interrupt({kind})` / `resolveInterrupt(kind)` 调用不变。
 */
import { computed, ref, watch, type ComputedRef, type Ref } from 'vue'
import type { MascotPetApi } from '@/composables/useMascotPet'
import {
  PET_BEHAVIOR_INTERRUPTS,
  createPetBehaviorMachine,
  petTodoReminderText,
  petWeatherReminderText,
  type PetBehaviorActionId,
  type PetBehaviorDirective,
  type PetBehaviorMachine,
  type PetBehaviorSnapshot,
  type PetBehaviorState,
} from '@/utils/petBehavior'
import type { PetBubbleKind } from '@/composables/pet/types'

export type PetReminderInterruptPayload = {
  kind: 'reminder-weather' | 'reminder-todo'
  weather?: string | null
  todoCount?: number
  message?: string | null
}

export interface PetBehaviorContext {
  isDisposed: () => boolean
  now: () => number
  base: MascotPetApi
  pageHidden: Ref<boolean>
  edgeTab: Ref<boolean>
  menuOpen: Ref<boolean>
  alarmDialogOpen: Ref<boolean>
  activityMode: Ref<unknown>
  activeCue: Ref<unknown>
  chatSubmitActive: Ref<boolean>
  framePreset: Ref<string>
  options: {
    drawerOpen?: () => boolean
    panelOpen?: () => boolean
    onInteract?: () => void
  }
  wakeFromRestMode: () => void
  playCues: (cues: Array<{ frame: string; durationMs?: number; minHoldMs?: number }>, options?: { interrupt?: boolean }) => void
  say: (kind: PetBubbleKind, text: string, duration: number) => void
}

export interface PetBehaviorBridgeApi {
  behaviorDirective: Ref<PetBehaviorDirective | null>
  behaviorState: Ref<PetBehaviorState>
  behaviorAction: Ref<PetBehaviorActionId | null>
  behaviorPose: ComputedRef<string | null>
  behaviorEligible: ComputedRef<boolean>
  behaviorForceAuto: () => PetBehaviorDirective | null
  behaviorSnapshot: () => PetBehaviorSnapshot | null
  interruptReminder: (payload: PetReminderInterruptPayload) => PetBehaviorDirective | null
  /** 兼容原 `behaviorMachine?.interrupt({kind})` / `resolveInterrupt(kind)` 的轻量门面。 */
  behaviorMachine: Pick<PetBehaviorMachine, 'interrupt' | 'resolveInterrupt' | 'stateValue' | 'forceAuto'>
  /** 在帧/睡眠 watch 注册完成后再挂行为 watch，保持与拆分前一致的 watcher 注册顺序。 */
  attach: () => void
  dispose: () => void
}

export function createPetBehaviorBridge(ctx: PetBehaviorContext): PetBehaviorBridgeApi {
  const { base, options, pageHidden, edgeTab, menuOpen, alarmDialogOpen, activityMode, activeCue, chatSubmitActive, framePreset } = ctx
  const behaviorDirective = ref<PetBehaviorDirective | null>(null)
  const behaviorState = ref<PetBehaviorState>('stopped')
  const behaviorAction = ref<PetBehaviorActionId | null>(null)
  const behaviorPose = computed<string | null>(() => behaviorDirective.value?.pose ?? null)
  let behaviorMachine: PetBehaviorMachine | null = null

  /**
   * 仅当小析处于“安静待机、页面可见、无浮层/无活动模式/无外部帧”时，行为机才运行：
   * 安静期 8–20s → 抽 1 个不重复 One-shot → 播完回归 idle；
   * 走路/思考/悬停/点击/睡眠/拖拽/弹层/后台标签页期间暂停（保留剩余时长，恢复后续跑）。
   */
  const behaviorEligible = computed(
    () =>
      !ctx.isDisposed() &&
      !pageHidden.value &&
      !base.reducedMotion.value &&
      !base.hidden.value &&
      !edgeTab.value &&
      !activeCue.value &&
      !chatSubmitActive.value &&
      !menuOpen.value &&
      !alarmDialogOpen.value &&
      activityMode.value === null &&
      // 「散步循环」预设仍属于自动巡逻，与自动模式一致保留行为大脑（仅显式固定演示预设暂停）。
      (framePreset.value === 'auto' || framePreset.value === 'walking') &&
      base.state.value === 'idle' &&
      !(options.drawerOpen?.() ?? false) &&
      !(options.panelOpen?.() ?? false),
  )
  behaviorMachine = createPetBehaviorMachine({
    now: () => ctx.now(),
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
  /** 调试 / 验收：强制立刻抽取一次自动动作（跳过安静期；暂停或打断中返回 null）。 */
  function behaviorForceAuto(): PetBehaviorDirective | null {
    return behaviorMachine?.forceAuto() ?? null
  }
  function behaviorSnapshot(): PetBehaviorSnapshot | null {
    return behaviorMachine?.snapshot() ?? null
  }
  /**
   * 天气 / 待办提醒：高优先级打断当前自动动作或安静期，播报提醒气泡并播放对应提醒帧。
   * 右键显式模式（运动休闲 / 休息模式 / 固定帧预设）优先：只轻提示气泡，不唤醒休息模式、
   * 不切帧、不启动提醒行动流，避免动作机抢占用户手动选择的模式。
   */
  function interruptReminder(payload: PetReminderInterruptPayload): PetBehaviorDirective | null {
    const machine = behaviorMachine
    if (!machine) return null
    const explicitUserMode =
      activityMode.value !== null || (framePreset.value !== 'auto' && framePreset.value !== 'walking')
    if (explicitUserMode) {
      const text =
        (typeof payload.message === 'string' ? payload.message.trim() : '') ||
        (payload.kind === 'reminder-weather'
          ? petWeatherReminderText(payload.weather ?? null)
          : petTodoReminderText(payload.todoCount ?? 0))
      if (text) {
        ctx.say('info', text, PET_BEHAVIOR_INTERRUPTS[payload.kind].bubbleDurationMs || 4200)
      }
      return null
    }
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
      ctx.say('info', directive.bubble.text, PET_BEHAVIOR_INTERRUPTS[payload.kind].bubbleDurationMs || 4200)
    }
    return directive
  }
  const onPageVisibilityChange = (): void => {
    pageHidden.value = typeof document !== 'undefined' ? document.hidden : false
  }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onPageVisibilityChange)


  /**
   * 挂载行为 watch：延迟到主 composable 的帧/睡眠 watch 之后调用，保证与拆分前相同的 watcher 注册顺序
   * （帧状态切换触发的苏醒过渡先于行为机 eligibility 评估，避免提醒唤醒时被误判为暂停）。
   */
  function attach(): void {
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
    // 主 AI 抽屉打开 → greet 打招呼（问候气泡/互动弹层不算主抽屉，不抢待机帧）。
    watch(
      () => Boolean(options.panelOpen ? options.panelOpen() : options.drawerOpen?.()),
      (open, wasOpen) => {
        if (open && !wasOpen) {
          ctx.wakeFromRestMode()
          ctx.playCues([{ frame: 'greet_talk', durationMs: 950, minHoldMs: 650 }], { interrupt: true })
        }
      },
    )
  }

  const facade: Pick<PetBehaviorMachine, 'interrupt' | 'resolveInterrupt' | 'stateValue' | 'forceAuto'> = {
    interrupt: (payload) => behaviorMachine?.interrupt(payload) ?? null,
    resolveInterrupt: (kind) => behaviorMachine?.resolveInterrupt(kind) ?? false,
    get stateValue() {
      return behaviorMachine?.stateValue ?? 'stopped'
    },
    forceAuto: () => behaviorForceAuto(),
  }

  return {
    behaviorDirective,
    behaviorState,
    behaviorAction,
    behaviorPose,
    behaviorEligible,
    behaviorForceAuto,
    behaviorSnapshot,
    interruptReminder,
    behaviorMachine: facade,
    attach,
    dispose: () => {
      behaviorMachine?.stop()
      behaviorMachine = null
      behaviorState.value = 'stopped'
      behaviorDirective.value = null
      behaviorAction.value = null
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onPageVisibilityChange)
    },
  }
}
