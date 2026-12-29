import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import StudentExtNutrition from '@/views/student/StudentExtNutrition.vue'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  getLatestNutrition: vi.fn(),
  getNutritionHistory: vi.fn(),
  generateNutrition: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push }),
}))

vi.mock('@/api/ext', () => ({
  getLatestNutrition: mocks.getLatestNutrition,
  getNutritionHistory: mocks.getNutritionHistory,
  generateNutrition: mocks.generateNutrition,
}))

const targetRange = {
  algoVersion: 'nutrition-target-v1',
  formula: 'Mifflin-St Jeor',
  inputs: {
    heightCm: 175,
    weightKg: 70,
    bmi: 22.9,
    bodyFatPercent: 18,
    sex: 'MALE',
    age: 20,
    trainingLoad: 'MODERATE',
  },
  bmr: 1673.8,
  tdee: 2594.4,
  activityFactor: 1.55,
  energyKcal: { low: 2450, high: 2700 },
  proteinG: { low: 105, high: 140 },
  fatG: { low: 68, high: 90 },
  carbG: { low: 320, high: 370 },
  rationale: ['按 Mifflin-St Jeor 估算基础代谢', '训练负荷中等，活动系数 1.55'],
}

const latestCombos = {
  meals: [
    { name: '早餐', energyKcal: 620, proteinG: 32, fatG: 18, carbG: 78, foods: ['燕麦牛奶', '水煮蛋'] },
    { name: '午餐', energyKcal: 880, proteinG: 48, fatG: 24, carbG: 105, foods: ['米饭', '鸡胸肉', '西兰花'] },
    { name: '晚餐', energyKcal: 760, proteinG: 40, fatG: 20, carbG: 90, foods: ['杂粮饭', '清蒸鱼', '时蔬'] },
  ],
  total: { energyKcal: 2260, proteinG: 120, fatG: 62, carbG: 273 },
  tips: ['训练日可把主食均匀分配到三餐'],
}

const generatedCombos = {
  meals: [
    { name: '早餐', energyKcal: 640, proteinG: 34, fatG: 18, carbG: 80, foods: ['全麦面包', '无糖酸奶'] },
    { name: '午餐', energyKcal: 900, proteinG: 50, fatG: 24, carbG: 108, foods: ['米饭', '牛肉', '青菜'] },
    { name: '晚餐', energyKcal: 810, proteinG: 42, fatG: 22, carbG: 94, foods: ['杂粮饭', '三文鱼', '时蔬'] },
  ],
  total: { energyKcal: 2350, proteinG: 126, fatG: 64, carbG: 282 },
  tips: ['训练后可适当增加优质蛋白'],
}

function nutritionAdvice(overrides: Record<string, unknown> = {}) {
  return {
    id: 8,
    testId: 12,
    analysisOutputId: null,
    calcAlgoVersion: 'nutrition-target-v1',
    calcTargetRange: targetRange,
    foodCombos: latestCombos,
    disclaimerVersion: 'v1',
    disclaimerText: '本结果仅为一般性营养参考，不构成医疗、减重或补剂建议。',
    status: 'SUCCESS',
    providerCode: 'DEEPSEEK',
    actualModelVersion: 'deepseek-v4.1-flash',
    isFallbackSwitch: false,
    aiGenerated: true,
    disclaimerLabel: '营养免责说明',
    createdAt: '2026-12-29T09:30:00',
    ...overrides,
  }
}

function mountPage() {
  return mount(StudentExtNutrition, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  })
}

function findButton(wrapper: ReturnType<typeof mountPage>, text: string) {
  const btn = wrapper.findAll('button').find((b) => b.text().replace(/\s+/g, '') === text)
  expect(btn, `按钮「${text}」应存在`).toBeTruthy()
  return btn!
}

describe('StudentExtNutrition 营养目标区间与搭配参考', () => {
  let wrapper: ReturnType<typeof mountPage>

  beforeEach(async () => {
    vi.clearAllMocks()
    mocks.getLatestNutrition.mockResolvedValue({ testId: 12, advice: nutritionAdvice() })
    mocks.getNutritionHistory.mockResolvedValue([nutritionAdvice()])
    mocks.generateNutrition.mockResolvedValue(
      nutritionAdvice({
        id: 9,
        createdAt: '2026-12-29T11:00:00',
        foodCombos: generatedCombos,
      }),
    )
    wrapper = mountPage()
    await flushPromises()
  })

  afterEach(() => {
    wrapper.unmount()
  })

  it('顶部职责区分说明：本页负责每日目标区间与搭配参考，可互跳到饮食营养参考', async () => {
    const note = wrapper.find('.scope-note')
    expect(note.exists()).toBe(true)
    expect(note.attributes('aria-label')).toBe('页面职责区分说明')
    const noteText = note.text()
    expect(noteText).toContain('本页职责：每日营养目标区间与三餐搭配参考')
    expect(noteText).toContain('按身体信息与训练负荷计算每日能量与宏量营养素目标区间')
    expect(noteText).toContain('具体某餐吃了什么、食物营养查询与校内食堂选餐')
    expect(noteText).toContain('请前往「饮食营养参考」')

    await findButton(wrapper, '去「饮食营养参考」').trigger('click')
    expect(mocks.push).toHaveBeenCalledWith('/student/growth/meals')
  })

  it('加载最近一次营养参考：展示目标区间、三餐搭配与生成标识', async () => {
    expect(mocks.getLatestNutrition).toHaveBeenCalledTimes(1)
    expect(mocks.getNutritionHistory).toHaveBeenCalledTimes(1)

    const text = wrapper.text()
    expect(text).toContain('每日参考目标')
    expect(text).toContain('2450 ~ 2700')
    expect(text).toContain('三餐可替换搭配参考')
    expect(text).toContain('燕麦牛奶')
    expect(text).toContain('蛋白 120 g')
    expect(text).toContain('搭配建议')
    expect(text).toContain('deepseek-v4.1-flash')
    expect(text).toContain('AI生成')
    expect(text).toContain('营养免责说明')
  })

  it('生成流程不回归：提交身体信息与训练负荷，刷新结果与历史记录', async () => {
    await findButton(wrapper, '计算参考区间并生成搭配').trigger('click')
    await flushPromises()

    expect(mocks.generateNutrition).toHaveBeenCalledWith({
      heightCm: 175,
      weightKg: 70,
      bodyFatPercent: 18,
      sex: 'MALE',
      age: 20,
      trainingLoad: 'MODERATE',
      testId: null,
    })

    const text = wrapper.text()
    expect(text).toContain('全麦面包')
    expect(text).toContain('三文鱼')
    expect(text).toContain('蛋白 126 g')
    expect(text).toContain('训练后可适当增加优质蛋白')
    expect(text).toContain('#9')
    expect(text).toContain('#8')
  })
})
