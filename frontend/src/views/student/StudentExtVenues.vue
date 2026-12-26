<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useRouter } from 'vue-router'
import { Aim, Location, Search, Warning } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import StatePanel from '@/components/StatePanel.vue'
import VenueImage from '@/components/VenueImage.vue'
import { searchVenues, type VenueItem, type VenueSearchResult } from '@/api/ext'
import { ApiError } from '@/api/http'

const router = useRouter()

const TYPES = [
  { value: '', label: '全部运动场所' },
  { value: '080100', label: '体育场馆 / 运动中心' },
  { value: '080101', label: '游泳馆' },
  { value: '080104', label: '篮球场' },
  { value: '080111', label: '健身中心' },
  { value: '110101', label: '公园 / 跑步步道' },
]

const form = reactive({
  longitude: 119.4005,
  latitude: 26.0805,
  radius: 3000,
  keywords: '',
  types: '',
  limit: 20,
  coordinateSystem: 'GCJ02' as 'GCJ02' | 'WGS84',
})

const loading = ref(false)
const error = ref('')
const locating = ref(false)
const consentRequired = ref(false)
const result = ref<VenueSearchResult | null>(null)

// 服务端分页：page 为当前页码，form.limit 为每页条数（page size，默认 20）
const PAGE_SIZES = [10, 20, 50]
const page = ref(1)
const total = computed(() => result.value?.page?.total ?? result.value?.venues.length ?? 0)
const totalPages = computed(() => result.value?.page?.totalPages ?? 0)

function errorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : '请求失败，请稍后重试'
}

async function load() {
  if (loading.value) return
  if (Number.isNaN(Number(form.longitude)) || Number.isNaN(Number(form.latitude))) {
    ElMessage.warning('请输入合法的经纬度')
    return
  }
  if (form.radius < 100 || form.radius > 50000) {
    ElMessage.warning('搜索半径需在 100~50000 米之间')
    return
  }
  loading.value = true
  error.value = ''
  try {
    result.value = await searchVenues({
      longitude: Number(form.longitude),
      latitude: Number(form.latitude),
      radius: Number(form.radius),
      keywords: form.keywords.trim() || undefined,
      types: form.types || undefined,
      limit: Number(form.limit) || 20,
      page: page.value,
      coordinateSystem: form.coordinateSystem,
    })
    // 以后端返回的分页为准（例如每页条数变化后回落到第 1 页）
    page.value = result.value.page?.page ?? 1
    consentRequired.value = false
  } catch (err) {
    if (err instanceof ApiError && err.code === 'CONSENT_REQUIRED') {
      consentRequired.value = true
      error.value = ''
    } else {
      consentRequired.value = false
      error.value = errorMessage(err)
    }
    result.value = null
  } finally {
    loading.value = false
  }
}

function handleSearch() {
  page.value = 1
  load()
}

function onPageChange(p: number) {
  page.value = p
  load()
}

function onSizeChange(size: number) {
  form.limit = size
  page.value = 1
  load()
}

function useMyLocation() {
  if (!('geolocation' in navigator)) {
    ElMessage.warning('当前浏览器不支持定位，请手动填写经纬度')
    return
  }
  locating.value = true
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      // 浏览器 Geolocation 返回 WGS-84；服务端会转换为 GCJ-02 后再调用高德，且不落库位置
      form.longitude = Number(pos.coords.longitude.toFixed(6))
      form.latitude = Number(pos.coords.latitude.toFixed(6))
      form.coordinateSystem = 'WGS84'
      locating.value = false
      ElMessage.success('已填入当前位置（WGS-84），搜索时由后端转换为 GCJ-02，仅用于本次查询')
    },
    () => {
      locating.value = false
      ElMessage.warning('浏览器定位未授权或失败，可手动填写经纬度，或先开启定位授权')
    },
    { timeout: 8000 },
  )
}

function formatDistance(meters: number): string {
  return meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${meters} m`
}

function photoStatusLabel(status: string): string {
  if (status === 'VALID') return '实景图有效'
  if (status === 'INVALID') return '图片源无效'
  return '暂无图片'
}

function photoStatusTone(status: string): string {
  if (status === 'VALID') return 'status--success'
  if (status === 'INVALID') return 'status--danger'
  return 'status--neutral'
}

function openMap(venue: VenueItem) {
  const url = `https://uri.amap.com/marker?position=${venue.longitude},${venue.latitude}&name=${encodeURIComponent(venue.name)}&src=health-check&coordinate=gaode`
  window.open(url, '_blank', 'noopener')
}

onMounted(() => {
  handleSearch()
})
</script>

<template>
  <div class="ext-page">
    <PageHeader
      eyebrow="学生端 · 附近运动场所"
      title="附近运动场所"
      description="基于高德周边搜索展示运动场所位置与图片；排序按当前查询坐标在服务端重新计算，不依赖模型或高德返回的 distance。"
    />

    <section class="panel filter-panel">
      <div class="filter-grid">
        <label class="field">
          <span>输入坐标系</span>
          <el-select v-model="form.coordinateSystem">
            <el-option label="GCJ-02（高德 / 手动输入）" value="GCJ02" />
            <el-option label="WGS-84（浏览器定位）" value="WGS84" />
          </el-select>
        </label>
        <label class="field">
          <span>中心经度（{{ form.coordinateSystem === 'WGS84' ? 'WGS-84' : 'GCJ-02' }}）</span>
          <el-input v-model.number="form.longitude" type="number" />
        </label>
        <label class="field">
          <span>中心纬度（{{ form.coordinateSystem === 'WGS84' ? 'WGS-84' : 'GCJ-02' }}）</span>
          <el-input v-model.number="form.latitude" type="number" />
        </label>
        <label class="field">
          <span>搜索半径（米）</span>
          <el-input-number v-model="form.radius" :min="100" :max="50000" :step="500" controls-position="right" />
        </label>
        <label class="field">
          <span>场所类型</span>
          <el-select v-model="form.types">
            <el-option v-for="t in TYPES" :key="t.value" :label="t.label" :value="t.value" />
          </el-select>
        </label>
        <label class="field field--wide">
          <span>关键词（选填）</span>
          <el-input v-model="form.keywords" maxlength="30" placeholder="例如：篮球、游泳、健身步道" clearable />
        </label>
        <label class="field">
          <span>每页条数</span>
          <el-input-number v-model="form.limit" :min="1" :max="50" controls-position="right" />
        </label>
      </div>
      <div class="filter-actions">
        <el-button :loading="locating" @click="useMyLocation">
          <el-icon><Aim /></el-icon><span>使用我的位置</span>
        </el-button>
        <el-button type="primary" :loading="loading" :disabled="consentRequired" @click="handleSearch">
          <el-icon><Search /></el-icon><span>搜索附近场所</span>
        </el-button>
      </div>
      <p class="privacy-hint">定位信息仅用于本次周边查询：浏览器返回的 WGS-84 坐标由后端转换为 GCJ-02 后调用高德 v5，不保存你的实时经纬度。</p>
    </section>

    <div v-if="result && !result.amapConfigured" class="notice notice--warning">
      <el-icon><Warning /></el-icon>
      <span>{{ result.message || '当前未配置高德 Web 服务 Key，已进入本地缓存降级模式（非实时高德数据）。' }}</span>
    </div>
    <div v-else-if="result?.degraded" class="notice notice--warning">
      <el-icon><Warning /></el-icon>
      <span>{{ result.message || '高德服务暂不可用，已降级展示本地缓存（非实时高德数据）。' }}</span>
    </div>

    <StatePanel v-if="loading" type="loading" />
    <StatePanel
      v-else-if="consentRequired"
      type="empty"
      title="需要先开启「附近运动场所定位」授权"
      description="周边搜索只在本次请求中使用你的位置坐标（WGS-84 自动转换为 GCJ-02，不保存实时经纬度）。请先在授权设置中开启 LOCATION 用途授权后再搜索。"
    >
      <el-button type="primary" @click="router.push('/student/growth/consents')">前往授权设置</el-button>
    </StatePanel>
    <StatePanel v-else-if="error" type="error" title="场所搜索失败" :description="error" @retry="handleSearch" />
    <StatePanel
      v-else-if="result && total === 0"
      type="empty"
      title="附近没有找到符合条件的运动场所"
      description="可以尝试扩大搜索半径、更换场所类型或调整中心点经纬度。"
    />

    <template v-else-if="result">
      <div class="result-meta">
        <span><el-icon><Location /></el-icon>中心点（{{ result.coordinateSystem || 'GCJ-02' }}）{{ Number(result.longitude).toFixed(6) }}, {{ Number(result.latitude).toFixed(6) }} · 半径 {{ result.radius }} 米</span>
        <span>共 {{ total }} 个结果{{ result.cacheUsed ? ' · 含缓存数据' : '' }}</span>
        <span class="source-chip" :class="result.dataSource === 'AMAP_V5' ? 'source-chip--live' : 'source-chip--fallback'">
          数据来源：{{ result.dataSource === 'AMAP_V5' ? '高德 v5 接口' : result.amapConfigured ? '高德异常 · 本地缓存降级' : '未配置 Key · 本地缓存降级' }}
        </span>
      </div>

      <div class="venue-grid">
        <article v-for="v in result.venues" :key="v.poiId" class="venue-card">
          <VenueImage
            :photo-url="v.photoUrl"
            :photo-status="v.photoStatus"
            :placeholder-path="v.placeholderPath"
            :placeholder-label="v.placeholderLabel"
          />
          <div class="venue-card__body">
            <div class="venue-card__top">
              <h3>{{ v.name }}</h3>
              <span class="distance">{{ formatDistance(v.distanceM) }}</span>
            </div>
            <p class="type-line">
              <span>{{ v.typeName || v.typeCode }}</span>
              <span class="status-chip" :class="photoStatusTone(v.photoStatus)">{{ photoStatusLabel(v.photoStatus) }}</span>
              <span v-if="v.fromCache" class="status-chip status--info">本地缓存</span>
            </p>
            <p class="address">{{ v.address || '地址未提供' }}</p>
            <div class="venue-card__foot">
              <span class="poi-id">POI {{ v.poiId }}</span>
              <el-button text type="primary" size="small" @click="openMap(v)">在高德地图查看</el-button>
            </div>
          </div>
        </article>
      </div>

      <div v-if="totalPages > 1" class="pagination-bar">
        <el-pagination
          :current-page="page"
          :page-size="form.limit"
          :page-sizes="PAGE_SIZES"
          :total="total"
          background
          layout="total, sizes, prev, pager, next"
          @current-change="onPageChange"
          @size-change="onSizeChange"
        />
      </div>
    </template>
  </div>
</template>

<style scoped>
.ext-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.panel {
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: var(--space-3) var(--space-4);
  box-shadow: var(--shadow-card);
}

.filter-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.field--wide {
  grid-column: span 2;
}

.field :deep(.el-input-number),
.field :deep(.el-select) {
  width: 100%;
}

.filter-actions {
  margin-top: var(--space-2);
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.privacy-hint {
  margin-top: 6px;
  font-size: var(--text-2xs);
  line-height: 1.6;
  color: var(--color-text-tertiary);
}

.source-chip {
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border);
  font-size: var(--text-2xs);
}

.source-chip--live {
  color: var(--color-success);
  border-color: var(--color-success-border);
  background: var(--color-success-soft);
}

.source-chip--fallback {
  color: var(--color-warning);
  border-color: var(--color-warning-border);
  background: var(--color-warning-soft);
}

.notice {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  line-height: 1.6;
  border: 1px solid var(--color-border);
}

.notice span {
  min-width: 0;
  overflow-wrap: anywhere;
}

.notice--warning {
  color: var(--color-warning);
  background: var(--color-warning-soft);
  border-color: var(--color-warning-border);
}

.notice--info {
  color: var(--color-info);
  background: var(--color-info-soft);
  border-color: var(--color-info-border);
}

.result-meta {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.result-meta span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.venue-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-4);
}

.venue-card {
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: var(--space-3);
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.venue-card__body {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.venue-card__top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-2);
}

.venue-card__top h3 {
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--color-text-primary);
  line-height: 1.4;
}

.distance {
  flex: none;
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-primary);
  background: var(--color-primary-soft);
  padding: 2px 6px;
  border-radius: var(--radius-sm);
}

.type-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.status-chip {
  font-size: var(--text-2xs);
  padding: 1px 6px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border);
  background: var(--color-bg-muted);
}

.status--success { color: var(--color-success); border-color: var(--color-success-border); background: var(--color-success-soft); }
.status--danger { color: var(--color-danger); border-color: var(--color-danger-border); background: var(--color-danger-soft); }
.status--neutral { color: var(--color-text-tertiary); }
.status--info { color: var(--color-info); border-color: var(--color-info-border); background: var(--color-info-soft); }

.address {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.6;
  min-height: 20px;
}

.venue-card__foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-top: 1px solid var(--color-border-light);
  padding-top: var(--space-2);
  margin-top: 2px;
}

.poi-id {
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  color: var(--color-text-placeholder);
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 4px;
  max-width: 100%;
  overflow-x: auto;
}

.pagination-bar :deep(.el-pagination) {
  flex-wrap: wrap;
  row-gap: 8px;
}

@media (max-width: 1100px) {
  .filter-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .venue-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 680px) {
  .filter-grid,
  .venue-grid {
    grid-template-columns: 1fr;
  }
  .field--wide {
    grid-column: span 1;
  }
}
</style>