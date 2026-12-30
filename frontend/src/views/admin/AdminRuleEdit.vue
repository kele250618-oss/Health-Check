<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowLeft, Check, CircleCheck, CircleClose, Plus, RefreshRight } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import DemoBadge from '@/components/DemoBadge.vue'
import {
  cloneRuleSet,
  createRuleSet,
  getAdminRuleSet,
  listItems,
  publishRuleSet,
  updateRuleSet,
  validateRuleSet,
  type RuleInputPayload,
  type RuleSetPayload,
} from '@/api/admin'
import { ApiError } from '@/api/http'
import type { Item, RuleSetDetail, RuleValidationResponse } from '@/api/types'
import { formatDateTime, formatWeightPercent, trimNumber } from '@/utils/format'
import { useUnsavedChanges } from '@/composables/useUnsavedChanges'

interface RuleRowForm {
  _key: number
  groupCode: string
  itemCode: string
  unit: string
  lower?: number
  upper?: number
  points?: number
  weight?: number
}

const route = useRoute()
const router = useRouter()

const loading = ref(true)
const loadError = ref('')
const items = ref<Item[]>([])
const ruleSet = ref<RuleSetDetail | null>(null)
const validation = ref<RuleValidationResponse | null>(null)

const saving = ref(false)
const validating = ref(false)
const publishing = ref(false)
const cloning = ref(false)
const actionError = ref('')
const actionFields = ref<string[]>([])

let keySeq = 1

const form = reactive({
  code: '',
  name: '',
  source: '',
  scope: '',
  roundingMode: 'SUM_HALF_UP_1',
  isDemo: true,
  formalConfigText: '',
  notes: '',
})
const rows = ref<RuleRowForm[]>([])
const ruleSnapshot = ref('')
const issueListRef = ref<HTMLElement | null>(null)

function serializeRuleForm(): string {
  return JSON.stringify({
    form: {
      code: form.code,
      name: form.name,
      source: form.source,
      scope: form.scope,
      roundingMode: form.roundingMode,
      isDemo: form.isDemo,
      formalConfigText: form.formalConfigText,
      notes: form.notes,
    },
    rows: rows.value.map((row) => [
      row.groupCode,
      row.itemCode,
      row.unit,
      row.lower ?? null,
      row.upper ?? null,
      row.points ?? null,
      row.weight ?? null,
    ]),
  })
}

function captureRuleSnapshot() {
  ruleSnapshot.value = serializeRuleForm()
}

// 大规则集（如 GB_2014 共 1004 条区间）分页渲染：避免一次挂载数千个输入框导致页面卡顿与超长滚动
const RULE_PAGE_SIZES = [20, 50, 100]
const rulePage = ref(1)
const rulePageSize = ref(20)
const rulePageBase = computed(() => (rulePage.value - 1) * rulePageSize.value)
const pagedRows = computed(() => rows.value.slice(rulePageBase.value, rulePageBase.value + rulePageSize.value))

watch(rulePageSize, () => {
  rulePage.value = 1
})
watch(
  () => rows.value.length,
  (length) => {
    const maxPage = Math.max(1, Math.ceil(length / rulePageSize.value))
    if (rulePage.value > maxPage) rulePage.value = maxPage
  },
)

const isNew = computed(() => ruleSet.value === null)
const readonly = computed(() => ruleSet.value?.status === 'ENABLED')
const editable = computed(() => !readonly.value)

const ruleFormDirty = computed(
  () =>
    editable.value &&
    !loading.value &&
    !loadError.value &&
    ruleSnapshot.value !== '' &&
    serializeRuleForm() !== ruleSnapshot.value,
)

useUnsavedChanges({
  isDirty: () => ruleFormDirty.value,
  title: '有未保存的规则修改',
  message: '当前评分规则草稿有未保存的修改，离开后修改将丢失。是否放弃修改并离开？',
})
const title = computed(() => {
  if (isNew.value) return '新建评分规则草稿'
  return `${ruleSet.value?.name || ''} · ${ruleSet.value?.code} v${ruleSet.value?.version}`
})

const itemOptions = computed(() => {
  const used = new Set(rows.value.map((r) => r.itemCode))
  return items.value.filter((item) => item.enabled || used.has(item.code))
})

const weightSummaries = computed(() => {
  const groups = new Map<string, Map<string, number>>()
  for (const row of rows.value) {
    const group = (row.groupCode || '').trim().toUpperCase()
    if (!group || !row.itemCode) continue
    if (!groups.has(group)) groups.set(group, new Map())
    const map = groups.get(group)!
    if (!map.has(row.itemCode)) {
      map.set(row.itemCode, Number(row.weight ?? 0))
    }
  }
  return Array.from(groups.entries()).map(([groupCode, map]) => {
    let total = 0
    map.forEach((w) => {
      total += Number.isFinite(w) ? w : 0
    })
    return {
      groupCode,
      itemCount: map.size,
      total,
      valid: Math.abs(total - 1) < 0.00005,
      text: total.toFixed(4),
      percentText: formatWeightPercent(total),
    }
  })
})

function nextKey(): number {
  return keySeq++
}

function newRow(groupCode = 'DEMO', item?: Item): RuleRowForm {
  return {
    _key: nextKey(),
    groupCode,
    itemCode: item?.code || itemOptions.value[0]?.code || '',
    unit: item?.unit || itemOptions.value[0]?.unit || '',
    lower: 0,
    upper: undefined,
    points: 80,
    weight: 1,
  }
}

function resetForm() {
  form.code = ''
  form.name = ''
  form.source = ''
  form.scope = ''
  form.roundingMode = 'SUM_HALF_UP_1'
  form.isDemo = true
  form.formalConfigText = ''
  form.notes = ''
  rows.value = []
  rulePage.value = 1
  validation.value = null
  actionError.value = ''
  actionFields.value = []
}

function fillForm(detail: RuleSetDetail) {
  form.code = detail.code
  form.name = detail.name
  form.source = detail.source
  form.scope = detail.scope
  form.roundingMode = detail.roundingMode || 'SUM_HALF_UP_1'
  form.isDemo = detail.isDemo
  form.formalConfigText = detail.formalConfig ? JSON.stringify(detail.formalConfig, null, 2) : ''
  form.notes = detail.notes || ''
  rows.value = detail.rules.map((r) => ({
    _key: nextKey(),
    groupCode: r.groupCode,
    itemCode: r.itemCode,
    unit: r.unit,
    lower: Number(r.lower),
    upper: r.upper === null ? undefined : Number(r.upper),
    points: Number(r.points),
    weight: Number(r.weight),
  }))
  captureRuleSnapshot()
}

function initNew() {
  resetForm()
  ruleSet.value = null
  const first = itemOptions.value[0]
  rows.value = [newRow('DEMO', first)]
  captureRuleSnapshot()
}

async function ensureItems() {
  if (items.value.length === 0) {
    items.value = await listItems()
  }
}

async function loadPage() {
  loading.value = true
  loadError.value = ''
  actionError.value = ''
  actionFields.value = []
  try {
    await ensureItems()
    const idParam = route.params.id
    if (!idParam || idParam === 'new') {
      initNew()
    } else {
      const id = Number(idParam)
      const detail = await getAdminRuleSet(id)
      ruleSet.value = detail
      rulePage.value = 1
      fillForm(detail)
      validation.value = null
    }
  } catch (error) {
    if (error instanceof ApiError) {
      loadError.value = error.message
    } else {
      loadError.value = '规则版本加载失败，请稍后重试'
    }
  } finally {
    loading.value = false
  }
}

function onItemChange(row: RuleRowForm) {
  const item = items.value.find((i) => i.code === row.itemCode)
  if (item) row.unit = item.unit
}

function addRow() {
  if (readonly.value) return
  const group = rows.value[rows.value.length - 1]?.groupCode || 'DEMO'
  rows.value.push(newRow(group))
  rulePage.value = Math.max(1, Math.ceil(rows.value.length / rulePageSize.value))
}

function removeRow(index: number) {
  if (readonly.value) return
  rows.value.splice(index, 1)
}

function loadSample() {
  const run = items.value.find((i) => i.code === 'run50')
  const jump = items.value.find((i) => i.code === 'jump')
  if (!run || !jump) {
    ElMessage.warning('当前项目字典缺少 run50 与 jump，无法载入 DEMO 示例；请先维护项目字典或手工填写。')
    return
  }
  form.code = form.code || 'DEMO_CUSTOM'
  form.name = '演示规则草稿（程序联调模拟数据）'
  form.source = '管理员基于任务实现文件 DEMO 示例配置'
  form.scope = '高校体质健康测试演示 · 第 1 组（DEMO）'
  form.roundingMode = 'SUM_HALF_UP_1'
  form.isDemo = true
  form.formalConfigText = ''
  form.notes = '模拟数据，仅用于程序联调，不能作为正式评分标准。'
  rows.value = [
    { _key: nextKey(), groupCode: 'DEMO', itemCode: 'run50', unit: run.unit, lower: 0, upper: 8, points: 90, weight: 0.4 },
    { _key: nextKey(), groupCode: 'DEMO', itemCode: 'run50', unit: run.unit, lower: 8, upper: 9, points: 80, weight: 0.4 },
    { _key: nextKey(), groupCode: 'DEMO', itemCode: 'run50', unit: run.unit, lower: 9, upper: undefined, points: 70, weight: 0.4 },
    { _key: nextKey(), groupCode: 'DEMO', itemCode: 'jump', unit: jump.unit, lower: 0, upper: 180, points: 70, weight: 0.6 },
    { _key: nextKey(), groupCode: 'DEMO', itemCode: 'jump', unit: jump.unit, lower: 180, upper: 200, points: 80, weight: 0.6 },
    { _key: nextKey(), groupCode: 'DEMO', itemCode: 'jump', unit: jump.unit, lower: 200, upper: undefined, points: 90, weight: 0.6 },
  ]
  validation.value = null
  actionError.value = ''
  actionFields.value = []
  ElMessage.success('已载入 DEMO 示例结构，可继续调整或保存草稿')
}

function fillFormalExample() {
  const codes = Array.from(new Set(rows.value.map((r) => r.itemCode).filter(Boolean)))
  if (codes.length === 0) {
    ElMessage.warning('请先添加至少一条规则行，再生成正式配置示例')
    return
  }
  const example = {
    maxBonus: 2,
    cap: 100,
    grades: [
      { minTotal: 90, grade: '优秀' },
      { minTotal: 80, grade: '良好' },
      { minTotal: 60, grade: '及格' },
      { minTotal: 0, grade: '不及格' },
    ],
    bonus: [{ itemCode: codes[0], minPoints: 90, bonusPoints: 2 }],
    derived: [],
  }
  form.formalConfigText = JSON.stringify(example, null, 2)
  form.isDemo = false
}

function buildPayload(): RuleSetPayload {
  const rules: RuleInputPayload[] = rows.value.map((row) => ({
    groupCode: (row.groupCode || '').trim().toUpperCase(),
    itemCode: row.itemCode,
    unit: row.unit,
    lower: (row.lower ?? null) as unknown as number,
    upper: row.upper === undefined || row.upper === null ? null : Number(row.upper),
    points: (row.points ?? null) as unknown as number,
    weight: (row.weight ?? null) as unknown as number,
  }))
  return {
    code: form.code.trim(),
    name: form.name.trim(),
    source: form.source.trim(),
    scope: form.scope.trim(),
    roundingMode: form.roundingMode,
    isDemo: form.isDemo,
    formalConfig: form.isDemo ? null : form.formalConfigText.trim() || null,
    notes: form.notes.trim(),
    rules,
  }
}

function showApiError(error: unknown, fallback: string) {
  if (error instanceof ApiError) {
    actionError.value = error.message
    actionFields.value = error.fieldErrors.map((f) => `${f.field}：${f.message}`)
  } else {
    actionError.value = fallback
    actionFields.value = []
  }
}

async function saveDraft(silent = false): Promise<RuleSetDetail | null> {
  if (saving.value) return null
  saving.value = true
  actionError.value = ''
  actionFields.value = []
  const wasNew = ruleSet.value === null
  try {
    const payload = buildPayload()
    const detail = wasNew ? await createRuleSet(payload) : await updateRuleSet(ruleSet.value!.id, payload)
    ruleSet.value = detail
    fillForm(detail)
    validation.value = null
    if (wasNew) {
      await router.replace(`/admin/rules/${detail.id}`)
    }
    if (!silent) ElMessage.success('草稿已保存')
    return detail
  } catch (error) {
    showApiError(error, '保存草稿失败，请稍后重试')
    return null
  } finally {
    saving.value = false
  }
}

async function handleSave() {
  await saveDraft(false)
}

async function handleValidate() {
  if (readonly.value || saving.value || validating.value) return
  const saved = await saveDraft(true)
  if (!saved) return
  validating.value = true
  try {
    validation.value = await validateRuleSet(saved.id)
    if (validation.value.valid) {
      ElMessage.success('校验通过：区间、权重与样例全部合规')
    } else {
      ElMessage.warning(`校验未通过，共 ${validation.value.issues.length} 项问题，请查看校验结果`)
      await nextTick()
      const el = issueListRef.value
      if (el) {
        el.focus({ preventScroll: true })
        if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' })
      }
    }
  } catch (error) {
    showApiError(error, '校验规则失败，请稍后重试')
  } finally {
    validating.value = false
  }
}

async function handlePublish() {
  if (readonly.value || saving.value || publishing.value) return
  try {
    await ElMessageBox.confirm(
      '启用后该版本立即只读，可被用于创建体测批次；如需修改必须复制为新版本。系统会先保存当前草稿并执行区间、权重与样例校验，未通过将拒绝启用。是否继续？',
      '启用评分规则版本',
      { confirmButtonText: '保存并校验启用', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  const saved = await saveDraft(true)
  if (!saved) return
  publishing.value = true
  actionError.value = ''
  actionFields.value = []
  try {
    const detail = await publishRuleSet(saved.id)
    ruleSet.value = detail
    fillForm(detail)
    validation.value = null
    ElMessage.success(`规则版本 ${detail.code} v${detail.version} 已启用，现在只读`)
  } catch (error) {
    showApiError(error, '启用规则版本失败')
    try {
      validation.value = await validateRuleSet(saved.id)
    } catch {
      // 保留原始错误信息
    }
  } finally {
    publishing.value = false
  }
}

async function handleClone() {
  if (!ruleSet.value || cloning.value) return
  cloning.value = true
  actionError.value = ''
  try {
    const created = await cloneRuleSet(ruleSet.value.id)
    ElMessage.success(`已复制为草稿 ${created.code} v${created.version}`)
    await router.push(`/admin/rules/${created.id}`)
  } catch (error) {
    showApiError(error, '复制规则版本失败')
  } finally {
    cloning.value = false
  }
}

watch(
  () => route.params.id,
  (newId) => {
    if (route.name !== 'admin-rule-edit' && route.name !== 'admin-rule-new') return
    const currentId = ruleSet.value?.id
    if (newId === 'new' || !newId) {
      if (ruleSet.value !== null) {
        initNew()
      }
      return
    }
    if (currentId !== null && currentId !== undefined && Number(newId) === currentId) return
    loadPage()
  },
)

onMounted(loadPage)
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="管理端 · 评分规则版本"
      :title="title"
      :description="readonly ? '已启用版本只读，用于保证历史成绩可复算；修订时请复制为新版本。' : '编辑草稿规则并发布前校验：区间左闭右开连续覆盖、权重按项目去重后合计为 1，正式规则须完整配置封顶、加分、等级与派生指标。'"
    >
      <template #actions>
        <el-button plain :icon="ArrowLeft" @click="router.push('/admin/rules')">返回规则列表</el-button>
        <el-button plain :icon="RefreshRight" :loading="loading" @click="loadPage">刷新</el-button>
        <template v-if="ruleSet && readonly">
          <el-button type="primary" :loading="cloning" @click="handleClone">复制为新版本</el-button>
        </template>
        <template v-if="!loading && editable">
          <el-button plain :loading="saving" :disabled="saving || validating || publishing" @click="handleSave">
            {{ isNew ? '保存草稿' : '保存草稿' }}
          </el-button>
          <el-button plain :icon="Check" :loading="validating" :disabled="saving || validating || publishing" @click="handleValidate">
            保存并校验
          </el-button>
          <el-button type="primary" :loading="publishing" :disabled="saving || validating || publishing" @click="handlePublish">
            启用规则版本
          </el-button>
        </template>
      </template>
    </PageHeader>

    <StatePanel v-if="loading" type="loading" title="正在加载规则版本" />
    <StatePanel v-else-if="loadError" type="error" title="规则版本加载失败" :description="loadError" @retry="loadPage" />

    <template v-else>
      <div v-if="ruleSet" class="status-banner" :class="readonly ? 'status-banner--enabled' : 'status-banner--draft'">
        <div class="status-banner__left">
          <StatusTag :status="ruleSet.status" />
          <DemoBadge v-if="ruleSet.isDemo" />
          <strong>{{ ruleSet.code }} · v{{ ruleSet.version }}</strong>
          <span v-if="ruleSet.publishedAt">启用时间 {{ formatDateTime(ruleSet.publishedAt) }}<template v-if="ruleSet.publishedByName"> · {{ ruleSet.publishedByName }}</template></span>
          <span v-else>创建于 {{ formatDateTime(ruleSet.createdAt) }} · 尚未启用</span>
        </div>
        <span class="status-banner__hint">
          {{ readonly ? '只读：已启用版本不可编辑；如需调整请点击右上角“复制为新版本”。' : '草稿：可编辑区间、权重与配置；启用后只读并锁定到使用它的批次。' }}
        </span>
      </div>

      <div v-if="actionError" class="action-error" role="alert">
        <strong>{{ actionError }}</strong>
        <ul v-if="actionFields.length">
          <li v-for="(msg, i) in actionFields" :key="i">{{ msg }}</li>
        </ul>
      </div>

      <!-- 基本信息 -->
      <section class="hc-card hc-card--padded">
        <div class="section-head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>基本信息</div>
            <h2>规则版本属性</h2>
          </div>
          <div class="section-head__side">
            <PageHelpTip
              label="版本属性说明"
              content="演示规则始终标记“模拟数据”，不能作为正式标准；正式规则必须显式提供完整配置。"
            />
            <el-button v-if="isNew" plain size="small" :disabled="readonly" @click="loadSample">载入 DEMO 示例规则</el-button>
          </div>
        </div>

        <div class="form-grid">
          <label class="field">
            <span>规则编码 <em>*</em></span>
            <el-input v-model="form.code" :disabled="readonly || !isNew" maxlength="30" placeholder="例如 FORMAL_2026（同编码自动递增版本号）" />
          </label>
          <label class="field field--wide">
            <span>规则名称 <em>*</em></span>
            <el-input v-model="form.name" :disabled="readonly" maxlength="100" placeholder="例如 2026 年体质健康测试评分规则（已审核）" />
          </label>
          <label class="field">
            <span>规则来源 <em>*</em></span>
            <el-input v-model="form.source" :disabled="readonly" maxlength="200" placeholder="例如 学校体育部确认文件（含版本号）" />
          </label>
          <label class="field">
            <span>适用范围 <em>*</em></span>
            <el-input v-model="form.scope" :disabled="readonly" maxlength="200" placeholder="例如 2026 级本科男生 · 第 1 组（DEMO）" />
          </label>
          <label class="field">
            <span>舍入方式</span>
            <div class="readonly-box">汇总后 HALF_UP 四舍五入，保留 1 位小数（SUM_HALF_UP_1）</div>
          </label>
          <div class="field">
            <span>规则类型</span>
            <div class="demo-switch">
              <el-switch v-model="form.isDemo" :disabled="readonly" active-text="演示规则（模拟数据）" inactive-text="正式规则" />
              <small v-if="form.isDemo">演示规则不能用于正式批次，也不参与正式发布。</small>
              <small v-else>正式规则必须完整配置封顶、加分、等级与派生指标数组，否则禁止启用或发布。</small>
            </div>
          </div>
          <label class="field field--full">
            <span>备注</span>
            <el-input v-model="form.notes" :disabled="readonly" type="textarea" :rows="2" maxlength="500" show-word-limit placeholder="例如：模拟数据，不能作为正式评分标准。" />
          </label>
        </div>

        <div v-if="form.isDemo" class="demo-note">
          <strong>演示规则说明</strong>
          <p>演示规则将始终以“模拟数据”标记展示在批次、成绩、报告与所有页面中，不能转为正式批次。程序联调请使用 DEMO 规则，正式评分表确认后再建立正式规则版本。</p>
        </div>
        <div v-else class="formal-box">
          <div class="formal-box__head">
            <div>
              <strong>正式规则配置（JSON）</strong>
            </div>
            <div class="section-head__side">
              <PageHelpTip
                label="正式配置说明"
                content="必须包含 maxBonus、cap、grades、bonus、derived。缺少任一字段禁止启用正式规则与正式发布。"
              />
              <el-button v-if="editable" plain size="small" @click="fillFormalExample">填入配置示例</el-button>
            </div>
          </div>
          <el-input
            v-model="form.formalConfigText"
            :disabled="readonly"
            type="textarea"
            :rows="9"
            class="formal-textarea"
            spellcheck="false"
            placeholder='{"maxBonus": 2, "cap": 100, "grades": [{"minTotal": 90, "grade": "优秀"}, ...], "bonus": [{"itemCode": "run50", "minPoints": 90, "bonusPoints": 2}], "derived": []}'
          />
          <ul class="formal-help">
            <li><b>bonus</b>：加分规则，引用本分组已有项目；触发后加分，合计不超过 maxBonus。</li>
            <li><b>cap</b>：总分封顶分；(加权合计 + 加分) 超过 cap 时按 cap 计。</li>
            <li><b>grades</b>：等级下限与名称，必须从 0 分开始且不重复，按最终总分从高到低匹配。</li>
            <li><b>derived</b>：派生指标定义（可为空数组），如 <code>{"itemCode":"power_idx","offset":0,"components":[{"itemCode":"jump","factor":1}]}</code>，其 itemCode 也须在规则行与项目字典中存在，权重一并计入 1.0000。</li>
          </ul>
        </div>
      </section>

      <!-- 规则行 -->
      <section class="hc-card hc-card--padded">
        <div class="section-head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>评分区间</div>
            <h2>项目区间、分值与权重</h2>
          </div>
          <div class="section-head__side">
            <PageHelpTip
              label="区间权重说明"
              content="区间语义为左闭右开 [lower, upper)，无上界时上限留空；同一项目的权重在各区间必须一致（按占比换算：输入 0.20 即 20%）。"
            />
            <el-button v-if="editable" type="primary" plain :icon="Plus" @click="addRow">添加规则行</el-button>
          </div>
        </div>

        <div class="weight-bar">
          <span class="weight-bar__label">实时权重速览（按项目去重后求和）</span>
          <template v-if="weightSummaries.length">
            <span
              v-for="summary in weightSummaries"
              :key="summary.groupCode"
              class="weight-chip"
              :class="summary.valid ? 'weight-chip--ok' : 'weight-chip--bad'"
            >
              分组 {{ summary.groupCode }} · {{ summary.itemCount }} 项 · 合计占比 <b class="mono">{{ summary.percentText }}</b>
              <small class="mono">（{{ summary.text }}）</small>
              <i v-if="summary.valid" class="weight-chip__icon"><el-icon><CircleCheck /></el-icon></i><i v-else>≠ 100%</i>
            </span>
          </template>
          <span v-else class="muted">尚未填写有效分组与项目</span>
          <span class="weight-bar__hint">最终校验以服务端为准</span>
        </div>

        <div v-if="rows.length === 0" class="empty-rules">
          <p>还没有评分区间行。点击“添加规则行”开始配置，或在新建页载入 DEMO 示例。</p>
        </div>
        <div v-else class="rules-scroll">
          <table class="rules-table">
            <thead>
              <tr>
                <th>分组编码</th>
                <th>项目</th>
                <th>单位</th>
                <th>区间下限（含）</th>
                <th>区间上限（不含）</th>
                <th>得分</th>
                <th>权重（0–1）</th>
                <th v-if="editable">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, index) in pagedRows" :key="row._key">
                <td>
                  <el-input v-model="row.groupCode" :disabled="readonly" maxlength="30" placeholder="DEMO" style="width: 104px" />
                </td>
                <td>
                  <el-select v-model="row.itemCode" :disabled="readonly" filterable placeholder="选择项目" style="width: 210px" @change="onItemChange(row)">
                    <el-option
                      v-for="item in itemOptions"
                      :key="item.code"
                      :label="`${item.name}（${item.code}）`"
                      :value="item.code"
                    />
                  </el-select>
                </td>
                <td><span class="unit-pill mono">{{ row.unit || '—' }}</span></td>
                <td>
                  <el-input-number
                    v-model="row.lower"
                    :disabled="readonly"
                    :controls="false"
                    :precision="2"
                    :step="0.5"
                    :min="0"
                    class="cell-num"
                    placeholder="0"
                  />
                </td>
                <td>
                  <div class="upper-cell">
                    <el-input-number
                      v-model="row.upper"
                      :disabled="readonly"
                      :controls="false"
                      :precision="2"
                      :step="0.5"
                      class="cell-num"
                      placeholder="无上界"
                    />
                    <button
                      v-if="editable && row.upper !== undefined && row.upper !== null"
                      type="button"
                      class="upper-clear"
                      title="设为无上界"
                      @click="row.upper = undefined"
                    >无上界</button>
                  </div>
                </td>
                <td>
                  <el-input-number
                    v-model="row.points"
                    :disabled="readonly"
                    :controls="false"
                    :precision="2"
                    :min="0"
                    :max="100"
                    :step="5"
                    class="cell-num"
                  />
                </td>
                <td>
                  <div class="weight-input-cell">
                    <el-input-number
                      v-model="row.weight"
                      :disabled="readonly"
                      :controls="false"
                      :precision="4"
                      :min="0.0001"
                      :max="1"
                      :step="0.05"
                      class="cell-num"
                    />
                    <span class="weight-input-cell__percent mono">= {{ formatWeightPercent(row.weight) }}</span>
                  </div>
                </td>
                <td v-if="editable">
                  <el-button link type="danger" :disabled="readonly" @click="removeRow(rulePageBase + index)">删除</el-button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="rows.length > RULE_PAGE_SIZES[0]" class="pagination-bar rules-pager">
          <el-pagination
            v-model:current-page="rulePage"
            v-model:page-size="rulePageSize"
            :page-sizes="RULE_PAGE_SIZES"
            :total="rows.length"
            :pager-count="5"
            background
            layout="total, sizes, prev, pager, next, jumper"
          />
        </div>
        <p class="table-note">
          示例：50 米跑 8.0 秒命中 <code>[8.0, 9.0)</code> 得 80 分，205 厘米命中 <code>[200, +∞)</code> 得 90 分；总分 80×0.40 + 90×0.60 = 86.0（即 80×40% + 90×60% = 86.0）。
        </p>
      </section>

      <!-- 校验结果 -->
      <section class="hc-card hc-card--padded">
        <div class="section-head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>发布前校验</div>
            <h2>区间、权重与样例校验结果</h2>
          </div>
          <div class="section-head__side">
            <PageHelpTip
              label="校验说明"
              content="校验由服务端基于已保存规则执行：连续覆盖、无重叠无空档、每段至少一个两位小数样例唯一命中、权重合计 1.0000、正式配置完整。"
            />
            <span v-if="validation" class="validation-state" :class="validation.valid ? 'validation-state--ok' : 'validation-state--bad'">
              <el-icon><component :is="validation.valid ? Check : CircleClose" /></el-icon>
              {{ validation.valid ? '校验通过' : `校验未通过（${validation.issues.length} 项问题）` }}
            </span>
          </div>
        </div>

        <div v-if="!validation" class="validation-placeholder">
          <template v-if="editable">尚未运行校验。请点击右上角“保存并校验”，或在启用时由系统自动校验；只有全部通过才允许启用。</template>
          <template v-else>该版本已启用（启用前已通过校验）。</template>
        </div>

        <template v-else>
          <div v-if="validation.issues.length" ref="issueListRef" class="issue-list" tabindex="-1" aria-label="校验问题列表（共 {{ validation.issues.length }} 项）">
            <div v-for="(issue, i) in validation.issues" :key="i" class="issue-item">
              <span class="issue-item__code mono">{{ issue.code }}</span>
              <div>
                <strong>{{ issue.message }}</strong>
                <small v-if="issue.groupCode || issue.itemCode">分组 {{ issue.groupCode || '—' }} · 项目 {{ issue.itemCode || '—' }}</small>
              </div>
            </div>
          </div>

          <div class="weight-checks">
            <span
              v-for="sum in validation.weightSums"
              :key="sum.groupCode"
              class="weight-chip"
              :class="sum.valid ? 'weight-chip--ok' : 'weight-chip--bad'"
            >
              分组 {{ sum.groupCode }} 权重合计 <b class="mono">{{ Number(sum.totalWeight).toFixed(4) }}</b>
              <i v-if="sum.valid" class="weight-chip__icon"><el-icon><CircleCheck /></el-icon></i><i v-else>≠ 1.0000</i>
            </span>
          </div>

          <div v-if="validation.samples.length" class="samples-block">
            <h4>区间样例校验（{{ validation.samples.length }} 条）</h4>
            <div class="table-shell">
              <el-table :data="validation.samples" size="small" style="width: 100%">
                <el-table-column prop="groupCode" label="分组" width="100" />
                <el-table-column prop="itemCode" label="项目" width="110" />
                <el-table-column label="样例原始值" width="120" align="right">
                  <template #default="{ row }"><span class="mono">{{ trimNumber(row.value, 2) }}</span></template>
                </el-table-column>
                <el-table-column label="期望得分" width="100" align="right">
                  <template #default="{ row }"><span class="num">{{ trimNumber(row.expectedPoints, 2) }}</span></template>
                </el-table-column>
                <el-table-column label="结果" width="90">
                  <template #default="{ row }">
                    <StatusTag :status="row.passed ? 'APPROVED' : 'REJECTED'" :label="row.passed ? '通过' : '未通过'" />
                  </template>
                </el-table-column>
                <el-table-column prop="note" label="说明" min-width="260" show-overflow-tooltip />
              </el-table>
            </div>
          </div>
        </template>
      </section>
    </template>
  </div>
</template>

<style scoped>
.eyebrow__line {
  width: 22px;
  height: 2px;
  background: var(--color-primary);
  border-radius: var(--radius-xl);
}

.status-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 16px;
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-border);
  background: var(--color-bg-surface);
}

.status-banner--draft {
  background: var(--color-warning-soft);
  border-color: var(--color-warning-border);
}

.status-banner--enabled {
  background: var(--color-primary-soft);
  border-color: var(--color-primary-border);
}

.status-banner__left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.status-banner__left strong {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  font-family: var(--font-mono);
}

.status-banner__hint {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.55;
}

.action-error {
  padding: 12px 15px;
  border-radius: var(--radius-xl);
  background: var(--color-danger-soft);
  border: 1px solid var(--color-danger-border);
  color: var(--color-danger);
  font-size: var(--text-sm);
  line-height: 1.65;
}

.action-error ul {
  margin: 5px 0 0;
  padding-left: 18px;
  font-size: var(--text-xs);
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 18px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.field--full {
  grid-column: 1 / -1;
}

.field > span {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.field > span em {
  color: var(--color-danger);
  font-style: normal;
}

.readonly-box {
  min-height: 34px;
  display: flex;
  align-items: center;
  padding: 6px 12px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.demo-switch {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 5px 0;
}

.demo-switch small {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  line-height: 1.55;
}

.demo-note {
  margin-top: 16px;
  padding: 12px 14px;
  border-radius: var(--radius-xl);
  background: var(--color-warning-soft);
  border: 1px solid var(--color-warning-border);
  color: var(--color-warning);
}

.demo-note strong {
  font-size: var(--text-xs);
}

.demo-note p {
  margin-top: 3px;
  font-size: var(--text-xs);
  line-height: 1.65;
}

.formal-box {
  margin-top: 16px;
  padding: 14px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
}

.formal-box__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.formal-box__head strong {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
}

.formal-box__head p {
  margin-top: 2px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.6;
}

.formal-box__head code,
.formal-help code,
.table-note code,
.section-head code {
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  padding: 1px 5px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
}

.formal-textarea :deep(.el-textarea__inner) {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  line-height: 1.65;
}

.formal-help {
  margin: 10px 0 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--text-2xs);
  line-height: 1.65;
  color: var(--color-text-tertiary);
}

.formal-help b {
  color: var(--color-text-secondary);
}

.weight-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 10px 12px;
  margin-bottom: 12px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
}

.weight-bar__label {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.weight-bar__hint {
  margin-left: auto;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.weight-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  border-radius: var(--radius-xl);
  font-size: var(--text-2xs);
  font-weight: 600;
  border: 1px solid transparent;
}

.weight-chip b {
  font-size: var(--text-xs);
}

.weight-chip i {
  display: inline-flex;
  align-items: center;
  font-style: normal;
  font-weight: 500;
  font-size: var(--text-sm);
}

.weight-chip--ok {
  background: var(--color-success-soft);
  color: var(--color-success);
  border-color: var(--color-success-border);
}

.weight-chip--bad {
  background: var(--color-danger-soft);
  color: var(--color-danger);
  border-color: var(--color-danger-border);
}

.empty-rules {
  padding: 26px 18px;
  text-align: center;
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-border);
  background: var(--color-bg-muted);
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
}

.rules-scroll {
  overflow-x: auto;
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-border);
}

.rules-table {
  width: 100%;
  min-width: 920px;
  border-collapse: collapse;
  background: var(--color-bg-surface);
}

.rules-table th {
  text-align: left;
  padding: 9px 10px;
  background: var(--color-bg-muted);
  border-bottom: 1px solid var(--color-border);
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--color-text-secondary);
  white-space: nowrap;
}

.rules-table td {
  padding: 8px 10px;
  border-bottom: 1px solid var(--color-bg-muted);
  vertical-align: middle;
}

.rules-table tr:last-child td {
  border-bottom: none;
}

.unit-pill {
  display: inline-flex;
  padding: 2px 8px;
  border-radius: var(--radius-xl);
  background: var(--color-primary-soft);
  color: var(--color-primary-hover);
  font-size: var(--text-2xs);
  font-weight: 600;
}

.cell-num {
  width: 108px;
}

.cell-num :deep(.el-input__inner) {
  text-align: right;
  font-family: var(--font-mono);
  font-size: var(--text-xs);
}

.weight-input-cell {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.weight-input-cell__percent {
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  text-align: right;
}

.upper-cell {
  display: flex;
  align-items: center;
  gap: 5px;
}

.upper-clear {
  flex: none;
  border: none;
  background: transparent;
  padding: 2px 4px;
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--color-primary);
  cursor: pointer;
  white-space: nowrap;
}

.upper-clear:hover {
  color: var(--color-danger);
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 14px;
  max-width: 100%;
  overflow-x: auto;
}

.pagination-bar :deep(.el-pagination) {
  flex-wrap: wrap;
  row-gap: 8px;
  width: fit-content;
  margin-left: auto;
}

.table-note {
  margin-top: 11px;
  font-size: var(--text-2xs);
  line-height: 1.65;
  color: var(--color-text-tertiary);
}

.validation-state {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  padding: 5px 12px;
  border-radius: var(--radius-xl);
  font-size: var(--text-xs);
  font-weight: 600;
}

.validation-state--ok {
  background: var(--color-success-soft);
  color: var(--color-success);
  border: 1px solid var(--color-success-border);
}

.validation-state--bad {
  background: var(--color-danger-soft);
  color: var(--color-danger);
  border: 1px solid var(--color-danger-border);
}

.validation-placeholder {
  padding: 16px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
  line-height: 1.65;
}

.issue-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 14px;
}

.issue-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--radius-xl);
  background: var(--color-danger-soft);
  border: 1px solid var(--color-danger-border);
}

.issue-item__code {
  flex: none;
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--color-danger);
  background: var(--color-danger-soft);
  padding: 2px 6px;
  border-radius: var(--radius-md);
}

.issue-item div {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.issue-item strong {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-danger);
  line-height: 1.55;
}

.issue-item small {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.weight-checks {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-bottom: 14px;
}

.samples-block h4 {
  margin: 0 0 9px;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}

@media (max-width: 760px) {
  .form-grid {
    grid-template-columns: 1fr;
  }
  .weight-bar__hint {
    margin-left: 0;
    width: 100%;
  }
}
</style>
