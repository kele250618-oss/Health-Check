// PC Web 各角色功能页截图：学生 / 教师 / 管理员 / 普通用户 / 院系教务（1440×900，真实 5173 前端 + 18080 后端）
// 临时账号 gallery_general / gallery_academic 通过公开注册接口创建，截图后由脚本外清理。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs/evidence/role-pages-pc-20261230')
mkdirSync(OUT, { recursive: true })
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const ROLES = [
  {
    key: 'student', label: '学生', account: 'student_a', password: 'Demo@1234',
    pages: [
      ['student-01-home.png', '/student', '我的体质档案'],
      ['student-02-history.png', '/student/history', '历史成绩与对比'],
      ['student-03-growth.png', '/student/growth', '综合提升工作台'],
    ],
  },
  {
    key: 'teacher', label: '教师', account: 'teacher1', password: 'Demo@1234',
    pages: [
      ['teacher-01-home.png', '/teacher', '学生体育测试成绩登记'],
      ['teacher-02-batch.png', '/teacher/batches/1', '批次工作台'],
      ['teacher-03-analytics.png', '/teacher/batches/1/analytics', '班级/批次分析'],
      ['teacher-04-class.png', '/teacher/growth/class', '班级成长汇总'],
      ['teacher-05-templates.png', '/teacher/growth/templates', '训练模板审核与下架'],
      ['teacher-06-reviews.png', '/teacher/growth/reviews', '周报解释复核（当前无待复核数据）'],
      ['teacher-07-prescriptions.png', '/teacher/ext/prescriptions', '训练处方复核（当前无待复核数据）'],
    ],
  },
  {
    key: 'admin', label: '管理员', account: 'admin', password: 'Demo@1234',
    pages: [
      ['admin-01-home.png', '/admin', '系统治理台'],
      ['admin-02-users.png', '/admin/users', '账号管理'],
      ['admin-03-classes.png', '/admin/classes', '班级与授权'],
      ['admin-04-rules.png', '/admin/rules', '评分规则版本'],
      ['admin-05-analytics.png', '/admin/analytics', '统计分析与可视化'],
      ['admin-06-model.png', '/admin/ext/model-console', '模型接入与切换控制台'],
      ['admin-07-overview.png', '/admin/overview', '免测与批次总览'],
      ['admin-08-audit.png', '/admin/audit', '审计日志'],
    ],
  },
  {
    key: 'general', label: '普通用户', account: 'gallery_general', password: 'Gallery@1234',
    pages: [
      ['general-01-home.png', '/general', '普通用户首页'],
      ['general-02-account.png', '/account', '个人中心'],
      ['general-03-notifications.png', '/notifications', '站内通知'],
    ],
  },
  {
    key: 'academic', label: '院系教务', account: 'gallery_academic', password: 'Gallery@1234',
    pages: [
      ['academic-01-home.png', '/academic-affairs', '院系教务首页'],
      ['academic-02-account.png', '/account', '个人中心'],
      ['academic-03-notifications.png', '/notifications', '站内通知'],
    ],
  },
]

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { ranAt: new Date().toISOString(), env: { base: BASE, viewport: '1440x900', edge: EDGE }, roles: {}, errors: [] }

async function login(page, role) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  const demo = role.account === 'student_a' || role.account === 'teacher1' || role.account === 'admin'
  if (demo) {
    await page.waitForSelector('.account', { timeout: 15000 })
    await page.locator('.account', { hasText: role.account }).first().click()
  } else {
    await page.locator('input[autocomplete="username"]').fill(role.account)
    await page.locator('input[autocomplete="current-password"]').fill(role.password)
  }
  await page.locator('.login-submit').click()
  await page.waitForURL((u) => u.pathname !== '/login', { timeout: 20000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(900)
}

try {
  for (const role of ROLES) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await ctx.newPage()
    const roleErrors = []
    const apiFailures = []
    page.on('pageerror', (e) => roleErrors.push('PAGE: ' + String(e)))
    page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('favicon')) roleErrors.push('CONSOLE: ' + m.text().slice(0, 200)) })
    page.on('response', (r) => {
      const u = r.url()
      if (u.includes('/api/v1/') && r.status() >= 400) apiFailures.push(`${r.status()} ${r.request().method()} ${u.replace(BASE, '')}`)
    })
    await login(page, role)
    const roleReport = { label: role.label, account: role.account, landingUrl: page.url(), pages: {} }
    for (const [file, route, label] of role.pages) {
      apiFailures.length = 0
      await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle' })
      // 等待页面主内容加载完成（骨架屏消失），避免截图停留在 loading 态
      await page.waitForFunction(() => document.querySelectorAll('.el-skeleton').length === 0, null, { timeout: 20000 }).catch(() => {})
      await page.waitForTimeout(route.includes('analytics') ? 2800 : route.startsWith('/teacher/batches') ? 1600 : 1200)
      const info = await page.evaluate(() => {
        const norm = (s) => (s || '').replace(/\s+/g, ' ').trim()
        const h1 = document.querySelector('h1') || document.querySelector('.page-head h1') || document.querySelector('.page-title') || document.querySelector('main h2')
        const mainEl = document.querySelector('main') || document.querySelector('.content')
        const mainText = norm(mainEl ? mainEl.innerText : '')
        return {
          url: location.pathname + location.search,
          title: norm(h1 ? h1.textContent : ''),
          mainExcerpt: mainText.slice(0, 260),
          loading: /加载中|正在加载/.test(mainText.slice(0, 120)),
          skeleton: document.querySelectorAll('.el-skeleton').length,
          overflow: document.documentElement.scrollWidth > innerWidth,
          docTitle: document.title,
        }
      })
      await page.screenshot({ path: resolve(OUT, file) })
      roleReport.pages[file] = { route, label, ...info, apiFailures: [...apiFailures], errors: [...roleErrors] }
      roleErrors.length = 0
    }
    report.roles[role.key] = roleReport
    await ctx.close()
  }
  writeFileSync(resolve(OUT, 'gallery-result.json'), JSON.stringify(report, null, 2))
  console.log('PC_GALLERY_OK', Object.keys(report.roles).length, 'roles')
} catch (e) {
  report.errors.push('FATAL: ' + String(e))
  writeFileSync(resolve(OUT, 'gallery-result.json'), JSON.stringify(report, null, 2))
  console.error('FATAL', e)
  process.exitCode = 1
} finally {
  await browser.close()
}
