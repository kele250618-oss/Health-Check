// 小析「运动休闲(relax)」「休息/睡觉(sleep)」与「安静陪伴(calm)」实机像素大小 / 风格一致性验收：
// 在 Edge headless + Vite dev + mock API 下，使用休息装（rest，固定睡觉/休闲雪碧图为休息装专属素材），
// 分别抓取 calm(rest idle_1) / 运动休闲第 0 帧 / 休息模式第 0 帧的真实 Canvas 像素：
// 1. 校验绘制源：calm 走穿搭图集 200×200 格（dw=dh=128）；relax/sleep 走 1344×756 或 2688×1890 雪碧图的 336×378 首格；
// 2. 校验像素包围盒：relax0 / sleep0 站立高度与 calm 标称身高（176/200×128=112.64px，含 ±1.2% 呼吸起伏）一致，
//    顶/底边、绘制矩形中心与 calm 对齐；
// 3. 校验风格：归一化剪影 IoU 与调色板直方图交集（同一画风/配色/服装）；
// 4. 输出实机截图与 report.json。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-calm-sleep-relax-20270101/e2e')
mkdirSync(OUT, { recursive: true })
const BASE = process.env.XIAOXI_VERIFY_BASE_URL || 'http://127.0.0.1:5173'
const EDGE = process.env.XIAOXI_VERIFY_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const CALM_NOMINAL_HEIGHT = (176 / 200) * 128

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, locale: 'zh-CN' })
const page = await ctx.newPage()
const report = { base: BASE, scenes: {}, checks: {}, requests: [], badResponses: [], consoleErrors: [] }

await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
  if (route.request().resourceType() === 'eventsource') return route.fulfill({ status: 204 })
  const path = new URL(route.request().url()).pathname
  const json = path.endsWith('/me') ? { id: 777, role: 'STUDENT', login: 'pet_fixture', displayName: '虚构学生', mustChangePassword: false }
    : path.endsWith('/csrf') ? { token: 'fixture', headerName: 'X-XSRF-TOKEN' }
      : path.endsWith('/assistant/status') ? { enabled: true, aiEnabled: true, mode: 'GLOBAL', modelLabel: 'Fixture', reason: null }
        : path.endsWith('/pet/state') ? { persisted: false, intimacy: 0 }
          : path.endsWith('/daily-summary') ? { consents: {}, training3d: {}, diet3d: {}, todaySessions: [], notices: [], unreadNotifications: 0 }
            : path.endsWith('/weather') ? { degraded: true, source: 'DEMO', demo: true }
              : []
  return route.fulfill({ json })
})
page.on('response', (res) => {
  const path = new URL(res.url()).pathname
  if (path.includes('/assets/sleep/') || path.includes('/assets/relax/')) report.requests.push({ path, status: res.status() })
  if (res.status() >= 400) report.badResponses.push({ status: res.status(), path })
})
page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text().slice(0, 240)) })
page.on('pageerror', (e) => report.consoleErrors.push('pageerror:' + String(e).slice(0, 240)))

await page.addInitScript(() => {
  const now = new Date()
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'rest')
  localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
  localStorage.setItem('xiaoxi.pet.debug.v1', '1')
  localStorage.setItem('xiaoxi.pet.framePreset.v1', 'calm')
  localStorage.setItem('xiaoxi.greeting.dndDate.v1', day)
  window.__draws = []
  const orig = CanvasRenderingContext2D.prototype.drawImage
  CanvasRenderingContext2D.prototype.drawImage = function (...args) {
    if (this.canvas?.classList?.contains('xiaoxi-rig-canvas')) {
      const img = args[0]
      const label = img?.currentSrc || img?.src || (img?.width ? `Bitmap:${img.width}x${img.height}` : 'unknown')
      const entry = { t: Math.round(performance.now()), label, alpha: this.globalAlpha }
      const m = typeof this.getTransform === 'function' ? this.getTransform() : null
      if (m) { entry.a = m.a; entry.d = m.d; entry.e = m.e; entry.f = m.f }
      if (args.length >= 9) {
        const nine = args.length === 9
        entry.sx = nine ? args[1] : args[2]
        entry.sy = nine ? args[2] : args[3]
        entry.sw = nine ? args[3] : args[4]
        entry.sh = nine ? args[4] : args[5]
        entry.dx = args[5]; entry.dy = args[6]
        entry.dw = nine ? args[7] : args[8]
        entry.dh = nine ? args[8] : args[9]
      }
      window.__draws.push(entry)
      if (window.__draws.length > 3000) window.__draws.splice(0, 1500)
    }
    return orig.apply(this, args)
  }
})

async function rightClickMenu(action) {
  await page.keyboard.press('Escape').catch(() => {})
  await page.waitForTimeout(80)
  let opened = false
  for (let i = 0; i < 5 && !opened; i++) {
    const box = await page.locator('.xiaoxi-fab').boundingBox()
    if (!box) throw new Error('桌宠命中层不可见')
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })
    try {
      await page.locator('.xiaoxi-pet-menu').waitFor({ state: 'visible', timeout: 1200 })
      opened = true
    } catch {
      await page.waitForTimeout(120)
    }
  }
  if (!opened) throw new Error(`右键菜单未打开：${action}`)
  await page.locator(`.xiaoxi-pet-menu__item[data-action="${action}"]`).click()
}

/** 读取当前画布像素：alpha 阈值包围盒（32/128）、内容剪影（原生像素）、调色板直方图（4bit/通道），不清空绘制日志。 */
async function measure(name) {
  const snap = await page.evaluate(() => {
    const nowT = Math.round(performance.now())
    const canvas = document.querySelector('.xiaoxi-rig-canvas')
    const c = canvas.getContext('2d', { willReadFrequently: true })
    const { width, height } = canvas
    const data = c.getImageData(0, 0, width, height).data
    const bboxFor = (thr) => {
      let minX = width, minY = height, maxX = -1, maxY = -1, count = 0
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (data[(y * width + x) * 4 + 3] > thr) {
            count++
            if (x < minX) minX = x
            if (x > maxX) maxX = x
            if (y < minY) minY = y
            if (y > maxY) maxY = y
          }
        }
      }
      return count ? { minX, minY, maxX, maxY, width: maxX - minX + 1, height: maxY - minY + 1, count } : null
    }
    const b32 = bboxFor(32)
    const b128 = bboxFor(128)
    const rows = []
    const hist = new Array(16 * 16 * 16).fill(0)
    let total = 0
    if (b128) {
      for (let y = b128.minY; y <= b128.maxY; y++) {
        let row = ''
        for (let x = b128.minX; x <= b128.maxX; x++) {
          const a = data[(y * width + x) * 4 + 3]
          row += a > 128 ? '1' : '0'
          if (a >= 128) {
            const i = (y * width + x) * 4
            const q = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4)
            hist[q]++
            total++
          }
        }
        rows.push(row)
      }
    }
    const draws = window.__draws.slice(-300)
    return {
      nowT,
      canvasSize: { width, height },
      bboxA32: b32,
      bboxA128: b128,
      mask: b128 ? { width: b128.width, height: b128.height, rows } : null,
      hist: { bins: hist, total },
      draws,
    }
  })
  report.scenes[name] = snap
  return snap
}

/** 底边 + 水平中心对齐后的剪影 IoU。 */
function silhouetteIoU(a, b) {
  if (!a || !b) return 0
  const W = Math.max(a.width, b.width)
  const H = Math.max(a.height, b.height)
  const ax = Math.floor((W - a.width) / 2), bx = Math.floor((W - b.width) / 2)
  const ay = H - a.height, by = H - b.height
  let inter = 0, union = 0
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const inA = y >= ay && y < ay + a.height && x >= ax && x < ax + a.width && a.rows[y - ay][x - ax] === '1'
      const inB = y >= by && y < by + b.height && x >= bx && x < bx + b.width && b.rows[y - by][x - bx] === '1'
      if (inA && inB) inter++
      if (inA || inB) union++
    }
  }
  return union ? Math.round((inter / union) * 10000) / 10000 : 0
}

function paletteIntersection(a, b) {
  if (!a.total || !b.total) return 0
  let sum = 0
  for (let i = 0; i < a.bins.length; i++) {
    sum += Math.min(a.bins[i] / a.total, b.bins[i] / b.total)
  }
  return Math.round(sum * 10000) / 10000
}

const sleepResp = page.waitForResponse((r) => r.url().includes('/assets/sleep/rest/xiaoxi_sleep_sheet.png') && r.status() === 200, { timeout: 20000 }).catch(() => null)
const relaxResp = page.waitForResponse((r) => r.url().includes('/assets/relax/') && r.url().includes('xiaoxi_relax_') && r.status() === 200, { timeout: 20000 }).catch(() => null)
const outfitResp = page.waitForResponse((r) => r.url().includes('/assets/outfits/rest/spritesheet_all.png') && r.status() === 200, { timeout: 20000 }).catch(() => null)
await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
const closeBtn = page.locator('.xiaoxi-greeting__close').first()
if (await closeBtn.isVisible().catch(() => false)) await closeBtn.click().catch(() => {})
await Promise.all([outfitResp, sleepResp, relaxResp])
await page.waitForSelector('.xiaoxi-rig-canvas', { timeout: 20000 })
await page.waitForFunction(() => (window.__draws?.length ?? 0) > 3, null, { timeout: 15000 })
await page.waitForTimeout(900)
await page.mouse.move(5, 5)
await page.waitForTimeout(250)

const fabBox = await page.locator('.xiaoxi-fab').boundingBox()
const clip = {
  x: Math.max(0, Math.floor(fabBox.x - 60)), y: Math.max(0, Math.floor(fabBox.y - 80)),
  width: Math.min(1280, Math.ceil(fabBox.width + 120)), height: Math.min(720, Math.ceil(fabBox.height + 150)),
}

// ---------- 1. 安静陪伴（calm → rest idle_1，叠加 ±1.2% 静态呼吸） ----------
await page.waitForTimeout(150)
const calm = await measure('calm')
await page.screenshot({ path: resolve(OUT, '01-calm-rest-idle.png'), clip })
const calmDraws = calm.draws.filter((d) => d.label === 'Bitmap:1600x800' && d.sw === 200 && d.sh === 200 && d.t >= calm.nowT - 400 && d.t <= calm.nowT)
const calmDraw = calmDraws[calmDraws.length - 1]

// 待机呼吸会让像素高度在 ±1.2%（约 ±1.4px）内起伏：连续采样一个呼吸周期内的包围盒，取中位数作为实机参考。
const calmBreathSamples = []
for (let i = 0; i < 7; i++) {
  const box = await page.evaluate(() => {
    const canvas = document.querySelector('.xiaoxi-rig-canvas')
    const c = canvas.getContext('2d', { willReadFrequently: true })
    const { width, height } = canvas
    const data = c.getImageData(0, 0, width, height).data
    let minX = width, minY = height, maxX = -1, maxY = -1
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3] > 128) {
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }
    return maxX < 0 ? null : { minY, maxY, height: maxY - minY + 1 }
  })
  if (box) calmBreathSamples.push(box)
  await page.waitForTimeout(260)
}
const calmHeights = calmBreathSamples.map((s) => s.height).sort((a, b) => a - b)
report.calmBreath = {
  samples: calmBreathSamples,
  minHeight: calmHeights[0] ?? 0,
  medianHeight: calmHeights[Math.floor(calmHeights.length / 2)] ?? 0,
  maxHeight: calmHeights[calmHeights.length - 1] ?? 0,
}

// ---------- 2. 运动休闲（leisure 第 0 帧：站立准备，0–550ms） ----------
await rightClickMenu('leisure')
await page.waitForTimeout(140)
await page.screenshot({ path: resolve(OUT, '02-relax-frame0.png'), clip })
const relax0 = await measure('relaxFrame0')
const relaxWindow = relax0.draws.filter((d) => d.t >= relax0.nowT - 450 && d.t <= relax0.nowT)
const relax0Draws = relaxWindow.filter((d) => d.sw === 336 && d.sh === 378 && d.sx === 0 && d.sy === 0
  && (d.label === 'Bitmap:1344x756' || d.label === 'Bitmap:2688x1890' || /xiaoxi_relax_(anim_)?sheet\.(png|webp)/.test(d.label)))
const relax0Draw = relax0Draws[relax0Draws.length - 1]
// 播到中段再截一张（举臂拉伸段），随后等一轮 5.6s 播完自动退出
await page.waitForTimeout(2600)
await page.screenshot({ path: resolve(OUT, '02b-relax-mid.png'), clip })
await page.waitForTimeout(3600)
const modeAfterRelax = await page.locator('.xiaoxi-pet-overlay').getAttribute('data-activity-mode')

// ---------- 3. 休息模式（sleep 第 0 帧：抱被站立，0–520ms） ----------
await page.keyboard.press('Escape').catch(() => {})
await page.waitForTimeout(200)
await rightClickMenu('rest')
await page.waitForTimeout(140)
await page.screenshot({ path: resolve(OUT, '03-sleep-frame0.png'), clip })
const sleep0 = await measure('sleepFrame0')
const sleepWindow = sleep0.draws.filter((d) => d.t >= sleep0.nowT - 450 && d.t <= sleep0.nowT)
const sleep0Draws = sleepWindow.filter((d) => d.label === 'Bitmap:1344x756' && d.sw === 336 && d.sh === 378 && d.sx === 0 && d.sy === 0)
const sleep0Draw = sleep0Draws[sleep0Draws.length - 1]
// 入睡 2.6s 后进入熟睡循环 5/6/7（躺姿），截图记录
await page.waitForTimeout(3400)
await page.screenshot({ path: resolve(OUT, '04-sleep-loop.png'), clip })
const modeDuringSleep = await page.locator('.xiaoxi-pet-overlay').getAttribute('data-activity-mode')
// 退出休息模式
await rightClickMenu('rest')
await page.waitForTimeout(500)

// ---------- 汇总 ----------
const rectInteger = (d) => !!d && [d.dx, d.dy, d.dw, d.dh].every((v) => Number.isInteger(v))
const rectAspectOk = (d) => !!d && Math.abs(d.dw / d.dh - 336 / 378) < 0.01
// 画布坐标下的水平中心：drawImage 的 dx 是当前变换矩阵下的局部坐标（calm 在 translate(x,y) 内绘制，
// relax/sleep 直接用画布坐标），因此统一换算为 e + (dx + dw/2) × a。
const rectCenter = (d) => (d ? (d.e || 0) + (d.dx + d.dw / 2) * (d.a ?? 1) : NaN)
const calmCenter = rectCenter(calmDraw)
const b128 = (s) => s?.bboxA128 || null
const edgeDiff = (a, b) => {
  const x = b128(a), y = b128(b)
  if (!x || !y) return { top: 999, bottom: 999, height: 999, width: 999 }
  return {
    top: Math.abs(x.minY - y.minY),
    bottom: Math.abs(x.maxY - y.maxY),
    height: Math.abs(x.height - y.height),
    width: Math.abs(x.width - y.width),
  }
}
const relaxEdge = edgeDiff(calm, relax0)
const sleepEdge = edgeDiff(calm, sleep0)

report.summary = {
  calm: { bboxA128: b128(calm), bboxA32: calm?.bboxA32, draw: calmDraw },
  relaxFrame0: { bboxA128: b128(relax0), bboxA32: relax0?.bboxA32, draw: relax0Draw },
  sleepFrame0: { bboxA128: b128(sleep0), bboxA32: sleep0?.bboxA32, draw: sleep0Draw },
  calmBreath: report.calmBreath,
  calmNominalHeightPx: CALM_NOMINAL_HEIGHT,
  drawCenterX: { calm: calmCenter, relax: rectCenter(relax0Draw), sleep: rectCenter(sleep0Draw) },
  edgeDiff: { relax: relaxEdge, sleep: sleepEdge },
  style: {
    silhouetteIoU: {
      calmVsRelax0: silhouetteIoU(calm?.mask, relax0?.mask),
      calmVsSleep0: silhouetteIoU(calm?.mask, sleep0?.mask),
    },
    paletteIntersection: {
      calmVsRelax0: paletteIntersection(calm?.hist, relax0?.hist),
      calmVsSleep0: paletteIntersection(calm?.hist, sleep0?.hist),
    },
  },
  modeAfterRelax,
  modeDuringSleep,
}

const uniqRequests = [...new Map(report.requests.map((r) => [r.path, r])).values()]
report.requests = uniqRequests
const relaxHeight = b128(relax0)?.height ?? 0
const sleepHeight = b128(sleep0)?.height ?? 0
report.checks = {
  // 安静陪伴 = rest 穿搭的待机循环帧：idle_1(0,200) 或眨眼帧 idle_3(200,200)，同为 200×200 格、128×128 绘制。
  calmUsesRestIdleAtlas: !!calmDraw && (calmDraw.sx === 0 || calmDraw.sx === 200) && calmDraw.sy === 200
    && calmDraw.sw === 200 && calmDraw.sh === 200 && calmDraw.dw === 128 && calmDraw.dh === 128,
  relax0Uses336Cell: !!relax0Draw && relax0Draw.sw === 336 && relax0Draw.sh === 378 && relax0Draw.sx === 0 && relax0Draw.sy === 0
    && relax0Draw.dw === 111 && relax0Draw.dh === 125,
  sleep0Uses336Cell: !!sleep0Draw && sleep0Draw.label === 'Bitmap:1344x756' && sleep0Draw.sw === 336 && sleep0Draw.sh === 378
    && sleep0Draw.sx === 0 && sleep0Draw.sy === 0 && sleep0Draw.dw === 103 && sleep0Draw.dh === 116,
  relaxRectInteger: rectInteger(relax0Draw),
  sleepRectInteger: rectInteger(sleep0Draw),
  relaxRectAspect: rectAspectOk(relax0Draw),
  sleepRectAspect: rectAspectOk(sleep0Draw),
  relaxCenterAligned: Number.isFinite(calmCenter) && Math.abs(rectCenter(relax0Draw) - calmCenter) <= 2,
  sleepCenterAligned: Number.isFinite(calmCenter) && Math.abs(rectCenter(sleep0Draw) - calmCenter) <= 2,
  // 安静陪伴标称身高 = rest idle_1 内容高 176 / 格 200 × visualSize 128 = 112.64px；
  // 待机帧叠加 ±1.2% 呼吸，所以同时要求落在实测呼吸范围 [min-1, max+1] 内、且与单次采样差 ≤2px。
  relaxStandingHeightMatchesCalm: Math.abs(relaxHeight - CALM_NOMINAL_HEIGHT) <= 1
    && relaxEdge.height <= 2 && relaxHeight >= report.calmBreath.minHeight - 1 && relaxHeight <= report.calmBreath.maxHeight + 1,
  sleepStandingHeightMatchesCalm: Math.abs(sleepHeight - CALM_NOMINAL_HEIGHT) <= 1
    && sleepEdge.height <= 2 && sleepHeight >= report.calmBreath.minHeight - 1 && sleepHeight <= report.calmBreath.maxHeight + 1,
  relaxTopBottomMatchCalm: relaxEdge.top <= 2 && relaxEdge.bottom <= 1,
  sleepTopBottomMatchCalm: sleepEdge.top <= 2 && sleepEdge.bottom <= 1,
  relaxAutoExited: modeAfterRelax === 'none',
  restModeActive: modeDuringSleep === 'rest',
  silhouetteStyleOk: report.summary.style.silhouetteIoU.calmVsRelax0 >= 0.7 && report.summary.style.silhouetteIoU.calmVsSleep0 >= 0.7,
  paletteStyleOk: report.summary.style.paletteIntersection.calmVsRelax0 >= 0.65 && report.summary.style.paletteIntersection.calmVsSleep0 >= 0.65,
  sleepSheetRequested: uniqRequests.some((r) => r.path === '/assets/sleep/rest/xiaoxi_sleep_sheet.png' && r.status === 200),
  relaxSheetRequested: uniqRequests.some((r) => /\/assets\/relax\/xiaoxi_relax_(anim_)?sheet\.(png|webp)$/.test(r.path) && r.status === 200),
  noBadResponses: report.badResponses.length === 0,
  noConsoleErrors: report.consoleErrors.length === 0,
}
const failed = Object.entries(report.checks).filter(([, v]) => !v).map(([k]) => k)
report.allOk = failed.length === 0
await browser.close()
// 不把整幅像素剪影/直方图写进 report（体积过大），并移除调试用场景
for (const key of Object.keys(report.scenes)) {
  if (key.startsWith('_')) { delete report.scenes[key]; continue }
  if (report.scenes[key]?.mask) report.scenes[key] = { ...report.scenes[key], mask: '[omitted]', hist: '[omitted]' }
}
writeFileSync(resolve(OUT, 'report.json'), JSON.stringify({ ...report, failed }, null, 2))
console.log(JSON.stringify({ allOk: report.allOk, failed, summary: report.summary, checks: report.checks, badResponses: report.badResponses, consoleErrors: report.consoleErrors, requests: uniqRequests }, null, 2))
if (!report.allOk) process.exitCode = 1
