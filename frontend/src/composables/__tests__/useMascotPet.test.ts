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
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'],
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

  it('宽屏默认在自由高度待机-散步循环：IDLE 等待 2–5s 后起步，帧/坐标始终在轨道内且脚底基线不跳动', async () => {
    active = setup({ width: 1440, height: 900, random: () => 0.5 })
    const { pet } = active
    // 轨道：minX=max(12, 0+12)=12，maxX=1440-96-12=1332；默认自由高度 y=466（不锁死底部停靠栏）
    expect(pet.patrolMode.value).toBe(true)
    expect(pet.walking.value).toBe(true)
    // 自主行为：先进入 IDLE 随机等待（random=0.5 → 2000+3000*0.5=3500ms），期间不位移
    expect(pet.state.value).toBe('idle')
    expect(pet.autonomyState.value).toBe('IDLE')
    expect(pet.track.value).toEqual({ left: 12, right: 1332, y: 466 })
    expect(pet.patrolBounds.value).toEqual({ minX: 12, maxX: 1332, trackWidth: 1320, sidebarRight: 0 })
    expect(pet.x.value).toBe(1332)
    expect(pet.y.value).toBe(466)

    await vi.advanceTimersByTimeAsync(600)
    expect(pet.x.value).toBe(1332)
    expect(pet.state.value).toBe('idle')
    expect(pet.patrolIdleRemainingMs.value).toBeGreaterThan(2000)
    expect(pet.patrolIdleRemainingMs.value).toBeLessThanOrEqual(3500)

    // 3500ms 起步：随机方向朝右(+1)但已贴右边界 → 直接朝轨道内侧(-1)起步，避免朝墙迈步后瞬间切 TURN 闪烁
    await vi.advanceTimersByTimeAsync(3000)
    expect(pet.autonomyState.value).toBe('WALK_LEFT')
    expect(pet.turnPause.value).toBe(false)
    expect(pet.direction.value).toBe(-1)
    expect(pet.patrolState.value).toBe('walk')
    // 起步先走 3 帧半程转身过渡（正面 → 3/4 左 → 左侧身），不再从正面待机硬切侧身走路
    expect(pet.autonomyAction.value).toBe('turnLeft')
    expect(pet.walkFrameKey.value).toBe('turn_r2l_3')
    const startedX = pet.x.value
    expect(startedX).toBeLessThanOrEqual(1332)
    expect(startedX).toBeGreaterThanOrEqual(12)
    await vi.advanceTimersByTimeAsync(1000)
    expect(pet.x.value).toBeLessThan(startedX)
    expect(pet.x.value).toBeGreaterThanOrEqual(12)
    expect(pet.y.value).toBe(466)
    expect(pet.walkFrameKey.value).toMatch(/^walk_l_[1-4]$/)
    expect(pet.walkFrameKey.value).not.toMatch(/bump_|turn_/)

    // 散步时长 3–7s（random=0.5 → 5000ms）从原地转身完成后开始计，结束后先播 3 帧停步转身过渡再回 idle 待机
    await vi.advanceTimersByTimeAsync(4400)
    expect(pet.autonomyState.value).toBe('IDLE')
    expect(pet.state.value).toBe('idle')
    expect(pet.patrolState.value).toBe('idle')
    expect(pet.autonomyAction.value).toBe('turnRight')
    expect(pet.walkFrameKey.value).toBe('turn_l2r_1')
    expect(pet.x.value).toBeGreaterThanOrEqual(12)
    expect(pet.x.value).toBeLessThanOrEqual(1332)
    expect(pet.y.value).toBe(466)
    // 停步转身过渡完整播放约 420ms，不会被每帧外部状态同步截断
    await vi.advanceTimersByTimeAsync(200)
    expect(pet.autonomyAction.value).toBe('turnRight')
    expect(pet.walkFrameKey.value).toBe('turn_l2r_2')
    await vi.advanceTimersByTimeAsync(300)
    expect(pet.autonomyAction.value).toBe('idle')
    expect(pet.walkFrameKey.value).toBe('idle_1')
  })

  it('窄屏默认不自动散步；显式开启后在自由高度范围内自主散步', async () => {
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
    // 1024-96-12=916；默认自由高度 y=390
    await vi.advanceTimersByTimeAsync(500)
    expect(pet.x.value).toBeLessThanOrEqual(916)
    expect(pet.x.value).toBeGreaterThanOrEqual(12)
    expect(pet.y.value).toBe(390)
  })

  it('悬停/拖动/抽屉进入 INTERACT 暂停巡逻并冻结计时，关闭后回 IDLE 重新等待；思考态暂停并显示 thinking', async () => {
    active = setup({ width: 1440, height: 900, random: () => 0.5 })
    const { pet, paused, thinking } = active
    await vi.advanceTimersByTimeAsync(300)
    expect(pet.walking.value).toBe(true)
    const beforePause = pet.x.value

    paused.value = true // 抽屉打开/拖动/悬停统一由组件 paused 提供
    await vi.advanceTimersByTimeAsync(0)
    expect(pet.walking.value).toBe(false)
    expect(pet.autonomyState.value).toBe('INTERACT')
    expect(pet.state.value).toBe('idle')
    await vi.advanceTimersByTimeAsync(1000)
    expect(pet.x.value).toBe(beforePause)
    expect(pet.autonomyState.value).toBe('INTERACT')

    // 交互关闭：回 IDLE 重新随机等待（3500ms），不瞬移、不强制回侧边栏
    paused.value = false
    await vi.advanceTimersByTimeAsync(300)
    expect(pet.walking.value).toBe(true)
    expect(pet.autonomyState.value).toBe('IDLE')
    expect(pet.x.value).toBe(beforePause)
    // IDLE 等待结束：已贴右边界，随机朝右被收敛为直接朝内侧 WALK_LEFT，不原地触发 TURN 闪烁
    await vi.advanceTimersByTimeAsync(3600)
    expect(pet.turnPause.value).toBe(false)
    expect(pet.autonomyState.value).toBe('WALK_LEFT')
    expect(pet.patrolState.value).toBe('walk')
    expect(pet.direction.value).toBe(-1)
    expect(pet.walkFrameKey.value).toMatch(/^(?:walk_l_[1-4]|turn_r2l_[3-5])$/)
    const walkStartX = pet.x.value
    await vi.advanceTimersByTimeAsync(400)
    expect(pet.x.value).toBeLessThan(walkStartX)
    expect(pet.walkFrameKey.value).toMatch(/^walk_l_[1-4]$/)

    thinking.value = true
    await vi.advanceTimersByTimeAsync(0)
    expect(pet.walking.value).toBe(false)
    expect(pet.state.value).toBe('thinking')
    const thinkingX = pet.x.value
    await vi.advanceTimersByTimeAsync(800)
    expect(pet.x.value).toBe(thinkingX)
    thinking.value = false
    await vi.advanceTimersByTimeAsync(3600)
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
    // 恢复后先回 IDLE 等待（3500ms），再触边转身反向散步
    expect(pet.x.value).toBe(x)
    await vi.advanceTimersByTimeAsync(3600)
    await vi.advanceTimersByTimeAsync(700)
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

  it('隐藏/恢复：隐藏时停止散步并持久化，恢复后回到当前自由高度继续', async () => {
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
    // 恢复后先回 IDLE 等待（3500ms）再起步，不瞬移
    await vi.advanceTimersByTimeAsync(400)
    expect(pet.x.value).toBe(hiddenX)
    await vi.advanceTimersByTimeAsync(3600)
    await vi.advanceTimersByTimeAsync(1000)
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
    // random=0.1：IDLE 等待 2300ms + 散步 3400ms + IDLE 2300ms 循环
    await vi.advanceTimersByTimeAsync(8600)
    expect(active.pet.patrolMode.value).toBe(true)
    expect(active.pet.patrolState.value).toBe('walk')
    expect(active.pet.patrolIdleRemainingMs.value).toBe(0)
    await vi.advanceTimersByTimeAsync(1500)
    expect(active.pet.state.value).toBe('walk')
    expect(active.pet.patrolState.value).toBe('walk')
  })

  it('触边立即停步：IDLE 等待后起步，720ms 五帧转身期间 x/vx 不变、朝向不翻，结束后反向继续且不越界', async () => {
    // 轨道宽 120（minX=12, maxX=132）：从 x=55 朝右出发（random=1 → IDLE 5000ms 后方向 +1），剩余 77px 触右边界
    active = setup({ width: 240, height: 900, speed: 64, random: () => 1 })
    const { pet } = active
    pet.togglePatrol()
    expect(pet.patrolMode.value).toBe(true)
    expect(pet.patrolBounds.value).toEqual({ minX: 12, maxX: 132, trackWidth: 120, sidebarRight: 0 })
    pet.setPatrolAnchor(55)
    await vi.advanceTimersByTimeAsync(0)
    expect(pet.x.value).toBe(55)
    expect(pet.autonomyState.value).toBe('IDLE')

    // IDLE 随机等待（5000ms）后起步：77px 经 180ms ease-out 起步 + 近边界 36px 减速至 35% 后触右边界
    let elapsedToTurn = 0
    while (!pet.turnPause.value && elapsedToTurn < 12000) {
      await vi.advanceTimersByTimeAsync(16)
      elapsedToTurn += 16
    }
    expect(elapsedToTurn).toBeGreaterThanOrEqual(5000)
    expect(elapsedToTurn).toBeLessThan(7500)
    expect(pet.turnPause.value).toBe(true)
    expect(pet.x.value).toBe(132)
    expect(pet.direction.value).toBe(1)
    expect(pet.patrolState.value).toBe('turn')
    expect(pet.walkFrameKey.value).toBe('turn_r2l_1')
    expect(pet.y.value).toBe(466)
    const xDuringTurn = pet.x.value

    // +160ms：进入第 2 帧（逐帧时长 160/140/120/140/160ms），期间 x 不变、不翻面
    await vi.advanceTimersByTimeAsync(160)
    expect(pet.turnPause.value).toBe(true)
    expect(pet.x.value).toBe(xDuringTurn)
    expect(pet.direction.value).toBe(1)
    expect(pet.walkFrameKey.value).toBe('turn_r2l_2')

    // +140ms（turn≈300ms）：进入第 3 帧正面，仍不位移
    await vi.advanceTimersByTimeAsync(140)
    expect(pet.patrolState.value).toBe('turn')
    expect(pet.walkFrameKey.value).toBe('turn_r2l_3')
    expect(pet.x.value).toBe(xDuringTurn)

    // 再 +460ms（转身总时长 720ms 已满）：翻面朝左开始行走，脚底基线不变
    await vi.advanceTimersByTimeAsync(460)
    expect(pet.turnPause.value).toBe(false)
    expect(pet.direction.value).toBe(-1)
    expect(pet.patrolState.value).toBe('walk')
    expect(pet.walkFrameKey.value).toMatch(/^walk_l_[1-4]$/)
    expect(pet.x.value).toBeLessThan(132)
    expect(pet.y.value).toBe(466)
  })

  it('自由移动轨道左边界随侧栏宽度更新并按公式留 12px 安全边距；窄屏忽略侧栏且高度不锁底', async () => {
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
    expect(pet.y.value).toBe(350)
    // 窄屏 <768：即使缓存过侧栏宽度，sidebarRight 也按 0 处理 → minX=12
    active.viewport.value = { width: 720, height: 700 }
    pet.refreshBounds(260)
    await vi.advanceTimersByTimeAsync(0)
    expect(pet.patrolBounds.value.sidebarRight).toBe(0)
    expect(pet.track.value.left).toBe(12)
    expect(pet.track.value.right).toBe(720 - 96 - 12)
    expect(pet.y.value).toBe(350)
  })

  it('拖拽进入 DRAG 冻结步频；松手先回 IDLE、保持松手 x 并 180ms 平滑吸附当前巡逻高度线（不强制回侧边栏）', async () => {
    active = setup({ width: 1440, height: 900, random: () => 0.5 })
    const { pet } = active
    const railY = 466
    expect(pet.patrolAtBottom?.value).toBe(false)
    expect(pet.y.value).toBe(railY)
    expect(pet.autonomyState.value).toBe('IDLE')

    // 模拟拖拽：beginDrag 立即进入 DRAG，期间不发生位移/步频推进
    pet.beginDrag()
    expect(pet.autonomyState.value).toBe('DRAG')
    const draggedX = pet.x.value
    const draggedFrame = pet.walkFrameKey.value
    await vi.advanceTimersByTimeAsync(400)
    expect(pet.x.value).toBe(draggedX)
    expect(pet.walkFrameKey.value).toBe(draggedFrame)
    expect(pet.walkFrameKey.value).not.toMatch(/^walk_/)
    // 拖拽移动中 moveDrag 只同步位置（不推进速度/步频/动画帧）
    pet.moveDrag(360, 260)
    expect(pet.autonomyState.value).toBe('DRAG')
    expect(pet.x.value).toBe(360)
    expect(pet.y.value).toBe(260)
    expect(pet.walkFrameKey.value).toBe(draggedFrame)
    expect(pet.getAutonomySnapshot()?.motion.vx).toBe(0)

    // 松手：保持落点 x=400、y=220，先回 IDLE，再 cubic ease-out 吸附到当前巡逻高度线 466（不吸回页面底部）
    pet.endDrag(400, 220, { snapToGround: true })
    expect(pet.autonomyState.value).toBe('IDLE')
    expect(pet.x.value).toBe(400)
    expect(pet.y.value).toBe(220)
    expect(pet.patrolAtBottom?.value).toBe(false)
    await vi.advanceTimersByTimeAsync(96)
    expect(pet.y.value).toBeGreaterThan(220)
    expect(pet.y.value).toBeLessThan(railY)
    await vi.advanceTimersByTimeAsync(160)
    expect(pet.y.value).toBe(railY)
    expect(pet.track.value.y).toBe(railY)
    expect(pet.patrolAtBottom?.value).toBe(false)
    // x 保持在松手位置（不强制回侧边栏），IDLE 等待结束后才自行起步
    expect(pet.x.value).toBe(400)
    await vi.advanceTimersByTimeAsync(5000)
    expect(pet.x.value).not.toBe(400)
  })

  it('通过自由锚点直接结束拖拽后，悬停仍能暂停散步', async () => {
    active = setup({ width: 1440, height: 900, random: () => 0.5 })
    const { pet, paused } = active
    pet.beginDrag()
    pet.moveDrag(420, 260)
    pet.setPatrolAnchor(420, 260)
    await vi.advanceTimersByTimeAsync(4200)
    expect(pet.x.value).not.toBe(420)
    paused.value = true
    const heldX = pet.x.value
    await vi.advanceTimersByTimeAsync(400)
    expect(pet.autonomyState.value).toBe('INTERACT')
    expect(pet.x.value).toBe(heldX)
    expect(pet.y.value).toBe(260)
    paused.value = false
    await vi.advanceTimersByTimeAsync(30)
    expect(pet.autonomyState.value).toBe('IDLE')
  })

  it('巡逻拖拽落点保留任意自由高度：不吸附回底部停靠线，并沿当前高度持续自主散步', async () => {
    active = setup({ width: 1440, height: 900, random: () => 0.5 })
    const { pet } = active
    const bottomY = 900 - 96 - 8

    // 拖到上方自由高度：立即锁定自由落点，不播放吸附回底部的缓动
    pet.beginDrag()
    pet.moveDrag(420, 260)
    pet.endDrag(420, 260, { snapToGround: false })
    pet.setPatrolAnchor(420, 260)
    expect(pet.y.value).toBe(260)
    expect(pet.patrolAtBottom?.value).toBe(false)
    expect(pet.track.value.y).toBe(260)
    expect(pet.x.value).toBe(420)
    // 等待 IDLE 结束并自主散步：先原地播放起步半程转身（约 420ms，不位移），再开始位移；y 始终保持在 260，不吸回底部
    await vi.advanceTimersByTimeAsync(3600)
    expect(['WALK_LEFT', 'WALK_RIGHT']).toContain(pet.autonomyState.value)
    expect(pet.y.value).toBe(260)
    expect(pet.autonomyAction.value === 'turnLeft' || pet.autonomyAction.value === 'turnRight').toBe(true)
    expect(pet.x.value).toBe(420)
    await vi.advanceTimersByTimeAsync(500)
    expect(pet.x.value).not.toBe(420)
    expect(pet.y.value).toBe(260)
    await vi.advanceTimersByTimeAsync(800)
    expect(pet.y.value).toBe(260)

    // 即使贴近底部安全线，也保留拖拽高度（仅视口下限兜底），不再强制贴底
    pet.setPatrolAnchor(500, bottomY - 12)
    expect(pet.y.value).toBe(bottomY - 12)
    expect(pet.track.value.y).toBe(bottomY - 12)
  })

  it('休息模式：paused+resting 同时成立时进入 REST（不被压成 INTERACT 冻结），rest 帧持续推进且不位移；退出恢复待机-散步', async () => {
    const resting = ref(false)
    active = setup({ width: 1440, height: 900, random: () => 0.5, resting: () => resting.value })
    const { pet, paused } = active
    await vi.advanceTimersByTimeAsync(4400)
    expect(pet.autonomyState.value).toBe('WALK_LEFT')

    // 与 useXiaoXiPet 真实接线一致：activityMode 同时令 paused=true 与 resting=true。
    paused.value = true
    resting.value = true
    await vi.advanceTimersByTimeAsync(0)
    expect(pet.autonomyState.value).toBe('REST')
    const restSnap = pet.getAutonomySnapshot()
    expect(restSnap?.state).toBe('REST')
    expect(restSnap?.animation.action).toBe('rest')
    expect(restSnap?.animation.paused).toBe(false)
    const restX = pet.x.value
    const restFrame = pet.walkFrameKey.value
    expect(restFrame).toMatch(/^sleep_\d+$/)
    await vi.advanceTimersByTimeAsync(600)
    expect(pet.x.value).toBe(restX)
    expect(pet.walkFrameKey.value).not.toBe(restFrame)
    expect(pet.walkFrameKey.value).toMatch(/^sleep_\d+$/)

    paused.value = false
    resting.value = false
    await vi.advanceTimersByTimeAsync(0)
    expect(pet.autonomyState.value).toBe('IDLE')
    // 重新等待 3500ms 后起步（右侧近边界会很快触边转身再反向散步），最终 x 离开休息前位置。
    await vi.advanceTimersByTimeAsync(3600)
    expect(['WALK_LEFT', 'WALK_RIGHT', 'TURN']).toContain(pet.autonomyState.value)
    for (let i = 0; i < 20 && Math.abs(pet.x.value - restX) < 1; i += 1) {
      await vi.advanceTimersByTimeAsync(60)
    }
    expect(pet.x.value).not.toBe(restX)
  })
})
