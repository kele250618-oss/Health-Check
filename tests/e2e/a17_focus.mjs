// Run against the isolated A17 demo only. Never download the export.
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const base = 'http://127.0.0.1:5178'
const dir = 'docs/evidence/a17-fix-after/'
const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  await page.goto(base + '/login')
  await page.locator('input:visible').first().fill('admin')
  await page.locator('input[type=password]').fill(process.env.A17_DEMO_PASSWORD)
  await page.getByRole('button', { name: /登录系统/ }).click()
  await page.waitForURL(base + '/admin**')
  await page.goto(base + '/admin/overview')
  const trigger = page.getByRole('button', { name: /导出 CSV/ }).first()
  await trigger.waitFor()
  await page.locator('.skip-main').focus()
  await page.keyboard.press('Enter')
  await page.waitForSelector('main:focus')
  await trigger.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: /国标上报样例导出/ })
  await dialog.waitFor()
  await page.waitForSelector('[role=dialog]:focus-within')
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  await page.waitForFunction(el => document.activeElement === el, await trigger.elementHandle())
  await page.screenshot({ path: dir + 'screenshots/export-return.png' })
  const palette = await page.evaluate(() => [1,2,3,4].map(n =>
    getComputedStyle(document.documentElement).getPropertyValue('--chart-' + n).trim()))
  const contrast = palette.map(hex => {
    const [r,g,b] = hex.slice(1).match(/../g).map(v => parseInt(v,16)/255)
      .map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4)
    return 1.05/(.2126*r+.7152*g+.0722*b+.05)
  })
  assert(contrast.every(value => value >= 3))
  writeFileSync(dir + 'focus.json', JSON.stringify({skip:true, exportReturn:true, palette, contrast}, null, 2))
} finally {
  await browser.close()
}
