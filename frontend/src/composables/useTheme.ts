import { getCurrentInstance, onBeforeUnmount, onMounted, readonly, ref } from 'vue'

export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'hc.theme'
export const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)'
const LIGHT_THEME_COLOR = '#F7F7F7'
const DARK_THEME_COLOR = '#101211'

const mode = ref<ThemeMode>('system')
const resolvedTheme = ref<ResolvedTheme>('light')

let initialized = false
let systemMedia: MediaQueryList | null = null
let systemListener: ((event: MediaQueryListEvent) => void) | null = null
let mountedConsumers = 0

function getStoredMode(): ThemeMode {
  try {
    if (typeof window === 'undefined') return 'system'
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY)
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw
  } catch {
    // 隐私模式或存储受限时跟随系统
  }
  return 'system'
}

function saveMode(value: ThemeMode) {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(THEME_STORAGE_KEY, value)
    }
  } catch {
    // 存储失败只影响下次访问的偏好，不阻塞 UI 切换
  }
}

function systemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'light'
  return window.matchMedia(SYSTEM_DARK_QUERY).matches ? 'dark' : 'light'
}

function resolveTheme(value: ThemeMode): ResolvedTheme {
  return value === 'system' ? systemTheme() : value
}

function syncThemeColor(theme: ResolvedTheme) {
  if (typeof document === 'undefined') return
  try {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (!meta) {
      meta = document.createElement('meta')
      meta.name = 'theme-color'
      document.head.appendChild(meta)
    }
    meta.setAttribute('content', theme === 'dark' ? DARK_THEME_COLOR : LIGHT_THEME_COLOR)
  } catch {
    // 没有 head 或 DOM 受限时忽略主题色同步
  }
}

function applyTheme(theme: ResolvedTheme) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.classList.toggle('dark', theme === 'dark')
  root.dataset.theme = theme
  root.style.colorScheme = theme
  syncThemeColor(theme)
}

function handleSystemThemeChange(event: MediaQueryListEvent) {
  if (mode.value !== 'system') return
  resolvedTheme.value = event.matches ? 'dark' : 'light'
  applyTheme(resolvedTheme.value)
}

function attachSystemListener() {
  if (mode.value !== 'system') return
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
  if (systemMedia) return
  systemMedia = window.matchMedia(SYSTEM_DARK_QUERY)
  systemListener = handleSystemThemeChange
  if (typeof systemMedia.addEventListener === 'function') {
    systemMedia.addEventListener('change', systemListener)
  } else {
    systemMedia.addListener?.(systemListener)
  }
}

function detachSystemListener() {
  if (!systemMedia || !systemListener) return
  if (typeof systemMedia.removeEventListener === 'function') {
    systemMedia.removeEventListener('change', systemListener)
  } else {
    systemMedia.removeListener?.(systemListener)
  }
  systemMedia = null
  systemListener = null
}

/** 应用启动时调用一次：读取偏好、应用 html.dark，并在 system 模式下订阅系统主题变化。 */
export function initializeTheme() {
  if (initialized) return
  initialized = true
  mode.value = getStoredMode()
  resolvedTheme.value = resolveTheme(mode.value)
  applyTheme(resolvedTheme.value)
  attachSystemListener()
}

export function setMode(nextMode: ThemeMode) {
  initializeTheme()
  mode.value = nextMode
  saveMode(nextMode)
  resolvedTheme.value = resolveTheme(nextMode)
  applyTheme(resolvedTheme.value)
  if (nextMode === 'system') attachSystemListener()
  else detachSystemListener()
}

export function toggleTheme() {
  initializeTheme()
  setMode(resolvedTheme.value === 'dark' ? 'light' : 'dark')
}

/** 供图表等非组件场景读取的共享响应式状态；应用入口通过 useTheme 完成主题初始化。 */
export const themeState = {
  mode: readonly(mode),
  resolvedTheme: readonly(resolvedTheme),
}

/**
 * 全局单一主题状态。
 * 组件内使用时会登记一个监听持有者，最后一个组件卸载后移除媒体查询监听，
 * 避免系统主题监听在测试或应用销毁后继续存活。
 */
export function useTheme() {
  initializeTheme()
  if (getCurrentInstance()) {
    onMounted(() => {
      mountedConsumers += 1
      attachSystemListener()
    })
    onBeforeUnmount(() => {
      mountedConsumers = Math.max(0, mountedConsumers - 1)
      if (mountedConsumers === 0) detachSystemListener()
    })
  }
  return {
    mode: readonly(mode),
    resolvedTheme: readonly(resolvedTheme),
    setMode,
    toggleTheme,
  }
}
