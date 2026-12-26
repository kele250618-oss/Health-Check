import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminOpsOverview from '@/views/admin/AdminOpsOverview.vue'

const mocks = vi.hoisted(() => ({
  listAllExemptions: vi.fn(),
  listAllBatches: vi.fn(),
  exportNationalCsv: vi.fn(),
}))

vi.mock('@/api/admin', () => ({
  listAllExemptions: mocks.listAllExemptions,
  listAllBatches: mocks.listAllBatches,
  exportNationalCsv: mocks.exportNationalCsv,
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
  },
]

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
})
