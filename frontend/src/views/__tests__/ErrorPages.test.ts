import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ForbiddenView from '@/views/ForbiddenView.vue'
import NotFoundView from '@/views/NotFoundView.vue'
import { useAuthStore } from '@/stores/auth'
import type { CurrentUser } from '@/api/types'

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  back: vi.fn(),
  fromPath: '',
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({
    replace: mocks.replace,
    push: mocks.push,
    back: mocks.back,
    currentRoute: {
      value: {
        query: mocks.fromPath ? { from: mocks.fromPath } : {},
      },
    },
  }),
}))

const student: CurrentUser = { id: 4, login: 'student_a', displayName: '学生甲', role: 'STUDENT' }
const general: CurrentUser = { id: 5, login: 'general_a', displayName: '普通用户甲', role: 'GENERAL_USER' }

function mountPage(component: typeof ForbiddenView | typeof NotFoundView, user: CurrentUser | null) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  auth.initialized = true
  auth.user = user
  return mount(component, { global: { plugins: [pinia, ElementPlus] } })
}

describe('403/404 错误页可执行恢复路径', () => {
  beforeEach(() => {
    mocks.replace.mockReset().mockResolvedValue(undefined)
    mocks.push.mockReset().mockResolvedValue(undefined)
    mocks.back.mockReset()
    mocks.fromPath = ''
  })

  it('403 未登录：主按钮前往登录，不展示切换账号与内部角色代码', async () => {
    const wrapper = mountPage(ForbiddenView, null)
    expect(wrapper.text()).toContain('前往登录')
    expect(wrapper.text()).toContain('登录后可回到你的角色工作台')
    expect(wrapper.findAll('button').some((button) => button.text().includes('切换账号'))).toBe(false)

    const primary = wrapper.findAll('button').find((button) => button.text().includes('前往登录'))
    await primary!.trigger('click')
    expect(mocks.replace).toHaveBeenCalledWith('/login')
    wrapper.unmount()
  })

  it('403 已登录：说明角色差异、隐藏来源 query 参数，并可返回工作台或切换账号', async () => {
    mocks.fromPath = '/teacher/batches/1?token=secret#top'
    const wrapper = mountPage(ForbiddenView, student)
    const text = wrapper.text()
    expect(text).toContain('当前账号角色为「学生」')
    expect(text).toContain('/teacher/batches/1')
    expect(text).not.toContain('token=secret')
    expect(text).toContain('返回我的工作台')
    expect(text).toContain('切换账号')
    expect(text).toContain('页头使用全局功能搜索')

    const home = wrapper.findAll('button').find((button) => button.text().includes('返回我的工作台'))
    await home!.trigger('click')
    expect(mocks.replace).toHaveBeenCalledWith('/student')

    const auth = useAuthStore()
    const logoutSpy = vi.spyOn(auth, 'logout').mockImplementation(async () => {
      auth.user = null
    })
    const switchButton = wrapper.findAll('button').find((button) => button.text().includes('切换账号'))
    await switchButton!.trigger('click')
    await flushPromises()
    expect(logoutSpy).toHaveBeenCalledTimes(1)
    expect(mocks.replace).toHaveBeenLastCalledWith('/login')
    wrapper.unmount()
  })

  it('404 未登录：提供登录、注册账号与返回上一页', async () => {
    const wrapper = mountPage(NotFoundView, null)
    expect(wrapper.text()).toContain('前往登录')
    expect(wrapper.text()).toContain('注册账号')
    const register = wrapper.findAll('button').find((button) => button.text().includes('注册账号'))
    await register!.trigger('click')
    expect(mocks.push).toHaveBeenCalledWith('/register')
    wrapper.unmount()
  })

  it('404 已登录：返回角色工作台并可切换账号', async () => {
    const wrapper = mountPage(NotFoundView, general)
    expect(wrapper.text()).toContain('返回我的工作台')
    const home = wrapper.findAll('button').find((button) => button.text().includes('返回我的工作台'))
    await home!.trigger('click')
    expect(mocks.replace).toHaveBeenCalledWith('/general')
    expect(wrapper.findAll('button').some((button) => button.text().includes('切换账号'))).toBe(true)
    wrapper.unmount()
  })
})