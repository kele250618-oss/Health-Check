// 其它角色图表页巡检：
// 1) 学生端 /student、/student/history（真实数据，浅/深色）
// 2) 教师端 /teacher/batches/1/analytics（真实数据被 n<5 抑制；用浏览器内 route 注入虚构聚合夹具渲染 3 图）
// 3) 管理端 /admin/analytics（同上，用虚构聚合夹具让 5 图全部渲染）
// 仅浏览器内拦截 GET 响应，不写数据库、不改后端；夹具来自现有单测 makeData/gbAnalytics。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = 'http://127.0.0.1:5173'
const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/chart-other-roles-20261228')
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})
const checks = []
const record = (ok, msg, detail) => {
  checks.push({ ok: !!ok, msg, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}${detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''}`)
}
const opaque = (bg) => !!bg && (bg.startsWith('rgb(') || /^rgba\([^)]*,\s*1\)$/.test(bg))

async function login(page, name) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.locator('.account', { hasText: name }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((u) => u.pathname !== '/login')
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(400)
}

async function readTooltip(page, sel) {
  return page.evaluate((s) => {
    const canvas = document.querySelector(s)
    if (!canvas) return { exists: false }
    const cr = canvas.getBoundingClientRect()
    const tips = Array.from(canvas.children).filter((el) => {
      if (el.tagName !== 'DIV') return false
      const cs = getComputedStyle(el)
      return (el.textContent || '').trim().length > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0 && el.getBoundingClientRect().width > 0
    })
    const tip = tips[tips.length - 1]
    const canvasInfo = { x: +cr.x.toFixed(1), y: +cr.y.toFixed(1), w: +cr.width.toFixed(1), h: +cr.height.toFixed(1), right: +cr.right.toFixed(1), bottom: +cr.bottom.toFixed(1) }
    if (!tip) return { exists: true, visible: false, canvas: canvasInfo }
    const r = tip.getBoundingClientRect()
    const cs = getComputedStyle(tip)
    return {
      exists: true,
      visible: true,
      text: tip.textContent.trim(),
      rect: { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) },
      canvas: canvasInfo,
      within: r.left >= cr.left - 0.6 && r.top >= cr.top - 0.6 && r.right <= cr.right + 0.6 && r.bottom <= cr.bottom + 0.6,
      style: { backgroundColor: cs.backgroundColor, color: cs.color, opacity: cs.opacity, transitionDuration: cs.transitionDuration, filter: cs.filter, backdropFilter: cs.backdropFilter },
    }
  }, sel)
}

async function bringIntoView(page, sel) {
  await page.locator(sel).scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  await page.evaluate((s) => {
    const r = document.querySelector(s).getBoundingClientRect()
    if (r.bottom > window.innerHeight - 16) window.scrollBy(0, r.bottom - window.innerHeight + 24)
    if (r.top < 16) window.scrollBy(0, r.top - 24)
  }, sel)
  await page.waitForTimeout(350)
}

async function clipOf(page, sel, pad = 8) {
  return page.evaluate(({ s, p }) => {
    const r = document.querySelector(s).getBoundingClientRect()
    const x = Math.max(0, Math.floor(r.x - p))
    const y = Math.max(0, Math.floor(r.y - p))
    const right = Math.min(window.innerWidth, Math.ceil(r.right + p))
    const bottom = Math.min(window.innerHeight, Math.ceil(r.bottom + p))
    return { x, y, width: right - x, height: bottom - y }
  }, { s: sel, p: pad })
}

async function hoverChart(page, sel, orientation) {
  const box = await page.locator(sel).boundingBox()
  const fractions = [0.4, 0.5, 0.6, 0.7, 0.8, 0.88, 0.3, 0.25]
  for (const f of fractions) {
    const x = box.x + box.width * (orientation === 'vertical' ? f : 0.5)
    const y = box.y + box.height * (orientation === 'vertical' ? 0.55 : f)
    await page.mouse.move(x, y)
    await page.waitForTimeout(200)
    const tip = await readTooltip(page, sel)
    if (tip.visible) return { x, y, tip }
  }
  return null
}

async function auditChart(page, { sel, key, orientation, theme, shots, results }) {
  await bringIntoView(page, sel)
  await page.mouse.move(4, 4)
  await page.waitForTimeout(250)
  const clip = await clipOf(page, sel)
  if (shots) await page.screenshot({ path: resolve(OUT, `${key}-${theme}-idle.png`), clip })
  const hit = await hoverChart(page, sel, orientation)
  const entry = { key, theme, clip, hover: hit?.tip || null, hit: hit ? { x: +hit.x.toFixed(1), y: +hit.y.toFixed(1) } : null }
  results[key] = { ...(results[key] || {}), [theme]: entry }
  if (!hit) {
    record(false, `${key}（${theme}）：悬停后 tooltip 可见`)
    return entry
  }
  if (shots) await page.screenshot({ path: resolve(OUT, `${key}-${theme}-hover.png`), clip })
  const tip = hit.tip
  const expectedSurface = theme === 'dark' ? 'rgb(23, 26, 25)' : 'rgb(255, 255, 255)'
  record(opaque(tip.style.backgroundColor) && tip.style.opacity === '1' && tip.style.backgroundColor === expectedSurface,
    `${key}（${theme}）：tooltip 不透明且背景为 ${theme === 'dark' ? '深色' : '浅色'} surface`, { bg: tip.style.backgroundColor, opacity: tip.style.opacity })
  record(tip.style.transitionDuration === '0s' && tip.style.filter === 'none' && tip.style.backdropFilter === 'none',
    `${key}（${theme}）：tooltip 无过渡/无模糊`, { td: tip.style.transitionDuration, filter: tip.style.filter })
  record(tip.within === true, `${key}（${theme}）：tooltip 完整位于图表区域内`, { tip: tip.rect, canvas: tip.canvas })
  return entry
}

// ---------------------------------------------------------------------------
// 虚构夹具（仅用于让被小样本抑制的图表渲染，不写入数据库）
// ---------------------------------------------------------------------------
const gbLevel = { levelsEnabled: true, maxTotal: 120, gradeBands: [{ name: '优秀', minTotal: 90 }, { name: '良好', minTotal: 80 }, { name: '及格', minTotal: 60 }, { name: '不及格', minTotal: 0 }] }
const sample = { totalStudents: 7, exempt: 1, pendingExemption: 0, expected: 6, tested: 6, validPublished: 6, pendingMakeup: 0 }
const metrics = {
  completionRate: { value: 1, numerator: 6, denominator: 6 }, passRate: { value: 0.8333, numerator: 5, denominator: 6 },
  goodRate: { value: 0.5, numerator: 3, denominator: 6 }, excellentRate: { value: 0.3333, numerator: 2, denominator: 6 },
  failRate: { value: 0.1667, numerator: 1, denominator: 6 }, averageTotal: 82.5, note: null,
}
const distributions = {
  grades: [{ name: '优秀', count: 2, ratio: 0.3333 }, { name: '良好', count: 3, ratio: 0.5 }, { name: '及格', count: 1, ratio: 0.1667 }, { name: '不及格', count: 0, ratio: 0 }],
  scoreBands: [
    { name: '0–59.9', count: 0, ratio: 0 }, { name: '60–69.9', count: 1, ratio: 0.1667 }, { name: '70–79.9', count: 1, ratio: 0.1667 },
    { name: '80–89.9', count: 2, ratio: 0.3333 }, { name: '90–99.9', count: 1, ratio: 0.1667 }, { name: '100–109.9', count: 1, ratio: 0.1667 }, { name: '110–120', count: 0, ratio: 0 },
  ],
}
const items = [
  { itemCode: 'run50', itemName: '50 米跑', unit: 's', applicable: 6, n: 6, missing: 0, averagePoints: 82.5, passRate: { value: 0.8333, numerator: 5, denominator: 6 } },
  { itemCode: 'jump', itemName: '立定跳远', unit: 'cm', applicable: 6, n: 6, missing: 0, averagePoints: 88, passRate: { value: 1, numerator: 6, denominator: 6 } },
  { itemCode: 'pullup', itemName: '引体向上', unit: '次', applicable: 6, n: 4, missing: 2, averagePoints: 61, passRate: { value: 0.5, numerator: 2, denominator: 4 } },
  { itemCode: 'vital', itemName: '肺活量', unit: 'ml', applicable: 6, n: 0, missing: 6, averagePoints: null, passRate: null },
]
const ruleSet = { id: 2, code: 'GB_2014', name: '国家学生体质健康标准（2014年修订）', version: 1, demo: false, levelInfo: gbLevel }
const notes = ['统计范围为当前已发布版本；草稿、归档与已替代修订不纳入。']
const adminFixture = {
  generatedAt: '2026-12-28T19:30:00', selectedRuleSetId: 2, selectedTerm: null, selectedClassId: null, dimension: 'CLASS', ruleSet, sample, metrics, distributions, items,
  groups: [
    { groupId: 1, key: '1', label: '2024级 社会体育指导与管理 1 班', subLabel: '2024-2025 · 社会体育指导与管理', sample, passRate: { value: 0.8333, numerator: 5, denominator: 6 }, goodRate: { value: 0.5, numerator: 3, denominator: 6 }, excellentRate: { value: 0.3333, numerator: 2, denominator: 6 }, averageTotal: 82.5, suppressed: false },
    { groupId: 2, key: '2', label: '2024级 社会体育指导与管理 2 班', subLabel: '2024-2025 · 社会体育指导与管理', sample, passRate: { value: 0.6667, numerator: 4, denominator: 6 }, goodRate: { value: 0.3333, numerator: 2, denominator: 6 }, excellentRate: { value: 0.1667, numerator: 1, denominator: 6 }, averageTotal: 78.2, suppressed: false },
  ],
  ruleSetCoverage: [
    { id: 2, code: 'GB_2014', name: '国家学生体质健康标准（2014年修订）', version: 1, enabled: true, demo: false, levelsEnabled: true, batchCount: 2, classCount: 2, validPublished: 6 },
    { id: 1, code: 'DEMO_2024', name: '演示规则（程序联调模拟数据）', version: 1, enabled: true, demo: true, levelsEnabled: false, batchCount: 1, classCount: 1, validPublished: 4 },
  ],
  dataQuality: { students: 7, missingSex: 0, missingGrade: 1 },
  modelQuality: { reportsCompleted: 4, reportsFallback: 2, reportsPending: 0, reportsSuperseded: 1, aiCalls: 5, aiFallbacks: 2, aiConflicts: 1 },
  classes: [{ id: 1, label: '2024级 社会体育指导与管理 1 班 · 2024-2025' }],
  ruleSets: [{ id: 2, label: '国家学生体质健康标准（2014年修订） · GB_2014 v1' }],
  terms: ['2026-2027 学年第一学期'], suppressed: false, suppressionReason: null, notes,
}
const teacherFixture = {
  scope: { role: 'TEACHER', classId: 1, className: '25计科专本7班', batchId: 1, batchName: '2026 秋季体测', term: '2026-2027-1' },
  ruleSet, generatedAt: '2026-12-28T19:30:00', sample, metrics, distributions, items, suppressed: false, suppressionReason: null,
  dataQuality: { students: 7, missingSex: 0, missingGrade: 1 }, notes,
}

const results = { charts: {}, states: {} }

// ---------------------------------------------------------------------------
// A) 学生端（真实数据）
// ---------------------------------------------------------------------------
for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('401')) errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))
  await login(page, 'student_a')
  if (theme === 'dark') {
    await page.locator('.topbar__theme').click()
    await page.waitForTimeout(400)
  }
  await page.goto(`${BASE}/student`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  const itemSel = '.echart__canvas[aria-label="各评分项目得分条形图"]'
  if (await page.locator(itemSel).count()) {
    await auditChart(page, { sel: itemSel, key: 'student-item', orientation: 'horizontal', theme, shots: true, results: results.charts })
  } else record(false, `学生端 /student（${theme}）未找到单项得分图`)

  await page.goto(`${BASE}/student/history`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  const trendSel = '.echart__canvas[aria-label="可比批次体测总分趋势折线图"]'
  const trendTab = page.getByRole('tab', { name: '可比趋势' })
  if (await trendTab.count()) {
    await trendTab.click()
    await page.waitForTimeout(900)
  }
  if (await page.locator(trendSel).isVisible()) {
    await auditChart(page, { sel: trendSel, key: 'student-trend', orientation: 'line', theme, shots: theme === 'light', results: results.charts })
  } else {
    results.states[`student-trend-${theme}`] = 'hidden'
    console.log(`INFO 学生端趋势图（${theme}）未显示（数据不足）`)
  }
  record(errors.length === 0, `学生端（${theme}）控制台无错误`, errors)
  await ctx.close()
}

// ---------------------------------------------------------------------------
// B) 教师端：真实数据（应被小样本抑制）+ 夹具渲染（3 图）
// ---------------------------------------------------------------------------
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('401')) errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))
  await login(page, 'teacher1')
  await page.goto(`${BASE}/teacher/batches/1/analytics`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  const realCharts = await page.locator('.echart__canvas').count()
  const realBody = await page.locator('body').innerText()
  results.states.teacherReal = { chartCount: realCharts, mentionsSuppression: realBody.includes('样本不足') || realBody.includes('已抑制') || realBody.includes('不足 5 人') }
  record(realCharts === 0, '教师端批次分析（真实演示库 n<5）：未渲染图表（与修复前一致，非故障）', { chartCount: realCharts })
  record(errors.length === 0, '教师端批次分析（真实数据）控制台无错误', errors)
  await ctx.close()
}

for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('401')) errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.route('**/api/v1/analytics/teacher/batches/1*', async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(teacherFixture) })
  })
  await login(page, 'teacher1')
  if (theme === 'dark') {
    await page.locator('.topbar__theme').click()
    await page.waitForTimeout(400)
  }
  await page.goto(`${BASE}/teacher/batches/1/analytics`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  const chartSelList = [
    ['.echart__canvas[aria-label="等级构成条形图"]', 'teacher-grade', 'vertical'],
    ['.echart__canvas[aria-label="总分数段分布条形图"]', 'teacher-band', 'vertical'],
    ['.echart__canvas[aria-label="各单项得分达到 60 分比例条形图"]', 'teacher-item', 'horizontal'],
  ]
  const rendered = await page.locator('.echart__canvas').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
  results.states[`teacherMock-${theme}`] = rendered
  record(rendered.length === 3, `教师端（${theme}，夹具数据）渲染 3 个图表`, rendered)
  for (const [sel, key, orient] of chartSelList) {
    if ((await page.locator(sel).count()) === 0) { record(false, `教师端 ${key}（${theme}）未渲染`); continue }
    await auditChart(page, { sel, key, orientation: orient, theme, shots: true, results: results.charts })
  }
  record(errors.length === 0, `教师端（${theme}，夹具数据）控制台无错误`, errors)
  await ctx.close()
}

// ---------------------------------------------------------------------------
// C) 管理端：夹具渲染 5 图（真实 n<5 时仅覆盖图渲染，上一轮已验）
// ---------------------------------------------------------------------------
for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('401')) errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.route('**/api/v1/analytics/admin/overview*', async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(adminFixture) })
  })
  await login(page, 'admin')
  if (theme === 'dark') {
    await page.locator('.topbar__theme').click()
    await page.waitForTimeout(400)
  }
  await page.goto(`${BASE}/admin/analytics`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  const chartSelList = [
    ['.echart__canvas[aria-label="全校等级构成条形图"]', 'admin-grade', 'vertical'],
    ['.echart__canvas[aria-label="全校总分数段分布条形图"]', 'admin-band', 'vertical'],
    ['.echart__canvas[aria-label="各单项得分达到 60 分比例条形图"]', 'admin-item', 'horizontal'],
    ['.echart__canvas[aria-label="各分组及格率条形图"]', 'admin-group', 'horizontal'],
    ['.echart__canvas[aria-label="规则版本覆盖条形图"]', 'admin-coverage', 'horizontal'],
  ]
  const rendered = await page.locator('.echart__canvas').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
  results.states[`adminMock-${theme}`] = rendered
  record(rendered.length === 5, `管理端（${theme}，夹具数据）渲染 5 个图表`, rendered)
  for (const [sel, key, orient] of chartSelList) {
    if ((await page.locator(sel).count()) === 0) { record(false, `管理端 ${key}（${theme}）未渲染`); continue }
    await auditChart(page, { sel, key, orientation: orient, theme, shots: true, results: results.charts })
  }
  record(errors.length === 0, `管理端（${theme}，夹具数据）控制台无错误`, errors)
  await ctx.close()
}

writeFileSync(resolve(OUT, 'results.json'), JSON.stringify({ checks, data: results }, null, 2), 'utf-8')
await browser.close()
const failed = checks.filter((c) => !c.ok)
console.log(`\nSUMMARY total=${checks.length} pass=${checks.length - failed.length} fail=${failed.length}`)
process.exit(failed.length ? 1 : 0)
