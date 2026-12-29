/**
 * APP-01 一期 /api/v1/app 接口类型定义。
 * 与后端 AppAuthDtos / ConsentDtos / PlanDtos / LogDtos 保持一致；
 * 仅描述移动端用到的字段，不引入教师/管理端字段。
 */

export type ClientType = 'H5' | 'WECHAT_MINI'
export type PrincipalType = 'CAMPUS_STUDENT' | 'GENERAL_USER' | string
export type RoleCode = 'STUDENT' | 'TEACHER' | 'ADMIN' | 'GENERAL_USER' | 'ACADEMIC_AFFAIRS' | string

/** 字段级校验错误：422 / 部分 4xx 响应中的 fieldErrors 项 */
export interface ApiFieldError {
  field: string
  message: string
}

// ---------------------------------------------------------------- 认证 / 账号

export interface LoginRequest {
  login: string
  password: string
  clientType: ClientType
  deviceId: string
}

export interface AuthUser {
  id: number
  login: string
  displayName: string
  role: RoleCode
  principalType: PrincipalType
  mustChangePassword: boolean
}

export interface LoginResponse {
  accessToken: string
  refreshToken: string
  expiresIn: number
  user: AuthUser
}

/** GET /me 返回；强制改密期间仍可访问 */
export interface MeView extends AuthUser {
  growthEnabled: boolean
}

export interface RefreshRequest {
  refreshToken: string
}

export interface LogoutRequest {
  refreshToken: string
}

export interface ChangePasswordRequest {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}

// ---------------------------------------------------------------- 训练授权

export type ConsentPurpose = 'PROFILE' | 'TRAINING' | 'NUTRITION' | 'LOCATION'

export interface ConsentView {
  purpose: ConsentPurpose | string
  label: string
  description: string
  status: string
  statusLabel: string
  version: string
  grantedAt: string | null
  withdrawnAt: string | null
}

export interface GrowthStatusView {
  enabled: boolean
  featureSwitchNote: string | null
  consents: ConsentView[]
  hasPublishedTest: boolean
  latestTestId: number | null
  latestBatchName: string | null
  latestTotal: string | number | null
  eligibilityCode: string | null
  eligibilityMessage: string | null
  growthModuleVisible: boolean
}

export interface GrantConsentRequest {
  version?: string
}

// ---------------------------------------------------------------- 计划 / 课次

export type PlanStatus = 'ACTIVE' | 'PAUSED' | 'FROZEN' | 'COMPLETED' | 'CANCELLED' | string
export type SessionStatus = 'SCHEDULED' | 'CANCELLED' | string
export type OutcomeCode = 'DONE' | 'PARTIAL' | 'SKIPPED' | 'ABORTED'

export interface AlternativeView {
  templateId: number | null
  code: string
  name: string
  durationMinutes: number
  intensityLow: number
  intensityHigh: number
  venue: string | null
  /** 后端为逗号分隔字符串；兼容数组形式 */
  equipment: string | string[] | null
}

export interface SessionLogView {
  id: number
  outcome: OutcomeCode | string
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
  /** 后端为数字（1~7），展示时统一由 date 推导星期，不直接展示该值 */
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
  venue: string | null
  equipment: string[]
  reason: string | null
  status: SessionStatus
  version: number
  alternatives: AlternativeView[]
  description: string | null
  instructions: string | null
  warmup: string | null
  cooldown: string | null
  stopTips: string | null
  source: string | null
  /** log != null 表示该课次已打卡 */
  log: SessionLogView | null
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
  status: PlanStatus
  statusLabel: string
  pauseReason: string | null
  pauseNote: string | null
  freezeReason: string | null
  freezeReasonText: string | null
  strategyVersion: string
  sourceRevision: string | number
  version: number
  confirmedAt: string | null
  sessions: SessionView[]
  editable: boolean
  editableNote: string | null
  notices: string[]
}

// ---------------------------------------------------------------- 打卡

export interface LogRequest {
  outcome: OutcomeCode
  actualMinutes?: number
  rpe?: number
  discomfort?: boolean
  reasonCode?: string
  expectedVersion?: number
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
  /** 兼容后端可能附带的顶层提示信息（如幂等提示） */
  message?: string
}

/** 本人打卡记录（只读，GET /student/growth/logs） */
export interface LogHistoryItem {
  logId: number
  sessionId: number
  planId: number
  date: string
  slot: string
  startTime: string | null
  name: string
  category: string | null
  outcome: OutcomeCode | string
  outcomeLabel: string | null
  actualMinutes: number | null
  rpe: number | null
  discomfort: boolean
  reasonCode: string | null
  loadUnits: number | null
  version: number
  updatedAt: string | null
  decisionCode: string | null
  decisionMessage: string | null
}
