import { http } from './http'

// ============ 通用 ============
export type GrowthPurpose = 'PROFILE' | 'TRAINING' | 'NUTRITION'
export type PlanSlot = 'MORNING' | 'AFTERNOON' | 'EVENING'
export type OutcomeCode = 'DONE' | 'PARTIAL' | 'SKIPPED' | 'ABORTED'

export interface ConsentView {
  purpose: GrowthPurpose | string
  label: string
  description: string
  status: 'ACTIVE' | 'WITHDRAWN' | 'NOT_GRANTED' | string
  statusLabel: string
  version: string
  grantedAt: string | null
  withdrawnAt: string | null
}

export interface GrowthStatus {
  enabled: boolean
  featureSwitchNote: string
  consents: ConsentView[]
  hasPublishedTest: boolean
  latestTestId: number | null
  latestBatchName: string | null
  latestTotal: string | null
  eligibilityCode: string
  eligibilityMessage: string
  growthModuleVisible: boolean
}

export type LabelMap = Record<string, string> & Record<string, unknown>

export interface GrowthLabels {
  purposes: Record<string, string>
  dimensions: Record<string, string>
  directions: Record<string, string>
  slots: Record<string, string>
  slotTimes: Record<string, string>
  venues: Record<string, string>
  equipment: Record<string, string>
  planStatuses: Record<string, string>
  freezeReasons: Record<string, string>
  pauseReasons: Record<string, string>
  outcomes: Record<string, string>
  adjustmentTypes: Record<string, string>
  adjustmentStatuses: Record<string, string>
  reviewStatuses: Record<string, string>
  foodGroups: Record<string, string>
  allergens: Record<string, string>
  mealTypes: Record<string, string>
  crossContact: Record<string, string>
  foodCategories: Record<string, string>
  foodSources: Record<string, string>
  nutritionItemSources: Record<string, string>
}

// 模型路由（运行时热切换）：自动路由 / 手动指定某个模型（仅使用该模型，不自动切换备用）
export interface ModelRouteOption {
  key: string
  label: string
  provider: string
  model: string
  role: 'AUTO' | 'PRIMARY' | 'FALLBACK' | string
  roleLabel: string
}

export interface ModelRouteState {
  externalEnabled: boolean
  mode: 'AUTO' | 'MANUAL' | string
  selectedKey: string | null
  currentLabel: string
  effectiveOrder: string[]
  options: ModelRouteOption[]
}

// ============ 画像与情景模拟 ============
export interface EvidenceView {
  itemCode: string
  itemName: string
  unit: string
  direction: string
  value: number
  points: number | null
  weight: number | null
  contribution: number | null
  ruleId: number | null
  rangeLower: number | null
  rangeUpper: number | null
  simulated: boolean
}

export interface DimensionView {
  code: string
  label: string
  definitionNote: string
  directionNote: string
  configuredItems: number | null
  measuredItems: number
  status: 'MEASURED' | 'UNTESTED' | 'UNCONFIGURED' | string
  statusLabel: string
  note: string
  evidences: EvidenceView[]
}

export interface ChangeView {
  itemCode: string
  itemName: string
  unit: string
  direction: string
  baseValue: number
  otherValue: number
  rawDelta: number
  rawChangeText: string
  basePoints: number | null
  otherPoints: number | null
  pointsDelta: number | null
  pointsChangeText: string
  baseBatchName: string
  otherBatchName: string
}

export interface ProfileResponse {
  testId: number
  batchName: string
  term: string
  revision: number
  groupCode: string
  ruleSetCode: string
  ruleSetVersion: number
  demo: boolean
  total: number
  definitionVersion: string
  dimensionVersionNote: string
  dimensions: DimensionView[]
  bodyDimensions: DimensionView[]
  strengthItems: EvidenceView[]
  focusCandidates: EvidenceView[]
  focusTie: boolean
  focusNote: string
  baselineComparable: boolean
  baselineNote: string
  changes: ChangeView[]
  notices: string[]
}

export interface SimulationRequest {
  testId?: number | null
  itemCode: string
  value: number
}

export interface SimulationResponse {
  testId: number
  itemCode: string
  itemName: string
  unit: string
  direction: string
  fromValue: number
  toValue: number
  reachable: boolean
  inputRule: string
  beforePoints: number | null
  afterPoints: number | null
  beforeTotal: number
  afterTotal: number
  totalDelta: number
  beforeRuleText: string
  afterRuleText: string
  beforeRangeText: string
  afterRangeText: string
  weight: number | null
  beforeContribution: number | null
  afterContribution: number | null
  persisted: boolean
  scenarioNote: string
  notes: string[]
}

// ============ 训练计划 ============
export interface Availability {
  day: number
  slot: PlanSlot | string
}

export interface AvailabilityWindow {
  startAt: string
  endAt: string
}

export interface PlanPreviewRequest {
  testId?: number | null
  focus?: string
  days?: number[]
  slot?: string
  availability?: Availability[]
  maxMinutes?: number
  equipment?: string[]
  venue?: string
  targetSessions?: number
  /** 已通过教师复核的训练指南（处方）ID；一键生成草案与来源追溯使用。 */
  prescriptionId?: number | null
  /** 计划周起始日期（YYYY-MM-DD，必须为周一） */
  weekStart?: string
  /** 精确到秒的可用日期时间区间；提供时后端优先按时间区间排课 */
  availabilityWindows?: AvailabilityWindow[]
}

export interface PrescriptionTypeView {
  aerobic: string[]
  strength: string[]
  flexibility: string[]
}

/** 已确认计划固化的训练指南来源快照（只读追溯：不包含姓名、学号）。 */
export interface PrescriptionSourceView {
  prescriptionId: number
  testId: number
  sourceLockVersion: number | null
  screeningLevel: string | null
  reviewerName: string | null
  reviewedAt: string | null
  sessionsPerWeek: number | null
  rpeLow: number | null
  rpeHigh: number | null
  minutesLow: number | null
  minutesHigh: number | null
  focusItems: string[]
  type: PrescriptionTypeView | null
  safety: string[]
  contentSummary: string | null
  intensitySummary: string | null
  safetySummary: string | null
  guideSummary: string | null
}

export interface AlternativeView {
  templateId: number
  code: string
  name: string
  durationMinutes: number
  intensityLow: number
  intensityHigh: number
  venue: string
  equipment: string[]
}

export interface PlannedSessionView {
  day: number
  date: string
  slot: string
  startTime: string
  templateId: number
  templateCode: string
  templateVersion: number
  name: string
  category: string
  durationMinutes: number
  intensityLow: number
  intensityHigh: number
  venue: string
  equipment: string[]
  reason: string
  description: string
  alternatives: AlternativeView[]
  warmup: string
  cooldown: string
  stopTips: string
  prescriptionId?: number | null
  prescriptionGuide?: string | null
  prescriptionSafety?: string[]
}

export interface UnfilledView {
  day: number | null
  slot: string | null
  reasonCode: string
  reasonText: string
}

export interface PlanPreviewResponse {
  previewId: string
  previewNo: string
  expiresAt: string
  testId: number
  testRevision: number
  sourceRevision: string
  weekStart: string
  strategyVersion: string
  focusItemCode: string
  focusItemName: string
  targetSessions: number
  feasible: boolean
  conflictMessage: string | null
  sessions: PlannedSessionView[]
  unfilledReasons: UnfilledView[]
  notes: string[]
  prescriptionId?: number | null
  prescriptionSource?: PrescriptionSourceView | null
}

export interface SessionLogView {
  id: number
  outcome: string
  actualMinutes: number | null
  rpe: number | null
  discomfort: boolean
  reasonCode: string | null
  version: number
  updatedAt: string
}

export interface SessionView {
  id: number
  date: string
  day: number
  slot: string
  startTime: string
  templateCode: string
  templateVersion: number
  name: string
  category: string
  durationMinutes: number
  intensityLow: number
  intensityHigh: number
  venue: string
  equipment: string[]
  reason: string
  status: string
  version: number
  alternatives: AlternativeView[]
  description: string
  instructions: string
  warmup: string
  cooldown: string
  stopTips: string
  source: string
  log: SessionLogView | null
  prescriptionId?: number | null
  prescriptionGuide?: string | null
  prescriptionSafety?: string[]
}

export interface PlanView {
  id: number
  studentId: number
  testId: number
  testRevision: number
  batchId: number
  weekStart: string
  goalItemCode: string
  goalItemName: string
  status: string
  statusLabel: string
  pauseReason: string | null
  pauseNote: string | null
  freezeReason: string | null
  freezeReasonText: string | null
  strategyVersion: string
  sourceRevision: string
  version: number
  confirmedAt: string
  sessions: SessionView[]
  editable: boolean
  editableNote: string | null
  notices: string[]
  prescriptionId?: number | null
  prescriptionSource?: PrescriptionSourceView | null
}

export interface PlanHistoryItem {
  id: number
  weekStart: string
  goalItemCode: string
  goalItemName: string
  status: string
  version: number
  confirmedAt: string
  prescriptionId?: number | null
}

export interface PlanConfirmRequest {
  previewId: string
  idempotencyKey: string
}

export interface LogRequest {
  outcome: OutcomeCode | string
  actualMinutes?: number | null
  rpe?: number | null
  discomfort?: boolean
  reasonCode?: string | null
  expectedVersion?: number | null
}

export interface LogResponse {
  session: SessionView
  log: SessionLogView
  sessionVersion: number
  decisionCode: string
  decisionMessage: string
  planPaused: boolean
  pausedNow: boolean
  loadUnits: number | null
  planLoadUnits: number | null
  planLoadComplete: boolean
  lighterCandidates: AlternativeView[]
  recommendedAction: string
  adjustmentHint: string | null
}

export interface AdjustmentRequest {
  type: 'LIGHTER' | 'REST' | 'MANUAL' | string
  sessionId?: number | null
  templateCode?: string | null
  note?: string | null
}

export interface AdjustmentView {
  id: number
  planId: number
  studentId: number
  studentName: string | null
  studentLogin: string | null
  sessionId: number | null
  type: string
  typeLabel: string
  reasonCode: string | null
  triggerType: string | null
  status: string
  statusLabel: string
  fromTemplateCode: string | null
  toTemplateCode: string | null
  note: string | null
  reviewComment: string | null
  createdAt: string
  reviewedAt: string | null
  version: number
}

export interface AdjustmentReviewRequest {
  decision: 'APPROVE' | 'REJECT'
  comment?: string
  expectedVersion?: number
}

export interface RescheduleRequest {
  newDate?: string
  slot?: string
  expectedVersion?: number
  startAt?: string
  endAt?: string
}

// ============ 食堂选餐 ============
export interface MealQueryRequest {
  date?: string
  mealType?: string
  budgetCents: number
  allergens?: string[]
  avoidDishCodes?: string[]
  maxResults?: number
}

export interface NutritionView {
  servingSizeG: number | null
  energyKcal: number | null
  proteinG: number | null
  fatG: number | null
  carbG: number | null
  sodiumMg: number | null
}

export interface MealItemView {
  offerId: number
  dishId: number
  dishCode: string
  dishName: string
  stall: string
  mealType: string
  priceCents: number
  foodGroup: string
  foodGroupLabel: string
  coversGroups: string[]
  coversLabels: string[]
  allergens: string[]
  allergenLabels: string[]
  allergenInfoComplete: boolean
  crossContact: string
  crossContactLabel: string
  verifiedAt: string
  caveat: string
  nutrition: NutritionView | null
}

export interface MealComboView {
  rank: number
  items: MealItemView[]
  totalPriceCents: number
  totalPriceText: string
  coveredGroupCount: number
  coveredGroups: string[]
  coveredLabels: string[]
  explanation: string
  cautions: string[]
}

export interface MealRecommendationResponse {
  date: string
  mealType: string
  mealTypeLabel: string
  budgetCents: number
  budgetText: string
  feasible: boolean
  message: string
  missingGroups: string[]
  missingLabels: string[]
  combos: MealComboView[]
  availableItems: MealItemView[]
  excludedReasons: string[]
  notices: string[]
}

export interface MealSwapRequest {
  date?: string
  mealType?: string
  budgetCents: number
  allergens?: string[]
  avoidDishCodes?: string[]
  lockedOfferIds: number[]
  replaceOfferId: number
}

export interface MealSwapResponse {
  feasible: boolean
  message: string
  combo: MealComboView | null
  reasons: string[]
  excludedReasons: string[]
  notices: string[]
}

export interface MealSelectionRequest {
  date: string
  mealType: string
  offerIds: number[]
}

// 营养查询：offerIds（食堂在售供应，1~4 道）与 foodText（自由输入，最多 8 项，可带份量如「米饭一碗」）二选一
export interface NutritionEstimateRequest {
  offerIds?: number[]
  foodText?: string
}

export interface NutritionItemView {
  name: string
  proteinG: number | null
  fatG: number | null
  known: boolean
  energyKcal: number | null
  carbG: number | null
  sodiumMg: number | null
  grams: number | null
  matchedName: string | null
  source: 'DISH' | 'LIBRARY' | 'MODEL' | 'UNKNOWN' | string
  sourceLabel: string
  allergens: string[]
  allergenLabels: string[]
  allergenInfoComplete: boolean
}

export interface NutritionEstimateResponse {
  mode: 'OFFER' | 'TEXT'
  items: NutritionItemView[]
  totalProteinG: number
  totalFatG: number
  totalEnergyKcal: number
  totalCarbG: number
  totalSodiumMg: number | null
  source: 'MODEL' | 'LIBRARY' | 'UNKNOWN' | string
  modelName: string | null
  fallbackReason: string | null
  fallbackDetail: string | null
  durationMs: number
  promptVersion: string
  notices: string[]
}

// ============ 通用食物营养库（管理员维护 + 大模型检索） ============
export interface ServingOption {
  label: string
  grams: number
}

export interface FoodView {
  id: number
  name: string
  aliases: string[]
  category: string
  categoryLabel: string
  energyKcal100g: number
  proteinG100g: number
  fatG100g: number
  carbG100g: number
  sodiumMg100g: number | null
  defaultServingG: number
  servingLabel: string | null
  servings: ServingOption[]
  allergens: string[]
  allergenLabels: string[]
  allergenInfoComplete: boolean
  source: string
  sourceLabel: string
  modelName: string | null
  enabled: boolean
  lockVersion: number
  createdAt: string
  updatedAt: string
}

export interface FoodRequest {
  name: string
  aliases?: string[]
  category: string
  energyKcal100g: number
  proteinG100g: number
  fatG100g: number
  carbG100g: number
  sodiumMg100g?: number | null
  defaultServingG: number
  servingLabel?: string
  servings?: ServingOption[]
  allergens?: string[]
  allergenInfoComplete?: boolean
  enabled?: boolean
  source?: 'ADMIN' | 'LLM'
  modelName?: string | null
  expectedLockVersion?: number
}

export interface FoodDraft {
  name: string
  aliases: string[]
  category: string
  energyKcal100g: number
  proteinG100g: number
  fatG100g: number
  carbG100g: number
  sodiumMg100g: number | null
  defaultServingG: number
  servingLabel: string
  servings: ServingOption[]
  allergens: string[]
  allergenInfoComplete: boolean
  note: string
}

export interface LlmLookupResponse {
  modelName: string
  provider: string | null
  durationMs: number
  items: FoodDraft[]
}

// ============ 周报 ============
export interface CardView {
  code: string
  title: string
  body: string
  tone: string
}

export interface WeekStatsView {
  weekStart: string
  weekEnd: string
  sessionCount: number
  loggedCount: number
  dueSessions: number
  scheduledSessions: number
  doneSessions: number
  partialSessions: number
  skippedSessions: number
  abortedSessions: number
  completionRate: number | null
  completionRateText: string
  plannedMinutes: number | null
  actualMinutes: number | null
  selfReportedLoad: number | null
  loadComplete: boolean
  hasDueTasks: boolean
}

export interface ExplanationView {
  templateId: string
  templateText: string | null
  tipId: string
  tipText: string | null
  source: string
  modelName: string
  fallbackReason: string | null
  fallbackText: string | null
  conclusionText: string | null
  durationMs: number
  generatedAt: string
}

export interface TestOption {
  testId: number
  batchId: number
  batchName: string
  term: string
  total: number
  grade: string | null
  publishedAt: string | null
  revision: number | null
  ruleSetCode: string
  ruleSetVersion: number
  demo: boolean
  attemptType: string
}

export interface WeeklyResponse {
  weekStart: string
  weekEnd: string
  planId: number | null
  planStatus: string | null
  planStatusLabel: string | null
  goalItemCode: string | null
  goalItemName: string | null
  stats: WeekStatsView
  cards: CardView[]
  sessions: SessionView[]
  reviewId: number | null
  reviewStatus: string | null
  reviewStatusLabel: string | null
  explanationVisible: boolean
  explanation: ExplanationView | null
  retestOptions: TestOption[]
  notices: string[]
  prescriptionId?: number | null
  prescriptionSource?: PrescriptionSourceView | null
}

export interface ReviewView {
  id: number
  studentId: number
  studentName: string | null
  studentLogin: string | null
  weekStart: string
  sourceVersion: string
  status: string
  statusLabel: string
  modelSource: string
  modelName: string
  fallbackReason: string | null
  promptVersion: string
  durationMs: number
  explanationVisible: boolean
  explanation: ExplanationView | null
  cards: CardView[]
  createdAt: string
  reviewedAt: string | null
  reviewComment: string | null
  prescriptionId?: number | null
  prescriptionSource?: PrescriptionSourceView | null
}

export interface FocusItemCount {
  itemCode: string
  itemName: string
  studentCount: number
}

export interface TeacherClassGrowthResponse {
  classId: number
  className: string
  weekStart: string
  weekEnd: string
  suppressed: boolean
  suppressReason: string | null
  suppressMessage: string | null
  participantCount: number
  planCount: number
  dueSessions: number
  doneSessions: number
  partialSessions: number
  completionRate: number | null
  completionRateText: string
  commonFocusItems: FocusItemCount[]
  pendingAdjustments: number
  pendingReviews: number
  notices: string[]
}

// ============ 模板与食堂管理 ============
export interface TemplateRequest {
  code?: string
  name: string
  category: string
  targetItemCode: string
  targetDimension?: string
  venue: string
  equipment?: string[]
  difficulty?: string
  description?: string
  instructions?: string
  warmup?: string
  cooldown?: string
  durationMinutes: number
  intensityLow: number
  intensityHigh: number
  recoveryHours: number
  alternatives?: string[]
  stopTips?: string
  source?: string
  expectedLockVersion?: number
}

export interface TemplateView {
  id: number
  code: string
  version: number
  name: string
  category: string
  targetItemCode: string | null
  targetDimension: string | null
  venue: string
  equipment: string | null
  difficulty: string | null
  description: string | null
  instructions: string | null
  warmup: string | null
  cooldown: string | null
  durationMinutes: number
  intensityLow: number
  intensityHigh: number
  recoveryHours: number
  alternatives: string | null
  stopTips: string | null
  source: string | null
  status: string
  createdBy: number | null
  reviewedBy: number | null
  reviewedAt: string | null
  reviewComment: string | null
  lockVersion: number
  createdAt: string
  updatedAt: string
}

export interface DishRequest {
  code?: string
  name: string
  stall: string
  foodGroup: string
  groupMapping?: string[]
  ingredients?: string
  allergens?: string[]
  allergenInfoComplete?: boolean
  crossContact?: string
  servingSizeG?: number | null
  energyKcal?: number | null
  proteinG?: number | null
  fatG?: number | null
  carbG?: number | null
  sodiumMg?: number | null
  enabled?: boolean
  expectedLockVersion?: number
}

export interface DishView {
  id: number
  code: string
  name: string
  stall: string
  foodGroup: string
  groupMapping: string | null
  ingredients: string | null
  allergens: string | null
  allergenInfoComplete: boolean
  crossContact: string
  servingSizeG: number | null
  energyKcal: number | null
  proteinG: number | null
  fatG: number | null
  carbG: number | null
  sodiumMg: number | null
  enabled: boolean
  lockVersion: number
  createdAt: string
  updatedAt: string
}

export interface MealOfferRequest {
  dishId?: number
  offerDate?: string
  mealType?: string
  stall?: string
  priceCents?: number
  status?: string
  reverify?: boolean
  expectedLockVersion?: number
}

export interface MealOfferView {
  id: number
  dishId: number
  offerDate: string
  mealType: string
  stall: string | null
  priceCents: number
  status: string
  verifiedAt: string | null
  verifiedBy: number | null
  lockVersion: number
  dishCode: string
  dishName: string
  foodGroup: string
  groupMapping: string | null
  ingredients: string | null
  allergens: string | null
  allergenInfoComplete: boolean | null
  crossContact: string | null
  dishEnabled: boolean | null
  servingSizeG: number | null
  energyKcal: number | null
  proteinG: number | null
  fatG: number | null
  carbG: number | null
  sodiumMg: number | null
}

// ============ 接口 ============
const BASE = '/growth'

export async function getGrowthStatus(): Promise<GrowthStatus> {
  const { data } = await http.get<GrowthStatus>(`${BASE}/status`)
  return data
}

export async function getGrowthLabels(): Promise<GrowthLabels> {
  const { data } = await http.get<GrowthLabels>(`${BASE}/labels`)
  return data
}

// 模型路由状态与手动热切换（全局即时生效，无需重启后端）
export async function getModelRoute(): Promise<ModelRouteState> {
  const { data } = await http.get<ModelRouteState>(`${BASE}/ai/model`)
  return data
}

export async function switchModelRoute(key: string): Promise<ModelRouteState> {
  const { data } = await http.post<ModelRouteState>(`${BASE}/ai/model`, { key })
  return data
}

// ---- 学生：授权
export async function listConsents(): Promise<ConsentView[]> {
  const { data } = await http.get<ConsentView[]>(`${BASE}/me/consents`)
  return data
}

export async function grantConsent(purpose: string, version = 'v1'): Promise<ConsentView> {
  const { data } = await http.post<ConsentView>(`${BASE}/me/consents/${purpose}/grant`, { version })
  return data
}

export async function withdrawConsent(purpose: string): Promise<ConsentView> {
  const { data } = await http.post<ConsentView>(`${BASE}/me/consents/${purpose}/withdraw`)
  return data
}

// ---- 学生：画像
export async function getProfile(testId?: number | null): Promise<ProfileResponse> {
  const { data } = await http.get<ProfileResponse>(`${BASE}/me/profile`, {
    params: testId ? { testId } : {},
  })
  return data
}

export async function simulateProfile(payload: SimulationRequest): Promise<SimulationResponse> {
  const { data } = await http.post<SimulationResponse>(`${BASE}/me/profile/simulate`, payload)
  return data
}

// ---- 学生：计划与打卡
export async function previewPlan(payload: PlanPreviewRequest): Promise<PlanPreviewResponse> {
  const { data } = await http.post<PlanPreviewResponse>(`${BASE}/me/plans/preview`, payload)
  return data
}

export async function confirmPlan(payload: PlanConfirmRequest): Promise<PlanView> {
  const { data } = await http.post<PlanView>(`${BASE}/me/plans/confirm`, payload)
  return data
}

export async function getCurrentPlan(planId?: number): Promise<PlanView | null> {
  const res = await http.get<PlanView | ''>(`${BASE}/me/plans/current`, {
    params: planId != null ? { planId } : {},
  })
  if (res.status === 204 || !res.data) return null
  return res.data as PlanView
}

export async function listPlanHistory(): Promise<PlanHistoryItem[]> {
  const { data } = await http.get<PlanHistoryItem[]>(`${BASE}/me/plans/history`)
  return data
}

export async function listPlanCalendar(from?: string, to?: string): Promise<SessionView[]> {
  const { data } = await http.get<SessionView[]>(`${BASE}/me/plans/calendar`, {
    params: { ...(from ? { from } : {}), ...(to ? { to } : {}) },
  })
  return data
}

export async function pausePlan(
  planId: number,
  payload: { reasonCode: 'DISCOMFORT' | 'MANUAL' | string; note?: string; expectedLockVersion?: number },
): Promise<PlanView> {
  const { data } = await http.post<PlanView>(`${BASE}/me/plans/${planId}/pause`, payload)
  return data
}

export async function requestResume(planId: number, note?: string): Promise<AdjustmentView> {
  const { data } = await http.post<AdjustmentView>(`${BASE}/me/plans/${planId}/resume-request`, { note })
  return data
}

export async function submitAdjustment(planId: number, payload: AdjustmentRequest): Promise<AdjustmentView> {
  const { data } = await http.post<AdjustmentView>(`${BASE}/me/plans/${planId}/adjustments`, payload)
  return data
}

export async function submitSessionLog(sessionId: number, payload: LogRequest): Promise<LogResponse> {
  const { data } = await http.post<LogResponse>(`${BASE}/me/sessions/${sessionId}/log`, payload)
  return data
}

export async function rescheduleSession(sessionId: number, payload: RescheduleRequest): Promise<SessionView> {
  const { data } = await http.post<SessionView>(`${BASE}/me/sessions/${sessionId}/reschedule`, payload)
  return data
}

// ---- 学生：食堂
export async function recommendMeals(payload: MealQueryRequest): Promise<MealRecommendationResponse> {
  const { data } = await http.post<MealRecommendationResponse>(`${BASE}/me/meals/recommend`, payload)
  return data
}

export async function swapMeal(payload: MealSwapRequest): Promise<MealSwapResponse> {
  const { data } = await http.post<MealSwapResponse>(`${BASE}/me/meals/swap`, payload)
  return data
}

export async function selectMeal(payload: MealSelectionRequest): Promise<{ recorded: boolean; selectionId: number }> {
  const { data } = await http.post<{ recorded: boolean; selectionId: number }>(`${BASE}/me/meals/selections`, payload)
  return data
}

export async function estimateNutrition(payload: NutritionEstimateRequest): Promise<NutritionEstimateResponse> {
  // 未收录食物可能需要主模型失败后切换备用模型，放宽到 60 秒（默认 25 秒可能不够）
  const { data } = await http.post<NutritionEstimateResponse>(`${BASE}/me/nutrition/lookup`, payload, { timeout: 60000 })
  return data
}

// 学生端浏览启用中的食物营养库（外出就餐/外卖组合用；仅返回启用记录，需要营养用途授权）
export async function listNutritionFoods(params?: { keyword?: string; category?: string }): Promise<FoodView[]> {
  const { data } = await http.get<FoodView[]>(`${BASE}/me/nutrition/foods`, { params: params || {} })
  return data
}

// ---- 管理员：通用食物营养库
export async function listFoodLibrary(params?: { keyword?: string; category?: string }): Promise<FoodView[]> {
  const { data } = await http.get<FoodView[]>(`${BASE}/admin/foods`, { params: params || {} })
  return data
}

export async function createFood(payload: FoodRequest): Promise<FoodView> {
  const { data } = await http.post<FoodView>(`${BASE}/admin/foods`, payload)
  return data
}

export async function updateFood(id: number, payload: FoodRequest): Promise<FoodView> {
  const { data } = await http.put<FoodView>(`${BASE}/admin/foods/${id}`, payload)
  return data
}

export async function llmLookupFoods(names: string[]): Promise<LlmLookupResponse> {
  // 大模型检索最多串联主备两个模型，单独放宽超时到 60 秒
  const { data } = await http.post<LlmLookupResponse>(`${BASE}/admin/foods/llm-lookup`, { names }, { timeout: 60000 })
  return data
}

// ---- 学生：周报
export async function getWeeklyReview(weekStart?: string): Promise<WeeklyResponse> {
  const { data } = await http.get<WeeklyResponse>(`${BASE}/me/reviews`, {
    params: weekStart ? { weekStart } : {},
  })
  return data
}

export async function generateWeeklyReview(payload: {
  weekStart?: string
  baseTestId?: number
  otherTestId?: number
}): Promise<WeeklyResponse> {
  const { data } = await http.post<WeeklyResponse>(`${BASE}/me/reviews/generate`, payload)
  return data
}

export async function listReviewHistory(): Promise<ReviewView[]> {
  const { data } = await http.get<ReviewView[]>(`${BASE}/me/reviews/history`)
  return data
}

export async function revokeReview(reviewId: number): Promise<ReviewView> {
  const { data } = await http.post<ReviewView>(`${BASE}/me/reviews/${reviewId}/revoke`)
  return data
}

// ---- 教师
export async function listAdjustments(classId: number, status = 'PENDING'): Promise<{ items: AdjustmentView[] }> {
  const { data } = await http.get<{ items: AdjustmentView[] }>(`${BASE}/teacher/adjustments`, {
    params: { classId, status },
  })
  return data
}

export async function reviewAdjustment(id: number, payload: AdjustmentReviewRequest): Promise<AdjustmentView> {
  const { data } = await http.post<AdjustmentView>(`${BASE}/teacher/adjustments/${id}/review`, payload)
  return data
}

export async function listTeacherReviews(classId: number, status = 'PENDING_REVIEW'): Promise<ReviewView[]> {
  const { data } = await http.get<ReviewView[]>(`${BASE}/teacher/reviews`, {
    params: { classId, status },
  })
  return data
}

export async function reviewTeacherReview(
  id: number,
  payload: { decision: 'APPROVE' | 'REJECT'; comment?: string },
): Promise<ReviewView> {
  const { data } = await http.post<ReviewView>(`${BASE}/teacher/reviews/${id}/review`, payload)
  return data
}

export async function getClassGrowth(classId: number, weekStart?: string): Promise<TeacherClassGrowthResponse> {
  const { data } = await http.get<TeacherClassGrowthResponse>(`${BASE}/teacher/classes/${classId}/growth-summary`, {
    params: weekStart ? { weekStart } : {},
  })
  return data
}

export async function listTeacherTemplates(status?: string): Promise<TemplateView[]> {
  const { data } = await http.get<TemplateView[]>(`${BASE}/teacher/templates`, {
    params: status ? { status } : {},
  })
  return data
}

export async function reviewTemplate(
  id: number,
  payload: { decision: 'APPROVE' | 'REJECT'; comment?: string; expectedLockVersion?: number },
): Promise<TemplateView> {
  const { data } = await http.post<TemplateView>(`${BASE}/teacher/templates/${id}/review`, payload)
  return data
}

export async function disableTemplate(id: number, expectedLockVersion?: number): Promise<TemplateView> {
  const { data } = await http.post<TemplateView>(`${BASE}/teacher/templates/${id}/disable`, {
    expectedLockVersion,
  })
  return data
}

// ---- 管理员：模板 / 菜品 / 供应
export async function listAdminTemplates(status?: string): Promise<TemplateView[]> {
  const { data } = await http.get<TemplateView[]>(`${BASE}/admin/templates`, {
    params: status ? { status } : {},
  })
  return data
}

export async function createTemplate(payload: TemplateRequest): Promise<TemplateView> {
  const { data } = await http.post<TemplateView>(`${BASE}/admin/templates`, payload)
  return data
}

export async function updateTemplate(id: number, payload: TemplateRequest): Promise<TemplateView> {
  const { data } = await http.put<TemplateView>(`${BASE}/admin/templates/${id}`, payload)
  return data
}

export async function submitTemplate(id: number, expectedLockVersion?: number): Promise<TemplateView> {
  const { data } = await http.post<TemplateView>(`${BASE}/admin/templates/${id}/submit`, {
    expectedLockVersion,
  })
  return data
}

export async function listDishes(): Promise<DishView[]> {
  const { data } = await http.get<DishView[]>(`${BASE}/admin/dishes`)
  return data
}

export async function createDish(payload: DishRequest): Promise<DishView> {
  const { data } = await http.post<DishView>(`${BASE}/admin/dishes`, payload)
  return data
}

export async function updateDish(id: number, payload: DishRequest): Promise<DishView> {
  const { data } = await http.put<DishView>(`${BASE}/admin/dishes/${id}`, payload)
  return data
}

export async function listOffers(date?: string, mealType?: string): Promise<MealOfferView[]> {
  const { data } = await http.get<MealOfferView[]>(`${BASE}/admin/offers`, {
    params: { ...(date ? { date } : {}), ...(mealType ? { mealType } : {}) },
  })
  return data
}

export async function createOffer(payload: MealOfferRequest): Promise<MealOfferView> {
  const { data } = await http.post<MealOfferView>(`${BASE}/admin/offers`, payload)
  return data
}

export async function updateOffer(id: number, payload: MealOfferRequest): Promise<MealOfferView> {
  const { data } = await http.put<MealOfferView>(`${BASE}/admin/offers/${id}`, payload)
  return data
}