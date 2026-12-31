// 小析桌宠「pointerup 丢失兜底」实机验收（Firefox + WebKit/Safari 内核）：
// 场景 A：拖拽拎起中窗口失焦（blur，等价 alt-tab / 指针在窗口外松手 pointerup 丢失）→ 视同取消，重力落地。
// 场景 B：拖拽拎起中页面隐藏（document.hidden=true + visibilitychange）→ 视同取消，重力落地。
// 场景 C：回前台（hidden=false）的 visibilitychange 不得打断拖拽；随后的真实 pointerup 仍正常落地。
// 通过判定：兜底触发后 data-lift-falling=true，落地完成 data-lifted=false 且宠物回到地面基线。
// 说明：Windows 无官方 Safari，WebKit 为 Playwright 官方构建（与 Safari 同引擎）。
import { firefox, webkit } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = 'C:/Users/ASUS/Desktop/Health Check/docs/evidence/xiaoxi-pointer-lost-fallback-20261231'
mkdirSync(OUT, { recursive: true })
const BASE = 'http://127.0.0.1:5173'
const OUTFITS = ['sport', 'casual', 'study', 'rest']
const PACK = { sport: 'sport', casual: 'training', study: 'review', rest: 'rest' }

const report = { engines: {}, badResponses: [], consoleErrors: [], failedChecks: [] }

function check(ok, name, detail) {
  if (!ok) report.failedChecks.push({ name, detail })
}

async function newPage(browser, outfit, viewport, engineTag) {
  const ctx = await browser.newContext({ viewport, locale: 'zh-CN' })
  const page = await ctx.newPage()
  await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
    if (route.request().resourceType() === 'eventsource') {
      return route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' },
        body: 'retry: 60000\n\n',
      })
    }
    const path = new URL(route.request().url()).pathname
    const json = path.endsWith('/me') ? { id: 777, role: 'STUDENT', login: 'pet_fixture', displayName: '虚构学生', mustChangePassword: false }
      : path.endsWith('/csrf') ? { token: 'fixture', headerName: 'X-XSRF-TOKEN' }
        : path.endsWith('/assistant/status') ? { enabled: true }
          : path.endsWith('/pet/state') ? { persisted: false, intimacy: 0 }
            : path.endsWith('/daily-summary') ? { consents: {}, training3d: {}, diet3d: {}, todaySessions: [], notices: [], unreadNotifications: 0 }
              : path.endsWith('/weather') ? { degraded: true, source: 'DEMO', demo: true }
                : {}
    return route.fulfill({ json })
  })
  page.on('response', (res) => {
    if (res.status() >= 400) report.badResponses.push({ status: res.status(), path: new URL(res.url()).pathname, outfit })
  })
  page.on('console', (msg) => {
    const text = msg.text()
    if (msg.type() !== 'error') return
    if (text.includes('/api/v1/notifications/stream')) return
    report.consoleErrors.push({ engine: engineTag, outfit, text: text.slice(0, 180) })
  })
  page.on('pageerror', (e) => report.consoleErrors.push({ engine: engineTag, outfit, text: 'pageerror:' + String(e).slice(0, 180) }))
  await page.addInitScript((outfit) => {
    localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
    localStorage.setItem('xiaoxi.pet.debug.v1', '1')
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', outfit)
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
    window.__drawLog = []
    const orig = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      if (this.canvas?.classList?.contains('xiaoxi-rig-canvas')) {
        const src = args[0]
        const label = src?.currentSrc || src?.src || (src?.width ? `Bitmap:${src.width}x${src.height}` : 'unknown')
        window.__drawLog.push({ t: Math.round(performance.now()), label, sx: args[1], sy: args[2], sw: args[3], sh: args[4] })
        if (window.__drawLog.length > 900) window.__drawLog.shift()
      }
      return orig.apply(this, args)
    }
  }, outfit)
  return { ctx, page }
}

async function openAndWait(browser, pack, viewport, engineTag) {
  const outfit = OUTFITS.find((o) => PACK[o] === pack)
  const { ctx, page } = await newPage(browser, outfit, viewport, engineTag)
  page.on('console', (msg) => {
    if (msg.type() === 'error') report.consoleErrors.push({ engine: engineTag, outfit, text: msg.text().slice(0, 180) })
  })
  await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
  const close = page.locator('.xiaoxi-greeting__close').first()
  if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
  await page.waitForFunction(() => window.__drawLog && window.__drawLog.length > 5, null, { timeout: 20000 })
  await page.waitForTimeout(400)
  return { ctx, page, outfit }
}

/** 抓起进入 lifted 并小幅拖动，返回 data-lifted。 */
async function liftUp(page) {
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx - 80, cy - 30, { steps: 6 })
  await page.waitForFunction(
    () => document.querySelector('.xiaoxi-fab')?.getAttribute('data-lifted') === 'true',
    null,
    { timeout: 3000 },
  )
  return { cx, cy }
}

/** 等待兜底触发（lift-falling=true）并完成落地，返回落点与状态。 */
async function waitLanded(page) {
  await page.waitForFunction(
    () => document.querySelector('.xiaoxi-fab')?.getAttribute('data-lift-falling') === 'true',
    null,
    { timeout: 3000 },
  )
  await page.waitForFunction(() => {
    const fab = document.querySelector('.xiaoxi-fab')
    return fab && fab.getAttribute('data-lifted') === 'false' && fab.getAttribute('data-lift-falling') === 'false'
  }, null, { timeout: 4000 })
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  return page.evaluate(() => {
    const fab = document.querySelector('.xiaoxi-fab')
    return { state: fab?.getAttribute('data-pet-state'), innerHeight: window.innerHeight }
  }).then((meta) => ({ ...meta, bottom: box ? box.y + box.height : NaN }))
}

async function runScenarios(page, outfit, tag) {
  // 场景 A：拖拽拎起中窗口失焦 → 视同取消，重力落地。
  await liftUp(page)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  const a = await waitLanded(page)
  check(a.bottom >= a.innerHeight - 20, `${tag}:${outfit}:blur-landed-ground`, a)
  check(!/lifted|walk/.test(a.state || ''), `${tag}:${outfit}:blur-state-ground`, a.state)
  // 兜底后补发的 pointerup 不应报错或二次触发。
  await page.mouse.up()

  // 场景 B：拖拽拎起中页面隐藏 → 视同取消，重力落地。
  await liftUp(page)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  const b = await waitLanded(page)
  check(b.bottom >= b.innerHeight - 20, `${tag}:${outfit}:hidden-landed-ground`, b)
  await page.mouse.up()
  await page.evaluate(() => {
    // eslint-disable-next-line no-restricted-globals
    delete document.hidden
  })

  // 场景 C：回前台（hidden=false）的 visibilitychange 不得打断拖拽；真实 pointerup 仍正常落地。
  await liftUp(page)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.waitForTimeout(350)
  const cStill = await page.evaluate(() => ({
    lifted: document.querySelector('.xiaoxi-fab')?.getAttribute('data-lifted'),
    falling: document.querySelector('.xiaoxi-fab')?.getAttribute('data-lift-falling'),
  }))
  check(cStill.lifted === 'true' && cStill.falling === 'false', `${tag}:${outfit}:visible-no-abort`, cStill)
  await page.mouse.up()
  const c = await waitLanded(page)
  check(c.bottom >= c.innerHeight - 20, `${tag}:${outfit}:normal-release-ground`, c)
  return { blur: a, hidden: b, visible: cStill, release: c }
}

const ENGINES = [
  { tag: 'firefox', launcher: firefox, viewport: { width: 1280, height: 720 } },
  { tag: 'webkit', launcher: webkit, viewport: { width: 1280, height: 720 } },
]

for (const { tag, launcher, viewport } of ENGINES) {
  let browser = null
  try {
    browser = await launcher.launch({ headless: true })
    const packs = {}
    for (const outfit of OUTFITS) {
      const pack = PACK[outfit]
      const { ctx, page } = await openAndWait(browser, pack, viewport, tag)
      packs[pack] = await runScenarios(page, outfit, tag)
      await page.screenshot({ path: `${OUT}/${outfit}-${tag}-landed.png` })
      await ctx.close()
    }
    report.engines[tag] = { ok: true, packs }
  } catch (e) {
    report.failedChecks.push({ name: `${tag}:run`, detail: String(e?.stack || e).slice(0, 800) })
    report.engines[tag] = { ok: false, error: String(e).slice(0, 400) }
  } finally {
    if (browser) await browser.close().catch(() => {})
  }
}

report.allOk = report.failedChecks.length === 0
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2))
console.log('ALL_OK =', report.allOk)
console.log('failedChecks =', JSON.stringify(report.failedChecks, null, 2))
console.log('badResponses =', report.badResponses.length, 'consoleErrors =', report.consoleErrors.length)
if (report.consoleErrors.length) console.log(JSON.stringify(report.consoleErrors.slice(0, 10), null, 2))
if (!report.allOk) process.exit(1)
