// UI 巡检测量：按角色登录后逐路由读取整页 scrollHeight 与内部竖向滚动数量。
// 用法：node tests/e2e/_ui_metrics.mjs [SHOT_DIR]
//   SHOT_DIR 可选；提供时对每个路由保存整页截图（文件名 role-path.png）
// 输出：JSON 数组（role/path/h/viewports/innerScroll）
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const BASE = 'http://127.0.0.1:5173'
const VIEWPORT = { width: 1440, height: 900 }

const ROUTES = {
  student_a: [
    '/student',
    '/student/history',
    '/student/growth',
    '/student/growth/consents',
    '/student/growth/profile',
    '/student/growth/plan',
    '/student/growth/meals',
    '/student/growth/reviews',
    '/student/ext/report',
    '/student/ext/training',
    '/student/ext/nutrition',
    '/student/ext/venues',
  ],
  teacher1: [
    '/teacher',
    '/teacher/growth/adjustments',
    '/teacher/growth/reviews',
    '/teacher/growth/class',
    '/teacher/growth/templates',
    '/teacher/ext/prescriptions',
  ],
  admin: [
    '/admin',
    '/admin/analytics',
    '/admin/users',
    '/admin/classes',
    '/admin/items',
    '/admin/rules',
    '/admin/audit',
    '/admin/growth/templates',
    '/admin/growth/canteen',
    '/admin/growth/foods',
    '/admin/ext/model-console',
  ],
}

const shotDir = process.argv[2] ? resolve(process.argv[2]) : null
if (shotDir) mkdirSync(shotDir, { recursive: true })

const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})

const results = []

for (const [login, paths] of Object.entries(ROUTES)) {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'zh-CN' })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)

  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.locator('.account', { hasText: login }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname !== '/login')
  await page.waitForLoadState('networkidle')

  for (const path of paths) {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(600)
    const info = await page.evaluate(() => {
      const de = document.documentElement
      const inner = Array.from(document.querySelectorAll('div, section, main')).filter((el) => {
        if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') return false
        if (el.closest('.el-popper, .el-overlay, .el-drawer')) return false
        if (el.classList.contains('el-scrollbar__wrap') || el.closest('.el-table')) return false
        const oy = getComputedStyle(el).overflowY
        return (oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 2 && el.clientHeight > 80
      }).length
      return { h: de.scrollHeight, innerScroll: inner }
    })
    results.push({
      role: login.replace(/_.*$/, ''),
      path,
      h: info.h,
      viewports: Number((info.h / VIEWPORT.height).toFixed(1)),
      innerScroll: info.innerScroll,
    })
    if (shotDir) {
      const name = `${login.replace(/_.*$/, '')}-${path.replace(/^\//, '').replaceAll('/', '_')}.png`
      await page.screenshot({ path: resolve(shotDir, name), fullPage: true })
    }
  }
  await context.close()
}

await browser.close()
const out = process.env.METRICS_OUT
if (out) writeFileSync(resolve(out), `${JSON.stringify(results, null, 2)}\n`)
console.log(JSON.stringify(results, null, 2))
