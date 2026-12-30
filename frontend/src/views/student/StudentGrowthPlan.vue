<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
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
import { GROWTH_STATUS_TONE, WEEKDAY_LABELS, genIdempotencyKey, outcomeLabel, planStatusLabel, todayIso } from '@/utils/growth'
import { useUnsavedChanges } from '@/composables/useUnsavedChanges'
import {
  PRESCRIPTION_PLAN_ACTIVE_NOTICE,
  PRESCRIPTION_PLAN_DEFAULT_MINUTES,
  PRESCRIPTION_PLAN_DEFAULT_SESSIONS,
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
const history = ref<PlanHistoryItem[]>([])
const calendar = ref<SessionView[]>([])
const profile = ref<ProfileResponse | null>(null)

// ---------- 预览表单 ----------
const previewForm = reactive({
  focus: '',
  venue: 'TRACK',
  days: [2, 4] as number[],
  slot: 'EVENING',
  maxMinutes: 20,
  equipment: [] as string[],
  targetSessions: 2,
})
const previewLoading = ref(false)
const previewError = ref('')
const preview = ref<PlanPreviewResponse | null>(null)
const confirmLoading = ref(false)
const idempotencyKey = ref('')
const showPreviewForm = ref(false)
/** 处方草案安全预填状态：仅由服务端重新拉取并校验后的 APPROVED + 非 HIGH 记录写入。 */
const prescriptionPrefillApplied = ref(false)
const prescriptionPrefillError = ref('')
const prescriptionPrefillDetail = ref('')
const prescriptionPrefillFocusMissing = ref(false)
const prescriptionQueryPresent = computed(() => route.query.prescriptionId !== undefined)
const activePlanNotice = computed(() =>
  plan.value?.status === 'ACTIVE' ? PRESCRIPTION_PLAN_ACTIVE_NOTICE : '',
)
const PRESCRIPTION_STATE_LABELS: Record<string, string> = {
  DRAFT: '待提交教师复核',
  PENDING_REVIEW: '待教师复核',
  APPROVED: '已通过',
  REJECTED: '已驳回',
  REFERRAL_ONLY: '仅转诊建议',
}

const dayOptions = [1, 2, 3, 4, 5, 6, 7].map((d) => ({ value: d, label: WEEKDAY_LABELS[d] }))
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
  previewForm.targetSessions = PRESCRIPTION_PLAN_DEFAULT_SESSIONS
  previewForm.maxMinutes = PRESCRIPTION_PLAN_DEFAULT_MINUTES
  prescriptionPrefillApplied.value = false
  prescriptionPrefillDetail.value = ''
  prescriptionPrefillFocusMissing.value = false
}

/**
 * 周计划页安全预填：
 * 1) 仅从 query 读取 prescriptionId，重新调用现有学生端处方接口；
 * 2) 接口按当前会话校验处方关联体测记录归属，失败（403/404）时不预填；
 * 3) 只有 state=APPROVED 且 screeningLevel!==HIGH 且有草案时才预填关注项目/次数/时长；
 * 4) 数值钳制后写入表单，只预填、不自动预览或提交，最终仍走 PlanPlanner 预览与人工确认。
 */
async function loadPrescriptionPrefillFromRoute() {
  const id = parsePrescriptionPlanId(route.query.prescriptionId)
  if (id === null) {
    resetPrescriptionPrefillValues()
    prescriptionPrefillError.value = '处方链接中的 prescriptionId 无效，未预填任何计划参数；请从处方页重新进入或手动填写。'
    return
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
    return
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
    return
  }

  const prefill = buildPrescriptionPlanPrefill(
    prescription,
    focusOptions.value.map((option) => option.value),
  )
  previewForm.focus = prefill.focus
  previewForm.targetSessions = prefill.targetSessions
  previewForm.maxMinutes = prefill.maxMinutes
  prescriptionPrefillApplied.value = true
  prescriptionPrefillFocusMissing.value = !prefill.focus

  if (prefill.focus) {
    const focusLabel = focusOptions.value.find((option) => option.value === prefill.focus)?.label || prefill.focus
    prescriptionPrefillDetail.value = `关注项目「${focusLabel}」、每周 ${prefill.targetSessions} 次、单次上限 ${prefill.maxMinutes} 分钟已预填；请补充本周可用时段、场地与器材。`
  } else if (prefill.focusRequested) {
    prescriptionPrefillDetail.value = `处方关注项目「${prefill.focusRequested}」不在当前可选项目列表中，已留空，请手动选择；已预填每周 ${prefill.targetSessions} 次、单次上限 ${prefill.maxMinutes} 分钟。`
  } else {
    prescriptionPrefillDetail.value = `处方未提供关注项目，已留空，请手动选择；已预填每周 ${prefill.targetSessions} 次、单次上限 ${prefill.maxMinutes} 分钟。`
  }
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

// ---------- 改期弹窗 ----------
const rescheduleDialog = ref(false)
const rescheduleSessionTarget = ref<SessionView | null>(null)
const rescheduleSubmitting = ref(false)
const rescheduleError = ref('')
const rescheduleForm = reactive({ newDate: '', slot: 'EVENING' })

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
  plan.value = await getCurrentPlan()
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
    calendar.value = await listPlanCalendar()
    if (profileConsent && profileConsent.status === 'ACTIVE') {
      try {
        profile.value = await getProfile(null)
      } catch {
        profile.value = null
      }
    }
    if (prescriptionQueryPresent.value) {
      await loadPrescriptionPrefillFromRoute()
    }
    if (!plan.value) {
      showPreviewForm.value = true
      // 带处方链接时只使用服务端校验后的预填值；若关注项目不可用则保持空白，绝不回退到画像默认项。
      if (!prescriptionQueryPresent.value && profile.value?.focusCandidates.length) {
        previewForm.focus = previewForm.focus || profile.value.focusCandidates[0].itemCode
      }
      // 默认勾选最近两个可用日期（今天起今天与后天等）
      if (previewForm.days.length === 0) previewForm.days = [2, 4]
    } else {
      showPreviewForm.value = false
    }
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '计划数据加载失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

function toggleDay(day: number) {
  const idx = previewForm.days.indexOf(day)
  if (idx >= 0) previewForm.days.splice(idx, 1)
  else previewForm.days.push(day)
  previewForm.days.sort((a, b) => a - b)
}

async function runPreview() {
  if (!previewForm.focus) {
    previewError.value = '请选择关注项目'
    return
  }
  if (previewForm.days.length === 0) {
    previewError.value = '请至少选择一个可用星期'
    return
  }
  previewLoading.value = true
  previewError.value = ''
  preview.value = null
  try {
    const availability = previewForm.days.map((day) => ({ day, slot: previewForm.slot }))
    preview.value = await previewPlan({
      focus: previewForm.focus,
      venue: previewForm.venue,
      availability,
      maxMinutes: previewForm.maxMinutes,
      equipment: previewForm.equipment,
      targetSessions: previewForm.targetSessions,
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
  confirmLoading.value = true
  previewError.value = ''
  try {
    if (!idempotencyKey.value) idempotencyKey.value = genIdempotencyKey()
    const created = await confirmPlan({ previewId: preview.value.previewId, idempotencyKey: idempotencyKey.value })
    ElMessage.success('计划已确认，已生成本周训练安排')
    plan.value = created
    preview.value = null
    showPreviewForm.value = false
    history.value = await listPlanHistory()
    calendar.value = await listPlanCalendar()
    const notices = created.notices || []
    if (notices.length) ElMessage.info(notices[0])
  } catch (e) {
    previewError.value = e instanceof ApiError ? e.message : '确认计划失败，请稍后重试'
    if (e instanceof ApiError && e.status === 409) {
      await loadAll()
    }
  } finally {
    confirmLoading.value = false
  }
}

async function refreshPlanData() {
  await loadPlan()
  history.value = await listPlanHistory()
  calendar.value = await listPlanCalendar()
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
function openReschedule(session: SessionView) {
  rescheduleSessionTarget.value = session
  rescheduleForm.newDate = session.date
  rescheduleForm.slot = session.slot
  rescheduleError.value = ''
  rescheduleDialog.value = true
}

async function submitReschedule() {
  if (!rescheduleSessionTarget.value || rescheduleSubmitting.value) return
  if (!rescheduleForm.newDate) {
    rescheduleError.value = '请选择新日期'
    return
  }
  rescheduleSubmitting.value = true
  rescheduleError.value = ''
  try {
    await rescheduleSession(rescheduleSessionTarget.value.id, {
      newDate: rescheduleForm.newDate,
      slot: rescheduleForm.slot,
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
      <div v-if="activePlanNotice" class="plan-alert plan-alert--warn prefill-hint active-plan-alert" role="status">
        <el-icon><Warning /></el-icon>
        <p>{{ activePlanNotice }}</p>
      </div>
      <div v-if="prescriptionPrefillError" class="plan-alert plan-alert--warn prefill-hint prescription-prefill-error" role="alert">
        <el-icon><Warning /></el-icon>
        <p>{{ prescriptionPrefillError }}</p>
      </div>
      <div
        v-if="prescriptionPrefillApplied"
        class="plan-alert prefill-hint prescription-prefill-alert"
        :class="prescriptionPrefillFocusMissing ? 'plan-alert--warn' : 'plan-alert--info'"
        role="status"
      >
        <el-icon><InfoFilled /></el-icon>
        <div>
          <p>{{ PRESCRIPTION_PLAN_PREFILL_NOTICE }}</p>
          <p v-if="prescriptionPrefillDetail" class="prefill-detail">{{ prescriptionPrefillDetail }}</p>
        </div>
      </div>

      <!-- 当前计划 -->
      <section v-if="plan" class="hc-card hc-card--padded plan-head">
        <div class="plan-head__top">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>本周计划 · 周起始 {{ plan.weekStart }}</div>
            <h2>关注项目：{{ plan.goalItemName }}</h2>
            <p class="muted">
              依据成绩 #{{ plan.testId }}（修订 {{ plan.testRevision }}）· 策略 {{ plan.strategyVersion }} · 确认于 {{ formatDateTime(plan.confirmedAt) }}
            </p>
          </div>
          <div class="plan-head__tags">
            <el-tag :type="planStatusType" effect="light">{{ plan.statusLabel }}</el-tag>
            <el-tag size="small" type="info" effect="plain">{{ plan.sessions.length }} 个课次</el-tag>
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

        <div class="plan-head__actions">
          <el-button v-if="plan.status === 'ACTIVE'" plain @click="openPause">暂停计划</el-button>
          <el-button v-if="plan.status === 'PAUSED'" type="primary" :loading="resumeSubmitting" @click="onResumeRequest">申请恢复（需教师确认）</el-button>
          <el-button v-if="plan.status === 'FROZEN' || plan.status === 'COMPLETED'" type="primary" @click="openReplan">重新生成计划</el-button>
          <el-button v-if="plan.editable && !showPreviewForm" plain @click="showPreviewForm = true">查看预览条件</el-button>
        </div>
        <p v-if="plan.editableNote && plan.status !== 'FROZEN'" class="muted plan-head__edit-note">{{ plan.editableNote }}</p>
        <ul v-if="plan.notices.length" class="notice-list">
          <li v-for="(n, i) in plan.notices" :key="i">{{ n }}</li>
        </ul>

        <div class="session-list">
          <article v-for="s in plan.sessions" :key="s.id" class="session-card" :class="{ 'session-card--cancelled': s.status === 'CANCELLED' }">
            <div class="session-card__head">
              <div class="session-card__when">
                <el-icon><Calendar /></el-icon>
                <strong>{{ s.date }}（{{ WEEKDAY_LABELS[s.day] || '—' }}）{{ s.startTime }}</strong>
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
                <p class="session-card__why">为什么安排它：{{ s.reason }}</p>
                <p class="session-card__desc">{{ s.description }}</p>
                <details class="session-card__detail">
                  <summary>动作说明、热身、放松与停止提示</summary>
                  <dl>
                    <div><dt>做法</dt><dd>{{ s.instructions || '—' }}</dd></div>
                    <div><dt>热身</dt><dd>{{ s.warmup || '—' }}</dd></div>
                    <div><dt>放松</dt><dd>{{ s.cooldown || '—' }}</dd></div>
                    <div><dt>停止提示</dt><dd>{{ s.stopTips || '如有不适应立即停止并告知教师。' }}</dd></div>
                  </dl>
                </details>
                <div v-if="s.log" class="session-card__log">
                  <span>已反馈：{{ outcomeLabel(s.log.outcome) }}</span>
                  <span v-if="s.log.actualMinutes !== null">实际 {{ s.log.actualMinutes }} 分钟</span>
                  <span v-if="s.log.rpe !== null">RPE {{ s.log.rpe }}</span>
                  <el-tag v-if="s.log.discomfort" size="small" type="danger" effect="light">报告不适</el-tag>
                  <span class="muted">更新于 {{ formatDateTime(s.log.updatedAt) }}</span>
                </div>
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
              </div>
            </div>
          </article>
        </div>
      </section>

      <!-- 预览 / 生成表单 -->
      <section v-if="!plan || showPreviewForm" class="block">
        <div class="section-head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>{{ plan ? '重新生成' : '生成新计划' }}</div>
            <h2>预览训练安排（先看再确认）</h2>
          </div>
          <div class="section-head__side">
            <PageHelpTip
              label="预览说明"
              content="选择关注项目、可用时段、场地与器材；系统只会在已启用且通过审核的模板里排课，预览不会写入计划。"
            />
          </div>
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
            <div class="form-field">
              <span>可用星期（可多选）</span>
              <div class="chip-group">
                <button
                  v-for="d in dayOptions"
                  :key="d.value"
                  type="button"
                  class="chip"
                  :class="{ 'chip--active': previewForm.days.includes(d.value) }"
                  @click="toggleDay(d.value)"
                >
                  {{ d.label }}
                </button>
              </div>
            </div>
            <label class="form-field">
              <span>时段</span>
              <el-select v-model="previewForm.slot" style="width: 140px">
                <el-option v-for="o in slotOptions" :key="o.value" :label="o.label" :value="o.value" />
              </el-select>
            </label>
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
        <div v-if="preview" class="hc-card hc-card--padded preview-result">
          <div class="preview-result__head">
            <div>
              <h3>预览结果：{{ preview.focusItemName }} · 目标每周 {{ preview.targetSessions }} 次 · 周起始 {{ preview.weekStart }}</h3>
              <p class="muted">预留 {{ preview.sessions.length }} 节；预览 {{ formatDateTime(preview.expiresAt) }} 前有效，确认前不会生成计划。</p>
            </div>
            <el-tag :type="preview.feasible ? 'success' : 'warning'" effect="light">{{ preview.feasible ? '可以确认' : '不可确认' }}</el-tag>
          </div>
          <div v-if="preview.conflictMessage" class="plan-alert plan-alert--warn">
            <el-icon><Warning /></el-icon>
            <p>{{ preview.conflictMessage }}</p>
          </div>
          <div class="preview-sessions">
            <div v-for="(s, i) in preview.sessions" :key="i" class="preview-session">
              <div class="preview-session__when">
                <strong>{{ s.date }}（{{ WEEKDAY_LABELS[s.day] || '—' }}）{{ s.startTime }}</strong>
                <span class="mono">{{ s.templateCode }}</span>
              </div>
              <div class="preview-session__body">
                <h4>{{ s.name }}</h4>
                <p class="muted">{{ s.durationMinutes }} 分钟 · 强度 {{ s.intensityLow }}–{{ s.intensityHigh }} / 10 · {{ s.venue }} · 器材 {{ s.equipment.length ? s.equipment.join('、') : '无' }}</p>
                <p>{{ s.reason }}</p>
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
            <el-button type="primary" :disabled="!preview.feasible" :loading="confirmLoading" @click="onConfirm">
              确认这份计划
            </el-button>
            <span class="muted">确认时会记录幂等键，重复点击不会生成多份计划。</span>
          </div>
        </div>
      </section>

      <!-- 本周日历 -->
      <section v-if="calendar.length" class="block">
        <div class="section-head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>训练日历</div>
            <h2>本周及下一周课次</h2>
          </div>
          <div class="section-head__side">
            <PageHelpTip
              label="课次说明"
              content="按日期展示所有课次（含已取消），便于安排作息。"
            />
          </div>
        </div>
        <div class="calendar-grid">
          <div v-for="c in calendar" :key="`${c.id}-${c.date}`" class="calendar-cell" :class="{ 'calendar-cell--cancelled': c.status === 'CANCELLED' }">
            <span class="calendar-cell__date">{{ c.date.slice(5) }} {{ WEEKDAY_LABELS[c.day] || '' }} {{ c.startTime }}</span>
            <strong>{{ c.status === 'CANCELLED' ? '已取消' : c.name }}</strong>
            <small>{{ c.durationMinutes }} 分钟 · 强度 {{ c.intensityLow }}–{{ c.intensityHigh }}</small>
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

    <!-- 改期 -->
    <el-dialog v-model="rescheduleDialog" title="改期" width="min(440px, 94vw)" :close-on-click-modal="false">
      <el-form label-width="100px" label-position="left">
        <el-form-item label="当前安排">
          <span>{{ rescheduleSessionTarget?.date }} {{ rescheduleSessionTarget?.startTime }} · {{ rescheduleSessionTarget?.name }}</span>
        </el-form-item>
        <el-form-item label="新日期">
          <el-date-picker v-model="rescheduleForm.newDate" type="date" value-format="YYYY-MM-DD" placeholder="选择新日期" />
        </el-form-item>
        <el-form-item label="时段">
          <el-select v-model="rescheduleForm.slot" style="width: 140px">
            <el-option v-for="o in slotOptions" :key="o.value" :label="o.label" :value="o.value" />
          </el-select>
        </el-form-item>
      </el-form>
      <p class="muted dialog-tip">仅可调整到本计划周期内尚未过去的日期，且不能与同计划其他课次冲突。</p>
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
.preview-result__actions {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}
.preview-result__actions .muted {
  font-size: var(--text-xs);
}
.calendar-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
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
