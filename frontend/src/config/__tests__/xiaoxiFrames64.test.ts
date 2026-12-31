import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  XIAO_XI_64_BRIDGE_CHAINS,
  XIAO_XI_64_FRAME_IDS,
  XIAO_XI_64_FRAME_LIST,
  XIAO_XI_64_FRAME_MAP,
  XIAO_XI_64_LOOPS,
  XIAO_XI_64_ROWS,
  XIAO_XI_FRAME_PRESET_STORAGE_KEY,
  XIAO_XI_FRAME_PRESETS,
  getXiaoXiFrame64Meta,
  getXiaoXiFramePreset,
  loadXiaoXiFramePreset,
  normalizeXiaoXi64Frame,
  normalizeXiaoXiFramePreset,
  preloadXiaoXi64Frames,
  resolveXiaoXiBridgeChain,
  saveXiaoXiFramePreset,
  type XiaoXiFrame64Key,
} from '@/config/xiaoxiFrames64'

const EXPECTED_KEYS: XiaoXiFrame64Key[] = [
  'idle', 'walk_1', 'walk_2', 'walk_3', 'walk_4', 'run_1', 'run_2', 'run_3',
  'cheer_open', 'wave_happy', 'pout_tap', 'angry_steam', 'smug_wink', 'cry_kneel', 'shock_jump', 'stand_calm',
  'think_q', 'listen_tilt', 'chin_rub', 'idea_bulb', 'ok_sparkle', 'side_eye', 'shy_poke', 'blush_cover',
  'greet_talk', 'nod_listen', 'memo_chat', 'type_console', 'holo_card', 'lens_scan', 'chart_pitch', 'shrug_ask',
  'stretch_up', 'lunge_prep', 'check_watch', 'high_five', 'pom_cheer', 'thumb_tip', 'whistle_cue', 'medal_show',
  'drink_bottle', 'snack_apple', 'bye_wave', 'guide_pose', 'heart_hands', 'peek_edge', 'sit_cross', 'sit_swing',
  'pant_bend', 'drain_lean', 'dizzy_spin', 'ko_flat', 'fall_air', 'pullup_hang', 'bonk_wall', 'warn_sign',
  'read_sit', 'zen_float', 'yawn_stretch', 'nod_doze', 'sleep_pillow', 'sleep_blanket', 'freeze_coat', 'shine_idle',
]

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('xiaoxiFrames64 64 帧动作图配置', () => {
  it('完整覆盖 8×8 共 64 个语义键，行优先序号与 r{row}c{col}.png 命名一一对应（旧位图已下架，src 为空）', () => {
    expect(XIAO_XI_64_ROWS).toHaveLength(8)
    for (const row of XIAO_XI_64_ROWS) expect(row).toHaveLength(8)
    expect(XIAO_XI_64_FRAME_IDS).toHaveLength(64)
    expect(new Set(XIAO_XI_64_FRAME_IDS).size).toBe(64)
    expect([...XIAO_XI_64_FRAME_IDS]).toEqual(EXPECTED_KEYS)
    expect(XIAO_XI_64_FRAME_LIST).toHaveLength(64)

    XIAO_XI_64_FRAME_IDS.forEach((key, index) => {
      const meta = XIAO_XI_64_FRAME_MAP[key]
      const row = Math.floor(index / 8)
      const col = index % 8
      expect(meta.key).toBe(key)
      expect(meta.index).toBe(index)
      expect(meta.row).toBe(row)
      expect(meta.col).toBe(col)
      expect(meta.file).toBe(`r${row}c${col}.png`)
      // 旧 64 帧逐帧 PNG（src/assets/mascot/xiaoxi/frames-64）已随旧 DOM 精灵组件下架：不再解析出可访问资源 URL。
      expect(meta.src).toBe('')
      expect(meta.label.length).toBeGreaterThan(0)
      expect(meta.bubbleHint.length).toBeGreaterThan(0)
      expect(meta.durationMs).toBeGreaterThanOrEqual(100)
      expect(meta.minHoldMs).toBeGreaterThanOrEqual(100)
      expect(meta.minHoldMs).toBeLessThanOrEqual(meta.durationMs)
      expect(meta.shadowScale).toBeGreaterThan(0)
      expect(meta.shadowOpacity).toBeGreaterThan(0)
      expect(meta.altitude).toBeGreaterThanOrEqual(0)
      expect(meta.altitude).toBeLessThanOrEqual(1)
    })
  })

  it('多帧循环组、表情最短停留与桥接链配置正确', () => {
    expect([...XIAO_XI_64_LOOPS.walk]).toEqual(['walk_1', 'walk_2', 'walk_3'])
    expect([...XIAO_XI_64_LOOPS.run]).toEqual(['run_1', 'run_2', 'run_3'])
    expect([...XIAO_XI_64_LOOPS.sleep]).toEqual(['sleep_pillow', 'nod_doze'])
    expect(getXiaoXiFrame64Meta('pom_cheer').minHoldMs).toBeGreaterThanOrEqual(600)
    expect(getXiaoXiFrame64Meta('think_q').minHoldMs).toBe(700)
    expect(getXiaoXiFrame64Meta('fall_air').shadowMotion).toBe('air')
    expect(getXiaoXiFrame64Meta('fall_air').altitude).toBeGreaterThan(0.5)

    expect(XIAO_XI_64_FRAME_MAP.fall_air.bridgeFrame).toBe('dizzy_spin')
    expect(XIAO_XI_64_FRAME_MAP.dizzy_spin.bridgeFrame).toBe('pant_bend')
    expect(XIAO_XI_64_FRAME_MAP.bonk_wall.bridgeFrame).toBe('dizzy_spin')
    expect(XIAO_XI_64_FRAME_MAP.idle.bridgeFrame).toBeNull()
    expect(XIAO_XI_64_BRIDGE_CHAINS.fall_air).toEqual(['dizzy_spin', 'pant_bend'])
    expect(XIAO_XI_64_BRIDGE_CHAINS.bonk_wall).toEqual(['dizzy_spin'])
    expect(resolveXiaoXiBridgeChain('fall_air')).toEqual(['fall_air', 'dizzy_spin', 'pant_bend'])
    expect(resolveXiaoXiBridgeChain('bonk_wall')).toEqual(['bonk_wall', 'dizzy_spin'])
    expect(resolveXiaoXiBridgeChain('dizzy_spin')).toEqual(['dizzy_spin', 'pant_bend'])
    expect(resolveXiaoXiBridgeChain('idle')).toEqual(['idle'])
  })

  it('兼容旧 12 帧别名，未知值与空值回退 idle', () => {
    expect(normalizeXiaoXi64Frame('happy')).toBe('pom_cheer')
    expect(normalizeXiaoXi64Frame('exhausted')).toBe('pant_bend')
    expect(normalizeXiaoXi64Frame('sleep')).toBe('sleep_pillow')
    expect(normalizeXiaoXi64Frame('walk1')).toBe('walk_1')
    expect(normalizeXiaoXi64Frame('walk2')).toBe('walk_3')
    expect(normalizeXiaoXi64Frame('run')).toBe('run_1')
    expect(normalizeXiaoXi64Frame('point_tip')).toBe('chart_pitch')
    expect(normalizeXiaoXi64Frame('unknown-frame')).toBe('idle')
    expect(normalizeXiaoXi64Frame(null)).toBe('idle')
    expect(normalizeXiaoXi64Frame('')).toBe('idle')
    expect(normalizeXiaoXi64Frame('lens_scan')).toBe('lens_scan')
  })

  it('帧预设（穿搭与帧预设）支持校验、持久化与空值恢复 auto', () => {
    expect(XIAO_XI_FRAME_PRESETS.map((preset) => preset.id)).toEqual(['auto', 'calm', 'walking', 'wave', 'focus', 'cheer', 'sport_relax', 'rest'])
    expect(normalizeXiaoXiFramePreset('walking')).toBe('walking')
    expect(normalizeXiaoXiFramePreset('wave')).toBe('wave')
    expect(normalizeXiaoXiFramePreset('invalid')).toBe('auto')
    expect(getXiaoXiFramePreset('wave').frames).toEqual(['wave_happy'])
    expect(getXiaoXiFramePreset('rest').frames).toEqual(['sleep_pillow', 'nod_doze'])

    const storage = window.localStorage
    storage.clear()
    expect(loadXiaoXiFramePreset(storage)).toBe('auto')
    saveXiaoXiFramePreset('focus', storage)
    expect(storage.getItem(XIAO_XI_FRAME_PRESET_STORAGE_KEY)).toBe('focus')
    expect(loadXiaoXiFramePreset(storage)).toBe('focus')
    saveXiaoXiFramePreset('auto', storage)
    expect(storage.getItem(XIAO_XI_FRAME_PRESET_STORAGE_KEY)).toBeNull()
  })

  it('旧 64 帧逐帧 PNG 已下架：preloadXiaoXi64Frames 不再创建 Image，安全返回空数组', () => {
    const sources: string[] = []
    class FakeImage {
      decoding = ''
      draggable = true
      set src(value: string) {
        sources.push(value)
      }
    }
    vi.stubGlobal('Image', FakeImage)
    const images = preloadXiaoXi64Frames()
    expect(images).toEqual([])
    expect(sources).toEqual([])
  })

  it('无 Image 构造器（SSR / 极简环境）时预加载安全返回空数组', () => {
    vi.stubGlobal('Image', undefined)
    expect(preloadXiaoXi64Frames()).toEqual([])
  })
})