import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ElementPlus, { ElMessage } from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import StudentExtTraining from '@/views/student/StudentExtTraining.vue'
import type { FittVpDraft, PrescriptionView } from '@/api/ext'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  query: {} as Record<string, string | undefined>,
  listMyPrescriptions: vi.fn(),
  createPrescription: vi.fn(),
  submitPrescription: vi.fn(),
  getMyPrescriptionTimeline: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: mocks.query }),
  useRouter: () => ({ push: mocks.push }),
  RouterLink: { name: 'RouterLink', props: ['to'], template: '<a><slot /></a>' },
}))

vi.mock('@/api/ext', () => ({
  listMyPrescriptions: mocks.listMyPrescriptions,
  createPrescription: mocks.createPrescription,
  submitPrescription: mocks.submitPrescription,
  getMyPrescriptionTimeline: mocks.getMyPrescriptionTimeline,
}))

vi.mock('@/utils/extLabels', () => ({
  itemLabel: (code: string, map: Record<string, string>) => (map[code] ? `${map[code]}（${code}）` : code),
  itemNames: (raw: string | null | undefined, map: Record<string, string>) =>
    (raw || '')
      .split(',')
      .map((code) => code.trim())
      .filter(Boolean)
      .map((code) => (map[code] ? `${map[code]}（${code}）` : code))
      .join('、'),
  loadItemNameMap: () => Promise.resolve({ run50: '50 米跑', jump: '立定跳远' }),
  rpeLevelLabel: () => '中等～有点吃力',
}))

const wrappers: VueWrapper[] = []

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

async function mountWith(items: PrescriptionView[]) {
  mocks.listMyPrescriptions.mockResolvedValue(items)
  const wrapper = mount(StudentExtTraining, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  })
  wrappers.push(wrapper)
  await flushPromises()
  await flushPromises()
  return wrapper
}

function planButton(wrapper: VueWrapper) {
  return wrapper.findAll('button').find((button) => button.text().includes('按指南一键生成计划草案'))
}

function timelineEvent(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    action: 'GENERATE',
    actionLabel: '生成处方草案',
    actorId: null,
    actorName: '系统',
    actorRole: 'SYSTEM',
    actorRoleLabel: '系统',
    time: '2026-12-29T09:00:00',
    comment: null,
    fromState: null,
    toState: 'DRAFT',
    ...overrides,
  }
}

const approvedTimeline = [
  timelineEvent(),
  timelineEvent({
    id: 2,
    action: 'SUBMIT',
    actionLabel: '提交复核',
    actorId: 4,
    actorName: '学生甲',
    actorRole: 'STUDENT',
    actorRoleLabel: '学生',
    time: '2026-12-29T09:10:00',
    fromState: 'DRAFT',
    toState: 'PENDING_REVIEW',
  }),
  timelineEvent({
    id: 3,
    action: 'APPROVE',
    actionLabel: '审批通过',
    actorId: 2,
    actorName: '王老师',
    actorRole: 'TEACHER',
    actorRoleLabel: '教师',
    time: '2026-12-29T10:00:00',
    comment: '同意按草案执行',
    fromState: 'PENDING_REVIEW',
    toState: 'APPROVED',
  }),
]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.query = {}
  mocks.push.mockReset().mockResolvedValue(undefined)
  mocks.listMyPrescriptions.mockReset()
  mocks.createPrescription.mockReset()
  mocks.submitPrescription.mockReset()
  mocks.getMyPrescriptionTimeline.mockReset().mockResolvedValue(approvedTimeline)
})

afterEach(async () => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  ElMessage.closeAll()
  await flushPromises()
  document.body.innerHTML = ''
})

describe('StudentExtTraining 已审核处方草案联动周计划', () => {
  it('仅 APPROVED 且非 HIGH 的处方展示「按指南一键生成计划草案」按钮', async () => {
    for (const item of [
      prescription({ id: 311, state: 'DRAFT', executable: false }),
      prescription({ id: 312, state: 'PENDING_REVIEW', executable: false }),
      prescription({ id: 313, state: 'REJECTED', executable: false }),
      prescription({
        id: 314,
        state: 'REFERRAL_ONLY',
        executable: false,
        screeningLevel: 'HIGH',
        fittVpDraft: null,
        referralAdvice: '建议先完成医学评估',
      }),
      // 异常数据：即使 state 为 APPROVED，HIGH 风险也严禁显示入口
      prescription({ id: 315, state: 'APPROVED', screeningLevel: 'HIGH', executable: false }),
    ]) {
      const wrapper = await mountWith([item])
      expect(planButton(wrapper), `ID ${item.id} ${item.state}/${item.screeningLevel} 不应显示按钮`).toBeUndefined()
      wrapper.unmount()
      wrappers.splice(wrappers.indexOf(wrapper), 1)
    }

    const low = await mountWith([prescription({ id: 321, state: 'APPROVED', screeningLevel: 'LOW' })])
    expect(planButton(low)).toBeTruthy()
    expect(low.find('.exec-badge').text()).toContain('已通过教师复核')
    low.unmount()
    wrappers.splice(wrappers.indexOf(low), 1)

    const medium = await mountWith([
      prescription({ id: 322, state: 'APPROVED', screeningLevel: 'MEDIUM', fittVpDraft: draft({ focusItems: ['jump'] }) }),
    ])
    expect(planButton(medium)).toBeTruthy()
  })

  it('点击按钮仅携带 prescriptionId 跳转周计划页，不在 URL 裸传预填参数', async () => {
    const wrapper = await mountWith([prescription()])
    const button = planButton(wrapper)
    expect(button).toBeTruthy()

    await button!.trigger('click')
    expect(mocks.push).toHaveBeenCalledTimes(1)
    expect(mocks.push).toHaveBeenCalledWith({
      path: '/student/growth/plan',
      query: { prescriptionId: '301' },
    })
    const target = mocks.push.mock.calls[0][0]
    expect(target.query).not.toHaveProperty('focusItemCode')
    expect(target.query).not.toHaveProperty('targetSessions')
    expect(target.query).not.toHaveProperty('maxMinutes')
    // 不直接发起任何计划预览/确认请求，也不重复创建/提交处方
    expect(mocks.createPrescription).not.toHaveBeenCalled()
    expect(mocks.submitPrescription).not.toHaveBeenCalled()
  })

  it('草案数值越界或缺失时仍只携带 prescriptionId，由周计划页重新拉取草案并钳制', async () => {
    const wrapper = await mountWith([
      prescription({
        id: 332,
        fittVpDraft: draft({
          focusItems: ['  '],
          frequency: { sessionsPerWeek: 99, note: '异常次数' },
          time: { minutesLow: 0, minutesHigh: 999, note: '异常时长' },
        }),
      }),
    ])
    await planButton(wrapper)!.trigger('click')
    expect(mocks.push).toHaveBeenCalledWith({
      path: '/student/growth/plan',
      query: { prescriptionId: '332' },
    })
  })

  it('展示服务端聚合审批时间轴与明确状态标签（待审批/已通过/已驳回/高风险转诊）', async () => {
    const approved = await mountWith([prescription({ id: 301 })])
    await flushPromises()
    expect(mocks.getMyPrescriptionTimeline).toHaveBeenCalledWith(301)
    const timeline = approved.find('.approval-timeline')
    expect(timeline.exists()).toBe(true)
    const timelineText = timeline.text().replace(/\s+/g, ' ')
    expect(timelineText).toContain('生成处方草案')
    expect(timelineText).toContain('提交复核')
    expect(timelineText).toContain('学生甲（学生）')
    expect(timelineText).toContain('审批通过')
    expect(timelineText).toContain('王老师（教师）')
    expect(timelineText).toContain('同意按草案执行')
    expect(timelineText).toContain('待提交 → 待审批')
    expect(timelineText).toContain('待审批 → 已通过')
    expect(approved.get('[data-testid="approval-status"]').text()).toContain('审批状态：已通过')
    approved.unmount()
    wrappers.splice(wrappers.indexOf(approved), 1)

    for (const [state, label] of [
      ['PENDING_REVIEW', '待审批'],
      ['REJECTED', '已驳回'],
      ['REFERRAL_ONLY', '高风险转诊'],
    ] as const) {
      const wrapper = await mountWith([
        prescription({
          id: 350,
          state,
          executable: false,
          screeningLevel: state === 'REFERRAL_ONLY' ? 'HIGH' : 'LOW',
          fittVpDraft: state === 'REFERRAL_ONLY' ? null : draft(),
        }),
      ])
      expect(wrapper.get('[data-testid="approval-status"]').text()).toContain(`审批状态：${label}`)
      wrapper.unmount()
      wrappers.splice(wrappers.indexOf(wrapper), 1)
    }
  })

  it('REJECTED 展示驳回意见并提供「重新生成新草案」，新建记录且保留原驳回记录', async () => {
    const rejected = prescription({
      id: 313,
      state: 'REJECTED',
      executable: false,
      reviewerName: '王老师',
      reviewComment: '请补充强度说明后重新申请',
      reviewedAt: '2026-12-29T10:05:00',
    })
    const created = prescription({
      id: 333,
      state: 'DRAFT',
      executable: false,
      reviewerId: null,
      reviewerName: null,
      reviewComment: null,
      reviewedAt: null,
    })
    mocks.createPrescription.mockResolvedValueOnce(created)
    const wrapper = await mountWith([rejected])
    await flushPromises()

    expect(wrapper.find('.rejected-box').text()).toContain('请补充强度说明后重新申请')
    const button = wrapper.findAll('button').find((b) => b.text().includes('重新生成新草案'))
    expect(button, '驳回记录应提供重新生成新草案按钮').toBeTruthy()
    await button!.trigger('click')
    await flushPromises()
    await flushPromises()

    expect(mocks.createPrescription).toHaveBeenCalledTimes(1)
    expect(mocks.createPrescription).toHaveBeenCalledWith({ testId: null, screening: expect.any(Object) })
    expect(document.body.textContent || '').toContain('保留')
    expect(wrapper.find('.rx-detail').text()).toContain('训练指南 #333')
    const tabs = wrapper.findAll('.rx-tab').map((tab) => tab.text().replace(/\s+/g, ' '))
    expect(tabs.some((text) => text.includes('#313'))).toBe(true)
    expect(tabs.some((text) => text.includes('#333'))).toBe(true)
    // 原 REJECTED 记录不应被重新提交/结算，只有新建 DRAFT
    expect(mocks.submitPrescription).not.toHaveBeenCalled()
    wrapper.unmount()
    wrappers.splice(wrappers.indexOf(wrapper), 1)
  })

  it('通知链接 ?prescriptionId=<id> 直达对应处方详情并拉取该处方时间轴', async () => {
    mocks.query = { prescriptionId: '302' }
    const first = prescription({ id: 301, state: 'APPROVED' })
    const target = prescription({ id: 302, state: 'PENDING_REVIEW', executable: false })
    const wrapper = await mountWith([first, target])
    await flushPromises()

    expect(wrapper.find('.rx-detail').text()).toContain('训练指南 #302')
    expect(mocks.getMyPrescriptionTimeline).toHaveBeenCalledWith(302)
    wrapper.unmount()
    wrappers.splice(wrappers.indexOf(wrapper), 1)
  })
})
