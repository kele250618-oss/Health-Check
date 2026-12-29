import { chromium } from 'playwright-core'
const EXEC = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const BASE = 'http://127.0.0.1:5173'
const browser = await chromium.launch({ executablePath: EXEC, headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
const page = await ctx.newPage()
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
await page.locator('.account', { hasText: 'admin' }).first().click()
await page.locator('.login-submit').click()
await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 })
await page.waitForLoadState('networkidle')
const users = await page.evaluate(async () => {
  const r = await fetch('/api/v1/admin/users?size=100')
  return { status: r.status, body: await r.text() }
})
console.log(users.status, users.body.slice(0, 6000))
const me = await page.evaluate(async () => (await (await fetch('/api/v1/auth/me')).json()))
console.log('ME', JSON.stringify(me).slice(0, 500))
await browser.close()
