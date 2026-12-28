/**
 * task-26 UI 收口定向核查（只读 + 本地 API mock；不写业务库）
 * - 针对未提交改动：main.css 表格行背景、AdminExtModelConsole 长文本、AdminGrowthTemplates 窄屏表单、
 *   StudentGrowthPlan 窄屏表单/替代模板、TeacherBatch 免测审核 review-target 换行。
 * - 视口：1440×900 / 768×1024 / 390×844 + 200% 等价 720×450；键盘：Tab/Shift+Tab/Esc/Enter（通知弹层/账户菜单/模板弹窗）。
 * - 写边界：仅登录（POST /sessions）；其余仅 GET；StudentGrowthPlan 的替代模板弹窗通过 page.route 拦截
 *   GET /growth/me/plans/current 提供只读 mock 计划（不落库）；TeacherBatch 只打开“驳回免测申请”弹窗并用 Esc 关闭。
 */
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const require = createRequire('C:/Users/ASUS/Desktop/Health Check/tests/e2e/package.json')
const { chromium } = require('playwright-core')
const BASE = 'http://127.0.0.1:5173'
const EXEC = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const ROOT = 'C:/Users/ASUS/Desktop/Health Check'
const OUT = join(ROOT, 'docs/evidence/final-freeze-20261228')
const SHOTS = join(OUT, 'screenshots')
mkdirSync(SHOTS, { recursive: true })

const VIEWPORTS = [
  { key: '1440', width: 1440, height: 900 },
  { key: '768', width: 768, height: 1024 },
  { key: '390', width: 390, height: 844 },
  { key: '720-200pct', width: 720, height: 450 },
]
const results = []
const consoleIssues = []
const httpIssues = []
const writeRequests = []
const evidence = []
const artifacts = {}

function eq(actual, expected, msg) {
  if (actual !== expected) throw new Error(`${msg}：期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}`)
}
function ok(cond, msg) {
  if (!cond) throw new Error(msg)
}
async function step(id, title, fn) {
  const t0 = Date.now()
  try {
    const detail = await fn()
    results.push({ id, title, status: 'PASS', detail: detail || '', ms: Date.now() - t0 })
    console.log(`PASS ${id} ${title}${detail ? ' — ' + detail : ''}`)
  } catch (e) {
    results.push({ id, title, status: 'FAIL', detail: String(e.message || e), ms: Date.now() - t0 })
    console.log(`FAIL ${id} ${title} — ${e.message || e}`)
  }
}
function wire(page, label) {
  page.on('pageerror', (e) => consoleIssues.push(`[${label}] pageerror: ${e.message}`))
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const text = msg.text()
    const loc = msg.location()?.url || ''
    if (/status of (401|403|409|422)/.test(text) || /(401|403|409|422)/.test(text)) return
    if (text.includes('net::ERR_ABORTED')) return
    if (loc.includes('/favicon')) return
    consoleIssues.push(`[${label}] console: ${text}${loc ? ` @ ${loc}` : ''}`)
  })
  page.on('response', (resp) => {
    const status = resp.status()
    const method = resp.request().method()
    const url = resp.url()
    if (status === 404 || status >= 500) httpIssues.push(`[${label}] HTTP ${status} ${method} ${url}`)
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      const path = (() => {
        try { return new URL(url).pathname } catch { return url }
      })()
      if (!['/api/v1/sessions', '/api/v1/sessions/current', '/api/v1/auth/csrf'].includes(path)) {
        writeRequests.push(`[${label}] ${method} ${path}`)
      }
    }
  })
}
async function shot(page, name) {
  const file = join(SHOTS, name.endsWith('.png') ? name : `${name}.png`)
  try {
    await page.screenshot({ path: file, fullPage: false })
    evidence.push(file.replace(ROOT + '/', ''))
  } catch { /* ignore */ }
}
async function login(page, loginName) {
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' })
  await page.locator('input[autocomplete="username"]').fill(loginName)
  await page.locator('input[autocomplete="current-password"]').fill('Demo@1234')
  await page.locator('.login-submit').click()
  await page.waitForURL((u) => u.pathname !== '/login', { timeout: 15000 })
  await page.waitForTimeout(700)
}
async function goto(page, path, wait = 900) {
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(wait)
}
async function setVp(page, vp) {
  await page.setViewportSize({ width: vp.width, height: vp.height })
  await page.waitForTimeout(250)
}
const overflow = (page) => page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth))
async function closeDialog(page, dialog) {
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {})
  await page.waitForTimeout(350)
}

const browser = await chromium.launch({ executablePath: EXEC, headless: true, args: ['--no-sandbox'] })
artifacts.edgeVersion = browser.version()
const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
const teacherCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
const studentCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
const adminPage = await adminCtx.newPage()
const teacherPage = await teacherCtx.newPage()
const studentPage = await studentCtx.newPage()
wire(adminPage, 'admin')
wire(teacherPage, 'teacher')
wire(studentPage, 'student')
await login(adminPage, 'admin')
await login(teacherPage, 'teacher1')
await login(studentPage, 'student_a')

/* ---------------- A. AdminExtModelConsole：表格行背景 + 长文本换行 ---------------- */
await step('UI-01', '模型控制台：1440/768/390/200% 等价窄视口无页面横向溢出；表格行不透明背景（surface）；.cell-main 允许任意断行且无越界', async () => {
  const details = []
  for (const vp of VIEWPORTS) {
    await setVp(adminPage, vp)
    await goto(adminPage, '/admin/ext/model-console', 1500)
    await adminPage.locator('h1', { hasText: '模型接入与切换控制台' }).waitFor({ state: 'visible', timeout: 15000 })
    await adminPage.locator('.el-table__row').first().waitFor({ state: 'visible', timeout: 10000 })
    await adminPage.waitForTimeout(500)
    await adminPage.evaluate(() => {
      const el = document.querySelector('.el-table__body-wrapper .el-scrollbar__wrap')
      if (el) el.scrollLeft = 0
    })
    const m = await adminPage.evaluate(() => {
      const rows = [...document.querySelectorAll('.el-table__row')]
      const cells = [...document.querySelectorAll('.cell-main')].filter((el) => el.offsetParent !== null)
      const firstTd = rows[0]?.querySelector('td')
      const table = document.querySelector('.el-table')
      const fixedTd = document.querySelector('td.el-table-fixed-column--right')
      const cellBad = cells.filter((c) => c.scrollWidth > c.clientWidth + 2).map((c) => ({ t: c.innerText.replace(/\s+/g, ' ').slice(0, 60), w: c.clientWidth, sw: c.scrollWidth }))
      const cellStyles = cells.map((c) => getComputedStyle(c))
      return {
        rows: rows.length,
        cells: cells.length,
        overflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        trBg: rows[0] ? getComputedStyle(rows[0]).backgroundColor : null,
        tdBg: firstTd ? getComputedStyle(firstTd).backgroundColor : null,
        tableVar: table ? getComputedStyle(table).getPropertyValue('--el-table-tr-bg-color').trim() : null,
        fixedBg: fixedTd ? getComputedStyle(fixedTd).backgroundColor : null,
        whiteSpaces: [...new Set(cellStyles.map((s) => s.whiteSpace))],
        overflowWraps: [...new Set(cellStyles.map((s) => s.overflowWrap))],
        cellBad,
      }
    })
    ok(m.rows > 0, `${vp.key}: 模型渠道/路由行未渲染`)
    ok(m.cells > 0, `${vp.key}: .cell-main 未渲染`)
    ok(m.overflow <= 1, `${vp.key}: 页面横向溢出 ${m.overflow}px`)
    ok(m.trBg && m.trBg !== 'rgba(0, 0, 0, 0)' && m.trBg !== 'transparent', `${vp.key}: 表格行背景仍透明 (${m.trBg})`)
    ok(m.tableVar !== 'transparent' && m.tableVar !== '', `${vp.key}: --el-table-tr-bg-color 未生效 (${m.tableVar})`)
    ok(m.whiteSpaces.every((x) => x === 'normal'), `${vp.key}: .cell-main white-space 非 normal：${m.whiteSpaces.join(',')}`)
    ok(m.overflowWraps.every((x) => x === 'anywhere' || x === 'break-word'), `${vp.key}: .cell-main overflow-wrap 未生效：${m.overflowWraps.join(',')}`)
    ok(m.cellBad.length === 0, `${vp.key}: .cell-main 仍越界：${JSON.stringify(m.cellBad.slice(0, 3))}`)
    details.push(`${vp.key}: overflow=${m.overflow}, rows=${m.rows}, trBg=${m.trBg}, var=${m.tableVar}${m.fixedBg ? `, fixedBg=${m.fixedBg}` : ''}`)
    await shot(adminPage, `model-console-${vp.key}.png`)
  }
  // DOM 长文本压力：120 字符连续串（不写库）
  await setVp(adminPage, VIEWPORTS[2])
  await goto(adminPage, '/admin/ext/model-console', 1300)
  await adminPage.locator('.el-table__row').first().waitFor({ state: 'visible', timeout: 10000 })
  const longText = '长文本换行验证' + 'A'.repeat(120) + 'END'
  const stressed = await adminPage.evaluate((txt) => {
    const cell = [...document.querySelectorAll('.cell-main')].find((el) => el.offsetParent !== null)
    const old = cell.innerText
    cell.textContent = txt
    const r = { w: cell.clientWidth, sw: cell.scrollWidth, h: cell.clientHeight, whiteSpace: getComputedStyle(cell).whiteSpace, overflowWrap: getComputedStyle(cell).overflowWrap }
    window.__hcOldCell = old
    return r
  }, longText)
  ok(stressed.sw <= stressed.w + 2, `390 长文本压力：.cell-main 越界 ${stressed.sw}/${stressed.w}`)
  ok(stressed.h > 30, `390 长文本未换行增高：h=${stressed.h}`)
  await shot(adminPage, 'model-console-longtext-390.png')
  artifacts.modelConsole = { details, stressed }
  return details.join('；') + `；DOM 120 字符连续串 ${stressed.sw}/${stressed.w}，高 ${stressed.h}px`
})

/* ---------------- B. AdminGrowthTemplates：窄屏表单 ---------------- */
await step('UI-02', '训练模板录入：新建模板弹窗在 1440/768/390/200% 等价窄视口内控件不溢出；390 下表单行堆叠满宽（≤480 媒体规则）', async () => {
  const details = []
  for (const vp of VIEWPORTS) {
    await setVp(adminPage, vp)
    await goto(adminPage, '/admin/growth/templates', 1200)
    await adminPage.locator('h1', { hasText: '训练模板录入与提交' }).waitFor({ state: 'visible', timeout: 15000 })
    await adminPage.locator('button', { hasText: '新建模板' }).first().click()
    const dialog = adminPage.locator('.el-dialog:visible', { hasText: '新建模板草稿' }).last()
    await dialog.waitFor({ state: 'visible', timeout: 8000 })
    await adminPage.waitForTimeout(600)
    const m = await adminPage.evaluate(() => {
      const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null)
      const body = dlg.querySelector('.el-dialog__body')
      const rows = [...dlg.querySelectorAll('.tpl-form__row')]
      const rect = dlg.getBoundingClientRect()
      const rowInfo = rows.map((row) => {
        const rr = row.getBoundingClientRect()
        const items = [...row.children].map((c) => {
          const cr = c.getBoundingClientRect()
          return { w: Math.round(cr.width), right: Math.round(cr.right), rowRight: Math.round(rr.right), sw: c.scrollWidth, cw: c.clientWidth }
        })
        return { w: row.clientWidth, sw: row.scrollWidth, items }
      })
      const controls = [...dlg.querySelectorAll('.el-select, .el-textarea, .el-input')].filter((e) => e.offsetParent !== null).map((e) => {
        const r = e.getBoundingClientRect()
        return { cls: e.className.split(' ')[0], w: Math.round(r.width), sw: e.scrollWidth, cw: e.clientWidth, right: Math.round(r.right), left: Math.round(r.left) }
      })
      return {
        vw: window.innerWidth,
        dialog: { left: Math.round(rect.left), right: Math.round(rect.right), w: Math.round(rect.width), sw: dlg.scrollWidth, cw: dlg.clientWidth },
        body: { w: body.clientWidth, sw: body.scrollWidth },
        rows: rowInfo,
        controls,
        pageOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      }
    })
    ok(m.pageOverflow <= 1, `${vp.key}: 页面横向溢出 ${m.pageOverflow}px`)
    ok(m.dialog.left >= 0 && m.dialog.right <= m.vw + 1, `${vp.key}: 弹窗越出视口 ${m.dialog.left}..${m.dialog.right} / ${m.vw}`)
    ok(m.dialog.sw <= m.dialog.cw + 2, `${vp.key}: 弹窗内部横向溢出 ${m.dialog.sw}/${m.dialog.cw}`)
    ok(m.body.sw <= m.body.w + 2, `${vp.key}: 弹窗 body 横向溢出 ${m.body.sw}/${m.body.w}`)
    for (const [i, row] of m.rows.entries()) {
      ok(row.sw <= row.w + 2, `${vp.key}: 第 ${i + 1} 个 .tpl-form__row 横向溢出 ${row.sw}/${row.w}`)
      for (const item of row.items) {
        ok(item.right <= item.rowRight + 3, `${vp.key}: 第 ${i + 1} 行表单项右侧越界 ${item.right} > ${item.rowRight}`)
        ok(item.sw <= item.cw + 2, `${vp.key}: 第 ${i + 1} 行表单项内部溢出 ${item.sw}/${item.cw}`)
      }
    }
    for (const c of m.controls) {
      ok(c.left >= m.dialog.left - 1 && c.right <= m.dialog.right + 1, `${vp.key}: 控件 ${c.cls} 越出弹窗 ${c.left}..${c.right}`)
      ok(c.sw <= c.cw + 2, `${vp.key}: 控件 ${c.cls} 内部溢出 ${c.sw}/${c.cw}`)
    }
    if (vp.key === '390') {
      for (const [i, row] of m.rows.entries()) {
        for (const item of row.items) {
          ok(row.w - item.w <= 4, `${vp.key}: 第 ${i + 1} 行表单项未满宽堆叠（${item.w}/${row.w}）`)
        }
      }
    }
    details.push(`${vp.key}: dialog=${m.dialog.w}px(overflow=${m.dialog.sw - m.dialog.cw}), rows=${m.rows.length}, controls=${m.controls.length}`)
    await shot(adminPage, `templates-dialog-${vp.key}.png`)
    await closeDialog(adminPage, dialog)
  }
  artifacts.templates = details
  return details.join('；')
})

/* ---------------- C. TeacherBatch：免测审核 review-target 换行 ---------------- */
await step('UI-03', '教师批次免测审核弹窗：.review-target 可换行、无越界；1440/768/390/200%、长文本压力', async () => {
  const details = []
  for (const vp of VIEWPORTS) {
    await setVp(teacherPage, vp)
    await goto(teacherPage, '/teacher/batches/1', 1400)
    const tab = teacherPage.locator('.el-tabs__item', { hasText: '免测' }).first()
    await tab.waitFor({ state: 'visible', timeout: 15000 })
    await tab.click()
    await teacherPage.waitForTimeout(800)
    const row = teacherPage.locator('.el-table__row', { hasText: 'student_c' }).last()
    await row.waitFor({ state: 'visible', timeout: 8000 })
    const rejectBtn = teacherPage.locator('.el-table__row button', { hasText: '驳回' }).first()
    await rejectBtn.click()
    const dialog = teacherPage.locator('.el-dialog:visible', { hasText: '驳回免测申请' }).last()
    await dialog.waitFor({ state: 'visible', timeout: 8000 })
    await teacherPage.waitForTimeout(450)
    const m = await teacherPage.evaluate(() => {
      const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null)
      const target = dlg.querySelector('.review-target')
      const first = target.querySelector('div')
      const p = target.querySelector('p')
      const targetRect = target.getBoundingClientRect()
      const style = getComputedStyle(first)
      return {
        vw: window.innerWidth,
        dialog: { left: Math.round(dlg.getBoundingClientRect().left), right: Math.round(dlg.getBoundingClientRect().right), sw: dlg.scrollWidth, cw: dlg.clientWidth },
        target: { w: target.clientWidth, sw: target.scrollWidth, left: Math.round(targetRect.left), right: Math.round(targetRect.right) },
        flexWrap: style.flexWrap,
        text: target.innerText.replace(/\s+/g, ' ').slice(0, 140),
        pageOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      }
    })
    ok(m.pageOverflow <= 1, `${vp.key}: 页面横向溢出 ${m.pageOverflow}px`)
    ok(m.dialog.left >= 0 && m.dialog.right <= m.vw + 1, `${vp.key}: 审核弹窗越出视口`)
    ok(m.dialog.sw <= m.dialog.cw + 2, `${vp.key}: 审核弹窗内部溢出 ${m.dialog.sw}/${m.dialog.cw}`)
    ok(m.target.sw <= m.target.w + 2, `${vp.key}: .review-target 横向溢出 ${m.target.sw}/${m.target.w}`)
    ok(m.flexWrap === 'wrap', `${vp.key}: .review-target > div flex-wrap=${m.flexWrap}，应为 wrap`)
    // DOM 长原因压力（不提交，仅布局）
    const stressed = await teacherPage.evaluate(() => {
      const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null)
      const target = dlg.querySelector('.review-target')
      const p = target.querySelector('p')
      const old = p.textContent
      p.textContent = '申请原因：' + '因伤遵医嘱需暂停剧烈运动并长期复查，'.repeat(8) + 'LONGTOKEN'.repeat(12) + '（虚构压力文本，仅 DOM 注入，不提交）'
      const r = { targetW: target.clientWidth, targetSW: target.scrollWidth, pW: p.clientWidth, pSW: p.scrollWidth, pH: p.clientHeight, textLen: p.textContent.length }
      window.__hcOldReason = old
      return r
    })
    ok(stressed.targetSW <= stressed.targetW + 2, `${vp.key}: 长原因下 .review-target 溢出 ${stressed.targetSW}/${stressed.targetW}`)
    ok(stressed.pSW <= stressed.pW + 2, `${vp.key}: 长原因段落溢出 ${stressed.pSW}/${stressed.pW}`)
    ok(stressed.pH > 30, `${vp.key}: 长原因未换行增高（h=${stressed.pH}）`)
    details.push(`${vp.key}: target=${m.target.w}px, flexWrap=${m.flexWrap}, 长原因 p=${stressed.pSW}/${stressed.pW}, h=${stressed.pH}`)
    await shot(teacherPage, `teacher-review-${vp.key}.png`)
    await closeDialog(teacherPage, dialog)
  }
  artifacts.teacherReview = details
  return details.join('；')
})

/* ---------------- D. StudentGrowthPlan：真实空态 + mock 计划表单/替代模板 ---------------- */
const mockPlan = {
  id: 9001,
  studentId: 5,
  testId: 1,
  testRevision: 1,
  batchId: 1,
  weekStart: '2026-12-28',
  goalItemCode: 'run50',
  goalItemName: '50 米跑',
  status: 'ACTIVE',
  statusLabel: '执行中',
  pauseReason: null,
  pauseNote: null,
  freezeReason: null,
  freezeReasonText: null,
  strategyVersion: 'PLAN-STRATEGY-v1',
  sourceRevision: 'r1',
  version: 1,
  confirmedAt: '2026-12-28T00:00:00+08:00',
  editable: true,
  editableNote: null,
  notices: [],
  sessions: [
    {
      id: 9101,
      date: '2026-12-29',
      day: 2,
      slot: 'EVENING',
      startTime: '19:00',
      templateCode: 'SPRINT_STARTS',
      templateVersion: 1,
      name: '短距离起跑与加速训练',
      category: 'SPEED',
      durationMinutes: 20,
      intensityLow: 2,
      intensityHigh: 4,
      venue: 'TRACK',
      equipment: ['标志桶'],
      reason: '针对 50 米跑起跑与加速能力，按当前成绩与可用时段安排。',
      status: 'SCHEDULED',
      version: 1,
      alternatives: [
        {
          templateId: 21,
          code: 'LIGHT_SPRINT',
          name: '阶段D长名称较轻替代模板：分段慢跑与呼吸节奏训练（适用于耐力与心肺适能恢复）',
          durationMinutes: 18,
          intensityLow: 2,
          intensityHigh: 3,
          venue: 'TRACK',
          equipment: ['标志桶'],
        },
      ],
      description: '用于 UI 收口验证的只读 mock 课次（不写库）。',
      instructions: '热身、分段慢跑、放松。',
      warmup: '慢跑与动态拉伸。',
      cooldown: '慢走与拉伸。',
      stopTips: '如有不适立即停止。',
      source: 'SEED',
      log: null,
    },
  ],
}

await step('UI-04', '训练计划：真实空态 1440/768/390/200% 无溢出；表单控件适配', async () => {
  const details = []
  for (const vp of VIEWPORTS) {
    await setVp(studentPage, vp)
    await goto(studentPage, '/student/growth/plan', 1600)
    await studentPage.locator('h1', { hasText: '我的训练计划' }).waitFor({ state: 'visible', timeout: 15000 })
    await studentPage.waitForTimeout(500)
    const m = await studentPage.evaluate(() => {
      const pre = document.querySelector('.preview-form')
      const rows = [...document.querySelectorAll('.preview-form .form-row, .preview-form .form-field')].map((e) => ({ w: e.clientWidth, sw: e.scrollWidth, right: Math.round(e.getBoundingClientRect().right), left: Math.round(e.getBoundingClientRect().left) }))
      return {
        overflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        pre: pre ? { w: pre.clientWidth, sw: pre.scrollWidth } : null,
        rows,
        empty: /当前没有生效计划|生成新计划|预览训练安排/.test(document.body.innerText),
        vw: window.innerWidth,
      }
    })
    ok(m.overflow <= 1, `${vp.key}: 页面横向溢出 ${m.overflow}px`)
    ok(m.empty, `${vp.key}: 未渲染真实空态/预览表单`)
    ok(m.pre && m.pre.sw <= m.pre.w + 2, `${vp.key}: .preview-form 横向溢出 ${m.pre?.sw}/${m.pre?.w}`)
    for (const r of m.rows) {
      ok(r.right <= m.vw + 2 && r.left >= -2, `${vp.key}: 预览表单控件越出视口 ${r.left}..${r.right} / ${m.vw}`)
      if (r.w > 0) ok(r.sw <= r.w + 2, `${vp.key}: 预览表单行内部溢出 ${r.sw}/${r.w}`)
    }
    details.push(`${vp.key}: overflow=${m.overflow}, preview=${m.pre?.w}px`)
    await shot(studentPage, `student-plan-empty-${vp.key}.png`)
  }
  artifacts.studentEmpty = details
  return details.join('；')
})

await step('UI-05', '训练计划（只读 mock 计划）：打卡反馈与替代模板弹窗在 1440/768/390/200% 下适配，替代模板长名称可换行', async () => {
  let mocked = false
  const routeHandler = async (route) => {
    const req = route.request()
    if (req.method() === 'GET' && new URL(req.url()).pathname === '/api/v1/growth/me/plans/current') {
      mocked = true
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockPlan) })
    }
    return route.continue()
  }
  await studentPage.route('**/api/v1/growth/me/plans/current', routeHandler)
  const details = []
  try {
    for (const vp of VIEWPORTS) {
      await setVp(studentPage, vp)
      await goto(studentPage, '/student/growth/plan', 1700)
      const card = studentPage.locator('.session-card').first()
      await card.waitFor({ state: 'visible', timeout: 12000 })
      await studentPage.waitForTimeout(500)
      const base = await studentPage.evaluate(() => ({
        overflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        cards: document.querySelectorAll('.session-card').length,
        text: document.querySelector('.session-card')?.innerText.replace(/\s+/g, ' ').slice(0, 160),
      }))
      ok(base.cards > 0, `${vp.key}: mock 计划课次未渲染`)
      ok(base.overflow <= 1, `${vp.key}: 计划页横向溢出 ${base.overflow}px`)

      // 打卡反馈
      const logBtn = card.locator('button', { hasText: '打卡反馈' }).first()
      await logBtn.click()
      const logDlg = studentPage.locator('.el-dialog:visible', { hasText: '完成反馈' }).last()
      await logDlg.waitFor({ state: 'visible', timeout: 8000 })
      await studentPage.waitForTimeout(500)
      const logM = await logDlg.evaluate((dlg) => {
        const form = dlg.querySelector('.session-form')
        const items = [...form.querySelectorAll('.el-form-item')].map((it) => {
          const st = getComputedStyle(it)
          const lbl = it.querySelector('.el-form-item__label')
          const content = it.querySelector('.el-form-item__content')
          const r = it.getBoundingClientRect()
          const cr = content.getBoundingClientRect()
          const lr = lbl ? lbl.getBoundingClientRect() : null
          return {
            dir: st.flexDirection,
            w: Math.round(r.width),
            labelW: lr ? Math.round(lr.width) : 0,
            labelBottom: lr ? Math.round(lr.bottom) : 0,
            contentTop: Math.round(cr.top),
            contentW: Math.round(cr.width),
            contentRight: Math.round(cr.right),
            formRight: Math.round(form.getBoundingClientRect().right),
            contentSW: content.scrollWidth,
            contentCW: content.clientWidth,
          }
        })
        const radios = [...form.querySelectorAll('.el-radio-button')].map((r) => ({ w: Math.round(r.getBoundingClientRect().width), right: Math.round(r.getBoundingClientRect().right) }))
        return {
          title: dlg.querySelector('.el-dialog__title')?.innerText,
          formW: form.clientWidth,
          formSW: form.scrollWidth,
          dialogW: dlg.clientWidth,
          dialogSW: dlg.scrollWidth,
          items,
          radios,
          hasRpeLabel: dlg.innerText.includes('主观疲劳（0–10 分）'),
          vw: window.innerWidth,
        }
      })
      ok(logM.hasRpeLabel, `${vp.key}: 打卡弹窗未显示“主观疲劳（0–10 分）”`)
      ok(logM.dialogSW <= logM.dialogW + 2, `${vp.key}: 打卡弹窗内部溢出 ${logM.dialogSW}/${logM.dialogW}`)
      ok(logM.formSW <= logM.formW + 2, `${vp.key}: .session-form 横向溢出 ${logM.formSW}/${logM.formW}`)
      for (const it of logM.items) {
        ok(it.contentSW <= it.contentCW + 2, `${vp.key}: 打卡表单项内容溢出 ${it.contentSW}/${it.contentCW}`)
        ok(it.contentRight <= it.formRight + 3, `${vp.key}: 打卡表单项右侧越界 ${it.contentRight}>${it.formRight}`)
        if (vp.key === '390') {
          ok(it.dir === 'column', `390: 打卡表单项未纵向堆叠（flex-direction=${it.dir}）`)
          ok(it.labelW <= it.w + 2, `390: 打卡表单标签越界（${it.labelW}/${it.w}）`)
          ok(it.labelBottom <= it.contentTop + 4, `390: 打卡表单标签未在内容上方独立成行（labelBottom=${it.labelBottom}, contentTop=${it.contentTop}）`)
        }
      }
      for (const r of logM.radios) ok(r.right <= logM.vw + 1, `${vp.key}: 打卡选项越出视口 ${r.right}/${logM.vw}`)
      details.push(`${vp.key}: 打卡 form=${logM.formW}px, items=${logM.items.length}${vp.key === '390' ? ', dir=column' : ''}`)
      await shot(studentPage, `student-plan-log-${vp.key}.png`)
      await closeDialog(studentPage, logDlg)

      // 调整 → 换成较轻替代
      const adjustBtn = card.locator('button', { hasText: /^调整$/ }).first()
      await adjustBtn.click()
      const menuItem = studentPage.locator('.el-dropdown-menu__item:visible', { hasText: '换成较轻' }).first()
      await menuItem.waitFor({ state: 'visible', timeout: 6000 })
      await menuItem.click()
      const adjDlg = studentPage.locator('.el-dialog:visible', { hasText: '调整本次课次' }).last()
      await adjDlg.waitFor({ state: 'visible', timeout: 8000 })
      await studentPage.waitForTimeout(500)
      const adjM = await adjDlg.evaluate((dlg) => {
        const form = dlg.querySelector('.session-form')
        const items = [...form.querySelectorAll('.el-form-item')].map((it) => ({
          dir: getComputedStyle(it).flexDirection,
          w: Math.round(it.getBoundingClientRect().width),
          contentW: Math.round(it.querySelector('.el-form-item__content').getBoundingClientRect().width),
          contentRight: Math.round(it.querySelector('.el-form-item__content').getBoundingClientRect().right),
          formRight: Math.round(form.getBoundingClientRect().right),
        }))
        return {
          formW: form.clientWidth,
          formSW: form.scrollWidth,
          dialogW: dlg.clientWidth,
          dialogSW: dlg.scrollWidth,
          items,
          selected: dlg.querySelector('.el-select__selected-item')?.innerText || '',
          vw: window.innerWidth,
        }
      })
      ok(adjM.dialogSW <= adjM.dialogW + 2, `${vp.key}: 调整弹窗内部溢出 ${adjM.dialogSW}/${adjM.dialogW}`)
      ok(adjM.formSW <= adjM.formW + 2, `${vp.key}: 调整表单横向溢出 ${adjM.formSW}/${adjM.formW}`)
      for (const it of adjM.items) {
        ok(it.contentRight <= it.formRight + 3, `${vp.key}: 调整表单项右侧越界`)
        if (vp.key === '390') ok(it.dir === 'column', `390: 调整表单项未纵向堆叠（${it.dir}）`)
      }
      // 打开替代模板下拉，验证长选项换行
      await adjDlg.locator('.el-select').first().click()
      const opt = studentPage.locator('.el-select-dropdown__item:visible', { hasText: '阶段D长名称较轻替代模板' }).first()
      await opt.waitFor({ state: 'visible', timeout: 6000 })
      await studentPage.waitForTimeout(350)
      const optM = await opt.evaluate((el) => {
        const st = getComputedStyle(el)
        const r = el.getBoundingClientRect()
        return {
          whiteSpace: st.whiteSpace,
          overflowWrap: st.overflowWrap,
          w: el.clientWidth,
          sw: el.scrollWidth,
          h: Math.round(r.height),
          right: Math.round(r.right),
          vw: window.innerWidth,
          className: el.className,
          textLen: el.innerText.length,
        }
      })
      ok(optM.whiteSpace === 'normal', `${vp.key}: 替代模板选项 white-space=${optM.whiteSpace}`)
      ok(['anywhere', 'break-word'].includes(optM.overflowWrap), `${vp.key}: 替代模板选项 overflow-wrap=${optM.overflowWrap}`)
      ok(optM.sw <= optM.w + 2, `${vp.key}: 替代模板长选项越界 ${optM.sw}/${optM.w}`)
      ok(optM.h > 32, `${vp.key}: 替代模板长选项未换行增高（h=${optM.h}）`)
      ok(optM.right <= optM.vw + 1, `${vp.key}: 替代模板下拉越出视口`)
      details.push(`${vp.key}: 调整 form=${adjM.formW}px, 替代选项 ${optM.sw}/${optM.w} h=${optM.h}px`)
      await shot(studentPage, `student-plan-adjust-${vp.key}.png`)
      // 先关闭下拉，再关闭弹窗
      await studentPage.keyboard.press('Escape')
      await studentPage.waitForTimeout(350)
      await closeDialog(studentPage, adjDlg)
    }
    ok(mocked, '未观察到 mock 的 GET /growth/me/plans/current（替代模板验证未生效）')
  } finally {
    await studentPage.unroute('**/api/v1/growth/me/plans/current', routeHandler)
  }
  artifacts.studentMock = details
  return details.join('；')
})

/* ---------------- E. 键盘 A17：通知弹层 / 账户菜单 / 模板弹窗 ---------------- */
await step('UI-06', '键盘可用性：通知公告弹层（Enter 打开、Tab/Shift+Tab、Esc 关闭并回焦）', async () => {
  await setVp(studentPage, VIEWPORTS[0])
  await goto(studentPage, '/student', 1100)
  const bell = studentPage.locator('.topbar__bell')
  await bell.waitFor({ state: 'visible', timeout: 10000 })
  await bell.focus()
  await studentPage.keyboard.press('Enter')
  const panel = studentPage.locator('.notice-panel-dialog:visible').last()
  await panel.waitFor({ state: 'visible', timeout: 8000 })
  await studentPage.waitForTimeout(500)
  const openState = await studentPage.evaluate(() => {
    const dlg = [...document.querySelectorAll('.notice-panel-dialog')].find((d) => d.offsetParent !== null)
    return { inside: !!dlg && dlg.contains(document.activeElement), active: document.activeElement?.className, ariaExpanded: document.querySelector('.topbar__bell')?.getAttribute('aria-expanded') }
  })
  ok(openState.inside, `弹层打开后焦点未进入弹层（active=${openState.active}）`)
  ok(openState.ariaExpanded === 'true', `铃铛 aria-expanded=${openState.ariaExpanded}`)
  const tabSeq = []
  for (let i = 0; i < 3; i++) {
    await studentPage.keyboard.press('Tab')
    await studentPage.waitForTimeout(120)
    tabSeq.push(await studentPage.evaluate(() => {
      const dlg = [...document.querySelectorAll('.notice-panel-dialog')].find((d) => d.offsetParent !== null)
      return dlg ? dlg.contains(document.activeElement) : false
    }))
  }
  ok(tabSeq.every(Boolean), `弹层内 Tab 焦点逃逸：${tabSeq.join(',')}`)
  const shiftSeq = []
  for (let i = 0; i < 2; i++) {
    await studentPage.keyboard.press('Shift+Tab')
    await studentPage.waitForTimeout(120)
    shiftSeq.push(await studentPage.evaluate(() => {
      const dlg = [...document.querySelectorAll('.notice-panel-dialog')].find((d) => d.offsetParent !== null)
      return dlg ? dlg.contains(document.activeElement) : false
    }))
  }
  ok(shiftSeq.every(Boolean), `弹层内 Shift+Tab 焦点逃逸：${shiftSeq.join(',')}`)
  await studentPage.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {})
  await studentPage.waitForTimeout(500)
  const closed = await studentPage.evaluate(() => ({
    anyVisible: [...document.querySelectorAll('.notice-panel-dialog')].some((d) => d.offsetParent !== null),
    activeClass: document.activeElement?.className || '',
    activeAria: document.activeElement?.getAttribute('aria-label') || '',
  }))
  ok(!closed.anyVisible, '通知弹层 Esc 后仍可见')
  ok(closed.activeClass.includes('topbar__bell') || closed.activeAria.includes('打开公告'), `通知弹层 Esc 后焦点未回铃铛（active=${closed.activeClass}|${closed.activeAria}）`)
  await shot(studentPage, 'keyboard-notification-closed.png')
  return `Enter 打开→焦点入弹层；Tab×3/Shift+Tab×2 未逃逸；Esc 关闭并回焦铃铛（aria-expanded=${openState.ariaExpanded}→false）`
})

await step('UI-07', '键盘可用性：账户菜单（Enter 打开、Tab/Shift+Tab、Esc 关闭并回焦触发器）', async () => {
  await setVp(studentPage, VIEWPORTS[0])
  await goto(studentPage, '/student', 900)
  const trigger = studentPage.locator('.topbar__account-trigger')
  await trigger.waitFor({ state: 'visible', timeout: 8000 })
  await trigger.focus()
  await studentPage.keyboard.press('Enter')
  await studentPage.locator('#account-menu').waitFor({ state: 'visible', timeout: 5000 })
  await studentPage.waitForTimeout(250)
  const openState = await studentPage.evaluate(() => ({
    open: !!document.querySelector('#account-menu'),
    active: document.activeElement?.getAttribute('role'),
    ariaExpanded: document.querySelector('.topbar__account-trigger')?.getAttribute('aria-expanded'),
  }))
  ok(openState.open && openState.active === 'menuitem', `账户菜单打开后焦点未落到 menuitem（activeRole=${openState.active}）`)
  ok(openState.ariaExpanded === 'true', `账户触发器 aria-expanded=${openState.ariaExpanded}`)
  for (let i = 0; i < 2; i++) {
    await studentPage.keyboard.press('Tab')
    await studentPage.waitForTimeout(100)
    const inside = await studentPage.evaluate(() => !!document.querySelector('#account-menu')?.contains(document.activeElement))
    ok(inside, `账户菜单 Tab 后焦点逃逸（第 ${i + 1} 次）`)
  }
  for (let i = 0; i < 2; i++) {
    await studentPage.keyboard.press('Shift+Tab')
    await studentPage.waitForTimeout(100)
    const inside = await studentPage.evaluate(() => !!document.querySelector('#account-menu')?.contains(document.activeElement))
    ok(inside, `账户菜单 Shift+Tab 后焦点逃逸（第 ${i + 1} 次）`)
  }
  await studentPage.keyboard.press('Escape')
  await studentPage.waitForTimeout(350)
  const closed = await studentPage.evaluate(() => ({
    open: !!document.querySelector('#account-menu'),
    activeClass: document.activeElement?.className || '',
    ariaExpanded: document.querySelector('.topbar__account-trigger')?.getAttribute('aria-expanded'),
  }))
  ok(!closed.open, '账户菜单 Esc 后未关闭')
  ok(closed.activeClass.includes('topbar__account-trigger'), `账户菜单 Esc 后焦点未回触发器（active=${closed.activeClass}）`)
  ok(closed.ariaExpanded === 'false', `账户触发器 Esc 后 aria-expanded=${closed.ariaExpanded}`)
  await shot(studentPage, 'keyboard-account-menu-closed.png')
  return 'Enter 打开→首项 menuitem；Tab×2/Shift+Tab×2 未逃逸；Esc 关闭→焦点回触发器、aria-expanded=false'
})

await step('UI-08', '键盘可用性：模板弹窗（Enter 打开、焦点入弹窗、Tab/Shift+Tab 不逃逸、Esc 关闭回焦）', async () => {
  await setVp(adminPage, VIEWPORTS[0])
  await goto(adminPage, '/admin/growth/templates', 1200)
  const createBtn = adminPage.locator('button', { hasText: '新建模板' }).first()
  await createBtn.waitFor({ state: 'visible', timeout: 10000 })
  await createBtn.focus()
  await adminPage.keyboard.press('Enter')
  const dialog = adminPage.locator('.el-dialog:visible', { hasText: '新建模板草稿' }).last()
  await dialog.waitFor({ state: 'visible', timeout: 8000 })
  await adminPage.waitForTimeout(600)
  const openState = await adminPage.evaluate(() => {
    const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null)
    return { inside: !!dlg && dlg.contains(document.activeElement), active: document.activeElement?.className }
  })
  ok(openState.inside, `模板弹窗打开后焦点未进入弹窗（active=${openState.active}）`)
  for (let i = 0; i < 4; i++) {
    await adminPage.keyboard.press('Tab')
    await adminPage.waitForTimeout(100)
    const inside = await adminPage.evaluate(() => {
      const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null)
      return !!dlg && dlg.contains(document.activeElement)
    })
    ok(inside, `模板弹窗 Tab 后焦点逃逸（第 ${i + 1} 次）`)
  }
  for (let i = 0; i < 3; i++) {
    await adminPage.keyboard.press('Shift+Tab')
    await adminPage.waitForTimeout(100)
    const inside = await adminPage.evaluate(() => {
      const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null)
      return !!dlg && dlg.contains(document.activeElement)
    })
    ok(inside, `模板弹窗 Shift+Tab 后焦点逃逸（第 ${i + 1} 次）`)
  }
  await adminPage.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {})
  await adminPage.waitForTimeout(450)
  const closed = await adminPage.evaluate(() => ({
    visible: [...document.querySelectorAll('.el-dialog')].some((d) => d.offsetParent !== null && d.querySelector('.el-dialog__title')?.innerText.includes('新建模板草稿')),
    activeText: document.activeElement?.innerText?.replace(/\s+/g, ' ').slice(0, 40) || '',
    activeClass: document.activeElement?.className || '',
  }))
  ok(!closed.visible, '模板弹窗 Esc 后仍可见')
  ok(closed.activeText.includes('新建模板'), `模板弹窗 Esc 后焦点未回“新建模板”按钮（active=${closed.activeText}|${closed.activeClass}）`)
  await shot(adminPage, 'keyboard-template-closed.png')
  return 'Enter 打开→焦点入弹窗；Tab×4/Shift+Tab×3 未逃逸；Esc 关闭→焦点回“新建模板”'
})

/* ---------------- F. 全局收口 ---------------- */
await step('UI-09', '无未预期 console/pageerror、无 404/5xx、无业务写请求（仅登录 POST /sessions）', async () => {
  ok(consoleIssues.length === 0, `未预期 console/pageerror：${consoleIssues.slice(0, 5).join(' | ')}`)
  ok(httpIssues.length === 0, `未预期 404/5xx：${httpIssues.slice(0, 5).join(' | ')}`)
  ok(writeRequests.length === 0, `出现业务写请求：${writeRequests.slice(0, 8).join(' | ')}`)
  return `console/pageerror=0；404/5xx=0；业务写请求=0（登录 POST /sessions 已豁免）；Edge ${artifacts.edgeVersion}`
})

const summary = {
  generatedAt: new Date().toISOString(),
  base: BASE,
  edge: artifacts.edgeVersion,
  counts: {
    total: results.length,
    pass: results.filter((r) => r.status === 'PASS').length,
    fail: results.filter((r) => r.status === 'FAIL').length,
  },
  results,
  consoleIssues,
  httpIssues,
  writeRequests,
  evidence,
  artifacts,
}
writeFileSync(join(OUT, 'logs', 'browser-checks.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8')
console.log('\n===== SUMMARY =====')
console.log(JSON.stringify({ counts: summary.counts, consoleIssues: consoleIssues.length, httpIssues: httpIssues.length, writeRequests: writeRequests.length, edge: artifacts.edgeVersion }, null, 2))
await adminCtx.close(); await teacherCtx.close(); await studentCtx.close(); await browser.close()
process.exitCode = summary.counts.fail > 0 ? 1 : 0
