import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import TeacherBatch from '@/views/teacher/TeacherBatch.vue'
import type {
  BatchDetail,
  RequiredItem,
  RosterRow,
  RuleSetDetail,
  ScoreAppealStaffView,
  TestDetailResponse,
} from '@/api/types'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  leaveGuard: null as null | (() => Promise<boolean> | boolean),
  routeQuery: {} as Record<string, string>,
  getBatch: vi.fn(),
  getBatchRoster: vi.fn(),
  getRuleSet: vi.fn(),
  listBatchScoreAppeals: vi.fn(),
  rejectScoreAppeal: vi.fn(),
  acceptScoreAppeal: vi.fn(),
  commitCsv: vi.fn(),
  createTest: vi.fn(),
  downloadCsvTemplate: vi.fn(),
  getTest: vi.fn(),
  previewCsv: vi.fn(),
  publishTest: vi.fn(),
  reviewExemption: vi.fn(),
  scoreTest: vi.fn(),
  updateBatchStatus: vi.fn(),
  updateTestResults: vi.fn(),
  applyForStudent: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: '1' }, query: mocks.routeQuery }),
  useRouter: () => ({ push: mocks.push, replace: mocks.replace, currentRoute: { value: { query: mocks.routeQuery } } }),
  onBeforeRouteLeave: (guard: () => Promise<boolean> | boolean) => {
    mocks.leaveGuard = guard
  },
  RouterLink: { name: 'RouterLink', props: ['to'], template: '<a><slot /></a>' },
}))

vi.mock('@/api/teacher', () => ({
  acceptScoreAppeal: mocks.acceptScoreAppeal,
  applyForStudent: mocks.applyForStudent,
  commitCsv: mocks.commitCsv,
  createTest: mocks.createTest,
  downloadCsvTemplate: mocks.downloadCsvTemplate,
  getBatch: mocks.getBatch,
  getBatchRoster: mocks.getBatchRoster,
  getRuleSet: mocks.getRuleSet,
  getTest: mocks.getTest,
  listBatchScoreAppeals: mocks.listBatchScoreAppeals,
  previewCsv: mocks.previewCsv,
  publishTest: mocks.publishTest,
  rejectScoreAppeal: mocks.rejectScoreAppeal,
  reviewExemption: mocks.reviewExemption,
  scoreTest: mocks.scoreTest,
  updateBatchStatus: mocks.updateBatchStatus,
  updateTestResults: mocks.updateTestResults,
}))

const runItem: RequiredItem = {
  decimalPlaces: 1,
  valueType: 'DECIMAL',
  code: 'run50',
  name: '50 米跑',
  unit: 's',
  category: 'speed',
  description: '50 米跑计时',
  allowNonPositive: false,
  derived: false,
}

const jumpItem: RequiredItem = {
  decimalPlaces: 1,
  valueType: 'DECIMAL',
  code: 'jump',
  name: '立定跳远',
  unit: 'cm',
  category: 'power',
  description: '立定跳远距离',
  allowNonPositive: false,
  derived: false,
}

const batch: BatchDetail = {
  id: 1,
  classId: 1,
  className: '2024级 社会体育指导与管理 1 班',
  groupCode: 'DEMO',
  name: '2026 年秋季学期模拟体测',
  term: '2026-2027 学年第一学期',
  ruleSetId: 1,
  ruleSetCode: 'DEMO_2024',
  ruleSetName: '演示规则（程序联调模拟数据）',
  ruleSetVersion: 1,
  isDemo: true,
  roundingMode: 'SUM_HALF_UP_1',
  mode: 'DEMO',
  status: 'OPEN',
  createdByName: '王老师',
  createdAt: '2026-12-20T10:00:00',
  closedAt: null,
  formalConfig: null,
  requiredItems: [runItem, jumpItem],
  groupRequiredItems: { DEMO: [runItem, jumpItem] },
  derivedCodes: [],
  stats: {
    totalStudents: 4,
    exemptCount: 0,
    pendingExemptionCount: 0,
    expectedCount: 4,
    testedCount: 2,
    pendingMakeupCount: 2,
    draftCount: 0,
    scoredCount: 0,
    reviewedCount: 0,
    notStartedCount: 0,
    archivedCount: 0,
  },
  exemptions: [],
}

function appeal(overrides: Partial<ScoreAppealStaffView> = {}): ScoreAppealStaffView {
  return {
    id: 31,
    testId: 12,
    batchId: 1,
    studentId: 4,
    studentName: '学生甲',
    studentLogin: 'student_a',
    reason: '50 米跑原始成绩与预期不一致，申请复核',
    status: 'PENDING',
    resolutionNote: null,
    resolvedBy: null,
    resolvedByName: null,
    resolvedAt: null,
    revisionTestId: null,
    revisionTestRevision: null,
    revisionTestStatus: null,
    createdAt: '2026-12-21T10:00:00',
    batchName: '2026 年秋季学期模拟体测',
    total: 86,
    grade: null,
    attemptType: 'REGULAR',
    testRevision: 1,
    ...overrides,
  }
}

const demoRuleSet: RuleSetDetail = {
  id: 1,
  code: 'DEMO_2024',
  name: '演示规则（程序联调模拟数据）',
  version: 1,
  source: '演示数据',
  scope: '演示',
  roundingMode: 'SUM_HALF_UP_1',
  status: 'ENABLED',
  isDemo: true,
  formalConfig: null,
  notes: null,
  createdBy: 1,
  createdByName: '王老师',
  publishedByName: '王老师',
  createdAt: '2026-12-20T09:00:00',
  publishedAt: '2026-12-20T09:00:00',
  groups: ['DEMO'],
  rules: [
    // run50 有三条区间规则：按 itemCode 去重取首条 0.4（而不是后续的 0.45）
    { id: 1, groupCode: 'DEMO', itemCode: 'run50', itemName: '50 米跑', unit: 's', lower: 0, upper: 8, points: 90, weight: 0.4 },
    { id: 2, groupCode: 'DEMO', itemCode: 'run50', itemName: '50 米跑', unit: 's', lower: 8, upper: 9, points: 80, weight: 0.45 },
    { id: 3, groupCode: 'DEMO', itemCode: 'jump', itemName: '立定跳远', unit: 'cm', lower: 0, upper: 180, points: 70, weight: 0.6 },
  ],
}

const gbBatch: BatchDetail = {
  ...batch,
  groupCode: 'UG1',
  ruleSetId: 2,
  ruleSetCode: 'GB_2014',
  ruleSetName: '国家学生体质健康标准（2014 年修订）',
  ruleSetVersion: 1,
  isDemo: false,
  mode: 'FORMAL',
  requiredItems: [runItem, jumpItem],
  groupRequiredItems: { UG1_M: [runItem, jumpItem], UG1_F: [runItem, jumpItem] },
}

const gbRuleSet: RuleSetDetail = {
  id: 2,
  code: 'GB_2014',
  name: '国家学生体质健康标准（2014 年修订）',
  version: 1,
  source: '教育部',
  scope: '高校',
  roundingMode: 'GB_HALF_UP',
  status: 'ENABLED',
  isDemo: false,
  formalConfig: {},
  notes: null,
  createdBy: 1,
  createdByName: '王老师',
  publishedByName: '王老师',
  createdAt: '2026-12-20T09:00:00',
  publishedAt: '2026-12-20T09:00:00',
  groups: ['UG1_M', 'UG1_F'],
  rules: [
    { id: 11, groupCode: 'UG1_M', itemCode: 'run50', itemName: '50 米跑', unit: 's', lower: 0, upper: 7, points: 100, weight: 0.3 },
    { id: 12, groupCode: 'UG1_M', itemCode: 'run50', itemName: '50 米跑', unit: 's', lower: 7, upper: 8, points: 90, weight: 0.35 },
    { id: 13, groupCode: 'UG1_M', itemCode: 'jump', itemName: '立定跳远', unit: 'cm', lower: 0, upper: 200, points: 70, weight: 0.7 },
    // 其他分组（UG1_F）的权重不得串用到当前学生分组 UG1_M
    { id: 14, groupCode: 'UG1_F', itemCode: 'run50', itemName: '50 米跑', unit: 's', lower: 0, upper: 8, points: 90, weight: 0.9 },
    { id: 15, groupCode: 'UG1_F', itemCode: 'jump', itemName: '立定跳远', unit: 'cm', lower: 0, upper: 180, points: 70, weight: 0.1 },
  ],
}

function rosterRow(overrides: Partial<RosterRow> = {}): RosterRow {
  return {
    studentId: 4,
    login: 'student_a',
    displayName: '学生甲',
    groupCode: 'DEMO',
    testId: null,
    revision: null,
    status: null,
    attemptType: null,
    total: null,
    grade: null,
    isCurrent: null,
    lockVersion: null,
    latestReportStatus: null,
    exemptionStatus: null,
    exemptionReason: null,
    ...overrides,
  }
}

function draftTest(overrides: Partial<TestDetailResponse> = {}): TestDetailResponse {
  return {
    id: 11,
    batchId: 1,
    batchName: batch.name,
    batchStatus: 'OPEN',
    batchMode: 'DEMO',
    classId: 1,
    className: batch.className,
    studentId: 4,
    studentLogin: 'student_a',
    studentName: '学生甲',
    revision: 1,
    groupCode: 'DEMO',
    ruleSetId: 1,
    ruleSetCode: 'DEMO_2024',
    ruleSetName: batch.ruleSetName,
    ruleSetVersion: 1,
    isDemo: true,
    roundingMode: 'SUM_HALF_UP_1',
    status: 'DRAFT',
    attemptType: 'REGULAR',
    total: null,
    bonusPoints: 0,
    grade: null,
    isCurrent: true,
    baseTestId: null,
    lockVersion: 1,
    createdByName: '王老师',
    createdAt: '2026-12-20T10:00:00',
    updatedAt: '2026-12-20T10:00:00',
    scoredAt: null,
    reviewedBy: null,
    reviewedByName: null,
    reviewedAt: null,
    reviewComment: null,
    publishedByName: null,
    publishedAt: null,
    archivedAt: null,
    results: [],
    missingItems: ['run50', 'jump'],
    breakdown: {
      rawTotal: null,
      bonusPoints: 0,
      capApplied: 0,
      total: null,
      grade: null,
      roundingMode: 'SUM_HALF_UP_1',
      cap: null,
      maxBonus: null,
    },
    revisions: [],
    report: null,
    exemptionStatus: null,
    canEdit: true,
    ...overrides,
  }
}

function mountPage() {
  return mount(TeacherBatch, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  })
}

function buttons(): HTMLButtonElement[] {
  return Array.from(document.body.querySelectorAll('button')) as HTMLButtonElement[]
}

function buttonWithText(text: string): HTMLButtonElement | undefined {
  return buttons().find((button) => (button.textContent || '').replace(/\s+/g, '') === text)
}

describe('TeacherBatch 成绩申诉页签', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.routeQuery = { tab: 'appeals' }
    mocks.getBatch.mockResolvedValue(batch)
    mocks.getBatchRoster.mockResolvedValue([])
    mocks.getRuleSet.mockResolvedValue(demoRuleSet)
    mocks.listBatchScoreAppeals.mockResolvedValue([
      appeal(),
      appeal({ id: 32, status: 'ACCEPTED', revisionTestId: 88, revisionTestRevision: 2, revisionTestStatus: 'DRAFT' }),
      appeal({ id: 33, status: 'REJECTED', resolutionNote: '维持原成绩', resolvedByName: '王老师', resolvedAt: '2026-12-22T10:00:00' }),
    ])
  })

  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  it('?tab=appeals 直达并加载列表；按状态展示操作', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()
    await flushPromises()

    expect(mocks.getBatch).toHaveBeenCalledWith(1)
    expect(mocks.listBatchScoreAppeals).toHaveBeenCalledWith(1, { status: undefined, keyword: '' })
    const tab = wrapper.findAll('.el-tabs__item').find((item) => item.text().includes('成绩申诉'))
    expect(tab).toBeTruthy()
    expect(tab!.classes()).toContain('is-active')
    const text = document.body.textContent || ''
    expect(text).toContain('学生甲')
    expect(text).toContain('50 米跑原始成绩与预期不一致')
    expect(text).toContain('去处理修订')
    expect(text).toContain('维持原成绩')
    expect(buttonWithText('受理更正')).toBeTruthy()
    expect(buttonWithText('驳回')).toBeTruthy()
    wrapper.unmount()
  })

  it('状态筛选重新请求服务端', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()
    await flushPromises()
    mocks.listBatchScoreAppeals.mockClear()

    const statusSelect = wrapper
      .findAllComponents({ name: 'ElSelect' })
      .find((select) => select.attributes('data-testid') === 'appeal-status-filter')
    expect(statusSelect).toBeTruthy()
    statusSelect!.vm.$emit('update:modelValue', 'PENDING')
    await flushPromises()
    await nextTick()
    await flushPromises()

    expect(mocks.listBatchScoreAppeals).toHaveBeenCalledWith(1, { status: 'PENDING', keyword: '' })
    wrapper.unmount()
  })

  it('关键词筛选重新请求服务端', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()
    await flushPromises()
    mocks.listBatchScoreAppeals.mockClear()

    const input = document.body.querySelector('input[placeholder="搜索学生姓名或学号"]') as HTMLInputElement
    expect(input).toBeTruthy()
    input.value = 'student_a'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
    await nextTick()
    await flushPromises()

    expect(mocks.listBatchScoreAppeals).toHaveBeenCalledWith(1, { status: undefined, keyword: 'student_a' })
    wrapper.unmount()
  })

  it('驳回：意见 2~500 字校验并调用接口、刷新列表', async () => {
    mocks.listBatchScoreAppeals
      .mockResolvedValueOnce([appeal()])
      .mockResolvedValueOnce([appeal({ status: 'REJECTED', resolutionNote: '材料不足，维持原成绩' })])
    mocks.rejectScoreAppeal.mockResolvedValue(appeal({ status: 'REJECTED', resolutionNote: '材料不足，维持原成绩' }))
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()
    await flushPromises()

    buttonWithText('驳回')!.click()
    await flushPromises()
    await nextTick()
    const textarea = document.body.querySelector('.appeal-action-dialog textarea') as HTMLTextAreaElement
    expect(textarea).toBeTruthy()
    textarea.value = '短'
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    expect(buttonWithText('确认驳回')!.disabled).toBe(true)

    const note = '材料不足，维持原成绩'
    textarea.value = note
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    buttonWithText('确认驳回')!.click()
    await flushPromises()
    await nextTick()
    await flushPromises()

    expect(mocks.rejectScoreAppeal).toHaveBeenCalledWith(31, note)
    expect(mocks.listBatchScoreAppeals).toHaveBeenCalledTimes(2)
    expect(document.body.textContent || '').toContain('材料不足，维持原成绩')
    wrapper.unmount()
  })

  it('受理更正：调用接口成功后跳转新修订评分页', async () => {
    mocks.listBatchScoreAppeals.mockResolvedValue([appeal()])
    mocks.acceptScoreAppeal.mockResolvedValue({
      appeal: appeal({ status: 'ACCEPTED', revisionTestId: 88, revisionTestRevision: 2, revisionTestStatus: 'DRAFT' }),
      revisionTestId: 88,
    })
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()
    await flushPromises()

    buttonWithText('受理更正')!.click()
    await flushPromises()
    await nextTick()
    const textarea = document.body.querySelector('.appeal-action-dialog textarea') as HTMLTextAreaElement
    textarea.value = '同意受理，进入更正流程'
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    buttonWithText('确认受理并创建修订')!.click()
    await flushPromises()
    await nextTick()

    expect(mocks.acceptScoreAppeal).toHaveBeenCalledWith(31, '同意受理，进入更正流程')
    expect(mocks.push).toHaveBeenCalledWith({ path: '/teacher/tests/88', query: { fromTab: 'appeals' } })
    wrapper.unmount()
  })
})

async function settle() {
  await flushPromises()
  await nextTick()
  await flushPromises()
}

function buttonIn(root: ParentNode, text: string): HTMLButtonElement | undefined {
  return Array.from(root.querySelectorAll('button')).find(
    (button) => (button.textContent || '').replace(/\s+/g, '') === text,
  ) as HTMLButtonElement | undefined
}

describe('TeacherBatch 录入精度、项目权重与快捷入口', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.routeQuery = { tab: 'entry', studentId: '4' }
    mocks.getBatch.mockResolvedValue(batch)
    mocks.getBatchRoster.mockResolvedValue([rosterRow()])
    mocks.getRuleSet.mockResolvedValue(demoRuleSet)
    mocks.getTest.mockResolvedValue(draftTest())
    mocks.createTest.mockResolvedValue(
      draftTest({ id: 20, studentId: 5, studentLogin: 'student_b', studentName: '学生乙' }),
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  function entryItem(wrapper: ReturnType<typeof mountPage>, code: string) {
    return wrapper.findAll('.entry-item').find((el) => el.find('code').text() === code)!
  }

  it('演示规则：录入区/placeholder/CSV 说明显示“演示规则（两位小数）”，权重按分组去重取首条', async () => {
    const wrapper = mountPage()
    await settle()

    expect(mocks.getRuleSet).toHaveBeenCalledWith(1)
    expect(mocks.getRuleSet).toHaveBeenCalledTimes(1)

    const banner = wrapper.find('[data-testid="entry-precision-mode"]')
    expect(banner.exists()).toBe(true)
    expect(banner.text()).toContain('演示规则（两位小数）')
    expect(banner.text()).not.toContain('正式国标（进位/取整）')

    const run50Input = entryItem(wrapper, 'run50').find('input')
    expect(run50Input.attributes('placeholder')).toContain('演示规则（两位小数）')
    expect(run50Input.attributes('placeholder')).toContain('最多两位小数')
    expect(entryItem(wrapper, 'run50').text()).toContain('演示规则（两位小数）')

    // 同一 itemCode 多条区间规则：只取首条权重占比 40%，0.45 不得展示
    expect(wrapper.find('[data-testid="item-weight-run50"]').text()).toBe('权重占比 40%')
    expect(wrapper.find('[data-testid="item-weight-jump"]').text()).toBe('权重占比 60%')
    expect(wrapper.text()).not.toContain('权重占比 45%')
    const projectHelp = wrapper
      .findAll('button.page-help')
      .find((button) => (button.attributes('aria-label') || '').includes('查看评分项目说明：'))
    expect(projectHelp).toBeTruthy()
    expect(projectHelp!.attributes('aria-label')).toContain('项目来源于当前批次绑定的规则集')
    expect(projectHelp!.attributes('aria-label')).toContain('权重占比按当前规则集与学生分组')
    expect(wrapper.text()).not.toContain('选择学生后填写必测项目')
    const entryHelp = wrapper
      .findAll('button.page-help')
      .find((button) => (button.attributes('aria-label') || '').includes('查看录入说明：'))
    expect(entryHelp).toBeTruthy()
    expect(entryHelp!.attributes('aria-label')).toContain('选择学生后填写必测项目')
    expect(entryHelp!.attributes('aria-label')).toContain('严禁 0 分替代缺项')

    // CSV 导入右侧精度说明同样显式展示当前模式
    const csvTab = wrapper.findAll('.el-tabs__item').find((item) => item.text().includes('CSV 导入'))
    await csvTab!.trigger('click')
    await settle()
    expect(wrapper.find('[data-testid="csv-precision-mode"]').text()).toContain('演示规则（两位小数）')
    expect(wrapper.text()).toContain('数值精度按“演示规则（两位小数）”校验')
    const importHelp = wrapper
      .findAll('button.page-help')
      .find((button) => (button.attributes('aria-label') || '').includes('查看导入说明：'))
    expect(importHelp).toBeTruthy()
    expect(importHelp!.attributes('aria-label')).toContain(
      '先预检再确认：预检列出每个错误所在行号；确认导入具备幂等性，同一预检编号重复提交只产生一组明细。',
    )
    wrapper.unmount()
  })

  it('正式国标：placeholder/字段错误/CSV 说明展示“正式国标（进位/取整）”，权重按 UG1_M 分组匹配', async () => {
    mocks.getBatch.mockResolvedValue(gbBatch)
    mocks.getBatchRoster.mockResolvedValue([rosterRow({ groupCode: 'UG1_M' })])
    mocks.getRuleSet.mockResolvedValue(gbRuleSet)
    mocks.getTest.mockResolvedValue(
      draftTest({
        groupCode: 'UG1_M',
        ruleSetId: 2,
        ruleSetCode: 'GB_2014',
        ruleSetName: gbBatch.ruleSetName,
        isDemo: false,
        batchMode: 'FORMAL',
      }),
    )

    const wrapper = mountPage()
    await settle()

    expect(mocks.getRuleSet).toHaveBeenCalledWith(2)
    const banner = wrapper.find('[data-testid="entry-precision-mode"]')
    expect(banner.text()).toContain('正式国标（进位/取整）')
    expect(banner.text()).not.toContain('演示规则（两位小数）')

    const run50Item = entryItem(wrapper, 'run50')
    const jumpItem = entryItem(wrapper, 'jump')
    expect(run50Item.find('input').attributes('placeholder')).toContain('正式国标（进位/取整）')
    expect(run50Item.find('input').attributes('placeholder')).toContain('第二位非零进位')
    expect(run50Item.find('input').attributes('placeholder')).toContain('保留 1 位小数')
    expect(jumpItem.find('input').attributes('placeholder')).toContain('四舍五入')
    expect(jumpItem.find('input').attributes('placeholder')).toContain('保留 1 位小数')

    // 仅匹配当前学生分组 UG1_M：run50 去重取首条 0.30；UG1_F 的 0.9/0.1 不得串用
    expect(wrapper.find('[data-testid="item-weight-run50"]').text()).toBe('权重占比 30%')
    expect(wrapper.find('[data-testid="item-weight-jump"]').text()).toBe('权重占比 70%')
    expect(wrapper.text()).not.toContain('权重占比 90%')
    expect(wrapper.text()).not.toContain('权重占比 35%')

    // 非法输入：saveEntry 的字段错误提示同样随规则模式动态生成
    const run50Input = run50Item.find('input')
    await run50Input.setValue('6.791')
    await settle()
    buttonWithText('保存草稿')!.click()
    await settle()
    const fieldError = wrapper.findAll('.entry-item__error').map((el) => el.text()).join(' ')
    expect(fieldError).toContain('正式国标（进位/取整）')
    expect(fieldError).toContain('第二位非零进位')
    expect(mocks.updateTestResults).not.toHaveBeenCalled()

    const csvTab = wrapper.findAll('.el-tabs__item').find((item) => item.text().includes('CSV 导入'))
    await csvTab!.trigger('click')
    await settle()
    expect(wrapper.find('[data-testid="csv-precision-mode"]').text()).toContain('正式国标（进位/取整）')
    wrapper.unmount()
  })

  it('规则集加载失败或分组无匹配时权重降级为“权重占比 —”，且不阻塞录入', async () => {
    mocks.getRuleSet.mockRejectedValueOnce(new Error('rule set unavailable'))
    const wrapper = mountPage()
    await settle()

    expect(wrapper.find('[data-testid="item-weight-run50"]').text()).toBe('权重占比 —')
    expect(wrapper.find('[data-testid="item-weight-jump"]').text()).toBe('权重占比 —')
    expect(wrapper.text()).toContain('规则明细加载失败')
    expect(wrapper.findAll('.entry-item')).toHaveLength(2)
    expect(wrapper.find('[data-testid="entry-precision-mode"]').exists()).toBe(true)
    wrapper.unmount()

    // 规则集存在，但当前学生分组无任何匹配规则
    document.body.innerHTML = ''
    mocks.getBatchRoster.mockResolvedValue([rosterRow({ groupCode: 'UG9_X' })])
    mocks.getRuleSet.mockResolvedValue({
      ...demoRuleSet,
      rules: [{ ...demoRuleSet.rules[0], groupCode: 'OTHER' }],
    })
    const wrapper2 = mountPage()
    await settle()
    expect(wrapper2.find('[data-testid="item-weight-run50"]').text()).toBe('权重占比 —')
    expect(wrapper2.text()).not.toContain('规则明细加载失败')
    expect(wrapper2.findAll('.entry-item')).toHaveLength(2)
    wrapper2.unmount()
  })

  it('名单快捷入口：“无法测试”只建档/留空待补测、不写 0 分，“去免测审核”切到免测审核页签', async () => {
    mocks.routeQuery = { tab: 'roster' }
    mocks.getBatchRoster.mockResolvedValue([
      rosterRow({ studentId: 5, login: 'student_b', displayName: '学生乙', testId: null, status: null }),
    ])
    const successSpy = vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => {} }) as never)

    const wrapper = mountPage()
    await settle()

    expect(buttonWithText('因故')).toBeTruthy()
    expect(buttonWithText('无法测试')).toBeTruthy()
    expect(buttonWithText('申请免测')).toBeTruthy()
    expect(buttonWithText('去免测审核')).toBeTruthy()

    buttonWithText('无法测试')!.click()
    await settle()

    expect(mocks.createTest).toHaveBeenCalledWith(1, 5, 'REGULAR')
    expect(mocks.updateTestResults).not.toHaveBeenCalled()
    const messages = successSpy.mock.calls.map((args) => String(args[0]))
    expect(messages.some((text) => text.includes('无法测试，草稿待补测'))).toBe(true)
    expect(messages.some((text) => text.includes('严禁 0 分替代缺项'))).toBe(true)

    buttonWithText('去免测审核')!.click()
    await settle()
    expect(wrapper.find('.el-tabs__item.is-active').text()).toContain('免测审核')
    wrapper.unmount()
  })

  it('录入卡片快捷入口：“因故”保留缺项草稿待补测，“去免测审核”切到免测审核页签', async () => {
    mocks.getBatchRoster.mockResolvedValue([
      rosterRow({ studentId: 4, testId: 11, status: 'DRAFT', attemptType: 'REGULAR', revision: 1 }),
    ])
    mocks.getTest.mockResolvedValue(draftTest())
    const successSpy = vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => {} }) as never)

    const wrapper = mountPage()
    await settle()

    expect(mocks.getTest).toHaveBeenCalledWith(11)
    const strip = wrapper.find('.entry-strip')
    expect(strip.exists()).toBe(true)
    expect(buttonIn(strip.element, '因故')).toBeTruthy()
    expect(buttonIn(strip.element, '无法测试')).toBeTruthy()
    expect(buttonIn(strip.element, '申请免测')).toBeTruthy()
    expect(buttonIn(strip.element, '去免测审核')).toBeTruthy()

    buttonIn(strip.element, '因故')!.click()
    await settle()
    expect(mocks.createTest).not.toHaveBeenCalled()
    expect(mocks.updateTestResults).not.toHaveBeenCalled()
    const messages = successSpy.mock.calls.map((args) => String(args[0]))
    expect(messages.some((text) => text.includes('因故，草稿待补测'))).toBe(true)

    buttonIn(strip.element, '去免测审核')!.click()
    await settle()
    expect(wrapper.find('.el-tabs__item.is-active').text()).toContain('免测审核')
    wrapper.unmount()
  })

  it('规则集只加载一次：切换学生分组时复用已加载权重，不重复请求', async () => {
    mocks.getBatchRoster.mockResolvedValue([
      rosterRow({ studentId: 4, testId: null }),
      rosterRow({ studentId: 5, login: 'student_b', displayName: '学生乙', groupCode: 'UG1_M' }),
    ])
    mocks.getRuleSet.mockResolvedValue({
      ...demoRuleSet,
      groups: ['DEMO', 'UG1_M'],
      rules: [
        ...demoRuleSet.rules,
        { id: 21, groupCode: 'UG1_M', itemCode: 'run50', itemName: '50 米跑', unit: 's', lower: 0, upper: 7, points: 100, weight: 0.3 },
        { id: 22, groupCode: 'UG1_M', itemCode: 'jump', itemName: '立定跳远', unit: 'cm', lower: 0, upper: 200, points: 80, weight: 0.7 },
      ],
    })

    const wrapper = mountPage()
    await settle()
    expect(mocks.getRuleSet).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[data-testid="item-weight-run50"]').text()).toBe('权重占比 40%')

    const entrySelect = wrapper
      .findAllComponents({ name: 'ElSelect' })
      .find(
        (select) =>
          select.attributes('id') === 'entry-student' ||
          String(select.props('placeholder') || '').includes('按姓名或账号搜索学生'),
      )
    expect(entrySelect).toBeTruthy()
    entrySelect!.vm.$emit('update:modelValue', 5)
    entrySelect!.vm.$emit('change', 5)
    await settle()

    expect(wrapper.find('[data-testid="item-weight-run50"]').text()).toBe('权重占比 30%')
    expect(wrapper.find('[data-testid="item-weight-jump"]').text()).toBe('权重占比 70%')
    expect(mocks.getRuleSet).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})

describe('TeacherBatch 阶段导航与未保存保护（T-01）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.routeQuery = {}
    mocks.leaveGuard = null
    mocks.replace.mockReset().mockResolvedValue(undefined)
    mocks.getBatch.mockResolvedValue(batch)
    mocks.getBatchRoster.mockResolvedValue([rosterRow({ studentId: 4, testId: null })])
    mocks.getRuleSet.mockResolvedValue(demoRuleSet)
    mocks.listBatchScoreAppeals.mockResolvedValue([])
    mocks.getTest.mockResolvedValue(draftTest())
    mocks.previewCsv.mockResolvedValue({
      previewId: 'pv-1',
      digest: 'abc',
      status: 'BLOCKED',
      totalRows: 1,
      validRows: 0,
      errorCount: 1,
      errors: [{ rowNumber: 2, field: 'value', message: '数值格式不正确' }],
      rows: [],
      expiresAt: '2026-12-30T12:00:00',
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  it('批次流程阶段导航仅展示现有计数并可切换页签/进入分析看板', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()
    await flushPromises()

    const nav = wrapper.find('nav.batch-flow')
    expect(nav.exists()).toBe(true)
    const steps = nav.findAll('.batch-flow__step')
    expect(steps).toHaveLength(6)
    expect(steps[0].text()).toContain('学生名单')
    expect(steps[0].text()).toContain('1 人')
    expect(steps[1].text()).toContain('未建档 1 人')
    expect(steps[3].text()).toContain('待审核 0 件')
    expect(steps[5].text()).toContain('已复核待发布 0')

    await steps[3].trigger('click')
    await flushPromises()
    await nextTick()
    expect(wrapper.find('.el-tabs__item.is-active').text()).toContain('免测审核')

    await steps[5].trigger('click')
    expect(mocks.push).toHaveBeenCalledWith('/teacher/batches/1/analytics')
    wrapper.unmount()
  })

  it('手工录入修改后离开触发确认；未改动不拦截；切换录入学生/重置后恢复干净', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      activeTab: string
      entryValues: Record<string, string>
      loadEntryStudent: (id: number) => Promise<void>
      resetEntryValues: () => void
    }
    expect(mocks.leaveGuard).toBeTruthy()
    expect(await mocks.leaveGuard!()).toBe(true)

    vm.activeTab = 'entry'
    await flushPromises()
    await nextTick()
    await vm.loadEntryStudent(4)
    await flushPromises()
    await nextTick()
    expect(await mocks.leaveGuard!()).toBe(true)

    vm.entryValues.run50 = '8.5'
    await nextTick()
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValueOnce('cancel')
    expect(await mocks.leaveGuard!()).toBe(false)
    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(String(confirmSpy.mock.calls[0][0])).toContain('离开后修改将丢失')
    expect(vm.entryValues.run50).toBe('8.5')

    vm.resetEntryValues()
    await nextTick()
    expect(await mocks.leaveGuard!()).toBe(true)
    wrapper.unmount()
  })

  it('CSV 预检未确认前离开触发确认；确认导入成功或重新选择后不拦截', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await nextTick()
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      handleCsvFile: (file: File) => Promise<void>
      confirmImport: () => Promise<void>
      resetImport: () => void
      commitResult: unknown
    }
    const file = new File(['student_login,item_code,value,unit\n'], 'scores.csv', { type: 'text/csv' })
    await vm.handleCsvFile(file)
    await flushPromises()
    await nextTick()
    vi.spyOn(ElMessageBox, 'confirm').mockRejectedValueOnce('cancel')
    expect(await mocks.leaveGuard!()).toBe(false)

    vm.resetImport()
    await nextTick()
    expect(await mocks.leaveGuard!()).toBe(true)
    wrapper.unmount()
  })
})
