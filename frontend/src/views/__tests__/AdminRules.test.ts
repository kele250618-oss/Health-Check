import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AdminRules from '@/views/admin/AdminRules.vue'

const mocks = vi.hoisted(() => ({
  listRuleSets: vi.fn(),
  cloneRuleSet: vi.fn(),
  push: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push }),
}))

vi.mock('@/api/admin', () => ({
  listRuleSets: mocks.listRuleSets,
  cloneRuleSet: mocks.cloneRuleSet,
}))

const ruleSet = {
  id: 1,
  code: 'DEMO_2024',
  name: '演示规则',
  version: 2,
  source: '演示',
  scope: '大学',
  roundingMode: 'HALF_UP',
  status: 'DRAFT',
  isDemo: true,
  notes: null,
  ruleCount: 6,
  itemCount: 2,
  groups: ['UG1_M'],
  createdByName: '系统管理员',
  publishedByName: null,
  createdAt: '2026-12-26T10:00:00',
  publishedAt: null,
}

async function mountRules() {
  const wrapper = mount(AdminRules, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  })
  await flushPromises()
  return wrapper
}

describe('AdminRules 校验与约束', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.listRuleSets.mockResolvedValue([ruleSet])
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('按版本管理约束与校验数据约束展示规则校验与版本约束', async () => {
    const wrapper = await mountRules()
    const trigger = wrapper.find('button[aria-label="查看评分规则校验与版本约束"]')
    expect(trigger.exists()).toBe(true)
    expect(trigger.text()).toContain('校验与约束')

    await trigger.trigger('click')
    await flushPromises()

    const dialogText = (document.body.textContent || '').replace(/\s+/g, ' ')
    expect(dialogText).toContain('评分规则校验与版本约束')
    expect(dialogText).toContain('版本管理约束')
    expect(dialogText).toContain('评分规则按版本管理：草稿可编辑；启用前必须通过区间连续性、权重合计与样例校验')
    expect(dialogText).toContain('历史批次始终锁定其创建时的版本')
    expect(dialogText).toContain('校验与数据约束')
    expect(dialogText).toContain('首段区间下限必须 ≤ 0')
    expect(dialogText).toContain('加分规则数组与派生指标数组')
    wrapper.unmount()
  })
})
