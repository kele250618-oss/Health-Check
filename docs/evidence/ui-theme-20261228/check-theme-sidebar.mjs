import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'

const root = 'C:/Users/ASUS/Desktop/Health Check'
const require = createRequire(path.join(root, 'tests/e2e/package.json'))
const { chromium } = require('playwright-core')
const outDir = path.join(root, '.runtime/ui-theme-verify')
fs.mkdirSync(outDir, { recursive: true })
const base = 'http://127.0.0.1:5173'
const results = {}
const errors = []

const browser = await chromium.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
  args: ['--no-sandbox'],
})

async function newPage(context, label) {
  const page = await context.newPage()
  page.on('pageerror', (e) => errors.push(`${label}: pageerror ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource: the server responded with a status of (401|403|409)/.test(m.text())) {
      errors.push(`${label}: console ${m.text().slice(0, 180)}`)
    }
  })
  return page
}

async function login(page, name) {
  await page.goto(base + '/login', { waitUntil: 'networkidle' })
  await page.locator('.account', { hasText: name }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(600)
}

async function styleOf(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel)
    if (!el) return null
    const cs = getComputedStyle(el)
    return {
      bg: cs.backgroundColor,
      color: cs.color,
      borderRadius: cs.borderRadius,
      borderRight: `${cs.borderRightWidth} ${cs.borderRightColor}`,
      borderBottom: `${cs.borderBottomWidth} ${cs.borderBottomColor}`,
      height: cs.height,
      width: cs.width,
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      paddingLeft: cs.paddingLeft,
      overflowX: el.scrollWidth - el.clientWidth,
    }
  }, selector)
}

async function whiteBlocks(page) {
  return page.evaluate(() => {
    const out = []
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') continue
      const r = el.getBoundingClientRect()
      if (r.width < 12 || r.height < 12) continue
      const bg = cs.backgroundColor
      if (!['rgb(255, 255, 255)', 'rgba(255, 255, 255, 1)'].includes(bg)) continue
      if (['IMG', 'CANVAS', 'SVG', 'svg', 'path'].includes(el.tagName)) continue
      out.push({
        tag: el.tagName,
        cls: (el.className && typeof el.className === 'string' ? el.className : '').slice(0, 80),
        w: Math.round(r.width),
        h: Math.round(r.height),
      })
      if (out.length >= 15) break
    }
    return out
  })
}

async function sidebarSnapshot(page) {
  return page.evaluate(() => {
    const $ = (sel) => document.querySelector(sel)
    const cs = (sel) => {
      const el = $(sel)
      if (!el) return null
      const s = getComputedStyle(el)
      return {
        bg: s.backgroundColor,
        color: s.color,
        radius: s.borderRadius,
        height: s.height,
        fontSize: s.fontSize,
        fontWeight: s.fontWeight,
        paddingLeft: s.paddingLeft,
        before: getComputedStyle(el, '::before').content,
      }
    }
    const sidebar = $('.sidebar')
    const active = $('.menu-item--active')
    const child = $('.menu-item--child')
    const groupItems = $('.menu-group__items')
    const guide = groupItems ? getComputedStyle(groupItems, '::before') : null
    const logo = $('.brand')
    const themeBtn = $('.topbar__theme')
    const bell = $('.topbar__bell')
    const rightButtons = [...document.querySelectorAll('.topbar__right > button, .topbar__right > .feature-search')].map((el) => el.className)
    return {
      bg: sidebar ? getComputedStyle(sidebar).backgroundColor : null,
      borderRight: sidebar ? `${getComputedStyle(sidebar).borderRightWidth} ${getComputedStyle(sidebar).borderRightColor}` : null,
      activeBg: active ? getComputedStyle(active).backgroundColor : null,
      activeWeight: active ? getComputedStyle(active).fontWeight : null,
      activeRadius: active ? getComputedStyle(active).borderRadius : null,
      activeBefore: active ? getComputedStyle(active, '::before').content : null,
      groupHeader: cs('.menu-group__header'),
      topItem: cs('.menu-item--top'),
      childItem: cs('.menu-item--child'),
      topIcon: cs('.menu-item--top .menu-item__icon'),
      childIcon: cs('.menu-item--child .menu-item__icon'),
      guide: guide ? { content: guide.content, width: guide.width, left: guide.left, bg: guide.backgroundColor } : null,
      badge: cs('.menu-item__badge'),
      role: cs('.sidebar__role'),
      dividerCount: document.querySelectorAll('.sidebar__divider').length,
      groupTitles: [...document.querySelectorAll('.menu-group__title')].map((el) => el.textContent?.trim()),
      expanded: [...document.querySelectorAll('.menu-group__header')].map((el) => el.getAttribute('aria-expanded')),
      topLabels: [...document.querySelectorAll('.menu-item--top .menu-item__label')].map((el) => el.textContent?.trim()),
      activeLabels: [...document.querySelectorAll('.menu-item--active .menu-item__label')].map((el) => el.textContent?.trim()),
      logoClass: logo?.className || '',
      themeBeforeBell: !!(themeBtn && bell && (themeBtn.compareDocumentPosition(bell) & Node.DOCUMENT_POSITION_FOLLOWING)),
      themeSize: themeBtn ? { w: getComputedStyle(themeBtn).width, h: getComputedStyle(themeBtn).height, radius: getComputedStyle(themeBtn).borderRadius } : null,
      rightButtons,
      htmlClass: document.documentElement.className,
      themeColor: document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
      pageBg: getComputedStyle(document.body).backgroundColor,
      cardBg: getComputedStyle(document.querySelector('.hc-card') || document.body).backgroundColor,
      shellOverflow: document.documentElement.scrollWidth - window.innerWidth,
    }
  })
}

try {
  // ---------- A. Admin light + dark + collapse + system mode ----------
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light', locale: 'zh-CN' })
  const admin = await newPage(adminCtx, 'admin')
  await admin.goto(base + '/login', { waitUntil: 'networkidle' })
  await admin.evaluate(() => localStorage.clear())
  await admin.reload({ waitUntil: 'networkidle' })
  results.loginLight = {
    htmlClass: await admin.evaluate(() => document.documentElement.className),
    pageBg: await admin.evaluate(() => getComputedStyle(document.body).backgroundColor),
    themeColor: await admin.evaluate(() => document.querySelector('meta[name="theme-color"]')?.getAttribute('content')),
  }
  await login(admin, 'admin')
  // 进入分组子路由并展开另一个分组，验证激活胶囊、子项引导线、徽章
  await admin.locator('.menu-group__header', { hasText: '基础与权限' }).click()
  await admin.waitForTimeout(250)
  await admin.locator('.sidebar a[href="/admin/users"]').click()
  await admin.waitForURL((u) => u.pathname === '/admin/users', { timeout: 12000 })
  await admin.waitForLoadState('networkidle')
  await admin.waitForTimeout(600)
  await admin.locator('.menu-group__header', { hasText: '教学视角' }).click()
  await admin.waitForTimeout(260)
  const light = await sidebarSnapshot(admin)
  results.adminLight = light
  results.adminLightWhiteBlocks = await whiteBlocks(admin)
  await admin.screenshot({ path: path.join(outDir, 'admin-light-1440.png'), fullPage: false })

  // 收起当前激活分组应显示主色圆点；再次点击恢复展开
  await admin.locator('.menu-group__header', { hasText: '基础与权限' }).click()
  await admin.waitForTimeout(260)
  results.groupDot = await admin.evaluate(() => ({
    activeHeader: document.querySelector('.menu-group__header--active')?.textContent?.trim() || '',
    dot: !!document.querySelector('.menu-group__active'),
    expanded: [...document.querySelectorAll('.menu-group__header')].map((el) => el.getAttribute('aria-expanded')),
    stored: JSON.parse(localStorage.getItem('hc.sidebar.groups.ADMIN') || '{}'),
  }))
  await admin.locator('.menu-group__header', { hasText: '基础与权限' }).click()
  await admin.waitForTimeout(260)
  results.groupDotAfterExpand = await admin.evaluate(() => ({
    dot: !!document.querySelector('.menu-group__active'),
    expanded: [...document.querySelectorAll('.menu-group__header')].map((el) => el.getAttribute('aria-expanded')),
  }))

  // desktop collapsed rail
  await admin.locator('.topbar__collapse').click()
  await admin.waitForTimeout(450)
  results.collapsed = await admin.evaluate(() => ({
    shellCollapsed: document.querySelector('.shell')?.classList.contains('shell--collapsed'),
    groupCount: document.querySelectorAll('.menu-group').length,
    headerCount: document.querySelectorAll('.menu-group__header').length,
    itemCount: document.querySelectorAll('.menu-item').length,
    labelsHidden: [...document.querySelectorAll('.menu-item__label')].every((el) => getComputedStyle(el).opacity === '0'),
    dividersDisplay: [...document.querySelectorAll('.sidebar__divider')].map((el) => getComputedStyle(el).display),
    sidebarWidth: getComputedStyle(document.querySelector('.sidebar')).width,
  }))
  await admin.locator('.menu-item').first().hover()
  await admin.waitForTimeout(400)
  results.collapsedTooltip = await admin.locator('.el-popper:visible').first().innerText().catch(() => '')
  await admin.screenshot({ path: path.join(outDir, 'admin-collapsed-1440.png'), fullPage: false })
  await admin.locator('.topbar__collapse').click()
  await admin.waitForTimeout(450)

  // theme toggle to dark
  await admin.locator('.topbar__theme').click()
  await admin.waitForTimeout(450)
  results.adminDark = {
    ...(await sidebarSnapshot(admin)),
    whiteBlocks: await whiteBlocks(admin),
  }
  results.adminDark.before = await admin.evaluate(() => ({ htmlClass: document.documentElement.className, stored: localStorage.getItem('hc.theme') }))
  await admin.screenshot({ path: path.join(outDir, 'admin-dark-1440.png'), fullPage: false })

  // reload: dark should be applied before app module runs
  await admin.reload({ waitUntil: 'domcontentloaded' })
  results.reloadDark = await admin.evaluate(() => ({
    htmlClass: document.documentElement.className,
    theme: document.documentElement.dataset.theme,
    colorScheme: document.documentElement.style.colorScheme,
    themeColor: document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
    bodyBg: getComputedStyle(document.body).backgroundColor,
    stored: localStorage.getItem('hc.theme'),
  }))
  await admin.waitForLoadState('networkidle')
  await admin.waitForTimeout(600)

  // dark notification panel
  await admin.locator('.topbar__bell').click()
  await admin.waitForTimeout(600)
  results.notificationDark = await admin.evaluate(() => {
    const el = document.querySelector('.notice-panel-dialog')
    if (!el) return null
    const cs = getComputedStyle(el)
    return { bg: cs.backgroundColor, color: cs.color, radius: cs.borderRadius, white: [] }
  })
  await admin.screenshot({ path: path.join(outDir, 'admin-notification-dark.png'), fullPage: false })
  await admin.keyboard.press('Escape')
  await admin.waitForTimeout(300)

  // dark admin users table + dialog
  await admin.goto(base + '/admin/users', { waitUntil: 'networkidle' })
  await admin.waitForTimeout(600)
  results.adminUsersDark = await admin.evaluate(() => {
    const row = document.querySelector('.el-table__body tr')
    const th = document.querySelector('.el-table__header th')
    const card = document.querySelector('.hc-card')
    return {
      rowBg: row ? getComputedStyle(row).backgroundColor : null,
      thBg: th ? getComputedStyle(th).backgroundColor : null,
      cardBg: card ? getComputedStyle(card).backgroundColor : null,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    }
  })
  results.adminUsersWhiteBlocks = await whiteBlocks(admin)
  await admin.getByRole('button', { name: '新建账号' }).click()
  await admin.waitForTimeout(500)
  results.dialogDark = await admin.evaluate(() => {
    const el = document.querySelector('.el-dialog')
    if (!el) return null
    const cs = getComputedStyle(el)
    return { bg: cs.backgroundColor, radius: cs.borderRadius, color: cs.color }
  })
  await admin.screenshot({ path: path.join(outDir, 'admin-users-dialog-dark.png'), fullPage: false })
  await admin.keyboard.press('Escape')
  await admin.waitForTimeout(350)

  // dark analytics chart
  await admin.goto(base + '/admin/analytics', { waitUntil: 'networkidle' })
  await admin.waitForTimeout(1300)
  results.adminAnalyticsDark = await admin.evaluate(() => {
    const echarts = [...document.querySelectorAll('.echart')].length
    const card = document.querySelector('.hc-card')
    return {
      echarts,
      cardBg: card ? getComputedStyle(card).backgroundColor : null,
      chartSurface: getComputedStyle(document.documentElement).getPropertyValue('--chart-surface').trim(),
      chartGrid: getComputedStyle(document.documentElement).getPropertyValue('--chart-grid').trim(),
      chartAxis: getComputedStyle(document.documentElement).getPropertyValue('--chart-axis').trim(),
      whiteBlocks: 0,
    }
  })
  results.adminAnalyticsWhiteBlocks = await whiteBlocks(admin)
  await admin.screenshot({ path: path.join(outDir, 'admin-analytics-dark.png'), fullPage: false })

  // appearance: follow system; emulate dark/light
  await admin.locator('.topbar__account-trigger').click()
  await admin.waitForTimeout(250)
  await admin.locator('.account-menu__appearance-option', { hasText: '跟随系统' }).click()
  await admin.waitForTimeout(250)
  await admin.keyboard.press('Escape')
  await admin.emulateMedia({ colorScheme: 'dark' })
  await admin.waitForTimeout(450)
  results.systemMode = {
    afterDark: await admin.evaluate(() => ({
      htmlClass: document.documentElement.className,
      stored: localStorage.getItem('hc.theme'),
      themeColor: document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
    })),
  }
  await admin.emulateMedia({ colorScheme: 'light' })
  await admin.waitForTimeout(450)
  results.systemMode.afterLight = await admin.evaluate(() => ({
    htmlClass: document.documentElement.className,
    stored: localStorage.getItem('hc.theme'),
    themeColor: document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
  }))
  await adminCtx.close()

  // ---------- B. Student dark + groups + venues ----------
  const studentCtx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'dark', locale: 'zh-CN' })
  const student = await newPage(studentCtx, 'student')
  await login(student, 'student_a')
  await student.goto(base + '/student/growth', { waitUntil: 'networkidle' })
  await student.waitForTimeout(700)
  results.student = await sidebarSnapshot(student)
  results.studentWhiteBlocks = await whiteBlocks(student)
  await student.screenshot({ path: path.join(outDir, 'student-dark-growth.png'), fullPage: false })
  await student.locator('.menu-group__header', { hasText: '健康指导' }).click()
  await student.waitForTimeout(300)
  await student.locator('.sidebar a[href="/student/ext/venues"]').click()
  await student.waitForURL((u) => u.pathname === '/student/ext/venues', { timeout: 12000 })
  await student.waitForLoadState('networkidle')
  await student.waitForTimeout(900)
  results.studentVenuesDark = {
    overflow: await student.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    whiteBlocks: await whiteBlocks(student),
    placeholderStyles: await student.evaluate(() => [...document.querySelectorAll('.venue-image, .venue-image__placeholder')].slice(0, 3).map((el) => ({ cls: el.className, bg: getComputedStyle(el).backgroundColor }))),
  }
  await student.screenshot({ path: path.join(outDir, 'student-dark-venues.png'), fullPage: false })
  await studentCtx.close()

  // ---------- C. Teacher light + groups ----------
  const teacherCtx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light', locale: 'zh-CN' })
  const teacher = await newPage(teacherCtx, 'teacher')
  await login(teacher, 'teacher1')
  await teacher.goto(base + '/teacher/growth/adjustments', { waitUntil: 'networkidle' })
  await teacher.waitForTimeout(700)
  results.teacher = await sidebarSnapshot(teacher)
  await teacher.screenshot({ path: path.join(outDir, 'teacher-light-adjustments.png'), fullPage: false })
  await teacherCtx.close()

  // ---------- D. Mobile 390 admin ----------
  const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light', locale: 'zh-CN' })
  const mobile = await newPage(mobileCtx, 'mobile')
  await login(mobile, 'admin')
  results.mobileBefore = await mobile.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    themeVisible: !!document.querySelector('.topbar__theme') && getComputedStyle(document.querySelector('.topbar__theme')).display !== 'none',
    menuVisible: !!document.querySelector('.topbar__menu') && getComputedStyle(document.querySelector('.topbar__menu')).display !== 'none',
    sidebarTransform: getComputedStyle(document.querySelector('.sidebar')).transform,
  }))
  await mobile.locator('.topbar__menu').click()
  await mobile.waitForTimeout(450)
  results.mobileOpen = await mobile.evaluate(() => ({
    sidebarOpen: document.querySelector('.sidebar')?.classList.contains('sidebar--open'),
    expanded: [...document.querySelectorAll('.menu-group__header')].map((el) => el.getAttribute('aria-expanded')),
    groupTitles: [...document.querySelectorAll('.menu-group__title')].map((el) => el.textContent?.trim()),
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  }))
  await mobile.screenshot({ path: path.join(outDir, 'mobile-light-menu.png'), fullPage: false })
  await mobile.keyboard.press('Escape')
  await mobile.waitForTimeout(300)
  await mobile.locator('.topbar__theme').click()
  await mobile.waitForTimeout(400)
  results.mobileDark = await mobile.evaluate(() => ({
    htmlClass: document.documentElement.className,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    pageBg: getComputedStyle(document.body).backgroundColor,
  }))
  await mobile.screenshot({ path: path.join(outDir, 'mobile-dark-home.png'), fullPage: false })
  await mobileCtx.close()
} catch (error) {
  results.scriptError = String(error?.stack || error)
}

results.pageErrors = errors
fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(results, null, 2))
console.log(JSON.stringify(results, null, 2))
await browser.close()
