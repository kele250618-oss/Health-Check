// 小析 4 套穿搭新精灵图实机校验：资源 200、零 404、4 套 outfit × 待机/行走/掉头渲染非空与截图。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = 'C:/Users/ASUS/Desktop/Health Check/docs/evidence/xiaoxi-outfits-20261231'
mkdirSync(OUT, { recursive: true })
const BASE = 'http://127.0.0.1:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const OUTFITS = ['sport', 'casual', 'study', 'rest']
const PACK = { sport: 'sport', casual: 'training', study: 'review', rest: 'rest' }

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { outfits: {}, assets: {}, badResponses: [], consoleErrors: [], requests404: [] }

async function newPage(outfit, patrol) {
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
    const url = res.url()
    const path = new URL(url).pathname
    if (path.startsWith('/assets/outfits/')) {
      report.assets[path] = res.status()
    }
    if (res.status() >= 400) {
      report.badResponses.push({ status: res.status(), path, outfit })
      if (res.status() === 404) report.requests404.push(path)
    }
  })
  page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push({ outfit, text: m.text().slice(0, 180) }) })
  page.on('pageerror', (e) => report.consoleErrors.push({ outfit, text: 'pageerror:' + String(e).slice(0, 180) }))
  await page.addInitScript(({ outfit, patrol }) => {
    localStorage.setItem('xiaoxi.pet.patrol.v1', patrol)
    localStorage.setItem('xiaoxi.pet.debug.v1', '1')
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', outfit)
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
  }, { outfit, patrol })
  return { ctx, page }
}

async function petPixels(page) {
  return page.evaluate(() => {
    const fab = document.querySelector('.xiaoxi-fab')
    const canvas = document.querySelector('.xiaoxi-rig-canvas')
    if (!fab || !canvas) return { found: false }
    const r = fab.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const ctx = canvas.getContext('2d')
    const pad = 24
    const x = Math.max(0, Math.round((r.left - pad) * dpr))
    const y = Math.max(0, Math.round((r.top - pad) * dpr))
    const w = Math.min(canvas.width - x, Math.round((r.width + pad * 2) * dpr))
    const h = Math.min(canvas.height - y, Math.round((r.bottom + pad - r.top) * dpr))
    const data = ctx.getImageData(x, y, w, h).data
    let visible = 0
    for (let i = 3; i < data.length; i += 4) if (data[i] > 16) visible++
    const snap = window.__xiaoxiPetLiving?.engine?.getSnapshot?.()
    return {
      found: true,
      visible,
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      patrolState: snap?.patrolState, patrolFrame: snap?.patrolFrame, outfit: fab.dataset.petOutfit,
    }
  })
}

for (const outfit of OUTFITS) {
  const pack = PACK[outfit]
  // --- 行走 / 掉头 ---
  {
    const { ctx, page } = await newPage(outfit, 'on')
    await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
    const close = page.locator('.xiaoxi-greeting__close').first()
    if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
    await page.mouse.move(1, 1)
    await page.waitForResponse((r) => r.url().includes(`/assets/outfits/${pack}/spritesheet_all.png`) && r.status() === 200, { timeout: 15000 }).catch(() => {})
    await page.waitForFunction(() => window.__xiaoxiPetLiving?.engine?.getSnapshot?.().patrolState === 'walk', null, { timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(700)
    const walk = await petPixels(page)
    const fab = await page.locator('.xiaoxi-fab').boundingBox()
    if (fab) {
      await page.screenshot({
        path: `${OUT}/live-${outfit}-walk.png`,
        clip: { x: Math.max(0, fab.x - 70), y: Math.max(0, fab.y - 70), width: Math.min(1280, fab.width + 140), height: Math.min(720, fab.height + 140) },
      })
    }
    // 等待一次掉头状态（最多 15s）并截图
    let turn = null
    try {
      await page.waitForFunction(() => {
        const s = window.__xiaoxiPetLiving?.engine?.getSnapshot?.()
        return s && s.patrolState === 'turn' && /bump|turn_front|turn_[lr]/.test(s.patrolFrame || '')
      }, null, { timeout: 16000 })
      const box = await page.locator('.xiaoxi-fab').boundingBox()
      turn = await petPixels(page)
      if (box) {
        await page.screenshot({
          path: `${OUT}/live-${outfit}-turn.png`,
          clip: { x: Math.max(0, box.x - 70), y: Math.max(0, box.y - 70), width: Math.min(1280, box.width + 140), height: Math.min(720, box.height + 140) },
        })
      }
    } catch { /* 未在窗口内到达边界时只记录 walk */ }
    report.outfits[outfit] = { walk, turn }
    await ctx.close()
  }
  // --- 待机（自动散步关闭）---
  {
    const { ctx, page } = await newPage(outfit, 'off')
    await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
    const close = page.locator('.xiaoxi-greeting__close').first()
    if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
    await page.waitForResponse((r) => r.url().includes(`/assets/outfits/${pack}/spritesheet_all.png`) && r.status() === 200, { timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(1400)
    const idle = await petPixels(page)
    const fab = await page.locator('.xiaoxi-fab').boundingBox()
    if (fab) {
      await page.screenshot({
        path: `${OUT}/live-${outfit}-idle.png`,
        clip: { x: Math.max(0, fab.x - 70), y: Math.max(0, fab.y - 70), width: Math.min(1280, fab.width + 140), height: Math.min(720, fab.height + 140) },
      })
    }
    report.outfits[outfit] = { ...(report.outfits[outfit] || {}), idle }
    await ctx.close()
  }
}

await browser.close()
writeFileSync(`${OUT}/verify-live.json`, JSON.stringify(report, null, 2))
console.log('assets:', JSON.stringify(report.assets, null, 1))
console.log('outfits:', JSON.stringify(report.outfits, null, 1))
console.log('404:', JSON.stringify(report.requests404), 'bad:', report.badResponses.length, 'consoleErrors:', JSON.stringify(report.consoleErrors.slice(0, 5)))
