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

    expect(wrapper.find('.page-head__text p').exists()).toBe(false)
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
})
