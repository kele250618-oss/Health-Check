// APP-01 一期：强制首次改密页截图（需将 student_a 的 users.must_change_password 临时置 1，运行后恢复 0）
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.GALLERY_BASE || 'http://127.0.0.1:5180/'
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs/evidence/app-01-mobile-gallery-20261230')
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  const inputs = page.locator('uni-input input')
  await inputs.nth(0).fill('student_a')
  await inputs.nth(1).fill('Demo@1234')
  await page.locator('uni-button.login-submit').click()
  await page.waitForFunction(() => (document.body.innerText || '').includes('修改初始密码'), null, { timeout: 15000 })
  await page.waitForTimeout(900)
  const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ').trim()
  await page.screenshot({ path: resolve(OUT, '11-force-password-390.png') })
  const result = { url: page.url(), overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), excerpt: text.slice(0, 260), errors }
  writeFileSync(resolve(OUT, 'force-password-result.json'), JSON.stringify(result, null, 2))
  console.log('FORCED_OK', result.url, 'overflow=', result.overflow, 'errors=', errors.length)
  await ctx.close()
} finally {
  await browser.close()
}
