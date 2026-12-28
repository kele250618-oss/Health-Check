import { createRequire } from 'node:module'
const require = createRequire('C:/Users/ASUS/Desktop/Health Check/tests/e2e/package.json')
const { chromium } = require('playwright-core')
const BASE = 'http://127.0.0.1:5173'
const EXEC = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const browser = await chromium.launch({ executablePath: EXEC, headless: true, args: ['--no-sandbox'] })
const out = { edge: browser.version() }

async function login(page, loginName) {
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' })
  await page.locator('input[autocomplete="username"]').fill(loginName)
  await page.locator('input[autocomplete="current-password"]').fill('Demo@1234')
  await page.locator('.login-submit').click()
  await page.waitForURL((u) => u.pathname !== '/login', { timeout: 15000 })
  await page.waitForTimeout(600)
}

// Admin
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  await login(page, 'admin')
  out.adminPath = new URL(page.url()).pathname
  await page.goto(BASE + '/admin/ext/model-console', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1600)
  out.modelConsole = await page.evaluate(() => {
    const cells = [...document.querySelectorAll('.cell-main')]
    const rows = [...document.querySelectorAll('.el-table__row')]
    const firstTd = document.querySelector('.el-table__row td')
    const table = document.querySelector('.el-table')
    return {
      h1: document.querySelector('h1')?.innerText,
      rows: rows.length,
      cells: cells.length,
      cellTexts: cells.map((c) => c.innerText.replace(/\s+/g, ' ').slice(0, 120)).slice(0, 12),
      cellStyle: cells[0] ? { whiteSpace: getComputedStyle(cells[0]).whiteSpace, overflowWrap: getComputedStyle(cells[0]).overflowWrap, w: cells[0].clientWidth, sw: cells[0].scrollWidth } : null,
      tdBg: firstTd ? getComputedStyle(firstTd).backgroundColor : null,
      trBg: rows[0] ? getComputedStyle(rows[0]).backgroundColor : null,
      tableVar: table ? getComputedStyle(table).getPropertyValue('--el-table-tr-bg-color') : null,
      pageOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    }
  })
  await page.goto(BASE + '/admin/growth/templates', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1200)
  out.adminTemplates = await page.evaluate(() => ({
    h1: document.querySelector('h1')?.innerText,
    buttons: [...document.querySelectorAll('button')].map((b) => b.innerText.trim()).filter(Boolean).slice(0, 12),
    rows: document.querySelectorAll('.el-table__row').length,
  }))
  const createBtn = page.locator('button', { hasText: '新建模板' }).first()
  out.adminTemplates.hasCreate = (await createBtn.count()) > 0
  if (out.adminTemplates.hasCreate) {
    await createBtn.click()
    await page.waitForTimeout(600)
    out.adminTemplates.dialog = await page.evaluate(() => {
      const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => getComputedStyle(d).display !== 'none')
      if (!dlg) return null
      return {
        title: dlg.querySelector('.el-dialog__title')?.innerText,
        rows: [...dlg.querySelectorAll('.tpl-form__row')].map((r) => ({ w: r.clientWidth, sw: r.scrollWidth, children: [...r.children].map((c) => ({ w: c.clientWidth, sw: c.scrollWidth })) })),
        dialogW: dlg.clientWidth,
      }
    })
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)
  }
  await ctx.close()
}

// Teacher
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  await login(page, 'teacher1')
  out.teacherPath = new URL(page.url()).pathname
  await page.waitForTimeout(700)
  out.teacherHome = await page.evaluate(() => ({
    h1: document.querySelector('h1')?.innerText,
    links: [...document.querySelectorAll('a[href*="/teacher/batches/"]')].map((a) => a.getAttribute('href')),
    text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 500),
  }))
  const batches = [...new Set(out.teacherHome.links || [])]
  out.teacherBatches = []
  for (const href of batches.slice(0, 4)) {
    await page.goto(BASE + href, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1200)
    out.teacherBatches.push({
      href,
      path: new URL(page.url()).pathname,
      h1: await page.locator('h1').first().innerText().catch(() => ''),
      tabs: await page.locator('.el-tabs__item').allInnerTexts().catch(() => []),
      buttons: (await page.locator('button:visible').allInnerTexts().catch(() => [])).map((t) => t.trim()).filter(Boolean).slice(0, 25),
      bodySnippet: (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 300),
    })
  }
  await ctx.close()
}

// Student
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  await login(page, 'student_a')
  out.studentPath = new URL(page.url()).pathname
  await page.goto(BASE + '/student/growth/plan', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1600)
  out.studentPlan = await page.evaluate(async () => {
    const j = async (u) => {
      try {
        const r = await fetch(u, { credentials: 'include' })
        const t = await r.text()
        return { status: r.status, body: t ? JSON.parse(t) : null }
      } catch (e) {
        return { status: 0, error: String(e) }
      }
    }
    const plan = await j('/api/v1/growth/me/plans/current')
    const consents = await j('/api/v1/growth/me/consents')
    const buttons = [...document.querySelectorAll('button')].map((b) => b.innerText.trim()).filter(Boolean).slice(0, 30)
    return {
      h1: document.querySelector('h1')?.innerText,
      text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 700),
      buttons,
      planStatus: plan.status,
      plan: plan.body ? { id: plan.body.id, status: plan.body.status, sessions: (plan.body.sessions || []).map((s) => ({ id: s.id, name: s.name, status: s.status, alternatives: (s.alternatives || []).map((a) => a.code) })) } : plan,
      consentsStatus: consents.status,
      consents: consents.body ? consents.body.map((c) => ({ purpose: c.purpose, status: c.status })) : consents,
    }
  })
  await ctx.close()
}
console.log(JSON.stringify(out, null, 2))
await browser.close()
