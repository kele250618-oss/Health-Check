<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Check, Close, EditPen, RefreshRight } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import {
  getTeacherPrescription,
  listTeacherPrescriptions,
  reviewPrescription,
  type FittVpDraft,
  type PrescriptionView,
} from '@/api/ext'
import { ApiError } from '@/api/http'
import { formatDateTime } from '@/utils/format'
import { itemLabel, itemNames, loadItemNameMap, rpeLevelLabel } from '@/utils/extLabels'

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

const stateFilter = ref('PENDING_REVIEW')
const loading = ref(true)
const loadError = ref('')
const items = ref<PrescriptionView[]>([])
const selected = ref<PrescriptionView | null>(null)
const detailLoading = ref(false)
const action = ref<'APPROVE' | 'REJECT' | 'REVISE'>('APPROVE')
const comment = ref('')
const draftText = ref('')
const submitting = ref(false)
const itemNameMap = ref<Record<string, string>>({})

/** 关注项目：编码 → “50 米跑（run50）” */
function focusLabel(draft: FittVpDraft | null): string {
  const codes = draft?.focusItems || []
  return codes.map((code) => itemLabel(code, itemNameMap.value)).join('、') || '—'
}

const canReview = computed(() => selected.value?.state === 'PENDING_REVIEW')
const isMediumOrLow = computed(() => selected.value && selected.value.screeningLevel !== 'HIGH')

function errorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : '请求失败，请稍后重试'
}

async function loadList() {
  loading.value = true
  loadError.value = ''
  try {
    items.value = await listTeacherPrescriptions(stateFilter.value || undefined)
    if (selected.value && items.value.some((p) => p.id === selected.value?.id)) {
      // 保持选中项与列表同步
      selected.value = items.value.find((p) => p.id === selected.value?.id) || null
    } else {
      selected.value = null
      if (items.value.length > 0) await selectItem(items.value[0])
    }
  } catch (err) {
    loadError.value = errorMessage(err)
  } finally {
    loading.value = false
  }
}

async function selectItem(item: PrescriptionView) {
  detailLoading.value = true
  try {
    const detail = await getTeacherPrescription(item.id)
    selected.value = detail
    action.value = 'APPROVE'
    comment.value = ''
    draftText.value = detail.fittVpDraft ? JSON.stringify(detail.fittVpDraft, null, 2) : ''
  } catch (err) {
    ElMessage.error(errorMessage(err))
  } finally {
    detailLoading.value = false
  }
}

async function submitReview() {
  if (!selected.value || submitting.value) return
  if ((action.value === 'REJECT' || action.value === 'REVISE') && comment.value.trim().length < 2) {
    ElMessage.warning('驳回或修订必须填写复核意见')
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
      action.value === 'APPROVE' ? '已通过复核，处方进入可执行状态' : action.value === 'REJECT' ? '已驳回该处方' : '已修订并保存草案',
    )
    const keepId = updated.id
    items.value = await listTeacherPrescriptions(stateFilter.value || undefined)
    if (!items.value.some((p) => p.id === keepId) && updated.state === 'PENDING_REVIEW') {
      selected.value = updated
    }
  } catch (err) {
    ElMessage.error(errorMessage(err))
  } finally {
    submitting.value = false
  }
}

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
      description="只可见本人任教班级学生的处方；仅「待复核」状态可审核。高风险记录已由系统阻断为仅转诊，不进入复核队列。"
    >
      <template #actions>
        <el-select v-model="stateFilter" style="width: 150px" @change="loadList">
          <el-option v-for="o in STATE_OPTIONS" :key="o.value" :label="o.label" :value="o.value" />
        </el-select>
        <el-button :loading="loading" @click="loadList"><el-icon><RefreshRight /></el-icon><span>刷新</span></el-button>
      </template>
    </PageHeader>

    <div class="review-grid">
      <section class="panel list-panel">
        <div class="panel__head">
          <h2>处方列表</h2>
          <span class="count">{{ items.length }} 条</span>
        </div>
        <StatePanel v-if="loading && items.length === 0" type="loading" compact />
        <StatePanel v-else-if="loadError" type="error" compact title="加载失败" :description="loadError" @retry="loadList" />
        <StatePanel
          v-else-if="items.length === 0"
          type="empty"
          compact
          title="当前筛选条件下没有处方"
          description="切换上方状态筛选查看其他记录。"
        />
        <div v-else class="list">
          <button
            v-for="p in items"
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
              <span class="chip" :class="`chip--${selected.screeningLevel.toLowerCase()}`">{{ LEVEL_LABELS[selected.screeningLevel] }}</span>
              <StatusTag :status="selected.state" :label="STATE_LABELS[selected.state] || selected.state" />
            </div>
          </div>

          <div v-if="selected.referralAdvice" class="referral">
            <strong>转诊建议：</strong>{{ selected.referralAdvice }}
            <p>高风险记录不生成处方草案，系统已阻断其提交与执行。</p>
          </div>

          <div v-if="detailLoading" class="loading-inline">正在加载处方详情…</div>

          <template v-else-if="selected.fittVpDraft">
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

          <div v-if="selected.reviewerName || selected.reviewComment" class="history-note">
            <strong>历史复核：</strong>{{ selected.reviewerName || '—' }}
            <span v-if="selected.reviewedAt"> · {{ formatDateTime(selected.reviewedAt) }}</span>
            <p v-if="selected.reviewComment">意见：{{ selected.reviewComment }}</p>
          </div>

          <div v-if="canReview && isMediumOrLow" class="review-box">
            <h3>复核操作</h3>
            <el-radio-group v-model="action">
              <el-radio-button value="APPROVE">通过</el-radio-button>
              <el-radio-button value="REJECT">驳回</el-radio-button>
              <el-radio-button value="REVISE">修订草案后通过</el-radio-button>
            </el-radio-group>

            <label class="field">
              <span>复核意见{{ action === 'APPROVE' ? '（选填）' : '（必填）' }}</span>
              <el-input v-model="comment" type="textarea" :rows="2" maxlength="500" show-word-limit placeholder="请写明判断依据或修改要求" />
            </label>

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
  gap: var(--space-4);
}

.review-grid {
  display: grid;
  grid-template-columns: 340px minmax(0, 1fr);
  gap: var(--space-4);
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
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  cursor: pointer;
  color: var(--color-text-secondary);
}

.list-item--active {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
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
  padding: var(--space-3);
  border-radius: var(--radius-md);
  border: 1px solid var(--color-danger-border);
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
  border: 1px solid var(--color-border-light);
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
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  padding: var(--space-3);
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
  border: 1px solid var(--color-warning-border);
}

.history-note {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  border-left: 3px solid var(--color-primary);
  padding-left: var(--space-3);
  line-height: 1.6;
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
  border: 1px solid var(--color-border-light);
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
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
}
</style>