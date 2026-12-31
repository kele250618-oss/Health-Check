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
page.on('pageerror', error => {if(!errors.length)console.log(error.message);errors.push(error.message)})
page.on('response', r => { if(r.status()>=400) console.log(r.status(),r.url().slice(-75)) })
await page.addInitScript(() => {
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
  if (!localStorage.getItem('xiaoxi.pet.wardrobeOutfit.v1')) localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'sport')
  localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
  window.trace = []
  const draw = CanvasRenderingContext2D.prototype.drawImage
  CanvasRenderingContext2D.prototype.drawImage = function (img, ...args) {
    if (this.canvas.classList.contains('xiaoxi-rig-canvas')) {
      const name = img.src?.match(/actions\/(wave|cheer|walk)[_.]/)?.[1] ?? img.width + 'x' + img.height
      const cell = img.width === 1536 ? args[0] / 192 : args[0] / 336 + args[1] / 378 * (img.width / 336)
      const id = name + ':' + cell
      if (window.trace.at(-1) !== id) window.trace.push(id)
    }
    return draw.call(this, img, ...args)
  }
})
await page.goto(server.resolvedUrls.local[0] + 'student/history')
const fab = page.locator('.xiaoxi-fab').first()
const moveAway = () => page.mouse.move(10, 10)
await page.waitForFunction(() => window.trace.length > 0,null,{timeout:16000}).catch(async err=>{console.log(await page.locator('body').innerText().then(t=>t.slice(0,180)),await fab.count());throw err})
await page.waitForTimeout(2100)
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
for (let pass = 1; pass <= 2; pass++) {
  await moveAway()
  await page.waitForTimeout(350)
  await page.evaluate(() => { window.trace = [] })
  await fab.hover()
  console.log('hover', pass)
  await verifyOnce('wave')
}
await moveAway()
await preset('walking')
await page.waitForTimeout(900)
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
async function toggle(mode) {
  await fab.click({ button: 'right', force: true })
  const button = page.locator('[data-action="' + mode + '"]')
  if (mode === 'patrol') assert.equal(await button.getAttribute('aria-checked'), 'true')
  await page.evaluate(() => { window.trace = [] })
  await button.click()
  await moveAway()
}
await toggle('patrol')
await page.waitForTimeout(500)
const start = (await fab.boundingBox()).x
await page.waitForTimeout(1200)
assert.equal((await fab.boundingBox()).x, start)
assert.equal(await fab.getAttribute('data-patrol-state'), 'idle')
console.log('patrol stopped at', start)
await toggle('leisure')
await page.waitForTimeout(7500)
const relax = await page.evaluate(() => window.trace.filter(x => x.startsWith('2688x1890:')).map(x => Number(x.split(':')[1])))
console.log('leisure',relax.length,relax.at(-1))
assert.deepEqual(relax, Array.from({length:40}, (_,i)=>i))
await page.evaluate(() => {
  localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'rest')
  localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
})
await page.reload()
await page.waitForFunction(() => window.trace.length > 0,null,{timeout:16000}).catch(async err=>{console.log(await page.locator('body').innerText().then(t=>t.slice(0,180)),await fab.count());throw err})
await page.waitForTimeout(2100)
await toggle('rest')
await page.waitForTimeout(7800)
const sleep = await page.evaluate(() => window.trace.filter(x => x.startsWith('1344x756:')).map(x => x.split(':')[1]).join(''))
console.log('sleep',sleep)
assert.ok(sleep.startsWith('01234567567'))
await toggle('rest')
assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
