import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import StatePanel from '@/components/StatePanel.vue'

describe('StatePanel 加载 / 空数据 / 失败重试状态', () => {
  it('loading 状态展示骨架屏与标题描述', () => {
    const wrapper = mount(StatePanel, {
      props: { type: 'loading', title: '正在加载', description: '请稍候' },
    })
    expect(wrapper.find('.el-skeleton').exists()).toBe(true)
    expect(wrapper.text()).toContain('正在加载')
    expect(wrapper.text()).toContain('请稍候')
  })

  it('empty 状态展示空数据标题与描述，不显示重试按钮', () => {
    const wrapper = mount(StatePanel, {
      props: { type: 'empty', title: '暂无成绩', description: '等待教师发布' },
    })
    expect(wrapper.find('.state-panel--empty').exists()).toBe(true)
    expect(wrapper.text()).toContain('暂无成绩')
    expect(wrapper.find('.state-panel__retry').exists()).toBe(false)
  })

  it('error 状态点击重试按钮触发 retry 事件', async () => {
    const wrapper = mount(StatePanel, {
      props: { type: 'error', title: '加载失败', description: '网络异常', retryText: '再试一次' },
    })
    expect(wrapper.text()).toContain('加载失败')
    const retry = wrapper.find('.state-panel__retry')
    expect(retry.text()).toBe('再试一次')
    await retry.trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
  })
})
