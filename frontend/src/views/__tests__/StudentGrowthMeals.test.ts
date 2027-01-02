import { mount, flushPromises } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import StudentGrowthMeals from '@/views/student/StudentGrowthMeals.vue'
import { useAuthStore } from '@/stores/auth'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  currentRoute: null as null | { value: { query: Record<string, unknown> } },
  getGrowthLabels: vi.fn(),
  getModelRoute: vi.fn(),
  listNutritionFoods: vi.fn(),
  estimateNutrition: vi.fn(),
  recommendMeals: vi.fn(),
  selectMeal: vi.fn(),
  swapMeal: vi.fn(),
  switchModelRoute: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({
    push: mocks.push,
    replace: mocks.replace,
    get currentRoute() {
      return mocks.currentRoute
    },
  }),
  useRoute: () => ({ get query() { return mocks.currentRoute?.value.query ?? {} } }),
}))

vi.mock('@/api/growth', () => ({
  getGrowthLabels: mocks.getGrowthLabels,
  getModelRoute: mocks.getModelRoute,
  listNutritionFoods: mocks.listNutritionFoods,
  estimateNutrition: mocks.estimateNutrition,
  recommendMeals: mocks.recommendMeals,
  selectMeal: mocks.selectMeal,
  swapMeal: mocks.swapMeal,
  switchModelRoute: mocks.switchModelRoute,
}))

const labels = {
  allergens: { EGG: '蛋类', SOY: '大豆', PEANUT: '花生', GLUTEN: '含麸质谷物' },
  foodCategories: { STAPLE: '主食', FRUIT: '水果', MIXED: '复合餐食', DRINK: '饮品' },
  foodSources: { SEED: '预置数据', ADMIN: '管理员录入', LLM: '大模型检索' },
  nutritionItemSources: { DISH: '菜品档案', LIBRARY: '食物营养库', MODEL: '大模型估算', UNKNOWN: '未收录' },
  mealTypes: { BREAKFAST: '早餐', LUNCH: '午餐', DINNER: '晚餐' },
  purposes: {},
}

function food(overrides: Record<string, unknown>) {
  return {
    id: 1,
    name: '食物',
    aliases: [],
    category: 'MIXED',
    categoryLabel: '复合餐食',
    energyKcal100g: 100,
    proteinG100g: 5,
    fatG100g: 2,
    carbG100g: 15,
    sodiumMg100g: 100,
    defaultServingG: 100,
    servingLabel: '一份',
    servings: [{ label: '份', grams: 100 }],
    allergens: [],
    allergenLabels: [],
    allergenInfoComplete: true,
    source: 'SEED',
    sourceLabel: '预置数据',
    modelName: null,
    enabled: true,
    lockVersion: 0,
    createdAt: '2026-12-25T00:00:00',
    updatedAt: '2026-12-25T00:00:00',
    ...overrides,
  }
}

const foods = [
  food({
    id: 52,
    name: '螺蛳粉',
    aliases: ['柳州螺蛳粉'],
    energyKcal100g: 120,
    proteinG100g: 3,
    fatG100g: 3.5,
    carbG100g: 19,
    sodiumMg100g: 650,
    defaultServingG: 500,
    servingLabel: '一碗',
    servings: [{ label: '碗', grams: 500 }],
    allergens: ['PEANUT', 'SOY'],
    allergenLabels: ['花生', '大豆'],
    allergenInfoComplete: false,
  }),
  food({
    id: 1,
    name: '米饭',
    category: 'STAPLE',
    categoryLabel: '主食',
    energyKcal100g: 116,
    proteinG100g: 2.6,
    fatG100g: 0.3,
    carbG100g: 25.9,
    sodiumMg100g: 1,
    defaultServingG: 200,
    servingLabel: '一碗',
    servings: [{ label: '碗', grams: 200 }],
    allergens: [],
    allergenLabels: [],
    allergenInfoComplete: true,
  }),
]

const lookupResponse = {
  mode: 'TEXT',
  items: [
    {
      name: '螺蛳粉 500 克',
      proteinG: 15,
      fatG: 17.5,
      known: true,
      energyKcal: 600,
      carbG: 95,
      sodiumMg: 3250,
      grams: 500,
      matchedName: '螺蛳粉',
      source: 'LIBRARY',
      sourceLabel: '食物营养库',
      allergens: ['PEANUT', 'SOY'],
      allergenLabels: ['花生', '大豆'],
      allergenInfoComplete: false,
    },
    {
      name: '神秘料理',
      proteinG: null,
      fatG: null,
      known: false,
      energyKcal: null,
      carbG: null,
      sodiumMg: null,
      grams: null,
      matchedName: null,
      source: 'UNKNOWN',
      sourceLabel: '未收录',
      allergens: [],
      allergenLabels: [],
      allergenInfoComplete: false,
    },
  ],
  totalProteinG: 15,
  totalFatG: 17.5,
  totalEnergyKcal: 600,
  totalCarbG: 95,
  totalSodiumMg: 3250,
  source: 'LIBRARY',
  modelName: null,
  fallbackReason: null,
  fallbackDetail: null,
  durationMs: 0,
  promptVersion: 'nutrition-estimate-v2',
  notices: ['营养数据为参考值：仅供了解大致摄入。'],
}

function mountPage() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  auth.user = { id: 4, login: 'student_a', displayName: '学生甲', role: 'STUDENT' } as never
  return mount(StudentGrowthMeals, {
    global: { plugins: [pinia, ElementPlus] },
    attachTo: document.body,
  })
}

function findButton(wrapper: ReturnType<typeof mountPage>, text: string) {
  const btn = wrapper.findAll('button').find((b) => b.text().replace(/\s+/g, '') === text)
  expect(btn, `按钮「${text}」应存在`).toBeTruthy()
  return btn!
}

describe('StudentGrowthMeals 外出就餐一等场景', () => {
  let wrapper: ReturnType<typeof mountPage>

  beforeEach(async () => {
    vi.clearAllMocks()
    mocks.currentRoute = ref({ query: {} })
    mocks.replace.mockReset().mockResolvedValue(undefined)
    mocks.getGrowthLabels.mockResolvedValue(labels)
    mocks.getModelRoute.mockResolvedValue({
      externalEnabled: true,
      selectedKey: 'auto',
      currentLabel: '主模型 deepseek-flash',
      mode: 'AUTO',
      options: [],
    })
    mocks.listNutritionFoods.mockResolvedValue(foods)
    mocks.estimateNutrition.mockResolvedValue(lookupResponse)
    mocks.recommendMeals.mockResolvedValue({
      date: '2026-12-25',
      mealType: 'LUNCH',
      mealTypeLabel: '午餐',
      budgetCents: 1000,
      budgetText: '10.00 元',
      feasible: false,
      message: '当前预算内暂无可行搭配',
      missingLabels: [],
      notices: [],
      combos: [],
      availableItems: [],
      excludedReasons: [],
    })
    wrapper = mountPage()
    await flushPromises()
    await nextTick()
  })

  afterEach(() => {
    wrapper.unmount()
  })

  it('默认进入「外出就餐」：加载启用食物列表并展示每 100 克营养、份量与过敏原', async () => {
    expect(mocks.listNutritionFoods).toHaveBeenCalledTimes(1)
    const text = wrapper.text()
    expect(text).toContain('外出就餐')
    expect(text).toContain('自由查询')
    expect(text).toContain('食堂选餐（可选）')
    expect(text).toContain('这一餐（校外 / 自选）')
    expect(text).toContain('螺蛳粉')
    expect(text).toContain('每 100 克：120 千卡')
    expect(text).toContain('过敏原：花生、大豆（信息不完整）')
    expect(text).toContain('默认 500 克（一碗）')
  })

  it('外出就餐左侧默认每页展示 5 条食材，右侧餐盘列表独立滚动且热量合计悬底固定', async () => {
    wrapper.unmount()
    mocks.listNutritionFoods.mockResolvedValue(
      Array.from({ length: 7 }, (_, index) => food({ id: 300 + index, name: `食材${index + 1}` })),
    )
    wrapper = mountPage()
    await flushPromises()
    await nextTick()

    expect(wrapper.findAll('.outside-food')).toHaveLength(5)
    // 分页条移出左侧食材列表，餐盘只与左侧食材卡片等高对齐，分页条单独位于其下方。
    expect(wrapper.find('.outside-list .pagination-bar').exists()).toBe(false)
    expect(wrapper.find('.outside-grid > .pagination-bar').exists()).toBe(true)
    expect(wrapper.find('.outside-tray .outside-tray__inner').exists()).toBe(true)
    const body = wrapper.find('.outside-tray__body')
    expect(body.exists()).toBe(true)
    expect(body.find('.el-empty, .state-panel').exists() || body.text().includes('还没有添加食物')).toBe(true)
    expect(wrapper.find('.outside-tray__footer').exists()).toBe(false)
    expect(wrapper.find('.outside-tray').classes()).not.toContain('hc-card--padded')

    const add = wrapper.findAll('button').find((b) => b.text().replace(/\s+/g, '') === '加入这一餐')!
    await add.trigger('click')
    await nextTick()
    // 已选食物在滚动区，热量合计与操作固定在底部 footer，不随列表滚动。
    expect(body.find('.tray-item').exists()).toBe(true)
    expect(body.find('.outside-totals').exists()).toBe(false)
    expect(wrapper.find('.outside-tray__footer .outside-totals').exists()).toBe(true)
    expect(wrapper.find('.outside-tray__footer .outside-totals__title').text()).toBe('本餐合计：')
    expect(wrapper.find('.outside-tray__footer .outside-totals__items').text()).toContain('能量')
    expect(wrapper.find('.outside-tray__footer .outside-tray__actions').exists()).toBe(true)
    // 底部数值折算说明改用与页面说明同款 PageHelpTip 链接，不再占用整段文字高度。
    expect(wrapper.find('.outside-tray__note').exists()).toBe(false)
    const actions = wrapper.find('.outside-tray__footer .outside-tray__actions')
    expect(actions.find('.page-help').exists()).toBe(true)
    expect(actions.find('.page-help').text()).toContain('数值说明')
    expect(actions.find('.page-help').attributes('aria-label')).toContain('数值按后台食物营养库「每 100 克」折算')

    await wrapper.find('.el-pagination .btn-next').trigger('click')
    await nextTick()
    expect(wrapper.findAll('.outside-food')).toHaveLength(2)
  })

  it('外出就餐搜索与忌口过敏原合并为左右工具栏：左搜索、右过敏原', async () => {
    const toolbar = wrapper.find('.outside-toolbar')
    expect(toolbar.exists()).toBe(true)
    expect(toolbar.classes()).toContain('hc-card')
    const children = Array.from(toolbar.element.children)
    expect(children[0].classList.contains('outside-search')).toBe(true)
    expect(children[1].classList.contains('outside-avoid')).toBe(true)
    expect(toolbar.find('.outside-search input').exists()).toBe(true)
    expect(findButton(wrapper, '搜索').exists()).toBe(true)
    expect(toolbar.find('.outside-avoid__label').text()).toBe('过敏原')
    expect(toolbar.findAll('.outside-avoid .el-checkbox').length).toBeGreaterThan(0)
    const clear = findButton(wrapper, '清除已选')
    expect(clear.attributes('disabled')).toBeDefined()

    const peanut = toolbar.findAll('.outside-avoid .el-checkbox').find((c) => c.text().includes('花生'))
    const soy = toolbar.findAll('.outside-avoid .el-checkbox').find((c) => c.text().includes('大豆'))
    await peanut!.find('input').setValue(true)
    await soy!.find('input').setValue(true)
    await nextTick()
    expect(toolbar.findAll('.outside-avoid .el-checkbox.is-checked').length).toBe(2)
    expect(clear.attributes('disabled')).toBeUndefined()

    await clear.trigger('click')
    await nextTick()
    expect(toolbar.findAll('.outside-avoid .el-checkbox.is-checked').length).toBe(0)
    expect(clear.attributes('disabled')).toBeDefined()
  })

  it('加入食物后按份量折算并合计，标记忌口时高亮命中过敏原，并提示信息不完整', async () => {
    const addButtons = wrapper.findAll('button').filter((b) => b.text().replace(/\s+/g, '') === '加入这一餐')
    expect(addButtons.length).toBe(2)
    await addButtons[0].trigger('click')
    await addButtons[1].trigger('click')
    await nextTick()

    const text = wrapper.text()
    // 螺蛳粉 500g：600 千卡 / 15g 蛋白 / 17.5g 脂肪 / 95g 碳水 / 3250mg 钠；米饭 200g：232 千卡 / 5.2g / 0.6g / 51.8g / 2mg
    expect(text).toContain('本餐合计：能量 832 千卡')
    expect(text).toContain('蛋白质 20.2 g')
    expect(text).toContain('脂肪 18.1 g')
    expect(text).toContain('碳水 146.8 g')
    expect(text).toContain('钠 3252 mg')
    expect(text).toContain('以下食物过敏原未标注或信息不完整：螺蛳粉')

    // 勾选忌口「花生」→ 命中提醒
    const peanut = wrapper.findAll('.outside-avoid .el-checkbox').find((c) => c.text().includes('花生'))
    expect(peanut).toBeTruthy()
    await peanut!.find('input').setValue(true)
    await nextTick()
    expect(wrapper.text()).toContain('含你标记忌口的过敏原：花生（螺蛳粉）')
  })

  it('「用自由查询核对这一餐」：带入食名与克数调用营养查询，并展示过敏原列', async () => {
    const addButtons = wrapper.findAll('button').filter((b) => b.text().replace(/\s+/g, '') === '加入这一餐')
    await addButtons[0].trigger('click')
    await addButtons[1].trigger('click')
    await nextTick()

    await findButton(wrapper, '用自由查询核对这一餐').trigger('click')
    await flushPromises()
    await nextTick()

    expect(mocks.estimateNutrition).toHaveBeenCalledWith({ foodText: '螺蛳粉 500 克、米饭 200 克' })
    const text = wrapper.text()
    expect(text).toContain('合计：能量 600 千卡')
    expect(text).toContain('花生、大豆（信息不完整）')
    expect(text).toContain('未收录，无法判断')
    expect(text).toContain('营养数据为参考值')
  })

  it('顶部职责区分说明：本页负责实际餐食，可互跳到营养目标区间页，并保留返回工作台', async () => {
    const note = wrapper.find('.scope-note')
    expect(note.exists()).toBe(true)
    expect(note.attributes('aria-label')).toBe('页面职责区分说明')
    const noteText = note.text()
    expect(noteText).toContain('本页职责：外出就餐、自由查询与食堂选餐的实际餐食')
    expect(noteText).toContain('具体某餐吃了什么、食物营养查询、过敏原提醒与校内食堂选餐组合')
    expect(noteText).toContain('每日能量与宏量营养素目标区间及三餐搭配参考')
    expect(noteText).toContain('营养目标区间与搭配参考')

    await findButton(wrapper, '去「营养目标区间与搭配参考」').trigger('click')
    expect(mocks.push).toHaveBeenCalledWith('/student/ext/nutrition')

    await findButton(wrapper, '返回工作台').trigger('click')
    expect(mocks.push).toHaveBeenCalledWith('/student/growth')
  })

  it('三模式与 ?mode= 双向同步：默认省略、切换写回、非法回退、外部更新与直达加载', async () => {
    // 默认 outside：不写 URL
    expect(wrapper.find('.el-tabs__item.is-active').text()).toContain('外出就餐')
    expect(mocks.replace).not.toHaveBeenCalled()

    // 切换到自由查询：写回 mode=lookup
    const lookupTab = wrapper.findAll('.el-tabs__item').find((item) => item.text().includes('自由查询'))!
    await lookupTab.trigger('click')
    await nextTick()
    expect(mocks.replace).toHaveBeenLastCalledWith(expect.objectContaining({ query: { mode: 'lookup' } }))

    // 外部 query 变化（浏览器前进后退）同步回页签且不重复调用 replace
    mocks.currentRoute!.value.query = { mode: 'canteen' }
    await nextTick()
    expect(wrapper.find('.el-tabs__item.is-active').text()).toContain('食堂选餐')
    expect(mocks.replace).toHaveBeenCalledTimes(1)

    // 从 URL 直达 canteen：首次进入不触发 replace，仍只加载一次食物库
    wrapper.unmount()
    mocks.replace.mockClear()
    mocks.listNutritionFoods.mockClear()
    mocks.currentRoute = ref({ query: { mode: 'canteen' } })
    wrapper = mountPage()
    await flushPromises()
    await nextTick()
    expect(wrapper.find('.el-tabs__item.is-active').text()).toContain('食堂选餐')
    expect(mocks.replace).not.toHaveBeenCalled()
    expect(mocks.listNutritionFoods).toHaveBeenCalledTimes(1)

    // 非法 mode 回退 outside
    wrapper.unmount()
    mocks.currentRoute = ref({ query: { mode: 'not-a-mode' } })
    wrapper = mountPage()
    await flushPromises()
    await nextTick()
    expect(wrapper.find('.el-tabs__item.is-active').text()).toContain('外出就餐')
    expect(mocks.replace).not.toHaveBeenCalled()
  })
})