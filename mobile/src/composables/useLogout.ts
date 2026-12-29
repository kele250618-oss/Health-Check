import { ref } from 'vue'
import { logoutSession } from '@/api/auth'
import { useSessionStore } from '@/stores/session'
import { getRefreshToken } from '@/utils/token'

/**
 * 退出登录：二次确认 → 调 /auth/logout 撤销当前设备 Refresh Token → 无论撤销请求是否成功都清理本地会话并回登录页。
 * 后端 logout 为幂等 204；网络失败时仍清理本地，并如实提示“服务端撤销未确认”。
 */
export function useLogout() {
  const session = useSessionStore()
  const loggingOut = ref(false)

  function confirmLogout(): void {
    if (loggingOut.value) return
    uni.showModal({
      title: '退出登录',
      content: '退出后需要重新输入账号密码登录，是否继续？',
      confirmText: '退出登录',
      cancelText: '取消',
      success: (result) => {
        if (!result.confirm) return
        void doLogout()
      },
      fail: () => {
        // 弹窗失败时不执行退出，避免误操作
      },
    })
  }

  async function doLogout(): Promise<void> {
    if (loggingOut.value) return
    loggingOut.value = true
    const refreshToken = getRefreshToken()
    let revoked = true
    try {
      if (refreshToken) {
        await logoutSession(refreshToken)
      }
    } catch {
      revoked = false
    } finally {
      session.clearSession()
      loggingOut.value = false
      uni.reLaunch({ url: '/pages/login/index' })
      setTimeout(() => {
        uni.showToast({
          title: revoked ? '已退出登录' : '已退出登录，服务端撤销未确认',
          icon: 'none',
          duration: 2200,
        })
      }, 250)
    }
  }

  return { loggingOut, confirmLogout }
}
