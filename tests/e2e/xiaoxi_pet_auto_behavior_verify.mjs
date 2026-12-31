import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.XIAOXI_E2E_BASE || 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const HERE = dirname(fileURLToPath(import.meta.url))
const EVIDENCE_DIR = resolve(HERE, '../../docs/evidence/xiaoxi-auto-behavior-20270101')
mkdirSync(EVIDENCE_DIR, { recursive: true })

const AUTO_ACTIONS = ['neutral_wave', 'happy', 'angry_pout', 'sad', 'wave']

function fnv(str) {
  let hash = 0x811c9dc5
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
const page = await ctx.newPage()
const pageErrors = []
page.on('pageerror', (e) => pageErrors.push(String(e)))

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

await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1200)

const startedAt = Date.now()
const timeline = []
let actionStatesSeen = []
let actionSamples = []
let walkedBeforeAction = false
let minWalkX = Infinity
let maxWalkX = -Infinity
let actionStartedAt = 0
let actionEndedAt = 0
let actionStateIdleAfterAction = false
let resumedWalkX = null
let screenshotSaved = false
let activeAction = null

const read = () => page.evaluate(() => {
  const root = document.querySelector('.xiaoxi-root')
  const fab = document.querySelector('.xiaoxi-fab')
  const canvas = document.querySelector('canvas.xiaoxi-rig-canvas')
  let canvasHash = null
  try {
    if (canvas) canvasHash = canvas.toDataURL('image/png')
  } catch { /* ignore */ }
  const rect = fab?.getBoundingClientRect()
  return {
    action: root?.getAttribute('data-pet-action') || null,
    state: fab?.getAttribute('data-pet-state') || null,
    patrolState: fab?.getAttribute('data-patrol-state') || null,
    x: rect ? Math.round(rect.x) : null,
    canvasHash,
  }
})

const deadline = startedAt + 33_000
while (Date.now() < deadline) {
  const now = Date.now() - startedAt
  const snap = await read()
  const hash = snap.canvasHash ? fnv(snap.canvasHash) : null
  const action = snap.action || 'idle'
  const row = {
    t: now,
    action,
    state: snap.state,
    patrolState: snap.patrolState,
    x: snap.x,
    canvasHash: hash,
  }
  if (timeline.length === 0 || now - timeline[timeline.length - 1].t >= 250) timeline.push(row)

  if (action === 'idle') {
    if (snap.patrolState === 'walk' && snap.x !== null) {
      minWalkX = Math.min(minWalkX, snap.x)
      maxWalkX = Math.max(maxWalkX, snap.x)
      if (maxWalkX - minWalkX > 100) walkedBeforeAction = true
      if (actionEndedAt > 0 && resumedWalkX === null) resumedWalkX = snap.x
      if (actionEndedAt > 0 && resumedWalkX !== null && Math.abs(snap.x - resumedWalkX) > 24) {
        actionStateIdleAfterAction = true
      }
    }
  } else if (AUTO_ACTIONS.includes(action)) {
    if (!actionStatesSeen.includes(action)) actionStatesSeen.push(action)
    if (!activeAction) {
      activeAction = action
      actionStartedAt = now
      actionSamples = []
    }
    if (activeAction === action) {
      actionSamples.push({ t: now, x: snap.x, patrolState: snap.patrolState, state: snap.state, canvasHash: hash })
      if (!screenshotSaved && actionSamples.length >= 3) {
        await page.screenshot({ path: resolve(EVIDENCE_DIR, 'auto-action-playing.png') })
        screenshotSaved = true
      }
    }
  } else if (activeAction && action === 'idle' && actionStartedAt > 0) {
    actionEndedAt = now
    activeAction = null
  }

  if (activeAction && action === 'idle' && actionStartedAt > 0) {
    actionEndedAt = now
    activeAction = null
  }
  if (actionStateIdleAfterAction && actionEndedAt > 0 && now - actionEndedAt > 600) break
  await page.waitForTimeout(100)
}

const stableSamples = actionSamples.filter((s, i) => i >= 2 && actionSamples.length - i >= 1)
const actionPauseStable = stableSamples.length >= 2
  ? Math.max(...stableSamples.map((s) => s.x)) - Math.min(...stableSamples.map((s) => s.x)) <= 2
  : false
const actionCanvasFrames = new Set(actionSamples.map((s) => s.canvasHash).filter(Boolean)).size
const duringActionPatrolIdle = stableSamples.length > 0 && stableSamples.every((s) => s.patrolState === 'idle')
const resumedWalk = actionStateIdleAfterAction
const allOk = walkedBeforeAction && actionStatesSeen.length >= 1 && duringActionPatrolIdle && actionPauseStable && actionCanvasFrames >= 2 && resumedWalk && pageErrors.length === 0

const report = {
  generatedAt: new Date().toISOString(),
  base: BASE,
  allOk,
  observed: {
    walkedBeforeAction,
    walkRange: [Number.isFinite(minWalkX) ? minWalkX : null, Number.isFinite(maxWalkX) ? maxWalkX : null],
    actionStatesSeen,
    actionDurationMs: actionEndedAt > 0 ? actionEndedAt - actionStartedAt : null,
    duringActionPatrolIdle,
    actionPauseStable,
    actionCanvasFrames,
    restoredWalkAndResumed: resumedWalk,
    resumedWalkX,
    pageErrors,
  },
  actionSamples: actionSamples.map((s) => ({ ...s })),
  timeline,
}
writeFileSync(resolve(EVIDENCE_DIR, 'report.json'), JSON.stringify(report, null, 2))

console.log(JSON.stringify({ allOk, observed: report.observed, actionStatesSeen, actionDurationMs: report.observed.actionDurationMs, actionCanvasFrames, duringActionPatrolIdle, actionPauseStable }, null, 2))
await browser.close()
process.exit(allOk ? 0 : 1)
