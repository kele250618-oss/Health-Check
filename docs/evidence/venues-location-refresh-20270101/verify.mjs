/**
 * 附近运动场所：切换页签/路由返回时重新读取「当前定位」而非沿用旧缓存坐标（真实前后端 + Edge headless）。
 * 运行：node docs/evidence/venues-location-refresh-20270101/verify.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '../../../tests/e2e/node_modules/playwright-core/index.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const BASE = process.env.HC_FRONTEND || 'http://127.0.0.1:5173'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const SHANGHAI = { longitude: 121.4737, latitude: 31.2304, accuracy: 25 }
const GUANGZHOU = { longitude: 113.2644, latitude: 23.1291, accuracy: 18 }

const checks = []
const requests = []
function check(name, ok, detail) {
  checks.push({ name, ok: Boolean(ok), detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' -> ' + JSON.stringify(detail) : ''}`)
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--no-sandbox'] })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
await context.grantPermissions(['geolocation'], { origin: BASE })
await context.setGeolocation(SHANGHAI)
const page = await context.newPage()
page.on('request', (req) => {
  const url = new URL(req.url())
  if (url.pathname.endsWith('/ext/venues/search')) {
    requests.push(Object.fromEntries(url.searchParams.entries()))
  }
})

async function goto(pathname) {
  await page.goto(BASE + pathname, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
}

async function loginUI(loginName, landing) {
  await goto('/login')
  const card = page.locator('.account', { hasText: loginName }).first()
  if ((await card.count()) > 0) await card.click()
  else {
    await page.locator('input[autocomplete="username"]').fill(loginName)
    await page.locator('input[autocomplete="current-password"]').fill('Demo@1234')
  }
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname.startsWith(landing), { timeout: 15000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(400)
}

async function centerText() {
  return (await page.locator('.center-status').innerText()).replace(/\s+/g, ' ').trim()
}

try {
  await loginUI('student_a', '/student')
  await goto('/student/ext/venues')
  await page.waitForTimeout(800)
  const first = requests.at(-1)
  check('首次进入按当前位置（上海）查询', first && Math.abs(Number(first.longitude) - SHANGHAI.longitude) < 0.001 && first.coordinateSystem === 'WGS84', first)
  check('首次进入中心显示「我的位置」', (await centerText()).includes('我的位置'), await centerText())

  // 切到其他页签，并把设备当前位置改为广州，再切回附近运动场所
  await page.getByRole('link', { name: '我的体质档案' }).first().click()
  await page.waitForTimeout(400)
  await page.getByRole('link', { name: '附近运动场所' }).first().click()
  await page.waitForTimeout(600)
  const beforeCount = requests.length
  await context.setGeolocation(GUANGZHOU)
  // 再次切走切回，触发页面重挂载
  await page.getByRole('link', { name: '我的体质档案' }).first().click()
  await page.waitForTimeout(300)
  await page.getByRole('link', { name: '附近运动场所' }).first().click()
  await page.waitForTimeout(1800)
  const after = requests.length > beforeCount ? requests.at(-1) : null
  check('切回页签后重新读取当前定位（广州）', after && Math.abs(Number(after.longitude) - GUANGZHOU.longitude) < 0.001 && Math.abs(Number(after.latitude) - GUANGZHOU.latitude) < 0.001, after)
  check('切回后坐标系仍为 WGS84 且中心为「我的位置」', after?.coordinateSystem === 'WGS84' && (await centerText()).includes('我的位置'), { coordinateSystem: after?.coordinateSystem, center: await centerText() })

  // 在页内切换场所类型，中心坐标不应回退
  const reqBeforeType = requests.length
  await page.locator('.filter-grid .el-select').first().click()
  await page.waitForTimeout(250)
  await page.locator('.el-select-dropdown__item', { hasText: '篮球场' }).last().click()
  await page.waitForTimeout(1200)
  const afterType = requests.at(-1)
  check('切换场所类型后仍沿用当前定位坐标', requests.length > reqBeforeType && Math.abs(Number(afterType.longitude) - GUANGZHOU.longitude) < 0.001 && Math.abs(Number(afterType.latitude) - GUANGZHOU.latitude) < 0.001, afterType)

  await page.screenshot({ path: path.join(__dirname, 'venues-location-after-tab-switch.png'), fullPage: false })
  const report = { ok: checks.every((c) => c.ok), checks, requests }
  fs.writeFileSync(path.join(__dirname, 'report.json'), JSON.stringify(report, null, 2))
  console.log(report.ok ? 'ALL_OK' : 'SOME_FAILED')
  process.exitCode = report.ok ? 0 : 1
} catch (err) {
  console.error('SCRIPT_ERROR', err)
  fs.writeFileSync(path.join(__dirname, 'report.json'), JSON.stringify({ ok: false, checks, requests, error: String(err) }, null, 2))
  process.exitCode = 1
} finally {
  await browser.close()
}
