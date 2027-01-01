import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearUserLocationFix,
  geolocationPermissionGranted,
  getUserLocationFix,
  onUserLocationFix,
  readBrowserLocationFix,
  setUserLocationFix,
} from '@/utils/userLocation'

afterEach(() => {
  clearUserLocationFix()
  vi.restoreAllMocks()
  // 清理测试期间可能挂载的浏览器能力
  delete (navigator as unknown as { permissions?: unknown }).permissions
  delete (navigator as unknown as { geolocation?: unknown }).geolocation
})

describe('userLocation 共享定位状态', () => {
  it('仅保存在内存中，写入时可通知订阅者且可取消监听', () => {
    const received: Array<{ longitude: number; latitude: number }> = []
    const stop = onUserLocationFix((fix) => received.push(fix))

    setUserLocationFix({ longitude: 121.4737, latitude: 31.2304, coordinateSystem: 'WGS84' })
    expect(getUserLocationFix()).toEqual({ longitude: 121.4737, latitude: 31.2304, coordinateSystem: 'WGS84' })
    expect(received).toHaveLength(1)

    stop()
    setUserLocationFix({ longitude: 116.397, latitude: 39.908, coordinateSystem: 'WGS84' })
    expect(received).toHaveLength(1)

    clearUserLocationFix()
    expect(getUserLocationFix()).toBeNull()
  })

  it('notify=false 时只更新内存状态不触发事件', () => {
    const handler = vi.fn()
    const stop = onUserLocationFix(handler)
    setUserLocationFix({ longitude: 120.1, latitude: 30.2, coordinateSystem: 'WGS84' }, { notify: false })
    expect(getUserLocationFix()?.longitude).toBe(120.1)
    expect(handler).not.toHaveBeenCalled()
    stop()
  })

  it('权限查询只在 granted 时返回 true，缺少 Permissions API 时返回 false', async () => {
    expect(await geolocationPermissionGranted()).toBe(false)
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: vi.fn().mockResolvedValue({ state: 'prompt' }) },
    })
    expect(await geolocationPermissionGranted()).toBe(false)
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: vi.fn().mockResolvedValue({ state: 'granted' }) },
    })
    expect(await geolocationPermissionGranted()).toBe(true)
  })

  it('读取浏览器定位：要求高精度新鲜定位，成功时按 6 位小数返回 WGS84 与精度，失败/不可用时返回 null', async () => {
    expect(await readBrowserLocationFix()).toBeNull()

    const getCurrentPosition = vi.fn(
      (
        success: (pos: { coords: { longitude: number; latitude: number; accuracy?: number } }) => void,
        _error?: (err: { code: number; message: string }) => void,
        _options?: PositionOptions,
      ) => {
        success({ coords: { longitude: 121.47371234, latitude: 31.23045678, accuracy: 18.6 } })
      },
    )
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    })
    await expect(readBrowserLocationFix()).resolves.toEqual({
      longitude: 121.473712,
      latitude: 31.230457,
      coordinateSystem: 'WGS84',
      accuracy: 19,
    })
    expect(getCurrentPosition.mock.calls[0][2]).toEqual(
      expect.objectContaining({ enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }),
    )

    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn(
          (_success: unknown, error: (err: { code: number; message: string }) => void) => {
            error({ code: 1, message: 'denied' })
          },
        ),
      },
    })
    await expect(readBrowserLocationFix()).resolves.toBeNull()
  })
})
