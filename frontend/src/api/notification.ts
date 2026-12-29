import { http } from './http'

/** 站内通知（EXAM-04 站内部分）：仅站内渠道，外部短信/微信/邮件未配置不启用。 */
export interface NotificationItem {
  id: number
  type:
    | 'REPORT_PUBLISHED'
    | 'EXEMPTION_REVIEWED'
    | 'MAKEUP_CREATED'
    | 'SYSTEM'
    | 'EXEMPTION_SUBMITTED'
    | 'GROWTH_ADJUSTMENT_REQUESTED'
    | 'GROWTH_RESUME_REQUESTED'
    | 'SCORE_APPEAL_SUBMITTED'
    | 'SCORE_APPEAL_ACCEPTED'
    | 'SCORE_APPEAL_REJECTED'
    | 'SCORE_APPEAL_CORRECTED'
    | 'GROWTH_REVIEW_SUBMITTED'
    | 'PRESCRIPTION_APPROVED'
    | 'PRESCRIPTION_REJECTED'
    | 'PRESCRIPTION_REFERRAL'
    | string
  title: string
  content: string | null
  link: string | null
  read: boolean
  readAt: string | null
  createdAt: string
}

export interface NotificationPage {
  items: NotificationItem[]
  unreadCount: number
  total: number
  page?: number
  size?: number
}

export interface UnreadCount {
  unreadCount: number
}

export interface MarkAllReadResult {
  marked: number
}

/** 通知渠道；EMAIL/SMS/WECHAT 当前没有发送服务，开关仅作为用户偏好保存。 */
export interface NotificationChannels {
  IN_APP: boolean
  EMAIL: boolean
  SMS: boolean
  WECHAT: boolean
}

export interface NotificationPreferences {
  dndEnabled: boolean
  /** 每日免打扰开始时间（HH:mm）；与结束时间同时为空表示全天免打扰。 */
  dndStartTime: string | null
  /** 每日免打扰结束时间（HH:mm）；早于开始时间时按跨午夜时段处理。 */
  dndEndTime: string | null
  /** 服务端根据当前时间计算的免打扰生效状态，只读。 */
  dndActive: boolean
  optionalTypes: Record<string, boolean>
  mandatoryTypes: string[]
  channels: NotificationChannels
  availableChannels: string[]
  unavailableChannels: string[]
}

export interface NotificationPreferencesPayload {
  dndEnabled?: boolean | null
  dndStartTime?: string | null
  dndEndTime?: string | null
  optionalTypes?: Record<string, boolean> | null
  channels?: NotificationChannels | null
}

export async function listNotifications(limit = 50): Promise<NotificationPage> {
  const { data } = await http.get<NotificationPage>('/notifications', { params: { limit } })
  return data
}

/** 通知中心服务端分页与筛选；type 为空时不传该参数。 */
export async function queryNotifications(params: {
  page: number
  size: number
  type?: string | null
  unreadOnly?: boolean
  archivedOnly?: boolean
}): Promise<NotificationPage> {
  const query: Record<string, string | number | boolean> = {
    page: params.page,
    size: params.size,
  }
  if (params.type) query.type = params.type
  if (params.unreadOnly) query.unreadOnly = true
  if (params.archivedOnly) query.archivedOnly = true
  const { data } = await http.get<NotificationPage>('/notifications', { params: query })
  return data
}

export async function getUnreadCount(): Promise<UnreadCount> {
  const { data } = await http.get<UnreadCount>('/notifications/unread-count')
  return data
}

export async function getNotificationPreferences(): Promise<NotificationPreferences> {
  const { data } = await http.get<NotificationPreferences>('/notifications/preferences')
  return data
}

export async function updateNotificationPreferences(
  payload: NotificationPreferencesPayload,
): Promise<NotificationPreferences> {
  const { data } = await http.put<NotificationPreferences>('/notifications/preferences', payload)
  return data
}

export async function markNotificationRead(id: number): Promise<NotificationItem> {
  const { data } = await http.post<NotificationItem>(`/notifications/${id}/read`)
  return data
}

export async function markNotificationUnread(id: number): Promise<NotificationItem> {
  const { data } = await http.post<NotificationItem>(`/notifications/${id}/unread`)
  return data
}

export async function markAllNotificationsRead(): Promise<MarkAllReadResult> {
  const { data } = await http.post<MarkAllReadResult>('/notifications/read-all')
  return data
}

/** 删除本人通知（后端软删除并标记用户归档，不再出现在通知中心/未读计数中）。 */
export async function deleteNotification(id: number): Promise<void> {
  await http.delete(`/notifications/${id}`)
}

/** 恢复本人归档的通知；公告撤回产生的副本不能由用户恢复。 */
export async function restoreNotification(id: number): Promise<NotificationItem> {
  const { data } = await http.post<NotificationItem>(`/notifications/${id}/restore`)
  return data
}

/** 通知类型中文名（未知类型回退原码展示）。 */
export const NOTIFICATION_TYPE_LABELS: Record<string, string> = {
  REPORT_PUBLISHED: '成绩发布',
  EXEMPTION_REVIEWED: '免测审核',
  MAKEUP_CREATED: '补测安排',
  SYSTEM: '系统通知',
  EXEMPTION_SUBMITTED: '免测申请',
  GROWTH_ADJUSTMENT_REQUESTED: '计划调整',
  GROWTH_RESUME_REQUESTED: '计划恢复',
  SCORE_APPEAL_SUBMITTED: '成绩申诉',
  SCORE_APPEAL_ACCEPTED: '申诉受理',
  SCORE_APPEAL_REJECTED: '申诉驳回',
  SCORE_APPEAL_CORRECTED: '成绩更正',
  GROWTH_REVIEW_SUBMITTED: '周报待复核',
  PRESCRIPTION_APPROVED: '处方复核通过',
  PRESCRIPTION_REJECTED: '处方复核驳回',
  PRESCRIPTION_REFERRAL: '处方转诊建议',
}
