import type { AuthUser } from '@/types/api'

/**
 * 本地会话存储（仅使用 uni.setStorageSync / uni.getStorageSync）。
 * 约束：
 *  - 只保存 accessToken、refreshToken、用户摘要（用于展示）；
 *  - 绝不保存密码、临时密码或任何密钥；
 *  - 不打印 Token / 密码到控制台；
 *  - Token 不放入 URL 查询参数。
 */
const ACCESS_TOKEN_KEY = 'fitinsight.accessToken'
const REFRESH_TOKEN_KEY = 'fitinsight.refreshToken'
const USER_KEY = 'fitinsight.user'

function readString(key: string): string {
  try {
    const value: unknown = uni.getStorageSync(key)
    return typeof value === 'string' ? value : ''
  } catch {
    return ''
  }
}

export function getAccessToken(): string {
  return readString(ACCESS_TOKEN_KEY)
}

export function getRefreshToken(): string {
  return readString(REFRESH_TOKEN_KEY)
}

export function getStoredUser(): AuthUser | null {
  try {
    const raw: unknown = uni.getStorageSync(USER_KEY)
    if (!raw) return null
    const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (parsed && typeof parsed === 'object') {
      const user = parsed as Partial<AuthUser>
      if (typeof user.id === 'number' && typeof user.login === 'string' && typeof user.displayName === 'string') {
        return {
          id: user.id,
          login: user.login,
          displayName: user.displayName,
          role: typeof user.role === 'string' ? user.role : 'STUDENT',
          principalType: typeof user.principalType === 'string' ? user.principalType : 'CAMPUS_STUDENT',
          mustChangePassword: Boolean(user.mustChangePassword),
        }
      }
    }
    return null
  } catch {
    return null
  }
}

export function saveSession(payload: { accessToken: string; refreshToken: string; user: AuthUser }): void {
  try {
    uni.setStorageSync(ACCESS_TOKEN_KEY, payload.accessToken)
    uni.setStorageSync(REFRESH_TOKEN_KEY, payload.refreshToken)
    uni.setStorageSync(USER_KEY, JSON.stringify(payload.user))
  } catch {
    // 本地存储不可用时静默失败；页面会通过接口 401 回到登录页
  }
}

export function saveUser(user: AuthUser): void {
  try {
    uni.setStorageSync(USER_KEY, JSON.stringify(user))
  } catch {
    // 忽略本地存储异常
  }
}

export function clearAuthStorage(): void {
  try {
    uni.removeStorageSync(ACCESS_TOKEN_KEY)
    uni.removeStorageSync(REFRESH_TOKEN_KEY)
    uni.removeStorageSync(USER_KEY)
  } catch {
    // 忽略本地存储异常
  }
}
