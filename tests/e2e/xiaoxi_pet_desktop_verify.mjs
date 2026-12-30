// 小析桌宠（Desktop Pet Overlay）验收：1280×720 与 1920×1080
// 覆盖：无边框悬浮/translate3d/缩放持久化、拖拽与视口钳制、悬停 happy+气泡+冷却+自动收起、
// 自定义右键菜单（outside/Esc/scroll 关闭）、主菜单抽屉不挤压且单滚动、重设大小、散步模式、
// 最上层显示 + 宿主 alwaysOnTop hook、闹钟弹层/持久化/到点通知、双击摸摸头冷却、精灵 onerror 回退。
// 真实 5173 前端 + 18080 后端，Edge headless，真实登录 student_a。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs/evidence/xiaoxi-pet-desktop-20261230')
mkdirSync(OUT, { recursive: true })
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { ranAt: new Date().toISOString(), env: { base: BASE, edge: EDGE, account: 'student_a' }, checks: [], scenarios: {}, errors: [] }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
function check(name, ok, detail = '') {
  const item = { name, ok: Boolean(ok), detail: typeof detail === 'string' ? detail : JSON.stringify(detail) }
  report.checks.push(item)
  if (!ok) { failed += 1; report.errors.push({ name, detail: item.detail }) }
  return item.ok
}
async function sh(page, name) {
  await page.screenshot({ path: resolve(OUT, name), fullPage: false })
}

async function openPage(viewport, { block = [] } = {}) {
  const ctx = await browser.newContext({ viewport })
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('xiaoxi.ui.skin.v1', 'cartoon')
      localStorage.setItem('hc.theme', 'light')
    } catch { /* ignore */ }
    window.__topCalls = []
    window.__topEvents = []
    window.__alarmEvents = []
    window.__xiaoxiSetAlwaysOnTop = (on) => window.__topCalls.push(on)
    window.addEventListener('xiaoxi:always-on-top', (e) => window.__topEvents.push(e.detail))
    window.addEventListener('xiaoxi:alarm', (e) => window.__alarmEvents.push(e.detail))
  })
  const page = await ctx.newPage()
  for (const pattern of block) {
    await page.route(pattern, (route) => route.abort())
  }
  const errors = []
  page.on('pageerror', (e) => errors.push('PAGE: ' + String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('favicon') && !m.text().includes('401') && !m.text().includes('Failed to load resource')) {
      errors.push('CONSOLE: ' + m.text().slice(0, 180))
    }
  })
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.account', { timeout: 15000 })
  await page.locator('.account', { hasText: 'student_a' }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((u) => u.pathname !== '/login', { timeout: 20000 })
  await page.waitForLoadState('networkidle')
  await page.waitForSelector('.xiaoxi-fab', { state: 'visible', timeout: 15000 })
  await sleep(300)
  return { ctx, page, errors }
}

async function reloadPage(page) {
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('.xiaoxi-fab', { state: 'visible', timeout: 15000 })
  await sleep(350)
}

async function closeGreeting(page) {
  const close = page.locator('.xiaoxi-greeting__close')
  if (await close.count()) {
    if (await close.first().isVisible().catch(() => false)) {
      await close.first().click()
      await sleep(360)
    }
  }
}
async function petBox(page) {
  return page.locator('.xiaoxi-fab').boundingBox()
}
async function hoverPet(page) {
  const b = await petBox(page)
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await sleep(220)
  return petBox(page)
}
async function rightClickPet(page) {
  const b = await hoverPet(page)
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' })
  await page.waitForSelector('.xiaoxi-pet-menu', { state: 'visible', timeout: 4000 })
  await sleep(180)
}
async function clickPet(page) {
  const b = await hoverPet(page)
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
}
async function dblClickPet(page) {
  const b = await hoverPet(page)
  const x = b.x + b.width / 2
  const y = b.y + b.height / 2
  await page.mouse.click(x, y)
  await sleep(70)
  await page.mouse.click(x, y)
}
async function menuAction(page, action) {
  await rightClickPet(page)
  await page.locator(`.xiaoxi-pet-menu [data-action="${action}"]`).click()
  await sleep(320)
}
async function openSizeSubmenu(page) {
  await rightClickPet(page)
  await page.locator('.xiaoxi-pet-menu [data-action="size"]').click()
  await page.waitForSelector('.xiaoxi-pet-menu__sub', { state: 'visible', timeout: 3000 })
  await sleep(160)
}
async function chooseScale(page, scale) {
  await openSizeSubmenu(page)
  await page.locator(`.xiaoxi-pet-menu__sub [data-scale="${scale}"]`).click()
  await sleep(320)
}

async function read(page) {
  return page.evaluate(() => {
    const q = (s) => document.querySelector(s)
    const rect = (s) => {
      const el = typeof s === 'string' ? q(s) : s
      if (!el) return null
      const b = el.getBoundingClientRect()
      return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), right: +b.right.toFixed(1), bottom: +b.bottom.toFixed(1) }
    }
    const fab = q('.xiaoxi-fab')
    const root = q('.xiaoxi-root')
    const main = q('.main')
    const content = q('.content')
    const dock = q('.xiaoxi-pet-dock')
    const bubble = q('.xiaoxi-pet-bubble')
    const panel = q('#xiaoxi-panel')
    const menu = q('.xiaoxi-pet-menu')
    const alarm = q('.xiaoxi-pet-alarm')
    const mainRect = main?.getBoundingClientRect()
    const fabRect = fab?.getBoundingClientRect()
    const dockTop = dock ? dock.getBoundingClientRect().top : null
    const coreSel = '.hero-card, .chart-card, .metric-grid, .fact-card, .el-table, table.item-table, .el-table__inner-wrapper, .page-head, .block__head, button.el-button--primary'
    const overlapAtFab = fabRect
      ? [...document.querySelectorAll(coreSel)].filter((el) => {
          const b = el.getBoundingClientRect()
          if (b.width <= 0 || b.height <= 0 || b.bottom <= 0 || b.top >= innerHeight) return false
          return !(b.right <= fabRect.left || b.left >= fabRect.right || b.bottom <= fabRect.top || b.top >= fabRect.bottom)
        }).length
      : 0
    const scrollables = panel
      ? [...panel.querySelectorAll('*')].filter((el) => {
          const s = getComputedStyle(el)
          return /(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 2
        }).map((el) => ({ cls: String(el.className).slice(0, 48), sh: el.scrollHeight, ch: el.clientHeight }))
      : []
    const imgs = [...document.querySelectorAll('.xiaoxi-fab img')].map((i) => ({
      cls: i.className, src: i.getAttribute('src'), nw: i.naturalWidth, visible: !!(i.offsetWidth || i.offsetHeight || i.getClientRects().length),
    }))
    const petEl = fab?.querySelector('.xiaoxi-pet')
    const spriteEl = fab?.querySelector('.xiaoxi-pet__sprite')
    const sliceEl = fab?.querySelector('.xiaoxi-pet__slice')
    const fallbackEl = fab?.querySelector('.xiaoxi-pet__fallback')
    const petInfo = petEl ? {
      frame: petEl.getAttribute('data-frame'),
      direction: petEl.getAttribute('data-direction'),
      renderMode: petEl.getAttribute('data-render-mode'),
      spriteImage: spriteEl ? getComputedStyle(spriteEl).backgroundImage : '',
      sliceSrc: sliceEl?.getAttribute('src') || null,
      fallback: fallbackEl?.textContent?.trim() || null,
      classes: [...petEl.classList],
    } : null
    return {
      viewport: { w: innerWidth, h: innerHeight },
      fab: rect(fab),
      fabStyle: fab?.getAttribute('style') || '',
      fabData: fab ? {
        state: fab.getAttribute('data-pet-state'), sprite: fab.getAttribute('data-pet-sprite'), scale: fab.getAttribute('data-scale'),
        x: +fab.getAttribute('data-pet-x'), y: +fab.getAttribute('data-pet-y'), direction: fab.getAttribute('data-direction'),
        outfit: fab.getAttribute('data-pet-outfit'), frame: fab.getAttribute('data-pet-frame'),
        activity: fab.getAttribute('data-activity-mode'), display: getComputedStyle(fab).display,
      } : null,
      pet: petInfo,
      fabClasses: fab ? [...fab.classList] : [],
      rootClass: root?.className || '',
      rootZ: root ? getComputedStyle(root).zIndex : null,
      bodyClass: document.body.className,
      main: main ? { ...rect(main), paddingBottom: getComputedStyle(main).paddingBottom, width: +main.getBoundingClientRect().width.toFixed(1), marginLeft: getComputedStyle(main).marginLeft } : null,
      contentBottom: content ? +content.getBoundingClientRect().bottom.toFixed(1) : null,
      dockTop,
      dock: rect(dock),
      dockH: dock ? +dock.getBoundingClientRect().height.toFixed(1) : null,
      panel: panel ? { ...rect(panel), position: getComputedStyle(panel).position, overflowY: getComputedStyle(panel).overflowY, scrollH: panel.scrollHeight, clientH: panel.clientHeight } : null,
      menu: menu ? {
        ...rect(menu),
        actions: [...menu.querySelectorAll('[data-action]')].map((e) => e.getAttribute('data-action')),
        labels: [...menu.querySelectorAll('.xiaoxi-pet-menu__label')].map((e) => e.textContent?.trim()),
        checked: Object.fromEntries(['patrol', 'leisure', 'rest', 'top'].map((a) => [a, menu.querySelector(`[data-action="${a}"]`)?.getAttribute('aria-checked')])),
      } : null,
      submenu: menu ? [...menu.querySelectorAll('.xiaoxi-pet-menu__sub [data-scale]')].map((e) => e.getAttribute('data-scale')) : [],
      alarm: alarm ? { ...rect(alarm), presets: [...alarm.querySelectorAll('[data-minutes]')].map((e) => e.getAttribute('data-minutes')), note: alarm.querySelector('.xiaoxi-pet-alarm__permission')?.textContent?.trim(), current: alarm.querySelector('.xiaoxi-pet-alarm__current')?.textContent?.trim() || null, error: alarm.querySelector('.xiaoxi-pet-alarm__error')?.textContent?.trim() || null } : null,
      bubble: bubble ? { ...rect(bubble), text: bubble.textContent?.trim(), kind: bubble.getAttribute('data-kind'), z: getComputedStyle(bubble).zIndex } : null,
      greeting: !!q('.xiaoxi-greeting'),
      tooltipOpacity: fab ? getComputedStyle(fab, '::after').opacity : null,
      tooltipContent: fab ? getComputedStyle(fab, '::after').content : null,
      blushing: !!q('.xiaoxi-fab .xiaoxi-pet-blush') || !!q('.xiaoxi-fab .xiaoxi-mascot--blushing') || !!q('.xiaoxi-fab .xiaoxi-mascot__pet-blush'),
      fallbackBadge: !!q('.xiaoxi-fab .xiaoxi-mascot__fallback'),
      imgs,
      scrollables,
      overlapAtFab,
      overflowX: document.documentElement.scrollWidth > innerWidth + 1,
      storage: {
        scale: localStorage.getItem('xiaoxi.pet.scale.v1'),
        top: localStorage.getItem('xiaoxi.pet.topTier.v1'),
        patrol: localStorage.getItem('xiaoxi.pet.patrol.v1'),
        alarm: localStorage.getItem('xiaoxi.pet.alarm.v1'),
        position: localStorage.getItem('xiaoxi.fab.position.v1'),
        hidden: localStorage.getItem('xiaoxi.pet.hidden.v1'),
      },
      topCalls: window.__topCalls || [],
      topEvents: window.__topEvents || [],
      alarmEvents: window.__alarmEvents || [],
    }
  })
}

/* ====================================================================== 1280×720 */
async function scenarioDesktop1280() {
  const { ctx, page, errors } = await openPage({ width: 1280, height: 720 })
  const r = { checks: [] }
  const base = await read(page)
  r.base = base
  check('1280 默认进入底部安全停靠栏散步（patrol on + dock 112）', base.bodyClass.includes('assistant-patrol-on') && base.dockH === 112 && base.main.paddingBottom === '112px', { body: base.bodyClass, dockH: base.dockH, pad: base.main.paddingBottom })
  check('1280 桌宠位于停靠栏内且坐标合法', base.fab && base.fab.y === 720 - 96 - 8 && base.fab.y >= base.dockTop && base.fab.bottom <= 720, { fab: base.fab, dockTop: base.dockTop })
  check('1280 桌宠使用 translate3d + scale 缩放（GPU 图层）', /translate3d\(/.test(base.fabStyle) && /scale\(1\)/.test(base.fabStyle), base.fabStyle)
  check('1280 桌宠使用 12 帧全身雪碧图（非半身头像）', base.pet && base.pet.renderMode === 'sprite' && /xiaoxi-pet-sheet\.png/.test(base.pet.spriteImage || '') && base.pet.frame === 'idle', base.pet)
  // 顶部视口内长表格/卡片可继续向下滚动；核心保证是“所有核心内容都能滚动到停靠栏上方，页尾零遮挡”。
  r.initialOverlap = base.overlapAtFab
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await sleep(520)
  const pageEnd = await read(page)
  r.pageEnd = { contentBottom: pageEnd.contentBottom, dockTop: pageEnd.dockTop, overlap: pageEnd.overlapAtFab, fab: pageEnd.fab }
  check('1280 页尾核心内容不被停靠栏/桌宠遮挡（contentBottom ≤ dockTop）', pageEnd.contentBottom <= pageEnd.dockTop + 1 && pageEnd.overlapAtFab === 0, r.pageEnd)
  await sh(page, '1280-page-end.png')
  await page.evaluate(() => window.scrollTo(0, 0))
  await sleep(380)
  r.checks = report.checks.slice()

  await closeGreeting(page)
  await sleep(300)
  const walking = await read(page)
  r.walking = walking
  check('1280 关闭问候后进入 walk 状态并在安全轨道内移动', walking.fabData.state === 'walk' && walking.fabClasses.includes('xiaoxi-fab--walking') && walking.fab.x >= 268 && walking.fab.x <= 1280 - 96 - 12, { state: walking.fabData.state, fab: walking.fab })
  await sleep(500)
  const walking2 = await read(page)
  check('1280 散步水平移动且保持在停靠栏内', walking2.fab.x < walking.fab.x - 8 && walking2.fab.y === 616 && walking2.fab.x >= 268, { before: walking.fab.x, after: walking2.fab.x, y: walking2.fab.y })

  // 悬停：happy + 腮红 + 气泡 + 暂停 + tooltip
  await hoverPet(page)
  await sleep(260)
  const hover = await read(page)
  r.hover = hover
  check('1280 悬停触发 happy/挥手动作帧 + 腮红 + 短语气泡', hover.fabData.sprite === 'happy' && ['chat_greet', 'happy'].includes(hover.pet?.frame || '') && hover.blushing, { sprite: hover.fabData.sprite, frame: hover.pet?.frame, blushing: hover.blushing })
  check('1280 悬停弹出短语气泡（自动收起）', !!hover.bubble && hover.bubble.kind === 'hover' && hover.bubble.text.length > 4, { bubble: hover.bubble })
  check('1280 气泡在视口内且不越界', hover.bubble && hover.bubble.x >= 0 && hover.bubble.y >= 0 && hover.bubble.right <= 1280 && hover.bubble.bottom <= 720, hover.bubble)
  check('1280 悬停显示名字+套装 tooltip', hover.tooltipOpacity === '1' && String(hover.tooltipContent).includes('小析'), { opacity: hover.tooltipOpacity, content: hover.tooltipContent })
  const hoverPos = hover.fab.x
  await sleep(450)
  const hoverLater = await read(page)
  check('1280 悬停暂停巡逻', Math.abs(hoverLater.fab.x - hoverPos) <= 0.6, { before: hoverPos, after: hoverLater.fab.x })
  await sh(page, '1280-hover-happy-bubble.png')

  // 气泡自动收起 + 悬停冷却
  await page.mouse.move(360, 300)
  await sleep(2700)
  const afterBubble = await read(page)
  check('1280 悬停气泡 2.4s 后自动收起', !afterBubble.bubble, afterBubble.bubble)
  check('1280 移开后恢复散步', afterBubble.fabData.state === 'walk' || afterBubble.fabData.sprite === 'walk', { state: afterBubble.fabData.state, sprite: afterBubble.fabData.sprite })
  await hoverPet(page)
  await sleep(250)
  const hoverCooldown = await read(page)
  check('1280 悬停气泡冷却内不重复弹（7s）', !hoverCooldown.bubble, hoverCooldown.bubble)
  await page.mouse.move(360, 300)
  await sleep(4500)
  await hoverPet(page)
  await sleep(250)
  const hoverAgain = await read(page)
  check('1280 悬停冷却结束后可再次弹出', !!hoverAgain.bubble && hoverAgain.bubble.kind === 'hover', hoverAgain.bubble)
  await page.mouse.move(360, 300)
  await sleep(300)

  // 自定义右键菜单
  await rightClickPet(page)
  const menu = await read(page)
  r.menu = menu
  check('1280 右键打开自定义菜单且包含全部必需项与中文项名', ['main', 'alarm', 'size', 'patrol', 'top'].every((a) => menu.menu.actions.includes(a)) && ['主菜单', '闹钟设定', '重设大小', '散步模式', '最上层显示'].every((l) => menu.menu.labels.includes(l)), menu.menu)
  check('1280 菜单在视口内（不裁切）', menu.menu && menu.menu.x >= 8 && menu.menu.y >= 8 && menu.menu.right <= 1272 && menu.menu.bottom <= 712, menu.menu)
  const menuPos = menu.fab.x
  await sleep(500)
  const menuLater = await read(page)
  check('1280 菜单打开时暂停散步', Math.abs(menuLater.fab.x - menuPos) <= 0.6, { before: menuPos, after: menuLater.fab.x })
  await sh(page, '1280-context-menu.png')

  // 点击外部关闭
  await page.mouse.click(400, 320)
  await sleep(220)
  check('1280 点击菜单外部关闭菜单', !(await read(page)).menu, (await read(page)).menu)
  // Esc 关闭
  await rightClickPet(page)
  await page.keyboard.press('Escape')
  await sleep(220)
  check('1280 Esc 关闭菜单', !(await read(page)).menu, (await read(page)).menu)
  // 页面滚动关闭
  await rightClickPet(page)
  await page.mouse.move(640, 360)
  await page.mouse.wheel(0, 420)
  await sleep(360)
  const afterScroll = await read(page)
  check('1280 页面滚动关闭菜单', !afterScroll.menu, afterScroll.menu)
  await page.evaluate(() => window.scrollTo(0, 0))
  await sleep(260)

  // 主菜单 → 抽屉（不挤压、单滚动容器、关闭后恢复）
  const beforeDrawer = await read(page)
  await menuAction(page, 'main')
  await page.waitForSelector('#xiaoxi-panel', { state: 'visible', timeout: 5000 })
  await sleep(500)
  const drawer = await read(page)
  r.drawer = { beforeMainWidth: beforeDrawer.main.width, afterMainWidth: drawer.main.width, panel: drawer.panel, scrollables: drawer.scrollables, fabDisplay: drawer.fabData.display }
  check('1280 菜单“主菜单”打开 AI 抽屉', !!drawer.panel, drawer.panel)
  check('1280 抽屉为 fixed 浮层且主内容宽度不被挤压', drawer.panel.position === 'fixed' && Math.abs(drawer.main.width - beforeDrawer.main.width) <= 0.5 && Math.abs(drawer.main.paddingBottom === '112px' ? 1 : 0) === 1, r.drawer)
  check('1280 抽屉内为单滚动容器', drawer.scrollables.length <= 1, drawer.scrollables)
  check('1280 抽屉打开时桌宠隐藏', drawer.fabData.display === 'none', drawer.fabData.display)
  await sh(page, '1280-drawer-open.png')
  await page.locator('.xiaoxi-panel__actions .xiaoxi-icon-btn').last().click()
  await sleep(520)
  const closedDrawer = await read(page)
  check('1280 关闭抽屉后桌宠恢复显示与散步', closedDrawer.fabData.display !== 'none' && closedDrawer.fabData.state === 'walk', { display: closedDrawer.fabData.display, state: closedDrawer.fabData.state })
  check('1280 关闭抽屉后主内容宽度不变', Math.abs(closedDrawer.main.width - beforeDrawer.main.width) <= 0.5, closedDrawer.main.width)

  // 重设大小：子菜单 + 持久化
  await openSizeSubmenu(page)
  const submenu = await read(page)
  r.submenu = submenu.submenu
  check('1280 重设大小子菜单含 0.75/1/1.25/1.5 四档', ['0.75', '1', '1.25', '1.5'].every((s) => submenu.submenu.includes(s)) && submenu.submenu.length === 4, submenu.submenu)
  await sh(page, '1280-size-submenu.png')
  await page.locator('.xiaoxi-pet-menu__sub [data-scale="1.25"]').click()
  await sleep(380)
  const s125 = await read(page)
  check('1280 选 1.25×：卡片尺寸/缩放/持久化生效', s125.fabData.scale === '1.25' && Math.round(s125.fab.w) === 120 && /scale\(1\.25\)/.test(s125.fabStyle) && s125.storage.scale === '1.25', { w: s125.fab.w, style: s125.fabStyle, storage: s125.storage.scale })
  check('1280 缩放后仍在安全轨道内（不越界）', s125.fab.x >= 268 && s125.fab.x + s125.fab.w <= 1280 - 12 + 0.5, s125.fab)
  await reloadPage(page)
  await closeGreeting(page)
  const reloadScale = await read(page)
  check('1280 刷新后缩放 1.25× 保持', reloadScale.fabData.scale === '1.25' && Math.round(reloadScale.fab.w) === 120 && reloadScale.storage.scale === '1.25', { scale: reloadScale.fabData.scale, w: reloadScale.fab.w })

  // 最上层显示 + 宿主 hook
  await page.evaluate(() => { window.__topCalls = [] })
  await rightClickPet(page)
  await page.locator('.xiaoxi-pet-menu [data-action="top"]').click()
  await sleep(360)
  const topOn = await read(page)
  r.topTier = topOn
  check('1280 最上层显示：root 升到 2100 层级', topOn.rootZ === '2100' && topOn.rootClass.includes('xiaoxi-root--top'), { z: topOn.rootZ, root: topOn.rootClass })
  check('1280 最上层显示：持久化并调用宿主 alwaysOnTop hook', topOn.storage.top === '1' && topOn.topCalls.includes(true) && topOn.topEvents.some((e) => e.on === true), { storage: topOn.storage.top, calls: topOn.topCalls, events: topOn.topEvents })
  await reloadPage(page)
  await closeGreeting(page)
  const topReload = await read(page)
  check('1280 刷新后最上层显示保持且重新应用宿主 hook', topReload.rootZ === '2100' && topReload.topCalls.includes(true), { z: topReload.rootZ, calls: topReload.topCalls })
  await menuAction(page, 'top')
  const topOff = await read(page)
  check('1280 关闭最上层显示：恢复 36 层级并清理持久化', topOff.rootZ === '36' && topOff.storage.top === null && topOff.topCalls.includes(false), { z: topOff.rootZ, storage: topOff.storage.top, calls: topOff.topCalls })

  // 散步模式开关
  await closeGreeting(page)
  await menuAction(page, 'patrol')
  await sleep(350)
  const patrolOff = await read(page)
  check('1280 关闭散步：移除停靠栏与底部占位，持久化 off', patrolOff.bodyClass.includes('assistant-patrol-on') === false && patrolOff.dock === null && patrolOff.main.paddingBottom === '0px' && patrolOff.storage.patrol === 'off', { body: patrolOff.bodyClass, dock: patrolOff.dock, pad: patrolOff.main.paddingBottom, pref: patrolOff.storage.patrol })
  check('1280 关闭散步：桌宠落回安全角/视口内', patrolOff.fab.x >= 0 && patrolOff.fab.x + patrolOff.fab.w <= 1280.5 && patrolOff.fab.y >= 0 && patrolOff.fab.y + patrolOff.fab.h <= 720.5, patrolOff.fab)
  check('1280 关闭散步：静止后回到 idle 帧', patrolOff.pet?.frame === 'idle' && patrolOff.fabData.activity === 'none', { frame: patrolOff.pet?.frame, activity: patrolOff.fabData.activity })
  await menuAction(page, 'patrol')
  await sleep(600)
  const patrolOn = await read(page)
  check('1280 开启散步：停靠栏/底部占位恢复且开始移动', patrolOn.bodyClass.includes('assistant-patrol-on') && patrolOn.dockH === 112 && patrolOn.main.paddingBottom === '112px' && patrolOn.storage.patrol === 'on' && patrolOn.fabData.state === 'walk' && /^(walk1|walk2)$/.test(patrolOn.pet?.frame || ''), { body: patrolOn.bodyClass, dockH: patrolOn.dockH, pad: patrolOn.main.paddingBottom, state: patrolOn.fabData.state, frame: patrolOn.pet?.frame })
  const walkFrames = new Set()
  for (let i = 0; i < 10; i += 1) {
    walkFrames.add((await read(page)).pet?.frame)
    await sleep(180)
  }
  check('1280 散步时两帧行走动画交替（walk1/walk2）', walkFrames.has('walk1') && walkFrames.has('walk2'), [...walkFrames])
  // 运动休闲 / 休息模式：64 帧状态机经 12 帧雪碧图出口映射（hydrate / sleep），退出后恢复散步
  await menuAction(page, 'leisure')
  await sleep(420)
  const leisure = await read(page)
  check('1280 运动休闲模式：hydrate 帧 + 活动态标记 + 暂停散步', leisure.pet?.frame === 'hydrate' && leisure.fabData.activity === 'leisure' && leisure.fabData.state !== 'walk', { frame: leisure.pet?.frame, activity: leisure.fabData.activity, state: leisure.fabData.state })
  await menuAction(page, 'rest')
  await sleep(420)
  const rest = await read(page)
  check('1280 休息模式：sleep 帧 + 活动态标记 + 暂停散步', rest.pet?.frame === 'sleep' && rest.fabData.activity === 'rest' && rest.fabData.state !== 'walk', { frame: rest.pet?.frame, activity: rest.fabData.activity, state: rest.fabData.state })
  await menuAction(page, 'rest')
  await sleep(520)
  const afterRest = await read(page)
  check('1280 退出休息模式：恢复散步 walk 帧', afterRest.fabData.activity === 'none' && afterRest.fabData.state === 'walk' && /^(walk1|walk2)$/.test(afterRest.pet?.frame || ''), { frame: afterRest.pet?.frame, activity: afterRest.fabData.activity, state: afterRest.fabData.state })

  // 拖拽钳制（巡逻关闭时自由拖动；越界拉回；位置持久化）
  await menuAction(page, 'patrol')
  await sleep(350)
  await hoverPet(page)
  await page.mouse.down()
  await page.mouse.move(5, 5, { steps: 14 })
  await page.mouse.up()
  await sleep(140)
  const dragTL = await read(page)
  check('1280 拖到左上越界：拖拽中坐标钳制在视口内', dragTL.fab.x >= -0.5 && dragTL.fab.y >= -0.5 && dragTL.fab.right <= 1280.5, dragTL.fab)
  // 松手后重力回到底部安全停靠栏（拖拽期间可临时挪开查看被挡住的分数/表格）
  await sleep(1100)
  const settledTL = await read(page)
  check('1280 松手重力回到底部安全停靠栏（不裁出视口）', settledTL.fab.y + settledTL.fab.h <= 720.5 && settledTL.fab.y === 720 - settledTL.fab.h - 8 && settledTL.fab.x >= 268 - 1 && settledTL.fab.x + settledTL.fab.w <= 1280 - 12 + 1, { fab: settledTL.fab, dockTop: settledTL.dockTop })
  const src2 = await petBox(page)
  await page.mouse.move(src2.x + src2.width / 2, src2.y + src2.height / 2)
  await page.mouse.down()
  await page.mouse.move(1270, 710, { steps: 14 })
  await page.mouse.up()
  await sleep(140)
  const dragBR = await read(page)
  check('1280 拖到右下越界：拖拽中不裁出视口', dragBR.fab.right <= 1280.5 && dragBR.fab.bottom <= 720.5, dragBR.fab)
  await sleep(1100)
  const settledBR = await read(page)
  r.dragBR = settledBR
  check('1280 松手落回右下安全停靠带且不裁出视口', settledBR.fab.right <= 1280 - 12 + 0.5 && settledBR.fab.bottom <= 720 - 8 + 0.5 && settledBR.fab.x + settledBR.fab.w <= 1280 - 12 + 0.5 && settledBR.fab.y + settledBR.fab.h <= 720.5 && settledBR.fab.y === 720 - settledBR.fab.h - 8, settledBR.fab)
  check('1280 拖拽落点持久化（localStorage）', !!settledBR.storage.position, settledBR.storage.position)
  await rightClickPet(page)
  const menuAtEdge = await read(page)
  check('1280 桌宠贴边时右键菜单仍在视口内', menuAtEdge.menu && menuAtEdge.menu.x >= 8 && menuAtEdge.menu.y >= 8 && menuAtEdge.menu.right <= 1272 && menuAtEdge.menu.bottom <= 712, menuAtEdge.menu)
  await page.keyboard.press('Escape')
  await sleep(220)
  await sh(page, '1280-drag-clamped.png')
  await reloadPage(page)
  await closeGreeting(page)
  const reloadPos = await read(page)
  check('1280 刷新后保留拖拽落点并在视口内', reloadPos.fab.right <= 1280.5 && reloadPos.fab.bottom <= 720.5 && reloadPos.fab.x > 900, reloadPos.fab)
  // 巡逻开启时拖拽后同样重力回安全停靠栏
  await menuAction(page, 'patrol')
  await sleep(520)
  const b3 = await hoverPet(page)
  await page.mouse.down()
  await page.mouse.move(260, 300, { steps: 12 })
  await page.mouse.up()
  await sleep(1200)
  const afterPatrolDrag = await read(page)
  check('1280 散步中拖拽松手：落回安全停靠栏', afterPatrolDrag.fab.y === 720 - afterPatrolDrag.fab.h - 8 && afterPatrolDrag.fab.bottom <= 720.5 && afterPatrolDrag.fab.x >= 268 - 1 && afterPatrolDrag.fab.x + afterPatrolDrag.fab.w <= 1280 - 12 + 1, { fab: afterPatrolDrag.fab, dockTop: afterPatrolDrag.dockTop })

  // 闹钟设定：预设、持久化、取消、到点触发
  await menuAction(page, 'alarm')
  await page.waitForSelector('.xiaoxi-pet-alarm', { state: 'visible', timeout: 4000 })
  await sleep(220)
  const alarmDialog = await read(page)
  r.alarmDialog = alarmDialog.alarm
  check('1280 闹钟弹层打开且含预设/时间/内容/权限说明', alarmDialog.alarm.presets.length === 4 && !!alarmDialog.alarm.note && alarmDialog.alarm.x >= 0 && alarmDialog.alarm.right <= 1280 && alarmDialog.alarm.bottom <= 720, alarmDialog.alarm)
  await page.locator('.xiaoxi-pet-alarm [data-minutes="5"]').click()
  await page.locator('.xiaoxi-pet-alarm input[aria-label="提醒内容"]').fill('起来活动一下')
  await sh(page, '1280-alarm-dialog.png')
  await page.locator('.xiaoxi-pet-alarm [data-action="alarm-save"]').click()
  await sleep(420)
  const alarmSaved = await read(page)
  const savedAlarm = alarmSaved.storage.alarm ? JSON.parse(alarmSaved.storage.alarm) : null
  r.alarmSaved = savedAlarm
  check('1280 开启 5 分钟闹钟：弹层关闭、写入 localStorage', !alarmSaved.alarm && !!savedAlarm && savedAlarm.minutes === 5 && savedAlarm.label === '起来活动一下' && savedAlarm.at > Date.now(), savedAlarm)
  check('1280 闹钟时间计算约 5 分钟后', savedAlarm && Math.abs(savedAlarm.at - (Date.now() + 5 * 60000)) < 15000, savedAlarm)
  await menuAction(page, 'alarm')
  await page.waitForSelector('.xiaoxi-pet-alarm', { state: 'visible', timeout: 4000 })
  await sleep(200)
  const alarmAgain = await read(page)
  check('1280 再次打开闹钟：显示当前闹钟与倒计时', !!alarmAgain.alarm.current && alarmAgain.alarm.current.includes('起来活动一下') && /5 分钟后提醒/.test(alarmAgain.alarm.current), alarmAgain.alarm.current)
  await page.locator('.xiaoxi-pet-alarm [data-action="alarm-clear"]').click()
  await sleep(280)
  check('1280 取消闹钟：清除持久化并关闭弹层', !(await read(page)).alarm && (await read(page)).storage.alarm === null, (await read(page)).storage.alarm)
  await page.keyboard.press('Escape')
  await sleep(200)

  // 指定时间路径
  await menuAction(page, 'alarm')
  await page.waitForSelector('.xiaoxi-pet-alarm', { state: 'visible', timeout: 4000 })
  const nextMinute = await page.evaluate(() => {
    const d = new Date(Date.now() + 60000)
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  })
  await page.locator('.xiaoxi-pet-alarm input[type="time"]').fill(nextMinute)
  await page.locator('.xiaoxi-pet-alarm input[aria-label="提醒内容"]').fill('喝水提醒')
  await page.locator('.xiaoxi-pet-alarm [data-action="alarm-save"]').click()
  await sleep(420)
  const alarmTimeSaved = await read(page)
  const atAlarm = alarmTimeSaved.storage.alarm ? JSON.parse(alarmTimeSaved.storage.alarm) : null
  check('1280 指定时间创建闹钟并持久化', !!atAlarm && atAlarm.time === nextMinute && atAlarm.label === '喝水提醒' && atAlarm.minutes === undefined, atAlarm)
  await menuAction(page, 'alarm')
  await page.waitForSelector('.xiaoxi-pet-alarm', { state: 'visible', timeout: 4000 })
  await page.locator('.xiaoxi-pet-alarm [data-action="alarm-clear"]').click()
  await sleep(260)

  // 到点触发（注入即将到点的闹钟 + 刷新）
  await page.evaluate(() => {
    const at = Date.now() + 1600
    localStorage.setItem('xiaoxi.pet.alarm.v1', JSON.stringify({ at, label: '起来活动一下', time: '00:00' }))
  })
  await reloadPage(page)
  await closeGreeting(page)
  await sleep(2600)
  const fired = await read(page)
  r.alarmFired = { bubble: fired.bubble, events: fired.alarmEvents, storage: fired.storage.alarm }
  check('1280 闹钟到点：页内气泡提醒 + 事件派发 + 清除持久化', !!fired.bubble && fired.bubble.kind === 'alarm' && fired.bubble.text.includes('起来活动一下') && fired.alarmEvents.length >= 1 && fired.storage.alarm === null, r.alarmFired)
  check('1280 闹钟气泡在视口内且位于停靠带附近', fired.bubble && fired.bubble.x >= 0 && fired.bubble.right <= 1280 && fired.bubble.y >= 0 && fired.bubble.bottom <= 720, fired.bubble)
  await sh(page, '1280-alarm-fired.png')
  await sleep(200)

  // 双击摸摸头 + 冷却
  await closeGreeting(page)
  await dblClickPet(page)
  await sleep(430)
  const pat1 = await read(page)
  r.pat = pat1
  check('1280 双击摸摸头：收回刚打开抽屉、摸摸头动作帧/腮红 + 气泡', !pat1.panel && pat1.fabData.state === 'react' && pat1.blushing && ['chat_greet', 'happy'].includes(pat1.pet?.frame || '') && !!pat1.bubble && pat1.bubble.kind === 'pat', { panel: !!pat1.panel, state: pat1.fabData.state, frame: pat1.pet?.frame, blushing: pat1.blushing, bubble: pat1.bubble })
  check('1280 摸摸头气泡在视口内', pat1.bubble && pat1.bubble.x >= 0 && pat1.bubble.right <= 1280 && pat1.bubble.y >= 0 && pat1.bubble.bottom <= 720, pat1.bubble)
  await sh(page, '1280-pat-happy-bubble.png')
  await sleep(900)
  const patHappy = await read(page)
  check('1280 摸摸头后进入 happy 动作帧', patHappy.fabData.state === 'happy' && patHappy.pet?.frame === 'happy', { state: patHappy.fabData.state, sprite: patHappy.fabData.sprite, frame: patHappy.pet?.frame })
  await sleep(1700)
  const patIdle = await read(page)
  check('1280 摸摸头结束回到 idle 且气泡自动收起', patIdle.fabData.state === 'idle' && !patIdle.bubble, { state: patIdle.fabData.state, bubble: patIdle.bubble })
  // 冷却内（<4s）再双击：仍 react 但不弹气泡
  await dblClickPet(page)
  await sleep(220)
  const patCool = await read(page)
  check('1280 摸摸头冷却内：仍有 react 但不重复弹气泡', patCool.fabData.state === 'react' && !patCool.bubble, { state: patCool.fabData.state, bubble: patCool.bubble })
  await sleep(2500)
  // 冷却已过：再次双击恢复气泡
  await dblClickPet(page)
  await sleep(240)
  const patAgain = await read(page)
  check('1280 冷却结束后再次摸摸头恢复气泡', !!patAgain.bubble && patAgain.bubble.kind === 'pat', patAgain.bubble)
  await sleep(150)

  // 配送：单页无脚本错误
  check('1280 页面无脚本错误', errors.filter((e) => !/Failed to load resource/.test(e)).length === 0, errors)
  r.checks = report.checks.slice()
  report.scenarios['1280x720'] = r
  await ctx.close()
}

/* ====================================================================== 1920×1080 */
async function scenarioWide1920() {
  const { ctx, page, errors } = await openPage({ width: 1920, height: 1080 })
  const r = {}
  const base = await read(page)
  r.base = base
  check('1920 默认散步：主内容让出 112px、桌宠在停靠栏内', base.bodyClass.includes('assistant-patrol-on') && base.main.paddingBottom === '112px' && base.dockH === 112 && base.fab.y === 1080 - 96 - 8 && base.fab.y >= base.dockTop, { fab: base.fab, dockTop: base.dockTop, pad: base.main.paddingBottom })
  check('1920 默认轨道左边界避开侧栏', base.fab.x >= base.main.x + 12 - 1 && base.fab.x + base.fab.w <= 1920 - 12 + 0.5, { fab: base.fab, mainX: base.main.x })
  await sh(page, '1920-walk-dock.png')
  await closeGreeting(page)
  await sleep(900)
  // 页尾无遮挡
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await sleep(500)
  const bottom = await read(page)
  r.bottom = { contentBottom: bottom.contentBottom, dockTop: bottom.dockTop, overlap: bottom.overlapAtFab, fab: bottom.fab }
  check('1920 页尾内容不被停靠栏/桌宠遮挡', bottom.contentBottom <= bottom.dockTop + 1 && bottom.overlapAtFab === 0, r.bottom)
  await sh(page, '1920-page-end.png')
  await page.evaluate(() => window.scrollTo(0, 0))
  await sleep(350)

  // 1.5× 缩放 + 右侧贴边拖拽 + 菜单钳制
  await chooseScale(page, 1.5)
  await sleep(400)
  const scaled = await read(page)
  check('1920 1.5× 缩放：尺寸 144、持久化、仍受安全轨道约束', Math.round(scaled.fab.w) === 144 && scaled.storage.scale === '1.5' && scaled.fab.x + scaled.fab.w <= 1920 - 12 + 0.5 && scaled.fab.y === 1080 - 144 - 8, { fab: scaled.fab, storage: scaled.storage.scale })
  // 关闭散步，自由拖到右下，再检查菜单/气泡钳制
  await menuAction(page, 'patrol')
  await sleep(380)
  const b = await hoverPet(page)
  await page.mouse.down()
  await page.mouse.move(1910, 1070, { steps: 16 })
  await page.mouse.up()
  await sleep(140)
  const edge = await read(page)
  check('1920 拖拽越界：桌宠完全钳制在视口内', edge.fab.right <= 1920.5 && edge.fab.bottom <= 1080.5 && edge.fab.x + edge.fab.w <= 1920.5 && edge.fab.y + edge.fab.h <= 1080.5, edge.fab)
  await sleep(1100)
  const edgeSettled = await read(page)
  check('1920 松手重力落回底部安全停靠带', edgeSettled.fab.y === 1080 - edgeSettled.fab.h - 8 && edgeSettled.fab.bottom <= 1080.5 && edgeSettled.fab.x + edgeSettled.fab.w <= 1920 - 12 + 0.5, { fab: edgeSettled.fab, dockTop: edgeSettled.dockTop })
  await rightClickPet(page)
  const menuEdge = await read(page)
  check('1920 贴右下角右键菜单仍在视口内', menuEdge.menu && menuEdge.menu.x >= 8 && menuEdge.menu.y >= 8 && menuEdge.menu.right <= 1912 && menuEdge.menu.bottom <= 1072, menuEdge.menu)
  await sh(page, '1920-menu-at-edge.png')
  await page.keyboard.press('Escape')
  await sleep(200)
  // 右键悬停已触发一次悬停气泡并进入 7s 冷却；移开后等冷却结束再验证贴边悬停。
  await page.mouse.move(800, 400)
  await sleep(7200)
  await hoverPet(page)
  await sleep(320)
  const hoverEdge = await read(page)
  check('1920 贴边悬停：气泡/腮红在视口内', !!hoverEdge.bubble && hoverEdge.bubble.x >= 0 && hoverEdge.bubble.y >= 0 && hoverEdge.bubble.right <= 1920 && hoverEdge.bubble.bottom <= 1080 && hoverEdge.blushing, { bubble: hoverEdge.bubble, blushing: hoverEdge.blushing })
  await page.mouse.move(800, 400)
  await sleep(350)

  // 抽屉不挤压
  const before = await read(page)
  await menuAction(page, 'main')
  await page.waitForSelector('#xiaoxi-panel', { state: 'visible', timeout: 5000 })
  await sleep(480)
  const drawer = await read(page)
  check('1920 抽屉打开：主内容宽度不变、不挤压，单滚动容器', Math.abs(drawer.main.width - before.main.width) <= 0.5 && drawer.panel.position === 'fixed' && drawer.scrollables.length <= 1 && drawer.fabData.display === 'none', { before: before.main.width, after: drawer.main.width, scrollables: drawer.scrollables })
  await sh(page, '1920-drawer-open.png')
  await page.locator('.xiaoxi-panel__actions .xiaoxi-icon-btn').last().click()
  await sleep(500)
  // 恢复巡逻 + 缩放还原为 1×（便于收尾）
  await menuAction(page, 'patrol')
  await sleep(350)
  await chooseScale(page, 1)
  await sleep(350)
  const final = await read(page)
  check('1920 恢复 1× 后进入安全停靠栏且无横向溢出', final.bodyClass.includes('assistant-patrol-on') && final.fab.y >= final.dockTop && Math.round(final.fab.w) === 96 && final.overflowX === false, { fab: final.fab, dockTop: final.dockTop })
  check('1920 页面无脚本错误', errors.length === 0, errors)
  report.scenarios['1920x1080'] = r
  await ctx.close()
}

/* ====================================================================== 精灵资源安全回退 */
async function scenarioSpriteFallback() {
  // 1) 图集缺失：回退 idle 预切片，不出现破图
  const a = await openPage({ width: 1280, height: 720 }, { block: ['**/pet/xiaoxi-pet-sheet.png*'] })
  await closeGreeting(a.page)
  await sleep(900)
  const fallback1 = await read(a.page)
  check('图集缺失：回退 idle 预切片且无破图', fallback1.pet?.renderMode === 'slice' && /frames\/xiaoxi-pet-idle\.png/.test(fallback1.pet?.sliceSrc || '') && fallback1.fallbackBadge === false && fallback1.imgs.filter((i) => i.visible && i.nw === 0).length === 0, { pet: fallback1.pet, imgs: fallback1.imgs })
  await sh(a.page, '1280-sprite-fallback-slice.png')
  await a.ctx.close()

  // 2) 图集与 idle 预切片同时缺失：回退文字占位，不出现破图图标
  const b = await openPage({ width: 1280, height: 720 }, { block: ['**/pet/xiaoxi-pet-sheet.png*', '**/pet/frames/xiaoxi-pet-idle.png*'] })
  await closeGreeting(b.page)
  await sleep(1000)
  const fallback2 = await read(b.page)
  check('图集与 idle 切片均缺失：回退文字占位「小析」且无破图图标', fallback2.pet?.renderMode === 'text' && fallback2.pet?.fallback === '小析' && fallback2.imgs.every((i) => !i.visible || i.nw > 0), { pet: fallback2.pet, imgs: fallback2.imgs })
  await sh(b.page, '1280-sprite-fallback-text.png')
  await b.ctx.close()
}

/* ====================================================================== 运行 */
try {
  await scenarioDesktop1280()
  await scenarioWide1920()
  await scenarioSpriteFallback()
} catch (error) {
  report.errors.push({ name: 'FATAL', detail: String(error?.stack || error) })
  console.error('FATAL', error)
}
report.finishedAt = new Date().toISOString()
report.summary = { total: report.checks.length, passed: report.checks.filter((c) => c.ok).length, failed, errors: report.errors.length }
writeFileSync(resolve(OUT, 'result.json'), JSON.stringify(report, null, 2))
console.log('SUMMARY', JSON.stringify(report.summary))
for (const c of report.checks) {
  if (!c.ok) console.log('FAIL', c.name, '::', c.detail)
}
console.log('DONE errors:', report.errors.length)
await browser.close()
process.exit(failed > 0 || report.errors.some((e) => e.name === 'FATAL') ? 1 : 0)
