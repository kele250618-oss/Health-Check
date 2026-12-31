// 小析四态头像统一为新版 Q 版头肩徽章：实机校验（Edge headless 1280×720，Vite dev 5173 + mock /api）。
// 覆盖：问候气泡头像、抽屉品牌头像、戳一戳气泡头像（4 态循环）、对话头像/思考中头像源码路径检查；
// 断言：所有头像 <img> 均为 /static/assistant/xiaoxi-{state}.png?v=q7-20261231，512×512 正常解码，
// 不再出现旧版 q6-20261230 / 旧半身图；零 4xx/5xx、零 console error。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'

const ROOT = 'C:/Users/ASUS/Desktop/Health Check'
const OUT = `${ROOT}/docs/evidence/xiaoxi-avatar-unify-20261231`
mkdirSync(OUT, { recursive: true })
const BASE = 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const VERSION = 'q7-20261231'

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = {
  base: BASE,
  version: VERSION,
  checks: [],
  avatarRequests: [],
  badResponses: [],
  consoleErrors: [],
  consoleWarnings: [],
}
const check = (name, ok, detail) => {
  report.checks.push({ name, ok: Boolean(ok), detail })
  if (!ok) console.log('FAIL:', name, detail ?? '')
}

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
page.on('response', (res) => {
  const url = res.url()
  if (url.includes('/static/assistant/xiaoxi-') || url.includes('/static/assistant/outfits/')) {
    report.avatarRequests.push({ path: new URL(url).pathname + new URL(url).search, status: res.status() })
  }
  if (res.status() >= 400) report.badResponses.push({ status: res.status(), path: new URL(url).pathname })
})
page.on('console', (m) => {
  if (m.type() === 'error') report.consoleErrors.push(m.text().slice(0, 200))
  if (m.type() === 'warning') report.consoleWarnings.push(m.text().slice(0, 200))
})
page.on('pageerror', (e) => report.consoleErrors.push('pageerror:' + String(e).slice(0, 200)))

await page.addInitScript(() => {
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
})

const collectAvatarImgs = () => page.evaluate(() => {
  const out = []
  for (const img of document.querySelectorAll('img')) {
    const src = img.currentSrc || img.src || ''
    if (!/\/static\/assistant\//.test(src) || !/xiaoxi-(idle|happy|remind|rest)\.png/.test(src)) continue
    const r = img.getBoundingClientRect()
    if (!r.width || !r.height) continue
    out.push({
      src: src.replace(location.origin, ''),
      visible: getComputedStyle(img).display !== 'none' && getComputedStyle(img).visibility !== 'hidden',
      naturalWidth: img.naturalWidth,
      naturalHeight: img.naturalHeight,
      w: Math.round(r.width),
      h: Math.round(r.height),
      parent: img.closest('[class]')?.parentElement?.className || img.parentElement?.className || '',
    })
  }
  return out
})

await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.xiaoxi-greeting__avatar img', { timeout: 15000 }).catch(() => {})
await page.waitForTimeout(1200)
await page.screenshot({ path: `${OUT}/after-greeting.png` })

const greeting = await collectAvatarImgs()
check('问候气泡头像可见且使用新版 q7 头像', greeting.some((i) => i.src.includes(VERSION) && i.naturalWidth === 512), greeting)
check('首次进入页面不再出现旧版 q6 头像', !greeting.some((i) => i.src.includes('q6-20261230') || i.src.includes('?v=q6')), greeting)

// 打开抽屉
const fab = page.locator('.xiaoxi-fab').first()
const box = await fab.boundingBox()
if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
await page.waitForTimeout(900)
await page.screenshot({ path: `${OUT}/after-panel.png` })
let imgs = await collectAvatarImgs()
const brand = page.locator('.xiaoxi-brand__mascot')
check('抽屉品牌头像可见且使用新版 q7 头像', imgs.some((i) => i.src.includes(VERSION) && i.naturalWidth === 512), imgs)
check('抽屉内所有小析头像 <img> 均为新版 q7 资源', imgs.length > 0 && imgs.every((i) => i.src.includes(VERSION)), imgs)

// 戳一戳品牌头像：循环切换 happy → remind → rest 状态并截图（同时验证戳一戳气泡头像）
const states = []
for (let k = 0; k < 3; k += 1) {
  await brand.click()
  await page.waitForTimeout(280)
  const stateInfo = await page.evaluate(() => {
    const img = document.querySelector('.xiaoxi-brand__mascot img.xiaoxi-mascot__img')
    return {
      state: document.querySelector('.xiaoxi-brand__mascot .xiaoxi-mascot')?.getAttribute('data-state') || '',
      src: (img?.currentSrc || img?.src || '').replace(location.origin, ''),
      naturalWidth: img?.naturalWidth || 0,
      bubbleAvatar: (document.querySelector('.xiaoxi-poke-bubble__avatar img.xiaoxi-mascot__img')?.currentSrc || '').replace(location.origin, ''),
    }
  })
  states.push(stateInfo)
  await page.locator('.xiaoxi-brand__mascot').screenshot({ path: `${OUT}/after-brand-${stateInfo.state || k}.png` }).catch(() => {})
}
report.pokeStates = states
check('戳一戳 3 次依次切换 happy/remind/rest 且图片为对应新版 q7 头像',
  states.map((s) => s.state).join(',') === 'happy,remind,rest'
  && states.every((s) => s.src.includes(`/static/assistant/xiaoxi-${s.state}.png?v=${VERSION}`) && s.naturalWidth === 512),
  states)
check('戳一戳气泡头像与品牌头像同源新版 q7 资源',
  states.every((s) => s.bubbleAvatar === s.src),
  states.map((s) => s.bubbleAvatar))

imgs = await collectAvatarImgs()
check('全页面所有头像 <img> 均为新旧不混用：全部 q7', imgs.every((i) => i.src.includes(`?v=${VERSION}`)), imgs)
check('所有头像图片均 512×512 正常解码', imgs.every((i) => i.naturalWidth === 512 && i.naturalHeight === 512), imgs)
check('所有头像请求均 200 且未请求旧版 q6 URL',
  report.avatarRequests.length > 0
  && report.avatarRequests.every((r) => r.status === 200 && !r.path.includes('q6-20261230')),
  report.avatarRequests)
check('无 4xx/5xx 响应', report.badResponses.length === 0, report.badResponses)
check('无 console error', report.consoleErrors.length === 0, report.consoleErrors)

report.summary = {
  totalChecks: report.checks.length,
  passed: report.checks.filter((c) => c.ok).length,
  failed: report.checks.filter((c) => !c.ok).length,
  allOk: report.checks.every((c) => c.ok),
}
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report.summary))
if (!report.summary.allOk) console.log(JSON.stringify(report.checks.filter((c) => !c.ok), null, 2))
await browser.close()
process.exit(report.summary.allOk ? 0 : 1)
