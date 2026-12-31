import { config } from '@vue/test-utils'

// Node 22+/26 内置的 localStorage 在未传 --localstorage-file 时为 undefined，
// 会遮蔽 jsdom 自带的实现，导致测试里的 window.localStorage.clear() 抛错。
// 仅在测试环境缺失时补一个内存 Storage，不改变生产构建与浏览器行为。
if (typeof window !== 'undefined' && typeof window.localStorage === 'undefined') {
  const store = new Map<string, string>()
  const memoryStorage: Storage = {
    get length() { return store.size },
    clear() { store.clear() },
    getItem(key: string) { return store.has(key) ? store.get(key) ?? null : null },
    key(index: number) { return Array.from(store.keys())[index] ?? null },
    removeItem(key: string) { store.delete(key) },
    setItem(key: string, value: string) { store.set(String(key), String(value)) },
  }
  try {
    Object.defineProperty(window, 'localStorage', { configurable: true, value: memoryStorage })
  } catch {
    // 环境不允许覆盖时保持原样
  }
  try {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: memoryStorage })
  } catch {
    // 环境不允许覆盖时保持原样
  }
}

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

if (!('ResizeObserver' in globalThis)) {
  ;(globalThis as unknown as { ResizeObserver: typeof ResizeObserverMock }).ResizeObserver = ResizeObserverMock
}

if (typeof window !== 'undefined') {
  if (!window.matchMedia) window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
  window.scrollTo = (() => {}) as typeof window.scrollTo
}

// jsdom 默认不提供动画帧 API；Element Plus 的 ElMessage/过渡动画依赖 rAF，
// 缺失时在测试环境销毁前后会抛出 `requestAnimationFrame is not defined` 未处理拒绝。
function rafPolyfill(callback: FrameRequestCallback): number {
  const timer = setTimeout(() => callback(Date.now()), 16)
  return timer as unknown as number
}

function cafPolyfill(handle: number): void {
  clearTimeout(handle as unknown as ReturnType<typeof setTimeout>)
}

if (typeof window !== 'undefined') {
  if (typeof window.requestAnimationFrame !== 'function') {
    window.requestAnimationFrame = rafPolyfill
  }
  if (typeof window.cancelAnimationFrame !== 'function') {
    window.cancelAnimationFrame = cafPolyfill
  }
}

if (typeof globalThis.requestAnimationFrame !== 'function') {
  globalThis.requestAnimationFrame = rafPolyfill
}

if (typeof globalThis.cancelAnimationFrame !== 'function') {
  globalThis.cancelAnimationFrame = cafPolyfill
}

// 默认不渲染真实过渡动画，避免测试中等待异步过渡
config.global.stubs = {
  transition: false,
  'transition-group': false,
}
