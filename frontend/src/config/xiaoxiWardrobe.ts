/**
 * 小析桌宠 4 套穿搭 × 16 动作（64 帧）配置单一事实源。
 *
 * v6 素材包（`xiaoxi_codex_bundle_v6_all_outfits.zip`）的 public/pet/outfits 包含 4 套 × 32 帧：
 *   - Canvas 32 帧图集：`public/pet/outfits/{sport,training,review,rest}/spritesheet_all.{webp,png}`
 *     （1600×800，8×4，200×200/格，透明 RGBA，锚点 {x:0.5,y:1.0}）；
 *   - DOM 回退 16 动作帧：`src/assets/mascot/xiaoxi/wardrobe/{sport,casual,study,rest}/f00..f15.{webp,png}`
 *     （由 v6 的 32 帧按 `XIAO_XI_WARDROBE_ACTION_ATLAS_POSE` 映射后缩放至 320×320，webp 优先 + png 回退）。
 *
 * 包 id 与项目规范 id 的兼容映射（保留既有 canonical id，避免打断现有引用与持久化）：
 *   sport → sport；training → casual；review → study；rest → rest；
 *   原 legacy id（default-sport/training/review/rest）继续通过 alias 支持。
 *
 * 16 动作：idle / walk_a / walk_b / walk_c / run / happy / angry / sad /
 *   surprised / doubt / greet / analyze / point_tip / hydrate / exhausted / fall_or_sleep。
 * 每套 32 帧中的其余姿态仅由 Canvas 图集使用。回退帧统一 320×320 透明画布、
 * 脚底锚点对齐图像底部，切换动作/穿搭不纵向跳动。
 */
import {
  XIAO_XI_WARDROBE_PNG_MODULES,
  XIAO_XI_WARDROBE_WEBP_MODULES,
} from './xiaoxiWardrobeUrls'

export const XIAO_XI_WARDROBE_OUTFITS = ['sport', 'casual', 'study', 'rest'] as const
export type XiaoXiWardrobeOutfit = (typeof XIAO_XI_WARDROBE_OUTFITS)[number]

export const XIAO_XI_WARDROBE_ACTIONS = [
  'idle',
  'walk_a',
  'walk_b',
  'walk_c',
  'run',
  'happy',
  'angry',
  'sad',
  'surprised',
  'doubt',
  'greet',
  'analyze',
  'point_tip',
  'hydrate',
  'exhausted',
  'fall_or_sleep',
] as const
export type XiaoXiWardrobeAction = (typeof XIAO_XI_WARDROBE_ACTIONS)[number]
export type XiaoXiWardrobeLookupAction = XiaoXiWardrobeAction | 'sleep'
export type XiaoXiWardrobeFormat = 'webp' | 'png'
export type XiaoXiWardrobePackOutfit = 'sport' | 'training' | 'review' | 'rest'

/**
 * v6 32 帧姿态清单（与 `/pet/v4/spritesheet.json` 的 8×4 行优先顺序一致）。
 * 这 32 个键也是 Canvas 图集可用的全部动作名；其中 16 个被映射到下方规范动作作为 DOM 回退帧。
 */
export const XIAO_XI_WARDROBE_ATLAS_POSES = [
  'angry_pout',
  'blanket_spread',
  'blanket_take',
  'blanket_wrap',
  'cry_sad',
  'dizzy_spin',
  'exhausted_pant',
  'fall_air',
  'greet',
  'happy_wave',
  'hydrate',
  'idle',
  'jump_cheer',
  'lens_scan',
  'note_taking',
  'ok_sparkle',
  'pillow_hug',
  'report_board',
  'run_1',
  'run_2',
  'run_3',
  'shock_scare',
  'sleep_1',
  'sleep_2',
  'star_eyes',
  'think_q',
  'tumble',
  'walk_1',
  'walk_2',
  'walk_3',
  'walk_4',
  'yawn_stretch',
] as const
export type XiaoXiWardrobeAtlasPose = (typeof XIAO_XI_WARDROBE_ATLAS_POSES)[number]

/** 16 个规范动作在 v6 32 帧中的代表姿态；回退帧由这些姿态生成，其余姿态只进入 Canvas 图集。 */
export const XIAO_XI_WARDROBE_ACTION_ATLAS_POSE: Record<XiaoXiWardrobeAction, XiaoXiWardrobeAtlasPose> = {
  idle: 'idle',
  walk_a: 'walk_1',
  walk_b: 'walk_2',
  walk_c: 'walk_3',
  run: 'run_1',
  happy: 'happy_wave',
  angry: 'angry_pout',
  sad: 'cry_sad',
  surprised: 'shock_scare',
  doubt: 'think_q',
  greet: 'greet',
  analyze: 'lens_scan',
  point_tip: 'report_board',
  hydrate: 'hydrate',
  exhausted: 'exhausted_pant',
  fall_or_sleep: 'sleep_1',
}

export const XIAO_XI_WARDROBE_STORAGE_KEY = 'xiaoxi.pet.wardrobeOutfit.v1'
export const XIAO_XI_WARDROBE_MANUAL_STORAGE_KEY = 'xiaoxi.pet.wardrobeManual.v1'
export const XIAO_XI_WARDROBE_DEFAULT_OUTFIT: XiaoXiWardrobeOutfit = 'sport'
export const XIAO_XI_WARDROBE_FRAME_SIZE = 320
/** 脚底接触基线在 320 画布中的 y 坐标（含 20px 底部安全边距）。 */
export const XIAO_XI_WARDROBE_BASELINE_Y = 300

/** 8 帧「招手」动作：与 4 套穿搭同源换色，Canvas 用 8×1 条图，DOM 降级用逐帧 320 图。 */
export const XIAO_XI_WAVE_FRAME_COUNT = 8
export const XIAO_XI_WAVE_FRAME_MS = 1000 / 6
export const XIAO_XI_WAVE_CELL_SIZE = 200
export const XIAO_XI_WAVE_STRIP_WIDTH = XIAO_XI_WAVE_CELL_SIZE * XIAO_XI_WAVE_FRAME_COUNT
export const XIAO_XI_WAVE_STRIP_HEIGHT = XIAO_XI_WAVE_CELL_SIZE
export const XIAO_XI_WAVE_PACK_OUTFIT: Record<XiaoXiWardrobeOutfit, XiaoXiWardrobePackOutfit> = {
  sport: 'sport',
  casual: 'training',
  study: 'review',
  rest: 'rest',
}
export const XIAO_XI_WAVE_POSES = [
  'wave_0',
  'wave_1',
  'wave_2',
  'wave_3',
  'wave_4',
  'wave_5',
  'wave_6',
  'wave_7',
] as const
export type XiaoXiWavePose = (typeof XIAO_XI_WAVE_POSES)[number]

/** 识别 Canvas 8 帧招手 pose（wave_0..wave_7），非招手返回 null。 */
export function xiaoXiWavePoseIndex(pose: string | null | undefined): number | null {
  if (typeof pose !== 'string') return null
  const match = /^wave_([0-7])$/.exec(pose)
  return match ? Number(match[1]) : null
}

export function xiaoXiWavePose(index: number): XiaoXiWavePose {
  const safe = ((Math.trunc(Number.isFinite(index) ? index : 0) % XIAO_XI_WAVE_FRAME_COUNT) + XIAO_XI_WAVE_FRAME_COUNT)
    % XIAO_XI_WAVE_FRAME_COUNT
  return XIAO_XI_WAVE_POSES[safe]
}

export interface XiaoXiWardrobeOutfitMeta {
  id: XiaoXiWardrobeOutfit
  label: string
  shortLabel: string
  hint: string
  description: string
  accent: string
  /** 兼容旧 `assistantWardrobe` 的套装 id。 */
  legacyId: 'default-sport' | 'training' | 'review' | 'rest'
}

export const XIAO_XI_WARDROBE_OUTFIT_META: Record<XiaoXiWardrobeOutfit, XiaoXiWardrobeOutfitMeta> = {
  sport: {
    id: 'sport',
    label: '运动装',
    shortLabel: '运',
    hint: '轻便运动',
    description: '轻便运动装，适合打卡、散步与训练提醒',
    accent: '#2E7D6B',
    legacyId: 'default-sport',
  },
  casual: {
    id: 'casual',
    label: '训练装',
    shortLabel: '训',
    hint: '打卡训练',
    description: '打卡训练装，适合训练、热身与打卡提醒（兼容 v6 training）',
    accent: '#C87A2B',
    legacyId: 'training',
  },
  study: {
    id: 'study',
    label: '复习装',
    shortLabel: '复',
    hint: '复盘复习',
    description: '复盘复习装，适合 AI 问答、数据分析和复盘（兼容 v6 review）',
    accent: '#4A78A8',
    legacyId: 'review',
  },
  rest: {
    id: 'rest',
    label: '休息装',
    shortLabel: '休',
    hint: '休息恢复',
    description: '休息恢复装，适合夜间和疲惫休息',
    accent: '#7D68B0',
    legacyId: 'rest',
  },
}

export const XIAO_XI_WARDROBE_OUTFIT_LIST: readonly XiaoXiWardrobeOutfitMeta[] =
  XIAO_XI_WARDROBE_OUTFITS.map((id) => XIAO_XI_WARDROBE_OUTFIT_META[id])

export const XIAO_XI_WARDROBE_LEGACY_OUTFIT_MAP: Record<string, XiaoXiWardrobeOutfit> = {
  'default-sport': 'sport',
  sport: 'sport',
  training: 'casual',
  casual: 'casual',
  review: 'study',
  study: 'study',
  rest: 'rest',
}

/** 小析 v6 Q 版全穿搭资源版本号：统一覆盖历史成女/旧比例图集与帧的浏览器内存/磁盘缓存；q7 调整 walk_3 直行朝向与 walk_4 边界转身方向。 */
export const XIAO_XI_WARDROBE_ASSET_VERSION = 'q7-walk-dir-20261230'

/** 招手帧/条图独立版本号：已由成女比例条图重建为 Q 版 `greet` 姿态，需覆盖旧缓存。 */
export const XIAO_XI_WAVE_ASSET_VERSION = 'q8-wave-training-20261231'

function xiaoXiWardrobePublicAsset(path: string, versioned = true): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '')
  const url = `${base}/${path.replace(/^\/+/, '')}`
  return versioned ? `${url}${url.includes('?') ? '&' : '?'}v=${XIAO_XI_WARDROBE_ASSET_VERSION}` : url
}

export interface XiaoXiWardrobeOutfitAtlasMeta {
  outfit: XiaoXiWardrobeOutfit
  /** v6 素材包目录名（training/review 分别对应项目规范 id casual/study）。 */
  packOutfit: XiaoXiWardrobePackOutfit
  webp: string
  png: string
  columns: number
  rows: number
  cellWidth: number
  cellHeight: number
  poses: readonly XiaoXiWardrobeAtlasPose[]
}

/** 4 套穿搭的 Canvas 32 帧图集；webp 优先，失败时回退 png。 */
export const XIAO_XI_WARDROBE_OUTFIT_ATLASES: Record<XiaoXiWardrobeOutfit, XiaoXiWardrobeOutfitAtlasMeta> = {
  sport: {
    outfit: 'sport',
    packOutfit: 'sport',
    webp: xiaoXiWardrobePublicAsset('/pet/outfits/sport/spritesheet_all.webp'),
    png: xiaoXiWardrobePublicAsset('/pet/outfits/sport/spritesheet_all.png'),
    columns: 8,
    rows: 4,
    cellWidth: 200,
    cellHeight: 200,
    poses: XIAO_XI_WARDROBE_ATLAS_POSES,
  },
  casual: {
    outfit: 'casual',
    packOutfit: 'training',
    webp: xiaoXiWardrobePublicAsset('/pet/outfits/training/spritesheet_all.webp'),
    png: xiaoXiWardrobePublicAsset('/pet/outfits/training/spritesheet_all.png'),
    columns: 8,
    rows: 4,
    cellWidth: 200,
    cellHeight: 200,
    poses: XIAO_XI_WARDROBE_ATLAS_POSES,
  },
  study: {
    outfit: 'study',
    packOutfit: 'review',
    webp: xiaoXiWardrobePublicAsset('/pet/outfits/review/spritesheet_all.webp'),
    png: xiaoXiWardrobePublicAsset('/pet/outfits/review/spritesheet_all.png'),
    columns: 8,
    rows: 4,
    cellWidth: 200,
    cellHeight: 200,
    poses: XIAO_XI_WARDROBE_ATLAS_POSES,
  },
  rest: {
    outfit: 'rest',
    packOutfit: 'rest',
    webp: xiaoXiWardrobePublicAsset('/pet/outfits/rest/spritesheet_all.webp'),
    png: xiaoXiWardrobePublicAsset('/pet/outfits/rest/spritesheet_all.png'),
    columns: 8,
    rows: 4,
    cellWidth: 200,
    cellHeight: 200,
    poses: XIAO_XI_WARDROBE_ATLAS_POSES,
  },
}

export type XiaoXiShadowMotion = 'still' | 'walk' | 'run' | 'happy' | 'rest' | 'air' | 'float' | 'sleep'

export interface XiaoXiWardrobeFrameMeta {
  outfit: XiaoXiWardrobeOutfit
  action: XiaoXiWardrobeLookupAction
  /** 实际取图的源动作（`sleep` 会安全回退到 `rest/f15`）。 */
  sourceAction: XiaoXiWardrobeAction
  index: number
  row: number
  col: number
  file: string
  pngFile: string
  webp: string
  png: string
  label: string
  durationMs: number
  minHoldMs: number
  bridgeFrame: XiaoXiWardrobeAction | null
  bubbleHint: string
  shadowMotion: XiaoXiShadowMotion
  shadowScale: number
  shadowOpacity: number
  /** 0 贴地 – 1 腾空，用于地面阴影缩放与透明度。 */
  altitude: number
}

interface ActionSpec {
  action: XiaoXiWardrobeAction
  label: string
  durationMs: number
  minHoldMs: number
  bridgeFrame: XiaoXiWardrobeAction | null
  bubbleHint: string
  shadowMotion: XiaoXiShadowMotion
  shadowScale: number
  shadowOpacity: number
  altitude: number
}

const ACTION_SPECS: readonly ActionSpec[] = [
  { action: 'idle', label: '待机陪伴', durationMs: 1800, minHoldMs: 600, bridgeFrame: null, bubbleHint: '小析在桌面陪你，随时可以戳一戳。', shadowMotion: 'still', shadowScale: 1, shadowOpacity: 0.92, altitude: 0 },
  { action: 'walk_a', label: '散步（迈步 A）', durationMs: 170, minHoldMs: 100, bridgeFrame: null, bubbleHint: '散步中，左看看右看看～', shadowMotion: 'walk', shadowScale: 0.94, shadowOpacity: 0.84, altitude: 0 },
  { action: 'walk_b', label: '散步（迈步 B）', durationMs: 170, minHoldMs: 100, bridgeFrame: null, bubbleHint: '巡逻中，发现校园里的小角落。', shadowMotion: 'walk', shadowScale: 1.04, shadowOpacity: 0.88, altitude: 0 },
  { action: 'walk_c', label: '散步（迈步 C）', durationMs: 170, minHoldMs: 100, bridgeFrame: null, bubbleHint: '慢慢走，也算给身体充充电。', shadowMotion: 'walk', shadowScale: 0.96, shadowOpacity: 0.85, altitude: 0 },
  { action: 'run', label: '慢跑巡逻', durationMs: 140, minHoldMs: 90, bridgeFrame: null, bubbleHint: '冲刺巡逻中，跟紧我！', shadowMotion: 'run', shadowScale: 1.1, shadowOpacity: 0.78, altitude: 0.22 },
  { action: 'happy', label: '开心欢呼', durationMs: 1000, minHoldMs: 650, bridgeFrame: null, bubbleHint: '太棒啦，小析为你欢呼！', shadowMotion: 'happy', shadowScale: 0.93, shadowOpacity: 0.95, altitude: 0.1 },
  { action: 'angry', label: '鼓脸冒气', durationMs: 900, minHoldMs: 550, bridgeFrame: 'doubt', bubbleHint: '哼，再拖延小析要冒气啦！', shadowMotion: 'still', shadowScale: 0.97, shadowOpacity: 0.92, altitude: 0 },
  { action: 'sad', label: '委屈难过', durationMs: 1000, minHoldMs: 650, bridgeFrame: 'doubt', bubbleHint: '呜呜，小析有点委屈…', shadowMotion: 'rest', shadowScale: 1.02, shadowOpacity: 0.8, altitude: 0 },
  { action: 'surprised', label: '震惊跳起', durationMs: 850, minHoldMs: 450, bridgeFrame: 'doubt', bubbleHint: '诶？！等一下！', shadowMotion: 'air', shadowScale: 0.7, shadowOpacity: 0.45, altitude: 0.62 },
  { action: 'doubt', label: '疑惑思考', durationMs: 1100, minHoldMs: 650, bridgeFrame: null, bubbleHint: '小析想一想…', shadowMotion: 'still', shadowScale: 0.98, shadowOpacity: 0.92, altitude: 0 },
  { action: 'greet', label: '打招呼', durationMs: 950, minHoldMs: 600, bridgeFrame: null, bubbleHint: '嗨，我是小析，有什么想聊的？', shadowMotion: 'happy', shadowScale: 0.95, shadowOpacity: 0.94, altitude: 0 },
  { action: 'analyze', label: '分析记录', durationMs: 1000, minHoldMs: 550, bridgeFrame: null, bubbleHint: '正在整理要点，马上就好…', shadowMotion: 'still', shadowScale: 0.98, shadowOpacity: 0.92, altitude: 0 },
  { action: 'point_tip', label: '指出建议', durationMs: 1100, minHoldMs: 600, bridgeFrame: null, bubbleHint: '给你划个重点～', shadowMotion: 'still', shadowScale: 0.96, shadowOpacity: 0.92, altitude: 0 },
  { action: 'hydrate', label: '补水放松', durationMs: 1200, minHoldMs: 700, bridgeFrame: null, bubbleHint: '喝口水，活动一下肩颈～', shadowMotion: 'still', shadowScale: 0.98, shadowOpacity: 0.9, altitude: 0 },
  { action: 'exhausted', label: '疲惫喘气', durationMs: 1300, minHoldMs: 750, bridgeFrame: null, bubbleHint: '有点累啦，记得放慢节奏休息一下～', shadowMotion: 'rest', shadowScale: 1.02, shadowOpacity: 0.78, altitude: 0 },
  { action: 'fall_or_sleep', label: '趴下休息 / 下落', durationMs: 1100, minHoldMs: 500, bridgeFrame: 'exhausted', bubbleHint: '先歇一会儿，落地也要稳稳的～', shadowMotion: 'air', shadowScale: 0.68, shadowOpacity: 0.46, altitude: 0.74 },
]

const ACTION_META: Record<XiaoXiWardrobeAction, ActionSpec> = Object.fromEntries(
  ACTION_SPECS.map((spec) => [spec.action, spec]),
) as Record<XiaoXiWardrobeAction, ActionSpec>

export const XIAO_XI_WARDROBE_ACTION_META: Record<XiaoXiWardrobeAction, ActionSpec> =
  Object.fromEntries(ACTION_SPECS.map((spec) => [spec.action, spec])) as Record<XiaoXiWardrobeAction, ActionSpec>

function padCol(col: number): string {
  return `f${String(col).padStart(2, '0')}`
}

function urlFor(outfit: XiaoXiWardrobeOutfit, col: number, format: XiaoXiWardrobeFormat): string {
  const key = `${outfit}/${padCol(col)}`
  const table = format === 'webp' ? XIAO_XI_WARDROBE_WEBP_MODULES : XIAO_XI_WARDROBE_PNG_MODULES
  const url = table[key] ?? `/src/assets/mascot/xiaoxi/wardrobe/${key}.${format}`
  return `${url}${url.includes('?') ? '&' : '?'}v=${XIAO_XI_WARDROBE_ASSET_VERSION}`
}

export function xiaoXiWardrobeOutfitMeta(outfit?: string | null): XiaoXiWardrobeOutfitMeta {
  return XIAO_XI_WARDROBE_OUTFIT_META[normalizeXiaoXiWardrobeOutfit(outfit)]
}

export function xiaoXiWardrobeOutfitAtlas(outfit?: string | null): XiaoXiWardrobeOutfitAtlasMeta {
  return XIAO_XI_WARDROBE_OUTFIT_ATLASES[normalizeXiaoXiWardrobeOutfit(outfit)]
}

/** Canvas 图集加载顺序：webp 优先，失败回退 png。 */
export function xiaoXiWardrobeOutfitAtlasCandidates(outfit?: string | null): readonly [string, string] {
  const atlas = xiaoXiWardrobeOutfitAtlas(outfit)
  return [atlas.webp, atlas.png]
}

/** 8 帧招手逐帧 320 图 URL（与当前穿搭配色一致，pack 目录沿用 v6 命名）。 */
export function xiaoXiWardrobeWaveFrame(
  outfit: string | null | undefined,
  index: number,
  format: XiaoXiWardrobeFormat = 'webp',
): string {
  const pack = XIAO_XI_WAVE_PACK_OUTFIT[normalizeXiaoXiWardrobeOutfit(outfit)]
  const safe = ((Math.trunc(Number.isFinite(index) ? index : 0) % XIAO_XI_WAVE_FRAME_COUNT)
    + XIAO_XI_WAVE_FRAME_COUNT) % XIAO_XI_WAVE_FRAME_COUNT
  return `${xiaoXiWardrobePublicAsset(`/pet/wave/${pack}/f${String(safe).padStart(2, '0')}.${format}`, false)}?v=${XIAO_XI_WAVE_ASSET_VERSION}`
}

/** DOM 降级招手帧加载顺序：webp 优先，失败回退 png。 */
export function xiaoXiWardrobeWaveFrameCandidates(
  outfit: string | null | undefined,
  index: number,
): readonly [string, string] {
  return [xiaoXiWardrobeWaveFrame(outfit, index, 'webp'), xiaoXiWardrobeWaveFrame(outfit, index, 'png')]
}

/** Canvas 8×1 招手条图（1600×200，8 格 200×200）；webp 优先，失败回退 png。 */
export function xiaoXiWardrobeWaveStripCandidates(outfit?: string | null): readonly [string, string] {
  const pack = XIAO_XI_WAVE_PACK_OUTFIT[normalizeXiaoXiWardrobeOutfit(outfit)]
  return [
    `${xiaoXiWardrobePublicAsset(`/pet/wave/${pack}/wave-strip.webp`, false)}?v=${XIAO_XI_WAVE_ASSET_VERSION}`,
    `${xiaoXiWardrobePublicAsset(`/pet/wave/${pack}/wave-strip.png`, false)}?v=${XIAO_XI_WAVE_ASSET_VERSION}`,
  ]
}

/** 按需预热当前穿搭的 8 帧招手 webp（仅 DOM 降级层使用，避免首屏为 4 套穿搭全量预加载）。 */
export function warmXiaoXiWardrobeWave(outfit: string | null | undefined): void {
  if (typeof Image === 'undefined') return
  for (let i = 0; i < XIAO_XI_WAVE_FRAME_COUNT; i += 1) {
    const img = new Image()
    img.decoding = 'async'
    img.src = xiaoXiWardrobeWaveFrame(outfit, i, 'webp')
  }
}

export function xiaoXiWardrobeFrame(
  outfit: string | null | undefined,
  action: string | null | undefined,
): XiaoXiWardrobeFrameMeta {
  const normalizedOutfit = normalizeXiaoXiWardrobeOutfit(outfit)
  const normalizedAction = normalizeXiaoXiWardrobeAction(action)
  if (normalizedAction === 'sleep') {
    const spec = ACTION_META.fall_or_sleep
    const rest = XIAO_XI_WARDROBE_OUTFIT_META.rest
    const col = 15
    return {
      outfit: rest.id,
      action: 'sleep',
      sourceAction: 'fall_or_sleep',
      index: 3 * 16 + col,
      row: 3,
      col,
      file: `wardrobe/rest/${padCol(col)}.webp`,
      pngFile: `wardrobe/rest/${padCol(col)}.png`,
      webp: urlFor('rest', col, 'webp'),
      png: urlFor('rest', col, 'png'),
      label: '小析盖被睡觉',
      durationMs: 1600,
      minHoldMs: 900,
      bridgeFrame: null,
      bubbleHint: '小析先眯一会儿，你也早点休息～',
      shadowMotion: 'sleep',
      shadowScale: 1.08,
      shadowOpacity: 0.7,
      altitude: 0,
    }
  }
  const col = (XIAO_XI_WARDROBE_ACTIONS as readonly string[]).indexOf(normalizedAction)
  const safeCol = col < 0 ? 0 : col
  const spec = ACTION_META[XIAO_XI_WARDROBE_ACTIONS[safeCol]]
  const row = XIAO_XI_WARDROBE_OUTFITS.indexOf(normalizedOutfit)
  return {
    outfit: normalizedOutfit,
    action: spec.action,
    sourceAction: spec.action,
    index: row * 16 + safeCol,
    row,
    col: safeCol,
    file: `wardrobe/${normalizedOutfit}/${padCol(safeCol)}.webp`,
    pngFile: `wardrobe/${normalizedOutfit}/${padCol(safeCol)}.png`,
    webp: urlFor(normalizedOutfit, safeCol, 'webp'),
    png: urlFor(normalizedOutfit, safeCol, 'png'),
    label: spec.label,
    durationMs: spec.durationMs,
    minHoldMs: spec.minHoldMs,
    bridgeFrame: spec.bridgeFrame,
    bubbleHint: spec.bubbleHint,
    shadowMotion: spec.shadowMotion,
    shadowScale: spec.shadowScale,
    shadowOpacity: spec.shadowOpacity,
    altitude: spec.altitude,
  }
}

/** 全部 64 帧（4 套穿搭 × 16 动作），按行优先排列。 */
export const XIAO_XI_WARDROBE_FRAMES: readonly XiaoXiWardrobeFrameMeta[] =
  XIAO_XI_WARDROBE_OUTFITS.flatMap((outfit) =>
    XIAO_XI_WARDROBE_ACTIONS.map((action) => xiaoXiWardrobeFrame(outfit, action)),
  )

/** 穿搭 → 动作 → 帧元数据，便于预加载与测试逐帧核对。 */
export const XIAO_XI_WARDROBE_FRAME_MAP: Record<
  XiaoXiWardrobeOutfit,
  Record<XiaoXiWardrobeLookupAction, XiaoXiWardrobeFrameMeta>
> = Object.fromEntries(
  XIAO_XI_WARDROBE_OUTFITS.map((outfit) => [
    outfit,
    {
      ...(Object.fromEntries(
        XIAO_XI_WARDROBE_ACTIONS.map((action) => [action, xiaoXiWardrobeFrame(outfit, action)]),
      ) as Record<XiaoXiWardrobeAction, XiaoXiWardrobeFrameMeta>),
      sleep: xiaoXiWardrobeFrame('rest', 'fall_or_sleep'),
    },
  ]),
) as Record<XiaoXiWardrobeOutfit, Record<XiaoXiWardrobeLookupAction, XiaoXiWardrobeFrameMeta>>

export function isXiaoXiWardrobeOutfit(value: unknown): value is XiaoXiWardrobeOutfit {
  return typeof value === 'string' && (XIAO_XI_WARDROBE_OUTFITS as readonly string[]).includes(value)
}

/** 接受项目规范 id（sport/casual/study/rest）、v6 素材包/旧 legacy id（training/review/rest/default-sport），空值回退 sport。 */
export function normalizeXiaoXiWardrobeOutfit(
  value: unknown,
  fallback: XiaoXiWardrobeOutfit = XIAO_XI_WARDROBE_DEFAULT_OUTFIT,
): XiaoXiWardrobeOutfit {
  if (typeof value === 'string' && XIAO_XI_WARDROBE_LEGACY_OUTFIT_MAP[value]) {
    return XIAO_XI_WARDROBE_LEGACY_OUTFIT_MAP[value]
  }
  return fallback
}

/** 旧 12 帧 / 64 帧语义键与 v6 素材包 32 帧动作名 → 新 16 动作 / sleep 别名。 */
export const XIAO_XI_WARDROBE_ACTION_ALIASES: Record<string, XiaoXiWardrobeLookupAction> = {
  idle: 'idle',
  walk1: 'walk_a',
  walk2: 'walk_b',
  walk_1: 'walk_a',
  walk_2: 'walk_b',
  walk_3: 'walk_c',
  walk_4: 'walk_b',
  walk_a: 'walk_a',
  walk_b: 'walk_b',
  walk_c: 'walk_c',
  run: 'run',
  run_1: 'run',
  run_2: 'run',
  run_3: 'run',
  cheer_open: 'happy',
  wave_happy: 'happy',
  pom_cheer: 'happy',
  heart_hands: 'happy',
  ok_sparkle: 'happy',
  happy_wave: 'happy',
  jump_cheer: 'happy',
  star_eyes: 'happy',
  idea_bulb: 'happy',
  shy_poke: 'happy',
  blush_cover: 'happy',
  smug_wink: 'happy',
  high_five: 'happy',
  thumb_tip: 'happy',
  stretch_up: 'happy',
  medal_show: 'happy',
  happy: 'happy',
  pout_tap: 'doubt',
  think_q: 'doubt',
  ask_doubt: 'doubt',
  listen_tilt: 'doubt',
  chin_rub: 'doubt',
  side_eye: 'doubt',
  shrug_ask: 'doubt',
  doubt: 'doubt',
  angry_steam: 'angry',
  angry_pout: 'angry',
  angry: 'angry',
  cry_kneel: 'sad',
  cry_sad: 'sad',
  sad: 'sad',
  shock_jump: 'surprised',
  bonk_wall: 'surprised',
  shock_scare: 'surprised',
  surprised: 'surprised',
  stand_calm: 'idle',
  shine_idle: 'idle',
  greet_talk: 'greet',
  chat_greet: 'greet',
  bye_wave: 'greet',
  peek_edge: 'greet',
  greet: 'greet',
  nod_listen: 'analyze',
  memo_chat: 'analyze',
  type_console: 'analyze',
  holo_card: 'analyze',
  lens_scan: 'analyze',
  note_taking: 'analyze',
  check_watch: 'analyze',
  read_sit: 'analyze',
  analyze: 'analyze',
  chart_pitch: 'point_tip',
  whistle_cue: 'point_tip',
  guide_pose: 'point_tip',
  warn_sign: 'point_tip',
  report_board: 'point_tip',
  point_tip: 'point_tip',
  drink_bottle: 'hydrate',
  snack_apple: 'hydrate',
  hydrate: 'hydrate',
  pant_bend: 'exhausted',
  exhausted_pant: 'exhausted',
  drain_lean: 'exhausted',
  dizzy_spin: 'exhausted',
  yawn_stretch: 'exhausted',
  freeze_coat: 'exhausted',
  exhausted: 'exhausted',
  sit_cross: 'fall_or_sleep',
  sit_swing: 'fall_or_sleep',
  ko_flat: 'fall_or_sleep',
  fall_air: 'fall_or_sleep',
  tumble: 'fall_or_sleep',
  zen_float: 'fall_or_sleep',
  nod_doze: 'fall_or_sleep',
  fall_or_sleep: 'fall_or_sleep',
  sleep: 'sleep',
  sleep_pillow: 'sleep',
  sleep_blanket: 'sleep',
  sleep_1: 'sleep',
  sleep_2: 'sleep',
  blanket_spread: 'sleep',
  blanket_take: 'sleep',
  blanket_wrap: 'sleep',
  pillow_hug: 'sleep',
}

export function normalizeXiaoXiWardrobeAction(
  value: unknown,
  fallback: XiaoXiWardrobeLookupAction = 'idle',
): XiaoXiWardrobeLookupAction {
  if (typeof value === 'string') {
    if ((XIAO_XI_WARDROBE_ACTIONS as readonly string[]).includes(value)) {
      return value as XiaoXiWardrobeAction
    }
    const alias = XIAO_XI_WARDROBE_ACTION_ALIASES[value]
    if (alias) return alias
  }
  return fallback
}

/** 循环帧组：散步 3 步循环；慢跑单帧配一个过渡步避免僵硬；睡眠用休息装 f15。 */
export const XIAO_XI_WARDROBE_LOOPS = {
  walk: ['walk_a', 'walk_b', 'walk_c', 'walk_b'],
  run: ['run', 'walk_b'],
  sleep: ['sleep'],
  stream: ['analyze'],
  leisure: ['hydrate'],
  focus: ['analyze', 'doubt'],
  cheer: ['happy', 'greet'],
  study: ['analyze', 'doubt', 'point_tip'],
} as const satisfies Record<string, readonly XiaoXiWardrobeLookupAction[]>

export type XiaoXiWardrobeLoopName = keyof typeof XIAO_XI_WARDROBE_LOOPS

/** 桥接帧：落地/趴下 → 疲惫 → 疑惑缓冲；受惊/生气/难过 → 疑惑。 */
export const XIAO_XI_WARDROBE_BRIDGES: Partial<Record<XiaoXiWardrobeAction, readonly XiaoXiWardrobeAction[]>> = {
  fall_or_sleep: ['exhausted', 'doubt'],
  exhausted: ['doubt'],
  surprised: ['doubt'],
  angry: ['doubt'],
  sad: ['doubt'],
}

export function xiaoXiWardrobeBridgeChain(action: string | null | undefined): XiaoXiWardrobeAction[] {
  const normalized = normalizeXiaoXiWardrobeAction(action)
  if (normalized === 'sleep') return []
  return [normalized, ...(XIAO_XI_WARDROBE_BRIDGES[normalized] ?? [])]
}

export type XiaoXiWardrobeSuggestionContext =
  | 'idle'
  | 'night'
  | 'sleep'
  | 'checkin'
  | 'patrol'
  | 'sport'
  | 'ai-qa'
  | 'analysis'
  | 'study'
  | 'chat'
  | 'leisure'

const SUGGESTION_MAP: Record<XiaoXiWardrobeSuggestionContext, XiaoXiWardrobeOutfit> = {
  idle: 'rest',
  night: 'rest',
  sleep: 'rest',
  checkin: 'sport',
  patrol: 'sport',
  sport: 'sport',
  'ai-qa': 'study',
  analysis: 'study',
  study: 'study',
  chat: 'sport',
  leisure: 'sport',
}

/** 上下文自动建议：AI 问答/分析 → 复习装；打卡/散步/闲聊 → 运动装；休息/夜间 → 休息装。 */
export function suggestXiaoXiWardrobeOutfit(
  context: XiaoXiWardrobeSuggestionContext | string,
  _current?: XiaoXiWardrobeOutfit,
): XiaoXiWardrobeOutfit {
  return SUGGESTION_MAP[context as XiaoXiWardrobeSuggestionContext] ?? 'sport'
}

function safeStorage(storage?: Storage): Storage | null {
  if (storage) return storage
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

/** 读取穿搭偏好：优先新 key，其次兼容旧 `xiaoxi.pet.outfit.v1`，损坏/空值回退 sport。 */
export function loadXiaoXiWardrobeOutfit(storage?: Storage): XiaoXiWardrobeOutfit {
  try {
    const target = safeStorage(storage)
    if (!target) return XIAO_XI_WARDROBE_DEFAULT_OUTFIT
    const stored = target.getItem(XIAO_XI_WARDROBE_STORAGE_KEY)
    if (stored) return normalizeXiaoXiWardrobeOutfit(stored)
    const legacy = target.getItem('xiaoxi.pet.outfit.v1')
    if (legacy) return normalizeXiaoXiWardrobeOutfit(legacy)
    return XIAO_XI_WARDROBE_DEFAULT_OUTFIT
  } catch {
    return XIAO_XI_WARDROBE_DEFAULT_OUTFIT
  }
}

export function saveXiaoXiWardrobeOutfit(outfit: string, storage?: Storage): void {
  try {
    const target = safeStorage(storage)
    if (!target) return
    const normalized = normalizeXiaoXiWardrobeOutfit(outfit)
    target.setItem(XIAO_XI_WARDROBE_STORAGE_KEY, normalized)
    target.setItem('xiaoxi.pet.outfit.v1', XIAO_XI_WARDROBE_OUTFIT_META[normalized].legacyId)
  } catch {
    // localStorage 不可用时仅保持内存态
  }
}

/** 是否已手动选择过穿搭：手动选择后不再被上下文自动建议覆盖，直到用户重新选择。 */
export function loadXiaoXiWardrobeManual(storage?: Storage): boolean {
  try {
    const target = safeStorage(storage)
    return target?.getItem(XIAO_XI_WARDROBE_MANUAL_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function saveXiaoXiWardrobeManual(manual: boolean, storage?: Storage): void {
  try {
    const target = safeStorage(storage)
    if (!target) return
    if (manual) target.setItem(XIAO_XI_WARDROBE_MANUAL_STORAGE_KEY, '1')
    else target.removeItem(XIAO_XI_WARDROBE_MANUAL_STORAGE_KEY)
  } catch {
    // ignore
  }
}

export interface XiaoXiWardrobeSrcCandidate {
  outfit: XiaoXiWardrobeOutfit
  action: XiaoXiWardrobeLookupAction
  format: XiaoXiWardrobeFormat
  src: string
  key: string
}

/**
 * 加载失败回退链：
 *   1) 当前穿搭当前动作 webp → png
 *   2) 当前穿搭 idle webp → png
 *   3) sport/idle webp → png
 * 组件按 @error 逐个跳过，全部失败时显示「小析」文字徽章。
 */
export function xiaoXiWardrobeFrameCandidates(
  outfit: string | null | undefined,
  action: string | null | undefined,
): XiaoXiWardrobeSrcCandidate[] {
  const currentOutfit = normalizeXiaoXiWardrobeOutfit(outfit)
  const normalizedAction = normalizeXiaoXiWardrobeAction(action)
  const resolvedOutfit: XiaoXiWardrobeOutfit = normalizedAction === 'sleep' ? 'rest' : currentOutfit
  const list: XiaoXiWardrobeSrcCandidate[] = []
  const push = (o: XiaoXiWardrobeOutfit, a: XiaoXiWardrobeLookupAction, format: XiaoXiWardrobeFormat) => {
    const meta = xiaoXiWardrobeFrame(o, a)
    const src = format === 'webp' ? meta.webp : meta.png
    if (!src || list.some((item) => item.src === src)) return
    list.push({ outfit: o, action: a, format, src, key: `${o}/${a}/${format}` })
  }
  push(resolvedOutfit, normalizedAction, 'webp')
  push(resolvedOutfit, normalizedAction, 'png')
  push(currentOutfit, 'idle', 'webp')
  push(currentOutfit, 'idle', 'png')
  push('sport', 'idle', 'webp')
  push('sport', 'idle', 'png')
  return list
}

export interface XiaoXiPreloadHandle {
  images: HTMLImageElement[]
  dispose: () => void
}

interface WardrobePreloadEntry {
  images: HTMLImageElement[]
  refs: number
}

/** 同一穿搭的预加载在多组件 / 组合式函数之间共享，避免重复 new Image 占用首屏带宽。 */
const wardrobePreloadCache = new Map<XiaoXiWardrobeOutfit, WardrobePreloadEntry>()

/**
 * 预加载指定穿搭的 16 帧（webp 优先），同步返回句柄；同穿搭引用计数共享缓存。
 * 组件卸载时调用 `dispose()` 释放句柄，最后一个句柄释放后清理缓存与事件回调。
 */
export function preloadXiaoXiWardrobeOutfit(outfit: string | null | undefined): XiaoXiPreloadHandle {
  const normalized = normalizeXiaoXiWardrobeOutfit(outfit)
  if (typeof Image === 'undefined') {
    return { images: [], dispose: () => undefined }
  }
  let entry = wardrobePreloadCache.get(normalized)
  if (!entry) {
    const created: HTMLImageElement[] = []
    for (const action of XIAO_XI_WARDROBE_ACTIONS) {
      const frame = xiaoXiWardrobeFrame(normalized, action)
      const img = new Image()
      img.decoding = 'async'
      img.src = frame.webp
      created.push(img)
    }
    entry = { images: created, refs: 0 }
    wardrobePreloadCache.set(normalized, entry)
  }
  entry.refs += 1
  const boundEntry = entry
  const handleImages = [...boundEntry.images]
  let disposed = false
  return {
    images: handleImages,
    dispose: () => {
      if (disposed) return
      disposed = true
      boundEntry.refs -= 1
      if (boundEntry.refs <= 0) {
        for (const img of boundEntry.images) {
          img.onload = null
          img.onerror = null
        }
        boundEntry.images.length = 0
        if (wardrobePreloadCache.get(normalized) === boundEntry) {
          wardrobePreloadCache.delete(normalized)
        }
      }
      handleImages.length = 0
    },
  }
}

export interface XiaoXiWardrobeAtlasPreloadHandle {
  image: HTMLImageElement | null
  dispose: () => void
}

interface WardrobeAtlasPreloadEntry {
  image: HTMLImageElement | null
  refs: number
}

const wardrobeAtlasPreloadCache = new Map<XiaoXiWardrobeOutfit, WardrobeAtlasPreloadEntry>()

/**
 * 预加载指定穿搭的 Canvas 32 帧图集（webp 优先，失败自动回退 png）；
 * 与 16 帧预加载一样按引用计数共享，组件卸载时调用 dispose() 释放。
 */
export function preloadXiaoXiWardrobeOutfitAtlas(
  outfit: string | null | undefined,
): XiaoXiWardrobeAtlasPreloadHandle {
  const normalized = normalizeXiaoXiWardrobeOutfit(outfit)
  if (typeof Image === 'undefined') {
    return { image: null, dispose: () => undefined }
  }
  let entry = wardrobeAtlasPreloadCache.get(normalized)
  if (!entry) {
    const sources = xiaoXiWardrobeOutfitAtlasCandidates(normalized)
    const img = new Image()
    img.decoding = 'async'
    let usedFallback = false
    img.onerror = () => {
      if (usedFallback) {
        img.onerror = null
        return
      }
      usedFallback = true
      img.src = sources[1]
    }
    img.src = sources[0]
    entry = { image: img, refs: 0 }
    wardrobeAtlasPreloadCache.set(normalized, entry)
  }
  entry.refs += 1
  const boundEntry = entry
  const handleImage = boundEntry.image
  let disposed = false
  return {
    image: handleImage,
    dispose: () => {
      if (disposed) return
      disposed = true
      boundEntry.refs -= 1
      if (boundEntry.refs <= 0) {
        if (boundEntry.image) {
          boundEntry.image.onload = null
          boundEntry.image.onerror = null
        }
        boundEntry.image = null
        if (wardrobeAtlasPreloadCache.get(normalized) === boundEntry) {
          wardrobeAtlasPreloadCache.delete(normalized)
        }
      }
    },
  }
}

/** 按需懒解码指定穿搭（其余穿搭切换/进入对应上下文时再触发）。 */
export function warmXiaoXiWardrobeOutfit(outfit: string | null | undefined): void {
  const normalized = normalizeXiaoXiWardrobeOutfit(outfit)
  if (typeof Image === 'undefined') return
  for (const action of ['idle', 'greet', 'happy', 'analyze', 'walk_a'] as const) {
    const frame = xiaoXiWardrobeFrame(normalized, action)
    const img = new Image()
    img.decoding = 'async'
    img.src = frame.webp
  }
}

/** 兼容旧 64 帧配置类型别名，避免旧的引用类型编译失败。 */
export type XiaoXiPetFrame = XiaoXiWardrobeLookupAction