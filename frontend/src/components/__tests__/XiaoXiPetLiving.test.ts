import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import XiaoXiPetLiving from '@/components/XiaoXiPetLiving.vue'
import { PetStateSync } from '@/pet/petStateSync'
import type { XiaoXiPetApi } from '@/composables/useXiaoXiPet'

const transportMock = vi.hoisted(() => {
  const view = {
    x: 1200,
    y: 708,
    state: 'idle',
    facing: 'right' as const,
    sleeping: false,
    scale: 1,
    blanket: { x: 1100, y: 708, unlocked: true, visible: false },
    intimacy: 12,
    persisted: true,
    updatedAt: '2026-12-30T19:00:00',
    recentInteractions: [],
    interactionCount: 0,
  }
  return {
    view,
    getState: vi.fn(async () => view),
    postState: vi.fn(async () => view),
    postInteraction: vi.fn(async () => ({
      id: 1,
      type: 'wake_up',
      idempotencyKey: 'pet:wake_up:1:abcdefgh',
      intimacyDelta: 2,
      intimacyTotal: 14,
      duplicate: false,
      payload: {},
      createdAt: '2026-12-30T19:00:00',
    })),
  }
})

vi.mock('@/pet/petStateApi', () => ({
  petStateTransport: {
    getState: transportMock.getState,
    postState: transportMock.postState,
    postInteraction: transportMock.postInteraction,
  },
}))

vi.mock('@/components/PetCanvasRenderer.vue', async () => {
  const { defineComponent, h, onMounted } = await import('vue')
  const snapshot = {
    supported: true,
    running: true,
    atlasReady: true,
    dpr: 1,
    canvasWidth: 1280,
    canvasHeight: 720,
    fps: 60,
    state: 'idle',
    stateLabel: '待机',
    pose: 'idle',
    elapsedMs: 120,
    progress: 0,
    x: 1200,
    y: 708,
    vx: 0,
    vy: 0,
    facing: 'right',
    scale: 1,
    groundY: 708,
    blanket: { x: 1100, y: 708, visible: false, mode: 'ground', coverProgress: 0, alpha: 1 },
    sleeping: false,
    pendingGrab: false,
    chain: 'ambient',
    externalDragging: false,
    restored: false,
    reducedMotion: false,
    hidden: false,
    debug: true,
  }
  return {
    default: defineComponent({
      name: 'PetCanvasRendererStub',
      emits: ['ready', 'action'],
      setup(_props, { emit, expose }) {
        onMounted(() => emit('ready', true))
        expose({
          getSnapshot: () => ({ ...snapshot }),
          getSyncPayload: () => ({
            x: 1200,
            y: 708,
            state: 'idle',
            facing: 'right',
            sleeping: false,
            scale: 1,
            blanket: { x: 1100, y: 708, unlocked: true, visible: false },
            viewportWidth: 1280,
            viewportHeight: 720,
          }),
          startSleepChain: () => true,
          wakeUp: () => true,
          triggerFall: () => true,
          resetPosition: () => undefined,
          restoreSnapshot: () => undefined,
          grabFromExternal: () => undefined,
          releaseFromExternal: () => undefined,
          isBusy: false,
        })
        return () => h('div', { 'data-testid': 'pet-canvas-stub' })
      },
    }),
  }
})

function makeLivingPet() {
  return {
    activityMode: ref<string | null>(null),
    hidden: ref(false),
    edgeTab: ref(false),
    scale: ref(1),
    // XiaoXiRigCanvas 顶层 watch(framePreset)：mock 必须提供该 ref，否则挂载即抛错。
    framePreset: ref<'auto' | 'calm' | 'walking' | 'wave' | 'focus' | 'cheer' | 'sport_relax' | 'rest'>('auto'),
    setActivityMode: vi.fn(),
    dockToCorner: vi.fn(async () => undefined),
  }
}

describe('XiaoXiPetLiving 调试全局', () => {
  beforeEach(() => {
    transportMock.getState.mockClear()
    transportMock.postState.mockClear()
    transportMock.postInteraction.mockClear()
    delete (window as unknown as { __xiaoxiPetLiving?: unknown }).__xiaoxiPetLiving
  })

  afterEach(() => {
    delete (window as unknown as { __xiaoxiPetLiving?: unknown }).__xiaoxiPetLiving
  })

  it('exposeDebugGlobal 以 getter 暴露 engine/sync（非 null 快照），卸载后移除且 sync 已释放', async () => {
    const pet = makeLivingPet()
    const wrapper = mount(XiaoXiPetLiving, {
      props: { pet: pet as unknown as XiaoXiPetApi, drawerOpen: false, debug: true },
    })
    await flushPromises()
    const global = (window as unknown as { __xiaoxiPetLiving?: Record<string, unknown> }).__xiaoxiPetLiving
    expect(global).toBeTruthy()
    if (!global) throw new Error('调试全局未暴露')
    // 关键回归：sync/engine 必须是 getter（暴露之后创建/替换也不会把 null 固化进对象）
    const syncDescriptor = Object.getOwnPropertyDescriptor(global, 'sync')
    const engineDescriptor = Object.getOwnPropertyDescriptor(global, 'engine')
    expect(typeof syncDescriptor?.get).toBe('function')
    expect(syncDescriptor?.value).toBeUndefined()
    expect(typeof engineDescriptor?.get).toBe('function')
    expect(global.sync).toBeInstanceOf(PetStateSync)
    expect(global.engine).toBeTruthy()
    expect((global.sync as PetStateSync).status).toBe('online')
    expect(typeof global.triggerSleep).toBe('function')
    expect(typeof global.triggerWake).toBe('function')
    expect(typeof global.triggerFall).toBe('function')
    expect(typeof global.resetPosition).toBe('function')
    expect(transportMock.getState).toHaveBeenCalledTimes(1)

    wrapper.unmount()
    await flushPromises()
    expect((window as unknown as { __xiaoxiPetLiving?: unknown }).__xiaoxiPetLiving).toBeUndefined()
  })
})
