<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Calendar, CircleCheck, FirstAidKit, InfoFilled, Promotion, RefreshRight } from '@element-plus/icons-vue'
import ApprovalTimeline from '@/components/ApprovalTimeline.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import {
  createPrescription,
  getMyPrescriptionTimeline,
  listMyPrescriptions,
  submitPrescription,
  type PrescriptionTimelineEvent,
  type PrescriptionView,
  type ScreeningRequest,
} from '@/api/ext'
import { ApiError } from '@/api/http'
import { formatDateTime } from '@/utils/format'
import { itemLabel, itemNames, loadItemNameMap, rpeLevelLabel } from '@/utils/extLabels'
import {
  approvalStatusLabel,
  approvalStatusTone,
  rejectionComment,
  timelineToSteps,
} from '@/utils/prescriptionApproval'

const HIGH_FIELDS: { key: keyof ScreeningRequest; label: string; hint: string }[] = [
  { key: 'chestPainOrDizziness', label: '胸痛、胸闷、头晕或晕厥', hint: '运动时或运动后出现' },
  { key: 'cardioCerebrovascularDisease', label: '已知心血管、脑血管或代谢性疾病', hint: '如先天性心脏病、严重心律失常等' },
  { key: 'uncontrolledHypertension', label: '未控制的高血压', hint: '血压控制不稳定或正在调整药物' },
  { key: 'recentSurgeryOrFracture', label: '近期手术或骨折', hint: '尚未完全康复或医生建议限制运动' },
  { key: 'pregnancyOrPostpartum', label: '妊娠期或产后恢复期', hint: '需在医生指导下运动' },
  { key: 'severeAsthmaOrBreathless', label: '严重哮喘或不明原因呼吸困难', hint: '轻微活动即出现气促' },
  { key: 'infectiousOrFever', label: '发热或急性感染期', hint: '感冒发热、腹泻等急性期' },
  { key: 'otherHighRisk', label: '其他医生建议暂缓剧烈运动的情况', hint: '如严重贫血、未控制甲亢等' },
  { key: 'discomfortDuringExercise', label: '既往运动中曾出现明显不适', hint: '心悸、胸痛、头晕、恶心等' },
]

const MEDIUM_FIELDS: { key: keyof ScreeningRequest; label: string; hint: string }[] = [
  { key: 'chronicDiseaseOrMedication', label: '慢性疾病或长期服药', hint: '需根据病情控制运动强度' },
  { key: 'recentSedentaryOrFatigue', label: '近期久坐少动或持续疲劳', hint: '近 3 个月缺乏规律运动' },
  { key: 'injuryHistory', label: '既往运动损伤或关节不适', hint: '如踝、膝、腰背旧伤' },
]

function emptyScreening(): ScreeningRequest {
  const s: Record<string, boolean> = {}
  for (const f of [...HIGH_FIELDS, ...MEDIUM_FIELDS]) s[f.key] = false
  return s as ScreeningRequest
}

const route = useRoute()
const router = useRouter()
const screening = reactive<ScreeningRequest>(emptyScreening())
const creating = ref(false)
const loading = ref(true)
const loadError = ref('')
const prescriptions = ref<PrescriptionView[]>([])
const selectedId = ref<number | null>(null)
const submittingId = ref<number | null>(null)
const regeneratingId = ref<number | null>(null)
const itemNameMap = ref<Record<string, string>>({})

// 审批时间轴来自服务端只读接口（ext_ai_audit_log 聚合），不再由前端按当前状态拼接。
const timeline = ref<PrescriptionTimelineEvent[]>([])
const timelineLoading = ref(false)
const timelineError = ref('')
let timelineSeq = 0

const LEVEL_LABELS: Record<string, string> = {
  LOW: '低风险',
  MEDIUM: '中风险',
  HIGH: '高风险',
}

const selected = computed(() => prescriptions.value.find((p) => p.id === selectedId.value) || prescriptions.value[0] || null)
const timelineSteps = computed(() => timelineToSteps(timeline.value))
const rejectionReason = computed(() => rejectionComment(selected.value, timeline.value))

/** 通知直达链接中的 prescriptionId：仅接受正整数，避免异常 query 影响选中项。 */
const linkedPrescriptionId = computed<number | null>(() => {
  const raw = Array.isArray(route.query.prescriptionId) ? route.query.prescriptionId[0] : route.query.prescriptionId
  const id = Number(raw)
  return Number.isFinite(id) && id > 0 ? Math.trunc(id) : null
})

async function loadTimeline(id: number) {
  const seq = ++timelineSeq
  timelineLoading.value = true
  timelineError.value = ''
  try {
    const events = await getMyPrescriptionTimeline(id)
    if (seq === timelineSeq && selected.value?.id === id) {
      timeline.value = Array.isArray(events) ? events : []
    }
  } catch (err) {
    if (seq === timelineSeq) {
      timeline.value = []
      timelineError.value = errorMessage(err)
    }
  } finally {
    if (seq === timelineSeq) {
      timelineLoading.value = false
    }
  }
}

/** 仅已通过教师复核且非高风险的处方可联动生成周计划；HIGH 始终严禁展示入口。 */
const canCreatePlanFromPrescription = computed(() => {
  const p = selected.value
  return !!p && p.state === 'APPROVED' && p.screeningLevel !== 'HIGH'
})

/** 只携带 prescriptionId 跳转，由周计划页重新向服务端拉取并复验，不在 URL 裸传预填参数。 */
function goCreatePlanFromPrescription() {
  const p = selected.value
  if (!p || p.state !== 'APPROVED' || p.screeningLevel === 'HIGH') return
  void router.push({
    path: '/student/growth/plan',
    query: { prescriptionId: String(p.id) },
  })
}

/** 关注项目：把 run50 这类编码显示成“50 米跑（run50）” */
const focusLabel = computed(() => {
  const codes = selected.value?.fittVpDraft?.focusItems || []
  return codes.map((code) => itemLabel(code, itemNameMap.value)).join('、') || '—'
})

/** 体测弱项标签：把 “run50,jump” 显示成“50 米跑（run50）、立定跳远（jump）” */
const weaknessLabel = computed(() => itemNames(selected.value?.weaknessTags, itemNameMap.value))

function errorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : '请求失败，请稍后重试'
}

function levelTone(level: string): 'success' | 'warning' | 'danger' {
  if (level === 'LOW') return 'success'
  if (level === 'MEDIUM') return 'warning'
  return 'danger'
}

async function loadList(preserveSelection = true) {
  loading.value = true
  loadError.value = ''
  try {
    prescriptions.value = await listMyPrescriptions()
    const linkedId = linkedPrescriptionId.value
    if (linkedId && prescriptions.value.some((p) => p.id === linkedId)) {
      // 通知点击直达处方详情：优先选中链接指定记录。
      selectedId.value = linkedId
    } else if (!preserveSelection || !prescriptions.value.some((p) => p.id === selectedId.value)) {
      selectedId.value = prescriptions.value[0]?.id ?? null
    }
  } catch (err) {
    loadError.value = errorMessage(err)
  } finally {
    loading.value = false
  }
}

async function handleCreate() {
  if (creating.value) return
  creating.value = true
  try {
    const created = await createPrescription({ testId: null, screening: { ...screening } })
    prescriptions.value = [created, ...prescriptions.value.filter((p) => p.id !== created.id)]
    selectedId.value = created.id
    if (created.state === 'REFERRAL_ONLY') {
      ElMessage.warning('筛查结果为高风险：仅提供转诊建议，不生成训练处方')
    } else {
      ElMessage.success('已生成 FITT-VP 训练指南草案，请确认后提交教师复核')
    }
  } catch (err) {
    ElMessage.error(errorMessage(err))
  } finally {
    creating.value = false
  }
}

async function handleSubmit(p: PrescriptionView) {
  if (submittingId.value) return
  submittingId.value = p.id
  try {
    const updated = await submitPrescription(p.id)
    prescriptions.value = prescriptions.value.map((item) => (item.id === updated.id ? updated : item))
    ElMessage.success('已提交教师复核')
    void loadTimeline(updated.id)
  } catch (err) {
    ElMessage.error(errorMessage(err))
  } finally {
    submittingId.value = null
  }
}

/**
 * 已驳回记录禁止原地修改：基于当前筛查选项新建一条 DRAFT，原 REJECTED 记录与时间轴保留。
 */
async function handleRegenerate(p: PrescriptionView) {
  if (creating.value || regeneratingId.value) return
  regeneratingId.value = p.id
  try {
    const created = await createPrescription({ testId: null, screening: { ...screening } })
    prescriptions.value = [created, ...prescriptions.value.filter((item) => item.id !== created.id)]
    selectedId.value = created.id
    if (created.state === 'REFERRAL_ONLY') {
      ElMessage.warning('新筛查结果为高风险：仅提供转诊建议，不生成训练处方')
    } else {
      ElMessage.success(`已生成新草案 #${created.id}；原驳回记录 #${p.id} 与审批时间轴保留`)
    }
  } catch (err) {
    ElMessage.error(errorMessage(err))
  } finally {
    regeneratingId.value = null
  }
}

// 选中处方变化时重新拉取时间轴，避免旧处方节点残留。
watch(
  () => selected.value?.id,
  (id) => {
    timelineSeq += 1
    timeline.value = []
    timelineError.value = ''
    timelineLoading.value = false
    if (id) void loadTimeline(id)
  },
  { immediate: true },
)

// 通知链接在同一页面内变更 prescriptionId 时同步选中；列表未加载时重新拉取。
watch(
  () => route.query.prescriptionId,
  (raw) => {
    const id = linkedPrescriptionId.value
    if (!id) return
    if (prescriptions.value.some((p) => p.id === id)) {
      selectedId.value = id
    } else if (raw !== undefined) {
      void loadList()
    }
  },
)

onMounted(() => {
  loadList(false)
  loadItemNameMap().then((map) => {
    itemNameMap.value = map
  })
})
</script>

<template>
  <div class="ext-page">
    <PageHeader
      eyebrow="学生端 · 训练指南"
      title="健康筛查与训练指南"
      description="先完成 PAR-Q+ / ACSM 健康筛查：高风险仅给出转诊建议、不生成处方；低/中风险生成 FITT-VP 草案，须经体育教师复核通过后方可执行。"
    />

    <div class="training-grid">
      <section class="panel screening-panel">
        <div class="panel__head">
          <div>
            <h2>运动前健康筛查</h2>
          </div>
          <PageHelpTip label="筛查说明" content="请如实勾选，筛查结果仅用于生成参考性训练指南与转诊建议。" />
        </div>

        <h3 class="group-title group-title--danger">高风险项（任一项勾选即进入转诊流程）</h3>
        <div class="check-list">
          <label v-for="f in HIGH_FIELDS" :key="f.key" class="check-item" :class="{ 'check-item--on': screening[f.key] }">
            <el-checkbox v-model="(screening as Record<string, any>)[f.key]">{{ f.label }}</el-checkbox>
            <small>{{ f.hint }}</small>
          </label>
        </div>

        <h3 class="group-title group-title--warning">中风险项（勾选后仅生成中风险草案，仍须教师复核）</h3>
        <div class="check-list">
          <label v-for="f in MEDIUM_FIELDS" :key="f.key" class="check-item" :class="{ 'check-item--on': screening[f.key] }">
            <el-checkbox v-model="(screening as Record<string, any>)[f.key]">{{ f.label }}</el-checkbox>
            <small>{{ f.hint }}</small>
          </label>
        </div>

        <div class="form-actions">
          <el-button :loading="creating" type="primary" @click="handleCreate">生成训练指南草案</el-button>
        </div>
      </section>

      <section class="panel">
        <div class="panel__head">
          <div>
            <h2>我的训练指南</h2>
          </div>
          <div class="panel__head__side">
            <PageHelpTip label="指南说明" content="按最新发布体测生成，历史记录保留在下方列表。" />
            <el-button text :loading="loading" @click="loadList()">
              <el-icon><RefreshRight /></el-icon><span>刷新</span>
            </el-button>
          </div>
        </div>

        <StatePanel v-if="loading && prescriptions.length === 0" type="loading" compact />
        <StatePanel v-else-if="loadError" type="error" compact title="列表加载失败" :description="loadError" @retry="loadList()" />
        <StatePanel
          v-else-if="prescriptions.length === 0"
          type="empty"
          compact
          title="还没有训练指南"
          description="完成左侧健康筛查后，将在这里看到生成的草案与复核状态。"
        />

        <template v-else>
          <div class="rx-tabs">
            <button
              v-for="p in prescriptions"
              :key="p.id"
              type="button"
              class="rx-tab"
              :class="{ 'rx-tab--active': selected?.id === p.id }"
              @click="selectedId = p.id"
            >
              <span class="rx-tab__top">
                <strong>#{{ p.id }}</strong>
                <span class="tag-inline" :class="`tag-inline--${levelTone(p.screeningLevel)}`">{{ LEVEL_LABELS[p.screeningLevel] || p.screeningLevel }}</span>
                <StatusTag :status="p.state" :label="approvalStatusLabel(p.state)" />
              </span>
              <small>{{ formatDateTime(p.createdAt) }}</small>
            </button>
          </div>

          <div v-if="selected" class="rx-detail">
            <div class="rx-detail__head">
              <div>
                <h3>训练指南 #{{ selected.id }}</h3>
                <p>{{ selected.statusNote || '—' }}</p>
              </div>
              <div class="rx-detail__badges">
                <span class="approval-badge" :class="`approval-badge--${approvalStatusTone(selected.state)}`" data-testid="approval-status">
                  审批状态：{{ approvalStatusLabel(selected.state) }}
                </span>
                <StatusTag :status="selected.state" :label="approvalStatusLabel(selected.state)" />
              </div>
            </div>

            <div v-if="selected.screeningLevel === 'HIGH' || selected.state === 'REFERRAL_ONLY'" class="referral">
              <div class="referral__title">
                <el-icon><FirstAidKit /></el-icon>
                <strong>{{ selected.screeningLevel === 'HIGH' ? '高风险转诊：建议先完成医学评估，不提供训练处方' : '经教师复核升级转诊：建议先完成医学评估，暂不执行训练处方' }}</strong>
              </div>
              <p>{{ selected.referralAdvice || '请携带筛查结果前往校医院或正规医疗机构进行运动风险评估，经医生许可后再开始训练。' }}</p>
              <p class="referral__note">系统已阻断该记录进入执行态，不能提交复核、不能生成周计划或直接执行。</p>
            </div>

            <div v-if="selected.state === 'REJECTED'" class="rejected-box" role="alert">
              <strong>教师已驳回该处方</strong>
              <p class="rejected-box__comment">驳回意见：{{ rejectionReason }}</p>
              <p class="rejected-box__note">原驳回记录与审批时间轴不可修改；请调整左侧健康筛查选项后点击「重新生成新草案」，系统将新建一条待提交草案并保留本条记录。</p>
            </div>

            <template v-if="selected.fittVpDraft">
              <div class="fitt-grid">
                <div class="fitt-item">
                  <span class="fitt-label">F · 频次 Frequency<em>每周练几次</em></span>
                  <strong>每周 {{ selected.fittVpDraft.frequency?.sessionsPerWeek }} 次</strong>
                  <p>{{ selected.fittVpDraft.frequency?.note }}</p>
                </div>
                <div class="fitt-item">
                  <span class="fitt-label">I · 强度 Intensity<em title="RPE">主观疲劳感觉（0–10 分，越高越累）</em></span>
                  <strong>疲劳评分 {{ selected.fittVpDraft.intensity?.rpeLow }}–{{ selected.fittVpDraft.intensity?.rpeHigh }} · {{ rpeLevelLabel(selected.fittVpDraft.intensity?.rpeLow, selected.fittVpDraft.intensity?.rpeHigh) }}</strong>
                  <p>{{ selected.fittVpDraft.intensity?.note }}</p>
                </div>
                <div class="fitt-item">
                  <span class="fitt-label">T · 时间 Time<em>每次练多久</em></span>
                  <strong>每次 {{ selected.fittVpDraft.time?.minutesLow }}–{{ selected.fittVpDraft.time?.minutesHigh }} 分钟</strong>
                  <p>{{ selected.fittVpDraft.time?.note }}</p>
                </div>
                <div class="fitt-item">
                  <span class="fitt-label">V · 总量 Volume<em>每周总共练多久</em></span>
                  <strong>每周 {{ selected.fittVpDraft.volume?.weeklyMinutesLow }}–{{ selected.fittVpDraft.volume?.weeklyMinutesHigh }} 分钟</strong>
                  <p>{{ selected.fittVpDraft.volume?.note }}</p>
                </div>
              </div>

              <div class="type-row">
                <div>
                  <span class="fitt-label">T · 类型 Type<em>具体练什么</em></span>
                  <ul>
                    <li><strong>有氧：</strong>{{ (selected.fittVpDraft.type?.aerobic || []).join('、') || '—' }}</li>
                    <li><strong>力量：</strong>{{ (selected.fittVpDraft.type?.strength || []).join('、') || '—' }}</li>
                    <li><strong>柔韧：</strong>{{ (selected.fittVpDraft.type?.flexibility || []).join('、') || '—' }}</li>
                  </ul>
                </div>
                <div>
                  <span class="fitt-label">关注项目<em>本次重点提升的体测项目</em></span>
                  <p class="focus-codes" :title="focusLabel">{{ focusLabel.replace(/（[\w-]+）/g, '') }}</p>
                  <span v-if="weaknessLabel" class="weakness-tags" :title="weaknessLabel">体测弱项：{{ weaknessLabel.replace(/（[\w-]+）/g, '') }}</span>
                </div>
              </div>

              <div class="note-block">
                <span class="fitt-label">P · 进阶 Progression<em>以后怎么提高难度</em></span>
                <p>{{ selected.fittVpDraft.progression?.note }}</p>
              </div>
              <div class="note-block note-block--safety">
                <span class="fitt-label">安全提示 Safety<em>出现以下情况立即停止</em></span>
                <ul>
                  <li v-for="(s, i) in selected.fittVpDraft.safety || []" :key="i">{{ s }}</li>
                </ul>
              </div>

              <div class="rx-actions">
                <span v-if="selected.executable && selected.screeningLevel !== 'HIGH'" class="exec-badge"><el-icon><CircleCheck /></el-icon>已通过教师复核，可按草案执行</span>
                <el-button
                  v-else-if="selected.state === 'DRAFT'"
                  type="primary"
                  :loading="submittingId === selected.id"
                  @click="handleSubmit(selected)"
                >
                  <el-icon><Promotion /></el-icon><span>提交教师复核</span>
                </el-button>
                <span v-else-if="selected.state === 'PENDING_REVIEW'" class="muted-note">已提交，等待体育教师审批</span>
                <el-button
                  v-else-if="selected.state === 'REJECTED'"
                  type="primary"
                  :loading="regeneratingId === selected.id"
                  @click="handleRegenerate(selected)"
                >
                  <el-icon><RefreshRight /></el-icon><span>重新生成新草案</span>
                </el-button>
                <el-button
                  v-if="canCreatePlanFromPrescription"
                  type="primary"
                  class="plan-link-btn"
                  @click="goCreatePlanFromPrescription"
                >
                  <el-icon><Calendar /></el-icon><span>按指南一键生成计划草案</span>
                </el-button>
              </div>
            </template>

            <!-- 审批时间轴：来自服务端只读接口，覆盖生成/提交/通过/驳回/修订/升级转诊/高风险转诊 -->
            <div class="approval-section">
              <div class="approval-section__head">
                <h3 class="approval-section__title">审批时间轴</h3>
                <el-button text size="small" :loading="timelineLoading" @click="selected && loadTimeline(selected.id)">刷新</el-button>
              </div>
              <p v-if="timelineError" class="approval-error" role="alert">
                {{ timelineError }}
                <el-button link type="primary" @click="selected && loadTimeline(selected.id)">重试</el-button>
              </p>
              <p v-else-if="timelineLoading && timelineSteps.length === 0" class="muted-note">正在加载审批时间轴…</p>
              <ApprovalTimeline v-else-if="timelineSteps.length" :steps="timelineSteps" label="训练指南审批时间轴" />
              <p v-else class="muted-note">暂无审批记录</p>
            </div>

            <p v-if="selected.disclaimer" class="disclaimer"><el-icon><InfoFilled /></el-icon>{{ selected.disclaimer }}</p>
          </div>
        </template>
      </section>
    </div>
  </div>
</template>

<style scoped>
.ext-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.training-grid {
  display: grid;
  grid-template-columns: 420px minmax(0, 1fr);
  gap: var(--space-5);
  align-items: start;
}

.panel {
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  padding: 20px;
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.panel__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-3);
}

.panel__head__side {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.panel__head h2 {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}

.panel__head p {
  margin-top: 4px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.5;
}

.group-title {
  font-size: var(--text-xs);
  font-weight: 600;
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  border-left: 3px solid var(--color-border-strong);
}

.group-title--danger {
  color: var(--color-danger);
  background: var(--color-danger-soft);
  border-left-color: var(--color-danger);
}

.group-title--warning {
  color: var(--color-warning);
  background: var(--color-warning-soft);
  border-left-color: var(--color-warning);
}

.check-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.check-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  cursor: pointer;
  transition: background-color var(--motion-fast);
}

.check-item--on {
  background: var(--color-warning-soft);
  box-shadow: inset 3px 0 0 var(--color-warning-border);
}

.check-item small {
  margin-left: 24px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  padding-top: var(--space-2);
}

.rx-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  padding-bottom: var(--space-1);
}

.rx-tab {
  flex: none;
  min-width: 150px;
  text-align: left;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
  color: var(--color-text-secondary);
  transition: background-color var(--motion-fast), color var(--motion-fast);
}

.rx-tab--active {
  background: var(--color-primary-soft);
  color: var(--color-text-primary);
  box-shadow: inset 3px 0 0 var(--color-primary);
}

.rx-tab__top {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.rx-tab small {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.tag-inline {
  font-size: var(--text-2xs);
  padding: 1px 6px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border);
  background: var(--color-bg-surface);
}

.tag-inline--success { color: var(--color-success); border-color: var(--color-success-border); background: var(--color-success-soft); }
.tag-inline--warning { color: var(--color-warning); border-color: var(--color-warning-border); background: var(--color-warning-soft); }
.tag-inline--danger { color: var(--color-danger); border-color: var(--color-danger-border); background: var(--color-danger-soft); }
.tag-inline--info { color: var(--color-info); border-color: var(--color-info-border); background: var(--color-info-soft); }
.tag-inline--neutral { color: var(--color-text-secondary); }

.rx-detail {
  border-top: 1px solid var(--color-border-light);
  padding-top: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.rx-detail__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-3);
}

.rx-detail__head h3 {
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--color-text-primary);
}

.rx-detail__head p {
  margin-top: 4px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.5;
}

.rx-detail__badges {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: var(--space-2);
  min-width: 0;
}

.approval-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1.5;
  border: 1px solid var(--color-border);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
}

.approval-badge--success {
  color: var(--color-success);
  background: var(--color-success-soft);
  border-color: var(--color-success-border);
}

.approval-badge--warning {
  color: var(--color-warning);
  background: var(--color-warning-soft);
  border-color: var(--color-warning-border);
}

.approval-badge--danger {
  color: var(--color-danger);
  background: var(--color-danger-soft);
  border-color: var(--color-danger-border);
}

.rejected-box {
  border-left: 3px solid var(--color-danger);
  background: var(--color-danger-soft);
  border-radius: var(--radius-md);
  padding: var(--space-3) var(--space-4);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.rejected-box strong {
  font-size: var(--text-sm);
  color: var(--color-danger);
}

.rejected-box__comment {
  font-size: var(--text-sm);
  line-height: 1.7;
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}

.rejected-box__note {
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-text-tertiary);
  overflow-wrap: anywhere;
}

.referral {
  border: 0;
  border-left: 3px solid var(--color-danger-border);
  background: var(--color-danger-soft);
  border-radius: var(--radius-md);
  padding: var(--space-4);
}

.referral__title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-danger);
  font-size: var(--text-base);
}

.referral p {
  margin-top: var(--space-2);
  font-size: var(--text-sm);
  line-height: 1.7;
  color: var(--color-text-primary);
}

.referral__note {
  color: var(--color-text-tertiary) !important;
  font-size: var(--text-xs) !important;
}

.fitt-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.fitt-item {
  background: var(--color-bg-muted);
  border-radius: var(--radius-md);
  padding: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.fitt-label {
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--color-primary);
  letter-spacing: 0.02em;
}

.fitt-label em {
  display: block;
  margin-top: 2px;
  font-style: normal;
  font-weight: 500;
  color: var(--color-text-tertiary);
  letter-spacing: 0;
}

.fitt-item strong {
  font-size: var(--text-base);
  color: var(--color-text-primary);
}

.fitt-item p,
.note-block p {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  line-height: 1.6;
}

.type-row {
  display: grid;
  grid-template-columns: 1.4fr 1fr;
  gap: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border-light);
}

.type-row ul {
  margin-top: 4px;
  padding-left: 16px;
  font-size: var(--text-sm);
  line-height: 1.8;
  color: var(--color-text-secondary);
}

.focus-codes {
  margin-top: 4px;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}

.weakness-tags {
  display: inline-block;
  margin-top: 4px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.note-block {
  padding: var(--space-3);
  border: 0;
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
}

.note-block ul {
  margin-top: 4px;
  padding-left: 16px;
  font-size: var(--text-sm);
  line-height: 1.7;
  color: var(--color-text-secondary);
}

.note-block--safety {
  border-left: 3px solid var(--color-warning-border);
  background: var(--color-warning-soft);
}

.approval-section {
  border-top: 1px solid var(--color-border-light);
  padding-top: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.approval-section__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.approval-section__title {
  margin: 0;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}

.approval-error {
  margin: 0;
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-danger);
  overflow-wrap: anywhere;
}

.rx-actions {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.plan-link-btn {
  max-width: 100%;
  height: auto;
  min-height: 32px;
  padding-block: 6px;
  white-space: normal;
  text-align: left;
}

.plan-link-btn :deep(span) {
  white-space: normal;
}

.exec-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-success);
}

.muted-note {
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
}

.disclaimer {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.6;
  border-top: 1px dashed var(--color-border);
  padding-top: var(--space-3);
}

@media (max-width: 1100px) {
  .training-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .fitt-grid,
  .type-row {
    grid-template-columns: 1fr;
  }

  .rx-detail__head {
    flex-wrap: wrap;
  }

  .rx-detail__badges {
    justify-content: flex-start;
  }
}
</style>
