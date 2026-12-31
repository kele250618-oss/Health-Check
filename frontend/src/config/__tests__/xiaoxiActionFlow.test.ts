import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  XIAO_XI_ACTION_COOLDOWN_MS,
  XIAO_XI_ACTION_FLOW_IDS,
  XIAO_XI_ACTION_IDLE_STATE,
  XIAO_XI_ACTION_LIBRARY,
  XIAO_XI_ACTION_LIBRARY_LIST,
  XIAO_XI_ACTION_MAX_DELTA_MS,
  XIAO_XI_ACTION_NEUTRAL,
  XIAO_XI_ACTION_VISUAL_HEIGHT_RATIO,
  computeXiaoXiActionDrawRect,
  getXiaoXiActionFlow,
  isXiaoXiActionFlowId,
  resolveXiaoXiActionDurationMs,
  resolveXiaoXiActionFrameIndex,
  resolveXiaoXiActionFrameRect,
  resolveXiaoXiActionSpriteUrl,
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
  return resolve(PUBLIC_ROOT, sprite.replace(/^\.\//, ''))
}

describe('小析行动流库：动作配置与角色资源清单', () => {
  it('注册四条行动流 neutral_wave / happy / angry_pout / sad，字段与需求完全一致', () => {
    expect(XIAO_XI_ACTION_FLOW_IDS).toEqual(['neutral_wave', 'happy', 'angry_pout', 'sad'])
    expect(XIAO_XI_ACTION_LIBRARY_LIST.map((item) => item.id)).toEqual(['neutral_wave', 'happy', 'angry_pout', 'sad'])

    expect(XIAO_XI_ACTION_LIBRARY.neutral_wave).toEqual({
      id: 'neutral_wave',
      label: '轻柔招呼',
      sprite: './characters/xiaoxi/actions/neutral_wave_4f.png',
      layout: 'horizontal',
      frameWidth: 336,
      frameHeight: 756,
      frameCount: 4,
      fps: 5,
      loop: false,
      anchor: { x: 0.5, y: 1.0 },
      nextState: 'idle',
      tags: ['idle', 'wave', 'joy'],
    })

    expect(XIAO_XI_ACTION_LIBRARY.happy).toEqual({
      id: 'happy',
      label: '开心喜乐',
      sprite: './characters/xiaoxi/actions/happy_4f.png',
      layout: 'horizontal',
      frameWidth: 336,
      frameHeight: 756,
      frameCount: 4,
      fps: 6,
      loop: false,
      anchor: { x: 0.5, y: 1.0 },
      nextState: 'idle',
      tags: ['emotion', 'happy', 'joy', 'cheer', '喜', '乐'],
    })

    expect(XIAO_XI_ACTION_LIBRARY.angry_pout).toEqual({
      id: 'angry_pout',
      label: '认真提醒（可爱生气）',
      sprite: './characters/xiaoxi/actions/angry_pout_4f.png',
      layout: 'horizontal',
      frameWidth: 336,
      frameHeight: 756,
      frameCount: 4,
      fps: 5,
      loop: false,
      anchor: { x: 0.5, y: 1.0 },
      nextState: 'idle',
      tags: ['emotion', 'angry', 'remind', 'pout', '怒'],
    })

    expect(XIAO_XI_ACTION_LIBRARY.sad).toEqual({
      id: 'sad',
      label: '低落难过',
      sprite: './characters/xiaoxi/actions/sad_4f.png',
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

    expect(XIAO_XI_ACTION_IDLE_STATE).toBe('idle')
    expect(XIAO_XI_ACTION_COOLDOWN_MS).toBe(350)
    expect(XIAO_XI_ACTION_MAX_DELTA_MS).toBe(50)
    expect(isXiaoXiActionFlowId('neutral_wave')).toBe(true)
    expect(isXiaoXiActionFlowId('happy')).toBe(true)
    expect(isXiaoXiActionFlowId('angry_pout')).toBe(true)
    expect(isXiaoXiActionFlowId('sad')).toBe(true)
    expect(isXiaoXiActionFlowId('walk')).toBe(false)
    expect(getXiaoXiActionFlow('happy')?.fps).toBe(6)
    expect(getXiaoXiActionFlow('sad')?.fps).toBe(4)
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

  it('五张 PNG 均存在、为 8bit RGBA 真透明，且尺寸与清单/单格严格一致', () => {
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
      expect(ihdr.width).toBe(action.frameWidth * action.frameCount)
      expect(ihdr.height).toBe(action.frameHeight)
      expect(ihdr.width).toBe(1344)
      expect(ihdr.height).toBe(756)
      expect(ihdr.width / action.frameCount).toBe(action.frameWidth)
    }
  })

  it('严格按单格 336×756 横向切片：中线 x=168/504/840/1176，越界夹紧不跨格', () => {
    for (const action of XIAO_XI_ACTION_LIBRARY_LIST) {
      const rects = [0, 1, 2, 3].map((index) => resolveXiaoXiActionFrameRect(action, index))
      expect(rects.map((rect) => rect.sx)).toEqual([0, 336, 672, 1008])
      expect(rects.map((rect) => rect.sx + rect.sw / 2)).toEqual([168, 504, 840, 1176])
      for (const rect of rects) {
        expect(rect.sy).toBe(0)
        expect(rect.sw).toBe(336)
        expect(rect.sh).toBe(756)
        expect(rect.sx + rect.sw).toBeLessThanOrEqual(action.frameWidth * action.frameCount)
      }
      // 越界下标夹紧到首/末帧，绝不采样到相邻格或画布外
      expect(resolveXiaoXiActionFrameRect(action, -3).frameIndex).toBe(0)
      expect(resolveXiaoXiActionFrameRect(action, 99)).toMatchObject({ sx: 1008, sw: 336, frameIndex: 3 })
      expect(resolveXiaoXiActionFrameRect(action, Number.NaN).frameIndex).toBe(0)
    }
  })

  it('底部中心锚点 {0.5,1.0} + 单一等比缩放：脚底贴基线、宽高比保持 336:756 不变形', () => {
    const anchor = { x: 640, y: 712 }
    const visualSize = 128
    for (const action of XIAO_XI_ACTION_LIBRARY_LIST) {
      const draw = computeXiaoXiActionDrawRect(anchor, visualSize, action)
      expect(draw.height).toBeCloseTo(visualSize * XIAO_XI_ACTION_VISUAL_HEIGHT_RATIO, 6)
      expect(draw.width / draw.height).toBeCloseTo(336 / 756, 10)
      // 底边中心 = 场景落点（脚底对齐地面基线）
      expect(draw.left + draw.width * 0.5).toBeCloseTo(anchor.x, 6)
      expect(draw.top + draw.height * 1.0).toBeCloseTo(anchor.y, 6)
      expect(draw.footBaselineY).toBeCloseTo(anchor.y, 6)
      // 同比例：scale 同时作用于源格宽高
      expect(draw.scale).toBeCloseTo(draw.width / action.frameWidth, 10)
      expect(draw.scale).toBeCloseTo(draw.height / action.frameHeight, 10)
      expect(draw.scale).toBeCloseTo((visualSize * XIAO_XI_ACTION_VISUAL_HEIGHT_RATIO) / 756, 10)
    }
  })

  it('帧时长/帧序：neutral_wave 5fps→800ms、happy 6fps→666.7ms、angry_pout 5fps→800ms、sad 4fps→1000ms，非循环夹紧末帧', () => {
    expect(resolveXiaoXiActionDurationMs(XIAO_XI_ACTION_LIBRARY.neutral_wave)).toBeCloseTo(800, 6)
    expect(resolveXiaoXiActionDurationMs(XIAO_XI_ACTION_LIBRARY.happy)).toBeCloseTo(4000 / 6, 6)
    expect(resolveXiaoXiActionDurationMs(XIAO_XI_ACTION_LIBRARY.angry_pout)).toBeCloseTo(800, 6)
    expect(resolveXiaoXiActionDurationMs(XIAO_XI_ACTION_LIBRARY.sad)).toBeCloseTo(1000, 6)
    expect(resolveXiaoXiActionDurationMs({ frameCount: 4, fps: 8, loop: true })).toBeNull()

    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.neutral_wave, 0)).toBe(0)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.neutral_wave, 199)).toBe(0)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.neutral_wave, 200)).toBe(1)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.neutral_wave, 400)).toBe(2)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.neutral_wave, 600)).toBe(3)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.neutral_wave, 5000)).toBe(3)

    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.happy, 0)).toBe(0)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.happy, 166)).toBe(0)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.happy, 167)).toBe(1)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.happy, 500)).toBe(3)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.happy, 666.7)).toBe(3)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.happy, 9999)).toBe(3)

    // sad 4fps：每帧 250ms
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.sad, 0)).toBe(0)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.sad, 249)).toBe(0)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.sad, 250)).toBe(1)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.sad, 750)).toBe(3)
    expect(resolveXiaoXiActionFrameIndex(XIAO_XI_ACTION_LIBRARY.sad, 9999)).toBe(3)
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
