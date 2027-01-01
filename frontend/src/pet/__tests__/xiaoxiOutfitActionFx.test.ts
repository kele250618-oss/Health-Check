import { describe, expect, it } from 'vitest'
import type { LoadedXiaoXiOutfit } from '@/config/xiaoxiOutfits'
import {
  XIAO_XI_OUTFIT_ACTION_FRAME_COUNTS,
  XIAO_XI_OUTFIT_ACTION_LAYER_ORDER,
  XIAO_XI_OUTFIT_ACTION_POSE_KEYS,
  isXiaoXiOutfitFootLockedKind,
  resolveXiaoXiFixedActionSource,
  resolveXiaoXiOutfitActionLayerPlan,
  resolveXiaoXiOutfitActionPose,
  resolveXiaoXiOutfitActionSmoothPose,
  resolveXiaoXiOutfitFrameAnchorOffsetX,
  type XiaoXiOutfitActionKind,
} from '../xiaoxiOutfitActionFx'
import { drawXiaoXiOutfitActionFrame } from '../xiaoxiOutfitActionRenderer'

const ALL_KINDS: XiaoXiOutfitActionKind[] = [
  'neutral_wave',
  'happy',
  'angry_pout',
  'sad',
  'wave',
  'cheer',
  'focus',
  'relax',
  'sleep',
]

function createMockContext() {
  const calls: string[] = []
  const drawImages: Array<{ args: unknown[] }> = []
  const target: Record<string, unknown> = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
  }
  const ctx = new Proxy(target, {
    get(obj, prop) {
      if (prop === 'drawImage') {
        return (...args: unknown[]) => {
          calls.push('drawImage')
          drawImages.push({ args })
        }
      }
      if (prop === 'createLinearGradient') {
        return () => ({ addColorStop() {} })
      }
      if (prop in obj) return obj[prop as string]
      return (..._args: unknown[]) => {
        calls.push(String(prop))
      }
    },
    set(obj, prop, value) {
      obj[prop as string] = value
      return true
    },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, calls, drawImages }
}

function createOutfit(): LoadedXiaoXiOutfit {
  const frames: Record<string, { col: number; row: number }> = {
    idle_1: { col: 0, row: 0 },
    idle_3: { col: 1, row: 0 },
    lifted_1: { col: 2, row: 0 },
    lifted_2: { col: 3, row: 0 },
    lifted_3: { col: 4, row: 0 },
    lifted_4: { col: 5, row: 0 },
  }
  return {
    id: 'training',
    staticIdle: true,
    image: { width: 1600, height: 800 } as unknown as LoadedXiaoXiOutfit['image'],
    manifest: {
      outfitId: 'training',
      label: '训练装',
      spritesheet: 'assets/outfits/training/spritesheet_all.png',
      anchor: { x: 0.5, y: 1.0 },
      baselineY: 189,
      cellWidth: 200,
      cellHeight: 200,
      columns: 8,
      rows: 4,
      frameCount: 32,
      frames,
      animations: {},
    },
  }
}

describe('小析交互动作与当前穿搭一致性（固定素材服装匹配）', () => {
  it('运动装只使用运动装行动流精灵图，专注/放松/睡眠回退当前穿搭程序化', () => {
    expect(resolveXiaoXiFixedActionSource('sport', 'neutral_wave')).toEqual({
      type: 'actionSprite',
      spriteId: 'neutral_wave',
      frameCount: 4,
    })
    expect(resolveXiaoXiFixedActionSource('sport', 'happy')).toEqual({
      type: 'actionSprite',
      spriteId: 'happy',
      frameCount: 4,
    })
    expect(resolveXiaoXiFixedActionSource('sport', 'cheer')).toEqual({
      type: 'actionSprite',
      spriteId: 'cheer',
      frameCount: 8,
    })
    expect(resolveXiaoXiFixedActionSource('sport', 'wave')).toEqual({
      type: 'actionSprite',
      spriteId: 'wave',
      frameCount: 8,
    })
    expect(resolveXiaoXiFixedActionSource('sport', 'focus')).toEqual({
      type: 'actionSprite',
      spriteId: 'focus',
      frameCount: 8,
    })
    expect(resolveXiaoXiFixedActionSource('sport', 'relax')).toBeNull()
    expect(resolveXiaoXiFixedActionSource('sport', 'sleep')).toBeNull()
  })

  it('休息装沿用休息装整段图/睡眠/放松固定图，生气/难过改用阶段 2 新 4 帧图集', () => {
    expect(resolveXiaoXiFixedActionSource('rest', 'neutral_wave')).toEqual({
      type: 'legacySheet',
      sheet: 'wave',
      frameCount: 8,
    })
    expect(resolveXiaoXiFixedActionSource('rest', 'happy')).toEqual({
      type: 'legacySheet',
      sheet: 'cheer',
      frameCount: 8,
    })
    expect(resolveXiaoXiFixedActionSource('rest', 'wave')).toEqual({
      type: 'actionSprite',
      spriteId: 'wave',
      frameCount: 8,
    })
    expect(resolveXiaoXiFixedActionSource('rest', 'focus')).toEqual({
      type: 'legacySheet',
      sheet: 'analyze',
      frameCount: 8,
    })
    expect(resolveXiaoXiFixedActionSource('rest', 'relax')).toEqual({
      type: 'fixedSheet',
      sheet: 'relax',
    })
    expect(resolveXiaoXiFixedActionSource('rest', 'sleep')).toEqual({
      type: 'fixedSheet',
      sheet: 'sleep',
    })
    expect(resolveXiaoXiFixedActionSource('rest', 'angry_pout')).toEqual({
      type: 'actionSprite',
      spriteId: 'angry_pout',
      frameCount: 4,
    })
    expect(resolveXiaoXiFixedActionSource('rest', 'sad')).toEqual({
      type: 'actionSprite',
      spriteId: 'sad',
      frameCount: 4,
    })
  })

  it('训练装与复习装：四组情绪用阶段 2 新图集、专注/应援用阶段 3 新图集，放松/睡眠仍走当前穿搭程序化姿态', () => {
    for (const packId of ['training', 'review'] as const) {
      // wave 使用行动流库 wave.outfitSprites 中对应服装的 8 帧变体
      expect(resolveXiaoXiFixedActionSource(packId, 'wave')).toEqual({
        type: 'actionSprite',
        spriteId: 'wave',
        frameCount: 8,
      })
      for (const kind of ['neutral_wave', 'happy', 'angry_pout', 'sad'] as const) {
        expect(resolveXiaoXiFixedActionSource(packId, kind)).toEqual({
          type: 'actionSprite',
          spriteId: kind,
          frameCount: 4,
        })
      }
      for (const kind of ['cheer', 'focus'] as const) {
        expect(resolveXiaoXiFixedActionSource(packId, kind)).toEqual({
          type: 'actionSprite',
          spriteId: kind,
          frameCount: 8,
        })
      }
      expect(resolveXiaoXiFixedActionSource(packId, 'relax')).toBeNull()
      expect(resolveXiaoXiFixedActionSource(packId, 'sleep')).toBeNull()
    }
  })

  it('所有动作的每一帧只引用当前穿搭图集存在的帧键（idle/lifted）', () => {
    const allowed = new Set<string>(XIAO_XI_OUTFIT_ACTION_POSE_KEYS)
    for (const kind of ALL_KINDS) {
      const count = XIAO_XI_OUTFIT_ACTION_FRAME_COUNTS[kind]
      expect(count).toBeGreaterThan(0)
      for (let i = 0; i < count; i++) {
        const pose = resolveXiaoXiOutfitActionPose(kind, { frameIndex: i, frameCount: count })
        expect(allowed.has(pose.frameKey)).toBe(true)
        expect(pose.progress).toBeGreaterThanOrEqual(0)
        expect(pose.progress).toBeLessThanOrEqual(1)
      }
    }
  })

  it('prefers-reduced-motion 下关闭位移/旋转/弹性/特效，固定当前穿搭 idle_1', () => {
    for (const kind of ALL_KINDS) {
      const pose = resolveXiaoXiOutfitActionPose(kind, {
        frameIndex: 2,
        frameCount: 8,
        progress: 0.7,
        reducedMotion: true,
      })
      expect(pose).toEqual({
        frameKey: 'idle_1',
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        effect: 'none',
        progress: 0,
      })
    }
  })

  it('情绪动作具备克制的程序化姿态（抬手/小跳/摇摆/闭眼）；wave/neutral_wave 脚底锁死不抬脚', () => {
    const waveUp = resolveXiaoXiOutfitActionPose('neutral_wave', { frameIndex: 1 })
    expect(waveUp.frameKey).toBe('lifted_1')
    // L1 脚底锁定：抬手由 lifted_1 图集帧自身驱动，不再整身 offsetY 上浮/绕脚旋转
    expect(waveUp.offsetY).toBe(0)
    expect(waveUp.rotation).toBe(0)
    expect(waveUp.effect).toBe('wave')
    for (const kind of ['wave', 'neutral_wave'] as const) {
      expect(isXiaoXiOutfitFootLockedKind(kind)).toBe(true)
      for (let i = 0; i < XIAO_XI_OUTFIT_ACTION_FRAME_COUNTS[kind]; i++) {
        const pose = resolveXiaoXiOutfitActionPose(kind, { frameIndex: i })
        expect(pose.offsetY).toBe(0)
        expect(pose.offsetX).toBe(0)
        expect(pose.rotation).toBe(0)
        expect(pose.scaleX).toBe(1)
        expect(pose.scaleY).toBe(1)
      }
    }

    const happyUp = resolveXiaoXiOutfitActionPose('happy', { frameIndex: 2 })
    expect(happyUp.frameKey).toBe('lifted_3')
    expect(happyUp.offsetY).toBeLessThan(-0.05)

    const angry = resolveXiaoXiOutfitActionPose('angry_pout', { frameIndex: 1 })
    expect(angry.effect).toBe('anger')
    expect(angry.offsetX).not.toBe(0)

    const sad = resolveXiaoXiOutfitActionPose('sad', { frameIndex: 2 })
    expect(sad.frameKey).toBe('idle_3')
    expect(sad.effect).toBe('sad')
  })

  it('连续 progress 下平滑插值消除阶梯跳变，reducedMotion 仍保持静态 idle_1', () => {
    const start = resolveXiaoXiOutfitActionSmoothPose('happy', { frameIndex: 0, progress: 0 })
    const mid = resolveXiaoXiOutfitActionSmoothPose('happy', { frameIndex: 0, progress: 0.125 })
    const next = resolveXiaoXiOutfitActionSmoothPose('happy', { frameIndex: 1, progress: 0.25 })
    expect(mid.offsetY).toBeLessThan(start.offsetY)
    expect(mid.offsetY).toBeGreaterThan(next.offsetY)
    expect(mid.frameKey).toBe('lifted_1')

    const reduced = resolveXiaoXiOutfitActionSmoothPose('happy', {
      frameIndex: 1,
      progress: 0.35,
      reducedMotion: true,
    })
    expect(reduced.frameKey).toBe('idle_1')
    expect(reduced.offsetX).toBe(0)
    expect(reduced.offsetY).toBe(0)
    expect(reduced.rotation).toBe(0)
    expect(reduced.effect).toBe('none')
  })
})

describe('当前穿搭程序化动作渲染', () => {
  it('严格从当前穿搭图集取帧、围绕脚底锚点绘制（训练装 happy 第 2 帧）', () => {
    const outfit = createOutfit()
    const { ctx, drawImages } = createMockContext()
    const drawn = drawXiaoXiOutfitActionFrame(ctx, outfit, {
      x: 500,
      y: 700,
      visualSize: 120,
      kind: 'happy',
      frameIndex: 1,
      frameCount: 4,
    })
    expect(drawn).toBe(true)
    expect(drawImages).toHaveLength(1)
    const args = drawImages[0].args
    expect(args[0]).toBe(outfit.image)
    // lifted_2 = col 3, row 0 → 源矩形 x=600, y=0, 200×200
    expect(args.slice(1, 5)).toEqual([600, 0, 200, 200])
    // 锚点 bottom-center：绘制区域水平居中于 x，底边基线 y=189/200 对齐脚底 y=700
    expect(args[5]).toBeCloseTo(-60, 5)
    expect(args[6]).toBeCloseTo(-120 * (189 / 200), 5)
    expect(args[7]).toBe(120)
    expect(args[8]).toBe(120)
  })

  it('reducedMotion 只绘制当前穿搭静态 idle_1，不调用旋转/文字/弧线特效', () => {
    const outfit = createOutfit()
    const { ctx, calls, drawImages } = createMockContext()
    const drawn = drawXiaoXiOutfitActionFrame(ctx, outfit, {
      x: 300,
      y: 500,
      visualSize: 100,
      kind: 'cheer',
      frameIndex: 3,
      frameCount: 8,
      reducedMotion: true,
    })
    expect(drawn).toBe(true)
    expect(drawImages).toHaveLength(1)
    expect(drawImages[0].args.slice(1, 5)).toEqual([0, 0, 200, 200])
    expect(calls).not.toContain('rotate')
    expect(calls).not.toContain('fillText')
    expect(calls).not.toContain('arc')
    expect(calls).not.toContain('bezierCurveTo')
  })

  it('当前穿搭缺帧时返回 false，调用方回退待机，不会绘制其他服装', () => {
    const outfit = createOutfit()
    outfit.manifest.frames = { idle_1: { col: 0, row: 0 } }
    const { ctx, drawImages } = createMockContext()
    const drawn = drawXiaoXiOutfitActionFrame(ctx, outfit, {
      x: 100,
      y: 200,
      visualSize: 100,
      kind: 'happy',
      frameIndex: 1,
      frameCount: 4,
    })
    expect(drawn).toBe(false)
    expect(drawImages).toHaveLength(0)
  })

  it('effects 在非 reducedMotion 下绘制但仅使用当前穿搭帧图', () => {
    const outfit = createOutfit()
    const { ctx, drawImages } = createMockContext()
    const drawn = drawXiaoXiOutfitActionFrame(ctx, outfit, {
      x: 400,
      y: 600,
      visualSize: 120,
      kind: 'sleep',
      frameIndex: 2,
      frameCount: 8,
      progress: 0.25,
    })
    expect(drawn).toBe(true)
    expect(drawImages).toHaveLength(1)
    expect(drawImages[0].args[0]).toBe(outfit.image)
  })

  it('图层建模 L0–L5 顺序固定：reducedMotion 关闭微弹与 L5 特效，wave 抬起帧重心按穿搭校准', () => {
    expect(XIAO_XI_OUTFIT_ACTION_LAYER_ORDER).toEqual([
      'L0-ground-shadow',
      'L1-feet-lock',
      'L2-torso-breath',
      'L3-head-damping',
      'L4-arm-foreground',
      'L5-state-fx',
    ])
    const wavePlan = resolveXiaoXiOutfitActionLayerPlan('wave', { effect: 'wave' })
    expect(wavePlan.map((layer) => layer.id)).toEqual([...XIAO_XI_OUTFIT_ACTION_LAYER_ORDER])
    expect(wavePlan.every((layer) => layer.active)).toBe(true)
    expect(wavePlan.find((layer) => layer.id === 'L4-arm-foreground')?.active).toBe(true)
    // 仅一次校准帧合成 L1–L4（扁平素材不重复叠画、不做 alpha 交叉淡化）
    expect(wavePlan.filter((layer) => layer.composite === 'single-calibrated-frame').map((layer) => layer.id)).toEqual([
      'L1-feet-lock',
      'L2-torso-breath',
      'L3-head-damping',
      'L4-arm-foreground',
    ])
    const reducedPlan = resolveXiaoXiOutfitActionLayerPlan('wave', { effect: 'wave', reducedMotion: true })
    expect(reducedPlan.find((layer) => layer.id === 'L2-torso-breath')?.active).toBe(false)
    expect(reducedPlan.find((layer) => layer.id === 'L3-head-damping')?.active).toBe(false)
    expect(reducedPlan.find((layer) => layer.id === 'L5-state-fx')?.active).toBe(false)

    // 各穿搭抬起帧相对 idle_1 的重心补偿实测值
    expect(resolveXiaoXiOutfitFrameAnchorOffsetX('sport', 'lifted_1')).toBe(-1.5)
    expect(resolveXiaoXiOutfitFrameAnchorOffsetX('rest', 'lifted_1')).toBe(-2.5)
    expect(resolveXiaoXiOutfitFrameAnchorOffsetX('training', 'idle_1')).toBe(0)
    expect(resolveXiaoXiOutfitFrameAnchorOffsetX('missing', 'lifted_1')).toBe(0)

    // 实际绘制：training lifted_1 水平补偿 -0.5 源 px → +100 落点变为 100 - 0.5/200×100 = 99.75
    const outfit = createOutfit()
    const { ctx, calls, drawImages } = createMockContext()
    const drawn = drawXiaoXiOutfitActionFrame(ctx, outfit, {
      x: 100,
      y: 200,
      visualSize: 100,
      kind: 'neutral_wave',
      frameIndex: 1,
      frameCount: 4,
    })
    expect(drawn).toBe(true)
    expect(drawImages).toHaveLength(1)
    expect(calls).toContain('translate')
    // 脚底锁死：L5 招手特效之前不得出现 sprite 绕脚旋转 / 非等比缩放，绘制基线仍贴合 y
    const drawIndex = calls.indexOf('drawImage')
    expect(calls.slice(0, drawIndex)).not.toContain('rotate')
    expect(calls.slice(0, drawIndex)).not.toContain('scale')
    expect(drawImages[0].args[5]).toBeCloseTo(-50, 5)
    expect(drawImages[0].args[6]).toBeCloseTo(-100 * (189 / 200), 5)
    // 绘制后复位全局 alpha / composite（防止特效层残留）
    expect(ctx.globalAlpha).toBe(1)
    expect(ctx.globalCompositeOperation).toBe('source-over')
  })
})
