import { ref } from 'vue'

/**
 * 当前浏览器定位结果的进程内共享状态（仅保存于内存，不写入 localStorage/sessionStorage）。
 * 附近运动场所定位成功后写入，小析助手天气据此查询当地城市；刷新页面即自动清空。
 */
export interface UserLocationFix {
  longitude: number
  latitude: number
  coordinateSystem: 'WGS84'
  /** 浏览器返回的水平精度（米），数值越小越精确，用于区分精确当前位置与低精度网络缓存位置。 */
  accuracy?: number
}

const USER_LOCATION_EVENT = 'health-check:user-location'

const currentFix = ref<UserLocationFix | null>(null)

export function setUserLocationFix(fix: UserLocationFix, options: { notify?: boolean } = {}): void {
  currentFix.value = fix
  if (options.notify !== false && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<UserLocationFix>(USER_LOCATION_EVENT, { detail: fix }))
  }
}

export function getUserLocationFix(): UserLocationFix | null {
  return currentFix.value
}

export function clearUserLocationFix(): void {
  currentFix.value = null
}

/** 订阅其他页面写入的定位结果（如场所页点击「使用我的位置」）。返回取消监听函数。 */
export function onUserLocationFix(handler: (fix: UserLocationFix) => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<UserLocationFix>).detail
    if (detail && Number.isFinite(detail.longitude) && Number.isFinite(detail.latitude)) {
      handler(detail)
    }
  }
  window.addEventListener(USER_LOCATION_EVENT, listener)
  return () => window.removeEventListener(USER_LOCATION_EVENT, listener)
}

/** 仅在浏览器已授予定位权限时返回 true，避免挂载时无故弹出授权框。 */
export async function geolocationPermissionGranted(): Promise<boolean> {
  try {
    const permissions = typeof navigator !== 'undefined' ? navigator.permissions : undefined
    if (!permissions || typeof permissions.query !== 'function') return false
    const status = await permissions.query({ name: 'geolocation' })
    return status.state === 'granted'
  } catch {
    return false
  }
}

/** 把浏览器 Geolocation 坐标整理为内部共享定位（WGS-84、6 位小数）。 */
export function readGeolocationPosition(pos: GeolocationPosition): UserLocationFix {
  const fix: UserLocationFix = {
    longitude: Number(pos.coords.longitude.toFixed(6)),
    latitude: Number(pos.coords.latitude.toFixed(6)),
    coordinateSystem: 'WGS84',
  }
  const accuracy = Number(pos.coords.accuracy)
  if (Number.isFinite(accuracy) && accuracy > 0) fix.accuracy = Math.round(accuracy)
  return fix
}

/**
 * 读取一次当前位置。
 * - enableHighAccuracy=true：优先让系统/浏览器取真实当前位置，而不是立刻返回低精度网络缓存坐标；
 * - maximumAge=0：不接受浏览器缓存的历史定位；
 * - 超时放宽到 15 秒，给桌面端系统定位服务足够时间完成一次冷启动。
 */
export function readBrowserLocationFix(timeoutMs = 15000): Promise<UserLocationFix | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(null)
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve(readGeolocationPosition(pos))
      },
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
    )
  })
}
