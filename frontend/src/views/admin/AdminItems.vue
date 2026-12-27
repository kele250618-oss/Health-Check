<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import { Plus, RefreshRight, Search, Warning } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import { createItem, listItems, updateItem } from '@/api/admin'
import { ApiError } from '@/api/http'
import type { Item, ItemDirection, ItemSexScope, ItemValueType } from '@/api/types'
import { fieldErrorMap } from '@/utils/format'

const valueTypeOptions: Array<{ value: ItemValueType; label: string }> = [
  { value: 'DECIMAL', label: '小数' },
  { value: 'INTEGER', label: '整数' },
  { value: 'DERIVED', label: '派生指标' },
]

const directionOptions: Array<{ value: ItemDirection; label: string }> = [
  { value: 'HIGHER_BETTER', label: '越高越好' },
  { value: 'LOWER_BETTER', label: '越低越好' },
  { value: 'TARGET_RANGE', label: '区间达标' },
  { value: 'NEUTRAL', label: '不比较高下' },
]

const sexOptions: Array<{ value: ItemSexScope; label: string }> = [
  { value: 'ALL', label: '不限' },
  { value: 'MALE', label: '男' },
  { value: 'FEMALE', label: '女' },
]

const stageOptions = [
  { value: 'PRIMARY', label: '小学' },
  { value: 'JUNIOR', label: '初中' },
  { value: 'SENIOR', label: '高中' },
  { value: 'UNIVERSITY', label: '大学' },
]

const directionLabels = Object.fromEntries(directionOptions.map((o) => [o.value, o.label])) as Record<string, string>
const sexLabels = Object.fromEntries(sexOptions.map((o) => [o.value, o.label])) as Record<string, string>
const stageLabels = Object.fromEntries(stageOptions.map((o) => [o.value, o.label])) as Record<string, string>
const valueTypeLabels = Object.fromEntries(valueTypeOptions.map((o) => [o.value, o.label])) as Record<string, string>

function precisionLabel(item: Item) {
  if (item.valueType === 'DERIVED') return '派生计算'
  if (item.valueType === 'INTEGER' || item.decimalPlaces === 0) return '整数'
  return `${item.decimalPlaces ?? 2} 位小数`
}

function stageLabel(scope: string | null | undefined) {
  if (!scope || scope === 'ALL') return '全学段'
  return scope
    .split(',')
    .map((s) => stageLabels[s.trim()] || s.trim())
    .join('、')
}

const loading = ref(true)
const loadError = ref('')
const items = ref<Item[]>([])
const keyword = ref('')
const PAGE_SIZES = [10, 20, 50, 100]
const page = ref(1)
const size = ref(10)

const filteredItems = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return items.value
  return items.value.filter(
    (item) =>
      item.code.toLowerCase().includes(kw) ||
      item.name.toLowerCase().includes(kw) ||
      (item.category || '').toLowerCase().includes(kw) ||
      (item.standardSource || '').toLowerCase().includes(kw) ||
      stageLabel(item.stageScope).includes(kw),
  )
})

const pagedItems = computed(() =>
  filteredItems.value.slice((page.value - 1) * size.value, page.value * size.value),
)

watch(keyword, () => {
  page.value = 1
})

async function loadItems(showLoading = true) {
  if (showLoading) {
    loading.value = true
    loadError.value = ''
  }
  try {
    items.value = await listItems()
  } catch (error) {
    const message = error instanceof ApiError ? error.message : '项目字典加载失败'
    if (showLoading) loadError.value = message
    else ElMessage.error(message)
  } finally {
    if (showLoading) loading.value = false
  }
}

const dialogVisible = ref(false)
const detailVisible = ref(false)
const selectedItem = ref<Item | null>(null)
const constraintDialogVisible = ref(false)
const editMode = ref<'create' | 'edit'>('create')
const editingId = ref<number | null>(null)
const saving = ref(false)
const submitError = ref('')
const formRef = ref<FormInstance>()
const form = reactive({
  code: '',
  name: '',
  unit: '',
  category: '体质',
  description: '',
  valueType: 'DECIMAL' as ItemValueType,
  decimalPlaces: 2,
  direction: 'HIGHER_BETTER' as ItemDirection,
  sexScope: 'ALL' as ItemSexScope,
  stageScope: [] as string[],
  standardSource: '《国家学生体质健康标准（2014年修订）》',
  displayOrder: 0,
  enabled: true,
})

const rules: FormRules = {
  code: [
    { required: true, message: '请输入项目编码', trigger: 'blur' },
    { pattern: /^[a-z][a-z0-9_]{1,29}$/, message: '须为小写字母开头的 2 至 30 位小写字母、数字或下划线', trigger: 'blur' },
  ],
  name: [
    { required: true, message: '请输入项目名称', trigger: 'blur' },
    { max: 60, message: '不能超过 60 个字符', trigger: 'blur' },
  ],
  unit: [
    { required: true, message: '请输入计量单位', trigger: 'blur' },
    { max: 16, message: '不能超过 16 个字符', trigger: 'blur' },
  ],
}

function openCreate() {
  editMode.value = 'create'
  editingId.value = null
  form.code = ''
  form.name = ''
  form.unit = ''
  form.category = '体质'
  form.description = ''
  form.valueType = 'DECIMAL'
  form.decimalPlaces = 2
  form.direction = 'HIGHER_BETTER'
  form.sexScope = 'ALL'
  form.stageScope = []
  form.standardSource = '《国家学生体质健康标准（2014年修订）》'
  form.displayOrder = 0
  form.enabled = true
  submitError.value = ''
  formRef.value?.clearValidate()
  dialogVisible.value = true
}

function openDetail(item: Item) {
  selectedItem.value = item
  detailVisible.value = true
}

function openEdit(item: Item) {
  editMode.value = 'edit'
  editingId.value = item.id
  form.code = item.code
  form.name = item.name
  form.unit = item.unit
  form.category = item.category || '体质'
  form.description = item.description || ''
  form.valueType = item.valueType || 'DECIMAL'
  form.decimalPlaces = item.decimalPlaces ?? (form.valueType === 'INTEGER' ? 0 : 2)
  form.direction = item.direction || 'HIGHER_BETTER'
  form.sexScope = item.sexScope || 'ALL'
  form.stageScope = item.stageScope && item.stageScope !== 'ALL' ? item.stageScope.split(',').filter(Boolean) : []
  form.standardSource = item.standardSource || ''
  form.displayOrder = item.displayOrder ?? 0
  form.enabled = Boolean(item.enabled)
  submitError.value = ''
  formRef.value?.clearValidate()
  dialogVisible.value = true
}

function handleValueTypeChange(value: ItemValueType) {
  if (value === 'INTEGER') {
    form.decimalPlaces = 0
  } else if (value === 'DERIVED') {
    form.direction = 'TARGET_RANGE'
  }
}

async function submit() {
  if (saving.value) return
  submitError.value = ''
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return
  saving.value = true
  const payload = {
    code: form.code.trim(),
    name: form.name.trim(),
    unit: form.unit.trim(),
    category: form.category.trim() || '体质',
    description: form.description.trim(),
    valueType: form.valueType,
    decimalPlaces: form.valueType === 'INTEGER' ? 0 : form.decimalPlaces,
    direction: form.direction,
    sexScope: form.sexScope,
    stageScope: form.stageScope.length === 0 ? 'ALL' : form.stageScope.join(','),
    standardSource: form.standardSource.trim(),
    displayOrder: form.displayOrder ?? 0,
    enabled: form.enabled,
  }
  try {
    if (editMode.value === 'create') {
      const created = await createItem(payload)
      ElMessage.success(`项目 ${created.name}（${created.code}）已创建`)
    } else if (editingId.value) {
      const updated = await updateItem(editingId.value, payload)
      ElMessage.success(`项目 ${updated.name} 已更新`)
    }
    dialogVisible.value = false
    await loadItems(false)
  } catch (error) {
    if (error instanceof ApiError) {
      const fields = fieldErrorMap(error.fieldErrors)
      submitError.value =
        fields.code ||
        fields.unit ||
        fields.enabled ||
        fields.name ||
        fields.decimalPlaces ||
        fields.stageScope ||
        error.message
    } else {
      submitError.value = '保存项目失败，请稍后重试'
    }
  } finally {
    saving.value = false
  }
}

onMounted(() => loadItems())
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="管理端 · 项目字典"
      title="体测项目与计量单位"
      description="维护体测项目的计量单位、精度、成绩方向与适用人群。"
    >
      <template #title-right>
        <button type="button" class="constraint-badge" aria-label="查看项目字典口径与维护约束" @click="constraintDialogVisible = true">
          <el-icon><Warning /></el-icon>
          <span>口径与约束</span>
        </button>
      </template>
      <template #actions>
        <el-button plain :icon="RefreshRight" :loading="loading" @click="loadItems()">刷新</el-button>
        <el-button type="primary" :icon="Plus" @click="openCreate">新建项目</el-button>
      </template>
    </PageHeader>

    <el-dialog v-model="constraintDialogVisible" title="项目字典口径与维护约束" width="min(560px, 94vw)">
      <section class="constraint-section">
        <h3>标准依据</h3>
        <p>项目字典须依据《国家学生体质健康标准（2014年修订）》维护，具体标准口径以该标准及校方确认的正式评分依据为准。</p>
      </section>
      <section class="constraint-section">
        <h3>维护字段</h3>
        <p>项目编码、项目名称、计量单位、分类、值类型、成绩方向、小数位数、适用性别、适用学段、展示顺序、标准来源、说明、启用状态。</p>
      </section>
      <section class="constraint-section">
        <h3>维护约束</h3>
        <ul>
          <li>项目编码创建后不可修改；评分规则、成绩录入单位和 CSV 预检均以项目字典为依据。</li>
          <li>项目一旦被评分规则引用，计量单位固定不可修改，且不能停用。</li>
          <li>评分仍按批次锁定的规则版本计算，复核与发布继续按既有流程门控；字典补全不会自动套用国标评分表。</li>
          <li>CSV 预检中单位与项目字典不一致会直接报错，不做自动换算。</li>
        </ul>
      </section>
      <template #footer>
        <el-button type="primary" @click="constraintDialogVisible = false">知道了</el-button>
      </template>
    </el-dialog>

    <el-drawer
      v-model="detailVisible"
      direction="rtl"
      size="min(560px, 96vw)"
      class="item-drawer"
      destroy-on-close
    >
      <template #header>
        <div class="item-drawer__head">
          <div class="eyebrow">项目字典 · 项目详情</div>
          <div class="item-drawer__title">
            <h3>{{ selectedItem?.name || '项目详情' }}</h3>
            <code v-if="selectedItem" class="item-code mono">{{ selectedItem.code }}</code>
            <StatusTag
              v-if="selectedItem"
              :status="selectedItem.enabled ? 'ENABLED' : 'CLOSED'"
              :label="selectedItem.enabled ? '已启用' : '已停用'"
            />
          </div>
        </div>
      </template>

      <div v-if="selectedItem" class="item-drawer__body">
        <section class="detail-section">
          <h4>基本信息</h4>
          <dl class="detail-grid">
            <dt>项目名称</dt>
            <dd>{{ selectedItem.name }}</dd>
            <dt>项目编码</dt>
            <dd><code class="mono">{{ selectedItem.code }}</code></dd>
            <dt>分类</dt>
            <dd>{{ selectedItem.category || '—' }}</dd>
            <dt>单位 / 精度</dt>
            <dd>
              <span class="unit-chip mono">{{ selectedItem.unit }}</span>
              <span class="meta-text">{{ precisionLabel(selectedItem) }}</span>
            </dd>
            <dt>值类型</dt>
            <dd>{{ valueTypeLabels[selectedItem.valueType] || selectedItem.valueType || '—' }}</dd>
            <dt>成绩方向</dt>
            <dd>{{ directionLabels[selectedItem.direction] || selectedItem.direction || '—' }}</dd>
            <dt>适用性别</dt>
            <dd>{{ sexLabels[selectedItem.sexScope] || selectedItem.sexScope || '—' }}</dd>
            <dt>适用学段</dt>
            <dd>{{ stageLabel(selectedItem.stageScope) }}</dd>
            <dt>展示顺序</dt>
            <dd>{{ selectedItem.displayOrder ?? '—' }}</dd>
          </dl>
        </section>

        <section class="detail-section">
          <h4>标准来源与说明</h4>
          <dl class="detail-grid detail-grid--text">
            <dt>标准来源</dt>
            <dd class="detail-text">{{ selectedItem.standardSource || '—' }}</dd>
            <dt>说明</dt>
            <dd class="detail-text">{{ selectedItem.description || '—' }}</dd>
          </dl>
        </section>
      </div>
    </el-drawer>

    <section class="hc-card hc-card--padded">
      <div class="toolbar">
        <el-input v-model="keyword" placeholder="搜索项目名称、编码、分类、学段或标准来源" clearable :prefix-icon="Search" style="width: 340px" />
        <span class="toolbar__count">共 {{ filteredItems.length }} / {{ items.length }} 个项目</span>
      </div>

      <StatePanel v-if="loading" type="loading" title="正在加载项目字典" />
      <StatePanel v-else-if="loadError" type="error" title="项目字典加载失败" :description="loadError" @retry="loadItems()" />
      <StatePanel
        v-else-if="filteredItems.length === 0"
        type="empty"
        title="没有找到匹配结果"
        description="调整筛选条件后重试。"
      />
      <div v-else class="table-shell">
        <el-table :data="pagedItems" row-key="id" style="width: 100%">
          <el-table-column label="项目编码" min-width="152">
            <template #default="{ row }"><code class="item-code mono">{{ row.code }}</code></template>
          </el-table-column>
          <el-table-column label="项目名称" min-width="120">
            <template #default="{ row }"><strong>{{ row.name }}</strong></template>
          </el-table-column>
          <el-table-column label="单位 / 精度" min-width="108">
            <template #default="{ row }">
              <div class="cell-stack">
                <span class="unit-chip mono">{{ row.unit }}</span>
                <span class="meta-text">{{ precisionLabel(row) }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="成绩方向" min-width="92">
            <template #default="{ row }"><span class="meta-text">{{ directionLabels[row.direction] || row.direction || '—' }}</span></template>
          </el-table-column>
          <el-table-column label="适用人群" min-width="126">
            <template #default="{ row }">
              <div class="cell-stack">
                <span class="meta-text">{{ sexLabels[row.sexScope] || row.sexScope || '—' }}</span>
                <span class="meta-text">{{ stageLabel(row.stageScope) }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column prop="category" label="分类" min-width="80" />
          <el-table-column label="标准来源" min-width="130" show-overflow-tooltip>
            <template #default="{ row }"><span class="meta-text">{{ row.standardSource || '—' }}</span></template>
          </el-table-column>
          <el-table-column label="说明" min-width="138" show-overflow-tooltip>
            <template #default="{ row }"><span class="desc-text">{{ row.description || '—' }}</span></template>
          </el-table-column>
          <el-table-column label="状态" min-width="78">
            <template #default="{ row }">
              <StatusTag :status="row.enabled ? 'ENABLED' : 'CLOSED'" :label="row.enabled ? '已启用' : '已停用'" />
            </template>
          </el-table-column>
          <el-table-column label="操作" width="96" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" :aria-label="`查看 ${row.name} 详情`" @click="openDetail(row)">详情</el-button>
              <el-button link type="primary" :aria-label="`编辑 ${row.name}`" @click="openEdit(row)">编辑</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <div v-if="!loading && !loadError && filteredItems.length > 0" class="pagination-bar">
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="size"
          :page-sizes="PAGE_SIZES"
          :total="filteredItems.length"
          background
          layout="total, sizes, prev, pager, next, jumper"
        />
      </div>
    </section>

    <el-dialog v-model="dialogVisible" :title="editMode === 'create' ? '新建体测项目' : `编辑项目 · ${form.code}`" width="min(640px, 94vw)" destroy-on-close>
      <div class="dialog-hint">
        项目编码创建后不可修改；单位一旦被规则引用将锁定。小数位数与成绩方向为国标口径元数据，用于规则维护、录入提示与后续统计，不替代评分规则版本校验。
      </div>
      <div v-if="submitError" class="dialog-error" role="alert">{{ submitError }}</div>
      <el-form ref="formRef" :model="form" :rules="rules" label-position="right" label-width="108px">
        <el-form-item label="项目编码" prop="code">
          <el-input v-model="form.code" :disabled="editMode === 'edit'" maxlength="30" placeholder="小写字母开头，例如 run50 或 sit_reach" />
        </el-form-item>
        <el-form-item label="项目名称" prop="name">
          <el-input v-model="form.name" maxlength="60" placeholder="例如：坐位体前屈" />
        </el-form-item>
        <div class="form-row">
          <el-form-item label="计量单位" prop="unit" class="grow">
            <el-input v-model="form.unit" maxlength="16" placeholder="例如：s、cm、次" />
          </el-form-item>
          <el-form-item label="分类" class="grow">
            <el-input v-model="form.category" maxlength="30" placeholder="例如：柔韧、速度、力量" />
          </el-form-item>
        </div>
        <div class="form-row">
          <el-form-item label="值类型" class="grow">
            <el-select v-model="form.valueType" style="width: 100%" @change="handleValueTypeChange">
              <el-option v-for="opt in valueTypeOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </el-form-item>
          <el-form-item label="成绩方向" class="grow">
            <el-select v-model="form.direction" style="width: 100%">
              <el-option v-for="opt in directionOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </el-form-item>
        </div>
        <div class="form-row">
          <el-form-item label="小数位数" class="grow">
            <el-input-number v-model="form.decimalPlaces" :min="0" :max="2" :step="1" :disabled="form.valueType === 'INTEGER'" style="width: 100%" />
          </el-form-item>
          <el-form-item label="适用性别" class="grow">
            <el-select v-model="form.sexScope" style="width: 100%">
              <el-option v-for="opt in sexOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </el-form-item>
        </div>
        <div class="form-row">
          <el-form-item label="适用学段" class="grow">
            <el-select v-model="form.stageScope" multiple collapse-tags collapse-tags-tooltip clearable placeholder="不选表示全学段" style="width: 100%">
              <el-option v-for="opt in stageOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </el-form-item>
          <el-form-item label="展示顺序" class="grow">
            <el-input-number v-model="form.displayOrder" :min="0" :max="9999" :step="10" controls-position="right" style="width: 100%" />
          </el-form-item>
        </div>
        <el-form-item label="标准来源">
          <el-input v-model="form.standardSource" maxlength="200" placeholder="例如：《国家学生体质健康标准（2014年修订）》" />
        </el-form-item>
        <el-form-item label="说明（可选）">
          <el-input v-model="form.description" type="textarea" :rows="2" maxlength="255" show-word-limit placeholder="说明录入方式、测量次数与注意事项" />
        </el-form-item>
        <el-form-item v-if="editMode === 'edit'" label="启用状态">
          <el-switch v-model="form.enabled" active-text="启用" inactive-text="停用" />
          <span class="switch-hint">被评分规则引用的项目不可停用，请先复制规则版本并移除引用。</span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submit">{{ editMode === 'create' ? '创建项目' : '保存修改' }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.constraint-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: var(--radius-pill);
  background: var(--color-demo-bg);
  border: 1px solid var(--color-demo-border);
  color: var(--color-demo-fg);
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1.5;
  cursor: pointer;
}
.constraint-badge .el-icon {
  font-size: var(--text-base);
}
.constraint-badge:hover {
  background: var(--color-demo-border);
}
.constraint-section + .constraint-section {
  margin-top: 18px;
}

/* ---------- 项目详情右侧抽屉：完整显示长文本，内容区可滚动 ---------- */
.item-drawer__head {
  min-width: 0;
}

.item-drawer__title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
}

.item-drawer__title h3 {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 600;
  line-height: 1.4;
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}

.item-drawer__body {
  display: flex;
  flex-direction: column;
  gap: 20px;
  max-height: calc(100vh - 144px);
  padding-right: 4px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--color-scrollbar) transparent;
}

.item-drawer__body::-webkit-scrollbar {
  width: 8px;
}

.item-drawer__body::-webkit-scrollbar-thumb {
  background: var(--color-scrollbar);
  border-radius: var(--radius-pill);
}

.detail-section + .detail-section {
  padding-top: 18px;
  border-top: 1px solid var(--color-border-light);
}

.detail-section h4 {
  margin: 0 0 10px;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}

.detail-grid {
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr);
  gap: 10px 14px;
  margin: 0;
  align-items: start;
}

.detail-grid dt {
  font-size: var(--text-xs);
  line-height: 1.7;
  color: var(--color-text-tertiary);
}

.detail-grid dd {
  min-width: 0;
  margin: 0;
  font-size: var(--text-sm);
  line-height: 1.7;
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}

.detail-grid dd .meta-text {
  margin-left: 6px;
}

.detail-grid--text dt {
  padding-top: 2px;
}

.detail-text {
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
  font-size: var(--text-sm);
  line-height: 1.8;
  color: var(--color-text-secondary);
}

@media (max-width: 640px) {
  .detail-grid {
    grid-template-columns: 76px minmax(0, 1fr);
    gap: 8px 10px;
  }
}

.constraint-section h3 {
  margin: 0 0 6px;
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: 1.6;
  color: var(--color-text-primary);
}

.constraint-section p,
.constraint-section ul {
  margin: 0;
  font-size: var(--text-sm);
  line-height: 1.7;
  color: var(--color-text-secondary);
}

.constraint-section ul {
  padding-left: 20px;
}

.constraint-section li + li {
  margin-top: 4px;
}

.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.toolbar__count {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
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

.item-code {
  font-size: var(--text-xs);
  padding: 2px 7px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  white-space: nowrap;
}

.unit-chip {
  display: inline-flex;
  padding: 2px 9px;
  border-radius: var(--radius-lg);
  background: var(--color-primary-soft);
  color: var(--color-primary-hover);
  font-size: var(--text-xs);
  font-weight: 600;
}

.cell-stack {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}

.meta-text {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  line-height: 1.6;
}

.desc-text {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  line-height: 1.6;
}

.dialog-hint {
  margin-bottom: 13px;
  padding: 10px 12px;
  border-radius: var(--radius-lg);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
  font-size: var(--text-xs);
  line-height: 1.65;
  color: var(--color-text-tertiary);
}

.dialog-error {
  margin-bottom: 13px;
  padding: 10px 12px;
  border-radius: var(--radius-lg);
  background: var(--color-danger-soft);
  border: 1px solid var(--color-danger-border);
  color: var(--color-danger);
  font-size: var(--text-sm);
  line-height: 1.6;
}

.form-row {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}

.form-row .grow {
  flex: 1;
  min-width: 240px;
}

.switch-hint {
  margin-left: 10px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  line-height: 1.5;
}

/* 表格单元格：超出列宽时单行省略，不折行、不改列宽与行高 */
.table-shell :deep(.cell) {
  white-space: nowrap;
}

.table-shell :deep(.cell-stack > *) {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.table-shell :deep(.cell > .meta-text) {
  display: block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>