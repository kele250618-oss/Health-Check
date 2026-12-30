import { mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { describe, expect, it } from 'vitest'
import GradeScaleBand from '@/components/GradeScaleBand.vue'
import type { RuleLevelInfo } from '@/api/types'

const gbLevelInfo: RuleLevelInfo = {
  levelsEnabled: true,
  maxTotal: 120,
  gradeBands: [
    { name: '优秀', minTotal: 90 },
    { name: '良好', minTotal: 80 },
    { name: '及格', minTotal: 60 },
    { name: '不及格', minTotal: 0 },
  ],
}

const demoLevelInfo: RuleLevelInfo = { levelsEnabled: false, maxTotal: 100, gradeBands: [] }

const demoBandsLevelInfo: RuleLevelInfo = {
  levelsEnabled: true,
  maxTotal: 100,
  gradeBands: [
    { name: '优秀', minTotal: 90 },
    { name: '良好', minTotal: 80 },
    { name: '及格', minTotal: 60 },
    { name: '不及格', minTotal: 0 },
  ],
  policyNotes: ['演示等级仅用于界面流程演示，不作为正式体测评定依据，不进入优秀率等统计。'],
}

function mountBand(props: Record<string, unknown>) {
  return mount(GradeScaleBand, {
    props: props as never,
    global: { plugins: [ElementPlus] },
  })
}

function flat(wrapper: ReturnType<typeof mountBand>): string {
  return wrapper.text().replace(/\s+/g, ' ')
}

describe('GradeScaleBand 学生总分等级带', () => {
  it('DEMO 无等级配置：显示“该规则版本未配置等级”，不渲染等级带与图例', () => {
    const wrapper = mountBand({ levelInfo: demoLevelInfo, total: 86, isDemo: true, ruleLabel: 'DEMO_2024 v1' })
    expect(flat(wrapper)).toContain('该规则版本未配置等级')
    expect(flat(wrapper)).toContain('DEMO 模拟规则')
    expect(wrapper.find('.grade-band__unconfigured').exists()).toBe(true)
    expect(wrapper.find('.grade-band__track').exists()).toBe(false)
    expect(wrapper.findAll('.grade-band__legend-item')).toHaveLength(0)
    expect(flat(wrapper)).not.toContain('等级 良好')
  })

  it('DEMO 配置演示等级带：当前等级标注“（演示）”，并展示演示说明而不冒充正式等级', () => {
    const wrapper = mountBand({
      levelInfo: demoBandsLevelInfo,
      total: 86,
      isDemo: true,
      ruleLabel: 'DEMO_2024 v1',
    })
    const text = flat(wrapper)
    expect(text).toContain('满分 100 分')
    expect(text).toContain('当前总分 86.0 分，等级 良好（演示），距「优秀」还差 4.0 分')
    expect(text).toContain('演示等级仅用于界面流程演示，不作为正式体测评定依据，不进入优秀率等统计。')
    expect(wrapper.find('.grade-band__policy').exists()).toBe(true)
    expect(wrapper.findAll('.grade-band__tick').map((tick) => tick.text())).toEqual(['0', '60', '80', '90', '100'])
    expect(wrapper.findAll('.grade-band__legend-item')).toHaveLength(4)
    expect(flat(wrapper)).not.toContain('该规则版本未配置等级')
  })

  it('正式规则展示 policyNotes 等级说明（评优/补测/毕业要求）', () => {
    const withPolicy: RuleLevelInfo = {
      ...gbLevelInfo,
      policyNotes: ['良好及以上方可参加评优与评奖。', '不及格在本学年度准予补测一次。'],
    }
    const wrapper = mountBand({ levelInfo: withPolicy, total: 86 })
    const items = wrapper.findAll('.grade-band__policy li').map((li) => li.text())
    expect(items).toEqual(['良好及以上方可参加评优与评奖。', '不及格在本学年度准予补测一次。'])
    expect(flat(wrapper)).not.toContain('（演示）')
  })

  it('非 DEMO 但规则未配置等级时同样不显示等级带', () => {
    const wrapper = mountBand({ levelInfo: { levelsEnabled: false, maxTotal: 100, gradeBands: [] }, total: 80 })
    expect(flat(wrapper)).toContain('该规则版本未配置等级')
    expect(flat(wrapper)).not.toContain('DEMO 模拟规则')
    expect(wrapper.find('.grade-band__track').exists()).toBe(false)
  })

  it('有等级配置：按规则阈值展示等级带、当前等级与距下一等级差距', () => {
    const wrapper = mountBand({ levelInfo: gbLevelInfo, total: 86, ruleLabel: 'GB_2014 v1' })
    const text = flat(wrapper)
    expect(text).toContain('规则 GB_2014 v1')
    expect(text).toContain('满分 120 分')
    expect(text).toContain('当前总分 86.0 分，等级 良好，距「优秀」还差 4.0 分')

    // 刻度与等级区间全部来自规则版本（0/60/80/90/120），不是写死的 100 分制
    expect(wrapper.findAll('.grade-band__tick').map((tick) => tick.text())).toEqual(['0', '60', '80', '90', '120'])
    const legend = wrapper.findAll('.grade-band__legend-item')
    expect(legend).toHaveLength(4)
    expect(legend[0].text()).toContain('不及格')
    expect(legend[0].text()).toContain('≥ 0 分')
    expect(legend[1].text()).toContain('≥ 60 分')
    expect(legend[2].text()).toContain('良好')
    expect(legend[2].text()).toContain('≥ 80 分')
    expect(legend[3].text()).toContain('≥ 90 分')
    expect(legend[2].classes()).toContain('is-current')
    expect(legend[2].text()).toContain('当前')

    // 当前分数标记位于 86 / 120 ≈ 71.7% 处
    const marker = wrapper.find('.grade-band__marker')
    expect(marker.exists()).toBe(true)
    expect(marker.attributes('style')).toContain('71.6')
    expect(marker.text()).toContain('86.0 分')

    // 色带本身对读屏隐藏；等级名称、当前值与阈值以可见文字和图例呈现，不只靠颜色
    expect(wrapper.find('.grade-band__track').attributes('aria-hidden')).toBe('true')
    expect(wrapper.find('.grade-band__legend').attributes('aria-label')).toBe('等级区间与阈值')
    expect(wrapper.findAll('.grade-band__seg-label').map((item) => item.text())).toEqual(['不及格', '及格', '优秀'])
  })

  it('达到最高等级时显示“已达最高等级”，不再计算差距', () => {
    const wrapper = mountBand({ levelInfo: gbLevelInfo, total: 95 })
    const text = flat(wrapper)
    expect(text).toContain('当前总分 95.0 分，等级 优秀，已达最高等级。')
    expect(text).not.toContain('还差')
    expect(wrapper.find('.grade-band__legend-item.is-current').text()).toContain('优秀')
  })

  it('边界值 90 分归入优秀（达到下限即进入该等级）', () => {
    const wrapper = mountBand({ levelInfo: gbLevelInfo, total: 90 })
    expect(flat(wrapper)).toContain('当前总分 90.0 分，等级 优秀')
  })

  it('总分为空时保留等级带与图例，但提示暂无法定位且不渲染当前标记', () => {
    const wrapper = mountBand({ levelInfo: gbLevelInfo, total: null })
    expect(flat(wrapper)).toContain('当前尚无总分，暂无法定位等级')
    expect(wrapper.find('.grade-band__track').exists()).toBe(true)
    expect(wrapper.find('.grade-band__marker').exists()).toBe(false)
    expect(wrapper.findAll('.grade-band__legend-item')).toHaveLength(4)
  })

  it('更换规则阈值（优秀 95 / 合格 65 / 满分 150）后文案与图例同步变化', () => {
    const custom: RuleLevelInfo = {
      levelsEnabled: true,
      maxTotal: 150,
      gradeBands: [
        { name: '优秀', minTotal: 95 },
        { name: '良好', minTotal: 85 },
        { name: '合格', minTotal: 65 },
        { name: '待提高', minTotal: 0 },
      ],
    }
    const wrapper = mountBand({ levelInfo: custom, total: 86, ruleLabel: 'CUSTOM v2' })
    const text = flat(wrapper)
    expect(text).toContain('满分 150 分')
    expect(text).toContain('当前总分 86.0 分，等级 良好，距「优秀」还差 9.0 分')
    expect(text).toContain('≥ 95 分')
    expect(text).toContain('≥ 65 分')
    expect(text).not.toContain('≥ 90 分')
    expect(text).not.toContain('≥ 60 分')
  })
})
