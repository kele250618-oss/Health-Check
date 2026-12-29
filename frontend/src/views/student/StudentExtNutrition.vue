<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowRight, Food, InfoFilled, KnifeFork, RefreshRight } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import StatePanel from '@/components/StatePanel.vue'
import {
  generateNutrition,
  getLatestNutrition,
  getNutritionHistory,
  type NutritionView,
} from '@/api/ext'
import { ApiError } from '@/api/http'
import { formatDateTime, trimNumber } from '@/utils/format'

const router = useRouter()

const form = reactive({
  heightCm: 175,
  weightKg: 70,
  bodyFatPercent: 18,
  sex: 'MALE' as 'MALE' | 'FEMALE',
  age: 20,
  trainingLoad: 'MODERATE' as 'LOW' | 'MODERATE' | 'HIGH' | 'VERY_HIGH',
})

const LOAD_LABELS: Record<string, string> = {
  LOW: '低（每周 1–2 次轻量活动）',
  MODERATE: '中（每周 3–4 次中等强度）',
  HIGH: '高（每周 5–6 次中高强度）',
  VERY_HIGH: '很高（每日训练或专项训练）',
}

const loading = ref(true)
const loadError = ref('')
const generating = ref(false)
const advice = ref<NutritionView | null>(null)
const history = ref<NutritionView[]>([])

const target = computed(() => advice.value?.calcTargetRange || null)
const combos = computed(() => advice.value?.foodCombos || null)

function errorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : '请求失败，请稍后重试'
}

async function loadLatest() {
  loading.value = true
  loadError.value = ''
  try {
    const latest = await getLatestNutrition()
    advice.value = latest.advice
    history.value = await getNutritionHistory()
  } catch (err) {
    loadError.value = errorMessage(err)
  } finally {
    loading.value = false
  }
}

async function handleGenerate() {
  if (generating.value) return
  if (!form.heightCm || !form.weightKg || !form.age) {
    ElMessage.warning('请完整填写身高、体重、年龄等信息')
    return
  }
  generating.value = true
  try {
    const result = await generateNutrition({ ...form, testId: null })
    advice.value = result
    history.value = [result, ...history.value.filter((h) => h.id !== result.id)].slice(0, 10)
    if (result.status === 'FALLBACK_RULE') {
      ElMessage.info('模型渠道暂不可用，已使用规则模板生成参考搭配')
    } else {
      ElMessage.success('营养参考搭配已生成')
    }
  } catch (err) {
    ElMessage.error(errorMessage(err))
  } finally {
    generating.value = false
  }
}

function pickHistory(item: NutritionView) {
  advice.value = item
}

onMounted(loadLatest)
</script>

<template>
  <div class="ext-page">
    <PageHeader
      eyebrow="学生端 · 营养参考"
      title="营养目标区间与搭配参考"
      description="先由确定性算法计算每日能量与宏量营养素一般参考区间，模型仅在该区间内生成可替换的三餐组合；不涉及减重缺口、补剂或疾病治疗。"
    />

    <section class="scope-note hc-card" aria-label="页面职责区分说明">
      <div class="scope-note__body">
        <el-icon class="scope-note__icon"><KnifeFork /></el-icon>
        <div class="scope-note__text">
          <strong>本页职责：每日营养目标区间与三餐搭配参考</strong>
          <p>
            按身体信息与训练负荷计算每日能量与宏量营养素目标区间，并生成可替换的三餐搭配参考；具体某餐吃了什么、食物营养查询与校内食堂选餐，请前往「饮食营养参考」。
          </p>
        </div>
      </div>
      <el-button
        class="scope-note__action"
        plain
        size="small"
        :icon="ArrowRight"
        @click="router.push('/student/growth/meals')"
      >
        去「饮食营养参考」
      </el-button>
    </section>

    <div class="nutrition-grid">
      <section class="panel form-panel">
        <div class="panel__head">
          <div>
            <h2>基础信息与训练负荷</h2>
          </div>
          <PageHelpTip label="营养说明" content="计算结果为一般性参考区间，特殊健康状况以医嘱为准。" />
        </div>

        <div class="field-row">
          <label class="field">
            <span>身高（cm）</span>
            <el-input-number v-model="form.heightCm" :min="120" :max="230" :step="0.5" controls-position="right" />
          </label>
          <label class="field">
            <span>体重（kg）</span>
            <el-input-number v-model="form.weightKg" :min="30" :max="250" :step="0.5" controls-position="right" />
          </label>
        </div>
        <div class="field-row">
          <label class="field">
            <span>体脂率（%）</span>
            <el-input-number v-model="form.bodyFatPercent" :min="3" :max="60" :step="0.5" controls-position="right" />
          </label>
          <label class="field">
            <span>年龄（岁）</span>
            <el-input-number v-model="form.age" :min="14" :max="60" controls-position="right" />
          </label>
        </div>
        <div class="field-row">
          <label class="field">
            <span>性别</span>
            <el-select v-model="form.sex">
              <el-option label="男" value="MALE" />
              <el-option label="女" value="FEMALE" />
            </el-select>
          </label>
          <label class="field">
            <span>训练负荷</span>
            <el-select v-model="form.trainingLoad">
              <el-option v-for="(label, key) in LOAD_LABELS" :key="key" :label="label" :value="key" />
            </el-select>
          </label>
        </div>

        <div class="form-actions">
          <el-button type="primary" :loading="generating" @click="handleGenerate">
            <el-icon><Food /></el-icon><span>计算参考区间并生成搭配</span>
          </el-button>
        </div>

        <div v-if="history.length > 0" class="history">
          <h3>历史记录</h3>
          <button
            v-for="h in history"
            :key="h.id"
            type="button"
            class="history-item"
            :class="{ 'history-item--active': advice?.id === h.id }"
            @click="pickHistory(h)"
          >
            <span>#{{ h.id }} · {{ formatDateTime(h.createdAt) }}</span>
            <em>{{ h.aiGenerated ? 'AI生成' : '规则模板' }}</em>
          </button>
        </div>
      </section>

      <section class="panel result-panel">
        <StatePanel v-if="loading" type="loading" compact />
        <StatePanel v-else-if="loadError" type="error" compact title="营养记录加载失败" :description="loadError" @retry="loadLatest" />
        <StatePanel
          v-else-if="!advice || !target"
          type="empty"
          compact
          title="尚未生成营养参考搭配"
          description="填写左侧身高、体重、体脂率、年龄、性别与训练负荷后生成。"
        />

        <template v-else>
          <div class="panel__head">
            <div>
              <h2>本次参考结果</h2>
              <p>{{ formatDateTime(advice.createdAt) }} · 算法版本 {{ advice.calcAlgoVersion }}</p>
            </div>
            <div class="result-badges">
              <span class="ai-chip" :class="advice.aiGenerated ? 'ai-chip--success' : 'ai-chip--info'">{{ advice.aiGenerated ? 'AI生成' : '纯规则模板' }}</span>
              <span v-if="advice.isFallbackSwitch" class="ai-chip ai-chip--warning">经主备切换降级</span>
              <el-button text size="small" @click="loadLatest"><el-icon><RefreshRight /></el-icon><span>刷新</span></el-button>
            </div>
          </div>

          <section class="result-block">
            <div class="block-head">
              <div>
                <h3>每日参考目标</h3>
              </div>
              <div class="block-head__side">
                <PageHelpTip
                  label="目标说明"
                  content="按当前身高、体重、体脂率与训练负荷计算的一般参考区间。"
                />
              </div>
            </div>
            <el-table :data="[
              { name: '每日能量', unit: 'kcal', range: target.energyKcal },
              { name: '蛋白质', unit: 'g', range: target.proteinG },
              { name: '脂肪', unit: 'g', range: target.fatG },
              { name: '碳水化合物', unit: 'g', range: target.carbG },
            ]" size="small" border>
              <el-table-column prop="name" label="营养指标" min-width="110" />
              <el-table-column label="参考区间" min-width="150">
                <template #default="{ row }">
                  <span class="mono">{{ trimNumber(row.range.low, 1) }} ~ {{ trimNumber(row.range.high, 1) }}</span>
                  <span class="unit">{{ row.unit }}</span>
                </template>
              </el-table-column>
            </el-table>
          </section>

          <section class="result-block">
            <div class="block-head">
              <h3>计算依据</h3>
            </div>
            <div class="calc-strip">
              <div class="calc-item">
                <span>基础代谢 BMR</span>
                <strong>{{ trimNumber(target.bmr, 1) }} <small>kcal</small></strong>
              </div>
              <div class="calc-item">
                <span>每日总消耗 TDEE</span>
                <strong>{{ trimNumber(target.tdee, 1) }} <small>kcal</small></strong>
              </div>
              <div class="calc-item">
                <span>BMI</span>
                <strong>{{ trimNumber(target.inputs.bmi, 1) }}</strong>
              </div>
              <div class="calc-item">
                <span>活动系数</span>
                <strong>{{ target.activityFactor }}</strong>
              </div>
            </div>
            <ul class="rationale">
              <li v-for="(r, i) in target.rationale" :key="i">{{ r }}</li>
            </ul>
          </section>

          <section v-if="combos" class="result-block">
            <div class="block-head">
              <div>
                <h3>三餐可替换搭配参考</h3>
              </div>
              <div class="block-head__side">
                <PageHelpTip
                  label="搭配说明"
                  content="在参考区间内给出的示例组合，可替换。"
                />
                <span v-if="advice.providerCode" class="model-note">{{ advice.providerCode }} / {{ advice.actualModelVersion || '—' }}</span>
                <span v-else class="model-note">无 AI 生成 · 规则模板</span>
              </div>
            </div>
            <div class="meal-grid">
              <article v-for="(m, i) in combos.meals" :key="i" class="meal-card">
                <header>
                  <strong>{{ m.name }}</strong>
                  <span class="mono">{{ trimNumber(m.energyKcal, 0) }} kcal</span>
                </header>
                <ul class="foods">
                  <li v-for="(f, j) in m.foods" :key="j">{{ f }}</li>
                </ul>
                <div class="macro-row">
                  <span>蛋白 {{ trimNumber(m.proteinG, 1) }} g</span>
                  <span>脂肪 {{ trimNumber(m.fatG, 1) }} g</span>
                  <span>碳水 {{ trimNumber(m.carbG, 1) }} g</span>
                </div>
              </article>
            </div>
            <div class="combo-total">
              <strong>合计：</strong>
              <span class="mono">{{ trimNumber(combos.total.energyKcal, 0) }} kcal</span>
              <span class="mono">蛋白 {{ trimNumber(combos.total.proteinG, 1) }} g</span>
              <span class="mono">脂肪 {{ trimNumber(combos.total.fatG, 1) }} g</span>
              <span class="mono">碳水 {{ trimNumber(combos.total.carbG, 1) }} g</span>
            </div>
            <div v-if="combos.tips && combos.tips.length" class="tips-box">
              <div class="tips-box__head"><el-icon><InfoFilled /></el-icon><strong>搭配建议</strong></div>
              <ul class="tips">
                <li v-for="(t, i) in combos.tips" :key="i">{{ t }}</li>
              </ul>
            </div>
          </section>

          <p class="disclaimer">
            <el-icon><InfoFilled /></el-icon>
            <span><strong>{{ advice.disclaimerLabel }}：</strong>{{ advice.disclaimerText }}</span>
          </p>
        </template>
      </section>
    </div>
  </div>
</template>

<style scoped>
.ext-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}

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

.nutrition-grid {
  display: grid;
  grid-template-columns: 360px minmax(0, 1fr);
  gap: var(--space-4);
  align-items: start;
}

.panel {
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  padding: var(--space-4);
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.panel__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.panel__head h2 {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}

.panel__head p {
  margin-top: 4px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.field-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.field :deep(.el-input-number),
.field :deep(.el-select) {
  width: 100%;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  padding-top: var(--space-1);
}

.history {
  border-top: 1px solid var(--color-border-light);
  padding-top: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.history h3 {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}

.history-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
  padding: 6px 10px;
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  cursor: pointer;
  text-align: left;
}

.history-item--active {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
}

.history-item em {
  font-style: normal;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  white-space: nowrap;
}

.result-badges {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.ai-chip {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border-radius: var(--radius-pill);
  font-size: var(--text-xs);
  font-weight: 600;
  border: 1px solid var(--color-border);
}

.ai-chip--success { color: var(--color-success); background: var(--color-success-soft); border-color: var(--color-success-border); }
.ai-chip--info { color: var(--color-info); background: var(--color-info-soft); border-color: var(--color-info-border); }
.ai-chip--warning { color: var(--color-warning); background: var(--color-warning-soft); border-color: var(--color-warning-border); }

.calc-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-2);
}

.calc-item {
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  padding: var(--space-2) var(--space-3);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.calc-item span {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.calc-item strong {
  font-size: var(--text-base);
  color: var(--color-text-primary);
  font-family: var(--font-mono);
}

.calc-item small {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  font-weight: 400;
}

.mono {
  font-family: var(--font-mono);
}

.unit {
  margin-left: 4px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.result-block {
  border-top: 1px solid var(--color-border-light);
  padding-top: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.result-block:first-of-type {
  border-top: none;
  padding-top: 0;
}
.block-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.block-head h3 {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}
.block-head__hint {
  margin-top: 2px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.rationale {
  margin: 0;
  padding-left: 16px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: var(--text-xs);
  line-height: 1.65;
  color: var(--color-text-secondary);
}

.model-note {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  font-family: var(--font-mono);
}

.meal-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-3);
}

.meal-card {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: var(--space-3);
  background: var(--color-bg-muted);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.meal-card header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-2);
}

.meal-card header strong {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
}

.meal-card header span {
  font-size: var(--text-xs);
  color: var(--color-primary);
}

.foods {
  padding-left: 16px;
  font-size: var(--text-xs);
  line-height: 1.75;
  color: var(--color-text-secondary);
}

.macro-row {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  border-top: 1px dashed var(--color-border);
  padding-top: var(--space-2);
}

.combo-total {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: var(--text-xs);
}

.combo-total strong {
  font-size: var(--text-sm);
}

.tips-box {
  border: 1px solid var(--color-primary-border);
  background: var(--color-primary-soft);
  border-radius: var(--radius-md);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.tips-box__head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-primary);
}
.tips-box__head .el-icon {
  font-size: 16px;
}
.tips {
  margin: 0;
  padding-left: 16px;
  font-size: var(--text-xs);
  line-height: 1.7;
  color: var(--color-text-secondary);
}

.disclaimer {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  line-height: 1.6;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--color-info-soft);
  border: 1px solid var(--color-info-border);
}
.disclaimer .el-icon {
  flex-shrink: 0;
  margin-top: 2px;
  font-size: 16px;
  color: var(--color-info);
}
.disclaimer strong {
  font-weight: 600;
  color: var(--color-info);
}

@media (max-width: 1100px) {
  .nutrition-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 760px) {
  .meal-grid,
  .calc-strip {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .scope-note__action {
    margin-left: 24px;
  }
}
</style>