<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Check, Close, EditPen, RefreshRight, Warning } from '@element-plus/icons-vue'
import ApprovalTimeline from '@/components/ApprovalTimeline.vue'
import PageHeader from '@/components/PageHeader.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import {
  getTeacherPrescription,
  getTeacherPrescriptionTimeline,
  listTeacherPrescriptions,
  reviewPrescription,
  type FittVpDraft,
  type PrescriptionTimelineEvent,
  type PrescriptionView,
  type ScreeningLevel,
} from '@/api/ext'
import { ApiError } from '@/api/http'
import { formatDateTime } from '@/utils/format'
import { readStringQuery, useRouteQuery } from '@/utils/queryState'
import { itemLabel, itemNames, loadItemNameMap, rpeLevelLabel } from '@/utils/extLabels'
import {
  approvalStatusLabel,
  approvalStatusTone,
  rejectionComment,
  timelineToSteps,
} from '@/utils/prescriptionApproval'

const STATE_OPTIONS = [
  { value: 'PENDING_REVIEW', label: '待复核' },
  { value: '', label: '全部状态' },
  { value: 'APPROVED', label: '已通过' },
  { value: 'REJECTED', label: '已驳回' },
  { value: 'DRAFT', label: '学生草稿' },
  { value: 'REFERRAL_ONLY', label: '仅转诊' },
]

const STATE_LABELS: Record<string, string> = {
  DRAFT: '学生草稿',
  PENDING_REVIEW: '待复核',
  APPROVED: '已通过',
  REJECTED: '已驳回',
  REFERRAL_ONLY: '仅转诊建议',
}

const LEVEL_LABELS: Record<string, string> = { LOW: '低风险', MEDIUM: '中风险', HIGH: '高风险' }

type LevelFilter = 'ALL' | ScreeningLevel
const LEVEL_OPTIONS: { value: LevelFilter; label: string }[] = [
  { value: 'ALL', label: '全部风险' },
  { value: 'LOW', label: '低风险' },
  { value: 'MEDIUM', label: '中风险' },
  { value: 'HIGH', label: '高风险' },
]
const LEVEL_VALUES = ['ALL', 'LOW', 'MEDIUM', 'HIGH'] as const
// URL 状态值使用显式 ALL 表达“全部状态”，避免空字符串被后端误当作缺省待复核。
const STATE_QUERY_VALUES = ['PENDING_REVIEW', 'ALL', 'APPROVED', 'REJECTED', 'DRAFT', 'REFERRAL_ONLY'] as const

const route = useRoute()
const routeQuery = useRouteQuery(route)

function readStateQuery(query: Record<string, unknown>): string {
  const raw = query.state
  if (typeof raw !== 'string') return 'PENDING_REVIEW'
  if (!(STATE_QUERY_VALUES as readonly string[]).includes(raw)) return 'PENDING_REVIEW'
  return raw === 'ALL' ? '' : raw
}

const stateFilter = ref(readStateQuery(route.query))
const levelFilter = ref<LevelFilter>(readStringQuery(route.query, 'level', LEVEL_VALUES, 'ALL'))
const loading = ref(true)
const loadError = ref('')
const items = ref<PrescriptionView[]>([])
const selected = ref<PrescriptionView | null>(null)
const detailLoading = ref(false)
const action = ref<'APPROVE' | 'REJECT' | 'REVISE' | 'ESCALATE'>('APPROVE')
const comment = ref('')
const draftText = ref('')
const submitting = ref(false)
const itemNameMap = ref<Record<string, string>>({})
const timeline = ref<PrescriptionTimelineEvent[]>([])
const timelineLoading = ref(false)
const timelineError = ref('')
let timelineSeq = 0
const timelineSteps = computed(() => timelineToSteps(timeline.value))
const rejectionReason = computed(() => rejectionComment(selected.value, timeline.value))

function isHighLevel(level: string | null | undefined): boolean {
  return (level || '').toUpperCase() === 'HIGH'
}

/** 关注项目：编码 → “50 米跑（run50）” */
function focusLabel(draft: FittVpDraft | null): string {
  const codes = draft?.focusItems || []
  return codes.map((code) => itemLabel(code, itemNameMap.value)).join('、') || '—'
}

/** 按风险等级过滤当前已加载列表；状态筛选仍由服务端按 state 参数处理。 */
const filteredItems = computed(() => {
  if (levelFilter.value === 'ALL') return items.value
  return items.value.filter((p) => (p.screeningLevel || '').toUpperCase() === levelFilter.value)
})

const isHighRisk = computed(() => isHighLevel(selected.value?.screeningLevel))
const isMediumOrLow = computed(() => !!selected.value && !isHighRisk.value)
// 高风险（即使异常数据 state=PENDING_REVIEW）同样禁止复核通过，审批区不渲染且提交函数内再次拦截。
const canReview = computed(() => selected.value?.state === 'PENDING_REVIEW' && !isHighRisk.value)

const emptyDescription = computed(() =>
  levelFilter.value === 'HIGH' && stateFilter.value !== '' && stateFilter.value !== 'ALL' && stateFilter.value !== 'REFERRAL_ONLY'
    ? '高风险记录通常为「仅转诊」状态，请将复核状态切换为「仅转诊」或「全部状态」查看。'
    : '切换上方复核状态或风险等级筛选查看其他记录。',
)

/** 审批时间轴由服务端只读接口聚合（提交/通过/驳回/修订/升级转诊/高风险转诊），不在前端伪造节点。 */
async function loadTimeline(id: number) {
  const seq = ++timelineSeq
  timelineLoading.value = true
  timelineError.value = ''
  try {
    const events = await getTeacherPrescriptionTimeline(id)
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

function errorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : '请求失败，请稍后重试'
}

/**
 * 状态参数：后端以 PENDING_REVIEW 作为缺省状态，只有显式传 ALL 才返回全部状态。
 * 因此「全部状态」（''）必须映射为 ALL，否则会误落到待复核队列。
 */
function stateParam(): string {
  return stateFilter.value ? stateFilter.value : 'ALL'
}

/**
 * 让选中项与当前筛选后的列表保持同步：
 * 1) 原选中项仍在筛选结果中 → 用列表最新数据更新选中；
 * 2) 刚提交复核且记录仍为待复核（如 REVISE）但暂未出现在列表 → 保留该记录；
 * 3) 原选中项被过滤掉 → 自动选中首个，列表为空则清空详情。
 */
async function syncSelection(options: { keep?: PrescriptionView | null } = {}) {
  const list = filteredItems.value
  const targetId = options.keep?.id ?? selected.value?.id
  const matched = targetId != null ? list.find((p) => p.id === targetId) : undefined
  if (matched) {
    selected.value = matched
    return
  }
  const keep = options.keep
  if (
    keep &&
    keep.state === 'PENDING_REVIEW' &&
    (levelFilter.value === 'ALL' || (keep.screeningLevel || '').toUpperCase() === levelFilter.value)
  ) {
    selected.value = keep
    return
  }
  if (list.length === 0) {
    selected.value = null
    return
  }
  // 原选中项已被过滤掉：先清空详情，再自动选中过滤后的首个。
  selected.value = null
  const ok = await selectItem(list[0])
  if (!ok) selected.value = null
}

async function loadList() {
  loading.value = true
  loadError.value = ''
  try {
    items.value = await listTeacherPrescriptions(stateParam())
    await syncSelection()
  } catch (err) {
    loadError.value = errorMessage(err)
  } finally {
    loading.value = false
  }
}

async function selectItem(item: PrescriptionView): Promise<boolean> {
  detailLoading.value = true
  timeline.value = []
  timelineError.value = ''
  try {
    const detail = await getTeacherPrescription(item.id)
    selected.value = detail
    action.value = 'APPROVE'
    comment.value = ''
    draftText.value = detail.fittVpDraft ? JSON.stringify(detail.fittVpDraft, null, 2) : ''
    await loadTimeline(detail.id)
    return true
  } catch (err) {
    ElMessage.error(errorMessage(err))
    return false
  } finally {
    detailLoading.value = false
  }
}

async function submitReview() {
  if (!selected.value || submitting.value) return
  // 硬性拦截：高风险记录仅展示转诊建议，即使异常数据 state=PENDING_REVIEW 也不存在 APPROVE 提交路径。
  if (isHighLevel(selected.value.screeningLevel)) {
    ElMessage.warning('高风险仅展示转诊建议，禁止审批通过')
    return
  }
  if (selected.value.state !== 'PENDING_REVIEW') {
    ElMessage.warning('仅待复核状态可提交复核')
    return
  }
  if ((action.value === 'REJECT' || action.value === 'REVISE' || action.value === 'ESCALATE') && comment.value.trim().length < 2) {
    ElMessage.warning('驳回、修订或升级转诊必须填写复核意见')
    return
  }
  let parsedDraft: FittVpDraft | null = null
  if (action.value === 'REVISE') {
    try {
      parsedDraft = JSON.parse(draftText.value) as FittVpDraft
    } catch {
      ElMessage.error('修订后的 FITT-VP 草案不是合法 JSON，请检查格式')
      return
    }
  }
  submitting.value = true
  try {
    const updated = await reviewPrescription(selected.value.id, {
      action: action.value,
      comment: comment.value.trim(),
      fittVpDraft: action.value === 'REVISE' ? parsedDraft : null,
    })
    selected.value = updated
    ElMessage.success(
      action.value === 'APPROVE'
        ? '已通过复核，处方进入可执行状态'
        : action.value === 'REJECT'
          ? '已驳回该处方'
          : action.value === 'ESCALATE'
            ? '已升级为转诊建议，并通知学生'
            : '已修订并保存草案',
    )
    items.value = await listTeacherPrescriptions(stateParam())
    await syncSelection({ keep: updated })
    if (selected.value?.id === updated.id) {
      await loadTimeline(updated.id)
    }
  } catch (err) {
    ElMessage.error(errorMessage(err))
  } finally {
    submitting.value = false
  }
}

// 筛选状态（state/level）与 URL query 双向同步：默认待复核与全部风险省略，切换用 replace。
function syncFilterQuery() {
  const stateValue = stateFilter.value ? stateFilter.value : 'ALL'
  void routeQuery.replace(
    { state: stateValue, level: levelFilter.value },
    { state: 'PENDING_REVIEW', level: 'ALL' },
  )
}

// 风险等级仅做客户端过滤，不重复请求接口；筛选后自动同步选中项。
watch(levelFilter, () => {
  syncFilterQuery()
  void syncSelection()
})

// 状态切换由服务端筛选；保留既有加载逻辑（默认待复核）。
watch(stateFilter, () => {
  syncFilterQuery()
  void loadList()
})

watch(routeQuery.query, (query) => {
  const nextState = readStateQuery(query)
  const nextLevel = readStringQuery(query, 'level', LEVEL_VALUES, 'ALL')
  if (nextState !== stateFilter.value) stateFilter.value = nextState
  if (nextLevel !== levelFilter.value) levelFilter.value = nextLevel
})

onMounted(() => {
  loadList()
  loadItemNameMap().then((map) => {
    itemNameMap.value = map
  })
})
</script>

<template>
  <div class="ext-page">
    <PageHeader
      eyebrow="教师端 · 处方复核"
      title="训练指南草案复核"
      description="只可见本人任教班级学生的处方；仅「待复核」且非高风险的记录可审核。高风险记录仅展示转诊建议，禁止审批通过；可按复核状态与风险等级筛选查看。"
    >
      <template #actions>
        <el-button :loading="loading" @click="loadList"><el-icon><RefreshRight /></el-icon><span>刷新</span></el-button>
      </template>
    </PageHeader>

    <section class="hc-card hc-card--padded filter-bar" aria-label="处方筛选">
      <label class="filter-field">
        <span>复核状态</span>
        <el-select v-model="stateFilter" class="filter-select" placeholder="全部状态" aria-label="按复核状态筛选">
          <el-option v-for="o in STATE_OPTIONS" :key="o.value" :label="o.label" :value="o.value" />
        </el-select>
      </label>
      <label class="filter-field">
        <span>风险等级</span>
        <el-select v-model="levelFilter" class="filter-select" aria-label="按风险等级筛选">
          <el-option v-for="o in LEVEL_OPTIONS" :key="o.value" :label="o.label" :value="o.value" />
        </el-select>
      </label>
      <span class="filter-hint">
        当前列表 {{ filteredItems.length }} 条<template v-if="levelFilter !== 'ALL'">（全部风险 {{ items.length }} 条）</template>
      </span>
    </section>

    <div class="review-grid">
      <section class="panel list-panel">
        <div class="panel__head">
          <h2>处方列表</h2>
          <span class="count">{{ filteredItems.length }} 条</span>
        </div>
        <StatePanel v-if="loading && filteredItems.length === 0" type="loading" compact />
        <StatePanel v-else-if="loadError" type="error" compact title="加载失败" :description="loadError" @retry="loadList" />
        <StatePanel
          v-else-if="filteredItems.length === 0"
          type="empty"
          compact
          title="当前筛选条件下没有处方"
          :description="emptyDescription"
        />
        <div v-else class="list">
          <button
            v-for="p in filteredItems"
            :key="p.id"
            type="button"
            class="list-item"
            :class="{ 'list-item--active': selected?.id === p.id }"
            @click="selectItem(p)"
          >
            <span class="list-item__top">
              <strong>#{{ p.id }} · 测试 #{{ p.testId }}</strong>
              <StatusTag :status="p.state" :label="STATE_LABELS[p.state] || p.state" />
            </span>
            <span class="list-item__meta">
              <span>{{ LEVEL_LABELS[p.screeningLevel] || p.screeningLevel }}</span>
              <span>{{ formatDateTime(p.createdAt) }}</span>
            </span>
            <span v-if="p.weaknessTags" class="list-item__weak">弱项：{{ itemNames(p.weaknessTags, itemNameMap) }}</span>
          </button>
        </div>
      </section>

      <section class="panel detail-panel">
        <StatePanel v-if="!selected" type="empty" compact title="请选择左侧处方" description="选择一条待复核记录后查看 FITT-VP 草案并复核。" />
        <template v-else>
          <div class="detail-head">
            <div>
              <h2>训练指南 #{{ selected.id }}</h2>
              <p>测试 #{{ selected.testId }} · {{ formatDateTime(selected.createdAt) }} · 当前状态：{{ STATE_LABELS[selected.state] || selected.state }}</p>
            </div>
            <div class="detail-badges">
              <span class="chip" :class="`chip--${(selected.screeningLevel || 'unknown').toLowerCase()}`">
                {{ LEVEL_LABELS[selected.screeningLevel] || selected.screeningLevel || '未知风险' }}
              </span>
              <span class="approval-badge" :class="`approval-badge--${approvalStatusTone(selected.state)}`" data-testid="approval-status">
                审批状态：{{ approvalStatusLabel(selected.state) }}
              </span>
              <StatusTag :status="selected.state" :label="STATE_LABELS[selected.state] || selected.state" />
            </div>
          </div>

          <div v-if="isHighRisk" class="referral referral--high" role="note">
            <strong>高风险仅展示转诊建议，禁止审批通过</strong>
            <p class="referral__advice">
              <span class="referral__label">转诊建议：</span>{{ selected.referralAdvice || '暂未返回转诊建议，请以校医院或正规医疗机构的运动风险评估为准。' }}
            </p>
            <p>高风险记录不生成可执行处方草案，系统已阻断其提交与执行；本页不提供通过、驳回、修订或升级转诊操作。</p>
          </div>
          <div v-else-if="selected.referralAdvice" class="referral">
            <strong>转诊建议：</strong>{{ selected.referralAdvice }}
            <p>该记录附带转诊建议，请结合医疗评估意见处理。</p>
          </div>

          <div v-if="selected.state === 'REJECTED'" class="rejection-note" role="note">
            <strong>驳回意见：</strong>{{ rejectionReason }}
            <p>该记录保持“已驳回”状态，不可原地改回通过；学生需据意见重新生成新草案，原审批轨迹保留。</p>
          </div>

          <div v-if="detailLoading" class="loading-inline">正在加载处方详情…</div>

          <template v-else-if="!isHighRisk && selected.fittVpDraft">
            <div class="fitt-grid">
              <div class="fitt-item"><span>F 频次（每周练几次）</span><strong>每周 {{ selected.fittVpDraft.frequency?.sessionsPerWeek }} 次</strong><p>{{ selected.fittVpDraft.frequency?.note }}</p></div>
              <div class="fitt-item"><span>I 强度（主观疲劳感觉 RPE）</span><strong>RPE {{ selected.fittVpDraft.intensity?.rpeLow }}–{{ selected.fittVpDraft.intensity?.rpeHigh }} · {{ rpeLevelLabel(selected.fittVpDraft.intensity?.rpeLow, selected.fittVpDraft.intensity?.rpeHigh) }}</strong><p>{{ selected.fittVpDraft.intensity?.note }}</p></div>
              <div class="fitt-item"><span>T 时间（每次练多久）</span><strong>{{ selected.fittVpDraft.time?.minutesLow }}–{{ selected.fittVpDraft.time?.minutesHigh }} 分钟</strong><p>{{ selected.fittVpDraft.time?.note }}</p></div>
              <div class="fitt-item"><span>V 总量（每周总共练多久）</span><strong>每周 {{ selected.fittVpDraft.volume?.weeklyMinutesLow }}–{{ selected.fittVpDraft.volume?.weeklyMinutesHigh }} 分钟</strong><p>{{ selected.fittVpDraft.volume?.note }}</p></div>
            </div>
            <div class="draft-block">
              <h3>FITT-VP 草案全文</h3>
              <div class="draft-grid">
                <div><span>关注项目</span><p>{{ focusLabel(selected.fittVpDraft) }}</p></div>
                <div><span>有氧</span><p>{{ (selected.fittVpDraft.type?.aerobic || []).join('、') || '—' }}</p></div>
                <div><span>力量</span><p>{{ (selected.fittVpDraft.type?.strength || []).join('、') || '—' }}</p></div>
                <div><span>柔韧</span><p>{{ (selected.fittVpDraft.type?.flexibility || []).join('、') || '—' }}</p></div>
              </div>
              <div class="draft-note"><strong>进阶：</strong>{{ selected.fittVpDraft.progression?.note }}</div>
              <div class="draft-note draft-note--safety">
                <strong>安全提示：</strong>
                <ul><li v-for="(s, i) in selected.fittVpDraft.safety || []" :key="i">{{ s }}</li></ul>
              </div>
            </div>
          </template>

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
            <ApprovalTimeline v-else-if="timelineSteps.length" :steps="timelineSteps" label="处方审批时间轴" />
            <p v-else class="muted-note">暂无审批记录</p>
          </div>

          <div v-if="canReview && isMediumOrLow" class="review-box">
            <h3>复核操作</h3>
            <el-radio-group v-model="action">
              <el-radio-button value="APPROVE">通过</el-radio-button>
              <el-radio-button value="REJECT">驳回</el-radio-button>
              <el-radio-button value="REVISE">修订草案后通过</el-radio-button>
              <el-radio-button value="ESCALATE">升级转诊</el-radio-button>
            </el-radio-group>

            <label class="field">
              <span>复核意见{{ action === 'APPROVE' ? '（选填）' : '（必填）' }}</span>
              <el-input
                v-model="comment"
                type="textarea"
                :rows="2"
                maxlength="500"
                show-word-limit
                :placeholder="action === 'ESCALATE' ? '请填写升级转诊原因与转诊建议（将展示给学生）' : '请写明判断依据或修改要求'"
              />
            </label>
            <p v-if="action === 'ESCALATE'" class="escalate-hint">
              升级后处方进入 REFERRAL_ONLY 终态：清空可执行草案、展示转诊建议、通知学生，且不可再审批通过。
            </p>

            <label v-if="action === 'REVISE'" class="field">
              <span>修订后的 FITT-VP 草案 JSON（服务端会重新校验阈值与禁用词）</span>
              <el-input v-model="draftText" type="textarea" :rows="12" class="json-area" />
            </label>

            <div class="review-actions">
              <el-button type="primary" :loading="submitting" @click="submitReview">
                <el-icon><Check /></el-icon><span>提交复核结果</span>
              </el-button>
            </div>
          </div>
          <div v-else-if="isHighRisk" class="locked-note locked-note--high">
            <el-icon><Warning /></el-icon>
            <span>高风险记录不进入复核流程，不提供通过、驳回或修订操作。</span>
          </div>
          <div v-else-if="!canReview" class="locked-note">
            <el-icon><Close /></el-icon>
            <span>当前状态为「{{ STATE_LABELS[selected.state] || selected.state }}」，不可再次复核；仅待复核状态可操作。</span>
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

.filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-3) var(--space-4);
}

.filter-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.filter-field :deep(.el-select) {
  width: 160px;
  max-width: 100%;
}

.filter-hint {
  padding-bottom: 8px;
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-text-tertiary);
}

.review-grid {
  display: grid;
  grid-template-columns: 340px minmax(0, 1fr);
  gap: var(--space-5);
  align-items: start;
}

.panel {
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  padding: var(--space-4);
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.panel__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.panel__head h2 {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}

.count {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  max-height: 70vh;
  overflow-y: auto;
}

.list-item {
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  cursor: pointer;
  color: var(--color-text-secondary);
  transition: background-color var(--motion-fast), color var(--motion-fast);
}

.list-item--active {
  background: var(--color-primary-soft);
  color: var(--color-text-primary);
}

.list-item__top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
}

.list-item__top strong {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
}

.list-item__meta {
  display: flex;
  justify-content: space-between;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.list-item__weak {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.detail-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-3);
}

.detail-head h2 {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}

.detail-head p {
  margin-top: 4px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.5;
}

.detail-badges {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  flex-wrap: wrap;
}

.chip {
  display: inline-flex;
  padding: 1px 8px;
  border-radius: var(--radius-pill);
  font-size: var(--text-xs);
  font-weight: 600;
  border: 1px solid var(--color-border);
}

.chip--low { color: var(--color-success); background: var(--color-success-soft); border-color: var(--color-success-border); }
.chip--medium { color: var(--color-warning); background: var(--color-warning-soft); border-color: var(--color-warning-border); }
.chip--high { color: var(--color-danger); background: var(--color-danger-soft); border-color: var(--color-danger-border); }

.referral {
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  border-left: 3px solid var(--color-danger-border);
  background: var(--color-danger-soft);
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  line-height: 1.7;
}

.referral p {
  margin-top: 4px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.referral--high {
  border-left-color: var(--color-danger);
  background: var(--color-danger-soft);
}

.referral p.referral__advice {
  margin-top: 6px;
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  line-height: 1.7;
  overflow-wrap: anywhere;
}

.referral__label {
  font-weight: 600;
  color: var(--color-danger);
}

.loading-inline {
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
  padding: var(--space-3) 0;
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
  gap: 3px;
}

.fitt-item span {
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--color-primary);
}

.fitt-item strong {
  font-size: var(--text-base);
  color: var(--color-text-primary);
}

.fitt-item p {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  line-height: 1.55;
}

.draft-block {
  border-top: 1px solid var(--color-border-light);
  padding-top: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.draft-block h3 {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}

.draft-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-2);
  font-size: var(--text-xs);
}

.draft-grid span {
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
}

.draft-grid p {
  margin-top: 2px;
  color: var(--color-text-secondary);
  line-height: 1.5;
}

.mono {
  font-family: var(--font-mono);
}

.draft-note {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  line-height: 1.6;
  background: var(--color-bg-muted);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
}

.draft-note ul {
  padding-left: 16px;
  margin-top: 2px;
}

.draft-note--safety {
  background: var(--color-warning-soft);
  border-left: 3px solid var(--color-warning-border);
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

.muted-note {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.6;
}

.approval-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border-radius: var(--radius-pill);
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1.6;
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

.rejection-note {
  border-left: 3px solid var(--color-danger);
  background: var(--color-danger-soft);
  border-radius: var(--radius-md);
  padding: var(--space-3) var(--space-4);
  font-size: var(--text-sm);
  line-height: 1.7;
  color: var(--color-text-primary);
}

.rejection-note strong {
  color: var(--color-danger);
}

.rejection-note p {
  margin-top: 4px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.escalate-hint {
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-warning);
  background: var(--color-warning-soft);
  border-left: 3px solid var(--color-warning-border);
  border-radius: var(--radius-sm);
  padding: var(--space-2) var(--space-3);
  margin: 0;
  overflow-wrap: anywhere;
}

.review-box {
  border-top: 1px solid var(--color-border-light);
  padding-top: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.review-box h3 {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.json-area :deep(textarea) {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  line-height: 1.5;
}

.review-actions {
  display: flex;
  justify-content: flex-end;
}

.locked-note {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: var(--space-3);
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  border: 0;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.locked-note--high {
  background: var(--color-danger-soft);
  border-left: 3px solid var(--color-danger);
  color: var(--color-danger);
  font-weight: 500;
  line-height: 1.6;
}

@media (max-width: 1000px) {
  .review-grid {
    grid-template-columns: 1fr;
  }
  .draft-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .fitt-grid {
    grid-template-columns: 1fr;
  }
  .detail-head {
    flex-wrap: wrap;
  }
  .filter-bar {
    align-items: stretch;
    gap: var(--space-3);
  }
  .filter-field {
    flex: 1 1 140px;
  }
  .filter-field :deep(.el-select) {
    width: 100%;
  }
  .filter-hint {
    flex: 1 1 100%;
    padding-bottom: 0;
  }
}
</style>