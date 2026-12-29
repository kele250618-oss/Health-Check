import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElMessage } from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import TeacherHome from '@/views/teacher/TeacherHome.vue'
import type { BatchStats, BatchSummary, ClassView, RuleSetSummary } from '@/api/types'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  fetchDashboard: vi.fn(),
  listAccessibleClasses: vi.fn(),
  listBatches: vi.fn(),
  listRuleSets: vi.fn(),
  getClassMembers: vi.fn(),
  createBatch: vi.fn(),
  listBatchScoreAppeals: vi.fn(),
  listTeacherPrescriptions: vi.fn(),
  listTeacherReviews: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push }),
  RouterLink: { name: 'RouterLink', props: ['to'], template: '<a><slot /></a>' },
}))

vi.mock('@/api/auth', () => ({
  fetchDashboard: mocks.fetchDashboard,
}))

vi.mock('@/api/admin', () => ({
  getClassMembers: mocks.getClassMembers,
  listAccessibleClasses: mocks.listAccessibleClasses,
  listRuleSets: mocks.listRuleSets,
}))

vi.mock('@/api/teacher', () => ({
  createBatch: mocks.createBatch,
  listBatchScoreAppeals: mocks.listBatchScoreAppeals,
  listBatches: mocks.listBatches,
}))

vi.mock('@/api/ext', () => ({
  listTeacherPrescriptions: mocks.listTeacherPrescriptions,
}))

vi.mock('@/api/growth', () => ({
  listTeacherReviews: mocks.listTeacherReviews,
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({
    user: { id: 2, login: 'teacher_wang', displayName: '王老师', role: 'TEACHER' },
  }),
}))

function stats(overrides: Partial<BatchStats> = {}): BatchStats {
  return {
    totalStudents: 30,
    exemptCount: 0,
    pendingExemptionCount: 0,
    expectedCount: 30,
    testedCount: 10,
    pendingMakeupCount: 0,
    draftCount: 0,
    scoredCount: 0,
    reviewedCount: 0,
    notStartedCount: 0,
    archivedCount: 0,
    ...overrides,
  }
}

function batch(overrides: Partial<Omit<BatchSummary, 'stats'>> & { stats?: Partial<BatchStats> } = {}): BatchSummary {
  const { stats: statsOverride, ...rest } = overrides
  return {
    id: 101,
    classId: 11,
    className: '2024级 社会体育指导与管理 1 班',
    name: '2026 年秋季学期模拟体测',
    term: '2026-2027 学年第一学期',
    ruleSetId: 1,
    ruleSetCode: 'DEMO_2024',
    ruleSetName: '演示规则（程序联调模拟数据）',
    ruleSetVersion: 1,
    isDemo: true,
    mode: 'DEMO',
    status: 'OPEN',
    createdByName: '王老师',
    createdAt: '2026-12-20T10:00:00',
    closedAt: null,
    ...rest,
    stats: stats(statsOverride),
  }
}

function classView(overrides: Partial<ClassView> = {}): ClassView {
  return {
    id: 11,
    name: '2024级 社会体育指导与管理 1 班',
    academicYear: '2024',
    major: '社会体育指导与管理',
    groupCode: 'DEMO',
    studentCount: 30,
    teacherCount: 1,
    createdAt: '2026-08-31T10:00:00',
    ...overrides,
  }
}

function ruleSet(overrides: Partial<RuleSetSummary> = {}): RuleSetSummary {
  return {
    id: 1,
    code: 'DEMO_2024',
    name: '演示规则（程序联调模拟数据）',
    version: 1,
    source: 'DEMO',
    scope: 'DEMO',
    roundingMode: 'SUM_HALF_UP_1',
    status: 'ENABLED',
    isDemo: true,
    notes: null,
    ruleCount: 10,
    itemCount: 5,
    groups: ['DEMO'],
    createdByName: '系统',
    publishedByName: '系统管理员',
    createdAt: '2026-12-01T10:00:00',
    publishedAt: '2026-12-01T10:00:00',
    ...overrides,
  }
}

const pendingAppeal = (id: number) => ({ id, status: 'PENDING' })
const pendingReview = (id: number) => ({ id, status: 'PENDING_REVIEW' })
const pendingPrescription = (id: number) => ({ id, state: 'PENDING_REVIEW' })

const defaultClasses = [
  classView({ id: 11, name: '2024级 社会体育指导与管理 1 班' }),
  classView({ id: 12, name: '2024级 社会体育指导与管理 2 班' }),
]

const defaultBatches = [
  batch({
    id: 101,
    classId: 11,
    className: '2024级 社会体育指导与管理 1 班',
    name: '2026 年秋季学期模拟体测',
    stats: { pendingExemptionCount: 0, scoredCount: 3, testedCount: 12 },
  }),
  batch({
    id: 102,
    classId: 12,
    className: '2024级 社会体育指导与管理 2 班',
    name: '2025 年春季学期模拟体测',
    stats: { pendingExemptionCount: 5, testedCount: 20 },
  }),
]

function mountHome() {
  return mount(TeacherHome, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  })
}

function todoCard(wrapper: ReturnType<typeof mountHome>, key: string) {
  const card = wrapper.find(`[data-todo="${key}"]`)
  expect(card.exists(), `待办卡片 ${key} 应存在`).toBe(true)
  return card
}

function todoCount(wrapper: ReturnType<typeof mountHome>, key: string): string {
  return todoCard(wrapper, key).find('.todo-item__count').text().trim()
}

describe('TeacherHome 待办聚合', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.fetchDashboard.mockResolvedValue({
      role: 'TEACHER',
      metrics: {
        classes: 2,
        batches: 2,
        scoredTests: 4,
        reviewedTests: 2,
        pendingExemptions: 6,
        publishedTests: 8,
      },
    })
    mocks.listAccessibleClasses.mockResolvedValue(defaultClasses)
    mocks.listBatches.mockResolvedValue(defaultBatches)
    mocks.listRuleSets.mockResolvedValue([ruleSet()])
    mocks.listBatchScoreAppeals.mockImplementation((batchId: number) =>
      Promise.resolve(
        batchId === 101
          ? [pendingAppeal(301)]
          : [pendingAppeal(302), pendingAppeal(303)],
      ),
    )
    mocks.listTeacherPrescriptions.mockResolvedValue([
      pendingPrescription(401),
      pendingPrescription(402),
      pendingPrescription(403),
    ])
    mocks.listTeacherReviews.mockImplementation((classId: number) =>
      Promise.resolve(
        classId === 11 ? [pendingReview(501), pendingReview(502)] : [pendingReview(503)],
      ),
    )
  })

  afterEach(async () => {
    // ElMessage 会创建脱离 wrapper 的全局消息节点；先关闭并等待清理，避免遗留未处理拒绝。
    ElMessage.closeAll()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 35))
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('汇总四项待办计数，并按优先批次/固定路由直达', async () => {
    const wrapper = mountHome()
    await flushPromises()
    await flushPromises()

    expect(wrapper.text()).toContain('待办聚合')
    expect(wrapper.text()).not.toContain('部分待办加载失败')
    // 待审免测取 dashboard metrics.pendingExemptions（6），而非批次 stats 累加（5）
    expect(todoCount(wrapper, 'exemptions')).toBe('6')
    // 待审申诉：批次 101 有 1 条、批次 102 有 2 条，合计 3；链接优先指向 101
    expect(todoCount(wrapper, 'appeals')).toBe('3')
    expect(todoCount(wrapper, 'prescriptions')).toBe('3')
    // 待复核周报：班级 11 有 2 条、班级 12 有 1 条，合计 3
    expect(todoCount(wrapper, 'reviews')).toBe('3')

    expect(mocks.listBatchScoreAppeals).toHaveBeenCalledTimes(2)
    expect(mocks.listBatchScoreAppeals).toHaveBeenCalledWith(101, { status: 'PENDING' })
    expect(mocks.listBatchScoreAppeals).toHaveBeenCalledWith(102, { status: 'PENDING' })
    expect(mocks.listTeacherPrescriptions).toHaveBeenCalledTimes(1)
    expect(mocks.listTeacherPrescriptions).toHaveBeenCalledWith('PENDING_REVIEW')
    expect(mocks.listTeacherReviews).toHaveBeenCalledTimes(2)
    expect(mocks.listTeacherReviews).toHaveBeenCalledWith(11, 'PENDING_REVIEW')
    expect(mocks.listTeacherReviews).toHaveBeenCalledWith(12, 'PENDING_REVIEW')

    await todoCard(wrapper, 'exemptions').trigger('click')
    expect(mocks.push).toHaveBeenLastCalledWith('/teacher/batches/102?tab=exemptions')
    await todoCard(wrapper, 'appeals').trigger('click')
    expect(mocks.push).toHaveBeenLastCalledWith('/teacher/batches/101?tab=appeals')
    await todoCard(wrapper, 'prescriptions').trigger('click')
    expect(mocks.push).toHaveBeenLastCalledWith('/teacher/ext/prescriptions')
    await todoCard(wrapper, 'reviews').trigger('click')
    expect(mocks.push).toHaveBeenLastCalledWith('/teacher/growth/reviews')
    expect(mocks.push).toHaveBeenCalledTimes(4)

    wrapper.unmount()
  })

  it('dashboard 缺少 pendingExemptions 时按批次 stats 累加兜底', async () => {
    mocks.fetchDashboard.mockResolvedValue({
      role: 'TEACHER',
      metrics: { classes: 2, batches: 2, scoredTests: 0, reviewedTests: 0, publishedTests: 0 },
    })
    mocks.listBatches.mockResolvedValue([
      batch({ id: 101, stats: { pendingExemptionCount: 2 } }),
      batch({ id: 102, stats: { pendingExemptionCount: 3 } }),
    ])

    const wrapper = mountHome()
    await flushPromises()
    await flushPromises()

    expect(todoCount(wrapper, 'exemptions')).toBe('5')
    await todoCard(wrapper, 'exemptions').trigger('click')
    expect(mocks.push).toHaveBeenLastCalledWith('/teacher/batches/101?tab=exemptions')

    wrapper.unmount()
  })

  it('无批次、无班级时不调用申诉与周报接口，免测/申诉链接降级到教师首页', async () => {
    mocks.fetchDashboard.mockResolvedValue({
      role: 'TEACHER',
      metrics: { classes: 0, batches: 0, pendingExemptions: 0 },
    })
    mocks.listAccessibleClasses.mockResolvedValue([])
    mocks.listBatches.mockResolvedValue([])
    mocks.listRuleSets.mockResolvedValue([])

    const wrapper = mountHome()
    await flushPromises()
    await flushPromises()

    expect(mocks.listBatchScoreAppeals).not.toHaveBeenCalled()
    expect(mocks.listTeacherReviews).not.toHaveBeenCalled()
    // 处方待办不依赖批次/班级，仍应正常加载
    expect(mocks.listTeacherPrescriptions).toHaveBeenCalledTimes(1)
    expect(mocks.listTeacherPrescriptions).toHaveBeenCalledWith('PENDING_REVIEW')

    expect(todoCount(wrapper, 'exemptions')).toBe('0')
    expect(todoCount(wrapper, 'appeals')).toBe('0')
    expect(todoCount(wrapper, 'prescriptions')).toBe('3')
    expect(todoCount(wrapper, 'reviews')).toBe('0')
    expect(wrapper.text()).toContain('还没有体测批次')

    await todoCard(wrapper, 'exemptions').trigger('click')
    expect(mocks.push).toHaveBeenLastCalledWith('/teacher')
    await todoCard(wrapper, 'appeals').trigger('click')
    expect(mocks.push).toHaveBeenLastCalledWith('/teacher')

    wrapper.unmount()
  })

  it('部分待办接口失败时降级展示：页面主流程不失败，可用计数与部分失败提示保留', async () => {
    mocks.listBatchScoreAppeals.mockImplementation((batchId: number) =>
      batchId === 101
        ? Promise.reject(new Error('appeals 101 failed'))
        : Promise.resolve([pendingAppeal(302), pendingAppeal(303)]),
    )
    mocks.listTeacherPrescriptions.mockRejectedValue(new Error('prescriptions failed'))
    mocks.listTeacherReviews.mockImplementation((classId: number) =>
      classId === 11
        ? Promise.reject(new Error('reviews 11 failed'))
        : Promise.resolve([pendingReview(503)]),
    )

    const wrapper = mountHome()
    await flushPromises()
    await flushPromises()

    // 主流程与批次列表仍然渲染，不落入整页错误态
    expect(wrapper.text()).toContain('待办聚合')
    expect(wrapper.text()).toContain('2026 年秋季学期模拟体测')
    expect(wrapper.text()).not.toContain('工作台加载失败')
    expect(wrapper.text()).toContain('部分待办加载失败')

    expect(todoCount(wrapper, 'exemptions')).toBe('6')
    // 申诉：101 失败不影响 102 的 2 条，链接跳过失败批次
    expect(todoCount(wrapper, 'appeals')).toBe('2')
    expect(todoCount(wrapper, 'prescriptions')).toBe('0')
    // 周报：班级 11 失败不影响班级 12 的 1 条
    expect(todoCount(wrapper, 'reviews')).toBe('1')

    await todoCard(wrapper, 'appeals').trigger('click')
    expect(mocks.push).toHaveBeenLastCalledWith('/teacher/batches/102?tab=appeals')
    await todoCard(wrapper, 'prescriptions').trigger('click')
    expect(mocks.push).toHaveBeenLastCalledWith('/teacher/ext/prescriptions')

    wrapper.unmount()
  })

  it('保留既有批次列表、新建批次弹窗与规则预览', async () => {
    const wrapper = mountHome()
    await flushPromises()
    await flushPromises()

    expect(wrapper.text()).toContain('学生体育测试成绩登记批次')
    expect(wrapper.text()).toContain('2026 年秋季学期模拟体测')
    expect(wrapper.text()).toContain('2025 年春季学期模拟体测')
    expect(wrapper.text()).toContain('进入成绩登记')

    const createButton = wrapper
      .findAll('button')
      .find((button) => button.text().replace(/\s+/g, '') === '新建体测批次')
    expect(createButton, '页头「新建体测批次」按钮应存在').toBeTruthy()
    await createButton!.trigger('click')
    await flushPromises()
    await nextTick()

    const dialogText = document.body.textContent || ''
    expect(dialogText).toContain('评分规则版本')
    expect(dialogText).toContain('模拟数据批次（DEMO）')
    expect(dialogText).toContain('创建并进入批次')
    expect(dialogText).toContain('演示规则（程序联调模拟数据）')

    wrapper.unmount()
  })
})
