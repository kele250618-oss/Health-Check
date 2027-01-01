import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive, ref } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PetCanvasRenderer from '@/components/PetCanvasRenderer.vue'
import type { XiaoXiPetApi } from '@/composables/useXiaoXiPet'
import { PET_ATLAS_META } from '@/pet/animationConfig'
import { XIAO_XI_WAVE_ASSET_VERSION, XIAO_XI_WAVE_FRAME_MS, xiaoXiWardrobeOutfitAtlasCandidates } from '@/config/xiaoxiWardrobe'
import { xiaoXiPatrolAnchorOffsetX } from '@/config/xiaoxiPatrol'
import type { PetStateView } from '@/pet/petStateSync'

interface FakeRendererInstance {
  loadCalls: string[]
  applied: string[]
  hasAtlas: boolean
  waveCalls: string[]
  waveApplied: string[]
  hasWave: boolean
  frames: Array<Record<string, unknown>>
  destroyed: boolean
  clearCalls: number
  canvasMetrics: { width: number; height: number; dpr: number; scaleX: number; scaleY: number }
  currentBlinkAmount: number
  blinkTotal: number
}

const rendererMock = vi.hoisted(() => {
  const instances: FakeRendererInstance[] = []
  return {
    instances,
    failUrls: new Set<string>(),
    failWaveUrls: new Set<string>(),
    defaultUrl: '/pet/v4/spritesheet_all.png',
  }
})

vi.mock('@/pet/renderer', () => {
  class FakePetRenderer {
    isSupported = true
    hasAtlas = false
    hasPatrol = false
    async loadPatrolAtlas() { this.hasPatrol = true; return true }
    clearPatrolAtlas() { this.hasPatrol = false }
    hasWave = false
    canvasMetrics = { width: 0, height: 0, dpr: 1, scaleX: 1, scaleY: 1 }
    currentBlinkAmount = 0
    blinkTotal = 0
    loadCalls: string[] = []
    applied: string[] = []
    waveCalls: string[] = []
    waveApplied: string[] = []
    frames: Array<Record<string, unknown>> = []
    destroyed = false
    clearCalls = 0

    constructor(_canvas: HTMLCanvasElement) {
      rendererMock.instances.push(this)
    }

    async loadAtlas(url: string = rendererMock.defaultUrl): Promise<boolean> {
      this.loadCalls.push(url)
      if (rendererMock.failUrls.has(url)) return false
      this.hasAtlas = true
      this.applied.push(url)
      return true
    }

    async loadWaveAtlas(url: string): Promise<boolean> {
      this.waveCalls.push(url)
      if (rendererMock.failWaveUrls.has(url)) return false
      this.hasWave = true
      this.waveApplied.push(url)
      return true
    }

    clearWaveAtlas(): void {
      this.hasWave = false
      this.waveApplied = []
    }

    resize(width: number, height: number, dpr: number): void {
      this.canvasMetrics = { width: width * dpr, height: height * dpr, dpr, scaleX: dpr, scaleY: dpr }
    }

    clear(): void {
      // 穿搭切换/暂停/隐藏时清空旧画面，防止旧图集串色或残留上一帧重影。
      this.clearCalls += 1
    }

    render(frame: Record<string, unknown>): void {
      this.frames.push(frame)
    }

    requestBlink(): void {
      this.blinkTotal += 1
    }

    destroy(): void {
      this.destroyed = true
    }
  }
  return { PetRenderer: FakePetRenderer, PET_VISUAL_SIZE: 128 }
})

interface TestPet {
  size: ReturnType<typeof ref<{ width: number; height: number }>>
  visualPosition: ReturnType<typeof ref<{ x: number; y: number }>>
  outfit: ReturnType<typeof ref<string>>
  walking: ReturnType<typeof ref<boolean>>
  blinkSignal: ReturnType<typeof ref<number>>
  reducedMotion: ReturnType<typeof ref<boolean>>
  behaviorPose: ReturnType<typeof ref<string | null>>
  patrolState: ReturnType<typeof ref<string>>
  patrolStateId: ReturnType<typeof ref<string>>
  walkElapsedMs?: ReturnType<typeof ref<number>>
  patrolWalkFrameElapsedMs?: ReturnType<typeof ref<number>>
  patrolWalkFrameMs?: ReturnType<typeof ref<number>>
  patrolTurnStageProgress: ReturnType<typeof ref<number>>
  walkPhase: ReturnType<typeof ref<number>>
  walkFrameKey: ReturnType<typeof ref<string>>
  walkFrameIndex: ReturnType<typeof ref<number>>
  direction: ReturnType<typeof ref<number>>
  dragging: ReturnType<typeof ref<boolean>>
  lifted: ReturnType<typeof ref<boolean>>
  liftFalling: ReturnType<typeof ref<boolean>>
  liftFrameKey: ReturnType<typeof ref<string>>
  liftVx: ReturnType<typeof ref<number>>
  edgeTab: ReturnType<typeof ref<boolean>>
  hidden: ReturnType<typeof ref<boolean>>
  scale: ReturnType<typeof ref<number>>
  patrolMode: ReturnType<typeof ref<boolean>>
  state: ReturnType<typeof ref<string>>
  framePreset: ReturnType<typeof ref<string>>
  hovering: ReturnType<typeof ref<boolean>>
  activityMode: ReturnType<typeof ref<string | null>>
  turnPause: ReturnType<typeof ref<boolean>>
  canvasMotion: { enabled: boolean; patrolX?: number; align: (x: number, y: number) => void }
  setActivityMode: (mode: string | null, options?: { silent?: boolean }) => void
}

function makePet(options: { outfit?: string; dragging?: boolean; edgeTab?: boolean; patrolMode?: boolean } = {}): TestPet {
  return {
    size: ref({ width: 96, height: 96 }),
    visualPosition: ref({ x: 1184, y: 612 }),
    outfit: ref(options.outfit ?? 'sport'),
    walking: ref(false),
    blinkSignal: ref(0),
    reducedMotion: ref(false),
    behaviorPose: ref<string | null>(null),
    walkFrameKey: ref('idle'),
    patrolState: ref('idle'),
    patrolStateId: ref('IDLE'),
    walkElapsedMs: ref(0),
    patrolWalkFrameElapsedMs: ref(0),
    patrolWalkFrameMs: ref(100),
    patrolTurnStageProgress: ref(0),
    walkPhase: ref(0),
    walkFrameIndex: ref(0),
    direction: ref(1),
    dragging: ref(options.dragging ?? false),
    lifted: ref(false),
    liftFalling: ref(false),
    liftFrameKey: ref('lifted_1'),
    liftVx: ref(0),
    edgeTab: ref(options.edgeTab ?? false),
    hidden: ref(false),
    scale: ref(1),
    patrolMode: ref(options.patrolMode ?? false),
    state: ref('idle'),
    framePreset: ref('auto'),
    hovering: ref(false),
    activityMode: ref<string | null>(null),
    turnPause: ref(false),
    canvasMotion: reactive({ enabled: false, patrolX: undefined as number | undefined, align: vi.fn() }),
    setActivityMode: vi.fn(),
  }
}

interface RendererVm {
  triggerFall(): boolean
  grabFromExternal(): void
  releaseFromExternal(): void
  resetPosition(notify?: boolean): void
  restoreSnapshot(view: PetStateView): void
  getSnapshot(): {
    state: string
    pendingGrab: boolean
    externalDragging: boolean
    restored: boolean
    lifted: boolean
    liftActionLock: boolean
    liftFrameKey: string
    liftPhase: string
    liftFalling: boolean
    x: number
    y: number
    vy: number
    chain: string
    blanket: { x: number; y: number; visible: boolean }
  }
  readonly fsm: { readonly pendingGrab: boolean }
}

const ORIGINAL_WIDTH = window.innerWidth
const ORIGINAL_HEIGHT = window.innerHeight
let rafCallback: FrameRequestCallback | null = null
let rafSeq = 0
let nowTs = 1000
const mountedWrappers: VueWrapper[] = []

function setupBrowserGlobals(): void {
  vi.stubGlobal('CanvasRenderingContext2D', class CanvasRenderingContext2D {})
  class FakeImage {
    decoding = ''
    draggable = false
    naturalWidth = 1600
    naturalHeight = 800
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    src = ''
    decode = async (): Promise<void> => undefined
  }
  vi.stubGlobal('Image', FakeImage)
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback): number => {
    rafCallback = callback
    rafSeq += 1
    return rafSeq
  })
  vi.stubGlobal('cancelAnimationFrame', (): void => {
    rafCallback = null
  })
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 720 })
}

async function mountRenderer(pet: TestPet = makePet(), debug = false) {
  const wrapper = mount(PetCanvasRenderer, {
    props: { pet: pet as unknown as XiaoXiPetApi, drawerOpen: false, debug },
  })
  mountedWrappers.push(wrapper)
  nowTs = 1000
  await nextTick()
  const instance = rendererMock.instances[rendererMock.instances.length - 1]
  const vm = wrapper.vm as unknown as RendererVm
  return { wrapper, pet, instance, vm }
}

/** 手动推进一帧 rAF（50ms），由组件 tick 读取。 */
async function advanceFrame(dt = 50): Promise<void> {
  const callback = rafCallback
  rafCallback = null
  nowTs += dt
  callback?.(nowTs)
  await nextTick()
}

function actionTypes(wrapper: VueWrapper): string[] {
  return (wrapper.emitted('action') ?? []).map((args) => (args[0] as { type: string }).type)
}

async function advanceUntil(
  vm: RendererVm,
  predicate: (state: string) => boolean,
  maxFrames = 90,
): Promise<{ reached: boolean; states: string[] }> {
  const states: string[] = []
  for (let i = 0; i < maxFrames; i += 1) {
    await advanceFrame()
    const state = vm.getSnapshot().state
    states.push(state)
    if (predicate(state)) return { reached: true, states }
  }
  return { reached: false, states }
}

beforeEach(() => {
  rendererMock.instances.length = 0
  rendererMock.failUrls.clear()
  rendererMock.failWaveUrls.clear()
  rafCallback = null
  rafSeq = 0
  setupBrowserGlobals()
})

afterEach(() => {
  for (const wrapper of mountedWrappers.splice(0)) {
    if (!wrapper.vm) continue
    try {
      wrapper.unmount()
    } catch {
      // 已卸载
    }
  }
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: ORIGINAL_WIDTH })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: ORIGINAL_HEIGHT })
})

describe('PetCanvasRenderer · pendingGrab / edgeTab / 首屏图集', () => {
  it('falling 期间抓起后提前松手：进入 recover 仅清空 pendingGrab，不误发 dragStart/dragEnd', async () => {
    const { wrapper, pet, vm } = await mountRenderer()
    expect(wrapper.emitted('ready')?.[0]).toEqual([true])
    expect(vm.triggerFall()).toBe(true)
    expect(vm.getSnapshot().state).toBe('falling')

    // falling 中用户按住：只排队，不立即进入 grabbed
    pet.dragging.value = true
    await nextTick()
    let snap = vm.getSnapshot()
    expect(snap.state).toBe('falling')
    expect(snap.pendingGrab).toBe(true)
    expect(snap.externalDragging).toBe(true)

    // 到达 recover 前提前松手：仅清除内部拖拽态，pendingGrab 保留待 recover 判定
    pet.dragging.value = false
    await nextTick()
    snap = vm.getSnapshot()
    expect(snap.state).toBe('falling')
    expect(snap.pendingGrab).toBe(true)
    expect(snap.externalDragging).toBe(false)

    const untilRecover = await advanceUntil(vm, (state) => state === 'recover')
    expect(untilRecover.reached).toBe(true)
    snap = vm.getSnapshot()
    expect(snap.state).toBe('recover')
    expect(snap.pendingGrab).toBe(false)
    expect(snap.externalDragging).toBe(false)
    // 关键回归：提前松手后不得在 recover 误发 dragStart/dragEnd（旧实现会再次下落）
    expect(actionTypes(wrapper)).toEqual(['debugFall'])

    const untilDone = await advanceUntil(vm, (state) => state === 'idle' || state === 'walk')
    expect(untilDone.reached).toBe(true)
    // 正常走完 recover 只会上报 fallRecovered；全程无异步 dragStart/dragEnd
    expect(actionTypes(wrapper)).toEqual(['debugFall', 'fallRecovered'])
    expect(actionTypes(wrapper)).not.toContain('dragStart')
    expect(actionTypes(wrapper)).not.toContain('dragEnd')
    expect(vm.fsm.pendingGrab).toBe(false)
    wrapper.unmount()
  })

  it('falling 期间抓起且保持按住：recover 时衔接 grabbed，只发一次 dragStart；松手自由悬浮停在原地不再下坠', async () => {
    const { wrapper, pet, vm } = await mountRenderer()
    vm.triggerFall()
    pet.dragging.value = true
    // 真实拖拽中命中层跟随用户指针悬空（anchor 取 FAB 底边），因此延时衔接的 grabbed 应处于悬空高度；
    // 若 anchor 仍在地面，松手会直接 idle 而非 falling。
    pet.visualPosition.value = { x: 650, y: 360 }
    await nextTick()
    expect(vm.getSnapshot().pendingGrab).toBe(true)

    const untilGrabbed = await advanceUntil(vm, (state) => state === 'grabbed')
    expect(untilGrabbed.reached).toBe(true)
    // 必须先经历 falling / impact_fall，不能在 falling 期间就提前抓起
    expect(untilGrabbed.states).toContain('falling')
    expect(untilGrabbed.states).toContain('impact_fall')
    expect(untilGrabbed.states.indexOf('grabbed')).toBeGreaterThan(untilGrabbed.states.indexOf('impact_fall'))

    let snap = vm.getSnapshot()
    expect(snap.state).toBe('grabbed')
    expect(snap.pendingGrab).toBe(false)
    expect(snap.externalDragging).toBe(true)
    expect(actionTypes(wrapper)).toEqual(['debugFall', 'dragStart'])
    expect(wrapper.emitted('action')?.filter((args) => (args[0] as { type: string }).type === 'dragStart')).toHaveLength(1)
    expect(wrapper.emitted('action')?.filter((args) => (args[0] as { type: string }).type === 'dragEnd')).toHaveLength(0)

    // 真正松手后上报一次 dragEnd，并直接停在当前悬空位置（自由悬浮），不再进入 falling/impact_fall。
    pet.dragging.value = false
    await nextTick()
    snap = vm.getSnapshot()
    expect(snap.state).toBe('idle')
    expect(snap.externalDragging).toBe(false)
    expect(actionTypes(wrapper)).toEqual(['debugFall', 'dragStart', 'dragEnd'])
    for (let i = 0; i < 4; i += 1) await advanceFrame()
    snap = vm.getSnapshot()
    expect(['idle', 'walk']).toContain(snap.state)
    // 仍停留在抓取松手时的高度（visualPosition.y + pet.size.height），不回到底部地面 712。
    expect(snap.y).toBeCloseTo(360 + (pet.size.value?.height ?? 96), 0)
    expect(actionTypes(wrapper)).toEqual(['debugFall', 'dragStart', 'dragEnd'])
    wrapper.unmount()
  })

  it('进入 edgeTab=true 安全取消拖拽态（不误发跌落/dragEnd）；恢复到 false 且未拖拽时不误 release', async () => {
    const { wrapper, pet, vm } = await mountRenderer()

    // 正常抓起
    pet.dragging.value = true
    await nextTick()
    expect(vm.getSnapshot().state).toBe('grabbed')
    expect(actionTypes(wrapper)).toEqual(['dragStart'])

    // 拖拽中收为侧边标签：安全释放，不触发 falling / dragEnd
    pet.edgeTab.value = true
    await nextTick()
    let snap = vm.getSnapshot()
    expect(snap.state).not.toBe('grabbed')
    expect(snap.externalDragging).toBe(false)
    expect(snap.pendingGrab).toBe(false)
    expect(actionTypes(wrapper)).toEqual(['dragStart'])

    // 隐藏/收起后松手，再恢复为非收起态：此前未在拖拽，不得误调用 releaseFromExternal
    pet.dragging.value = false
    await nextTick()
    pet.edgeTab.value = false
    await nextTick()
    for (let i = 0; i < 4; i += 1) await advanceFrame()
    snap = vm.getSnapshot()
    expect(['idle', 'walk']).toContain(snap.state)
    expect(snap.externalDragging).toBe(false)
    expect(snap.pendingGrab).toBe(false)
    expect(actionTypes(wrapper)).toEqual(['dragStart'])
    wrapper.unmount()
  })

  it('falling 中排队抓取后进入 edgeTab=true：清空 pendingGrab 与拖拽态，不产生 dragStart/dragEnd', async () => {
    const { wrapper, pet, vm } = await mountRenderer()
    vm.triggerFall()
    pet.dragging.value = true
    await nextTick()
    expect(vm.getSnapshot().pendingGrab).toBe(true)

    pet.edgeTab.value = true
    await nextTick()
    let snap = vm.getSnapshot()
    expect(snap.pendingGrab).toBe(false)
    expect(snap.externalDragging).toBe(false)
    expect(snap.state).not.toBe('falling')
    expect(snap.state).not.toBe('grabbed')
    expect(actionTypes(wrapper)).toEqual(['debugFall'])

    pet.dragging.value = false
    await nextTick()
    pet.edgeTab.value = false
    await nextTick()
    for (let i = 0; i < 6; i += 1) await advanceFrame()
    snap = vm.getSnapshot()
    expect(['idle', 'walk']).toContain(snap.state)
    expect(snap.pendingGrab).toBe(false)
    expect(actionTypes(wrapper)).toEqual(['debugFall'])
    wrapper.unmount()
  })

  it('edgeTab 收起/展开但 active 未变化：不重新抓起，也不误发 dragEnd', async () => {
    const { wrapper, pet, vm } = await mountRenderer()
    pet.dragging.value = true
    await nextTick()
    expect(vm.getSnapshot().state).toBe('grabbed')

    pet.edgeTab.value = true
    await nextTick()
    expect(vm.getSnapshot().state).not.toBe('grabbed')
    expect(vm.getSnapshot().externalDragging).toBe(false)

    // active 仍为 true（模拟指针仍按住），但 edgeTab 切换本身不是新的抓取/松开。
    pet.edgeTab.value = false
    await nextTick()
    for (let i = 0; i < 6; i += 1) await advanceFrame()
    expect(vm.getSnapshot().state).not.toBe('grabbed')
    expect(vm.getSnapshot().externalDragging).toBe(false)
    expect(vm.getSnapshot().pendingGrab).toBe(false)
    expect(actionTypes(wrapper)).toEqual(['dragStart'])
    wrapper.unmount()
  })

  it('edgeTab 收起期间 active 真实按下，展开后仍可衔接 grabbed（侧边标签拖出）', async () => {
    const { wrapper, pet, vm } = await mountRenderer()
    pet.edgeTab.value = true
    await nextTick()

    pet.dragging.value = true
    await nextTick()
    expect(vm.getSnapshot().externalDragging).toBe(false)

    pet.edgeTab.value = false
    await nextTick()
    expect(vm.getSnapshot().state).toBe('grabbed')
    expect(vm.getSnapshot().externalDragging).toBe(true)
    expect(actionTypes(wrapper)).toEqual(['dragStart'])

    pet.dragging.value = false
    await nextTick()
    expect(actionTypes(wrapper)).toEqual(['dragStart', 'dragEnd'])
    wrapper.unmount()
  })

  it('restoreSnapshot 只恢复服务端被子/睡眠状态；本地坐标、朝向、缩放与巡逻轨道优先', async () => {
    const pet = makePet({ patrolMode: true })
    pet.visualPosition.value = { x: 860, y: 420 }
    pet.direction.value = -1
    pet.scale.value = 1.25
    pet.canvasMotion.patrolX = 480
    const { wrapper, vm } = await mountRenderer(pet)
    const before = vm.getSnapshot()

    vm.restoreSnapshot({
      x: 5,
      y: 7,
      state: 'idle',
      facing: 'right',
      sleeping: false,
      scale: 2,
      blanket: { x: 9999, y: 20, unlocked: true, visible: false },
      intimacy: 9,
      persisted: true,
      updatedAt: null,
      recentInteractions: [],
      interactionCount: 0,
    })
    const after = vm.getSnapshot()

    expect(after.restored).toBe(true)
    expect(after.x).toBe(before.x)
    expect(after.y).toBe(before.y)
    // 服务端被子 x 越界时按当前视口宽度钳制；其它坐标/朝向/缩放保持本地优先。
    expect(after.blanket.x).toBe(1280)
    expect(pet.visualPosition.value).toEqual({ x: 860, y: 420 })
    expect(pet.direction.value).toBe(-1)
    expect(pet.scale.value).toBe(1.25)
    expect(pet.canvasMotion.patrolX).toBe(480)
    wrapper.unmount()
  })

  it('首屏非运动装：直接加载目标穿搭图集，不先加载默认图集、不重复应用', async () => {
    const pet = makePet({ outfit: 'casual' })
    const { instance } = await mountRenderer(pet)
    await flushPromises()
    const candidates = xiaoXiWardrobeOutfitAtlasCandidates('casual')
    expect(rendererMock.defaultUrl).toBe(PET_ATLAS_META.atlasUrl)
    expect(instance.loadCalls).toEqual([candidates[0]])
    expect(instance.loadCalls).not.toContain(PET_ATLAS_META.atlasUrl)
    // 只成功应用一次图集（旧实现先默认再目标 → 两次 buildPoseCache）
    expect(instance.applied).toEqual([candidates[0]])
    expect(instance.hasAtlas).toBe(true)
  })

  it('首屏非运动装 webp 失败：回退同穿搭 png，不额外加载默认图集', async () => {
    const candidates = xiaoXiWardrobeOutfitAtlasCandidates('casual')
    rendererMock.failUrls.add(candidates[0])
    const { instance } = await mountRenderer(makePet({ outfit: 'casual' }))
    await flushPromises()
    expect(instance.loadCalls).toEqual([candidates[0], candidates[1]])
    expect(instance.applied).toEqual([candidates[1]])
    expect(instance.loadCalls).not.toContain(PET_ATLAS_META.atlasUrl)
  })

  it('首屏非运动装候选全部失败：回退默认 /pet/v4/spritesheet_all.png', async () => {
    const candidates = xiaoXiWardrobeOutfitAtlasCandidates('rest')
    rendererMock.failUrls.add(candidates[0])
    rendererMock.failUrls.add(candidates[1])
    const { instance } = await mountRenderer(makePet({ outfit: 'rest' }))
    await flushPromises()
    expect(instance.loadCalls).toEqual([candidates[0], candidates[1], PET_ATLAS_META.atlasUrl])
    expect(instance.applied).toEqual([PET_ATLAS_META.atlasUrl])
    expect(instance.hasAtlas).toBe(true)
  })

  it('首屏运动装沿用默认 v4 图集；运行期切换穿搭按目标候选加载', async () => {
    const pet = makePet({ outfit: 'sport' })
    const { instance } = await mountRenderer(pet)
    await flushPromises()
    expect(instance.loadCalls).toEqual([PET_ATLAS_META.atlasUrl])
    expect(instance.applied).toEqual([PET_ATLAS_META.atlasUrl])

    pet.outfit.value = 'rest'
    await flushPromises()
    const restCandidates = xiaoXiWardrobeOutfitAtlasCandidates('rest')
    expect(instance.loadCalls).toEqual([PET_ATLAS_META.atlasUrl, restCandidates[0]])
    expect(instance.applied).toEqual([PET_ATLAS_META.atlasUrl, restCandidates[0]])
  })

  it.each(['sport', 'training', 'review', 'rest'])('%s 遵循巡逻控制器的步帧和转身帧，不二次翻面', async outfit => {
    const pet = makePet({ outfit, patrolMode: true })
    pet.walking.value = true
    pet.state.value = 'walk'
    const { wrapper, instance } = await mountRenderer(pet)
    await flushPromises()
    for (const side of ['r', 'l']) {
      pet.direction.value = side === 'r' ? 1 : -1
      for (const turning of [false, true]) {
        pet.patrolState.value = turning ? 'turn' : 'walk'
        pet.turnPause.value = turning
        const keys = turning
          ? ['bump_' + side + '_brake', 'bump_' + side + '_pivot', 'turn_front', side === 'r' ? 'turn_l' : 'turn_r']
          : [1, 2, 3, 2].map(n => 'walk_' + side + '_' + n)
        for (const [i, key] of keys.entries()) {
          pet.walkFrameIndex.value = i
          pet.walkFrameKey.value = key
          await advanceFrame(50)
          const usesNativePack = outfit === 'sport' || outfit === 'training'
          const expectedOffsetY = 0
          // review/rest 无独立巡逻条图：直行按 4 拍索引 1→2→1→2 回退当前穿搭 walk_1/walk_2（避开偏正面的旧 walk_3 与转身帧 walk_4）；
          // 转身按帧键自带朝向做镜像过渡（刹停/蓄力沿用旧朝向、turn_front 正面、出步取新朝向），不再整段定格 idle。
          const fallbackTurnPose = i === 2 ? 'idle' : i === 0 ? 'walk_2' : 'walk_1'
          const fallbackTurnMirror = (i < 2 && side === 'r') || (i === 3 && side === 'l')
          expect(instance.frames.at(-1)).toMatchObject({
            // 旧图集行走帧像素本身朝左，因此无独立巡逻包的穿搭仅向右走时镜像一次；原生巡逻帧（含 sport/training）恒不镜像。
            pose: usesNativePack ? key : turning ? fallbackTurnPose : ['walk_1', 'walk_2', 'walk_1', 'walk_2'][i],
            mirror: !usesNativePack && (turning ? fallbackTurnMirror : side === 'r'),
            motion: { offsetY: expectedOffsetY, rotation: 0 },
          })
          if (usesNativePack) {
            expect(instance.frames.at(-1)?.anchorOffsetX, key).toBe(xiaoXiPatrolAnchorOffsetX(key))
          } else {
            expect(instance.frames.at(-1)?.anchorOffsetX ?? 0, key).toBe(0)
          }
        }
      }
    }
    wrapper.unmount()
  })

  it('运动装原生步态与转身保持原比例和脚底基线，保留锚点补偿', async () => {
    const pet = makePet({ outfit: 'sport', patrolMode: true })
    pet.walking.value = true
    pet.state.value = 'walk'
    pet.patrolState.value = 'turn'
    pet.turnPause.value = true
    pet.direction.value = 1
    const { wrapper, instance, vm } = await mountRenderer(pet)
    await flushPromises()

    pet.walkFrameKey.value = 'bump_r_brake'
    pet.patrolTurnStageProgress.value = 0
    await advanceFrame(50)
    let last = instance.frames.at(-1) as { motion: { scaleX: number; scaleY: number; offsetY: number }; anchorOffsetX: number }
    expect(last.motion.scaleX).toBe(1)
    expect(last.motion.scaleY).toBe(1)
    expect(last.anchorOffsetX).toBeCloseTo(0.5, 6)

    pet.patrolTurnStageProgress.value = 0.42
    await advanceFrame(50)
    last = instance.frames.at(-1) as typeof last
    expect(last.motion.scaleX).toBe(1)
    expect(last.motion.scaleY).toBe(1)

    pet.walkFrameKey.value = 'bump_r_pivot'
    pet.patrolTurnStageProgress.value = 0.5
    await advanceFrame(50)
    last = instance.frames.at(-1) as typeof last
    expect(last.motion.offsetY).toBe(0)
    expect(last.anchorOffsetX).toBeCloseTo(-2.1, 6)

    pet.patrolState.value = 'walk'
    pet.turnPause.value = false
    pet.walkFrameKey.value = 'walk_r_2'
    pet.patrolTurnStageProgress.value = 0
    await advanceFrame(50)
    last = instance.frames.at(-1) as typeof last
    expect(last.motion.offsetY).toBe(0)
    expect(last.anchorOffsetX).toBeCloseTo(-1.1, 6)

    // prefers-reduced-motion：微弹性关闭（硬切静态帧），但静态重心对齐补偿不参与动画、仍用于避免切换闪跳
    pet.reducedMotion.value = true
    await advanceFrame(50)
    last = instance.frames.at(-1) as typeof last
    expect(last.motion.scaleX).toBe(1)
    expect(last.motion.scaleY).toBe(1)
    expect(last.motion.offsetY).toBe(0)
    expect(last.anchorOffsetX).toBeCloseTo(-1.1, 6)

    const snap = vm.getSnapshot() as unknown as {
      motionOffsetY?: number; motionScaleX?: number; patrolAnchorOffsetX?: number
      patrolRenderedPose?: string; patrolRenderedKey?: string; patrolRenderedMirror?: boolean; patrolRenderedStageProgress?: number
    }
    expect(snap.motionOffsetY).toBe(0)
    expect(snap.motionScaleX).toBe(1)
    expect(snap.patrolAnchorOffsetX).toBeCloseTo(-1.1, 6)
    // 渲染快照与实际送入 Canvas 的 motion/anchor 同帧：walk_r_2 即使 reducedMotion 也标注真实已绘姿态与朝向。
    expect(snap.patrolRenderedPose).toBe('walk_r_2')
    expect(snap.patrolRenderedKey).toBe('walk_r_2')
    expect(snap.patrolRenderedMirror).toBe(false)
    expect(snap.patrolRenderedStageProgress).toBe(0)
    wrapper.unmount()
  })

  it('巡逻模式按当前落点高度悬浮绘制（不再锁死底部地面线）；Canvas scale 与 pet.size 一致（128 * scale = size）', async () => {
    const pet = makePet({ patrolMode: true, outfit: 'rest' })
    pet.size.value = { width: 144, height: 144 }
    pet.scale.value = 1.5
    pet.visualPosition.value = { x: 520, y: 240 }
    pet.canvasMotion.patrolX = 600
    pet.state.value = 'walk'
    pet.walking.value = true
    pet.patrolState.value = 'walk'
    pet.direction.value = -1
    pet.walkFrameKey.value = 'walk_l_2'
    pet.walkFrameIndex.value = 1
    // 回退穿搭直行时保留与控制器相同的步态相位（0.25 → 步态波峰）。
    pet.walkPhase.value = 0.25
    const { wrapper, instance } = await mountRenderer(pet)
    await flushPromises()
    // 巡逻模式也尊重被拖放到任意高度的落点：visualPosition.y=240 + 144 = 384，而不是旧底部地面线 712。
    pet.visualPosition.value = { x: 520, y: 240 }
    await advanceFrame(50)
    const frame = instance.frames.at(-1) as {
      y: number; x: number; scale: number; pose: string; mirror: boolean
      motion: { offsetY: number; scaleY: number; shadowScale: number; shadowOpacity: number }
      anchorOffsetX?: number
    }
    expect(frame.y).toBeCloseTo(384, 1)
    expect(frame.x).toBeCloseTo(600 + 144 / 2, 1)
    // Canvas 绘制尺寸 = 128 * scale = 144 = pet.size.height，与命中区/FAB 完全一致。
    expect(frame.scale).toBeCloseTo(144 / 128, 5)
    expect(frame.pose).toBe('walk_2')
    // 非运动装回退旧 Atlas 的 walk_2 像素朝左，向左走不得再镜像（仅向右走镜像一次）。
    expect(frame.mirror).toBe(false)
    // 回退穿搭不再关掉全部 motion：位移时保留轻微步态起伏与阴影跟随，锚点仍在脚底（无额外水平补偿）。
    expect(frame.motion.offsetY).toBeCloseTo(-0.9, 6)
    expect(frame.motion.shadowScale).toBeCloseTo(1.012, 6)
    expect(frame.motion.shadowOpacity).toBeCloseTo(0.83, 6)
    expect(frame.anchorOffsetX ?? 0).toBe(0)
    wrapper.unmount()
  })

  it('开发调试输出：debug 打开时节流打印 state / direction / frameIndex / x，关闭时不打印', async () => {
    const spy = vi.spyOn(console, 'debug').mockImplementation(() => {})
    const pet = makePet({ patrolMode: true })
    pet.state.value = 'walk'
    pet.walking.value = true
    pet.patrolState.value = 'walk'
    pet.patrolStateId.value = 'WALK_RIGHT'
    pet.walkFrameKey.value = 'walk_r_2'
    pet.walkFrameIndex.value = 1
    pet.direction.value = 1
    pet.canvasMotion.patrolX = 640
    const { wrapper } = await mountRenderer(pet, true)
    await flushPromises()
    await advanceFrame(50)
    const call = spy.mock.calls.find(([prefix]) => prefix === '[XiaoXi][patrol]')
    expect(call).toBeTruthy()
    expect(call?.[1]).toMatchObject({
      state: 'walk', patrolStateId: 'WALK_RIGHT', direction: 'right', frameIndex: 1, x: 640,
      frameKey: 'walk_r_2', sequenceLength: 4, firstFrame: 'walk_r_1', lastFrame: 'walk_r_2',
    })
    wrapper.unmount()

    // debug 关闭时不向控制台输出（正常使用不刷屏）。
    const quiet = vi.spyOn(console, 'debug').mockImplementation(() => {})
    const { wrapper: quietWrapper } = await mountRenderer(makePet({ patrolMode: true }), false)
    await flushPromises()
    await advanceFrame(50)
    expect(quiet.mock.calls.some(([prefix]) => prefix === '[XiaoXi][patrol]')).toBe(false)
    quietWrapper.unmount()
  })

  it('悬停问候播放 8 帧招手（140ms/帧），退出问候后恢复常规姿态', async () => {
    const pet = makePet({ outfit: 'sport' })
    const { wrapper, instance, vm } = await mountRenderer(pet)
    await flushPromises()
    expect(instance.waveCalls).toEqual([`/pet/wave/sport/wave-strip.webp?v=${XIAO_XI_WAVE_ASSET_VERSION}`])
    expect(instance.hasWave).toBe(true)

    pet.hovering.value = true
    await nextTick()
    const seen: string[] = []
    for (let i = 0; i < 32; i += 1) {
      await advanceFrame(50)
      const last = instance.frames[instance.frames.length - 1]
      const renderedPose = last?.pose
      if (typeof renderedPose === 'string' && renderedPose.startsWith('wave_')) {
        if (seen[seen.length - 1] !== renderedPose) seen.push(renderedPose)
      }
    }
    expect(seen[0]).toBe('wave_0')
    expect(seen.slice(0, 8)).toEqual(['wave_0', 'wave_1', 'wave_2', 'wave_3', 'wave_4', 'wave_5', 'wave_6', 'wave_7'])
    expect(seen.every((pose) => /^wave_[0-7]$/.test(pose))).toBe(true)
    // 问候一次性动作结束后回到 idle，不残留 wave_* pose。
    const untilIdle = await advanceUntil(vm, (state) => state === 'idle')
    expect(untilIdle.reached).toBe(true)
    await advanceFrame(50)
    expect(String(instance.frames[instance.frames.length - 1]?.pose ?? '')).not.toMatch(/^wave_/)
    wrapper.unmount()
  })

  it('右键帧预设「招手」可独立循环；条图 webp 失败回退 png，切换穿搭加载对应换色条图', async () => {
    const pet = makePet({ outfit: 'casual' })
    pet.framePreset.value = 'wave'
    const { wrapper, instance } = await mountRenderer(pet)
    await flushPromises()
    expect(instance.waveCalls).toEqual([`/pet/wave/training/wave-strip.webp?v=${XIAO_XI_WAVE_ASSET_VERSION}`])
    expect(instance.hasWave).toBe(true)

    await advanceFrame(50)
    expect(instance.frames[instance.frames.length - 1]?.pose).toBe('wave_0')
    await advanceFrame(Math.ceil(XIAO_XI_WAVE_FRAME_MS))
    expect(instance.frames[instance.frames.length - 1]?.pose).toBe('wave_1')

    pet.framePreset.value = 'auto'
    pet.outfit.value = 'study'
    await flushPromises()
    expect(instance.waveCalls).toEqual([
      `/pet/wave/training/wave-strip.webp?v=${XIAO_XI_WAVE_ASSET_VERSION}`,
      `/pet/wave/review/wave-strip.webp?v=${XIAO_XI_WAVE_ASSET_VERSION}`,
    ])
    expect(instance.waveApplied).toEqual([
      `/pet/wave/training/wave-strip.webp?v=${XIAO_XI_WAVE_ASSET_VERSION}`,
      `/pet/wave/review/wave-strip.webp?v=${XIAO_XI_WAVE_ASSET_VERSION}`,
    ])
    wrapper.unmount()
  })

  it('招手条图全部失败时清空旧条图并回退当前穿搭图集姿态（不显示上一套穿搭招手帧）', async () => {
    rendererMock.failWaveUrls.add(`/pet/wave/rest/wave-strip.webp?v=${XIAO_XI_WAVE_ASSET_VERSION}`)
    rendererMock.failWaveUrls.add(`/pet/wave/rest/wave-strip.png?v=${XIAO_XI_WAVE_ASSET_VERSION}`)
    const pet = makePet({ outfit: 'rest' })
    const { wrapper, instance } = await mountRenderer(pet)
    await flushPromises()
    expect(instance.waveCalls).toEqual([
      `/pet/wave/rest/wave-strip.webp?v=${XIAO_XI_WAVE_ASSET_VERSION}`,
      `/pet/wave/rest/wave-strip.png?v=${XIAO_XI_WAVE_ASSET_VERSION}`,
    ])
    expect(instance.hasWave).toBe(false)

    pet.hovering.value = true
    await nextTick()
    for (let i = 0; i < 4; i += 1) await advanceFrame(50)
    const pose = String(instance.frames[instance.frames.length - 1]?.pose ?? '')
    expect(pose).not.toMatch(/^wave_/)
    expect(['greet', 'happy_wave', 'ok_sparkle', 'star_eyes']).toContain(pose)
    wrapper.unmount()
  })

  it('巡逻帧区间自检 + 暂停清屏：WALK_* 只画 walk_*，BUMP_TURN_* 只画 bump/turn；隐藏/暂停立即清屏一次且不残留', async () => {
    const pet = makePet({ outfit: 'sport', patrolMode: true })
    pet.state.value = 'walk'
    pet.walking.value = true
    pet.patrolState.value = 'walk'
    pet.patrolStateId!.value = 'WALK_RIGHT'
    pet.direction.value = 1
    pet.walkFrameKey.value = 'walk_r_2'
    pet.walkFrameIndex.value = 1
    const { wrapper, instance, vm } = await mountRenderer(pet)
    await flushPromises()
    await advanceFrame(50)
    let snap = vm.getSnapshot() as unknown as {
      patrolStateId?: string; patrolFrameGuardOk?: boolean; patrolWalkFrameMs?: number;
      patrolRenderAlpha?: number; patrolRenderComposite?: string
    }
    expect(snap.patrolStateId).toBe('WALK_RIGHT')
    expect(snap.patrolFrameGuardOk).toBe(true)
    expect(snap.patrolWalkFrameMs).toBe(100)
    expect(snap.patrolRenderAlpha).toBe(1)
    expect(snap.patrolRenderComposite).toBe('source-over')

    // 故意在 WALK_RIGHT 状态塞入 bump 帧 → 最小自检必须报 false（debug 下同时 console.warn）。
    pet.walkFrameKey.value = 'bump_r_brake'
    await advanceFrame(50)
    snap = vm.getSnapshot() as unknown as typeof snap
    expect(snap.patrolFrameGuardOk).toBe(false)

    // 进入独立 BUMP_TURN_RIGHT 并画 bump 帧 → 守卫恢复 true。
    pet.patrolState.value = 'turn'
    pet.turnPause.value = true
    pet.patrolStateId!.value = 'BUMP_TURN_RIGHT'
    await advanceFrame(50)
    snap = vm.getSnapshot() as unknown as typeof snap
    expect(snap.patrolFrameGuardOk).toBe(true)

    // 收起/隐藏（暂停）→ 立即 clear 一次；持续隐藏期间不重复清屏，也不残留上一帧。
    const clearsBefore = instance.clearCalls
    pet.hidden.value = true
    await nextTick()
    await advanceFrame(50)
    expect(instance.clearCalls).toBe(clearsBefore + 1)
    await advanceFrame(50)
    expect(instance.clearCalls).toBe(clearsBefore + 1)

    // 恢复显示 → 清屏标记复位并恢复正常绘制。
    pet.hidden.value = false
    await nextTick()
    await advanceFrame(50)
    expect(instance.frames.length).toBeGreaterThan(0)
    expect(instance.clearCalls).toBe(clearsBefore + 1)
    wrapper.unmount()
  })

  it('拎起：lifted 同步到旧 FSM 并加动作锁、帧键跟随 liftFrameKey，松手高于地面进入 falling 落地后清理', async () => {
    const pet = makePet()
    pet.visualPosition.value = { x: 1184, y: 300 }
    const { wrapper, vm } = await mountRenderer(pet)

    pet.lifted.value = true
    // 实际指针层同拍还会把 dragging 置 true；旧 grabbed 路径不得抢占 lifted 状态机。
    pet.dragging.value = true
    await nextTick()
    let snap = vm.getSnapshot()
    expect(snap.state).toBe('lifted')
    expect(snap.lifted).toBe(true)
    expect(snap.liftActionLock).toBe(true)
    expect(snap.liftFrameKey).toBe('lifted_1')
    expect(snap.liftPhase).toBe('grab')
    expect(actionTypes(wrapper)).toContain('dragStart')

    // 帧键与拎起帧时钟同步到旧 FSM；悬空期间动作锁拒绝自动动作抢占。
    pet.liftFrameKey.value = 'lifted_3'
    await nextTick()
    await advanceFrame(50)
    snap = vm.getSnapshot()
    expect(snap.state).toBe('lifted')
    expect(snap.liftFrameKey).toBe('lifted_3')
    await advanceFrame(500)
    snap = vm.getSnapshot()
    expect(snap.state).toBe('lifted')
    expect(snap.liftActionLock).toBe(true)

    // 松手仍高于地面基线 → 进入旧 FSM falling（不瞬移），经过落地/恢复后回到 idle。
    pet.dragging.value = false
    pet.liftFalling.value = true
    await nextTick()
    snap = vm.getSnapshot()
    expect(snap.state).toBe('falling')
    expect(snap.liftActionLock).toBe(false)
    expect(snap.lifted).toBe(false)
    expect(actionTypes(wrapper).filter((type) => type === 'dragEnd')).toHaveLength(1)

    pet.lifted.value = false
    let lowestY = 0
    for (let i = 0; i < 80 && vm.getSnapshot().state !== 'idle'; i += 1) {
      await advanceFrame(50)
      lowestY = Math.max(lowestY, vm.getSnapshot().y)
    }
    snap = vm.getSnapshot()
    expect(snap.state).toBe('idle')
    expect(snap.lifted).toBe(false)
    // 触地瞬间到达地面基线（之后旧层按 stub 的 visualPosition 跟随，真实链路由指针层把位置更新为地面）。
    expect(Math.abs(lowestY - 708)).toBeLessThanOrEqual(1)
    // 落地后由指针层同步清除 liftFalling（与 lifted=false 一同在 finishLanding 写入）。
    pet.liftFalling.value = false
    await nextTick()
    snap = vm.getSnapshot()
    expect(snap.liftFalling).toBe(false)
    wrapper.unmount()
  })
})
