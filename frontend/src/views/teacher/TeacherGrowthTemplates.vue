<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { RefreshRight } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import { ApiError } from '@/api/http'
import { disableTemplate, listTeacherTemplates, reviewTemplate } from '@/api/growth'
import type { TemplateView } from '@/api/growth'
import { formatDateTime } from '@/utils/format'
import { splitCsv } from '@/utils/growth'

const status = ref('PENDING')
const loading = ref(true)
const error = ref('')
const items = ref<TemplateView[]>([])
const PAGE_SIZES = [10, 20, 50, 100]
const page = ref(1)
const size = ref(10)

const statusOptions = [
  { value: 'PENDING', label: '待审核' },
  { value: 'ENABLED', label: '已启用' },
  { value: 'DISABLED', label: '已下架' },
  { value: 'DRAFT', label: '草稿' },
  { value: 'REJECTED', label: '已驳回' },
  { value: '', label: '全部' },
]

const pagedItems = computed(() =>
  items.value.slice((page.value - 1) * size.value, page.value * size.value),
)

watch(status, () => {
  page.value = 1
})

const dialog = ref(false)
const target = ref<TemplateView | null>(null)
const submitting = ref(false)
const dialogError = ref('')
const form = reactive({ decision: 'APPROVE' as 'APPROVE' | 'REJECT', comment: '' })

const EQUIPMENT_LABELS: Record<string, string> = {
  CONE: '标志桶', TREADMILL: '跑步机', ROPE: '跳绳', BOX: '跳箱', MAT: '垫子',
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    items.value = await listTeacherTemplates(status.value || undefined)
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '模板列表加载失败'
    items.value = []
  } finally {
    loading.value = false
  }
}

function openReview(row: TemplateView, decision: 'APPROVE' | 'REJECT') {
  target.value = row
  form.decision = decision
  form.comment = ''
  dialogError.value = ''
  dialog.value = true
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
    const res = await reviewTemplate(target.value.id, {
      decision: form.decision,
      comment: form.comment.trim() || undefined,
      expectedLockVersion: target.value.lockVersion,
    })
    ElMessage.success(form.decision === 'APPROVE' ? `已启用模板 ${res.code} v${res.version}` : '已驳回模板')
    dialog.value = false
    await load()
  } catch (e) {
    dialogError.value = e instanceof ApiError ? e.message : '审核失败，请稍后重试'
  } finally {
    submitting.value = false
  }
}

async function onDisable(row: TemplateView) {
  try {
    await ElMessageBox.confirm(
      `下架模板「${row.name}」（${row.code} v${row.version}）后，新计划不再选用它；仍引用它的执行中/暂停计划会被冻结（保留已确认课次的快照内容），需学生重新生成计划。是否继续？`,
      '下架模板',
      { confirmButtonText: '确认下架', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  try {
    await disableTemplate(row.id, row.lockVersion)
    ElMessage.success('模板已下架，受影响的计划已冻结')
    await load()
  } catch (e) {
    ElMessage.error(e instanceof ApiError ? e.message : '下架失败，请稍后重试')
  }
}

function equipmentText(value: string | null): string {
  const list = splitCsv(value)
  if (!list.length) return '无器材'
  return list.map((x) => EQUIPMENT_LABELS[x] || x).join('、')
}

onMounted(load)
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="教师端 · 综合提升"
      title="训练模板审核与下架"
      description="模板由管理员录入并提交，教师审核通过后方可被计划选用；启用后只读。下架会冻结仍引用该模板的执行中计划，但不会改动已确认课次的内容快照。"
    >
      <template #actions>
        <el-button :icon="RefreshRight" :loading="loading" @click="load">刷新</el-button>
      </template>
    </PageHeader>

    <section class="hc-card hc-card--padded filter-bar">
      <label class="filter-field">
        <span>状态筛选</span>
        <el-select v-model="status" style="width: 160px" @change="load">
          <el-option v-for="o in statusOptions" :key="o.value" :label="o.label" :value="o.value" />
        </el-select>
      </label>
    </section>

    <StatePanel v-if="loading" type="loading" title="正在读取训练模板" />
    <StatePanel v-else-if="error" type="error" title="暂时无法读取模板" :description="error" @retry="load" />
    <StatePanel v-else-if="!items.length" type="empty" title="该状态下没有模板" description="切换状态筛选或联系管理员录入新模板。" />

    <div v-else class="template-list">
      <article v-for="t in pagedItems" :key="`${t.id}`" class="hc-card template-card">
        <div class="template-card__head">
          <div>
            <span class="mono template-card__code">{{ t.code }} · v{{ t.version }}</span>
            <h3>{{ t.name }}</h3>
          </div>
          <StatusTag :status="t.status" :label="statusOptions.find((o) => o.value === t.status)?.label || t.status" />
        </div>
        <div class="template-card__meta">
          <span>类别 {{ t.category }}</span>
          <span>目标项目 {{ t.targetItemCode || '—' }}</span>
          <span>场地 {{ t.venue }}</span>
          <span>器材 {{ equipmentText(t.equipment) }}</span>
          <span>{{ t.durationMinutes }} 分钟</span>
          <span>强度 {{ t.intensityLow }}–{{ t.intensityHigh }} / 10</span>
          <span>恢复间隔 {{ t.recoveryHours }} 小时</span>
          <span>替代 {{ t.alternatives || '无' }}</span>
        </div>
        <p v-if="t.description" class="template-card__desc">{{ t.description }}</p>
        <details class="template-card__detail">
          <summary>查看动作说明、热身、放松与停止提示</summary>
          <dl>
            <div><dt>做法</dt><dd>{{ t.instructions || '—' }}</dd></div>
            <div><dt>热身</dt><dd>{{ t.warmup || '—' }}</dd></div>
            <div><dt>放松</dt><dd>{{ t.cooldown || '—' }}</dd></div>
            <div><dt>停止提示</dt><dd>{{ t.stopTips || '—' }}</dd></div>
            <div v-if="t.reviewComment"><dt>审核意见</dt><dd>{{ t.reviewComment }}</dd></div>
          </dl>
        </details>
        <div class="template-card__foot">
          <span class="muted">更新于 {{ formatDateTime(t.updatedAt) }}{{ t.reviewedAt ? ` · 审核于 ${formatDateTime(t.reviewedAt)}` : '' }}</span>
          <div class="template-card__btns">
            <template v-if="t.status === 'PENDING'">
              <el-button size="small" type="primary" @click="openReview(t, 'APPROVE')">通过并启用</el-button>
              <el-button size="small" plain @click="openReview(t, 'REJECT')">驳回</el-button>
            </template>
            <el-button v-if="t.status === 'ENABLED'" size="small" plain @click="onDisable(t)">下架</el-button>
          </div>
        </div>
      </article>
    </div>

    <div v-if="!loading && !error && items.length > 0" class="pagination-bar">
      <el-pagination
        v-model:current-page="page"
        v-model:page-size="size"
        :page-sizes="PAGE_SIZES"
        :total="items.length"
        background
        layout="total, sizes, prev, pager, next, jumper"
      />
    </div>

    <el-dialog v-model="dialog" :title="form.decision === 'APPROVE' ? '通过并启用模板' : '驳回模板'" width="min(480px, 94vw)" :close-on-click-modal="false">
      <p v-if="target" class="dialog-tip">
        {{ target.code }} v{{ target.version }} · {{ target.name }}。
        {{ form.decision === 'APPROVE' ? '通过后同一编码的旧启用版本会自动下架，新计划将使用本版本。' : '驳回后管理员可修改并重新提交。' }}
      </p>
      <el-form label-position="top">
        <el-form-item label="审核意见">
          <el-input v-model="form.comment" type="textarea" :rows="3" maxlength="200" show-word-limit :placeholder="form.decision === 'REJECT' ? '必填：说明驳回原因' : '可选'" />
        </el-form-item>
      </el-form>
      <p v-if="dialogError" class="form-error">{{ dialogError }}</p>
      <template #footer>
        <el-button @click="dialog = false">取消</el-button>
        <el-button :type="form.decision === 'APPROVE' ? 'primary' : 'danger'" :loading="submitting" @click="submitReview">
          {{ form.decision === 'APPROVE' ? '确认通过' : '确认驳回' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.filter-bar {
  display: flex;
  gap: var(--space-4);
  flex-wrap: wrap;
}
.filter-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  font-weight: 500;
}
.pagination-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
  max-width: 100%;
  overflow-x: auto;
}
.pagination-bar :deep(.el-pagination) {
  flex-wrap: wrap;
  row-gap: 8px;
}
.template-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.template-card {
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.template-card__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-3);
}
.template-card__code {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}
.template-card h3 {
  margin-top: 2px;
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}
.template-card__meta {
  display: flex;
  gap: 6px 14px;
  flex-wrap: wrap;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}
.template-card__desc {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.65;
}
.template-card__detail summary {
  cursor: pointer;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}
.template-card__detail dl {
  margin: 8px 0 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--text-xs);
}
.template-card__detail dl div {
  display: flex;
  gap: 8px;
}
.template-card__detail dt {
  flex: none;
  width: 56px;
  color: var(--color-text-tertiary);
}
.template-card__detail dd {
  margin: 0;
  color: var(--color-text-secondary);
  line-height: 1.6;
}
.template-card__foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding-top: 8px;
  border-top: 1px solid var(--color-border-light);
  font-size: var(--text-2xs);
}
.template-card__btns {
  display: flex;
  gap: 8px;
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
</style>