import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { afterEach, describe, expect, it } from 'vitest'
import PageHeader from '@/components/PageHeader.vue'

function mountHeader(description = '测试页面说明') {
  return mount(PageHeader, {
    props: { title: '测试页面', description },
    slots: { actions: '<button class="test-action" type="button">新建项目</button>' },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  })
}

describe('PageHeader 页面说明', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('将页面说明收为操作区上方的问号帮助入口', async () => {
    const wrapper = mountHeader()
    const side = wrapper.find('.page-head__side')
    const help = side.find('.page-help')

    expect(wrapper.find('.page-head__text p:not(.print-description)').exists()).toBe(false)
    expect(wrapper.get('.print-description').text()).toBeTruthy()
    expect(help.exists()).toBe(true)
    expect(help.text()).toContain('页面说明')
    expect(help.find('.el-icon').exists()).toBe(true)
    expect(side.element.firstElementChild).toBe(help.element)
    expect(wrapper.find('.page-head__actions .test-action').exists()).toBe(true)

    await help.trigger('mouseenter')
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(document.body.textContent).toContain('测试页面说明')
    wrapper.unmount()
  })

  it('没有页面说明时不渲染帮助入口', () => {
    const wrapper = mountHeader('')
    expect(wrapper.find('.page-help').exists()).toBe(false)
    expect(wrapper.find('.page-head__actions .test-action').exists()).toBe(true)
    wrapper.unmount()
  })

  it('标题 h1 只承载标题文本，title-right 徽章按钮保持同行但不并入标题', () => {
    const wrapper = mount(PageHeader, {
      props: { title: '测试页面', description: '测试页面说明' },
      slots: {
        'title-right': '<button class="test-constraint" type="button">口径与约束</button>',
      },
      global: { plugins: [ElementPlus] },
      attachTo: document.body,
    })

    expect(wrapper.find('.page-head h1').text()).toBe('测试页面')
    const row = wrapper.find('.page-head__title-row')
    expect(row.find('h1').exists()).toBe(true)
    expect(row.find('.test-constraint').text()).toBe('口径与约束')
    expect(wrapper.find('.page-head h1 .test-constraint').exists()).toBe(false)
    wrapper.unmount()
  })
})
