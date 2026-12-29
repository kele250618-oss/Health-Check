import { describe, expect, it } from 'vitest'
import type { PrescriptionTimelineEvent } from '@/api/ext'
import { NOTIFICATION_TYPE_LABELS } from '@/api/notification'
import {
  approvalStatusLabel,
  approvalStatusTone,
  rejectionComment,
  timelineEventToStep,
  timelineToSteps,
} from '@/utils/prescriptionApproval'

function event(overrides: Partial<PrescriptionTimelineEvent> = {}): PrescriptionTimelineEvent {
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

describe('处方审批状态与时间轴映射', () => {
  it('显式状态标签与色调覆盖待审批/已通过/已驳回/高风险转诊', () => {
    expect(approvalStatusLabel('PENDING_REVIEW')).toBe('待审批')
    expect(approvalStatusLabel('APPROVED')).toBe('已通过')
    expect(approvalStatusLabel('REJECTED')).toBe('已驳回')
    expect(approvalStatusLabel('REFERRAL_ONLY')).toBe('高风险转诊')
    expect(approvalStatusLabel('UNKNOWN')).toBe('UNKNOWN')
    expect(approvalStatusTone('APPROVED')).toBe('success')
    expect(approvalStatusTone('PENDING_REVIEW')).toBe('warning')
    expect(approvalStatusTone('REJECTED')).toBe('danger')
    expect(approvalStatusTone('REFERRAL_ONLY')).toBe('danger')
  })

  it('后端节点映射为「谁（角色）→ 何时 → 动作 → 意见」并有合理色彩', () => {
    const step = timelineEventToStep(
      event({
        action: 'SUBMIT',
        actionLabel: '提交复核',
        actorId: 4,
        actorName: '学生甲',
        actorRole: 'STUDENT',
        actorRoleLabel: '学生',
        fromState: 'DRAFT',
        toState: 'PENDING_REVIEW',
        comment: null,
      }),
    )
    expect(step.title).toBe('提交复核')
    expect(step.action).toBe('待提交 → 待审批')
    expect(step.actor).toBe('学生甲（学生）')
    expect(step.time).toBeTruthy()
    expect(step.tone).toBe('info')

    const escalate = timelineEventToStep(
      event({
        action: 'ESCALATE',
        actionLabel: '升级转诊',
        actorName: '王老师',
        actorRole: 'TEACHER',
        actorRoleLabel: '教师',
        comment: '建议先转诊评估',
        fromState: 'PENDING_REVIEW',
        toState: 'REFERRAL_ONLY',
      }),
    )
    expect(escalate.title).toBe('升级转诊')
    expect(escalate.action).toBe('待审批 → 高风险转诊')
    expect(escalate.actor).toBe('王老师（教师）')
    expect(escalate.comment).toBe('建议先转诊评估')
    expect(escalate.tone).toBe('danger')

    const steps = timelineToSteps([event(), event({ id: 2, action: 'APPROVE', actionLabel: '审批通过' })])
    expect(steps).toHaveLength(2)
    expect(steps[1].tone).toBe('success')
    expect(timelineToSteps(null)).toEqual([])
  })

  it('驳回意见优先取当前记录，其次取时间轴最近 REJECT，并给出兜底文案', () => {
    const events = [
      event({ id: 2, action: 'REJECT', actionLabel: '驳回', comment: '时间轴中的驳回意见', toState: 'REJECTED' }),
    ]
    expect(rejectionComment({ state: 'REJECTED', reviewComment: '当前记录意见' }, events)).toBe('当前记录意见')
    expect(rejectionComment({ state: 'REJECTED', reviewComment: null }, events)).toBe('时间轴中的驳回意见')
    expect(rejectionComment({ state: 'REJECTED', reviewComment: null }, [])).toContain('教师未填写具体驳回意见')
    expect(rejectionComment({ state: 'APPROVED', reviewComment: '不应展示' }, events)).toBe('')
  })

  it('处方审批通知类型有中文标签（通知中心不再展示原始类型码）', () => {
    expect(NOTIFICATION_TYPE_LABELS.PRESCRIPTION_APPROVED).toBe('处方复核通过')
    expect(NOTIFICATION_TYPE_LABELS.PRESCRIPTION_REJECTED).toBe('处方复核驳回')
    expect(NOTIFICATION_TYPE_LABELS.PRESCRIPTION_REFERRAL).toBe('处方转诊建议')
  })
})
