import { afterEach, describe, expect, it, vi } from 'vitest'
import { PetRenderer, type PetRendererFrame } from '@/pet/renderer'
import { XIAOXI_PATROL_FRAME_KEYS, XIAOXI_PATROL_SHEET_HEIGHT, XIAOXI_PATROL_SHEET_WIDTH } from '@/config/xiaoxiPatrol'

function installImageMock() {
  class MockImage {
    decoding = ''
    draggable = false
    naturalWidth = 1600
    naturalHeight = 800
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    private current = ''
    get src(): string {
      return this.current
    }
    set src(value: string) {
      this.current = value
      if (value.includes('patrol')) {
        this.naturalWidth = XIAOXI_PATROL_SHEET_WIDTH
        this.naturalHeight = XIAOXI_PATROL_SHEET_HEIGHT
      }
      this.onload?.()
    }
    decode(): Promise<void> {
      return Promise.resolve()
    }
  }
  vi.stubGlobal('Image', MockImage as unknown as typeof Image)
}

function installCanvasMock() {
  const gradient = { addColorStop: vi.fn() }
  const ctx = {
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high',
    globalAlpha: 1,
    fillStyle: '' as string,
    strokeStyle: '' as string,
    lineWidth: 1,
    lineCap: 'butt',
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    drawImage: vi.fn(),
    createRadialGradient: vi.fn(() => gradient),
    beginPath: vi.fn(),
    ellipse: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    setLineDash: vi.fn(),
  } as unknown as CanvasRenderingContext2D
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx)
  return ctx as unknown as {
    scale: ReturnType<typeof vi.fn>
    drawImage: ReturnType<typeof vi.fn>
    translate: ReturnType<typeof vi.fn>
    ellipse: ReturnType<typeof vi.fn>
  }
}

function makeFrame(overrides: Partial<PetRendererFrame> = {}): PetRendererFrame {
  return {
    nowMs: 0,
    state: 'walk',
    elapsedMs: 0,
    progress: 0,
    pose: 'walk_r_1',
    poseIndex: 0,
    x: 120,
    y: 150,
    groundY: 200,
    facing: 'right',
    motion: {
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      offsetX: 0,
      offsetY: 0,
      shadowScale: 1,
      shadowOpacity: 1,
    },
    scale: 1,
    blanket: { x: 0, y: 0, visible: false, mode: 'ground', coverProgress: 0, alpha: 0 },
    reducedMotion: true,
    hidden: false,
    ...overrides,
  }
}

function flipCount(ctx: { scale: ReturnType<typeof vi.fn> }): number {
  return ctx.scale.mock.calls.filter((args) => args[0] === -1 && args[1] === 1).length
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('PetRenderer 原生巡逻帧方向（禁止双重镜像）', () => {
  it('已加载 13 帧巡逻条图后：即使 facing=left 或传入 mirror=true，原生帧也绝不再执行 ctx.scale(-1,1)', async () => {
    installImageMock()
    const ctx = installCanvasMock()
    const renderer = new PetRenderer(document.createElement('canvas'))
    renderer.resize(300, 300, 1)
    expect(await renderer.loadPatrolAtlas('/pet/patrol/sport/patrol_sheet.png')).toBe(true)
    expect(renderer.hasPatrol).toBe(true)

    // 左向行走：PNG 本身朝左，facing=left / 未传 mirror 也不得翻转
    ctx.scale.mockClear()
    renderer.render(makeFrame({ pose: 'walk_l_1', facing: 'left' }))
    expect(flipCount(ctx)).toBe(0)

    // 左向行走但逻辑朝向尚未翻面（或外部误传 mirror=true）：仍以预烘焙 PNG 为准
    ctx.scale.mockClear()
    renderer.render(makeFrame({ pose: 'walk_l_2', facing: 'right', mirror: true }))
    expect(flipCount(ctx)).toBe(0)

    // 右向行走：PNG 本身朝右，即使 facing 误为 left 也不翻转
    ctx.scale.mockClear()
    renderer.render(makeFrame({ pose: 'walk_r_2', facing: 'left', mirror: true }))
    expect(flipCount(ctx)).toBe(0)

    // 碰边/转身阶段：bump_l/turn_l 朝左、bump_r/turn_r 朝右、turn_front 正面，均不翻转
    for (const pose of ['bump_l_brake', 'bump_l_pivot', 'turn_l', 'bump_r_brake', 'bump_r_pivot', 'turn_r', 'turn_front']) {
      ctx.scale.mockClear()
      renderer.render(makeFrame({ pose, facing: 'left' }))
      expect(flipCount(ctx), pose).toBe(0)
    }
    renderer.destroy()
  })

  it('原生帧绘制应用 anchorOffsetX（源帧像素，正值向右），显式覆盖优先且不改变镜像决策', async () => {
    installImageMock()
    const ctx = installCanvasMock()
    const renderer = new PetRenderer(document.createElement('canvas'))
    renderer.resize(300, 300, 1)
    expect(await renderer.loadPatrolAtlas('/pet/patrol/sport/patrol_sheet.png')).toBe(true)
    const lastDest = () => {
      const call = ctx.drawImage.mock.calls.at(-1) as unknown[] | undefined
      expect(call, 'drawImage called').toBeTruthy()
      // 巡逻帧走 5 参 drawImage(croppedCanvas, dx, dy, dw, dh)
      expect(call!.length).toBe(5)
      return { dx: call![1] as number, dw: call![3] as number }
    }
    const baseFrame = makeFrame({ pose: 'walk_l_1', facing: 'left' })
    renderer.render({ ...baseFrame, anchorOffsetX: 0 })
    const zero = lastDest()
    renderer.render(baseFrame)
    const configured = lastDest()
    // 读取配置：walk_l_1 anchorOffsetX = +2.8，按 visualSize / 200 缩放后随目标矩形一起 Math.round 取整
    expect(Number.isInteger(zero.dx)).toBe(true)
    expect(configured.dx - zero.dx).toBe(Math.round(2.8 * (zero.dw / 200)))
    renderer.render({ ...baseFrame, anchorOffsetX: -3 })
    const override = lastDest()
    expect(override.dx - zero.dx).toBe(Math.round(-3 * (zero.dw / 200)))
    expect(flipCount(ctx)).toBe(0)
    renderer.destroy()
  })

  it('巡逻帧与 rest 图集自带脚底灰影时不再叠第二层 Canvas 阴影，且脚底基线对齐 anchor.y', async () => {
    installImageMock()
    const ctx = installCanvasMock()
    const renderer = new PetRenderer(document.createElement('canvas'))
    renderer.resize(300, 300, 1)
    expect(await renderer.loadPatrolAtlas('/pet/patrol/sport/patrol_sheet.png')).toBe(true)

    // 巡逻帧：自带灰影，禁止再画 Canvas 椭圆阴影；帧顶需按脚底像素 189/200 回推，使脚底落在 anchor.y。
    ctx.ellipse.mockClear()
    ctx.drawImage.mockClear()
    ctx.translate.mockClear()
    renderer.render(makeFrame({ pose: 'walk_r_1', y: 150, groundY: 150, scale: 1 }))
    expect(ctx.ellipse).not.toHaveBeenCalled()
    let call = ctx.drawImage.mock.calls.at(-1) as unknown[] | undefined
    expect(call).toBeTruthy()
    // 目标矩形取整后：drawImage 的 dy/dw/dh 均为整数，脚底像素行（189/200）仍落在 anchor.y 附近（<0.5px）。
    const patrolTop = call![2] as number
    const patrolHeight = call![4] as number
    expect(Number.isInteger(patrolTop)).toBe(true)
    expect(Number.isInteger(patrolHeight)).toBe(true)
    expect(patrolTop).toBe(Math.round(-128 * (189 / 200)))
    expect(Math.abs(patrolTop + patrolHeight * (189 / 200))).toBeLessThanOrEqual(0.5)
    expect(ctx.translate).toHaveBeenCalledWith(120, 150)
    // 自检快照：脚底基线为固定像素行、目标矩形整像素对齐；同尺寸巡逻帧之间基线不跳动。
    expect(renderer.renderDebug.lastDraw?.integerAligned).toBe(true)
    expect(renderer.renderDebug.lastDraw?.footBaselineY).toBeCloseTo(patrolTop + patrolHeight * (189 / 200), 6)

    // 四套穿搭主图集：同样自带灰影，不叠第二层阴影，脚底基线一致。
    expect(await renderer.loadAtlas('/pet/outfits/rest/spritesheet_all.png')).toBe(true)
    ctx.ellipse.mockClear()
    ctx.drawImage.mockClear()
    renderer.render(makeFrame({ pose: 'idle', facing: 'right', y: 150, groundY: 150, scale: 1 }))
    expect(ctx.ellipse).not.toHaveBeenCalled()
    call = ctx.drawImage.mock.calls.at(-1) as unknown[] | undefined
    expect(call).toBeTruthy()
    // 9 参 drawImage(atlas, sx, sy, sw, sh, dx, dy, dw, dh) 或 5 参 drawImage(cacheCanvas, dx, dy, dw, dh)。
    const atlasTop = call!.length === 5 ? (call![2] as number) : (call![6] as number)
    const atlasHeight = call!.length === 5 ? (call![4] as number) : (call![8] as number)
    expect(atlasTop).toBe(Math.round(-128 * (189 / 200)))
    expect(Math.abs(atlasTop + atlasHeight * (189 / 200))).toBeLessThanOrEqual(0.5)
    renderer.destroy()
  })

  it('非原生旧图集姿态按朝左基准翻转：walk_1 朝右翻一次、朝左不翻，mirror=false 显式覆盖为不翻', async () => {
    installImageMock()
    const ctx = installCanvasMock()
    const renderer = new PetRenderer(document.createElement('canvas'))
    renderer.resize(300, 300, 1)
    expect(await renderer.loadPatrolAtlas('/pet/patrol/sport/patrol_sheet.png')).toBe(true)

    ctx.scale.mockClear()
    renderer.render(makeFrame({ pose: 'walk_1', facing: 'right' }))
    expect(flipCount(ctx)).toBe(1)

    ctx.scale.mockClear()
    renderer.render(makeFrame({ pose: 'walk_1', facing: 'left' }))
    expect(flipCount(ctx)).toBe(0)

    ctx.scale.mockClear()
    renderer.render(makeFrame({ pose: 'walk_1', facing: 'right', mirror: false }))
    expect(flipCount(ctx)).toBe(0)
    renderer.destroy()
  })

  it('每帧整幅清屏（逻辑宽高 × DPR）并显式复位 alpha/composite；13 帧巡逻脚底基线恒定且坐标取整', async () => {
    installImageMock()
    const ctx = installCanvasMock() as unknown as {
      clearRect: ReturnType<typeof vi.fn>
      globalAlpha: number
      globalCompositeOperation: string
    }
    const renderer = new PetRenderer(document.createElement('canvas'))
    renderer.resize(300, 300, 2)
    expect(await renderer.loadPatrolAtlas('/pet/patrol/sport/patrol_sheet.png')).toBe(true)
    const baselines: number[] = []
    for (const pose of XIAOXI_PATROL_FRAME_KEYS) {
      renderer.render(makeFrame({ pose, x: 120, y: 150, groundY: 150, scale: 1 }))
      // 每帧清屏坐标 = 画布像素尺寸（逻辑 300×300 × DPR 2 = 600×600），不是逻辑坐标。
      expect(ctx.clearRect).toHaveBeenLastCalledWith(0, 0, 600, 600)
      const dbg = renderer.renderDebug
      expect(dbg.clearRect).toEqual({ x: 0, y: 0, width: 600, height: 600, logicalWidth: 300, logicalHeight: 300, dpr: 2 })
      expect(dbg.alphaAfter).toBe(1)
      expect(dbg.compositeAfter).toBe('source-over')
      expect(ctx.globalAlpha).toBe(1)
      expect(ctx.globalCompositeOperation).toBe('source-over')
      expect(dbg.lastDraw?.integerAligned, pose).toBe(true)
      expect(dbg.lastDraw?.patrol, pose).toBe(true)
      baselines.push(dbg.lastDraw!.footBaselineY)
    }
    // 13 帧同为 200×200、脚底基线同为 y=189：取整后本地脚底像素行完全一致，原地播帧不会上下跳动。
    expect(new Set(baselines.map((v) => v.toFixed(6))).size).toBe(1)
    expect(Math.abs(baselines[0]!)).toBeLessThanOrEqual(0.5)

    // 隐藏帧同样整幅清屏并复位上下文，且不再保留上一帧绘制快照。
    renderer.render(makeFrame({ hidden: true }))
    expect(renderer.renderDebug.wasHidden).toBe(true)
    expect(renderer.renderDebug.lastDraw).toBeNull()
    expect(ctx.globalAlpha).toBe(1)
    expect(ctx.globalCompositeOperation).toBe('source-over')

    // 程序化兜底（阴影绘制会改 alpha）结束后也必须复位到 1 / source-over。
    renderer.render(makeFrame({ pose: 'idle', state: 'idle', reducedMotion: false }))
    expect(renderer.renderDebug.alphaAfter).toBe(1)
    expect(renderer.renderDebug.compositeAfter).toBe('source-over')

    // 显式 clear()：清屏并清空 lastDraw，供暂停/隐藏调用。
    renderer.clear()
    expect(renderer.renderDebug.lastDraw).toBeNull()
    expect(renderer.renderDebug.alphaAfter).toBe(1)
    expect(renderer.renderDebug.compositeAfter).toBe('source-over')
    renderer.destroy()
  })
})
