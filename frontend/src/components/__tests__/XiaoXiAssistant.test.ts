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
  ASSISTANT_COLLAPSE_DELAY_STORAGE_KEY,
  ASSISTANT_GREETING_DND_STORAGE_KEY,
  ASSISTANT_MASCOT_ASSETS,
  ASSISTANT_PET_ASSETS,
  ASSISTANT_POSITION_STORAGE_KEY,
  ASSISTANT_SKIN_STORAGE_KEY,
} from '@/utils/assistant'
import { initializeAssistantSkin } from '@/composables/useAssistantSkin'
import {
  ASSISTANT_ACCESSORIES_STORAGE_KEY,
  ASSISTANT_HIDDEN_STORAGE_KEY,
  ASSISTANT_OUTFIT_STORAGE_KEY,
  ASSISTANT_PATROL_STORAGE_KEY,
  assistantOutfitAsset,
  normalizeAssistantOutfit,
} from '@/utils/assistantWardrobe'
import {
  XIAO_XI_WARDROBE_ACTIONS,
  XIAO_XI_WARDROBE_STORAGE_KEY,
  xiaoXiWardrobeFrame,
} from '@/config/xiaoxiWardrobe'
import { pendingNote, scheduleNote, weatherNote } from '@/utils/assistantCompanion'
import { XIAO_XI_CHEER_FRAME_MS, XIAO_XI_WAVE_FRAME_MS } from '@/pet/actions'
import { clearUserLocationFix, setUserLocationFix } from '@/utils/userLocation'

function petX(node: { attributes: (name: string) => string | undefined }): number {
  return Number(node.attributes('data-pet-x'))
}
function petY(node: { attributes: (name: string) => string | undefined }): number {
  return Number(node.attributes('data-pet-y'))
}

const mocks = vi.hoisted(() => ({
  listMyTests: vi.fn(),
  fetchWeather: vi.fn(),
  fetchSummary: vi.fn(),
  generateMoodHint: vi.fn(),
  sendChat: vi.fn(),
  push: vi.fn(),
  route: { fullPath: '/student' },
}))

vi.mock('@/api/student', () => ({ listMyTests: mocks.listMyTests }))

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

function useCompanionClock(time = '18:44:00') {
  vi.useFakeTimers({
    now: new Date(`2026-12-29T${time}`),
    toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'],
  })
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
    clearUserLocationFix()
    window.localStorage.clear()
    initializeAssistantSkin(true)
    mocks.fetchWeather.mockResolvedValue(weather)
    mocks.listMyTests.mockResolvedValue([])
    mocks.fetchSummary.mockResolvedValue(summary)
    mocks.generateMoodHint.mockResolvedValue(moodHint)
    mocks.sendChat.mockResolvedValue(chatReply)
    mocks.push.mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
    clearUserLocationFix()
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
    await flushPromises()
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
    expect(panel.text()).toContain('状态参考')
    expect(panel.text()).toContain('小析提供状态相关性参考，不构成医疗或心理诊断')
    expect(mocks.fetchWeather).toHaveBeenCalledWith('350100')
    expect(mocks.fetchSummary).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('已有定位时天气按当前位置查询，场所页重新定位后自动刷新为当地并显示当前定位标识', async () => {
    setUserLocationFix({ longitude: 121.4737, latitude: 31.2304, coordinateSystem: 'WGS84' }, { notify: false })
    mocks.fetchWeather.mockResolvedValueOnce({ ...weather, adcode: '310000', city: '上海市', located: true })
    const wrapper = mountAssistant()
    await flushPromises()

    expect(mocks.fetchWeather).toHaveBeenCalledWith('350100', {
      longitude: 121.4737,
      latitude: 31.2304,
      coordinateSystem: 'WGS84',
    })
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    let panelText = wrapper.find('#xiaoxi-panel').text()
    expect(panelText).toContain('上海市')
    expect(panelText).toContain('当前定位')

    mocks.fetchWeather.mockResolvedValueOnce({ ...weather, adcode: '110000', city: '北京市', located: true })
    setUserLocationFix({ longitude: 116.397, latitude: 39.908, coordinateSystem: 'WGS84' })
    await flushPromises()

    expect(mocks.fetchWeather).toHaveBeenLastCalledWith('350100', {
      longitude: 116.397,
      latitude: 39.908,
      coordinateSystem: 'WGS84',
    })
    panelText = wrapper.find('#xiaoxi-panel').text()
    expect(panelText).toContain('北京市')
    expect(panelText).toContain('当前定位')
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

  it('挂载不再预加载旧 64 帧衣柜资源；首次切到卡通档再预加载四态头像与桌宠立绘资源', async () => {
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
    // 旧 64 帧衣柜逐帧图（src/assets/mascot/xiaoxi/wardrobe/**）已随旧 DOM 精灵组件下架：
    // 挂载后不再 new Image() 预加载旧 wardrobe/**、frames-64/** 资源。
    expect(sources.filter((src) => src.includes('wardrobe/') || src.includes('frames-64/'))).toEqual([])
    expect(sources).toEqual([])

    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await wrapper.find('.xiaoxi-skin-toggle').trigger('click')
    await flushPromises()
    // 首次切到卡通档才预加载四态头像与桌宠全身立绘资源；全程不请求旧 64 帧衣柜图。
    expect(sources).toEqual([
      ...Object.values(ASSISTANT_MASCOT_ASSETS),
      ...Object.values(ASSISTANT_PET_ASSETS),
    ])

    wrapper.unmount()
    vi.unstubAllGlobals()
  })

  it('四态立绘数据态：收起态与抽屉品牌头像跟随 data-state，模型反馈与雨天休息正确映射', async () => {
    useCartoonSkin()
    const wrapper = mountAssistant()
    await flushPromises()
    // 收起态 FAB 降级立绘与头像同源（新设计四态全身立绘），不再回退旧 64 帧衣柜精灵。
    const fabMascot = wrapper.find('.xiaoxi-fab__mascot .xiaoxi-mascot')
    expect(fabMascot.exists()).toBe(true)
    expect(fabMascot.classes()).toContain('xiaoxi-mascot--pet')
    expect(fabMascot.attributes('data-state')).toBe('remind')
    expect(fabMascot.find('img.xiaoxi-mascot__img--idle').attributes('src')).toBe(ASSISTANT_PET_ASSETS.remind)
    expect(wrapper.find('.xiaoxi-fab__mascot .xiaoxi-pet').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-greeting__avatar .xiaoxi-mascot').attributes('data-state')).toBe('remind')

    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    // 主抽屉品牌头像使用四态立绘：跟随数据态（待办提醒）。
    const brandMascot = wrapper.find('.xiaoxi-brand__mascot .xiaoxi-mascot')
    expect(brandMascot.exists()).toBe(true)
    expect(wrapper.find('.xiaoxi-brand__mascot .xiaoxi-pet').exists()).toBe(false)
    expect(brandMascot.attributes('data-state')).toBe('remind')
    expect(brandMascot.find('img.xiaoxi-mascot__img').attributes('src')).toBe(ASSISTANT_MASCOT_ASSETS.remind)

    await wrapper.findAll('.xiaoxi-mood-chip')[0].trigger('click')
    await wrapper.find('.xiaoxi-primary-btn').trigger('click')
    await flushPromises()
    expect(wrapper.find('.xiaoxi-brand__mascot .xiaoxi-mascot').attributes('data-state')).toBe('happy')
    wrapper.unmount()

    mocks.fetchWeather.mockResolvedValue({ ...weather, weather: '小雨', advice: '有雨，建议室内运动。' })
    const rainyWrapper = mountAssistant()
    await flushPromises()
    expect(rainyWrapper.find('.xiaoxi-greeting__avatar .xiaoxi-mascot').attributes('data-state')).toBe('rest')
    expect(rainyWrapper.find('.xiaoxi-greeting__avatar .xiaoxi-mascot img').attributes('src')).toBe(ASSISTANT_MASCOT_ASSETS.rest)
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
    // 品牌头像为四态立绘：戳一戳按反应态切换 data-state（happy → remind → rest → idle）。
    expect(wrapper.find('.xiaoxi-brand__mascot .xiaoxi-mascot').attributes('data-state')).toBe('happy')

    await avatar.trigger('click')
    await flushPromises()
    expect(wrapper.find('.xiaoxi-poke-bubble').text()).toContain('待办')
    expect(wrapper.find('.xiaoxi-brand__mascot .xiaoxi-mascot').attributes('data-state')).toBe('remind')

    const chips = wrapper.findAll('.xiaoxi-mood-chip')
    await chips[2].trigger('click')
    await flushPromises()
    // 品牌头像已切换四态立绘：选择「疲惫」时同步预览 rest（不再跟随旧 64 帧欢呼帧）。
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

    const target = wrapper.findAll('.xiaoxi-link-btn').find((button) => button.text().includes('今日计划'))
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

  it('打开面板首条消息为动态问候，示例问题统一收敛到对话框上方且不再重复快捷提问', async () => {
    const wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()

    const greeting = wrapper.find('.xiaoxi-welcome__greeting')
    expect(greeting.exists()).toBe(true)
    expect(greeting.text()).toContain('嗨，我是小析！')
    expect(greeting.text()).toContain('今天晴 22℃，微风，挺适合出去活动一下～')
    expect(greeting.attributes('aria-live')).toBe('polite')
    // 整合后：顶部不再重复快捷提问胶囊与本地摘要气泡，提问入口只有对话框上方一行示例问题
    expect(wrapper.find('.xiaoxi-quick').exists()).toBe(false)
    expect(wrapper.findAll('.xiaoxi-quick__item')).toHaveLength(0)
    expect(wrapper.find('.xiaoxi-reply').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('快捷提问')
    expect(wrapper.text()).not.toContain('快捷入口')
    expect(wrapper.find('.xiaoxi-links').exists()).toBe(false)
    const samples = wrapper.find('.xiaoxi-chat-samples')
    expect(samples.exists()).toBe(true)
    expect(samples.findAll('.xiaoxi-chat__quick-item').map((item) => item.text())).toEqual([
      '怎么提高 50 米跑？',
      '如果 50 米跑 7.99 秒会怎样？',
      '最近成绩的短板是什么？',
      '帮我搭配今天的饮食',
    ])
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
    expect(degraded.find('.xiaoxi-quick').exists()).toBe(false)
    expect(degraded.find('.xiaoxi-reply').exists()).toBe(false)
    degraded.unmount()
  })

  it('功能入口就近整合进对应卡片，不再重复出现快捷入口占位', async () => {
    const wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()

    expect(wrapper.find('.xiaoxi-links').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-quick').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-reply').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('快捷入口')
    expect(wrapper.text()).not.toContain('快捷提问')

    const linkLabels = wrapper.findAll('.xiaoxi-link-btn').map((button) => button.text())
    expect(linkLabels).toContain('附近运动场所')
    expect(linkLabels).toContain('授权设置')
    expect(linkLabels).toContain('今日计划')
    expect(linkLabels).toContain('查看周报')
    expect(wrapper.find('.xiaoxi-metric__link').text()).toContain('饮食参考')
    expect(wrapper.find('.xiaoxi-chip--action').text()).toContain('通知 · 未读')
    // 同一入口不再重复：今日计划只出现在今日概览的课次卡片里，周报只出现一次
    expect(linkLabels.filter((label) => label === '今日计划')).toHaveLength(1)
    expect(linkLabels.filter((label) => label === '查看周报')).toHaveLength(1)

    const venue = wrapper.findAll('.xiaoxi-link-btn').find((button) => button.text() === '附近运动场所')
    expect(venue).toBeTruthy()
    await venue!.trigger('click')
    await flushPromises()
    expect(mocks.push).toHaveBeenCalledWith('/student/ext/venues')
    expect(wrapper.find('.xiaoxi-fab').attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('饮食参考指标卡与通知未读按钮可直达对应页面', async () => {
    const wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()

    const dietMetric = wrapper.find('.xiaoxi-metric--action')
    expect(dietMetric.exists()).toBe(true)
    expect(dietMetric.text()).toContain('近 3 天饮食参考')
    await dietMetric.trigger('click')
    await flushPromises()
    expect(mocks.push).toHaveBeenCalledWith('/student/growth/meals')
    wrapper.unmount()

    const second = mountAssistant()
    await second.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    const notify = second.find('.xiaoxi-chip--action')
    expect(notify.text()).toContain('通知 · 未读')
    await notify.trigger('click')
    await flushPromises()
    expect(mocks.push).toHaveBeenCalledWith('/notifications')
    second.unmount()
  })

  it('对话问答：快捷推荐问题发送对话，显示加载态、逐条 AI 标识并支持清空对话', async () => {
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
      '怎么提高 50 米跑？',
      '如果 50 米跑 7.99 秒会怎样？',
      '最近成绩的短板是什么？',
      '帮我搭配今天的饮食',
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

    const clear = wrapper.findAll('.xiaoxi-chat .xiaoxi-link-btn').find((button) => button.text() === '清空对话')
    expect(clear).toBeTruthy()
    await clear!.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.xiaoxi-chat__message')).toHaveLength(0)
    expect(wrapper.find('.xiaoxi-chat__loading').exists()).toBe(false)
    wrapper.unmount()
  })

  it('示例问题标题行自带收纳箭头：收起只隐藏示例条、不拉伸对话容器；隐藏后标题旁箭头可再次展开', async () => {
    window.localStorage.removeItem('xiaoxi.chat.dockHeight.v1')
    window.localStorage.removeItem('xiaoxi.chat.history.v1')
    const wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await nextTick()

    const panel = wrapper.find('#xiaoxi-panel')
    const dock = wrapper.get('.xiaoxi-chat--docked')
    const toggle = panel.get('[data-testid="xiaoxi-chat-samples-toggle"]')
    expect(panel.find('.xiaoxi-chat-samples').exists()).toBe(true)
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(toggle.attributes('aria-label')).toBe('收起示例问题')
    expect(dock.attributes('style')).toContain('height: 112px')
    // 历史对话标题旁保留折叠入口；示例问题标题行内也提供直接收纳箭头。
    expect(panel.get('.xiaoxi-chat__heading').find('[data-testid="xiaoxi-chat-samples-toggle"]').exists()).toBe(true)
    const collapse = panel.get('.xiaoxi-chat-samples__head [data-testid="xiaoxi-chat-samples-collapse"]')
    expect(collapse.attributes('aria-expanded')).toBe('true')
    expect(collapse.attributes('aria-label')).toBe('收起示例问题')
    expect(collapse.attributes('aria-controls')).toBe('xiaoxi-chat-samples')

    await collapse.trigger('click')
    await flushPromises()
    await nextTick()
    expect(panel.find('.xiaoxi-chat-samples').exists()).toBe(false)
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(toggle.attributes('aria-label')).toBe('展开示例问题')
    // 空闲态收纳示例条只隐藏示例问题，对话容器保持原紧凑高度（112px），不会被拉伸出一块空白。
    expect(dock.attributes('style')).toContain('height: 112px')
    expect(panel.get('.xiaoxi-chat__resize').attributes('aria-valuenow')).toBe('112')
    expect(dock.classes()).toContain('xiaoxi-chat--compact')

    await toggle.trigger('click')
    await flushPromises()
    await nextTick()
    expect(panel.find('.xiaoxi-chat-samples').exists()).toBe(true)
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(panel.find('.xiaoxi-chat-samples__head [data-testid="xiaoxi-chat-samples-collapse"]').exists()).toBe(true)
    expect(dock.attributes('style')).toContain('height: 112px')

    // 从历史对话标题旁箭头再次收起同样不拉伸容器。
    await toggle.trigger('click')
    await flushPromises()
    await nextTick()
    expect(panel.find('.xiaoxi-chat-samples').exists()).toBe(false)
    expect(dock.attributes('style')).toContain('height: 112px')
    expect(panel.get('.xiaoxi-chat__resize').attributes('aria-valuenow')).toBe('112')
    wrapper.unmount()
  })

  it('提问完成后示例问题隐藏并在重新打开时保持隐藏，可通过标题旁箭头在展开对话中重新查看', async () => {
    window.localStorage.removeItem('xiaoxi.chat.dockHeight.v1')
    window.localStorage.removeItem('xiaoxi.chat.history.v1')
    mocks.sendChat.mockResolvedValue(chatReply)
    let wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await nextTick()

    const firstQuick = wrapper.findAll('.xiaoxi-chat-samples .xiaoxi-chat__quick-item')[0]
    await firstQuick.trigger('click')
    await flushPromises()
    await nextTick()
    expect(wrapper.find('.xiaoxi-chat-samples').exists()).toBe(false)
    expect(wrapper.get('.xiaoxi-chat--docked').attributes('style')).toContain('height: 560px')

    // 展开态下箭头可重新展开示例问题；再点示例问题会再次提问并收起。
    const toggle = wrapper.get('[data-testid="xiaoxi-chat-samples-toggle"]')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    await toggle.trigger('click')
    await flushPromises()
    await nextTick()
    expect(wrapper.find('.xiaoxi-chat-samples').exists()).toBe(true)
    expect(toggle.attributes('aria-expanded')).toBe('true')
    await wrapper.findAll('.xiaoxi-chat-samples .xiaoxi-chat__quick-item')[1].trigger('click')
    await flushPromises()
    await nextTick()
    expect(mocks.sendChat).toHaveBeenCalledTimes(2)
    expect(wrapper.find('.xiaoxi-chat-samples').exists()).toBe(false)
    wrapper.unmount()

    // 重新挂载（本机有旧对话历史但本次尚未提问）：打开抽屉仍默认展开示例问题，不能被旧历史误隐藏。
    wrapper = mountAssistant()
    await flushPromises()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await nextTick()
    expect(wrapper.findAll('.xiaoxi-chat-samples .xiaoxi-chat__quick-item')).toHaveLength(4)
    expect(wrapper.get('.xiaoxi-chat--docked').attributes('style')).toContain('height: 112px')
    expect(wrapper.get('[data-testid="xiaoxi-chat-samples-toggle"]').attributes('aria-expanded')).toBe('true')

    // 点开旧历史记录回看对话时，示例问题自动收起，对话容器展开显示消息。
    await wrapper.get('.xiaoxi-chat__history-open').trigger('click')
    await flushPromises()
    await nextTick()
    expect(wrapper.find('.xiaoxi-chat-samples').exists()).toBe(false)
    expect(wrapper.get('[data-testid="xiaoxi-chat-samples-toggle"]').attributes('aria-expanded')).toBe('false')
    expect(wrapper.get('.xiaoxi-chat--docked').attributes('style')).toContain('height: 560px')
    expect(wrapper.find('.xiaoxi-chat__stream .xiaoxi-chat__messages').exists()).toBe(true)
    wrapper.unmount()
  })

  it('对话完成后容器按抽屉真实可用高度占满问候区以下空间，不再被 560px 上限截断', async () => {
    window.localStorage.removeItem('xiaoxi.chat.dockHeight.v1')
    window.localStorage.removeItem('xiaoxi.chat.history.v1')
    mocks.sendChat.mockResolvedValueOnce(chatReply)
    const wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await nextTick()

    // 模拟桌面抽屉真实布局：面板高 820、头部 94、页脚 34，仅给顶部问候区保留 76px。
    const panelEl = wrapper.get('#xiaoxi-panel').element as HTMLElement
    const headEl = wrapper.get('.xiaoxi-panel__head').element as HTMLElement
    const footEl = wrapper.get('.xiaoxi-panel__foot').element as HTMLElement
    Object.defineProperty(panelEl, 'clientHeight', { configurable: true, value: 820 })
    Object.defineProperty(headEl, 'offsetHeight', { configurable: true, value: 94 })
    Object.defineProperty(footEl, 'offsetHeight', { configurable: true, value: 34 })

    await wrapper.get('.xiaoxi-chat-samples .xiaoxi-chat__quick-item').trigger('click')
    await flushPromises()
    await nextTick()

    const dock = wrapper.get('.xiaoxi-chat--docked')
    // 可用高度 = 820 - 94 - 34 - 76 = 616px：对话容器铺满问候区以下到页脚上沿的区域。
    expect(dock.attributes('style')).toContain('height: 616px')
    expect(dock.attributes('style')).toContain('max-height: 616px')
    expect(wrapper.get('.xiaoxi-chat__resize').attributes('aria-valuenow')).toBe('616')
    expect(wrapper.find('.xiaoxi-chat-samples').exists()).toBe(false)
    expect(dock.find('.xiaoxi-chat__stream .xiaoxi-chat__messages').exists()).toBe(true)
    wrapper.unmount()
  })

  it('问答接口 404 时保留重试，错误区随内容撑高且不锁死对话区高度', async () => {
    mocks.sendChat.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', '请求的资源不存在'))
    const wrapper = mountAssistant()
    await wrapper.get('.xiaoxi-fab').trigger('click')
    await flushPromises()
    const dock = wrapper.get('.xiaoxi-chat--docked')
    await wrapper.get('.xiaoxi-chat-samples .xiaoxi-chat__quick-item').trigger('click')
    await flushPromises()
    const style = (dock.element as HTMLElement).style
    expect(style.height).toBe('112px')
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

    // 默认只保留「对话框」（标题 + 单行输入 + 发送），示例问题位于对话框上级
    expect(dock.find('.xiaoxi-chat__head h3').text()).toBe('历史对话')
    expect(dock.find('.xiaoxi-chat__head').text()).not.toContain('最近 8 轮')
    // 可收纳的是会话区域：标题/消息在 .xiaoxi-chat__history 内，输入表单固定在外层、不随会话区滚动或压缩
    const history = dock.get('.xiaoxi-chat__history')
    expect(history.find('.xiaoxi-chat__head').exists()).toBe(true)
    expect(history.find('.xiaoxi-chat__form').exists()).toBe(false)
    expect(history.find('.xiaoxi-chat__resize').exists()).toBe(false)
    expect(dock.find('.xiaoxi-chat__form').exists()).toBe(true)
    expect(dock.find(':scope > .xiaoxi-chat__form').exists()).toBe(true)
    // 输入框上方有独立的抽屉边界线，位于会话区与固定输入表单之间
    const divider = dock.get('.xiaoxi-chat__divider')
    expect(dock.find('.xiaoxi-chat__divider').exists()).toBe(true)
    expect(divider.element.previousElementSibling).toBe(history.element)
    expect(divider.element.nextElementSibling).toBe(dock.get('.xiaoxi-chat__form').element)
    expect(history.find('.xiaoxi-chat__stream').exists()).toBe(false)
    expect(dock.attributes('style')).toContain('height: 112px')
    expect(dock.classes()).toContain('xiaoxi-chat--compact')
    const handle = dock.find('.xiaoxi-chat__resize')
    expect(handle.exists()).toBe(true)
    expect(handle.attributes('role')).toBe('separator')
    expect(handle.attributes('aria-orientation')).toBe('horizontal')
    expect(dock.find('.xiaoxi-chat__stream').exists()).toBe(false)
    expect(dock.find('.xiaoxi-chat__form').exists()).toBe(true)
    expect(dock.find('.xiaoxi-chat__composer .xiaoxi-chat__send').exists()).toBe(true)
    expect(dock.find('.xiaoxi-chat__foot').exists()).toBe(false)
    expect(dock.find('.xiaoxi-chat__form').text()).not.toContain('/500')
    expect(dock.find('.xiaoxi-chat__quick').exists()).toBe(false)
    expect(dock.findAll('.xiaoxi-chat__quick-item')).toHaveLength(0)
    const samples = panel.find('.xiaoxi-chat-samples')
    expect(samples.exists()).toBe(true)
    expect(samples.findAll('.xiaoxi-chat__quick-item')).toHaveLength(4)
    expect(children.indexOf(samples.element)).toBeLessThan(children.indexOf(dock.element))
    expect(children.indexOf(body.element)).toBeLessThan(children.indexOf(samples.element))
    expect(dock.findAll('.xiaoxi-link-btn').some((button) => button.text() === '清空对话')).toBe(true)

    // 点击示例问题发起对话 → 示例条隐藏、容器弹开到 560px，并在容器内消息滚动区展示问答
    await samples.find('.xiaoxi-chat__quick-item').trigger('click')
    await flushPromises()
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 560px')
    expect(panel.find('.xiaoxi-chat-samples').exists()).toBe(false)
    expect(dock.find('.xiaoxi-chat__stream .xiaoxi-chat__messages').exists()).toBe(true)
    expect(dock.findAll('.xiaoxi-chat__message')).toHaveLength(2)
    expect(body.find('.xiaoxi-chat__messages').exists()).toBe(false)

    // 清空对话 → 回到默认紧凑高度、隐藏消息滚动区，示例问题重新出现
    await dock.findAll('.xiaoxi-link-btn').find((button) => button.text() === '清空对话')!.trigger('click')
    await nextTick()
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 112px')
    expect(dock.find('.xiaoxi-chat__stream').exists()).toBe(false)
    expect(panel.find('.xiaoxi-chat-samples').exists()).toBe(true)
    wrapper.unmount()
  })

  it('对话历史记录条：发送问答后写入本机并可点击回看，重新挂载后仍保留', async () => {
    window.localStorage.removeItem('xiaoxi.chat.history.v1')
    mocks.sendChat.mockResolvedValue(chatReply)
    let wrapper = mountAssistant()
    await flushPromises()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await nextTick()

    const dock = wrapper.find('.xiaoxi-chat--docked')
    const input = wrapper.find('.xiaoxi-chat__input')
    const form = wrapper.find('.xiaoxi-chat__form')
    await input.setValue('第一问：今晚练什么？')
    await form.trigger('submit')
    await flushPromises()
    await nextTick()
    expect(dock.findAll('.xiaoxi-chat__history-item')).toHaveLength(1)
    expect(dock.find('.xiaoxi-chat__history-item').text()).toContain('第一问：今晚练什么？')
    const storedAfterFirst = JSON.parse(window.localStorage.getItem('xiaoxi.chat.history.v1') || '[]')
    expect(storedAfterFirst).toHaveLength(1)
    expect(storedAfterFirst[0].question).toBe('第一问：今晚练什么？')
    expect(storedAfterFirst[0].answer).toBe(chatReply.reply)

    await input.setValue('第二问：今天吃什么？')
    await form.trigger('submit')
    await flushPromises()
    await nextTick()
    const items = dock.findAll('.xiaoxi-chat__history-item')
    expect(items).toHaveLength(2)
    // 最新记录排在最左侧，旧记录向右依次排列
    expect(items[0].text()).toContain('第二问：今天吃什么？')
    expect(items[1].text()).toContain('第一问：今晚练什么？')

    // 点击旧记录可回看该轮问答，并高亮当前记录
    await items[1].find('.xiaoxi-chat__history-open').trigger('click')
    await nextTick()
    const messages = dock.findAll('.xiaoxi-chat__message')
    expect(messages).toHaveLength(2)
    expect(messages[0].text()).toContain('第一问：今晚练什么？')
    expect(messages[1].text()).toContain(chatReply.reply)
    expect(dock.findAll('.xiaoxi-chat__history-item')[1].classes()).toContain('is-active')
    wrapper.unmount()

    // 重新挂载后从 localStorage 恢复历史记录条
    wrapper = mountAssistant()
    await flushPromises()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.xiaoxi-chat__history-item')).toHaveLength(2)
    wrapper.unmount()
  })

  it('历史对话支持搜索过滤、单条删除与清空，删除当前查看记录后收回紧凑态', async () => {
    window.localStorage.setItem('xiaoxi.chat.history.v1', JSON.stringify([
      { id: 'h1', question: '最近成绩的短板是什么？', answer: '先关注 50 米跑和耐力跑。', createdAt: 3 },
      { id: 'h2', question: '帮我搭配今天的饮食', answer: '早餐建议鸡蛋和燕麦。', createdAt: 2 },
      { id: 'h3', question: '今晚适合练什么？', answer: '可以做 20 分钟下肢力量。', createdAt: 1 },
    ]))
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await nextTick()

    const dock = wrapper.find('.xiaoxi-chat--docked')
    expect(dock.findAll('.xiaoxi-chat__history-item')).toHaveLength(3)
    const search = dock.find('.xiaoxi-chat__history-search-input')
    expect(search.attributes('placeholder')).toBe('搜索对话')
    await search.setValue('饮食')
    expect(dock.findAll('.xiaoxi-chat__history-item')).toHaveLength(1)
    expect(dock.find('.xiaoxi-chat__history-item').text()).toContain('帮我搭配今天的饮食')

    await search.setValue('没有这条记录')
    expect(dock.find('.xiaoxi-chat__history-strip').exists()).toBe(false)
    expect(dock.find('.xiaoxi-chat__history-empty').text()).toBe('无匹配对话')

    await dock.find('.xiaoxi-chat__history-search-clear').trigger('click')
    expect(dock.findAll('.xiaoxi-chat__history-item')).toHaveLength(3)

    // 查看“饮食”记录后单独删除：仅移除这一条并清掉当前正在查看的内容
    await dock.findAll('.xiaoxi-chat__history-open')[1].trigger('click')
    await nextTick()
    expect(dock.find('.xiaoxi-chat__stream').exists()).toBe(true)
    await dock.findAll('.xiaoxi-chat__history-delete')[1].trigger('click')
    await nextTick()
    await nextTick()
    expect(dock.findAll('.xiaoxi-chat__history-item')).toHaveLength(2)
    expect(dock.text()).not.toContain('帮我搭配今天的饮食')
    expect(dock.find('.xiaoxi-chat__stream').exists()).toBe(false)
    // 删除当前查看记录后回到未提问的空会话状态：示例问题恢复展开，对话容器回到底部 112px（其它历史记录仍保留）。
    expect(wrapper.find('.xiaoxi-chat-samples').exists()).toBe(true)
    expect(dock.attributes('style')).toContain('height: 112px')
    expect(JSON.parse(window.localStorage.getItem('xiaoxi.chat.history.v1') || '[]').map((item: { id: string }) => item.id))
      .toEqual(['h1', 'h3'])

    // 清空对话同时清空全部历史记录并恢复空态提示
    const clear = dock.findAll('.xiaoxi-link-btn').find((button) => button.text() === '清空对话')!
    expect(clear.attributes('disabled')).toBeUndefined()
    await clear.trigger('click')
    await nextTick()
    expect(dock.findAll('.xiaoxi-chat__history-item')).toHaveLength(0)
    expect(dock.find('.xiaoxi-chat__history-empty').text()).toBe('暂无对话记录')
    expect(JSON.parse(window.localStorage.getItem('xiaoxi.chat.history.v1') || '[]')).toEqual([])
    wrapper.unmount()
  })

  it('对话历史记录条支持左右拖动查看，拖动后的同一次点击不会误触发打开记录', async () => {
    window.localStorage.setItem('xiaoxi.chat.history.v1', JSON.stringify([
      { id: 'h1', question: '第一条记录', answer: '回答一', createdAt: 3 },
      { id: 'h2', question: '第二条记录', answer: '回答二', createdAt: 2 },
      { id: 'h3', question: '第三条记录', answer: '回答三', createdAt: 1 },
    ]))
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    const dock = wrapper.find('.xiaoxi-chat--docked')
    const strip = dock.find('.xiaoxi-chat__history-strip')
    const stripEl = strip.element as HTMLElement
    Object.defineProperty(stripEl, 'scrollWidth', { configurable: true, value: 420 })
    Object.defineProperty(stripEl, 'clientWidth', { configurable: true, value: 120 })
    stripEl.scrollLeft = 0

    stripEl.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 200, bubbles: true }))
    stripEl.dispatchEvent(new MouseEvent('pointermove', { clientX: 145, bubbles: true }))
    await nextTick()
    expect(stripEl.scrollLeft).toBe(55)
    expect(strip.classes()).toContain('xiaoxi-chat__history-strip--dragging')
    stripEl.dispatchEvent(new MouseEvent('pointerup', { clientX: 145, bubbles: true }))
    await nextTick()
    expect(strip.classes()).not.toContain('xiaoxi-chat__history-strip--dragging')

    // 滚轮纵向滚动也映射为横向查看记录
    stripEl.dispatchEvent(new WheelEvent('wheel', { deltaY: 40, bubbles: true, cancelable: true }))
    expect(stripEl.scrollLeft).toBe(95)

    // 拖动结束后紧跟的 click 被拦截，不误打开记录；再次点击才正常打开
    await strip.findAll('.xiaoxi-chat__history-open')[0].trigger('click')
    expect(dock.find('.xiaoxi-chat__stream').exists()).toBe(false)
    await strip.findAll('.xiaoxi-chat__history-open')[0].trigger('click')
    await nextTick()
    expect(dock.find('.xiaoxi-chat__stream').exists()).toBe(true)
    wrapper.unmount()
  })

  it('收起态小气泡可拖动进入拎起，松手停留在任意落点并记忆位置，不误弹面板，点击仍可展开', async () => {
    useCompanionClock()
    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 200, y: 200 }))
    const wrapper = mountAssistant()
    await flushPromises()
    const fab = wrapper.find('.xiaoxi-fab')
    expect(fab.attributes('aria-label')).toBe('打开小析助手')
    expect(fab.attributes('style') ?? '').toContain('200px')

    fab.element.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 300, clientY: 300, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 340, clientY: 320, bubbles: true }))
    await nextTick()
    // 进入 lifted：暂停散步并切到拎起帧；拖拽期间位置跟随指针。
    expect(fab.attributes('data-lifted')).toBe('true')
    expect(fab.attributes('data-lift-frame')).toBe('lifted_1')
    window.dispatchEvent(new MouseEvent('pointerup', { clientX: 340, clientY: 320, bubbles: true }))
    await nextTick()

    // 拖拽松手后的合成 click 被守卫吞掉，不误弹面板。
    await fab.trigger('click')
    await flushPromises()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(false)

    // 松手后原地停留在拖拽落点 (240, 220)，不再坠回底部基线，并写入站位记忆。
    expect(fab.attributes('data-lifted')).toBe('false')
    expect(fab.attributes('data-lift-falling')).toBe('false')
    expect(petX(fab)).toBe(240)
    expect(petY(fab)).toBe(220)
    expect(JSON.parse(window.localStorage.getItem(ASSISTANT_POSITION_STORAGE_KEY) ?? '{}')).toEqual({
      x: 240,
      y: 220,
    })
    await vi.advanceTimersByTimeAsync(1200)
    await nextTick()
    expect(petY(fab)).toBe(220)
    expect(fab.attributes('style') ?? '').toContain('240px')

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

  it('按住满 120ms 不移动也进入拎起，松手原地定格不坠底', async () => {
    useCompanionClock()
    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 200, y: 300 }))
    const wrapper = mountAssistant()
    await flushPromises()
    const fab = wrapper.find('.xiaoxi-fab')
    fab.element.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 200, clientY: 300, bubbles: true }))
    await nextTick()
    expect(fab.attributes('data-lifted')).toBe('false')
    await vi.advanceTimersByTimeAsync(119)
    await nextTick()
    expect(fab.attributes('data-lifted')).toBe('false')
    await vi.advanceTimersByTimeAsync(1)
    await nextTick()
    expect(fab.attributes('data-lifted')).toBe('true')
    expect(fab.attributes('data-lift-frame')).toBe('lifted_1')
    expect(fab.classes()).toContain('xiaoxi-fab--lifted')
    expect(fab.classes()).toContain('xiaoxi-fab--dragging')
    expect(petY(fab)).toBe(300)

    window.dispatchEvent(new MouseEvent('pointerup'))
    await nextTick()
    expect(fab.attributes('data-lifted')).toBe('false')
    expect(fab.attributes('data-lift-falling')).toBe('false')
    expect(petX(fab)).toBe(200)
    expect(petY(fab)).toBe(300)
    expect(JSON.parse(window.localStorage.getItem(ASSISTANT_POSITION_STORAGE_KEY)!)).toEqual({
      x: 200,
      y: 300,
    })
    await vi.advanceTimersByTimeAsync(1200)
    await nextTick()
    expect(petY(fab)).toBe(300)
    wrapper.unmount()
  })

  it('拎起拖拽按水平速度切左晃/右晃帧，停住回落闭眼悬停，拖拽不越界且 pointercancel 也保持当前落点', async () => {
    useCompanionClock()
    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 200, y: 300 }))
    const wrapper = mountAssistant()
    await flushPromises()
    const fab = wrapper.find('.xiaoxi-fab')
    fab.element.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 300, clientY: 300, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 360, clientY: 300, bubbles: true }))
    await nextTick()
    expect(fab.attributes('data-lifted')).toBe('true')
    expect(fab.attributes('data-lift-frame')).toBe('lifted_1')
    expect(petX(fab)).toBe(260)

    // 抓取窗口 120ms 内保持 lifted_1，之后静止 → 闭眼悬停 lifted_4。
    await vi.advanceTimersByTimeAsync(120)
    await nextTick()
    expect(fab.attributes('data-lift-frame')).toBe('lifted_4')

    // 快速向左拖 → lifted_2（左晃）。
    await vi.advanceTimersByTimeAsync(16)
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 300, clientY: 300, bubbles: true }))
    await nextTick()
    expect(fab.attributes('data-lift-frame')).toBe('lifted_2')
    expect(petX(fab)).toBe(200)

    // 悬停停住 120ms 速度归零 → 回到 lifted_4（闭眼乖巧）。
    await vi.advanceTimersByTimeAsync(120)
    await nextTick()
    expect(fab.attributes('data-lift-frame')).toBe('lifted_4')

    // 快速向右拖 → lifted_3（右晃）。
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 380, clientY: 300, bubbles: true }))
    await nextTick()
    expect(fab.attributes('data-lift-frame')).toBe('lifted_3')

    // 拖出屏幕边界时被钳制在可视容器内。
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 99_999, clientY: -500, bubbles: true }))
    await nextTick()
    expect(petX(fab)).toBeLessThanOrEqual(window.innerWidth - 96)
    expect(petY(fab)).toBeGreaterThanOrEqual(0)

    // pointercancel 同样原地定格在当前（已钳制到视口内的）落点，不残留悬空状态。
    window.dispatchEvent(new MouseEvent('pointercancel'))
    await nextTick()
    expect(fab.attributes('data-lifted')).toBe('false')
    expect(fab.attributes('data-lift-falling')).toBe('false')
    expect(petX(fab)).toBe(window.innerWidth - 96)
    expect(petY(fab)).toBe(0)
    expect(JSON.parse(window.localStorage.getItem(ASSISTANT_POSITION_STORAGE_KEY)!)).toEqual({
      x: window.innerWidth - 96,
      y: 0,
    })
    await vi.advanceTimersByTimeAsync(1200)
    await nextTick()
    expect(petY(fab)).toBe(0)
    wrapper.unmount()
  })

  it('pointerup 丢失兜底：拖拽拎起中窗口失焦或页面隐藏视同取消原地定格落点，回前台不误伤', async () => {
    useCompanionClock()
    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 200, y: 300 }))

    // 场景 1：拎起悬空时窗口失焦（alt-tab / 指针在窗口外松手导致 pointerup 丢失）→ 视同取消，原地定格。
    const wrapper = mountAssistant()
    await flushPromises()
    const fab = wrapper.find('.xiaoxi-fab')
    fab.element.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 300, clientY: 300, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 360, clientY: 300, bubbles: true }))
    await nextTick()
    expect(fab.attributes('data-lifted')).toBe('true')
    window.dispatchEvent(new Event('blur'))
    await nextTick()
    expect(fab.attributes('data-lifted')).toBe('false')
    expect(fab.attributes('data-lift-falling')).toBe('false')
    expect(petX(fab)).toBe(260)
    expect(petY(fab)).toBe(300)
    expect(JSON.parse(window.localStorage.getItem(ASSISTANT_POSITION_STORAGE_KEY)!)).toEqual({ x: 260, y: 300 })
    await vi.advanceTimersByTimeAsync(1200)
    await nextTick()
    expect(petY(fab)).toBe(300)
    // 失焦兜底后补发的 pointerup 不应产生二次落位或报错。
    window.dispatchEvent(new MouseEvent('pointerup'))
    await nextTick()
    expect(fab.attributes('data-lifted')).toBe('false')
    wrapper.unmount()

    // 场景 2：页面隐藏（document.hidden=true）时同样兜底原地定格；可见时 visibilitychange 不触发取消。
    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 200, y: 300 }))
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    expect(document.hidden).toBe(true)
    const wrapper2 = mountAssistant()
    await flushPromises()
    const fab2 = wrapper2.find('.xiaoxi-fab')
    fab2.element.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 300, clientY: 300, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 360, clientY: 300, bubbles: true }))
    await nextTick()
    expect(fab2.attributes('data-lifted')).toBe('true')
    document.dispatchEvent(new Event('visibilitychange'))
    await nextTick()
    expect(fab2.attributes('data-lifted')).toBe('false')
    expect(fab2.attributes('data-lift-falling')).toBe('false')
    expect(petX(fab2)).toBe(260)
    expect(petY(fab2)).toBe(300)
    expect(JSON.parse(window.localStorage.getItem(ASSISTANT_POSITION_STORAGE_KEY)!)).toEqual({ x: 260, y: 300 })
    wrapper2.unmount()

    // 场景 3：document.hidden=false（回前台）时 visibilitychange 不得打断拖拽。
    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 200, y: 300 }))
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
    const wrapper3 = mountAssistant()
    await flushPromises()
    const fab3 = wrapper3.find('.xiaoxi-fab')
    fab3.element.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 300, clientY: 300, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 360, clientY: 300, bubbles: true }))
    await nextTick()
    expect(fab3.attributes('data-lifted')).toBe('true')
    document.dispatchEvent(new Event('visibilitychange'))
    await nextTick()
    expect(fab3.attributes('data-lifted')).toBe('true')
    expect(fab3.attributes('data-lift-falling')).toBe('false')
    window.dispatchEvent(new MouseEvent('pointerup'))
    await nextTick()
    // 正常松手原地定格在当前落点 (260, 300)，不再触发重力落地。
    expect(fab3.attributes('data-lifted')).toBe('false')
    expect(fab3.attributes('data-lift-falling')).toBe('false')
    expect(petX(fab3)).toBe(260)
    expect(petY(fab3)).toBe(300)
    expect(JSON.parse(window.localStorage.getItem(ASSISTANT_POSITION_STORAGE_KEY)!)).toEqual({ x: 260, y: 300 })
    wrapper3.unmount()

    // 还原 document.hidden：jsdom 的 hidden getter 在原型上，删除自身覆盖即恢复默认行为；
    // 若不恢复（如断言失败提前退出），残留的 hidden=true 会污染后续用例。
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
    delete (document as unknown as { hidden?: boolean }).hidden
  })

  it('拎起悬空时切换穿搭只替换贴图与 manifest，不重置位置、拖拽状态和帧进度', async () => {
    useCompanionClock()
    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 200, y: 300 }))
    const wrapper = mountAssistant()
    await flushPromises()
    const fab = wrapper.find('.xiaoxi-fab')
    fab.element.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 200, clientY: 300, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 260, clientY: 300, bubbles: true }))
    await nextTick()
    await vi.advanceTimersByTimeAsync(120)
    await nextTick()
    expect(fab.attributes('data-lifted')).toBe('true')
    expect(fab.attributes('data-lift-frame')).toBe('lifted_4')
    const beforeX = petX(fab)
    const beforeY = petY(fab)

    await fab.trigger('contextmenu')
    await nextTick()
    await wrapper.find('.xiaoxi-pet-menu [data-action="outfit"]').trigger('click')
    await nextTick()
    await wrapper.find('.xiaoxi-pet-menu [data-outfit="study"]').trigger('click')
    await nextTick()
    expect(fab.attributes('data-pet-outfit')).toBe('study')
    expect(fab.attributes('data-lifted')).toBe('true')
    expect(fab.attributes('data-lift-frame')).toBe('lifted_4')
    expect(petX(fab)).toBe(beforeX)
    expect(petY(fab)).toBe(beforeY)

    await vi.advanceTimersByTimeAsync(300)
    await nextTick()
    expect(fab.attributes('data-lift-frame')).toBe('lifted_4')
    expect(petY(fab)).toBe(beforeY)

    window.dispatchEvent(new MouseEvent('pointerup'))
    await nextTick()
    await vi.advanceTimersByTimeAsync(1200)
    await nextTick()
    expect(fab.attributes('data-lifted')).toBe('false')
    expect(petY(fab)).toBe(beforeY)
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
      expect(left).toBeLessThanOrEqual(390 - 84)
      expect(top).toBeLessThanOrEqual(844 - 84)
      wrapper.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalHeight })
    }
  })

  it.each(['leisure', 'preset'])('运动休闲 %s 持续循环，手动结束后恢复空闲归边', async (entry) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const wrapper = mountAssistant()
    const fab = wrapper.get('.xiaoxi-fab')
    async function toggle(active: boolean) {
      await fab.trigger('contextmenu')
      await wrapper.get(`.xiaoxi-pet-menu [data-action="${entry}"]`).trigger('click')
      if (entry === 'preset') {
        await wrapper.get(`[data-preset="${active ? 'sport_relax' : 'auto'}"]`).trigger('click')
      }
      await flushPromises()
    }
    await toggle(true)
    await vi.advanceTimersByTimeAsync(25_000)
    expect(fab.classes()).not.toContain('xiaoxi-fab--edge')
    await toggle(false)
    await vi.advanceTimersByTimeAsync(10_001)
    expect(fab.classes()).toContain('xiaoxi-fab--edge')
    wrapper.unmount()
  })
  it.each(['calm', 'focus', 'rest'])('固定帧预设 %s 持续循环，不因 10 秒空闲归边中断', async (preset) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const wrapper = mountAssistant()
    const fab = wrapper.get('.xiaoxi-fab')
    await fab.trigger('contextmenu')
    await wrapper.get('.xiaoxi-pet-menu [data-action="preset"]').trigger('click')
    await wrapper.get(`.xiaoxi-pet-menu__sub--presets [data-preset="${preset}"]`).trigger('click')
    await flushPromises()
    await nextTick()
    expect(window.localStorage.getItem('xiaoxi.pet.framePreset.v1')).toBe(preset)
    await vi.advanceTimersByTimeAsync(25_000)
    expect(fab.classes()).not.toContain('xiaoxi-fab--edge')

    await fab.trigger('contextmenu')
    await wrapper.get('.xiaoxi-pet-menu [data-action="preset"]').trigger('click')
    await wrapper.get('.xiaoxi-pet-menu__sub--presets [data-preset="auto"]').trigger('click')
    await flushPromises()
    await nextTick()
    expect(window.localStorage.getItem('xiaoxi.pet.framePreset.v1')).toBeNull()
    await vi.advanceTimersByTimeAsync(10_001)
    expect(fab.classes()).toContain('xiaoxi-fab--edge')
    wrapper.unmount()
  })
  it('未展开的悬浮球空闲满 10 秒变为右侧箭头，点击打开，关闭后回到原站位动画精灵并重新计时', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 150, y: 180 }))
    const wrapper = mountAssistant()
    const fab = wrapper.get('.xiaoxi-fab')
    await vi.advanceTimersByTimeAsync(9_999)
    expect(fab.find('.xiaoxi-fab__mascot').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    expect(fab.classes()).toContain('xiaoxi-fab--edge')
    expect(fab.find('.xiaoxi-fab__arrow').exists()).toBe(false)
    expect(fab.find('.xiaoxi-fab__mascot').exists()).toBe(false)
    expect((fab.element as HTMLElement).style.right).toBe('0px')
    // 收起箭头与桌宠脚底（底部地面线）对齐：180 + 96 - 56 = 220
    expect((fab.element as HTMLElement).style.top).toBe('220px')
    await fab.trigger('click')
    await flushPromises()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(fab.classes()).not.toContain('xiaoxi-fab--edge')
    expect(fab.find('.xiaoxi-fab__mascot').exists()).toBe(true)
    expect(fab.find('.xiaoxi-fab__arrow').exists()).toBe(false)
    expect(petX(fab)).toBe(150)
    expect(petY(fab)).toBe(180)
    expect(JSON.parse(window.localStorage.getItem(ASSISTANT_POSITION_STORAGE_KEY) || '{}'))
      .toEqual({ x: 150, y: 180 })
    await vi.advanceTimersByTimeAsync(9_999)
    expect(fab.classes()).not.toContain('xiaoxi-fab--edge')
    await vi.advanceTimersByTimeAsync(1)
    expect(fab.classes()).toContain('xiaoxi-fab--edge')
    wrapper.unmount()
  })

  it('自动巡逻不因空闲归边，取消底部停靠栏与主内容让位；悬停不弹气泡，隐藏/展开后仍在自由高度巡逻', async () => {
    const originalWidth = window.innerWidth
    const originalHeight = window.innerHeight
    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
      const wrapper = mountAssistant()
      await flushPromises()
      await nextTick()
      const greetingClose = wrapper.find('.xiaoxi-greeting__close')
      if (greetingClose.exists()) {
        await greetingClose.trigger('click')
        await nextTick()
        await vi.advanceTimersByTimeAsync(0)
      }
      expect(wrapper.get('.xiaoxi-fab').classes()).toContain('xiaoxi-fab--patrol')
      expect(document.body.classList.contains('assistant-patrol-on')).toBe(false)
      expect(wrapper.find('.xiaoxi-pet-dock').exists()).toBe(false)

      await vi.advanceTimersByTimeAsync(10_000)
      await nextTick()
      expect(wrapper.find('.xiaoxi-fab--edge').exists()).toBe(false)
      await wrapper.get('.xiaoxi-fab').trigger('contextmenu')
      await wrapper.get('.xiaoxi-pet-menu [data-action="hide"]').trigger('click')
      await nextTick()
      const edge = wrapper.get('.xiaoxi-fab--edge')
      expect(edge.find('.xiaoxi-fab__arrow').exists()).toBe(false)
      // 收回后箭头按当前自由脚底高度对齐：466 + 96 - 56 = 506，不再贴底或保留主内容占位
      expect(document.body.classList.contains('assistant-patrol-on')).toBe(false)
      expect(wrapper.find('.xiaoxi-pet-dock').exists()).toBe(false)
      expect((edge.element as HTMLElement).style.top).toBe('506px')
      expect((edge.element as HTMLElement).style.right).toBe('0px')

      // 悬停收起箭头：只保留标签高亮/tooltip，不弹桌宠 hover 气泡、不进入悬停态
      await edge.trigger('mouseenter')
      await nextTick()
      expect(wrapper.find('.xiaoxi-pet-bubble').exists()).toBe(false)
      expect(edge.classes()).not.toContain('xiaoxi-fab--hovering')
      await edge.trigger('mouseleave')
      await nextTick()

      // 点击箭头 → 抽屉；关闭 → 回到巡逻并恢复底部停靠栏占位
      await edge.trigger('click')
      await flushPromises()
      expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
      expect((wrapper.get('.xiaoxi-fab').element as HTMLElement).style.display).toBe('none')
      // 点开侧边面板后，桌面底部停靠栏轨道与主内容 112px 让位都应释放，不能残留在面板外。
      expect(document.body.classList.contains('assistant-patrol-on')).toBe(false)
      expect(wrapper.find('.xiaoxi-pet-dock').exists()).toBe(false)
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      await nextTick()
      await vi.advanceTimersByTimeAsync(350)
      await nextTick()
      expect(wrapper.get('.xiaoxi-fab').classes()).not.toContain('xiaoxi-fab--edge')
      expect(wrapper.get('.xiaoxi-fab').classes()).toContain('xiaoxi-fab--patrol')
      expect(document.body.classList.contains('assistant-patrol-on')).toBe(false)
      expect(wrapper.find('.xiaoxi-pet-dock').exists()).toBe(false)
      wrapper.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalHeight })
    }
  })

  it('收起时间按钮提供 10s/30s/1min/常驻桌面 选项，菜单打开时暂停倒计时', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.get('.xiaoxi-fab').trigger('click')
    await flushPromises()

    const toggle = wrapper.get('[data-testid="xiaoxi-collapse-delay-toggle"]')
    expect(toggle.attributes('aria-label')).toBe('收起时间：10s')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    const options = wrapper.findAll('[data-collapse-delay]')
    expect(options.map((option) => option.text())).toEqual(['10s', '30s', '1min', '常驻桌面'])
    expect(options[0].attributes('aria-checked')).toBe('true')
    expect(options[0].classes()).toContain('is-active')
    expect(wrapper.get('.xiaoxi-collapse-menu__hint').text()).toBe('无操作 10 秒后自动收起')

    // 菜单展开期间不自动收起，避免用户正在选择时抽屉被收走。
    await vi.advanceTimersByTimeAsync(30_000)
    await nextTick()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    expect(wrapper.get('.xiaoxi-fab').classes()).not.toContain('xiaoxi-fab--edge')

    // Esc 只关闭菜单并重新开始倒计时，不关闭抽屉。
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(9_999)
    await nextTick()
    expect(wrapper.get('.xiaoxi-fab').classes()).not.toContain('xiaoxi-fab--edge')
    await vi.advanceTimersByTimeAsync(1)
    await nextTick()
    expect(wrapper.get('.xiaoxi-fab').classes()).toContain('xiaoxi-fab--edge')
    wrapper.unmount()
  })

  it.each([
    ['30s', 30_000],
    ['1min', 60_000],
  ] as const)('收起时间切换为 %s 后按 %d ms 自动归边并持久化', async (value, delayMs) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.get('.xiaoxi-fab').trigger('click')
    await flushPromises()

    await wrapper.get('[data-testid="xiaoxi-collapse-delay-toggle"]').trigger('click')
    await wrapper.get(`[data-collapse-delay="${value}"]`).trigger('click')
    await nextTick()
    const toggle = wrapper.get('[data-testid="xiaoxi-collapse-delay-toggle"]')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(toggle.attributes('aria-label')).toBe(`收起时间：${value}`)
    expect(window.localStorage.getItem(ASSISTANT_COLLAPSE_DELAY_STORAGE_KEY)).toBe(value)

    await vi.advanceTimersByTimeAsync(delayMs - 1)
    await nextTick()
    expect(wrapper.get('.xiaoxi-fab').classes()).not.toContain('xiaoxi-fab--edge')
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    await nextTick()
    expect(wrapper.get('.xiaoxi-fab').classes()).toContain('xiaoxi-fab--edge')
    wrapper.unmount()
  })

  it('常驻桌面不自动收起，面板与桌宠长时间无操作仍保留，关闭抽屉后桌宠也持续在桌面', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    window.localStorage.setItem(ASSISTANT_COLLAPSE_DELAY_STORAGE_KEY, 'always')
    const wrapper = mountAssistant()
    await flushPromises()

    await vi.advanceTimersByTimeAsync(120_000)
    await nextTick()
    expect(wrapper.get('.xiaoxi-fab').classes()).not.toContain('xiaoxi-fab--edge')

    await wrapper.get('.xiaoxi-fab').trigger('click')
    await flushPromises()
    const toggle = wrapper.get('[data-testid="xiaoxi-collapse-delay-toggle"]')
    expect(toggle.attributes('aria-label')).toBe('收起时间：常驻桌面')
    expect(toggle.classes()).toContain('is-pinned')
    await toggle.trigger('click')
    expect(wrapper.get('[data-collapse-delay="always"]').attributes('aria-checked')).toBe('true')
    expect(wrapper.get('.xiaoxi-collapse-menu__hint').text()).toBe('不自动收起，始终常驻桌面')

    await vi.advanceTimersByTimeAsync(600_000)
    await nextTick()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    expect(wrapper.get('.xiaoxi-fab').classes()).not.toContain('xiaoxi-fab--edge')

    await wrapper.get('[aria-label="关闭小析助手"]').trigger('click')
    await flushPromises()
    await nextTick()
    expect((wrapper.get('.xiaoxi-fab').element as HTMLElement).style.display).not.toBe('none')
    await vi.advanceTimersByTimeAsync(600_000)
    await nextTick()
    expect(wrapper.get('.xiaoxi-fab').classes()).not.toContain('xiaoxi-fab--edge')
    wrapper.unmount()
  })

  it('自定义站位点击打开/关闭面板后保持原位，10 秒归边箭头与再次开关面板都不覆盖原站位', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 320, y: 260 }))
    const wrapper = mountAssistant()
    await flushPromises()
    const fab = wrapper.get('.xiaoxi-fab')
    expect(petX(fab)).toBe(320)
    expect(petY(fab)).toBe(260)

    // 点击打开面板 → Esc 关闭：应回到用户拖到的 (320, 260)，而不是右侧边栏
    await fab.trigger('click')
    await flushPromises()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(petX(wrapper.get('.xiaoxi-fab'))).toBe(320)
    expect(petY(wrapper.get('.xiaoxi-fab'))).toBe(260)
    expect(JSON.parse(window.localStorage.getItem(ASSISTANT_POSITION_STORAGE_KEY)!)).toEqual({ x: 320, y: 260 })

    // 再打开并静置 10 秒：收回侧边箭头，但不得覆盖已保存的站位
    await wrapper.get('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await vi.advanceTimersByTimeAsync(10_000)
    await nextTick()
    expect(wrapper.get('.xiaoxi-fab').classes()).toContain('xiaoxi-fab--edge')
    expect(JSON.parse(window.localStorage.getItem(ASSISTANT_POSITION_STORAGE_KEY)!)).toEqual({ x: 320, y: 260 })

    // 点击箭头打开再关闭：回到原站位
    await wrapper.get('.xiaoxi-fab').trigger('click')
    await flushPromises()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(petX(wrapper.get('.xiaoxi-fab'))).toBe(320)
    expect(petY(wrapper.get('.xiaoxi-fab'))).toBe(260)
    wrapper.unmount()
  })

  it('侧边箭头可直接上下拖动，松手仍贴右侧并记住高度，不改写本体站位，拖动后的 click 不打开面板', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 100, y: 180 }))
    const wrapper = mountAssistant()
    await vi.advanceTimersByTimeAsync(10_000)
    const tab = wrapper.get('.xiaoxi-fab--edge')
    const style = (tab.element as HTMLElement).style
    await tab.trigger('pointerdown', { button: 0, clientX: window.innerWidth - 10, clientY: 200 })
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: window.innerWidth - 10, clientY: 320 }))
    await nextTick()
    expect(tab.classes()).toContain('xiaoxi-fab--dragging')
    expect(style.top).toBe('340px')
    expect(style.right).toBe('0px')
    window.dispatchEvent(new MouseEvent('pointerup'))
    await tab.trigger('click')
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(false)
    expect(tab.classes()).not.toContain('xiaoxi-fab--dragging')
    expect(tab.find('.xiaoxi-fab__arrow').exists()).toBe(false)
    expect(JSON.parse(window.localStorage.getItem(ASSISTANT_POSITION_STORAGE_KEY)!))
      .toEqual({ x: 100, y: 180 })

    await tab.trigger('click')
    await flushPromises()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(wrapper.get('.xiaoxi-fab--edge').attributes('style')).toContain('top: 340px')
    wrapper.unmount()
  })

  it('侧边箭头向左拖出恢复可拖拽的动画角色精灵，继续拖动进入拎起，松手原位停留在当前高度并重新参与空闲归边', async () => {
    useCompanionClock()
    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 150, y: 180 }))
    const wrapper = mountAssistant()
    await vi.advanceTimersByTimeAsync(10_000)
    const fab = wrapper.get('.xiaoxi-fab')
    const style = (fab.element as HTMLElement).style
    expect(fab.classes()).toContain('xiaoxi-fab--edge')
    expect(fab.find('.xiaoxi-fab__arrow').exists()).toBe(false)

    const startX = window.innerWidth - 12
    await fab.trigger('pointerdown', { button: 0, clientX: startX, clientY: 200 })
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: startX - 40, clientY: 230 }))
    await nextTick()
    expect(fab.classes()).not.toContain('xiaoxi-fab--edge')
    expect(fab.classes()).toContain('xiaoxi-fab--dragging')
    expect(fab.find('.xiaoxi-fab__mascot').exists()).toBe(true)
    expect(fab.find('.xiaoxi-fab__arrow').exists()).toBe(false)
    expect(petX(fab)).toBe(window.innerWidth - 96 - 40)
    expect(petY(fab)).toBe(250)

    window.dispatchEvent(new MouseEvent('pointermove', { clientX: startX - 160, clientY: 260 }))
    await nextTick()
    expect(petX(fab)).toBe(window.innerWidth - 96 - 160)
    expect(petY(fab)).toBe(280)
    window.dispatchEvent(new MouseEvent('pointerup'))
    await nextTick()
    expect(fab.classes()).not.toContain('xiaoxi-fab--dragging')
    expect(fab.classes()).not.toContain('xiaoxi-fab--edge')

    // 从侧边箭头拖出成为桌宠后进入拎起，松手停留在当前落点（x 保持 768，y 保持 280），不再坠回底部基线。
    expect(JSON.parse(window.localStorage.getItem(ASSISTANT_POSITION_STORAGE_KEY)!))
      .toEqual({ x: window.innerWidth - 96 - 160, y: 280 })
    await vi.advanceTimersByTimeAsync(1200)
    await nextTick()
    expect(petX(fab)).toBe(window.innerWidth - 96 - 160)
    expect(petY(fab)).toBe(280)

    // 归边空闲计时从松手时重新起算：总计 10 秒时刻才收成侧边箭头（前 1200ms 仅等待）。
    await vi.advanceTimersByTimeAsync(8_799)
    expect(fab.classes()).not.toContain('xiaoxi-fab--edge')
    await vi.advanceTimersByTimeAsync(1)
    expect(fab.classes()).toContain('xiaoxi-fab--edge')
    wrapper.unmount()
  })

  it('箭头上下不越界，手势没有合成 click 时也能立即轻点打开', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    // 该用例验证箭头上下钳制，固定一个已知位置，避免依赖默认安全角落位置。
    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 150, y: 180 }))
    const wrapper = mountAssistant()
    await vi.advanceTimersByTimeAsync(10_000)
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

  it('拖动时不会自动归边，松手保持落点并重新计时归边，归边不覆盖已记忆的站位', async () => {
    useCompanionClock()
    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 200, y: 200 }))
    const wrapper = mountAssistant()
    const fab = wrapper.get('.xiaoxi-fab')
    await vi.advanceTimersByTimeAsync(9_000)
    fab.element.dispatchEvent(new MouseEvent('pointerdown', { clientX: 200, clientY: 200, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 300, clientY: 250, bubbles: true }))
    await vi.advanceTimersByTimeAsync(15_000)
    expect(fab.classes()).not.toContain('xiaoxi-fab--edge')
    window.dispatchEvent(new MouseEvent('pointerup'))
    await nextTick()

    // 松手后保持在拖拽落点（x=300，y=250）并写入站位记忆，不再坠回底部基线。
    await nextTick()
    expect(JSON.parse(window.localStorage.getItem(ASSISTANT_POSITION_STORAGE_KEY)!))
      .toEqual({ x: 300, y: 250 })
    expect(petY(fab)).toBe(250)
    await vi.advanceTimersByTimeAsync(1200)
    await nextTick()
    expect(petY(fab)).toBe(250)

    // 归边倒计时从松手时重新计算：再过 8.8 秒仍未归边，满 10 秒后贴上右侧箭头，且不改写已记忆的站位（前 1200ms 已等待）。
    await vi.advanceTimersByTimeAsync(8_799)
    expect(fab.classes()).not.toContain('xiaoxi-fab--edge')
    await vi.advanceTimersByTimeAsync(1)
    expect(fab.classes()).toContain('xiaoxi-fab--edge')
    expect(JSON.parse(window.localStorage.getItem(ASSISTANT_POSITION_STORAGE_KEY)!))
      .toEqual({ x: 300, y: 250 })
    wrapper.unmount()
  })

  it('散步模式拖到任意高度松手：保持松手 x/y 并原地继续散步，不吸回底部、不强制回侧边栏', async () => {
    const originalWidth = window.innerWidth
    const originalHeight = window.innerHeight
    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
      useCompanionClock()
      const wrapper = mountAssistant()
      await flushPromises()
      await nextTick()
      const greetingClose = wrapper.find('.xiaoxi-greeting__close')
      if (greetingClose.exists()) {
        await greetingClose.trigger('click')
        await nextTick()
        await vi.advanceTimersByTimeAsync(0)
      }
      const fab = wrapper.get('.xiaoxi-fab')
      expect(fab.classes()).toContain('xiaoxi-fab--patrol')
      // 首次进入默认停在自由高度 466（(900-96)*0.58），不贴底停靠
      expect(petY(fab)).toBe(466)
      const beforeY = petY(fab)
      const dropY = 320

      fab.element.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 400, clientY: 400, bubbles: true }))
      window.dispatchEvent(new MouseEvent('pointermove', {
        clientX: 440,
        clientY: 400 + (dropY - beforeY),
        bubbles: true,
      }))
      await nextTick()
      expect(fab.attributes('data-lifted')).toBe('true')
      window.dispatchEvent(new MouseEvent('pointerup', {
        clientX: 440,
        clientY: 400 + (dropY - beforeY),
        bubbles: true,
      }))
      await nextTick()

      // 松手：保持落点 x/y，原地进入 IDLE，不再吸附回底部停靠线。
      expect(fab.attributes('data-lifted')).toBe('false')
      expect(fab.attributes('data-lift-falling')).toBe('false')
      expect(fab.classes()).toContain('xiaoxi-fab--patrol')
      expect(petY(fab)).toBe(dropY)
      const droppedX = petX(fab)
      expect(window.localStorage.getItem(ASSISTANT_POSITION_STORAGE_KEY)).not.toBeNull()

      // 等待期间仍停留在用户放置的任意高度，没有底部停靠栏或主内容让位。
      await vi.advanceTimersByTimeAsync(96)
      await nextTick()
      expect(petY(fab)).toBe(dropY)
      expect(petX(fab)).toBe(droppedX)
      expect(wrapper.find('.xiaoxi-pet-dock').exists()).toBe(false)
      expect(document.body.classList.contains('assistant-patrol-on')).toBe(false)

      await vi.advanceTimersByTimeAsync(160)
      await nextTick()
      expect(petY(fab)).toBe(dropY)
      expect(petX(fab)).toBe(droppedX)

      // 随后按当前站位待机 2–5s 再恢复水平散步：x 离开松手位置，y 继续锁定用户放置的高度。
      let guard = 0
      while (petX(fab) === droppedX && guard < 600) {
        await vi.advanceTimersByTimeAsync(16)
        await nextTick()
        guard += 1
      }
      expect(petX(fab)).not.toBe(droppedX)
      expect(petY(fab)).toBe(dropY)
      expect(beforeY).toBe(466)
      wrapper.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalHeight })
    }
  })

  it('面板展开后无交互满 10 秒自动收回侧边箭头，再次打开保留对话记录', async () => {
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

    await vi.advanceTimersByTimeAsync(9_999)
    await nextTick()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)

    await vi.advanceTimersByTimeAsync(400)
    await nextTick()
    expect(wrapper.find('.xiaoxi-fab').attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('.xiaoxi-fab--edge .xiaoxi-fab__arrow').exists()).toBe(false)
    expect(document.body.classList.contains('assistant-docked-open')).toBe(false)
    expect((wrapper.find('.xiaoxi-fab').element as HTMLElement).style.display).not.toBe('none')

    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.xiaoxi-chat__message')).toHaveLength(2)
    wrapper.unmount()
  })

  it('面板内交互会重置 10 秒空闲计时', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'Date'],
    })
    const wrapper = mountAssistant()
    await vi.advanceTimersByTimeAsync(0)
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()

    await vi.advanceTimersByTimeAsync(6_000)
    await wrapper.find('#xiaoxi-panel').trigger('pointerdown')
    await vi.advanceTimersByTimeAsync(6_000)
    await nextTick()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)

    await vi.advanceTimersByTimeAsync(4_000)
    await nextTick()
    expect(wrapper.find('.xiaoxi-fab').attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('输入框有未发送草稿但停止输入后，无交互满 10 秒仍收回侧边栏，重新打开保留草稿', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'Date'],
    })
    const wrapper = mountAssistant()
    await vi.advanceTimersByTimeAsync(0)
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()

    await wrapper.find('.xiaoxi-chat__input').setValue('我今晚适合练什么？')
    await vi.advanceTimersByTimeAsync(9_999)
    await nextTick()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    await vi.advanceTimersByTimeAsync(400)
    await nextTick()
    expect(wrapper.find('.xiaoxi-fab').attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('.xiaoxi-fab--edge').exists()).toBe(true)

    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    expect((wrapper.find('.xiaoxi-chat__input').element as HTMLTextAreaElement).value).toBe('我今晚适合练什么？')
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
    await vi.advanceTimersByTimeAsync(9_999)
    await nextTick()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    await nextTick()
    expect(wrapper.find('.xiaoxi-fab').attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('问候气泡默认只展示问候语，互动与换装按需展开；可摸头、查询日程/天气/等级，日程链接直达计划', async () => {
    useCompanionClock('18:30:00')
    mocks.listMyTests.mockResolvedValue([{ batchMode: 'FORMAL', ruleSetDemo: false, grade: '良好' }])
    const wrapper = mountAssistant()
    await flushPromises()
    const bubble = wrapper.get('.xiaoxi-greeting')
    const more = bubble.get('[data-testid="xiaoxi-greeting-more"]')
    // 默认折叠：不直接展示互动区与“小析装扮”
    expect(more.attributes('aria-expanded')).toBe('false')
    expect(bubble.find('.xiaoxi-companion').exists()).toBe(false)
    expect(bubble.find('.pet-wardrobe').exists()).toBe(false)
    await more.trigger('click')
    expect(bubble.get('[data-testid="xiaoxi-greeting-more"]').attributes('aria-expanded')).toBe('true')
    expect(bubble.findAll('.xiaoxi-companion__action')).toHaveLength(4)
    expect(bubble.find('.pet-wardrobe').exists()).toBe(true)
    await bubble.get('[data-testid="xiaoxi-greeting-more"]').trigger('click')
    expect(bubble.find('.xiaoxi-companion').exists()).toBe(false)
    await bubble.get('[data-testid="xiaoxi-greeting-more"]').trigger('click')
    await bubble.get('[data-topic="pet"]').trigger('click')
    expect(bubble.text()).toContain('比个心')
    await bubble.get('[data-topic="weather"]').trigger('click')
    await flushPromises()
    expect(bubble.text()).toContain('晴 22℃')
    expect(mocks.listMyTests).not.toHaveBeenCalled()
    await bubble.get('[data-topic="progress"]').trigger('click')
    await flushPromises()
    expect(bubble.text()).toContain('2/4')
    expect(bubble.text()).toContain('良好')
    expect(mocks.listMyTests).toHaveBeenCalledOnce()
    await bubble.get('[data-topic="schedule"]').trigger('click')
    await flushPromises()
    expect(bubble.text()).toContain('19:00')
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(false)
    await bubble.get('.xiaoxi-greeting__text').trigger('click')
    expect(mocks.push).toHaveBeenCalledWith('/student/growth/plan')
    await vi.advanceTimersByTimeAsync(300)
    expect(wrapper.find('.xiaoxi-greeting').exists()).toBe(false)
    wrapper.unmount()
  })

  it('互动与换装提供「招呼/开心/生气/难过」表情入口，点击即播放行动流并锁定重复触发', async () => {
    useCompanionClock('18:30:00')
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.get('[data-testid="xiaoxi-greeting-more"]').trigger('click')

    const buttons = wrapper.findAll('.xiaoxi-emotion__action')
    expect(buttons).toHaveLength(4)
    expect(buttons.map((button) => button.attributes('data-emotion'))).toEqual([
      'wave',
      'happy',
      'angry_pout',
      'sad',
    ])
    expect(buttons.map((button) => button.text().replace(/\s+/g, ''))).toEqual([
      '👋招呼',
      '😄开心',
      '😤生气',
      '😢难过',
    ])

    const root = wrapper.find('.xiaoxi-root')
    expect(root.attributes('data-pet-action')).toBe('idle')
    await wrapper.get('[data-emotion="happy"]').trigger('click')
    await nextTick()
    expect(root.attributes('data-pet-action')).toBe('happy')
    // 行动流播放中：四个表情按钮均锁定，重复点击不会切换动作。
    expect(buttons.every((button) => button.attributes('disabled') !== undefined)).toBe(true)
    await wrapper.get('[data-emotion="sad"]').trigger('click')
    await nextTick()
    expect(root.attributes('data-pet-action')).toBe('happy')

    // 播放结束（此处用调试钩子手动结束）后回 idle 并解锁；原穿搭不因表情动画改变。
    const actionHook = (window as unknown as {
      __XIAOXI_ACTION_FLOW__?: { stop?: () => void; snapshot?: () => { state: string } }
    }).__XIAOXI_ACTION_FLOW__
    expect(actionHook?.snapshot?.().state).toBe('happy')
    actionHook?.stop?.()
    await nextTick()
    expect(root.attributes('data-pet-action')).toBe('idle')
    expect(root.attributes('data-pet-outfit')).toBe('sport')
    expect(buttons.every((button) => button.attributes('disabled') === undefined)).toBe(true)
    wrapper.unmount()
  })

  it('课前 15 分钟自动提醒一次，箭头仍可拖动，不预取成绩', async () => {
    useCompanionClock()
    const wrapper = mountAssistant()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(wrapper.get('.xiaoxi-greeting').text()).toContain('19:00 的下肢力量练习快开始了')
    expect(wrapper.find('.xiaoxi-fab--edge').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(6 * 60_000)
    expect(wrapper.find('.xiaoxi-greeting').exists()).toBe(false)
    expect(mocks.listMyTests).not.toHaveBeenCalled()
    expect(mocks.fetchSummary).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('到点前再次确认，已打卡的课次不再主动提醒，卸载后停止检查', async () => {
    useCompanionClock()
    mocks.fetchSummary.mockResolvedValueOnce(summary).mockResolvedValue({ ...summary, todaySessions: [] })
    const wrapper = mountAssistant()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(mocks.fetchSummary).toHaveBeenCalledTimes(2)
    expect(wrapper.find('.xiaoxi-greeting').exists()).toBe(false)
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(20 * 60_000)
    expect(mocks.fetchSummary).toHaveBeenCalledTimes(2)
  })

  it('免打扰期间不弹主动提醒，右键可恢复，键盘可打开与关闭互动气泡', async () => {
    useCompanionClock()
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.get('.xiaoxi-greeting__dnd').trigger('click')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(wrapper.find('.xiaoxi-greeting').exists()).toBe(false)
    const fab = wrapper.get('.xiaoxi-fab')
    await fab.trigger('contextmenu')
    await nextTick()
    expect(wrapper.find('.xiaoxi-pet-menu').exists()).toBe(true)
    await wrapper.get('.xiaoxi-pet-menu [data-action="companion"]').trigger('click')
    await nextTick()
    expect(wrapper.get('.xiaoxi-greeting__dnd').text()).toBe('恢复提醒')
    await wrapper.get('.xiaoxi-greeting__dnd').trigger('click')
    expect(window.localStorage.getItem(ASSISTANT_GREETING_DND_STORAGE_KEY)).toBeNull()
    await wrapper.get('.xiaoxi-greeting__close').trigger('click')
    await vi.advanceTimersByTimeAsync(300)
    await fab.trigger('keydown', { key: 'ArrowUp' })
    expect(wrapper.findAll('.xiaoxi-companion__action')).toHaveLength(4)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await vi.advanceTimersByTimeAsync(300)
    expect(wrapper.find('.xiaoxi-greeting').exists()).toBe(false)
    wrapper.unmount()
  })

  it('慢响应不会覆盖后点的互动，成绩服务异常与演示数据均不作达标判断', async () => {
    let finish!: (rows: unknown[]) => void
    mocks.listMyTests.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([{ batchMode: 'DEMO', grade: '优秀' }])
    const wrapper = mountAssistant()
    await flushPromises()
    const view = wrapper.get('.xiaoxi-greeting')
    await view.get('[data-testid="xiaoxi-greeting-more"]').trigger('click')
    await view.get('[data-topic="progress"]').trigger('click')
    await view.get('[data-topic="pet"]').trigger('click')
    finish([{ grade: '良好' }])
    await flushPromises()
    expect(view.text()).toContain('比个心')
    await view.get('[data-topic="progress"]').trigger('click')
    await flushPromises()
    expect(view.text()).toContain('体测成绩暂时无法读取')
    await view.get('[data-topic="progress"]').trigger('click')
    await flushPromises()
    expect(view.text()).toContain('演示成绩')
    expect(view.text()).not.toContain('优秀')
    wrapper.unmount()
  })

  it('恶劣天气仅使用未过期的高德实况，降级与演示不误报，周完成单独去重', () => {
    const now = new Date('2026-12-29T20:00:00')
    const rain = { ...weather, weather: '小雨', advice: '留意天气变化。', fetchedAt: '2026-12-29T19:53:00' }
    const done = { ...summary, todaySessions: [], weekProgress: { ...summary.weekProgress!, doneCount: 4, completionRate: 100 } }
    const notice = pendingNote(done, rain, now, new Set())!
    expect(notice.note.text).toContain('小雨')
    const week = pendingNote(done, rain, now, new Set([notice.key]))!
    expect(week.note.text).toContain('4 项训练都完成了')
    expect(pendingNote(done, rain, now, new Set([notice.key, week.key]))).toBeNull()
    for (const invalid of [{ ...rain, degraded: true }, { ...rain, demo: true }, { ...rain, expiresAt: '2026-12-29T19:59:59' }]) {
      expect(pendingNote(null, invalid, now, new Set())).toBeNull()
      expect(weatherNote(invalid, now).text).not.toContain('小雨')
    }
  })

  it('预约时间边界、未授权、跨天及无具体时间的课次不会错误触发', () => {
    const now = new Date('2026-12-29T18:45:00')
    const seen = new Set<string>()
    const at = (time: string) => pendingNote(summary, null, new Date('2026-12-29T' + time), seen)
    expect(at('18:44:59')).toBeNull()
    expect(at('18:45:00')?.note.topic).toBe('schedule')
    expect(at('19:05:00')?.note.topic).toBe('schedule')
    expect(at('19:06:00')).toBeNull()
    for (const invalid of [
      { ...summary, consents: { training: false, nutrition: true } },
      { ...summary, growthEnabled: false },
      { ...summary, today: '2026-12-28' },
      { ...summary, todaySessions: [{ ...summary.todaySessions[0], startTime: null }] },
    ]) {
      expect(pendingNote(invalid, null, now, seen)).toBeNull()
      expect(scheduleNote(invalid, now).text).not.toContain('下肢力量练习')
    }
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

  it('打开面板后悬浮球隐藏，关闭后重新显示为可拖拽的小析精灵', async () => {
    const wrapper = mountAssistant()
    await flushPromises()
    const fabElement = wrapper.find('.xiaoxi-fab').element as HTMLElement
    expect(fabElement.style.display).not.toBe('none')

    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    expect(fabElement.style.display).toBe('none')

    await wrapper.get('[aria-label="关闭小析助手"]').trigger('click')
    await flushPromises()
    await new Promise((resolve) => window.setTimeout(resolve, 300))
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(false)
    expect(fabElement.style.display).not.toBe('none')
    const fab = wrapper.get('.xiaoxi-fab')
    expect(fab.classes()).not.toContain('xiaoxi-fab--edge')
    expect(fab.find('.xiaoxi-fab__mascot').exists()).toBe(true)
    expect(fab.find('.xiaoxi-fab__arrow').exists()).toBe(false)
    expect(petX(wrapper.get('.xiaoxi-fab'))).toBe(window.innerWidth - 96)
    wrapper.unmount()
  })

  it('点击面板外任意位置即可关闭并回到原站位小析精灵，面板内点击不会误关', async () => {
    window.localStorage.setItem(ASSISTANT_POSITION_STORAGE_KEY, JSON.stringify({ x: 120, y: 200 }))
    const wrapper = mountAssistant()
    const waitLeave = () => new Promise((resolve) => window.setTimeout(resolve, 300))
    await flushPromises()
    await wrapper.get('.xiaoxi-fab').trigger('click')
    await flushPromises()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)

    // 面板内部点击（冒泡到 document）不应关闭
    await wrapper.get('#xiaoxi-panel').trigger('pointerdown')
    await wrapper.get('#xiaoxi-panel').trigger('click')
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)

    const outside = document.createElement('button')
    outside.textContent = '页面外部区域'
    const pageClick = vi.fn()
    outside.addEventListener('click', pageClick)
    document.body.appendChild(outside)

    // 真实鼠标点击：pointerdown 先关闭并收回到右侧小析精灵，页面原有点击行为仍继续执行
    outside.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await nextTick()
    outside.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(pageClick).toHaveBeenCalledTimes(1)
    await waitLeave()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(false)
    const fab = wrapper.get('.xiaoxi-fab')
    expect(fab.classes()).not.toContain('xiaoxi-fab--edge')
    expect(fab.find('.xiaoxi-fab__mascot').exists()).toBe(true)
    expect(fab.find('.xiaoxi-fab__arrow').exists()).toBe(false)
    expect(petX(fab)).toBe(120)
    expect(petY(fab)).toBe(200)

    // 键盘触发的外部 click（无 pointerdown）同样可关闭
    await fab.trigger('click')
    await flushPromises()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    outside.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    await nextTick()
    await waitLeave()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(false)
    const restored = wrapper.get('.xiaoxi-fab')
    expect(restored.classes()).not.toContain('xiaoxi-fab--edge')
    expect(restored.find('.xiaoxi-fab__mascot').exists()).toBe(true)

    outside.remove()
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

  it('桌宠收起态降级立绘与抽屉头像/问候/对话头像统一使用新设计四态透明 PNG，不再渲染旧 64 帧衣柜精灵', async () => {
    useCartoonSkin()
    const wrapper = mountAssistant()
    await flushPromises()

    const expectedRemind = assistantOutfitAsset('default-sport', 'remind')
    const pet = wrapper.find('.xiaoxi-fab__mascot .xiaoxi-mascot')
    expect(pet.exists()).toBe(true)
    expect(pet.classes()).toContain('xiaoxi-mascot--pet')
    expect(pet.attributes('data-state')).toBe('remind')
    const fabFrame = pet.find('img.xiaoxi-mascot__img--idle')
    expect(fabFrame.exists()).toBe(true)
    expect(fabFrame.attributes('src')).toBe(ASSISTANT_PET_ASSETS.remind)
    expect(fabFrame.attributes('draggable')).toBe('false')
    // 旧版 64 帧衣柜精灵（含旧紫色被子睡觉帧 source: src/assets/mascot/xiaoxi/wardrobe/**）不再渲染。
    expect(wrapper.find('.xiaoxi-fab__mascot .xiaoxi-pet').exists()).toBe(false)
    const fabSources = wrapper.findAll('.xiaoxi-fab__mascot img').map((node) => node.attributes('src') ?? '')
    expect(fabSources.length).toBeGreaterThan(0)
    expect(fabSources.every((src) => !src.includes('wardrobe/'))).toBe(true)
    expect(wrapper.find('.xiaoxi-greeting__avatar img').attributes('src')).toBe(expectedRemind)
    expect(wrapper.find('.xiaoxi-greeting__avatar img').attributes('draggable')).toBe('false')

    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    const brand = wrapper.find('.xiaoxi-brand__mascot .xiaoxi-mascot')
    expect(brand.exists()).toBe(true)
    expect(wrapper.find('.xiaoxi-brand__mascot .xiaoxi-pet').exists()).toBe(false)
    expect(brand.attributes('data-state')).toBe('remind')
    const brandFrame = brand.find('img.xiaoxi-mascot__img')
    expect(brandFrame.exists()).toBe(true)
    expect(brandFrame.attributes('src')).toBe(expectedRemind)

    await wrapper.findAll('.xiaoxi-chat__quick-item')[0].trigger('click')
    await flushPromises()
    const chatAvatar = wrapper.find('.xiaoxi-chat__message--assistant .xiaoxi-chat__avatar img')
    expect(chatAvatar.exists()).toBe(true)
    // 对话期间可能按上下文自动建议换装（如复习装），头像应跟随当前穿搭的头像素材族。
    const chatOutfit = wrapper.get('.xiaoxi-root').attributes('data-pet-outfit') ?? 'sport'
    expect(chatAvatar.attributes('src')).toBe(assistantOutfitAsset(normalizeAssistantOutfit(chatOutfit), 'remind'))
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
    expect(dock.attributes('style')).toContain('height: 112px')
    expect(handle.attributes('role')).toBe('separator')
    expect(handle.attributes('aria-orientation')).toBe('horizontal')
    expect(handle.attributes('aria-valuemin')).toBe('104')
    expect(handle.attributes('aria-valuemax')).toBe('560')
    expect(handle.attributes('aria-valuenow')).toBe('112')
    expect(dock.classes()).toContain('xiaoxi-chat--compact')
    // 拖拽条位于对话问答容器顶部，不再放在输入表单里
    expect(dock.find('.xiaoxi-chat__form .xiaoxi-chat__resize').exists()).toBe(false)

    // 向上拖动 120px -> 容器增高到 232px，拖动期间 body 带 row-resize 标记类，退出紧凑态
    handle.element.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientY: 300, bubbles: true }))
    expect(document.body.classList.contains('xiaoxi-chat-resizing')).toBe(true)
    window.dispatchEvent(new MouseEvent('pointermove', { clientY: 180, bubbles: true }))
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 232px')
    expect(handle.attributes('aria-valuenow')).toBe('232')
    expect(dock.classes()).not.toContain('xiaoxi-chat--compact')

    // 向下拖过最小高度 -> 钳制到 104px，并进入紧凑态隐藏快捷问题
    window.dispatchEvent(new MouseEvent('pointermove', { clientY: 800, bubbles: true }))
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 104px')
    expect(handle.attributes('aria-valuenow')).toBe('104')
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

    // 双击恢复默认紧凑高度 112px
    await handle.trigger('dblclick')
    expect(dock.attributes('style')).toContain('height: 112px')
    expect(window.localStorage.getItem('xiaoxi.chat.dockHeight.v1')).toBe('112')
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
    expect(dock.attributes('style')).toContain('height: 112px')
    expect(dock.classes()).toContain('xiaoxi-chat--compact')
    expect(dock.find('.xiaoxi-chat__stream').exists()).toBe(false)
    expect(dock.find('.xiaoxi-chat__quick').exists()).toBe(false)
    expect(dock.find('.xiaoxi-chat__form').exists()).toBe(true)
    expect(wrapper.find('.xiaoxi-chat-samples').exists()).toBe(true)

    // 若在此状态下点击示例问题发起对话，自动弹开到 560px 并展示消息区
    await wrapper.findAll('.xiaoxi-chat-samples .xiaoxi-chat__quick-item')[0].trigger('click')
    await flushPromises()
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 560px')
    expect(dock.find('.xiaoxi-chat__stream .xiaoxi-chat__messages').exists()).toBe(true)
    wrapper.unmount()
  })

  it('旧版较高高度记忆（148px）在空闲打开时收回新的紧凑默认高度 112px，不留旧版空白段', async () => {
    window.localStorage.setItem('xiaoxi.chat.dockHeight.v1', '148')
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await nextTick()

    const dock = wrapper.find('.xiaoxi-chat--docked')
    expect(dock.attributes('style')).toContain('height: 112px')
    expect(dock.attributes('style')).not.toContain('148px')
    expect(dock.classes()).toContain('xiaoxi-chat--compact')
    expect(dock.classes()).not.toContain('xiaoxi-chat--active')
    expect(dock.classes()).not.toContain('xiaoxi-chat--composing')
    expect(window.localStorage.getItem('xiaoxi.chat.dockHeight.v1')).toBe('112')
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

  it('输入框开始输入文字时对话面板小幅平滑抬升并显示一行小占位，不展开大面板；清空草稿后回到默认高度', async () => {
    window.localStorage.removeItem('xiaoxi.chat.dockHeight.v1')
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await nextTick()

    const dock = wrapper.find('.xiaoxi-chat--docked')
    const input = wrapper.find('.xiaoxi-chat__input')
    expect(dock.attributes('style')).toContain('height: 112px')
    expect(dock.classes()).toContain('xiaoxi-chat--compact')
    expect(dock.find('.xiaoxi-chat__stream').exists()).toBe(false)

    // 仅输入文字（未发送）只抬升到 220px 并显示小占位，不渲染消息区/大占位气泡、不挤开上方功能
    await input.setValue('我今天适合练什么？')
    await nextTick()
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 220px')
    expect(dock.classes()).toContain('xiaoxi-chat--composing')
    expect(dock.classes()).not.toContain('xiaoxi-chat--active')
    expect(dock.find('.xiaoxi-chat__stream').exists()).toBe(false)
    expect(dock.find('.xiaoxi-chat__composing').exists()).toBe(true)
    expect(dock.find('.xiaoxi-chat__bubble').exists()).toBe(false)
    expect(dock.findAll('.xiaoxi-chat__message')).toHaveLength(0)
    expect(wrapper.find('.xiaoxi-chat-samples').exists()).toBe(true)
    expect(mocks.sendChat).not.toHaveBeenCalled()

    // 清空草稿（仅空白字符）后平滑回落默认 112px，占位隐藏
    await input.setValue('   ')
    await nextTick()
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 112px')
    expect(dock.find('.xiaoxi-chat__composing').exists()).toBe(false)
    wrapper.unmount()
  })

  it.each([
    ['happy', 2, 'happy'],
    ['angry', 3, 'remind'],
    ['sad', 1, 'rest'],
    ['surprised', 3, 'idle'],
    ['neutral', 2, 'idle'],
  ] as const)('按模型回复展示小析自己的表情 %s 和强度 %i（当前穿搭 Q 版头像）', async (emotion, intensity, avatarState) => {
    mocks.sendChat.mockResolvedValueOnce({ ...chatReply, emotion, intensity })
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.get('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await wrapper.get('.xiaoxi-chat__input').setValue('今天怎么样？')
    await wrapper.get('.xiaoxi-chat__form').trigger('submit')
    await flushPromises()
    const face = wrapper.get('.xiaoxi-chat__avatar .reply-face')
    expect(face.attributes('data-emotion')).toBe(emotion)
    expect(face.attributes('data-intensity')).toBe(String(intensity))
    const chatOutfit = wrapper.get('.xiaoxi-root').attributes('data-pet-outfit') ?? 'sport'
    expect(face.get('img').attributes('src')).toBe(assistantOutfitAsset(normalizeAssistantOutfit(chatOutfit), avatarState))
    wrapper.unmount()
  })

  it('安全回复忽略意外携带的强烈表情', async () => {
    mocks.sendChat.mockResolvedValueOnce({ ...chatReply, source: 'SAFETY', emotion: 'angry', intensity: 3 })
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.get('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await wrapper.get('.xiaoxi-chat__input').setValue('我感觉不舒服')
    await wrapper.get('.xiaoxi-chat__form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('.xiaoxi-chat__avatar .xiaoxi-mascot').attributes('data-state')).toBe('idle')
    expect(wrapper.find('.reply-face').exists()).toBe(false)
    wrapper.unmount()
  })

  it('发送对话后才展开 560px 大面板并挤开其余功能，清空对话回到默认 112px 且示例问题重新出现', async () => {
    window.localStorage.removeItem('xiaoxi.chat.dockHeight.v1')
    mocks.sendChat.mockResolvedValueOnce(chatReply)
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await nextTick()

    const dock = wrapper.find('.xiaoxi-chat--docked')
    const input = wrapper.find('.xiaoxi-chat__input')
    await input.setValue('我今晚适合练什么？')
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 220px')
    expect(wrapper.find('.xiaoxi-chat-samples').exists()).toBe(true)

    await wrapper.find('.xiaoxi-chat__form').trigger('submit')
    await flushPromises()
    expect(dock.attributes('style')).toContain('height: 560px')
    expect(dock.classes()).toContain('xiaoxi-chat--active')
    expect(wrapper.find('.xiaoxi-chat-samples').exists()).toBe(false)
    expect(dock.find('.xiaoxi-chat__stream .xiaoxi-chat__messages').exists()).toBe(true)

    await dock.findAll('.xiaoxi-link-btn').find((button) => button.text() === '清空对话')!.trigger('click')
    await nextTick()
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 112px')
    expect(wrapper.find('.xiaoxi-chat-samples').exists()).toBe(true)
    wrapper.unmount()
  })

  it('输入抬升后清空草稿精确恢复用户原来的紧凑拖拽高度（104px），不强制抬回默认 112px', async () => {
    window.localStorage.setItem('xiaoxi.chat.dockHeight.v1', '104')
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    await nextTick()

    const dock = wrapper.find('.xiaoxi-chat--docked')
    const input = wrapper.find('.xiaoxi-chat__input')
    expect(dock.attributes('style')).toContain('height: 104px')
    expect(dock.classes()).toContain('xiaoxi-chat--compact')

    await input.setValue('我今天适合练什么？')
    await nextTick()
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 220px')
    expect(dock.classes()).toContain('xiaoxi-chat--composing')

    await input.setValue('')
    await nextTick()
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 104px')
    expect(dock.classes()).toContain('xiaoxi-chat--compact')
    expect(window.localStorage.getItem('xiaoxi.chat.dockHeight.v1')).toBe('104')
    wrapper.unmount()
  })

  it('输入抬升期间拖拽调整高度后清空草稿，保留手动拖拽高度不回滚', async () => {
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
    expect(dock.attributes('style')).toContain('height: 220px')

    const handle = wrapper.find('.xiaoxi-chat__resize')
    handle.element.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientY: 300, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointermove', { clientY: 140, bubbles: true }))
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 380px')
    window.dispatchEvent(new MouseEvent('pointerup', { clientY: 140, bubbles: true }))
    await nextTick()

    await input.setValue('')
    await nextTick()
    await nextTick()
    expect(dock.attributes('style')).toContain('height: 380px')
    expect(window.localStorage.getItem('xiaoxi.chat.dockHeight.v1')).toBe('380')
    wrapper.unmount()
  })

  it('输入框仅聚焦未输入、无其他交互满 10 秒也自动收回侧边栏', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'Date'],
    })
    const wrapper = mountAssistant()
    await vi.advanceTimersByTimeAsync(0)
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()

    const input = wrapper.find('.xiaoxi-chat__input')
    await input.trigger('focus')
    await vi.advanceTimersByTimeAsync(9_999)
    await nextTick()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    await vi.advanceTimersByTimeAsync(400)
    await nextTick()
    expect(wrapper.find('.xiaoxi-fab').attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('.xiaoxi-fab--edge .xiaoxi-fab__arrow').exists()).toBe(false)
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

  it('示例问题作为唯一提问快捷入口，点击后凭本地规则回退也能看到「AI 深入回答」按钮与真实对话', async () => {
    const wrapper = mountAssistant()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()

    // 顶部不再渲染本地快捷提问胶囊/摘要气泡
    expect(wrapper.find('.xiaoxi-quick').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-reply').exists()).toBe(false)
    expect(wrapper.findAll('.xiaoxi-chat__quick-item')).toHaveLength(4)

    await wrapper.findAll('.xiaoxi-chat__quick-item')[0].trigger('click')
    await flushPromises()
    expect(mocks.sendChat).toHaveBeenCalledWith({ message: '怎么提高 50 米跑？', history: [] })
    expect(wrapper.findAll('.xiaoxi-chat__message')).toHaveLength(2)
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
    expect(mocks.sendChat).toHaveBeenLastCalledWith({ message: '怎么提高 50 米跑？', history: [] })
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

  it('默认档首屏、面板标题、问候与对话头像均统一使用 Q 版立绘，不再出现几何 SVG', async () => {
    const wrapper = mountAssistant()
    await flushPromises()

    expect(wrapper.find('.xiaoxi-fab').attributes('data-xiaoxi-skin')).toBe('default')
    expect(wrapper.find('.xiaoxi-fab').classes()).toContain('xiaoxi-skin--default')
    // 收起态/品牌位统一使用新设计四态立绘；问候与对话头像同样展示 Q 版立绘。
    expect(wrapper.find('.xiaoxi-fab__mascot .xiaoxi-mascot').exists()).toBe(true)
    expect(wrapper.find('.xiaoxi-fab__mascot .xiaoxi-mascot img.xiaoxi-mascot__img').exists()).toBe(true)
    expect(wrapper.find('.xiaoxi-fab__mascot svg.xiaoxi-mascot__glyph').exists()).toBe(false)

    const greeting = wrapper.find('.xiaoxi-greeting')
    expect(greeting.exists()).toBe(true)
    expect(greeting.attributes('data-xiaoxi-skin')).toBe('default')
    expect(greeting.classes()).toContain('xiaoxi-skin--default')
    expect(greeting.find('.xiaoxi-greeting__avatar svg.xiaoxi-mascot__glyph').exists()).toBe(false)
    expect(greeting.find('.xiaoxi-greeting__avatar img.xiaoxi-mascot__img').exists()).toBe(true)

    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    const panel = wrapper.find('#xiaoxi-panel')
    expect(panel.attributes('data-xiaoxi-skin')).toBe('default')
    expect(panel.classes()).toContain('xiaoxi-skin--default')
    expect(panel.find('.xiaoxi-brand__mascot .xiaoxi-mascot').exists()).toBe(true)
    expect(panel.find('.xiaoxi-brand__mascot svg.xiaoxi-mascot__glyph').exists()).toBe(false)
    expect(panel.find('.xiaoxi-brand__mascot .xiaoxi-mascot img.xiaoxi-mascot__img').exists()).toBe(true)

    await wrapper.findAll('.xiaoxi-chat__quick-item')[0].trigger('click')
    await flushPromises()
    const chatAvatar = wrapper.find('.xiaoxi-chat__message--assistant .xiaoxi-chat__avatar')
    expect(chatAvatar.find('svg.xiaoxi-mascot__glyph').exists()).toBe(false)
    expect(chatAvatar.find('img.xiaoxi-mascot__img').exists()).toBe(true)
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
    expect(toggle.classes()).not.toContain('is-cartoon')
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
    expect(wrapper.find('#xiaoxi-panel').classes()).toContain('xiaoxi-skin--cartoon')
    expect(wrapper.find('.xiaoxi-skin-toggle').classes()).toContain('is-cartoon')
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
    expect(wrapper.find('#xiaoxi-panel').classes()).toContain('xiaoxi-skin--default')
    expect(wrapper.find('.xiaoxi-skin-toggle').classes()).not.toContain('is-cartoon')
    expect(wrapper.find('.xiaoxi-skin-toggle').attributes('aria-label')).toBe('切换界面风格为卡通（当前默认）')
    expect(wrapper.findAll('.xiaoxi-mascot__img').length).toBeGreaterThan(0)
    expect(wrapper.find('.xiaoxi-mascot__glyph').exists()).toBe(false)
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
    expect(cartoon.find('.xiaoxi-fab__mascot .xiaoxi-mascot').exists()).toBe(true)
    expect(cartoon.find('.xiaoxi-fab__mascot .xiaoxi-mascot').classes()).toContain('xiaoxi-mascot--pet')
    expect(cartoon.find('.xiaoxi-fab__mascot .xiaoxi-mascot img.xiaoxi-mascot__img--idle').exists()).toBe(true)
    // 卡通档不渲染默认 SVG 标识；配饰/徽标叠加层为独立 SVG，不计入默认标识。
    expect(cartoon.find('.xiaoxi-fab__mascot svg.xiaoxi-mascot__glyph').exists()).toBe(false)
    cartoon.unmount()

    window.localStorage.setItem(ASSISTANT_SKIN_STORAGE_KEY, 'skins')
    initializeAssistantSkin(true)
    const fallback = mountAssistant()
    await flushPromises()
    expect(fallback.find('.xiaoxi-fab').attributes('data-xiaoxi-skin')).toBe('default')
    expect(fallback.find('.xiaoxi-fab__mascot .xiaoxi-mascot').exists()).toBe(true)
    expect(fallback.find('.xiaoxi-fab__mascot svg.xiaoxi-mascot__glyph').exists()).toBe(false)
    expect(fallback.find('.xiaoxi-fab__mascot .xiaoxi-mascot img.xiaoxi-mascot__img').exists()).toBe(true)
    fallback.unmount()
  })

  it('切换按钮位于刷新按钮之前，且当前/后续样式类不改变面板停靠结构', async () => {
    const wrapper = mountAssistant()
    await flushPromises()
    await wrapper.find('.xiaoxi-fab').trigger('click')
    await flushPromises()
    const buttons = wrapper.findAll('.xiaoxi-panel__actions .xiaoxi-icon-btn')
    expect(buttons).toHaveLength(4)
    expect(buttons[0].attributes('data-testid')).toBe('xiaoxi-collapse-delay-toggle')
    expect(buttons[1].classes()).toContain('xiaoxi-skin-toggle')
    expect(buttons[2].attributes('aria-label')).toBe('刷新小析数据')
    expect(buttons[3].attributes('aria-label')).toBe('关闭小析助手')
    wrapper.unmount()
  })
})

describe('XiaoXi 桌宠：安全停靠、约束散步、换装与摸摸头', () => {
  const fakeTimers = () =>
    vi.useFakeTimers({
      now: new Date('2026-12-30T10:00:00'),
      toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'],
    })

  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    initializeAssistantSkin(true)
    mocks.fetchWeather.mockResolvedValue(weather)
    mocks.listMyTests.mockResolvedValue([])
    mocks.fetchSummary.mockResolvedValue(summary)
    mocks.generateMoodHint.mockResolvedValue(moodHint)
    mocks.sendChat.mockResolvedValue(chatReply)
    mocks.push.mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
    document.body.className = ''
    vi.restoreAllMocks()
  })

  it('窄屏默认停在右侧自由站位；右键弹层可换装/配饰/散步/停靠/隐藏恢复', async () => {
    fakeTimers()
    // random=0.2：开启散步后先 IDLE 待机 2600ms，再向左起步（不触边）。
    vi.spyOn(Math, 'random').mockReturnValue(0.2)
    const wrapper = mountAssistant()
    await flushPromises()
    await nextTick()

    const fabW = wrapper.find('.xiaoxi-fab')
    expect(petX(fabW)).toBe(window.innerWidth - 96)
    // 默认自由高度：(768-96)*0.58≈390，不再贴右下角
    expect(petY(fabW)).toBe(390)
    expect(wrapper.find('.xiaoxi-fab').classes()).not.toContain('xiaoxi-fab--patrol')
    expect(wrapper.find('.xiaoxi-fab').attributes('data-pet-state')).toBe('idle')
    expect(document.body.classList.contains('assistant-patrol-on')).toBe(false)

    await wrapper.find('.xiaoxi-fab').trigger('contextmenu')
    await nextTick()
    await wrapper.find('.xiaoxi-pet-menu [data-action="companion"]').trigger('click')
    await nextTick()
    expect(wrapper.find('.xiaoxi-greeting').exists()).toBe(true)
    expect(wrapper.find('[data-testid="xiaoxi-greeting-more"]').attributes('aria-expanded')).toBe('true')
    expect(wrapper.find('.pet-wardrobe').exists()).toBe(true)
    expect(wrapper.findAll('.pet-wardrobe__outfit')).toHaveLength(4)

    // 换装 + 配饰开关实时生效并持久化：抽屉旧选项 training 归一化为新穿搭 casual。
    await wrapper.find('.pet-wardrobe__outfit[data-outfit="training"]').trigger('click')
    expect(wrapper.find('.xiaoxi-fab').attributes('data-pet-outfit')).toBe('casual')
    expect(window.localStorage.getItem(XIAO_XI_WARDROBE_STORAGE_KEY)).toBe('casual')
    expect(window.localStorage.getItem(ASSISTANT_OUTFIT_STORAGE_KEY)).toBe('training')
    // 收起态四态立绘的 data-outfit 使用立绘套装 id（casual → training），配饰开关同步。
    expect(wrapper.find('.xiaoxi-fab__mascot .xiaoxi-mascot').attributes('data-outfit')).toBe('training')
    expect(wrapper.find('.xiaoxi-fab__mascot .xiaoxi-mascot').attributes('data-accessories')).toBe('on')

    await wrapper.find('[aria-label="显示配饰"]').trigger('click')
    expect(window.localStorage.getItem(ASSISTANT_ACCESSORIES_STORAGE_KEY)).toBe('off')
    expect(wrapper.find('.xiaoxi-fab__mascot .xiaoxi-mascot').attributes('data-accessories')).toBe('off')

    // 显式开启散步：在当前位置/高度直接开始水平移动，不再进入底部停靠栏或让主内容让位
    await wrapper.find('[aria-label="桌面散步模式"]').trigger('click')
    await nextTick()
    expect(window.localStorage.getItem(ASSISTANT_PATROL_STORAGE_KEY)).toBe('on')
    expect(wrapper.find('.xiaoxi-fab').classes()).toContain('xiaoxi-fab--patrol')
    expect(document.body.classList.contains('assistant-patrol-on')).toBe(false)
    expect(wrapper.find('.xiaoxi-pet-dock').exists()).toBe(false)
    expect(petY(wrapper.find('.xiaoxi-fab'))).toBe(390)
    // 互动弹层关闭后恢复自主巡逻：先经过 IDLE 随机等待（random=0.2 → 2600ms）再向左起步。
    await wrapper.find('.xiaoxi-greeting__close').trigger('click')
    await nextTick()
    await vi.advanceTimersByTimeAsync(0)
    let walkGuard = 0
    while (!wrapper.find('.xiaoxi-fab').classes().includes('xiaoxi-fab--walking') && walkGuard < 400) {
      await vi.advanceTimersByTimeAsync(16)
      walkGuard += 1
    }
    expect(wrapper.find('.xiaoxi-fab').classes()).toContain('xiaoxi-fab--walking')
    expect(wrapper.find('.xiaoxi-fab').attributes('data-pet-state')).toBe('walk')
    const startLeft = petX(wrapper.find('.xiaoxi-fab'))
    await vi.advanceTimersByTimeAsync(500)
    const walkedLeft = petX(wrapper.find('.xiaoxi-fab'))
    expect(walkedLeft).toBeLessThan(startLeft)
    expect(walkedLeft).toBeGreaterThanOrEqual(12)
    expect(petY(wrapper.find('.xiaoxi-fab'))).toBe(390)

    // 停靠到角落：右键菜单显式归位右下角，退出散步、移除底部占位
    await wrapper.find('.xiaoxi-fab').trigger('contextmenu')
    await nextTick()
    await wrapper.find('.xiaoxi-pet-menu [data-action="dock"]').trigger('click')
    await flushPromises()
    await nextTick()
    expect(window.localStorage.getItem(ASSISTANT_PATROL_STORAGE_KEY)).toBe('off')
    expect(wrapper.find('.xiaoxi-fab').classes()).not.toContain('xiaoxi-fab--patrol')
    expect(document.body.classList.contains('assistant-patrol-on')).toBe(false)
    expect(petX(wrapper.find('.xiaoxi-fab'))).toBe(window.innerWidth - 96)
    expect(petY(wrapper.find('.xiaoxi-fab'))).toBe(window.innerHeight - 96 - 12)

    // 隐藏 → 收进右侧侧边栏边缘标签（不再出现独立恢复胶囊）→ 点击箭头恢复并打开面板
    await wrapper.find('.xiaoxi-fab').trigger('contextmenu')
    await nextTick()
    await wrapper.find('.xiaoxi-pet-menu [data-action="hide"]').trigger('click')
    await nextTick()
    const hiddenFab = wrapper.find('.xiaoxi-fab')
    expect((hiddenFab.element as HTMLElement).style.display).not.toBe('none')
    expect(hiddenFab.classes()).toContain('xiaoxi-fab--edge')
    expect(hiddenFab.find('.xiaoxi-fab__arrow').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-pet-restore').exists()).toBe(false)
    expect(window.localStorage.getItem(ASSISTANT_HIDDEN_STORAGE_KEY)).toBe('1')
    expect(document.body.classList.contains('assistant-patrol-on')).toBe(false)

    await hiddenFab.trigger('click')
    await flushPromises()
    await nextTick()
    expect(window.localStorage.getItem(ASSISTANT_HIDDEN_STORAGE_KEY)).toBeNull()
    expect(wrapper.find('.xiaoxi-pet-restore').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-fab').classes()).not.toContain('xiaoxi-fab--edge')
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)

    wrapper.unmount()
    expect(document.body.className).not.toContain('assistant-patrol-on')
  })

  it('刷新后隐藏态仍收进右侧边缘标签，点击箭头清除 hidden 并打开面板', async () => {
    fakeTimers()
    window.localStorage.setItem(ASSISTANT_HIDDEN_STORAGE_KEY, '1')
    const wrapper = mountAssistant()
    await flushPromises()
    await nextTick()
    const fab = wrapper.find('.xiaoxi-fab')
    expect((fab.element as HTMLElement).style.display).not.toBe('none')
    expect(fab.classes()).toContain('xiaoxi-fab--edge')
    expect(fab.find('.xiaoxi-fab__arrow').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-pet-restore').exists()).toBe(false)
    expect(document.body.classList.contains('assistant-patrol-on')).toBe(false)

    await fab.trigger('click')
    await flushPromises()
    await nextTick()
    expect(window.localStorage.getItem(ASSISTANT_HIDDEN_STORAGE_KEY)).toBeNull()
    expect(wrapper.find('.xiaoxi-fab').classes()).not.toContain('xiaoxi-fab--edge')
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
    wrapper.unmount()
  })

  it('宽屏默认在自由高度散步且无底部停靠栏；悬停暂停，打开抽屉暂停并隐藏，关闭后恢复', async () => {
    const originalWidth = window.innerWidth
    const originalHeight = window.innerHeight
    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
      fakeTimers()
      // random=0.2：IDLE 待机 2600ms 后向左起步（不触边），便于断言“待机不位移→散步位移”。
      vi.spyOn(Math, 'random').mockReturnValue(0.2)
      const wrapper = mountAssistant()
      await flushPromises()
      await nextTick()
      // 关闭挂载时的主动问候，避免弹层暂停散步影响默认散步断言。
      if (wrapper.find('.xiaoxi-greeting__close').exists()) {
        await wrapper.find('.xiaoxi-greeting__close').trigger('click')
        await nextTick()
        await vi.advanceTimersByTimeAsync(0)
      }

      const readStyle = () => {
        const el = wrapper.find('.xiaoxi-fab')
        return { left: petX(el), top: petY(el) }
      }
      // 宽屏默认在自由高度散步：先 IDLE 待机（2–5s），期间不位移；无底部停靠栏/主内容让位
      expect(wrapper.find('.xiaoxi-fab').classes()).toContain('xiaoxi-fab--patrol')
      expect(wrapper.find('.xiaoxi-fab').attributes('data-pet-state')).toBe('idle')
      expect(document.body.classList.contains('assistant-patrol-on')).toBe(false)
      expect(wrapper.find('.xiaoxi-pet-dock').exists()).toBe(false)
      const initial = readStyle()
      // 横向轨道 left=12, right=1440-96-12=1332；默认自由高度 (900-96)*0.58≈466，不锁底
      expect(initial.top).toBe(466)
      expect(initial.left).toBeGreaterThanOrEqual(12)
      expect(initial.left).toBeLessThanOrEqual(1440 - 96 - 12)

      let guard = 0
      while (!wrapper.find('.xiaoxi-fab').classes().includes('xiaoxi-fab--walking') && guard < 400) {
        await vi.advanceTimersByTimeAsync(16)
        guard += 1
      }
      expect(wrapper.find('.xiaoxi-fab').classes()).toContain('xiaoxi-fab--walking')
      expect(wrapper.find('.xiaoxi-fab').attributes('data-pet-state')).toBe('walk')
      const walkStart = readStyle()
      await vi.advanceTimersByTimeAsync(500)
      const walked = readStyle()
      expect(walked.left).toBeLessThan(walkStart.left)
      expect(walked.left).toBeGreaterThanOrEqual(12)

      // 悬停：暂停 + 名称 tooltip 数据；不足 550ms 不弹互动卡
      await wrapper.find('.xiaoxi-fab').trigger('mouseenter')
      await nextTick()
      expect(wrapper.find('.xiaoxi-fab').attributes('data-pet-state')).not.toBe('walk')
      expect(wrapper.find('.xiaoxi-fab').attributes('data-outfit-label')).toBe('运动装')
      const hovered = readStyle()
      await vi.advanceTimersByTimeAsync(300)
      expect(wrapper.find('.xiaoxi-greeting').exists()).toBe(false)
      expect(readStyle().left).toBe(hovered.left)

      await wrapper.find('.xiaoxi-fab').trigger('mouseleave')
      await nextTick()
      // 离开后 150ms 防抖结束退出交互：按新规则先回 IDLE 待机，不立刻迈步。
      await vi.advanceTimersByTimeAsync(300)
      expect(readStyle().left).toBe(hovered.left)
      guard = 0
      while (!wrapper.find('.xiaoxi-fab').classes().includes('xiaoxi-fab--walking') && guard < 400) {
        await vi.advanceTimersByTimeAsync(16)
        guard += 1
      }
      // WALK 起步先原地播放约 420ms 半程转身过渡再开始位移；推进超过过渡时长后确认已向左前进。
      await vi.advanceTimersByTimeAsync(600)
      const beforeOpen = readStyle().left
      expect(beforeOpen).toBeLessThan(hovered.left)

      // 散步中点击小人按新交互直接退出散步；打开抽屉走右键菜单“打开对话”，
      // 验证抽屉打开时桌宠隐藏、散步暂停，关闭后恢复（不把点击退出与抽屉暂停混在一起）。
      await wrapper.find('.xiaoxi-fab').trigger('contextmenu', { clientX: 1200, clientY: 800 })
      await nextTick()
      await wrapper.find('.xiaoxi-pet-menu [data-action="main"]').trigger('click')
      await flushPromises()
      await nextTick()
      expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)
      expect((wrapper.find('.xiaoxi-fab').element as HTMLElement).style.display).toBe('none')
      // 打开助手面板时桌宠隐藏，桌面底部停靠栏与 112px 空白占位同步释放，避免面板外仍残留对话/停靠栏。
      expect(document.body.classList.contains('assistant-patrol-on')).toBe(false)
      expect(wrapper.find('.xiaoxi-pet-dock').exists()).toBe(false)
      await vi.advanceTimersByTimeAsync(900)
      await wrapper.get('[aria-label="关闭小析助手"]').trigger('click')
      await flushPromises()
      await nextTick()
      expect(document.body.classList.contains('assistant-patrol-on')).toBe(false)
      expect(wrapper.find('.xiaoxi-pet-dock').exists()).toBe(false)
      const restored = readStyle()
      expect(restored.top).toBe(466)
      expect(Math.abs(restored.left - beforeOpen)).toBeLessThanOrEqual(1)
      // Transition 离场动画结束后面板从 DOM 移除；桌宠先回 IDLE 待机（x 不变），等待后恢复散步。
      await vi.advanceTimersByTimeAsync(350)
      expect(wrapper.find('#xiaoxi-panel').exists()).toBe(false)
      expect(readStyle().left).toBe(restored.left)
      guard = 0
      while (!wrapper.find('.xiaoxi-fab').classes().includes('xiaoxi-fab--walking') && guard < 400) {
        await vi.advanceTimersByTimeAsync(16)
        guard += 1
      }
      // 同上：等起步半程转身过渡播完并实际迈步后再断言恢复散步位移。
      await vi.advanceTimersByTimeAsync(600)
      expect(readStyle().left).toBeLessThan(restored.left)
      wrapper.unmount()
      expect(document.body.className).not.toContain('assistant-patrol-on')
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalHeight })
    }
  })

  it('双击桌宠摸摸头：第二击收回刚打开的抽屉并触发摸摸头信号/气泡，气泡自动收起且冷却内不再弹', async () => {
    fakeTimers()
    const wrapper = mountAssistant()
    await flushPromises()
    await nextTick()
    const fab = wrapper.find('.xiaoxi-fab')
    const cx = window.innerWidth - 96 + 48
    const cy = window.innerHeight - 96 - 12 + 48

    await fab.trigger('click', { clientX: cx, clientY: cy })
    await nextTick()
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(true)

    // 320ms 内第二击落在桌宠附近 → 摸摸头并收回抽屉
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: cx, clientY: cy }))
    await nextTick()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(350)
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(false)
    // 摸摸头走独立通道（blinkSignal → 16 帧摸摸头雪碧图），不再把 state 置为 react/happy
    // 去抢占 Canvas 摸摸头动画（旧版会经 resolveAction 映射成 cheer 举花球）。
    expect(wrapper.find('.xiaoxi-fab').attributes('data-pet-state')).toBe('idle')
    const bubble = wrapper.find('.xiaoxi-pet-bubble')
    expect(bubble.exists()).toBe(true)
    expect(bubble.text().trim().length).toBeGreaterThan(2)

    // 摸摸头气泡按冷却自动收起；state 始终不被 react/happy 污染。
    await vi.advanceTimersByTimeAsync(2600)
    expect(wrapper.find('.xiaoxi-fab').attributes('data-pet-state')).toBe('idle')
    expect(wrapper.find('.xiaoxi-pet-bubble').exists()).toBe(false)

    // 冷却内（<4s）再次双击：仍触发摸摸头信号，但不再弹气泡
    await fab.trigger('click', { clientX: cx, clientY: cy })
    await nextTick()
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: cx, clientY: cy }))
    await nextTick()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(350)
    expect(wrapper.find('#xiaoxi-panel').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-fab').attributes('data-pet-state')).toBe('idle')
    expect(wrapper.find('.xiaoxi-pet-bubble').exists()).toBe(false)
    wrapper.unmount()
  })

  it('prefers-reduced-motion：宽屏默认不散步、不占底部空间，仍可换装并显示说明', async () => {
    const originalWidth = window.innerWidth
    const originalHeight = window.innerHeight
    const originalMatchMedia = window.matchMedia
    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
      window.matchMedia = ((query: string) => ({
        matches: String(query).includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })) as unknown as typeof window.matchMedia
      fakeTimers()
      const wrapper = mountAssistant()
      await flushPromises()
      await nextTick()

      const left = (wrapper.find('.xiaoxi-fab').element as HTMLElement).style.left
      expect(wrapper.find('.xiaoxi-fab').classes()).not.toContain('xiaoxi-fab--patrol')
      expect(wrapper.find('.xiaoxi-fab').attributes('data-pet-state')).toBe('idle')
      expect(document.body.classList.contains('assistant-patrol-on')).toBe(false)
      await vi.advanceTimersByTimeAsync(1200)
      expect((wrapper.find('.xiaoxi-fab').element as HTMLElement).style.left).toBe(left)

      await wrapper.find('.xiaoxi-fab').trigger('contextmenu')
      await nextTick()
      await wrapper.find('.xiaoxi-pet-menu [data-action="companion"]').trigger('click')
      await nextTick()
      expect(wrapper.find('[aria-label="桌面散步模式"] small').text()).toContain('减少动态效果')
      await wrapper.find('.pet-wardrobe__outfit[data-outfit="rest"]').trigger('click')
      expect(wrapper.find('.xiaoxi-fab').attributes('data-pet-outfit')).toBe('rest')
      expect(wrapper.find('.xiaoxi-fab__mascot .xiaoxi-mascot').attributes('data-outfit')).toBe('rest')
      wrapper.unmount()
    } finally {
      window.matchMedia = originalMatchMedia
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalHeight })
    }
  })

  it('右键菜单「穿搭与帧预设」可切换固定帧组并持久化，切回自动跟随恢复状态驱动', async () => {
    fakeTimers()
    window.localStorage.removeItem('xiaoxi.pet.framePreset.v1')
    const wrapper = mountAssistant()
    await flushPromises()
    await nextTick()

    await wrapper.find('.xiaoxi-fab').trigger('contextmenu')
    await nextTick()
    // 顶层「切换穿搭」子菜单：四套服装 id 为 sport/casual/study/rest，手动选择即时生效并持久化。
    const outfitTrigger = wrapper.find('.xiaoxi-pet-menu [data-action="outfit"]')
    expect(outfitTrigger.exists()).toBe(true)
    expect(outfitTrigger.text()).toContain('切换穿搭')
    await outfitTrigger.trigger('click')
    await nextTick()
    const outfitButtons = wrapper.findAll('.xiaoxi-pet-menu__sub--presets [data-outfit]')
    expect(outfitButtons.map((node) => node.attributes('data-outfit'))).toEqual(['sport', 'casual', 'study', 'rest'])
    expect(outfitButtons.map((node) => node.text())).toEqual([
      expect.stringContaining('运动装'),
      expect.stringContaining('训练装'),
      expect.stringContaining('复习装'),
      expect.stringContaining('休息装'),
    ])
    await wrapper.find('.xiaoxi-pet-menu [data-outfit="study"]').trigger('click')
    await flushPromises()
    await nextTick()
    expect(window.localStorage.getItem(XIAO_XI_WARDROBE_STORAGE_KEY)).toBe('study')
    expect(window.localStorage.getItem(ASSISTANT_OUTFIT_STORAGE_KEY)).toBe('review')
    expect(wrapper.find('.xiaoxi-fab').attributes('data-pet-outfit')).toBe('study')
    expect(wrapper.find('.xiaoxi-fab__mascot .xiaoxi-mascot').attributes('data-outfit')).toBe('review')

    await wrapper.find('.xiaoxi-fab').trigger('contextmenu')
    await nextTick()
    const trigger = wrapper.find('.xiaoxi-pet-menu [data-action="preset"]')
    expect(trigger.exists()).toBe(true)
    expect(trigger.text()).toContain('穿搭与帧预设')
    await trigger.trigger('click')
    await nextTick()
    const presets = wrapper.findAll('.xiaoxi-pet-menu__sub--presets [data-preset]')
    expect(presets.map((node) => node.attributes('data-preset'))).toEqual(['auto', 'calm', 'walking', 'wave', 'focus', 'cheer', 'sport_relax', 'rest'])
    expect(wrapper.findAll('.xiaoxi-pet-menu__sub--presets [data-outfit]')).toHaveLength(0)

    await wrapper.find('.xiaoxi-pet-menu__sub--presets [data-preset="cheer"]').trigger('click')
    await flushPromises()
    await nextTick()
    expect(window.localStorage.getItem('xiaoxi.pet.framePreset.v1')).toBe('cheer')
    await vi.advanceTimersByTimeAsync(300)
    await nextTick()
    expect(wrapper.find('.xiaoxi-pet-menu').exists()).toBe(false)
    // 固定帧组里的 pom_cheer 仍写入桌宠帧状态（overlay data-pet-frame）；同时手动选择的 study 穿搭不被覆盖。
    const overlay = () => wrapper.find('.xiaoxi-pet-overlay')
    expect(overlay().attributes('data-pet-frame')).toBe('pom_cheer')
    expect(wrapper.find('.xiaoxi-fab__mascot .xiaoxi-mascot').attributes('data-outfit')).toBe('review')

    await vi.advanceTimersByTimeAsync(XIAO_XI_CHEER_FRAME_MS * 8)
    await nextTick()
    // 元气应援是显式一次性预设：8 帧 × 180ms 播完后回到跟随状态（auto）和默认待机。
    expect(window.localStorage.getItem('xiaoxi.pet.framePreset.v1')).toBeNull()
    expect(overlay().attributes('data-pet-frame')).toBe('idle')

    // 「招手」预设：旧 DOM 8 帧招手衣柜图（/pet/wave/**）已随旧精灵组件移除，帧状态保持招手语义并持久化。
    await wrapper.find('.xiaoxi-fab').trigger('contextmenu')
    await nextTick()
    await wrapper.find('.xiaoxi-pet-menu [data-action="preset"]').trigger('click')
    await nextTick()
    await wrapper.find('.xiaoxi-pet-menu__sub--presets [data-preset="wave"]').trigger('click')
    await flushPromises()
    await nextTick()
    expect(window.localStorage.getItem('xiaoxi.pet.framePreset.v1')).toBe('wave')
    expect(overlay().attributes('data-pet-frame')).toBe('wave_happy')
    expect(wrapper.find('.xiaoxi-fab__mascot .xiaoxi-pet').exists()).toBe(false)
    const waveSources = wrapper.findAll('.xiaoxi-fab__mascot img').map((node) => node.attributes('src') ?? '')
    expect(waveSources.length).toBeGreaterThan(0)
    expect(waveSources.some((src) => src.includes('/pet/wave/'))).toBe(false)
    await vi.advanceTimersByTimeAsync(140)
    await nextTick()
    expect(overlay().attributes('data-pet-frame')).toBe('wave_happy')
    await vi.advanceTimersByTimeAsync(XIAO_XI_WAVE_FRAME_MS * 8 + 200)
    await nextTick()
    expect(window.localStorage.getItem('xiaoxi.pet.framePreset.v1')).toBeNull()
    expect(overlay().attributes('data-pet-frame')).not.toBe('wave_happy')

    await wrapper.find('.xiaoxi-fab').trigger('contextmenu')
    await nextTick()
    await wrapper.find('.xiaoxi-pet-menu [data-action="preset"]').trigger('click')
    await nextTick()
    await wrapper.find('.xiaoxi-pet-menu__sub--presets [data-preset="auto"]').trigger('click')
    await nextTick()
    expect(window.localStorage.getItem('xiaoxi.pet.framePreset.v1')).toBeNull()
    expect(overlay().attributes('data-pet-frame')).toBe('idle')
    wrapper.unmount()
  })
})


