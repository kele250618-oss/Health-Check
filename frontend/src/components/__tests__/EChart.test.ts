import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import type { EChartsOption } from 'echarts'
import EChart from '@/components/EChart.vue'
import { useTheme } from '@/composables/useTheme'
import type { ChartDataTable } from '@/utils/chart'

const mocks = vi.hoisted(() => ({
  init: vi.fn(),
  setOption: vi.fn(),
  resize: vi.fn(),
  dispose: vi.fn(),
  getDataURL: vi.fn(),
}))

vi.mock('echarts/core', () => ({
  init: mocks.init,
  use: vi.fn(),
}))

const baseOption: EChartsOption = {
  xAxis: { type: 'category', data: ['50 米跑'] },
  yAxis: { type: 'value' },
  series: [{ type: 'bar', data: [80] }],
}

function mountChart(props: Record<string, unknown> = {}) {
  return mount(EChart, {
    props: { option: baseOption, ...props } as never,
    global: { plugins: [ElementPlus] },
  })
}

describe('EChart 无障碍短/长描述与数据表回退', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getDataURL.mockReturnValue('data:image/png;base64,AAAA')
    mocks.init.mockReturnValue({
      setOption: mocks.setOption,
      resize: mocks.resize,
      dispose: mocks.dispose,
      getDataURL: mocks.getDataURL,
    })
  })

  it('保持既有调用兼容：仅传 option/aria-label/height 时保留 role=img 与短描述', () => {
    const wrapper = mountChart({ ariaLabel: '各评分项目得分条形图', height: '212px' })
    const canvas = wrapper.find('[role="img"]')
    expect(canvas.exists()).toBe(true)
    expect(canvas.attributes('aria-label')).toBe('各评分项目得分条形图')
    expect(canvas.attributes('style')).toContain('212px')
    expect(canvas.attributes('aria-describedby')).toBeUndefined()
    expect(wrapper.find('.echart__description').exists()).toBe(false)
    expect(wrapper.find('.echart__toggle').exists()).toBe(false)
    expect(wrapper.find('table').exists()).toBe(false)
    expect(mocks.init).toHaveBeenCalledTimes(1)
    expect(mocks.setOption).toHaveBeenCalledWith(expect.objectContaining({
      ...baseOption,
      aria: { enabled: true, label: { description: '各评分项目得分条形图' }, decal: { show: true } },
    }), true)
    wrapper.unmount()
  })

  it('响应减少动画偏好变化，卸载后停止监听', () => {
    const media = Object.assign(new EventTarget(), { matches: true })
    vi.stubGlobal('matchMedia', () => media)
    try {
      const wrapper = mountChart({ ariaLabel: '趋势图' })
      expect(mocks.setOption.mock.calls.at(-1)?.[0].animation).toBe(false)
      media.matches = false
      media.dispatchEvent(new Event('change'))
      expect(mocks.setOption.mock.calls.at(-1)?.[0].animation).toBeUndefined()
      wrapper.unmount()
      mocks.setOption.mockClear()
      media.dispatchEvent(new Event('change'))
      expect(mocks.setOption).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('长描述以 aria-describedby 关联图表容器，并作为可见文本呈现', () => {
    const description = '等级构成（有效样本 n=6）：优秀 2 人（33.3%）、良好 3 人（50.0%）。'
    const wrapper = mountChart({ ariaLabel: '等级构成条形图', ariaDescription: description })
    const canvas = wrapper.find('[role="img"]')
    const descId = canvas.attributes('aria-describedby')
    expect(descId).toBeTruthy()
    const desc = wrapper.find(`[id="${descId}"]`)
    expect(desc.exists()).toBe(true)
    expect(desc.classes()).toContain('echart__description')
    expect(desc.text()).toBe(description)
    wrapper.unmount()
  })

  it('可折叠模式把长描述收为“查看详情”按钮，点击后浮层展示，不在容器内展开', async () => {
    const description = '单项得分（共 9 项）：50 米跑得分 70.0 分；缺测项不绘制、不补 0。'
    const wrapper = mountChart({
      ariaLabel: '各评分项目得分条形图',
      ariaDescription: description,
      descriptionCollapsible: true,
    })
    const canvas = wrapper.find('[role="img"]')
    const descId = canvas.attributes('aria-describedby')
    expect(descId).toBeTruthy()
    const srDesc = wrapper.find(`[id="${descId}"]`)
    expect(srDesc.exists()).toBe(true)
    expect(srDesc.classes()).toContain('echart__sr-only')
    expect(wrapper.find('.echart__description').exists()).toBe(false)
    const toggle = wrapper.findAll('button').find((button) => button.text().includes('查看详情'))
    expect(toggle).toBeTruthy()
    expect(wrapper.find('figure').classes()).toContain('echart--collapsible')
    expect(toggle!.find('.echart__desc-arrow').exists()).toBe(true)
    const popoverWrap = document.body.querySelector('.echart-desc-popover') as HTMLElement | null
    const hiddenBeforeClick = !popoverWrap || getComputedStyle(popoverWrap).display === 'none' || popoverWrap.style.display === 'none'
    expect(hiddenBeforeClick).toBe(true)

    await toggle!.trigger('click')
    await flushPromises()
    await nextTick()
    const popover = document.body.querySelector('.echart__description-popover')
    expect(popover).not.toBeNull()
    expect(popover?.textContent).toContain(description)
    wrapper.unmount()
    document.body.innerHTML = ''
  })

  it('数据表按钮打开右侧抽屉，抽屉内展示 caption、表头、数据与空值占位，关闭后收起', async () => {
    const dataTable: ChartDataTable = {
      caption: '单项得分数据表（n=2）',
      columns: [
        { key: 'name', label: '项目' },
        { key: 'points', label: '得分', align: 'right' },
      ],
      rows: [
        { name: '50 米跑', points: '80.0' },
        { name: '肺活量', points: null },
      ],
    }
    const wrapper = mountChart({ ariaLabel: '各评分项目得分条形图', dataTable })

    const toggle = wrapper.find('.echart__toggle')
    expect(toggle.exists()).toBe(true)
    expect(toggle.attributes('type')).toBe('button')
    expect(toggle.attributes('aria-haspopup')).toBe('dialog')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(toggle.text()).toContain('查看数据表')
    expect(toggle.text()).toContain('各评分项目得分条形图')

    const regionId = toggle.attributes('aria-controls')
    expect(regionId).toBeTruthy()
    // 抽屉未打开时不渲染数据表，也不会把表格撑在图表卡片内
    expect(wrapper.find('.echart__table-wrap').exists()).toBe(false)

    await toggle.trigger('click')
    await flushPromises()
    expect(toggle.attributes('aria-expanded')).toBe('true')
    const drawer = wrapper.find('.el-drawer')
    expect(drawer.exists()).toBe(true)
    expect(drawer.text()).toContain('各评分项目得分条形图')
    expect(drawer.text()).toContain('单项得分数据表（n=2）')
    const region = drawer.find(`[id="${regionId}"]`)
    expect(region.exists()).toBe(true)
    expect(region.attributes('role')).toBe('region')
    expect(region.attributes('aria-label')).toBe('各评分项目得分条形图数据表')
    expect(region.attributes('tabindex')).toBe('0')
    expect(region.findAll('thead th').map((th) => th.text())).toEqual(['项目', '得分'])
    expect(region.findAll('thead th')[1].classes()).toContain('is-right')
    expect(region.findAll('tbody tr').map((tr) => tr.findAll('td').map((td) => td.text()))).toEqual([
      ['50 米跑', '80.0'],
      ['肺活量', '—'],
    ])

    // 抽屉关闭由组件 v-model 驱动（关闭按钮的真实过渡在 jsdom 中不会触发 afterLeave）
    await wrapper.findComponent({ name: 'ElDrawer' }).vm.$emit('update:modelValue', false)
    await nextTick()
    expect(toggle.attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('数据表为空时抽屉显示“暂无数据”，并在卸载时释放 ECharts 实例', async () => {
    const wrapper = mountChart({
      dataTable: { columns: [{ key: 'name', label: '项目' }], rows: [] },
    })
    await wrapper.find('.echart__toggle').trigger('click')
    await flushPromises()
    expect(wrapper.find('.el-drawer tbody').text()).toContain('暂无数据')
    wrapper.unmount()
    expect(mocks.dispose).toHaveBeenCalledTimes(1)
  })

  it('传入 exportName 时提供逐图 PNG 导出：调用 getDataURL、保留范围/规则/时间文件名并清洗非法字符', async () => {
    const downloads: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download)
    })
    const filename = '全校等级构成_GB_2014-v1_2026-2027_学年第一学期_全部班级_按班级_20261226-0100.png'
    const wrapper = mountChart({ ariaLabel: '等级构成条形图', exportName: filename })
    const exportButton = wrapper.findAll('button').find((button) => button.text().includes('导出 PNG'))
    expect(exportButton).toBeTruthy()
    // 可访问名称包含图表标签（sr-only 文本），避免多个图的“导出 PNG”重名
    expect(exportButton!.text()).toContain('等级构成条形图')
    await exportButton!.trigger('click')
    expect(mocks.getDataURL).toHaveBeenCalledTimes(1)
    expect(mocks.getDataURL).toHaveBeenCalledWith(expect.objectContaining({ type: 'png', pixelRatio: 2 }))
    expect(downloads).toEqual([filename])
    wrapper.unmount()

    // 未带后缀/含非法字符时自动补 .png 并清洗
    const wrapper2 = mountChart({ ariaLabel: '规则版本覆盖', exportName: '覆盖/测试:图' })
    await wrapper2.findAll('button').find((button) => button.text().includes('导出 PNG'))!.trigger('click')
    expect(downloads[downloads.length - 1]).toBe('覆盖_测试_图.png')
    wrapper2.unmount()
  })

  it('仅导出用能力通过 defineExpose 暴露 getDataURL/exportPng，旧调用不出现导出按钮', async () => {
    const wrapper = mountChart({ ariaLabel: '总分数段分布条形图' })
    expect(wrapper.findAll('button').some((button) => button.text().includes('导出 PNG'))).toBe(false)
    expect(mocks.getDataURL).not.toHaveBeenCalled()

    const vm = wrapper.vm as unknown as { getDataURL: () => string | null; exportPng: () => void }
    expect(typeof vm.getDataURL).toBe('function')
    expect(typeof vm.exportPng).toBe('function')
    expect(vm.getDataURL()).toBe('data:image/png;base64,AAAA')
    expect(mocks.getDataURL).toHaveBeenCalledWith(expect.objectContaining({ type: 'png', pixelRatio: 2 }))
    wrapper.unmount()
  })

  it('主题切换时重建 ECharts 实例并重新应用当前 option', async () => {
    const { setMode } = useTheme()
    setMode('light')
    const wrapper = mountChart()
    await flushPromises()
    expect(mocks.init).toHaveBeenCalledTimes(1)

    setMode('dark')
    await flushPromises()
    expect(mocks.dispose).toHaveBeenCalledTimes(1)
    expect(mocks.init).toHaveBeenCalledTimes(2)

    wrapper.unmount()
    setMode('light')
  })

  it('打印专用数据表包含完整 caption、表头与数据行，且不依赖抽屉是否打开', () => {
    const wrapper = mountChart({
      ariaLabel: '等级构成条形图',
      dataTable: {
        caption: '等级构成数据表（n=1）',
        columns: [{ key: 'name', label: '等级' }, { key: 'count', label: '人数', align: 'right' }],
        rows: [{ name: '优秀', count: 2 }],
      },
    })
    const printTable = wrapper.find('.echart__print-only')
    expect(printTable.exists()).toBe(true)
    expect(printTable.find('.echart__print-caption').text()).toBe('等级构成数据表（n=1）')
    expect(printTable.findAll('thead th').map((th) => th.text())).toEqual(['等级', '人数'])
    expect(printTable.findAll('tbody tr').map((tr) => tr.findAll('td').map((td) => td.text()))).toEqual([
      ['优秀', '2'],
    ])
    // 屏幕上的数据表在抽屉里，抽屉未打开时不渲染
    expect(wrapper.find('.echart__table-wrap').exists()).toBe(false)
    wrapper.unmount()
  })
})
