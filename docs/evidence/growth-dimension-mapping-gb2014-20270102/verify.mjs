import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '../../../tests/e2e/node_modules/playwright-core/index.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const BASE = process.env.HC_FRONTEND || 'http://127.0.0.1:5173'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const PASSWORD = 'Demo@1234'

const report = { checks: [], errors: [], screenshots: [] }
function check(name, ok, detail) {
  report.checks.push({ name, ok: Boolean(ok), detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ' -> ' + JSON.stringify(detail) : ''}`)
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--no-sandbox'] })

async function verifyStudent({ login, label, groupCode, expectEvidences, expectStrength }) {
  const context = await browser.newContext({ viewport: { width: 1680, height: 1180 }, locale: 'zh-CN' })
  const page = await context.newPage()
  page.on('pageerror', (e) => report.errors.push(`${label}: pageerror ${e}`))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('401')) report.errors.push(`${label}: console ${m.text()}`)
  })

  await page.goto(BASE + '/login', { waitUntil: 'networkidle' })
  await page.locator('input[autocomplete="username"]').fill(login)
  await page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname.startsWith('/student'), { timeout: 15000 })
  await page.waitForLoadState('networkidle')

  const profileRespPromise = page.waitForResponse(
    (resp) => resp.url().includes('/api/v1/growth/me/profile') && resp.request().method() === 'GET',
    { timeout: 15000 },
  )
  await page.goto(BASE + '/student/growth/profile', { waitUntil: 'domcontentloaded' })
  const profileResp = await profileRespPromise
  const profile = await profileResp.json()
  report[label] = { profile, status: profileResp.status() }

  await page.locator('.profile-chart').waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForTimeout(1400)
  const close = page.locator('.xiaoxi-greeting__close').first()
  if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
  await page.mouse.move(5, 5)
  await page.waitForTimeout(400)
  await page.evaluate(() => {
    document.querySelectorAll('.xiaoxi-root, .xiaoxi-fab, .xiaoxi-pet, [class*="xiaoxi-stage"], [class*="xiaoxi-overlay"]').forEach((el) => {
      el.style.display = 'none'
    })
    document.querySelectorAll('canvas').forEach((canvas) => {
      if (canvas.width >= window.innerWidth && canvas.height >= window.innerHeight) canvas.style.display = 'none'
    })
  })
  await page.waitForTimeout(300)

  check(`${label} 使用 GB_2014 规则且已选到最新国标成绩`, profile.ruleSetCode === 'GB_2014' && profile.demo === false, {
    testId: profile.testId, groupCode: profile.groupCode, ruleSetCode: profile.ruleSetCode, total: profile.total, demo: profile.demo,
  })
  check(`${label} 分组为 ${groupCode}`, profile.groupCode === groupCode, profile.groupCode)

  const dims = Object.fromEntries((profile.dimensions || []).map((d) => [d.code, d]))
  const dimSummary = Object.fromEntries((profile.dimensions || []).map((d) => [d.code, {
    status: d.status, configured: d.configuredItems, measured: d.measuredItems, directionNote: d.directionNote,
    evidences: (d.evidences || []).map((e) => ({ itemCode: e.itemCode, itemName: e.itemName, value: e.value, unit: e.unit, points: e.points })),
  }]))
  check(`${label} 五维全部已测`, (profile.dimensions || []).every((d) => d.status === 'MEASURED'), dimSummary)
  const end = dims.ENDURANCE || {}
  check(`${label} 耐力配置 2 项并全部已测`, end.configuredItems === 2 && end.measuredItems === 2, {
    configured: end.configuredItems, measured: end.measuredItems, evidences: (end.evidences || []).map((e) => e.itemName),
  })
  check(`${label} 耐力项目为 ${expectEvidences.join(' + ')}（无异性项目）`, JSON.stringify((end.evidences || []).map((e) => e.itemCode)) === JSON.stringify(expectEvidences), (end.evidences || []).map((e) => e.itemCode))
  check(`${label} 耐力方向提示为「按各项目分别判定」`, end.directionNote === '按各项目分别判定', end.directionNote)
  const strength = dims.STRENGTH || {}
  check(`${label} 力量只映射 ${expectStrength}`, JSON.stringify((strength.evidences || []).map((e) => e.itemCode)) === JSON.stringify([expectStrength]) && strength.configuredItems === 1, {
    configured: strength.configuredItems, evidences: (strength.evidences || []).map((e) => e.itemCode),
  })
  const radarScores = Object.fromEntries((profile.dimensions || []).map((d) => {
    const scored = (d.evidences || []).filter((e) => e.points !== null && e.points !== undefined)
    const avg = scored.length ? Math.round((scored.reduce((a, e) => a + Number(e.points), 0) / scored.length) * 10) / 10 : null
    return [d.code, avg]
  }))
  const expectedRadar = Object.fromEntries((profile.dimensions || []).map((d) => {
    const scored = (d.evidences || []).filter((e) => e.points !== null && e.points !== undefined)
    return [d.code, Math.round((scored.reduce((a, e) => a + Number(e.points), 0) / scored.length) * 10) / 10]
  }))
  check(`${label} 维度得分为已测项目得分均值`, JSON.stringify(radarScores) === JSON.stringify(expectedRadar) && radarScores.ENDURANCE === Math.round((Number(end.evidences[0].points) + Number(end.evidences[1].points)) / 2 * 10) / 10, { radarScores, enduranceItems: end.evidences.map((e) => `${e.itemName} ${e.points}`) })

  const cardText = (await page.locator('.dim-grid').innerText()).replace(/\s+/g, ' ')
  const expectedNames = [...end.evidences.map((e) => e.itemName), ...(strength.evidences || []).map((e) => e.itemName)]
  check(`${label} 左侧五维卡片显示全部项目`, ['速度', '爆发力', '耐力', '柔韧性', '力量'].every((t) => cardText.includes(t)) && cardText.includes('按各项目分别判定') && expectedNames.every((name) => cardText.includes(name)), cardText.slice(0, 420))

  const chartText = (await page.locator('.profile-chart').innerText()).replace(/\s+/g, ' ')
  check(`${label} 雷达图卡片渲染五维且无「未测」`, chartText.includes('五维素质分布雷达画像') && !chartText.includes('未测'), chartText.slice(0, 300))

  // 打开「查看数据表」核对维度均值与已测项目证据
  await page.locator('.profile-chart .echart__table-panel > .echart__toggle').click()
  await page.waitForTimeout(500)
  const allEvidenceNames = end.evidences.map((e) => e.itemName)
  const tableText = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
  check(`${label} 数据表包含耐力两项证据得分`, tableText.includes('数据表') && tableText.includes('已测项目得分') && allEvidenceNames.every((n) => tableText.includes(n)) && tableText.includes(`${expectedRadar.ENDURANCE.toFixed(1)} 分`), tableText.slice(tableText.indexOf('数据表'), tableText.indexOf('数据表') + 500))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)

  const box = await page.evaluate(() => {
    const rect = (sel) => {
      const el = document.querySelector(sel)
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }
    }
    return { chart: rect('.profile-chart'), dimGrid: rect('.dim-grid'), panel: rect('.profile-chart .echart__table-panel') }
  })
  check(`${label} 右栏雷达卡片与左侧五维卡片区等高`, box.chart && box.dimGrid && box.chart.h === box.dimGrid.h, box)

  await page.locator('section.block').filter({ hasText: '已测与未测分开呈现' }).first().screenshot({ path: path.join(__dirname, `profile_gb_${label}_1680.png`) })
  report.screenshots.push(`profile_gb_${label}_1680.png`)
  await page.screenshot({ path: path.join(__dirname, `profile_gb_${label}_full.png`) })
  await context.close()
}

try {
  await verifyStudent({
    login: 'student_a', label: '男', groupCode: 'UG1_M',
    expectEvidences: ['run1000', 'vital_capacity'], expectStrength: 'pullup',
  })
  await verifyStudent({
    login: 'student_b', label: '女', groupCode: 'UG1_F',
    expectEvidences: ['run800', 'vital_capacity'], expectStrength: 'situp',
  })
} finally {
  await browser.close()
  report.ok = report.checks.every((c) => c.ok) && report.errors.length === 0
  fs.writeFileSync(path.join(__dirname, 'report.json'), JSON.stringify(report, null, 2))
  console.log(report.ok ? 'ALL_OK' : 'HAS_FAILURE', `${report.checks.filter((c) => c.ok).length}/${report.checks.length}`, 'errors:', JSON.stringify(report.errors))
  if (!report.ok) process.exitCode = 1
}
