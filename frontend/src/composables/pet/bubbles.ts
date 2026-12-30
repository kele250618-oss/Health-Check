/**
 * 气泡与提示队列（say / 冷却 / 悬停·摸摸头·点击问候文案选择 / 气泡定位）。
 *
 * 职责边界：
 * - 拥有气泡显示状态与自动收起定时器、业务提示冷却表、hover/pat/click 文案轮换与冷却；
 * - 不直接操作页面状态：`edgeTab`、`menuOpen`、`hidden`、`viewport`、`visualPosition/visualSize`
 *   均由 useXiaoXiPet 通过 getter/ref 注入；
 * - 保持与拆分前逐字节一致的行为：同文案轮换顺序、同冷却时长、同 edge 态抑制规则、同定位算法。
 */
import { computed, ref, type ComputedRef, type Ref } from 'vue'
import {
  ASSISTANT_HOVER_BUBBLE_COOLDOWN_MS,
  ASSISTANT_PAT_COOLDOWN_MS,
  assistantClickGreetingText,
  assistantHoverBubbleText,
  assistantPatBubbleText,
} from '@/utils/assistantWardrobe'
import type { AssistantPosition, AssistantSize, AssistantViewport } from '@/utils/assistant'
import type { PetBubbleKind } from '@/composables/pet/types'

export interface PetBubblesContext {
  now: () => number
  /** 收回右侧边缘标签/隐藏态：只保留“展开小析”tooltip，不弹任何桌宠气泡。 */
  isEdge: () => boolean
  viewport: Ref<AssistantViewport> | ComputedRef<AssistantViewport>
  visualPosition: Ref<AssistantPosition> | ComputedRef<AssistantPosition>
  visualSize: Ref<AssistantSize> | ComputedRef<AssistantSize>
}

export interface PetBubblesApi {
  bubbleVisible: Ref<boolean>
  bubbleText: Ref<string>
  bubbleKind: Ref<PetBubbleKind>
  bubbleStyle: ComputedRef<Record<string, string>>
  say: (kind: PetBubbleKind, text: string, duration: number) => void
  sayWithCooldown: (
    key: string,
    kind: PetBubbleKind,
    text: string,
    durationMs: number,
    cooldownMs: number,
  ) => boolean
  dismissBubble: () => void
  clearBubbleTimer: () => void
  /** 悬停短句：冷却中或不允许显示时返回 null；否则置冷却并轮换下一条。 */
  nextHoverLine: (canShow: boolean) => string | null
  /** 重置悬停气泡冷却（归边/隐藏时调用，与拆分前 hoverCooldownUntil = 0 等价）。 */
  resetHoverCooldown: () => void
  /** 摸摸头：返回动作帧与文案，并按冷却决定是否应弹气泡（文案始终轮换，帧始终播放）。 */
  nextPatMessage: () => { shown: boolean; text: string; frame: 'wave_happy' | 'heart_hands' }
  /** 单击问候：3s 冷却内返回 null；否则置冷却并轮换下一条问候。 */
  nextClickGreeting: () => string | null
}

export function createPetBubbles(ctx: PetBubblesContext): PetBubblesApi {
  const bubbleVisible = ref(false)
  const bubbleText = ref('')
  const bubbleKind = ref<PetBubbleKind>('info')
  let bubbleTimer: number | undefined
  let hoverCooldownUntil = 0
  let patCooldownUntil = 0
  let hoverLineIndex = 0
  let patLineIndex = 0
  let clickGreetIndex = 0
  let clickGreetCooldownUntil = 0

  function clearBubbleTimer(): void {
    if (bubbleTimer !== undefined) {
      window.clearTimeout(bubbleTimer)
      bubbleTimer = undefined
    }
  }
  function dismissBubble(): void {
    clearBubbleTimer()
    bubbleVisible.value = false
  }
  function say(kind: PetBubbleKind, text: string, duration: number): void {
    // 收回右侧边缘标签时只保留“展开小析”tooltip，任何业务/悬停/提醒气泡都不能贴边冒出。
    if (ctx.isEdge()) return
    clearBubbleTimer()
    bubbleKind.value = kind
    bubbleText.value = text
    bubbleVisible.value = true
    bubbleTimer = window.setTimeout(() => {
      bubbleTimer = undefined
      bubbleVisible.value = false
    }, duration)
  }
  /** 业务/状态提示气泡统一定时自动收起，并按 key 做冷却，避免连续事件刷屏。 */
  const bubbleLastShownAt = new Map<string, number>()
  function sayWithCooldown(
    key: string,
    kind: PetBubbleKind,
    text: string,
    durationMs: number,
    cooldownMs: number,
  ): boolean {
    const current = ctx.now()
    const last = bubbleLastShownAt.get(key)
    if (last !== undefined && current - last < cooldownMs) return false
    bubbleLastShownAt.set(key, current)
    say(kind, text, durationMs)
    return true
  }
  function nextHoverLine(canShow: boolean): string | null {
    if (!canShow || ctx.now() < hoverCooldownUntil) return null
    hoverCooldownUntil = ctx.now() + ASSISTANT_HOVER_BUBBLE_COOLDOWN_MS
    const text = assistantHoverBubbleText(hoverLineIndex)
    hoverLineIndex += 1
    return text
  }
  function resetHoverCooldown(): void {
    hoverCooldownUntil = 0
  }
  function nextPatMessage(): { shown: boolean; text: string; frame: 'wave_happy' | 'heart_hands' } {
    const frame: 'wave_happy' | 'heart_hands' = patLineIndex % 2 === 0 ? 'wave_happy' : 'heart_hands'
    const text = assistantPatBubbleText(patLineIndex)
    patLineIndex += 1
    if (ctx.now() >= patCooldownUntil) {
      patCooldownUntil = ctx.now() + ASSISTANT_PAT_COOLDOWN_MS
      return { shown: true, text, frame }
    }
    return { shown: false, text, frame }
  }
  function nextClickGreeting(): string | null {
    if (ctx.now() < clickGreetCooldownUntil) return null
    clickGreetCooldownUntil = ctx.now() + 3000
    const text = assistantClickGreetingText(clickGreetIndex)
    clickGreetIndex += 1
    return text
  }

  const bubbleStyle = computed<Record<string, string>>((): Record<string, string> => {
    const width = Math.min(232, Math.max(150, ctx.viewport.value.width - 24))
    const visual = ctx.visualPosition.value
    const vSize = ctx.visualSize.value
    const centerY = visual.y + vSize.height / 2
    const top = Math.max(8, Math.min(ctx.viewport.value.height - 72, centerY - 26))
    const leftCandidate = visual.x - width - 10
    if (leftCandidate >= 8) return { left: `${leftCandidate}px`, top: `${top}px`, width: `${width}px` }
    const rightCandidate = visual.x + vSize.width + 10
    if (rightCandidate + width <= ctx.viewport.value.width - 8) {
      return { left: `${rightCandidate}px`, top: `${top}px`, width: `${width}px` }
    }
    const left = Math.min(
      Math.max(visual.x + vSize.width / 2 - width / 2, 8),
      Math.max(8, ctx.viewport.value.width - width - 8),
    )
    if (visual.y >= 110) {
      return { left: `${left}px`, bottom: `${ctx.viewport.value.height - visual.y + 10}px`, width: `${width}px` }
    }
    return { left: `${left}px`, top: `${Math.min(ctx.viewport.value.height - 72, visual.y + vSize.height + 10)}px`, width: `${width}px` }
  })

  return {
    bubbleVisible,
    bubbleText,
    bubbleKind,
    bubbleStyle,
    say,
    sayWithCooldown,
    dismissBubble,
    clearBubbleTimer,
    nextHoverLine,
    resetHoverCooldown,
    nextPatMessage,
    nextClickGreeting,
  }
}
