import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminOpsOverview from '@/views/admin/AdminOpsOverview.vue'

const mocks = vi.hoisted(() => ({
  listAllExemptions: vi.fn(),
  listAllBatches: vi.fn(),
  exportNationalCsv: vi.fn(),
  getAdminTeacherWorkload: vi.fn(),
  replace: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ replace: mocks.replace }),
  useRoute: () => ({ query: {} }),
}))

vi.mock('@/api/admin', () => ({
  listAllExemptions: mocks.listAllExemptions,
  listAllBatches: mocks.listAllBatches,
  exportNationalCsv: mocks.exportNationalCsv,
  getAdminTeacherWorkload: mocks.getAdminTeacherWorkload,
}))

function exemption(overrides: Record<string, unknown>) {
  return {
    id: 1,
    batchId: 1,
    batchName: '2026 春季体测',
    studentId: 5,
    studentLogin: 'student_a',
    studentName: '学生甲',
    reason: '伤病免测',
    status: 'PENDING',
    appliedBy: null,
    appliedByName: null,
    reviewedBy: null,
    reviewedByName: null,
    reviewComment: null,
    createdAt: '2026-12-26T10:00:00',
    ...overrides,
  }
}

const batches = [
  {
    id: 1,
    classId: 1,
    className: '计算机 2025-1 班',
    name: '2026 春季体测',
    term: '2025-2026-2',
    ruleSetId: 2,
    ruleSetCode: 'DEMO_2024',
    ruleSetName: '演示规则',
    ruleSetVersion: 1,
    isDemo: true,
    mode: 'DEMO',
    status: 'OPEN',
    createdByName: '教师一',
    stats: {
      totalStudents: 5,
      exemptCount: 0,
      pendingExemptionCount: 0,
      expectedCount: 5,
      testedCount: 4,
      pendingMakeupCount: 1,
      draftCount: 0,
      scoredCount: 0,
      reviewedCount: 0,
      notStartedCount: 0,
      archivedCount: 0,
    },
  },
  {
    id: 2,
    classId: 2,
    className: '计算机 2025-2 班',
    name: '2026 秋季补测',
    term: '2026-2027-1',
    ruleSetId: 2,
    ruleSetCode: 'DEMO_2024',
    ruleSetName: '演示规则',
    ruleSetVersion: 1,
    isDemo: true,
    mode: 'DEMO',
    status: 'OPEN',
    createdByName: null,
    // 旧夹具/局部响应缺少 stats：页面应按 0 / — 安全展示。
  },
]

const workload = {
  selectedTerm: null,
  availableTerms: ['2026-2027-1', '2025-2026-2'],
  summary: {
    teacherCount: 2,
    batchCount: 2,
    classCount: 2,
    expectedCount: 5,
    testedCount: 4,
    exemptCount: 0,
    pendingExemptionCount: 0,
    pendingMakeupCount: 1,
    completionRate: { value: 0.8, numerator: 4, denominator: 5 },
  },
  teachers: [
    {
      teacherId: 2,
      displayName: '教师一',
      login: 'teacher1',
      enabled: true,
      authorizedClassCount: 1,
      authorizedClassNames: ['计算机 2025-1 班'],
      batchCount: 1,
      batchClassCount: 1,
      expectedCount: 5,
      testedCount: 4,
      exemptCount: 0,
      pendingExemptionCount: 0,
      pendingMakeupCount: 1,
      completionRate: { value: 0.8, numerator: 4, denominator: 5 },
    },
    {
      teacherId: 3,
      displayName: '教师二',
      login: 'teacher2',
      enabled: false,
      authorizedClassCount: 0,
      authorizedClassNames: [],
      batchCount: 0,
      batchClassCount: 0,
      expectedCount: 0,
      testedCount: 0,
      exemptCount: 0,
      pendingExemptionCount: 0,
      pendingMakeupCount: 0,
      completionRate: null,
    },
  ],
  notes: [
    '人数按批次累计，完成率为已测（当前已发布）人数/应测人数。',
    '教师工作量按批次创建人归属；管理员创建的批次不计入教师工作量，仅计入全校汇总。',
    '本页仅展示聚合计数，不展示学生个人明细，不作为教师绩效考核依据。',
  ],
}

function workloadForTerm(selectedTerm: string | null) {
  return { ...workload, selectedTerm }
}

function buttonByText(wrapper: VueWrapper, text: string) {
  const button = wrapper.findAll('button').find((item) => item.text().includes(text))
  expect(button, `未找到按钮：${text}`).toBeTruthy()
  return button!
}

async function mountOverview(attach = false) {
  const wrapper = mount(
    AdminOpsOverview,
    attach ? { global: { plugins: [ElementPlus] }, attachTo: document.body } : { global: { plugins: [ElementPlus] } },
  )
  await flushPromises()
  return wrapper
}

describe('免测与批次总览（AUD-10 只读 + EXAM-05 样例导出入口）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.listAllExemptions.mockResolvedValue([
      exemption({ id: 1, status: 'PENDING' }),
      exemption({ id: 2, status: 'APPROVED', reviewedByName: '教师一', reviewComment: '情况属实' }),
      exemption({ id: 3, status: 'REJECTED' }),
    ])
    mocks.listAllBatches.mockResolvedValue(batches)
    mocks.getAdminTeacherWorkload.mockResolvedValue(workload)
    mocks.exportNationalCsv.mockResolvedValue({
      fileName: 'national-export-batch-1-20261227-0051.csv',
      csv: '\uFEFF学号,姓名\r\nstudent_a,学生甲\r\n',
      warnings: ['2 名学生性别或年级未设置，国标正式分组前需在「账号管理」补充。'],
      rowCount: 1,
      ruleSetCode: 'DEMO_2024',
      ruleSetVersion: 1,
      generatedAt: '2026-12-27 00:51',
      scopeNote: '样例格式：官方上报表模板未确认前仅供校内核对，不作为正式上报文件。',
    })
  })

  it('渲染免测总览与批次列表，展示状态筛选与导出按钮', async () => {
    const wrapper = await mountOverview()
    const text = wrapper.text()
    expect(text).toContain('全校免测总览')
    expect(text).toContain('学生甲')
    expect(text).toContain('待审核')
    expect(text).toContain('批次列表（只读）')
    expect(text).toContain('计算机 2025-1 班')
    expect(text).toContain('DEMO_2024 v1')
    expect(wrapper.findAll('button').some((b) => b.text().includes('导出 CSV'))).toBe(true)
  })

  it('状态筛选只保留对应状态的免测申请', async () => {
    const wrapper = await mountOverview()
    const radio = wrapper.findAll('.el-radio-button').find((node) => node.text() === '已通过')
    expect(radio).toBeDefined()
    await radio!.find('input').setValue('APPROVED')
    await flushPromises()
    expect(wrapper.text()).toContain('情况属实')
    // 免测表中仅剩 1 条已通过记录（批次表不含学生姓名；悬浮提示的完整文本不参与计数）
    expect(wrapper.findAll('tbody tr').filter((row) => row.text().includes('学生甲'))).toHaveLength(1)
  })

  it('点击导出调用接口，弹窗展示样例口径说明与校验告警', async () => {
    // el-dialog 通过 Teleport 挂到 document.body：需 attachTo 真实挂载后才能断言弹窗内容
    const wrapper = await mountOverview(true)
    const exportButton = wrapper.findAll('button').find((b) => b.text().includes('导出 CSV'))
    expect(exportButton).toBeDefined()
    await exportButton!.trigger('click')
    await flushPromises()
    expect(mocks.exportNationalCsv).toHaveBeenCalledWith(1)
    const dialogText = document.body.textContent || ''
    expect(dialogText).toContain('样例格式')
    expect(dialogText).toContain('数据校验提示')
    expect(dialogText).toContain('性别或年级未设置')
    expect(dialogText).toContain('下载 CSV')
    wrapper.unmount()
  })

  it('免测为空时展示空态；导出失败提示错误且不弹窗', async () => {
    mocks.listAllExemptions.mockResolvedValueOnce([])
    const wrapper = await mountOverview()
    expect(wrapper.text()).toContain('没有符合筛选条件的免测申请')

    mocks.exportNationalCsv.mockRejectedValueOnce(new Error('导出失败'))
    const exportButton = wrapper.findAll('button').find((b) => b.text().includes('导出 CSV'))
    await exportButton!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).not.toContain('数据校验提示')
  })

  it('首次并行加载教师工作量，展示汇总、教师表、停用标签、无数据完成率与说明', async () => {
    const wrapper = await mountOverview()
    const text = wrapper.text()

    expect(mocks.listAllExemptions).toHaveBeenCalledTimes(1)
    expect(mocks.listAllBatches).toHaveBeenCalledTimes(1)
    expect(mocks.getAdminTeacherWorkload).toHaveBeenCalledWith(undefined)
    expect(text).toContain('体测组织进度与教师工作量')
    expect(text).toContain('教师账号数')
    expect(text).toContain('体测批次')
    expect(text).toContain('覆盖班级')
    expect(text).toContain('应测')
    expect(text).toContain('已测（已发布）')
    expect(text).toContain('待补测')
    expect(text).toContain('完成率')
    expect(text).toContain('80.0%')
    expect(text).toContain('教师一')
    expect(text).toContain('teacher1')
    expect(text).toContain('计算机 2025-1 班')
    expect(text).toContain('已停用')
    expect(text).toContain('人数按批次累计')
    expect(text).toContain('按批次创建人归属')
    expect(text).toContain('不展示学生个人明细')
    expect(text).toContain('不作为教师绩效考核依据')

    const termSelect = wrapper.findComponent({ name: 'ElSelect' })
    const selectInput = termSelect.find('input')
    expect(
      selectInput.attributes('aria-label') || termSelect.attributes('aria-label') || '',
    ).toContain('学期筛选')
    // 值 '' 对应“全部学期”，Element Plus 会按空值处理并显示 placeholder；
    // 不应让它退回默认的“请选择”。
    expect(termSelect.props('placeholder')).toBe('全部学期')

    const teacherRows = wrapper.findAll('.workload-table tbody tr')
    expect(teacherRows).toHaveLength(2)
    const disabledRow = teacherRows.find((row) => row.text().includes('teacher2'))
    expect(disabledRow).toBeTruthy()
    expect(disabledRow!.findAll('td').at(-1)!.text()).toBe('—')
  })

  it('切换学期只重新请求工作量接口，并按同一学期过滤批次列表', async () => {
    const wrapper = await mountOverview()
    expect(wrapper.text()).toContain('2026 秋季补测')

    mocks.getAdminTeacherWorkload.mockResolvedValueOnce(workloadForTerm('2025-2026-2'))
    const select = wrapper.findComponent({ name: 'ElSelect' })
    select.vm.$emit('update:modelValue', '2025-2026-2')
    select.vm.$emit('change', '2025-2026-2')
    await flushPromises()

    expect(mocks.getAdminTeacherWorkload).toHaveBeenLastCalledWith('2025-2026-2')
    expect(mocks.listAllExemptions).toHaveBeenCalledTimes(1)
    expect(mocks.listAllBatches).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('2026 春季体测')
    expect(wrapper.text()).not.toContain('2026 秋季补测')
  })

  it('选中无批次学期时批次列表显示该学期暂无批次', async () => {
    mocks.getAdminTeacherWorkload
      .mockResolvedValueOnce(workload)
      .mockResolvedValueOnce({
        ...workloadForTerm('2099-2100 学年第一学期'),
        availableTerms: [...workload.availableTerms, '2099-2100 学年第一学期'],
      })
    const wrapper = await mountOverview()
    const select = wrapper.findComponent({ name: 'ElSelect' })
    select.vm.$emit('update:modelValue', '2099-2100 学年第一学期')
    select.vm.$emit('change', '2099-2100 学年第一学期')
    await flushPromises()

    expect(wrapper.text()).toContain('该学期暂无批次')
  })

  it('批次列表展示负责教师与进度列，缺少 stats 时按 0 / — 安全展示', async () => {
    const wrapper = await mountOverview()
    const batchTable = wrapper.find('.batch-table')
    expect(batchTable.exists()).toBe(true)
    const rows = batchTable.findAll('tbody tr')
    expect(rows).toHaveLength(2)

    const springRow = rows.find((row) => row.text().includes('2026 春季体测'))!
    const springCells = springRow.findAll('td')
    expect(springCells[2].text()).toBe('教师一')
    expect(springCells[4].text()).toBe('5')
    expect(springCells[5].text()).toBe('4')
    expect(springCells[6].text()).toBe('1')
    expect(springCells[7].text()).toBe('80.0%')

    const autumnRow = rows.find((row) => row.text().includes('2026 秋季补测'))!
    const autumnCells = autumnRow.findAll('td')
    expect(autumnCells[2].text()).toBe('管理员/未指定')
    expect(autumnCells[4].text()).toBe('0')
    expect(autumnCells[5].text()).toBe('0')
    expect(autumnCells[6].text()).toBe('0')
    expect(autumnCells[7].text()).toBe('—')
  })

  it('暂无教师数据时展示教师工作量空态', async () => {
    mocks.getAdminTeacherWorkload.mockResolvedValueOnce({ ...workload, teachers: [] })
    const wrapper = await mountOverview()
    expect(wrapper.text()).toContain('暂无教师数据')
  })

  it('工作量接口失败只影响新区块，重试只重新请求工作量接口', async () => {
    mocks.getAdminTeacherWorkload.mockRejectedValueOnce(new Error('教师工作量接口暂不可用'))
    const wrapper = await mountOverview()
    expect(wrapper.text()).toContain('教师工作量加载失败')
    expect(wrapper.text()).toContain('教师工作量接口暂不可用')
    expect(wrapper.text()).toContain('全校免测总览')
    expect(wrapper.text()).toContain('批次列表（只读）')
    expect(wrapper.text()).toContain('学生甲')
    expect(mocks.listAllExemptions).toHaveBeenCalledTimes(1)
    expect(mocks.listAllBatches).toHaveBeenCalledTimes(1)

    await buttonByText(wrapper, '重新加载').trigger('click')
    await flushPromises()

    expect(mocks.getAdminTeacherWorkload).toHaveBeenCalledTimes(2)
    expect(mocks.listAllExemptions).toHaveBeenCalledTimes(1)
    expect(mocks.listAllBatches).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).not.toContain('教师工作量加载失败')
    expect(wrapper.text()).toContain('教师一')
  })
})
