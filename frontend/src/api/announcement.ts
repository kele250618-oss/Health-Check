import { http } from './http'

export type AnnouncementStatus = 'DRAFT' | 'PUBLISHED' | 'REVOKED'

export interface AnnouncementItem {
  id: number
  title: string
  content: string
  link: string | null
  status: AnnouncementStatus | string
  createdBy: number
  recipientCount: number
  createdAt: string
  updatedAt: string
  publishedAt: string | null
  revokedAt: string | null
}

export interface AnnouncementPayload {
  title: string
  content: string
  link: string | null
}

export async function listAnnouncements(): Promise<AnnouncementItem[]> {
  const { data } = await http.get<AnnouncementItem[]>('/admin/announcements')
  return data
}

export async function createAnnouncement(payload: AnnouncementPayload): Promise<AnnouncementItem> {
  const { data } = await http.post<AnnouncementItem>('/admin/announcements', payload)
  return data
}

export async function updateAnnouncement(id: number, payload: AnnouncementPayload): Promise<AnnouncementItem> {
  const { data } = await http.put<AnnouncementItem>(`/admin/announcements/${id}`, payload)
  return data
}

export async function publishAnnouncement(id: number): Promise<AnnouncementItem> {
  const { data } = await http.post<AnnouncementItem>(`/admin/announcements/${id}/publish`)
  return data
}

export async function revokeAnnouncement(id: number): Promise<AnnouncementItem> {
  const { data } = await http.post<AnnouncementItem>(`/admin/announcements/${id}/revoke`)
  return data
}

/** 仅草稿公告可删除。 */
export async function deleteAnnouncement(id: number): Promise<void> {
  await http.delete(`/admin/announcements/${id}`)
}

/** 恢复已撤回公告；只恢复公告级撤回的通知副本，用户本人归档的不恢复。 */
export async function restoreAnnouncement(id: number): Promise<AnnouncementItem> {
  const { data } = await http.post<AnnouncementItem>(`/admin/announcements/${id}/restore`)
  return data
}
