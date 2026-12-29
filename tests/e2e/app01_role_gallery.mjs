// APP-01 一期 uni-app（H5 构建）学生角色功能页截图：登录/首页/训练授权/计划与日历/打卡/打卡结果/打卡记录/我的/修改密码
// 真实 5173/18080 环境之外独立起 5180 静态服务（mobile/dist/build/h5），后端 18080，Edge headless 390x844。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.GALLERY_BASE || 'http://127.0.0.1:5180/'
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs/evidence/app-01-mobile-gallery-20261230')
mkdirSync(OUT, { recursive: true })
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { ranAt: new Date().toISOString(), env: { base: BASE, edge: EDGE, viewport: '390x844', account: 'student_a' }, pages: {}, errors: [], api: [] }

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => report.errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('favicon')) report.errors.push('CONSOLE: ' + m.text()) })
  page.on('response', (r) => {
    const u = r.url()
    if (u.includes('/api/v1/app/')) report.api.push(`${r.status()} ${r.request().method()} ${u.replace('http://127.0.0.1:18080', '')}`)
  })
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim()
  const snap = async (name, file, extra = {}) => {
    const text = norm(await page.locator('body').innerText())
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    report.pages[name] = { url: page.url(), overflow, excerpt: text.slice(0, 220), ...extra }
    await page.screenshot({ path: resolve(OUT, file) })
  }
  const waitText = (t, timeout = 15000) => page.waitForFunction((x) => (document.body.innerText || '').includes(x), t, { timeout })

  // 1) 登录页
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  await snap('login', '01-login-390.png')

  // 2) 登录 -> 首页
  const inputs = page.locator('uni-input input')
  await inputs.nth(0).fill('student_a')
  await inputs.nth(1).fill('Demo@1234')
  await page.locator('uni-button.login-submit').click()
  await waitText('你好，学生甲')
  await page.waitForTimeout(1400)
  await snap('home', '02-home-390.png')

  // 3) 训练授权页（从首页入口进入）
  await page.locator('.entry').filter({ hasText: '训练授权' }).first().click()
  await waitText('训练授权')
  await page.waitForTimeout(1000)
  await snap('consent', '03-consent-390.png')

  // 4) 计划/日历页
  await page.evaluate(() => { location.hash = '#/pages/plan/index' })
  await waitText('我的计划与日历')
  await page.waitForTimeout(1200)
  await snap('plan', '04-plan-390.png')

  // 5) 打卡页（进入当前计划第一个 SCHEDULED 课次）
  await page.locator('uni-button.session-action').first().click()
  await waitText('填写打卡内容')
  await page.waitForTimeout(800)
  await snap('checkin', '05-checkin-390.png')

  // 6) 提交打卡（已完成 / 20 分钟 / RPE 5）
  await page.locator('.outcome-option').filter({ hasText: '已完成' }).first().click()
  await page.waitForTimeout(400)
  const numInputs = page.locator('uni-input input[type="number"]')
  await numInputs.nth(0).fill('20')
  await numInputs.nth(1).fill('5')
  await page.waitForTimeout(300)
  await page.locator('uni-button.submit-btn').click()
  await page.waitForFunction(() => {
    const t = document.body.innerText || ''
    return t.includes('本次打卡已记录') || t.includes('已返回原打卡记录') || t.includes('提交打卡失败')
  }, null, { timeout: 20000 })
  await page.waitForTimeout(900)
  await snap('checkinResult', '06-checkin-result-390.png')

  // 7) 打卡记录页（从结果页按钮进入）
  const logsBtn = page.locator('uni-button').filter({ hasText: '查看打卡记录' }).first()
  if (await logsBtn.count()) await logsBtn.click()
  else await page.evaluate(() => { location.hash = '#/pages/logs/index' })
  await waitText('打卡记录')
  await page.waitForTimeout(1000)
  await snap('logs', '07-logs-390.png')

  // 8) 我的
  await page.evaluate(() => { location.hash = '#/pages/profile/index' })
  await waitText('账号信息')
  await page.waitForTimeout(900)
  await snap('profile', '08-profile-390.png')

  // 9) 修改密码（非强制模式）
  await page.evaluate(() => { location.hash = '#/pages/password/index' })
  await waitText('修改密码')
  await page.waitForTimeout(800)
  await snap('password', '09-password-390.png')

  await ctx.close()

  // 10) 1440x900 登录页
  const ctxWide = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const wide = await ctxWide.newPage()
  await wide.goto(BASE, { waitUntil: 'networkidle' })
  await wide.waitForTimeout(900)
  await wide.screenshot({ path: resolve(OUT, '10-login-1440.png') })
  report.pages['login1440'] = { url: wide.url(), overflow: await wide.evaluate(() => document.documentElement.scrollWidth > innerWidth) }
  await ctxWide.close()

  writeFileSync(resolve(OUT, 'gallery-result.json'), JSON.stringify(report, null, 2))
  console.log('GALLERY_OK', Object.keys(report.pages).length, 'pages, errors:', report.errors.length)
} catch (e) {
  report.errors.push('FATAL: ' + String(e))
  writeFileSync(resolve(OUT, 'gallery-result.json'), JSON.stringify(report, null, 2))
  console.error('FATAL', e)
  process.exitCode = 1
} finally {
  await browser.close()
}
