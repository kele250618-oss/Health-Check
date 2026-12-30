import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import XiaoXiPet from '@/components/XiaoXiPet.vue'
import {
  XIAO_XI_WARDROBE_ACTIONS,
  XIAO_XI_WARDROBE_BASELINE_Y,
  XIAO_XI_WARDROBE_FRAMES,
  XIAO_XI_WARDROBE_OUTFITS,
  xiaoXiWardrobeFrame,
} from '@/config/xiaoxiWardrobe'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('XiaoXiPet 4 套穿搭 × 16 动作逐帧渲染', () => {
  it('默认渲染当前穿搭（sport）idle 的 320×320 webp 帧，并作为唯一渲染形态', () => {
    const wrapper = mount(XiaoXiPet)
    const img = wrapper.find('img.xiaoxi-pet__frame')
    expect(img.exists()).toBe(true)
    expect(img.attributes('src')).toBe(xiaoXiWardrobeFrame('sport', 'idle').webp)
    expect(img.attributes('src')).toContain('wardrobe/sport/f00.webp')
    expect(img.attributes('draggable')).toBe('false')
    expect(img.attributes('decoding')).toBe('async')
    expect(wrapper.attributes('data-frame')).toBe('idle')
    expect(wrapper.attributes('data-outfit')).toBe('sport')
    expect(wrapper.attributes('data-wardrobe-outfit')).toBe('sport')
    expect(wrapper.attributes('data-outfit-label')).toBe('运动装')
    expect(wrapper.attributes('data-render-mode')).toBe('frame')
    expect(wrapper.find('.xiaoxi-pet__sprite').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-pet__fallback').exists()).toBe(false)
    wrapper.unmount()
  })

  it('4 套穿搭 × 16 动作共 64 帧均独立取图；统一 320 画布、脚底基线 300 与安全边距元数据一致', async () => {
    expect(XIAO_XI_WARDROBE_OUTFITS).toEqual(['sport', 'casual', 'study', 'rest'])
    expect(XIAO_XI_WARDROBE_ACTIONS).toHaveLength(16)
    expect(XIAO_XI_WARDROBE_FRAMES).toHaveLength(64)
    expect(XIAO_XI_WARDROBE_BASELINE_Y).toBe(300)
    expect(new Set(XIAO_XI_WARDROBE_FRAMES.map((f) => f.webp)).size).toBe(64)
    expect(new Set(XIAO_XI_WARDROBE_FRAMES.map((f) => f.png)).size).toBe(64)
    for (const frame of XIAO_XI_WARDROBE_FRAMES) {
      expect(frame.file).toMatch(/^wardrobe\/(sport|casual|study|rest)\/f\d{2}\.webp$/)
      expect(frame.pngFile).toMatch(/^wardrobe\/(sport|casual|study|rest)\/f\d{2}\.png$/)
      expect(frame.shadowScale).toBeGreaterThan(0.5)
      expect(frame.minHoldMs).toBeGreaterThan(0)
      expect(frame.durationMs).toBeGreaterThanOrEqual(frame.minHoldMs)
    }

    const wrapper = mount(XiaoXiPet, { props: { outfit: 'sport', frame: 'idle' } })
    for (const frame of XIAO_XI_WARDROBE_FRAMES) {
      await wrapper.setProps({ outfit: frame.outfit, frame: frame.action })
      const img = wrapper.find('img.xiaoxi-pet__frame')
      expect(img.attributes('src')).toBe(frame.webp)
      expect(wrapper.attributes('data-frame')).toBe(frame.action)
      expect(wrapper.attributes('data-outfit')).toBe(frame.outfit)
      expect(wrapper.find('.xiaoxi-pet__stage').exists()).toBe(true)
    }
    wrapper.unmount()
  })

  it('兼容旧 12 帧 / 64 帧语义键，空值与未知值回退 idle，sleep 安全映射到 rest/f15', async () => {
    const cases: Array<[string, string, string?]> = [
      ['walk1', 'walk_a', 'sport/f01.webp'],
      ['walk2', 'walk_b', 'sport/f02.webp'],
      ['walk_3', 'walk_c', 'sport/f03.webp'],
      ['run', 'run', 'sport/f04.webp'],
      ['chat_greet', 'greet', 'sport/f10.webp'],
      ['lens_scan', 'analyze', 'sport/f11.webp'],
      ['point_tip', 'point_tip', 'sport/f12.webp'],
      ['hydrate', 'hydrate', 'sport/f13.webp'],
      ['pom_cheer', 'happy', 'sport/f05.webp'],
      ['pant_bend', 'exhausted', 'sport/f14.webp'],
      ['fall_air', 'fall_or_sleep', 'sport/f15.webp'],
      ['sleep_pillow', 'sleep', 'rest/f15.webp'],
      ['unknown-frame', 'idle', 'sport/f00.webp'],
      ['', 'idle', 'sport/f00.webp'],
    ]
    const wrapper = mount(XiaoXiPet)
    for (const [input, action, suffix] of cases) {
      await wrapper.setProps({ frame: input })
      expect(wrapper.attributes('data-frame')).toBe(action)
      const src = wrapper.find('img.xiaoxi-pet__frame').attributes('src') ?? ''
      if (suffix) expect(src).toContain(suffix)
    }
    await wrapper.setProps({ frame: undefined, outfit: null })
    expect(wrapper.attributes('data-frame')).toBe('idle')
    expect(wrapper.attributes('data-outfit')).toBe('sport')
    expect(wrapper.find('img.xiaoxi-pet__frame').attributes('src')).toBe(xiaoXiWardrobeFrame('sport', 'idle').webp)
    wrapper.unmount()
  })

  it('frameOverrides 优先；加载失败按 当前帧 webp→png→当前穿搭 idle→sport/idle→「小析」文字徽章 回退', async () => {
    const wrapper = mount(XiaoXiPet, { props: { outfit: 'study', frame: 'analyze' } })
    const img = () => wrapper.find('img.xiaoxi-pet__frame')
    expect(img().attributes('src')).toBe(xiaoXiWardrobeFrame('study', 'analyze').webp)

    await img().trigger('error')
    await nextTick()
    expect(wrapper.attributes('data-render-mode')).toBe('fallback')
    expect(img().attributes('src')).toBe(xiaoXiWardrobeFrame('study', 'analyze').png)

    await img().trigger('error')
    await nextTick()
    expect(img().attributes('src')).toBe(xiaoXiWardrobeFrame('study', 'idle').webp)

    await img().trigger('error')
    await nextTick()
    expect(img().attributes('src')).toBe(xiaoXiWardrobeFrame('study', 'idle').png)

    await img().trigger('error')
    await nextTick()
    expect(img().attributes('src')).toBe(xiaoXiWardrobeFrame('sport', 'idle').webp)

    await img().trigger('error')
    await nextTick()
    expect(img().attributes('src')).toBe(xiaoXiWardrobeFrame('sport', 'idle').png)

    await img().trigger('error')
    await nextTick()
    expect(wrapper.find('img.xiaoxi-pet__frame').exists()).toBe(false)
    expect(wrapper.attributes('data-render-mode')).toBe('text')
    expect(wrapper.find('.xiaoxi-pet__fallback').text()).toBe('小析')

    // 换帧后重新尝试新帧，不残留上次失败 URL。
    await wrapper.setProps({ frame: 'greet' })
    await nextTick()
    expect(wrapper.attributes('data-render-mode')).toBe('frame')
    expect(wrapper.find('img.xiaoxi-pet__frame').attributes('src')).toBe(xiaoXiWardrobeFrame('study', 'greet').webp)
    wrapper.unmount()

    // frameOverrides 优先；自定义 idle 覆盖在失败后先于内置 idle 生效。
    const overridden = mount(XiaoXiPet, {
      props: {
        outfit: 'casual',
        frame: 'walk_1',
        frameOverrides: {
          walk_1: '/override-walk1.png',
          idle: '/override-idle.png',
        },
      },
    })
    expect(overridden.find('img.xiaoxi-pet__frame').attributes('src')).toBe('/override-walk1.png')
    await overridden.find('img.xiaoxi-pet__frame').trigger('error')
    await nextTick()
    expect(overridden.find('img.xiaoxi-pet__frame').attributes('src')).toBe('/override-idle.png')
    expect(overridden.attributes('data-frame')).toBe('idle')
    expect(overridden.attributes('data-render-mode')).toBe('fallback')
    overridden.unmount()
  })

  it('柔和椭圆地面阴影随 walk/run/happy/rest/air/sleep 与离地高度变化；气泡支持头顶上方/下方定位', async () => {
    const wrapper = mount(XiaoXiPet)
    const shadow = () => wrapper.find('.xiaoxi-pet__shadow')
    expect(shadow().exists()).toBe(true)
    expect(shadow().attributes('data-motion')).toBe('still')
    expect(wrapper.attributes('data-altitude')).toBe('0')

    await wrapper.setProps({ frame: 'walk_a' })
    expect(shadow().attributes('data-motion')).toBe('walk')
    await wrapper.setProps({ frame: 'run' })
    expect(shadow().attributes('data-motion')).toBe('run')
    await wrapper.setProps({ frame: 'happy' })
    expect(shadow().attributes('data-motion')).toBe('happy')
    await wrapper.setProps({ frame: 'pant_bend' })
    expect(shadow().attributes('data-motion')).toBe('rest')
    await wrapper.setProps({ frame: 'fall_air' })
    expect(shadow().attributes('data-motion')).toBe('air')
    expect(wrapper.attributes('data-altitude')).toBe('0.74')
    expect(shadow().attributes('data-motion')).toBe('air')
    expect(shadow().attributes('style')).toContain('--xiaoxi-shadow-scale')
    await wrapper.setProps({ frame: 'sleep_pillow' })
    expect(shadow().attributes('data-motion')).toBe('sleep')
    expect(wrapper.attributes('data-altitude')).toBe('0')

    await wrapper.setProps({
      frame: 'idle',
      bubbleVisible: true,
      bubbleText: '记得喝水～',
      bubbleKind: 'care',
      bubblePlacement: 'above',
    })
    const bubble = wrapper.find('.xiaoxi-pet-bubble')
    expect(bubble.exists()).toBe(true)
    expect(bubble.text()).toContain('记得喝水～')
    expect(bubble.classes()).toContain('xiaoxi-pet-bubble--above')
    await wrapper.setProps({ bubblePlacement: 'below' })
    expect(wrapper.find('.xiaoxi-pet-bubble').classes()).toContain('xiaoxi-pet-bubble--below')
    expect(wrapper.find('.xiaoxi-pet-bubble').attributes('data-placement')).toBe('below')
    wrapper.unmount()
  })

  it('睡眠三阶段无生硬被子/枕头叠加层，仅保留渐进 ZZZ 粒子、呼吸与 520ms 苏醒哈欠过渡', async () => {
    vi.useFakeTimers()
    const wrapper = mount(XiaoXiPet, { props: { frame: 'sleep_blanket' } })
    expect(wrapper.attributes('data-sleeping')).toBe('true')
    expect(wrapper.attributes('data-frame')).toBe('sleep')
    expect(wrapper.find('img.xiaoxi-pet__frame').attributes('src')).toContain('rest/f15.webp')
    expect(wrapper.attributes('data-sleep-stage')).toBe('deploy_prop')
    // 新逐帧立绘已自带睡眠姿态，不再叠加程序化被子/枕头/眼睑/帽子等硬贴片。
    expect(wrapper.find('.xiaoxi-pet__blanket').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-pet__pillow').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-pet__eyelids').exists()).toBe(false)
    expect(wrapper.find('.xiaoxi-pet__zzz').exists()).toBe(false)

    await vi.advanceTimersByTimeAsync(450)
    await nextTick()
    expect(wrapper.attributes('data-sleep-stage')).toBe('tuck_in')
    expect(wrapper.find('.xiaoxi-pet__zzz').exists()).toBe(false)

    await vi.advanceTimersByTimeAsync(350)
    await nextTick()
    expect(wrapper.attributes('data-sleep-stage')).toBe('sleeping')
    expect(wrapper.find('.xiaoxi-pet__zzz').exists()).toBe(true)
    expect(wrapper.find('[data-testid="xiaoxi-sleep-zzz"]').exists()).toBe(true)
    expect(wrapper.find('.xiaoxi-pet__shadow').attributes('data-motion')).toBe('sleep')
    expect(wrapper.find('.xiaoxi-pet__breath').classes()).toContain('is-breathing-sleep')

    await wrapper.setProps({ frame: 'idle' })
    await nextTick()
    expect(wrapper.attributes('data-sleep-stage')).toBe('wake')
    expect(wrapper.attributes('data-waking')).toBe('true')
    expect(wrapper.find('[data-testid="xiaoxi-pet-yawn"]').exists()).toBe(true)

    await vi.advanceTimersByTimeAsync(520)
    await nextTick()
    expect(wrapper.attributes('data-sleep-stage')).toBe('awake')
    expect(wrapper.attributes('data-waking')).toBe('false')
    expect(wrapper.find('[data-testid="xiaoxi-pet-yawn"]').exists()).toBe(false)
    wrapper.unmount()

    // prefers-reduced-motion：直接进入 sleeping，不播 ZZZ / 过渡动画。
    const reduced = mount(XiaoXiPet, { props: { frame: 'sleep_pillow', reducedMotion: true } })
    expect(reduced.classes()).toContain('is-reduced-motion')
    expect(reduced.attributes('data-sleep-stage')).toBe('sleeping')
    expect(reduced.find('.xiaoxi-pet__zzz').exists()).toBe(false)
    expect(reduced.find('.xiaoxi-pet__yawn').exists()).toBe(false)
    reduced.unmount()
  })

  it('拖拽/减少动态/穿搭/缩放属性透传；仅散步/慢跑等位移帧翻面，睡眠与正面动作不翻面', async () => {
    const wrapper = mount(XiaoXiPet, {
      props: {
        frame: 'walk_a',
        outfit: 'study',
        direction: 'left',
        dragging: true,
        reducedMotion: true,
        landing: true,
        scale: 1.25,
        skin: 'cartoon',
        accessories: true,
      },
    })
    const root = wrapper
    expect(root.classes()).toContain('is-dragging')
    expect(root.classes()).toContain('is-reduced-motion')
    expect(root.classes()).toContain('is-landing')
    expect(root.attributes('data-outfit')).toBe('study')
    expect(root.attributes('data-skin')).toBe('cartoon')
    expect(root.attributes('data-accessories')).toBe('on')
    expect(root.attributes('data-facing')).toBe('right')
    expect(root.find('.xiaoxi-pet__facing').classes()).not.toContain('is-flipped')
    expect(root.attributes('style')).toContain('--xiaoxi-pet-scale: 1.25')
    expect(root.attributes('style')).toContain('--xiaoxi-outfit-accent')

    await wrapper.setProps({ frame: 'run', outfit: 'casual' })
    expect(root.attributes('data-facing')).toBe('right')
    expect(root.attributes('data-outfit')).toBe('casual')
    expect(root.find('img.xiaoxi-pet__frame').attributes('src')).toContain('wardrobe/casual/f04.webp')

    await wrapper.setProps({ frame: 'analyze', outfit: 'study' })
    expect(root.attributes('data-facing')).toBe('right')
    expect(root.find('.xiaoxi-pet__facing').classes()).not.toContain('is-flipped')
    expect(root.find('img.xiaoxi-pet__frame').attributes('src')).toContain('wardrobe/study/f11.webp')

    await wrapper.setProps({ frame: 'sleep_pillow', direction: 'left' })
    expect(root.attributes('data-facing')).toBe('right')
    expect(root.find('.xiaoxi-pet__facing').classes()).not.toContain('is-flipped')
    expect(root.find('img.xiaoxi-pet__frame').attributes('src')).toContain('wardrobe/rest/f15.webp')
    expect(root.find('.xiaoxi-pet__frame').exists()).toBe(true)
    wrapper.unmount()
  })

  it('仅预加载当前穿搭 16 帧，切换穿搭时释放旧句柄并预加载新穿搭帧', async () => {
    const sources: string[] = []
    class TrackedImage {
      decoding = ''
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      private currentSrc = ''
      get src(): string {
        return this.currentSrc
      }
      set src(value: string) {
        this.currentSrc = value
        sources.push(value)
      }
    }
    vi.stubGlobal('Image', TrackedImage)
    const wrapper = mount(XiaoXiPet, { props: { outfit: 'casual', frame: 'idle' } })
    const casualPreload = XIAO_XI_WARDROBE_ACTIONS.map((action) => xiaoXiWardrobeFrame('casual', action).webp)
    expect(sources).toEqual(casualPreload)

    await wrapper.setProps({ outfit: 'rest' })
    const restPreload = XIAO_XI_WARDROBE_ACTIONS.map((action) => xiaoXiWardrobeFrame('rest', action).webp)
    expect(sources).toEqual([...casualPreload, ...restPreload])
    wrapper.unmount()
  })

  it('启用 8 帧招手：按当前穿搭加载换色逐帧图、140ms 循环、失败回退静态帧、减少动态回落普通帧', async () => {
    vi.useFakeTimers()
    class SilentImage {
      decoding = ''
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      src = ''
    }
    vi.stubGlobal('Image', SilentImage)
    const wrapper = mount(XiaoXiPet, {
      props: { outfit: 'casual', frame: 'wave_happy', enableWave: true },
    })
    const img = () => wrapper.find('img.xiaoxi-pet__frame')
    expect(wrapper.attributes('data-frame')).toBe('happy')
    expect(wrapper.attributes('data-wave-active')).toBe('true')
    expect(wrapper.attributes('data-wave-index')).toBe('0')
    expect(img().attributes('src')).toContain('/pet/wave/training/f00.webp')

    vi.advanceTimersByTime(140)
    await nextTick()
    expect(wrapper.attributes('data-wave-index')).toBe('1')
    expect(img().attributes('src')).toContain('/pet/wave/training/f01.webp')

    vi.advanceTimersByTime(140 * 7)
    await nextTick()
    expect(wrapper.attributes('data-wave-index')).toBe('0')
    expect(img().attributes('src')).toContain('/pet/wave/training/f00.webp')

    // webp 失败 → 当前帧 png → 常规静态 happy 帧，不出现破图或卡在空 src。
    await img().trigger('error')
    await nextTick()
    expect(img().attributes('src')).toContain('/pet/wave/training/f00.png')
    await img().trigger('error')
    await nextTick()
    expect(img().attributes('src')).toContain('wardrobe/casual/f05.webp')

    await wrapper.setProps({ frame: 'greet_talk' })
    await nextTick()
    expect(wrapper.attributes('data-frame')).toBe('greet')
    expect(wrapper.attributes('data-wave-index')).toBe('0')
    expect(img().attributes('src')).toContain('/pet/wave/training/f00.webp')
    await wrapper.setProps({ reducedMotion: true })
    await nextTick()
    expect(wrapper.attributes('data-wave-active')).toBe('false')
    expect(wrapper.attributes('data-wave-index')).toBeUndefined()
    expect(img().attributes('src')).toContain('wardrobe/casual/f10.webp')
    wrapper.unmount()
  })

  it('原生巡逻预烘焙帧（frameSrc / bakedFacing）禁止叠加 CSS scaleX(-1)：direction=left 也不翻面，非预烘焙旧帧仍按朝向翻转', async () => {
    const direct = mount(XiaoXiPet, {
      props: {
        outfit: 'sport',
        frame: 'idle',
        frameSrc: '/pet/patrol/sport/frames/walk_l_1.webp',
        bakedFacing: 'left',
        anchorOffsetX: 2.8,
        direction: 'left',
      },
    })
    expect(direct.find('img.xiaoxi-pet__frame').attributes('src')).toBe('/pet/patrol/sport/frames/walk_l_1.webp')
    expect(direct.find('.xiaoxi-pet__facing').classes()).not.toContain('is-flipped')
    expect(direct.attributes('data-facing')).toBe('right')
    expect(direct.attributes('data-preoriented')).toBe('true')
    expect(direct.attributes('data-baked-facing')).toBe('left')
    // 重心补偿独立于朝向翻转层：stage 只做 translateX(anchorOffsetX/200*100%)，不得叠 scaleX(-1)
    const stage = direct.find('.xiaoxi-pet__stage')
    expect(stage.attributes('data-anchor-offset-x')).toBe('2.8')
    expect(stage.attributes('style')).toContain('translateX(1.4%)')
    expect(stage.attributes('style') ?? '').not.toContain('scaleX')
    expect(direct.find('.xiaoxi-pet__facing').attributes('style') ?? '').not.toContain('scaleX(-1)')
    direct.unmount()

    // 仅带 bakedFacing（无 frameSrc，如 bump_* / turn_front）同样不得再翻面
    const bakedOnly = mount(XiaoXiPet, {
      props: { outfit: 'sport', frame: 'walk_c', bakedFacing: 'front', direction: 'left' },
    })
    expect(bakedOnly.find('.xiaoxi-pet__facing').classes()).not.toContain('is-flipped')
    expect(bakedOnly.attributes('data-preoriented')).toBe('true')
    expect(bakedOnly.attributes('data-baked-facing')).toBe('front')
    bakedOnly.unmount()

    // 无预烘焙标记的旧穿搭行走帧默认朝左：direction=left 不翻转，direction=right 翻转一次
    const legacyLeft = mount(XiaoXiPet, {
      props: { outfit: 'sport', frame: 'walk_c', direction: 'left' },
    })
    expect(legacyLeft.find('.xiaoxi-pet__facing').classes()).not.toContain('is-flipped')
    expect(legacyLeft.attributes('data-preoriented')).toBe('false')
    expect(legacyLeft.attributes('data-facing')).toBe('right')
    legacyLeft.unmount()

    const legacyRight = mount(XiaoXiPet, {
      props: { outfit: 'sport', frame: 'walk_c', direction: 'right' },
    })
    expect(legacyRight.find('.xiaoxi-pet__facing').classes()).toContain('is-flipped')
    expect(legacyRight.attributes('data-preoriented')).toBe('false')
    expect(legacyRight.attributes('data-facing')).toBe('left')
    legacyRight.unmount()
  })
})