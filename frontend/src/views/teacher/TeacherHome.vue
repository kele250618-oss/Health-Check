<script setup lang="ts">
import { computed, onMounted, reactive, ref, type Component } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import {
  ArrowRight,
  Calendar,
  ChatLineSquare,
  CircleCheck,
  Collection,
  DataAnalysis,
  DocumentChecked,
  Download,
  FirstAidKit,
  Notebook,
  Plus,
  RefreshRight,
  Select,
  UserFilled,
  Warning,
} from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import MetricCard from '@/components/MetricCard.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import DemoBadge from '@/components/DemoBadge.vue'
import { fetchDashboard } from '@/api/auth'
import { getClassMembers, listAccessibleClasses, listRuleSets } from '@/api/admin'
import { createBatch, listBatchScoreAppeals, listBatches } from '@/api/teacher'
import { listTeacherPrescriptions } from '@/api/ext'
import { listTeacherReviews } from '@/api/growth'
import { ApiError } from '@/api/http'
import type { BatchSummary, ClassMembersResponse, ClassView, MemberView, RuleSetSummary } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime, formatScore } from '@/utils/format'

const auth = useAuthStore()
const router = useRouter()

const loading = ref(true)
const loadError = ref('')
const metrics = ref<Record<string, number>>({})
const classes = ref<ClassView[]>([])
const batches = ref<BatchSummary[]>([])
const ruleSets = ref<RuleSetSummary[]>([])

const pendingBatches = computed(() => batches.value.filter((b) => b.stats.scoredCount + b.stats.reviewedCount > 0))
const latestBatches = computed(() => batches.value.slice(0, 6))

// ---------- 待办聚合 ----------
type TodoKey = 'exemptions' | 'appeals' | 'prescriptions' | 'reviews'
interface TodoItem {
  key: TodoKey
  title: string
  hint: string
  count: number
  to: string
  icon: Component
  tone: 'danger' | 'warning' | 'primary' | 'info'
}

const todoLoading = ref(false)
const todoPartialFailure = ref(false)
const todoCounts = reactive<Record<TodoKey, number>>({
  exemptions: 0,
  appeals: 0,
  prescriptions: 0,
  reviews: 0,
})
const todoLinks = reactive<Record<TodoKey, string>>({
  exemptions: '/teacher',
  appeals: '/teacher',
  prescriptions: '/teacher/ext/prescriptions',
  reviews: '/teacher/growth/reviews',
})
let todoRequestSeq = 0

const todoItems = computed<TodoItem[]>(() => [
  {
    key: 'exemptions',
    title: '待审免测',
    hint: '学生提交的免测申请待审核',
    count: todoCounts.exemptions,
    to: todoLinks.exemptions,
    icon: Warning,
    tone: 'danger',
  },
  {
    key: 'appeals',
    title: '待审申诉',
    hint: '成绩申诉待受理或驳回',
    count: todoCounts.appeals,
    to: todoLinks.appeals,
    icon: ChatLineSquare,
    tone: 'warning',
  },
  {
    key: 'prescriptions',
    title: '待复核处方',
    hint: '训练指南草案待复核',
    count: todoCounts.prescriptions,
    to: todoLinks.prescriptions,
    icon: FirstAidKit,
    tone: 'primary',
  },
  {
    key: 'reviews',
    title: '待复核周报',
    hint: '周报解释待复核',
    count: todoCounts.reviews,
    to: todoLinks.reviews,
    icon: Notebook,
    tone: 'info',
  },
])

/** 待审免测：优先取 dashboard 指标，缺失时按批次待审免测数兜底累加；链接优先指向有待审免测的批次。 */
function exemptionTodo(): { count: number; to: string } {
  const pendingBatch = batches.value.find((b) => b.stats.pendingExemptionCount > 0)
  const metric = metrics.value.pendingExemptions
  const count = typeof metric === 'number' && Number.isFinite(metric)
    ? metric
    : batches.value.reduce((sum, b) => sum + (b.stats.pendingExemptionCount || 0), 0)
  return {
    count,
    to: pendingBatch ? `/teacher/batches/${pendingBatch.id}?tab=exemptions` : '/teacher',
  }
}

/** 待审申诉：逐个授权批次拉取 PENDING 申诉；单批次失败只标记部分失败，不影响其他批次。 */
async function loadAppealsTodo(batchList: BatchSummary[]): Promise<{ count: number; to: string; failed: boolean }> {
  if (batchList.length === 0) return { count: 0, to: '/teacher', failed: false }
  const results = await Promise.allSettled(
    batchList.map((batch) => listBatchScoreAppeals(batch.id, { status: 'PENDING' })),
  )
  let count = 0
  let failed = false
  let targetBatchId: number | null = null
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      failed = true
      return
    }
    const rows = Array.isArray(result.value) ? result.value : []
    const pending = rows.filter((row) => !row.status || row.status === 'PENDING').length
    if (pending > 0 && targetBatchId === null) targetBatchId = batchList[index].id
    count += pending
  })
  return {
    count,
    to: targetBatchId !== null ? `/teacher/batches/${targetBatchId}?tab=appeals` : '/teacher',
    failed,
  }
}

/** 待复核处方：调用教师处方列表（仅待复核状态）。 */
async function loadPrescriptionsTodo(): Promise<{ count: number; failed: boolean }> {
  try {
    const rows = await listTeacherPrescriptions('PENDING_REVIEW')
    const list = Array.isArray(rows) ? rows : []
    return {
      count: list.filter((row) => !row.state || row.state === 'PENDING_REVIEW').length,
      failed: false,
    }
  } catch {
    return { count: 0, failed: true }
  }
}

/** 待复核周报：逐个授权班级拉取待复核周报；单班级失败只标记部分失败。 */
async function loadReviewsTodo(classList: ClassView[]): Promise<{ count: number; failed: boolean }> {
  if (classList.length === 0) return { count: 0, failed: false }
  const results = await Promise.allSettled(
    classList.map((cls) => listTeacherReviews(cls.id, 'PENDING_REVIEW')),
  )
  let count = 0
  let failed = false
  for (const result of results) {
    if (result.status === 'rejected') {
      failed = true
      continue
    }
    const rows = Array.isArray(result.value) ? result.value : []
    count += rows.filter((row) => !row.status || row.status === 'PENDING_REVIEW').length
  }
  return { count, failed }
}

async function loadTodos() {
  const seq = ++todoRequestSeq
  todoLoading.value = true
  todoPartialFailure.value = false
  try {
    const [exemptions, appeals, prescriptions, reviews] = await Promise.all([
      Promise.resolve(exemptionTodo()),
      loadAppealsTodo(batches.value),
      loadPrescriptionsTodo(),
      loadReviewsTodo(classes.value),
    ])
    if (seq !== todoRequestSeq) return
    todoCounts.exemptions = exemptions.count
    todoLinks.exemptions = exemptions.to
    todoCounts.appeals = appeals.count
    todoLinks.appeals = appeals.to
    todoCounts.prescriptions = prescriptions.count
    todoLinks.prescriptions = '/teacher/ext/prescriptions'
    todoCounts.reviews = reviews.count
    todoLinks.reviews = '/teacher/growth/reviews'
    todoPartialFailure.value = appeals.failed || prescriptions.failed || reviews.failed
  } catch {
    // 兜底：待办聚合异常不影响工作台主流程，仅提示部分失败并展示 0。
    if (seq === todoRequestSeq) {
      todoCounts.exemptions = 0
      todoCounts.appeals = 0
      todoCounts.prescriptions = 0
      todoCounts.reviews = 0
      todoPartialFailure.value = true
    }
  } finally {
    if (seq === todoRequestSeq) todoLoading.value = false
  }
}

async function loadAll() {
  loading.value = true
  loadError.value = ''
  // 使仍在途的旧待办请求失效，避免刷新后旧计数覆盖新结果。
  todoRequestSeq++
  try {
    const [dash, cls, bts, rules] = await Promise.all([
      fetchDashboard(),
      listAccessibleClasses(),
      listBatches(),
      listRuleSets(true),
    ])
    metrics.value = dash.metrics
    classes.value = cls
    batches.value = bts
    ruleSets.value = rules
  } catch (error) {
    loadError.value = error instanceof ApiError ? error.message : '工作台数据加载失败'
    todoLoading.value = false
  } finally {
    loading.value = false
  }
  // 待办聚合在主数据之后异步加载，不阻塞首屏，也不让单接口失败拖垮整页。
  if (!loadError.value) void loadTodos()
}

// ---------- 新建批次 ----------
const createVisible = ref(false)
const createSubmitting = ref(false)
const createError = ref('')
const createFormRef = ref<FormInstance>()
const createForm = reactive({
  classId: null as number | null,
  name: '',
  term: '2026-2027 学年第一学期',
  ruleSetId: null as number | null,
})
const createRules: FormRules = {
  classId: [{ required: true, message: '请选择授权班级', trigger: 'change' }],
  name: [{ required: true, message: '请输入批次名称', trigger: 'blur' }, { max: 100, message: '不能超过 100 个字符', trigger: 'blur' }],
  term: [{ required: true, message: '请输入学期', trigger: 'blur' }],
  ruleSetId: [{ required: true, message: '请选择评分规则版本', trigger: 'change' }],
}

const selectedRuleSet = computed(() => ruleSets.value.find((r) => r.id === createForm.ruleSetId) || null)
const selectedClass = computed(() => classes.value.find((c) => c.id === createForm.classId) || null)

function openCreate() {
  createError.value = ''
  createForm.classId = classes.value.length === 1 ? classes.value[0].id : null
  createForm.name = classes.value.length === 1 ? `${new Date().getFullYear()} 年秋季学期模拟体测` : ''
  createForm.term = '2026-2027 学年第一学期'
  const demoRule = ruleSets.value.find((r) => r.isDemo)
  createForm.ruleSetId = demoRule ? demoRule.id : ruleSets.value[0]?.id ?? null
  createFormRef.value?.clearValidate()
  createVisible.value = true
}

function onClassChange(classId: number) {
  const cls = classes.value.find((c) => c.id === classId)
  if (cls && !createForm.name) {
    createForm.name = `${cls.name} 体测`
  }
}

async function submitCreate() {
  if (createSubmitting.value) return
  createError.value = ''
  const valid = await createFormRef.value?.validate().catch(() => false)
  if (!valid || !createForm.classId || !createForm.ruleSetId) return
  createSubmitting.value = true
  try {
    const detail = await createBatch(createForm.classId, {
      name: createForm.name.trim(),
      term: createForm.term.trim(),
      ruleSetId: createForm.ruleSetId,
    })
    ElMessage.success(`批次「${detail.name}」已创建`)
    createVisible.value = false
    await router.push(`/teacher/batches/${detail.id}`)
  } catch (error) {
    if (error instanceof ApiError) {
      createError.value = error.message + (error.fieldErrors.length ? `：${error.fieldErrors.map((f) => f.message).join('；')}` : '')
    } else {
      createError.value = '创建批次失败，请稍后重试'
    }
  } finally {
    createSubmitting.value = false
  }
}

function batchStatsText(batch: BatchSummary): string {
  const s = batch.stats
  return `应测 ${s.expectedCount} · 已测 ${s.testedCount} · 免测 ${s.exemptCount} · 待补测 ${s.pendingMakeupCount}`
}

// ---------- 所授班级学生名单（用于信息登记） ----------
const rosterVisible = ref(false)
const rosterLoading = ref(false)
const rosterError = ref('')
const rosterClass = ref<ClassView | null>(null)
const rosterData = ref<ClassMembersResponse | null>(null)
const rosterStudents = computed<MemberView[]>(() =>
  (rosterData.value?.members || []).filter((m) => m.roleInClass === 'STUDENT'),
)

async function openRoster(cls: ClassView) {
  rosterClass.value = cls
  rosterData.value = null
  rosterError.value = ''
  rosterVisible.value = true
  rosterLoading.value = true
  try {
    rosterData.value = await getClassMembers(cls.id)
  } catch (error) {
    rosterError.value = error instanceof ApiError ? error.message : '学生名单加载失败'
  } finally {
    rosterLoading.value = false
  }
}

function downloadRoster() {
  if (!rosterClass.value || rosterStudents.value.length === 0) return
  const esc = (value: string) => `"${value.replace(/"/g, '""')}"`
  const header = ['序号', '学号', '姓名', '账号状态']
  const rows = rosterStudents.value.map((m, index) => [
    String(index + 1),
    m.login,
    m.displayName,
    m.userEnabled ? '启用' : '停用',
  ])
  const csv = '\ufeff' + [header, ...rows].map((cols) => cols.map(esc).join(',')).join('\r\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${rosterClass.value.name}-学生名单.csv`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

function retryRoster() {
  if (rosterClass.value) void openRoster(rosterClass.value)
}

onMounted(loadAll)
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="教师端 · 学生体育测试成绩登记"
      :title="`${auth.user?.displayName || '老师'}，今天从哪一批开始登记？`"
      description="仅展示您已获授权的班级与批次。先查看所授班级学生名单，再进入批次完成逐条录入或 CSV 导入，按“评分 → 生成报告 → 复核 → 发布”推进每一名学生的成绩。"
    >
      <template #actions>
        <el-button plain :icon="RefreshRight" :loading="loading" @click="loadAll">刷新</el-button>
        <el-button type="primary" :icon="Plus" @click="openCreate">新建体测批次</el-button>
      </template>
    </PageHeader>

    <StatePanel v-if="loading" type="loading" title="正在加载教学工作台" description="正在汇总授权班级、批次进度与待办事项。" />
    <StatePanel v-else-if="loadError" type="error" title="工作台加载失败" :description="loadError" @retry="loadAll" />

    <template v-else>
      <div class="metrics-grid">
        <MetricCard label="授权班级" :value="metrics.classes ?? classes.length" tone="primary" hint="仅可访问管理员已授权的班级" :to="''">
          <template #icon><el-icon><Collection /></el-icon></template>
        </MetricCard>
        <MetricCard label="负责批次" :value="metrics.batches ?? batches.length" tone="info" hint="您创建或负责的体测批次" :to="''">
          <template #icon><el-icon><Calendar /></el-icon></template>
        </MetricCard>
        <MetricCard label="待复核成绩" :value="metrics.scoredTests ?? 0" tone="accent" hint="已评分，等待教师预览报告并复核" :to="''">
          <template #icon><el-icon><DataAnalysis /></el-icon></template>
        </MetricCard>
        <MetricCard label="待发布成绩" :value="metrics.reviewedTests ?? 0" tone="purple" hint="已复核，等待发布给学生" :to="''">
          <template #icon><el-icon><CircleCheck /></el-icon></template>
        </MetricCard>
        <MetricCard label="待审核免测" :value="metrics.pendingExemptions ?? 0" tone="danger" hint="学生提交的免测申请待处理" :to="''">
          <template #icon><el-icon><Warning /></el-icon></template>
        </MetricCard>
        <MetricCard label="当前已发布" :value="metrics.publishedTests ?? 0" tone="neutral" hint="各批次当前生效的已发布记录" :to="''">
          <template #icon><el-icon><DocumentChecked /></el-icon></template>
        </MetricCard>
      </div>

      <section class="hc-card todo-panel" aria-labelledby="todo-panel-title">
        <div class="section-head todo-panel__head">
          <div>
            <h2 id="todo-panel-title">待办聚合</h2>
          </div>
          <div class="section-head__side">
            <PageHelpTip
              label="待办说明"
              content="汇总当前授权范围内的待处理事项，点击卡片直达对应处理页；单类待办加载失败不影响其他待办与页面主流程。"
            />
            <span v-if="todoPartialFailure" class="todo-partial" role="status">
              <el-icon><Warning /></el-icon>
              部分待办加载失败，可点击刷新重试
            </span>
          </div>
        </div>

        <StatePanel
          v-if="todoLoading"
          type="loading"
          compact
          title="正在汇总待办"
          description="正在统计待审免测、待审申诉、待复核处方与待复核周报。"
        />

        <div v-else class="todo-grid">
          <button
            v-for="item in todoItems"
            :key="item.key"
            type="button"
            class="todo-item"
            :class="`todo-item--${item.tone}`"
            :data-todo="item.key"
            :aria-label="`${item.title} ${item.count} 条，去处理`"
            @click="router.push(item.to)"
          >
            <span class="todo-item__icon" aria-hidden="true">
              <el-icon><component :is="item.icon" /></el-icon>
            </span>
            <span class="todo-item__body">
              <span class="todo-item__title">{{ item.title }}</span>
              <span class="todo-item__hint">{{ item.hint }}</span>
            </span>
            <span class="todo-item__count num">{{ item.count }}</span>
            <span class="todo-item__go">去处理<el-icon><ArrowRight /></el-icon></span>
          </button>
        </div>
      </section>

      <div class="home-grid">
        <section class="hc-card batch-panel">
          <div class="section-head">
            <div>
              <h2>学生体育测试成绩登记批次</h2>
              <p>共 {{ batches.length }} 个批次。</p>
            </div>
            <div class="section-head__side">
              <PageHelpTip
                label="批次说明"
                content="点击进入批次工作台，完成学生名单核对、逐条录入、CSV 导入、评分与免测审核。"
              />
              <el-button v-if="batches.length" type="primary" plain :icon="Plus" @click="openCreate">新建批次</el-button>
            </div>
          </div>

          <StatePanel
            v-if="batches.length === 0"
            type="empty"
            title="还没有体测批次"
            description="选择已授权班级与已启用的规则版本，创建第一个体测批次后即可开始录入。"
          >
            <el-button type="primary" :icon="Plus" @click="openCreate">新建体测批次</el-button>
          </StatePanel>

          <div v-else class="batch-list">
            <article v-for="batch in latestBatches" :key="batch.id" class="batch-row">
              <div class="batch-row__main">
                <div class="batch-row__tags">
                  <StatusTag :status="batch.status" />
                  <DemoBadge v-if="batch.isDemo" small />
                  <span v-if="batch.stats.pendingExemptionCount > 0" class="batch-row__todo">
                    {{ batch.stats.pendingExemptionCount }} 条免测待审核
                  </span>
                </div>
                <h3>{{ batch.name }}</h3>
                <p>{{ batch.term }} · {{ batch.className }} · {{ batch.ruleSetCode }} v{{ batch.ruleSetVersion }}</p>
                <div class="batch-row__stats">
                  <span><b>{{ batch.stats.expectedCount }}</b> 应测</span>
                  <span><b>{{ batch.stats.testedCount }}</b> 已测</span>
                  <span><b>{{ batch.stats.exemptCount }}</b> 免测</span>
                  <span :class="{ 'is-warn': batch.stats.pendingMakeupCount > 0 }"><b>{{ batch.stats.pendingMakeupCount }}</b> 待补测</span>
                </div>
              </div>
              <div class="batch-row__progress">
                <div class="progress-bar" role="progressbar" aria-label="已测完成率" aria-valuemin="0" aria-valuemax="100"
                  :aria-valuenow="batch.stats.expectedCount > 0 ? Math.round((batch.stats.testedCount / batch.stats.expectedCount) * 100) : 0">
                  <span class="progress-bar__fill"
                    :style="{ width: (batch.stats.expectedCount > 0 ? Math.min(100, (batch.stats.testedCount / batch.stats.expectedCount) * 100) : 0) + '%' }"></span>
                </div>
                <div class="progress-bar__meta">
                  <span class="num">{{ batch.stats.expectedCount > 0 ? Math.round((batch.stats.testedCount / batch.stats.expectedCount) * 100) : 0 }}%</span>
                  <small>已测完成率</small>
                </div>
              </div>
              <div class="batch-row__side">
                <el-button plain :icon="DataAnalysis" @click="router.push(`/teacher/batches/${batch.id}/analytics`)">
                  分析看板
                </el-button>
                <el-button type="primary" @click="router.push(`/teacher/batches/${batch.id}`)">
                  进入成绩登记<el-icon class="el-icon--right"><ArrowRight /></el-icon>
                </el-button>
              </div>
            </article>
          </div>
        </section>

        <aside class="side-col">
          <section class="hc-card side-card">
            <div class="section-head">
              <div>
                <h3>成绩处理流程</h3>
              </div>
              <div class="section-head__side">
                <PageHelpTip
                  label="流程说明"
                  content="每一步均写入审计日志，发布前可追溯。"
                />
              </div>
            </div>
            <ol class="flow">
              <li>
                <span class="flow__num">1</span>
                <div><strong>录入或导入</strong><small>逐条录入、CSV 预检后确认，缺项保留草稿。</small></div>
              </li>
              <li>
                <span class="flow__num">2</span>
                <div><strong>计算评分</strong><small>命中区间 → 得分 × 权重 → 汇总后舍入到一位小数。</small></div>
              </li>
              <li>
                <span class="flow__num">3</span>
                <div><strong>生成预览报告</strong><small>模型失败自动回退固定模板，不阻塞成绩流程。</small></div>
              </li>
              <li>
                <span class="flow__num">4</span>
                <div><strong>复核并发布</strong><small>教师预览确认后发布；更正通过新修订生效。</small></div>
              </li>
            </ol>
          </section>

          <section class="hc-card side-card">
            <div class="section-head">
              <div>
                <h3>已授权班级</h3>
              </div>
              <div class="section-head__side">
                <PageHelpTip
                  label="授权说明"
                  content="未授权班级的所有接口均会返回 403。"
                />
              </div>
            </div>
            <div v-if="classes.length === 0" class="side-empty">
              <el-icon><Warning /></el-icon>
              <span>尚未获得任何班级授权，请联系管理员在“班级与授权”中配置。</span>
            </div>
            <ul v-else class="class-list">
              <li v-for="cls in classes" :key="cls.id">
                <span class="class-list__icon"><el-icon><UserFilled /></el-icon></span>
                <div>
                  <strong>{{ cls.name }}</strong>
                  <small>{{ cls.academicYear }} · {{ cls.studentCount }} 名学生 · 分组 {{ cls.groupCode }}</small>
                </div>
                <el-button text size="small" :icon="Download" @click="openRoster(cls)">查看名单</el-button>
              </li>
            </ul>
          </section>

          <div class="demo-strip">
            <el-icon><Select /></el-icon>
            <span>演示批次与演示规则在所有页面均标记“模拟数据”，不可转为正式批次。</span>
          </div>
        </aside>
      </div>
    </template>

    <el-dialog v-model="createVisible" title="新建体测批次" width="min(560px, 94vw)" destroy-on-close>
      <div v-if="createError" class="dialog-error" role="alert">{{ createError }}</div>
      <el-form ref="createFormRef" :model="createForm" :rules="createRules" label-position="right" label-width="112px">
        <el-form-item label="授权班级" prop="classId">
          <el-select v-model="createForm.classId" fit-input-width placeholder="请选择已授权班级" style="width: 100%" @change="onClassChange">
            <el-option class="create-form__option" v-for="cls in classes" :key="cls.id" :label="`${cls.name}（${cls.studentCount} 人）`" :value="cls.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="批次名称" prop="name">
          <el-input v-model="createForm.name" maxlength="100" placeholder="例如：2026 年秋季学期模拟体测" />
        </el-form-item>
        <el-form-item label="学期" prop="term">
          <el-input v-model="createForm.term" maxlength="40" placeholder="例如：2026-2027 学年第一学期" />
        </el-form-item>
        <el-form-item label="评分规则版本" prop="ruleSetId">
          <el-select v-model="createForm.ruleSetId" fit-input-width placeholder="选择已启用的规则版本" style="width: 100%">
            <el-option class="create-form__option"
              v-for="rule in ruleSets"
              :key="rule.id"
              :label="`${rule.name} · ${rule.code} v${rule.version}${rule.isDemo ? '（模拟数据）' : ''}`"
              :value="rule.id"
            />
          </el-select>
        </el-form-item>
        <div v-if="selectedRuleSet" class="rule-preview" :class="{ 'rule-preview--demo': selectedRuleSet.isDemo }">
          <div class="rule-preview__head">
            <strong>{{ selectedRuleSet.isDemo ? '模拟数据批次（DEMO）' : '正式批次（FORMAL）' }}</strong>
            <DemoBadge v-if="selectedRuleSet.isDemo" small />
          </div>
          <p v-if="selectedRuleSet.isDemo">
            使用演示规则创建的批次将永久标记为模拟数据，不能转为正式批次，也不能作为正式评分依据。
          </p>
          <p v-else>
            正式批次要求规则版本已通过封顶、加分、等级、派生指标与权重样例校验；缺少配置将禁止创建或发布。
          </p>
          <small v-if="selectedClass">班级分组：{{ selectedClass.groupCode }} · 应测学生 {{ selectedClass.studentCount - 0 }} 人（免测审核通过者不计入应测）</small>
        </div>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="createSubmitting" @click="submitCreate">创建并进入批次</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="rosterVisible" :title="`${rosterClass?.name || ''} · 学生名单`" width="min(640px, 94vw)" destroy-on-close>
      <p class="roster-hint">仅显示您所授班级的学生名单，用于体测信息登记核对；不提供体测指标编辑。</p>
      <StatePanel v-if="rosterLoading" type="loading" compact title="正在加载学生名单" description="正在读取该班学生信息。" />
      <StatePanel v-else-if="rosterError" type="error" compact title="学生名单加载失败" :description="rosterError" @retry="retryRoster" />
      <div v-else-if="rosterStudents.length === 0" class="roster-empty">该班级暂未分配学生。</div>
      <el-table v-else :data="rosterStudents" size="small" max-height="360" border>
        <el-table-column type="index" label="序号" width="64" />
        <el-table-column prop="login" label="学号" min-width="130" show-overflow-tooltip />
        <el-table-column prop="displayName" label="姓名" min-width="110" show-overflow-tooltip />
        <el-table-column label="账号状态" width="90">
          <template #default="{ row }">
            <el-tag :type="row.userEnabled ? 'success' : 'info'" size="small">{{ row.userEnabled ? '启用' : '停用' }}</el-tag>
          </template>
        </el-table-column>
      </el-table>
      <template #footer>
        <el-button @click="rosterVisible = false">关闭</el-button>
        <el-button type="primary" :icon="Download" :disabled="rosterStudents.length === 0 || rosterLoading" @click="downloadRoster">
          导出学生名单 CSV
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.create-form__option {
  height: auto;
  padding-block: var(--space-2);
  line-height: 1.5;
  white-space: normal;
  overflow-wrap: anywhere;
}

/* 主数据区：授权班级作为视觉重心，其余指标紧凑排列 */
.metrics-grid {
  display: grid;
  grid-template-columns: 1.5fr repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.metrics-grid :deep(.metric) {
  min-height: 124px;
  padding: 16px;
}

.metrics-grid :deep(.metric__value) {
  font-size: var(--text-2xl);
}

.todo-panel {
  padding: 20px 24px;
}

.todo-panel__head {
  flex-wrap: wrap;
  align-items: center;
}

.todo-partial {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  background: var(--color-warning-soft);
  border: 1px solid var(--color-warning-border);
  color: var(--color-warning);
  font-size: var(--text-xs);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.todo-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.todo-item {
  --todo-color: var(--color-primary);
  --todo-soft: var(--color-primary-soft);
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 13px 14px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  color: var(--color-text-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color var(--motion-fast), background-color var(--motion-fast);
}

.todo-item:hover {
  border-color: var(--color-border-strong);
  background: var(--color-bg-hover);
}

.todo-item:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
}

.todo-item--danger {
  --todo-color: var(--color-danger);
  --todo-soft: var(--color-danger-soft);
}

.todo-item--warning {
  --todo-color: var(--color-warning);
  --todo-soft: var(--color-warning-soft);
}

.todo-item--info {
  --todo-color: var(--color-info);
  --todo-soft: var(--color-info-soft);
}

.todo-item__icon {
  flex: none;
  width: 34px;
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-md);
  background: var(--todo-soft);
  color: var(--todo-color);
  font-size: var(--text-md);
}

.todo-item__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.todo-item__title {
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: 1.4;
  color: var(--color-text-primary);
}

.todo-item__hint {
  font-size: var(--text-2xs);
  line-height: 1.5;
  color: var(--color-text-tertiary);
  overflow-wrap: anywhere;
}

.todo-item__count {
  flex: none;
  font-family: var(--font-mono);
  font-size: var(--text-2xl);
  font-weight: 600;
  line-height: 1;
  color: var(--todo-color);
}

.todo-item__go {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 1px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  white-space: nowrap;
}

.todo-item:hover .todo-item__go {
  color: var(--color-primary);
}

.home-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.75fr) minmax(300px, 0.85fr);
  gap: 18px;
  align-items: start;
}

.batch-panel {
  padding: 22px 24px;
}

.batch-list {
  display: flex;
  flex-direction: column;
}

.batch-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 20px;
  padding: 16px 4px;
  border-bottom: 1px solid var(--color-border);
}

.batch-row:last-child {
  border-bottom: none;
  padding-bottom: 2px;
}

.batch-row__tags {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  margin-bottom: 6px;
}

.batch-row__todo {
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--color-danger);
  background: var(--color-danger-soft);
  padding: 2px 8px;
  border-radius: var(--radius-xl);
}

.batch-row h3 {
  font-size: var(--text-md);
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--color-text-primary);
}

.batch-row p {
  margin-top: 3px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.55;
}

.batch-row__stats {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
  margin-top: 9px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.batch-row__stats b {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  margin-right: 2px;
}

.batch-row__stats .is-warn b {
  color: var(--color-warning);
}

.batch-row__progress {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 120px;
}

.progress-bar {
  height: 6px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-hover);
  overflow: hidden;
}

.progress-bar__fill {
  display: block;
  height: 100%;
  background: var(--color-primary);
}

.progress-bar__meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
}

.progress-bar__meta .num {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-primary);
}

.progress-bar__meta small {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.batch-row__side {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.side-col {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.side-card {
  padding: 20px 20px 18px;
}

.flow {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.flow li {
  display: flex;
  gap: 11px;
  align-items: flex-start;
}

.flow__num {
  flex: none;
  width: 26px;
  height: 26px;
  border-radius: var(--radius-xl);
  background: var(--color-primary-soft);
  color: var(--color-primary-hover);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  font-weight: 600;
}

.flow div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.flow strong {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
}

.flow small {
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-text-tertiary);
}

.side-empty {
  display: flex;
  gap: 8px;
  padding: 12px;
  border-radius: var(--radius-xl);
  background: var(--color-warning-soft);
  color: var(--color-warning);
  font-size: var(--text-xs);
  line-height: 1.65;
}

.class-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.class-list li {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 10px 12px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
}

.class-list li > div {
  flex: 1;
  min-width: 0;
}

.class-list li :deep(.el-button) {
  flex: none;
  padding: 0 2px;
}

.roster-hint {
  margin: -4px 0 12px;
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-text-tertiary);
}

.roster-empty {
  padding: 28px 16px;
  text-align: center;
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
  background: var(--color-bg-muted);
  border-radius: var(--radius-xl);
}

.class-list__icon {
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-xl);
  background: var(--color-primary-soft);
  color: var(--color-primary-hover);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.class-list div {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.class-list strong {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  line-height: 1.5;
}

.class-list small {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.dialog-error {
  margin-bottom: 14px;
  padding: 10px 12px;
  border-radius: var(--radius-xl);
  background: var(--color-danger-soft);
  border: 1px solid var(--color-danger-border);
  color: var(--color-danger);
  font-size: var(--text-sm);
  line-height: 1.6;
}

.rule-preview {
  margin-top: 4px;
  padding: 12px 14px;
  border-radius: var(--radius-xl);
  background: var(--color-primary-soft);
  border: 1px solid var(--color-primary-border);
  color: var(--color-primary-hover);
}

.rule-preview--demo {
  background: var(--color-warning-soft);
  border-color: var(--color-warning-border);
  color: var(--color-warning);
}

.rule-preview__head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.rule-preview__head strong {
  font-size: var(--text-sm);
}

.rule-preview p {
  font-size: var(--text-xs);
  line-height: 1.65;
}

.rule-preview small {
  display: block;
  margin-top: 6px;
  font-size: var(--text-2xs);
  opacity: 0.75;
}

@media (max-width: 1300px) {
  .metrics-grid {
    grid-template-columns: 1.4fr repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 1020px) {
  .home-grid {
    grid-template-columns: 1fr;
  }
  .todo-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 700px) {
  .metrics-grid {
    grid-template-columns: 1fr;
  }
  .todo-panel {
    padding: 18px 16px;
  }
  .todo-panel__head {
    align-items: flex-start;
  }
  .todo-grid {
    grid-template-columns: 1fr;
  }
  .batch-row {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 12px;
  }
  .batch-row__progress {
    display: none;
  }
  .batch-row__side {
    grid-column: 1 / -1;
    justify-content: flex-start;
  }
}
</style>
