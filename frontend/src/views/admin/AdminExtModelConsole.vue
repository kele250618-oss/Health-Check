<script setup lang="ts">
import GrowthModelRoute from './GrowthModelRoute.vue'
import AdminExtFeatureFlags from './AdminExtFeatureFlags.vue'
import AdminAssistantSettings from './AdminAssistantSettings.vue'
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Connection, Edit, Plus, RefreshRight, SetUp, Switch, Warning } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import {
  clearRoute,
  createProvider,
  getAdminConsole,
  probeProvider,
  setDefaultProvider,
  switchRoute,
  updatePlaceholder,
  updateProvider,
  type ConsoleState,
  type PlaceholderCfg,
  type ProviderRequest,
  type ProviderView,
  type RouteSnapshot,
} from '@/api/ext'
import { ApiError } from '@/api/http'
import { formatDateTime } from '@/utils/format'
import { readStringQuery, useRouteQuery } from '@/utils/queryState'

const routeQuery = useRouteQuery()
const CONSOLE_TABS = ['channels', 'assistant', 'routing', 'flags', 'logs'] as const
type ConsoleTab = (typeof CONSOLE_TABS)[number]

const loading = ref(true)
const loadError = ref('')
const consoleState = ref<ConsoleState | null>(null)
const busyKey = ref('')
// 页签布局：控制台原来所有面板纵向堆叠超 3 屏，改为页签切换减少长滚动；页签写入 ?tab= 便于直达
const activeTab = ref<ConsoleTab>(readStringQuery(routeQuery.query.value, 'tab', CONSOLE_TABS, 'channels'))
// 互跳定位点：成长模型路由卡片与扩展模型渠道面板
const growthRouteRef = ref<HTMLElement | null>(null)
const channelsPanelRef = ref<HTMLElement | null>(null)

const providerDialogVisible = ref(false)
const editingId = ref<number | null>(null)
const savingProvider = ref(false)
const providerForm = reactive<ProviderRequest>({
  providerCode: '',
  providerName: '',
  baseUrl: '',
  modelName: '',
  apiKey: '',
  priority: 100,
  timeoutMs: 15000,
  maxRetries: 1,
  cbErrorThreshold: 3,
  cbWindowSeconds: 60,
  cbCooldownSeconds: 30,
  isEnabled: true,
})

const routeForm = reactive({
  scopeType: 'BIZ',
  scopeValue: 'REPORT_EXPLAIN',
  providerId: null as number | null,
})

const placeholderDialogVisible = ref(false)
const editingPlaceholder = ref<PlaceholderCfg | null>(null)
const savingPlaceholder = ref(false)
const placeholderForm = reactive({
  poiTypeName: '',
  localImagePath: '',
  labelText: '',
  isEnabled: true,
})

const providerMap = computed(() => {
  const map: Record<number, ProviderView> = {}
  for (const p of consoleState.value?.providers || []) map[p.id] = p
  return map
})

const enabledProviders = computed(() => (consoleState.value?.providers || []).filter((p) => p.isEnabled))

const HEALTH_LABELS: Record<string, string> = { HEALTHY: '健康', UNHEALTHY: '不可用', UNKNOWN: '未探测' }
const SWITCH_TYPE_LABELS: Record<string, string> = {
  MANUAL: '手动切换',
  HOT_SWAP: '熔断热切换',
  RECOVER: '主模型恢复',
}
const EVENT_LABELS: Record<string, string> = {
  LLM_CALL: '模型调用',
  CONFLICT_DETECTED: '数值冲突',
  FALLBACK_RULE: '纯规则回退',
  MANUAL_REVIEW: '人工复核',
}

function errorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : '请求失败，请稍后重试'
}

/** 切页签后滚动/聚焦到目标区域；jsdom 等环境可能没有 scrollIntoView，做能力检测。 */
function scrollToSection(el: HTMLElement | null) {
  if (!el) return
  if (typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  if (typeof el.focus === 'function') {
    el.focus({ preventScroll: true })
  }
}

async function goGrowthRoute() {
  activeTab.value = 'routing'
  await nextTick()
  scrollToSection(growthRouteRef.value)
}

async function goChannels() {
  activeTab.value = 'channels'
  await nextTick()
  scrollToSection(channelsPanelRef.value)
}

watch(activeTab, (tab) => {
  void routeQuery.replace({ tab }, { tab: 'channels' })
})

watch(routeQuery.query, (query) => {
  const tab = readStringQuery(query, 'tab', CONSOLE_TABS, 'channels')
  if (tab !== activeTab.value) activeTab.value = tab
})

async function loadConsole() {
  loading.value = true
  loadError.value = ''
  try {
    consoleState.value = await getAdminConsole(30)
    if (routeForm.providerId === null || !consoleState.value.providers.some((p) => p.id === routeForm.providerId)) {
      routeForm.providerId =
        consoleState.value.providers.find((p) => p.isDefault)?.id || enabledProviders.value[0]?.id || null
    }
  } catch (err) {
    loadError.value = errorMessage(err)
  } finally {
    loading.value = false
  }
}

function openCreateDialog() {
  editingId.value = null
  Object.assign(providerForm, {
    providerCode: '',
    providerName: '',
    baseUrl: 'https://api.deepseek.com/v1',
    modelName: '',
    apiKey: '',
    priority: 100,
    timeoutMs: 15000,
    maxRetries: 1,
    cbErrorThreshold: 3,
    cbWindowSeconds: 60,
    cbCooldownSeconds: 30,
    isEnabled: true,
  })
  providerDialogVisible.value = true
}

function openEditDialog(p: ProviderView) {
  editingId.value = p.id
  Object.assign(providerForm, {
    providerCode: p.providerCode,
    providerName: p.providerName,
    baseUrl: p.baseUrl,
    modelName: p.modelName,
    apiKey: '',
    priority: p.priority,
    timeoutMs: p.timeoutMs,
    maxRetries: p.maxRetries,
    cbErrorThreshold: p.cbErrorThreshold,
    cbWindowSeconds: p.cbWindowSeconds,
    cbCooldownSeconds: p.cbCooldownSeconds,
    isEnabled: p.isEnabled,
  })
  providerDialogVisible.value = true
}

async function saveProvider() {
  if (savingProvider.value) return
  if (!providerForm.providerCode.trim() || !providerForm.providerName.trim() || !providerForm.baseUrl.trim() || !providerForm.modelName.trim()) {
    ElMessage.warning('请完整填写渠道编码、名称、Base URL 与模型名称')
    return
  }
  if (editingId.value === null && !providerForm.apiKey?.trim()) {
    ElMessage.warning('新建渠道必须填写 API Key')
    return
  }
  savingProvider.value = true
  try {
    const payload: ProviderRequest = { ...providerForm }
    if (editingId.value === null) {
      await createProvider(payload)
      ElMessage.success('模型渠道已创建，请点击「探测」验证连通性')
    } else {
      await updateProvider(editingId.value, payload)
      ElMessage.success('模型渠道已更新')
    }
    providerDialogVisible.value = false
    await loadConsole()
  } catch (err) {
    ElMessage.error(errorMessage(err))
  } finally {
    savingProvider.value = false
  }
}

async function handleProbe(p: ProviderView) {
  busyKey.value = `probe-${p.id}`
  try {
    const res = await probeProvider(p.id)
    if (res.healthy) {
      ElMessage.success(
        res.recovered
          ? `探测成功（${res.latencyMs} ms），主模型已恢复并自动回切全局默认`
          : `探测成功：${res.actualModelVersion || p.modelName}（${res.latencyMs} ms）`,
      )
    } else {
      ElMessage.warning(`探测失败：${res.message || '渠道不可用'}`)
    }
    await loadConsole()
  } catch (err) {
    ElMessage.error(errorMessage(err))
  } finally {
    busyKey.value = ''
  }
}

async function handleSetDefault(p: ProviderView) {
  try {
    await ElMessageBox.confirm(
      `设为默认将先对「${p.providerName}」执行连通性探测，成功后立即全局生效并记录手动切换日志；失败则不会改变当前默认模型。`,
      '设为全局默认模型',
      { confirmButtonText: '探测并设为默认', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  busyKey.value = `default-${p.id}`
  try {
    await setDefaultProvider(p.id)
    ElMessage.success('已设为全局默认模型并生效')
    await loadConsole()
  } catch (err) {
    ElMessage.error(errorMessage(err))
  } finally {
    busyKey.value = ''
  }
}

async function handleSwitchRoute() {
  if (!routeForm.providerId) {
    ElMessage.warning('请选择目标模型渠道')
    return
  }
  if (routeForm.scopeType !== 'GLOBAL' && !routeForm.scopeValue.trim()) {
    ElMessage.warning('请填写范围值')
    return
  }
  busyKey.value = 'route-switch'
  try {
    const res = await switchRoute({
      scopeType: routeForm.scopeType,
      scopeValue: routeForm.scopeType === 'GLOBAL' ? null : routeForm.scopeValue.trim(),
      providerId: routeForm.providerId,
    })
    ElMessage.success(res.message || '路由已切换并热生效')
    await loadConsole()
  } catch (err) {
    ElMessage.error(errorMessage(err))
  } finally {
    busyKey.value = ''
  }
}

async function handleClearRoute(route: RouteSnapshot) {
  if (route.scopeType === 'GLOBAL') return
  try {
    await ElMessageBox.confirm(`清除 ${route.scopeType}${route.scopeValue ? `:${route.scopeValue}` : ''} 的范围路由后，将回落到全局默认模型。`, '清除范围路由', {
      confirmButtonText: '清除',
      cancelButtonText: '取消',
      type: 'warning',
    })
  } catch {
    return
  }
  busyKey.value = `clear-${route.scopeType}-${route.scopeValue}`
  try {
    await clearRoute({ scopeType: route.scopeType, scopeValue: route.scopeValue })
    ElMessage.success('范围路由已清除')
    await loadConsole()
  } catch (err) {
    ElMessage.error(errorMessage(err))
  } finally {
    busyKey.value = ''
  }
}

function openPlaceholderDialog(p: PlaceholderCfg) {
  editingPlaceholder.value = p
  placeholderForm.poiTypeName = p.poiTypeName
  placeholderForm.localImagePath = p.localImagePath
  placeholderForm.labelText = p.labelText
  placeholderForm.isEnabled = p.isEnabled
  placeholderDialogVisible.value = true
}

async function savePlaceholder() {
  if (!editingPlaceholder.value || savingPlaceholder.value) return
  if (!placeholderForm.localImagePath.startsWith('/static/placeholders/')) {
    ElMessage.warning('占位图路径必须以 /static/placeholders/ 开头')
    return
  }
  savingPlaceholder.value = true
  try {
    await updatePlaceholder(editingPlaceholder.value.poiTypeCode, { ...placeholderForm })
    ElMessage.success('占位图配置已更新')
    placeholderDialogVisible.value = false
    await loadConsole()
  } catch (err) {
    ElMessage.error(errorMessage(err))
  } finally {
    savingPlaceholder.value = false
  }
}

function routeProviderLabel(route: RouteSnapshot): string {
  const p = providerMap.value[route.providerId]
  return p ? `${p.providerName}（${p.providerCode}/${p.modelName}）` : `${route.providerCode}/${route.modelName}`
}

function healthTone(status: string): 'success' | 'danger' | 'neutral' {
  if (status === 'HEALTHY') return 'success'
  if (status === 'UNHEALTHY') return 'danger'
  return 'neutral'
}

onMounted(loadConsole)
</script>

<template>
  <div class="ext-page">
    <PageHeader
      eyebrow="管理端 · 模型治理"
      title="模型接入与切换控制台"
      description="管理 DeepSeek / 智谱等 OpenAI 兼容渠道：API Key 加密托管、连通性探测、单一默认模型、按业务/班级手动路由与熔断热切换；仅超级管理员可操作。"
    >
      <template #actions>
        <el-button :loading="loading" @click="loadConsole"><el-icon><RefreshRight /></el-icon><span>刷新状态</span></el-button>
        <el-button type="primary" @click="openCreateDialog"><el-icon><Plus /></el-icon><span>新增模型渠道</span></el-button>
      </template>
    </PageHeader>

    <section class="panel duty-panel" aria-label="扩展模型控制台与成长模型路由职责区分">
      <div class="panel__head">
        <div>
          <h2>职责区分：扩展模型控制台 vs 成长模型路由</h2>
        </div>
        <div class="panel__head__side">
          <PageHelpTip
            label="职责说明"
            content="两套模型路由相互独立、互不影响：本控制台只管 ext-v2 扩展能力，成长模型路由只管 growth 模块。"
          />
        </div>
      </div>
      <div class="duty-grid">
        <div class="duty-card">
          <h3>本控制台 · ext-v2 扩展能力</h3>
          <p>管理体测报告解读、训练指导、营养搭配、综合素质评价等扩展能力的模型渠道、默认模型、按业务/班级路由与熔断热切换。</p>
        </div>
        <div class="duty-card">
          <h3>成长模型路由 · growth 模块</h3>
          <p>独立控制饮食营养、周报等 growth 模块的模型选择与切换；与本控制台的扩展模型渠道和手动路由互不影响。</p>
        </div>
      </div>
      <div class="duty-actions">
        <el-button type="primary" @click="goGrowthRoute">前往成长模型路由</el-button>
        <el-button @click="goChannels">管理扩展模型渠道</el-button>
      </div>
    </section>

    <StatePanel v-if="loading && !consoleState" type="loading" />
    <StatePanel v-else-if="loadError" type="error" title="控制台加载失败" :description="loadError" @retry="loadConsole" />

    <template v-else-if="consoleState">
      <section class="summary-strip">
        <div class="summary-item summary-item--wide">
          <span>当前生效路由</span>
          <strong>{{ consoleState.activeSummary || '未配置可用模型' }}</strong>
        </div>
        <div class="summary-item">
          <span>模型渠道</span>
          <strong>{{ consoleState.providers.length }} 个（启用 {{ enabledProviders.length }}）</strong>
        </div>
        <div class="summary-item">
          <span>高德 Web Key</span>
          <strong>{{ consoleState.amapConfigured ? '已配置' : '未配置（仅缓存降级）' }}</strong>
        </div>
      </section>

      <div v-if="!consoleState.amapConfigured" class="notice notice--warning">
        <el-icon><Warning /></el-icon>
        <span>未检测到高德 Web Key，学生端「附近运动场所」将只能从本地缓存降级返回；可在后端 .env 配置 AMAP_WEB_KEY 后重启生效。</span>
      </div>

      <el-tabs v-model="activeTab" class="console-tabs">
        <el-tab-pane label="模型渠道" name="channels">
      <section id="ext-channels-panel" ref="channelsPanelRef" class="panel focus-anchor" tabindex="-1">
        <div class="panel__head">
          <div>
            <h2>模型渠道（API Key 仅显示掩码）</h2>
          </div>
          <PageHelpTip label="渠道说明" content="新建后先「探测」；只有探测健康的渠道才能设为默认或作为全局手动切换目标。" />
        </div>

        <StatePanel v-if="consoleState.providers.length === 0" type="empty" compact title="尚未配置模型渠道" description="点击右上角「新增模型渠道」录入 DeepSeek / 智谱等 OpenAI 兼容接口。" />
        <el-table v-else :data="consoleState.providers" size="small" stripe>
          <el-table-column label="渠道" min-width="150">
            <template #default="{ row }">
              <div class="cell-main">
                <strong>{{ row.providerName }}</strong>
                <span class="mono">{{ row.providerCode }} / {{ row.modelName }}</span>
                <span class="cell-sub">{{ row.baseUrl }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="API Key" min-width="130">
            <template #default="{ row }"><span class="mono">{{ row.apiKeyMasked }}</span></template>
          </el-table-column>
          <el-table-column label="健康状态" min-width="130">
            <template #default="{ row }">
              <div class="cell-main">
                <StatusTag :status="row.healthStatus" :label="HEALTH_LABELS[row.healthStatus] || row.healthStatus" />
                <span v-if="row.hotSwappedFrom" class="hot-note">当前由热切换承接</span>
                <span v-if="row.lastCheckTime" class="cell-sub">{{ formatDateTime(row.lastCheckTime) }}</span>
                <span v-if="row.lastCheckMessage" class="cell-sub cell-sub--warn">{{ row.lastCheckMessage }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="优先级 / 参数" min-width="160">
            <template #default="{ row }">
              <div class="cell-main">
                <span class="mono">P{{ row.priority }} · {{ row.timeoutMs }}ms · 重试 {{ row.maxRetries }}</span>
                <span class="cell-sub mono">熔断 {{ row.cbErrorThreshold }} 次 / {{ row.cbWindowSeconds }}s · 冷却 {{ row.cbCooldownSeconds }}s</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="状态" min-width="120">
            <template #default="{ row }">
              <div class="cell-tags">
                <StatusTag v-if="row.isDefault" status="ENABLED" label="全局默认" />
                <StatusTag :status="row.isEnabled ? 'ENABLED' : 'ARCHIVED'" :label="row.isEnabled ? '已启用' : '已停用'" subtle />
              </div>
            </template>
          </el-table-column>
          <el-table-column label="操作" min-width="250" fixed="right">
            <template #default="{ row }">
              <div class="row-actions">
                <el-button size="small" :loading="busyKey === `probe-${row.id}`" @click="handleProbe(row)">
                  <el-icon><Connection /></el-icon><span>探测</span>
                </el-button>
                <el-button size="small" :disabled="!row.isEnabled || row.isDefault" :loading="busyKey === `default-${row.id}`" type="primary" plain @click="handleSetDefault(row)">
                  <el-icon><SetUp /></el-icon><span>设为默认</span>
                </el-button>
                <el-button size="small" text @click="openEditDialog(row)"><el-icon><Edit /></el-icon><span>编辑</span></el-button>
              </div>
            </template>
          </el-table-column>
        </el-table>
      </section>
        </el-tab-pane>

        <el-tab-pane label="AI助手" name="assistant">
          <AdminAssistantSettings @go-channels="goChannels" />
        </el-tab-pane>

        <el-tab-pane label="模型路由" name="routing">
          <div id="growth-model-route" ref="growthRouteRef" class="route-anchor" tabindex="-1">
            <GrowthModelRoute @go-channels="goChannels" />
          </div>
      <section class="panel">
        <div class="panel__head">
          <div>
            <h2>手动路由与热切换</h2>
          </div>
          <PageHelpTip
            label="路由说明"
            content="GLOBAL 指向全局默认；CLASS 按班级 ID 覆盖；BIZ 按业务类型覆盖。热切换即时生效，无需重启后端。"
          />
        </div>
          <div class="route-form">
            <label class="field">
              <span>范围类型</span>
              <el-select v-model="routeForm.scopeType">
                <el-option label="GLOBAL（全局默认）" value="GLOBAL" />
                <el-option label="CLASS（按班级）" value="CLASS" />
                <el-option label="BIZ（按业务）" value="BIZ" />
              </el-select>
            </label>
            <label v-if="routeForm.scopeType === 'CLASS'" class="field">
              <span>班级 ID</span>
              <el-input v-model="routeForm.scopeValue" placeholder="例如 1" />
            </label>
            <label v-else-if="routeForm.scopeType === 'BIZ'" class="field">
              <span>业务类型</span>
              <el-select v-model="routeForm.scopeValue">
                <el-option label="体测报告解读 REPORT_EXPLAIN" value="REPORT_EXPLAIN" />
                <el-option label="训练指南 PRESCRIPTION" value="PRESCRIPTION" />
                <el-option label="营养搭配 NUTRITION" value="NUTRITION" />
                <el-option label="综合素质评价 QUALITY_EVAL" value="QUALITY_EVAL" />
              </el-select>
            </label>
            <label class="field">
              <span>目标模型渠道</span>
              <el-select v-model="routeForm.providerId" placeholder="选择已启用渠道">
                <el-option
                  v-for="p in enabledProviders"
                  :key="p.id"
                  :label="`${p.providerName}（${p.providerCode}/${p.modelName}）· ${HEALTH_LABELS[p.healthStatus] || p.healthStatus}`"
                  :value="p.id"
                />
              </el-select>
            </label>
            <div class="route-form__action">
              <el-button type="primary" :loading="busyKey === 'route-switch'" @click="handleSwitchRoute">
                <el-icon><Switch /></el-icon><span>切换并热生效</span>
              </el-button>
            </div>
          </div>

          <el-table :data="consoleState.routes" size="small" border>
            <el-table-column label="范围" min-width="140">
              <template #default="{ row }">
                <span class="mono">{{ row.scopeType }}{{ row.scopeValue ? `:${row.scopeValue}` : '' }}</span>
              </template>
            </el-table-column>
            <el-table-column label="目标渠道" min-width="200">
              <template #default="{ row }">{{ routeProviderLabel(row) }}</template>
            </el-table-column>
            <el-table-column prop="routeMode" label="模式" width="90" />
            <el-table-column prop="source" label="来源" width="100" />
            <el-table-column label="更新时间" min-width="130">
              <template #default="{ row }">{{ formatDateTime(row.updatedAt) }}</template>
            </el-table-column>
            <el-table-column label="操作" width="100">
              <template #default="{ row }">
                <el-button v-if="row.scopeType !== 'GLOBAL'" size="small" text type="danger" @click="handleClearRoute(row)">清除</el-button>
                <span v-else class="cell-sub">不可清除</span>
              </template>
            </el-table-column>
          </el-table>
      </section>
        </el-tab-pane>

        <el-tab-pane label="灰度开关" name="flags">
          <AdminExtFeatureFlags />
        </el-tab-pane>

        <el-tab-pane label="占位图与日志" name="logs">
      <section class="panel">
        <div class="panel__head">
          <div>
            <h2>场所占位图配置</h2>
          </div>
          <PageHelpTip
            label="占位图说明"
            content="场所图片按三种情况展示：实景图有效时显示实景图并标注来源；实景图加载失败或超时，回退到占位图并提示重试；没有有效实景图时直接显示占位图。占位图须放在前端 public/static/placeholders/ 下，配置路径以 /static/placeholders/ 开头。"
          />
        </div>
          <el-table :data="consoleState.placeholders" size="small" stripe>
            <el-table-column label="POI 类型" min-width="150">
              <template #default="{ row }">
                <div class="cell-main">
                  <strong>{{ row.poiTypeName }}</strong>
                  <span class="mono cell-sub">{{ row.poiTypeCode }}</span>
                </div>
              </template>
            </el-table-column>
            <el-table-column prop="localImagePath" label="占位图路径" min-width="200" />
            <el-table-column prop="labelText" label="标注文案" min-width="140" />
            <el-table-column label="状态" width="84">
              <template #default="{ row }">
                <StatusTag :status="row.isEnabled ? 'ENABLED' : 'ARCHIVED'" :label="row.isEnabled ? '启用' : '停用'" subtle />
              </template>
            </el-table-column>
            <el-table-column label="操作" width="90">
              <template #default="{ row }">
                <el-button size="small" text @click="openPlaceholderDialog(row)">编辑</el-button>
              </template>
            </el-table-column>
          </el-table>
        </section>

      <div class="two-col">
        <section class="panel">
          <div class="panel__head">
            <div>
              <h2>模型切换与熔断日志</h2>
            </div>
            <PageHelpTip label="切换日志说明" content="仅追加记录：手动切换、熔断热切换、主模型恢复。" />
          </div>
          <StatePanel v-if="consoleState.switchLogs.length === 0" type="empty" compact title="暂无切换日志" />
          <el-table v-else :data="consoleState.switchLogs" size="small" max-height="320">
            <el-table-column label="时间 / 类型" min-width="118">
              <template #default="{ row }">
                <div class="cell-main">
                  <span>{{ formatDateTime(row.createdAt) }}</span>
                  <StatusTag
                    :status="row.switchType === 'RECOVER' ? 'PUBLISHED' : row.switchType === 'HOT_SWAP' ? 'PENDING' : 'DRAFT'"
                    :label="SWITCH_TYPE_LABELS[row.switchType] || row.switchType"
                  />
                </div>
              </template>
            </el-table-column>
            <el-table-column label="范围" min-width="96">
              <template #default="{ row }"><span class="mono cell-sub">{{ row.scopeType }}{{ row.scopeValue ? `:${row.scopeValue}` : '' }}</span></template>
            </el-table-column>
            <el-table-column label="变更" min-width="196">
              <template #default="{ row }">
                <div class="cell-main">
                  <span class="mono cell-sub">{{ row.fromProvider || '—' }} → {{ row.toProvider }}/{{ row.toModel }}</span>
                  <span class="cell-sub">{{ row.triggerReason }}</span>
                </div>
              </template>
            </el-table-column>
            <el-table-column prop="operatorName" label="操作人" min-width="116" />
          </el-table>
        </section>

        <section class="panel">
          <div class="panel__head">
            <div>
              <h2>AI 审计日志</h2>
            </div>
            <PageHelpTip label="审计日志说明" content="记录模型调用、规则回退及冲突。扩展报告的冲突仅提示，以规则层为准。" />
          </div>
          <StatePanel v-if="consoleState.auditLogs.length === 0" type="empty" compact title="暂无审计记录" />
          <el-table v-else :data="consoleState.auditLogs" size="small" max-height="320">
            <el-table-column label="时间" min-width="118">
              <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
            </el-table-column>
            <el-table-column label="事件" min-width="116">
              <template #default="{ row }">
                <StatusTag
                  :status="row.eventType === 'CONFLICT_DETECTED' ? 'PENDING' : row.eventType === 'FALLBACK_RULE' ? 'FALLBACK' : 'PUBLISHED'"
                  :label="EVENT_LABELS[row.eventType] || row.eventType"
                />
              </template>
            </el-table-column>
            <el-table-column label="渠道 / 模型" min-width="150">
              <template #default="{ row }">
                <span class="mono cell-sub">{{ row.providerCode || '—' }} / {{ row.actualModelVersion || '—' }}</span>
              </template>
            </el-table-column>
            <el-table-column label="复核人 / 动作" min-width="132">
              <template #default="{ row }">
                <span class="cell-sub">{{ row.reviewerName || '—' }}{{ row.reviewAction ? ` · ${row.reviewAction}` : '' }}</span>
              </template>
            </el-table-column>
          </el-table>
        </section>
      </div>
        </el-tab-pane>
      </el-tabs>
    </template>

    <el-dialog v-model="providerDialogVisible" :title="editingId === null ? '新增模型渠道' : `编辑模型渠道 #${editingId}`" width="min(620px, 94vw)" append-to-body>
      <div class="dialog-form">
        <div class="dialog-grid">
          <label class="field">
            <span>渠道编码（小写字母、数字、-、_）</span>
            <el-input v-model="providerForm.providerCode" :disabled="editingId !== null" placeholder="deepseek / zhipu" />
          </label>
          <label class="field">
            <span>显示名称</span>
            <el-input v-model="providerForm.providerName" placeholder="DeepSeek 主用" />
          </label>
          <label class="field field--full">
            <span>Base URL（OpenAI 兼容地址）</span>
            <el-input v-model="providerForm.baseUrl" placeholder="https://api.deepseek.com/v1" />
          </label>
          <label class="field">
            <span>模型名称</span>
            <el-input v-model="providerForm.modelName" placeholder="deepseek-chat" />
          </label>
          <label class="field">
            <span>API Key{{ editingId !== null ? '（留空表示保持不变）' : '' }}</span>
            <el-input v-model="providerForm.apiKey" type="password" show-password autocomplete="new-password" placeholder="sk-..." />
          </label>
          <label class="field">
            <span>优先级（越小越优先）</span>
            <el-input-number v-model="providerForm.priority" :min="1" :max="999" controls-position="right" />
          </label>
          <label class="field">
            <span>单次超时（ms）</span>
            <el-input-number v-model="providerForm.timeoutMs" :min="1000" :max="120000" :step="1000" controls-position="right" />
          </label>
          <label class="field">
            <span>最大重试次数（0–5）</span>
            <el-input-number v-model="providerForm.maxRetries" :min="0" :max="5" controls-position="right" />
          </label>
          <label class="field">
            <span>熔断错误阈值</span>
            <el-input-number v-model="providerForm.cbErrorThreshold" :min="1" :max="100" controls-position="right" />
          </label>
          <label class="field">
            <span>熔断窗口（秒）</span>
            <el-input-number v-model="providerForm.cbWindowSeconds" :min="10" :max="3600" controls-position="right" />
          </label>
          <label class="field">
            <span>熔断冷却（秒）</span>
            <el-input-number v-model="providerForm.cbCooldownSeconds" :min="5" :max="3600" controls-position="right" />
          </label>
          <label class="field field--switch">
            <span>启用渠道</span>
            <el-switch v-model="providerForm.isEnabled" />
          </label>
        </div>
        <p class="dialog-hint">API Key 加密后入库，控制台与接口只返回掩码；修改 Base URL / 模型 / Key 会重置健康状态为「未探测」，需重新探测。</p>
      </div>
      <template #footer>
        <el-button @click="providerDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingProvider" @click="saveProvider">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="placeholderDialogVisible" :title="`编辑占位图 · ${editingPlaceholder?.poiTypeCode || ''}`" width="min(520px, 94vw)" append-to-body>
      <div class="dialog-form">
        <label class="field">
          <span>场所类型名称</span>
          <el-input v-model="placeholderForm.poiTypeName" maxlength="64" />
        </label>
        <label class="field">
          <span>占位图路径（以 /static/placeholders/ 开头，.png/.jpg/.svg）</span>
          <el-input v-model="placeholderForm.localImagePath" />
        </label>
        <label class="field">
          <span>标注文案</span>
          <el-input v-model="placeholderForm.labelText" maxlength="64" />
        </label>
        <label class="field field--switch">
          <span>启用</span>
          <el-switch v-model="placeholderForm.isEnabled" />
        </label>
      </div>
      <template #footer>
        <el-button @click="placeholderDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingPlaceholder" @click="savePlaceholder">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.ext-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.console-tabs :deep(.el-tab-pane) {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.console-tabs :deep(.el-tabs__header) {
  margin-bottom: 0;
}

.summary-strip {
  display: grid;
  grid-template-columns: 2fr 1fr 1fr;
  gap: var(--space-3);
}

.summary-item {
  background: var(--color-bg-muted);
  border: 0;
  border-radius: var(--radius-xl);
  padding: var(--space-3) var(--space-4);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.summary-item span {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.summary-item strong {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  line-height: 1.5;
}

.summary-item--wide strong {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  word-break: break-all;
}

.notice {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  border: 0;
}

.notice--warning {
  color: var(--color-warning);
  background: var(--color-warning-soft);
}

.panel {
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  padding: 20px;
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.panel__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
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
  line-height: 1.5;
}

/* 职责区分说明：扩展模型控制台（ext-v2）与成长模型路由（growth）互不影响 */
.duty-panel {
  gap: var(--space-3);
}

.duty-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.duty-card {
  min-width: 0;
  padding: var(--space-3);
  border: 0;
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
}

.duty-card h3 {
  margin: 0 0 4px;
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: 1.6;
  color: var(--color-text-primary);
}

.duty-card p {
  margin: 0;
  font-size: var(--text-xs);
  line-height: 1.7;
  color: var(--color-text-secondary);
  overflow-wrap: anywhere;
  word-break: break-word;
}

.duty-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.duty-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.route-anchor,
.focus-anchor {
  min-width: 0;
  scroll-margin-top: var(--space-4);
}

.route-anchor:focus,
.focus-anchor:focus {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
}

.two-col {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4);
  align-items: start;
}

.cell-main {
  display: flex;
  overflow-wrap: anywhere;
  white-space: normal;
  flex-direction: column;
  gap: 2px;
  line-height: 1.45;
}

.cell-main strong {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
}

.cell-sub {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  word-break: break-all;
}

.cell-sub--warn {
  color: var(--color-danger);
}

.cell-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.mono {
  font-family: var(--font-mono);
}

.hot-note {
  font-size: var(--text-2xs);
  color: var(--color-warning);
}

.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.route-form {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-3);
  align-items: end;
  padding: var(--space-3);
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  border: 0;
}

.route-form__action {
  grid-column: 1 / -1;
  display: flex;
  justify-content: flex-end;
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

.field--full {
  grid-column: 1 / -1;
}

.field--switch {
  justify-content: flex-start;
}

.dialog-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.dialog-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.dialog-hint {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.6;
  border-top: 1px dashed var(--color-border);
  padding-top: var(--space-2);
}

@media (max-width: 1100px) {
  .two-col {
    grid-template-columns: 1fr;
  }
  .summary-strip {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 700px) {
  .route-form,
  .dialog-grid {
    grid-template-columns: 1fr;
  }

  .duty-grid {
    grid-template-columns: 1fr;
  }

  .duty-actions :deep(.el-button) {
    flex: 1 1 100%;
    margin-left: 0;
  }
}

/* 表格单元格内容按列宽换行完整展示，不做单行省略 */
:deep(.el-table .cell) {
  white-space: normal;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

:deep(.el-table .cell-main > *) {
  max-width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>
