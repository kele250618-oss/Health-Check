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
}): Promise<NotificationPage> {
  const query: Record<string, string | number | boolean> = {
    page: params.page,
    size: params.size,
  }
  if (params.type) query.type = params.type
  if (params.unreadOnly) query.unreadOnly = true
  const { data } = await http.get<NotificationPage>('/notifications', { params: query })
  return data
}

export async function getUnreadCount(): Promise<UnreadCount> {
  const { data } = await http.get<UnreadCount>('/notifications/unread-count')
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

/** 删除本人通知（后端软删除，不再出现在通知中心/未读计数中）。 */
export async function deleteNotification(id: number): Promise<void> {
  await http.delete(`/notifications/${id}`)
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
}
