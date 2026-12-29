import MockAdapter from 'axios-mock-adapter'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { clearCsrfToken, http } from '@/api/http'
import { ASSISTANT_CHAT_DISCLAIMER, sendAssistantChat } from '@/api/assistant'

describe('小析对话问答 API 对接', () => {
  let mock: MockAdapter

  beforeEach(() => {
    clearCsrfToken()
    mock = new MockAdapter(http)
    mock.onGet('/auth/csrf').reply(200, { token: 'chat-csrf-token' })
  })

  afterEach(() => {
    mock.restore()
    clearCsrfToken()
  })

  it('POST /ext/assistant/chat 携带当前问题与多轮历史', async () => {
    mock.onPost('/ext/assistant/chat').reply(200, {
      reply: '可以先按今天的训练安排来做。',
      source: 'MODEL',
      aiGenerated: true,
      modelName: 'assistant-mock',
      fallbackReason: null,
      disclaimer: ASSISTANT_CHAT_DISCLAIMER,
      safetyGuidance: null,
      usedFacts: ['SCORE', 'TRAINING'],
      generatedAt: '2026-12-29T22:50:00',
    })
    const history = [
      { role: 'user' as const, content: '上周练得怎么样？' },
      { role: 'assistant' as const, content: '上周有 2 次打卡记录。' },
    ]

    const result = await sendAssistantChat({ message: '我今天练什么？', history })

    expect(mock.history.post).toHaveLength(1)
    expect(mock.history.post[0].url).toBe('/ext/assistant/chat')
    expect(mock.history.post[0].headers?.['X-XSRF-TOKEN']).toBe('chat-csrf-token')
    expect(JSON.parse(mock.history.post[0].data)).toEqual({
      message: '我今天练什么？',
      history,
    })
    expect(result.reply).toBe('可以先按今天的训练安排来做。')
    expect(result.disclaimer).toBe('AI生成 · 仅供参考，不构成医疗或心理诊断')
    expect(result.source).toBe('MODEL')
  })
})
