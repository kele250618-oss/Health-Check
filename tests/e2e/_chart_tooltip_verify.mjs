// 图表 tooltip / 悬停带修复验证（1440 宽，浅色 + 深色）
// 用法：node tests/e2e/_chart_tooltip_verify.mjs
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = 'http://127.0.0.1:5173'
const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/chart-tooltip-20261228')
mkdirSync(OUT, { recursive: true })

const COVERAGE = '.echart__canvas[aria-label="规则版本覆盖条形图"]'
const STUDENT_ITEM = '.echart__canvas[aria-label="各评分项目得分条形图"]'
const STUDENT_TREND = '.echart__canvas[aria-label="可比批次体测总分趋势折线图"]'

const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})

const checks = []
const data = {}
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
      const t = (el.textContent || '').trim()
      return t.length > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0 && el.getBoundingClientRect().width > 0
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
      style: {
        backgroundColor: cs.backgroundColor,
        color: cs.color,
        opacity: cs.opacity,
        transitionDuration: cs.transitionDuration,
        filter: cs.filter,
        backdropFilter: cs.backdropFilter,
        boxShadow: cs.boxShadow,
      },
    }
  }, sel)
}

async function moveTo(page, sel, fx, fy, wait = 180) {
  const box = await page.locator(sel).boundingBox()
  await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy)
  await page.waitForTimeout(wait)
  return readTooltip(page, sel)
}

async function captureClip(page, sel, name, pad = 8) {
  const clip = await page.evaluate(({ s, p }) => {
    const el = document.querySelector(s)
    const r = el.getBoundingClientRect()
    const x = Math.max(0, Math.floor(r.x - p))
    const y = Math.max(0, Math.floor(r.y - p))
    const right = Math.min(window.innerWidth, Math.ceil(r.right + p))
    const bottom = Math.min(window.innerHeight, Math.ceil(r.bottom + p))
    return { x, y, width: right - x, height: bottom - y }
  }, { s: sel, p: pad })
  await page.screenshot({ path: resolve(OUT, `${name}.png`), clip })
  return clip
}

async function bringChartIntoView(page, sel) {
  await page.locator(sel).scrollIntoViewIfNeeded()
  await page.waitForTimeout(350)
  // 保证图表完整落在视口内（留出上下余量）
  await page.evaluate((s) => {
    const r = document.querySelector(s).getBoundingClientRect()
    if (r.bottom > window.innerHeight - 16) window.scrollBy(0, r.bottom - window.innerHeight + 24)
    if (r.top < 16) window.scrollBy(0, r.top - 24)
  }, sel)
  await page.waitForTimeout(350)
}

function assertTooltip(label, tip, expectedSurface) {
  record(tip.visible === true, `${label}：悬停后 tooltip 可见`, tip.text?.slice(0, 80))
  if (!tip.visible) return
  record(opaque(tip.style.backgroundColor) && tip.style.opacity === '1', `${label}：tooltip 背景不透明且无半透明发虚`, { bg: tip.style.backgroundColor, opacity: tip.style.opacity })
  if (expectedSurface) record(tip.style.backgroundColor === expectedSurface, `${label}：tooltip 背景为主题 surface（${expectedSurface}）`, tip.style.backgroundColor)
  record(tip.style.transitionDuration === '0s', `${label}：tooltip 过渡时长为 0（无淡入发虚）`, tip.style.transitionDuration)
  record(tip.style.filter === 'none' && tip.style.backdropFilter === 'none', `${label}：tooltip 无 blur/filter/毛玻璃`, { filter: tip.style.filter, backdropFilter: tip.style.backdropFilter })
  record(tip.within === true, `${label}：tooltip 完整位于图表区域内不被裁切`, { tip: tip.rect, canvas: tip.canvas })
}

const results = {}

// ---------------------------------------------------------------------------
// 1) 管理端 /admin/analytics（浅色 + 深色）
// ---------------------------------------------------------------------------
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('401')) errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))
  await login(page, 'admin')
  await page.goto(`${BASE}/admin/analytics`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  const charts = await page.locator('.echart__canvas').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
  results.adminCharts = charts
  record(charts.includes('规则版本覆盖条形图'), '/admin/analytics 渲染规则版本覆盖条形图（其余图表因当前演示库 n<5 被小样本抑制）', charts)

  await bringChartIntoView(page, COVERAGE)
  const idleClipLight = await captureClip(page, COVERAGE, 'after-coverage-idle-light')

  // 依次悬停不同条形：寻找两个不同 tooltip 文本的行
  const hoverPoints = []
  for (const fy of [0.4, 0.5, 0.6, 0.7, 0.8, 0.88]) {
    const tip = await moveTo(page, COVERAGE, 0.5, fy, 220)
    if (tip.visible) hoverPoints.push({ fx: 0.5, fy, text: tip.text, tip })
  }
  const distinct = []
  for (const p of hoverPoints) if (!distinct.some((d) => d.text === p.text)) distinct.push(p)
  results.coverageHoverPoints = hoverPoints.map((p) => ({ fx: p.fx, fy: p.fy, text: p.text }))
  record(distinct.length >= 2, '规则版本覆盖：可悬停到至少两个不同条形并切换 tooltip 内容', distinct.map((d) => ({ fy: d.fy, text: d.text.slice(0, 50) })))

  const first = distinct[0]
  if (first) {
    const tip = await moveTo(page, COVERAGE, first.fx, first.fy, 220)
    results.coverageLight = tip
    assertTooltip('规则版本覆盖（浅色）', tip, 'rgb(255, 255, 255)')
    await captureClip(page, COVERAGE, 'after-coverage-hover-light')
  }
  if (distinct[1]) {
    const tip2 = await moveTo(page, COVERAGE, distinct[1].fx, distinct[1].fy, 220)
    record(tip2.visible && tip2.text !== first?.text, '规则版本覆盖：移入另一条形后 tooltip 内容切换', tip2.text?.slice(0, 60))
    record(tip2.visible && opaque(tip2.style.backgroundColor) && tip2.within, '规则版本覆盖：另一条形 tooltip 同样不透明且不越界')
    await captureClip(page, COVERAGE, 'after-coverage-hover2-light')
  }

  // 空白区域 / 顶部留白：不显示 tooltip，移出后隐藏
  const topTip = await moveTo(page, COVERAGE, 0.08, 0.02, 220)
  record(topTip.visible === false, '规则版本覆盖：移入绘图区顶部空白处不出现 tooltip', topTip.text || 'hidden')
  await page.mouse.move(1000, 200)
  await page.waitForTimeout(200)
  const awayTip = await readTooltip(page, COVERAGE)
  record(awayTip.visible === false, '规则版本覆盖：鼠标移出图表后 tooltip 隐藏', awayTip.text || 'hidden')
  await captureClip(page, COVERAGE, 'after-coverage-away-light')

  // 深色主题
  await page.locator('.topbar__theme').click()
  await page.waitForTimeout(650)
  record(await page.evaluate(() => document.documentElement.classList.contains('dark')), '已切换到深色主题')
  await bringChartIntoView(page, COVERAGE)
  const idleClipDark = await captureClip(page, COVERAGE, 'after-coverage-idle-dark')
  let darkTip = null
  for (const fy of [0.4, 0.5, 0.6, 0.7, 0.8, 0.88]) {
    const tip = await moveTo(page, COVERAGE, 0.5, fy, 220)
    if (tip.visible) { darkTip = { fy, tip }; break }
  }
  results.coverageDark = darkTip?.tip
  if (darkTip) {
    assertTooltip('规则版本覆盖（深色）', darkTip.tip, 'rgb(23, 26, 25)')
    await captureClip(page, COVERAGE, 'after-coverage-hover-dark')
  } else {
    record(false, '规则版本覆盖（深色）：悬停后 tooltip 可见')
  }
  results.adminErrors = errors
  record(errors.length === 0, '管理端 /admin/analytics 控制台无错误', errors)
  results.coverageClips = { idleClipLight, idleClipDark }
  results.coverageHoverRectLight = results.coverageLight?.rect
  results.coverageHoverRectDark = darkTip?.tip?.rect
  await ctx.close()
}

// ---------------------------------------------------------------------------
// 2) 学生端 /student（shadow 类型条形图）+ /student/history（折线图）
// ---------------------------------------------------------------------------
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('401')) errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))
  await login(page, 'student_a')
  await page.goto(`${BASE}/student`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1000)
  const studentCharts = await page.locator('.echart__canvas').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
  results.studentCharts = studentCharts
  if (studentCharts.includes('各评分项目得分条形图')) {
    await bringChartIntoView(page, STUDENT_ITEM)
    await captureClip(page, STUDENT_ITEM, 'after-student-item-idle')
    let hit = null
    for (const fy of [0.35, 0.5, 0.65, 0.8]) {
      const tip = await moveTo(page, STUDENT_ITEM, 0.5, fy, 220)
      if (tip.visible) { hit = { fy, tip }; break }
    }
    results.studentItem = hit?.tip
    if (hit) {
      assertTooltip('学生端单项得分条形图（shadow 悬停带）', hit.tip, 'rgb(255, 255, 255)')
      await captureClip(page, STUDENT_ITEM, 'after-student-item-hover')
    } else {
      record(false, '学生端单项得分条形图：悬停后 tooltip 可见')
    }
  } else {
    record(false, '学生端 /student 未找到单项得分条形图')
  }

  await page.goto(`${BASE}/student/history`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1000)
  const trendCharts = await page.locator('.echart__canvas').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
  results.trendCharts = trendCharts
  if (trendCharts.includes('可比批次体测总分趋势折线图')) {
    const trendCanvas = page.locator(STUDENT_TREND)
    if (!(await trendCanvas.isVisible())) {
      const trendTab = page.getByRole('tab', { name: '可比趋势' })
      if ((await trendTab.count()) > 0) {
        await trendTab.click()
        await page.waitForTimeout(1000)
      }
    }
    if (await trendCanvas.isVisible()) {
      await bringChartIntoView(page, STUDENT_TREND)
      let hit = null
      for (const fx of [0.3, 0.5, 0.7, 0.85]) {
        const tip = await moveTo(page, STUDENT_TREND, fx, 0.5, 220)
        if (tip.visible) { hit = { fx, tip }; break }
      }
      results.studentTrend = hit?.tip
      if (hit) assertTooltip('学生端历史趋势折线图', hit.tip, 'rgb(255, 255, 255)')
      else record(false, '学生端历史趋势折线图：悬停后 tooltip 可见')
      await captureClip(page, STUDENT_TREND, 'after-student-trend')
    } else {
      console.log('INFO 学生端历史趋势图位于隐藏页签或数据不足，未纳入本轮浏览器实测')
      results.studentTrend = { skipped: true }
    }
  } else {
    results.trendCharts = trendCharts
    console.log('INFO 学生端历史趋势图未渲染（可能仅 1 条可比记录或数据为空）')
  }
  results.studentErrors = errors
  record(errors.length === 0, '学生端图表页控制台无错误', errors)
  await ctx.close()
}

writeFileSync(resolve(OUT, 'results.json'), JSON.stringify({ checks, data: results }, null, 2), 'utf-8')
await browser.close()
const failed = checks.filter((c) => !c.ok)
console.log(`\nSUMMARY total=${checks.length} pass=${checks.length - failed.length} fail=${failed.length}`)
process.exit(failed.length ? 1 : 0)
