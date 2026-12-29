import { http } from './http'
import type {
  BatchDetail,
  BatchSummary,
  CsvCommitResponse,
  CsvPreviewResponse,
  ExemptionView,
  ReportResponse,
  ReportTaskResponse,
  RosterRow,
  RuleSetDetail,
  ScoreAppealAcceptResult,
  ScoreAppealStaffView,
  ScoreAppealView,
  TestDetailResponse,
  TestListRow,
} from './types'
import type { BatchCreateRequestLike, ExemptionReviewPayload } from './teacherTypes'

export async function listBatches(): Promise<BatchSummary[]> {
  const { data } = await http.get<BatchSummary[]>('/batches')
  return data
}

export async function createBatch(classId: number, payload: BatchCreateRequestLike): Promise<BatchDetail> {
  const { data } = await http.post<BatchDetail>(`/classes/${classId}/batches`, payload)
  return data
}

export async function getBatch(id: number): Promise<BatchDetail> {
  const { data } = await http.get<BatchDetail>(`/batches/${id}`)
  return data
}

export async function updateBatchStatus(id: number, status: 'OPEN' | 'CLOSED'): Promise<BatchDetail> {
  const { data } = await http.patch<BatchDetail>(`/batches/${id}/status`, { status })
  return data
}

export async function getBatchRoster(id: number): Promise<RosterRow[]> {
  const { data } = await http.get<RosterRow[]>(`/batches/${id}/roster`)
  return data
}

/** 评分规则集明细（教师端只读）：用于展示当前批次各评分项目的实际权重。 */
export async function getRuleSet(id: number): Promise<RuleSetDetail> {
  const { data } = await http.get<RuleSetDetail>(`/rule-sets/${id}`)
  return data
}

export async function listBatchTests(id: number, params?: { status?: string; keyword?: string }): Promise<TestListRow[]> {
  const { data } = await http.get<TestListRow[]>(`/batches/${id}/tests`, { params: params || {} })
  return data
}

export async function createTest(
  batchId: number,
  studentId: number,
  attemptType: 'REGULAR' | 'MAKEUP' = 'REGULAR',
): Promise<TestDetailResponse> {
  const { data } = await http.post<TestDetailResponse>(`/batches/${batchId}/tests`, { studentId, attemptType })
  return data
}

export async function getTest(id: number): Promise<TestDetailResponse> {
  const { data } = await http.get<TestDetailResponse>(`/tests/${id}`)
  return data
}

export async function updateTestResults(
  id: number,
  results: { itemCode: string; value: number; unit: string }[],
): Promise<TestDetailResponse> {
  const { data } = await http.put<TestDetailResponse>(`/tests/${id}/results`, { results })
  return data
}

export async function scoreTest(id: number): Promise<TestDetailResponse> {
  const { data } = await http.post<TestDetailResponse>(`/tests/${id}/score`)
  return data
}

export async function createTestReport(id: number): Promise<ReportTaskResponse> {
  const { data } = await http.post<ReportTaskResponse>(`/tests/${id}/reports`)
  return data
}

export async function getReport(id: number): Promise<ReportResponse> {
  const { data } = await http.get<ReportResponse>(`/reports/${id}`)
  return data
}

export async function reviewTest(id: number, expectedVersion: number, comment?: string): Promise<TestDetailResponse> {
  const { data } = await http.post<TestDetailResponse>(`/tests/${id}/review`, { expectedVersion, comment })
  return data
}

export async function publishTest(id: number, expectedVersion: number): Promise<TestDetailResponse> {
  const { data } = await http.post<TestDetailResponse>(`/tests/${id}/publish`, { expectedVersion })
  return data
}

export async function createRevision(id: number, reason: string): Promise<TestDetailResponse> {
  const { data } = await http.post<TestDetailResponse>(`/tests/${id}/revisions`, { reason })
  return data
}

export async function deleteDraft(id: number): Promise<void> {
  await http.delete(`/tests/${id}`)
}

export async function previewCsv(batchId: number, file: File): Promise<CsvPreviewResponse> {
  const form = new FormData()
  form.append('file', file)
  const { data } = await http.post<CsvPreviewResponse>(`/batches/${batchId}/preview`, form)
  return data
}

export async function commitCsv(
  batchId: number,
  payload: { previewId: string; digest: string },
): Promise<CsvCommitResponse> {
  const { data } = await http.post<CsvCommitResponse>(`/batches/${batchId}/commit`, payload)
  return data
}

export async function downloadCsvTemplate(batchId: number): Promise<Blob> {
  const { data } = await http.get<Blob>(`/batches/${batchId}/csv-template`, { responseType: 'blob' })
  return data
}

export async function listBatchExemptions(batchId: number, status?: string): Promise<ExemptionView[]> {
  const { data } = await http.get<ExemptionView[]>(`/batches/${batchId}/exemptions`, {
    params: status ? { status } : {},
  })
  return data
}

export async function reviewExemption(id: number, payload: ExemptionReviewPayload): Promise<ExemptionView> {
  const { data } = await http.post<ExemptionView>(`/exemptions/${id}/review`, payload)
  return data
}

export async function applyForStudent(batchId: number, studentId: number, reason: string) {
  const { data } = await http.post<ExemptionView>(`/batches/${batchId}/exemptions`, { studentId, reason })
  return data
}

/** EXAM-03 教师/管理员：批次成绩申诉列表（可按状态、学生姓名/学号筛选）。 */
export async function listBatchScoreAppeals(
  batchId: number,
  params?: { status?: string; keyword?: string },
): Promise<ScoreAppealStaffView[]> {
  const query: Record<string, string> = {}
  if (params?.status) query.status = params.status
  if (params?.keyword?.trim()) query.keyword = params.keyword.trim()
  const { data } = await http.get<ScoreAppealStaffView[]>(`/batches/${batchId}/score-appeals`, { params: query })
  return data
}

export async function rejectScoreAppeal(id: number, note: string): Promise<ScoreAppealView> {
  const { data } = await http.post<ScoreAppealView>(`/score-appeals/${id}/reject`, { note })
  return data
}

export async function acceptScoreAppeal(id: number, note: string): Promise<ScoreAppealAcceptResult> {
  const { data } = await http.post<ScoreAppealAcceptResult>(`/score-appeals/${id}/accept`, { note })
  return data
}
