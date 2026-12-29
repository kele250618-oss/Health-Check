import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import XiaoXiAssistant from '@/components/XiaoXiAssistant.vue'
import { ApiError } from '@/api/http'
import type {
  AssistantChatView,
  AssistantDailySummaryView,
  AssistantMoodHintView,
  AssistantWeatherView,
} from '@/api/assistant'
import {
  ASSISTANT_GREETING_DND_STORAGE_KEY,
  ASSISTANT_MASCOT_ASSETS,
  ASSISTANT_POSITION_STORAGE_KEY,
  ASSISTANT_SKIN_STORAGE_KEY,
} from '@/utils/assistant'
import { initializeAssistantSkin } from '@/composables/useAssistantSkin'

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

function useCartoonSkin() {
  window.localStorage.setItem(ASSISTANT_SKIN_STORAGE_KEY, 'cartoon')
  initializeAssistantSkin(true)
}

describe('XiaoXiAssistant Web 端嵌入助手', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    initializeAssistantSkin(true)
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

  it('默认档不预加载吉祥物 PNG；首次切到卡通档才预加载四张图片', async () => {
    const sources: string[] = []
    class FakeImage {
      decoding = ''
      set src(value: string) {
        sources.push(value)
      }
    }
    vi.stubGlobal('Image', FakeImage)
    const wrapper = mountAssistant()
    await flushPromises()
    expect(sources).toEqual([])

    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await wrapper.find('.xiaoxi-skin-toggle').trigger('click')
    await flushPromises()
    expect(sources).toEqual(Object.values(ASSISTANT_MASCOT_ASSETS))

    wrapper.unmount()
    vi.unstubAllGlobals()
  })

  it('动态吉祥物随数据切换状态：待办提醒、模型反馈开心、雨天休息', async () => {
    useCartoonSkin()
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
    expect(rainyWrapper.find('.xiaoxi-mascot img').attributes('src')).toBe(ASSISTANT_MASCOT_ASSETS.rest)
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

  it('问答接口 404 时保留重试，错误区随内容撑高且不锁死对话区高度', async () => {
    mocks.sendChat.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', '请求的资源不存在'))
    const wrapper = mountAssistant()
    await wrapper.get('.xiaoxi-fab').trigger('click')
    await flushPromises()
    const dock = wrapper.get('.xiaoxi-chat--docked')
    await dock.get('.xiaoxi-chat__quick-item').trigger('click')
    await flushPromises()
    const style = (dock.element as HTMLElement).style
    expect(style.height).toBe('232px')
    expect(style.minHeight).toBe('')
    expect(style.maxHeight).toBe('560px')
    expect(dock.get('[role="alert"]').text()).toContain('问答服务暂时不可用')
    expect(dock.text()).not.toContain('请求的资源不存在')
    await dock.get('.xiaoxi-chat__error button').trigger('click')
    await flushPromises()
    expect(dock.find('.xiaoxi-chat__error').exists()).toBe(false)
    expect(dock.findAll('.xiaoxi-chat__message')).toHaveLength(2)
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

  it('对话问答容器默认紧凑停靠面板底部，有对话后显示消息滚动区，输入区固定在容器内', async () => {
    window.localStorage.removeItem('xiaoxi.chat.dockHeight.v1')
    mocks.sendChat.mockResolvedValueOnce(chatReply)
    const wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await nextTick()

    const panel = wrapper.find('#xiaoxi-panel')
    const body = panel.find('.xiaoxi-panel__body')
    const dock = panel.find(':scope > .xiaoxi-chat.xiaoxi-chat--docked')
    const foot = panel.find(':scope > .xiaoxi-panel__foot')
    expect(dock.exists()).toBe(true)
    expect(body.find('.xiaoxi-chat').exists()).toBe(false)
    expect(body.find('.xiaoxi-chat__form').exists()).toBe(false)
    expect(body.find('.xiaoxi-chat__input').exists()).toBe(false)
    // 子节点顺序：上方信息滚动区 → 底部对话问答容器 → 面板页脚
    const children = Array.from(panel.element.children)
    expect(children.indexOf(body.element)).toBeLessThan(children.indexOf(dock.element))
    expect(children.indexOf(dock.element)).toBeLessThan(children.indexOf(foot.element))

    // 默认紧凑高度：暂无对话不显示消息滚动区，快捷问题与输入框可见
    expect(dock.attributes('style')).toContain('height: 232px')
    expect(dock.classes()).not.toContain('xiaoxi-chat--compact')
    const handle = dock.find('.xiaoxi-chat__resize')
    expect(handle.exists()).toBe(true)
    expect(handle.attributes('role')).toBe('separator')
    expect(handle.attributes('aria-orientation')).toBe('horizontal')
    expect(dock.find('.xiaoxi-chat__stream').exists()).toBe(false)
    expect(dock.find('.xiaoxi-chat__form').exists()).toBe(true)
    expect(dock.find('.xiaoxi-chat__send').exists()).toBe(true)
    expect(dock.findAll('.xiaoxi-chat__quick-item')).toHaveLength(4)
    expect(dock.findAll('.xiaoxi-link-btn').some((button) => button.text() === '清空会话')).toBe(true)

    // 发起提问 → 有对话时容器自动弹开，并在容器内消息滚动区展示问答
    await dock.find('.xiaoxi-chat__quick-item').trigger('click')
    await flushPromises()
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 560px')
    expect(dock.find('.xiaoxi-chat__stream .xiaoxi-chat__messages').exists()).toBe(true)
    expect(dock.findAll('.xiaoxi-chat__message')).toHaveLength(2)
    expect(body.find('.xiaoxi-chat__messages').exists()).toBe(false)

    // 清空会话 → 回到默认紧凑高度并隐藏消息滚动区
    await dock.findAll('.xiaoxi-link-btn').find((button) => button.text() === '清空会话')!.trigger('click')
    await nextTick()
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 232px')
    expect(dock.find('.xiaoxi-chat__stream').exists()).toBe(false)
    wrapper.unmount()
  })

  it('收起态小气泡可拖动并记忆位置，松手不误弹面板，点击仍可展开', async () => {
    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 200, y: 200 }))
    const wrapper = mountAssistant()
    await flushPromises()
    const fab = wrapper.find('.xiaoxi-fab')
    expect(fab.attributes('aria-label')).toBe('打开小析助手')
    expect(fab.attributes('style') ?? '').toContain('200px')

    fab.element.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 300, clientY: 300, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 340, clientY: 320, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointerup', { clientX: 340, clientY: 320, bubbles: true }))
    await nextTick()

    expect(JSON.parse(window.localStorage.getItem(ASSISTANT_POSITION_STORAGE_KEY) ?? '{}')).toEqual({ x: 240, y: 220 })
    expect(fab.attributes('style') ?? '').toContain('240px')

    await fab.trigger('click')
    await flushPromises()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(false)

    await new Promise((resolve) => window.setTimeout(resolve, 450))
    await fab.trigger('click')
    await flushPromises()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    expect(document.body.classList.contains('assistant-docked-open')).toBe(true)
    wrapper.unmount()
    expect(document.body.classList.contains('assistant-docked-open')).toBe(false)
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
      expect(left).toBeGreaterThanOrEqual(0)
      expect(top).toBeGreaterThanOrEqual(0)
      expect(left).toBeLessThanOrEqual(390 - 56)
      expect(top).toBeLessThanOrEqual(844 - 56)
      wrapper.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalHeight })
    }
  })

  it('未展开的悬浮球空闲满 30 秒变为右侧箭头，点击打开，手动关闭后重新计时', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 150, y: 180 }))
    const wrapper = mountAssistant()
    const fab = wrapper.get('.xiaoxi-fab')
    await vi.advanceTimersByTimeAsync(29_999)
    expect(fab.find('.xiaoxi-fab__mascot').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    expect(fab.classes()).toContain('xiaoxi-fab--edge')
    expect(fab.find('.xiaoxi-fab__arrow').exists()).toBe(true)
    expect(fab.find('.xiaoxi-fab__mascot').exists()).toBe(false)
    expect((fab.element as HTMLElement).style.right).toBe('0px')
    expect((fab.element as HTMLElement).style.top).toBe('180px')
    await fab.trigger('click')
    await flushPromises()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(fab.classes()).not.toContain('xiaoxi-fab--edge')
    await vi.advanceTimersByTimeAsync(30_000)
    expect(fab.classes()).toContain('xiaoxi-fab--edge')
    wrapper.unmount()
  })

  it('侧边箭头可直接上下拖动，松手仍贴右侧并记住高度，拖动后的 click 不打开面板', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 100, y: 180 }))
    const wrapper = mountAssistant()
    await vi.advanceTimersByTimeAsync(30_000)
    const tab = wrapper.get('.xiaoxi-fab--edge')
    const style = (tab.element as HTMLElement).style
    await tab.trigger('pointerdown', { button: 0, clientX: window.innerWidth - 10, clientY: 200 })
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 100, clientY: 320 }))
    await nextTick()
    expect(tab.classes()).toContain('xiaoxi-fab--dragging')
    expect(style.top).toBe('300px')
    expect(style.right).toBe('0px')
    window.dispatchEvent(new MouseEvent('pointerup'))
    await tab.trigger('click')
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(false)
    expect(tab.classes()).not.toContain('xiaoxi-fab--dragging')
    expect(tab.find('.xiaoxi-fab__arrow').exists()).toBe(true)
    expect(JSON.parse(window.localStorage.getItem(ASSISTANT_POSITION_STORAGE_KEY)!))
      .toEqual({ x: window.innerWidth - 56, y: 300 })

    await tab.trigger('click')
    await flushPromises()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await vi.advanceTimersByTimeAsync(30_000)
    expect(wrapper.get('.xiaoxi-fab--edge').attributes('style')).toContain('top: 300px')
    wrapper.unmount()
  })

  it('箭头上下不越界，手势没有合成 click 时也能立即轻点打开', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const wrapper = mountAssistant()
    await vi.advanceTimersByTimeAsync(30_000)
    const tab = wrapper.get('.xiaoxi-fab--edge')
    const x = window.innerWidth - 12
    const drag = async (from: number, to: number) => {
      await tab.trigger('pointerdown', { button: 0, clientX: x, clientY: from })
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: x, clientY: to }))
      window.dispatchEvent(new MouseEvent('pointerup'))
      await nextTick()
    }
    await drag(window.innerHeight / 2, -100)
    expect((tab.element as HTMLElement).style.top).toBe('0px')
    await drag(20, window.innerHeight + 100)
    expect((tab.element as HTMLElement).style.top).toBe(`${window.innerHeight - 56}px`)
    tab.element.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true }))
    await nextTick()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(false)
    await drag(window.innerHeight - 20, window.innerHeight - 22)
    const tap = new TouchEvent('touchend', { bubbles: true, cancelable: true })
    tab.element.dispatchEvent(tap)
    expect(tap.defaultPrevented).toBe(true)
    await flushPromises()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    wrapper.unmount()
  })

  it('拖动时不会自动归边，松手后重新计时并按当前高度贴右侧', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 200, y: 200 }))
    const wrapper = mountAssistant()
    const fab = wrapper.get('.xiaoxi-fab')
    await vi.advanceTimersByTimeAsync(25_000)
    fab.element.dispatchEvent(new MouseEvent('pointerdown', { clientX: 200, clientY: 200, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 300, clientY: 250, bubbles: true }))
    await vi.advanceTimersByTimeAsync(35_000)
    expect(fab.classes()).not.toContain('xiaoxi-fab--edge')
    window.dispatchEvent(new MouseEvent('pointerup'))
    await vi.advanceTimersByTimeAsync(29_999)
    expect(fab.classes()).not.toContain('xiaoxi-fab--edge')
    await vi.advanceTimersByTimeAsync(1)
    expect(fab.classes()).toContain('xiaoxi-fab--edge')
    expect(JSON.parse(window.localStorage.getItem(ASSISTANT_POSITION_STORAGE_KEY)!))
      .toEqual({ x: window.innerWidth - 56, y: 250 })
    wrapper.unmount()
  })

  it('面板展开后空闲 30 秒自动收起为侧边箭头，再次打开保留对话记录', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'Date'],
    })
    const wrapper = mountAssistant()
    await vi.advanceTimersByTimeAsync(0)
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await wrapper.find('.xiaoxi-chat__quick-item').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.xiaoxi-chat__message')).toHaveLength(2)

    await vi.advanceTimersByTimeAsync(29_999)
    await nextTick()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)

    await vi.advanceTimersByTimeAsync(400)
    await nextTick()
    expect(wrapper.find('.xiaoxi-fab').attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('.xiaoxi-fab--edge .xiaoxi-fab__arrow').exists()).toBe(true)
    expect(document.body.classList.contains('assistant-docked-open')).toBe(false)
    expect((wrapper.find('.xiaoxi-fab').element as HTMLElement).style.display).not.toBe('none')

    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.xiaoxi-chat__message')).toHaveLength(2)
    wrapper.unmount()
  })

  it('面板内交互会重置 30 秒空闲计时', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'Date'],
    })
    const wrapper = mountAssistant()
    await vi.advanceTimersByTimeAsync(0)
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()

    await vi.advanceTimersByTimeAsync(20_000)
    await wrapper.find('#xiaoxi-panel').trigger('pointerdown')
    await vi.advanceTimersByTimeAsync(20_000)
    await nextTick()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)

    await vi.advanceTimersByTimeAsync(10_000)
    await nextTick()
    expect(wrapper.find('.xiaoxi-fab').attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('输入框有未发送草稿时暂停倒计时，清空后重新计时', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'Date'],
    })
    const wrapper = mountAssistant()
    await vi.advanceTimersByTimeAsync(0)
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()

    await wrapper.find('.xiaoxi-chat__input').setValue('我今晚适合练什么？')
    await vi.advanceTimersByTimeAsync(60_000)
    await nextTick()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)

    await wrapper.find('.xiaoxi-chat__input').setValue('')
    await vi.advanceTimersByTimeAsync(29_999)
    await nextTick()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(400)
    await nextTick()
    expect(wrapper.find('.xiaoxi-fab').attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('对话请求进行中暂停倒计时，返回后再开始计时', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'Date'],
    })
    let resolveChat: ((value: AssistantChatView) => void) | undefined
    mocks.sendChat.mockImplementationOnce(
      () => new Promise<AssistantChatView>((resolve) => {
        resolveChat = resolve
      }),
    )
    const wrapper = mountAssistant()
    await vi.advanceTimersByTimeAsync(0)
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await wrapper.find('.xiaoxi-chat__quick-item').trigger('click')
    await flushPromises()

    await vi.advanceTimersByTimeAsync(60_000)
    await nextTick()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    expect(wrapper.find('.xiaoxi-chat__loading').exists()).toBe(true)

    resolveChat!(chatReply)
    await flushPromises()
    await vi.advanceTimersByTimeAsync(29_999)
    await nextTick()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(400)
    await nextTick()
    expect(wrapper.find('.xiaoxi-fab').attributes('aria-expanded')).toBe('false')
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

    // 整块问候气泡（含头像与留白）都应能打开问答面板
    window.localStorage.removeItem(ASSISTANT_GREETING_DND_STORAGE_KEY)
    const avatarClick = mountAssistant()
    await flushPromises()
    expect(avatarClick.find('.xiaoxi-greeting').exists()).toBe(true)
    await avatarClick.find('.xiaoxi-greeting__avatar').trigger('click')
    await flushPromises()
    expect(avatarClick.find('#xiaoxi-panel').exists()).toBe(true)
    expect(avatarClick.find('.xiaoxi-chat__input').exists()).toBe(true)
    avatarClick.unmount()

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

  it('打开面板后悬浮球隐藏，关闭后重新显示为侧边气泡', async () => {
    const wrapper = mountAssistant()
    await flushPromises()
    const fabElement = wrapper.find('.xiaoxi-fab').element as HTMLElement
    expect(fabElement.style.display).not.toBe('none')

    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    expect(fabElement.style.display).toBe('none')

    await wrapper.find('.xiaoxi-panel__actions .xiaoxi-icon-btn:last-child').trigger('click')
    await flushPromises()
    await new Promise((resolve) => window.setTimeout(resolve, 300))
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(false)
    expect(fabElement.style.display).not.toBe('none')
    wrapper.unmount()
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
    useCartoonSkin()
    const wrapper = mountAssistant()
    await flushPromises()

    const expectedRemind = ASSISTANT_MASCOT_ASSETS.remind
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

  it('对话问答容器拖拽条支持整体上下缩放、收紧时隐藏快捷问题、键盘/双击与高度记忆', async () => {
    window.localStorage.removeItem('xiaoxi.chat.dockHeight.v1')
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await nextTick()

    const dock = wrapper.find('.xiaoxi-chat--docked')
    const handle = wrapper.find('.xiaoxi-chat__resize')
    expect(dock.attributes('style')).toContain('height: 232px')
    expect(handle.attributes('role')).toBe('separator')
    expect(handle.attributes('aria-orientation')).toBe('horizontal')
    expect(handle.attributes('aria-valuemin')).toBe('132')
    expect(handle.attributes('aria-valuemax')).toBe('560')
    expect(handle.attributes('aria-valuenow')).toBe('232')
    expect(dock.classes()).not.toContain('xiaoxi-chat--compact')
    // 拖拽条位于对话问答容器顶部，不再放在输入表单里
    expect(dock.find('.xiaoxi-chat__form .xiaoxi-chat__resize').exists()).toBe(false)

    // 向上拖动 48px -> 容器增高到 280px，拖动期间 body 带 row-resize 标记类
    handle.element.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientY: 300, bubbles: true }))
    expect(document.body.classList.contains('xiaoxi-chat-resizing')).toBe(true)
    window.dispatchEvent(new MouseEvent('pointermove', { clientY: 252, bubbles: true }))
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 280px')
    expect(handle.attributes('aria-valuenow')).toBe('280')
    expect(dock.classes()).not.toContain('xiaoxi-chat--compact')

    // 向下拖过最小高度 -> 钳制到 132px，并进入紧凑态隐藏快捷问题
    window.dispatchEvent(new MouseEvent('pointermove', { clientY: 800, bubbles: true }))
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 132px')
    expect(handle.attributes('aria-valuenow')).toBe('132')
    expect(dock.classes()).toContain('xiaoxi-chat--compact')

    // 向上拖过最大高度 -> 钳制到 560px，退出紧凑态
    window.dispatchEvent(new MouseEvent('pointermove', { clientY: -400, bubbles: true }))
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 560px')
    expect(dock.classes()).not.toContain('xiaoxi-chat--compact')
    window.dispatchEvent(new MouseEvent('pointerup', { clientY: -400, bubbles: true }))
    await nextTick()
    expect(handle.classes()).not.toContain('xiaoxi-chat__resize--active')
    expect(document.body.classList.contains('xiaoxi-chat-resizing')).toBe(false)
    expect(window.localStorage.getItem('xiaoxi.chat.dockHeight.v1')).toBe('560')

    // 键盘 ArrowDown 一次减少 16px
    await handle.trigger('keydown', { key: 'ArrowDown' })
    expect(dock.attributes('style')).toContain('height: 544px')
    expect(window.localStorage.getItem('xiaoxi.chat.dockHeight.v1')).toBe('544')

    // 双击恢复默认紧凑高度 232px
    await handle.trigger('dblclick')
    expect(dock.attributes('style')).toContain('height: 232px')
    expect(window.localStorage.getItem('xiaoxi.chat.dockHeight.v1')).toBe('232')
    wrapper.unmount()
  })

  it('旧版高度记忆（560px）在无对话打开面板时自动收回默认紧凑高度，避免空态留下大段空白', async () => {
    window.localStorage.setItem('xiaoxi.chat.dockHeight.v1', '560')
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await nextTick()

    const dock = wrapper.find('.xiaoxi-chat--docked')
    expect(dock.attributes('style')).toContain('height: 232px')
    expect(dock.find('.xiaoxi-chat__stream').exists()).toBe(false)
    expect(dock.find('.xiaoxi-chat__quick').exists()).toBe(true)
    expect(dock.find('.xiaoxi-chat__form').exists()).toBe(true)

    // 若在此状态下发起对话，仍按有对话规则自动弹开到 360px 并展示消息区
    await dock.findAll('.xiaoxi-chat__quick-item')[0].trigger('click')
    await flushPromises()
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 560px')
    expect(dock.find('.xiaoxi-chat__stream .xiaoxi-chat__messages').exists()).toBe(true)
    wrapper.unmount()
  })

  it('短屏下长草稿优先在输入框内滚动，视口恢复后重新分配高度', async () => {
    const wrapper = mountAssistant()
    await wrapper.get('.xiaoxi-fab').trigger('click')
    await flushPromises()
    const dock = wrapper.get('.xiaoxi-chat--docked').element as HTMLElement
    const input = wrapper.get('.xiaoxi-chat__input')
    const el = input.element as HTMLTextAreaElement
    Object.defineProperty(el, 'scrollHeight', { configurable: true, value: 120 })
    Object.defineProperty(dock, 'clientHeight', { configurable: true, value: 300 })
    Object.defineProperty(dock, 'scrollHeight', { configurable: true, value: 355 })
    await input.setValue('换行问题\n'.repeat(6))
    expect(el.style.height).toBe('65px')
    expect(el.style.overflowY).toBe('auto')
    Object.defineProperty(dock, 'clientHeight', { configurable: true, value: 355 })
    window.dispatchEvent(new Event('resize'))
    await flushPromises()
    expect(el.style.height).toBe('120px')
    expect(el.style.overflowY).toBe('hidden')
    wrapper.unmount()
  })

  it('对话输入框默认单行，随输入内容自动增高并在上限内滚动，清空后恢复单行', async () => {
    window.localStorage.removeItem('xiaoxi.chat.dockHeight.v1')
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await nextTick()

    const input = wrapper.find('.xiaoxi-chat__input')
    const el = input.element as HTMLTextAreaElement
    let fakeScrollHeight = 34
    Object.defineProperty(el, 'scrollHeight', {
      configurable: true,
      get: () => fakeScrollHeight,
    })
    expect(input.attributes('rows')).toBe('1')
    expect(el.style.height).toBe('34px')

    // 输入两行文字 -> 自动增高到 52px，且不出现框内滚动
    fakeScrollHeight = 52
    await input.setValue('我今晚适合做哪些训练？')
    await nextTick()
    await nextTick()
    expect(el.style.height).toBe('52px')
    expect(el.style.overflowY).toBe('hidden')

    // 内容超过上限 132px -> 高度钳制到 132px 并改为框内滚动
    fakeScrollHeight = 220
    await input.setValue('很长的一段问题'.repeat(30))
    await nextTick()
    await nextTick()
    expect(el.style.height).toBe('132px')
    expect(el.style.overflowY).toBe('auto')

    // 清空草稿 -> 恢复单行 34px
    fakeScrollHeight = 34
    await input.setValue('')
    await nextTick()
    await nextTick()
    expect(el.style.height).toBe('34px')
    wrapper.unmount()
  })

  it('输入框开始输入文字时对话面板自动展开，清空草稿后回到默认高度', async () => {
    window.localStorage.removeItem('xiaoxi.chat.dockHeight.v1')
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await nextTick()

    const dock = wrapper.find('.xiaoxi-chat--docked')
    const input = wrapper.find('.xiaoxi-chat__input')
    expect(dock.attributes('style')).toContain('height: 232px')
    expect(dock.find('.xiaoxi-chat__stream').exists()).toBe(false)

    // 仅输入文字（未发送）即展开对话容器并显示输入中占位，不产生真实消息
    await input.setValue('我今天适合练什么？')
    await nextTick()
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 560px')
    expect(dock.classes()).toContain('xiaoxi-chat--active')
    expect(dock.find('.xiaoxi-chat__stream').exists()).toBe(true)
    expect(dock.find('.xiaoxi-chat__composing').exists()).toBe(true)
    expect(dock.findAll('.xiaoxi-chat__message')).toHaveLength(0)
    expect(mocks.sendChat).not.toHaveBeenCalled()

    // 清空草稿（仅空白字符）后平滑回落到默认紧凑高度，消息区与占位一起隐藏
    await input.setValue('   ')
    await nextTick()
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 232px')
    expect(dock.find('.xiaoxi-chat__stream').exists()).toBe(false)
    expect(dock.find('.xiaoxi-chat__composing').exists()).toBe(false)
    wrapper.unmount()
  })

  it('输入展开后清空草稿精确恢复用户原来的紧凑拖拽高度（132px），不强制抬回 232px', async () => {
    window.localStorage.setItem('xiaoxi.chat.dockHeight.v1', '132')
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await nextTick()

    const dock = wrapper.find('.xiaoxi-chat--docked')
    const input = wrapper.find('.xiaoxi-chat__input')
    expect(dock.attributes('style')).toContain('height: 132px')
    expect(dock.classes()).toContain('xiaoxi-chat--compact')

    await input.setValue('我今天适合练什么？')
    await nextTick()
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 560px')
    expect(dock.classes()).toContain('xiaoxi-chat--active')

    await input.setValue('')
    await nextTick()
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 132px')
    expect(dock.classes()).toContain('xiaoxi-chat--compact')
    expect(window.localStorage.getItem('xiaoxi.chat.dockHeight.v1')).toBe('132')
    wrapper.unmount()
  })

  it('输入展开期间拖拽调整高度后清空草稿，保留手动拖拽高度不回滚', async () => {
    window.localStorage.removeItem('xiaoxi.chat.dockHeight.v1')
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await nextTick()

    const dock = wrapper.find('.xiaoxi-chat--docked')
    const input = wrapper.find('.xiaoxi-chat__input')
    await input.setValue('我想调整对话区高度')
    await nextTick()
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 560px')

    const handle = wrapper.find('.xiaoxi-chat__resize')
    handle.element.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientY: 300, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointermove', { clientY: 480, bubbles: true }))
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 380px')
    window.dispatchEvent(new MouseEvent('pointerup', { clientY: 480, bubbles: true }))
    await nextTick()

    await input.setValue('')
    await nextTick()
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 380px')
    expect(window.localStorage.getItem('xiaoxi.chat.dockHeight.v1')).toBe('380')
    wrapper.unmount()
  })

  it('输入框仅聚焦未输入时也暂停 30 秒空闲自动收起，失焦后重新计时', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'Date'],
    })
    const wrapper = mountAssistant()
    await vi.advanceTimersByTimeAsync(0)
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()

    const input = wrapper.find('.xiaoxi-chat__input')
    await input.trigger('focus')
    await vi.advanceTimersByTimeAsync(60_000)
    await nextTick()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)

    await input.trigger('blur')
    await vi.advanceTimersByTimeAsync(29_999)
    await nextTick()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(400)
    await nextTick()
    expect(wrapper.find('.xiaoxi-fab').attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('移动端软键盘弹起时用 visualViewport 约束面板到可视区，关闭后恢复原样式', async () => {
    const listeners: Record<string, Array<() => void>> = {}
    const vv = {
      height: 400,
      offsetTop: 80,
      addEventListener: vi.fn((type: string, handler: () => void) => {
        listeners[type] = [...(listeners[type] ?? []), handler]
      }),
      removeEventListener: vi.fn((type: string, handler: () => void) => {
        listeners[type] = (listeners[type] ?? []).filter((item) => item !== handler)
      }),
    }
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv })
    try {
      const wrapper = mountAssistant()
      await flushPromises()
      await wrapper.find('.xiaoxi-fab').trigger('click')
      await flushPromises()
      await nextTick()
      await new Promise((resolve) => window.setTimeout(resolve, 40))

      const panel = wrapper.find('#xiaoxi-panel')
      expect(panel.attributes('style')).toContain('top: 80px')
      expect(panel.attributes('style')).toContain('height: 400px')
      expect(panel.attributes('style')).toContain('max-height: 400px')

      vv.height = 768
      listeners.resize?.forEach((handler) => handler())
      await new Promise((resolve) => window.setTimeout(resolve, 40))
      await nextTick()
      expect(panel.attributes('style') ?? '').not.toContain('height: 400px')
      expect(panel.attributes('style') ?? '').not.toContain('top: 80px')

      wrapper.unmount()
      expect(vv.removeEventListener).toHaveBeenCalled()
      expect(listeners.resize ?? []).toHaveLength(0)
      expect(listeners.scroll ?? []).toHaveLength(0)
    } finally {
      delete (window as unknown as { visualViewport?: unknown }).visualViewport
    }
  })

  it('快捷摘要可一键送入真实 AI 对话深入回答', async () => {
    const wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()

    const chip = wrapper.findAll('.xiaoxi-quick__item').find((button) => button.text() === '今天练什么？')
    await chip!.trigger('click')
    await flushPromises()
    const aiBtn = wrapper.find('.xiaoxi-reply__ai-btn')
    expect(aiBtn.exists()).toBe(true)
    expect(aiBtn.text()).toContain('AI 深入回答')

    await aiBtn.trigger('click')
    await flushPromises()
    // 顶部摘要高亮收起（Transition 测试桩会保留退场节点，因此检查激活态与对话内容）
    expect(wrapper.findAll('.xiaoxi-quick__item--active')).toHaveLength(0)
    expect(mocks.sendChat).toHaveBeenCalledWith({ message: '今天练什么？', history: [] })
    const messages = wrapper.findAll('.xiaoxi-chat__message')
    expect(messages).toHaveLength(2)
    expect(messages[1].text()).toContain('可以先按今天的训练安排来做')
    wrapper.unmount()
  })

  it('助手回复支持复制并展示复制成功反馈', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    try {
      const wrapper = mountAssistant()
      await wrapper.find('.xiaoxi-fab').trigger('click')
      await flushPromises()
      await wrapper.findAll('.xiaoxi-chat__quick-item')[0].trigger('click')
      await flushPromises()

      const actions = wrapper.findAll('.xiaoxi-chat__message--assistant .xiaoxi-chat__msg-action')
      const copyBtn = actions.find((button) => button.text() === '复制')
      expect(copyBtn).toBeTruthy()
      await copyBtn!.trigger('click')
      await flushPromises()
      expect(writeText).toHaveBeenCalledWith(chatReply.reply)
      expect(actions[0].text()).toBe('已复制')
      expect(wrapper.find('.xiaoxi-chat__message--assistant .xiaoxi-chat__meta').text()).toContain('大模型生成 · 已通过输出校验')
      wrapper.unmount()
    } finally {
      delete (navigator as unknown as { clipboard?: unknown }).clipboard
    }
  })

  it('最新助手回复支持重新回答，且不会重复追加用户消息', async () => {
    mocks.sendChat
      .mockResolvedValueOnce(chatReply)
      .mockResolvedValueOnce({ ...chatReply, reply: '第二次回答：先热身，再做 3 组 30 米加速跑。' })
    const wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await wrapper.findAll('.xiaoxi-chat__quick-item')[0].trigger('click')
    await flushPromises()

    const regenerate = wrapper.findAll('.xiaoxi-chat__message--assistant .xiaoxi-chat__msg-action')
      .find((button) => button.text() === '重新回答')
    expect(regenerate).toBeTruthy()
    await regenerate!.trigger('click')
    await flushPromises()

    expect(mocks.sendChat).toHaveBeenCalledTimes(2)
    expect(mocks.sendChat).toHaveBeenLastCalledWith({ message: '我今天练什么？', history: [] })
    expect(wrapper.findAll('.xiaoxi-chat__message--user')).toHaveLength(1)
    expect(wrapper.findAll('.xiaoxi-chat__message--assistant')).toHaveLength(1)
    expect(wrapper.find('.xiaoxi-chat__message--assistant').text()).toContain('第二次回答')
    wrapper.unmount()
  })

  it('输入框支持 Enter 发送、Shift+Enter 换行，并忽略输入法候选阶段的回车', async () => {
    const wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    const input = wrapper.find('.xiaoxi-chat__input')
    expect(input.attributes('enterkeyhint')).toBe('send')
    await input.setValue('回车发送的问题')

    await input.trigger('keydown', { key: 'Enter', shiftKey: true })
    await flushPromises()
    expect(mocks.sendChat).not.toHaveBeenCalled()

    await input.trigger('keydown', { key: 'Enter', isComposing: true })
    await flushPromises()
    expect(mocks.sendChat).not.toHaveBeenCalled()

    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(mocks.sendChat).toHaveBeenCalledWith({ message: '回车发送的问题', history: [] })
    expect(wrapper.findAll('.xiaoxi-chat__message')).toHaveLength(2)
    wrapper.unmount()
  })

  it('默认档首屏、面板标题与对话头像均使用默认 SVG 标识', async () => {
    const wrapper = mountAssistant()
    await flushPromises()

    expect(wrapper.find('.xiaoxi-fab').attributes('data-xiaoxi-skin')).toBe('default')
    expect(wrapper.find('.xiaoxi-fab').classes()).toContain('xiaoxi-skin--default')
    expect(wrapper.find('.xiaoxi-fab__mascot svg.xiaoxi-mascot__glyph').exists()).toBe(true)
    expect(wrapper.find('.xiaoxi-fab__mascot img').exists()).toBe(false)

    const greeting = wrapper.find('.xiaoxi-greeting')
    expect(greeting.exists()).toBe(true)
    expect(greeting.attributes('data-xiaoxi-skin')).toBe('default')
    expect(greeting.classes()).toContain('xiaoxi-skin--default')
    expect(greeting.find('.xiaoxi-greeting__avatar svg.xiaoxi-mascot__glyph').exists()).toBe(true)
    expect(greeting.find('.xiaoxi-greeting__avatar img').exists()).toBe(false)

    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    const panel = wrapper.find('#xiaoxi-panel')
    expect(panel.attributes('data-xiaoxi-skin')).toBe('default')
    expect(panel.classes()).toContain('xiaoxi-skin--default')
    expect(panel.find('.xiaoxi-brand__mascot svg.xiaoxi-mascot__glyph').exists()).toBe(true)
    expect(panel.find('.xiaoxi-brand__mascot img').exists()).toBe(false)

    await wrapper.findAll('.xiaoxi-chat__quick-item')[0].trigger('click')
    await flushPromises()
    const chatAvatar = wrapper.find('.xiaoxi-chat__message--assistant .xiaoxi-chat__avatar')
    expect(chatAvatar.find('svg.xiaoxi-mascot__glyph').exists()).toBe(true)
    expect(chatAvatar.find('img').exists()).toBe(false)
    wrapper.unmount()
  })

  it('切换界面风格即时生效并持久化，保留对话与输入草稿且不触发刷新', async () => {
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await new Promise((resolve) => window.setTimeout(resolve, 300))
    const toggle = wrapper.find('.xiaoxi-skin-toggle')
    expect(toggle.exists()).toBe(true)
    expect(toggle.attributes('aria-label')).toBe('切换界面风格为卡通（当前默认）')
    expect(toggle.attributes('title')).toBe('切换界面风格为卡通（当前默认）')
    const weatherCalls = mocks.fetchWeather.mock.calls.length
    const summaryCalls = mocks.fetchSummary.mock.calls.length

    await wrapper.findAll('.xiaoxi-chat__quick-item')[0].trigger('click')
    await flushPromises()
    const messageCount = wrapper.findAll('.xiaoxi-chat__message').length
    expect(messageCount).toBeGreaterThan(0)
    await wrapper.find('.xiaoxi-chat__input').setValue('保留的草稿')

    await toggle.trigger('click')
    await flushPromises()
    expect(window.localStorage.getItem(ASSISTANT_SKIN_STORAGE_KEY)).toBe('cartoon')
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    expect(wrapper.find('.xiaoxi-skin-toggle').attributes('aria-label')).toBe('切换界面风格为默认（当前卡通）')
    expect(wrapper.findAll('.xiaoxi-mascot__img').length).toBeGreaterThan(0)
    const glyphContainers = wrapper
      .findAll('.xiaoxi-mascot__glyph')
      .map((node) => node.element.closest('.xiaoxi-greeting, .xiaoxi-fab, .xiaoxi-poke-bubble, .xiaoxi-panel')?.className)
    expect(glyphContainers).toEqual([])
    expect(wrapper.findAll('.xiaoxi-chat__message')).toHaveLength(messageCount)
    expect((wrapper.find('.xiaoxi-chat__input').element as HTMLTextAreaElement).value).toBe('保留的草稿')
    expect(mocks.fetchWeather.mock.calls.length).toBe(weatherCalls)
    expect(mocks.fetchSummary.mock.calls.length).toBe(summaryCalls)

    await wrapper.find('.xiaoxi-skin-toggle').trigger('click')
    await flushPromises()
    expect(window.localStorage.getItem(ASSISTANT_SKIN_STORAGE_KEY)).toBe('default')
    expect(wrapper.find('.xiaoxi-skin-toggle').attributes('aria-label')).toBe('切换界面风格为卡通（当前默认）')
    expect(wrapper.findAll('.xiaoxi-mascot__img')).toHaveLength(0)
    expect(wrapper.find('.xiaoxi-mascot__glyph').exists()).toBe(true)
    expect(wrapper.findAll('.xiaoxi-chat__message')).toHaveLength(messageCount)
    expect((wrapper.find('.xiaoxi-chat__input').element as HTMLTextAreaElement).value).toBe('保留的草稿')
    wrapper.unmount()
  })

  it('预置卡通档偏好重挂载后保持卡通，非法存储值回退默认', async () => {
    window.localStorage.setItem(ASSISTANT_SKIN_STORAGE_KEY, 'cartoon')
    initializeAssistantSkin(true)
    const cartoon = mountAssistant()
    await flushPromises()
    expect(cartoon.find('.xiaoxi-fab').attributes('data-xiaoxi-skin')).toBe('cartoon')
    expect(cartoon.find('.xiaoxi-fab').classes()).toContain('xiaoxi-skin--cartoon')
    expect(cartoon.find('.xiaoxi-fab__mascot img').exists()).toBe(true)
    expect(cartoon.find('.xiaoxi-fab__mascot svg').exists()).toBe(false)
    cartoon.unmount()

    window.localStorage.setItem(ASSISTANT_SKIN_STORAGE_KEY, 'skins')
    initializeAssistantSkin(true)
    const fallback = mountAssistant()
    await flushPromises()
    expect(fallback.find('.xiaoxi-fab').attributes('data-xiaoxi-skin')).toBe('default')
    expect(fallback.find('.xiaoxi-fab__mascot svg.xiaoxi-mascot__glyph').exists()).toBe(true)
    expect(fallback.find('.xiaoxi-fab__mascot img').exists()).toBe(false)
    fallback.unmount()
  })

  it('切换按钮位于刷新按钮之前，且当前/后续样式类不改变面板停靠结构', async () => {
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    const buttons = wrapper.findAll('.xiaoxi-panel__actions .xiaoxi-icon-btn')
    expect(buttons).toHaveLength(3)
    expect(buttons[0].classes()).toContain('xiaoxi-skin-toggle')
    expect(buttons[1].attributes('aria-label')).toBe('刷新小析数据')
    expect(buttons[2].attributes('aria-label')).toBe('关闭小析助手')
    wrapper.unmount()
  })
})
