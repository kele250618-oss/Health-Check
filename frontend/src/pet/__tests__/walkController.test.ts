import { describe, expect, it } from 'vitest'
import {
  DEFAULT_WALK_FRAME_SET,
  PATROL_APPROACH_DECEL_PX,
  PATROL_BOUNDARY_MIN_SPEED_FACTOR,
  PATROL_SPEED_MAX,
  PATROL_SPEED_MIN,
  PATROL_START_ACCEL_MS,
  PATROL_TURN_DURATION_MS,
  PATROL_WALK_FRAME_MAX_MS,
  PATROL_WALK_FRAME_MIN_MS,
  PATROL_WALK_FRAME_MS,
  PATROL_WALK_STRIDE_PX,
  DEFAULT_PATROL_WALK_FRAME_MS,
  XIAO_XI_WALK24_FRAME_SET,
  XIAO_XI_WALK24_TOPOLOGY,
  WalkController,
  WalkCycle,
  computePatrolDistances,
  computePatrolStepRange,
  computePatrolTrack,
  createWalk24FrameSet,
  effectivePatrolSidebarRight,
  patrolApproachSpeedFactor,
  patrolBoundaryTurnKind,
  patrolBoundaryTurnSequence,
  patrolGentleTurnSequence,
  patrolLoopForFacing,
  patrolStartDistancePx,
  patrolStartSliceDistancePx,
  patrolStartSpeedFactor,
  pickPatrolStep,
  planPatrolTarget,
  samplePatrolLoop,
  samplePatrolTurn,
} from '@/pet/walkController'
import {
  XIAOXI_PATROL_GENTLE_TURN,
  XIAOXI_PATROL_SEQUENCE,
  resolveXiaoXiPatrolDraw,
  xiaoXiPatrolFrameUrl,
  xiaoXiPatrolLegacyDomAction,
  xiaoXiPatrolSheetCandidates,
} from '@/config/xiaoxiPatrol'
import { PET_PATROL_STATES } from '@/pet/PetAnimationFSM'

describe('WalkCycle: 显式帧组与闭环相位（旧 24 帧/通用循环兼容）', () => {
  it('24 帧参考图拓扑：01–07 朝右、08–12 转向正面、13–24 朝左，三组互斥且循环不混入转向帧', () => {
    expect(XIAO_XI_WALK24_TOPOLOGY.right).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(XIAO_XI_WALK24_TOPOLOGY.turn).toEqual([7, 8, 9, 10, 11])
    expect(XIAO_XI_WALK24_TOPOLOGY.left).toEqual([12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23])

    const set = createWalk24FrameSet()
    expect(set).toEqual(XIAO_XI_WALK24_FRAME_SET)
    expect(new Set([...set.right, ...set.turn, ...set.left]).size).toBe(24)

    const cycle = new WalkCycle({ frames: set, frameIntervalMs: 100 })
    cycle.start(1)
    const rightSeen = [cycle.snapshot(1).frameKey]
    for (let i = 0; i < 7; i += 1) {
      rightSeen.push(cycle.advance(100, 1, 'walk').frameKey)
      expect(set.turn).not.toContain(rightSeen[rightSeen.length - 1])
    }
    expect(rightSeen).toEqual([...set.right, set.right[0]])

    cycle.reset()
    cycle.start(-1)
    const leftSeen = [cycle.snapshot(-1).frameKey]
    for (let i = 0; i < 12; i += 1) {
      leftSeen.push(cycle.advance(100, -1, 'walk').frameKey)
      expect(set.turn).not.toContain(leftSeen[leftSeen.length - 1])
    }
    expect(leftSeen).toEqual([...set.left, set.left[0]])
  })

  it('默认帧组：直行循环只用 walk_1..walk_3，walk_4 仅作为转身过渡帧', () => {
    expect(DEFAULT_WALK_FRAME_SET.right).toEqual(['walk_1', 'walk_2', 'walk_3'])
    expect(DEFAULT_WALK_FRAME_SET.turn).toEqual(['walk_4'])
    const cycle = new WalkCycle({ frameIntervalMs: 100 })
    cycle.start(1)
    const seen = [cycle.snapshot(1).frameKey]
    for (let i = 0; i < 5; i += 1) seen.push(cycle.advance(100, 1, 'walk').frameKey)
    expect(seen).toEqual(['walk_1', 'walk_2', 'walk_3', 'walk_1', 'walk_2', 'walk_3'])
    expect(cycle.turnFrame(0.5)).toBe('walk_4')
  })
})

describe('巡逻素材时序与纯函数数学规则', () => {
  it('素材包巡逻时序：walk 4 拍×100ms（向右/向左各 4 拍，无 bump/turn）；碰边转身 180/130/110/120 合计 540ms', () => {
    expect(XIAOXI_PATROL_SEQUENCE.walkRightLoop.map((f) => `${f.frame}:${f.ms}`)).toEqual([
      'walk_r_1:100', 'walk_r_2:100', 'walk_r_3:100', 'walk_r_2:100',
    ])
    expect(XIAOXI_PATROL_SEQUENCE.walkLeftLoop.map((f) => `${f.frame}:${f.ms}`)).toEqual([
      'walk_l_1:100', 'walk_l_2:100', 'walk_l_3:100', 'walk_l_2:100',
    ])
    expect(XIAOXI_PATROL_SEQUENCE.turnRightToLeft.map((f) => `${f.frame}:${f.ms}`)).toEqual([
      'bump_r_brake:180', 'bump_r_pivot:130', 'turn_front:110', 'turn_l:120',
    ])
    expect(XIAOXI_PATROL_SEQUENCE.turnLeftToRight.map((f) => `${f.frame}:${f.ms}`)).toEqual([
      'bump_l_brake:180', 'bump_l_pivot:130', 'turn_front:110', 'turn_r:120',
    ])
    expect(XIAOXI_PATROL_GENTLE_TURN.rightToLeft.map((f) => `${f.frame}:${f.ms}`)).toEqual(['turn_front:90', 'turn_l:100'])
    expect(XIAOXI_PATROL_GENTLE_TURN.leftToRight.map((f) => `${f.frame}:${f.ms}`)).toEqual(['turn_front:90', 'turn_r:100'])
    expect(PATROL_TURN_DURATION_MS).toBe(540)

    const right = samplePatrolLoop(patrolLoopForFacing(1), 0)
    expect(right.frame).toBe('walk_r_1')
    expect(samplePatrolLoop(patrolLoopForFacing(1), 99).frame).toBe('walk_r_1')
    expect(samplePatrolLoop(patrolLoopForFacing(1), 100).frame).toBe('walk_r_2')
    expect(samplePatrolLoop(patrolLoopForFacing(1), 200).frame).toBe('walk_r_3')
    expect(samplePatrolLoop(patrolLoopForFacing(1), 400).frame).toBe('walk_r_1')
    expect(samplePatrolLoop(patrolLoopForFacing(1), 500).frame).toBe('walk_r_2')

    const turn = patrolBoundaryTurnSequence('rightToLeft')
    expect(samplePatrolTurn(turn, 0).frame).toBe('bump_r_brake')
    expect(samplePatrolTurn(turn, 179).frame).toBe('bump_r_brake')
    expect(samplePatrolTurn(turn, 180).frame).toBe('bump_r_pivot')
    expect(samplePatrolTurn(turn, 309).frame).toBe('bump_r_pivot')
    expect(samplePatrolTurn(turn, 310).frame).toBe('turn_front')
    expect(samplePatrolTurn(turn, 419).frame).toBe('turn_front')
    expect(samplePatrolTurn(turn, 420).frame).toBe('turn_l')
    const end = samplePatrolTurn(turn, 540)
    expect(end.frame).toBe('turn_l')
    expect(end.finished).toBe(true)
    expect(end.totalMs).toBe(540)
    expect(patrolGentleTurnSequence('leftToRight').map((f) => f.frame)).toEqual(['turn_front', 'turn_r'])
  })

  it('起步/减速纯函数：180ms ease-out 加速；距边界 <=36px 二次减速至 35%，目标线性降速至 8%', () => {
    expect(PATROL_START_ACCEL_MS).toBe(180)
    expect(patrolStartSpeedFactor(0)).toBe(0)
    expect(patrolStartSpeedFactor(90)).toBeCloseTo(0.75, 6)
    expect(patrolStartSpeedFactor(180)).toBe(1)
    expect(patrolStartSpeedFactor(360)).toBe(1)
    let prev = -1
    for (let t = 0; t <= 180; t += 15) {
      const f = patrolStartSpeedFactor(t)
      expect(f).toBeGreaterThanOrEqual(prev)
      prev = f
    }
    // 100px/s：180ms ease-out 加速段积分位移 = 100 × 0.18 × 2/3 = 12px
    expect(patrolStartDistancePx(100, 180)).toBeCloseTo(12, 6)
    expect(patrolStartDistancePx(100, 180 + 50)).toBeCloseTo(17, 6)
    expect(patrolStartSliceDistancePx(100, 160, 210)).toBeCloseTo(
      patrolStartDistancePx(100, 210) - patrolStartDistancePx(100, 160), 6,
    )
    expect(patrolStartSliceDistancePx(100, 160, 210)).toBeCloseTo(12 + 3 - patrolStartDistancePx(100, 160), 6)
    // 帧率无关：10ms×18 分片之和 == 一次 180ms 积分
    let sliced = 0
    for (let t = 0; t < 180; t += 10) sliced += patrolStartSliceDistancePx(100, t, t + 10)
    expect(sliced).toBeCloseTo(12, 6)

    expect(PATROL_APPROACH_DECEL_PX).toBe(36)
    expect(patrolApproachSpeedFactor(36, 'boundary')).toBe(1)
    expect(patrolApproachSpeedFactor(18, 'boundary')).toBeCloseTo(0.5125, 6)
    expect(patrolApproachSpeedFactor(0, 'boundary')).toBeCloseTo(PATROL_BOUNDARY_MIN_SPEED_FACTOR, 6)
    expect(patrolApproachSpeedFactor(0, 'boundary')).toBeCloseTo(0.35, 6)
    expect(patrolApproachSpeedFactor(36, 'target')).toBe(1)
    expect(patrolApproachSpeedFactor(18, 'target')).toBeCloseTo(0.5, 6)
    expect(patrolApproachSpeedFactor(0, 'target')).toBeCloseTo(0.08, 6)
    // 边界减速单调递减（距离越小速度越低）
    let prevF = 1.01
    for (let d = 36; d >= 0; d -= 6) {
      const f = patrolApproachSpeedFactor(d, 'boundary')
      expect(f).toBeLessThanOrEqual(prevF + 1e-9)
      prevF = f
    }
  })

  it('边界公式：窄屏/无侧栏 sidebarRight=0；minX=max(12,sidebarRight+12)；maxX=max(minX, vw-petW-12)', () => {
    expect(effectivePatrolSidebarRight(260, 600)).toBe(0)
    expect(effectivePatrolSidebarRight(260, 1440)).toBe(260)
    expect(effectivePatrolSidebarRight(-10, 1440)).toBe(0)

    expect(computePatrolTrack({ viewportWidth: 1440, petWidth: 96, sidebarRight: 0 })).toEqual({
      minX: 12, maxX: 1332, trackWidth: 1320, sidebarRight: 0,
    })
    expect(computePatrolTrack({ viewportWidth: 1440, petWidth: 96, sidebarRight: 260 })).toEqual({
      minX: 272, maxX: 1332, trackWidth: 1060, sidebarRight: 260,
    })
    // 缩放 1.25x：petWidth = 120
    expect(computePatrolTrack({ viewportWidth: 1440, petWidth: 120, sidebarRight: 200 })).toEqual({
      minX: 212, maxX: 1308, trackWidth: 1096, sidebarRight: 200,
    })
    // 窄屏即使传入 sidebarRight 也回退 0
    expect(computePatrolTrack({ viewportWidth: 600, petWidth: 96, sidebarRight: 260 })).toEqual({
      minX: 12, maxX: 492, trackWidth: 480, sidebarRight: 0,
    })
    // maxX 不低于 minX
    expect(computePatrolTrack({ viewportWidth: 320, petWidth: 400, sidebarRight: 0 }).maxX).toBe(12)

    expect(computePatrolDistances(100, 12, 300)).toEqual({ distToLeft: 88, distToRight: 200 })
    expect(computePatrolDistances(0, 12, 300)).toEqual({ distToLeft: 0, distToRight: 300 })
  })

  it('步距范围：min(120,width*0.25) ~ min(420,width*0.65)；轨道 <120 不出门', () => {
    expect(computePatrolStepRange(1320)).toEqual({ minStep: 120, maxStep: 420 })
    expect(computePatrolStepRange(200)).toEqual({ minStep: 50, maxStep: 130 })
    expect(computePatrolStepRange(119.9)).toEqual({ minStep: 0, maxStep: 0 })
    expect(pickPatrolStep(200, () => 0)).toBeCloseTo(50)
    expect(pickPatrolStep(200, () => 1)).toBeCloseTo(130)
    expect(pickPatrolStep(80, () => 0.5)).toBe(0)

    const tooNarrow = planPatrolTarget({ x: 30, direction: 1, minX: 12, maxX: 100, trackWidth: 88 })
    expect(tooNarrow.tooNarrow).toBe(true)
    expect(tooNarrow.step).toBe(0)
    expect(tooNarrow.targetX).toBe(30)
  })

  it('出发前方向剩余 <48 直接改向更大剩余侧；targetX 钳制在轨道内', () => {
    const nearRight = planPatrolTarget({
      x: 290, direction: 1, minX: 12, maxX: 300, trackWidth: 288, random: () => 1,
    })
    expect(nearRight.switchedDirection).toBe(true)
    expect(nearRight.direction).toBe(-1)
    expect(nearRight.targetX).toBeGreaterThanOrEqual(12)
    expect(nearRight.targetX).toBeLessThan(290)

    const nearLeft = planPatrolTarget({
      x: 22, direction: -1, minX: 12, maxX: 300, trackWidth: 288, random: () => 0,
    })
    expect(nearLeft.switchedDirection).toBe(true)
    expect(nearLeft.direction).toBe(1)
    expect(nearLeft.targetX).toBe(22 + 72) // width 288 * 0.25 = 72

    const clamped = planPatrolTarget({
      x: 100, direction: 1, minX: 12, maxX: 192, trackWidth: 180, random: () => 1,
    })
    expect(clamped.step).toBeCloseTo(117) // 180 * 0.65
    expect(clamped.targetX).toBe(192)
  })

  it('精确触边容差 TURN_EPSILON=2', () => {
    expect(patrolBoundaryTurnKind(1330, 1, 12, 1332)).toBe('rightToLeft')
    expect(patrolBoundaryTurnKind(1329.9, 1, 12, 1332)).toBeNull()
    expect(patrolBoundaryTurnKind(14, -1, 12, 1332)).toBe('leftToRight')
    expect(patrolBoundaryTurnKind(14.1, -1, 12, 1332)).toBeNull()
    expect(patrolBoundaryTurnKind(14, 1, 12, 1332)).toBeNull()
  })

  it('素材解析：sport 命中原生 13 帧；其余穿搭行走与转身按旧素材朝左实际朝向镜像回退', () => {
    expect(resolveXiaoXiPatrolDraw('walk_l_1', true, 'left')).toEqual({
      pose: 'walk_l_1', mirror: false, nativePatrol: true,
    })
    expect(resolveXiaoXiPatrolDraw('bump_l_brake', true, 'left')).toEqual({
      pose: 'bump_l_brake', mirror: false, nativePatrol: true,
    })
    // 无原生转身帧时不再整段定格 idle：bump 沿用旧朝向，turn_l/turn_r 取新朝向，turn_front 才正面。
    expect(resolveXiaoXiPatrolDraw('bump_r_pivot', false, 'right')).toEqual({
      pose: 'walk_1', mirror: true, nativePatrol: false,
    })
    expect(resolveXiaoXiPatrolDraw('turn_l', false, 'left')).toEqual({
      pose: 'walk_1', mirror: false, nativePatrol: false,
    })
    expect(resolveXiaoXiPatrolDraw('turn_r', false, 'left')).toEqual({
      pose: 'walk_1', mirror: true, nativePatrol: false,
    })
    expect(resolveXiaoXiPatrolDraw('turn_front', false, 'left')).toEqual({
      pose: 'idle', mirror: false, nativePatrol: false,
    })
    expect(resolveXiaoXiPatrolDraw('walk_l_2', false, 'left')).toEqual({
      pose: 'walk_2', mirror: false, nativePatrol: false,
    })
    expect(resolveXiaoXiPatrolDraw('walk_r_2', false, 'right')).toEqual({
      pose: 'walk_2', mirror: true, nativePatrol: false,
    })
    expect(xiaoXiPatrolSheetCandidates('sport')).toHaveLength(2)
    expect(xiaoXiPatrolSheetCandidates('review')).toEqual([])
    expect(xiaoXiPatrolFrameUrl('sport', 'turn_front', 'webp')).toContain('/pet/patrol/sport/frames/turn_front.webp')
    expect(xiaoXiPatrolFrameUrl('sport', 'nope', 'webp')).toBe('')
    expect(xiaoXiPatrolLegacyDomAction('walk_r_1')).toBe('walk_a')
    expect(xiaoXiPatrolLegacyDomAction('walk_r_2')).toBe('walk_b')
    expect(xiaoXiPatrolLegacyDomAction('walk_r_3')).toBe('walk_c')
    expect(xiaoXiPatrolLegacyDomAction('turn_front')).toBe('idle')
  })
})

describe('WalkController: 精确散步、碰边四段转身与保护', () => {
  const wideBounds = { left: 12, right: 1332, y: 796 }
  const narrowBounds = { left: 12, right: 300, y: 796 } // width 288

  function makeController(options: Partial<ConstructorParameters<typeof WalkController>[0]> = {}) {
    return new WalkController({
      x: 200,
      y: 796,
      facing: 1,
      bounds: wideBounds,
      speed: 64,
      patrolIdleMs: 6500,
      random: () => 0,
      ...options,
    })
  }

  it.each([1, -1] as const)('GIF 方向 %i 每 100ms 换拍，起步到触边保持匀速', facing => {
    const c = makeController({ x: 150, facing, bounds: narrowBounds })
    const side = facing === 1 ? 'r' : 'l'
    for (let t = 10; t <= 1300; t += 10) {
      const s = c.step(10, { fullPatrol: true, speed: 100 })
      expect(s.frameKey).toBe('walk_' + side + '_' + [1, 2, 3, 2][Math.floor(t / 100) % 4])
      expect(s.x).toBeCloseTo(150 + facing * t / 10, 6)
      expect(s.vx).toBe(facing * 100)
    }
  })

  it.each([1, -1] as const)('连续巡逻恢复时方向 %i 距边 12px 仍然走到边界，转身计时不丢帧', facing => {
    const edge = facing === 1 ? narrowBounds.right : narrowBounds.left
    const c = makeController({ x: edge - facing * 12, facing, bounds: narrowBounds, random: () => { throw new Error('连续巡逻不能随机选步距') } })
    const opts = { fullPatrol: true, speed: 100 }
    c.step(50, opts)
    const near = c.step(50, opts)
    expect(near.x).toBe(edge - facing * 2)
    expect(near.vx).toBe(facing * 100)
    const hit = c.step(40, opts)
    expect(hit.x).toBe(edge)
    expect(hit.turnRemainingMs).toBe(520)
    for (let i = 0; i < 10; i++) expect(c.step(50, opts).x).toBe(edge)
    const away = c.step(30, opts)
    expect(away.x).toBe(edge - facing)
    expect(away.facing).toBe(-facing)
  })

  it('自动和手动散步如 GIF 连续往返，不在中途切 idle，触边四拍后反向', () => {
    const c = makeController({ x: 12, bounds: narrowBounds })
    const turns: string[] = []
    let previous = ''
    for (let i = 0; i < 800 && turns.length < 8; i++) {
      const s = c.step(20, { fullPatrol: true, speedMultiplier: 2 })
      expect(s.speed).toBe(PATROL_SPEED_MAX)
      expect(s.state).not.toBe('idle')
      if (s.turning) {
        expect(s.vx).toBe(0)
        if (previous !== s.frameKey) turns.push(s.frameKey)
      } else {
        expect(s.targetX).toBe(s.facing === 1 ? 300 : 12)
        expect(s.facing === 1 ? s.distToRight : s.distToLeft).toBeGreaterThan(0)
        expect(Math.abs(s.vx)).toBeLessThanOrEqual(PATROL_SPEED_MAX + 1e-6)
        expect(s.vx * s.facing).toBeGreaterThanOrEqual(-1e-9)
      }
      previous = s.frameKey
    }
    expect(turns).toEqual(['bump_r_brake','bump_r_pivot','turn_front','turn_l',
      'bump_l_brake','bump_l_pivot','turn_front','turn_r'])
  })

  it.each([[298, 1, 'bump_r_brake'], [14, -1, 'bump_l_brake']] as const)(
    '恰好位于容差边界 x=%i 时立即钳制转身', (x, facing, pose) => {
      const s = makeController({ x, facing, bounds: narrowBounds }).step(16)
      expect(s).toMatchObject({ x: facing === 1 ? 300 : 12, frameKey: pose, vx: 0 })
    })

  it('右向触边：立即 x=maxX、vx=0，完整播放 540ms 四段帧后翻面并重新规划向左步距', () => {
    const controller = makeController({ x: 300, y: 796, facing: 1, bounds: narrowBounds })
    const first = controller.step(16, { bounds: narrowBounds, active: true, speed: 100 })
    expect(first.state).toBe('turn')
    expect(first.turnKind).toBe('rightToLeft')
    expect(first.x).toBe(300)
    expect(first.vx).toBe(0)
    expect(first.frameKey).toBe('bump_r_brake')
    expect(first.facing).toBe(1)
    expect(first.y).toBe(796)

    // 10ms 步进核对各阶段边界：180/130/110/120 → 总计 540ms
    const expectTurnAt = (elapsed: number, frame: string, stageIndex: number) => {
      const c = makeController({ x: 300, y: 796, facing: 1, bounds: narrowBounds })
      c.step(1, { bounds: narrowBounds, active: true, speed: 100 })
      let snap = c.snapshot()
      let advanced = 0
      while (advanced < elapsed) {
        const chunk = Math.min(10, elapsed - advanced)
        snap = c.step(chunk, { bounds: narrowBounds, active: true, speed: 100 })
        advanced += chunk
      }
      expect(snap.state).toBe('turn')
      expect(snap.vx).toBe(0)
      expect(snap.x).toBe(300)
      expect(snap.facing).toBe(1)
      expect(snap.frameKey).toBe(frame)
      expect(snap.turnStageIndex).toBe(stageIndex)
    }
    expectTurnAt(0, 'bump_r_brake', 0)
    expectTurnAt(179, 'bump_r_brake', 0)
    expectTurnAt(180, 'bump_r_pivot', 1)
    expectTurnAt(309, 'bump_r_pivot', 1)
    expectTurnAt(310, 'turn_front', 2)
    expectTurnAt(419, 'turn_front', 2)
    expectTurnAt(420, 'turn_l', 3)
    expectTurnAt(539, 'turn_l', 3)

    // 540ms 整：翻面 → 向左并规划下一步（起步 vx 从 0 由 ease-out 加速拉起）
    const c2 = makeController({ x: 300, y: 796, facing: 1, bounds: narrowBounds })
    c2.step(1, { bounds: narrowBounds, active: true, speed: 100 })
    let snap = c2.snapshot()
    for (let i = 0; i < 53; i += 1) {
      snap = c2.step(10, { bounds: narrowBounds, active: true, speed: 100 })
    }
    expect(snap.state).toBe('turn')
    expect(snap.turnRemainingMs).toBe(10)
    snap = c2.step(10, { bounds: narrowBounds, active: true, speed: 100 })
    expect(snap.state).toBe('walk')
    expect(snap.facing).toBe(-1)
    expect(snap.vx).toBe(0)
    expect(snap.frameKey).toBe('walk_l_1')
    expect(snap.x).toBe(300)
    expect(snap.y).toBe(796)
    expect(snap.targetX).not.toBeNull()
    expect(snap.targetX!).toBeLessThan(300)
    expect(snap.stepDistance).toBeGreaterThanOrEqual(72) // 288 * 0.25
    expect(snap.stepDistance).toBeLessThanOrEqual(187.2) // 288 * 0.65

    // 下一帧才开始真实位移，且 vx 为小正数（不是从 0 瞬跳到全速）
    const accel = c2.step(10, { bounds: narrowBounds, active: true, speed: 100 })
    expect(accel.state).toBe('walk')
    expect(accel.x).toBeLessThan(300)
    expect(accel.x).toBeGreaterThan(299.9)
    expect(accel.vx).toBeCloseTo(-100 * patrolStartSpeedFactor(10), 6)
  })

  it('左向触边：播放 turnLeftToRight（bump_l_brake → bump_l_pivot → turn_front → turn_r）后向右走', () => {
    const controller = makeController({ x: 12, y: 796, facing: -1, bounds: narrowBounds })
    let snap = controller.step(10, { bounds: narrowBounds, active: true, speed: 100 })
    expect(snap.state).toBe('turn')
    expect(snap.turnKind).toBe('leftToRight')
    expect(snap.frameKey).toBe('bump_l_brake')
    expect(snap.x).toBe(12)
    expect(snap.facing).toBe(-1)
    for (let i = 0; i < 17; i += 1) {
      snap = controller.step(10, { bounds: narrowBounds, active: true, speed: 100 })
      expect(snap.vx).toBe(0)
      expect(snap.x).toBe(12)
    }
    // 170ms：仍在 bump_l_brake，剩 10ms
    expect(snap.frameKey).toBe('bump_l_brake')
    expect(snap.turnRemainingMs).toBe(370)
    snap = controller.step(10, { bounds: narrowBounds, active: true, speed: 100 })
    // 180ms：bump_l_pivot
    expect(snap.frameKey).toBe('bump_l_pivot')
    for (let i = 0; i < 12; i += 1) snap = controller.step(10, { bounds: narrowBounds, active: true, speed: 100 })
    expect(snap.frameKey).toBe('bump_l_pivot')
    snap = controller.step(10, { bounds: narrowBounds, active: true, speed: 100 })
    // 310ms：turn_front
    expect(snap.frameKey).toBe('turn_front')
    expect(snap.facing).toBe(-1)
    for (let i = 0; i < 10; i += 1) snap = controller.step(10, { bounds: narrowBounds, active: true, speed: 100 })
    expect(snap.frameKey).toBe('turn_front')
    snap = controller.step(10, { bounds: narrowBounds, active: true, speed: 100 })
    // 420ms：turn_r
    expect(snap.frameKey).toBe('turn_r')
    expect(snap.turnKind).toBe('leftToRight')
    for (let i = 0; i < 11; i += 1) snap = controller.step(10, { bounds: narrowBounds, active: true, speed: 100 })
    // 510ms：仍在 turn_r，剩 10ms
    expect(snap.state).toBe('turn')
    expect(snap.facing).toBe(-1)
    expect(snap.turnRemainingMs).toBe(10)
    snap = controller.step(10, { bounds: narrowBounds, active: true, speed: 100 })
    // 540ms 整完成翻面
    expect(snap.state).toBe('walk')
    expect(snap.facing).toBe(1)
    expect(snap.frameKey).toBe('walk_r_1')
    expect(snap.vx).toBe(0)
    expect(snap.targetX!).toBeGreaterThan(12)
    expect(snap.y).toBe(796)
  })

  it('转身阶段进度 0..1 精确对应 180/130/110/120ms，供微弹性采样', () => {
    const opts = { bounds: narrowBounds, active: true, speed: 100 }
    const c = makeController({ x: 300, y: 796, facing: 1, bounds: narrowBounds })
    c.step(1, opts)
    let s = c.step(45, opts)
    s = c.step(45, opts) // 90ms / 180ms
    expect(s.frameKey).toBe('bump_r_brake')
    expect(s.turnStageProgress).toBeCloseTo(0.5, 6)
    s = c.step(45, opts)
    s = c.step(45, opts) // 180ms → pivot 起点
    expect(s.frameKey).toBe('bump_r_pivot')
    expect(s.turnStageProgress).toBeCloseTo(0, 6)
    s = c.step(40, opts)
    s = c.step(25, opts) // 180 + 65 = 245ms → pivot 50%
    expect(s.frameKey).toBe('bump_r_pivot')
    expect(s.turnStageProgress).toBeCloseTo(0.5, 6)
    s = c.step(40, opts)
    s = c.step(25, opts) // 310ms → turn_front 起点
    expect(s.frameKey).toBe('turn_front')
    expect(s.turnStageProgress).toBeCloseTo(0, 6)
    s = c.step(40, opts)
    s = c.step(40, opts)
    s = c.step(30, opts) // 420ms → turn_l 起点
    expect(s.frameKey).toBe('turn_l')
    expect(s.turnStageProgress).toBeCloseTo(0, 6)
    s = c.step(40, opts)
    s = c.step(40, opts)
    s = c.step(40, opts) // 540ms → 完成
    expect(s.state).toBe('walk')
    expect(s.frameKey).toBe('walk_l_1')
    expect(s.vx).toBe(0)
  })

  it('行走帧由独立时间时钟驱动：默认 100ms/帧、严格 四拍循环 walk_r_1→2→3→2，与位移解耦', () => {
    const controller = makeController({ x: 200, facing: 1, speed: 100, random: () => 0 })
    let snap = controller.step(1, { bounds: wideBounds, active: true, speed: 100 })
    expect(snap.state).toBe('walk')
    expect(snap.patrolStateId).toBe(PET_PATROL_STATES.WALK_RIGHT)
    expect(snap.frameKey).toBe('walk_r_1')
    expect(snap.walkFrameMs).toBe(100)
    expect(PATROL_WALK_FRAME_MS).toBe(100)
    expect(DEFAULT_PATROL_WALK_FRAME_MS).toBe(100)
    expect(PATROL_WALK_FRAME_MIN_MS).toBe(80)
    expect(PATROL_WALK_FRAME_MAX_MS).toBe(200)
    let previousKey = snap.frameKey
    let elapsed = 1
    const transitions: Array<{ key: string; elapsed: number; walkElapsedMs: number; patrolStateId: string }> = []
    for (let i = 0; i < 300 && transitions.length < 7; i += 1) {
      snap = controller.step(10, { bounds: wideBounds, active: true, speed: 100 })
      elapsed += 10
      expect(snap.state).toBe('walk') // 行走中途不插 idle
      expect(snap.patrolStateId).toBe(PET_PATROL_STATES.WALK_RIGHT)
      if (snap.frameKey !== previousKey) {
        transitions.push({ key: snap.frameKey, elapsed, walkElapsedMs: snap.walkElapsedMs, patrolStateId: snap.patrolStateId })
        previousKey = snap.frameKey
      }
    }
    // 严格四拍循环，绝不混入 bump_*_brake / bump_*_pivot / turn_front / turn_*。
    expect(transitions.map((t) => t.key)).toEqual([
      'walk_r_2', 'walk_r_3', 'walk_r_2', 'walk_r_1', 'walk_r_2', 'walk_r_3', 'walk_r_2',
    ])
    for (const t of transitions) {
      expect(t.patrolStateId).toBe(PET_PATROL_STATES.WALK_RIGHT)
      expect(t.key).toMatch(/^walk_r_[123]$/)
      expect(t.walkElapsedMs).toBeGreaterThanOrEqual(100)
    }
    // 帧间隔只由时间时钟决定：每 100ms 切一次，和 100px/s 位移像素数无关。
    for (let i = 1; i < transitions.length; i += 1) {
      expect(transitions[i].elapsed - transitions[i - 1].elapsed, `transition ${i}`).toBe(100)
    }
    expect(snap.walkElapsedMs).toBeGreaterThan(0)
    expect(snap.walkFrameElapsedMs).toBeGreaterThanOrEqual(0)
    expect(snap.walkFrameElapsedMs).toBeLessThan(snap.walkFrameMs)
  })

  it('速度不改变帧间隔：92px/s 与 110px/s 的切帧时刻一致（位移与动画解耦）', () => {
    const run = (speed: number) => {
      const c = makeController({ x: 200, facing: 1, speed, random: () => 0 })
      let s = c.step(1, { bounds: wideBounds, active: true, speed })
      const keys: string[] = [s.frameKey]
      for (let i = 0; i < 50; i += 1) {
        s = c.step(10, { bounds: wideBounds, active: true, speed })
        const key = s.frameKey
        if (keys[keys.length - 1] !== key) keys.push(key)
      }
      return keys
    }
    expect(run(92).slice(0, 4)).toEqual(['walk_r_1', 'walk_r_2', 'walk_r_3', 'walk_r_2'])
    expect(run(110).slice(0, 4)).toEqual(['walk_r_1', 'walk_r_2', 'walk_r_3', 'walk_r_2'])
  })

  it('状态切换重置累加器：散步→BUMP_TURN_RIGHT 时 elapsed/frameIndex=0，转身期间 x 固定/vx=0，结束后翻面再走', () => {
    // 距右边界 120px（≥48px 不触发出发改向），random=0.9 取大步距 → target 被钳制到右边界，必然触边。
    const c = makeController({ x: narrowBounds.right - 120, facing: 1, speed: 100, random: () => 0.9 })
    let snap = c.step(10, { bounds: narrowBounds, active: true, speed: 100 })
    // 普通散步阶段只能出现 walk_r_1..3。
    expect(snap.state).toBe('walk')
    expect(snap.patrolStateId).toBe(PET_PATROL_STATES.WALK_RIGHT)
    expect(snap.frameKey).toMatch(/^walk_r_[123]$/)
    // 推进到右边界 → 进入独立 BUMP_TURN_RIGHT 状态（bump_r_brake 起手）。
    for (let i = 0; i < 250 && snap.state === 'walk'; i += 1) {
      snap = c.step(10, { bounds: narrowBounds, active: true, speed: 100 })
    }
    expect(snap.state).toBe('turn')
    expect(snap.patrolStateId).toBe(PET_PATROL_STATES.BUMP_TURN_RIGHT)
    expect(snap.frameKey).toBe('bump_r_brake')
    expect(snap.frameIndex).toBe(0)
    expect(snap.walkElapsedMs).toBe(0)
    expect(snap.vx).toBe(0)
    expect(snap.x).toBe(narrowBounds.right)
    const turnStartX = snap.x
    const seenTurnFrames = new Set<string>([snap.frameKey])
    let walkedDuringTurn = false
    for (let i = 0; i < 80; i += 1) {
      snap = c.step(10, { bounds: narrowBounds, active: true, speed: 100 })
      if (snap.state === 'turn') {
        seenTurnFrames.add(snap.frameKey)
        expect(snap.x).toBe(turnStartX) // 转身期间不得反向滑行/位移
        expect(snap.vx).toBe(0)
        expect(snap.patrolStateId).toBe(PET_PATROL_STATES.BUMP_TURN_RIGHT)
        expect(snap.frameKey).toMatch(/^(bump_r_brake|bump_r_pivot|turn_front|turn_l)$/)
      } else {
        walkedDuringTurn = true
        break
      }
    }
    expect(walkedDuringTurn).toBe(true)
    expect(seenTurnFrames.has('bump_r_brake') && seenTurnFrames.has('bump_r_pivot') && seenTurnFrames.has('turn_front') && seenTurnFrames.has('turn_l')).toBe(true)
    // 转身完成后才翻面并切到 WALK_LEFT 四拍循环，帧累加器归零。
    expect(snap.facing).toBe(-1)
    expect(snap.patrolStateId).toBe(PET_PATROL_STATES.WALK_LEFT)
    expect(snap.frameIndex).toBe(0)
    expect(snap.frameKey).toBe('walk_l_1')
    expect(snap.walkElapsedMs).toBe(0)
  })

  it('16ms 非整除帧长：转身结束的剩余 dt 结转给下一段散步，步态相位仍锚定 540ms → 100ms 真实时间轴', () => {
    const opts = { bounds: narrowBounds, active: true, speed: 100 }
    const c = makeController({ x: narrowBounds.right, facing: 1, bounds: narrowBounds, speed: 100, random: () => 0.9 })
    let snap = c.step(16, opts)
    expect(snap.state).toBe('turn')
    expect(snap.turnRemainingMs).toBe(540)
    // 33 拍 × 16ms = 528ms：仍在 turn_l（420~540ms 区间）。
    for (let i = 0; i < 33; i += 1) {
      snap = c.step(16, opts)
      expect(snap.state).toBe('turn')
    }
    expect(snap.frameKey).toBe('turn_l')
    // 第 34 拍（544ms）：转身在 540ms 处已结束，多出的 4ms 立即推进新一段散步，而不是把零头丢掉。
    snap = c.step(16, opts)
    expect(snap.state).toBe('walk')
    expect(snap.facing).toBe(-1)
    expect(snap.frameKey).toBe('walk_l_1')
    expect(snap.frameIndex).toBe(0)
    expect(snap.walkElapsedMs).toBeCloseTo(4, 6)
    expect(snap.x).toBeLessThan(narrowBounds.right)
    expect(snap.vx).toBeLessThan(0)
    // 再过 6 拍（96ms）：行走时钟 4 + 96 = 100ms，恰好切到 walk_l_2（距真实转身结束正好 100ms）。
    for (let i = 0; i < 6; i += 1) snap = c.step(16, opts)
    expect(snap.frameKey).toBe('walk_l_2')
    expect(snap.frameIndex).toBe(1)
    expect(snap.walkElapsedMs).toBeCloseTo(100, 6)
  })

  it('dt 钳制 0.05s（50ms）且帧间隔可配置并钳制在 [80,200]ms：大间隔不会跨多帧/瞬移', () => {
    const c = makeController({ x: 200, facing: 1, speed: 100, random: () => 0 })
    // 传入 1000ms：位移按 50ms 上限积分，动画时钟也只加 50ms → 仍是第 0 帧，不会跨帧。
    const snap = c.step(1000, { bounds: wideBounds, active: true, speed: 100 })
    expect(snap.x).toBeCloseTo(200 + patrolStartSliceDistancePx(100, 0, 50), 6)
    expect(snap.x).toBeLessThan(201.3)
    expect(snap.walkElapsedMs).toBe(50)
    expect(snap.frameKey).toBe('walk_r_1')
    const next = c.step(1000, { bounds: wideBounds, active: true, speed: 100 })
    expect(next.walkElapsedMs).toBe(100)
    expect(next.frameKey).toBe('walk_r_2')
    const third = c.step(1000, { bounds: wideBounds, active: true, speed: 100 })
    expect(third.walkElapsedMs).toBe(150) // 50+50+50，仅越过 100ms 一次 → 只进 1 帧
    expect(third.frameKey).toBe('walk_r_2')

    // 可配置帧间隔：显式 160ms → 120ms 时仍在第 0 帧，160ms 切到第 1 帧；越界值被钳制。
    const custom = makeController({ x: 200, facing: 1, speed: 100, random: () => 0, walkFrameMs: 160 })
    expect(custom.walkFrameMs).toBe(160)
    let s = custom.step(50, { bounds: wideBounds, active: true, speed: 100 })
    s = custom.step(50, { bounds: wideBounds, active: true, speed: 100 })
    s = custom.step(50, { bounds: wideBounds, active: true, speed: 100 })
    expect(s.walkElapsedMs).toBe(150)
    expect(s.frameKey).toBe('walk_r_1')
    s = custom.step(50, { bounds: wideBounds, active: true, speed: 100 })
    expect(s.walkElapsedMs).toBe(200)
    expect(s.frameKey).toBe('walk_r_2')

    const clampedHigh = makeController({ x: 200, facing: 1, speed: 100, random: () => 0, walkFrameMs: 9999 })
    const clampedLow = makeController({ x: 200, facing: 1, speed: 100, random: () => 0, walkFrameMs: 1 })
    expect(clampedHigh.walkFrameMs).toBe(200)
    expect(clampedLow.walkFrameMs).toBe(80)
    clampedHigh.setWalkFrameMs(120)
    expect(clampedHigh.walkFrameMs).toBe(120)
    clampedLow.setWalkFrameMs(5000)
    expect(clampedLow.walkFrameMs).toBe(200)
  })

  it('起步 180ms ease-out：vx 平滑拉升不瞬跳，位移严格等于曲线积分；近边界二次减速至 ~35% 后接 bump_brake', () => {
    const c = makeController({ x: 200, facing: 1, speed: 100, random: () => 0 })
    let snap = c.step(1, { bounds: wideBounds, active: true, speed: 100 })
    let elapsed = 1
    const seen: Array<{ t: number; vx: number; sf: number; x: number }> = []
    for (const target of [50, 100, 150, 180]) {
      while (elapsed < target) {
        const chunk = Math.min(10, target - elapsed)
        snap = c.step(chunk, { bounds: wideBounds, active: true, speed: 100 })
        elapsed += chunk
      }
      seen.push({ t: elapsed, vx: snap.vx, sf: snap.speedFactor, x: snap.x })
    }
    for (const s of seen) {
      expect(s.vx).toBeCloseTo(100 * patrolStartSpeedFactor(s.t), 6)
      expect(s.vx).toBeLessThanOrEqual(100 + 1e-9)
      expect(s.vx).toBeGreaterThan(0)
    }
    for (let i = 1; i < seen.length; i += 1) expect(seen[i].vx).toBeGreaterThan(seen[i - 1].vx)
    expect(seen[3].t).toBe(180)
    expect(seen[3].vx).toBeCloseTo(100, 6)
    expect(seen[3].sf).toBeCloseTo(1, 6)
    expect(seen[3].x).toBeCloseTo(200 + 12, 4)

    // 向左连续巡逻（fullPatrol=true）直至左边界，记录 <=36px 触边前的匀速区
    const d = makeController({ x: 200, facing: -1, speed: 100, random: () => 0 })
    const zone: Array<{ dist: number; sf: number; vx: number }> = []
    let turned = false
    for (let i = 0; i < 600; i += 1) {
      const s = d.step(10, { bounds: wideBounds, active: true, speed: 100, fullPatrol: true })
      if (s.state === 'walk' && s.distToLeft <= PATROL_APPROACH_DECEL_PX) {
        zone.push({ dist: s.distToLeft, sf: s.speedFactor, vx: s.vx })
      }
      if (s.state === 'turn') {
        expect(s.frameKey).toBe('bump_l_brake')
        expect(s.x).toBe(wideBounds.left)
        expect(s.vx).toBe(0)
        turned = true
        break
      }
    }
    expect(turned).toBe(true)
    expect(zone.length).toBeGreaterThan(8)
    for (const z of zone) {
      expect(z.sf).toBe(1)
      expect(z.vx).toBe(-100)
    }
    expect(zone[zone.length - 1].dist).toBeLessThan(6)
  })

  it('非边界到达 targetX：不播碰边帧，停步进入 idle 静默驻留 6500ms；驻留后可温和反向', () => {
    // x=200, facing=+1, step=120, target=320，宽轨道不会碰边
    let calls = 0
    const random = () => {
      calls += 1
      // 第 1 次：planner 步距取 0 → minStep=120；第 2 次：驻留选择 0.9 → 温和反向
      return calls === 1 ? 0 : 0.9
    }
    const controller = makeController({ x: 200, facing: 1, random })
    let snap = controller.step(1, { bounds: wideBounds, active: true, speed: 64 })
    expect(snap.targetX).toBe(320)
    expect(snap.stepDistance).toBe(120)
    let guard = 0
    while (snap.state === 'walk' && guard < 500) {
      snap = controller.step(50, { bounds: wideBounds, active: true, speed: 64 })
      guard += 1
      // 期间不得出现任何 bump/turn 帧
      expect(snap.frameKey.startsWith('bump_') || snap.frameKey.startsWith('turn_')).toBe(false)
    }
    expect(snap.state).toBe('idle')
    expect(snap.x).toBeCloseTo(320, 1)
    expect(snap.vx).toBe(0)
    expect(snap.idleRemainingMs).toBe(6500)
    expect(snap.turnKind).toBeNull()

    // 驻留 6490ms 仍安静；再推进 10ms 触发 2 帧温和转身（190ms）
    for (let i = 0; i < 129; i += 1) {
      snap = controller.step(50, { bounds: wideBounds, active: true, speed: 64 })
    }
    // 129 * 50 = 6450
    expect(snap.state).toBe('idle')
    expect(snap.idleRemainingMs).toBe(50)
    snap = controller.step(50, { bounds: wideBounds, active: true, speed: 64 })
    expect(snap.state).toBe('turn')
    expect(snap.gentleTurn).toBe(true)
    expect(snap.turnKind).toBe('rightToLeft')
    expect(snap.frameKey).toBe('turn_front')
    expect(snap.x).toBeCloseTo(320, 1)
    expect(snap.vx).toBe(0)
    expect(snap.turnRemainingMs).toBe(190)
    for (let i = 0; i < 9; i += 1) {
      snap = controller.step(20, { bounds: wideBounds, active: true, speed: 64 })
    }
    // 180ms：仍在 turn_front（90ms 后已进 turn_l，因此此处应是 turn_l）
    expect(snap.state).toBe('turn')
    expect(snap.frameKey).toBe('turn_l')
    snap = controller.step(10, { bounds: wideBounds, active: true, speed: 64 })
    expect(snap.state).toBe('walk')
    expect(snap.facing).toBe(-1)
    expect(snap.frameKey).toBe('walk_l_1')
    // 翻面后重新规划：vx 归 0，下一帧才由 180ms ease-out 曲线拉起
    expect(snap.vx).toBe(0)
  })

  it('驻留结束选择继续同向：不播转身帧，重新随机步距沿原方向走', () => {
    const controller = makeController({ x: 200, facing: 1, patrolIdleMs: 100, random: () => 0 })
    let snap = controller.step(1, { bounds: wideBounds, active: true, speed: 64 })
    expect(snap.targetX).toBe(320)
    let guard = 0
    while (snap.state === 'walk' && guard < 200) {
      snap = controller.step(50, { bounds: wideBounds, active: true, speed: 64 })
      guard += 1
    }
    expect(snap.state).toBe('idle')
    expect(snap.idleRemainingMs).toBe(100)
    // 100ms 后同向出发（random 0 < 0.5）
    snap = controller.step(50, { bounds: wideBounds, active: true, speed: 64 })
    expect(snap.state).toBe('idle')
    expect(snap.idleRemainingMs).toBe(50)
    snap = controller.step(50, { bounds: wideBounds, active: true, speed: 64 })
    expect(snap.state).toBe('walk')
    expect(snap.turnKind).toBeNull()
    expect(snap.facing).toBe(1)
    expect(snap.frameKey).toBe('walk_r_1')
    expect(snap.targetX!).toBeGreaterThan(320)
  })

  it('出发前剩余 <48 直接改向更大剩余侧，贴边不原地抽搐', () => {
    const controller = makeController({ x: 280, facing: 1, bounds: narrowBounds, random: () => 0 })
    const snap = controller.step(10, { bounds: narrowBounds, active: true, speed: 64 })
    expect(snap.state).toBe('walk')
    expect(snap.facing).toBe(-1)
    expect(snap.frameKey).toBe('walk_l_1')
    // makeController 传入 64 被钳制到新的基础速度下限 92；首帧按 ease-out 曲线仅拉起 ~10.8px/s
    expect(snap.speed).toBe(PATROL_SPEED_MIN)
    expect(snap.vx).toBeCloseTo(-PATROL_SPEED_MIN * patrolStartSpeedFactor(10), 6)
    expect(snap.x).toBeLessThan(280)
    expect(snap.x).toBeGreaterThan(279.8)
    expect(snap.y).toBe(796)
  })

  it('轨道 <120 保持 idle 不位移；resize/缩放/拖拽后 setBounds 立即钳制，过窄回 idle', () => {
    const tiny = { left: 12, right: 100, y: 796 }
    const controller = makeController({ x: 80, facing: 1, bounds: tiny })
    const snap = controller.step(50, { bounds: tiny, active: true, speed: 64 })
    expect(snap.state).toBe('idle')
    expect(snap.vx).toBe(0)
    expect(snap.x).toBe(80)
    expect(snap.trackWidth).toBe(88)

    const moving = makeController({ x: 500, facing: 1, bounds: wideBounds })
    moving.step(10, { bounds: wideBounds, active: true, speed: 64 })
    const clamped = moving.setBounds({ left: 12, right: 300, y: 700 })
    expect(clamped.x).toBe(300)
    expect(clamped.y).toBe(700)
    expect(clamped.maxX).toBe(300)
    expect(clamped.trackWidth).toBe(288)
    expect(clamped.distToRight).toBe(0)

    const narrow = moving.setBounds(tiny)
    expect(narrow.state).toBe('idle')
    expect(narrow.x).toBeLessThanOrEqual(100)
    expect(narrow.x).toBeGreaterThanOrEqual(12)

    const positioned = moving.setPosition(9999, 800, -1)
    expect(positioned.x).toBe(100)
    expect(positioned.y).toBe(800)
    expect(positioned.facing).toBe(-1)
  })

  it('暂停/active=false 立即停步并保留合法坐标；暂停中途转身不翻面', () => {
    const controller = makeController({ x: 300, facing: 1, bounds: narrowBounds, random: () => 0.5 })
    // 贴边直接触发碰边转身
    let snap = controller.step(10, { bounds: narrowBounds, active: true, speed: 64 })
    expect(snap.state).toBe('turn')
    const xAtTurn = snap.x
    snap = controller.step(10, { bounds: narrowBounds, active: true, speed: 64 })
    expect(snap.state).toBe('turn')
    snap = controller.step(10, { bounds: narrowBounds, active: false, speed: 64 })
    expect(snap.state).toBe('idle')
    expect(snap.vx).toBe(0)
    expect(snap.x).toBe(xAtTurn)
    expect(snap.facing).toBe(1)
    expect(snap.turnKind).toBeNull()

    const xPaused = snap.x
    snap = controller.step(500, { bounds: narrowBounds, active: false, speed: 64 })
    expect(snap.x).toBe(xPaused)
  })

  it('prefers-reduced-motion：跳过碰边转身动画、直接切静态朝向且不主动位移', () => {
    const controller = makeController({ x: 300, y: 796, facing: 1, bounds: narrowBounds })
    let snap = controller.step(10, { bounds: narrowBounds, active: true, speed: 64 })
    expect(snap.state).toBe('turn')
    snap = controller.step(50, { bounds: narrowBounds, active: true, speed: 64, reducedMotion: true })
    expect(snap.state).toBe('idle')
    expect(snap.facing).toBe(-1)
    expect(snap.x).toBe(300)
    expect(snap.vx).toBe(0)
    expect(snap.idleRemainingMs).toBe(0)
    const afterReduced = controller.step(50, { bounds: narrowBounds, active: true, speed: 64 })
    // 已切到朝左，从边界出发向左走
    expect(afterReduced.state).toBe('walk')
    expect(afterReduced.facing).toBe(-1)

    const idleController = makeController({ x: 150, facing: 1 })
    const idleSnap = idleController.step(50, { bounds: wideBounds, active: true, speed: 64, reducedMotion: true })
    expect(idleSnap.state).toBe('idle')
    expect(idleSnap.x).toBe(150)
    expect(idleSnap.vx).toBe(0)
  })

  it('边界判定防抖：贴边反复步进不重启转身计时，转身完成前只进入一次、只翻一次面', () => {
    const c = makeController({ x: narrowBounds.right, facing: 1, speed: 100, random: () => 0.9 })
    let snap = c.step(10, { bounds: narrowBounds, active: true, speed: 100 })
    expect(snap.state).toBe('turn')
    expect(snap.patrolStateId).toBe(PET_PATROL_STATES.BUMP_TURN_RIGHT)
    expect(snap.x).toBe(narrowBounds.right)
    let turnEntries = 1
    let flips = 0
    let lastFacing = snap.facing
    let lastState = snap.state
    for (let i = 0; i < 120; i += 1) {
      snap = c.step(5, { bounds: narrowBounds, active: true, speed: 100 })
      if (snap.state === 'turn' && lastState !== 'turn') turnEntries += 1
      if (snap.facing !== lastFacing) {
        flips += 1
        lastFacing = snap.facing
      }
      if (snap.state === 'turn') {
        expect(snap.x).toBe(narrowBounds.right)
        expect(snap.vx).toBe(0)
        expect(snap.turnKind).toBe('rightToLeft')
      }
      lastState = snap.state
    }
    // 610ms 内只允许一次 540ms 转身：完成后朝左离开边界，不得因仍在边界附近再次进入转身。
    expect(turnEntries).toBe(1)
    expect(flips).toBe(1)
    expect(snap.state).toBe('walk')
    expect(snap.patrolStateId).toBe(PET_PATROL_STATES.WALK_LEFT)
  })

  it('dt 钳制 <=50ms；速度钳制 92–110 px/s；脚底基线 y 恒定', () => {
    const controller = makeController({ x: 200, facing: 1, random: () => 0 })
    const snap = controller.step(1000, { bounds: wideBounds, active: true, speed: 64 })
    // 传入 64 被钳制到 92；dt 最大 50ms → 首帧按 ease-out 分片积分推进
    expect(snap.x).toBeCloseTo(200 + patrolStartSliceDistancePx(PATROL_SPEED_MIN, 0, 50), 6)
    expect(snap.x).toBeLessThan(201.2)
    expect(snap.y).toBe(796)
    expect(snap.speed).toBe(PATROL_SPEED_MIN)

    const fast = makeController({ x: 200, facing: 1, random: () => 0 })
    expect(fast.step(1, { bounds: wideBounds, active: true, speed: 500 }).speed).toBe(PATROL_SPEED_MAX)
    const slow = makeController({ x: 200, facing: 1, random: () => 0 })
    expect(slow.step(1, { bounds: wideBounds, active: true, speed: 5 }).speed).toBe(PATROL_SPEED_MIN)
    expect(PATROL_SPEED_MIN).toBe(92)
    expect(PATROL_SPEED_MAX).toBe(110)
  })

  it('不变量：连续多步巡逻 x 始终在 [minX,maxX]，facing 仅在转身结束时翻转，y 不跳动', () => {
    const controller = makeController({ x: 120, facing: -1, bounds: narrowBounds, random: () => 0.35 })
    let snap = controller.snapshot()
    let previous = snap
    const flips: number[] = []
    let lastFacing = snap.facing
    for (let i = 0; i < 6000; i += 1) {
      previous = snap
      snap = controller.step(25, { bounds: narrowBounds, active: true, speed: 64 })
      expect(snap.x).toBeGreaterThanOrEqual(narrowBounds.left - 0.001)
      expect(snap.x).toBeLessThanOrEqual(narrowBounds.right + 0.001)
      expect(snap.y).toBe(narrowBounds.y)
      if (snap.facing !== lastFacing) {
        // 翻面必须由 turn 结束触发；碰边转身在边界，驻留后的温和转身在 targetX（非边界）
        expect(previous.state).toBe('turn')
        expect(snap.state).toBe('walk')
        if (!previous.gentleTurn) {
          expect([narrowBounds.left, narrowBounds.right]).toContain(Math.round(snap.x))
        }
        flips.push(i)
        lastFacing = snap.facing
      }
      if (snap.state === 'turn') {
        expect(snap.vx).toBe(0)
        expect(snap.patrolStateId === PET_PATROL_STATES.BUMP_TURN_LEFT || snap.patrolStateId === PET_PATROL_STATES.BUMP_TURN_RIGHT).toBe(true)
        expect(snap.frameKey).toMatch(/^(bump_[rl]_(brake|pivot)|turn_front|turn_[rl])$/)
      }
      if (snap.state === 'walk') {
        expect(Math.abs(snap.vx)).toBeLessThanOrEqual(PATROL_SPEED_MIN + 1e-6)
        expect(snap.vx * snap.facing).toBeGreaterThanOrEqual(-1e-9)
        expect(snap.distanceAccumulated).toBeGreaterThanOrEqual(0)
        expect(snap.patrolStateId === PET_PATROL_STATES.WALK_LEFT || snap.patrolStateId === PET_PATROL_STATES.WALK_RIGHT).toBe(true)
        expect(snap.frameKey).toMatch(/^walk_[rl]_[123]$/) // 普通散步绝不混入 bump/turn 帧
        expect(snap.walkElapsedMs).toBeGreaterThanOrEqual(0)
        expect(snap.walkFrameMs).toBe(100)
        expect(snap.patrolStateId).toBe(snap.facing > 0 ? PET_PATROL_STATES.WALK_RIGHT : PET_PATROL_STATES.WALK_LEFT)
      }
      if (snap.state === 'idle') {
        expect(snap.vx).toBe(0)
      }
    }
    expect(flips.length).toBeGreaterThan(0)
  })
})
