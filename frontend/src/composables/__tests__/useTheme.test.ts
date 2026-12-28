import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type ThemeModule = typeof import('@/composables/useTheme')

const originalMatchMedia = window.matchMedia
let media: ReturnType<typeof installMatchMedia>

function installMatchMedia(initialDark: boolean) {
  let dark = initialDark
  const listeners = new Set<(event: MediaQueryListEvent) => void>()
  const removeEventListener = vi.fn((type: string, listener: (event: MediaQueryListEvent) => void) => {
    if (type === 'change') listeners.delete(listener)
  })
  const mql = {
    get matches() {
      return dark
    },
    media: '(prefers-color-scheme: dark)',
    onchange: null,
    addEventListener: vi.fn((type: string, listener: (event: MediaQueryListEvent) => void) => {
      if (type === 'change') listeners.add(listener)
    }),
    removeEventListener,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  } as unknown as MediaQueryList
  window.matchMedia = vi.fn(() => mql) as unknown as typeof window.matchMedia
  return {
    mql,
    removeEventListener,
    listenerCount: () => listeners.size,
    setDark(value: boolean) {
      dark = value
      for (const listener of listeners) {
        listener({ matches: value, media: '(prefers-color-scheme: dark)' } as MediaQueryListEvent)
      }
    },
  }
}

function resetDocumentTheme() {
  const root = document.documentElement
  root.classList.remove('dark')
  root.removeAttribute('data-theme')
  root.style.removeProperty('color-scheme')
  document.querySelector('meta[name="theme-color"]')?.remove()
}

async function loadTheme(): Promise<ThemeModule> {
  return import('@/composables/useTheme')
}

describe('useTheme 主题状态与持久化', () => {
  beforeEach(() => {
    vi.resetModules()
    window.localStorage.clear()
    resetDocumentTheme()
  })

  afterEach(() => {
    window.matchMedia = originalMatchMedia
    resetDocumentTheme()
    vi.restoreAllMocks()
  })

  it('默认跟随系统：首次访问按 prefers-color-scheme 解析并同步 html 与 meta', async () => {
    media = installMatchMedia(true)
    const theme = await loadTheme()
    const { mode, resolvedTheme } = theme.useTheme()

    expect(mode.value).toBe('system')
    expect(resolvedTheme.value).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(document.documentElement.style.colorScheme).toBe('dark')
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#101211')
    expect(window.localStorage.getItem('hc.theme')).toBeNull()
  })

  it('toggleTheme 在浅色/深色间切换并把用户选择写入 hc.theme', async () => {
    media = installMatchMedia(false)
    const theme = await loadTheme()
    const { mode, resolvedTheme, toggleTheme } = theme.useTheme()

    expect(resolvedTheme.value).toBe('light')
    toggleTheme()
    expect(mode.value).toBe('dark')
    expect(resolvedTheme.value).toBe('dark')
    expect(window.localStorage.getItem('hc.theme')).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#101211')

    toggleTheme()
    expect(mode.value).toBe('light')
    expect(resolvedTheme.value).toBe('light')
    expect(window.localStorage.getItem('hc.theme')).toBe('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#F7F7F7')
  })

  it('system 模式监听系统媒体变化；最后一个组件卸载后移除监听', async () => {
    media = installMatchMedia(false)
    const theme = await loadTheme()
    const Probe = defineComponent({
      setup() {
        theme.useTheme()
        return () => h('div')
      },
    })
    const wrapper = mount(Probe)
    await nextTick()
    expect(media.listenerCount()).toBe(1)

    media.setDark(true)
    await nextTick()
    expect(theme.themeState.resolvedTheme.value).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    media.setDark(false)
    await nextTick()
    expect(theme.themeState.resolvedTheme.value).toBe('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)

    wrapper.unmount()
    expect(media.listenerCount()).toBe(0)
    expect(media.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function))
  })

  it('已有持久化选择时优先于系统偏好', async () => {
    window.localStorage.setItem('hc.theme', 'dark')
    media = installMatchMedia(false)
    const theme = await loadTheme()
    const { mode, resolvedTheme } = theme.useTheme()

    expect(mode.value).toBe('dark')
    expect(resolvedTheme.value).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('localStorage 读写受限时切换主题仍不抛错', async () => {
    media = installMatchMedia(false)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage denied')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage denied')
    })
    const theme = await loadTheme()
    const { resolvedTheme, toggleTheme } = theme.useTheme()

    expect(() => toggleTheme()).not.toThrow()
    expect(resolvedTheme.value).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })
})
