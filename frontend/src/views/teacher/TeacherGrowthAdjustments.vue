<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { RefreshRight } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import StatePanel from '@/components/StatePanel.vue'
import { ApiError } from '@/api/http'
import { listAdjustments, reviewAdjustment } from '@/api/growth'
import type { AdjustmentView } from '@/api/growth'
import { listAccessibleClasses } from '@/api/admin'
import type { ClassView } from '@/api/types'
import { formatDateTime } from '@/utils/format'
import { GROWTH_STATUS_TONE } from '@/utils/growth'

const classes = ref<ClassView[]>([])
const classId = ref<number | null>(null)
const status = ref('PENDING')
const loading = ref(true)
const error = ref('')
const items = ref<AdjustmentView[]>([])

const statusOptions = [
  { value: 'PENDING', label: '待审核' },
  { value: 'APPROVED', label: '已通过' },
  { value: 'REJECTED', label: '已驳回' },
]

const dialog = ref(false)
const target = ref<AdjustmentView | null>(null)
const submitting = ref(false)
const dialogError = ref('')
const form = reactive({ decision: 'APPROVE' as 'APPROVE' | 'REJECT', comment: '' })

function statusTone(s: string): 'success' | 'warning' | 'info' | 'danger' {
  const tone = GROWTH_STATUS_TONE[s] || 'neutral'
  if (tone === 'success') return 'success'
  if (tone === 'warning') return 'warning'
  if (tone === 'danger') return 'danger'
  return 'info'
}

async function loadClasses() {
  classes.value = await listAccessibleClasses()
  if (classes.value.length && classId.value === null) {
    classId.value = classes.value[0].id
  }
}

async function load() {
  if (classId.value === null) {
    loading.value = false
    return
  }
  loading.value = true
  error.value = ''
  try {
    const res = await listAdjustments(classId.value, status.value)
    items.value = res.items
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '调整列表加载失败'
    items.value = []
  } finally {
    loading.value = false
  }
}

function openReview(row: AdjustmentView, decision: 'APPROVE' | 'REJECT') {
  target.value = row
  form.decision = decision
  form.comment = ''
  dialogError.value = ''
  dialog.value = true
}

async function submitReview() {
  if (!target.value || submitting.value) return
  if (form.decision === 'REJECT' && !form.comment.trim()) {
    dialogError.value = '驳回时请填写原因，便于学生理解'
    return
  }
  submitting.value = true
  dialogError.value = ''
  try {
    const result = await reviewAdjustment(target.value.id, {
      decision: form.decision,
      comment: form.comment.trim() || undefined,
      expectedVersion: target.value.version,
    })
    ElMessage.success(result.status === 'APPROVED' ? '已通过该调整申请' : '已驳回该调整申请')
    dialog.value = false
    await load()
  } catch (e) {
    dialogError.value = e instanceof ApiError ? e.message : '审核失败，请稍后重试'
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
      title="计划调整审核"
      description="审核学生提交的暂停后恢复与人工调整申请：恢复计划前请确认学生已无不适；通过后旧请求即失效，不能重复恢复同一份申请。"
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
        <span>处理状态</span>
        <el-select v-model="status" style="width: 140px">
          <el-option v-for="o in statusOptions" :key="o.value" :label="o.label" :value="o.value" />
        </el-select>
      </label>
    </section>

    <StatePanel v-if="loading" type="loading" title="正在读取调整申请" />
    <StatePanel v-else-if="error" type="error" title="暂时无法读取调整申请" :description="error" @retry="load" />
    <StatePanel v-else-if="!classes.length" type="empty" title="尚未获得班级授权" description="请联系管理员将你加入班级教师名单后再查看调整申请。" />
    <StatePanel v-else-if="!items.length" type="empty" title="没有符合条件的调整申请" description="切换处理状态或稍后刷新。" />

    <div v-else class="hc-card table-shell">
      <el-table :data="items" stripe>
        <el-table-column label="学生" min-width="120">
          <template #default="{ row }">
            <strong>{{ row.studentName || '—' }}</strong>
            <div class="muted mono">{{ row.studentLogin || '' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="类型" min-width="110">
          <template #default="{ row }">
            <el-tag size="small" type="info" effect="plain">{{ row.typeLabel }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="100">
          <template #default="{ row }">
            <el-tag size="small" :type="statusTone(row.status)" effect="light">{{ row.statusLabel }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="关联课次 / 模板变化" min-width="190">
          <template #default="{ row }">
            <span>课次 #{{ row.sessionId ?? '—' }}</span>
            <div v-if="row.fromTemplateCode || row.toTemplateCode" class="muted mono">
              {{ row.fromTemplateCode || '—' }} → {{ row.toTemplateCode || '—' }}
            </div>
          </template>
        </el-table-column>
        <el-table-column label="原因与说明" min-width="220">
          <template #default="{ row }">
            <div>{{ row.reasonCode || '—' }}<span v-if="row.triggerType" class="muted">（触发：{{ row.triggerType }}）</span></div>
            <div v-if="row.note" class="muted">{{ row.note }}</div>
            <div v-if="row.reviewComment" class="muted">审核意见：{{ row.reviewComment }}</div>
          </template>
        </el-table-column>
        <el-table-column label="提交 / 审核时间" min-width="160">
          <template #default="{ row }">
            <div>{{ formatDateTime(row.createdAt) }}</div>
            <div class="muted">{{ row.reviewedAt ? formatDateTime(row.reviewedAt) : '未审核' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="150" fixed="right">
          <template #default="{ row }">
            <div v-if="row.status === 'PENDING'" class="row-actions">
              <el-button size="small" type="primary" @click="openReview(row, 'APPROVE')">通过</el-button>
              <el-button size="small" plain @click="openReview(row, 'REJECT')">驳回</el-button>
            </div>
            <span v-else class="muted">已处理</span>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-dialog v-model="dialog" :title="form.decision === 'APPROVE' ? '通过调整申请' : '驳回调整申请'" width="min(480px, 94vw)" :close-on-click-modal="false">
      <p v-if="target" class="dialog-tip">
        {{ target.studentName }} · {{ target.typeLabel }} · {{ target.reasonCode || '—' }}
        <template v-if="target.type === 'RESUME'">：通过后计划立即恢复为执行中。</template>
        <template v-else-if="target.type === 'MANUAL'">：通过后对应课次会改为休息（取消）。</template>
      </p>
      <el-form label-width="80px" label-position="top">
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

/* 表格单元格：超出列宽时单行省略，不折行、不改列宽与行高 */
.table-shell :deep(.cell) {
  white-space: nowrap;
}

.table-shell :deep(.cell > div),
.table-shell :deep(.cell > span:not(.el-tag)),
.table-shell :deep(.cell > strong) {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.table-shell :deep(.cell > span:not(.el-tag)),
.table-shell :deep(.cell > strong) {
  display: block;
}
</style>