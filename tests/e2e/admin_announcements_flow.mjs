// 管理端系统公告定向浏览器验收（admin）：新建草稿→发布→编辑已发布→撤回。
// 运行前须确保后端已应用 V16；脚本会创建一个「系统公告验收」公告并在结束时由外部 SQL 清理。
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const BASE = 'http://127.0.0.1:5173'
const SHOTS = resolve('docs/evidence/ui-audit/notification-admin-20261228')
mkdirSync(SHOTS, { recursive: true })

const browser = await chromium.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
const page = await context.newPage()
page.setDefaultTimeout(15000)
const errors = []
const pageErrors = []
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text().slice(0, 160)) })
page.on('pageerror', (err) => pageErrors.push(String(err).slice(0, 160)))

await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
await page.locator('.account', { hasText: 'admin' }).first().click()
await page.locator('.login-submit').click()
await page.waitForURL((url) => url.pathname !== '/login')
await page.waitForLoadState('networkidle')
await page.goto(`${BASE}/admin/announcements`, { waitUntil: 'networkidle' })
await page.waitForTimeout(500)
await page.screenshot({ path: resolve(SHOTS, 'empty-1440.png'), fullPage: true })

await page.getByRole('button', { name: '新建公告' }).click()
await page.getByPlaceholder('请输入公告标题').fill('系统公告验收')
await page.getByPlaceholder('请输入公告正文，支持换行').fill('这是一条系统公告验收正文。')
await page.getByPlaceholder('例如 /student；仅支持 / 开头的站内路径').fill('/student')
await page.getByRole('button', { name: '保存', exact: true }).click()
await page.getByText('系统公告验收', { exact: true }).waitFor()
await page.waitForTimeout(300)
await page.screenshot({ path: resolve(SHOTS, 'draft-1440.png'), fullPage: true })

const row = page.locator('.el-table__row', { hasText: '系统公告验收' })
await row.getByRole('button', { name: '发布', exact: true }).click()
await page.locator('.el-message-box__btns .el-button--primary').click()
await row.getByText('已发布').waitFor()
await page.waitForTimeout(300)
await page.screenshot({ path: resolve(SHOTS, 'published-1440.png'), fullPage: true })

await row.getByRole('button', { name: '编辑', exact: true }).click()
await page.getByPlaceholder('请输入公告正文，支持换行').fill('发布后同步更新的公告正文。')
await page.getByRole('button', { name: '保存', exact: true }).click()
await row.getByText('发布后同步更新的公告正文。').waitFor()
await page.waitForTimeout(300)
await page.screenshot({ path: resolve(SHOTS, 'edited-1440.png'), fullPage: true })

await row.getByRole('button', { name: '撤回', exact: true }).click()
await page.locator('.el-message-box__btns .el-button--primary').click()
await row.getByText('已撤回', { exact: true }).waitFor()
await page.waitForTimeout(300)
await page.screenshot({ path: resolve(SHOTS, 'revoked-1440.png'), fullPage: true })

const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth))
console.log(JSON.stringify({
  title: '系统公告验收',
  overflow,
  pageErrors,
  consoleErrors: errors,
}, null, 2))

await context.close()
await browser.close()
if (overflow !== 0 || pageErrors.length > 0) process.exitCode = 1
