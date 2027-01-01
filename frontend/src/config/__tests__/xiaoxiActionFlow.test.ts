import { XIAO_XI_REMIND, XIAO_XI_WAVE_TRANSITION, waveTransitionFrame } from '@/config/xiaoxiActionFlow'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  XIAO_XI_ACTION_COOLDOWN_MS,
  XIAO_XI_ACTION_FLOW_IDS,
  XIAO_XI_ACTION_IDLE_STATE,
  XIAO_XI_ACTION_LIBRARY,
  XIAO_XI_ACTION_LIBRARY_LIST,
  XIAO_XI_ACTION_IDLE_CONTENT_RATIO,
  XIAO_XI_WAVE_TRANSITION_MS,
  XIAO_XI_HEADPAT_FRAME_COUNT,
  XIAO_XI_HEADPAT_FRAME_HEIGHT,
  XIAO_XI_HEADPAT_FRAME_WIDTH,
  XIAO_XI_HEADPAT_STANDING_CONTENT_HEIGHT,
  XIAO_XI_ACTION_MAX_DELTA_MS,
  XIAO_XI_ACTION_NEUTRAL,
  XIAO_XI_ACTION_VISUAL_HEIGHT_RATIO,
  computeXiaoXiActionDrawRect,
  getXiaoXiActionFlow,
  isXiaoXiActionFlowId,
  listXiaoXiActionSpritePaths,
  resolveXiaoXiActionDurationMs,
  resolveXiaoXiActionFrameCalibration,
  resolveXiaoXiActionFrameIndex,
  resolveXiaoXiActionFrameRect,
  resolveXiaoXiActionSpriteForOutfit,
  resolveXiaoXiActionSpriteUrl,
  resolveXiaoXiActionTotalDurationMs,
  resolveXiaoXiActionTransitionMs,
  resolveXiaoXiActionVariant,
  resolveXiaoXiActionVisualHeightRatio,
  resolveXiaoXiHeadpatVisualHeightRatio,
  validateXiaoXiActionLibrary,
  type XiaoXiActionFlowConfig,
} from '@/config/xiaoxiActionFlow'

const PUBLIC_ROOT = resolve(process.cwd(), 'public')
const ACTIONS_ROOT = resolve(PUBLIC_ROOT, 'characters/xiaoxi/actions')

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

function resolveSpritePath(sprite: string): string {
  return resolve(PUBLIC_ROOT, sprite.replace(/^\.?\//, ''))
}

describe('小析行动流库：动作配置与角色资源清单', () => {
  it('注册七条行动流 neutral_wave / happy / angry_pout / sad / wave / focus / cheer 与 remind，字段与需求完全一致', () => {
    expect(XIAO_XI_ACTION_FLOW_IDS).toEqual(['neutral_wave', 'happy', 'angry_pout', 'sad', 'wave', 'focus', 'cheer', 'remind'])
    expect(XIAO_XI_ACTION_LIBRARY_LIST.map((item) => item.id)).toEqual(['neutral_wave', 'happy', 'angry_pout', 'sad', 'wave', 'focus', 'cheer', 'remind'])

    expect(XIAO_XI_ACTION_LIBRARY.neutral_wave).toMatchObject({
      id: 'neutral_wave',
      label: '轻柔招呼',
      sprite: './characters/xiaoxi/actions/neutral_wave_4f.png',
      visualHeightRatio: 1.096,
      contentHeight: 607,
      bottomPaddingPx: 0,
      footCenterOffsetX: -10,
      headCenterOffsetX: -3.5,
      layout: 'horizontal',
      frameWidth: 336,
      frameHeight: 756,
      frameCount: 4,
      fps: 4,
      loop: false,
      anchor: { x: 0.5, y: 1.0 },
      nextState: 'idle',
      tags: ['idle', 'wave', 'joy'],
    })

    expect(XIAO_XI_ACTION_LIBRARY.happy).toMatchObject({
      id: 'happy',
      label: '开心喜乐',
      sprite: './characters/xiaoxi/actions/happy_4f.png',
      visualHeightRatio: 1.165,
      contentHeight: 571,
      bottomPaddingPx: 0,
      footCenterOffsetX: -11.5,
      headCenterOffsetX: -5.5,
      layout: 'horizontal',
      frameWidth: 336,
      frameHeight: 756,
      frameCount: 4,
      fps: 4,
      loop: false,
      anchor: { x: 0.5, y: 1.0 },
      nextState: 'idle',
      tags: ['emotion', 'happy', 'joy', 'cheer', '喜', '乐'],
    })

    expect(XIAO_XI_ACTION_LIBRARY.angry_pout).toMatchObject({
      id: 'angry_pout',
      label: '认真提醒（可爱生气）',
      sprite: './characters/xiaoxi/actions/angry_pout_4f.png',
      visualHeightRatio: 1.044,
      contentHeight: 637,
      bottomPaddingPx: 0,
      footCenterOffsetX: -9.5,
      headCenterOffsetX: -3,
      layout: 'horizontal',
      frameWidth: 336,
      frameHeight: 756,
      frameCount: 4,
      fps: 4,
      loop: false,
      anchor: { x: 0.5, y: 1.0 },
      nextState: 'idle',
      tags: ['emotion', 'angry', 'remind', 'pout', '怒'],
    })

    expect(XIAO_XI_ACTION_LIBRARY.sad).toMatchObject({
      id: 'sad',
      label: '低落难过',
      sprite: './characters/xiaoxi/actions/sad_4f.png',
      visualHeightRatio: 1.016,
      contentHeight: 655,
      bottomPaddingPx: 0,
      footCenterOffsetX: -10,
      headCenterOffsetX: -1,
      layout: 'horizontal',
      frameWidth: 336,
      frameHeight: 756,
      frameCount: 4,
      fps: 4,
      loop: false,
      anchor: { x: 0.5, y: 1.0 },
      nextState: 'idle',
      tags: ['emotion', 'sad', 'comfort', '哀'],
    })

    expect(XIAO_XI_ACTION_LIBRARY.wave).toMatchObject({
      id: 'wave',
      label: '招手',
      sprite: './characters/xiaoxi/actions/wave_8f.png',
      outfitSprites: {
        sport: './characters/xiaoxi/actions/wave_sport_8f.png',
        training: './characters/xiaoxi/actions/wave_training_8f.png',
        review: './characters/xiaoxi/actions/wave_review_8f.png',
        rest: './characters/xiaoxi/actions/wave_rest_8f.png',
      },
      layout: 'horizontal',
      visualHeightRatio: 1.2437,
      contentHeight: 317,
      bottomPaddingPx: 0,
      footCenterOffsetX: -0.3,
      headCenterOffsetX: 1.9,
      frameWidth: 192,
      frameHeight: 448,
      frameCount: 8,
      fps: 6,
      loop: false,
      anchor: { x: 0.5, y: 1.0 },
      nextState: 'idle',
      tags: ['wave', 'greet', 'joy', '招手'],
    })
    expect(XIAO_XI_ACTION_LIBRARY.wave.transitionIn).toEqual({
      frameKey: 'idle_1',
      durationMs: 110,
      source: 'outfit',
    })
    // 四套穿搭均有 8 帧校准；底图统一修复版腿部朝向一致，f4/f5 头中心右偏（+8/+4.3）为招手自然姿态，
    // anchorOffsetX 锁定脚底中心（脚底是站立锚点），各帧脚底中心摆幅 ≤0.7px，无需过度补偿头部摆动。
    for (const packId of ['sport', 'training', 'review', 'rest'] as const) {
      const frames = XIAO_XI_ACTION_LIBRARY.wave.outfitFrameCalibration?.[packId]
      expect(frames).toHaveLength(8)
      expect(frames?.[4]?.headCenterOffsetX ?? 0).toBeGreaterThan(7.5)
      // 脚底中心逐帧锁定：footCenterOffsetX + anchorOffsetX 近似等于该穿搭 idle 基准（脚底不左右漂移）
      const footLock = frames?.map((f) => (f.footCenterOffsetX ?? 0) + (f.anchorOffsetX ?? 0)) ?? []
      const footLockRange = Math.max(...footLock) - Math.min(...footLock)
      expect(footLockRange).toBeLessThanOrEqual(1.0)
      // 任意帧脚底底边（-bottomPaddingPx + anchorOffsetY）统一对齐到 1.8 源 px 的 idle 基线补偿
      for (const frame of frames ?? []) {
        expect((frame.anchorOffsetY ?? 0) - (frame.bottomPaddingPx ?? 0)).toBeCloseTo(1.8, 5)
      }
    }

    expect(XIAO_XI_ACTION_LIBRARY.cheer).toMatchObject({
      id: 'cheer',
      label: '元气应援',
      sprite: './characters/xiaoxi/actions/cheer_8f.png',
      visualHeightRatio: 1.146,
      contentHeight: 344,
      bottomPaddingPx: 0,
      footCenterOffsetX: 0.5,
      headCenterOffsetX: 1,
      layout: 'horizontal',
      frameWidth: 192,
      frameHeight: 448,
      frameCount: 8,
      fps: 1000 / 180,
      loop: false,
      anchor: { x: 0.5, y: 1.0 },
      nextState: 'idle',
      tags: ['emotion', 'cheer', 'pompom', 'joy', '应援', '花球', '点赞', '挥手'],
    })

    expect(XIAO_XI_ACTION_IDLE_STATE).toBe('idle')
    expect(XIAO_XI_ACTION_COOLDOWN_MS).toBe(350)
    expect(XIAO_XI_ACTION_MAX_DELTA_MS).toBe(50)
    expect(isXiaoXiActionFlowId('neutral_wave')).toBe(true)
    expect(isXiaoXiActionFlowId('happy')).toBe(true)
    expect(isXiaoXiActionFlowId('angry_pout')).toBe(true)
    expect(isXiaoXiActionFlowId('sad')).toBe(true)
    expect(isXiaoXiActionFlowId('wave')).toBe(true)
    expect(isXiaoXiActionFlowId('cheer')).toBe(true)
    expect(isXiaoXiActionFlowId('walk')).toBe(false)
    expect(getXiaoXiActionFlow('happy')?.fps).toBe(4)
    expect(getXiaoXiActionFlow('sad')?.fps).toBe(4)
    expect(getXiaoXiActionFlow('wave')?.frameCount).toBe(8)
    expect(getXiaoXiActionFlow('wave')?.fps).toBe(6)
    expect(getXiaoXiActionFlow('cheer')?.frameCount).toBe(8)
    expect(getXiaoXiActionFlow('cheer')?.fps).toBeCloseTo(1000 / 180, 10)
    expect(getXiaoXiActionFlow('cheer')?.loop).toBe(false)
    expect(getXiaoXiActionFlow('unknown')).toBeNull()
    expect(validateXiaoXiActionLibrary()).toEqual([])
  })

  it('中立站姿参考资源 neutral_3quarter 保留在角色资源清单中', () => {
    expect(XIAO_XI_ACTION_NEUTRAL).toEqual({
      id: 'neutral_3quarter',
      label: '中立站姿（微侧 3/4）',
      sprite: './characters/xiaoxi/actions/neutral_3quarter.png',
      width: 864,
      height: 1152,
      anchor: { x: 0.5, y: 1.0 },
      tags: ['neutral', 'reference', 'idle'],
    })
  })

  it('七张基础 PNG 与 4 张 wave 服装变体均存在、为 8bit RGBA 真透明，且尺寸与清单/单格严格一致', () => {
    const neutral = readPngIhdr(resolveSpritePath(XIAO_XI_ACTION_NEUTRAL.sprite))
    expect(neutral).toEqual({ width: 864, height: 1152, bitDepth: 8, colorType: 6 })

    for (const action of XIAO_XI_ACTION_LIBRARY_LIST) {
      const path = resolveSpritePath(action.sprite)
      expect(existsSync(path)).toBe(true)
      const ihdr = readPngIhdr(path)
      expect(ihdr.bitDepth).toBe(8)
      // PNG color type 6 = 真透明 RGBA（非索引色/无 alpha 假透明）
      expect(ihdr.colorType).toBe(6)
      // 整图 = 横向 frameCount 格等宽等高，无多余边距/跨格混排
      expect(ihdr.width).toBe(action.frameWidth * (action.cols ?? action.frameCount))
      expect(ihdr.height).toBe(action.frameHeight * (action.rows ?? 1))
      expect(ihdr.width / (action.cols ?? action.frameCount)).toBe(action.frameWidth)

      // 阶段 2/3 穿搭专属变体：存在、8bit RGBA，尺寸与合并后的有效几何一致。
      for (const [outfitId, variant] of Object.entries(action.outfitVariants ?? {})) {
        if (!variant) continue
        const variantPath = resolveSpritePath(variant.sprite)
        expect(existsSync(variantPath), `${action.id}.${outfitId} sprite missing`).toBe(true)
        const variantIhdr = readPngIhdr(variantPath)
        expect(variantIhdr.bitDepth).toBe(8)
        expect(variantIhdr.colorType).toBe(6)
        const effective = resolveXiaoXiActionVariant(action, outfitId)
        expect(variantIhdr.width).toBe(effective.frameWidth * (effective.cols ?? effective.frameCount))
        expect(variantIhdr.height).toBe(effective.frameHeight * (effective.rows ?? 1))
      }
    }

    // 行动流按服装变体（outfitSprites）：必须与基础 sprite 同规格（8 帧 192×448 RGBA）
    for (const [actionId, sprite] of Object.entries(XIAO_XI_ACTION_LIBRARY.wave.outfitSprites)) {
      const path = resolveSpritePath(sprite)
      expect(existsSync(path), `wave outfitSprite ${actionId} missing`).toBe(true)
      const ihdr = readPngIhdr(path)
      expect(ihdr).toEqual({ width: 1536, height: 448, bitDepth: 8, colorType: 6 })
    }
  })

  it('wave 按当前服装解析对应变体，未命中回退基础图；资源路径包含全部变体', () => {
    for (const outfit of ['sport', 'training', 'review', 'rest'] as const) {
      expect(resolveXiaoXiActionSpriteForOutfit(XIAO_XI_ACTION_LIBRARY.wave, outfit)).toBe(
        `./characters/xiaoxi/actions/wave_${outfit}_8f.png`,
      )
    }
    expect(resolveXiaoXiActionSpriteForOutfit(XIAO_XI_ACTION_LIBRARY.wave, 'unknown')).toBe(
      './characters/xiaoxi/actions/wave_8f.png',
    )
    expect(resolveXiaoXiActionSpriteForOutfit(XIAO_XI_ACTION_LIBRARY.wave, null)).toBe(
      './characters/xiaoxi/actions/wave_8f.png',
    )
    expect(listXiaoXiActionSpritePaths(XIAO_XI_ACTION_LIBRARY.wave)).toEqual([
      './characters/xiaoxi/actions/wave_8f.png',
      './characters/xiaoxi/actions/wave_sport_8f.png',
      './characters/xiaoxi/actions/wave_training_8f.png',
      './characters/xiaoxi/actions/wave_review_8f.png',
      './characters/xiaoxi/actions/wave_rest_8f.png',
      ...Object.values(XIAO_XI_WAVE_TRANSITION.outfitSprites),
    ])
  })

  it('按行优先切片，越界夹紧不跨格', () => {
    for (const action of XIAO_XI_ACTION_LIBRARY_LIST) {
      const expectedSx = Array.from({ length: action.frameCount }, (_, index) => (index % (action.cols ?? action.frameCount)) * action.frameWidth)
      const rects = Array.from({ length: action.frameCount }, (_, index) =>
        resolveXiaoXiActionFrameRect(action, index),
      )
      expect(rects.map((rect) => rect.sx)).toEqual(expectedSx)
      expect(rects.map((rect) => rect.sx + rect.sw / 2)).toEqual(
        expectedSx.map((sx) => sx + action.frameWidth / 2),
      )
      for (const rect of rects) {
        expect(rect.sy).toBe(Math.floor(rect.frameIndex / (action.cols ?? action.frameCount)) * action.frameHeight)
        expect(rect.sw).toBe(action.frameWidth)
        expect(rect.sh).toBe(action.frameHeight)
        expect(rect.sx + rect.sw).toBeLessThanOrEqual(action.frameWidth * action.frameCount)
      }
      // 越界下标夹紧到首/末帧，绝不采样到相邻格或画布外
      expect(resolveXiaoXiActionFrameRect(action, -3).frameIndex).toBe(0)
      expect(resolveXiaoXiActionFrameRect(action, 99)).toMatchObject({
        sx: ((action.cols ?? action.frameCount) - 1) * action.frameWidth,
        sw: action.frameWidth,
        frameIndex: action.frameCount - 1,
      })
      expect(resolveXiaoXiActionFrameRect(action, Number.NaN).frameIndex).toBe(0)
    }
  })

  it('底部中心锚点 {0.5,1.0} + 单一等比缩放：脚底贴基线、宽高比保持单格比例不变形', () => {
    const anchor = { x: 640, y: 712 }
    const visualSize = 128
    for (const action of XIAO_XI_ACTION_LIBRARY_LIST) {
      const draw = computeXiaoXiActionDrawRect(anchor, visualSize, action)
      const ratio = action.visualHeightRatio ?? XIAO_XI_ACTION_VISUAL_HEIGHT_RATIO
      expect(draw.height).toBeCloseTo(visualSize * ratio, 6)
      expect(draw.width / draw.height).toBeCloseTo(action.frameWidth / action.frameHeight, 10)
      // 底边中心 = 场景落点（脚底对齐地面基线）；显式 baselineY（如 714 / 369）时按基线行对齐。
      expect(draw.left + draw.width * 0.5).toBeCloseTo(anchor.x, 6)
      expect(draw.top + (action.baselineY ?? action.frameHeight) * draw.scale).toBeCloseTo(anchor.y, 6)
      if (action.baselineY === undefined) {
        expect(draw.top + draw.height * 1.0).toBeCloseTo(anchor.y, 6)
      }
      expect(draw.footBaselineY).toBeCloseTo(anchor.y, 6)
      // 同比例：scale 同时作用于源格宽高
      expect(draw.scale).toBeCloseTo(draw.width / action.frameWidth, 10)
      expect(draw.scale).toBeCloseTo(draw.height / action.frameHeight, 10)
      expect(draw.scale).toBeCloseTo((visualSize * ratio) / action.frameHeight, 10)
    }
  })

  it('帧时长/帧序：4 帧情绪动作均 4fps→1000ms、wave 6fps×8→约1333ms、cheer 180ms/帧→1440ms，非循环夹紧末帧', () => {
    expect(resolveXiaoXiActionDurationMs(XIAO_XI_ACTION_LIBRARY.neutral_wave)).toBeCloseTo(1000, 6)
    expect(resolveXiaoXiActionDurationMs(XIAO_XI_ACTION_LIBRARY.happy)).toBeCloseTo(1000, 6)
    expect(resolveXiaoXiActionDurationMs(XIAO_XI_ACTION_LIBRARY.angry_pout)).toBeCloseTo(1000, 6)
    expect(resolveXiaoXiActionDurationMs(XIAO_XI_ACTION_LIBRARY.sad)).toBeCloseTo(1000, 6)
    expect(resolveXiaoXiActionDurationMs(XIAO_XI_ACTION_LIBRARY.wave)).toBeCloseTo(8000 / 6, 6)
    // cheer 8 帧 × 180ms 播完结束
    expect(resolveXiaoXiActionDurationMs(XIAO_XI_ACTION_LIBRARY.cheer)).toBeCloseTo(1440, 6)
    expect(resolveXiaoXiActionDurationMs({ frameCount: 4, fps: 8, loop: true })).toBeNull()

    // 4fps：每帧 250ms
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.neutral_wave, 0)).toBe(0)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.neutral_wave, 249)).toBe(0)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.neutral_wave, 250)).toBe(1)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.neutral_wave, 500)).toBe(2)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.neutral_wave, 750)).toBe(3)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.neutral_wave, 5000)).toBe(3)

    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.happy, 0)).toBe(0)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.happy, 249)).toBe(0)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.happy, 250)).toBe(1)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.happy, 500)).toBe(2)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.happy, 750)).toBe(3)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.happy, 9999)).toBe(3)

    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.sad, 0)).toBe(0)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.sad, 249)).toBe(0)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.sad, 250)).toBe(1)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.sad, 750)).toBe(3)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.sad, 9999)).toBe(3)

    // wave 6fps：每帧约 166.7ms，8 帧共约 1333ms
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.wave, 0)).toBe(0)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.wave, 166)).toBe(0)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.wave, 167)).toBe(1)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.wave, 1166)).toBe(6)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.wave, 1167)).toBe(7)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.wave, 1333)).toBe(7)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.wave, 9999)).toBe(7)

    // cheer 180ms/帧 单次：180ms 切换，1440ms 后夹紧末帧
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.cheer, 0)).toBe(0)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.cheer, 179)).toBe(0)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.cheer, 181)).toBe(1)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.cheer, 1259)).toBe(6)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.cheer, 1260)).toBe(7)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.cheer, 1440)).toBe(7)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.cheer, 2000)).toBe(7)
  })

  it('站立身高一致性：每个行动流 站立帧内容占比 × visualHeightRatio = idle 基准 0.88，切回待机不跳尺寸', () => {
    // 各素材站立帧内容高（对 PNG alpha 通道实测，见 docs/evidence/xiaoxi-action-flow-20261231/style-consistency）：
    // neutral_wave f0/f3=607、happy f0/f3=571、angry_pout f0/f1/f3=637、sad f0/f3=655（格高 756）；
    // wave 底图统一版全帧 316–319、f0=317、cheer f0=344（格高 448）。idle 基准 = 穿搭 200 格内容高 176/200 = 0.88。
    const standingContentHeight: Record<string, number> = {
      neutral_wave: 607,
      happy: 571,
      angry_pout: 637,
      sad: 655,
      wave: 317,
      focus: 340,
      cheer: 344,
      remind: 340,
    }
    for (const action of XIAO_XI_ACTION_LIBRARY_LIST) {
      const contentH = standingContentHeight[action.id]
      expect(contentH, `missing standing content height for ${action.id}`).toBeDefined()
      const contentRatio = contentH! / action.frameHeight
      const ratio = action.visualHeightRatio ?? XIAO_XI_ACTION_VISUAL_HEIGHT_RATIO
      // 与 idle 站立身高（0.88 × visualSize）的偏差 ≤ 0.5%
      expect(contentRatio * ratio).toBeCloseTo(XIAO_XI_ACTION_IDLE_CONTENT_RATIO, 2)
      // 实际绘制结果验证：内容高 × scale = idle 内容高
      const draw = computeXiaoXiActionDrawRect({ x: 0, y: 0 }, 128, action)
      expect(contentH * draw.scale).toBeCloseTo(128 * XIAO_XI_ACTION_IDLE_CONTENT_RATIO, 1)
    }
  })

  it('摸摸头（headpat）雪碧图规格：4 套穿搭 3072×448 RGBA、16 格 192×448', () => {
    for (const outfit of ['sport', 'training', 'review', 'rest']) {
      const ihdr = readPngIhdr(resolve(PUBLIC_ROOT, `characters/xiaoxi/headpats/headpat_${outfit}.png`))
      expect(ihdr.width).toBe(XIAO_XI_HEADPAT_FRAME_WIDTH * XIAO_XI_HEADPAT_FRAME_COUNT)
      expect(ihdr.height).toBe(XIAO_XI_HEADPAT_FRAME_HEIGHT)
      expect(ihdr.colorType).toBe(6)
    }
    expect(XIAO_XI_HEADPAT_FRAME_COUNT).toBe(16)
  })

  it('摸摸头身高比例：可见站立身高 = 0.88 × visualSize，与 idle / 行动流基准一致', () => {
    // 站立帧内容高（alpha>10 实测）：sport/training 316、review/rest 317（格高 448）
    for (const [outfit, contentH] of Object.entries(XIAO_XI_HEADPAT_STANDING_CONTENT_HEIGHT)) {
      const ratio = resolveXiaoXiHeadpatVisualHeightRatio(outfit)
      const scale = (128 * ratio) / XIAO_XI_HEADPAT_FRAME_HEIGHT
      // 内容高 × scale = idle 内容高（128 × 0.88），偏差 ≤0.5%
      expect(contentH * scale).toBeCloseTo(128 * XIAO_XI_ACTION_IDLE_CONTENT_RATIO, 1)
      // 与 wave（1.2437）同源数量级，摸头结束切回待机不跳尺寸
      expect(ratio).toBeGreaterThan(1.2)
      expect(ratio).toBeLessThan(1.3)
    }
    // 未知穿搭回退 sport 值
    expect(resolveXiaoXiHeadpatVisualHeightRatio('unknown')).toBe(resolveXiaoXiHeadpatVisualHeightRatio('sport'))
    expect(resolveXiaoXiHeadpatVisualHeightRatio(null)).toBe(resolveXiaoXiHeadpatVisualHeightRatio('sport'))
  })

  it('基准校准元数据：336×756 内容高 572 精确补偿 ≈1.163；逐穿搭逐帧偏移与基线锁死', () => {
    // 任意 336×756 过渡/行动流素材（示例内容高 572px）必须落在 1.158–1.165 期望区间
    const transitionRatio = resolveXiaoXiActionVisualHeightRatio(572, 756)
    expect(transitionRatio).toBeCloseTo((0.88 * 756) / 572, 6)
    expect(transitionRatio).toBeGreaterThanOrEqual(1.158)
    expect(transitionRatio).toBeLessThanOrEqual(1.165)
    // 与 192×448 8 帧招手图切帧时，可见站立身高完全一致
    const waveRatio = resolveXiaoXiActionVisualHeightRatio(317, 448)
    expect(572 * ((128 * transitionRatio) / 756)).toBeCloseTo(128 * XIAO_XI_ACTION_IDLE_CONTENT_RATIO, 6)
    expect(317 * ((128 * waveRatio) / 448)).toBeCloseTo(128 * XIAO_XI_ACTION_IDLE_CONTENT_RATIO, 6)

    const wave = XIAO_XI_ACTION_LIBRARY.wave
    // 底图统一修复版：四套穿搭 f4 均贴底（无 bottomPaddingPx），anchorOffsetY 统一 1.8 源 px 与 idle 基线齐平
    expect(resolveXiaoXiActionFrameCalibration(wave, 4, 'review')).toMatchObject({
      bottomPaddingPx: 0,
      anchorOffsetY: 1.8,
    })
    const sport4 = resolveXiaoXiActionFrameCalibration(wave, 4, 'sport')
    const sport3 = resolveXiaoXiActionFrameCalibration(wave, 3, 'sport')
    // f4 头中心右偏约 +8px（招手自然姿态），但 anchorOffsetX 锁定脚底中心，不随头部摆动过度补偿
    expect(sport4.headCenterOffsetX).toBeGreaterThan(7.5)
    expect(sport4.anchorOffsetX).toBeCloseTo(sport3.anchorOffsetX, 5)
    // 未知穿搭回退基础图校准
    expect(resolveXiaoXiActionFrameCalibration(wave, 4, 'unknown').anchorOffsetX).toBe(sport4.anchorOffsetX)

    // 偏移以源帧 px 计，按同一 scale 换算到 CSS px：脚底基线 Y 同步移动但保持纯平移（不拉伸）
    const anchor = { x: 640, y: 712 }
    const base = computeXiaoXiActionDrawRect(anchor, 128, wave)
    const calibrated = computeXiaoXiActionDrawRect(anchor, 128, wave, {
      anchorOffsetX: sport4.anchorOffsetX,
      anchorOffsetY: sport4.anchorOffsetY,
    })
    expect(calibrated.scale).toBeCloseTo(base.scale, 10)
    expect(calibrated.width).toBeCloseTo(base.width, 10)
    expect(calibrated.height).toBeCloseTo(base.height, 10)
    expect(calibrated.left - base.left).toBeCloseTo(sport4.anchorOffsetX * base.scale, 8)
    expect(calibrated.footBaselineY - base.footBaselineY).toBeCloseTo(sport4.anchorOffsetY * base.scale, 8)
  })

  it('idle→wave 过渡缓冲：110ms（90–120 区间）+ 8 帧 6fps 约 1333ms 加收手共约 1553ms', () => {
    const wave = XIAO_XI_ACTION_LIBRARY.wave
    expect(XIAO_XI_WAVE_TRANSITION_MS).toBe(110)
    expect(resolveXiaoXiActionTransitionMs(wave)).toBe(110)
    expect(resolveXiaoXiActionDurationMs(wave)).toBeCloseTo(8000 / 6, 6)
    expect(resolveXiaoXiActionTotalDurationMs(wave)).toBeCloseTo(8000 / 6 + 220, 6)
    // 无过渡动作不受影响
    expect(resolveXiaoXiActionTransitionMs(XIAO_XI_ACTION_LIBRARY.neutral_wave)).toBe(0)
    expect(resolveXiaoXiActionTotalDurationMs(XIAO_XI_ACTION_LIBRARY.neutral_wave)).toBeCloseTo(1000, 6)
    // 配置校验拦截越界过渡时长与长度不匹配的逐帧校准
    const bad = {
      broken: {
        ...XIAO_XI_ACTION_LIBRARY.wave,
        id: 'broken',
        transitionIn: { frameKey: 'idle_1', durationMs: 300 },
        frameCalibration: [{ anchorOffsetX: 1 }],
      },
    }
    const errors = validateXiaoXiActionLibrary(bad as unknown as Record<string, XiaoXiActionFlowConfig>)
    expect(errors.some((msg) => msg.includes('transitionIn.durationMs'))).toBe(true)
    expect(errors.some((msg) => msg.includes('frameCalibration length'))).toBe(true)
  })

  it('sprite 路径拼接 BASE_URL，兼容子路径部署并去掉 ./ 前缀', () => {
    expect(resolveXiaoXiActionSpriteUrl('./characters/xiaoxi/actions/happy_4f.png', '/')).toBe(
      '/characters/xiaoxi/actions/happy_4f.png',
    )
    expect(resolveXiaoXiActionSpriteUrl('./characters/xiaoxi/actions/happy_4f.png', '/app/')).toBe(
      '/app/characters/xiaoxi/actions/happy_4f.png',
    )
  })

  it('配置校验能拦截未知布局/非法帧率/缺失 nextState 等错误', () => {
    const bad = {
      broken: {
        id: 'broken',
        label: '',
        sprite: '',
        layout: 'vertical' as unknown as XiaoXiActionFlowConfig['layout'],
        frameWidth: 0,
        frameHeight: 756,
        frameCount: 0,
        fps: 0,
        loop: false,
        anchor: { x: 2, y: 1 },
        nextState: 'ghost',
        tags: [],
      },
    }
    const errors = validateXiaoXiActionLibrary(bad)
    expect(errors.some((msg) => msg.includes('frameWidth'))).toBe(true)
    expect(errors.some((msg) => msg.includes('fps'))).toBe(true)
    expect(errors.some((msg) => msg.includes('anchor'))).toBe(true)
    expect(errors.some((msg) => msg.includes('nextState'))).toBe(true)
    expect(errors.some((msg) => msg.includes('layout'))).toBe(true)
  })
})

it('四套提醒与招手过渡 PNG 的网格、透明通道和两段时序正确', () => {
  for (const sheet of [XIAO_XI_REMIND, XIAO_XI_WAVE_TRANSITION]) {
    expect(Object.keys(sheet.outfitSprites).sort()).toEqual(['rest', 'review', 'sport', 'training'])
    for (const sprite of Object.values(sheet.outfitSprites)) {
      expect(readPngIhdr(resolveSpritePath(sprite))).toEqual({
        width: sheet.cols * sheet.cellWidth, height: sheet.rows * sheet.cellHeight, bitDepth: 8, colorType: 6,
      })
    }
  }
  expect(resolveXiaoXiActionFrameRect(XIAO_XI_REMIND, 4)).toMatchObject({ sx: 0, sy: 378 })
  expect(resolveXiaoXiActionFrameRect(XIAO_XI_REMIND, 7)).toMatchObject({ sx: 1008, sy: 378 })
  expect([329, 330, 549, 550].map(ms => resolveXiaoXiActionFrameIndex(XIAO_XI_REMIND, ms))).toEqual([2, 3, 3, 4])
  expect([0, 109, 110, 1443, 1444, 1553, 1554].map(waveTransitionFrame)).toEqual([0, 0, null, null, 1, 1, null])
})
