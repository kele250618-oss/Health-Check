import { http } from './http'
import type {
  AdminTeacherWorkload,
  AuditLogView,
  BatchSummary,
  ClassCandidatesResponse,
  ClassMembersResponse,
  ClassView,
  ExemptionView,
  Item,
  PageResponse,
  RuleSetDetail,
  RuleSetSummary,
  RuleValidationResponse,
  UserPasswordResetResponse,
  UserView,
} from './types'

export interface UserCreatePayload {
  login: string
  password: string
  displayName: string
  role: 'STUDENT' | 'TEACHER' | 'ADMIN'
  sex?: 'MALE' | 'FEMALE' | null
  grade?: 'UG1' | 'UG2' | 'UG3' | 'UG4' | null
}

export interface UserProfilePayload {
  sex: 'MALE' | 'FEMALE' | null
  grade: 'UG1' | 'UG2' | 'UG3' | 'UG4' | null
}

export interface ClassPayload {
  name: string
  academicYear: string
  major: string
  groupCode: string
}

export interface ItemPayload {
  code: string
  name: string
  unit: string
  category: string
  description: string
  valueType?: 'DECIMAL' | 'INTEGER' | 'DERIVED'
  decimalPlaces?: number
  direction?: 'HIGHER_BETTER' | 'LOWER_BETTER' | 'TARGET_RANGE' | 'NEUTRAL'
  sexScope?: 'ALL' | 'MALE' | 'FEMALE'
  stageScope?: string
  standardSource?: string
  displayOrder?: number
  enabled?: boolean
}

export interface RuleInputPayload {
  groupCode: string
  itemCode: string
  unit: string
  lower: number
  upper: number | null
  points: number
  weight: number
}

export interface RuleSetPayload {
  code: string
  name: string
  source: string
  scope: string
  roundingMode?: string
  isDemo: boolean
  formalConfig: string | null
  notes: string
  rules: RuleInputPayload[]
}

export interface UserListParams {
  role?: string
  keyword?: string
  page?: number
  size?: number
}

export async function listUsers(params: UserListParams = {}): Promise<PageResponse<UserView>> {
  const { data } = await http.get<PageResponse<UserView>>('/admin/users', { params })
  return data
}

export async function createUser(payload: UserCreatePayload): Promise<UserView> {
  const { data } = await http.post<UserView>('/admin/users', payload)
  return data
}

export async function setUserEnabled(id: number, enabled: boolean): Promise<UserView> {
  const { data } = await http.patch<UserView>(`/admin/users/${id}/enabled`, { enabled })
  return data
}

export async function updateUserProfile(id: number, payload: UserProfilePayload): Promise<UserView> {
  const { data } = await http.put<UserView>(`/admin/users/${id}/profile`, payload)
  return data
}

/** 管理员重置他人密码：仅成功响应返回一次性临时密码，目标账号首次登录须改密。 */
export async function resetUserPassword(id: number): Promise<UserPasswordResetResponse> {
  const { data } = await http.post<UserPasswordResetResponse>(`/admin/users/${id}/reset-password`)
  return data
}

export async function listAccessibleClasses(): Promise<ClassView[]> {
  const { data } = await http.get<ClassView[]>('/classes')
  return data
}

export async function getClassMembers(id: number): Promise<ClassMembersResponse> {
  const { data } = await http.get<ClassMembersResponse>(`/classes/${id}/members`)
  return data
}

export async function getClassCandidates(id: number): Promise<ClassCandidatesResponse> {
  const { data } = await http.get<ClassCandidatesResponse>(`/admin/classes/${id}/candidates`)
  return data
}

export async function createClass(payload: ClassPayload): Promise<ClassView> {
  const { data } = await http.post<ClassView>('/admin/classes', payload)
  return data
}

export async function updateClass(id: number, payload: ClassPayload): Promise<ClassView> {
  const { data } = await http.put<ClassView>(`/admin/classes/${id}`, payload)
  return data
}

export async function addClassStudent(classId: number, userId: number): Promise<ClassMembersResponse> {
  const { data } = await http.post<ClassMembersResponse>(`/admin/classes/${classId}/students`, { userId })
  return data
}

export async function removeClassStudent(classId: number, userId: number): Promise<ClassMembersResponse> {
  const { data } = await http.delete<ClassMembersResponse>(`/admin/classes/${classId}/students/${userId}`)
  return data
}

export async function addClassTeacher(classId: number, userId: number): Promise<ClassMembersResponse> {
  const { data } = await http.post<ClassMembersResponse>(`/admin/classes/${classId}/teachers`, { userId })
  return data
}

export async function removeClassTeacher(classId: number, userId: number): Promise<ClassMembersResponse> {
  const { data } = await http.delete<ClassMembersResponse>(`/admin/classes/${classId}/teachers/${userId}`)
  return data
}

export async function listItems(): Promise<Item[]> {
  const { data } = await http.get<Item[]>('/items')
  return data
}

export async function createItem(payload: ItemPayload): Promise<Item> {
  const { data } = await http.post<Item>('/admin/items', payload)
  return data
}

export async function updateItem(id: number, payload: ItemPayload): Promise<Item> {
  const { data } = await http.put<Item>(`/admin/items/${id}`, payload)
  return data
}

export async function listRuleSets(enabledOnly = false): Promise<RuleSetSummary[]> {
  const { data } = await http.get<RuleSetSummary[]>('/rule-sets', { params: enabledOnly ? { enabledOnly: true } : {} })
  return data
}

export async function getAdminRuleSet(id: number): Promise<RuleSetDetail> {
  const { data } = await http.get<RuleSetDetail>(`/admin/rule-sets/${id}`)
  return data
}

export async function createRuleSet(payload: RuleSetPayload): Promise<RuleSetDetail> {
  const { data } = await http.post<RuleSetDetail>('/admin/rule-sets', payload)
  return data
}

export async function updateRuleSet(id: number, payload: RuleSetPayload): Promise<RuleSetDetail> {
  const { data } = await http.put<RuleSetDetail>(`/admin/rule-sets/${id}`, payload)
  return data
}

export async function validateRuleSet(id: number): Promise<RuleValidationResponse> {
  const { data } = await http.post<RuleValidationResponse>(`/admin/rule-sets/${id}/validate`)
  return data
}

export async function publishRuleSet(id: number): Promise<RuleSetDetail> {
  const { data } = await http.post<RuleSetDetail>(`/admin/rule-sets/${id}/publish`)
  return data
}

export async function cloneRuleSet(id: number): Promise<RuleSetDetail> {
  const { data } = await http.post<RuleSetDetail>(`/admin/rule-sets/${id}/clone`)
  return data
}

export async function listAuditLogs(limit = 150): Promise<AuditLogView[]> {
  const { data } = await http.get<AuditLogView[]>('/admin/audit', { params: { limit } })
  return data
}

export async function listAllExemptions(status?: string): Promise<ExemptionView[]> {
  const { data } = await http.get<ExemptionView[]>('/admin/exemptions', { params: status ? { status } : {} })
  return data
}

/* ---------------- 批量导入（EXAM-07）：CSV 预检 + 导入 ---------------- */

export interface UserImportRowResult {
  line: number
  login: string | null
  displayName: string | null
  role: string | null
  sex: string | null
  grade: string | null
  valid: boolean
  errors: string[]
}

export interface UserImportPreviewResponse {
  rows: UserImportRowResult[]
  total: number
  validCount: number
  invalidCount: number
}

export interface UserImportResultResponse {
  created: number
  skipped: number
  rows: UserImportRowResult[]
}

export async function previewUserImport(content: string): Promise<UserImportPreviewResponse> {
  const { data } = await http.post<UserImportPreviewResponse>('/admin/users/import/preview', { content })
  return data
}

export async function importUsers(content: string): Promise<UserImportResultResponse> {
  const { data } = await http.post<UserImportResultResponse>('/admin/users/import', { content })
  return data
}

/* ---------------- 班级名单批量导入（EXAM-07 剩余）：两阶段 ---------------- */

export interface ClassMemberImportRow {
  line: number
  login: string | null
  displayName: string | null
  valid: boolean
  errors: string[]
}

export interface ClassMemberImportPreviewResponse {
  rows: ClassMemberImportRow[]
  total: number
  validCount: number
  invalidCount: number
}

export interface ClassMemberImportResultResponse {
  added: number
  skipped: number
  rows: ClassMemberImportRow[]
}

export async function previewClassMemberImport(
  classId: number,
  content: string,
): Promise<ClassMemberImportPreviewResponse> {
  const { data } = await http.post<ClassMemberImportPreviewResponse>(
    `/admin/classes/${classId}/students/import/preview`,
    { content },
  )
  return data
}

export async function importClassMembers(
  classId: number,
  content: string,
): Promise<ClassMemberImportResultResponse> {
  const { data } = await http.post<ClassMemberImportResultResponse>(
    `/admin/classes/${classId}/students/import`,
    { content },
  )
  return data
}

/* ---------------- 国标上报样例导出（EXAM-05 样例部分） ---------------- */

export interface NationalExport {
  fileName: string
  csv: string
  warnings: string[]
  rowCount: number
  ruleSetCode: string | null
  ruleSetVersion: number | null
  generatedAt: string
  scopeNote: string
}

export async function exportNationalCsv(batchId: number): Promise<NationalExport> {
  const { data } = await http.get<NationalExport>(`/admin/batches/${batchId}/national-export`)
  return data
}

/* ---------------- 管理端批次只读列表（AUD-10 过渡项，复用教师端 GET /batches 的 ADMIN 权限） ---------------- */

export async function listAllBatches(): Promise<BatchSummary[]> {
  const { data } = await http.get<BatchSummary[]>('/batches')
  return data
}

/* ---------------- FR-08 体测组织进度与教师工作量（只读聚合） ---------------- */

export async function getAdminTeacherWorkload(term?: string): Promise<AdminTeacherWorkload> {
  const { data } = await http.get<AdminTeacherWorkload>('/analytics/admin/teacher-workload', {
    params: term ? { term } : undefined,
  })
  return data
}
