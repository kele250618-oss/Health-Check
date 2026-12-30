import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive, ref } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PetCanvasRenderer from '@/components/PetCanvasRenderer.vue'
import type { XiaoXiPetApi } from '@/composables/useXiaoXiPet'
import { PET_ATLAS_META } from '@/pet/animationConfig'
import { XIAO_XI_WAVE_ASSET_VERSION, xiaoXiWardrobeOutfitAtlasCandidates } from '@/config/xiaoxiWardrobe'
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
  return { PetRenderer: FakePetRenderer }
})

interface TestPet {
  size: ReturnType<typeof ref<{ width: number; height: number }>>
  visualPosition: ReturnType<typeof ref<{ x: number; y: number }>>
  outfit: ReturnType<typeof ref<string>>
  walking: ReturnType<typeof ref<boolean>>
  blinkSignal: ReturnType<typeof ref<number>>
  reducedMotion: ReturnType<typeof ref<boolean>>
  behaviorPose: ReturnType<typeof ref<string | null>>
  walkFrameIndex: ReturnType<typeof ref<number>>
  direction: ReturnType<typeof ref<number>>
  dragging: ReturnType<typeof ref<boolean>>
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
    walkFrameIndex: ref(0),
    direction: ref(1),
    dragging: ref(options.dragging ?? false),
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

async function mountRenderer(pet: TestPet = makePet()) {
  const wrapper = mount(PetCanvasRenderer, {
    props: { pet: pet as unknown as XiaoXiPetApi, drawerOpen: false, debug: false },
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

  it('falling 期间抓起且保持按住：recover 时衔接 grabbed，只发一次 dragStart、不发 dragEnd', async () => {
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

    // 真正松手后才进入 falling 并上报一次 dragEnd
    pet.dragging.value = false
    await nextTick()
    snap = vm.getSnapshot()
    expect(snap.state).toBe('falling')
    expect(snap.externalDragging).toBe(false)
    expect(actionTypes(wrapper)).toEqual(['debugFall', 'dragStart', 'dragEnd'])
    const untilDone = await advanceUntil(vm, (state) => state === 'idle' || state === 'walk')
    expect(untilDone.reached).toBe(true)
    // 真正松手后的落地恢复：仅一次 dragEnd，随后一次 fallRecovered
    expect(actionTypes(wrapper)).toEqual(['debugFall', 'dragStart', 'dragEnd', 'fallRecovered'])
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
    await advanceFrame(140)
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
})
