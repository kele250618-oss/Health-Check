import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useXiaoXiPet, type XiaoXiPetApi } from '@/composables/useXiaoXiPet'
import { XIAO_XI_PET_ACTIVITY_MODE_STORAGE_KEY } from '@/config/xiaoxiFrames'
import { xiaoXiPatrolAnchorOffsetX } from '@/config/xiaoxiPatrol'
import { ASSISTANT_PATROL_STORAGE_KEY, ASSISTANT_PET_LAST_X_STORAGE_KEY } from '@/utils/assistantWardrobe'

type PetVm = {
  pet: XiaoXiPetApi
  /** setup 返回的 ref 在模板/VM 上被自动解包，直接赋值即可写回原 ref。 */
  thinking: boolean
  clarifying: boolean
}

const PetHarness = defineComponent({
  setup() {
    const thinking = ref(false)
    const clarifying = ref(false)
    const pet = useXiaoXiPet({
      thinking: () => thinking.value,
      clarifying: () => clarifying.value,
    })
    return { pet, thinking, clarifying }
  },
  template: `
    <div class="harness">
      <span class="state">{{ pet.state.value }}</span>
      <span class="frame">{{ pet.frame.value }}</span>
      <span class="activity">{{ pet.activityMode.value ?? 'none' }}</span>
      <span class="sprint">{{ pet.sprintMode.value ? 'on' : 'off' }}</span>
      <span v-if="pet.bubbleVisible.value" class="bubble">{{ pet.bubbleText.value }}</span>
    </div>
  `,
})

function frameOf(wrapper: ReturnType<typeof mount>): string {
  return wrapper.find('.frame').text()
}
function stateOf(wrapper: ReturnType<typeof mount>): string {
  return wrapper.find('.state').text()
}

describe('useXiaoXiPet 64 帧动作图状态机与业务触发', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      now: new Date('2026-12-30T10:00:00'),
      toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame'],
    })
    window.localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    document.body.innerHTML = ''
    document.body.className = ''
  })


  it('提交问题先给短暂反馈 think_q，随后进入 memo_chat / lens_scan 流式循环', async () => {
    const wrapper = mount(PetHarness)
    const vm = wrapper.vm as unknown as PetVm
    expect(frameOf(wrapper)).toBe('idle')

    vm.pet.triggerChatSubmit('50 米跑怎么安排训练？')
    await nextTick()
    expect(frameOf(wrapper)).toBe('think_q')
    expect(wrapper.find('.bubble').text()).toContain('收到')

    await vi.advanceTimersByTimeAsync(700)
    await nextTick()
    expect(frameOf(wrapper)).toBe('memo_chat')

    await vi.advanceTimersByTimeAsync(620)
    await nextTick()
    expect(frameOf(wrapper)).toBe('lens_scan')

    vm.pet.finishChatRequest()
    await nextTick()
    expect(frameOf(wrapper)).toBe('idle')

    // 等气泡冷却结束，避免第二次提问只播帧不换气泡
    await vi.advanceTimersByTimeAsync(1300)
    vm.pet.triggerChatSubmit('这个呢？')
    await nextTick()
    expect(frameOf(wrapper)).toBe('think_q')
    expect(wrapper.find('.bubble').text()).toContain('确认')
    wrapper.unmount()
  })

  it('AI 思考中显示 lens_scan 分析循环 / 澄清态显示 think_q；回答就绪 chart_pitch 自动收尾', async () => {
    const wrapper = mount(PetHarness)
    const vm = wrapper.vm as unknown as PetVm

    vm.thinking = true
    await nextTick()
    expect(stateOf(wrapper)).toBe('thinking')
    expect(frameOf(wrapper)).toBe('lens_scan')

    vm.clarifying = true
    await nextTick()
    expect(frameOf(wrapper)).toBe('think_q')
    vm.clarifying = false
    vm.thinking = false
    await nextTick()
    expect(frameOf(wrapper)).toBe('idle')

    vm.pet.triggerChatResponse('建议每天先热身，再练习起跑和摆臂。', { source: 'MODEL' })
    await nextTick()
    expect(frameOf(wrapper)).toBe('chart_pitch')
    expect(wrapper.find('.bubble').text()).toContain('划个重点')

    await vi.advanceTimersByTimeAsync(1500)
    await nextTick()
    expect(frameOf(wrapper)).toBe('idle')
    wrapper.unmount()
  })

  it('高负荷/低分进入 pant_bend 并带鼓励气泡；冷却内不覆盖原气泡，气泡到点自动消失', async () => {
    const wrapper = mount(PetHarness)
    const vm = wrapper.vm as unknown as PetVm

    vm.pet.triggerHeavyLoad()
    await nextTick()
    expect(frameOf(wrapper)).toBe('pant_bend')
    const bubble = wrapper.find('.bubble')
    expect(bubble.exists()).toBe(true)
    expect(bubble.text()).toContain('训练量有点大')
    expect(bubble.text()).toContain('休息')
    const firstText = bubble.text()

    // 冷却内再次触发同类关怀：仍播报 exhausted 动画，但不覆盖原气泡文本
    await vi.advanceTimersByTimeAsync(2000)
    vm.pet.triggerHeavyLoad('不应覆盖原气泡')
    await nextTick()
    expect(frameOf(wrapper)).toBe('pant_bend')
    expect(wrapper.find('.bubble').text()).toBe(firstText)

    await vi.advanceTimersByTimeAsync(900)
    await nextTick()
    expect(wrapper.find('.bubble').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(1000)
    await nextTick()
    // 高负荷桥接链 pant_bend → drink_bottle 缓冲补水帧，播完才回到待机。
    expect(frameOf(wrapper)).toBe('drink_bottle')
    await vi.advanceTimersByTimeAsync(1100)
    await nextTick()
    expect(frameOf(wrapper)).toBe('idle')

    vm.pet.triggerLowScore()
    await nextTick()
    expect(frameOf(wrapper)).toBe('pant_bend')
    expect(wrapper.find('.bubble').text()).toContain('别灰心')
    wrapper.unmount()
  })

  it('运动休闲 / 休息模式切换循环帧并持久化，再次切换恢复 idle；启动可恢复已存模式', async () => {
    const wrapper = mount(PetHarness)
    const vm = wrapper.vm as unknown as PetVm
    expect(wrapper.find('.activity').text()).toBe('none')

    vm.pet.toggleLeisureMode()
    await nextTick()
    expect(wrapper.find('.activity').text()).toBe('leisure')
    expect(frameOf(wrapper)).toBe('drink_bottle')
    expect(window.localStorage.getItem(XIAO_XI_PET_ACTIVITY_MODE_STORAGE_KEY)).toBe('leisure')
    expect(wrapper.find('.bubble').text()).toContain('运动休闲')
    await vi.advanceTimersByTimeAsync(1500)
    await nextTick()
    expect(frameOf(wrapper)).toBe('drink_bottle')

    vm.pet.toggleRestMode()
    await nextTick()
    expect(wrapper.find('.activity').text()).toBe('rest')
    // 休息模式（拿出被子睡觉）立即进入 sleep_pillow 睡眠帧，由渲染层播放铺被子→掖好→呼吸+ZZZ。
    expect(frameOf(wrapper)).toBe('sleep_pillow')
    expect(window.localStorage.getItem(XIAO_XI_PET_ACTIVITY_MODE_STORAGE_KEY)).toBe('rest')
    await vi.advanceTimersByTimeAsync(900)
    await nextTick()
    expect(frameOf(wrapper)).toBe('sleep_pillow')
    await vi.advanceTimersByTimeAsync(1500)
    await nextTick()
    expect(frameOf(wrapper)).toBe('sleep_pillow')

    vm.pet.toggleRestMode()
    await nextTick()
    expect(wrapper.find('.activity').text()).toBe('none')
    // 离开睡眠先进入 520ms 打哈欠/苏醒过渡（yawn_stretch），再回到 idle。
    expect(frameOf(wrapper)).toBe('yawn_stretch')
    expect(vm.pet.waking.value).toBe(true)
    await vi.advanceTimersByTimeAsync(520)
    await nextTick()
    expect(frameOf(wrapper)).toBe('idle')
    expect(vm.pet.waking.value).toBe(false)
    expect(window.localStorage.getItem(XIAO_XI_PET_ACTIVITY_MODE_STORAGE_KEY)).toBeNull()
    wrapper.unmount()

    window.localStorage.setItem(XIAO_XI_PET_ACTIVITY_MODE_STORAGE_KEY, 'leisure')
    const restored = mount(PetHarness)
    await nextTick()
    expect(restored.find('.activity').text()).toBe('leisure')
    expect(restored.find('.frame').text()).toBe('drink_bottle')
    restored.unmount()
  })

  it('散步方向帧跟随控制器三拍（walk_r/l_1→2→3），冲刺切换 run_1..run_3，关闭后回到 idle', async () => {
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    try {
      const wrapper = mount(PetHarness)
      const vm = wrapper.vm as unknown as PetVm
      if (!vm.pet.patrolMode.value) vm.pet.togglePatrolMode()
      await nextTick()
      expect(vm.pet.patrolMode.value).toBe(true)
      await vi.advanceTimersByTimeAsync(64)
      const side = vm.pet.direction.value === 1 ? 'r' : 'l'
      // 新步态由独立时间时钟驱动（默认 100ms/帧、四拍循环）：逐步推进 rAF，按实际切帧收集严格 1→2→3 序列
      const seen: string[] = [frameOf(wrapper)]
      const verifyFrame = (key: string) => {
        expect(vm.pet.patrolDomFrameSrc.value).toContain('/' + key + '.webp')
        expect(vm.pet.patrolDomBakedFacing.value).toBe(side === 'r' ? 'right' : 'left')
        expect(vm.pet.patrolDomAnchorOffsetX.value).toBe(xiaoXiPatrolAnchorOffsetX(key))
      }
      verifyFrame(seen[0])
      let previousKey = seen[0]
      for (let i = 0; i < 120 && seen.length < 5; i += 1) {
        await vi.advanceTimersByTimeAsync(16)
        const key = frameOf(wrapper)
        if (key !== previousKey) {
          seen.push(key)
          previousKey = key
          verifyFrame(key)
        }
      }
      expect(seen).toEqual([1, 2, 3, 2, 1].map((n) => `walk_${side}_${n}`))

      vm.pet.setSprintMode(true)
      await nextTick()
      expect(wrapper.find('.sprint').text()).toBe('on')
      expect(frameOf(wrapper)).toBe('run_1')
      await vi.advanceTimersByTimeAsync(120)
      await nextTick()
      expect(frameOf(wrapper)).toBe('run_2')

      vm.pet.setSprintMode(false)
      vm.pet.togglePatrolMode()
      await nextTick()
      expect(frameOf(wrapper)).toBe('idle')
      wrapper.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    }
  })

  it('散步中点击小人直接退出散步并停在实时巡逻位置，不触发问候跳变；退出后再次点击恢复原有交互', async () => {
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    try {
      const wrapper = mount(PetHarness)
      const vm = wrapper.vm as unknown as PetVm
      if (!vm.pet.patrolMode.value) vm.pet.togglePatrolMode()
      await nextTick()
      expect(vm.pet.patrolMode.value).toBe(true)
      await vi.advanceTimersByTimeAsync(240)
      // 模拟逐帧写入但尚未 commitPatrol 的实时左缘：退出时不能回跳到已提交的旧 x。
      const committedX = vm.pet.x.value
      const liveX = Math.max(40, Math.min(window.innerWidth - vm.pet.size.value.width - 40, committedX - 42))
      vm.pet.canvasMotion.patrolX = liveX
      const preferenceBefore = vm.pet.patrolPreference.value
      const storedBefore = window.localStorage.getItem(ASSISTANT_PATROL_STORAGE_KEY)
      vm.pet.onClick()
      await nextTick()
      expect(vm.pet.patrolMode.value).toBe(false)
      // 点击退出只暂停本次会话，不能把持久化散步偏好覆盖成 off（否则刷新后小析再也不会散步）。
      expect(vm.pet.patrolPreference.value).toBe(preferenceBefore)
      expect(window.localStorage.getItem(ASSISTANT_PATROL_STORAGE_KEY)).toBe(storedBefore)
      expect(vm.pet.canvasMotion.patrolX).toBeUndefined()
      expect(vm.pet.position.value.x).toBeCloseTo(liveX, 1)
      expect(vm.pet.visualPosition.value.x).toBeCloseTo(liveX, 1)
      expect(vm.pet.bubbleVisible.value).toBe(false)
      expect(frameOf(wrapper)).not.toBe('wave_happy')

      // 退出散步后，下一次点击恢复原行为：问候并进入聊天交互。
      vm.pet.onClick()
      await nextTick()
      expect(vm.pet.bubbleVisible.value).toBe(true)
      expect(vm.pet.bubbleKind.value).toBe('chat')
      wrapper.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    }
  })

  it('DOM 回退：无独立巡逻帧穿搭按阶段镜像转身（旧朝向→正面→新朝向），不再整段停在 idle', async () => {
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 600 })
    try {
      const wrapper = mount(PetHarness)
      const vm = wrapper.vm as unknown as PetVm
      vm.pet.setWardrobeOutfit('study', { manual: true, silent: true })
      vm.pet.setPatrolPreference(true)
      await nextTick()
      expect(vm.pet.patrolMode.value).toBe(true)
      expect(vm.pet.wardrobeOutfit.value).toBe('study')

      // 初始站在轨道右侧朝左，持续走到左边界触发碰边转身（BUMP_TURN_LEFT）。
      let guard = 0
      while (vm.pet.patrolState.value !== 'turn' && guard < 1400) {
        await vi.advanceTimersByTimeAsync(16)
        guard += 1
      }
      expect(vm.pet.patrolState.value).toBe('turn')
      const seen: string[] = []
      let previousKey = ''
      for (let i = 0; i < 60 && vm.pet.patrolState.value === 'turn'; i += 1) {
        const key = vm.pet.walkFrameKey.value
        if (key !== previousKey) {
          previousKey = key
          // 回退层：DOM 帧键与镜像方向都必须取自帧键阶段，而不是等控制器转身结束才翻面的 pet.direction。
          seen.push(`${key}|${vm.pet.patrolDomFrame.value}|${vm.pet.patrolDomDirection.value ?? 'null'}`)
        }
        await vi.advanceTimersByTimeAsync(16)
      }
      expect(seen).toEqual([
        'bump_l_brake|walk_2|left',
        'bump_l_pivot|walk_1|left',
        'turn_front|idle|null',
        'turn_r|walk_1|right',
      ])
      // 原生帧专用字段不参与无素材穿搭的镜像（否则会叠加两套朝向规则）。
      expect(vm.pet.patrolDomFrameSrc.value).toBe('')
      expect(vm.pet.patrolDomBakedFacing.value).toBeNull()
      wrapper.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    }
  })

  it('悬停/聚焦暂停巡逻，离开后延迟 150ms 才恢复，避免鼠标掠过边界抖动', async () => {
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    try {
      const wrapper = mount(PetHarness)
      const vm = wrapper.vm as unknown as PetVm
      if (!vm.pet.patrolMode.value) vm.pet.togglePatrolMode()
      await nextTick()
      expect(stateOf(wrapper)).toBe('walk')

      vm.pet.onHoverStart()
      await nextTick()
      expect(stateOf(wrapper)).toBe('idle')
      const heldX = vm.pet.x.value
      await vi.advanceTimersByTimeAsync(300)
      expect(vm.pet.x.value).toBe(heldX)

      vm.pet.onHoverEnd()
      await nextTick()
      // 离开 100ms 内仍保持暂停，不因鼠标轻微移出立刻恢复导致来回抽动。
      await vi.advanceTimersByTimeAsync(100)
      expect(stateOf(wrapper)).toBe('idle')
      expect(vm.pet.x.value).toBe(heldX)

      await vi.advanceTimersByTimeAsync(80)
      await nextTick()
      expect(stateOf(wrapper)).toBe('walk')
      wrapper.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    }
  })

  it('归边为右侧标签后：收起清空旧气泡、悬停/业务提示不贴边冒泡，展开后恢复正常气泡', async () => {
    const wrapper = mount(PetHarness)
    const vm = wrapper.vm as unknown as PetVm

    vm.pet.triggerHappy('今天也一起加油')
    await nextTick()
    expect(vm.pet.bubbleVisible.value).toBe(true)
    expect(wrapper.find('.bubble').exists()).toBe(true)

    vm.pet.collapseToEdge()
    await nextTick()
    expect(vm.pet.edgeTab.value).toBe(true)
    expect(vm.pet.bubbleVisible.value).toBe(false)
    expect(wrapper.find('.bubble').exists()).toBe(false)

    // 归边态悬停只展示“展开小析”tooltip，不进入 hover 态、不弹气泡
    vm.pet.onHoverStart()
    await nextTick()
    expect(vm.pet.hovering.value).toBe(false)
    expect(vm.pet.bubbleVisible.value).toBe(false)
    expect(wrapper.find('.bubble').exists()).toBe(false)

    // 归边态业务提醒也不允许把气泡贴在侧边箭头上
    vm.pet.triggerHydrate('记得补水')
    await nextTick()
    expect(vm.pet.bubbleVisible.value).toBe(false)
    expect(wrapper.find('.bubble').exists()).toBe(false)

    // 拖出/展开后恢复正常气泡
    vm.pet.returnFromEdge()
    await nextTick()
    expect(vm.pet.edgeTab.value).toBe(false)
    vm.pet.triggerPointTip('划重点')
    await nextTick()
    expect(vm.pet.bubbleVisible.value).toBe(true)
    expect(wrapper.find('.bubble').exists()).toBe(true)
    wrapper.unmount()
  })

  it('pom_cheer / drink_bottle / chart_pitch / 打卡完成触发方法生效，卸载时清理未完成定时器', async () => {
    const wrapper = mount(PetHarness)
    const vm = wrapper.vm as unknown as PetVm

    vm.pet.triggerHappy('今天也一起加油')
    await nextTick()
    expect(frameOf(wrapper)).toBe('pom_cheer')
    expect(wrapper.find('.bubble').text()).toContain('加油')

    await vi.advanceTimersByTimeAsync(1000)
    await nextTick()
    expect(frameOf(wrapper)).toBe('idle')

    vm.pet.triggerHydrate('记得补水')
    await nextTick()
    expect(frameOf(wrapper)).toBe('drink_bottle')
    expect(wrapper.find('.bubble').text()).toContain('补水')

    vm.pet.triggerPointTip('划重点')
    await nextTick()
    expect(frameOf(wrapper)).toBe('chart_pitch')

    vm.pet.triggerCheckInDone()
    await nextTick()
    expect(frameOf(wrapper)).toBe('pom_cheer')
    await vi.advanceTimersByTimeAsync(1300)
    await nextTick()
    expect(frameOf(wrapper)).toBe('cheer_open')

    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(5000)
    expect(document.body.className).not.toContain('assistant-patrol-on')
  })

  it('拿出被子睡觉时点击或提交 AI 问题会唤醒并清除 rest 持久化，520ms 后恢复待机', async () => {
    const wrapper = mount(PetHarness)
    const vm = wrapper.vm as unknown as PetVm

    vm.pet.toggleRestMode()
    await nextTick()
    expect(frameOf(wrapper)).toBe('sleep_pillow')
    expect(window.localStorage.getItem(XIAO_XI_PET_ACTIVITY_MODE_STORAGE_KEY)).toBe('rest')

    vm.pet.onClick()
    await nextTick()
    expect(wrapper.find('.activity').text()).toBe('none')
    expect(window.localStorage.getItem(XIAO_XI_PET_ACTIVITY_MODE_STORAGE_KEY)).toBeNull()
    expect(frameOf(wrapper)).toBe('wave_happy')
    expect(vm.pet.waking.value).toBe(true)
    await vi.advanceTimersByTimeAsync(520)
    await nextTick()
    expect(vm.pet.waking.value).toBe(false)

    vm.pet.toggleRestMode()
    await nextTick()
    expect(frameOf(wrapper)).toBe('sleep_pillow')
    vm.pet.triggerChatSubmit('50 米跑怎么练？')
    await nextTick()
    expect(wrapper.find('.activity').text()).toBe('none')
    expect(window.localStorage.getItem(XIAO_XI_PET_ACTIVITY_MODE_STORAGE_KEY)).toBeNull()
    expect(frameOf(wrapper)).toBe('think_q')
    wrapper.unmount()
  })

  it('最后一次安全横坐标节流写入 localStorage，卸载时立即落盘', async () => {
    const wrapper = mount(PetHarness)
    const vm = wrapper.vm as unknown as PetVm
    expect(window.localStorage.getItem(ASSISTANT_PET_LAST_X_STORAGE_KEY)).toBeNull()
    await vi.advanceTimersByTimeAsync(400)
    const stored = Number(window.localStorage.getItem(ASSISTANT_PET_LAST_X_STORAGE_KEY))
    expect(Number.isFinite(stored)).toBe(true)
    expect(stored).toBeGreaterThanOrEqual(0)

    vm.pet.setScale(1.25)
    vm.pet.togglePatrolMode()
    wrapper.unmount()
    const afterUnmount = Number(window.localStorage.getItem(ASSISTANT_PET_LAST_X_STORAGE_KEY))
    expect(Number.isFinite(afterUnmount)).toBe(true)
  })
  it('自动散步不中途驻留，悬停暂停、离开恢复', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    try {
      const wrapper = mount(PetHarness)
      const vm = wrapper.vm as unknown as PetVm
      expect(vm.pet.patrolPreference.value).toBeNull()
      for (let i = 0; i < 12; i++) {
        await vi.advanceTimersByTimeAsync(1000)
        expect(vm.pet.patrolIdle.value).toBe(false)
        expect(stateOf(wrapper)).toBe('walk')
      }
      vm.pet.onHoverStart()
      await nextTick()
      expect(vm.pet.patrolIdle.value).toBe(false)
      expect(stateOf(wrapper)).toBe('idle')
      const hoverX = vm.pet.x.value
      await vi.advanceTimersByTimeAsync(300)
      expect(vm.pet.x.value).toBe(hoverX)
      vm.pet.onHoverEnd()
      await vi.advanceTimersByTimeAsync(200)
      await nextTick()
      expect(stateOf(wrapper)).toBe('walk')
      wrapper.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    }
  })

  it('休息模式显示轻量 zzZ 状态气泡并自动收起；点击显示短问候气泡且冷却内不重复', async () => {
    const wrapper = mount(PetHarness)
    const vm = wrapper.vm as unknown as PetVm

    vm.pet.toggleRestMode()
    await nextTick()
    expect(vm.pet.bubbleVisible.value).toBe(true)
    expect(vm.pet.bubbleKind.value).toBe('info')
    expect(vm.pet.bubbleText.value).toContain('zzZ')
    expect(vm.pet.bubbleText.value).toContain('眯一会儿')

    // 自动收起（3s），不是常驻徽标
    await vi.advanceTimersByTimeAsync(3100)
    await nextTick()
    expect(vm.pet.bubbleVisible.value).toBe(false)
    expect(['sleep_pillow', 'nod_doze']).toContain(frameOf(wrapper))

    vm.pet.toggleRestMode()
    await vi.advanceTimersByTimeAsync(600)
    await nextTick()

    // 点击：先给短问候气泡（chat），不常驻；2.2s 自动收起
    vm.pet.onClick()
    await nextTick()
    expect(vm.pet.bubbleVisible.value).toBe(true)
    expect(vm.pet.bubbleKind.value).toBe('chat')
    const firstGreeting = vm.pet.bubbleText.value
    expect(firstGreeting.length).toBeGreaterThan(4)
    await vi.advanceTimersByTimeAsync(2300)
    await nextTick()
    expect(vm.pet.bubbleVisible.value).toBe(false)

    // 3s 冷却内连续点击不重复刷气泡
    vm.pet.onClick()
    await nextTick()
    expect(vm.pet.bubbleVisible.value).toBe(false)

    await vi.advanceTimersByTimeAsync(1000)
    await nextTick()
    vm.pet.onClick()
    await nextTick()
    expect(vm.pet.bubbleVisible.value).toBe(true)
    expect(vm.pet.bubbleText.value).not.toBe(firstGreeting)
    wrapper.unmount()
  })

  it('pat 递增摸头信号（blinkSignal），hover 不再触发；低分、高负荷、冲刺结束触发喘气恢复并自动结束', async () => {
    const wrapper = mount(PetHarness)
    const vm = wrapper.vm as unknown as PetVm

    const initialBlink = vm.pet.blinkSignal.value
    vm.pet.pat()
    await nextTick()
    expect(vm.pet.blinkSignal.value).toBe(initialBlink + 1)

    // blinkSignal 已被摸头动画通道独占：悬停/触碰绝不能再递增（否则一碰就播放摸头雪碧图，抢占行动流）。
    const afterPat = vm.pet.blinkSignal.value
    vm.pet.onHoverStart()
    await nextTick()
    expect(vm.pet.blinkSignal.value).toBe(afterPat)
    vm.pet.onHoverEnd()

    // 低分：立即进入喘气态，3s 后自动结束。
    vm.pet.triggerLowScore()
    await nextTick()
    expect(vm.pet.panting.value).toBe(true)
    await vi.advanceTimersByTimeAsync(3100)
    await nextTick()
    expect(vm.pet.panting.value).toBe(false)

    // 高负荷：进入 pant_bend 同时触发喘气恢复。
    vm.pet.triggerHeavyLoad()
    await nextTick()
    expect(vm.pet.panting.value).toBe(true)
    await vi.advanceTimersByTimeAsync(3300)
    await nextTick()
    expect(vm.pet.panting.value).toBe(false)

    // 冲刺结束：触发 2.6s 恢复态，不强行改变随后待机/巡逻帧。
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    try {
      if (!vm.pet.patrolMode.value) vm.pet.togglePatrolMode()
      await nextTick()
      vm.pet.setSprintMode(true)
      await nextTick()
      expect(vm.pet.panting.value).toBe(false)
      vm.pet.setSprintMode(false)
      await nextTick()
      expect(vm.pet.panting.value).toBe(true)
      await vi.advanceTimersByTimeAsync(2700)
      await nextTick()
      expect(vm.pet.panting.value).toBe(false)
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    }
    wrapper.unmount()
  })

  it('行为大脑：安静期 8s 后自动抽 1 个 One-shot，写入 frame/behaviorAction，播完回归 idle', async () => {
    // rng=0 → 安静期取下界 8000ms；轮盘赌命中首个候选 happy（frame=pom_cheer / pose=happy_wave）。
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const wrapper = mount(PetHarness)
    const vm = wrapper.vm as unknown as PetVm
    await nextTick()
    expect(vm.pet.behaviorState.value).toBe('quiet')
    expect(vm.pet.behaviorAction.value).toBeNull()
    expect(frameOf(wrapper)).toBe('idle')

    await vi.advanceTimersByTimeAsync(7999)
    await nextTick()
    expect(vm.pet.behaviorState.value).toBe('quiet')
    expect(frameOf(wrapper)).toBe('idle')

    await vi.advanceTimersByTimeAsync(1)
    await nextTick()
    expect(vm.pet.behaviorState.value).toBe('action')
    expect(vm.pet.behaviorAction.value).toBe('happy')
    expect(frameOf(wrapper)).toBe('pom_cheer')
    const snapshot = vm.pet.behaviorSnapshot()
    expect(snapshot?.directive?.source).toBe('auto')
    expect(snapshot?.directive?.pose).toBe('happy_wave')
    expect(snapshot?.history).toEqual(['happy'])
    expect(vm.pet.behaviorPose.value).toBe('happy_wave')

    // 播完（1000ms）→ 回归 idle 并清空动作意图。
    await vi.advanceTimersByTimeAsync(1000)
    await nextTick()
    expect(vm.pet.behaviorState.value).toBe('quiet')
    expect(vm.pet.behaviorAction.value).toBeNull()
    expect(vm.pet.behaviorPose.value).toBeNull()
    expect(frameOf(wrapper)).toBe('idle')
    wrapper.unmount()
  })

  it('行为大脑：天气/待办提醒打断自动动作并播报映射气泡；休息中提醒可唤醒接管；到点回归安静期', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const wrapper = mount(PetHarness)
    const vm = wrapper.vm as unknown as PetVm
    await nextTick()
    await vi.advanceTimersByTimeAsync(8000)
    await nextTick()
    expect(vm.pet.behaviorAction.value).toBe('happy')

    const weather = vm.pet.interruptReminder({ kind: 'reminder-weather', weather: '小雨' })
    await nextTick()
    expect(weather?.interruptKind).toBe('reminder-weather')
    expect(weather?.action).toBe('point_tip')
    expect(weather?.pose).toBe('report_board')
    expect(weather?.bubble?.text ?? '').toMatch(/雨|伞|湿滑|雨具/)
    expect(vm.pet.behaviorState.value).toBe('interrupted')
    expect(vm.pet.behaviorAction.value).toBe('point_tip')
    expect(frameOf(wrapper)).toBe('chart_pitch')
    expect(wrapper.find('.bubble').text()).toContain(weather?.bubble?.text ?? '')
    expect(vm.pet.behaviorSnapshot()?.history).toContain('point_tip')

    await vi.advanceTimersByTimeAsync(4200)
    await nextTick()
    expect(vm.pet.behaviorState.value).toBe('quiet')
    expect(vm.pet.behaviorAction.value).toBeNull()
    expect(frameOf(wrapper)).toBe('idle')

    // 休息模式（睡眠打断）中触发待办提醒：先唤醒、恢复行为机再接管，气泡使用业务文案。
    vm.pet.setActivityMode('rest', { silent: true })
    await nextTick()
    await vi.advanceTimersByTimeAsync(200)
    await nextTick()
    expect(vm.pet.behaviorState.value).toBe('paused')
    const todo = vm.pet.interruptReminder({ kind: 'reminder-todo', todoCount: 3, message: '今天还有 3 项训练待办' })
    await nextTick()
    expect(todo?.bubble).toEqual({ kind: 'todo', text: '今天还有 3 项训练待办' })
    expect(vm.pet.behaviorState.value).toBe('interrupted')
    expect(vm.pet.behaviorAction.value).toBe('point_tip')
    // 从休息/睡眠唤醒会先播 520ms 苏醒哈欠过渡，之后才展示提醒帧。
    expect(frameOf(wrapper)).toBe('yawn_stretch')
    await vi.advanceTimersByTimeAsync(600)
    await nextTick()
    expect(frameOf(wrapper)).toBe('chart_pitch')
    expect(vm.pet.activityMode.value).toBeNull()
    await vi.advanceTimersByTimeAsync(3600)
    await nextTick()
    expect(vm.pet.behaviorState.value).toBe('quiet')
    wrapper.unmount()
  })

  it('行为大脑：后台标签页 visibilitychange 暂停定时器，回前台按剩余安静期续跑', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const wrapper = mount(PetHarness)
    const vm = wrapper.vm as unknown as PetVm
    await nextTick()
    expect(vm.pet.behaviorState.value).toBe('quiet')

    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    try {
      document.dispatchEvent(new Event('visibilitychange'))
      await nextTick()
      expect(vm.pet.behaviorState.value).toBe('paused')
      expect(vm.pet.behaviorForceAuto()).toBeNull()
      // 后台停留 30s 不应抽动作
      await vi.advanceTimersByTimeAsync(30_000)
      await nextTick()
      expect(vm.pet.behaviorState.value).toBe('paused')
      expect(vm.pet.behaviorAction.value).toBeNull()
      expect(frameOf(wrapper)).toBe('idle')

      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
      document.dispatchEvent(new Event('visibilitychange'))
      await nextTick()
      expect(vm.pet.behaviorState.value).toBe('quiet')
      // 恢复剩余安静期（约 8s）后才会抽动作
      await vi.advanceTimersByTimeAsync(7999)
      await nextTick()
      expect(vm.pet.behaviorState.value).toBe('quiet')
      await vi.advanceTimersByTimeAsync(1)
      await nextTick()
      expect(vm.pet.behaviorState.value).toBe('action')
      expect(vm.pet.behaviorAction.value).toBe('happy')
    } finally {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
      document.dispatchEvent(new Event('visibilitychange'))
      delete (document as unknown as Record<string, unknown>).hidden
    }
    wrapper.unmount()
  })

  it('行动流库：playAction 动作锁 / dt 钳制 / 播完回 idle / 冷却期内拒绝连点', async () => {
    const wrapper = mount(PetHarness)
    const vm = wrapper.vm as unknown as PetVm
    await nextTick()
    expect(vm.pet.actionState.value).toBe('idle')
    expect(vm.pet.getActionFlowSnapshot()).toMatchObject({ playing: false, actionId: null })

    expect(vm.pet.playAction('neutral_wave')).toBe(true)
    expect(vm.pet.actionState.value).toBe('neutral_wave')
    // 播放中动作锁：再点同条或另一条均拒绝
    expect(vm.pet.playAction('happy')).toBe(false)
    expect(vm.pet.actionRejectReason.value).toBe('locked')
    expect(vm.pet.actionState.value).toBe('neutral_wave')

    // 单次 5000ms（模拟切后台回来）只推进 50ms 上限
    const big = vm.pet.tickActionFlow(5000)
    expect(big.elapsedMs).toBe(50)
    expect(vm.pet.actionState.value).toBe('neutral_wave')

    // 继续按 50ms 推进到 800ms 播完：自动回 idle 并进入 350ms 冷却
    for (let i = 0; i < 15; i += 1) vm.pet.tickActionFlow(50)
    expect(vm.pet.actionState.value).toBe('idle')
    expect(vm.pet.getActionFlowSnapshot()).toMatchObject({ playing: false, actionId: null, cooldownRemainingMs: 350 })
    expect(vm.pet.playAction('happy')).toBe(false)
    expect(vm.pet.actionRejectReason.value).toBe('cooldown')

    // 冷却结束（7×50ms=350ms）后可再次触发另一条行动流
    for (let i = 0; i < 7; i += 1) vm.pet.tickActionFlow(50)
    expect(vm.pet.getActionFlowSnapshot().cooldownRemainingMs).toBe(0)
    expect(vm.pet.playAction('happy')).toBe(true)
    expect(vm.pet.actionState.value).toBe('happy')

    // 未知行动流 id 被拒绝
    wrapper.unmount()
    const wrapper2 = mount(PetHarness)
    const vm2 = wrapper2.vm as unknown as PetVm
    expect(vm2.pet.playAction('not_exists')).toBe(false)
    expect(vm2.pet.actionRejectReason.value).toBe('unknown')
    wrapper2.unmount()
  })

  it('自动跟随下悬停招手只播一次即回落待机，持续悬停不重播；离开后再悬停可再次触发', async () => {
    const wrapper = mount(PetHarness)
    const vm = wrapper.vm as unknown as PetVm
    await nextTick()

    vm.pet.onHoverStart()
    await nextTick()
    expect(vm.pet.hovering.value).toBe(true)
    expect(vm.pet.frame.value).toBe('wave_happy')
    expect(vm.pet.action.value).toBe('wave')

    // 自动模式下 wave 是一次性动作：Canvas 播完一轮后调用 finishOneShot 立即回落 idle。
    vm.pet.finishOneShot('wave')
    await nextTick()
    expect(vm.pet.action.value).toBe('idle')

    // 同一段悬停持续期间不会重新触发招手。
    await vi.advanceTimersByTimeAsync(2000)
    await nextTick()
    expect(vm.pet.hovering.value).toBe(true)
    expect(vm.pet.action.value).toBe('idle')

    // 离开悬停后再次进入可重新触发一次。
    vm.pet.onHoverEnd()
    await nextTick()
    vm.pet.onHoverStart()
    await nextTick()
    expect(vm.pet.action.value).toBe('wave')
    wrapper.unmount()
  })

  it('显式帧预设「招手」只播放一次，结束后恢复跟随状态', async () => {
    const wrapper = mount(PetHarness)
    const vm = wrapper.vm as unknown as PetVm
    vm.pet.setFramePreset('wave', { silent: true })
    await nextTick()
    expect(vm.pet.framePreset.value).toBe('wave')
    expect(vm.pet.action.value).toBe('wave')

    vm.pet.finishOneShot('wave')
    await nextTick()
    expect(vm.pet.framePreset.value).toBe('auto')
    expect(vm.pet.action.value).toBe('idle')
    wrapper.unmount()
  })

  it('显式帧预设「元气应援」只播放一次，结束后回到跟随状态', async () => {
    const wrapper = mount(PetHarness)
    const vm = wrapper.vm as unknown as PetVm
    vm.pet.setFramePreset('cheer', { silent: true })
    await nextTick()
    expect(vm.pet.framePreset.value).toBe('cheer')
    expect(vm.pet.action.value).toBe('cheer')

    vm.pet.finishOneShot('cheer')
    await nextTick()
    expect(vm.pet.framePreset.value).toBe('auto')
    expect(vm.pet.action.value).toBe('idle')
    wrapper.unmount()
  })

  it('自动散步无需人工干预：安静期后自动播放单次行动流，播完恢复散步', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    try {
      const wrapper = mount(PetHarness)
      const vm = wrapper.vm as unknown as PetVm
      await nextTick()
      expect(stateOf(wrapper)).toBe('walk')
      expect(vm.pet.actionState.value).toBe('idle')

      await vi.advanceTimersByTimeAsync(7999)
      await nextTick()
      expect(vm.pet.actionState.value).toBe('idle')
      expect(stateOf(wrapper)).toBe('walk')

      // 安静期下限 8000ms 到点：自动抽取并播放第一条行动流，原地暂停散步。
      await vi.advanceTimersByTimeAsync(1)
      await nextTick()
      expect(vm.pet.actionState.value).toBe('neutral_wave')
      expect(stateOf(wrapper)).toBe('idle')
      const xDuringAction = vm.pet.x.value
      await vi.advanceTimersByTimeAsync(300)
      expect(vm.pet.x.value).toBe(xDuringAction)

      // 渲染层按 dt 推进完单次 800ms 行动流 → 自动回 idle，散步自然继续。
      for (let i = 0; i < 16; i += 1) vm.pet.tickActionFlow(50)
      await nextTick()
      expect(vm.pet.actionState.value).toBe('idle')
      await nextTick()
      expect(stateOf(wrapper)).toBe('walk')
      await vi.advanceTimersByTimeAsync(200)
      expect(vm.pet.x.value).not.toBe(xDuringAction)
      wrapper.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    }
  })
})
