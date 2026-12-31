// 4 套穿搭 × 全功能状态精确防串装回归：
// hook createImageBitmap 将精灵图 blob.size 绑定到 ImageBitmap，再 hook drawImage 记录
// xiaoxi-rig-canvas 每一次真实绘制的贴图来源，断言只出现当前穿搭对应的精灵图。
// 同时巡检助手面板 <img> 在换装后的来源一致性。
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'

const ROOT = 'C:/Users/ASUS/Desktop/Health Check'
const OUT = `${ROOT}/docs/evidence/xiaoxi-outfits-20261231/all-outfits`
mkdirSync(OUT, { recursive: true })
const BASE = 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

// 4 张精灵图文件大小互不相同，可精确识别当前 ImageBitmap 属于哪一套
const SIZE_TO_PACK = {}
for (const id of ['sport', 'training', 'review', 'rest']) {
  const size = statSync(`${ROOT}/frontend/public/assets/outfits/${id}/spritesheet_all.png`).size
  SIZE_TO_PACK[size] = id
}

// 睡觉/运动休闲专用雪碧图同样经 createImageBitmap 解码：按文件大小标记，不计入 4 套穿搭
// 睡觉雪碧图按当前穿搭绑定：sport（16 帧 4×4，assets/sleep/xiaoxi_sleep_sheet.png）、
// rest（旧 8 帧 4×2，assets/sleep/rest/）、review（20 帧 5×4，assets/sleep/review/，若存在）。
const SLEEP_SHEET_OUTFITS = new Map()
for (const [outfit, rel] of [
  ['sport', 'sleep/xiaoxi_sleep_sheet.png'],
  ['rest', 'sleep/rest/xiaoxi_sleep_sheet.png'],
  ['review', 'sleep/review/xiaoxi_sleep_review_sheet.png'],
]) {
  const file = `${ROOT}/frontend/public/assets/${rel}`
  if (existsSync(file)) SLEEP_SHEET_OUTFITS.set(statSync(file).size, outfit)
}
const SLEEP_LABEL = `pack:${statSync(`${ROOT}/frontend/public/assets/sleep/xiaoxi_sleep_sheet.png`).size}`
const RELAX_SHEET_SIZE = statSync(`${ROOT}/frontend/public/assets/relax/xiaoxi_relax_sheet.png`).size
const RELAX_LABEL = `pack:${RELAX_SHEET_SIZE}`

const CANONICAL_TO_PACK = { sport: 'sport', casual: 'training', study: 'review', rest: 'rest' }
const OUTFITS = [
  { canonical: 'sport', menu: 'sport', pack: 'sport' },
  { canonical: 'casual', menu: 'casual', pack: 'training' },
  { canonical: 'study', menu: 'study', pack: 'review' },
  { canonical: 'rest', menu: 'rest', pack: 'rest' },
]

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = {
  sizeToPack: SIZE_TO_PACK,
  checks: [],
  panelImages: [],
  badResponses: [],
  consoleErrors: [],
}

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
const page = await ctx.newPage()
await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
  if (route.request().resourceType() === 'eventsource') return route.fulfill({ status: 204 })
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
  if (res.status() >= 400) report.badResponses.push({ status: res.status(), path: new URL(res.url()).pathname })
})
page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text().slice(0, 180)) })
page.on('pageerror', (e) => report.consoleErrors.push('pageerror:' + String(e).slice(0, 180)))

await page.addInitScript(() => {
  // 仅首次文档加载写入初始偏好，避免后续 page.goto 时 addInitScript 覆盖用户换装持久化结果
  if (!sessionStorage.getItem('__outfit_verify_init')) {
    sessionStorage.setItem('__outfit_verify_init', '1')
    localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
    localStorage.setItem('xiaoxi.pet.debug.v1', '1')
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'sport')
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
    localStorage.setItem('xiaoxi.pet.outfit.v1', 'default-sport')
  }

  const origCIB = window.createImageBitmap
  window.__bmpSizes = new WeakMap()
  window.__bmpSizeSet = new Set()
  if (typeof origCIB === 'function') {
    window.createImageBitmap = async function (blob, ...rest) {
      const bmp = await origCIB.call(this, blob, ...rest)
      window.__bmpSizes.set(bmp, blob?.size ?? 0)
      window.__bmpSizeSet.add(blob?.size ?? 0)
      return bmp
    }
  }
  const orig = CanvasRenderingContext2D.prototype.drawImage
  window.__drawLog = []
  CanvasRenderingContext2D.prototype.drawImage = function (...args) {
    if (this.canvas?.classList?.contains('xiaoxi-rig-canvas')) {
      const src = args[0]
      const size = src ? window.__bmpSizes.get(src) : 0
      const label = size ? `pack:${size}` : src?.currentSrc || src?.src || (src?.width ? `Bitmap:${src.width}x${src.height}` : 'unknown')
      window.__drawLog.push(label)
      if (window.__drawLog.length > 400) window.__drawLog.shift()
    }
    return orig.apply(this, args)
  }
})

await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
const close = page.locator('.xiaoxi-greeting__close').first()
if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
await page.waitForFunction(() => (window.__drawLog || []).some((s) => s.startsWith('pack:')), null, { timeout: 15000 }).catch(async () => {
  const diag = await page.evaluate(() => ({
    drawLog: (window.__drawLog || []).slice(0, 10),
    hasCIB: typeof window.createImageBitmap,
    bmpSizes: window.__bmpSizes ? 'WeakMap' : 'none',
    resources: performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.includes('outfits')),
    fab: Boolean(document.querySelector('.xiaoxi-fab')),
    canvas: Boolean(document.querySelector('.xiaoxi-rig-canvas')),
  }))
  console.log('DIAG:', JSON.stringify(diag, null, 2), 'consoleErrors:', report.consoleErrors.slice(0, 5))
  throw new Error('pack bitmap never drawn')
})
// 等 4 套全部预加载完成（4 个不同 blob.size）
await page.waitForFunction((sizes) => sizes.every((n) => window.__bmpSizeSet?.has(n)), Object.keys(SIZE_TO_PACK).map(Number), { timeout: 10000 })
await page.waitForTimeout(300)

async function snapshot(name, expectedPack, screenshot = false) {
  await page.evaluate(() => { window.__drawLog = [] })
  await page.waitForTimeout(220)
  const info = await page.evaluate(() => {
    const counts = {}
    for (const label of window.__drawLog) counts[label] = (counts[label] || 0) + 1
    const fab = document.querySelector('.xiaoxi-fab')
    const canvas = document.querySelector('.xiaoxi-rig-canvas')
    const r = fab?.getBoundingClientRect()
    let visible = 0
    if (r && canvas) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const x = Math.max(0, Math.round((r.left - 24) * dpr))
      const y = Math.max(0, Math.round((r.top - 24) * dpr))
      const w = Math.min(canvas.width - x, Math.round((r.width + 48) * dpr))
      const h = Math.min(canvas.height - y, Math.round((r.height + 48) * dpr))
      const data = canvas.getContext('2d').getImageData(x, y, w, h).data
      for (let i = 3; i < data.length; i += 4) if (data[i] > 16) visible++
    }
    return {
      outfit: fab?.dataset.petOutfit,
      activity: fab?.dataset.activityMode,
      sources: counts,
      visible,
    }
  })
  // 休息/睡觉模式绘制专用睡觉雪碧图（SLEEP_LABEL），运动休闲模式绘制专用干净 8 帧喝水/拉伸雪碧图（RELAX_LABEL）；
  // 休息态拖拽抓起初段仍是睡觉帧、拎起后切回当前穿搭，因此名称含 -rest 的快照允许两种来源并存。
  const allowSleep = info.activity === 'rest' || name.includes('-rest')
  const allowRelax = info.activity === 'leisure' || name.includes('-leisure')
  // 已接入运行时的按服装 8 帧招手动作（idle/拖拽初段合法绘制）：映射为 wave-<outfit>，仅允许与当前穿搭同套。
  const WAVE_8F_RE = /\/characters\/xiaoxi\/actions\/wave_(sport|training|review|rest)_8f\.png$/
  const resolved = Object.keys(info.sources).map((s) => {
    if (s.startsWith('pack:')) {
      const size = Number(s.slice(5))
      if (SLEEP_SHEET_OUTFITS.has(size)) return `sleep-${SLEEP_SHEET_OUTFITS.get(size)}`
      if (s === RELAX_LABEL) return 'relax-sheet'
      return SIZE_TO_PACK[size] ?? s
    }
    const wave = s.match(WAVE_8F_RE)
    if (wave) return `wave-${wave[1]}`
    if (s === 'Bitmap:1344x756') return 'sleep-rest'
    return s
  })
  const passed = resolved.length > 0
    && resolved.every((p) => p === expectedPack
      || p === `wave-${expectedPack}`
      || (allowSleep && (p === `sleep-${expectedPack}` || p === 'sleep-rest' || p === 'sleep-sheet'))
      || (allowRelax && p === 'relax-sheet'))
    && info.visible >= 100
  if (screenshot) {
    const fabBox = await page.locator('.xiaoxi-fab').boundingBox()
    if (fabBox) {
      await page.screenshot({
        path: `${OUT}/${name}.png`,
        clip: { x: Math.max(0, fabBox.x - 60), y: Math.max(0, fabBox.y - 60), width: Math.min(1280, fabBox.width + 120), height: Math.min(720, fabBox.height + 120) },
      })
    }
  }
  report.checks.push({ name, expectedPack, passed, resolved, visible: info.visible, sources: info.sources, outfit: info.outfit, activity: info.activity })
  return info
}

async function rightClickMenu(action) {
  await page.keyboard.press('Escape').catch(() => {})
  await page.waitForTimeout(100)
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })
  await page.locator('.xiaoxi-pet-menu').waitFor({ state: 'visible', timeout: 5000 })
  await page.locator(`.xiaoxi-pet-menu__item[data-action="${action}"]`).click()
  await page.waitForTimeout(200)
}

async function switchOutfit(menuId) {
  await rightClickMenu('outfit')
  const sub = page.locator('.xiaoxi-pet-menu__sub--presets')
  await sub.waitFor({ state: 'visible', timeout: 5000 })
  const ids = await page.locator('.xiaoxi-pet-menu__outfit').evaluateAll((els) => els.map((e) => e.dataset.outfit))
  if (!ids.includes(menuId)) throw new Error(`outfit menu missing ${menuId}, got ${ids.join(',')}`)
  await page.locator(`.xiaoxi-pet-menu__outfit[data-outfit="${menuId}"]`).click()
  await page.waitForTimeout(350)
}

async function dragStages(name, expectedPack) {
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  // grab (<120ms)
  await page.waitForTimeout(60)
  await snapshot(`${name}-drag-grab`, expectedPack)
  // 快速向左拖（lifted_2）
  await page.mouse.move(cx - 180, cy - 60, { steps: 4 })
  await snapshot(`${name}-drag-left`, expectedPack, true)
  // 快速向右拖（lifted_3）
  await page.mouse.move(cx + 180, cy - 60, { steps: 4 })
  await snapshot(`${name}-drag-right`, expectedPack)
  // 静止悬停（lifted_4）
  await page.waitForTimeout(260)
  await snapshot(`${name}-drag-hover`, expectedPack)
  await page.mouse.up()
  await page.waitForTimeout(350)
  await snapshot(`${name}-after-drop`, expectedPack)
}

for (const entry of OUTFITS) {
  await switchOutfit(entry.menu)
  await snapshot(`${entry.pack}-idle`, entry.pack, true)
  await dragStages(entry.pack, entry.pack)

  // 休息模式
  await rightClickMenu('rest')
  await snapshot(`${entry.pack}-rest`, entry.pack, true)
  // 休息模式拖拽
  await dragStages(`${entry.pack}-rest`, entry.pack)
  // 休息态切装与切回（确认 rest 状态换装不串装）
  const other = OUTFITS.find((o) => o.menu !== entry.menu)
  await switchOutfit(other.menu)
  await snapshot(`${entry.pack}-rest-switch-away`, other.pack)
  await switchOutfit(entry.menu)
  await snapshot(`${entry.pack}-rest-switch-back`, entry.pack)
  // 休闲模式
  await rightClickMenu('leisure')
  await snapshot(`${entry.pack}-leisure`, entry.pack)
  // 巡逻散步（先移至右边界附近，覆盖行走帧与边界掉头帧）
  const fbox = await page.locator('.xiaoxi-fab').boundingBox()
  await page.mouse.move(fbox.x + fbox.width / 2, fbox.y + fbox.height / 2)
  await page.mouse.down()
  await page.mouse.move(Math.min(1260, fbox.x + 360), fbox.y + fbox.height / 2, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(300)
  await rightClickMenu('patrol')
  await page.waitForTimeout(450)
  await snapshot(`${entry.pack}-patrol`, entry.pack, true)
  await page.waitForTimeout(900)
  await snapshot(`${entry.pack}-patrol-turn`, entry.pack)
  await rightClickMenu('patrol') // 关闭巡逻
  await page.waitForTimeout(200)
  // 助手面板内形象 src 检查
  await page.locator('.xiaoxi-fab').click()
  await page.waitForTimeout(300)
  const panelImgs = await page.evaluate(() =>
    [...document.querySelectorAll('.xiaoxi-panel img, .xiaoxi-greeting img')].map((img) => img.getAttribute('src') || ''),
  )
  report.panelImages.push({ pack: entry.pack, outfit: entry.canonical, srcs: [...new Set(panelImgs)] })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  // 页面跳转后保持当前穿搭
  await page.goto(`${BASE}/student`, { waitUntil: 'domcontentloaded' })
  await page.locator('.xiaoxi-fab').waitFor({ state: 'visible', timeout: 10000 })
  await snapshot(`${entry.pack}-nav-home`, entry.pack)
  await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
  await page.locator('.xiaoxi-fab').waitFor({ state: 'visible', timeout: 10000 })
  await page.waitForTimeout(300)
}

await browser.close()
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2))
const failed = report.checks.filter((c) => !c.passed)
console.log('sizeToPack:', JSON.stringify(SIZE_TO_PACK))
console.log('checks:', report.checks.length, 'passed:', report.checks.length - failed.length)
console.log('failedChecks:', failed.map((c) => ({ name: c.name, expected: c.expectedPack, resolved: c.resolved, visible: c.visible })))
console.log('panelImages:', JSON.stringify(report.panelImages, null, 2))
console.log('badResponses:', report.badResponses.length, 'consoleErrors:', report.consoleErrors.length)
const ok = failed.length === 0 && report.badResponses.length === 0 && report.consoleErrors.length === 0
console.log('ALL_OK:', ok)
if (!ok) process.exitCode = 1
