import type { AxiosRequestConfig } from 'axios'
import { http } from './http'
import type {
  ActionMessageResponse,
  CurrentUser,
  DashboardResponse,
  DemoAccount,
  PasswordResetConfirmPayload,
  PasswordResetRequestPayload,
  PublicAuthConfig,
  RegisterPayload,
  RegisterResponse,
} from './types'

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

export async function fetchPublicAuthConfig(): Promise<PublicAuthConfig> {
  const { data } = await http.get<PublicAuthConfig>('/auth/public-config')
  return data
}

export async function registerAccount(payload: RegisterPayload): Promise<RegisterResponse> {
  const { data } = await http.post<RegisterResponse>('/auth/register', payload)
  return data
}

export async function requestPasswordReset(payload: PasswordResetRequestPayload): Promise<ActionMessageResponse> {
  const { data } = await http.post<ActionMessageResponse>('/auth/password-reset/request', payload)
  return data
}

export async function confirmPasswordReset(payload: PasswordResetConfirmPayload): Promise<ActionMessageResponse> {
  const { data } = await http.post<ActionMessageResponse>('/auth/password-reset/confirm', payload)
  return data
}
