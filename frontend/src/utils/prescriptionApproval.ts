import type { PrescriptionTimelineEvent, PrescriptionView } from '@/api/ext'
import type { ApprovalTimelineStep, ApprovalTone } from '@/utils/approvalTimeline'
import { formatDateTime } from '@/utils/format'

/** 审批状态标签：学生端与教师端共用，显式区分待审批 / 已通过 / 已驳回 / 高风险转诊。 */
export const PRESCRIPTION_APPROVAL_LABELS: Record<string, string> = {
  DRAFT: '待提交',
  PENDING_REVIEW: '待审批',
  APPROVED: '已通过',
  REJECTED: '已驳回',
  REFERRAL_ONLY: '高风险转诊',
}

const APPROVAL_TONES: Record<string, ApprovalTone> = {
  DRAFT: 'warning',
  PENDING_REVIEW: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
  REFERRAL_ONLY: 'danger',
}

const TIMELINE_ACTION_LABELS: Record<string, string> = {
  GENERATE: '生成处方草案',
  SUBMIT: '提交复核',
  APPROVE: '审批通过',
  REJECT: '驳回',
  REVISE: '要求修改',
  ESCALATE: '升级转诊',
  REFERRAL: '高风险转诊判定',
}

const TIMELINE_ACTION_TONES: Record<string, ApprovalTone> = {
  GENERATE: 'neutral',
  SUBMIT: 'info',
  APPROVE: 'success',
  REJECT: 'danger',
  REVISE: 'warning',
  ESCALATE: 'danger',
  REFERRAL: 'danger',
}

export function approvalStatusLabel(state: string | null | undefined): string {
  if (!state) return '未知状态'
  return PRESCRIPTION_APPROVAL_LABELS[state] || state
}

export function approvalStatusTone(state: string | null | undefined): ApprovalTone {
  if (!state) return 'neutral'
  return APPROVAL_TONES[state] || 'neutral'
}

/** 后端时间轴节点 → ApprovalTimeline 的展示步骤；谁（角色）→ 何时 → 动作 → 意见。 */
export function timelineEventToStep(event: PrescriptionTimelineEvent): ApprovalTimelineStep {
  const action = (event.action || '').toUpperCase()
  const from = event.fromState ? approvalStatusLabel(event.fromState) : ''
  const to = event.toState ? approvalStatusLabel(event.toState) : ''
  const transition = from && to ? `${from} → ${to}` : (to || from || undefined)
  const actorName = (event.actorName || '').trim() || '系统'
  const role = (event.actorRoleLabel || '').trim()
  return {
    title: event.actionLabel || TIMELINE_ACTION_LABELS[action] || action || '处理记录',
    action: transition,
    actor: role ? `${actorName}（${role}）` : actorName,
    time: event.time ? formatDateTime(event.time) : undefined,
    comment: event.comment?.trim() || undefined,
    tone: TIMELINE_ACTION_TONES[action] || 'neutral',
  }
}

export function timelineToSteps(events: PrescriptionTimelineEvent[] | null | undefined): ApprovalTimelineStep[] {
  return (events || []).map(timelineEventToStep)
}

/** 驳回意见：优先当前记录 reviewComment，其次时间轴最近一次 REJECT 节点意见。 */
export function rejectionComment(
  prescription: Pick<PrescriptionView, 'state' | 'reviewComment'> | null | undefined,
  events: PrescriptionTimelineEvent[] | null | undefined,
): string {
  if (!prescription || prescription.state !== 'REJECTED') return ''
  const direct = prescription.reviewComment?.trim()
  if (direct) return direct
  const fromTimeline = [...(events || [])]
    .reverse()
    .find((event) => (event.action || '').toUpperCase() === 'REJECT' && event.comment?.trim())
  return fromTimeline?.comment?.trim() || '教师未填写具体驳回意见，请结合审批时间轴与教师沟通。'
}
