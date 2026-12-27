import { http } from './http'
import type {
  ComparisonResponse,
  ExemptionView,
  MyTestSummary,
  ScoreAppealView,
  ScorePublicityView,
  StudentBatchView,
  StudentTestDetailResponse,
  TrendResponse,
} from './types'

export async function listMyTests(): Promise<MyTestSummary[]> {
  const { data } = await http.get<MyTestSummary[]>('/me/tests')
  return data
}

export async function getMyTest(id: number): Promise<StudentTestDetailResponse> {
  const { data } = await http.get<StudentTestDetailResponse>(`/me/tests/${id}`)
  return data
}

export async function compareMyTests(baseTestId: number, otherTestId: number): Promise<ComparisonResponse> {
  const { data } = await http.get<ComparisonResponse>('/me/comparison', { params: { baseTestId, otherTestId } })
  return data
}

export async function fetchMyTrend(baseTestId: number): Promise<TrendResponse> {
  const { data } = await http.get<TrendResponse>('/me/trend', { params: { baseTestId } })
  return data
}

export async function listMyBatches(): Promise<StudentBatchView[]> {
  const { data } = await http.get<StudentBatchView[]>('/me/batches')
  return data
}

export async function listMyExemptions(): Promise<ExemptionView[]> {
  const { data } = await http.get<ExemptionView[]>('/me/exemptions')
  return data
}

export async function applyExemption(batchId: number, reason: string): Promise<ExemptionView> {
  const { data } = await http.post<ExemptionView>(`/batches/${batchId}/exemptions`, { reason })
  return data
}

/** EXAM-03 学生本人当前已发布成绩的公示/确认/申诉状态。 */
export async function listMyScorePublicity(): Promise<ScorePublicityView[]> {
  const { data } = await http.get<ScorePublicityView[]>('/me/score-publicity')
  return data
}

export async function confirmMyScore(testId: number): Promise<ScorePublicityView> {
  const { data } = await http.post<ScorePublicityView>(`/me/tests/${testId}/confirmation`)
  return data
}

export async function submitScoreAppeal(testId: number, reason: string): Promise<ScoreAppealView> {
  const { data } = await http.post<ScoreAppealView>(`/me/tests/${testId}/appeals`, { reason })
  return data
}

export async function withdrawScoreAppeal(appealId: number): Promise<ScoreAppealView> {
  const { data } = await http.post<ScoreAppealView>(`/me/score-appeals/${appealId}/withdraw`)
  return data
}
