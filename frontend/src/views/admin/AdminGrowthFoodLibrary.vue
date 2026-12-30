<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { MagicStick, Plus, RefreshRight, Search } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import StatePanel from '@/components/StatePanel.vue'
import { ApiError } from '@/api/http'
import { createFood, getGrowthLabels, listFoodLibrary, llmLookupFoods, updateFood } from '@/api/growth'
import type { FoodDraft, FoodRequest, FoodView, GrowthLabels, ServingOption } from '@/api/growth'
import { formatDateTime } from '@/utils/format'
import { readPositiveIntQuery, readStringQuery, useRouteQuery } from '@/utils/queryState'

const labels = ref<GrowthLabels | null>(null)
const categories = computed(() =>
  Object.entries(
    labels.value?.foodCategories || {
      STAPLE: '主食',
      PROTEIN: '蛋白质来源',
      VEGETABLE: '蔬菜',
      FRUIT: '水果',
      DAIRY: '奶类',
      DRINK: '饮品',
      SNACK: '零食点心',
      MIXED: '复合菜/套餐',
      OTHER: '其他',
    },
  ),
)
const allergenOptions = computed(() => Object.entries(labels.value?.allergens || {}))

function categoryLabel(code: string): string {
  return categories.value.find(([v]) => v === code)?.[1] || code
}

function allergenLabel(code: string): string {
  const key = code.trim().toUpperCase()
  if (key === 'NONE') return ''
  return allergenOptions.value.find(([v]) => v === key)?.[1] || code
}

function allergenText(row: FoodView): string {
  const list = row.allergenLabels?.length ? row.allergenLabels : row.allergens.map(allergenLabel).filter((x) => x)
  return list.length ? list.join('、') : '未标注'
}

function fmtNutri(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : String(value)
}

function servingsText(list: ServingOption[] | null | undefined): string {
  return (list || []).map((s) => `${s.label} ${s.grams} 克`).join('、')
}

/** 常见份量的可编辑文本：单位=克数（与 parseServings 对应） */
function servingsInput(list: ServingOption[] | null | undefined): string {
  return (list || []).map((s) => `${s.label}=${s.grams}`).join('、')
}

// ---------- 食物表单（手动新增 / 编辑 / AI 草稿确认共用） ----------
interface FoodForm {
  name: string
  aliasesText: string
  category: string
  energy: string
  protein: string
  fat: string
  carb: string
  sodium: string
  defaultServingG: string
  servingLabel: string
  servingsText: string
  allergens: string[]
  allergenInfoComplete: boolean
  enabled: boolean
}

function emptyFoodForm(): FoodForm {
  return {
    name: '',
    aliasesText: '',
    category: 'STAPLE',
    energy: '',
    protein: '',
    fat: '',
    carb: '',
    sodium: '',
    defaultServingG: '100',
    servingLabel: '一份',
    servingsText: '',
    allergens: [],
    allergenInfoComplete: true,
    enabled: true,
  }
}

function numToText(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value)
}

function formFromFoodView(row: FoodView): FoodForm {
  return {
    name: row.name,
    aliasesText: row.aliases.join('、'),
    category: row.category,
    energy: numToText(row.energyKcal100g),
    protein: numToText(row.proteinG100g),
    fat: numToText(row.fatG100g),
    carb: numToText(row.carbG100g),
    sodium: numToText(row.sodiumMg100g),
    defaultServingG: String(row.defaultServingG),
    servingLabel: row.servingLabel || '一份',
    servingsText: servingsInput(row.servings),
    allergens: row.allergens.filter((a) => a && a !== 'NONE'),
    allergenInfoComplete: row.allergenInfoComplete,
    enabled: row.enabled,
  }
}

function formFromDraft(d: FoodDraft): FoodForm {
  return {
    name: d.name,
    aliasesText: (d.aliases || []).join('、'),
    category: d.category || 'OTHER',
    energy: numToText(d.energyKcal100g),
    protein: numToText(d.proteinG100g),
    fat: numToText(d.fatG100g),
    carb: numToText(d.carbG100g),
    sodium: numToText(d.sodiumMg100g),
    defaultServingG: String(d.defaultServingG || 100),
    servingLabel: d.servingLabel || '一份',
    servingsText: servingsInput(d.servings),
    allergens: (d.allergens || []).filter((a) => a && a !== 'NONE'),
    allergenInfoComplete: d.allergenInfoComplete !== false,
    enabled: true,
  }
}

const DECIMAL_RE = /^\d+(\.\d{1,2})?$/

function parseDecimal(raw: string, max: number, label: string, required: boolean): { value?: number | null; error?: string } {
  const text = raw.trim()
  if (!text) {
    return required ? { error: `${label}为必填项` } : { value: null }
  }
  if (!DECIMAL_RE.test(text)) return { error: `${label}需为非负数字，最多保留 2 位小数` }
  const n = Number(text)
  if (!Number.isFinite(n) || n < 0 || n > max) return { error: `${label}需在 0~${max} 之间` }
  return { value: n }
}

function parseAliases(raw: string): { value?: string[]; error?: string } {
  const list = raw
    .split(/[,，、\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
  const distinct = Array.from(new Set(list))
  if (distinct.length > 5) return { error: '别名最多填写 5 个（用顿号或逗号分隔）' }
  if (distinct.some((a) => a.length > 20)) return { error: '单个别名不超过 20 个字符' }
  return { value: distinct }
}

function parseServings(raw: string): { value?: ServingOption[]; error?: string } {
  const parts = raw
    .split(/[,，、;；\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
  if (parts.length > 4) return { error: '常见份量最多填写 4 个' }
  const list: ServingOption[] = []
  const seen = new Set<string>()
  for (const part of parts) {
    const m = part.match(/^(.+?)\s*[=＝:：]\s*(\d+)$/)
    if (!m) return { error: `份量「${part}」格式应为“单位=克数”，如 碗=200` }
    const label = m[1].trim()
    const grams = Number(m[2])
    if (!label || label.length > 10) return { error: '份量单位必填，且不超过 10 个字符' }
    if (!Number.isInteger(grams) || grams < 1 || grams > 2000) return { error: '份量克数需为 1~2000 之间的整数' }
    if (seen.has(label)) return { error: `份量单位不能重复：${label}` }
    seen.add(label)
    list.push({ label, grams })
  }
  return { value: list }
}

function buildFoodPayload(form: FoodForm): { payload?: Omit<FoodRequest, 'expectedLockVersion' | 'source' | 'modelName'>; error?: string } {
  const name = form.name.trim()
  if (!name) return { error: '请填写食物名称' }
  if (name.length > 30) return { error: '食物名称不超过 30 个字符' }
  if (!form.category) return { error: '请选择食物类别' }
  const energy = parseDecimal(form.energy, 900, '每 100 克能量', true)
  if (energy.error) return { error: energy.error }
  const protein = parseDecimal(form.protein, 100, '每 100 克蛋白质', true)
  if (protein.error) return { error: protein.error }
  const fat = parseDecimal(form.fat, 100, '每 100 克脂肪', true)
  if (fat.error) return { error: fat.error }
  const carb = parseDecimal(form.carb, 100, '每 100 克碳水化合物', true)
  if (carb.error) return { error: carb.error }
  const sodium = parseDecimal(form.sodium, 20000, '每 100 克钠', false)
  if (sodium.error) return { error: sodium.error }
  const servingGText = form.defaultServingG.trim()
  if (!/^\d+$/.test(servingGText)) return { error: '默认份量需为 1~2000 克之间的整数' }
  const defaultServingG = Number(servingGText)
  if (defaultServingG < 1 || defaultServingG > 2000) return { error: '默认份量需为 1~2000 克之间的整数' }
  const servingLabel = form.servingLabel.trim() || '一份'
  if (servingLabel.length > 10) return { error: '份量说明不超过 10 个字符' }
  const aliases = parseAliases(form.aliasesText)
  if (aliases.error) return { error: aliases.error }
  const servings = parseServings(form.servingsText)
  if (servings.error) return { error: servings.error }
  return {
    payload: {
      name,
      aliases: aliases.value || [],
      category: form.category,
      energyKcal100g: energy.value as number,
      proteinG100g: protein.value as number,
      fatG100g: fat.value as number,
      carbG100g: carb.value as number,
      sodiumMg100g: sodium.value === null || sodium.value === undefined ? null : sodium.value,
      defaultServingG,
      servingLabel,
      servings: servings.value || [],
      allergens: form.allergens.length ? [...form.allergens] : ['NONE'],
      allergenInfoComplete: form.allergenInfoComplete,
      enabled: form.enabled,
    },
  }
}

function describeError(e: unknown, fallback: string): string {
  if (e instanceof ApiError) {
    const fields = e.fieldErrors.map((f) => f.message).join('；')
    return fields ? `${e.message}：${fields}` : e.message
  }
  return fallback
}

// ---------- 列表 ----------
const route = useRoute()
const routeQuery = useRouteQuery(route)
const PAGE_SIZES = [5, 10, 20, 50, 100]
const PAGE_SIZE_VALUES = PAGE_SIZES.map((item) => String(item))
const rawCategory = route.query.category
const keyword = ref(typeof route.query.keyword === 'string' ? route.query.keyword.slice(0, 30) : '')
const categoryFilter = ref(typeof rawCategory === 'string' && /^[A-Z0-9_]{1,30}$/.test(rawCategory) ? rawCategory : '')
const listLoading = ref(true)
const listError = ref('')
const foods = ref<FoodView[]>([])
const page = ref(readPositiveIntQuery(route.query, 'page', 1))
const size = ref(Number(readStringQuery(route.query, 'size', PAGE_SIZE_VALUES, '5')))
let suppressFoodFilterReset = false
const pagedFoods = computed(() => foods.value.slice((page.value - 1) * size.value, page.value * size.value))

function syncFoodQuery() {
  void routeQuery.replace(
    { keyword: keyword.value.trim(), category: categoryFilter.value, page: page.value, size: String(size.value) },
    { keyword: '', category: '', page: 1, size: '5' },
  )
}

watch(size, () => {
  if (!suppressFoodFilterReset) page.value = 1
  syncFoodQuery()
})
watch(keyword, () => {
  if (!suppressFoodFilterReset) page.value = 1
})
watch(page, () => syncFoodQuery())
watch([() => foods.value.length, size], () => {
  const maxPage = Math.max(1, Math.ceil(foods.value.length / size.value))
  if (page.value > maxPage) page.value = maxPage
})
watch(routeQuery.query, async (query) => {
  const nextKeyword = typeof query.keyword === 'string' ? query.keyword.slice(0, 30) : ''
  const raw = query.category
  const nextCategory = typeof raw === 'string' && /^[A-Z0-9_]{1,30}$/.test(raw) ? raw : ''
  const nextPage = readPositiveIntQuery(query, 'page', 1)
  const nextSize = Number(readStringQuery(query, 'size', PAGE_SIZE_VALUES, '5'))
  const filtersChanged = nextKeyword !== keyword.value || nextCategory !== categoryFilter.value
  suppressFoodFilterReset = true
  if (nextKeyword !== keyword.value) keyword.value = nextKeyword
  if (nextCategory !== categoryFilter.value) categoryFilter.value = nextCategory
  if (nextSize !== size.value) size.value = nextSize
  if (nextPage !== page.value) page.value = nextPage
  await nextTick()
  suppressFoodFilterReset = false
  if (filtersChanged) void loadFoods(nextPage)
})

async function loadLabels() {
  try {
    labels.value = await getGrowthLabels()
  } catch {
    labels.value = null
  }
}

async function loadFoods(targetPage = 1) {
  listLoading.value = true
  listError.value = ''
  try {
    const kw = keyword.value.trim()
    if (kw.length > 30) {
      listError.value = '搜索关键词不超过 30 个字符'
      foods.value = []
      return
    }
    foods.value = await listFoodLibrary({ keyword: kw || undefined, category: categoryFilter.value || undefined })
    const maxPage = Math.max(1, Math.ceil(foods.value.length / size.value))
    page.value = Math.min(Math.max(1, targetPage), maxPage)
    syncFoodQuery()
  } catch (e) {
    listError.value = describeError(e, '食物营养库加载失败，请稍后重试')
    foods.value = []
  } finally {
    listLoading.value = false
  }
}

function resetFilter() {
  keyword.value = ''
  categoryFilter.value = ''
  loadFoods()
}

// ---------- 手动新增 / 编辑 ----------
const foodDialog = ref(false)
const editingRow = ref<FoodView | null>(null)
const foodForm = reactive<FoodForm>(emptyFoodForm())
const foodSaving = ref(false)
const foodError = ref('')
const foodSnapshot = ref('')

function captureFoodSnapshot() {
  foodSnapshot.value = JSON.stringify({ ...foodForm, allergens: [...foodForm.allergens] })
}

const foodDialogDirty = computed(() => {
  if (!foodDialog.value) return false
  return JSON.stringify({ ...foodForm, allergens: [...foodForm.allergens] }) !== foodSnapshot.value
})

function assignForm(target: FoodForm, source: FoodForm) {
  Object.assign(target, source, { allergens: [...source.allergens] })
}

function openCreate() {
  editingRow.value = null
  assignForm(foodForm, emptyFoodForm())
  captureFoodSnapshot()
  foodError.value = ''
  foodDialog.value = true
}

function openEdit(row: FoodView) {
  editingRow.value = row
  assignForm(foodForm, formFromFoodView(row))
  captureFoodSnapshot()
  foodError.value = ''
  foodDialog.value = true
}

async function saveFood() {
  if (foodSaving.value) return
  const built = buildFoodPayload(foodForm)
  if (!built.payload) {
    foodError.value = built.error || '请检查填写内容'
    return
  }
  foodSaving.value = true
  foodError.value = ''
  try {
    if (editingRow.value) {
      await updateFood(editingRow.value.id, { ...built.payload, expectedLockVersion: editingRow.value.lockVersion })
      ElMessage.success('食物已更新')
    } else {
      await createFood({ ...built.payload, source: 'ADMIN' })
      ElMessage.success('食物已新增')
    }
    foodDialog.value = false
    await loadFoods()
  } catch (e) {
    foodError.value = describeError(e, '保存失败，请稍后重试')
    if (e instanceof ApiError && e.code === 'LOCK_CONFLICT') {
      loadFoods()
    }
  } finally {
    foodSaving.value = false
  }
}

// ---------- 大模型检索（只生成草稿，确认后才入库） ----------
interface DraftRow {
  key: number
  form: FoodForm
  note: string
  saving: boolean
  saved: boolean
  error: string
}

const lookupDialog = ref(false)
const lookupNamesText = ref('')
const lookupLoading = ref(false)
const lookupError = ref('')
const lookupHint = ref('')
const lookupModelName = ref('')
const lookupDurationMs = ref(0)
const drafts = ref<DraftRow[]>([])
let draftSeq = 0

function openLookup() {
  lookupNamesText.value = ''
  lookupError.value = ''
  lookupHint.value = ''
  lookupModelName.value = ''
  lookupDurationMs.value = 0
  drafts.value = []
  lookupDialog.value = true
}

function parseLookupNames(raw: string): { names?: string[]; error?: string } {
  const names = Array.from(
    new Set(
      raw
        .split(/[,，、;；\n]/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
    ),
  )
  if (!names.length) return { error: '请填写要检索的食物名称（1~5 个）' }
  if (names.length > 5) return { error: '一次最多检索 5 个食物' }
  if (names.some((n) => n.length > 30)) return { error: '单个食物名称不超过 30 个字符' }
  return { names }
}

async function runLookup() {
  if (lookupLoading.value) return
  lookupError.value = ''
  lookupHint.value = ''
  const parsed = parseLookupNames(lookupNamesText.value)
  if (!parsed.names) {
    lookupError.value = parsed.error || '请填写要检索的食物名称'
    return
  }
  lookupLoading.value = true
  drafts.value = []
  try {
    const res = await llmLookupFoods(parsed.names)
    lookupModelName.value = res.modelName
    lookupDurationMs.value = res.durationMs
    drafts.value = res.items.map((d) => ({
      key: ++draftSeq,
      form: reactive(formFromDraft(d)) as FoodForm,
      note: d.note || '',
      saving: false,
      saved: false,
      error: '',
    }))
  } catch (e) {
    if (e instanceof ApiError && e.code === 'MODEL_UNAVAILABLE') {
      lookupHint.value = e.message
    } else {
      lookupError.value = describeError(e, '大模型检索失败，请稍后重试或手动录入')
    }
  } finally {
    lookupLoading.value = false
  }
}

async function saveDraft(row: DraftRow) {
  if (row.saving || row.saved) return
  const built = buildFoodPayload(row.form)
  if (!built.payload) {
    row.error = built.error || '请检查填写内容'
    return
  }
  row.saving = true
  row.error = ''
  try {
    await createFood({ ...built.payload, source: 'LLM', modelName: lookupModelName.value })
    row.saved = true
    ElMessage.success(`${built.payload.name} 已入库`)
    await loadFoods()
  } catch (e) {
    row.error = describeError(e, '入库失败，请稍后重试')
  } finally {
    row.saving = false
  }
}

const pendingDrafts = computed(() => drafts.value.filter((d) => !d.saved))
const savingAll = ref(false)

async function saveAllDrafts() {
  if (savingAll.value) return
  savingAll.value = true
  for (const row of drafts.value) {
    if (!row.saved) {
      // eslint-disable-next-line no-await-in-loop
      await saveDraft(row)
    }
  }
  savingAll.value = false
}

// ---------- 弹窗未保存确认 ----------
async function confirmDiscardDialog(message: string): Promise<boolean> {
  try {
    await ElMessageBox.confirm(message, '放弃未保存的修改？', {
      confirmButtonText: '放弃修改',
      cancelButtonText: '继续编辑',
      type: 'warning',
      distinguishCancelAndClose: true,
    })
    return true
  } catch {
    return false
  }
}

async function requestCloseFood() {
  if (!foodDialogDirty.value || (await confirmDiscardDialog('当前食物表单有未保存的修改，关闭后修改将丢失。是否放弃修改？'))) {
    foodDialog.value = false
  }
}

function beforeFoodClose(done: () => void) {
  if (!foodDialogDirty.value) {
    done()
    return
  }
  void confirmDiscardDialog('当前食物表单有未保存的修改，关闭后修改将丢失。是否放弃修改？').then((ok) => {
    if (ok) done()
  })
}

const lookupDialogDirty = computed(
  () => lookupDialog.value && (lookupNamesText.value.trim() !== '' || pendingDrafts.value.length > 0),
)

async function requestCloseLookup() {
  if (
    !lookupDialogDirty.value ||
    (await confirmDiscardDialog('当前检索输入或尚未确认入库的草稿在关闭后将丢失，且不会写入营养库。是否放弃？'))
  ) {
    lookupDialog.value = false
  }
}

function beforeLookupClose(done: () => void) {
  if (!lookupDialogDirty.value) {
    done()
    return
  }
  void confirmDiscardDialog('当前检索输入或尚未确认入库的草稿在关闭后将丢失，且不会写入营养库。是否放弃？').then((ok) => {
    if (ok) done()
  })
}

onMounted(async () => {
  await loadLabels()
  if (categoryFilter.value && !categories.value.some(([code]) => code === categoryFilter.value)) {
    categoryFilter.value = ''
  }
  await loadFoods(page.value)
})
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="管理端 · 营养数据"
      title="食物营养库"
      description="维护每 100 克食物的能量、蛋白质、脂肪、碳水、钠、过敏原与常见份量，作为学生「外出就餐 / 自由查询 / 食堂选餐」的通用底库，不绑定食堂与班级；学生端外出就餐页直接浏览启用中的记录做组合。未收录的校外餐饮、外卖、零食饮料可调用大模型检索营养草稿，管理员核对后确认入库。"
    >
      <template #actions>
        <el-button :icon="RefreshRight" @click="loadFoods()">刷新</el-button>
        <el-button plain :icon="MagicStick" @click="openLookup">大模型检索</el-button>
        <el-button type="primary" :icon="Plus" @click="openCreate">手动新增食物</el-button>
      </template>
    </PageHeader>

    <section class="hc-card hc-card--padded filter-bar">
      <label class="filter-field">
        <span>食物名称 / 别名</span>
        <el-input
          v-model="keyword"
          placeholder="如 鸡胸肉、奶茶"
          maxlength="30"
          clearable
          style="width: 220px"
          @keyup.enter="loadFoods()"
          @clear="loadFoods()"
        />
      </label>
      <label class="filter-field">
        <span>类别</span>
        <el-select v-model="categoryFilter" clearable placeholder="全部类别" style="width: 150px" @change="loadFoods()">
          <el-option v-for="[v, l] in categories" :key="v" :label="l" :value="v" />
        </el-select>
      </label>
      <el-button type="primary" plain :icon="Search" @click="loadFoods()">查询</el-button>
      <el-button plain @click="resetFilter">重置</el-button>
      <span class="muted filter-hint">营养值为每 100 克可食部分；学生查询时按输入份量折算。</span>
    </section>

    <StatePanel v-if="listLoading" type="loading" title="正在读取食物营养库" />
    <StatePanel v-else-if="listError" type="error" title="食物营养库加载失败" :description="listError" @retry="loadFoods()" />
    <StatePanel
      v-else-if="!foods.length"
      type="empty"
      title="暂无匹配的食物"
      description="可调整关键词或类别；也可点击右上角“大模型检索”生成草稿后确认入库。"
    />

    <div v-else class="hc-card table-shell">
      <el-table :data="pagedFoods" stripe>
        <el-table-column label="食物" min-width="130">
          <template #default="{ row }">
            <strong :title="row.name">{{ row.name }}</strong>
            <div class="muted" :title="row.aliases.join('、')">{{ row.aliases.length ? `别名：${row.aliases.join('、')}` : '无别名' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="类别" min-width="70">
          <template #default="{ row }">{{ categoryLabel(row.category) }}</template>
        </el-table-column>
        <el-table-column label="每 100 克营养成分" min-width="184">
          <template #default="{ row }">
            <div class="num">能量 {{ fmtNutri(row.energyKcal100g) }} 千卡</div>
            <div class="muted num">蛋白质 {{ fmtNutri(row.proteinG100g) }}g · 脂肪 {{ fmtNutri(row.fatG100g) }}g</div>
            <div class="muted num">
              碳水 {{ fmtNutri(row.carbG100g) }}g · 钠 {{ row.sodiumMg100g === null || row.sodiumMg100g === undefined ? '—' : `${row.sodiumMg100g} mg` }}
            </div>
          </template>
        </el-table-column>
        <el-table-column label="常见份量" min-width="128">
          <template #default="{ row }">
            <div>默认：{{ row.servingLabel || '一份' }} ≈ {{ row.defaultServingG }} 克</div>
            <div class="muted">{{ row.servings.length ? servingsText(row.servings) : '未配置其他份量' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="过敏原 / 完整性" min-width="126">
          <template #default="{ row }">
            <div>{{ allergenText(row) }}</div>
            <el-tag size="small" :type="row.allergenInfoComplete ? 'success' : 'danger'" effect="plain">
              {{ row.allergenInfoComplete ? '信息完整' : '信息不完整' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="来源" min-width="80">
          <template #default="{ row }">
            <el-tag size="small" :type="row.source === 'LLM' ? 'warning' : row.source === 'ADMIN' ? 'success' : 'info'" effect="light">
              {{ row.sourceLabel || row.source }}
            </el-tag>
            <div v-if="row.modelName" class="muted">{{ row.modelName }}</div>
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="64">
          <template #default="{ row }">
            <el-tag size="small" :type="row.enabled ? 'success' : 'info'" effect="light">{{ row.enabled ? '启用' : '停用' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="最近更新" min-width="140">
          <template #default="{ row }">
            <div>{{ formatDateTime(row.updatedAt) }}</div>
            <div class="muted">版本 {{ row.lockVersion }}</div>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="72" fixed="right">
          <template #default="{ row }">
            <el-button size="small" @click="openEdit(row)">编辑</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="pagination-bar">
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="size"
          :page-sizes="PAGE_SIZES"
          :total="foods.length"
          background
          layout="total, sizes, prev, pager, next, jumper"
        />
      </div>
    </div>

    <!-- 手动新增 / 编辑弹窗 -->
    <el-dialog
      v-model="foodDialog"
      :title="editingRow ? '编辑食物营养信息' : '手动新增食物'"
      width="min(720px, 94vw)"
      :close-on-click-modal="false"
      :before-close="beforeFoodClose"
    >
      <el-form label-width="120px" label-position="left">
        <div class="form-row">
          <el-form-item label="食物名称">
            <el-input v-model="foodForm.name" maxlength="30" placeholder="如 卤肉饭" />
          </el-form-item>
          <el-form-item label="类别">
            <el-select v-model="foodForm.category" style="width: 170px">
              <el-option v-for="[v, l] in categories" :key="v" :label="l" :value="v" />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item label="别名">
          <el-input v-model="foodForm.aliasesText" maxlength="120" placeholder="用顿号或逗号分隔，最多 5 个，如 卤肉盖饭、肉燥饭（可不填）" />
        </el-form-item>
        <el-form-item label="营养成分 / 100g">
          <div class="nutri-grid">
            <label class="nutri-field"><span>能量（千卡）</span><el-input v-model="foodForm.energy" placeholder="0~900" /></label>
            <label class="nutri-field"><span>蛋白质（克）</span><el-input v-model="foodForm.protein" placeholder="0~100" /></label>
            <label class="nutri-field"><span>脂肪（克）</span><el-input v-model="foodForm.fat" placeholder="0~100" /></label>
            <label class="nutri-field"><span>碳水化合物（克）</span><el-input v-model="foodForm.carb" placeholder="0~100" /></label>
            <label class="nutri-field"><span>钠（毫克，可空）</span><el-input v-model="foodForm.sodium" placeholder="0~20000" /></label>
          </div>
        </el-form-item>
        <div class="form-row">
          <el-form-item label="默认份量">
            <el-input v-model="foodForm.defaultServingG" style="width: 120px" placeholder="如 200" />
            <span class="muted form-hint">克（1~2000 整数）</span>
          </el-form-item>
          <el-form-item label="份量说明">
            <el-input v-model="foodForm.servingLabel" style="width: 130px" maxlength="10" placeholder="如 一份、一碗" />
          </el-form-item>
        </div>
        <el-form-item label="常见份量">
          <el-input v-model="foodForm.servingsText" maxlength="120" placeholder="单位=克数，最多 4 个，如 碗=200、小碗=150（可不填）" />
        </el-form-item>
        <el-form-item label="过敏原">
          <el-select v-model="foodForm.allergens" multiple placeholder="不含常见过敏原可留空" style="width: 100%">
            <el-option v-for="[v, l] in allergenOptions" :key="v" :label="l" :value="v" />
          </el-select>
        </el-form-item>
        <div class="form-row">
          <el-form-item label="过敏原信息完整">
            <el-switch v-model="foodForm.allergenInfoComplete" />
            <span class="muted form-hint">不确定是否含其他过敏原时请关闭</span>
          </el-form-item>
          <el-form-item label="是否启用">
            <el-switch v-model="foodForm.enabled" />
            <span class="muted form-hint">停用后学生查询不会再匹配该食物</span>
          </el-form-item>
        </div>
      </el-form>
      <p v-if="editingRow" class="muted dialog-note">
        当前来源：{{ editingRow.sourceLabel || editingRow.source }}<template v-if="editingRow.modelName">（{{ editingRow.modelName }}）</template>，保存后来源记录保持不变。
      </p>
      <p v-if="foodError" class="form-error">{{ foodError }}</p>
      <template #footer>
        <el-button @click="requestCloseFood">取消</el-button>
        <el-button type="primary" :loading="foodSaving" @click="saveFood">保存</el-button>
      </template>
    </el-dialog>

    <!-- 大模型检索弹窗 -->
    <el-dialog v-model="lookupDialog" title="调用大模型检索食物营养草稿" width="min(840px, 94vw)" :close-on-click-modal="false" :before-close="beforeLookupClose">
      <p class="dialog-tip">
        输入 1~5 个校内或校外常见食物名称（每行一个，或用顿号、逗号分隔）。大模型只返回营养参考草稿，不会自动入库；请逐条核对与修改后点击“确认入库”。
        检索记录只保存最终确认的条目与模型名称，方便日后追溯数据来源。
      </p>
      <div class="lookup-input">
        <el-input
          v-model="lookupNamesText"
          type="textarea"
          :rows="2"
          maxlength="180"
          show-word-limit
          placeholder="例如：螺蛳粉、黄焖鸡米饭、煎饼果子"
        />
        <el-button type="primary" :icon="MagicStick" :loading="lookupLoading" @click="runLookup">开始检索</el-button>
      </div>
      <div v-if="lookupHint" class="lookup-alert lookup-alert--warn">{{ lookupHint }}</div>
      <p v-if="lookupError" class="form-error">{{ lookupError }}</p>

      <template v-if="drafts.length">
        <div class="draft-meta">
          <span>检索模型：<strong>{{ lookupModelName }}</strong></span>
          <span class="muted">耗时 {{ lookupDurationMs }} ms · 共 {{ drafts.length }} 条，已入库 {{ drafts.length - pendingDrafts.length }} 条</span>
        </div>
        <div class="draft-list">
          <article v-for="d in drafts" :key="d.key" class="draft-card" :class="{ 'draft-card--saved': d.saved }">
            <div class="draft-card__head">
              <div>
                <strong>{{ d.form.name }}</strong>
                <el-tag v-if="d.saved" size="small" type="success" effect="light" class="draft-tag">已入库</el-tag>
              </div>
              <el-button v-if="!d.saved" size="small" type="primary" :loading="d.saving" @click="saveDraft(d)">确认入库</el-button>
            </div>
            <div class="draft-grid">
              <label class="nutri-field"><span>名称</span><el-input v-model="d.form.name" size="small" maxlength="30" :disabled="d.saved" /></label>
              <label class="nutri-field">
                <span>类别</span>
                <el-select v-model="d.form.category" size="small" :disabled="d.saved">
                  <el-option v-for="[v, l] in categories" :key="v" :label="l" :value="v" />
                </el-select>
              </label>
              <label class="nutri-field"><span>能量（千卡/100g）</span><el-input v-model="d.form.energy" size="small" :disabled="d.saved" /></label>
              <label class="nutri-field"><span>蛋白质（g/100g）</span><el-input v-model="d.form.protein" size="small" :disabled="d.saved" /></label>
              <label class="nutri-field"><span>脂肪（g/100g）</span><el-input v-model="d.form.fat" size="small" :disabled="d.saved" /></label>
              <label class="nutri-field"><span>碳水（g/100g）</span><el-input v-model="d.form.carb" size="small" :disabled="d.saved" /></label>
              <label class="nutri-field"><span>钠（mg/100g，可空）</span><el-input v-model="d.form.sodium" size="small" :disabled="d.saved" /></label>
              <label class="nutri-field"><span>默认份量（克）</span><el-input v-model="d.form.defaultServingG" size="small" :disabled="d.saved" /></label>
              <label class="nutri-field"><span>份量说明</span><el-input v-model="d.form.servingLabel" size="small" maxlength="10" :disabled="d.saved" /></label>
            </div>
            <div class="draft-grid draft-grid--wide">
              <label class="nutri-field"><span>别名（顿号分隔，最多 5 个）</span><el-input v-model="d.form.aliasesText" size="small" :disabled="d.saved" /></label>
              <label class="nutri-field"><span>常见份量（单位=克数，最多 4 个）</span><el-input v-model="d.form.servingsText" size="small" :disabled="d.saved" /></label>
            </div>
            <div class="draft-grid draft-grid--allergen">
              <label class="nutri-field">
                <span>过敏原</span>
                <el-select v-model="d.form.allergens" multiple size="small" placeholder="不含可留空" :disabled="d.saved">
                  <el-option v-for="[v, l] in allergenOptions" :key="v" :label="l" :value="v" />
                </el-select>
              </label>
              <label class="nutri-field nutri-field--switch">
                <span>过敏原信息完整</span>
                <el-switch v-model="d.form.allergenInfoComplete" :disabled="d.saved" />
              </label>
              <label class="nutri-field nutri-field--switch">
                <span>启用</span>
                <el-switch v-model="d.form.enabled" :disabled="d.saved" />
              </label>
            </div>
            <p v-if="d.note" class="muted draft-note">模型备注：{{ d.note }}</p>
            <p v-if="d.error" class="form-error">{{ d.error }}</p>
          </article>
        </div>
      </template>
      <template #footer>
        <el-button @click="requestCloseLookup">关闭</el-button>
        <el-button v-if="pendingDrafts.length" type="primary" :loading="savingAll" @click="saveAllDrafts">
          全部确认入库（{{ pendingDrafts.length }}）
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
.filter-hint {
  font-size: var(--text-xs);
  padding-bottom: 8px;
}
.pagination-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 14px;
  padding: 0 24px 20px 0;
  max-width: 100%;
  overflow-x: auto;
}
.pagination-bar :deep(.el-pagination) {
  flex-wrap: wrap;
  row-gap: 8px;
  width: fit-content;
  margin-left: auto;
}
.form-row {
  display: flex;
  gap: var(--space-3);
  flex-wrap: wrap;
}
.form-hint {
  margin-left: 10px;
  font-size: var(--text-2xs);
}
.dialog-note,
.dialog-tip {
  font-size: var(--text-xs);
  line-height: 1.7;
}
.dialog-tip {
  margin-bottom: var(--space-3);
}
.form-error {
  margin-top: 6px;
  font-size: var(--text-sm);
  color: var(--color-danger);
}
.nutri-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  gap: 8px 10px;
  width: 100%;
}
.nutri-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--text-2xs);
  color: var(--color-text-secondary);
  line-height: 1.4;
}
.nutri-field--switch {
  justify-content: flex-start;
}
.lookup-input {
  display: flex;
  gap: var(--space-3);
  align-items: flex-start;
}
.lookup-input :deep(.el-textarea) {
  flex: 1;
}
.lookup-alert {
  margin-top: var(--space-3);
  padding: 10px 12px;
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  line-height: 1.6;
}
.lookup-alert--warn {
  border: 1px solid var(--color-warning-border);
  background: var(--color-warning-soft);
  color: var(--color-warning);
}
.draft-meta {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: var(--space-4);
  font-size: var(--text-xs);
}
.draft-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: var(--space-2);
  max-height: 52vh;
  overflow-y: auto;
  padding-right: 4px;
}
.draft-card {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.draft-card--saved {
  opacity: 0.72;
  background: var(--color-bg-subtle);
}
.draft-card__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.draft-tag {
  margin-left: 6px;
}
.draft-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px 10px;
}
.draft-grid--wide {
  grid-template-columns: 1fr 1fr;
}
.draft-grid--allergen {
  grid-template-columns: 2fr 1fr 1fr;
  align-items: end;
}
.draft-note {
  font-size: var(--text-2xs);
  line-height: 1.6;
}
@media (max-width: 720px) {
  .draft-grid,
  .draft-grid--wide,
  .draft-grid--allergen {
    grid-template-columns: 1fr 1fr;
  }
}

/* 表格单元格：内容过长时换行完整展示，不做单行省略 */
.table-shell :deep(.cell) {
  white-space: normal;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.table-shell :deep(.cell > div),
.table-shell :deep(.cell > span:not(.el-tag)),
.table-shell :deep(.cell > strong) {
  max-width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
}

.table-shell :deep(.cell > strong) {
  display: block;
}

.table-shell :deep(.el-tag) {
  max-width: 100%;
  height: auto;
}

.table-shell :deep(.el-tag .el-tag__content) {
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>
