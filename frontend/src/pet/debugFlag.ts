/**
 * 调试面板开关：仅开发/调试开关可见。
 * 生产构建（import.meta.env.DEV === false）一律关闭；开发环境需显式开启：
 * - URL 查询参数 `?xiaoxiPetDebug=1`；
 * - localStorage `xiaoxi.pet.debug.v1 = '1'`；
 * - 或 `window.__xiaoxiPetDebug = true`。
 * 开发环境还可用快捷键 Alt+Shift+P 切换（由 XiaoXiPetLiving.vue 监听）。
 */
export const PET_DEBUG_STORAGE_KEY = 'xiaoxi.pet.debug.v1'

export interface PetDebugFlagOptions {
  dev: boolean
  search?: string
  storageValue?: string | null
  globalFlag?: boolean
}

export function isPetDebugEnabled(options: PetDebugFlagOptions): boolean {
  if (!options.dev) return false
  if (options.globalFlag === true) return true
  if (options.storageValue === '1') return true
  try {
    const query = new URLSearchParams(options.search ?? '')
    if (query.get('xiaoxiPetDebug') === '1') return true
  } catch {
    // 非法 query 字符串忽略
  }
  return false
}

export interface ResolvePetDebugOptions {
  dev: boolean
  search?: string
  storage?: Pick<Storage, 'getItem'> | null
  globalFlag?: boolean
}

export function resolvePetDebugEnabled(options: ResolvePetDebugOptions): boolean {
  const search = options.search ?? (typeof window !== 'undefined' ? window.location.search : '')
  let storageValue: string | null = null
  try {
    const storage = options.storage ?? (typeof window !== 'undefined' ? window.localStorage : null)
    storageValue = storage ? storage.getItem(PET_DEBUG_STORAGE_KEY) : null
  } catch {
    storageValue = null
  }
  const globalFlag =
    options.globalFlag ?? (typeof window !== 'undefined' && (window as unknown as { __xiaoxiPetDebug?: boolean }).__xiaoxiPetDebug === true)
  return isPetDebugEnabled({ dev: options.dev, search, storageValue, globalFlag })
}
