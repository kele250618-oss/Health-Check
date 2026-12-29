import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
const EXEC = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const BASE = 'http://127.0.0.1:5173'
const OUT = 'C:/Users/ASUS/Desktop/Health Check/docs/evidence/ui-check-20261230'
mkdirSync(`${OUT}/roles`, { recursive: true })

const ACCOUNTS = {
  admin: { login: 'admin', password: 'Demo@1234' },
  teacher: { login: 'teacher1', password: 'Demo@1234' },
  student: { login: 'student_a', password: 'Demo@1234' },
  general: { login: 'audit_gen_yl6i0', password: 'Audit@12345' },
  academic: { login: 'audit_aca_yl6i0', password: 'Audit@12345' },
}

async function login(page, acc) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.locator('input[autocomplete="username"]').fill(acc.login)
  await page.locator('input[autocomplete="current-password"]').fill(acc.password)
  await page.locator('.login-submit').click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 })
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(300)
}

const probe = () => {
  const de = document.documentElement
  const visible = (el) => {
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false
    const r = el.getBoundingClientRect()
    return r.width > 1 && r.height > 1
  }
  const clipped = []
  for (const el of document.querySelectorAll('main *, .sidebar *, .topbar *, .role-home *')) {
    if (!visible(el)) continue
    if (el.closest('.el-popper, .el-overlay, .el-drawer, .el-select-dropdown, .el-picker-panel')) continue
    const cs = getComputedStyle(el)
    if (['auto', 'scroll'].includes(cs.overflowX) || ['auto', 'scroll'].includes(cs.overflowY)) continue
    const hasText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim())
    if (!hasText) continue
    if ((['hidden', 'clip'].includes(cs.overflowX) || cs.textOverflow === 'ellipsis') && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) {
      clipped.push({ cls: el.className?.toString().slice(0, 60), text: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 80), sw: el.scrollWidth, cw: el.clientWidth })
    }
    if (clipped.length > 10) break
  }
  const scrollers = Array.from(document.querySelectorAll('main *')).filter((el) => {
    if (el.closest('.el-popper, .el-overlay')) return false
    const cs = getComputedStyle(el)
    return ['auto', 'scroll'].includes(cs.overflowX) && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 80
  }).slice(0, 8).map((el) => ({ cls: (el.className?.toString() || '').slice(0, 60), sw: el.scrollWidth, cw: el.clientWidth }))
  const white = []
  if (de.classList.contains('dark')) {
    for (const el of document.querySelectorAll('body *')) {
      if (!visible(el)) continue
      const r = el.getBoundingClientRect()
      if (r.width < 12 || r.height < 12 || r.bottom < 0 || r.top > innerHeight) continue
      const bg = getComputedStyle(el).backgroundColor
      const m = bg.match(/rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/)
      if (m && (m[4] === undefined || +m[4] > 0.5) && +m[1] >= 242 && +m[2] >= 242 && +m[3] >= 242) {
        white.push({ cls: el.className?.toString().slice(0, 50), tag: el.tagName, bg })
        if (white.length > 6) break
      }
    }
  }
  const alerts = Array.from(document.querySelectorAll('.state-panel--error, .el-alert--error, .form-error, .el-message--error, .error-state, [role=alert]'))
    .filter(visible).map((el) => el.textContent.trim().replace(/\s+/g, ' ').slice(0, 120)).slice(0, 5)
  return {
    title: document.title, h1: document.querySelector('h1')?.textContent?.trim() || document.querySelector('h2')?.textContent?.trim() || '',
    sw: de.scrollWidth, iw: innerWidth, sh: Math.round(Math.max(de.scrollHeight, document.body.scrollHeight)),
    clipped, scrollers, white, alerts, clock: Date.now(),
  }
}

const browser = await chromium.launch({ executablePath: EXEC, headless: true })
const report = { routes: [], issues: [] }

const ROLE_ROUTES = {
  admin: ['/admin', '/admin/analytics', '/admin/users', '/admin/classes', '/admin/items', '/admin/rules', '/admin/rules/new', '/admin/audit', '/admin/announcements', '/admin/overview', '/admin/growth/templates', '/admin/growth/canteen', '/admin/growth/foods', '/admin/ext/model-console', '/account', '/notifications', '/teacher', '/teacher/growth/class'],
  teacher: ['/teacher', '/teacher/growth/adjustments', '/teacher/growth/reviews', '/teacher/growth/class', '/teacher/growth/templates', '/teacher/ext/prescriptions', '/account', '/notifications'],
  student: ['/student', '/student/history', '/student/growth', '/student/growth/consents', '/student/growth/profile', '/student/growth/plan', '/student/growth/meals', '/student/growth/reviews', '/student/ext/report', '/student/ext/training', '/student/ext/nutrition', '/student/ext/venues', '/account', '/notifications'],
  general: ['/general', '/account', '/notifications'],
  academic: ['/academic-affairs', '/account', '/notifications'],
}

for (const [role, baseRoutes] of Object.entries(ROLE_ROUTES)) {
  const acc = ACCOUNTS[role]
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  let routeErrors = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') routeErrors.push({ kind: 'console', text: msg.text().slice(0, 180) })
  })
  page.on('pageerror', (e) => routeErrors.push({ kind: 'pageerror', text: String(e).slice(0, 180) }))
  page.on('response', (res) => {
    if (res.status() >= 400) routeErrors.push({ kind: 'http', status: res.status(), url: res.url().replace(BASE, '') })
  })
  try { await login(page, acc) } catch (e) { report.issues.push({ role, issue: 'login-failed', url: page.url(), err: String(e).slice(0, 150) }); await ctx.close(); continue }
  const routes = [...baseRoutes]
  if (role === 'admin') {
    const extra = await page.evaluate(async () => {
      const out = []
      const rules = await (await fetch('/api/v1/rule-sets')).json()
      if (Array.isArray(rules)) for (const r of rules.slice(0, 2)) out.push(`/admin/rules/${r.id}`)
      const batches = await (await fetch('/api/v1/batches')).json()
      if (Array.isArray(batches)) for (const b of batches.slice(0, 1)) out.push(`/teacher/batches/${b.id}`, `/teacher/batches/${b.id}/analytics`)
      const tests = await (await fetch('/api/v1/batches/2/tests')).json()
      if (Array.isArray(tests) && tests[0]) out.push(`/teacher/tests/${tests[0].id}`)
      return out
    })
    routes.push(...extra)
  }
  if (role === 'teacher') {
    const extra = await page.evaluate(async () => {
      const out = []
      const batches = await (await fetch('/api/v1/batches')).json()
      if (Array.isArray(batches)) for (const b of batches) out.push(`/teacher/batches/${b.id}`, `/teacher/batches/${b.id}/analytics`)
      const tests = await (await fetch('/api/v1/batches/2/tests')).json()
      if (Array.isArray(tests) && tests[0]) out.push(`/teacher/tests/${tests[0].id}`)
      return out
    })
    routes.push(...extra)
  }
  console.log('ROLE', role, 'routes', routes.length)

  for (const path of routes) {
    const entry = { role, path, states: [] }
    report.routes.push(entry)
    for (const [mode, width, height] of [['light', 1440, 900], ['light', 390, 844], ['dark', 1440, 900]]) {
      await page.setViewportSize({ width, height })
      if (mode === 'dark') {
        await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' }).catch(() => {})
        await page.evaluate(() => localStorage.setItem('hc.theme', 'dark'))
      } else {
        await page.evaluate(() => localStorage.setItem('hc.theme', 'light')).catch(() => {})
      }
      routeErrors = []
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle', timeout: 12000 }).catch(() => {})
      await page.waitForTimeout(500)
      const m = await page.evaluate(probe)
      const state = { mode, width, ...m, errors: [...routeErrors] }
      entry.states.push(state)
      if (m.sw > m.iw + 1) report.issues.push({ role, path, mode, width, issue: 'h-overflow', sw: m.sw, iw: m.iw })
      if (m.clipped.length) report.issues.push({ role, path, mode, width, issue: 'clipped', items: m.clipped.slice(0, 4) })
      if (m.white.length) report.issues.push({ role, path, mode, width, issue: 'white-in-dark', items: m.white.slice(0, 3) })
      if (m.alerts.length) report.issues.push({ role, path, mode, width, issue: 'visible-alert', items: m.alerts })
      const errs = routeErrors.filter(e => !(e.kind === 'http' && e.status === 401 && (e.url.includes('/auth/me') || e.url.includes('/auth/csrf'))))
      if (errs.length) report.issues.push({ role, path, mode, width, issue: 'errors', errors: errs.slice(0, 6) })
      if (mode === 'light' && width === 1440) {
        await page.screenshot({ path: `${OUT}/roles/${role}-${path.replace(/^\//, '').replaceAll('/', '_') || 'root'}.png` })
        // tab interactions
        const tabs = await page.locator('main .el-tabs__item:visible').allTextContents()
        for (let i = 0; i < tabs.length; i++) {
          const item = page.locator('main .el-tabs__item:visible').nth(i)
          if (!(await item.count())) continue
          try {
            await item.click({ timeout: 2500 })
            await page.waitForTimeout(350)
            const tm = await page.evaluate(probe)
            const terrs = routeErrors.filter(e => !(e.kind === 'http' && e.status === 401))
            if (tm.sw > tm.iw + 1) report.issues.push({ role, path, tab: tabs[i], issue: 'h-overflow', sw: tm.sw, iw: tm.iw })
            if (tm.clipped.length) report.issues.push({ role, path, tab: tabs[i], issue: 'clipped', items: tm.clipped.slice(0, 4) })
            if (terrs.length) report.issues.push({ role, path, tab: tabs[i], issue: 'errors', errors: terrs.slice(0, 4) })
            if (tm.alerts.length) report.issues.push({ role, path, tab: tabs[i], issue: 'visible-alert', items: tm.alerts })
          } catch (e) { report.issues.push({ role, path, tab: tabs[i], issue: 'tab-click-failed', err: String(e).slice(0, 100) }) }
        }
        routeErrors = []
      }
      routeErrors = []
    }
  }
  // role boundary checks at 1440 light
  const forbiddenPaths = {
    general: ['/student', '/teacher', '/admin/users', '/teacher/batches/2', '/admin'],
    academic: ['/student', '/teacher', '/admin/users', '/teacher/batches/2', '/admin'],
    student: ['/admin/users', '/teacher'],
    teacher: ['/admin/users'],
  }[role] || []
  await page.setViewportSize({ width: 1440, height: 900 })
  for (const fp of forbiddenPaths) {
    await page.goto(`${BASE}${fp}`, { waitUntil: 'networkidle', timeout: 10000 }).catch(() => {})
    await page.waitForTimeout(300)
    const loc = new URL(page.url())
    const ok = loc.pathname === '/forbidden'
    if (!ok) report.issues.push({ role, issue: 'role-boundary-failed', from: fp, landed: loc.pathname + loc.search })
  }
  await ctx.close()
}
writeFileSync(`${OUT}/roles-report.json`, JSON.stringify(report, null, 2))
console.log('TOTAL ROUTES', report.routes.length, 'ISSUES', report.issues.length)
console.log(JSON.stringify(report.issues.slice(0, 40), null, 2))
await browser.close()
