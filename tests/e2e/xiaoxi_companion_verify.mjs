// 独立的浏览器交互回归。使用本地虚构夹具和虚拟时钟，不连接数据库、高德或系统通知。
// 先在 desktop 执行 npm run build，再在项目根目录执行 node tests/e2e/xiaoxi_companion_verify.mjs。
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { createServer, preview } from '../../frontend/node_modules/vite/dist/node/index.js'
import vue from '../../frontend/node_modules/@vitejs/plugin-vue/dist/index.mjs'

const repo = fileURLToPath(new URL('../../', import.meta.url))
const output = resolve(repo, 'backend/target/xiaoxi-companion-verify')
mkdirSync(output, { recursive: true })
const weather = {
  source: 'AMAP', city: '福州市', weather: '晴', temperature: '22', windPower: '3',
  advice: '出门前看看现场天气。', demo: false, degraded: false,
  fetchedAt: '2026-12-29T18:30:00', expiresAt: '2026-12-29T19:00:00',
}
const summary = {
  today: '2026-12-29', growthEnabled: true, consents: { training: true, nutrition: false },
  todaySessions: [{ sessionId: 11, planId: 3, startTime: '19:00', templateName: '下肢力量练习', slotLabel: '晚间' }],
  weekProgress: { weekStart: '2026-12-28', dueCount: 4, doneCount: 2, completionRate: 50, completionRateText: '50%' },
  training3d: { authorized: true, discomfortCount: 0 }, diet3d: { authorized: false },
  weeklyReview: null, unreadNotifications: 2, notices: [],
}

async function fixturePage(browser, width, height, mode = 'web') {
  const touch = width < 500
  const page = await browser.newPage({
    viewport: { width, height }, timezoneId: 'Asia/Shanghai', isMobile: touch, hasTouch: touch,
  })
  const errors = []
  const calls = { scores: 0, summary: 0 }
  page.on('response', response => {
    if (response.status() >= 400) console.error(response.status(), new URL(response.url()).pathname)
  })
  page.on('console', message => {
    if (message.type() === 'error') console.error(message.text().slice(0, 240))
  })
  page.on('pageerror', error => {
    errors.push(error.message)
    console.error(error.message)
  })
  page.setDefaultTimeout(6000)
  const clock = mode === 'web' ? '18:44' : '08:30'
  await page.clock.install({ time: new Date(`2026-12-29T${clock}:00+08:00`) })
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname
    let json
    if (path.endsWith('/me')) {
      json = { displayName: '虚构学员', id: 951, login: 'demo', role: 'STUDENT', mustChangePassword: false }
    } else if (path.endsWith('/me/tests')) {
      calls.scores++
      json = [{ batchMode: 'FORMAL', grade: '良好', ruleSetDemo: false }]
    } else if (path.endsWith('/daily-summary')) {
      calls.summary++
      json = mode === 'revoked' ? { ...summary, consents: { training: false, nutrition: false } } : summary
    } else if (path.endsWith('/weather')) {
      json = mode === 'web' ? weather : {
        ...weather, demo: mode === 'demo', degraded: mode === 'demo',
        fetchedAt: '2026-12-29T08:29:00', expiresAt: '2026-12-29T09:00:00',
      }
    } else {
      errors.push('未预期的请求 ' + path)
      return route.abort()
    }
    return route.fulfill({ json })
  })
  return { page, touch, calls, errors }
}

async function checkWeb(browser, base, width, height, skin) {
  const { page, touch, calls, errors } = await fixturePage(browser, width, height)
  await page.addInitScript(value => localStorage.setItem('xiaoxi.ui.skin.v1', value), skin)
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.evaluate(dark => {
    document.documentElement.classList.toggle('dark', dark)
    document.body.style.background = dark ? '#202826' : '#f1f5f3'
  }, width === 390)
  const fab = page.locator('.xiaoxi-fab')
  const card = page.locator('.xiaoxi-greeting')
  const tap = el => touch ? el.tap() : el.click()
  const action = topic => card.locator(`[data-topic="${topic}"]`)
  const snap = async name => {
    await page.waitForTimeout(250)
    const rect = await card.boundingBox()
    assert(rect.x >= 0 && rect.x + rect.width <= width && rect.y >= 0 && rect.y + rect.height <= height)
    assert(await card.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    const w = Math.min(355, width)
    await page.screenshot({
      path: resolve(output, `${name}-${width}.png`),
      clip: { x: width - w, y: Math.max(0, Math.round(rect.y) - 15), width: w, height: Math.round(rect.height) + 112 },
    })
  }
  await fab.waitFor()
  if (!await card.isVisible()) await fab.click({ button: 'right' })
  await card.waitFor()
  assert.equal(await fab.getAttribute('data-xiaoxi-skin'), skin)
  await assertTransparent(fab)
  // 普通桌宠悬停/聚焦不再生成“小析 · 套装”黑色悬浮标签。
  assert.equal(await fab.evaluate(el => getComputedStyle(el, '::after').content), 'none')
  // 默认折叠：问候气泡只展示问候语，不直接铺开互动区与“小析装扮”。
  const more = card.locator('[data-testid="xiaoxi-greeting-more"]')
  assert.equal(await more.getAttribute('aria-expanded'), 'false')
  assert.equal(await card.locator('.xiaoxi-companion').count(), 0)
  assert.equal(await card.locator('.pet-wardrobe').count(), 0)
  await snap('greeting-collapsed')
  // 通过气泡底部入口按需展开互动区与装扮设置。
  if (await more.count() && await more.getAttribute('aria-expanded') !== 'true') await tap(more)
  assert.equal(await more.getAttribute('aria-expanded'), 'true')
  await tap(action('pet'))
  assert.equal(await more.getAttribute('aria-expanded'), 'true')
  assert.match(await card.innerText(), /比个心/)
  await snap('pet')
  await tap(action('schedule'))
  await card.getByText(/19:00/).waitFor()
  await snap('schedule')
  await tap(action('weather'))
  await card.getByText(/晴 22℃/).waitFor()
  assert.equal(calls.scores, 0)
  await tap(action('progress'))
  await card.getByText(/良好/).waitFor()
  assert.equal(calls.scores, 1)
  await snap('progress')
  await tap(card.locator('.xiaoxi-greeting__close'))
  await page.mouse.move(10, 5)
  await card.waitFor({ state: 'hidden' })
  await page.clock.fastForward(30_500)
  await page.locator('.xiaoxi-fab--edge').waitFor()
  await page.clock.fastForward(30_500)
  await card.getByText(/快开始了/).waitFor()
  await snap('reminder')
  await tap(card.locator('.xiaoxi-greeting__dnd'))
  await card.waitFor({ state: 'hidden' })
  if (touch) {
    // 触屏环境用键盘入口验证同一“互动与换装”展开路径，避免长按手势与菜单入场动画竞争。
    await fab.focus()
    await page.keyboard.press('ArrowUp')
  } else {
    await fab.click({ button: 'right' })
    await page.locator('.xiaoxi-pet-menu').waitFor()
    await page.locator('.xiaoxi-pet-menu [data-action="companion"]').click()
  }
  await card.getByText('恢复提醒').waitFor()
  assert.equal(await page.locator('.xiaoxi-panel').count(), 0)
  await tap(card.locator('.xiaoxi-greeting__dnd'))
  await tap(card.locator('.xiaoxi-greeting__close'))
  await card.waitFor({ state: 'hidden' })
  if (!touch) {
    await fab.focus()
    await page.keyboard.press('ArrowUp')
    await action('pet').waitFor()
    assert(await action('pet').evaluate(el => document.activeElement === el))
    await page.keyboard.press('Escape')
    await card.waitFor({ state: 'hidden' })
  }
  await tap(fab)
  await page.locator('.xiaoxi-panel').waitFor()
  assert.deepEqual(errors, [])
  await page.close()
  console.log('PASS Web', width, height, skin, calls)
}

async function assertTransparent(locator) {
  const style = await locator.evaluate(el => {
    const css = getComputedStyle(el)
    return [css.boxShadow, css.backgroundColor, css.backgroundImage, css.borderWidth]
  })
  assert.deepEqual(style, ['none', 'rgba(0, 0, 0, 0)', 'none', '0px'])
}

async function checkDesktop(browser, base, mode) {
  const { page, calls, errors } = await fixturePage(browser, 800, 780, mode)
  await page.addInitScript(dnd => {
    localStorage.setItem('xiaokang.settings.v1', JSON.stringify({ morningTime: '08:30', eveningTime: '19:00', dnd }))
    window.notices = []
    window.Notification = class {
      static permission = 'granted'
      constructor(title, options) { window.notices.push([title, options.body]) }
    }
  }, mode === 'dnd')
  await page.goto(base, { waitUntil: 'networkidle' })
  await page.getByLabel('折叠为悬浮球').click()
  const ball = page.locator('.floating-ball')
  await assertTransparent(ball)
  await assertTransparent(ball.locator('.floating-ball__core'))
  await ball.hover()
  assert.equal(await ball.locator('.floating-ball__core').getAttribute('data-state'), 'happy')
  if (mode === 'normal') {
    await page.screenshot({ path: resolve(output, 'desktop-pet.png'), clip: { x: 590, y: 570, width: 210, height: 210 } })
  }
  await ball.click()
  await page.locator('.panel').waitFor()
  await page.clock.fastForward(10.5 * 60 * 60 * 1000)
  if (mode !== 'dnd') await page.waitForFunction(() => window.notices.length === 2)
  await page.clock.fastForward(60_000)
  const events = await page.evaluate(() => window.notices)
  assert.equal(events.length, mode === 'dnd' ? 0 : 2)
  if (mode === 'normal') {
    assert.match(events[0][1], /晴 22℃/)
    assert.match(events[0][1], /19:00/)
    assert.match(events[1][1], /2\/4/)
    assert.equal(calls.summary, 2)
  }
  if (mode === 'revoked') assert.doesNotMatch(JSON.stringify(events), /19:00|2\/4/)
  if (mode === 'demo') assert.doesNotMatch(events[0][1], /晴|22℃/)
  assert.deepEqual(errors, [])
  await page.close()
  console.log('PASS desktop preview', mode, events.length)
}

const root = resolve(repo, 'frontend')
const entry = resolve(root, 'src/companion-fixture.ts').replaceAll('\\', '/')
const web = await createServer({
  root, configFile: false, cacheDir: resolve(root, 'node_modules/.vite-companion'),
  server: { host: '127.0.0.1', port: 5189, strictPort: true, hmr: false },
  resolve: { alias: { '@': resolve(root, 'src') } },
  optimizeDeps: { noDiscovery: true, include: ['vue', 'vue-router', '@element-plus/icons-vue', 'axios', 'element-plus/es/components/icon/index.mjs'] },
  plugins: [vue(), {
    name: 'companion-fixture',
    resolveId(id) { if (id === '/src/companion-fixture.ts') return entry },
    load(id) {
      if (id === entry) return `
        import { createApp } from 'vue'
        import { createRouter, createMemoryHistory } from 'vue-router'
        import { ElIcon } from 'element-plus/es/components/icon/index.mjs'
        import 'element-plus/dist/index.css'
        import '@/styles/main.css'
        import Assistant from '@/components/XiaoXiAssistant.vue'
        const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: Assistant }] })
        createApp(Assistant).use(router).component('ElIcon', ElIcon).mount('#app')
      `
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url !== '/') return next()
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        res.end('<!DOCTYPE html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="app"></div><script type="module" src="/src/companion-fixture.ts"></script>')
      })
    },
  }],
})
let browser, desktop
try {
  browser = await chromium.launch({ channel: 'msedge', headless: true })
  await web.listen()
  const base = 'http://127.0.0.1:5189/'
  await checkWeb(browser, base, 1440, 900, 'cartoon')
  await checkWeb(browser, base, 390, 844, 'cartoon')
  await checkWeb(browser, base, 320, 568, 'default')
  desktop = await preview({
    root: resolve(repo, 'desktop'), configFile: false, preview: { host: '127.0.0.1', port: 5192, strictPort: true },
  })
  for (const mode of ['normal', 'dnd', 'revoked', 'demo']) {
    await checkDesktop(browser, 'http://127.0.0.1:5192/', mode)
  }
} finally {
  await browser?.close()
  desktop?.httpServer.close()
  await web.close()
}
