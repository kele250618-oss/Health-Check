// 小析全身落地桌宠验收：1280×720 / 1920×1080 / 500×800 边界翻面 / reduced-motion / 资源回退
// 覆盖：全身逐帧 PNG（object-fit: contain + 底边锚定 + 地面阴影脉动）、无徽标/帽子叠层、
// translate3d 行走 + 边界翻转、短巡逻/自然停步、悬停/菜单/抽屉/拖拽暂停、拖拽落地回弹、
// 点击/摸摸头/睡眠 zzZ 气泡、右键菜单（打开对话/散步模式/休息模式/重设大小 3 档/隐藏）、
// scale/patrol/hidden 持久化、抽屉不挤压单滚动、页尾零遮挡、帧加载失败回退。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs/evidence/xiaoxi-pet-grounded-20261230')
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

async function openPage(viewport, { block = [], init } = {}) {
  const ctx = await browser.newContext({ viewport })
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('xiaoxi.ui.skin.v1', 'cartoon')
      localStorage.setItem('hc.theme', 'light')
    } catch { /* ignore */ }
  })
  if (init) await ctx.addInitScript(init)
  const page = await ctx.newPage()
  // 禁用 HTTP 缓存：确保资源回退场景的图片拦截在不同场景间稳定生效。
  try {
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  } catch { /* 非 Chromium 环境忽略 */ }
  for (const pattern of block) {
    await page.route(pattern, (route) => {
      // 仅拦截图片资源；Vite 开发态同一路径也会作为 JS 模块被导入，误拦截会导致应用启动失败。
      if (route.request().resourceType() === 'image') return route.abort()
      return route.continue()
    })
  }
  const errors = []
  page.on('pageerror', (e) => errors.push('PAGE: ' + String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('favicon') && !m.text().includes('401') && !m.text().includes('Failed to load resource')) {
      errors.push('CONSOLE: ' + m.text().slice(0, 180))
    }
  })
  let loggedIn = false
  for (let attempt = 0; attempt < 3 && !loggedIn; attempt += 1) {
    await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
    try {
      await page.waitForSelector('.account', { timeout: 15000 })
    } catch (e) {
      console.log('LOGIN DEBUG url=', page.url(), 'body=', (await page.locator('body').innerText().catch(() => '')).slice(0, 200))
      throw e
    }
    await page.locator('.account', { hasText: 'student_a' }).first().click()
    await sleep(280)
    await page.locator('.login-submit').click()
    try {
      await page.waitForURL((u) => u.pathname !== '/login', { timeout: 12000 })
      loggedIn = true
    } catch {
      await sleep(600)
    }
  }
  if (!loggedIn) throw new Error('login failed after retries')
  await page.waitForLoadState('networkidle')
  await page.waitForSelector('.xiaoxi-fab', { state: 'attached', timeout: 15000 })
  await sleep(600)
  return { ctx, page, errors }
}

async function reloadPage(page) {
  await page.reload({ waitUntil: 'networkidle' })
  // 隐藏态刷新后桌宠保持 v-show=false，只等待 DOM 挂载（恢复入口可见）。
  await page.waitForSelector('.xiaoxi-fab', { state: 'attached', timeout: 15000 })
  await sleep(700)
}
async function closeGreeting(page) {
  const close = page.locator('.xiaoxi-greeting__close')
  if (await close.count()) {
    if (await close.first().isVisible().catch(() => false)) {
      await close.first().click()
      await sleep(380)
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
  await page.waitForSelector('.xiaoxi-pet-menu__sub [data-scale]', { state: 'visible', timeout: 3000 })
  await sleep(160)
}
async function chooseScale(page, scale) {
  await openSizeSubmenu(page)
  await page.locator(`.xiaoxi-pet-menu__sub [data-scale="${scale}"]`).click()
  await sleep(360)
}

async function read(page) {
  return page.evaluate(() => {
    const q = (s) => document.querySelector(s)
    const all = (s) => [...document.querySelectorAll(s)]
    const rect = (elOrSel) => {
      const el = typeof elOrSel === 'string' ? q(elOrSel) : elOrSel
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
    const petEl = q('.xiaoxi-fab .xiaoxi-pet')
    const imgEl = q('.xiaoxi-fab .xiaoxi-pet__frame')
    const facingEl = q('.xiaoxi-fab .xiaoxi-pet__facing')
    const shadowEl = q('.xiaoxi-fab .xiaoxi-pet__shadow')
    const shadowCs = shadowEl ? getComputedStyle(shadowEl) : null
    const imgCs = imgEl ? getComputedStyle(imgEl) : null
    const mainRect = main?.getBoundingClientRect()
    const fabRect = fab?.getBoundingClientRect()
    const dockTop = dock ? dock.getBoundingClientRect().top : null
    const coreSel = '.hero-card, .chart-card, .metric-grid, .fact-card, .el-table, table.item-table, .el-table__inner-wrapper, .page-head, .block__head, button.el-button--primary'
    const overlapAtFab = fabRect
      ? all(coreSel).filter((el) => {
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
    return {
      viewport: { w: innerWidth, h: innerHeight },
      fab: rect(fab),
      fabEdge: Boolean(fab?.classList.contains('xiaoxi-fab--edge')),
      fabStyle: fab?.getAttribute('style') || '',
      fabDisplay: fab ? getComputedStyle(fab).display : null,
      fabData: fab ? {
        state: fab.getAttribute('data-pet-state'), frame: fab.getAttribute('data-pet-frame'), sprite: fab.getAttribute('data-pet-sprite'),
        direction: fab.getAttribute('data-direction'), scale: fab.getAttribute('data-scale'),
        patrolIdle: fab.getAttribute('data-patrol-idle'), x: +fab.getAttribute('data-pet-x'), y: +fab.getAttribute('data-pet-y'),
      } : null,
      rootClass: root?.className || '',
      rootZ: root ? getComputedStyle(root).zIndex : null,
      bodyClass: document.body.className,
      main: main ? { ...rect(main), paddingBottom: getComputedStyle(main).paddingBottom, width: +main.getBoundingClientRect().width.toFixed(1) } : null,
      contentBottom: content ? +content.getBoundingClientRect().bottom.toFixed(1) : null,
      dockTop,
      dockH: dock ? +dock.getBoundingClientRect().height.toFixed(1) : null,
      panel: panel ? { ...rect(panel), position: getComputedStyle(panel).position } : null,
      menu: menu ? {
        ...rect(menu),
        labels: all('.xiaoxi-pet-menu__label').map((e) => e.textContent?.trim()),
        actions: all('.xiaoxi-pet-menu [data-action]').map((e) => e.getAttribute('data-action')),
      } : null,
      submenu: menu ? all('.xiaoxi-pet-menu__sub [data-scale]').map((e) => e.getAttribute('data-scale')) : [],
      bubble: bubble ? { ...rect(bubble), text: bubble.textContent?.trim(), kind: bubble.getAttribute('data-kind'), z: getComputedStyle(bubble).zIndex } : null,
      greeting: !!q('.xiaoxi-greeting'),
      pet: petEl ? {
        frame: petEl.getAttribute('data-frame'),
        requestedFrame: petEl.getAttribute('data-requested-frame'),
        renderMode: petEl.getAttribute('data-render-mode'),
        direction: petEl.getAttribute('data-direction'),
        motion: petEl.getAttribute('data-motion'),
        sleeping: petEl.getAttribute('data-sleeping'),
        classes: [...petEl.classList],
      } : null,
      img: imgEl ? {
        src: imgEl.getAttribute('src'), nw: imgEl.naturalWidth, nh: imgEl.naturalHeight,
        objectFit: imgCs.objectFit, objectPosition: imgCs.objectPosition,
        rect: rect(imgEl),
      } : null,
      facing: facingEl ? {
        classes: [...facingEl.classList],
        transform: getComputedStyle(facingEl).transform,
        rect: rect(facingEl),
      } : null,
      shadow: shadowEl ? {
        ...rect(shadowEl), animationName: shadowCs.animationName, animationDuration: shadowCs.animationDuration,
        opacity: shadowCs.opacity, motion: shadowEl.getAttribute('data-motion'),
      } : null,
      badgeCount: all('.xiaoxi-mascot__badge, .xiaoxi-mascot__pet-badge, .xiaoxi-mascot__accessory, .xiaoxi-mascot__prop--nightcap, .xiaoxi-mascot__prop--moon, .xiaoxi-mascot__prop--headband, .xiaoxi-mascot__prop--glasses').length,
      imgs: all('.xiaoxi-fab img').map((i) => ({ cls: i.className, src: i.getAttribute('src'), nw: i.naturalWidth, visible: !!(i.offsetWidth || i.offsetHeight || i.getClientRects().length) })),
      scrollables,
      overlapAtFab,
      overflowX: document.documentElement.scrollWidth > innerWidth + 1,
      storage: {
        scale: localStorage.getItem('xiaoxi.pet.scale.v1'),
        top: localStorage.getItem('xiaoxi.pet.topTier.v1'),
        patrol: localStorage.getItem('xiaoxi.pet.patrol.v1'),
        hidden: localStorage.getItem('xiaoxi.pet.hidden.v1'),
        position: localStorage.getItem('xiaoxi.fab.position.v1'),
        outfit: localStorage.getItem('xiaoxi.pet.outfit.v1'),
        accessories: localStorage.getItem('xiaoxi.pet.accessories.v1'),
      },
    }
  })
}

/* ====================================================================== 1280×720 */
async function scenarioDesktop1280() {
  const { ctx, page, errors } = await openPage({ width: 1280, height: 720 })
  const r = {}

  // ---- 全身落地渲染 / 无徽标帽子叠层
  const initial = await read(page)
  r.initial = initial
  check('1280 全身逐帧 PNG：<img> 加载成功且 object-fit: contain + bottom 对齐',
    !!initial.img && initial.img.nw > 0 && initial.img.objectFit === 'contain' && /(bottom|100%)/.test(initial.img.objectPosition),
    { img: initial.img })
  check('1280 帧资源来自 64 帧全身动作图（非半身贴图）', /frames-64\/r\d+c\d+/.test(initial.img?.src || ''), initial.img?.src)
  check('1280 底边锚定地面基线：FAB bottom = 720 - 8（巡逻安全停靠带偏移）', initial.fab && Math.abs(initial.fab.bottom - (720 - 8)) <= 0.6, { fab: initial.fab })
  check('1280 无圆形“休/运”徽标与帽子/月亮等配饰叠层', initial.badgeCount === 0, initial.badgeCount)
  check('1280 页面无半身贴图混入桌宠（仅 64 帧 img）', initial.imgs.length > 0 && initial.imgs.every((i) => /frames-64\//.test(i.src || '')), initial.imgs.map((i) => i.src))

  // 关闭主动问候，进入行走
  await closeGreeting(page)
  await sleep(400)
  const walking = await read(page)
  r.walking = walking
  check('1280 关闭问候后进入 walk：translate3d 定位 + 行走帧', walking.fabData.state === 'walk' && /translate3d\(/.test(walking.fabStyle) && /^walk_/.test(walking.pet?.frame || ''), { style: walking.fabStyle, frame: walking.pet?.frame, state: walking.fabData.state })
  check('1280 行走时地面阴影随步态脉动（animationName 含 xiaoxi-shadow-step）', /xiaoxi-shadow-step/.test(walking.shadow?.animationName || ''), walking.shadow)
  check('1280 阴影位于角色脚底（在 FAB 底部区域）', walking.shadow && walking.shadow.bottom <= walking.fab.bottom + 1 && walking.shadow.bottom >= walking.fab.bottom - 12, { shadow: walking.shadow, fab: walking.fab })
  check('1280 朝左行走：data-direction=left 且 facing 翻转（scaleX(-1)）', walking.fabData.direction === 'left' && walking.facing?.classes.includes('is-flipped') && /matrix\(-1/.test(walking.facing?.transform || ''), { dir: walking.fabData.direction, facing: walking.facing })

  // 行走采样（多帧 + 横坐标持续移动）
  const walkFrames = new Set()
  const xs = []
  for (let i = 0; i < 10; i += 1) {
    const s = await read(page)
    walkFrames.add(s.pet?.frame)
    xs.push(s.fabData.x)
    await sleep(150)
  }
  r.walkFrames = [...walkFrames]
  r.walkXs = xs
  check('1280 行走交替多帧（walk_1/walk_2/walk_3/walk_4）', [...walkFrames].filter((f) => /^walk_[1-4]$/.test(f || '')).length >= 2 && walkFrames.has('walk_1'), [...walkFrames])
  check('1280 行走时横坐标持续变化（translate3d 生效）', Math.max(...xs) - Math.min(...xs) > 20, { min: Math.min(...xs), max: Math.max(...xs) })

  // 短巡逻 → 自然停步 idle → 恢复巡逻
  let sawIdle = false
  let idleStable = false
  let resumed = false
  let pauseX = null
  let pauseSamples = 0
  for (let i = 0; i < 70; i += 1) {
    const s = await read(page)
    if (s.fabData.patrolIdle === 'true' || s.fabData.state === 'idle') {
      if (!sawIdle) { sawIdle = true; pauseX = s.fabData.x }
      if (s.fabData.state === 'idle' && s.pet?.frame === 'idle') {
        pauseSamples += 1
        if (pauseSamples >= 5) idleStable = true
      }
    } else if (sawIdle && s.fabData.state === 'walk' && s.fabData.patrolIdle === 'false') {
      resumed = true
      break
    }
    await sleep(150)
  }
  r.idlePause = { sawIdle, idleStable, resumed, pauseSamples, pauseX }
  check('1280 短巡逻后自然停步 idle（呼吸帧，位置保持）', sawIdle && idleStable, r.idlePause)
  check('1280 自然停步后自动恢复巡逻', resumed, r.idlePause)
  await sh(page, '1280-idle-pause-or-walk.png')

  // ---- 悬停：暂停 + 气泡 + 阴影呼吸
  await hoverPet(page)
  await sleep(260)
  const hover = await read(page)
  r.hover = hover
  check('1280 悬停暂停巡逻并显示 happy 挥手帧', hover.fabData.state !== 'walk' && hover.pet?.frame === 'wave_happy', { state: hover.fabData.state, frame: hover.pet?.frame })
  check('1280 悬停显示短语气泡（hover，自动收起）', !!hover.bubble && hover.bubble.kind === 'hover' && hover.bubble.text.length > 4, hover.bubble)
  check('1280 气泡在视口内且不裁切', hover.bubble && hover.bubble.x >= 0 && hover.bubble.y >= 0 && hover.bubble.right <= 1280 && hover.bubble.bottom <= 720, hover.bubble)
  // 悬停为 happy 挥手帧，不要求呼吸脉动；走路/休息的阴影脉动分别在 walk 与 rest 检查中验证。
  const hoverX = hover.fabData.x
  await sleep(450)
  const hover2 = await read(page)
  check('1280 悬停期间横坐标保持不动', Math.abs(hover2.fabData.x - hoverX) <= 0.8, { before: hoverX, after: hover2.fabData.x })
  await sh(page, '1280-hover-greeting-bubble.png')

  // 移开恢复；气泡自动收起
  await page.mouse.move(360, 300)
  await sleep(2600)
  const afterHover = await read(page)
  check('1280 移开后恢复散步且悬停气泡已自动收起', afterHover.bubble === null && (afterHover.fabData.state === 'walk' || afterHover.fabData.state === 'idle'), { bubble: afterHover.bubble, state: afterHover.fabData.state })
  await sleep(300)

  // ---- 右键菜单：必需项 / 3 档缩放 / 关闭规则 / 暂停
  await rightClickPet(page)
  const menu = await read(page)
  r.menu = menu
  const primaryFive = ['打开对话', '散步模式', '休息模式', '重设大小', '隐藏']
  check('1280 右键菜单首屏包含：打开对话 / 散步模式 / 休息模式 / 重设大小 / 隐藏', primaryFive.every((label) => menu.menu?.labels.includes(label)), menu.menu?.labels)
  check('1280 右键菜单必需项数据动作齐全', ['main', 'patrol', 'rest', 'size', 'hide'].every((a) => menu.menu?.actions.includes(a)), menu.menu?.actions)
  check('1280 菜单在视口内（贴右下角不裁切）', menu.menu && menu.menu.x >= 8 && menu.menu.y >= 8 && menu.menu.right <= 1272 && menu.menu.bottom <= 712, menu.menu)
  const menuX = menu.fabData.x
  await sleep(420)
  const menuLater = await read(page)
  check('1280 右键菜单打开时暂停巡逻', Math.abs(menuLater.fabData.x - menuX) <= 0.8, { before: menuX, after: menuLater.fabData.x })
  await sh(page, '1280-context-menu.png')
  // 点击外部关闭
  await page.mouse.click(380, 320)
  await sleep(220)
  check('1280 点击菜单外部关闭菜单', (await read(page)).menu === null, (await read(page)).menu)
  // Esc 关闭
  await rightClickPet(page)
  await page.keyboard.press('Escape')
  await sleep(220)
  check('1280 Esc 关闭菜单', (await read(page)).menu === null, (await read(page)).menu)
  // 页面滚动关闭
  await rightClickPet(page)
  await page.mouse.move(640, 360)
  await page.mouse.wheel(0, 420)
  await sleep(360)
  check('1280 页面滚动关闭菜单', (await read(page)).menu === null, (await read(page)).menu)
  await page.evaluate(() => window.scrollTo(0, 0))
  await sleep(260)

  // 重设大小：0.75 / 1.0 / 1.25 三档（持久化）
  await openSizeSubmenu(page)
  const sub = await read(page)
  r.submenu = sub.submenu
  check('1280 重设大小子菜单为 0.75× / 1.0× / 1.25× 三档', sub.submenu.length === 3 && ['0.75', '1', '1.25'].every((s) => sub.submenu.includes(s)), sub.submenu)
  await sh(page, '1280-size-submenu.png')
  await page.locator('.xiaoxi-pet-menu__sub [data-scale="1.25"]').click()
  await sleep(420)
  const s125 = await read(page)
  check('1280 选 1.25×：尺寸 120px、scale(1.25)、localStorage 持久化', s125.fabData.scale === '1.25' && Math.round(s125.fab.w) === 120 && /scale\(1\.25\)/.test(s125.fabStyle) && s125.storage.scale === '1.25', { w: s125.fab.w, style: s125.fabStyle, storage: s125.storage.scale })
  check('1280 缩放后底边仍锚定地面基线、横坐标在安全轨道内', Math.abs(s125.fab.bottom - (720 - 8)) <= 0.6 && s125.fabData.x >= 268 && s125.fabData.x + s125.fab.w <= 1280 - 12 + 0.6, s125.fab)
  await reloadPage(page)
  await closeGreeting(page)
  const r125 = await read(page)
  check('1280 刷新后缩放 1.25× 保持', r125.fabData.scale === '1.25' && Math.round(r125.fab.w) === 120 && r125.storage.scale === '1.25', { scale: r125.fabData.scale, w: r125.fab.w })

  // ---- 打开对话（菜单）→ 抽屉不挤压 + 单滚动；桌宠隐藏
  const beforeDrawer = await read(page)
  await menuAction(page, 'main')
  await page.waitForSelector('#xiaoxi-panel', { state: 'visible', timeout: 5000 })
  await sleep(500)
  const drawer = await read(page)
  r.drawer = { mainBefore: beforeDrawer.main.width, mainAfter: drawer.main.width, panel: drawer.panel, scrollables: drawer.scrollables, fabDisplay: drawer.fabDisplay }
  check('1280 菜单“打开对话”打开 AI 抽屉（fixed 浮层）', !!drawer.panel && drawer.panel.position === 'fixed', drawer.panel)
  check('1280 抽屉打开不挤压主内容（1024→1024）且为单滚动容器', Math.abs(drawer.main.width - beforeDrawer.main.width) <= 0.5 && drawer.scrollables.length <= 1, r.drawer)
  check('1280 抽屉打开时桌宠隐藏', drawer.fabDisplay === 'none', drawer.fabDisplay)
  await sh(page, '1280-drawer-open.png')
  await page.locator('.xiaoxi-panel__actions .xiaoxi-icon-btn').last().click()
  await sleep(520)
  const closed = await read(page)
  check('1280 关闭抽屉后桌宠重新显示并恢复散步', closed.fabDisplay !== 'none' && (closed.fabData.state === 'walk' || closed.fabData.state === 'idle'), { display: closed.fabDisplay, state: closed.fabData.state })

  // ---- 点击桌宠：短问候气泡（chat）+ 打开对话
  await sleep(300)
  await clickPet(page)
  await page.waitForSelector('#xiaoxi-panel', { state: 'visible', timeout: 5000 })
  await sleep(300)
  const clickGreet = await read(page)
  r.clickGreet = { bubble: clickGreet.bubble, panel: !!clickGreet.panel, fabDisplay: clickGreet.fabDisplay }
  check('1280 单击桌宠：短问候气泡（chat）自动展示，且气泡不被抽屉裁切', !!clickGreet.bubble && clickGreet.bubble.kind === 'chat' && clickGreet.bubble.text.length > 4 && clickGreet.bubble.x >= 0 && clickGreet.bubble.right <= 1280 && clickGreet.bubble.bottom <= 720, clickGreet.bubble)
  check('1280 单击同时打开对话抽屉、桌宠隐藏', !!clickGreet.panel && clickGreet.fabDisplay === 'none', r.clickGreet)
  await sh(page, '1280-click-greeting-bubble.png')
  await sleep(2300)
  const afterGreet = await read(page)
  check('1280 点击问候气泡自动收起（不常驻）', afterGreet.bubble === null, afterGreet.bubble)
  await page.keyboard.press('Escape')
  await sleep(520)

  // ---- 摸摸头（双击）：第二击收回抽屉 + pat 气泡 + 冷却
  await sleep(300)
  await dblClickPet(page)
  await sleep(430)
  const pat1 = await read(page)
  r.pat = pat1
  check('1280 双击摸摸头：收回刚开抽屉、摸摸头动作帧 + 腮红 + 气泡', !pat1.panel && pat1.fabData.state === 'react' && pat1.pet?.frame !== 'idle' && !!pat1.bubble && pat1.bubble.kind === 'pat', { panel: !!pat1.panel, state: pat1.fabData.state, frame: pat1.pet?.frame, bubble: pat1.bubble })
  check('1280 摸摸头气泡在视口内', pat1.bubble && pat1.bubble.x >= 0 && pat1.bubble.right <= 1280 && pat1.bubble.y >= 0 && pat1.bubble.bottom <= 720, pat1.bubble)
  await sh(page, '1280-pat-bubble.png')
  await sleep(2500)
  check('1280 摸摸头气泡自动收起', (await read(page)).bubble === null, (await read(page)).bubble)

  // ---- 休息模式：zzZ 气泡 + 睡眠帧 + 自动收起；再次点击唤醒
  await sleep(300)
  await menuAction(page, 'rest')
  await sleep(480)
  const rest = await read(page)
  r.rest = rest
  check('1280 休息模式：睡眠帧 + zzZ 气泡（自动收起，不常驻徽标）', ['sleep_pillow', 'sleep_blanket', 'nod_doze'].includes(rest.pet?.frame || '') && !!rest.bubble && /zzZ/.test(rest.bubble.text || '') && rest.badgeCount === 0, { frame: rest.pet?.frame, bubble: rest.bubble, badge: rest.badgeCount })
  check('1280 休息时阴影保持呼吸脉动（减少动态效果时除外）', /xiaoxi-shadow-breathe/.test(rest.shadow?.animationName || ''), rest.shadow)
  await sh(page, '1280-rest-zzz-bubble.png')
  await sleep(2900)
  check('1280 休息 zzZ 气泡自动收起', (await read(page)).bubble === null, (await read(page)).bubble)
  await menuAction(page, 'rest')
  await sleep(900)
  const woke = await read(page)
  check('1280 再次点击休息模式：唤醒并回到非睡眠状态', !['sleep_pillow', 'sleep_blanket', 'nod_doze'].includes(woke.pet?.frame || ''), woke.pet?.frame)

  // ---- 拖拽：暂停 + 惯性落地（底边锚定） + 落点持久化
  await sleep(400)
  await hoverPet(page)
  await page.mouse.down()
  await page.mouse.move(5, 5, { steps: 12 })
  await sleep(120)
  const dragging = await read(page)
  check('1280 拖拽中：坐标钳制在视口内且桌宠跟随光标', dragging.fab && dragging.fab.x >= -0.5 && dragging.fab.y >= -0.5 && dragging.fab.right <= 1280.5, dragging.fab)
  await page.mouse.up()
  await sleep(1200)
  const settled = await read(page)
  check('1280 松手平滑落地：底边回到地面基线、横坐标在安全轨道内', Math.abs(settled.fab.bottom - (720 - 8)) <= 0.8 && settled.fabData.x >= 268 - 1 && settled.fabData.x + settled.fab.w <= 1280 - 12 + 0.8, settled.fab)
  check('1280 落地后位置持久化（localStorage 可用）', !!settled.storage.position, settled.storage.position)
  await sh(page, '1280-drag-settled.png')

  // ---- 散步模式开关 + 持久化
  await menuAction(page, 'patrol')
  await sleep(420)
  const patrolOff = await read(page)
  check('1280 关闭散步模式：移除停靠栏与底部占位、隐藏状态标记为 off', patrolOff.dockH === null && patrolOff.main.paddingBottom === '0px' && patrolOff.storage.patrol === 'off', { dock: patrolOff.dockH, pad: patrolOff.main.paddingBottom, patrol: patrolOff.storage.patrol })
  await menuAction(page, 'patrol')
  await sleep(650)
  const patrolOn = await read(page)
  check('1280 开启散步模式：停靠栏 112 / 底部让出 112px / 恢复行走', patrolOn.dockH === 112 && patrolOn.main.paddingBottom === '112px' && patrolOn.storage.patrol === 'on' && (patrolOn.fabData.state === 'walk' || patrolOn.fabData.state === 'idle'), { dock: patrolOn.dockH, pad: patrolOn.main.paddingBottom, state: patrolOn.fabData.state })

  // ---- 隐藏（收进右侧侧边栏边缘标签）/ 恢复 + 持久化
  await menuAction(page, 'hide')
  await sleep(480)
  const hidden = await read(page)
  check('1280 隐藏：收进右侧边缘标签、无恢复胶囊、释放停靠栏/占位、持久化 hidden=1', hidden.fabDisplay !== 'none' && hidden.fabEdge && (await page.locator('.xiaoxi-pet-restore').count()) === 0 && hidden.storage.hidden === '1' && hidden.dockH === null && hidden.main.paddingBottom === '0px', { display: hidden.fabDisplay, edge: hidden.fabEdge, hidden: hidden.storage.hidden, dockH: hidden.dockH, pad: hidden.main.paddingBottom })
  await sh(page, '1280-hidden-edge-tab.png')
  await reloadPage(page)
  const hiddenReload = await read(page)
  check('1280 刷新后保持隐藏：仍为右侧边缘标签、无恢复胶囊', hiddenReload.fabDisplay !== 'none' && hiddenReload.fabEdge && (await page.locator('.xiaoxi-pet-restore').count()) === 0 && hiddenReload.storage.hidden === '1', { display: hiddenReload.fabDisplay, edge: hiddenReload.fabEdge, hidden: hiddenReload.storage.hidden })
  await page.locator('.xiaoxi-fab--edge').click()
  await sleep(600)
  const restoredPanel = await read(page)
  check('1280 点击边缘标签：清除 hidden 并展开问答面板', restoredPanel.panel !== null && restoredPanel.storage.hidden === null && !restoredPanel.fabEdge, { panel: !!restoredPanel.panel, hidden: restoredPanel.storage.hidden, edge: restoredPanel.fabEdge })
  if (restoredPanel.panel) {
    await page.locator('.xiaoxi-panel__actions .xiaoxi-icon-btn').last().click()
    await sleep(600)
  }
  const restored = await read(page)
  check('1280 关闭面板后：桌宠重新出现且保持 hidden 清除', restored.fabDisplay !== 'none' && !restored.fabEdge && restored.storage.hidden === null, { display: restored.fabDisplay, edge: restored.fabEdge, hidden: restored.storage.hidden })

  // 页尾零遮挡
  await closeGreeting(page)
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await sleep(520)
  const pageEnd = await read(page)
  check('1280 页尾核心内容不被停靠栏/桌宠遮挡（contentBottom ≤ dockTop，重叠 0）', pageEnd.contentBottom <= pageEnd.dockTop + 1 && pageEnd.overlapAtFab === 0, { contentBottom: pageEnd.contentBottom, dockTop: pageEnd.dockTop, overlap: pageEnd.overlapAtFab })
  await sh(page, '1280-page-end.png')
  await page.evaluate(() => window.scrollTo(0, 0))
  await sleep(300)

  check('1280 页面无脚本错误', errors.filter((e) => !/Failed to load resource/.test(e)).length === 0, errors)
  report.scenarios['1280x720'] = r
  await ctx.close()
}

/* ====================================================================== 1920×1080 */
async function scenarioWide1920() {
  const { ctx, page, errors } = await openPage({ width: 1920, height: 1080 })
  const r = {}
  const base = await read(page)
  r.base = base
  check('1920 全身落地：object-fit contain、底边 1080-8、停靠栏 112 / 主内容让出 112', base.img && base.img.objectFit === 'contain' && Math.abs(base.fab.bottom - (1080 - 8)) <= 0.6 && base.dockH === 112 && base.main.paddingBottom === '112px', { fab: base.fab, dock: base.dockH, pad: base.main.paddingBottom, img: base.img?.objectFit })
  check('1920 无徽标/帽子叠层', base.badgeCount === 0, base.badgeCount)
  await sh(page, '1920-walk-dock.png')
  await closeGreeting(page)
  await sleep(900)
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await sleep(520)
  const bottom = await read(page)
  check('1920 页尾零遮挡（contentBottom ≤ dockTop，核心重叠 0）', bottom.contentBottom <= bottom.dockTop + 1 && bottom.overlapAtFab === 0, { contentBottom: bottom.contentBottom, dockTop: bottom.dockTop, overlap: bottom.overlapAtFab })
  await sh(page, '1920-page-end.png')
  await page.evaluate(() => window.scrollTo(0, 0))
  await sleep(320)

  await chooseScale(page, 1.25)
  await sleep(420)
  const s125 = await read(page)
  check('1920 1.25× 缩放：尺寸 120、持久化、底边仍锚定地面基线', Math.round(s125.fab.w) === 120 && s125.storage.scale === '1.25' && Math.abs(s125.fab.bottom - (1080 - 8)) <= 0.6, { fab: s125.fab, storage: s125.storage.scale })

  // 拖到右下 → 落地 → 菜单/气泡钳制
  await hoverPet(page)
  await page.mouse.down()
  await page.mouse.move(1905, 1065, { steps: 14 })
  await page.mouse.up()
  await sleep(1300)
  const edge = await read(page)
  check('1920 拖拽越界后平滑落回地面基线（不裁出视口）', Math.abs(edge.fab.bottom - (1080 - 8)) <= 0.8 && edge.fab.right <= 1920 - 12 + 0.8 && edge.fab.x + edge.fab.w <= 1920 - 12 + 0.8, edge.fab)
  await rightClickPet(page)
  const menuEdge = await read(page)
  check('1920 贴右下角右键菜单仍在视口内', menuEdge.menu && menuEdge.menu.x >= 8 && menuEdge.menu.y >= 8 && menuEdge.menu.right <= 1912 && menuEdge.menu.bottom <= 1072, menuEdge.menu)
  await sh(page, '1920-menu-at-edge.png')
  await page.keyboard.press('Escape')
  await sleep(220)

  // 抽屉不挤压
  const before = await read(page)
  await menuAction(page, 'main')
  await page.waitForSelector('#xiaoxi-panel', { state: 'visible', timeout: 5000 })
  await sleep(480)
  const drawer = await read(page)
  check('1920 抽屉打开：fixed 浮层、主内容宽度不变、单滚动、桌宠隐藏', Math.abs(drawer.main.width - before.main.width) <= 0.5 && drawer.panel?.position === 'fixed' && drawer.scrollables.length <= 1 && drawer.fabDisplay === 'none', { before: before.main.width, after: drawer.main.width, scrollables: drawer.scrollables })
  await sh(page, '1920-drawer-open.png')
  await page.locator('.xiaoxi-panel__actions .xiaoxi-icon-btn').last().click()
  await sleep(500)

  // 回到 1× 并恢复巡逻
  await chooseScale(page, 1)
  await sleep(380)
  await sleep(300)
  const final = await read(page)
  check('1920 恢复 1× 后进入停靠栏/行走且无横向溢出', final.fabData.scale === '1' && final.overflowX === false && (final.fabData.state === 'walk' || final.fabData.state === 'idle'), { scale: final.fabData.scale, state: final.fabData.state, overflowX: final.overflowX })
  check('1920 页面无脚本错误', errors.length === 0, errors)
  report.scenarios['1920x1080'] = r
  await ctx.close()
}

/* ====================================================================== 500×800 边界翻面 */
async function scenarioEdgeFlip() {
  const { ctx, page } = await openPage({ width: 500, height: 800 })
  await closeGreeting(page)
  // 小屏默认安全角、不占底部
  const corner = await read(page)
  check('500 小屏默认右下安全角（无停靠栏、底边距 12）', corner.dockH === null && Math.abs(corner.fab.bottom - (800 - 12)) <= 0.8, { fab: corner.fab, dock: corner.dockH })
  await menuAction(page, 'patrol')
  await sleep(600)
  const leftWalk = await read(page)
  check('500 显式开启散步：停靠栏 112 / 底部让出 112 / 朝左行走并翻面', leftWalk.dockH === 112 && leftWalk.main.paddingBottom === '112px' && leftWalk.fabData.direction === 'left' && leftWalk.facing?.classes.includes('is-flipped'), { dock: leftWalk.dockH, dir: leftWalk.fabData.direction, facing: leftWalk.facing?.classes })
  const startX = leftWalk.fabData.x
  await sleep(600)
  const moved = await read(page)
  check('500 行走中横坐标减少（translate3d 有效）', moved.fabData.x < startX - 10, { startX, x: moved.fabData.x })
  // 拖到左边界附近松手：落地到停靠带左端并自动翻面朝右
  await hoverPet(page)
  await page.mouse.down()
  await page.mouse.move(40, 400, { steps: 10 })
  await page.mouse.up()
  await sleep(1500)
  const flipped = await read(page)
  check('500 左边界落地后自动翻面朝右（scaleX 取消、data-direction=right）', flipped.fabData.direction === 'right' && !flipped.facing?.classes.includes('is-flipped'), { dir: flipped.fabData.direction, facing: flipped.facing?.classes })
  const xAfterFlip = flipped.fabData.x
  await sleep(700)
  const rightMove = await read(page)
  check('500 翻面后向右继续行走（x 增大）', rightMove.fabData.x > xAfterFlip + 5, { before: xAfterFlip, after: rightMove.fabData.x })
  check('500 行走全程不越界、底边锚定 800-8', rightMove.fabData.x >= 12 - 1 && rightMove.fabData.x + rightMove.fab.w <= 500 - 12 + 1 && Math.abs(rightMove.fab.bottom - (800 - 8)) <= 0.8, { fab: rightMove.fab })
  await sh(page, '500-edge-flip.png')
  await ctx.close()
}

/* ====================================================================== reduced-motion */
async function scenarioReducedMotion() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('xiaoxi.ui.skin.v1', 'cartoon')
      localStorage.setItem('hc.theme', 'light')
    } catch { /* ignore */ }
  })
  const page = await ctx.newPage()
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.account', { timeout: 15000 })
  await page.locator('.account', { hasText: 'student_a' }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((u) => u.pathname !== '/login', { timeout: 20000 })
  await page.waitForLoadState('networkidle')
  await page.waitForSelector('.xiaoxi-fab', { state: 'visible', timeout: 15000 })
  await sleep(350)
  await closeGreeting(page)
  const base = await read(page)
  check('reduced-motion：不自动散步、无停靠栏/底部占位', base.dockH === null && base.bodyClass.includes('assistant-patrol-on') === false && base.main.paddingBottom === '0px', { dock: base.dockH, body: base.bodyClass, pad: base.main.paddingBottom })
  check('reduced-motion：地面阴影不播放脉动动画', base.shadow?.animationName === 'none', base.shadow)
  const x0 = base.fabData.x
  await sleep(1200)
  const later = await read(page)
  check('reduced-motion：桌宠位置保持静止', Math.abs(later.fabData.x - x0) <= 0.8, { before: x0, after: later.fabData.x })
  await sh(page, '1440-reduced-motion.png')
  // 显式开启散步：偏好保存但不移动
  await menuAction(page, 'patrol')
  await sleep(400)
  const on = await read(page)
  await sleep(900)
  const still = await read(page)
  check('reduced-motion：显式开启散步仅记录偏好，不产生位移', on.storage.patrol === 'on' && Math.abs(still.fabData.x - on.fabData.x) <= 0.8 && still.fabData.state !== 'walk', { patrol: on.storage.patrol, before: on.fabData.x, after: still.fabData.x, state: still.fabData.state })
  await ctx.close()
}

/* ====================================================================== 资源失败回退 + 无徽标/帽子（rest 套装） */
async function scenarioFallbackAndBadges() {
  // 1) 当前行走帧全部失败：回退 idle 帧（默认图），不出现破图
  const a = await openPage(
    { width: 1280, height: 720 },
    { block: ['**/frames-64/r0c1.png*', '**/frames-64/r0c2.png*', '**/frames-64/r0c3.png*', '**/frames-64/r0c4.png*'] },
  )
  await closeGreeting(a.page)
  let fallback = await read(a.page)
  for (let i = 0; i < 24 && fallback.pet?.renderMode !== 'fallback'; i += 1) {
    await sleep(150)
    fallback = await read(a.page)
  }
  check('帧加载失败：回退默认 idle 帧（r0c0）且无破图', fallback.pet?.renderMode === 'fallback' && ['idle'].includes(fallback.pet?.frame || '') && /r0c0\.png/.test(fallback.img?.src || '') && fallback.img?.nw > 0 && fallback.imgs.every((i) => i.nw > 0 || !i.visible), { pet: fallback.pet, img: fallback.img })
  await sh(a.page, '1280-fallback-idle.png')
  await a.ctx.close()

  // 2) 全部 64 帧失败：回退文字占位「小析」，无破图
  const b = await openPage({ width: 1280, height: 720 }, { block: ['**/frames-64/*'] })
  await closeGreeting(b.page)
  let textFallback = await read(b.page)
  for (let i = 0; i < 30 && textFallback.pet?.renderMode !== 'text'; i += 1) {
    await sleep(150)
    textFallback = await read(b.page)
  }
  check('全部帧加载失败：回退文字占位「小析」且无破图图标', textFallback.pet?.renderMode === 'text' && textFallback.imgs.filter((i) => i.visible && i.nw === 0).length === 0, { pet: textFallback.pet, imgs: textFallback.imgs })
  await sh(b.page, '1280-fallback-text.png')
  await b.ctx.close()

  // 3) 休息套装 + 配饰开启 + 问候展示：仍不渲染圆形“休”徽标/睡帽/月亮叠层
  const c = await openPage(
    { width: 1280, height: 720 },
    {
      init: () => {
        try {
          localStorage.setItem('xiaoxi.pet.outfit.v1', 'rest')
          localStorage.setItem('xiaoxi.pet.accessories.v1', 'on')
        } catch { /* ignore */ }
      },
    },
  )
  await sleep(700)
  const restOutfit = await read(c.page)
  check('休息套装/配饰开启时仍无“休”徽标、睡帽、月亮叠层', restOutfit.badgeCount === 0, restOutfit.badgeCount)
  check('休息套装下桌宠仍为 64 帧全身 PNG（非半身贴图）', /frames-64\/r\d+c\d+/.test(restOutfit.img?.src || '') && restOutfit.img?.nw > 0, restOutfit.img?.src)
  await sh(c.page, '1280-rest-outfit-no-badge.png')
  await c.ctx.close()
}

/* ====================================================================== 运行 */
const only = process.env.E2E_ONLY || ''
try {
  if (!only || only === '1280') await scenarioDesktop1280()
  if (!only || only === '1920') await scenarioWide1920()
  if (!only || only === 'flip') await scenarioEdgeFlip()
  if (!only || only === 'reduce') await scenarioReducedMotion()
  if (!only || only === 'fallback') await scenarioFallbackAndBadges()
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
