<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { RefreshRight, View } from '@element-plus/icons-vue'
import ApprovalTimeline from '@/components/ApprovalTimeline.vue'
import PageHeader from '@/components/PageHeader.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import { ApiError } from '@/api/http'
import { listTeacherReviews, reviewTeacherReview } from '@/api/growth'
import type { ReviewView } from '@/api/growth'
import { listAccessibleClasses } from '@/api/admin'
import type { ClassView } from '@/api/types'
import type { ApprovalTimelineStep } from '@/utils/approvalTimeline'
import { formatDateTime } from '@/utils/format'
import { toneToTagType } from '@/utils/growth'

const classes = ref<ClassView[]>([])
const classId = ref<number | null>(null)
const status = ref('PENDING_REVIEW')
const loading = ref(true)
const error = ref('')
const items = ref<ReviewView[]>([])

const statusOptions = [
  { value: 'PENDING_REVIEW', label: '待复核' },
  { value: 'APPROVED', label: '已复核通过' },
  { value: 'REJECTED', label: '已驳回' },
  { value: 'REVOKED', label: '学生已撤回' },
]

const detailDialog = ref(false)
const detail = ref<ReviewView | null>(null)

const reviewDialog = ref(false)
const target = ref<ReviewView | null>(null)
const submitting = ref(false)
const dialogError = ref('')
const form = reactive({ decision: 'APPROVE' as 'APPROVE' | 'REJECT', comment: '' })

/** 周报解释审批时间轴：生成 → 复核结果。 */
const approvalSteps = computed<ApprovalTimelineStep[]>(() => {
  const d = detail.value
  if (!d) return []
  const steps: ApprovalTimelineStep[] = [
    {
      title: '生成周报解释',
      actor: '系统',
      time: formatDateTime(d.createdAt),
      action: d.modelSource || '生成',
      tone: 'neutral',
    },
  ]
  if (d.status === 'PENDING_REVIEW') {
    steps.push({ title: '等待体育教师复核', action: '待审批', tone: 'warning' })
  } else if (d.status === 'APPROVED') {
    steps.push({
      title: '体育教师复核通过',
      actor: '体育教师',
      time: formatDateTime(d.reviewedAt),
      action: '通过',
      comment: d.reviewComment || undefined,
      tone: 'success',
    })
  } else if (d.status === 'REJECTED') {
    steps.push({
      title: '体育教师复核驳回',
      actor: '体育教师',
      time: formatDateTime(d.reviewedAt),
      action: '驳回',
      comment: d.reviewComment || undefined,
      tone: 'danger',
    })
  } else if (d.status === 'REVOKED') {
    steps.push({ title: '学生已撤回周报解释', action: '撤回', tone: 'neutral' })
  } else {
    steps.push({ title: '审批处理', action: d.statusLabel || d.status, tone: 'info' })
  }
  return steps
})

async function loadClasses() {
  classes.value = await listAccessibleClasses()
  if (classes.value.length && classId.value === null) classId.value = classes.value[0].id
}

async function load() {
  if (classId.value === null) {
    loading.value = false
    return
  }
  loading.value = true
  error.value = ''
  try {
    items.value = await listTeacherReviews(classId.value, status.value)
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '周报列表加载失败'
    items.value = []
  } finally {
    loading.value = false
  }
}

function openDetail(row: ReviewView) {
  detail.value = row
  detailDialog.value = true
}

function openReview(row: ReviewView, decision: 'APPROVE' | 'REJECT') {
  target.value = row
  form.decision = decision
  form.comment = ''
  dialogError.value = ''
  reviewDialog.value = true
}

async function submitReview() {
  if (!target.value || submitting.value) return
  if (form.decision === 'REJECT' && !form.comment.trim()) {
    dialogError.value = '驳回时请填写原因'
    return
  }
  submitting.value = true
  dialogError.value = ''
  try {
    const res = await reviewTeacherReview(target.value.id, { decision: form.decision, comment: form.comment.trim() || undefined })
    ElMessage.success(form.decision === 'APPROVE' ? '已复核通过，学生端现在可见解释内容' : '已驳回该周报解释')
    reviewDialog.value = false
    if (detail.value && detail.value.id === res.id) detail.value = res
    await load()
  } catch (e) {
    dialogError.value = e instanceof ApiError ? e.message : '复核失败，请稍后重试'
  } finally {
    submitting.value = false
  }
}

watch([classId, status], () => {
  if (classId.value !== null) load()
})

onMounted(async () => {
  try {
    await loadClasses()
    await load()
  } catch (e) {
    loading.value = false
    error.value = e instanceof ApiError ? e.message : '加载失败'
  }
})
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="教师端 · 综合提升"
      title="周报解释复核"
      description="复核前请核对事实卡片与解释内容是否一致：解释由规则或模型从候选模板与建议中选出，不含加量、节食、减重等表述；通过前学生端不展示解释。"
    >
      <template #actions>
        <el-button :icon="RefreshRight" :loading="loading" @click="load">刷新</el-button>
      </template>
    </PageHeader>

    <section class="hc-card hc-card--padded filter-bar">
      <label class="filter-field">
        <span>班级（仅显示本人获授权班级）</span>
        <el-select v-model="classId" fit-input-width placeholder="选择班级" style="width: 260px">
          <el-option class="filter-field__option" v-for="c in classes" :key="c.id" :label="`${c.name}（${c.academicYear}级）`" :value="c.id" />
        </el-select>
      </label>
      <label class="filter-field">
        <span>复核状态</span>
        <el-select v-model="status" style="width: 160px">
          <el-option v-for="o in statusOptions" :key="o.value" :label="o.label" :value="o.value" />
        </el-select>
      </label>
    </section>

    <StatePanel v-if="loading" type="loading" title="正在读取周报队列" />
    <StatePanel v-else-if="error" type="error" title="暂时无法读取周报队列" :description="error" @retry="load" />
    <StatePanel v-else-if="!classes.length" type="empty" title="尚未获得班级授权" description="请联系管理员将你加入班级教师名单。" />
    <StatePanel v-else-if="!items.length" type="empty" title="没有符合条件的周报" description="切换复核状态或稍后刷新。" />

    <div v-else class="hc-card table-shell">
      <el-table :data="items" stripe>
        <el-table-column label="学生" min-width="130">
          <template #default="{ row }">
            <strong>{{ row.studentName || '—' }}</strong>
            <div class="muted mono">{{ row.studentLogin || '' }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="weekStart" label="周起始" min-width="110" />
        <el-table-column label="状态" min-width="110">
          <template #default="{ row }">
            <StatusTag :status="row.status" :label="row.statusLabel" />
          </template>
        </el-table-column>
        <el-table-column label="生成方式" min-width="150">
          <template #default="{ row }">
            <div>{{ row.modelSource }}</div>
            <div class="muted mono">{{ row.promptVersion }}</div>
          </template>
        </el-table-column>
        <el-table-column label="结论摘要" min-width="240">
          <template #default="{ row }">
            <span>{{ row.explanation?.conclusionText || '（未展示解释内容）' }}</span>
            <div v-if="row.reviewComment" class="muted">复核意见：{{ row.reviewComment }}</div>
          </template>
        </el-table-column>
        <el-table-column label="生成时间" min-width="150">
          <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" min-width="250" fixed="right">
          <template #default="{ row }">
            <div class="row-actions">
              <el-button size="small" :icon="View" @click="openDetail(row)">查看内容</el-button>
              <template v-if="row.status === 'PENDING_REVIEW'">
                <el-button size="small" type="primary" @click="openReview(row, 'APPROVE')">通过</el-button>
                <el-button size="small" plain @click="openReview(row, 'REJECT')">驳回</el-button>
              </template>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- 详情 -->
    <el-dialog v-model="detailDialog" title="周报内容" width="min(680px, 94vw)">
      <template v-if="detail">
        <div class="detail-head">
          <div>
            <strong>{{ detail.studentName }}</strong>
            <span class="muted"> · {{ detail.weekStart }} 周 · {{ detail.statusLabel }}</span>
          </div>
          <div class="detail-tags">
            <el-tag size="small" type="info" effect="plain">{{ detail.modelSource }}</el-tag>
            <el-tag v-if="detail.fallbackReason" size="small" type="warning" effect="plain">回退：{{ detail.fallbackReason }}</el-tag>
            <el-tag size="small" type="info" effect="plain">学生可见：{{ detail.explanationVisible ? '是' : '否' }}</el-tag>
          </div>
        </div>
        <ul v-if="detail.cards.length" class="detail-cards">
          <li v-for="c in detail.cards" :key="c.code">
            <el-tag size="small" :type="toneToTagType(c.tone)" effect="light">{{ c.title }}</el-tag>
            <p>{{ c.body }}</p>
          </li>
        </ul>
        <div v-if="detail.explanation" class="detail-explanation">
          <p><strong>模板：</strong>{{ detail.explanation.templateId }} · {{ detail.explanation.templateText || '—' }}</p>
          <p><strong>建议：</strong>{{ detail.explanation.tipId }} · {{ detail.explanation.tipText || '—' }}</p>
          <p><strong>结论：</strong>{{ detail.explanation.conclusionText || '—' }}</p>
          <p v-if="detail.explanation.fallbackText" class="muted">{{ detail.explanation.fallbackText }}</p>
          <p class="muted">来源 {{ detail.explanation.source }} · 模型 {{ detail.explanation.modelName }} · 耗时 {{ detail.explanation.durationMs }} ms · 提示词 {{ detail.promptVersion }}</p>
        </div>
        <div class="approval-section">
          <h3 class="approval-section__title">审批时间轴</h3>
          <ApprovalTimeline :steps="approvalSteps" label="周报解释审批时间轴" />
        </div>
      </template>
      <template #footer>
        <el-button @click="detailDialog = false">关闭</el-button>
      </template>
    </el-dialog>

    <!-- 复核 -->
    <el-dialog v-model="reviewDialog" :title="form.decision === 'APPROVE' ? '通过周报解释' : '驳回周报解释'" width="min(480px, 94vw)" :close-on-click-modal="false">
      <p v-if="target" class="dialog-tip">
        {{ target.studentName }} · {{ target.weekStart }} 周 ·
        {{ form.decision === 'APPROVE' ? '通过后学生端立即可以看到解释内容。' : '驳回后学生端不展示解释内容，学生可撤回后重新生成。' }}
      </p>
      <el-form label-position="top">
        <el-form-item label="复核意见">
          <el-input v-model="form.comment" type="textarea" :rows="3" maxlength="200" show-word-limit :placeholder="form.decision === 'REJECT' ? '必填：说明驳回原因' : '可选'" />
        </el-form-item>
      </el-form>
      <p v-if="dialogError" class="form-error">{{ dialogError }}</p>
      <template #footer>
        <el-button @click="reviewDialog = false">取消</el-button>
        <el-button :type="form.decision === 'APPROVE' ? 'primary' : 'danger'" :loading="submitting" @click="submitReview">
          {{ form.decision === 'APPROVE' ? '确认通过' : '确认驳回' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.filter-field__option {
  height: auto;
  padding-block: var(--space-2);
  line-height: 1.5;
  white-space: normal;
  overflow-wrap: anywhere;
}

.filter-bar {
  display: flex;
  gap: var(--space-4);
  flex-wrap: wrap;
  align-items: flex-end;
}
.filter-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  font-weight: 500;
}
.row-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.dialog-tip {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.65;
  margin-bottom: var(--space-3);
}
.form-error {
  font-size: var(--text-sm);
  color: var(--color-danger);
}
.detail-head {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  align-items: center;
  margin-bottom: var(--space-3);
}
.detail-tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.detail-cards {
  list-style: none;
  margin: 0 0 var(--space-3);
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.detail-cards li {
  border: 0;
  border-radius: var(--radius-md);
  padding: 8px 10px;
  background: var(--color-bg-muted);
}
.detail-cards p {
  margin-top: 4px;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.65;
}
.detail-explanation {
  border: 0;
  background: var(--color-primary-soft);
  border-radius: var(--radius-md);
  padding: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  line-height: 1.65;
}

.approval-section {
  margin-top: var(--space-3);
  border-top: 1px solid var(--color-border-light);
  padding-top: var(--space-3);
}

.approval-section__title {
  margin: 0 0 var(--space-3);
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}
.detail-explanation p.muted {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

/* 表格单元格：超出列宽时单行省略，不折行、不改列宽与行高 */
.table-shell :deep(.cell) {
  white-space: nowrap;
}

.table-shell :deep(.cell > div),
.table-shell :deep(.cell > span:not(.el-tag):not(.tag)),
.table-shell :deep(.cell > strong) {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.table-shell :deep(.cell > span:not(.el-tag):not(.tag)),
.table-shell :deep(.cell > strong) {
  display: block;
}
</style>
