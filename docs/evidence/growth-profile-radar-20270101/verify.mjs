/**
 * 体质画像与情景模拟页「五维素质分布雷达画像（五角图）」实机验收（真实前后端 + Edge headless）。
 * 运行：node docs/evidence/growth-profile-radar-20270101/verify.mjs
 *
 * 覆盖：
 *  A. student_a 真实演示数据（仅速度/爆发力已测）：仍绘制五维雷达，未测轴标「未测」，不补 0，数据表/长描述语义正确；
 *  B. 五维齐全（对 /growth/me/profile 的 GET 响应做路由级 mock，仅本脚本使用）：五角图闭合、轴名带项目名、五维得分正确；
 *  C. 全部维度未测（路由级 mock）：不绘制图表，展示空态说明；
 *  D. 无页面异常/控制台报错；输出截图。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '../../../tests/e2e/node_modules/playwright-core/index.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const BASE = process.env.HC_FRONTEND || 'http://127.0.0.1:5173'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const PROFILE_API = '**/growth/me/profile**'
const DEMO_LOGIN = { username: 'student_a', password: 'Demo@1234' }

const checks = []
const pageErrors = []
const consoleErrors = []

function check(name, ok, detail) {
  checks.push({ name, ok: Boolean(ok), detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ' -> ' + JSON.stringify(detail) : ''}`)
}

/** 把真实接口响应改造成五维齐全（只在本脚本的路由 mock 中使用，不改数据库/后端）。 */
function withFullFiveDimensions(raw) {
  const fixture = JSON.parse(JSON.stringify(raw))
  const extra = {
    ENDURANCE: { itemCode: 'run1000', itemName: '1000 米跑', unit: 's', direction: 'LOWER', value: 240, points: 68, weight: 0.2, contribution: 13.6, ruleId: 11, rangeLower: 230, rangeUpper: 250, simulated: false },
    FLEXIBILITY: { itemCode: 'sit_reach', itemName: '坐位体前屈', unit: 'cm', direction: 'HIGHER', value: 14, points: 74, weight: 0.1, contribution: 7.4, ruleId: 14, rangeLower: 13, rangeUpper: null, simulated: false },
    STRENGTH: { itemCode: 'pullup', itemName: '引体向上', unit: '次', direction: 'HIGHER', value: 10, points: 61, weight: 0.1, contribution: 6.1, ruleId: 17, rangeLower: 10, rangeUpper: null, simulated: false },
  }
  for (const d of fixture.dimensions) {
    if (extra[d.code]) {
      d.status = 'MEASURED'
      d.statusLabel = '已测'
      d.measuredItems = 1
      d.evidences = [extra[d.code]]
      d.note = '配置的 1 个项目均有测量依据。'
    }
  }
  return fixture
}

/** 把真实接口响应改造成全部维度未测（只在本脚本的路由 mock 中使用）。 */
function withNoScoredDimensions(raw) {
  const fixture = JSON.parse(JSON.stringify(raw))
  for (const d of fixture.dimensions) {
    d.status = 'UNTESTED'
    d.statusLabel = '未测'
    d.measuredItems = 0
    d.evidences = []
    d.note = '本维度配置了 1 个项目，本次均未测量，不参与优势/短板判断。'
  }
  return fixture
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--no-sandbox'] })

async function newPage(viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport, locale: 'zh-CN' })
  const page = await context.newPage()
  page.on('pageerror', (e) => pageErrors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const text = m.text()
    // 登录页在未登录时 /auth/me 的 401 属既有预期，不计入失败
    if (text.includes('401')) return
    consoleErrors.push(text)
  })
  return { context, page }
}

async function login(page) {
  await page.goto(BASE + '/login', { waitUntil: 'networkidle' })
  const card = page.locator('.account', { hasText: DEMO_LOGIN.username }).first()
  if ((await card.count()) > 0) await card.click()
  else {
    await page.locator('input[autocomplete="username"]').fill(DEMO_LOGIN.username)
    await page.locator('input[autocomplete="current-password"]').fill(DEMO_LOGIN.password)
  }
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname.startsWith('/student'), { timeout: 15000 })
  await page.waitForLoadState('networkidle')
}

async function openProfile(page) {
  await page.goto(BASE + '/student/growth/profile', { waitUntil: 'networkidle' })
  await page.locator('.profile-chart').waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForTimeout(800)
}

async function closeDrawer(page) {
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
}

try {
  // ---------- A. student_a 真实数据（2/5 维已测） ----------
  const a = await newPage()
  await login(a.page)
  await openProfile(a.page)

  const cardText = (await a.page.locator('.profile-chart').innerText()).replace(/\s+/g, ' ')
  check('A1 页面出现「素质分布画像」卡片与五维雷达标题', cardText.includes('素质分布画像') && cardText.includes('五维素质分布雷达画像'), cardText.slice(0, 90))
  check('A2 卡片说明为五维雷达且不再出现条形图文案', !/条形|条状/.test(cardText), cardText.slice(-160))
  check('A3 雷达画布已渲染', (await a.page.locator('.profile-chart .echart__canvas canvas').count()) > 0)
  const canvasGeom = await a.page.locator('.profile-chart .echart__canvas').evaluate((el) => {
    const canvas = el.querySelector('canvas')
    const box = el.getBoundingClientRect()
    const cbox = canvas ? canvas.getBoundingClientRect() : null
    return {
      boxHeight: Math.round(box.height),
      boxWidth: Math.round(box.width),
      canvasHeight: cbox ? Math.round(cbox.height) : 0,
      canvasWidth: cbox ? Math.round(cbox.width) : 0,
    }
  })
  check(
    'A4 雷达画布已按容器尺寸渲染（高≥280px，canvas 实际尺寸与容器一致）',
    canvasGeom.boxHeight >= 280 && Math.abs(canvasGeom.canvasHeight - canvasGeom.boxHeight) <= 2 && canvasGeom.canvasWidth >= 200,
    canvasGeom,
  )
  const ariaLabel = await a.page.locator('.profile-chart .echart__canvas').getAttribute('aria-label')
  check('A5 图表可访问短名称为五维素质分布雷达画像', ariaLabel === '五维素质分布雷达画像', ariaLabel)

  const desc = await a.page.locator('.profile-chart .echart__description').innerText()
  check('A6 长描述标明 2/5 维已测且未测不按 0 分计', desc.includes('2/5 维已测') && desc.includes('耐力 未测') && desc.includes('不按 0 分计'), desc)
  check('A7 长描述含已测两维得分', desc.includes('速度 80.0 分') && desc.includes('爆发力 90.0 分'), desc)

  // 数据表抽屉：未测维度不补 0
  await a.page.getByRole('button', { name: /查看数据表/ }).click()
  await a.page.locator('.el-drawer').waitFor({ state: 'visible', timeout: 8000 })
  await a.page.waitForTimeout(400)
  const drawerText = (await a.page.locator('.el-drawer').innerText()).replace(/\s+/g, ' ')
  check('A8 数据表列出五维，已测维度给出得分与证据', drawerText.includes('80.0 分') && drawerText.includes('50 米跑 80.0 分') && drawerText.includes('90.0 分'), drawerText.slice(0, 260))
  const untestedCells = await a.page.locator('.el-drawer .echart__table tbody tr', { hasText: '未测' }).count()
  check('A9 数据表中三个未测维度标注「未测」而非 0 分', untestedCells >= 3, untestedCells)
  await a.page.screenshot({ path: path.join(__dirname, 'profile-radar-partial-data-table.png') })
  await closeDrawer(a.page)

  await a.page.locator('.profile-chart').scrollIntoViewIfNeeded()
  await a.page.waitForTimeout(300)
  await a.page.locator('.profile-chart').screenshot({ path: path.join(__dirname, 'profile-radar-partial.png') })
  await a.context.close()

  // ---------- B. 五维齐全（路由 mock） ----------
  const b = await newPage()
  let rawProfile = null
  await b.page.route(PROFILE_API, async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    const response = await route.fetch()
    rawProfile = await response.json()
    await route.fulfill({ response, body: JSON.stringify(withFullFiveDimensions(rawProfile)) })
  })
  await login(b.page)
  await openProfile(b.page)

  const fullDesc = await b.page.locator('.profile-chart .echart__description').innerText()
  const expectedFull =
    '五维素质雷达画像：速度 80.0 分、爆发力 90.0 分、耐力 68.0 分、柔韧性 74.0 分、力量 61.0 分。维度得分为该维度已测项目得分均值，满分 100 分，仅用于展示，不参与总分与排名。'
  check('B1 五维齐全时描述为完整五维雷达口径', fullDesc === expectedFull, fullDesc)
  check('B2 五维齐全时不再出现「未测」文案', !fullDesc.includes('未测'), fullDesc)

  await b.page.getByRole('button', { name: /查看数据表/ }).click()
  await b.page.locator('.el-drawer').waitFor({ state: 'visible', timeout: 8000 })
  await b.page.waitForTimeout(400)
  const fullDrawer = (await b.page.locator('.el-drawer').innerText()).replace(/\s+/g, ' ')
  check(
    'B3 数据表含五维得分（耐力 68 / 柔韧性 74 / 力量 61）',
    fullDrawer.includes('68.0 分') && fullDrawer.includes('74.0 分') && fullDrawer.includes('61.0 分') && fullDrawer.includes('1000 米跑 68.0 分'),
    fullDrawer.slice(0, 300),
  )
  await closeDrawer(b.page)
  await b.page.locator('.profile-chart').scrollIntoViewIfNeeded()
  await b.page.waitForTimeout(300)
  await b.page.locator('.profile-chart').screenshot({ path: path.join(__dirname, 'profile-radar-full.png') })
  await b.context.close()

  // ---------- C. 全部未测（路由 mock） ----------
  const c = await newPage()
  await c.page.route(PROFILE_API, async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    const response = await route.fetch()
    const raw = await response.json()
    await route.fulfill({ response, body: JSON.stringify(withNoScoredDimensions(raw)) })
  })
  await login(c.page)
  await openProfile(c.page)
  const emptyText = (await c.page.locator('.profile-chart').innerText()).replace(/\s+/g, ' ')
  check('C1 全部维度未测时不绘制图表，显示空态说明', emptyText.includes('暂无可绘制评分的维度') && (await c.page.locator('.profile-chart .echart__canvas canvas').count()) === 0, emptyText.slice(0, 120))
  await c.page.locator('.profile-chart').screenshot({ path: path.join(__dirname, 'profile-radar-empty.png') })
  await c.context.close()

  // ---------- D. 异常 ----------
  check('D1 无页面异常', pageErrors.length === 0, pageErrors)
  check('D2 无控制台报错（已排除登录前 401）', consoleErrors.length === 0, consoleErrors.slice(0, 5))

  const report = { ok: checks.every((x) => x.ok), total: checks.length, passed: checks.filter((x) => x.ok).length, checks, pageErrors, consoleErrors }
  fs.writeFileSync(path.join(__dirname, 'report.json'), JSON.stringify(report, null, 2))
  console.log(`\n${report.ok ? 'ALL_OK' : 'SOME_FAILED'} ${report.passed}/${report.total}`)
  await browser.close()
  process.exitCode = report.ok ? 0 : 1
} catch (err) {
  console.error('SCRIPT_ERROR', err)
  fs.writeFileSync(path.join(__dirname, 'report.json'), JSON.stringify({ ok: false, checks, pageErrors, consoleErrors, error: String(err) }, null, 2))
  await browser.close()
  process.exitCode = 1
}
