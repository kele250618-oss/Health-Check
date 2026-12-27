import type { AxiosRequestConfig } from 'axios'
import { http } from './http'
import type { CurrentUser, DashboardResponse, DemoAccount } from './types'

export interface UpdateMyProfilePayload {
  displayName: string
}

export interface ChangeMyPasswordPayload {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}

export async function loginApi(login: string, password: string): Promise<CurrentUser> {
  const { data } = await http.post<CurrentUser>('/sessions', { login, password })
  return data
}

export async function logoutApi(): Promise<void> {
  await http.delete('/sessions/current')
}

export async function fetchMe(options?: { sessionProbe: true }): Promise<CurrentUser> {
  // 焦点校验由调用方核对请求所属的会话后处理 401。
  const config: AxiosRequestConfig & { sessionProbe?: boolean } = { ...options }
  const { data } = await http.get<CurrentUser>('/me', config)
  return data
}

export async function updateMyProfile(payload: UpdateMyProfilePayload): Promise<CurrentUser> {
  const { data } = await http.patch<CurrentUser>('/me/profile', payload)
  return data
}

export async function changeMyPassword(payload: ChangeMyPasswordPayload): Promise<void> {
  await http.put<void>('/me/password', payload)
}

export async function fetchDemoAccounts(): Promise<DemoAccount[]> {
  const { data } = await http.get<DemoAccount[]>('/auth/demo-accounts')
  return data
}

export async function fetchDashboard(): Promise<DashboardResponse> {
  const { data } = await http.get<DashboardResponse>('/dashboard')
  return data
}
