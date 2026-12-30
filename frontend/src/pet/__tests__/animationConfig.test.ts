import { describe, expect, it } from 'vitest'
import {
  PET_ANIMATION_CHAINS,
  PET_ANIMATION_STATES,
  PET_ANIMATION_STATE_IDS,
  PET_ATLAS_META,
  PET_FRAME_RECTS,
  PET_REQUIRED_STATES,
  validatePetAnimationConfig,
  type PetAnimationStateConfig,
  type PetAnimationStateId,
} from '@/pet/animationConfig'

function cloneStates(): Record<PetAnimationStateId, PetAnimationStateConfig> {
  return JSON.parse(JSON.stringify(PET_ANIMATION_STATES)) as Record<PetAnimationStateId, PetAnimationStateConfig>
}

describe('pet animation config: 动作配置表与校验', () => {
  it('必需状态齐全：idle / walk / run / thinking / happy / 盖被子五阶段 / 拖拽四阶段', () => {
    for (const id of PET_REQUIRED_STATES) {
      expect(PET_ANIMATION_STATES[id], `missing state ${id}`).toBeTruthy()
    }
    expect(PET_REQUIRED_STATES).toEqual(
      expect.arrayContaining([
        'idle',
        'walk',
        'run',
        'thinking',
        'happy',
        'seek_blanket',
        'grab_blanket',
        'cover_blanket',
        'sleeping_loop',
        'wake_up',
        'grabbed',
        'falling',
        'impact_fall',
        'recover',
      ]),
    )
    expect(PET_ANIMATION_STATE_IDS.sort()).toEqual(Object.keys(PET_ANIMATION_STATES).sort())
  })

  it('完整动作链路：盖被子 5 阶段与拖拽跌落 4 阶段按顺序串成链路', () => {
    expect(PET_ANIMATION_CHAINS.sleep_with_blanket).toEqual([
      'seek_blanket',
      'grab_blanket',
      'cover_blanket',
      'sleeping_loop',
      'wake_up',
    ])
    expect(PET_ANIMATION_CHAINS.drag_and_drop).toEqual(['grabbed', 'falling', 'impact_fall', 'recover'])

    // 自动衔接：seek → grab → cover → sleeping_loop；wake_up → idle
    expect(PET_ANIMATION_STATES.seek_blanket.nextState).toBe('grab_blanket')
    expect(PET_ANIMATION_STATES.grab_blanket.nextState).toBe('cover_blanket')
    expect(PET_ANIMATION_STATES.cover_blanket.nextState).toBe('sleeping_loop')
    expect(PET_ANIMATION_STATES.wake_up.nextState).toBe('idle')
    // 拖拽：grabbed 释放 → falling → 触地 → impact_fall → recover → idle
    expect(PET_ANIMATION_STATES.grabbed.events?.release).toBe('falling')
    expect(PET_ANIMATION_STATES.falling.nextState).toBe('impact_fall')
    expect(PET_ANIMATION_STATES.impact_fall.nextState).toBe('recover')
    expect(PET_ANIMATION_STATES.recover.nextState).toBe('idle')
  })

  it('优先级与打断规则：grabbed 最高；低优先级可被抓起；falling / impact 不可立即打断并延迟衔接', () => {
    const s = PET_ANIMATION_STATES
    expect(s.grabbed.priority).toBeGreaterThan(s.seek_blanket.priority)
    expect(s.grabbed.priority).toBeGreaterThan(s.sleeping_loop.priority)
    expect(s.grabbed.priority).toBeGreaterThan(s.cover_blanket.priority)
    expect(s.grabbed.priority).toBeGreaterThan(s.falling.priority)
    expect(s.grabbed.priority).toBeGreaterThan(s.wake_up.priority)

    for (const id of ['sleeping_loop', 'seek_blanket', 'grab_blanket', 'cover_blanket', 'wake_up', 'recover'] as const) {
      expect(s[id].interruptible, `${id} should be interruptible`).toBe(true)
      expect(s[id].events?.grab, `${id} should declare grab event`).toBe('grabbed')
    }
    expect(s.idle.interruptible).toBe(true)
    expect(s.idle.events?.grab).toBe('grabbed')

    // falling / impact_fall 期间不可立即打断；grabPolicy=delay 表示再次抓起请求排队延迟衔接
    for (const id of ['falling', 'impact_fall'] as const) {
      expect(s[id].interruptible, `${id} must not be immediately interruptible`).toBe(false)
      expect(s[id].grabPolicy).toBe('delay')
    }
    expect(s.grabbed.interruptible).toBe(false)
    expect(s.grabbed.grabPolicy).toBe('immediate')
  })

  it('每个动作阶段具备完整字段：id / priority / fps / loop / durationMs / nextState / interruptible / spriteSheet / frameRects', () => {
    for (const id of PET_ANIMATION_STATE_IDS) {
      const cfg = PET_ANIMATION_STATES[id]
      expect(cfg.id).toBe(id)
      expect(Number.isInteger(cfg.priority) && cfg.priority > 0).toBe(true)
      expect(cfg.fps).toBeGreaterThanOrEqual(1)
      expect(cfg.fps).toBeLessThanOrEqual(30)
      expect(typeof cfg.loop).toBe('boolean')
      expect(typeof cfg.interruptible).toBe('boolean')
      expect(cfg.spriteSheet).toMatch(/spritesheet_all\.png/)
      expect(cfg.poses.length).toBeGreaterThan(0)
      expect(cfg.frameRects).toBeTruthy()
      for (const pose of cfg.poses) {
        expect(cfg.frameRects[pose], `${id} missing frameRects for pose ${pose}`).toEqual(PET_FRAME_RECTS[pose])
        const rect = cfg.frameRects[pose]
        expect(rect.w).toBeGreaterThan(0)
        expect(rect.h).toBeGreaterThan(0)
        expect(rect.x).toBeGreaterThanOrEqual(0)
        expect(rect.y).toBeGreaterThanOrEqual(0)
        expect(rect.x + rect.w).toBeLessThanOrEqual(PET_ATLAS_META.width)
        expect(rect.y + rect.h).toBeLessThanOrEqual(PET_ATLAS_META.height)
        expect(rect.anchor.x).toBeCloseTo(0.5, 5)
        expect(rect.anchor.y).toBeCloseTo(1, 5)
      }
      if (cfg.loop) {
        expect(cfg.durationMs, `${id} loop state durationMs should be null`).toBeNull()
      } else {
        expect(cfg.durationMs, `${id} non-loop needs positive durationMs`).toBeGreaterThan(0)
        expect(cfg.nextState, `${id} non-loop needs nextState`).toBeTruthy()
      }
      expect(cfg.transitionMs).toBeGreaterThanOrEqual(0)
      expect(cfg.transitionMs).toBeLessThanOrEqual(500)
    }
  })

  it('雪碧图资源元数据与资源包 v4 一致：1600×800 / 8×4 / 200×200 / 32 帧 / 底部锚点', () => {
    expect(PET_ATLAS_META.name).toBe('xiaoxi_pet_spritesheet_v4')
    expect(PET_ATLAS_META.version).toBe('4.0')
    expect(PET_ATLAS_META.width).toBe(1600)
    expect(PET_ATLAS_META.height).toBe(800)
    expect(PET_ATLAS_META.cellWidth).toBe(200)
    expect(PET_ATLAS_META.cellHeight).toBe(200)
    expect(PET_ATLAS_META.columns).toBe(8)
    expect(PET_ATLAS_META.rows).toBe(4)
    expect(PET_ATLAS_META.anchor).toEqual({ x: 0.5, y: 1 })
    expect(Object.keys(PET_FRAME_RECTS)).toHaveLength(32)
    expect(PET_ATLAS_META.totalUniqueFrames).toBe(32)
    expect(PET_FRAME_RECTS.sleep_1).toMatchObject({ x: 1200, y: 400, w: 200, h: 200 })
    expect(PET_FRAME_RECTS.blanket_spread).toMatchObject({ x: 200, y: 0, w: 200, h: 200 })
    expect(PET_FRAME_RECTS.idle).toMatchObject({ x: 600, y: 200, w: 200, h: 200 })
    expect(PET_FRAME_RECTS.fall_air).toMatchObject({ x: 1400, y: 0, w: 200, h: 200 })
  })

  it('真实配置通过完整校验（可达性 / 无孤立死循环 / 帧坐标 / 帧率 / 时长）', () => {
    expect(validatePetAnimationConfig()).toEqual([])
  })

  it('校验能捕获非法 nextState、非法帧率、非法时长、缺失帧、越界帧、不可达孤立状态与死循环', () => {
    // 1) nextState 指向未定义状态
    let states = cloneStates()
    ;(states.seek_blanket as unknown as { nextState: string }).nextState = 'not_a_state'
    expect(validatePetAnimationConfig(states).some((e) => /nextState.*not_a_state|not_a_state/.test(e))).toBe(true)

    // 2) 帧率非法
    states = cloneStates()
    states.cover_blanket.fps = 0
    expect(validatePetAnimationConfig(states).some((e) => /fps/.test(e))).toBe(true)

    // 3) 非循环动作缺失/非法时长
    states = cloneStates()
    states.wake_up.durationMs = 0
    expect(validatePetAnimationConfig(states).some((e) => /durationMs/.test(e))).toBe(true)

    // 4) poses 引用不存在帧
    states = cloneStates()
    ;(states.cover_blanket.poses as string[]).push('no_such_pose')
    expect(validatePetAnimationConfig(states).some((e) => /no_such_pose/.test(e))).toBe(true)

    // 5) 帧矩形越出图集
    states = cloneStates()
    states.idle.frameRects.idle = { ...states.idle.frameRects.idle, x: 1500, y: 700 }
    expect(validatePetAnimationConfig(states).some((e) => /idle|bounds|atlas|out of/i.test(e))).toBe(true)

    // 6) 不可达孤立状态（没有任何入口）
    states = cloneStates()
    const orphan = JSON.parse(JSON.stringify(states.idle)) as PetAnimationStateConfig
    ;(orphan as unknown as { id: string }).id = 'orphan_state'
    orphan.label = '孤立状态'
    ;(states as Record<string, PetAnimationStateConfig>).orphan_state = orphan
    expect(validatePetAnimationConfig(states).some((e) => /orphan_state.*unreachable|unreachable.*orphan_state|孤立/.test(e))).toBe(true)

    // 7) 死循环：移除唤醒出口，sleeping_loop 无法回到 idle
    states = cloneStates()
    delete states.sleeping_loop.events
    expect(validatePetAnimationConfig(states).some((e) => /sleeping_loop.*(reach|dead|exit)|(reach|dead|exit).*sleeping_loop|回环|出口/.test(e))).toBe(true)
  })
})
