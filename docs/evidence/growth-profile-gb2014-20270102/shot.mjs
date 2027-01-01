/**
 * 实机截图：student_a 登录 → /student/growth/profile（按 GB_2014 v1 国标评分后的整页画像）。
 * 运行：node docs/evidence/growth-profile-gb2014-20270102/shot.mjs（需前端 5173 + 后端 18080）
 * 产物（写到本目录）：profile-gb-full.png、profile-gb-radar-card.png、profile-gb-data-table.png、profile-after-ui.json
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '../../../tests/e2e/node_modules/playwright-core/index.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const BASE = process.env.HC_FRONTEND || 'http://127.0.0.1:5173'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--no-sandbox'] })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
const consoleErrors = []
page.on('console', (msg) => {
  if (msg.type() === 'error' && !msg.text().includes('401')) consoleErrors.push(msg.text())
})
page.on('pageerror', (err) => consoleErrors.push('pageerror: ' + err.message))

let profileResp = null
page.on('response', async (res) => {
  if (res.url().includes('/growth/me/profile') && res.request().method() === 'GET') {
    try { profileResp = await res.json() } catch { /* ignore */ }
  }
})

await page.goto(BASE + '/login', { waitUntil: 'networkidle' })
const card = page.locator('.account', { hasText: 'student_a' }).first()
if (await card.count()) {
  await card.click()
} else {
  await page.locator('input[autocomplete="username"]').fill('student_a')
  await page.locator('input[autocomplete="current-password"]').fill('Demo@1234')
}
await page.locator('.login-submit').click()
await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15000 })
await page.waitForLoadState('networkidle')

await page.goto(BASE + '/student/growth/profile', { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)

const info = await page.evaluate(() => {
  const txt = (sel) => [...document.querySelectorAll(sel)].map((el) => el.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean)
  const canvas = document.querySelector('.profile-chart canvas')
  return {
    title: document.title,
    summary: txt('.summary-card h2'),
    summaryLine: txt('.summary-card__head p'),
    total: txt('.summary-card__score strong'),
    dimCards: txt('.dim-card').slice(0, 5).map((t) => t.slice(0, 120)),
    hasCanvas: !!canvas,
    radarLabel: txt('.profile-chart h2'),
    desc: (document.querySelector('.echart__description')?.textContent || '').slice(0, 200),
    bodyCol: txt('.body-col').slice(0, 1).map((t) => t.slice(0, 140)),
    strength: txt('.two-col section:nth-child(1) .rank-list__name'),
    focus: txt('.two-col section:nth-child(2) .rank-list__name'),
    compareEmpty: txt('.block .state-panel__title'),
  }
})
console.log(JSON.stringify(info, null, 2))
console.log('consoleErrors:', JSON.stringify(consoleErrors.slice(0, 5)))
console.log('profile testId:', profileResp && profileResp.testId, 'rule:', profileResp && profileResp.ruleSetCode, 'demo:', profileResp && profileResp.demo)

await page.evaluate(() => {
  window.scrollTo(0, 0)
  const style = document.createElement('style')
  style.id = 'hc-shot-style'
  style.textContent = '*{animation:none!important;transition:none!important;scroll-behavior:auto!important}.topbar{position:static!important}.el-message{display:none!important}'
  document.head.appendChild(style)
})
await page.waitForTimeout(200)
const out1 = path.join(__dirname, 'profile-gb-full.png')
await page.screenshot({ path: out1, fullPage: true })
console.log('saved', out1)

// 雷达卡片元素截图
const chart = page.locator('.profile-chart').first()
if (await chart.count()) {
  const out2 = path.join(__dirname, 'profile-gb-radar-card.png')
  await chart.screenshot({ path: out2 })
  console.log('saved', out2)
}

// 打开数据表抽屉截图
const btn = page.locator('button', { hasText: '查看数据表' }).first()
if (await btn.count()) {
  await btn.click()
  await page.waitForTimeout(500)
  const out3 = path.join(__dirname, 'profile-gb-data-table.png')
  await page.screenshot({ path: out3, fullPage: false })
  console.log('saved', out3)
}

if (profileResp) fs.writeFileSync(path.join(__dirname, 'profile-response.json'), JSON.stringify(profileResp, null, 2))
await browser.close()
