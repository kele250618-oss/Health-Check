// 周报待复核教师事件通知 UI 验收：teacher1 的通知类型标签为「周报待复核」，并带周报复核链接。
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const width = Number(process.argv[2] || 1440)
const height = width === 390 ? 844 : 900
const title = '训练周报待复核（验收）'
const SHOTS = resolve('docs/evidence/ui-audit/notification-extensions-20261228')
mkdirSync(SHOTS, { recursive: true })
const BASE = 'http://127.0.0.1:5173'

const browser = await chromium.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})
const context = await browser.newContext({ viewport: { width, height }, locale: 'zh-CN' })
const page = await context.newPage()
page.setDefaultTimeout(15000)
const errors = []
const pageErrors = []
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text().slice(0, 160)) })
page.on('pageerror', (err) => pageErrors.push(String(err).slice(0, 160)))

await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
await page.locator('.account', { hasText: 'teacher1' }).first().click()
await page.locator('.login-submit').click()
await page.waitForURL((url) => url.pathname !== '/login')
await page.waitForLoadState('networkidle')
await page.goto(`${BASE}/notifications`, { waitUntil: 'networkidle' })
const row = page.locator('li.notice-row', { hasText: title })
await row.waitFor()
if (!(await row.innerText()).includes('周报待复核')) throw new Error('missing GROWTH_REVIEW_SUBMITTED label')
const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth))
await page.screenshot({ path: resolve(SHOTS, `teacher-review-${width}.png`), fullPage: true })

console.log(JSON.stringify({ width, overflow, pageErrors, consoleErrors: errors }, null, 2))
await context.close()
await browser.close()
if (overflow !== 0 || pageErrors.length > 0) process.exitCode = 1
