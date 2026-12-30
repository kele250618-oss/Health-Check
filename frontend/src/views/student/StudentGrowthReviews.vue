<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowLeft, RefreshRight } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import StatePanel from '@/components/StatePanel.vue'
import { ApiError } from '@/api/http'
import { generateWeeklyReview, getWeeklyReview, listReviewHistory, revokeReview } from '@/api/growth'
import type { ReviewView, WeeklyResponse } from '@/api/growth'
import { formatDateTime, formatSigned } from '@/utils/format'
import { GROWTH_STATUS_TONE, mondayOf, outcomeLabel, todayIso } from '@/utils/growth'

const router = useRouter()
const pickedDate = ref(todayIso())
const weekStart = computed(() => mondayOf(pickedDate.value))

const loading = ref(true)
const error = ref('')
const errorCode = ref('')
const weekly = ref<WeeklyResponse | null>(null)
const history = ref<ReviewView[]>([])
const generating = ref(false)
const revoking = ref(false)

async function load() {
  loading.value = true
  error.value = ''
  errorCode.value = ''
  try {
    weekly.value = await getWeeklyReview(weekStart.value)
    history.value = await listReviewHistory()
  } catch (e) {
    weekly.value = null
    if (e instanceof ApiError) {
      error.value = e.message
      errorCode.value = e.code
    } else {
      error.value = '周报数据加载失败，请稍后重试'
    }
  } finally {
    loading.value = false
  }
}

async function onGenerate() {
  if (!weekly.value || generating.value) return
  generating.value = true
  try {
    const res = await generateWeeklyReview({ weekStart: weekly.value.weekStart })
    weekly.value = res
    history.value = await listReviewHistory()
    if (res.reviewStatus === 'PENDING_REVIEW') {
      ElMessage.success('周报解释已生成，等待教师复核；复核通过前不展示解释内容')
    } else if (res.reviewStatus === 'APPROVED') {
      ElMessage.info('相同数据版本已有复核通过的周报，直接返回原结果')
    }
  } catch (e) {
    ElMessage.error(e instanceof ApiError ? e.message : '生成周报失败，请稍后重试')
  } finally {
    generating.value = false
  }
}

async function onRevoke() {
  if (!weekly.value?.reviewId || revoking.value) return
  try {
    await ElMessageBox.confirm('撤回后解释内容立即隐藏，同一数据版本不能再次生成；如数据有变化可重新生成新的周报。', '撤回本周周报', {
      confirmButtonText: '确认撤回',
      cancelButtonText: '取消',
      type: 'warning',
    })
  } catch {
    return
  }
  revoking.value = true
  try {
    await revokeReview(weekly.value.reviewId)
    ElMessage.success('已撤回周报')
    await load()
  } catch (e) {
    ElMessage.error(e instanceof ApiError ? e.message : '撤回失败，请稍后重试')
  } finally {
    revoking.value = false
  }
}

function statusTone(status: string | null | undefined): 'success' | 'warning' | 'info' | 'danger' {
  const tone = GROWTH_STATUS_TONE[status || ''] || 'neutral'
  if (tone === 'success') return 'success'
  if (tone === 'warning') return 'warning'
  if (tone === 'danger') return 'danger'
  return 'info'
}

function sourceLabel(source: string | null | undefined): string {
  if (source === 'MODEL') return '外部模型生成'
  if (source === 'TEMPLATE') return '规则直接渲染（候选唯一）'
  if (source === 'FALLBACK') return '模型回退规则模板'
  return source || '—'
}

const canRevoke = computed(() => {
  const s = weekly.value?.reviewStatus
  return s === 'PENDING_REVIEW' || s === 'APPROVED'
})

// 训练档案页签：本周课次明细 / 复测对比 / 历史周报
const archiveTab = ref<'sessions' | 'retest' | 'history'>('sessions')

onMounted(load)
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="学生端 · 综合提升"
      title="每周复盘周报"
      description="周报只统计本周已到期课次，「部分完成」单列不折算完成率；解释由规则或模型给出候选结论，经教师复核后展示。"
    >
      <template #actions>
        <el-button plain :icon="ArrowLeft" @click="router.push('/student/growth')">返回工作台</el-button>
        <el-button plain :icon="RefreshRight" :loading="loading" @click="load">刷新</el-button>
      </template>
    </PageHeader>

    <section class="hc-card hc-card--padded week-bar">
      <label class="week-bar__field">
        <span>选择要查看的日期（自动归到所在周的周一）</span>
        <el-date-picker v-model="pickedDate" type="date" value-format="YYYY-MM-DD" :clearable="false" style="width: 160px" @change="load" />
      </label>
      <span class="week-bar__range">统计区间：{{ weekStart }} 至 {{ weekly?.weekEnd || '—' }}</span>
    </section>

    <StatePanel v-if="loading" type="loading" title="正在统计本周训练情况" description="正在汇总到期课次、打卡反馈与复测变化。" />
    <StatePanel
      v-else-if="error"
      type="error"
      title="周报暂时无法查看"
      :description="error"
      :retry-text="errorCode === 'CONSENT_REQUIRED' ? '去授权设置' : '重新加载'"
      @retry="errorCode === 'CONSENT_REQUIRED' ? router.push('/student/growth/consents') : load()"
    />

    <template v-else-if="weekly">
      <div v-if="weekly.notices.length" class="notice-box">
        <p v-for="(n, i) in weekly.notices" :key="i">{{ n }}</p>
      </div>

      <section class="metric-grid">
        <article class="metric-card hc-card">
          <span>本周到期 / 完成</span>
          <strong class="num">{{ weekly.stats.doneSessions }} / {{ weekly.stats.dueSessions }}</strong>
          <small>部分完成 {{ weekly.stats.partialSessions }} 次单列，不计入完成率</small>
        </article>
        <article class="metric-card hc-card">
          <span>完成率</span>
          <strong class="num">{{ weekly.stats.completionRateText }}</strong>
          <small>{{ weekly.stats.hasDueTasks ? '按已到期课次计算' : '本周暂无到期任务，不计算完成率' }}</small>
        </article>
        <article class="metric-card hc-card">
          <span>自报参考负荷</span>
          <strong class="num">{{ weekly.stats.selfReportedLoad === null ? '—' : weekly.stats.selfReportedLoad }}</strong>
          <small>Σ(实际分钟 × RPE)，仅作自我参考{{ weekly.stats.loadComplete ? '' : '（有课次未填，暂不完整）' }}</small>
        </article>
        <article class="metric-card hc-card">
          <span>计划时长 / 实际时长</span>
          <strong class="num">{{ weekly.stats.plannedMinutes ?? '—' }} / {{ weekly.stats.actualMinutes ?? '—' }} 分钟</strong>
          <small>计划 {{ weekly.stats.scheduledSessions }} 节 · 关注项目 {{ weekly.goalItemName || '—' }}</small>
        </article>
      </section>

      <section class="block">
        <div class="section-head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>事实卡片</div>
            <h2>本周发生了什么</h2>
          </div>
          <div class="section-head__side">
            <PageHelpTip
              label="事实卡片说明"
              content="每张卡片只陈述由课次与打卡记录直接计算得到的事实。"
            />
          </div>
        </div>
        <div class="card-grid">
          <article v-for="c in weekly.cards" :key="c.code" class="fact-card hc-card" :class="`fact-card--${c.tone}`">
            <div class="fact-card__head">
              <h3>{{ c.title }}</h3>
              <code class="fact-card__code" title="事实卡片编号（供周报引用与排查）">{{ c.code }}</code>
            </div>
            <p>{{ c.body }}</p>
          </article>
        </div>
      </section>

      <section class="block">
        <div class="section-head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>周报解释与复核</div>
            <h2>教师复核通过后才展示解释内容</h2>
          </div>
          <div class="section-head__side">
            <PageHelpTip
              label="周报解释说明"
              content="解释只引用事实卡片编号，不给加量、节食或减重建议；可驳回或由你撤回。"
            />
          </div>
        </div>
        <div class="hc-card hc-card--padded review-card">
          <div class="review-card__head">
            <div class="review-card__status">
              <span class="muted">本周周报状态</span>
              <el-tag v-if="weekly.reviewStatus" :type="statusTone(weekly.reviewStatus)" effect="light">{{ weekly.reviewStatusLabel }}</el-tag>
              <el-tag v-else type="info" effect="plain">尚未生成</el-tag>
              <span v-if="weekly.reviewId" class="muted">#{{ weekly.reviewId }}</span>
            </div>
            <div class="review-card__actions">
              <el-button
                v-if="!weekly.reviewId || weekly.reviewStatus === 'REJECTED'"
                type="primary"
                :loading="generating"
                @click="onGenerate"
              >
                生成周报解释
              </el-button>
              <el-button v-if="canRevoke" plain :loading="revoking" @click="onRevoke">撤回本周周报</el-button>
            </div>
          </div>

          <template v-if="weekly.explanationVisible && weekly.explanation">
            <div class="explication">
              <div class="explication__source">
                <el-tag size="small" :type="weekly.explanation.source === 'FALLBACK' ? 'warning' : weekly.explanation.source === 'MODEL' ? 'success' : 'info'" effect="light">
                  {{ sourceLabel(weekly.explanation.source) }}
                </el-tag>
                <span class="muted">
                  模板 {{ weekly.explanation.templateId }} · 建议 {{ weekly.explanation.tipId }} · 耗时 {{ weekly.explanation.durationMs }} ms
                </span>
                <span v-if="weekly.explanation.fallbackReason" class="muted">回退原因：{{ weekly.explanation.fallbackReason }}</span>
              </div>
              <p v-if="weekly.explanation.templateText" class="explication__text">{{ weekly.explanation.templateText }}</p>
              <p v-if="weekly.explanation.conclusionText" class="explication__conclusion">{{ weekly.explanation.conclusionText }}</p>
              <p v-if="weekly.explanation.tipText" class="explication__tip">下一步建议：{{ weekly.explanation.tipText }}</p>
              <p v-if="weekly.explanation.fallbackText" class="muted explication__fallback">{{ weekly.explanation.fallbackText }}</p>
              <p class="muted explication__time">生成于 {{ formatDateTime(weekly.explanation.generatedAt) }}</p>
            </div>
          </template>
          <StatePanel
            v-else
            type="empty"
            compact
            :title="weekly.reviewStatus === 'PENDING_REVIEW' ? '周报解释待教师复核' : weekly.reviewStatus === 'REVOKED' ? '本周周报已撤回' : weekly.reviewStatus === 'REJECTED' ? '周报解释未通过教师复核' : '尚未生成周报解释'"
            :description="weekly.reviewStatus === 'PENDING_REVIEW'
              ? '复核通过前不展示解释内容；如需更正，可先撤回后再重新生成。'
              : weekly.reviewStatus === 'REVOKED'
                ? '同一数据版本不能继续生成；如果本周打卡或计划有变化，可点击“生成周报解释”重新生成。'
                : '点击“生成周报解释”，系统会根据本周事实卡片给出候选结论并提交教师复核。'"
          />
        </div>
      </section>

      <section
        v-if="weekly.sessions.length || weekly.retestOptions.length >= 2 || history.length"
        class="block"
      >
        <div class="section-head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>训练档案</div>
            <h2>课次明细、复测对比与历史周报</h2>
          </div>
          <div class="section-head__side">
            <PageHelpTip
              label="训练档案说明"
              content="改期与调整记录以计划页为准；复测对比按「较早 → 较新」比较原始值与得分，不构成医疗诊断。"
            />
          </div>
        </div>
        <el-tabs v-model="archiveTab" class="archive-tabs">
          <el-tab-pane label="本周课次明细" name="sessions">
            <div v-if="weekly.sessions.length" class="hc-card table-shell archive-card">
              <el-table :data="weekly.sessions" stripe>
                <el-table-column prop="date" label="日期" min-width="110" />
                <el-table-column prop="name" label="课次" min-width="150" />
                <el-table-column label="安排" min-width="150">
                  <template #default="{ row }">{{ row.startTime }} · {{ row.durationMinutes }} 分钟 · 强度 {{ row.intensityLow }}–{{ row.intensityHigh }}</template>
                </el-table-column>
                <el-table-column label="状态" min-width="100">
                  <template #default="{ row }">
                    <el-tag v-if="row.status === 'CANCELLED'" size="small" type="info" effect="plain">已取消</el-tag>
                    <el-tag v-else-if="row.log" size="small" :type="row.log.outcome === 'DONE' ? 'success' : row.log.outcome === 'PARTIAL' ? 'warning' : 'danger'" effect="light">
                      {{ outcomeLabel(row.log.outcome) }}
                    </el-tag>
                    <el-tag v-else size="small" type="info" effect="plain">未打卡</el-tag>
                  </template>
                </el-table-column>
                <el-table-column label="反馈" min-width="170">
                  <template #default="{ row }">
                    <span v-if="row.log">
                      {{ row.log.actualMinutes ?? '—' }} 分钟 · RPE {{ row.log.rpe ?? '—' }}
                      <el-tag v-if="row.log.discomfort" size="small" type="danger" effect="plain">不适</el-tag>
                    </span>
                    <span v-else class="muted">—</span>
                  </template>
                </el-table-column>
              </el-table>
            </div>
            <StatePanel v-else type="empty" compact title="本周暂无到期课次" description="生成计划并到期后，课次与打卡明细会出现在这里。" />
          </el-tab-pane>
          <el-tab-pane label="复测对比" name="retest">
            <div v-if="weekly.retestOptions.length >= 2" class="hc-card hc-card--padded retest-list">
              <div v-for="t in weekly.retestOptions" :key="t.testId" class="retest-row">
                <span>{{ t.batchName }} · 修订 {{ t.revision }}</span>
                <span class="num">总分 {{ t.total }} 分</span>
                <span class="muted">发布 {{ formatDateTime(t.publishedAt) }}</span>
              </div>
            </div>
            <StatePanel v-else type="empty" compact title="暂无可对比的复测成绩" description="存在最近两份已发布成绩后，生成周报时会自动按「较早 → 较新」比较。" />
          </el-tab-pane>
          <el-tab-pane label="历史周报" name="history">
            <div v-if="history.length" class="hc-card table-shell archive-card">
              <el-table :data="history" stripe>
                <el-table-column prop="weekStart" label="周起始" min-width="110" />
                <el-table-column label="状态" min-width="110">
                  <template #default="{ row }">
                    <el-tag size="small" :type="statusTone(row.status)" effect="light">{{ row.statusLabel }}</el-tag>
                  </template>
                </el-table-column>
                <el-table-column prop="modelSource" label="来源" min-width="100" />
                <el-table-column label="生成时间" min-width="150">
                  <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
                </el-table-column>
                <el-table-column label="复核信息" min-width="200">
                  <template #default="{ row }">
                    <span v-if="row.reviewedAt">{{ formatDateTime(row.reviewedAt) }} {{ row.reviewComment || '' }}</span>
                    <span v-else class="muted">—</span>
                  </template>
                </el-table-column>
              </el-table>
            </div>
            <StatePanel v-else type="empty" compact title="暂无历史周报" description="生成并提交第一份周报后会出现在这里。" />
          </el-tab-pane>
        </el-tabs>
      </section>
    </template>

    <p class="foot-note">
      注：复测差异仅按规则对比原始值与得分（如 {{ formatSigned(4, 1) }} 分），不构成医疗诊断；周报内容为学习与训练管理参考，如有伤痛请及时就医并联系教师。
    </p>
  </div>
</template>

<style scoped>
.week-bar {
  display: flex;
  align-items: flex-end;
  gap: var(--space-4);
  flex-wrap: wrap;
}
.week-bar__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  font-weight: 500;
}
.week-bar__range {
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
  padding-bottom: 6px;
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
.metric-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
}
.archive-tabs :deep(.el-tabs__header) {
  margin-bottom: 12px;
}
.archive-tabs :deep(.el-tab-pane) {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.metric-card {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.metric-card span {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}
.metric-card strong {
  font-size: 21px;
  font-weight: 600;
  color: var(--color-text-primary);
  line-height: 1.2;
}
.metric-card small {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  line-height: 1.5;
}
.card-grid {
  display: grid;
  /* 响应式轨道：宽屏可排满 5 列，窄屏自动降列，不依赖侧边抽屉让宽。 */
  grid-template-columns: repeat(auto-fit, minmax(min(215px, 100%), 1fr));
  gap: var(--space-3);
}
.fact-card {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  border-left-width: 3px;
}
.fact-card--good {
  border-left-color: var(--color-success);
}
.fact-card--warn {
  border-left-color: var(--color-warning);
}
.fact-card--neutral {
  border-left-color: var(--color-info);
}
.fact-card--muted {
  border-left-color: var(--color-border-strong);
}
.fact-card__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.fact-card h3 {
  min-width: 0;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}
.fact-card__code {
  flex: none;
  max-width: 52%;
  overflow: hidden;
  color: var(--color-text-tertiary);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 0.02em;
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
  opacity: 0.78;
}
.archive-card.hc-card {
  padding: 4px;
  border-radius: var(--radius-xl);
  overflow-x: auto;
  overflow-y: hidden;
}
.archive-card :deep(.el-table) {
  --el-table-header-bg-color: var(--color-bg-muted);
  background: transparent;
  border-radius: calc(var(--radius-xl) - 4px);
}
.archive-card :deep(.el-table__inner-wrapper::before) {
  display: none;
}
.archive-card :deep(.el-table th.el-table__cell:first-child) {
  border-top-left-radius: calc(var(--radius-xl) - 4px);
  border-bottom-left-radius: calc(var(--radius-xl) - 4px);
}
.archive-card :deep(.el-table th.el-table__cell:last-child) {
  border-top-right-radius: calc(var(--radius-xl) - 4px);
  border-bottom-right-radius: calc(var(--radius-xl) - 4px);
}
.fact-card p {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.7;
  overflow-wrap: anywhere;
}
.review-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.review-card__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}
.review-card__status {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--text-xs);
}
.review-card__actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.explication {
  border: 1px solid var(--color-primary-border);
  background: var(--color-bg-muted);
  border-radius: var(--radius-xl);
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.explication__source {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: var(--text-2xs);
}
.explication__text {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.75;
}
.explication__conclusion {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
  line-height: 1.6;
}
.explication__tip {
  font-size: var(--text-sm);
  color: var(--color-primary);
  background: var(--color-primary-soft);
  border-radius: var(--radius-sm);
  padding: 8px 10px;
  line-height: 1.6;
}
.explication__fallback {
  font-size: var(--text-xs);
}
.explication__time {
  font-size: var(--text-2xs);
}
.retest-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.retest-row {
  display: flex;
  gap: var(--space-4);
  flex-wrap: wrap;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  padding: 8px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}
.foot-note {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.6;
}
@media (max-width: 1000px) {
  .metric-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 640px) {
  .metric-grid {
    grid-template-columns: 1fr;
  }
}
</style>