import { chromium } from '../../../tests/e2e/node_modules/playwright-core/index.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = 'C:/Users/ASUS/Desktop/Health Check/docs/evidence/xiaoxi-walk-freq-20270101'
mkdirSync(`${OUT}/shots`, { recursive: true })
const BASE = process.env.XIAOXI_BASE || 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const OUTFITS = [
  { wardrobe: 'sport', pack: 'sport' },
  { wardrobe: 'casual', pack: 'training' },
]

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { generatedAt: new Date().toISOString(), outfits: {}, errors: [] }

for (const outfit of OUTFITS) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
  const page = await context.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console:' + m.text().slice(0, 200)) })
  page.on('pageerror', (e) => errors.push('pageerror:' + String(e).slice(0, 200)))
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
  await page.addInitScript(({ wardrobe }) => {
    localStorage.setItem('xiaoxi.pet.patrol.v1', 'on')
    localStorage.setItem('xiaoxi.pet.debug.v1', '1')
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', wardrobe)
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
    window.__XIAOXI_SUPPRESS_AUTO__ = true
    window.__draws = []
    window.__clearSeq = 0
    const visibleCanvas = (canvas) => (canvas?.className || '').includes('xiaoxi-rig-canvas')
    const origDraw = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      if (visibleCanvas(this.canvas)) {
        const img = args[0]
        const src = img && img.src ? String(img.src) : ''
        if (/spritesheet_all\.png|walk_|start_stop_|inbetween/.test(src) || (args.length >= 9 && (args[3] === 200 || img?.width === 1600))) {
          const m = this.getTransform()
          const dpr = window.devicePixelRatio || 1
          const [sx, sy, sw, sh, dx, dy, dw, dh] = args.length >= 9 ? args.slice(1, 9) : [0, 0, 0, 0, args[1], args[2], args[3], args[4]]
          window.__draws.push({
            t: performance.now(),
            src: src.split('/').pop().split('?')[0],
            sx, sy, sw, sh,
            topX: (m.e + m.a * dx) / dpr,
            topY: (m.f + m.d * dy) / dpr,
            drawW: (m.a * dw) / dpr,
            drawH: (m.d * dh) / dpr,
            clearSeq: this.__lastClear?.seq ?? 0,
          })
        }
      }
      return origDraw.apply(this, args)
    }
    const origClear = CanvasRenderingContext2D.prototype.clearRect
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (visibleCanvas(this.canvas)) {
        window.__clearSeq += 1
        this.__lastClear = { seq: window.__clearSeq, t: performance.now() }
      }
      return origClear.apply(this, args)
    }
  }, { wardrobe: outfit.wardrobe })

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
    const pet = window.__findPet()
    if (pet?.framePreset) pet.framePreset.value = 'walking'
    if (pet?.setSprintMode) pet.setSprintMode(false)
  })
  await page.waitForTimeout(500)
  // 开启巡逻并移到轨道中央，避免采样期间触边
  await page.evaluate(() => {
    const p = window.__findPet()
    p.setPatrolPreference(true)
    const b = p.patrolBounds.value
    p.setPatrolAnchor(Math.round((b.minX + b.maxX) / 2))
  })
  try {
  await page.waitForFunction(() => window.__findPet()?.patrolState?.value === 'walk', null, { timeout: 16000, polling: 16 })
  } catch (err) {
    const snap = await page.evaluate(() => {
      const p = window.__findPet()
      return {
        hasPet: Boolean(p),
        state: p?.patrolState?.value,
        preference: p?.patrolPreference?.value,
        paused: p?.interactionPaused?.value,
        hidden: p?.hidden?.value,
        edgeTab: p?.edgeTab?.value,
        reducedMotion: p?.reducedMotion?.value,
        framePreset: p?.framePreset?.value,
        activityMode: p?.activityMode?.value,
        url: location.href,
        body: document.body.innerText.slice(0, 300),
      }
    }).catch(e => ({ evalError: String(e) }))
    console.error('wait walk failed', outfit.pack, snap)
    report.outfits[outfit.pack] = { waitFailed: snap, errors }
    await context.close()
    continue
  }
  await page.waitForTimeout(450)
  await page.evaluate(() => { window.__draws = [] })

  // 采样 1.6s：canvas draw、DOM frameKey、position
  const samplePromise = page.evaluate(async () => {
    const log = []
    const start = performance.now()
    while (performance.now() - start < 1600) {
      const p = window.__findPet()
      const node = document.querySelector('.xiaoxi-fab--patrol') || document.querySelector('.xiaoxi-pet')
      log.push({
        t: performance.now(),
        state: p?.patrolState?.value,
        frameKey: p?.walkFrameKey?.value,
        walkElapsed: p?.walkElapsedMs?.value,
        instantElapsed: p?.patrolWalkFrameElapsedMs?.value,
        pathX: p?.canvasMotion?.patrolX,
        domPatrolFrame: node?.getAttribute('data-patrol-frame'),
        domState: node?.getAttribute('data-patrol-state'),
      })
      await new Promise(r => requestAnimationFrame(r))
    }
    return log
  })
  // capture screenshots at ~60ms interval in parallel-ish using page.screenshot loop
  const shots = []
  for (let i = 0; i < 14; i++) {
    const t = await page.evaluate(() => performance.now())
    const box = await page.locator('.xiaoxi-fab').first().boundingBox().catch(() => null)
    if (box) {
      const clip = {
        x: Math.max(0, Math.floor(box.x - 50)),
        y: Math.max(0, Math.floor(box.y - 40)),
        width: Math.min(1280 - Math.max(0, Math.floor(box.x - 50)), Math.ceil(box.width + 100)),
        height: Math.min(720 - Math.max(0, Math.floor(box.y - 40)), Math.ceil(box.height + 70)),
      }
      await page.screenshot({ path: `${OUT}/shots/${outfit.pack}-${String(i).padStart(2, '0')}.png`, clip })
      const st = await page.evaluate(() => {
        const p = window.__findPet()
        const d = window.__draws[window.__draws.length - 1]
        return { frameKey: p?.walkFrameKey?.value, walkElapsed: p?.walkElapsedMs?.value, sourceFrame: d ? Math.round(d.sx / 336) : -1, src: d?.src, x: p?.canvasMotion?.patrolX }
      })
      shots.push({ i, t, ...st })
    }
    await page.waitForTimeout(55)
  }
  const sample = await samplePromise
  const draws = await page.evaluate(() => window.__draws.slice())
  report.outfits[outfit.pack] = { errors, draws, sample, shots }
  report.errors.push(...errors)
  await context.close()
}
await browser.close()
writeFileSync(`${OUT}/audit.json`, JSON.stringify(report, null, 2))
console.log('wrote audit.json', report.errors.length ? report.errors : 'no errors')
