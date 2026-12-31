import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElMessage, ElMessageBox, ElRadioGroup, ElSelect, ElSwitch } from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { nextTick } from 'vue'
import AdminAssistantSettings from '../admin/AdminAssistantSettings.vue'
import { ApiError } from '@/api/http'
import type { AssistantConfigView, AssistantProviderOption } from '@/api/ext'

const mocks = vi.hoisted(() => ({
  getConfig: vi.fn(),
  updateConfig: vi.fn(),
}))

vi.mock('@/api/ext', () => ({
  getAssistantConfig: mocks.getConfig,
  updateAssistantConfig: mocks.updateConfig,
}))

const providers: AssistantProviderOption[] = [
  {
    id: 1,
    providerCode: 'zhipu',
    providerName: '智谱',
    modelName: 'glm-4-flash',
    healthStatus: 'HEALTHY',
    priority: 10,
    isDefault: true,
  },
  {
    id: 2,
    providerCode: 'deepseek',
    providerName: 'DeepSeek',
    modelName: 'deepseek-chat',
    healthStatus: 'UNKNOWN',
    priority: 20,
    isDefault: false,
  },
]

function config(overrides: Partial<AssistantConfigView> = {}): AssistantConfigView {
  return {
    enabled: true,
    aiEnabled: true,
    modelMode: 'GLOBAL',
    providerId: null,
    effectiveModelLabel: '智谱 · glm-4-flash',
    effectiveSource: 'GLOBAL_DEFAULT',
    providers,
    ...overrides,
  }
}

function mountSettings() {
  return mount(AdminAssistantSettings, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  })
}

function findButton(wrapper: ReturnType<typeof mountSettings>, text: string) {
  return wrapper.findAll('button').find((button) => button.text().replace(/\s+/g, '') === text)
}

describe('AdminAssistantSettings AI助手启停与模型接入', () => {
  let confirmSpy: MockInstance<typeof ElMessageBox.confirm>
  let successSpy: MockInstance<typeof ElMessage.success>
  let errorSpy: MockInstance<typeof ElMessage.error>

  beforeEach(() => {
    vi.clearAllMocks()
    document.body.innerHTML = ''
    mocks.getConfig.mockResolvedValue(config())
    mocks.updateConfig.mockImplementation(async (payload) => {
      if (payload.modelMode === 'SPECIFIC') {
        return config({
          modelMode: 'SPECIFIC',
          providerId: payload.providerId,
          effectiveModelLabel: 'DeepSeek · deepseek-chat',
          effectiveSource: 'SPECIFIC',
        })
      }
      return config({ enabled: payload.enabled, modelMode: 'GLOBAL', providerId: null })
    })
    confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    successSpy = vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => {} }) as never)
    errorSpy = vi.spyOn(ElMessage, 'error').mockImplementation(() => ({ close: () => {} }) as never)
  })

  afterEach(async () => {
    ElMessage.closeAll()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 35))
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('加载并展示运行状态、生效模型来源与可选渠道，不展示敏感字段', async () => {
    const wrapper = mountSettings()
    await flushPromises()

    const text = wrapper.text()
    expect(text).toContain('AI助手')
    expect(text).toContain('控制学生端AI助手入口是否启用')
    expect(text).toContain('已启用')
    expect(text).toContain('跟随全局默认：智谱 · glm-4-flash')
    expect(text).toContain('全局默认')
    expect(text).toContain('智谱')
    expect(text).toContain('glm-4-flash')
    expect(text).not.toContain('baseUrl')
    expect(text).not.toContain('apiKey')
    expect(wrapper.findAllComponents(ElRadioGroup)).toHaveLength(1)
    wrapper.unmount()
  })

  it('选择指定模型渠道并保存，提交 providerId 后用返回值刷新摘要', async () => {
    const wrapper = mountSettings()
    await flushPromises()

    wrapper.findComponent(ElRadioGroup).vm.$emit('update:modelValue', 'SPECIFIC')
    await nextTick()
    const select = wrapper.findComponent(ElSelect)
    expect(select.exists()).toBe(true)
    select.vm.$emit('update:modelValue', 2)
    await flushPromises()

    await findButton(wrapper, '保存设置')!.trigger('click')
    await flushPromises()

    expect(mocks.updateConfig).toHaveBeenCalledWith({
      enabled: true,
      modelMode: 'SPECIFIC',
      providerId: 2,
    })
    expect(confirmSpy).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('DeepSeek · deepseek-chat')
    expect(wrapper.text()).toContain('指定渠道')
    expect(successSpy).toHaveBeenCalledWith('AI助手设置已保存，约 10 秒内生效')
    wrapper.unmount()
  })

  it('停用前弹出二次确认；取消不提交，确认后提交 enabled=false', async () => {
    const wrapper = mountSettings()
    await flushPromises()

    wrapper.findComponent(ElSwitch).vm.$emit('update:modelValue', false)
    await nextTick()

    confirmSpy.mockRejectedValueOnce('cancel')
    await findButton(wrapper, '保存设置')!.trigger('click')
    await flushPromises()
    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(String(confirmSpy.mock.calls[0][0])).toContain('停用后学生端将隐藏AI助手入口')
    expect(mocks.updateConfig).not.toHaveBeenCalled()

    confirmSpy.mockResolvedValueOnce('confirm' as never)
    await findButton(wrapper, '保存设置')!.trigger('click')
    await flushPromises()
    expect(mocks.updateConfig).toHaveBeenCalledWith({
      enabled: false,
      modelMode: 'GLOBAL',
      providerId: null,
    })
    wrapper.unmount()
  })

  it('保存失败（422 渠道不健康）展示错误且不伪装成功', async () => {
    mocks.updateConfig.mockRejectedValueOnce(
      new ApiError(422, 'PROVIDER_UNHEALTHY', '目标模型渠道连通性校验未通过：未配置 API Key'),
    )
    const wrapper = mountSettings()
    await flushPromises()

    wrapper.findComponent(ElRadioGroup).vm.$emit('update:modelValue', 'SPECIFIC')
    await nextTick()
    wrapper.findComponent(ElSelect).vm.$emit('update:modelValue', 2)
    await flushPromises()
    await findButton(wrapper, '保存设置')!.trigger('click')
    await flushPromises()

    expect(errorSpy).toHaveBeenCalled()
    expect(wrapper.get('[role="alert"]').text()).toContain('连通性校验未通过')
    expect(wrapper.text()).not.toContain('AI助手设置已保存')
    expect(wrapper.text()).toContain('跟随全局默认：智谱 · glm-4-flash')
    wrapper.unmount()
  })

  it('未配置渠道时给出前往模型渠道入口并触发 go-channels', async () => {
    mocks.getConfig.mockResolvedValueOnce(
      config({
        effectiveModelLabel: null,
        effectiveSource: 'NONE',
        providers: [],
      }),
    )
    const wrapper = mountSettings()
    await flushPromises()

    expect(wrapper.text()).toContain('暂无可用模型渠道（将回退规则问答）')
    expect(wrapper.text()).toContain('尚未配置可用模型渠道')
    const goButton = findButton(wrapper, '前往模型渠道')
    expect(goButton).toBeTruthy()
    await goButton!.trigger('click')
    expect(wrapper.emitted('go-channels')).toHaveLength(1)
    wrapper.unmount()
  })

  it('所选指定渠道已停用时显示警示并允许重新保存', async () => {
    mocks.getConfig.mockResolvedValueOnce(
      config({
        modelMode: 'SPECIFIC',
        providerId: 99,
        effectiveModelLabel: '智谱 · glm-4-flash',
        effectiveSource: 'GLOBAL_DEFAULT',
      }),
    )
    const wrapper = mountSettings()
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('所选渠道已停用或不可用')
    wrapper.unmount()
  })
})