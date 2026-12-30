import { http } from '@/api/http'
import type {
  PetInteractionPayload,
  PetInteractionView,
  PetStatePayload,
  PetStateView,
  PetSyncTransport,
} from '@/pet/petStateSync'

/**
 * 桌宠持久化接口默认传输层（真实后端）。
 * 端点固定在 `/api/pet/*`（不是 /api/v1）；复用既有 http 实例的 Cookie 会话与 CSRF 拦截器，
 * 通过 baseURL:'' 覆盖默认 /api/v1 前缀。仅初始化 GET 一次；POST 全部 fire-and-forget（由 PetStateSync 兜底）。
 */
export function createPetStateTransport(client: Pick<typeof http, 'get' | 'post'> = http): PetSyncTransport {
  return {
    async getState(): Promise<PetStateView> {
      const res = await client.get<PetStateView>('/api/pet/state', { baseURL: '' })
      return res.data
    },
    async postState(body: PetStatePayload): Promise<PetStateView> {
      const res = await client.post<PetStateView>('/api/pet/state', body, { baseURL: '' })
      return res.data
    },
    async postInteraction(body: PetInteractionPayload): Promise<PetInteractionView> {
      const res = await client.post<PetInteractionView>('/api/pet/interactions', body, { baseURL: '' })
      return res.data
    },
  }
}

export const petStateTransport: PetSyncTransport = createPetStateTransport()
