<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Download, RefreshRight, MagicStick, WarnTriangleFilled, CircleCheck, Printer } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import {
  evaluateQuality,
  explainReport,
  exportLayeredReport,
  getLayeredReport,
  getQualityEvaluation,
  type AiLayerView,
  type LayeredReportView,
  type QualityView,
} from '@/api/ext'
import { ApiError } from '@/api/http'
import { downloadBlob, formatDateTime, formatScore, fixed } from '@/utils/format'
import { itemDirectionLabel, itemPrecisionLabel, itemSexLabel, itemStageLabel } from '@/utils/itemMeta'
import { emitXiaoXiPetEvent } from '@/utils/xiaoXiPetBus'

const loading = ref(true)
const loadError = ref('')
const report = ref<LayeredReportView | null>(null)
const explaining = ref(false)
const exporting = ref(false)

const qualityLoading = ref(true)
const quality = ref<QualityView | null>(null)
const qualityError = ref('')
const qualitySubmitting = ref(false)
const qualityForm = reactive({
  psychologicalSelfAssessment: '',
  exerciseCheckins: 0,
  laborPracticeHours: 0,
  laborPracticeSummary: '',
})

const AI_STATUS_LABELS: Record<string, string> = {
  SUCCESS: 'AI 生成完成',
  CONFLICT: '存在数值冲突',
  FALLBACK_RULE: '纯规则回退',
  FAILED: '生成失败',
}

function errorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : '请求失败，请稍后重试'
}

async function loadReport() {
  loading.value = true
  loadError.value = ''
  try {
    report.value = await getLayeredReport()
  } catch (err) {
    loadError.value = errorMessage(err)
  } finally {
    loading.value = false
  }
}

async function loadQuality() {
  qualityLoading.value = true
  qualityError.value = ''
  try {
    quality.value = await getQualityEvaluation()
  } catch (err) {
    qualityError.value = errorMessage(err)
  } finally {
    qualityLoading.value = false
  }
}

async function handleExplain() {
  if (explaining.value) return
  explaining.value = true
  try {
    report.value = await explainReport({ testId: report.value?.testId ?? null, refresh: true })
    // 最小桌宠反馈钩子：AI 参考解读/报告更新完成 → happy + point_tip。
    emitXiaoXiPetEvent({ type: 'report-ready' })
    if (report.value.ai?.status === 'CONFLICT') {
      ElMessage.warning('冲突仅提示，以规则层为准')
    } else if (report.value.ai?.status === 'FALLBACK_RULE') {
      ElMessage.info('模型渠道暂不可用，已展示纯规则回退解释')
    } else {
      ElMessage.success('AI 参考解读已更新')
    }
  } catch (err) {
    ElMessage.error(errorMessage(err))
  } finally {
    explaining.value = false
  }
}

async function handleExport() {
  if (exporting.value) return
  exporting.value = true
  try {
    const blob = await exportLayeredReport(report.value?.testId ?? null)
    downloadBlob(blob, `分层报告-${report.value?.testId ?? 'latest'}.csv`)
  } catch (err) {
    ElMessage.error(errorMessage(err))
  } finally {
    exporting.value = false
  }
}

function handlePrintPdf() {
  window.print()
}

function aiTagLabel(ai: AiLayerView): string {
  return ai.aiGenerated ? 'AI生成' : '纯规则回退'
}

function aiTagTone(ai: AiLayerView): 'success' | 'warning' | 'danger' | 'info' {
  if (ai.status === 'SUCCESS') return 'success'
  if (ai.status === 'CONFLICT') return 'warning'
  if (ai.status === 'FALLBACK_RULE') return 'info'
  return 'danger'
}

/** 打印页脚显式标识：AI生成 / 纯规则回退 / 尚无 AI 参考建议，与页面徽标口径一致。 */
function printAiMark(ai: AiLayerView | null): string {
  if (!ai) return '尚无 AI 参考建议'
  if (ai.aiGenerated) return 'AI生成'
  if (ai.status === 'FALLBACK_RULE') return '纯规则回退（非AI生成）'
  if (ai.status === 'FAILED') return '生成失败（无 AI 生成内容）'
  return '非 AI 生成内容'
}

/** 打印页脚校验摘要中的回退/降级说明。 */
function printFallbackSummary(ai: AiLayerView): string {
  const parts: string[] = []
  if (ai.status === 'FALLBACK_RULE') parts.push('纯规则回退，未包含大模型生成内容')
  else if (!ai.aiGenerated) parts.push('非 AI 生成内容')
  else parts.push('未回退')
  if (ai.isFallbackSwitch) parts.push('经主备切换/熔断降级生成')
  if (ai.status === 'CONFLICT') parts.push('冲突仅提示，不采信冲突数值')
  return parts.join('；')
}

async function submitQuality() {
  if (qualitySubmitting.value) return
  if (qualityForm.exerciseCheckins < 0 || qualityForm.laborPracticeHours < 0) {
    ElMessage.warning('打卡次数与劳动实践时长不能为负数')
    return
  }
  qualitySubmitting.value = true
  try {
    quality.value = await evaluateQuality({
      testId: report.value?.testId ?? null,
      psychologicalSelfAssessment: qualityForm.psychologicalSelfAssessment,
      exerciseCheckins: Number(qualityForm.exerciseCheckins) || 0,
      laborPracticeHours: Number(qualityForm.laborPracticeHours) || 0,
      laborPracticeSummary: qualityForm.laborPracticeSummary,
    })
    if (quality.value.ai?.status === 'CONFLICT') {
      ElMessage.warning('冲突仅提示，以规则层为准')
    } else if (quality.value.ai?.status === 'FALLBACK_RULE') {
      ElMessage.info('模型暂不可用，已生成纯规则参考描述')
    } else {
      ElMessage.success('综合素质发展性参考描述已更新')
    }
  } catch (err) {
    if (err instanceof ApiError && err.code === 'PII_DETECTED') {
      ElMessage.error('自评内容包含手机号/身份证号/邮箱等个人信息，请删除后再提交')
    } else {
      ElMessage.error(errorMessage(err))
    }
  } finally {
    qualitySubmitting.value = false
  }
}

function qualityTextList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

onMounted(() => {
  loadReport()
  loadQuality()
})
</script>

<template>
  <div class="ext-page">
    <PageHeader
      eyebrow="学生端 · 分层解读"
      title="体测报告分层解读"
      description="实测与规则结果只读展示。AI 解读仅供参考，数值冲突会记录并提示，保留原文，以规则层为准。"
    >
      <template #actions>
        <el-button class="no-print" :disabled="!report" @click="handlePrintPdf">
          <el-icon><Printer /></el-icon><span>打印 / 导出 PDF</span>
        </el-button>
        <el-button class="no-print" :disabled="!report" :loading="exporting" @click="handleExport">
          <el-icon><Download /></el-icon><span>导出分层 CSV</span>
        </el-button>
        <el-button class="no-print" type="primary" :disabled="!report" :loading="explaining" @click="handleExplain">
          <el-icon><RefreshRight /></el-icon><span>{{ report?.ai ? '重新生成 AI 解读' : '生成 AI 解读' }}</span>
        </el-button>
      </template>
    </PageHeader>

    <StatePanel v-if="loading" type="loading" />
    <StatePanel v-else-if="loadError" type="error" title="报告加载失败" :description="loadError" @retry="loadReport" />

    <template v-else-if="report">
      <div class="print-only print-letterhead">
        <div>
          <strong>体质健康测试分层报告</strong>
          <span>学生端打印件 · 测试记录 #{{ report.testId }}</span>
        </div>
        <span class="print-letterhead__mark">{{ report.ai?.aiGenerated ? '含 AI 生成内容（已标识）' : report.ai ? '含规则解释（非 AI 生成）' : '尚无 AI 参考建议' }}</span>
      </div>

      <section class="summary-strip">
        <div class="summary-strip__item">
          <span>规则总分</span>
          <strong>{{ formatScore(report.total) }}</strong>
        </div>
        <div class="summary-strip__item">
          <span>等级</span>
          <strong>{{ report.grade || '—' }}</strong>
        </div>
        <div class="summary-strip__item">
          <span>已测项目</span>
          <strong>{{ report.measured.length }} 项</strong>
        </div>
        <div class="summary-strip__item">
          <span>AI 标识</span>
          <div class="summary-strip__tags">
            <StatusTag v-if="report.ai" :status="report.ai.status" :label="aiTagLabel(report.ai)" :dot="true" />
            <StatusTag v-else status="NONE" label="尚未生成" subtle />
          </div>
        </div>
      </section>

      <div class="layer-grid">
        <section class="panel">
          <div class="panel__head">
            <div>
              <h2>第一层 · 实测结果</h2>
            </div>
            <div class="panel__head__side">
              <PageHelpTip label="实测说明" content="原始录入成绩，只读，不被任何 AI 输出覆盖" />
              <StatusTag status="READONLY" label="只读事实" subtle />
            </div>
          </div>
          <el-table :data="report.measured" size="small" stripe>
            <el-table-column label="测试项目" min-width="112">
              <template #default="{ row }">
                <strong>{{ row.itemName }}</strong>
                <details><summary>项目编码</summary><div class="measured-code mono">{{ row.itemCode }}</div></details>
              </template>
            </el-table-column>
            <el-table-column label="实测值" min-width="96">
              <template #default="{ row }">
                <span class="mono">{{ fixed(row.value, 2) }}</span>
                <span class="unit">{{ row.unit || '' }}</span>
              </template>
            </el-table-column>
            <el-table-column label="考核数据字典" min-width="236">
              <template #default="{ row }">
                <div class="measured-dict">
                  <span v-if="row.category" class="measured-dict__tag">{{ row.category }}</span>
                  <span class="measured-dict__tag">{{ itemPrecisionLabel(row) }}</span>
                  <span class="measured-dict__tag">{{ itemDirectionLabel(row.direction) }}</span>
                  <span class="measured-dict__tag">{{ itemSexLabel(row.sexScope) }} · {{ itemStageLabel(row.stageScope) }}</span>
                </div>
                <div v-if="row.standardSource" class="measured-dict__source">标准来源：{{ row.standardSource }}</div>
                <div v-if="row.description" class="measured-dict__source">说明：{{ row.description }}</div>
              </template>
            </el-table-column>
          </el-table>
        </section>

        <section class="panel">
          <div class="panel__head">
            <div>
              <h2>第二层 · 规则计算结果</h2>
            </div>
            <div class="panel__head__side">
              <PageHelpTip label="规则说明" content="按当前评分规则版本计算，作为冲突比对唯一依据" />
              <StatusTag status="READONLY" label="只读计算" subtle />
            </div>
          </div>
          <el-table :data="report.ruleResult" size="small" stripe>
            <el-table-column prop="itemName" label="测试项目" min-width="120" />
            <el-table-column label="得分" width="84">
              <template #default="{ row }"><span class="mono">{{ formatScore(row.points) }}</span></template>
            </el-table-column>
            <el-table-column label="权重" width="84">
              <template #default="{ row }"><span class="mono">{{ row.weight ?? '—' }}</span></template>
            </el-table-column>
            <el-table-column label="贡献分" width="92">
              <template #default="{ row }"><span class="mono">{{ formatScore(row.contribution) }}</span></template>
            </el-table-column>
            <el-table-column label="规则区间" min-width="120">
              <template #default="{ row }">
                <span class="mono">[{{ row.rangeLower ?? '—' }}, {{ row.rangeUpper === null || row.rangeUpper === undefined ? '+∞' : row.rangeUpper }})</span>
              </template>
            </el-table-column>
          </el-table>
        </section>
      </div>

      <section class="panel ai-panel">
        <div class="panel__head">
          <div>
            <h2>第三层 · AI 参考建议</h2>
          </div>
          <div class="panel__head__side">
            <PageHelpTip label="AI 说明" content="仅依据脱敏快照生成，不替代实测数据与规则计算" />
            <div class="ai-panel__badges">
              <StatusTag v-if="report.ai" :status="report.ai.status" :label="AI_STATUS_LABELS[report.ai.status] || report.ai.status" />
              <StatusTag v-else status="NONE" label="尚无 AI 输出" subtle />
            </div>
          </div>
        </div>

        <div v-if="!report.ai" class="empty-inline">
          <el-icon><MagicStick /></el-icon>
          <div>
            <strong>尚未生成 AI 参考解读</strong>
            <p>点击右上角「生成 AI 解读」后，将调用已配置的模型渠道；若渠道不可用，会自动回退为纯规则解释。</p>
          </div>
        </div>

        <template v-else>
          <div class="ai-meta">
            <span class="ai-chip" :class="`ai-chip--${aiTagTone(report.ai)}`">{{ aiTagLabel(report.ai) }}</span>
            <span>状态：{{ AI_STATUS_LABELS[report.ai.status] || report.ai.status }}</span>
            <span>渠道：{{ report.ai.providerCode || '无（纯规则回退）' }}</span>
            <span>模型名：{{ report.ai.actualModelVersion || '—' }}</span>
            <span>Prompt 版本：{{ report.ai.promptVersion }}</span>
            <span v-if="report.ai.isFallbackSwitch">经主备切换/熔断降级生成</span>
            <span>生成时间：{{ formatDateTime(report.ai.createdAt) }}</span>
          </div>

          <div class="provenance-block">
            <div class="provenance-block__head">
              <strong class="ai-explicit-mark">{{ report.ai.aiGenerated ? 'AI生成' : '纯规则回退（非AI生成）' }}</strong>
              <span>生成标识与内容摘要（打印与导出时保留）</span>
            </div>
            <dl class="provenance-grid">
              <div>
                <dt>模型名</dt>
                <dd>{{ report.ai.actualModelVersion || '—（规则模板）' }}</dd>
              </div>
              <div>
                <dt>渠道</dt>
                <dd>{{ report.ai.providerCode || '无（纯规则回退）' }}</dd>
              </div>
              <div>
                <dt>Prompt 版本</dt>
                <dd class="mono">{{ report.ai.promptVersion }}</dd>
              </div>
              <div>
                <dt>生成时间</dt>
                <dd>{{ formatDateTime(report.ai.createdAt) }}</dd>
              </div>
              <div class="provenance-grid__wide">
                <dt>SHA-256 摘要</dt>
                <dd class="mono digest">{{ report.ai.contentDigest || '—' }}</dd>
              </div>
            </dl>
          </div>

          <div v-if="report.ai.status === 'FALLBACK_RULE'" class="notice notice--info">
            <el-icon><CircleCheck /></el-icon>
            <span>当前模型渠道不可用或输出未通过校验，已展示纯规则回退解释，不包含大模型生成内容。</span>
          </div>

          <div v-if="report.ai.status === 'CONFLICT' || report.conflicts.length > 0" role="alert" class="conflict-box">
            <div class="conflict-box__title">
              <el-icon><WarnTriangleFilled /></el-icon>
              <strong>冲突仅提示，以规则层为准</strong>
            </div>
            <p>以下数值声明与实际规则结果不符，系统已保留原始实测与规则结果，AI 文本仅作参考，不采信冲突数值。</p>
            <ul>
              <li v-for="(c, idx) in report.conflicts" :key="idx">
                <span class="mono">{{ c.itemCode || 'TOTAL' }}</span>
                ：模型声称 <strong class="mono">{{ c.claimed }}</strong>，规则实际 <strong class="mono">{{ c.actual }}</strong>
                <em>{{ c.message }}</em>
              </li>
            </ul>
          </div>

          <div v-if="report.ai.output" class="advice">
            <div class="advice__summary">
              <h3>总体解读</h3>
              <p>{{ report.ai.output.summary || '—' }}</p>
            </div>
            <div v-if="qualityTextList(report.ai.output.strengths).length" class="advice__cols">
              <div>
                <h3>优势与积极表现</h3>
                <ul>
                  <li v-for="(s, i) in qualityTextList(report.ai.output.strengths)" :key="i">{{ s }}</li>
                </ul>
              </div>
              <div>
                <h3>改进建议</h3>
                <ul>
                  <li v-for="(s, i) in qualityTextList(report.ai.output.suggestions)" :key="i">{{ s }}</li>
                </ul>
              </div>
            </div>
            <div v-if="report.ai.output.boundaryNote" class="advice__boundary">
              <strong>边界说明：</strong>{{ report.ai.output.boundaryNote }}
            </div>
          </div>

          <p class="disclaimer"><strong>AI 标识与免责声明：</strong>{{ report.ai.disclaimerText }}</p>
        </template>
      </section>

      <section class="panel quality-panel">
        <div class="panel__head">
          <div>
            <h2>综合素质发展性参考描述（F7）</h2>
          </div>
          <PageHelpTip
            label="评价说明"
            content="结合体测与自报锻炼、劳动实践做发展性描述，仅供综合素质评价参考，不作为评价结论，不构成心理或医疗诊断。"
          />
        </div>

        <div class="quality-grid">
          <div class="quality-form no-print">
            <label class="field">
              <span>心理自评 / 状态简述（选填，不得填写手机号、身份证号、邮箱）</span>
              <el-input
                v-model="qualityForm.psychologicalSelfAssessment"
                type="textarea"
                :rows="2"
                maxlength="500"
                show-word-limit
                placeholder="例如：最近学习压力较大，希望规律运动改善状态"
              />
            </label>
            <div class="field-row">
              <label class="field">
                <span>课外锻炼打卡次数（次）</span>
                <el-input-number v-model="qualityForm.exerciseCheckins" :min="0" :max="2000" controls-position="right" />
              </label>
              <label class="field">
                <span>劳动实践时长（小时）</span>
                <el-input-number v-model="qualityForm.laborPracticeHours" :min="0" :max="1000" :step="0.5" controls-position="right" />
              </label>
            </div>
            <label class="field">
              <span>劳动实践概述（选填）</span>
              <el-input
                v-model="qualityForm.laborPracticeSummary"
                type="textarea"
                :rows="2"
                maxlength="300"
                show-word-limit
                placeholder="例如：参与校园清洁与器材整理"
              />
            </label>
            <div class="form-actions">
              <el-button type="primary" :loading="qualitySubmitting" @click="submitQuality">生成发展性参考描述</el-button>
            </div>
          </div>

          <div class="quality-result">
            <StatePanel v-if="qualityLoading" type="loading" compact />
            <StatePanel v-else-if="qualityError" type="error" compact title="评价记录加载失败" :description="qualityError" @retry="loadQuality" />
            <div v-else-if="!quality?.ai" class="empty-inline">
              <el-icon><MagicStick /></el-icon>
              <div>
                <strong>尚未生成综合素质评价参考</strong>
                <p>填写左侧自评与锻炼、劳动实践情况后提交生成。</p>
              </div>
            </div>
            <template v-else>
              <div class="ai-meta">
                <span class="ai-chip" :class="`ai-chip--${aiTagTone(quality.ai)}`">{{ aiTagLabel(quality.ai) }}</span>
                <span>状态：{{ AI_STATUS_LABELS[quality.ai.status] || quality.ai.status }}</span>
                <span>渠道：{{ quality.ai.providerCode || '无（纯规则回退）' }}</span>
                <span>模型：{{ quality.ai.actualModelVersion || '—' }}</span>
                <span>生成时间：{{ formatDateTime(quality.ai.createdAt) }}</span>
              </div>
              <div v-if="quality.ai.status === 'CONFLICT' || quality.ai.conflicts?.length" class="conflict-box" role="alert">
                <div class="conflict-box__title">
                  <el-icon><WarnTriangleFilled /></el-icon>
                  <strong>冲突仅提示，以规则层为准</strong>
                </div>
                <p>下方保留 AI 原文，其中的冲突数值不能作为已核验结论。</p>
                <ul>
                  <li v-for="(c, idx) in quality.ai.conflicts" :key="idx">
                    {{ c.itemCode || '总分' }} · 模型声称 {{ c.claimed }}，规则实际 {{ c.actual }}。{{ c.message }}
                  </li>
                </ul>
              </div>
              <div v-if="quality.ai.output" class="advice">
                <div class="advice__summary">
                  <h3>发展性概括</h3>
                  <p>{{ quality.ai.output.summary || '—' }}</p>
                </div>
                <div class="advice__cols">
                  <div>
                    <h3>发展优势</h3>
                    <ul>
                      <li v-for="(s, i) in qualityTextList(quality.ai.output.strengths)" :key="i">{{ s }}</li>
                    </ul>
                  </div>
                  <div>
                    <h3>成长方向</h3>
                    <ul>
                      <li v-for="(s, i) in qualityTextList(quality.ai.output.growthDirections)" :key="i">{{ s }}</li>
                    </ul>
                  </div>
                </div>
                <div v-if="quality.ai.output.boundaryNote" class="advice__boundary">
                  <strong>边界说明：</strong>{{ quality.ai.output.boundaryNote }}
                </div>
              </div>
              <p class="disclaimer"><strong>AI 标识与免责声明：</strong>{{ quality.ai.disclaimerText }}</p>
            </template>
          </div>
        </div>
      </section>

      <footer class="print-only print-footer" aria-label="打印页脚：三层结构与生成标识">
        <div class="print-footer__head">
          <strong>打印页脚 · 三层结构与生成标识</strong>
          <span>仅打印 / 导出 PDF 时显示</span>
        </div>

        <dl class="print-footer__layers">
          <div>
            <dt>第一层 · 实测结果</dt>
            <dd>共 {{ report.measured.length }} 项实测记录（只读事实，不被 AI 输出覆盖）</dd>
          </div>
          <div>
            <dt>第二层 · 规则计算结果</dt>
            <dd>
              {{ report.ruleResult.length }} 项规则得分 · 总分 {{ formatScore(report.total) }} · 等级 {{ report.grade || '—' }}
            </dd>
          </div>
          <div>
            <dt>第三层 · AI 参考建议</dt>
            <dd>{{ report.ai ? `1 份参考解读 · ${printAiMark(report.ai)}` : '0 份 · 尚无 AI 参考建议' }}</dd>
          </div>
        </dl>

        <div class="print-footer__ai">
          <strong class="ai-explicit-mark">{{ printAiMark(report.ai) }}</strong>
          <template v-if="report.ai">
            <span>模型名：{{ report.ai.actualModelVersion || '—（规则模板）' }}</span>
            <span>Prompt 版本：{{ report.ai.promptVersion || '—' }}</span>
            <span>生成时间：{{ formatDateTime(report.ai.createdAt) }}</span>
          </template>
          <span v-else>尚未生成 AI 参考建议，无模型名、Prompt 版本与生成时间。</span>
        </div>

        <div class="print-footer__verify">
          <div class="print-footer__verify-head">
            <strong>校验摘要</strong>
            <span>AI 状态、数值冲突、回退/降级与内容摘要（SHA-256）</span>
          </div>
          <template v-if="report.ai">
            <dl class="print-footer__grid">
              <div>
                <dt>AI 状态</dt>
                <dd>{{ report.ai.status }}（{{ AI_STATUS_LABELS[report.ai.status] || report.ai.status }}）</dd>
              </div>
              <div>
                <dt>数值冲突</dt>
                <dd>{{ report.conflicts.length }} 项{{ report.conflicts.length ? '（仅提示，以规则层为准）' : '（无数值冲突）' }}</dd>
              </div>
              <div>
                <dt>回退/降级</dt>
                <dd>{{ printFallbackSummary(report.ai) }}</dd>
              </div>
              <div>
                <dt>内容摘要（SHA-256）</dt>
                <dd class="mono digest">{{ report.ai.contentDigest || '—' }}</dd>
              </div>
            </dl>
            <div v-if="report.conflicts.length" class="print-footer__conflicts">
              <span>冲突明细（仅提示，以规则层为准）：</span>
              <ul>
                <li v-for="(c, idx) in report.conflicts" :key="idx">
                  <span class="mono">{{ c.itemCode || 'TOTAL' }}</span>：模型声称 {{ c.claimed || '—' }}，规则实际
                  {{ c.actual || '—' }}。{{ c.message }}
                </li>
              </ul>
            </div>
          </template>
          <p v-else class="print-footer__empty">
            尚无 AI 输出：无 AI 状态、数值冲突、回退/降级与内容摘要可校验；第一、二层实测与规则结果仍为准。
          </p>
        </div>

        <p class="print-footer__note">
          打印页脚仅用于留存报告三层结构与 AI 生成标识；AI 内容仅供参考，数值冲突仅提示、以第二层规则结果为准，不替代实测数据与规则计算。
        </p>
      </footer>
    </template>
  </div>
</template>

<style scoped>
.ext-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  min-width: 0;
}

.print-only {
  display: none;
}

/* 打印页脚：基础样式不设置 display，确保屏幕浏览时仍由 .print-only 隐藏 */
.print-footer {
  border-top: 2px solid var(--color-text-primary);
  padding-top: 8px;
  font-size: 10px;
  line-height: 1.55;
  color: var(--color-text-secondary);
  break-inside: avoid;
}

.print-footer__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 10px;
  flex-wrap: wrap;
}

.print-footer__head strong {
  font-size: 11px;
  color: var(--color-text-primary);
}

.print-footer__head span {
  font-size: 9px;
  color: var(--color-text-tertiary);
}

.print-footer__layers {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px 8px;
  margin: 0;
}

.print-footer__layers > div {
  min-width: 0;
  border: 1px solid var(--color-border);
  padding: 4px 6px;
}

.print-footer__layers dt {
  font-size: 9px;
  font-weight: 600;
  color: var(--color-text-primary);
}

.print-footer__layers dd {
  margin: 2px 0 0;
  font-size: 9px;
  overflow-wrap: anywhere;
}

.print-footer__ai {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 10px;
}

.print-footer__verify {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.print-footer__verify-head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 8px;
}

.print-footer__verify-head strong {
  font-size: 10px;
  color: var(--color-text-primary);
}

.print-footer__verify-head span {
  font-size: 9px;
  color: var(--color-text-tertiary);
}

.print-footer__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px 10px;
  margin: 0;
}

.print-footer__grid > div {
  display: flex;
  gap: 4px;
  min-width: 0;
}

.print-footer__grid dt {
  flex: 0 0 auto;
  color: var(--color-text-tertiary);
}

.print-footer__grid dd {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
}

.print-footer__conflicts {
  font-size: 9px;
  color: var(--color-text-secondary);
}

.print-footer__conflicts ul {
  margin: 2px 0 0;
  padding-left: 14px;
}

.print-footer__conflicts li {
  margin-top: 2px;
  overflow-wrap: anywhere;
}

.print-footer__empty {
  margin: 0;
  font-size: 9px;
  color: var(--color-text-secondary);
}

.print-footer__note {
  margin: 0;
  font-size: 9px;
  line-height: 1.5;
  color: var(--color-text-tertiary);
  border-top: 1px dashed var(--color-border);
  padding-top: 4px;
}

.provenance-block {
  border: 0;
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.provenance-block__head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.ai-explicit-mark {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-sm);
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.02em;
  background: var(--color-bg-surface);
}

.provenance-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px var(--space-3);
  margin: 0;
}

.provenance-grid > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.provenance-grid dt {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.provenance-grid dd {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--color-text-primary);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.provenance-grid__wide {
  grid-column: 1 / -1;
}

.digest {
  word-break: break-all;
  font-size: var(--text-2xs);
}

.summary-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
}

.summary-strip__item {
  background: var(--color-bg-muted);
  border: 0;
  border-radius: var(--radius-xl);
  padding: 12px 16px;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.summary-strip__item span {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.summary-strip__item strong {
  font-size: var(--text-lg);
  color: var(--color-text-primary);
  font-weight: 600;
}

.summary-strip__tags {
  min-height: 24px;
  display: flex;
  align-items: center;
}

.layer-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-5);
}

.layer-grid > * {
  min-width: 0;
}

.panel {
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  padding: 14px 18px;
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  max-width: 100%;
}

.panel__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
}

.panel__head__side {
  display: flex;
  align-items: center;
  gap: var(--space-2);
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
  line-height: 1.5;
}

.mono {
  font-family: var(--font-mono);
}

.unit {
  margin-left: 4px;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
}

.measured-code {
  margin-top: 2px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.measured-dict {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
}

.measured-dict__tag {
  display: inline-block;
  flex: 0 0 auto;
  padding: 0 5px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-muted);
  border: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-2xs);
  line-height: 1.55;
  white-space: nowrap;
}

.measured-dict__tag:last-child {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 100%;
}

.measured-dict__source {
  margin-top: 3px;
  font-size: var(--text-2xs);
  line-height: 1.5;
  color: var(--color-text-tertiary);
  overflow-wrap: anywhere;
}

/* 表格单元格：字典标签与来源说明换行完整展示，不做单行省略 */
.layer-grid :deep(.cell) {
  white-space: normal;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.layer-grid :deep(.cell > strong),
.layer-grid :deep(.measured-code),
.layer-grid :deep(.measured-dict__source) {
  display: block;
  max-width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
}

.ai-panel__badges {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.empty-inline {
  display: flex;
  gap: var(--space-3);
  align-items: flex-start;
  padding: var(--space-4);
  border: 1px dashed var(--color-border-strong);
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
}

.empty-inline .el-icon {
  font-size: var(--text-xl);
  color: var(--color-primary);
  margin-top: 2px;
}

.empty-inline strong {
  display: block;
  color: var(--color-text-primary);
  font-size: var(--text-base);
}

.empty-inline p {
  margin-top: 4px;
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
  line-height: 1.6;
}

.ai-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--color-border-light);
}

.ai-chip {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border-radius: var(--radius-pill);
  font-weight: 600;
  font-size: var(--text-xs);
  border: 1px solid var(--color-border);
}

.ai-chip--success {
  color: var(--color-success);
  background: var(--color-success-soft);
  border-color: var(--color-success-border);
}

.ai-chip--warning {
  color: var(--color-warning);
  background: var(--color-warning-soft);
  border-color: var(--color-warning-border);
}

.ai-chip--info {
  color: var(--color-info);
  background: var(--color-info-soft);
  border-color: var(--color-info-border);
}

.ai-chip--danger {
  color: var(--color-danger);
  background: var(--color-danger-soft);
  border-color: var(--color-danger-border);
}

.notice {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  border: 1px solid var(--color-border);
}

.notice--info {
  color: var(--color-info);
  background: var(--color-info-soft);
  border-color: var(--color-info-border);
}

.conflict-box {
  padding: var(--space-3);
  border-radius: var(--radius-md);
  background: var(--color-warning-soft);
  border: 1px solid var(--color-warning-border);
  color: var(--color-text-primary);
  font-size: var(--text-sm);
}

.conflict-box__title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-warning);
}

.conflict-box p {
  margin-top: var(--space-2);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: 1.6;
}

.conflict-box ul {
  margin-top: var(--space-2);
  padding-left: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.conflict-box em {
  display: block;
  font-style: normal;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
}

.advice {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.advice h3 {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
  margin-bottom: var(--space-1);
}

.advice__summary p {
  font-size: var(--text-base);
  line-height: 1.62;
  color: var(--color-text-secondary);
}

.advice__cols {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4);
}

.advice__cols ul {
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--text-sm);
  line-height: 1.62;
  color: var(--color-text-secondary);
}

.advice__boundary {
  padding: var(--space-3);
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  border: 0;
  font-size: var(--text-xs);
  line-height: 1.62;
  color: var(--color-text-secondary);
}

.disclaimer {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.6;
  border-top: 1px dashed var(--color-border);
  padding-top: var(--space-3);
}

.quality-grid {
  display: grid;
  grid-template-columns: 340px minmax(0, 1fr);
  gap: var(--space-5);
}

.quality-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.field-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.field :deep(.el-input-number) {
  width: 100%;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
}

.quality-result {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

@media (max-width: 1100px) {
  .layer-grid,
  .quality-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .summary-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .advice__cols {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .provenance-grid {
    grid-template-columns: 1fr;
  }
}

@media print {
  @page {
    size: A4;
    margin: 14mm 12mm;
  }

  :global(.sidebar),
  :global(.topbar),
  :global(.shell__backdrop) {
    display: none !important;
  }

  :global(.main) {
    margin-left: 0 !important;
    min-height: auto !important;
  }

  :global(.content) {
    max-width: none !important;
    padding: 0 !important;
  }

  :global(.page-head__actions),
  :global(.page-help),
  .no-print,
  .quality-form {
    display: none !important;
  }

  .print-only {
    display: block;
  }

  .print-footer {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 2px;
  }

  .print-footer__layers > div,
  .print-footer__ai,
  .print-footer__verify {
    break-inside: avoid;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .ext-page {
    gap: 10px;
    color: var(--color-text-primary);
  }

  .print-letterhead {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    padding-bottom: 8px;
    border-bottom: 2px solid var(--color-text-primary);
    margin-bottom: 4px;
  }

  .print-letterhead div {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .print-letterhead strong {
    font-size: 16px;
    color: var(--color-text-primary);
  }

  .print-letterhead span {
    font-size: 10px;
    color: var(--color-text-secondary);
  }

  .print-letterhead__mark {
    border: 1px solid var(--color-text-primary);
    padding: 2px 6px;
    font-weight: 600;
    white-space: nowrap;
  }

  .summary-strip {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
  }

  .summary-strip__item,
  .panel {
    box-shadow: none;
    border: 1px solid var(--color-border);
    border-radius: 0;
    padding: 10px 12px;
    break-inside: avoid;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .summary-strip__item strong {
    font-size: 14px;
  }

  .layer-grid,
  .quality-grid {
    grid-template-columns: 1fr;
    gap: 10px;
  }

  .panel__head h2 {
    font-size: 13px;
  }

  .panel__head p,
  .advice__summary p,
  .advice__cols ul,
  .disclaimer,
  .provenance-grid dd {
    color: var(--color-text-secondary);
  }

  .ai-meta,
  .provenance-block,
  .conflict-box,
  .advice__summary,
  .advice__cols,
  .empty-inline {
    break-inside: avoid;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .provenance-block {
    background: var(--color-bg-surface);
    border: 1px solid var(--color-border-strong);
  }

  .ai-explicit-mark {
    color: var(--color-text-primary);
    border: 1.5px solid var(--color-text-primary);
    background: var(--color-bg-surface);
  }

  .ai-chip {
    color: var(--color-text-primary);
    background: var(--color-bg-surface);
    border: 1px solid var(--color-text-primary);
  }

  .notice,
  .conflict-box,
  .advice__boundary {
    border: 1px solid var(--color-border);
    background: var(--color-bg-surface);
    color: var(--color-text-secondary);
  }

  .advice__cols {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }

  :deep(.el-table) {
    font-size: 11px;
    color: var(--color-text-primary);
    --el-table-border-color: var(--color-border);
    --el-table-header-bg-color: var(--color-bg-muted);
    --el-table-row-hover-bg-color: transparent;
  }

  :deep(.el-table th.el-table__cell) {
    background: var(--color-bg-muted) !important;
    color: var(--color-text-primary) !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  :deep(.el-table td.el-table__cell),
  :deep(.el-table .cell) {
    color: var(--color-text-primary);
  }

  :deep(.el-table__inner-wrapper::before) {
    display: none;
  }

  .quality-panel {
    break-before: auto;
  }
}
</style>
