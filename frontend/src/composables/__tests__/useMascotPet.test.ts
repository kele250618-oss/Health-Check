import { ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMascotPet, type MascotPetOptions } from '@/composables/useMascotPet'
import {
  ASSISTANT_ACCESSORIES_STORAGE_KEY,
  ASSISTANT_HIDDEN_STORAGE_KEY,
  ASSISTANT_OUTFIT_STORAGE_KEY,
  ASSISTANT_PATROL_STORAGE_KEY,
  assistantOutfit,
} from '@/utils/assistantWardrobe'

type SetupOptions = Partial<MascotPetOptions> & { width?: number; height?: number }

function setup(options: SetupOptions = {}) {
  const viewport = ref({ width: options.width ?? 1440, height: options.height ?? 900 })
  const size = ref({ width: 96, height: 96 })
  const paused = ref(false)
  const thinking = ref(false)
  const reduced = ref(false)
  const pet = useMascotPet({
    viewport,
    size,
    paused: () => paused.value,
    thinking: () => thinking.value,
    reducedMotion: () => reduced.value,
    sidebarRight: () => 0,
    speed: 64,
    sleepAfterMs: 5000,
    patCooldownMs: 4000,
    patBubbleMs: 2600,
    ...options,
  })
  return { viewport, size, paused, thinking, reduced, pet }
}

function usePetTimers() {
  vi.useFakeTimers({
    now: new Date('2026-12-30T10:00:00'),
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'],
  })
}

describe('useMascotPet 桌宠状态机与约束巡逻', () => {
  let active: ReturnType<typeof setup> | null = null

  beforeEach(() => {
    window.localStorage.clear()
    usePetTimers()
  })

  afterEach(() => {
    active?.pet.dispose()
    active = null
    vi.useRealTimers()
    window.localStorage.clear()
  })

  it('宽屏默认在安全停靠栏内散步，帧/坐标始终在轨道内且脚底基线不跳动', async () => {
    active = setup({ width: 1440, height: 900, random: () => 0.5 })
    const { pet } = active
    // 轨道：minX=max(12, 0+12)=12，maxX=1440-96-12=1332，y=900-96-8=796
    expect(pet.patrolMode.value).toBe(true)
    expect(pet.walking.value).toBe(true)
    expect(pet.state.value).toBe('walk')
    expect(pet.track.value).toEqual({ left: 12, right: 1332, y: 796 })
    expect(pet.patrolBounds.value).toEqual({ minX: 12, maxX: 1332, trackWidth: 1320, sidebarRight: 0 })
    expect(pet.x.value).toBe(1332)
    expect(pet.y.value).toBe(796)
    expect(pet.direction.value).toBe(-1)

    await vi.advanceTimersByTimeAsync(600)
    expect(pet.x.value).toBeLessThan(1332)
    expect(pet.x.value).toBeGreaterThanOrEqual(12)
    expect(pet.y.value).toBe(796)
    expect(pet.state.value).toBe('walk')
    expect(pet.patrolState.value).toBe('walk')
    expect(pet.walkFrameKey.value).toMatch(/^walk_l_[123]$/)
    expect(pet.walkFrameKey.value).not.toMatch(/bump_|turn_/)

    await vi.advanceTimersByTimeAsync(3000)
    expect(pet.x.value).toBeGreaterThanOrEqual(12)
    expect(pet.x.value).toBeLessThanOrEqual(1332)
    expect(pet.y.value).toBe(796)
  })

  it('窄屏默认安全停靠（不自动散步）；显式开启后仍受安全停靠栏约束', async () => {
    active = setup({ width: 1024, height: 768 })
    const { pet } = active
    expect(pet.patrolMode.value).toBe(false)
    expect(pet.walking.value).toBe(false)
    expect(pet.state.value).toBe('idle')
    const initialX = pet.x.value
    await vi.advanceTimersByTimeAsync(1200)
    expect(pet.x.value).toBe(initialX)

    pet.togglePatrol()
    expect(pet.patrolPreference.value).toBe(true)
    expect(window.localStorage.getItem(ASSISTANT_PATROL_STORAGE_KEY)).toBe('on')
    expect(pet.patrolMode.value).toBe(true)
    expect(pet.walking.value).toBe(true)
    // 1024-96-12=916，y=768-96-8=664
    await vi.advanceTimersByTimeAsync(500)
    expect(pet.x.value).toBeLessThanOrEqual(916)
    expect(pet.x.value).toBeGreaterThanOrEqual(12)
    expect(pet.y.value).toBe(664)
  })

  it('悬停/拖动/抽屉暂停散步，恢复后从原位置继续；思考态暂停并显示 thinking', async () => {
    active = setup({ width: 1440, height: 900 })
    const { pet, paused, thinking } = active
    await vi.advanceTimersByTimeAsync(300)
    expect(pet.walking.value).toBe(true)
    const beforePause = pet.x.value

    paused.value = true // 抽屉打开/拖动/悬停统一由组件 paused 提供
    await vi.advanceTimersByTimeAsync(0)
    expect(pet.walking.value).toBe(false)
    expect(pet.state.value).toBe('idle')
    await vi.advanceTimersByTimeAsync(1000)
    expect(pet.x.value).toBe(beforePause)

    paused.value = false
    await vi.advanceTimersByTimeAsync(300)
    expect(pet.walking.value).toBe(true)
    expect(pet.x.value).toBeLessThan(beforePause)

    thinking.value = true
    await vi.advanceTimersByTimeAsync(0)
    expect(pet.walking.value).toBe(false)
    expect(pet.state.value).toBe('thinking')
    const thinkingX = pet.x.value
    await vi.advanceTimersByTimeAsync(800)
    expect(pet.x.value).toBe(thinkingX)
    thinking.value = false
    await vi.advanceTimersByTimeAsync(200)
    expect(pet.state.value).toBe('walk')
  })

  it('prefers-reduced-motion 下即使显式开启散步也保持 idle 不主动位移；恢复后可继续', async () => {
    active = setup({ width: 1440, height: 900, random: () => 0.5 })
    const { pet, reduced } = active
    reduced.value = true
    await vi.advanceTimersByTimeAsync(0)
    expect(pet.reducedMotion.value).toBe(true)
    expect(pet.patrolMode.value).toBe(false)
    expect(pet.walking.value).toBe(false)
    const x = pet.x.value
    await vi.advanceTimersByTimeAsync(2000)
    expect(pet.x.value).toBe(x)

    pet.togglePatrol()
    expect(pet.patrolPreference.value).toBe(true)
    expect(window.localStorage.getItem(ASSISTANT_PATROL_STORAGE_KEY)).toBe('on')
    expect(pet.patrolMode.value).toBe(true)
    expect(pet.autoCollapseSuppressed.value).toBe(true)
    // 减少动态效果：不主动位移，也不播放转身/步态
    expect(pet.walking.value).toBe(false)
    expect(pet.patrolState.value).toBe('idle')
    await vi.advanceTimersByTimeAsync(2000)
    expect(pet.x.value).toBe(x)

    reduced.value = false
    await vi.advanceTimersByTimeAsync(500)
    expect(pet.walking.value).toBe(true)
    expect(pet.x.value).not.toBe(x)

    pet.togglePatrol()
    expect(pet.patrolPreference.value).toBe(false)
    expect(pet.patrolMode.value).toBe(false)
    expect(window.localStorage.getItem(ASSISTANT_PATROL_STORAGE_KEY)).toBe('off')
  })

  it('换装与配饰开关持久化，非法套装回退运动装', async () => {
    active = setup({ width: 1440, height: 900 })
    const { pet } = active
    expect(pet.outfit.value).toBe('default-sport')
    expect(pet.accessoriesEnabled.value).toBe(true)

    pet.setOutfit('training')
    expect(pet.outfit.value).toBe('training')
    expect(pet.outfitConfig.value.label).toBe('训练装')
    expect(window.localStorage.getItem(ASSISTANT_OUTFIT_STORAGE_KEY)).toBe('training')

    pet.setOutfit('unknown-outfit')
    expect(pet.outfit.value).toBe('default-sport')
    expect(window.localStorage.getItem(ASSISTANT_OUTFIT_STORAGE_KEY)).toBe('default-sport')

    pet.toggleAccessories()
    expect(pet.accessoriesEnabled.value).toBe(false)
    expect(window.localStorage.getItem(ASSISTANT_ACCESSORIES_STORAGE_KEY)).toBe('off')
    pet.toggleAccessories()
    expect(pet.accessoriesEnabled.value).toBe(true)
    expect(window.localStorage.getItem(ASSISTANT_ACCESSORIES_STORAGE_KEY)).toBe('on')
  })

  it('读取已持久化的套装/配饰/散步/隐藏偏好', () => {
    window.localStorage.setItem(ASSISTANT_OUTFIT_STORAGE_KEY, 'review')
    window.localStorage.setItem(ASSISTANT_ACCESSORIES_STORAGE_KEY, 'off')
    window.localStorage.setItem(ASSISTANT_PATROL_STORAGE_KEY, 'off')
    window.localStorage.setItem(ASSISTANT_HIDDEN_STORAGE_KEY, '1')
    active = setup({ width: 1440, height: 900 })
    const { pet } = active
    expect(pet.outfit.value).toBe('review')
    expect(pet.accessoriesEnabled.value).toBe(false)
    expect(pet.patrolPreference.value).toBe(false)
    expect(pet.patrolMode.value).toBe(false)
    expect(pet.hidden.value).toBe(true)
    expect(pet.walking.value).toBe(false)
  })

  it('自动和手动散步均不自动归边；关闭后恢复自动归边抑制解除', async () => {
    active = setup({ width: 1440, height: 900 })
    const { pet } = active
    // 自动模式不受空闲归边计时打断
    expect(pet.patrolPreference.value).toBeNull()
    expect(pet.patrolMode.value).toBe(true)
    expect(pet.autoCollapseSuppressed.value).toBe(true)

    pet.togglePatrol()
    expect(pet.patrolPreference.value).toBe(false)
    expect(pet.patrolMode.value).toBe(false)
    expect(pet.autoCollapseSuppressed.value).toBe(false)

    pet.togglePatrol()
    expect(pet.patrolPreference.value).toBe(true)
    expect(pet.patrolMode.value).toBe(true)
    expect(pet.autoCollapseSuppressed.value).toBe(true)
    expect(window.localStorage.getItem(ASSISTANT_PATROL_STORAGE_KEY)).toBe('on')
  })

  it('点击退出散步只暂停本次会话，不覆盖持久化偏好；菜单 togglePatrol 可直接重新开启', async () => {
    active = setup({ width: 1440, height: 900 })
    const { pet } = active
    expect(pet.patrolMode.value).toBe(true)
    expect(pet.patrolPreference.value).toBeNull()
    pet.dismissPatrolForSession()
    expect(pet.patrolMode.value).toBe(false)
    expect(pet.walking.value).toBe(false)
    expect(pet.patrolPreference.value).toBeNull()
    expect(window.localStorage.getItem(ASSISTANT_PATROL_STORAGE_KEY)).toBeNull()

    // 菜单当前显示“关”；点一次应恢复散步并持久化 on，而不是再次写成 off。
    pet.togglePatrol()
    expect(pet.patrolMode.value).toBe(true)
    expect(pet.walking.value).toBe(true)
    expect(pet.patrolPreference.value).toBe(true)
    expect(window.localStorage.getItem(ASSISTANT_PATROL_STORAGE_KEY)).toBe('on')

    // 显式偏好 on 时点击退出同样不改写存储：模拟刷新重新初始化后仍自动散步。
    pet.dismissPatrolForSession()
    expect(pet.patrolMode.value).toBe(false)
    expect(window.localStorage.getItem(ASSISTANT_PATROL_STORAGE_KEY)).toBe('on')
    active.pet.dispose()
    active = setup({ width: 1440, height: 900 })
    expect(active.pet.patrolPreference.value).toBe(true)
    expect(active.pet.patrolMode.value).toBe(true)
  })

  it('隐藏/恢复：隐藏时停止散步并持久化，恢复后回到停靠栏继续', async () => {
    active = setup({ width: 1440, height: 900 })
    const { pet } = active
    await vi.advanceTimersByTimeAsync(300)
    pet.hide()
    await vi.advanceTimersByTimeAsync(0)
    expect(pet.hidden.value).toBe(true)
    expect(pet.patrolMode.value).toBe(false)
    expect(pet.walking.value).toBe(false)
    expect(window.localStorage.getItem(ASSISTANT_HIDDEN_STORAGE_KEY)).toBe('1')
    const hiddenX = pet.x.value
    await vi.advanceTimersByTimeAsync(800)
    expect(pet.x.value).toBe(hiddenX)

    pet.show()
    await vi.advanceTimersByTimeAsync(0)
    expect(pet.hidden.value).toBe(false)
    expect(window.localStorage.getItem(ASSISTANT_HIDDEN_STORAGE_KEY)).toBeNull()
    expect(pet.patrolMode.value).toBe(true)
    expect(pet.walking.value).toBe(true)
    await vi.advanceTimersByTimeAsync(400)
    expect(pet.x.value).not.toBe(hiddenX)
  })

  it('摸摸头：react → happy → idle，气泡冷却内不重复弹出、到期后再次允许', async () => {
    active = setup({ width: 1024, height: 768 })
    const { pet } = active
    expect(pet.state.value).toBe('idle')
    const first = pet.pat()
    expect(first.shown).toBe(true)
    expect(first.text.length).toBeGreaterThan(0)
    expect(pet.state.value).toBe('react')
    expect(pet.patBubbleVisible.value).toBe(true)
    expect(pet.patBubbleText.value).toBe(first.text)
    expect(assistantOutfit('default-sport').label).toBe('运动装')

    await vi.advanceTimersByTimeAsync(900)
    expect(pet.state.value).toBe('happy')
    await vi.advanceTimersByTimeAsync(1600)
    expect(pet.state.value).toBe('idle')
    await vi.advanceTimersByTimeAsync(100)
    // t=2600：气泡自动收起
    expect(pet.patBubbleVisible.value).toBe(false)

    // t=2700，仍在 4 秒冷却内：表情仍反馈，但不重复弹气泡
    const second = pet.pat()
    expect(second.shown).toBe(false)
    expect(pet.state.value).toBe('react')
    expect(pet.patBubbleVisible.value).toBe(false)

    await vi.advanceTimersByTimeAsync(2000) // t≈4700，冷却已过
    const third = pet.pat()
    expect(third.shown).toBe(true)
    expect(pet.patBubbleVisible.value).toBe(true)
    expect(third.text).not.toBe(first.text)
  })

  it('无互动空闲超时进入 sleep，任意互动唤醒；散步中不睡眠', async () => {
    active = setup({ width: 1024, height: 768, sleepAfterMs: 5000 })
    const { pet } = active
    expect(pet.state.value).toBe('idle')
    await vi.advanceTimersByTimeAsync(5000)
    expect(pet.state.value).toBe('sleep')
    pet.touch()
    expect(pet.state.value).toBe('idle')

    active.pet.dispose()
    active = setup({ width: 1440, height: 900, sleepAfterMs: 5000, random: () => 0.1 })
    await vi.advanceTimersByTimeAsync(8000)
    expect(active.pet.patrolMode.value).toBe(true)
    expect(active.pet.patrolState.value).toBe('walk')
    expect(active.pet.patrolIdleRemainingMs.value).toBe(0)
    await vi.advanceTimersByTimeAsync(1500)
    expect(active.pet.state.value).toBe('walk')
    expect(active.pet.patrolState.value).toBe('walk')
  })

  it('触边立即停步：540ms 四段碰边转身期间 x/vx 不变、朝向不翻，结束后反向继续且不越界', async () => {
    // 轨道宽 120（minX=12, maxX=132）：x=55 朝右、random=1 → 步距 78 被钳到边界 132（剩余 77px）
    active = setup({ width: 240, height: 900, speed: 64, random: () => 1 })
    const { pet } = active
    pet.togglePatrol()
    expect(pet.patrolMode.value).toBe(true)
    expect(pet.patrolBounds.value).toEqual({ minX: 12, maxX: 132, trackWidth: 120, sidebarRight: 0 })
    pet.setPatrolAnchor(55)
    await vi.advanceTimersByTimeAsync(0)
    expect(pet.x.value).toBe(55)
    expect(pet.direction.value).toBe(1)

    // 77px 经 180ms ease-out 起步 + 近边界 36px 减速至 35% 后触右边界
    let elapsedToTurn = 0
    while (!pet.turnPause.value && elapsedToTurn < 4000) {
      await vi.advanceTimersByTimeAsync(16)
      elapsedToTurn += 16
    }
    expect(pet.turnPause.value).toBe(true)
    expect(pet.x.value).toBe(132)
    expect(pet.direction.value).toBe(1)
    expect(pet.patrolState.value).toBe('turn')
    expect(pet.walkFrameKey.value).toBe('bump_r_brake')
    expect(pet.y.value).toBe(796)
    const xDuringTurn = pet.x.value

    // 约 +200ms（turn≈200..216ms）：进入 130ms 的 bump_r_pivot 段，期间 x 不变、不翻面
    await vi.advanceTimersByTimeAsync(200)
    expect(pet.turnPause.value).toBe(true)
    expect(pet.x.value).toBe(xDuringTurn)
    expect(pet.direction.value).toBe(1)
    expect(pet.walkFrameKey.value).toBe('bump_r_pivot')

    // 继续 140ms（turn≈340..356ms）：进入 110ms 的 turn_front 段，仍不位移
    await vi.advanceTimersByTimeAsync(140)
    expect(pet.patrolState.value).toBe('turn')
    expect(pet.walkFrameKey.value).toBe('turn_front')
    expect(pet.x.value).toBe(xDuringTurn)

    // 再 250ms（转身总时长 540ms 已满）：翻面朝左开始行走，脚底基线不变
    await vi.advanceTimersByTimeAsync(250)
    expect(pet.turnPause.value).toBe(false)
    expect(pet.direction.value).toBe(-1)
    expect(pet.patrolState.value).toBe('walk')
    expect(pet.walkFrameKey.value).toMatch(/^walk_l_[123]$/)
    expect(pet.x.value).toBeLessThan(132)
    expect(pet.y.value).toBe(796)
  })

  it('安全停靠栏左边界随侧栏宽度更新并按公式留 12px 安全边距；窄屏忽略侧栏', async () => {
    active = setup({ width: 1440, height: 900, random: () => 0.5 })
    const { pet } = active
    pet.refreshBounds(260)
    // minX = max(12, 260 + 12) = 272
    expect(pet.track.value.left).toBe(272)
    expect(pet.patrolBounds.value).toEqual({ minX: 272, maxX: 1332, trackWidth: 1060, sidebarRight: 260 })
    await vi.advanceTimersByTimeAsync(100)
    expect(pet.x.value).toBeGreaterThanOrEqual(272)
    // 缩小窗口：位置被钳制回新轨道内
    active.viewport.value = { width: 1000, height: 700 }
    pet.refreshBounds(260)
    await vi.advanceTimersByTimeAsync(0)
    expect(pet.track.value.right).toBe(1000 - 96 - 12)
    expect(pet.x.value).toBeLessThanOrEqual(1000 - 96 - 12)
    expect(pet.x.value).toBeGreaterThanOrEqual(272)
    expect(pet.y.value).toBe(700 - 96 - 8)
    // 窄屏 <768：即使缓存过侧栏宽度，sidebarRight 也按 0 处理 → minX=12
    active.viewport.value = { width: 720, height: 700 }
    pet.refreshBounds(260)
    await vi.advanceTimersByTimeAsync(0)
    expect(pet.patrolBounds.value.sidebarRight).toBe(0)
    expect(pet.track.value.left).toBe(12)
    expect(pet.track.value.right).toBe(720 - 96 - 12)
    expect(pet.y.value).toBe(700 - 96 - 8)
  })

  it('巡逻支持被拖到任意高度悬浮：保留落点高度继续水平散步，贴底时仍吸附回默认停靠栏', async () => {
    active = setup({ width: 1440, height: 900, random: () => 0.5 })
    const { pet } = active
    const bottomY = 900 - 96 - 8
    expect(pet.patrolAtBottom?.value).toBe(true)
    expect(pet.y.value).toBe(bottomY)

    pet.setPatrolAnchor(400, 220)
    await vi.advanceTimersByTimeAsync(0)
    expect(pet.y.value).toBe(220)
    expect(pet.track.value.y).toBe(220)
    expect(pet.patrolAtBottom?.value).toBe(false)
    await vi.advanceTimersByTimeAsync(1200)
    expect(pet.y.value).toBe(220)
    expect(pet.x.value).not.toBe(400)

    // 落在默认底部停靠线附近（±24px 内）→ 重新吸附到底部停靠栏
    pet.setPatrolAnchor(400, bottomY - 10)
    await vi.advanceTimersByTimeAsync(0)
    expect(pet.y.value).toBe(bottomY)
    expect(pet.track.value.y).toBe(bottomY)
    expect(pet.patrolAtBottom?.value).toBe(true)
  })
})
