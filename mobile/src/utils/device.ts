import type { ClientType } from '@/types/api'

/**
 * 本机设备标识：首次使用时随机生成并持久化到本地存储，仅用于 Refresh Token 设备维度撤销。
 * 不使用任何真实设备硬件标识，也不包含个人信息。
 */
const DEVICE_ID_KEY = 'fitinsight.deviceId'

function randomSegment(): string {
  return Math.random().toString(36).slice(2, 10)
}

function generateDeviceId(): string {
  // 形如 mob-m4x2k9-a1b2c3d4-e5f6g7h8，长度约 30，满足后端 ≤80 的限制
  return `mob-${Date.now().toString(36)}-${randomSegment()}-${randomSegment()}`
}

export function getDeviceId(): string {
  try {
    const stored: unknown = uni.getStorageSync(DEVICE_ID_KEY)
    if (typeof stored === 'string' && stored.trim().length >= 8) {
      return stored.trim()
    }
  } catch {
    // 读取失败时重新生成
  }
  const generated = generateDeviceId()
  try {
    uni.setStorageSync(DEVICE_ID_KEY, generated)
  } catch {
    // 存储不可用时仍返回本次生成的标识
  }
  return generated
}

/**
 * 登录时上报的客户端类型：H5 用 "H5"，微信小程序用 "WECHAT_MINI"。
 * 通过运行环境是否存在 window/document 判断，避免依赖构建期条件编译。
 */
export function detectClientType(): ClientType {
  const isH5 = typeof window !== 'undefined' && typeof document !== 'undefined'
  return isH5 ? 'H5' : 'WECHAT_MINI'
}
