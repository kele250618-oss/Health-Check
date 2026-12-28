// 侧栏滚动条修复验证（真实滚动条：忽略无头浏览器默认的 --hide-scrollbars）
// 用法：node tests/e2e/_sidebar_scrollbar_verify.mjs
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = 'http://127.0.0.1:5173'
const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/sidebar-scrollbar-20261228')
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
  args: ['--no-sandbox'],
  // 无头默认隐藏滚动条；关闭后才是真实桌面滚动条布局
  ignoreDefaultArgs: ['--hide-scrollbars'],
})

const checks = []
const record = (ok, msg, detail) => {
  checks.push({ ok: !!ok, msg, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}${detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''}`)
}
const eq = (a, b) => Math.abs((a ?? NaN) - (b ?? NaN)) < 0.05

async function login(page, name) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.locator('.account', { hasText: name }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((u) => u.pathname !== '/login')
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(400)
}

async function measure(page) {
  return page.evaluate(() => {
    const nav = document.querySelector('.sidebar__nav')
    const sb = document.querySelector('.sidebar')
    const bottom = document.querySelector('.sidebar__bottom')
    const cs = getComputedStyle(nav)
    const rect = (el) => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) }
    }
    let pseudoButton = null
    try {
      const ps = getComputedStyle(nav, '::-webkit-scrollbar-button')
      pseudoButton = { display: ps.display, width: ps.width, height: ps.height }
    } catch (e) {
      pseudoButton = { error: String(e) }
    }
    return {
      dark: document.documentElement.classList.contains('dark'),
      viewport: [window.innerWidth, window.innerHeight],
      sidebar: rect(sb),
      nav: {
        ...rect(nav),
        offsetW: nav.offsetWidth,
        clientW: nav.clientWidth,
        scrollW: nav.scrollWidth,
        scrollH: nav.scrollHeight,
        clientH: nav.clientHeight,
        scrollbarPx: nav.offsetWidth - nav.clientWidth,
        gutter: cs.scrollbarGutter,
        marginRight: cs.marginRight,
        cssScrollbarWidth: cs.scrollbarWidth,
        cssScrollbarColor: cs.scrollbarColor,
        overflow: nav.scrollHeight > nav.clientHeight,
      },
      bottom: bottom ? { ...rect(bottom), display: getComputedStyle(bottom).display } : null,
      bodyX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
      active: rect(document.querySelector('.menu-item--active')),
      activeLabel: rect(document.querySelector('.menu-item--active .menu-item__label')),
      arrows: Array.from(document.querySelectorAll('.menu-group__arrow')).map((el) => ({ x: +el.getBoundingClientRect().x.toFixed(1), right: +el.getBoundingClientRect().right.toFixed(1) })),
      badges: Array.from(document.querySelectorAll('.menu-item__badge')).map((el) => ({ t: el.textContent.trim(), x: +el.getBoundingClientRect().x.toFixed(1), right: +el.getBoundingClientRect().right.toFixed(1) })),
      itemWidths: Object.fromEntries(Array.from(document.querySelectorAll('.menu-item')).map((el) => [el.querySelector('.menu-item__label').textContent.trim(), +el.getBoundingClientRect().width.toFixed(1)])),
      longLabels: Array.from(document.querySelectorAll('.menu-item__label'))
        .filter((l) => ['班级成长汇总（治理视角）', '模型接入与切换控制台'].includes(l.textContent.trim()))
        .map((l) => ({ t: l.textContent.trim(), scrollW: l.scrollWidth, clientW: l.clientWidth, h: +l.getBoundingClientRect().height.toFixed(1), ws: getComputedStyle(l).whiteSpace })),
      pseudoButton,
      supportsWebkitSelector: CSS.supports('selector(::-webkit-scrollbar)'),
      navRightGap: +(sb.getBoundingClientRect().right - nav.getBoundingClientRect().right).toFixed(1),
    }
  })
}

async function expandAll(page) {
  for (let i = 0; i < 6; i++) {
    const pending = page.locator('.menu-group__header[aria-expanded="false"]').first()
    if ((await pending.count()) === 0) break
    await pending.click()
    await page.waitForTimeout(240)
  }
  await page.waitForTimeout(260)
}

async function resetGroups(page, key) {
  await page.evaluate((k) => localStorage.removeItem(k), key)
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
}

async function shotNavRegion(page, name) {
  const g = await page.evaluate(() => {
    const nav = document.querySelector('.sidebar__nav')
    const r = nav.getBoundingClientRect()
    return { x: Math.round(r.right - 18), y: Math.round(r.top), width: 24, height: Math.round(r.height) }
  })
  await page.screenshot({ path: resolve(OUT, name), clip: g })
  return g
}

const ROLES = [
  { login: 'admin', roleKey: 'ADMIN', route: '/admin/users', name: 'admin' },
  { login: 'teacher1', roleKey: 'TEACHER', route: '/teacher', name: 'teacher1' },
  { login: 'student_a', roleKey: 'STUDENT', route: '/student/growth', name: 'student_a' },
]

const summary = { roles: {}, admin: {}, mobile: {} }

for (const role of ROLES) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await login(page, role.login)
  await page.goto(`${BASE}${role.route}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(400)
  await resetGroups(page, `hc.sidebar.groups.${role.roleKey}`)

  const initial = await measure(page)
  summary.roles[role.name] = { initial: { overflow: initial.nav.overflow, scrollbarPx: initial.nav.scrollbarPx, activeW: initial.active.w } }

  if (role.login === 'admin') {
    // 1440×900 首屏（仅当前分组展开）：菜单不溢出，滚动条 gutter 已稳定预留，无滑块
    record(initial.nav.overflow === false, 'admin 1440×900 首屏菜单未溢出', { scrollH: initial.nav.scrollH, clientH: initial.nav.clientH })
    record(initial.nav.scrollbarPx === 6, 'admin 1440×900 无溢出时仍预留 6px 滚动条槽位', initial.nav.scrollbarPx)
    record(initial.nav.cssScrollbarWidth === 'auto', 'Chromium 未命中标准 scrollbar-width 分支', initial.nav.cssScrollbarWidth)
    record(initial.supportsWebkitSelector === true, 'Edge 支持 selector(::-webkit-scrollbar)', initial.supportsWebkitSelector)
    await page.screenshot({ path: resolve(OUT, 'after-1440x900-admin-no-overflow.png') })
    await shotNavRegion(page, 'after-1440x900-no-overflow-gutter.png')

    // 1440×900 展开全部分组 → 溢出
    await expandAll(page)
    const over1440 = await measure(page)
    summary.admin.over1440 = over1440
    record(over1440.nav.overflow === true, 'admin 1440×900 全部分组展开后菜单溢出', { scrollH: over1440.nav.scrollH, clientH: over1440.nav.clientH })
    record(over1440.nav.scrollbarPx === 6, 'admin 1440×900 溢出时滚动条宽 6px', over1440.nav.scrollbarPx)
    record(over1440.nav.gutter === 'stable' && over1440.nav.marginRight === '-6px', 'nav 使用 scrollbar-gutter:stable + margin-right:-6px', { gutter: over1440.nav.gutter, marginRight: over1440.nav.marginRight })
    await page.screenshot({ path: resolve(OUT, 'after-1440x900-admin-overflow.png') })
    await shotNavRegion(page, 'after-1440x900-overflow-gutter.png')

    // 溢出前后对比：同一激活胶囊、同一分组箭头位置完全一致
    const sameActive = eq(initial.active.x, over1440.active.x) && eq(initial.active.w, over1440.active.w) && eq(initial.active.right, over1440.active.right)
    const sameActiveLabel = eq(initial.activeLabel.x, over1440.activeLabel.x) && eq(initial.activeLabel.w, over1440.activeLabel.w)
    const sameArrow = initial.arrows.length > 0 && over1440.arrows.length === initial.arrows.length && initial.arrows.every((a, i) => eq(a.x, over1440.arrows[i].x) && eq(a.right, over1440.arrows[i].right))
    const sameGap = eq(initial.navRightGap, over1440.navRightGap)
    record(sameActive, '溢出前后激活胶囊 x/宽度/右边完全一致（0 位移）', { before: initial.active, after: over1440.active })
    record(sameActiveLabel, '溢出前后激活项文字 x/宽度完全一致', { before: initial.activeLabel, after: over1440.activeLabel })
    record(sameArrow, '溢出前后全部分组箭头 x/right 完全一致', { before: initial.arrows, after: over1440.arrows })
    record(sameGap, '溢出前后 nav 右侧留白一致', { before: initial.navRightGap, after: over1440.navRightGap })
    record(initial.active.w === 227 && over1440.active.w === 227, '激活胶囊宽度稳定为内容区 227px', { before: initial.active.w, after: over1440.active.w })

    // 最长文案不截断、单行
    const longest = over1440.longLabels
    record(
      longest.length === 2 && longest.every((l) => l.scrollW <= l.clientW + 0.5 && l.ws === 'nowrap' && l.h < 26),
      '最长文案「班级成长汇总（治理视角）」「模型接入与切换控制台」单行不截断',
      longest,
    )
    record(over1440.nav.scrollW <= over1440.nav.clientW + 0.5 && over1440.bodyX === 0, '溢出时 nav 无横向滚动、页面无横向溢出', { navScrollW: over1440.nav.scrollW, navClientW: over1440.nav.clientW, bodyX: over1440.bodyX })
    record(over1440.bottom.display !== 'none' && eq(over1440.nav.bottom, over1440.bottom.y) && over1440.bottom.bottom <= over1440.viewport[1] + 0.5, '底部说明/版本贴底可见且紧接滚动区下沿（不遮挡）', { navBottom: over1440.nav.bottom, bottomTop: over1440.bottom.y, bottomBottom: over1440.bottom.bottom })

    // 视口矩阵（浅色）：1280×720 / 1366×768 / 1440×900
    for (const [w, h] of [[1280, 720], [1366, 768], [1440, 900]]) {
      await page.setViewportSize({ width: w, height: h })
      await page.waitForTimeout(420)
      const m = await measure(page)
      summary.admin[`${w}x${h}-light`] = { overflow: m.nav.overflow, scrollbarPx: m.nav.scrollbarPx, gutter: m.nav.gutter, bodyX: m.bodyX, active: m.active, arrow0: m.arrows[0], badge: m.badges[0] || null, bottomTop: m.bottom?.y, navBottom: m.nav.bottom }
      record(m.nav.overflow && m.nav.scrollbarPx === 6 && m.bodyX === 0 && eq(m.active.w, 227), `admin ${w}×${h} 浅色：溢出 + 6px 滚动条 + 胶囊宽 227 + 无页面横向溢出`, { overflow: m.nav.overflow, sb: m.nav.scrollbarPx, activeW: m.active.w, bodyX: m.bodyX })
      record(eq(m.arrows[0]?.x ?? NaN, initial.arrows[0]?.x ?? NaN), `admin ${w}×${h} 分组箭头位置与无溢出时一致`, { now: m.arrows[0], base: initial.arrows[0] })
      if (w === 1280) {
        await page.screenshot({ path: resolve(OUT, 'after-1280x720-admin-overflow-light.png') })
        await shotNavRegion(page, 'after-1280x720-overflow-gutter-light.png')
      }
    }

    // 更高视口全部分组展开：不溢出，用于业务徽章位置对比
    await page.setViewportSize({ width: 1440, height: 1400 })
    await page.waitForTimeout(420)
    const tall = await measure(page)
    summary.admin.tall = tall
    record(tall.nav.overflow === false, 'admin 1440×1400 全部分组展开后无溢出（用于与溢出态对比）', { scrollH: tall.nav.scrollH, clientH: tall.nav.clientH })
    record(tall.nav.scrollbarPx === 6 && eq(tall.active.w, 227), 'admin 1440×1400 无溢出时槽位仍为 6px、胶囊宽 227', { sb: tall.nav.scrollbarPx, activeW: tall.active.w })
    await page.screenshot({ path: resolve(OUT, 'after-1440x1400-admin-tall-no-overflow.png') })
    await shotNavRegion(page, 'after-1440x1400-no-overflow-gutter.png')

    // 回到 1280×720 溢出态对比徽章
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.waitForTimeout(420)
    const small = await measure(page)
    const b0 = tall.badges.find((b) => b.t === '业务')
    const b1 = small.badges.find((b) => b.t === '业务')
    record(!!b0 && !!b1 && eq(b0.x, b1.x) && eq(b0.right, b1.right), '业务徽章在无溢出与溢出两种状态下位置完全一致', { tall: b0, small: b1 })
    const a0 = tall.arrows[0]
    const a1 = small.arrows[0]
    record(a0 && a1 && eq(a0.x, a1.x), '分组箭头在无溢出与溢出两种状态下位置一致', { tall: a0, small: a1 })
    record(eq(tall.active.x, small.active.x) && eq(tall.active.w, small.active.w), '激活胶囊在无溢出与溢出两种状态下完全一致', { tall: tall.active, small: small.active })

    // 深色主题：1280×720 / 1366×768 / 1440×900
    await page.locator('.topbar__theme').click()
    await page.waitForTimeout(300)
    for (const [w, h] of [[1280, 720], [1366, 768], [1440, 900]]) {
      await page.setViewportSize({ width: w, height: h })
      await page.waitForTimeout(420)
      const m = await measure(page)
      summary.admin[`${w}x${h}-dark`] = { dark: m.dark, overflow: m.nav.overflow, scrollbarPx: m.nav.scrollbarPx, bodyX: m.bodyX, active: m.active }
      record(m.dark && m.nav.scrollbarPx === 6 && m.bodyX === 0 && eq(m.active.w, 227), `admin ${w}×${h} 深色：6px 滚动条 + 胶囊宽 227 + 无页面横向溢出`, { dark: m.dark, overflow: m.nav.overflow, sb: m.nav.scrollbarPx, activeW: m.active.w })
      if (w === 1280) {
        await page.screenshot({ path: resolve(OUT, 'after-1280x720-admin-overflow-dark.png') })
        await shotNavRegion(page, 'after-1280x720-overflow-gutter-dark.png')
      }
    }
    await page.locator('.topbar__theme').click()
    await page.waitForTimeout(250)

    // 折叠态 64px（1440×900，全部分组展开后折叠）
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.waitForTimeout(350)
    await page.locator('.topbar__collapse').click()
    await page.waitForTimeout(450)
    const collapsed = await measure(page)
    const collapsedItems = await page.evaluate(() => {
      const items = Array.from(document.querySelectorAll('.sidebar__nav .menu-item'))
      const icon = items[0]?.querySelector('.menu-item__icon')?.getBoundingClientRect()
      const sb = document.querySelector('.sidebar').getBoundingClientRect()
      return {
        count: items.length,
        heights: [...new Set(items.map((i) => +i.getBoundingClientRect().height.toFixed(1)))],
        iconCenter: icon ? +(icon.x + icon.width / 2).toFixed(1) : null,
        sidebarCenter: +(sb.x + sb.width / 2).toFixed(1),
        labelsW: items.map((i) => i.querySelector('.menu-item__label').getBoundingClientRect().width),
      }
    })
    summary.admin.collapsed = { nav: collapsed.nav, items: collapsedItems }
    record(collapsed.sidebar.w === 64 && collapsed.nav.scrollbarPx === 0 && collapsed.nav.marginRight === '0px' && collapsed.nav.gutter === 'auto', '折叠态 64px：滚动条与槽位隐藏、取消负边距', { w: collapsed.sidebar.w, sb: collapsed.nav.scrollbarPx, mr: collapsed.nav.marginRight, gutter: collapsed.nav.gutter })
    record(collapsedItems.count === 15 && collapsedItems.heights.every((h) => h === 40) && Math.abs(collapsedItems.iconCenter - collapsedItems.sidebarCenter) <= 1 && collapsedItems.labelsW.every((w) => w === 0), '折叠态 15 项行高 40、图标居中、文字宽度 0', collapsedItems)
    await page.screenshot({ path: resolve(OUT, 'after-1440x900-admin-collapsed.png') })
    await page.locator('.topbar__collapse').click()
    await page.waitForTimeout(450)

    // 移动端抽屉 390×844 / 360×740
    for (const [w, h] of [[390, 844], [360, 740]]) {
      await page.setViewportSize({ width: w, height: h })
      await page.waitForTimeout(400)
      await page.locator('.topbar__menu').click()
      await page.waitForTimeout(450)
      const m = await measure(page)
      summary.mobile[`${w}x${h}`] = { bodyX: m.bodyX, scrollbarPx: m.nav.scrollbarPx, overflow: m.nav.overflow, sidebarW: m.sidebar.w, bottom: m.bottom }
      record(m.bodyX === 0 && m.sidebar.w === 256 && m.nav.scrollbarPx === 6, `移动端 ${w}×${h} 抽屉：256 宽、6px 槽位、无页面横向溢出`, { bodyX: m.bodyX, sidebarW: m.sidebar.w, sb: m.nav.scrollbarPx, overflow: m.nav.overflow })
      record(m.bottom.display !== 'none' && m.bottom.bottom <= h + 0.5, `移动端 ${w}×${h} 底部说明区可见`, { bottom: m.bottom })
      if (w === 390) {
        await page.screenshot({ path: resolve(OUT, 'after-390x844-admin-drawer-overflow.png') })
        await shotNavRegion(page, 'after-390x844-drawer-gutter.png')
      }
      await page.keyboard.press('Escape')
      await page.waitForTimeout(350)
    }
  } else {
    // 教师 / 学生：三个视口下展开全部分组，检查槽位/宽度/无溢出
    await expandAll(page)
    for (const [w, h] of [[1280, 720], [1366, 768], [1440, 900]]) {
      await page.setViewportSize({ width: w, height: h })
      await page.waitForTimeout(420)
      const m = await measure(page)
      summary.roles[role.name][`${w}x${h}`] = { overflow: m.nav.overflow, scrollbarPx: m.nav.scrollbarPx, gutter: m.nav.gutter, bodyX: m.bodyX, active: m.active, bottomTop: m.bottom?.y, navBottom: m.nav.bottom }
      record(m.nav.scrollbarPx === 6 && m.nav.gutter === 'stable' && m.bodyX === 0 && eq(m.active.w, 227), `${role.name} ${w}×${h}：槽位 6px、gutter stable、胶囊宽 227、无页面横向溢出`, { overflow: m.nav.overflow, sb: m.nav.scrollbarPx, activeW: m.active.w, bodyX: m.bodyX })
      record(eq(m.active.x, initial.active.x) && eq(m.active.w, initial.active.w), `${role.name} ${w}×${h} 激活胶囊不因展开/滚动条出现而位移`, { initial: initial.active, now: m.active })
      record(m.bottom.display !== 'none' && eq(m.nav.bottom, m.bottom.y), `${role.name} ${w}×${h} 底部说明未被遮挡`, { navBottom: m.nav.bottom, bottomTop: m.bottom.y })
      if (role.login === 'student_a' && w === 1280) await page.screenshot({ path: resolve(OUT, 'after-1280x720-student-expanded.png') })
      if (role.login === 'teacher1' && w === 1280) await page.screenshot({ path: resolve(OUT, 'after-1280x720-teacher-expanded.png') })
    }
    // 深色下再核验 1280×720
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.locator('.topbar__theme').click()
    await page.waitForTimeout(350)
    const dark = await measure(page)
    record(dark.dark && dark.nav.scrollbarPx === 6 && dark.bodyX === 0, `${role.name} 1280×720 深色：6px 槽位、无横向溢出`, { dark: dark.dark, sb: dark.nav.scrollbarPx, bodyX: dark.bodyX })
  }

  record(errors.length === 0, `${role.name} 页面脚本错误为 0`, errors)
  await ctx.close()
}

writeFileSync(resolve(OUT, 'results.json'), JSON.stringify({ checks, summary }, null, 2), 'utf-8')
await browser.close()
const failed = checks.filter((c) => !c.ok)
console.log(`\nSUMMARY total=${checks.length} pass=${checks.length - failed.length} fail=${failed.length}`)
process.exit(failed.length ? 1 : 0)
