<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus, RefreshRight } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import { ApiError } from '@/api/http'
import { createTemplate, listAdminTemplates, submitTemplate, updateTemplate } from '@/api/growth'
import type { TemplateRequest, TemplateView } from '@/api/growth'
import { listItems } from '@/api/admin'
import type { Item } from '@/api/types'
import { formatDateTime } from '@/utils/format'
import { splitCsv } from '@/utils/growth'

const status = ref('')
const loading = ref(true)
const error = ref('')
const items = ref<TemplateView[]>([])
const testItems = ref<Item[]>([])
const PAGE_SIZES = [10, 20, 50, 100]
const page = ref(1)
const size = ref(10)

const statusOptions = [
  { value: '', label: '全部' },
  { value: 'DRAFT', label: '草稿' },
  { value: 'PENDING', label: '待审核' },
  { value: 'REJECTED', label: '已驳回' },
  { value: 'ENABLED', label: '已启用' },
  { value: 'DISABLED', label: '已下架' },
]

const venueOptions = [
  { value: 'TRACK', label: '田径场/跑道' },
  { value: 'GYM', label: '健身房/体育馆' },
  { value: 'FIELD', label: '室外场地' },
  { value: 'DORM', label: '宿舍/室内' },
]
const equipmentOptions = [
  { value: 'CONE', label: '标志桶' },
  { value: 'ROPE', label: '跳绳' },
  { value: 'BOX', label: '跳箱' },
  { value: 'TREADMILL', label: '跑步机' },
  { value: 'MAT', label: '垫子' },
  { value: 'BAND', label: '弹力带' },
  { value: 'DUMBBELL', label: '哑铃' },
]
const categoryOptions = ['速度', '爆发力', '耐力', '柔韧', '力量']

const dialog = ref(false)
const editingId = ref<number | null>(null)
const saving = ref(false)
const dialogError = ref('')
const form = reactive({
  code: '',
  name: '',
  category: '速度',
  targetItemCode: 'run50',
  venue: 'TRACK',
  equipment: [] as string[],
  difficulty: 'MEDIUM',
  description: '',
  instructions: '',
  warmup: '',
  cooldown: '',
  durationMinutes: 15,
  intensityLow: 4,
  intensityHigh: 6,
  recoveryHours: 24,
  alternatives: [] as string[],
  stopTips: '',
})

const allCodes = computed(() => {
  const set = new Set<string>()
  items.value.forEach((t) => set.add(t.code))
  return Array.from(set).sort()
})

async function load() {
  loading.value = true
  error.value = ''
  try {
    items.value = await listAdminTemplates(status.value || undefined)
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '模板列表加载失败'
    items.value = []
  } finally {
    loading.value = false
  }
}

function resetForm() {
  form.code = ''
  form.name = ''
  form.category = '速度'
  form.targetItemCode = testItems.value[0]?.code || 'run50'
  form.venue = 'TRACK'
  form.equipment = []
  form.difficulty = 'MEDIUM'
  form.description = ''
  form.instructions = ''
  form.warmup = ''
  form.cooldown = ''
  form.durationMinutes = 15
  form.intensityLow = 4
  form.intensityHigh = 6
  form.recoveryHours = 24
  form.alternatives = []
  form.stopTips = ''
}

function openCreate() {
  editingId.value = null
  resetForm()
  dialogError.value = ''
  dialog.value = true
}

function openEdit(row: TemplateView) {
  editingId.value = row.id
  form.code = row.code
  form.name = row.name
  form.category = row.category
  form.targetItemCode = row.targetItemCode || ''
  form.venue = row.venue
  form.equipment = splitCsv(row.equipment)
  form.difficulty = row.difficulty || 'MEDIUM'
  form.description = row.description || ''
  form.instructions = row.instructions || ''
  form.warmup = row.warmup || ''
  form.cooldown = row.cooldown || ''
  form.durationMinutes = row.durationMinutes
  form.intensityLow = row.intensityLow
  form.intensityHigh = row.intensityHigh
  form.recoveryHours = row.recoveryHours
  form.alternatives = splitCsv(row.alternatives)
  form.stopTips = row.stopTips || ''
  dialogError.value = ''
  dialog.value = true
}

async function save() {
  if (saving.value) return
  if (!editingId.value && !/^[A-Za-z0-9_]{3,40}$/.test(form.code.trim())) {
    dialogError.value = '模板编码需为 3~40 位大写字母、数字或下划线'
    return
  }
  if (!form.name.trim()) {
    dialogError.value = '请填写模板名称'
    return
  }
  if (!form.targetItemCode) {
    dialogError.value = '请选择目标体测项目'
    return
  }
  if (form.intensityLow > form.intensityHigh) {
    dialogError.value = '强度下限不能大于上限'
    return
  }
  if (form.code && form.alternatives.includes(form.code.trim().toUpperCase())) {
    dialogError.value = '替代动作不能是模板自身'
    return
  }
  saving.value = true
  dialogError.value = ''
  const payload: TemplateRequest = {
    name: form.name.trim(),
    category: form.category,
    targetItemCode: form.targetItemCode,
    venue: form.venue,
    equipment: [...form.equipment],
    difficulty: form.difficulty,
    description: form.description.trim(),
    instructions: form.instructions.trim(),
    warmup: form.warmup.trim(),
    cooldown: form.cooldown.trim(),
    durationMinutes: form.durationMinutes,
    intensityLow: form.intensityLow,
    intensityHigh: form.intensityHigh,
    recoveryHours: form.recoveryHours,
    alternatives: [...form.alternatives],
    stopTips: form.stopTips.trim(),
    source: 'MANUAL',
  }
  try {
    if (editingId.value) {
      const current = items.value.find((t) => t.id === editingId.value)
      payload.expectedLockVersion = current?.lockVersion
      await updateTemplate(editingId.value, payload)
      ElMessage.success('模板草稿已保存')
    } else {
      payload.code = form.code.trim().toUpperCase()
      await createTemplate(payload)
      ElMessage.success('模板已创建为草稿，请提交审核')
    }
    dialog.value = false
    await load()
  } catch (e) {
    if (e instanceof ApiError) {
      const fields = e.fieldErrors.map((f) => f.message).join('；')
      dialogError.value = fields ? `${e.message}：${fields}` : e.message
    } else {
      dialogError.value = '保存失败，请稍后重试'
    }
  } finally {
    saving.value = false
  }
}

async function onSubmit(row: TemplateView) {
  try {
    const res = await submitTemplate(row.id, row.lockVersion)
    ElMessage.success(`模板 ${res.code} v${res.version} 已提交教师审核`)
    await load()
  } catch (e) {
    ElMessage.error(e instanceof ApiError ? e.message : '提交失败，请稍后重试')
  }
}

function equipmentText(value: string | null): string {
  const list = splitCsv(value)
  if (!list.length) return '无器材'
  return list.map((x) => equipmentOptions.find((o) => o.value === x)?.label || x).join('、')
}

function statusLabel(value: string): string {
  return statusOptions.find((o) => o.value === value)?.label || value
}

const pagedItems = computed(() =>
  items.value.slice((page.value - 1) * size.value, page.value * size.value),
)

watch(status, () => {
  page.value = 1
})

onMounted(async () => {
  try {
    testItems.value = await listItems()
  } catch {
    testItems.value = []
  }
  await load()
})
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="管理端 · 综合提升"
      title="训练模板录入与提交"
      description="管理员负责维护训练模板草稿并提交审核；模板启用后只读，只能由教师下架，以保证学生计划中的动作与强度来源可追溯。"
    >
      <template #actions>
        <el-button :icon="RefreshRight" :loading="loading" @click="load">刷新</el-button>
        <el-button type="primary" :icon="Plus" @click="openCreate">新建模板</el-button>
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
    <StatePanel v-else-if="!items.length" type="empty" title="没有符合条件的模板" description="点击右上角“新建模板”录入草稿。" />

    <div v-else class="hc-card table-shell">
      <el-table :data="pagedItems" stripe>
        <el-table-column label="编码 / 版本" min-width="150">
          <template #default="{ row }">
            <span class="mono">{{ row.code }}</span>
            <div class="muted">v{{ row.version }} · #{{ row.id }}</div>
          </template>
        </el-table-column>
        <el-table-column label="名称" min-width="170">
          <template #default="{ row }">
            <strong>{{ row.name }}</strong>
            <div class="muted">{{ row.category }} · 目标 {{ row.targetItemCode || '—' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="场地 / 器材" min-width="170">
          <template #default="{ row }">
            <div>{{ venueOptions.find((v) => v.value === row.venue)?.label || row.venue }}</div>
            <div class="muted">{{ equipmentText(row.equipment) }}</div>
          </template>
        </el-table-column>
        <el-table-column label="时长 / 强度 / 恢复" min-width="160">
          <template #default="{ row }">
            <div>{{ row.durationMinutes }} 分钟 · {{ row.intensityLow }}–{{ row.intensityHigh }} / 10</div>
            <div class="muted">恢复间隔 {{ row.recoveryHours }} 小时</div>
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="100">
          <template #default="{ row }">
            <StatusTag :status="row.status" :label="statusLabel(row.status)" />
          </template>
        </el-table-column>
        <el-table-column label="更新时间" min-width="150">
          <template #default="{ row }">{{ formatDateTime(row.updatedAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" min-width="180" fixed="right">
          <template #default="{ row }">
            <div class="row-actions">
              <template v-if="row.status === 'DRAFT' || row.status === 'REJECTED'">
                <el-button size="small" @click="openEdit(row)">编辑</el-button>
                <el-button size="small" type="primary" @click="onSubmit(row)">提交审核</el-button>
              </template>
              <span v-else class="muted">不可编辑</span>
            </div>
          </template>
        </el-table-column>
      </el-table>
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
    </div>

    <el-dialog v-model="dialog" :title="editingId ? '编辑模板草稿' : '新建模板草稿'" width="min(720px, 94vw)" :close-on-click-modal="false">
      <el-form label-width="112px" label-position="left" class="tpl-form">
        <el-form-item label="模板编码">
          <el-input v-model="form.code" :disabled="editingId !== null" placeholder="大写字母、数字、下划线，如 SPRINT_DRILL_1" maxlength="40" />
        </el-form-item>
        <el-form-item label="模板名称">
          <el-input v-model="form.name" maxlength="80" placeholder="如 30 秒快频跑" />
        </el-form-item>
        <div class="tpl-form__row">
          <el-form-item label="类别">
            <el-select v-model="form.category" filterable allow-create style="width: 150px">
              <el-option v-for="c in categoryOptions" :key="c" :label="c" :value="c" />
            </el-select>
          </el-form-item>
          <el-form-item label="目标项目">
            <el-select v-model="form.targetItemCode" style="width: 190px">
              <el-option v-for="i in testItems" :key="i.code" :label="`${i.name}（${i.code}）`" :value="i.code" />
            </el-select>
          </el-form-item>
        </div>
        <div class="tpl-form__row">
          <el-form-item label="场地">
            <el-select v-model="form.venue" style="width: 190px">
              <el-option v-for="v in venueOptions" :key="v.value" :label="v.label" :value="v.value" />
            </el-select>
          </el-form-item>
          <el-form-item label="器材">
            <el-select v-model="form.equipment" multiple collapse-tags placeholder="不选表示无需器材" style="width: 240px">
              <el-option v-for="o in equipmentOptions" :key="o.value" :label="o.label" :value="o.value" />
            </el-select>
          </el-form-item>
        </div>
        <div class="tpl-form__row">
          <el-form-item label="单次时长（分钟）">
            <el-input-number v-model="form.durationMinutes" :min="5" :max="120" />
          </el-form-item>
          <el-form-item label="强度区间">
            <el-input-number v-model="form.intensityLow" :min="1" :max="10" />
            <span class="range-sep">至</span>
            <el-input-number v-model="form.intensityHigh" :min="1" :max="10" />
          </el-form-item>
          <el-form-item label="恢复（小时）">
            <el-input-number v-model="form.recoveryHours" :min="0" :max="168" />
          </el-form-item>
        </div>
        <el-form-item label="已审核替代动作">
          <el-select v-model="form.alternatives" multiple filterable placeholder="可被学生选择为“较轻替代”的已存在模板编码" style="width: 100%">
            <el-option v-for="c in allCodes" :key="c" :label="c" :value="c" :disabled="editingId === null && c === form.code.trim().toUpperCase()" />
          </el-select>
        </el-form-item>
        <el-form-item label="简介">
          <el-input v-model="form.description" type="textarea" :rows="2" maxlength="300" show-word-limit />
        </el-form-item>
        <el-form-item label="动作说明">
          <el-input v-model="form.instructions" type="textarea" :rows="3" maxlength="500" show-word-limit />
        </el-form-item>
        <div class="tpl-form__row">
          <el-form-item label="热身">
            <el-input v-model="form.warmup" type="textarea" :rows="2" maxlength="300" style="width: 230px" />
          </el-form-item>
          <el-form-item label="放松">
            <el-input v-model="form.cooldown" type="textarea" :rows="2" maxlength="300" style="width: 230px" />
          </el-form-item>
        </div>
        <el-form-item label="停止提示">
          <el-input v-model="form.stopTips" placeholder="如 出现胸闷、头晕、关节疼痛立即停止并告知教师" maxlength="300" />
        </el-form-item>
      </el-form>
      <p class="muted dialog-note">提交审核后草稿只读；教师审核通过才可被学生计划选用，驳回后可修改并重新提交。强度区间、恢复间隔与器械会直接约束排课结果。</p>
      <p v-if="dialogError" class="form-error">{{ dialogError }}</p>
      <template #footer>
        <el-button @click="dialog = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存草稿</el-button>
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
  padding: 0 24px 20px 0;
  max-width: 100%;
  overflow-x: auto;
}
.pagination-bar :deep(.el-pagination) {
  flex-wrap: wrap;
  row-gap: 8px;
}
.row-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.tpl-form__row {
  display: flex;
  gap: var(--space-3);
  flex-wrap: wrap;
  align-items: center;
}
@media (max-width: 480px) {
  .tpl-form__row > .el-form-item {
    width: 100%;
    min-width: 0;
  }
  .tpl-form__row :deep(.el-form-item__content) {
    min-width: 0;
    gap: var(--space-1);
  }
  .tpl-form__row :deep(.el-select),
  .tpl-form__row :deep(.el-textarea) {
    max-width: 100%;
  }
}

@media (max-width: 520px) {
  .tpl-form :deep(.el-form-item) {
    display: block;
  }
  .tpl-form :deep(.el-form-item__label) {
    width: auto !important;
    display: block;
    text-align: left;
    margin-bottom: 4px;
  }
  .tpl-form :deep(.el-form-item__content) {
    margin-left: 0 !important;
  }
  .tpl-form__row > .el-form-item {
    flex: 1 1 100%;
    min-width: 0;
  }
  .tpl-form__row :deep(.el-select),
  .tpl-form__row :deep(.el-textarea),
  .tpl-form__row :deep(.el-input),
  .tpl-form__row :deep(.el-input-number) {
    width: 100% !important;
  }
}
.range-sep {
  margin: 0 8px;
  color: var(--color-text-tertiary);
  font-size: var(--text-sm);
}
.dialog-note {
  font-size: var(--text-xs);
  line-height: 1.6;
}
.form-error {
  font-size: var(--text-sm);
  color: var(--color-danger);
}
</style>
