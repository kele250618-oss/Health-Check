// 衣柜体系（XiaoXiPet 64 帧 webp + 8 帧招手 + XiaoXiMascot 共享头像）4 套服装精确防串装回归：
// 按图片 URL 精确归因到具体服装目录，逐套检查帧预设、互动、拖拽、休息/巡逻、换装往返后
// 助手面板与桌宠 DOM 中所有小析形象图片是否只属于当前服装。
import { chromium } from 'playwright-core'
import { mkdirSync, statSync, writeFileSync } from 'node:fs'

const ROOT = 'C:/Users/ASUS/Desktop/Health Check'
const OUT = `${ROOT}/docs/evidence/xiaoxi-outfits-20261231/wardrobe-all`
mkdirSync(OUT, { recursive: true })
const BASE = 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const SIZE_TO_PACK = {}
for (const id of ['sport', 'training', 'review', 'rest']) {
  SIZE_TO_PACK[statSync(`${ROOT}/frontend/public/assets/outfits/${id}/spritesheet_all.png`).size] = id
}

const OUTFITS = [
  { canonical: 'sport', wavePack: 'sport', canvasPack: 'sport' },
  { canonical: 'casual', wavePack: 'training', canvasPack: 'training' },
  { canonical: 'study', wavePack: 'review', canvasPack: 'review' },
  { canonical: 'rest', wavePack: 'rest', canvasPack: 'rest' },
]
const PRESETS = ['auto', 'calm', 'walking', 'wave', 'focus', 'cheer', 'rest']

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { checks: [], badResponses: [], consoleErrors: [], brokenImages: [] }

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
const page = await ctx.newPage()
page.setDefaultTimeout(6000)
await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
  if (route.request().resourceType() === 'eventsource') return route.fulfill({ status: 204 })
  const path = new URL(route.request().url()).pathname
  const json = path.endsWith('/me') ? { id: 777, role: 'STUDENT', login: 'pet_fixture', displayName: '虚构学生', mustChangePassword: false }
    : path.endsWith('/csrf') ? { token: 'fixture', headerName: 'X-XSRF-TOKEN' }
      : path.endsWith('/assistant/status') ? { enabled: true }
        : path.endsWith('/pet/state') ? { persisted: false, intimacy: 0 }
          : path.endsWith('/daily-summary') ? { consents: {}, training3d: {}, diet3d: {}, todaySessions: [], notices: [], unreadNotifications: 0 }
            : path.endsWith('/weather') ? { degraded: true, source: 'DEMO', demo: true }
              : []
  return route.fulfill({ json })
})
page.on('response', (res) => {
  if (res.status() >= 400) report.badResponses.push({ status: res.status(), path: new URL(res.url()).pathname })
})
page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text().slice(0, 180)) })
page.on('pageerror', (e) => report.consoleErrors.push('pageerror:' + String(e).slice(0, 180)))

await page.addInitScript(() => {
  if (!sessionStorage.getItem('__wardrobe_verify_init')) {
    sessionStorage.setItem('__wardrobe_verify_init', '1')
    localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
    localStorage.setItem('xiaoxi.pet.debug.v1', '1')
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'sport')
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
    localStorage.setItem('xiaoxi.pet.outfit.v1', 'default-sport')
    localStorage.removeItem('xiaoxi.pet.framePreset.v1')
  }

  // 与 xiaoxi_outfit_all_verify.mjs 一致：用 WeakMap(blob.size → ImageBitmap) 精确归因 Canvas 绘制来源
  const origCIB = window.createImageBitmap
  window.__bmpSizes = new WeakMap()
  if (typeof origCIB === 'function') {
    window.createImageBitmap = async function (blob, ...rest) {
      const bmp = await origCIB.call(this, blob, ...rest)
      window.__bmpSizes.set(bmp, blob?.size ?? 0)
      return bmp
    }
  }
  const origDraw = CanvasRenderingContext2D.prototype.drawImage
  window.__canvasLog = []
  CanvasRenderingContext2D.prototype.drawImage = function (...args) {
    if (this.canvas?.classList?.contains('xiaoxi-rig-canvas')) {
      const src = args[0]
      const size = src ? window.__bmpSizes.get(src) : 0
      const label = size ? `pack:${size}` : src?.currentSrc || src?.src || (src?.width ? `Bitmap:${src.width}x${src.height}` : 'unknown')
      window.__canvasLog.push(label)
      if (window.__canvasLog.length > 300) window.__canvasLog.shift()
    }
    return origDraw.apply(this, args)
  }
})

await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
const close = page.locator('.xiaoxi-greeting__close').first()
if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})

function classify(src) {
  const m = src.match(/\/wardrobe\/(sport|casual|study|rest)\/f\d+\.(?:webp|png)/)
  if (m) return `wardrobe:${m[1]}`
  const w = src.match(/\/pet\/wave\/(sport|training|review|rest)\/f\d+\.(?:webp|png)/)
  if (w) return `wave:${w[1]}`
  if (/\/static\/assistant\/xiaoxi-(idle|happy|remind|rest)\.png/.test(src)) return 'shared-avatar'
  return `other:${src.slice(0, 140)}`
}

async function rightClickMenu(action) {
  await page.keyboard.press('Escape').catch(() => {})
  await page.waitForTimeout(80)
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })
  await page.locator('.xiaoxi-pet-menu').waitFor({ state: 'visible', timeout: 5000 })
  await page.locator(`.xiaoxi-pet-menu__item[data-action="${action}"]`).click()
  await page.waitForTimeout(120)
}

async function switchOutfit(menuId) {
  await rightClickMenu('outfit')
  await page.locator('.xiaoxi-pet-menu__sub--presets').waitFor({ state: 'visible', timeout: 5000 })
  await page.locator(`.xiaoxi-pet-menu__outfit[data-outfit="${menuId}"]`).click()
  await page.waitForTimeout(220)
}

async function choosePreset(presetId) {
  await rightClickMenu('preset')
  await page.locator(`.xiaoxi-pet-menu__sub-item[data-preset="${presetId}"]`).click()
  await page.waitForTimeout(160)
}

async function openPanel() {
  await page.locator('.xiaoxi-fab').click()
  await page.locator('.xiaoxi-panel').waitFor({ state: 'visible', timeout: 5000 })
  await page.waitForTimeout(200)
}
async function closePanel() {
  await page.keyboard.press('Escape').catch(() => {})
  await page.waitForTimeout(160)
}

async function readDomAndCanvas() {
  return page.evaluate(() => {
    const imgs = [...document.querySelectorAll('.xiaoxi-panel img, .xiaoxi-greeting img, .xiaoxi-fab img')]
    return {
      imgs: imgs.map((img) => ({
        src: img.getAttribute('src') || '',
        alt: img.getAttribute('alt') || '',
        naturalWidth: img.naturalWidth,
        visible: img.getBoundingClientRect().width > 0 && img.getBoundingClientRect().height > 0,
      })),
      canvasLog: window.__canvasLog || [],
    }
  })
}

async function snapshot(name, expected) {
  await page.evaluate(() => { window.__canvasLog = [] })
  await page.waitForTimeout(160)
  const allowed = new Set([`wardrobe:${expected.canonical}`, `wave:${expected.wavePack}`, 'shared-avatar'])
  let info = await readDomAndCanvas()
  // 面板刚打开时 Vue 可能尚未完成 img src 绑定，最多再等 800ms 收敛
  for (let i = 0; i < 4 && !info.imgs.some((x) => classify(x.src) === `wardrobe:${expected.canonical}`); i += 1) {
    await page.waitForTimeout(200)
    info = await readDomAndCanvas()
  }
  const categories = [...new Set(info.imgs.map((i) => classify(i.src)))]
  const canvasPacks = [...new Set(info.canvasLog.map((s) => (s.startsWith('pack:') ? SIZE_TO_PACK[Number(s.slice(5))] ?? s : s)))]
  const unexpected = categories.filter((c) => !allowed.has(c))
  const unexpectedCanvas = canvasPacks.filter((p) => p !== expected.canvasPack)
  const broken = info.imgs.filter((i) => i.visible && i.naturalWidth === 0).map((i) => i.src)
  for (const src of broken) report.brokenImages.push({ name, src })
  const domOk = categories.length === 0 || (categories.includes(`wardrobe:${expected.canonical}`) && unexpected.length === 0)
  const canvasOk = canvasPacks.length === 0 || unexpectedCanvas.length === 0
  const passed = (categories.length > 0 || canvasPacks.length > 0) && domOk && canvasOk && broken.length === 0
  report.checks.push({ name, expected: expected.canonical, categories, canvasPacks, unexpected, unexpectedCanvas, broken, passed })
  if (!passed) console.log('FAIL', name, JSON.stringify({ categories, canvasPacks, unexpected, unexpectedCanvas, broken }))
  return passed
}

await openPanel()
for (const entry of OUTFITS) {
  console.log('== outfit', entry.canonical)
  await closePanel()
  await switchOutfit(entry.canonical)
  await openPanel()
  await snapshot(`${entry.canonical}-base`, entry)

  for (const preset of PRESETS) {
    await closePanel()
    await choosePreset(preset)
    await openPanel()
    await snapshot(`${entry.canonical}-preset-${preset}`, entry)
  }
  // 互动：戳一戳 / 摸摸头（面板可能因自动收起隐藏，先确保可见）
  if (!(await page.locator('.xiaoxi-panel').isVisible().catch(() => false))) await openPanel()
  await page.locator('.xiaoxi-brand__mascot').click()
  await page.waitForTimeout(250)
  await snapshot(`${entry.canonical}-poke`, entry)
  if (!(await page.locator('.xiaoxi-panel').isVisible().catch(() => false))) await openPanel()
  await page.locator('.xiaoxi-brand__mascot').dblclick()
  await page.waitForTimeout(250)
  await snapshot(`${entry.canonical}-pat`, entry)

  // 拖拽后重新打开面板
  await closePanel()
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 140, box.y + box.height / 2 - 60, { steps: 5 })
  await page.waitForTimeout(180)
  await page.mouse.up()
  await page.waitForTimeout(300)
  await openPanel()
  await snapshot(`${entry.canonical}-after-drag`, entry)

  // 休息 / 休闲 功能切换后
  for (const action of ['rest', 'leisure']) {
    await closePanel()
    await rightClickMenu(action)
    await page.waitForTimeout(250)
    await openPanel()
    await snapshot(`${entry.canonical}-action-${action}`, entry)
  }
  // 巡逻中 FAB 会移动，直接扫描 FAB 形象来源，随后关闭巡逻
  await closePanel()
  await rightClickMenu('patrol')
  await page.waitForTimeout(300)
  await snapshot(`${entry.canonical}-action-patrol`, entry)
  await rightClickMenu('patrol') // 关闭巡逻

  // 换装往返：切到另一套再切回，确认面板内无残留
  const other = OUTFITS.find((o) => o.canonical !== entry.canonical)
  await closePanel()
  await switchOutfit(other.canonical)
  await openPanel()
  await snapshot(`${entry.canonical}-switch-away`, other)
  await closePanel()
  await switchOutfit(entry.canonical)
  await openPanel()
  await snapshot(`${entry.canonical}-switch-back`, entry)

  await closePanel()
}

await browser.close()
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2))
const failed = report.checks.filter((c) => !c.passed)
console.log('checks:', report.checks.length, 'passed:', report.checks.length - failed.length)
console.log('failedChecks:', failed.map((c) => ({ name: c.name, unexpected: c.unexpected, broken: c.broken, categories: c.categories })))
console.log('badResponses:', report.badResponses.length, 'consoleErrors:', report.consoleErrors.length, 'brokenImages:', report.brokenImages.length)
console.log('ALL_OK:', failed.length === 0 && report.badResponses.length === 0 && report.consoleErrors.length === 0)
if (failed.length || report.badResponses.length || report.consoleErrors.length) process.exitCode = 1
