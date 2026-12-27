import MockAdapter from 'axios-mock-adapter'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { http } from '@/api/http'
import { getAdminAnalytics, getBatchAnalytics } from '@/api/analytics'
import { getAdminTeacherWorkload } from '@/api/admin'
import { getMyTest } from '@/api/student'
import type { AnalyticsResponse } from '@/api/types'

describe('FR-06 前端 API 对接实际后端契约', () => {
  let mock: MockAdapter

  beforeEach(() => {
    mock = new MockAdapter(http)
  })

  afterEach(() => {
    mock.restore()
  })

  it('教师分析请求实际路径 /analytics/teacher/batches/{batchId} 并返回 AnalyticsResponse', async () => {
    const payload = {
      scope: { role: 'TEACHER', classId: 1, className: '25计科专本7班', batchId: 7, batchName: '2026 秋季体测', term: '2026-2027-1' },
      ruleSet: {
        id: 2,
        code: 'GB_2014',
        name: '国家学生体质健康标准（2014年修订）',
        version: 1,
        demo: false,
        levelInfo: { levelsEnabled: true, maxTotal: 120, gradeBands: [{ name: '优秀', minTotal: 90 }] },
      },
      generatedAt: '2026-12-26T00:40:00',
      sample: { totalStudents: 6, exempt: 0, pendingExemption: 0, expected: 6, tested: 6, validPublished: 6, pendingMakeup: 0 },
      metrics: {
        completionRate: { value: 1, numerator: 6, denominator: 6 },
        passRate: { value: 0.8333, numerator: 5, denominator: 6 },
        goodRate: null,
        excellentRate: null,
        failRate: null,
        averageTotal: 82.5,
        note: null,
      },
      distributions: { grades: [{ name: '优秀', count: 2, ratio: 0.3333 }], scoreBands: [] },
      items: [
        {
          itemCode: 'run50',
          itemName: '50 米跑',
          unit: 's',
          applicable: 6,
          n: 5,
          missing: 1,
          averagePoints: 82.5,
          passRate: { value: 0.8, numerator: 4, denominator: 5 },
        },
      ],
      suppressed: false,
      suppressionReason: null,
      dataQuality: { students: 6, missingSex: 0, missingGrade: 0 },
      notes: [],
    } as AnalyticsResponse
    mock.onGet('/analytics/teacher/batches/7').reply(200, payload)

    const result = await getBatchAnalytics(7)
    expect(mock.history.get).toHaveLength(1)
    expect(mock.history.get[0].url).toBe('/analytics/teacher/batches/7')
    expect(result.scope.batchId).toBe(7)
    expect(result.ruleSet?.levelInfo.levelsEnabled).toBe(true)
    expect(result.sample.validPublished).toBe(6)
    expect(result.items[0].n).toBe(5)
    expect(result.items[0].missing).toBe(1)
  })

  it('管理员全局分析请求 /analytics/admin/overview，空筛选不发送空参数', async () => {
    mock.onGet('/analytics/admin/overview').reply(200, { selectedRuleSetId: 2, dimension: 'GRADE' })

    const result = await getAdminAnalytics({ ruleSetId: 2, term: '2026-2027 学年第一学期', classId: 1, dimension: 'GRADE' })
    expect(mock.history.get).toHaveLength(1)
    expect(mock.history.get[0].url).toBe('/analytics/admin/overview')
    expect(mock.history.get[0].params).toMatchObject({
      ruleSetId: 2,
      term: '2026-2027 学年第一学期',
      classId: 1,
      dimension: 'GRADE',
    })
    expect(result.selectedRuleSetId).toBe(2)

    mock.resetHistory()
    await getAdminAnalytics({ ruleSetId: null, term: '', classId: null })
    expect(mock.history.get[0].params).toEqual({})
  })

  it('FR-08 管理员教师工作量请求 /analytics/admin/teacher-workload，term 为空不发送参数', async () => {
    mock.onGet('/analytics/admin/teacher-workload').reply(200, {
      selectedTerm: null,
      availableTerms: ['2026-2027 学年第一学期'],
      summary: {},
      teachers: [],
      notes: [],
    })

    await getAdminTeacherWorkload('2026-2027 学年第一学期')
    expect(mock.history.get).toHaveLength(1)
    expect(mock.history.get[0].url).toBe('/analytics/admin/teacher-workload')
    expect(mock.history.get[0].params).toEqual({ term: '2026-2027 学年第一学期' })

    mock.resetHistory()
    await getAdminTeacherWorkload()
    expect(mock.history.get[0].params).toBeUndefined()
    mock.resetHistory()
    await getAdminTeacherWorkload('')
    expect(mock.history.get[0].params).toBeUndefined()
  })

  it('学生成绩详情直接保留 levelInfo 等级契约（含 DEMO 未配置等级）', async () => {
    mock.onGet('/me/tests/101').reply(200, {
      id: 101,
      levelInfo: { levelsEnabled: false, maxTotal: 100, gradeBands: [] },
    })

    const detail = await getMyTest(101)
    expect(detail.levelInfo).toEqual({ levelsEnabled: false, maxTotal: 100, gradeBands: [] })
  })
})
