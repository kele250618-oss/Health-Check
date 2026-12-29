import { describe, expect, it } from 'vitest'
import type { Role } from '@/api/types'
import router from '@/router'
import { resolvePostLoginTarget } from '@/router/postLoginTarget'
import { homePathForRole } from '@/router/roleAccess'

function authFor(role: Role | null) {
  return { role, homePath: homePathForRole(role) }
}

describe('登录后目标解析 resolvePostLoginTarget', () => {
  it('学生带 /admin/** redirect 回退学生首页', () => {
    expect(resolvePostLoginTarget(router, authFor('STUDENT'), '/admin/users')).toBe('/student')
    expect(resolvePostLoginTarget(router, authFor('STUDENT'), '/admin/rules?draft=1#top')).toBe('/student')
  })

  it('教师带 /admin/** redirect 回退教师首页', () => {
    expect(resolvePostLoginTarget(router, authFor('TEACHER'), '/admin/users')).toBe('/teacher')
    expect(resolvePostLoginTarget(router, authFor('TEACHER'), '/admin/audit')).toBe('/teacher')
  })

  it('管理员带 /teacher/** redirect 回退管理员首页（即使路由允许管理员进入教学视角）', () => {
    expect(resolvePostLoginTarget(router, authFor('ADMIN'), '/teacher')).toBe('/admin')
    expect(
      resolvePostLoginTarget(router, authFor('ADMIN'), '/teacher/batches/1/analytics?tab=overview'),
    ).toBe('/admin')
  })

  it('学生带 /teacher/**、管理员带 /student/** 等跨主区域 redirect 均回退各自首页', () => {
    expect(resolvePostLoginTarget(router, authFor('STUDENT'), '/teacher')).toBe('/student')
    expect(resolvePostLoginTarget(router, authFor('ADMIN'), '/student/history')).toBe('/admin')
    expect(resolvePostLoginTarget(router, authFor('TEACHER'), '/student/history')).toBe('/teacher')
  })

  it('合法 redirect 原样保留：各角色主区域路径', () => {
    expect(resolvePostLoginTarget(router, authFor('STUDENT'), '/student')).toBe('/student')
    expect(resolvePostLoginTarget(router, authFor('STUDENT'), '/student/history')).toBe('/student/history')
    expect(resolvePostLoginTarget(router, authFor('TEACHER'), '/teacher')).toBe('/teacher')
    expect(resolvePostLoginTarget(router, authFor('ADMIN'), '/admin')).toBe('/admin')
    expect(resolvePostLoginTarget(router, authFor('ADMIN'), '/admin/analytics')).toBe('/admin/analytics')
  })

  it('外链、协议链接与非法相对路径一律回退首页', () => {
    const invalidRedirects = [
      'https://evil.com',
      'http://evil.com/student',
      '//evil.com',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      '/\\evil.com',
      'student/history',
      '',
    ]
    for (const redirect of invalidRedirects) {
      expect(resolvePostLoginTarget(router, authFor('STUDENT'), redirect)).toBe('/student')
    }
    expect(resolvePostLoginTarget(router, authFor('STUDENT'), undefined)).toBe('/student')
    expect(resolvePostLoginTarget(router, authFor('STUDENT'), null)).toBe('/student')
    expect(resolvePostLoginTarget(router, authFor('STUDENT'), ['/student/history'])).toBe('/student')
  })

  it('不存在路径与兜底 404 路由回退首页', () => {
    expect(resolvePostLoginTarget(router, authFor('STUDENT'), '/no-such-page')).toBe('/student')
    expect(resolvePostLoginTarget(router, authFor('STUDENT'), '/admin/not-a-route')).toBe('/student')
    expect(resolvePostLoginTarget(router, authFor('ADMIN'), '/admin/not-a-route')).toBe('/admin')
    expect(resolvePostLoginTarget(router, authFor('TEACHER'), '/teacher/999/not-a-route')).toBe('/teacher')
  })

  it('公共服务页面 /notifications 与 /account 对所有角色均保留', () => {
    for (const role of ['STUDENT', 'TEACHER', 'ADMIN', 'GENERAL_USER', 'ACADEMIC_AFFAIRS'] as const) {
      expect(resolvePostLoginTarget(router, authFor(role), '/notifications')).toBe('/notifications')
      expect(resolvePostLoginTarget(router, authFor(role), '/account')).toBe('/account')
    }
  })

  it('普通用户与院系教务首页可作为登录后目标并限制跨角色 redirect', () => {
    expect(resolvePostLoginTarget(router, authFor('GENERAL_USER'), '/general')).toBe('/general')
    expect(resolvePostLoginTarget(router, authFor('ACADEMIC_AFFAIRS'), '/academic-affairs')).toBe('/academic-affairs')
    expect(resolvePostLoginTarget(router, authFor('GENERAL_USER'), '/student/history')).toBe('/general')
    expect(resolvePostLoginTarget(router, authFor('ACADEMIC_AFFAIRS'), '/teacher')).toBe('/academic-affairs')
  })

  it('合法 redirect 保留 query 与 hash', () => {
    expect(
      resolvePostLoginTarget(router, authFor('STUDENT'), '/student/history?tab=trend&range=2#latest'),
    ).toBe('/student/history?tab=trend&range=2#latest')
    expect(
      resolvePostLoginTarget(router, authFor('TEACHER'), '/teacher?batch=3#roster'),
    ).toBe('/teacher?batch=3#roster')
    expect(
      resolvePostLoginTarget(router, authFor('ADMIN'), '/admin/rules?draft=1#top'),
    ).toBe('/admin/rules?draft=1#top')
    expect(
      resolvePostLoginTarget(router, authFor('TEACHER'), '/notifications?from=home#item'),
    ).toBe('/notifications?from=home#item')
  })

  it('登录页、403 页、根路径等非目标页面回退首页', () => {
    expect(resolvePostLoginTarget(router, authFor('STUDENT'), '/login')).toBe('/student')
    expect(resolvePostLoginTarget(router, authFor('STUDENT'), '/forbidden?from=/teacher')).toBe('/student')
    expect(resolvePostLoginTarget(router, authFor('ADMIN'), '/forbidden')).toBe('/admin')
    expect(resolvePostLoginTarget(router, authFor('TEACHER'), '/')).toBe('/teacher')
  })

  it('未登录角色（role=null）回退 /login', () => {
    expect(resolvePostLoginTarget(router, authFor(null), '/student')).toBe('/login')
    expect(resolvePostLoginTarget(router, authFor(null), '/notifications')).toBe('/login')
  })
})
