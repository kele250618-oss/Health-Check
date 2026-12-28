// 通知硬化 UI 验收：时间窗 DND（22:00-08:00 跨午夜）+ 渠道偏好（外部渠道仅保存偏好/标未接入）。
// 使用临时账号 notify_hardening_student（外部 SQL 创建，密码与 student_a 相同；需补齐班级/成长同意），运行后外部 SQL 清理。
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const width = Number(process.argv[2] || 1440)
const height = width === 390 ? 844 : 900
const LOGIN = 'notify_hardening_student'
const PASSWORD = 'Demo@1234'
const SHOTS = resolve('docs/evidence/ui-audit/notification-hardening-20261228')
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

async function openPreferences() {
  await page.goto(`${BASE}/notifications`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: '通知偏好', exact: true }).click()
  await page.locator('.el-dialog').waitFor()
  await page.getByText('可选通知', { exact: true }).waitFor()
}

await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
await page.getByPlaceholder('请输入账号，例如 student_a').fill(LOGIN)
await page.getByPlaceholder('请输入密码').fill(PASSWORD)
await page.locator('.login-submit').click()
await page.waitForURL((url) => url.pathname !== '/login')

await openPreferences()
const dndSwitch = page.locator('.el-dialog .el-switch').nth(0)
if ((await dndSwitch.getAttribute('class') ?? '').includes('is-checked')) {
  await dndSwitch.click()
}
await dndSwitch.click()
const startInput = page.locator('input[placeholder="选择开始时间"]')
const endInput = page.locator('input[placeholder="选择结束时间"]')
await startInput.waitFor()
await startInput.click()
await startInput.fill('22:00')
await startInput.press('Enter')
await endInput.click()
await endInput.fill('08:00')
await endInput.press('Enter')
await page.getByText('跨午夜', { exact: false }).waitFor()

// 渠道：第 0 个是 DND；1-6 为可选类型；7 IN_APP、8 EMAIL、9 SMS、10 WECHAT。
const emailSwitch = page.locator('.el-dialog .el-switch').nth(8)
await emailSwitch.click()
await page.screenshot({ path: resolve(SHOTS, `hardening-${width}-edited.png`), fullPage: true })
await page.getByRole('button', { name: '保存', exact: true }).click()
await page.locator('.el-dialog').waitFor({ state: 'hidden' })

await page.reload({ waitUntil: 'networkidle' })
await page.getByRole('button', { name: '通知偏好', exact: true }).click()
await page.locator('.el-dialog').waitFor()
await page.getByText('可选通知', { exact: true }).waitFor()
await page.locator('input[placeholder="选择开始时间"]').waitFor()
await page.waitForTimeout(250)
const persistedStart = await page.locator('input[placeholder="选择开始时间"]').inputValue()
const persistedEnd = await page.locator('input[placeholder="选择结束时间"]').inputValue()
if (persistedStart !== '22:00' || persistedEnd !== '08:00') {
  throw new Error(`DND time not persisted: ${persistedStart}-${persistedEnd}`)
}
if (!((await page.locator('.el-dialog .el-switch').nth(0).getAttribute('class')) ?? '').includes('is-checked')) {
  throw new Error('DND switch not persisted')
}
if (!((await page.locator('.el-dialog .el-switch').nth(8).getAttribute('class')) ?? '').includes('is-checked')) {
  throw new Error('EMAIL channel preference not persisted')
}
if (!(await page.locator('.el-dialog').innerText()).includes('未接入')) {
  throw new Error('external channel unavailability hint missing')
}
await page.screenshot({ path: resolve(SHOTS, `hardening-${width}-persisted.png`), fullPage: true })

const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth))
console.log(JSON.stringify({ width, persistedStart, persistedEnd, overflow, pageErrors, consoleErrors: errors }, null, 2))
await context.close()
await browser.close()
if (overflow !== 0 || pageErrors.length > 0) process.exitCode = 1
