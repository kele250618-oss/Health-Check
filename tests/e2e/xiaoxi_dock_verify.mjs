// 小析面板右侧停靠 + 30 秒空闲自动收起验证（真实 5173 前端 + 本地后端）
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-dock-20261229')
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})

async function login(page, loginName) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.locator('.account', { hasText: loginName }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname !== '/login')
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(500)
}

async function box(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel)
    if (!el) return null
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return {
      x: +r.x.toFixed(1),
      y: +r.y.toFixed(1),
      w: +r.width.toFixed(1),
      h: +r.height.toFixed(1),
      right: +r.right.toFixed(1),
      bottom: +r.bottom.toFixed(1),
      opacity: cs.opacity,
      display: cs.display,
    }
  }, selector)
}

const report = {}
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await login(page, 'student_a')

  // 1. 收起态：贴右侧中部的半透明小气泡
  const fabClosed = await box(page, '.xiaoxi-fab')
  report.fabClosed = fabClosed
  await page.screenshot({ path: `${OUT}/01-bubble-1440.png` })

  // 2. 展开：贴右停靠，主内容让出空间
  await page.locator('.xiaoxi-fab').click()
  await page.waitForSelector('#xiaoxi-panel')
  await page.waitForTimeout(500)
  const panel = await box(page, '#xiaoxi-panel')
  const main = await box(page, '.main')
  const content = await box(page, '.content')
  const layout = await page.evaluate(() => ({
    bodyClass: document.body.classList.contains('assistant-docked-open'),
    mainPaddingRight: getComputedStyle(document.querySelector('.main')).paddingRight,
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    fabDisplay: getComputedStyle(document.querySelector('.xiaoxi-fab')).display,
  }))
  report.expanded = { panel, main, content, layout }
  await page.screenshot({ path: `${OUT}/02-docked-1440.png` })

  // 3. 空闲 30 秒自动收起（期间不触碰面板）
  await page.waitForTimeout(29_000)
  const stillOpen = await page.locator('#xiaoxi-panel').count()
  await page.waitForTimeout(2_500)
  const afterIdle = await page.evaluate(() => ({
    panelCount: document.querySelectorAll('#xiaoxi-panel').length,
    bodyClass: document.body.classList.contains('assistant-docked-open'),
    fabDisplay: getComputedStyle(document.querySelector('.xiaoxi-fab')).display,
    fabOpacity: getComputedStyle(document.querySelector('.xiaoxi-fab')).opacity,
  }))
  report.autoCollapse = { stillOpenAt29s: stillOpen, afterIdle }
  await page.screenshot({ path: `${OUT}/03-collapsed-1440.png` })

  // 4. 重新展开并保留会话状态（输入草稿后不会立刻消失）
  await page.locator('.xiaoxi-fab').click()
  await page.waitForSelector('#xiaoxi-panel')
  await page.locator('.xiaoxi-chat__input').fill('晚上练什么？')
  await page.waitForTimeout(31_500)
  report.draftPause = { panelCountWhileDraft: await page.locator('#xiaoxi-panel').count() }
  await page.locator('.xiaoxi-panel__actions .xiaoxi-icon-btn').last().click()
  await page.waitForTimeout(400)
  await context.close()

  // 5. 1280 宽屏：仍让出空间、无横向滚动
  const ctx1280 = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const p1280 = await ctx1280.newPage()
  await login(p1280, 'student_a')
  await p1280.locator('.xiaoxi-fab').click()
  await p1280.waitForSelector('#xiaoxi-panel')
  await p1280.waitForTimeout(400)
  report.w1280 = {
    panel: await box(p1280, '#xiaoxi-panel'),
    layout: await p1280.evaluate(() => ({
      mainPaddingRight: getComputedStyle(document.querySelector('.main')).paddingRight,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    })),
  }
  await ctx1280.close()

  // 6. 390 窄屏：贴右缘浮层，不挤压布局、无横向滚动
  const ctx390 = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const p390 = await ctx390.newPage()
  await login(p390, 'student_a')
  const fab390 = await box(p390, '.xiaoxi-fab')
  await p390.locator('.xiaoxi-fab').click()
  await p390.waitForSelector('#xiaoxi-panel')
  await p390.waitForTimeout(400)
  report.w390 = {
    fab: fab390,
    panel: await box(p390, '#xiaoxi-panel'),
    layout: await p390.evaluate(() => ({
      mainPaddingRight: getComputedStyle(document.querySelector('.main')).paddingRight,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    })),
  }
  await p390.screenshot({ path: `${OUT}/04-docked-390.png` })
  await ctx390.close()

  report.errors = errors
  writeFileSync(`${OUT}/result.json`, JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}