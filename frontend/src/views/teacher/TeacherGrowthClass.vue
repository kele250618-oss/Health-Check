<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RefreshRight } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import StatePanel from '@/components/StatePanel.vue'
import { ApiError } from '@/api/http'
import { getClassGrowth } from '@/api/growth'
import type { TeacherClassGrowthResponse } from '@/api/growth'
import { listAccessibleClasses } from '@/api/admin'
import type { ClassView } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { mondayOf, todayIso } from '@/utils/growth'

const auth = useAuthStore()
const isAdmin = computed(() => auth.user?.role === 'ADMIN')
const classes = ref<ClassView[]>([])
const classId = ref<number | null>(null)
const pickedDate = ref(todayIso())
const weekStart = computed(() => mondayOf(pickedDate.value))
const loading = ref(true)
const error = ref('')
const summary = ref<TeacherClassGrowthResponse | null>(null)

async function loadClasses() {
  classes.value = await listAccessibleClasses()
  if (classes.value.length && classId.value === null) classId.value = classes.value[0].id
}

async function load() {
  if (classId.value === null) {
    loading.value = false
    return
  }
  loading.value = true
  error.value = ''
  try {
    summary.value = await getClassGrowth(classId.value, weekStart.value)
  } catch (e) {
    summary.value = null
    error.value = e instanceof ApiError ? e.message : '班级成长汇总加载失败'
  } finally {
    loading.value = false
  }
}

watch([classId, weekStart], () => {
  if (classId.value !== null) load()
})

onMounted(async () => {
  try {
    await loadClasses()
    await load()
  } catch (e) {
    loading.value = false
    error.value = e instanceof ApiError ? e.message : '加载失败'
  }
})
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      :eyebrow="isAdmin ? '管理端 · 治理视角' : '教师端 · 综合提升'"
      title="班级成长汇总"
      :description="isAdmin
        ? '管理员治理视角：可查看全部班级的聚合汇总用于系统核查；仍不展示学生个人明细、负荷或排名，小样本查看会记入审计日志。'
        : '只做班级层面的计数汇总；参与学生少于隐私阈值时整班隐藏，不展示个人完成情况、负荷或解释内容。'"
    >
      <template #actions>
        <el-button :icon="RefreshRight" :loading="loading" @click="load">刷新</el-button>
      </template>
    </PageHeader>

    <section class="hc-card hc-card--padded filter-bar">
      <label class="filter-field">
        <span>{{ isAdmin ? '班级（管理员治理视角：全部班级）' : '班级（仅显示本人获授权班级）' }}</span>
        <el-select v-model="classId" fit-input-width placeholder="选择班级" style="width: 260px">
          <el-option class="filter-field__option" v-for="c in classes" :key="c.id" :label="`${c.name}（${c.academicYear}级）`" :value="c.id" />
        </el-select>
      </label>
      <label class="filter-field">
        <span>周起始（按所选日期所在周的周一）</span>
        <el-date-picker v-model="pickedDate" type="date" value-format="YYYY-MM-DD" :clearable="false" style="width: 160px" />
      </label>
      <span class="filter-note muted">统计周：{{ weekStart }} 起</span>
    </section>

    <StatePanel v-if="loading" type="loading" title="正在汇总班级训练情况" />
    <StatePanel v-else-if="error" type="error" title="暂时无法读取班级汇总" :description="error" @retry="load" />
    <StatePanel v-else-if="!classes.length" type="empty" title="暂无可查看的班级" :description="isAdmin ? '系统中尚未创建班级或分配学生。' : '请联系管理员将你加入班级教师名单。'" />

    <template v-else-if="summary">
      <div v-if="summary.notices.length" class="notice-box">
        <p v-for="(n, i) in summary.notices" :key="i">{{ n }}</p>
      </div>

      <section v-if="summary.suppressed" class="hc-card hc-card--padded suppressed">
        <el-tag type="warning" effect="light">已隐藏班级汇总</el-tag>
        <h2>参与人数不足，为保护隐私不展示汇总</h2>
        <p>{{ summary.suppressMessage }}</p>
        <p class="muted">
          当前参与学生 {{ summary.participantCount }} 人 · 生成计划 {{ summary.planCount }} 份 · 待审核调整 {{ summary.pendingAdjustments }} 条 · 待复核周报 {{ summary.pendingReviews }} 份。
          可以到「计划调整审核」「周报解释复核」处理个人层面的待办。
        </p>
      </section>

      <template v-else>
        <div class="metric-grid">
          <article class="metric-card hc-card">
            <span>参与学生</span>
            <strong class="num">{{ summary.participantCount }} 人</strong>
            <small>生成计划 {{ summary.planCount }} 份</small>
          </article>
          <article class="metric-card hc-card">
            <span>到期课次 / 完成</span>
            <strong class="num">{{ summary.doneSessions }} / {{ summary.dueSessions }}</strong>
            <small>部分完成 {{ summary.partialSessions }} 次单列</small>
          </article>
          <article class="metric-card hc-card">
            <span>班级完成率</span>
            <strong class="num">{{ summary.completionRateText }}</strong>
            <small>按班级已到期课次汇总</small>
          </article>
          <article class="metric-card hc-card">
            <span>待处理事项</span>
            <strong class="num">{{ summary.pendingAdjustments }} / {{ summary.pendingReviews }}</strong>
            <small>调整待审核 / 周报待复核</small>
          </article>
        </div>

        <section class="hc-card hc-card--padded">
          <div class="section-head">
            <div>
              <h3>常见关注项目</h3>
            </div>
            <div class="section-head__side">
              <PageHelpTip
                label="关注项目说明"
                content="按本周计划中目标项目的学生人数排序，仅展示计数，不展示具体学生名单。"
              />
            </div>
          </div>
          <div v-if="summary.commonFocusItems.length" class="focus-list">
            <div v-for="f in summary.commonFocusItems" :key="f.itemCode" class="focus-item">
              <span class="focus-item__name">{{ f.itemName }}</span>
              <span class="focus-item__bar">
                <i :style="{ width: `${Math.max(6, (f.studentCount / Math.max(1, summary.participantCount)) * 100)}%` }"></i>
              </span>
              <strong class="num">{{ f.studentCount }} 人</strong>
            </div>
          </div>
          <StatePanel v-else type="empty" compact title="本周暂无关注项目统计" />
        </section>
      </template>
      <p class="muted foot-note">
        说明：汇总按学生最新计划统计，仅计入已到期课次（不含已取消与尚未到期课次）；完成率 = 已完成课次 / 到期课次，部分完成不折算。
      </p>
    </template>
  </div>
</template>

<style scoped>
.filter-field__option {
  height: auto;
  padding-block: var(--space-2);
  line-height: 1.5;
  white-space: normal;
  overflow-wrap: anywhere;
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
.filter-note {
  padding-bottom: 8px;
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
.suppressed {
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: flex-start;
}
.suppressed h2 {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}
.suppressed p {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.7;
}
.suppressed p.muted {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}
.metric-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-4);
}
.metric-card {
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.metric-card span {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}
.metric-card strong {
  font-size: 24px;
  font-weight: 600;
  color: var(--color-text-primary);
  line-height: 1.2;
}
.metric-card small {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}
.focus-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: var(--space-2);
}
.focus-item {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: var(--text-sm);
}
.focus-item__name {
  width: 110px;
  color: var(--color-text-secondary);
  flex: none;
}
.focus-item__bar {
  flex: 1;
  height: 8px;
  background: var(--color-bg-muted);
  border-radius: var(--radius-sm);
  overflow: hidden;
}
.focus-item__bar i {
  display: block;
  height: 100%;
  background: var(--color-primary);
  border-radius: var(--radius-sm);
}
.focus-item strong {
  width: 52px;
  text-align: right;
  color: var(--color-text-primary);
  font-weight: 600;
}
.foot-note {
  font-size: var(--text-xs);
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