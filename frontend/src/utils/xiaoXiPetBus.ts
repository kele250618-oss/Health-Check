/**
 * 小析桌宠的轻量跨页面事件总线（仅前端 UI 动画反馈，不承载业务数据与接口调用）。
 * 看板/打卡/报告页面完成业务动作后广播事件，由全站挂载的小析助手接收并切换雪碧图表情。
 */
export type XiaoXiPetExternalEvent =
  | { type: 'check-in-done'; message?: string }
  | { type: 'report-ready'; message?: string }
  | { type: 'low-score'; message?: string }
  | { type: 'heavy-load'; message?: string }
  | { type: 'hydrate'; message?: string }
  | { type: 'happy'; message?: string }
  | { type: 'point-tip'; message?: string }
  | { type: 'sprint-mode'; on: boolean }

export const XIAO_XI_PET_EVENT_NAME = 'xiaoxi:pet-event'

export function emitXiaoXiPetEvent(event: XiaoXiPetExternalEvent): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return
  try {
    window.dispatchEvent(new CustomEvent(XIAO_XI_PET_EVENT_NAME, { detail: event }))
  } catch {
    // 非浏览器环境或 CustomEvent 不可用时静默忽略
  }
}

export function onXiaoXiPetEvent(handler: (event: XiaoXiPetExternalEvent) => void): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return () => {}
  }
  const listener = (raw: Event) => {
    const detail = (raw as CustomEvent<XiaoXiPetExternalEvent>).detail
    if (!detail || typeof detail !== 'object' || typeof detail.type !== 'string') return
    handler(detail)
  }
  window.addEventListener(XIAO_XI_PET_EVENT_NAME, listener)
  return () => window.removeEventListener(XIAO_XI_PET_EVENT_NAME, listener)
}