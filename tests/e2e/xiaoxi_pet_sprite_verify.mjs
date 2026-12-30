// 小析 12 帧雪碧图浏览器验收：1280×720 / 1920×1080 下帧对齐、无串图、无破图、抽屉不挤压主内容
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-pet-sprite-20261230')
mkdirSync(OUT, { recursive: true })
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const FRAMES = [
  ['idle', '0% 0%'],
  ['walk1', '50% 0%'],
  ['walk2', '100% 0%'],
  ['run', '0% 33.333%'],
  ['chat_greet', '50% 33.333%'],
  ['ask_doubt', '100% 33.333%'],
  ['analyze', '0% 66.666%'],
  ['point_tip', '50% 66.666%'],
  ['hydrate', '100% 66.666%'],
  ['happy', '0% 100%'],
  ['exhausted', '50% 100%'],
  ['sleep', '100% 100%'],
]

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { ranAt: new Date().toISOString(), base: BASE, viewports: [], contactSheetOk: false }
const failures = []
const assert = (cond, msg) => {
  if (!cond) failures.push(msg)
}

async function loginStudent(page) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.locator('.account', { hasText: 'student_a' }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((u) => new URL(u).pathname !== '/login', { timeout: 20000 })
  await page.waitForLoadState('networkidle')
  await page.waitForSelector('.xiaoxi-fab .xiaoxi-pet__sprite', { timeout: 15000 })
  if (await page.locator('.xiaoxi-greeting__close').count()) {
    await page.locator('.xiaoxi-greeting__close').first().click().catch(() => {})
  }
  await page.addStyleTag({ content: '.xiaoxi-greeting{display:none!important}' })
  await page.waitForTimeout(500)
}

async function closeMenuOrPanel(page) {
  await page.keyboard.press('Escape')
  await page.waitForTimeout(260)
}

async function openPetMenu(page) {
  if (await page.locator('#xiaoxi-panel').count()) {
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
  }
  await page.locator('.xiaoxi-fab').click({ button: 'right', force: true })
  await page.waitForSelector('.xiaoxi-pet-menu')
}

for (const vp of [
  { name: '1280x720', width: 1280, height: 720 },
  { name: '1920x1080', width: 1920, height: 1080 },
]) {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } })
  await context.addInitScript(() => {
    localStorage.setItem('xiaoxi.ui.skin.v1', 'cartoon')
    localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
    localStorage.setItem('xiaoxi.pet.hidden.v1', 'false')
    localStorage.removeItem('xiaoxi.pet.activityMode.v1')
  })
  const page = await context.newPage()
  const pageErrors = []
  const badResponses = []
  page.on('pageerror', (e) => pageErrors.push(String(e)))
  page.on('response', (r) => {
    if (r.status() >= 400 && /\/static\/assistant\/pet\//.test(r.url())) badResponses.push(`${r.status()} ${r.url()}`)
  })
  await loginStudent(page)

  const vpReport = { ...vp, errors: pageErrors, badResponses, frames: {}, checks: {} }

  // 资源：图集与 12 张预切片自然尺寸与 HTTP 状态
  const assetInfo = await page.evaluate(async (frames) => {
    const load = (src) => new Promise((res) => {
      const img = new Image()
      img.onload = () => res({ src, w: img.naturalWidth, h: img.naturalHeight, ok: img.naturalWidth > 0 })
      img.onerror = () => res({ src, w: 0, h: 0, ok: false })
      img.src = src
    })
    const atlas = await load('/static/assistant/pet/xiaoxi-pet-sheet.png?v=20261230')
    const slices = []
    for (const [id] of frames) slices.push(await load(`/static/assistant/pet/frames/xiaoxi-pet-${id}.png?v=20261230`))
    return { atlas, slices }
  }, FRAMES)
  vpReport.assets = assetInfo
  assert(assetInfo.atlas.ok && assetInfo.atlas.w === 960 && assetInfo.atlas.h === 1280, `${vp.name}: 图集尺寸异常 ${JSON.stringify(assetInfo.atlas)}`)
  assert(assetInfo.slices.every((s) => s.ok && s.w === 320 && s.h === 320), `${vp.name}: 预切片尺寸/加载异常`)
  assert(badResponses.length === 0, `${vp.name}: 图片资源 HTTP 错误 ${badResponses.join(', ')}`)

  // 初始帧：CSS 雪碧图、命中 300% 400%、底边基线、无旧徽章
  const initial = await page.evaluate(() => {
    const fab = document.querySelector('.xiaoxi-fab')
    const pet = fab?.querySelector('.xiaoxi-pet')
    const sprite = fab?.querySelector('.xiaoxi-pet__sprite')
    const shadow = fab?.querySelector('.xiaoxi-pet__shadow')
    const cs = sprite ? getComputedStyle(sprite) : null
    const rect = sprite?.getBoundingClientRect()
    const fabRect = fab?.getBoundingClientRect()
    return {
      frame: pet?.getAttribute('data-frame'),
      mode: pet?.getAttribute('data-render-mode'),
      bgSize: cs?.backgroundSize,
      bgPos: cs?.backgroundPosition,
      bgImage: cs?.backgroundImage,
      spriteRect: rect ? { w: rect.width, h: rect.height, left: rect.left, top: rect.top, bottom: rect.bottom } : null,
      fabRect: fabRect ? { w: fabRect.width, h: fabRect.height, left: fabRect.left, top: fabRect.top } : null,
      shadowMotion: shadow?.getAttribute('data-motion'),
      legacyMascot: Boolean(fab?.querySelector('.xiaoxi-mascot')),
      legacyBadge: Boolean(fab?.querySelector('.xiaoxi-mascot__pet-badge, .xiaoxi-mascot__pet-spark, .xiaoxi-mascot__pet-zzz')),
      fill: cs?.backgroundColor,
      spriteBgImage: cs?.backgroundImage,
    }
  })
  vpReport.checks.initial = initial
  assert(initial.frame === 'idle' && initial.mode === 'sprite', `${vp.name}: 初始帧/模式异常 ${JSON.stringify(initial)}`)
  assert(/300%\s+400%/.test(initial.bgSize || ''), `${vp.name}: background-size 不是 300% 400% (${initial.bgSize})`)
  assert(/0%\s+0%/.test(initial.bgPos || ''), `${vp.name}: idle 定位异常 (${initial.bgPos})`)
  assert(initial.spriteRect && Math.abs(initial.spriteRect.w - initial.spriteRect.h) <= 1.5, `${vp.name}: 雪碧图舞台非正方形 ${JSON.stringify(initial.spriteRect)}`)
  assert(!initial.legacyMascot && !initial.legacyBadge, `${vp.name}: 仍存在旧圆形/徽章叠层`)
  assert(initial.shadowMotion === 'still', `${vp.name}: 初始阴影档位异常 ${initial.shadowMotion}`)
  await page.screenshot({ path: `${OUT}/${vp.name}-01-idle.png` })

  // 12 帧 CSS 定位接触表：验证无邻格串图/裁切
  const sheetInfo = await page.evaluate((frames) => {
    document.getElementById('__pet-sheet-probe')?.remove()
    const wrap = document.createElement('div')
    wrap.id = '__pet-sheet-probe'
    wrap.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff;padding:12px;display:grid;grid-template-columns:repeat(4,128px);gap:8px;border:1px solid #999'
    frames.forEach(([id, pos]) => {
      const cell = document.createElement('div')
      cell.style.cssText = 'width:128px;height:128px;background:#f4faf7;border:1px solid #d8e8e1;position:relative'
      const sprite = document.createElement('div')
      sprite.dataset.frame = id
      sprite.style.cssText = `width:128px;height:128px;background-image:url('/static/assistant/pet/xiaoxi-pet-sheet.png?v=20261230');background-size:300% 400%;background-repeat:no-repeat;background-position:${pos}`
      const label = document.createElement('span')
      label.textContent = id
      label.style.cssText = 'position:absolute;left:4px;bottom:2px;font-size:10px;color:#234;background:#fff8'
      cell.append(sprite, label)
      wrap.append(cell)
    })
    document.body.append(wrap)
    return { count: wrap.children.length, rect: wrap.getBoundingClientRect().toJSON() }
  }, FRAMES)
  vpReport.checks.contactSheet = sheetInfo
  assert(sheetInfo.count === 12, `${vp.name}: 接触表帧数异常`)
  await page.screenshot({ path: `${OUT}/${vp.name}-02-contact-sheet-12-frames.png`, clip: { x: 0, y: 0, width: 570, height: 460 } })
  await page.evaluate(() => document.getElementById('__pet-sheet-probe')?.remove())

  // 打开抽屉：fixed 浮层，不改变主内容宽度
  const beforeOpen = await page.evaluate(() => {
    const main = document.querySelector('.main')
    const content = document.querySelector('#main')
    const rect = (el) => (el ? el.getBoundingClientRect().toJSON() : null)
    return { main: rect(main), content: rect(content), scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }
  })
  await page.locator('.xiaoxi-fab').click()
  await page.waitForSelector('#xiaoxi-panel')
  await page.waitForTimeout(450)
  const afterOpen = await page.evaluate(() => {
    const main = document.querySelector('.main')
    const content = document.querySelector('#main')
    const panel = document.querySelector('#xiaoxi-panel')
    const cs = panel ? getComputedStyle(panel) : null
    const rect = (el) => (el ? el.getBoundingClientRect().toJSON() : null)
    return {
      main: rect(main), content: rect(content), panel: rect(panel),
      panelPosition: cs?.position, panelZ: cs?.zIndex, panelWidth: cs?.width,
      scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth,
      brandPet: Boolean(panel?.querySelector('.xiaoxi-brand__mascot .xiaoxi-pet__sprite')),
      brandLegacy: Boolean(panel?.querySelector('.xiaoxi-brand__mascot .xiaoxi-mascot')),
      panelOverflow: panel ? panel.scrollWidth > panel.clientWidth + 1 : null,
    }
  })
  vpReport.checks.drawer = { beforeOpen, afterOpen }
  assert(afterOpen.panelPosition === 'fixed', `${vp.name}: 抽屉不是 fixed 浮层 (${afterOpen.panelPosition})`)
  assert(Math.abs(afterOpen.content.width - beforeOpen.content.width) <= 1, `${vp.name}: 打开抽屉后主内容宽度被挤压 ${beforeOpen.content.width} -> ${afterOpen.content.width}`)
  assert(Math.abs(afterOpen.main.width - beforeOpen.main.width) <= 1, `${vp.name}: 打开抽屉后 .main 宽度变化 ${beforeOpen.main.width} -> ${afterOpen.main.width}`)
  assert(afterOpen.panel.right <= vp.width + 1 && afterOpen.panel.left >= -1, `${vp.name}: 抽屉超出视口 ${JSON.stringify(afterOpen.panel)}`)
  assert(afterOpen.brandPet && !afterOpen.brandLegacy, `${vp.name}: 抽屉品牌位未使用 12 帧雪碧图`)
  assert(afterOpen.panelOverflow === false, `${vp.name}: 抽屉内容横向溢出`)
  await page.screenshot({ path: `${OUT}/${vp.name}-03-drawer-open.png` })
  await closeMenuOrPanel(page)

  // 右键菜单：标签与缩放三档
  await openPetMenu(page)
  const menu = await page.evaluate(() => {
    const labels = [...document.querySelectorAll('.xiaoxi-pet-menu__label')].map((el) => el.textContent.trim())
    const actions = [...document.querySelectorAll('.xiaoxi-pet-menu__item')].map((el) => el.getAttribute('data-action'))
    return { labels, actions }
  })
  await page.locator('.xiaoxi-pet-menu [data-action="size"]').click()
  await page.waitForTimeout(120)
  const scaleOptions = await page.evaluate(() => [...document.querySelectorAll('.xiaoxi-pet-menu__sub-item')].map((el) => ({ scale: el.getAttribute('data-scale'), text: el.textContent.trim() })))
  vpReport.checks.menu = { ...menu, scaleOptions }
  for (const required of ['打开对话', '重设大小', '散步模式', '运动休闲', '休息模式', '隐藏']) {
    assert(menu.labels.includes(required), `${vp.name}: 右键菜单缺少「${required}」: ${menu.labels.join(',')}`)
  }
  assert(JSON.stringify(scaleOptions.map((o) => o.scale)) === JSON.stringify(['0.75', '1', '1.25']), `${vp.name}: 缩放菜单应仅三档，实际 ${JSON.stringify(scaleOptions)}`)
  await page.screenshot({ path: `${OUT}/${vp.name}-04-context-menu.png` })
  await closeMenuOrPanel(page)

  // 运动休闲 / 休息模式切换与持久化
  await openPetMenu(page)
  await page.locator('.xiaoxi-pet-menu [data-action="leisure"]').click()
  await page.waitForTimeout(220)
  const leisure = await page.evaluate(() => ({
    frame: document.querySelector('.xiaoxi-fab')?.getAttribute('data-pet-frame'),
    activity: document.querySelector('.xiaoxi-fab')?.getAttribute('data-activity-mode'),
    saved: localStorage.getItem('xiaoxi.pet.activityMode.v1'),
    bubble: document.querySelector('.xiaoxi-pet-bubble')?.textContent?.trim() || '',
  }))
  vpReport.checks.leisure = leisure
  assert(leisure.frame === 'hydrate' && leisure.saved === 'leisure', `${vp.name}: 运动休闲模式异常 ${JSON.stringify(leisure)}`)
  await page.screenshot({ path: `${OUT}/${vp.name}-05-leisure-hydrate.png` })
  await openPetMenu(page)
  await page.locator('.xiaoxi-pet-menu [data-action="rest"]').click()
  await page.waitForTimeout(220)
  const rest = await page.evaluate(() => ({
    frame: document.querySelector('.xiaoxi-fab')?.getAttribute('data-pet-frame'),
    saved: localStorage.getItem('xiaoxi.pet.activityMode.v1'),
  }))
  vpReport.checks.rest = rest
  assert(rest.frame === 'sleep' && rest.saved === 'rest', `${vp.name}: 休息模式异常 ${JSON.stringify(rest)}`)
  await page.screenshot({ path: `${OUT}/${vp.name}-06-rest-sleep.png` })
  await openPetMenu(page)
  await page.locator('.xiaoxi-pet-menu [data-action="rest"]').click()
  await page.waitForTimeout(220)

  // 散步模式：walk1/walk2 交替
  await openPetMenu(page)
  await page.locator('.xiaoxi-pet-menu [data-action="patrol"]').click()
  await page.waitForTimeout(120)
  const seen = new Set()
  const states = []
  for (let i = 0; i < 14; i += 1) {
    const s = await page.evaluate(() => {
      const fab = document.querySelector('.xiaoxi-fab')
      return {
        state: fab?.getAttribute('data-pet-state'),
        frame: fab?.getAttribute('data-pet-frame'),
        dir: fab?.getAttribute('data-direction'),
        shadow: document.querySelector('.xiaoxi-fab .xiaoxi-pet__shadow')?.getAttribute('data-motion'),
        left: fab ? parseFloat(getComputedStyle(fab).left) : null,
      }
    })
    states.push(s)
    seen.add(s.frame)
    await page.waitForTimeout(130)
  }
  vpReport.checks.patrol = { seen: [...seen], sample: states.slice(0, 6) }
  assert(seen.has('walk1') && seen.has('walk2'), `${vp.name}: 散步未交替 walk1/walk2 (${[...seen].join(',')})`)
  assert(states.every((s) => s.shadow === 'walk'), `${vp.name}: 散步地面阴影档位未跟随 walk`)
  await page.screenshot({ path: `${OUT}/${vp.name}-07-patrol-walk.png` })
  await openPetMenu(page)
  await page.locator('.xiaoxi-pet-menu [data-action="patrol"]').click()
  await page.waitForTimeout(220)

  const brokenImgs = await page.evaluate(() => [...document.images].filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.src))
  vpReport.checks.brokenImgs = brokenImgs
  assert(brokenImgs.length === 0, `${vp.name}: 页面存在破图 ${brokenImgs.join(',')}`)
  assert(pageErrors.length === 0, `${vp.name}: 页面报错 ${pageErrors.join(' | ')}`)

  report.viewports.push(vpReport)
  await context.close()
}

await browser.close()
report.failures = failures
writeFileSync(resolve(OUT, 'report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify({ failures, viewports: report.viewports.map((v) => ({ name: v.name, checks: Object.keys(v.checks), patrol: v.checks.patrol?.seen, menu: v.checks.menu?.labels, scales: v.checks.menu?.scaleOptions?.map((s) => s.scale), drawerFixed: v.checks.drawer?.afterOpen?.panelPosition, contentWidth: [v.checks.drawer?.beforeOpen?.content?.width, v.checks.drawer?.afterOpen?.content?.width] })) }, null, 2))
if (failures.length) process.exitCode = 1