// 通知中心归档/恢复定向浏览器验收：student_a 删除一条通知→已归档→恢复→回到全部。
// 运行前由外部 SQL 预置「归档恢复验收通知-{width}」；脚本结束后由外部 SQL 清理。
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const width = Number(process.argv[2] || 1440)
const height = width === 390 ? 844 : 900
const title = `归档恢复验收通知-${width}`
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
let maxOverflow = 0
const measureOverflow = async () => {
  maxOverflow = Math.max(maxOverflow, await page.evaluate(() =>
    Math.max(0, document.documentElement.scrollWidth - window.innerWidth)))
}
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
await measureOverflow()
await page.screenshot({ path: resolve(SHOTS, `archive-${width}-active.png`), fullPage: true })

await row.locator('.notice__delete-action').click()
await page.locator('.el-message-box__btns .el-button--primary').click()
await page.waitForFunction((target) => !document.body.innerText.includes(target), title)
await page.locator('.el-tabs__item', { hasText: '已归档' }).click()
await page.getByText(title, { exact: true }).waitFor()
await measureOverflow()
await page.screenshot({ path: resolve(SHOTS, `archive-${width}-archived.png`), fullPage: true })

await page.locator('li.notice-row', { hasText: title }).locator('.notice__restore-action').click()
await page.waitForFunction((target) => !document.body.innerText.includes(target), title)
await page.locator('.el-tabs__item', { hasText: '全部' }).click()
await page.getByText(title, { exact: true }).waitFor()
await measureOverflow()
await page.screenshot({ path: resolve(SHOTS, `archive-${width}-restored.png`), fullPage: true })

console.log(JSON.stringify({ width, title, overflow: maxOverflow, pageErrors, consoleErrors: errors }, null, 2))
await context.close()
await browser.close()
if (maxOverflow !== 0 || pageErrors.length > 0) process.exitCode = 1
