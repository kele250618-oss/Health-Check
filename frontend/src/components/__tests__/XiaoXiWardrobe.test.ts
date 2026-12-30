import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import XiaoXiWardrobe from '@/components/XiaoXiWardrobe.vue'
import type { AssistantOutfitId, AssistantPatrolPreference } from '@/utils/assistantWardrobe'

interface WardrobeProps {
  outfit?: AssistantOutfitId
  accessories?: boolean
  patrol?: boolean
  patrolPreference?: AssistantPatrolPreference
  reducedMotion?: boolean
  hidden?: boolean
}

function mountWardrobe(props: WardrobeProps = {}) {
  return mount(XiaoXiWardrobe, {
    props: {
      outfit: 'default-sport',
      accessories: true,
      patrol: true,
      patrolPreference: null,
      reducedMotion: false,
      hidden: false,
      ...props,
    },
  })
}

describe('XiaoXiWardrobe 小析换装与散步控件', () => {
  it('渲染 4 套预设并标记当前套装；点击换装发出 update:outfit', async () => {
    const wrapper = mountWardrobe({ outfit: 'review' })
    const buttons = wrapper.findAll('.pet-wardrobe__outfit')
    expect(buttons.map((b) => b.attributes('data-outfit'))).toEqual([
      'default-sport',
      'training',
      'review',
      'rest',
    ])
    expect(wrapper.find('.pet-wardrobe__outfit.is-active').attributes('data-outfit')).toBe('review')
    expect(wrapper.find('.pet-wardrobe__outfit[data-outfit="review"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.find('.pet-wardrobe__outfit[data-outfit="training"]').attributes('aria-pressed')).toBe('false')
    expect(wrapper.find('.pet-wardrobe__hint').text()).toContain('眼镜 · 记录板')

    await wrapper.find('.pet-wardrobe__outfit[data-outfit="training"]').trigger('click')
    expect(wrapper.emitted('update:outfit')?.[0]).toEqual(['training'])
  })

  it('配饰开关发出 update:accessories，并按当前状态反映 aria-checked', async () => {
    const wrapper = mountWardrobe({ accessories: true })
    const switchBtn = wrapper.find('[aria-label="显示配饰"]')
    expect(switchBtn.attributes('aria-checked')).toBe('true')
    await switchBtn.trigger('click')
    expect(wrapper.emitted('update:accessories')?.[0]).toEqual([false])

    const off = mountWardrobe({ accessories: false })
    expect(off.find('[aria-label="显示配饰"]').attributes('aria-checked')).toBe('false')
  })

  it('桌面散步开关与停靠/隐藏按钮发出对应事件，并说明巡逻策略', async () => {
    const wrapper = mountWardrobe({ patrol: true, patrolPreference: null })
    const patrolBtn = wrapper.find('[aria-label="桌面散步模式"]')
    expect(patrolBtn.attributes('aria-checked')).toBe('true')
    expect(wrapper.find('[aria-label="桌面散步模式"] small').text()).toContain('10 秒无操作归边')
    await patrolBtn.trigger('click')
    expect(wrapper.emitted('toggle-patrol')).toHaveLength(1)

    await wrapper.findAll('.pet-wardrobe__action')[0].trigger('click')
    expect(wrapper.emitted('dock')).toHaveLength(1)
    await wrapper.findAll('.pet-wardrobe__action')[1].trigger('click')
    expect(wrapper.emitted('hide')).toHaveLength(1)
  })

  it('小屏安全停靠与系统减少动态效果文案', () => {
    const narrow = mountWardrobe({ patrol: false, patrolPreference: null, reducedMotion: false })
    expect(narrow.find('[aria-label="桌面散步模式"] small').text()).toContain('小屏默认停在右下角安全区')

    const reduced = mountWardrobe({ patrol: false, patrolPreference: true, reducedMotion: true })
    expect(reduced.find('[aria-label="桌面散步模式"] small').text()).toContain('减少动态效果')
    expect(reduced.find('[aria-label="桌面散步模式"]').attributes('aria-checked')).toBe('false')

    const explicitOn = mountWardrobe({ patrol: true, patrolPreference: true })
    expect(explicitOn.find('[aria-label="桌面散步模式"] small').text()).toContain('底部安全停靠栏内散步')
  })
})
