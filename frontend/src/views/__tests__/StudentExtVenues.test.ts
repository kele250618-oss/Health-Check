import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import StudentExtVenues from '@/views/student/StudentExtVenues.vue'
import type { VenueItem } from '@/api/ext'
import { ApiError } from '@/api/http'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  currentRoute: null as null | { value: { query: Record<string, unknown> } },
  searchVenues: vi.fn(),
  getCurrentPosition: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({
    push: mocks.push,
    replace: mocks.replace,
    get currentRoute() {
      return mocks.currentRoute
    },
  }),
  useRoute: () => ({ get query() { return mocks.currentRoute?.value.query ?? {} } }),
}))

vi.mock('@/api/ext', () => ({
  searchVenues: mocks.searchVenues,
}))

const venue: VenueItem = {
  poiId: 'B000A83M61',
  name: '测试篮球场',
  typeCode: '080104',
  typeName: '篮球场',
  address: '测试路 1 号',
  longitude: 119.401,
  latitude: 26.081,
  distanceM: 800,
  photoUrl: null,
  photoStatus: 'MISSING',
  placeholderPath: '/static/placeholders/default_venue.png',
  placeholderLabel: '示意图/暂无图片',
  fromCache: false,
}

function makeVenue(index: number, overrides: Partial<VenueItem> = {}): VenueItem {
  return {
    ...venue,
    poiId: `P${index}`,
    name: `测试场所 ${index}`,
    longitude: 119.4 + index * 0.001,
    latitude: 26.08 + index * 0.001,
    distanceM: 100 * index,
    ...overrides,
  }
}

function searchResult(params: Record<string, unknown>) {
  return {
    amapConfigured: true,
    degraded: false,
    cacheUsed: false,
    dataSource: 'AMAP_V5',
    coordinateSystem: 'GCJ02',
    message: null,
    longitude: params.longitude,
    latitude: params.latitude,
    radius: params.radius,
    venues: [venue],
    page: {
      page: params.page ?? 1,
      pageSize: params.limit ?? 5,
      total: 1,
      totalPages: 1,
      hasNext: false,
      hasPrev: false,
    },
  }
}

function pagedResult(params: Record<string, unknown>, venues: VenueItem[], total: number) {
  const page = Number(params.page ?? 1)
  const limit = Number(params.limit ?? 5)
  const totalPages = Math.max(1, Math.ceil(total / limit))
  return {
    ...searchResult(params),
    venues,
    page: {
      page,
      pageSize: limit,
      total,
      totalPages,
      hasNext: page < totalPages,
      hasPrev: page > 1,
    },
  }
}

const wrappers: VueWrapper[] = []

async function mountPage() {
  const wrapper = mount(StudentExtVenues, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  })
  wrappers.push(wrapper)
  await flushPromises()
  await nextTick()
  return wrapper
}

function norm(text: string | null | undefined): string {
  return (text || '').replace(/\s+/g, ' ').trim()
}

function buttonByText(wrapper: VueWrapper, text: string) {
  const button = wrapper.findAll('button').find((item) => item.text().includes(text))
  expect(button, `未找到按钮：${text}`).toBeTruthy()
  return button!
}

async function flushUi() {
  await flushPromises()
  await nextTick()
}

function pageTwoItem(wrapper: VueWrapper) {
  const item = wrapper.findAll('.el-pager li').find((li) => li.text().trim() === '2')
  expect(item, '未找到第 2 页页码').toBeTruthy()
  return item!
}

async function clickPage(wrapper: VueWrapper, target: number) {
  if (target === 2) {
    await pageTwoItem(wrapper).trigger('click')
  } else {
    const pagination = wrapper.findComponent({ name: 'ElPagination' })
    pagination.vm.$emit('current-change', target)
  }
  await flushUi()
}

function usePagedMock(pages: VenueItem[][], total: number) {
  mocks.searchVenues.mockImplementation(async (params: Record<string, unknown>) => {
    const target = Number(params.page ?? 1)
    return pagedResult(params, pages[target - 1] ?? [], total)
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.currentRoute = ref({ query: {} })
  mocks.replace.mockReset().mockResolvedValue(undefined)
  mocks.searchVenues.mockImplementation(async (params: Record<string, unknown>) => searchResult(params))
  mocks.getCurrentPosition.mockImplementation(
    (success: (position: { coords: { longitude: number; latitude: number } }) => void) => {
      success({ coords: { longitude: 120.1234567, latitude: 30.654321 } })
    },
  )
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition: mocks.getCurrentPosition },
  })
})

afterEach(() => {
  while (wrappers.length) wrappers.pop()?.unmount()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('StudentExtVenues 附近运动场所', () => {
  it('首屏隐藏技术字段并按默认区域自动搜索，结果区不展示原始坐标和技术术语', async () => {
    const wrapper = await mountPage()

    expect(mocks.searchVenues).toHaveBeenCalledTimes(1)
    expect(mocks.searchVenues).toHaveBeenCalledWith(
      expect.objectContaining({
        longitude: 119.4005,
        latitude: 26.0805,
        radius: 3000,
        limit: 5,
        page: 1,
        coordinateSystem: 'GCJ02',
      }),
    )

    const filterText = norm(wrapper.find('.filter-panel').text())
    expect(filterText).toContain('当前中心：默认区域')
    expect(filterText).toContain('使用我的位置')
    expect(filterText).toContain('搜索附近场所')
    expect(filterText).toContain('场馆名称或关键词')
    expect(filterText).toContain('场所类型')
    expect(filterText).toContain('搜索范围')
    expect(filterText).not.toContain('输入坐标系')
    expect(filterText).not.toContain('中心经度')
    expect(filterText).not.toContain('中心纬度')
    expect(filterText).not.toContain('每页条数')
    expect(filterText).not.toContain('GCJ-02')
    expect(filterText).not.toContain('WGS-84')
    expect(wrapper.find('#venue-advanced').exists()).toBe(false)

    const keyword = wrapper.find('input[placeholder="场馆名称或关键词，如：篮球、游泳、健身步道"]')
    expect(keyword.exists()).toBe(true)
    expect(keyword.attributes('maxlength')).toBe('30')

    const meta = norm(wrapper.find('.result-meta').text())
    expect(meta).toContain('搜索中心：默认区域 · 搜索范围 3 km')
    expect(meta).toContain('共 1 个结果')
    expect(meta).toContain('实时数据')
    expect(meta).not.toContain('119.4005')
    expect(meta).not.toContain('26.0805')
    expect(meta).not.toContain('高德 v5')
    expect(norm(wrapper.text())).not.toContain('GCJ-02')
    expect(norm(wrapper.text())).not.toContain('WGS-84')
    expect(wrapper.findComponent(PageHeader).props('description')).toBe(
      '查找附近运动场馆、公园步道等，可按关键词、类型和距离筛选。',
    )
    expect(wrapper.find('.pagination-bar').exists()).toBe(false)
  })

  it('关键词支持回车触发搜索并重置到 page=1、limit=5', async () => {
    const wrapper = await mountPage()
    const keyword = wrapper.find('input[placeholder="场馆名称或关键词，如：篮球、游泳、健身步道"]')
    await keyword.setValue('篮球')
    await keyword.trigger('keyup.enter')
    await flushUi()

    expect(mocks.searchVenues).toHaveBeenCalledTimes(2)
    expect(mocks.searchVenues.mock.calls[1][0]).toEqual(
      expect.objectContaining({
        keywords: '篮球',
        page: 1,
        limit: 5,
      }),
    )
  })

  it('展开高级设置后才显示坐标、坐标系、提示与恢复默认中心', async () => {
    const wrapper = await mountPage()
    const toggle = wrapper.find('button.advanced-toggle')
    expect(toggle.attributes('aria-expanded')).toBe('false')

    await toggle.trigger('click')

    expect(toggle.attributes('aria-expanded')).toBe('true')
    const panel = wrapper.find('#venue-advanced')
    expect(panel.exists()).toBe(true)
    const panelText = norm(panel.text())
    expect(panelText).toContain('中心经度')
    expect(panelText).toContain('中心纬度')
    expect(panelText).toContain('输入坐标系')
    expect(panelText).toContain('GCJ-02（高德坐标）')
    expect(panelText).toContain('恢复默认中心')
    expect(panelText).toContain('仅开发调试或特殊场景使用，普通搜索无需填写。')

    // 坐标系选项在下拉展开后可见
    await panel.find('.advanced-grid .el-select').trigger('click')
    await flushUi()
    expect(norm(document.body.textContent)).toContain('WGS-84（浏览器坐标）')
  })

  it('定位成功后传 WGS84、自动回到第 1 页并按 limit=5 搜索，提示定位成功', async () => {
    const wrapper = await mountPage()

    await buttonByText(wrapper, '使用我的位置').trigger('click')
    await flushUi()

    expect(mocks.getCurrentPosition).toHaveBeenCalledTimes(1)
    expect(mocks.searchVenues).toHaveBeenCalledTimes(2)
    const params = mocks.searchVenues.mock.calls[1][0]
    expect(params.coordinateSystem).toBe('WGS84')
    expect(params.longitude).toBeCloseTo(120.123457, 6)
    expect(params.latitude).toBeCloseTo(30.654321, 6)
    expect(params.page).toBe(1)
    expect(params.limit).toBe(5)
    expect(norm(wrapper.find('.filter-panel').text())).toContain('当前中心：我的位置')
    expect(norm(wrapper.find('.result-meta').text())).toContain('搜索中心：我的位置 · 搜索范围 3 km')

    const bodyText = norm(document.body.textContent)
    expect(bodyText).toContain('已定位到当前位置')
    expect(bodyText).not.toContain('WGS-84')
    expect(bodyText).not.toContain('GCJ-02')
  })

  it('定位失败时保留当前中心与已有结果，只提示授权/定位问题', async () => {
    mocks.getCurrentPosition.mockImplementation(
      (_success: unknown, error: (err: { code: number; message: string }) => void) => {
        error({ code: 1, message: 'denied' })
      },
    )
    const wrapper = await mountPage()
    const beforeMeta = norm(wrapper.find('.result-meta').text())

    await buttonByText(wrapper, '使用我的位置').trigger('click')
    await flushUi()

    expect(mocks.searchVenues).toHaveBeenCalledTimes(1)
    expect(norm(wrapper.find('.filter-panel').text())).toContain('当前中心：默认区域')
    expect(norm(wrapper.find('.result-meta').text())).toBe(beforeMeta)
    expect(norm(document.body.textContent)).toContain('定位失败或未授权，可继续使用当前搜索中心，或检查浏览器定位权限')
  })

  it('手动修改经纬度后自动切回 GCJ02 与“手动位置”，再搜索使用新坐标', async () => {
    const wrapper = await mountPage()

    await buttonByText(wrapper, '使用我的位置').trigger('click')
    await flushUi()
    expect(mocks.searchVenues.mock.calls[1][0].coordinateSystem).toBe('WGS84')

    await wrapper.find('button.advanced-toggle').trigger('click')
    await flushUi()
    expect(norm(wrapper.find('.center-status').text())).toContain('我的位置')
    expect(norm(wrapper.find('.advanced-grid').text())).toContain('WGS-84（浏览器坐标）')
    const longitudeInput = wrapper.findAll('.advanced-grid .el-input-number input')[0]
    await longitudeInput.setValue('120.5')
    await longitudeInput.trigger('change')
    await flushUi()

    expect(norm(wrapper.find('.center-status').text())).toContain('手动位置')
    expect(norm(wrapper.find('.advanced-grid').text())).toContain('GCJ-02（高德坐标）')

    await buttonByText(wrapper, '搜索附近场所').trigger('click')
    await flushUi()

    expect(mocks.searchVenues).toHaveBeenCalledTimes(3)
    const params = mocks.searchVenues.mock.calls[2][0]
    expect(params.coordinateSystem).toBe('GCJ02')
    expect(params.longitude).toBeCloseTo(120.5, 6)
    expect(params.page).toBe(1)
    expect(params.limit).toBe(5)
    expect(norm(wrapper.find('.result-meta').text())).toContain('搜索中心：手动位置 · 搜索范围 3 km')
  })

  it('非法经度给出中文提示且不发起请求', async () => {
    const wrapper = await mountPage()
    await wrapper.find('button.advanced-toggle').trigger('click')
    const longitudeInput = wrapper.findAll('.advanced-grid .el-input-number input')[0]
    await longitudeInput.setValue('181')
    await longitudeInput.trigger('change')
    await flushUi()

    await buttonByText(wrapper, '搜索附近场所').trigger('click')
    await flushUi()

    expect(mocks.searchVenues).toHaveBeenCalledTimes(1)
    expect(norm(document.body.textContent)).toContain('请输入合法经度（-180~180）')
  })

  it('恢复默认中心后回到默认区域、GCJ02 并重新搜索 page=1、limit=5', async () => {
    const wrapper = await mountPage()

    await buttonByText(wrapper, '使用我的位置').trigger('click')
    await flushUi()
    await wrapper.find('button.advanced-toggle').trigger('click')
    await buttonByText(wrapper, '恢复默认中心').trigger('click')
    await flushUi()

    expect(mocks.searchVenues).toHaveBeenCalledTimes(3)
    const params = mocks.searchVenues.mock.calls[2][0]
    expect(params).toEqual(
      expect.objectContaining({
        longitude: 119.4005,
        latitude: 26.0805,
        radius: 3000,
        page: 1,
        limit: 5,
        coordinateSystem: 'GCJ02',
      }),
    )
    expect(norm(wrapper.find('.center-status').text())).toContain('默认区域')
    expect(norm(wrapper.find('.result-meta').text())).toContain('搜索中心：默认区域 · 搜索范围 3 km')
  })

  it('高德失败且无缓存时提示重试，不显示正常空结果或已展示缓存', async () => {
    mocks.searchVenues.mockResolvedValueOnce({
      ...pagedResult({}, [], 0), degraded: true, cacheUsed: false, dataSource: 'AMAP_V5_FAILED_CACHE',
    })
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('实时查询失败，暂无匹配缓存')
    expect(wrapper.text()).not.toContain('已展示缓存数据')
    expect(wrapper.text()).not.toContain('附近没有找到符合条件的运动场所')
  })

  it('高德返回数量下限时显示至少，分页栏不误报精确总数', async () => {
    const data = pagedResult({ page: 1 }, Array.from({ length: 5 }, (_, i) => makeVenue(i + 1)), 25)
    mocks.searchVenues.mockResolvedValueOnce({ ...data, page: { ...data.page, totalLowerBound: true } })
    const wrapper = await mountPage()
    expect(norm(wrapper.get('.result-meta').text())).toContain('至少 25 个结果')
    expect(wrapper.find('.el-pagination__total').exists()).toBe(false)
    expect(pageTwoItem(wrapper).text()).toBe('2')
  })

  it('总数 8 条时第 1 页显示 5 条并出现分页，点击第 2 页后只替换为剩余 3 条', async () => {
    usePagedMock(
      [
        Array.from({ length: 5 }, (_, index) => makeVenue(index + 1)),
        Array.from({ length: 3 }, (_, index) => makeVenue(index + 6)),
      ],
      8,
    )
    const wrapper = await mountPage()

    expect(mocks.searchVenues.mock.calls[0][0]).toEqual(expect.objectContaining({ page: 1, limit: 5 }))
    expect(wrapper.findAll('.venue-card')).toHaveLength(5)
    expect(wrapper.find('.pagination-bar').exists()).toBe(true)
    expect(wrapper.find('.el-pagination').exists()).toBe(true)
    expect(wrapper.find('.el-pagination__sizes').exists()).toBe(false)
    expect(wrapper.find('.el-pagination__jump').exists()).toBe(false)
    expect(norm(wrapper.find('.result-meta').text())).toContain('共 8 个结果')
    expect(wrapper.findAll('.venue-card').map((card) => card.find('h3').text())).toEqual([
      '测试场所 1',
      '测试场所 2',
      '测试场所 3',
      '测试场所 4',
      '测试场所 5',
    ])

    await clickPage(wrapper, 2)

    expect(mocks.searchVenues).toHaveBeenCalledTimes(2)
    expect(mocks.searchVenues.mock.calls[1][0]).toEqual(
      expect.objectContaining({
        page: 2,
        limit: 5,
        longitude: 119.4005,
        latitude: 26.0805,
        radius: 3000,
        coordinateSystem: 'GCJ02',
      }),
    )
    const cards = wrapper.findAll('.venue-card')
    expect(cards).toHaveLength(3)
    expect(cards.map((card) => card.find('h3').text())).toEqual(['测试场所 6', '测试场所 7', '测试场所 8'])
    expect(norm(wrapper.text())).not.toContain('测试场所 1')
    expect(wrapper.find('.pagination-bar').exists()).toBe(true)
  })

  it('结果总数不超过 5 条时不渲染分页控件', async () => {
    usePagedMock(
      [Array.from({ length: 5 }, (_, index) => makeVenue(index + 1))],
      5,
    )
    const wrapper = await mountPage()

    expect(wrapper.findAll('.venue-card')).toHaveLength(5)
    expect(wrapper.find('.pagination-bar').exists()).toBe(false)
    expect(wrapper.find('.el-pagination').exists()).toBe(false)
    expect(norm(wrapper.text())).not.toContain('每页条数')
  })

  it('关键词、类型、范围、定位、恢复默认和重新搜索后均回到第 1 页', async () => {
    usePagedMock(
      [
        Array.from({ length: 5 }, (_, index) => makeVenue(index + 1)),
        Array.from({ length: 3 }, (_, index) => makeVenue(index + 6)),
      ],
      8,
    )
    const wrapper = await mountPage()

    async function expectBackToFirstPage(action: () => Promise<void>) {
      const searchId = mocks.searchVenues.mock.calls.at(-1)![0].searchId
      expect(searchId).toBeTruthy()
      await clickPage(wrapper, 2)
      expect(mocks.searchVenues.mock.calls.at(-1)![0].searchId).toBe(searchId)
      expect(wrapper.findAll('.venue-card')).toHaveLength(3)
      await action()
      await flushUi()
      const lastCall = mocks.searchVenues.mock.calls.at(-1)![0]
      expect(lastCall.searchId).not.toBe(searchId)
      expect(lastCall).toEqual(expect.objectContaining({ page: 1, limit: 5 }))
      expect(wrapper.findAll('.venue-card')).toHaveLength(5)
    }

    // 关键词
    const keyword = wrapper.find('input[placeholder="场馆名称或关键词，如：篮球、游泳、健身步道"]')
    await expectBackToFirstPage(async () => {
      await keyword.setValue('篮球')
      await keyword.trigger('keyup.enter')
    })

    // 场所类型
    const selects = wrapper.findAllComponents({ name: 'ElSelect' })
    await expectBackToFirstPage(async () => {
      selects[0].vm.$emit('update:modelValue', '080104')
      selects[0].vm.$emit('change', '080104')
    })

    // 搜索范围
    await expectBackToFirstPage(async () => {
      selects[1].vm.$emit('update:modelValue', 5000)
      selects[1].vm.$emit('change', 5000)
    })

    // 使用我的位置
    await expectBackToFirstPage(async () => {
      await buttonByText(wrapper, '使用我的位置').trigger('click')
    })

    // 恢复默认中心
    await wrapper.find('button.advanced-toggle').trigger('click')
    await flushUi()
    await expectBackToFirstPage(async () => {
      await buttonByText(wrapper, '恢复默认中心').trigger('click')
    })

    // 重新搜索按钮
    await expectBackToFirstPage(async () => {
      await buttonByText(wrapper, '搜索附近场所').trigger('click')
    })
  })

  it('搜索挂起时保留五条旧结果，刷新和翻页不主动滚动', async () => {
    const proto = HTMLElement.prototype
    const previous = Object.getOwnPropertyDescriptor(proto, 'scrollIntoView')
    const scroll = vi.fn()
    Object.defineProperty(proto, 'scrollIntoView', { configurable: true, value: scroll })
    const windowScroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    try {
      const items = (start: number) => Array.from({ length: 5 }, (_, i) => makeVenue(start + i))
      let finish!: () => void
      mocks.searchVenues
        .mockImplementationOnce(async params => pagedResult(params, items(1), 10))
        .mockImplementationOnce(params => new Promise(resolve => {
          finish = () => resolve(pagedResult(params, items(11), 10))
        }))
        .mockImplementationOnce(async params => pagedResult(params, items(16), 10))
      const wrapper = await mountPage()
      await buttonByText(wrapper, '搜索附近场所').trigger('click')
      expect(wrapper.findAll('.venue-card')).toHaveLength(5)
      expect(wrapper.get('.venue-card').text()).toContain('测试场所 1')
      expect(wrapper.find('.state-panel--loading').exists()).toBe(false)
      finish()
      await flushUi()
      expect(wrapper.get('.venue-card').text()).toContain('测试场所 11')
      await pageTwoItem(wrapper).trigger('click')
      await flushUi()
      expect(wrapper.get('.venue-card').text()).toContain('测试场所 16')
      expect(scroll).not.toHaveBeenCalled()
      expect(windowScroll).not.toHaveBeenCalled()
    } finally {
      windowScroll.mockRestore()
      if (previous) Object.defineProperty(proto, 'scrollIntoView', previous)
      else Reflect.deleteProperty(proto, 'scrollIntoView')
    }
  })

  it('翻页加载期间保留当前页列表，失败时保留当前页并可重试目标页', async () => {
    const firstPage = Array.from({ length: 5 }, (_, index) => makeVenue(index + 1))
    const secondPage = Array.from({ length: 3 }, (_, index) => makeVenue(index + 6))
    let rejectSecond: ((reason?: unknown) => void) | undefined
    mocks.searchVenues
      .mockImplementationOnce(async (params: Record<string, unknown>) => pagedResult(params, firstPage, 8))
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectSecond = reject
          }),
      )
      .mockImplementationOnce(async (params: Record<string, unknown>) => pagedResult(params, secondPage, 8))

    const wrapper = await mountPage()
    await pageTwoItem(wrapper).trigger('click')
    await nextTick()

    // 翻页请求未完成：当前页 5 条仍在、无全屏 loading、显示局部加载提示
    expect(wrapper.findAll('.venue-card')).toHaveLength(5)
    expect(wrapper.find('.state-panel--loading').exists()).toBe(false)
    expect(norm(wrapper.find('.page-feedback').text())).toContain('正在加载第 2 页…')
    expect(wrapper.findComponent({ name: 'ElPagination' }).props('currentPage')).toBe(1)

    rejectSecond?.(new Error('network down'))
    await flushUi()

    expect(wrapper.findAll('.venue-card')).toHaveLength(5)
    expect(wrapper.findComponent({ name: 'ElPagination' }).props('currentPage')).toBe(1)
    expect(norm(wrapper.find('.page-feedback').text())).toContain('加载失败')
    expect(wrapper.find('.state-panel--error').exists()).toBe(false)

    await buttonByText(wrapper, '重试').trigger('click')
    await flushUi()

    expect(mocks.searchVenues).toHaveBeenCalledTimes(3)
    expect(mocks.searchVenues.mock.calls[2][0]).toEqual(
      expect.objectContaining({ page: 2, limit: 5 }),
    )
    expect(wrapper.findAll('.venue-card')).toHaveLength(3)
    expect(wrapper.findAll('.venue-card').map((card) => card.find('h3').text())).toEqual([
      '测试场所 6',
      '测试场所 7',
      '测试场所 8',
    ])
    expect(wrapper.find('.page-feedback').exists()).toBe(false)
  })

  it('快速连续翻页时只采用最新目标页的响应，旧响应不覆盖新页', async () => {
    const firstPage = Array.from({ length: 5 }, (_, index) => makeVenue(index + 1))
    const secondPage = Array.from({ length: 5 }, (_, index) => makeVenue(index + 6))
    const thirdPage = Array.from({ length: 5 }, (_, index) => makeVenue(index + 11))
    let resolveSecond: ((value: unknown) => void) | undefined
    let resolveThird: ((value: unknown) => void) | undefined

    mocks.searchVenues
      .mockImplementationOnce(async (params: Record<string, unknown>) => pagedResult(params, firstPage, 15))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveThird = resolve
          }),
      )

    const wrapper = await mountPage()
    const pagination = wrapper.findComponent({ name: 'ElPagination' })
    pagination.vm.$emit('current-change', 2)
    await nextTick()
    pagination.vm.$emit('current-change', 3)
    await nextTick()

    expect(mocks.searchVenues).toHaveBeenCalledTimes(3)
    expect(mocks.searchVenues.mock.calls[1][0]).toEqual(expect.objectContaining({ page: 2, limit: 5 }))
    expect(mocks.searchVenues.mock.calls[2][0]).toEqual(expect.objectContaining({ page: 3, limit: 5 }))

    resolveThird?.(pagedResult(mocks.searchVenues.mock.calls[2][0] as Record<string, unknown>, thirdPage, 15))
    await flushUi()
    expect(wrapper.findAll('.venue-card').map((card) => card.find('h3').text())).toEqual([
      '测试场所 11',
      '测试场所 12',
      '测试场所 13',
      '测试场所 14',
      '测试场所 15',
    ])

    // 迟到的第 2 页响应不得覆盖已显示的第 3 页
    resolveSecond?.(pagedResult(mocks.searchVenues.mock.calls[1][0] as Record<string, unknown>, secondPage, 15))
    await flushUi()
    expect(wrapper.findAll('.venue-card').map((card) => card.find('h3').text())).toEqual([
      '测试场所 11',
      '测试场所 12',
      '测试场所 13',
      '测试场所 14',
      '测试场所 15',
    ])
    expect(wrapper.findComponent({ name: 'ElPagination' }).props('currentPage')).toBe(3)
  })

  it('CONSENT_REQUIRED 时展示授权拦截并可跳转授权设置', async () => {
    mocks.searchVenues.mockRejectedValueOnce(
      new ApiError(403, 'CONSENT_REQUIRED', '需要先授权附近运动场所定位'),
    )
    const wrapper = await mountPage()

    expect(norm(wrapper.text())).toContain('需要先开启「附近运动场所定位」授权')
    expect(norm(wrapper.text())).not.toContain('WGS-84')
    expect(norm(wrapper.text())).not.toContain('GCJ-02')

    await buttonByText(wrapper, '前往授权设置').trigger('click')
    expect(mocks.push).toHaveBeenCalledWith('/student/growth/consents')
  })

  it('卡片采用左图右文信息结构，保留地图应用入口与图片三态', async () => {
    const validVenue = makeVenue(1, {
      photoStatus: 'VALID',
      photoUrl: 'https://example.com/venue.jpg',
    })
    mocks.searchVenues.mockImplementation(async (params: Record<string, unknown>) =>
      pagedResult(params, [validVenue], 1),
    )
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)
    const wrapper = await mountPage()
    const card = wrapper.find('.venue-card')

    expect(card.find('.venue-card__media').exists()).toBe(true)
    expect(card.find('.venue-card__body').exists()).toBe(true)
    expect(card.find('.venue-card__top h3').text()).toBe('测试场所 1')
    expect(card.text()).not.toContain('POI')
    expect(card.text()).not.toContain('在高德地图查看')
    expect(card.text()).toContain('实景图有效')
    expect(card.text()).toContain('图片来源：高德地图')
    expect(card.find('.address .el-icon').exists()).toBe(true)
    expect(card.text()).toContain('测试路 1 号')
    expect(card.text()).toContain('在地图应用中查看')
    expect(wrapper.find('.el-pagination').exists()).toBe(false)

    await buttonByText(wrapper, '在地图应用中查看').trigger('click')
    expect(openSpy).toHaveBeenCalledTimes(1)
    expect(String(openSpy.mock.calls[0][0])).toContain('https://uri.amap.com/marker?position=')
    expect(String(openSpy.mock.calls[0][0])).toContain(encodeURIComponent('测试场所 1'))
  })

  it('S-03 URL 仅同步关键词/类型/范围/页码，移除坐标与 limit 等内部参数，筛选变更重置页码', async () => {
    mocks.currentRoute = ref({
      query: {
        keywords: '篮球',
        types: '080104',
        radius: '5000',
        page: '2',
        source: 'notice',
        coordinateSystem: 'GCJ02',
        longitude: '119.4005',
        latitude: '26.0805',
        limit: '50',
        searchId: 'secret-id',
      },
    })
    usePagedMock([[venue], [makeVenue(6)], [makeVenue(10)]], 12)
    const wrapper = await mountPage()

    expect(mocks.searchVenues).toHaveBeenCalledTimes(1)
    expect(mocks.searchVenues).toHaveBeenCalledWith(
      expect.objectContaining({
        keywords: '篮球',
        types: '080104',
        radius: 5000,
        page: 2,
        limit: 5,
        coordinateSystem: 'GCJ02',
      }),
    )
    const written = (mocks.replace.mock.calls[0][0] as { query: Record<string, string> }).query
    expect(written).toEqual({
      source: 'notice',
      keywords: '篮球',
      types: '080104',
      radius: '5000',
      page: '2',
    })
    expect(JSON.stringify(written)).not.toMatch(/coordinateSystem|longitude|latitude|limit|searchId/)

    const keywordInput = wrapper.find('input[placeholder*="场馆名称"]')
    await keywordInput.setValue('游泳')
    await buttonByText(wrapper, '搜索附近场所').trigger('click')
    await flushUi()
    expect(mocks.searchVenues).toHaveBeenLastCalledWith(expect.objectContaining({ keywords: '游泳', page: 1 }))
    const writtenAgain = (mocks.replace.mock.calls.at(-1)![0] as { query: Record<string, string> }).query
    expect(writtenAgain.keywords).toBe('游泳')
    expect(writtenAgain.page).toBeUndefined()
    expect(writtenAgain.coordinateSystem).toBeUndefined()
    expect(writtenAgain.limit).toBeUndefined()
  })

  it('S-03 非法 page 回退第 1 页并清理非法参数', async () => {
    mocks.currentRoute = ref({ query: { page: 'abc', limit: '50' } })
    const wrapper = await mountPage()
    expect(mocks.searchVenues).toHaveBeenCalledWith(expect.objectContaining({ page: 1, limit: 5 }))
    const written = (mocks.replace.mock.calls[0][0] as { query: Record<string, string> }).query
    expect(written).toEqual({})
    expect(mocks.searchVenues).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})
