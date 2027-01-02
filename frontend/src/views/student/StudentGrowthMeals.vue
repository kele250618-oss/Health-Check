<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowLeft, ArrowRight, Bowl, Delete, Plus, Refresh, Search } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import StatePanel from '@/components/StatePanel.vue'
import { useRouteQuery, readStringQuery } from '@/utils/queryState'
import { ApiError } from '@/api/http'
import {
  estimateNutrition,
  getGrowthLabels,
  getModelRoute,
  listNutritionFoods,
  recommendMeals,
  selectMeal,
  swapMeal,
} from '@/api/growth'
import type {
  FoodView,
  GrowthLabels,
  MealComboView,
  MealItemView,
  MealRecommendationResponse,
  MealSwapResponse,
  ModelRouteState,
  NutritionEstimateRequest,
  NutritionEstimateResponse,
  NutritionItemView,
} from '@/api/growth'
import { parseYuan, todayIso, yuan } from '@/utils/growth'
import { formatDateTime } from '@/utils/format'

const router = useRouter()
const loading = ref(false)
const error = ref('')
const errorCode = ref('')
const labels = ref<GrowthLabels | null>(null)
const form = reactive({
  date: todayIso(),
  mealType: 'LUNCH',
  budgetYuan: '10',
  allergens: [] as string[],
  maxResults: 5,
})
const result = ref<MealRecommendationResponse | null>(null)
const selectingKey = ref('')

const mealTypes = computed(() => Object.entries(labels.value?.mealTypes || { LUNCH: '午餐', DINNER: '晚餐', BREAKFAST: '早餐' }).map(([value, label]) => ({ value, label })))
const allergenOptions = computed(() => Object.entries(labels.value?.allergens || {}).map(([value, label]) => ({ value, label })))

// ---------- 换菜 ----------
const swapDialog = ref(false)
const swapCombo = ref<MealComboView | null>(null)
const swapReplacedOfferId = ref<number | null>(null)
const swapSubmitting = ref(false)
const swapError = ref('')
const swapResult = ref<MealSwapResponse | null>(null)
const swapSuccessCombo = ref<MealComboView | null>(null)

async function loadLabels() {
  try {
    labels.value = await getGrowthLabels()
  } catch {
    labels.value = null
  }
}

async function runRecommend() {
  const budgetCents = parseYuan(form.budgetYuan)
  if (budgetCents === null || budgetCents < 100 || budgetCents > 100000) {
    error.value = '请输入 1–1000 元之间的预算'
    return
  }
  loading.value = true
  error.value = ''
  errorCode.value = ''
  result.value = null
  nutritionByKey.value = {}
  nutritionErrorByKey.value = {}
  try {
    result.value = await recommendMeals({
      date: form.date,
      mealType: form.mealType,
      budgetCents,
      allergens: form.allergens,
      maxResults: form.maxResults,
      avoidDishCodes: [],
    })
  } catch (e) {
    if (e instanceof ApiError) {
      error.value = e.message
      errorCode.value = e.code
    } else {
      error.value = '推荐失败，请稍后重试'
    }
  } finally {
    loading.value = false
  }
}

async function recordSelection(combo: MealComboView, key: string) {
  if (!result.value || selectingKey.value) return
  selectingKey.value = key
  try {
    await selectMeal({
      date: result.value.date,
      mealType: result.value.mealType,
      offerIds: combo.items.map((i) => i.offerId),
    })
    ElMessage.success('已记录这餐选择（仅用于减少近期重复推荐）')
  } catch (e) {
    ElMessage.error(e instanceof ApiError ? e.message : '记录失败，请稍后重试')
  } finally {
    selectingKey.value = ''
  }
}

function openSwap(combo: MealComboView) {
  swapCombo.value = combo
  swapReplacedOfferId.value = combo.items.length ? combo.items[combo.items.length - 1].offerId : null
  swapResult.value = null
  swapSuccessCombo.value = null
  swapError.value = ''
  swapDialog.value = true
}

async function submitSwap() {
  if (!result.value || !swapCombo.value || swapReplacedOfferId.value === null || swapSubmitting.value) return
  const locked = swapCombo.value.items.filter((i) => i.offerId !== swapReplacedOfferId.value).map((i) => i.offerId)
  if (locked.length < 2) {
    swapError.value = '至少需要锁定两道菜才能只替换其中一道'
    return
  }
  swapSubmitting.value = true
  swapError.value = ''
  swapResult.value = null
  swapSuccessCombo.value = null
  try {
    const res = await swapMeal({
      date: result.value.date,
      mealType: result.value.mealType,
      budgetCents: result.value.budgetCents,
      allergens: form.allergens,
      avoidDishCodes: [],
      lockedOfferIds: locked,
      replaceOfferId: swapReplacedOfferId.value,
    })
    swapResult.value = res
    if (res.feasible && res.combo) swapSuccessCombo.value = res.combo
  } catch (e) {
    swapError.value = e instanceof ApiError ? e.message : '换菜失败，请稍后重试'
  } finally {
    swapSubmitting.value = false
  }
}

async function recordSwapCombo() {
  if (!result.value || !swapSuccessCombo.value) return
  await recordSelection(swapSuccessCombo.value, 'swap')
  swapDialog.value = false
}

function itemCaveat(item: MealItemView): string {
  if (!item.allergenInfoComplete) return '过敏原信息不完整'
  return item.caveat
}

function itemNutritionText(item: MealItemView): string {
  const n = item.nutrition
  if (!n) return ''
  const parts: string[] = []
  if (n.energyKcal !== null && n.energyKcal !== undefined) parts.push(`能量 ${n.energyKcal} 千卡`)
  if (n.proteinG !== null && n.proteinG !== undefined) parts.push(`蛋白质 ${n.proteinG}g`)
  if (n.fatG !== null && n.fatG !== undefined) parts.push(`脂肪 ${n.fatG}g`)
  if (n.carbG !== null && n.carbG !== undefined) parts.push(`碳水 ${n.carbG}g`)
  if (n.sodiumMg !== null && n.sodiumMg !== undefined) parts.push(`钠 ${n.sodiumMg}mg`)
  if (!parts.length) return ''
  const serving = n.servingSizeG !== null && n.servingSizeG !== undefined ? `（每份约 ${n.servingSizeG}g）` : '（每份）'
  return `营养成分表${serving}：${parts.join(' · ')}`
}

// ---------- 食物营养查询（校内外通用） ----------
const nutritionByKey = ref<Record<string, NutritionEstimateResponse>>({})
const nutritionErrorByKey = ref<Record<string, string>>({})
const nutritionLoadingKey = ref('')
const foodText = ref('')
const foodTextTouched = ref(false)

async function runNutrition(key: string, payload: NutritionEstimateRequest) {
  if (nutritionLoadingKey.value) return
  nutritionLoadingKey.value = key
  const nextErrors = { ...nutritionErrorByKey.value }
  delete nextErrors[key]
  nutritionErrorByKey.value = nextErrors
  try {
    const res = await estimateNutrition(payload)
    nutritionByKey.value = { ...nutritionByKey.value, [key]: res }
  } catch (e) {
    nutritionErrorByKey.value = { ...nutritionErrorByKey.value, [key]: e instanceof ApiError ? e.message : '营养查询失败，请稍后重试' }
  } finally {
    nutritionLoadingKey.value = ''
  }
}

function estimateCombo(combo: MealComboView) {
  return runNutrition(`c-${combo.rank}`, { offerIds: combo.items.map((i) => i.offerId) })
}

async function estimateFoodText() {
  foodTextTouched.value = true
  const text = foodText.value.trim()
  if (!text) return
  await runNutrition('text', { foodText: text })
}

function fmtNum(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : String(value)
}

function fmtGram(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${value.toFixed(1)} g`
}

function fmtKcal(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${value} 千卡`
}

function fmtSodium(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${value} mg`
}

function sourceTagType(source: string): 'success' | 'info' | 'warning' {
  if (source === 'MODEL') return 'success'
  if (source === 'DISH' || source === 'LIBRARY') return 'info'
  return 'warning'
}

function nutritionSourceLabel(n: NutritionEstimateResponse): string {
  if (n.source === 'MODEL' && n.modelName) return `含模型估算：${n.modelName} · ${n.durationMs} ms`
  if (n.fallbackReason) return `菜品档案与食物营养库 · 未调用模型（${n.fallbackReason}）`
  return '菜品档案与食物营养库'
}

function itemAllergenText(it: NutritionItemView): string {
  if (it.source === 'MODEL') return '过敏原：模型不判断'
  if (!it.allergenLabels || !it.allergenLabels.length) {
    return `过敏原：未标注${it.allergenInfoComplete ? '' : '且信息不完整'}`
  }
  return `过敏原：${it.allergenLabels.join('、')}${it.allergenInfoComplete ? '' : '（信息不完整）'}`
}

// ---------- 场景切换：外出就餐 / 自由查询 / 食堂选餐 ----------
const MEAL_MODES = ['outside', 'lookup', 'canteen'] as const
type MealMode = (typeof MEAL_MODES)[number]
const route = useRoute()
const routeQuery = useRouteQuery(route)
const activeMode = ref<MealMode>(readStringQuery(route.query, 'mode', MEAL_MODES, 'outside'))

// ---------- 外出就餐：用后台食物营养库自由组合这一餐（不保存） ----------
interface OutsidePick {
  key: string
  food: FoodView
  servingIndex: number // -1 表示自定义克数
  customGrams: number
}
const outsideFoods = ref<FoodView[]>([])
const outsideFoodsLoaded = ref(false)
const outsideFoodsLoading = ref(false)
const outsideFoodsError = ref('')
const outsideErrorCode = ref('')
const outsideKeyword = ref('')
const outsideCategory = ref('')
const outsideAvoidAllergens = ref<string[]>([])
const outsidePicks = ref<OutsidePick[]>([])
let outsideSeq = 0

// 与「账号与角色」页一致的分页范式：食物卡片客户端分页，避免整页长滚动；食材列表每页固定展示 5 条食材卡片
const OUTSIDE_PAGE_SIZES = [5, 10, 20]
const outsidePage = ref(1)
const outsideSize = ref(5)
const pagedOutsideFoods = computed(() =>
  outsideFoods.value.slice((outsidePage.value - 1) * outsideSize.value, outsidePage.value * outsideSize.value),
)
watch(outsideSize, () => {
  outsidePage.value = 1
})

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

async function loadOutsideFoods() {
  if (outsideFoodsLoading.value) return
  outsideFoodsLoading.value = true
  outsideFoodsError.value = ''
  outsideErrorCode.value = ''
  try {
    outsideFoods.value = await listNutritionFoods({
      keyword: outsideKeyword.value.trim() || undefined,
      category: outsideCategory.value || undefined,
    })
    outsidePage.value = 1
    outsideFoodsLoaded.value = true
  } catch (e) {
    if (e instanceof ApiError) {
      outsideFoodsError.value = e.message
      outsideErrorCode.value = e.code
    } else {
      outsideFoodsError.value = '食物营养库加载失败，请稍后重试'
    }
  } finally {
    outsideFoodsLoading.value = false
  }
}

function selectOutsideCategory(code: string) {
  if (outsideCategory.value === code) return
  outsideCategory.value = code
  loadOutsideFoods()
}

function addOutsidePick(food: FoodView) {
  if (outsidePicks.value.length >= 8) {
    ElMessage.warning('这一餐最多添加 8 项食物')
    return
  }
  const first = food.servings && food.servings.length ? 0 : -1
  outsidePicks.value.push({
    key: `${food.id}-${outsideSeq++}`,
    food,
    servingIndex: first,
    customGrams: food.defaultServingG,
  })
}

function removeOutsidePick(key: string) {
  outsidePicks.value = outsidePicks.value.filter((p) => p.key !== key)
}

function clearOutsidePicks() {
  outsidePicks.value = []
}

function clearOutsideAvoidAllergens() {
  outsideAvoidAllergens.value = []
}

function onServingChange(pick: OutsidePick, value: number) {
  pick.servingIndex = value
  if (value === -1 && (!pick.customGrams || pick.customGrams <= 0)) {
    pick.customGrams = pick.food.defaultServingG
  }
}

function outsideServingText(food: FoodView): string {
  const parts = (food.servings || []).map((s) => `${s.label} ${s.grams} 克`)
  const base = `默认 ${food.defaultServingG} 克${food.servingLabel ? `（${food.servingLabel}）` : ''}`
  return parts.length ? `${base}；常见份量：${parts.join('、')}` : base
}

const outsideRows = computed(() => {
  return outsidePicks.value.map((pick) => {
    const f = pick.food
    const serving = pick.servingIndex >= 0 ? f.servings[pick.servingIndex] : undefined
    const rawGrams = serving ? serving.grams : pick.customGrams
    const grams = rawGrams && rawGrams > 0 ? rawGrams : f.defaultServingG
    const factor = grams / 100
    return {
      key: pick.key,
      pick,
      name: f.name,
      grams,
      energyKcal: round1(f.energyKcal100g * factor),
      proteinG: round1(f.proteinG100g * factor),
      fatG: round1(f.fatG100g * factor),
      carbG: round1(f.carbG100g * factor),
      sodiumMg: f.sodiumMg100g === null || f.sodiumMg100g === undefined ? null : round1(f.sodiumMg100g * factor),
      allergens: f.allergens || [],
      allergenLabels: f.allergenLabels || [],
      allergenInfoComplete: f.allergenInfoComplete,
    }
  })
})

const outsideTotals = computed(() => {
  let energy = 0
  let protein = 0
  let fat = 0
  let carb = 0
  let sodium = 0
  let anySodium = false
  for (const r of outsideRows.value) {
    energy += r.energyKcal
    protein += r.proteinG
    fat += r.fatG
    carb += r.carbG
    if (r.sodiumMg !== null) {
      sodium += r.sodiumMg
      anySodium = true
    }
  }
  return {
    energy: round1(energy),
    protein: round1(protein),
    fat: round1(fat),
    carb: round1(carb),
    sodium: anySodium ? round1(sodium) : null,
  }
})

const outsideAllergenSummary = computed(() => {
  const hit: { label: string; foods: string[] }[] = []
  for (const code of outsideAvoidAllergens.value) {
    const label = labels.value?.allergens?.[code] || code
    const foods = Array.from(new Set(outsideRows.value.filter((r) => r.allergens.includes(code)).map((r) => r.name)))
    if (foods.length) hit.push({ label, foods })
  }
  const incomplete = Array.from(
    new Set(outsideRows.value.filter((r) => !r.allergenInfoComplete).map((r) => r.name)),
  )
  return { hit, incomplete }
})

function verifyOutsideInLookup() {
  if (!outsideRows.value.length) return
  const text = outsideRows.value.map((r) => `${r.name} ${r.grams} 克`).join('、')
  if (text.length > 120) {
    ElMessage.warning('这一餐食物较多，合并后的文字超过 120 个字符，请减少几项后再用自由查询核对')
    return
  }
  foodText.value = text
  foodTextTouched.value = true
  activeMode.value = 'lookup'
  estimateFoodText()
}

watch(activeMode, (mode) => {
  void routeQuery.replace({ mode }, { mode: 'outside' })
  if (mode === 'outside' && !outsideFoodsLoaded.value && !outsideFoodsLoading.value) {
    loadOutsideFoods()
  }
})

watch(routeQuery.query, (query) => {
  const next = readStringQuery(query, 'mode', MEAL_MODES, 'outside')
  if (next !== activeMode.value) activeMode.value = next
})

// ---------- AI 模型路由（V2.1：仅管理员可切换，学生/教师只读展示） ----------
const modelRoute = ref<ModelRouteState | null>(null)

async function loadModelRoute() {
  try {
    modelRoute.value = await getModelRoute()
  } catch {
    modelRoute.value = null
  }
}

onMounted(async () => {
  await Promise.all([loadLabels(), loadModelRoute(), loadOutsideFoods()])
  await runRecommend()
})
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="学生端 · 营养参考"
      title="饮食营养参考"
      description="外出就餐、外卖或自选时点选食物组合这一餐，或直接输入食物查询营养与过敏原；在校食堂可按预算搭配在售菜品。数据仅作一般参考，不构成营养、医疗、减重或补剂建议。"
    >
      <template #actions>
        <el-button plain :icon="ArrowLeft" @click="router.push('/student/growth')">返回工作台</el-button>
      </template>
    </PageHeader>

    <!-- 职责区分说明：实际餐食查询 vs 每日目标区间与搭配参考 -->
    <section class="scope-note hc-card" aria-label="页面职责区分说明">
      <div class="scope-note__body">
        <el-icon class="scope-note__icon"><Bowl /></el-icon>
        <div class="scope-note__text">
          <strong>本页职责：外出就餐、自由查询与食堂选餐的实际餐食</strong>
          <p>
            负责具体某餐吃了什么、食物营养查询、过敏原提醒与校内食堂选餐组合；每日能量与宏量营养素目标区间及三餐搭配参考，请前往「营养目标区间与搭配参考」。
          </p>
        </div>
      </div>
      <el-button
        class="scope-note__action"
        plain
        size="small"
        :icon="ArrowRight"
        @click="router.push('/student/ext/nutrition')"
      >
        去「营养目标区间与搭配参考」
      </el-button>
    </section>

    <!-- 场景切换 -->
    <section class="hc-card hc-card--padded mode-tabs">
      <el-tabs v-model="activeMode">
        <el-tab-pane label="外出就餐" name="outside" />
        <el-tab-pane label="自由查询" name="lookup" />
        <el-tab-pane label="食堂选餐（可选）" name="canteen" />
      </el-tabs>
      <p class="muted mode-tabs__desc">
        外出就餐：点选食物并调整份量组合这一餐（不保存）；自由查询：直接输入吃了什么与份量；食堂选餐：仅在校内食堂吃饭时需要。
      </p>
    </section>

    <!-- 外出就餐：校内外食物组合 -->
    <template v-if="activeMode === 'outside'">
      <section class="block">
        <div class="section-head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>外出就餐</div>
            <h2>不在食堂吃：点选食物，组合这一餐</h2>
          </div>
          <div class="section-head__side">
            <PageHelpTip
              label="外出就餐说明"
              content="从后台「食物营养库」搜索食物，加入这一餐后按份量实时折算能量、蛋白质、脂肪、碳水与钠，并给出过敏原提醒。"
            />
          </div>
        </div>

        <div class="hc-card hc-card--padded outside-toolbar">
          <div class="outside-search">
            <el-input
              v-model="outsideKeyword"
              clearable
              maxlength="30"
              placeholder="搜索食物名称或别名，如：螺蛳粉、珍珠奶茶、汉堡、苹果"
              @keyup.enter="loadOutsideFoods"
              @clear="loadOutsideFoods"
            />
            <el-button type="primary" :icon="Search" :loading="outsideFoodsLoading" @click="loadOutsideFoods">搜索</el-button>
          </div>
          <div class="outside-avoid">
            <span class="outside-avoid__label" title="仅本次高亮提醒，不保存、不强制过滤">过敏原</span>
            <el-checkbox-group v-model="outsideAvoidAllergens" class="outside-avoid__group">
              <el-checkbox v-for="a in allergenOptions" :key="a.value" :value="a.value">{{ a.label }}</el-checkbox>
            </el-checkbox-group>
            <el-button
              class="outside-avoid__clear"
              size="small"
              text
              :disabled="!outsideAvoidAllergens.length"
              @click="clearOutsideAvoidAllergens"
            >
              清除已选
            </el-button>
          </div>
        </div>
        <div class="outside-cats">
          <button type="button" class="cat-chip" :class="{ 'cat-chip--active': outsideCategory === '' }" @click="selectOutsideCategory('')">
            全部
          </button>
          <button
            v-for="(label, code) in labels?.foodCategories || { STAPLE: '主食', MIXED: '复合餐食', DRINK: '饮品' }"
            :key="code"
            type="button"
            class="cat-chip"
            :class="{ 'cat-chip--active': outsideCategory === String(code) }"
            @click="selectOutsideCategory(String(code))"
          >
            {{ label }}
          </button>
        </div>

        <StatePanel
          v-if="outsideFoodsLoading"
          type="loading"
          title="正在读取食物营养库"
          description="正在加载启用中的校内外常见食物。"
        />
        <StatePanel
          v-else-if="outsideFoodsError"
          type="error"
          title="暂时无法读取食物营养库"
          :description="outsideFoodsError"
          :retry-text="outsideErrorCode === 'CONSENT_REQUIRED' ? '去授权设置' : '重新加载'"
          @retry="outsideErrorCode === 'CONSENT_REQUIRED' ? router.push('/student/growth/consents') : loadOutsideFoods()"
        />
        <StatePanel
          v-else-if="!outsideFoods.length"
          type="empty"
          title="没有找到相关食物"
          description="换个关键词或类别试试；食物营养库未收录的食物，可由管理员在管理端「食物营养库」中手动录入或大模型检索后入库。"
        />
        <div v-else class="outside-grid">
          <div class="outside-list">
            <article v-for="f in pagedOutsideFoods" :key="f.id" class="outside-food hc-card">
              <div class="outside-food__head">
                <div class="outside-food__title">
                  <strong>{{ f.name }}</strong>
                  <el-tag size="small" effect="plain" type="info">{{ f.categoryLabel }}</el-tag>
                </div>
                <el-button size="small" type="primary" plain :icon="Plus" @click="addOutsidePick(f)">加入这一餐</el-button>
              </div>
              <p v-if="f.aliases && f.aliases.length" class="muted outside-food__alias">别名：{{ f.aliases.join('、') }}</p>
              <p class="outside-food__meta">
                <span class="outside-food__energy">每 100 克：{{ f.energyKcal100g }} 千卡</span>
                <span class="outside-food__macro">蛋白质 {{ f.proteinG100g }}g · 脂肪 {{ f.fatG100g }}g · 碳水 {{ f.carbG100g }}g · 钠 {{ fmtNum(f.sodiumMg100g) }}mg</span>
              </p>
              <p class="outside-food__meta">{{ outsideServingText(f) }}</p>
              <p class="outside-food__tags">
                <el-tag size="small" :type="f.allergenInfoComplete ? 'info' : 'warning'" effect="plain">
                  过敏原：{{ f.allergenLabels && f.allergenLabels.length ? f.allergenLabels.join('、') : '未标注' }}{{ f.allergenInfoComplete ? '' : '（信息不完整）' }}
                </el-tag>
              </p>
            </article>
          </div>

          <aside class="outside-tray hc-card">
            <div class="outside-tray__inner">
              <div class="outside-tray__head">
                <div>
                  <h3>这一餐（校外 / 自选）</h3>
                </div>
                <div class="section-head__side">
                  <PageHelpTip
                    label="餐盘说明"
                    content="加入食物后调整份量即可看到合计营养与过敏原提醒；组合不保存，离开页面即清空。"
                  />
                  <el-button v-if="outsidePicks.length" size="small" text :icon="Delete" @click="clearOutsidePicks">清空</el-button>
                </div>
              </div>
              <div class="outside-tray__body" tabindex="0" aria-label="已选食物列表">
                <StatePanel
                  v-if="!outsideRows.length"
                  type="empty"
                  title="还没有添加食物"
                  description="从右侧点「加入这一餐」，例如：螺蛳粉一碗 + 珍珠奶茶一杯 + 卤蛋一个。"
                />
                <template v-else>
                  <div v-for="row in outsideRows" :key="row.key" class="tray-item">
                    <div class="tray-item__head">
                      <strong>{{ row.name }}</strong>
                      <el-button size="small" text :icon="Delete" @click="removeOutsidePick(row.key)">移除</el-button>
                    </div>
                    <div class="tray-item__control">
                      <el-select
                        :model-value="row.pick.servingIndex"
                        size="small"
                        style="width: 150px"
                        @change="onServingChange(row.pick, $event)"
                      >
                        <el-option
                          v-for="(s, idx) in row.pick.food.servings"
                          :key="idx"
                          :label="`${s.label}（${s.grams} 克）`"
                          :value="idx"
                        />
                        <el-option label="自定义克数" :value="-1" />
                      </el-select>
                      <el-input-number
                        v-if="row.pick.servingIndex === -1"
                        v-model="row.pick.customGrams"
                        size="small"
                        :min="1"
                        :max="2000"
                        :step="50"
                      />
                      <span class="tray-item__grams num">{{ row.grams }} 克</span>
                    </div>
                    <p class="tray-item__nutrition">
                      能量 {{ fmtNum(row.energyKcal) }} 千卡 · 蛋白质 {{ fmtGram(row.proteinG) }} · 脂肪 {{ fmtGram(row.fatG) }} · 碳水 {{ fmtGram(row.carbG) }} · 钠 {{ fmtSodium(row.sodiumMg) }}
                    </p>
                    <p class="tray-item__allergen">
                      <el-tag size="small" :type="row.allergenInfoComplete ? 'info' : 'warning'" effect="plain">
                        过敏原：{{ row.allergenLabels.length ? row.allergenLabels.join('、') : '未标注' }}{{ row.allergenInfoComplete ? '' : '（信息不完整）' }}
                      </el-tag>
                    </p>
                  </div>
                </template>
              </div>
              <div v-if="outsideRows.length" class="outside-tray__footer">
                <div class="nutrition-result__totals outside-totals">
                  <div class="outside-totals__title">本餐合计：</div>
                  <div class="outside-totals__items">
                    <span>能量 <strong>{{ fmtKcal(outsideTotals.energy) }}</strong></span>
                    <span>蛋白质 <strong>{{ fmtGram(outsideTotals.protein) }}</strong></span>
                    <span>脂肪 <strong>{{ fmtGram(outsideTotals.fat) }}</strong></span>
                    <span>碳水 <strong>{{ fmtGram(outsideTotals.carb) }}</strong></span>
                    <span>钠 <strong>{{ fmtSodium(outsideTotals.sodium) }}</strong></span>
                  </div>
                </div>
                <div v-if="outsideAllergenSummary.hit.length" class="outside-warn outside-warn--danger">
                  含你标记忌口的过敏原：<strong>{{ outsideAllergenSummary.hit.map((h) => `${h.label}（${h.foods.join('、')}）`).join('；') }}</strong>。请勿食用，或向商家确认配料后再决定。
                </div>
                <p v-if="outsideAllergenSummary.incomplete.length" class="outside-warn outside-warn--warning">
                  以下食物过敏原未标注或信息不完整：{{ outsideAllergenSummary.incomplete.join('、') }}。这不代表不含过敏原，请以商家或包装配料表为准。
                </p>
                <div class="outside-tray__actions">
                  <PageHelpTip
                    label="数值说明"
                    content="数值按后台食物营养库「每 100 克」折算，实际用油、用盐与商家份量会造成差异；组合仅保存在当前页面。"
                  />
                  <el-button size="small" plain @click="verifyOutsideInLookup">用自由查询核对这一餐</el-button>
                </div>
              </div>
            </div>
          </aside>

          <div class="pagination-bar">
            <el-pagination
              v-model:current-page="outsidePage"
              v-model:page-size="outsideSize"
              :page-sizes="OUTSIDE_PAGE_SIZES"
              :total="outsideFoods.length"
              background
              size="small"
              layout="total, sizes, prev, pager, next"
            />
          </div>
        </div>
      </section>
    </template>

    <!-- 食物营养查询：校内外通用 -->
    <template v-if="activeMode === 'lookup'">
    <section class="block">
      <div class="section-head">
        <div>
          <div class="eyebrow"><span class="eyebrow__line"></span>食物营养查询</div>
          <h2>校内外食物都能查</h2>
        </div>
        <div class="section-head__side">
          <PageHelpTip
            label="食物查询说明"
            content="用顿号、逗号分隔，最多 8 项，可带份量（如「米饭一碗」「鸡胸肉 150 克」）。优先按后台食物营养库折算份量，未收录时才由大模型估算。"
          />
        </div>
      </div>
      <div v-if="modelRoute" class="model-route-bar hc-card">
        <div class="model-route-bar__info">
          <span class="model-route-bar__label">AI 模型路由</span>
          <span class="model-route-bar__status" :class="{ 'model-route-bar__status--manual': modelRoute.mode === 'MANUAL' }">
            {{ modelRoute.currentLabel }}
          </span>
        </div>
        <el-tag size="small" type="info" effect="plain">当前模型 · 只读</el-tag>
      </div>
      <p v-if="modelRoute && !modelRoute.externalEnabled" class="muted model-route-hint">
        外部模型当前未启用（MODEL_EXTERNAL_ENABLED=false）：已收录在食物营养库的食物可正常查询，未收录食物不会给出估算值。
      </p>
      <div class="nutrition-input hc-card hc-card--padded">
        <el-input
          v-model="foodText"
          maxlength="120"
          show-word-limit
          placeholder="例如：米饭一碗、兰州拉面一碗、苹果一个、鸡胸肉 150 克"
          @keyup.enter="estimateFoodText"
        />
        <el-button type="primary" :loading="nutritionLoadingKey === 'text'" @click="estimateFoodText">查询营养成分</el-button>
      </div>
      <p v-if="foodTextTouched && !foodText.trim()" class="form-error">请先填写吃了什么</p>
      <p v-if="nutritionErrorByKey['text']" class="form-error">{{ nutritionErrorByKey['text'] }}</p>
      <div v-if="nutritionByKey['text']" class="nutrition-result nutrition-result--text hc-card">
        <div class="nutrition-result__totals">
          <span>合计：能量 <strong>{{ fmtKcal(nutritionByKey['text'].totalEnergyKcal) }}</strong></span>
          <span>蛋白质 <strong>{{ fmtGram(nutritionByKey['text'].totalProteinG) }}</strong></span>
          <span>脂肪 <strong>{{ fmtGram(nutritionByKey['text'].totalFatG) }}</strong></span>
          <span>碳水 <strong>{{ fmtGram(nutritionByKey['text'].totalCarbG) }}</strong></span>
          <span>钠 <strong>{{ fmtSodium(nutritionByKey['text'].totalSodiumMg ?? null) }}</strong></span>
          <el-tag size="small" :type="nutritionByKey['text'].source === 'MODEL' ? 'success' : 'info'" effect="plain">
            {{ nutritionSourceLabel(nutritionByKey['text']) }}
          </el-tag>
        </div>
        <div class="table-shell">
          <el-table :data="nutritionByKey['text'].items" size="small" border class="nutrition-table">
          <el-table-column label="食物" min-width="150">
            <template #default="{ row }">
              <div>{{ row.name }}</div>
              <div v-if="row.matchedName && row.matchedName !== row.name" class="muted nutrition-sub">匹配：{{ row.matchedName }}</div>
              <div v-if="row.grams" class="muted nutrition-sub">按 {{ row.grams }} 克折算</div>
            </template>
          </el-table-column>
          <el-table-column label="来源" width="108">
            <template #default="{ row }">
              <el-tag size="small" :type="sourceTagType(row.source)" effect="plain">{{ row.sourceLabel || row.source }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="能量(kcal)" width="100">
            <template #default="{ row }"><span class="num">{{ row.known ? fmtNum(row.energyKcal) : '—' }}</span></template>
          </el-table-column>
          <el-table-column label="蛋白质(g)" width="98">
            <template #default="{ row }"><span class="num">{{ row.known ? fmtNum(row.proteinG) : '—' }}</span></template>
          </el-table-column>
          <el-table-column label="脂肪(g)" width="88">
            <template #default="{ row }"><span class="num">{{ row.known ? fmtNum(row.fatG) : '—' }}</span></template>
          </el-table-column>
          <el-table-column label="碳水(g)" width="88">
            <template #default="{ row }"><span class="num">{{ row.known ? fmtNum(row.carbG) : '—' }}</span></template>
          </el-table-column>
          <el-table-column label="钠(mg)" width="92">
            <template #default="{ row }"><span class="num">{{ row.known ? fmtNum(row.sodiumMg) : '—' }}</span></template>
          </el-table-column>
          <el-table-column label="过敏原" min-width="140">
            <template #default="{ row }">
              <el-tag v-if="row.source === 'MODEL'" size="small" type="warning" effect="plain">模型不判断</el-tag>
              <span v-else-if="!row.known" class="muted">未收录，无法判断</span>
              <el-tag v-else size="small" :type="row.allergenInfoComplete ? 'info' : 'warning'" effect="plain">
                {{ row.allergenLabels && row.allergenLabels.length ? row.allergenLabels.join('、') : '未标注' }}{{ row.allergenInfoComplete ? '' : '（信息不完整）' }}
              </el-tag>
            </template>
          </el-table-column>
        </el-table>
        </div>
        <p v-if="nutritionByKey['text'].items.some((i) => !i.known)" class="muted nutrition-missing-note">
          未收录的食物显示为 —，不计入合计；可请管理员在管理端「食物营养库」中检索或补充。
        </p>
        <ul class="nutrition-result__notes">
          <li v-for="(n, i) in nutritionByKey['text'].notices" :key="i">{{ n }}</li>
        </ul>
      </div>
    </section>
    </template>

    <!-- 在校食堂选餐搭配（可选） -->
    <template v-if="activeMode === 'canteen'">
    <section class="block">
      <div class="section-head">
        <div>
          <div class="eyebrow"><span class="eyebrow__line"></span>在校食堂选餐（可选）</div>
          <h2>去食堂吃饭时：按预算与忌口组合在售菜品</h2>
        </div>
        <div class="section-head__side">
          <PageHelpTip
            label="食堂选餐说明"
            content="只做筛选与组合，不保存忌口、不写入审计日志，也不替代食堂的过敏原标识；不在食堂吃可忽略本区域。"
          />
        </div>
      </div>
      <section class="hc-card hc-card--padded query-card">
      <div class="query-row">
        <label class="field">
          <span>日期</span>
          <el-date-picker v-model="form.date" type="date" value-format="YYYY-MM-DD" placeholder="选择日期" style="width: 150px" />
        </label>
        <label class="field">
          <span>餐次</span>
          <el-select v-model="form.mealType" style="width: 110px">
            <el-option v-for="m in mealTypes" :key="m.value" :label="m.label" :value="m.value" />
          </el-select>
        </label>
        <label class="field">
          <span>预算（元）</span>
          <el-input v-model="form.budgetYuan" style="width: 110px" placeholder="如 10" />
        </label>
        <label class="field">
          <span>最多显示组合数</span>
          <el-input-number v-model="form.maxResults" :min="1" :max="10" style="width: 120px" />
        </label>
        <el-button type="primary" :icon="Search" :loading="loading" @click="runRecommend">按条件搭配</el-button>
      </div>
      <div class="field">
        <span>忌口 / 过敏原（仅本次筛选使用，不会保存）</span>
        <el-checkbox-group v-model="form.allergens">
          <el-checkbox v-for="a in allergenOptions" :key="a.value" :value="a.value">{{ a.label }}</el-checkbox>
        </el-checkbox-group>
      </div>
      <p class="muted query-card__note">
        忌口仅用于本次请求的硬过滤：含已声明过敏原、过敏原信息不完整或交叉污染标注为“未知”的菜品会被排除；系统无法保证食堂加工完全无交叉接触。
      </p>
    </section>

    <StatePanel v-if="loading" type="loading" title="正在筛选在售菜品" description="正在检查供应状态、过敏原信息与预算约束。" />
    <StatePanel
      v-else-if="error"
      type="error"
      title="暂时无法给出搭配"
      :description="error"
      :retry-text="errorCode === 'CONSENT_REQUIRED' ? '去授权设置' : '重新加载'"
      @retry="errorCode === 'CONSENT_REQUIRED' ? router.push('/student/growth/consents') : runRecommend()"
    />

    <template v-else-if="result">
      <section class="hc-card hc-card--padded result-head">
        <div>
          <h2>{{ result.date }} · {{ result.mealTypeLabel }} · 预算 {{ result.budgetText }}</h2>
          <p class="muted">当天共有 {{ result.availableItems.length }} 道进入筛选的供应，按硬性条件排除后给出以下组合。</p>
        </div>
        <el-tag :type="result.feasible ? 'success' : 'warning'" effect="light">{{ result.feasible ? '有可行搭配' : '无可行搭配' }}</el-tag>
      </section>

      <div v-if="result.notices.length" class="notice-box">
        <p v-for="(n, i) in result.notices" :key="i">{{ n }}</p>
      </div>

      <template v-if="result.feasible">
        <section class="block">
          <div class="section-head">
            <div>
              <div class="eyebrow"><span class="eyebrow__line"></span>推荐组合</div>
              <h2>覆盖主食、蛋白质来源与蔬菜</h2>
            </div>
            <div class="section-head__side">
              <PageHelpTip
                label="排序说明"
                content="排序规则：覆盖食物组更多优先 → 近 7 天重复更少优先 → 总价更低优先 → 供应编号更小优先。"
              />
            </div>
          </div>
          <div class="combo-list">
            <article v-for="c in result.combos" :key="c.rank" class="combo-card hc-card">
              <div class="combo-card__head">
                <div>
                  <span class="combo-card__rank">组合 {{ c.rank }}</span>
                  <h3>共 {{ c.totalPriceText }} · 覆盖 {{ c.coveredLabels.join('、') }}</h3>
                </div>
                <div class="combo-card__btns">
                  <el-button size="small" :loading="selectingKey === `c-${c.rank}`" @click="recordSelection(c, `c-${c.rank}`)">记录这餐</el-button>
                  <el-button size="small" plain :loading="nutritionLoadingKey === `c-${c.rank}`" @click="estimateCombo(c)">查询本餐营养</el-button>
                  <el-button size="small" type="primary" plain :icon="Refresh" @click="openSwap(c)">锁定两道换一道</el-button>
                </div>
              </div>
              <div class="combo-items">
                <div v-for="item in c.items" :key="item.offerId" class="combo-item">
                  <div class="combo-item__top">
                    <strong>{{ item.dishName }}</strong>
                    <span class="combo-item__price num">{{ yuan(item.priceCents) }} 元</span>
                  </div>
                  <p class="combo-item__meta">{{ item.stall }} · {{ item.foodGroupLabel }} · 覆盖 {{ item.coversLabels.join('、') }}</p>
                  <p v-if="itemNutritionText(item)" class="combo-item__nutrition muted">{{ itemNutritionText(item) }}</p>
                  <p class="combo-item__tags">
                    <el-tag size="small" :type="item.allergenInfoComplete ? 'info' : 'danger'" effect="plain">
                      过敏原：{{ item.allergenLabels.length ? item.allergenLabels.join('、') : '未标注' }}{{ item.allergenInfoComplete ? '' : '（信息不完整）' }}
                    </el-tag>
                    <el-tag size="small" :type="item.crossContact === 'NONE' ? 'success' : 'warning'" effect="plain">
                      交叉接触：{{ item.crossContactLabel }}
                    </el-tag>
                  </p>
                  <p v-if="itemCaveat(item)" class="combo-item__caveat">{{ itemCaveat(item) }}</p>
                  <p class="combo-item__verified muted">供应信息确认于 {{ formatDateTime(item.verifiedAt) }}</p>
                </div>
              </div>
              <p class="combo-card__explain">{{ c.explanation }}</p>
              <ul v-if="c.cautions.length" class="combo-card__cautions">
                <li v-for="(x, i) in c.cautions" :key="i">{{ x }}</li>
              </ul>
              <p v-if="nutritionErrorByKey[`c-${c.rank}`]" class="form-error">{{ nutritionErrorByKey[`c-${c.rank}`] }}</p>
              <div v-if="nutritionByKey[`c-${c.rank}`]" class="nutrition-result">
                <div class="nutrition-result__totals">
                  <span>本餐合计：能量 <strong>{{ fmtKcal(nutritionByKey[`c-${c.rank}`].totalEnergyKcal) }}</strong></span>
                  <span>蛋白质 <strong>{{ fmtGram(nutritionByKey[`c-${c.rank}`].totalProteinG) }}</strong></span>
                  <span>脂肪 <strong>{{ fmtGram(nutritionByKey[`c-${c.rank}`].totalFatG) }}</strong></span>
                  <span>碳水 <strong>{{ fmtGram(nutritionByKey[`c-${c.rank}`].totalCarbG) }}</strong></span>
                  <span>钠 <strong>{{ fmtSodium(nutritionByKey[`c-${c.rank}`].totalSodiumMg ?? null) }}</strong></span>
                  <el-tag size="small" :type="nutritionByKey[`c-${c.rank}`].source === 'MODEL' ? 'success' : 'info'" effect="plain">
                    {{ nutritionSourceLabel(nutritionByKey[`c-${c.rank}`]) }}
                  </el-tag>
                </div>
                <ul class="nutrition-result__items">
                  <li v-for="(it, idx) in nutritionByKey[`c-${c.rank}`].items" :key="idx">
                    {{ it.name }}：
                    <template v-if="it.known">能量 {{ fmtNum(it.energyKcal) }} 千卡 / 蛋白质 {{ fmtGram(it.proteinG) }} / 脂肪 {{ fmtGram(it.fatG) }} / 碳水 {{ fmtGram(it.carbG) }} / 钠 {{ fmtNum(it.sodiumMg) }} mg（{{ it.sourceLabel }} · {{ itemAllergenText(it) }}）</template>
                    <template v-else>菜品档案与食物营养库均未收录，未估算（不计入合计）</template>
                  </li>
                </ul>
                <p class="nutrition-result__note">{{ nutritionByKey[`c-${c.rank}`].notices[0] }}</p>
              </div>
            </article>
          </div>
        </section>
      </template>
      <StatePanel
        v-else
        type="empty"
        title="当前条件下无法组成三类搭配"
        :description="result.message + (result.missingLabels.length ? ` 缺少：${result.missingLabels.join('、')}。` : '')"
      />

      <section v-if="result.excludedReasons.length" class="block">
        <div class="section-head">
          <div>
            <h3>被排除的供应</h3>
          </div>
          <div class="section-head__side">
            <PageHelpTip
              label="排除说明"
              content="仅列出原因汇总；可调整预算或忌口后重新搭配。"
            />
          </div>
        </div>
        <ul class="excluded-list">
          <li v-for="(r, i) in result.excludedReasons" :key="i">{{ r }}</li>
        </ul>
      </section>
    </template>
    </section>
    </template>

    <!-- 换菜弹窗 -->
    <el-dialog v-model="swapDialog" title="锁定两道，替换一道" width="min(560px, 94vw)" :close-on-click-modal="false">
      <template v-if="swapCombo">
        <p class="dialog-tip">选择要替换掉的菜，另外两道会保持锁定；系统只会从当前在售供应中找能补齐缺失食物组的替代菜品。</p>
        <el-radio-group v-model="swapReplacedOfferId" class="swap-radio">
          <el-radio v-for="item in swapCombo.items" :key="item.offerId" :value="item.offerId" border>
            {{ item.dishName }}（{{ yuan(item.priceCents) }} 元，覆盖 {{ item.coversLabels.join('、') }}）
          </el-radio>
        </el-radio-group>
        <p v-if="swapError" class="form-error">{{ swapError }}</p>

        <div v-if="swapResult" class="swap-result">
          <template v-if="swapResult.feasible && swapResult.combo">
            <div class="swap-result__ok">
              <strong>换菜成功：{{ swapResult.combo.totalPriceText }}</strong>
              <span class="muted">{{ swapResult.message }}</span>
            </div>
            <div class="combo-items">
              <div v-for="item in swapResult.combo.items" :key="item.offerId" class="combo-item">
                <div class="combo-item__top">
                  <strong>{{ item.dishName }}</strong>
                  <span class="combo-item__price num">{{ yuan(item.priceCents) }} 元</span>
                </div>
                <p class="combo-item__meta">{{ item.stall }} · {{ item.foodGroupLabel }} · 覆盖 {{ item.coversLabels.join('、') }}</p>
                <p v-if="itemNutritionText(item)" class="combo-item__nutrition muted">{{ itemNutritionText(item) }}</p>
                <p class="combo-item__tags">
                  <el-tag size="small" :type="item.allergenInfoComplete ? 'info' : 'danger'" effect="plain">
                    过敏原：{{ item.allergenLabels.length ? item.allergenLabels.join('、') : '未标注' }}
                  </el-tag>
                  <el-tag size="small" :type="item.crossContact === 'NONE' ? 'success' : 'warning'" effect="plain">
                    交叉接触：{{ item.crossContactLabel }}
                  </el-tag>
                </p>
              </div>
            </div>
            <p class="combo-card__explain">{{ swapResult.combo.explanation }}</p>
          </template>
          <template v-else>
            <p class="swap-result__fail"><strong>无法换菜：</strong>{{ swapResult.message }}</p>
            <ul v-if="swapResult.reasons.length" class="notice-list">
              <li v-for="(r, i) in swapResult.reasons" :key="i">{{ r }}</li>
            </ul>
          </template>
          <ul v-if="swapResult.notices.length" class="notice-list">
            <li v-for="(n, i) in swapResult.notices" :key="i">{{ n }}</li>
          </ul>
        </div>
      </template>
      <template #footer>
        <el-button @click="swapDialog = false">关闭</el-button>
        <el-button v-if="swapSuccessCombo" plain :loading="selectingKey === 'swap'" @click="recordSwapCombo">记录这份搭配</el-button>
        <el-button type="primary" :loading="swapSubmitting" @click="submitSwap">换一道</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.scope-note {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-3);
  padding: 10px 14px;
  background: var(--color-info-soft);
  border-color: var(--color-info-border);
  min-width: 0;
}
.scope-note__body {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  flex: 1 1 280px;
  min-width: 0;
}
.scope-note__icon {
  flex: 0 0 auto;
  margin-top: 2px;
  font-size: 16px;
  color: var(--color-info);
}
.scope-note__text {
  min-width: 0;
}
.scope-note__text strong {
  display: block;
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: 1.5;
  color: var(--color-text-primary);
}
.scope-note__text p {
  margin: 2px 0 0;
  font-size: var(--text-xs);
  line-height: 1.65;
  color: var(--color-text-secondary);
  overflow-wrap: anywhere;
}
.scope-note__action {
  flex: 0 0 auto;
  margin-left: auto;
  max-width: 100%;
  height: auto;
  padding-top: 5px;
  padding-bottom: 5px;
  line-height: 1.4;
  white-space: normal;
}

.query-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.query-row {
  display: flex;
  gap: var(--space-4);
  flex-wrap: wrap;
  align-items: flex-end;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  font-weight: 500;
}
.query-card__note {
  font-size: var(--text-xs);
  line-height: 1.6;
}
.result-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-3);
  flex-wrap: wrap;
}
.result-head h2 {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}
.result-head p {
  margin-top: 4px;
  font-size: var(--text-xs);
}
.notice-box {
  border: 1px solid var(--color-info-border);
  background: var(--color-info-soft);
  border-radius: var(--radius-md);
  padding: 10px 12px;
  font-size: var(--text-xs);
  color: var(--color-info);
  line-height: 1.7;
}
.combo-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.combo-card {
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.combo-card__head {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  align-items: flex-start;
}
.combo-card__rank {
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--color-primary);
  background: var(--color-primary-soft);
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-sm);
  padding: 1px 6px;
}
.combo-card h3 {
  margin-top: 4px;
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}
.combo-card__btns {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.combo-items {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-3);
}
.combo-item {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: var(--space-3);
  background: var(--color-bg-muted);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.combo-item__top {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
}
.combo-item__top strong {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}
.combo-item__price {
  color: var(--color-primary);
  font-weight: 600;
  font-size: var(--text-sm);
  white-space: nowrap;
}
.combo-item__meta {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  line-height: 1.55;
}
.combo-item__nutrition {
  font-size: var(--text-2xs);
  line-height: 1.55;
  margin-top: 2px;
}
.combo-item__tags {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
  margin-top: 2px;
}
.combo-item__caveat {
  font-size: var(--text-2xs);
  color: var(--color-warning);
  line-height: 1.5;
}
.combo-item__verified {
  font-size: var(--text-2xs);
}
.combo-card__explain {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.6;
}
.combo-card__cautions {
  margin: 0;
  padding-left: 18px;
  font-size: var(--text-xs);
  color: var(--color-warning);
  line-height: 1.6;
}
.excluded-list {
  margin: 0;
  padding-left: 18px;
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
  line-height: 1.8;
}
.dialog-tip {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.65;
  margin-bottom: var(--space-3);
}
.swap-radio {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: flex-start;
}
.swap-result {
  margin-top: var(--space-3);
  border-top: 1px dashed var(--color-border);
  padding-top: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.swap-result__ok {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border-radius: var(--radius-md);
  background: var(--color-success-soft);
  border: 1px solid var(--color-success-border);
  font-size: var(--text-sm);
}
.swap-result__ok strong {
  color: var(--color-success);
}
.swap-result__ok .muted {
  font-size: var(--text-xs);
}
.swap-result__fail {
  padding: 8px 10px;
  border-radius: var(--radius-md);
  background: var(--color-warning-soft);
  border: 1px solid var(--color-warning-border);
  color: var(--color-warning);
  font-size: var(--text-sm);
  line-height: 1.6;
}
.notice-list {
  margin: 0;
  padding-left: 18px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.7;
}
.form-error {
  margin-top: var(--space-2);
  font-size: var(--text-sm);
  color: var(--color-danger);
}
.nutrition-input {
  display: flex;
  gap: var(--space-3);
  align-items: center;
  flex-wrap: wrap;
}
.model-route-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding: 10px 14px;
  margin-bottom: var(--space-3);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}
.model-route-bar__info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.model-route-bar__label {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}
.model-route-bar__status {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  line-height: 1.5;
}
.model-route-bar__status--manual {
  color: var(--color-primary);
  font-weight: 500;
}

.model-route-hint {
  font-size: var(--text-xs);
  line-height: 1.6;
  margin-bottom: var(--space-3);
}

.nutrition-input :deep(.el-input) {
  flex: 1 1 320px;
}
.nutrition-result {
  border: 1px solid var(--color-primary-border);
  background: var(--color-primary-soft);
  border-radius: var(--radius-md);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.nutrition-result--text {
  margin-top: var(--space-3);
}
.nutrition-result__totals {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  align-items: center;
  font-size: var(--text-sm);
  color: var(--color-text-primary);
}
.nutrition-result__totals strong {
  color: var(--color-primary);
  font-variant-numeric: tabular-nums;
}
.nutrition-result__items {
  margin: 0;
  padding-left: 18px;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  line-height: 1.7;
}
.nutrition-result__note {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  line-height: 1.6;
}
.nutrition-result__notes {
  margin: 0;
  padding-left: 18px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  line-height: 1.65;
}
.nutrition-table {
  margin-top: 4px;
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: transparent;
}

/* 表格单元格：超出列宽时单行省略，不折行、不改列宽与行高 */
.nutrition-table :deep(.cell) {
  white-space: nowrap;
}

.nutrition-table :deep(.cell > div) {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nutrition-sub {
  font-size: var(--text-2xs);
  line-height: 1.5;
}
.nutrition-missing-note {
  font-size: var(--text-2xs);
  line-height: 1.6;
}
.mode-tabs {
  padding-top: 6px;
  padding-bottom: 10px;
}
.mode-tabs :deep(.el-tabs__header) {
  margin-bottom: 6px;
}
.mode-tabs__desc {
  margin: 0;
  font-size: var(--text-xs);
  line-height: 1.6;
}
.outside-toolbar {
  display: grid;
  grid-template-columns: minmax(260px, 0.82fr) minmax(0, 1.43fr);
  align-items: center;
  gap: var(--space-4) var(--space-5);
  margin-bottom: var(--space-3);
}
.outside-search {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  min-width: 0;
}
.outside-search :deep(.el-input) {
  flex: 1 1 auto;
  min-width: 0;
}
.outside-search :deep(.el-button) {
  flex: 0 0 auto;
}
.outside-avoid {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  min-height: 32px;
  padding-left: var(--space-5);
  border-left: 1px solid var(--color-border);
}
.outside-avoid__label {
  flex: 0 0 auto;
  font-size: var(--text-xs);
  color: var(--color-text);
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.02em;
}
.outside-avoid__group {
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.outside-avoid .outside-avoid__clear {
  flex: 0 0 auto;
  margin-left: auto;
  height: 26px;
  padding: 0 6px !important;
  border-radius: 999px;
  font-size: var(--text-xs);
  font-weight: 500;
  --el-button-text-color: var(--color-primary);
  color: var(--color-primary);
  opacity: 1;
}
.outside-avoid .outside-avoid__clear:hover:not(.is-disabled) {
  color: var(--color-primary-hover);
  background: var(--color-primary-soft);
}
.outside-avoid .outside-avoid__clear.is-disabled {
  --el-button-text-color: var(--color-text-secondary);
  color: var(--color-text-secondary);
  opacity: 0.65;
}
.outside-avoid__group :deep(.el-checkbox) {
  margin-right: 0;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--color-border);
  border-radius: 999px;
  background: var(--color-surface);
  transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
}
.outside-avoid__group :deep(.el-checkbox:hover) {
  border-color: var(--color-primary);
}
.outside-avoid__group :deep(.el-checkbox:has(.el-checkbox__original:focus-visible)) {
  outline: 2px solid var(--color-primary);
  outline-offset: 1px;
}
.outside-avoid__group :deep(.el-checkbox__input) {
  display: none;
}
.outside-avoid__group :deep(.el-checkbox__label) {
  font-size: var(--text-xs);
  line-height: 1;
  padding-left: 0;
  color: var(--color-text-secondary);
}
.outside-avoid__group :deep(.el-checkbox.is-checked) {
  background: var(--color-primary-soft);
  border-color: var(--color-primary);
}
.outside-avoid__group :deep(.el-checkbox.is-checked .el-checkbox__label) {
  color: var(--color-primary);
  font-weight: 600;
}
.outside-cats {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: var(--space-4);
}
.cat-chip {
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text-secondary);
  border-radius: 999px;
  padding: 5px 14px;
  font-size: var(--text-xs);
  cursor: pointer;
  transition: all 0.15s ease;
}
.cat-chip:hover {
  border-color: var(--color-primary);
  color: var(--color-primary);
}
.cat-chip--active {
  background: var(--color-primary-soft);
  border-color: var(--color-primary);
  color: var(--color-primary);
  font-weight: 600;
}
.outside-grid {
  display: grid;
  grid-template-columns: minmax(320px, 1fr) minmax(0, 1.25fr);
  grid-template-rows: auto auto;
  column-gap: var(--space-4);
  row-gap: 8px;
  align-items: stretch;
}
.outside-list {
  grid-column: 2;
  grid-row: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.pagination-bar {
  grid-column: 2;
  grid-row: 2;
  display: flex;
  justify-content: flex-end;
  margin-top: 6px;
  max-width: 100%;
  overflow-x: auto;
}
.pagination-bar :deep(.el-pagination) {
  flex-wrap: wrap;
  row-gap: 8px;
}
.outside-food {
  padding: 7px 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.outside-food__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}
.outside-food__title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.outside-food__alias,
.outside-food__meta {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  line-height: 1.5;
}
.outside-food__energy {
  display: block;
  color: var(--color-text-primary);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.outside-food__macro {
  display: block;
  color: var(--color-text-tertiary);
  font-variant-numeric: tabular-nums;
}
.outside-food__tags,
.tray-item__allergen {
  margin: 0;
}
/* 左侧餐盘高度跟随右侧食材卡片列表（由右列第 1 行定义网格行高，分页条在右列第 2 行）：头部固定、已选食物列表内部滚动、底部热量合计悬底固定。 */
.outside-tray {
  grid-column: 1;
  grid-row: 1;
  position: relative;
  min-height: 0;
  overflow: hidden;
}
.outside-tray__inner {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}
.outside-tray__body {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 0 24px 10px;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}
.outside-tray__body:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: -2px;
}
.outside-tray__body::-webkit-scrollbar {
  width: 8px;
}
.outside-tray__body::-webkit-scrollbar-track {
  background: transparent;
}
.outside-tray__body::-webkit-scrollbar-thumb {
  background: var(--color-border-strong);
  border-radius: 999px;
  border: 2px solid var(--color-bg-surface);
}
.outside-tray__body::-webkit-scrollbar-thumb:hover {
  background: var(--color-text-tertiary);
}
.outside-tray__head {
  flex: none;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
  flex-wrap: wrap;
  padding: 20px 24px 10px;
}
.outside-tray__footer {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 0 24px 20px;
}
.outside-tray__head h3 {
  margin: 0 0 4px;
  font-size: var(--text-md);
}
.outside-tray__head p {
  margin: 0;
  font-size: var(--text-xs);
  line-height: 1.6;
}
.tray-item {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.tray-item__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.tray-item__control {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.tray-item__grams {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}
.tray-item__nutrition {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  line-height: 1.6;
  font-variant-numeric: tabular-nums;
}
.outside-totals {
  flex-direction: column;
  flex-wrap: nowrap;
  align-items: stretch;
  gap: 6px;
  border-top: 1px dashed var(--color-border);
  padding-top: 10px;
}
.outside-totals__title {
  font-weight: 600;
  line-height: 1.4;
}
.outside-totals__items {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 14px;
}
.outside-warn {
  margin: 0;
  border-radius: var(--radius-md);
  padding: 8px 12px;
  font-size: var(--text-xs);
  line-height: 1.65;
}
.outside-warn--danger {
  background: var(--color-danger-soft);
  color: var(--color-danger);
  border: 1px solid var(--color-danger-border);
}
.outside-warn--warning {
  background: var(--color-warning-soft);
  color: var(--color-warning);
  border: 1px solid var(--color-warning-border);
}
.outside-tray__actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
}
@media (max-width: 960px) {
  .outside-toolbar {
    grid-template-columns: 1fr;
    gap: var(--space-3);
  }
  .outside-avoid {
    flex-wrap: wrap;
    padding-top: var(--space-3);
    padding-left: 0;
    border-top: 1px solid var(--color-border);
    border-left: none;
  }
  .outside-grid {
    grid-template-columns: 1fr;
    grid-template-rows: auto;
    row-gap: var(--space-4);
  }
  .outside-list {
    grid-column: 1;
    grid-row: 1;
  }
  .pagination-bar {
    grid-column: 1;
    grid-row: 2;
    margin-top: 0;
  }
  .outside-tray {
    grid-column: 1;
    grid-row: 3;
    position: static;
    overflow: visible;
  }
  .outside-tray__inner {
    position: static;
    max-height: 520px;
  }
  .outside-tray__body {
    flex: 1 1 auto;
  }
}
@media (max-width: 768px) {
  .outside-tray__head {
    padding: var(--space-4) var(--space-4) 10px;
  }
  .outside-tray__body {
    padding: 0 var(--space-4) 10px;
  }
  .outside-tray__footer {
    padding: 0 var(--space-4) var(--space-4);
  }
}
@media (max-width: 860px) {
  .combo-items {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 560px) {
  .scope-note__action {
    margin-left: 24px;
  }
}
</style>