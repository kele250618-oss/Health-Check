import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/ui-unify-20261230')
mkdirSync(OUT, { recursive: true })
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const results = []
async function shot(page, name) {
  await page.screenshot({ path: `${OUT}/${name}.png` })
  const metrics = await page.evaluate(() => ({
    title: document.title,
    bodyScrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
    h1: document.querySelector('h1')?.textContent?.trim() || '',
    hasVisibleAuthShell: Boolean(document.querySelector('.auth-shell')),
    pageHeader: document.querySelector('.page-head h1')?.textContent?.trim() || '',
  }))
  results.push({ name, ...metrics })
}

async function freshPage(width, height, theme = 'light') {
  const ctx = await browser.newContext({ viewport: { width, height } })
  await ctx.addInitScript((t) => localStorage.setItem('hc.theme', t), theme)
  const page = await ctx.newPage()
  return { ctx, page }
}

for (const [name, path] of [
  ['login', '/login'],
  ['register', '/register'],
  ['forgot', '/forgot-password'],
]) {
  const { ctx, page } = await freshPage(1440, 900, 'light')
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' })
  await shot(page, `light-1440-${name}`)
  await ctx.close()

  const mobile = await freshPage(390, 844, 'light')
  await mobile.page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' })
  await shot(mobile.page, `light-390-${name}`)
  await mobile.ctx.close()
}

{
  const { ctx, page } = await freshPage(1440, 900, 'dark')
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await shot(page, 'dark-1440-login')
  await page.goto(`${BASE}/register`, { waitUntil: 'networkidle' })
  await shot(page, 'dark-1440-register')
  await page.goto(`${BASE}/forgot-password`, { waitUntil: 'networkidle' })
  await shot(page, 'dark-1440-forgot')
  await ctx.close()
}

async function loginAsAdmin(page) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.locator('.account', { hasText: 'admin' }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => new URL(url).pathname !== '/login', { timeout: 15000 })
  await page.waitForLoadState('networkidle')
}

for (const [name, path, role, displayName] of [
  ['general', '/general', 'GENERAL_USER', '巡检普通用户'],
  ['academic', '/academic-affairs', 'ACADEMIC_AFFAIRS', '巡检院系教务'],
]) {
  const { ctx, page } = await freshPage(1440, 900, 'light')
  await loginAsAdmin(page)
  await page.route('**/api/v1/me', async (route) => {
    const response = await route.fetch()
    const body = await response.json().catch(() => ({}))
    await route.fulfill({
      response,
      json: {
        ...body,
        id: body.id ?? 9001,
        login: role.toLowerCase(),
        displayName,
        role,
        mustChangePassword: false,
      },
    })
  })
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await shot(page, `light-1440-role-${name}`)
  await ctx.close()

  const mobile = await freshPage(390, 844, 'light')
  await loginAsAdmin(mobile.page)
  await mobile.page.route('**/api/v1/me', async (route) => {
    const response = await route.fetch()
    const body = await response.json().catch(() => ({}))
    await route.fulfill({
      response,
      json: { ...body, id: body.id ?? 9001, login: role.toLowerCase(), displayName, role, mustChangePassword: false },
    })
  })
  await mobile.page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' })
  await mobile.page.waitForTimeout(800)
  await shot(mobile.page, `light-390-role-${name}`)
  await mobile.ctx.close()
}

await browser.close()
console.log(JSON.stringify(results, null, 2))