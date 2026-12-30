import { describe, expect, it } from 'vitest'
import {
  XIAO_XI_WARDROBE_ACTION_ATLAS_POSE,
  XIAO_XI_WARDROBE_ACTION_META,
  XIAO_XI_WARDROBE_ACTIONS,
  XIAO_XI_WARDROBE_ACTION_ALIASES,
  XIAO_XI_WARDROBE_ATLAS_POSES,
  XIAO_XI_WARDROBE_BASELINE_Y,
  XIAO_XI_WARDROBE_BRIDGES,
  XIAO_XI_WARDROBE_FRAME_MAP,
  XIAO_XI_WARDROBE_FRAMES,
  XIAO_XI_WARDROBE_LOOPS,
  XIAO_XI_WARDROBE_MANUAL_STORAGE_KEY,
  XIAO_XI_WARDROBE_OUTFIT_ATLASES,
  XIAO_XI_WARDROBE_OUTFIT_LIST,
  XIAO_XI_WARDROBE_OUTFITS,
  XIAO_XI_WARDROBE_OUTFIT_META,
  XIAO_XI_WARDROBE_STORAGE_KEY,
  loadXiaoXiWardrobeManual,
  loadXiaoXiWardrobeOutfit,
  normalizeXiaoXiWardrobeAction,
  normalizeXiaoXiWardrobeOutfit,
  preloadXiaoXiWardrobeOutfit,
  preloadXiaoXiWardrobeOutfitAtlas,
  saveXiaoXiWardrobeManual,
  saveXiaoXiWardrobeOutfit,
  suggestXiaoXiWardrobeOutfit,
  warmXiaoXiWardrobeOutfit,
  xiaoXiWardrobeBridgeChain,
  xiaoXiWardrobeFrame,
  xiaoXiWardrobeFrameCandidates,
  xiaoXiWardrobeOutfitAtlas,
  xiaoXiWardrobeOutfitAtlasCandidates,
  xiaoXiWardrobeOutfitMeta,
} from '@/config/xiaoxiWardrobe'

function createStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key)
    },
    setItem: (key: string, value: string) => {
      map.set(key, String(value))
    },
  } as Storage
}

describe('xiaoxiWardrobe 配置单一事实源', () => {
  it('4 套穿搭元数据与旧 assistantWardrobe 映射完整，标签为 运动装/训练装/复习装/休息装', () => {
    expect(XIAO_XI_WARDROBE_OUTFITS).toEqual(['sport', 'casual', 'study', 'rest'])
    expect(XIAO_XI_WARDROBE_OUTFIT_LIST.map((item) => item.label)).toEqual([
      '运动装',
      '训练装',
      '复习装',
      '休息装',
    ])
    expect(XIAO_XI_WARDROBE_OUTFIT_LIST.map((item) => item.hint)).toEqual([
      '轻便运动',
      '打卡训练',
      '复盘复习',
      '休息恢复',
    ])
    expect(XIAO_XI_WARDROBE_OUTFIT_LIST.map((item) => item.shortLabel)).toEqual(['运', '训', '复', '休'])
    expect(XIAO_XI_WARDROBE_OUTFIT_LIST.map((item) => item.accent)).toEqual([
      '#2E7D6B',
      '#C87A2B',
      '#4A78A8',
      '#7D68B0',
    ])
    expect(XIAO_XI_WARDROBE_OUTFIT_META.sport.legacyId).toBe('default-sport')
    expect(XIAO_XI_WARDROBE_OUTFIT_META.casual.legacyId).toBe('training')
    expect(XIAO_XI_WARDROBE_OUTFIT_META.study.legacyId).toBe('review')
    expect(XIAO_XI_WARDROBE_OUTFIT_META.rest.legacyId).toBe('rest')
    expect(xiaoXiWardrobeOutfitMeta('casual').label).toBe('训练装')
    expect(xiaoXiWardrobeOutfitMeta('unknown').id).toBe('sport')
  })

  it('v6 图集元数据：32 姿态、pack id 兼容映射与 webp→png 回退链一致', () => {
    expect(XIAO_XI_WARDROBE_ATLAS_POSES).toHaveLength(32)
    expect(XIAO_XI_WARDROBE_ATLAS_POSES).toContain('happy_wave')
    expect(XIAO_XI_WARDROBE_ATLAS_POSES).toContain('sleep_1')
    expect(XIAO_XI_WARDROBE_ACTION_ATLAS_POSE.happy).toBe('happy_wave')
    expect(XIAO_XI_WARDROBE_ACTION_ATLAS_POSE.fall_or_sleep).toBe('sleep_1')
    for (const action of XIAO_XI_WARDROBE_ACTIONS) {
      expect(XIAO_XI_WARDROBE_ATLAS_POSES).toContain(XIAO_XI_WARDROBE_ACTION_ATLAS_POSE[action])
    }

    expect(XIAO_XI_WARDROBE_OUTFIT_ATLASES.sport.packOutfit).toBe('sport')
    expect(XIAO_XI_WARDROBE_OUTFIT_ATLASES.casual.packOutfit).toBe('training')
    expect(XIAO_XI_WARDROBE_OUTFIT_ATLASES.study.packOutfit).toBe('review')
    expect(XIAO_XI_WARDROBE_OUTFIT_ATLASES.rest.packOutfit).toBe('rest')
    for (const outfit of XIAO_XI_WARDROBE_OUTFITS) {
      const atlas = xiaoXiWardrobeOutfitAtlas(outfit)
      expect(atlas.outfit).toBe(outfit)
      expect(atlas.poses).toHaveLength(32)
      expect(atlas.webp).toContain(`/pet/outfits/${atlas.packOutfit}/spritesheet_all.webp`)
      expect(atlas.png).toContain(`/pet/outfits/${atlas.packOutfit}/spritesheet_all.png`)
      expect(xiaoXiWardrobeOutfitAtlasCandidates(outfit)).toEqual([atlas.webp, atlas.png])
    }
    expect(xiaoXiWardrobeOutfitAtlas('training').outfit).toBe('casual')
    expect(xiaoXiWardrobeOutfitAtlas('review').outfit).toBe('study')
    expect(xiaoXiWardrobeOutfitAtlas('unknown').outfit).toBe('sport')

    expect(XIAO_XI_WARDROBE_ACTION_ALIASES.happy_wave).toBe('happy')
    expect(XIAO_XI_WARDROBE_ACTION_ALIASES.pillow_hug).toBe('sleep')
    expect(XIAO_XI_WARDROBE_ACTION_ALIASES.sleep_2).toBe('sleep')
    expect(XIAO_XI_WARDROBE_ACTION_ALIASES.angry_pout).toBe('angry')
    expect(XIAO_XI_WARDROBE_ACTION_ALIASES.tumble).toBe('fall_or_sleep')
  })

  it('4×16 帧索引、路径、默认时长/最短停留/桥接帧与回退链一致', () => {
    expect(XIAO_XI_WARDROBE_ACTIONS).toEqual([
      'idle',
      'walk_a',
      'walk_b',
      'walk_c',
      'run',
      'happy',
      'angry',
      'sad',
      'surprised',
      'doubt',
      'greet',
      'analyze',
      'point_tip',
      'hydrate',
      'exhausted',
      'fall_or_sleep',
    ])
    expect(XIAO_XI_WARDROBE_FRAMES).toHaveLength(64)
    expect(XIAO_XI_WARDROBE_BASELINE_Y).toBe(300)

    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 16; col += 1) {
        const outfit = XIAO_XI_WARDROBE_OUTFITS[row]
        const action = XIAO_XI_WARDROBE_ACTIONS[col]
        const frame = xiaoXiWardrobeFrame(outfit, action)
        const pad = String(col).padStart(2, '0')
        expect(frame.outfit).toBe(outfit)
        expect(frame.action).toBe(action)
        expect(frame.row).toBe(row)
        expect(frame.col).toBe(col)
        expect(frame.index).toBe(row * 16 + col)
        expect(frame.file).toBe(`wardrobe/${outfit}/f${pad}.webp`)
        expect(frame.pngFile).toBe(`wardrobe/${outfit}/f${pad}.png`)
        expect(frame.webp).toContain(`wardrobe/${outfit}/f${pad}.webp`)
        expect(frame.png).toContain(`wardrobe/${outfit}/f${pad}.png`)
        expect(frame.durationMs).toBeGreaterThanOrEqual(frame.minHoldMs)
        expect(frame.minHoldMs).toBeGreaterThan(0)
      }
    }
    // 表情态最短停留 + 桥接帧：fall_or_sleep → exhausted → doubt；surprised/angry/sad → doubt。
    expect(XIAO_XI_WARDROBE_ACTION_META.happy.minHoldMs).toBeGreaterThanOrEqual(600)
    expect(XIAO_XI_WARDROBE_BRIDGES.fall_or_sleep).toEqual(['exhausted', 'doubt'])
    expect(xiaoXiWardrobeBridgeChain('fall_air')).toEqual(['fall_or_sleep', 'exhausted', 'doubt'])
    expect(xiaoXiWardrobeBridgeChain('bonk_wall')).toEqual(['surprised', 'doubt'])
    expect(XIAO_XI_WARDROBE_LOOPS.walk).toEqual(['walk_a', 'walk_b', 'walk_c', 'walk_b'])
    expect(XIAO_XI_WARDROBE_LOOPS.run.length).toBeGreaterThanOrEqual(1)
    expect(XIAO_XI_WARDROBE_LOOPS.sleep).toEqual(['sleep'])
  })

  it('sleep 安全回退到休息装 f15（mapping 与 fallback 链正确）', () => {
    const sleep = xiaoXiWardrobeFrame('sport', 'sleep')
    expect(sleep.outfit).toBe('rest')
    expect(sleep.sourceAction).toBe('fall_or_sleep')
    expect(sleep.row).toBe(3)
    expect(sleep.col).toBe(15)
    expect(sleep.webp).toContain('wardrobe/rest/f15.webp')
    expect(sleep.png).toContain('wardrobe/rest/f15.png')
    expect(sleep.shadowMotion).toBe('sleep')
    expect(XIAO_XI_WARDROBE_FRAME_MAP.study.sleep.webp).toBe(sleep.webp)
    expect(XIAO_XI_WARDROBE_FRAME_MAP.sport.fall_or_sleep.webp).toContain('wardrobe/sport/f15.webp')

    const chain = xiaoXiWardrobeFrameCandidates('sport', 'sleep')
    expect(chain.map((item) => item.src)).toEqual([
      xiaoXiWardrobeFrame('rest', 'fall_or_sleep').webp,
      xiaoXiWardrobeFrame('rest', 'fall_or_sleep').png,
      xiaoXiWardrobeFrame('sport', 'idle').webp,
      xiaoXiWardrobeFrame('sport', 'idle').png,
    ])
  })

  it('动作别名覆盖 12 帧 / 64 帧旧语义键，未知值回退 idle', () => {
    expect(XIAO_XI_WARDROBE_ACTION_ALIASES.walk1).toBe('walk_a')
    expect(XIAO_XI_WARDROBE_ACTION_ALIASES.lens_scan).toBe('analyze')
    expect(XIAO_XI_WARDROBE_ACTION_ALIASES.pom_cheer).toBe('happy')
    expect(XIAO_XI_WARDROBE_ACTION_ALIASES.sleep_blanket).toBe('sleep')
    expect(normalizeXiaoXiWardrobeAction('pant_bend')).toBe('exhausted')
    expect(normalizeXiaoXiWardrobeAction('fall_air')).toBe('fall_or_sleep')
    expect(normalizeXiaoXiWardrobeAction('sleep_pillow')).toBe('sleep')
    expect(normalizeXiaoXiWardrobeAction('not-real')).toBe('idle')
    expect(normalizeXiaoXiWardrobeAction(null)).toBe('idle')
    expect(normalizeXiaoXiWardrobeAction('not-real', 'doubt')).toBe('doubt')
  })

  it('穿搭归一化兼容旧 id 与空值回退', () => {
    expect(normalizeXiaoXiWardrobeOutfit('sport')).toBe('sport')
    expect(normalizeXiaoXiWardrobeOutfit('default-sport')).toBe('sport')
    expect(normalizeXiaoXiWardrobeOutfit('training')).toBe('casual')
    expect(normalizeXiaoXiWardrobeOutfit('review')).toBe('study')
    expect(normalizeXiaoXiWardrobeOutfit('rest')).toBe('rest')
    expect(normalizeXiaoXiWardrobeOutfit(null)).toBe('sport')
    expect(normalizeXiaoXiWardrobeOutfit('')).toBe('sport')
    expect(normalizeXiaoXiWardrobeOutfit('bogus', 'rest')).toBe('rest')
  })

  it('localStorage 持久化：新 key 读写、旧 key 迁移、手动标记与异常安全', () => {
    const storage = createStorage()
    expect(loadXiaoXiWardrobeOutfit(storage)).toBe('sport')
    expect(loadXiaoXiWardrobeManual(storage)).toBe(false)

    saveXiaoXiWardrobeOutfit('study', storage)
    expect(storage.getItem(XIAO_XI_WARDROBE_STORAGE_KEY)).toBe('study')
    expect(storage.getItem('xiaoxi.pet.outfit.v1')).toBe('review')
    expect(loadXiaoXiWardrobeOutfit(storage)).toBe('study')

    // 旧版本只存了 legacy key 时也能迁移到新穿搭。
    const legacyStorage = createStorage()
    legacyStorage.setItem('xiaoxi.pet.outfit.v1', 'training')
    expect(loadXiaoXiWardrobeOutfit(legacyStorage)).toBe('casual')

    const invalidStorage = createStorage()
    invalidStorage.setItem(XIAO_XI_WARDROBE_STORAGE_KEY, 'broken-outfit')
    expect(loadXiaoXiWardrobeOutfit(invalidStorage)).toBe('sport')

    saveXiaoXiWardrobeManual(true, storage)
    expect(storage.getItem(XIAO_XI_WARDROBE_MANUAL_STORAGE_KEY)).toBe('1')
    expect(loadXiaoXiWardrobeManual(storage)).toBe(true)
    saveXiaoXiWardrobeManual(false, storage)
    expect(loadXiaoXiWardrobeManual(storage)).toBe(false)

    const throwingStorage = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
      removeItem: () => {
        throw new Error('denied')
      },
    } as unknown as Storage
    expect(loadXiaoXiWardrobeOutfit(throwingStorage)).toBe('sport')
    expect(loadXiaoXiWardrobeManual(throwingStorage)).toBe(false)
    expect(() => saveXiaoXiWardrobeOutfit('rest', throwingStorage)).not.toThrow()
    expect(() => saveXiaoXiWardrobeManual(true, throwingStorage)).not.toThrow()
  })

  it('上下文自动建议：AI 问答/分析→复习装，打卡/散步/闲聊→运动装，夜间/休息→休息装', () => {
    expect(suggestXiaoXiWardrobeOutfit('ai-qa')).toBe('study')
    expect(suggestXiaoXiWardrobeOutfit('analysis')).toBe('study')
    expect(suggestXiaoXiWardrobeOutfit('checkin')).toBe('sport')
    expect(suggestXiaoXiWardrobeOutfit('patrol')).toBe('sport')
    expect(suggestXiaoXiWardrobeOutfit('night')).toBe('rest')
    expect(suggestXiaoXiWardrobeOutfit('sleep')).toBe('rest')
    expect(suggestXiaoXiWardrobeOutfit('idle')).toBe('rest')
    expect(suggestXiaoXiWardrobeOutfit('chat')).toBe('sport')
    expect(suggestXiaoXiWardrobeOutfit('leisure')).toBe('sport')
    expect(suggestXiaoXiWardrobeOutfit('unknown-context')).toBe('sport')
  })

  it('预加载当前穿搭 16 帧与按需懒解码不会抛错并可清理', () => {
    const sources: string[] = []
    class TrackedImage {
      decoding = ''
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      private current = ''
      get src(): string {
        return this.current
      }
      set src(value: string) {
        this.current = value
        sources.push(value)
      }
    }
    const original = globalThis.Image
    globalThis.Image = TrackedImage as unknown as typeof Image
    try {
      const handle = preloadXiaoXiWardrobeOutfit('study')
      expect(handle.images).toHaveLength(16)
      expect(sources).toEqual(
        XIAO_XI_WARDROBE_ACTIONS.map((action) => xiaoXiWardrobeFrame('study', action).webp),
      )
      handle.dispose()
      expect(handle.images).toHaveLength(0)

      const beforeWarm = sources.length
      warmXiaoXiWardrobeOutfit('rest')
      expect(sources.slice(beforeWarm)).toEqual([
        xiaoXiWardrobeFrame('rest', 'idle').webp,
        xiaoXiWardrobeFrame('rest', 'greet').webp,
        xiaoXiWardrobeFrame('rest', 'happy').webp,
        xiaoXiWardrobeFrame('rest', 'analyze').webp,
        xiaoXiWardrobeFrame('rest', 'walk_a').webp,
      ])
    } finally {
      globalThis.Image = original
    }
  })

  it('预加载 v6 图集：webp 优先，失败回退 png，句柄释放后可重新创建', () => {
    const sources: string[] = []
    class TrackedImage {
      decoding = ''
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      private current = ''
      get src(): string {
        return this.current
      }
      set src(value: string) {
        this.current = value
        sources.push(value)
      }
    }
    const original = globalThis.Image
    globalThis.Image = TrackedImage as unknown as typeof Image
    try {
      const atlas = xiaoXiWardrobeOutfitAtlas('study')
      const handle = preloadXiaoXiWardrobeOutfitAtlas('study')
      expect(handle.image).toBeTruthy()
      expect(sources).toEqual([atlas.webp])
      ;(handle.image as unknown as { onerror: (() => void) | null }).onerror?.()
      expect(sources).toEqual([atlas.webp, atlas.png])
      handle.dispose()

      const second = preloadXiaoXiWardrobeOutfitAtlas('study')
      expect(sources.slice(-1)).toEqual([atlas.webp])
      second.dispose()
    } finally {
      globalThis.Image = original
    }
  })
})