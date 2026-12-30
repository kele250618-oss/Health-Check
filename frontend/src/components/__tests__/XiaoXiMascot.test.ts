import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import XiaoXiMascot from '@/components/XiaoXiMascot.vue'
import {
  ASSISTANT_MASCOT_ASSET_VERSION,
  ASSISTANT_MASCOT_ASSETS,
  ASSISTANT_PET_ASSETS,
  preloadAssistantMascots,
} from '@/utils/assistant'
import { assistantOutfit } from '@/utils/assistantWardrobe'

const asset = (state: 'idle' | 'happy' | 'remind' | 'rest') =>
  `/static/assistant/xiaoxi-${state}.png?v=${ASSISTANT_MASCOT_ASSET_VERSION}`

describe('XiaoXiMascot 小析双形态吉祥物', () => {
  it('卡通档默认待机状态使用 idle 透明 PNG，并禁止拖拽图片', () => {
    const wrapper = mount(XiaoXiMascot, { props: { skin: 'cartoon' } })
    const root = wrapper.find('.xiaoxi-mascot')
    expect(root.exists()).toBe(true)
    expect(root.attributes('data-state')).toBe('idle')
    expect(root.attributes('data-skin')).toBe('cartoon')
    expect(root.classes()).toContain('xiaoxi-mascot--idle')
    expect(root.classes()).toContain('xiaoxi-mascot--cartoon')
    expect(root.attributes('draggable')).toBe('false')

    const img = root.find('img.xiaoxi-mascot__img')
    expect(img.exists()).toBe(true)
    expect(img.attributes('src')).toBe(asset('idle'))
    expect(img.attributes('draggable')).toBe('false')
    expect(img.attributes('alt')).toBe('')
  })

  it('开心状态切换为 happy PNG', () => {
    const wrapper = mount(XiaoXiMascot, { props: { state: 'happy', skin: 'cartoon' } })
    const root = wrapper.find('.xiaoxi-mascot')
    expect(root.attributes('data-state')).toBe('happy')
    expect(root.classes()).toContain('xiaoxi-mascot--happy')
    expect(wrapper.find('img.xiaoxi-mascot__img').attributes('src')).toBe(asset('happy'))
  })

  it('提醒状态切换为 remind PNG', () => {
    const wrapper = mount(XiaoXiMascot, { props: { state: 'remind', skin: 'cartoon' } })
    const root = wrapper.find('.xiaoxi-mascot')
    expect(root.attributes('data-state')).toBe('remind')
    expect(root.classes()).toContain('xiaoxi-mascot--remind')
    expect(wrapper.find('img.xiaoxi-mascot__img').attributes('src')).toBe(asset('remind'))
  })

  it('休息状态切换为 rest PNG，并支持自定义替代文本', () => {
    const wrapper = mount(XiaoXiMascot, { props: { state: 'rest', alt: '小析喝水休息', skin: 'cartoon' } })
    const root = wrapper.find('.xiaoxi-mascot')
    expect(root.attributes('data-state')).toBe('rest')
    expect(root.classes()).toContain('xiaoxi-mascot--rest')
    const img = wrapper.find('img.xiaoxi-mascot__img')
    expect(img.attributes('src')).toBe(asset('rest'))
    expect(img.attributes('alt')).toBe('小析喝水休息')
  })

  it('传入空状态时回退为 idle 透明 PNG', () => {
    const wrapper = mount(XiaoXiMascot, { props: { state: null, skin: 'cartoon' } })
    const root = wrapper.find('.xiaoxi-mascot')
    expect(root.attributes('data-state')).toBe('idle')
    expect(root.classes()).toContain('xiaoxi-mascot--idle')
    expect(wrapper.find('img.xiaoxi-mascot__img').attributes('src')).toBe(asset('idle'))
  })

  it('图片加载失败时回退为文字徽章“小析”，切换状态后重新加载图片', async () => {
    const wrapper = mount(XiaoXiMascot, { props: { skin: 'cartoon' } })
    await wrapper.find('img.xiaoxi-mascot__img').trigger('error')
    expect(wrapper.find('img.xiaoxi-mascot__img').exists()).toBe(false)
    const fallback = wrapper.find('.xiaoxi-mascot__fallback')
    expect(fallback.exists()).toBe(true)
    expect(fallback.text()).toBe('小析')
    expect(fallback.attributes('role')).toBe('img')
    expect(fallback.attributes('aria-label')).toBe('小析')
    expect(fallback.attributes('draggable')).toBe('false')

    await wrapper.setProps({ state: 'happy' })
    expect(wrapper.find('.xiaoxi-mascot__fallback').exists()).toBe(false)
    expect(wrapper.find('img.xiaoxi-mascot__img').attributes('src')).toBe(asset('happy'))
  })

  it('非 idle 状态图加载失败时先回退默认 idle 图，idle 也失败再显示文字徽章', async () => {
    const wrapper = mount(XiaoXiMascot, { props: { state: 'happy', skin: 'cartoon' } })
    await wrapper.find('img.xiaoxi-mascot__img').trigger('error')
    expect(wrapper.find('img.xiaoxi-mascot__img').attributes('src')).toBe(asset('idle'))
    expect(wrapper.find('.xiaoxi-mascot__fallback').exists()).toBe(false)

    await wrapper.find('img.xiaoxi-mascot__img').trigger('error')
    expect(wrapper.find('img.xiaoxi-mascot__img').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-mascot__fallback').text()).toBe('小析')
  })

  it('预加载四张状态 PNG 且不重复创建图片对象', () => {
    const sources: string[] = []
    class FakeImage {
      decoding = ''
      set src(value: string) {
        sources.push(value)
      }
    }
    vi.stubGlobal('Image', FakeImage)
    expect(Object.values(ASSISTANT_MASCOT_ASSETS)).toEqual([
      asset('idle'),
      asset('happy'),
      asset('remind'),
      asset('rest'),
    ])
    preloadAssistantMascots()
    preloadAssistantMascots()
    expect(sources).toEqual(Object.values(ASSISTANT_MASCOT_ASSETS))
    vi.unstubAllGlobals()
  })

  it('默认档渲染内联 SVG 标识，不渲染 img 且使用默认皮肤标记', () => {
    const wrapper = mount(XiaoXiMascot)
    const root = wrapper.find('.xiaoxi-mascot')
    expect(root.attributes('data-skin')).toBe('default')
    expect(root.classes()).toContain('xiaoxi-mascot--default')
    expect(root.find('img.xiaoxi-mascot__img').exists()).toBe(false)
    const svg = root.find('svg.xiaoxi-mascot__glyph')
    expect(svg.exists()).toBe(true)
    expect(svg.attributes('viewBox')).toBe('0 0 32 32')
    expect(svg.attributes('role')).toBe('img')
    expect(svg.attributes('aria-label')).toBe('小析')
    expect(root.find('.xiaoxi-mascot__status--idle').exists()).toBe(true)
  })

  it('默认档状态点随状态切换，并可在默认/卡通两形态间互换', async () => {
    const wrapper = mount(XiaoXiMascot, { props: { state: 'remind' } })
    const root = wrapper.find('.xiaoxi-mascot')
    expect(root.find('.xiaoxi-mascot__status--remind').exists()).toBe(true)
    expect(root.find('img.xiaoxi-mascot__img').exists()).toBe(false)

    await wrapper.setProps({ skin: 'cartoon' })
    expect(wrapper.find('.xiaoxi-mascot').attributes('data-skin')).toBe('cartoon')
    expect(wrapper.find('img.xiaoxi-mascot__img').exists()).toBe(true)
    expect(wrapper.find('svg.xiaoxi-mascot__glyph').exists()).toBe(false)

    await wrapper.setProps({ skin: 'default', state: 'rest' })
    expect(wrapper.find('.xiaoxi-mascot').attributes('data-skin')).toBe('default')
    expect(wrapper.find('.xiaoxi-mascot__status--rest').exists()).toBe(true)
    expect(wrapper.find('img.xiaoxi-mascot__img').exists()).toBe(false)
  })

  it('不再叠加圆形套装徽标/帽子配饰贴片：状态完全由立绘帧表达，仅保留数据标记', async () => {
    const wrapper = mount(XiaoXiMascot, {
      props: { skin: 'cartoon', state: 'idle', outfit: 'training' },
    })
    const root = wrapper.find('.xiaoxi-mascot')
    expect(root.attributes('data-outfit')).toBe('training')
    expect(root.attributes('data-accessories')).toBe('on')
    expect(wrapper.find('img.xiaoxi-mascot__img').attributes('src')).toBe(asset('idle'))
    // 不再渲染圆形徽标、帽子/月亮/哑铃等叠层 SVG
    expect(wrapper.find('.xiaoxi-mascot__badge').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-mascot__accessory').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-mascot__prop--headband').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-mascot__prop--dumbbell').exists()).toBe(false)

    await wrapper.setProps({ outfit: 'review' })
    expect(root.attributes('data-outfit')).toBe('review')
    expect(wrapper.find('.xiaoxi-mascot__prop--glasses').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-mascot__prop--clipboard').exists()).toBe(false)

    await wrapper.setProps({ accessories: false })
    expect(root.attributes('data-accessories')).toBe('off')

    await wrapper.setProps({ outfit: 'rest', accessories: true })
    expect(wrapper.find('.xiaoxi-mascot__prop--nightcap').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-mascot__prop--moon').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-mascot__badge').exists()).toBe(false)
  })

  it('桌宠形态使用全身四态立绘：散步切换两帧行走帧并按朝向翻转，不再只有半身贴图', async () => {
    const wrapper = mount(XiaoXiMascot, {
      props: {
        skin: 'cartoon',
        variant: 'pet',
        state: 'idle',
        petState: 'walk',
        walking: true,
        direction: 'left',
      },
    })
    const root = wrapper.find('.xiaoxi-mascot')
    expect(root.classes()).toContain('xiaoxi-mascot--pet')
    expect(root.classes()).toContain('xiaoxi-mascot--pet-walking')
    expect(root.attributes('data-pet-state')).toBe('walk')
    expect(wrapper.find('img.xiaoxi-mascot__img--idle').attributes('src')).toBe(ASSISTANT_PET_ASSETS.idle)
    expect(wrapper.find('img.xiaoxi-mascot__img--walk-a').attributes('src')).toBe(ASSISTANT_PET_ASSETS.walkA)
    expect(wrapper.find('img.xiaoxi-mascot__img--walk-b').attributes('src')).toBe(ASSISTANT_PET_ASSETS.walkB)
    expect(wrapper.find('.xiaoxi-mascot__pet-flip').attributes('data-direction')).toBe('left')
    expect(wrapper.find('.xiaoxi-mascot__pet-badge').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-mascot__badge').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-mascot__img').attributes('src')).not.toBe(ASSISTANT_MASCOT_ASSETS.idle)

    await wrapper.setProps({ direction: 'right' })
    expect(wrapper.find('.xiaoxi-mascot__pet-flip').attributes('data-direction')).toBe('right')

    await wrapper.setProps({ dragging: true })
    expect(root.classes()).toContain('xiaoxi-mascot--pet-dragging')

    await wrapper.setProps({ state: 'rest', petState: 'sleep', walking: false, dragging: false })
    expect(wrapper.find('img.xiaoxi-mascot__img--walk-a').exists()).toBe(false)
    expect(wrapper.find('img.xiaoxi-mascot__img--idle').attributes('src')).toBe(ASSISTANT_PET_ASSETS.rest)
    expect(root.classes()).toContain('xiaoxi-mascot--pet-sleeping')
    expect(wrapper.find('.xiaoxi-mascot__pet-zzz').exists()).toBe(true)
    expect(wrapper.find('.xiaoxi-mascot__pet-shadow').exists()).toBe(true)
  })

  it('桌宠形态不渲染圆形徽标/配饰叠层，仅保留全身帧与套装数据标记', async () => {
    const wrapper = mount(XiaoXiMascot, {
      props: { skin: 'cartoon', variant: 'pet', state: 'idle', outfit: 'review' },
    })
    expect(wrapper.find('.xiaoxi-mascot').attributes('data-outfit')).toBe('review')
    expect(wrapper.find('.xiaoxi-mascot__pet-badge').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-mascot__prop--glasses').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-mascot__prop--clipboard').exists()).toBe(false)
    await wrapper.setProps({ accessories: false })
    expect(wrapper.find('.xiaoxi-mascot').attributes('data-accessories')).toBe('off')
    expect(wrapper.find('.xiaoxi-mascot__pet-badge').exists()).toBe(false)
  })

  it('套装专属立绘加载失败时先回退默认套装对应状态图，再回退 idle 与文字徽章', async () => {
    const training = assistantOutfit('training')
    training.assets = { happy: '/static/assistant/outfits/training-happy.png' }
    try {
      const wrapper = mount(XiaoXiMascot, {
        props: { skin: 'cartoon', state: 'happy', outfit: 'training' },
      })
      expect(wrapper.find('img.xiaoxi-mascot__img').attributes('src')).toBe(
        '/static/assistant/outfits/training-happy.png',
      )
      await wrapper.find('img.xiaoxi-mascot__img').trigger('error')
      expect(wrapper.find('img.xiaoxi-mascot__img').attributes('src')).toBe(asset('happy'))
      expect(wrapper.find('.xiaoxi-mascot__fallback').exists()).toBe(false)

      await wrapper.find('img.xiaoxi-mascot__img').trigger('error')
      expect(wrapper.find('img.xiaoxi-mascot__img').attributes('src')).toBe(asset('idle'))

      await wrapper.find('img.xiaoxi-mascot__img').trigger('error')
      expect(wrapper.find('img.xiaoxi-mascot__img').exists()).toBe(false)
      expect(wrapper.find('.xiaoxi-mascot__fallback').text()).toBe('小析')
    } finally {
      delete training.assets
    }
  })
})