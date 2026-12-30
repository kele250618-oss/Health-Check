// 学生首页「成绩总览」两列布局验收：深绿总分卡自然高度、底部不留空白、右下数据表贡献分完整可见
// 真实 5173 + 18080；Edge headless；1920/1440/1280/390；另含 8 项明细压力场景与正式等级（GB）场景（仅 route mock 明细/等级）。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs/evidence/score-overview-fix-20261230')
mkdirSync(OUT, { recursive: true })
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { ranAt: new Date().toISOString(), env: { base: BASE, edge: EDGE, account: 'student_a' }, scenarios: {}, errors: [] }

async function newPage(viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push('PAGE: ' + String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('favicon') && !m.text().includes('401')) errs.push('CONSOLE: ' + m.text().slice(0, 160))
  })
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.account', { timeout: 15000 })
  await page.locator('.account', { hasText: 'student_a' }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((u) => u.pathname !== '/login', { timeout: 20000 })
  await page.waitForLoadState('networkidle')
  return { ctx, page, errs }
}

const measure = (page) => page.evaluate(() => {
  const q = (s) => document.querySelector(s)
  const rr = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), right: +b.right.toFixed(1), bottom: +b.bottom.toFixed(1) } }
  const grid = q('.hero-grid'), hero = q('.hero-card'), chart = q('.chart-card'), foot = q('.hero-card__foot'), level = q('.hero-card__level'), actions = q('.hero-card__actions')
  const heroCS = hero ? getComputedStyle(hero) : null
  const padBottom = heroCS ? parseFloat(heroCS.paddingBottom) : 0
  const footB = foot ? foot.getBoundingClientRect() : null
  const heroB = hero ? hero.getBoundingClientRect() : null
  const actionsB = actions ? actions.getBoundingClientRect() : null
  const wraps = [...document.querySelectorAll('.echart__table-wrap')].filter((el) => {
    const b = el.getBoundingClientRect()
    return b.width > 0 && b.height > 0 && getComputedStyle(el).display !== 'none'
  })
  const wrap = wraps[0] || null
  const table = wrap ? wrap.querySelector('.echart__table') : null
  const drawer = q('.el-drawer')
  const ths = table ? [...table.querySelectorAll('th')] : []
  const contribTh = ths.find((th) => th.innerText.trim() === '贡献分') || null
  const contribTd = table ? [...table.querySelectorAll('tbody tr:first-child td')].pop() || null : null
  const wrapB = wrap ? wrap.getBoundingClientRect() : null
  const cells = table ? [...table.querySelectorAll('th, td')] : []
  return {
    overflowPage: document.documentElement.scrollWidth > innerWidth + 1,
    grid: rr(grid), gridAlign: grid ? getComputedStyle(grid).alignItems : null,
    hero: rr(hero), chart: rr(chart),
    heroFoot: rr(foot), heroLevel: rr(level), heroScore: rr(q('.hero-card__score')), heroMeta: rr(q('.hero-card__meta')),
    footGapToBottom: heroB && footB ? +(heroB.bottom - footB.bottom).toFixed(1) : null,
    voidBeyondPadding: heroB && footB ? +(heroB.bottom - footB.bottom - padBottom).toFixed(1) : null,
    heroMinusChart: hero && chart ? +(hero.getBoundingClientRect().height - chart.getBoundingClientRect().height).toFixed(1) : null,
    levelText: level ? level.innerText.replace(/\s+/g, ' ').trim() : null,
    levelSegments: level ? level.querySelectorAll('.hero-card__level-seg').length : 0,
    levelMarkerLeft: level ? (level.querySelector('.hero-card__level-marker')?.getAttribute('style') || '') : '',
    actionsInsideHero: !!(heroB && actionsB && actionsB.right <= heroB.right + 0.5 && actionsB.bottom <= heroB.bottom + 0.5),
    actionsBottomGap: heroB && actionsB ? +(heroB.bottom - actionsB.bottom).toFixed(1) : null,
    chartTableOpen: !!wrap && getComputedStyle(wrap).display !== 'none',
    tableHost: wrap && wrap.closest('.el-drawer') ? 'drawer' : 'inline',
    drawer: drawer ? rr(drawer) : null,
    chartTable: wrap && table && wrapB ? {
      wrap: { x: +wrapB.x.toFixed(1), w: +wrapB.width.toFixed(1), right: +wrapB.right.toFixed(1), scrollW: wrap.scrollWidth, clientW: wrap.clientWidth },
      tableW: +table.getBoundingClientRect().width.toFixed(1),
      columns: ths.map((th) => th.innerText.trim()),
      contributionHeader: contribTh ? { ...rr(contribTh), fullyVisible: contribTh.getBoundingClientRect().right <= wrapB.right + 0.5 && contribTh.getBoundingClientRect().left >= wrapB.x - 0.5 } : null,
      contributionCell: contribTd ? { text: contribTd.innerText.trim(), ...rr(contribTd), fullyVisible: contribTd.getBoundingClientRect().right <= wrapB.right + 0.5 } : null,
      outOfBoxCells: cells.filter((c) => { const b = c.getBoundingClientRect(); return b.width > 0 && (b.right > wrapB.right + 1 || b.left < wrapB.x - 1) }).map((c) => c.innerText.trim().slice(0, 16)),
      rowCount: table.querySelectorAll('tbody tr').length,
    } : null,
    breakdown: (() => {
      const t = q('.score-table'); const c = q('.score-row__contribution'); const h = q('.score-table__head')
      if (!t || !c) return null
      const tb = t.getBoundingClientRect(); const cb = c.getBoundingClientRect()
      return { tableW: +tb.width.toFixed(1), overflowX: getComputedStyle(t).overflowX, scrollW: t.scrollWidth, clientW: t.clientWidth, contribRight: +cb.right.toFixed(1), contribVisible: cb.right <= tb.right + 0.5, headDisplay: h ? getComputedStyle(h).display : null }
    })(),
  }
})

async function openDataTable(page) {
  const btn = page.locator('.chart-card .echart__toggle', { hasText: '查看数据表' }).first()
  if (await btn.count()) {
    await btn.click()
    await page.waitForSelector('.echart__table-wrap:visible', { timeout: 8000 }).catch(() => {})
    await page.waitForTimeout(700)
  }
}

async function scenario(name, viewport, { mockItems = 0, formal = false, shotPrefix } = {}) {
  const { ctx, page, errs } = await newPage(viewport)
  try {
    if (mockItems || formal) {
      // 仅 mock 学生首页明细/摘要接口，用于布局压力与正式等级展示；其余接口走真实后端
      await page.route('**/api/v1/me/tests', async (route) => {
        const resp = await route.fetch()
        const list = await resp.json()
        if (Array.isArray(list) && list[0] && formal) {
          Object.assign(list[0], {
            grade: '良好', ruleSetDemo: false, batchMode: 'FORMAL', ruleSetCode: 'GB_2014',
            ruleSetName: 'GB 学生体质健康标准', ruleSetVersion: 1,
          })
        }
        await route.fulfill({ response: resp, json: list })
      })
      await page.route('**/api/v1/me/tests/*', async (route) => {
        const resp = await route.fetch()
        const d = await resp.json()
        if (formal) {
          Object.assign(d, {
            grade: '良好', isDemo: false, batchMode: 'FORMAL', ruleSetCode: 'GB_2014',
            ruleSetName: 'GB 学生体质健康标准', ruleSetVersion: 1,
            levelInfo: { levelsEnabled: true, maxTotal: 120, gradeBands: [{ name: '优秀', minTotal: 90 }, { name: '良好', minTotal: 80 }, { name: '及格', minTotal: 60 }, { name: '不及格', minTotal: 0 }] },
          })
          if (d.breakdown) d.breakdown.grade = '良好'
        }
        if (mockItems && Array.isArray(d.results) && d.results.length) {
          const base = d.results[0]
          const extraNames = ['肺活量', '立定跳远', '坐位体前屈', '引体向上', '1000 米跑', '50 米跑', '800 米跑', '1 分钟跳绳']
          const need = Math.max(0, mockItems - d.results.length)
          for (let i = 0; i < need; i++) {
            d.results.push({
              ...base,
              itemCode: `layout_extra_${i}`,
              itemName: extraNames[i % extraNames.length],
              value: 50 + i * 7,
              points: 70 + i * 3,
              weight: 0.1,
              contribution: +(70 + i * 3).toFixed(4) * 0.1,
              derived: false,
            })
          }
          d.results = d.results.slice(0, mockItems)
        }
        await route.fulfill({ response: resp, json: d })
      })
    }
    await page.goto(`${BASE}/student`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.hero-card__level', { timeout: 15000 })
    await page.waitForFunction(() => document.querySelectorAll('.el-skeleton').length === 0, null, { timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(1600)
    const before = await measure(page)
    await page.locator('.hero-grid').scrollIntoViewIfNeeded()
    await page.waitForTimeout(400)
    await page.screenshot({ path: resolve(OUT, `${shotPrefix}-hero.png`), fullPage: false })
    await openDataTable(page)
    await page.waitForTimeout(500)
    const after = await measure(page)
    await page.waitForTimeout(400)
    await page.screenshot({ path: resolve(OUT, `${shotPrefix}-chart-table.png`), fullPage: false })
    const drawerEl = page.locator('.el-drawer').first()
    if (await drawerEl.count()) {
      await drawerEl.screenshot({ path: resolve(OUT, `${shotPrefix}-drawer.png`) }).catch(() => {})
    }
    if (formal) {
      await page.locator('.hero-card__level').scrollIntoViewIfNeeded()
      await page.waitForTimeout(300)
      await page.locator('.hero-grid').screenshot({ path: resolve(OUT, `${shotPrefix}-hero-grid.png`) })
    }
    report.scenarios[name] = { viewport, mockItems, formal, before, after, errors: errs }
    console.log(`[${name}] gridAlign=${before.gridAlign} hero=${before.hero?.w}x${before.hero?.h} chart=${before.chart?.h} hero-chart=${before.heroMinusChart} voidBeyondPadding=${before.voidBeyondPadding} footGap=${before.footGapToBottom} level="${before.levelText}" segs=${before.levelSegments} actionsInside=${before.actionsInsideHero} | table(${after.tableHost}): col=${after.chartTable?.contributionHeader?.fullyVisible} cell=${after.chartTable?.contributionCell?.fullyVisible} scroll=${after.chartTable?.wrap?.scrollW}/${after.chartTable?.wrap?.clientW} out=${after.chartTable?.outOfBoxCells?.length} | breakdown=${after.breakdown?.contribVisible} | overflow=${before.overflowPage} errs=${errs.length}`)
  } catch (e) {
    report.errors.push(`${name}: ${String(e)}`)
    report.scenarios[name] = { viewport, error: String(e), errors: errs }
    console.error(`[${name}] FATAL`, e)
  } finally {
    await ctx.close()
  }
}

try {
  await scenario('1920x1080-real', { width: 1920, height: 1080 }, { shotPrefix: '1920x1080-real' })
  await scenario('1440x900-real', { width: 1440, height: 900 }, { shotPrefix: '1440x900-real' })
  await scenario('1280x720-real', { width: 1280, height: 720 }, { shotPrefix: '1280x720-real' })
  await scenario('390x844-real', { width: 390, height: 844 }, { shotPrefix: '390x844-real' })
  await scenario('1920x1080-8items', { width: 1920, height: 1080 }, { mockItems: 8, shotPrefix: '1920x1080-8items' })
  await scenario('1280x720-8items', { width: 1280, height: 720 }, { mockItems: 8, shotPrefix: '1280x720-8items' })
  await scenario('1440x900-formal', { width: 1440, height: 900 }, { formal: true, shotPrefix: '1440x900-formal' })
  writeFileSync(resolve(OUT, 'result.json'), JSON.stringify(report, null, 2))
  console.log('DONE errors:', report.errors.length)
} finally {
  await browser.close()
}
