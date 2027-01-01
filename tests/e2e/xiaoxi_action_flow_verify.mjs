// 小析行动流库实机校验：真实浏览器内触发 neutral_wave / happy / angry_pout / sad / wave / cheer（均为 loop:false 单次播放），
// 核对资源 200、单格切片（4 帧 336×756 / 8 帧 192×448）、帧序、播放完自动回 idle、
// 动作锁与冷却生效。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = 'C:/Users/ASUS/Desktop/Health Check/docs/evidence/xiaoxi-action-flow-20261231'
mkdirSync(OUT, { recursive: true })
const BASE = process.env.XIAOXI_BASE || 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = {
  assets: {},
  requests404: [],
  badResponses: [],
  consoleErrors: [],
  flows: {},
}

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
const page = await ctx.newPage()
await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
  if (route.request().resourceType() === 'eventsource') return route.fulfill({ status: 204 })
  const path = new URL(route.request().url()).pathname
  const json = path.endsWith('/me')
    ? { id: 777, role: 'STUDENT', login: 'pet_fixture', displayName: '虚构学生', mustChangePassword: false }
    : path.endsWith('/csrf')
      ? { token: 'fixture', headerName: 'X-XSRF-TOKEN' }
      : path.endsWith('/assistant/status')
        ? { enabled: true }
        : path.endsWith('/pet/state')
          ? { persisted: false, intimacy: 0 }
          : path.endsWith('/daily-summary')
            ? { consents: {}, training3d: {}, diet3d: {}, todaySessions: [], notices: [], unreadNotifications: 0 }
            : path.endsWith('/weather')
              ? { degraded: true, source: 'DEMO', demo: true }
              : []
  return route.fulfill({ json })
})
page.on('response', (res) => {
  const path = new URL(res.url()).pathname
  if (path.startsWith('/characters/xiaoxi/actions/')) report.assets[path] = res.status()
  if (res.status() >= 400) {
    report.badResponses.push({ status: res.status(), path })
    if (res.status() === 404) report.requests404.push(path)
  }
})
page.on('console', (m) => {
  if (m.type() === 'error') report.consoleErrors.push(m.text().slice(0, 200))
})
page.on('pageerror', (e) => report.consoleErrors.push('pageerror:' + String(e).slice(0, 200)))

await page.addInitScript(() => {
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
  localStorage.setItem('xiaoxi.pet.debug.v1', '1')
  localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'sport')
  localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
  window.__actionDraws = []
  const orig = CanvasRenderingContext2D.prototype.drawImage
  CanvasRenderingContext2D.prototype.drawImage = function (...args) {
    const img = args[0]
    const src = img && img.src ? String(img.src) : ''
    if (src.includes('/characters/xiaoxi/actions/')) {
      this.__xiaoxiActionSrc = src
      window.__actionDraws.push({
        t: performance.now(),
        src: src.split('/').pop(),
        sx: args[1],
        sy: args[2],
        sw: args[3],
        sh: args[4],
        dx: args[5],
        dy: args[6],
        dw: args[7],
        dh: args[8],
        canvasW: this.canvas.width,
        canvasH: this.canvas.height,
      })
    }
    return orig.apply(this, args)
  }
  // 记录每帧 clearRect（按 canvas 实例）在行动流绘制前是否发生：在 drawImage 内读取本帧最近一次 clearRect 序号。
  window.__frameSeq = 0
  const origClear = CanvasRenderingContext2D.prototype.clearRect
  CanvasRenderingContext2D.prototype.clearRect = function (...args) {
    window.__frameSeq += 1
    this.__lastClear = { seq: window.__frameSeq, args }
    return origClear.apply(this, args)
  }
})

const assetWaits = [
  '/assets/outfits/sport/spritesheet_all.png',
  '/characters/xiaoxi/actions/neutral_wave_4f.png',
  '/characters/xiaoxi/actions/happy_4f.png',
  '/characters/xiaoxi/actions/angry_pout_4f.png',
  '/characters/xiaoxi/actions/sad_4f.png',
  '/characters/xiaoxi/actions/wave_8f.png',
  '/characters/xiaoxi/actions/wave_sport_8f.png',
  '/characters/xiaoxi/actions/wave_training_8f.png',
  '/characters/xiaoxi/actions/wave_review_8f.png',
  '/characters/xiaoxi/actions/wave_rest_8f.png',
  '/characters/xiaoxi/actions/cheer_8f.png',
].map((part) => page.waitForResponse((r) => r.url().includes(part) && r.status() === 200, { timeout: 20000 }))
await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
const close = page.locator('.xiaoxi-greeting__close').first()
if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
await Promise.all(assetWaits)
await page.waitForTimeout(1200)

async function playFlow(id) {
  await page.evaluate(() => { window.__actionDraws = [] })
  const first = await page.evaluate((flowId) => window.__XIAOXI_ACTION_FLOW__.play(flowId), id)
  // 播放中立刻连点：应被动作锁拒绝
  const lockedClick = await page.evaluate((flowId) => window.__XIAOXI_ACTION_FLOW__.play(flowId), id)
  await page.waitForFunction(() => window.__XIAOXI_ACTION_FLOW__.snapshot().state === 'idle', null, {
    timeout: 5000,
    polling: 16,
  })
  const idleSnap = await page.evaluate(() => window.__XIAOXI_ACTION_FLOW__.snapshot())
  const draws = await page.evaluate(() => window.__actionDraws)
  // 冷却期内立刻再点：应被冷却拒绝
  const cooldownClick = await page.evaluate((flowId) => ({
    ok: window.__XIAOXI_ACTION_FLOW__.play(flowId),
    reason: window.__XIAOXI_ACTION_FLOW__.rejectReason(),
  }), id)
  await page.waitForTimeout(450)
  const replay = await page.evaluate((flowId) => window.__XIAOXI_ACTION_FLOW__.play(flowId), id)
  await page.waitForTimeout(120)
  await page.evaluate(() => window.__XIAOXI_ACTION_FLOW__.stop())
  await page.waitForTimeout(200)
  return { first, lockedClick, after: { snapshot: idleSnap, draws }, cooldownClick, replay }
}

// cheer 现为 loop:false 单次行动流（与其它行动流一致：播完自动回 idle），走同一 playFlow 校验路径。
const neutral = await playFlow('neutral_wave')
const happy = await playFlow('happy')
const angry = await playFlow('angry_pout')
const sad = await playFlow('sad')
const wave = await playFlow('wave')
const cheer = await playFlow('cheer')
report.flows.neutral_wave = neutral
report.flows.happy = happy
report.flows.angry_pout = angry
report.flows.sad = sad
report.flows.wave = wave
report.flows.cheer = cheer

// 补充播放中实机截图（不影响上面的时序遍历断言）。sad 4fps 每帧 250ms，取 380ms 落在第 1~2 帧。
for (const [id, waitMs] of [['neutral_wave', 320], ['happy', 350], ['angry_pout', 320], ['sad', 380], ['wave', 260], ['cheer', 320]]) {
  await page.evaluate((flowId) => window.__XIAOXI_ACTION_FLOW__.play(flowId), id)
  await page.waitForTimeout(waitMs)
  const fab = await page.locator('.xiaoxi-fab').boundingBox()
  if (fab) {
    await page.screenshot({
      path: `${OUT}/live-${id}-playing.png`,
      clip: { x: Math.max(0, fab.x - 80), y: Math.max(0, fab.y - 90), width: Math.min(1280, fab.width + 160), height: Math.min(720, fab.height + 180) },
    })
  }
  // 截图落在 320ms 左右的播放中帧；wave 6fps×8 帧+110ms 过渡约 1.44s、cheer 8×180ms=1.44s，均仍在播放窗口内。
  await page.waitForTimeout(1600)
}

await browser.close()
writeFileSync(`${OUT}/verify-live.json`, JSON.stringify(report, null, 2))

const ACTION_SPECS = {
  neutral_wave: { frameWidth: 336, frameHeight: 756, frameCount: 4 },
  happy: { frameWidth: 336, frameHeight: 756, frameCount: 4 },
  angry_pout: { frameWidth: 336, frameHeight: 756, frameCount: 4 },
  sad: { frameWidth: 336, frameHeight: 756, frameCount: 4 },
  wave: { frameWidth: 192, frameHeight: 448, frameCount: 8 },
  cheer: { frameWidth: 192, frameHeight: 448, frameCount: 8 },
}
const checkFlow = (name, flow) => {
  const spec = ACTION_SPECS[name]
  const draws = flow.after.draws
  const sxs = [...new Set(draws.map((d) => d.sx))]
  const expectedSx = Array.from({ length: spec.frameCount }, (_, index) => index * spec.frameWidth)
  const cellsOk = draws.every(
    (d) => d.sy === 0 && d.sw === spec.frameWidth && d.sh === spec.frameHeight,
  )
  const uniform = draws.every(
    (d) => Math.abs(d.dw - spec.frameWidth) < 1e-6 && Math.abs(d.dh - spec.frameHeight) < 1e-6,
  )
  return {
    name,
    firstAccepted: flow.first === true,
    lockedClickRejected: flow.lockedClick === false,
    endedInIdle: flow.after.snapshot.state === 'idle' && flow.after.snapshot.playing === false,
    cooldownRejected: flow.cooldownClick.ok === false && flow.cooldownClick.reason === 'cooldown',
    replayAccepted: flow.replay === true,
    drawCount: draws.length,
    distinctSx: sxs.sort((a, b) => a - b),
    allFramesUsed: expectedSx.every((sx) => sxs.includes(sx)),
    cellsOk,
    uniform,
    allOk:
      flow.first === true &&
      flow.lockedClick === false &&
      flow.after.snapshot.state === 'idle' &&
      flow.after.snapshot.playing === false &&
      flow.cooldownClick.ok === false &&
      flow.cooldownClick.reason === 'cooldown' &&
      flow.replay === true &&
      cellsOk &&
      uniform &&
      expectedSx.every((sx) => sxs.includes(sx)),
  }
}
const checks = [
  checkFlow('neutral_wave', neutral),
  checkFlow('happy', happy),
  checkFlow('angry_pout', angry),
  checkFlow('sad', sad),
  checkFlow('wave', wave),
  checkFlow('cheer', cheer),
]
const EXPECTED_ASSETS = [
  '/characters/xiaoxi/actions/neutral_wave_4f.png',
  '/characters/xiaoxi/actions/happy_4f.png',
  '/characters/xiaoxi/actions/angry_pout_4f.png',
  '/characters/xiaoxi/actions/sad_4f.png',
  '/characters/xiaoxi/actions/wave_8f.png',
  '/characters/xiaoxi/actions/wave_sport_8f.png',
  '/characters/xiaoxi/actions/wave_training_8f.png',
  '/characters/xiaoxi/actions/wave_review_8f.png',
  '/characters/xiaoxi/actions/wave_rest_8f.png',
  '/characters/xiaoxi/actions/cheer_8f.png',
]
const allOk =
  checks.every((c) => c.allOk) &&
  EXPECTED_ASSETS.every((path) => report.assets[path] === 200) &&
  Object.values(report.assets).every((s) => s === 200) &&
  report.requests404.length === 0 &&
  report.badResponses.length === 0 &&
  report.consoleErrors.length === 0
console.log(JSON.stringify({ allOk, checks, assets: report.assets, requests404: report.requests404, consoleErrors: report.consoleErrors }, null, 2))
writeFileSync(`${OUT}/summary.json`, JSON.stringify({ allOk, checks }, null, 2))
process.exit(allOk ? 0 : 1)
