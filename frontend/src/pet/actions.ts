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

/** null 表示单次动作末帧已展示完毕；散步由原有 WalkController 取帧。 */
export function actionFrame(action: Action, ms: number): number | null {
  if (isOneShot(action)) {
    const index = Math.floor(ms / (action === 'cheer' ? 110 : 120))
    return index < 8 ? index : null
  }
  if (action === 'sleep') return ms < 900 ? Math.floor(ms / 180) : 5 + Math.floor((ms - 900) / 400) % 3
  return Math.floor(ms / 145) % 8
}

export async function loadAction(action: Action) {
  const image = new Image()
  image.src = import.meta.env.BASE_URL + 'pet/actions/' + action + '.png'
  await image.decode()
  return image
}
