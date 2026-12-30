export type Role = 'STUDENT' | 'TEACHER' | 'ADMIN' | 'GENERAL_USER' | 'ACADEMIC_AFFAIRS'

export interface PublicAuthConfig {
  registrationEnabled: boolean
  registrationRoles: Role[]
  emailAvailable: boolean
  smsAvailable: boolean
  devLogDelivery: boolean
  codeTtlMinutes: number
  resendCooldownSeconds: number
}

export interface RegisterPayload {
  login: string
  password: string
  confirmPassword: string
  displayName: string
  role: Exclude<Role, 'ADMIN'>
  email?: string
  phone?: string
  sex?: 'MALE' | 'FEMALE'
  grade?: 'UG1' | 'UG2' | 'UG3' | 'UG4'
}

export interface RegisterResponse {
  id: number
  login: string
  displayName: string
  role: Exclude<Role, 'ADMIN'>
  message: string
}

export type PasswordResetChannel = 'EMAIL' | 'SMS'

export interface PasswordResetRequestPayload {
  identifier: string
  channel: PasswordResetChannel
}

export interface PasswordResetConfirmPayload extends PasswordResetRequestPayload {
  code: string
  newPassword: string
  confirmPassword: string
}

export interface ActionMessageResponse {
  message: string
}

export interface FieldErrorItem {
  field: string
  message: string
}

export interface PageResponse<T> {
  items: T[]
  total: number
  page: number
  size: number
  totalPages: number
}

export interface CurrentUser {
  id: number
  login: string
  displayName: string
  role: Role
  /** 管理员重置密码后为 true，首次登录须先在个人中心修改密码。 */
  mustChangePassword?: boolean
}

/** 管理员重置他人密码的一次性响应：临时密码仅在本次响应返回，不写入浏览器存储。 */
export interface UserPasswordResetResponse {
  userId: number
  login: string
  displayName: string
  temporaryPassword: string
  mustChangePassword: boolean
}

export interface CsrfResponse {
  token: string
  headerName: string
  parameterName: string
}

export interface DemoAccount {
  login: string
  password: string
  displayName: string
  role: Role
  note: string
}

export interface DashboardResponse {
  role: Role
  metrics: Record<string, number>
}

export interface UserView {
  id: number
  login: string
  displayName: string
  role: Role
  sex: 'MALE' | 'FEMALE' | null
  grade: 'UG1' | 'UG2' | 'UG3' | 'UG4' | null
  enabled: boolean
  createdAt: string
}

export interface ClassView {
  id: number
  name: string
  academicYear: string
  major: string | null
  groupCode: string
  studentCount: number
  teacherCount: number
  createdAt: string
}

export interface MemberView {
  id: number
  classId: number
  userId: number
  roleInClass: 'STUDENT' | 'TEACHER'
  createdAt: string
  login: string
  displayName: string
  role: Role
  userEnabled: boolean
}

export interface ClassMembersResponse {
  classInfo: ClassView
  members: MemberView[]
}

export interface ClassCandidatesResponse {
  students: UserView[]
  teachers: UserView[]
}

export type ItemValueType = 'DECIMAL' | 'INTEGER' | 'DERIVED'
export type ItemDirection = 'HIGHER_BETTER' | 'LOWER_BETTER' | 'TARGET_RANGE' | 'NEUTRAL'
export type ItemSexScope = 'ALL' | 'MALE' | 'FEMALE'

export interface Item {
  id: number
  code: string
  name: string
  unit: string
  category: string
  description: string | null
  valueType: ItemValueType
  decimalPlaces: number
  direction: ItemDirection
  sexScope: ItemSexScope
  stageScope: string
  standardSource: string | null
  displayOrder: number
  enabled: boolean
  createdAt?: string
  updatedAt?: string
}

export interface RuleDto {
  id: number | null
  groupCode: string
  itemCode: string
  itemName: string
  unit: string
  lower: number
  upper: number | null
  points: number
  weight: number
}

export interface RuleSetSummary {
  id: number
  code: string
  name: string
  version: number
  source: string
  scope: string
  roundingMode: string
  status: 'DRAFT' | 'ENABLED'
  isDemo: boolean
  notes: string | null
  ruleCount: number
  itemCount: number
  groups: string[]
  createdByName: string | null
  publishedByName: string | null
  createdAt: string
  publishedAt: string | null
}

export interface RuleSetDetail {
  id: number
  code: string
  name: string
  version: number
  source: string
  scope: string
  roundingMode: string
  status: 'DRAFT' | 'ENABLED'
  isDemo: boolean
  formalConfig: unknown
  notes: string | null
  createdBy: number | null
  createdByName: string | null
  publishedByName: string | null
  createdAt: string
  publishedAt: string | null
  rules: RuleDto[]
  groups: string[]
}

export interface RuleValidationIssue {
  code: string
  groupCode: string | null
  itemCode: string | null
  message: string
}

export interface RuleSample {
  groupCode: string
  itemCode: string
  value: number
  expectedPoints: number
  passed: boolean
  note: string
}

export interface WeightSummary {
  groupCode: string
  itemCode: string
  weight: number
  derived: boolean
}

export interface RuleValidationResponse {
  valid: boolean
  issues: RuleValidationIssue[]
  samples: RuleSample[]
  weights: WeightSummary[]
  groups: string[]
  weightSums: { groupCode: string; totalWeight: number; valid: boolean }[]
}

export interface BatchStats {
  totalStudents: number
  exemptCount: number
  pendingExemptionCount: number
  expectedCount: number
  testedCount: number
  pendingMakeupCount: number
  draftCount: number
  scoredCount: number
  reviewedCount: number
  notStartedCount: number
  archivedCount: number
}

export interface BatchSummary {
  id: number
  classId: number
  className: string
  name: string
  term: string
  ruleSetId: number
  ruleSetCode: string
  ruleSetName: string
  ruleSetVersion: number
  isDemo: boolean
  mode: 'DEMO' | 'FORMAL'
  status: 'OPEN' | 'CLOSED'
  createdByName: string | null
  createdAt: string
  closedAt: string | null
  stats: BatchStats
}

export interface RequiredItem {
  decimalPlaces: number
  valueType: 'INTEGER' | 'DECIMAL' | 'DERIVED'
  code: string
  name: string
  unit: string
  category: string | null
  description: string | null
  allowNonPositive: boolean
  derived: boolean
}

export interface ExemptionView {
  id: number
  batchId: number
  batchName: string
  studentId: number
  studentLogin: string
  studentName: string
  reason: string
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
  appliedBy: number | null
  appliedByName: string | null
  reviewedBy: number | null
  reviewedByName: string | null
  reviewComment: string | null
  createdAt: string
  reviewedAt: string | null
  updatedAt: string
}

export interface BatchDetail {
  id: number
  classId: number
  className: string
  groupCode: string
  name: string
  term: string
  ruleSetId: number
  ruleSetCode: string
  ruleSetName: string
  ruleSetVersion: number
  isDemo: boolean
  roundingMode: string
  mode: 'DEMO' | 'FORMAL'
  status: 'OPEN' | 'CLOSED'
  createdByName: string | null
  createdAt: string
  closedAt: string | null
  formalConfig: unknown
  requiredItems: RequiredItem[]
  groupRequiredItems: Record<string, RequiredItem[]>
  derivedCodes: string[]
  stats: BatchStats
  exemptions: ExemptionView[]
}

export type TestStatus = 'DRAFT' | 'SCORED' | 'REVIEWED' | 'PUBLISHED' | 'ARCHIVED'
export type AttemptType = 'REGULAR' | 'MAKEUP'

export interface TestListRow {
  id: number
  batchId: number
  studentId: number
  studentLogin: string
  studentName: string
  revision: number
  status: TestStatus
  attemptType: AttemptType
  total: number | null
  grade: string | null
  isCurrent: boolean
  lockVersion: number
  baseTestId: number | null
  createdAt: string
  updatedAt: string
  scoredAt: string | null
  reviewedAt: string | null
  publishedAt: string | null
  archivedAt: string | null
  latestReportStatus: string | null
  resultCount: number
  bonusPoints: number
}

export interface RosterRow {
  studentId: number
  login: string
  displayName: string
  groupCode: string
  testId: number | null
  revision: number | null
  status: TestStatus | null
  attemptType: AttemptType | null
  total: number | null
  grade: string | null
  isCurrent: boolean | null
  lockVersion: number | null
  latestReportStatus: string | null
  exemptionStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | null
  exemptionReason: string | null
}

export interface DerivedComponentView {
  itemCode: string
  factor: number
}

export interface ScoreItemView {
  itemCode: string
  itemName: string
  value: number
  unit: string
  ruleId: number | null
  lower: number | null
  upper: number | null
  points: number | null
  weight: number | null
  contribution: number | null
  derived: boolean
  components: DerivedComponentView[]
  category?: string | null
  valueType?: ItemValueType | null
  decimalPlaces?: number | null
  direction?: ItemDirection | null
  allowNonPositive?: boolean | null
  sexScope?: ItemSexScope | null
  stageScope?: string | null
  standardSource?: string | null
  description?: string | null
}

export interface BreakdownView {
  rawTotal: number | null
  bonusPoints: number
  capApplied: number
  total: number | null
  grade: string | null
  roundingMode: string
  cap: number | null
  maxBonus: number | null
}

export interface ReportResolvedFact {
  code: string
  kind: 'CURRENT' | 'CHANGE'
  itemCode: string
  itemName: string
  points?: string
  delta?: string
  text: string
}

export interface ReportContent {
  focus: string | null
  strength: string | null
  facts: string[]
  tip: string | null
  summary: string
  source: 'MODEL' | 'TEMPLATE'
  promptVersion?: string
  generatedAt?: string
  resolved: {
    facts: ReportResolvedFact[]
    focusName: string
    strengthName: string
    tipTitle: string
    tipText: string
  }
}

export interface ReportResponse {
  id: number
  testId: number
  status: 'PENDING' | 'COMPLETED' | 'FALLBACK' | 'SUPERSEDED'
  modelName: string
  promptVersion: string
  fallbackReason: string | null
  errorDetail: string | null
  content: ReportContent | null
  reviewedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface ReportTaskResponse {
  reportId: number
  status: string
}

export interface TestRevisionSummary {
  id: number
  revision: number
  status: TestStatus
  attemptType: AttemptType
  total: number | null
  grade: string | null
  isCurrent: boolean
  baseTestId: number | null
  lockVersion: number
  createdAt: string
  scoredAt: string | null
  reviewedAt: string | null
  publishedAt: string | null
  archivedAt: string | null
}

export interface TestDetailResponse {
  id: number
  batchId: number
  batchName: string
  batchStatus: 'OPEN' | 'CLOSED'
  batchMode: 'DEMO' | 'FORMAL'
  classId: number
  className: string
  studentId: number
  studentLogin: string
  studentName: string
  revision: number
  groupCode: string
  ruleSetId: number
  ruleSetCode: string
  ruleSetName: string
  ruleSetVersion: number
  isDemo: boolean
  roundingMode: string
  status: TestStatus
  attemptType: AttemptType
  total: number | null
  bonusPoints: number
  grade: string | null
  isCurrent: boolean
  baseTestId: number | null
  lockVersion: number
  createdByName: string | null
  createdAt: string
  updatedAt: string
  scoredAt: string | null
  reviewedBy: number | null
  reviewedByName: string | null
  reviewedAt: string | null
  reviewComment: string | null
  publishedByName: string | null
  publishedAt: string | null
  archivedAt: string | null
  results: ScoreItemView[]
  missingItems: string[]
  breakdown: BreakdownView
  revisions: TestRevisionSummary[]
  report: ReportResponse | null
  exemptionStatus: string | null
  canEdit: boolean
}

export interface MyTestSummary {
  id: number
  batchId: number
  batchName: string
  term: string
  batchMode: 'DEMO' | 'FORMAL'
  ruleSetId: number
  ruleSetCode: string
  ruleSetName: string
  ruleSetVersion: number
  ruleSetDemo: boolean
  className: string
  revision: number
  attemptType: AttemptType
  total: number | null
  grade: string | null
  publishedAt: string
  createdAt: string
  reportStatus: string | null
}

/** EXAM-03 成绩申诉状态。 */
export type ScoreAppealStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN' | 'CORRECTED'

/** EXAM-03 学生/处理结果申诉视图。 */
export interface ScoreAppealView {
  id: number
  testId: number
  batchId: number
  studentId: number
  studentName: string | null
  studentLogin: string | null
  reason: string
  status: ScoreAppealStatus
  resolutionNote: string | null
  resolvedBy: number | null
  resolvedByName: string | null
  resolvedAt: string | null
  revisionTestId: number | null
  revisionTestRevision: number | null
  revisionTestStatus: string | null
  createdAt: string
}

/** 教师/管理员批次申诉列表（附成绩快照）。 */
export interface ScoreAppealStaffView extends ScoreAppealView {
  batchName: string
  total: number | null
  grade: string | null
  attemptType: AttemptType
  testRevision: number
}

/** 学生当前已发布成绩的公示、确认与申诉状态。 */
export interface ScorePublicityView {
  testId: number
  batchId: number
  batchName: string
  term: string
  revision: number
  attemptType: AttemptType
  total: number | null
  grade: string | null
  publishedAt: string
  publicityEndsAt: string | null
  inPublicityWindow: boolean
  confirmed: boolean
  confirmedAt: string | null
  appeal: ScoreAppealView | null
  canConfirm: boolean
  canAppeal: boolean
  canWithdraw: boolean
}

/** 受理申诉并创建更正修订的返回值。 */
export interface ScoreAppealAcceptResult {
  appeal: ScoreAppealView
  revisionTestId: number
}

export interface StudentTestDetailResponse {
  id: number
  batchId: number
  batchName: string
  term: string
  batchMode: 'DEMO' | 'FORMAL'
  classId: number
  className: string
  revision: number
  attemptType: AttemptType
  ruleSetId: number
  ruleSetCode: string
  ruleSetName: string
  ruleSetVersion: number
  isDemo: boolean
  roundingMode: string
  total: number | null
  bonusPoints: number
  grade: string | null
  publishedAt: string
  results: ScoreItemView[]
  breakdown: BreakdownView
  report: ReportResponse | null
  /** 当前规则版本的等级契约（RuleLevelInfo）；未配置等级时 levelsEnabled=false。 */
  levelInfo: RuleLevelInfo
}

export interface ComparisonItem {
  itemCode: string
  itemName: string
  unit: string
  baseValue: number | null
  otherValue: number | null
  basePoints: number | null
  otherPoints: number | null
  baseContribution: number | null
  otherContribution: number | null
  pointsDelta: number | null
}

export interface ComparisonResponse {
  comparable: boolean
  reason: string | null
  baseTestId: number
  otherTestId: number
  baseTotal: number | null
  otherTotal: number | null
  totalDelta: number | null
  items: ComparisonItem[]
  notes: string[]
}

export interface StudentBatchView {
  batchId: number
  batchName: string
  term: string
  status: 'OPEN' | 'CLOSED'
  mode: 'DEMO' | 'FORMAL'
  ruleSetId: number
  ruleSetName: string
  className: string
  hasPublished: boolean
  testId: number | null
  total: number | null
  exemptionStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | null
  exemptionReason: string | null
  exemptionReviewedAt: string | null
}

export interface TrendPoint {
  testId: number
  batchId: number
  batchName: string
  publishedAt: string
  total: number | null
  grade: string | null
  attemptType: AttemptType
}

export interface TrendResponse {
  baseTestId: number
  ruleSetCode: string
  ruleSetVersion: number
  comparableCount: number
  excludedCount: number
  points: TrendPoint[]
  excluded: { testId: number; batchName: string; reason: string }[]
  /** 趋势基准规则版本的等级契约；仅 levelsEnabled=true 时用于参考线。 */
  levelInfo?: RuleLevelInfo | null
}

/** 规则版本等级契约（RuleLevelInfo）：未配置 grades 时 levelsEnabled=false、gradeBands=[]。 */
export interface GradeBand {
  name: string
  minTotal: number
}

export interface RuleLevelInfo {
  levelsEnabled: boolean
  maxTotal: number
  gradeBands: GradeBand[]
  /** 来自规则版本 formal_config.policyNotes 的等级用途/补测/毕业等说明。 */
  policyNotes?: string[]
}

/** 比例（0~1 四位小数），同时携带原始分子/分母；无法计算时为 null。 */
export interface Rate {
  value: number | null
  numerator: number | null
  denominator: number | null
}

/** 分布计数（ratio 为 0~1 比例，无法计算时为 null）。 */
export interface AnalyticsCount {
  name: string
  count: number
  ratio: number | null
}

export interface AnalyticsScope {
  role: string
  classId: number | null
  className: string | null
  batchId: number
  batchName: string
  term: string | null
}

export interface AnalyticsRuleSetInfo {
  id: number
  code: string
  name: string
  version: number
  demo: boolean
  levelInfo: RuleLevelInfo
}

export interface AnalyticsSample {
  totalStudents: number
  exempt: number
  pendingExemption: number
  expected: number
  tested: number
  validPublished: number
  pendingMakeup: number
}

export interface AnalyticsMetrics {
  completionRate: Rate | null
  passRate: Rate | null
  goodRate: Rate | null
  excellentRate: Rate | null
  failRate: Rate | null
  averageTotal: number | null
  note: string | null
}

export interface AnalyticsDistributions {
  grades: AnalyticsCount[]
  scoreBands: AnalyticsCount[]
}

export interface AnalyticsItemStat {
  itemCode: string
  itemName: string
  unit: string
  /** 该分组规则配置了该项目的学生数（适用人数） */
  applicable: number
  /** 该项已有有效得分的学生数（比例分母） */
  n: number
  /** 适用但缺测的人数（缺测不计入分母，也不补 0） */
  missing: number
  averagePoints: number | null
  passRate: Rate | null
}

export interface AnalyticsDataQuality {
  students: number
  missingSex: number
  missingGrade: number
}

/** GET /api/v1/analytics/teacher/batches/{batchId} 的响应。 */
export interface AnalyticsResponse {
  scope: AnalyticsScope
  ruleSet: AnalyticsRuleSetInfo | null
  generatedAt: string
  sample: AnalyticsSample
  metrics: AnalyticsMetrics | null
  distributions: AnalyticsDistributions
  items: AnalyticsItemStat[]
  suppressed: boolean
  suppressionReason: string | null
  dataQuality: AnalyticsDataQuality
  notes: string[]
}

export interface CsvRowError {
  rowNumber: number
  field: string
  message: string
  relatedRowNumbers: number[]
  studentLogin: string | null
  itemCode: string | null
}

export interface CsvPreviewRow {
  rowNumber: number
  studentLogin: string
  studentName: string
  itemCode: string
  itemName: string
  value: number
  unit: string
}

export interface CsvPreviewResponse {
  previewId: string
  batchId: number
  filename: string
  digest: string
  status: 'READY' | 'INVALID'
  totalRows: number
  validRows: number
  errorCount: number
  errors: CsvRowError[]
  rows: CsvPreviewRow[]
  expiresAt: string
}

export interface CsvCommitResponse {
  previewId: string
  batchId: number
  createdTests: number
  updatedTests: number
  importedRows: number
  testIds: number[]
  replayed: boolean
}

// ---------------------------------------------------------------------------
// FR-06 管理员全局治理视角（新增展示层；教师批次响应见上方 AnalyticsResponse）
// ---------------------------------------------------------------------------

export type AnalyticsDimension = 'CLASS' | 'MAJOR' | 'YEAR' | 'GRADE'

export interface AdminAnalyticsGroupStat {
  groupId: number | null
  key: string
  label: string
  subLabel: string | null
  sample: AnalyticsSample
  passRate: Rate | null
  goodRate: Rate | null
  excellentRate: Rate | null
  averageTotal: number | null
  suppressed: boolean
}

export interface AdminRuleSetCoverage {
  id: number
  code: string
  name: string
  version: number
  enabled: boolean
  demo: boolean
  levelsEnabled: boolean
  batchCount: number
  classCount: number
  validPublished: number
}

export interface AdminModelQuality {
  reportsCompleted: number
  reportsFallback: number
  reportsPending: number
  reportsSuperseded: number
  aiCalls: number
  aiFallbacks: number
  aiConflicts: number
}

export interface AdminFilterOption {
  id: number
  label: string
}

export interface AdminAnalyticsResponse {
  generatedAt: string
  selectedRuleSetId: number | null
  selectedTerm: string | null
  selectedClassId: number | null
  dimension: AnalyticsDimension
  ruleSet: AnalyticsRuleSetInfo | null
  sample: AnalyticsSample
  metrics: AnalyticsMetrics | null
  distributions: AnalyticsDistributions
  items: AnalyticsItemStat[]
  groups: AdminAnalyticsGroupStat[]
  ruleSetCoverage: AdminRuleSetCoverage[]
  dataQuality: AnalyticsDataQuality
  modelQuality: AdminModelQuality
  classes: AdminFilterOption[]
  ruleSets: AdminFilterOption[]
  terms: string[]
  suppressed: boolean
  suppressionReason: string | null
  notes: string[]
}

export interface AuditLogView {
  id: number
  actorId: number | null
  actorLogin: string | null
  actorName: string | null
  action: string
  targetType: string
  targetId: number | null
  reason: string | null
  createdAt: string
}

// ---------------------------------------------------------------------------
// FR-08 管理员体测组织进度与教师工作量（只读聚合；Rate 复用上方统一定义）
// ---------------------------------------------------------------------------

export interface AdminTeacherWorkloadSummary {
  teacherCount: number
  batchCount: number
  classCount: number
  expectedCount: number
  testedCount: number
  exemptCount: number
  pendingExemptionCount: number
  pendingMakeupCount: number
  completionRate: Rate | null
}

export interface TeacherWorkloadRow {
  teacherId: number
  displayName: string
  login: string
  enabled: boolean
  authorizedClassCount: number
  authorizedClassNames: string[]
  batchCount: number
  batchClassCount: number
  expectedCount: number
  testedCount: number
  exemptCount: number
  pendingExemptionCount: number
  pendingMakeupCount: number
  completionRate: Rate | null
}

export interface AdminTeacherWorkload {
  selectedTerm: string | null
  availableTerms: string[]
  summary: AdminTeacherWorkloadSummary
  teachers: TeacherWorkloadRow[]
  notes: string[]
}
