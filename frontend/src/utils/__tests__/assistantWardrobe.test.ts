import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ASSISTANT_ACCESSORIES_STORAGE_KEY,
  ASSISTANT_HIDDEN_STORAGE_KEY,
  ASSISTANT_OUTFIT_STORAGE_KEY,
  ASSISTANT_OUTFITS,
  ASSISTANT_OUTFIT_IDS,
  ASSISTANT_PATROL_STORAGE_KEY,
  ASSISTANT_PET_DOCK_BREAKPOINT,
  ASSISTANT_PET_TRACK_MARGIN,
  DEFAULT_ASSISTANT_OUTFIT,
  MASCOT_PAT_LINES,
  MASCOT_PET_STATES,
  assistantOutfit,
  assistantOutfitAsset,
  assistantPatBubbleText,
  defaultAssistantMascotAsset,
  isAssistantPatrolEnabled,
  loadAssistantAccessories,
  loadAssistantHidden,
  loadAssistantOutfit,
  loadAssistantPatrolPreference,
  normalizeAssistantOutfit,
  resolvePetMascotState,
  saveAssistantAccessories,
  saveAssistantHidden,
  saveAssistantOutfit,
  saveAssistantPatrolPreference,
} from '@/utils/assistantWardrobe'
import { ASSISTANT_MASCOT_ASSETS } from '@/utils/assistant'

describe('小析桌宠：套装、配饰与偏好存储', () => {
  afterEach(() => {
    window.localStorage.clear()
  })

  it('四套预设覆盖运动/训练/复习/休息，均带配饰与徽标', () => {
    expect(ASSISTANT_OUTFIT_IDS).toEqual(['default-sport', 'training', 'review', 'rest'])
    expect(ASSISTANT_OUTFITS).toHaveLength(4)
    for (const outfit of ASSISTANT_OUTFITS) {
      expect(outfit.label.length).toBeGreaterThan(0)
      expect(outfit.shortLabel.length).toBe(1)
      expect(outfit.accessories.length).toBeGreaterThan(0)
      expect(outfit.accessoryText.length).toBeGreaterThan(0)
      expect(outfit.accent).toMatch(/^#[0-9A-Fa-f]{6}$/)
    }
    expect(assistantOutfit('training').label).toBe('训练装')
    expect(assistantOutfit('rest').label).toBe('休息装')
  })

  it('套装归一化：非法/缺失值回退默认运动装', () => {
    expect(normalizeAssistantOutfit('training')).toBe('training')
    expect(normalizeAssistantOutfit('review')).toBe('review')
    expect(normalizeAssistantOutfit('rest')).toBe('rest')
    expect(normalizeAssistantOutfit('default-sport')).toBe('default-sport')
    expect(normalizeAssistantOutfit('summer')).toBe(DEFAULT_ASSISTANT_OUTFIT)
    expect(normalizeAssistantOutfit(null)).toBe(DEFAULT_ASSISTANT_OUTFIT)
    expect(normalizeAssistantOutfit(undefined)).toBe(DEFAULT_ASSISTANT_OUTFIT)
  })

  it('套装/配饰/散步/隐藏偏好写入 localStorage 并可读回；存储异常静默回退', () => {
    expect(loadAssistantOutfit()).toBe('default-sport')
    saveAssistantOutfit('review')
    expect(window.localStorage.getItem(ASSISTANT_OUTFIT_STORAGE_KEY)).toBe('review')
    expect(loadAssistantOutfit()).toBe('review')

    expect(loadAssistantAccessories()).toBe(true)
    saveAssistantAccessories(false)
    expect(window.localStorage.getItem(ASSISTANT_ACCESSORIES_STORAGE_KEY)).toBe('off')
    expect(loadAssistantAccessories()).toBe(false)
    saveAssistantAccessories(true)
    expect(loadAssistantAccessories()).toBe(true)

    expect(loadAssistantPatrolPreference()).toBeNull()
    saveAssistantPatrolPreference(true)
    expect(window.localStorage.getItem(ASSISTANT_PATROL_STORAGE_KEY)).toBe('on')
    expect(loadAssistantPatrolPreference()).toBe(true)
    saveAssistantPatrolPreference(false)
    expect(loadAssistantPatrolPreference()).toBe(false)
    saveAssistantPatrolPreference(null)
    expect(window.localStorage.getItem(ASSISTANT_PATROL_STORAGE_KEY)).toBeNull()
    expect(loadAssistantPatrolPreference()).toBeNull()

    expect(loadAssistantHidden()).toBe(false)
    saveAssistantHidden(true)
    expect(window.localStorage.getItem(ASSISTANT_HIDDEN_STORAGE_KEY)).toBe('1')
    expect(loadAssistantHidden()).toBe(true)
    saveAssistantHidden(false)
    expect(window.localStorage.getItem(ASSISTANT_HIDDEN_STORAGE_KEY)).toBeNull()

    // 存储取值损坏时回退默认
    window.localStorage.setItem(ASSISTANT_OUTFIT_STORAGE_KEY, 'broken')
    window.localStorage.setItem(ASSISTANT_PATROL_STORAGE_KEY, 'maybe')
    expect(loadAssistantOutfit()).toBe('default-sport')
    expect(loadAssistantPatrolPreference()).toBeNull()

    // localStorage 抛错时只影响偏好，不阻塞运行
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(loadAssistantOutfit()).toBe('default-sport')
    expect(loadAssistantAccessories()).toBe(true)
    expect(loadAssistantHidden()).toBe(false)
    expect(() => saveAssistantOutfit('training')).not.toThrow()
    expect(() => saveAssistantPatrolPreference(true)).not.toThrow()
    spy.mockRestore()
    setSpy.mockRestore()
  })

  it('巡逻默认策略：减少动态效果下默认关闭但不阻断显式开启；宽屏自动开启；窄屏默认关闭；显式偏好覆盖宽窄屏与减少动态', () => {
    expect(isAssistantPatrolEnabled(null, ASSISTANT_PET_DOCK_BREAKPOINT, false)).toBe(true)
    expect(isAssistantPatrolEnabled(null, ASSISTANT_PET_DOCK_BREAKPOINT - 1, false)).toBe(false)
    expect(isAssistantPatrolEnabled(true, 390, false)).toBe(true)
    expect(isAssistantPatrolEnabled(false, 1920, false)).toBe(false)
    expect(isAssistantPatrolEnabled(null, 1920, true)).toBe(false)
    expect(isAssistantPatrolEnabled(true, 1920, true)).toBe(true)
    expect(ASSISTANT_PET_TRACK_MARGIN).toBe(12)
  })

  it('立绘资源解析：训练/复习/休息装绑定按穿搭 Q 版头像，运动装沿用既有默认头像；缺图回退默认套装', () => {
    for (const state of ['idle', 'happy', 'remind', 'rest'] as const) {
      expect(defaultAssistantMascotAsset(state)).toBe(ASSISTANT_MASCOT_ASSETS[state])
      // 运动装（default-sport）沿用默认 Q 版头像（由运动装 4 帧行动流裁头肩）
      expect(assistantOutfitAsset('default-sport', state)).toBe(ASSISTANT_MASCOT_ASSETS[state])
      for (const outfit of ['training', 'review', 'rest'] as const) {
        const src = assistantOutfitAsset(outfit, state)
        expect(src).toContain('/static/assistant/outfits/')
        expect(src).toContain(`/outfits/${outfit}/xiaoxi-${state}.png?v=`)
      }
    }
    // 训练/复习/休息装分别生成当前穿搭头像，不再共用运动装默认图
    expect(assistantOutfitAsset('default-sport', 'idle')).not.toBe(assistantOutfitAsset('training', 'idle'))
    expect(assistantOutfitAsset('training', 'idle')).toContain('/outfits/training/')
    expect(assistantOutfitAsset('review', 'idle')).toContain('/outfits/review/')
    expect(assistantOutfitAsset('rest', 'idle')).toContain('/outfits/rest/')
    // 套装专属图缺失时回退默认套装对应状态（保留旧兼容路径）
    const training = assistantOutfit('training')
    const originalAssets = training.assets
    training.assets = { happy: '/static/assistant/outfits/training-happy.png' }
    expect(assistantOutfitAsset('training', 'happy')).toBe('/static/assistant/outfits/training-happy.png')
    expect(assistantOutfitAsset('training', 'idle')).toBe(ASSISTANT_MASCOT_ASSETS.idle)
    const review = assistantOutfit('review')
    const originalReviewAssets = review.assets
    review.assets = undefined
    expect(assistantOutfitAsset('review', 'happy')).toBe(ASSISTANT_MASCOT_ASSETS.happy)
    review.assets = originalReviewAssets
    training.assets = originalAssets
  })

  it('行为状态 → 四态立绘：react/happy 映射 happy；thinking/sleep 仅数据为 idle 时接管', () => {
    expect(MASCOT_PET_STATES).toEqual(['idle', 'walk', 'thinking', 'happy', 'sleep', 'react'])
    expect(resolvePetMascotState('react', 'idle')).toBe('happy')
    expect(resolvePetMascotState('happy', 'remind')).toBe('happy')
    expect(resolvePetMascotState('thinking', 'idle')).toBe('remind')
    expect(resolvePetMascotState('thinking', 'happy')).toBe('happy')
    expect(resolvePetMascotState('sleep', 'idle')).toBe('rest')
    expect(resolvePetMascotState('sleep', 'remind')).toBe('remind')
    expect(resolvePetMascotState('walk', 'remind')).toBe('remind')
    expect(resolvePetMascotState('idle', 'rest')).toBe('rest')
  })

  it('摸摸头语料循环且不重复空文本', () => {
    expect(MASCOT_PAT_LINES.length).toBeGreaterThanOrEqual(3)
    expect(assistantPatBubbleText(0)).toBe(MASCOT_PAT_LINES[0])
    expect(assistantPatBubbleText(MASCOT_PAT_LINES.length)).toBe(MASCOT_PAT_LINES[0])
    for (const line of MASCOT_PAT_LINES) expect(line.trim().length).toBeGreaterThan(0)
  })
})
