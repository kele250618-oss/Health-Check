import { chromium } from '../../../tests/e2e/node_modules/playwright-core/index.mjs'
import { writeFileSync, mkdirSync } from 'node:fs'

const ROOT = 'C:/Users/ASUS/Desktop/Health Check'
const OUT = `${ROOT}/docs/evidence/xiaoxi-turn-audit-20270101`
mkdirSync(`${OUT}/shots`, { recursive: true })
const BASE = process.env.XIAOXI_BASE || 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
const page = await context.newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push('console:' + m.text().slice(0, 220)) })
page.on('pageerror', (e) => errors.push('pageerror:' + String(e).slice(0, 220)))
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
await page.addInitScript(() => {
  // 确定性：始终选择向右起步（0.86 > 0.5），缩短待机等待但不影响转身逻辑。
  const seeded = () => 0.86
  Math.random = seeded
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'on')
  localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'sport')
  localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
})
await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
const close = page.locator('.xiaoxi-greeting__close').first()
if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
await page.mouse.move(5, 5)
await page.waitForTimeout(700)
const setupPet = () => page.evaluate(() => {
  let el = document.querySelector('.xiaoxi-root')
  let inst = el?.__vueParentComponent
  let guard = 0
  while (inst && guard++ < 40) {
    if (inst.setupState?.pet && typeof inst.setupState.pet.setPatrolPreference === 'function') break
    inst = inst.parent
  }
  window.__findPet = () => inst?.setupState?.pet ?? null
})
await setupPet()

async function sampleTurn(outfit) {
  await page.evaluate((pack) => {
    const p = window.__findPet()
    p.setOutfit(pack)
    // 起点放在右边界内侧 22px，待机结束后必然快速触边触发右→左转身
    const bounds = p.patrolBounds.value
    p.setPatrolAnchor(bounds.maxX - 22, 300)
  }, outfit)
  await page.waitForTimeout(120)
  const samples = await page.evaluate(async () => {
    const p = window.__findPet()
    const out = []
    const t0 = performance.now()
    let startedTurn = false
    let leftTurnAt = 0
    const startedWalkAt = performance.now()
    while (performance.now() - t0 < 16000) {
      await new Promise((r) => requestAnimationFrame(r))
      const t = Math.round((performance.now() - t0) * 10) / 10
      const state = p.autonomyState.value
      const frame = p.autonomyFrameKey.value
      const x = Math.round((p.canvasMotion?.patrolX ?? p.x.value ?? 0) * 100) / 100
      if (state === 'TURN') {
        startedTurn = true
        if (out.length === 0 || out[out.length - 1].state !== 'TURN') leftTurnAt = t
      }
      out.push({
        t,
        state,
        action: p.autonomyAction.value,
        frame,
        walkFrame: p.walkFrameKey.value,
        direction: p.direction.value,
        x,
        progress: Math.round(p.patrolTurnStageProgress.value * 1000) / 1000,
        remaining: Math.round(p.patrolTurnRemainingMs.value),
        mirror: p.autonomyMirror.value,
        facing: p.autonomyFrameFacing.value,
      })
      if (startedTurn && (state === 'WALK_LEFT' || state === 'WALK_RIGHT') && t - leftTurnAt > 140) break
    }
    return out
  })
  // 压缩成帧切换点
  const transitions = []
  for (const s of samples) {
    const last = transitions[transitions.length - 1]
    if (!last || last.frame !== s.frame || last.state !== s.state) {
      transitions.push({ ...s })
    }
  }
  // 统计每个 turn 帧连续出现时长
  const durations = []
  for (let i = 0; i < transitions.length; i++) {
    const a = transitions[i]
    const b = transitions[i + 1]
    if (a.frame.startsWith('turn_')) {
      durations.push({ frame: a.frame, ms: b ? Math.round((b.t - a.t) * 10) / 10 : null, action: a.action })
    }
  }
  const baseline = await page.evaluate(() => {
    const p = window.__findPet()
    const fab = document.querySelector('.xiaoxi-fab')
    return {
      x: p.x.value, y: p.y.value,
      visualX: fab?.getAttribute('data-pet-x'),
      visualY: fab?.getAttribute('data-pet-y'),
      bounds: p.patrolBounds.value,
      viewport: { w: innerWidth, h: innerHeight },
    }
  })
  await page.screenshot({ path: `${OUT}/shots/${outfit}-turn-live.png` })
  return { outfit, transitions, durations, baseline, sampleCount: samples.length, errors: [...errors] }
}

const results = []
results.push(await sampleTurn('sport'))
await page.reload({ waitUntil: 'domcontentloaded' })
await page.waitForTimeout(700)
await setupPet()
results.push(await sampleTurn('rest'))

const report = { generatedAt: new Date().toISOString(), results, errors }
writeFileSync(`${OUT}/turn-runtime.json`, JSON.stringify(report, null, 2))
console.log(JSON.stringify(report.results.map(r => ({ outfit: r.outfit, transitions: r.transitions, durations: r.durations, baseline: r.baseline })), null, 2))
console.log('errors', errors)
await browser.close()
