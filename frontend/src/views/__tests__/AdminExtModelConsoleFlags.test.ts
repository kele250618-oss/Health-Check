import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElMessage, ElMessageBox, ElSelect, ElSwitch } from 'element-plus'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import AdminExtFeatureFlags from '../admin/AdminExtFeatureFlags.vue'
import AdminExtModelConsole from '../admin/AdminExtModelConsole.vue'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import type { ExtFeatureFlag } from '@/api/ext'

const mocks = vi.hoisted(() => ({
  getFlags: vi.fn(),
  updateFlag: vi.fn(),
  getConsole: vi.fn(),
}))

vi.mock('@/api/ext', () => ({
  getExtFeatureFlags: mocks.getFlags,
  updateExtFeatureFlag: mocks.updateFlag,
  getAdminConsole: mocks.getConsole,
  createProvider: vi.fn(),
  updateProvider: vi.fn(),
  probeProvider: vi.fn(),
  setDefaultProvider: vi.fn(),
  switchRoute: vi.fn(),
  clearRoute: vi.fn(),
  updatePlaceholder: vi.fn(),
}))

vi.mock('@/api/growth', () => ({
  getModelRoute: vi.fn().mockResolvedValue({
    externalEnabled: false,
    mode: 'AUTO',
    selectedKey: null,
    currentLabel: '未配置可用模型',
    effectiveOrder: [],
    options: [],
  }),
  switchModelRoute: vi.fn(),
}))

function flagRow(overrides: Partial<ExtFeatureFlag> = {}): ExtFeatureFlag {
  return {
    id: 1,
    flagKey: 'V2_REPORT_AI',
    scopeType: 'GLOBAL',
    scopeKey: '*',
    enabled: true,
    description: '默认说明',
    updatedBy: 1,
    lockVersion: 0,
    createdAt: '2026-12-26T10:00:00',
    updatedAt: '2026-12-26T21:30:00',
    ...overrides,
  }
}

function mountFlags() {
  return mount(AdminExtFeatureFlags, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  })
}

function normalizedButtonText(text: string): string {
  return text.replace(/\s+/g, '')
}

function findButton(wrapper: ReturnType<typeof mountFlags>, label: string) {
  return wrapper.findAll('button').find((button) => normalizedButtonText(button.text()) === label)
}

async function openForm(wrapper: ReturnType<typeof mountFlags>) {
  const button = findButton(wrapper, '新增/修改开关')
  expect(button).toBeTruthy()
  await button!.trigger('click')
  await flushPromises()
}

describe('AdminExtFeatureFlags 扩展灰度开关与回退面板', () => {
  let confirmSpy: MockInstance<typeof ElMessageBox.confirm>

  beforeEach(() => {
    vi.clearAllMocks()
    document.body.innerHTML = ''
    confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
  })

  afterEach(async () => {
    // ElMessage 会创建脱离 wrapper 的全局消息节点并使用过渡动画；
    // 先主动关闭并等待 rAF/清除定时器，避免测试环境销毁后遗留未处理拒绝。
    ElMessage.closeAll()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 35))
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('加载并渲染已配置、未配置与未知 flagKey 的开关行', async () => {
    mocks.getFlags.mockResolvedValue([
      flagRow({
        id: 1,
        flagKey: 'V2_REPORT_AI',
        scopeType: 'GLOBAL',
        scopeKey: '*',
        enabled: false,
        description: '停用后回退纯规则',
        updatedBy: 7,
        updatedAt: '2026-12-26T21:30:00',
      }),
      flagRow({
        id: 2,
        flagKey: 'V2_FUTURE_FLAG',
        scopeType: 'CLASS',
        scopeKey: '12',
        enabled: true,
        description: '未知开关原样显示',
        updatedBy: 3,
        updatedAt: '2026-12-26T21:40:00',
      }),
    ])
    const wrapper = mountFlags()
    await flushPromises()

    expect(mocks.getFlags).toHaveBeenCalledTimes(1)
    const text = wrapper.text()
    expect(text).toContain('灰度开关与回退')
    expect(text).toContain('分层报告 AI 解读')
    expect(text).toContain('综合素质评价')
    expect(text).toContain('FITT-VP 运动处方')
    expect(text).toContain('营养参考')
    expect(text).toContain('附近运动场所')
    for (const flagKey of ['V2_REPORT_AI', 'V2_QUALITY_EVAL', 'V2_PRESCRIPTION', 'V2_NUTRITION', 'V2_VENUE']) {
      expect(text).toContain(flagKey)
    }
    expect(text).toContain('未配置（默认启用）')
    expect(text).toContain('V2_FUTURE_FLAG')
    expect(text).toContain('未登记开关')
    expect(text).toContain('CLASS:12')
    expect(text).toContain('优先于 GLOBAL')
    expect(text).toContain('已停用（回退纯规则）')
    expect(text).toContain('停用后回退纯规则')
    expect(text).toContain('用户 #7')
    expect(text).toContain('2026-12-26 21:30')
    expect(text).toContain('灰度说明')
    const helpLabels = wrapper.findAll('.page-help').map((item) => item.attributes('aria-label') || '')
    expect(helpLabels.some((label) => label.includes('系统不提供删除开关接口'))).toBe(true)
    wrapper.unmount()
  })

  it('GLOBAL 保存提交 scopeType=GLOBAL 且 scopeKey=*，成功后重新加载列表', async () => {
    const saved = flagRow({
      flagKey: 'V2_NUTRITION',
      scopeType: 'GLOBAL',
      scopeKey: '*',
      enabled: true,
      description: '灰度验证说明',
    })
    mocks.getFlags.mockResolvedValueOnce([]).mockResolvedValueOnce([saved])
    mocks.updateFlag.mockResolvedValue(saved)

    const wrapper = mountFlags()
    await flushPromises()
    await openForm(wrapper)

    const selects = wrapper.findAllComponents(ElSelect)
    expect(selects).toHaveLength(2)
    selects[0].vm.$emit('update:modelValue', 'V2_NUTRITION')
    await flushPromises()
    await wrapper.find('textarea').setValue('灰度验证说明')
    await flushPromises()

    const saveButton = findButton(wrapper, '保存开关')
    expect(saveButton).toBeTruthy()
    await saveButton!.trigger('click')
    await flushPromises()

    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(mocks.updateFlag).toHaveBeenCalledWith('V2_NUTRITION', {
      scopeType: 'GLOBAL',
      scopeKey: '*',
      enabled: true,
      description: '灰度验证说明',
    })
    expect(mocks.getFlags).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('V2_NUTRITION')
    wrapper.unmount()
  })

  it('CLASS 非法 scopeKey 在前端被校验且不提交', async () => {
    mocks.getFlags.mockResolvedValue([])
    const wrapper = mountFlags()
    await flushPromises()
    await openForm(wrapper)

    const selects = wrapper.findAllComponents(ElSelect)
    selects[0].vm.$emit('update:modelValue', 'V2_PRESCRIPTION')
    selects[1].vm.$emit('update:modelValue', 'CLASS')
    await flushPromises()

    const scopeInput = wrapper.find('input[placeholder="例如 1"]')
    expect(scopeInput.exists()).toBe(true)
    for (const invalid of ['abc', '0', '-3', '1.5', '']) {
      await scopeInput.setValue(invalid)
      await flushPromises()
      const saveButton = findButton(wrapper, '保存开关')
      await saveButton!.trigger('click')
      await flushPromises()
      expect(wrapper.get('[role="alert"]').text()).toContain('正整数')
    }
    expect(mocks.updateFlag).not.toHaveBeenCalled()
    expect(confirmSpy).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('停用开关作为回退，提交 enabled=false', async () => {
    const enabledRow = flagRow({ enabled: true, description: '原说明' })
    mocks.getFlags.mockResolvedValueOnce([enabledRow]).mockResolvedValueOnce([{ ...enabledRow, enabled: false }])
    mocks.updateFlag.mockResolvedValue({ ...enabledRow, enabled: false })

    const wrapper = mountFlags()
    await flushPromises()
    const editButton = findButton(wrapper, '编辑/回退')
    expect(editButton).toBeTruthy()
    await editButton!.trigger('click')
    await flushPromises()

    const switchComponent = wrapper.findComponent(ElSwitch)
    switchComponent.vm.$emit('update:modelValue', false)
    await flushPromises()
    const saveButton = findButton(wrapper, '保存开关')
    await saveButton!.trigger('click')
    await flushPromises()

    expect(String(confirmSpy.mock.calls[0][0])).toContain('停用（回退纯规则）')
    expect(mocks.updateFlag).toHaveBeenCalledWith('V2_REPORT_AI', {
      scopeType: 'GLOBAL',
      scopeKey: '*',
      enabled: false,
      description: '原说明',
    })
    expect(wrapper.text()).toContain('已停用（回退纯规则）')
    wrapper.unmount()
  })

  it('加载返回 403 时展示权限不足状态且禁用新增入口', async () => {
    mocks.getFlags.mockRejectedValue(new ApiError(403, 'FORBIDDEN', '该接口仅面向管理员'))
    const wrapper = mountFlags()
    await flushPromises()

    expect(wrapper.text()).toContain('无权限查看灰度开关')
    expect(wrapper.text()).toContain('权限不足')
    expect(wrapper.text()).toContain('该接口仅面向管理员')
    const createButton = findButton(wrapper, '新增/修改开关')
    expect(createButton?.attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('保存返回 403 时展示权限不足而非成功', async () => {
    mocks.getFlags.mockResolvedValue([flagRow()])
    mocks.updateFlag.mockRejectedValue(new ApiError(403, 'FORBIDDEN', '无权限执行该操作'))
    const wrapper = mountFlags()
    await flushPromises()
    await openForm(wrapper)
    const saveButton = findButton(wrapper, '保存开关')
    await saveButton!.trigger('click')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('权限不足')
    expect(wrapper.text()).not.toContain('灰度开关已保存')
    expect(mocks.getFlags).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('保存返回 422 时展示参数校验错误', async () => {
    mocks.getFlags.mockResolvedValue([flagRow()])
    mocks.updateFlag.mockRejectedValue(
      new ApiError(422, 'INVALID_FLAG_SCOPE', '作用域仅支持 GLOBAL/CLASS', [
        { field: 'scopeType', message: '作用域仅支持 GLOBAL/CLASS' },
      ]),
    )
    const wrapper = mountFlags()
    await flushPromises()
    await openForm(wrapper)
    const saveButton = findButton(wrapper, '保存开关')
    await saveButton!.trigger('click')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('参数校验失败')
    expect(wrapper.get('[role="alert"]').text()).toContain('作用域仅支持 GLOBAL/CLASS')
    wrapper.unmount()
  })

  it('管理控制台在既有管理员路由页面中挂载「灰度开关与回退」区域', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    useAuthStore().user = { id: 1, login: 'admin', displayName: '系统管理员', role: 'ADMIN' }
    mocks.getConsole.mockResolvedValue({
      providers: [],
      routes: [],
      activeSummary: '',
      switchLogs: [],
      auditLogs: [],
      placeholders: [],
      amapConfigured: false,
    })
    mocks.getFlags.mockResolvedValue([])
    const wrapper = mount(AdminExtModelConsole, {
      global: { plugins: [pinia, ElementPlus] },
      attachTo: document.body,
    })
    await flushPromises()

    expect(wrapper.text()).toContain('模型接入与切换控制台')
    expect(wrapper.text()).toContain('灰度开关与回退')
    expect(wrapper.text()).toContain('占位图说明')
    expect(wrapper.html()).toContain('冲突仅提示，以规则层为准')
    expect(wrapper.text()).not.toContain('图片三态为')
    expect(mocks.getConsole).toHaveBeenCalledTimes(1)
    expect(mocks.getFlags).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('测试环境提供 requestAnimationFrame / cancelAnimationFrame，避免 ElMessage 清理时未处理拒绝', async () => {
    expect(typeof window.requestAnimationFrame).toBe('function')
    expect(typeof window.cancelAnimationFrame).toBe('function')
    expect(typeof globalThis.requestAnimationFrame).toBe('function')
    expect(typeof globalThis.cancelAnimationFrame).toBe('function')

    const frameTime = await new Promise<number>((resolve) => {
      window.requestAnimationFrame((time) => resolve(time))
    })
    expect(typeof frameTime).toBe('number')

    const callback = vi.fn()
    const handle = window.requestAnimationFrame(callback)
    expect(typeof handle).toBe('number')
    window.cancelAnimationFrame(handle)
    await new Promise((resolve) => setTimeout(resolve, 35))
    expect(callback).not.toHaveBeenCalled()
  })

  it('加载网络失败时展示可重试状态，点击重试后恢复列表', async () => {
    mocks.getFlags
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', '无法连接服务器，请确认后端服务已启动'))
      .mockResolvedValueOnce([flagRow({ description: '重试后加载成功' })])
    const wrapper = mountFlags()
    await flushPromises()

    expect(wrapper.text()).toContain('灰度开关加载失败')
    expect(wrapper.text()).toContain('网络连接失败')
    expect(wrapper.text()).toContain('无法连接服务器')
    const retryButton = findButton(wrapper, '重试加载')
    expect(retryButton).toBeTruthy()
    await retryButton!.trigger('click')
    await flushPromises()

    expect(mocks.getFlags).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('V2_REPORT_AI')
    expect(wrapper.text()).toContain('重试后加载成功')
    wrapper.unmount()
  })
})
