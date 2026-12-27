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
