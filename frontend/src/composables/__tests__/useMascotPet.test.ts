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
    trackLeft: () => 12,
    speed: 100,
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

  it('宽屏默认在安全停靠栏内散步，到达边界自动反向且不越界', async () => {
    active = setup({ width: 1440, height: 900 })
    const { pet } = active
    // 轨道：left=12，right=1440-96-12=1332，y=900-96-8=796
    expect(pet.patrolMode.value).toBe(true)
    expect(pet.walking.value).toBe(true)
    expect(pet.state.value).toBe('walk')
    expect(pet.track.value).toEqual({ left: 12, right: 1332, y: 796 })
    expect(pet.x.value).toBe(1332)
    expect(pet.y.value).toBe(796)
    expect(pet.direction.value).toBe(-1)

    await vi.advanceTimersByTimeAsync(600)
    expect(pet.x.value).toBeLessThan(1332)
    expect(pet.x.value).toBeGreaterThanOrEqual(12)

    // 走到左边界：1320px / 100px/s ≈ 13.2s；继续走会反向向右
    await vi.advanceTimersByTimeAsync(13_500)
    expect(pet.x.value).toBeGreaterThanOrEqual(12)
    expect(pet.x.value).toBeLessThanOrEqual(1332)
    expect(pet.direction.value).toBe(1)
    const flippedAt = pet.x.value

    await vi.advanceTimersByTimeAsync(800)
    expect(pet.x.value).toBeGreaterThan(flippedAt)
    expect(pet.y.value).toBe(796)
    expect(pet.state.value).toBe('walk')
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

  it('prefers-reduced-motion 下默认不散步，但用户显式点开散步仍可移动且不抑制归边', async () => {
    active = setup({ width: 1440, height: 900 })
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
    expect(pet.walking.value).toBe(true)
    expect(pet.autoCollapseSuppressed.value).toBe(true)
    await vi.advanceTimersByTimeAsync(2000)
    expect(pet.x.value).not.toBe(x)

    pet.togglePatrol()
    expect(pet.patrolPreference.value).toBe(false)
    expect(pet.patrolMode.value).toBe(false)
    expect(window.localStorage.getItem(ASSISTANT_PATROL_STORAGE_KEY)).toBe('off')

    reduced.value = false
    await vi.advanceTimersByTimeAsync(200)
    expect(pet.patrolMode.value).toBe(false)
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

  it('显式开启持续散步时不自动归边；关闭后恢复自动归边抑制解除', async () => {
    active = setup({ width: 1440, height: 900 })
    const { pet } = active
    // 自动模式（未显式设置）仍由组件按 10 秒规则归边
    expect(pet.patrolPreference.value).toBeNull()
    expect(pet.patrolMode.value).toBe(true)
    expect(pet.autoCollapseSuppressed.value).toBe(false)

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
    active = setup({ width: 1440, height: 900, sleepAfterMs: 5000 })
    await vi.advanceTimersByTimeAsync(8000)
    expect(active.pet.state.value).toBe('walk')
  })

  it('到达边界先驻留 240ms 再翻面，且两次转向间隔受 800ms 冷却约束不来回摆头', async () => {
    active = setup({ width: 150, height: 900 })
    const { pet } = active
    pet.togglePatrol()
    // 轨道：left=12，right=150-96-12=42，初始在右边界向左走 30px 约 300ms。
    expect(pet.patrolMode.value).toBe(true)
    expect(pet.track.value).toEqual({ left: 12, right: 42, y: 796 })
    expect(pet.x.value).toBe(42)
    expect(pet.direction.value).toBe(-1)

    await vi.advanceTimersByTimeAsync(320)
    expect(pet.x.value).toBe(12)
    expect(pet.turnPause.value).toBe(true)
    expect(pet.direction.value).toBe(-1)

    await vi.advanceTimersByTimeAsync(160)
    // t≈480ms：仍在 240ms 转向驻留内，不移动、不翻面。
    expect(pet.turnPause.value).toBe(true)
    expect(pet.direction.value).toBe(-1)
    expect(pet.x.value).toBe(12)

    await vi.advanceTimersByTimeAsync(160)
    // t≈640ms：驻留满 240ms 后翻转朝向为右并开始向右移动。
    expect(pet.turnPause.value).toBe(false)
    expect(pet.direction.value).toBe(1)
    expect(pet.x.value).toBeGreaterThan(12)

    await vi.advanceTimersByTimeAsync(220)
    // 再次到达右边界，进入第二次驻留。
    expect(pet.x.value).toBe(42)
    expect(pet.turnPause.value).toBe(true)
    expect(pet.direction.value).toBe(1)

    await vi.advanceTimersByTimeAsync(400)
    // 驻留 240ms 已过，但距上次翻面仍不足 800ms 冷却：保持驻留不抽动。
    expect(pet.turnPause.value).toBe(true)
    expect(pet.direction.value).toBe(1)
    expect(pet.x.value).toBe(42)

    await vi.advanceTimersByTimeAsync(280)
    // 冷却满 800ms 后才翻回朝左，离开边界。
    expect(pet.turnPause.value).toBe(false)
    expect(pet.direction.value).toBe(-1)
    expect(pet.x.value).toBeLessThan(42)
  })

  it('安全停靠栏左边界可随侧栏宽度更新并重新钳制位置', async () => {
    active = setup({ width: 1440, height: 900 })
    const { pet } = active
    pet.refreshBounds(260)
    expect(pet.track.value.left).toBe(260)
    await vi.advanceTimersByTimeAsync(100)
    expect(pet.x.value).toBeGreaterThanOrEqual(260)
    // 缩小窗口：位置被钳制回新轨道内
    active.viewport.value = { width: 1000, height: 700 }
    pet.refreshBounds(260)
    await vi.advanceTimersByTimeAsync(0)
    expect(pet.track.value.right).toBe(1000 - 96 - 12)
    expect(pet.x.value).toBeLessThanOrEqual(1000 - 96 - 12)
    expect(pet.x.value).toBeGreaterThanOrEqual(260)
    expect(pet.y.value).toBe(700 - 96 - 8)
  })
})
