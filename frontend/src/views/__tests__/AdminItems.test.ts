import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AdminItems from '@/views/admin/AdminItems.vue'

const originalInnerWidth = window.innerWidth

const mocks = vi.hoisted(() => ({
  listItems: vi.fn(),
  createItem: vi.fn(),
  updateItem: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
  useRoute: () => ({ query: {} }),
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
    // 桌面常见宽度：验证不再按屏幕宽度隐藏列，表格保留全部 10 列并交给横向滚动容器
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1280,
    })
    mocks.listItems.mockResolvedValue([item])
  })

  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: originalInnerWidth,
    })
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
    expect(wrapper.find('.page-head__text p:not(.print-description)').exists()).toBe(false)
    expect(wrapper.get('.print-description').text()).toBeTruthy()
    expect(wrapper.find('.page-head h1').text()).toBe('体测项目与计量单位')
    expect(wrapper.find('.page-head__title-row .constraint-badge').text()).toContain('口径与约束')
    expect(wrapper.find('.toolbar__search input').attributes('placeholder')).toBe(
      '搜索名称、编码、分类、学段或来源',
    )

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

  it('1280 宽度下桌面表格始终渲染全部 10 列、长文本直接完整输出，操作列详情/编辑完整存在', async () => {
    const longSource = '《国家学生体质健康标准（2014年修订）》公开附表：大学组耐力、力量、柔韧与速度项目计量口径与精度说明'
    const longDescription = '本说明用于验证长文本在表格单元格中直接完整展示，不再使用省略号或 tooltip 作为唯一查看途径。'
    mocks.listItems.mockResolvedValue([{ ...item, standardSource: longSource, description: longDescription }])
    const wrapper = await mountItems()

    const shell = wrapper.find('.table-shell')
    expect(shell.exists()).toBe(true)
    expect(shell.attributes('role')).toBe('region')
    expect(shell.attributes('tabindex')).toBe('0')
    expect(shell.attributes('aria-label')).toBe('项目字典表格，可左右滚动查看完整字段')

    const headers = wrapper.findAll('.el-table__header th .cell').map((cell) => cell.text().trim())
    expect(headers).toEqual([
      '项目编码',
      '项目名称',
      '单位 / 精度',
      '成绩方向',
      '适用人群',
      '分类',
      '标准来源',
      '说明',
      '状态',
      '操作',
    ])

    const bodyText = wrapper.find('.el-table__body').text()
    expect(bodyText).toContain(longSource)
    expect(bodyText).toContain(longDescription)

    const tableButtons = wrapper.findAll('.el-table__body button')
    const detailButton = tableButtons.find((button) => button.text().trim() === '详情')
    const editButton = tableButtons.find((button) => button.text().trim() === '编辑')
    expect(detailButton?.attributes('aria-label')).toBe('查看 50 米跑 详情')
    expect(editButton?.attributes('aria-label')).toBe('编辑 50 米跑')

    wrapper.unmount()
  })

  it('表格溢出时显示提示，Shift+滚轮与方向键横向滚动，普通滚轮不拦截', async () => {
    const wrapper = await mountItems()
    const shell = wrapper.find('.table-shell')
    const el = shell.element as HTMLElement
    Object.defineProperty(el, 'scrollWidth', { configurable: true, value: 1474 })
    Object.defineProperty(el, 'clientWidth', { configurable: true, value: 1000 })
    window.dispatchEvent(new Event('resize'))
    await flushPromises()

    const hint = wrapper.find('.table-scroll-hint')
    expect(hint.exists()).toBe(true)
    expect(hint.text()).toContain('按住 Shift 滚动滚轮或拖动底部滚动条查看完整字段')

    el.scrollLeft = 0
    await shell.trigger('wheel', { deltaY: 80, shiftKey: true })
    expect(el.scrollLeft).toBe(80)

    await shell.trigger('wheel', { deltaY: 80, shiftKey: false })
    expect(el.scrollLeft).toBe(80)

    await shell.trigger('keydown', { key: 'ArrowRight' })
    expect(el.scrollLeft).toBe(200)
    await shell.trigger('keydown', { key: 'ArrowLeft' })
    expect(el.scrollLeft).toBe(80)

    wrapper.unmount()
  })

  it('从表格打开右侧详情抽屉，完整展示长文本', async () => {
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

  it('窄屏卡片列表复用同一批分页数据，并保留详情/编辑操作', async () => {
    mocks.listItems.mockResolvedValue([
      { ...item, description: '用于验证窄屏卡片完整展示说明文字。' },
    ])
    const wrapper = await mountItems()
    const cards = wrapper.findAll('.item-card')

    expect(cards).toHaveLength(1)
    expect(cards[0].text()).toContain('50 米跑')
    expect(cards[0].text()).toContain('run50')
    expect(cards[0].text()).toContain('速度')
    expect(cards[0].text()).toContain('《国家学生体质健康标准（2014年修订）》')
    expect(cards[0].text()).toContain('用于验证窄屏卡片完整展示说明文字。')
    expect(cards[0].findAll('button').map((button) => button.text().trim())).toEqual(['详情', '编辑'])

    await cards[0].findAll('button')[1].trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('编辑项目 · run50')
    wrapper.unmount()
  })

  it('在页头下方展示权重只读说明并提供评分规则跳转，不新增权重字段', async () => {
    const wrapper = await mountItems()

    const note = wrapper.find('.weight-note')
    expect(note.exists()).toBe(true)
    expect(note.attributes('aria-label')).toContain('权重不在项目字典中维护')
    expect(note.text()).toContain('权重不在项目字典中维护')
    expect(note.text()).toContain('权重随评分规则集与分组配置')
    expect(note.text()).toContain('同一项目在不同规则集/性别年级分组下权重可能不同')
    expect(note.text()).toContain('评分规则')

    const header = wrapper.get('.page-head').element
    const table = wrapper.get('.table-shell').element
    expect(header.compareDocumentPosition(note.element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(note.element.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    // 只读说明：不提供权重输入字段或权重列
    expect(note.find('input').exists()).toBe(false)
    expect(wrapper.find('input[placeholder*="权重"]').exists()).toBe(false)

    const rulesButton = note.findAll('button').find((button) => button.text().includes('前往评分规则'))
    expect(rulesButton).toBeTruthy()
    await rulesButton!.trigger('click')
    await flushPromises()
    expect(mocks.push).toHaveBeenCalledTimes(1)
    expect(mocks.push).toHaveBeenCalledWith('/admin/rules')

    wrapper.unmount()
  })

  it('口径与约束弹窗补充权重归属说明，并保留既有约束文本', async () => {
    const wrapper = await mountItems()
    const trigger = wrapper.find('button[aria-label="查看项目字典口径与维护约束"]')
    await trigger.trigger('click')
    await flushPromises()

    const dialogText = (document.body.textContent || '').replace(/\s+/g, ' ')
    expect(dialogText).toContain('权重说明')
    expect(dialogText).toContain('权重不在项目字典中维护：权重随评分规则集与分组配置')
    expect(dialogText).toContain('请在「评分规则」中查看与调整')
    // 既有约束文本仍保留
    expect(dialogText).toContain('标准依据')
    expect(dialogText).toContain('维护字段')
    expect(dialogText).toContain('维护约束')
    expect(dialogText).toContain('不做自动换算')
    wrapper.unmount()
  })
})
