<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import * as echarts from 'echarts/core'
import { BarChart, LineChart } from 'echarts/charts'
import { AriaComponent, GridComponent, LegendComponent, MarkLineComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import type { EChartsOption } from 'echarts'
import { ArrowRight, Download } from '@element-plus/icons-vue'
import { useTheme } from '@/composables/useTheme'
import { chartPalette, chartTheme, type ChartDataTable } from '@/utils/chart'

// FR-06 R10：ECharts 按需注册（柱状/折线 + 网格/悬浮提示/图例/参考线 + Canvas 渲染器），
// 替代全量 `import * as echarts from 'echarts'`，削减 analytics/student 图表 chunk 体积；
// 新增图表类型/组件时需在此同步注册，否则运行时静默缺组件。
echarts.use([AriaComponent, BarChart, LineChart, GridComponent, LegendComponent, MarkLineComponent, TooltipComponent, CanvasRenderer])

/**
 * 图表统一封装：
 * - 短描述：ariaLabel（图表容器可访问名称）
 * - 长描述：ariaDescription（aria-describedby 目标，同时以文本展示，便于读屏与低视力用户）
 * - 数据表回退：dataTable（点击打开右侧抽屉查看，等价数据入口，避免只靠颜色或 Canvas 传达信息；打印时输出打印专用表）
 * - PNG 导出：exportName（逐图下载文件名，建议带规则版本/范围/时间）；defineExpose 暴露 getDataURL/exportPng
 * - 打印：打印样式隐藏导出/查看按钮，输出打印专用数据表（不依赖抽屉状态）
 * 现有调用（只传 option/height/aria-label）保持兼容；不传 exportName 时不渲染导出按钮。
 */
const props = withDefaults(
  defineProps<{
    option: EChartsOption
    height?: string
    ariaLabel?: string
    ariaDescription?: string
    dataTable?: ChartDataTable | null
    tableToggleLabel?: string
    exportName?: string
  }>(),
  {
    height: '280px',
    ariaLabel: '数据图表',
    ariaDescription: '',
    dataTable: null,
    tableToggleLabel: '查看数据表',
    exportName: '',
  },
)

const uid = useId()
const descriptionId = computed(() => `echart-desc-${uid}`)
const tableId = computed(() => `echart-table-${uid}`)
const tableOpen = ref(false)

const hasDescription = computed(() => props.ariaDescription.trim().length > 0)
const hasDataTable = computed(() => !!props.dataTable && props.dataTable.columns.length > 0)
const hasExport = computed(() => props.exportName.trim().length > 0)
const tableColumns = computed(() => props.dataTable?.columns || [])
const tableRows = computed(() => props.dataTable?.rows || [])
const tableCaption = computed(() => props.dataTable?.caption || `${props.ariaLabel}数据表`)

const { resolvedTheme } = useTheme()
const el = ref<HTMLDivElement | null>(null)
let chart: echarts.EChartsType | null = null
let observer: ResizeObserver | null = null
let resizeFrame: number | null = null

const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')

function render() {
  if (!el.value) return
  if (!chart) {
    // 以主题对象初始化，tooltip/图例/坐标轴默认色随深浅主题同步
    chart = echarts.init(el.value, chartTheme())
  }
  chart.setOption({
    ...props.option,
    aria: { enabled: true, label: { description: props.ariaLabel }, decal: { show: true } },
    ...(motion?.matches ? { animation: false } : {}),
  }, true)
}

/** 主题切换后重建实例，让 ECharts 主题默认值（tooltip 背景、图例等）同步刷新。 */
async function reinitializeForTheme() {
  await nextTick()
  chart?.dispose()
  chart = null
  render()
}

/** 侧栏宽度过渡/窗口缩放会连续触发 ResizeObserver；合并到同一帧，只 resize 一次。 */
function scheduleResize() {
  if (resizeFrame !== null) return
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = null
    chart?.resize()
  })
}

function cellText(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  return String(value)
}

function alignClass(align?: 'left' | 'right' | 'center'): string {
  return align === 'right' ? 'is-right' : align === 'center' ? 'is-center' : ''
}

/** 打开数据表侧边抽屉；评分项增多时在抽屉内纵向滚动查看，避免把图表卡片撑开或挤压列宽。 */
function openTable() {
  tableOpen.value = true
}

/**
 * 仅导出用能力：返回当前图表的 PNG DataURL。
 * 背景色取设计令牌 --chart-surface（jsdom/无样式环境则省略，由 ECharts 使用默认背景），不写死色值。
 */
function getPngDataURL(): string | null {
  if (!chart) return null
  const palette = chartPalette()
  return chart.getDataURL({
    type: 'png',
    pixelRatio: 2,
    ...(palette.surface ? { backgroundColor: palette.surface } : {}),
  })
}

/** 文件名兜底清洗：仅保留安全字符并确保 .png 后缀；调用方通常已带范围/规则版本/时间。 */
function normalizeExportName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
  const safe = cleaned || props.ariaLabel || 'chart'
  return safe.toLowerCase().endsWith('.png') ? safe : `${safe}.png`
}

/** 逐图导出当前图表为 PNG；不包含页面标题或筛选区，文件名由调用方给出。 */
function exportPng() {
  if (!chart || !hasExport.value) return
  const url = getPngDataURL()
  if (!url) return
  const link = document.createElement('a')
  link.href = url
  link.download = normalizeExportName(props.exportName)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

// 供页面/测试按需调用：getDataURL() 取 PNG DataURL，exportPng() 触发下载；不改变既有调用方式。
defineExpose({ getDataURL: getPngDataURL, exportPng })

onMounted(() => {
  motion?.addEventListener?.('change', render)
  render()
  if (typeof ResizeObserver !== 'undefined' && el.value) {
    observer = new ResizeObserver(() => scheduleResize())
    observer.observe(el.value)
  }
  window.addEventListener('resize', scheduleResize)
})

watch(
  () => [props.option, props.ariaLabel],
  () => render(),
  { deep: true },
)

watch(resolvedTheme, () => {
  void reinitializeForTheme()
})

onBeforeUnmount(() => {
  motion?.removeEventListener?.('change', render)
  observer?.disconnect()
  if (resizeFrame !== null) {
    cancelAnimationFrame(resizeFrame)
    resizeFrame = null
  }
  window.removeEventListener('resize', scheduleResize)
  chart?.dispose()
  chart = null
})
</script>

<template>
  <figure class="echart">
    <div
      ref="el"
      class="echart__canvas"
      :style="{ height }"
      role="img"
      :aria-label="ariaLabel"
      :aria-describedby="hasDescription ? descriptionId : undefined"
    ></div>

    <p v-if="hasDescription" :id="descriptionId" class="echart__description">{{ ariaDescription }}</p>

    <div v-if="hasDataTable || hasExport" class="echart__table-panel">
      <div v-if="hasExport" class="echart__actions">
        <button type="button" class="echart__toggle" @click="exportPng">
          <el-icon class="echart__toggle-icon" aria-hidden="true"><Download /></el-icon>
          <span>导出 PNG</span>
          <span class="echart__sr-only">：{{ ariaLabel }}</span>
        </button>
      </div>
      <button
        v-if="hasDataTable"
        type="button"
        class="echart__toggle"
        aria-haspopup="dialog"
        :aria-expanded="tableOpen"
        :aria-controls="tableId"
        @click="openTable"
      >
        <el-icon class="echart__toggle-icon" aria-hidden="true"><ArrowRight /></el-icon>
        <span>{{ tableToggleLabel }}</span>
        <span class="echart__sr-only">：{{ ariaLabel }}</span>
      </button>
    </div>

    <!-- 打印专用数据表：屏幕隐藏，打印/导出 PDF 时随图表输出，不依赖抽屉是否打开 -->
    <div v-if="hasDataTable" class="echart__print-only">
      <p class="echart__print-caption">{{ tableCaption }}</p>
      <table class="echart__table">
        <thead>
          <tr>
            <th v-for="col in tableColumns" :key="col.key" scope="col" :class="alignClass(col.align)">
              {{ col.label }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, rowIndex) in tableRows" :key="rowIndex">
            <td v-for="col in tableColumns" :key="col.key" :class="alignClass(col.align)">
              {{ cellText(row[col.key]) }}
            </td>
          </tr>
          <tr v-if="tableRows.length === 0">
            <td :colspan="tableColumns.length" class="echart__empty">暂无数据</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 数据表侧边抽屉：评分项增多时在抽屉内纵向滚动查看，不挤压图表卡片 -->
    <el-drawer
      v-if="hasDataTable"
      v-model="tableOpen"
      size="min(560px, 96vw)"
      class="echart-drawer"
      :title="`${ariaLabel}数据表`"
    >
      <template #header>
        <div class="echart-drawer__head">
          <span class="echart-drawer__eyebrow">数据表</span>
          <h3>{{ ariaLabel }}</h3>
          <p>{{ tableCaption }}</p>
        </div>
      </template>
      <div
        :id="tableId"
        class="echart__table-wrap"
        role="region"
        :aria-label="`${ariaLabel}数据表`"
        tabindex="0"
      >
        <table class="echart__table">
          <thead>
            <tr>
              <th v-for="col in tableColumns" :key="col.key" scope="col" :class="alignClass(col.align)">
                {{ col.label }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, rowIndex) in tableRows" :key="rowIndex">
              <td v-for="col in tableColumns" :key="col.key" :class="alignClass(col.align)">
                {{ cellText(row[col.key]) }}
              </td>
            </tr>
            <tr v-if="tableRows.length === 0">
              <td :colspan="tableColumns.length" class="echart__empty">暂无数据</td>
            </tr>
          </tbody>
        </table>
      </div>
    </el-drawer>
  </figure>
</template>

<style scoped>
.echart {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.echart__canvas {
  width: 100%;
  min-height: 160px;
}

.echart__description {
  margin: 0;
  font-size: var(--text-xs);
  line-height: 1.65;
  color: var(--color-text-tertiary);
  overflow-wrap: anywhere;
}

.echart__table-panel {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}

.echart__toggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  background: var(--color-bg-surface);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: 500;
  line-height: 1.5;
  cursor: pointer;
  transition: background-color var(--motion-fast), border-color var(--motion-fast), color var(--motion-fast);
}

.echart__toggle:hover {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
  color: var(--color-primary-hover);
}

.echart__toggle-icon {
  font-size: var(--text-xs);
}

/* 打印专用数据表：屏幕上不占位，仅在打印媒体中显示 */
.echart__print-only {
  display: none;
}

.echart__print-caption {
  margin: 0 0 4px;
  font-size: var(--text-2xs);
  font-weight: 500;
  color: var(--color-text-tertiary);
}

/* 抽屉头部：数据表名称、图表名称与口径说明 */
.echart-drawer__head {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  overflow-wrap: anywhere;
}

.echart-drawer__eyebrow {
  font-size: var(--text-2xs);
  font-weight: 500;
  letter-spacing: 0.04em;
  color: var(--color-text-tertiary);
}

.echart-drawer__head h3 {
  margin: 0;
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}

.echart-drawer__head p {
  margin: 0;
  font-size: var(--text-xs);
  line-height: 1.55;
  color: var(--color-text-tertiary);
}

.echart__table-wrap {
  width: 100%;
  max-width: 100%;
  overflow-x: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-surface);
}

.echart__table-wrap:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.echart__table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.echart__table caption {
  padding: 8px 8px 6px;
  text-align: left;
  font-size: var(--text-2xs);
  font-weight: 500;
  color: var(--color-text-tertiary);
  white-space: normal;
}

/* 数据表需在窄卡片/多列场景下完整可见：表头与单元格按列宽换行，不强制单行撑宽。
   若仍使用 white-space: nowrap，列宽总和会超过卡片宽度，触发 .echart__table-wrap 横向滚动并裁掉末列。 */
.echart__table th,
.echart__table td {
  padding: 6px 8px;
  border-bottom: 1px solid var(--color-border-light);
  text-align: left;
  white-space: normal;
  overflow-wrap: anywhere;
  line-height: 1.5;
  vertical-align: top;
}

.echart__table th {
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  font-weight: 600;
  border-bottom: 1px solid var(--color-border);
}

.echart__table tbody tr:last-child td {
  border-bottom: none;
}

.echart__table .is-right {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.echart__table .is-center {
  text-align: center;
}

.echart__table .echart__empty {
  text-align: center;
  color: var(--color-text-tertiary);
}

.echart__sr-only {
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

/* 打印：隐藏导出/查看按钮，输出打印专用数据表（不依赖抽屉状态）。 */
@media print {
  .echart__actions,
  .echart__toggle {
    display: none !important;
  }

  .echart__print-only {
    display: block !important;
  }

  .echart__print-only .echart__table {
    width: 100%;
    border-collapse: collapse;
    font-size: 10px;
  }

  .echart__print-only .echart__table th,
  .echart__print-only .echart__table td {
    white-space: normal;
    padding: 4px 6px;
  }

  .echart__description {
    color: var(--color-text-secondary);
  }

  .echart__canvas {
    break-inside: avoid;
  }
}
</style>
