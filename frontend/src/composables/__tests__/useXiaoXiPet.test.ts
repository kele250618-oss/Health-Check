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
      toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'],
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

  it('散步方向帧跟随控制器四帧闭环（walk_l_1→2→3→4→1），冲刺切换 run_1..run_3，关闭后回到 idle', async () => {
    // random=0.2：IDLE 等待 2600ms、第 1 步朝左（-1）、散步时长 3800ms（不触边）。
    vi.spyOn(Math, 'random').mockReturnValue(0.2)
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    try {
      const wrapper = mount(PetHarness)
      const vm = wrapper.vm as unknown as PetVm
      if (!vm.pet.patrolMode.value) vm.pet.togglePatrolMode()
      await nextTick()
      expect(vm.pet.patrolMode.value).toBe(true)
      expect(vm.pet.patrolState.value).toBe('idle')
      // 先经过 IDLE 随机等待（2–5s），等状态机进入 WALK 后再采集步态帧
      let guard = 0
      while (vm.pet.patrolState.value !== 'walk' && guard < 400) {
        await vi.advanceTimersByTimeAsync(16)
        guard += 1
      }
      expect(vm.pet.patrolState.value).toBe('walk')
      expect(vm.pet.direction.value).toBe(-1)
      // 先等起步半程转身过渡（正面→3/4 左→左侧身，约 420ms）播完，再采集侧身四帧闭环。
      let transitionGuard = 0
      while (!/^walk_l_[1-4]$/.test(vm.pet.walkFrameKey.value) && transitionGuard < 80) {
        await vi.advanceTimersByTimeAsync(16)
        transitionGuard += 1
      }
      expect(vm.pet.walkFrameKey.value).toMatch(/^walk_l_[1-4]$/)
      // 4 帧闭环步态由独立时间时钟驱动（125ms/帧，不再耦合位移）；DOM 降级层按旧四拍 1→2→3→2 收敛。
      const legacyBeatKey = (key: string): string => {
        const match = /^walk_([rl])_(\d+)$/.exec(key)
        if (!match) return key
        const beat = [1, 2, 3, 2][(Number(match[2]) - 1) % 4]
        return `walk_${match[1]}_${beat}`
      }
      const verifyFrame = (key: string) => {
        const legacyKey = legacyBeatKey(key)
        expect(vm.pet.patrolDomFrameSrc.value).toContain('/' + legacyKey + '.webp')
        expect(vm.pet.patrolDomBakedFacing.value).toBe('left')
        expect(vm.pet.patrolDomAnchorOffsetX.value).toBe(xiaoXiPatrolAnchorOffsetX(legacyKey))
      }
      const seen: string[] = []
      let previousKey = ''
      for (let i = 0; i < 240 && seen.length < 5; i += 1) {
        const key = vm.pet.walkFrameKey.value
        if (key !== previousKey) {
          previousKey = key
          seen.push(key)
          verifyFrame(key)
        }
        await vi.advanceTimersByTimeAsync(16)
      }
      expect(seen).toEqual(['walk_l_1', 'walk_l_2', 'walk_l_3', 'walk_l_4', 'walk_l_1'])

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

  it('DOM 回退：无独立巡逻帧穿搭转身回退该穿搭 idle 正面帧，不叠加镜像、不跨穿搭串素材', async () => {
    // random=0.9：初始在右缘，IDLE 4700ms 后直接朝内侧 WALK_LEFT；步行时长 6600ms 足够走到左缘，
    // 触边进入 5 帧左转右（turn_l2r_1..5），验证该穿搭无独立转身帧时回退 idle 正面帧。
    vi.spyOn(Math, 'random').mockReturnValue(0.9)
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

      // 向左散步至左缘触边转身（BUMP_TURN_LEFT → 5 帧 turn_l2r_*）
      let guard = 0
      while (vm.pet.patrolState.value !== 'turn' && guard < 900) {
        await vi.advanceTimersByTimeAsync(16)
        guard += 1
      }
      expect(vm.pet.patrolState.value).toBe('turn')
      const keys: string[] = []
      let previousKey = ''
      for (let i = 0; i < 60 && vm.pet.patrolState.value === 'turn'; i += 1) {
        const key = vm.pet.walkFrameKey.value
        if (key !== previousKey) {
          previousKey = key
          keys.push(key)
          // 无独立转身帧穿搭：回退当前穿搭 idle 正面帧；不按旧走姿镜像，也不借用其他穿搭巡逻条图。
          expect(vm.pet.patrolDomFrame.value).toBe('idle')
          expect(vm.pet.patrolDomDirection.value).toBeNull()
          expect(vm.pet.patrolDomFrameSrc.value).toBe('')
          expect(vm.pet.patrolDomBakedFacing.value).toBeNull()
        }
        await vi.advanceTimersByTimeAsync(16)
      }
      expect(keys).toEqual(['turn_l2r_1', 'turn_l2r_2', 'turn_l2r_3', 'turn_l2r_4', 'turn_l2r_5'])
      // 转身结束进入反向散步（向右）：DOM 回退层按移动方向单次镜像回退走姿（素材本身朝右，无双重镜像）。
      expect(vm.pet.patrolState.value).toBe('walk')
      expect(vm.pet.direction.value).toBe(1)
      expect(vm.pet.walkFrameKey.value).toMatch(/^walk_r_[1-4]$/)
      expect(vm.pet.patrolDomDirection.value).toBe('right')
      expect(vm.pet.patrolDomFrameSrc.value).toBe('')
      expect(vm.pet.patrolDomBakedFacing.value).toBeNull()
      wrapper.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    }
  })

  it('悬停/聚焦暂停巡逻，离开后延迟 150ms 退出交互，按新规则先回 IDLE 待机再恢复散步', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.2)
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    try {
      const wrapper = mount(PetHarness)
      const vm = wrapper.vm as unknown as PetVm
      if (!vm.pet.patrolMode.value) vm.pet.togglePatrolMode()
      await nextTick()
      expect(vm.pet.patrolMode.value).toBe(true)
      // 初始为 IDLE 随机等待（2600ms），期间不位移；等到起步进入 WALK 再验证悬停暂停。
      expect(stateOf(wrapper)).toBe('idle')
      expect(vm.pet.autonomyState.value).toBe('IDLE')
      let guard = 0
      while (vm.pet.patrolState.value !== 'walk' && guard < 400) {
        await vi.advanceTimersByTimeAsync(16)
        guard += 1
      }
      expect(stateOf(wrapper)).toBe('walk')
      await vi.advanceTimersByTimeAsync(300)
      const walkingX = vm.pet.x.value

      vm.pet.onHoverStart()
      await nextTick()
      expect(stateOf(wrapper)).toBe('idle')
      expect(vm.pet.autonomyState.value).toBe('INTERACT')
      const heldX = vm.pet.x.value
      expect(heldX).toBeLessThanOrEqual(walkingX)
      await vi.advanceTimersByTimeAsync(300)
      expect(vm.pet.x.value).toBe(heldX)

      vm.pet.onHoverEnd()
      await nextTick()
      // 离开 100ms 内仍保持暂停，不因鼠标轻微移出立刻恢复导致来回抽动。
      await vi.advanceTimersByTimeAsync(100)
      expect(vm.pet.autonomyState.value).toBe('INTERACT')
      expect(stateOf(wrapper)).toBe('idle')
      expect(vm.pet.x.value).toBe(heldX)

      // 150ms 防抖结束后退出交互：按新规则先进入 IDLE 待机（不立刻迈步），随后再恢复散步。
      await vi.advanceTimersByTimeAsync(80)
      await nextTick()
      expect(vm.pet.autonomyState.value).toBe('IDLE')
      expect(stateOf(wrapper)).toBe('idle')
      expect(vm.pet.x.value).toBe(heldX)
      guard = 0
      while (vm.pet.patrolState.value !== 'walk' && guard < 400) {
        await vi.advanceTimersByTimeAsync(16)
        guard += 1
      }
      expect(stateOf(wrapper)).toBe('walk')
      // 起步先原地播放半程转身过渡（约 420ms）：帧动画先走、位移后启动，避免人先动帧没跟上。
      await vi.advanceTimersByTimeAsync(300)
      expect(vm.pet.x.value).toBe(heldX)
      await vi.advanceTimersByTimeAsync(250)
      expect(vm.pet.x.value).not.toBe(heldX)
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
  it('自动散步按 IDLE 驻留→WALK 循环，悬停暂停、离开后先回 IDLE 待机再恢复散步', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.2)
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    try {
      const wrapper = mount(PetHarness)
      const vm = wrapper.vm as unknown as PetVm
      if (!vm.pet.patrolMode.value) vm.pet.togglePatrolMode()
      await nextTick()
      expect(vm.pet.patrolMode.value).toBe(true)
      const startX = vm.pet.x.value
      // 挂载后先进入 IDLE 待机（random=0.2 → 2600ms），待机期间不位移、patrolIdle 为 true。
      expect(stateOf(wrapper)).toBe('idle')
      expect(vm.pet.patrolIdle.value).toBe(true)
      await vi.advanceTimersByTimeAsync(1000)
      expect(stateOf(wrapper)).toBe('idle')
      expect(vm.pet.patrolIdle.value).toBe(true)
      expect(vm.pet.x.value).toBe(startX)

      let guard = 0
      while (vm.pet.patrolState.value !== 'walk' && guard < 400) {
        await vi.advanceTimersByTimeAsync(16)
        guard += 1
      }
      expect(stateOf(wrapper)).toBe('walk')
      expect(vm.pet.patrolIdle.value).toBe(false)
      // 起步半程转身先原地播完（约 420ms）再开始位移，避免“动画没展示角色先动了”。
      await vi.advanceTimersByTimeAsync(300)
      expect(vm.pet.x.value).toBe(startX)
      await vi.advanceTimersByTimeAsync(250)
      expect(vm.pet.x.value).not.toBe(startX)

      vm.pet.onHoverStart()
      await nextTick()
      expect(stateOf(wrapper)).toBe('idle')
      expect(vm.pet.autonomyState.value).toBe('INTERACT')
      const hoverX = vm.pet.x.value
      await vi.advanceTimersByTimeAsync(300)
      expect(vm.pet.x.value).toBe(hoverX)
      vm.pet.onHoverEnd()
      await vi.advanceTimersByTimeAsync(200)
      await nextTick()
      // 防抖结束后退出 INTERACT，先回 IDLE 待机而不是原地立刻迈步。
      expect(vm.pet.autonomyState.value).toBe('IDLE')
      expect(vm.pet.patrolIdle.value).toBe(true)
      expect(vm.pet.x.value).toBe(hoverX)
      guard = 0
      while (vm.pet.patrolState.value !== 'walk' && guard < 400) {
        await vi.advanceTimersByTimeAsync(16)
        guard += 1
      }
      expect(vm.pet.patrolIdle.value).toBe(false)
      await vi.advanceTimersByTimeAsync(300)
      expect(vm.pet.x.value).toBe(hoverX)
      await vi.advanceTimersByTimeAsync(250)
      expect(vm.pet.x.value).not.toBe(hoverX)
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

  it('行为大脑：天气/待办提醒打断自动动作并播报映射气泡；右键显式模式优先只提示气泡；到点回归安静期', async () => {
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

    // 休息模式（睡眠）中触发待办提醒：右键显式模式优先，不唤醒、不切帧，只用气泡轻提示。
    vm.pet.setActivityMode('rest', { silent: true })
    await nextTick()
    await vi.advanceTimersByTimeAsync(200)
    await nextTick()
    expect(vm.pet.behaviorState.value).toBe('paused')
    expect(vm.pet.activityMode.value).toBe('rest')
    expect(vm.pet.action.value).toBe('sleep')
    const todo = vm.pet.interruptReminder({ kind: 'reminder-todo', todoCount: 3, message: '今天还有 3 项训练待办' })
    await nextTick()
    expect(todo).toBeNull()
    expect(vm.pet.behaviorState.value).toBe('paused')
    expect(vm.pet.behaviorAction.value).not.toBe('point_tip')
    expect(vm.pet.activityMode.value).toBe('rest')
    expect(vm.pet.action.value).toBe('sleep')
    expect(wrapper.find('.bubble').text()).toContain('今天还有 3 项训练待办')
    await vi.advanceTimersByTimeAsync(4200)
    await nextTick()
    expect(vm.pet.activityMode.value).toBe('rest')
    expect(vm.pet.behaviorState.value).toBe('paused')

    // 固定帧预设同样优先：提醒只更新气泡，不替换预设帧。
    vm.pet.setActivityMode(null, { silent: true })
    vm.pet.setFramePreset('calm', { silent: true })
    await nextTick()
    const weatherInPreset = vm.pet.interruptReminder({ kind: 'reminder-weather', weather: '小雨' })
    await nextTick()
    expect(weatherInPreset).toBeNull()
    expect(vm.pet.framePreset.value).toBe('calm')
    expect(vm.pet.action.value).toBe('idle')
    expect(vm.pet.behaviorState.value).toBe('paused')
    expect(wrapper.find('.bubble').text()).toMatch(/雨|伞|湿滑|雨具/)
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

    // 继续按 50ms 推进到 1000ms 播完：自动回 idle 并进入 350ms 冷却
    for (let i = 0; i < 19; i += 1) vm.pet.tickActionFlow(50)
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

  it('固定帧预设暂停散步时，点击「散步模式」会恢复跟随状态并继续巡逻，而不是把开关关掉', async () => {
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    try {
      vi.spyOn(Math, 'random').mockReturnValue(0)
      const wrapper = mount(PetHarness)
      const vm = wrapper.vm as unknown as PetVm
      await nextTick()
      if (!vm.pet.patrolMode.value) vm.pet.togglePatrolMode()
      await nextTick()
      vm.pet.setFramePreset('calm', { silent: true })
      await nextTick()
      expect(vm.pet.framePreset.value).toBe('calm')
      await vi.advanceTimersByTimeAsync(6000)
      expect(vm.pet.patrolState.value).toBe('idle')

      // 菜单此时显示巡逻开，但固定预设压住了位移；再次点击应真正恢复散步。
      vm.pet.togglePatrolMode()
      await nextTick()
      expect(vm.pet.patrolMode.value).toBe(true)
      expect(vm.pet.framePreset.value).toBe('auto')
      const startX = vm.pet.x.value
      let sawWalking = false
      for (let i = 0; i < 60; i += 1) {
        await vi.advanceTimersByTimeAsync(100)
        if (vm.pet.patrolState.value === 'walk' || vm.pet.patrolState.value === 'turn') sawWalking = true
      }
      expect(sawWalking).toBe(true)
      expect(vm.pet.x.value).not.toBe(startX)
      wrapper.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    }
  })

  it('切换右键活动模式或固定帧预设会立即取消进行中的行动流，动作机不抢占显式模式', async () => {
    const wrapper = mount(PetHarness)
    const vm = wrapper.vm as unknown as PetVm
    await nextTick()

    // 进行中的行动流遇到「休息模式」→ 立即回 idle，画面切睡眠。
    expect(vm.pet.playAction('focus')).toBe(true)
    expect(vm.pet.actionState.value).toBe('focus')
    vm.pet.setActivityMode('rest', { silent: true })
    expect(vm.pet.actionState.value).toBe('idle')
    expect(vm.pet.activityMode.value).toBe('rest')
    expect(vm.pet.action.value).toBe('sleep')

    // 「休息模式」→「固定帧预设」也会取消残留行动流，预设帧直接接管。
    vm.pet.setActivityMode(null, { silent: true })
    await nextTick()
    expect(vm.pet.playAction('happy')).toBe(true)
    vm.pet.setFramePreset('focus', { silent: true })
    expect(vm.pet.actionState.value).toBe('idle')
    expect(vm.pet.framePreset.value).toBe('focus')
    expect(vm.pet.action.value).toBe('analyze')

    // 固定预设期间用户手动点表情仍可单次预览，播完回到预设本身，不改变模式。
    expect(vm.pet.playAction('happy')).toBe(true)
    expect(vm.pet.actionState.value).toBe('happy')
    for (let i = 0; i < 20; i += 1) vm.pet.tickActionFlow(50)
    expect(vm.pet.actionState.value).toBe('idle')
    expect(vm.pet.framePreset.value).toBe('focus')
    expect(vm.pet.action.value).toBe('analyze')
    wrapper.unmount()
  })

  it('运动休闲/休息模式中点击「散步模式」会退出活动模式并恢复可走动巡逻', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    try {
      const wrapper = mount(PetHarness)
      const vm = wrapper.vm as unknown as PetVm
      await nextTick()
      if (!vm.pet.patrolMode.value) vm.pet.togglePatrolMode()
      await nextTick()
      vm.pet.setActivityMode('rest', { silent: true })
      await nextTick()
      await vi.advanceTimersByTimeAsync(6000)
      expect(vm.pet.activityMode.value).toBe('rest')
      expect(vm.pet.patrolState.value).toBe('idle')

      vm.pet.togglePatrolMode()
      await nextTick()
      expect(vm.pet.activityMode.value).toBeNull()
      expect(vm.pet.patrolMode.value).toBe(true)
      // 退出休息后不能残留 sleep 行为指令，苏醒过渡结束应回到 idle/散步而不是再次闭眼。
      await vi.advanceTimersByTimeAsync(700)
      await nextTick()
      expect(vm.pet.action.value).not.toBe('sleep')
      expect(vm.pet.frame.value).not.toBe('sleep_pillow')
      const startX = vm.pet.x.value
      let sawWalking = false
      for (let i = 0; i < 60; i += 1) {
        await vi.advanceTimersByTimeAsync(100)
        if (vm.pet.patrolState.value === 'walk' || vm.pet.patrolState.value === 'turn') sawWalking = true
      }
      expect(sawWalking).toBe(true)
      expect(vm.pet.x.value).not.toBe(startX)
      wrapper.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    }
  })

  it('运动休闲切回散步：先原地播放起步半程转身再位移，停步时逐帧同步不截断过渡', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    try {
      const wrapper = mount(PetHarness)
      const vm = wrapper.vm as unknown as PetVm
      await nextTick()
      if (!vm.pet.patrolMode.value) vm.pet.togglePatrolMode()
      await nextTick()
      vm.pet.setActivityMode('leisure', { silent: true })
      await nextTick()
      await vi.advanceTimersByTimeAsync(600)
      expect(vm.pet.activityMode.value).toBe('leisure')
      expect(vm.pet.action.value).toBe('sport_relax')
      expect(vm.pet.patrolState.value).toBe('idle')

      vm.pet.togglePatrolMode()
      await nextTick()
      expect(vm.pet.activityMode.value).toBeNull()
      expect(vm.pet.patrolMode.value).toBe(true)

      let guard = 0
      while (vm.pet.patrolState.value !== 'walk' && guard < 400) {
        await vi.advanceTimersByTimeAsync(16)
        guard += 1
      }
      expect(vm.pet.patrolState.value).toBe('walk')
      expect(vm.pet.autonomyAction.value).toMatch(/^turn(Left|Right)$/)
      expect(vm.pet.walkFrameKey.value).toMatch(/^turn_/)
      const startX = vm.pet.x.value
      // 300ms 仍处于 3 帧原地转身过渡：帧图在变，位置不提前滑动。
      await vi.advanceTimersByTimeAsync(300)
      expect(vm.pet.x.value).toBe(startX)
      expect(vm.pet.autonomyAction.value).toMatch(/^turn(Left|Right)$/)
      // 过渡约 420ms 结束后才开始真正的散步位移。
      await vi.advanceTimersByTimeAsync(250)
      expect(vm.pet.x.value).not.toBe(startX)
      expect(vm.pet.autonomyAction.value).toMatch(/^walk(Left|Right)$/)
      wrapper.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    }
  })

  it('自然调度两次表情后进入快走和放松，手动选装不变，休息立即打断', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const width = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    const wrapper = mount(PetHarness)
    try {
      const { pet } = wrapper.vm as unknown as PetVm
      pet.setOutfit('study', { silent: true })
      const actions = new Set<string>()
      let brisk = false
      for (let i = 0; i < 400 && pet.autoExercise.value !== 'relax'; i++) {
        await vi.advanceTimersByTimeAsync(100)
        if (pet.actionState.value !== 'idle') actions.add(pet.actionState.value)
        if (pet.autoExercise.value === 'brisk') brisk = true
      }
      expect(actions.size).toBeGreaterThanOrEqual(2)
      expect(brisk).toBe(true)
      expect(pet.autoExercise.value).toBe('relax')
      expect(pet.wardrobeOutfit.value).toBe('study')
      pet.setActivityMode('rest', { silent: true })
      await nextTick()
      expect(pet.autoExercise.value).toBe('off')
      await vi.advanceTimersByTimeAsync(8000)
      expect(pet.activityMode.value).toBe('rest')
    } finally {
      wrapper.unmount()
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
    }
  })

  it('自动散步无需人工干预：IDLE 驻留→散步循环中安静期到点自动播放单次行动流，播完先回待机再散步', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    try {
      const wrapper = mount(PetHarness)
      const vm = wrapper.vm as unknown as PetVm
      await nextTick()
      const mountedAt = Date.now()
      // 新规则：挂载先进入 IDLE 驻留（random=0 → 2000ms），不再一上来就 walk。
      expect(stateOf(wrapper)).toBe('idle')
      expect(vm.pet.autonomyState.value).toBe('IDLE')
      expect(vm.pet.actionState.value).toBe('idle')

      // 等 IDLE 结束自动起步散步；自动行动流在自动巡逻的待机/散步阶段累计安静期（8–20s）。
      let guard = 0
      while (vm.pet.patrolState.value !== 'walk' && guard < 400) {
        await vi.advanceTimersByTimeAsync(16)
        guard += 1
      }
      expect(stateOf(wrapper)).toBe('walk')
      expect(vm.pet.actionState.value).toBe('idle')

      // 安静期下限 8000ms 前 1ms：仍在散步、尚未播放行动流。
      const beforeQuiet = 8000 - (Date.now() - mountedAt) - 1
      expect(beforeQuiet).toBeGreaterThan(0)
      await vi.advanceTimersByTimeAsync(beforeQuiet)
      await nextTick()
      expect(vm.pet.actionState.value).toBe('idle')
      expect(stateOf(wrapper)).toBe('walk')

      // 8000ms 到点：自动抽取并播放第一条行动流，暂停自主巡逻（INTERACT）。
      await vi.advanceTimersByTimeAsync(1)
      await nextTick()
      expect(vm.pet.actionState.value).toBe('neutral_wave')
      expect(stateOf(wrapper)).toBe('idle')
      expect(vm.pet.autonomyState.value).toBe('INTERACT')
      const xDuringAction = vm.pet.x.value
      await vi.advanceTimersByTimeAsync(300)
      expect(vm.pet.x.value).toBe(xDuringAction)

      // 渲染层按 dt 推进完单次 1000ms 行动流 → 回 idle，退出交互先回 IDLE 待机，等待后自然恢复散步。
      for (let i = 0; i < 20; i += 1) vm.pet.tickActionFlow(50)
      await nextTick()
      expect(vm.pet.actionState.value).toBe('idle')
      expect(vm.pet.autonomyState.value).toBe('IDLE')
      expect(stateOf(wrapper)).toBe('idle')
      guard = 0
      while (vm.pet.patrolState.value !== 'walk' && guard < 400) {
        await vi.advanceTimersByTimeAsync(16)
        guard += 1
      }
      expect(stateOf(wrapper)).toBe('walk')
      await vi.advanceTimersByTimeAsync(300)
      expect(vm.pet.x.value).toBe(xDuringAction)
      await vi.advanceTimersByTimeAsync(250)
      expect(vm.pet.x.value).not.toBe(xDuringAction)
      wrapper.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    }
  })

  it('自主动作安静期到点若撞上停步转身过渡，会等 3 帧转身完整播完再播放，不截断成 INTERACT', async () => {
    // pickRange 每次区间抽样消费 2 次 rng：
    // 初始 idle(0,0→2000ms)、初始 walk(0.05,0.9→6600ms 未用) → 安静期 0.25→11000ms
    // → 首次起步方向 0→左、首段散步(0.9,0→3000ms) → 回待机(0,0→2000ms)
    // → 二次起步方向 0→左、二段散步(0,0→3000ms)，其停步转身窗口约 10840–11260ms 正好覆盖安静期到点 11000ms。
    const seq = [0, 0, 0.05, 0.9, 0.25, 0, 0.9]
    vi.spyOn(Math, 'random').mockImplementation(() => (seq.length ? seq.shift()! : 0))
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    try {
      const wrapper = mount(PetHarness)
      const vm = wrapper.vm as unknown as PetVm
      const pet = vm.pet
      await nextTick()
      const mountedAt = Date.now()
      let dueSnapshot: { t: number; actionState: string; autonomyAction: string; frameKey: string; autonomyState: string; x: number } | null = null
      let actionStart: { t: number; actionState: string; turnKeys: string[]; movedDuringTurn: boolean } | null = null
      const turnKeys: string[] = []
      let turnX: number | null = null
      let movedDuringTurn = false
      for (let i = 0; i < 900; i += 1) {
        await vi.advanceTimersByTimeAsync(16)
        const t = Date.now() - mountedAt
        const actionState = pet.actionState.value
        const autonomyAction = pet.autonomyAction.value
        const frameKey = pet.autonomyFrameKey.value
        const isTurn = autonomyAction === 'turnLeft' || autonomyAction === 'turnRight'
        if (t >= 11000 && !dueSnapshot) {
          dueSnapshot = { t, actionState, autonomyAction, frameKey, autonomyState: pet.autonomyState.value, x: pet.x.value }
        }
        if (t > 10000 && actionState === 'idle' && isTurn) {
          if (!turnKeys.includes(frameKey)) turnKeys.push(frameKey)
          if (turnX === null) turnX = pet.x.value
          else if (pet.x.value !== turnX) movedDuringTurn = true
        }
        if (actionState !== 'idle') {
          actionStart = { t, actionState, turnKeys: [...turnKeys], movedDuringTurn }
          break
        }
      }
      expect(dueSnapshot).not.toBeNull()
      // 安静期到点 11000ms：正处于停步半程转身中，自主动作被顺延而不是把 FSM 压成 INTERACT。
      expect(dueSnapshot!.t).toBeGreaterThanOrEqual(11000)
      expect(dueSnapshot!.t).toBeLessThan(11280)
      expect(dueSnapshot!.actionState).toBe('idle')
      expect(dueSnapshot!.autonomyAction).toBe('turnRight')
      expect(dueSnapshot!.autonomyState).toBe('IDLE')
      // 停步转身 3 帧完整播放、原地 x 不变，之后才进入自主动作。
      expect(actionStart).not.toBeNull()
      expect(actionStart!.t).toBeGreaterThanOrEqual(11280)
      expect(actionStart!.actionState).not.toBe('idle')
      expect(actionStart!.turnKeys).toEqual(['turn_l2r_1', 'turn_l2r_2', 'turn_l2r_3'])
      expect(actionStart!.movedDuringTurn).toBe(false)
      wrapper.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    }
  })

  it('「散步循环」帧预设保留自主动作；显式固定演示预设（专注等）暂停自主动作', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    try {
      // 1) 散步循环预设与自动模式共用巡逻：安静期到点仍自动播放行动流（旧实现会因 framePreset !== 'auto' 永久停摆）。
      const wrapper = mount(PetHarness)
      const vm = wrapper.vm as unknown as PetVm
      await nextTick()
      vm.pet.setFramePreset('walking', { silent: true })
      await nextTick()
      expect(vm.pet.framePreset.value).toBe('walking')
      expect(vm.pet.patrolMode.value).toBe(true)
      await vi.advanceTimersByTimeAsync(8000)
      await nextTick()
      expect(vm.pet.actionState.value).toBe('neutral_wave')
      wrapper.unmount()

      // 2) 显式固定演示预设（专注）：不参与自动散步自主动作。
      const wrapper2 = mount(PetHarness)
      const vm2 = wrapper2.vm as unknown as PetVm
      await nextTick()
      vm2.pet.setFramePreset('focus', { silent: true })
      await nextTick()
      await vi.advanceTimersByTimeAsync(30000)
      await nextTick()
      expect(vm2.pet.actionState.value).toBe('idle')
      wrapper2.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    }
  })
})
