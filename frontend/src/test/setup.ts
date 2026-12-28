import { config } from '@vue/test-utils'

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
