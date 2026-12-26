export function formatDateTime(value?: string | null): string {
  if (!value) return '—'
  const normalized = value.replace('T', ' ')
  return normalized.length >= 16 ? normalized.slice(0, 16) : normalized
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
  APPROVED: '已通过',
  REJECTED: '已驳回',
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
  APPROVED: 'success',
  REJECTED: 'danger',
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
  TEST_ARCHIVED: '归档旧版',
  TEST_REVISION_CREATED: '创建更正修订',
  TEST_DRAFT_DELETE: '删除草稿',
  REPORT_GENERATED: '生成报告',
  EXEMPTION_APPLY: '申请免测',
  EXEMPTION_REAPPLY: '重新申请免测',
  EXEMPTION_APPROVE: '批准免测',
  EXEMPTION_REJECT: '驳回免测',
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
