import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ElementPlus, { ElInputNumber, ElMessage, ElMessageBox, ElSelect } from 'element-plus'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import StudentGrowthPlan from '@/views/student/StudentGrowthPlan.vue'
import { ApiError } from '@/api/http'
import type { FittVpDraft, PrescriptionView } from '@/api/ext'
import type {
  ConsentView,
  EvidenceView,
  GrowthLabels,
  GrowthStatus,
  PlanHistoryItem,
  PlanPreviewResponse,
  PlanView,
  ProfileResponse,
  SessionView,
} from '@/api/growth'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  leaveGuard: null as null | (() => Promise<boolean> | boolean),
  query: {} as Record<string, string | string[] | null | undefined>,
  getMyPrescription: vi.fn(),
  getGrowthStatus: vi.fn(),
  getGrowthLabels: vi.fn(),
  getCurrentPlan: vi.fn(),
  listPlanHistory: vi.fn(),
  listPlanCalendar: vi.fn(),
  getProfile: vi.fn(),
  previewPlan: vi.fn(),
  confirmPlan: vi.fn(),
  pausePlan: vi.fn(),
  requestResume: vi.fn(),
  rescheduleSession: vi.fn(),
  submitAdjustment: vi.fn(),
  submitSessionLog: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: mocks.query }),
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
  onBeforeRouteLeave: (guard: () => Promise<boolean> | boolean) => {
    mocks.leaveGuard = guard
  },
  RouterLink: { name: 'RouterLink', props: ['to'], template: '<a><slot /></a>' },
}))

vi.mock('@/api/ext', () => ({
  getMyPrescription: mocks.getMyPrescription,
}))

vi.mock('@/api/growth', () => ({
  getGrowthStatus: mocks.getGrowthStatus,
  getGrowthLabels: mocks.getGrowthLabels,
  getCurrentPlan: mocks.getCurrentPlan,
  listPlanHistory: mocks.listPlanHistory,
  listPlanCalendar: mocks.listPlanCalendar,
  getProfile: mocks.getProfile,
  previewPlan: mocks.previewPlan,
  confirmPlan: mocks.confirmPlan,
  pausePlan: mocks.pausePlan,
  requestResume: mocks.requestResume,
  rescheduleSession: mocks.rescheduleSession,
  submitAdjustment: mocks.submitAdjustment,
  submitSessionLog: mocks.submitSessionLog,
}))

const wrappers: VueWrapper[] = []

function evidence(itemCode: string, itemName: string): EvidenceView {
  return {
    itemCode,
    itemName,
    unit: '秒',
    direction: 'LOWER_BETTER',
    value: 8.2,
    points: 80,
    weight: 0.4,
    contribution: 32,
    ruleId: 1,
    rangeLower: 8,
    rangeUpper: 9,
    simulated: false,
  }
}

function consent(purpose: string, status: string): ConsentView {
  return {
    purpose,
    label: purpose === 'TRAINING' ? '训练安排' : '体质画像',
    description: '',
    status,
    statusLabel: status === 'ACTIVE' ? '已授权' : '未授权',
    version: 'v1',
    grantedAt: status === 'ACTIVE' ? '2026-12-01T10:00:00' : null,
    withdrawnAt: null,
  }
}

const labels: GrowthLabels = {
  purposes: {},
  dimensions: {},
  directions: {},
  slots: { MORNING: '上午', AFTERNOON: '下午', EVENING: '晚上' },
  slotTimes: {},
  venues: { ANY: '任意场地', TRACK: '田径场', GYM: '健身房' },
  equipment: { NONE: '无器材', DUMBBELL: '哑铃' },
  planStatuses: {},
  freezeReasons: {},
  pauseReasons: {},
  outcomes: {},
  adjustmentTypes: {},
  adjustmentStatuses: {},
  reviewStatuses: {},
  foodGroups: {},
  allergens: {},
  mealTypes: {},
  crossContact: {},
  foodCategories: {},
  foodSources: {},
  nutritionItemSources: {},
}

function status(overrides: Partial<GrowthStatus> = {}): GrowthStatus {
  return {
    enabled: true,
    featureSwitchNote: '',
    consents: [consent('PROFILE', 'ACTIVE'), consent('TRAINING', 'ACTIVE')],
    hasPublishedTest: true,
    latestTestId: 11,
    latestBatchName: '2026 模拟体测',
    latestTotal: '86.0',
    eligibilityCode: 'OK',
    eligibilityMessage: '',
    growthModuleVisible: true,
    ...overrides,
  }
}

function profile(): ProfileResponse {
  return {
    testId: 11,
    batchName: '2026 模拟体测',
    term: '2026-2027 学年第一学期',
    revision: 1,
    groupCode: 'DEMO',
    ruleSetCode: 'DEMO_2024',
    ruleSetVersion: 1,
    demo: true,
    total: 86,
    definitionVersion: 'v1',
    dimensionVersionNote: '',
    dimensions: [],
    bodyDimensions: [],
    strengthItems: [evidence('jump', '立定跳远')],
    focusCandidates: [evidence('run50', '50 米跑')],
    focusTie: false,
    focusNote: '本次仅有 1 个已测评分项目，暂不做相对强弱比较。',
    baselineComparable: false,
    baselineNote: '',
    changes: [],
    notices: [],
  }
}

function draft(overrides: Partial<FittVpDraft> = {}): FittVpDraft {
  return {
    focusItems: ['run50', 'jump'],
    frequency: { sessionsPerWeek: 3, note: '每周 3 次' },
    intensity: { rpeLow: 4, rpeHigh: 6, note: '中等强度' },
    time: { minutesLow: 20, minutesHigh: 45, note: '每次 20–45 分钟' },
    type: { aerobic: ['慢跑'], strength: ['自重深蹲'], flexibility: ['拉伸'] },
    volume: { weeklyMinutesLow: 60, weeklyMinutesHigh: 135, note: '每周累计' },
    progression: { note: '循序渐进' },
    safety: ['出现胸痛立即停止'],
    ...overrides,
  }
}

function prescription(overrides: Partial<PrescriptionView> = {}): PrescriptionView {
  return {
    id: 301,
    testId: 11,
    analysisOutputId: null,
    weaknessTags: 'run50',
    screeningLevel: 'LOW',
    fittVpDraft: draft(),
    referralAdvice: null,
    state: 'APPROVED',
    executable: true,
    reviewerId: 2,
    reviewerName: '王老师',
    reviewComment: '方案可行',
    reviewedAt: '2026-12-29T10:00:00',
    lockVersion: 1,
    createdAt: '2026-12-29T09:00:00',
    updatedAt: '2026-12-29T10:00:00',
    statusNote: null,
    disclaimer: null,
    ...overrides,
  }
}

function plan(overrides: Partial<PlanView> = {}): PlanView {
  return {
    id: 9,
    studentId: 4,
    testId: 11,
    testRevision: 1,
    batchId: 2,
    weekStart: '2026-12-28',
    goalItemCode: 'run50',
    goalItemName: '50 米跑',
    status: 'ACTIVE',
    statusLabel: '执行中',
    pauseReason: null,
    pauseNote: null,
    freezeReason: null,
    freezeReasonText: null,
    strategyVersion: 'PLAN-STRATEGY-v1',
    sourceRevision: 'test:11:r1',
    version: 1,
    confirmedAt: '2026-12-29T09:00:00',
    sessions: [],
    editable: true,
    editableNote: null,
    notices: [],
    ...overrides,
  }
}

interface MountOptions {
  trainingStatus?: string
  profileData?: ProfileResponse | null
  currentPlan?: PlanView | null
  history?: PlanHistoryItem[]
  calendar?: SessionView[]
  prescription?: PrescriptionView
  prescriptionError?: unknown
  previewData?: PlanPreviewResponse
}

function prescriptionPreview(overrides: Partial<PlanPreviewResponse> = {}): PlanPreviewResponse {
  return {
    previewId: 'PV-1',
    previewNo: 'PV-1',
    expiresAt: '2026-12-30T10:00:00',
    testId: 11,
    testRevision: 1,
    sourceRevision: 'test:11:r1',
    weekStart: '2026-12-28',
    strategyVersion: 'PLAN-STRATEGY-v1',
    focusItemCode: 'run50',
    focusItemName: '50 米跑',
    targetSessions: 3,
    feasible: true,
    conflictMessage: null,
    sessions: [
      {
        day: 1,
        date: '2026-12-28',
        slot: 'EVENING',
        startTime: '19:00',
        templateId: 1,
        templateCode: 'SPRINT_STARTS',
        templateVersion: 1,
        name: '起跑反应练习',
        category: '速度',
        durationMinutes: 15,
        intensityLow: 4,
        intensityHigh: 6,
        venue: 'TRACK',
        equipment: [],
        reason: '目标项目为50 米跑；已按训练指南 #301 补充运动类型、强度区间与安全提示',
        description: '练习起跑与加速。\n训练指南要点：运动类型：有氧：慢跑；力量：自重深蹲；柔韧：拉伸；强度区间：RPE 4–6（中等强度）',
        alternatives: [],
        warmup: '热身',
        cooldown: '放松',
        stopTips: '出现不适应立即停止。\n训练指南安全提示：出现胸痛立即停止',
        prescriptionId: 301,
        prescriptionGuide: '运动类型：有氧：慢跑；力量：自重深蹲；柔韧：拉伸；强度区间：RPE 4–6（中等强度）',
        prescriptionSafety: ['出现胸痛立即停止'],
      },
    ],
    unfilledReasons: [],
    notes: ['已引用教师审核通过的训练指南 #301'],
    prescriptionId: 301,
    prescriptionSource: {
      prescriptionId: 301,
      testId: 11,
      sourceLockVersion: 1,
      screeningLevel: 'LOW',
      reviewerName: '王老师',
      reviewedAt: '2026-12-29T10:00:00',
      sessionsPerWeek: 3,
      rpeLow: 4,
      rpeHigh: 6,
      minutesLow: 20,
      minutesHigh: 45,
      focusItems: ['run50'],
      type: { aerobic: ['慢跑'], strength: ['自重深蹲'], flexibility: ['拉伸'] },
      safety: ['出现胸痛立即停止'],
      contentSummary: '有氧：慢跑；力量：自重深蹲；柔韧：拉伸',
      intensitySummary: 'RPE 4–6（中等强度）',
      safetySummary: '出现胸痛立即停止',
      guideSummary: '运动类型：有氧：慢跑；力量：自重深蹲；柔韧：拉伸；强度区间：RPE 4–6（中等强度）',
    },
    ...overrides,
  }
}

async function mountPlan(
  query: Record<string, string | string[] | null | undefined> = {},
  options: MountOptions = {},
) {
  mocks.query = query
  mocks.getGrowthStatus.mockResolvedValue(
    status({
      consents: [
        consent('PROFILE', 'ACTIVE'),
        consent('TRAINING', options.trainingStatus || 'ACTIVE'),
      ],
    }),
  )
  mocks.getGrowthLabels.mockResolvedValue(labels)
  mocks.getCurrentPlan.mockResolvedValue(options.currentPlan ?? null)
  mocks.listPlanHistory.mockResolvedValue(options.history ?? [])
  mocks.listPlanCalendar.mockResolvedValue(options.calendar ?? [])
  mocks.getProfile.mockResolvedValue(options.profileData === undefined ? profile() : options.profileData)
  if (options.previewData) {
    mocks.previewPlan.mockResolvedValue(options.previewData)
  }
  if (options.prescriptionError !== undefined) {
    mocks.getMyPrescription.mockRejectedValue(options.prescriptionError)
  } else {
    mocks.getMyPrescription.mockResolvedValue(options.prescription ?? prescription())
  }
  const wrapper = mount(StudentGrowthPlan, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  })
  wrappers.push(wrapper)
  await flushPromises()
  await flushPromises()
  await flushPromises()
  return wrapper
}

function formNumbers(wrapper: VueWrapper) {
  const form = wrapper.find('.preview-form')
  const inputs = form.findAllComponents(ElInputNumber)
  // 模板顺序：单次时长上限（maxMinutes）在前、每周目标次数（targetSessions）在后
  return { maxMinutes: inputs[0], targetSessions: inputs[1] }
}

function formFocus(wrapper: VueWrapper) {
  return wrapper.find('.preview-form').findAllComponents(ElSelect)[0]
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.push.mockReset().mockResolvedValue(undefined)
  mocks.replace.mockReset().mockResolvedValue(undefined)
  mocks.leaveGuard = null
  mocks.query = {}
  mocks.getMyPrescription.mockReset()
  mocks.getGrowthStatus.mockReset()
  mocks.getGrowthLabels.mockReset()
  mocks.getCurrentPlan.mockReset()
  mocks.listPlanHistory.mockReset()
  mocks.listPlanCalendar.mockReset()
  mocks.getProfile.mockReset()
  mocks.previewPlan.mockReset()
  mocks.confirmPlan.mockReset()
})

afterEach(async () => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  ElMessage.closeAll()
  await flushPromises()
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('StudentGrowthPlan 处方草案安全预填', () => {
  it('校验处方后自动带入项目/次数/时长/默认可用时段并直接触发一次预览，带 prescriptionId 且不自动确认', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-02T10:00:00'))
    const wrapper = await mountPlan(
      { prescriptionId: '301' },
      { prescription: prescription(), previewData: prescriptionPreview() },
    )

    expect(mocks.getMyPrescription).toHaveBeenCalledTimes(1)
    expect(mocks.getMyPrescription).toHaveBeenCalledWith(301)
    expect(formFocus(wrapper).props('modelValue')).toBe('run50')
    const { maxMinutes, targetSessions } = formNumbers(wrapper)
    expect(maxMinutes.props('modelValue')).toBe(45)
    expect(targetSessions.props('modelValue')).toBe(3)

    expect(mocks.previewPlan).toHaveBeenCalledTimes(1)
    expect(mocks.previewPlan).toHaveBeenCalledWith({
      focus: 'run50',
      venue: 'ANY',
      weekStart: '2027-01-04',
      availabilityWindows: [
        { startAt: '2027-01-04T19:00:00', endAt: '2027-01-04T20:00:00' },
        { startAt: '2027-01-06T19:00:00', endAt: '2027-01-06T20:00:00' },
        { startAt: '2027-01-08T19:00:00', endAt: '2027-01-08T20:00:00' },
      ],
      maxMinutes: 45,
      equipment: [],
      targetSessions: 3,
      prescriptionId: 301,
    })
    expect(mocks.confirmPlan).not.toHaveBeenCalled()

    const hint = wrapper.find('.prescription-prefill-alert')
    expect(hint.exists()).toBe(true)
    expect(hint.text()).toContain('指南预填说明')
    const hintText = hint.attributes('aria-label') || ''
    expect(hintText).toContain(
      '已按教师审核通过的训练指南自动带入关注项目、每周次数、单次时长上限与默认可用时段，并直接生成计划预览',
    )
    expect(hintText).toContain('关注项目「50 米跑」')
    expect(hintText).toContain('周一、周三、周五 晚上')

    const previewResult = wrapper.find('.preview-result')
    expect(previewResult.exists()).toBe(true)
    const sourceHelp = previewResult.find('.preview-prescription-source')
    expect(sourceHelp.text()).toContain('已按训练指南 #301 生成预览')
    const sourceHelpText = sourceHelp.attributes('aria-label') || ''
    expect(sourceHelpText).toContain('RPE 4–6')
    expect(sourceHelpText).toContain('安全提示：出现胸痛立即停止')
  })

  it('自动预览后学生可调整日期时间区间与条件重新预览，仍携带来源 prescriptionId 且不自动确认', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-02T10:00:00'))
    const wrapper = await mountPlan(
      { prescriptionId: '301' },
      { prescription: prescription(), previewData: prescriptionPreview() },
    )
    const vm = wrapper.vm as unknown as {
      previewForm: { maxMinutes: number; windows: { range: string[] }[] }
    }
    vm.previewForm.maxMinutes = 30
    vm.previewForm.windows = [
      { range: ['2027-01-06 09:30:15', '2027-01-06 10:15:15'] },
      { range: ['2027-01-08 09:30:15', '2027-01-08 10:15:15'] },
      { range: ['2027-01-10 09:30:15', '2027-01-10 10:15:15'] },
    ]
    await nextTick()
    mocks.previewPlan.mockClear()
    mocks.previewPlan.mockResolvedValue(prescriptionPreview())

    const previewBtn = wrapper.findAll('button').find((b) => b.text().includes('生成预览'))
    await previewBtn!.trigger('click')
    await flushPromises()
    await nextTick()

    expect(mocks.previewPlan).toHaveBeenCalledTimes(1)
    expect(mocks.previewPlan).toHaveBeenCalledWith({
      focus: 'run50',
      venue: 'ANY',
      weekStart: '2027-01-04',
      availabilityWindows: [
        { startAt: '2027-01-06T09:30:15', endAt: '2027-01-06T10:15:15' },
        { startAt: '2027-01-08T09:30:15', endAt: '2027-01-08T10:15:15' },
        { startAt: '2027-01-10T09:30:15', endAt: '2027-01-10T10:15:15' },
      ],
      maxMinutes: 30,
      equipment: [],
      targetSessions: 3,
      prescriptionId: 301,
    })
    expect(mocks.confirmPlan).not.toHaveBeenCalled()
  })

  it('invalid prescriptionId 直接拦截，不调用接口、不预填任何参数，并返回中文提示', async () => {
    const wrapper = await mountPlan({ prescriptionId: 'abc' })

    expect(mocks.getMyPrescription).not.toHaveBeenCalled()
    const error = wrapper.find('.prescription-prefill-error')
    expect(error.exists()).toBe(true)
    expect(error.text()).toContain('prescriptionId 无效')
    expect(formFocus(wrapper).props('modelValue')).toBe('')
    const { maxMinutes, targetSessions } = formNumbers(wrapper)
    expect(maxMinutes.props('modelValue')).toBe(20)
    expect(targetSessions.props('modelValue')).toBe(2)
    expect(wrapper.find('.prescription-prefill-alert').exists()).toBe(false)
    expect(mocks.previewPlan).not.toHaveBeenCalled()
    expect(mocks.confirmPlan).not.toHaveBeenCalled()
  })

  it('处方不属于当前学生（接口 403/404）时拦截预填并提示重新从本人处方页进入', async () => {
    const wrapper = await mountPlan(
      { prescriptionId: '301' },
      { prescriptionError: new ApiError(403, 'FORBIDDEN', '无权访问他人成绩') },
    )

    expect(mocks.getMyPrescription).toHaveBeenCalledWith(301)
    const error = wrapper.find('.prescription-prefill-error')
    expect(error.exists()).toBe(true)
    expect(error.text()).toContain('该处方不存在或不属于当前学生')
    expect(formFocus(wrapper).props('modelValue')).toBe('')
    const { maxMinutes, targetSessions } = formNumbers(wrapper)
    expect(maxMinutes.props('modelValue')).toBe(20)
    expect(targetSessions.props('modelValue')).toBe(2)
    expect(wrapper.find('.prescription-prefill-alert').exists()).toBe(false)
  })

  it('服务端返回未通过复核或 HIGH 的处方时拦截预填并给出中文原因', async () => {
    for (const [item, expected] of [
      [prescription({ state: 'PENDING_REVIEW', screeningLevel: 'LOW' }), '尚未通过教师复核'],
      [prescription({ state: 'REJECTED', screeningLevel: 'LOW', fittVpDraft: null }), '尚未通过教师复核'],
      [prescription({ state: 'APPROVED', screeningLevel: 'HIGH', fittVpDraft: null }), 'HIGH（高风险）'],
      [prescription({ state: 'APPROVED', screeningLevel: 'LOW', fittVpDraft: null }), '缺少 FITT-VP 草案参数'],
    ] as const) {
      const wrapper = await mountPlan({ prescriptionId: '301' }, { prescription: item })
      const error = wrapper.find('.prescription-prefill-error')
      expect(error.exists(), item.state).toBe(true)
      expect(error.text(), item.state).toContain(expected)
      expect(wrapper.find('.prescription-prefill-alert').exists(), item.state).toBe(false)
      const { maxMinutes, targetSessions } = formNumbers(wrapper)
      expect(maxMinutes.props('modelValue'), item.state).toBe(20)
      expect(targetSessions.props('modelValue'), item.state).toBe(2)
      expect(formFocus(wrapper).props('modelValue'), item.state).toBe('')
      wrapper.unmount()
      wrappers.splice(wrappers.indexOf(wrapper), 1)
    }
  })

  it('每周次数钳制在 1–7、时长上限钳制在 10–120；关注项目不在可选列表时留空并提示手动选择', async () => {
    const high = await mountPlan(
      { prescriptionId: '301' },
      {
        prescription: prescription({
          fittVpDraft: draft({
            focusItems: ['situp'],
            frequency: { sessionsPerWeek: 99, note: '' },
            time: { minutesLow: 20, minutesHigh: 999, note: '' },
          }),
        }),
      },
    )
    const highNumbers = formNumbers(high)
    expect(highNumbers.targetSessions.props('modelValue')).toBe(7)
    expect(highNumbers.maxMinutes.props('modelValue')).toBe(120)
    expect(formFocus(high).props('modelValue')).toBe('')
    const highHint = high.find('.prescription-prefill-alert')
    expect(highHint.exists()).toBe(true)
    expect(highHint.text()).toContain('不在当前可选项目列表中')
    expect(highHint.classes()).toContain('plan-alert--warn')
    high.unmount()
    wrappers.splice(wrappers.indexOf(high), 1)

    const low = await mountPlan(
      { prescriptionId: '301' },
      {
        prescription: prescription({
          fittVpDraft: draft({
            frequency: { sessionsPerWeek: 0, note: '' },
            time: { minutesLow: 5, minutesHigh: 1, note: '' },
          }),
        }),
      },
    )
    expect(formNumbers(low).targetSessions.props('modelValue')).toBe(1)
    expect(formNumbers(low).maxMinutes.props('modelValue')).toBe(10)
  })

  it('已有 ACTIVE 计划时仍按处方自动顺延到可用周生成预览，不覆盖现有计划也不自动确认', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-02T10:00:00'))
    const wrapper = await mountPlan(
      { prescriptionId: '301' },
      {
        currentPlan: plan({ status: 'ACTIVE', statusLabel: '执行中' }),
        prescription: prescription(),
        previewData: prescriptionPreview({ weekStart: '2027-01-04' }),
      },
    )

    const active = wrapper.find('.active-plan-alert')
    expect(active.exists()).toBe(true)
    expect(active.text()).toContain('当前计划说明')
    const activeHelp = active.attributes('aria-label') || ''
    expect(activeHelp).toContain('当前已有生效中的训练计划（ACTIVE）')
    expect(activeHelp).toContain('已自动选择最近可用的计划周（2027-01-04）生成训练草案')
    expect(wrapper.find('.preview-form').exists()).toBe(true)
    expect(wrapper.find('.preview-result').exists()).toBe(true)
    expect(mocks.previewPlan).toHaveBeenCalledTimes(1)
    expect(mocks.previewPlan).toHaveBeenCalledWith(
      expect.objectContaining({
        focus: 'run50',
        venue: 'ANY',
        weekStart: '2027-01-04',
        maxMinutes: 45,
        targetSessions: 3,
        prescriptionId: 301,
      }),
    )
    expect(mocks.confirmPlan).not.toHaveBeenCalled()
  })

  it('存在更晚的未来生效计划时，自动跳过已占用周并在最晚生效周的下一周生成草案', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-02T10:00:00'))
    const historyRows: PlanHistoryItem[] = [
      { id: 24, weekStart: '2027-02-01', goalItemCode: 'bmi', goalItemName: 'BMI', status: 'ACTIVE', version: 1, confirmedAt: '2027-01-02T01:44:00' },
      { id: 23, weekStart: '2027-01-25', goalItemCode: 'run50', goalItemName: '50 米跑', status: 'ACTIVE', version: 1, confirmedAt: '2027-01-02T00:36:00' },
      { id: 22, weekStart: '2027-01-04', goalItemCode: 'run50', goalItemName: '50 米跑', status: 'ACTIVE', version: 1, confirmedAt: '2027-01-02T00:36:00' },
      { id: 21, weekStart: '2026-12-21', goalItemCode: 'run50', goalItemName: '50 米跑', status: 'COMPLETED', version: 1, confirmedAt: '2026-12-20T10:00:00' },
    ]
    const wrapper = await mountPlan(
      { prescriptionId: '301' },
      {
        currentPlan: plan({ status: 'ACTIVE', statusLabel: '执行中', weekStart: '2026-12-28' }),
        history: historyRows,
        prescription: prescription(),
        previewData: prescriptionPreview({ weekStart: '2027-02-08' }),
      },
    )

    expect(wrapper.find('.preview-form').exists()).toBe(true)
    expect(wrapper.find('.preview-result').exists()).toBe(true)
    expect(mocks.previewPlan).toHaveBeenCalledTimes(1)
    expect(mocks.previewPlan).toHaveBeenCalledWith(
      expect.objectContaining({
        weekStart: '2027-02-08',
        availabilityWindows: [
          { startAt: '2027-02-08T19:00:00', endAt: '2027-02-08T20:00:00' },
          { startAt: '2027-02-10T19:00:00', endAt: '2027-02-10T20:00:00' },
          { startAt: '2027-02-12T19:00:00', endAt: '2027-02-12T20:00:00' },
        ],
        prescriptionId: 301,
      }),
    )
    expect(wrapper.find('.form-error').exists()).toBe(false)
    expect(mocks.confirmPlan).not.toHaveBeenCalled()
  })

  it('无 prescriptionId 时沿用画像关注候选默认值，不调用处方接口也不显示预填提示', async () => {
    const wrapper = await mountPlan({})

    expect(mocks.getMyPrescription).not.toHaveBeenCalled()
    expect(formFocus(wrapper).props('modelValue')).toBe('run50')
    const { maxMinutes, targetSessions } = formNumbers(wrapper)
    expect(maxMinutes.props('modelValue')).toBe(20)
    expect(targetSessions.props('modelValue')).toBe(2)
    expect(wrapper.find('.prescription-prefill-alert').exists()).toBe(false)
    expect(wrapper.find('.prescription-prefill-error').exists()).toBe(false)
  })

  it('无 prescriptionId 时忽略裸传的 focusItemCode/targetSessions/maxMinutes，不使用 query 替代服务端校验', async () => {
    const wrapper = await mountPlan({ focusItemCode: 'jump', targetSessions: '7', maxMinutes: '120' })

    expect(mocks.getMyPrescription).not.toHaveBeenCalled()
    expect(formFocus(wrapper).props('modelValue')).toBe('run50')
    const { maxMinutes, targetSessions } = formNumbers(wrapper)
    expect(maxMinutes.props('modelValue')).toBe(20)
    expect(targetSessions.props('modelValue')).toBe(2)
    expect(wrapper.find('.prescription-prefill-alert').exists()).toBe(false)
  })

  it('同时带 prescriptionId 与裸传参数时，以服务端复验的处方为准', async () => {
    const wrapper = await mountPlan(
      { prescriptionId: '301', focusItemCode: 'jump', targetSessions: '7', maxMinutes: '120' },
      { prescription: prescription() },
    )

    expect(mocks.getMyPrescription).toHaveBeenCalledWith(301)
    expect(formFocus(wrapper).props('modelValue')).toBe('run50')
    const { maxMinutes, targetSessions } = formNumbers(wrapper)
    expect(maxMinutes.props('modelValue')).toBe(45)
    expect(targetSessions.props('modelValue')).toBe(3)
    expect(wrapper.find('.prescription-prefill-alert').exists()).toBe(true)
  })

  it('未开启 TRAINING 授权时仍走既有授权拦截，不拉取处方、不预填', async () => {
    const wrapper = await mountPlan(
      { prescriptionId: '301' },
      { trainingStatus: 'NOT_GRANTED' },
    )

    expect(wrapper.text()).toContain('尚未开启「训练安排」用途授权')
    expect(wrapper.find('.preview-form').exists()).toBe(false)
    expect(wrapper.find('.prescription-prefill-alert').exists()).toBe(false)
    expect(mocks.getMyPrescription).not.toHaveBeenCalled()
    expect(mocks.previewPlan).not.toHaveBeenCalled()
  })
})

describe('StudentGrowthPlan 手动调整草稿离开保护（S-04）', () => {
  const session = {
    id: 71,
    date: '2026-12-31',
    day: 4,
    slot: 'EVENING',
    startTime: '19:00',
    templateCode: 'T_WALK',
    templateVersion: 1,
    name: '快走有氧',
    category: 'AEROBIC',
    durationMinutes: 25,
    intensityLow: 3,
    intensityHigh: 5,
    venue: '田径场',
    equipment: [],
    reason: '循序渐进',
    status: 'SCHEDULED',
    version: 1,
    alternatives: [{ templateId: 9, code: 'T_WALK_LIGHT', name: '轻松步行', durationMinutes: 15, intensityLow: 2, intensityHigh: 3, venue: '田径场', equipment: [] }],
    description: '保持轻松节奏',
    instructions: '快走',
    warmup: '热身',
    cooldown: '放松',
    stopTips: '不适停止',
    source: 'ALGORITHM',
    log: null,
  }

  function activePlan() {
    return plan({ status: 'ACTIVE', statusLabel: '执行中', editable: true, sessions: [session] })
  }

  it('打开调整弹窗不改字段不拦截；修改字段后离开触发确认，取消则留在原页且内容保留', async () => {
    const wrapper = await mountPlan({}, { currentPlan: activePlan() })
    const vm = wrapper.vm as unknown as {
      openAdjust: (s: typeof session, type: string) => void
      adjustForm: { type: string; templateCode: string; note: string }
      adjustDialog: boolean
    }
    expect(mocks.leaveGuard).toBeTruthy()
    expect(await mocks.leaveGuard!()).toBe(true)

    vm.openAdjust(session, 'MANUAL')
    await nextTick()
    expect(vm.adjustDialog).toBe(true)
    // 仅打开弹窗、未改动任何字段：不拦截
    expect(await mocks.leaveGuard!()).toBe(true)

    vm.adjustForm.note = '周四需要改到周末'
    await nextTick()
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValueOnce('cancel')
    const guard = mocks.leaveGuard!
    expect(await guard()).toBe(false)
    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(String(confirmSpy.mock.calls[0][0])).toContain('未保存的调整将丢失')
    expect(vm.adjustForm.note).toBe('周四需要改到周末')

    // 取消关闭弹窗（撤销修改）：不再拦截
    vm.adjustDialog = false
    await nextTick()
    expect(await guard()).toBe(true)
  })

  it('保存成功后不拦截；打卡/预览等其他操作不触发拦截', async () => {
    mocks.submitAdjustment.mockResolvedValue({ id: 1, status: 'PENDING' })
    mocks.listPlanHistory.mockResolvedValue([])
    mocks.listPlanCalendar.mockResolvedValue([])
    const wrapper = await mountPlan({}, { currentPlan: activePlan() })
    const vm = wrapper.vm as unknown as {
      openAdjust: (s: typeof session, type: string) => void
      submitAdjust: () => Promise<void>
      adjustForm: { type: string; templateCode: string; note: string }
      adjustDialog: boolean
      openLog: (s: typeof session) => void
      logDialog: boolean
    }
    // 打卡弹窗打开、未触达手动调整表单：不拦截
    vm.openLog(session)
    await nextTick()
    expect(vm.logDialog).toBe(true)
    expect(await mocks.leaveGuard!()).toBe(true)
    vm.logDialog = false

    vm.openAdjust(session, 'MANUAL')
    await nextTick()
    vm.adjustForm.note = '改到周五'
    await nextTick()

    await vm.submitAdjust()
    await nextTick()
    expect(mocks.submitAdjustment).toHaveBeenCalledTimes(1)
    expect(vm.adjustDialog).toBe(false)
    expect(await mocks.leaveGuard!()).toBe(true)
  })

  it('手动调整草稿存在时刷新/关闭页签触发 beforeunload', async () => {
    const wrapper = await mountPlan({}, { currentPlan: activePlan() })
    const vm = wrapper.vm as unknown as {
      openAdjust: (s: typeof session, type: string) => void
      adjustForm: { note: string }
    }
    const cleanEvent = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(cleanEvent)
    expect(cleanEvent.defaultPrevented).toBe(false)

    vm.openAdjust(session, 'REST')
    await nextTick()
    vm.adjustForm.note = '改为休息'
    const dirtyEvent = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(dirtyEvent)
    expect(dirtyEvent.defaultPrevented).toBe(true)
    wrapper.unmount()
  })
})

describe('StudentGrowthPlan 本周已有计划时的确认冲突提示', () => {
  const previewFixture = {
    previewId: 'pv-1',
    previewNo: 'pv-1',
    expiresAt: '2027-01-02T00:00:00',
    testId: 11,
    testRevision: 1,
    sourceRevision: 'test:11:r1',
    weekStart: '2026-12-28',
    strategyVersion: 'PLAN-STRATEGY-v1',
    focusItemCode: 'run50',
    focusItemName: '50 米跑',
    targetSessions: 2,
    feasible: true,
    conflictMessage: null,
    sessions: [],
    unfilledReasons: [],
    notes: [],
  }

  function activeExistingPlan() {
    return plan({ status: 'ACTIVE', statusLabel: '执行中', editable: true, sessions: [] })
  }

  it('所选计划周已有生效中计划时，预览表单展示不可覆盖提示并禁用确认按钮', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-02T10:00:00'))
    mocks.previewPlan.mockResolvedValue(previewFixture)
    const wrapper = await mountPlan({}, { currentPlan: activeExistingPlan() })
    const vm = wrapper.vm as unknown as {
      previewForm: { focus: string; weekStart: string; windows: { range: string[] }[] }
      showPreviewForm: boolean
    }
    vm.showPreviewForm = true
    vm.previewForm.focus = 'run50'
    // 默认会自动跳到下一周（2027-01-04）；手动选回已有生效计划的 2026-12-28 才触发冲突提示
    vm.previewForm.weekStart = '2026-12-28'
    vm.previewForm.windows = [
      { range: ['2027-01-02 19:00:00', '2027-01-02 20:00:00'] },
      { range: ['2027-01-03 19:00:00', '2027-01-03 20:00:00'] },
    ]
    await nextTick()

    const alert = wrapper.find('.plan-blocks-confirm-alert')
    expect(alert.exists()).toBe(true)
    expect(alert.text()).toContain('所选计划周（2026-12-28）已有生效中的训练计划（执行中）')
    expect(alert.text()).toContain('409')

    const previewBtn = wrapper.findAll('button').find((b) => b.text().includes('生成预览'))
    await previewBtn!.trigger('click')
    await flushPromises()
    await nextTick()

    expect(wrapper.find('.preview-result').exists()).toBe(true)
    const confirmBtn = wrapper.find('.preview-result__actions .el-button')
    expect(confirmBtn.attributes('disabled')).toBeDefined()
    await confirmBtn.trigger('click')
    expect(mocks.confirmPlan).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('所选计划周已有生效中的训练计划，不能重复确认或覆盖')
  })

  it('默认跳到下一周时可确认下周计划，不被本周已有计划误拦截', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-02T10:00:00'))
    mocks.previewPlan.mockResolvedValue({ ...previewFixture, weekStart: '2027-01-04' })
    const wrapper = await mountPlan({}, { currentPlan: activeExistingPlan() })
    const vm = wrapper.vm as unknown as { showPreviewForm: boolean; previewForm: { focus: string } }
    vm.showPreviewForm = true
    vm.previewForm.focus = 'run50'
    await nextTick()
    expect(wrapper.find('.plan-blocks-confirm-alert').exists()).toBe(false)

    const previewBtn = wrapper.findAll('button').find((b) => b.text().includes('生成预览'))
    await previewBtn!.trigger('click')
    await flushPromises()
    await nextTick()

    const payload = mocks.previewPlan.mock.calls[0][0]
    expect(payload.weekStart).toBe('2027-01-04')
    expect(payload.availabilityWindows.length).toBeGreaterThan(0)
    expect(wrapper.find('.preview-result__actions .el-button').attributes('disabled')).toBeUndefined()
  })

  it('确认接口返回 409 PLAN_ALREADY_EXISTS 时保留表单与明确报错，不再清空错误并静默收起', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-02T10:00:00'))
    mocks.previewPlan.mockResolvedValue(previewFixture)
    mocks.confirmPlan.mockRejectedValue(
      new ApiError(409, 'PLAN_ALREADY_EXISTS', '本周已存在生效中的训练计划，不能重复创建；可在计划页调整或申请恢复'),
    )
    const wrapper = await mountPlan({}, { currentPlan: null })
    await flushPromises()
    await nextTick()
    // 模拟并发会话已创建本周计划：确认被后端 409 拒绝后刷新计划应看到执行中计划。
    mocks.getCurrentPlan.mockResolvedValueOnce(activeExistingPlan())

    const previewBtn = wrapper.findAll('button').find((b) => b.text().includes('生成预览'))
    await previewBtn!.trigger('click')
    await flushPromises()
    await nextTick()
    expect(wrapper.find('.preview-result').exists()).toBe(true)

    const confirmBtn = wrapper.find('.preview-result__actions .el-button')
    expect(confirmBtn.attributes('disabled')).toBeUndefined()
    await confirmBtn.trigger('click')
    await flushPromises()
    await nextTick()

    expect(mocks.confirmPlan).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.preview-form').exists()).toBe(true)
    expect(wrapper.find('.preview-result').exists()).toBe(true)
    expect(wrapper.find('.form-error').text()).toContain('本周已存在生效中的训练计划，不能重复创建')
    expect(wrapper.find('.plan-blocks-confirm-alert').exists()).toBe(true)
    expect(wrapper.find('.preview-result__actions .el-button').attributes('disabled')).toBeDefined()
  })

  it('支持周几选择自动跳日期、早上/中午/晚上快捷时段与秒级时间区间选择器', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-02T10:00:00'))
    const wrapper = await mountPlan({}, { currentPlan: activeExistingPlan() })
    const vm = wrapper.vm as unknown as {
      showPreviewForm: boolean
      previewForm: { weekStart: string; windows: { range: string[] }[] }
      windowWeekday: (index: number) => number | null
      windowDateValue: (index: number) => string
      windowPeriod: (index: number) => string
      windowTimes: (index: number) => string[]
      setWindowWeekday: (index: number, offset: number | null) => void
      setWindowDate: (index: number, date: string | null) => void
      setWindowTimes: (index: number, value: string[] | null) => void
      applyWindowPeriod: (index: number, period: string) => void
    }
    vm.showPreviewForm = true
    await nextTick()
    expect(wrapper.findAll('.availability-window-row').length).toBe(2)
    expect(wrapper.find('.availability-window-row .schedule-control--time').exists()).toBe(true)
    const periodLabels = wrapper.findAll('.availability-window-row .schedule-control .chip').slice(0, 3).map((c) => c.text())
    expect(periodLabels).toEqual(['早上', '中午', '晚上'])

    // 默认周二/周四 19:00–20:00
    expect(vm.windowWeekday(0)).toBe(1)
    expect(vm.windowDateValue(0)).toBe('2027-01-05')
    expect(vm.windowPeriod(0)).toBe('EVENING')
    expect(vm.windowTimes(0)).toEqual(['19:00:00', '20:00:00'])

    // 选择周几 → 日期自动跳到计划周内对应日期
    vm.setWindowWeekday(0, 2)
    expect(vm.windowWeekday(0)).toBe(2)
    expect(vm.windowDateValue(0)).toBe('2027-01-06')
    expect(vm.previewForm.windows[0].range).toEqual(['2027-01-06 19:00:00', '2027-01-06 20:00:00'])

    // 早上/中午快捷时段
    vm.applyWindowPeriod(0, 'MORNING')
    expect(vm.windowPeriod(0)).toBe('MORNING')
    expect(vm.previewForm.windows[0].range).toEqual(['2027-01-06 08:00:00', '2027-01-06 09:00:00'])
    vm.applyWindowPeriod(0, 'NOON')
    expect(vm.windowPeriod(0)).toBe('NOON')
    expect(vm.previewForm.windows[0].range).toEqual(['2027-01-06 12:00:00', '2027-01-06 13:00:00'])

    // 时间区间选择器精确到秒，并保留所选日期；直接改日期后周几同步变化
    vm.setWindowTimes(0, ['08:15:45', '08:45:45'])
    expect(vm.previewForm.windows[0].range).toEqual(['2027-01-06 08:15:45', '2027-01-06 08:45:45'])
    expect(vm.windowPeriod(0)).toBe('')
    vm.setWindowDate(0, '2027-01-07')
    expect(vm.windowWeekday(0)).toBe(3)
    expect(vm.previewForm.windows[0].range).toEqual(['2027-01-07 08:15:45', '2027-01-07 08:45:45'])
  })
})

describe('StudentGrowthPlan 日期时间区间校验与秒级改期', () => {
  it('预览前拦截非周一、过短、跨周、重叠区间并给出中文原因', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-02T10:00:00'))
    const wrapper = await mountPlan({})
    const vm = wrapper.vm as unknown as {
      previewForm: { focus: string; weekStart: string; windows: { range: string[] }[] }
      previewError: string
      runPreview: () => Promise<void>
    }
    vm.previewForm.focus = 'run50'

    vm.previewForm.weekStart = '2027-01-05'
    vm.previewForm.windows = [{ range: ['2027-01-06 09:00:00', '2027-01-06 09:40:00'] }]
    await vm.runPreview()
    expect(vm.previewError).toContain('必须为周一')

    vm.previewForm.weekStart = '2027-01-04'
    vm.previewForm.windows = [{ range: ['2027-01-05 09:00:00', '2027-01-05 09:10:00'] }]
    await vm.runPreview()
    expect(vm.previewError).toContain('至少 15 分钟')

    vm.previewForm.windows = [{ range: ['2027-01-04 09:00:00', '2027-01-05 09:40:00'] }]
    await vm.runPreview()
    expect(vm.previewError).toContain('最长 12 小时')

    vm.previewForm.windows = [{ range: ['2027-01-12 09:00:00', '2027-01-12 09:40:00'] }]
    await vm.runPreview()
    expect(vm.previewError).toContain('必须完全位于所选计划周内')

    vm.previewForm.weekStart = '2026-12-28'
    vm.previewForm.windows = [{ range: ['2026-12-29 09:00:00', '2026-12-29 09:40:00'] }]
    await vm.runPreview()
    expect(vm.previewError).toContain('不能早于当前时间')

    vm.previewForm.weekStart = '2027-01-04'
    vm.previewForm.windows = [
      { range: ['2027-01-05 09:00:00', '2027-01-05 10:00:00'] },
      { range: ['2027-01-05 10:30:00', '2027-01-05 11:30:00'] },
    ]
    await vm.runPreview()
    expect(vm.previewError).toContain('同一天同一时段')

    vm.previewForm.windows = [
      { range: ['2027-01-05 11:30:00', '2027-01-05 12:30:00'] },
      { range: ['2027-01-05 12:00:00', '2027-01-05 13:00:00'] },
    ]
    await vm.runPreview()
    expect(vm.previewError).toContain('不能与其他时间区间重叠')
    expect(mocks.previewPlan).not.toHaveBeenCalled()
  })

  it('改期弹窗按秒提交 startAt/endAt，并拦截短于课次时长的区间', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-30T10:00:00'))
    const session = {
      id: 71,
      date: '2026-12-31',
      day: 4,
      slot: 'EVENING',
      startTime: '19:00',
      templateCode: 'T_WALK',
      templateVersion: 1,
      name: '快走有氧',
      category: 'AEROBIC',
      durationMinutes: 25,
      intensityLow: 3,
      intensityHigh: 5,
      venue: '田径场',
      equipment: [],
      reason: '循序渐进',
      status: 'SCHEDULED',
      version: 1,
      alternatives: [],
      description: '保持轻松节奏',
      instructions: '快走',
      warmup: '热身',
      cooldown: '放松',
      stopTips: '不适停止',
      source: 'ALGORITHM',
      log: null,
    }
    mocks.rescheduleSession.mockResolvedValue(session)
    const wrapper = await mountPlan({}, { currentPlan: plan({ sessions: [session], editable: true }) })
    const vm = wrapper.vm as unknown as {
      openReschedule: (s: typeof session) => void
      submitReschedule: () => Promise<void>
      rescheduleForm: { range: string[] }
      rescheduleError: string
    }
    vm.openReschedule(session)
    await nextTick()
    expect(vm.rescheduleForm.range).toEqual(['2026-12-31 19:00:00', '2026-12-31 19:25:00'])

    vm.rescheduleForm.range = ['2027-01-02 08:15:45', '2027-01-02 08:25:45']
    await vm.submitReschedule()
    expect(vm.rescheduleError).toContain('至少需覆盖本次训练时长（25 分钟）')
    expect(mocks.rescheduleSession).not.toHaveBeenCalled()

    vm.rescheduleForm.range = ['2027-01-02 08:15:45', '2027-01-02 08:45:45']
    await vm.submitReschedule()
    expect(mocks.rescheduleSession).toHaveBeenCalledWith(71, {
      startAt: '2027-01-02T08:15:45',
      endAt: '2027-01-02T08:45:45',
    })
  })
})

describe('StudentGrowthPlan 多周计划保留与历史查看', () => {
  it('默认展示本周计划，历史列表可单独查看新生成的未来周计划而不覆盖旧计划', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-30T10:00:00'))
    const current = plan({ id: 1, weekStart: '2026-12-28', statusLabel: '执行中' })
    const future = plan({ id: 3, weekStart: '2027-01-25', statusLabel: '执行中' })
    const historyRows: PlanHistoryItem[] = [
      {
        id: 1,
        weekStart: '2026-12-28',
        goalItemCode: 'run50',
        goalItemName: '50 米跑',
        status: 'ACTIVE',
        version: 1,
        confirmedAt: '2026-12-25T10:00:00',
      },
      {
        id: 3,
        weekStart: '2027-01-25',
        goalItemCode: 'run50',
        goalItemName: '50 米跑',
        status: 'ACTIVE',
        version: 1,
        confirmedAt: '2027-01-02T00:36:00',
      },
    ]
    const wrapper = await mountPlan({}, { currentPlan: current, history: historyRows })
    expect(wrapper.text()).toContain('本周计划 · 周起始 2026-12-28')
    expect(wrapper.find('.table-shell').text()).toContain('2027-01-25')

    mocks.getCurrentPlan.mockResolvedValueOnce(future)
    const vm = wrapper.vm as unknown as { selectPlan: (item: PlanHistoryItem) => Promise<void> }
    await vm.selectPlan(historyRows[1])
    await flushPromises()
    expect(mocks.getCurrentPlan).toHaveBeenLastCalledWith(3)
    expect(wrapper.text()).toContain('未来周计划 · 周起始 2027-01-25')
  })
})

describe('StudentGrowthPlan 完整训练计划滚动查看', () => {
  function calendarSession(overrides: Partial<SessionView> & Pick<SessionView, 'id' | 'date' | 'startTime' | 'name'>): SessionView {
    return {
      day: 2,
      slot: 'EVENING',
      templateCode: 'SPRINT_STARTS',
      templateVersion: 1,
      category: 'SPEED',
      durationMinutes: 15,
      intensityLow: 4,
      intensityHigh: 6,
      venue: 'TRACK',
      equipment: [],
      reason: '',
      status: 'SCHEDULED',
      version: 1,
      alternatives: [],
      description: '',
      instructions: '',
      warmup: '',
      cooldown: '',
      stopTips: '',
      source: 'ALGORITHM',
      log: null,
      ...overrides,
    }
  }

  function historyItem(id: number, weekStart: string): PlanHistoryItem {
    return {
      id,
      weekStart,
      goalItemCode: 'run50',
      goalItemName: '50 米跑',
      status: 'ACTIVE',
      version: 1,
      confirmedAt: `${weekStart}T10:00:00`,
    }
  }

  it('按全部计划周范围加载课次，完整训练计划区域可上下滚动查看所有计划周', async () => {
    const historyRows = [
      historyItem(1, '2026-12-28'),
      historyItem(2, '2027-01-04'),
      historyItem(3, '2027-01-25'),
    ]
    const sessions = [
      calendarSession({ id: 6, date: '2027-01-28', startTime: '19:00', name: '原地摆臂节奏练习' }),
      calendarSession({ id: 1, date: '2026-12-29', startTime: '19:00', name: '起跑反应练习', status: 'CANCELLED' }),
      calendarSession({ id: 5, date: '2027-01-26', startTime: '19:00', name: '起跑反应练习' }),
      calendarSession({ id: 2, date: '2026-12-31', startTime: '19:00', name: '原地摆臂节奏练习' }),
      calendarSession({ id: 4, date: '2027-01-07', startTime: '19:00', name: '原地摆臂节奏练习' }),
      calendarSession({ id: 3, date: '2027-01-05', startTime: '19:00', name: '起跑反应练习' }),
    ]
    const wrapper = await mountPlan({}, { currentPlan: plan(), history: historyRows, calendar: sessions })

    expect(mocks.listPlanCalendar).toHaveBeenCalledTimes(1)
    expect(mocks.listPlanCalendar).toHaveBeenCalledWith('2026-12-28', '2027-02-07')
    expect(wrapper.text()).toContain('完整训练计划')
    expect(wrapper.text()).toContain('共 6 个课次')
    const scroll = wrapper.find('.calendar-scroll')
    expect(scroll.exists()).toBe(true)
    expect(scroll.attributes('aria-label')).toContain('可上下滚动')
    const cells = wrapper.findAll('.calendar-cell')
    expect(cells).toHaveLength(6)
    expect(cells[0].text()).toContain('12-29')
    expect(cells[5].text()).toContain('01-28')
    expect(scroll.text()).toContain('01-26')
  })

  it('计划周跨度超过 60 天时按段请求并保持每段不超过接口上限', async () => {
    const wrapper = await mountPlan(
      {},
      {
        currentPlan: plan(),
        history: [historyItem(1, '2026-12-28'), historyItem(2, '2027-04-05')],
      },
    )

    expect(mocks.listPlanCalendar).toHaveBeenCalledTimes(2)
    expect(mocks.listPlanCalendar).toHaveBeenNthCalledWith(1, '2026-12-28', '2027-01-10')
    expect(mocks.listPlanCalendar).toHaveBeenNthCalledWith(2, '2027-04-05', '2027-04-18')
    expect(wrapper.find('.calendar-scroll').exists()).toBe(false)
  })
})

describe('StudentGrowthPlan 课次详情弹窗', () => {
  it('卡片不再内联展开长详情，点击查看详情后在弹窗展示动作说明、热身、放松与停止提示', async () => {
    const session = {
      id: 72,
      templateId: 1,
      templateCode: 'SPRINT_STARTS',
      templateVersion: 1,
      name: '起跑反应练习',
      category: 'SPEED',
      date: '2026-12-29',
      day: 2,
      slot: 'EVENING',
      startTime: '19:00',
      durationMinutes: 15,
      intensityLow: 4,
      intensityHigh: 6,
      venue: '田径场',
      equipment: [],
      reason: '目标项目为50 米跑；单次 15 分钟 ≤ 上限 20 分钟',
      status: 'CANCELLED',
      version: 1,
      alternatives: [],
      description: '在跑道或空地练习听信号起跑与前三步加速。',
      instructions: '听信号后快速摆臂起跑',
      warmup: '慢跑热身 5 分钟',
      cooldown: '慢走放松',
      stopTips: '如有不适立即停止并告知教师',
      source: 'ALGORITHM',
      log: null,
    }
    const wrapper = await mountPlan(
      {},
      { currentPlan: plan({ status: 'CANCELLED', editable: false, sessions: [session] }) },
    )
    expect(wrapper.find('.session-card__detail').exists()).toBe(false)
    expect(wrapper.find('.session-card__why').exists()).toBe(false)
    const detailButton = wrapper.findAll('button').find((b) => b.text().includes('查看详情'))
    expect(detailButton).toBeTruthy()
    await detailButton!.trigger('click')
    await flushPromises()
    await nextTick()
    const vm = wrapper.vm as unknown as { sessionDetailDialog: boolean; sessionDetailSession: typeof session | null }
    expect(vm.sessionDetailDialog).toBe(true)
    expect(vm.sessionDetailSession?.id).toBe(72)
    expect(document.body.textContent).toContain('课次详情 · 起跑反应练习')
    expect(document.body.textContent).toContain('听信号后快速摆臂起跑')
    expect(document.body.textContent).toContain('慢跑热身 5 分钟')
    expect(document.body.textContent).toContain('慢走放松')
    expect(document.body.textContent).toContain('如有不适立即停止并告知教师')
  })
})

describe('StudentGrowthPlan 预览条件按钮', () => {
  it('点击后按钮变灰并展开定位，再次点击同一按钮收起，按钮保留且恢复普通样式', async () => {
    const scrollIntoView = vi.fn()
    const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: scrollIntoView,
    })
    try {
      const wrapper = await mountPlan({}, { currentPlan: plan() })
      const buttonByText = (text: string) =>
        wrapper.findAll('button').find((b) => b.text().replace(/\s+/g, '') === text)

      const toggle = buttonByText('查看预览条件')
      expect(toggle).toBeTruthy()
      expect(wrapper.find('.preview-block').exists()).toBe(false)

      await toggle!.trigger('click')
      await nextTick()

      const active = buttonByText('查看预览条件')
      expect(active).toBeTruthy()
      expect(active!.classes()).toContain('preview-conditions-btn--active')
      expect(active!.attributes('aria-pressed')).toBe('true')
      expect(wrapper.find('.preview-block').exists()).toBe(true)
      expect(scrollIntoView).toHaveBeenCalledTimes(1)
      expect(scrollIntoView.mock.instances[0]).toBe(wrapper.find('.preview-block').element)
      expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })

      // 再次点击激活按钮：收起预览条件，按钮仍保留并恢复普通样式，不额外滚动
      await active!.trigger('click')
      await nextTick()
      expect(wrapper.find('.preview-block').exists()).toBe(false)
      const collapsed = buttonByText('查看预览条件')
      expect(collapsed).toBeTruthy()
      expect(collapsed!.classes()).not.toContain('preview-conditions-btn--active')
      expect(collapsed!.attributes('aria-pressed')).toBe('false')
      expect(scrollIntoView).toHaveBeenCalledTimes(1)

      // 收起后再次点击可重新展开并定位
      await collapsed!.trigger('click')
      await nextTick()
      expect(wrapper.find('.preview-block').exists()).toBe(true)
      expect(buttonByText('查看预览条件')!.classes()).toContain('preview-conditions-btn--active')
      expect(scrollIntoView).toHaveBeenCalledTimes(2)

      // 预览表单内的「收起」按钮同样生效，顶部按钮保留并恢复普通样式
      await buttonByText('收起')!.trigger('click')
      await nextTick()
      expect(wrapper.find('.preview-block').exists()).toBe(false)
      const reset = buttonByText('查看预览条件')
      expect(reset).toBeTruthy()
      expect(reset!.classes()).not.toContain('preview-conditions-btn--active')
      expect(reset!.attributes('aria-pressed')).toBe('false')
    } finally {
      if (original) Object.defineProperty(Element.prototype, 'scrollIntoView', original)
      else Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    }
  })
})

describe('StudentGrowthPlan 计划过期', () => {
  it('过期计划只读展示：隐藏打卡/改期/调整/暂停/恢复，显示已过期提示并提供重新生成计划入口', async () => {
    const session: SessionView = {
      id: 91,
      templateCode: 'SPRINT_STARTS',
      templateVersion: 1,
      name: '起跑反应练习',
      category: '速度',
      date: '2026-12-22',
      day: 2,
      slot: 'EVENING',
      startTime: '19:00',
      durationMinutes: 15,
      intensityLow: 4,
      intensityHigh: 6,
      venue: '田径场',
      equipment: [],
      reason: '过期计划历史课次',
      status: 'SCHEDULED',
      version: 1,
      alternatives: [],
      description: '',
      instructions: '',
      warmup: '',
      cooldown: '',
      stopTips: '',
      source: 'ALGORITHM',
      log: null,
    }
    const expiredHistory: PlanHistoryItem = {
      id: 9,
      weekStart: '2026-12-21',
      goalItemCode: 'run50',
      goalItemName: '50 米跑',
      status: 'EXPIRED',
      version: 1,
      confirmedAt: '2026-12-21T10:00:00',
    }
    const wrapper = await mountPlan(
      {},
      {
        currentPlan: plan({
          id: 9,
          weekStart: '2026-12-21',
          status: 'EXPIRED',
          statusLabel: '已过期',
          editable: false,
          editableNote: '计划已过期：计划周已结束或计划内课次已全部处理完毕，不能继续打卡、改期、调整、暂停或恢复；可查看历史记录或重新生成计划。',
          notices: ['计划已自动过期，仅保留历史记录与课次快照供查看。'],
          sessions: [session],
        }),
        history: [expiredHistory],
      },
    )

    const text = wrapper.text()
    expect(text).toContain('计划已过期')
    expect(text).toContain('不能继续打卡、改期、调整、暂停或恢复')
    expect(text).toContain('已过期')
    expect(wrapper.find('.plan-alert--info').exists()).toBe(true)
    expect(wrapper.find('.plan-alert--warn').exists()).toBe(false)

    const buttonTexts = wrapper.findAll('button').map((b) => b.text().replace(/\s+/g, ''))
    expect(buttonTexts.some((t) => t.includes('打卡反馈') || t.includes('更正反馈'))).toBe(false)
    expect(buttonTexts.some((t) => t === '改期' || t === '调整')).toBe(false)
    expect(buttonTexts).not.toContain('暂停计划')
    expect(buttonTexts).not.toContain('申请恢复（需教师确认）')
    expect(buttonTexts).toContain('重新生成计划')
    expect(wrapper.find('.preview-conditions-btn').exists()).toBe(false)
  })
})
