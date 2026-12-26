import { http } from './http'
import type { CurrentUser, DashboardResponse, DemoAccount } from './types'

export async function loginApi(login: string, password: string): Promise<CurrentUser> {
  const { data } = await http.post<CurrentUser>('/sessions', { login, password })
  return data
}

export async function logoutApi(): Promise<void> {
  await http.delete('/sessions/current')
}

export async function fetchMe(): Promise<CurrentUser> {
  const { data } = await http.get<CurrentUser>('/me')
  return data
}

export async function fetchDemoAccounts(): Promise<DemoAccount[]> {
  const { data } = await http.get<DemoAccount[]>('/auth/demo-accounts')
  return data
}

export async function fetchDashboard(): Promise<DashboardResponse> {
  const { data } = await http.get<DashboardResponse>('/dashboard')
  return data
}
