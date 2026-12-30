import { computed, isRef, type ComputedRef, type Ref } from 'vue'
import {
  useRouter,
  type LocationQuery,
  type LocationQueryRaw,
  type LocationQueryValue,
  type RouteLocationNormalizedLoaded,
  type RouteLocationRaw,
  type Router,
} from 'vue-router'

export type QueryUpdate = string | number | null | undefined

type CurrentRouteLike = Pick<RouteLocationNormalizedLoaded, 'query'> &
  Partial<Pick<RouteLocationNormalizedLoaded, 'name' | 'params' | 'path' | 'hash'>>

type RouterWithCurrentRoute = Router & {
  currentRoute?: RouteLocationNormalizedLoaded | Ref<RouteLocationNormalizedLoaded>
}

/** 读取单值字符串参数：数组、空值、非白名单值一律回退，避免歧义与越权参数注入。 */
export function readStringQuery<T extends string>(
  query: LocationQuery,
  key: string,
  allowed: readonly T[],
  fallback: T,
): T {
  const raw = query[key]
  if (typeof raw !== 'string') return fallback
  return (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback
}

/** 读取正整数参数（如页码）：只接受 /^[1-9]\d*$/ 的安全整数，其余回退。 */
export function readPositiveIntQuery(query: LocationQuery, key: string, fallback: number): number {
  const raw = query[key]
  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw)) return fallback
  const parsed = Number(raw)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback
}

function isQueryValueUsable(value: LocationQueryValue | LocationQueryValue[] | undefined): boolean {
  if (Array.isArray(value)) return value.some((item) => typeof item === 'string' && item.length > 0)
  return typeof value === 'string' && value.length > 0
}

/**
 * 生成下一份 query：
 * - updates 中声明的键完全由 updates 决定；等于默认值 / 空值时省略；
 * - 未声明的旧键原样保留（多页签、来源参数等不被清掉）；
 * - 不修改传入对象。
 */
export function applyQueryValues(
  current: LocationQuery,
  updates: Record<string, QueryUpdate>,
  defaults: Record<string, QueryUpdate> = {},
): LocationQueryRaw {
  const next: LocationQueryRaw = {}
  for (const [key, value] of Object.entries(current)) {
    if (Object.prototype.hasOwnProperty.call(updates, key)) continue
    if (!isQueryValueUsable(value)) continue
    next[key] = Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.length > 0) : value
  }
  for (const [key, value] of Object.entries(updates)) {
    if (value === null || value === undefined || value === '') continue
    const fallback = defaults[key]
    const defaultValue = fallback === null || fallback === undefined ? '' : String(fallback)
    if (String(value) === defaultValue) continue
    next[key] = String(value)
  }
  return next
}

function normalizeQueryForCompare(query: LocationQuery | LocationQueryRaw): string {
  const entries: [string, string[]][] = []
  const source = query as Record<string, unknown>
  for (const key of Object.keys(source).sort()) {
    const raw = source[key]
    const values = (Array.isArray(raw) ? raw : [raw])
      .filter((item): item is string | number => item !== null && item !== undefined)
      .map((item) => String(item))
      .filter((item) => item.length > 0)
    if (values.length > 0) entries.push([key, values])
  }
  return JSON.stringify(entries)
}

/** 比较当前 query 与目标 query 是否等价（忽略顺序、空值与 null）。 */
export function sameQuery(current: LocationQuery, next: LocationQueryRaw): boolean {
  return normalizeQueryForCompare(current) === normalizeQueryForCompare(next)
}

/**
 * 页面级 URL query 同步：
 * - 读取当前路由 query（优先 router.currentRoute，保证浏览器前进/后退时响应式更新；
 *   测试无 router 注入时返回空 query，不抛错）；
 * - replace 保留当前路径/参数/hash，仅替换 query，不新增历史记录；无 router.replace 时静默跳过。
 */
export function useRouteQuery(fallbackRoute?: CurrentRouteLike): {
  query: ComputedRef<LocationQuery>
  replace: (updates: Record<string, QueryUpdate>, defaults?: Record<string, QueryUpdate>) => Promise<void>
  readString: <T extends string>(key: string, allowed: readonly T[], fallback: T) => T
  readPositiveInt: (key: string, fallback: number) => number
} {
  const router = useRouter() as RouterWithCurrentRoute | undefined

  function currentRoute(): CurrentRouteLike | null {
    const current = router?.currentRoute
    const resolved = isRef(current) ? current.value : current
    if (resolved && typeof resolved === 'object' && 'query' in resolved) {
      return resolved as CurrentRouteLike
    }
    return fallbackRoute ?? null
  }

  const query = computed<LocationQuery>(() => currentRoute()?.query ?? {})

  async function replace(
    updates: Record<string, QueryUpdate>,
    defaults: Record<string, QueryUpdate> = {},
  ): Promise<void> {
    const next = applyQueryValues(query.value, updates, defaults)
    if (sameQuery(query.value, next)) return
    if (!router || typeof router.replace !== 'function') return
    const current = currentRoute()
    let location: RouteLocationRaw
    if (current?.name) {
      location = { name: current.name, params: current.params, query: next, hash: current.hash }
    } else if (current?.path) {
      location = { path: current.path, query: next, hash: current.hash }
    } else {
      location = { query: next }
    }
    await router.replace(location)
  }

  return {
    query,
    replace,
    readString: (key, allowed, fallback) => readStringQuery(query.value, key, allowed, fallback),
    readPositiveInt: (key, fallback) => readPositiveIntQuery(query.value, key, fallback),
  }
}