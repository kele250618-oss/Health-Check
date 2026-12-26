import { http } from './http'
import type { AdminAnalyticsResponse, AnalyticsDimension, AnalyticsResponse } from './types'

export interface AdminAnalyticsQuery {
  ruleSetId?: number | null
  term?: string | null
  classId?: number | null
  dimension?: AnalyticsDimension
}

/**
 * 管理员全局治理视角：按规则版本、学期、班级与聚合维度返回分组聚合。
 * 只返回聚合结果（班级/专业/学年/年级），不返回学生个人明细。
 */
export async function getAdminAnalytics(query: AdminAnalyticsQuery = {}): Promise<AdminAnalyticsResponse> {
  const params: Record<string, string | number> = {}
  if (typeof query.ruleSetId === 'number') params.ruleSetId = query.ruleSetId
  if (query.term) params.term = query.term
  if (typeof query.classId === 'number') params.classId = query.classId
  if (query.dimension) params.dimension = query.dimension
  const { data } = await http.get<AdminAnalyticsResponse>('/analytics/admin/overview', { params })
  return data
}

/**
 * 教师/管理员班级（批次）分析。
 * 后端实际路径：GET /api/v1/analytics/teacher/batches/{batchId}（AnalyticsController）。
 * 对象级权限由后端校验：教师仅授权班级，管理员教学视角同样经过授权与小样本抑制。
 */
export async function getBatchAnalytics(batchId: number): Promise<AnalyticsResponse> {
  const { data } = await http.get<AnalyticsResponse>(`/analytics/teacher/batches/${batchId}`)
  return data
}
