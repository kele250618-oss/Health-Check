// 只读实机审计：采样 XiaoXiRigCanvas 的真实 drawImage 变换与画布像素包围盒，
// 核对待机呼吸、睡眠 16 帧、行动流、运动休闲在播放中是否存在整体缩放/与基准模型不一致。
import { chromium } from 'file:///C:/Users/ASUS/Desktop/Health Check/tests/e2e/node_modules/playwright-core/index.mjs'
import { mkdirSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'

const DIST = 'C:/Users/ASUS/Desktop/Health Check/frontend/dist'
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }
const staticServer = createServer((req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://local').pathname)
    let file = normalize(join(DIST, pathname))
    if (!file.startsWith(normalize(DIST))) { res.writeHead(403); res.end(); return }
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html')
    const body = readFileSync(file)
    res.writeHead(200, { 'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream' })
    res.end(body)
  } catch (e) {
    res.writeHead(500); res.end(String(e))
  }
})
await new Promise((resolve) => staticServer.listen(4199, '127.0.0.1', resolve))
const BASE = 'http://127.0.0.1:5175'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const OUT = 'C:/Users/ASUS/AppData/Local/Doubao/User Data/Default/.doubao/agent_mode/workspace/.sessions/38463113670275074/agents/m_0cwT0sDMq2a/audit_live_out'
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, locale: 'zh-CN' })
const page = await ctx.newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
page.on('pageerror', (e) => errors.push('pageerror:' + String(e).slice(0, 200)))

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
  if (!localStorage.getItem('xiaoxi.pet.wardrobeOutfit.v1')) localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'sport')
  localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
  localStorage.setItem('xiaoxi.pet.debug.v1', '1')
  localStorage.setItem('xiaoxi.pet.framePreset.v1', 'calm')
  localStorage.setItem('xiaoxi.greeting.dndDate.v1', day)

  window.__audit = { draws: [], samples: [], running: false, timer: null, crop: null }
  const origDraw = CanvasRenderingContext2D.prototype.drawImage
  CanvasRenderingContext2D.prototype.drawImage = function (...args) {
    const isRig = this.canvas?.classList?.contains('xiaoxi-rig-canvas')
    let entry = null
    if (isRig && window.__audit.running) {
      const img = args[0]
      const src = String(img?.src || (img?.width ? `bitmap:${img.width}x${img.height}` : ''))
      let m = null
      try { m = this.getTransform() } catch { m = null }
      entry = {
        t: Math.round(performance.now()),
        src: src.replace(location.origin, ''),
        bitmap: !(img && img.src),
        bw: img?.width ?? 0,
        bh: img?.height ?? 0,
        sx: args.length >= 9 ? args[1] : 0,
        sy: args.length >= 9 ? args[2] : 0,
        sw: args.length >= 9 ? args[3] : (img?.naturalWidth || img?.width || 0),
        sh: args.length >= 9 ? args[4] : (img?.naturalHeight || img?.height || 0),
        a: m ? Math.round(m.a * 1e6) / 1e6 : null,
        d: m ? Math.round(m.d * 1e6) / 1e6 : null,
        alpha: this.globalAlpha,
        comp: this.globalCompositeOperation,
      }
    }
    const ret = origDraw.apply(this, args)
    if (entry) {
      window.__audit.draws.push(entry)
      if (window.__audit.draws.length > 12000) window.__audit.draws.splice(0, 4000)
      window.__audit.last = entry
    }
    return ret
  }
  window.__startAudit = () => {
    const fab = document.querySelector('.xiaoxi-fab')
    const fr = fab ? fab.getBoundingClientRect() : { x: 1000, y: 560, width: 56, height: 56 }
    const w = window.innerWidth, h = window.innerHeight
    const crop = {
      x: Math.max(0, Math.floor(Math.min(fr.x, w - 180) - 170)),
      y: Math.max(0, Math.floor(Math.min(fr.y, h - 60) - 260)),
    }
    crop.w = Math.min(w - crop.x, 420)
    crop.h = Math.min(h - crop.y, 380)
    window.__audit.crop = crop
    window.__audit.draws = []
    window.__audit.samples = []
    window.__audit.last = null
    window.__audit.running = true
    if (window.__audit.timer) clearInterval(window.__audit.timer)
    window.__audit.timer = setInterval(() => {
      const c = document.querySelector('.xiaoxi-rig-canvas')
      if (!c) return
      const g = c.getContext('2d')
      let x0 = crop.x, y0 = crop.y, cw = crop.w, ch = crop.h
      if (c.width !== w || c.height !== h) {
        x0 = Math.max(0, Math.floor(crop.x * c.width / w)); y0 = Math.max(0, Math.floor(crop.y * c.height / h))
        cw = Math.floor(crop.w * c.width / w); ch = Math.floor(crop.h * c.height / h)
      }
      const data = g.getImageData(x0, y0, cw, ch).data
      let minX = cw, minY = ch, maxX = -1, maxY = -1
      for (let y = 0; y < ch; y++) {
        const row = y * cw
        for (let x = 0; x < cw; x++) {
          if (data[(row + x) * 4 + 3] > 128) {
            if (x < minX) minX = x
            if (x > maxX) maxX = x
            if (y < minY) minY = y
            if (y > maxY) maxY = y
          }
        }
      }
      const last = window.__audit.last
      window.__audit.samples.push({
        t: Math.round(performance.now()),
        boxW: maxX >= 0 ? maxX - minX + 1 : 0,
        boxH: maxY >= 0 ? maxY - minY + 1 : 0,
        boxX: maxX >= 0 ? x0 + minX : -1,
        boxY: maxY >= 0 ? y0 + minY : -1,
        src: last?.src ?? null,
        bitmap: last?.bitmap ?? false,
        imgW: last?.bw ?? 0,
        imgH: last?.bh ?? 0,
        sx: last?.sx ?? null,
        sy: last?.sy ?? null,
        sw: last?.sw ?? null,
        sh: last?.sh ?? null,
        a: last?.a ?? null,
        d: last?.d ?? null,
      })
    }, 35)
  }
  window.__stopAudit = () => {
    window.__audit.running = false
    if (window.__audit.timer) clearInterval(window.__audit.timer)
    window.__audit.timer = null
    return { draws: window.__audit.draws.slice(), samples: window.__audit.samples.slice(), crop: window.__audit.crop }
  }
})

async function boot() {
  await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
  const close = page.locator('.xiaoxi-greeting__close').first()
  if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
  await page.waitForSelector('.xiaoxi-rig-canvas', { timeout: 20000 })
  await page.waitForFunction(() => typeof window.__XIAOXI_ACTION_FLOW__?.play === 'function', null, { timeout: 15000 })
  await page.waitForTimeout(1200)
  await page.mouse.move(5, 5)
  await page.waitForTimeout(200)
}
await boot()

async function setOutfitAndReload(outfit) {
  await page.evaluate((o) => {
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', o)
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
  }, outfit)
  await page.reload({ waitUntil: 'domcontentloaded' })
  const close = page.locator('.xiaoxi-greeting__close').first()
  if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
  await page.waitForSelector('.xiaoxi-rig-canvas', { timeout: 20000 })
  await page.waitForFunction(() => typeof window.__XIAOXI_ACTION_FLOW__?.play === 'function', null, { timeout: 15000 })
  await page.waitForTimeout(1600)
  await page.mouse.move(5, 5)
  await page.waitForTimeout(200)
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
  if (!opened) throw new Error('menu not opened: ' + action)
  await page.locator(`.xiaoxi-pet-menu__item[data-action="${action}"]`).click()
  await page.waitForTimeout(80)
}

const report = { idle: {}, sleep: {}, wake: {}, actions: {}, relax: {}, errors }
const clipForShot = async () => {
  const b = await page.locator('.xiaoxi-fab').boundingBox()
  return {
    x: Math.max(0, Math.min(1280 - 240, b.x - 75)),
    y: Math.max(0, Math.min(720 - 260, b.y - 165)),
    width: 240,
    height: 260,
  }
}

// ---------- A. 四套待机（idle）呼吸缩放与像素包围盒 ----------
for (const outfit of ['sport', 'training', 'review', 'rest']) {
  await setOutfitAndReload(outfit)
  await page.evaluate(() => window.__startAudit())
  await page.waitForTimeout(3800)
  if (outfit === 'sport') await page.screenshot({ path: `${OUT}/live-sport-idle.png`, clip: await clipForShot() })
  const rec = await page.evaluate(() => window.__stopAudit())
  const draws = rec.draws.filter((d) => d.bitmap && d.bw === 1600 && d.bh === 800 && d.sw === 200 && d.sh === 200)
  const aVals = draws.map((d) => d.a).filter((v) => v !== null)
  const dVals = draws.map((d) => d.d).filter((v) => v !== null)
  const byPos = {}
  for (const d of draws) {
    const k = `${d.sx},${d.sy}`
    byPos[k] = (byPos[k] || 0) + 1
  }
  const heights = rec.samples.map((s) => s.boxH).filter((h) => h > 0)
  const widths = rec.samples.map((s) => s.boxW).filter((w) => w > 0)
  report.idle[outfit] = {
    draws: draws.length,
    frames: byPos,
    scaleX: { min: aVals.length ? Math.min(...aVals) : null, max: aVals.length ? Math.max(...aVals) : null },
    scaleY: { min: dVals.length ? Math.min(...dVals) : null, max: dVals.length ? Math.max(...dVals) : null },
    bboxW: widths.length ? { min: Math.min(...widths), max: Math.max(...widths) } : null,
    bboxH: heights.length ? { min: Math.min(...heights), max: Math.max(...heights) } : null,
    samples: rec.samples.length,
  }
}

// ---------- B. sport 睡眠 16 帧：enter → loop → wake ----------
await setOutfitAndReload('sport')
await page.evaluate(() => window.__startAudit())
await rightClickMenu('rest')
await page.waitForTimeout(7800)
await page.screenshot({ path: `${OUT}/live-sport-sleep-loop.png`, clip: await clipForShot() })
await page.waitForTimeout(900)
const sleepRec = await page.evaluate(() => window.__stopAudit())
const isSportSleepDraw = (d) => (d.src || '').includes('/assets/sleep/xiaoxi_sleep_sheet.png') || (d.bitmap && d.bw === 1344 && d.bh === 1512 && d.sw === 336 && d.sh === 378)
const sleepDraws = sleepRec.draws.filter((d) => isSportSleepDraw(d) && d.sw === 336 && d.sh === 378)
const frameOf = (d) => (Math.round(d.sy / 378) * 4 + Math.round(d.sx / 336))
const sleepFrames = {}
for (const d of sleepDraws) {
  const f = frameOf(d)
  if (!sleepFrames[f]) sleepFrames[f] = { count: 0, a: [], d: [], firstT: d.t, lastT: d.t }
  const e = sleepFrames[f]
  e.count++
  if (d.a !== null) e.a.push(d.a)
  if (d.d !== null) e.d.push(d.d)
  e.firstT = Math.min(e.firstT, d.t); e.lastT = Math.max(e.lastT, d.t)
}
const sleepSamplesByFrame = {}
for (const s of sleepRec.samples) {
  if (!(s.src || '').includes('/assets/sleep/xiaoxi_sleep_sheet.png') && !(s.bitmap && s.imgW === 1344 && s.imgH === 1512)) continue
  if (s.sw !== 336 || s.sh !== 378) continue
  const f = Math.round(s.sy / 378) * 4 + Math.round(s.sx / 336)
  if (!sleepSamplesByFrame[f]) sleepSamplesByFrame[f] = { w: [], h: [] }
  if (s.boxW > 0) sleepSamplesByFrame[f].w.push(s.boxW)
  if (s.boxH > 0) sleepSamplesByFrame[f].h.push(s.boxH)
}
const median = (arr) => { if (!arr.length) return null; const s = [...arr].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] }
report.sleep.sport = {
  totalDraws: sleepDraws.length,
  alphaAllOne: sleepDraws.every((d) => d.alpha === 1),
  compAllSourceOver: sleepDraws.every((d) => d.comp === 'source-over'),
  frames: Object.fromEntries(Object.entries(sleepFrames).map(([f, e]) => [f, {
    draws: e.count,
    scaleA: { min: Math.min(...e.a), max: Math.max(...e.a) },
    scaleD: { min: Math.min(...e.d), max: Math.max(...e.d) },
    bboxW: { median: median(sleepSamplesByFrame[f]?.w ?? []), min: Math.min(...(sleepSamplesByFrame[f]?.w?.length ? sleepSamplesByFrame[f].w : [0])), max: Math.max(...(sleepSamplesByFrame[f]?.w?.length ? sleepSamplesByFrame[f].w : [0])) },
    bboxH: { median: median(sleepSamplesByFrame[f]?.h ?? []), min: Math.min(...(sleepSamplesByFrame[f]?.h?.length ? sleepSamplesByFrame[f].h : [0])), max: Math.max(...(sleepSamplesByFrame[f]?.h?.length ? sleepSamplesByFrame[f].h : [0])) },
  }])),
}

// wake 回退
await page.evaluate(() => window.__startAudit())
await rightClickMenu('rest')
await page.waitForTimeout(1900)
await page.screenshot({ path: `${OUT}/live-sport-after-wake.png`, clip: await clipForShot() })
const wakeRec = await page.evaluate(() => window.__stopAudit())
const wakeDraws = wakeRec.draws.filter((d) => isSportSleepDraw(d) && d.sw === 336)
const wakeSeq = []
let lastF = null
for (const d of wakeDraws) {
  const f = frameOf(d)
  if (f !== lastF) { wakeSeq.push({ frame: f, a: d.a, d: d.d }); lastF = f }
}
report.wake.sport = {
  sequence: wakeSeq.map((x) => x.frame),
  scales: wakeSeq.map((x) => ({ frame: x.frame, a: x.a, d: x.d })),
  returnedToOutfit: wakeRec.draws.some((d) => d.bitmap && d.bw === 1600 && d.bh === 800),
}

// ---------- C. 行动流（wave / happy / cheer / sad） ----------
const ACTION_NOMINAL = {
  wave: (128 * 1.2437) / 448,
  happy: (128 * 1.165) / 756,
  cheer: (128 * 1.146) / 448,
  sad: (128 * 1.016) / 756,
  neutral_wave: (128 * 1.096) / 756,
}
async function playFlow(id, waitAfter = 1500) {
  await page.evaluate(() => window.__startAudit())
  const ok = await page.evaluate((flowId) => window.__XIAOXI_ACTION_FLOW__.play(flowId), id)
  await page.waitForFunction(() => window.__XIAOXI_ACTION_FLOW__.snapshot().state === 'idle', null, { timeout: 5000, polling: 30 }).catch(() => {})
  await page.waitForTimeout(waitAfter)
  const rec = await page.evaluate(() => window.__stopAudit())
  const actionDraws = rec.draws.filter((d) => d.src.includes('/characters/xiaoxi/actions/') && (d.sw === 192 || d.sw === 336))
  const entryDraws = rec.draws.filter((d) => d.bitmap && d.bw === 1600 && d.bh === 800 && d.sw === 200)
  const byFrame = {}
  for (const d of actionDraws) {
    const f = `${d.src.split('/').pop()}@${d.sx},${d.sy}`
    if (!byFrame[f]) byFrame[f] = { a: [], d: [], count: 0 }
    byFrame[f].count++
    if (d.a !== null) byFrame[f].a.push(d.a)
    if (d.d !== null) byFrame[f].d.push(d.d)
  }
  const nominal = ACTION_NOMINAL[id]
  const entry = entryDraws.slice(0, 120).map((d) => ({ a: d.a, d: d.d }))
  const entryA = entry.map((e) => e.a).filter((v) => v !== null)
  return {
    accepted: ok,
    actionDrawCount: actionDraws.length,
    nominalScale: nominal,
    frames: Object.fromEntries(Object.entries(byFrame).map(([k, v]) => [k, {
      count: v.count,
      aMin: Math.min(...v.a) / nominal, aMax: Math.max(...v.a) / nominal,
      breathPctMin: (Math.min(...v.a) / nominal - 1) * 100,
      breathPctMax: (Math.max(...v.a) / nominal - 1) * 100,
    }])),
    entryUniformScale: entryA.length ? { min: Math.min(...entryA), max: Math.max(...entryA) } : null,
    entryUniformPctMax: entryA.length ? (Math.max(...entryA) - 1) * 100 : null,
  }
}
report.actions.wave = await playFlow('wave', 1700)
report.actions.happy = await playFlow('happy', 1300)
report.actions.cheer = await playFlow('cheer', 1700)
report.actions.sad = await playFlow('sad', 1300)
report.actions.neutral_wave = await playFlow('neutral_wave', 1300)

// ---------- D. 运动休闲 relax 8 帧 ----------
await page.evaluate(() => window.__startAudit())
await rightClickMenu('leisure')
await page.waitForTimeout(2200)
await page.screenshot({ path: `${OUT}/live-sport-relax-mid.png`, clip: await clipForShot() })
await page.waitForTimeout(4700)
const relaxRec = await page.evaluate(() => window.__stopAudit())
const relaxDraws = relaxRec.draws.filter((d) => d.src.includes('/assets/relax/') || (d.bitmap && d.bw >= 1344 && d.bh >= 756 && (d.sw === 336 || d.sw === 672)))
const byRelax = {}
for (const d of relaxDraws) {
  let label = d.src.split('/').pop()
  if (d.bitmap) {
    const ratio = d.bw / 1344
    const localSx = d.sx / ratio
    const localSy = d.sy / ratio
    const frame = Math.floor(localSy / 378) * 4 + Math.floor(localSx / 336)
    label = `main:${d.bw}x${d.bh}@f${frame}`
  } else if (label === 'place.png') {
    const centers = [164, 486, 795, 1101]
    const cx = d.sx + 125
    const step = centers.reduce((best, c, i) => Math.abs(c - cx) < Math.abs(centers[best] - cx) ? i : best, 0)
    label = `place:step${step}`
  }
  if (!byRelax[label]) byRelax[label] = { a: [], d: [], count: 0 }
  byRelax[label].count++
  if (d.a !== null) byRelax[label].a.push(d.a)
  if (d.d !== null) byRelax[label].d.push(d.d)
}
report.relax.sport = {
  draws: relaxDraws.length,
  sources: [...new Set(relaxDraws.map((d) => d.src))],
  frames: Object.fromEntries(Object.entries(byRelax).map(([k, v]) => [k, {
    count: v.count,
    scaleX: { min: Math.min(...v.a), max: Math.max(...v.a) },
    scaleY: { min: Math.min(...v.d), max: Math.max(...v.d) },
    pctX: [(Math.min(...v.a) - 1) * 100, (Math.max(...v.a) - 1) * 100].map((x) => Math.round(x * 100) / 100),
    pctY: [(Math.min(...v.d) - 1) * 100, (Math.max(...v.d) - 1) * 100].map((x) => Math.round(x * 100) / 100),
  }])),
}

writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2))
console.log(JSON.stringify({
  idle: report.idle,
  sleepFrames: Object.keys(report.sleep.sport.frames).map((k) => [Number(k), report.sleep.sport.frames[k].scaleA, report.sleep.sport.frames[k].bboxW.median, report.sleep.sport.frames[k].bboxH.median]),
  sleepFlags: { alphaAllOne: report.sleep.sport.alphaAllOne, compAllSourceOver: report.sleep.sport.compAllSourceOver },
  wake: report.wake.sport.sequence,
  actions: Object.fromEntries(Object.entries(report.actions).map(([k, v]) => [k, { accepted: v.accepted, draws: v.actionDrawCount, entryMaxPct: v.entryUniformPctMax, frameRangesPct: Object.entries(v.frames).map(([f, x]) => [f, [Math.round(x.breathPctMin * 100) / 100, Math.round(x.breathPctMax * 100) / 100]]) }])),
  relax: Object.entries(report.relax.sport.frames).map(([k, v]) => [k, v.pctX, v.pctY]),
  errors,
}, null, 1))
await browser.close()
staticServer.close()
