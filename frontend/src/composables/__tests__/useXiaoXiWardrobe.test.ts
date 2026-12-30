import { mount } from '@vue/test-utils'
import { defineComponent, nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useXiaoXiPet, type XiaoXiPetApi } from '@/composables/useXiaoXiPet'
import {
  XIAO_XI_WARDROBE_MANUAL_STORAGE_KEY,
  XIAO_XI_WARDROBE_STORAGE_KEY,
  xiaoXiWardrobeFrame,
} from '@/config/xiaoxiWardrobe'

type PetVm = { pet: XiaoXiPetApi }

const Harness = defineComponent({
  setup() {
    const pet = useXiaoXiPet()
    return { pet }
  },
  template: '<div class="harness">{{ pet.outfit.value }}|{{ pet.frame.value }}</div>',
})

function mountHarness() {
  const wrapper = mount(Harness)
  return { wrapper, pet: (wrapper.vm as unknown as PetVm).pet }
}

describe('useXiaoXiPet 4 套穿搭持久化、自动建议与手动优先', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      now: new Date('2026-12-30T22:00:00'),
      toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame'],
    })
    window.localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    document.body.innerHTML = ''
    document.body.className = ''
  })

  it('默认穿搭为 sport；未手动选择时按上下文自动建议（AI 问答→study，打卡→sport，休息→rest）', async () => {
    const { wrapper, pet } = mountHarness()
    expect(pet.outfit.value).toBe('sport')
    expect(pet.wardrobeOutfit.value).toBe('sport')
    expect(pet.outfitConfig.value.label).toBe('运动装')
    expect(pet.outfits.map((item) => item.id)).toEqual(['sport', 'casual', 'study', 'rest'])
    expect(pet.wardrobeManual.value).toBe(false)
    expect(pet.wardrobeFrame.value.webp).toBe(xiaoXiWardrobeFrame('sport', 'idle').webp)

    pet.triggerChatSubmit('请分析我的 50 米跑成绩')
    await nextTick()
    expect(pet.outfit.value).toBe('study')
    expect(pet.outfitConfig.value.label).toBe('复习装')
    expect(window.localStorage.getItem(XIAO_XI_WARDROBE_STORAGE_KEY)).toBe('study')
    expect(window.localStorage.getItem('xiaoxi.pet.outfit.v1')).toBe('review')
    // 自动建议不锁定手动选择，manual 标记仍为 false。
    expect(pet.wardrobeManual.value).toBe(false)
    expect(pet.wardrobeAction.value).toBe('doubt')
    pet.finishChatRequest()

    pet.triggerCheckInDone()
    await nextTick()
    expect(pet.outfit.value).toBe('sport')
    expect(pet.wardrobeAction.value).toBe('happy')
    expect(pet.wardrobeFrame.value.outfit).toBe('sport')

    pet.setActivityMode('rest')
    await nextTick()
    expect(pet.outfit.value).toBe('rest')
    expect(pet.wardrobeAction.value).toBe('sleep')
    expect(pet.wardrobeFrame.value.outfit).toBe('rest')
    expect(pet.wardrobeFrame.value.col).toBe(15)
    wrapper.unmount()
  })

  it('手动切换穿搭后立即持久化（新 key + 旧 key 兼容），并始终压过上下文自动建议', async () => {
    const { wrapper, pet } = mountHarness()
    pet.setOutfit('casual', { silent: true })
    await nextTick()
    expect(pet.outfit.value).toBe('casual')
    expect(pet.outfitConfig.value.label).toBe('训练装')
    expect(window.localStorage.getItem(XIAO_XI_WARDROBE_STORAGE_KEY)).toBe('casual')
    expect(window.localStorage.getItem('xiaoxi.pet.outfit.v1')).toBe('training')
    expect(window.localStorage.getItem(XIAO_XI_WARDROBE_MANUAL_STORAGE_KEY)).toBe('1')
    expect(pet.wardrobeManual.value).toBe(true)

    // 上下文自动建议测试：手动选择 casual 后，AI 问答/打卡/休息都不再改变穿衣。
    pet.triggerChatSubmit('帮我分析体测报告')
    await nextTick()
    pet.triggerCheckInDone()
    await nextTick()
    pet.triggerExhausted('有点累')
    await nextTick()
    expect(pet.outfit.value).toBe('casual')
    expect(pet.suggestWardrobeOutfit('ai-qa')).toBe('casual')
    expect(pet.suggestWardrobeOutfit('sleep')).toBe('casual')
    expect(pet.wardrobeAction.value).toBe('exhausted')
    expect(pet.wardrobeFrame.value.webp).toContain('wardrobe/casual/f14.webp')
    wrapper.unmount()
  })

  it('新挂载从 localStorage 恢复穿搭与手动标记；旧 key（training/review/default-sport）可迁移', async () => {
    window.localStorage.setItem(XIAO_XI_WARDROBE_STORAGE_KEY, 'study')
    window.localStorage.setItem(XIAO_XI_WARDROBE_MANUAL_STORAGE_KEY, '1')
    const first = mountHarness()
    expect(first.pet.outfit.value).toBe('study')
    expect(first.pet.wardrobeManual.value).toBe(true)
    first.wrapper.unmount()

    window.localStorage.clear()
    window.localStorage.setItem('xiaoxi.pet.outfit.v1', 'training')
    const legacy = mountHarness()
    expect(legacy.pet.outfit.value).toBe('casual')
    expect(legacy.pet.wardrobeManual.value).toBe(false)
    // 传入旧穿搭 id 也归一化为新穿搭，并同步成手动模式。
    legacy.pet.setOutfit('default-sport', { silent: true })
    await nextTick()
    expect(legacy.pet.outfit.value).toBe('sport')
    expect(window.localStorage.getItem(XIAO_XI_WARDROBE_STORAGE_KEY)).toBe('sport')
    legacy.pet.setOutfit('review', { silent: true })
    await nextTick()
    expect(legacy.pet.outfit.value).toBe('study')
    legacy.wrapper.unmount()

    // 异常 localStorage 值不会破坏初始化。
    window.localStorage.clear()
    window.localStorage.setItem(XIAO_XI_WARDROBE_STORAGE_KEY, 'corrupted')
    const safe = mountHarness()
    expect(safe.pet.outfit.value).toBe('sport')
    expect(safe.pet.wardrobeManual.value).toBe(false)
    safe.wrapper.unmount()
  })

  it('suggestWardrobeOutfit 支持静默/带气泡自动建议，手动选择优先且切换会同步 wardrobeFrame 元数据', async () => {
    const { wrapper, pet } = mountHarness()
    expect(pet.suggestWardrobeOutfit('chat')).toBe('sport')
    await nextTick()
    expect(pet.outfit.value).toBe('sport')
    expect(pet.wardrobeManual.value).toBe(false)

    expect(pet.suggestWardrobeOutfit('ai-qa')).toBe('study')
    await nextTick()
    expect(pet.outfit.value).toBe('study')
    expect(pet.wardrobeFrame.value.outfit).toBe('study')
    expect(pet.wardrobeFrame.value.action).toBe('idle')
    expect(pet.wardrobeFrame.value.webp).toContain('wardrobe/study/f00.webp')

    pet.setWardrobeOutfit('sport', { silent: true })
    await nextTick()
    expect(pet.wardrobeManual.value).toBe(true)
    expect(pet.suggestWardrobeOutfit('leisure')).toBe('sport')
    expect(pet.outfit.value).toBe('sport')
    wrapper.unmount()
  })
})