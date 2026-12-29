import { chromium } from 'playwright-core'
import { writeFileSync, mkdirSync } from 'node:fs'
const EXEC = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const BASE = 'http://127.0.0.1:5173'
const OUT = 'C:/Users/ASUS/Desktop/Health Check/docs/evidence/ui-check-20261230'
mkdirSync(`${OUT}/public`, { recursive: true })
const browser = await chromium.launch({ executablePath: EXEC, headless: true })

const report = { issues: [], shots: [], accounts: {} }

async function inspect(page, label) {
  const m = await page.evaluate(() => {
    const de = document.documentElement
    const clipped = []
    for (const el of document.querySelectorAll('main *, .register-page *, .reset-page *, .login *')) {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') continue
      const r = el.getBoundingClientRect()
      if (r.width < 5 || r.height < 5) continue
      if (el.closest('.el-popper, .el-overlay')) continue
      const hasText = Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent.trim())
      if (!hasText) continue
      if ((['hidden','clip'].includes(cs.overflowX) || cs.textOverflow === 'ellipsis') && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) {
        clipped.push({ cls: (el.className?.toString()||'').slice(0,60), text: el.textContent.trim().replace(/\s+/g,' ').slice(0,80), sw: el.scrollWidth, cw: el.clientWidth })
      }
      if (clipped.length > 10) break
    }
    return { title: document.title, h1: document.querySelector('h1')?.textContent?.trim(), sw: de.scrollWidth, iw: innerWidth, sh: Math.round(de.scrollHeight), clipped, bodyText: document.body.innerText.slice(0, 200) }
  })
  if (m.sw > m.iw + 1) report.issues.push({ label, issue: 'h-overflow', ...m })
  if (m.clipped.length) report.issues.push({ label, issue: 'clipped', clipped: m.clipped })
  return m
}

for (const mode of ['light', 'dark']) {
  for (const vp of [{ w: 1440, h: 900 }, { w: 390, h: 844 }]) {
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, locale: 'zh-CN' })
    if (mode === 'dark') await ctx.addInitScript(() => localStorage.setItem('hc.theme', 'dark'))
    const page = await ctx.newPage()
    const errors = []
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text().slice(0, 200)) })
    page.on('pageerror', (e) => errors.push('pageerror:' + String(e).slice(0, 200)))
    for (const [path, name] of [['/login', 'login'], ['/register', 'register'], ['/forgot-password', 'forgot'], ['/forgot-password?role=student', 'forgot-student'], ['/forbidden', 'forbidden'], ['/not-exist-xyz', 'notfound']]) {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' }).catch((e) => errors.push('goto:' + e.message.slice(0, 100)))
      await page.waitForTimeout(450)
      errors.length = 0 // reset per route
      const label = `${mode}-${vp.w}-${name}`
      const m = await inspect(page, label)
      if (errors.length) report.issues.push({ label, issue: 'console', errors: [...errors] })
      const shot = `${OUT}/public/${label}.png`
      await page.screenshot({ path: shot })
      report.shots.push(shot)
      console.log(label, JSON.stringify({ title: m.title, h1: m.h1, sw: m.sw, iw: m.iw, sh: m.sh, clipped: m.clipped.length, errors: errors.length }))
      errors.length = 0
    }
    await ctx.close()
  }
}

// Register temp accounts via real UI at 1440 light
{
  const suffix = Date.now().toString(36).slice(-5)
  const accounts = [
    { login: `audit_gen_${suffix}`, display: '巡检普通用户', role: 'GENERAL_USER', email: `audit_gen_${suffix}@example.com`, password: 'Audit@12345' },
    { login: `audit_aca_${suffix}`, display: '巡检院系教务', role: 'ACADEMIC_AFFAIRS', email: `audit_aca_${suffix}@example.com`, password: 'Audit@12345' },
  ]
  for (const acc of accounts) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
    const page = await ctx.newPage()
    const errors = []
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text().slice(0, 200)) })
    page.on('pageerror', (e) => errors.push('pageerror:' + String(e).slice(0, 200)))
    await page.goto(`${BASE}/register`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(400)
    await page.fill('input[name=login]', acc.login)
    await page.fill('input[name=displayName]', acc.display)
    await page.selectOption('select[name=role]', acc.role)
    await page.waitForTimeout(150)
    await page.fill('input[name=email]', acc.email)
    await page.fill('input[name=password]', acc.password)
    await page.fill('input[name=confirmPassword]', acc.password)
    await page.locator('button.register-submit').click()
    await page.waitForTimeout(900)
    const url = page.url()
    const msg = await page.evaluate(() => ({ text: document.body.innerText.slice(0, 600), alert: document.querySelector('.el-message')?.textContent || '' }))
    console.log('REGISTER', acc.login, url, JSON.stringify(msg).slice(0, 400))
    await page.screenshot({ path: `${OUT}/public/register-result-${acc.role}.png` })
    report.accounts[acc.role] = { ...acc, url, registered: url.includes('registered=1') }
    if (!url.includes('registered=1')) report.issues.push({ label: `register-${acc.role}`, issue: 'register-failed', url, msg })
    if (errors.length) report.issues.push({ label: `register-${acc.role}`, issue: 'console', errors })
    await ctx.close()
  }
}

// Forgot password UI flow for temp general account (request only, no reset)
{
  const acc = report.accounts.GENERAL_USER
  if (acc) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
    const page = await ctx.newPage()
    const errors = []
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text().slice(0, 200)) })
    page.on('pageerror', (e) => errors.push('pageerror:' + String(e).slice(0, 200)))
    await page.goto(`${BASE}/forgot-password`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(400)
    await page.fill('input[name=identifier]', acc.email)
    await page.locator('button.reset-submit').click()
    await page.waitForTimeout(900)
    const step2 = await page.evaluate(() => ({ text: document.body.innerText.slice(0, 500), codeInput: !!document.querySelector('input[name=code]'), error: document.querySelector('.reset-error')?.textContent || '', info: document.querySelector('.reset-info')?.textContent || '' }))
    console.log('FORGOT request', JSON.stringify(step2).slice(0, 500))
    await page.screenshot({ path: `${OUT}/public/forgot-step2.png` })
    if (!step2.codeInput) report.issues.push({ label: 'forgot-request', issue: 'no-step2', step2 })
    if (errors.length) report.issues.push({ label: 'forgot-request', issue: 'console', errors })
    await ctx.close()
  }
}

// Login page validations & demo login test
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(400)
  await page.locator('.login-submit').click()
  await page.waitForTimeout(400)
  const emptyMsg = await page.evaluate(() => ({ err: document.querySelector('.login-alert')?.textContent || '', items: Array.from(document.querySelectorAll('.el-form-item__error')).map(e => e.textContent) }))
  console.log('LOGIN empty', JSON.stringify(emptyMsg))
  await page.locator('.account', { hasText: 'admin' }).first().click()
  await page.waitForTimeout(200)
  await page.locator('.login-submit').click()
  await page.waitForTimeout(1000)
  console.log('LOGIN demo card ->', page.url())
  if (!page.url().includes('/admin')) report.issues.push({ label: 'login-demo', issue: 'not-admin', url: page.url() })
  await ctx.close()
}

writeFileSync(`${OUT}/public-report.json`, JSON.stringify(report, null, 2))
console.log('ISSUES', JSON.stringify(report.issues, null, 2))
await browser.close()
