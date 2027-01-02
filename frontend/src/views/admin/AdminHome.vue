<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowRight, RefreshRight } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import MetricCard from '@/components/MetricCard.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import DemoBadge from '@/components/DemoBadge.vue'
import { fetchDashboard } from '@/api/auth'
import { listAuditLogs, listRuleSets } from '@/api/admin'
import { ApiError } from '@/api/http'
import type { AuditLogView, RuleSetSummary } from '@/api/types'
import { auditReasonSummary } from '@/utils/auditReason'
import { auditActionLabel, formatDateTime } from '@/utils/format'

const router = useRouter()
const loading = ref(true)
const loadError = ref('')
const metrics = ref<Record<string, number>>({})
const ruleSets = ref<RuleSetSummary[]>([])
const audits = ref<AuditLogView[]>([])

const demoRuleSets = computed(() => ruleSets.value.filter((r) => r.isDemo))
const enabledRules = computed(() => ruleSets.value.filter((r) => r.status === 'ENABLED'))

async function loadAll() {
  loading.value = true
  loadError.value = ''
  try {
    const [dash, rules, logs] = await Promise.all([fetchDashboard(), listRuleSets(false), listAuditLogs(5)])
    metrics.value = dash.metrics
    ruleSets.value = rules
    audits.value = logs
  } catch (error) {
    loadError.value = error instanceof ApiError ? error.message : '治理台数据加载失败'
  } finally {
    loading.value = false
  }
}

function goRule(id: number) {
  router.push(`/admin/rules/${id}`)
}

function copyRule(rule: RuleSetSummary) {
  router.push({ path: `/admin/rules/${rule.id}`, query: { cloneHint: '1' } })
  ElMessage.info('可在规则详情页点击“复制为新版本”进行修订')
}

// 分组展示：超过 2 组时折叠，避免一长串分组编码铺满卡片
function groupsLabel(groups: string[]): string {
  if (!groups || groups.length === 0) return '—'
  if (groups.length <= 2) return groups.join('、')
  return `${groups.slice(0, 2).join('、')} 等 ${groups.length} 组`
}

// 审计时间线圆点按操作语义分色：登录灰、查看蓝、发布/批准绿、驳回/停用红，其余主色
const NEGATIVE_ACTIONS = ['_DISABLE', '_REJECT', '_REVOKE', '_WITHDRAW', '_FREEZE', '_PAUSE', '_DELETE', '_ARCHIVED', '_CLOSE']
const POSITIVE_ACTIONS = ['_PUBLISH', '_PUBLISHED', '_APPROVE', '_ENABLE', '_REVIEWED', '_RESUME', '_GRANT', '_CONFIRM']
function auditTone(action: string): string {
  if (action === 'LOGIN' || action === 'LOGOUT') return 'neutral'
  if (action.endsWith('_VIEW')) return 'info'
  if (NEGATIVE_ACTIONS.some((s) => action.endsWith(s))) return 'danger'
  if (POSITIVE_ACTIONS.some((s) => action.endsWith(s))) return 'success'
  return 'primary'
}

const quickLinks = [
  { to: '/admin/users', title: '账号管理', desc: '创建学生、教师、管理员、院系教务与普通用户账号，停用或启用并重置临时密码。', tag: '基础数据' },
  { to: '/admin/classes', title: '班级与授权', desc: '维护班级归属与学生分组，为教师授权可访问班级。', tag: '权限边界' },
  { to: '/admin/items', title: '项目字典', desc: '维护体测项目、计量单位与说明；被引用的单位锁定。', tag: '评分基础' },
  { to: '/admin/rules', title: '评分规则版本', desc: '草稿修订、区间/权重/样例校验、启用与版本复制。', tag: '可复算依据' },
  { to: '/admin/audit', title: '审计日志', desc: '追踪登录、授权、发布、更正与免测审核等关键动作。', tag: '可追溯' },
  { to: '/admin/announcements', title: '公告管理', desc: '发布、编辑与下线面向师生的系统公告。', tag: '通知触达' },
  { to: '/admin/overview', title: '运行总览', desc: '查看扩展能力与关键运行指标，按需进入运维明细。', tag: '运行状态' },
  { to: '/admin/ext/model-console', title: '模型控制台', desc: '管理模型渠道、路由与功能开关，查看占位图与调用日志。', tag: '扩展能力' },
]

onMounted(loadAll)
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="管理端 · 系统治理"
      title="系统治理台"
      description="维护账号、班级授权、项目字典与评分规则版本。已启用的规则版本只读，修订须复制为新版本；所有关键操作写入审计日志。"
    >
      <template #actions>
        <el-button plain :icon="RefreshRight" :loading="loading" @click="loadAll">刷新</el-button>
        <el-button type="primary" @click="router.push('/admin/rules/new')">新建评分规则</el-button>
      </template>
    </PageHeader>

    <StatePanel v-if="loading" type="loading" title="正在汇总系统治理数据" />
    <StatePanel v-else-if="loadError" type="error" title="治理台加载失败" :description="loadError" @retry="loadAll" />

    <template v-else>
      <div class="demo-strip">
        <span>
          <strong>演示规则提示：</strong>
          当前存在 {{ demoRuleSets.length }} 个模拟数据规则版本（{{ demoRuleSets.map((r) => `${r.code} v${r.version}`).join('、') || '无' }}）。
          使用演示规则创建的批次永久标记“模拟数据”，不能转为正式批次；正式评分标准确认前只验收演示流程。
        </span>
      </div>

      <div class="metrics-grid">
        <MetricCard label="账号总数" :value="metrics.users ?? 0" tone="primary" hint="学生、教师、管理员、院系教务与普通用户账号" to="/admin/users" />
        <MetricCard label="班级" :value="metrics.classes ?? 0" tone="info" hint="班级归属与教师授权" to="/admin/classes" />
        <MetricCard label="项目字典" :value="metrics.items ?? 0" tone="neutral" hint="计量单位被规则引用后锁定" to="/admin/items" />
        <MetricCard label="已启用规则版本" :value="metrics.enabledRuleSets ?? 0" :hint="`共 ${metrics.ruleSets ?? 0} 个版本（含草稿）`" tone="accent" to="/admin/rules" />
        <MetricCard label="体测批次" :value="metrics.batches ?? 0" tone="purple" hint="演示与正式批次均锁定规则版本" to="/teacher" />
        <MetricCard label="体测记录" :value="metrics.tests ?? 0" tone="danger" :hint="`待审免测 ${metrics.pendingExemptions ?? 0} 条`" />
      </div>

      <div class="test-strip hc-card">
        <div class="test-strip__item"><span>草稿</span><strong class="num">{{ metrics.draftTests ?? 0 }}</strong></div>
        <span class="test-strip__arrow">→</span>
        <div class="test-strip__item"><span>已评分待复核</span><strong class="num">{{ metrics.scoredTests ?? 0 }}</strong></div>
        <span class="test-strip__arrow">→</span>
        <div class="test-strip__item"><span>已复核待发布</span><strong class="num">{{ metrics.reviewedTests ?? 0 }}</strong></div>
        <span class="test-strip__arrow">→</span>
        <div class="test-strip__item test-strip__item--ok"><span>当前已发布</span><strong class="num">{{ metrics.publishedTests ?? 0 }}</strong></div>
        <div class="test-strip__item test-strip__item--muted"><span>历史归档</span><strong class="num">{{ metrics.archivedTests ?? 0 }}</strong></div>
      </div>

      <div class="home-grid">
        <section class="hc-card hc-card--padded home-rule-card">
          <div class="section-head">
            <div>
              <h2>评分规则版本</h2>
              <p>共 {{ ruleSets.length }} 个版本，其中 {{ enabledRules.length }} 个已启用。</p>
            </div>
            <div class="section-head__side">
              <PageHelpTip label="规则版本说明" content="启用后不可修改，请复制为新版本修订。" />
              <el-button type="primary" plain @click="router.push('/admin/rules')">全部规则<el-icon class="el-icon--right"><ArrowRight /></el-icon></el-button>
            </div>
          </div>

          <StatePanel v-if="ruleSets.length === 0" type="empty" compact title="尚未配置评分规则" description="新建草稿规则并完成区间、权重与样例校验后启用。">
            <el-button type="primary" @click="router.push('/admin/rules/new')">新建评分规则</el-button>
          </StatePanel>

          <div v-else class="rule-list">
            <article v-for="rule in ruleSets.slice(0, 2)" :key="rule.id" class="rule-row">
              <div class="rule-row__main">
                <div class="rule-row__tags">
                  <StatusTag :status="rule.status" />
                  <DemoBadge v-if="rule.isDemo" small />
                  <span class="rule-row__ver mono">{{ rule.code }} · v{{ rule.version }}</span>
                </div>
                <h3>{{ rule.name }}</h3>
                <p>{{ rule.scope }} · {{ rule.ruleCount }} 条区间 / {{ rule.itemCount }} 个项目 / 分组 {{ groupsLabel(rule.groups) }}</p>
              </div>
              <div class="rule-row__meta">
                <span>启用 {{ formatDateTime(rule.publishedAt) }}</span>
                <span v-if="rule.publishedByName">操作人 {{ rule.publishedByName }}</span>
              </div>
              <el-button type="primary" plain size="small" @click="goRule(rule.id)">查看版本</el-button>
            </article>
          </div>
        </section>

        <section class="hc-card hc-card--padded">
          <div class="section-head">
            <div>
              <h2>最近审计动态</h2>
            </div>
            <div class="section-head__side">
              <PageHelpTip label="审计动态说明" content="展示最近 5 条关键操作，完整日志可在审计页筛选。" />
              <el-button text type="primary" @click="router.push('/admin/audit')">全部日志</el-button>
            </div>
          </div>

          <StatePanel v-if="audits.length === 0" type="empty" compact title="暂无审计记录" />
          <ul v-else class="audit-list">
            <li v-for="log in audits" :key="log.id">
              <span class="audit-list__dot" :class="`audit-list__dot--${auditTone(log.action)}`"></span>
              <div>
                <strong>{{ auditActionLabel(log.action) }}</strong>
                <p v-if="log.reason">{{ auditReasonSummary(log.reason) }}</p>
                <small>{{ log.actorName || '系统' }} · {{ formatDateTime(log.createdAt) }}</small>
              </div>
            </li>
          </ul>
        </section>
      </div>

      <div class="quick-grid">
        <button v-for="item in quickLinks" :key="item.to" type="button" class="quick-card hc-card" @click="router.push(item.to)">
          <span class="quick-card__tag">{{ item.tag }}</span>
          <strong>{{ item.title }}</strong>
          <p>{{ item.desc }}</p>
          <span class="quick-card__go">进入管理 <el-icon><ArrowRight /></el-icon></span>
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
/* 主数据区：账号总数作为视觉重心，其余指标紧凑排列 */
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

.test-strip {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  padding: 14px 20px;
}

.test-strip__item {
  display: flex;
  align-items: baseline;
  gap: 7px;
}

.test-strip__item span {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.test-strip__item strong {
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--color-text-primary);
}

.test-strip__item--ok strong {
  color: var(--color-primary-hover);
}

.test-strip__item--muted strong {
  color: var(--color-text-tertiary);
}

.test-strip__arrow {
  color: var(--color-border-strong);
  font-size: var(--text-sm);
}

.home-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(300px, 0.85fr);
  gap: 18px;
  align-items: stretch;
}

.home-rule-card {
  display: flex;
  flex-direction: column;
}

.rule-list {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.rule-row {
  flex: 1 1 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: 14px;
  align-items: center;
  padding: 13px 2px;
  border-bottom: 1px solid var(--color-border);
}

.rule-row:last-child {
  border-bottom: none;
  padding-bottom: 2px;
}

.rule-row__tags {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 5px;
}

.rule-row__ver {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.rule-row h3 {
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--color-text-primary);
}

.rule-row p {
  margin-top: 3px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.55;
}

.rule-row__meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  white-space: nowrap;
}

.audit-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.audit-list li {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}

.audit-list__dot {
  flex: none;
  width: 8px;
  height: 8px;
  margin-top: 7px;
  border-radius: 50%;
  background: var(--color-primary);
}

.audit-list__dot--neutral {
  background: var(--color-text-tertiary);
}

.audit-list__dot--info {
  background: var(--color-info);
}

.audit-list__dot--success {
  background: var(--color-success);
}

.audit-list__dot--danger {
  background: var(--color-danger);
}
.audit-list div {
  min-width: 0;
}

.audit-list strong {
  display: block;
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
  word-break: break-word;
}

.audit-list p {
  margin-top: 1px;
  font-size: var(--text-xs);
  line-height: 1.55;
  color: var(--color-text-secondary);
  word-break: break-word;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.audit-list small {
  display: block;
  margin-top: 2px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.quick-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 14px;
}

.quick-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 5px;
  padding: 16px;
  text-align: left;
  cursor: pointer;
  color: var(--color-text-primary);
  transition: border-color var(--motion-fast), background-color var(--motion-fast);
}

.quick-card:hover {
  border-color: var(--color-border-strong);
  background: var(--color-bg-muted);
}

.quick-card__tag {
  font-size: var(--text-2xs);
  font-weight: 500;
  color: var(--color-primary);
  background: var(--color-primary-soft);
  padding: 1px 6px;
  border-radius: var(--radius-sm);
}

.quick-card strong {
  font-size: var(--text-base);
  font-weight: 600;
}

.quick-card p {
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-text-tertiary);
}

.quick-card__go {
  margin-top: auto;
  padding-top: 8px;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-primary);
}

@media (max-width: 1300px) {
  .metrics-grid {
    grid-template-columns: 1.4fr repeat(2, minmax(0, 1fr));
  }
  .quick-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 1000px) {
  .home-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .quick-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 680px) {
  .metrics-grid {
    grid-template-columns: 1fr;
  }
  .quick-grid {
    grid-template-columns: 1fr;
  }
  .rule-row {
    grid-template-columns: 1fr;
  }
  .rule-row__meta {
    align-items: flex-start;
  }
}
</style>
