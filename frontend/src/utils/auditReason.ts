/**
 * 审计说明（audit_logs.reason）解析。
 *
 * 后端 reason 是自由文本（最长 500 字），但多数业务已约定成「键=值」列表：
 *  - 分号分隔：全角「；」为主，兼容半角「;」；
 *  - 若整段没有分号，再尝试用中文/英文逗号分隔（如「状态=FALLBACK，回退原因=GENERATION_ERROR」）；
 *  - 每个片段按第一个「=」切分键与值；
 *  - 键「reason」的值作为给人类看的风险说明单独提取，不进入字段列表。
 * 无法解析出任何「键=值」时退回原文（structured=false），由界面原样展示。
 */

export interface AuditReasonEntry {
  key: string
  label: string
  value: string
}

export interface ParsedAuditReason {
  /** 结构化的键值字段（不含 reason= 风险说明） */
  entries: AuditReasonEntry[]
  /** reason= 的人类可读风险说明；没有则为 null */
  riskText: string | null
  /** 是否触发小样本抑制（suppressed=true） */
  suppressed: boolean
  /** 原文（解析失败或空时使用） */
  raw: string | null
  /** 是否成功解析出结构化键值对 */
  structured: boolean
}

/** 常见审计字段的中文标签；未命中时回退显示原 key。 */
const KEY_LABELS: Record<string, string> = {
  角色: '操作角色',
  batchId: '批次',
  classId: '班级',
  ruleSetId: '规则版本',
  term: '学期',
  dimension: '聚合维度',
  groupCount: '分组数',
  suppressedGroupCount: '被抑制分组数',
  totalStudents: '学生总数',
  expected: '应测人数',
  tested: '已测人数',
  validPublished: '有效已发布',
  pendingMakeup: '待补测',
  suppressed: '是否抑制',
  reason: '风险说明',
  状态: '状态',
  回退原因: '回退原因',
  modelSource: '模型来源',
  strategyVersion: '策略版本',
  promptVersion: '提示词版本',
  provider: '模型渠道',
  modelVersion: '模型版本',
}

const EMPTY: ParsedAuditReason = {
  entries: [],
  riskText: null,
  suppressed: false,
  raw: null,
  structured: false,
}

function labelOf(key: string): string {
  return KEY_LABELS[key] || key
}

/** 把一行「key=value」拆成键值；无「=」时返回 null。 */
function splitPair(segment: string): { key: string; value: string } | null {
  const eq = segment.indexOf('=')
  if (eq <= 0) return null
  const key = segment.slice(0, eq).trim()
  if (!key) return null
  return { key, value: segment.slice(eq + 1).trim() }
}

/**
 * 生成审计说明的人类可读摘要，供首页时间线与审计表格共用：
 * 风险说明（reason=）> 原文 > 首个结构化字段；都没有则返回「—」。
 * 完整字段仍在审计详情抽屉中结构化展示，首页不 dump 原始技术参数。
 */
export function auditReasonSummary(reason: string | null | undefined): string {
  const p = parseAuditReason(reason)
  if (p.riskText) return p.riskText
  if (p.raw) return p.raw
  if (p.structured && p.entries.length > 0) {
    const first = p.entries[0]
    return `${first.label}：${first.value || '—'}`
  }
  return '—'
}

export function parseAuditReason(reason: string | null | undefined): ParsedAuditReason {
  if (!reason || reason.trim().length === 0) {
    return EMPTY
  }
  const text = reason.trim()
  // 优先按分号拆分；只有一段时再尝试按逗号拆分（兼容「状态=…，回退原因=…」）
  let parts = text.split(/[;；]/).map((s) => s.trim()).filter((s) => s.length > 0)
  if (parts.length <= 1) {
    parts = text.split(/[,，]/).map((s) => s.trim()).filter((s) => s.length > 0)
  }

  const entries: AuditReasonEntry[] = []
  let riskText: string | null = null
  let suppressed = false
  let structured = false

  for (const part of parts) {
    const pair = splitPair(part)
    if (!pair) continue
    structured = true
    if (pair.key === 'reason') {
      riskText = pair.value || null
      continue
    }
    if (pair.key === 'suppressed' && pair.value === 'true') {
      suppressed = true
    }
    entries.push({ key: pair.key, label: labelOf(pair.key), value: pair.value })
  }

  if (!structured) {
    return { ...EMPTY, raw: text }
  }
  return { entries, riskText, suppressed, raw: null, structured: true }
}
