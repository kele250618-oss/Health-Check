<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useRoute, useRouter, type LocationQuery } from 'vue-router'
import { Aim, ArrowDown, Location, Search, TopRight, Warning } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import StatePanel from '@/components/StatePanel.vue'
import VenueImage from '@/components/VenueImage.vue'
import { searchVenues, type VenueItem, type VenueSearchResult } from '@/api/ext'
import { ApiError } from '@/api/http'
import { readPositiveIntQuery, readStringQuery, useRouteQuery } from '@/utils/queryState'
import {
  geolocationPermissionGranted,
  getUserLocationFix,
  readBrowserLocationFix,
  readGeolocationPosition,
  setUserLocationFix,
  type UserLocationFix,
} from '@/utils/userLocation'

type CenterSource = 'current' | 'default' | 'manual'

const route = useRoute()
const router = useRouter()
const routeQuery = useRouteQuery(route)

const DEFAULT_CENTER: { longitude: number; latitude: number } = { longitude: 119.4005, latitude: 26.0805 }
const CENTER_SOURCE_LABELS: Record<CenterSource, string> = {
  current: '我的位置',
  default: '默认区域',
  manual: '手动位置',
}
const LOCATION_FAILED_MESSAGE = '定位失败或未授权，可继续使用当前搜索中心，或检查浏览器定位权限'

const TYPES = [
  { value: '', label: '全部运动场所' },
  { value: '080100', label: '体育场馆 / 运动中心' },
  { value: '080101', label: '游泳馆' },
  { value: '080104', label: '篮球场' },
  { value: '080111', label: '健身中心' },
  { value: '110101', label: '公园 / 跑步步道' },
]

const RADIUS_OPTIONS = [
  { value: 1000, label: '1 km' },
  { value: 3000, label: '3 km' },
  { value: 5000, label: '5 km' },
  { value: 10000, label: '10 km' },
]

// URL 仅同步用户可理解的白名单筛选：关键词、类型、范围、页码；内部坐标/坐标系/limit/searchId 不进入地址栏。
const TYPE_VALUES = TYPES.map((item) => item.value).filter((value) => value.length > 0)
const RADIUS_VALUES = RADIUS_OPTIONS.map((item) => String(item.value))
const DEFAULT_RADIUS = 3000
const PRIVATE_QUERY_KEYS = ['coordinateSystem', 'longitude', 'latitude', 'limit', 'searchId'] as const

function readVenueUrlFilters(query: LocationQuery) {
  const rawKeywords = query.keywords
  const keywords = typeof rawKeywords === 'string' ? rawKeywords.slice(0, 30) : ''
  const types = readStringQuery(query, 'types', TYPE_VALUES, '')
  const radius = Number(readStringQuery(query, 'radius', RADIUS_VALUES, String(DEFAULT_RADIUS)))
  const pageNumber = readPositiveIntQuery(query, 'page', 1)
  return { keywords, types, radius, pageNumber }
}

const initialFilters = readVenueUrlFilters(route.query)

const form = reactive({
  longitude: DEFAULT_CENTER.longitude,
  latitude: DEFAULT_CENTER.latitude,
  radius: initialFilters.radius,
  keywords: initialFilters.keywords,
  types: initialFilters.types,
  coordinateSystem: 'GCJ02' as 'GCJ02' | 'WGS84',
})

function syncVenueQuery(search: typeof lastSearch, pageNumber: number) {
  const updates: Record<string, string | number | null> = {
    keywords: search.keywords,
    types: search.types,
    radius: String(search.radius),
    page: pageNumber,
    limit: null,
  }
  for (const key of PRIVATE_QUERY_KEYS) updates[key] = null
  void routeQuery.replace(updates, { keywords: '', types: '', radius: String(DEFAULT_RADIUS), page: 1 })
}

const PAGE_LIMIT = 5
const centerSource = ref<CenterSource>('default')
const advancedOpen = ref(false)
const loading = ref(false)
const pageLoading = ref(false)
const pageError = ref('')
const error = ref('')
const locating = ref(false)
// 首次进入时解析当前定位（已授权则读取新鲜定位，否则复用内存中最近一次定位）期间显示加载态
const resolvingCenter = ref(true)
const consentRequired = ref(false)
const result = ref<VenueSearchResult | null>(null)
const page = ref(1)
const pendingPage = ref<number | null>(null)

let requestSeq = 0
let reloadQueued: number | null = null
// 用户已主动操作过中心点/搜索后，首次异步定位解析不得再覆盖其选择
let centerTouched = false
// 页面卸载/切页签后丢弃迟到的定位回调，避免旧页面覆盖新页面或共享定位
let pageDisposed = false
let refreshingCurrentLocation = false

function sameFix(a: Pick<UserLocationFix, 'longitude' | 'latitude'>, b: Pick<UserLocationFix, 'longitude' | 'latitude'>): boolean {
  // 6 位小数约 0.1m，超出视为位置确实变化
  return Math.abs(a.longitude - b.longitude) < 1e-6 && Math.abs(a.latitude - b.latitude) < 1e-6
}

// 结果区展示最近一次实际搜索的中心来源与范围，避免表单改动后与结果不一致
const lastSearch = reactive({
  searchId: undefined as string | undefined,
  centerSource: 'default' as CenterSource,
  radius: 3000,
  longitude: DEFAULT_CENTER.longitude,
  latitude: DEFAULT_CENTER.latitude,
  keywords: '',
  types: '',
  coordinateSystem: 'GCJ02' as 'GCJ02' | 'WGS84',
})

const total = computed(() => result.value?.page?.total ?? result.value?.venues.length ?? 0)
const totalPages = computed(() => result.value?.page?.totalPages ?? Math.ceil(total.value / PAGE_LIMIT))
const showPagination = computed(() => total.value > PAGE_LIMIT && totalPages.value > 1)
const centerSourceLabel = computed(() => CENTER_SOURCE_LABELS[centerSource.value])
const lastSearchCenterLabel = computed(() => CENTER_SOURCE_LABELS[lastSearch.centerSource])
const lastSearchRadiusLabel = computed(() => radiusLabel(lastSearch.radius))

function radiusLabel(radius: number): string {
  const option = RADIUS_OPTIONS.find((item) => item.value === radius)
  if (option) return option.label
  return `${Number((radius / 1000).toFixed(1))} km`
}

function errorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : '请求失败，请稍后重试'
}

function coordinateValue(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function buildVenueQuery(pageNumber: number, search = lastSearch) {
  return {
    searchId: search.searchId,
    longitude: search.longitude,
    latitude: search.latitude,
    radius: search.radius,
    keywords: search.keywords || undefined,
    types: search.types || undefined,
    limit: PAGE_LIMIT,
    page: pageNumber,
    coordinateSystem: search.coordinateSystem,
  }
}

async function load(targetPage = 1) {
  if (loading.value) {
    reloadQueued = targetPage
    return
  }
  const longitude = coordinateValue(form.longitude)
  if (longitude === null || longitude < -180 || longitude > 180) {
    ElMessage.warning('请输入合法经度（-180~180）')
    return
  }
  const latitude = coordinateValue(form.latitude)
  if (latitude === null || latitude < -90 || latitude > 90) {
    ElMessage.warning('请输入合法纬度（-90~90）')
    return
  }
  const radius = Number(form.radius)
  if (!Number.isFinite(radius) || radius < 100 || radius > 50000) {
    ElMessage.warning('搜索半径需在 100~50000 米之间')
    return
  }

  const search = {
    searchId: globalThis.crypto?.randomUUID?.(),
    centerSource: centerSource.value, radius, longitude, latitude,
    keywords: form.keywords.trim(), types: form.types, coordinateSystem: form.coordinateSystem,
  }

  const seq = ++requestSeq
  loading.value = true
  pageLoading.value = false
  pageError.value = ''
  pendingPage.value = null
  error.value = ''
  consentRequired.value = false
  try {
    const response = await searchVenues(buildVenueQuery(targetPage, search))
    if (seq !== requestSeq) return
    Object.assign(lastSearch, search)
    result.value = response
    page.value = response.page?.page ?? targetPage
    syncVenueQuery(lastSearch, page.value)
  } catch (err) {
    if (seq !== requestSeq) return
    if (err instanceof ApiError && err.code === 'CONSENT_REQUIRED') {
      consentRequired.value = true
      error.value = ''
    } else {
      consentRequired.value = false
      error.value = errorMessage(err)
    }
    result.value = null
  } finally {
    if (seq === requestSeq) {
      loading.value = false
      if (reloadQueued !== null) {
        const queuedPage = reloadQueued
        reloadQueued = null
        void load(queuedPage)
        return
      }
    }
  }
}

function handleSearch(targetPage = 1) {
  centerTouched = true
  pageError.value = ''
  pendingPage.value = null
  void load(targetPage)
}

async function requestPage(targetPage: number) {
  if (loading.value || !result.value) return
  if (!Number.isInteger(targetPage) || targetPage < 1 || targetPage > totalPages.value) return
  if (targetPage === page.value) return

  const seq = ++requestSeq
  pendingPage.value = targetPage
  pageError.value = ''
  pageLoading.value = true
  try {
    const response = await searchVenues(buildVenueQuery(targetPage))
    if (seq !== requestSeq) return
    // 只替换为当前页结果，不追加旧页数据
    result.value = response
    page.value = response.page?.page ?? targetPage
    syncVenueQuery(lastSearch, page.value)
    pendingPage.value = null
    pageLoading.value = false
  } catch (err) {
    if (seq !== requestSeq) return
    // 失败时保留当前页结果和页码，仅显示局部错误，重试时重发目标页
    pageLoading.value = false
    pageError.value = errorMessage(err)
  }
}

function onPageChange(targetPage: number) {
  void requestPage(targetPage)
}

function retryPage() {
  if (loading.value || pageLoading.value) return
  const targetPage = pendingPage.value ?? page.value + 1
  if (!Number.isInteger(targetPage) || targetPage < 1 || targetPage > totalPages.value) return
  pageError.value = ''
  void requestPage(targetPage)
}

function onManualCoordinateChange() {
  centerTouched = true
  // 手填坐标默认按高德 GCJ-02 解释；定位成功后才使用浏览器 WGS-84
  form.coordinateSystem = 'GCJ02'
  centerSource.value = 'manual'
}

function restoreDefaultCenter() {
  centerTouched = true
  form.longitude = DEFAULT_CENTER.longitude
  form.latitude = DEFAULT_CENTER.latitude
  form.coordinateSystem = 'GCJ02'
  centerSource.value = 'default'
  handleSearch()
}

/** 将当前定位（浏览器 WGS-84）写入搜索中心。 */
function applyCurrentLocation(fix: UserLocationFix) {
  form.longitude = fix.longitude
  form.latitude = fix.latitude
  form.coordinateSystem = 'WGS84'
  centerSource.value = 'current'
}

/**
 * 进入页面/session 恢复时解析「我的位置」：
 * - 本会话已有定位（用户点过「使用我的位置」）或浏览器已授予定位权限：始终重新读取一次高精度新鲜定位
 *   （enableHighAccuracy + maximumAge=0），即使 Permissions API 暂时显示 prompt（浏览器「仅本次允许」）也尝试，
 *   避免直接沿用旧坐标；成功且坐标变化时通知小析天气刷新；
 * - 未授权且本会话没有定位：不主动调用定位，避免无故弹授权框，也无需默认区域以外的回退；
 * - 读取失败/被拒绝：才回退本会话内存中最近一次定位；两者都没有时保持默认区域。
 */
async function resolveInitialCenter() {
  const remembered = getUserLocationFix()
  const canRequestFresh = Boolean(remembered) || (await geolocationPermissionGranted())
  if (canRequestFresh) {
    const fresh = await readBrowserLocationFix()
    if (pageDisposed) return
    if (fresh && !centerTouched) {
      applyCurrentLocation(fresh)
      setUserLocationFix(fresh, { notify: !remembered || !sameFix(remembered, fresh) })
      return
    }
  }
  if (pageDisposed || centerTouched) return
  if (remembered) applyCurrentLocation(remembered)
}

/**
 * 浏览器页签/窗口切回前台（或 bfcache 恢复）时：若当前中心仍是「我的位置」，
 * 重新取一次新鲜定位；坐标确有变化才更新中心并重查，避免停留在上一次/浏览器缓存的坐标。
 */
async function refreshCurrentLocationOnReturn() {
  if (pageDisposed || refreshingCurrentLocation || resolvingCenter.value || loading.value || locating.value) return
  if (centerSource.value !== 'current') return
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
  refreshingCurrentLocation = true
  try {
    const fresh = await readBrowserLocationFix()
    if (pageDisposed || !fresh || centerSource.value !== 'current') return
    if (sameFix(fresh, form)) {
      setUserLocationFix(fresh, { notify: false })
      return
    }
    applyCurrentLocation(fresh)
    setUserLocationFix(fresh, { notify: true })
    handleSearch(1)
  } finally {
    refreshingCurrentLocation = false
  }
}

function handleVisibilityChange() {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
  void refreshCurrentLocationOnReturn()
}

function handlePageShow(event: PageTransitionEvent) {
  if (!event.persisted) return
  void refreshCurrentLocationOnReturn()
}

function useMyLocation() {
  centerTouched = true
  if (!('geolocation' in navigator) || !navigator.geolocation) {
    ElMessage.warning(LOCATION_FAILED_MESSAGE)
    return
  }
  locating.value = true
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      if (pageDisposed) return
      // 浏览器 Geolocation 返回 WGS-84；服务端会转换后再查询，且不落库位置
      const fix = readGeolocationPosition(pos)
      applyCurrentLocation(fix)
      locating.value = false
      // 共享给同一页面的小析助手等模块用于当地天气查询（仅内存，不写入本地存储）
      setUserLocationFix(fix)
      ElMessage.success('已定位到当前位置')
      handleSearch()
    },
    () => {
      if (pageDisposed) return
      locating.value = false
      ElMessage.warning(LOCATION_FAILED_MESSAGE)
    },
    // enableHighAccuracy + maximumAge=0：强制取高精度新鲜定位，不复用浏览器缓存的粗粒度位置
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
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

// 路由 query 变化（浏览器前进/后退或手动修改地址栏）时同步筛选条件并用当前中心点重查；
// 页面自身搜索后写入 query 的变化与 lastSearch 一致，直接忽略避免重复请求。
watch(routeQuery.query, (query) => {
  const next = readVenueUrlFilters(query)
  if (
    next.keywords === lastSearch.keywords &&
    next.types === lastSearch.types &&
    next.radius === lastSearch.radius &&
    next.pageNumber === page.value
  ) return
  form.keywords = next.keywords
  form.types = next.types
  form.radius = next.radius
  centerTouched = true
  void load(next.pageNumber)
})

onMounted(async () => {
  document.addEventListener('visibilitychange', handleVisibilityChange)
  window.addEventListener('pageshow', handlePageShow)
  try {
    await resolveInitialCenter()
  } finally {
    resolvingCenter.value = false
  }
  // 解析定位期间用户已自行操作（点定位/搜索/改坐标）则不再重复首查
  if (centerTouched) return
  handleSearch(initialFilters.pageNumber)
})

onBeforeUnmount(() => {
  pageDisposed = true
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  window.removeEventListener('pageshow', handlePageShow)
})
</script>

<template>
  <div class="ext-page">
    <PageHeader
      eyebrow="学生端 · 附近运动场所"
      title="附近运动场所"
      description="查找附近运动场馆、公园步道等，可按关键词、类型和距离筛选。"
    />

    <section class="panel filter-panel">
      <div class="center-row">
        <span class="center-status" aria-live="polite">
          <el-icon><Location /></el-icon>
          <span>当前中心：{{ centerSourceLabel }}</span>
        </span>
        <div class="center-actions">
          <el-button :loading="locating" @click="useMyLocation">
            <el-icon><Aim /></el-icon><span>使用我的位置</span>
          </el-button>
          <el-button type="primary" :loading="loading" :disabled="consentRequired" @click="handleSearch()">
            <el-icon><Search /></el-icon><span>搜索附近场所</span>
          </el-button>
        </div>
      </div>

      <div class="filter-grid">
        <label class="field field--keywords">
          <span>场馆名称或关键词</span>
          <el-input
            v-model="form.keywords"
            maxlength="30"
            placeholder="场馆名称或关键词，如：篮球、游泳、健身步道"
            clearable
            @keyup.enter="handleSearch()"
          />
        </label>
        <label class="field">
          <span>场所类型</span>
          <el-select v-model="form.types" @change="handleSearch()">
            <el-option v-for="t in TYPES" :key="t.value" :label="t.label" :value="t.value" />
          </el-select>
        </label>
        <label class="field">
          <span>搜索范围</span>
          <el-select v-model="form.radius" @change="handleSearch()">
            <el-option v-for="r in RADIUS_OPTIONS" :key="r.value" :label="r.label" :value="r.value" />
          </el-select>
        </label>
      </div>

      <div class="advanced-bar">
        <button
          type="button"
          class="advanced-toggle"
          :class="{ 'is-open': advancedOpen }"
          :aria-expanded="advancedOpen"
          aria-controls="venue-advanced"
          @click="advancedOpen = !advancedOpen"
        >
          <el-icon><ArrowDown /></el-icon>
          <span>高级设置：手动指定中心点</span>
        </button>
      </div>

      <div v-if="advancedOpen" id="venue-advanced" class="advanced-panel">
        <div class="advanced-grid">
          <label class="field">
            <span>中心经度</span>
            <el-input-number
              v-model="form.longitude"
              :step="0.0001"
              :precision="6"
              controls-position="right"
              @input="onManualCoordinateChange"
              @change="onManualCoordinateChange"
              @update:model-value="onManualCoordinateChange"
            />
          </label>
          <label class="field">
            <span>中心纬度</span>
            <el-input-number
              v-model="form.latitude"
              :step="0.0001"
              :precision="6"
              controls-position="right"
              @input="onManualCoordinateChange"
              @change="onManualCoordinateChange"
              @update:model-value="onManualCoordinateChange"
            />
          </label>
          <label class="field">
            <span>输入坐标系</span>
            <el-select v-model="form.coordinateSystem">
              <el-option label="GCJ-02（高德坐标）" value="GCJ02" />
              <el-option label="WGS-84（浏览器坐标）" value="WGS84" />
            </el-select>
          </label>
        </div>
        <div class="advanced-foot">
          <p class="advanced-hint">仅开发调试或特殊场景使用，普通搜索无需填写。</p>
          <el-button @click="restoreDefaultCenter">恢复默认中心</el-button>
        </div>
      </div>

      <p class="privacy-hint">定位仅用于本次周边查询，不保存你的实时位置。</p>
    </section>

    <div v-if="result && !result.amapConfigured" class="notice notice--warning">
      <el-icon><Warning /></el-icon>
      <span>当前暂未接入实时场馆数据，已展示缓存数据（降级），结果可能不是最新。</span>
    </div>
    <div v-else-if="result?.degraded" class="notice notice--warning">
      <el-icon><Warning /></el-icon>
      <span v-if="result.cacheUsed">实时场馆数据暂不可用，已展示缓存数据（降级），结果可能不是最新。</span>
      <span v-else>实时场馆数据暂不可用，当前页没有可用的缓存数据。</span>
    </div>

    <div class="results-area" :aria-busy="loading || pageLoading || resolvingCenter">
      <StatePanel v-if="(loading || resolvingCenter) && !result" type="loading" />
    <StatePanel
      v-else-if="consentRequired"
      type="empty"
      title="需要先开启「附近运动场所定位」授权"
      description="周边搜索需要使用你的位置信息，仅用于本次查询且不保存实时位置。请先在授权设置中开启「附近运动场所定位」授权后再搜索。"
    >
      <el-button type="primary" @click="router.push('/student/growth/consents')">前往授权设置</el-button>
    </StatePanel>
    <StatePanel v-else-if="error" type="error" title="场所搜索失败" :description="error" @retry="handleSearch()" />
    <StatePanel
      v-else-if="result?.degraded && !result.cacheUsed"
      type="error"
      title="实时查询失败，暂无匹配缓存"
      description="请稍后重试，重新查询第一页。"
      @retry="handleSearch()"
    />
    <StatePanel
      v-else-if="result && total === 0"
      type="empty"
      title="附近没有找到符合条件的运动场所"
      description="可以尝试扩大搜索范围、更换场所类型，或点击「使用我的位置」重新定位"
    />

    <template v-else-if="result">
      <div class="result-meta">
        <span>
          <el-icon><Location /></el-icon>
          搜索中心：{{ lastSearchCenterLabel }} · 搜索范围 {{ lastSearchRadiusLabel }}
        </span>
        <span>{{ result.page?.totalLowerBound ? '至少' : '共' }} {{ total }} 个结果{{ result.cacheUsed ? ' · 含缓存数据' : '' }}</span>
        <span class="source-chip" :class="result.dataSource === 'AMAP_V5' ? 'source-chip--live' : 'source-chip--fallback'">
          数据来源：{{ result.dataSource === 'AMAP_V5' ? '实时数据' : '缓存数据（降级）' }}
        </span>
      </div>

      <div class="venue-grid">
        <article v-for="v in result.venues" :key="v.poiId" class="venue-card">
          <div class="venue-card__media">
            <VenueImage
              :photo-url="v.photoUrl"
              :photo-status="v.photoStatus"
              :placeholder-path="v.placeholderPath"
              :placeholder-label="v.placeholderLabel"
            />
          </div>
          <div class="venue-card__body">
            <div class="venue-card__top">
              <h3>{{ v.name }}</h3>
            </div>
            <p class="type-line">
              <span class="status-chip">{{ v.typeName || v.typeCode }}</span>
              <span class="status-chip" :class="photoStatusTone(v.photoStatus)">{{ photoStatusLabel(v.photoStatus) }}</span>
              <span v-if="v.photoStatus === 'VALID' && v.photoUrl" class="status-chip">图片来源：高德地图</span>
              <span v-if="v.fromCache" class="status-chip status--info">本地缓存</span>
            </p>
            <p class="address">
              <el-icon><Location /></el-icon>
              <span :title="v.address || '地址未提供'">{{ v.address || '地址未提供' }}</span>
            </p>
            <div class="venue-card__foot">
              <span class="distance">{{ formatDistance(v.distanceM) }}</span>
              <el-button text type="primary" size="small" @click="openMap(v)">
                <el-icon><TopRight /></el-icon>
                <span>在地图应用中查看</span>
              </el-button>
            </div>
          </div>
        </article>
      </div>

      <div v-if="pageLoading || pageError" class="page-feedback" aria-live="polite">
        <template v-if="pageError">
          <span class="page-feedback__error">加载失败：{{ pageError }}</span>
          <el-button text type="primary" size="small" @click="retryPage">重试</el-button>
        </template>
        <span v-else class="page-feedback__loading">正在加载第 {{ pendingPage }} 页…</span>
      </div>

      <div v-if="showPagination" class="pagination-bar">
        <el-pagination
          :current-page="page"
          :page-size="PAGE_LIMIT"
          :total="total"
          :pager-count="5"
          background
          :layout="result.page?.totalLowerBound ? 'prev, pager, next' : 'total, prev, pager, next'"
          @current-change="onPageChange"
        />
      </div>
    </template>
    </div>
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
  border-radius: var(--radius-xl);
  padding: var(--space-3) var(--space-4);
  box-shadow: var(--shadow-card);
}

.center-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.center-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-pill);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: var(--text-xs);
  line-height: 1.6;
}

.center-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.center-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.filter-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-3);
  margin-top: var(--space-3);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.field :deep(.el-input-number),
.field :deep(.el-select),
.field :deep(.el-input) {
  width: 100%;
}

.advanced-bar {
  margin-top: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border-light);
}

.advanced-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-primary);
  font-size: var(--text-xs);
  font-weight: 500;
  line-height: 1.6;
  cursor: pointer;
}

.advanced-toggle:hover {
  color: var(--color-primary-hover);
}

.advanced-toggle .el-icon {
  transition: transform var(--motion-fast);
}

.advanced-toggle.is-open .el-icon {
  transform: rotate(180deg);
}

.advanced-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
}

.advanced-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-3);
}

.advanced-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.advanced-hint {
  margin: 0;
  font-size: var(--text-2xs);
  line-height: 1.6;
  color: var(--color-text-tertiary);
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

.results-area {
  overflow-anchor: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.venue-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: var(--space-4);
}

.venue-card {
  display: flex;
  flex-direction: row;
  align-items: stretch;
  width: 100%;
  min-width: 0;
  padding: var(--space-4);
  gap: var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  background: var(--color-bg-surface);
  box-shadow: var(--shadow-card);
  transition:
    border-color 160ms ease,
    box-shadow 160ms ease;
}

.venue-card:hover {
  border-color: var(--color-border-strong);
  box-shadow: var(--shadow-popover);
}

.venue-card__media {
  flex: 0 0 280px;
  width: 280px;
  height: 168px;
  align-self: center;
  overflow: hidden;
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
}

.venue-card__media :deep(.venue-image) {
  width: 100%;
  height: 100%;
  aspect-ratio: auto;
  border-radius: var(--radius-md);
}

.venue-card__media :deep(.venue-image__badge) {
  display: none;
}

.venue-card__media :deep(.venue-image__img--placeholder) {
  object-fit: contain;
}

.venue-card__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}

.venue-card__top {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  min-width: 0;
}

.venue-card__top h3 {
  flex: 1 1 auto;
  min-width: 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-md);
  font-weight: 600;
  line-height: 1.4;
}

.distance {
  flex: none;
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  font-weight: 600;
  white-space: nowrap;
}

.type-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.status-chip {
  padding: 1px 6px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-pill);
  background: var(--color-bg-muted);
  font-size: var(--text-2xs);
  line-height: 1.6;
}

.status--success { color: var(--color-success); border-color: var(--color-success-border); background: var(--color-success-soft); }
.status--danger { color: var(--color-danger); border-color: var(--color-danger-border); background: var(--color-danger-soft); }
.status--neutral { color: var(--color-text-tertiary); }
.status--info { color: var(--color-info); border-color: var(--color-info-border); background: var(--color-info-soft); }

.address {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  min-width: 0;
  margin: 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-sm);
  line-height: 1.6;
}

.address .el-icon {
  flex: none;
  margin-top: 2px;
  font-size: var(--text-sm);
}

.address span {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
  white-space: normal;
}

.venue-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-2);
  min-width: 0;
  margin-top: auto;
  padding-top: var(--space-2);
  border-top: 1px solid var(--color-border-light);
}

.page-feedback {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  min-height: 32px;
  color: var(--color-text-tertiary);
  font-size: var(--text-sm);
  line-height: 1.6;
}

.page-feedback__error {
  color: var(--color-danger);
  overflow-wrap: anywhere;
}

.page-feedback__loading {
  color: var(--color-text-secondary);
}

/* 给翻页提示预留空间，避免加载时将分页控件挤出视口。 */
.venue-grid + .pagination-bar {
  padding-top: calc(32px + var(--space-4));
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

@media (max-width: 1024px) {
  .venue-card__media {
    flex-basis: 220px;
    width: 220px;
    height: 132px;
  }
  .filter-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .field--keywords {
    grid-column: 1 / -1;
  }
  .advanced-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .venue-card {
    flex-direction: column;
    gap: 0;
    padding: 0;
    overflow: hidden;
  }
  .venue-card__media {
    flex: none;
    align-self: stretch;
    width: 100%;
    height: auto;
    aspect-ratio: 16 / 9;
    border-radius: 0;
  }
  .venue-card__media :deep(.venue-image) {
    border: 0;
    border-radius: 0;
  }
  .venue-card__body {
    padding: var(--space-4);
  }
  .filter-grid,
  .advanced-grid {
    grid-template-columns: 1fr;
  }
  .field--keywords {
    grid-column: auto;
  }
  .center-row {
    align-items: flex-start;
  }
  .center-actions {
    width: 100%;
    justify-content: flex-start;
  }
  .advanced-foot {
    align-items: flex-start;
    flex-direction: column;
  }
  .page-feedback {
    justify-content: flex-start;
  }
  .pagination-bar {
    justify-content: center;
  }
  .pagination-bar :deep(.el-pagination) {
    justify-content: center;
  }
}
</style>
