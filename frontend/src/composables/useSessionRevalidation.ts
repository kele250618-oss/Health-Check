import { onBeforeUnmount, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { fetchMe } from '@/api/auth'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'

export const SESSION_SWITCHED_MESSAGE = '账号已在其他标签页切换，请重新登录或刷新'
export const SESSION_REVALIDATION_THROTTLE_MS = 2000

export interface SessionRevalidationOptions {
  throttleMs?: number
}

/**
 * 多标签页会话校验：浏览器页面重新可见/获得焦点时，用 /me 对照服务端会话与本地 auth。
 * - 同账号同角色：静默刷新本地用户信息；
 * - 账号/角色变化或会话失效：提示并回到登录页；
 * - 网络异常不清理登录态；
 * - focus 与 visibilitychange 可能同时触发，通过 checking + 时间戳节流避免重复请求。
 */
export function useSessionRevalidation(options: SessionRevalidationOptions = {}) {
  const auth = useAuthStore()
  const router = useRouter()
  const throttleMs = options.throttleMs ?? SESSION_REVALIDATION_THROTTLE_MS
  let lastCheckedAt = Number.NEGATIVE_INFINITY
  let checking = false
  let disposed = false

  async function invalidateSession() {
    auth.clearSession()
    ElMessage.warning(SESSION_SWITCHED_MESSAGE)
    try {
      await router.replace({ name: 'login' })
    } catch {
      // 导航被取消/失败时本地登录态已完成清理，不阻塞后续操作
    }
  }

  async function revalidateSession() {
    if (disposed || checking || !auth.isAuthenticated) return
    const session = auth.user
    const now = Date.now()
    if (now - lastCheckedAt < throttleMs) return
    lastCheckedAt = now
    checking = true
    try {
      const serverUser = await fetchMe({ sessionProbe: true })
      if (disposed || !auth.user || auth.user !== session) return
      if (serverUser.id !== auth.user.id || serverUser.role !== auth.user.role) {
        await invalidateSession()
        return
      }
      // 同账号同角色：静默同步服务端最新资料，不打断当前操作
      auth.user = serverUser
    } catch (error) {
      if (disposed || auth.user !== session) return
      if (error instanceof ApiError && error.status === 401) {
        await invalidateSession()
      }
      // 网络/超时等异常不清理登录态，等待下一次校验
    } finally {
      checking = false
    }
  }

  function handleFocus() {
    if (document.visibilityState === 'visible') void revalidateSession()
  }

  function handleVisibilityChange() {
    if (document.visibilityState === 'visible') void revalidateSession()
  }

  onMounted(() => {
    window.addEventListener('focus', handleFocus)
    document.addEventListener('visibilitychange', handleVisibilityChange)
  })

  onBeforeUnmount(() => {
    disposed = true
    window.removeEventListener('focus', handleFocus)
    document.removeEventListener('visibilitychange', handleVisibilityChange)
  })

  return { revalidateSession }
}
