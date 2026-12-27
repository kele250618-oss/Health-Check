import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import TeacherBatch from '@/views/teacher/TeacherBatch.vue'
import type { BatchDetail, ScoreAppealStaffView } from '@/api/types'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  routeQuery: {} as Record<string, string>,
  getBatch: vi.fn(),
  getBatchRoster: vi.fn(),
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
  useRouter: () => ({ push: mocks.push }),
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
  requiredItems: [],
  groupRequiredItems: {},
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
    mocks.listBatchScoreAppeals.mockResolvedValue([
      appeal(),
      appeal({ id: 32, status: 'ACCEPTED', revisionTestId: 88, revisionTestRevision: 2, revisionTestStatus: 'DRAFT' }),
      appeal({ id: 33, status: 'REJECTED', resolutionNote: '维持原成绩', resolvedByName: '王老师', resolvedAt: '2026-12-22T10:00:00' }),
    ])
  })

  afterEach(() => {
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
    expect(mocks.push).toHaveBeenCalledWith('/teacher/tests/88')
    wrapper.unmount()
  })
})
