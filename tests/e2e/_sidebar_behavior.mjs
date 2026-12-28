// 侧栏交互行为验证：分组展开/收起动画、快速切换、底部说明区不遮挡、折叠态、移动端滚动锁与焦点
import { chromium } from 'playwright-core'

const BASE = 'http://127.0.0.1:5173'
const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})
const results = []
const ok = (cond, msg) => {
  results.push({ ok: !!cond, msg })
  console.log((cond ? 'PASS ' : 'FAIL ') + msg)
}

async function login(page, name) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.locator('.account', { hasText: name }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((u) => u.pathname !== '/login')
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(400)
}

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
const page = await ctx.newPage()
const consoleErrors = []
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('401')) consoleErrors.push(m.text()) })
page.on('pageerror', (e) => consoleErrors.push(String(e)))

await login(page, 'admin')

// 1) 720 高度：分组展开有高度过渡，收起后 DOM 移除
const header = page.locator('.menu-group__header', { hasText: '系统运维' }).first()
await header.click()
await page.waitForTimeout(60)
const mid = await page.evaluate(() => {
  const panels = Array.from(document.querySelectorAll('.menu-group__items'))
  const inner = panels.map((p) => p.querySelector('.menu-group__items-inner')).find(Boolean)
  const cs = inner ? getComputedStyle(inner) : null
  return inner ? { h: +inner.getBoundingClientRect().height.toFixed(1), opacity: cs.opacity } : null
})
await page.waitForTimeout(300)
const end = await page.evaluate(() => {
  const p = Array.from(document.querySelectorAll('.menu-group__items')).find((el) => el.querySelector('.menu-group__items-inner'))
  const inner = p?.querySelector('.menu-group__items-inner')
  return inner ? { h: +inner.getBoundingClientRect().height.toFixed(1), overflow: inner.style.overflow } : null
})
ok(mid && end && mid.h > 0 && mid.h < end.h - 2 && end.h > 100, `分组展开存在高度过渡（60ms=${mid?.h}px → 完成=${end?.h}px）`)
ok(end && end.overflow === '', '展开完成后内联 overflow 清理')

await header.click()
await page.waitForTimeout(40)
const leaving = await page.locator('#sidebar-group-admin-ops .menu-group__items-inner').count()
await page.waitForTimeout(300)
const gone = await page.locator('#sidebar-group-admin-ops .menu-group__items-inner').count()
ok(leaving === 1 && gone === 0, `收起动画结束后子项从 DOM 移除（40ms=${leaving}，340ms=${gone}）`)

// 2) 快速连续切换不残留
await header.click()
await page.waitForTimeout(50)
await header.click()
await page.waitForTimeout(300)
const state = await page.evaluate(() => {
  const h = Array.from(document.querySelectorAll('.menu-group__header')).find((x) => x.textContent.includes('系统运维'))
  const p = document.querySelector('#sidebar-group-admin-ops')
  return { expanded: h?.getAttribute('aria-expanded'), inners: p?.querySelectorAll('.menu-group__items-inner').length, panelH: +p.getBoundingClientRect().height.toFixed(1) }
})
ok(state.expanded === 'false' && state.inners === 0 && state.panelH < 4, `快速展开后立刻收起状态一致（expanded=${state.expanded}, inner=${state.inners}, panelH=${state.panelH}）`)

// 3) 全部展开后滚到底：最后一项完整位于底部说明区之上
for (let i = 0; i < 4; i++) {
  const pending = page.locator('.menu-group__header[aria-expanded="false"]').first()
  if ((await pending.count()) === 0) break
  await pending.click()
  await page.waitForTimeout(240)
}
await page.evaluate(() => { const n = document.querySelector('.sidebar__nav'); n.scrollTop = n.scrollHeight })
await page.waitForTimeout(200)
const geom = await page.evaluate(() => {
  const nav = document.querySelector('.sidebar__nav')
  const bottom = document.querySelector('.sidebar__bottom')
  const items = Array.from(document.querySelectorAll('.sidebar__nav .menu-item'))
  const last = items[items.length - 1]
  const lr = last.getBoundingClientRect()
  const br = bottom.getBoundingClientRect()
  const nr = nav.getBoundingClientRect()
  return {
    lastText: last.textContent.trim(),
    lastBottom: +lr.bottom.toFixed(1),
    bottomTop: +br.top.toFixed(1),
    navBottom: +nr.bottom.toFixed(1),
    bottomVisible: br.bottom <= window.innerHeight + 0.5,
    navScrollTop: nav.scrollTop,
    maxScroll: nav.scrollHeight - nav.clientHeight,
    heights: [...new Set(items.map((i) => +i.getBoundingClientRect().height.toFixed(1)))],
  }
})
ok(geom.lastBottom <= geom.bottomTop + 0.5 && geom.bottomTop <= geom.navBottom + 0.5 && geom.bottomVisible,
  `全部展开滚到底：最后一项「${geom.lastText}」底边 ${geom.lastBottom} ≤ 说明区顶边 ${geom.bottomTop}（nav 底 ${geom.navBottom}）`)
ok(Math.abs(geom.navScrollTop - geom.maxScroll) < 1.5, `nav 可滚动到底（scrollTop=${geom.navScrollTop}, max=${geom.maxScroll}）`)
ok(geom.heights.every((h) => h === 40 || h === 38), `全部展开后菜单行高稳定为 40/38：${geom.heights.join('/')}`)

// 4) 无横向溢出、菜单文字无截断（全部展开时仍不溢出）
const overflow = await page.evaluate(() => {
  const labels = Array.from(document.querySelectorAll('.sidebar__nav .menu-item__label'))
  const nav = document.querySelector('.sidebar__nav')
  return {
    clipped: labels.filter((l) => l.scrollWidth > l.clientWidth + 0.5).map((l) => l.textContent.trim()),
    navX: nav.scrollWidth - nav.clientWidth,
    bodyX: document.documentElement.scrollWidth - window.innerWidth,
  }
})
ok(overflow.clipped.length === 0 && overflow.navX === 0 && overflow.bodyX === 0,
  `全部展开：文字无截断、nav 无横向溢出、页面无横向溢出（${JSON.stringify(overflow)}）`)

// 5) 菜单链接键盘焦点可见
await page.locator('.menu-item').first().focus()
await page.keyboard.press('Tab')
const focusInfo = await page.evaluate(() => {
  const el = document.activeElement
  const cs = el ? getComputedStyle(el) : null
  return { tag: el?.tagName, cls: el?.className, outlineWidth: cs?.outlineWidth, outlineStyle: cs?.outlineStyle }
})
ok(focusInfo.tag === 'A' && focusInfo.outlineStyle !== 'none' && parseFloat(focusInfo.outlineWidth) >= 2,
  `菜单链接键盘焦点有 2px 轮廓（${JSON.stringify(focusInfo)}）`)

// 6) 折叠态：无重复原生 title、无文字残影、role 背景透明
await page.locator('.topbar__collapse').click()
await page.waitForTimeout(400)
const collapsed = await page.evaluate(() => {
  const items = Array.from(document.querySelectorAll('.sidebar__nav .menu-item'))
  const first = items[0]
  const label = first.querySelector('.menu-item__label')
  const role = document.querySelector('.sidebar__role')
  return {
    count: items.length,
    titleAttrs: items.filter((i) => i.hasAttribute('title')).length,
    labelWidth: +label.getBoundingClientRect().width.toFixed(1),
    labelOpacity: getComputedStyle(label).opacity,
    roleBg: getComputedStyle(role).backgroundColor,
    roleH: +role.getBoundingClientRect().height.toFixed(1),
    heights: [...new Set(items.map((i) => +i.getBoundingClientRect().height.toFixed(1)))],
  }
})
ok(collapsed.count === 15 && collapsed.titleAttrs === 0, `折叠态 15 项均不挂原生 title（避免与 tooltip 重复）`)
ok(collapsed.labelWidth === 0 && collapsed.labelOpacity === '0', `折叠态文字宽度 0 且透明`)
ok(collapsed.roleBg === 'rgba(0, 0, 0, 0)' && collapsed.roleH <= 12, `折叠态角色区仅保留小圆点（bg=${collapsed.roleBg}, h=${collapsed.roleH}）`)
ok(collapsed.heights.every((h) => h === 40), `折叠态菜单行高统一 40：${collapsed.heights.join('/')}`)

// 折叠态 tooltip 正常出现
await page.locator('.sidebar__nav .menu-item').nth(3).hover()
await page.waitForTimeout(500)
const tooltip = await page.evaluate(() => {
  const t = document.querySelector('.el-popper[role="tooltip"]')
  return t ? { text: t.textContent.trim(), visible: getComputedStyle(t).display !== 'none' } : null
})
ok(tooltip && tooltip.text === '账号管理' && tooltip.visible, `折叠态 hover 显示 tooltip「${tooltip?.text}」`)

// 折叠宽度与主内容区偏移一致
const widthInfo = await page.evaluate(() => ({
  sidebar: +document.querySelector('.sidebar').getBoundingClientRect().width.toFixed(1),
  mainMargin: getComputedStyle(document.querySelector('.main')).marginLeft,
}))
ok(widthInfo.sidebar === 64 && widthInfo.mainMargin === '64px', `折叠态宽度 64 与主区偏移一致（${JSON.stringify(widthInfo)}）`)
await page.locator('.topbar__collapse').click()
await page.waitForTimeout(400)

// 7) 移动端抽屉：滚动锁定、背景点击 / ESC 关闭并归还焦点、关闭后页面可滚
await page.setViewportSize({ width: 390, height: 844 })
await page.waitForTimeout(400)
const menuBtn = page.locator('.topbar__menu')
await menuBtn.click()
await page.waitForTimeout(350)
const openState = await page.evaluate(() => ({
  bodyOverflow: getComputedStyle(document.body).overflow,
  bodyClass: document.body.classList.contains('sidebar-open'),
  activeId: document.activeElement?.className,
  expanded: document.querySelector('.topbar__menu')?.getAttribute('aria-expanded'),
  sidebarLeft: +document.querySelector('.sidebar').getBoundingClientRect().x.toFixed(1),
  overlay: !!document.querySelector('.shell__backdrop'),
}))
ok(openState.bodyOverflow === 'hidden' && openState.bodyClass, `抽屉打开锁定页面滚动（overflow=${openState.bodyOverflow}）`)
ok(openState.expanded === 'true' && openState.sidebarLeft === 0 && openState.overlay, '抽屉打开状态与遮罩正确')
ok(String(openState.activeId).includes('sidebar__close'), `抽屉打开后焦点进入关闭按钮（${openState.activeId}）`)

// 尝试在抽屉上滚轮：页面不动，仅抽屉内 nav 滚动
const scrollBefore = await page.evaluate(() => window.scrollY)
await page.mouse.move(120, 400)
await page.mouse.wheel(0, 300)
await page.waitForTimeout(250)
const scrollAfter = await page.evaluate(() => window.scrollY)
ok(scrollBefore === scrollAfter, `抽屉打开时滚轮不带动背景页面（scrollY ${scrollBefore}→${scrollAfter}）`)

// 抽屉内滚动到底，最后一项不被底部说明遮挡
await page.evaluate(() => { const n = document.querySelector('.sidebar__nav'); n.scrollTop = n.scrollHeight })
await page.waitForTimeout(150)
const mobileLast = await page.evaluate(() => {
  const nav = document.querySelector('.sidebar__nav')
  const items = Array.from(document.querySelectorAll('.sidebar__nav .menu-item'))
  const last = items[items.length - 1]
  const bottom = document.querySelector('.sidebar__bottom')
  return { lastBottom: +last.getBoundingClientRect().bottom.toFixed(1), bottomTop: +bottom.getBoundingClientRect().top.toFixed(1), count: items.length }
})
ok(mobileLast.lastBottom <= mobileLast.bottomTop + 0.5, `移动端抽屉滚到底最后一项不被遮挡（${JSON.stringify(mobileLast)}）`)

await page.keyboard.press('Escape')
await page.waitForTimeout(350)
const closedEsc = await page.evaluate(() => ({
  bodyClass: document.body.classList.contains('sidebar-open'),
  overflow: getComputedStyle(document.body).overflow,
  activeCls: document.activeElement?.className,
}))
ok(!closedEsc.bodyClass && closedEsc.overflow !== 'hidden', `Esc 关闭后恢复页面滚动（overflow=${closedEsc.overflow}）`)
ok(String(closedEsc.activeCls).includes('topbar__menu'), `Esc 关闭后焦点回到菜单按钮（${closedEsc.activeCls}）`)

// 遮罩点击关闭
await menuBtn.click()
await page.waitForTimeout(300)
await page.mouse.click(340, 420)
await page.waitForTimeout(300)
const closedBackdrop = await page.evaluate(() => document.body.classList.contains('sidebar-open'))
ok(!closedBackdrop, '点击遮罩关闭抽屉并解除滚动锁定')

// 8) 窄屏 360 宽度下无横向溢出；移动端隐藏桌面折叠按钮
await page.setViewportSize({ width: 360, height: 740 })
await page.waitForTimeout(300)
const narrow = await page.evaluate(() => ({
  bodyX: document.documentElement.scrollWidth - window.innerWidth,
  collapseDisplay: getComputedStyle(document.querySelector('.topbar__collapse')).display,
  menuDisplay: getComputedStyle(document.querySelector('.topbar__menu')).display,
}))
ok(narrow.bodyX === 0 && narrow.collapseDisplay === 'none' && narrow.menuDisplay !== 'none',
  `360 宽：无横向溢出且桌面折叠按钮隐藏（${JSON.stringify(narrow)}）`)


// 9) 抽屉打开时拉宽到桌面端：自动关闭抽屉并恢复页面滚动；桌面折叠态进入移动端恢复 256 宽抽屉
await page.setViewportSize({ width: 1024, height: 768 })
await page.waitForTimeout(300)
await page.locator('.topbar__menu').click()
await page.waitForTimeout(300)
await page.setViewportSize({ width: 1280, height: 800 })
await page.waitForTimeout(500)
const resizedDesktop = await page.evaluate(() => ({
  bodyClass: document.body.classList.contains('sidebar-open'),
  overflow: getComputedStyle(document.body).overflow,
  sidebarX: +document.querySelector('.sidebar').getBoundingClientRect().x.toFixed(1),
  sidebarW: +document.querySelector('.sidebar').getBoundingClientRect().width.toFixed(1),
  mainMargin: getComputedStyle(document.querySelector('.main')).marginLeft,
}))
ok(!resizedDesktop.bodyClass && resizedDesktop.overflow !== 'hidden' && resizedDesktop.sidebarX === 0 && resizedDesktop.sidebarW === 256 && resizedDesktop.mainMargin === '256px',
  `抽屉打开时拉宽到桌面：自动收起抽屉、恢复滚动与 256 宽侧栏（${JSON.stringify(resizedDesktop)}）`)

await page.locator('.topbar__collapse').click()
await page.waitForTimeout(400)
await page.setViewportSize({ width: 1024, height: 768 })
await page.waitForTimeout(350)
await page.locator('.topbar__menu').click()
await page.waitForTimeout(350)
const mobileFromCollapsed = await page.evaluate(() => ({
  sidebarW: +document.querySelector('.sidebar').getBoundingClientRect().width.toFixed(1),
  labelW: +document.querySelector('.menu-item__label').getBoundingClientRect().width.toFixed(1),
  bottomDisplay: getComputedStyle(document.querySelector('.sidebar__bottom')).display,
  bodyOverflow: getComputedStyle(document.body).overflow,
}))
ok(mobileFromCollapsed.sidebarW === 256 && mobileFromCollapsed.labelW > 40 && mobileFromCollapsed.bottomDisplay === 'block' && mobileFromCollapsed.bodyOverflow === 'hidden',
  `桌面折叠态进入移动端抽屉：自动恢复展开宽度与文字（${JSON.stringify(mobileFromCollapsed)}）`)
await page.keyboard.press('Escape')
await page.waitForTimeout(300)

// 10) 减弱动效：分组展开不做高度动画，直接到位
await page.setViewportSize({ width: 1280, height: 800 })
await page.waitForTimeout(350)
if (await page.locator('.shell--collapsed').count()) {
  await page.locator('.topbar__collapse').click()
  await page.waitForTimeout(400)
}
await page.emulateMedia({ reducedMotion: 'reduce' })
await page.waitForTimeout(100)
// 收起所有已展开分组
for (let i = 0; i < 5; i++) {
  const open = page.locator('.menu-group__header[aria-expanded="true"]').first()
  if ((await open.count()) === 0) break
  await open.click()
  await page.waitForTimeout(60)
}
const reducedHeader = page.locator('.menu-group__header').first()
await reducedHeader.click()
await page.waitForTimeout(30)
const reduced = await page.evaluate(() => {
  const inner = document.querySelector('.menu-group__items-inner')
  return { h: inner ? +inner.getBoundingClientRect().height.toFixed(1) : 0, inlineStyle: inner?.getAttribute('style') || '' }
})
ok(reduced.h > 100 && !reduced.inlineStyle.includes('overflow'),
  `prefers-reduced-motion 下分组直接展开、无动画与内联样式（${JSON.stringify(reduced)}）`)
await page.emulateMedia({ reducedMotion: 'no-preference' })

ok(consoleErrors.length === 0, `浏览器控制台无错误（${consoleErrors.length}）`)
if (consoleErrors.length) console.log(consoleErrors)

await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\nSUMMARY total=${results.length} pass=${results.length - failed.length} fail=${failed.length}`)
process.exit(failed.length ? 1 : 0)
