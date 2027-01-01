// 换装后功能交互 / 拖拽不串出其他服装的实机回归：
// 通过 hook XiaoXiRigCanvas 的 drawImage 来源，断言所有状态下只绘制当前穿搭精灵图，
// 不出现 /characters/xiaoxi/parts/*.png 或 walk.png 旧 rig 部件。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = 'C:/Users/ASUS/Desktop/Health Check/logs/xiaoxi-current/no-bleed'
mkdirSync(OUT, { recursive: true })
const BASE = 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const LEGACY_RIG = /\/characters\/xiaoxi\/(parts\/|walk\.png)/

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { checks: {}, legacySources: [], badResponses: [], consoleErrors: [] }

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
const page = await ctx.newPage()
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
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
  localStorage.setItem('xiaoxi.pet.debug.v1', '1')
  localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'study')
  localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
  const orig = CanvasRenderingContext2D.prototype.drawImage
  window.__drawLog = []
  CanvasRenderingContext2D.prototype.drawImage = function (...args) {
    if (this.canvas?.classList?.contains('xiaoxi-rig-canvas')) {
      const src = args[0]
      const label = src?.currentSrc || src?.src || (src?.width ? `Bitmap:${src.width}x${src.height}` : 'unknown')
      window.__drawLog.push(label)
      if (window.__drawLog.length > 400) window.__drawLog.shift()
    }
    return orig.apply(this, args)
  }
})
await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
const close = page.locator('.xiaoxi-greeting__close').first()
if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
await page.waitForResponse((r) => r.url().includes('/assets/outfits/review/spritesheet_all.png') && r.status() === 200, { timeout: 15000 })
await page.waitForTimeout(1000)

async function snapshot(name) {
  await page.evaluate(() => { window.__drawLog = [] })
  await page.waitForTimeout(250)
  const info = await page.evaluate(() => {
    const log = window.__drawLog
    const counts = {}
    for (const label of log) counts[label] = (counts[label] || 0) + 1
    const fab = document.querySelector('.xiaoxi-fab')
    const canvas = document.querySelector('.xiaoxi-rig-canvas')
    const r = fab?.getBoundingClientRect()
    let visible = 0
    if (r && canvas) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const x = Math.max(0, Math.round((r.left - 24) * dpr))
      const y = Math.max(0, Math.round((r.top - 24) * dpr))
      const w = Math.min(canvas.width - x, Math.round((r.width + 48) * dpr))
      const h = Math.min(canvas.height - y, Math.round((r.height + 48) * dpr))
      const data = canvas.getContext('2d').getImageData(x, y, w, h).data
      for (let i = 3; i < data.length; i += 4) if (data[i] > 16) visible++
    }
    return { outfit: fab?.dataset.petOutfit, activity: fab?.dataset.activityMode, sources: counts, visible }
  })
  const fabBox = await page.locator('.xiaoxi-fab').boundingBox()
  if (fabBox) {
    await page.screenshot({
      path: `${OUT}/${name}.png`,
      clip: { x: Math.max(0, fabBox.x - 60), y: Math.max(0, fabBox.y - 60), width: Math.min(1280, fabBox.width + 120), height: Math.min(720, fabBox.height + 120) },
    })
  }
  for (const label of Object.keys(info.sources)) {
    if (LEGACY_RIG.test(label)) report.legacySources.push({ check: name, label })
  }
  report.checks[name] = info
  return info
}

async function dragBy(dx, dy) {
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 8 })
  return page.waitForTimeout(250)
}

async function rightClickMenu(action) {
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })
  await page.waitForTimeout(150)
  await page.locator(`.xiaoxi-pet-menu__item[data-action="${action}"]`).click()
  await page.waitForTimeout(200)
}

await snapshot('01-study-idle')
await dragBy(120, -80)
await snapshot('02-study-dragging')
await page.mouse.up()
await page.waitForTimeout(300)
await snapshot('03-study-after-drag')

await rightClickMenu('rest')
await snapshot('04-study-rest')
await rightClickMenu('rest')
await rightClickMenu('leisure')
await snapshot('05-study-leisure')

await rightClickMenu('outfit')
await page.locator('.xiaoxi-pet-menu__outfit[data-outfit="rest"]').click()
// 4 套精灵图在初始化阶段已一起预加载，切换时直接命中缓存，不重复发请求
await page.waitForTimeout(700)
await snapshot('06-rest-leisure')
await dragBy(-100, -60)
await snapshot('07-rest-dragging')
await page.mouse.up()

await browser.close()
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2))
// 休息/睡觉模式：学习服专属 20 帧睡眠雪碧图（Bitmap:1120x896）或通用 16 帧睡觉雪碧图（Bitmap:1344x1512）；
// 学习装运动休闲模式使用高清喝水/拉伸雪碧图（Bitmap:2688x1512）；其余状态仍只允许当前穿搭精灵图（Bitmap:1600x800）
const failedNames = Object.entries(report.checks)
  .filter(([, info]) => {
    const okSources = Object.keys(info.sources).every((s) => s === 'Bitmap:1600x800'
      || (info.activity === 'rest' && (s === 'Bitmap:1120x896' || s === 'Bitmap:1344x1512'))
      || (info.activity === 'leisure' && s === (info.outfit === 'rest' ? 'Bitmap:1344x756' : 'Bitmap:2688x1512')))
    return !okSources || info.visible < 100
  })
  .map(([name]) => name)
const ok = report.legacySources.length === 0 && failedNames.length === 0 && report.badResponses.length === 0 && report.consoleErrors.length === 0
console.log('checks:', Object.keys(report.checks).join(', '))
console.log('legacySources:', report.legacySources.length, 'failedChecks:', failedNames, 'badResponses:', report.badResponses.length, 'consoleErrors:', report.consoleErrors.length)
console.log('ALL_OK:', ok)
if (!ok) process.exitCode = 1
