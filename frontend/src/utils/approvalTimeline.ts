export type ApprovalTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral'

/** 垂直审批时间轴的单步：谁 → 时间 → 动作 → 意见。 */
export interface ApprovalTimelineStep {
  title: string
  action?: string
  actor?: string
  time?: string
  comment?: string
  tone?: ApprovalTone
}
