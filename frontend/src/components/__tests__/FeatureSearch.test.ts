import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import FeatureSearch from '@/components/FeatureSearch.vue'
import {
  buildFeatureSearchIndex,
  searchFeatureEntries,
  type FeatureSearchEntry,
  type FeatureSearchRouteRecord,
} from '@/config/featureSearch'
import type { Role } from '@/api/types'
import { useAuthStore } from '@/stores/auth'

const mocks = vi.hoisted(() => ({
  getRoutes: vi.fn(),
  push: vi.fn(),
  route: { fullPath: '/student' },
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ getRoutes: mocks.getRoutes, push: mocks.push }),
  useRoute: () => mocks.route,
}))

const testRoutes: FeatureSearchRouteRecord[] = [
  { path: '/login', meta: { public: true, title: '登录' } },
  { path: '/', meta: {} },
  { path: '/student', meta: { roles: ['STUDENT'], title: '我的体质档案', eyebrow: '学生端' } },
  { path: '/student/history', meta: { roles: ['STUDENT'], title: '历史成绩与对比', eyebrow: '学生端' } },
  { path: '/student/growth/meals', meta: { roles: ['STUDENT'], title: '饮食营养参考', eyebrow: '学生端 · 营养参考' } },
  { path: '/teacher', meta: { roles: ['TEACHER', 'ADMIN'], title: '学生体育测试成绩登记', eyebrow: '教师端' } },
  {
    path: '/teacher/batches/:id(\\d+)',
    meta: { roles: ['TEACHER', 'ADMIN'], title: '批次工作台', eyebrow: '教师端', hideInMenu: true },
  },
  {
    path: '/teacher/ext/prescriptions',
    meta: { roles: ['TEACHER', 'ADMIN'], title: '训练处方复核', eyebrow: '教师端 · 训练指南' },
  },
  { path: '/admin', meta: { roles: ['ADMIN'], title: '系统治理台', eyebrow: '管理端' } },
  { path: '/admin/users', meta: { roles: ['ADMIN'], title: '账号管理', eyebrow: '管理端' } },
  { path: '/admin/overview', meta: { roles: ['ADMIN'], title: '免测与批次总览', eyebrow: '运营总览（只读）' } },
  { path: '/admin/rules', meta: { roles: ['ADMIN'], title: '评分规则版本', eyebrow: '管理端' } },
  {
    path: '/admin/rules/:id(\\d+)',
    meta: { roles: ['ADMIN'], title: '规则版本详情', eyebrow: '管理端', hideInMenu: true },
  },
  {
    path: '/admin/ext/model-console',
    meta: { roles: ['ADMIN'], title: '模型接入与切换控制台', eyebrow: '管理端 · 模型治理' },
  },
  {
    path: '/notifications',
    meta: { roles: ['STUDENT', 'TEACHER', 'ADMIN'], title: '通知中心', eyebrow: '站内消息', hideInMenu: true },
  },
  {
    path: '/account',
    meta: { roles: ['STUDENT', 'TEACHER', 'ADMIN'], title: '个人中心', eyebrow: '账号', hideInMenu: true },
  },
  { path: '/forbidden', meta: { public: true, title: '权限不足' } },
  { path: '/:pathMatch(.*)*', meta: { public: true, title: '页面不存在' } },
]

function indexFor(role: Role) {
  return buildFeatureSearchIndex(testRoutes, role)
}

function pathsFor(role: Role) {
  return indexFor(role).map((entry) => entry.path)
}

function mountSearch(role: Role) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  auth.user = { id: 1, login: 'search_tester', displayName: '搜索测试', role }
  auth.initialized = true
  const wrapper = mount(FeatureSearch, {
    global: { plugins: [pinia, ElementPlus] },
    attachTo: document.body,
  })
  wrappers.push(wrapper)
  return wrapper
}

const wrappers: VueWrapper[] = []

function trigger(wrapper: VueWrapper) {
  return wrapper.find('.feature-search__trigger')
}

async function waitForInput(timeout = 3000) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    const input = document.querySelector<HTMLInputElement>('.feature-search__input')
    if (input) return input
    await flushPromises()
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error('搜索输入框未渲染')
}

async function waitForFocus(input: HTMLInputElement, timeout = 3000) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    if (document.activeElement === input) return
    await flushPromises()
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error('搜索输入框未自动聚焦')
}

async function openByTrigger(wrapper: VueWrapper) {
  await trigger(wrapper).trigger('click')
  return await waitForInput()
}

async function setQuery(input: HTMLInputElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await nextTick()
  await flushPromises()
}

function pressKey(target: EventTarget, key: string, init: KeyboardEventInit = {}) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
}

function results() {
  return Array.from(document.querySelectorAll<HTMLButtonElement>('.feature-search__result'))
}

function activeResult() {
  return document.querySelector<HTMLButtonElement>('.feature-search__result.is-active')
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getRoutes.mockReset().mockReturnValue(testRoutes)
  mocks.push.mockReset().mockResolvedValue(undefined)
})

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  document.body.innerHTML = ''
})

describe('FR-07 功能搜索索引与匹配', () => {
  it('学生索引只包含学生可访问的静态页面', () => {
    const paths = pathsFor('STUDENT')
    expect(paths).toEqual(
      expect.arrayContaining(['/student', '/student/history', '/student/growth/meals', '/notifications', '/account']),
    )
    expect(paths).not.toContain('/teacher')
    expect(paths).not.toContain('/admin')
    expect(paths).not.toContain('/teacher/batches/:id(\\d+)')
    expect(paths).not.toContain('/admin/rules/:id(\\d+)')
    expect(paths).not.toContain('/login')
    expect(paths).not.toContain('/forbidden')
    expect(paths).not.toContain('/')
  })

  it('教师索引排除管理端页面，保留教师页面', () => {
    const paths = pathsFor('TEACHER')
    expect(paths).toEqual(expect.arrayContaining(['/teacher', '/notifications', '/account']))
    expect(paths).not.toContain('/admin')
    expect(paths).not.toContain('/admin/users')
    expect(paths).not.toContain('/student')
    expect(paths).not.toContain('/teacher/batches/:id(\\d+)')
  })

  it('管理员索引包含管理端与既有教学视角页面', () => {
    const paths = pathsFor('ADMIN')
    expect(paths).toEqual(
      expect.arrayContaining([
        '/admin',
        '/admin/users',
        '/admin/rules',
        '/admin/ext/model-console',
        '/teacher',
        '/notifications',
        '/account',
      ]),
    )
    expect(paths).not.toContain('/student')
    expect(paths).not.toContain('/admin/rules/:id(\\d+)')
  })

  it('隐藏的静态公共页可搜索，无权限与无标题路由不泄露', () => {
    const student = indexFor('STUDENT')
    expect(searchFeatureEntries(student, '通知')[0]?.path).toBe('/notifications')
    expect(searchFeatureEntries(student, '改密')[0]?.path).toBe('/account')
    expect(searchFeatureEntries(student, '登录')).toEqual([])
    expect(searchFeatureEntries(student, '批次工作台')).toEqual([])
    expect(searchFeatureEntries(student, '规则版本详情')).toEqual([])
  })

  it('中文别名命中：改密、成绩登记等；学生无权关键词无结果', () => {
    expect(searchFeatureEntries(indexFor('STUDENT'), '改密')[0]?.path).toBe('/account')
    expect(searchFeatureEntries(indexFor('TEACHER'), '成绩登记')[0]?.path).toBe('/teacher')
    expect(
      ['账号管理', '评分规则', '模型控制台'].map((keyword) =>
        searchFeatureEntries(indexFor('STUDENT'), keyword).length,
      ),
    ).toEqual([0, 0, 0])
    expect(searchFeatureEntries(indexFor('ADMIN'), '模型控制台')[0]?.path).toBe('/admin/ext/model-console')
    expect(searchFeatureEntries(indexFor('ADMIN'), '  gb_2014  ')[0]?.path).toBe('/admin/rules')
  })

  it('FR-08 管理员可用进度、体测进度、教师工作量、工作量统计、教师统计命中免测与批次总览', () => {
    const entries = indexFor('ADMIN')
    for (const keyword of ['进度', '体测进度', '教师工作量', '工作量统计', '教师统计']) {
      expect(
        searchFeatureEntries(entries, keyword).some((entry) => entry.path === '/admin/overview'),
        keyword,
      ).toBe(true)
    }
    expect(searchFeatureEntries(indexFor('STUDENT'), '教师工作量')).toEqual([])
  })

  it('EXAM-03 / 处方时间轴 / 角色页等新增中文别名可命中对应页面且不越权', () => {
    const student = indexFor('STUDENT')
    for (const keyword of ['成绩确认', '成绩公示', '申诉', '成绩申诉', '撤回申诉', '复核成绩']) {
      expect(searchFeatureEntries(student, keyword)[0]?.path, keyword).toBe('/student/history')
    }
    expect(searchFeatureEntries(indexFor('TEACHER'), '待复核处方')[0]?.path).toBe('/teacher/ext/prescriptions')
    expect(searchFeatureEntries(indexFor('TEACHER'), '审批时间轴')[0]?.path).toBe('/teacher/ext/prescriptions')
    expect(searchFeatureEntries(indexFor('ADMIN'), '成长模型路由')[0]?.path).toBe('/admin/ext/model-console')
    expect(searchFeatureEntries(indexFor('ADMIN'), '主备切换')[0]?.path).toBe('/admin/ext/model-console')
    expect(searchFeatureEntries(student, '临时密码')[0]?.path).toBe('/account')
    expect(searchFeatureEntries(student, '安全设置')[0]?.path).toBe('/account')

    const roleRoutes: FeatureSearchRouteRecord[] = [
      { path: '/general', meta: { roles: ['GENERAL_USER'], title: '普通用户首页', eyebrow: '普通用户端' } },
      { path: '/academic-affairs', meta: { roles: ['ACADEMIC_AFFAIRS'], title: '院系教务首页', eyebrow: '院系教务端' } },
    ]
    expect(searchFeatureEntries(buildFeatureSearchIndex(roleRoutes, 'GENERAL_USER'), '普通用户')[0]?.path).toBe('/general')
    expect(searchFeatureEntries(buildFeatureSearchIndex(roleRoutes, 'ACADEMIC_AFFAIRS'), '院系教务')[0]?.path).toBe('/academic-affairs')
    expect(searchFeatureEntries(buildFeatureSearchIndex(roleRoutes, 'STUDENT'), '普通用户')).toEqual([])
  })

  it('标题精确/前缀优先于别名，同分保持原始顺序', () => {
    const entries: FeatureSearchEntry[] = [
      { path: '/alias', title: '个人中心', eyebrow: '', aliases: ['账号'] },
      { path: '/prefix', title: '账号管理', eyebrow: '', aliases: [] },
      { path: '/exact', title: '账号', eyebrow: '', aliases: [] },
      { path: '/alias-2', title: '其他页面', eyebrow: '', aliases: ['账号'] },
    ]
    expect(searchFeatureEntries(entries, '账号').map((entry) => entry.path)).toEqual([
      '/exact',
      '/prefix',
      '/alias',
      '/alias-2',
    ])
    expect(searchFeatureEntries(entries, '').map((entry) => entry.path)).toEqual([
      '/alias',
      '/prefix',
      '/exact',
      '/alias-2',
    ])
  })
})

describe('FR-07 搜索面板交互', () => {
  it.each(['STUDENT', 'TEACHER', 'ADMIN'] as Role[])('入口对 %s 角色始终可见', (role) => {
    const wrapper = mountSearch(role)
    const button = trigger(wrapper)
    expect(button.exists()).toBe(true)
    expect(button.element.tagName).toBe('BUTTON')
    expect(button.attributes('aria-label')).toContain('搜索功能')
  })

  it.each(['ctrlKey', 'metaKey'] as const)('%s + K 打开面板并聚焦输入框，Esc 关闭', async (modifier) => {
    const wrapper = mountSearch('STUDENT')
    expect(trigger(wrapper).attributes('aria-expanded')).toBe('false')
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'k',
        ctrlKey: modifier === 'ctrlKey',
        metaKey: modifier === 'metaKey',
        bubbles: true,
        cancelable: true,
      }),
    )
    const input = await waitForInput()
    await waitForFocus(input)
    expect(trigger(wrapper).attributes('aria-expanded')).toBe('true')
    pressKey(window, 'Escape')
    await flushPromises()
    await nextTick()
    expect(trigger(wrapper).attributes('aria-expanded')).toBe('false')
  })

  it('方向键切换结果，Enter 跳转', async () => {
    const wrapper = mountSearch('STUDENT')
    const input = await openByTrigger(wrapper)
    await waitForFocus(input)
    expect(results().length).toBeGreaterThan(1)
    expect(results()[0]?.getAttribute('aria-selected')).toBe('true')

    pressKey(input, 'ArrowDown')
    await nextTick()
    expect(activeResult()?.getAttribute('aria-selected')).toBe('true')
    expect(results()[1]?.getAttribute('aria-selected')).toBe('true')

    pressKey(input, 'ArrowUp')
    await nextTick()
    expect(results()[0]?.getAttribute('aria-selected')).toBe('true')

    pressKey(input, 'ArrowDown')
    await nextTick()
    pressKey(input, 'Enter')
    await flushPromises()
    expect(mocks.push).toHaveBeenCalledWith('/student/history')
  })

  it('点击结果跳转，关闭面板并清空搜索', async () => {
    const wrapper = mountSearch('STUDENT')
    const input = await openByTrigger(wrapper)
    await setQuery(input, '改密')
    expect(results()).toHaveLength(1)
    expect(results()[0]?.textContent).toContain('个人中心')
    results()[0]?.click()
    await flushPromises()
    await nextTick()

    expect(mocks.push).toHaveBeenCalledWith('/account')
    expect(trigger(wrapper).attributes('aria-expanded')).toBe('false')
    expect(input.value).toBe('')

    await openByTrigger(wrapper)
    expect(input.value).toBe('')
    pressKey(window, 'Escape')
  })

  it('无匹配时展示明确空状态，空输入可浏览当前角色页面', async () => {
    const wrapper = mountSearch('STUDENT')
    const input = await openByTrigger(wrapper)
    expect(results().length).toBe(indexFor('STUDENT').length)

    await setQuery(input, '不存在的功能')
    expect(results()).toHaveLength(0)
    expect(document.querySelector('.feature-search__empty')?.textContent).toContain('未找到匹配功能')
  })

  it('390px 视口下入口仍是可点击按钮，不依赖 hover', async () => {
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    try {
      const wrapper = mountSearch('TEACHER')
      const button = trigger(wrapper)
      expect(button.element.tagName).toBe('BUTTON')
      expect(button.attributes('disabled')).toBeUndefined()
      expect(button.attributes('tabindex')).not.toBe('-1')
      await button.trigger('click')
      await waitForInput()
      expect(trigger(wrapper).attributes('aria-expanded')).toBe('true')
      pressKey(window, 'Escape')
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    }
  })

  it('卸载时移除全局键盘监听', async () => {
    const removeSpy = vi.spyOn(window, 'removeEventListener')
    const wrapper = mountSearch('STUDENT')
    wrapper.unmount()
    wrappers.splice(wrappers.indexOf(wrapper), 1)
    expect(removeSpy).toHaveBeenCalledWith('keydown', expect.any(Function))
  })
})
