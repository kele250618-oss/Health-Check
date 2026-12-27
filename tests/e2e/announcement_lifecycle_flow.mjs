// 管理端公告扩展生命周期 UI 验收：新建并删除草稿；发布→撤回→恢复已撤回公告。
// 运行后请用外部 SQL 清理两个验收标题及其通知/审计。
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const BASE = 'http://127.0.0.1:5173'
const SHOTS = resolve('docs/evidence/ui-audit/notification-extensions-20261228')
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

async function createDraft(title, content) {
  await page.getByRole('button', { name: '新建公告' }).click()
  await page.getByPlaceholder('请输入公告标题').fill(title)
  await page.getByPlaceholder('请输入公告正文，支持换行').fill(content)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.getByText(title, { exact: true }).waitFor()
}

await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
await page.locator('.account', { hasText: 'admin' }).first().click()
await page.locator('.login-submit').click()
await page.waitForURL((url) => url.pathname !== '/login')
await page.waitForLoadState('networkidle')
await page.goto(`${BASE}/admin/announcements`, { waitUntil: 'networkidle' })

// 1) 草稿删除
await createDraft('公告草稿删除验收', '验证仅草稿可删除。')
await page.locator('.el-table__row', { hasText: '公告草稿删除验收' })
  .getByRole('button', { name: '删除', exact: true }).click()
await page.locator('.el-message-box__btns .el-button--primary').click()
await page.waitForFunction(() => !document.body.innerText.includes('公告草稿删除验收'))
await page.screenshot({ path: resolve(SHOTS, 'announcement-draft-deleted-1440.png'), fullPage: true })

// 2) 发布→撤回→恢复
await createDraft('公告恢复验收', '验证撤回后恢复发布。')
const row = page.locator('.el-table__row', { hasText: '公告恢复验收' })
await row.getByRole('button', { name: '发布', exact: true }).click()
await page.locator('.el-message-box__btns .el-button--primary').click()
await row.getByText('已发布', { exact: true }).waitFor()
await row.getByRole('button', { name: '撤回', exact: true }).click()
await page.locator('.el-message-box__btns .el-button--primary').click()
await row.getByText('已撤回', { exact: true }).waitFor()
await row.getByRole('button', { name: '恢复', exact: true }).click()
await page.locator('.el-message-box__btns .el-button--primary').click()
await row.getByText('已发布', { exact: true }).waitFor()
await page.waitForTimeout(300)
await page.screenshot({ path: resolve(SHOTS, 'announcement-restored-1440.png'), fullPage: true })

const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth))
console.log(JSON.stringify({ overflow, pageErrors, consoleErrors: errors }, null, 2))
await context.close()
await browser.close()
if (overflow !== 0 || pageErrors.length > 0) process.exitCode = 1
