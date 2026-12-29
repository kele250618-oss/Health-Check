import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import XiaoXiMascot from '@/components/XiaoXiMascot.vue'
import { ASSISTANT_MASCOT_ASSETS, preloadAssistantMascots } from '@/utils/assistant'

describe('XiaoXiMascot 小析 Q 版四态 PNG 吉祥物', () => {
  it('默认待机状态使用 idle 透明 PNG，并禁止拖拽图片', () => {
    const wrapper = mount(XiaoXiMascot)
    const root = wrapper.find('.xiaoxi-mascot')
    expect(root.exists()).toBe(true)
    expect(root.attributes('data-state')).toBe('idle')
    expect(root.classes()).toContain('xiaoxi-mascot--idle')
    expect(root.attributes('draggable')).toBe('false')

    const img = root.find('img.xiaoxi-mascot__img')
    expect(img.exists()).toBe(true)
    expect(img.attributes('src')).toBe('/static/assistant/xiaoxi-idle.png')
    expect(img.attributes('draggable')).toBe('false')
    expect(img.attributes('alt')).toBe('')
  })

  it('开心状态切换为 happy PNG', () => {
    const wrapper = mount(XiaoXiMascot, { props: { state: 'happy' } })
    const root = wrapper.find('.xiaoxi-mascot')
    expect(root.attributes('data-state')).toBe('happy')
    expect(root.classes()).toContain('xiaoxi-mascot--happy')
    expect(wrapper.find('img.xiaoxi-mascot__img').attributes('src')).toBe('/static/assistant/xiaoxi-happy.png')
  })

  it('提醒状态切换为 remind PNG', () => {
    const wrapper = mount(XiaoXiMascot, { props: { state: 'remind' } })
    const root = wrapper.find('.xiaoxi-mascot')
    expect(root.attributes('data-state')).toBe('remind')
    expect(root.classes()).toContain('xiaoxi-mascot--remind')
    expect(wrapper.find('img.xiaoxi-mascot__img').attributes('src')).toBe('/static/assistant/xiaoxi-remind.png')
  })

  it('休息状态切换为 rest PNG，并支持自定义替代文本', () => {
    const wrapper = mount(XiaoXiMascot, { props: { state: 'rest', alt: '小析撑伞休息' } })
    const root = wrapper.find('.xiaoxi-mascot')
    expect(root.attributes('data-state')).toBe('rest')
    expect(root.classes()).toContain('xiaoxi-mascot--rest')
    const img = wrapper.find('img.xiaoxi-mascot__img')
    expect(img.attributes('src')).toBe('/static/assistant/xiaoxi-rest.png')
    expect(img.attributes('alt')).toBe('小析撑伞休息')
  })

  it('图片加载失败时回退为文字徽章“小析”，切换状态后重新加载图片', async () => {
    const wrapper = mount(XiaoXiMascot)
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
    expect(wrapper.find('img.xiaoxi-mascot__img').attributes('src')).toBe('/static/assistant/xiaoxi-happy.png')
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
      '/static/assistant/xiaoxi-idle.png',
      '/static/assistant/xiaoxi-happy.png',
      '/static/assistant/xiaoxi-remind.png',
      '/static/assistant/xiaoxi-rest.png',
    ])
    preloadAssistantMascots()
    preloadAssistantMascots()
    expect(sources).toEqual(Object.values(ASSISTANT_MASCOT_ASSETS))
    vi.unstubAllGlobals()
  })
})