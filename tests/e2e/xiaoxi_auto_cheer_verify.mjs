// 小析「打卡完成」自动应援（元气应援 / 花球应援）一次性播放实机验收（Edge headless + Vite dev + mock API）：
// 默认运动装下触发外部事件 check-in-done 后，记录可见画布当前穿搭的 8 帧应援精灵图
// /characters/xiaoxi/actions/cheer_8f.png（192×448/格，8fps、180ms/帧）每次切帧：
// 1. 只播放 0→1→…→7 一轮，不回绕、不出现第二轮；
// 2. 播放结束（8 帧 × 180ms，约 1.44s）后落回当前穿搭 Bitmap，overlay action 回 idle；
// 3. 之后 1.5s 内无 cheer 二次绘制；
// 4. 0 pageerror / 0 失败请求。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-auto-cheer-20261231')
mkdirSync(OUT, { recursive: true })
const BASE = process.env.XIAOXI_VERIFY_BASE_URL || 'http://127.0.0.1:5173'
const EDGE = process.env.XIAOXI_VERIFY_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
const page = await ctx.newPage()
const report = { base: BASE, checks: {}, badResponses: [], consoleErrors: [] }
page.on('response', (res) => { if (res.status() >= 400) report.badResponses.push({ status: res.status(), path: new URL(res.url()).pathname }) })
page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text().slice(0, 240)) })
page.on('pageerror', (e) => report.consoleErrors.push('pageerror:' + String(e).slice(0, 240)))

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

await page.addInitScript(() => {
  const now = new Date()
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  localStorage.clear()
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
  localStorage.setItem('xiaoxi.pet.debug.v1', '1')
  localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'sport')
  localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
  localStorage.setItem('xiaoxi.greeting.dndDate.v1', day)
  localStorage.setItem('xiaoxi.fab.position.v1', JSON.stringify({ x: 350, y: 560 }))
  window.__draws = []
  const orig = CanvasRenderingContext2D.prototype.drawImage
  CanvasRenderingContext2D.prototype.drawImage = function (...args) {
    if (this.canvas?.classList?.contains('xiaoxi-rig-canvas')) {
      const img = args[0]
      const src = img && img.src ? String(img.src) : (img ? 'bitmap' : '')
      const entry = {
        t: Math.round(performance.now()),
        src: src.replace(location.origin, ''),
        bitmap: !(img && img.src),
        sx: args.length >= 9 ? args[1] : null,
        sy: args.length >= 9 ? args[2] : null,
        sw: args.length >= 9 ? args[3] : null,
        sh: args.length >= 9 ? args[4] : null,
      }
      window.__draws.push(entry)
      if (window.__draws.length > 5000) window.__draws.splice(0, 2500)
    }
    return orig.apply(this, args)
  }
})

await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.xiaoxi-rig-canvas', { timeout: 20000 })
await page.waitForFunction(() => (window.__draws?.length ?? 0) > 3, null, { timeout: 15000 })
await page.waitForTimeout(900)

const readState = () => page.evaluate(() => ({
  t: Math.round(performance.now()),
  overlayAction: document.querySelector('.xiaoxi-pet-overlay')?.getAttribute('data-action-name'),
  frame: document.querySelector('.xiaoxi-pet-overlay')?.getAttribute('data-pet-frame'),
  actionState: window.__XIAOXI_ACTION_FLOW__?.snapshot?.().state ?? null,
}))
const before = await readState()
await page.evaluate(() => { window.__draws = [] })
await page.evaluate(() => window.dispatchEvent(new CustomEvent('xiaoxi:pet-event', { detail: { type: 'check-in-done' } })))
const samples = []
const sampleDeadline = Date.now() + 4200
while (Date.now() < sampleDeadline) {
  samples.push(await readState())
  await page.waitForTimeout(110)
}
const draws = await page.evaluate(() => window.__draws.slice())
const lastSampleT = samples[samples.length - 1]?.t ?? 0

const isCheerDraw = (d) => d.src.endsWith('/characters/xiaoxi/actions/cheer_8f.png') || d.src.endsWith('/pet/actions/cheer.png')
const cheerDraws = draws.filter(isCheerDraw)
const cheerSeq = []
for (const d of cheerDraws) {
  const frame = d.sw === 192 && d.sh === 448
    ? Math.round((d.sx ?? 0) / 192)
    : Math.round((d.sy ?? 0) / 378) * 4 + Math.round((d.sx ?? 0) / 336)
  if (!cheerSeq.length || cheerSeq[cheerSeq.length - 1] !== frame) cheerSeq.push(frame)
}
const firstCheerT = cheerDraws.length ? cheerDraws[0].t : null
const lastCheerT = cheerDraws.length ? cheerDraws[cheerDraws.length - 1].t : null
const bitmapAfter = draws.filter((d) => d.bitmap && d.t > (lastCheerT ?? 0)).length
const bitmapBefore = draws.filter((d) => d.bitmap && d.t < (firstCheerT ?? Infinity)).length
const idleSamples = samples.filter((s) => s.t > (lastCheerT ?? Infinity))
const idleReached = idleSamples.some((s) => s.overlayAction === 'idle')
const noRedrawAfterFinish = lastCheerT !== null && lastCheerT < lastSampleT - 1200
const otherSources = [...new Set(draws.filter((d) => !d.bitmap && !isCheerDraw(d)).map((d) => d.src))]

report.before = before
report.cheer = {
  frames: cheerSeq,
  sources: [...new Set(cheerDraws.map((d) => d.src))],
  sourcePacks: [...new Set(cheerDraws.map((d) => d.src.endsWith('/characters/xiaoxi/actions/cheer_8f.png') ? 'cheer_8f' : 'legacy'))],
  drawCount: cheerDraws.length,
  spanMs: firstCheerT !== null && lastCheerT !== null ? lastCheerT - firstCheerT : null,
  firstT: firstCheerT,
  lastT: lastCheerT,
  bitmapBefore,
  bitmapAfter,
  idleReached,
  noRedrawAfterFinish,
  otherSources,
  samples: samples.filter((_, i) => i % 3 === 0),
}
report.checks.autoCheerPlaysOnceThenIdle = JSON.stringify(cheerSeq) === JSON.stringify([0, 1, 2, 3, 4, 5, 6, 7])
  && report.cheer.spanMs !== null && report.cheer.spanMs >= 1100 && report.cheer.spanMs <= 1700
  && JSON.stringify(report.cheer.sourcePacks) === JSON.stringify(['cheer_8f'])
  && bitmapAfter > 0
  && idleReached
  && noRedrawAfterFinish
  && otherSources.length === 0
report.checks.noBadResponses = report.badResponses.length === 0
report.checks.noConsoleErrors = report.consoleErrors.length === 0
report.allOk = Object.values(report.checks).every(Boolean)

const fabBox = await page.locator('.xiaoxi-fab').boundingBox().catch(() => null)
if (fabBox) {
  await page.screenshot({
    path: resolve(OUT, '01-auto-cheer-after-one-pass.png'),
    clip: { x: Math.max(0, fabBox.x - 80), y: Math.max(0, fabBox.y - 90), width: Math.min(1280, fabBox.width + 160), height: Math.min(720, fabBox.height + 170) },
  })
}
writeFileSync(resolve(OUT, 'report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify({ allOk: report.allOk, checks: report.checks, cheer: { ...report.cheer, samples: undefined }, badResponses: report.badResponses, consoleErrors: report.consoleErrors }, null, 2))
await browser.close()
if (!report.allOk) process.exitCode = 1
