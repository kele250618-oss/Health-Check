import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import XiaoXiAssistant from '@/components/XiaoXiAssistant.vue'
import type {
  AssistantChatView,
  AssistantDailySummaryView,
  AssistantMoodHintView,
  AssistantWeatherView,
} from '@/api/assistant'
import { ASSISTANT_GREETING_DND_STORAGE_KEY, ASSISTANT_POSITION_STORAGE_KEY } from '@/utils/assistant'

const mocks = vi.hoisted(() => ({
  fetchWeather: vi.fn(),
  fetchSummary: vi.fn(),
  generateMoodHint: vi.fn(),
  sendChat: vi.fn(),
  push: vi.fn(),
  route: { fullPath: '/student' },
}))

vi.mock('vue-router', () => ({
  useRoute: () => mocks.route,
  useRouter: () => ({ push: mocks.push }),
}))

vi.mock('@/api/assistant', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/assistant')>()
  return {
    ...actual,
    fetchAssistantWeather: mocks.fetchWeather,
    fetchAssistantDailySummary: mocks.fetchSummary,
    generateAssistantMoodHint: mocks.generateMoodHint,
    sendAssistantChat: mocks.sendChat,
  }
})

const weather: AssistantWeatherView = {
  adcode: '350100',
  city: '福州市',
  province: '福建省',
  weather: '晴',
  temperature: '22',
  windDirection: '东南风',
  windPower: '3',
  humidity: '61',
  reportTime: '2026-12-29 20:00:00',
  advice: '天气适宜运动，注意补水。',
  degraded: false,
  demo: false,
  degradedReason: null,
  degradedMessage: null,
  source: 'AMAP',
  fetchedAt: '2026-12-29T21:00:00',
  expiresAt: '2026-12-29T21:30:00',
  cacheHit: false,
}

const summary: AssistantDailySummaryView = {
  today: '2026-12-29',
  weekStart: '2026-12-28',
  weekEnd: '2027-01-03',
  generatedAt: '2026-12-29T21:00:00',
  growthEnabled: true,
  consents: { training: true, nutrition: true },
  todaySessions: [
    {
      sessionId: 11,
      planId: 3,
      startTime: '19:00',
      slot: 'EVENING',
      slotLabel: '晚间',
      templateName: '下肢力量练习',
      durationMinutes: 20,
      intensityLow: 3,
      intensityHigh: 5,
      intensityText: '中等',
    },
  ],
  weekProgress: {
    weekStart: '2026-12-28',
    weekEnd: '2027-01-03',
    dueCount: 4,
    doneCount: 2,
    partialCount: 1,
    completionRate: 50,
    completionRateText: '50%',
  },
  weeklyReview: {
    reviewId: 8,
    weekStart: '2026-12-21',
    statusLabel: '已复核',
    summary: '上周训练完成稳定，饮食蛋白质摄入略有不足。',
    tip: '本周可适当增加优质蛋白。',
    modelSource: 'MODEL',
    reviewedAt: '2026-12-28T10:00:00',
  },
  unreadNotifications: 2,
  training3d: {
    from: '2026-12-27',
    to: '2026-12-29',
    authorized: true,
    loggedCount: 3,
    doneCount: 2,
    loadSum: 180,
    loadComplete: true,
    discomfortCount: 0,
    summaryText: '近 3 天打卡 3 次',
  },
  diet3d: {
    from: '2026-12-27',
    to: '2026-12-29',
    authorized: true,
    coverageDays: 2,
    selectionCount: 4,
    itemCount: 3,
    energyKcal: 1450,
    proteinG: 68,
    fatG: 42,
    nutritionMissingCount: 0,
    summaryText: '近 3 天饮食参考',
    dataNote: '仅统计已记录饮食',
  },
  notices: ['以上为状态相关性参考，不构成医疗或心理诊断。'],
}

const moodHint: AssistantMoodHintView = {
  hint: '近 3 天训练安排较稳定，自评一般，建议保持规律作息与适量补水。',
  source: 'MODEL',
  aiGenerated: true,
  modelName: 'glm-5.3-flash',
  fallbackReason: null,
  disclaimer: 'AI生成 · 状态相关性参考，不构成医疗或心理诊断',
  safetyGuidance: '如出现身体不适，请停止训练，联系体育教师或校医。',
  moodTag: '一般',
  consents: { training: true, nutrition: true },
  usedDimensions: ['training3d', 'diet3d', 'moodTag'],
  generatedAt: '2026-12-29T21:02:00',
}

const chatReply: AssistantChatView = {
  reply: '可以先按今天的训练安排来做；50 米跑从起跑与摆臂练习开始，注意热身和补水。',
  source: 'MODEL',
  aiGenerated: true,
  modelName: 'assistant-mock',
  fallbackReason: null,
  disclaimer: 'AI生成 · 仅供参考，不构成医疗或心理诊断',
  safetyGuidance: null,
  usedFacts: ['SCORE', 'TRAINING'],
  generatedAt: '2026-12-29T22:50:00',
}

function mountAssistant() {
  return mount(XiaoXiAssistant, {
    global: {
      stubs: {
        'el-icon': true,
        Transition: true,
      },
    },
  })
}

describe('XiaoXiAssistant Web 端嵌入助手', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    mocks.fetchWeather.mockResolvedValue(weather)
    mocks.fetchSummary.mockResolvedValue(summary)
    mocks.generateMoodHint.mockResolvedValue(moodHint)
    mocks.sendChat.mockResolvedValue(chatReply)
    mocks.push.mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('默认显示“小析”悬浮入口，点击后展示天气与今日概览', async () => {
    const wrapper = mountAssistant()
    const fab = wrapper.find('.xiaoxi-fab')
    expect(fab.text()).toContain('小析')
    expect(fab.attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(false)
    // 挂载时预取天气与概览用于主动问候；30 秒内再次打开复用同批数据。
    expect(mocks.fetchWeather).toHaveBeenCalledWith('350100')
    expect(mocks.fetchSummary).toHaveBeenCalledTimes(1)

    await fab.trigger('click')
    await flushPromises()

    const panel = wrapper.find('#xiaoxi-panel')
    expect(panel.exists()).toBe(true)
    expect(panel.text()).toContain('小析')
    expect(panel.text()).toContain('福州市')
    expect(panel.text()).toContain('下肢力量练习')
    expect(panel.text()).toContain('50%')
    expect(panel.text()).toContain('近 3 天训练负荷')
    expect(panel.text()).toContain('近 3 天饮食参考')
    expect(panel.text()).toContain('上周训练完成稳定')
    expect(panel.text()).toContain('AI生成 · 状态相关性参考，不构成医疗或心理诊断')
    expect(mocks.fetchWeather).toHaveBeenCalledWith('350100')
    expect(mocks.fetchSummary).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('天气降级与概览加载失败时显示降级提示和重试入口', async () => {
    mocks.fetchWeather.mockResolvedValue({
      ...weather,
      weather: '天气暂不可用',
      temperature: null,
      advice: '天气暂不可用，请以现场天气为准。',
      degraded: true,
      demo: true,
      degradedReason: 'AMAP_KEY_MISSING',
      degradedMessage: '天气暂不可用，请以现场天气为准。',
      source: 'DEMO',
    })
    mocks.fetchSummary.mockRejectedValue(new Error('今日概览加载失败，请稍后重试'))

    const wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()

    const panel = wrapper.find('#xiaoxi-panel')
    expect(panel.text()).toContain('演示降级')
    expect(panel.text()).toContain('天气暂不可用，请以现场天气为准。')
    expect(panel.text()).toContain('今日概览加载失败，请稍后重试')
    const retryButtons = panel.findAll('.xiaoxi-link-btn').filter((button) => button.text() === '重试')
    expect(retryButtons.length).toBeGreaterThanOrEqual(1)
    wrapper.unmount()
  })

  it('选择心情标签后生成状态参考，展示免责声明、安全引导与模型来源', async () => {
    const wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()

    const chips = wrapper.findAll('.xiaoxi-mood-chip')
    expect(chips.map((chip) => chip.text())).toEqual(['轻松', '一般', '疲惫', '焦虑'])
    await chips[1].trigger('click')
    await wrapper.find('.xiaoxi-primary-btn').trigger('click')
    await flushPromises()

    expect(mocks.generateMoodHint).toHaveBeenCalledWith('一般')
    const result = wrapper.find('.xiaoxi-mood-result')
    expect(result.exists()).toBe(true)
    expect(result.text()).toContain('AI生成 · 状态相关性参考，不构成医疗或心理诊断')
    expect(result.text()).toContain('近 3 天训练安排较稳定')
    expect(result.text()).toContain('安全提示')
    expect(result.text()).toContain('大模型生成 · 已通过输出校验')
    wrapper.unmount()
  })

  it('动态吉祥物随数据切换状态：待办提醒、模型反馈开心、雨天休息', async () => {
    const wrapper = mountAssistant()
    expect(wrapper.find('.xiaoxi-mascot').attributes('data-state')).toBe('idle')

    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    expect(wrapper.find('.xiaoxi-mascot').attributes('data-state')).toBe('remind')

    await wrapper.findAll('.xiaoxi-mood-chip')[0].trigger('click')
    await wrapper.find('.xiaoxi-primary-btn').trigger('click')
    await flushPromises()
    expect(wrapper.find('.xiaoxi-mascot').attributes('data-state')).toBe('happy')
    wrapper.unmount()

    mocks.fetchWeather.mockResolvedValue({ ...weather, weather: '小雨', advice: '有雨，建议室内运动。' })
    const rainyWrapper = mountAssistant()
    await rainyWrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    expect(rainyWrapper.find('.xiaoxi-mascot').attributes('data-state')).toBe('rest')
    expect(rainyWrapper.find('.xiaoxi-mascot img').attributes('src')).toBe('/static/assistant/xiaoxi-rest.png')
    rainyWrapper.unmount()
  })

  it('戳一戳小析头像循环触发互动动作与气泡，选择心情标签同步预览表情', async () => {
    const wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()

    const avatar = wrapper.find('.xiaoxi-brand__mascot')
    expect(avatar.exists()).toBe(true)
    expect(wrapper.find('.xiaoxi-poke-bubble').exists()).toBe(false)

    await avatar.trigger('click')
    await flushPromises()
    expect(wrapper.find('.xiaoxi-poke-bubble').text()).toContain('比个心')
    expect(wrapper.find('.xiaoxi-brand__mascot .xiaoxi-mascot').attributes('data-state')).toBe('happy')

    await avatar.trigger('click')
    await flushPromises()
    expect(wrapper.find('.xiaoxi-poke-bubble').text()).toContain('待办')
    expect(wrapper.find('.xiaoxi-brand__mascot .xiaoxi-mascot').attributes('data-state')).toBe('remind')

    const chips = wrapper.findAll('.xiaoxi-mood-chip')
    await chips[2].trigger('click')
    await flushPromises()
    expect(wrapper.find('.xiaoxi-brand__mascot .xiaoxi-mascot').attributes('data-state')).toBe('rest')
    await new Promise((resolve) => setTimeout(resolve, 260))
    await flushPromises()
    expect(wrapper.find('.xiaoxi-poke-bubble').exists()).toBe(false)

    await chips[0].trigger('click')
    await flushPromises()
    expect(wrapper.find('.xiaoxi-brand__mascot .xiaoxi-mascot').attributes('data-state')).toBe('happy')
    wrapper.unmount()
  })

  it('点击快捷入口跳转并关闭面板；按 Esc 也可收起', async () => {
    const wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()

    const target = wrapper.findAll('.xiaoxi-link').find((button) => button.text().includes('今日计划'))
    expect(target).toBeTruthy()
    await target!.trigger('click')
    await flushPromises()
    expect(mocks.push).toHaveBeenCalledWith('/student/growth/plan')
    expect(wrapper.find('.xiaoxi-fab').attributes('aria-expanded')).toBe('false')
    await new Promise((resolve) => setTimeout(resolve, 260))
    await flushPromises()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(false)

    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(wrapper.find('.xiaoxi-fab').attributes('aria-expanded')).toBe('false')
    await new Promise((resolve) => setTimeout(resolve, 260))
    await flushPromises()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(false)
    wrapper.unmount()
  })

  it('打开面板首条消息为动态问候，并展示 4 个快捷提问胶囊', async () => {
    const wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()

    const greeting = wrapper.find('.xiaoxi-welcome__greeting')
    expect(greeting.exists()).toBe(true)
    expect(greeting.text()).toContain('嗨，我是小析！')
    expect(greeting.text()).toContain('今天晴 22℃，微风，挺适合出去活动一下～')
    expect(greeting.attributes('aria-live')).toBe('polite')
    expect(wrapper.findAll('.xiaoxi-quick__item').map((item) => item.text())).toEqual([
      '今天练什么？',
      '今天适合户外跑吗？',
      '我今天有点累',
      '看看本周周报',
    ])
    expect(wrapper.find('.xiaoxi-reply').exists()).toBe(false)
    wrapper.unmount()
  })

  it('雨天低温与天气降级时给出对应的问候兜底', async () => {
    mocks.fetchWeather.mockResolvedValueOnce({ ...weather, weather: '小雨', temperature: '8' })
    const rainy = mountAssistant()
    await rainy.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    expect(rainy.find('.xiaoxi-welcome__greeting').text()).toContain(
      '今天有雨，气温偏低，建议先在室内做些轻松训练，注意保暖。',
    )
    rainy.unmount()

    mocks.fetchWeather.mockResolvedValueOnce({
      ...weather,
      weather: '未知',
      temperature: null,
      windPower: null,
      degraded: true,
      demo: true,
      source: 'DEMO',
      degradedReason: 'AMAP_KEY_MISSING',
      degradedMessage: '天气暂不可用，请以现场天气为准。',
    })
    const degraded = mountAssistant()
    await degraded.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    expect(degraded.find('.xiaoxi-welcome__greeting').text()).toContain(
      '暂时没拉到天气信息，出门运动前记得看看窗外哦～',
    )

    const weatherChip = degraded
      .findAll('.xiaoxi-quick__item')
      .find((button) => button.text() === '今天适合户外跑吗？')
    expect(weatherChip).toBeTruthy()
    await weatherChip!.trigger('click')
    await flushPromises()
    expect(degraded.find('.xiaoxi-reply').text()).toContain('天气暂时没拉到')
    degraded.unmount()
  })

  it('快捷提问“今天练什么？”汇总今日课次并可跳转今日计划', async () => {
    const wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()

    const chip = wrapper.findAll('.xiaoxi-quick__item').find((button) => button.text() === '今天练什么？')
    expect(chip).toBeTruthy()
    await chip!.trigger('click')
    await flushPromises()

    const reply = wrapper.find('.xiaoxi-reply')
    expect(reply.exists()).toBe(true)
    expect(reply.find('.xiaoxi-reply__question').text()).toBe('今天练什么？')
    expect(reply.find('.xiaoxi-reply__answer').text()).toContain('今天有 1 个待执行课次')
    expect(reply.find('.xiaoxi-reply__answer').text()).toContain('19:00 下肢力量练习（20 分钟）')
    const action = reply.find('.xiaoxi-reply__action')
    expect(action.text()).toContain('去今日计划')
    await action.trigger('click')
    await flushPromises()
    expect(mocks.push).toHaveBeenCalledWith('/student/growth/plan')
    expect(wrapper.find('.xiaoxi-fab').attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('天气与“我今天有点累”快捷提问给出回复；周报入口直接跳转', async () => {
    const wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    const ask = async (label: string) => {
      const chip = wrapper.findAll('.xiaoxi-quick__item').find((button) => button.text() === label)
      expect(chip).toBeTruthy()
      await chip!.trigger('click')
      await flushPromises()
    }

    await ask('今天适合户外跑吗？')
    expect(wrapper.find('.xiaoxi-reply').text()).toContain('今天晴 22℃，微风，挺适合出去跑一跑的')
    expect(wrapper.find('.xiaoxi-reply__disclaimer').text()).toBe('AI生成 · 仅供参考，不构成医疗或心理诊断')

    await ask('我今天有点累')
    expect(wrapper.find('.xiaoxi-reply').text()).toContain('辛苦啦')
    expect(wrapper.find('.xiaoxi-reply').text()).toContain('校医')

    await ask('看看本周周报')
    expect(mocks.push).toHaveBeenCalledWith('/student/growth/reviews')
    expect(wrapper.find('.xiaoxi-fab').attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('对话问答：快捷推荐问题发送对话，显示加载态、逐条 AI 标识并支持清空会话', async () => {
    let resolveChat: ((value: AssistantChatView) => void) | undefined
    mocks.sendChat.mockImplementationOnce(
      () => new Promise<AssistantChatView>((resolve) => {
        resolveChat = resolve
      }),
    )
    const wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()

    expect(wrapper.findAll('.xiaoxi-chat__quick-item').map((item) => item.text())).toEqual([
      '我今天练什么？',
      '怎么提高 50 米跑？',
      '今天适合户外跑吗？',
      '最近成绩的短板是什么？',
    ])
    const quick = wrapper.findAll('.xiaoxi-chat__quick-item').find((item) => item.text() === '怎么提高 50 米跑？')
    expect(quick).toBeTruthy()
    await quick!.trigger('click')
    await flushPromises()
    expect(mocks.sendChat).toHaveBeenCalledWith({ message: '怎么提高 50 米跑？', history: [] })
    expect(wrapper.find('.xiaoxi-chat__loading').text()).toContain('小析正在思考…')
    expect(wrapper.find('.xiaoxi-chat__message--user').text()).toContain('怎么提高 50 米跑？')
    expect(wrapper.find('.xiaoxi-chat__send').attributes('disabled')).toBeDefined()
    expect(wrapper.find('.xiaoxi-chat__input').attributes('disabled')).toBeDefined()
    expect(resolveChat).toBeTruthy()

    resolveChat!(chatReply)
    await flushPromises()
    expect(wrapper.findAll('.xiaoxi-chat__message')).toHaveLength(2)
    const assistant = wrapper.find('.xiaoxi-chat__message--assistant')
    expect(assistant.text()).toContain('可以先按今天的训练安排来做')
    expect(assistant.find('.xiaoxi-chat__ai-label').text()).toBe('AI生成 · 仅供参考，不构成医疗或心理诊断')
    expect(assistant.text()).toContain('大模型生成 · 已通过输出校验')
    expect(wrapper.find('.xiaoxi-chat__loading').exists()).toBe(false)

    const clear = wrapper.findAll('.xiaoxi-chat .xiaoxi-link-btn').find((button) => button.text() === '清空会话')
    expect(clear).toBeTruthy()
    await clear!.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.xiaoxi-chat__message')).toHaveLength(0)
    expect(wrapper.find('.xiaoxi-chat__loading').exists()).toBe(false)
    wrapper.unmount()
  })

  it('对话失败保留输入并可重试，成功后追加对话', async () => {
    mocks.sendChat.mockRejectedValueOnce(new Error('网络连接失败，请稍后重试'))
    const wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()

    await wrapper.find('.xiaoxi-chat__input').setValue('我今天练什么？')
    await wrapper.find('.xiaoxi-chat__form').trigger('submit')
    await flushPromises()

    expect(mocks.sendChat).toHaveBeenCalledWith({ message: '我今天练什么？', history: [] })
    const chatError = wrapper.find('.xiaoxi-chat .xiaoxi-error')
    expect(chatError.exists()).toBe(true)
    expect(chatError.text()).toContain('网络连接失败')
    expect((wrapper.find('.xiaoxi-chat__input').element as HTMLTextAreaElement).value).toBe('我今天练什么？')
    expect(wrapper.findAll('.xiaoxi-chat__message')).toHaveLength(0)

    const retry = wrapper.findAll('.xiaoxi-chat .xiaoxi-link-btn').find((button) => button.text() === '重试')
    expect(retry).toBeTruthy()
    await retry!.trigger('click')
    await flushPromises()

    expect(mocks.sendChat).toHaveBeenCalledTimes(2)
    expect(mocks.sendChat).toHaveBeenLastCalledWith({ message: '我今天练什么？', history: [] })
    expect(wrapper.findAll('.xiaoxi-chat__message')).toHaveLength(2)
    expect(wrapper.find('.xiaoxi-chat .xiaoxi-error').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-chat__message--assistant').text()).toContain('可以先按今天的训练安排来做')
    expect((wrapper.find('.xiaoxi-chat__input').element as HTMLTextAreaElement).value).toBe('')
    wrapper.unmount()
  })

  it('拖动小析胶囊超过 5px 后更新位置并持久化，松手不误弹面板', async () => {
    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 200, y: 200 }))
    const wrapper = mountAssistant()
    await flushPromises()
    const fab = wrapper.find('.xiaoxi-fab')
    expect(fab.attributes('style')).toContain('left: 200px')

    fab.element.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 300, clientY: 300, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 340, clientY: 320, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointerup', { clientX: 340, clientY: 320, bubbles: true }))
    await nextTick()

    const saved = JSON.parse(window.localStorage.getItem(ASSISTANT_POSITION_STORAGE_KEY) ?? '{}')
    expect(saved).toEqual({ x: 240, y: 220 })
    expect(fab.attributes('style')).toContain('left: 240px')

    await fab.trigger('click')
    await flushPromises()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(false)
    await new Promise((resolve) => window.setTimeout(resolve, 300))
    expect(wrapper.find('.xiaoxi-greeting').exists()).toBe(false)
    wrapper.unmount()
  })

  it('位移小于 5px 时视为点击并展开面板', async () => {
    const wrapper = mountAssistant()
    await flushPromises()
    const fab = wrapper.find('.xiaoxi-fab')
    fab.element.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 100, clientY: 100, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 103, clientY: 102, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointerup', { clientX: 103, clientY: 102, bubbles: true }))
    await fab.trigger('click')
    await flushPromises()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    wrapper.unmount()
  })

  it('主动问候气泡 5 秒自动收起，悬停暂停倒计时', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'Date', 'requestAnimationFrame', 'cancelAnimationFrame'],
    })
    const wrapper = mountAssistant()
    await vi.advanceTimersByTimeAsync(0)
    await nextTick()
    const bubble = wrapper.find('.xiaoxi-greeting')
    expect(bubble.exists()).toBe(true)
    expect(bubble.text()).toContain('待打卡')
    expect(bubble.find('.xiaoxi-greeting__dnd').exists()).toBe(true)

    await vi.advanceTimersByTimeAsync(2000)
    await bubble.trigger('mouseenter')
    await vi.advanceTimersByTimeAsync(6000)
    expect(wrapper.find('.xiaoxi-greeting').exists()).toBe(true)

    await bubble.trigger('mouseleave')
    await vi.advanceTimersByTimeAsync(2999)
    expect(wrapper.find('.xiaoxi-greeting').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(2)
    await vi.advanceTimersByTimeAsync(500)
    await nextTick()
    expect(wrapper.find('.xiaoxi-greeting').exists()).toBe(false)
    wrapper.unmount()
  })

  it('点击问候气泡展开面板；关闭后重挂载可再次问候，今日免打扰后不再出现', async () => {
    const first = mountAssistant()
    await flushPromises()
    expect(first.find('.xiaoxi-greeting').exists()).toBe(true)
    await first.find('.xiaoxi-greeting__text').trigger('click')
    await flushPromises()
    expect(first.find('#xiaoxi-panel').exists()).toBe(true)
    await new Promise((resolve) => window.setTimeout(resolve, 300))
    expect(first.find('.xiaoxi-greeting').exists()).toBe(false)
    first.unmount()

    const second = mountAssistant()
    await flushPromises()
    await second.find('.xiaoxi-greeting__close').trigger('click')
    await new Promise((resolve) => window.setTimeout(resolve, 300))
    expect(second.find('.xiaoxi-greeting').exists()).toBe(false)
    second.unmount()

    const third = mountAssistant()
    await flushPromises()
    expect(third.find('.xiaoxi-greeting').exists()).toBe(true)
    await third.find('.xiaoxi-greeting__dnd').trigger('click')
    expect(window.localStorage.getItem(ASSISTANT_GREETING_DND_STORAGE_KEY)).toBeTruthy()
    await new Promise((resolve) => window.setTimeout(resolve, 300))
    expect(third.find('.xiaoxi-greeting').exists()).toBe(false)
    third.unmount()

    const fourth = mountAssistant()
    await flushPromises()
    expect(fourth.find('.xiaoxi-greeting').exists()).toBe(false)
    fourth.unmount()
  })

  it('视口缩放时重新钳制胶囊位置', async () => {
    const originalWidth = window.innerWidth
    const originalHeight = window.innerHeight
    try {
      window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 900, y: 700 }))
      const wrapper = mountAssistant()
      await flushPromises()
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 })
      window.dispatchEvent(new Event('resize'))
      await nextTick()
      const style = wrapper.find('.xiaoxi-fab').attributes('style') ?? ''
      const left = Number((style.match(/left:\s*(\d+(?:\.\d+)?)px/) ?? [])[1])
      const top = Number((style.match(/top:\s*(\d+(?:\.\d+)?)px/) ?? [])[1])
      expect(left).toBeGreaterThanOrEqual(12)
      expect(top).toBeGreaterThanOrEqual(12)
      expect(left).toBeLessThanOrEqual(390 - 104 - 12)
      expect(top).toBeLessThanOrEqual(844 - 56 - 12)
      wrapper.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalHeight })
    }
  })

  it('选择心情标签即自动生成；请求失败时回退本地温和模板并保留 AI 声明', async () => {
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    mocks.generateMoodHint.mockRejectedValueOnce(new Error('网络不可用'))
    await wrapper.findAll('.xiaoxi-mood-chip')[1].trigger('click')
    await flushPromises()
    expect(mocks.generateMoodHint).toHaveBeenCalledWith('一般')
    const result = wrapper.find('.xiaoxi-mood-result')
    expect(result.exists()).toBe(true)
    expect(result.text()).toContain('AI生成 · 状态相关性参考，不构成医疗或心理诊断')
    expect(result.text()).toContain('小析暂时没连上模型')
    expect(result.text()).toContain('规则模板 · 未使用模型输出')
    wrapper.unmount()
  })

  it('悬浮球、问候气泡、面板标题与对话头像统一使用四态透明 PNG', async () => {
    const wrapper = mountAssistant()
    await flushPromises()

    const expectedRemind = '/static/assistant/xiaoxi-remind.png'
    expect(wrapper.find('.xiaoxi-fab__mascot img').attributes('src')).toBe(expectedRemind)
    expect(wrapper.find('.xiaoxi-greeting__avatar img').attributes('src')).toBe(expectedRemind)
    expect(wrapper.find('.xiaoxi-greeting__avatar img').attributes('draggable')).toBe('false')

    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    expect(wrapper.find('.xiaoxi-brand__mascot img').attributes('src')).toBe(expectedRemind)

    await wrapper.findAll('.xiaoxi-chat__quick-item')[0].trigger('click')
    await flushPromises()
    const chatAvatar = wrapper.find('.xiaoxi-chat__message--assistant .xiaoxi-chat__avatar img')
    expect(chatAvatar.exists()).toBe(true)
    expect(chatAvatar.attributes('src')).toBe(expectedRemind)
    expect(chatAvatar.attributes('draggable')).toBe('false')
    wrapper.unmount()
  })
})