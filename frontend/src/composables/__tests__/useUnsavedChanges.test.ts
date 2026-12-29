import { defineComponent, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  guard: null as null | (() => Promise<boolean> | boolean),
  confirm: vi.fn(),
}))

vi.mock('vue-router', () => ({
  onBeforeRouteLeave: (guard: () => Promise<boolean> | boolean) => {
    mocks.guard = guard
  },
}))

vi.mock('element-plus', () => ({
  ElMessageBox: {
    confirm: mocks.confirm,
  },
}))

import { useUnsavedChanges } from '@/composables/useUnsavedChanges'

function mountHarness() {
  const dirty = ref(true)
  let controller!: ReturnType<typeof useUnsavedChanges>
  const wrapper = mount(
    defineComponent({
      setup() {
        controller = useUnsavedChanges({
          isDirty: dirty,
          title: '离开页面？',
          message: '未保存的调整将丢失',
        })
        return () => null
      },
    }),
  )
  return {
    wrapper,
    dirty,
    controller,
    getGuard: () => mocks.guard,
  }
}

describe('useUnsavedChanges 未保存离开保护', () => {
  beforeEach(() => {
    mocks.guard = null
    mocks.confirm.mockReset()
  })

  it('未变脏时不拦截，也不弹确认框', async () => {
    const dirty = ref(false)
    mount(
      defineComponent({
        setup() {
          useUnsavedChanges({ isDirty: dirty })
          return () => null
        },
      }),
    )
    await expect(mocks.guard?.()).resolves.toBe(true)
    expect(mocks.confirm).not.toHaveBeenCalled()
  })

  it('脏状态下取消离开返回 false，确认放弃返回 true', async () => {
    const harness = mountHarness()
    mocks.confirm.mockRejectedValueOnce(new Error('cancel'))
    await expect(mocks.guard?.()).resolves.toBe(false)
    expect(mocks.confirm).toHaveBeenCalledWith('未保存的调整将丢失', '离开页面？', {
      confirmButtonText: '放弃修改',
      cancelButtonText: '继续编辑',
      type: 'warning',
      distinguishCancelAndClose: true,
    })

    mocks.confirm.mockResolvedValueOnce('confirm')
    await expect(mocks.guard?.()).resolves.toBe(true)
    // 已同意放弃本次离开后，不再重复弹窗
    await expect(mocks.guard?.()).resolves.toBe(true)
    expect(mocks.confirm).toHaveBeenCalledTimes(2)
    harness.wrapper.unmount()
  })

  it('markSaved 后放行；resetGuard 后重新启用保护', async () => {
    const harness = mountHarness()
    harness.controller.markSaved()
    await expect(mocks.guard?.()).resolves.toBe(true)
    expect(mocks.confirm).not.toHaveBeenCalled()

    harness.controller.resetGuard()
    mocks.confirm.mockRejectedValueOnce(new Error('cancel'))
    await expect(mocks.guard?.()).resolves.toBe(false)
    harness.wrapper.unmount()
  })

  it('脏状态下 beforeunload 设置 preventDefault 与 returnValue；卸载后不再拦截', async () => {
    const harness = mountHarness()
    const event = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)

    harness.dirty.value = false
    const cleanEvent = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent
    window.dispatchEvent(cleanEvent)
    expect(cleanEvent.defaultPrevented).toBe(false)

    harness.dirty.value = true
    harness.wrapper.unmount()
    await nextTick()
    const afterUnmount = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent
    window.dispatchEvent(afterUnmount)
    expect(afterUnmount.defaultPrevented).toBe(false)
  })
})