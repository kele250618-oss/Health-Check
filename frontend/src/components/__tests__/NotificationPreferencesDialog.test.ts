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
    dndStartTime: null,
    dndEndTime: null,
    dndActive: false,
    optionalTypes: {
      REPORT_PUBLISHED: true,
      EXEMPTION_REVIEWED: true,
      MAKEUP_CREATED: true,
    },
    mandatoryTypes: ['SYSTEM', 'EXEMPTION_SUBMITTED'],
    channels: { IN_APP: true, EMAIL: false, SMS: false, WECHAT: false },
    availableChannels: ['IN_APP'],
    unavailableChannels: ['EMAIL', 'SMS', 'WECHAT'],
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

function switchByLabel(wrapper: ReturnType<typeof mount>, label: string) {
  const found = wrapper
    .findAllComponents({ name: 'ElSwitch' })
    .find((candidate) => candidate.props('ariaLabel') === label)
  if (!found) throw new Error(`找不到开关：${label}`)
  return found
}

async function setSwitch(wrapper: ReturnType<typeof mount>, label: string, value: boolean) {
  await switchByLabel(wrapper, label).vm.$emit('update:modelValue', value)
  await flushPromises()
}

function timePickers(wrapper: ReturnType<typeof mount>) {
  return wrapper.findAllComponents({ name: 'ElTimePicker' })
}

function saveButton(wrapper: ReturnType<typeof mount>) {
  const found = wrapper.findAll('button').find((button) => button.text().includes('保存'))
  if (!found) throw new Error('找不到保存按钮')
  return found
}

function saveButtonDisabled(wrapper: ReturnType<typeof mount>) {
  return (saveButton(wrapper).element as HTMLButtonElement).disabled
}

describe('通知偏好对话框', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => {} }) as never)
    mocks.getNotificationPreferences.mockReset().mockResolvedValue(preferences())
    mocks.updateNotificationPreferences
      .mockReset()
      .mockImplementation(async (payload) => preferences(payload))
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('打开时加载，保存可选类型开关和渠道偏好', async () => {
    const wrapper = await mountDialog()
    expect(mocks.getNotificationPreferences).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('免打扰')
    expect(wrapper.text()).toContain('成绩发布')
    expect(wrapper.text()).toContain('系统通知')
    expect(wrapper.text()).toContain('接收渠道')
    expect(wrapper.text()).toContain('站内')
    expect(timePickers(wrapper)).toHaveLength(0)

    const switches = wrapper.findAllComponents({ name: 'ElSwitch' })
    expect(switches).toHaveLength(8)
    await setSwitch(wrapper, '接收成绩发布', false)
    await saveButton(wrapper).trigger('click')
    await flushPromises()

    expect(mocks.updateNotificationPreferences).toHaveBeenCalledWith({
      dndEnabled: false,
      dndStartTime: null,
      dndEndTime: null,
      optionalTypes: {
        REPORT_PUBLISHED: false,
        EXEMPTION_REVIEWED: true,
        MAKEUP_CREATED: true,
      },
      channels: { IN_APP: true, EMAIL: false, SMS: false, WECHAT: false },
    })
    expect(wrapper.emitted('update:modelValue')).toContainEqual([false])
  })

  it('开启免打扰后显示时段选择、禁用可选类型，并提示全天生效', async () => {
    const wrapper = await mountDialog()
    await setSwitch(wrapper, '免打扰', true)

    expect(timePickers(wrapper)).toHaveLength(2)
    expect(switchByLabel(wrapper, '接收成绩发布').props('disabled')).toBe(true)
    expect(switchByLabel(wrapper, '邮件渠道').props('disabled')).toBeFalsy()
    expect(wrapper.text()).toContain('未填写起止时间')
    expect(wrapper.text()).toContain('全天生效')

    await saveButton(wrapper).trigger('click')
    await flushPromises()

    expect(mocks.updateNotificationPreferences).toHaveBeenCalledWith({
      dndEnabled: true,
      dndStartTime: null,
      dndEndTime: null,
      optionalTypes: {
        REPORT_PUBLISHED: true,
        EXEMPTION_REVIEWED: true,
        MAKEUP_CREATED: true,
      },
      channels: { IN_APP: true, EMAIL: false, SMS: false, WECHAT: false },
    })
  })

  it('加载 HH:mm 格式的时段与免打扰生效状态，并保存调整后的时段', async () => {
    mocks.getNotificationPreferences.mockResolvedValue(
      preferences({
        dndEnabled: true,
        dndStartTime: '22:00',
        dndEndTime: '07:00',
        dndActive: true,
      }),
    )
    const wrapper = await mountDialog()
    expect(wrapper.text()).toContain('免打扰生效中')
    expect(wrapper.text()).toContain('当前处于免打扰时段')
    expect(wrapper.text()).toContain('跨午夜')

    const pickers = timePickers(wrapper)
    expect(pickers).toHaveLength(2)
    expect(pickers[0].props('format')).toBe('HH:mm')
    expect(pickers[0].props('valueFormat')).toBe('HH:mm')
    expect(pickers[0].props('clearable')).toBe(true)
    expect(pickers[0].props('modelValue')).toBe('22:00')
    expect(pickers[1].props('valueFormat')).toBe('HH:mm')
    expect(pickers[1].props('clearable')).toBe(true)
    expect(pickers[1].props('modelValue')).toBe('07:00')

    await pickers[0].vm.$emit('update:modelValue', '23:15')
    await pickers[1].vm.$emit('update:modelValue', '06:45')
    await flushPromises()
    expect(wrapper.text()).toContain('23:15')
    expect(wrapper.text()).toContain('06:45')

    await saveButton(wrapper).trigger('click')
    await flushPromises()

    expect(mocks.updateNotificationPreferences).toHaveBeenCalledWith(
      expect.objectContaining({
        dndEnabled: true,
        dndStartTime: '23:15',
        dndEndTime: '06:45',
      }),
    )
  })

  it('只填写一端免打扰时间时提示并阻止保存，关闭免打扰也不放行', async () => {
    const wrapper = await mountDialog()
    await setSwitch(wrapper, '免打扰', true)
    const pickers = timePickers(wrapper)
    await pickers[0].vm.$emit('update:modelValue', '22:00')
    await flushPromises()

    expect(wrapper.text()).toContain('请同时填写开始时间和结束时间')
    expect(saveButtonDisabled(wrapper)).toBe(true)
    await saveButton(wrapper).trigger('click')
    await flushPromises()
    expect(mocks.updateNotificationPreferences).not.toHaveBeenCalled()

    await setSwitch(wrapper, '免打扰', false)
    expect(timePickers(wrapper)).toHaveLength(0)
    expect(wrapper.text()).toContain('请开启免打扰后补全或清空')
    expect(saveButtonDisabled(wrapper)).toBe(true)
    await saveButton(wrapper).trigger('click')
    await flushPromises()
    expect(mocks.updateNotificationPreferences).not.toHaveBeenCalled()

    await setSwitch(wrapper, '免打扰', true)
    const reopenedPickers = timePickers(wrapper)
    expect(reopenedPickers[0].props('modelValue')).toBe('22:00')
    await reopenedPickers[1].vm.$emit('update:modelValue', '23:00')
    await flushPromises()
    expect(saveButtonDisabled(wrapper)).toBe(false)
    await saveButton(wrapper).trigger('click')
    await flushPromises()

    expect(mocks.updateNotificationPreferences).toHaveBeenCalledWith(
      expect.objectContaining({
        dndEnabled: true,
        dndStartTime: '22:00',
        dndEndTime: '23:00',
      }),
    )
  })

  it('关闭免打扰时保留已设置的时段，不把孤立时间静默丢弃', async () => {
    mocks.getNotificationPreferences.mockResolvedValue(
      preferences({
        dndEnabled: true,
        dndStartTime: '22:00',
        dndEndTime: '07:00',
      }),
    )
    const wrapper = await mountDialog()
    await setSwitch(wrapper, '免打扰', false)
    expect(timePickers(wrapper)).toHaveLength(0)

    await saveButton(wrapper).trigger('click')
    await flushPromises()

    expect(mocks.updateNotificationPreferences).toHaveBeenCalledWith(
      expect.objectContaining({
        dndEnabled: false,
        dndStartTime: '22:00',
        dndEndTime: '07:00',
      }),
    )
  })

  it('外部渠道标记未接入，提示仅保存偏好，并提交渠道开关', async () => {
    const wrapper = await mountDialog()
    expect(wrapper.text()).toContain('接收渠道')
    expect(wrapper.text()).toContain('站内')
    expect(wrapper.text()).toContain('邮件')
    expect(wrapper.text()).toContain('短信')
    expect(wrapper.text()).toContain('微信')

    const unavailableTags = wrapper
      .findAllComponents({ name: 'ElTag' })
      .filter((tag) => tag.text() === '未接入')
    expect(unavailableTags).toHaveLength(3)
    expect(wrapper.text()).toContain('邮件、短信、微信暂未接入发送服务')
    expect(wrapper.text()).toContain('开关仅保存偏好')
    expect(wrapper.text()).toContain('不会实际发送消息')

    const emailSwitch = switchByLabel(wrapper, '邮件渠道')
    expect(emailSwitch.props('disabled')).toBeFalsy()
    await setSwitch(wrapper, '邮件渠道', true)
    await setSwitch(wrapper, '微信渠道', true)
    await saveButton(wrapper).trigger('click')
    await flushPromises()

    expect(mocks.updateNotificationPreferences).toHaveBeenCalledWith({
      dndEnabled: false,
      dndStartTime: null,
      dndEndTime: null,
      optionalTypes: {
        REPORT_PUBLISHED: true,
        EXEMPTION_REVIEWED: true,
        MAKEUP_CREATED: true,
      },
      channels: { IN_APP: true, EMAIL: true, SMS: false, WECHAT: true },
    })
  })

  it('按接口返回的可用渠道标记未接入，不把未接入渠道展示为已接入', async () => {
    mocks.getNotificationPreferences.mockResolvedValue(
      preferences({
        availableChannels: ['IN_APP', 'WECHAT'],
        unavailableChannels: ['EMAIL', 'SMS'],
      }),
    )
    const wrapper = await mountDialog()

    const unavailableTags = wrapper
      .findAllComponents({ name: 'ElTag' })
      .filter((tag) => tag.text() === '未接入')
    expect(unavailableTags).toHaveLength(2)
    const warningHint = wrapper.find('.pref-section__hint--warning')
    expect(warningHint.exists()).toBe(true)
    expect(warningHint.text()).toContain('邮件、短信暂未接入发送服务')
    expect(warningHint.text()).not.toContain('微信')
  })
})
