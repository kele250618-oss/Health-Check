import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AdminItems from '@/views/admin/AdminItems.vue'

const mocks = vi.hoisted(() => ({
  listItems: vi.fn(),
  createItem: vi.fn(),
  updateItem: vi.fn(),
}))

vi.mock('@/api/admin', () => ({
  listItems: mocks.listItems,
  createItem: mocks.createItem,
  updateItem: mocks.updateItem,
}))

const item = {
  id: 1,
  code: 'run50',
  name: '50 米跑',
  unit: 's',
  category: '速度',
  description: null,
  valueType: 'DECIMAL',
  decimalPlaces: 1,
  direction: 'LOWER_BETTER',
  sexScope: 'ALL',
  stageScope: 'ALL',
  standardSource: '《国家学生体质健康标准（2014年修订）》',
  displayOrder: 10,
  enabled: true,
}

async function mountItems() {
  const wrapper = mount(AdminItems, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  })
  await flushPromises()
  return wrapper
}

describe('AdminItems 口径与约束', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.listItems.mockResolvedValue([item])
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('在“新建项目”上方提供页面说明入口，悬停显示说明', async () => {
    const wrapper = await mountItems()
    const side = wrapper.find('.page-head__side')
    const help = side.find('.page-help')

    expect(help.exists()).toBe(true)
    expect(help.text()).toContain('页面说明')
    expect(help.find('.el-icon').exists()).toBe(true)
    expect(help.attributes('aria-label')).toContain('维护体测项目的计量单位、精度、成绩方向与适用人群')
    expect(wrapper.find('.page-head__actions').text()).toContain('新建项目')
    expect(side.element.firstElementChild).toBe(help.element)
    expect(wrapper.find('.page-head__text p').exists()).toBe(false)

    await help.trigger('mouseenter')
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(document.body.textContent).toContain('维护体测项目的计量单位、精度、成绩方向与适用人群')
    wrapper.unmount()
  })

  it('按标准依据、维护字段与维护约束展示项目字典口径与约束', async () => {
    const wrapper = await mountItems()
    const trigger = wrapper.find('button[aria-label="查看项目字典口径与维护约束"]')
    expect(trigger.exists()).toBe(true)
    expect(trigger.text()).toContain('口径与约束')

    await trigger.trigger('click')
    await flushPromises()

    const dialogText = (document.body.textContent || '').replace(/\s+/g, ' ')
    expect(dialogText).toContain('项目字典口径与维护约束')
    expect(dialogText).toContain('标准依据')
    expect(dialogText).toContain('项目字典须依据《国家学生体质健康标准（2014年修订）》维护')
    expect(dialogText).toContain('维护字段')
    expect(dialogText).toContain('项目编码、项目名称、计量单位、分类、值类型、成绩方向、小数位数、适用性别、适用学段、展示顺序、标准来源、说明、启用状态')
    expect(dialogText).toContain('维护约束')
    expect(dialogText).toContain('项目编码创建后不可修改')
    expect(dialogText).toContain('评分规则、成绩录入单位和 CSV 预检均以项目字典为依据')
    expect(dialogText).toContain('字典补全不会自动套用国标评分表')
    expect(dialogText).toContain('不做自动换算')
    wrapper.unmount()
  })

  it('从表格打开右侧详情抽屉，完整展示被省略的长文本', async () => {
    const longSource = '《国家学生体质健康标准（2014年修订）》公开附表：大学组耐力、力量、柔韧与速度项目计量口径与精度说明'
    const longDescription = '本说明用于验证长文本不会被表格列宽截断；应完整显示在右侧抽屉中，并可在抽屉内容区纵向滚动查看。'
    mocks.listItems.mockResolvedValue([{ ...item, standardSource: longSource, description: longDescription }])
    const wrapper = await mountItems()

    const detailButton = wrapper.findAll('button').find((button) => button.text().trim() === '详情')
    expect(detailButton).toBeTruthy()
    await detailButton!.trigger('click')
    await flushPromises()

    const drawer = document.body.querySelector('.item-drawer__body')
    expect(drawer).toBeTruthy()
    expect(drawer!.textContent).toContain(item.name)
    expect(drawer!.textContent).toContain(longSource)
    expect(drawer!.textContent).toContain(longDescription)
    expect(document.body.textContent).toContain('项目字典 · 项目详情')
    wrapper.unmount()
  })
})
