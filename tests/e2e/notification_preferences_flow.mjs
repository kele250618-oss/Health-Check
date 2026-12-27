// 通知偏好/DND UI 验收：打开偏好对话框，保存免打扰，刷新后确认持久化；再按类型关闭成绩发布。
// 使用临时账号 notify_pref_student（由外部 SQL 创建，密码与 student_a 相同），运行后外部 SQL 清理。
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const width = Number(process.argv[2] || 1440)
const height = width === 390 ? 844 : 900
const LOGIN = 'notify_pref_student'
const PASSWORD = 'Demo@1234'
const SHOTS = resolve('docs/evidence/ui-audit/notification-preferences-20261228')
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

async function login() {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.getByPlaceholder('请输入账号，例如 student_a').fill(LOGIN)
  await page.getByPlaceholder('请输入密码').fill(PASSWORD)
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname !== '/login')
}

async function openPreferences() {
  await page.goto(`${BASE}/notifications`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: '通知偏好', exact: true }).click()
  await page.locator('.el-dialog').waitFor()
  await page.getByText('可选通知', { exact: true }).waitFor()
}

async function savePreferences() {
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.locator('.el-dialog').waitFor({ state: 'hidden' })
}

await login()
await openPreferences()
await page.screenshot({ path: resolve(SHOTS, `preferences-${width}-open.png`), fullPage: true })
const switches = page.locator('.el-dialog .el-switch')
await switches.nth(0).click()
await page.screenshot({ path: resolve(SHOTS, `preferences-${width}-dnd.png`), fullPage: true })
await savePreferences()

await page.reload({ waitUntil: 'networkidle' })
await page.getByRole('button', { name: '通知偏好', exact: true }).click()
await page.locator('.el-dialog').waitFor()
await page.getByText('可选通知', { exact: true }).waitFor()
await page.waitForTimeout(250)
if (!(await page.locator('.el-dialog .el-switch').nth(0).getAttribute('class') ?? '').includes('is-checked')) {
  throw new Error('DND was not persisted')
}
await page.screenshot({ path: resolve(SHOTS, `preferences-${width}-persisted-dnd.png`), fullPage: true })

await page.locator('.el-dialog .el-switch').nth(0).click()
await page.locator('.el-dialog .el-switch').nth(1).click()
await page.screenshot({ path: resolve(SHOTS, `preferences-${width}-type-off.png`), fullPage: true })
await savePreferences()

await page.reload({ waitUntil: 'networkidle' })
await page.getByRole('button', { name: '通知偏好', exact: true }).click()
await page.locator('.el-dialog').waitFor()
await page.getByText('可选通知', { exact: true }).waitFor()
await page.waitForTimeout(250)
if ((await page.locator('.el-dialog .el-switch').nth(1).getAttribute('class') ?? '').includes('is-checked')) {
  throw new Error('optional type preference was not persisted')
}

const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth))
console.log(JSON.stringify({ width, overflow, pageErrors, consoleErrors: errors }, null, 2))
await context.close()
await browser.close()
if (overflow !== 0 || pageErrors.length > 0) process.exitCode = 1
