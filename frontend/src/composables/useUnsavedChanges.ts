import { onBeforeUnmount, toValue, type MaybeRefOrGetter } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { ElMessageBox } from 'element-plus'

export interface UnsavedChangesOptions {
  /** 当前是否存在未保存修改（只读/已保存/提交成功后应为 false）。 */
  isDirty: MaybeRefOrGetter<boolean>
  title?: MaybeRefOrGetter<string>
  message?: MaybeRefOrGetter<string>
  confirmButtonText?: string
  cancelButtonText?: string
  /** 测试或特殊场景可关闭浏览器 beforeunload 监听。 */
  browserPrompt?: boolean
}

export interface UnsavedChangesController {
  /** 已保存并即将跳转时调用，避免保存成功后的正常跳转仍被拦截。 */
  markSaved: () => void
  /** 重置拦截状态（例如继续编辑或外部取消了跳转后）。 */
  resetGuard: () => void
}

const DEFAULT_TITLE = '有未保存的修改'
const DEFAULT_MESSAGE = '当前内容还没有保存，离开后修改将丢失。是否放弃修改并离开？'

/**
 * 复杂编辑页面的未保存离开保护：
 * - 路由离开时弹确认（继续编辑 / 放弃修改），取消则留在当前页；
 * - 浏览器刷新/关闭通过 beforeunload 提示；
 * - 组件卸载时移除 beforeunload 监听；
 * - 不修改页面表单状态，也不主动保存。
 */
export function useUnsavedChanges(options: UnsavedChangesOptions): UnsavedChangesController {
  let saved = false
  let discardApproved = false
  function hasUnsavedChanges(): boolean {
    return !saved && Boolean(toValue(options.isDirty))
  }

  function handleBeforeUnload(event: BeforeUnloadEvent) {
    if (!hasUnsavedChanges()) return
    event.preventDefault()
    // 兼容旧版浏览器触发提示
    event.returnValue = ''
  }

  if (options.browserPrompt !== false && typeof window !== 'undefined') {
    window.addEventListener('beforeunload', handleBeforeUnload)
  }

  onBeforeUnmount(() => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', handleBeforeUnload)
    }
  })

  onBeforeRouteLeave(async () => {
    if (!hasUnsavedChanges() || discardApproved) return true
    try {
      await ElMessageBox.confirm(toValue(options.message) ?? DEFAULT_MESSAGE, toValue(options.title) ?? DEFAULT_TITLE, {
        confirmButtonText: options.confirmButtonText ?? '放弃修改',
        cancelButtonText: options.cancelButtonText ?? '继续编辑',
        type: 'warning',
        distinguishCancelAndClose: true,
      })
      discardApproved = true
      return true
    } catch {
      return false
    }
  })

  return {
    markSaved() {
      saved = true
      discardApproved = true
    },
    resetGuard() {
      saved = false
      discardApproved = false
    },
  }
}