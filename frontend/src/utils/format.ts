export function formatDateTime(value?: string | null): string {
  if (!value) return '—'
  const normalized = value.replace('T', ' ')
  return normalized.length >= 16 ? normalized.slice(0, 16) : normalized
}

/** 解析服务端 LocalDateTime 字符串（按本地时间，不引入时区库）；非法日期返回 null。 */
function parseLocalDateTime(value?: string | null): Date | null {
  if (!value) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(value.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = match[6] ? Number(match[6]) : 0
  const date = new Date(year, month - 1, day, hour, minute, second)
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hour ||
    date.getMinutes() !== minute ||
    date.getSeconds() !== second
  ) {
    return null
  }
  return date
}

/** 公告时间：刚刚 / x 分钟前 / x 小时前 / x 天前；空值或非法时间返回 —。 */
export function formatRelativeTime(value?: string | null, now: Date = new Date()): string {
  const date = parseLocalDateTime(value)
  if (!date) return '—'
  const diffMs = Math.max(0, now.getTime() - date.getTime())
  if (diffMs < 60_000) return '刚刚'
  if (diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)} 分钟前`
  if (diffMs < 86_400_000) return `${Math.floor(diffMs / 3_600_000)} 小时前`
  return `${Math.floor(diffMs / 86_400_000)} 天前`
}

/** 公告详情绝对时间：YYYY/MM/DD HH:mm:ss（本地时间）；空值或非法时间返回 —。 */
export function formatDateTimeSeconds(value?: string | null): string {
  const date = parseLocalDateTime(value)
  if (!date) return '—'
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

export function formatDate(value?: string | null): string {
  if (!value) return '—'
  return value.slice(0, 10)
}

export function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export function fixed(value: unknown, digits = 1): string {
  const n = toNumber(value)
  return n === null ? '—' : n.toFixed(digits)
}

export function trimNumber(value: unknown, maxDigits = 2): string {
  const n = toNumber(value)
  if (n === null) return '—'
  return n.toFixed(maxDigits).replace(/\.?0+$/, '')
}

/** 规则权重小数转百分比占比展示（0.4 → 40%，0.1667 → 16.67%）；空值或非法值返回 —。 */
export function formatWeightPercent(value: unknown, maxFractionDigits = 2): string {
  const n = toNumber(value)
  if (n === null) return '—'
  const factor = 10 ** maxFractionDigits
  const percent = Math.round(n * 100 * factor) / factor
  return `${trimNumber(percent, maxFractionDigits)}%`
}

export function formatScore(value: unknown): string {
  return fixed(value, 1)
}

export function formatSigned(value: unknown, digits = 1): string {
  const n = toNumber(value)
  if (n === null) return '—'
  const text = n.toFixed(digits)
  return n > 0 ? `+${text}` : text
}

export function formatRaw(value: unknown): string {
  const n = toNumber(value)
  if (n === null) return '—'
  const text = n.toFixed(2).replace(/\.?0+$/, '')
  return text.includes('.') ? text : `${text}.0`
}

export function intervalLabel(lower: number | null | undefined, upper: number | null | undefined, unit?: string): string {
  if (lower === null || lower === undefined) return '—'
  const left = trimNumber(lower, 2)
  const right = upper === null || upper === undefined ? '+∞' : trimNumber(upper, 2)
  return `[${left}, ${right})${unit ? ` ${unit}` : ''}`
}

export function fieldErrorMap(fieldErrors: { field: string; message: string }[] | undefined): Record<string, string> {
  const map: Record<string, string> = {}
  for (const item of fieldErrors || []) {
    if (!map[item.field]) map[item.field] = item.message
  }
  return map
}

export function firstFieldError(fieldErrors: { field: string; message: string }[] | undefined, field: string): string {
  return fieldErrors?.find((item) => item.field === field)?.message || ''
}

export const ROLE_LABELS: Record<string, string> = {
  STUDENT: '学生',
  TEACHER: '教师',
  ADMIN: '管理员',
  GENERAL_USER: '普通用户',
  ACADEMIC_AFFAIRS: '院系教务',
}

export const STATUS_LABELS: Record<string, string> = {
  DRAFT: '草稿',
  SCORED: '已评分',
  REVIEWED: '已复核',
  PUBLISHED: '已发布',
  ARCHIVED: '已归档',
  OPEN: '进行中',
  CLOSED: '已关闭',
  READY: '可导入',
  INVALID: '存在错误',
  COMMITTED: '已导入',
  EXPIRED: '已过期',
  PENDING: '待处理',
  PENDING_REVIEW: '待复核',
  APPROVED: '已通过',
  REJECTED: '已驳回',
  REFERRAL_ONLY: '仅转诊建议',
  ACCEPTED: '已受理',
  WITHDRAWN: '已撤回',
  CORRECTED: '已更正',
  COMPLETED: '已完成',
  FALLBACK: '模板回退',
  SUPERSEDED: '已被替代',
  ENABLED: '已启用',
  REGULAR: '常规',
  MAKEUP: '补测',
}

export const STATUS_TONES: Record<string, string> = {
  DRAFT: 'neutral',
  SCORED: 'info',
  REVIEWED: 'purple',
  PUBLISHED: 'success',
  ARCHIVED: 'neutral',
  OPEN: 'success',
  CLOSED: 'neutral',
  READY: 'success',
  INVALID: 'danger',
  COMMITTED: 'success',
  EXPIRED: 'neutral',
  PENDING: 'warning',
  PENDING_REVIEW: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
  REFERRAL_ONLY: 'danger',
  ACCEPTED: 'info',
  WITHDRAWN: 'neutral',
  CORRECTED: 'success',
  COMPLETED: 'success',
  FALLBACK: 'warning',
  SUPERSEDED: 'neutral',
  ENABLED: 'success',
  REGULAR: 'info',
  MAKEUP: 'purple',
}

export const FALLBACK_REASON_LABELS: Record<string, string> = {
  EXTERNAL_DISABLED: '外部模型默认关闭，已使用固定模板',
  AUTO_TEMPLATE_ON_REVIEW: '复核时尚未生成报告，自动采用固定模板',
  TIMEOUT: '模型调用超时，已回退固定模板',
  INVALID_JSON: '模型返回非 JSON，已回退固定模板',
  INVALID_SHAPE: '模型输出字段不符合约定，已回退固定模板',
  UNKNOWN_FACT: '模型引用未知事实编号，已回退固定模板',
  FACT_MISMATCH: '模型引用的事实与所选项目不一致，已回退固定模板',
  FACT_ORDER: '模型对优势与可关注项目的排序不正确，已回退固定模板',
  TIP_NOT_ALLOWED: '模型建议不在已审核白名单内，已回退固定模板',
  SUMMARY_INVALID: '模型摘要含数字或长度不合规，已回退固定模板',
  EXTERNAL_CONFIG_MISSING: '外部模型配置不完整，已回退固定模板',
  EMPTY_RESPONSE: '模型返回为空，已回退固定模板',
  HTTP_ERROR: '模型服务返回错误，已回退固定模板',
  NETWORK_ERROR: '模型服务网络异常，已回退固定模板',
  MODEL_ERROR: '模型调用异常，已回退固定模板',
  GENERATION_ERROR: '报告任务异常，已回退固定提示',
}

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  LOGIN: '登录',
  LOGOUT: '退出',
  USER_CREATE: '创建账号',
  USER_ENABLE: '启用账号',
  USER_DISABLE: '停用账号',
  CLASS_CREATE: '创建班级',
  CLASS_UPDATE: '更新班级',
  CLASS_STUDENT_ADD: '加入学生',
  CLASS_MEMBER_IMPORT: '批量导入班级学生',
  CLASS_STUDENT_REMOVE: '移除学生',
  CLASS_TEACHER_AUTHORIZE: '授权教师',
  CLASS_TEACHER_REVOKE: '撤销授权',
  ITEM_CREATE: '创建项目',
  ITEM_UPDATE: '更新项目',
  RULE_SET_CREATE: '创建规则草稿',
  RULE_SET_UPDATE: '更新规则草稿',
  RULE_SET_PUBLISH: '启用规则版本',
  RULE_SET_CLONE: '复制规则版本',
  BATCH_CREATE: '创建批次',
  BATCH_CLOSE: '关闭批次',
  BATCH_REOPEN: '重新开放批次',
  IMPORT_PREVIEW: 'CSV 预检',
  IMPORT_COMMIT: 'CSV 确认导入',
  TEST_CREATE: '创建体测草稿',
  TEST_RESULTS_UPDATE: '修改录入值',
  TEST_SCORED: '计算评分',
  TEST_REVIEWED: '复核通过',
  TEST_PUBLISHED: '发布成绩',
  SCORE_CONFIRMED: '确认成绩',
  SCORE_APPEAL_SUBMITTED: '提交成绩申诉',
  SCORE_APPEAL_WITHDRAWN: '撤回成绩申诉',
  SCORE_APPEAL_ACCEPTED: '受理成绩申诉',
  SCORE_APPEAL_REJECTED: '驳回成绩申诉',
  SCORE_APPEAL_CORRECTED: '成绩申诉办结',
  TEST_ARCHIVED: '归档旧版',
  TEST_REVISION_CREATED: '创建更正修订',
  TEST_DRAFT_DELETE: '删除草稿',
  REPORT_GENERATED: '生成报告',
  EXEMPTION_APPLY: '申请免测',
  EXEMPTION_REAPPLY: '重新申请免测',
  EXEMPTION_APPROVE: '批准免测',
  EXEMPTION_REJECT: '驳回免测',
  USER_PROFILE_UPDATE: '更新学生资料',
  USER_DISPLAY_NAME_UPDATE: '修改显示名',
  USER_PASSWORD_CHANGE: '修改登录密码',
  USER_PASSWORD_RESET: '管理员重置密码',
  ANNOUNCEMENT_CREATE: '创建系统公告',
  ANNOUNCEMENT_UPDATE: '编辑系统公告',
  ANNOUNCEMENT_PUBLISH: '发布系统公告',
  ANNOUNCEMENT_REVOKE: '撤回系统公告',
  ANNOUNCEMENT_DELETE: '删除系统公告草稿',
  ANNOUNCEMENT_RESTORE: '恢复系统公告',
  FEATURE_FLAG_CHANGE: '修改灰度开关',
  MODEL_ROUTE_SWITCH: '切换模型路由',
  ANALYTICS_OVERVIEW_VIEW: '查看全局分析总览',
  ANALYTICS_BATCH_VIEW: '查看批次分析',
  ANALYTICS_SMALL_SAMPLE_VIEW: '查看小样本统计',
  GROWTH_CLASS_SUMMARY_SMALL_GROUP_VIEW: '查看班级小样本汇总',
  GROWTH_ADJUST_APPLY: '调整课次安排',
  GROWTH_ADJUST_REQUEST: '提交人工调整申请',
  GROWTH_ADJUST_REVIEW: '审核调整申请',
  GROWTH_CONSENT_GRANT: '授权成长数据',
  GROWTH_CONSENT_WITHDRAW: '撤回成长授权',
  GROWTH_DISH_CREATE: '新增菜品',
  GROWTH_DISH_UPDATE: '更新菜品',
  GROWTH_LOG_SUBMIT: '提交训练打卡',
  GROWTH_OFFER_CREATE: '新增食堂供应',
  GROWTH_OFFER_UPDATE: '更新食堂供应',
  GROWTH_PLAN_CONFIRM: '确认提升计划',
  GROWTH_PLAN_FREEZE: '冻结提升计划',
  GROWTH_PLAN_PAUSE: '暂停提升计划',
  GROWTH_PLAN_RESUME: '恢复提升计划',
  GROWTH_PLAN_RESUME_REQUEST: '申请恢复计划',
  GROWTH_REVIEW_GENERATE: '生成周报解释',
  GROWTH_REVIEW_REVIEW: '复核周报解释',
  GROWTH_REVIEW_REVOKE: '撤回周报解释',
  GROWTH_SESSION_RESCHEDULE: '调整课次时间',
  GROWTH_TEMPLATE_CREATE: '创建运动模板',
  GROWTH_TEMPLATE_DISABLE: '停用运动模板',
  GROWTH_TEMPLATE_REVIEW: '复核运动模板',
  GROWTH_TEMPLATE_SUBMIT: '提交运动模板',
  GROWTH_TEMPLATE_UPDATE: '更新运动模板',
}

export function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] || action
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
