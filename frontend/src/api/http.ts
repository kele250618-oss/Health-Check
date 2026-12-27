import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import type { CsrfResponse, FieldErrorItem } from './types'

export class ApiError extends Error {
  status: number
  code: string
  fieldErrors: FieldErrorItem[]

  constructor(status: number, code: string, message: string, fieldErrors: FieldErrorItem[] = []) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fieldErrors = fieldErrors
  }
}

interface RetryableConfig extends InternalAxiosRequestConfig {
  sessionProbe?: boolean
  _csrfRetried?: boolean
  skipCsrf?: boolean
}

export const http = axios.create({
  baseURL: '/api/v1',
  withCredentials: true,
  timeout: 25000,
  headers: { Accept: 'application/json' },
})

let csrfToken = ''
let csrfInFlight: Promise<string> | null = null
let unauthorizedHandler: (() => void) | null = null

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler
}

export function clearCsrfToken(): void {
  csrfToken = ''
}

export async function refreshCsrfToken(force = false): Promise<string> {
  if (!force && csrfToken) {
    return csrfToken
  }
  if (!csrfInFlight) {
    csrfInFlight = http
      .get<CsrfResponse>('/auth/csrf')
      .then((res) => {
        csrfToken = res.data.token
        return csrfToken
      })
      .finally(() => {
        csrfInFlight = null
      })
  }
  return csrfInFlight
}

http.interceptors.request.use(async (config) => {
  const method = (config.method || 'get').toLowerCase()
  const mutating = ['post', 'put', 'patch', 'delete'].includes(method)
  const retryable = config as RetryableConfig
  if (mutating && !retryable.skipCsrf) {
    const token = csrfToken || (await refreshCsrfToken())
    config.headers.set('X-XSRF-TOKEN', token)
  }
  return config
})

http.interceptors.response.use(
  (response) => {
    if (response.config.url === '/auth/csrf' && response.data && typeof response.data.token === 'string') {
      csrfToken = response.data.token
    }
    return response
  },
  async (error: unknown) => {
    if (error instanceof ApiError) {
      throw error
    }
    const axiosError = error as AxiosError
    const config = axiosError.config as RetryableConfig | undefined
    const payload = extractPayload(axiosError)
    if (axiosError.response?.status === 403 && payload.code === 'CSRF_INVALID' && config && !config._csrfRetried) {
      config._csrfRetried = true
      try {
        await refreshCsrfToken(true)
        return http.request(config)
      } catch (retryError) {
        throw normalizeError(retryError)
      }
    }
    if (axiosError.response?.status === 401 && !config?.sessionProbe && !isAuthEndpoint(config?.url)) {
      unauthorizedHandler?.()
    }
    throw normalizeError(axiosError)
  },
)

function isAuthEndpoint(url?: string): boolean {
  if (!url) return false
  return url === '/sessions' || url === '/auth/csrf'
}

function extractPayload(error: AxiosError): { code?: string; message?: string; fieldErrors?: FieldErrorItem[] } {
  const data = error.response?.data
  if (data && typeof data === 'object') {
    return data as { code?: string; message?: string; fieldErrors?: FieldErrorItem[] }
  }
  return {}
}

export function normalizeError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error
  }
  if (axios.isAxiosError(error)) {
    const payload = extractPayload(error)
    const status = error.response?.status ?? 0
    if (!error.response) {
      if (error.code === 'ECONNABORTED') {
        return new ApiError(0, 'TIMEOUT', '请求超时，请检查网络或稍后重试')
      }
      return new ApiError(0, 'NETWORK_ERROR', '无法连接服务器，请确认后端服务已启动')
    }
    const code = payload.code || `HTTP_${status}`
    const message =
      payload.message ||
      (status === 401
        ? '登录状态已失效，请重新登录'
        : status === 403
          ? '无权执行该操作'
          : status === 404
            ? '请求的资源不存在'
            : status === 409
              ? '数据状态已变化，请刷新后重试'
              : '请求失败，请稍后重试')
    return new ApiError(status, code, message, Array.isArray(payload.fieldErrors) ? payload.fieldErrors : [])
  }
  if (error instanceof Error) {
    return new ApiError(0, 'CLIENT_ERROR', error.message || '请求失败')
  }
  return new ApiError(0, 'UNKNOWN_ERROR', '未知错误，请稍后重试')
}
