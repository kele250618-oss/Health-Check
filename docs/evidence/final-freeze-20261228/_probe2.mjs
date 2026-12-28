import { createRequire } from 'node:module'
const require = createRequire('C:/Users/ASUS/Desktop/Health Check/tests/e2e/package.json')
const { chromium } = require('playwright-core')
const BASE = 'http://127.0.0.1:5173'
const EXEC = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const browser = await chromium.launch({ executablePath: EXEC, headless: true, args: ['--no-sandbox'] })
const out = {}
async function login(page, name) {
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' })
  await page.locator('input[autocomplete="username"]').fill(name)
  await page.locator('input[autocomplete="current-password"]').fill('Demo@1234')
  await page.locator('.login-submit').click()
  await page.waitForURL((u) => u.pathname !== '/login', { timeout: 15000 })
  await page.waitForTimeout(500)
}
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  await login(page, 'teacher1')
  out.batches = []
  for (const id of [1, 2]) {
    await page.goto(`${BASE}/teacher/batches/${id}`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1300)
    const tabs = await page.locator('.el-tabs__item').allInnerTexts().catch(() => [])
    let rowInfo = []
    if (tabs.some((t) => t.includes('免测'))) {
      await page.locator('.el-tabs__item', { hasText: '免测' }).first().click()
      await page.waitForTimeout(700)
      rowInfo = await page.locator('.el-table__row').evaluateAll((rows) => rows.map((r) => r.innerText.replace(/\s+/g, ' ').slice(0, 160)))
      const rejectBtn = page.locator('.el-table__row button', { hasText: '驳回' }).first()
      if (await rejectBtn.count()) {
        await rejectBtn.click()
        await page.waitForTimeout(500)
        const dlg = page.locator('.el-dialog:visible').last()
        out.reviewDialog = {
          title: await dlg.locator('.el-dialog__title').innerText().catch(() => ''),
          hasTarget: await dlg.locator('.review-target').count(),
          targetHtml: (await dlg.locator('.review-target').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300),
          style: await dlg.locator('.review-target > div').first().evaluate((el) => ({ flexWrap: getComputedStyle(el).flexWrap, w: el.clientWidth, sw: el.scrollWidth })).catch(() => null),
        }
        await page.keyboard.press('Escape')
        await page.waitForTimeout(300)
      }
    }
    out.batches.push({ id, path: new URL(page.url()).pathname, tabs, rows: rowInfo })
  }
  await ctx.close()
}
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  await login(page, 'student_a')
  await page.waitForTimeout(500)
  const bell = page.locator('.topbar__bell')
  await bell.focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(600)
  out.bell = await page.evaluate(() => ({
    panelVisible: !!document.querySelector('.notice-panel-dialog'),
    active: document.activeElement?.className + '|' + document.activeElement?.getAttribute('aria-label') + '|' + document.activeElement?.innerText?.slice(0, 30),
  }))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  out.bellAfterEsc = await page.evaluate(() => ({
    panelVisible: !!document.querySelector('.notice-panel-dialog'),
    active: document.activeElement?.className + '|' + document.activeElement?.getAttribute('aria-label'),
  }))
  const trigger = page.locator('.topbar__account-trigger')
  await trigger.focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  out.menu = await page.evaluate(() => ({
    open: !!document.querySelector('#account-menu'),
    active: document.activeElement?.className + '|' + document.activeElement?.innerText?.slice(0, 30),
  }))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  out.menuAfterEsc = await page.evaluate(() => ({
    open: !!document.querySelector('#account-menu'),
    active: document.activeElement?.className + '|' + document.activeElement?.getAttribute('aria-label'),
  }))
  await ctx.close()
}
console.log(JSON.stringify(out, null, 2))
await browser.close()
