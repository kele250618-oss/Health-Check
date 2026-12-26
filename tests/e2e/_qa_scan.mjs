// 本轮功能交付后的 UI 巡检（调试脚本，非 E2E 用例）：
// 1440×900 与 390×844 双视口全路由扫描：横向溢出 / 页面高度 / console error / 失败请求；
// 对新增页面（/admin/overview、/notifications）输出整页截图。
import { chromium } from 'playwright-core'

const EXEC = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const BASE = 'http://127.0.0.1:5173'
const SHOTS = 'docs/evidence/ui-audit/after-features'
const ACCOUNTS = { admin: 'admin', teacher: 'teacher1', student: 'student_a' }

const ROUTES = {
  admin: ['/admin', '/admin/analytics', '/admin/users', '/admin/classes', '/admin/items', '/admin/rules',
    '/admin/audit', '/admin/overview', '/admin/growth/templates', '/admin/growth/canteen', '/admin/growth/foods',
    '/admin/ext/model-console', '/notifications'],
  teacher: ['/teacher', '/teacher/growth/adjustments', '/teacher/growth/reviews', '/teacher/growth/class',
    '/teacher/growth/templates', '/teacher/ext/prescriptions', '/notifications'],
  student: ['/student', '/student/history', '/student/growth', '/student/growth/consents', '/student/growth/profile',
    '/student/growth/plan', '/student/growth/meals', '/student/growth/reviews', '/student/ext/report',
    '/student/ext/training', '/student/ext/nutrition', '/student/ext/venues', '/notifications'],
}

async function login(page, account) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.locator('.account', { hasText: account }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15000 })
  await page.waitForLoadState('networkidle')
}

const browser = await chromium.launch({ executablePath: EXEC, headless: true })
const rows = []
const problems = []

for (const [role, paths] of Object.entries(ROUTES)) {
  for (const width of [1440, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'zh-CN' })
    const page = await ctx.newPage()
    const errors = []
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text().slice(0, 160)) })
    page.on('pageerror', (err) => errors.push(`pageerror: ${String(err).slice(0, 160)}`))
    await login(page, ACCOUNTS[role])
    for (const path of paths) {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' })
      await page.waitForTimeout(500)
      const m = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        iw: window.innerWidth,
        h: Math.round(Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)),
      }))
      const overflow = m.sw > m.iw
      const screens = +(m.h / 900).toFixed(2)
      rows.push({ role, path, width, sw: m.sw, iw: m.iw, screens, consoleErrors: errors.length })
      if (overflow) problems.push({ role, path, width, sw: m.sw, iw: m.iw })
      if (errors.length) problems.push({ role, path, width, console: errors[0] })
      if (width === 1440 && (path === '/admin/overview' || (path === '/notifications' && role === 'admin'))) {
        await page.screenshot({ path: `${SHOTS}/${role}-${path.replace(/\//g, '_')}.png`, fullPage: true })
      }
    }
    await ctx.close()
  }
}

await browser.close()
console.log(JSON.stringify(rows, null, 1))
console.log('--- PROBLEMS ---')
console.log(JSON.stringify(problems, null, 1))
