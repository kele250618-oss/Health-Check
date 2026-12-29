import type { ApiFieldError, AuthUser, LoginResponse } from '@/types/api'
import { useSessionStore } from '@/stores/session'
import { clearAuthStorage, getAccessToken, getRefreshToken, saveSession } from '@/utils/token'

/**
 * 统一请求封装（/api/v1/app）。
 *
 * 关键行为：
 * 1. 基础地址读取 import.meta.env.VITE_API_BASE_URL（默认 http://127.0.0.1:8080），自动拼接 /api/v1/app；
 * 2. 受保护请求自动携带 Authorization: Bearer <accessToken>；
 * 3. 401 时用模块级单飞 Promise 合并并发刷新：同一时刻只用一个 refreshToken 发一次 /auth/refresh，
 *    刷新成功后各并发请求各自重放一次；若并发请求返回 401 时本地 Token 已被其他请求刷新，
 *    直接使用新 Token 重放，避免重复轮换 Refresh Token；
 * 4. 刷新失败（含 Refresh Token 失效/轮换冲突/网络失败）→ 清空本地 Token 并 reLaunch 登录页；
 * 5. 403 PASSWORD_CHANGE_REQUIRED → reLaunch 强制改密页；403 CONSENT_REQUIRED → 跳训练授权页；
 *    403 GROWTH_DISABLED 不跳转，抛给页面展示“综合提升平台未启用”；
 * 6. 422 保留 fieldErrors；409 抛出带 code 的 ApiError 供页面按冲突类型处理；
 * 7. 网络错误统一文案“网络连接失败，请稍后重试”；
 * 8. 登录 / 刷新 / 退出请求不带 Bearer，也不触发 401 刷新循环（auth: false, skipRefresh: true）；
 * 9. 不打印 Token、密码或请求头到控制台；Token 不放入 URL。
 */

const DEFAULT_BASE_URL = 'http://127.0.0.1:8080'
const API_PREFIX = '/api/v1/app'
const REQUEST_TIMEOUT = 15000
const REFRESH_TIMEOUT = 15000
const REDIRECT_COOLDOWN_MS = 800

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE'

export interface RequestOptions {
  /** 相对 /api/v1/app 的路径，例如 /auth/student/login */
  path: string
  method?: HttpMethod
  data?: Record<string, unknown>
  /** 是否自动携带 Bearer Token，默认 true；登录/刷新/退出传 false */
  auth?: boolean
  /** 是否允许 401 后刷新并重试，默认 true；登录/刷新/退出传 false */
  skipRefresh?: boolean
  timeout?: number
}

/** 统一业务/网络错误。status=0 表示网络不可达。 */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly fieldErrors: ApiFieldError[]

  constructor(status: number, code: string, message: string, fieldErrors: ApiFieldError[] = []) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fieldErrors = fieldErrors
    // 兼容部分旧环境对继承 Error 的 instanceof 判断
    Object.setPrototypeOf(this, ApiError.prototype)
  }

  /** 取某字段的 422 错误文案，没有则返回空字符串 */
  fieldMessage(field: string): string {
    return this.fieldErrors.find((item) => item.field === field)?.message || ''
  }
}

interface RawResponse {
  statusCode: number
  data: unknown
}

interface RawRequestConfig {
  url: string
  method: HttpMethod
  data?: Record<string, unknown>
  header: Record<string, string>
  timeout: number
}

function resolveBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL || '').trim()
  return (configured || DEFAULT_BASE_URL).replace(/\/+$/, '')
}

function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `${resolveBaseUrl()}${API_PREFIX}${normalized}`
}

function rawRequest(config: RawRequestConfig): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    uni.request({
      url: config.url,
      method: config.method as UniNamespace.RequestOptions['method'],
      data: config.data as UniNamespace.RequestOptions['data'],
      header: config.header,
      timeout: config.timeout,
      dataType: 'json',
      success: (response) => {
        resolve({ statusCode: response.statusCode, data: response.data })
      },
      fail: () => {
        reject(new Error('NETWORK_ERROR'))
      },
    })
  })
}

function parseBody(raw: unknown): unknown {
  if (typeof raw === 'string') {
    const text = raw.trim()
    if (!text) return null
    try {
      return JSON.parse(text) as unknown
    } catch {
      return text
    }
  }
  return raw ?? null
}

function isFieldError(value: unknown): value is ApiFieldError {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  return typeof item.field === 'string' && typeof item.message === 'string'
}

function fallbackCode(statusCode: number): string {
  if (statusCode === 400) return 'BAD_REQUEST'
  if (statusCode === 401) return 'UNAUTHORIZED'
  if (statusCode === 403) return 'FORBIDDEN'
  if (statusCode === 404) return 'NOT_FOUND'
  if (statusCode === 409) return 'CONFLICT'
  if (statusCode === 422) return 'VALIDATION_ERROR'
  if (statusCode === 429) return 'TOO_MANY_ATTEMPTS'
  if (statusCode >= 500) return 'SERVER_ERROR'
  return 'HTTP_ERROR'
}

function fallbackMessage(statusCode: number): string {
  if (statusCode === 401) return '登录已失效，请重新登录'
  if (statusCode === 403) return '没有权限执行此操作'
  if (statusCode === 404) return '请求的内容不存在'
  if (statusCode === 409) return '操作存在冲突，请刷新后重试'
  if (statusCode === 422) return '填写内容不符合要求，请检查后重试'
  if (statusCode === 429) return '操作过于频繁，请稍后再试'
  if (statusCode >= 500) return '服务暂时不可用，请稍后重试'
  return '请求失败，请稍后重试'
}

/** 解析后端统一错误结构 { code, message, fieldErrors }；非 JSON 响应使用状态码兜底文案。 */
function toApiError(statusCode: number, rawData: unknown): ApiError {
  const body = parseBody(rawData)
  if (body && typeof body === 'object') {
    const record = body as Record<string, unknown>
    const code = typeof record.code === 'string' ? record.code : ''
    const message = typeof record.message === 'string' ? record.message : ''
    const fieldErrors = Array.isArray(record.fieldErrors) ? record.fieldErrors.filter(isFieldError) : []
    if (code || message) {
      return new ApiError(
        statusCode,
        code || fallbackCode(statusCode),
        message || fallbackMessage(statusCode),
        fieldErrors,
      )
    }
  }
  return new ApiError(statusCode, fallbackCode(statusCode), fallbackMessage(statusCode))
}

// ---------------------------------------------------------------- 本地会话同步

function syncSession(payload: { accessToken: string; refreshToken: string; user: AuthUser }): void {
  saveSession(payload)
  try {
    // Pinia 已安装时同步响应式状态；未安装（极端早期调用）时仅写本地存储。
    useSessionStore().applyAuth(payload)
  } catch {
    // 忽略：本地存储已写入，页面初始化时会重新读取
  }
}

function clearSessionLocal(): void {
  try {
    useSessionStore().clearSession()
  } catch {
    clearAuthStorage()
  }
}

// ---------------------------------------------------------------- 全局跳转（带防重入）

let loginRedirectInFlight = false
let passwordRedirectInFlight = false
let consentRedirectInFlight = false

function currentRoute(): string {
  try {
    const pages = getCurrentPages()
    const page = pages[pages.length - 1] as unknown as { route?: string } | undefined
    return page && typeof page.route === 'string' ? page.route : ''
  } catch {
    return ''
  }
}

function releaseLater(release: () => void): void {
  setTimeout(release, REDIRECT_COOLDOWN_MS)
}

function goToLogin(notify = false): void {
  clearSessionLocal()
  if (currentRoute().includes('pages/login/index')) return
  if (loginRedirectInFlight) return
  loginRedirectInFlight = true
  if (notify) {
    uni.showToast({ title: '登录已失效，请重新登录', icon: 'none', duration: 2000 })
  }
  uni.reLaunch({
    url: '/pages/login/index',
    complete: () => releaseLater(() => {
      loginRedirectInFlight = false
    }),
  })
}

function goToPasswordForced(): void {
  try {
    useSessionStore().markMustChangePassword(true)
  } catch {
    // 忽略：仅影响本地用户摘要
  }
  if (currentRoute().includes('pages/password/index')) return
  if (passwordRedirectInFlight) return
  passwordRedirectInFlight = true
  uni.reLaunch({
    url: '/pages/password/index?forced=1',
    complete: () => releaseLater(() => {
      passwordRedirectInFlight = false
    }),
  })
}

function goToConsent(): void {
  if (currentRoute().includes('pages/consent/index')) return
  if (consentRedirectInFlight) return
  consentRedirectInFlight = true
  const release = () => releaseLater(() => {
    consentRedirectInFlight = false
  })
  uni.navigateTo({
    url: '/pages/consent/index?from=required',
    complete: release,
    fail: () => {
      // 页面栈已满等场景回退为 reLaunch
      uni.reLaunch({ url: '/pages/consent/index?from=required' })
    },
  })
}

// ---------------------------------------------------------------- 单飞 Refresh Token 轮换

let refreshInFlight: Promise<void> | null = null

async function performRefresh(): Promise<void> {
  const refreshToken = getRefreshToken()
  if (!refreshToken) throw new Error('NO_REFRESH_TOKEN')
  let response: RawResponse
  try {
    response = await rawRequest({
      url: apiUrl('/auth/refresh'),
      method: 'POST',
      data: { refreshToken },
      header: { 'Content-Type': 'application/json', Accept: 'application/json' },
      timeout: REFRESH_TIMEOUT,
    })
  } catch {
    throw new Error('REFRESH_NETWORK_ERROR')
  }
  if (response.statusCode < 200 || response.statusCode >= 300) {
    // 401 REFRESH_TOKEN_INVALID / REVOKED / EXPIRED / SESSION_REVOKED、403 ACCOUNT_DISABLED 等
    throw new Error('REFRESH_REJECTED')
  }
  const payload = parseBody(response.data) as Partial<LoginResponse> | null
  if (
    !payload ||
    typeof payload.accessToken !== 'string' ||
    !payload.accessToken ||
    typeof payload.refreshToken !== 'string' ||
    !payload.refreshToken ||
    !payload.user
  ) {
    throw new Error('REFRESH_BAD_RESPONSE')
  }
  syncSession({
    accessToken: payload.accessToken,
    refreshToken: payload.refreshToken,
    user: payload.user as AuthUser,
  })
}

/**
 * 模块级单飞刷新：并发 401 共用同一个 Promise，只会用当前 refreshToken 发一次 /auth/refresh。
 * 返回 true 表示刷新成功（本地 Token 已轮换）；false 表示刷新失败（调用方负责清理并跳登录）。
 */
function ensureRefreshed(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = performRefresh().finally(() => {
      refreshInFlight = null
    })
  }
  return refreshInFlight.then(
    () => true,
    () => false,
  )
}

// ---------------------------------------------------------------- 核心执行

async function execute<T>(options: RequestOptions, allowRefresh: boolean): Promise<T> {
  const method: HttpMethod = options.method ?? 'GET'
  const useAuth = options.auth !== false
  const tokenUsed = useAuth ? getAccessToken() : ''
  const header: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }
  if (tokenUsed) {
    header.Authorization = `Bearer ${tokenUsed}`
  }

  let response: RawResponse
  try {
    response = await rawRequest({
      url: apiUrl(options.path),
      method,
      data: options.data,
      header,
      timeout: options.timeout ?? REQUEST_TIMEOUT,
    })
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', '网络连接失败，请稍后重试')
  }

  if (response.statusCode >= 200 && response.statusCode < 300) {
    if (response.statusCode === 204) return undefined as T
    return parseBody(response.data) as T
  }

  const error = toApiError(response.statusCode, response.data)
  const canRefresh = useAuth && !options.skipRefresh

  if (response.statusCode === 401 && canRefresh) {
    if (!allowRefresh) {
      // 已重放一次仍 401：说明新 Token 也无效，清理并回登录
      goToLogin(true)
      throw new ApiError(401, 'SESSION_EXPIRED', '登录已失效，请重新登录')
    }
    const currentToken = getAccessToken()
    if (currentToken && currentToken !== tokenUsed) {
      // 并发请求已先完成刷新：直接用新 Token 重放一次，不再发起第二次 refresh
      return execute<T>(options, false)
    }
    const refreshed = await ensureRefreshed()
    if (refreshed) {
      return execute<T>(options, false)
    }
    // 刷新失败：清 Token 并跳登录；并发失败请求共享同一跳转防重入
    goToLogin(true)
    throw new ApiError(401, 'SESSION_EXPIRED', '登录已失效，请重新登录')
  }

  if (response.statusCode === 403) {
    if (error.code === 'PASSWORD_CHANGE_REQUIRED') {
      goToPasswordForced()
    } else if (error.code === 'CONSENT_REQUIRED') {
      goToConsent()
    }
    // GROWTH_DISABLED：不跳转，交给页面展示“综合提升平台未启用”
  }

  throw error
}

/** 发起 /api/v1/app 请求。成功返回资源 JSON；204 返回 undefined。失败抛 ApiError。 */
export function request<T>(options: RequestOptions): Promise<T> {
  return execute<T>(options, true)
}
