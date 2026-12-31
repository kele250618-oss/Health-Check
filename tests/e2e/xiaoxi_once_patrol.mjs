// 从仓库根目录运行 node tests/e2e/xiaoxi_once_patrol.mjs。只用虚构会话。
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from '../../frontend/node_modules/vite/dist/node/index.js'
const server = await createServer({ root: 'frontend', server: { host: '127.0.0.1', port: 5196 } })
await server.listen()
let browser
try {
browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
const page = await ctx.newPage()
await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
  if (route.request().resourceType() === 'eventsource') return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' })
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
const errors = []
page.on('pageerror', error => errors.push(error.message))
await page.addInitScript(() => {
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
  window.trace = []
  const draw = CanvasRenderingContext2D.prototype.drawImage
  CanvasRenderingContext2D.prototype.drawImage = function (img, ...args) {
    if (this.canvas.classList.contains('xiaoxi-rig-canvas')) {
      const name = img.src?.match(/pet\/actions\/(\w+)\.png/)?.[1] ?? img.width + 'x' + img.height
      const cell = args[0] / 336 + args[1] / 378 * 4
      const id = name + ':' + cell
      if (window.trace.at(-1) !== id) window.trace.push(id)
    }
    return draw.call(this, img, ...args)
  }
})
await page.goto(server.resolvedUrls.local[0] + 'student/history')
const fab = page.locator('.xiaoxi-fab').first()
const moveAway = () => page.mouse.move(10, 10)
await page.waitForFunction(() => window.trace.some(id => id.startsWith('idle:')))
async function preset(id) {
  await fab.click({ button: 'right', force: true })
  await page.locator('[data-action="preset"]').click()
  await page.evaluate(() => { window.trace = [] })
  await page.locator('[data-preset="' + id + '"]').click()
  await moveAway()
}
async function verifyOnce(id, expected = 'idle') {
  await page.waitForTimeout(2350)
  const frames = await page.evaluate(name => window.trace.filter(x => x.startsWith(name + ':')), id)
  const state = await page.locator('.xiaoxi-pet-overlay').getAttribute('data-action-name')
  console.log(id, frames.join(' '), 'then', state)
  assert.deepEqual(frames, Array.from({length: 8}, (_, i) => id + ':' + i))
  if (state !== expected) {
    console.log('transition',await page.locator('.xiaoxi-pet-overlay').evaluate(el=>[el.dataset.petFrame,window.trace.slice(-12)]))
    await page.waitForTimeout(1300)
    assert.equal(await page.locator('.xiaoxi-pet-overlay').getAttribute('data-action-name'),expected)
  }
}
for (const name of ['wave', 'cheer', 'wave']) {
  await preset(name)
  await verifyOnce(name)
}
await page.evaluate(() => {
  window.trace = []
  window.dispatchEvent(new CustomEvent('xiaoxi:pet-event', { detail: { type: 'check-in-done' } }))
})
await verifyOnce('cheer')
await preset('walking')
const states = []
for (let i = 0; i < 330; i++) {
  const [state, dir, x] = await fab.evaluate(el => [el.dataset.patrolState, el.dataset.direction, Math.round(el.getBoundingClientRect().left)])
  const key = state + '-' + dir
  if (states.at(-1) !== key) {
    states.push(key)
    console.log(key, x)
  }
  if (states.includes('turn-left') && states.includes('turn-right') && key === 'walk-left') break
  await page.waitForTimeout(100)
}
for (const key of ['walk-left','turn-left','walk-right','turn-right']) assert.ok(states.includes(key), key)
assert.equal(await page.evaluate(() => window.trace.some(x => x.startsWith('walk:'))), false)
await preset('cheer')
await verifyOnce('cheer', 'walk')
assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}

