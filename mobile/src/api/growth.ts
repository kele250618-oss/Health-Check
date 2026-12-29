import type {
  ConsentView,
  GrowthStatusView,
  LogHistoryItem,
  LogRequest,
  LogResponse,
  PlanView,
  SessionView,
} from '@/types/api'
import { request } from '@/utils/request'

/** 训练功能开关与授权状态（不要求已授权 TRAINING） */
export function getGrowthStatus(): Promise<GrowthStatusView> {
  return request<GrowthStatusView>({ path: '/student/growth/status' })
}

/** 分用途授权列表（GROWTH_ENABLED=false 时 403 GROWTH_DISABLED） */
export function getGrowthConsents(): Promise<ConsentView[]> {
  return request<ConsentView[]>({ path: '/student/growth/consents' })
}

/** 授予某用途授权；version 可空，默认 v1 */
export function grantConsent(purpose: string, version = 'v1'): Promise<ConsentView> {
  return request<ConsentView>({
    path: `/student/growth/consents/${encodeURIComponent(purpose)}/grant`,
    method: 'POST',
    data: { version },
  })
}

/** 撤回某用途授权；需要页面先二次确认 */
export function withdrawConsent(purpose: string): Promise<ConsentView> {
  return request<ConsentView>({
    path: `/student/growth/consents/${encodeURIComponent(purpose)}/withdraw`,
    method: 'POST',
  })
}

/**
 * 当前计划；无计划时后端返回 204，这里统一转换为 null。
 * 未授权 TRAINING → 403 CONSENT_REQUIRED；功能关闭 → 403 GROWTH_DISABLED。
 */
export async function getCurrentPlan(): Promise<PlanView | null> {
  const plan = await request<PlanView | null | undefined>({ path: '/student/growth/plans/current' })
  return plan ?? null
}

/**
 * 训练日历（本人课次）。
 * 不传范围时后端默认“本周起 20 天”；页面按周偏移显式传 from/to，范围最长 60 天。
 */
export function getPlanCalendar(from?: string, to?: string): Promise<SessionView[]> {
  let path = '/student/growth/plans/calendar'
  if (from && to) {
    path += `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
  }
  return request<SessionView[]>({ path })
}

/** 提交打卡（同一课次重复提交相同内容由后端幂等返回；修改已有记录需带 expectedVersion） */
export function submitSessionLog(sessionId: number | string, payload: LogRequest): Promise<LogResponse> {
  return request<LogResponse>({
    path: `/student/growth/sessions/${encodeURIComponent(String(sessionId))}/log`,
    method: 'POST',
    data: { ...payload },
  })
}

/** 本人打卡记录（只读，limit 默认 50） */
export function getLogHistory(limit = 50): Promise<LogHistoryItem[]> {
  return request<LogHistoryItem[]>({
    path: `/student/growth/logs?limit=${encodeURIComponent(String(limit))}`,
  })
}
