<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Plus, RefreshRight } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import StatePanel from '@/components/StatePanel.vue'
import { ApiError } from '@/api/http'
import { getGrowthLabels, createDish, createOffer, listDishes, listOffers, updateDish, updateOffer } from '@/api/growth'
import type { DishView, GrowthLabels, MealOfferView } from '@/api/growth'
import { formatDateTime } from '@/utils/format'
import { parseYuan, splitCsv, todayIso, yuan } from '@/utils/growth'
import { readStringQuery, useRouteQuery } from '@/utils/queryState'

const route = useRoute()
const router = useRouter()
const routeQuery = useRouteQuery(route)
const TAB_VALUES = ['offers', 'dishes'] as const
const MEAL_TYPE_VALUES = ['BREAKFAST', 'LUNCH', 'DINNER'] as const
const CONFIRM_FILTER_VALUES = ['ALL', 'STALE'] as const
const DEFAULT_OFFER_DATE = todayIso()
const rawOfferDate = route.query.date
const initialOfferDate =
  typeof rawOfferDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawOfferDate) ? rawOfferDate : DEFAULT_OFFER_DATE
const labels = ref<GrowthLabels | null>(null)
const activeTab = ref<'dishes' | 'offers'>(readStringQuery(route.query, 'tab', TAB_VALUES, 'offers'))
const confirmFilter = ref<'ALL' | 'STALE'>(readStringQuery(route.query, 'confirm', CONFIRM_FILTER_VALUES, 'ALL'))

function syncCanteenQuery() {
  void routeQuery.replace(
    { tab: activeTab.value, date: offerDate.value, meal: offerMealType.value, confirm: confirmFilter.value },
    { tab: 'offers', date: DEFAULT_OFFER_DATE, meal: 'LUNCH', confirm: 'ALL' },
  )
}

const foodGroups = computed(() => Object.entries(labels.value?.foodGroups || { STAPLE: '主食', PROTEIN: '蛋白质来源', VEGETABLE: '蔬菜', MIXED: '复合菜' }))
const allergenOptions = computed(() => Object.entries(labels.value?.allergens || {}))
const crossOptions = computed(() => Object.entries(labels.value?.crossContact || { NONE: '无交叉接触', SHARED_EQUIPMENT: '共用器具', UNKNOWN: '未知' }))
const mealTypes = computed(() => Object.entries(labels.value?.mealTypes || { BREAKFAST: '早餐', LUNCH: '午餐', DINNER: '晚餐' }))

type NutriKey = 'servingSizeG' | 'energyKcal' | 'proteinG' | 'fatG' | 'carbG' | 'sodiumMg'
const NUTRI_FIELDS: { key: NutriKey; label: string; unit: string; integer?: boolean }[] = [
  { key: 'servingSizeG', label: '每份参考重量', unit: '克', integer: true },
  { key: 'energyKcal', label: '能量', unit: '千卡' },
  { key: 'proteinG', label: '蛋白质', unit: '克' },
  { key: 'fatG', label: '脂肪', unit: '克' },
  { key: 'carbG', label: '碳水化合物', unit: '克' },
  { key: 'sodiumMg', label: '钠', unit: '毫克' },
]
const NUTRI_CORE_KEYS: NutriKey[] = ['energyKcal', 'proteinG', 'fatG', 'carbG']

interface NutritionNumbers {
  servingSizeG: number | null
  energyKcal: number | null
  proteinG: number | null
  fatG: number | null
  carbG: number | null
  sodiumMg: number | null
}

function hasNutrition(row: NutritionNumbers): boolean {
  return NUTRI_FIELDS.some((f) => row[f.key] !== null && row[f.key] !== undefined)
}

function fmtNutri(value: number | null): string {
  return value === null || value === undefined ? '—' : String(value)
}

function parseNutriInput(raw: string): number | null | undefined {
  const text = raw.trim()
  if (!text) return null
  if (!/^\d+(\.\d)?$/.test(text)) return undefined
  return Number(text)
}

function allergenLabel(code: string): string {
  const key = code.trim().toUpperCase()
  if (key === 'NONE') return ''
  return allergenOptions.value.find(([v]) => v === key)?.[1] || code
}

function allergenText(raw: string | null | undefined): string {
  const list = splitCsv(raw).map(allergenLabel).filter((x) => x)
  return list.length ? list.join('、') : '未标注'
}

function crossContactLabel(code: string | null | undefined): string {
  if (!code) return '—'
  return crossOptions.value.find(([v]) => v === code)?.[1] || code
}

// ---------- 菜品 ----------
const dishesLoading = ref(true)
const dishesError = ref('')
const dishes = ref<DishView[]>([])
const dishDialog = ref(false)
const dishEditingId = ref<number | null>(null)
const dishSaving = ref(false)
const dishError = ref('')
const dishForm = reactive({
  code: '',
  name: '',
  stall: '',
  foodGroup: 'PROTEIN',
  groupMapping: [] as string[],
  ingredients: '',
  allergens: [] as string[],
  allergenInfoComplete: true,
  crossContact: 'NONE',
  servingSizeG: '',
  energyKcal: '',
  proteinG: '',
  fatG: '',
  carbG: '',
  sodiumMg: '',
  enabled: true,
})

// ---------- 供应 ----------
const offerDate = ref(initialOfferDate)
const offerMealType = ref(readStringQuery(route.query, 'meal', MEAL_TYPE_VALUES, 'LUNCH'))
const offersLoading = ref(true)
const offersError = ref('')
const offers = ref<MealOfferView[]>([])
const nowTick = ref(Date.now())
let nowTimer: ReturnType<typeof setInterval> | undefined
const OFFER_CONFIRM_TTL_MS = 24 * 60 * 60 * 1000

// 仅用现有 verifiedAt 字段 + 当前时间判断 24 小时未确认；不依赖/不请求任何新增后端字段。
function isOfferStale(row: Pick<MealOfferView, 'verifiedAt'>, now = nowTick.value): boolean {
  if (!row.verifiedAt) return true
  const verified = Date.parse(row.verifiedAt)
  if (!Number.isFinite(verified)) return true
  return now - verified > OFFER_CONFIRM_TTL_MS
}
const staleOfferCount = computed(() => offers.value.filter((row) => row.status === 'ON_SALE' && isOfferStale(row)).length)
const filteredOffers = computed(() =>
  confirmFilter.value === 'STALE' ? offers.value.filter((row) => row.status === 'ON_SALE' && isOfferStale(row)) : offers.value,
)
function clearStaleFilter() {
  confirmFilter.value = 'ALL'
}
const offerDialog = ref(false)
const offerEditingId = ref<number | null>(null)
const offerSaving = ref(false)
const offerError = ref('')
const offerForm = reactive({
  dishId: null as number | null,
  offerDate: todayIso(),
  mealType: 'LUNCH',
  stall: '',
  priceYuan: '5',
  status: 'ON_SALE',
  reverify: false,
})

async function loadLabels() {
  try {
    labels.value = await getGrowthLabels()
  } catch {
    labels.value = null
  }
}

async function loadDishes() {
  dishesLoading.value = true
  dishesError.value = ''
  try {
    dishes.value = await listDishes()
  } catch (e) {
    dishesError.value = e instanceof ApiError ? e.message : '菜品列表加载失败'
    dishes.value = []
  } finally {
    dishesLoading.value = false
  }
}

async function loadOffers() {
  offersLoading.value = true
  offersError.value = ''
  try {
    offers.value = await listOffers(offerDate.value, offerMealType.value)
  } catch (e) {
    offersError.value = e instanceof ApiError ? e.message : '供应列表加载失败'
    offers.value = []
  } finally {
    offersLoading.value = false
    syncCanteenQuery()
  }
}

watch(activeTab, syncCanteenQuery)
watch(confirmFilter, syncCanteenQuery)
watch([offerDate, offerMealType], () => {
  void loadOffers()
})
watch(routeQuery.query, (query) => {
  const nextTab = readStringQuery(query, 'tab', TAB_VALUES, 'offers')
  const rawDate = query.date
  const nextDate =
    typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : DEFAULT_OFFER_DATE
  const nextMeal = readStringQuery(query, 'meal', MEAL_TYPE_VALUES, 'LUNCH')
  const nextConfirm = readStringQuery(query, 'confirm', CONFIRM_FILTER_VALUES, 'ALL')
  if (nextTab !== activeTab.value) activeTab.value = nextTab
  if (nextConfirm !== confirmFilter.value) confirmFilter.value = nextConfirm
  if (nextDate !== offerDate.value) offerDate.value = nextDate
  if (nextMeal !== offerMealType.value) offerMealType.value = nextMeal
})

function openDishCreate() {
  dishEditingId.value = null
  dishForm.code = ''
  dishForm.name = ''
  dishForm.stall = ''
  dishForm.foodGroup = 'PROTEIN'
  dishForm.groupMapping = []
  dishForm.ingredients = ''
  dishForm.allergens = []
  dishForm.allergenInfoComplete = true
  dishForm.crossContact = 'NONE'
  dishForm.servingSizeG = ''
  dishForm.energyKcal = ''
  dishForm.proteinG = ''
  dishForm.fatG = ''
  dishForm.carbG = ''
  dishForm.sodiumMg = ''
  dishForm.enabled = true
  dishError.value = ''
  dishDialog.value = true
}

function openDishEdit(row: DishView) {
  dishEditingId.value = row.id
  dishForm.code = row.code
  dishForm.name = row.name
  dishForm.stall = row.stall
  dishForm.foodGroup = row.foodGroup
  dishForm.groupMapping = splitCsv(row.groupMapping)
  dishForm.ingredients = row.ingredients || ''
  dishForm.allergens = splitCsv(row.allergens)
  dishForm.allergenInfoComplete = row.allergenInfoComplete
  dishForm.crossContact = row.crossContact
  dishForm.servingSizeG = row.servingSizeG === null || row.servingSizeG === undefined ? '' : String(row.servingSizeG)
  dishForm.energyKcal = row.energyKcal === null || row.energyKcal === undefined ? '' : String(row.energyKcal)
  dishForm.proteinG = row.proteinG === null || row.proteinG === undefined ? '' : String(row.proteinG)
  dishForm.fatG = row.fatG === null || row.fatG === undefined ? '' : String(row.fatG)
  dishForm.carbG = row.carbG === null || row.carbG === undefined ? '' : String(row.carbG)
  dishForm.sodiumMg = row.sodiumMg === null || row.sodiumMg === undefined ? '' : String(row.sodiumMg)
  dishForm.enabled = row.enabled
  dishError.value = ''
  dishDialog.value = true
}

async function saveDish() {
  if (dishSaving.value) return
  if (!dishForm.name.trim() || !dishForm.stall.trim()) {
    dishError.value = '请填写菜品名称与窗口'
    return
  }
  if (!dishEditingId.value && !/^[A-Za-z0-9_]{2,40}$/.test(dishForm.code.trim())) {
    dishError.value = '菜品编码需为 2~40 位字母、数字或下划线'
    return
  }
  if (dishForm.foodGroup === 'MIXED' && dishForm.groupMapping.length < 2) {
    dishError.value = '复合菜需要至少两个基础食物组（主食/蛋白质来源/蔬菜）'
    return
  }
  const nutri: NutritionNumbers = {
    servingSizeG: null,
    energyKcal: null,
    proteinG: null,
    fatG: null,
    carbG: null,
    sodiumMg: null,
  }
  for (const f of NUTRI_FIELDS) {
    const parsed = parseNutriInput(dishForm[f.key])
    if (parsed === undefined) {
      dishError.value = `${f.label}需为非负数字，最多 1 位小数（${f.unit}）`
      return
    }
    if (f.integer && parsed !== null && (!Number.isInteger(parsed) || parsed > 2000)) {
      dishError.value = '每份参考重量需为 0~2000 克之间的整数'
      return
    }
    nutri[f.key] = parsed
  }
  const anyCore = NUTRI_CORE_KEYS.some((k) => nutri[k] !== null)
  const coreComplete = NUTRI_CORE_KEYS.every((k) => nutri[k] !== null)
  if (anyCore && !coreComplete) {
    dishError.value = '营养成分表需同时填写能量、蛋白质、脂肪与碳水化合物（钠、参考重量可选）；不维护请全部留空'
    return
  }
  if (!anyCore && nutri.sodiumMg !== null) {
    dishError.value = '填写钠之前需先填写能量、蛋白质、脂肪与碳水化合物'
    return
  }
  dishSaving.value = true
  dishError.value = ''
  try {
    const payload = {
      code: dishEditingId.value ? undefined : dishForm.code.trim().toUpperCase(),
      name: dishForm.name.trim(),
      stall: dishForm.stall.trim(),
      foodGroup: dishForm.foodGroup,
      groupMapping: dishForm.foodGroup === 'MIXED' ? dishForm.groupMapping : [],
      ingredients: dishForm.ingredients.trim(),
      allergens: [...dishForm.allergens],
      allergenInfoComplete: dishForm.allergenInfoComplete,
      crossContact: dishForm.crossContact,
      servingSizeG: nutri.servingSizeG,
      energyKcal: nutri.energyKcal,
      proteinG: nutri.proteinG,
      fatG: nutri.fatG,
      carbG: nutri.carbG,
      sodiumMg: nutri.sodiumMg,
      enabled: dishForm.enabled,
    }
    if (dishEditingId.value) {
      const current = dishes.value.find((d) => d.id === dishEditingId.value)
      await updateDish(dishEditingId.value, { ...payload, expectedLockVersion: current?.lockVersion })
      ElMessage.success('菜品已更新')
    } else {
      await createDish(payload)
      ElMessage.success('菜品已创建')
    }
    dishDialog.value = false
    await loadDishes()
  } catch (e) {
    if (e instanceof ApiError) {
      const fields = e.fieldErrors.map((f) => f.message).join('；')
      dishError.value = fields ? `${e.message}：${fields}` : e.message
    } else {
      dishError.value = '保存失败，请稍后重试'
    }
  } finally {
    dishSaving.value = false
  }
}

function openOfferCreate() {
  offerEditingId.value = null
  offerForm.dishId = dishes.value.length ? dishes.value[0].id : null
  offerForm.offerDate = offerDate.value
  offerForm.mealType = offerMealType.value
  offerForm.stall = dishes.value.length ? dishes.value[0].stall : ''
  offerForm.priceYuan = '5'
  offerForm.status = 'ON_SALE'
  offerForm.reverify = true
  offerError.value = ''
  offerDialog.value = true
}

function openOfferEdit(row: MealOfferView) {
  offerEditingId.value = row.id
  offerForm.dishId = row.dishId
  offerForm.offerDate = row.offerDate
  offerForm.mealType = row.mealType
  offerForm.stall = row.stall || ''
  offerForm.priceYuan = yuan(row.priceCents)
  offerForm.status = row.status
  offerForm.reverify = false
  offerError.value = ''
  offerDialog.value = true
}

async function saveOffer() {
  if (offerSaving.value) return
  const priceCents = parseYuan(offerForm.priceYuan)
  if (priceCents === null || priceCents < 0) {
    offerError.value = '请输入合法的价格（元，最多两位小数）'
    return
  }
  if (!offerEditingId.value && !offerForm.dishId) {
    offerError.value = '请选择菜品'
    return
  }
  offerSaving.value = true
  offerError.value = ''
  try {
    if (offerEditingId.value) {
      const current = offers.value.find((o) => o.id === offerEditingId.value)
      await updateOffer(offerEditingId.value, {
        priceCents,
        status: offerForm.status,
        reverify: offerForm.reverify,
        expectedLockVersion: current?.lockVersion,
      })
      ElMessage.success('供应已更新')
    } else {
      await createOffer({
        dishId: offerForm.dishId ?? undefined,
        offerDate: offerForm.offerDate,
        mealType: offerForm.mealType,
        stall: offerForm.stall.trim() || undefined,
        priceCents,
        status: offerForm.status,
        reverify: offerForm.reverify,
      })
      ElMessage.success('供应已新增')
    }
    offerDialog.value = false
    await loadOffers()
  } catch (e) {
    if (e instanceof ApiError) {
      const fields = e.fieldErrors.map((f) => f.message).join('；')
      offerError.value = fields ? `${e.message}：${fields}` : e.message
    } else {
      offerError.value = '保存失败，请稍后重试'
    }
  } finally {
    offerSaving.value = false
  }
}

function foodGroupLabel(code: string): string {
  return foodGroups.value.find(([v]) => v === code)?.[1] || code
}

function mealTypeLabel(code: string): string {
  return mealTypes.value.find(([v]) => v === code)?.[1] || code
}

onMounted(async () => {
  nowTimer = setInterval(() => {
    nowTick.value = Date.now()
  }, 60_000)
  await loadLabels()
  await Promise.all([loadDishes(), loadOffers()])
})

onBeforeUnmount(() => {
  if (nowTimer) clearInterval(nowTimer)
})
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="管理端 · 综合提升"
      title="食堂菜品与供应维护"
      description="菜品档案维护食物组、过敏原与交叉接触信息；每日供应维护价格、在售状态与信息确认时间。过期未确认（超过 24 小时）的供应会被推荐自动排除，直到重新确认在售。"
    >
      <template #actions>
        <el-button plain @click="router.push('/admin/growth/foods')">食物营养库</el-button>
        <el-button :icon="RefreshRight" @click="activeTab === 'dishes' ? loadDishes() : loadOffers()">刷新</el-button>
        <el-button v-if="activeTab === 'dishes'" type="primary" :icon="Plus" @click="openDishCreate">新建菜品</el-button>
        <el-button v-else type="primary" :icon="Plus" @click="openOfferCreate">新增供应</el-button>
      </template>
    </PageHeader>

    <section class="hc-card hc-card--padded tabs-card">
      <el-tabs v-model="activeTab">
        <el-tab-pane label="每日供应" name="offers" />
        <el-tab-pane label="菜品档案" name="dishes" />
      </el-tabs>
    </section>

    <!-- 供应 -->
    <template v-if="activeTab === 'offers'">
      <section class="hc-card hc-card--padded filter-bar">
        <label class="filter-field">
          <span>供应日期</span>
          <el-date-picker v-model="offerDate" type="date" value-format="YYYY-MM-DD" :clearable="false" style="width: 160px" />
        </label>
        <label class="filter-field">
          <span>餐次</span>
          <el-select v-model="offerMealType" style="width: 130px">
            <el-option v-for="[v, l] in mealTypes" :key="v" :label="l" :value="v" />
          </el-select>
        </label>
        <label class="filter-field">
          <span>确认状态</span>
          <el-select v-model="confirmFilter" style="width: 170px" aria-label="按信息确认状态筛选">
            <el-option label="全部供应" value="ALL" />
            <el-option :label="`超 24 小时未确认（${staleOfferCount}）`" value="STALE" />
          </el-select>
        </label>
        <span class="muted filter-hint">价格以“元”输入，保存时换算为分；金额计算全部以整数分进行。</span>
      </section>

      <div class="hc-card confirm-banner" role="note">
        超过 24 小时未重新确认的供应将自动移出学生推荐，直到编辑并开启“重新确认信息”后恢复推荐资格。
        当前有 <strong>{{ staleOfferCount }}</strong> 条在售供应待重新确认。
      </div>

      <StatePanel v-if="offersLoading" type="loading" title="正在读取供应列表" />
      <StatePanel v-else-if="offersError" type="error" title="供应列表加载失败" :description="offersError" @retry="loadOffers" />
      <StatePanel v-else-if="!offers.length" type="empty" title="该日期餐次暂无供应" description="点击“新增供应”为当天添加在售菜品。" />
      <StatePanel
        v-else-if="!filteredOffers.length"
        type="empty"
        title="当前筛选下暂无供应"
        description="没有超过 24 小时未确认的在售供应。"
      >
        <el-button plain @click="clearStaleFilter">查看全部供应</el-button>
      </StatePanel>

      <div v-else class="hc-card table-shell">
        <el-table :data="filteredOffers" stripe>
          <el-table-column label="供应" min-width="134">
            <template #default="{ row }">
              <strong>{{ row.dishName }}</strong>
              <div class="muted mono">{{ row.dishCode }} · #{{ row.id }}</div>
            </template>
          </el-table-column>
          <el-table-column label="窗口 / 食物组" min-width="140">
            <template #default="{ row }">
              <div>{{ row.stall || '—' }}</div>
              <div class="muted">{{ foodGroupLabel(row.foodGroup) }}{{ row.groupMapping ? `（${splitCsv(row.groupMapping).map(foodGroupLabel).join(' + ')}）` : '' }}</div>
            </template>
          </el-table-column>
          <el-table-column label="营养成分（每份）" min-width="190">
            <template #default="{ row }">
              <template v-if="hasNutrition(row)">
                <div class="num">能量 {{ fmtNutri(row.energyKcal) }} 千卡</div>
                <div class="muted num">蛋白质 {{ fmtNutri(row.proteinG) }}g · 脂肪 {{ fmtNutri(row.fatG) }}g</div>
                <div class="muted num">碳水 {{ fmtNutri(row.carbG) }}g · 钠 {{ fmtNutri(row.sodiumMg) }}mg</div>
                <div v-if="row.servingSizeG !== null" class="muted num">每份约 {{ row.servingSizeG }}g</div>
              </template>
              <span v-else class="muted">未维护</span>
            </template>
          </el-table-column>
          <el-table-column label="过敏原 / 完整性" min-width="190">
            <template #default="{ row }">
              <div>{{ allergenText(row.allergens) }}</div>
              <div class="allergen-state">
                <el-tag size="small" :type="row.allergenInfoComplete === false ? 'danger' : 'info'" effect="plain">
                  {{ row.allergenInfoComplete === false ? '信息不完整' : '信息完整' }}
                </el-tag>
                <span class="muted">交叉接触：{{ crossContactLabel(row.crossContact) }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="价格" min-width="78">
            <template #default="{ row }"><span class="num">{{ yuan(row.priceCents) }} 元</span></template>
          </el-table-column>
          <el-table-column label="状态" min-width="88">
            <template #default="{ row }">
              <el-tag size="small" :type="row.status === 'ON_SALE' ? 'success' : 'info'" effect="light">{{ row.status === 'ON_SALE' ? '在售' : '已售罄/停售' }}</el-tag>
              <div v-if="row.dishEnabled === false" class="muted">所属菜品已停用</div>
            </template>
          </el-table-column>
          <el-table-column label="信息确认" min-width="140">
            <template #default="{ row }">
              <div>{{ formatDateTime(row.verifiedAt) }}</div>
              <el-tag
                v-if="row.status === 'ON_SALE' && isOfferStale(row)"
                size="small"
                type="warning"
                effect="light"
                class="stale-tag"
              >
                超 24 小时未确认
              </el-tag>
              <div class="muted">版本 {{ row.lockVersion }}</div>
            </template>
          </el-table-column>
          <el-table-column label="操作" min-width="84" fixed="right">
            <template #default="{ row }">
              <el-button size="small" @click="openOfferEdit(row)">编辑</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </template>

    <!-- 菜品 -->
    <template v-else>
      <StatePanel v-if="dishesLoading" type="loading" title="正在读取菜品档案" />
      <StatePanel v-else-if="dishesError" type="error" title="菜品档案加载失败" :description="dishesError" @retry="loadDishes" />
      <div v-else class="hc-card table-shell">
        <el-table :data="dishes" stripe>
          <el-table-column label="编码" min-width="136">
            <template #default="{ row }"><span class="mono">{{ row.code }}</span></template>
          </el-table-column>
          <el-table-column label="名称 / 窗口" min-width="150">
            <template #default="{ row }">
              <strong>{{ row.name }}</strong>
              <div class="muted">{{ row.stall }}</div>
            </template>
          </el-table-column>
          <el-table-column label="食物组" min-width="144">
            <template #default="{ row }">
              <div>{{ foodGroupLabel(row.foodGroup) }}</div>
              <div v-if="row.groupMapping" class="muted">{{ splitCsv(row.groupMapping).map(foodGroupLabel).join(' + ') }}</div>
            </template>
          </el-table-column>
          <el-table-column label="营养成分（每份）" min-width="210">
            <template #default="{ row }">
              <template v-if="hasNutrition(row)">
                <div class="num">能量 {{ fmtNutri(row.energyKcal) }} 千卡</div>
                <div class="muted num">蛋白质 {{ fmtNutri(row.proteinG) }}g · 脂肪 {{ fmtNutri(row.fatG) }}g</div>
                <div class="muted num">碳水 {{ fmtNutri(row.carbG) }}g · 钠 {{ fmtNutri(row.sodiumMg) }}mg</div>
                <div v-if="row.servingSizeG !== null" class="muted num">每份约 {{ row.servingSizeG }}g</div>
              </template>
              <span v-else class="muted">未维护</span>
            </template>
          </el-table-column>
          <el-table-column label="过敏原信息" min-width="204">
            <template #default="{ row }">
              <div>配料：{{ row.ingredients || '—' }}</div>
              <div class="muted">过敏原：{{ allergenText(row.allergens) }}</div>
              <el-tag size="small" :type="row.allergenInfoComplete ? 'success' : 'danger'" effect="plain">
                {{ row.allergenInfoComplete ? '信息完整' : '信息不完整（推荐时会被排除）' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="交叉接触" min-width="112">
            <template #default="{ row }">
              {{ crossContactLabel(row.crossContact) }}
            </template>
          </el-table-column>
          <el-table-column label="启用" min-width="80">
            <template #default="{ row }">
              <el-tag size="small" :type="row.enabled ? 'success' : 'info'" effect="light">{{ row.enabled ? '启用' : '停用' }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" min-width="90" fixed="right">
            <template #default="{ row }">
              <el-button size="small" @click="openDishEdit(row)">编辑</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </template>

    <!-- 菜品弹窗 -->
    <el-dialog v-model="dishDialog" :title="dishEditingId ? '编辑菜品档案' : '新建菜品'" width="min(680px, 94vw)" :close-on-click-modal="false">
      <el-form label-width="110px" label-position="left">
        <div class="form-row">
          <el-form-item label="菜品编码">
            <el-input v-model="dishForm.code" :disabled="dishEditingId !== null" placeholder="如 D_RICE" maxlength="40" />
          </el-form-item>
          <el-form-item label="名称">
            <el-input v-model="dishForm.name" maxlength="60" />
          </el-form-item>
        </div>
        <div class="form-row">
          <el-form-item label="窗口">
            <el-input v-model="dishForm.stall" maxlength="60" placeholder="如 轻食窗口" />
          </el-form-item>
          <el-form-item label="食物组">
            <el-select v-model="dishForm.foodGroup" style="width: 180px">
              <el-option v-for="[v, l] in foodGroups" :key="v" :label="l" :value="v" />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item v-if="dishForm.foodGroup === 'MIXED'" label="包含的基础组">
          <el-checkbox-group v-model="dishForm.groupMapping">
            <el-checkbox value="STAPLE">主食</el-checkbox>
            <el-checkbox value="PROTEIN">蛋白质来源</el-checkbox>
            <el-checkbox value="VEGETABLE">蔬菜</el-checkbox>
          </el-checkbox-group>
        </el-form-item>
        <el-form-item label="配料说明">
          <el-input v-model="dishForm.ingredients" type="textarea" :rows="2" maxlength="200" placeholder="如 豆腐（大豆）" />
        </el-form-item>
        <el-form-item label="过敏原">
          <el-checkbox-group v-model="dishForm.allergens">
            <el-checkbox v-for="[v, l] in allergenOptions" :key="v" :value="v">{{ l }}</el-checkbox>
          </el-checkbox-group>
        </el-form-item>
        <el-form-item label="过敏原信息完整">
          <el-switch v-model="dishForm.allergenInfoComplete" />
          <span class="muted form-hint">信息不完整时，学生声明任何过敏原后该菜会被排除</span>
        </el-form-item>
        <el-form-item label="交叉接触">
          <el-select v-model="dishForm.crossContact" style="width: 220px">
            <el-option v-for="[v, l] in crossOptions" :key="v" :label="l" :value="v" />
          </el-select>
        </el-form-item>
        <el-divider content-position="left">营养成分表（每份，选填）</el-divider>
        <div class="form-row">
          <el-form-item label="每份重量(g)">
            <el-input v-model="dishForm.servingSizeG" style="width: 110px" placeholder="如 200" />
          </el-form-item>
          <el-form-item label="能量(kcal)">
            <el-input v-model="dishForm.energyKcal" style="width: 110px" placeholder="如 232" />
          </el-form-item>
          <el-form-item label="蛋白质(g)">
            <el-input v-model="dishForm.proteinG" style="width: 110px" placeholder="如 5.2" />
          </el-form-item>
        </div>
        <div class="form-row">
          <el-form-item label="脂肪(g)">
            <el-input v-model="dishForm.fatG" style="width: 110px" placeholder="如 0.6" />
          </el-form-item>
          <el-form-item label="碳水(g)">
            <el-input v-model="dishForm.carbG" style="width: 110px" placeholder="如 51.8" />
          </el-form-item>
          <el-form-item label="钠(mg)">
            <el-input v-model="dishForm.sodiumMg" style="width: 110px" placeholder="如 2" />
          </el-form-item>
        </div>
        <p class="muted dialog-note">
          按食堂常规一份填写，数值最多 1 位小数；能量、蛋白质、脂肪、碳水需同时填写，钠与每份重量可选；不维护请全部留空（页面显示“未维护”，不参与任何推算）。
        </p>
        <el-form-item label="启用">
          <el-switch v-model="dishForm.enabled" />
        </el-form-item>
      </el-form>
      <p v-if="dishError" class="form-error">{{ dishError }}</p>
      <template #footer>
        <el-button @click="dishDialog = false">取消</el-button>
        <el-button type="primary" :loading="dishSaving" @click="saveDish">保存</el-button>
      </template>
    </el-dialog>

    <!-- 供应弹窗 -->
    <el-dialog v-model="offerDialog" :title="offerEditingId ? '编辑供应' : '新增供应'" width="min(520px, 94vw)" :close-on-click-modal="false">
      <el-form label-width="110px" label-position="left">
        <template v-if="!offerEditingId">
          <el-form-item label="菜品">
            <el-select v-model="offerForm.dishId" fit-input-width filterable style="width: 100%">
              <el-option class="offer-form__option" v-for="d in dishes" :key="d.id" :label="`${d.name}（${d.code} · ${foodGroupLabel(d.foodGroup)}）`" :value="d.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="供应日期">
            <el-date-picker v-model="offerForm.offerDate" type="date" value-format="YYYY-MM-DD" style="width: 160px" />
          </el-form-item>
          <el-form-item label="餐次">
            <el-select v-model="offerForm.mealType" style="width: 140px">
              <el-option v-for="[v, l] in mealTypes" :key="v" :label="l" :value="v" />
            </el-select>
          </el-form-item>
          <el-form-item label="窗口">
            <el-input v-model="offerForm.stall" maxlength="60" placeholder="不填默认沿用菜品窗口" />
          </el-form-item>
        </template>
        <el-form-item label="价格（元）">
          <el-input v-model="offerForm.priceYuan" style="width: 140px" />
          <span class="muted form-hint">保存为整数分，如 2 元 = 200 分</span>
        </el-form-item>
        <el-form-item label="供应状态">
          <el-radio-group v-model="offerForm.status">
            <el-radio-button value="ON_SALE">在售</el-radio-button>
            <el-radio-button value="SOLD_OUT">售罄/停售</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="重新确认信息">
          <el-switch v-model="offerForm.reverify" />
          <span class="muted form-hint">开启后把确认时间刷新为当前时间（恢复推荐资格）</span>
        </el-form-item>
      </el-form>
      <p class="muted dialog-note">供应信息（价格、在售状态、过敏原）超过 24 小时未重新确认会被推荐自动排除。</p>
      <p v-if="offerError" class="form-error">{{ offerError }}</p>
      <template #footer>
        <el-button @click="offerDialog = false">取消</el-button>
        <el-button type="primary" :loading="offerSaving" @click="saveOffer">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.offer-form__option {
  height: auto;
  padding-block: var(--space-2);
  line-height: 1.5;
  white-space: normal;
  overflow-wrap: anywhere;
}

.tabs-card {
  padding-top: 4px;
  padding-bottom: 0;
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
.filter-hint {
  font-size: var(--text-xs);
  padding-bottom: 8px;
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
.dialog-note {
  font-size: var(--text-xs);
  line-height: 1.6;
}
.form-error {
  margin-top: 6px;
  font-size: var(--text-sm);
  color: var(--color-danger);
}

/* 表格单元格：内容过长时换行完整展示，不做单行省略 */
.allergen-state {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  margin-top: 4px;
}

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
/* A-03 供应信息确认时效提示 */
.confirm-banner {
  padding: 10px 16px;
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-text-secondary);
  border-color: var(--color-warning-border, #f3d19e);
  background: var(--color-warning-soft, #fff7e6);
}

.confirm-banner strong {
  color: var(--color-warning, #b45309);
}

.stale-tag {
  margin: 4px 0;
}
</style>