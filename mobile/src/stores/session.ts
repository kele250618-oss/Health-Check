import { defineStore } from 'pinia'
import type { AuthUser, LoginResponse, MeView } from '@/types/api'
import {
  clearAuthStorage,
  getAccessToken,
  getRefreshToken,
  getStoredUser,
  saveSession,
  saveUser,
} from '@/utils/token'

interface SessionState {
  user: AuthUser | null
  accessToken: string
  refreshToken: string
  /** 来自 GET /me 的功能开关；尚未加载时为 null */
  growthEnabled: boolean | null
}

type AuthPayload = Pick<LoginResponse, 'accessToken' | 'refreshToken' | 'user'>

/**
 * 会话状态：与本地存储保持同步。
 * - 登录/刷新成功：保存 accessToken、refreshToken 与用户摘要；
 * - 不保存密码；不清除设备标识（deviceId 仅用于设备维度撤销）；
 * - Token 失效、退出、改密成功后清理本地会话。
 */
export const useSessionStore = defineStore('session', {
  state: (): SessionState => {
    const user = getStoredUser()
    return {
      user,
      accessToken: getAccessToken(),
      refreshToken: getRefreshToken(),
      growthEnabled: null,
    }
  },
  getters: {
    isAuthenticated: (state): boolean => Boolean(state.accessToken && state.refreshToken),
    mustChangePassword: (state): boolean => Boolean(state.user?.mustChangePassword),
    displayName: (state): string => state.user?.displayName || state.user?.login || '同学',
    loginName: (state): string => state.user?.login || '',
  },
  actions: {
    applyAuth(payload: AuthPayload) {
      saveSession({ accessToken: payload.accessToken, refreshToken: payload.refreshToken, user: payload.user })
      this.user = payload.user
      this.accessToken = payload.accessToken
      this.refreshToken = payload.refreshToken
    },
    applyMe(me: MeView) {
      const user: AuthUser = {
        id: me.id,
        login: me.login,
        displayName: me.displayName,
        role: me.role,
        principalType: me.principalType,
        mustChangePassword: me.mustChangePassword,
      }
      saveUser(user)
      this.user = user
      this.growthEnabled = me.growthEnabled
    },
    markMustChangePassword(required: boolean) {
      if (!this.user) return
      this.user = { ...this.user, mustChangePassword: required }
      saveUser(this.user)
    },
    setGrowthEnabled(enabled: boolean) {
      this.growthEnabled = enabled
    },
    clearSession() {
      clearAuthStorage()
      this.user = null
      this.accessToken = ''
      this.refreshToken = ''
      this.growthEnabled = null
    },
  },
})
