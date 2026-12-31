// 小析 wave 行动流按当前穿搭使用对应 8 帧透明底精灵图实机验收（Edge headless + Vite dev + mock API）：
// 对 4 套穿搭（sport/training/review/rest）逐一：
// 1. 当前穿搭选中后，播放行动流 wave（window.__XIAOXI_ACTION_FLOW__.play('wave')）；
// 2. 只绘制该穿搭的 characters/xiaoxi/actions/wave_<pack>_8f.png（1536×448，8 格 192×448），
//    不绘制其他服装变体、通用 wave_8f.png、旧 /pet/actions/wave.png 或 /pet/wave 条图；
// 3. 帧序完整 0→7（sx 0/192/…/1344），播放一次后回 idle，动作锁生效，目标缩放一致；
// 4. 底图统一版素材校验：服务端 PNG 第 0 帧内容高 = 317px（旧变形版为 360/364），
//    绘制缩放 = 128 × 1.2437 ÷ 448 ≈ 0.35534（站立内容高 = 317 × scale ≈ 112.6px = idle 基准），
//    实机画布像素包围盒高与待机（安静陪伴）一致（±3px）；
// 5. 0 失败请求 / 0 console error。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-wave-unified-20270101')
mkdirSync(OUT, { recursive: true })
const BASE = process.env.XIAOXI_VERIFY_BASE_URL || 'http://127.0.0.1:5173'
const EDGE = process.env.XIAOXI_VERIFY_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
// 底图统一版招手：站立帧内容高 317/448，visualHeightRatio = 0.88 × 448 ÷ 317 ≈ 1.2437
const EXPECTED_STANDING_CONTENT_H = 317
const EXPECTED_SCALE = (128 * 1.2437) / 448

const OUTFITS = [
  { canonical: 'sport', pack: 'sport', label: '运动装' },
  { canonical: 'casual', pack: 'training', label: '训练装' },
  { canonical: 'study', pack: 'review', label: '复习装' },
  { canonical: 'rest', pack: 'rest', label: '休息装' },
]
const EXPECTED_WAVE_SX = [0, 192, 384, 576, 768, 960, 1152, 1344]

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
const page = await ctx.newPage()
const report = { base: BASE, checks: {}, outfits: {}, badResponses: [], consoleErrors: [] }
page.on('response', (res) => {
  if (res.status() >= 400) report.badResponses.push({ status: res.status(), path: new URL(res.url()).pathname })
})
page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text().slice(0, 240)) })
page.on('pageerror', (e) => report.consoleErrors.push('pageerror:' + String(e).slice(0, 240)))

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
  if (!localStorage.getItem('xiaoxi.pet.wardrobeOutfit.v1')) {
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'sport')
  }
  localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
  localStorage.setItem('xiaoxi.pet.debug.v1', '1')
  localStorage.setItem('xiaoxi.greeting.dndDate.v1', day)
  window.__draws = []
  const orig = CanvasRenderingContext2D.prototype.drawImage
  CanvasRenderingContext2D.prototype.drawImage = function (...args) {
    if (this.canvas?.classList?.contains('xiaoxi-rig-canvas')) {
      const img = args[0]
      const src = img && img.src ? String(img.src) : (img ? 'bitmap' : '')
      let m = null
      try { m = typeof this.getTransform === 'function' ? this.getTransform() : null } catch { m = null }
      window.__draws.push({
        t: Math.round(performance.now()),
        src: src.replace(location.origin, ''),
        bitmap: !(img && img.src),
        sx: args.length >= 9 ? args[1] : null,
        sy: args.length >= 9 ? args[2] : null,
        sw: args.length >= 9 ? args[3] : null,
        sh: args.length >= 9 ? args[4] : null,
        dw: args.length >= 9 ? args[7] : null,
        dh: args.length >= 9 ? args[8] : null,
        a: m ? m.a : null,
        d: m ? m.d : null,
      })
      if (window.__draws.length > 4000) window.__draws.splice(0, 2000)
    }
    return orig.apply(this, args)
  }
})

await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.xiaoxi-rig-canvas', { timeout: 20000 })
await page.waitForFunction(() => (window.__draws?.length ?? 0) > 3, null, { timeout: 15000 })
await page.waitForFunction(() => typeof window.__XIAOXI_ACTION_FLOW__?.play === 'function', null, { timeout: 10000 })

async function loadOutfit(outfit) {
  await page.evaluate((canonical) => {
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', canonical)
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
    localStorage.removeItem('xiaoxi.pet.framePreset.v1')
  }, outfit.canonical)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.xiaoxi-rig-canvas', { timeout: 20000 })
  await page.waitForFunction(() => typeof window.__XIAOXI_ACTION_FLOW__?.play === 'function', null, { timeout: 10000 })
  await page.waitForFunction(
    (pack) => performance.getEntriesByType('resource').some((e) => e.name.includes(`/characters/xiaoxi/actions/wave_${pack}_8f.png`)),
    outfit.pack,
    { timeout: 15000 },
  ).catch(() => {})
  await page.waitForTimeout(850)
  await page.mouse.move(5, 5)
  await page.waitForTimeout(200)
  return page.locator('.xiaoxi-fab').getAttribute('data-pet-outfit')
}

// 页内测量：画布 alpha>128 内容包围盒（{x0,y0,x1,y1}，单位 canvas 像素）
async function measureCanvasBbox() {
  return page.evaluate(() => {
    const c = document.querySelector('.xiaoxi-rig-canvas')
    if (!c) return null
    const ctx = c.getContext('2d')
    if (!ctx) return null
    const { width: W, height: H } = c
    const d = ctx.getImageData(0, 0, W, H).data
    let x0 = W, y0 = H, x1 = -1, y1 = -1
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (d[(y * W + x) * 4 + 3] > 128) {
          if (x < x0) x0 = x
          if (x > x1) x1 = x
          if (y < y0) y0 = y
          if (y > y1) y1 = y
        }
      }
    }
    return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1, w: x1 - x0 + 1, h: y1 - y0 + 1 }
  })
}

// 页内测量：服务端 sprite 第 0 帧内容高（alpha>16 bbox 高度），验证是新底图统一版而非旧变形版
async function fetchSpriteF0ContentHeight(src) {
  return page.evaluate(async (url) => {
    const res = await fetch(url)
    if (!res.ok) return null
    const bmp = await createImageBitmap(await res.blob())
    const c = document.createElement('canvas')
    c.width = bmp.width
    c.height = bmp.height
    const x = c.getContext('2d', { willReadFrequently: true })
    x.drawImage(bmp, 0, 0)
    const d = x.getImageData(0, 0, c.width, c.height).data
    let y0 = -1, y1 = -1
    for (let y = 0; y < c.height; y++) {
      for (let px = 0; px < c.width; px++) {
        if (d[(y * c.width + px) * 4 + 3] > 16) {
          if (y0 < 0) y0 = y
          y1 = y
          break
        }
      }
    }
    return y1 < 0 ? null : y1 - y0 + 1
  }, src)
}

for (const outfit of OUTFITS) {
  const outfitAttr = await loadOutfit(outfit)
  await page.evaluate(() => { window.__draws = [] })

  // 待机（安静陪伴）画布像素包围盒，作为同屏身高基准
  const idleBbox = await measureCanvasBbox()
  // 服务端 sprite 是否为底图统一版（f0 内容高 317，旧版为 360/364）
  const spriteF0ContentH = await fetchSpriteF0ContentHeight(`/characters/xiaoxi/actions/wave_${outfit.pack}_8f.png`)

  const first = await page.evaluate(() => window.__XIAOXI_ACTION_FLOW__.play('wave'))
  const locked = await page.evaluate(() => window.__XIAOXI_ACTION_FLOW__.play('wave'))
  // 招手帧绘制期间画布像素包围盒（统一版 8 帧内容高均 316–319 → 绘制后 112–115px）
  await page.waitForFunction(
    () => window.__draws.some((d) => d.src.includes('/characters/xiaoxi/actions/') && d.sx === 0),
    null,
    { timeout: 3000, polling: 16 },
  ).catch(() => {})
  const waveBbox = await measureCanvasBbox()
  await page.waitForFunction(
    () => window.__XIAOXI_ACTION_FLOW__.snapshot().state === 'idle',
    null,
    { timeout: 4000, polling: 16 },
  )
  await page.waitForTimeout(220)
  const idleSnapshot = await page.evaluate(() => window.__XIAOXI_ACTION_FLOW__.snapshot())
  const draws = await page.evaluate(() => window.__draws.slice())

  const expectedSource = `/characters/xiaoxi/actions/wave_${outfit.pack}_8f.png`
  const actionDraws = draws.filter((d) => d.src.includes('/characters/xiaoxi/actions/'))
  const waveDraws = actionDraws.filter((d) => d.src === expectedSource)
  const otherActionSources = [...new Set(actionDraws.filter((d) => d.src !== expectedSource).map((d) => d.src))]
  const sxs = [...new Set(waveDraws.map((d) => d.sx))].sort((a, b) => a - b)
  const cellsOk = waveDraws.length > 0
    && waveDraws.every((d) => d.sy === 0 && d.sw === 192 && d.sh === 448)
  const scale = waveDraws[0]?.a ?? null
  const scaleStable = scale !== null
    && waveDraws.every((d) => Math.abs((d.a ?? 0) - scale) < 1e-6 && Math.abs((d.d ?? 0) - scale) < 1e-6)
  const bitmapAfter = draws.filter(
    (d) => d.bitmap && d.t > (waveDraws.length ? waveDraws[waveDraws.length - 1].t : 0),
  ).length

  const checks = {
    outfitSelected: String(outfitAttr ?? '').toLowerCase() === outfit.canonical
      || String(outfitAttr ?? '').toLowerCase() === outfit.pack,
    actionFlowAccepted: first === true,
    lockedClickRejected: locked === false,
    endedInIdle: idleSnapshot.state === 'idle' && idleSnapshot.playing === false,
    waveUsesOwnOutfitSprite: waveDraws.length > 0 && otherActionSources.length === 0,
    waveFramesComplete: JSON.stringify(sxs) === JSON.stringify(EXPECTED_WAVE_SX),
    cellsOk,
    scaleStable,
    // 页内 canvas 回读存在 ±1~2 的 alpha 舍入差（PIL 实测 317）：接受 315–320，旧变形版为 360/364
    spriteIsUnifiedVersion: spriteF0ContentH !== null && spriteF0ContentH !== undefined
      && Math.abs(spriteF0ContentH - EXPECTED_STANDING_CONTENT_H) <= 2,
    scaleMatchesUnifiedRatio: scale !== null && Math.abs(scale - EXPECTED_SCALE) < 0.002,
    idleBboxOk: !!idleBbox && idleBbox.h >= 110 && idleBbox.h <= 117,
    waveHeightMatchesIdle: !!waveBbox && !!idleBbox && Math.abs(waveBbox.h - idleBbox.h) <= 3,
  }
  report.outfits[outfit.pack] = {
    label: outfit.label,
    canonical: outfit.canonical,
    expectedPack: outfit.pack,
    expectedSource,
    outfitAttr,
    firstAccepted: first === true,
    lockedClickRejected: locked === false,
    endedInIdle: checks.endedInIdle,
    frames: sxs,
    otherActionSources,
    bitmapAfter,
    scale,
    spriteF0ContentH,
    idleBbox,
    waveBbox,
    checks,
  }

  const fabBox = await page.locator('.xiaoxi-fab').boundingBox().catch(() => null)
  if (fabBox) {
    await page.screenshot({
      path: resolve(OUT, `wave-${outfit.pack}.png`),
      clip: {
        x: Math.max(0, fabBox.x - 70),
        y: Math.max(0, fabBox.y - 80),
        width: Math.min(1280, fabBox.width + 140),
        height: Math.min(720, fabBox.height + 160),
      },
    })
  }
  await page.evaluate(() => window.__XIAOXI_ACTION_FLOW__.stop())
  await page.waitForTimeout(100)
}

const allOutfits = Object.values(report.outfits)
const scopes = allOutfits.map((o) => o.scale).filter((v) => typeof v === 'number')
report.checks.waveUsesCorrespondingOutfitForAll4 = allOutfits.length === 4
  && allOutfits.every((o) => o.checks.outfitSelected && o.checks.waveUsesOwnOutfitSprite && o.checks.waveFramesComplete)
report.checks.waveActionFlowStopsForAll4 = allOutfits.length === 4
  && allOutfits.every((o) => o.checks.actionFlowAccepted && o.checks.lockedClickRejected && o.checks.endedInIdle && o.checks.cellsOk)
report.checks.waveScaleStableForAll4 = scopes.length === 4 && scopes.every((s) => Math.abs(s - scopes[0]) < 1e-6)
report.checks.unifiedSpritesServedForAll4 = allOutfits.length === 4
  && allOutfits.every((o) => o.checks.spriteIsUnifiedVersion && o.checks.scaleMatchesUnifiedRatio)
report.checks.waveHeightMatchesIdleForAll4 = allOutfits.length === 4
  && allOutfits.every((o) => o.checks.idleBboxOk && o.checks.waveHeightMatchesIdle)
report.checks.noBadResponses = report.badResponses.length === 0
report.checks.noConsoleErrors = report.consoleErrors.length === 0
report.allOk = Object.values(report.checks).every(Boolean)

await browser.close()
writeFileSync(resolve(OUT, 'report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify({
  allOk: report.allOk,
  checks: report.checks,
  outfits: Object.fromEntries(Object.entries(report.outfits).map(([pack, o]) => [pack, {
    outfitAttr: o.outfitAttr,
    expectedSource: o.expectedSource,
    frames: o.frames,
    otherActionSources: o.otherActionSources,
    scale: o.scale,
    checks: o.checks,
  }])),
  badResponses: report.badResponses,
  consoleErrors: report.consoleErrors,
}, null, 2))
if (!report.allOk) process.exitCode = 1
