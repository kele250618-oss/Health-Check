import { http } from './http'

/** 站内通知（EXAM-04 站内部分）：仅站内渠道，外部短信/微信/邮件未配置不启用。 */
export interface NotificationItem {
  id: number
  type: 'REPORT_PUBLISHED' | 'EXEMPTION_REVIEWED' | 'MAKEUP_CREATED' | 'SYSTEM' | string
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

export async function getUnreadCount(): Promise<UnreadCount> {
  const { data } = await http.get<UnreadCount>('/notifications/unread-count')
  return data
}

export async function markNotificationRead(id: number): Promise<NotificationItem> {
  const { data } = await http.post<NotificationItem>(`/notifications/${id}/read`)
  return data
}

export async function markAllNotificationsRead(): Promise<MarkAllReadResult> {
  const { data } = await http.post<MarkAllReadResult>('/notifications/read-all')
  return data
}

/** 通知类型中文名（未知类型回退原码展示）。 */
export const NOTIFICATION_TYPE_LABELS: Record<string, string> = {
  REPORT_PUBLISHED: '成绩发布',
  EXEMPTION_REVIEWED: '免测审核',
  MAKEUP_CREATED: '补测安排',
  SYSTEM: '系统通知',
}
