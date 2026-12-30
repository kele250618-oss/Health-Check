import { describe, expect, it } from 'vitest'
import { PET_DEBUG_STORAGE_KEY, isPetDebugEnabled, resolvePetDebugEnabled } from '@/pet/debugFlag'

describe('pet debug flag: 调试面板仅开发/调试开关可见', () => {
  it('生产构建（dev=false）无论 localStorage / query 如何都关闭', () => {
    expect(isPetDebugEnabled({ dev: false, search: '?xiaoxiPetDebug=1', storageValue: '1' })).toBe(false)
    expect(isPetDebugEnabled({ dev: false })).toBe(false)
  })

  it('开发环境需显式调试开关：query 或 localStorage 或全局变量', () => {
    expect(isPetDebugEnabled({ dev: true })).toBe(false)
    expect(isPetDebugEnabled({ dev: true, search: '?xiaoxiPetDebug=1' })).toBe(true)
    expect(isPetDebugEnabled({ dev: true, search: '?foo=1&xiaoxiPetDebug=1' })).toBe(true)
    expect(isPetDebugEnabled({ dev: true, search: '?xiaoxiPetDebug=0' })).toBe(false)
    expect(isPetDebugEnabled({ dev: true, storageValue: '1' })).toBe(true)
    expect(isPetDebugEnabled({ dev: true, storageValue: '0' })).toBe(false)
    expect(isPetDebugEnabled({ dev: true, globalFlag: true })).toBe(true)
    expect(isPetDebugEnabled({ dev: true, globalFlag: false })).toBe(false)
  })

  it('resolvePetDebugEnabled 读取 window/localStorage 时安全降级（存储异常不抛错）', () => {
    const badStorage = {
      getItem: () => {
        throw new Error('blocked')
      },
    }
    expect(resolvePetDebugEnabled({ dev: true, search: '', storage: badStorage })).toBe(false)
    expect(resolvePetDebugEnabled({ dev: true, search: '?xiaoxiPetDebug=1', storage: badStorage })).toBe(true)
    const goodStorage = { getItem: (key: string) => (key === PET_DEBUG_STORAGE_KEY ? '1' : null) }
    expect(resolvePetDebugEnabled({ dev: true, search: '', storage: goodStorage })).toBe(true)
  })

  it('存储键固定，便于手工开启与 E2E 使用', () => {
    expect(PET_DEBUG_STORAGE_KEY).toBe('xiaoxi.pet.debug.v1')
  })
})
