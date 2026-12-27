// SSE 实时未读验收：同一临时账号两个会话，页面 B 全部已读后，页面 A 的顶栏红点应在数秒内通过 SSE 更新（不等待 60s 轮询）。
// 使用临时账号 notify_sse_student（外部 SQL 创建并预置 2 条未读通知），运行后由外部 SQL 清理。
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const LOGIN = 'notify_sse_student'
const PASSWORD = 'Demo@1234'
const BASE = 'http://127.0.0.1:5173'
const SHOTS = resolve('docs/evidence/ui-audit/notification-preferences-20261228')
mkdirSync(SHOTS, { recursive: true })

const browser = await chromium.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})
const errors = []
const pageErrors = []
const failedResponses = []
async function newPage() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text().slice(0, 160)) })
  page.on('pageerror', (err) => pageErrors.push(String(err).slice(0, 160)))
  page.on('response', (response) => {
    if (response.status() >= 400) failedResponses.push({ status: response.status(), url: response.url() })
  })
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.getByPlaceholder('请输入账号，例如 student_a').fill(LOGIN)
  await page.getByPlaceholder('请输入密码').fill(PASSWORD)
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname !== '/login')
  return context
}

const contextA = await newPage()
const pageA = contextA.pages()[0]
const contextB = await newPage()
const pageB = contextB.pages()[0]
await pageA.goto(`${BASE}/notifications`, { waitUntil: 'networkidle' })
await pageB.goto(`${BASE}/notifications`, { waitUntil: 'networkidle' })
await pageA.locator('.topbar__bell').waitFor()
await pageB.locator('.topbar__bell').waitFor()
await pageA.waitForTimeout(1200)

const initial = await pageA.locator('.topbar__bell').getAttribute('aria-label')
await pageA.screenshot({ path: resolve(SHOTS, 'sse-page-a-before-1440.png'), fullPage: true })
const started = Date.now()
await pageB.getByRole('button', { name: /全部已读/ }).click()
await pageA.waitForFunction(() => {
  const bell = document.querySelector('.topbar__bell')
  return bell?.getAttribute('aria-label') === '打开公告'
}, null, { timeout: 5000 })
const elapsedMs = Date.now() - started
await pageA.waitForTimeout(250)
await pageA.screenshot({ path: resolve(SHOTS, 'sse-page-a-after-1440.png'), fullPage: true })

console.log(JSON.stringify({ initial, elapsedMs, pageErrors, failedResponses, consoleErrors: errors }, null, 2))
await contextA.close()
await contextB.close()
await browser.close()
if (elapsedMs > 5000 || pageErrors.length > 0) process.exitCode = 1
