// 通知中心删除通知定向浏览器验收：student_a 在 390/1440 视口删除指定测试通知。
// 运行前需后端包含 DELETE /notifications/{id}，并由外部 SQL 预置「删除验收通知-{width}」。
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const width = Number(process.argv[2] || 1440)
const height = width === 390 ? 844 : 900
const title = `删除验收通知-${width}`
const SHOTS = resolve('docs/evidence/ui-audit/notification-delete-20261228')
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
await page.locator('.account', { hasText: 'student_a' }).first().click()
await page.locator('.login-submit').click()
await page.waitForURL((url) => url.pathname !== '/login')
await page.waitForLoadState('networkidle')
await page.goto(`${BASE}/notifications`, { waitUntil: 'networkidle' })
const row = page.locator('li.notice-row', { hasText: title })
await row.waitFor()
const beforeCounts = await page.locator('.list-card__counts').innerText()
await page.screenshot({ path: resolve(SHOTS, `delete-${width}-before.png`), fullPage: true })

await row.locator('.notice__delete-action').click()
await page.locator('.el-message-box__btns .el-button--primary').click()
await page.waitForFunction((target) => !document.body.innerText.includes(target), title)
await page.waitForTimeout(350)
const afterCounts = await page.locator('.list-card__counts').innerText()
const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth))
await page.screenshot({ path: resolve(SHOTS, `delete-${width}-after.png`), fullPage: true })

console.log(JSON.stringify({ width, title, beforeCounts, afterCounts, overflow, pageErrors, consoleErrors: errors }, null, 2))
await context.close()
await browser.close()
if (overflow !== 0 || pageErrors.length > 0) process.exitCode = 1
