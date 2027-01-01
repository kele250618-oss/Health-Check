import type { XiaoXiFramePresetId } from '@/config/xiaoxiFrames64'

export const actionLabels = {
  idle: '安静陪伴', walk: '散步循环', wave: '招手', analyze: '专注分析',
  cheer: '元气应援', sport_relax: '运动休闲 · 补水放松中', sleep: '休息睡眠',
}
export type Action = keyof typeof actionLabels
const presets: Record<Exclude<XiaoXiFramePresetId, 'auto'>, Action> = {
  calm: 'idle', walking: 'walk', wave: 'wave', focus: 'analyze',
  cheer: 'cheer', sport_relax: 'sport_relax', rest: 'sleep',
}

export function resolveAction(preset: XiaoXiFramePresetId, mode: string | null, state: string,
  frame: string, patrol: string, greeting: boolean): Action {
  if (preset !== 'auto') return presets[preset]
  if (mode === 'rest' || state === 'sleep') return 'sleep'
  if (mode === 'leisure') return 'sport_relax'
  if (state === 'thinking') return 'analyze'
  if (/^(drink_bottle|pant_bend|stretch_up|lunge_prep|check_watch)$/.test(frame)) return 'sport_relax'
  if (/^(think_q|chin_rub|memo_chat|type_console|holo_card|lens_scan|chart_pitch|idea_bulb)$/.test(frame)) return 'analyze'
  if (greeting || /^(greet_talk|wave_happy|bye_wave|heart_hands|pout_tap)$/.test(frame)) return 'wave'
  if (state === 'happy' || state === 'react' || /^(pom_cheer|thumb_tip|high_five|medal_show|cheer_open|ok_sparkle)$/.test(frame)) return 'cheer'
  if (/^(sleep_pillow|sleep_blanket|nod_doze)$/.test(frame)) return 'sleep'
  return state === 'walk' && (patrol === 'walk' || patrol === 'turn') ? 'walk' : 'idle'
}

export function isOneShot(action: string): action is 'wave' | 'cheer' {
  return action === 'wave' || action === 'cheer'
}

/**
 * 8 帧招手 / 元气应援的逐帧时长（ms）。
 * 2027-01-01 放慢：招手由 120ms 调至 1000/6ms（6fps，单轮约 1.33s，另加 110ms 入场缓冲）；
 * 元气应援保持 180ms（5.56fps，单轮 1.44s），与行动流库 fps / 预设兜底计时一致。
 */
export const XIAO_XI_WAVE_FRAME_MS = 1000 / 6
export const XIAO_XI_CHEER_FRAME_MS = 180

export interface ActionFrameOptions {
  /**
   * 是否循环播放 8 帧雪碧图。
   * - 持续演示型帧预设传 true：8 帧无限循环，不回落跟随状态；
   * - 招手、元气应援、自动模式悬停/情绪微动作传 false：8 帧播完一次即回落。
   */
  loop?: boolean
}

/** null 表示单次动作末帧已展示完毕；散步由原有 WalkController 取帧。 */
export function actionFrame(action: Action, ms: number, options: ActionFrameOptions = {}): number | null {
  const loop = options.loop !== false
  if (isOneShot(action) && !loop) {
    const step = action === 'cheer' ? XIAO_XI_CHEER_FRAME_MS : XIAO_XI_WAVE_FRAME_MS
    // 帧边界容差：1000/6ms 等非整数帧长在 i*step 处可能落到 6.999999…，避免少计一帧。
    const index = Math.floor(ms / step + 1e-9)
    return index < 8 ? index : null
  }
  if (action === 'sleep') return ms < 900 ? Math.floor(ms / 180) : 5 + Math.floor((ms - 900) / 400) % 3
  if (action === 'wave') return Math.floor(ms / XIAO_XI_WAVE_FRAME_MS + 1e-9) % 8
  if (action === 'cheer') return Math.floor(ms / XIAO_XI_CHEER_FRAME_MS + 1e-9) % 8
  return Math.floor(ms / 145) % 8
}

export async function loadAction(action: Action) {
  const image = new Image()
  image.src = import.meta.env.BASE_URL + 'pet/actions/' + action + '.png'
  await image.decode()
  return image
}
