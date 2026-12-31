// 小析 wave 招手「切帧左右抽搐」校验：Edge headless + Vite dev + mock API。
// 目标：量化招手动画播放期间，画布上角色脚底中心 x 坐标的帧间摆幅（应 ≈0，无左右抽搐）。
// 原理：逐帧采样画布 alpha 包围盒的「底部中心 x」，对比 idle 基准脚底中心，算各帧摆幅。
// 因招手 8 帧播放仅 1s，需用 rAF 高频采样（每帧 16ms 一次），记录脚底中心随时间变化。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-wave-jitter-20270101')
mkdirSync(OUT, { recursive: true })
const BASE = process.env.XIAOXI_VERIFY_BASE_URL || 'http://127.0.0.1:5173'
const EDGE = process.env.XIAOXI_VERIFY_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })

// mock 全部 /api/ 接口使桌宠渲染（复用 wave_outfit_size_verify 的 mock 配置）
const page = await context.newPage()
const report = { base: BASE, checks: {}, outfits: {}, consoleErrors: [] }
page.on('response', (res) => {
  if (res.status() >= 400) report.badResponses = report.badResponses || []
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
  localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'sport')
  localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
  localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
  localStorage.setItem('xiaoxi.pet.debug.v1', '1')
  localStorage.setItem('xiaoxi.greeting.dndDate.v1', day)
})

await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.xiaoxi-rig-canvas', { timeout: 20000 })
await page.waitForFunction(() => typeof window.__XIAOXI_ACTION_FLOW__?.play === 'function', null, { timeout: 15000 })

// 采样：返回画布上 alpha 包围盒的底部中心 x（脚底中心），以及包围盒
async function sampleFootCenter() {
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
    if (x1 < 0) return null
    // 脚底中心：底部 8% 高度范围内 alpha>128 的 x 质心
    const footTop = Math.max(y0, y1 - Math.max(4, Math.round((y1 - y0) * 0.08)))
    let sx = 0, n = 0
    for (let y = footTop; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (d[(y * W + x) * 4 + 3] > 128) { sx += x; n++ }
      }
    }
    return { x0, y0, x1: x1 + 1, y1: y1 + 1, footCx: n ? sx / n : null }
  })
}

const OUTFITS = [
  { canonical: 'sport', pack: 'sport', label: '运动装' },
  { canonical: 'casual', pack: 'training', label: '训练装' },
  { canonical: 'study', pack: 'review', label: '复习装' },
  { canonical: 'rest', pack: 'rest', label: '休息装' },
]

for (const outfit of OUTFITS) {
  // 选穿搭
  await page.evaluate((o) => {
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', o.canonical)
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
  }, outfit)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => typeof window.__XIAOXI_ACTION_FLOW__?.play === 'function', null, { timeout: 15000 })
  await page.waitForTimeout(800) // 等 idle 稳定

  // idle 脚底中心基准（多次采样取中位数，抗呼吸）
  const idleSamples = []
  for (let i = 0; i < 8; i++) {
    const s = await sampleFootCenter()
    if (s?.footCx != null) idleSamples.push(s.footCx)
    await page.waitForTimeout(50)
  }
  const idleFootCx = idleSamples.length ? idleSamples.sort((a, b) => a - b)[Math.floor(idleSamples.length / 2)] : null

  // 触发 wave，rAF 高频采样脚底中心
  await page.evaluate(() => { window.__XIAOXI_ACTION_FLOW__.play('wave') })
  const samples = await page.evaluate(() => new Promise((res) => {
    const out = []
    const t0 = performance.now()
    function tick() {
      const c = document.querySelector('.xiaoxi-rig-canvas')
      const ctx = c?.getContext('2d')
      if (ctx) {
        const d = ctx.getImageData(0, 0, c.width, c.height).data
        const W = c.width, H = c.height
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
        if (x1 >= 0) {
          const footTop = Math.max(y0, y1 - Math.max(4, Math.round((y1 - y0) * 0.08)))
          let sx = 0, n = 0
          for (let y = footTop; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
              if (d[(y * W + x) * 4 + 3] > 128) { sx += x; n++ }
            }
          }
          out.push({ t: Math.round(performance.now() - t0), footCx: n ? sx / n : null, h: y1 - y0 + 1 })
        }
      }
      if (performance.now() - t0 < 1400) requestAnimationFrame(tick)
      else res(out)
    }
    requestAnimationFrame(tick)
  }))

  // 等回 idle
  await page.waitForFunction(() => window.__XIAOXI_ACTION_FLOW__.snapshot().state === 'idle', null, { timeout: 4000 }).catch(() => {})

  const footCxs = samples.filter((s) => s.footCx != null).map((s) => s.footCx)
  const heights = samples.filter((s) => s.h != null).map((s) => s.h)
  const footRange = footCxs.length ? Math.max(...footCxs) - Math.min(...footCxs) : null
  const heightRange = heights.length ? Math.max(...heights) - Math.min(...heights) : null

  report.outfits[outfit.pack] = {
    label: outfit.label,
    idleFootCx: idleFootCx != null ? Math.round(idleFootCx * 100) / 100 : null,
    footCxMin: footCxs.length ? Math.round(Math.min(...footCxs) * 100) / 100 : null,
    footCxMax: footCxs.length ? Math.round(Math.max(...footCxs) * 100) / 100 : null,
    footCxRange: footRange != null ? Math.round(footRange * 100) / 100 : null,
    heightRange: heightRange != null ? Math.round(heightRange * 100) / 100 : null,
    sampleCount: samples.length,
    samples: samples.slice(0, 40),
  }
  console.log(`${outfit.pack}: idle脚底=${report.outfits[outfit.pack].idleFootCx}px, wave脚底摆幅=${report.outfits[outfit.pack].footCxRange}px (${report.outfits[outfit.pack].sampleCount}采样)`)
}

// 判定：脚底摆幅 ≤ 1.5px 视为无抽搐（呼吸/量化噪声容差）
const allRanges = Object.values(report.outfits).map((o) => o.footCxRange).filter((v) => v != null)
report.checks = {
  allSampled: Object.keys(report.outfits).length === 4,
  maxFootRange: allRanges.length ? Math.max(...allRanges) : null,
  noJitter: allRanges.length ? Math.max(...allRanges) <= 1.5 : false,
  noConsoleError: report.consoleErrors.length === 0,
}
report.allOk = report.checks.noJitter && report.checks.noConsoleError && report.checks.allSampled

writeFileSync(resolve(OUT, 'report.json'), JSON.stringify(report, null, 2))
console.log('\n=== 结论 ===')
console.log('maxFootRange:', report.checks.maxFootRange, 'px')
console.log('noJitter(≤1.5px):', report.checks.noJitter)
console.log('noConsoleError:', report.checks.noConsoleError)
console.log('allOk:', report.allOk)
await browser.close()
process.exit(report.allOk ? 0 : 1)
