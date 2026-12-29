import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElSelect } from 'element-plus'
import { expect, it, vi } from 'vitest'
import GrowthModelRoute from '../admin/GrowthModelRoute.vue'

const mock = vi.hoisted(() => ({ role: 'ADMIN', get: vi.fn(), change: vi.fn() }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => mock }))
vi.mock('@/api/growth', () => ({ getModelRoute: mock.get, switchModelRoute: mock.change }))
const auto = { externalEnabled: true, currentLabel: '自动', selectedKey: null,
  options: [{ key: 'auto', label: '自动' }, { key: 'primary', label: '主模型' }] }
async function render(role: string) {
  mock.role = role
  const wrapper = mount(GrowthModelRoute, { global: { plugins: [ElementPlus] } })
  await flushPromises()
  return wrapper
}
it('学生与教师没有切换控件', async () => {
  for (const role of ['STUDENT', 'TEACHER']) {
    expect((await render(role)).findComponent(ElSelect).exists()).toBe(false)
  }
})
it('管理员指定并恢复自动路由', async () => {
  mock.get.mockResolvedValue(auto)
  mock.change.mockResolvedValueOnce({ ...auto, currentLabel: '手动指定', selectedKey: 'primary' }).mockResolvedValueOnce(auto)
  const wrapper = await render('ADMIN')
  for (const key of ['primary', 'auto']) {
    wrapper.getComponent(ElSelect).vm.$emit('change', key)
    await flushPromises()
    expect(mock.change).toHaveBeenLastCalledWith(key)
    expect(wrapper.getComponent(ElSelect).props('modelValue')).toBe(key)
  }
})
it('只有自动路由时禁用下拉', async () => {
  mock.get.mockResolvedValue({ ...auto, options: auto.options.slice(0, 1) })
  const wrapper = await render('ADMIN')
  expect(wrapper.getComponent(ElSelect).props('disabled')).toBe(true)
})
it('切换失败不显示成功状态', async () => {
  mock.get.mockResolvedValue(auto)
  mock.change.mockRejectedValueOnce(new Error())
  const wrapper = await render('ADMIN')
  wrapper.getComponent(ElSelect).vm.$emit('change', 'primary')
  await flushPromises()
  expect(wrapper.get('[role=alert]').text()).toContain('刷新重试')
  expect(wrapper.findComponent(ElSelect).exists()).toBe(false)
})
it('说明仅控制 growth 模块且与扩展模型路由独立，并可跳转扩展模型渠道', async () => {
  mock.get.mockResolvedValue(auto)
  const wrapper = await render('ADMIN')
  const text = wrapper.text()
  expect(text).toContain('仅控制 growth 模块')
  expect(text).toContain('饮食营养')
  expect(text).toContain('周报')
  expect(text).toContain('扩展模型渠道')
  expect(text).toContain('ext-v2')
  expect(text).toContain('相互独立')
  expect(text).toContain('互不影响')
  const jump = wrapper.findAll('button').find((button) => button.text().includes('前往扩展模型渠道'))
  expect(jump).toBeTruthy()
  await jump!.trigger('click')
  expect(wrapper.emitted('go-channels')).toHaveLength(1)
})
it('学生与教师不展示扩展模型渠道跳转入口与路由卡片', async () => {
  for (const role of ['STUDENT', 'TEACHER']) {
    const wrapper = await render(role)
    expect(wrapper.find('.growth-route').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('前往扩展模型渠道')
  }
})
