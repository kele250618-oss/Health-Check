/**
 * 小析桌宠 8×8（64 帧）动作图配置（单一事实源）。
 *
 * 资源由 `frontend/scripts/preprocess_xiaoxi_frames64.py` 从源动作图切分并归一化：
 * 每帧 320×320 透明 PNG，统一 3× 缩放、水平居中、脚底接触基线固定在 y=300（93.75%），
 * 四角对齐后不会在站立/跑/跪/坐/躺/睡之间纵向跳动。
 *
 * 网格按行优先映射：
 * row 0 locomotion / row 1 emotions / row 2 doubt & social / row 3 chat & analysis
 * row 4 sports & spirit / row 5 leisure & dock / row 6 fatigue & physics / row 7 rest & weather
 */
import frameModules from './xiaoxiFrames64Urls'

export const XIAO_XI_64_ROWS = [
  ['idle', 'walk_1', 'walk_2', 'walk_3', 'walk_4', 'run_1', 'run_2', 'run_3'],
  ['cheer_open', 'wave_happy', 'pout_tap', 'angry_steam', 'smug_wink', 'cry_kneel', 'shock_jump', 'stand_calm'],
  ['think_q', 'listen_tilt', 'chin_rub', 'idea_bulb', 'ok_sparkle', 'side_eye', 'shy_poke', 'blush_cover'],
  ['greet_talk', 'nod_listen', 'memo_chat', 'type_console', 'holo_card', 'lens_scan', 'chart_pitch', 'shrug_ask'],
  ['stretch_up', 'lunge_prep', 'check_watch', 'high_five', 'pom_cheer', 'thumb_tip', 'whistle_cue', 'medal_show'],
  ['drink_bottle', 'snack_apple', 'bye_wave', 'guide_pose', 'heart_hands', 'peek_edge', 'sit_cross', 'sit_swing'],
  ['pant_bend', 'drain_lean', 'dizzy_spin', 'ko_flat', 'fall_air', 'pullup_hang', 'bonk_wall', 'warn_sign'],
  ['read_sit', 'zen_float', 'yawn_stretch', 'nod_doze', 'sleep_pillow', 'sleep_blanket', 'freeze_coat', 'shine_idle'],
] as const

export type XiaoXiFrame64Key = (typeof XIAO_XI_64_ROWS)[number][number]

/** 兼容既有组件/组合式函数使用的帧键类型名（等价于 64 帧语义键）。 */
export type XiaoXiPetFrame = XiaoXiFrame64Key

export const XIAO_XI_64_FRAME_IDS: readonly XiaoXiFrame64Key[] = XIAO_XI_64_ROWS.flat() as XiaoXiFrame64Key[]

export type XiaoXiShadowMotion = 'still' | 'walk' | 'run' | 'happy' | 'rest' | 'air' | 'float' | 'sleep'

export type XiaoXiFrameRowGroup =
  | 'locomotion'
  | 'emotions'
  | 'doubt-social'
  | 'chat-analysis'
  | 'sports-spirit'
  | 'leisure-dock'
  | 'fatigue-physics'
  | 'rest-weather'

export interface XiaoXiFrame64Meta {
  key: XiaoXiFrame64Key
  /** 0–63 行优先序号，等价于 r{row}c{col}。 */
  index: number
  row: number
  col: number
  file: string
  src: string
  group: XiaoXiFrameRowGroup
  label: string
  /** 语义停留/循环单帧时长（毫秒）。 */
  durationMs: number
  /** 表情态最短停留时长（毫秒），防止快速事件把表情闪过。 */
  minHoldMs: number
  /** 桥接链中的下一帧（fall_air -> dizzy_spin -> pant_bend；bonk_wall -> dizzy_spin）。 */
  bridgeFrame: XiaoXiFrame64Key | null
  /** 气泡/提示文案（业务或调试提示可直接复用）。 */
  bubbleHint: string
  shadowMotion: XiaoXiShadowMotion
  shadowScale: number
  shadowOpacity: number
  /** 0（贴地）–1（腾空/飘浮）的离地高度档位，用于阴影缩放与透明度。 */
  altitude: number
}

interface FrameSpec {
  key: XiaoXiFrame64Key
  label: string
  bubble: string
  durationMs: number
  minHoldMs?: number
  shadowMotion: XiaoXiShadowMotion
  shadowScale?: number
  shadowOpacity?: number
  altitude?: number
}

const ROW_GROUPS: readonly XiaoXiFrameRowGroup[] = [
  'locomotion',
  'emotions',
  'doubt-social',
  'chat-analysis',
  'sports-spirit',
  'leisure-dock',
  'fatigue-physics',
  'rest-weather',
]

function still(durationMs: number, shadowMotion: XiaoXiShadowMotion = 'still', extra: Partial<FrameSpec> = {}): Omit<FrameSpec, 'key' | 'label' | 'bubble'> {
  return { durationMs, minHoldMs: Math.min(durationMs, Math.max(450, Math.round(durationMs * 0.7))), shadowMotion, ...extra }
}

const ROW_SPECS: readonly (readonly FrameSpec[])[] = [
  // Row 0 — Locomotion
  [
    { key: 'idle', label: '小析待机陪伴', bubble: '小析在桌面陪你，随时可以戳一戳。', ...still(1800, 'still', { minHoldMs: 600 }) },
    { key: 'walk_1', label: '小析散步（迈步 1）', bubble: '散步中，左看看右看看～', ...still(150, 'walk', { shadowScale: 1.05, shadowOpacity: 0.88, minHoldMs: 120 }) },
    { key: 'walk_2', label: '小析散步（迈步 2）', bubble: '巡逻中，发现校园里的小角落。', ...still(150, 'walk', { shadowScale: 1.07, shadowOpacity: 0.86, minHoldMs: 120 }) },
    { key: 'walk_3', label: '小析散步（迈步 3）', bubble: '慢慢走，也算给身体充充电。', ...still(150, 'walk', { shadowScale: 1.05, shadowOpacity: 0.88, minHoldMs: 120 }) },
    { key: 'walk_4', label: '小析转身（过渡）', bubble: '走到边界啦，转身去另一边看看。', ...still(150, 'walk', { shadowScale: 1.07, shadowOpacity: 0.86, minHoldMs: 120 }) },
    { key: 'run_1', label: '小析慢跑（迈步 1）', bubble: '冲刺巡逻中，跟紧我！', ...still(110, 'run', { shadowScale: 1.15, shadowOpacity: 0.82, altitude: 0.18, minHoldMs: 100 }) },
    { key: 'run_2', label: '小析慢跑（腾空）', bubble: '元气慢跑，注意脚下节奏～', ...still(110, 'run', { shadowScale: 1.08, shadowOpacity: 0.7, altitude: 0.42, minHoldMs: 100 }) },
    { key: 'run_3', label: '小析慢跑（落地）', bubble: '跑起来，心率也跟着活跃啦！', ...still(110, 'run', { shadowScale: 1.15, shadowOpacity: 0.82, altitude: 0.16, minHoldMs: 100 }) },
  ],
  // Row 1 — Emotions
  [
    { key: 'cheer_open', label: '小析开心欢呼', bubble: '太棒啦，小析为你欢呼！', ...still(1000, 'happy', { shadowScale: 0.94, shadowOpacity: 0.95 }) },
    { key: 'wave_happy', label: '小析开心挥手', bubble: '嗨，小析在呢～', ...still(1000, 'happy', { shadowScale: 0.95, shadowOpacity: 0.95 }) },
    { key: 'pout_tap', label: '小析轻点提醒', bubble: '小析轻轻提醒你一下～', ...still(1000, 'still', { shadowScale: 0.96, shadowOpacity: 0.94 }) },
    { key: 'angry_steam', label: '小析鼓脸冒气', bubble: '哼，再拖延小析要冒气啦！', ...still(1000, 'still', { shadowScale: 0.97, shadowOpacity: 0.94 }) },
    { key: 'smug_wink', label: '小析得意眨眼', bubble: '这点小问题，包在小析身上～', ...still(1000, 'still', { shadowScale: 0.96, shadowOpacity: 0.94 }) },
    { key: 'cry_kneel', label: '小析跪地委屈', bubble: '呜呜，小析有点委屈…', ...still(1200, 'rest', { shadowScale: 1, shadowOpacity: 0.8 }) },
    { key: 'shock_jump', label: '小析震惊跳起', bubble: '诶？！等一下！', ...still(850, 'air', { shadowScale: 0.72, shadowOpacity: 0.48, altitude: 0.62, minHoldMs: 500 }) },
    { key: 'stand_calm', label: '小析安静站立', bubble: '安安静静陪着你。', ...still(1200, 'still', { shadowScale: 0.97, shadowOpacity: 0.94 }) },
  ],
  // Row 2 — Doubt & Social
  [
    { key: 'think_q', label: '小析疑惑思考', bubble: '小析想一想…', ...still(1100, 'still', { shadowScale: 0.97, shadowOpacity: 0.94, minHoldMs: 700 }) },
    { key: 'listen_tilt', label: '小析歪头倾听', bubble: '嗯嗯，我在听～', ...still(1000, 'still') },
    { key: 'chin_rub', label: '小析托腮琢磨', bubble: '让我再琢磨一下，马上就好。', ...still(1050, 'still') },
    { key: 'idea_bulb', label: '小析灵光一现', bubble: '想到思路啦！', ...still(950, 'happy', { shadowScale: 0.95, shadowOpacity: 0.95 }) },
    { key: 'ok_sparkle', label: '小析比 OK 闪亮', bubble: '没问题，交给我！', ...still(900, 'happy', { shadowScale: 0.94, shadowOpacity: 0.96 }) },
    { key: 'side_eye', label: '小析侧目观察', bubble: '小析悄悄观察一下…', ...still(1000, 'still') },
    { key: 'shy_poke', label: '小析害羞被戳', bubble: '哎呀，别一直戳我啦～', ...still(950, 'happy', { shadowScale: 0.95, shadowOpacity: 0.95, minHoldMs: 550 }) },
    { key: 'blush_cover', label: '小析捂脸害羞', bubble: '被夸得有点不好意思…', ...still(950, 'happy', { shadowScale: 0.95, shadowOpacity: 0.95 }) },
  ],
  // Row 3 — Chat & Analysis
  [
    { key: 'greet_talk', label: '小析打招呼', bubble: '嗨，我是小析，有什么想聊的？', ...still(950, 'happy', { shadowScale: 0.95, shadowOpacity: 0.95, minHoldMs: 700 }) },
    { key: 'nod_listen', label: '小析点头倾听', bubble: '明白，小析记下啦。', ...still(950, 'still') },
    { key: 'memo_chat', label: '小析记录对话', bubble: '正在整理要点…', ...still(950, 'still', { minHoldMs: 650 }) },
    { key: 'type_console', label: '小析操作面板', bubble: '正在翻看数据面板…', ...still(900, 'still') },
    { key: 'holo_card', label: '小析展开卡片', bubble: '给你看一张重点卡片～', ...still(1000, 'still') },
    { key: 'lens_scan', label: '小析扫描分析', bubble: '正在扫描分析数据…', ...still(950, 'still', { minHoldMs: 650 }) },
    { key: 'chart_pitch', label: '小析图表讲解', bubble: '给你划个重点～', ...still(1050, 'still', { minHoldMs: 650 }) },
    { key: 'shrug_ask', label: '小析摊手询问', bubble: '可以再多告诉小析一点吗？', ...still(1000, 'still') },
  ],
  // Row 4 — Sports & Spirit
  [
    { key: 'stretch_up', label: '小析伸展拉伸', bubble: '起来伸个懒腰，肩颈松一松～', ...still(1100, 'still', { minHoldMs: 700 }) },
    { key: 'lunge_prep', label: '小析弓步准备', bubble: '热身到位，再开始训练！', ...still(1050, 'still') },
    { key: 'check_watch', label: '小析看运动手表', bubble: '看看今天的心率和步数～', ...still(1000, 'still') },
    { key: 'high_five', label: '小析击掌', bubble: '击个掌，今天也超棒！', ...still(900, 'happy', { shadowScale: 0.94, shadowOpacity: 0.95 }) },
    { key: 'pom_cheer', label: '小析举花球应援', bubble: '冲呀！今天也元气满满～', ...still(1000, 'happy', { shadowScale: 0.93, shadowOpacity: 0.96, minHoldMs: 700 }) },
    { key: 'thumb_tip', label: '小析竖大拇指', bubble: '这波很稳，点赞！', ...still(950, 'happy', { shadowScale: 0.95, shadowOpacity: 0.95, minHoldMs: 600 }) },
    { key: 'whistle_cue', label: '小析吹哨提示', bubble: '集合啦，准备开始运动！', ...still(950, 'still') },
    { key: 'medal_show', label: '小析展示奖牌', bubble: '报告生成好啦，成绩亮眼！', ...still(1200, 'happy', { shadowScale: 0.94, shadowOpacity: 0.96, minHoldMs: 800 }) },
  ],
  // Row 5 — Leisure & Dock
  [
    { key: 'drink_bottle', label: '小析喝水补水', bubble: '喝口水，补水一下～', ...still(1100, 'still', { minHoldMs: 750 }) },
    { key: 'snack_apple', label: '小析吃苹果加餐', bubble: '补充点能量，别饿着自己～', ...still(1100, 'still', { minHoldMs: 750 }) },
    { key: 'bye_wave', label: '小析挥手道别', bubble: '下次见，记得动一动哦～', ...still(950, 'happy', { shadowScale: 0.95, shadowOpacity: 0.95 }) },
    { key: 'guide_pose', label: '小析引导指路', bubble: '跟我来，这边走～', ...still(1000, 'still') },
    { key: 'heart_hands', label: '小析比心', bubble: '收到你的摸摸头啦～', ...still(1000, 'happy', { shadowScale: 0.94, shadowOpacity: 0.96, minHoldMs: 700 }) },
    { key: 'peek_edge', label: '小析探出头', bubble: '小析在侧边偷偷看你～', ...still(1000, 'still') },
    { key: 'sit_cross', label: '小析盘腿坐下', bubble: '坐下来歇一会儿吧。', ...still(1300, 'rest', { shadowScale: 1.04, shadowOpacity: 0.78 }) },
    { key: 'sit_swing', label: '小析晃脚小憩', bubble: '晃一晃脚，放松一下～', ...still(1150, 'rest', { shadowScale: 1.04, shadowOpacity: 0.78 }) },
  ],
  // Row 6 — Fatigue & Physics
  [
    { key: 'pant_bend', label: '小析弯腰喘气', bubble: '有点累啦，记得放慢节奏休息一下～', ...still(1200, 'rest', { shadowScale: 1.02, shadowOpacity: 0.78, minHoldMs: 850 }) },
    { key: 'drain_lean', label: '小析脱力倾斜', bubble: '电量告急，先歇口气…', ...still(1100, 'rest', { shadowScale: 1, shadowOpacity: 0.76, minHoldMs: 700 }) },
    { key: 'dizzy_spin', label: '小析转圈眩晕', bubble: '转晕啦，先缓一缓～', ...still(950, 'happy', { shadowScale: 0.9, shadowOpacity: 0.72, minHoldMs: 600 }) },
    { key: 'ko_flat', label: '小析累趴下', bubble: '不行了，小析要先躺平五分钟…', ...still(1400, 'rest', { shadowScale: 1.08, shadowOpacity: 0.72, minHoldMs: 950 }) },
    { key: 'fall_air', label: '小析下落腾空', bubble: '哇——落地要稳！', ...still(750, 'air', { shadowScale: 0.62, shadowOpacity: 0.42, altitude: 0.82, minHoldMs: 420 }) },
    { key: 'pullup_hang', label: '小析单杠悬垂', bubble: '抓着单杠荡一荡～', ...still(1000, 'air', { shadowScale: 0.76, shadowOpacity: 0.52, altitude: 0.48 }) },
    { key: 'bonk_wall', label: '小析撞到墙边', bubble: '哎哟，撞到边啦～', ...still(950, 'still', { shadowScale: 0.97, shadowOpacity: 0.88 }) },
    { key: 'warn_sign', label: '小析举警示牌', bubble: '注意安全，量力而行～', ...still(1050, 'still', { minHoldMs: 700 }) },
  ],
  // Row 7 — Rest & Weather
  [
    { key: 'read_sit', label: '小析坐着阅读', bubble: '小析翻翻健康小册子～', ...still(1200, 'rest', { shadowScale: 1.04, shadowOpacity: 0.78 }) },
    { key: 'zen_float', label: '小析冥想漂浮', bubble: '深呼吸，放空一下～', ...still(1300, 'float', { shadowScale: 0.74, shadowOpacity: 0.5, altitude: 0.42 }) },
    { key: 'yawn_stretch', label: '小析打哈欠伸懒腰', bubble: '哈欠～起来活动活动吧。', ...still(1150, 'rest', { shadowScale: 0.98, shadowOpacity: 0.82 }) },
    { key: 'nod_doze', label: '小析打瞌睡', bubble: '困意来袭，小析打个盹…', ...still(1150, 'sleep', { shadowScale: 1.04, shadowOpacity: 0.72 }) },
    { key: 'sleep_pillow', label: '小析抱枕睡觉', bubble: '小析先眯一会儿，你也早点休息～', ...still(1400, 'sleep', { shadowScale: 1.08, shadowOpacity: 0.7, minHoldMs: 1000 }) },
    { key: 'sleep_blanket', label: '小析盖被睡觉', bubble: '盖好被子，睡个安稳觉。', ...still(1500, 'sleep', { shadowScale: 1.1, shadowOpacity: 0.68, minHoldMs: 1000 }) },
    { key: 'freeze_coat', label: '小析裹紧外套', bubble: '降温啦，多穿一件别着凉～', ...still(1150, 'still', { shadowScale: 1, shadowOpacity: 0.9, minHoldMs: 750 }) },
    { key: 'shine_idle', label: '小析晴好待机', bubble: '天气不错，出去晒晒太阳吧～', ...still(1100, 'happy', { shadowScale: 0.95, shadowOpacity: 0.96, minHoldMs: 650 }) },
  ],
]

const FRAME_URLS = frameModules as Record<string, string>

function urlFor(row: number, col: number): string {
  const key = `../assets/mascot/xiaoxi/frames-64/r${row}c${col}.png`
  return FRAME_URLS[key] ?? ''
}

const BRIDGE_NEXT: Partial<Record<XiaoXiFrame64Key, XiaoXiFrame64Key>> = {
  fall_air: 'dizzy_spin',
  dizzy_spin: 'pant_bend',
  bonk_wall: 'dizzy_spin',
}

function buildMeta(): Record<XiaoXiFrame64Key, XiaoXiFrame64Meta> {
  const map = {} as Record<XiaoXiFrame64Key, XiaoXiFrame64Meta>
  ROW_SPECS.forEach((rowSpecs, row) => {
    rowSpecs.forEach((spec, col) => {
      map[spec.key] = {
        key: spec.key,
        index: row * 8 + col,
        row,
        col,
        file: `r${row}c${col}.png`,
        src: urlFor(row, col),
        group: ROW_GROUPS[row],
        label: spec.label,
        durationMs: spec.durationMs,
        minHoldMs: spec.minHoldMs ?? spec.durationMs,
        bridgeFrame: BRIDGE_NEXT[spec.key] ?? null,
        bubbleHint: spec.bubble,
        shadowMotion: spec.shadowMotion,
        shadowScale: spec.shadowScale ?? (spec.shadowMotion === 'still' ? 1 : 1),
        shadowOpacity: spec.shadowOpacity ?? 0.95,
        altitude: spec.altitude ?? 0,
      }
    })
  })
  return map
}

export const XIAO_XI_64_FRAME_MAP: Record<XiaoXiFrame64Key, XiaoXiFrame64Meta> = buildMeta()

export const XIAO_XI_64_FRAME_LIST: readonly XiaoXiFrame64Meta[] = XIAO_XI_64_FRAME_IDS.map((key) => XIAO_XI_64_FRAME_MAP[key])

/** 多帧循环组（按顺序循环播放）。 */
export const XIAO_XI_64_LOOPS = {
  walk: ['walk_1', 'walk_2', 'walk_3'],
  run: ['run_1', 'run_2', 'run_3'],
  sleep: ['sleep_pillow', 'nod_doze'],
  stream: ['memo_chat', 'lens_scan'],
  leisure: ['drink_bottle', 'sit_cross', 'stretch_up', 'check_watch'],
  presetFocus: ['lens_scan', 'memo_chat', 'chart_pitch'],
  presetCheer: ['pom_cheer', 'thumb_tip', 'wave_happy'],
} as const satisfies Record<string, readonly XiaoXiFrame64Key[]>

export type XiaoXi64LoopName = keyof typeof XIAO_XI_64_LOOPS

/** 桥接链：拖拽下落/撞边后按顺序插入过渡帧，避免硬切。 */
export const XIAO_XI_64_BRIDGE_CHAINS: Partial<Record<XiaoXiFrame64Key, readonly XiaoXiFrame64Key[]>> = {
  fall_air: ['dizzy_spin', 'pant_bend'],
  bonk_wall: ['dizzy_spin'],
  dizzy_spin: ['pant_bend'],
}

export function resolveXiaoXiBridgeChain(frame: unknown): XiaoXiFrame64Key[] {
  const key = normalizeXiaoXi64Frame(frame)
  const chain = XIAO_XI_64_BRIDGE_CHAINS[key]
  return chain ? [key, ...chain] : [key]
}

/** 旧 12 帧命名兼容别名（供旧调用方/数据平滑过渡到 64 帧语义）。 */
export const XIAO_XI_LEGACY_FRAME_ALIASES: Record<string, XiaoXiFrame64Key> = {
  idle: 'idle',
  walk1: 'walk_1',
  walk2: 'walk_3',
  run: 'run_1',
  chat_greet: 'greet_talk',
  ask_doubt: 'think_q',
  analyze: 'lens_scan',
  point_tip: 'chart_pitch',
  hydrate: 'drink_bottle',
  happy: 'pom_cheer',
  exhausted: 'pant_bend',
  sleep: 'sleep_pillow',
}

const KNOWN_FRAME_KEYS = new Set<string>(XIAO_XI_64_FRAME_IDS)

export function isXiaoXi64Frame(value: unknown): value is XiaoXiFrame64Key {
  return typeof value === 'string' && KNOWN_FRAME_KEYS.has(value)
}

export function normalizeXiaoXi64Frame(value: unknown, fallback: XiaoXiFrame64Key = 'idle'): XiaoXiFrame64Key {
  if (isXiaoXi64Frame(value)) return value
  if (typeof value === 'string' && XIAO_XI_LEGACY_FRAME_ALIASES[value]) {
    return XIAO_XI_LEGACY_FRAME_ALIASES[value]
  }
  return fallback
}

export function getXiaoXiFrame64Meta(value: unknown): XiaoXiFrame64Meta {
  return XIAO_XI_64_FRAME_MAP[normalizeXiaoXi64Frame(value)]
}

export function xiaoXi64FrameLabel(value: unknown): string {
  return getXiaoXiFrame64Meta(value).label
}

/** 把整套 64 帧一次性预加载到浏览器图片缓存，切帧时同步取缓存不闪烁。 */
export function preloadXiaoXi64Frames(): HTMLImageElement[] {
  const ImageCtor = (globalThis as { Image?: typeof Image }).Image
  if (typeof ImageCtor !== 'function') return []
  const loaded: HTMLImageElement[] = []
  for (const meta of XIAO_XI_64_FRAME_LIST) {
    if (!meta.src) continue
    const img = new ImageCtor()
    img.decoding = 'async'
    img.draggable = false
    img.src = meta.src
    loaded.push(img)
  }
  return loaded
}

/** 「穿搭与帧预设」：用户可选自动跟随或固定演示帧组，持久化到 localStorage。 */
export type XiaoXiFramePresetId = 'auto' | 'calm' | 'walking' | 'wave' | 'focus' | 'cheer' | 'sport_relax' | 'rest'

export interface XiaoXiFramePresetOption {
  id: XiaoXiFramePresetId
  label: string
  description: string
  frames: readonly XiaoXiFrame64Key[]
}

export const XIAO_XI_FRAME_PRESETS: readonly XiaoXiFramePresetOption[] = [
  { id: 'auto', label: '跟随状态', description: '按互动与业务事件自动切帧', frames: ['idle'] },
  { id: 'calm', label: '安静陪伴', description: '待机站立 / 平静陪伴', frames: ['idle'] },
  { id: 'walking', label: '散步循环', description: '5 帧直行，边界 3 帧转身', frames: XIAO_XI_64_LOOPS.walk },
  { id: 'wave', label: '招手', description: '8 帧正面招手循环', frames: ['wave_happy'] },
  { id: 'focus', label: '专注分析', description: '扫描 / 记录 / 讲图表循环', frames: XIAO_XI_64_LOOPS.presetFocus },
  { id: 'cheer', label: '元气应援', description: '花球 / 点赞 / 挥手循环', frames: XIAO_XI_64_LOOPS.presetCheer },
  { id: 'sport_relax', label: '运动休闲', description: '补水放松中', frames: XIAO_XI_64_LOOPS.leisure },
  { id: 'rest', label: '休息睡眠', description: '入睡后循环呼吸', frames: XIAO_XI_64_LOOPS.sleep },
]

export const XIAO_XI_FRAME_PRESET_STORAGE_KEY = 'xiaoxi.pet.framePreset.v1'

const PRESET_IDS = new Set<string>(XIAO_XI_FRAME_PRESETS.map((preset) => preset.id))

export function normalizeXiaoXiFramePreset(value: unknown): XiaoXiFramePresetId {
  return typeof value === 'string' && PRESET_IDS.has(value) ? (value as XiaoXiFramePresetId) : 'auto'
}

export function getXiaoXiFramePreset(value: unknown): XiaoXiFramePresetOption {
  const id = normalizeXiaoXiFramePreset(value)
  return XIAO_XI_FRAME_PRESETS.find((preset) => preset.id === id) ?? XIAO_XI_FRAME_PRESETS[0]
}

export function loadXiaoXiFramePreset(storage?: Storage): XiaoXiFramePresetId {
  try {
    const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null)
    if (!target) return 'auto'
    return normalizeXiaoXiFramePreset(target.getItem(XIAO_XI_FRAME_PRESET_STORAGE_KEY))
  } catch {
    return 'auto'
  }
}

export function saveXiaoXiFramePreset(preset: XiaoXiFramePresetId, storage?: Storage): void {
  try {
    const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null)
    if (!target) return
    const normalized = normalizeXiaoXiFramePreset(preset)
    if (normalized === 'auto') target.removeItem(XIAO_XI_FRAME_PRESET_STORAGE_KEY)
    else target.setItem(XIAO_XI_FRAME_PRESET_STORAGE_KEY, normalized)
  } catch {
    // localStorage 不可用时仅保留内存态
  }
}