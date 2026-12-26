import { defineStore } from 'pinia'
import { fetchMe, loginApi, logoutApi } from '@/api/auth'
import { clearCsrfToken, refreshCsrfToken } from '@/api/http'
import type { CurrentUser, Role } from '@/api/types'

export function homePathForRole(role?: Role | null): string {
  switch (role) {
    case 'STUDENT':
      return '/student'
    case 'TEACHER':
      return '/teacher'
    case 'ADMIN':
      return '/admin'
    default:
      return '/login'
  }
}

interface AuthState {
  user: CurrentUser | null
  initialized: boolean
}

export const useAuthStore = defineStore('auth', {
  state: (): AuthState => ({
    user: null,
    initialized: false,
  }),
  getters: {
    isAuthenticated: (state) => state.user !== null,
    role: (state): Role | null => state.user?.role ?? null,
    homePath: (state): string => homePathForRole(state.user?.role),
  },
  actions: {
    async bootstrap(force = false) {
      if (this.initialized && !force) return
      try {
        await refreshCsrfToken(true)
        this.user = await fetchMe()
      } catch {
        this.user = null
      } finally {
        this.initialized = true
      }
    },
    async login(login: string, password: string): Promise<CurrentUser> {
      const user = await loginApi(login, password)
      this.user = user
      this.initialized = true
      // 登录后后端轮换了会话编号与 CSRF 令牌，立即刷新本地令牌
      await refreshCsrfToken(true)
      return user
    },
    async logout() {
      try {
        await logoutApi()
      } finally {
        this.user = null
        clearCsrfToken()
        try {
          await refreshCsrfToken(true)
        } catch {
          // 退出后的令牌刷新失败不阻塞本地登出，下一次写请求会再次尝试获取
        }
      }
    },
    clearSession() {
      this.user = null
      clearCsrfToken()
    },
  },
})
