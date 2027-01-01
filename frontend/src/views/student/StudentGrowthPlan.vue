<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowLeft, Calendar, Clock, EditPen, InfoFilled, RefreshRight, Warning } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import StatePanel from '@/components/StatePanel.vue'
import { ApiError } from '@/api/http'
import { getMyPrescription, type PrescriptionView } from '@/api/ext'
import {
  confirmPlan,
  getCurrentPlan,
  getGrowthLabels,
  getGrowthStatus,
  getProfile,
  listPlanCalendar,
  listPlanHistory,
  pausePlan,
  previewPlan,
  requestResume,
  rescheduleSession,
  submitAdjustment,
  submitSessionLog,
} from '@/api/growth'
import type {
  AlternativeView,
  GrowthLabels,
  LogResponse,
  PlanHistoryItem,
  PlanPreviewResponse,
  PlanView,
  ProfileResponse,
  SessionView,
} from '@/api/growth'
import { formatDateTime, formatScore, trimNumber } from '@/utils/format'
import { emitXiaoXiPetEvent } from '@/utils/xiaoXiPetBus'
import {
  GROWTH_STATUS_TONE,
  WEEKDAY_LABELS,
  addDays,
  addMinutesToDateTime,
  formatLocalDateTime,
  genIdempotencyKey,
  mondayOf,
  outcomeLabel,
  parseLocalDateTime,
  planStatusLabel,
  toApiDateTime,
  todayIso,
  toIsoDate,
} from '@/utils/growth'
import { useUnsavedChanges } from '@/composables/useUnsavedChanges'
import {
  PRESCRIPTION_PLAN_ACTIVE_NOTICE,
  PRESCRIPTION_PLAN_DEFAULT_MINUTES,
  PRESCRIPTION_PLAN_DEFAULT_SESSIONS,
  PRESCRIPTION_PLAN_DEFAULT_SLOT,
  PRESCRIPTION_PLAN_PREFILL_NOTICE,
  buildPrescriptionPlanPrefill,
  parsePrescriptionPlanId,
  prescriptionPlanBlockReason,
} from '@/utils/prescriptionPlanLink'

const route = useRoute()
const router = useRouter()

const loading = ref(true)
const error = ref('')
const errorCode = ref('')
const enabled = ref(true)
const statusNote = ref('')
const labels = ref<GrowthLabels | null>(null)
const plan = ref<PlanView | null>(null)
/** 用户在历史计划表中主动查看的计划 ID；为空时默认展示本周/最近计划。 */
const viewingPlanId = ref<number | null>(null)
const selectPlanLoading = ref<number | null>(null)
const history = ref<PlanHistoryItem[]>([])
const calendar = ref<SessionView[]>([])
const profile = ref<ProfileResponse | null>(null)

// ---------- 预览表单 ----------
const previewForm = reactive({
  focus: '',
  venue: 'TRACK',
  weekStart: '' as string,
  windows: [{ range: [] as string[] }],
  maxMinutes: 20,
  equipment: [] as string[],
  targetSessions: 2,
})
/** 每条时间区间的快捷时段预设：选择后自动填入推荐时间，仍可用时间区间选择器微调到秒。 */
const PERIOD_PRESETS = [
  { value: 'MORNING', label: '早上', start: '08:00:00', end: '09:00:00' },
  { value: 'NOON', label: '中午', start: '12:00:00', end: '13:00:00' },
  { value: 'EVENING', label: '晚上', start: '19:00:00', end: '20:00:00' },
] as const
const DEFAULT_TIME_RANGE: [string, string] = ['19:00:00', '20:00:00']
const previewLoading = ref(false)
const previewError = ref('')
const preview = ref<PlanPreviewResponse | null>(null)
const confirmLoading = ref(false)
const idempotencyKey = ref('')
const showPreviewForm = ref(false)
/** 预览条件区块：点击「查看预览条件」展开后滚动定位到此处。 */
const previewSectionRef = ref<HTMLElement | null>(null)
/** 一键生成后的预告结果区块：自动生成后滚动到此处，避免用户停在顶部误以为没有反应。 */
const previewResultRef = ref<HTMLElement | null>(null)
/** 处方草案安全预填状态：仅由服务端重新拉取并校验后的 APPROVED + 非 HIGH 记录写入。 */
const prescriptionPrefillApplied = ref(false)
const prescriptionPrefillError = ref('')
const prescriptionPrefillDetail = ref('')
const prescriptionPrefillFocusMissing = ref(false)
/** 处方自动带入的默认星期与时段，用于实际生成与之匹配的可用时间区间。 */
const prescriptionPrefillDays = ref<number[]>([])
const prescriptionPrefillSlot = ref(PRESCRIPTION_PLAN_DEFAULT_SLOT)
/** 已通过前端复验并用于本次预览/确认来源追溯的处方 ID；无效或未通过复核时保持 null。 */
const activePrescriptionId = ref<number | null>(null)
const prescriptionQueryPresent = computed(() => route.query.prescriptionId !== undefined)
/** 当前学生全部生效计划（ACTIVE/PAUSED）中最晚的周起始；新预览周必须不早于它，确认时不能与同周计划冲突。 */
const latestEffectiveWeekStart = computed(() => {
  const weeks: string[] = []
  const current = plan.value
  if (current?.weekStart && (current.status === 'ACTIVE' || current.status === 'PAUSED')) weeks.push(current.weekStart)
  for (const item of history.value) {
    if (item.weekStart && (item.status === 'ACTIVE' || item.status === 'PAUSED')) weeks.push(item.weekStart)
  }
  return weeks.sort().pop() || ''
})
const activePlanNotice = computed(() => {
  if (plan.value?.status !== 'ACTIVE') return ''
  if (prescriptionPrefillApplied.value) {
    return `当前已有生效中的训练计划（ACTIVE），系统不会覆盖已有计划；已自动选择最近可用的计划周（${previewForm.weekStart}）生成训练草案，请查看下方预览后确认。`
  }
  return PRESCRIPTION_PLAN_ACTIVE_NOTICE
})
/** 页面内「说明」统一使用 PageHelpTip（与右上角页面说明同款），以下为各说明的悬浮全文。 */
const prescriptionPrefillHelpContent = computed(() =>
  [PRESCRIPTION_PLAN_PREFILL_NOTICE, prescriptionPrefillDetail.value].filter(Boolean).join('\n'),
)
const planPrescriptionSourceId = computed(() => plan.value?.prescriptionSource?.prescriptionId || plan.value?.prescriptionId || null)
const planPrescriptionSourceHelp = computed(() => {
  const id = planPrescriptionSourceId.value
  if (!id) return ''
  const source = plan.value?.prescriptionSource
  const lines = [`训练指南来源：已审核训练指南 #${id}`]
  if (source?.reviewerName) {
    lines.push(`复核教师：${source.reviewerName}${source.reviewedAt ? ` · ${formatDateTime(source.reviewedAt)}` : ''}`)
  }
  if (source?.guideSummary) lines.push(source.guideSummary)
  if (source?.safetySummary) lines.push(`安全提示：${source.safetySummary}`)
  lines.push('来源已固化到计划与每次课次，打卡、周报与教师复查均可追溯。')
  return lines.join('\n')
})
const previewPrescriptionSourceId = computed(
  () => preview.value?.prescriptionSource?.prescriptionId || preview.value?.prescriptionId || null,
)
const previewPrescriptionSourceHelp = computed(() => {
  const id = previewPrescriptionSourceId.value
  if (!id) return ''
  const source = preview.value?.prescriptionSource
  const lines = [`已按训练指南 #${id} 生成预览`]
  if (source?.guideSummary) lines.push(source.guideSummary)
  if (source?.safetySummary) lines.push(`安全提示：${source.safetySummary}`)
  lines.push('运动类型、强度区间与安全提示已写入下列每次训练内容与注意事项；确认后会保存指南来源快照。')
  return lines.join('\n')
})
const currentWeekStart = computed(() => mondayOf(isoDateOf(new Date())))
const planWeekLabel = computed(() => {
  if (!plan.value) return ''
  if (plan.value.weekStart === currentWeekStart.value) return '本周计划'
  return plan.value.weekStart > currentWeekStart.value ? '未来周计划' : '历史计划'
})
/** 所选计划周（预览返回的周起始优先，否则取表单选择）已有生效中的计划时，后端禁止重复创建，前端同步禁用确认并说明原因。 */
const selectedPlanWeekStart = computed(() => preview.value?.weekStart || previewForm.weekStart)
const planBlocksNewConfirm = computed(() => {
  const current = plan.value
  if (!current || (current.status !== 'ACTIVE' && current.status !== 'PAUSED')) return false
  return !!selectedPlanWeekStart.value && current.weekStart === selectedPlanWeekStart.value
})
const existingPlanConfirmNotice = computed(() => {
  if (!planBlocksNewConfirm.value || !plan.value) return ''
  const label = plan.value.statusLabel || (plan.value.status === 'PAUSED' ? '已暂停' : '执行中')
  return `所选计划周（${selectedPlanWeekStart.value || plan.value.weekStart}）已有生效中的训练计划（${label}），系统不会重复创建或静默覆盖；确认会被拒绝（409）。可切换至其他计划周生成预览，或直接在现有计划中改期、暂停或申请调整。`
})
const PRESCRIPTION_STATE_LABELS: Record<string, string> = {
  DRAFT: '待提交教师复核',
  PENDING_REVIEW: '待教师复核',
  APPROVED: '已通过',
  REJECTED: '已驳回',
  REFERRAL_ONLY: '仅转诊建议',
}

const venueOptions = computed(() => Object.entries(labels.value?.venues || { TRACK: '田径场', GYM: '健身房', FIELD: '操场/空地', DORM: '宿舍/室内' }).map(([value, label]) => ({ value, label })))
const equipmentOptions = computed(() =>
  Object.entries(labels.value?.equipment || {})
    .filter(([value]) => value !== 'NONE')
    .map(([value, label]) => ({ value, label })),
)
const slotOptions = computed(() => Object.entries(labels.value?.slots || { MORNING: '上午', AFTERNOON: '下午', EVENING: '晚上' }).map(([value, label]) => ({ value, label })))

const focusOptions = computed(() => {
  const map = new Map<string, string>()
  const push = (code: string | null | undefined, name: string | null | undefined) => {
    if (code && name && !map.has(code)) map.set(code, name)
  }
  profile.value?.focusCandidates.forEach((e) => push(e.itemCode, e.itemName))
  profile.value?.strengthItems.forEach((e) => push(e.itemCode, e.itemName))
  profile.value?.dimensions.forEach((d) => d.evidences.forEach((e) => push(e.itemCode, e.itemName)))
  profile.value?.bodyDimensions.forEach((d) => d.evidences.forEach((e) => push(e.itemCode, e.itemName)))
  return Array.from(map.entries()).map(([value, label]) => ({ value, label }))
})

/** 清空处方派生预填，恢复页面默认的目标/时长，避免无效处方或越权链接留下任何参数。 */
function resetPrescriptionPrefillValues() {
  previewForm.focus = ''
  previewForm.venue = 'TRACK'
  previewForm.maxMinutes = PRESCRIPTION_PLAN_DEFAULT_MINUTES
  previewForm.targetSessions = PRESCRIPTION_PLAN_DEFAULT_SESSIONS
  prescriptionPrefillApplied.value = false
  prescriptionPrefillDetail.value = ''
  prescriptionPrefillFocusMissing.value = false
  prescriptionPrefillDays.value = []
  prescriptionPrefillSlot.value = PRESCRIPTION_PLAN_DEFAULT_SLOT
  activePrescriptionId.value = null
}

/**
 * 周计划页安全预填 + 一键生成计划草案：
 * 1) 仅从 query 读取 prescriptionId，重新调用现有学生端处方接口；
 * 2) 接口按当前会话校验处方关联体测记录归属，失败（403/404）时不预填；
 * 3) 只有 state=APPROVED 且 screeningLevel!==HIGH 且有草案时才预填关注项目/次数/时长，并按次数自动带入默认可用星期与晚上时段；
 * 4) 预填完成后由 loadAll 直接触发一次预览（携带 prescriptionId），仍不自动提交确认，最终需学生确认或调整。
 * 返回 true 表示已成功预填且具备自动触发预览的条件。
 */
async function loadPrescriptionPrefillFromRoute(): Promise<boolean> {
  const id = parsePrescriptionPlanId(route.query.prescriptionId)
  if (id === null) {
    resetPrescriptionPrefillValues()
    prescriptionPrefillError.value = '处方链接中的 prescriptionId 无效，未预填任何计划参数；请从处方页重新进入或手动填写。'
    return false
  }

  let prescription: PrescriptionView
  try {
    prescription = await getMyPrescription(id)
  } catch (e) {
    resetPrescriptionPrefillValues()
    if (e instanceof ApiError && (e.status === 403 || e.status === 404)) {
      prescriptionPrefillError.value = '该处方不存在或不属于当前学生，未预填任何计划参数；请从本人处方页重新进入。'
    } else {
      prescriptionPrefillError.value = '处方复核状态校验失败，未预填任何计划参数；请稍后重试或手动填写。'
    }
    return false
  }

  const block = prescriptionPlanBlockReason(prescription)
  if (block) {
    resetPrescriptionPrefillValues()
    if (block === 'HIGH') {
      prescriptionPrefillError.value = '该处方筛查结果为 HIGH（高风险），严禁用于预填训练计划；请先完成医学评估。'
    } else if (block === 'NO_DRAFT') {
      prescriptionPrefillError.value = '该处方缺少 FITT-VP 草案参数，无法预填；请手动选择关注项目并填写目标与时长。'
    } else {
      const stateLabel = PRESCRIPTION_STATE_LABELS[prescription.state] || prescription.state
      prescriptionPrefillError.value = `该处方当前为「${stateLabel}」，尚未通过教师复核，不能用于预填本周计划。`
    }
    return false
  }

  const prefill = buildPrescriptionPlanPrefill(
    prescription,
    focusOptions.value.map((option) => option.value),
  )
  previewForm.focus = prefill.focus
  previewForm.targetSessions = prefill.targetSessions
  previewForm.maxMinutes = prefill.maxMinutes
  // 默认场地设为「任意场地」，与自动带入的日期时间区间一起提高一键预览可行性；学生可在表单中调整。
  previewForm.venue = 'ANY'
  // 实际生成可用时间区间时使用与提示一致的默认星期与晚上时段，避免提示写周一/三/五、表单却是其他日期。
  prescriptionPrefillDays.value = [...prefill.days]
  prescriptionPrefillSlot.value = prefill.slot
  activePrescriptionId.value = id
  prescriptionPrefillApplied.value = true
  prescriptionPrefillFocusMissing.value = !prefill.focus

  const daysLabel = prefill.days.map((day) => WEEKDAY_LABELS[day]).join('、')
  const slotLabel = slotOptions.value.find((option) => option.value === prefill.slot)?.label || '晚上'
  if (prefill.focus) {
    const focusLabel = focusOptions.value.find((option) => option.value === prefill.focus)?.label || prefill.focus
    prescriptionPrefillDetail.value = `关注项目「${focusLabel}」、每周 ${prefill.targetSessions} 次、单次上限 ${prefill.maxMinutes} 分钟，参考可用时段「${daysLabel} ${slotLabel}」已自动带入日期时间区间；正在生成预览，可确认或调整条件后重新预览。`
    return true
  }
  if (prefill.focusRequested) {
    prescriptionPrefillDetail.value = `处方关注项目「${prefill.focusRequested}」不在当前可选项目列表中，已留空，请手动选择；已预填每周 ${prefill.targetSessions} 次、单次上限 ${prefill.maxMinutes} 分钟与参考可用时段「${daysLabel} ${slotLabel}」。`
  } else {
    prescriptionPrefillDetail.value = `处方未提供关注项目，已留空，请手动选择；已预填每周 ${prefill.targetSessions} 次、单次上限 ${prefill.maxMinutes} 分钟与参考可用时段「${daysLabel} ${slotLabel}」。`
  }
  return false
}

const focusReason = computed(() => {
  if (!profile.value || !previewForm.focus) return ''
  const ev = [...profile.value.focusCandidates, ...profile.value.strengthItems].find((e) => e.itemCode === previewForm.focus)
  if (!ev) return ''
  return `当前已发布成绩中「${ev.itemName}」为 ${trimNumber(ev.value, 2)} ${ev.unit}、得分 ${ev.points === null ? '—' : formatScore(ev.points)} 分。${profile.value.focusNote}`
})

const today = todayIso()
const canEditPlan = computed(() => plan.value?.editable === true)

function statusTone(status: string): 'success' | 'warning' | 'info' | 'danger' {
  const tone = GROWTH_STATUS_TONE[status] || 'neutral'
  if (tone === 'success') return 'success'
  if (tone === 'warning') return 'warning'
  if (tone === 'danger') return 'danger'
  return 'info'
}

const planStatusType = computed(() => statusTone(plan.value?.status || ''))

// ---------- 反馈弹窗 ----------
const logDialog = ref(false)
const logSession = ref<SessionView | null>(null)
const logSubmitting = ref(false)
const logError = ref('')
const logResult = ref<LogResponse | null>(null)
const adjustApplying = ref(false)
const logForm = reactive({
  outcome: 'DONE',
  actualMinutes: 15 as number | null,
  rpe: 4 as number | null,
  discomfort: false,
})

// ---------- 课次详情弹窗 ----------
const sessionDetailDialog = ref(false)
const sessionDetailSession = ref<SessionView | null>(null)

function openSessionDetail(s: SessionView) {
  sessionDetailSession.value = s
  sessionDetailDialog.value = true
}

// ---------- 改期弹窗 ----------
const rescheduleDialog = ref(false)
const rescheduleSessionTarget = ref<SessionView | null>(null)
const rescheduleSubmitting = ref(false)
const rescheduleError = ref('')
const rescheduleForm = reactive({ range: [] as string[] })

// ---------- 调整弹窗 ----------
const adjustDialog = ref(false)
const adjustSession = ref<SessionView | null>(null)
const adjustSubmitting = ref(false)
const adjustError = ref('')
const adjustForm = reactive({ type: 'REST', templateCode: '', note: '' })
const adjustInitial = reactive({ type: 'REST', templateCode: '', note: '' })

// 仅“手动调整”弹窗内存在未提交修改时拦截离开/刷新；保存成功、取消弹窗或打卡不改表单，不触发。
const adjustDraftDirty = computed(
  () =>
    adjustDialog.value &&
    adjustSession.value !== null &&
    (adjustForm.type !== adjustInitial.type ||
      adjustForm.templateCode !== adjustInitial.templateCode ||
      adjustForm.note !== adjustInitial.note),
)
useUnsavedChanges({
  isDirty: () => adjustDraftDirty.value,
  title: '有未保存的训练调整',
  message: '未保存的调整将丢失，是否放弃修改并离开？',
})

// ---------- 暂停 / 恢复 ----------
const pauseDialog = ref(false)
const pauseSubmitting = ref(false)
const pauseForm = reactive({ reasonCode: 'MANUAL', note: '' })
const resumeSubmitting = ref(false)

async function loadPlan() {
  plan.value = await getCurrentPlan(viewingPlanId.value ?? undefined)
}

function sortSessionsByDateTime(list: SessionView[]): SessionView[] {
  return list
    .slice()
    .sort((a, b) => (a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date)))
}

/**
 * 读取全部已生成计划的课次：按历史计划周范围分段请求日历接口（每段不超过后端 60 天上限），
 * 合并去重后按日期时间排序，供「完整训练计划」滚动区展示。
 */
async function loadCompleteCalendar(items: PlanHistoryItem[]): Promise<SessionView[]> {
  const weekStarts = Array.from(new Set(items.map((item) => item.weekStart).filter(Boolean))).sort()
  if (!weekStarts.length) return sortSessionsByDateTime(await listPlanCalendar())
  const chunks: string[][] = []
  let chunk: string[] = []
  for (const weekStart of weekStarts) {
    // 每个计划周最多可改期顺延到下周结束（weekStart + 13）；一个请求的总跨度不超过 60 天。
    if (chunk.length && addDays(weekStart, 13) > addDays(chunk[0], 60)) {
      chunks.push(chunk)
      chunk = []
    }
    chunk.push(weekStart)
  }
  if (chunk.length) chunks.push(chunk)
  try {
    const lists = await Promise.all(
      chunks.map((weeks) => listPlanCalendar(weeks[0], addDays(weeks[weeks.length - 1], 13))),
    )
    const deduped = new Map<number, SessionView>()
    lists.flat().forEach((session) => deduped.set(session.id, session))
    return sortSessionsByDateTime([...deduped.values()])
  } catch {
    // 扩展范围请求异常时退回默认日历范围，避免整个计划页加载失败。
    return sortSessionsByDateTime(await listPlanCalendar())
  }
}

/** 从历史计划列表查看指定计划详情，不覆盖或删除其他周计划。 */
async function selectPlan(item: PlanHistoryItem) {
  if (selectPlanLoading.value !== null) return
  selectPlanLoading.value = item.id
  try {
    const view = await getCurrentPlan(item.id)
    if (view) {
      plan.value = view
      viewingPlanId.value = view.id
    }
  } catch (e) {
    ElMessage.error(e instanceof ApiError ? e.message : '读取该训练计划失败，请稍后重试')
  } finally {
    selectPlanLoading.value = null
  }
}

// ---------- 日期时间区间辅助 ----------
function isoDateOf(date: Date): string {
  return toIsoDate(date)
}

function validateWeekStart(weekStart: string, now: Date): string {
  const date = parseLocalDateTime(`${weekStart} 00:00:00`)
  if (!date) return '请选择计划周起始日期'
  if (date.getDay() !== 1) return '计划周起始日期必须为周一'
  const currentMonday = mondayOf(isoDateOf(now))
  if (weekStart < currentMonday) return `计划周起始不能早于本周（${currentMonday}）`
  const maxWeek = addDays(currentMonday, 84)
  if (weekStart > maxWeek) return `计划周起始最多可选择未来 12 周内（至 ${maxWeek}）`
  const latestEffectiveWeek = latestEffectiveWeekStart.value
  if (latestEffectiveWeek && latestEffectiveWeek > weekStart) {
    return `所选周早于已生效计划的周起始（${latestEffectiveWeek}），请选择更晚的周`
  }
  return ''
}

function disabledWeekStart(date: Date): boolean {
  if (date.getDay() !== 1) return true
  const iso = isoDateOf(date)
  const currentMonday = mondayOf(isoDateOf(new Date()))
  return iso < currentMonday || iso > addDays(currentMonday, 84)
}

function futurePreviewWindows(weekStart: string, now: Date, count: number): string[][] {
  const today = isoDateOf(now)
  const preferredOffsets = [1, 3, 5, 6, 0, 2, 4]
  const allOffsets = [0, 1, 2, 3, 4, 5, 6]
  const seen = new Set<number>()
  const ordered: number[] = []
  for (const offset of [...preferredOffsets, ...allOffsets]) {
    if (!seen.has(offset)) {
      seen.add(offset)
      ordered.push(offset)
    }
  }
  const result: string[][] = []
  for (const offset of ordered) {
    if (result.length >= count) break
    const date = addDays(weekStart, offset)
    if (date < today) continue
    const start = parseLocalDateTime(`${date} 19:00:00`)
    if (!start || start.getTime() <= now.getTime()) continue
    const end = new Date(start.getTime() + 60 * 60 * 1000)
    result.push([formatLocalDateTime(start), formatLocalDateTime(end)])
  }
  result.sort((a, b) => a[0].localeCompare(b[0]))
  return result
}

/** 按处方默认星期与时段生成可用时间区间（周一=1 … 周日=7），跳过已过去的时段。 */
function prescribedPreviewWindows(weekStart: string, now: Date, count: number, days: number[], slot: string): string[][] {
  const preset = PERIOD_PRESETS.find((item) => item.value === slot) || PERIOD_PRESETS.find((item) => item.value === 'EVENING')!
  const today = isoDateOf(now)
  const orderedDays = Array.from(new Set(days.filter((day) => Number.isInteger(day) && day >= 1 && day <= 7))).sort((a, b) => a - b)
  const result: string[][] = []
  for (const day of orderedDays) {
    if (result.length >= count) break
    const date = addDays(weekStart, day - 1)
    if (date < today) continue
    const start = parseLocalDateTime(`${date} ${preset.start}`)
    if (!start || start.getTime() <= now.getTime()) continue
    const end = new Date(start.getTime() + 60 * 60 * 1000)
    result.push([formatLocalDateTime(start), formatLocalDateTime(end)])
  }
  result.sort((a, b) => a[0].localeCompare(b[0]))
  return result
}

/**
 * 重置预览排期默认值：
 * 1) 从全部生效计划（本周及未来周）的最晚周起算，自动选择其后第一个可用周，避免早于生效计划被后端拒绝或同周确认 409；
 * 2) 处方一键生成时按指南带入的默认星期与晚上时段生成区间，普通手动预览沿用默认错峰间隔。
 */
function resetPreviewScheduleDefaults() {
  const now = new Date()
  const currentMonday = mondayOf(isoDateOf(now))
  const count = Math.max(1, Math.min(7, previewForm.targetSessions || 2))
  const latestEffectiveWeek = latestEffectiveWeekStart.value
  let weekStart = currentMonday
  if (latestEffectiveWeek && latestEffectiveWeek >= currentMonday) {
    weekStart = addDays(latestEffectiveWeek, 7)
  }
  const preferDays = prescriptionPrefillApplied.value && prescriptionPrefillDays.value.length ? prescriptionPrefillDays.value : null
  const slot = prescriptionPrefillSlot.value || PRESCRIPTION_PLAN_DEFAULT_SLOT
  const buildWindows = (ws: string) =>
    preferDays ? prescribedPreviewWindows(ws, now, count, preferDays, slot) : futurePreviewWindows(ws, now, count)
  let windows = buildWindows(weekStart)
  if (windows.length < count) {
    const nextWeek = addDays(weekStart, 7)
    const nextWindows = buildWindows(nextWeek)
    if (nextWindows.length >= count) {
      weekStart = nextWeek
      windows = nextWindows
    }
  }
  previewForm.weekStart = weekStart
  previewForm.windows = (windows.length ? windows : [[]])
    .map((range) => ({ range: range.length === 2 ? [...range] : [] }))
}

function normalizeTimeValue(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : ''
  const match = text.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/)
  if (!match) return ''
  const hh = match[1].padStart(2, '0')
  const mm = match[2]
  const ss = match[3] || '00'
  return `${hh}:${mm}:${ss}`
}

/** 读取某一行区间的时间部分（HH:mm:ss）；行未填写时返回空数组。 */
function windowTimes(index: number): string[] {
  const range = previewForm.windows[index]?.range
  if (!range || range.length !== 2 || !range[0] || !range[1]) return []
  const start = normalizeTimeValue(range[0].slice(11))
  const end = normalizeTimeValue(range[1].slice(11))
  return start && end ? [start, end] : []
}

function windowDateValue(index: number): string {
  const range = previewForm.windows[index]?.range
  if (!range || !range[0]) return ''
  return range[0].slice(0, 10)
}

/** 选择周几后，日期自动跳动到该周起始对应的那一天，并保留当前时间。 */
function windowWeekday(index: number): number | null {
  const date = windowDateValue(index)
  if (!date || !previewForm.weekStart) return null
  const offset = [0, 1, 2, 3, 4, 5, 6].find((idx) => addDays(previewForm.weekStart, idx) === date)
  return offset === undefined ? null : offset
}

function windowPeriod(index: number): string {
  const times = windowTimes(index)
  const preset = PERIOD_PRESETS.find((p) => p.start === times[0] && p.end === times[1])
  return preset?.value || ''
}

function invalidatePreviewOnScheduleEdit() {
  preview.value = null
  previewError.value = ''
}

function setWindowDate(index: number, date: string | null) {
  if (!date || !previewForm.windows[index]) return
  const times = windowTimes(index)
  const [start, end] = times.length === 2 ? times : DEFAULT_TIME_RANGE
  previewForm.windows[index].range = [`${date} ${start}`, `${date} ${end}`]
  invalidatePreviewOnScheduleEdit()
}

function setWindowWeekday(index: number, offset: number | null) {
  if (offset === null || offset === undefined || !previewForm.weekStart) return
  setWindowDate(index, addDays(previewForm.weekStart, offset))
}

function setWindowTimes(index: number, value: string[] | null) {
  if (!Array.isArray(value) || value.length !== 2 || !previewForm.windows[index]) return
  const start = normalizeTimeValue(value[0])
  const end = normalizeTimeValue(value[1])
  if (!start || !end) return
  const date = windowDateValue(index) || previewForm.weekStart
  if (!date) return
  previewForm.windows[index].range = [`${date} ${start}`, `${date} ${end}`]
  invalidatePreviewOnScheduleEdit()
}

function applyWindowPeriod(index: number, period: string) {
  const preset = PERIOD_PRESETS.find((p) => p.value === period)
  if (preset) setWindowTimes(index, [preset.start, preset.end])
}

function disabledWindowDate(date: Date): boolean {
  if (!previewForm.weekStart) return false
  const iso = isoDateOf(date)
  return iso < previewForm.weekStart || iso > addDays(previewForm.weekStart, 6)
}

function onWeekStartChange(value: string) {
  preview.value = null
  previewError.value = ''
  const now = new Date()
  if (!value || validateWeekStart(value, now)) {
    previewForm.windows = [{ range: [] }]
    return
  }
  const count = Math.max(1, Math.min(7, previewForm.targetSessions || 2))
  const windows = futurePreviewWindows(value, now, count)
  previewForm.windows = (windows.length ? windows : [[]]).map((range) => ({
    range: range.length === 2 ? [...range] : [],
  }))
}

function addPreviewWindow() {
  if (previewForm.windows.length >= 7) return
  const weekStart = previewForm.weekStart || mondayOf(isoDateOf(new Date()))
  const used = new Set<number>()
  for (let i = 0; i < previewForm.windows.length; i += 1) {
    const weekday = windowWeekday(i)
    if (weekday !== null) used.add(weekday)
  }
  const offset = [1, 3, 5, 6, 0, 2, 4].find((candidate) => !used.has(candidate)) ?? 0
  const date = addDays(weekStart, offset)
  previewForm.windows.push({
    range: [`${date} ${DEFAULT_TIME_RANGE[0]}`, `${date} ${DEFAULT_TIME_RANGE[1]}`],
  })
  invalidatePreviewOnScheduleEdit()
}

function removePreviewWindow(index: number) {
  if (previewForm.windows.length <= 1) return
  previewForm.windows.splice(index, 1)
  invalidatePreviewOnScheduleEdit()
}

function validatePreviewSchedule(now: Date): string {
  if (!previewForm.weekStart) return '请选择计划周起始日期'
  const weekError = validateWeekStart(previewForm.weekStart, now)
  if (weekError) return weekError
  if (!previewForm.windows.length) return '请至少添加一个可用时间区间'
  if (previewForm.windows.length > 7) return '最多可选择 7 个可用时间区间'
  const weekEnd = addDays(previewForm.weekStart, 6)
  const occupiedSlots = new Set<string>()
  const accepted: Array<[number, number]> = []
  for (let i = 0; i < previewForm.windows.length; i += 1) {
    const range = previewForm.windows[i].range
    if (!range || range.length !== 2 || !range[0] || !range[1]) {
      return `第 ${i + 1} 个时间区间：请选择完整的开始与结束日期时间`
    }
    const start = parseLocalDateTime(range[0])
    const end = parseLocalDateTime(range[1])
    if (!start || !end) return `第 ${i + 1} 个时间区间：日期时间格式应为 YYYY-MM-DD HH:mm:ss`
    if (start.getTime() >= end.getTime()) return `第 ${i + 1} 个时间区间：结束时间必须晚于开始时间`
    const minutes = (end.getTime() - start.getTime()) / 60000
    if (minutes < 15) return `第 ${i + 1} 个时间区间：每个区间至少 15 分钟`
    if (minutes > 12 * 60) return `第 ${i + 1} 个时间区间：每个区间最长 12 小时`
    if (range[0].slice(0, 10) < previewForm.weekStart || range[1].slice(0, 10) > weekEnd) {
      return `第 ${i + 1} 个时间区间：必须完全位于所选计划周内（${previewForm.weekStart} 至 ${weekEnd}）`
    }
    if (start.getTime() < now.getTime()) return `第 ${i + 1} 个时间区间：开始时间不能早于当前时间`
    const hour = Number(range[0].slice(11, 13))
    const slot = hour < 12 ? 'MORNING' : hour < 18 ? 'AFTERNOON' : 'EVENING'
    const slotKey = `${range[0].slice(0, 10)}|${slot}`
    if (occupiedSlots.has(slotKey)) {
      return `第 ${i + 1} 个时间区间：同一天同一时段（上午/下午/晚上）只能选择一个时间区间`
    }
    if (accepted.some(([startMs, endMs]) => start.getTime() < endMs && end.getTime() > startMs)) {
      return `第 ${i + 1} 个时间区间：不能与其他时间区间重叠`
    }
    occupiedSlots.add(slotKey)
    accepted.push([start.getTime(), end.getTime()])
  }
  return ''
}

async function loadAll() {
  loading.value = true
  error.value = ''
  errorCode.value = ''
  preview.value = null
  previewError.value = ''
  prescriptionPrefillApplied.value = false
  prescriptionPrefillError.value = ''
  prescriptionPrefillDetail.value = ''
  prescriptionPrefillFocusMissing.value = false
  prescriptionPrefillDays.value = []
  prescriptionPrefillSlot.value = PRESCRIPTION_PLAN_DEFAULT_SLOT
  activePrescriptionId.value = null
  viewingPlanId.value = null
  let scrollAfterLoad: 'result' | 'form' | null = null
  try {
    const status = await getGrowthStatus()
    enabled.value = status.enabled
    statusNote.value = status.featureSwitchNote
    if (!status.enabled) return
    labels.value = await getGrowthLabels()
    const training = status.consents.find((c) => c.purpose === 'TRAINING')
    const profileConsent = status.consents.find((c) => c.purpose === 'PROFILE')
    if (!training || training.status !== 'ACTIVE') {
      error.value = '尚未开启「训练安排」用途授权。授权后才能预览与确认训练计划。'
      errorCode.value = 'CONSENT_REQUIRED'
      plan.value = null
      return
    }
    plan.value = await getCurrentPlan()
    history.value = await listPlanHistory()
    calendar.value = await loadCompleteCalendar(history.value)
    if (profileConsent && profileConsent.status === 'ACTIVE') {
      try {
        profile.value = await getProfile(null)
      } catch {
        profile.value = null
      }
    }
    let shouldAutoPreviewFromPrescription = false
    if (prescriptionQueryPresent.value) {
      shouldAutoPreviewFromPrescription = await loadPrescriptionPrefillFromRoute()
    }
    resetPreviewScheduleDefaults()
    const autoDraftFromPrescription = prescriptionQueryPresent.value && prescriptionPrefillApplied.value
    if (!plan.value || autoDraftFromPrescription) {
      showPreviewForm.value = true
      // 带处方链接时只使用服务端校验后的预填值；若关注项目不可用则保持空白，绝不回退到画像默认项。
      if (!prescriptionQueryPresent.value && profile.value?.focusCandidates.length) {
        previewForm.focus = previewForm.focus || profile.value.focusCandidates[0].itemCode
      }
    } else {
      showPreviewForm.value = false
    }
    if (shouldAutoPreviewFromPrescription && previewForm.focus) {
      await runPreview()
      // 等 loading 结束、预览卡片渲染后再滚动；页面顶部仍是已有计划，需直接定位到本次草案或错误提示。
      scrollAfterLoad = preview.value ? 'result' : 'form'
    }
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '计划数据加载失败，请稍后重试'
  } finally {
    loading.value = false
    if (scrollAfterLoad) {
      await nextTick()
      const target = scrollAfterLoad === 'result' ? previewResultRef.value : previewSectionRef.value
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }
  }
}

async function runPreview() {
  if (!previewForm.focus) {
    previewError.value = '请选择关注项目'
    return
  }
  const scheduleError = validatePreviewSchedule(new Date())
  if (scheduleError) {
    previewError.value = scheduleError
    return
  }
  previewLoading.value = true
  previewError.value = ''
  preview.value = null
  try {
    const availabilityWindows = previewForm.windows.map((item) => ({
      startAt: toApiDateTime(item.range[0]),
      endAt: toApiDateTime(item.range[1]),
    }))
    preview.value = await previewPlan({
      focus: previewForm.focus,
      venue: previewForm.venue,
      weekStart: previewForm.weekStart,
      availabilityWindows,
      maxMinutes: previewForm.maxMinutes,
      equipment: previewForm.equipment,
      targetSessions: previewForm.targetSessions,
      prescriptionId:
        prescriptionPrefillApplied.value && activePrescriptionId.value !== null
          ? activePrescriptionId.value
          : undefined,
    })
    idempotencyKey.value = genIdempotencyKey()
  } catch (e) {
    previewError.value = e instanceof ApiError ? e.message : '生成预览失败，请稍后重试'
  } finally {
    previewLoading.value = false
  }
}

async function onConfirm() {
  if (!preview.value || confirmLoading.value) return
  if (planBlocksNewConfirm.value) {
    previewError.value = existingPlanConfirmNotice.value
    return
  }
  confirmLoading.value = true
  previewError.value = ''
  try {
    if (!idempotencyKey.value) idempotencyKey.value = genIdempotencyKey()
    const created = await confirmPlan({ previewId: preview.value.previewId, idempotencyKey: idempotencyKey.value })
    ElMessage.success(`计划已确认，已生成训练安排（周起始 ${created.weekStart}）`)
    plan.value = created
    viewingPlanId.value = created.id
    preview.value = null
    showPreviewForm.value = false
    history.value = await listPlanHistory()
    calendar.value = await loadCompleteCalendar(history.value)
    const notices = created.notices || []
    if (notices.length) ElMessage.info(notices[0])
  } catch (e) {
    const message = e instanceof ApiError ? e.message : '确认计划失败，请稍后重试'
    previewError.value = message
    if (e instanceof ApiError && e.status === 409) {
      // 409 不能调用 loadAll()：它会清空 previewError 并收起表单，导致用户以为“确认成功但没显示计划”。
      ElMessage.error(message)
      if (e.code === 'PLAN_ALREADY_EXISTS') {
        await refreshPlanData()
        previewError.value = message
      } else {
        await refreshPlanData()
        preview.value = null
        previewError.value = message
      }
    }
  } finally {
    confirmLoading.value = false
  }
}

async function refreshPlanData() {
  await loadPlan()
  history.value = await listPlanHistory()
  calendar.value = await loadCompleteCalendar(history.value)
}

// ---------- 打卡反馈 ----------
function openLog(session: SessionView) {
  logSession.value = session
  logResult.value = null
  logError.value = ''
  logForm.outcome = session.log?.outcome === 'PARTIAL' ? 'PARTIAL' : 'DONE'
  logForm.actualMinutes = session.log?.actualMinutes ?? session.durationMinutes
  logForm.rpe = session.log?.rpe ?? Math.min(10, Math.max(1, Math.round((session.intensityLow + session.intensityHigh) / 2)))
  logForm.discomfort = session.log?.discomfort ?? false
  logDialog.value = true
}

async function submitLog() {
  if (!logSession.value || logSubmitting.value) return
  const needsMetrics = logForm.outcome === 'DONE' || logForm.outcome === 'PARTIAL' || logForm.outcome === 'ABORTED'
  if (needsMetrics) {
    if (!logForm.actualMinutes || logForm.actualMinutes < 1 || logForm.actualMinutes > 600) {
      logError.value = '请填写 1–600 之间的实际训练分钟数'
      return
    }
    if (logForm.rpe === null || logForm.rpe < 0 || logForm.rpe > 10) {
      logError.value = '请填写 0–10 之间的主观疲劳（RPE）'
      return
    }
  }
  logSubmitting.value = true
  logError.value = ''
  try {
    logResult.value = await submitSessionLog(logSession.value.id, {
      outcome: logForm.outcome,
      actualMinutes: logForm.outcome === 'SKIPPED' ? null : logForm.actualMinutes,
      rpe: logForm.outcome === 'SKIPPED' ? null : logForm.rpe,
      discomfort: logForm.discomfort,
      expectedVersion: logSession.value.log ? logSession.value.log.version : null,
    })
    // 最小桌宠反馈钩子：完成/部分完成打卡 → happy；高负荷或不适 → exhausted 恢复提醒。
    const singleLoad = (logForm.actualMinutes || 0) * (logForm.rpe ?? 0)
    if (logForm.discomfort) {
      emitXiaoXiPetEvent({
        type: 'heavy-load',
        message: '这次打卡记录了身体不适，先暂停高强度训练，好好休息～',
      })
    } else if (logForm.outcome === 'DONE' || logForm.outcome === 'PARTIAL') {
      if (singleLoad >= 600) emitXiaoXiPetEvent({ type: 'heavy-load' })
      else emitXiaoXiPetEvent({ type: 'check-in-done' })
    }
    await refreshPlanData()
  } catch (e) {
    logError.value = e instanceof ApiError ? e.message : '提交反馈失败，请稍后重试'
  } finally {
    logSubmitting.value = false
  }
}

async function applyLighter(candidate: AlternativeView) {
  if (!plan.value || !logSession.value || adjustApplying.value) return
  adjustApplying.value = true
  logError.value = ''
  try {
    await submitAdjustment(plan.value.id, {
      type: 'LIGHTER',
      sessionId: logSession.value.id,
      templateCode: candidate.code,
      note: '完成反馈后确认采用系统给出的较轻替代',
    })
    ElMessage.success(`已改为较轻替代：${candidate.name}`)
    logDialog.value = false
    await refreshPlanData()
  } catch (e) {
    logError.value = e instanceof ApiError ? e.message : '采用替代失败，请稍后重试'
  } finally {
    adjustApplying.value = false
  }
}

async function applyAdjustFromLog(type: 'REST' | 'MANUAL') {
  if (!plan.value || !logSession.value || adjustApplying.value) return
  adjustApplying.value = true
  logError.value = ''
  try {
    await submitAdjustment(plan.value.id, {
      type,
      sessionId: logSession.value.id,
      note: type === 'REST' ? '完成反馈后选择休息，取消本次课次' : '完成反馈后申请教师人工调整',
    })
    ElMessage.success(type === 'REST' ? '已取消本次课次，改为休息' : '人工调整申请已提交，等待教师审核')
    logDialog.value = false
    await refreshPlanData()
  } catch (e) {
    logError.value = e instanceof ApiError ? e.message : '提交调整失败，请稍后重试'
  } finally {
    adjustApplying.value = false
  }
}

// ---------- 改期 ----------
function endTimeOf(date: string | null | undefined, startTime: string | null | undefined, durationMinutes: number | null | undefined): string {
  if (!date || !startTime || !durationMinutes) return ''
  const full = addMinutesToDateTime(`${date} ${startTime}`, durationMinutes)
  return full ? full.slice(11, 19) : ''
}

function openReschedule(session: SessionView) {
  rescheduleSessionTarget.value = session
  const start = parseLocalDateTime(`${session.date} ${session.startTime}`)
  if (start) {
    const end = new Date(start.getTime() + session.durationMinutes * 60 * 1000)
    rescheduleForm.range = [formatLocalDateTime(start), formatLocalDateTime(end)]
  } else {
    rescheduleForm.range = []
  }
  rescheduleError.value = ''
  rescheduleDialog.value = true
}

async function submitReschedule() {
  const target = rescheduleSessionTarget.value
  if (!target || rescheduleSubmitting.value) return
  if (!rescheduleForm.range || rescheduleForm.range.length !== 2) {
    rescheduleError.value = '请选择新的开始与结束日期时间'
    return
  }
  const start = parseLocalDateTime(rescheduleForm.range[0])
  const end = parseLocalDateTime(rescheduleForm.range[1])
  if (!start || !end) {
    rescheduleError.value = '日期时间格式应为 YYYY-MM-DD HH:mm:ss'
    return
  }
  if (start.getTime() >= end.getTime()) {
    rescheduleError.value = '结束时间必须晚于开始时间'
    return
  }
  const minutes = (end.getTime() - start.getTime()) / 60000
  if (minutes < target.durationMinutes) {
    rescheduleError.value = `时间区间至少需覆盖本次训练时长（${target.durationMinutes} 分钟）`
    return
  }
  if (minutes > 12 * 60) {
    rescheduleError.value = '单个时间区间最长 12 小时'
    return
  }
  const now = new Date()
  if (start.getTime() <= now.getTime()) {
    rescheduleError.value = '改期时间必须晚于当前时间'
    return
  }
  if (plan.value && rescheduleForm.range[0].slice(0, 10) > addDays(plan.value.weekStart, 13)) {
    rescheduleError.value = `改期日期最多顺延到下周结束（${addDays(plan.value.weekStart, 13)}）`
    return
  }
  rescheduleSubmitting.value = true
  rescheduleError.value = ''
  try {
    await rescheduleSession(target.id, {
      startAt: toApiDateTime(rescheduleForm.range[0]),
      endAt: toApiDateTime(rescheduleForm.range[1]),
    })
    ElMessage.success('已改期')
    rescheduleDialog.value = false
    await refreshPlanData()
  } catch (e) {
    rescheduleError.value = e instanceof ApiError ? e.message : '改期失败，请稍后重试'
  } finally {
    rescheduleSubmitting.value = false
  }
}

// ---------- 手动调整 ----------
function openAdjust(session: SessionView, type: 'LIGHTER' | 'REST' | 'MANUAL') {
  adjustSession.value = session
  adjustForm.type = type
  adjustForm.templateCode = session.alternatives.length ? session.alternatives[0].code : ''
  adjustForm.note = ''
  adjustInitial.type = adjustForm.type
  adjustInitial.templateCode = adjustForm.templateCode
  adjustInitial.note = ''
  adjustError.value = ''
  adjustDialog.value = true
}

async function submitAdjust() {
  if (!plan.value || !adjustSession.value || adjustSubmitting.value) return
  if (adjustForm.type === 'LIGHTER' && !adjustForm.templateCode) {
    adjustError.value = '当前课次没有已审核的较轻替代模板，可选择休息或申请人工调整'
    return
  }
  adjustSubmitting.value = true
  adjustError.value = ''
  try {
    const result = await submitAdjustment(plan.value.id, {
      type: adjustForm.type,
      sessionId: adjustSession.value.id,
      templateCode: adjustForm.type === 'LIGHTER' ? adjustForm.templateCode : null,
      note: adjustForm.note || null,
    })
    ElMessage.success(result.status === 'PENDING' ? '人工调整申请已提交，等待教师审核' : '调整已生效')
    adjustDialog.value = false
    await refreshPlanData()
  } catch (e) {
    adjustError.value = e instanceof ApiError ? e.message : '调整失败，请稍后重试'
  } finally {
    adjustSubmitting.value = false
  }
}

// ---------- 暂停 / 恢复 ----------
function openPause() {
  pauseForm.reasonCode = 'MANUAL'
  pauseForm.note = ''
  pauseDialog.value = true
}

async function submitPause() {
  if (!plan.value || pauseSubmitting.value) return
  pauseSubmitting.value = true
  try {
    await pausePlan(plan.value.id, {
      reasonCode: pauseForm.reasonCode,
      note: pauseForm.note || undefined,
      expectedLockVersion: plan.value.version,
    })
    ElMessage.success('计划已暂停，恢复前不能继续打卡')
    pauseDialog.value = false
    await refreshPlanData()
  } catch (e) {
    ElMessage.error(e instanceof ApiError ? e.message : '暂停失败，请稍后重试')
  } finally {
    pauseSubmitting.value = false
  }
}

async function onResumeRequest() {
  if (!plan.value || resumeSubmitting.value) return
  try {
    await ElMessageBox.confirm(
      '恢复申请会提交给任课教师确认；确认前计划保持暂停，系统不会自动恢复或自动加大强度。',
      '申请恢复训练计划',
      { confirmButtonText: '提交申请', cancelButtonText: '取消', type: 'info' },
    )
  } catch {
    return
  }
  resumeSubmitting.value = true
  try {
    const adj = await requestResume(plan.value.id, '学生申请恢复计划')
    if (adj.status === 'APPROVED') {
      ElMessage.success('计划已恢复')
    } else {
      ElMessage.success('恢复申请已提交，等待教师确认')
    }
    await refreshPlanData()
  } catch (e) {
    ElMessage.error(e instanceof ApiError ? e.message : '申请恢复失败，请稍后重试')
  } finally {
    resumeSubmitting.value = false
  }
}

function openReplan() {
  preview.value = null
  previewError.value = ''
  showPreviewForm.value = true
  if (!previewForm.focus && focusOptions.value.length) previewForm.focus = focusOptions.value[0].value
}

/** 展开时切换为灰色激活态并滚动到表单；再次点击激活按钮则收起预览条件。 */
async function togglePreviewConditions() {
  if (showPreviewForm.value) {
    showPreviewForm.value = false
    return
  }
  showPreviewForm.value = true
  await nextTick()
  previewSectionRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function sessionStatusLabel(s: SessionView): string {
  if (s.status === 'CANCELLED') return '已取消'
  if (s.log) return outcomeLabel(s.log.outcome)
  return '待完成'
}

function sessionStatusType(s: SessionView): 'success' | 'warning' | 'info' | 'danger' {
  if (s.status === 'CANCELLED') return 'info'
  if (!s.log) return 'info'
  if (s.log.outcome === 'DONE') return 'success'
  if (s.log.outcome === 'PARTIAL') return 'warning'
  return 'danger'
}

const decisionTone = computed(() => {
  const d = logResult.value?.decisionCode
  if (d === 'PAUSE_DISCOMFORT' || d === 'PAUSE_ABORTED') return 'danger'
  if (d === 'EASE_WITH_ALTERNATIVE' || d === 'REQUEST_MANUAL') return 'warning'
  return 'success'
})

onMounted(loadAll)
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="学生端 · 综合提升"
      title="我的训练计划"
      description="先预览、再确认：系统只在教师审核通过的模板与你的可用时段里排课，确认后固化快照；下架或成绩更正只会冻结计划，不会自动加量或更换动作。"
    >
      <template #actions>
        <el-button plain :icon="ArrowLeft" @click="router.push('/student/growth')">返回工作台</el-button>
        <el-button :icon="RefreshRight" :loading="loading" @click="loadAll">刷新</el-button>
      </template>
    </PageHeader>

    <StatePanel v-if="loading" type="loading" title="正在读取训练计划" description="正在查询本周计划、历史与日历。" />
    <StatePanel v-else-if="error" type="error" title="计划暂时无法查看" :description="error"
      :retry-text="errorCode === 'CONSENT_REQUIRED' ? '去授权设置' : '重新加载'"
      @retry="errorCode === 'CONSENT_REQUIRED' ? router.push('/student/growth/consents') : loadAll()" />
    <StatePanel v-else-if="!enabled" type="empty" title="综合提升平台当前未启用" :description="statusNote" />

    <template v-else>
      <div
        v-if="activePlanNotice || (prescriptionPrefillApplied && !prescriptionPrefillFocusMissing)"
        class="plan-help-bar"
        role="status"
      >
        <PageHelpTip v-if="activePlanNotice" class="active-plan-alert" label="当前计划说明" :content="activePlanNotice" />
        <PageHelpTip
          v-if="prescriptionPrefillApplied && !prescriptionPrefillFocusMissing"
          class="prescription-prefill-alert"
          label="指南预填说明"
          :content="prescriptionPrefillHelpContent"
        />
      </div>
      <div v-if="prescriptionPrefillError" class="plan-alert plan-alert--warn prefill-hint prescription-prefill-error" role="alert">
        <el-icon><Warning /></el-icon>
        <p>{{ prescriptionPrefillError }}</p>
      </div>
      <div
        v-if="prescriptionPrefillApplied && prescriptionPrefillFocusMissing"
        class="plan-alert plan-alert--warn prefill-hint prescription-prefill-alert"
        role="status"
      >
        <el-icon><Warning /></el-icon>
        <div>
          <p>{{ PRESCRIPTION_PLAN_PREFILL_NOTICE }}</p>
          <p v-if="prescriptionPrefillDetail" class="prefill-detail">{{ prescriptionPrefillDetail }}</p>
        </div>
      </div>

      <!-- 当前计划 -->
      <section v-if="plan" class="hc-card hc-card--padded plan-head">
        <div class="plan-head__top">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>{{ planWeekLabel }} · 周起始 {{ plan.weekStart }}</div>
            <h2>关注项目：{{ plan.goalItemName }}</h2>
            <p class="muted">
              依据成绩 #{{ plan.testId }}（修订 {{ plan.testRevision }}）· 策略 {{ plan.strategyVersion }} · 确认于 {{ formatDateTime(plan.confirmedAt) }}
            </p>
            <p v-if="planPrescriptionSourceHelp" class="plan-source-help">
              <PageHelpTip
                class="plan-prescription-source"
                :label="`训练指南来源 #${planPrescriptionSourceId}`"
                :content="planPrescriptionSourceHelp"
              />
            </p>
          </div>
          <div class="plan-head__tags">
            <el-tag :type="planStatusType" effect="light">{{ plan.statusLabel }}</el-tag>
            <el-tag size="small" type="info" effect="plain">{{ plan.sessions.length }} 个课次</el-tag>
            <el-tag v-if="plan.prescriptionId" size="small" type="success" effect="plain">训练指南 #{{ plan.prescriptionId }}</el-tag>
          </div>
        </div>

        <div v-if="plan.status === 'PAUSED'" class="plan-alert plan-alert--warn">
          <el-icon><Warning /></el-icon>
          <div>
            <strong>计划已暂停（{{ plan.pauseReason === 'DISCOMFORT' ? '报告不适' : '主动暂停' }}）</strong>
            <p>{{ plan.pauseNote || '暂停期间不能打卡、改期或调整；恢复需要教师确认。' }}恢复前请先确认身体状态，必要时联系教师。</p>
          </div>
        </div>
        <div v-if="plan.status === 'FROZEN'" class="plan-alert plan-alert--info">
          <el-icon><Warning /></el-icon>
          <div>
            <strong>计划已冻结</strong>
            <p>{{ plan.freezeReasonText || plan.editableNote || '当前依据或模板发生了变化，此计划仅供查看，需重新生成新计划。' }}</p>
          </div>
        </div>
        <div v-if="plan.status === 'EXPIRED'" class="plan-alert plan-alert--info">
          <el-icon><Warning /></el-icon>
          <div>
            <strong>计划已过期</strong>
            <p>{{ (plan.editableNote || '计划周已结束，不能继续打卡、改期、调整、暂停或恢复；可查看历史记录或重新生成计划。').replace(/^计划已过期：/, '') }}</p>
          </div>
        </div>

        <div class="plan-head__actions">
          <el-button v-if="plan.status === 'ACTIVE'" plain @click="openPause">暂停计划</el-button>
          <el-button v-if="plan.status === 'PAUSED'" type="primary" :loading="resumeSubmitting" @click="onResumeRequest">申请恢复（需教师确认）</el-button>
          <el-button v-if="plan.status === 'FROZEN' || plan.status === 'COMPLETED' || plan.status === 'EXPIRED'" type="primary" @click="openReplan">重新生成计划</el-button>
          <el-button
            v-if="plan.editable"
            plain
            class="preview-conditions-btn"
            :class="{ 'preview-conditions-btn--active': showPreviewForm }"
            :aria-pressed="showPreviewForm"
            @click="togglePreviewConditions"
          >查看预览条件</el-button>
        </div>
        <p v-if="plan.editableNote && plan.status !== 'FROZEN' && plan.status !== 'EXPIRED'" class="muted plan-head__edit-note">{{ plan.editableNote }}</p>
        <ul v-if="plan.notices.length" class="notice-list">
          <li v-for="(n, i) in plan.notices" :key="i">{{ n }}</li>
        </ul>

        <div class="session-list">
          <article v-for="s in plan.sessions" :key="s.id" class="session-card" :class="{ 'session-card--cancelled': s.status === 'CANCELLED' }">
            <div class="session-card__head">
              <div class="session-card__when">
                <el-icon><Calendar /></el-icon>
                <strong>
                  {{ s.date }}（{{ WEEKDAY_LABELS[s.day] || '—' }}）{{ s.startTime }}<template v-if="endTimeOf(s.date, s.startTime, s.durationMinutes)">–{{ endTimeOf(s.date, s.startTime, s.durationMinutes) }}</template>
                </strong>
                <span class="muted">{{ slotOptions.find((o) => o.value === s.slot)?.label || s.slot }}</span>
              </div>
              <el-tag size="small" :type="sessionStatusType(s)" effect="light">{{ sessionStatusLabel(s) }}</el-tag>
            </div>
            <div class="session-card__body">
              <div class="session-card__main">
                <h3>
                  {{ s.name }}
                  <small class="mono">{{ s.templateCode }} v{{ s.templateVersion }}</small>
                </h3>
                <p class="session-card__meta">
                  <el-icon><Clock /></el-icon>
                  {{ s.durationMinutes }} 分钟 · 强度 {{ s.intensityLow }}–{{ s.intensityHigh }} / 10 · 场地 {{ s.venue }} ·
                  器材 {{ s.equipment.length ? s.equipment.join('、') : '无' }}
                </p>
              </div>
              <div class="session-card__actions">
                <template v-if="plan.editable && s.status === 'SCHEDULED'">
                  <el-button type="primary" size="small" :icon="EditPen" @click="openLog(s)">{{ s.log ? '更正反馈' : '打卡反馈' }}</el-button>
                  <el-button size="small" @click="openReschedule(s)">改期</el-button>
                  <el-dropdown trigger="click" @command="(cmd: string) => openAdjust(s, cmd as 'LIGHTER' | 'REST' | 'MANUAL')">
                    <el-button size="small">调整<el-icon class="el-icon--right"><ArrowLeft style="transform: rotate(-90deg)" /></el-icon></el-button>
                    <template #dropdown>
                      <el-dropdown-menu>
                        <el-dropdown-item command="LIGHTER" :disabled="s.alternatives.length === 0">换成较轻的已审核替代</el-dropdown-item>
                        <el-dropdown-item command="REST">本次改为休息（取消课次）</el-dropdown-item>
                        <el-dropdown-item command="MANUAL">申请教师人工调整</el-dropdown-item>
                      </el-dropdown-menu>
                    </template>
                  </el-dropdown>
                </template>
                <span v-else-if="s.status === 'CANCELLED'" class="muted session-card__dead">课次已取消</span>
                <span v-else-if="!plan.editable" class="muted session-card__dead">当前状态不可操作</span>
                <el-button size="small" plain @click="openSessionDetail(s)">查看详情</el-button>
              </div>
            </div>
          </article>
        </div>
      </section>

      <!-- 预览 / 生成表单 -->
      <section v-if="!plan || showPreviewForm" ref="previewSectionRef" class="block preview-block">
        <div class="section-head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>{{ plan ? (planBlocksNewConfirm ? '仅预览 · 不会覆盖当前计划' : '重新生成') : '生成新计划' }}</div>
            <h2>预览训练安排（先看再确认）</h2>
          </div>
          <div class="section-head__side">
            <PageHelpTip
              label="预览说明"
              content="选择关注项目、计划周起始、精确到秒的可用日期时间区间、场地与器材；系统只会在已启用且通过审核的模板里排课，预览不会写入计划。"
            />
          </div>
        </div>
        <div v-if="planBlocksNewConfirm" class="plan-alert plan-alert--warn plan-blocks-confirm-alert" role="status">
          <el-icon><Warning /></el-icon>
          <p>{{ existingPlanConfirmNotice }}</p>
        </div>
        <div class="hc-card hc-card--padded preview-form">
          <div class="form-row">
            <label class="form-field">
              <span>关注项目</span>
              <el-select v-model="previewForm.focus" filterable allow-create placeholder="选择或输入项目编码" style="width: 220px">
                <el-option v-for="o in focusOptions" :key="o.value" :label="o.label" :title="o.value" :value="o.value" />
              </el-select>
            </label>
            <label class="form-field">
              <span>场地</span>
              <el-select v-model="previewForm.venue" style="width: 160px">
                <el-option v-for="o in venueOptions" :key="o.value" :label="o.label" :value="o.value" />
              </el-select>
            </label>
            <label class="form-field">
              <span>单次时长上限（5–120 分钟）</span>
              <el-input-number v-model="previewForm.maxMinutes" :min="5" :max="120" :step="5" />
            </label>
            <label class="form-field">
              <span>每周目标次数（1–7）</span>
              <el-input-number v-model="previewForm.targetSessions" :min="1" :max="7" />
            </label>
          </div>
          <div class="form-row">
            <label class="form-field">
              <span>计划周起始（周一，可选未来 12 周内）</span>
              <el-date-picker
                v-model="previewForm.weekStart"
                type="date"
                value-format="YYYY-MM-DD"
                format="YYYY-MM-DD"
                placeholder="选择周起始日期"
                :disabled-date="disabledWeekStart"
                style="width: 200px"
                @change="onWeekStartChange"
              />
            </label>
          </div>
          <div class="form-field availability-windows">
            <div class="availability-windows__head">
              <span>可用日期与时间区间（周几 + 日期 + 时段 + 时间区间，1–7 段）</span>
              <el-button size="small" plain :disabled="previewForm.windows.length >= 7" @click="addPreviewWindow">
                添加时间区间
              </el-button>
            </div>
            <div v-for="(w, i) in previewForm.windows" :key="i" class="availability-window-row">
              <label class="schedule-control">
                <span>周几</span>
                <el-select
                  :model-value="windowWeekday(i)"
                  placeholder="周几"
                  style="width: 96px"
                  @update:model-value="(value: number | null) => setWindowWeekday(i, value)"
                >
                  <el-option v-for="offset in 7" :key="offset" :label="WEEKDAY_LABELS[offset]" :value="offset - 1" />
                </el-select>
              </label>
              <label class="schedule-control">
                <span>日期</span>
                <el-date-picker
                  :model-value="windowDateValue(i)"
                  type="date"
                  value-format="YYYY-MM-DD"
                  format="YYYY-MM-DD"
                  placeholder="日期"
                  :clearable="false"
                  :disabled-date="disabledWindowDate"
                  style="width: 140px"
                  @update:model-value="(value: string | null) => setWindowDate(i, value)"
                />
              </label>
              <div class="schedule-control">
                <span>时段</span>
                <div class="chip-group" role="group" aria-label="快捷时段">
                  <button
                    v-for="p in PERIOD_PRESETS"
                    :key="p.value"
                    type="button"
                    class="chip"
                    :class="{ 'chip--active': windowPeriod(i) === p.value }"
                    :aria-pressed="windowPeriod(i) === p.value"
                    @click="applyWindowPeriod(i, p.value)"
                  >
                    {{ p.label }}
                  </button>
                </div>
              </div>
              <label class="schedule-control schedule-control--time">
                <span>时间区间</span>
                <el-time-picker
                  :model-value="windowTimes(i)"
                  is-range
                  value-format="HH:mm:ss"
                  format="HH:mm:ss"
                  range-separator="至"
                  start-placeholder="开始时间"
                  end-placeholder="结束时间"
                  style="width: 270px; max-width: 100%"
                  @update:model-value="(value: string[] | null) => setWindowTimes(i, value)"
                />
              </label>
              <el-button v-if="previewForm.windows.length > 1" size="small" plain @click="removePreviewWindow(i)">
                删除
              </el-button>
            </div>
            <p class="muted availability-hint">
              选择周几后日期会自动跳到计划周内对应日期，也可直接改日期；早上/中午/晚上可快速带入 08:00/12:00/19:00 的 1 小时区间，右侧时间区间可继续精确到秒。每个区间 15 分钟–12 小时，需完全位于所选计划周内且开始时间晚于当前时间；同一天同一时段各只能选择一个区间，区间之间不能重叠。
            </p>
          </div>
          <div v-if="equipmentOptions.length" class="form-field">
            <span>可用器材（不选表示无器材）</span>
            <el-checkbox-group v-model="previewForm.equipment">
              <el-checkbox v-for="o in equipmentOptions" :key="o.value" :value="o.value">{{ o.label }}</el-checkbox>
            </el-checkbox-group>
          </div>
          <p v-if="focusReason" class="preview-form__why">{{ focusReason }}</p>

          <div class="preview-form__actions">
            <el-button type="primary" :loading="previewLoading" @click="runPreview">生成预览</el-button>
            <el-button v-if="plan" plain @click="showPreviewForm = false">收起</el-button>
          </div>
          <p v-if="previewError" class="form-error">{{ previewError }}</p>
        </div>

        <!-- 预览结果 -->
        <div v-if="preview" ref="previewResultRef" class="hc-card hc-card--padded preview-result">
          <div class="preview-result__head">
            <div>
              <h3>预览结果：{{ preview.focusItemName }} · 目标每周 {{ preview.targetSessions }} 次 · 周起始 {{ preview.weekStart }}</h3>
              <p class="muted">预留 {{ preview.sessions.length }} 节；预览 {{ formatDateTime(preview.expiresAt) }} 前有效，确认前不会生成计划。</p>
            </div>
            <el-tag :type="preview.feasible ? 'success' : 'warning'" effect="light">{{ preview.feasible ? '可以确认' : '不可确认' }}</el-tag>
          </div>
          <div v-if="previewPrescriptionSourceHelp" class="preview-source-help">
            <PageHelpTip
              class="preview-prescription-source"
              :label="`已按训练指南 #${previewPrescriptionSourceId} 生成预览`"
              :content="previewPrescriptionSourceHelp"
            />
          </div>
          <div v-if="preview.conflictMessage" class="plan-alert plan-alert--warn">
            <el-icon><Warning /></el-icon>
            <p>{{ preview.conflictMessage }}</p>
          </div>
          <div class="preview-sessions">
            <div v-for="(s, i) in preview.sessions" :key="i" class="preview-session">
              <div class="preview-session__when">
                <strong>
                  {{ s.date }}（{{ WEEKDAY_LABELS[s.day] || '—' }}）{{ s.startTime }}<template v-if="endTimeOf(s.date, s.startTime, s.durationMinutes)">–{{ endTimeOf(s.date, s.startTime, s.durationMinutes) }}</template>
                </strong>
                <span class="mono">{{ s.templateCode }}</span>
              </div>
              <div class="preview-session__body">
                <h4>{{ s.name }}</h4>
                <p class="muted">{{ s.durationMinutes }} 分钟 · 强度 {{ s.intensityLow }}–{{ s.intensityHigh }} / 10 · {{ s.venue }} · 器材 {{ s.equipment.length ? s.equipment.join('、') : '无' }}</p>
                <p>{{ s.reason }}</p>
                <p v-if="s.description" class="preview-session__guide">{{ s.description }}</p>
                <p v-if="s.prescriptionSafety && s.prescriptionSafety.length" class="preview-session__safety">
                  安全提示：{{ s.prescriptionSafety.join('；') }}
                </p>
              </div>
            </div>
          </div>
          <ul v-if="preview.unfilledReasons.length" class="notice-list">
            <li v-for="(u, i) in preview.unfilledReasons" :key="i" :title="u.reasonCode">{{ u.day ? WEEKDAY_LABELS[u.day] : '未指定日期' }} {{ u.slot || '' }}：{{ u.reasonText }}</li>
          </ul>
          <ul v-if="preview.notes.length" class="notice-list">
            <li v-for="(n, i) in preview.notes" :key="i">{{ n }}</li>
          </ul>
          <div class="preview-result__actions">
            <el-button
              type="primary"
              :disabled="!preview.feasible || planBlocksNewConfirm"
              :loading="confirmLoading"
              @click="onConfirm"
            >
              确认这份计划
            </el-button>
            <span class="muted">
              {{
                planBlocksNewConfirm
                  ? '所选计划周已有生效中的训练计划，不能重复确认或覆盖。'
                  : '确认时会记录幂等键，重复点击不会生成多份计划。'
              }}
            </span>
          </div>
        </div>
      </section>

      <!-- 完整训练计划 -->
      <section v-if="calendar.length" class="block">
        <div class="section-head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>训练日历</div>
            <h2>完整训练计划</h2>
            <p class="muted calendar-summary">共 {{ calendar.length }} 个课次 · 覆盖全部计划周，上下滚动查看完整安排</p>
          </div>
          <div class="section-head__side">
            <PageHelpTip
              label="课次说明"
              content="按日期展示全部已生成计划的课次（含已取消），列表内可上下滚动查看完整安排，便于提前规划作息。"
            />
          </div>
        </div>
        <div class="calendar-scroll" tabindex="0" aria-label="完整训练计划课次列表，可上下滚动查看全部课次">
          <div class="calendar-grid">
            <div v-for="c in calendar" :key="`${c.id}-${c.date}`" class="calendar-cell" :class="{ 'calendar-cell--cancelled': c.status === 'CANCELLED' }">
              <span class="calendar-cell__date">{{ c.date.slice(5) }} {{ WEEKDAY_LABELS[c.day] || '' }} {{ c.startTime }}<template v-if="endTimeOf(c.date, c.startTime, c.durationMinutes)">–{{ endTimeOf(c.date, c.startTime, c.durationMinutes) }}</template></span>
              <strong>{{ c.status === 'CANCELLED' ? '已取消' : c.name }}</strong>
              <small>{{ c.durationMinutes }} 分钟 · 强度 {{ c.intensityLow }}–{{ c.intensityHigh }}</small>
            </div>
          </div>
        </div>
      </section>

      <!-- 历史 -->
      <section v-if="history.length" class="block">
        <div class="section-head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>历史记录</div>
            <h2>过往计划</h2>
          </div>
        </div>
        <div class="hc-card table-shell">
          <el-table :data="history" stripe>
            <el-table-column prop="weekStart" label="周起始" min-width="110" />
            <el-table-column prop="goalItemName" label="关注项目" min-width="120" />
            <el-table-column prop="status" label="状态" min-width="100">
              <template #default="{ row }">
                <el-tag size="small" :type="statusTone(row.status)" effect="light">{{ planStatusLabel(row.status) }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="version" label="版本" min-width="70" />
            <el-table-column label="确认时间" min-width="150">
              <template #default="{ row }">{{ formatDateTime(row.confirmedAt) }}</template>
            </el-table-column>
            <el-table-column label="操作" width="96" fixed="right">
              <template #default="{ row }">
                <el-button
                  link
                  type="primary"
                  size="small"
                  :loading="selectPlanLoading === row.id"
                  :disabled="plan?.id === row.id && selectPlanLoading !== null"
                  @click="selectPlan(row)"
                >
                  {{ plan?.id === row.id ? '当前查看' : '查看' }}
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </section>
    </template>

    <!-- 打卡反馈弹窗 -->
    <el-dialog v-model="logDialog" :title="`完成反馈 · ${logSession?.name || ''}`" width="min(560px, 94vw)" :close-on-click-modal="false">
      <template v-if="!logResult">
        <p v-if="logSession" class="dialog-tip">
          {{ logSession.date }} {{ logSession.startTime }} · 参考强度 {{ logSession.intensityLow }}–{{ logSession.intensityHigh }} / 10。
          请按真实完成情况填写；若出现身体不适，请直接勾选“训练中出现不适”。
        </p>
        <div v-if="logSession && (logSession.prescriptionGuide || logSession.prescriptionSafety?.length)" class="log-session-guide">
          <p v-if="logSession.prescriptionGuide"><strong>训练指南要点：</strong>{{ logSession.prescriptionGuide }}</p>
          <p v-if="logSession.prescriptionSafety?.length"><strong>安全提示：</strong>{{ logSession.prescriptionSafety.join('；') }}</p>
          <small v-if="logSession.prescriptionId" class="muted">来源：已审核训练指南 #{{ logSession.prescriptionId }}</small>
        </div>
        <el-form class="session-form" label-width="156px" label-position="left">
          <el-form-item label="完成情况">
            <el-radio-group v-model="logForm.outcome">
              <el-radio-button value="DONE">已完成</el-radio-button>
              <el-radio-button value="PARTIAL">部分完成</el-radio-button>
              <el-radio-button value="ABORTED">中途停止</el-radio-button>
              <el-radio-button value="SKIPPED">未进行</el-radio-button>
            </el-radio-group>
          </el-form-item>
          <template v-if="logForm.outcome !== 'SKIPPED'">
            <el-form-item label="实际训练时长（分钟）">
              <el-input-number v-model="logForm.actualMinutes" :min="1" :max="600" />
            </el-form-item>
            <el-form-item label="主观疲劳（0–10 分）">
              <el-input-number v-model="logForm.rpe" :min="0" :max="10" />
              <span class="muted form-inline-hint">0 为毫不费力，10 为极限</span>
            </el-form-item>
          </template>
          <el-form-item label="训练中出现不适">
            <el-switch v-model="logForm.discomfort" active-text="是" inactive-text="否" />
            <span class="muted form-inline-hint">勾选后系统会立即暂停本周计划</span>
          </el-form-item>
        </el-form>
        <p v-if="logError" class="form-error">{{ logError }}</p>
      </template>

      <template v-else>
        <div class="log-result" :class="`log-result--${decisionTone}`">
          <strong>系统反馈：{{ logResult.decisionCode }}</strong>
          <p>{{ logResult.decisionMessage }}</p>
        </div>
        <dl class="log-metrics">
          <div><dt>本次参考负荷</dt><dd class="num">{{ logResult.loadUnits === null ? '—' : `${logResult.loadUnits}（分钟 × RPE）` }}</dd></div>
          <div><dt>本周累计参考负荷</dt><dd class="num">{{ logResult.planLoadUnits === null ? '—' : `${logResult.planLoadUnits}${logResult.planLoadComplete ? '' : '（部分未填，不完整）'}` }}</dd></div>
          <div><dt>建议动作</dt><dd>{{ logResult.recommendedAction }}</dd></div>
        </dl>
        <p v-if="logResult.adjustmentHint" class="dialog-tip">{{ logResult.adjustmentHint }}</p>
        <div v-if="logResult.pausedNow" class="plan-alert plan-alert--danger">
          <el-icon><Warning /></el-icon>
          <p>已暂停本周计划。请先休息；恢复前需要提交申请并由教师确认，系统不会自动加量。</p>
        </div>

        <div v-if="logResult.lighterCandidates.length" class="log-choices">
          <span class="log-choices__label">由你决定，系统不会自动更换：</span>
          <div class="log-choices__btns">
            <el-button
              v-for="c in logResult.lighterCandidates"
              :key="c.code"
              type="primary"
              plain
              size="small"
              :loading="adjustApplying"
              @click="applyLighter(c)"
            >
              采用较轻替代：{{ c.name }}（{{ c.durationMinutes }} 分钟，强度上限 {{ c.intensityHigh }}）
            </el-button>
            <el-button size="small" :loading="adjustApplying" @click="applyAdjustFromLog('REST')">改为休息（取消本次）</el-button>
            <el-button size="small" :loading="adjustApplying" @click="applyAdjustFromLog('MANUAL')">申请教师人工调整</el-button>
          </div>
        </div>
        <p v-if="logError" class="form-error">{{ logError }}</p>
      </template>

      <template #footer>
        <template v-if="!logResult">
          <el-button @click="logDialog = false">取消</el-button>
          <el-button type="primary" :loading="logSubmitting" @click="submitLog">提交反馈</el-button>
        </template>
        <template v-else>
          <el-button v-if="logResult.lighterCandidates.length" @click="logDialog = false">暂不调整</el-button>
          <el-button v-else type="primary" @click="logDialog = false">知道了</el-button>
        </template>
      </template>
    </el-dialog>

    <!-- 课次详情 -->
    <el-dialog
      v-model="sessionDetailDialog"
      :title="`课次详情 · ${sessionDetailSession?.name || ''}`"
      width="min(700px, 94vw)"
      append-to-body
    >
      <div v-if="sessionDetailSession" class="session-detail">
        <div class="session-detail__head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>课次安排</div>
            <h3>
              {{ sessionDetailSession.name }}
              <small class="mono">{{ sessionDetailSession.templateCode }} v{{ sessionDetailSession.templateVersion }}</small>
            </h3>
            <p class="muted">
              {{ sessionDetailSession.date }}（{{ WEEKDAY_LABELS[sessionDetailSession.day] || '—' }}）
              {{ sessionDetailSession.startTime }}<template v-if="endTimeOf(sessionDetailSession.date, sessionDetailSession.startTime, sessionDetailSession.durationMinutes)">–{{ endTimeOf(sessionDetailSession.date, sessionDetailSession.startTime, sessionDetailSession.durationMinutes) }}</template>
              · {{ slotOptions.find((o) => o.value === sessionDetailSession?.slot)?.label || sessionDetailSession.slot }}
            </p>
            <p class="muted">
              {{ sessionDetailSession.durationMinutes }} 分钟 · 强度 {{ sessionDetailSession.intensityLow }}–{{ sessionDetailSession.intensityHigh }} / 10 ·
              场地 {{ sessionDetailSession.venue }} · 器材 {{ sessionDetailSession.equipment.length ? sessionDetailSession.equipment.join('、') : '无' }}
            </p>
          </div>
          <el-tag size="small" :type="sessionStatusType(sessionDetailSession)" effect="light">
            {{ sessionStatusLabel(sessionDetailSession) }}
          </el-tag>
        </div>

        <section class="session-detail__block">
          <h4>为什么安排它</h4>
          <p class="session-card__why">{{ sessionDetailSession.reason || '—' }}</p>
        </section>

        <section class="session-detail__block">
          <h4>训练内容</h4>
          <p class="session-detail__text">{{ sessionDetailSession.description || '—' }}</p>
        </section>

        <section class="session-detail__block">
          <h4>动作说明、热身、放松与停止提示</h4>
          <dl class="session-detail__dl">
            <div><dt>动作说明</dt><dd>{{ sessionDetailSession.instructions || '—' }}</dd></div>
            <div><dt>热身</dt><dd>{{ sessionDetailSession.warmup || '—' }}</dd></div>
            <div><dt>放松</dt><dd>{{ sessionDetailSession.cooldown || '—' }}</dd></div>
            <div><dt>停止提示</dt><dd>{{ sessionDetailSession.stopTips || '如有不适应立即停止并告知教师。' }}</dd></div>
          </dl>
        </section>

        <section
          v-if="sessionDetailSession.prescriptionGuide || (sessionDetailSession.prescriptionSafety && sessionDetailSession.prescriptionSafety.length)"
          class="session-detail__block"
        >
          <h4>训练指南与安全提示</h4>
          <div class="session-card__guide">
            <p v-if="sessionDetailSession.prescriptionGuide">{{ sessionDetailSession.prescriptionGuide }}</p>
            <p v-if="sessionDetailSession.prescriptionSafety?.length">
              <strong>安全提示：</strong>{{ sessionDetailSession.prescriptionSafety.join('；') }}
            </p>
            <small v-if="sessionDetailSession.prescriptionId" class="muted">来源：已审核训练指南 #{{ sessionDetailSession.prescriptionId }}</small>
          </div>
        </section>

        <section v-if="sessionDetailSession.log" class="session-detail__block">
          <h4>打卡反馈</h4>
          <div class="session-card__log">
            <span>已反馈：{{ outcomeLabel(sessionDetailSession.log.outcome) }}</span>
            <span v-if="sessionDetailSession.log.actualMinutes !== null">实际 {{ sessionDetailSession.log.actualMinutes }} 分钟</span>
            <span v-if="sessionDetailSession.log.rpe !== null">RPE {{ sessionDetailSession.log.rpe }}</span>
            <el-tag v-if="sessionDetailSession.log.discomfort" size="small" type="danger" effect="light">报告不适</el-tag>
            <span class="muted">更新于 {{ formatDateTime(sessionDetailSession.log.updatedAt) }}</span>
          </div>
        </section>
      </div>
      <template #footer>
        <el-button type="primary" @click="sessionDetailDialog = false">关闭</el-button>
      </template>
    </el-dialog>

    <!-- 改期 -->
    <el-dialog v-model="rescheduleDialog" title="改期" width="min(580px, 94vw)" :close-on-click-modal="false">
      <el-form label-width="100px" label-position="left">
        <el-form-item label="当前安排">
          <span>{{ rescheduleSessionTarget?.date }} {{ rescheduleSessionTarget?.startTime }}<template v-if="endTimeOf(rescheduleSessionTarget?.date, rescheduleSessionTarget?.startTime, rescheduleSessionTarget?.durationMinutes)">–{{ endTimeOf(rescheduleSessionTarget?.date, rescheduleSessionTarget?.startTime, rescheduleSessionTarget?.durationMinutes) }}</template> · {{ rescheduleSessionTarget?.name }}</span>
        </el-form-item>
        <el-form-item label="新时间区间">
          <el-date-picker
            v-model="rescheduleForm.range"
            type="datetimerange"
            value-format="YYYY-MM-DD HH:mm:ss"
            format="YYYY-MM-DD HH:mm:ss"
            range-separator="至"
            start-placeholder="开始日期时间"
            end-placeholder="结束日期时间"
            style="width: 100%"
          />
        </el-form-item>
      </el-form>
      <p class="muted dialog-tip">
        可按年月日与时分秒选择具体区间，至少覆盖本次训练时长（{{ rescheduleSessionTarget?.durationMinutes || 0 }} 分钟），最多顺延到本计划下周结束（{{ plan ? addDays(plan.weekStart, 13) : '—' }}），且不能与同计划其他课次冲突。
      </p>
      <p v-if="rescheduleError" class="form-error">{{ rescheduleError }}</p>
      <template #footer>
        <el-button @click="rescheduleDialog = false">取消</el-button>
        <el-button type="primary" :loading="rescheduleSubmitting" @click="submitReschedule">确认改期</el-button>
      </template>
    </el-dialog>

    <!-- 调整 -->
    <el-dialog v-model="adjustDialog" title="调整本次课次" width="min(500px, 94vw)" :close-on-click-modal="false">
      <p class="dialog-tip">{{ adjustSession?.date }} {{ adjustSession?.startTime }} · {{ adjustSession?.name }}</p>
      <el-form class="session-form" label-width="110px" label-position="left">
        <el-form-item label="调整方式">
          <el-radio-group v-model="adjustForm.type">
            <el-radio-button value="LIGHTER" :disabled="!adjustSession?.alternatives.length">换较轻替代</el-radio-button>
            <el-radio-button value="REST">改为休息</el-radio-button>
            <el-radio-button value="MANUAL">申请人工调整</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="adjustForm.type === 'LIGHTER'" label="替代模板">
          <el-select v-model="adjustForm.templateCode" fit-input-width style="width: 100%">
            <el-option
              v-for="a in adjustSession?.alternatives || []"
              class="session-form__alternative"
              :key="a.code"
              :label="`${a.name}（${a.durationMinutes} 分钟，强度 ${a.intensityLow}–${a.intensityHigh}）`"
              :value="a.code"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="说明（可选）">
          <el-input v-model="adjustForm.note" type="textarea" :rows="3" maxlength="200" show-word-limit placeholder="填写原因，便于教师复核" />
        </el-form-item>
      </el-form>
      <p class="muted dialog-tip">
        {{ adjustForm.type === 'MANUAL' ? '人工调整需教师审核；审核前课次保持原样。' : '换较轻替代或改为休息会立即生效并记录调整单。' }}
      </p>
      <p v-if="adjustError" class="form-error">{{ adjustError }}</p>
      <template #footer>
        <el-button @click="adjustDialog = false">取消</el-button>
        <el-button type="primary" :loading="adjustSubmitting" @click="submitAdjust">确认</el-button>
      </template>
    </el-dialog>

    <!-- 暂停 -->
    <el-dialog v-model="pauseDialog" title="暂停计划" width="min(460px, 94vw)" :close-on-click-modal="false">
      <el-form label-width="90px" label-position="left">
        <el-form-item label="暂停原因">
          <el-radio-group v-model="pauseForm.reasonCode">
            <el-radio-button value="MANUAL">主动暂停</el-radio-button>
            <el-radio-button value="DISCOMFORT">身体不适</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="备注（可选）">
          <el-input v-model="pauseForm.note" type="textarea" :rows="3" maxlength="200" show-word-limit />
        </el-form-item>
      </el-form>
      <p class="muted dialog-tip">暂停后不能打卡、改期或调整；恢复需提交申请并由教师确认。</p>
      <template #footer>
        <el-button @click="pauseDialog = false">取消</el-button>
        <el-button type="primary" :loading="pauseSubmitting" @click="submitPause">确认暂停</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.plan-head {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.plan-head__top {
  display: flex;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
  align-items: flex-start;
}
.plan-head h2 {
  margin-top: 4px;
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--color-text-primary);
}
.plan-head__top p {
  margin-top: 4px;
  font-size: var(--text-xs);
}
.plan-head__tags {
  display: flex;
  gap: 6px;
  align-items: center;
}
.plan-alert {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  line-height: 1.6;
  border: 1px solid var(--color-border);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
}
.plan-alert strong {
  display: block;
  color: var(--color-text-primary);
}
.plan-alert p {
  margin: 0;
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-text-secondary);
}
.plan-alert--warn {
  background: var(--color-warning-soft);
  border-color: var(--color-warning-border);
  color: var(--color-warning);
}
.plan-alert--danger {
  background: var(--color-danger-soft);
  border-color: var(--color-danger-border);
  color: var(--color-danger);
}
.plan-alert--info {
  background: var(--color-info-soft);
  border-color: var(--color-info-border);
  color: var(--color-info);
}
.prefill-hint {
  max-width: 100%;
  margin-bottom: var(--space-3);
}
.prefill-hint p {
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
}
.prefill-hint .prefill-detail {
  margin-top: 4px;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}
.plan-head__actions {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.plan-head__actions .el-button.preview-conditions-btn--active,
.plan-head__actions .el-button.preview-conditions-btn--active:hover,
.plan-head__actions .el-button.preview-conditions-btn--active:focus {
  background: var(--color-bg-muted);
  border-color: var(--color-border-strong);
  color: var(--color-text-secondary);
  box-shadow: none;
}
.preview-block {
  scroll-margin-top: 88px;
}
.plan-head__edit-note {
  font-size: var(--text-xs);
}
.notice-list {
  margin: 0;
  padding-left: 18px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.7;
}
.session-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: var(--space-2);
}
.session-card {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  padding: var(--space-4);
  background: var(--color-bg-surface);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.session-card--cancelled {
  background: var(--color-bg-muted);
  opacity: 0.85;
}
.session-card__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.session-card__when {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}
.session-card__when strong {
  color: var(--color-text-primary);
  font-weight: 600;
}
.session-card__body {
  display: flex;
  gap: var(--space-4);
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
}
.session-card__main {
  flex: 1;
  min-width: 260px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.session-card__main h3 {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}
.session-card__main h3 small {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  font-weight: 400;
}
.session-card__meta {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}
.session-card__why {
  font-size: var(--text-sm);
  color: var(--color-primary);
  background: var(--color-primary-soft);
  border-radius: var(--radius-sm);
  padding: 6px 8px;
  line-height: 1.6;
}
.session-card__desc {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.65;
  white-space: pre-line;
}
.session-card__guide,
.log-session-guide {
  border-left: 3px solid var(--color-info-border, var(--color-border));
  background: var(--color-bg-muted);
  border-radius: var(--radius-sm);
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  line-height: 1.6;
}
.log-session-guide {
  margin-bottom: var(--space-3);
}
.session-card__detail summary {
  cursor: pointer;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  user-select: none;
}
.session-card__detail dl {
  margin: 8px 0 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--text-xs);
}
.session-card__detail dl div {
  display: flex;
  gap: 8px;
}
.session-card__detail dt {
  flex: none;
  width: 52px;
  color: var(--color-text-tertiary);
}
.session-card__detail dd {
  margin: 0;
  color: var(--color-text-secondary);
  line-height: 1.6;
}
.session-detail {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.session-detail__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}
.session-detail__head h3 {
  margin: 4px 0 6px;
  font-size: var(--text-lg);
}
.session-detail__head h3 small {
  margin-left: 6px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  font-weight: 400;
}
.session-detail__head p {
  margin: 2px 0;
  line-height: 1.6;
}
.session-detail__block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.session-detail__block h4 {
  margin: 0;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}
.session-detail__text {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.7;
  white-space: pre-line;
}
.session-detail__dl {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: var(--text-sm);
}
.session-detail__dl > div {
  display: flex;
  gap: 10px;
}
.session-detail__dl dt {
  flex: none;
  width: 64px;
  color: var(--color-text-tertiary);
}
.session-detail__dl dd {
  margin: 0;
  color: var(--color-text-secondary);
  line-height: 1.65;
  white-space: pre-line;
}
.session-card__log {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
  padding: 8px 10px;
  background: var(--color-bg-muted);
  border-radius: var(--radius-md);
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}
.session-card__actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}
.session-card__dead {
  font-size: var(--text-xs);
}
.preview-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.form-row {
  display: flex;
  gap: var(--space-4);
  flex-wrap: wrap;
  align-items: flex-end;
}
.form-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  font-weight: 500;
}
.chip-group {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.chip {
  border: 1px solid var(--color-border-strong);
  background: var(--color-bg-surface);
  color: var(--color-text-secondary);
  padding: 5px 12px;
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  cursor: pointer;
}
.chip--active {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-weight: 600;
}
.preview-form__why {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.6;
}
.availability-windows {
  gap: 8px;
}
.availability-windows__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.availability-window-row {
  display: flex;
  align-items: flex-end;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-subtle);
}
.schedule-control {
  display: inline-flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}
.schedule-control .chip {
  padding: 4px 9px;
  font-size: var(--text-xs);
}
.schedule-control--time {
  margin-left: auto;
}
.availability-hint {
  margin: 0;
  font-size: var(--text-xs);
  line-height: 1.6;
}
.preview-form__actions {
  display: flex;
  gap: var(--space-2);
}
.form-error {
  font-size: var(--text-sm);
  color: var(--color-danger);
  margin-top: 4px;
}
.preview-result {
  margin-top: var(--space-4);
  scroll-margin-top: 88px;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.preview-result__head {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
  align-items: flex-start;
  flex-wrap: wrap;
}
.preview-result__head h3 {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}
.preview-result__head p {
  margin-top: 4px;
  font-size: var(--text-xs);
}
.preview-sessions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.preview-session {
  display: flex;
  gap: var(--space-4);
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  flex-wrap: wrap;
}
.preview-session__when {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 160px;
  font-size: var(--text-sm);
  color: var(--color-text-primary);
}
.preview-session__when .mono {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}
.preview-session__body {
  flex: 1;
  min-width: 220px;
  font-size: var(--text-sm);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.preview-session__body h4 {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}
.preview-session__body p {
  color: var(--color-text-secondary);
  line-height: 1.6;
}
.preview-session__body p.muted {
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
}
.preview-session__body p.preview-session__guide {
  white-space: pre-line;
  font-size: var(--text-xs);
}
.preview-session__body p.preview-session__safety {
  font-size: var(--text-xs);
  color: var(--color-warning, var(--color-text-secondary));
}
.preview-prescription-source,
.plan-prescription-source {
  margin: 0;
}
.plan-help-bar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-4);
  flex-wrap: wrap;
}
.plan-source-help {
  margin: 6px 0 0;
}
.preview-source-help {
  margin-top: calc(var(--space-1, 4px) * -1);
}
@media (max-width: 640px) {
  .plan-help-bar {
    justify-content: flex-start;
  }
}
.preview-result__actions {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}
.preview-result__actions .muted {
  font-size: var(--text-xs);
}
.calendar-summary {
  margin: 4px 0 0;
  font-size: var(--text-xs);
}
.calendar-scroll {
  max-height: 228px;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-right: 6px;
  scrollbar-gutter: stable;
}
.calendar-scroll:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
  border-radius: var(--radius-md);
}
.calendar-scroll::-webkit-scrollbar {
  width: 8px;
}
.calendar-scroll::-webkit-scrollbar-track {
  background: transparent;
}
.calendar-scroll::-webkit-scrollbar-thumb {
  background: var(--color-border-strong);
  border-radius: 999px;
  border: 2px solid var(--color-bg-surface);
}
.calendar-scroll::-webkit-scrollbar-thumb:hover {
  background: var(--color-text-tertiary);
}
.calendar-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}
.calendar-cell {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: var(--space-3);
  background: var(--color-bg-surface);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.calendar-cell--cancelled {
  background: var(--color-bg-muted);
  color: var(--color-text-tertiary);
}
.calendar-cell__date {
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}
.calendar-cell strong {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  font-weight: 600;
}
.calendar-cell small {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}
.dialog-tip {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.65;
  margin-bottom: var(--space-3);
}
.session-form__alternative {
  height: auto;
  padding-block: var(--space-2);
  white-space: normal;
  overflow-wrap: anywhere;
  line-height: 1.5;
}
.form-inline-hint {
  margin-left: 10px;
  font-size: var(--text-2xs);
}
@media (max-width: 520px) {
  .session-form :deep(.el-form-item) {
    flex-direction: column;
    align-items: stretch;
    margin-bottom: var(--space-3);
  }
  .session-form :deep(.el-form-item__label) {
    width: auto !important;
    height: auto;
    line-height: 1.5;
    margin-bottom: var(--space-1);
  }
  .session-form :deep(.el-radio-button__inner) {
    padding-inline: var(--space-2);
  }
  .session-form .form-inline-hint {
    margin-left: var(--space-2);
    line-height: 1.5;
  }
}
@media (max-width: 640px) {
  .calendar-grid {
    grid-template-columns: 1fr;
  }
  .calendar-scroll {
    max-height: 252px;
  }
}
.log-result {
  border-radius: var(--radius-md);
  padding: 10px 12px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-muted);
  margin-bottom: var(--space-3);
}
.log-result strong {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
}
.log-result p {
  margin-top: 4px;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.65;
}
.log-result--success {
  background: var(--color-success-soft);
  border-color: var(--color-success-border);
}
.log-result--warning {
  background: var(--color-warning-soft);
  border-color: var(--color-warning-border);
}
.log-result--danger {
  background: var(--color-danger-soft);
  border-color: var(--color-danger-border);
}
.log-metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-2);
  margin: 0 0 var(--space-3);
}
.log-metrics div {
  background: var(--color-bg-muted);
  border-radius: var(--radius-sm);
  padding: 8px 10px;
}
.log-metrics dt {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}
.log-metrics dd {
  margin: 2px 0 0;
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  font-weight: 500;
}
.log-choices {
  margin-top: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px dashed var(--color-border);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.log-choices__label {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}
.log-choices__btns {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
</style>
