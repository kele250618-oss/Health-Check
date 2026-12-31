import type { AssistantChatView } from '@/api/assistant'
import type { XiaoXiActionFlowId } from '@/config/xiaoxiActionFlow'

export const expressions = {
  neutral: { label: '平静', action: 'neutral_wave', mark: '' },
  happy: { label: '开心', action: 'happy', mark: '✦' },
  angry: { label: '认真提醒', action: 'angry_pout', mark: '！' },
  sad: { label: '关心', action: 'sad', mark: '…' },
  surprised: { label: '惊讶', action: 'neutral_wave', mark: '！？' },
} as const satisfies Record<string, { label: string; action: XiaoXiActionFlowId; mark: string }>

export type ChatEmotion = keyof typeof expressions
export type ChatExpression = { emotion: ChatEmotion; intensity: 1 | 2 | 3 }

export function chatExpression(response: AssistantChatView): ChatExpression {
  const { emotion, intensity } = response
  if (response.source !== 'MODEL' || response.safetyGuidance || !emotion ||
      !Object.prototype.hasOwnProperty.call(expressions, emotion) ||
      (intensity !== 1 && intensity !== 2 && intensity !== 3)) {
    return { emotion: 'neutral', intensity: 1 }
  }
  return { emotion, intensity }
}
