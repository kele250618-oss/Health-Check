/**
 * 全链路阶段 D2：三角色页面与扩展 / FR-06 模块只读遍历（Playwright Core + 本机 Edge）
 *
 * 目标（对应共享任务 task-15 / docs/全系统链路跑通执行文件.md 阶段 D）：
 *   1) 管理员：系统治理台、统计分析、账号管理（含批量导入入口）、班级、项目字典、评分规则（GB_2014 展示与校验提示）、
 *      审计、免测与批次总览（含国标上报样例导出入口）、训练模板、食堂供应、食物营养库、模型控制台（渠道/路由/灰度/占位图）、
 *      体测教学视角（/teacher、批次工作台、教师分析页）、通知中心、个人中心。
 *   2) 教师：首页/授权班级与批次、批次工作台（录入/导入/免测入口，只读）、评分与复核页入口、班级分析（小样本抑制/禁用导出）、
 *      计划调整、周报复核、班级成长汇总、训练模板审核、训练处方复核、通知、个人中心；teacher2 未授权 403 态。
 *   3) 学生：首页/历史（分数/报告入口/详情抽屉/趋势）、综合提升（工作台/授权/画像/计划/饮食三场景/周复盘）、
 *      扩展（分层报告/健康筛查/营养参考/附近场所）、通知（公告弹层+公告详情+通知中心）、个人中心。
 *   4) 路由/菜单/权限不误跳：侧栏菜单逐项点击可达并高亮；角色越权跳 /forbidden；未授权教师访问批次 403 不泄露数据；
 *      未登录深链登录回跳。
 *
 * 前置条件（执行前必须由 Lead 确认已恢复普通开发环境）：
 *   - 后端：当前工作区 jar 启动于 18080（.env 默认），前端 dev server 5173，代理 VITE_PROXY_TARGET=http://127.0.0.1:18080；
 *   - 开发库 health_check 已完成 seed（C1 的 browser_flow + growth_flow 之后；或等价演示数据）；
 *   - 固定演示账号可登录（README 种子账号；密码可用 HC_DEMO_PASSWORD 覆盖，默认取 README 的演示口令，脚本不打印口令）；
 *   - GROWTH_ENABLED / EXT_V2_ENABLED 以当前后端实际启动参数为准：脚本自动探测；未启用按「未启用/未验证」记录，
 *     不把未启用模块计为失败，也不声称已验证其真实功能。
 *
 * 只读边界（与阶段 D 约定一致）：
 *   - 不提交任何表单、不点击保存/启用/发布/导入/导出下载/标记已读/生成 AI/生成周报/打卡/确认计划/新增供应；
 *   - 会产生的写留痕仅为系统既有审计：登录 LOGIN、管理员/教师查看分析页写入的 ANALYTICS_* 审计、班级成长小样本查看审计等；
 *   - 不调用真实外部模型（只打开页面，不触发 explain/quality/training/nutrition/lookup 等 POST 生成动作）；
 *   - 不修改旧 E2E 脚本、业务源码、旧证据；证据只写入本脚本输出目录。
 *
 * 运行：
 *   cd tests/e2e && node fullchain_pages_flow.mjs
 * 环境变量：
 *   HC_FRONTEND        前端地址，默认 http://127.0.0.1:5173
 *   HC_EVIDENCE_DIR    证据输出目录（默认 docs/evidence/full-chain-20261227/team/phase-d-pages）
 *   EDGE_PATH          Edge / Chrome 可执行文件（默认自动探测）
 *   HC_DEMO_PASSWORD   覆盖演示口令（默认 README 演示口令；不打印）
 *   HC_HEADED=1        可选，调试时显示浏览器窗口（默认无头）
 *
 * 证据产物（均写入 HC_EVIDENCE_DIR，不覆盖旧证据）：
 *   result.json / summary.md / console-errors.log / api-errors.log / *.png 截图
 *
 * 退出码：0 = 所有已执行路由通过（含「未启用」「未授权」「小样本抑制」「本周无计划」等预期业务态）；1 = 存在失败或致命错误。
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const BASE = (process.env.HC_FRONTEND || 'http://127.0.0.1:5173').replace(/\/+$/, '')
const BASE_ORIGIN = new URL(BASE).origin
const OUT = process.env.HC_EVIDENCE_DIR
  ? (path.isAbsolute(process.env.HC_EVIDENCE_DIR) ? process.env.HC_EVIDENCE_DIR : path.resolve(ROOT, process.env.HC_EVIDENCE_DIR))
  : path.join(ROOT, 'docs', 'evidence', 'full-chain-20261227', 'team', 'phase-d-pages')
fs.mkdirSync(OUT, { recursive: true })

const PASSWORD = process.env.HC_DEMO_PASSWORD || 'Demo@1234'
const VIEWPORT = { width: 1440, height: 1000 }
const STARTED_AT = new Date().toISOString()
const RUN_DATE = new Date().toLocaleString('zh-CN', { hour12: false })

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

/* ============================================================================
 * 基础工具
 * ========================================================================== */

const results = []
const screenshots = []
const expectedApiEvents = []
const globalIssues = []
const fatalErrors = []
const unexpectedErrors = { pageErrors: [], consoleErrors: [], apiErrors: [], requestFailed: [] }
const ENV = { flags: {}, admin: null, teacher1: null, teacher2: null, student: null }
let shotSeq = 0

const MENU = {
  ADMIN: [
    { href: '/admin', label: '系统治理台' },
    { href: '/admin/analytics', label: '统计分析与可视化' },
    { href: '/admin/users', label: '账号管理' },
    { href: '/admin/classes', label: '班级与授权' },
    { href: '/admin/items', label: '项目字典' },
    { href: '/admin/rules', label: '评分规则版本' },
    { href: '/admin/audit', label: '审计日志' },
    { href: '/admin/announcements', label: '系统公告' },
    { href: '/admin/overview', label: '免测与批次总览' },
    { href: '/admin/growth/templates', label: '训练模板录入' },
    { href: '/admin/growth/canteen', label: '食堂菜品与供应' },
    { href: '/admin/growth/foods', label: '食物营养库' },
    { href: '/admin/ext/model-console', label: '模型接入与切换控制台' },
    { href: '/teacher', label: '体测教学视角' },
    { href: '/teacher/growth/class', label: '班级成长汇总（治理视角）' },
  ],
  TEACHER: [
    { href: '/teacher', label: '学生成绩登记' },
    { href: '/teacher/growth/adjustments', label: '计划调整审核' },
    { href: '/teacher/growth/reviews', label: '周报解释复核' },
    { href: '/teacher/growth/class', label: '班级成长汇总' },
    { href: '/teacher/growth/templates', label: '训练模板治理' },
    { href: '/teacher/ext/prescriptions', label: '训练处方复核' },
  ],
  STUDENT: [
    { href: '/student', label: '我的体质档案' },
    { href: '/student/history', label: '历史成绩与对比' },
    { href: '/student/growth', label: '综合提升工作台' },
    { href: '/student/growth/plan', label: '训练计划与打卡' },
    { href: '/student/growth/profile', label: '体质画像与模拟' },
    { href: '/student/growth/meals', label: '饮食营养参考' },
    { href: '/student/growth/reviews', label: '每周复盘周报' },
    { href: '/student/growth/consents', label: '授权设置' },
    { href: '/student/ext/report', label: '体测报告分层解读' },
    { href: '/student/ext/training', label: '健康筛查与训练指南' },
    { href: '/student/ext/nutrition', label: '营养参考搭配' },
    { href: '/student/ext/venues', label: '附近运动场所' },
  ],
}

const ROLE_LABEL = { ADMIN: '管理员', TEACHER: '教师', STUDENT: '学生' }
// AppLayout 的 roleLabel 为「管理员端/教师端/学生端」，侧栏渲染 roleLabel + 「工作区」。
const ROLE_WORKSPACE = { ADMIN: '管理员端工作区', TEACHER: '教师端工作区', STUDENT: '学生端工作区' }
const ROLE_TOP_ROLE = { ADMIN: '管理员端', TEACHER: '教师端', STUDENT: '学生端' }

function log(msg) {
  console.log(msg)
}
function expect(cond, msg) {
  if (!cond) throw new Error('断言失败：' + msg)
}
function expectText(text, needle, label = '页面') {
  expect(typeof text === 'string' && text.includes(needle), `${label}应包含「${needle}」`)
}
function expectAnyText(text, needles, label = '页面') {
  const hit = needles.find((n) => text.includes(n))
  expect(!!hit, `${label}应包含以下任一文案：${needles.join(' / ')}`)
}
function expectNotText(text, needle, label = '页面') {
  expect(!text.includes(needle), `${label}不应出现「${needle}」`)
}
function expectRegex(text, re, label = '页面') {
  expect(re.test(text), `${label}应匹配 ${re}`)
}
function expectVisible(locator, label) {
  return locator.first().isVisible().then((v) => expect(v, `应可见：${label}`))
}
async function expectHidden(locator, label) {
  const v = await locator.first().isVisible().catch(() => false)
  expect(!v, `应不可见：${label}`)
}
function slug(v) {
  return String(v).replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item'
}
function nowIso() {
  return new Date().toISOString()
}

/** 路由/菜单无障碍等待：先等网络空闲，再等页面内所有骨架屏消失（不强制要求 .page-head，便于 403/404 场景）。 */
async function waitReady(page, { network = true } = {}) {
  if (network) await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {})
  await page
    .waitForFunction(
      () => {
        const loading = [...document.querySelectorAll('.state-panel--loading')].some((el) => {
          try {
            return el.offsetParent !== null
          } catch {
            return false
          }
        })
        return !loading
      },
      null,
      { timeout: 22000 },
    )
    .catch(() => {})
  await page.waitForTimeout(450)
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
  await page.waitForTimeout(200)
}

async function heading(page) {
  return (await page.locator('.page-head h1').first().innerText().catch(() => '')).trim()
}
async function contentText(page) {
  const loc = page.locator('.content').first()
  if (await loc.count()) return (await loc.innerText()).trim()
  return (await page.locator('body').innerText()).trim()
}
async function bodyText(page) {
  return (await page.locator('body').innerText()).trim()
}
async function visibleErrorPanels(page) {
  const loc = page.locator('.state-panel--error')
  const n = await loc.count()
  const out = []
  for (let i = 0; i < n; i += 1) {
    const el = loc.nth(i)
    if (await el.isVisible().catch(() => false)) out.push((await el.innerText()).trim())
  }
  return out
}
async function visibleEmptyPanels(page) {
  const loc = page.locator('.state-panel--empty')
  const n = await loc.count()
  const out = []
  for (let i = 0; i < n; i += 1) {
    const el = loc.nth(i)
    if (await el.isVisible().catch(() => false)) out.push((await el.innerText()).trim())
  }
  return out
}
async function assertErrorPanel(page, needles, label) {
  const panels = await visibleErrorPanels(page)
  expect(panels.length > 0, `${label}应显示错误/禁用提示`)
  const joined = panels.join('\n')
  for (const n of needles) expectText(joined, n, label + '错误提示')
  return joined
}
async function assertEmptyPanel(page, needles, label) {
  const panels = await visibleEmptyPanels(page)
  expect(panels.length > 0, `${label}应显示空态/业务态提示`)
  const joined = panels.join('\n')
  for (const n of needles) expectText(joined, n, label + '提示')
  return joined
}

/* ---------- 网络/控制台错误采集 ---------- */

function isApiUrl(url) {
  if (!url) return false
  try {
    const u = new URL(url, BASE)
    return u.origin === BASE_ORIGIN && u.pathname.startsWith('/api/')
  } catch {
    return false
  }
}
function apiPath(url) {
  try {
    return new URL(url, BASE).pathname
  } catch {
    return String(url || '')
  }
}
function attachCollectors(page) {
  page.__errors = { console: [], pageerror: [], api: [], requestfailed: [] }
  page.on('pageerror', (err) => page.__errors.pageerror.push(String((err && err.message) || err)))
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    let loc = {}
    try {
      loc = msg.location() || {}
    } catch {
      loc = {}
    }
    page.__errors.console.push({ text: msg.text(), url: loc.url || '' })
  })
  page.on('response', (res) => {
    const url = res.url()
    if (!isApiUrl(url)) return
    if (res.status() >= 400) {
      page.__errors.api.push({ status: res.status(), method: res.request().method(), path: apiPath(url), url })
    }
  })
  page.on('requestfailed', (req) => {
    const url = req.url()
    if (!isApiUrl(url)) return
    // SSE 通知流是长连接：页面导航/关闭时浏览器会以 net::ERR_ABORTED 终止，属预期，不计为请求失败。
    if (apiPath(url) === '/api/v1/notifications/stream') return
    page.__errors.requestfailed.push({
      method: req.method(),
      path: apiPath(url),
      failure: (req.failure() && req.failure().errorText) || 'failed',
    })
  })
}
function resetErrors(page) {
  if (!page.__errors) attachCollectors(page)
  page.__errors = { console: [], pageerror: [], api: [], requestfailed: [] }
}
function ruleMatches(rule, status, p) {
  if (!rule || !Array.isArray(rule.statuses) || !rule.statuses.includes(status)) return false
  if (!rule.test) return true
  return typeof rule.test === 'function' ? !!rule.test(p) : rule.test.test(p)
}
function expectedApiMatch(route, status, p) {
  const rules = (route && route.expectedApi) || []
  return rules.find((r) => ruleMatches(r, status, p)) || null
}
function isExpectedApi(route, status, p) {
  return !!expectedApiMatch(route, status, p)
}
function isExpectedConsoleError(err, route) {
  const text = err.text || ''
  const url = err.url || ''
  const m = text.match(/Failed to load resource: the server responded with a status of (\d{3})/)
  if (m) {
    const status = Number(m[1])
    // 401/403/404/409 等业务预期错误：console 的 “Failed to load resource” 只在对应路由的
    // expectedApi 规则命中时豁免（周报无计划 409、未授权 403 等），其余仍判为未预期。
    if (isApiUrl(url) && isExpectedApi(route, status, apiPath(url))) return true
    if (status === 401 || status === 403 || status === 404) {
      if (isApiUrl(url)) return false
      if (!url) return ((route && route.expectedApi) || []).some((r) => r.statuses.includes(status))
      // 静态资源/外部图片 404 等不影响系统链路判定
      return true
    }
    return false
  }
  if (url && !isApiUrl(url) && !url.startsWith(BASE)) return true
  return false
}
function errorSummaryForEntry(page, route) {
  const errs = page.__errors || { console: [], pageerror: [], api: [], requestfailed: [] }
  return {
    pageErrors: [...errs.pageerror],
    consoleErrors: errs.console.filter((e) => !isExpectedConsoleError(e, route)),
    apiErrors: errs.api.filter((e) => !isExpectedApi(route, e.status, e.path)),
    requestFailed: [...errs.requestfailed],
  }
}
function recordUnexpected(entry, summary) {
  for (const m of summary.pageErrors || []) unexpectedErrors.pageErrors.push({ role: entry.role, key: entry.key, message: m })
  for (const e of summary.consoleErrors || []) unexpectedErrors.consoleErrors.push({ role: entry.role, key: entry.key, text: e.text, url: e.url })
  for (const e of summary.apiErrors || []) unexpectedErrors.apiErrors.push({ role: entry.role, key: entry.key, status: e.status, method: e.method, path: e.path })
  for (const e of summary.requestFailed || []) unexpectedErrors.requestFailed.push({ role: entry.role, key: entry.key, method: e.method, path: e.path, failure: e.failure })
}

function checkErrors(page, route, entry) {
  const errs = page.__errors || { console: [], pageerror: [], api: [], requestfailed: [] }
  for (const e of errs.api) {
    const match = expectedApiMatch(route, e.status, e.path)
    if (match) {
      expectedApiEvents.push({
        role: entry.role,
        key: entry.key,
        status: e.status,
        method: e.method,
        path: e.path,
        reason: match.reason || '预期错误',
      })
    }
  }
  const summary = errorSummaryForEntry(page, route)
  recordUnexpected(entry, summary)
  const problems = []
  if (summary.pageErrors.length) problems.push('pageerror: ' + summary.pageErrors.join(' | '))
  if (summary.consoleErrors.length) {
    problems.push(
      'console: ' +
        summary.consoleErrors
          .map((e) => `${String(e.text).slice(0, 220)}${e.url ? ` @ ${e.url}` : ''}`)
          .join(' | '),
    )
  }
  if (summary.apiErrors.length) {
    problems.push('API: ' + summary.apiErrors.map((e) => `${e.status} ${e.method} ${e.path}`).join(' | '))
  }
  if (summary.requestFailed.length) {
    problems.push('请求失败: ' + summary.requestFailed.map((e) => `${e.method} ${e.path} ${e.failure}`).join(' | '))
  }
  if (problems.length) throw new Error(problems.join('；'))
}

/* ---------- 截图 ---------- */

function prepShot(page) {
  return page.evaluate(() => {
    window.scrollTo(0, 0)
    const old = document.getElementById('hc-d2-shot-style')
    if (old) old.remove()
    const style = document.createElement('style')
    style.id = 'hc-d2-shot-style'
    style.textContent = [
      '*{animation:none!important;transition:none!important;scroll-behavior:auto!important}',
      '.topbar{position:static!important}',
      '.review-side{position:static!important}',
      '.class-list{position:static!important}',
      '.el-message{display:none!important}',
    ].join('\n')
    document.head.appendChild(style)
  })
}
async function shotFor(page, entry, name, fullPage = true) {
  const file = `${String(++shotSeq).padStart(2, '0')}-${slug(name)}.png`
  try {
    if (fullPage) await prepShot(page)
    await page.screenshot({ path: path.join(OUT, file), fullPage })
    screenshots.push({ file, role: entry ? entry.role : '', key: entry ? entry.key : '', fullPage })
    if (entry) {
      entry.shots = entry.shots || []
      entry.shots.push(file)
      entry.screenshot = file
    }
    return file
  } catch (err) {
    if (entry) entry.notes.push('截图失败：' + err.message)
    return null
  } finally {
    if (fullPage) {
      await page.evaluate(() => document.getElementById('hc-d2-shot-style')?.remove()).catch(() => {})
    }
  }
}

/* ---------- 通用交互 ---------- */

async function apiGet(page, apiPathname) {
  return page.evaluate(async (p) => {
    try {
      const res = await fetch('/api/v1' + p, {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      })
      const text = await res.text()
      let body = null
      try {
        body = text ? JSON.parse(text) : null
      } catch {
        body = text.slice(0, 500)
      }
      return { status: res.status, body }
    } catch (err) {
      return { status: 0, body: String((err && err.message) || err) }
    }
  }, apiPathname)
}

async function gotoPath(page, pathname, { ready = true } = {}) {
  await page.goto(BASE + pathname, { waitUntil: 'domcontentloaded', timeout: 30000 })
  if (ready) await waitReady(page)
}

async function pageBasics(page, { headingEquals = null, headingIncludes = [], headingRegex = null } = {}) {
  const h1Loc = page.locator('.page-head h1').first()
  await h1Loc.waitFor({ state: 'visible', timeout: 10000 })
  // PageHeader 的 h1 形如 <h1><span>{{title}}</span><slot name="title-right"/></h1>；
  // title-right 内的按钮文案（如“口径与约束”“校验与约束”）不应并入页面标题比较。
  const titleSpan = h1Loc.locator('span').first()
  const h1 = ((await titleSpan.count()) > 0 ? await titleSpan.innerText() : await h1Loc.innerText()).trim()
  const text = await contentText(page)
  expect(h1.length > 0, '页面标题为空')
  expect(!h1.includes('页面不存在'), '命中了 404 页面')
  if (headingEquals !== null) expect(h1 === headingEquals, `页面标题应为「${headingEquals}」，实际「${h1}」`)
  for (const s of headingIncludes) expectText(h1, s, '页面标题')
  if (headingRegex) expectRegex(h1, headingRegex, '页面标题')
  return { h1, text, pathname: new URL(page.url()).pathname }
}

async function getMenuItems(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('.sidebar .menu-item')].map((a) => ({
      href: a.getAttribute('href') || '',
      label: (a.querySelector('.menu-item__label')?.textContent || '').trim(),
    })),
  )
}

async function auditMenu(page, role) {
  const expected = MENU[role]
  const actual = await getMenuItems(page)
  const sideText = await page.locator('.sidebar').innerText()
  expectText(sideText, ROLE_WORKSPACE[role], '侧栏角色工作区')
  expect(actual.length === expected.length, `菜单项数量应为 ${expected.length}，实际 ${actual.length}（${actual.map((a) => a.label).join('、')}）`)
  for (const e of expected) {
    const found = actual.find((a) => a.href === e.href)
    expect(!!found, `侧栏缺少菜单入口：${e.label}（${e.href}）`)
    expect(found.label === e.label, `菜单文案不符：期望「${e.label}」，实际「${found.label}」`)
  }
  const extra = actual.filter((a) => !expected.some((e) => e.href === a.href))
  expect(extra.length === 0, `侧栏出现未预期菜单：${extra.map((a) => `${a.label}(${a.href})`).join('、')}`)
  return { count: actual.length, labels: actual.map((a) => a.label) }
}

async function menuGoto(page, entry, href, label) {
  const link = page.locator(`.menu-item[href="${href}"]`).first()
  await link.waitFor({ state: 'visible', timeout: 8000 })
  await link.click()
  await page.waitForURL((url) => url.pathname === href, { timeout: 15000 })
  await waitReady(page)
  const active = await link.evaluate((el) => el.classList.contains('menu-item--active')).catch(() => false)
  expect(active, `菜单「${label}」在 ${href} 未高亮`)
  entry.viaMenu = true
  entry.menuHref = href
  entry.menuLabel = label
}

async function pickSelect(page, selectLocator, optionText) {
  await selectLocator.first().scrollIntoViewIfNeeded().catch(() => {})
  await selectLocator.first().click()
  const dropdown = page.locator('.el-select-dropdown:visible').last()
  await dropdown.waitFor({ state: 'visible', timeout: 8000 })
  const option = dropdown.locator('.el-select-dropdown__item', { hasText: optionText }).first()
  await option.waitFor({ state: 'visible', timeout: 8000 })
  await option.click()
  await page.waitForTimeout(300)
}

function visibleDialog(page, titleText) {
  return page.locator('.el-dialog:visible').filter({ hasText: titleText }).first()
}
async function closeDialogByButton(dialog, buttonName) {
  await dialog.getByRole('button', { name: buttonName, exact: true }).first().click()
  await dialog.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {})
  await pageWait(dialog, 150)
}
async function pageWait(locator, ms) {
  await locator.page().waitForTimeout(ms)
}

function matchPath(actual, expected) {
  if (!expected) return true
  if (expected instanceof RegExp) return expected.test(actual)
  if (typeof expected === 'function') return !!expected(actual)
  return actual === expected
}

/* ---------- 路由执行器 ---------- */

function resolveExpectedApi(route, ctx) {
  try {
    const raw = typeof route.expectedApi === 'function' ? route.expectedApi(ctx) : route.expectedApi
    return Array.isArray(raw) ? raw : []
  } catch (err) {
    globalIssues.push(`解析 expectedApi 失败（${route.key}）：${err.message}`)
    return []
  }
}

async function executeRoute(page, role, route, ctx) {
  const entry = {
    role,
    kind: route.kind || 'route',
    key: route.key,
    label: route.label || route.key,
    path: route.pathText || (typeof route.expectedPath === 'string' ? route.expectedPath : String(route.expectedPath || '')),
    status: 'PASS',
    category: 'passed',
    state: '',
    notes: [],
    viaMenu: false,
    error: '',
    shots: [],
    startedAt: nowIso(),
  }
  results.push(entry)
  resetErrors(page)
  const t0 = Date.now()
  const resolved = { ...route, expectedApi: resolveExpectedApi(route, ctx) }
  let failure = null
  try {
    await route.run(page, ctx, entry)
  } catch (err) {
    failure = err
  }
  let actualPath = ''
  try {
    actualPath = new URL(page.url()).pathname
  } catch {
    actualPath = ''
  }
  entry.pathActual = actualPath
  if (!failure && route.expectedPath && !matchPath(actualPath, route.expectedPath)) {
    failure = new Error(`路由不符：期望 ${String(route.expectedPath)}，实际 ${actualPath}`)
  }
  if (!failure) {
    try {
      checkErrors(page, resolved, entry)
    } catch (err) {
      failure = err
    }
  } else {
    entry.errors = errorSummaryForEntry(page, resolved)
  }
  if (failure) {
    entry.status = 'FAIL'
    entry.category = 'failed'
    entry.error = failure.message
    if (!entry.errors) {
      entry.errors = errorSummaryForEntry(page, resolved)
      recordUnexpected(entry, entry.errors)
    }
    try {
      await shotFor(page, entry, `FAIL-${role}-${entry.key}`, false)
    } catch {
      // 失败态截图失败不覆盖原始错误
    }
    log(`  ✗ [${role}] ${entry.label}：${entry.error}`)
  } else {
    entry.status = entry.category === 'disabled' ? 'DISABLED' : 'PASS'
    log(`  ${entry.category === 'disabled' ? '∅' : '✓'} [${role}] ${entry.label}${entry.state ? ' · ' + entry.state : ''}`)
  }
  entry.durationMs = Date.now() - t0
  return entry
}

async function runRoute(page, role, route, ctx) {
  return executeRoute(page, role, route, ctx)
}
async function runCheck(page, role, route, ctx) {
  return executeRoute(page, role, { kind: 'check', ...route }, ctx)
}

/* ---------- 角色登录 ---------- */

async function waitLoginReady(page) {
  await page.locator('.login-submit').waitFor({ state: 'visible', timeout: 15000 })
  await page
    .waitForFunction(
      () =>
        document.querySelectorAll('.account').length > 0 ||
        document.body.innerText.includes('当前环境未开放演示账号') ||
        !!document.querySelector('.state-panel--error'),
      null,
      { timeout: 8000 },
    )
    .catch(() => {})
  await page.waitForTimeout(350)
}

async function submitLogin(page, login) {
  await waitLoginReady(page)
  const card = page.locator('.account', { hasText: login }).first()
  if ((await card.count()) > 0 && (await card.isVisible().catch(() => false))) {
    await card.click()
  } else {
    await page.locator('input[autocomplete="username"]').fill(login)
    await page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
  }
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20000 })
  await waitReady(page)
}

async function assertRoleChrome(page, role) {
  const text = await bodyText(page)
  expectText(text, ROLE_TOP_ROLE[role], '顶栏角色标识')
  expectText(text, ROLE_WORKSPACE[role], '侧栏角色工作区')
  const userText = (await page.locator('.topbar__user-text strong').first().innerText().catch(() => '')).trim()
  expect(userText.length > 0, '顶栏用户区显示名不应为空')
  // 00:10 后顶栏改为「账户菜单」：button.topbar__account-trigger + #account-menu（个人中心/切换账号/退出登录）。
  // 兼容旧版直链与新版菜单：优先要求账户菜单触发器存在；若为旧版直链则退化为 href=/account 检查。
  const trigger = page.locator('.topbar__user.topbar__account-trigger, .topbar__user').first()
  expect((await trigger.count()) > 0, '顶栏应显示账户菜单触发区')
  const isMenuTrigger = await trigger.evaluate((el) => el.getAttribute('aria-controls') === 'account-menu' || el.classList.contains('topbar__account-trigger')).catch(() => false)
  if (!isMenuTrigger) {
    expect((await trigger.getAttribute('href').catch(() => null)) === '/account', '旧版顶栏用户区应链接到 /account 个人中心')
  }
  expect((await page.locator('.topbar__bell').count()) === 1, '顶栏应显示公告铃铛')
  return userText
}

/** 打开顶栏账户菜单（00:10 后新 UI），核对菜单项后点击「个人中心」进入 /account；不触碰切换账号/退出登录。 */
async function openAccountMenuAndGoCenter(page, entry) {
  const trigger = page.locator('.topbar__account-trigger, .topbar__user').first()
  await trigger.click()
  const menu = page.locator('#account-menu').first()
  await menu.waitFor({ state: 'visible', timeout: 6000 })
  const mtext = await menu.innerText()
  for (const s of ['个人中心', '切换账号', '退出登录']) expectText(mtext, s, '账户菜单')
  // 菜单/触发器均不应出现旧版直链跳转；点击「个人中心」应进入 /account
  await menu.getByRole('menuitem', { name: '个人中心', exact: true }).click()
  await page.waitForURL((url) => url.pathname === '/account', { timeout: 10000 })
  await waitReady(page)
  if (entry) {
    entry.notes.push('通过顶栏账户菜单点击「个人中心」进入 /account（未点击切换账号/退出登录）。')
  }
}

async function loginFlow(browser, role, login) {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'zh-CN' })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  page.setDefaultNavigationTimeout(30000)
  attachCollectors(page)
  const ctx = { role, login, context }
  return { context, page, ctx }
}

async function doLogin(page, role, login, landing) {
  await gotoPath(page, '/login', { ready: false })
  await submitLogin(page, login)
  const actual = new URL(page.url()).pathname
  expect(actual.startsWith(landing), `登录后应进入 ${landing}，实际 ${actual}`)
  await waitReady(page)
  const displayName = await assertRoleChrome(page, role)
  return displayName
}

/* ---------- 业务态判定辅助 ---------- */

function consentActive(student, purpose) {
  return !!(student && student.consents && student.consents[purpose] === 'ACTIVE')
}

/** 分析页（管理员/教师）状态：KPI 是否可见、导出按钮是否禁用、是否小样本抑制。 */
async function analyticsUiState(page) {
  const kpi = await page.locator('.kpi-grid').first().isVisible().catch(() => false)
  const exportBtn = page.locator('.page-head__actions button', { hasText: '导出 CSV' }).first()
  const exportVisible = await exportBtn.isVisible().catch(() => false)
  const exportDisabled = exportVisible ? await exportBtn.isDisabled().catch(() => null) : null
  const text = await contentText(page)
  const suppressed = !kpi && /已隐藏|暂无有效/.test(text)
  return { kpi, exportVisible, exportDisabled, suppressed, text }
}

/* ============================================================================
 * 管理员端
 * ========================================================================== */

function buildAdminRoutes(env) {
  const flags = env.flags
  const admin = env.admin
  const growthDisabled = flags.growthEnabled === false
  const extDisabled = flags.extEnabled === false
  const growthExpect = growthDisabled
    ? [{ statuses: [403], test: /\/growth\//, reason: 'GROWTH_ENABLED=false（未启用，403 预期）' }]
    : []
  const extExpect = extDisabled
    ? [{ statuses: [403], test: /\/ext\//, reason: 'EXT_V2_ENABLED=false（未启用，403 预期）' }]
    : []
  const extConsoleExpect = extDisabled
    ? [...extExpect]
    : growthDisabled
      ? [{ statuses: [403], test: /\/growth\/ai\/model/, reason: 'GROWTH 未启用时成长模型路由只读探测 403 预期' }]
      : []
  const preferredBatch = admin.preferredBatch
  const batchId = preferredBatch ? preferredBatch.id : 1
  const batchName = preferredBatch ? preferredBatch.name : ''
  const gbRule = admin.gbRule
  const gbRuleId = gbRule ? gbRule.id : null
  const growthClassExpect = growthDisabled ? [...growthExpect] : []

  return [
    /* ---- 菜单可达性 ---- */
    {
      key: 'menu-admin',
      label: '侧栏菜单项与角色工作区',
      pathText: '侧栏菜单',
      expectedPath: '/admin',
      run: async (page, ctx, entry) => {
        const info = await auditMenu(page, 'ADMIN')
        entry.state = `菜单 ${info.count} 项与 AppLayout 一致`
      },
    },

    /* ---- 管理员：系统治理台 ---- */
    {
      key: 'admin-home',
      label: '系统治理台',
      expectedPath: '/admin',
      menu: { href: '/admin', label: '系统治理台' },
      run: async (page, ctx, entry) => {
        await menuGoto(page, entry, '/admin', '系统治理台')
        const { text } = await pageBasics(page, { headingEquals: '系统治理台' })
        for (const s of ['演示规则提示', '评分规则版本', '最近审计动态', '账号总数', '新建评分规则', '全部规则', 'GB_2014', 'DEMO_2024']) {
          expectText(text, s, '治理台')
        }
        const ruleRows = await page.locator('.rule-row').count()
        expect(ruleRows > 0, '治理台应展示评分规则版本列表')
        entry.state = `规则版本行 ${ruleRows} 个；含 GB_2014 与 DEMO_2024`
        await shotFor(page, entry, 'admin-home')
      },
    },

    /* ---- 管理员：统计分析与可视化（FR-06） ---- */
    {
      key: 'admin-analytics',
      label: '统计分析与可视化（DEMO/GB、抑制/禁用导出）',
      expectedPath: '/admin/analytics',
      menu: { href: '/admin/analytics', label: '统计分析与可视化' },
      run: async (page, ctx, entry) => {
        await menuGoto(page, entry, '/admin/analytics', '统计分析与可视化')
        const { text } = await pageBasics(page, { headingEquals: '全校体测数据治理与群体分析' })
        for (const s of ['规则版本', '学期', '班级', '聚合维度', '当前范围', '规则版本覆盖', '模型与报告质量（聚合）', '口径说明', '导出 CSV', '打印本页']) {
          expectText(text, s, '管理员分析页')
        }
        expectText(text, '不提供个人排名', '管理员分析页')
        expectText(text, '小样本抑制时不导出图表 PNG', '管理员分析页')
        const first = await analyticsUiState(page)
        const firstRule = first.text.match(/(DEMO_2024|GB_2014) v\d+/)
        expect(!!firstRule, '页面应显示当前规则版本（DEMO_2024/GB_2014）')
        const firstCode = firstRule[1]
        if (first.suppressed) {
          expect(first.exportDisabled === true, '小样本抑制时「导出 CSV」应禁用')
          expectRegex(first.text, /已隐藏|暂无有效/, '管理员分析页抑制态')
        } else {
          expect(first.kpi === true, '非抑制态应展示 KPI 指标区')
          expect(first.exportDisabled === false, '有有效样本时「导出 CSV」应可用')
        }
        // 图表数据表回退：「规则版本覆盖」治理图在抑制态仍保留，可展开等价数据表（不依赖 Canvas 读图）
        const coverageCard = page.locator('.chart-card', { hasText: '规则版本覆盖' }).first()
        await coverageCard.waitFor({ state: 'visible', timeout: 8000 })
        const coverageTableToggle = coverageCard.locator('.echart__toggle', { hasText: '查看数据表' }).first()
        await coverageTableToggle.waitFor({ state: 'visible', timeout: 8000 })
        await coverageTableToggle.click()
        await page.waitForTimeout(350)
        const table = coverageCard.locator('.echart__table:visible').first()
        await table.waitFor({ state: 'visible', timeout: 5000 })
        const tableText = await table.innerText()
        expectText(tableText, '规则版本', '图表数据表')
        expectAnyText(tableText, ['GB_2014', 'DEMO_2024'], '图表数据表')
        // 数据表在侧边抽屉中展示：读取后关闭抽屉，避免遮罩拦截后续筛选与截图
        await page.keyboard.press('Escape')
        await page.waitForTimeout(700)
        if (first.suppressed) {
          expect((await page.locator('.echart__toggle', { hasText: '导出 PNG' }).count()) === 0, '小样本抑制时不应提供图表 PNG 导出按钮')
        } else {
          expect((await page.locator('.echart__toggle', { hasText: '导出 PNG' }).count()) > 0, '非抑制态应提供图表 PNG 导出按钮')
        }
        await shotFor(page, entry, 'admin-analytics-default')

        // 切换 DEMO ↔ GB 规则版本（筛选交互 + 另一规则版本治理态）
        const targetCode = firstCode === 'GB_2014' ? 'DEMO_2024' : 'GB_2014'
        let field = page.locator('.analytics-toolbar__field:has(label[for="admin-rule-set"]) .el-select, #admin-rule-set').first()
        if ((await field.count()) === 0) field = page.locator('.analytics-toolbar__field .el-select').first()
        expect((await field.count()) > 0, '未找到规则版本筛选控件')
        const respPromise = page
          .waitForResponse((r) => r.url().includes('/api/v1/analytics/admin/overview') && r.request().method() === 'GET', { timeout: 20000 })
          .catch(() => null)
        await pickSelect(page, field, targetCode)
        await respPromise
        await page.waitForTimeout(900)
        await page.waitForFunction((code) => document.querySelector('.analytics-toolbar__summary')?.textContent?.includes(code), targetCode, { timeout: 12000 }).catch(() => {})
        await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
        await page.waitForTimeout(400)
        const second = await analyticsUiState(page)
        expectText(second.text, targetCode, '切换规则版本后的分析页')
        expectRegex(second.text, new RegExp(`${targetCode} v\\d+`), '切换规则版本后的上下文')
        if (second.suppressed) {
          expect(second.exportDisabled === true, `切换到 ${targetCode} 后抑制态「导出 CSV」应禁用`)
          expectRegex(second.text, /已隐藏|暂无有效/, `${targetCode} 抑制态`)
        } else {
          expect(second.kpi === true, `切换到 ${targetCode} 后非抑制态应展示 KPI`)
          expect(second.exportDisabled === false, `切换到 ${targetCode} 后「导出 CSV」应可用`)
        }
        expectNotText(second.text, '学生甲', '管理员分析页')
        expectNotText(second.text, 'student_a', '管理员分析页')
        entry.state = `${firstCode}→${targetCode}；${first.suppressed ? '默认抑制' : '默认可导出'}；${second.suppressed ? '切换后抑制' : '切换后可导出'}；小样本治理区+数据表回退已验证`
        entry.notes.push('查看分析页会写入 ANALYTICS_* 审计（系统既有留痕）；未触发 CSV/PNG 下载。')
        await shotFor(page, entry, 'admin-analytics-switched')
      },
    },

    /* ---- 管理员：账号管理 ---- */
    {
      key: 'admin-users',
      label: '账号管理（列表/分页/批量导入入口）',
      expectedPath: '/admin/users',
      menu: { href: '/admin/users', label: '账号管理' },
      run: async (page, ctx, entry) => {
        await menuGoto(page, entry, '/admin/users', '账号管理')
        const { text } = await pageBasics(page, { headingEquals: '账号与角色' })
        for (const s of ['批量导入', '新建账号', '全部角色', '当前账号', '系统管理员', 'student_a']) {
          expectText(text, s, '账号管理页')
        }
        expect(
          await page.locator('input[placeholder="搜索姓名或账号"]').first().isVisible().catch(() => false),
          '账号管理页应显示「搜索姓名或账号」输入框',
        )
        expectRegex(text, /共 \d+ 个账号/, '账号管理页')
        expect(await page.locator('.el-pagination').first().isVisible().catch(() => false), '账号管理页应显示分页控件')
        const rows = await page.locator('.el-table__row').count()
        expect(rows > 0, '账号管理页应展示账号列表')
        // 批量导入入口（只打开弹层，不预检/不导入）
        await page.getByRole('button', { name: '批量导入', exact: true }).click()
        const dialog = visibleDialog(page, '批量导入账号（CSV）')
        await dialog.waitFor({ state: 'visible', timeout: 8000 })
        const dtext = await dialog.innerText()
        for (const s of ['预检', '预检（不写库）', '导入有效行', '登录名,姓名,角色,密码,性别,年级']) {
          expectText(dtext, s, '批量导入弹层')
        }
        expect(await dialog.getByRole('button', { name: '导入有效行', exact: true }).isDisabled(), '未预检时「导入有效行」应禁用')
        expect(await dialog.getByRole('button', { name: '预检（不写库）', exact: true }).isDisabled(), '内容为空时「预检（不写库）」应禁用')
        await shotFor(page, entry, 'admin-users-import-dialog', false)
        await closeDialogByButton(dialog, '取消')
        entry.state = `账号行 ${rows} 个；分页与批量导入弹层可达（未预检/未写库）`
        await shotFor(page, entry, 'admin-users')
      },
    },

    /* ---- 管理员：班级与授权 ---- */
    {
      key: 'admin-classes',
      label: '班级与授权',
      expectedPath: '/admin/classes',
      menu: { href: '/admin/classes', label: '班级与授权' },
      run: async (page, ctx, entry) => {
        await menuGoto(page, entry, '/admin/classes', '班级与授权')
        const { text } = await pageBasics(page, { headingEquals: '班级归属与教师授权' })
        for (const s of ['全部班级', '班级档案', '班级学生', '授权教师', '加入学生', '授权教师', 'teacher1', 'student_a']) {
          expectText(text, s, '班级与授权页')
        }
        expectAnyText(text, ['分组', '班级学生'], '班级与授权页')
        // 打开「加入学生」弹层（只读候选列表），不添加
        await page.getByRole('button', { name: '加入学生', exact: true }).click()
        const dialog = visibleDialog(page, '加入学生')
        await dialog.waitFor({ state: 'visible', timeout: 8000 })
        const dtext = await dialog.innerText()
        expectText(dtext, '仅列出尚未归属任何班级且已启用的学生账号', '加入学生弹层')
        await shotFor(page, entry, 'admin-classes-add-dialog', false)
        await closeDialogByButton(dialog, '取消')
        entry.state = '班级档案、学生/教师授权名单与加入学生弹层可达（未写库）'
        await shotFor(page, entry, 'admin-classes')
      },
    },

    /* ---- 管理员：项目字典 ---- */
    {
      key: 'admin-items',
      label: '项目字典',
      expectedPath: '/admin/items',
      menu: { href: '/admin/items', label: '项目字典' },
      run: async (page, ctx, entry) => {
        await menuGoto(page, entry, '/admin/items', '项目字典')
        const { text } = await pageBasics(page, { headingEquals: '体测项目与计量单位' })
        for (const s of ['口径与约束', '项目编码', '项目名称', '单位 / 精度']) {
          expectText(text, s, '项目字典页')
        }
        expect(
          await page.locator('input[placeholder="搜索项目名称、编码、分类、学段或标准来源"]').first().isVisible().catch(() => false),
          '项目字典页应显示搜索输入框',
        )
        expectAnyText(text, ['run50', 'bmi', 'jump', 'sit_reach', '50 米跑'], '项目字典页')
        expectRegex(text, /共 \d+ \/ \d+ 个项目/, '项目字典页')
        const rows = await page.locator('.el-table__row').count()
        expect(rows > 0, '项目字典应展示项目列表')
        // 口径与约束弹层（UI 弹窗）
        await page.locator('button.constraint-badge').first().click()
        const dialog = visibleDialog(page, '项目字典口径与维护约束')
        await dialog.waitFor({ state: 'visible', timeout: 8000 })
        const dtext = await dialog.innerText()
        for (const s of ['标准依据', '国家学生体质健康标准（2014年修订）', '维护约束', 'CSV 预检中单位与项目字典不一致会直接报错']) {
          expectText(dtext, s, '项目字典约束弹层')
        }
        await shotFor(page, entry, 'admin-items-constraint-dialog', false)
        await closeDialogByButton(dialog, '知道了')
        entry.state = `项目行 ${rows} 个；口径与约束弹层可达`
        await shotFor(page, entry, 'admin-items')
      },
    },

    /* ---- 管理员：评分规则列表 + 校验约束弹层 ---- */
    {
      key: 'admin-rules',
      label: '评分规则版本（GB_2014 展示/校验提示）',
      expectedPath: '/admin/rules',
      menu: { href: '/admin/rules', label: '评分规则版本' },
      run: async (page, ctx, entry) => {
        await menuGoto(page, entry, '/admin/rules', '评分规则版本')
        const { text } = await pageBasics(page, { headingEquals: '评分规则与版本治理' })
        for (const s of ['校验与约束', '新建规则', 'GB_2014', 'DEMO_2024', '全部版本', '已启用（只读）']) {
          expectText(text, s, '评分规则列表')
        }
        expectRegex(text, /1004 条区间/, '评分规则列表')
        expectText(text, '国家学生体质健康标准（2014年修订）大学组', '评分规则列表')
        // 校验与约束弹层
        await page.locator('button.constraint-badge').first().click()
        const dialog = visibleDialog(page, '评分规则校验与版本约束')
        await dialog.waitFor({ state: 'visible', timeout: 8000 })
        const dtext = await dialog.innerText()
        for (const s of ['版本管理约束', '校验与数据约束', '权重合计必须等于 1.0000', '每个区间必须存在可录入样例', '正式规则还必须完整配置封顶']) {
          expectText(dtext, s, '评分规则约束弹层')
        }
        await shotFor(page, entry, 'admin-rules-constraint-dialog', false)
        await closeDialogByButton(dialog, '知道了')
        entry.state = 'GB_2014（1004 条区间/8 分组）与 DEMO_2024 展示；校验约束弹层可达'
        await shotFor(page, entry, 'admin-rules')
      },
    },

    /* ---- 管理员：GB_2014 规则详情（从列表点击进入） ---- */
    {
      key: 'admin-rule-gb',
      label: 'GB_2014 规则详情（只读/校验提示）',
      expectedPath: (p) => /^\/admin\/rules\/\d+$/.test(p),
      pathText: '/admin/rules/:id（GB_2014）',
      run: async (page, ctx, entry) => {
        await menuGoto(page, entry, '/admin/rules', '评分规则版本')
        const row = page.locator('.el-table__row', { hasText: 'GB_2014' }).first()
        await row.waitFor({ state: 'visible', timeout: 8000 })
        await row.getByRole('button', { name: '查看版本', exact: true }).click()
        await page.waitForURL((url) => /^\/admin\/rules\/\d+$/.test(url.pathname), { timeout: 12000 })
        await waitReady(page)
        const { text, pathname } = await pageBasics(page, { headingIncludes: ['GB_2014 v1', '国家学生体质健康标准'] })
        for (const s of ['只读：已启用版本不可编辑', '该版本已启用（启用前已通过校验）', '复制为新版本', '项目区间、分值与权重', '1004']) {
          expectText(text, s, 'GB_2014 规则详情')
        }
        expectNotText(text, '保存并校验', 'GB_2014 只读详情')
        expect(!!gbRuleId && pathname === `/admin/rules/${gbRuleId}`, `应进入 GB_2014 规则版本 #${gbRuleId}，实际 ${pathname}`)
        entry.state = `规则 #${gbRuleId} 只读；启用前校验提示与 1004 条区间已展示`
        await shotFor(page, entry, 'admin-rule-gb')
      },
    },

    /* ---- 管理员：新建评分规则草稿（只读打开，不保存） ---- */
    {
      key: 'admin-rule-new',
      label: '新建评分规则草稿页（只读打开）',
      expectedPath: '/admin/rules/new',
      pathText: '/admin/rules/new',
      run: async (page, ctx, entry) => {
        await gotoPath(page, '/admin/rules/new')
        const { text } = await pageBasics(page, { headingEquals: '新建评分规则草稿' })
        for (const s of ['载入 DEMO 示例规则', '保存草稿', '保存并校验', '启用规则版本', '规则版本属性', '项目区间、分值与权重']) {
          expectText(text, s, '新建规则页')
        }
        entry.state = '草稿页字段/校验入口可达（未保存、未启用）'
        await shotFor(page, entry, 'admin-rule-new')
      },
    },

    /* ---- 管理员：审计日志 ---- */
    {
      key: 'admin-audit',
      label: '审计日志（列表/筛选/详情抽屉）',
      expectedPath: '/admin/audit',
      menu: { href: '/admin/audit', label: '审计日志' },
      run: async (page, ctx, entry) => {
        await menuGoto(page, entry, '/admin/audit', '审计日志')
        const { text } = await pageBasics(page, { headingEquals: '操作审计与追溯' })
        for (const s of ['全部动作', '最近 300 条', '操作人', '动作']) {
          expectText(text, s, '审计日志页')
        }
        expect(
          await page.locator('input[placeholder="搜索操作人、动作或说明"]').first().isVisible().catch(() => false),
          '审计日志页应显示搜索输入框',
        )
        expectRegex(text, /共 \d+ 条/, '审计日志页')
        const rows = await page.locator('.el-table__row').count()
        expect(rows > 0, '审计日志应展示至少一条记录（含本轮登录/分析查看留痕）')
        let drawerChecked = false
        const detailBtn = page.locator('.reason-link').first()
        if ((await detailBtn.count()) > 0) {
          await detailBtn.click()
          const drawer = page.locator('.el-drawer:visible').first()
          await drawer.waitFor({ state: 'visible', timeout: 8000 })
          const dtext = await drawer.innerText()
          expectText(dtext, '审计详情', '审计详情抽屉')
          expectText(dtext, '基本信息', '审计详情抽屉')
          await page.waitForTimeout(250)
          await shotFor(page, entry, 'admin-audit-drawer', false)
          const closeBtn = drawer.locator('.el-drawer__close-btn').first()
          if (await closeBtn.isVisible().catch(() => false)) await closeBtn.click()
          else await page.keyboard.press('Escape')
          await drawer.waitFor({ state: 'hidden', timeout: 6000 }).catch(() => {})
          drawerChecked = true
        } else {
          entry.notes.push('当前首屏无带说明审计行，详情抽屉未验证')
        }
        entry.state = `审计行 ${rows} 个；${drawerChecked ? '详情抽屉可达' : '详情抽屉未触发'}`
        await shotFor(page, entry, 'admin-audit')
      },
    },

    /* ---- 管理员：系统公告（00:19 新增未提交页面 /admin/announcements） ---- */
    {
      key: 'admin-announcements',
      label: '系统公告（新建/编辑/发布/撤回入口，只读）',
      expectedPath: '/admin/announcements',
      menu: { href: '/admin/announcements', label: '系统公告' },
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/admin/announcements', '系统公告')
        const { text } = await pageBasics(page, { headingEquals: '系统公告' })
        expectText(text, '管理端 · 通知', '系统公告页')
        expectText(text, '新建公告', '系统公告页')
        const rows = await page.locator('.el-table__row').count()
        if (rows === 0) {
          expectText(text, '暂无系统公告', '系统公告页空态')
          entry.state = '暂无系统公告（空态；未新建/未发布/未撤回）'
        } else {
          for (const s of ['公告', '状态', '接收账号', '更新时间', '操作', '编辑']) expectText(text, s, '系统公告列表')
          expectAnyText(text, ['发布', '撤回', '已发布'], '系统公告操作区')
          entry.state = `系统公告 ${rows} 行（只读核对；未新建/编辑/发布/撤回，避免群发通知写库）`
        }
        entry.notes.push('只核对公告列表/入口，不点击「新建公告」「发布」「撤回」「编辑」，不触发 SYSTEM 通知群发。')
        await shotFor(page, entry, 'admin-announcements')
      },
    },

    /* ---- 管理员：免测与批次总览 + 国标上报样例导出入口 ---- */
    {
      key: 'admin-overview',
      label: '免测与批次总览（国标样例导出入口）',
      expectedPath: '/admin/overview',
      menu: { href: '/admin/overview', label: '免测与批次总览' },
      run: async (page, ctx, entry) => {
        await menuGoto(page, entry, '/admin/overview', '免测与批次总览')
        const { text } = await pageBasics(page, { headingEquals: '免测与批次总览' })
        for (const s of ['全校免测总览', '批次与上报', '批次列表（只读）', '导出 CSV', '批次', '班级']) {
          expectText(text, s, '免测与批次总览页')
        }
        expectRegex(text, /共 \d+ 条申请/, '免测与批次总览页')
        if (batchName) expectText(text, batchName, '批次列表')
        expectAnyText(text, ['演示 · DEMO_2024', '正式 · GB_2014'], '批次列表')
        const exportBtn = page.getByRole('button', { name: '导出 CSV', exact: true }).first()
        await exportBtn.waitFor({ state: 'visible', timeout: 8000 })
        await exportBtn.click()
        const dialog = visibleDialog(page, '国标上报样例导出')
        await dialog.waitFor({ state: 'visible', timeout: 10000 })
        await page.waitForTimeout(400)
        const dtext = await dialog.innerText()
        for (const s of ['样例格式：官方上报表模板未确认前仅供校内核对', '下载 CSV', '关闭']) {
          expectText(dtext, s, '国标上报样例导出弹层')
        }
        expectRegex(dtext, /数据 \d+ 行/, '国标上报样例导出弹层')
        expectAnyText(dtext, ['数据校验提示', '数据校验通过'], '国标上报样例导出弹层')
        await shotFor(page, entry, 'admin-overview-export-dialog', false)
        await closeDialogByButton(dialog, '关闭')
        entry.state = '免测/批次列表与国标样例导出弹层可达（未下载 CSV，下载由 D1 验证）'
        await shotFor(page, entry, 'admin-overview')
      },
    },

    /* ---- 管理员：训练模板录入 ---- */
    {
      key: 'admin-growth-templates',
      label: '训练模板录入',
      expectedPath: '/admin/growth/templates',
      menu: { href: '/admin/growth/templates', label: '训练模板录入' },
      expectedApi: growthExpect,
      run: async (page, ctx, entry) => {
        await menuGoto(page, entry, '/admin/growth/templates', '训练模板录入')
        const { text } = await pageBasics(page, { headingEquals: '训练模板录入与提交' })
        for (const s of ['新建模板', '状态筛选', '编码 / 版本', '名称', '场地 / 器材', '状态', '操作']) {
          expectText(text, s, '训练模板录入页')
        }
        if (growthDisabled) {
          const err = await assertErrorPanel(page, ['未启用'], '训练模板录入页')
          expectText(err, '暂时无法读取模板', '训练模板录入页')
          entry.category = 'disabled'
          entry.state = 'GROWTH 未启用（已显示明确禁用提示；未验证模板数据）'
        } else {
          const rows = await page.locator('.el-table__row').count()
          expect(rows > 0, '训练模板录入页应展示模板列表')
          entry.state = `模板行 ${rows} 个（只读）`
        }
        await shotFor(page, entry, 'admin-growth-templates')
      },
    },

    /* ---- 管理员：食堂菜品与供应 ---- */
    {
      key: 'admin-growth-canteen',
      label: '食堂菜品与供应',
      expectedPath: '/admin/growth/canteen',
      menu: { href: '/admin/growth/canteen', label: '食堂菜品与供应' },
      expectedApi: growthExpect,
      run: async (page, ctx, entry) => {
        await menuGoto(page, entry, '/admin/growth/canteen', '食堂菜品与供应')
        const { text } = await pageBasics(page, { headingEquals: '食堂菜品与供应维护' })
        for (const s of ['每日供应', '菜品档案', '供应日期', '餐次', '新增供应']) {
          expectText(text, s, '食堂菜品与供应页')
        }
        if (growthDisabled) {
          const err = await assertErrorPanel(page, ['未启用'], '食堂菜品与供应页')
          expectText(err, '供应列表加载失败', '食堂菜品与供应页')
          entry.category = 'disabled'
          entry.state = 'GROWTH 未启用（已显示明确禁用提示；未验证供应/菜品数据）'
        } else {
          const offerRows = await page.locator('.el-table__row').count()
          const emptyPanels = await visibleEmptyPanels(page)
          if (emptyPanels.length > 0 && offerRows === 0) {
            expectText(emptyPanels.join('\n'), '该日期餐次暂无供应', '食堂供应空态')
            entry.state = '今日/所选日期餐次暂无供应（空态；跨午夜或当日未确认时属预期）'
          } else {
            expect(offerRows > 0, '食堂供应页应展示在售供应或空态')
            expectAnyText(text, ['在售', '已售罄/停售'], '食堂供应页')
            entry.state = `供应行 ${offerRows} 个（只读）`
          }
          // 菜品档案页签
          await page.getByRole('tab', { name: '菜品档案', exact: true }).click()
          await page.waitForTimeout(500)
          const dishRows = await page.locator('.el-table__row').count()
          const dishText = await contentText(page)
          expectText(dishText, '食物组', '菜品档案页签')
          expectText(dishText, '新建菜品', '菜品档案页签')
          expect(dishRows > 0, '菜品档案应展示菜品列表')
          entry.state += `；菜品行 ${dishRows} 个`
        }
        await shotFor(page, entry, 'admin-growth-canteen')
      },
    },

    /* ---- 管理员：食物营养库 ---- */
    {
      key: 'admin-growth-foods',
      label: '食物营养库',
      expectedPath: '/admin/growth/foods',
      menu: { href: '/admin/growth/foods', label: '食物营养库' },
      expectedApi: growthExpect,
      run: async (page, ctx, entry) => {
        await menuGoto(page, entry, '/admin/growth/foods', '食物营养库')
        const { text } = await pageBasics(page, { headingEquals: '食物营养库' })
        for (const s of ['大模型检索', '手动新增食物', '食物名称 / 别名', '类别', '每 100 克营养成分', '来源']) {
          expectText(text, s, '食物营养库页')
        }
        if (growthDisabled) {
          const err = await assertErrorPanel(page, ['未启用'], '食物营养库页')
          expectText(err, '食物营养库加载失败', '食物营养库页')
          entry.category = 'disabled'
          entry.state = 'GROWTH 未启用（已显示明确禁用提示；未验证营养库数据）'
        } else {
          const rows = await page.locator('.el-table__row').count()
          expect(rows > 0, '食物营养库应展示食物列表')
          expectRegex(text, /共 \d+ 条/, '食物营养库分页')
          expect(await page.locator('.el-pagination').first().isVisible().catch(() => false), '食物营养库应显示分页控件')
          entry.state = `首屏食物行 ${rows} 个；分页与检索/新增入口可达（未触发大模型检索）`
          entry.notes.push('「大模型检索」只校验入口可见，未点击（避免真实外部模型调用）。')
        }
        await shotFor(page, entry, 'admin-growth-foods')
      },
    },

    /* ---- 管理员：模型接入与切换控制台 + 灰度开关 ---- */
    {
      key: 'admin-ext-console',
      label: '扩展模型控制台与灰度开关',
      expectedPath: '/admin/ext/model-console',
      menu: { href: '/admin/ext/model-console', label: '模型接入与切换控制台' },
      expectedApi: extConsoleExpect,
      run: async (page, ctx, entry) => {
        await menuGoto(page, entry, '/admin/ext/model-console', '模型接入与切换控制台')
        const { text } = await pageBasics(page, { headingEquals: '模型接入与切换控制台' })
        for (const s of ['模型渠道', '模型路由', '灰度开关', '占位图与日志', '刷新状态', '新增模型渠道']) {
          expectText(text, s, '模型控制台')
        }
        if (extDisabled) {
          const err = await assertErrorPanel(page, ['未启用'], '模型控制台')
          expectText(err, '控制台加载失败', '模型控制台')
          entry.category = 'disabled'
          entry.state = 'EXT_V2 未启用（已显示明确禁用提示；未验证渠道/灰度/占位图）'
          await shotFor(page, entry, 'admin-ext-console-disabled')
          return
        }
        for (const s of ['当前生效路由', '模型渠道', '高德 Web Key']) expectText(text, s, '模型控制台概览')
        expectAnyText(text, ['已配置', '未配置（仅缓存降级）'], '模型控制台高德状态')
        if (text.includes('未配置（仅缓存降级）')) {
          expectText(text, '未检测到高德 Web Key', '模型控制台高德提示')
        }
        // 默认页签：模型渠道
        expectText(text, '模型渠道（API Key 仅显示掩码）', '模型渠道页签')
        const providerRows = await page.locator('.el-table__row').count()
        // 模型路由页签
        await page.getByRole('tab', { name: '模型路由', exact: true }).click()
        await page.waitForTimeout(800)
        await waitReady(page)
        const routeText = await contentText(page)
        for (const s of ['手动路由与热切换', '切换并热生效', '成长模型路由', '刷新路由']) {
          expectText(routeText, s, '模型路由页签')
        }
        if (growthDisabled) {
          entry.notes.push('GROWTH 未启用：成长模型路由页签仅验证只读错误提示与页面可达。')
        } else {
          await page.locator('.growth-route').first().waitFor({ state: 'visible', timeout: 8000 })
        }
        // 灰度开关页签
        await page.getByRole('tab', { name: '灰度开关', exact: true }).click()
        await page.waitForTimeout(900)
        await waitReady(page)
        const flagText = await contentText(page)
        for (const s of ['灰度开关与回退', '新增/修改开关', 'V2_REPORT_AI', 'V2_QUALITY_EVAL', 'V2_PRESCRIPTION', 'V2_NUTRITION', 'V2_VENUE']) {
          expectText(flagText, s, '灰度开关页签')
        }
        expectAnyText(flagText, ['未配置（默认启用）', 'GLOBAL 已配置', '已启用', '已停用（回退纯规则）'], '灰度开关页签配置态')
        expect(await page.locator('.known-card').count() === 5, '灰度开关应展示 5 个已知开关卡片')
        const flagError = await visibleErrorPanels(page)
        expect(flagError.length === 0, '灰度开关页签不应出现加载错误：' + flagError.join(' | '))
        await shotFor(page, entry, 'admin-ext-console-flags')
        // 占位图与日志页签
        await page.getByRole('tab', { name: '占位图与日志', exact: true }).click()
        await page.waitForTimeout(700)
        const logText = await contentText(page)
        for (const s of ['场所占位图配置', '模型切换与熔断日志', 'AI 审计日志', '占位图路径']) {
          expectText(logText, s, '占位图与日志页签')
        }
        entry.state = `渠道行 ${providerRows} 个；高德 ${text.includes('未配置（仅缓存降级）') ? '未配置（降级提示）' : '已配置'}；渠道/路由/灰度/占位图四页签可达（未探测/未切换）`
        await shotFor(page, entry, 'admin-ext-console-logs')
      },
    },

    /* ---- 管理员：教学视角首页 ---- */
    {
      key: 'admin-teacher-home',
      label: '体测教学视角（管理员）',
      expectedPath: '/teacher',
      menu: { href: '/teacher', label: '体测教学视角' },
      run: async (page, ctx, entry) => {
        await menuGoto(page, entry, '/teacher', '体测教学视角')
        const { h1, text } = await pageBasics(page, { headingIncludes: ['今天从哪一批开始登记？'] })
        for (const s of ['学生体育测试成绩登记批次', '已授权班级', '成绩处理流程', '进入成绩登记', '分析看板', '新建体测批次']) {
          expectText(text, s, '管理员教学视角')
        }
        expectRegex(text, /共 \d+ 个批次/, '管理员教学视角')
        const rows = await page.locator('.batch-row').count()
        expect(rows > 0, '管理员教学视角应展示批次列表')
        if (batchName) expectText(text, batchName, '管理员教学视角')
        entry.state = `批次 ${rows} 个；标题「${h1}」`
        await shotFor(page, entry, 'admin-teacher-home')
      },
    },

    /* ---- 管理员：教学视角批次工作台 ---- */
    {
      key: 'admin-teacher-batch',
      label: '批次工作台（管理员教学视角）',
      expectedPath: `/teacher/batches/${batchId}`,
      pathText: `/teacher/batches/${batchId}`,
      run: async (page, ctx, entry) => {
        await gotoPath(page, `/teacher/batches/${batchId}`)
        const { text } = await pageBasics(page, { headingEquals: batchName || undefined, headingIncludes: batchName ? [] : ['批次'] })
        for (const s of ['分析看板', '学生名单与进度', '逐条录入', 'CSV 导入', '免测审核', '应测', '已测', '待补测', '下载 CSV 模板']) {
          expectText(text, s, '批次工作台')
        }
        if (preferredBatch && preferredBatch.ruleSetCode) expectText(text, preferredBatch.ruleSetCode, '批次规则版本')
        expect(await page.locator('.batch-hero').first().isVisible().catch(() => false), '批次工作台应展示批次概览')
        entry.state = `批次 #${batchId}「${batchName}」可达；录入/导入/评分报告/免测入口只读核对`
        await shotFor(page, entry, 'admin-teacher-batch')
      },
    },

    /* ---- 管理员：教师班级分析页（FR-06 教学视角） ---- */
    {
      key: 'admin-teacher-analytics',
      label: '班级/批次分析（管理员教学视角，FR-06）',
      expectedPath: `/teacher/batches/${batchId}/analytics`,
      pathText: `/teacher/batches/${batchId}/analytics`,
      run: async (page, ctx, entry) => {
        await gotoPath(page, `/teacher/batches/${batchId}/analytics`)
        const { text } = await pageBasics(page, { headingEquals: batchName || undefined, headingIncludes: batchName ? [] : ['分析'] })
        for (const s of ['切换教师授权批次', '数据范围', '当前已发布版本', '导出 CSV', '打印本页', '返回批次工作台']) {
          expectText(text, s, '班级/批次分析页')
        }
        if (preferredBatch && preferredBatch.ruleSetCode) expectText(text, preferredBatch.ruleSetCode, '班级/批次分析规则版本')
        const ui = await analyticsUiState(page)
        if (ui.suppressed) {
          expect(ui.exportDisabled === true, '小样本抑制时教师分析页「导出 CSV」应禁用')
          expectRegex(text, /已隐藏|暂无有效/, '教师分析页抑制态')
          expectNotText(text, '学生甲', '教师分析页')
          expectNotText(text, 'student_a', '教师分析页')
          entry.state = '小样本抑制：KPI/图表隐藏、导出禁用、无学生个人明细'
        } else {
          expect(ui.kpi === true, '非抑制态教师分析页应展示 KPI')
          expect(ui.exportDisabled === false, '非抑制态教师分析页「导出 CSV」应可用')
          expectAnyText(text, ['等级构成', '总分数段', '单项'], '教师分析页图表')
          entry.state = '数据态：KPI/图表可见、导出可用（未执行下载）'
        }
        entry.notes.push('教师分析页查看会写入 ANALYTICS_BATCH_VIEW 审计（系统既有留痕）。')
        await shotFor(page, entry, 'admin-teacher-analytics')
      },
    },

    /* ---- 管理员：班级成长汇总（治理视角） ---- */
    {
      key: 'admin-growth-class',
      label: '班级成长汇总（治理视角）',
      expectedPath: '/teacher/growth/class',
      menu: { href: '/teacher/growth/class', label: '班级成长汇总（治理视角）' },
      expectedApi: growthClassExpect,
      run: async (page, ctx, entry) => {
        await menuGoto(page, entry, '/teacher/growth/class', '班级成长汇总（治理视角）')
        const { text } = await pageBasics(page, { headingEquals: '班级成长汇总' })
        expectText(text, '管理端 · 治理视角', '管理员治理视角')
        expectText(text, '班级（管理员治理视角：全部班级）', '管理员治理视角')
        expectText(text, '周起始', '班级成长汇总')
        if (growthDisabled) {
          const err = await assertErrorPanel(page, ['未启用'], '班级成长汇总')
          expectText(err, '暂时无法读取班级汇总', '班级成长汇总')
          entry.category = 'disabled'
          entry.state = 'GROWTH 未启用（已显示明确禁用提示；未验证班级成长汇总数据）'
        } else {
          const empty = await visibleEmptyPanels(page)
          if (empty.length > 0 && empty.join('\n').includes('暂无可查看的班级')) {
            entry.state = '暂无可查看的班级（空态）'
          } else {
            expectAnyText(text, ['已隐藏班级汇总', '参与人数不足，为保护隐私不展示汇总', '参与学生', '班级完成率'], '班级成长汇总')
            expectNotText(text, '学生甲', '班级成长汇总')
            expectNotText(text, 'student_a', '班级成长汇总')
            entry.state = text.includes('已隐藏班级汇总') ? '小样本抑制：整班汇总隐藏（治理视角仍可见）' : '班级成长汇总指标可见（不含个人明细）'
          }
        }
        await shotFor(page, entry, 'admin-growth-class')
      },
    },

    /* ---- 管理员：通知中心（公告弹层 → 查看全部通知） ---- */
    {
      key: 'admin-notifications',
      label: '通知公告弹层 → 通知中心',
      expectedPath: '/notifications',
      pathText: '/notifications（公告弹层进入）',
      run: async (page, ctx, entry) => {
        await gotoPath(page, '/admin')
        await page.locator('.topbar__bell').click()
        const panel = page.locator('.notice-panel-dialog').first()
        await panel.waitFor({ state: 'visible', timeout: 8000 })
        await page
          .waitForFunction(
            () => {
              const dlg = document.querySelector('.notice-panel-dialog')
              if (!dlg) return false
              return !dlg.querySelector('.state-panel--loading') && !!(dlg.querySelector('.notice-row') || dlg.querySelector('.state-panel--empty') || dlg.querySelector('.state-panel--error'))
            },
            null,
            { timeout: 8000 },
          )
          .catch(() => {})
        const ptext = await panel.innerText()
        for (const s of ['公告', '全部已读', '查看全部通知']) expectText(ptext, s, '公告弹层')
        const panelRows = await panel.locator('.notice-row').count()
        if (panelRows === 0) expectAnyText(ptext, ['暂无公告'], '公告弹层')
        await shotFor(page, entry, 'admin-notification-panel', false)
        await panel.getByRole('button', { name: '查看全部通知', exact: true }).click()
        await page.waitForURL((url) => url.pathname === '/notifications', { timeout: 12000 })
        await waitReady(page)
        const { text } = await pageBasics(page, { headingEquals: '通知中心' })
        for (const s of ['通知类型', '全部', '全部已读']) expectText(text, s, '通知中心')
        expectAnyText(text, ['共 ', '暂无通知'], '通知中心列表/空态')
        entry.state = `公告弹层 ${panelRows} 条（未标记已读）；通知中心可达`
        await shotFor(page, entry, 'admin-notifications')
      },
    },

    /* ---- 管理员：个人中心（账户信息/改密表单只读核对） ---- */
    {
      key: 'admin-account',
      label: '个人中心（账户菜单入口）',
      expectedPath: '/account',
      pathText: '/account（顶栏账户菜单 → 个人中心）',
      run: async (page, ctx, entry) => {
        await openAccountMenuAndGoCenter(page, entry)
        const { text } = await pageBasics(page, { headingEquals: '个人中心' })
        for (const s of ['账号信息', '修改密码', '登录名', '角色', 'admin', '保存显示名', '当前密码', '新密码', '确认新密码', '本页面不提供管理员重置密码、找回密码或强制首次改密']) {
          expectText(text, s, '个人中心')
        }
        const active = await page.locator('.topbar__user').first().evaluate((el) => el.classList.contains('topbar__user--active'))
        expect(active, '个人中心页顶栏用户区应高亮')
        entry.state = '账号信息与显示名/改密表单只读核对（未保存、未改密）'
        await shotFor(page, entry, 'admin-account')
      },
    },
  ]
}

async function runAgentFlow(browser, role, login, landing, buildRoutes, detect, hooks = {}, opts = {}) {
  const { context, page } = await loginFlow(browser, role, login)
  const ctx = { role, login }
  try {
    log(`\n=== ${ROLE_LABEL[role]}（${login}）===`)
    if (hooks.beforeLogin) await hooks.beforeLogin(page, ctx)
    else await doLogin(page, role, login, landing)
    if (hooks.afterLogin) await hooks.afterLogin(page, ctx)
    resetErrors(page)
    await detect(page, ctx)
    if (!ctx.flags) ctx.flags = ENV.flags
    resetErrors(page)
    const routes = buildRoutes(ctx)
    for (const route of routes) {
      await runRoute(page, role, route, ctx)
    }
    if (opts.menuCoverage !== false) await runMenuCoverage(page, role)
  } finally {
    await context.close().catch(() => {})
  }
}

/* ============================================================================
 * 探测与登录检查（管理员 / 教师 / 学生）
 * ========================================================================== */

function pickPreferredBatch(batches) {
  if (!Array.isArray(batches) || batches.length === 0) return null
  const score = (b) => (b.status === 'OPEN' ? 1000 : 0) + (b.stats && b.stats.testedCount ? b.stats.testedCount : 0) * 10 + (b.id || 0) * 0.01
  return [...batches].sort((a, b) => score(b) - score(a))[0]
}

const LOGIN_PAGE_CHECK = {
  key: 'auth-login-page',
  label: '登录页（FitInsight 品牌 / 演示账号 / 表单）',
  expectedPath: '/login',
  pathText: '/login',
  expectedApi: [{ statuses: [401], test: (p) => p === '/api/v1/me', reason: '未登录探测 /me 返回 401（预期）' }],
  run: async (page, ctx, entry) => {
    await gotoPath(page, '/login', { ready: false })
    await waitLoginReady(page)
    const text = await bodyText(page)
    expectText(text, 'FitInsight', '登录页')
    expectAnyText(text, ['开发环境演示账号', '当前环境未开放演示账号'], '登录页')
    const cards = await page.locator('.account').count()
    if (cards > 0) {
      expect(cards >= 6, `演示账号卡片应至少 6 个，实际 ${cards}`)
      for (const login of ['admin', 'teacher1', 'teacher2', 'student_a']) {
        expect((await page.locator('.account', { hasText: login }).count()) >= 1, `登录页演示账号卡片缺少 ${login}`)
      }
    }
    expect(await page.locator('.login-submit').isVisible(), '登录提交按钮应可见')
    entry.state = `演示账号卡片 ${cards} 个；品牌与登录表单正常`
    await shotFor(page, entry, 'login-page', false)
  },
}

const ADMIN_LOGIN_REDIRECT_CHECK = {
  key: 'auth-login-redirect',
  label: '未登录深链 → 登录回跳',
  expectedPath: '/admin/users',
  pathText: '/admin/users → /login?redirect → /admin/users',
  expectedApi: [{ statuses: [401], test: (p) => p === '/api/v1/me', reason: '未登录探测 /me 返回 401（预期）' }],
  run: async (page, ctx, entry) => {
    await page.goto(BASE + '/admin/users', { waitUntil: 'domcontentloaded', timeout: 30000 })
    await page.waitForURL((url) => url.pathname === '/login', { timeout: 15000 })
    const redirect = new URL(page.url()).searchParams.get('redirect')
    expect(redirect === '/admin/users', `登录页 redirect 参数应为 /admin/users，实际 ${redirect}`)
    await submitLogin(page, 'admin')
    await page.waitForURL((url) => url.pathname === '/admin/users', { timeout: 15000 })
    await waitReady(page)
    const { text } = await pageBasics(page, { headingEquals: '账号与角色' })
    expectText(text, '批量导入', '登录回跳后的账号管理页')
    await assertRoleChrome(page, 'ADMIN')
    entry.state = '未登录访问 /admin/users → 登录页携带 redirect → 登录后回到 /admin/users'
    await shotFor(page, entry, 'login-redirect-landing', false)
  },
}

const ADMIN_GUARD_CHECK = {
  key: 'auth-guard-admin',
  label: '管理员访问学生端 → 403 权限页',
  expectedPath: '/admin',
  pathText: '/student → /forbidden → 返回我的首页 /admin',
  run: async (page, ctx, entry) => {
    await gotoPath(page, '/student')
    await page.waitForURL((url) => url.pathname === '/forbidden', { timeout: 10000 })
    const text = await bodyText(page)
    expectText(text, '权限不足，无法访问该页面', '权限页')
    expectText(text, '当前账号角色为「管理员」', '权限页')
    expectText(text, '需要「学生」角色', '权限页')
    expectText(text, '/student', '权限页来源提示')
    await page.getByRole('button', { name: '返回我的首页', exact: true }).click()
    await page.waitForURL((url) => url.pathname === '/admin', { timeout: 10000 })
    await waitReady(page)
    await pageBasics(page, { headingEquals: '系统治理台' })
    entry.state = '管理员访问 /student 被路由守卫拦截至 /forbidden，返回首页恢复 /admin'
  },
}

const TEACHER_GUARD_CHECK = {
  key: 'auth-guard-teacher',
  label: '教师访问管理端 → 403 权限页',
  expectedPath: '/teacher',
  pathText: '/admin/users → /forbidden → 返回我的首页 /teacher',
  run: async (page, ctx, entry) => {
    await gotoPath(page, '/admin/users')
    await page.waitForURL((url) => url.pathname === '/forbidden', { timeout: 10000 })
    const text = await bodyText(page)
    expectText(text, '权限不足，无法访问该页面', '权限页')
    expectText(text, '当前账号角色为「教师」', '权限页')
    expectText(text, '需要「系统管理员」角色', '权限页')
    await page.getByRole('button', { name: '返回我的首页', exact: true }).click()
    await page.waitForURL((url) => url.pathname === '/teacher', { timeout: 10000 })
    await waitReady(page)
    await pageBasics(page, { headingIncludes: ['今天从哪一批开始登记？'] })
    entry.state = '教师访问 /admin/users 被拦截至 /forbidden，返回首页恢复 /teacher'
  },
}

const STUDENT_GUARD_CHECK = {
  key: 'auth-guard-student',
  label: '学生访问管理端 → 403 权限页',
  expectedPath: '/student',
  pathText: '/admin/users → /forbidden → 返回我的首页 /student',
  run: async (page, ctx, entry) => {
    await gotoPath(page, '/admin/users')
    await page.waitForURL((url) => url.pathname === '/forbidden', { timeout: 10000 })
    const text = await bodyText(page)
    expectText(text, '权限不足，无法访问该页面', '权限页')
    expectText(text, '当前账号角色为「学生」', '权限页')
    expectText(text, '需要「系统管理员」角色', '权限页')
    await page.getByRole('button', { name: '返回我的首页', exact: true }).click()
    await page.waitForURL((url) => url.pathname === '/student', { timeout: 10000 })
    await waitReady(page)
    await pageBasics(page, { headingIncludes: ['你好，'] })
    entry.state = '学生访问 /admin/users 被拦截至 /forbidden，返回首页恢复 /student'
  },
}

async function detectAdmin(page, ctx) {
  const [growth, ext, batchesRes, classesRes, usersRes, rulesRes] = await Promise.all([
    apiGet(page, '/growth/status'),
    apiGet(page, '/ext/admin/console'),
    apiGet(page, '/batches'),
    apiGet(page, '/classes'),
    apiGet(page, '/admin/users?page=1&size=20'),
    apiGet(page, '/rule-sets'),
  ])
  const growthEnabled = growth.status === 200 ? growth.body?.enabled === true : null
  let extEnabled = null
  if (ext.status === 200) extEnabled = true
  else if (ext.status === 403 && ext.body && ext.body.code === 'EXT_V2_DISABLED') extEnabled = false
  else globalIssues.push(`EXT 状态探测异常：GET /ext/admin/console → ${ext.status} ${JSON.stringify(ext.body).slice(0, 160)}`)
  if (growth.status !== 200) globalIssues.push(`GROWTH 状态探测异常：GET /growth/status → ${growth.status} ${JSON.stringify(growth.body).slice(0, 160)}`)

  const batches = Array.isArray(batchesRes.body) ? batchesRes.body : []
  const classes = Array.isArray(classesRes.body) ? classesRes.body : []
  const rules = Array.isArray(rulesRes.body) ? rulesRes.body : []
  if (batchesRes.status !== 200) globalIssues.push(`批次列表探测异常：${batchesRes.status}`)
  if (rulesRes.status !== 200) globalIssues.push(`规则列表探测异常：${rulesRes.status}`)

  const extConsole = ext.status === 200 ? ext.body : null
  const flags = {
    growthEnabled,
    extEnabled,
    growthNote: (growth.body && growth.body.featureSwitchNote) || '',
    amapConfigured: extConsole ? extConsole.amapConfigured === true : null,
    extProviders: extConsole && Array.isArray(extConsole.providers) ? extConsole.providers.length : null,
    activeSummary: extConsole ? extConsole.activeSummary : null,
  }
  const preferredBatch = pickPreferredBatch(batches)
  const gbRule = rules.find((r) => r.code === 'GB_2014') || null
  ctx.flags = flags
  ctx.admin = {
    batches,
    classes,
    usersTotal: usersRes.status === 200 ? usersRes.body?.total : null,
    rules,
    gbRule,
    preferredBatch,
    extConsole,
  }
  ENV.flags = flags
  ENV.admin = ctx.admin
  log(
    `  · 环境探测：GROWTH_ENABLED=${String(flags.growthEnabled)}（${flags.growthNote || '—'}）；EXT_V2=${String(flags.extEnabled)}；高德 ${flags.amapConfigured === null ? '未知' : flags.amapConfigured ? '已配置' : '未配置（降级）'}；批次 ${batches.length} 个；规则 ${rules.length} 个`,
  )
}

async function detectTeacher1(page, ctx) {
  const [batchesRes, classesRes] = await Promise.all([apiGet(page, '/batches'), apiGet(page, '/classes')])
  const batches = Array.isArray(batchesRes.body) ? batchesRes.body : []
  const classes = Array.isArray(classesRes.body) ? classesRes.body : []
  const ordered = batches.length ? [pickPreferredBatch(batches), ...batches.filter((b) => b.id !== pickPreferredBatch(batches).id)] : []
  let chosen = null
  let tests = []
  for (const b of ordered) {
    const res = await apiGet(page, `/batches/${b.id}/tests`)
    if (res.status === 200 && Array.isArray(res.body) && res.body.length > 0) {
      chosen = b
      tests = res.body
      break
    }
  }
  if (!chosen && batches.length) {
    chosen = ordered[0]
    const res = await apiGet(page, `/batches/${chosen.id}/tests`)
    if (res.status === 200 && Array.isArray(res.body)) tests = res.body
  }
  if (batchesRes.status !== 200) globalIssues.push(`teacher1 批次探测异常：${batchesRes.status}`)
  ctx.batches = batches
  ctx.classes = classes
  ctx.batch = chosen
  ctx.batchId = chosen ? chosen.id : null
  ctx.tests = tests
  ctx.testId = tests.length ? tests[0].id : null
  ENV.teacher1 = ctx
  log(`  · teacher1 探测：授权班级 ${classes.length} 个；批次 ${batches.length} 个；选中批次 #${ctx.batchId || '—'}（测试 ${tests.length} 条）；测试详情 #${ctx.testId || '—'}`)
}

async function detectTeacher2(page, ctx) {
  const [batchesRes, classesRes] = await Promise.all([apiGet(page, '/batches'), apiGet(page, '/classes')])
  ctx.batches = Array.isArray(batchesRes.body) ? batchesRes.body : []
  ctx.classes = Array.isArray(classesRes.body) ? classesRes.body : []
  ENV.teacher2 = ctx
  log(`  · teacher2 探测：授权班级 ${ctx.classes.length} 个；批次 ${ctx.batches.length} 个（应均为 0 / 空）`)
}

async function detectStudent(page, ctx) {
  const [statusRes, testsRes] = await Promise.all([apiGet(page, '/growth/status'), apiGet(page, '/me/tests')])
  const status = statusRes.status === 200 ? statusRes.body : null
  const consents = {}
  if (status && Array.isArray(status.consents)) {
    for (const c of status.consents) consents[c.purpose] = c.status
  }
  let modelRoute = null
  if (status && status.enabled === true) {
    const mr = await apiGet(page, '/growth/ai/model')
    if (mr.status === 200) modelRoute = mr.body
  }
  const tests = Array.isArray(testsRes.body) ? testsRes.body : []
  if (statusRes.status !== 200) globalIssues.push(`学生 GROWTH 状态探测异常：${statusRes.status}`)
  if (testsRes.status !== 200) globalIssues.push(`学生成绩列表探测异常：${testsRes.status}`)
  ctx.student = {
    status,
    consents,
    hasPublishedTest: !!(status && status.hasPublishedTest),
    growthModuleVisible: !!(status && status.growthModuleVisible),
    tests,
    latestTestId: (status && status.latestTestId) || (tests[0] && tests[0].id) || null,
    latestTotal: status ? status.latestTotal : null,
    modelRoute,
  }
  ENV.student = ctx.student
  const adminFlags = ENV.flags || {}
  if (status && typeof adminFlags.growthEnabled === 'boolean' && status.enabled !== adminFlags.growthEnabled) {
    globalIssues.push(`GROWTH 检测不一致：管理员探测 enabled=${adminFlags.growthEnabled}，学生 /growth/status enabled=${status.enabled}`)
  }
  log(
    `  · student_a 探测：已发布成绩 ${tests.length} 条；hasPublishedTest=${ctx.student.hasPublishedTest}；授权 ${Object.entries(consents).map(([k, v]) => `${k}=${v}`).join('、') || '无'}；模型路由 ${modelRoute ? modelRoute.currentLabel || modelRoute.mode : '未读取'}`,
  )
}

/* ---- 角色编排 ---- */

async function runAdmin(browser) {
  const hooks = {
    beforeLogin: async (page, ctx) => {
      await runCheck(page, 'admin', LOGIN_PAGE_CHECK, ctx)
      await runCheck(page, 'admin', ADMIN_LOGIN_REDIRECT_CHECK, ctx)
      await runCheck(page, 'admin', ADMIN_GUARD_CHECK, ctx)
    },
  }
  await runAgentFlow(browser, 'ADMIN', 'admin', '/admin', buildAdminRoutes, detectAdmin, hooks)
}

async function runTeacher1(browser) {
  const hooks = {
    afterLogin: async (page, ctx) => {
      await runCheck(page, 'TEACHER', TEACHER_GUARD_CHECK, ctx)
    },
  }
  await runAgentFlow(browser, 'TEACHER', 'teacher1', '/teacher', buildTeacher1Routes, detectTeacher1, hooks)
}

async function runTeacher2(browser) {
  // teacher2 为未授权教师：仅核对空态/菜单/403 态，不要求逐项点击全部授权教师菜单（其余菜单入口由 teacher1 覆盖）
  await runAgentFlow(browser, 'TEACHER', 'teacher2', '/teacher', buildTeacher2Routes, detectTeacher2, {}, { menuCoverage: false })
}

async function runStudent(browser) {
  const hooks = {
    afterLogin: async (page, ctx) => {
      await runCheck(page, 'STUDENT', STUDENT_GUARD_CHECK, ctx)
    },
  }
  await runAgentFlow(browser, 'STUDENT', 'student_a', '/student', buildStudentRoutes, detectStudent, hooks)
}

async function runMenuCoverage(page, role) {
  const expected = MENU[role]
  const visited = new Set(results.filter((r) => r.role === role && r.viaMenu).map((r) => r.menuHref))
  const missing = expected.filter((e) => !visited.has(e.href)).map((e) => `${e.label}(${e.href})`)
  const entry = {
    role,
    kind: 'check',
    key: `menu-coverage-${role.toLowerCase()}`,
    label: '菜单逐项点击覆盖',
    path: '侧栏菜单',
    status: missing.length ? 'FAIL' : 'PASS',
    category: missing.length ? 'failed' : 'passed',
    state: missing.length ? `未覆盖：${missing.join('、')}` : `全部 ${expected.length} 项菜单入口已点击进入`,
    error: missing.length ? `以下菜单入口未通过点击进入：${missing.join('、')}` : '',
    notes: [],
    shots: [],
    startedAt: nowIso(),
    durationMs: 0,
  }
  results.push(entry)
  log(`  ${missing.length ? '✗' : '✓'} [${role}] ${entry.label}${entry.state ? ' · ' + entry.state : ''}`)
}

/* ============================================================================
 * 教师端：teacher1（授权班级）与 teacher2（未授权）
 * ========================================================================== */

function buildTeacher1Routes(ctx) {
  const flags = ctx.flags
  const growthDisabled = flags.growthEnabled === false
  const extDisabled = flags.extEnabled === false
  const growthExpect = growthDisabled
    ? [{ statuses: [403], test: /\/growth\//, reason: 'GROWTH_ENABLED=false（未启用，403 预期）' }]
    : []
  const extExpect = extDisabled ? [{ statuses: [403], test: /\/ext\//, reason: 'EXT_V2_ENABLED=false（未启用，403 预期）' }] : []
  const batchId = ctx.batchId
  const batchName = ctx.batch ? ctx.batch.name : ''
  const testId = ctx.testId
  const classList = ctx.classes || []
  const className = classList[0] ? classList[0].name : ''

  return [
    {
      key: 'menu-teacher',
      label: '侧栏菜单项与角色工作区',
      pathText: '侧栏菜单',
      expectedPath: '/teacher',
      run: async (page, ctx2, entry) => {
        const info = await auditMenu(page, 'TEACHER')
        entry.state = `菜单 ${info.count} 项与 AppLayout 一致`
      },
    },

    /* ---- 教师首页：所授班级与批次 ---- */
    {
      key: 'teacher-home',
      label: '教师首页（所授班级/批次）',
      expectedPath: '/teacher',
      menu: { href: '/teacher', label: '学生成绩登记' },
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/teacher', '学生成绩登记')
        const { h1, text } = await pageBasics(page, { headingIncludes: ['今天从哪一批开始登记？'] })
        for (const s of ['学生体育测试成绩登记批次', '已授权班级', '成绩处理流程', '进入成绩登记', '分析看板', '新建体测批次', '查看名单']) {
          expectText(text, s, '教师首页')
        }
        expectText(text, `共 ${ctx.batches.length} 个批次`, '教师首页')
        expectRegex(text, /共 \d+ 个批次/, '教师首页')
        expect((await page.locator('.batch-row').count()) > 0, '教师首页应展示已授权批次')
        if (ctx.batches[0]) expectText(text, ctx.batches[0].name, '教师首页批次列表')
        if (className) expectText(text, className, '教师首页授权班级')
        expectNotText(text, '尚未获得任何班级授权', '教师首页')
        entry.state = `授权班级 ${ctx.classes.length} 个；批次 ${ctx.batches.length} 个；标题「${h1}」`
        await shotFor(page, entry, 'teacher-home')
      },
    },

    /* ---- 计划调整审核 ---- */
    {
      key: 'teacher-growth-adjustments',
      label: '计划调整审核',
      expectedPath: '/teacher/growth/adjustments',
      menu: { href: '/teacher/growth/adjustments', label: '计划调整审核' },
      expectedApi: growthExpect,
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/teacher/growth/adjustments', '计划调整审核')
        const { text } = await pageBasics(page, { headingEquals: '计划调整审核' })
        for (const s of ['班级（仅显示本人获授权班级）', '处理状态', '待审核']) expectText(text, s, '计划调整审核页')
        if (growthDisabled) {
          const err = await assertErrorPanel(page, ['未启用'], '计划调整审核页')
          expectText(err, '暂时无法读取调整申请', '计划调整审核页')
          entry.category = 'disabled'
          entry.state = 'GROWTH 未启用（已显示明确禁用提示）'
        } else {
          const rows = await page.locator('.el-table__row').count()
          if (rows === 0) {
            expectAnyText(text, ['没有符合条件的调整申请', '尚未获得班级授权'], '计划调整审核空态')
            entry.state = '待审核队列为空（空态；只读核对）'
          } else {
            expectAnyText(text, ['学生', '待审核', '已通过'], '计划调整审核列表')
            entry.state = `待审核/已处理申请 ${rows} 行（未审核，避免写库）`
          }
        }
        await shotFor(page, entry, 'teacher-growth-adjustments')
      },
    },

    /* ---- 周报解释复核 ---- */
    {
      key: 'teacher-growth-reviews',
      label: '周报解释复核',
      expectedPath: '/teacher/growth/reviews',
      menu: { href: '/teacher/growth/reviews', label: '周报解释复核' },
      expectedApi: growthExpect,
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/teacher/growth/reviews', '周报解释复核')
        const { text } = await pageBasics(page, { headingEquals: '周报解释复核' })
        for (const s of ['班级（仅显示本人获授权班级）', '复核状态', '待复核']) expectText(text, s, '周报解释复核页')
        if (growthDisabled) {
          const err = await assertErrorPanel(page, ['未启用'], '周报解释复核页')
          expectText(err, '暂时无法读取周报队列', '周报解释复核页')
          entry.category = 'disabled'
          entry.state = 'GROWTH 未启用（已显示明确禁用提示）'
        } else {
          const rows = await page.locator('.el-table__row').count()
          if (rows === 0) {
            expectAnyText(text, ['没有符合条件的周报', '尚未获得班级授权'], '周报复核空态')
            entry.state = '待复核队列为空（空态；只读核对）'
          } else {
            expectAnyText(text, ['学生', '查看内容', '通过'], '周报复核列表')
            entry.state = `周报复核队列 ${rows} 行（未审核，避免写库）`
          }
        }
        await shotFor(page, entry, 'teacher-growth-reviews')
      },
    },

    /* ---- 班级成长汇总 ---- */
    {
      key: 'teacher-growth-class',
      label: '班级成长汇总',
      expectedPath: '/teacher/growth/class',
      menu: { href: '/teacher/growth/class', label: '班级成长汇总' },
      expectedApi: growthExpect,
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/teacher/growth/class', '班级成长汇总')
        const { text } = await pageBasics(page, { headingEquals: '班级成长汇总' })
        expectText(text, '教师端 · 综合提升', '教师成长汇总视角')
        expectText(text, '班级（仅显示本人获授权班级）', '班级成长汇总')
        expectText(text, '周起始', '班级成长汇总')
        if (growthDisabled) {
          const err = await assertErrorPanel(page, ['未启用'], '班级成长汇总')
          expectText(err, '暂时无法读取班级汇总', '班级成长汇总')
          entry.category = 'disabled'
          entry.state = 'GROWTH 未启用（已显示明确禁用提示）'
        } else {
          const empty = await visibleEmptyPanels(page)
          if (empty.length > 0 && empty.join('\n').includes('暂无可查看的班级')) {
            entry.state = '暂无可查看的班级（空态）'
          } else {
            expectAnyText(text, ['已隐藏班级汇总', '参与人数不足，为保护隐私不展示汇总', '参与学生', '班级完成率'], '班级成长汇总')
            expectNotText(text, '学生甲', '班级成长汇总')
            expectNotText(text, 'student_a', '班级成长汇总')
            entry.state = text.includes('已隐藏班级汇总') ? '小样本抑制：整班汇总隐藏（教师视角）' : '班级成长汇总指标可见（不含个人明细）'
          }
        }
        await shotFor(page, entry, 'teacher-growth-class')
      },
    },

    /* ---- 训练模板审核与下架 ---- */
    {
      key: 'teacher-growth-templates',
      label: '训练模板审核与下架',
      expectedPath: '/teacher/growth/templates',
      menu: { href: '/teacher/growth/templates', label: '训练模板治理' },
      expectedApi: growthExpect,
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/teacher/growth/templates', '训练模板治理')
        const { text } = await pageBasics(page, { headingEquals: '训练模板审核与下架' })
        for (const s of ['状态筛选', '待审核']) expectText(text, s, '训练模板审核页')
        if (growthDisabled) {
          const err = await assertErrorPanel(page, ['未启用'], '训练模板审核页')
          expectText(err, '暂时无法读取模板', '训练模板审核页')
          entry.category = 'disabled'
          entry.state = 'GROWTH 未启用（已显示明确禁用提示）'
        } else {
          // 默认筛选「待审核」可能为空；切换「全部」只读核对模板清单
          const field = page.locator('.filter-field').filter({ hasText: '状态筛选' }).locator('.el-select').first()
          expect((await field.count()) > 0, '未找到状态筛选控件')
          const respPromise = page
            .waitForResponse((r) => r.url().includes('/api/v1/growth/teacher/templates') && r.request().method() === 'GET', { timeout: 15000 })
            .catch(() => null)
          await pickSelect(page, field, '全部')
          await respPromise
          await page.waitForTimeout(700)
          await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
          const listText = await contentText(page)
          const rows = await page.locator('.template-card').count()
          if (rows === 0) {
            expectAnyText(listText, ['该状态下没有模板'], '训练模板审核空态')
            entry.state = '全部状态下无模板（空态）'
          } else {
            expectAnyText(listText, ['通过并启用', '驳回', '下架', '查看动作说明'], '训练模板列表')
            expectText(listText, '模板', '训练模板列表')
            entry.state = `全部状态模板 ${rows} 个（未审核/未下架）`
          }
        }
        await shotFor(page, entry, 'teacher-growth-templates')
      },
    },

    /* ---- 训练处方复核 ---- */
    {
      key: 'teacher-ext-prescriptions',
      label: '训练处方复核',
      expectedPath: '/teacher/ext/prescriptions',
      menu: { href: '/teacher/ext/prescriptions', label: '训练处方复核' },
      expectedApi: extExpect,
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/teacher/ext/prescriptions', '训练处方复核')
        const { text } = await pageBasics(page, { headingEquals: '训练指南草案复核' })
        expectText(text, '处方列表', '训练处方复核页')
        if (extDisabled) {
          const err = await assertErrorPanel(page, ['未启用'], '训练处方复核页')
          expectText(err, '加载失败', '训练处方复核页')
          entry.category = 'disabled'
          entry.state = 'EXT_V2 未启用（已显示明确禁用提示）'
        } else {
          const rows = await page.locator('.list-item').count()
          if (rows === 0) {
            expectText(text, '当前筛选条件下没有处方', '训练处方复核页')
            entry.state = '当前筛选条件下没有处方（空态；未复核）'
          } else {
            expectText(text, '请选择左侧处方', '训练处方复核页')
            entry.state = `处方列表 ${rows} 条；详情区提示选择（未复核，避免写库）`
          }
        }
        await shotFor(page, entry, 'teacher-ext-prescriptions')
      },
    },

    /* ---- 批次工作台（只读核对入口） ---- */
    {
      key: 'teacher-batch',
      label: '批次工作台（名单/录入/导入/免测入口）',
      expectedPath: `/teacher/batches/${batchId}`,
      pathText: `/teacher/batches/${batchId}`,
      run: async (page, ctx2, entry) => {
        await gotoPath(page, `/teacher/batches/${batchId}`)
        const { text } = await pageBasics(page, { headingEquals: batchName || undefined, headingIncludes: batchName ? [] : ['批次'] })
        for (const s of ['分析看板', '学生名单与进度', '逐条录入', 'CSV 导入', '免测审核', '应测', '已测', '待补测', '下载 CSV 模板', '逐条录入']) {
          expectText(text, s, '批次工作台')
        }
        if (ctx.batch && ctx.batch.ruleSetCode) expectText(text, ctx.batch.ruleSetCode, '批次工作台规则版本')
        expectRegex(text, /共 \d+ \/ \d+ 人/, '批次工作台名单计数')
        expect(await page.locator('.batch-hero').first().isVisible().catch(() => false), '批次工作台应展示批次概览')

        // 逐条录入页签：只读核对表单与关键文案
        await page.getByRole('tab', { name: '逐条录入', exact: true }).click()
        await page.waitForTimeout(500)
        const entryText = await contentText(page)
        expectText(entryText, '逐条录入原始值', '逐条录入页签')
        expectAnyText(entryText, ['请选择一名学生开始录入', '查看拆解 / 生成报告 / 复核', '录入单位：', '选择学生'], '逐条录入页签')
        await shotFor(page, entry, 'teacher-batch-entry-tab')

        // CSV 导入页签：只读核对预检/导入入口与示例链接
        await page.getByRole('tab', { name: 'CSV 导入', exact: true }).click()
        await page.waitForTimeout(500)
        const importText = await contentText(page)
        for (const s of ['上传 CSV 预检与确认导入', '下载空白模板', '下载有效示例 CSV', '下载含错示例 CSV']) expectText(importText, s, 'CSV 导入页签')
        expectAnyText(importText, ['点击选择或拖拽 CSV 文件到此处', '批次已关闭，不能导入 CSV'], 'CSV 导入页签')
        expectText(importText, 'CSV 格式与校验规则', 'CSV 导入页签')
        await shotFor(page, entry, 'teacher-batch-import-tab')

        // 免测审核页签：只读核对
        await page.getByRole('tab', { name: /免测审核/ }).click()
        await page.waitForTimeout(500)
        const exText = await contentText(page)
        for (const s of ['免测审核', '全部', '待审核', '已批准', '已驳回']) expectText(exText, s, '免测审核页签')
        expectRegex(exText, /\d+ 条申请/, '免测审核页签')
        expectAnyText(exText, ['暂无记录', '免测原因', '申请 / 审核信息'], '免测审核页签')

        // 返回名单页签并确认评分详情入口存在
        await page.getByRole('tab', { name: '学生名单与进度', exact: true }).click()
        await page.waitForTimeout(500)
        const rosterText = await contentText(page)
        expectAnyText(rosterText, ['查看成绩', '继续处理', '录入成绩', '创建补测'], '批次名单操作入口')
        entry.state = `批次 #${batchId}「${batchName}」：名单/逐条录入/CSV 导入/免测审核页签与评分详情入口可达（未写入）`
        await shotFor(page, entry, 'teacher-batch')
      },
    },

    /* ---- 评分与复核详情（从批次名单入口点击） ---- */
    {
      key: 'teacher-test',
      label: '评分与复核详情（从批次名单进入）',
      expectedPath: (p) => /^\/teacher\/tests\/\d+$/.test(p),
      pathText: '/teacher/tests/:id',
      run: async (page, ctx2, entry) => {
        await gotoPath(page, `/teacher/batches/${batchId}`)
        const entryBtn = page.locator('.table-actions button', { hasText: /查看成绩|继续处理/ }).first()
        let clicked = false
        if ((await entryBtn.count()) > 0 && (await entryBtn.isVisible().catch(() => false))) {
          await entryBtn.click()
          clicked = true
        } else if (testId) {
          entry.notes.push('名单中未找到「查看成绩/继续处理」按钮，按接口探测的 testId 直接进入详情')
          await gotoPath(page, `/teacher/tests/${testId}`)
        } else {
          throw new Error('未找到可进入的成绩详情入口（无查看成绩按钮且未探测到 testId）')
        }
        if (clicked) {
          await page.waitForURL((url) => /^\/teacher\/tests\/\d+$/.test(url.pathname), { timeout: 12000 })
        }
        await waitReady(page)
        const { text, pathname } = await pageBasics(page, { headingIncludes: ['修订'], headingRegex: /修订 \d+/ })
        for (const s of ['当前总分', '单项得分、区间与加权贡献分', '评分过程', '报告预览', '返回批次工作台', '已评分', '已复核', '已发布']) {
          expectText(text, s, '评分与复核详情')
        }
        expectAnyText(text, ['当前发布版', '草稿', '已复核', '已发布', '已归档'], '成绩状态')
        entry.state = `点击名单入口进入 ${pathname}（${clicked ? '按钮点击' : '接口回退'}）；评分拆解/报告预览/复核发布流程只读核对`
        await shotFor(page, entry, 'teacher-test')
      },
    },

    /* ---- 班级/批次分析（FR-06） ---- */
    {
      key: 'teacher-batch-analytics',
      label: '班级/批次分析（小样本抑制/禁用导出）',
      expectedPath: `/teacher/batches/${batchId}/analytics`,
      pathText: `/teacher/batches/${batchId}/analytics`,
      run: async (page, ctx2, entry) => {
        await gotoPath(page, `/teacher/batches/${batchId}/analytics`)
        const { text } = await pageBasics(page, { headingEquals: batchName || undefined, headingIncludes: batchName ? [] : ['分析'] })
        for (const s of ['教师端 · 班级/批次分析', '切换教师授权批次', '数据范围', '当前已发布版本', '导出 CSV', '打印本页', '返回批次工作台']) {
          expectText(text, s, '班级/批次分析页')
        }
        if (ctx.batch && ctx.batch.ruleSetCode) expectText(text, ctx.batch.ruleSetCode, '教师分析页规则版本')
        const ui = await analyticsUiState(page)
        if (ui.suppressed) {
          expect(ui.exportDisabled === true, '小样本抑制时教师分析页「导出 CSV」应禁用')
          expectRegex(text, /已隐藏|暂无有效/, '教师分析页抑制态')
          expectNotText(text, '学生甲', '教师分析页')
          expectNotText(text, 'student_a', '教师分析页')
          entry.state = '小样本抑制：KPI/图表隐藏、导出禁用、无学生个人明细'
        } else {
          expect(ui.kpi === true, '非抑制态教师分析页应展示 KPI')
          expect(ui.exportDisabled === false, '非抑制态教师分析页「导出 CSV」应可用')
          expectAnyText(text, ['等级构成', '总分数段', '单项'], '教师分析页图表')
          entry.state = '数据态：KPI/图表可见、导出可用（未执行下载）'
        }
        entry.notes.push('教师分析页查看会写入 ANALYTICS_* 审计（系统既有留痕）；未触发 CSV/PNG 下载。')
        await shotFor(page, entry, 'teacher-batch-analytics')
      },
    },

    /* ---- 通知中心（公告弹层进入） ---- */
    {
      key: 'teacher-notifications',
      label: '通知公告弹层 → 通知中心',
      expectedPath: '/notifications',
      pathText: '/notifications（公告弹层进入）',
      run: async (page, ctx2, entry) => {
        await gotoPath(page, '/teacher')
        await page.locator('.topbar__bell').click()
        const panel = page.locator('.notice-panel-dialog').first()
        await panel.waitFor({ state: 'visible', timeout: 8000 })
        await page
          .waitForFunction(
            () => {
              const dlg = document.querySelector('.notice-panel-dialog')
              if (!dlg) return false
              return !dlg.querySelector('.state-panel--loading') && !!(dlg.querySelector('.notice-row') || dlg.querySelector('.state-panel--empty') || dlg.querySelector('.state-panel--error'))
            },
            null,
            { timeout: 8000 },
          )
          .catch(() => {})
        const ptext = await panel.innerText()
        for (const s of ['公告', '全部已读', '查看全部通知']) expectText(ptext, s, '公告弹层')
        const panelRows = await panel.locator('.notice-row').count()
        if (panelRows === 0) expectAnyText(ptext, ['暂无公告'], '公告弹层')
        await shotFor(page, entry, 'teacher-notification-panel', false)
        await panel.getByRole('button', { name: '查看全部通知', exact: true }).click()
        await page.waitForURL((url) => url.pathname === '/notifications', { timeout: 12000 })
        await waitReady(page)
        const { text } = await pageBasics(page, { headingEquals: '通知中心' })
        for (const s of ['通知类型', '全部', '全部已读']) expectText(text, s, '通知中心')
        expectAnyText(text, ['共 ', '暂无通知'], '通知中心列表/空态')
        entry.state = `公告弹层 ${panelRows} 条（未标记已读）；通知中心可达`
        await shotFor(page, entry, 'teacher-notifications')
      },
    },

    /* ---- 个人中心 ---- */
    {
      key: 'teacher-account',
      label: '个人中心（账户菜单入口）',
      expectedPath: '/account',
      pathText: '/account（顶栏账户菜单 → 个人中心）',
      run: async (page, ctx2, entry) => {
        await openAccountMenuAndGoCenter(page, entry)
        const { text } = await pageBasics(page, { headingEquals: '个人中心' })
        for (const s of ['账号信息', '修改密码', '登录名', '角色', 'teacher1', '保存显示名', '当前密码', '新密码', '确认新密码', '本页面不提供管理员重置密码、找回密码或强制首次改密']) {
          expectText(text, s, '个人中心')
        }
        const active = await page.locator('.topbar__user').first().evaluate((el) => el.classList.contains('topbar__user--active'))
        expect(active, '个人中心页顶栏用户区应高亮')
        entry.state = '账号信息与显示名/改密表单只读核对（未保存、未改密）'
        await shotFor(page, entry, 'teacher-account')
      },
    },
  ]
}

function buildTeacher2Routes(ctx) {
  const batchId = (ENV.admin && ENV.admin.preferredBatch && ENV.admin.preferredBatch.id) || (ENV.admin && ENV.admin.batches && ENV.admin.batches[0] && ENV.admin.batches[0].id) || 1
  const authExpect = [{ statuses: [403], test: () => true, reason: 'teacher2 未授权批次/班级访问（403 预期）' }]
  return [
    {
      key: 'menu-teacher2',
      label: '侧栏菜单项与角色工作区',
      pathText: '侧栏菜单',
      expectedPath: '/teacher',
      run: async (page, ctx2, entry) => {
        const info = await auditMenu(page, 'TEACHER')
        entry.state = `未授权教师菜单 ${info.count} 项与 AppLayout 一致`
      },
    },
    {
      key: 'teacher2-home',
      label: '未授权教师首页（0 班级/0 批次空态）',
      expectedPath: '/teacher',
      menu: { href: '/teacher', label: '学生成绩登记' },
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/teacher', '学生成绩登记')
        const { h1, text } = await pageBasics(page, { headingIncludes: ['今天从哪一批开始登记？'] })
        for (const s of ['学生体育测试成绩登记批次', '还没有体测批次', '尚未获得任何班级授权', '新建体测批次']) expectText(text, s, '未授权教师首页')
        expectText(text, '共 0 个批次', '未授权教师首页')
        expect((await page.locator('.batch-row').count()) === 0, '未授权教师首页不应展示批次')
        expectNotText(text, 'student_a', '未授权教师首页')
        expectNotText(text, '学生甲', '未授权教师首页')
        entry.state = `0 班级/0 批次空态；标题「${h1}」`
        await shotFor(page, entry, 'teacher2-home')
      },
    },
    {
      key: 'teacher2-batch-forbidden',
      label: '未授权教师访问批次（403 态，不泄露数据）',
      expectedPath: `/teacher/batches/${batchId}`,
      pathText: `/teacher/batches/${batchId}`,
      expectedApi: authExpect,
      run: async (page, ctx2, entry) => {
        await gotoPath(page, `/teacher/batches/${batchId}`)
        const { text } = await pageBasics(page, { headingIncludes: ['批次'] })
        const err = await assertErrorPanel(page, ['批次无法访问'], '未授权批次页')
        expectAnyText(err, ['未被授权', '未授权', '无权访问', '403'], '未授权批次页错误提示')
        for (const name of ['student_a', 'student_b', '学生甲', '学生乙', '学生丁']) expectNotText(text, name, '未授权批次页')
        expect((await page.locator('.batch-hero').count()) === 0, '未授权批次页不应渲染批次概览')
        entry.state = `批次 #${batchId} 返回 403 错误态，未泄露学生/批次明细`
        await shotFor(page, entry, 'teacher2-batch-forbidden')
      },
    },
    {
      key: 'teacher2-analytics-forbidden',
      label: '未授权教师访问班级分析（403 态，导出禁用）',
      expectedPath: `/teacher/batches/${batchId}/analytics`,
      pathText: `/teacher/batches/${batchId}/analytics`,
      expectedApi: authExpect,
      run: async (page, ctx2, entry) => {
        await gotoPath(page, `/teacher/batches/${batchId}/analytics`)
        const { text } = await pageBasics(page, { headingIncludes: ['分析'] })
        const err = await assertErrorPanel(page, ['班级分析数据加载失败'], '未授权分析页')
        expectAnyText(err, ['未被授权', '未授权', '无权访问', '403'], '未授权分析页错误提示')
        for (const name of ['student_a', 'student_b', '学生甲', '学生乙', '学生丁']) expectNotText(text, name, '未授权分析页')
        const exportBtn = page.locator('.page-head__actions button', { hasText: '导出 CSV' }).first()
        expect(await exportBtn.isDisabled().catch(() => true), '未授权/错误态下教师分析页「导出 CSV」应禁用')
        expect((await page.locator('.kpi-grid').count()) === 0, '未授权分析页不应展示 KPI')
        entry.state = `批次 #${batchId} 分析页返回 403 错误态；导出禁用、无个人明细`
        await shotFor(page, entry, 'teacher2-analytics-forbidden')
      },
    },
  ]
}

/* ============================================================================
 * 学生端（student_a）
 * ========================================================================== */

function buildStudentRoutes(ctx) {
  const flags = ctx.flags
  const student = ctx.student
  const growthDisabled = flags.growthEnabled === false
  const extDisabled = flags.extEnabled === false
  const growthExpect = growthDisabled
    ? [{ statuses: [403], test: /\/growth\//, reason: 'GROWTH_ENABLED=false（未启用，403 预期）' }]
    : []
  const extExpect = extDisabled ? [{ statuses: [403], test: /\/ext\//, reason: 'EXT_V2_ENABLED=false（未启用，403 预期）' }] : []
  const tests = student.tests || []

  return [
    {
      key: 'menu-student',
      label: '侧栏菜单项与角色工作区',
      pathText: '侧栏菜单',
      expectedPath: '/student',
      run: async (page, ctx2, entry) => {
        const info = await auditMenu(page, 'STUDENT')
        entry.state = `菜单 ${info.count} 项与 AppLayout 一致`
      },
    },

    /* ---- 学生首页 ---- */
    {
      key: 'student-home',
      label: '我的体质档案（分数/等级带/报告入口）',
      expectedPath: '/student',
      menu: { href: '/student', label: '我的体质档案' },
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/student', '我的体质档案')
        const { h1, text } = await pageBasics(page, { headingIncludes: ['你好，'] })
        const growthEntry = page.getByRole('button', { name: /进入综合提升工作台/ }).first()
        if (growthDisabled) {
          expect(!(await growthEntry.isVisible().catch(() => false)), 'GROWTH 未启用时首页不应显示综合提升入口')
          entry.notes.push('GROWTH 未启用：首页综合提升入口按预期隐藏。')
        } else {
          expect(text.includes('综合提升'), 'GROWTH 启用时首页应展示综合提升入口区')
          if (student.growthModuleVisible) expect(await growthEntry.isVisible().catch(() => false), '首页应显示「进入综合提升工作台」入口')
        }
        if (tests.length > 0) {
          for (const s of ['最近一次已发布成绩', '体测总分', '单项得分与解读报告', '单项得分与薄弱项', '教师解读报告', '历史与对比', '我的体测批次与免测申请', '查看单项拆解', '阅读解读报告']) {
            expectText(text, s, '学生首页')
          }
          const scoreText = (await page.locator('.score-display__value').first().innerText().catch(() => '')).trim()
          expectRegex(scoreText, /^\d+(\.\d+)?/, '学生首页总分')
          expectAnyText(text, ['该规则版本未配置等级', '等级带与当前分数位置'], '学生首页等级带')
          await shotFor(page, entry, 'student-home')
          // 报告入口：切到「教师解读报告」页签（只读展示，不调用模型）
          await page.getByRole('button', { name: '阅读解读报告', exact: true }).click()
          await page.waitForTimeout(600)
          const report = page.locator('.report').first()
          await report.waitFor({ state: 'visible', timeout: 10000 })
          const rtext = await report.innerText()
          expectText(rtext, '体测解读报告', '解读报告面板')
          expectAnyText(rtext, ['固定模板报告', '模型生成报告', '本次成绩暂未附带报告', '暂时无法读取报告'], '解读报告面板')
          const reportType = rtext.includes('固定模板报告') ? '固定模板报告' : rtext.includes('模型生成报告') ? '模型生成报告' : '未附带/空态'
          entry.state = `最新总分 ${scoreText.replace(/\s+/g, '')}；${tests.length} 条已发布记录；报告入口可达（${reportType}；未触发生成）`
          entry.notes.push('阅读解读报告仅切换页签展示既有报告；未调用模型生成接口。')
          await shotFor(page, entry, 'student-home-report')
        } else {
          expectAnyText(text, ['还没有已发布的体测成绩'], '学生首页空态')
          entry.state = '暂无已发布成绩（空态；不展示分数/报告入口）'
          await shotFor(page, entry, 'student-home')
        }
      },
    },

    /* ---- 历史成绩与趋势 ---- */
    {
      key: 'student-history',
      label: '历史成绩与对比（详情抽屉/可比趋势）',
      expectedPath: '/student/history',
      menu: { href: '/student/history', label: '历史成绩与对比' },
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/student/history', '历史成绩与对比')
        const { text } = await pageBasics(page, { headingEquals: '历史成绩与可比趋势' })
        expectRegex(text, /已发布记录共 \d+ 条/, '历史成绩页')
        if (tests.length < 2) {
          expectAnyText(text, ['至少需要两条已发布成绩才能对比', '暂无已发布的历史成绩'], '历史成绩页')
          entry.state = `已发布记录 ${tests.length} 条；不满足两条对比条件（空态/单条态）`
          await shotFor(page, entry, 'student-history')
          return
        }
        for (const s of ['基准成绩（较早）', '对比成绩（较新）', '成绩对比', '可比趋势', '全部记录']) expectText(text, s, '历史成绩页')
        const resultCard = page.locator('.result-card__status').first()
        await resultCard.waitFor({ state: 'visible', timeout: 12000 })
        const statusText = (await resultCard.innerText()).trim()
        expectAnyText(statusText, ['可直接比较', '不可直接比较'], '两次成绩对比结果')
        const comparable = statusText.includes('可直接比较')
        await shotFor(page, entry, 'student-history')

        // 全部记录 → 打开成绩详情抽屉（只读）
        await page.getByRole('tab', { name: '全部记录', exact: true }).click()
        await page.waitForTimeout(600)
        const recText = await contentText(page)
        for (const s of ['全部历史成绩', '查看拆解与报告']) expectText(recText, s, '全部记录页签')
        await page.getByRole('button', { name: /查看拆解与报告/ }).first().click()
        const drawer = page.locator('.el-drawer:visible').first()
        await drawer.waitFor({ state: 'visible', timeout: 10000 })
        await page.waitForFunction(
          () => {
            const isVisible = (el) => {
              const style = window.getComputedStyle(el)
              const rect = el.getBoundingClientRect()
              return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0
            }
            const ds = [...document.querySelectorAll('.el-drawer')].filter(isVisible)
            if (!ds.length) return false
            const d = ds[0]
            return !d.querySelector('.state-panel--loading') && !!(d.querySelector('.drawer-score') || d.querySelector('.state-panel--error'))
          },
          null,
          { timeout: 12000 },
        ).catch(() => {})
        const dtext = await drawer.innerText()
        for (const s of ['成绩详情', '体测总分', '单项得分与规则依据', '已发布解读报告']) expectText(dtext, s, '成绩详情抽屉')
        expectAnyText(dtext, ['固定模板报告', '模型生成报告', '本次成绩未附带报告', '暂时无法读取'], '成绩详情抽屉报告区')
        expectText(dtext, '等级带与当前分数位置', '成绩详情抽屉等级带')
        await shotFor(page, entry, 'student-history-detail', false)
        const closeBtn = drawer.locator('.el-drawer__close-btn').first()
        if (await closeBtn.isVisible().catch(() => false)) await closeBtn.click()
        else await page.keyboard.press('Escape')
        await drawer.waitFor({ state: 'hidden', timeout: 6000 }).catch(() => {})
        await page.waitForTimeout(400)

        // 可比趋势页签（只读）
        await page.getByRole('tab', { name: '可比趋势', exact: true }).click()
        await page.waitForTimeout(900)
        const trendText = await contentText(page)
        expectText(trendText, '可比批次趋势', '可比趋势页签')
        if (comparable) {
          expectAnyText(trendText, ['可比记录 ', '可比记录不足两次'], '可比趋势页签')
          if (trendText.includes('可比记录 ')) {
            const chart = page.locator('.trend-chart .echart__canvas').first()
            expect(await chart.isVisible().catch(() => false), '可比趋势页签应渲染趋势图')
          }
        } else {
          expectText(trendText, '不可比', '可比趋势页签')
        }
        entry.state = `已发布记录 ${tests.length} 条；状态「${statusText.replace(/\s+/g, ' ')}」；详情抽屉（${comparable ? '含趋势' : '不可比说明'}）与可比趋势页签可达`
        entry.notes.push('详情抽屉/趋势均为只读 GET；未切换基准记录、未写库。')
        await shotFor(page, entry, 'student-history-trend')
      },
    },

    /* ---- 综合提升工作台 ---- */
    {
      key: 'student-growth-overview',
      label: '综合提升工作台',
      expectedPath: '/student/growth',
      menu: { href: '/student/growth', label: '综合提升工作台' },
      expectedApi: [],
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/student/growth', '综合提升工作台')
        const { text } = await pageBasics(page, { headingEquals: '综合提升工作台' })
        if (growthDisabled) {
          const empty = await assertEmptyPanel(page, ['综合提升平台当前未启用'], '综合提升工作台')
          entry.category = 'disabled'
          entry.state = 'GROWTH 未启用（已显示「综合提升平台当前未启用」提示）'
          await shotFor(page, entry, 'student-growth-overview-disabled')
          return
        }
        expectAnyText(text, ['已具备生成画像与计划的成绩依据', '暂未具备生成计划的条件'], '综合提升工作台状态')
        for (const s of ['今天的训练与反馈入口', '体质画像与情景模拟', '饮食营养参考', '周报与教师复核', '查看画像', '查看营养参考', '查看周报', '授权设置']) {
          expectText(text, s, '综合提升工作台')
        }
        expectAnyText(text, ['去打卡反馈', '还没有本周训练计划', '本周课次已全部完成'], '综合提升工作台今日区域')
        expectRegex(text, /已授权 \d+ \/ \d+ 项/, '综合提升工作台授权概况')
        const mode = text.includes('去打卡反馈') ? '有本周计划/今日课次' : text.includes('本周课次已全部完成') ? '本周课次已完成' : '本周暂无计划（空态）'
        entry.state = `工作台可达；${mode}；授权/画像/饮食/周报入口可见`
        await shotFor(page, entry, 'student-growth-overview')
      },
    },

    /* ---- 授权设置 ---- */
    {
      key: 'student-growth-consents',
      label: '综合提升授权设置（分用途）',
      expectedPath: '/student/growth/consents',
      menu: { href: '/student/growth/consents', label: '授权设置' },
      expectedApi: growthExpect,
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/student/growth/consents', '授权设置')
        const { text } = await pageBasics(page, { headingEquals: '授权设置' })
        // PageHeader 的 description 通过 PageHelpTip 的 aria-label 暴露（非可见正文）；两者任一包含即可。
        const consentHelp =
          (await page
            .locator('.page-head .page-help')
            .first()
            .getAttribute('aria-label')
            .catch(() => '')) || ''
        expect(
          text.includes('综合提升功能按用途单独授权') || consentHelp.includes('综合提升功能按用途单独授权'),
          '授权设置页说明应包含「综合提升功能按用途单独授权」（可见文本或页面说明 aria-label）',
        )
        if (growthDisabled) {
          const err = await assertErrorPanel(page, ['未启用'], '授权设置页')
          expectText(err, '授权状态加载失败', '授权设置页')
          entry.category = 'disabled'
          entry.state = 'GROWTH 未启用（已显示明确禁用提示；未验证授权卡片）'
          await shotFor(page, entry, 'student-growth-consents-disabled')
          return
        }
        const cards = page.locator('.consent-card')
        const cardCount = await cards.count()
        expect(cardCount === 4, `授权卡片应为 4 项（PROFILE/TRAINING/NUTRITION/LOCATION），实际 ${cardCount}`)
        for (const purpose of ['PROFILE', 'TRAINING', 'NUTRITION', 'LOCATION']) {
          expectText(text, purpose, '授权设置页')
        }
        for (const s of ['授权版本', '最近授权', '最近撤回']) expectText(text, s, '授权设置页')
        const active = Object.entries(student.consents).filter(([, v]) => v === 'ACTIVE').length
        expect(await page.getByRole('button', { name: /开启授权|重新授权|撤回授权/ }).count() === 4, '每项授权卡片应有对应授权/撤回按钮')
        entry.state = `4 项分用途卡片；当前 ACTIVE ${active} 项（${Object.entries(student.consents).map(([k, v]) => `${k}=${v}`).join('、')}）；未点击授权/撤回`
        await shotFor(page, entry, 'student-growth-consents')
      },
    },

    /* ---- 体质画像与情景模拟 ---- */
    {
      key: 'student-growth-profile',
      label: '体质画像与情景模拟',
      expectedPath: '/student/growth/profile',
      menu: { href: '/student/growth/profile', label: '体质画像与模拟' },
      expectedApi: () => {
        if (growthDisabled) return growthExpect
        if (!consentActive(student, 'PROFILE')) return [{ statuses: [403], test: /\/growth\/me\/profile/, reason: '未开启 PROFILE 授权（403 预期）' }]
        if (!student.hasPublishedTest) return [{ statuses: [404], test: /\/growth\/me\/profile/, reason: '无已发布成绩（NO_PUBLISHED_TEST 预期）' }]
        return []
      },
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/student/growth/profile', '体质画像与模拟')
        const { text } = await pageBasics(page, { headingEquals: '体质画像与情景模拟' })
        if (growthDisabled) {
          const err = await assertErrorPanel(page, ['未启用'], '体质画像页')
          expectText(err, '画像暂时无法查看', '体质画像页')
          entry.category = 'disabled'
          entry.state = 'GROWTH 未启用（已显示明确禁用提示）'
          await shotFor(page, entry, 'student-growth-profile-disabled')
          return
        }
        if (!consentActive(student, 'PROFILE')) {
          const err = await assertErrorPanel(page, ['尚未开启', '授权'], '体质画像页')
          expectText(err, '画像暂时无法查看', '体质画像页')
          expectText(text, '去授权设置', '体质画像页')
          entry.state = '未开启 PROFILE 授权：显示授权门控错误态（未验证画像数据）'
          await shotFor(page, entry, 'student-growth-profile-consent')
          return
        }
        if (!student.hasPublishedTest) {
          const err = await assertErrorPanel(page, ['尚无已发布体测成绩', '无法生成'], '体质画像页')
          entry.state = '无已发布成绩：显示业务错误态（未验证画像数据）'
          await shotFor(page, entry, 'student-growth-profile-empty')
          return
        }
        for (const s of ['依据成绩', '体测总分', '五个维度', '已测与未测分开呈现', '相对优势项目', '可关注的薄弱项目', '情景模拟', '计算情景分数', '模拟项目', '返回工作台']) {
          expectText(text, s, '体质画像页')
        }
        expectAnyText(text, ['速度', '爆发力', '耐力', '柔韧', '力量'], '五维画像')
        expectAnyText(text, ['未测', '已测'], '五维画像状态')
        const dims = await page.locator('.dim-card').count()
        expect(dims >= 5, `应展示至少 5 个维度卡片，实际 ${dims}`)
        entry.state = `画像维度卡 ${dims} 个；已测/未测与情景模拟入口可达（未执行模拟）`
        entry.notes.push('情景模拟只校验「计算情景分数」入口，未点击（避免 POST 模拟请求）。')
        await shotFor(page, entry, 'student-growth-profile')
      },
    },

    /* ---- 训练计划与打卡 ---- */
    {
      key: 'student-growth-plan',
      label: '训练计划与打卡',
      expectedPath: '/student/growth/plan',
      menu: { href: '/student/growth/plan', label: '训练计划与打卡' },
      expectedApi: growthExpect,
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/student/growth/plan', '训练计划与打卡')
        const { text } = await pageBasics(page, { headingEquals: '我的训练计划' })
        expectText(text, '返回工作台', '训练计划页')
        if (growthDisabled) {
          const empty = await assertEmptyPanel(page, ['综合提升平台当前未启用'], '训练计划页')
          entry.category = 'disabled'
          entry.state = 'GROWTH 未启用（已显示「综合提升平台当前未启用」提示）'
          await shotFor(page, entry, 'student-growth-plan-disabled')
          return
        }
        if (!consentActive(student, 'TRAINING')) {
          const err = await assertErrorPanel(page, ['尚未开启', '训练安排'], '训练计划页')
          expectText(err, '计划暂时无法查看', '训练计划页')
          entry.state = '未开启 TRAINING 授权：页面内门控提示（未验证计划数据）'
          await shotFor(page, entry, 'student-growth-plan-consent')
          return
        }
        if (text.includes('本周计划')) {
          expectText(text, '关注项目', '训练计划页')
          expectAnyText(text, ['打卡反馈', '已反馈', '暂停计划', '当前状态不可操作', '查看预览条件', '申请恢复', '重新生成计划'], '训练计划页操作区')
          entry.state = '已有本周计划：关注项目、课次与打卡/调整入口可见（未打卡/未改期/未暂停）'
        } else {
          expectAnyText(text, ['预览训练安排（先看再确认）', '生成新计划', '重新生成'], '训练计划页预览表单')
          for (const s of ['关注项目', '场地', '单次时长上限', '每周目标次数', '可用星期', '时段']) expectText(text, s, '训练计划预览表单')
          entry.state = '本周暂无计划：预览表单可达（未预览/未确认）'
        }
        await shotFor(page, entry, 'student-growth-plan')
      },
    },

    /* ---- 饮食营养参考（三场景） ---- */
    {
      key: 'student-growth-meals',
      label: '饮食营养参考（外出就餐/自由查询/食堂选餐）',
      expectedPath: '/student/growth/meals',
      menu: { href: '/student/growth/meals', label: '饮食营养参考' },
      expectedApi: () => {
        if (growthDisabled) return growthExpect
        if (!consentActive(student, 'NUTRITION')) {
          return [
            { statuses: [403], test: /\/growth\/me\/nutrition\/foods/, reason: '未开启 NUTRITION 授权（403 预期）' },
            { statuses: [403], test: /\/growth\/me\/meals\/recommend/, reason: '未开启 NUTRITION 授权（403 预期）' },
          ]
        }
        return []
      },
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/student/growth/meals', '饮食营养参考')
        const { text } = await pageBasics(page, { headingEquals: '饮食营养参考' })
        for (const s of ['外出就餐', '自由查询', '食堂选餐（可选）']) expectText(text, s, '饮食营养参考页')
        if (growthDisabled) {
          const err = await assertErrorPanel(page, ['未启用'], '饮食营养参考页')
          expectAnyText(err, ['暂时无法读取食物营养库', '暂时无法给出搭配'], '饮食营养参考页')
          entry.category = 'disabled'
          entry.state = 'GROWTH 未启用（已显示明确禁用提示；未验证三场景）'
          await shotFor(page, entry, 'student-growth-meals-disabled')
          return
        }
        if (!consentActive(student, 'NUTRITION')) {
          const err = await assertErrorPanel(page, ['尚未开启', '饮食营养'], '饮食营养参考页')
          expectAnyText(err, ['暂时无法读取食物营养库', '暂时无法给出搭配'], '饮食营养参考页')
          expectText(text, '去授权设置', '饮食营养参考页')
          entry.state = '未开启 NUTRITION 授权：三场景门控错误态（未验证食物库/推荐/查询）'
          await shotFor(page, entry, 'student-growth-meals-consent')
          return
        }
        // 场景 1：外出就餐（默认）
        for (const s of ['不在食堂吃：点选食物，组合这一餐', '这一餐（校外 / 自选）', '我忌口的过敏原']) expectText(text, s, '外出就餐场景')
        const outsideFoods = await page.locator('.outside-food').count()
        const outsideEmpty = await visibleEmptyPanels(page)
        if (outsideFoods === 0 && outsideEmpty.length > 0) {
          expectAnyText(outsideEmpty.join('\n'), ['没有找到相关食物', '暂时无法读取食物营养库'], '外出就餐场景')
        } else {
          expect(outsideFoods > 0, '外出就餐场景应展示食物库卡片')
          expectText(text, '加入这一餐', '外出就餐场景')
        }
        expectText(text, '每 100 克', '外出就餐场景')
        await shotFor(page, entry, 'student-growth-meals-outside')

        // 场景 2：自由查询（模型路由只读；不输入、不查询，避免触发外部模型）
        await page.getByRole('tab', { name: '自由查询', exact: true }).click()
        await page.waitForTimeout(600)
        const lookupText = await contentText(page)
        for (const s of ['校内外食物都能查', '查询营养成分', 'AI 模型路由', '当前模型 · 只读']) expectText(lookupText, s, '自由查询场景')
        expect(await page.locator('.nutrition-input input').first().isVisible().catch(() => false), '自由查询应显示食物输入框')
        let lookupNote = 'AI 模型路由只读栏可见'
        if (student.modelRoute && student.modelRoute.externalEnabled === false) {
          expectText(lookupText, '外部模型当前未启用', '自由查询场景')
          lookupNote = '外部模型未启用提示可见'
        } else if (student.modelRoute) {
          lookupNote = `模型路由只读栏：${student.modelRoute.currentLabel || student.modelRoute.mode}`
        }
        await shotFor(page, entry, 'student-growth-meals-lookup')

        // 场景 3：食堂选餐（可选；只读核对，不记录/不换菜）
        await page.getByRole('tab', { name: '食堂选餐（可选）', exact: true }).click()
        await page.waitForTimeout(1000)
        await waitReady(page)
        const canteenText = await contentText(page)
        for (const s of ['在校食堂选餐（可选）', '去食堂吃饭时：按预算与忌口组合在售菜品', '按条件搭配', '预算（元）']) expectText(canteenText, s, '食堂选餐场景')
        const resultHead = await page.locator('.result-head').first().isVisible().catch(() => false)
        let canteenState
        if (resultHead) {
          const rtext = (await page.locator('.result-head').first().innerText()).trim()
          expectText(rtext, '预算', '食堂选餐结果')
          expectAnyText(rtext, ['有可行搭配', '无可行搭配'], '食堂选餐结果')
          expectText(canteenText, '当天共有', '食堂选餐结果')
          canteenState = rtext.includes('有可行搭配') ? '有可行搭配' : '无可行搭配（空/约束态）'
        } else {
          const err = await assertErrorPanel(page, ['暂时无法给出搭配'], '食堂选餐场景')
          canteenState = '错误态：' + err.replace(/\s+/g, ' ').slice(0, 80)
        }
        entry.state = `外出就餐（食物卡 ${outsideFoods} 个）、自由查询（${lookupNote}）、食堂选餐（${canteenState}）三场景可达；未输入/未记录/未换菜`
        entry.notes.push('未点击「查询营养成分」/「加入这一餐」/「记录这餐」/「锁定两道换一道」，避免模型调用与写库。')
        await shotFor(page, entry, 'student-growth-meals-canteen')
      },
    },

    /* ---- 每周复盘周报 ---- */
    {
      key: 'student-growth-reviews',
      label: '每周复盘周报',
      expectedPath: '/student/growth/reviews',
      menu: { href: '/student/growth/reviews', label: '每周复盘周报' },
      expectedApi: () => {
        if (growthDisabled) return growthExpect
        if (!consentActive(student, 'PROFILE')) return [{ statuses: [403], test: /\/growth\/me\/reviews/, reason: '未开启 PROFILE 授权（403 预期）' }]
        return [{ statuses: [409], test: /\/growth\/me\/reviews$/, reason: '本周无训练计划（NO_PLAN_FOR_WEEK，预期业务态）' }]
      },
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/student/growth/reviews', '每周复盘周报')
        const { text } = await pageBasics(page, { headingEquals: '每周复盘周报' })
        for (const s of ['选择要查看的日期', '统计区间']) expectText(text, s, '周报页')
        if (growthDisabled) {
          const err = await assertErrorPanel(page, ['未启用'], '周报页')
          expectText(err, '周报暂时无法查看', '周报页')
          entry.category = 'disabled'
          entry.state = 'GROWTH 未启用（已显示明确禁用提示）'
          await shotFor(page, entry, 'student-growth-reviews-disabled')
          return
        }
        if (!consentActive(student, 'PROFILE')) {
          const err = await assertErrorPanel(page, ['尚未开启', '授权'], '周报页')
          expectText(err, '周报暂时无法查看', '周报页')
          entry.state = '未开启 PROFILE 授权：周报门控错误态（未验证周报数据）'
          await shotFor(page, entry, 'student-growth-reviews-consent')
          return
        }
        const errs = await visibleErrorPanels(page)
        if (errs.length > 0) {
          const joined = errs.join('\n')
          expectText(joined, '周报暂时无法查看', '周报页错误态')
          expectText(joined, '该周没有训练计划', '周报页业务空态')
          entry.state = '本周无训练计划（NO_PLAN_FOR_WEEK 业务态；未生成周报）'
          entry.notes.push('跨周/无计划为业务空态（HTTP 409），未视作页面失败。')
          await shotFor(page, entry, 'student-growth-reviews-noplan')
          return
        }
        for (const s of ['本周到期 / 完成', '本周发生了什么', '教师复核通过后才展示解释内容', '本周周报状态']) expectText(text, s, '周报页')
        expectAnyText(text, ['尚未生成周报解释', '周报解释待教师复核', '本周周报已撤回', '周报解释未通过教师复核', '外部模型生成', '规则直接渲染', '模型回退规则模板'], '周报解释区')
        const stateHit = text.includes('周报解释待教师复核') ? '待教师复核' : text.includes('尚未生成周报解释') ? '尚未生成解释' : text.includes('本周周报已撤回') ? '已撤回' : '已有周报解释/状态'
        entry.state = `周报统计与事实卡片可见；解释区状态：${stateHit}（未生成/未撤回）`
        entry.notes.push('未点击「生成周报解释」「撤回本周周报」等写操作按钮。')
        await shotFor(page, entry, 'student-growth-reviews')
      },
    },

    /* ---- 扩展：体测报告分层解读 ---- */
    {
      key: 'student-ext-report',
      label: '体测报告分层解读（含 F7 综合素质）',
      expectedPath: '/student/ext/report',
      menu: { href: '/student/ext/report', label: '体测报告分层解读' },
      expectedApi: () => {
        if (extDisabled) return extExpect
        if (!student.hasPublishedTest) {
          return [
            { statuses: [422], test: /\/ext\/students\/me\/reports\/layered/, reason: '无已发布成绩（NO_PUBLISHED_TEST 预期）' },
            { statuses: [422], test: /\/ext\/students\/me\/quality-evaluation/, reason: '无已发布成绩（预期）' },
          ]
        }
        return []
      },
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/student/ext/report', '体测报告分层解读')
        const { text } = await pageBasics(page, { headingEquals: '体测报告分层解读' })
        if (extDisabled) {
          const err = await assertErrorPanel(page, ['未启用'], '分层报告页')
          expectText(err, '报告加载失败', '分层报告页')
          entry.category = 'disabled'
          entry.state = 'EXT_V2 未启用（已显示明确禁用提示；未验证分层报告）'
          await shotFor(page, entry, 'student-ext-report-disabled')
          return
        }
        if (!student.hasPublishedTest) {
          await assertErrorPanel(page, ['暂无已发布', '无法', '体测'], '分层报告页')
          entry.state = '无已发布成绩：分层报告不可用（业务错误态）'
          await shotFor(page, entry, 'student-ext-report-empty')
          return
        }
        for (const s of ['第一层 · 实测结果', '第二层 · 规则计算结果', '第三层 · AI 参考建议', '规则总分', '等级', 'AI 标识', '导出分层 CSV', '打印 / 导出 PDF', '综合素质发展性参考描述（F7）', '生成发展性参考描述']) {
          expectText(text, s, '分层报告页')
        }
        expectAnyText(text, ['生成 AI 解读', '重新生成 AI 解读'], '分层报告页 AI 入口')
        const aiState = text.includes('尚未生成 AI 参考解读')
          ? '尚未生成 AI 参考解读'
          : text.includes('纯规则回退')
            ? '纯规则回退（非 AI 生成）'
            : text.includes('AI 生成完成')
              ? '已有 AI 生成解读'
              : '存在既有 AI 输出/冲突提示'
        const qualityState = text.includes('尚未生成综合素质评价参考') ? 'F7 尚未生成' : 'F7 已有参考描述'
        const errs = await visibleErrorPanels(page)
        expect(errs.length === 0, '分层报告页不应出现加载错误：' + errs.join(' | '))
        entry.state = `实测/规则/AI 三层只读展示（${aiState}）；${qualityState}；未点击生成/导出/打印`
        entry.notes.push('仅读取既有分层报告与 F7 评价；未触发 explain/quality/导出/打印（避免真实模型与下载）。')
        await shotFor(page, entry, 'student-ext-report')
      },
    },

    /* ---- 扩展：健康筛查与训练指南 ---- */
    {
      key: 'student-ext-training',
      label: '健康筛查与训练指南',
      expectedPath: '/student/ext/training',
      menu: { href: '/student/ext/training', label: '健康筛查与训练指南' },
      expectedApi: extExpect,
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/student/ext/training', '健康筛查与训练指南')
        const { text } = await pageBasics(page, { headingEquals: '健康筛查与训练指南' })
        for (const s of ['运动前健康筛查', '高风险项', '中风险项', '生成训练指南草案', '我的训练指南']) expectText(text, s, '健康筛查与训练指南页')
        if (extDisabled) {
          const err = await assertErrorPanel(page, ['未启用'], '健康筛查与训练指南页')
          expectText(err, '列表加载失败', '健康筛查与训练指南页')
          entry.category = 'disabled'
          entry.state = 'EXT_V2 未启用（筛查表单可见，列表显示明确禁用提示；未验证指南数据）'
          await shotFor(page, entry, 'student-ext-training-disabled')
          return
        }
        const rows = await page.locator('.rx-tab').count()
        const errs = await visibleErrorPanels(page)
        expect(errs.length === 0, '训练指南页不应出现加载错误：' + errs.join(' | '))
        if (rows === 0) {
          expectText(text, '还没有训练指南', '训练指南页')
          entry.state = '尚无训练指南（空态；未生成草案）'
        } else {
          expectText(text, '训练指南 #', '训练指南页')
          expectAnyText(text, ['F · 频次', '建议先完成医学评估', '提交教师复核', '已提交，等待体育教师复核', '教师已驳回', '已通过教师复核'], '训练指南详情')
          entry.state = `已有训练指南 ${rows} 条（只读核对；未生成/未提交复核）`
        }
        entry.notes.push('未点击「生成训练指南草案」/「提交教师复核」（避免模型调用与写库）。')
        await shotFor(page, entry, 'student-ext-training')
      },
    },

    /* ---- 扩展：营养参考搭配 ---- */
    {
      key: 'student-ext-nutrition',
      label: '营养参考搭配',
      expectedPath: '/student/ext/nutrition',
      menu: { href: '/student/ext/nutrition', label: '营养参考搭配' },
      expectedApi: () => {
        if (extDisabled) return extExpect
        if (!student.hasPublishedTest) return [{ statuses: [422], test: /\/ext\/students\/me\/nutrition/, reason: '无已发布成绩（预期）' }]
        return []
      },
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/student/ext/nutrition', '营养参考搭配')
        const { text } = await pageBasics(page, { headingEquals: '营养目标区间与搭配参考' })
        for (const s of ['基础信息与训练负荷', '身高（cm）', '体重（kg）', '体脂率（%）', '训练负荷', '计算参考区间并生成搭配']) {
          expectText(text, s, '营养参考搭配页')
        }
        if (extDisabled) {
          const err = await assertErrorPanel(page, ['未启用'], '营养参考搭配页')
          expectText(err, '营养记录加载失败', '营养参考搭配页')
          entry.category = 'disabled'
          entry.state = 'EXT_V2 未启用（表单可见，结果区显示明确禁用提示；未验证营养数据）'
          await shotFor(page, entry, 'student-ext-nutrition-disabled')
          return
        }
        if (!student.hasPublishedTest) {
          await assertErrorPanel(page, ['营养记录加载失败'], '营养参考搭配页')
          entry.state = '无已发布成绩：营养参考不可用（业务错误态）'
          await shotFor(page, entry, 'student-ext-nutrition-empty')
          return
        }
        const errs = await visibleErrorPanels(page)
        expect(errs.length === 0, '营养参考页不应出现加载错误：' + errs.join(' | '))
        const hasResult = await page.locator('.result-block, .metric-card').first().isVisible().catch(() => false)
        if (hasResult || text.includes('每日参考目标')) {
          expectAnyText(text, ['每日参考目标', '本次参考结果'], '营养参考结果')
          entry.state = '已有营养参考结果：每日参考目标/计算依据只读展示（未重新生成）'
        } else {
          expectText(text, '尚未生成营养参考搭配', '营养参考搭配页')
          entry.state = '尚无营养参考记录（空态；未生成）'
        }
        entry.notes.push('未点击「计算参考区间并生成搭配」（避免模型调用与写库）。')
        await shotFor(page, entry, 'student-ext-nutrition')
      },
    },

    /* ---- 扩展：附近运动场所 ---- */
    {
      key: 'student-ext-venues',
      label: '附近运动场所（高德/缓存/授权门控）',
      expectedPath: '/student/ext/venues',
      menu: { href: '/student/ext/venues', label: '附近运动场所' },
      expectedApi: () => {
        if (extDisabled) return extExpect
        return [{ statuses: [403], test: /\/ext\/venues\/search/, reason: 'LOCATION 授权或 VENUE 灰度门控（403 预期）' }]
      },
      run: async (page, ctx2, entry) => {
        await menuGoto(page, entry, '/student/ext/venues', '附近运动场所')
        const { text } = await pageBasics(page, { headingEquals: '附近运动场所' })
        // 当前页面（FR-02 分页改造后）：常用筛选直接可见；手动中心点/输入坐标系收在「高级设置」折叠区。
        for (const s of [
          '场馆名称或关键词',
          '场所类型',
          '搜索范围',
          '高级设置：手动指定中心点',
          '搜索附近场所',
          '定位仅用于本次周边查询，不保存你的实时位置。',
        ]) {
          expectText(text, s, '附近运动场所页')
        }
        const advToggle = page.locator('.advanced-toggle').first()
        await advToggle.click()
        await page.locator('#venue-advanced').waitFor({ state: 'visible', timeout: 5000 })
        const advText = await page.locator('#venue-advanced').innerText()
        for (const s of ['输入坐标系', '中心经度', '中心纬度', '恢复默认中心']) {
          expectText(advText, s, '附近运动场所高级设置')
        }
        if (extDisabled) {
          const err = await assertErrorPanel(page, ['未启用'], '附近运动场所页')
          expectText(err, '场所搜索失败', '附近运动场所页')
          entry.category = 'disabled'
          entry.state = 'EXT_V2 未启用（已显示明确禁用提示；未验证高德/缓存）'
          await shotFor(page, entry, 'student-ext-venues-disabled')
          return
        }
        if (!consentActive(student, 'LOCATION')) {
          const empty = await assertEmptyPanel(page, ['需要先开启「附近运动场所定位」授权'], '附近运动场所页')
          expectText(text, '前往授权设置', '附近运动场所页')
          entry.state = '未开启 LOCATION 授权：清晰授权门控提示（未验证高德实景/降级；高德外部依赖未触发）'
          entry.notes.push('LOCATION 未授权时不点击「前往授权设置」，不写授权；高德实景/缓存降级仅由源码/其他证据覆盖。')
          await shotFor(page, entry, 'student-ext-venues-consent')
          return
        }
        const errs = await visibleErrorPanels(page)
        if (errs.length > 0) {
          const joined = errs.join('\n')
          expectAnyText(joined, ['需要先开启', '已临时停用', '高德', '缓存', '超时', '网络', '服务', '场所搜索失败'], '附近运动场所错误态')
          entry.state = '场所搜索错误态（清晰提示）：' + joined.replace(/\s+/g, ' ').slice(0, 110)
          entry.notes.push('外部高德依赖失败或灰度停用按清晰错误/占位处理，不计为系统链路失败。')
          await shotFor(page, entry, 'student-ext-venues-error')
          return
        }
        const empty = await visibleEmptyPanels(page)
        if (empty.length > 0) {
          expectText(empty.join('\n'), '附近没有找到符合条件的运动场所', '附近运动场所空态')
          entry.state = '已授权 LOCATION；高德/缓存返回空结果（清晰空态）'
          await shotFor(page, entry, 'student-ext-venues-empty')
          return
        }
        const meta = page.locator('.result-meta').first()
        await meta.waitFor({ state: 'visible', timeout: 15000 })
        const metaText = await meta.innerText()
        expectText(metaText, '数据来源：', '附近运动场所结果')
        // 当前页面来源芯片：数据来源：实时数据 / 数据来源：缓存数据（降级）；保留旧版高德文案兼容。
        expectAnyText(
          metaText,
          ['实时数据', '缓存数据（降级）', '高德 v5 接口', '高德异常 · 本地缓存降级', '未配置 Key · 本地缓存降级'],
          '附近运动场所数据来源',
        )
        const venueTextNow = await page.locator('body').innerText()
        const degraded = metaText.includes('降级') || venueTextNow.includes('降级')
        if (degraded) {
          expectAnyText(venueTextNow, ['未配置高德', '高德服务暂不可用', '降级', '缓存数据'], '附近运动场所降级提示')
        }
        const venueCards = await page.locator('.venue-card').count()
        const source =
          metaText.includes('实时数据') || metaText.includes('高德 v5 接口')
            ? '高德实时数据'
            : '缓存数据（降级）'
        entry.state = `LOCATION 已授权；数据来源=${source}；场所卡 ${venueCards} 个${degraded ? '；降级/占位提示可见' : ''}`
        if (venueCards > 0) expectAnyText(text, ['在地图应用中查看', '在高德地图查看'], '附近运动场所结果')
        await shotFor(page, entry, 'student-ext-venues')
      },
    },

    /* ---- 通知中心（公告弹层 + 公告详情 + 通知中心） ---- */
    {
      key: 'student-notifications',
      label: '通知公告弹层/公告详情 → 通知中心',
      expectedPath: '/notifications',
      pathText: '/notifications（公告弹层/详情进入）',
      run: async (page, ctx2, entry) => {
        await gotoPath(page, '/student')
        await page.locator('.topbar__bell').click()
        const panel = page.locator('.notice-panel-dialog').first()
        await panel.waitFor({ state: 'visible', timeout: 8000 })
        await page
          .waitForFunction(
            () => {
              const dlg = document.querySelector('.notice-panel-dialog')
              if (!dlg) return false
              return !dlg.querySelector('.state-panel--loading') && !!(dlg.querySelector('.notice-row') || dlg.querySelector('.state-panel--empty') || dlg.querySelector('.state-panel--error'))
            },
            null,
            { timeout: 8000 },
          )
          .catch(() => {})
        const ptext = await panel.innerText()
        for (const s of ['公告', '全部已读', '查看全部通知']) expectText(ptext, s, '公告弹层')
        const panelRows = await panel.locator('.notice-row').count()
        await shotFor(page, entry, 'student-notification-panel', false)
        let detailVerified = false
        let detailState = ''
        if (panelRows > 0) {
          await panel.locator('.notice-row').first().click()
          const detail = page.locator('.notice-detail-dialog').first()
          await detail.waitFor({ state: 'visible', timeout: 8000 })
          await detail.locator('.notice-detail').first().waitFor({ state: 'visible', timeout: 6000 })
          const dtext = await detail.innerText()
          expectAnyText(dtext, ['未读', '已读'], '公告详情')
          expectText(dtext, '类型：', '公告详情')
          expectAnyText(dtext, ['标记已读', '前往查看', '已读'], '公告详情操作区')
          await shotFor(page, entry, 'student-notification-detail', false)
          // 只关闭详情（不点标记已读），不改动已读状态
          await detail.locator('button[aria-label="关闭公告"]').first().click()
          await detail.waitFor({ state: 'hidden', timeout: 6000 }).catch(() => {})
          detailVerified = true
          detailState = '公告详情可达（未自动标已读、未手动标记已读）'
        } else {
          expectAnyText(ptext, ['暂无公告'], '公告弹层')
          detailState = '暂无公告（空态）'
        }
        await panel.getByRole('button', { name: '查看全部通知', exact: true }).click()
        await page.waitForURL((url) => url.pathname === '/notifications', { timeout: 12000 })
        await waitReady(page)
        const { text } = await pageBasics(page, { headingEquals: '通知中心' })
        for (const s of ['通知类型', '全部', '全部已读']) expectText(text, s, '通知中心')
        let listState
        if (text.includes('暂无通知')) {
          listState = '通知列表为空（空态）'
        } else {
          expectRegex(text, /共 \d+ 条/, '通知中心列表')
          expectRegex(text, /未读 \d+ 条/, '通知中心未读数')
          const rows = await page.locator('.notice-row').count()
          expect(rows > 0, '通知中心应展示通知行')
          listState = `通知列表 ${rows} 行（未点击单条/全部已读）`
        }
        entry.state = `公告弹层 ${panelRows} 条；${detailState}；${listState}`
        entry.notes.push('未点击单条通知、未点击「全部已读」/「标记未读」，不改变已读状态。')
        await shotFor(page, entry, 'student-notifications')
      },
    },

    /* ---- 个人中心 ---- */
    {
      key: 'student-account',
      label: '个人中心（账户菜单入口）',
      expectedPath: '/account',
      pathText: '/account（顶栏账户菜单 → 个人中心）',
      run: async (page, ctx2, entry) => {
        await openAccountMenuAndGoCenter(page, entry)
        const { text } = await pageBasics(page, { headingEquals: '个人中心' })
        for (const s of ['账号信息', '修改密码', '登录名', '角色', 'student_a', '保存显示名', '当前密码', '新密码', '确认新密码', '本页面不提供管理员重置密码、找回密码或强制首次改密']) {
          expectText(text, s, '个人中心')
        }
        const active = await page.locator('.topbar__user').first().evaluate((el) => el.classList.contains('topbar__user--active'))
        expect(active, '个人中心页顶栏用户区应高亮')
        entry.state = '账号信息与显示名/改密表单只读核对（未保存、未改密）'
        await shotFor(page, entry, 'student-account')
      },
    },
  ]
}

/* ============================================================================
 * 证据与汇总输出
 * ========================================================================== */

function mdCell(value, max = 220) {
  let s = String(value === null || value === undefined ? '' : value)
    .replace(/\|/g, '\\|')
    .replace(/\r?\n+/g, ' ')
    .trim()
  if (s.length > max) s = s.slice(0, max - 1) + '…'
  return s
}

function resultLabel(entry) {
  if (entry.status === 'FAIL') return '❌ 失败'
  if (entry.category === 'disabled') return '∅ 未启用/未验证'
  return '✅ 通过'
}

function roleHeading(role) {
  if (role === 'ADMIN') return '管理员（admin）'
  if (role === 'TEACHER') return '教师（teacher1 + teacher2）'
  return '学生（student_a）'
}

function buildSummary(exitCode) {
  const lines = []
  const failed = results.filter((r) => r.status === 'FAIL')
  const disabled = results.filter((r) => r.category === 'disabled')
  const passed = results.filter((r) => r.status === 'PASS' && r.category !== 'disabled')
  lines.push('# 全链路阶段 D2：三角色页面与扩展 / FR-06 模块只读遍历结果')
  lines.push('')
  lines.push(`- 运行时间：${RUN_DATE}（Asia/Shanghai；startedAt=${STARTED_AT}）`)
  lines.push(`- 前端地址：${BASE}`)
  lines.push(`- 浏览器：${executablePath}（${process.env.HC_HEADED === '1' ? '有头' : '无头'}，视口 ${VIEWPORT.width}×${VIEWPORT.height}）`)
  lines.push(`- 输出目录：${OUT}`)
  lines.push(`- 结果：${exitCode === 0 ? '✅ 通过（无失败项；含预期未启用/业务空态）' : '❌ 存在失败或致命错误'}；通过 ${passed.length} / 未启用-未验证 ${disabled.length} / 失败 ${failed.length}（共 ${results.length} 项）`)
  lines.push('- 只读声明：本脚本未提交表单、未保存/启用/发布/导入、未下载 CSV/PNG、未标记通知已读、未改密、未生成 AI/周报/打卡/确认计划；未修改旧 E2E 脚本、业务源码与旧证据目录。')
  lines.push('')
  lines.push('## 1. 环境与功能开关探测')
  lines.push('')
  const f = ENV.flags || {}
  lines.push(`- GROWTH_ENABLED：${f.growthEnabled === true ? '已启用（true）' : f.growthEnabled === false ? '未启用（false）' : '探测失败/未知'}${f.growthNote ? '；' + f.growthNote : ''}`)
  lines.push(`- EXT_V2_ENABLED：${f.extEnabled === true ? '已启用（true）' : f.extEnabled === false ? '未启用（false）' : '探测失败/未知'}`)
  lines.push(`- 高德 Web Key（模型控制台回显）：${f.amapConfigured === true ? '已配置' : f.amapConfigured === false ? '未配置（仅缓存降级）' : '未知'}；扩展模型渠道 ${f.extProviders === null || f.extProviders === undefined ? '未知' : f.extProviders + ' 个'}`)
  if (ENV.admin) {
    lines.push(`- 管理员探测：批次 ${ENV.admin.batches ? ENV.admin.batches.length : 0} 个；规则版本 ${ENV.admin.rules ? ENV.admin.rules.length : 0} 个；GB_2014 规则 ID=${ENV.admin.gbRule ? ENV.admin.gbRule.id : '未找到'}；选中教学批次 #${ENV.admin.preferredBatch ? ENV.admin.preferredBatch.id : '—'}`)
  }
  if (ENV.teacher1) {
    lines.push(`- teacher1 探测：授权班级 ${ENV.teacher1.classes ? ENV.teacher1.classes.length : 0} 个；批次 ${ENV.teacher1.batches ? ENV.teacher1.batches.length : 0} 个；选中批次 #${ENV.teacher1.batchId || '—'}（${ENV.teacher1.batch ? ENV.teacher1.batch.name : '—'}）；测试 ${ENV.teacher1.tests ? ENV.teacher1.tests.length : 0} 条`)
  }
  if (ENV.teacher2) {
    lines.push(`- teacher2 探测：授权班级 ${ENV.teacher2.classes ? ENV.teacher2.classes.length : 0} 个；批次 ${ENV.teacher2.batches ? ENV.teacher2.batches.length : 0} 个（预期 0/空）`)
  }
  if (ENV.student) {
    lines.push(`- student_a 探测：已发布成绩 ${ENV.student.tests ? ENV.student.tests.length : 0} 条；hasPublishedTest=${ENV.student.hasPublishedTest}；授权=${Object.entries(ENV.student.consents || {}).map(([k, v]) => `${k}=${v}`).join('、') || '无'}；模型路由=${ENV.student.modelRoute ? ENV.student.modelRoute.currentLabel || ENV.student.modelRoute.mode : '未读取'}`)
  }
  lines.push('')
  lines.push('## 2. 逐角色逐入口结果')
  lines.push('')
  for (const role of ['ADMIN', 'TEACHER', 'STUDENT']) {
    const rows = results.filter((r) => r.role === role)
    if (!rows.length) continue
    lines.push(`### ${roleHeading(role)}`)
    lines.push('')
    lines.push('| # | 类型 | 入口 / 路由 | 结果 | 状态 / 备注 | 截图 |')
    lines.push('| --- | --- | --- | --- | --- | --- |')
    rows.forEach((r, i) => {
      const path = r.pathActual || r.path || ''
      const meta = [r.state, r.error ? `错误：${r.error}` : '', ...(r.notes || [])].filter(Boolean).join('；')
      const shots = (r.shots || []).join('<br>')
      lines.push(`| ${i + 1} | ${r.kind === 'check' ? '检查' : '页面'} | ${mdCell(r.label)}<br>\`${mdCell(path, 80)}\` | ${resultLabel(r)} | ${mdCell(meta, 300)} | ${mdCell(shots, 100)} |`)
    })
    lines.push('')
  }
  if (globalIssues.length) {
    lines.push('## 3. 环境 / 探测告警')
    lines.push('')
    for (const issue of globalIssues) lines.push(`- ${issue}`)
    lines.push('')
  }
  const expGroup = new Map()
  for (const e of expectedApiEvents) {
    const k = `${e.status} ${e.method} ${e.path}｜${e.reason}`
    expGroup.set(k, (expGroup.get(k) || 0) + 1)
  }
  lines.push('## 4. 预期 API 4xx（未启用 / 未授权 / 业务空态 / 越权校验）')
  lines.push('')
  if (expGroup.size === 0) {
    lines.push('（本轮未出现预期的 4xx；或相关分支未触发）')
  } else {
    lines.push('| 状态/方法/路径 | 原因 | 次数 |')
    lines.push('| --- | --- | --- |')
    for (const [k, n] of [...expGroup.entries()].sort()) {
      const [p, reason] = k.split('｜')
      lines.push(`| \`${mdCell(p, 120)}\` | ${mdCell(reason || '', 160)} | ${n} |`)
    }
  }
  lines.push('')
  lines.push('## 5. 未预期错误与失败项')
  lines.push('')
  const unexpConsole = unexpectedErrors.consoleErrors
  const unexpApi = unexpectedErrors.apiErrors
  const unexpPage = unexpectedErrors.pageErrors
  const unexpReq = unexpectedErrors.requestFailed
  if (!failed.length && !unexpConsole.length && !unexpApi.length && !unexpPage.length && !unexpReq.length && !globalIssues.length && !fatalErrors.length) {
    lines.push('未发现未预期的页面错误、控制台错误、API 4xx/5xx 或失败项。')
  } else {
    if (fatalErrors.length) {
      lines.push('### 致命错误')
      for (const e of fatalErrors) lines.push('```text\n' + e + '\n```')
      lines.push('')
    }
    if (failed.length) {
      lines.push('### 失败项')
      lines.push('| 角色 | 入口 / 路由 | 断言 / 错误 | 截图 |')
      lines.push('| --- | --- | --- | --- |')
      for (const r of failed) {
        lines.push(`| ${r.role} | ${mdCell(r.label)}<br>\`${mdCell(r.pathActual || r.path || '', 80)}\` | ${mdCell(r.error, 360)} | ${mdCell((r.shots || []).join('<br>'), 100)} |`)
      }
      lines.push('')
    }
    if (unexpPage.length || unexpConsole.length || unexpApi.length || unexpReq.length) {
      lines.push('### 未预期页面 / 控制台 / 网络错误')
      for (const e of unexpPage) lines.push(`- [${e.role}/${e.key}] pageerror：${e.message}`)
      for (const e of unexpConsole) lines.push(`- [${e.role}/${e.key}] console：${e.text}${e.url ? ' @ ' + e.url : ''}`)
      for (const e of unexpApi) lines.push(`- [${e.role}/${e.key}] API ${e.status} ${e.method} ${e.path}`)
      for (const e of unexpReq) lines.push(`- [${e.role}/${e.key}] 请求失败 ${e.method} ${e.path} ${e.failure}`)
      lines.push('')
    }
  }
  lines.push('## 6. 只读边界、数据残留与未覆盖项')
  lines.push('')
  lines.push('- 数据残留（系统既有审计，不是本脚本业务写入）：登录 `LOGIN`；管理员/教师查看分析页的 `ANALYTICS_OVERVIEW_VIEW` / `ANALYTICS_SMALL_SAMPLE_VIEW` / `ANALYTICS_BATCH_VIEW`；班级成长汇总小样本查看审计；打开页面触发的只读 GET 不写业务表。')
  lines.push('- 本脚本不修改：旧 E2E 脚本（browser_flow / growth_flow / aud_flow / aud03_local / analytics_flow）、业务源码、迁移、旧证据目录（`docs/evidence/` 根、`aud-e2e`、`aud03-local`、`analytics`、`ui-audit` 等）；本脚本全部输出仅写本目录。')
  lines.push('- 未覆盖（由 D1 `fullchain_auth_flow.mjs` 负责）：401 会话失效、退出登录、顶栏「切换账号」及 `/login?switched=1`、V15 `account_credential_version`/`SESSION_REVOKED` 的改密后旧会话失效、个人中心显示名/改密真实提交、通知单条/全部已读写入、账号 CSV 预检/确认导入写库、国标样例 CSV/PNG 真实下载与文件名、打印。')
  lines.push('- 00:10～00:19 未提交 UI 适配：顶栏账户菜单（`.topbar__account-trigger` + `#account-menu` → 个人中心/切换账号/退出登录；本脚本仅点击「个人中心」）、`/admin/announcements` 系统公告（00:19 新增菜单/路由；本脚本只读核对列表与新建入口，不点击发布/撤回/编辑，不触发 SYSTEM 通知群发）、`/account` 新文案（改密成功后其他会话失效）。')
  lines.push('- 执行前必须确认 18080 为**当前工作区重建后的 jar**（含 V15 `account_credential_version`、账户菜单、`/admin/announcements` 与 `/api/v1/admin/announcements`）；旧 jar 会导致系统公告 404、账户菜单/改密文案不一致，不能据此判定当前工作区失败。')
  lines.push('- 未覆盖（外部依赖/环境边界）：不调用真实外部模型（分层报告/训练指南/营养/F7 的生成、周报生成、食物大模型检索均只验证入口或既有只读结果，不触发 POST）；高德场景仅在 LOCATION 已授权时验证真实/降级返回；LOCATION 未授权或未配置 Key 时仅验证清晰门控/占位提示，不声称实景数据可用；不验证真实短信/微信/邮件通知（系统未启用）。')
  lines.push('- 未覆盖（数据态边界）：分析页非抑制态（有效样本 ≥5）的数据表、逐图 PNG 导出、CSV 下载与打印在本脚本中分支验证；当前 seed/演示数据通常为小样本抑制，完整 5 人夹具由 C2 `analytics_flow.mjs` 覆盖；本脚本不重建数据、不造数。')
  lines.push('- 未覆盖（非 D2 范围）：390px 移动端布局、键盘全程/读屏/200% 缩放/物理打印/跨浏览器（A17 边界）、性能基准、真实模型双评（RES-01/02）、决策门控项（EXAM-06/AI-01/AI-07/EXAM-01/AI-09/AUD-06 边界/FR-06 R08-R09）。')
  lines.push('- 菜单可达性：admin/teacher1/student_a 逐项点击侧栏全部菜单并校验 URL 与高亮；teacher2 仅验证菜单存在 + 首页空态 + 未授权批次/分析 403 态（其菜单逐项点击由 teacher1 覆盖）。')
  lines.push('- 路由与 UI 选择器基于 2026-12-28 00:0x（Asia/Shanghai）只读核对源码；若执行前 UI 再有改动，先核对并适配脚本（不改页面代码）。')
  lines.push('')
  lines.push('## 7. 截图与日志索引')
  lines.push('')
  lines.push(`- 截图 ${screenshots.length} 张：见本目录 \`*.png\`（命名 \`NN-<key>.png\`，失败态为 \`FAIL-*.png\`）。`)
  lines.push('- `result.json`：机器可读结果（元数据、开关、逐项结果、预期/未预期错误、截图清单）。')
  lines.push('- `console-errors.log`：未预期 console / pageerror / 请求失败明细。')
  lines.push('- `api-errors.log`：全部 API ≥400 明细（含预期 4xx 与原因）。')
  lines.push('')
  lines.push('> 结论口径：只有实际执行结果才有效；`∅ 未启用/未验证` 表示模块未启用或授权/数据态未满足，已核对页面可达与明确提示，不声称已验证其真实功能；`小样本抑制`、`本周无计划`、`未授权` 属预期业务态，不计为失败。')
  lines.push('')
  return lines.join('\n')
}

function writeEvidence(exitCode) {
  const failed = results.filter((r) => r.status === 'FAIL')
  const meta = {
    stage: 'D2',
    title: '三角色页面与扩展/FR-06 模块只读遍历',
    startedAt: STARTED_AT,
    finishedAt: nowIso(),
    runDate: RUN_DATE,
    frontend: BASE,
    evidenceDir: OUT,
    browser: executablePath,
    viewport: VIEWPORT,
    node: process.version,
    exitCode,
    counts: {
      total: results.length,
      passed: results.filter((r) => r.status === 'PASS' && r.category !== 'disabled').length,
      disabled: results.filter((r) => r.category === 'disabled').length,
      failed: failed.length,
    },
    flags: ENV.flags,
    env: {
      admin: ENV.admin
        ? {
            batches: ENV.admin.batches,
            classes: ENV.admin.classes,
            usersTotal: ENV.admin.usersTotal,
            rules: ENV.admin.rules,
            gbRule: ENV.admin.gbRule,
            preferredBatch: ENV.admin.preferredBatch,
            extConsoleSummary: ENV.admin.extConsole
              ? {
                  activeSummary: ENV.admin.extConsole.activeSummary,
                  amapConfigured: ENV.admin.extConsole.amapConfigured,
                  providers: (ENV.admin.extConsole.providers || []).map((p) => ({
                    providerCode: p.providerCode,
                    modelName: p.modelName,
                    isEnabled: p.isEnabled,
                    healthStatus: p.healthStatus,
                  })),
                }
              : null,
          }
        : null,
      teacher1: ENV.teacher1
        ? {
            classes: ENV.teacher1.classes,
            batches: ENV.teacher1.batches,
            batchId: ENV.teacher1.batchId,
            batch: ENV.teacher1.batch,
            tests: ENV.teacher1.tests,
          }
        : null,
      teacher2: ENV.teacher2 ? { classes: ENV.teacher2.classes, batches: ENV.teacher2.batches } : null,
      student: ENV.student
        ? {
            consents: ENV.student.consents,
            hasPublishedTest: ENV.student.hasPublishedTest,
            tests: ENV.student.tests,
            latestTestId: ENV.student.latestTestId,
            latestTotal: ENV.student.latestTotal,
            modelRoute: ENV.student.modelRoute,
          }
        : null,
    },
    results,
    expectedApiEvents,
    unexpectedErrors,
    globalIssues,
    fatalErrors,
    screenshots,
    artifacts: ['result.json', 'summary.md', 'console-errors.log', 'api-errors.log', ...screenshots.map((s) => s.file)],
    notes: [
      '只读遍历：未提交表单/未保存/未导入/未下载/未标记已读/未改密/未触发模型生成',
      '写留痕仅为系统既有审计（登录 + 分析/班级成长查看审计）',
      '未修改旧 E2E、业务源码、迁移与旧证据目录',
    ],
  }
  const summary = buildSummary(exitCode)
  const consoleLog = []
  if (unexpectedErrors.pageErrors.length) {
    consoleLog.push('# pageerror')
    for (const e of unexpectedErrors.pageErrors) consoleLog.push(`[${e.role}/${e.key}] ${e.message}`)
  }
  if (unexpectedErrors.consoleErrors.length) {
    consoleLog.push('# console error')
    for (const e of unexpectedErrors.consoleErrors) consoleLog.push(`[${e.role}/${e.key}] ${e.text}${e.url ? ' @ ' + e.url : ''}`)
  }
  if (unexpectedErrors.requestFailed.length) {
    consoleLog.push('# request failed')
    for (const e of unexpectedErrors.requestFailed) consoleLog.push(`[${e.role}/${e.key}] ${e.method} ${e.path} ${e.failure}`)
  }
  if (!consoleLog.length) consoleLog.push('（无未预期 console / pageerror / 请求失败）')
  const apiLog = []
  apiLog.push('# 预期 API 4xx（未启用/未授权/业务空态/越权校验）')
  if (!expectedApiEvents.length) apiLog.push('（无）')
  for (const e of expectedApiEvents) apiLog.push(`[EXPECTED] ${e.status} ${e.method} ${e.path} · ${e.reason} · [${e.role}/${e.key}]`)
  apiLog.push('')
  apiLog.push('# 未预期 API ≥400')
  if (!unexpectedErrors.apiErrors.length) apiLog.push('（无）')
  for (const e of unexpectedErrors.apiErrors) apiLog.push(`[UNEXPECTED] ${e.status} ${e.method} ${e.path} · [${e.role}/${e.key}]`)
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(meta, null, 2), 'utf8')
  fs.writeFileSync(path.join(OUT, 'summary.md'), summary, 'utf8')
  fs.writeFileSync(path.join(OUT, 'console-errors.log'), consoleLog.join('\n') + '\n', 'utf8')
  fs.writeFileSync(path.join(OUT, 'api-errors.log'), apiLog.join('\n') + '\n', 'utf8')
  log('\n—— 证据已写入 ——')
  log(`  ${path.join(OUT, 'summary.md')}`)
  log(`  ${path.join(OUT, 'result.json')}`)
  log(`  截图 ${screenshots.length} 张；日志 console-errors.log / api-errors.log`)
}

/* ============================================================================
 * 入口
 * ========================================================================== */

async function main() {
  log('▶ 全链路阶段 D2：三角色页面与扩展 / FR-06 模块只读遍历')
  log(`  前端：${BASE}`)
  log(`  证据：${OUT}`)
  log(`  浏览器：${executablePath}`)
  log(`  开始：${STARTED_AT}`)
  let browser = null
  try {
    browser = await chromium.launch({
      executablePath,
      headless: process.env.HC_HEADED !== '1',
      args: ['--no-sandbox'],
    })
    await runAdmin(browser)
    await runTeacher1(browser)
    await runTeacher2(browser)
    await runStudent(browser)
  } catch (err) {
    const detail = String((err && err.stack) || err)
    fatalErrors.push(detail)
    log(`\n✗ 致命错误：${(err && err.message) || err}`)
  } finally {
    if (browser) await browser.close().catch(() => {})
  }
  const failed = results.filter((r) => r.status === 'FAIL')
  const exitCode = fatalErrors.length > 0 || failed.length > 0 ? 1 : 0
  try {
    writeEvidence(exitCode)
  } catch (err) {
    log(`✗ 写证据失败：${(err && err.message) || err}`)
    process.exitCode = 1
    return
  }
  log(`\n结果：${exitCode === 0 ? '✅ 全部已执行项通过（含未启用/业务空态）' : '❌ 存在失败/致命错误'}；失败 ${failed.length} 项；未启用/未验证 ${results.filter((r) => r.category === 'disabled').length} 项；共 ${results.length} 项`)
  process.exitCode = exitCode
}

main().catch((err) => {
  console.error('✗ 未捕获异常：', err)
  process.exitCode = 1
})
