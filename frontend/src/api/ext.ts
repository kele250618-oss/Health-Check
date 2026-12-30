import { http } from './http'

// ============ F1 / F6 / F8 分层报告与 AI 解读 ============
export interface ConflictItem {
  type: string
  itemCode: string | null
  claimed: string | null
  actual: string | null
  message: string
}

export interface AiLayerView {
  id: number
  status: 'SUCCESS' | 'CONFLICT' | 'FALLBACK_RULE' | 'FAILED' | string
  providerCode: string | null
  actualModelVersion: string | null
  promptVersion: string
  isFallbackSwitch: boolean
  aiGenerated: boolean
  contentDigest: string
  output: Record<string, any> | null
  conflicts: ConflictItem[]
  disclaimerText: string
  createdAt: string
}

export interface MeasuredItem {
  itemCode: string
  itemName: string
  value: number | string
  unit: string | null
  category?: string | null
  valueType?: string | null
  decimalPlaces?: number | null
  direction?: string | null
  allowNonPositive?: boolean | null
  sexScope?: string | null
  stageScope?: string | null
  standardSource?: string | null
  description?: string | null
}

export interface RuleResultItem {
  itemCode: string
  itemName: string
  points: number | null
  weight: number | null
  contribution: number | null
  rangeLower: number | null
  rangeUpper: number | null
}

export interface LayeredReportView {
  testId: number
  batchId: number
  total: number
  grade: string | null
  ruleSetId: number
  measured: MeasuredItem[]
  ruleResult: RuleResultItem[]
  ai: AiLayerView | null
  conflicts: ConflictItem[]
}

export interface QualityView {
  testId: number
  ai: AiLayerView | null
}

export interface ExplainRequest {
  testId?: number | null
  refresh?: boolean
}

export interface QualityRequest {
  testId?: number | null
  psychologicalSelfAssessment?: string
  exerciseCheckins?: number
  laborPracticeHours?: number
  laborPracticeSummary?: string
}

// ============ F2 训练指南与 FITT-VP 处方 ============
export type ScreeningLevel = 'LOW' | 'MEDIUM' | 'HIGH'

export interface ScreeningRequest {
  chestPainOrDizziness?: boolean
  cardioCerebrovascularDisease?: boolean
  uncontrolledHypertension?: boolean
  recentSurgeryOrFracture?: boolean
  pregnancyOrPostpartum?: boolean
  severeAsthmaOrBreathless?: boolean
  infectiousOrFever?: boolean
  otherHighRisk?: boolean
  discomfortDuringExercise?: boolean
  chronicDiseaseOrMedication?: boolean
  recentSedentaryOrFatigue?: boolean
  injuryHistory?: boolean
  isRegularlyActive?: boolean
  desiredIntensity?: 'LIGHT' | 'MODERATE' | 'VIGOROUS'
}

export interface FittVpDraft {
  focusItems: string[]
  frequency: { sessionsPerWeek: number; note: string }
  intensity: { rpeLow: number; rpeHigh: number; note: string }
  time: { minutesLow: number; minutesHigh: number; note: string }
  type: { aerobic: string[]; strength: string[]; flexibility: string[] }
  volume: { weeklyMinutesLow: number; weeklyMinutesHigh: number; note: string }
  progression: { note: string }
  safety: string[]
}

export interface PrescriptionView {
  id: number
  testId: number
  analysisOutputId: number | null
  weaknessTags: string | null
  screeningLevel: ScreeningLevel
  fittVpDraft: FittVpDraft | null
  referralAdvice: string | null
  state: 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'REFERRAL_ONLY' | string
  executable: boolean
  reviewerId: number | null
  reviewerName: string | null
  reviewComment: string | null
  reviewedAt: string | null
  lockVersion: number
  createdAt: string
  updatedAt: string
  statusNote: string | null
  disclaimer: string | null
}

export interface PrescriptionReviewRequest {
  action: 'APPROVE' | 'REJECT' | 'REVISE' | 'ESCALATE'
  comment?: string
  fittVpDraft?: FittVpDraft | null
}

/** 只读审批时间轴节点：谁（角色/姓名）→ 何时 → 动作 → 意见与状态变化。 */
export interface PrescriptionTimelineEvent {
  id: number | null
  action: 'GENERATE' | 'SUBMIT' | 'APPROVE' | 'REJECT' | 'REVISE' | 'ESCALATE' | 'REFERRAL' | string
  actionLabel: string
  actorId: number | null
  actorName: string | null
  actorRole: string | null
  actorRoleLabel: string
  time: string
  comment: string | null
  fromState: string | null
  toState: string | null
}

// ============ F3 营养参考搭配 ============
export interface NutritionRequest {
  testId?: number | null
  heightCm: number
  weightKg: number
  bodyFatPercent: number
  sex: 'MALE' | 'FEMALE'
  age: number
  trainingLoad: 'LOW' | 'MODERATE' | 'HIGH' | 'VERY_HIGH'
}

export interface NutrientRange {
  low: number
  high: number
}

export interface CalcTargetRange {
  algoVersion: string
  formula: string
  inputs: {
    heightCm: number
    weightKg: number
    bmi: number
    bodyFatPercent: number
    sex: string
    age: number
    trainingLoad: string
  }
  bmr: number
  tdee: number
  activityFactor: number
  energyKcal: NutrientRange
  proteinG: NutrientRange
  fatG: NutrientRange
  carbG: NutrientRange
  rationale: string[]
}

export interface NutritionMeal {
  name: string
  energyKcal: number
  proteinG: number
  fatG: number
  carbG: number
  foods: string[]
}

export interface FoodCombos {
  meals: NutritionMeal[]
  total: { energyKcal: number; proteinG: number; fatG: number; carbG: number }
  tips: string[]
}

export interface NutritionView {
  id: number
  testId: number
  analysisOutputId: number | null
  calcAlgoVersion: string
  calcTargetRange: CalcTargetRange
  foodCombos: FoodCombos | null
  disclaimerVersion: string
  disclaimerText: string
  status: string
  providerCode: string | null
  actualModelVersion: string | null
  isFallbackSwitch: boolean
  aiGenerated: boolean
  disclaimerLabel: string
  createdAt: string
}

export interface NutritionLatestView {
  testId: number
  advice: NutritionView | null
}

// ============ F4 / F5 附近运动场所 ============
export interface VenueSearchRequest {
  searchId?: string
  longitude: number
  latitude: number
  radius?: number
  keywords?: string
  types?: string
  /** 每页条数（page size），默认 20，后端限制 1~50 */
  limit?: number
  /** 页码（1 起始），与 offset 二选一；同时传时以 page 为准 */
  page?: number
  /** 偏移量（0 起始），等价于 page = offset / limit + 1 */
  offset?: number
  /** 输入坐标系：浏览器定位为 WGS84，手动输入默认 GCJ02；后端统一转换后按 GCJ02 查询高德 v5 */
  coordinateSystem?: 'GCJ02' | 'WGS84'
}

export interface VenueItem {
  poiId: string
  name: string
  typeCode: string
  typeName: string
  address: string | null
  longitude: number
  latitude: number
  distanceM: number
  photoUrl: string | null
  photoStatus: 'VALID' | 'INVALID' | 'MISSING' | string
  placeholderPath: string
  placeholderLabel: string
  fromCache: boolean
}

export interface VenuePageInfo {
  totalLowerBound?: boolean
  page: number
  pageSize: number
  total: number
  totalPages: number
  hasNext: boolean
  hasPrev: boolean
}

export interface VenueSearchResult {
  amapConfigured: boolean
  degraded: boolean
  cacheUsed: boolean
  /** AMAP_V5 / AMAP_V5_FAILED_CACHE / LOCAL_CACHE_NO_KEY */
  dataSource: string
  /** 统一返回的查询中心坐标系，固定为 GCJ02 */
  coordinateSystem: string
  message: string | null
  longitude: number
  latitude: number
  radius: number
  venues: VenueItem[]
  /** 分页信息（总数 / 当前页 / 每页条数 / 总页数 / 是否有上一页与下一页） */
  page: VenuePageInfo
}

// ============ F9 / F10 模型接入与切换控制台 ============
export interface ProviderRequest {
  providerCode: string
  providerName: string
  baseUrl: string
  modelName: string
  apiKey?: string
  priority?: number
  timeoutMs?: number
  maxRetries?: number
  cbErrorThreshold?: number
  cbWindowSeconds?: number
  cbCooldownSeconds?: number
  isEnabled?: boolean
}

export interface ProviderView {
  id: number
  providerCode: string
  providerName: string
  baseUrl: string
  modelName: string
  apiKeyMasked: string
  priority: number
  timeoutMs: number
  maxRetries: number
  cbErrorThreshold: number
  cbWindowSeconds: number
  cbCooldownSeconds: number
  isDefault: boolean
  isEnabled: boolean
  healthStatus: 'HEALTHY' | 'UNHEALTHY' | 'UNKNOWN' | string
  lastCheckTime: string | null
  lastCheckMessage: string | null
  hotSwappedFrom: boolean
  createdAt: string
  updatedAt: string
}

export interface ProbeView {
  healthy: boolean
  healthStatus: string
  message: string
  latencyMs: number
  actualModelVersion: string | null
  provider: ProviderView
  recovered: boolean
}

export interface RouteSnapshot {
  scopeType: string
  scopeValue: string | null
  providerId: number
  providerCode: string
  modelName: string
  routeMode: string
  source: string
  updatedAt: string | null
}

export interface SwitchView {
  switched: boolean
  message: string
  routes: RouteSnapshot[]
}

export interface SwitchLogView {
  id: number
  switchType: string
  scopeType: string
  scopeValue: string | null
  fromProvider: string | null
  fromModel: string | null
  toProvider: string
  toModel: string
  triggerReason: string
  operatorId: number | null
  operatorName: string
  createdAt: string
}

export interface AuditLogView {
  id: number
  analysisOutputId: number | null
  eventType: string
  providerCode: string | null
  actualModelVersion: string | null
  promptVersion: string | null
  conflictDetail: unknown
  reviewerId: number | null
  reviewerName: string | null
  reviewAction: string | null
  reviewComment: string | null
  createdAt: string
}

export interface PlaceholderCfg {
  id: number
  poiTypeCode: string
  poiTypeName: string
  localImagePath: string
  labelText: string
  isEnabled: boolean
  createdAt: string | null
  updatedAt: string | null
}

export interface ExtFeatureFlag {
  id: number
  flagKey: string
  scopeType: 'GLOBAL' | 'CLASS' | string
  scopeKey: string
  enabled: boolean
  description: string | null
  updatedBy: number | null
  lockVersion: number
  createdAt: string
  updatedAt: string
}

export interface ExtFeatureFlagUpdateRequest {
  scopeType: 'GLOBAL' | 'CLASS'
  scopeKey: string
  enabled: boolean
  description: string | null
}

export interface ConsoleState {
  providers: ProviderView[]
  routes: RouteSnapshot[]
  activeSummary: string
  switchLogs: SwitchLogView[]
  auditLogs: AuditLogView[]
  placeholders: PlaceholderCfg[]
  amapConfigured: boolean
}

export interface PlaceholderUpdateRequest {
  poiTypeName: string
  localImagePath: string
  labelText: string
  isEnabled: boolean
}

// ============ API ============
const BASE = '/ext'
// 扩展模块中会真实调用大模型的接口（报告解读、发展性描述、训练指南、营养搭配）由服务端同步等待模型返回，
// 实测单次可达 60 秒左右；axios 全局 25 秒超时会让浏览器先报“请求超时”，因此这些请求单独放宽超时。
const AI_TIMEOUT = 120000
// 渠道探测 / 设为默认 / 路由切换会先执行一次模型连通性探测，同样放宽超时
const PROBE_TIMEOUT = 60000

export async function getLayeredReport(testId?: number | null): Promise<LayeredReportView> {
  const { data } = await http.get<LayeredReportView>(`${BASE}/students/me/reports/layered`, {
    params: testId ? { testId } : {},
  })
  return data
}

export async function explainReport(payload: ExplainRequest): Promise<LayeredReportView> {
  const { data } = await http.post<LayeredReportView>(
    `${BASE}/students/me/reports/explain`,
    payload,
    { timeout: AI_TIMEOUT },
  )
  return data
}

export async function exportLayeredReport(testId?: number | null): Promise<Blob> {
  const res = await http.get(`${BASE}/students/me/reports/export`, {
    params: testId ? { testId } : {},
    responseType: 'blob',
    timeout: 60000,
  })
  return res.data as Blob
}

export async function getQualityEvaluation(testId?: number | null): Promise<QualityView> {
  const { data } = await http.get<QualityView>(`${BASE}/students/me/quality-evaluation`, {
    params: testId ? { testId } : {},
  })
  return data
}

export async function evaluateQuality(payload: QualityRequest): Promise<QualityView> {
  const { data } = await http.post<QualityView>(
    `${BASE}/students/me/quality-evaluation`,
    payload,
    { timeout: AI_TIMEOUT },
  )
  return data
}

export async function listMyPrescriptions(): Promise<PrescriptionView[]> {
  const { data } = await http.get<PrescriptionView[]>(`${BASE}/students/me/prescriptions`)
  return data
}

/** 重新拉取本人单条处方（服务端按当前学生校验归属），用于周计划安全预填。 */
export async function getMyPrescription(id: number): Promise<PrescriptionView> {
  const { data } = await http.get<PrescriptionView>(`${BASE}/students/me/prescriptions/${id}`)
  return data
}

export async function createPrescription(payload: { testId?: number | null; screening: ScreeningRequest }): Promise<PrescriptionView> {
  const { data } = await http.post<PrescriptionView>(
    `${BASE}/students/me/prescriptions`,
    payload,
    { timeout: AI_TIMEOUT },
  )
  return data
}

export async function submitPrescription(id: number): Promise<PrescriptionView> {
  const { data } = await http.post<PrescriptionView>(`${BASE}/students/me/prescriptions/${id}/submit`)
  return data
}

/** 只读审批时间轴（学生端）：聚合提交/通过/驳回/修订/升级转诊与高风险转诊审计。 */
export async function getMyPrescriptionTimeline(id: number): Promise<PrescriptionTimelineEvent[]> {
  const { data } = await http.get<PrescriptionTimelineEvent[]>(`${BASE}/students/me/prescriptions/${id}/timeline`)
  return data
}

export async function listTeacherPrescriptions(state?: string): Promise<PrescriptionView[]> {
  const { data } = await http.get<PrescriptionView[]>(`${BASE}/teachers/prescriptions`, {
    params: state ? { state } : {},
  })
  return data
}

export async function getTeacherPrescription(id: number): Promise<PrescriptionView> {
  const { data } = await http.get<PrescriptionView>(`${BASE}/teachers/prescriptions/${id}`)
  return data
}

/** 只读审批时间轴（教师/管理员端）：仅可见本人任教班级学生的处方。 */
export async function getTeacherPrescriptionTimeline(id: number): Promise<PrescriptionTimelineEvent[]> {
  const { data } = await http.get<PrescriptionTimelineEvent[]>(`${BASE}/teachers/prescriptions/${id}/timeline`)
  return data
}

export async function reviewPrescription(id: number, payload: PrescriptionReviewRequest): Promise<PrescriptionView> {
  const { data } = await http.post<PrescriptionView>(`${BASE}/teachers/prescriptions/${id}/review`, payload)
  return data
}

export async function generateNutrition(payload: NutritionRequest): Promise<NutritionView> {
  const { data } = await http.post<NutritionView>(`${BASE}/students/me/nutrition`, payload, {
    timeout: AI_TIMEOUT,
  })
  return data
}

export async function getLatestNutrition(testId?: number | null): Promise<NutritionLatestView> {
  const { data } = await http.get<NutritionLatestView>(`${BASE}/students/me/nutrition`, {
    params: testId ? { testId } : {},
  })
  return data
}

export async function getNutritionHistory(testId?: number | null): Promise<NutritionView[]> {
  const { data } = await http.get<NutritionView[]>(`${BASE}/students/me/nutrition/history`, {
    params: testId ? { testId } : {},
  })
  return data
}

export async function searchVenues(params: VenueSearchRequest): Promise<VenueSearchResult> {
  const { data } = await http.get<VenueSearchResult>(`${BASE}/venues/search`, { params })
  return data
}

export async function getAdminConsole(limit = 30): Promise<ConsoleState> {
  const { data } = await http.get<ConsoleState>(`${BASE}/admin/console`, { params: { limit } })
  return data
}

export async function createProvider(payload: ProviderRequest): Promise<ProviderView> {
  const { data } = await http.post<ProviderView>(`${BASE}/admin/providers`, payload)
  return data
}

export async function updateProvider(id: number, payload: ProviderRequest): Promise<ProviderView> {
  const { data } = await http.put<ProviderView>(`${BASE}/admin/providers/${id}`, payload)
  return data
}

export async function probeProvider(id: number): Promise<ProbeView> {
  const { data } = await http.post<ProbeView>(`${BASE}/admin/providers/${id}/probe`, undefined, {
    timeout: PROBE_TIMEOUT,
  })
  return data
}

export async function setDefaultProvider(id: number): Promise<ProviderView> {
  const { data } = await http.post<ProviderView>(`${BASE}/admin/providers/${id}/default`, undefined, {
    timeout: PROBE_TIMEOUT,
  })
  return data
}

export async function switchRoute(payload: { scopeType: string; scopeValue?: string | null; providerId: number }): Promise<SwitchView> {
  const { data } = await http.post<SwitchView>(`${BASE}/admin/routes/switch`, payload, {
    timeout: PROBE_TIMEOUT,
  })
  return data
}

export async function clearRoute(payload: { scopeType: string; scopeValue?: string | null }): Promise<ProviderView[]> {
  const { data } = await http.post<ProviderView[]>(`${BASE}/admin/routes/clear`, payload)
  return data
}

export async function updatePlaceholder(code: string, payload: PlaceholderUpdateRequest): Promise<PlaceholderCfg[]> {
  const { data } = await http.put<PlaceholderCfg[]>(`${BASE}/admin/placeholders/${code}`, payload)
  return data
}

export async function getExtFeatureFlags(): Promise<ExtFeatureFlag[]> {
  const { data } = await http.get<ExtFeatureFlag[]>(`${BASE}/admin/flags`)
  return data
}

export async function updateExtFeatureFlag(flagKey: string, payload: ExtFeatureFlagUpdateRequest): Promise<ExtFeatureFlag> {
  const { data } = await http.put<ExtFeatureFlag>(`${BASE}/admin/flags/${encodeURIComponent(flagKey)}`, payload)
  return data
}

// ============ 小析 AI 助手启停与模型选择 ============
export type AssistantModelMode = 'GLOBAL' | 'SPECIFIC'

export interface AssistantProviderOption {
  id: number
  providerCode: string
  providerName: string
  modelName: string
  healthStatus: string
  priority: number
  isDefault: boolean
}

export interface AssistantConfigView {
  enabled: boolean
  aiEnabled: boolean
  modelMode: AssistantModelMode | string
  providerId: number | null
  effectiveModelLabel: string | null
  effectiveSource: 'SPECIFIC' | 'GLOBAL_DEFAULT' | 'FALLBACK' | 'NONE' | string
  providers: AssistantProviderOption[]
}

export interface AssistantConfigUpdateRequest {
  enabled: boolean
  modelMode: AssistantModelMode
  providerId?: number | null
}

export async function getAssistantConfig(): Promise<AssistantConfigView> {
  const { data } = await http.get<AssistantConfigView>(`${BASE}/admin/assistant/config`)
  return data
}

export async function updateAssistantConfig(payload: AssistantConfigUpdateRequest): Promise<AssistantConfigView> {
  const { data } = await http.put<AssistantConfigView>(`${BASE}/admin/assistant/config`, payload, {
    timeout: PROBE_TIMEOUT,
  })
  return data
}
