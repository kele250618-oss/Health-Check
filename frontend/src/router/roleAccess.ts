import type { Role } from '@/api/types'

export interface RoleAccessConfig {
  readonly homePath: string
  readonly areaPrefix: string
}

/**
 * 角色首页与角色主区域配置。
 * 路由守卫的首页回退、登录后的 redirect 校验共用此配置，避免多处各写一套路径映射。
 */
export const ROLE_ACCESS_CONFIG: Record<Role, RoleAccessConfig> = {
  STUDENT: { homePath: '/student', areaPrefix: '/student' },
  TEACHER: { homePath: '/teacher', areaPrefix: '/teacher' },
  ADMIN: { homePath: '/admin', areaPrefix: '/admin' },
  GENERAL_USER: { homePath: '/general', areaPrefix: '/general' },
  ACADEMIC_AFFAIRS: { homePath: '/academic-affairs', areaPrefix: '/academic-affairs' },
}

/** 所有已登录角色均可访问的项目公共页面（与对应路由的 meta.roles 全角色声明保持一致）。 */
export const AUTHENTICATED_PUBLIC_PATHS: readonly string[] = ['/notifications', '/account']

export function homePathForRole(role?: Role | null): string {
  return role ? (ROLE_ACCESS_CONFIG[role]?.homePath ?? '/login') : '/login'
}

function normalizePathname(pathname: string): string {
  if (pathname.length <= 1) return pathname
  const stripped = pathname.replace(/\/+$/, '')
  return stripped || '/'
}

export function isAuthenticatedPublicPath(pathname: string): boolean {
  return AUTHENTICATED_PUBLIC_PATHS.includes(normalizePathname(pathname))
}

export function isRoleMainAreaPath(role: Role, pathname: string): boolean {
  const config = ROLE_ACCESS_CONFIG[role]
  if (!config) return false
  const path = normalizePathname(pathname)
  return path === config.areaPrefix || path.startsWith(`${config.areaPrefix}/`)
}
