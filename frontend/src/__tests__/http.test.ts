import MockAdapter from 'axios-mock-adapter'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, clearCsrfToken, http, setUnauthorizedHandler } from '@/api/http'
import { changeMyPassword, fetchMe, updateMyProfile } from '@/api/auth'
import { createItem, listItems } from '@/api/admin'

function readHeader(config: { headers?: unknown }, name: string): string {
  const headers = config.headers as { get?: (key: string) => unknown; [key: string]: unknown } | undefined
  if (!headers) return ''
  if (typeof headers.get === 'function') return String(headers.get(name) ?? '')
  return String(headers[name] ?? '')
}

describe('http 客户端：CSRF、401 与异常归一化', () => {
  let mock: MockAdapter

  beforeEach(() => {
    mock = new MockAdapter(http)
    clearCsrfToken()
    setUnauthorizedHandler(null)
  })

  afterEach(() => {
    mock.restore()
    clearCsrfToken()
    setUnauthorizedHandler(null)
  })

  it('焦点校验的 401 交给发起者，避免全局处理器抢先清理会话', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    mock.onGet('/me').reply(401)
    await expect(fetchMe({ sessionProbe: true })).rejects.toMatchObject({ status: 401 })
    expect(handler).not.toHaveBeenCalled()
  })

  it('写请求前自动获取 CSRF 令牌并放入 X-XSRF-TOKEN 请求头', async () => {
    let csrfCalls = 0
    let sentToken = ''
    mock.onGet(/\/auth\/csrf$/).reply(() => {
      csrfCalls += 1
      return [200, { token: 'tok-abc', headerName: 'X-XSRF-TOKEN', parameterName: '_csrf' }]
    })
    mock.onPost(/\/admin\/items$/).reply((config) => {
      sentToken = readHeader(config, 'X-XSRF-TOKEN')
      return [200, { id: 9, code: 'sit_reach', name: '坐位体前屈', unit: 'cm' }]
    })

    const result = await createItem({
      code: 'sit_reach',
      name: '坐位体前屈',
      unit: 'cm',
      category: '柔韧',
      description: '',
      enabled: true,
    })
    expect(result.id).toBe(9)
    expect(csrfCalls).toBe(1)
    expect(sentToken).toBe('tok-abc')
  })

  it('个人中心 PATCH/PUT 复用统一 http 与 CSRF 拦截器', async () => {
    let csrfCalls = 0
    const requests: { method: string; token: string; data: string }[] = []
    mock.onGet(/\/auth\/csrf$/).reply(() => {
      csrfCalls += 1
      return [200, { token: 'tok-account', headerName: 'X-XSRF-TOKEN', parameterName: '_csrf' }]
    })
    mock.onPatch('/me/profile').reply((config) => {
      requests.push({ method: 'PATCH', token: readHeader(config, 'X-XSRF-TOKEN'), data: String(config.data) })
      return [200, { id: 4, login: 'student_a', displayName: '新名字', role: 'STUDENT' }]
    })
    mock.onPut('/me/password').reply((config) => {
      requests.push({ method: 'PUT', token: readHeader(config, 'X-XSRF-TOKEN'), data: String(config.data) })
      return [204]
    })

    const updated = await updateMyProfile({ displayName: '新名字' })
    await changeMyPassword({
      currentPassword: 'OldPass!123',
      newPassword: 'NewPass!456',
      confirmPassword: 'NewPass!456',
    })

    expect(updated.displayName).toBe('新名字')
    expect(csrfCalls).toBe(1)
    expect(requests).toHaveLength(2)
    expect(requests[0].method).toBe('PATCH')
    expect(requests[0].token).toBe('tok-account')
    expect(JSON.parse(requests[0].data).displayName).toBe('新名字')
    expect(requests[1].method).toBe('PUT')
    expect(requests[1].token).toBe('tok-account')
    expect(JSON.parse(requests[1].data)).toEqual({
      currentPassword: 'OldPass!123',
      newPassword: 'NewPass!456',
      confirmPassword: 'NewPass!456',
    })
  })

  it('CSRF 失效（403 CSRF_INVALID）时刷新令牌并自动重试一次', async () => {
    let csrfCalls = 0
    const sentTokens: string[] = []
    mock.onGet(/\/auth\/csrf$/).reply(() => {
      csrfCalls += 1
      return [200, { token: csrfCalls === 1 ? 'tok-old' : 'tok-new', headerName: 'X-XSRF-TOKEN', parameterName: '_csrf' }]
    })
    mock.onPost(/\/tests\/1\/score$/).reply((config) => {
      const token = readHeader(config, 'X-XSRF-TOKEN')
      sentTokens.push(token)
      if (token === 'tok-old') {
        return [403, { code: 'CSRF_INVALID', message: '安全令牌缺失或已失效，请刷新令牌后重试', fieldErrors: [] }]
      }
      return [200, { id: 1, total: 86.0 }]
    })

    const res = await http.post('/tests/1/score')
    expect(res.data.total).toBe(86.0)
    expect(csrfCalls).toBe(2)
    expect(sentTokens).toEqual(['tok-old', 'tok-new'])
  })

  it('401 会话失效触发未登录处理，并归一化为 ApiError', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    mock.onGet(/\/me$/).reply(401, { code: 'UNAUTHORIZED', message: '请先登录后再访问', fieldErrors: [] })

    await expect(fetchMe()).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      code: 'UNAUTHORIZED',
      message: '请先登录后再访问',
    })
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('网络不可达与后端错误体均转换为带 code 的 ApiError', async () => {
    mock.onGet(/\/items$/).networkError()
    await expect(listItems()).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
      message: '无法连接服务器，请确认后端服务已启动',
    })

    mock.reset()
    mock.onGet(/\/items$/).reply(422, {
      code: 'VALIDATION_ERROR',
      message: '请求参数校验失败',
      fieldErrors: [{ field: 'code', message: '项目编码已存在' }],
    })
    try {
      await listItems()
      throw new Error('should fail')
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError)
      expect((error as ApiError).status).toBe(422)
      expect((error as ApiError).code).toBe('VALIDATION_ERROR')
      expect((error as ApiError).fieldErrors[0]).toEqual({ field: 'code', message: '项目编码已存在' })
    }
  })
})
