import { describe, expect, it } from 'vitest'
import {
  XIAO_XI_PET_ACTIVITY_MODE_STORAGE_KEY,
  XIAO_XI_PET_ATLAS,
  XIAO_XI_PET_FRAME_IDS,
  XIAO_XI_PET_FRAME_MAP,
  XIAO_XI_PET_SCALE_MENU_OPTIONS,
  XIAO_XI_PET_SLICES,
  isClarifyingQuestion,
  loadXiaoXiPetActivityMode,
  normalizeXiaoXiPetActivityMode,
  normalizeXiaoXiPetFrame,
  saveXiaoXiPetActivityMode,
  shouldFollowPointTip,
  xiaoXiPetSpriteStyle,
} from '@/config/xiaoxiFrames'

describe('小析 12 帧雪碧图配置', () => {
  it('按 3×4 宫格逐帧映射 background-position，12 帧齐全且无重复', () => {
    expect(XIAO_XI_PET_FRAME_IDS).toHaveLength(12)
    expect(new Set(XIAO_XI_PET_FRAME_IDS).size).toBe(12)
    const expected: Record<string, string> = {
      idle: '0% 0%',
      walk1: '50% 0%',
      walk2: '100% 0%',
      run: '0% 33.333%',
      chat_greet: '50% 33.333%',
      ask_doubt: '100% 33.333%',
      analyze: '0% 66.666%',
      point_tip: '50% 66.666%',
      hydrate: '100% 66.666%',
      happy: '0% 100%',
      exhausted: '50% 100%',
      sleep: '100% 100%',
    }
    for (const id of XIAO_XI_PET_FRAME_IDS) {
      expect(XIAO_XI_PET_FRAME_MAP[id].position).toBe(expected[id])
    }
  })

  it('图集与预切片 URL 唯一、体积基线 3×4 且 background-size 固定 300% 400%', () => {
    expect(XIAO_XI_PET_ATLAS.backgroundSize).toBe('300% 400%')
    expect(XIAO_XI_PET_ATLAS.columns).toBe(3)
    expect(XIAO_XI_PET_ATLAS.rows).toBe(4)
    expect(XIAO_XI_PET_ATLAS.width).toBe(XIAO_XI_PET_ATLAS.columns * XIAO_XI_PET_ATLAS.cellSize)
    expect(XIAO_XI_PET_ATLAS.height).toBe(XIAO_XI_PET_ATLAS.rows * XIAO_XI_PET_ATLAS.cellSize)
    expect(Object.keys(XIAO_XI_PET_SLICES)).toHaveLength(12)
    expect(new Set(Object.values(XIAO_XI_PET_SLICES)).size).toBe(12)
    for (const id of XIAO_XI_PET_FRAME_IDS) {
      expect(XIAO_XI_PET_SLICES[id]).toContain(`xiaoxi-pet-${id}.png`)
    }
  })

  it('spriteStyle 默认指向共享图集并输出对应帧定位；非法帧回退 idle', () => {
    const style = xiaoXiPetSpriteStyle('ask_doubt')
    expect(style.backgroundImage).toContain('xiaoxi-pet-sheet.png')
    expect(style.backgroundSize).toBe('300% 400%')
    expect(style.backgroundPosition).toBe('100% 33.333%')
    expect(xiaoXiPetSpriteStyle('unknown-frame').backgroundPosition).toBe('0% 0%')
    expect(normalizeXiaoXiPetFrame('nope')).toBe('idle')
    expect(normalizeXiaoXiPetFrame('hydrate')).toBe('hydrate')
  })

  it('缩放子菜单暴露 0.75 / 1 / 1.25 三档', () => {
    expect([...XIAO_XI_PET_SCALE_MENU_OPTIONS]).toEqual([0.75, 1, 1.25])
  })

  it('运动休闲/休息模式持久化并容错非法值', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    } as unknown as Storage

    expect(loadXiaoXiPetActivityMode(storage)).toBeNull()
    saveXiaoXiPetActivityMode('leisure', storage)
    expect(store.get(XIAO_XI_PET_ACTIVITY_MODE_STORAGE_KEY)).toBe('leisure')
    expect(loadXiaoXiPetActivityMode(storage)).toBe('leisure')
    saveXiaoXiPetActivityMode('rest', storage)
    expect(loadXiaoXiPetActivityMode(storage)).toBe('rest')
    saveXiaoXiPetActivityMode(null, storage)
    expect(store.has(XIAO_XI_PET_ACTIVITY_MODE_STORAGE_KEY)).toBe(false)
    expect(normalizeXiaoXiPetActivityMode('sleep')).toBeNull()
  })

  it('澄清问题与建议型回复启发式只影响动画帧', () => {
    expect(isClarifyingQuestion('这个呢？')).toBe(true)
    expect(isClarifyingQuestion('帮我看看')).toBe(true)
    expect(isClarifyingQuestion('我 50 米跑 8 秒 2，怎么安排训练？')).toBe(false)
    expect(shouldFollowPointTip('建议每天先热身，再练习起跑和摆臂。')).toBe(true)
    expect(shouldFollowPointTip('已为你记录。')).toBe(false)
    expect(shouldFollowPointTip(null)).toBe(false)
  })
})