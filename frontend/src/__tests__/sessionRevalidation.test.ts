import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { ElMessage } from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { ApiError } from '@/api/http'
import type { CurrentUser } from '@/api/types'
import {
  SESSION_SWITCHED_MESSAGE,
  useSessionRevalidation,
} from '@/composables/useSessionRevalidation'
import { useAuthStore } from '@/stores/auth'

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  fetchMe: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ replace: mocks.replace }),
}))

vi.mock('@/api/auth', () => ({
  fetchMe: mocks.fetchMe,
  loginApi: vi.fn(),
  logoutApi: vi.fn(),
}))

const student: CurrentUser = { id: 4, login: 'student_a', displayName: '学生甲', role: 'STUDENT' }
const admin: CurrentUser = { id: 1, login: 'admin', displayName: '系统管理员', role: 'ADMIN' }

const wrappers: VueWrapper[] = []
let warningSpy: MockInstance<typeof ElMessage.warning>
let visibilityState: DocumentVisibilityState = 'visible'

function mountHarness(throttleMs = 25) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  auth.user = { ...student }
  auth.initialized = true

  const Harness = defineComponent({
    setup() {
      useSessionRevalidation({ throttleMs })
      return () => h('div', 'session-harness')
    },
  })
  const wrapper = mount(Harness, { global: { plugins: [pinia] } })
  wrappers.push(wrapper)
  return { wrapper, auth }
}

function focusWindow() {
  window.dispatchEvent(new Event('focus'))
}

function setVisibility(state: DocumentVisibilityState) {
  visibilityState = state
  document.dispatchEvent(new Event('visibilitychange'))
}

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

describe('多标签页会话校验 useSessionRevalidation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.fetchMe.mockReset()
    mocks.replace.mockReset().mockResolvedValue(undefined)
    warningSpy = vi.spyOn(ElMessage, 'warning').mockImplementation(
      () => ({ close: () => {} }) as never,
    )
    visibilityState = 'visible'
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibilityState,
    })
  })

  afterEach(() => {
    wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
    delete (document as unknown as { visibilityState?: DocumentVisibilityState }).visibilityState
  })

  it('焦点恢复触发 /me 校验；同账号静默同步；重复 focus/visibility 事件被节流', async () => {
    mocks.fetchMe.mockResolvedValue({ ...student, displayName: '学生甲（同步）' })
    const { auth } = mountHarness(25)

    focusWindow()
    await flushPromises()
    expect(mocks.fetchMe).toHaveBeenCalledTimes(1)
    expect(auth.user).toEqual({ ...student, displayName: '学生甲（同步）' })
    expect(warningSpy).not.toHaveBeenCalled()
    expect(mocks.replace).not.toHaveBeenCalled()

    // 同一轮 focus + visibilitychange 只发一次请求
    focusWindow()
    setVisibility('visible')
    await flushPromises()
    expect(mocks.fetchMe).toHaveBeenCalledTimes(1)

    // 节流窗口结束后，重新可见会再次校验
    await wait(40)
    setVisibility('visible')
    await flushPromises()
    expect(mocks.fetchMe).toHaveBeenCalledTimes(2)

    // 隐藏状态下的 visibilitychange 不校验
    await wait(40)
    setVisibility('hidden')
    await flushPromises()
    expect(mocks.fetchMe).toHaveBeenCalledTimes(2)

    await wait(40)
    setVisibility('visible')
    await flushPromises()
    expect(mocks.fetchMe).toHaveBeenCalledTimes(3)
  })

  it('两个标签页切换账号后，旧标签页获得焦点会提示并回到登录页', async () => {
    mocks.fetchMe.mockResolvedValue(admin)
    const { auth } = mountHarness()

    focusWindow()
    await flushPromises()
    await flushPromises()

    expect(warningSpy).toHaveBeenCalledWith(SESSION_SWITCHED_MESSAGE)
    expect(auth.user).toBeNull()
    expect(auth.isAuthenticated).toBe(false)
    expect(mocks.replace).toHaveBeenCalledWith({ name: 'login' })
  })

  it('焦点校验遇到 401 时清理本地登录态并提示重新登录', async () => {
    mocks.fetchMe.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', '请重新登录'))
    const { auth } = mountHarness()

    focusWindow()
    await flushPromises()
    await flushPromises()

    expect(warningSpy).toHaveBeenCalledWith(SESSION_SWITCHED_MESSAGE)
    expect(auth.user).toBeNull()
    expect(mocks.replace).toHaveBeenCalledWith({ name: 'login' })
  })

  it.each([200, 401])('忽略重新登录前发出的旧校验响应 %i', async (status) => {
    const { auth } = mountHarness()
    if (status === 401) mocks.fetchMe.mockRejectedValueOnce(new ApiError(401, 'UNAUTHORIZED', '已过期'))
    else mocks.fetchMe.mockResolvedValueOnce(student)
    focusWindow()
    expect(mocks.fetchMe).toHaveBeenCalledWith({ sessionProbe: true })
    auth.user = { ...admin }
    await flushPromises()
    expect(auth.user).toEqual(admin)
    expect(warningSpy).not.toHaveBeenCalled()
    expect(mocks.replace).not.toHaveBeenCalled()
  })

  it('网络异常不清理登录态、不提示、不跳转', async () => {
    mocks.fetchMe.mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', '无法连接服务器'))
    const { auth } = mountHarness()

    focusWindow()
    await flushPromises()

    expect(auth.user).toEqual(student)
    expect(warningSpy).not.toHaveBeenCalled()
    expect(mocks.replace).not.toHaveBeenCalled()
  })
})
