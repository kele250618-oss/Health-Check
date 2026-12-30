import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/grade-position-20261230')
mkdirSync(OUT, { recursive: true })
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { ranAt: new Date().toISOString(), base: BASE, account: 'student_a', scenarios: [], consoleErrors: [] }

async function loginStudent(page) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.account', { timeout: 15000 })
  await page.locator('.account', { hasText: 'student_a' }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((u) => new URL(u).pathname !== '/login', { timeout: 20000 })
  await page.waitForLoadState('networkidle')
  await page.waitForSelector('.hero-card__level', { timeout: 20000 })
  const hide = page.locator('button', { hasText: '隐藏小析' }).first()
  if (await hide.isVisible().catch(() => false)) {
    await hide.click().catch(() => {})
    await page.waitForTimeout(300)
  }
}

async function inspect(page, name) {
  const data = await page.evaluate(() => {
    const hero = document.querySelector('.hero-card__level')
    const band = document.querySelector('.grade-band')
    return {
      heroText: hero?.textContent?.replace(/\s+/g, ' ').trim() || '',
      bandText: band?.textContent?.replace(/\s+/g, ' ').trim() || '',
      hasUnconfigured: Boolean(document.querySelector('.grade-band__unconfigured')),
      hasPolicy: Boolean(document.querySelector('.grade-band__policy')),
      policyItems: [...document.querySelectorAll('.grade-band__policy li')].map((el) => el.textContent.trim()),
      viewportW: window.innerWidth,
      scrollW: document.documentElement.scrollWidth,
      bodyScrollW: document.body.scrollWidth,
    }
  })
  report.scenarios.push({ name, ...data })
  return data
}

{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript(() => localStorage.setItem('hc.theme', 'light'))
  const page = await ctx.newPage()
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('401 (Unauthorized)')) {
      report.consoleErrors.push(msg.text())
    }
  })
  await loginStudent(page)
  await page.screenshot({ path: `${OUT}/student-home-1440-light.png` })
  const home = await inspect(page, 'student-home-1440-light')
  await page.locator('.ghost-btn', { hasText: '查看单项拆解' }).click()
  await page.waitForTimeout(500)
  await page.locator('.grade-band').screenshot({ path: `${OUT}/grade-band-1440-light.png` })
  const band = await inspect(page, 'grade-band-1440-light')
  report.assertions = {
    heroHasGrade: home.heroText.includes('良好（演示）'),
    heroHasGap: home.heroText.includes('距「优秀」还差 4.0 分'),
    heroHasDemoBadge: home.heroText.includes('模拟数据'),
    noUnconfigured: !band.hasUnconfigured,
    hasPolicy: band.hasPolicy,
    policyMentionsDemo: band.policyItems.some((t) => t.includes('演示')),
    noHorizontalOverflow: home.scrollW <= home.viewportW && band.scrollW <= band.viewportW,
  }
  await ctx.close()
}

{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await ctx.addInitScript(() => localStorage.setItem('hc.theme', 'light'))
  const page = await ctx.newPage()
  await loginStudent(page)
  await page.screenshot({ path: `${OUT}/student-home-390-light.png` })
  await inspect(page, 'student-home-390-light')
  await page.locator('.ghost-btn', { hasText: '查看单项拆解' }).click()
  await page.waitForTimeout(500)
  await page.locator('.grade-band').screenshot({ path: `${OUT}/grade-band-390-light.png` })
  await inspect(page, 'grade-band-390-light')
  await ctx.close()
}

report.passed = Boolean(report.assertions) &&
  Object.values(report.assertions).every(Boolean) &&
  report.consoleErrors.length === 0
writeFileSync(`${OUT}/result.json`, JSON.stringify(report, null, 2), 'utf8')
console.log(JSON.stringify(report, null, 2))
await browser.close()
process.exit(report.passed ? 0 : 1)