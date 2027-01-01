<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRight, CircleCheck, Lock, Warning } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import StatePanel from '@/components/StatePanel.vue'
import { ApiError } from '@/api/http'
import { getCurrentPlan, getGrowthStatus } from '@/api/growth'
import type { GrowthStatus, PlanView, SessionView } from '@/api/growth'
import { todayIso, WEEKDAY_LABELS } from '@/utils/growth'

const router = useRouter()
const loading = ref(true)
const error = ref('')
const status = ref<GrowthStatus | null>(null)
const plan = ref<PlanView | null>(null)

const today = todayIso()

const todaySession = computed<SessionView | null>(() => {
  const sessions = plan.value?.sessions || []
  return sessions.find((s) => s.date === today && s.status === 'SCHEDULED') || null
})

const nextSession = computed<SessionView | null>(() => {
  const sessions = (plan.value?.sessions || [])
    .filter((s) => s.status === 'SCHEDULED' && s.date >= today && !s.log)
    .slice()
    .sort((a, b) => (a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date)))
  return sessions[0] || null
})

const focusSession = computed<SessionView | null>(() => todaySession.value || nextSession.value)

const grantedCount = computed(() => (status.value?.consents || []).filter((c) => c.status === 'ACTIVE').length)

const planBlocked = computed(() => {
  if (!plan.value) return false
  return plan.value.status === 'FROZEN' || plan.value.status === 'PAUSED' || plan.value.status === 'EXPIRED'
})

function consentLabel(purpose: string): string {
  const found = status.value?.consents.find((c) => c.purpose === purpose)
  return found ? `${found.label}：${found.statusLabel}` : purpose
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    status.value = await getGrowthStatus()
    if (status.value.enabled) {
      const training = status.value.consents.find((c) => c.purpose === 'TRAINING')
      if (training && training.status === 'ACTIVE') {
        plan.value = await getCurrentPlan()
      } else {
        plan.value = null
      }
    }
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '加载失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="学生端 · 综合提升"
      title="综合提升工作台"
      description="把一次体测成绩变成一周内可执行的训练与饮食安排：先看为什么练、今天练什么，完成后反馈感受，系统按规则调整或暂停，不会自动加量。"
    >
      <template #actions>
        <el-button plain @click="router.push('/student/growth/consents')">授权设置</el-button>
        <el-button type="primary" @click="router.push('/student/growth/plan')">
          训练计划<el-icon class="el-icon--right"><ArrowRight /></el-icon>
        </el-button>
      </template>
    </PageHeader>

    <StatePanel v-if="loading" type="loading" title="正在读取综合提升状态" description="正在查询功能开关、授权状态与本周训练计划。" />
    <StatePanel v-else-if="error" type="error" title="加载失败" :description="error" @retry="load" />

    <template v-else-if="status">
      <StatePanel
        v-if="!status.enabled"
        type="empty"
        title="综合提升平台当前未启用"
        :description="status.featureSwitchNote || '服务端已关闭该扩展模块，原有体测功能不受影响。'"
      />

      <template v-else>
        <section class="hc-card hc-card--padded status-strip">
          <div class="status-strip__main">
            <div class="status-strip__title">
              <el-icon :class="status.hasPublishedTest ? 'ic-ok' : 'ic-warn'">
                <CircleCheck v-if="status.hasPublishedTest" />
                <Warning v-else />
              </el-icon>
              <div>
                <strong>{{ status.hasPublishedTest ? '已具备生成画像与计划的成绩依据' : '暂未具备生成计划的条件' }}</strong>
                <p>
                  <template v-if="status.hasPublishedTest">
                    最近发布：{{ status.latestBatchName }} · 总分 {{ status.latestTotal }} 分（{{ status.eligibilityMessage }}）
                  </template>
                  <template v-else>{{ status.eligibilityMessage }}</template>
                </p>
              </div>
            </div>
            <div class="status-strip__consents">
              <el-tag
                v-for="c in status.consents"
                :key="c.purpose"
                size="small"
                :type="c.status === 'ACTIVE' ? 'success' : c.status === 'WITHDRAWN' ? 'warning' : 'info'"
                effect="light"
              >
                {{ c.label }}·{{ c.statusLabel }}
              </el-tag>
              <span class="muted">已授权 {{ grantedCount }} / {{ status.consents.length }} 项</span>
            </div>
          </div>
        </section>

        <!-- 今天做什么 → 为什么 → 完成后反馈 -->
        <section class="hc-card hc-card--padded today-card">
          <div class="section-head">
            <div>
              <div class="eyebrow"><span class="eyebrow__line"></span>今天做什么</div>
              <h2>今天的训练与反馈入口</h2>
            </div>
            <div class="section-head__side">
              <PageHelpTip
                label="今日训练说明"
                content="按已确认的本周计划展示。卡片中的动作与强度来自教师审核通过的模板，不随模型输出改变。"
              />
            </div>
          </div>

          <template v-if="focusSession">
            <div class="today-grid">
              <div class="today-block">
                <span class="today-block__step">1 · 今天做什么</span>
                <strong>{{ focusSession.name }}</strong>
                <p class="today-block__meta">
                  {{ focusSession.date }}（{{ WEEKDAY_LABELS[focusSession.day] || '—' }}）
                  {{ focusSession.startTime }} · {{ focusSession.durationMinutes }} 分钟 · 强度
                  {{ focusSession.intensityLow }}–{{ focusSession.intensityHigh }} / 10
                </p>
                <p class="today-block__meta">
                  目标项目：{{ plan?.goalItemName || '—' }} · 场地 {{ focusSession.venue }} ·
                  器材 {{ focusSession.equipment.length ? focusSession.equipment.join('、') : '无'
                  }}
                </p>
                <p v-if="focusSession.date !== today" class="muted">今天没有到期的训练，展示最近一次待完成课次。</p>
              </div>
              <div class="today-block">
                <span class="today-block__step">2 · 为什么练它</span>
                <p>{{ focusSession.reason || '围绕当前已测项目中的关注项安排基础课次。' }}</p>
                <p class="muted">{{ focusSession.description }}</p>
                <p class="today-block__tip">停止提示：{{ focusSession.stopTips || '如有不适立即停止。' }}</p>
              </div>
              <div class="today-block today-block--cta">
                <span class="today-block__step">3 · 完成后反馈</span>
                <p>练完后填写完成情况、实际时长与主观疲劳（RPE）。不适时会先暂停计划，而不是继续加量。</p>
                <el-button type="primary" @click="router.push('/student/growth/plan')">去打卡反馈</el-button>
              </div>
            </div>
            <div v-if="planBlocked" class="today-alert" role="status">
              <el-icon><Lock /></el-icon>
              <span v-if="plan?.status === 'PAUSED'">
                计划当前处于暂停状态（{{ plan.pauseReason === 'DISCOMFORT' ? '报告不适' : '主动暂停' }}），完成反馈前请先在计划页申请恢复。
              </span>
              <span v-else-if="plan?.status === 'EXPIRED'">
                该计划所在周已结束并自动过期，不能继续打卡或执行；可到训练计划页查看历史记录或重新生成计划。
              </span>
              <span v-else>
                计划已冻结：{{ plan?.freezeReasonText || '依据已变化' }}，需重新生成新计划后才能继续打卡。
              </span>
            </div>
          </template>
          <StatePanel
            v-else-if="!plan"
            type="empty"
            compact
            title="还没有本周训练计划"
            description="开启「训练安排」用途授权后，可在计划页选择关注项目、可用时段与场地，先预览再确认。"
          >
            <el-button type="primary" size="small" @click="router.push('/student/growth/plan')">去生成计划</el-button>
          </StatePanel>
          <StatePanel
            v-else
            type="empty"
            compact
            title="本周课次已全部完成"
            description="可以到周报页查看本周统计并生成待复核的周报解释。"
          >
            <el-button type="primary" size="small" @click="router.push('/student/growth/reviews')">查看周报</el-button>
          </StatePanel>
        </section>

        <div class="entry-grid">
          <article class="entry-card hc-card">
            <span class="entry-card__tag">授权与画像</span>
            <h3>体质画像与情景模拟</h3>
            <p>五个身体素质维度分别展示已测与未测；模拟只重算分数，不写回成绩。</p>
            <p class="entry-card__state">{{ consentLabel('PROFILE') }}</p>
            <el-button size="small" @click="router.push('/student/growth/profile')">查看画像</el-button>
          </article>
          <article class="entry-card hc-card">
            <span class="entry-card__tag">饮食营养参考</span>
            <h3>外出就餐营养组合、校内外食物查询与食堂选餐</h3>
            <p>不在食堂吃时：点选校外常见食物与份量组合这一餐，查看合计营养与过敏原提醒；也可直接输入任意食物与份量查询。去食堂时再按预算与忌口组合在售菜品，组合与忌口不保存也不写入日志。</p>
            <p class="entry-card__state">{{ consentLabel('NUTRITION') }}</p>
            <el-button size="small" @click="router.push('/student/growth/meals')">查看营养参考</el-button>
          </article>
          <article class="entry-card hc-card">
            <span class="entry-card__tag">每周复盘</span>
            <h3>周报与教师复核</h3>
            <p>只统计已到期课次；周报解释须经教师复核后可见，撤回后立即隐藏。</p>
            <p class="entry-card__state">{{ plan ? `本周计划：${plan.statusLabel}` : '本周暂无计划' }}</p>
            <el-button size="small" @click="router.push('/student/growth/reviews')">查看周报</el-button>
          </article>
        </div>
        <p class="foot-note">
          当前示例为演示环境（规则集 DEMO），模拟分数与推荐金额仅用于联调，不构成训练处方或医疗建议；如存在过敏或伤病，请以医生与教师意见为准。
        </p>
      </template>
    </template>
  </div>
</template>

<style scoped>
.status-strip__main {
  display: flex;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
  align-items: center;
}
.status-strip__title {
  display: flex;
  gap: var(--space-3);
  align-items: flex-start;
}
.status-strip__title strong {
  font-size: var(--text-base);
  color: var(--color-text-primary);
}
.status-strip__title p {
  margin-top: 4px;
  color: var(--color-text-tertiary);
  font-size: var(--text-sm);
}
.ic-ok {
  color: var(--color-success);
  font-size: 22px;
  margin-top: 2px;
}
.ic-warn {
  color: var(--color-warning);
  font-size: 22px;
  margin-top: 2px;
}
.status-strip__consents {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.today-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.today-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-4);
}
.today-block {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  padding: var(--space-4);
  background: var(--color-bg-muted);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.today-block strong {
  font-size: var(--text-md);
  color: var(--color-text-primary);
}
.today-block p {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.65;
}
.today-block__step {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-primary);
  letter-spacing: 0.02em;
}
.today-block__meta {
  color: var(--color-text-tertiary);
}
.today-block__tip {
  padding: 6px 8px;
  border-left: 2px solid var(--color-warning-border);
  background: var(--color-warning-soft);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
}
.today-block--cta {
  justify-content: space-between;
  align-items: flex-start;
  background: var(--color-primary-soft);
  border-color: var(--color-primary-border);
}
.today-alert {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--color-warning-soft);
  border: 1px solid var(--color-warning-border);
  color: var(--color-warning);
  font-size: var(--text-sm);
}
.entry-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-4);
}
.entry-card {
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: flex-start;
}
.entry-card h3 {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}
.entry-card p {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.65;
}
.entry-card__tag {
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--color-primary);
  background: var(--color-primary-soft);
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-sm);
  padding: 2px 6px;
}
.entry-card__state {
  color: var(--color-text-tertiary) !important;
  font-size: var(--text-xs) !important;
}
.foot-note {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.6;
}
@media (max-width: 960px) {
  .today-grid,
  .entry-grid {
    grid-template-columns: 1fr;
  }
}
</style>