import type { RouteLocationMatched, Router } from 'vue-router'
import type { Role } from '@/api/types'
import {
  homePathForRole,
  isAuthenticatedPublicPath,
  isRoleMainAreaPath,
} from '@/router/roleAccess'

export interface PostLoginAuth {
  role: Role | null
  homePath: string
}

const FALLBACK_ROUTE_NAME = 'not-found'

/**
 * 登录成功后的目标解析：
 * 1. 仅接受站内相对路径（/ 开头且非 //，不允许反斜杠/控制字符）；
 * 2. 必须命中真实路由，命中兜底 404 视为无效；
 * 3. matched 链上合并后的 meta.roles 必须包含当前角色（若声明了 roles）；
 * 4. 目标必须是角色主区域或所有角色都可访问的公共页面；
 * 5. 任一环节失败回退 auth.homePath，通过则返回保留 query/hash 的完整路径。
 */
export function resolvePostLoginTarget(
  router: Pick<Router, 'resolve'>,
  auth: PostLoginAuth,
  redirect: unknown,
): string {
  const fallback = auth.homePath || homePathForRole(auth.role)
  if (!isSafeInternalRedirect(redirect)) return fallback

  let resolved: ReturnType<Router['resolve']>
  try {
    resolved = router.resolve(redirect)
  } catch {
    return fallback
  }
  if (!resolved.matched || resolved.matched.length === 0) return fallback
  if (resolved.matched.some((record) => record.name === FALLBACK_ROUTE_NAME)) return fallback

  const requiredRoles = mergedRouteRoles(resolved.matched)
  if (requiredRoles.length > 0 && (!auth.role || !requiredRoles.includes(auth.role))) {
    return fallback
  }
  if (!auth.role) return fallback
  if (!isAuthenticatedPublicPath(resolved.path) && !isRoleMainAreaPath(auth.role, resolved.path)) {
    return fallback
  }
  return resolved.fullPath
}

function isSafeInternalRedirect(redirect: unknown): redirect is string {
  if (typeof redirect !== 'string') return false
  if (!redirect.startsWith('/') || redirect.startsWith('//')) return false
  if (redirect.includes('\\')) return false
  if (/[\u0000-\u001f\u007f]/.test(redirect)) return false
  return true
}

/**
 * Vue Router 会把 matched 链上的 meta 合并到 resolved.meta；这里按 matched 顺序重放 roles，
 * 与路由守卫读取 to.meta.roles 的语义保持一致（后声明者覆盖前声明者）。
 */
function mergedRouteRoles(matched: readonly RouteLocationMatched[]): Role[] {
  let roles: Role[] = []
  for (const record of matched) {
    const recordRoles = record.meta?.roles
    if (Array.isArray(recordRoles)) roles = recordRoles
  }
  return roles
}
