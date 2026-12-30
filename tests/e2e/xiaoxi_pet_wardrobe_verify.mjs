// 小析桌宠：安全停靠栏、约束散步、换装/配饰、双击摸摸头、隐藏/停靠、减少动态效果
// 真实 5173 前端 + 18080 后端，Edge headless，真实登录 student_a。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs/evidence/xiaoxi-pet-wardrobe-20261230')
mkdirSync(OUT, { recursive: true })
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { ranAt: new Date().toISOString(), env: { base: BASE, edge: EDGE, account: 'student_a' }, scenarios: {}, errors: [] }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function openPage(viewport, { reducedMotion, init } = {}) {
  const ctx = await browser.newContext({ viewport, reducedMotion: reducedMotion || 'no-preference' })
  if (init) await ctx.addInitScript(init)
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push('PAGE: ' + String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('favicon') && !m.text().includes('401')) errors.push('CONSOLE: ' + m.text().slice(0, 160))
  })
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.account', { timeout: 15000 })
  await page.locator('.account', { hasText: 'student_a' }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((u) => u.pathname !== '/login', { timeout: 20000 })
  await page.waitForLoadState('networkidle')
  await page.waitForSelector('.xiaoxi-fab', { state: 'visible', timeout: 15000 })
  return { ctx, page, errors }
}

async function closeGreeting(page) {
  const close = page.locator('.xiaoxi-greeting__close')
  if (await close.count()) {
    if (await close.first().isVisible().catch(() => false)) {
      await close.first().click()
      await sleep(320)
    }
  }
}

async function openWardrobe(page) {
  // 散步中的桌宠持续移动，先悬停暂停再用坐标右键，避免 Playwright 稳定性等待超时。
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await sleep(130)
  await page.mouse.click(x, y, { button: 'right' })
  await page.waitForSelector('.xiaoxi-pet-menu', { state: 'visible', timeout: 5000 })
  await page.locator('.xiaoxi-pet-menu [data-action="companion"]').click()
  await page.waitForSelector('.pet-wardrobe', { state: 'visible', timeout: 5000 })
  await sleep(250)
}

async function clickPet(page) {
  // 桌宠散步时持续移动：先悬停暂停再按坐标单击，避免 Playwright 稳定性等待期间桌宠走远。
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await sleep(140)
  const box2 = await page.locator('.xiaoxi-fab').boundingBox()
  await page.mouse.click(box2.x + box2.width / 2, box2.y + box2.height / 2)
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
    const main = q('.main')
    const content = q('.content')
    const dock = q('.xiaoxi-pet-dock')
    const bubble = q('.xiaoxi-pet-bubble')
    const panel = q('#xiaoxi-panel')
    const dockTop = dock ? dock.getBoundingClientRect().top : null
    const fabRect = fab ? fab.getBoundingClientRect() : null
    const coreSel = '.hero-card, .chart-card, .metric-grid, .fact-card, .el-table, table.item-table, .el-table__inner-wrapper, .page-head, .block__head, button.el-button--primary'
    const overlapAtBottom = fabRect
      ? [...document.querySelectorAll(coreSel)].filter((el) => {
          const b = el.getBoundingClientRect()
          if (b.width <= 0 || b.height <= 0 || b.bottom <= 0 || b.top >= innerHeight) return false
          return !(b.right <= fabRect.left || b.left >= fabRect.right || b.bottom <= fabRect.top || b.top >= fabRect.bottom)
        }).length
      : 0
    const mainCS = main ? getComputedStyle(main) : null
    return {
      viewport: { w: innerWidth, h: innerHeight },
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
      bodyClass: document.body.className,
      patrolOn: document.body.classList.contains('assistant-patrol-on'),
      dock: rect(dock),
      dockTop,
      main: main ? { left: +main.getBoundingClientRect().left.toFixed(1), paddingBottom: mainCS.paddingBottom } : null,
      contentBottom: content ? +content.getBoundingClientRect().bottom.toFixed(1) : null,
      fab: fabRect ? { ...rect(fab), display: getComputedStyle(fab).display } : null,
      fabClasses: fab ? [...fab.classList] : [],
      petState: fab?.getAttribute('data-pet-state') ?? null,
      petOutfit: fab?.getAttribute('data-pet-outfit') ?? null,
      outfitLabel: fab?.getAttribute('data-outfit-label') ?? null,
      direction: fab?.getAttribute('data-direction') ?? null,
      mascotOutfit: q('.xiaoxi-fab__mascot .xiaoxi-mascot')?.getAttribute('data-outfit') ?? null,
      mascotAccessories: q('.xiaoxi-fab__mascot .xiaoxi-mascot')?.getAttribute('data-accessories') ?? null,
      tooltip: fab ? { content: getComputedStyle(fab, '::after').content, opacity: getComputedStyle(fab, '::after').opacity } : null,
      bubble: rect(bubble),
      bubbleText: bubble ? bubble.innerText.replace(/\s+/g, ' ').trim() : null,
      panel: rect(panel),
      greeting: rect('.xiaoxi-greeting'),
      wardrobe: rect('.pet-wardrobe'),
      restore: rect('.xiaoxi-pet-restore'),
      lastAnnouncement: q('.el-message')?.innerText?.trim() ?? null,
      overlapAtBottom,
      focus: document.activeElement?.className ?? null,
      storage: {
        outfit: localStorage.getItem('xiaoxi.pet.outfit.v1'),
        accessories: localStorage.getItem('xiaoxi.pet.accessories.v1'),
        patrol: localStorage.getItem('xiaoxi.pet.patrol.v1'),
        hidden: localStorage.getItem('xiaoxi.pet.hidden.v1'),
      },
    }
  })
}

const sh = async (page, name) => page.screenshot({ path: resolve(OUT, name) })

/* ------------------------------------------------------------------ 1440 全流程 */
async function scenarioWide1440() {
  const { ctx, page, errors } = await openPage({ width: 1440, height: 900 })
  const r = { checks: {}, steps: [] }
  try {
    await page.goto(`${BASE}/student`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.xiaoxi-fab', { state: 'visible' })
    await closeGreeting(page)
    await page.mouse.move(10, 10)
    await sleep(500)
    const base = await read(page)
    r.base = base
    r.checks.dockReserved = base.patrolOn && base.main.paddingBottom === '112px' && base.dock?.h === 112
    r.checks.petInDockBand = !!base.fab && base.fab.y >= base.dockTop && base.fab.bottom <= base.viewport.h + 1
    r.checks.walking = base.petState === 'walk' && base.fabClasses.includes('xiaoxi-fab--walking')
    r.checks.tooltipLabel = base.outfitLabel === '运动装'
    await sh(page, '1440-walk-dock.png')
    await page.locator('.hero-grid').scrollIntoViewIfNeeded().catch(() => {})
    await sleep(350)
    await sh(page, '1440-score-area-with-dock.png')

    // 采样：位置持续变化且始终在轨道/停靠栏内；记录方向
    const samples = []
    for (let i = 0; i < 6; i++) {
      const s = await read(page)
      samples.push({ left: s.fab?.x, top: s.fab?.y, dir: s.direction, state: s.petState })
      await sleep(350)
    }
    r.samples = samples
    const trackLeft = base.main.left + 12
    r.checks.moving = new Set(samples.map((s) => s.left)).size >= 4
    r.checks.bounds = samples.every((s) => s.left >= trackLeft - 1 && s.left <= 1440 - 96 - 12 + 1 && s.top === 900 - 96 - 8)
    r.checks.stateWalk = samples.every((s) => s.state === 'walk')

    // 悬停：tooltip + 暂停（短于 550ms，不弹互动卡）
    const cur = await read(page)
    const hoverX = cur.fab.x + 48
    const hoverY = cur.fab.y + 48
    await page.mouse.move(hoverX, hoverY)
    await sleep(260)
    const hovered = await read(page)
    r.hover = hovered
    r.checks.hoverTooltip = hovered.tooltip?.opacity === '1' && hovered.tooltip?.content.includes('小析') && hovered.tooltip?.content.includes('运动装')
    const hoverLeft = hovered.fab.x
    await sleep(260)
    const hovered2 = await read(page)
    r.checks.hoverPausesWalk = hovered2.fab.x === hoverLeft && hovered2.petState !== 'walk'
    await page.mouse.move(10, 10)
    await sleep(450)
    const resumed = await read(page)
    r.checks.resumeAfterHover = resumed.fab.x !== hoverLeft && resumed.petState === 'walk'

    // 点击打开抽屉：桌宠隐藏、散步暂停；关闭后回到停靠栏继续
    const beforeOpen = (await read(page)).fab.x
    r.beforeOpen = beforeOpen
    await clickPet(page)
    await page.waitForSelector('#xiaoxi-panel', { state: 'visible' })
    await page.mouse.move(10, 10)
    await sleep(700)
    const open = await read(page)
    r.open = { fabDisplay: open.fab?.display, panel: !!open.panel, patrolOn: open.patrolOn, state: open.petState }
    r.checks.drawerHidesPet = open.fab?.display === 'none' && !!open.panel && open.petState !== 'walk'
    await sh(page, '1440-drawer-open.png')
    await page.locator('.xiaoxi-panel__actions .xiaoxi-icon-btn:last-child').click()
    await page.waitForSelector('#xiaoxi-panel', { state: 'detached', timeout: 5000 }).catch(() => {})
    await sleep(450)
    const closed = await read(page)
    r.afterDrawerClose = closed
    r.checks.resumeAfterDrawer = closed.fab?.display !== 'none' && Math.abs(closed.fab.x - beforeOpen) <= 90 && closed.fab?.y === 900 - 96 - 8 && closed.petState === 'walk'
    await sleep(450)
    r.checks.movesAfterDrawer = (await read(page)).fab.x !== closed.fab.x

    // 右键互动弹层：换装 + 配饰 + 持久化
    await page.mouse.move(10, 10)
    await openWardrobe(page)
    const wardrobe = await read(page)
    r.wardrobe = { greeting: wardrobe.greeting, panel: wardrobe.wardrobe }
    r.checks.wardrobeVisible = !!wardrobe.wardrobe && !!wardrobe.greeting && wardrobe.greeting.x >= 0 && wardrobe.greeting.right <= 1441
    await sh(page, '1440-wardrobe-popover.png')
    await page.locator('.pet-wardrobe__outfit[data-outfit="training"]').click()
    await sleep(250)
    const trained = await read(page)
    r.trained = { petOutfit: trained.petOutfit, mascotOutfit: trained.mascotOutfit, accessories: trained.mascotAccessories, storage: trained.storage, label: trained.outfitLabel }
    r.checks.outfitTraining = trained.petOutfit === 'training' && trained.mascotOutfit === 'training' && trained.storage.outfit === 'training' && trained.outfitLabel === '训练装'
    // 配饰关闭 → 再开启
    await page.locator('[aria-label="显示配饰"]').click()
    await sleep(200)
    const noAcc = await read(page)
    r.noAcc = { accessories: noAcc.mascotAccessories, storage: noAcc.storage.accessories }
    r.checks.accessoriesOff = noAcc.mascotAccessories === 'off' && noAcc.storage.accessories === 'off'
    await page.locator('[aria-label="显示配饰"]').click()
    await sleep(200)
    await sh(page, '1440-outfit-training.png')

    // 刷新后换装/配饰持久化
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForSelector('.xiaoxi-fab', { state: 'visible' })
    await closeGreeting(page)
    await page.mouse.move(10, 10)
    await sleep(350)
    const reloaded = await read(page)
    r.reloaded = { petOutfit: reloaded.petOutfit, mascotOutfit: reloaded.mascotOutfit, accessories: reloaded.mascotAccessories, storage: reloaded.storage }
    r.checks.persistedOutfit = reloaded.petOutfit === 'training' && reloaded.mascotOutfit === 'training' && reloaded.mascotAccessories === 'on' && reloaded.storage.outfit === 'training'

    // 停靠到角落
    await openWardrobe(page)
    await page.locator('.pet-wardrobe__action').nth(0).click()
    await sleep(350)
    await page.mouse.move(10, 10)
    const docked = await read(page)
    r.docked = { fab: docked.fab, patrolOn: docked.patrolOn, paddingBottom: docked.main.paddingBottom, storage: docked.storage, state: docked.petState }
    r.checks.dockCorner = docked.patrolOn === false && docked.main.paddingBottom === '0px' && Math.abs(docked.fab.x - (1440 - 96)) <= 1 && Math.abs(docked.fab.y - (900 - 96 - 12)) <= 1 && docked.storage.patrol === 'off'
    await sh(page, '1440-docked-corner.png')

    // 隐藏 → 恢复入口 → 恢复
    await openWardrobe(page)
    await page.locator('.pet-wardrobe__action').nth(1).click()
    await sleep(350)
    const hidden = await read(page)
    r.hidden = { fabDisplay: hidden.fab?.display, restore: hidden.restore, hiddenStorage: hidden.storage.hidden, patrolOn: hidden.patrolOn }
    r.checks.hidden = hidden.fab?.display === 'none' && !!hidden.restore && hidden.storage.hidden === '1' && hidden.patrolOn === false
    await sh(page, '1440-hidden-restore-chip.png')
    await page.locator('.xiaoxi-pet-restore').click()
    await page.mouse.move(10, 10)
    await sleep(350)
    const restored = await read(page)
    r.restored = { fabDisplay: restored.fab?.display, restore: restored.restore, hiddenStorage: restored.storage.hidden }
    r.checks.restored = restored.fab?.display !== 'none' && !restored.restore && restored.storage.hidden === null
  } catch (e) {
    r.error = String(e)
  } finally {
    r.errors = errors
    report.scenarios['1440x900'] = r
    await ctx.close()
  }
}

/* ------------------------------------------------------------------ 1920 基线 + 页尾无重叠 */
async function scenarioWide1920() {
  const { ctx, page, errors } = await openPage({ width: 1920, height: 1080 })
  const r = { checks: {} }
  try {
    await page.goto(`${BASE}/student`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.xiaoxi-fab', { state: 'visible' })
    await closeGreeting(page)
    await page.mouse.move(10, 10)
    await sleep(450)
    const base = await read(page)
    r.base = { fab: base.fab, dockTop: base.dockTop, main: base.main, patrolOn: base.patrolOn, state: base.petState }
    r.checks.dockReserved = base.patrolOn && base.main.paddingBottom === '112px' && base.dock?.h === 112
    r.checks.petInDockBand = base.fab.y >= base.dockTop && base.fab.bottom <= 1081
    r.checks.walking = base.petState === 'walk'
    await sh(page, '1920-walk-dock.png')
    // 滚到页尾：主内容底边应在停靠栏上沿之上，桌宠不与页尾内容交叠
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await sleep(500)
    const bottom = await read(page)
    r.bottom = { contentBottom: bottom.contentBottom, dockTop: bottom.dockTop, fab: bottom.fab, overlap: bottom.overlapAtBottom }
    r.checks.pageEndClear = bottom.contentBottom <= bottom.dockTop + 1
    r.checks.noOverlapAtPageEnd = bottom.overlapAtBottom === 0
    await sh(page, '1920-page-end-dock.png')
  } catch (e) {
    r.error = String(e)
  } finally {
    r.errors = errors
    report.scenarios['1920x1080'] = r
    await ctx.close()
  }
}

/* ------------------------------------------------------------------ 390 小屏默认安全停靠 */
async function scenarioMobile() {
  const { ctx, page, errors } = await openPage({ width: 390, height: 844 })
  const r = { checks: {} }
  try {
    await page.goto(`${BASE}/student`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.xiaoxi-fab', { state: 'visible' })
    await closeGreeting(page)
    await page.mouse.move(10, 10)
    await sleep(400)
    const base = await read(page)
    r.base = { fab: base.fab, patrolOn: base.patrolOn, dock: base.dock, paddingBottom: base.main.paddingBottom, state: base.petState, overflow: base.overflow }
    r.checks.noPatrolByDefault = base.patrolOn === false && !base.dock && base.main.paddingBottom === '0px'
    // ≤480px 时 FAB 视觉尺寸为 84×84；安全停靠=贴右、距底 12px
    r.checks.safeCorner = Math.abs(base.fab.x + base.fab.w - 390) <= 1 && Math.abs(base.fab.y + base.fab.h - (844 - 12)) <= 1
    r.checks.noHorizontalOverflow = base.overflow === false
    await sh(page, '390-safe-corner.png')

    await openWardrobe(page)
    const w = await read(page)
    r.wardrobe = { greeting: w.greeting, panel: w.wardrobe }
    r.checks.popoverInViewport = !!w.greeting && w.greeting.x >= 0 && w.greeting.right <= 391 && w.greeting.y >= 0 && w.greeting.bottom <= 845
    await page.locator('.pet-wardrobe__outfit[data-outfit="review"]').click()
    await sleep(250)
    const reviewed = await read(page)
    r.review = { outfit: reviewed.petOutfit, mascot: reviewed.mascotOutfit, storage: reviewed.storage }
    r.checks.outfitReview = reviewed.petOutfit === 'review' && reviewed.mascotOutfit === 'review' && reviewed.storage.outfit === 'review'
    await sh(page, '390-wardrobe-popover.png')
    // 显式开启散步：出现底部安全栏并移动
    await page.locator('[aria-label="桌面散步模式"]').click()
    await sleep(250)
    await page.locator('.xiaoxi-greeting__close').click().catch(() => {})
    await page.mouse.move(10, 10)
    await sleep(550)
    const walking = await read(page)
    r.walking = { patrolOn: walking.patrolOn, dock: walking.dock, dockTop: walking.dockTop, fab: walking.fab, state: walking.petState, paddingBottom: walking.main.paddingBottom }
    r.checks.mobileExplicitPatrol = walking.patrolOn === true && walking.dock?.h === 112 && walking.main.paddingBottom === '112px' && walking.fab.y >= walking.dockTop && walking.fab.bottom <= 845
    r.checks.mobileNoOverflowInPatrol = walking.overflow === false
    await sh(page, '390-patrol-dock.png')
  } catch (e) {
    r.error = String(e)
  } finally {
    r.errors = errors
    report.scenarios['390x844'] = r
    await ctx.close()
  }
}

/* ------------------------------------------------------------------ 窄屏显式散步：真实边界反向 */
async function scenarioFlip() {
  const { ctx, page, errors } = await openPage({ width: 500, height: 800 }, {
    init: () => { localStorage.setItem('xiaoxi.pet.patrol.v1', 'on') },
  })
  const r = { checks: {}, samples: [] }
  try {
    await page.goto(`${BASE}/student`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.xiaoxi-fab', { state: 'visible' })
    await closeGreeting(page)
    await page.mouse.move(10, 10)
    await sleep(300)
    const start = await read(page)
    r.start = { fab: start.fab, direction: start.direction, dock: start.dock, state: start.petState, patrolOn: start.patrolOn }
    const t0 = Date.now()
    let flipped = false
    let last = start
    while (Date.now() - t0 < 11000) {
      await sleep(240)
      last = await read(page)
      r.samples.push({ t: Date.now() - t0, left: last.fab.x, dir: last.direction, state: last.petState })
      if (last.direction === 'right') { flipped = true; break }
    }
    r.end = { fab: last.fab, direction: last.direction, dockTop: last.dockTop, state: last.petState }
    const leftBound = 12
    r.checks.startedWalkingLeft = start.direction === 'left' && start.fab.x <= 500 - 96 - 12 + 1
    // 方向翻转发生在左边界；采样间隔 240ms（≈15px），允许翻转后已向右走一小段
    r.checks.flippedAtLeftEdge = flipped && last.direction === 'right' && last.fab.x <= leftBound + 40
    await sleep(700)
    const after = await read(page)
    r.afterFlip = { fab: after.fab, direction: after.direction }
    r.checks.movesRightAfterFlip = after.direction === 'right' && after.fab.x > last.fab.x
    r.checks.staysInBounds = after.fab.x >= leftBound - 1 && after.fab.x <= 500 - 96 - 12 + 1 && after.fab.y >= after.dockTop
    await sh(page, '500-flip-at-edge.png')
  } catch (e) {
    r.error = String(e)
  } finally {
    r.errors = errors
    report.scenarios['500x800-flip'] = r
    await ctx.close()
  }
}

/* ------------------------------------------------------------------ 双击摸摸头 + 冷却 */
async function scenarioPat() {
  const { ctx, page, errors } = await openPage({ width: 1440, height: 900 })
  const r = { checks: {} }
  const center = async () => {
    const b = await page.locator('.xiaoxi-fab').boundingBox()
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  }
  const dbl = async () => {
    const c = await center()
    await page.mouse.move(c.x, c.y)
    await sleep(90)
    const c2 = await center()
    await page.mouse.dblclick(c2.x, c2.y, { delay: 55 })
    await page.mouse.move(10, 10)
  }
  try {
    await page.goto(`${BASE}/student`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.xiaoxi-fab', { state: 'visible' })
    await closeGreeting(page)
    await page.mouse.move(10, 10)
    await sleep(450)

    const t0 = Date.now()
    await dbl()
    await sleep(520)
    const first = await read(page)
    r.first = { bubble: first.bubble, bubbleText: first.bubbleText, state: first.petState, panel: !!first.panel, dockTop: first.dockTop, fab: first.fab, classes: first.fabClasses }
    r.checks.doubleClickPat = first.petState === 'react' || first.petState === 'happy'
    r.checks.patBubbleShown = !!first.bubble && first.bubbleText.length > 2 && first.bubbleText.includes('摸')
    r.checks.patBubbleInsideDockBand = !!first.bubble && first.bubble.y >= first.dockTop - 1 && first.bubble.bottom <= 901
    r.checks.patClosesDrawer = !first.panel
    await sh(page, '1440-pat-bubble.png')

    // 气泡 2.6s 后自动收起；冷却 4s 未到再双击 → 有表情、无气泡
    await sleep(2500)
    const mid = await read(page)
    r.mid = { bubble: mid.bubble, state: mid.petState }
    r.checks.bubbleAutoHidden = !mid.bubble
    await dbl()
    await sleep(520)
    const second = await read(page)
    r.second = { bubble: second.bubble, state: second.petState, panel: !!second.panel }
    r.checks.cooldownSuppressesBubble = !second.bubble && (second.petState === 'react' || second.petState === 'happy') && !second.panel
    // 等冷却结束（>4s）后再双击 → 重新弹气泡
    const waitMore = Math.max(0, 4500 - (Date.now() - t0))
    await sleep(waitMore)
    await dbl()
    await sleep(520)
    const third = await read(page)
    r.third = { bubble: third.bubble, state: third.petState, panel: !!third.panel }
    r.checks.bubbleAfterCooldown = !!third.bubble && (third.petState === 'react' || third.petState === 'happy')
  } catch (e) {
    r.error = String(e)
  } finally {
    r.errors = errors
    report.scenarios['1440x900-pat'] = r
    await ctx.close()
  }
}

/* ------------------------------------------------------------------ prefers-reduced-motion */
async function scenarioReduced() {
  const { ctx, page, errors } = await openPage({ width: 1440, height: 900 }, { reducedMotion: 'reduce' })
  const r = { checks: {} }
  try {
    await page.goto(`${BASE}/student`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.xiaoxi-fab', { state: 'visible' })
    await closeGreeting(page)
    await page.mouse.move(10, 10)
    await sleep(450)
    const base = await read(page)
    r.base = { fab: base.fab, patrolOn: base.patrolOn, dock: base.dock, paddingBottom: base.main.paddingBottom, state: base.petState, classes: base.fabClasses, tooltip: base.tooltip }
    r.checks.noPatrol = base.patrolOn === false && !base.dock && base.main.paddingBottom === '0px'
    r.checks.safeCorner = Math.abs(base.fab.x - (1440 - 96)) <= 1 && Math.abs(base.fab.y - (900 - 96 - 12)) <= 1
    r.checks.noWalkAnimationClass = !base.fabClasses.includes('xiaoxi-fab--walking') && base.petState !== 'walk'
    await sleep(1000)
    const later = await read(page)
    r.later = { fab: later.fab, state: later.petState }
    r.checks.noMovement = later.fab.x === base.fab.x && later.fab.y === base.fab.y
    await sh(page, '1440-reduced-motion.png')

    await openWardrobe(page)
    const note = await page.locator('[aria-label="桌面散步模式"] small').innerText()
    r.note = note
    r.checks.noteExplainsReducedMotion = note.includes('减少动态效果')
    await page.locator('[aria-label="桌面散步模式"]').click()
    await sleep(700)
    await page.locator('.xiaoxi-greeting__close').click().catch(() => {})
    await page.mouse.move(10, 10)
    await sleep(600)
    const toggled = await read(page)
    r.toggled = { patrolOn: toggled.patrolOn, dock: toggled.dock, fab: toggled.fab, state: toggled.petState, storage: toggled.storage, announcement: toggled.lastAnnouncement }
    r.checks.explicitPatrolStillStatic = toggled.patrolOn === false && !toggled.dock && toggled.fab.x === base.fab.x && toggled.fab.y === base.fab.y && toggled.state !== 'walk'
    r.checks.prefPersistedButStatic = toggled.storage.patrol === 'on'
    await sh(page, '1440-reduced-motion-after-toggle.png')
  } catch (e) {
    r.error = String(e)
  } finally {
    r.errors = errors
    report.scenarios['1440x900-reduced'] = r
    await ctx.close()
  }
}

try {
  await scenarioWide1440()
  await scenarioWide1920()
  await scenarioMobile()
  await scenarioFlip()
  await scenarioPat()
  await scenarioReduced()
  writeFileSync(resolve(OUT, 'result.json'), JSON.stringify(report, null, 2))
  console.log('DONE errors:', report.errors.length)
  for (const [k, v] of Object.entries(report.scenarios)) {
    const fails = Object.entries(v.checks || {}).filter(([, ok]) => !ok).map(([n]) => n)
    console.log(`[${k}] checks=${Object.keys(v.checks || {}).length} fails=${fails.join(',') || 'none'} err=${v.error || ''} pageErrs=${(v.errors || []).length}`)
  }
} finally {
  await browser.close()
}
