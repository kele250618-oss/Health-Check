import spritesheet from '@/assets/mascot/xiaoxi/living/v4/spritesheet.json'
import timeline from './pet_timeline_v5.json'
const atlasImageUrl = import.meta.env.BASE_URL + timeline.renderer.atlasUrl.slice(1)

/**
 * 小析桌宠「拟真交互动画系统」动作配置表（唯一配置事实源）。
 *
 * 资源包：xiaoxi_spritesheet_pack_v4
 * - spritesheet_all.png：1600×800，8 列 × 4 行，单格 200×200，透明 RGBA，32 个独立动作；
 * - 锚点约定：每格底部中心 (0.5, 1.0)，即脚底接触基线；
 * - 替换真实动画包：替换 `src/assets/mascot/xiaoxi/living/v4/` 下两张文件（保持 200×200 格与底部锚点），
 *   若帧名/尺寸变化，只需同步修改本文件的 pose 列表与 `spritesheet.json`（详见 docs 交付说明）。
 *
 * 字段说明：
 * - id / priority / fps / loop / durationMs / nextState / interruptible：FSM 调度与自动衔接；
 * - spriteSheet / frameRects：State 级切片映射，便于后续无痛替换为多张条图或子图集；
 * - events：事件驱动的合法切换（如 sleep / wake / grab / release / ground）；
 * - grabPolicy：抓取优先级策略；falling / impact_fall 设为 delay（不可立即抓取，排队到 recover 衔接）；
 * - transitionMs：渲染层平滑过渡/交叉淡化时长；
 * - layeredBlanket / breathing：渲染层分层被子与呼吸微幅起伏。
 */

export type PetAnimationStateId =
  | 'idle'
  | 'walk'
  | 'run'
  | 'thinking'
  | 'happy'
  | 'seek_blanket'
  | 'grab_blanket'
  | 'cover_blanket'
  | 'sleeping_loop'
  | 'wake_up'
  | 'grabbed'
  | 'falling'
  | 'impact_fall'
  | 'recover'

export type PetChainName = 'sleep_with_blanket' | 'drag_and_drop'

export interface PetFrameRect {
  x: number
  y: number
  w: number
  h: number
  anchor: { x: number; y: number }
}

export interface PetAnimationStateConfig {
  id: PetAnimationStateId
  label: string
  /** 抢占优先级：数值越大越高；grabbed=100 最高，睡眠链 20~45，环境态 10~18，恢复 60，跌落 80/85。 */
  priority: number
  /** 帧率（1~30） */
  fps: number
  loop: boolean
  /** 非循环状态为保持时长（ms）；循环状态为 null（由事件/物理结束）。 */
  durationMs: number | null
  /** 自动衔接目标（非循环必填；falling 记录触地目标，由物理 ground 事件触发）。 */
  nextState: PetAnimationStateId | null
  interruptible: boolean
  poses: string[]
  spriteSheet: string
  frameRects: Record<string, PetFrameRect>
  chain?: PetChainName | 'ambient'
  transitionMs: number
  /** 不可打断期间对 grab 的处理：immediate=立即抢占；delay=排队并在可打断状态衔接；reject=拒绝。 */
  grabPolicy: 'immediate' | 'delay' | 'reject'
  events?: Record<string, PetAnimationStateId>
  /** 完成动作时随 actionComplete 事件派发的动作名。 */
  action?: string
  layeredBlanket?: boolean
  breathing?: boolean
}

type RawSheetFrame = { frame: { x: number; y: number; w: number; h: number }; anchor: { x: number; y: number } }
type RawSheet = {
  meta: {
    name: string
    version: string
    atlasImage: string
    atlasSize: { w: number; h: number }
    cellSize: { w: number; h: number }
    columns: number
    rows: number
    totalUniqueFrames: number
    background: string
    notes: string
  }
  frames: Record<string, RawSheetFrame>
}

const RAW = spritesheet as unknown as RawSheet

export const PET_ATLAS_META = {
  name: RAW.meta.name,
  version: RAW.meta.version,
  atlasImage: RAW.meta.atlasImage,
  atlasUrl: atlasImageUrl,
  width: RAW.meta.atlasSize.w,
  height: RAW.meta.atlasSize.h,
  cellWidth: RAW.meta.cellSize.w,
  cellHeight: RAW.meta.cellSize.h,
  columns: RAW.meta.columns,
  rows: RAW.meta.rows,
  totalUniqueFrames: RAW.meta.totalUniqueFrames,
  background: RAW.meta.background,
  anchor: { x: 0.5, y: 1 },
  notes: RAW.meta.notes,
} as const

export const PET_FRAME_RECTS: Record<string, PetFrameRect> = Object.fromEntries(
  Object.entries(RAW.frames).map(([pose, data]) => [
    pose,
    {
      x: data.frame.x,
      y: data.frame.y,
      w: data.frame.w,
      h: data.frame.h,
      anchor: { x: data.anchor.x, y: data.anchor.y },
    },
  ]),
)

export const PET_REQUIRED_STATES = [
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
] as const satisfies readonly PetAnimationStateId[]

export const PET_ANIMATION_CHAINS: Record<PetChainName, readonly PetAnimationStateId[]> = {
  sleep_with_blanket: ['seek_blanket', 'grab_blanket', 'cover_blanket', 'sleeping_loop', 'wake_up'],
  drag_and_drop: ['grabbed', 'falling', 'impact_fall', 'recover'],
}

function rectsFor(poses: string[]): Record<string, PetFrameRect> {
  const map: Record<string, PetFrameRect> = {}
  for (const pose of poses) {
    const rect = PET_FRAME_RECTS[pose]
    if (rect) map[pose] = rect
  }
  return map
}

interface StateSeed {
  id: PetAnimationStateId
  label: string
  priority: number
  fps: number
  loop: boolean
  durationMs?: number | null
  nextState?: PetAnimationStateId | null
  interruptible: boolean
  poses: string[]
  chain?: PetChainName | 'ambient'
  transitionMs?: number
  grabPolicy?: 'immediate' | 'delay' | 'reject'
  events?: Record<string, PetAnimationStateId>
  action?: string
  layeredBlanket?: boolean
  breathing?: boolean
}

function defineState(seed: StateSeed): PetAnimationStateConfig {
  return {
    id: seed.id,
    label: seed.label,
    priority: seed.priority,
    fps: seed.fps,
    loop: seed.loop,
    durationMs: seed.loop ? null : (seed.durationMs ?? null),
    nextState: seed.nextState ?? null,
    interruptible: seed.interruptible,
    poses: [...seed.poses],
    spriteSheet: atlasImageUrl,
    frameRects: rectsFor(seed.poses),
    chain: seed.chain,
    transitionMs: seed.transitionMs ?? 140,
    grabPolicy: seed.grabPolicy ?? 'immediate',
    events: seed.events ? { ...seed.events } : undefined,
    action: seed.action,
    layeredBlanket: seed.layeredBlanket,
    breathing: seed.breathing,
  }
}

const AMBIENT_RETURN = { stop: 'idle', idle: 'idle' } as const

export const PET_ANIMATION_STATES: Record<PetAnimationStateId, PetAnimationStateConfig> = {
  idle: defineState({
    id: 'idle',
    label: '待机',
    priority: 10,
    fps: 2,
    loop: true,
    interruptible: true,
    chain: 'ambient',
    poses: ['idle'],
    breathing: true,
    events: {
      sleep: 'seek_blanket',
      grab: 'grabbed',
      walk: 'walk',
      run: 'run',
      happy: 'happy',
      think: 'thinking',
    },
  }),
  walk: defineState({
    id: 'walk',
    label: '散步',
    priority: 12,
    fps: 8,
    loop: true,
    interruptible: true,
    chain: 'ambient',
    poses: ['walk_1', 'walk_2', 'walk_3', 'walk_4'],
    events: {
      ...AMBIENT_RETURN,
      run: 'run',
      happy: 'happy',
      think: 'thinking',
      sleep: 'seek_blanket',
      grab: 'grabbed',
    },
  }),
  run: defineState({
    id: 'run',
    label: '小跑',
    priority: 14,
    fps: 10,
    loop: true,
    interruptible: true,
    chain: 'ambient',
    poses: ['run_1', 'run_2', 'run_3'],
    events: {
      ...AMBIENT_RETURN,
      walk: 'walk',
      happy: 'happy',
      think: 'thinking',
      sleep: 'seek_blanket',
      grab: 'grabbed',
    },
  }),
  thinking: defineState({
    id: 'thinking',
    label: '思考分析',
    priority: 16,
    fps: 3,
    loop: true,
    interruptible: true,
    chain: 'ambient',
    poses: ['think_q', 'note_taking', 'lens_scan', 'report_board'],
    events: {
      ...AMBIENT_RETURN,
      walk: 'walk',
      run: 'run',
      happy: 'happy',
      sleep: 'seek_blanket',
      grab: 'grabbed',
    },
  }),
  happy: defineState({
    id: 'happy',
    label: '开心回应',
    priority: 18,
    fps: 5,
    loop: true,
    interruptible: true,
    chain: 'ambient',
    poses: ['happy_wave', 'greet', 'star_eyes', 'ok_sparkle'],
    events: {
      ...AMBIENT_RETURN,
      walk: 'walk',
      run: 'run',
      think: 'thinking',
      sleep: 'seek_blanket',
      grab: 'grabbed',
    },
  }),

  // ---------------- 盖被子睡觉链路（低优先级、可被抓起立即打断；wake 可随时唤醒）
  seek_blanket: defineState({
    id: 'seek_blanket',
    label: '找被子·打哈欠张望',
    priority: 30,
    fps: 4,
    loop: false,
    durationMs: 1400,
    nextState: 'grab_blanket',
    interruptible: true,
    chain: 'sleep_with_blanket',
    poses: ['yawn_stretch', 'think_q', 'walk_1', 'walk_2'],
    events: { grab: 'grabbed', wake: 'wake_up' },
    action: 'seek_blanket',
  }),
  grab_blanket: defineState({
    id: 'grab_blanket',
    label: '抱被子·拖回休息点',
    priority: 35,
    fps: 6,
    loop: false,
    durationMs: 1200,
    nextState: 'cover_blanket',
    interruptible: true,
    chain: 'sleep_with_blanket',
    poses: ['blanket_take', 'walk_1', 'walk_2', 'blanket_spread'],
    events: { grab: 'grabbed', wake: 'wake_up' },
    action: 'grab_blanket',
  }),
  cover_blanket: defineState({
    id: 'cover_blanket',
    label: '盖被子·掖好被角',
    priority: 40,
    fps: 5,
    loop: false,
    durationMs: 1300,
    nextState: 'sleeping_loop',
    interruptible: true,
    chain: 'sleep_with_blanket',
    poses: ['blanket_spread', 'blanket_wrap', 'pillow_hug', 'sleep_1'],
    events: { grab: 'grabbed', wake: 'wake_up' },
    action: 'sleep_with_blanket',
    layeredBlanket: true,
  }),
  sleeping_loop: defineState({
    id: 'sleeping_loop',
    label: '安稳睡眠（呼吸循环）',
    priority: 20,
    fps: 2,
    loop: true,
    interruptible: true,
    chain: 'sleep_with_blanket',
    poses: ['sleep_1', 'sleep_2'],
    events: { wake: 'wake_up', grab: 'grabbed' },
    action: 'sleep_with_blanket',
    layeredBlanket: true,
    breathing: true,
    transitionMs: 260,
  }),
  wake_up: defineState({
    id: 'wake_up',
    label: '掀被伸懒腰',
    priority: 45,
    fps: 4,
    loop: false,
    durationMs: 1300,
    nextState: 'idle',
    interruptible: true,
    chain: 'sleep_with_blanket',
    poses: ['yawn_stretch', 'pillow_hug', 'blanket_take', 'ok_sparkle'],
    events: { grab: 'grabbed' },
    action: 'wake_up',
    layeredBlanket: true,
    transitionMs: 180,
  }),

  // ---------------- 拖拽与跌落链路（grabbed 最高优先；falling/impact 不可立即打断，抓取排队）
  grabbed: defineState({
    id: 'grabbed',
    label: '被抓起·悬空挣扎',
    priority: 100,
    fps: 6,
    loop: true,
    interruptible: false,
    chain: 'drag_and_drop',
    poses: ['shock_scare', 'tumble'],
    events: { release: 'falling' },
    grabPolicy: 'immediate',
    action: 'grabbed',
    transitionMs: 80,
  }),
  falling: defineState({
    id: 'falling',
    label: '重力下落',
    priority: 80,
    fps: 8,
    loop: true,
    nextState: 'impact_fall',
    interruptible: false,
    chain: 'drag_and_drop',
    poses: ['fall_air'],
    events: { ground: 'impact_fall' },
    grabPolicy: 'delay',
    action: 'falling',
    transitionMs: 80,
  }),
  impact_fall: defineState({
    id: 'impact_fall',
    label: '触地压扁·晕眩回弹',
    priority: 85,
    fps: 7,
    loop: false,
    durationMs: 900,
    nextState: 'recover',
    interruptible: false,
    chain: 'drag_and_drop',
    poses: ['tumble', 'dizzy_spin'],
    grabPolicy: 'delay',
    action: 'impact_fall',
    transitionMs: 60,
  }),
  recover: defineState({
    id: 'recover',
    label: '爬起拍灰',
    priority: 60,
    fps: 4,
    loop: false,
    durationMs: 1100,
    nextState: 'idle',
    interruptible: true,
    chain: 'drag_and_drop',
    poses: ['tumble', 'exhausted_pant', 'yawn_stretch'],
    events: { grab: 'grabbed' },
    action: 'fall_recover',
    transitionMs: 180,
  }),
}

export const PET_ANIMATION_STATE_IDS = Object.keys(PET_ANIMATION_STATES) as PetAnimationStateId[]

export function isPetAnimationState(value: unknown): value is PetAnimationStateId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PET_ANIMATION_STATES, value)
}

export function getPetAnimationState(id: PetAnimationStateId): PetAnimationStateConfig {
  return PET_ANIMATION_STATES[id]
}

/** 校验配置表：字段合法、帧坐标/帧率/时长合法、nextState/events 目标存在、全部状态可达且可回到 idle（无孤立状态/死循环）。 */
export function validatePetAnimationConfig(
  states: Record<string, PetAnimationStateConfig> = PET_ANIMATION_STATES,
  frames: Record<string, PetFrameRect> = PET_FRAME_RECTS,
  atlas: { width: number; height: number; totalUniqueFrames: number; cellWidth: number; cellHeight: number; columns: number; rows: number } = PET_ATLAS_META,
): string[] {
  const errors: string[] = []
  const ids = Object.keys(states)
  const has = (id: unknown): boolean => typeof id === 'string' && Object.prototype.hasOwnProperty.call(states, id)

  // 必需状态
  for (const required of PET_REQUIRED_STATES) {
    if (!has(required)) errors.push(`required state "${required}" is missing`)
  }

  // 配置表字段与帧
  for (const [key, cfg] of Object.entries(states)) {
    if (!cfg || typeof cfg !== 'object') {
      errors.push(`state "${key}" config is invalid`)
      continue
    }
    if (cfg.id !== key) errors.push(`state "${key}" id "${cfg.id}" does not match its key`)
    if (!Number.isInteger(cfg.priority) || cfg.priority <= 0) errors.push(`state "${key}" priority must be a positive integer`)
    if (!Number.isFinite(cfg.fps) || cfg.fps < 1 || cfg.fps > 30) errors.push(`state "${key}" fps ${cfg.fps} is out of range 1..30`)
    if (typeof cfg.loop !== 'boolean') errors.push(`state "${key}" loop must be boolean`)
    if (typeof cfg.interruptible !== 'boolean') errors.push(`state "${key}" interruptible must be boolean`)
    if (typeof cfg.spriteSheet !== 'string' || !cfg.spriteSheet) errors.push(`state "${key}" spriteSheet is missing`)
    if (!Number.isFinite(cfg.transitionMs) || cfg.transitionMs < 0 || cfg.transitionMs > 500) {
      errors.push(`state "${key}" transitionMs ${cfg.transitionMs} is out of range 0..500`)
    }
    if (cfg.grabPolicy && !['immediate', 'delay', 'reject'].includes(cfg.grabPolicy)) {
      errors.push(`state "${key}" grabPolicy "${cfg.grabPolicy}" is invalid`)
    }

    if (cfg.loop) {
      if (cfg.durationMs !== null && cfg.durationMs !== undefined) {
        errors.push(`state "${key}" is a loop state so durationMs must be null`)
      }
    } else {
      if (!Number.isFinite(cfg.durationMs) || (cfg.durationMs as number) <= 0) {
        errors.push(`state "${key}" non-loop durationMs must be a positive finite number`)
      }
      if (!cfg.nextState) errors.push(`state "${key}" non-loop state must define nextState`)
    }
    if (cfg.nextState !== null && cfg.nextState !== undefined && !has(cfg.nextState)) {
      errors.push(`state "${key}" nextState "${cfg.nextState}" is not defined`)
    }
    for (const [event, target] of Object.entries(cfg.events ?? {})) {
      if (!has(target)) errors.push(`state "${key}" event "${event}" target "${target}" is not defined`)
    }
    if (!Array.isArray(cfg.poses) || cfg.poses.length === 0) {
      errors.push(`state "${key}" poses must be non-empty`)
      continue
    }
    for (const pose of cfg.poses) {
      const rect = cfg.frameRects?.[pose]
      if (!rect) {
        errors.push(`state "${key}" pose "${pose}" has no frameRects entry`)
        continue
      }
      if (!frames[pose]) errors.push(`state "${key}" pose "${pose}" is not defined in frame table`)
      const source = frames[pose]
      if (source && (rect.x !== source.x || rect.y !== source.y || rect.w !== source.w || rect.h !== source.h)) {
        errors.push(`state "${key}" frame "${pose}" does not match frame table`)
      }
      if (!Number.isFinite(rect.x) || !Number.isFinite(rect.y) || !(rect.w > 0) || !(rect.h > 0)) {
        errors.push(`state "${key}" frame "${pose}" has invalid rect`)
      } else {
        if (rect.x < 0 || rect.y < 0 || rect.x + rect.w > atlas.width || rect.y + rect.h > atlas.height) {
          errors.push(`state "${key}" frame "${pose}" is out of atlas bounds (${atlas.width}x${atlas.height})`)
        }
        if (rect.w !== atlas.cellWidth || rect.h !== atlas.cellHeight) {
          errors.push(`state "${key}" frame "${pose}" size ${rect.w}x${rect.h} does not match cell ${atlas.cellWidth}x${atlas.cellHeight}`)
        }
        if (!rect.anchor || !(rect.anchor.x >= 0 && rect.anchor.x <= 1) || !(rect.anchor.y >= 0 && rect.anchor.y <= 1)) {
          errors.push(`state "${key}" frame "${pose}" anchor is invalid`)
        }
      }
    }
  }

  // 链路完整性
  const chainChecks: Array<[string, Array<[string, string | null | undefined]>]> = [
    [
      'sleep_with_blanket',
      [
        ['seek_blanket', 'grab_blanket'],
        ['grab_blanket', 'cover_blanket'],
        ['cover_blanket', 'sleeping_loop'],
        ['wake_up', 'idle'],
      ],
    ],
    [
      'drag_and_drop',
      [
        ['grabbed', 'falling'],
        ['falling', 'impact_fall'],
        ['impact_fall', 'recover'],
        ['recover', 'idle'],
      ],
    ],
  ]
  for (const [chain, links] of chainChecks) {
    for (const [from, to] of links) {
      if (!has(from) || !has(to)) continue
      const cfg = states[from]
      const viaEvent = Object.values(cfg.events ?? {}).includes(to as PetAnimationStateId)
      if (cfg.nextState !== to && !viaEvent) {
        errors.push(`chain "${chain}" broken: "${from}" does not lead to "${to}" via nextState/event`)
      }
    }
  }
  if (!Object.values(states.grabbed?.events ?? {}).includes('falling')) {
    errors.push('chain "drag_and_drop" broken: grabbed must declare release -> falling')
  }
  if (!Object.values(states.falling?.events ?? {}).includes('impact_fall')) {
    errors.push('chain "drag_and_drop" broken: falling must declare ground -> impact_fall')
  }
  if (!Object.values(states.sleeping_loop?.events ?? {}).includes('wake_up')) {
    errors.push('chain "sleep_with_blanket" broken: sleeping_loop must declare wake -> wake_up')
  }

  // 可达性：从 idle 出发（nextState + events），所有状态必须可达；且所有状态必须能回到 idle，避免孤立死循环。
  if (has('idle')) {
    const outgoing = (id: string): string[] => {
      const cfg = states[id]
      const targets: string[] = []
      if (cfg.nextState && has(cfg.nextState)) targets.push(cfg.nextState)
      for (const target of Object.values(cfg.events ?? {})) if (has(target)) targets.push(target)
      return targets
    }
    const reachable = new Set<string>(['idle'])
    const queue = ['idle']
    while (queue.length) {
      const current = queue.shift() as string
      for (const next of outgoing(current)) {
        if (!reachable.has(next)) {
          reachable.add(next)
          queue.push(next)
        }
      }
    }
    for (const id of ids) {
      if (!reachable.has(id)) errors.push(`state "${id}" is unreachable from idle (orphan state)`)
    }
    const reverse = new Map<string, string[]>()
    for (const id of ids) {
      for (const next of outgoing(id)) {
        const list = reverse.get(next) ?? []
        list.push(id)
        reverse.set(next, list)
      }
    }
    const canReachIdle = new Set<string>(['idle'])
    const rq = ['idle']
    while (rq.length) {
      const current = rq.shift() as string
      for (const prev of reverse.get(current) ?? []) {
        if (!canReachIdle.has(prev)) {
          canReachIdle.add(prev)
          rq.push(prev)
        }
      }
    }
    for (const id of ids) {
      if (!canReachIdle.has(id)) errors.push(`state "${id}" cannot return to idle (dead-end/orphan loop)`)
    }
  }

  // 帧表 / 图集元数据自检
  if (atlas.columns * atlas.rows < atlas.totalUniqueFrames) {
    errors.push('atlas grid is too small for totalUniqueFrames')
  }
  if (Object.keys(frames).length !== atlas.totalUniqueFrames) {
    errors.push(`frame table count ${Object.keys(frames).length} does not match totalUniqueFrames ${atlas.totalUniqueFrames}`)
  }
  for (const [pose, rect] of Object.entries(frames)) {
    if (rect.x < 0 || rect.y < 0 || rect.x + rect.w > atlas.width || rect.y + rect.h > atlas.height) {
      errors.push(`frame "${pose}" is out of atlas bounds`)
    }
  }

  return errors
}
