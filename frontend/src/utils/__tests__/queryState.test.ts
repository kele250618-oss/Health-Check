import { computed, isRef, ref, type Ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  applyQueryValues,
  readPositiveIntQuery,
  readStringQuery,
  sameQuery,
  useRouteQuery,
} from '@/utils/queryState'
import type { LocationQuery, LocationQueryRaw } from 'vue-router'

const mockRouter = vi.hoisted(() => ({
  router: null as null | {
    currentRoute: unknown
    replace: ReturnType<typeof vi.fn>
  },
}))

vi.mock('vue-router', () => ({
  useRouter: () => mockRouter.router,
}))

function queryOf(value: Record<string, string | string[] | null>): LocationQuery {
  return value as LocationQuery
}

describe('queryState 纯函数', () => {
  it('readStringQuery 只接受白名单内的单值字符串，数组/空值/非法值回退默认', () => {
    const tabs = ['all', 'unread', 'archived'] as const
    expect(readStringQuery(queryOf({ tab: 'unread' }), 'tab', tabs, 'all')).toBe('unread')
    expect(readStringQuery(queryOf({ tab: 'hacked' }), 'tab', tabs, 'all')).toBe('all')
    expect(readStringQuery(queryOf({ tab: '' }), 'tab', tabs, 'all')).toBe('all')
    expect(readStringQuery(queryOf({ tab: ['unread', 'archived'] }), 'tab', tabs, 'all')).toBe('all')
    expect(readStringQuery(queryOf({}), 'tab', tabs, 'all')).toBe('all')
  })

  it('readPositiveIntQuery 只接受正整数，0、负数、小数、前导 0 与溢出值回退', () => {
    expect(readPositiveIntQuery(queryOf({ page: '2' }), 'page', 1)).toBe(2)
    for (const bad of ['0', '-1', '1.5', '02', 'abc', '', '99999999999999999999']) {
      expect(readPositiveIntQuery(queryOf({ page: bad }), 'page', 1)).toBe(1)
    }
    expect(readPositiveIntQuery(queryOf({ page: ['2'] }), 'page', 1)).toBe(1)
    expect(readPositiveIntQuery(queryOf({}), 'page', 1)).toBe(1)
  })

  it('applyQueryValues 保留无关参数，默认值/空值省略，不修改原对象', () => {
    const current = queryOf({ tab: 'unread', type: 'SYSTEM', keep: '1', empty: '' })
    const next = applyQueryValues(
      current,
      { tab: 'all', type: 'REPORT_PUBLISHED', page: 2, emptyValue: '' },
      { tab: 'all', type: '', page: 1 },
    )
    expect(next).toEqual({ type: 'REPORT_PUBLISHED', keep: '1', page: '2' })
    expect(current).toEqual({ tab: 'unread', type: 'SYSTEM', keep: '1', empty: '' })
  })

  it('applyQueryValues 会移除被声明为空的键与 null 数组元素', () => {
    const next = applyQueryValues(
      queryOf({ tab: 'unread', tags: ['a', null as unknown as string] as unknown as string[], flag: null }),
      { tab: undefined, mode: 'lookup' },
      { tab: 'all' },
    )
    expect(next).toEqual({ tags: ['a'], mode: 'lookup' })
  })

  it('sameQuery 忽略键顺序、空值与 null', () => {
    expect(sameQuery(queryOf({ a: '1', b: '2', empty: '' }), { b: '2', a: '1' } as LocationQueryRaw)).toBe(true)
    expect(sameQuery(queryOf({ a: '1' }), { a: '2' } as LocationQueryRaw)).toBe(false)
    expect(sameQuery(queryOf({}), { empty: '' } as LocationQueryRaw)).toBe(true)
  })
})

describe('useRouteQuery 组合式同步', () => {
  beforeEach(() => {
    mockRouter.router = {
      currentRoute: ref({
        name: 'student-history',
        params: {},
        path: '/student/history',
        hash: '#top',
        query: { tab: 'appeals', keep: '1' },
      }),
      replace: vi.fn().mockResolvedValue(undefined),
    }
  })

  it('从 currentRoute.query 读取白名单值，并随路由 query 响应式更新', () => {
    const routeState = useRouteQuery()
    expect(routeState.query.value).toEqual({ tab: 'appeals', keep: '1' })
    expect(routeState.readString('tab', ['compare', 'records', 'appeals'] as const, 'compare')).toBe('appeals')

    ;(mockRouter.router!.currentRoute as Ref<{ query: LocationQuery }>).value = {
      query: { tab: 'records' },
    }
    expect(routeState.readString('tab', ['compare', 'records', 'appeals'] as const, 'compare')).toBe('records')
  })

  it('replace 保留路径/参数/hash 与无关 query，省略默认值；等价 query 不调用 router.replace', async () => {
    const routeState = useRouteQuery()
    await routeState.replace({ tab: 'compare', page: 1 }, { tab: 'compare', page: 1 })
    expect(mockRouter.router!.replace).toHaveBeenCalledTimes(1)
    expect(mockRouter.router!.replace).toHaveBeenCalledWith({
      name: 'student-history',
      params: {},
      hash: '#top',
      query: { keep: '1' },
    })

    mockRouter.router!.replace.mockClear()
    await routeState.replace({ tab: 'appeals' }, { tab: 'compare' })
    expect(mockRouter.router!.replace).not.toHaveBeenCalled()

    // 当前 query 仍是初始的 { tab: 'appeals', keep: '1' }：切换到 records 且页码 2 时写入两者
    await routeState.replace({ tab: 'records', page: 2 }, { tab: 'compare', page: 1 })
    expect(mockRouter.router!.replace).toHaveBeenCalledWith({
      name: 'student-history',
      params: {},
      hash: '#top',
      query: { keep: '1', tab: 'records', page: '2' },
    })
  })

  it('无 router 注入（如独立组件单测）时读取空 query、replace 安全跳过', async () => {
    mockRouter.router = null
    const fallback = { query: queryOf({ mode: 'lookup' }) }
    const routeState = useRouteQuery(fallback)
    expect(routeState.query.value).toEqual({ mode: 'lookup' })
    expect(routeState.readString('mode', ['outside', 'lookup', 'canteen'] as const, 'outside')).toBe('lookup')
    await expect(routeState.replace({ mode: 'outside' })).resolves.toBeUndefined()
  })

  it('无 name 时退回 path，且 query 值经标准化为字符串', async () => {
    mockRouter.router!.currentRoute = computed(() => ({
      path: '/student/ext/venues',
      query: { keywords: '篮球' },
    }))
    mockRouter.router!.replace = vi.fn().mockResolvedValue(undefined)
    const routeState = useRouteQuery()
    await routeState.replace({ page: 3 }, { page: 1 })
    expect(mockRouter.router!.replace).toHaveBeenCalledWith({
      path: '/student/ext/venues',
      query: { keywords: '篮球', page: '3' },
    })
    expect(isRef(mockRouter.router!.currentRoute)).toBe(true)
  })
})