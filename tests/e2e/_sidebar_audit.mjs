// 侧栏巡检：登录后截取侧栏在各视口/主题/折叠态的状态，并输出关键几何信息
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = 'http://127.0.0.1:5173'
const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/sidebar-audit-20261228')
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})

async function login(page, loginName) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.locator('.account', { hasText: loginName }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname !== '/login')
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(500)
}

async function metrics(page) {
  return page.evaluate(() => {
    const q = (s) => document.querySelector(s)
    const rect = (el) => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), bottom: +r.bottom.toFixed(1), right: +r.right.toFixed(1) }
    }
    const sb = q('.sidebar')
    const nav = q('.sidebar__nav')
    const bottom = q('.sidebar__bottom')
    const role = q('.sidebar__role')
    const brand = q('.sidebar__brand')
    const items = Array.from(document.querySelectorAll('.menu-item')).map((el) => {
      const label = el.querySelector('.menu-item__label')
      const icon = el.querySelector('.menu-item__icon')
      const r = el.getBoundingClientRect()
      const lr = label?.getBoundingClientRect()
      const ir = icon?.getBoundingClientRect()
      return {
        t: (label?.textContent || el.textContent || '').trim(),
        h: +r.height.toFixed(1),
        scrollW: label ? label.scrollWidth : 0,
        clientW: label ? label.clientWidth : 0,
        labelX: lr ? +lr.x.toFixed(1) : null,
        iconX: ir ? +ir.x.toFixed(1) : null,
        labelOverflow: label ? label.scrollWidth > label.clientWidth + 0.5 : false,
        lineHeight: label ? getComputedStyle(label).lineHeight : null,
      }
    })
    const headers = Array.from(document.querySelectorAll('.menu-group__header')).map((el) => {
      const title = el.querySelector('.menu-group__title')
      const r = el.getBoundingClientRect()
      return {
        t: title?.textContent?.trim(),
        h: +r.height.toFixed(1),
        scrollW: title ? title.scrollWidth : 0,
        clientW: title ? title.clientWidth : 0,
      }
    })
    const cs = sb ? getComputedStyle(sb) : null
    const navCs = nav ? getComputedStyle(nav) : null
    const secTitle = q('.sidebar__section-title')
    const navChildren = nav ? Array.from(nav.children).map((el) => ({ cls: el.className, h: +el.getBoundingClientRect().height.toFixed(1) })) : []
    const bottomRect = bottom ? rect(bottom) : null
    return {
      viewport: { w: window.innerWidth, h: window.innerHeight },
      sidebar: rect(sb),
      sidebarOverflow: cs ? { y: cs.overflowY, x: cs.overflowX, height: cs.height } : null,
      brand: rect(brand),
      role: role ? { ...rect(role), bg: getComputedStyle(role).backgroundColor, radius: getComputedStyle(role).borderRadius } : null,
      sectionTitle: secTitle ? { ...rect(secTitle), maxH: getComputedStyle(secTitle).maxHeight } : null,
      nav: nav ? { ...rect(nav), scrollH: nav.scrollHeight, clientH: nav.clientHeight, scrollTop: nav.scrollTop, overflowY: navCs?.overflowY, padBottom: navCs?.paddingBottom } : null,
      bottom: bottom ? { ...bottomRect, display: getComputedStyle(bottom).display, position: getComputedStyle(bottom).position } : null,
      overlapWithBottom: bottomRect && nav ? Math.max(0, +(nav.getBoundingClientRect().bottom - bottomRect.y).toFixed(1)) : null,
      bodyOverflowX: document.documentElement.scrollWidth - window.innerWidth,
      bodyOverflowY: document.documentElement.scrollHeight - window.innerHeight,
      bodyOverflowStyle: getComputedStyle(document.body).overflow,
      items,
      headers,
      navChildren: navChildren.slice(0, 40),
    }
  })
}

async function shot(page, name) {
  await page.screenshot({ path: resolve(OUT, name), scale: 'css' })
}

const report = {}
const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
const admin = await adminCtx.newPage()
await login(admin, 'admin')
await admin.goto(`${BASE}/admin/users`, { waitUntil: 'networkidle' })
await admin.waitForTimeout(400)
report.admin1440 = await metrics(admin)
await shot(admin, '1440-admin-expanded.png')

// 深色
await admin.locator('.topbar__theme').click()
await admin.waitForTimeout(300)
await shot(admin, '1440-admin-dark.png')
report.admin1440dark = await metrics(admin)
await admin.locator('.topbar__theme').click()
await admin.waitForTimeout(300)

// 折叠
await admin.locator('.topbar__collapse').click()
await admin.waitForTimeout(450)
report.adminCollapsed = await metrics(admin)
await shot(admin, '1440-admin-collapsed.png')
await admin.locator('.menu-item').nth(4).hover()
await admin.waitForTimeout(300)
await shot(admin, '1440-admin-collapsed-hover.png')
await admin.locator('.topbar__collapse').click()
await admin.waitForTimeout(450)

// 720 高
await admin.setViewportSize({ width: 1280, height: 720 })
await admin.waitForTimeout(450)
report.admin1280x720 = await metrics(admin)
await shot(admin, '1280x720-admin-expanded.png')
await admin.evaluate(() => { const n = document.querySelector('.sidebar__nav'); if (n) n.scrollTop = n.scrollHeight })
await admin.waitForTimeout(250)
await shot(admin, '1280x720-admin-scrolled-bottom.png')
report.adminScrolled = await metrics(admin)

// 短视口 1024x560
await admin.setViewportSize({ width: 1024, height: 560 })
await admin.waitForTimeout(450)
await admin.locator('.topbar__menu').click()
await admin.waitForTimeout(500)
report.adminDrawer560 = await metrics(admin)
await shot(admin, '1024x560-admin-drawer-open.png')
await admin.locator('.sidebar__close').click()
await admin.waitForTimeout(400)

// 返回桌面尺寸检验抽屉关闭与断点
await admin.setViewportSize({ width: 1366, height: 768 })
await admin.waitForTimeout(450)
report.admin1366 = await metrics(admin)
await shot(admin, '1366x768-admin-expanded.png')

// 390 移动端
await admin.setViewportSize({ width: 390, height: 844 })
await admin.waitForTimeout(400)
report.adminMobileClosed = await metrics(admin)
await admin.locator('.topbar__menu').click()
await admin.waitForTimeout(500)
report.adminMobileOpen = await metrics(admin)
await shot(admin, '390-admin-drawer-open.png')
await admin.evaluate(() => { const n = document.querySelector('.sidebar__nav'); if (n) n.scrollTop = n.scrollHeight })
await admin.waitForTimeout(250)
await shot(admin, '390-admin-drawer-scrolled.png')
report.adminMobileScrolled = await metrics(admin)
await admin.locator('.sidebar__close').click()
await admin.waitForTimeout(400)
await adminCtx.close()

// 学生端 1440
const studentCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
const student = await studentCtx.newPage()
await login(student, 'student_a')
await student.goto(`${BASE}/student/growth`, { waitUntil: 'networkidle' })
await student.waitForTimeout(500)
report.student1440 = await metrics(student)
await shot(student, '1440-student-expanded.png')
// 学生端 720 高
await student.setViewportSize({ width: 1280, height: 720 })
await student.waitForTimeout(450)
report.student720 = await metrics(student)
await shot(student, '1280x720-student-expanded.png')
await studentCtx.close()

// 教师端 1440
const teacherCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
const teacher = await teacherCtx.newPage()
await login(teacher, 'teacher1')
await teacher.goto(`${BASE}/teacher`, { waitUntil: 'networkidle' })
await teacher.waitForTimeout(500)
report.teacher1440 = await metrics(teacher)
await shot(teacher, '1440-teacher-expanded.png')
await teacher.setViewportSize({ width: 1280, height: 720 })
await teacher.waitForTimeout(450)
report.teacher720 = await metrics(teacher)
await shot(teacher, '1280x720-teacher-expanded.png')
await teacherCtx.close()

await browser.close()
console.log(JSON.stringify(report, null, 2))
