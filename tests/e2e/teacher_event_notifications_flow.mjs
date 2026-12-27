// 教师侧事件通知定向浏览器验收：teacher1 查看三个新类型通知，并在 1440 下按「免测申请」筛选。
// 运行前由外部 SQL 预置三条带（验收）后缀通知；验收后清理。
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const width = Number(process.argv[2] || 1440)
const height = width === 390 ? 844 : 900
const SHOTS = resolve('docs/evidence/ui-audit/teacher-event-notifications-20261228')
mkdirSync(SHOTS, { recursive: true })
const BASE = 'http://127.0.0.1:5173'
const titles = [
  '有新的免测申请待审核（验收）',
  '训练计划调整申请待审核（验收）',
  '训练计划恢复申请待确认（验收）',
]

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
await page.getByText(titles[0], { exact: true }).waitFor()
const bodyText = await page.locator('body').innerText()
for (const label of ['免测申请', '计划调整', '计划恢复']) {
  if (!bodyText.includes(label)) throw new Error(`missing notification type label: ${label}`)
}
const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth))
await page.screenshot({ path: resolve(SHOTS, `teacher-events-${width}.png`), fullPage: true })

let filteredCount = null
if (width === 1440) {
  await page.locator('.filter-field__select').click()
  await page.getByRole('option', { name: '免测申请' }).click()
  await page.waitForFunction(() => document.querySelectorAll('li.notice-row').length === 1)
  filteredCount = await page.locator('li.notice-row').count()
  await page.screenshot({ path: resolve(SHOTS, 'teacher-events-filtered-1440.png'), fullPage: true })
}

console.log(JSON.stringify({ width, overflow, filteredCount, pageErrors, consoleErrors: errors }, null, 2))
await context.close()
await browser.close()
if (overflow !== 0 || pageErrors.length > 0) process.exitCode = 1
