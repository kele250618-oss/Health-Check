import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  XIAO_XI_OUTFIT_ASSET_VERSION,
  XIAO_XI_OUTFIT_BLINK_DOUBLE_DURATION_MS,
  XIAO_XI_OUTFIT_BLINK_DOUBLE_GAP_MS,
  XIAO_XI_OUTFIT_BLINK_DURATION_MS,
  XIAO_XI_OUTFIT_BLINK_FIRST_MAX_MS,
  XIAO_XI_OUTFIT_BLINK_FIRST_MIN_MS,
  XIAO_XI_OUTFIT_BLINK_INTERVAL_MAX_MS,
  XIAO_XI_OUTFIT_BLINK_INTERVAL_MIN_MS,
  XIAO_XI_OUTFIT_CELL_SIZE,
  XIAO_XI_OUTFIT_LIFTED_ANCHOR,
  XIAO_XI_OUTFIT_LIFTED_FRAME_KEYS,
  XIAO_XI_OUTFIT_LIFTED_FRAMES,
  XIAO_XI_OUTFIT_PACK_IDS,
  XIAO_XI_OUTFIT_WALK_FPS,
  XIAO_XI_OUTFIT_WALK_FRAMES,
  XIAO_XI_OUTFIT_WALK_STRIDE_PX,
  resolveXiaoXiOutfitAnchor,
  resolveXiaoXiOutfitBreathScale,
  resolveXiaoXiOutfitDisplayFrame,
  resolveXiaoXiOutfitFramePos,
  resolveXiaoXiOutfitFramePosWithFallback,
  resolveXiaoXiOutfitIdleBlink,
  resolveXiaoXiOutfitIdleIndex,
  resolveXiaoXiOutfitLiftSway,
  resolveXiaoXiOutfitLiftSwayRelease,
  resolveXiaoXiOutfitLiftedState,
  XIAO_XI_OUTFIT_LIFT_SWAY_RELEASE_MS,
  resolveXiaoXiOutfitPackId,
  resolveXiaoXiOutfitTurnFrameKey,
  resolveXiaoXiOutfitWalkColumnByDistance,
  resolveXiaoXiOutfitWalkColumnByTime,
  resolveXiaoXiOutfitWalkFrameKey,
  resolveXiaoXiOutfitWalkFrameMs,
  resolveXiaoXiOutfitWalkStridePx,
  type XiaoXiOutfitManifest,
  type XiaoXiOutfitsRootManifest,
} from '@/config/xiaoxiOutfits'

const OUTFITS_ROOT = resolve(process.cwd(), 'public/assets/outfits')

function readPngSize(path: string): { width: number; height: number } {
  const buf = readFileSync(path)
  // PNG signature (8) + IHDR length/type (8) + width (4) + height (4)
  expect(buf.slice(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

function readRootManifest(): XiaoXiOutfitsRootManifest {
  return JSON.parse(readFileSync(resolve(OUTFITS_ROOT, 'outfits_manifest.json'), 'utf-8')) as XiaoXiOutfitsRootManifest
}

function readOutfitManifest(id: string): XiaoXiOutfitManifest {
  return JSON.parse(readFileSync(resolve(OUTFITS_ROOT, id, 'manifest.json'), 'utf-8')) as XiaoXiOutfitManifest
}

describe('小析 4 套穿搭资源清单（public/assets/outfits）', () => {
  it('outfits_manifest.json 与 4 套子目录清单齐全，锚点/基线/网格统一为 200×200 8×4', () => {
    const root = readRootManifest()
    // 资源 URL 的 ?v= 缓存版本与服务端清单版本保持一致，避免沿用旧清单缓存。
    expect(root.version).toBe(XIAO_XI_OUTFIT_ASSET_VERSION)
    expect(root.anchor).toEqual({ x: 0.5, y: 1.0 })
    expect(root.baselineY).toBe(189)
    expect(root.cellWidth).toBe(XIAO_XI_OUTFIT_CELL_SIZE)
    expect(root.cellHeight).toBe(XIAO_XI_OUTFIT_CELL_SIZE)
    expect(root.columns).toBe(8)
    expect(root.rows).toBe(4)
    expect(root.defaultOutfitId).toBe('sport')
    expect(root.fps?.idle).toBe(3.5)
    expect(root.fps?.walk).toBe(8)
    expect(root.fps?.lifted).toBe(8)
    expect(root.anchors?.ground).toEqual({ x: 0.5, y: 1.0 })
    expect(root.anchors?.lifted).toEqual(XIAO_XI_OUTFIT_LIFTED_ANCHOR)
    expect(Object.keys(root.outfits).sort()).toEqual([...XIAO_XI_OUTFIT_PACK_IDS].sort())
    for (const id of XIAO_XI_OUTFIT_PACK_IDS) {
      expect(root.outfits[id].spritesheet).toBe(`./${id}/spritesheet_all.png`)
      expect(root.outfits[id].manifest).toBe(`./${id}/manifest.json`)
      expect(existsSync(resolve(OUTFITS_ROOT, id, 'spritesheet_all.png'))).toBe(true)
      expect(existsSync(resolve(OUTFITS_ROOT, id, 'manifest.json'))).toBe(true)
    }
  })

  it('每套精灵图为 1600×800 PNG，帧坐标不越界，清单帧数与状态映射完整', () => {
    for (const id of XIAO_XI_OUTFIT_PACK_IDS) {
      const manifest = readOutfitManifest(id)
      const size = readPngSize(resolve(OUTFITS_ROOT, id, 'spritesheet_all.png'))
      expect(size.width).toBe(200 * 8)
      expect(size.height).toBe(200 * 4)
      expect(manifest.outfitId).toBe(id)
      expect(manifest.anchor).toEqual({ x: 0.5, y: 1.0 })
      expect(manifest.baselineY).toBe(189)
      expect(manifest.cellWidth).toBe(200)
      expect(manifest.cellHeight).toBe(200)
      expect(manifest.columns).toBe(8)
      expect(manifest.rows).toBe(4)
      expect(manifest.frameCount).toBe(Object.keys(manifest.frames).length)

      for (const [name, pos] of Object.entries(manifest.frames)) {
        expect(Number.isInteger(pos.col), name).toBe(true)
        expect(Number.isInteger(pos.row), name).toBe(true)
        expect(pos.col, name).toBeGreaterThanOrEqual(0)
        expect(pos.col, name).toBeLessThan(manifest.columns)
        expect(pos.row, name).toBeGreaterThanOrEqual(0)
        expect(pos.row, name).toBeLessThan(manifest.rows)
      }

      // 关键动画：待机 4 帧、左右走各 4 帧、两种边界掉头 4 段（bump_*_brake → bump_*_pivot → turn_front → turn_*）
      const anims = manifest.animations
      expect(anims.idle.frames).toEqual(['idle_1', 'idle_2', 'idle_3', 'idle_4'])
      expect(anims.walk_r.frames).toEqual(['walk_r_1', 'walk_r_2', 'walk_r_3', 'walk_r_4'])
      expect(anims.walk_l.frames).toEqual(['walk_l_1', 'walk_l_2', 'walk_l_3', 'walk_l_4'])
      expect(anims.bump_turn_right.frames).toEqual(['bump_r_brake', 'bump_r_pivot', 'turn_front', 'turn_l'])
      expect(anims.bump_turn_left.frames).toEqual(['bump_l_brake', 'bump_l_pivot', 'turn_front', 'turn_r'])
      expect(anims.turn_right_to_left.frames).toHaveLength(5)
      expect(anims.turn_left_to_right.frames).toHaveLength(5)

      // 4 套三态统一：待机 4 帧 3.5fps、散步 4 帧 8fps、拎起 4 帧 8fps、转身 8~10fps
      expect(anims.idle.frames).toHaveLength(4)
      expect(anims.idle.fps).toBe(3.5)
      expect(anims.walk_r.fps).toBe(8)
      expect(anims.walk_l.fps).toBe(8)
      expect(anims.lifted.frames).toEqual([...XIAO_XI_OUTFIT_LIFTED_FRAME_KEYS])
      expect(anims.lifted.fps).toBe(8)
      expect(anims.lifted.frameMs).toEqual([120, 100, 100, 100])
      expect(manifest.fps?.idle).toBe(3.5)
      expect(manifest.fps?.walk).toBe(8)
      expect(manifest.fps?.lifted).toBe(8)
      expect(manifest.anchors?.ground).toEqual({ x: 0.5, y: 1.0 })
      expect(manifest.anchors?.lifted).toEqual(XIAO_XI_OUTFIT_LIFTED_ANCHOR)
      expect(resolveXiaoXiOutfitAnchor(manifest, 'ground')).toEqual({ x: 0.5, y: 1.0 })
      expect(resolveXiaoXiOutfitAnchor(manifest, 'lifted')).toEqual(XIAO_XI_OUTFIT_LIFTED_ANCHOR)
      expect(anims.bump_turn_right.fps).toBeGreaterThanOrEqual(8)
      expect(anims.bump_turn_right.fps).toBeLessThanOrEqual(10)

      for (const anim of Object.values(anims)) {
        expect(anim.frames.length, '动画帧数不能为空').toBeGreaterThan(0)
        for (const frame of anim.frames) {
          expect(resolveXiaoXiOutfitFramePos(manifest, frame), `${id}/${frame}`).not.toBeNull()
        }
      }
      // 4 套穿搭待机眨眼统一：idle_3 为独立闭眼眨眼帧，与睁眼正面帧（idle_1/2/4）不同格
      const pos = (f: string) => `${resolveXiaoXiOutfitFramePos(manifest, f)?.col},${resolveXiaoXiOutfitFramePos(manifest, f)?.row}`
      expect(pos('idle_3'), `${id}/idle_3 应为闭眼眨眼帧`).not.toBe(pos('idle_1'))
      if (id !== 'sport') {
        // training/review/rest 的 idle_1/2/4 共用建模正面帧；walk_l 与 walk_r 一一对应（镜像帧列序一致）
        expect(pos('idle_1')).toBe(pos('idle_2'))
        expect(pos('idle_1')).toBe(pos('idle_4'))
        expect(pos('turn_front')).toBe(pos('idle_1'))
        expect(anims.walk_l.frames).toHaveLength(XIAO_XI_OUTFIT_WALK_FRAMES)
      } else {
        // 运动装表情统一为闭口温柔微笑：转身正面与掉头正面共用同一闭口帧，
        // idle 4 帧为原始呼吸眨眼（互不共用单元格，闭口嘴部由构建脚本逐帧移植校验）
        expect(pos('turn_front')).toBe(pos('turn_r2l_3'))
        expect(pos('turn_front')).toBe(pos('turn_l2r_3'))
        expect(new Set(anims.idle.frames.map(pos)).size).toBe(4)
      }
    }
  })

  it('canonical 穿搭 id 与素材包 id 对齐（casual→training、study→review）', () => {
    expect(resolveXiaoXiOutfitPackId('sport')).toBe('sport')
    expect(resolveXiaoXiOutfitPackId('casual')).toBe('training')
    expect(resolveXiaoXiOutfitPackId('training')).toBe('training')
    expect(resolveXiaoXiOutfitPackId('study')).toBe('review')
    expect(resolveXiaoXiOutfitPackId('review')).toBe('review')
    expect(resolveXiaoXiOutfitPackId('rest')).toBe('rest')
    expect(resolveXiaoXiOutfitPackId('default-sport')).toBe('sport')
    expect(resolveXiaoXiOutfitPackId(null)).toBe('sport')
  })

  it('行走 4 帧由真实位移驱动：每 12.5px 切一帧（100px/s ÷ 8fps），均匀循环不出现倒帧/闪帧', () => {
    expect(XIAO_XI_OUTFIT_WALK_FPS).toBe(8)
    expect(resolveXiaoXiOutfitWalkFrameMs()).toBe(125)
    expect(resolveXiaoXiOutfitWalkStridePx()).toBeCloseTo(12.5, 6)
    expect(resolveXiaoXiOutfitWalkStridePx(10)).toBeCloseTo(10, 6)
    expect(XIAO_XI_OUTFIT_WALK_STRIDE_PX).toBeCloseTo(12.5, 6)
    // 每 12.5px 严格推进一列：0→1→2→3→0（50px 走完一个 4 帧循环 = 2 步）
    const cols = [0, 12.49, 12.5, 24.99, 25, 37.5, 49.99, 50, 62.5].map((d) =>
      resolveXiaoXiOutfitWalkColumnByDistance(d),
    )
    expect(cols).toEqual([0, 0, 1, 1, 2, 3, 3, 0, 1])
    // 连续位移扫描：永远只前进 +1 帧（模 4），绝不倒退或跳帧
    let prev = resolveXiaoXiOutfitWalkColumnByDistance(0)
    for (let d = 0.5; d <= 400; d += 0.5) {
      const next = resolveXiaoXiOutfitWalkColumnByDistance(d)
      expect((prev + 1) % 4 === next || prev === next, `d=${d}`).toBe(true)
      prev = next
    }
    // 慢速（起步/近边界减速）同理按位移切帧：走 12.5px 才换一帧，不原地快倒腿
    expect(resolveXiaoXiOutfitWalkColumnByDistance(6, 12.5)).toBe(0)
    expect(resolveXiaoXiOutfitWalkColumnByDistance(12.5, 12.5)).toBe(1)
    // 非法/越界输入安全钳制
    expect(resolveXiaoXiOutfitWalkColumnByDistance(-100)).toBe(0)
    expect(resolveXiaoXiOutfitWalkColumnByDistance(Number.NaN)).toBe(0)
    expect(resolveXiaoXiOutfitWalkColumnByDistance(undefined)).toBe(0)
    expect(resolveXiaoXiOutfitWalkColumnByDistance(1000, 0)).toBe(0)

    // 时间兜底：均匀 125ms/帧，循环边界不倒帧
    expect(resolveXiaoXiOutfitWalkColumnByTime(0)).toBe(0)
    expect(resolveXiaoXiOutfitWalkColumnByTime(124.9)).toBe(0)
    expect(resolveXiaoXiOutfitWalkColumnByTime(125)).toBe(1)
    expect(resolveXiaoXiOutfitWalkColumnByTime(250)).toBe(2)
    expect(resolveXiaoXiOutfitWalkColumnByTime(375)).toBe(3)
    expect(resolveXiaoXiOutfitWalkColumnByTime(500)).toBe(0)
    expect(resolveXiaoXiOutfitWalkColumnByTime(625)).toBe(1)
    expect(resolveXiaoXiOutfitWalkColumnByTime(Number.NaN)).toBe(0)
    expect(resolveXiaoXiOutfitWalkColumnByTime(-20)).toBe(0)

    expect(resolveXiaoXiOutfitWalkFrameKey(1, 0)).toBe('walk_r_1')
    expect(resolveXiaoXiOutfitWalkFrameKey(-1, 3)).toBe('walk_l_4')
    expect(resolveXiaoXiOutfitWalkFrameKey(-1, 5)).toBe('walk_l_2')
  })

  it('掉头帧键接受 bump_*/turn_* 与自主行为 turn_r2l_1..5 / turn_l2r_1..5；帧缺失时按动画首帧回退；待机索引与呼吸系数有界', () => {
    for (const key of [
      'bump_r_brake', 'bump_r_pivot', 'bump_l_brake', 'bump_l_pivot', 'turn_front', 'turn_l', 'turn_r',
      'turn_r2l_1', 'turn_r2l_5', 'turn_l2r_1', 'turn_l2r_5',
    ]) {
      expect(resolveXiaoXiOutfitTurnFrameKey(key)).toBe(key)
    }
    for (const key of ['walk_r_1', 'walk_l_3', 'idle_1', 'turn_r2l_6', 'turn_l2r_0', '', null, undefined]) {
      expect(resolveXiaoXiOutfitTurnFrameKey(key as string | null | undefined)).toBeNull()
    }
    const manifest = readOutfitManifest('sport')
    expect(resolveXiaoXiOutfitFramePosWithFallback(manifest, 'not_exists')).toEqual(
      resolveXiaoXiOutfitFramePos(manifest, 'idle_1'),
    )
    expect(resolveXiaoXiOutfitFramePosWithFallback(null, 'idle_1')).toBeNull()

    const idx = [0, 300, 600, 900].map((t) => resolveXiaoXiOutfitIdleIndex(t, 3.5))
    expect(idx).toEqual([0, 1, 2, 3])
    expect(resolveXiaoXiOutfitIdleIndex(300 * 4, 3.5)).toBe(0)
    for (const t of [0, 800, 1600, 2400, 3200, 9999]) {
      const scale = resolveXiaoXiOutfitBreathScale(t)
      expect(scale).toBeGreaterThanOrEqual(0.988)
      expect(scale).toBeLessThanOrEqual(1.012)
    }
    expect(resolveXiaoXiOutfitBreathScale(0)).toBeCloseTo(1, 6)
    expect(resolveXiaoXiOutfitBreathScale(1600)).toBeCloseTo(1, 6)
    expect(resolveXiaoXiOutfitBreathScale(800)).toBeCloseTo(1.012, 6)
  })

  it('拖拽 / 休息 / 睡眠只取当前穿搭静态待机帧，不回退旧 rig 其他服装', () => {
    const canonical: Record<string, string> = { sport: 'sport', casual: 'training', study: 'review', rest: 'rest' }
    for (const [outfit, pack] of Object.entries(canonical)) {
      expect(resolveXiaoXiOutfitPackId(outfit)).toBe(pack)
      const manifest = readOutfitManifest(pack)
      for (const state of [{ dragging: true }, { resting: true }, { sleeping: true }]) {
        const frame = resolveXiaoXiOutfitDisplayFrame({
          ...state,
          walking: true,
          walkFrameKey: 'walk_r_2',
          walkDistancePx: 20,
          walkElapsedMs: 160,
          nowMs: 1600,
          staticIdle: pack !== 'sport',
          idleFps: manifest.fps?.idle ?? 3.5,
          idleFrames: manifest.animations.idle.frames.length,
        })
        expect(frame.frameKey, `${outfit}/${Object.keys(state)[0]}`).toBe('idle_1')
        expect(resolveXiaoXiOutfitFramePos(manifest, frame.frameKey)).not.toBeNull()
        expect(frame.scaleY).toBeGreaterThanOrEqual(0.988)
        expect(frame.scaleY).toBeLessThanOrEqual(1.012)
      }
      expect(resolveXiaoXiOutfitDisplayFrame({
        dragging: true,
        staticIdle: true,
        nowMs: 800,
      }).scaleY).toBe(1)
    }
    // 常规状态仍走掉头 / 行走 / 待机循环
    expect(resolveXiaoXiOutfitDisplayFrame({ turning: true, walkFrameKey: 'bump_r_pivot' }).frameKey)
      .toBe('bump_r_pivot')
    expect(resolveXiaoXiOutfitDisplayFrame({ turning: true, walkFrameKey: '' }).frameKey).toBe('turn_front')
    // 行走帧只认真实位移（12.5px/帧）与方向；缺位移时用均匀 125ms 时间兜底
    expect(resolveXiaoXiOutfitDisplayFrame({
      walking: true,
      direction: -1,
      walkDistancePx: 0,
      walkElapsedMs: 0,
    }).frameKey).toBe('walk_l_1')
    expect(resolveXiaoXiOutfitDisplayFrame({
      walking: true,
      direction: -1,
      walkDistancePx: 25,
    }).frameKey).toBe('walk_l_3')
    expect(resolveXiaoXiOutfitDisplayFrame({
      walking: true,
      direction: 1,
      walkElapsedMs: 375,
    }).frameKey).toBe('walk_r_4')
    // 位移优先于时间：起步仅走 4px 时即便时间过了 300ms 也停留第 1 帧（不滑步）
    expect(resolveXiaoXiOutfitDisplayFrame({
      walking: true,
      direction: 1,
      walkDistancePx: 4,
      walkElapsedMs: 300,
    }).frameKey).toBe('walk_r_1')
    // 待机默认走自然眨眼调度（睁眼 idle_1 为主，仅短闭合窗口切 idle_3），不再把 idle_3 当 3.5fps 循环帧；
    // 600ms 尚未到首次眨眼（1.2–2.4s），应保持睁眼 idle_1。
    expect(resolveXiaoXiOutfitDisplayFrame({ nowMs: 600, idleFps: 3.5, outfitId: 'sport' }).frameKey).toBe('idle_1')
  })

  it('待机自然眨眼：4 套穿搭首次眨眼 1.2–2.4s、单次闭合 120ms（偶发双眨 90ms）、间隔 2.8–5.6s、占空比 < 5%', () => {
    for (const id of XIAO_XI_OUTFIT_PACK_IDS) {
      const step = 5
      const horizonMs = 120000
      const closures: Array<{ start: number; duration: number }> = []
      let closedMs = 0
      let prevClosed = false
      let currentStart = -1
      let currentFrames = 0
      for (let t = 0; t <= horizonMs; t += step) {
        const closed = resolveXiaoXiOutfitIdleBlink(t, id).closed
        if (closed) closedMs += step
        if (closed && !prevClosed) {
          currentStart = t
          currentFrames = 0
        }
        if (closed) currentFrames += 1
        if (!closed && prevClosed) {
          closures.push({ start: currentStart, duration: currentFrames * step })
          currentStart = -1
          currentFrames = 0
        }
        prevClosed = closed
      }
      // 按起始间隔拆分眨眼事件：双眨的两段闭合相隔 120+150=270ms，归为同一次事件
      const events: number[] = []
      for (const c of closures) {
        const prevEventStart = events[events.length - 1]
        if (prevEventStart !== undefined && c.start - prevEventStart < 1000) continue
        events.push(c.start)
      }
      expect(events.length, id).toBeGreaterThan(15)
      expect(events[0], `${id} 首次眨眼延迟`).toBeGreaterThanOrEqual(XIAO_XI_OUTFIT_BLINK_FIRST_MIN_MS)
      expect(events[0], `${id} 首次眨眼延迟`).toBeLessThanOrEqual(XIAO_XI_OUTFIT_BLINK_FIRST_MAX_MS)
      for (let i = 1; i < events.length; i += 1) {
        const gap = events[i] - events[i - 1]
        expect(gap, `${id} 第 ${i} 次眨眼间隔`).toBeGreaterThanOrEqual(XIAO_XI_OUTFIT_BLINK_INTERVAL_MIN_MS - 10)
        expect(gap, `${id} 第 ${i} 次眨眼间隔`).toBeLessThanOrEqual(XIAO_XI_OUTFIT_BLINK_INTERVAL_MAX_MS + 10)
      }
      // 每段闭合长度只能是单眨 120ms 或双眨第二段 90ms（采样步长 5ms 误差 ≤ 1 步）
      for (const c of closures) {
        const allowed = [XIAO_XI_OUTFIT_BLINK_DURATION_MS, XIAO_XI_OUTFIT_BLINK_DOUBLE_DURATION_MS]
        expect(allowed.some((d) => Math.abs(c.duration - d) <= step), `${id} 闭合时长 ${c.duration}`).toBe(true)
      }
      // 占空比（闭眼时长 / 总时长）应接近真实眨眼 2–4%，且严格小于 5%（旧实现 25%）
      const duty = closedMs / horizonMs
      expect(duty, `${id} 眨眼占空比`).toBeGreaterThan(0.015)
      expect(duty, `${id} 眨眼占空比`).toBeLessThan(0.05)
    }
    // 双眨：第二次闭合紧跟在首次闭合 + 150ms 间隔之后，间隔常量保持 150ms
    expect(XIAO_XI_OUTFIT_BLINK_DOUBLE_GAP_MS).toBe(150)
    // 非法时间一律睁眼；同一种子结果确定，不同穿搭种子节奏彼此独立
    expect(resolveXiaoXiOutfitIdleBlink(Number.NaN, 'sport').closed).toBe(false)
    expect(resolveXiaoXiOutfitIdleBlink(-100, 'sport').closed).toBe(false)
    expect(resolveXiaoXiOutfitIdleBlink(5000, 'sport')).toEqual(resolveXiaoXiOutfitIdleBlink(5000, 'sport'))
    const firstBlinkOf = (id: string) => {
      for (let t = 0; t < 5000; t += 5) {
        if (resolveXiaoXiOutfitIdleBlink(t, id).closed) return t
      }
      return -1
    }
    const firstTimes = XIAO_XI_OUTFIT_PACK_IDS.map(firstBlinkOf)
    expect(firstTimes.every((t) => t > 0)).toBe(true)
    expect(new Set(firstTimes).size).toBeGreaterThan(1)
  })

  it('待机显示帧：大部分时间睁眼 idle_1 + 60fps 呼吸，仅闭眼窗口切 idle_3；拖拽/休息/睡眠冻结为 idle_1 且不呼吸', () => {
    for (const id of XIAO_XI_OUTFIT_PACK_IDS) {
      // 找一个闭眼时刻与一个睁眼时刻
      let closedAt = -1
      for (let t = 0; t < 5000; t += 1) {
        if (resolveXiaoXiOutfitIdleBlink(t, id).closed) {
          closedAt = t
          break
        }
      }
      expect(closedAt, id).toBeGreaterThan(0)
      const restingFrame = resolveXiaoXiOutfitDisplayFrame({ nowMs: closedAt, outfitId: id, staticIdle: id !== 'sport' })
      expect(restingFrame.frameKey, `${id} 闭眼窗口`).toBe('idle_3')
      expect(restingFrame.scaleY).toBeGreaterThanOrEqual(0.988)
      expect(restingFrame.scaleY).toBeLessThanOrEqual(1.012)
      const openFrame = resolveXiaoXiOutfitDisplayFrame({ nowMs: closedAt + 500, outfitId: id, staticIdle: id !== 'sport' })
      expect(openFrame.frameKey, `${id} 睁眼`).toBe('idle_1')
      expect(openFrame.scaleY).toBeGreaterThanOrEqual(0.988)
      expect(openFrame.scaleY).toBeLessThanOrEqual(1.012)
      // 冻结态（拖拽/休息/睡眠）不眨眼也不呼吸
      for (const frozen of [{ dragging: true }, { resting: true }, { sleeping: true }]) {
        const frame = resolveXiaoXiOutfitDisplayFrame({ nowMs: closedAt, outfitId: id, staticIdle: true, ...frozen })
        expect(frame.frameKey, `${id}/${Object.keys(frozen)[0]}`).toBe('idle_1')
        expect(frame.scaleY).toBe(1)
      }
    }
    // 连续 2 秒采样（60fps）：睁眼占比 > 90%，不再出现 25% 闭眼占空比
    let open = 0
    let total = 0
    for (let t = 2000; t < 4000; t += 16) {
      total += 1
      if (resolveXiaoXiOutfitDisplayFrame({ nowMs: t, outfitId: 'sport' }).frameKey === 'idle_1') open += 1
    }
    expect(open / total).toBeGreaterThan(0.9)
  })

  it('4 套服装均含 lifted 拎起 4 帧；ground/lifted 锚点分离配置，帧坐标合法且互异', () => {
    const root = readRootManifest()
    // 根清单：地面底部中心锚点保持兼容，另提供分状态 anchors（地面 / 拎起顶部抓取点）
    expect(root.anchors).toEqual({
      ground: { x: 0.5, y: 1.0 },
      lifted: { ...XIAO_XI_OUTFIT_LIFTED_ANCHOR },
    })
    expect(root.anchors?.lifted).toEqual({ x: 0.5, y: 0.14 })
    for (const id of XIAO_XI_OUTFIT_PACK_IDS) {
      const manifest = readOutfitManifest(id)
      // 地面锚点仍是底部中心 {0.5, 1.0}，拎起锚点单独为顶部抓取点 {0.5, 0.14}，两者不混用
      expect(manifest.anchor, id).toEqual({ x: 0.5, y: 1.0 })
      expect(manifest.anchors?.ground, id).toEqual({ x: 0.5, y: 1.0 })
      expect(manifest.anchors?.lifted, id).toEqual({ x: 0.5, y: 0.14 })
      expect(resolveXiaoXiOutfitAnchor(manifest, 'ground'), id).toEqual({ x: 0.5, y: 1.0 })
      expect(resolveXiaoXiOutfitAnchor(manifest, 'lifted'), id).toEqual({ x: 0.5, y: 0.14 })
      expect(resolveXiaoXiOutfitAnchor(null, 'lifted')).toEqual({ x: 0.5, y: 0.14 })
      expect(resolveXiaoXiOutfitAnchor(null, 'ground')).toEqual({ x: 0.5, y: 1.0 })

      const lifted = manifest.animations.lifted
      expect(lifted, `${id} 缺少 lifted 动画`).toBeTruthy()
      expect(lifted.kind, id).toBe('lifted')
      expect(lifted.frames, id).toEqual([...XIAO_XI_OUTFIT_LIFTED_FRAME_KEYS])
      expect(lifted.frames, id).toHaveLength(XIAO_XI_OUTFIT_LIFTED_FRAMES)
      expect(lifted.fps, id).toBe(8)
      expect(lifted.frameMs, id).toEqual([120, 100, 100, 100])
      expect(lifted.anchor, id).toEqual({ x: 0.5, y: 0.14 })
      expect(lifted.note, id).toContain('惊讶抓起')
      // 4 帧分别指向 4 个不同单元格（避免切帧时画面静止）
      const cells = lifted.frames.map((frame) => {
        const pos = resolveXiaoXiOutfitFramePos(manifest, frame)
        expect(pos, `${id}/${frame}`).not.toBeNull()
        return `${pos?.col},${pos?.row}`
      })
      expect(new Set(cells).size, id).toBe(XIAO_XI_OUTFIT_LIFTED_FRAMES)
      // 帧数仍与 frames 键数一致（合入后无孤立帧/缺帧）
      expect(manifest.frameCount).toBe(Object.keys(manifest.frames).length)
      expect(manifest.frameCount).toBe(33)
      // 缺失 lifted 帧时回退到 lifted 首帧，而不是地面 idle 帧
      expect(resolveXiaoXiOutfitFramePosWithFallback(manifest, 'lifted_missing')).toEqual(
        resolveXiaoXiOutfitFramePos(manifest, 'lifted_1'),
      )
      expect(resolveXiaoXiOutfitFramePosWithFallback(manifest, 'lifted_1')).toEqual(
        resolveXiaoXiOutfitFramePos(manifest, 'lifted_1'),
      )
    }
  })

  it('拎起帧决策：120ms 惊讶抓起 → 左/右快速拖对应 1/2 帧 → 停住/慢速闭眼悬停（lifted_4）并轻缓左右晃', () => {
    // 进入拎起后 120ms 内固定播 lifted_1（惊讶抓起），不受速度影响
    expect(resolveXiaoXiOutfitLiftedState({ elapsedMs: 0, vx: 2000 })).toEqual({
      frameKey: 'lifted_1', phase: 'grab', sway: false,
    })
    expect(resolveXiaoXiOutfitLiftedState({ elapsedMs: 119, vx: -2000 }).frameKey).toBe('lifted_1')
    // 过了抓取窗口：向左快速拖 → lifted_2（左晃）；向右快速拖 → lifted_3（右晃）
    expect(resolveXiaoXiOutfitLiftedState({ elapsedMs: 120, vx: -320 })).toEqual({
      frameKey: 'lifted_2', phase: 'left', sway: false,
    })
    expect(resolveXiaoXiOutfitLiftedState({ elapsedMs: 240, vx: 320 })).toEqual({
      frameKey: 'lifted_3', phase: 'right', sway: false,
    })
    // 速度阈值边界：±220 px/s 以内或停住/慢速 → lifted_4（闭眼乖巧悬停）并启用轻晃
    expect(resolveXiaoXiOutfitLiftedState({ elapsedMs: 400, vx: 0 })).toEqual({
      frameKey: 'lifted_4', phase: 'hover', sway: true,
    })
    expect(resolveXiaoXiOutfitLiftedState({ elapsedMs: 400, vx: 219 }).frameKey).toBe('lifted_4')
    expect(resolveXiaoXiOutfitLiftedState({ elapsedMs: 400, vx: -219 }).frameKey).toBe('lifted_4')
    expect(resolveXiaoXiOutfitLiftedState({ elapsedMs: 400, vx: 220 }).frameKey).toBe('lifted_3')
    expect(resolveXiaoXiOutfitLiftedState({ elapsedMs: 400, vx: -220 }).frameKey).toBe('lifted_2')
    // 速度失效（超过 120ms 没有新的 pointermove）按静止处理 → 回落到悬停帧
    expect(resolveXiaoXiOutfitLiftedState({ elapsedMs: 500, vx: 1800, vxAgeMs: 121 })).toEqual({
      frameKey: 'lifted_4', phase: 'hover', sway: true,
    })
    expect(resolveXiaoXiOutfitLiftedState({ elapsedMs: 500, vx: 1800, vxAgeMs: 80 }).frameKey).toBe('lifted_3')
    // 松手自由落体：冻结为惊讶帧，落地后由地面状态接管
    expect(resolveXiaoXiOutfitLiftedState({ elapsedMs: 500, vx: 0, falling: true })).toEqual({
      frameKey: 'lifted_1', phase: 'falling', sway: false,
    })

    // 悬停轻晃：±3% 水平偏移 + 轻微倾斜，周期 1.3s；reducedMotion 时完全静止
    const samples = [0, 162.5, 325, 487.5, 650, 812.5, 975, 1137.5, 1300].map((t) =>
      resolveXiaoXiOutfitLiftSway(t),
    )
    expect(samples[0]).toEqual({ offsetXRatio: 0, rotation: 0 })
    expect(samples[2].offsetXRatio).toBeCloseTo(0.03, 6)
    expect(samples[6].offsetXRatio).toBeCloseTo(-0.03, 6)
    expect(samples[8].offsetXRatio).toBeCloseTo(0, 6)
    for (const sample of samples) {
      expect(Math.abs(sample.offsetXRatio)).toBeLessThanOrEqual(0.03 + 1e-9)
      expect(Math.abs(sample.rotation)).toBeLessThanOrEqual(0.045 + 1e-9)
    }
    expect(resolveXiaoXiOutfitLiftSway(325, true)).toEqual({ offsetXRatio: 0, rotation: 0 })
    expect(resolveXiaoXiOutfitLiftSway(Number.NaN)).toEqual({ offsetXRatio: 0, rotation: 0 })

    // 拎起→松手收尾：150ms 内缓动回正，首帧保留原偏移，末帧归零，单调收敛
    const releaseFrom = { offsetXRatio: 0.024, rotation: 0.036 }
    expect(XIAO_XI_OUTFIT_LIFT_SWAY_RELEASE_MS).toBe(150)
    expect(resolveXiaoXiOutfitLiftSwayRelease(0, releaseFrom)).toEqual(releaseFrom)
    const mid = resolveXiaoXiOutfitLiftSwayRelease(75, releaseFrom)
    expect(mid.offsetXRatio).toBeCloseTo(0.006, 6)
    expect(mid.rotation).toBeCloseTo(0.009, 6)
    expect(resolveXiaoXiOutfitLiftSwayRelease(150, releaseFrom)).toEqual({ offsetXRatio: 0, rotation: 0 })
    expect(resolveXiaoXiOutfitLiftSwayRelease(400, releaseFrom)).toEqual({ offsetXRatio: 0, rotation: 0 })
    expect(resolveXiaoXiOutfitLiftSwayRelease(Number.NaN, releaseFrom)).toEqual(releaseFrom)
    expect(resolveXiaoXiOutfitLiftSwayRelease(50, { offsetXRatio: Number.NaN, rotation: 0.02 }).offsetXRatio).toBe(0)
  })

  it('显示帧决策：lifted 分支使用拎起帧与顶部锚点；地面/行走/待机仍使用底部中心锚点', () => {
    for (const pack of XIAO_XI_OUTFIT_PACK_IDS) {
      const manifest = readOutfitManifest(pack)
      const base = {
        walking: true,
        turning: true,
        walkFrameKey: 'walk_r_2',
        walkDistancePx: 20,
        nowMs: 1600,
        staticIdle: pack !== 'sport',
      }
      // 拎起优先于行走/转身：按 liftFrameKey 直接取 lifted_N，使用顶部抓取锚点且不平移呼吸缩放
      for (const frameKey of XIAO_XI_OUTFIT_LIFTED_FRAME_KEYS) {
        const frame = resolveXiaoXiOutfitDisplayFrame({ ...base, lifted: true, liftFrameKey: frameKey })
        expect(frame.frameKey, `${pack}/${frameKey}`).toBe(frameKey)
        expect(resolveXiaoXiOutfitFramePos(manifest, frame.frameKey)).not.toBeNull()
        expect(frame.lifted).toBe(true)
        expect(frame.anchor).toEqual({ x: 0.5, y: 0.14 })
        expect(frame.scaleY).toBe(1)
        expect(frame.sway).toBe(frameKey === 'lifted_4')
      }
      // 缺省 liftFrameKey 时按拎起时钟/速度现场推导：抓取窗口内 → lifted_1
      const derived = resolveXiaoXiOutfitDisplayFrame({ ...base, lifted: true, liftedElapsedMs: 40, liftedVx: -900 })
      expect(derived.frameKey).toBe('lifted_1')
      expect(derived.anchor).toEqual({ x: 0.5, y: 0.14 })
      const derivedHover = resolveXiaoXiOutfitDisplayFrame({ ...base, lifted: true, liftedElapsedMs: 300, liftedVx: 0 })
      expect(derivedHover.frameKey).toBe('lifted_4')
      expect(derivedHover.sway).toBe(true)
      const derivedFalling = resolveXiaoXiOutfitDisplayFrame({
        ...base, lifted: true, liftedElapsedMs: 300, liftedVx: 1200, liftedFalling: true,
      })
      expect(derivedFalling.frameKey).toBe('lifted_1')
      expect(derivedFalling.sway).toBe(false)

      // 非拎起：无论行走/掉头/待机，锚点始终为底部中心 {0.5, 1.0}
      expect(resolveXiaoXiOutfitDisplayFrame({ ...base, lifted: false }).anchor).toEqual({ x: 0.5, y: 1.0 })
      expect(resolveXiaoXiOutfitDisplayFrame({ ...base, lifted: false }).lifted).toBe(false)
      expect(resolveXiaoXiOutfitDisplayFrame({ nowMs: 600, idleFps: 3.5 }).anchor).toEqual({ x: 0.5, y: 1.0 })
      expect(resolveXiaoXiOutfitDisplayFrame({ nowMs: 600, idleFps: 3.5 }).sway).toBe(false)
    }
  })
})
