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
  PlanView,
  ProfileResponse,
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
  venues: { TRACK: '田径场', GYM: '健身房' },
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
  prescription?: PrescriptionView
  prescriptionError?: unknown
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
  mocks.listPlanHistory.mockResolvedValue([])
  mocks.listPlanCalendar.mockResolvedValue([])
  mocks.getProfile.mockResolvedValue(options.profileData === undefined ? profile() : options.profileData)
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
  vi.restoreAllMocks()
})

describe('StudentGrowthPlan 处方草案安全预填', () => {
  it('仅根据 prescriptionId 重新拉取 APPROVED 且非 HIGH 的处方，预填项目/次数/时长并显示顶部提示；不自动预览或提交', async () => {
    const wrapper = await mountPlan({ prescriptionId: '301' }, { prescription: prescription() })

    expect(mocks.getMyPrescription).toHaveBeenCalledTimes(1)
    expect(mocks.getMyPrescription).toHaveBeenCalledWith(301)
    expect(formFocus(wrapper).props('modelValue')).toBe('run50')
    const { maxMinutes, targetSessions } = formNumbers(wrapper)
    expect(maxMinutes.props('modelValue')).toBe(45)
    expect(targetSessions.props('modelValue')).toBe(3)

    const hint = wrapper.find('.prescription-prefill-alert')
    expect(hint.exists()).toBe(true)
    expect(hint.text()).toContain(
      '已按教师审核通过的处方草案预填目标与时长；最终课表仍由已审核动作模板与规则算法生成，请补充本周有空时段与器材后点击预览。',
    )
    expect(hint.text()).toContain('关注项目「50 米跑」')
    expect(wrapper.find('.preview-result').exists()).toBe(false)
    expect(mocks.previewPlan).not.toHaveBeenCalled()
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

  it('本周已有 ACTIVE 计划时显示明显提示条并建议下周生成预览，不自动覆盖或调用确认', async () => {
    const wrapper = await mountPlan(
      { prescriptionId: '301' },
      { currentPlan: plan({ status: 'ACTIVE', statusLabel: '执行中' }), prescription: prescription() },
    )

    const active = wrapper.find('.active-plan-alert')
    expect(active.exists()).toBe(true)
    expect(active.text()).toContain('本周已有生效中的训练计划（ACTIVE）')
    expect(active.text()).toContain('建议切换至下周生成预览')
    expect(active.text()).toContain('409')
    expect(wrapper.find('.preview-form').exists()).toBe(false)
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
