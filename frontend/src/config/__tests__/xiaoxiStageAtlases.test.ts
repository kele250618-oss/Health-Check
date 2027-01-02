import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  XIAO_XI_ACTION_LIBRARY,
  preferredXiaoXiSheet,
  xiaoXiSheetCandidates,
  XIAO_XI_WAVE_WITH_EDGES,
  XIAO_XI_RUN_FRAME_LABELS,
  XIAO_XI_STAGE_ATLASES,
  XIAO_XI_STAGE_ATLAS_COUNT,
  XIAO_XI_STAGE_ATLAS_LIST,
  XIAO_XI_STAGE_ATLAS_TOTAL_FRAMES,
  XIAO_XI_STAGE_336X378_DISPLAY_SCALE,
  XIAO_XI_STAGE_336X756_DISPLAY_SCALE,
  XIAO_XI_START_STOP_CLIP_IDS,
  XIAO_XI_START_STOP_FRAME_LABELS,
  computeXiaoXiActionDrawRect,
  getXiaoXiStageAtlas,
  resolveXiaoXiActionVariant,
  resolveXiaoXiStageAtlasClip,
  resolveXiaoXiStageAtlasClipFrameIndices,
  resolveXiaoXiStageAtlasClipPlayback,
  resolveXiaoXiStageAtlasFrameBaselineY,
  resolveXiaoXiStageAtlasFrameRect,
  resolveXiaoXiStageAtlasFrameSourceIndex,
  resolveXiaoXiStageGaitAtlas,
  resolveXiaoXiStageStartStopAtlas,
  resolveXiaoXiStageTurnAtlas,
  resolveXiaoXiTurnAtlasStep,
  validateXiaoXiActionLibrary,
} from '@/config/xiaoxiActionFlow'
import { drawXiaoXiActionFrame, resolveLoadedXiaoXiActionImageForAction } from '@/pet/xiaoxiActionRenderer'

const PUBLIC_ROOT = resolve(process.cwd(), 'public')

function readPngIhdr(path: string): { width: number; height: number; bitDepth: number; colorType: number } {
  const buf = readFileSync(path)
  expect(buf.slice(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bitDepth: buf[24]!,
    colorType: buf[25]!,
  }
}

function spritePath(url: string): string {
  return resolve(PUBLIC_ROOT, url.replace(/^\.?\//, ''))
}

function createMockContext() {
  const drawImages: unknown[][] = []
  const target: Record<string, unknown> = {}
  const ctx = new Proxy(target, {
    get(obj, prop) {
      if (prop === 'drawImage') {
        return (...args: unknown[]) => { drawImages.push(args) }
      }
      if (prop in obj) return obj[prop as string]
      return (..._args: unknown[]) => {}
    },
    set(obj, prop, value) {
      obj[prop as string] = value
      return true
    },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, drawImages }
}

describe('小析阶段 1–5 图集元数据（47 张 RGBA PNG / 264 帧）', () => {
  it('统一导出 47 张图集、264 帧，阶段/格型/基线/帧数全部符合约定', () => {
    expect(XIAO_XI_STAGE_ATLAS_COUNT).toBe(47)
    expect(XIAO_XI_STAGE_ATLAS_LIST).toHaveLength(47)
    expect(XIAO_XI_STAGE_ATLAS_TOTAL_FRAMES).toBe(264)
    expect(Object.keys(XIAO_XI_STAGE_ATLASES)).toHaveLength(47)

    const byStage = (stage: number) => XIAO_XI_STAGE_ATLAS_LIST.filter((atlas) => atlas.stage === stage)
    const framesOf = (list: typeof XIAO_XI_STAGE_ATLAS_LIST) => list.reduce((sum, atlas) => sum + atlas.columns * atlas.rows, 0)
    expect(byStage(1)).toHaveLength(8)
    expect(framesOf(byStage(1))).toBe(40)
    expect(byStage(2)).toHaveLength(10)
    expect(framesOf(byStage(2))).toBe(40)
    expect(byStage(3)).toHaveLength(5)
    expect(framesOf(byStage(3))).toBe(40)
    expect(byStage(4)).toHaveLength(16)
    expect(framesOf(byStage(4))).toBe(80)
    expect(byStage(5)).toHaveLength(8)
    expect(framesOf(byStage(5))).toBe(64)

    for (const atlas of XIAO_XI_STAGE_ATLAS_LIST) {
      // 必填元数据字段齐全且合法
      expect(atlas.url).toBe(`./characters/xiaoxi/actions/${atlas.id}.png`)
      expect(atlas.columns).toBeGreaterThan(0)
      expect(atlas.rows).toBeGreaterThan(0)
      expect(atlas.cellWidth).toBeGreaterThan(0)
      expect(atlas.cellHeight).toBeGreaterThan(0)
      expect(atlas.baselineY).toBeGreaterThan(0)
      expect(atlas.baselineY).toBeLessThanOrEqual(atlas.cellHeight)
      expect(atlas.fps).toBeGreaterThan(0)
      expect(typeof atlas.loop).toBe('boolean')
      expect(atlas.anchor).toEqual({ x: 0.5, y: 1 })
      expect(Array.from(atlas.frameIndices)).toEqual(Array.from({ length: atlas.columns * atlas.rows }, (_, i) => i))
      expect(atlas.visualHeightRatio).toBeCloseTo(atlas.displayScale, 10)
      // 参考站姿缩放比：内容高 × displayScale ÷ cellHeight = 0.88（与 idle 一致）
      expect((atlas.standingContentHeight * atlas.displayScale) / atlas.cellHeight).toBeCloseTo(0.88, 10)

      if (atlas.stage === 1 && atlas.kind === 'remind') {
        expect([atlas.columns, atlas.rows, atlas.cellWidth, atlas.cellHeight, atlas.baselineY]).toEqual([4, 2, 336, 378, 369])
      } else if (atlas.kind === 'wave_transition') {
        expect([atlas.columns, atlas.rows, atlas.cellWidth, atlas.cellHeight, atlas.baselineY]).toEqual([2, 1, 192, 448, 447])
      } else if (atlas.stage === 2) {
        expect([atlas.columns, atlas.rows, atlas.cellWidth, atlas.cellHeight, atlas.baselineY]).toEqual([4, 1, 336, 756, 714])
        expect(atlas.displayScale).toBeCloseTo(XIAO_XI_STAGE_336X756_DISPLAY_SCALE, 10)
        expect(atlas.fps).toBe(4)
        expect(atlas.loop).toBe(false)
      } else if (atlas.stage === 3) {
        expect([atlas.columns, atlas.rows, atlas.cellWidth, atlas.cellHeight, atlas.baselineY]).toEqual([4, 2, 336, 378, 369])
        expect(atlas.displayScale).toBeCloseTo(XIAO_XI_STAGE_336X378_DISPLAY_SCALE, 10)
        expect(atlas.loop).toBe(false)
      } else if (atlas.kind === 'walk_inbetween' || atlas.kind === 'turn_inbetween') {
        expect([atlas.columns, atlas.rows, atlas.cellWidth, atlas.cellHeight, atlas.baselineY]).toEqual([4, 1, 336, 756, 714])
        expect(atlas.displayScale).toBeCloseTo(XIAO_XI_STAGE_336X756_DISPLAY_SCALE, 10)
      } else if (atlas.kind === 'start_stop') {
        expect([atlas.columns, atlas.rows, atlas.cellWidth, atlas.cellHeight, atlas.baselineY]).toEqual([4, 2, 336, 378, 369])
        expect(atlas.displayScale).toBeCloseTo(XIAO_XI_STAGE_336X378_DISPLAY_SCALE, 10)
        expect(atlas.loop).toBe(false)
      } else if (atlas.kind === 'run') {
        expect([atlas.columns, atlas.rows, atlas.cellWidth, atlas.cellHeight, atlas.baselineY]).toEqual([4, 2, 336, 378, 369])
        expect(atlas.displayScale).toBeCloseTo(XIAO_XI_STAGE_336X378_DISPLAY_SCALE, 10)
        expect(atlas.fps).toBeGreaterThanOrEqual(10)
        expect(atlas.fps).toBeLessThanOrEqual(12)
        expect(atlas.loop).toBe(true)
      }
    }

    // 同格型家族统一 displayScale（换动作/换穿搭不跳尺寸）
    const scale756 = new Set(
      XIAO_XI_STAGE_ATLAS_LIST
        .filter((atlas) => atlas.stage === 2 || atlas.kind === 'walk_inbetween' || atlas.kind === 'turn_inbetween')
        .map((atlas) => atlas.displayScale.toFixed(8)),
    )
    expect([...scale756]).toHaveLength(1)
    const scale378 = new Set(
      XIAO_XI_STAGE_ATLAS_LIST
        .filter((atlas) => atlas.stage === 3 || atlas.kind === 'start_stop' || atlas.kind === 'run')
        .map((atlas) => atlas.displayScale.toFixed(8)),
    )
    expect([...scale378]).toHaveLength(1)

    // 阶段 2/3 新图集的穿搭分布
    expect(XIAO_XI_STAGE_ATLAS_LIST.filter((a) => a.stage === 2 && a.outfit === 'training')).toHaveLength(4)
    expect(XIAO_XI_STAGE_ATLAS_LIST.filter((a) => a.stage === 2 && a.outfit === 'review')).toHaveLength(4)
    expect(XIAO_XI_STAGE_ATLAS_LIST.filter((a) => a.stage === 2 && a.outfit === 'rest')).toHaveLength(2)
    expect(XIAO_XI_STAGE_ATLAS_LIST.filter((a) => a.stage === 2 && a.outfit === 'sport')).toHaveLength(0)
    expect(getXiaoXiStageAtlas('focus_sport_8f')).not.toBeNull()
    expect(getXiaoXiStageAtlas('focus_rest_8f')).toBeNull()
    expect(getXiaoXiStageAtlas('sad_sport_4f')).toBeNull()
  })

  it('47 张 PNG 全部存在、8bit RGBA 真透明，尺寸与 columns×cellWidth / rows×cellHeight 一致', () => {
    for (const atlas of XIAO_XI_STAGE_ATLAS_LIST) {
      const path = spritePath(atlas.url)
      expect(existsSync(path), `${atlas.id} missing`).toBe(true)
      const ihdr = readPngIhdr(path)
      expect(ihdr.bitDepth, atlas.id).toBe(8)
      expect(ihdr.colorType, atlas.id).toBe(6)
      expect(ihdr.width, atlas.id).toBe(atlas.columns * atlas.cellWidth)
      expect(ihdr.height, atlas.id).toBe(atlas.rows * atlas.cellHeight)
    }
  })

  it('wave_transition 拆为起手 F0 / 收尾 F1 子片段，并保留既有 waveTransitionFrame 窗口', () => {
    for (const outfit of ['sport', 'training', 'review', 'rest'] as const) {
      const atlas = getXiaoXiStageAtlas(`wave_transition_${outfit}_2f`)!
      expect(atlas.clips?.windup?.frameIndices).toEqual([0])
      expect(atlas.clips?.followThrough?.frameIndices).toEqual([1])
      expect(resolveXiaoXiStageAtlasClipFrameIndices(atlas, 'windup')).toEqual([0])
      expect(resolveXiaoXiStageAtlasClipFrameIndices(atlas, 'followThrough')).toEqual([1])
      expect(resolveXiaoXiStageAtlasFrameRect(atlas, resolveXiaoXiStageAtlasFrameSourceIndex(atlas, 0, 'windup')!))
        .toMatchObject({ sx: 0, sy: 0, sw: 192, sh: 448 })
      expect(resolveXiaoXiStageAtlasFrameRect(atlas, resolveXiaoXiStageAtlasFrameSourceIndex(atlas, 0, 'followThrough')!))
        .toMatchObject({ sx: 192, sy: 0, sw: 192, sh: 448 })
    }
  })

  it('start_stop 拆为 start_l / stop_l / start_r / stop_r 四个 2 帧子片段，切片行优先且各 100ms', () => {
    expect(XIAO_XI_START_STOP_CLIP_IDS).toEqual(['start_l', 'stop_l', 'start_r', 'stop_r'])
    for (const outfit of ['sport', 'training', 'review', 'rest'] as const) {
      const atlas = resolveXiaoXiStageStartStopAtlas(outfit)!
      expect(atlas.id).toBe(`start_stop_${outfit}_8f`)
      expect(atlas.frameLabels).toEqual(XIAO_XI_START_STOP_FRAME_LABELS)
      expect(atlas.frameLabels).toEqual([
        'start_l_01', 'start_l_02', 'stop_l_01', 'stop_l_02',
        'start_r_01', 'start_r_02', 'stop_r_01', 'stop_r_02',
      ])
      expect(resolveXiaoXiStageAtlasClipFrameIndices(atlas, 'start_l')).toEqual([0, 1])
      expect(resolveXiaoXiStageAtlasClipFrameIndices(atlas, 'stop_l')).toEqual([2, 3])
      expect(resolveXiaoXiStageAtlasClipFrameIndices(atlas, 'start_r')).toEqual([4, 5])
      expect(resolveXiaoXiStageAtlasClipFrameIndices(atlas, 'stop_r')).toEqual([6, 7])
      expect(resolveXiaoXiStageAtlasClip(atlas, 'start_l')).toMatchObject({ fps: 10, loop: false })

      const expectedRects: Record<string, Array<{ sx: number; sy: number }>> = {
        start_l: [{ sx: 0, sy: 0 }, { sx: 336, sy: 0 }],
        stop_l: [{ sx: 672, sy: 0 }, { sx: 1008, sy: 0 }],
        start_r: [{ sx: 0, sy: 378 }, { sx: 336, sy: 378 }],
        stop_r: [{ sx: 672, sy: 378 }, { sx: 1008, sy: 378 }],
      }
      for (const clipId of XIAO_XI_START_STOP_CLIP_IDS) {
        for (const step of [0, 1]) {
          const source = resolveXiaoXiStageAtlasFrameSourceIndex(atlas, step, clipId)!
          const rect = resolveXiaoXiStageAtlasFrameRect(atlas, source)
          expect({ sx: rect.sx, sy: rect.sy, sw: rect.sw, sh: rect.sh }).toEqual({
            ...expectedRects[clipId]![step], sw: 336, sh: 378,
          })
        }
        // 2 帧 @10fps：0ms → step0，100ms → step1，200ms 播完
        expect(resolveXiaoXiStageAtlasClipPlayback(atlas, clipId, 0)).toMatchObject({ step: 0, done: false })
        expect(resolveXiaoXiStageAtlasClipPlayback(atlas, clipId, 99)).toMatchObject({ step: 0, done: false })
        expect(resolveXiaoXiStageAtlasClipPlayback(atlas, clipId, 100)).toMatchObject({ step: 1, done: false })
        expect(resolveXiaoXiStageAtlasClipPlayback(atlas, clipId, 199)).toMatchObject({ step: 1, done: false })
        expect(resolveXiaoXiStageAtlasClipPlayback(atlas, clipId, 200)).toMatchObject({ step: 1, done: true })
      }
      expect(resolveXiaoXiStageAtlasFrameSourceIndex(atlas, 2, 'start_l')).toBeNull()
    }
  })

  it('run_l / run_r 固定 8 帧帧序（左脚触地→缓冲→蹬地→腾空→右脚触地→缓冲→蹬地→腾空），统一 baselineY=369', () => {
    expect(XIAO_XI_RUN_FRAME_LABELS).toEqual([
      'left_contact', 'left_cushion', 'left_push', 'left_flight',
      'right_contact', 'right_cushion', 'right_push', 'right_flight',
    ])
    for (const outfit of ['sport', 'training', 'review', 'rest'] as const) {
      const left = resolveXiaoXiStageGaitAtlas('run', outfit, -1)!
      const right = resolveXiaoXiStageGaitAtlas('run', outfit, 1)!
      expect(left.id).toBe(`run_l_${outfit}_8f`)
      expect(right.id).toBe(`run_r_${outfit}_8f`)
      expect(left.url).not.toBe(right.url)
      for (const atlas of [left, right]) {
        expect(Array.from(atlas.frameIndices)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
        expect(atlas.frameLabels).toEqual(XIAO_XI_RUN_FRAME_LABELS)
        expect(atlas.airborneFrameIndices).toEqual([3, 7])
        expect(atlas.columns).toBe(4)
        expect(atlas.rows).toBe(2)
        expect(atlas.fps).toBe(12)
        // 帧序严格按 0..7 循环（10–12fps）
        expect(resolveXiaoXiStageAtlasClipPlayback(atlas, null, 0).sourceFrameIndex).toBe(0)
        expect(resolveXiaoXiStageAtlasClipPlayback(atlas, null, 1000 / atlas.fps + 1).sourceFrameIndex).toBe(1)
        expect(resolveXiaoXiStageAtlasClipPlayback(atlas, null, (3.1 * 1000) / atlas.fps).sourceFrameIndex).toBe(3)
        expect(resolveXiaoXiStageAtlasClipPlayback(atlas, null, (4.1 * 1000) / atlas.fps).sourceFrameIndex).toBe(4)
        expect(resolveXiaoXiStageAtlasClipPlayback(atlas, null, (7.1 * 1000) / atlas.fps).sourceFrameIndex).toBe(7)
        expect(resolveXiaoXiStageAtlasClipPlayback(atlas, null, (8.1 * 1000) / atlas.fps).sourceFrameIndex).toBe(0)
        // 腾空帧（3/7）不单独改基线：统一按单格 baselineY=369 对齐，保留素材预抬高的 3px
        for (const frame of [0, 1, 2, 3, 4, 5, 6, 7]) {
          expect(resolveXiaoXiStageAtlasFrameBaselineY(atlas, frame)).toBe(369)
        }
        // 行优先切片：上排 F1–F4（y=0），下排 F5–F8（y=378）
        expect(resolveXiaoXiStageAtlasFrameRect(atlas, 3)).toMatchObject({ sx: 1008, sy: 0, sw: 336, sh: 378 })
        expect(resolveXiaoXiStageAtlasFrameRect(atlas, 4)).toMatchObject({ sx: 0, sy: 378, sw: 336, sh: 378 })
        expect(resolveXiaoXiStageAtlasFrameRect(atlas, 7)).toMatchObject({ sx: 1008, sy: 378, sw: 336, sh: 378 })
      }
    }
  })

  it('阶段 4a 行走补间按朝向选 walk_l / walk_r，转身补间按方向正/反序切片', () => {
    for (const outfit of ['sport', 'training', 'review', 'rest'] as const) {
      const left = resolveXiaoXiStageGaitAtlas('walk_inbetween', outfit, -1)!
      const right = resolveXiaoXiStageGaitAtlas('walk_inbetween', outfit, 1)!
      expect(left.id).toBe(`walk_l_${outfit}_inbetween_4f`)
      expect(right.id).toBe(`walk_r_${outfit}_inbetween_4f`)
      expect(left.fps).toBe(8)
      expect(left.loop).toBe(true)
      expect(left.frameIndices).toEqual([0, 1, 2, 3])

      const turn = resolveXiaoXiStageTurnAtlas(outfit)!
      expect(turn.id).toBe(`turn_${outfit}_inbetween_4f`)
      expect(turn.clips?.turn_r2l?.frameIndices).toEqual([0, 1, 2, 3])
      expect(turn.clips?.turn_l2r?.frameIndices).toEqual([3, 2, 1, 0])
      expect(resolveXiaoXiTurnAtlasStep(turn, 'rightToLeft', 0).sourceFrameIndex).toBe(0)
      expect(resolveXiaoXiTurnAtlasStep(turn, 'rightToLeft', 0.26).sourceFrameIndex).toBe(1)
      expect(resolveXiaoXiTurnAtlasStep(turn, 'rightToLeft', 0.99).sourceFrameIndex).toBe(3)
      expect(resolveXiaoXiTurnAtlasStep(turn, 'leftToRight', 0).sourceFrameIndex).toBe(3)
      expect(resolveXiaoXiTurnAtlasStep(turn, 'leftToRight', 0.51).sourceFrameIndex).toBe(1)
      expect(resolveXiaoXiTurnAtlasStep(turn, 'leftToRight', 1).sourceFrameIndex).toBe(0)
    }
  })

  it('行动流库的阶段 2/3 穿搭变体：几何、baselineY、帧数与阶段图集一致，缺失不跨装回退', () => {
    expect(validateXiaoXiActionLibrary()).toEqual([])
    const neutralTraining = resolveXiaoXiActionVariant(XIAO_XI_ACTION_LIBRARY.neutral_wave, 'training')
    expect(neutralTraining).toMatchObject({
      sprite: './characters/xiaoxi/actions/neutral_wave_training_4f.png',
      frameWidth: 336,
      frameHeight: 756,
      frameCount: 4,
      cols: 4,
      rows: 1,
      baselineY: 714,
      layout: 'grid',
    })
    expect(neutralTraining.visualHeightRatio).toBeCloseTo(XIAO_XI_STAGE_336X756_DISPLAY_SCALE, 10)
    // sport 保持既有专图与几何（不被 714 基线污染）
    const neutralSport = resolveXiaoXiActionVariant(XIAO_XI_ACTION_LIBRARY.neutral_wave, 'sport')
    expect(neutralSport).toBe(XIAO_XI_ACTION_LIBRARY.neutral_wave)
    expect(neutralSport.baselineY).toBeUndefined()
    expect(neutralSport.sprite).toBe('./characters/xiaoxi/actions/neutral_wave_4f.png')
    // rest 的 neutral_wave / happy 保持旧资源，不生成新变体
    expect((XIAO_XI_ACTION_LIBRARY.neutral_wave.outfitVariants as Record<string, unknown> | undefined)?.rest).toBeUndefined()
    expect((XIAO_XI_ACTION_LIBRARY.happy.outfitVariants as Record<string, unknown> | undefined)?.rest).toBeUndefined()
    expect(XIAO_XI_ACTION_LIBRARY.angry_pout.outfitVariants?.rest?.sprite).toBe('./characters/xiaoxi/actions/angry_pout_rest_4f.png')
    expect(XIAO_XI_ACTION_LIBRARY.sad.outfitVariants?.rest?.sprite).toBe('./characters/xiaoxi/actions/sad_rest_4f.png')

    // cheer：sport 保持 192×448 旧专图；training/review 变为 336×378 4×2 新图集
    const cheerSport = resolveXiaoXiActionVariant(XIAO_XI_ACTION_LIBRARY.cheer, 'sport')
    expect(cheerSport.frameWidth).toBe(192)
    expect(cheerSport.frameHeight).toBe(448)
    expect(cheerSport.baselineY).toBeUndefined()
    for (const outfit of ['training', 'review'] as const) {
      const cheer = resolveXiaoXiActionVariant(XIAO_XI_ACTION_LIBRARY.cheer, outfit)
      expect(cheer).toMatchObject({
        sprite: `./characters/xiaoxi/actions/cheer_${outfit}_8f.png`,
        frameWidth: 336,
        frameHeight: 378,
        frameCount: 8,
        cols: 4,
        rows: 2,
        baselineY: 369,
        layout: 'grid',
      })
      expect(cheer.fps).toBeCloseTo(1000 / 180, 10)
    }
    expect(resolveXiaoXiActionVariant(XIAO_XI_ACTION_LIBRARY.focus, 'sport').sprite).toBe('./characters/xiaoxi/actions/focus_sport_8f.png')
    expect(resolveXiaoXiActionVariant(XIAO_XI_ACTION_LIBRARY.focus, 'review').sprite).toBe('./characters/xiaoxi/actions/focus_review_8f.png')

    // 声明了当前穿搭变体但图未加载时返回 null（回退程序化姿态），不得落到其他穿搭基础图
    const baseImage = {} as HTMLImageElement
    const trainingImage = {} as HTMLImageElement
    const loaded = {
      images: { neutral_wave: baseImage },
      outfitImages: { neutral_wave: { training: trainingImage } },
    }
    expect(resolveLoadedXiaoXiActionImageForAction(loaded, 'neutral_wave', XIAO_XI_ACTION_LIBRARY.neutral_wave, 'training')).toBe(trainingImage)
    expect(resolveLoadedXiaoXiActionImageForAction(loaded, 'neutral_wave', XIAO_XI_ACTION_LIBRARY.neutral_wave, 'review')).toBeNull()
    expect(resolveLoadedXiaoXiActionImageForAction(loaded, 'neutral_wave', XIAO_XI_ACTION_LIBRARY.neutral_wave, 'sport')).toBe(baseImage)
  })

  it('显式 baselineY 的绘制矩形与 drawImage：脚底对齐场景落点，不把 756/378 格底强行贴脚底', () => {
    const anchor = { x: 640, y: 712 }
    const visualSize = 128
    const emotion = resolveXiaoXiActionVariant(XIAO_XI_ACTION_LIBRARY.neutral_wave, 'training')
    const draw = computeXiaoXiActionDrawRect(anchor, visualSize, emotion)
    expect(draw.top + 714 * draw.scale).toBeCloseTo(anchor.y, 8)
    expect(draw.footBaselineY).toBeCloseTo(anchor.y, 8)
    // 756 格底比 714 基线低 42 源 px × scale
    expect(draw.top + draw.height - anchor.y).toBeCloseTo(42 * draw.scale, 8)

    const cheer = resolveXiaoXiActionVariant(XIAO_XI_ACTION_LIBRARY.cheer, 'training')
    const cheerDraw = computeXiaoXiActionDrawRect(anchor, visualSize, cheer)
    expect(cheerDraw.top + 369 * cheerDraw.scale).toBeCloseTo(anchor.y, 8)
    expect(cheerDraw.width).toBeCloseTo(visualSize * XIAO_XI_STAGE_336X378_DISPLAY_SCALE * (336 / 378), 8)

    const emotionCtx = createMockContext()
    const emotionResult = drawXiaoXiActionFrame(emotionCtx.ctx, {
      image: {} as CanvasImageSource,
      action: emotion,
      frameIndex: 1,
      anchor: { x: 100, y: 200 },
      visualSize,
      canvasPixelWidth: 1280,
      canvasPixelHeight: 720,
      dpr: 1,
      outfitId: 'training',
      clearBeforeDraw: false,
      reducedMotion: true,
    })
    expect(emotionResult.source).toMatchObject({ sx: 336, sy: 0, sw: 336, sh: 756 })
    expect(emotionResult.footBaselineY).toBeCloseTo(200, 8)
    expect(emotionCtx.drawImages[0]).toEqual([
      expect.anything(), 336, 0, 336, 756, -168, -714, 336, 756,
    ])

    const cheerCtx = createMockContext()
    const cheerResult = drawXiaoXiActionFrame(cheerCtx.ctx, {
      image: {} as CanvasImageSource,
      action: cheer,
      frameIndex: 4,
      anchor: { x: 100, y: 200 },
      visualSize,
      canvasPixelWidth: 1280,
      canvasPixelHeight: 720,
      dpr: 1,
      outfitId: 'training',
      clearBeforeDraw: false,
      reducedMotion: true,
    })
    expect(cheerResult.source).toMatchObject({ sx: 0, sy: 378, sw: 336, sh: 378 })
    expect(cheerResult.footBaselineY).toBeCloseTo(200, 8)
    expect(cheerCtx.drawImages[0]).toEqual([
      expect.anything(), 0, 378, 336, 378, -168, -369, 336, 378,
    ])
  })
})

it('升级表只选择实际交付的 24 个同格型变体，保持旧路径可回退', () => {
  const selected = XIAO_XI_STAGE_ATLAS_LIST.filter(a => preferredXiaoXiSheet(a.url) !== a.url)
  expect(selected).toHaveLength(24)
  for (const sheet of selected) {
    const path = preferredXiaoXiSheet(sheet.url)
    expect(preferredXiaoXiSheet(path)).toBe(path)
    expect(readPngIhdr(spritePath(path))).toEqual(readPngIhdr(spritePath(sheet.url)))
  }
  expect(preferredXiaoXiSheet('wave_training_8f.png')).toBe('wave_training_8f.png')
  expect(preferredXiaoXiSheet('focus_rest_8f.png')).toBe('focus_rest_8f.png')
  expect([...XIAO_XI_WAVE_WITH_EDGES].sort()).toEqual([0,1,2,3,4,5,6,7])
})

it('返图优先，保留各自的 v2 与原版回退链', () => {
  for (const name of ['run_l_sport_8f','run_r_sport_8f','run_r_review_8f','run_l_rest_8f','run_r_rest_8f',
    'wave_transition_training_2f','wave_transition_sport_2f','wave_sport_8f','remind_rest_8f']) {
    const path = './characters/xiaoxi/actions/' + name + '.png'
    const variants = xiaoXiSheetCandidates(path)
    expect(variants[0]).toMatch(/_fixed_|_unified|_v3_/)
    expect(variants[variants.length - 1]).toBe(path)
    expect(variants).toContain(preferredXiaoXiSheet(path))
    expect(readPngIhdr(spritePath(variants[0]))).toEqual(readPngIhdr(spritePath(path)))
  }
})
