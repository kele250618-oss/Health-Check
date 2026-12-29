import type { ChangePasswordRequest, LoginResponse, MeView } from '@/types/api'
import { detectClientType, getDeviceId } from '@/utils/device'
import { request } from '@/utils/request'

/**
 * 校内学生登录：仅账号 + 密码，无注册入口。
 * 不携带 Bearer、不触发刷新循环（auth: false, skipRefresh: true）。
 */
export function loginStudent(login: string, password: string): Promise<LoginResponse> {
  return request<LoginResponse>({
    path: '/auth/student/login',
    method: 'POST',
    data: {
      login,
      password,
      clientType: detectClientType(),
      deviceId: getDeviceId(),
    },
    auth: false,
    skipRefresh: true,
  })
}

/**
 * 退出登录：用 refreshToken 撤销当前设备会话（204 幂等）。
 * 不携带 Bearer、不触发刷新循环，避免 Token 失效时退出流程被 401 拦截。
 */
export function logoutSession(refreshToken: string): Promise<void> {
  return request<void>({
    path: '/auth/logout',
    method: 'POST',
    data: { refreshToken },
    auth: false,
    skipRefresh: true,
  })
}

/** 当前登录主体（强制改密期间仍可访问） */
export function getMe(): Promise<MeView> {
  return request<MeView>({ path: '/me' })
}

/** 修改密码（强制改密与“我的-修改密码”共用）；成功返回 204 */
export function changeMyPassword(payload: ChangePasswordRequest): Promise<void> {
  return request<void>({
    path: '/me/password',
    method: 'PUT',
    data: { ...payload },
  })
}
