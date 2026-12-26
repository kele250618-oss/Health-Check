/**
 * FR-06 统计分析浏览器端到端验收（无头 Edge / Chromium）
 *
 * 前置条件（隔离测试库，勿与 AnalyticsIntegrationTest 并行）：
 *   1) 先运行 `AnalyticsIntegrationTest` 重建 health_check_test 并写入合成夹具：
 *      班级 1（teacher1 已授权）：批次 1/4 为 5 名有效样本（DEMO 未配置等级），批次 3 为 4 名有效样本 + 1 名免测（小样本抑制）；
 *      班级 2 未授权给 teacher1。
 *   2) 后端连接 health_check_test 启动（默认 http://127.0.0.1:18090）：
 *      DB_URL=jdbc:mysql://127.0.0.1:3307/health_check_test SERVER_PORT=18090
 *   3) 前端构建产物在 5173 预览并代理至 18090（VITE_PROXY_TARGET=http://127.0.0.1:18090），
 *      与后端 CORS 白名单 origin 一致。
 *
 * 运行：
 *   cd tests/e2e && node analytics_flow.mjs
 * 环境变量：HC_FRONTEND（默认 http://127.0.0.1:5173）、EDGE_PATH
 * 证据输出：docs/evidence/analytics/
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const BASE = process.env.HC_FRONTEND || 'http://127.0.0.1:5173'
const OUT = path.join(ROOT, 'docs', 'evidence', 'analytics')
fs.mkdirSync(OUT, { recursive: true })

const browserCandidates = [
  process.env.EDGE_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].filter(Boolean)
const executablePath = browserCandidates.find((p) => fs.existsSync(p))
if (!executablePath) {
  throw new Error('未找到 Edge / Chrome，可通过 EDGE_PATH 环境变量指定浏览器路径')
}

const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] })
const passed = []
const allIssues = []

function ok(condition, message) {
  if (!condition) throw new Error('断言失败：' + message)
}
function step(name) {
  console.log('\n▶ ' + name)
}
function pass(name) {
  passed.push(name)
  console.log('  ✓ ' + name)
}

async function newPage(viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport, acceptDownloads: true })
  const page = await context.newPage()
  const issues = []
  page.on('pageerror', (err) => issues.push('pageerror: ' + err.message))
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const text = msg.text()
    if (text.includes('401') || text.includes('403') || text.includes('409') || text.includes('422')) return
    issues.push('console: ' + text)
  })
  return { context, page, issues }
}

async function shot(page, filename, fullPage = true) {
  await page.evaluate(() => {
    window.scrollTo(0, 0)
    const style = document.createElement('style')
    style.id = 'hc-e2e-shot-style'
    style.textContent = [
      '*{animation:none!important;transition:none!important;scroll-behavior:auto!important}',
      '.topbar{position:static!important}',
      '.el-message{display:none!important}',
    ].join('\n')
    document.head.appendChild(style)
  })
  await page.waitForTimeout(150)
  await page.screenshot({ path: path.join(OUT, filename), fullPage })
  await page.evaluate(() => document.getElementById('hc-e2e-shot-style')?.remove())
}

async function goto(page, pathname) {
  await page.goto(BASE + pathname, { waitUntil: 'networkidle' })
  await page.waitForTimeout(700)
}

async function loginUI(page, loginName, landing) {
  await page.goto(BASE + '/login', { waitUntil: 'networkidle' })
  const card = page.locator('.account', { hasText: loginName }).first()
  if ((await card.count()) > 0) {
    await card.click()
  } else {
    await page.locator('input[autocomplete="username"]').fill(loginName)
    await page.locator('input[autocomplete="current-password"]').fill('Demo@1234')
  }
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname.startsWith(landing), { timeout: 15000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(700)
}

async function downloadByClick(page, trigger, filename) {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 20000 }),
    trigger(),
  ])
  const target = path.join(OUT, filename)
  await download.saveAs(target)
  return { target, suggested: download.suggestedFilename() }
}

async function expectNoHorizontalOverflow(page, label) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    innerWidth: window.innerWidth,
  }))
  ok(scrollWidth <= innerWidth + 1, `${label} 无横向溢出（scrollWidth=${scrollWidth}, innerWidth=${innerWidth}）`)
}

const forbiddenPersonal = ['student_a', 'student_b', 'student_c', 'student_d', '学生甲', '学生乙', '学生丙', '学生丁']

try {
  // ---------------- 教师端 ----------------
  const teacher = await newPage()
  const tp = teacher.page

  step('1. 教师端批次分析（授权、5 名有效样本）：KPI/治理信息/无个人明细')
  {
    await loginUI(tp, 'teacher1', '/teacher')
    await goto(tp, '/teacher/batches/1/analytics')
    await tp.locator('.kpi-grid').waitFor({ state: 'visible', timeout: 20000 })
    const body = await tp.locator('body').innerText()
    ok(body.includes('2026 年秋季学期模拟体测'), '页面标题展示当前授权批次名称')
    ok(body.includes('有效样本 n') && body.includes('平均总分') && body.includes('完成率 100.0%'), '展示有效样本、平均总分与完成率 KPI')
    ok(body.includes('未设置性别 3 人') && body.includes('未设置年级 5 人'), '数据质量单列未设置性别/年级人数，不强行推断')
    for (const name of forbiddenPersonal) ok(!body.includes(name), '教师分析页不返回学生姓名/账号：' + name)
    ok((await tp.locator('button', { hasText: '导出 CSV' }).first().isDisabled()) === false, '非小样本时“导出 CSV”可用')
    await shot(tp, 'fr06-teacher-batch-analytics.png')
    pass('教师端批次分析 KPI、数据质量与授权范围渲染正常')
  }

  step('2. 教师端导出 CSV 与逐图 PNG（真实下载与文件名）')
  {
    const csv = await downloadByClick(tp, () => tp.locator('button', { hasText: '导出 CSV' }).first().click(), 'fr06-teacher-analytics.csv')
    ok(csv.suggested.endsWith('.csv'), 'CSV 导出文件名以 .csv 结尾，实际：' + csv.suggested)
    const csvText = fs.readFileSync(csv.target, 'utf8')
    ok(csvText.includes('导出时间') && csvText.includes('批次') && csvText.includes('2026 年秋季学期模拟体测'), 'CSV 包含导出时间、当前批次与范围')
    ok(csvText.includes('小样本规则') && csvText.includes('有效已发布样本不足 5 人'), 'CSV 包含小样本口径说明')
    for (const name of forbiddenPersonal) ok(!csvText.includes(name), 'CSV 不包含学生个人姓名/账号：' + name)

    const png = await downloadByClick(tp, () => tp.locator('.echart__toggle', { hasText: '导出 PNG' }).first().click(), 'fr06-teacher-chart.png')
    ok(png.suggested.endsWith('.png'), 'PNG 导出文件名以 .png 结尾，实际：' + png.suggested)
    const pngBuf = fs.readFileSync(png.target)
    ok(pngBuf.length > 5000 && pngBuf[0] === 0x89 && pngBuf[1] === 0x50, 'PNG 为有效图片且包含图表内容，大小：' + pngBuf.length)
    pass('教师端 CSV 与图表 PNG 下载可用且不含个人明细')
  }

  step('3. 教师端小样本批次（n=4 < 5）：整块隐藏指标与图表，导出禁用')
  {
    await goto(tp, '/teacher/batches/3/analytics')
    await tp.getByText('样本不足，已隐藏').first().waitFor({ state: 'visible', timeout: 20000 })
    const body = await tp.locator('body').innerText()
    ok(body.includes('有效已发布样本不足 5 人'), '小样本提示说明有效样本不足 5 人及隐藏原因')
    ok((await tp.locator('.kpi-grid').count()) === 0, '小样本时 KPI 区整块隐藏')
    ok((await tp.locator('.echart__toggle').count()) === 0, '小样本时不渲染图表与 PNG 导出入口')
    ok(await tp.locator('button', { hasText: '导出 CSV' }).first().isDisabled(), '小样本时“导出 CSV”按钮禁用')
    await shot(tp, 'fr06-teacher-small-sample.png')
    pass('教师端小样本抑制态正确（n=4）')
  }

  step('4. 教师端未授权批次：后端 403，页面错误态且不泄露数据')
  {
    await goto(tp, '/teacher/batches/2/analytics')
    await tp.getByText('班级分析数据加载失败').first().waitFor({ state: 'visible', timeout: 20000 })
    const body = await tp.locator('body').innerText()
    ok(body.includes('您未被授权访问该班级'), '未授权批次提示“您未被授权访问该班级”')
    ok((await tp.locator('.kpi-grid').count()) === 0 && (await tp.locator('.echart__toggle').count()) === 0, '未授权时不渲染任何指标与图表')
    ok(await tp.locator('button', { hasText: '导出 CSV' }).first().isDisabled(), '未授权时导出按钮禁用')
    pass('教师端未授权批次 403 门控与错误态正常')
  }

  step('5. 教师端 390px 视口：无横向溢出')
  {
    await tp.setViewportSize({ width: 390, height: 844 })
    await goto(tp, '/teacher/batches/1/analytics')
    await tp.locator('.kpi-grid').waitFor({ state: 'visible', timeout: 20000 })
    await expectNoHorizontalOverflow(tp, '教师端批次分析 390px')
    await shot(tp, 'fr06-teacher-analytics-390.png')
    await tp.setViewportSize({ width: 1440, height: 1000 })
    pass('教师端 390px 视口无横向溢出')
  }

  // ---------------- 管理员端 ----------------
  const admin = await newPage()
  const ap = admin.page

  step('6. 管理员端全局分析：KPI/治理信息/无个人明细')
  {
    await loginUI(ap, 'admin', '/admin')
    await goto(ap, '/admin/analytics')
    await ap.locator('.kpi-grid').waitFor({ state: 'visible', timeout: 20000 })
    const body = await ap.locator('body').innerText()
    ok(body.includes('全校体测数据治理与群体分析') && body.includes('当前范围'), '管理员全局分析页加载筛选区与标题')
    ok(body.includes('有效样本 n') && body.includes('规则版本覆盖') && body.includes('模型与报告质量') && body.includes('数据质量'), '展示 KPI 与规则版本覆盖/模型与报告质量/数据质量治理信息')
    for (const name of forbiddenPersonal) ok(!body.includes(name), '管理员分析页不返回学生姓名/账号：' + name)
    ok((await ap.locator('button', { hasText: '导出 CSV' }).first().isDisabled()) === false, '非小样本时“导出 CSV”可用')
    await shot(ap, 'fr06-admin-analytics.png')
    pass('管理员端全局统计分析渲染正常且仅含聚合信息')
  }

  step('7. 管理员端筛选重载：切换聚合维度触发接口重新汇总')
  {
    const before = await ap.locator('.analytics-toolbar__summary').innerText()
    ok(before.includes('按班级'), '初始聚合维度为按班级')
    const dimSelect = ap.locator('.analytics-toolbar__field', { hasText: '聚合维度' }).locator('.el-select__wrapper').first()
    const [response] = await Promise.all([
      ap.waitForResponse((r) => r.url().includes('/api/v1/analytics/admin') && r.request().method() === 'GET', { timeout: 20000 }),
      (async () => {
        await dimSelect.click()
        await ap.locator('.el-select-dropdown:visible .el-select-dropdown__item', { hasText: '按专业' }).first().click()
      })(),
    ])
    ok(response.ok(), '切换聚合维度后汇总接口返回 200')
    await ap.waitForTimeout(600)
    const after = await ap.locator('.analytics-toolbar__summary').innerText()
    ok(after.includes('按专业'), '筛选摘要更新为“按专业”，实际：' + after.replace(/\s+/g, ' '))
    ok((await ap.locator('.kpi-grid').count()) > 0, '重新汇总后 KPI 仍正常展示')
    await dimSelect.click()
    await ap.locator('.el-select-dropdown:visible .el-select-dropdown__item', { hasText: '按班级' }).first().click()
    await ap.waitForTimeout(600)
    pass('管理员端聚合维度切换触发筛选重载')
  }

  step('8. 管理员端导出 CSV 与逐图 PNG（真实下载）')
  {
    const csv = await downloadByClick(ap, () => ap.locator('button', { hasText: '导出 CSV' }).first().click(), 'fr06-admin-analytics.csv')
    ok(csv.suggested.endsWith('.csv'), '管理员 CSV 文件名以 .csv 结尾，实际：' + csv.suggested)
    const csvText = fs.readFileSync(csv.target, 'utf8')
    ok(csvText.includes('导出时间') && csvText.includes('小样本规则') && csvText.includes('规则版本'), '管理员 CSV 包含导出时间、规则版本与小样本规则')
    for (const name of forbiddenPersonal) ok(!csvText.includes(name), '管理员 CSV 不包含学生个人姓名/账号：' + name)

    const png = await downloadByClick(ap, () => ap.locator('.echart__toggle', { hasText: '导出 PNG' }).first().click(), 'fr06-admin-chart.png')
    ok(png.suggested.endsWith('.png'), '管理员 PNG 文件名以 .png 结尾，实际：' + png.suggested)
    const pngBuf = fs.readFileSync(png.target)
    ok(pngBuf.length > 5000 && pngBuf[0] === 0x89 && pngBuf[1] === 0x50, '管理员导出 PNG 为有效图片，大小：' + pngBuf.length)
    pass('管理员端 CSV 与图表 PNG 下载可用且不含个人明细')
  }

  step('9. 管理员端 390px 视口：无横向溢出')
  {
    await ap.setViewportSize({ width: 390, height: 844 })
    await goto(ap, '/admin/analytics')
    await ap.locator('.kpi-grid').waitFor({ state: 'visible', timeout: 20000 })
    await expectNoHorizontalOverflow(ap, '管理员端统计分析 390px')
    await shot(ap, 'fr06-admin-analytics-390.png')
    await ap.setViewportSize({ width: 1440, height: 1000 })
    pass('管理员端 390px 视口无横向溢出')
  }

  for (const [label, issues] of [['教师端', teacher.issues], ['管理员端', admin.issues]]) {
    const real = issues.filter((x) => !x.includes('net::ERR_ABORTED'))
    allIssues.push(...real.map((x) => `[${label}] ${x}`))
  }
  ok(allIssues.length === 0, '浏览器无未预期控制台错误或页面异常：' + allIssues.join(' | '))
  pass('所有页面无未预期的控制台错误或页面异常')

  await teacher.context.close()
  await admin.context.close()
  console.log(`\n全部通过 ${passed.length}/${passed.length} 项：`)
  passed.forEach((item, index) => console.log(`  ${index + 1}. ${item}`))
  console.log('证据已输出至 docs/evidence/analytics/')
} catch (err) {
  console.error('\n✗ E2E 失败：' + (err?.message || err))
  process.exitCode = 1
} finally {
  await browser.close()
}