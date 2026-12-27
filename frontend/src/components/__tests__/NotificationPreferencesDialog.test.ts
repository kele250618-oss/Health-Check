import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElMessage } from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import NotificationPreferencesDialog from '@/components/NotificationPreferencesDialog.vue'

const mocks = vi.hoisted(() => ({
  getNotificationPreferences: vi.fn(),
  updateNotificationPreferences: vi.fn(),
}))

vi.mock('@/api/notification', () => ({
  getNotificationPreferences: mocks.getNotificationPreferences,
  updateNotificationPreferences: mocks.updateNotificationPreferences,
  NOTIFICATION_TYPE_LABELS: {
    SYSTEM: '系统通知',
    REPORT_PUBLISHED: '成绩发布',
    EXEMPTION_REVIEWED: '免测审核',
    MAKEUP_CREATED: '补测安排',
    EXEMPTION_SUBMITTED: '免测申请',
    GROWTH_ADJUSTMENT_REQUESTED: '计划调整',
    GROWTH_RESUME_REQUESTED: '计划恢复',
    GROWTH_REVIEW_SUBMITTED: '周报待复核',
    SCORE_APPEAL_SUBMITTED: '成绩申诉',
    SCORE_APPEAL_ACCEPTED: '申诉受理',
    SCORE_APPEAL_REJECTED: '申诉驳回',
    SCORE_APPEAL_CORRECTED: '成绩更正',
  },
}))

function preferences(overrides: Record<string, unknown> = {}) {
  return {
    dndEnabled: false,
    optionalTypes: {
      REPORT_PUBLISHED: true,
      EXEMPTION_REVIEWED: true,
      MAKEUP_CREATED: true,
    },
    mandatoryTypes: ['SYSTEM', 'EXEMPTION_SUBMITTED'],
    ...overrides,
  }
}

async function mountDialog(modelValue = true) {
  const wrapper = mount(NotificationPreferencesDialog, {
    props: { modelValue },
    global: { plugins: [ElementPlus], stubs: { teleport: true } },
  })
  await flushPromises()
  return wrapper
}

describe('通知偏好对话框', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => {} }) as never)
    mocks.getNotificationPreferences.mockReset().mockResolvedValue(preferences())
    mocks.updateNotificationPreferences.mockReset().mockImplementation(async (payload) => preferences(payload))
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('打开时加载，保存可选类型开关', async () => {
    const wrapper = await mountDialog()
    expect(mocks.getNotificationPreferences).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('免打扰')
    expect(wrapper.text()).toContain('成绩发布')
    expect(wrapper.text()).toContain('系统通知')

    const switches = wrapper.findAllComponents({ name: 'ElSwitch' })
    expect(switches.length).toBe(4)
    switches[1].vm.$emit('update:modelValue', false)
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text().includes('保存'))!.trigger('click')
    await flushPromises()

    expect(mocks.updateNotificationPreferences).toHaveBeenCalledWith({
      dndEnabled: false,
      optionalTypes: {
        REPORT_PUBLISHED: false,
        EXEMPTION_REVIEWED: true,
        MAKEUP_CREATED: true,
      },
    })
    expect(wrapper.emitted('update:modelValue')).toContainEqual([false])
  })

  it('开启免打扰后禁用可选通知并保存免打扰状态', async () => {
    const wrapper = await mountDialog()
    const switches = wrapper.findAllComponents({ name: 'ElSwitch' })
    switches[0].vm.$emit('update:modelValue', true)
    await flushPromises()
    expect(wrapper.findAllComponents({ name: 'ElSwitch' }).slice(1).every((item) => item.props('disabled'))).toBe(true)

    await wrapper.findAll('button').find((button) => button.text().includes('保存'))!.trigger('click')
    await flushPromises()
    expect(mocks.updateNotificationPreferences).toHaveBeenCalledWith({
      dndEnabled: true,
      optionalTypes: {
        REPORT_PUBLISHED: true,
        EXEMPTION_REVIEWED: true,
        MAKEUP_CREATED: true,
      },
    })
  })
})
