import { flushPromises, RouterLinkStub, shallowMount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, nextTick, reactive } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Role } from '@/api/types'
import AppLogo from '@/components/AppLogo.vue'
import { useTheme } from '@/composables/useTheme'
import AppLayout from '@/layouts/AppLayout.vue'
import { useAuthStore } from '@/stores/auth'

const mocks = vi.hoisted(() => ({
  getUnreadCount: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
}))

const route = reactive({
  fullPath: '/admin/users',
  path: '/admin/users',
  meta: { title: '账号管理', eyebrow: '管理端' } as Record<string, string>,
})

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ replace: mocks.replace, push: mocks.push }),
}))

vi.mock('@/api/notification', () => ({
  getUnreadCount: mocks.getUnreadCount,
  listNotifications: vi.fn(),
  queryNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markNotificationUnread: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  NOTIFICATION_TYPE_LABELS: {},
}))

const ElTooltipStub = defineComponent({
  name: 'ElTooltip',
  props: {
    content: { type: String, default: '' },
    disabled: { type: Boolean, default: false },
  },
  template:
    '<div class="el-tooltip-stub" :data-content="content" :data-disabled="String(disabled)"><slot /></div>',
})

const wrappers: VueWrapper[] = []
const { setMode: setThemeMode } = useTheme()

function mountLayout(role: Role) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  auth.user = { id: 1, login: 'demo', displayName: '演示用户', role }
  auth.initialized = true
  const wrapper = shallowMount(AppLayout, {
    global: {
      plugins: [pinia],
      stubs: {
        RouterView: true,
        RouterLink: RouterLinkStub,
        'el-icon': true,
        'el-tooltip': ElTooltipStub,
      },
    },
  })
  wrappers.push(wrapper)
  return wrapper
}

function setRoute(path: string, title: string, eyebrow: string) {
  route.path = path
  route.fullPath = path
  route.meta = { title, eyebrow }
}

function groupHeaders(wrapper: VueWrapper) {
  return wrapper.findAll('.menu-group__header')
}

function expandedStates(wrapper: VueWrapper) {
  return groupHeaders(wrapper).map((header) => header.attributes('aria-expanded'))
}

function groupItems(wrapper: VueWrapper, key: string) {
  return wrapper.find(`#sidebar-group-${key}`).findAll('.menu-item')
}

function activeLabels(wrapper: VueWrapper) {
  return wrapper.findAll('.menu-item--active').map((item) => item.text().trim())
}

function topLevelLabels(wrapper: VueWrapper) {
  return wrapper.findAll('.menu-item--top').map((item) => item.text().trim())
}

async function expandAllGroups(wrapper: VueWrapper) {
  for (const header of groupHeaders(wrapper)) {
    if (header.attributes('aria-expanded') === 'false') {
      await header.trigger('click')
    }
  }
}

describe('AppLayout 侧边栏分组折叠', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    setThemeMode('system')
    vi.useFakeTimers()
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    })
    window.requestAnimationFrame = vi.fn(() => 1) as unknown as typeof window.requestAnimationFrame
    window.cancelAnimationFrame = vi.fn()
    mocks.getUnreadCount.mockReset().mockResolvedValue({ unreadCount: 0 })
    mocks.replace.mockReset().mockResolvedValue(undefined)
    mocks.push.mockReset().mockResolvedValue(undefined)
    setRoute('/admin/users', '账号管理', '管理端')
  })

  afterEach(() => {
    wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
    document.body.innerHTML = ''
    vi.useRealTimers()
    vi.restoreAllMocks()
    delete (document as unknown as { visibilityState?: DocumentVisibilityState }).visibilityState
  })

  it('管理端 15 个菜单项按业务域分组，首屏只展开当前路由所在分组', async () => {
    const wrapper = mountLayout('ADMIN')
    await flushPromises()

    const headers = groupHeaders(wrapper)
    expect(headers).toHaveLength(4)
    expect(headers.map((header) => header.text().trim())).toEqual([
      '基础与权限',
      '系统运维',
      '训练与营养',
      '教学视角',
    ])
    expect(expandedStates(wrapper)).toEqual(['true', 'false', 'false', 'false'])
    expect(headers[0].attributes('aria-controls')).toBe('sidebar-group-admin-access')
    expect(groupItems(wrapper, 'admin-access')).toHaveLength(4)
    expect(groupItems(wrapper, 'admin-ops')).toHaveLength(0)
    expect(topLevelLabels(wrapper)).toEqual(['系统治理台', '统计分析与可视化', '免测与批次总览'])
    expect(wrapper.findAll('.sidebar__divider').length).toBe(2)
    expect(activeLabels(wrapper)).toEqual(['账号管理'])
    expect(window.localStorage.getItem('hc.sidebar.groups.ADMIN')).toBeNull()

    await expandAllGroups(wrapper)
    const labels = wrapper.findAll('.menu-item__label').map((label) => label.text().trim())
    expect(labels).toHaveLength(15)
    expect(new Set(labels).size).toBe(15)
    expect(wrapper.findAll('.menu-item__badge').map((badge) => badge.text())).toEqual(['业务'])
  })

  it('点击分组标题可收起/展开，允许同时展开多组并持久化到角色对应的 localStorage', async () => {
    const wrapper = mountLayout('ADMIN')
    await flushPromises()
    const headers = groupHeaders(wrapper)

    await headers[0].trigger('click')
    expect(expandedStates(wrapper)).toEqual(['false', 'false', 'false', 'false'])
    expect(groupItems(wrapper, 'admin-access')).toHaveLength(0)
    expect(wrapper.find('.menu-group__header--active').text()).toContain('基础与权限')
    expect(wrapper.find('.menu-group__active').exists()).toBe(true)
    const collapsedState = JSON.parse(
      window.localStorage.getItem('hc.sidebar.groups.ADMIN') ?? '{}',
    ) as Record<string, boolean>
    expect(collapsedState['admin-access']).toBe(false)

    await headers[1].trigger('click')
    await headers[0].trigger('click')
    expect(expandedStates(wrapper)).toEqual(['true', 'true', 'false', 'false'])
    expect(wrapper.find('.menu-group__active').exists()).toBe(false)
    expect(groupItems(wrapper, 'admin-access')).toHaveLength(4)
    expect(groupItems(wrapper, 'admin-ops')).toHaveLength(3)
    const expandedState = JSON.parse(
      window.localStorage.getItem('hc.sidebar.groups.ADMIN') ?? '{}',
    ) as Record<string, boolean>
    expect(expandedState['admin-access']).toBe(true)
    expect(expandedState['admin-ops']).toBe(true)

    const refreshedHeaders = groupHeaders(wrapper)
    await refreshedHeaders[2].trigger('keydown', { key: 'Enter' })
    expect(expandedStates(wrapper)[2]).toBe('true')
    await refreshedHeaders[3].trigger('keydown', { key: ' ' })
    expect(expandedStates(wrapper)[3]).toBe('true')
  })

  it('收起分组后子项仍可通过标题点击显示', async () => {
    const wrapper = mountLayout('ADMIN')
    await flushPromises()
    const headers = groupHeaders(wrapper)
    expect(groupItems(wrapper, 'admin-access')).toHaveLength(4)
    expect(wrapper.find('#sidebar-group-admin-access').text()).toContain('账号管理')

    await headers[0].trigger('click')
    expect(expandedStates(wrapper)[0]).toBe('false')
    expect(groupItems(wrapper, 'admin-access')).toHaveLength(0)

    await headers[0].trigger('click')
    expect(expandedStates(wrapper)[0]).toBe('true')
    expect(groupItems(wrapper, 'admin-access')).toHaveLength(4)
    expect(wrapper.find('#sidebar-group-admin-access').text()).toContain('账号管理')
  })

  it('路由变化后自动展开目标分组并正确高亮；手动收起当前分组不会被立即强制展开', async () => {
    const wrapper = mountLayout('ADMIN')
    await flushPromises()

    setRoute('/admin/audit', '审计日志', '管理端')
    await nextTick()
    expect(expandedStates(wrapper)[1]).toBe('true')
    expect(activeLabels(wrapper)).toEqual(['审计日志'])

    const auditHeader = groupHeaders(wrapper)[1]
    await auditHeader.trigger('click')
    expect(expandedStates(wrapper)[1]).toBe('false')
    expect(wrapper.find('.menu-group__header--active').text()).toContain('系统运维')

    setRoute('/admin/growth/templates', '训练模板录入', '管理端')
    await nextTick()
    expect(expandedStates(wrapper)[2]).toBe('true')
    expect(activeLabels(wrapper)).toEqual(['训练模板录入'])
  })

  it('桌面端整体折叠时不渲染分组标题，所有菜单项以图标加 tooltip 平铺', async () => {
    window.localStorage.setItem('hc.sidebar.collapsed', '1')
    const wrapper = mountLayout('ADMIN')
    await flushPromises()

    expect(wrapper.find('.menu-group').exists()).toBe(false)
    expect(wrapper.find('.menu-group__header').exists()).toBe(false)
    expect(wrapper.findAll('.menu-item')).toHaveLength(15)
    const tooltips = wrapper.findAll('.el-tooltip-stub')
    expect(tooltips).toHaveLength(15)
    expect(tooltips.every((tooltip) => tooltip.attributes('data-disabled') === 'false')).toBe(true)
    expect(tooltips.map((tooltip) => tooltip.attributes('data-content'))).toContain('账号管理')
    expect(wrapper.findAll('.menu-item__badge').map((badge) => badge.text())).toEqual(['业务'])
  })

  it('学生端与教师端分组正常，顶层入口与分组不重不漏', async () => {
    setRoute('/student/growth', '综合提升工作台', '学生端')
    const studentWrapper = mountLayout('STUDENT')
    await flushPromises()
    expect(groupHeaders(studentWrapper).map((header) => header.text().trim())).toEqual([
      '综合提升',
      '健康指导',
    ])
    expect(expandedStates(studentWrapper)).toEqual(['true', 'false'])
    expect(topLevelLabels(studentWrapper)).toEqual([
      '我的体质档案',
      '历史成绩与对比',
      '体测报告分层解读',
      '授权设置',
    ])
    expect(activeLabels(studentWrapper)).toEqual(['综合提升工作台'])
    await expandAllGroups(studentWrapper)
    const studentLabels = studentWrapper
      .findAll('.menu-item__label')
      .map((label) => label.text().trim())
    expect(studentLabels).toHaveLength(12)
    expect(new Set(studentLabels).size).toBe(12)
    expect(studentLabels).toContain('授权设置')
    expect(studentWrapper.findAll('.sidebar__divider').length).toBe(3)
    studentWrapper.unmount()
    wrappers.splice(wrappers.indexOf(studentWrapper), 1)

    setRoute('/teacher', '学生成绩登记', '教师端')
    const teacherWrapper = mountLayout('TEACHER')
    await flushPromises()
    expect(groupHeaders(teacherWrapper).map((header) => header.text().trim())).toEqual([
      '教学与成长',
      '训练治理',
    ])
    expect(expandedStates(teacherWrapper)).toEqual(['false', 'false'])
    expect(topLevelLabels(teacherWrapper)).toEqual(['学生成绩登记'])
    expect(activeLabels(teacherWrapper)).toEqual(['学生成绩登记'])

    setRoute('/teacher/growth/adjustments', '计划调整审核', '教师端')
    await nextTick()
    expect(expandedStates(teacherWrapper)).toEqual(['true', 'false'])
    expect(activeLabels(teacherWrapper)).toEqual(['计划调整审核'])

    await expandAllGroups(teacherWrapper)
    const teacherLabels = teacherWrapper
      .findAll('.menu-item__label')
      .map((label) => label.text().trim())
    expect(teacherLabels).toHaveLength(6)
    expect(new Set(teacherLabels).size).toBe(6)
  })

  it('顶栏主题按钮在通知铃铛左侧，可在浅色/深色间即时切换并持久化选择', async () => {
    const wrapper = mountLayout('ADMIN')
    await flushPromises()
    const button = wrapper.find('.topbar__theme')
    expect(button.exists()).toBe(true)
    expect(button.attributes('aria-label')).toBe('切换到深色模式')
    expect(button.attributes('title')).toBe('切换到深色模式')
    expect(
      wrapper.findAll('.topbar__theme, .topbar__bell').map((item) => item.classes()[0]),
    ).toEqual(['topbar__theme', 'topbar__bell'])
    expect(wrapper.findComponent(AppLogo).props('light')).toBe(false)

    await button.trigger('click')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(window.localStorage.getItem('hc.theme')).toBe('dark')
    expect(button.attributes('aria-label')).toBe('切换到浅色模式')
    expect(wrapper.findComponent(AppLogo).props('light')).toBe(true)

    await button.trigger('click')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(window.localStorage.getItem('hc.theme')).toBe('light')
    expect(button.attributes('aria-label')).toBe('切换到深色模式')
    expect(wrapper.findComponent(AppLogo).props('light')).toBe(false)
  })

  it('按角色读取已持久化的分组展开状态', async () => {
    setRoute('/admin', '系统治理台', '管理端')
    window.localStorage.setItem(
      'hc.sidebar.groups.ADMIN',
      JSON.stringify({ 'admin-ops': true, 'admin-training': true }),
    )
    const wrapper = mountLayout('ADMIN')
    await flushPromises()
    expect(expandedStates(wrapper)).toEqual(['false', 'true', 'true', 'false'])
  })

  it('直接进入分组子路由时首屏自动展开所在分组，且不把默认状态写死', async () => {
    setRoute('/teacher/growth/adjustments', '计划调整审核', '教师端')
    const wrapper = mountLayout('TEACHER')
    await flushPromises()
    expect(expandedStates(wrapper)).toEqual(['true', 'false'])
    expect(activeLabels(wrapper)).toEqual(['计划调整审核'])
    expect(window.localStorage.getItem('hc.sidebar.groups.TEACHER')).toBeNull()
  })
})
