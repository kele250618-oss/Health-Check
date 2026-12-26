import { describe, expect, it } from 'vitest'
import { auditReasonSummary, parseAuditReason } from '@/utils/auditReason'

const SMALL_SAMPLE_REASON =
  '角色=ADMIN；ruleSetId=1；term=null；classId=null；dimension=CLASS；groupCount=1；' +
  'suppressedGroupCount=1；totalStudents=4；expected=4；tested=1；validPublished=1；' +
  'suppressed=true；reason=有已发布样本不足 5 人，隐藏汇总指标与图表。'

describe('审计说明解析', () => {
  it('解析全角分号键值对，并单独提取风险说明与抑制标记', () => {
    const p = parseAuditReason(SMALL_SAMPLE_REASON)
    expect(p.structured).toBe(true)
    expect(p.riskText).toBe('有已发布样本不足 5 人，隐藏汇总指标与图表。')
    expect(p.suppressed).toBe(true)
    expect(p.raw).toBeNull()
    // reason= 不进入字段列表；其余 12 个字段全部保留
    expect(p.entries).toHaveLength(12)
    expect(p.entries.some((e) => e.key === 'reason')).toBe(false)
    expect(p.entries[0]).toEqual({ key: '角色', label: '操作角色', value: 'ADMIN' })
    const suppressed = p.entries.find((e) => e.key === 'suppressed')
    expect(suppressed).toEqual({ key: 'suppressed', label: '是否抑制', value: 'true' })
  })

  it('兼容半角分号分隔', () => {
    const p = parseAuditReason('角色=TEACHER;batchId=3;suppressed=true;reason=样本不足')
    expect(p.structured).toBe(true)
    expect(p.riskText).toBe('样本不足')
    expect(p.suppressed).toBe(true)
    expect(p.entries).toHaveLength(3)
  })

  it('无分号时按逗号分隔（状态=…，回退原因=…）', () => {
    const p = parseAuditReason('状态=FALLBACK，回退原因=GENERATION_ERROR')
    expect(p.structured).toBe(true)
    expect(p.riskText).toBeNull()
    expect(p.suppressed).toBe(false)
    expect(p.entries.map((e) => e.label)).toEqual(['状态', '回退原因'])
  })

  it('纯文本说明无法结构化时退回原文', () => {
    const p = parseAuditReason('创建账号 student_x（学生）')
    expect(p.structured).toBe(false)
    expect(p.raw).toBe('创建账号 student_x（学生）')
    expect(p.entries).toHaveLength(0)
    expect(p.riskText).toBeNull()
  })

  it('空值与 null 输入返回空结构', () => {
    expect(parseAuditReason(null).structured).toBe(false)
    expect(parseAuditReason(undefined).raw).toBeNull()
    expect(parseAuditReason('').entries).toHaveLength(0)
    expect(parseAuditReason('   ').riskText).toBeNull()
  })
})

describe('审计说明摘要', () => {
  it('优先展示风险说明而非原始技术参数', () => {
    const summary = auditReasonSummary(SMALL_SAMPLE_REASON)
    expect(summary).toBe('有已发布样本不足 5 人，隐藏汇总指标与图表。')
  })

  it('无风险说明时展示首个结构化字段', () => {
    expect(auditReasonSummary('角色=ADMIN；ruleSetId=1；dimension=CLASS')).toBe('操作角色：ADMIN')
  })

  it('纯文本说明直接原样返回', () => {
    expect(auditReasonSummary('创建账号 student_x（学生）')).toBe('创建账号 student_x（学生）')
  })

  it('空值返回占位符', () => {
    expect(auditReasonSummary(null)).toBe('—')
    expect(auditReasonSummary('')).toBe('—')
  })
})
