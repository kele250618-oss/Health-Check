import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElMessage, ElRadioGroup, ElSelect } from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import TeacherExtPrescriptions from '@/views/teacher/TeacherExtPrescriptions.vue'
import type { FittVpDraft, PrescriptionView } from '@/api/ext'

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  currentRoute: null as null | { value: { query: Record<string, unknown> } },
  listTeacherPrescriptions: vi.fn(),
  getTeacherPrescription: vi.fn(),
  getTeacherPrescriptionTimeline: vi.fn(),
  reviewPrescription: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ get query() { return mocks.currentRoute?.value.query ?? {} } }),
  useRouter: () => ({
    replace: mocks.replace,
    get currentRoute() {
      return mocks.currentRoute
    },
  }),
}))

vi.mock('@/api/ext', () => ({
  listTeacherPrescriptions: mocks.listTeacherPrescriptions,
  getTeacherPrescription: mocks.getTeacherPrescription,
  getTeacherPrescriptionTimeline: mocks.getTeacherPrescriptionTimeline,
  reviewPrescription: mocks.reviewPrescription,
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

function draft(overrides: Partial<FittVpDraft> = {}): FittVpDraft {
  return {
    focusItems: ['run50', 'jump'],
    frequency: { sessionsPerWeek: 3, note: '每周 3 次，隔天进行' },
    intensity: { rpeLow: 4, rpeHigh: 6, note: '中等强度，能说话但不能唱歌' },
    time: { minutesLow: 20, minutesHigh: 30, note: '每次 20–30 分钟' },
    type: { aerobic: ['快走', '慢跑'], strength: ['自重深蹲'], flexibility: ['拉伸'] },
    volume: { weeklyMinutesLow: 60, weeklyMinutesHigh: 90, note: '每周累计 60–90 分钟' },
    progression: { note: '每两周增加 5 分钟' },
    safety: ['出现胸痛、头晕立即停止运动'],
    ...overrides,
  }
}

function prescription(overrides: Partial<PrescriptionView> = {}): PrescriptionView {
  return {
    id: 201,
    testId: 11,
    analysisOutputId: null,
    weaknessTags: 'run50',
    screeningLevel: 'LOW',
    fittVpDraft: draft(),
    referralAdvice: null,
    state: 'PENDING_REVIEW',
    executable: false,
    reviewerId: null,
    reviewerName: null,
    reviewComment: null,
    reviewedAt: null,
    lockVersion: 0,
    createdAt: '2026-12-28T09:00:00',
    updatedAt: '2026-12-28T09:00:00',
    statusNote: null,
    disclaimer: null,
    ...overrides,
  }
}

const lowItem = prescription({ id: 201, testId: 11, screeningLevel: 'LOW', fittVpDraft: draft() })
const mediumItem = prescription({
  id: 202,
  testId: 12,
  screeningLevel: 'MEDIUM',
  fittVpDraft: draft({ focusItems: ['jump'], frequency: { sessionsPerWeek: 2, note: '每周 2 次' } }),
})
const highReferralItem = prescription({
  id: 203,
  testId: 13,
  screeningLevel: 'HIGH',
  state: 'REFERRAL_ONLY',
  fittVpDraft: null,
  referralAdvice: '筛查发现运动前风险因素（血压未控制）。请先到校医院进行运动风险评估，获得明确许可前不要自行进行中高强度训练。',
})
// 异常数据：后端正常不应返回高风险 + PENDING_REVIEW，但前端必须同样阻断审批并只展示转诊建议。
const highPendingItem = prescription({
  id: 204,
  testId: 14,
  screeningLevel: 'HIGH',
  state: 'PENDING_REVIEW',
  fittVpDraft: draft({ focusItems: ['run50'] }),
  referralAdvice: '异常高风险记录：建议立即转诊校医院，禁止审批通过。',
})

const pendingItems = [lowItem, mediumItem, highPendingItem]
const referralItems = [highReferralItem]
const allItems = [lowItem, mediumItem, highReferralItem, highPendingItem]

function mountPage() {
  return mount(TeacherExtPrescriptions, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  })
}

function filterSelects(wrapper: ReturnType<typeof mountPage>) {
  const selects = wrapper.findAllComponents(ElSelect)
  expect(selects, '应存在状态与风险等级两个筛选下拉').toHaveLength(2)
  return { state: selects[0], level: selects[1] }
}

async function chooseFilter(wrapper: ReturnType<typeof mountPage>, which: 'state' | 'level', value: string) {
  const { state, level } = filterSelects(wrapper)
  const target = which === 'state' ? state : level
  target.vm.$emit('update:modelValue', value)
  await flushPromises()
  await flushPromises()
}

function buttonByText(wrapper: ReturnType<typeof mountPage>, text: string) {
  return wrapper.findAll('button').find((button) => button.text().replace(/\s+/g, '') === text)
}

function listItems(wrapper: ReturnType<typeof mountPage>) {
  return wrapper.findAll('.list-item')
}

async function selectListItem(wrapper: ReturnType<typeof mountPage>, id: number) {
  const target = listItems(wrapper).find((item) => item.text().trim().startsWith(`#${id}`))
  expect(target, `列表项 #${id} 应存在`).toBeTruthy()
  await target!.trigger('click')
  await flushPromises()
  await flushPromises()
}

async function setAction(wrapper: ReturnType<typeof mountPage>, value: 'APPROVE' | 'REJECT' | 'REVISE' | 'ESCALATE') {
  const group = wrapper.findComponent(ElRadioGroup)
  expect(group.exists(), '复核操作区应存在').toBe(true)
  group.vm.$emit('update:modelValue', value)
  await flushPromises()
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
    time: '2026-12-28T09:00:00',
    comment: null,
    fromState: null,
    toState: 'DRAFT',
    ...overrides,
  }
}

describe('TeacherExtPrescriptions 风险等级筛选与高风险处方复核', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.currentRoute = ref({ query: {} })
    mocks.replace.mockReset().mockResolvedValue(undefined)
    mocks.listTeacherPrescriptions.mockReset()
    mocks.getTeacherPrescription.mockReset()
    mocks.getTeacherPrescriptionTimeline.mockReset()
    mocks.reviewPrescription.mockReset()
    mocks.getTeacherPrescriptionTimeline.mockResolvedValue([timelineEvent()])

    mocks.listTeacherPrescriptions.mockImplementation((state?: string) => {
      if (state === 'ALL') return Promise.resolve(allItems)
      if (state === 'REFERRAL_ONLY') return Promise.resolve(referralItems)
      if (state === 'APPROVED' || state === 'REJECTED' || state === 'DRAFT') return Promise.resolve([])
      return Promise.resolve(pendingItems)
    })
    mocks.getTeacherPrescription.mockImplementation((id: number) => {
      const found = allItems.find((item) => item.id === id)
      return Promise.resolve(found || lowItem)
    })
  })

  afterEach(async () => {
    // ElMessage 会创建脱离 wrapper 的全局消息节点；先关闭并等待清理，避免遗留未处理拒绝。
    ElMessage.closeAll()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 35))
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('默认加载待复核处方并自动选中首个；状态筛选正确传参（全部状态传 ALL）并同步选中', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await flushPromises()

    expect(mocks.listTeacherPrescriptions).toHaveBeenCalledTimes(1)
    expect(mocks.listTeacherPrescriptions).toHaveBeenCalledWith('PENDING_REVIEW')
    // 空值代表“全部状态”，下拉未选中值也展示“全部状态”而非“请选择”
    expect(filterSelects(wrapper).state.props('placeholder')).toBe('全部状态')
    expect(mocks.getTeacherPrescription).toHaveBeenCalledWith(201)
    expect(listItems(wrapper)).toHaveLength(3)
    expect(listItems(wrapper).map((item) => item.text())).toEqual(
      expect.arrayContaining([expect.stringContaining('#201'), expect.stringContaining('#202'), expect.stringContaining('#204')]),
    )
    expect(wrapper.find('.detail-panel').text()).toContain('FITT-VP 草案全文')
    expect(wrapper.find('.review-box').exists()).toBe(true)

    // 「全部状态」必须映射为 ALL，否则后端缺省会退回待复核队列（高风险仅转诊记录无法出现）
    await chooseFilter(wrapper, 'state', '')
    expect(mocks.listTeacherPrescriptions).toHaveBeenNthCalledWith(2, 'ALL')
    expect(listItems(wrapper)).toHaveLength(4)
    expect(wrapper.find('.detail-panel').text()).toContain('训练指南 #201')

    // 仅转诊：高风险 REFERRAL_ONLY 记录只展示转诊建议，原选中项被过滤后自动选中 #203
    await chooseFilter(wrapper, 'state', 'REFERRAL_ONLY')
    expect(mocks.listTeacherPrescriptions).toHaveBeenNthCalledWith(3, 'REFERRAL_ONLY')
    expect(listItems(wrapper)).toHaveLength(1)
    expect(listItems(wrapper)[0].text()).toContain('#203')
    expect(mocks.getTeacherPrescription).toHaveBeenLastCalledWith(203)
    const detailText = wrapper.find('.detail-panel').text()
    expect(detailText).toContain('训练指南 #203')
    expect(detailText).toContain('高风险仅展示转诊建议，禁止审批通过')
    expect(detailText).toContain(highReferralItem.referralAdvice!)
    expect(wrapper.find('.review-box').exists()).toBe(false)

    wrapper.unmount()
  })

  it('风险等级筛选在客户端过滤并同步选中，切换等级不重复请求接口', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await flushPromises()

    expect(wrapper.find('.detail-panel').text()).toContain('训练指南 #201')
    expect(mocks.listTeacherPrescriptions).toHaveBeenCalledTimes(1)

    // HIGH：只剩异常待复核高风险 #204，自动选中并展示转诊建议
    await chooseFilter(wrapper, 'level', 'HIGH')
    expect(mocks.listTeacherPrescriptions).toHaveBeenCalledTimes(1)
    expect(listItems(wrapper)).toHaveLength(1)
    expect(listItems(wrapper)[0].text()).toContain('#204')
    expect(mocks.getTeacherPrescription).toHaveBeenLastCalledWith(204)
    expect(wrapper.find('.detail-panel').text()).toContain('训练指南 #204')
    expect(wrapper.find('.review-box').exists()).toBe(false)

    // MEDIUM：只剩 #202，自动选中并保留既有复核区
    await chooseFilter(wrapper, 'level', 'MEDIUM')
    expect(listItems(wrapper)).toHaveLength(1)
    expect(listItems(wrapper)[0].text()).toContain('#202')
    expect(mocks.getTeacherPrescription).toHaveBeenLastCalledWith(202)
    expect(wrapper.find('.detail-panel').text()).toContain('训练指南 #202')
    expect(wrapper.find('.review-box').exists()).toBe(true)
    expect(buttonByText(wrapper, '提交复核结果')).toBeTruthy()

    // LOW：只剩 #201，自动选中
    await chooseFilter(wrapper, 'level', 'LOW')
    expect(listItems(wrapper)).toHaveLength(1)
    expect(listItems(wrapper)[0].text()).toContain('#201')
    expect(mocks.getTeacherPrescription).toHaveBeenLastCalledWith(201)
    expect(wrapper.find('.detail-panel').text()).toContain('训练指南 #201')

    // 全部风险：恢复 3 条列表并同步当前选中
    await chooseFilter(wrapper, 'level', 'ALL')
    expect(listItems(wrapper)).toHaveLength(3)
    expect(wrapper.find('.detail-panel').text()).toContain('训练指南 #201')
    expect(mocks.listTeacherPrescriptions).toHaveBeenCalledTimes(1)

    wrapper.unmount()
  })

  it('风险筛选无匹配记录时清空详情并提示切换状态', async () => {
    mocks.listTeacherPrescriptions.mockResolvedValueOnce([lowItem, mediumItem])

    const wrapper = mountPage()
    await flushPromises()
    await flushPromises()
    expect(listItems(wrapper)).toHaveLength(2)
    expect(wrapper.find('.detail-panel').text()).toContain('训练指南 #201')

    await chooseFilter(wrapper, 'level', 'HIGH')
    expect(listItems(wrapper)).toHaveLength(0)
    expect(wrapper.find('.list-panel').text()).toContain('当前筛选条件下没有处方')
    expect(wrapper.find('.list-panel').text()).toContain('仅转诊')
    expect(wrapper.find('.detail-panel').text()).toContain('请选择左侧处方')

    wrapper.unmount()
  })

  it('HIGH 风险（含异常 state=PENDING_REVIEW）仅展示转诊建议，不渲染草案与审批区', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await flushPromises()

    await selectListItem(wrapper, 204)
    expect(mocks.getTeacherPrescription).toHaveBeenLastCalledWith(204)

    const detailText = wrapper.find('.detail-panel').text()
    expect(detailText).toContain('训练指南 #204')
    expect(detailText).toContain('当前状态：待复核')
    expect(detailText).toContain('高风险仅展示转诊建议，禁止审批通过')
    expect(detailText).toContain(highPendingItem.referralAdvice!)
    // 即使异常数据带草案，也不展示 FITT-VP 草案与审批区
    expect(detailText).not.toContain('FITT-VP 草案全文')
    expect(detailText).not.toContain('每周 3 次')
    expect(wrapper.find('.review-box').exists()).toBe(false)
    expect(wrapper.findAll('.el-radio-button')).toHaveLength(0)
    expect(wrapper.findAll('textarea')).toHaveLength(0)
    expect(buttonByText(wrapper, '提交复核结果')).toBeUndefined()
    expect(buttonByText(wrapper, '通过')).toBeUndefined()
    expect(mocks.reviewPrescription).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  it('LOW 风险保留通过复核：提交 APPROVE 并重新加载列表、同步选中', async () => {
    const approved = prescription({
      id: 201,
      testId: 11,
      screeningLevel: 'LOW',
      state: 'APPROVED',
      reviewerName: '王老师',
      reviewComment: '复核通过',
      reviewedAt: '2026-12-29T10:00:00',
    })
    mocks.reviewPrescription.mockResolvedValueOnce(approved)
    mocks.listTeacherPrescriptions
      .mockResolvedValueOnce(pendingItems)
      .mockResolvedValueOnce([mediumItem, highPendingItem])

    const wrapper = mountPage()
    await flushPromises()
    await flushPromises()
    expect(wrapper.find('.detail-panel').text()).toContain('训练指南 #201')
    expect(wrapper.find('.review-box').exists()).toBe(true)

    const submit = buttonByText(wrapper, '提交复核结果')
    expect(submit).toBeTruthy()
    await submit!.trigger('click')
    await flushPromises()
    await flushPromises()

    expect(mocks.reviewPrescription).toHaveBeenCalledTimes(1)
    expect(mocks.reviewPrescription).toHaveBeenCalledWith(201, {
      action: 'APPROVE',
      comment: '',
      fittVpDraft: null,
    })
    expect(mocks.listTeacherPrescriptions).toHaveBeenCalledTimes(2)
    expect(mocks.listTeacherPrescriptions).toHaveBeenLastCalledWith('PENDING_REVIEW')
    expect(document.body.textContent || '').toContain('已通过复核，处方进入可执行状态')
    // 已通过记录离开待复核列表后，自动选中剩余首个待复核记录
    expect(wrapper.find('.detail-panel').text()).toContain('训练指南 #202')
    expect(listItems(wrapper).map((item) => item.text())).toEqual([
      expect.stringContaining('#202'),
      expect.stringContaining('#204'),
    ])

    wrapper.unmount()
  })

  it('MEDIUM 风险保留驳回复核：提交 REJECT 与必填意见', async () => {
    const rejected = prescription({
      id: 202,
      testId: 12,
      screeningLevel: 'MEDIUM',
      state: 'REJECTED',
      reviewerName: '王老师',
      reviewComment: '请补充强度说明',
      reviewedAt: '2026-12-29T10:05:00',
    })
    mocks.reviewPrescription.mockResolvedValueOnce(rejected)

    const wrapper = mountPage()
    await flushPromises()
    await flushPromises()

    await selectListItem(wrapper, 202)
    expect(wrapper.find('.detail-panel').text()).toContain('训练指南 #202')
    expect(wrapper.find('.review-box').exists()).toBe(true)

    // 驳回成功后，待复核列表不再包含 #202
    mocks.listTeacherPrescriptions.mockResolvedValueOnce([lowItem, highPendingItem])

    await setAction(wrapper, 'REJECT')
    const comment = wrapper.find('textarea')
    expect(comment.exists()).toBe(true)
    await comment.setValue('请补充强度说明')
    await flushPromises()

    const submit = buttonByText(wrapper, '提交复核结果')
    expect(submit).toBeTruthy()
    await submit!.trigger('click')
    await flushPromises()
    await flushPromises()

    expect(mocks.reviewPrescription).toHaveBeenCalledTimes(1)
    expect(mocks.reviewPrescription).toHaveBeenCalledWith(202, {
      action: 'REJECT',
      comment: '请补充强度说明',
      fittVpDraft: null,
    })
    expect(document.body.textContent || '').toContain('已驳回该处方')
    expect(wrapper.find('.detail-panel').text()).toContain('训练指南 #201')

    wrapper.unmount()
  })

  it('MEDIUM 风险保留修订复核：提交 REVISE 并携带解析后的 FITT-VP 草案', async () => {
    const modifiedDraft = draft({
      focusItems: ['jump'],
      frequency: { sessionsPerWeek: 2, note: '每周 2 次，降低频次' },
    })
    const revised = prescription({
      id: 202,
      testId: 12,
      screeningLevel: 'MEDIUM',
      state: 'PENDING_REVIEW',
      fittVpDraft: modifiedDraft,
      reviewerName: '王老师',
      reviewComment: '调整频次与关注项目',
      reviewedAt: '2026-12-29T10:10:00',
    })
    mocks.reviewPrescription.mockResolvedValueOnce(revised)

    const wrapper = mountPage()
    await flushPromises()
    await flushPromises()

    await selectListItem(wrapper, 202)
    expect(wrapper.find('.detail-panel').text()).toContain('训练指南 #202')

    // 修订后记录仍在待复核列表（服务端返回修订后的草案）
    mocks.listTeacherPrescriptions.mockResolvedValueOnce([revised, lowItem, highPendingItem])

    await setAction(wrapper, 'REVISE')
    const textareas = wrapper.findAll('textarea')
    expect(textareas).toHaveLength(2)
    await textareas[0].setValue('调整频次与关注项目')
    await textareas[1].setValue(JSON.stringify(modifiedDraft, null, 2))
    await flushPromises()

    const submit = buttonByText(wrapper, '提交复核结果')
    expect(submit).toBeTruthy()
    await submit!.trigger('click')
    await flushPromises()
    await flushPromises()

    expect(mocks.reviewPrescription).toHaveBeenCalledTimes(1)
    expect(mocks.reviewPrescription).toHaveBeenCalledWith(202, {
      action: 'REVISE',
      comment: '调整频次与关注项目',
      fittVpDraft: modifiedDraft,
    })
    expect(document.body.textContent || '').toContain('已修订并保存草案')
    expect(mocks.listTeacherPrescriptions).toHaveBeenCalledTimes(2)

    wrapper.unmount()
  })

  it('MEDIUM 风险支持「升级转诊」：必填意见，提交 ESCALATE 后进入 REFERRAL_ONLY 并提示已通知学生', async () => {
    const escalated = prescription({
      id: 202,
      testId: 12,
      screeningLevel: 'MEDIUM',
      state: 'REFERRAL_ONLY',
      fittVpDraft: null,
      referralAdvice: '经教师复核，建议先到校医院进行运动风险评估',
      reviewerName: '王老师',
      reviewComment: '经教师复核，建议先到校医院进行运动风险评估',
      reviewedAt: '2026-12-29T10:20:00',
    })
    mocks.reviewPrescription.mockResolvedValueOnce(escalated)

    const wrapper = mountPage()
    await flushPromises()
    await flushPromises()
    await selectListItem(wrapper, 202)

    const group = wrapper.findComponent(ElRadioGroup)
    expect(group.text()).toContain('升级转诊')
    await setAction(wrapper, 'ESCALATE')
    // 升级转诊必须填写意见
    const submit = buttonByText(wrapper, '提交复核结果')
    expect(submit).toBeTruthy()
    await submit!.trigger('click')
    await flushPromises()
    expect(mocks.reviewPrescription).not.toHaveBeenCalled()

    const comment = wrapper.find('textarea')
    await comment.setValue('经教师复核，建议先到校医院进行运动风险评估')
    await flushPromises()
    mocks.listTeacherPrescriptions.mockResolvedValueOnce([lowItem, highPendingItem])
    await submit!.trigger('click')
    await flushPromises()
    await flushPromises()

    expect(mocks.reviewPrescription).toHaveBeenCalledTimes(1)
    expect(mocks.reviewPrescription).toHaveBeenCalledWith(202, {
      action: 'ESCALATE',
      comment: '经教师复核，建议先到校医院进行运动风险评估',
      fittVpDraft: null,
    })
    expect(document.body.textContent || '').toContain('已升级为转诊建议，并通知学生')
    expect(wrapper.find('.detail-panel').text()).toContain('训练指南 #201')

    wrapper.unmount()
  })

  it('展示服务端审批时间轴、明确状态徽标与驳回意见；HIGH 仅转诊不可审批', async () => {
    const rejectedItem = prescription({
      id: 205,
      testId: 15,
      screeningLevel: 'LOW',
      state: 'REJECTED',
      reviewerName: '王老师',
      reviewComment: '请补充强度说明后重新申请',
      reviewedAt: '2026-12-29T10:05:00',
    })
    const rejectedTimeline = [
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
        action: 'REJECT',
        actionLabel: '驳回',
        actorId: 2,
        actorName: '王老师',
        actorRole: 'TEACHER',
        actorRoleLabel: '教师',
        time: '2026-12-29T10:05:00',
        comment: '请补充强度说明后重新申请',
        fromState: 'PENDING_REVIEW',
        toState: 'REJECTED',
      }),
    ]
    mocks.listTeacherPrescriptions.mockResolvedValueOnce([rejectedItem, lowItem])
    mocks.getTeacherPrescription.mockResolvedValueOnce(rejectedItem)
    mocks.getTeacherPrescriptionTimeline.mockResolvedValueOnce(rejectedTimeline)

    const wrapper = mountPage()
    await flushPromises()
    await flushPromises()

    expect(mocks.getTeacherPrescriptionTimeline).toHaveBeenCalledWith(205)
    const detail = wrapper.find('.detail-panel')
    expect(detail.get('[data-testid="approval-status"]').text()).toContain('审批状态：已驳回')
    expect(detail.find('.rejection-note').text()).toContain('请补充强度说明后重新申请')
    expect(detail.find('.approval-timeline').text().replace(/\s+/g, ' ')).toContain('学生甲（学生）')
    expect(detail.find('.approval-timeline').text().replace(/\s+/g, ' ')).toContain('王老师（教师）')
    expect(detail.find('.approval-timeline').text().replace(/\s+/g, ' ')).toContain('待审批 → 已驳回')
    // 已驳回记录无复核操作区
    expect(detail.find('.review-box').exists()).toBe(false)
    wrapper.unmount()

    // 切到全部状态并选中 HIGH 记录：徽标为高风险转诊，不提供审批区
    mocks.listTeacherPrescriptions.mockResolvedValueOnce(allItems)
    mocks.getTeacherPrescription.mockImplementation((id: number) =>
      Promise.resolve(id === 203 ? highReferralItem : lowItem),
    )
    mocks.getTeacherPrescriptionTimeline.mockImplementation((id: number) =>
      Promise.resolve(
        id === 203
          ? [
              timelineEvent({
                id: 9,
                action: 'REFERRAL',
                actionLabel: '高风险转诊判定',
                actorName: '系统（高风险筛查）',
                actorRole: 'SYSTEM',
                actorRoleLabel: '系统',
                comment: highReferralItem.referralAdvice,
                toState: 'REFERRAL_ONLY',
              }),
            ]
          : [timelineEvent()],
      ),
    )
    const highWrapper = mountPage()
    await flushPromises()
    await flushPromises()
    await chooseFilter(highWrapper, 'state', '')
    await selectListItem(highWrapper, 203)
    const highDetail = highWrapper.find('.detail-panel')
    expect(highDetail.get('[data-testid="approval-status"]').text()).toContain('审批状态：高风险转诊')
    expect(highDetail.find('.approval-timeline').text()).toContain('高风险转诊判定')
    expect(highDetail.find('.review-box').exists()).toBe(false)
    highWrapper.unmount()
  })

  it('T-04 state/level 与 URL 双向同步：默认省略、ALL 映射显式参数、非法回退、外部更新', async () => {
    // 默认：待复核 + 全部风险，不写 URL，请求 PENDING_REVIEW
    const wrapper = mountPage()
    await flushPromises()
    expect(mocks.listTeacherPrescriptions).toHaveBeenLastCalledWith('PENDING_REVIEW')
    expect(mocks.replace).not.toHaveBeenCalled()

    // 切换全部状态（内部空字符串）→ URL 显式 state=ALL，请求参数必须为 ALL 而非空串
    await chooseFilter(wrapper, 'state', '')
    await nextTick()
    expect(mocks.listTeacherPrescriptions).toHaveBeenLastCalledWith('ALL')
    expect(mocks.replace).toHaveBeenLastCalledWith(expect.objectContaining({ query: { state: 'ALL' } }))

    // 切换风险等级 HIGH → 同时写回 state=ALL 与 level=HIGH
    await chooseFilter(wrapper, 'level', 'HIGH')
    await nextTick()
    expect(mocks.replace).toHaveBeenLastCalledWith(expect.objectContaining({ query: { state: 'ALL', level: 'HIGH' } }))
    expect(wrapper.findAll('.list-item').every((item) => item.text().includes('高风险'))).toBe(true)
    wrapper.unmount()

    // URL 直达 ?state=ALL&level=HIGH：不触发额外 replace，列表按 ALL 请求且仅展示高风险
    mocks.listTeacherPrescriptions.mockClear()
    mocks.replace.mockClear()
    mocks.currentRoute = ref({ query: { state: 'ALL', level: 'HIGH' } })
    const direct = mountPage()
    await flushPromises()
    expect(mocks.listTeacherPrescriptions).toHaveBeenCalledTimes(1)
    expect(mocks.listTeacherPrescriptions).toHaveBeenCalledWith('ALL')
    expect(mocks.replace).not.toHaveBeenCalled()
    expect(direct.findAll('.list-item').every((item) => item.text().includes('高风险'))).toBe(true)
    direct.unmount()

    // 非法值回退默认待复核 + 全部风险
    mocks.listTeacherPrescriptions.mockClear()
    mocks.currentRoute = ref({ query: { state: 'BAD', level: 'BAD' } })
    const invalid = mountPage()
    await flushPromises()
    expect(mocks.listTeacherPrescriptions).toHaveBeenCalledWith('PENDING_REVIEW')
    const selects = filterSelects(invalid)
    expect(selects.state.props('modelValue')).toBe('PENDING_REVIEW')
    expect(selects.level.props('modelValue')).toBe('ALL')
    // 外部 query 变化（前进/后退）同步回筛选
    mocks.currentRoute!.value.query = { state: 'APPROVED', level: 'MEDIUM' }
    await nextTick()
    await flushPromises()
    expect(mocks.listTeacherPrescriptions).toHaveBeenLastCalledWith('APPROVED')
    expect(filterSelects(invalid).level.props('modelValue')).toBe('MEDIUM')
    invalid.unmount()
  })
})
