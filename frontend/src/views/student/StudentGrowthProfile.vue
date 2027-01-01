<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import type { EChartsOption } from 'echarts'
import { ArrowLeft, RefreshRight } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import DemoBadge from '@/components/DemoBadge.vue'
import StatePanel from '@/components/StatePanel.vue'
import EChart from '@/components/EChart.vue'
import { ApiError } from '@/api/http'
import { getProfile, simulateProfile } from '@/api/growth'
import type { DimensionView, EvidenceView, ProfileResponse, SimulationResponse } from '@/api/growth'
import { getMyTest, listMyTests } from '@/api/student'
import type { MyTestSummary } from '@/api/types'
import { chartPalette } from '@/utils/chart'
import {
  buildDimensionScores,
  buildProfileChartDescription,
  buildProfileChartTable,
  buildProfileRadarOption,
  profileChartAriaLabel,
  profileChartMode,
  profileChartTitle,
} from '@/utils/growthProfileChart'
import { formatDateTime, formatScore, formatSigned, trimNumber } from '@/utils/format'

const router = useRouter()
const loading = ref(true)
const error = ref('')
const errorCode = ref('')
const tests = ref<MyTestSummary[]>([])
const testId = ref<number | null>(null)
const profile = ref<ProfileResponse | null>(null)
type BodyMetric = { itemCode: string; itemName: string; value: number; unit: string }
const bodyMetrics = ref<BodyMetric[]>([])
const BODY_METRIC_CODES = ['height', 'weight'] as const

const simItemCode = ref('')
const simValue = ref<string>('')
const simLoading = ref(false)
const simError = ref('')
const simulation = ref<SimulationResponse | null>(null)

const measurableItems = computed<EvidenceView[]>(() => {
  const list: EvidenceView[] = []
  profile.value?.dimensions.forEach((d) => d.evidences.forEach((e) => list.push(e)))
  profile.value?.bodyDimensions.forEach((d) => d.evidences.forEach((e) => list.push(e)))
  return list.filter((e) => e.points !== null && e.value !== null)
})

const selectedEvidence = computed<EvidenceView | null>(
  () => measurableItems.value.find((e) => e.itemCode === simItemCode.value) || null,
)

const abilityDimensions = computed<DimensionView[]>(() => profile.value?.dimensions || [])

// 素质分布画像：维度得分 = 该维度已测项目得分均值（只读派生，不落库、不参与总分与排名）。
const dimensionScores = computed(() => buildDimensionScores(abilityDimensions.value))
const profileChartModeValue = computed(() => profileChartMode(dimensionScores.value))
const profileChartTitleText = computed(() => profileChartTitle(profileChartModeValue.value))
const profileChartAria = computed(() => profileChartAriaLabel(profileChartModeValue.value))
const profileChartOption = computed<EChartsOption>(() => {
  if (profileChartModeValue.value !== 'radar') return {}
  return buildProfileRadarOption(dimensionScores.value, chartPalette())
})
const profileChartHeight = '340px'
const profileChartDescription = computed(() => buildProfileChartDescription(dimensionScores.value))
const profileChartTable = computed(() => buildProfileChartTable(dimensionScores.value))
const profileChartExportName = computed(() => {
  if (!profile.value || profileChartModeValue.value === 'none') return ''
  return `体质素质分布画像_${profile.value.batchName}_修订${profile.value.revision}`
})

function statusTagType(status: string): 'success' | 'info' | 'warning' {
  if (status === 'MEASURED') return 'success'
  if (status === 'UNTESTED') return 'warning'
  return 'info'
}

/** 维度「评分依据」说明：合并原卡片正文里的定义与方向，收进与页面说明同款的帮助提示。 */
function dimensionBasis(d: DimensionView): string {
  return [d.definitionNote, d.directionNote ? `方向：${d.directionNote}` : ''].filter(Boolean).join(' ')
}

async function loadBodyMetrics(profileTestId: number) {
  bodyMetrics.value = []
  try {
    const detail = await getMyTest(profileTestId)
    if (profile.value?.testId !== profileTestId) return
    const results = detail.results || []
    const next: BodyMetric[] = []
    for (const code of BODY_METRIC_CODES) {
      const found = results.find((r) => r.itemCode === code)
      if (found && found.value !== null && found.value !== undefined) {
        next.push({ itemCode: found.itemCode, itemName: found.itemName, value: found.value, unit: found.unit })
      }
    }
    bodyMetrics.value = next
  } catch {
    // 身体形态辅助原始值读取失败时不阻塞画像主体展示，仅不显示身高/体重行
    bodyMetrics.value = []
  }
}

async function loadProfile() {
  loading.value = true
  error.value = ''
  errorCode.value = ''
  simulation.value = null
  simError.value = ''
  bodyMetrics.value = []
  try {
    profile.value = await getProfile(testId.value)
    simItemCode.value = ''
    simValue.value = ''
    void loadBodyMetrics(profile.value.testId)
  } catch (e) {
    if (e instanceof ApiError) {
      error.value = e.message
      errorCode.value = e.code
    } else {
      error.value = '画像加载失败，请稍后重试'
    }
    profile.value = null
  } finally {
    loading.value = false
  }
}

function onSelectItem(code: string) {
  simValue.value = ''
  simulation.value = null
  simError.value = ''
  const ev = measurableItems.value.find((e) => e.itemCode === code)
  if (ev) simValue.value = String(ev.value)
}

async function runSimulation() {
  if (!profile.value || !simItemCode.value) {
    simError.value = '请先选择要模拟的项目'
    return
  }
  const value = Number(simValue.value)
  if (!simValue.value || !Number.isFinite(value) || value <= 0) {
    simError.value = '请输入大于 0 的数值'
    return
  }
  if (!/^\d+(\.\d{1,2})?$/.test(simValue.value.trim())) {
    simError.value = '最多保留两位小数'
    return
  }
  simLoading.value = true
  simError.value = ''
  try {
    simulation.value = await simulateProfile({ testId: profile.value.testId, itemCode: simItemCode.value, value })
  } catch (e) {
    simulation.value = null
    simError.value = e instanceof ApiError ? e.message : '情景计算失败，请稍后重试'
  } finally {
    simLoading.value = false
  }
}

watch(testId, (val, old) => {
  if (old !== null || profile.value) {
    if (val) loadProfile()
  }
})

onMounted(async () => {
  try {
    tests.value = await listMyTests()
  } catch {
    tests.value = []
  }
  await loadProfile()
})
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="学生端 · 综合提升"
      title="体质画像与情景模拟"
      description="把一次已发布的体测成绩拆成速度、爆发力、耐力、柔韧、力量五个维度；未配置或未测量的维度会明确标出，不参与优势与关注项判断。"
    >
      <template #actions>
        <el-button plain :icon="ArrowLeft" @click="router.push('/student/growth')">返回工作台</el-button>
        <el-button :icon="RefreshRight" :loading="loading" @click="loadProfile">刷新</el-button>
      </template>
    </PageHeader>

    <StatePanel v-if="loading" type="loading" title="正在生成体质画像" description="正在读取评分明细与维度配置。" />
    <StatePanel
      v-else-if="error"
      type="error"
      title="画像暂时无法查看"
      :description="error"
      :retry-text="errorCode === 'CONSENT_REQUIRED' ? '去授权设置' : '重新加载'"
      @retry="errorCode === 'CONSENT_REQUIRED' ? router.push('/student/growth/consents') : loadProfile()"
    />
    <StatePanel
      v-else-if="!profile"
      type="empty"
      title="还没有可用于画像的成绩"
      description="需要先由教师发布一份体测成绩，才能按维度生成画像与情景模拟。"
    />

    <template v-else>
      <section class="hc-card hc-card--padded summary-card">
        <div class="summary-card__head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>依据成绩</div>
            <h2>{{ profile.batchName }}</h2>
            <p>{{ profile.term }} · 分组 {{ profile.groupCode }} · 修订 {{ profile.revision }} · 规则 {{ profile.ruleSetCode }} v{{ profile.ruleSetVersion }}</p>
          </div>
          <label v-if="tests.length > 1" class="summary-card__switch">
            <span>查看哪一次已发布成绩</span>
            <el-select v-model="testId" placeholder="默认最新一次" clearable style="width: 280px" @clear="testId = null">
              <el-option
                v-for="t in tests"
                :key="t.id"
                :label="`${t.batchName} · 修订 ${t.revision} · ${formatScore(t.total)} 分`"
                :value="t.id"
              />
            </el-select>
          </label>
          <div class="summary-card__score">
            <DemoBadge v-if="profile.demo" />
            <span>体测总分</span>
            <strong class="num">{{ formatScore(profile.total) }}<small> 分</small></strong>
          </div>
        </div>
        <p class="muted summary-card__note">{{ profile.dimensionVersionNote }}</p>
        <ul v-if="profile.notices.length" class="notice-list">
          <li v-for="(n, i) in profile.notices" :key="i">{{ n }}</li>
        </ul>
      </section>

      <section class="block">
        <div class="section-head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>五个维度</div>
            <h2>已测与未测分开呈现</h2>
          </div>
          <div class="section-head__side">
            <PageHelpTip
              label="维度说明"
              content="得分来自本次已冻结的单项得分；“未测”只表示本次没有该维度的测量值，不代表能力差，也不参与优势与关注项排名。"
            />
          </div>
        </div>
        <div class="profile-overview">
          <div class="dim-grid">
            <article v-for="d in abilityDimensions" :key="d.code" class="dim-card hc-card">
              <div class="dim-card__head">
                <div class="dim-card__title">
                  <span class="dim-card__code">{{ d.code }}</span>
                  <h3>{{ d.label }}</h3>
                </div>
                <div class="dim-card__aside">
                  <div v-if="dimensionBasis(d)" class="dim-card__basis">
                    <PageHelpTip label="评分依据" :content="dimensionBasis(d)" />
                  </div>
                  <el-tag :type="statusTagType(d.status)" size="small" effect="light">{{ d.statusLabel }}</el-tag>
                </div>
              </div>
              <div v-if="d.evidences.length" class="dim-card__items">
                <div v-for="e in d.evidences" :key="e.itemCode" class="dim-item">
                  <span>{{ e.itemName }}</span>
                  <strong class="num">{{ trimNumber(e.value, 2) }} {{ e.unit }}</strong>
                  <em class="num">{{ e.points === null ? '—' : `${formatScore(e.points)} 分` }}</em>
                </div>
              </div>
              <p v-else class="dim-card__empty">{{ d.note || '暂无该项目数据' }}</p>
              <p v-if="d.evidences.length && d.note" class="dim-card__note">{{ d.note }}</p>
            </article>
          </div>
          <article class="hc-card hc-card--padded profile-chart">
            <div class="section-head">
              <div>
                <div class="eyebrow"><span class="eyebrow__line"></span>素质分布画像</div>
                <h2>{{ profileChartTitleText }}</h2>
              </div>
              <div class="section-head__side">
                <PageHelpTip
                  label="画像口径"
                  content="五维雷达图按该维度已测项目得分均值绘制（满分 100 分），仅用于展示，不参与总分、优势项与关注项排名；未测维度标注「未测」，不按 0 分计。"
                />
              </div>
            </div>
            <template v-if="profileChartModeValue !== 'none'">
              <div class="profile-chart__figure">
                <EChart
                  :option="profileChartOption"
                  :height="profileChartHeight"
                  :aria-label="profileChartAria"
                  :aria-description="profileChartDescription"
                  :data-table="profileChartTable"
                  :export-name="profileChartExportName"
                />
              </div>
            </template>
            <StatePanel
              v-else
              type="empty"
              compact
              title="暂无可绘制评分的维度"
              description="本次成绩没有已评分的维度项目，无法绘制五维素质雷达画像；未测维度不按 0 分计。"
            />
          </article>
        </div>
      </section>

      <div class="two-col">
        <section class="hc-card hc-card--padded">
          <div class="section-head">
            <div>
              <h3>相对优势项目</h3>
            </div>
            <div class="section-head__side">
              <PageHelpTip label="优势项说明" content="按当前得分从高到低排列。" />
            </div>
          </div>
          <ul v-if="profile.strengthItems.length" class="rank-list">
            <li v-for="(e, i) in profile.strengthItems" :key="e.itemCode">
              <span class="rank-list__idx">{{ i + 1 }}</span>
              <span class="rank-list__name">{{ e.itemName }}</span>
              <span class="num">{{ trimNumber(e.value, 2) }} {{ e.unit }}</span>
              <strong class="num">{{ e.points === null ? '—' : `${formatScore(e.points)} 分` }}</strong>
            </li>
          </ul>
          <StatePanel v-else type="empty" compact title="暂无可比较项目" />
        </section>
        <section class="hc-card hc-card--padded">
          <div class="section-head">
            <div>
              <h3>可关注的薄弱项目</h3>
            </div>
            <div class="section-head__side">
              <PageHelpTip
                label="关注项说明"
                content="按当前得分从低到高排列，仅作计划生成时选择关注项的参考。"
              />
            </div>
          </div>
          <ul v-if="profile.focusCandidates.length" class="rank-list">
            <li v-for="(e, i) in profile.focusCandidates" :key="e.itemCode">
              <span class="rank-list__idx">{{ i + 1 }}</span>
              <span class="rank-list__name">{{ e.itemName }}</span>
              <span class="num">{{ trimNumber(e.value, 2) }} {{ e.unit }}</span>
              <strong class="num">{{ e.points === null ? '—' : `${formatScore(e.points)} 分` }}</strong>
            </li>
          </ul>
          <StatePanel v-else type="empty" compact title="暂无可比较项目" />
          <p v-if="profile.focusNote" class="focus-note" :class="{ 'focus-note--tie': profile.focusTie }">{{ profile.focusNote }}</p>
        </section>
        <section v-if="profile.bodyDimensions.length" class="hc-card hc-card--padded body-col">
          <div v-for="d in profile.bodyDimensions" :key="d.code" class="body-col__dim">
            <div class="dim-card__head">
              <div class="dim-card__title">
                <span class="dim-card__code">{{ d.code }}</span>
                <h3>{{ d.label }}</h3>
              </div>
              <div class="dim-card__aside">
                <div v-if="dimensionBasis(d)" class="dim-card__basis">
                  <PageHelpTip label="评分依据" :content="dimensionBasis(d)" />
                </div>
                <el-tag :type="statusTagType(d.status)" size="small" effect="light">{{ d.statusLabel }}</el-tag>
              </div>
            </div>
            <div v-if="bodyMetrics.length" class="dim-card__items">
              <div v-for="m in bodyMetrics" :key="`body-base-${m.itemCode}`" class="dim-item">
                <span>{{ m.itemName }}</span>
                <strong class="num">{{ trimNumber(m.value, 2) }} {{ m.unit }}</strong>
              </div>
            </div>
            <div v-if="d.evidences.length" class="dim-card__items">
              <div v-for="e in d.evidences" :key="e.itemCode" class="dim-item">
                <span>{{ e.itemName }}</span>
                <strong class="num">{{ trimNumber(e.value, 2) }} {{ e.unit }}</strong>
                <em class="num">{{ e.points === null ? '—' : `${formatScore(e.points)} 分` }}</em>
              </div>
            </div>
            <p v-else class="dim-card__empty">{{ d.note || '暂无该项目数据' }}</p>
            <p v-if="d.evidences.length && d.note" class="dim-card__note">{{ d.note }}</p>
          </div>
        </section>
      </div>

      <section class="block">
        <div class="section-head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>与上一份可比成绩相比</div>
            <h2>原始值变化与得分变化分开表述</h2>
          </div>
          <div class="section-head__side">
            <PageHelpTip
              label="可比性说明"
              content="只有规则分组、规则版本、项目集合与单位都一致时才视为可比；同档进步会明确写“同档，得分不变（原始表现有进步）”。"
            />
          </div>
        </div>
        <div v-if="profile.baselineComparable && profile.changes.length" class="hc-card table-shell">
          <el-table :data="profile.changes" stripe size="small">
            <el-table-column prop="itemName" label="项目" min-width="110" />
            <el-table-column label="基准值" min-width="110">
              <template #default="{ row }"><span class="num">{{ trimNumber(row.baseValue, 2) }} {{ row.unit }}</span></template>
            </el-table-column>
            <el-table-column label="当前值" min-width="110">
              <template #default="{ row }"><span class="num">{{ trimNumber(row.otherValue, 2) }} {{ row.unit }}</span></template>
            </el-table-column>
            <el-table-column label="原始值变化" min-width="140">
              <template #default="{ row }"><span class="text-accent">{{ row.rawChangeText }}</span></template>
            </el-table-column>
            <el-table-column label="得分变化" min-width="220">
              <template #default="{ row }">
                <span>{{ row.pointsChangeText }}</span>
                <small v-if="row.pointsDelta !== null && row.pointsDelta !== 0" class="muted">（{{ formatSigned(row.pointsDelta, 1) }} 分）</small>
              </template>
            </el-table-column>
          </el-table>
        </div>
        <StatePanel v-else type="empty" compact title="暂无可比的历史已发布成绩" :description="profile.baselineNote" />
      </section>

      <section class="block">
        <div class="section-head">
          <div>
            <div class="eyebrow"><span class="eyebrow__line"></span>情景模拟</div>
            <h2>如果这一项考到多少，会得多少分</h2>
          </div>
          <div class="section-head__side">
            <PageHelpTip
              label="情景模拟说明"
              content="仅替换该项目的原始值并用与正式评分相同的规则重算，不写回成绩、报告或历史记录，也不预测训练效果。"
            />
          </div>
        </div>
        <div class="hc-card hc-card--padded sim-card">
          <div class="sim-form">
            <label class="sim-field">
              <span>模拟项目</span>
              <el-select v-model="simItemCode" placeholder="选择本次已测项目" style="width: 240px" @change="onSelectItem">
                <el-option v-for="e in measurableItems" :key="e.itemCode" :label="`${e.itemName}（当前 ${trimNumber(e.value, 2)} ${e.unit}）`" :value="e.itemCode" />
              </el-select>
            </label>
            <label class="sim-field">
              <span>目标原始值{{ selectedEvidence ? `（${selectedEvidence.unit}，${selectedEvidence.direction === 'LOWER' ? '越小越好' : '越大越好'}）` : '' }}</span>
              <el-input v-model="simValue" placeholder="如 7.99" style="width: 180px" @keyup.enter="runSimulation" />
            </label>
            <el-button type="primary" :loading="simLoading" :disabled="!simItemCode" @click="runSimulation">计算情景分数</el-button>
          </div>
          <p class="sim-hint muted">最多两位小数且大于零。计时类项目按百分位秒填一个“刚好跨档”的示例值即可，例如 7.99 秒跨过 8.00 秒档。</p>
          <p v-if="simError" class="sim-error">{{ simError }}</p>

          <div v-if="simulation" class="sim-result">
            <div class="sim-result__head">
              <div>
                <span class="sim-result__badge">情景推演 · 未写回</span>
                <h3>{{ simulation.itemName }}：{{ trimNumber(simulation.fromValue, 2) }} → {{ trimNumber(simulation.toValue, 2) }} {{ simulation.unit }}</h3>
              </div>
              <div class="sim-result__delta" :class="{ 'sim-result__delta--down': simulation.totalDelta < 0 }">
                <span>情景总分</span>
                <strong class="num">{{ formatScore(simulation.afterTotal) }}</strong>
                <em class="num">{{ formatSigned(simulation.totalDelta, 1) }} 分</em>
              </div>
            </div>
            <div class="sim-grid">
              <div class="sim-cell">
                <span>当前</span>
                <strong class="num">{{ formatScore(simulation.beforeTotal) }} 分</strong>
                <p>{{ simulation.beforeRuleText }}</p>
                <p class="muted">{{ simulation.beforeRangeText }}</p>
              </div>
              <div class="sim-cell sim-cell--accent">
                <span>情景（目标值 {{ trimNumber(simulation.toValue, 2) }} {{ simulation.unit }}）</span>
                <strong class="num">{{ formatScore(simulation.afterTotal) }} 分</strong>
                <p>{{ simulation.afterRuleText }}</p>
                <p class="muted">{{ simulation.afterRangeText }}</p>
              </div>
              <div class="sim-cell">
                <span>单项得分</span>
                <strong class="num">{{ simulation.beforePoints === null ? '—' : formatScore(simulation.beforePoints) }} → {{ simulation.afterPoints === null ? '—' : formatScore(simulation.afterPoints) }} 分</strong>
                <p>权重 {{ simulation.weight === null ? '—' : `${Math.round(simulation.weight * 100)}%` }}</p>
                <p class="muted">贡献分 {{ simulation.beforeContribution === null ? '—' : trimNumber(simulation.beforeContribution, 2) }} → {{ simulation.afterContribution === null ? '—' : trimNumber(simulation.afterContribution, 2) }}</p>
              </div>
            </div>
            <p class="sim-result__note">{{ simulation.scenarioNote }}</p>
            <ul class="notice-list">
              <li v-for="(n, i) in simulation.notes" :key="i">{{ n }}</li>
            </ul>
            <p class="muted sim-result__time">情景计算基于 {{ formatDateTime(new Date().toISOString()) }} 的本次请求，数据库成绩未发生任何变化。</p>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.summary-card__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-4);
  flex-wrap: wrap;
}
.summary-card__switch {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  font-weight: 500;
}
.summary-card h2 {
  margin-top: 4px;
  font-size: var(--text-lg);
  color: var(--color-text-primary);
  font-weight: 600;
}
.summary-card p {
  margin-top: 4px;
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
}
.summary-card__score {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}
.summary-card__score strong {
  font-size: var(--text-2xl, 28px);
  color: var(--color-text-primary);
  line-height: 1.1;
}
.summary-card__score small {
  font-size: var(--text-sm);
  font-weight: 400;
  color: var(--color-text-tertiary);
}
.summary-card__note {
  margin-top: var(--space-3);
  font-size: var(--text-xs);
}
.notice-list {
  margin: var(--space-2) 0 0;
  padding-left: 18px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.6;
}
/* 五维明细与素质分布雷达左右整合：宽屏左卡右图，减少雷达卡片单独占行造成的大片留白 */
.profile-overview {
  display: grid;
  grid-template-columns: minmax(0, 1.28fr) minmax(0, 0.92fr);
  gap: var(--space-4);
  /* 高度以左侧五维卡片列为准，右侧雷达卡片拉伸对齐 */
  align-items: stretch;
}
.dim-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
  align-content: start;
  align-items: stretch;
}
/* 五张维度卡两列平行排布；最后一张（力量）撑满容器，不留下半行空白 */
.dim-grid > .dim-card:last-child:nth-child(odd) {
  grid-column: 1 / -1;
}
.profile-chart {
  min-width: 0;
  display: flex;
  flex-direction: column;
}
/* 雷达主体为方形布局，在右栏卡片内居中限宽；纵向撑满卡片，供操作按钮沉到底部 */
.profile-chart__figure {
  flex: 1;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 620px;
  margin-inline: auto;
}
.profile-chart :deep(.echart) {
  flex: 1;
}
/* 画像长描述仅保留给读屏器（aria-describedby），界面不再显示这一行文字 */
.profile-chart :deep(.echart__description) {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
/* 导出 PNG / 查看数据表同行靠右下角布置；按钮外观统一由 EChart 组件提供 */
.profile-chart :deep(.echart__table-panel) {
  margin-top: auto;
  align-self: flex-end;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}
.dim-card {
  padding: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.dim-card__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-2);
}
.dim-card__title {
  min-width: 0;
}
.dim-card__aside {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
  flex-shrink: 0;
}
.dim-card__basis {
  line-height: 1;
}
.dim-card__basis :deep(.page-help) {
  white-space: nowrap;
}
.dim-card__code {
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}
.dim-card h3 {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}
.dim-card__note,
.dim-card__empty {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.6;
}
/* 卡片因同行拉伸而高于内容时，末尾说明文字沉到卡片底部，与相邻卡片说明对齐 */
.dim-card__note {
  margin-top: auto;
}
.dim-card__items {
  margin-top: 2px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.dim-item {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 6px 8px;
  background: var(--color-bg-muted);
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
  flex-shrink: 0;
  min-width: 0;
}
.dim-item span {
  color: var(--color-text-secondary);
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dim-item strong {
  margin-left: auto;
  color: var(--color-text-primary);
  font-weight: 500;
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}
.dim-item em {
  font-style: normal;
  color: var(--color-primary);
  font-weight: 600;
  min-width: 52px;
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}
.two-col {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-4);
}
.body-col {
  display: flex;
  flex-direction: column;
}
.body-col__dim {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.body-col__dim:last-child {
  flex: 1;
}
.body-col__dim + .body-col__dim {
  margin-top: var(--space-2);
}
.body-col .dim-card__note {
  margin-top: auto;
}
.body-col .dim-card__head h3 {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}
.rank-list {
  list-style: none;
  margin: var(--space-2) 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.rank-list li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
}
.rank-list__idx {
  width: 20px;
  height: 20px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-sm);
  background: var(--color-bg-muted);
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  font-family: var(--font-mono);
}
.rank-list__name {
  color: var(--color-text-primary);
  font-weight: 500;
}
.rank-list li > .num:nth-last-child(2) {
  margin-left: auto;
  color: var(--color-text-secondary);
}
.rank-list li > strong {
  color: var(--color-primary);
  min-width: 52px;
  text-align: right;
}
.focus-note {
  margin-top: var(--space-2);
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.6;
}
.focus-note--tie {
  color: var(--color-warning);
  background: var(--color-warning-soft);
  border: 1px solid var(--color-warning-border);
  border-radius: var(--radius-md);
  padding: 8px 10px;
}
.sim-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.sim-form {
  display: flex;
  align-items: flex-end;
  gap: var(--space-4);
  flex-wrap: wrap;
}
.sim-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  font-weight: 500;
}
.sim-hint {
  font-size: var(--text-xs);
}
.sim-error {
  font-size: var(--text-sm);
  color: var(--color-danger);
}
.sim-result {
  margin-top: var(--space-2);
  border: 1px solid var(--color-primary-border);
  background: var(--color-bg-muted);
  border-radius: var(--radius-xl);
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.sim-result__head {
  display: flex;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
  align-items: flex-start;
}
.sim-result__badge {
  display: inline-block;
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--color-primary);
  background: var(--color-primary-soft);
  border: 1px solid var(--color-primary-border);
  padding: 2px 6px;
  border-radius: var(--radius-sm);
}
.sim-result h3 {
  margin-top: 6px;
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}
.sim-result__delta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}
.sim-result__delta strong {
  font-size: 26px;
  color: var(--color-primary);
  line-height: 1.1;
}
.sim-result__delta em {
  font-style: normal;
  font-weight: 600;
  color: var(--color-success);
}
.sim-result__delta--down strong {
  color: var(--color-danger);
}
.sim-result__delta--down em {
  color: var(--color-danger);
}
.sim-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-3);
}
.sim-cell {
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}
.sim-cell strong {
  font-size: var(--text-md);
  color: var(--color-text-primary);
  font-weight: 600;
}
.sim-cell p {
  line-height: 1.55;
  color: var(--color-text-secondary);
}
.sim-cell--accent {
  border-color: var(--color-primary-border);
  background: var(--color-primary-soft);
}
.sim-result__note {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.65;
}
.sim-result__time {
  font-size: var(--text-2xs);
}
@media (max-width: 1280px) {
  .profile-overview {
    grid-template-columns: 1fr;
  }
  .dim-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 640px) {
  .dim-grid {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 1240px) {
  .two-col {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 960px) {
  .two-col,
  .sim-grid {
    grid-template-columns: 1fr;
  }
}
</style>