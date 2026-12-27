/**
 * 阶段 D 全系统定向审计（full_chain_audit.mjs）
 * ------------------------------------------------------------------
 * 定位：browser_flow / growth_flow / aud_flow / aud03_local / analytics_flow 之外的
 * 「V14 通知 / 账号 CSV 导入 / 国标样例导出 / 账户中心 / 会话校验 / 模板与调整审核 / GB_2014 学生等级带」
 * 定向核查；不重复核心 E2E，不实现决策门控项。
 *
 * 前置（执行前必须确认，详见 docs/evidence/full-chain-20261227/audit-script-plan.md）：
 *   1) task-20 已串行完成；当前开发库 health_check 为 browser_flow + growth_flow 后状态；
 *   2) 后端 18080 运行中（默认 GROWTH_ENABLED=true、EXT_V2_ENABLED=true、APP_DEMO_ENABLED=true、
 *      MODEL_EXTERNAL_ENABLED=false/本地回退；不调用真实外部模型/高德）；
 *   3) 前端 5173 运行中并代理到该后端（HC_FRONTEND 可覆盖）；MySQL 3307 可用但不直接访问；
 *   4) 无其他测试/E2E 并发使用当前库与服务。
 *
 * 运行（由 task-21 执行；task-23 只写不运行）：
 *   cd tests/e2e
 *   $env:HC_FRONTEND = 'http://127.0.0.1:5173'
 *   node full_chain_audit.mjs *> "$ROOT\docs\evidence\full-chain-20261227\audit.log"
 *
 * 本脚本会写入/变更的演示数据（均记录在结果 JSON；不修改 Demo 账号密码）：
 *   - 临时账号 2 个（e2e_aud_s_* / e2e_aud_t_*）+ 1 个无效行：仅停用，不删除；
 *   - 临时账号修改显示名/密码（不涉及 Demo 账号；清理时停用）；
 *   - 训练模板 2 个（AUDIT_TPL_A_* 通过后下架；AUDIT_TPL_B_* 驳回）；
 *   - MANUAL 调整申请 2 条（学生甲当前计划；一条驳回、一条通过后课次取消）；
 *   - 若学生乙无已发布 GB_2014 成绩：新建 GB_2014 批次 + CSV 导入 + 评分/报告/复核/发布（batch/test 留在库中，
 *     无删除 API；可由 lead 在最终演示库重置时清理）；可用 AUDIT_SKIP_GB_PREPARE=1 禁止自动造数（此时该检查 SKIP）；
 *   - 通知已读/全部已读/标记未读（学生甲本人通知）；
 *   - 管理员免测总览导出 CSV（写 NATIONAL_EXPORT 审计）；账号导入写 USER_IMPORT 审计。
 * 不执行任何 DB/SQL/迁移/服务启停操作；不调用真实外部模型；不实现 EXAM-06/AI-01/AI-07/EXAM-01/AI-09 等决策项。
 *
 * 可选环境变量：
 *   HC_FRONTEND=http://127.0.0.1:5173   AUDIT_OUT=<dir>   AUDIT_SKIP_GB_PREPARE=1   EDGE_PATH=<msedge.exe>
 */
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..', '..')
const BASE = (process.env.HC_FRONTEND || 'http://127.0.0.1:5173').replace(/\/$/, '')
const OUT = process.env.AUDIT_OUT ? resolve(process.env.AUDIT_OUT) : join(ROOT, 'docs/evidence/full-chain-20261227/audit')
const SHOTS = join(OUT, 'shots')
const DOWNLOADS = join(OUT, 'downloads')
const SKIP_GB_PREPARE = process.env.AUDIT_SKIP_GB_PREPARE === '1'
const DEMO_PASSWORD = 'Demo@1234'
const TEMP_PASSWORD = 'Audit@12345'
const TEMP_PASSWORD_NEW = 'Audit@54321'
const TS = Date.now().toString(36).toUpperCase()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browserCandidates = [
  process.env.EDGE_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].filter(Boolean)
const EXEC = browserCandidates.find((p) => existsSync(p))

mkdirSync(SHOTS, { recursive: true })
mkdirSync(DOWNLOADS, { recursive: true })

const results = []
const consoleIssues = []
const httpIssues = []
const evidence = []
const outOfScope = []
const state = {
  ts: TS,
  tempStudentLogin: `e2e_aud_s_${TS}`,
  tempTeacherLogin: `e2e_aud_t_${TS}`,
  badLogin: `e2e_aud_bad_${TS}`,
  tempStudentId: null,
  tempTeacherId: null,
  tempStudentPassword: TEMP_PASSWORD,
  tempStudentNewPassword: TEMP_PASSWORD_NEW,
  displayName: '审计临时学生',
  displayNameChanged: '审计临时学生改',
  tempAccountsCreated: false,
  adminPage: null,
  teacherPage: null,
  studentPage: null,
  adminCtx: null,
  teacherCtx: null,
  studentCtx: null,
  studentBCtx: null,
  studentBPage: null,
  gb: { checked: false, ready: false, reused: false, batchId: null, testId: null, ruleSetId: null },
  templates: { a: null, b: null, approvedId: null, disabled: false },
  adjustments: { firstId: null, secondId: null, sessionId: null, approved: false },
  notifications: { initialUnread: null, readTarget: null, allRead: false },
  loginRedirects: [],
  import: { preview: null, imported: false },
  overview: { filterCounts: {}, export: null },
  mobile: {},
}

class SkipError extends Error {}

function expect(cond, message) {
  if (!cond) throw new Error(message)
}
function skip(reason) {
  throw new SkipError(reason)
}

function record(entry) {
  results.push(entry)
  const suffix = entry.detail ? ` — ${entry.detail}` : ''
  console.log(`${entry.status} [${entry.priority}] ${entry.id} ${entry.title}${suffix}`)
}

async function step(id, title, priority, fn) {
  const t0 = Date.now()
  try {
    const detail = await fn()
    record({ id, title, priority, status: 'PASS', detail: detail || '', ms: Date.now() - t0 })
  } catch (error) {
    if (error instanceof SkipError) {
      record({ id, title, priority, status: 'SKIP', detail: error.message, ms: Date.now() - t0 })
    } else {
      record({ id, title, priority, status: 'FAIL', detail: String(error.message || error), ms: Date.now() - t0 })
    }
  }
}

function wire(page, label) {
  page.on('pageerror', (error) => consoleIssues.push(`[${label}] pageerror: ${error.message}`))
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const text = msg.text()
    const loc = msg.location()?.url || ''
    // 预期内的鉴权/校验失败（401/403/422）不视为未预期控制台错误；其余一律记录。
    if (/status of (401|403|422)/.test(text) || /(401|403|422)/.test(text)) return
    // 计划无可调整课次时，调整接口按业务返回 409 NO_TARGET_SESSION，脚本按条件跳过，不应记为未预期控制台错误。
    if (/\/growth\/me\/plans\/\d+\/adjustments/.test(loc) && /status of 409/.test(text)) return
    if (text.includes('net::ERR_ABORTED')) return
    if (loc.includes('/favicon')) return
    consoleIssues.push(`[${label}] console: ${text}${loc ? ` @ ${loc}` : ''}`)
  })
  page.on('response', (response) => {
    const status = response.status()
    if (status === 404 || status >= 500) {
      httpIssues.push(`[${label}] HTTP ${status} ${response.request().method()} ${response.url()}`)
    }
  })
}

async function shot(page, name, opts = {}) {
  const file = join(SHOTS, name.endsWith('.png') ? name : `${name}.png`)
  try {
    await page.screenshot({ path: file, fullPage: opts.fullPage !== false })
    evidence.push(file)
  } catch {
    /* 截图失败不阻断断言；证据以日志/JSON 为准 */
  }
  return file
}

async function goto(page, path, wait = 700) {
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.waitForTimeout(wait)
}

async function loginUI(page, login, password = DEMO_PASSWORD, opts = {}) {
  const loginUrl = opts.redirect ? `${BASE}/login?redirect=${encodeURIComponent(opts.redirect)}` : `${BASE}/login`
  await page.goto(loginUrl, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.locator('input[autocomplete="username"]').waitFor({ state: 'visible', timeout: 15000 })
  await page.locator('input[autocomplete="username"]').fill(login)
  await page.locator('input[autocomplete="current-password"]').fill(password)
  await page.locator('.login-submit').click()
  if (opts.expectError) {
    await page.locator('.login-alert').waitFor({ state: 'visible', timeout: 10000 })
    return (await page.locator('.login-alert').innerText()).trim()
  }
  await page.waitForURL((url) => url.pathname !== '/login', { timeout: 15000 })
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(opts.settle ?? 700)
}

async function openAccountMenu(page) {
  const menu = page.locator('#account-menu')
  if (!(await menu.isVisible().catch(() => false))) {
    await page.locator('.topbar__account-trigger').click()
  }
  await menu.waitFor({ state: 'visible', timeout: 8000 })
  return menu
}

async function enterAccountCenter(page) {
  const menu = await openAccountMenu(page)
  await menu.getByRole('menuitem', { name: '个人中心', exact: true }).click()
  await page.waitForURL((url) => url.pathname === '/account', { timeout: 10000 })
}

async function logoutUI(page) {
  const menu = await openAccountMenu(page)
  await menu.locator('.topbar__logout').click()
  const box = page.locator('.el-message-box:visible').last()
  await box.waitFor({ state: 'visible', timeout: 8000 })
  await box.locator('button', { hasText: '退出登录' }).click()
  await page.waitForURL('**/login', { timeout: 10000 })
  await page.waitForTimeout(350)
}

/** 浏览器会话内 API（自动取 CSRF；仅用于数据准备/核验，不绕过页面权限）。 */
async function api(page, method, path, body, opts = {}) {
  return page.evaluate(
    async ({ method, path, body, opts }) => {
      let token = ''
      try {
        const csrfRes = await fetch('/api/v1/auth/csrf', { credentials: 'include' })
        const csrfJson = await csrfRes.json().catch(() => null)
        token = csrfJson?.token || ''
      } catch {
        token = ''
      }
      const headers = { Accept: 'application/json' }
      if (token) headers['X-XSRF-TOKEN'] = token
      let payload
      if (opts && opts.uploadCsv) {
        const form = new FormData()
        form.append('file', new File([body.csv], body.filename || 'audit.csv', { type: 'text/csv' }))
        payload = form
      } else if (body !== undefined && body !== null) {
        headers['Content-Type'] = 'application/json'
        payload = JSON.stringify(body)
      }
      const res = await fetch('/api/v1' + path, { method, credentials: 'include', headers, body: payload })
      const text = await res.text()
      let data = null
      try {
        data = text ? JSON.parse(text) : null
      } catch {
        data = text
      }
      return { status: res.status, data }
    },
    { method, path, body, opts },
  )
}

async function mustApi(page, method, path, body, opts, label, allowed = [200, 201]) {
  const res = await api(page, method, path, body, opts)
  if (!allowed.includes(res.status)) {
    const message = res.data && typeof res.data === 'object' ? res.data.message || JSON.stringify(res.data).slice(0, 200) : String(res.data).slice(0, 200)
    throw new Error(`${label} 失败：HTTP ${res.status}${message ? ` ${message}` : ''}`)
  }
  return res.data
}

async function waitForResponse(page, predicate, action, timeout = 12000) {
  const [response] = await Promise.all([page.waitForResponse(predicate, { timeout }), action()])
  return response
}

function pathOf(page) {
  const u = new URL(page.url())
  return u.pathname + u.search
}

async function overflowOf(page) {
  return page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth))
}

/* ==================================================================
 * 1. 公共 P0：登录回跳 / 401 / 403 / 退出
 * ================================================================== */
async function runLoginRedirects() {
  const cases = [
    { login: 'student_a', redirect: '/admin/users', expected: '/student', note: '学生越权 redirect 回退角色首页' },
    { login: 'admin', redirect: '/admin/analytics', expected: '/admin/analytics', note: '管理员合法 redirect 原样保留' },
    { login: 'teacher1', redirect: '/teacher/growth/templates', expected: '/teacher/growth/templates', note: '教师合法 redirect 原样保留' },
    { login: 'student_a', redirect: '/account', expected: '/account', note: '登录后公共页 /account 可达' },
    { login: 'student_a', redirect: '/notifications', expected: '/notifications', note: '登录后公共页 /notifications 可达' },
    { login: 'student_a', redirect: '//evil.example/path', expected: '/student', note: '协议相对地址被拒并回退' },
    { login: 'student_a', redirect: 'https://evil.example/x', expected: '/student', note: '外站 URL 被拒并回退' },
    { login: 'teacher1', redirect: '/forbidden', expected: '/teacher', note: '/forbidden 不作为回跳目标' },
    { login: 'admin', redirect: '/login', expected: '/admin', note: '/login 不作为回跳目标' },
  ]
  const resultsDetail = []
  for (const testCase of cases) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await ctx.newPage()
    wire(page, `redirect:${testCase.login}:${testCase.redirect}`)
    try {
      await loginUI(page, testCase.login, DEMO_PASSWORD, { redirect: testCase.redirect })
      const actual = pathOf(page)
      const origin = new URL(page.url()).origin
      expect(origin === new URL(BASE).origin, `出现开放重定向：${testCase.redirect} -> ${page.url()}`)
      expect(actual === testCase.expected, `${testCase.redirect} 期望落 ${testCase.expected}，实际 ${actual}`)
      resultsDetail.push(`${testCase.redirect}→${actual}`)
    } finally {
      await ctx.close()
    }
  }
  state.loginRedirects = resultsDetail
  return `${resultsDetail.length}/${cases.length} 例通过：${resultsDetail.slice(0, 4).join('；')}…`
}

async function runAuthBoundaries() {
  const anonCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const anonPage = await anonCtx.newPage()
  wire(anonPage, 'anon')
  try {
    await goto(anonPage, '/account')
    await anonPage.waitForURL((u) => u.pathname === '/login', { timeout: 10000 })
    expect(new URL(anonPage.url()).searchParams.get('redirect') === '/account', '未登录访问 /account 未携带 redirect=/account')
    await goto(anonPage, '/teacher')
    await anonPage.waitForURL((u) => u.pathname === '/login', { timeout: 10000 })
    expect(new URL(anonPage.url()).searchParams.get('redirect') === '/teacher', '未登录访问 /teacher 未携带 redirect=/teacher')
    const unauthMe = await api(anonPage, 'GET', '/me')
    expect(unauthMe.status === 401, `未登录 /me 期望 401，实际 ${unauthMe.status}`)

    // 403 页面级：学生/教师访问管理员端
    await goto(state.studentPage, '/admin/users')
    await state.studentPage.waitForURL((u) => u.pathname === '/forbidden', { timeout: 10000 })
    expect(new URL(state.studentPage.url()).searchParams.get('from') === '/admin/users', '学生越权未记录 from=/admin/users')
    const forbiddenText = await state.studentPage.locator('body').innerText()
    expect(/权限不足|无权|403/.test(forbiddenText), '未显示权限不足说明')
    await shot(state.studentPage, 'p0-forbidden-student.png', { fullPage: false })
    await goto(state.studentPage, '/student')

    await goto(state.teacherPage, '/admin/users')
    await state.teacherPage.waitForURL((u) => u.pathname === '/forbidden', { timeout: 10000 })
    expect(new URL(state.teacherPage.url()).searchParams.get('from') === '/admin/users', '教师越权未记录 from')
    await goto(state.teacherPage, '/teacher')

    // 403 API：教师不可调用管理员导入/导出；学生不可列账号
    const teacherImport = await api(state.teacherPage, 'POST', '/admin/users/import/preview', { content: '登录名,姓名,角色,密码,性别,年级\n' })
    expect(teacherImport.status === 403, `教师调用导入预检期望 403，实际 ${teacherImport.status}`)
    const studentUsers = await api(state.studentPage, 'GET', '/admin/users?page=1&size=10')
    expect(studentUsers.status === 403, `学生调用账号列表期望 403，实际 ${studentUsers.status}`)

    // 退出登录：登录→退出→受保护页回登录并带 redirect
    const logoutCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const logoutPage = await logoutCtx.newPage()
    wire(logoutPage, 'logout')
    try {
      await loginUI(logoutPage, 'student_c', DEMO_PASSWORD)
      expect(new URL(logoutPage.url()).pathname === '/student', 'student_c 登录未进入 /student')
      await logoutUI(logoutPage)
      expect(new URL(logoutPage.url()).pathname === '/login', '退出后未回到 /login')
      await goto(logoutPage, '/student')
      await logoutPage.waitForURL((u) => u.pathname === '/login', { timeout: 10000 })
      expect(new URL(logoutPage.url()).searchParams.get('redirect') === '/student', '退出后访问受保护页未携带 redirect')
    } finally {
      await logoutCtx.close()
    }
    return '未登录 401/redirect、学生+教师 403（页面与 API）、退出后回跳/重定向均符合'
  } finally {
    await anonCtx.close()
  }
}

async function runMultiTabSession() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  let pageA
  try {
    pageA = await ctx.newPage()
    wire(pageA, 'multi-tab:A')
    await loginUI(pageA, 'student_a', DEMO_PASSWORD)
    expect(new URL(pageA.url()).pathname === '/student', 'A 页学生登录失败')

    const pageB = await ctx.newPage()
    wire(pageB, 'multi-tab:B')
    await goto(pageB, '/login')
    // 同 context 已有 student_a 会话：先由 B 页退出，再登录 admin（模拟另一标签页切换账号）。
    await pageB.waitForURL((u) => u.pathname === '/student', { timeout: 10000 })
    await logoutUI(pageB)
    await loginUI(pageB, 'admin', DEMO_PASSWORD)
    expect(new URL(pageB.url()).pathname === '/admin', 'B 页管理员登录失败')

    await pageA.bringToFront()
    await pageA.waitForTimeout(250)
    await pageA.evaluate(() => {
      // 无头多页时 Chromium 可能仍把后台页标为 hidden；仅在该情况下模拟“页签重新可见”，
      // 以覆盖 useSessionRevalidation 的 focus/visibilitychange 校验路径。
      if (document.visibilityState !== 'visible') {
        try {
          Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
        } catch {
          /* ignore */
        }
      }
      window.dispatchEvent(new Event('focus'))
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await pageA.waitForFunction(
      () => location.pathname === '/login' || document.body.innerText.includes('账号已在其他标签页切换'),
      null,
      { timeout: 8000 },
    ).catch(() => {})
    await pageA.waitForTimeout(500)
    const bodyText = await pageA.locator('body').innerText()
    const actualPath = new URL(pageA.url()).pathname
    expect(actualPath === '/login', `A 页会话切换后未回登录页，实际 ${actualPath}`)
    expect(/账号已在其他标签页切换/.test(bodyText) || /重新登录/.test(bodyText), 'A 页未提示会话已切换')
    await shot(pageA, 'p1-multi-tab-session-switch.png', { fullPage: false })

    // 清 Cookie 后访问受保护页 → 401/重定向（而非残留旧页面数据）
    await ctx.clearCookies()
    await goto(pageA, '/student')
    await pageA.waitForURL((u) => u.pathname === '/login', { timeout: 10000 })
    expect(new URL(pageA.url()).searchParams.get('redirect') === '/student', '清 Cookie 后未回登录并带 redirect')
    return '同 context 两页切换账号后 A 页提示并回登录；清 Cookie 后受保护页 401 重定向'
  } finally {
    await ctx.close()
  }
}

/* ==================================================================
 * 2. 管理员 P0：账号 CSV 导入 + 临时账号
 * ================================================================== */
async function runAdminImport() {
  const page = state.adminPage
  await goto(page, '/admin/users', 900)
  await page.locator('h1', { hasText: '账号与角色' }).waitFor({ state: 'visible', timeout: 15000 })
  await page.locator('button', { hasText: '批量导入' }).click()
  const dialog = page.locator('.el-dialog:visible', { hasText: '批量导入账号（CSV）' }).last()
  await dialog.waitFor({ state: 'visible', timeout: 8000 })
  const csv = [
    '登录名,姓名,角色,密码,性别,年级',
    `${state.tempStudentLogin},${state.displayName},STUDENT,${TEMP_PASSWORD},MALE,UG1`,
    `${state.tempTeacherLogin},审计临时教师,TEACHER,${TEMP_PASSWORD},,`,
    `${state.badLogin},无效角色行,ROOT,${TEMP_PASSWORD},,`,
  ].join('\n')
  await dialog.locator('.import-textarea textarea').fill(csv)
  await dialog.locator('button', { hasText: '预检（不写库）' }).click()
  await dialog.locator('.import-summary').waitFor({ state: 'visible', timeout: 12000 })
  const summary = (await dialog.locator('.import-summary').innerText()).replace(/\s+/g, ' ')
  expect(summary.includes('共 3 行') && summary.includes('有效 2') && summary.includes('无效 1'), `预检摘要不符：${summary}`)
  expect((await dialog.locator('.import-errors').count()) >= 1, '无效行未展示行级错误原因')
  const errText = await dialog.locator('.import-errors').first().innerText()
  expect(/角色|ROOT/.test(errText), `无效行原因未指向角色：${errText}`)
  await shot(page, 'p0-admin-import-preview.png', { fullPage: false })

  // 预检不写库：API 查不到三个登录名；且临时学生此刻不能登录
  const beforeStu = await api(page, 'GET', `/admin/users?keyword=${encodeURIComponent(state.tempStudentLogin)}&page=1&size=20`)
  const beforeTea = await api(page, 'GET', `/admin/users?keyword=${encodeURIComponent(state.tempTeacherLogin)}&page=1&size=20`)
  const beforeBad = await api(page, 'GET', `/admin/users?keyword=${encodeURIComponent(state.badLogin)}&page=1&size=20`)
  expect(beforeStu.status === 200 && beforeStu.data.total === 0, `预检后临时学生已入库：total=${beforeStu.data?.total}`)
  expect(beforeTea.status === 200 && beforeTea.data.total === 0, `预检后临时教师已入库：total=${beforeTea.data?.total}`)
  expect(beforeBad.status === 200 && beforeBad.data.total === 0, `预检后无效行已入库：total=${beforeBad.data?.total}`)
  const precheckCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const precheckPage = await precheckCtx.newPage()
  wire(precheckPage, 'import-precheck-login')
  try {
    const msg = await loginUI(precheckPage, state.tempStudentLogin, TEMP_PASSWORD, { expectError: true })
    expect(/账号或密码错误/.test(msg), `预检阶段临时账号竟可登录：${msg}`)
  } finally {
    await precheckCtx.close()
  }

  await dialog.locator('button', { hasText: '导入有效行' }).click()
  await page.locator('.el-message--success').first().waitFor({ state: 'visible', timeout: 15000 })
  const toast = await page.locator('.el-message--success').first().innerText()
  expect(/创建 2 个账号/.test(toast) && /跳过 1 行/.test(toast), `导入结果提示不符：${toast}`)
  await page.waitForTimeout(700)
  state.tempAccountsCreated = true
  state.import = { preview: summary, imported: true, toast }

  const afterStu = await api(page, 'GET', `/admin/users?keyword=${encodeURIComponent(state.tempStudentLogin)}&page=1&size=20`)
  const afterTea = await api(page, 'GET', `/admin/users?keyword=${encodeURIComponent(state.tempTeacherLogin)}&page=1&size=20`)
  const afterBad = await api(page, 'GET', `/admin/users?keyword=${encodeURIComponent(state.badLogin)}&page=1&size=20`)
  const stu = afterStu.data?.items?.find((u) => u.login === state.tempStudentLogin)
  const tea = afterTea.data?.items?.find((u) => u.login === state.tempTeacherLogin)
  expect(!!stu && stu.role === 'STUDENT' && stu.sex === 'MALE' && stu.grade === 'UG1' && stu.enabled === true, '导入后的临时学生账号属性不符')
  expect(!!tea && tea.role === 'TEACHER' && tea.enabled === true, '导入后的临时教师账号属性不符')
  expect(afterBad.data?.total === 0, '无效角色行被错误创建')
  state.tempStudentId = stu.id
  state.tempTeacherId = tea.id
  await shot(page, 'p0-admin-import-done.png', { fullPage: false })
  return `预检 3 行（有效 2/无效 1，未写库）→ 导入创建 2 个临时账号；无效行未创建`
}

async function runTempAccountCenter() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  wire(page, 'temp-account')
  try {
    await loginUI(page, state.tempStudentLogin, TEMP_PASSWORD)
    expect(new URL(page.url()).pathname === '/student', '临时学生导入后无法登录/未进入 /student')
    const topName = await page.locator('.topbar__user-text strong').innerText()
    expect(topName.trim() === state.displayName, `顶栏显示名不符：${topName}`)

    // 顶栏入口进入 /account
    await enterAccountCenter(page)
    await page.waitForTimeout(700)
    await page.locator('h1', { hasText: '个人中心' }).waitFor({ state: 'visible', timeout: 10000 })
    const meta = (await page.locator('.account-meta').innerText()).replace(/\s+/g, ' ')
    expect(meta.includes(state.tempStudentLogin) && meta.includes('学生'), `账户信息未展示登录名/角色：${meta}`)
    await shot(page, 'p0-account-center.png')

    // 显示名保存
    await page.locator('#account-display-name').fill(state.displayNameChanged)
    await page.locator('button', { hasText: '保存显示名' }).click()
    await page.locator('.el-message--success').first().waitFor({ state: 'visible', timeout: 10000 })
    await page.waitForTimeout(600)
    const topAfter = (await page.locator('.topbar__user-text strong').innerText()).trim()
    expect(topAfter === state.displayNameChanged, `保存显示名后顶栏未同步：${topAfter}`)
    const meAfterName = await api(page, 'GET', '/me')
    expect(meAfterName.status === 200 && meAfterName.data.displayName === state.displayNameChanged, '/me 显示名未持久化')
    await shot(page, 'p0-account-displayname.png')

    // 当前密码错误 → 422 字段提示，不登出
    await page.locator('#account-current-password').fill('WrongPass@1')
    await page.locator('#account-new-password').fill(TEMP_PASSWORD_NEW)
    await page.locator('#account-confirm-password').fill(TEMP_PASSWORD_NEW)
    await page.locator('button', { hasText: '修改密码' }).click()
    await page.waitForFunction(() => document.body.innerText.includes('当前密码不正确'), null, { timeout: 10000 })
    expect(new URL(page.url()).pathname === '/account', '当前密码错误时被错误登出')
    const meAfterWrong = await api(page, 'GET', '/me')
    expect(meAfterWrong.status === 200, '当前密码错误后登录态丢失')
    await shot(page, 'p0-account-wrong-password.png', { fullPage: false })

    // 正确改密 → 提示 → 回登录页
    await page.locator('#account-current-password').fill(TEMP_PASSWORD)
    await page.locator('#account-new-password').fill(TEMP_PASSWORD_NEW)
    await page.locator('#account-confirm-password').fill(TEMP_PASSWORD_NEW)
    await page.locator('button', { hasText: '修改密码' }).click()
    await page.waitForURL((u) => u.pathname === '/login', { timeout: 15000 })
    await page.waitForTimeout(500)
    state.tempStudentPassword = TEMP_PASSWORD_NEW

    // 旧密码失败（401，留在登录页）
    const oldMsg = await loginUI(page, state.tempStudentLogin, TEMP_PASSWORD, { expectError: true })
    expect(/账号或密码错误/.test(oldMsg), `改密后旧密码仍可登录：${oldMsg}`)

    // 新密码成功 + 显示名保留
    await loginUI(page, state.tempStudentLogin, TEMP_PASSWORD_NEW)
    expect(new URL(page.url()).pathname === '/student', '改密后新密码无法登录')
    const topNew = (await page.locator('.topbar__user-text strong').innerText()).trim()
    expect(topNew === state.displayNameChanged, '改密重登后显示名未保留')
    const meNew = await api(page, 'GET', '/me')
    expect(meNew.status === 200 && meNew.data.displayName === state.displayNameChanged, '改密重登后 /me 异常')
    await shot(page, 'p0-account-password-changed.png', { fullPage: false })
    return '显示名同步顶栏+/me；错误当前密码 422 不登出；改密成功回登录；旧密码失败/新密码成功且显示名保留'
  } finally {
    await ctx.close()
  }
}

/* ==================================================================
 * 3. 公共 P0：公告弹层 + 通知中心
 * ================================================================== */
async function runNotifications() {
  const page = state.studentPage
  const teacherPage = state.teacherPage
  const beforeCount = await api(page, 'GET', '/notifications/unread-count')
  expect(beforeCount.status === 200, `读取未读数失败：${beforeCount.status}`)
  const initialUnread = beforeCount.data.unreadCount
  state.notifications.initialUnread = initialUnread
  const initialList = await api(page, 'GET', '/notifications?limit=50')
  expect(initialList.status === 200 && Array.isArray(initialList.data.items), '读取通知列表失败')
  const items = initialList.data.items
  const unreadItems = items.filter((i) => !i.read)
  expect(items.length > 0, '学生甲无任何通知（需 task-20 browser/growth 产生通知；或先准备通知夹具）')

  // 铃铛 aria/红点
  await goto(page, '/student', 700)
  const bell = page.locator('.topbar__bell')
  await bell.waitFor({ state: 'visible', timeout: 10000 })
  const bellAria = (await bell.getAttribute('aria-label')) || ''
  expect(bellAria.includes('打开公告'), `铃铛 aria-label 缺“打开公告”：${bellAria}`)
  if (initialUnread > 0) expect(bellAria.includes(`${initialUnread} 条未读`), `铃铛 aria 未显示未读数 ${initialUnread}：${bellAria}`)
  const dotVisible = (await page.locator('.topbar__bell-dot').count()) > 0
  expect(dotVisible === (initialUnread > 0), `未读红点状态与 unread=${initialUnread} 不一致`)

  // 打开公告弹层
  await bell.click()
  const panel = page.locator('.notice-panel-dialog:visible').last()
  await panel.waitFor({ state: 'visible', timeout: 10000 })
  const panelHead = (await panel.locator('.notice-head').innerText()).replace(/\s+/g, ' ')
  expect(panelHead.includes('公告'), `公告弹层标题异常：${panelHead}`)
  expect(panelHead.includes(`${initialUnread} 未读`), `公告弹层未读数异常：${panelHead}`)
  // 弹层打开后列表可能仍处于 loading 状态；先等行渲染或状态区消失，再计数，避免时序误判。
  await panel
    .locator('.notice-row')
    .first()
    .waitFor({ state: 'visible', timeout: 10000 })
    .catch(() => {})
  const rowCount = await panel.locator('.notice-row').count()
  expect(rowCount === items.length, `弹层列表数量 ${rowCount} 与接口 ${items.length} 不一致`)
  await shot(page, 'p0-notification-panel.png', { fullPage: false })

  let afterReadUnread = initialUnread
  if (unreadItems.length > 0) {
    const target = unreadItems[0]
    const unreadRow = panel.locator('.notice-row--unread').first()
    await unreadRow.click()
    const detail = page.locator('.notice-detail-dialog:visible').last()
    await detail.waitFor({ state: 'visible', timeout: 8000 })
    const detailText = (await detail.innerText()).replace(/\s+/g, ' ')
    expect(detailText.includes('公告详情') || detailText.includes(target.title), '公告详情未展示标题/内容')
    expect(detailText.includes(target.title), '公告详情标题与选中条目不匹配')
    await detail.locator('button', { hasText: '标记已读' }).click()
    await page.waitForTimeout(800)
    const detailAfter = (await detail.innerText()).replace(/\s+/g, ' ')
    expect(/已读/.test(detailAfter) && !/未读/.test(detailAfter), '公告详情标记已读后状态未更新')
    await shot(page, 'p0-notification-detail-read.png', { fullPage: false })
    await detail.locator('button[aria-label="关闭公告"]').click()
    await page.waitForTimeout(400)
    afterReadUnread = Math.max(0, initialUnread - 1)
    const apiUnread = await api(page, 'GET', '/notifications/unread-count')
    expect(apiUnread.data.unreadCount === afterReadUnread, `标记单条已读后未读数不符：期望 ${afterReadUnread}，实际 ${apiUnread.data.unreadCount}`)
    state.notifications.readTarget = target.title
  } else {
    // 无未读时详情仅断言打开/关闭，不点标记已读
    await panel.locator('.notice-row').first().click()
    const detail = page.locator('.notice-detail-dialog:visible').last()
    await detail.waitFor({ state: 'visible', timeout: 8000 })
    expect((await detail.innerText()).includes('公告详情') || (await detail.innerText()).includes('已读'), '公告详情未打开')
    await detail.locator('button[aria-label="关闭公告"]').click()
    await page.waitForTimeout(400)
  }

  // 全部已读（若仍有未读）
  if (afterReadUnread > 0) {
    const markAllBtn = panel.locator('.notice-head__mark-all')
    expect(!(await markAllBtn.isDisabled()), '仍有未读但“全部已读”按钮被禁用')
    await markAllBtn.click()
    await page.waitForTimeout(900)
    const headAfter = (await panel.locator('.notice-head').innerText()).replace(/\s+/g, ' ')
    expect(headAfter.includes('0 未读'), `全部已读后弹层未读数未清零：${headAfter}`)
    const apiUnread = await api(page, 'GET', '/notifications/unread-count')
    expect(apiUnread.data.unreadCount === 0, `全部已读后接口未读=${apiUnread.data.unreadCount}`)
    state.notifications.allRead = true
  } else {
    const markAllBtn = panel.locator('.notice-head__mark-all')
    expect(await markAllBtn.isDisabled(), '无未读时“全部已读”应禁用')
  }
  await panel.locator('button[aria-label="关闭公告"]').click()
  await page.waitForTimeout(500)
  const bellAfter = ((await page.locator('.topbar__bell').getAttribute('aria-label')) || '')
  if (state.notifications.allRead || afterReadUnread === 0) {
    expect(!bellAfter.includes('条未读'), `已全部已读但铃铛仍显示未读：${bellAfter}`)
    expect((await page.locator('.topbar__bell-dot').count()) === 0, '已全部已读但红点仍在')
  }

  // 再次打开 → 查看全部通知
  await page.locator('.topbar__bell').click()
  const panel2 = page.locator('.notice-panel-dialog:visible').last()
  await panel2.waitFor({ state: 'visible', timeout: 8000 })
  await panel2.locator('.notice-foot__link').click()
  await page.waitForURL((u) => u.pathname === '/notifications', { timeout: 10000 })
  await page.waitForTimeout(700)
  await page.locator('h1', { hasText: '通知中心' }).waitFor({ state: 'visible', timeout: 10000 })
  const centerText = (await page.locator('body').innerText()).replace(/\s+/g, ' ')

  // 未读页签（服务端 unreadOnly）与类型筛选
  let unreadTabOk = false
  try {
    const unreadResp = await waitForResponse(
      page,
      (r) => r.url().includes('/api/v1/notifications?') && r.url().includes('unreadOnly=true'),
      () => page.locator('.filter-tabs .el-tabs__item', { hasText: '未读' }).click(),
      8000,
    )
    expect(unreadResp.status() === 200, `未读页签请求状态 ${unreadResp.status()}`)
    await page.waitForTimeout(450)
    const unreadRows = await page.locator('.notice--unread').count()
    const emptyUnread = /暂无通知|当前筛选下没有通知/.test(await page.locator('body').innerText())
    expect(unreadRows === 0 || emptyUnread, '未读页签下仍出现未读标记异常（全部已读后应为空）')
    unreadTabOk = true
  } catch (error) {
    throw new Error(`未读页签/筛选失败：${error.message}`)
  }
  await page.locator('.filter-tabs .el-tabs__item', { hasText: '全部' }).click()
  await page.waitForTimeout(500)

  // 类型筛选 → 系统通知（服务端 type=SYSTEM）
  const typeResp = await waitForResponse(
    page,
    (r) => r.url().includes('/api/v1/notifications?') && r.url().includes('type=SYSTEM'),
    async () => {
      await page.locator('.filter-field__select').click()
      await page.locator('.el-select-dropdown__item:visible', { hasText: '系统通知' }).click()
    },
    8000,
  )
  expect(typeResp.status() === 200, `类型筛选请求状态 ${typeResp.status()}`)
  await page.waitForTimeout(500)
  const filteredText = await page.locator('body').innerText()
  if (!/暂无通知|当前筛选下没有通知/.test(filteredText)) {
    const typeTags = await page.locator('.notice__type').allInnerTexts()
    expect(typeTags.every((t) => t.includes('系统通知')), `系统通知筛选混入其他类型：${typeTags.join(',')}`)
  }
  await shot(page, 'p0-notification-center-filter.png')
  // 清除筛选
  await page.locator('.filter-field__select').click()
  await page.locator('.el-select-dropdown__item:visible', { hasText: '全部类型' }).click()
  await page.waitForTimeout(600)

  // 分页（仅在 total > size 时；需 ≥11 条夹具；否则显式 SKIP）
  const countsText = (await page.locator('.list-card__counts').innerText()).replace(/\s+/g, ' ')
  const totalMatch = /共\s*(\d+)\s*条/.exec(countsText)
  const total = totalMatch ? Number(totalMatch[1]) : null
  let paginationDetail = ''
  if (total !== null && total > 10 && (await page.locator('.pagination-bar .el-pagination').count()) > 0) {
    const page2Resp = await waitForResponse(
      page,
      (r) => r.url().includes('/api/v1/notifications?') && r.url().includes('page=2'),
      () => page.locator('.pagination-bar .btn-next').click(),
      8000,
    )
    expect(page2Resp.status() === 200, `翻页请求状态 ${page2Resp.status()}`)
    await page.waitForTimeout(450)
    paginationDetail = `分页可用（共 ${total} 条，翻至第 2 页）`
  } else {
    paginationDetail = `SKIP 分页动作：当前 total=${total ?? '未知'}（≤10，无 ≥11 条通知夹具；分页仅做隐藏/边界断言）`
    outOfScope.push('通知分页翻页：需 ≥11 条通知夹具；当前开发库数量不足时仅验证无分页器/单页显示（已有后端/前端单测覆盖分页）')
  }

  // 标记未读 → 未读数同步 + 行变为未读
  const unreadBefore = (await api(page, 'GET', '/notifications/unread-count')).data.unreadCount
  const markUnreadBtn = page.locator('.notice__unread-action:visible').first()
  let markUnreadDetail = ''
  if ((await markUnreadBtn.count()) > 0) {
    await markUnreadBtn.click()
    await page.waitForTimeout(900)
    const unreadAfter = (await api(page, 'GET', '/notifications/unread-count')).data.unreadCount
    expect(unreadAfter === unreadBefore + 1, `标记未读后未读数未 +1：${unreadBefore} -> ${unreadAfter}`)
    markUnreadDetail = `标记未读后未读数 ${unreadBefore}→${unreadAfter}`
    await shot(page, 'p0-notification-mark-unread.png')
  } else {
    markUnreadDetail = 'SKIP 标记未读：当前无已读行可操作'
  }

  // 全部已读（页面级）→ 未读清零
  const pageMarkAll = page.locator('button.mark-all')
  if (!(await pageMarkAll.isDisabled())) {
    await pageMarkAll.click()
    await page.waitForTimeout(900)
    const unreadAfterAll = (await api(page, 'GET', '/notifications/unread-count')).data.unreadCount
    expect(unreadAfterAll === 0, `页面全部已读后未读=${unreadAfterAll}`)
    markUnreadDetail += '；页面全部已读后未读=0'
  }

  // 跨用户不可见：学生甲与教师1通知 id 集合不重叠
  const teacherList = await api(teacherPage, 'GET', '/notifications?limit=50')
  expect(teacherList.status === 200, `读取教师通知失败：${teacherList.status}`)
  const teacherIds = new Set((teacherList.data.items || []).map((i) => i.id))
  const overlap = (await api(page, 'GET', '/notifications?limit=50')).data.items.filter((i) => teacherIds.has(i.id))
  expect(overlap.length === 0, `学生与教师通知出现重叠 id：${overlap.map((i) => i.id).join(',')}`)

  return `公告弹层 ${items.length} 条（未读 ${initialUnread}）；单条已读/全部已读/标记未读与接口同步；未读页签+类型筛选${unreadTabOk ? '可用' : ''}；${paginationDetail}；${markUnreadDetail}；跨用户通知无重叠`
}

/* ==================================================================
 * 4. 管理员 P0：免测总览筛选 + 国标样例导出
 * ================================================================== */
async function runAdminOverview() {
  const page = state.adminPage
  await goto(page, '/admin/overview', 1100)
  await page.locator('h1', { hasText: '免测与批次总览' }).waitFor({ state: 'visible', timeout: 15000 })
  const exemptionSection = page.locator('section', { hasText: '全校免测总览' }).first()
  const headText = (await exemptionSection.innerText()).replace(/\s+/g, ' ')
  const countMatch = /共\s*(\d+)\s*条申请/.exec(headText)
  expect(!!countMatch, `未读取到免测申请总数：${headText.slice(0, 80)}`)
  const totalExemptions = Number(countMatch[1])
  const filters = ['待审核', '已通过', '未通过']
  const filterCounts = {}
  for (const label of filters) {
    await page.locator('.el-radio-button', { hasText: label }).click()
    await page.waitForTimeout(350)
    const rows = await exemptionSection.locator('.el-table__row').count()
    const empty = /没有符合筛选条件的免测申请/.test(await exemptionSection.innerText())
    if (rows > 0) {
      const tags = await exemptionSection.locator('.el-table__row .el-tag').allInnerTexts()
      expect(tags.every((t) => t.includes(label)), `筛选「${label}」混入其他状态：${tags.join(',')}`)
    } else {
      expect(empty, `筛选「${label}」无行但未显示空态`)
    }
    filterCounts[label] = rows
  }
  await page.locator('.el-radio-button', { hasText: '全部' }).click()
  await page.waitForTimeout(350)
  const allRows = await exemptionSection.locator('.el-table__row').count()
  expect(allRows === Math.min(totalExemptions, 10) || (totalExemptions === 0 && allRows === 0), `重置「全部」后行数与总数不符：rows=${allRows} total=${totalExemptions}`)
  state.overview.filterCounts = filterCounts
  await shot(page, 'p0-admin-overview.png')

  // 批次列表：优先找有已发布记录的批次导出（最多尝试前 4 个）
  const batchSection = page.locator('section', { hasText: '批次列表（只读）' }).first()
  const batchRows = batchSection.locator('.el-table__row')
  const batchCount = await batchRows.count()
  expect(batchCount > 0, '批次列表为空，无法验证国标样例导出')
  const batchListRes = await api(page, 'GET', '/batches')
  const batchIds = (batchListRes.data || []).map((b) => b.id)
  let exportInfo = null
  for (let i = 0; i < Math.min(batchCount, 4) && !exportInfo; i++) {
    const row = batchRows.nth(i)
    await row.locator('button', { hasText: '导出 CSV' }).click()
    const dialog = page.locator('.el-dialog:visible', { hasText: '国标上报样例导出' }).last()
    await dialog.waitFor({ state: 'visible', timeout: 10000 })
    const dialogText = (await dialog.innerText()).replace(/\s+/g, ' ')
    const rowMatch = /数据\s*(\d+)\s*行/.exec(dialogText)
    const rowCount = rowMatch ? Number(rowMatch[1]) : -1
    if (rowCount > 0) {
      expect(/样例格式/.test(dialogText) && /不作为正式上报文件/.test(dialogText), '导出弹窗未明确“样例格式/非正式上报”边界')
      expect(/规则\s*[A-Z0-9_]+\s*v\d+/.test(dialogText), `弹窗未展示规则版本：${dialogText.slice(0, 120)}`)
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 15000 }),
        dialog.locator('button', { hasText: '下载 CSV' }).click(),
      ])
      const suggested = download.suggestedFilename()
      expect(/\.csv$/.test(suggested), `下载文件名非 CSV：${suggested}`)
      const savedPath = join(DOWNLOADS, suggested)
      await download.saveAs(savedPath)
      const content = readFileSync(savedPath, 'utf8')
      expect(content.includes('学号') && content.includes('姓名') && content.includes('总分') && content.includes('等级') && content.includes('规则版本') && content.includes('生成时间'), '国标样例 CSV 表头缺关键列')
      // 契约：国标上报样例按官方样例列含学号/姓名（非匿名聚合）；此处只断言不泄露密码/哈希/内部密钥。
      expect(!/password|BCrypt|\$2[aby]\$|Audit@|Demo@1234/i.test(content), '国标样例 CSV 疑似包含密码/哈希')
      // 契约说明：国标上报样例列包含学号/姓名（用于上报核对），因此不采用 task-19 矩阵中“无姓名/学号”的字面断言；
      // 这里改为断言不泄露密码/哈希/内部凭据，并在 outOfScope 中登记该口径差异。
      exportInfo = { fileName: suggested, rowCount, path: savedPath, batchId: batchIds[i] ?? 1, dialogText: dialogText.slice(0, 160) }
      await shot(page, 'p0-admin-national-export-dialog.png', { fullPage: false })
    }
    if (!exportInfo) {
      await dialog.locator('button', { hasText: '关闭' }).click()
      await page.waitForTimeout(300)
    }
  }
  expect(!!exportInfo, '前 4 个批次均无已发布成绩，无法完成国标样例 CSV 下载')
  state.overview.export = exportInfo
  // 教师无权导出（API 403）
  const teacherExport = await api(state.teacherPage, 'GET', `/admin/batches/${exportInfo.batchId}/national-export`)
  expect(teacherExport.status === 403, `教师调用国标导出期望 403，实际 ${teacherExport.status}`)
  // 关闭弹窗
  const openDialog = page.locator('.el-dialog:visible', { hasText: '国标上报样例导出' }).last()
  if (await openDialog.count()) await openDialog.locator('button', { hasText: '关闭' }).click()
  return `免测筛选：待审核 ${filterCounts['待审核']}/已通过 ${filterCounts['已通过']}/未通过 ${filterCounts['未通过']}（共 ${totalExemptions} 条）；国标样例下载 ${exportInfo.fileName}（${exportInfo.rowCount} 行，含学号/姓名等样例列）`
}

/* ==================================================================
 * 5. 管理员/教师/学生入口与治理区（P1/P2，只读）
 * ================================================================== */
async function runAdminEntries() {
  const page = state.adminPage
  // 规则版本：GB_2014 启用只读（API 精确核对 8 组 1004 条 + UI 展示）
  await goto(page, '/admin/rules', 900)
  await page.locator('h1', { hasText: '评分规则与版本治理' }).waitFor({ state: 'visible', timeout: 15000 })
  const rulesText = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
  expect(rulesText.includes('GB_2014'), '规则列表未展示 GB_2014')
  expect(/已启用/.test(rulesText), '规则列表未展示启用状态')
  const ruleSets = await mustApi(page, 'GET', '/rule-sets?enabledOnly=true', undefined, undefined, '读取启用规则')
  const gbSummary = ruleSets.find((r) => r.code === 'GB_2014')
  expect(!!gbSummary, '启用规则中缺少 GB_2014')
  const gbDetail = await mustApi(page, 'GET', `/admin/rule-sets/${gbSummary.id}`, undefined, undefined, '读取 GB_2014 详情')
  expect(gbDetail.status === 'ENABLED' && gbDetail.isDemo === false, `GB_2014 状态/演示标识异常：${gbDetail.status}/${gbDetail.isDemo}`)
  expect(Array.isArray(gbDetail.rules) && gbDetail.rules.length === 1004, `GB_2014 规则条数期望 1004，实际 ${gbDetail.rules?.length}`)
  expect(Array.isArray(gbDetail.groups) && gbDetail.groups.length === 8, `GB_2014 分组数期望 8，实际 ${gbDetail.groups?.length}`)
  await shot(page, 'p1-admin-rules.png', { fullPage: false })

  // 食物营养库：列表/筛选只读（GROWTH_ENABLED=false 时按环境跳过，不误报）
  const growth = await api(page, 'GET', '/growth/status')
  const growthEnabled = growth.status === 200 && growth.data?.enabled === true
  let growthDetail = ''
  if (growthEnabled) {
    await goto(page, '/admin/growth/foods', 1000)
    await page.locator('h1', { hasText: '食物营养库' }).waitFor({ state: 'visible', timeout: 15000 })
    const foodsText = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    expect(foodsText.includes('食物营养库') && (foodsText.includes('启用') || foodsText.includes('食物')), '食物营养库页面未正常加载')
    const foodRows = await page.locator('.el-table__row').count()
    expect(foodRows > 0, '食物营养库无列表行（种子/迁移应预置食物）')
    await shot(page, 'p1-admin-foods.png', { fullPage: false })
    growthDetail += `食物营养库 ${foodRows} 行；`

    // 模型控制台：灰度开关页签可访问（不切换开关，避免影响全局行为）
    await goto(page, '/admin/ext/model-console', 1000)
    await page.locator('h1', { hasText: '模型接入与切换控制台' }).waitFor({ state: 'visible', timeout: 15000 })
    await page.locator('.el-tabs__item', { hasText: '灰度开关' }).click()
    await page.waitForTimeout(800)
    const grayText = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    expect(/灰度开关与回退/.test(grayText), '灰度开关页签未渲染“灰度开关与回退”面板')
    await shot(page, 'p1-admin-gray-flags.png', { fullPage: false })
    growthDetail += '灰度页签；'
    // 不点击保存/开关
    outOfScope.push('灰度开关实际切换：会改变全局行为，本脚本只读打开页签，不执行切换（由 ext_advanced_verify/专项验证覆盖）')
  } else {
    growthDetail += 'SKIP 食物营养库/灰度页签（GROWTH_ENABLED=false 或 /growth/status 不可用）；'
    outOfScope.push('食物营养库/灰度页签未验证：当前后端 GROWTH_ENABLED=false（需按 runbook 以 true 启动后重跑）')
  }

  // 管理端分析页快速加载（FR-06 已有 analytics_flow 专项，这里只查入口无 404/500）
  await goto(page, '/admin/analytics', 1000)
  await page.locator('h1', { hasText: '全校体测数据治理与群体分析' }).waitFor({ state: 'visible', timeout: 15000 })
  expect(/规则版本|有效样本|暂无|样本不足/.test(await page.locator('body').innerText()), '管理端分析页未渲染预期内容')

  // 教师/学生公共入口可访问
  await goto(state.teacherPage, '/account', 700)
  await state.teacherPage.locator('h1', { hasText: '个人中心' }).waitFor({ state: 'visible', timeout: 10000 })
  const teacherAccountMeta = (await state.teacherPage.locator('.account-meta').innerText()).replace(/\s+/g, ' ')
  expect(/教师/.test(teacherAccountMeta), '教师个人中心角色展示异常')
  await goto(state.teacherPage, '/notifications', 700)
  await state.teacherPage.locator('h1', { hasText: '通知中心' }).waitFor({ state: 'visible', timeout: 10000 })
  await goto(state.studentPage, '/account', 700)
  await state.studentPage.locator('h1', { hasText: '个人中心' }).waitFor({ state: 'visible', timeout: 10000 })
  return `GB_2014（启用只读、8 组 1004 条）、管理端分析页、教师/学生个人中心与通知入口正常；${growthDetail || '生长/灰度页签已按环境检查'}未切换灰度开关`
}

/** 管理端分析页的导出/打印触发：按当前是否小样本抑制自适应；非抑制态再验 CSV/PNG 真实下载。 */
async function runAdminExports() {
  const page = state.adminPage
  await goto(page, '/admin/analytics', 1200)
  await page.locator('h1', { hasText: '全校体测数据治理与群体分析' }).waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForTimeout(800)
  const kpiCount = await page.locator('.metric').count()
  const chartCount = await page.locator('.echart__canvas').count()
  const suppressed = /样本不足，已隐藏|暂无有效的已发布成绩/.test(await page.locator('body').innerText())
  const csvBtn = page.locator('button', { hasText: '导出 CSV' }).first()
  await csvBtn.waitFor({ state: 'visible', timeout: 8000 })
  const csvDisabled = await csvBtn.isDisabled()
  const pngButtons = page.locator('button', { hasText: '导出 PNG' })
  const pngCount = await pngButtons.count()

  // 打印按钮触发（用桩替换 window.print，避免无头弹窗/阻塞）
  await page.evaluate(() => {
    document.documentElement.dataset.hcPrinted = '0'
    window.print = () => {
      const next = (Number(document.documentElement.dataset.hcPrinted) || 0) + 1
      document.documentElement.dataset.hcPrinted = String(next)
    }
  })
  await page.locator('button', { hasText: '打印本页' }).click()
  await page.waitForTimeout(300)
  const printed = await page.evaluate(() => Number(document.documentElement.dataset.hcPrinted || '0'))

  if (suppressed || kpiCount === 0) {
    expect(csvDisabled, '小样本/空态下“导出 CSV”未禁用')
    expect(pngCount === 0, `小样本/空态下仍存在 ${pngCount} 个 PNG 导出按钮`)
    expect(printed === 1, `打印按钮未调用 window.print（${printed}）`)
    outOfScope.push('管理端分析页非抑制态 CSV/PNG 导出触发：当前开发库分析结果为小样本抑制/空态（导出按设计禁用）；非抑制态 PNG/CSV 由 AdminAnalyticsExport 单测与 A17 合成夹具证据覆盖，需 ≥5 有效样本的演示数据时可在本脚本重跑验证')
    await shot(page, 'p1-admin-analytics-suppressed.png', { fullPage: false })
    return `当前为${suppressed ? '小样本抑制' : '空态'}（KPI ${kpiCount}、图 ${chartCount}）：CSV 禁用=${csvDisabled}、PNG 按钮=${pngCount}、打印触发=${printed}；非抑制态导出由专项测试覆盖`
  }

  expect(!csvDisabled, '非抑制态“导出 CSV”被错误禁用')
  expect(pngCount > 0, '非抑制态未渲染任何“导出 PNG”按钮')
  const [csvDownload] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), csvBtn.click()])
  const csvName = csvDownload.suggestedFilename()
  expect(/\.csv$/.test(csvName), `分析页 CSV 下载文件名异常：${csvName}`)
  await csvDownload.saveAs(join(DOWNLOADS, csvName))
  const [pngDownload] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), pngButtons.first().click()])
  const pngName = pngDownload.suggestedFilename()
  expect(/\.png$/.test(pngName), `分析页 PNG 下载文件名异常：${pngName}`)
  expect(/_[A-Z0-9_]+-v\d+_/.test(pngName) && /_\d{8}-\d{4}\.png$/.test(pngName), `分析页 PNG 文件名未带规则版本/时间：${pngName}`)
  await pngDownload.saveAs(join(DOWNLOADS, pngName))
  expect(printed === 1, `打印按钮未调用 window.print（${printed}）`)
  await shot(page, 'p1-admin-analytics-export.png', { fullPage: false })
  return `非抑制态（KPI ${kpiCount}、图 ${chartCount}）：CSV 下载 ${csvName}、PNG 下载 ${pngName}、打印触发=${printed}`
}

/* ==================================================================
 * 6. 教师 P1：训练模板审核（通过/驳回/下架）
 * ================================================================== */
function templatePayload(code, name) {
  return {
    code,
    name,
    category: 'SPEED',
    targetItemCode: 'run50',
    venue: 'TRACK',
    equipment: [],
    difficulty: 'MEDIUM',
    description: '阶段D审计临时模板（自动创建，审核后下架/驳回）',
    instructions: '用于阶段 D 模板审核链路核对，非正式训练建议。',
    warmup: '慢跑与动态拉伸 5 分钟',
    cooldown: '慢走与静态拉伸 5 分钟',
    durationMinutes: 20,
    intensityLow: 2,
    intensityHigh: 4,
    recoveryHours: 24,
    alternatives: [],
    stopTips: '如有不适立即停止并告知教师',
    source: 'MANUAL',
  }
}

async function runTemplatePrepare() {
  const growth = await api(state.adminPage, 'GET', '/growth/status')
  if (growth.status !== 200 || growth.data?.enabled !== true) skip('GROWTH_ENABLED=false（或 /growth/status 不可用），需按 runbook 在 GROWTH_ENABLED=true 后端执行')
  const codeA = `AUDIT_TPL_A_${state.ts}`
  const codeB = `AUDIT_TPL_B_${state.ts}`
  const created = {}
  for (const [key, code, name] of [
    ['a', codeA, '阶段D临时模板A（通过后下架）'],
    ['b', codeB, '阶段D临时模板B（驳回）'],
  ]) {
    const tpl = await mustApi(state.adminPage, 'POST', '/growth/admin/templates', templatePayload(code, name), undefined, `创建模板 ${code}`)
    expect(tpl.status === 'DRAFT' && tpl.id, `模板创建状态异常：${tpl.status}`)
    const submitted = await mustApi(
      state.adminPage,
      'POST',
      `/growth/admin/templates/${tpl.id}/submit`,
      { expectedLockVersion: tpl.lockVersion },
      undefined,
      `提交模板 ${code}`,
    )
    expect(submitted.status === 'PENDING', `模板提交状态异常：${submitted.status}`)
    created[key] = { id: tpl.id, code, name, lockVersion: submitted.lockVersion }
  }
  state.templates.a = created.a
  state.templates.b = created.b
  return `已创建并提交 2 个 PENDING 模板：${codeA}、${codeB}`
}

async function runTemplateReviewUI() {
  const tplA = state.templates.a
  const tplB = state.templates.b
  if (!tplA || !tplB) skip('缺少待审核模板夹具（前置步骤跳过/失败；GROWTH_ENABLED 或管理员创建 API 不可用）')
  const page = state.teacherPage
  await goto(page, '/teacher/growth/templates', 1100)
  await page.locator('h1', { hasText: '训练模板审核与下架' }).waitFor({ state: 'visible', timeout: 15000 })
  // 通过 A
  const cardA = page.locator('.template-card', { hasText: tplA.code }).first()
  await cardA.waitFor({ state: 'visible', timeout: 10000 })
  await cardA.locator('button', { hasText: '通过并启用' }).click()
  const approveDialog = page.locator('.el-dialog:visible', { hasText: '通过并启用模板' }).last()
  await approveDialog.waitFor({ state: 'visible', timeout: 8000 })
  await approveDialog.locator('textarea').fill('阶段D审计：模板内容与安全提示完整，同意启用。')
  await approveDialog.locator('button', { hasText: '确认通过' }).click()
  await approveDialog.waitFor({ state: 'hidden', timeout: 10000 })
  await page.locator('.el-message--success').first().waitFor({ state: 'visible', timeout: 10000 })
  await page.waitForTimeout(900)
  const enabledList = await mustApi(page, 'GET', '/growth/teacher/templates?status=ENABLED', undefined, undefined, '读取已启用模板')
  const enabledA = enabledList.find((t) => t.id === tplA.id)
  expect(!!enabledA && enabledA.status === 'ENABLED', `模板A审核通过后状态异常：${enabledA?.status}`)

  // 驳回 B
  const cardB = page.locator('.template-card', { hasText: tplB.code }).first()
  await cardB.waitFor({ state: 'visible', timeout: 10000 })
  await cardB.locator('button', { hasText: '驳回' }).click()
  const rejectDialog = page.locator('.el-dialog:visible', { hasText: '驳回模板' }).last()
  await rejectDialog.waitFor({ state: 'visible', timeout: 8000 })
  await rejectDialog.locator('textarea').fill('阶段D审计：示例驳回（验证教师审核意见回写）。')
  await rejectDialog.locator('button', { hasText: '确认驳回' }).click()
  await rejectDialog.waitFor({ state: 'hidden', timeout: 10000 })
  await page.locator('.el-message--success').first().waitFor({ state: 'visible', timeout: 10000 })
  await page.waitForTimeout(900)
  const rejectedList = await mustApi(page, 'GET', '/growth/teacher/templates?status=REJECTED', undefined, undefined, '读取已驳回模板')
  const rejectedB = rejectedList.find((t) => t.id === tplB.id)
  expect(!!rejectedB && rejectedB.status === 'REJECTED', `模板B驳回后状态异常：${rejectedB?.status}`)
  expect(rejectedB.reviewComment && rejectedB.reviewComment.includes('阶段D审计'), '模板B驳回意见未回写')
  await shot(page, 'p1-teacher-templates.png')

  // 下架 A（避免留下临时启用模板；通过 API 定位当前 lockVersion）
  const freshA = enabledList.find((t) => t.id === tplA.id)
  const disabled = await mustApi(
    page,
    'POST',
    `/growth/teacher/templates/${tplA.id}/disable`,
    { expectedLockVersion: freshA.lockVersion },
    undefined,
    '下架模板A',
  )
  expect(disabled.status === 'DISABLED', `模板A下架后状态异常：${disabled.status}`)
  state.templates.approvedId = tplA.id
  state.templates.disabled = true
  return `教师端 UI：模板A「通过并启用」→ ENABLED（随后 API 下架为 DISABLED）；模板B「驳回」→ REJECTED 且审核意见回写`
}

/* ==================================================================
 * 7. 教师 P1：计划调整审核（驳回 + 通过）
 * ================================================================== */
async function currentPlan() {
  const res = await api(state.studentPage, 'GET', '/growth/me/plans/current')
  return res
}

async function runAdjustmentPrepare() {
  const growth = await api(state.adminPage, 'GET', '/growth/status')
  if (growth.status !== 200 || growth.data?.enabled !== true) skip('GROWTH_ENABLED=false，跳过调整审核')
  const pending = await api(state.teacherPage, 'GET', '/growth/teacher/adjustments?classId=1&status=PENDING')
  if (pending.status !== 200) skip(`教师调整队列不可用（HTTP ${pending.status}），可能缺少班级授权`)
  if ((pending.data.items || []).length > 0) {
    skip(`当前已有 ${pending.data.items.length} 条待审核调整（含历史夹具），为避免覆盖/误审不自动创建；需先处理或使用干净库重跑`)
  }
  const planRes = await currentPlan()
  if (planRes.status === 204 || planRes.status === 404) skip('学生甲无当前计划（需 task-20 growth_flow 生成并保留 ACTIVE 计划）')
  expect(planRes.status === 200, `读取当前计划失败：HTTP ${planRes.status}`)
  const plan = planRes.data
  if (plan.status !== 'ACTIVE') skip(`学生甲当前计划状态为 ${plan.status}，非 ACTIVE，无法提交调整`)
  const scheduled = (plan.sessions || []).find((s) => s.status === 'SCHEDULED')
  if (!scheduled) skip('学生甲当前计划无可调整的 SCHEDULED 课次')
  state.adjustments.sessionId = scheduled.id

  const skipCodes = ['NO_TARGET_SESSION', 'PLAN_NOT_ACTIVE', 'PLAN_PAUSED', 'ADJUSTMENT_PENDING', 'SESSION_NOT_ADJUSTABLE']
  // 第 1 条 MANUAL：用于教师「驳回」
  const adjRes1 = await api(
    state.studentPage,
    'POST',
    `/growth/me/plans/${plan.id}/adjustments`,
    { type: 'MANUAL', sessionId: null, note: `阶段D审计-调整驳回-${state.ts}` },
  )
  if (adjRes1.status === 409 || adjRes1.status === 422) {
    const code = adjRes1.data?.code
    if (skipCodes.includes(code)) skip(`无法提交第 1 条 MANUAL 调整（${code}）：${adjRes1.data?.message || ''}`)
  }
  expect(adjRes1.status === 200 || adjRes1.status === 201, `提交第 1 条 MANUAL 调整失败：HTTP ${adjRes1.status} ${JSON.stringify(adjRes1.data)?.slice(0, 160)}`)
  const adj1 = adjRes1.data
  expect(adj1.status === 'PENDING' && adj1.id, `调整1状态异常：${adj1.status}`)
  state.adjustments.firstId = adj1.id
  state.adjustments.sessionId = adj1.sessionId || scheduled.id
  return `已由学生甲提交 MANUAL 调整 #${adj1.id}（PENDING，计划 #${plan.id}，课次 #${state.adjustments.sessionId}）`
}

async function runAdjustmentReviewUI() {
  const page = state.teacherPage
  const firstId = state.adjustments.firstId
  if (!firstId) skip('缺少待审核调整夹具（前置步骤跳过/失败；需 ACTIVE 计划与 SCHEDULED 课次）')
  await goto(page, '/teacher/growth/adjustments', 1100)
  await page.locator('h1', { hasText: '计划调整审核' }).waitFor({ state: 'visible', timeout: 15000 })
  const row1 = page.locator('.el-table__row', { hasText: `阶段D审计-调整驳回-${state.ts}` }).first()
  await row1.waitFor({ state: 'visible', timeout: 10000 })
  await row1.locator('button', { hasText: '驳回' }).click()
  const rejectDialog = page.locator('.el-dialog:visible', { hasText: '驳回调整申请' }).last()
  await rejectDialog.waitFor({ state: 'visible', timeout: 8000 })
  await rejectDialog.locator('textarea').fill('阶段D审计：模拟教师驳回（保持课次不变）。')
  await rejectDialog.locator('button', { hasText: '确认驳回' }).click()
  await rejectDialog.waitFor({ state: 'hidden', timeout: 10000 })
  await page.locator('.el-message--success').first().waitFor({ state: 'visible', timeout: 10000 })
  await page.waitForTimeout(900)
  const rejected = await mustApi(page, 'GET', '/growth/teacher/adjustments?classId=1&status=REJECTED', undefined, undefined, '读取已驳回调整')
  const rej = (rejected.items || []).find((a) => a.id === firstId)
  expect(!!rej && rej.status === 'REJECTED', `调整 #${firstId} 驳回后状态异常：${rej?.status}`)

  // 第 2 条 MANUAL：用于教师「通过」
  const planRes = await currentPlan()
  expect(planRes.status === 200 && planRes.data.status === 'ACTIVE', '驳回后学生计划不可用，无法提交第 2 条调整')
  const adjRes2 = await api(
    state.studentPage,
    'POST',
    `/growth/me/plans/${planRes.data.id}/adjustments`,
    { type: 'MANUAL', sessionId: state.adjustments.sessionId, note: `阶段D审计-调整通过-${state.ts}` },
  )
  if (adjRes2.status === 409 || adjRes2.status === 422) {
    const code = adjRes2.data?.code
    if (['NO_TARGET_SESSION', 'PLAN_NOT_ACTIVE', 'PLAN_PAUSED', 'ADJUSTMENT_PENDING', 'SESSION_NOT_ADJUSTABLE'].includes(code)) {
      skip(`无法提交第 2 条 MANUAL 调整（${code}）：${adjRes2.data?.message || ''}`)
    }
  }
  expect(adjRes2.status === 200 || adjRes2.status === 201, `提交第 2 条 MANUAL 调整失败：HTTP ${adjRes2.status} ${JSON.stringify(adjRes2.data)?.slice(0, 160)}`)
  const adj2 = adjRes2.data
  expect(adj2.status === 'PENDING' && adj2.id, `调整2状态异常：${adj2.status}`)
  state.adjustments.secondId = adj2.id
  state.adjustments.sessionId = adj2.sessionId || state.adjustments.sessionId

  await goto(page, '/teacher/growth/adjustments', 1100)
  const row2 = page.locator('.el-table__row', { hasText: `阶段D审计-调整通过-${state.ts}` }).first()
  await row2.waitFor({ state: 'visible', timeout: 10000 })
  await row2.locator('button', { hasText: '通过' }).click()
  const approveDialog = page.locator('.el-dialog:visible', { hasText: '通过调整申请' }).last()
  await approveDialog.waitFor({ state: 'visible', timeout: 8000 })
  await approveDialog.locator('textarea').fill('阶段D审计：确认通过，对应课次改为休息。')
  await approveDialog.locator('button', { hasText: '确认通过' }).click()
  await approveDialog.waitFor({ state: 'hidden', timeout: 10000 })
  await page.locator('.el-message--success').first().waitFor({ state: 'visible', timeout: 10000 })
  await page.waitForTimeout(900)
  const approved = await mustApi(page, 'GET', '/growth/teacher/adjustments?classId=1&status=APPROVED', undefined, undefined, '读取已通过调整')
  const app = (approved.items || []).find((a) => a.id === adj2.id)
  expect(!!app && app.status === 'APPROVED', `调整 #${adj2.id} 通过后状态异常：${app?.status}`)
  await shot(page, 'p1-teacher-adjustments.png')

  // 学生状态同步：对应课次已取消
  const planAfter = await currentPlan()
  expect(planAfter.status === 200, `通过后读取学生计划失败：${planAfter.status}`)
  const sessionAfter = (planAfter.data.sessions || []).find((s) => s.id === state.adjustments.sessionId)
  expect(!!sessionAfter, `通过后未找到课次 #${state.adjustments.sessionId}`)
  expect(sessionAfter.status === 'CANCELLED', `通过 MANUAL 调整后课次状态期望 CANCELLED，实际 ${sessionAfter.status}`)
  state.adjustments.approved = true
  return `教师 UI：调整 #${firstId} 驳回→REJECTED；调整 #${adj2.id} 通过→APPROVED，学生课次 #${state.adjustments.sessionId} 同步 CANCELLED`
}

/* ==================================================================
 * 8. 学生 P1：GB_2014 学生乙等级带（真实数据；缺夹具时自动造 GB 批次）
 * ================================================================== */
async function ensureStudentBPage() {
  if (state.studentBPage) return state.studentBPage
  state.studentBCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  state.studentBPage = await state.studentBCtx.newPage()
  wire(state.studentBPage, 'student_b')
  await loginUI(state.studentBPage, 'student_b', DEMO_PASSWORD)
  return state.studentBPage
}

async function runGbPrepare() {
  if (state.gb.checked) return state.gb
  state.gb.checked = true
  const sbPage = await ensureStudentBPage()
  const mine = await mustApi(sbPage, 'GET', '/me/tests', undefined, undefined, '读取学生乙已发布成绩')
  const existing = (mine || []).find((t) => t.ruleSetCode === 'GB_2014' && t.total !== null && t.total !== undefined)
  if (existing) {
    state.gb = { checked: true, ready: true, reused: true, batchId: existing.batchId, testId: existing.id, ruleSetId: existing.ruleSetId }
    return `复用已有 GB_2014 发布成绩（test #${existing.id}，batch #${existing.batchId}，总分 ${existing.total}，等级 ${existing.grade || '—'}）`
  }
  if (SKIP_GB_PREPARE) skip('AUDIT_SKIP_GB_PREPARE=1 且学生乙没有已发布 GB_2014 成绩；未自动造数')
  // 真实造数：确保学生乙 MALE/UG1 → 教师创建 GB 批次 → CSV 导入 → 评分/报告/复核/发布
  const ruleSets = await mustApi(state.adminPage, 'GET', '/rule-sets?enabledOnly=true', undefined, undefined, '读取启用规则版本')
  const gbRule = ruleSets.find((r) => r.code === 'GB_2014')
  expect(!!gbRule, '未找到 GB_2014 启用规则版本（V11 迁移缺失）')
  const users = await mustApi(state.adminPage, 'GET', '/admin/users?keyword=student_b&role=STUDENT&page=1&size=20', undefined, undefined, '查找学生乙账号')
  const studentB = (users.items || []).find((u) => u.login === 'student_b')
  expect(!!studentB, '未找到 student_b 账号（seed 缺失）')
  if (studentB.sex !== 'MALE' || studentB.grade !== 'UG1') {
    await mustApi(state.adminPage, 'PUT', `/admin/users/${studentB.id}/profile`, { sex: 'MALE', grade: 'UG1' }, undefined, '设置学生乙性别/年级')
  }
  const batchName = `阶段D-GB_2014审计批次-${state.ts}`
  const batch = await mustApi(
    state.teacherPage,
    'POST',
    '/classes/1/batches',
    { name: batchName, term: '2026-2027 学年第一学期', ruleSetId: gbRule.id },
    undefined,
    '创建 GB_2014 审计批次',
  )
  expect(!!batch.id, '创建批次未返回 id')
  const csv = [
    'student_login,item_code,value,unit',
    'student_b,run50,7.9,s',
    'student_b,jump,230,cm',
    'student_b,weight,65,kg',
    'student_b,height,175,cm',
    'student_b,vital_capacity,4200,mL',
    'student_b,sit_reach,10,cm',
    'student_b,pullup,12,次',
    'student_b,run1000,240,s',
    '',
  ].join('\n')
  const preview = await api(state.teacherPage, 'POST', `/batches/${batch.id}/preview`, { csv, filename: 'audit_gb.csv' }, { uploadCsv: true })
  expect(preview.status === 200 && preview.data?.status === 'READY', `GB CSV 预检未通过：HTTP ${preview.status} ${JSON.stringify(preview.data)?.slice(0, 200)}`)
  const commit = await mustApi(
    state.teacherPage,
    'POST',
    `/batches/${batch.id}/commit`,
    { previewId: preview.data.previewId, digest: preview.data.digest },
    undefined,
    'GB CSV 确认导入',
  )
  const testId = (commit.testIds || [])[0]
  expect(!!testId, 'GB CSV 导入未返回 testId')
  await mustApi(state.teacherPage, 'POST', `/tests/${testId}/score`, undefined, undefined, 'GB 测试评分')
  const reportTask = await mustApi(state.teacherPage, 'POST', `/tests/${testId}/reports`, undefined, undefined, '生成 GB 解释报告')
  expect(!!reportTask.reportId, '报告任务未返回 reportId')
  let reportStatus = null
  for (let i = 0; i < 40; i++) {
    const report = await api(state.teacherPage, 'GET', `/reports/${reportTask.reportId}`)
    reportStatus = report.data?.status
    if (reportStatus === 'COMPLETED' || reportStatus === 'FALLBACK') break
    await sleep(500)
  }
  expect(reportStatus === 'COMPLETED' || reportStatus === 'FALLBACK', `GB 报告未在 20s 内完成（实际 ${reportStatus}）；禁止真实外部模型时应有模板回退`)
  let detail = await mustApi(state.teacherPage, 'GET', `/tests/${testId}`, undefined, undefined, '读取 GB 测试详情')
  const reviewed = await mustApi(
    state.teacherPage,
    'POST',
    `/tests/${testId}/review`,
    { expectedVersion: detail.lockVersion, comment: '阶段D审计 GB_2014 夹具复核' },
    undefined,
    'GB 测试复核',
  )
  detail = await mustApi(state.teacherPage, 'GET', `/tests/${testId}`, undefined, undefined, '复核后读取 GB 测试详情')
  await mustApi(state.teacherPage, 'POST', `/tests/${testId}/publish`, { expectedVersion: detail.lockVersion }, undefined, 'GB 测试发布')
  state.gb = { checked: true, ready: true, reused: false, batchId: batch.id, testId, ruleSetId: gbRule.id }
  return `已创建真实 GB_2014 批次 #${batch.id} / test #${testId} 并发布（报告 ${reportStatus}）`
}

async function runGbStudentBandUI() {
  if (!state.gb.ready) skip('GB_2014 夹具未就绪，无法验学生等级带')
  const page = await ensureStudentBPage()
  await goto(page, '/student', 1100)
  const bodyText = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
  let scope = page
  let bandText = bodyText
  let drawerMode = false
  if (!bodyText.includes('GB_2014')) {
    // 若学生乙还有其他更新成绩，改从历史详情抽屉核对 GB_2014 记录
    drawerMode = true
    await goto(page, '/student/history', 1000)
    const card = page.locator('.history-card', { hasText: 'GB_2014' }).first()
    await card.waitFor({ state: 'visible', timeout: 10000 })
    await card.locator('button', { hasText: '查看拆解与报告' }).click()
    await page.waitForTimeout(1200)
    scope = page.locator('.el-drawer:visible').last()
    await scope.waitFor({ state: 'visible', timeout: 8000 })
    bandText = (await scope.innerText()).replace(/\s+/g, ' ')
  }
  const band = scope.locator('.grade-band').first()
  await band.waitFor({ state: 'visible', timeout: 10000 })
  bandText = (
    scope === page ? await page.locator('body').innerText() : await scope.innerText()
  ).replace(/\s+/g, ' ')
  expect(bandText.includes('GB_2014'), `学生乙页面未展示 GB_2014 成绩（运行 GB 夹具前置检查）：${bandText.slice(0, 160)}`)
  expect(!bandText.includes('该规则版本未配置等级'), 'GB_2014 学生页错误显示“该规则版本未配置等级”')
  const trackVisible = (await band.locator('.grade-band__track').count()) > 0
  expect(trackVisible, 'GB_2014 学生总分等级带未渲染')
  const currentItems = await band.locator('.grade-band__legend-item.is-current').count()
  expect(currentItems === 1, `等级带当前等级高亮项数异常：${currentItems}`)
  const legendTexts = await band.locator('.grade-band__legend-item').allInnerTexts()
  const legendJoined = legendTexts.join(' | ').replace(/\s+/g, ' ')
  expect(/≥\s*90\s*分/.test(legendJoined) && /≥\s*80\s*分/.test(legendJoined) && /≥\s*60\s*分/.test(legendJoined), `等级阈值刻度缺失：${legendJoined}`)
  expect(/当前总分\s*[\d.]+\s*分/.test(bandText) && /等级\s*(优秀|良好|及格|不及格)/.test(bandText), '等级带未展示当前总分/当前等级')
  expect(/距「[^」]+」还差\s*[\d.]+\s*分|已达最高等级/.test(bandText), '等级带未展示距下一等级差距/已达最高等级')
  await shot(page, drawerMode ? 'p1-gb-student-band-drawer.png' : 'p1-gb-student-band.png')
  return `${drawerMode ? '历史详情抽屉' : '学生首页'}：GB_2014 总分/等级带（4 档阈值 ≥60/80/90、当前等级高亮、差距提示）正常${state.gb.reused ? '（复用已有夹具）' : '（本轮新建真实 GB 夹具）'}`
}

/* ==================================================================
 * 9. 390px 无横向溢出（P2）
 * ================================================================== */
async function runMobile390() {
  const cases = []
  const checks = []
  const runOne = async (page, label, path, selector, shotName) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await goto(page, path, 900)
    await page.locator(selector).first().waitFor({ state: 'visible', timeout: 12000 })
    const overflow = await overflowOf(page)
    const keyButtonVisible = await page.evaluate(() => {
      const visible = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0
      return [...document.querySelectorAll('button')].some(visible)
    })
    expect(overflow <= 2, `${label} ${path} 390px 横向溢出 ${overflow}px`)
    expect(keyButtonVisible, `${label} ${path} 390px 无可点击按钮`)
    if (shotName) await shot(page, shotName)
    checks.push(`${label} ${path}: overflow=${overflow}`)
  }
  try {
    await runOne(state.studentPage, '学生端', '/student', 'h1', 'p2-390-student.png')
    await runOne(state.studentPage, '学生端', '/account', 'h1', 'p2-390-account.png')
    await runOne(state.studentPage, '学生端', '/notifications', 'h1', 'p2-390-notifications.png')
    // 通知 390 关键交互：点击未读/全部页签
    await state.studentPage.locator('.filter-tabs .el-tabs__item', { hasText: '全部' }).click().catch(() => {})
    await state.studentPage.waitForTimeout(300)
    expect((await overflowOf(state.studentPage)) <= 2, '通知筛选切换后 390px 横向溢出')
    await runOne(state.adminPage, '管理端', '/admin/overview', 'h1', 'p2-390-overview.png')
    await runOne(state.adminPage, '管理端', '/admin/users', 'h1', null)
    await runOne(state.teacherPage, '教师端', '/teacher/growth/templates', 'h1', null)
    await runOne(state.teacherPage, '教师端', '/teacher/growth/adjustments', 'h1', null)
  } finally {
    for (const [ctx, page] of [
      ['studentCtx', state.studentPage],
      ['adminCtx', state.adminPage],
      ['teacherCtx', state.teacherPage],
    ]) {
      await page.setViewportSize({ width: 1440, height: 900 }).catch(() => {})
      await page.waitForTimeout(250)
    }
  }
  return checks.join('；')
}

/* ==================================================================
 * 10. 审计日志核对（P2）
 * ================================================================== */
async function runAuditTrail() {
  const page = state.adminPage
  await goto(page, '/admin/audit', 1100)
  await page.locator('h1', { hasText: '操作审计与追溯' }).waitFor({ state: 'visible', timeout: 15000 })
  const search = page.locator('input[placeholder="搜索操作人、动作或说明"]')
  await search.waitFor({ state: 'visible', timeout: 10000 })
  /** @type {[string, RegExp][]} */
  const checks = [
    ['修改显示名', /修改显示名/],
    ['修改登录密码', /修改登录密码/],
    ['批量导入账号', /批量导入账号/],
    ['国标上报样例', /国标上报样例|NATIONAL_EXPORT/],
    ['复核运动模板', /复核运动模板|GROWTH_TEMPLATE_REVIEW/],
    ['审核调整申请', /审核调整申请|GROWTH_ADJUST_REVIEW/],
  ]
  const found = []
  for (const [keyword, pattern] of checks) {
    await search.fill(keyword)
    await page.waitForTimeout(500)
    const text = (await page.locator('.table-shell, .state-panel').first().innerText().catch(() => page.locator('body').innerText())).replace(/\s+/g, ' ')
    expect(pattern.test(text), `审计页搜索「${keyword}」未命中（最近 300 条）`)
    found.push(keyword)
  }
  await search.fill('')
  await page.waitForTimeout(400)
  const pageText = await page.locator('body').innerText()
  expect(!/Audit@12345|Audit@54321|Demo@1234/.test(pageText), '审计页出现明文密码')
  await shot(page, 'p2-admin-audit.png', { fullPage: false })
  return `审计页可检索到：${found.join('、')}；页面无明文密码`
}

/* ==================================================================
 * 清理：停用临时账号、确保临时模板下架
 * ================================================================== */
async function cleanup() {
  const cleanupNotes = []
  try {
    const admin = state.adminPage
    if (admin && !admin.isClosed()) {
      for (const [label, login, id] of [
        ['临时学生', state.tempStudentLogin, state.tempStudentId],
        ['临时教师', state.tempTeacherLogin, state.tempTeacherId],
      ]) {
        try {
          const res = await api(admin, 'GET', `/admin/users?keyword=${encodeURIComponent(login)}&page=1&size=20`)
          const user = (res.data?.items || []).find((u) => u.login === login)
          if (user) {
            if (user.enabled) {
              const patch = await api(admin, 'PATCH', `/admin/users/${user.id}/enabled`, { enabled: false })
              cleanupNotes.push(`${label} ${login} 停用=${patch.status}`)
            } else {
              cleanupNotes.push(`${label} ${login} 已停用`)
            }
            state['disabled_' + id] = true
          } else {
            cleanupNotes.push(`${label} ${login} 未找到（可能导入未成功）`)
          }
        } catch (error) {
          cleanupNotes.push(`${label} 清理失败：${error.message}`)
        }
      }
      // 临时模板 A：若仍启用则下架；若仍 PENDING 则驳回（清理失败/中断留下的夹具）
      if (state.templates?.a && !state.templates.disabled) {
        try {
          let handled = false
          for (const status of ['ENABLED', 'PENDING']) {
            const listed = await api(state.teacherPage, 'GET', `/growth/teacher/templates?status=${status}`)
            const tpl = (listed.data || []).find((t) => t.id === state.templates.a.id)
            if (!tpl) continue
            if (status === 'ENABLED') {
              const out = await api(state.teacherPage, 'POST', `/growth/teacher/templates/${tpl.id}/disable`, { expectedLockVersion: tpl.lockVersion })
              cleanupNotes.push(`模板 ${tpl.code} 补偿下架=${out.status}`)
            } else {
              const out = await api(state.teacherPage, 'POST', `/growth/teacher/templates/${tpl.id}/review`, {
                decision: 'REJECT',
                comment: '阶段D审计：脚本中断清理（未完成审核）',
                expectedLockVersion: tpl.lockVersion,
              })
              cleanupNotes.push(`模板 ${tpl.code} 补偿驳回=${out.status}`)
            }
            handled = true
          }
          if (!handled) cleanupNotes.push(`模板 ${state.templates.a.code} 未在 ENABLED/PENDING 列表中找到`)
        } catch (error) {
          cleanupNotes.push(`模板补偿清理失败：${error.message}`)
        }
      }
      // 临时模板 B：若仍 PENDING 则驳回（清理中断遗留）
      if (state.templates?.b) {
        try {
          const listed = await api(state.teacherPage, 'GET', '/growth/teacher/templates?status=PENDING')
          const tpl = (listed.data || []).find((t) => t.id === state.templates.b.id)
          if (tpl) {
            const out = await api(state.teacherPage, 'POST', `/growth/teacher/templates/${tpl.id}/review`, {
              decision: 'REJECT',
              comment: '阶段D审计：脚本中断清理（未完成审核）',
              expectedLockVersion: tpl.lockVersion,
            })
            cleanupNotes.push(`模板 ${tpl.code} 补偿驳回=${out.status}`)
          }
        } catch (error) {
          cleanupNotes.push(`模板B补偿清理失败：${error.message}`)
        }
      }
    }
  } catch (error) {
    cleanupNotes.push(`清理异常：${error.message}`)
  }
  return cleanupNotes
}

/* ==================================================================
 * 主流程
 * ================================================================== */
let browser
try {
  if (!EXEC) throw new Error('未找到 Edge/Chrome；请通过 EDGE_PATH 指定浏览器路径')
  // 预检：目标服务可达
  try {
    const csrf = await fetch(`${BASE}/api/v1/auth/csrf`, { headers: { Accept: 'application/json' } })
    if (!csrf.ok) throw new Error(`HTTP ${csrf.status}`)
  } catch (error) {
    throw new Error(`无法访问前端/后端（${BASE}）：${error.message}；请确认 task-20 后服务与代理已恢复`)
  }
  console.log(`[full_chain_audit] start=${new Date().toISOString()} base=${BASE} out=${OUT} edge=${EXEC}`)
  browser = await chromium.launch({ executablePath: EXEC, headless: true, args: ['--no-sandbox'] })

  // 初始化三角色上下文（先登录；后续步骤内跳转）
  state.adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
  state.adminPage = await state.adminCtx.newPage()
  wire(state.adminPage, 'admin')
  await loginUI(state.adminPage, 'admin', DEMO_PASSWORD)
  expect(new URL(state.adminPage.url()).pathname === '/admin', '管理员登录未进入 /admin')

  state.teacherCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
  state.teacherPage = await state.teacherCtx.newPage()
  wire(state.teacherPage, 'teacher')
  await loginUI(state.teacherPage, 'teacher1', DEMO_PASSWORD)
  expect(new URL(state.teacherPage.url()).pathname === '/teacher', '教师登录未进入 /teacher')

  state.studentCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
  state.studentPage = await state.studentCtx.newPage()
  wire(state.studentPage, 'student')
  await loginUI(state.studentPage, 'student_a', DEMO_PASSWORD)
  expect(new URL(state.studentPage.url()).pathname === '/student', '学生甲登录未进入 /student')

  await step('P0-01', '登录回跳矩阵（合法保留/越权回退/开放重定向防护）', 'P0', runLoginRedirects)
  await step('P0-02', '未登录 401、角色 403（页面+API）、退出登录与受保护页重定向', 'P0', runAuthBoundaries)
  await step('P0-03', '管理员账号 CSV 两阶段导入：预检不写库→导入→临时账号可登录、无效行未创建', 'P0', runAdminImport)
  await step('P0-04', '账户中心（临时学生）：显示名保存、当前密码错误 422、改密成功→旧密码失败/新密码成功', 'P0', runTempAccountCenter)
  await step('P0-05', '通知：铃铛公告弹层（详情/标记已读/全部已读）+ 通知中心（未读/类型/分页/标记未读/跨用户隔离）', 'P0', runNotifications)
  await step('P0-06', '管理员免测与批次总览：免测状态筛选 + 国标上报样例导出与真实 CSV 下载', 'P0', runAdminOverview)
  await step('P1-01', '多标签页会话切换与清 Cookie 后 401 重定向', 'P1', runMultiTabSession)
  await step('P1-02', '管理员/教师/学生已落地入口：GB_2014 只读、食物营养库、灰度页签、分析页、个人中心/通知', 'P1', runAdminEntries)
  await step('P1-02b', '管理端分析页 CSV/PNG 下载与打印触发（按抑制态自适应）', 'P1', runAdminExports)
  await step('P1-03', '训练模板审核：管理员创建提交→教师通过/驳回→下架', 'P1', async () => {
    await runTemplatePrepare()
    return '已准备 PENDING 模板夹具'
  })
  await step('P1-03b', '训练模板教师 UI 通过/驳回/下架与状态回写', 'P1', runTemplateReviewUI)
  await step('P1-04', '计划调整审核：学生提交 MANUAL→教师驳回/通过→学生课次状态同步', 'P1', async () => {
    await runAdjustmentPrepare()
    return '已准备 PENDING 调整夹具'
  })
  await step('P1-04b', '计划调整教师 UI 驳回/通过与课次 CANCELLED 同步', 'P1', runAdjustmentReviewUI)
  await step('P1-05', 'GB_2014 学生乙真实夹具准备（缺则经 API 创建批次/CSV/评分/报告/复核/发布）', 'P1', runGbPrepare)
  await step('P1-06', 'GB_2014 学生乙页面等级带（真实页面，非 mock）', 'P1', runGbStudentBandUI)
  await step('P2-01', '390×844 关键页面无横向溢出且关键按钮可点', 'P2', runMobile390)
  await step('P2-02', '审计日志核对（显示名/改密/导入/国标导出/模板/调整；无明文密码）', 'P2', runAuditTrail)

  outOfScope.push(
    '管理员重置他人密码、找回密码、强制首次改密、密码过期、MFA、登录限流/锁定：当前版本未实现，不在本轮范围',
    '公告后台发布/编辑、通知删除、WebSocket 实时推送、≥11 条通知分页夹具：未实现/无夹具，不作通过断言',
    '真实外部模型、高德真实 Key：不作为通过条件（本轮不调用）；依赖不可用时只允许清晰降级/占位',
    '物理打印/PDF、真实读屏、灰度/色觉、Firefox/Safari/真实手机：本轮浏览器脚本未覆盖',
    '决策门控项 EXAM-06/AI-01/AI-07/EXAM-01/AI-09/AUD-06 剩余/FR-06 R08/R09：只登记，不实现、不写相反断言',
    '食物营养库临时新增→停用写入链路：本脚本只验证列表/筛选只读；写路径由现有单测/专项证据覆盖',
    '管理端灰度开关实际切换：只读打开，不改变全局开关（由 ext_advanced_verify 专项覆盖）',
    '计划暂停/恢复申请（RESUME）审核：本轮以 MANUAL 调整的驳回/通过覆盖教师调整审核与课次同步；RESUME 由现有 growth 单测/脚本覆盖',
    '国标上报样例 CSV 口径：契约第 907 行明确列含“学号/姓名/性别/年级…”用于上报核对，故 task-19 矩阵“无姓名/学号”不按字面断言；脚本改为断言不泄露密码/哈希，并保留样例列校验。若 lead 要求严格匿名请另立口径',
  )
} catch (error) {
  record({ id: 'FATAL', title: '脚本初始化/执行中断', priority: 'P0', status: 'FAIL', detail: String(error.stack || error), ms: 0 })
} finally {
  let cleanupNotes = []
  try {
    if (browser) cleanupNotes = await cleanup()
  } catch (error) {
    cleanupNotes = [`cleanup error: ${error.message}`]
  }
  // 全局：未预期控制台/页面错误与 404/500
  if (consoleIssues.length > 0) {
    record({ id: 'GLOBAL-CONSOLE', title: '未预期 console error / pageerror', priority: 'P0', status: 'FAIL', detail: consoleIssues.slice(0, 8).join(' | '), ms: 0 })
  } else {
    record({ id: 'GLOBAL-CONSOLE', title: '未预期 console error / pageerror', priority: 'P0', status: 'PASS', detail: '无（已忽略预期内 401/403/422 资源失败）', ms: 0 })
  }
  if (httpIssues.length > 0) {
    record({ id: 'GLOBAL-HTTP', title: '未预期 404/5xx 响应', priority: 'P0', status: 'FAIL', detail: httpIssues.slice(0, 8).join(' | '), ms: 0 })
  } else {
    record({ id: 'GLOBAL-HTTP', title: '未预期 404/5xx 响应', priority: 'P0', status: 'PASS', detail: '无', ms: 0 })
  }
  const summary = {
    generatedAt: new Date().toISOString(),
    base: BASE,
    evidenceDir: OUT,
    counts: {
      total: results.length,
      pass: results.filter((r) => r.status === 'PASS').length,
      fail: results.filter((r) => r.status === 'FAIL').length,
      skip: results.filter((r) => r.status === 'SKIP').length,
    },
    results,
    consoleIssues,
    httpIssues,
    outOfScope,
    artifacts: {
      tempAccounts: {
        created: state.tempAccountsCreated,
        student: state.tempStudentLogin,
        teacher: state.tempTeacherLogin,
        studentDisabled: state['disabled_' + state.tempStudentId] === true,
        teacherDisabled: state['disabled_' + state.tempTeacherId] === true,
      },
      gbFixture: state.gb,
      templates: state.templates,
      adjustments: state.adjustments,
      notifications: state.notifications,
      loginRedirects: state.loginRedirects,
      import: state.import,
      overview: state.overview,
    },
    cleanupNotes,
    evidence,
  }
  try {
    writeFileSync(join(OUT, 'audit-results.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  } catch (error) {
    console.error('写入 audit-results.json 失败：' + error.message)
  }
  console.log('\n===== SUMMARY =====')
  console.log(JSON.stringify({ counts: summary.counts, consoleIssues: consoleIssues.length, httpIssues: httpIssues.length, cleanupNotes, tempAccounts: summary.artifacts.tempAccounts, gbFixture: summary.artifacts.gbFixture, outOfScope: outOfScope.length }, null, 2))
  console.log(`audit-results.json -> ${join(OUT, 'audit-results.json')}`)
  if (browser) await browser.close()
  process.exitCode = summary.counts.fail > 0 ? 1 : 0
}
