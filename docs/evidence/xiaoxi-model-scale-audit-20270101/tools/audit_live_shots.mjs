// 实机对比截图：sport 待机 → 睡眠 enter 关键帧 → 熟睡循环 → 唤醒回归待机（关闭调试台，真实页面像素）
import { chromium } from 'file:///C:/Users/ASUS/Desktop/Health Check/tests/e2e/node_modules/playwright-core/index.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'

const BASE = 'http://127.0.0.1:5175'
const OUT = 'C:/Users/ASUS/AppData/Local/Doubao/User Data/Default/.doubao/agent_mode/workspace/.sessions/38463113670275074/agents/m_0cwT0sDMq2a/audit_live_out/clean'
mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, locale: 'zh-CN' })
const page = await ctx.newPage()
await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
  if (route.request().resourceType() === 'eventsource') return route.fulfill({ status: 204 })
  const path = new URL(route.request().url()).pathname
  const json = path.endsWith('/me') ? { id: 777, role: 'STUDENT', login: 'pet_fixture', displayName: '虚构学生', mustChangePassword: false }
    : path.endsWith('/csrf') ? { token: 'fixture', headerName: 'X-XSRF-TOKEN' }
      : path.endsWith('/assistant/status') ? { enabled: true, aiEnabled: true, modelMode: 'GLOBAL', modelLabel: 'Fixture', reason: null }
        : path.endsWith('/pet/state') ? { persisted: false, intimacy: 0 }
          : path.endsWith('/daily-summary') ? { consents: {}, training3d: {}, diet3d: {}, todaySessions: [], notices: [], unreadNotifications: 0 }
            : path.endsWith('/weather') ? { degraded: true, source: 'DEMO', demo: true }
              : []
  return route.fulfill({ json })
})
await page.addInitScript(() => {
  const now = new Date()
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'sport')
  localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
  localStorage.setItem('xiaoxi.pet.debug.v1', '0')
  localStorage.setItem('xiaoxi.pet.framePreset.v1', 'calm')
  localStorage.setItem('xiaoxi.greeting.dndDate.v1', day)
})
await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
const close = page.locator('.xiaoxi-greeting__close').first()
if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
await page.waitForSelector('.xiaoxi-rig-canvas', { timeout: 20000 })
await page.waitForTimeout(1800)
await page.mouse.move(5, 5)
await page.waitForTimeout(250)

async function shot(name) {
  // 直接截取可见 canvas 的真实像素包围盒（透明底），排除调试台/菜单/气泡等 DOM 干扰
  const dataUrl = await page.evaluate(() => {
    const c = document.querySelector('.xiaoxi-rig-canvas')
    const ctx = c.getContext('2d', { willReadFrequently: true })
    const W = c.width, H = c.height
    const d = ctx.getImageData(0, 0, W, H).data
    let x0 = W, y0 = H, x1 = -1, y1 = -1
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (d[(y * W + x) * 4 + 3] > 16) {
          if (x < x0) x0 = x
          if (x > x1) x1 = x
          if (y < y0) y0 = y
          if (y > y1) y1 = y
        }
      }
    }
    if (x1 < 0) return null
    const pad = 14
    const sx = Math.max(0, x0 - pad), sy = Math.max(0, y0 - pad)
    const sw = Math.min(W - sx, x1 - x0 + 1 + pad * 2), sh = Math.min(H - sy, y1 - y0 + 1 + pad * 2)
    const t = document.createElement('canvas')
    t.width = sw; t.height = sh
    t.getContext('2d').drawImage(c, sx, sy, sw, sh, 0, 0, sw, sh)
    return t.toDataURL('image/png')
  })
  if (dataUrl) writeFileSync(`${OUT}/${name}.png`, Buffer.from(dataUrl.split(',')[1], 'base64'))
}
async function rightClickMenu(action) {
  await page.keyboard.press('Escape').catch(() => {})
  await page.waitForTimeout(60)
  let opened = false
  for (let i = 0; i < 5 && !opened; i++) {
    const box = await page.locator('.xiaoxi-fab').boundingBox()
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })
    try {
      await page.locator('.xiaoxi-pet-menu').waitFor({ state: 'visible', timeout: 1200 })
      opened = true
    } catch { await page.waitForTimeout(100) }
  }
  if (!opened) throw new Error('menu not opened')
  await page.locator(`.xiaoxi-pet-menu__item[data-action="${action}"]`).click()
}

await shot('01-idle')
await rightClickMenu('rest')
await page.waitForTimeout(220); await shot('02-sleep-enter-f0')
await page.waitForTimeout(680); await shot('03-sleep-enter-f3')
await page.waitForTimeout(1650); await shot('04-sleep-enter-f9')
await page.waitForTimeout(1300); await shot('05-sleep-enter-f11')
await page.waitForTimeout(1600); await shot('06-sleep-loop-f12-15')
await rightClickMenu('rest')
await page.waitForTimeout(1900); await shot('07-after-wake')
console.log('done')
await browser.close()
