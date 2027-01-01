import { chromium } from '../../../tests/e2e/node_modules/playwright-core/index.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'

const ROOT = 'C:/Users/ASUS/Desktop/Health Check'
const OUT = `${ROOT}/docs/evidence/xiaoxi-free-walk-20270101`
mkdirSync(`${OUT}/shots`, { recursive: true })
const BASE = process.env.XIAOXI_BASE || 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
const page = await context.newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push('console:' + m.text().slice(0, 220)) })
page.on('pageerror', (e) => errors.push('pageerror:' + String(e).slice(0, 220)))
await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
  if (route.request().resourceType() === 'eventsource') return route.fulfill({ status: 204 })
  const path = new URL(route.request().url()).pathname
  const json = path.endsWith('/me')
    ? { id: 777, role: 'STUDENT', login: 'pet_fixture', displayName: '虚构学生', mustChangePassword: false }
    : path.endsWith('/csrf')
      ? { token: 'fixture', headerName: 'X-XSRF-TOKEN' }
      : path.endsWith('/assistant/status')
        ? { enabled: true, aiEnabled: true, modelMode: 'GLOBAL', modelLabel: 'Fixture', reason: null }
        : path.endsWith('/pet/state')
          ? { persisted: false, intimacy: 0 }
          : path.endsWith('/daily-summary')
            ? { consents: {}, training3d: {}, diet3d: {}, todaySessions: [], notices: [], unreadNotifications: 0 }
            : path.endsWith('/weather')
              ? { degraded: true, source: 'DEMO', demo: true }
              : []
  return route.fulfill({ json })
})
await page.addInitScript(() => {
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'on')
  localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'sport')
  localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
})
await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
const close = page.locator('.xiaoxi-greeting__close').first()
if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
await page.mouse.move(5, 5)
await page.waitForTimeout(900)
await page.evaluate(() => {
  let el = document.querySelector('.xiaoxi-root')
  let inst = el?.__vueParentComponent
  let guard = 0
  while (inst && guard++ < 40) {
    if (inst.setupState?.pet && typeof inst.setupState.pet.setPatrolPreference === 'function') break
    inst = inst.parent
  }
  window.__findPet = () => inst?.setupState?.pet ?? null
})

const report = { generatedAt: new Date().toISOString(), checks: {}, errors, positions: {} }
let pass = 0
let fail = 0
function record(name, ok, detail) {
  report.checks[name] = { ok: Boolean(ok), detail }
  if (ok) pass += 1
  else fail += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`, JSON.stringify(detail))
}
const readPet = () => page.evaluate(() => {
  const p = window.__findPet()
  const fab = document.querySelector('.xiaoxi-fab')
  const root = document.querySelector('.xiaoxi-root')
  const pet = p || {}
  const style = getComputedStyle(document.querySelector('.main') || document.body)
  const cssX = Number.parseFloat(fab?.style?.getPropertyValue('--xiaoxi-pet-x') || 'NaN')
  const cssY = Number.parseFloat(fab?.style?.getPropertyValue('--xiaoxi-pet-y') || 'NaN')
  const motionX = p?.canvasMotion?.patrolX
  return {
    x: Number.isFinite(motionX) ? motionX : (Number.isFinite(cssX) ? cssX : Number(fab?.getAttribute('data-pet-x'))),
    y: Number(fab?.getAttribute('data-pet-y')),
    visualX: Number.isFinite(cssX) ? cssX : Number(fab?.getAttribute('data-pet-x')),
    visualY: Number.isFinite(cssY) ? cssY : Number(fab?.getAttribute('data-pet-y')),
    patrol: Boolean(pet.patrolMode?.value),
    state: pet.patrolState?.value,
    autonomy: pet.autonomyState?.value,
    anchorY: pet.track?.value?.y ?? null,
    transform: fab?.getAttribute('style') ?? '',
    dock: Boolean(root?.querySelector('.xiaoxi-pet-dock')),
    bodyClass: document.body.classList.contains('assistant-patrol-on'),
    mainPaddingBottom: style.paddingBottom,
    saved: localStorage.getItem('xiaoxi.fab.position.v1'),
    viewport: { w: innerWidth, h: innerHeight },
  }
})

// 1) 首次进入：不贴底、无底部停靠栏、无主内容 112px 让位
const initial = await readPet()
report.positions.initial = initial
record('initial-patrol-on', initial.patrol, initial)
record('initial-free-height-not-bottom', initial.y === 362, { y: initial.y, expected: 362, bottomBaseline: 612 })
record('initial-no-bottom-dock', !initial.dock && !initial.bodyClass && initial.mainPaddingBottom === '0px', {
  dock: initial.dock,
  bodyClass: initial.bodyClass,
  mainPaddingBottom: initial.mainPaddingBottom,
})

// helper: 真实鼠标拖拽到目标左上角位置
async function dragTo(targetX, targetY, label) {
  const fab = page.locator('.xiaoxi-fab')
  const box = await fab.boundingBox()
  const current = await readPet()
  const startX = box.x + box.width / 2
  const startY = box.y + box.height / 2
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(targetX + box.width / 2, targetY + box.height / 2, { steps: 8 })
  await page.waitForTimeout(80)
  await page.mouse.up()
  await page.waitForTimeout(120)
  const dropped = await readPet()
  await page.screenshot({ path: `${OUT}/shots/${label}-dropped.png` })
  return { current, dropped }
}

async function expectWalkAtHeight(label, targetY, snapshotName) {
  const { dropped } = await dragTo(520, targetY, label)
  report.positions[snapshotName] = dropped
  record(`${label}-drop-keeps-y`, Math.abs(dropped.y - targetY) <= 2, { targetY, y: dropped.y, x: dropped.x })
  record(`${label}-no-dock`, !dropped.dock && !dropped.bodyClass, { dock: dropped.dock, bodyClass: dropped.bodyClass })
  // 等待 IDLE 结束进入行走后，观察 x 至少移动 12px 且 y 保持不变
  const start = await page.evaluate(async () => {
    const p = window.__findPet()
    const t0 = performance.now()
    while (performance.now() - t0 < 9000) {
      if (p?.patrolState?.value === 'walk' && p?.patrolIdle?.value === false) break
      await new Promise((r) => requestAnimationFrame(r))
    }
    return { x: p?.x?.value, y: p?.y?.value, state: p?.patrolState?.value, autonomy: p?.autonomyState?.value }
  })
  await page.waitForTimeout(700)
  const end = await readPet()
  report.positions[`${snapshotName}-walk`] = { start, end }
  record(`${label}-walks-horizontally`, Math.abs((end.x ?? NaN) - (start.x ?? NaN)) > 4, { start, endX: end.x })
  record(`${label}-walk-keeps-height`, Math.abs(end.y - targetY) <= 1 && Math.abs(end.visualY - targetY) <= 1, {
    targetY,
    y: end.y,
    visualY: end.visualY,
  })
  await page.screenshot({ path: `${OUT}/shots/${label}-walking.png` })
}

// 2) 页面上部 / 中部 / 接近底部 24px 内：均可自由放置并在该高度行走、不吸底
await expectWalkAtHeight('top', 36, 'top')
await expectWalkAtHeight('middle', 240, 'middle')
await expectWalkAtHeight('near-bottom', 600, 'nearBottom')

// 3) 刷新后仍恢复用户自由站位（localStorage 保留 y=600）且无停靠栏
await page.reload({ waitUntil: 'domcontentloaded' })
const close2 = page.locator('.xiaoxi-greeting__close').first()
if (await close2.isVisible().catch(() => false)) await close2.click().catch(() => {})
await page.waitForTimeout(800)
await page.evaluate(() => {
  let el = document.querySelector('.xiaoxi-root')
  let inst = el?.__vueParentComponent
  let guard = 0
  while (inst && guard++ < 40) {
    if (inst.setupState?.pet && typeof inst.setupState.pet.setPatrolPreference === 'function') break
    inst = inst.parent
  }
  window.__findPet = () => inst?.setupState?.pet ?? null
})
const reloaded = await readPet()
report.positions.reloaded = reloaded
record('reload-keeps-free-position', Math.abs(reloaded.y - 600) <= 2 && reloaded.patrol, { y: reloaded.y, patrol: reloaded.patrol })
record('reload-no-dock', !reloaded.dock && !reloaded.bodyClass, { dock: reloaded.dock, bodyClass: reloaded.bodyClass })
record('no-console-errors', errors.length === 0, errors)

report.summary = { pass, fail }
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2))
await browser.close()
console.log(`SUMMARY pass=${pass} fail=${fail}`)
if (fail > 0) process.exitCode = 1
