/**
 * 全链路阶段 D1：认证/会话、个人中心、V14 通知、账号 CSV 导入、国标样例导出与真实下载
 *
 * 定位：只新增本脚本，不修改任何旧 E2E、旧证据、业务源码与迁移；不调用真实模型；不碰决策项。
 * 证据输出：docs/evidence/full-chain-20261227/team/phase-d-auth/
 *   - run-<RUN_ID>.log / run.log、result-<RUN_ID>.json / result.json
 *   - screenshots/*.png、downloads/<national-export-file>.csv
 *
 * 前置条件（执行前由 Lead 确认）：
 *   1) 阶段 C2 已恢复普通开发环境：后端 http://127.0.0.1:18080、前端 http://127.0.0.1:5173、MySQL 3307；
 *   2) 18080 必须是用当前工作区代码重新打包并重启的 jar：含 AccountController/AccountService、V15
 *      credential_version + AccountStatusFilter（改密后其他会话 401 SESSION_REVOKED）、通知分页/标记未读、
 *      账号导入与国标导出等；前端为当前源码（AccountCenter、账户菜单“个人中心/切换账号/退出登录”、
 *      LoginView switched=1 提示、通知公告弹层）。P-02/P-03 会在任何写操作前做只读预检；若旧 jar/旧前端
 *      则中止并提示；T-10B 进一步验证改密后的旧会话失效（若返回 200 说明未含 V15/旧 jar）。
 *   3) 演示库已执行 scripts/seed_demo_flow.py（admin/teacher1/teacher2/student_a..d，口令 Demo@1234）；
 *   4) 本脚本在 D2（只读页面遍历）之后执行，因为会修改临时账号与通知已读状态（结束时恢复）；
 *   5) 顶栏/账户入口兼容“新版账户菜单”与“旧版直链”两种实现，执行前按当前源码再核对（AppLayout 仍在演进，见 README）。
 *
 * 运行（建议从 tests/e2e 目录；Node 使用 DSH 运行时 node）：
 *   node fullchain_auth_flow.mjs
 * 可选环境变量：
 *   HC_FRONTEND        前端地址，默认 http://127.0.0.1:5173
 *   HC_EVIDENCE_DIR    证据目录覆盖（默认 docs/evidence/full-chain-20261227/team/phase-d-auth）
 *   EDGE_PATH          Edge/Chrome 可执行文件路径
 *   HC_HEADED=1        有头模式（调试用，默认无头）
 *
 * 覆盖：
 *   - 认证/会话：三角色登录、退出（账户菜单/旧版退出）、账户菜单“切换账号”→ /login?switched=1、
 *     401（匿名/会话失效/旧口令/停用/改密后旧会话 SESSION_REVOKED）、登录回跳（合法/角色不匹配/开放重定向防护）、
 *     角色越权 403（前端 /forbidden + 后端 API）。
 *   - 个人中心 /account：显示名（空/超长/后端 422/成功/trim/顶栏同步/持久化/恢复）、
 *     密码（必填/长度/两次一致/当前密码错误/新旧相同/成功 204 → 登出 → 旧密码失效 → 新密码登录 → 恢复初始口令）；
 *     改密前建立第二会话，验证改密后旧会话下一次请求 401 SESSION_REVOKED 并回登录页。
 *   - 通知：顶栏铃铛未读数/红点、公告弹层、公告详情（打开不自动已读）、详情标记已读、焦点回铃铛、
 *     通知中心列表/未读筛选/全部已读/清除筛选、单条与全部已读幂等、初始未读状态恢复。
 *   - 导入导出：账号 CSV 导入 preview（不写库）→ confirm（创建有效行、跳过无效行）→ 新账号可登录；
 *     国标样例导出弹窗（样例口径/告警）→ 真实下载事件、文件名、BOM、表头、行数、内容一致性。
 *   - 数据副作用控制：临时账号由本次导入创建（随机登录名），结束时恢复显示名/口令并停用（无删除接口，停用账号为残留）；
 *     通知已读状态按初始未读集合精确恢复；不新建批次/成绩/通知；审计日志为追加式预期残留。
 *
 * 不覆盖/边界：
 *   - 多标签页焦点重校验（useSessionRevalidation 的 focus/visibility 分支）由 Vitest 覆盖；
 *     本脚本覆盖 401 会话失效回跳、改密后旧会话失效与“切换账号”；
 *   - 停用账号对“已登录旧会话”的失效由 AccountStatusFilter 实现并有后端 AccountIntegrationTest 覆盖；
 *     本脚本验证停用后的登录拒绝（T-23）与改密后的旧会话失效（T-10B）；
 *   - 浏览器打印、分析页 CSV/PNG 下载、报表下载归 D2/FR-06 范围，不在本组重复；
 *   - 真实模型/外部高德/真实学生数据/密钥均不使用；账号与成绩均为演示库虚构数据。
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const BASE = (process.env.HC_FRONTEND || 'http://127.0.0.1:5173').replace(/\/+$/, '')
const EVIDENCE_DIR = process.env.HC_EVIDENCE_DIR
  ? path.resolve(process.env.HC_EVIDENCE_DIR)
  : path.join(ROOT, 'docs/evidence/full-chain-20261227/team/phase-d-auth')
const SHOT_DIR = path.join(EVIDENCE_DIR, 'screenshots')
const DOWNLOAD_DIR = path.join(EVIDENCE_DIR, 'downloads')
const RUN_ID = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)
const STARTED_AT = new Date().toISOString()
const HEADLESS = process.env.HC_HEADED !== '1'
const VIEWPORT = { width: 1440, height: 900 }

// 演示库公开的虚构口令（README/种子脚本）；临时账号口令仅用于本脚本创建的丢弃账号。
const DEMO_PASSWORD = 'Demo@1234'
const TEMP_LOGIN = ('e2e_d1_' + Date.now().toString(36)).slice(0, 28)
const TEMP_NAME = 'D1认证临时账号'
const TEMP_INITIAL_PASSWORD = 'Import@1234'
const TEMP_NEW_PASSWORD = 'NewPass!2026'
const ROLE_ADMIN = '管理员'
const ROLE_TEACHER = '教师'
const ROLE_STUDENT = '学生'

fs.mkdirSync(SHOT_DIR, { recursive: true })
fs.mkdirSync(DOWNLOAD_DIR, { recursive: true })

// ---------------------------------------------------------------------------
// 日志 / 断言 / 结果
// ---------------------------------------------------------------------------
const checks = []
const logLines = []
const screenshots = []
const downloads = []
let phase = 'init'
let currentPage = null

function log(message) {
  const line = `[${new Date().toISOString().slice(11, 19)}] ${message}`
  console.log(line)
  logLines.push(line)
  try {
    fs.writeFileSync(path.join(EVIDENCE_DIR, `run-${RUN_ID}.log`), logLines.join('\n') + '\n')
  } catch {
    // 日志落盘失败不阻断执行，最终结果仍会写入 result JSON
  }
}

function ok(condition, message) {
  if (!condition) throw new Error(message)
}

function eq(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label}：期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}`)
  }
}

function includes(haystack, needle, label) {
  const text = String(haystack ?? '')
  if (!text.includes(needle)) {
    throw new Error(`${label}：期望包含「${needle}」，实际「${text.replace(/\s+/g, ' ').slice(0, 240)}」`)
  }
}

function recordCheck(id, name, status, detail, durationMs = 0) {
  const rec = { id, name, status, detail: detail ?? '', durationMs }
  checks.push(rec)
  log(`${status} ${id} ${name}${detail ? ` — ${detail}` : ''}`)
}

async function check(id, name, fn) {
  const started = Date.now()
  phase = id
  try {
    const detail = await fn()
    const text = typeof detail === 'string' ? detail : detail ? JSON.stringify(detail) : ''
    recordCheck(id, name, 'PASS', text, Date.now() - started)
    return true
  } catch (error) {
    const message = error?.message || String(error)
    recordCheck(id, name, 'FAIL', message, Date.now() - started)
    if (currentPage && !currentPage.isClosed()) {
      try {
        const failShot = path.join(SHOT_DIR, `fail-${id}-${Date.now()}.png`)
        await currentPage.screenshot({ path: failShot, fullPage: false })
        screenshots.push(path.relative(ROOT, failShot).replace(/\\/g, '/'))
      } catch {
        // 失败截图失败不覆盖原始错误
      }
    }
    return false
  }
}

function skip(id, name, reason) {
  phase = id
  recordCheck(id, name, 'SKIP', reason)
}

async function skipRange(ids, names, reason) {
  for (const id of ids) {
    skip(id, names[id] || id, reason)
  }
}

// ---------------------------------------------------------------------------
// 诊断：console/page error 与写请求跟踪
// ---------------------------------------------------------------------------
const pageErrors = []
const unexpectedConsoleErrors = []
const expectedConsoleErrors = []
const mutations = []

// 预期内的网络失败：401（匿名/会话失效/错误口令/停用）、403（越权/CSRF 重试前）、422（字段/业务校验）。
// 浏览器会把这些响应记为 console error，脚本在确认对应状态码与业务提示后仍视为预期；其他 error 一律失败。
const EXPECTED_CONSOLE_STATUS = /Failed to load resource: the server responded with a status of (400|401|403|422)\b/

function attachDiagnostics(page, label) {
  page.setDefaultTimeout(15000)
  page.on('pageerror', (error) => {
    const message = String(error?.message || error).slice(0, 500)
    pageErrors.push({ label, phase, message })
    log(`PAGEERROR [${label}] ${message}`)
  })
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const text = msg.text().slice(0, 500)
    const item = { label, phase, text }
    if (EXPECTED_CONSOLE_STATUS.test(text)) expectedConsoleErrors.push(item)
    else {
      unexpectedConsoleErrors.push(item)
      log(`UNEXPECTED-CONSOLE [${label}] ${text}`)
    }
  })
  page.on('request', (request) => {
    const method = request.method()
    if (method === 'GET') return
    try {
      const url = new URL(request.url())
      mutations.push({ label, phase, method, path: url.pathname, search: url.search, at: Date.now() })
    } catch {
      // 忽略非 HTTP URL
    }
  })
}

function mutationCount({ label = null, method = null, path: apiPath = null } = {}) {
  return mutations.filter(
    (m) => (!label || m.label === label) && (!method || m.method === method) && (!apiPath || m.path === apiPath),
  ).length
}

// ---------------------------------------------------------------------------
// 通用工具
// ---------------------------------------------------------------------------
function matchApi(method, apiPath, query = {}) {
  return (response) => {
    if (response.request().method() !== method) return false
    let url
    try {
      url = new URL(response.url())
    } catch {
      return false
    }
    if (url.pathname !== `/api/v1${apiPath}`) return false
    for (const [key, value] of Object.entries(query)) {
      if (value === null) {
        if (url.searchParams.has(key)) return false
      } else if (url.searchParams.get(key) !== String(value)) {
        return false
      }
    }
    return true
  }
}

async function withResponse(page, predicate, action, timeout = 15000) {
  const [response] = await Promise.all([page.waitForResponse(predicate, { timeout }), action()])
  return response
}

async function apiCall(page, method, apiPath, body) {
  return await page.evaluate(
    async ({ method: m, apiPath: p, body: b }) => {
      if (!document.querySelector('.topbar') && location.pathname === 'about:blank') {
        return { status: 0, body: null, text: 'about:blank' }
      }
      let token = ''
      if (m !== 'GET') {
        const csrfRes = await fetch('/api/v1/auth/csrf', {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        })
        const csrfJson = await csrfRes.json().catch(() => ({}))
        token = csrfJson.token || ''
      }
      const headers = { Accept: 'application/json' }
      if (token) headers['X-XSRF-TOKEN'] = token
      if (b !== undefined && b !== null) headers['Content-Type'] = 'application/json'
      const res = await fetch('/api/v1' + p, {
        method: m,
        credentials: 'include',
        headers,
        body: b === undefined || b === null ? undefined : JSON.stringify(b),
      })
      const text = await res.text()
      let json = null
      try {
        json = text ? JSON.parse(text) : null
      } catch {
        json = null
      }
      return { status: res.status, body: json, text: text.slice(0, 800) }
    },
    { method, apiPath, body },
  )
}

async function shot(page, name) {
  try {
    await page.waitForTimeout(160)
    const file = path.join(SHOT_DIR, `${name}.png`)
    await page.screenshot({ path: file, fullPage: false })
    const rel = path.relative(ROOT, file).replace(/\\/g, '/')
    screenshots.push(rel)
    return rel
  } catch (error) {
    log(`截图失败 ${name}: ${error?.message || error}`)
    return null
  }
}

async function waitText(page, text, timeout = 7000) {
  await page.waitForFunction((t) => document.body.innerText.includes(t), text, { timeout })
}

async function waitToast(page, text, timeout = 6000) {
  const toast = page.locator('.el-message:visible', { hasText: text }).first()
  await toast.waitFor({ state: 'visible', timeout })
  return (await toast.innerText()).replace(/\s+/g, ' ').trim()
}

async function waitForPath(page, pathname, timeout = 15000) {
  try {
    await page.waitForURL((url) => url.pathname === pathname, { timeout })
  } catch {
    throw new Error(`未跳转到 ${pathname}，当前 URL=${page.url()}`)
  }
}

function redirectParam(page) {
  return new URL(page.url()).searchParams.get('redirect')
}

async function topbarInfo(page) {
  // 兼容两种顶栏实现：新版权限菜单（button.topbar__account-trigger + #account-menu）
  // 与旧版直接链接（a.topbar__user）＋独立退出按钮；执行前会按当前源码再核对。
  return await page.evaluate(() => {
    const trigger = document.querySelector('button.topbar__account-trigger')
    const link = trigger || document.querySelector('a.topbar__user')
    const bell = document.querySelector('.topbar__bell')
    return {
      entry: trigger ? 'menu' : link ? 'link' : 'none',
      login: link?.querySelector('.topbar__user-text small')?.textContent?.trim() || '',
      displayName: link?.querySelector('.topbar__user-text strong')?.textContent?.trim() || '',
      href: link?.getAttribute('href') || '',
      linkAria: link?.getAttribute('aria-label') || '',
      active: !!link && link.classList.contains('topbar__user--active'),
      bellLabel: bell?.getAttribute('aria-label') || '',
      bellDot: !!document.querySelector('.topbar__bell-dot'),
    }
  })
}

/**
 * 打开顶栏账户菜单（新版 UI）；旧版无菜单时返回 false。
 * 菜单结构：button[role=menuitem] 个人中心 / 切换账号 / 退出登录(topbar__logout)。
 */
async function openAccountMenu(page) {
  const trigger = page.locator('button.topbar__account-trigger').first()
  if ((await trigger.count()) === 0) return false
  if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click()
  const menu = page.locator('#account-menu, .account-menu').first()
  await menu.waitFor({ state: 'visible', timeout: 6000 })
  return true
}

/**
 * 通过顶栏入口进入 /account：新版走账户菜单“个人中心”，旧版点击 a.topbar__user。
 * 返回 entry（menu/link）与菜单文本（若为菜单）。
 */
async function openAccountCenterUI(page) {
  let menuText = ''
  let entry = 'link'
  if (await openAccountMenu(page)) {
    entry = 'menu'
    const menu = page.locator('#account-menu, .account-menu').first()
    menuText = (await menu.innerText()).replace(/\s+/g, ' ').trim()
    const item = menu.locator('button[role="menuitem"]', { hasText: '个人中心' }).first()
    await item.waitFor({ state: 'visible', timeout: 5000 })
    await item.click()
  } else {
    await page.locator('a.topbar__user').first().click()
  }
  await waitForPath(page, '/account')
  await page.locator('.account-meta').waitFor({ state: 'visible', timeout: 8000 })
  return { entry, menuText }
}

/**
 * 账户菜单“切换账号”：确认后 DELETE /sessions/current → /login?switched=1。
 * 旧版无该入口时返回 { supported: false }。
 */
async function switchAccountUI(page) {
  if (!(await openAccountMenu(page))) return { supported: false }
  const menu = page.locator('#account-menu, .account-menu').first()
  const menuText = (await menu.innerText()).replace(/\s+/g, ' ').trim()
  includes(menuText, '个人中心', '账户菜单项')
  includes(menuText, '切换账号', '账户菜单项')
  includes(menuText, '退出登录', '账户菜单项')
  await menu.locator('button[role="menuitem"]', { hasText: '切换账号' }).first().click()
  const box = page.locator('.el-message-box:visible').first()
  await box.waitFor({ state: 'visible', timeout: 6000 })
  const boxText = (await box.innerText()).replace(/\s+/g, ' ').trim()
  includes(boxText, '切换账号', '切换账号确认框')
  includes(boxText, '重新登录其他账号', '切换账号确认框说明')
  const response = await withResponse(
    page,
    matchApi('DELETE', '/sessions/current'),
    () => box.locator('.el-message-box__btns button', { hasText: '切换账号' }).first().click(),
  )
  await page.waitForURL((url) => url.pathname === '/login', { timeout: 15000 })
  await page.locator('.login-submit').waitFor({ state: 'visible', timeout: 6000 })
  return { supported: true, status: response.status(), url: page.url() }
}

async function waitTopbarName(page, expected, timeout = 8000) {
  await page.waitForFunction(
    (name) =>
      document.querySelector('.topbar__user .topbar__user-text strong')?.textContent?.trim() === name,
    expected,
    { timeout },
  )
}

async function waitBell(page, expectedUnread, timeout = 10000) {
  await page.waitForFunction(
    (unread) => {
      const bell = document.querySelector('.topbar__bell')
      if (!bell) return false
      const label = bell.getAttribute('aria-label') || ''
      const dot = !!document.querySelector('.topbar__bell-dot')
      if (unread > 0) return label.includes(`${unread} 条未读`) && dot
      return label === '打开公告' && !dot
    },
    expectedUnread,
    { timeout },
  )
}

async function getUnread(page) {
  const response = await apiCall(page, 'GET', '/notifications/unread-count')
  eq(response.status, 200, 'GET /notifications/unread-count 状态码')
  ok(typeof response.body?.unreadCount === 'number', 'unread-count 响应应包含数字 unreadCount')
  return response.body.unreadCount
}

async function collectUnreadIds(page) {
  const ids = []
  const seen = new Set()
  for (let pageNo = 1; pageNo <= 20; pageNo += 1) {
    const response = await apiCall(
      page,
      'GET',
      `/notifications?page=${pageNo}&size=50&unreadOnly=true`,
    )
    eq(response.status, 200, `未读通知第 ${pageNo} 页状态码`)
    const items = response.body?.items || []
    for (const item of items) {
      if (!seen.has(item.id)) {
        seen.add(item.id)
        ids.push(item.id)
      }
    }
    const total = response.body?.total ?? 0
    if (items.length < 50 || pageNo * 50 >= total) break
  }
  return ids
}

async function fillAndSubmitLogin(page, loginName, password) {
  await page.locator('input[autocomplete="username"]').waitFor({ state: 'visible' })
  await page.locator('input[autocomplete="username"]').fill(loginName)
  await page.locator('input[autocomplete="current-password"]').fill(password)
  const [response] = await Promise.all([
    page.waitForResponse(matchApi('POST', '/sessions'), { timeout: 15000 }),
    page.locator('.login-submit').click(),
  ])
  let body = null
  try {
    body = await response.json()
  } catch {
    body = null
  }
  return { status: response.status(), body }
}

async function loginUI(page, loginName, password, { navigate = true, expectedPath = null } = {}) {
  if (navigate) {
    await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' })
  }
  await page.locator('.login-submit').waitFor({ state: 'visible' })
  const result = await fillAndSubmitLogin(page, loginName, password)
  if (result.status !== 200) {
    throw new Error(
      `登录 ${loginName} 失败：HTTP ${result.status} ${result.body?.code || ''} ${result.body?.message || ''}`.trim(),
    )
  }
  await page.waitForURL((url) => url.pathname !== '/login', { timeout: 15000 })
  if (expectedPath) await waitForPath(page, expectedPath)
  await page.locator('.topbar').waitFor({ state: 'visible', timeout: 10000 })
  return result
}

async function expectLoginFailure(page, loginName, password, { expectedCode, alertText, navigate = false } = {}) {
  if (navigate) await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' })
  const result = await fillAndSubmitLogin(page, loginName, password)
  eq(result.status, 401, '登录失败状态码')
  if (expectedCode) eq(result.body?.code, expectedCode, '登录失败错误码')
  await page.locator('.login-alert').waitFor({ state: 'visible', timeout: 6000 })
  const alert = (await page.locator('.login-alert').innerText()).replace(/\s+/g, ' ').trim()
  if (alertText) includes(alert, alertText, '登录失败提示')
  eq(new URL(page.url()).pathname, '/login', '登录失败后应停留登录页')
  return { result, alert }
}

async function logoutUI(page) {
  // 新版：先打开账户菜单，再点菜单中的“退出登录”(.topbar__logout)；旧版：直接点顶栏退出按钮。
  const hasMenu = await openAccountMenu(page)
  const logoutButton = hasMenu
    ? page.locator('#account-menu .topbar__logout, .account-menu .topbar__logout').first()
    : page.locator('.topbar__logout').first()
  await logoutButton.waitFor({ state: 'visible', timeout: 6000 })
  await logoutButton.click()
  const box = page.locator('.el-message-box:visible').first()
  await box.waitFor({ state: 'visible', timeout: 6000 })
  const boxText = (await box.innerText()).replace(/\s+/g, ' ').trim()
  includes(boxText, '退出登录', '退出确认框标题/操作')
  includes(boxText, '退出后需重新登录', '退出确认框说明')
  const response = await withResponse(
    page,
    matchApi('DELETE', '/sessions/current'),
    () => box.locator('.el-message-box__btns button', { hasText: '退出登录' }).first().click(),
  )
  await page.waitForURL((url) => url.pathname === '/login', { timeout: 15000 })
  await page.locator('.login-submit').waitFor({ state: 'visible', timeout: 6000 })
  return response.status()
}

async function expectMe401(page, label) {
  const response = await apiCall(page, 'GET', '/me')
  eq(response.status, 401, `${label}：/me 状态码`)
  eq(response.body?.code, 'UNAUTHORIZED', `${label}：/me 错误码`)
}

async function accountMeta(page) {
  return await page.evaluate(() => {
    const meta = document.querySelector('.account-meta')
    const h1 = document.querySelector('h1')
    const nameInput = document.querySelector('input[autocomplete="name"]')
    const news = document.querySelectorAll('input[autocomplete="new-password"]')
    return {
      h1: h1?.textContent?.trim() || '',
      meta: (meta?.innerText || '').replace(/\s+/g, ' ').trim(),
      nameValue: nameInput ? nameInput.value : null,
      hasCurrent: !!document.querySelector('input[autocomplete="current-password"]'),
      newCount: news.length,
      hint: (document.querySelector('.account-hint')?.innerText || '').replace(/\s+/g, ' ').trim(),
      active: !!document.querySelector(
        'a.topbar__user.topbar__user--active, button.topbar__user.topbar__user--active',
      ),
    }
  })
}

async function fillPasswords(page, { current, next, confirm }) {
  await page.locator('input[autocomplete="current-password"]').fill(current)
  const nextInputs = page.locator('input[autocomplete="new-password"]')
  await nextInputs.nth(0).fill(next)
  await nextInputs.nth(1).fill(confirm)
}

async function openNotificationCenter(page) {
  const response = await withResponse(
    page,
    matchApi('GET', '/notifications', { page: 1, size: 10, unreadOnly: null }),
    () => page.goto(BASE + '/notifications', { waitUntil: 'domcontentloaded' }),
  )
  await page.waitForFunction(
    () =>
      !!document.querySelector('.list-card') ||
      !!document.querySelector('.state-panel--empty') ||
      !!document.querySelector('.state-panel--error'),
    null,
    { timeout: 10000 },
  )
  return { status: response.status(), body: await response.json().catch(() => null) }
}

/**
 * 通知中心“标记未读”：当需要制造 1 条未读以验证未读筛选/全部已读时使用。
 * preferTitles 优先选择初始未读、刚刚被标记已读的行（避免改变初始已读行的 read_at）。
 */
async function markOneUnreadInCenter(page, preferTitles = []) {
  let button = null
  for (const title of preferTitles) {
    if (!title) continue
    const row = page.locator('.notice-list li.notice-row').filter({ hasText: title }).first()
    if ((await row.count()) > 0 && (await row.locator('.notice__unread-action').count()) > 0) {
      button = row.locator('.notice__unread-action').first()
      break
    }
  }
  if (!button) button = page.locator('.notice__unread-action').first()
  ok((await button.count()) > 0, '全部已读时列表应存在“标记未读”按钮')
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === 'POST' &&
        /^\/api\/v1\/notifications\/\d+\/unread$/.test(new URL(res.url()).pathname),
      { timeout: 10000 },
    ),
    button.click(),
  ])
  eq(response.status(), 200, '标记未读状态码')
  await page.waitForFunction(
    () => document.body.innerText.includes('未读 1 条（全部通知）'),
    null,
    { timeout: 8000 },
  )
  return await getUnread(page)
}

/**
 * 把当前账号的通知未读集合精确恢复为初始集合：
 * - 当前未读但初始已读的 → 标记已读；
 * - 初始未读但当前已读的 → 标记未读；
 * 不新增/删除通知，不改变 read_at 以外字段。
 */
async function restoreNotificationState(page) {
  const initialIds = state.notif.initialUnreadIds
  const initialSet = new Set(initialIds)
  const currentIds = await collectUnreadIds(page)
  for (const id of currentIds) {
    if (!initialSet.has(id)) {
      const readResp = await apiCall(page, 'POST', `/notifications/${id}/read`)
      eq(readResp.status, 200, `恢复时标记通知 ${id} 已读状态码`)
    }
  }
  const currentSet = new Set(currentIds)
  for (const id of initialIds) {
    if (!currentSet.has(id)) {
      const unreadResp = await apiCall(page, 'POST', `/notifications/${id}/unread`)
      eq(unreadResp.status, 200, `恢复通知 ${id} 未读状态码`)
      eq(unreadResp.body?.read, false, `恢复通知 ${id} 未读 read`)
    }
  }
  const afterIds = await collectUnreadIds(page)
  const afterSet = new Set(afterIds)
  const exact =
    afterIds.length === initialIds.length && initialIds.every((id) => afterSet.has(id))
  const unreadNow = await getUnread(page)
  if (exact) state.notif.restored = true
  return { afterIds, exact, unreadNow }
}

// ---------------------------------------------------------------------------
// 证据保护：对比 docs/evidence 非 team/ 区域前后快照（确认旧证据未被覆盖）
// ---------------------------------------------------------------------------
function snapshotProtectedEvidence() {
  const evidenceRoot = path.join(ROOT, 'docs/evidence')
  const teamRoot = path.join(ROOT, 'docs/evidence/full-chain-20261227/team')
  // 本次运行自身的输出目录不计入“受保护旧证据”（支持 HC_EVIDENCE_DIR 指向 docs/evidence 下任意路径）。
  const ownOutRoot = path.resolve(EVIDENCE_DIR)
  // 当前全链路/UI 审计/A17 是并行会话仍可能写入的区域，不属于本轮 D 要保护的“历史审计证据”；
  // 受保护的是旧 aud-e2e/aud03-local/analytics/fr06 等已归档证据（以及根目录历史截图）。
  const parallelWriteRoots = [
    path.join(evidenceRoot, 'full-chain-20261227'),
    path.join(evidenceRoot, 'ui-audit'),
    path.join(evidenceRoot, 'a17'),
  ]
  const isParallelWrite = (abs) => parallelWriteRoots.some((root) => abs === root || abs.startsWith(root + path.sep))
  const out = {}
  if (!fs.existsSync(evidenceRoot)) return out
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name)
      if (abs === teamRoot || abs === ownOutRoot || abs.startsWith(ownOutRoot + path.sep) || isParallelWrite(abs)) continue
      if (entry.isDirectory()) {
        walk(abs)
      } else if (entry.isFile()) {
        const stat = fs.statSync(abs)
        out[path.relative(ROOT, abs).replace(/\\/g, '/')] = `${stat.size}:${Math.round(stat.mtimeMs)}`
      }
    }
  }
  walk(evidenceRoot)
  return out
}

function diffSnapshots(before, after) {
  const changed = []
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  for (const key of keys) {
    if (before[key] !== after[key]) changed.push(key)
  }
  return changed.sort()
}

// ---------------------------------------------------------------------------
// 运行时状态
// ---------------------------------------------------------------------------
const state = {
  preflightOk: false,
  tempLogin: TEMP_LOGIN,
  tempUserId: null,
  tempCreated: false,
  cleanupResult: null,
  cleanupDone: false,
  export: { fileName: null, downloadSaved: null, warnings: [], rowCount: null, batchId: null },
  student: null,
  notif: {
    captured: false,
    restored: false,
    initialUnreadIds: [],
    initialUnread: 0,
    initialTotal: 0,
    sampleReadId: null,
  },
  protectedSnapshotBefore: null,
  protectedSnapshotAfter: null,
  anon: {},
  admin: {},
  temp: {},
  teacher: {},
  studentInfo: {},
  notes: [],
}

// ---------------------------------------------------------------------------
// 阶段 0：匿名访问、401、登录页本地校验
// ---------------------------------------------------------------------------
async function runAnonymousPhase() {
  log('=== 阶段 A：匿名访问 / 401 / 登录页校验 ===')
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'zh-CN', acceptDownloads: true })
  const page = await context.newPage()
  attachDiagnostics(page, 'anon')
  currentPage = page

  await check('A-01', '匿名访问受保护页面 → /login?redirect=<目标>', async () => {
    await page.goto(BASE + '/student/history', { waitUntil: 'domcontentloaded' })
    await waitForPath(page, '/login')
    eq(redirectParam(page), '/student/history', 'redirect 参数')
    await page.locator('.login-submit').waitFor({ state: 'visible' })
    const demoCards = await page.locator('.account').count()
    state.anon.demoCards = demoCards
    await shot(page, 'login-redirect')
    return `redirect=/student/history；演示账号卡片 ${demoCards} 个`
  })

  await check('A-02', '匿名 API 401：/me、/notifications、/admin/users', async () => {
    for (const apiPath of ['/me', '/notifications', '/admin/users']) {
      const response = await apiCall(page, 'GET', apiPath)
      eq(response.status, 401, `匿名 GET ${apiPath} 状态码`)
      eq(response.body?.code, 'UNAUTHORIZED', `匿名 GET ${apiPath} 错误码`)
    }
    return '三个受保护接口均返回 401 UNAUTHORIZED'
  })

  await check('A-03', '登录表单空值/短值本地校验，不发起 POST /sessions', async () => {
    const sessionsBefore = mutationCount({ label: 'anon', method: 'POST', path: '/api/v1/sessions' })
    await page.locator('.login-submit').click()
    await waitText(page, '请检查账号与密码填写')
    let alert = (await page.locator('.login-alert').innerText()).replace(/\s+/g, ' ').trim()
    includes(alert, '请输入账号', '空表单提示')
    includes(alert, '请输入密码', '空表单提示')
    eq(
      mutationCount({ label: 'anon', method: 'POST', path: '/api/v1/sessions' }),
      sessionsBefore,
      '空表单不应发起登录请求',
    )

    await page.locator('input[autocomplete="username"]').fill('ab')
    await page.locator('input[autocomplete="current-password"]').fill('1234567')
    await page.locator('.login-submit').click()
    await waitText(page, '账号长度为 3 至 50 个字符')
    alert = (await page.locator('.login-alert').innerText()).replace(/\s+/g, ' ').trim()
    includes(alert, '密码长度为 8 至 72 位', '短密码提示')
    eq(
      mutationCount({ label: 'anon', method: 'POST', path: '/api/v1/sessions' }),
      sessionsBefore,
      '短值不应发起登录请求',
    )
    await shot(page, 'login-validation')
    return '空值/短值均本地拦截，未发 POST /sessions'
  })

  await check('A-04', '错误口令登录：401 INVALID_CREDENTIALS 并展示提示', async () => {
    await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' })
    const { result, alert } = await expectLoginFailure(page, 'student_a', 'WrongPass!123', {
      expectedCode: 'INVALID_CREDENTIALS',
      alertText: '账号或密码错误',
    })
    await shot(page, 'login-invalid-credentials')
    return `${result.status} ${result.body?.code}；提示「${alert.slice(0, 40)}」`
  })

  await context.close().catch(() => {})
}

// ---------------------------------------------------------------------------
// 阶段 P：管理员登录 + 当前 jar/前端预检（只读，不写库）
// ---------------------------------------------------------------------------
async function runAdminPreflight(admin) {
  log('=== 阶段 P：管理员登录与当前 jar/前端预检 ===')
  const p1 = await check('P-01', '管理员登录进入 /admin；顶栏显示名/登录名/账户入口与 /me 一致', async () => {
    await loginUI(admin, 'admin', DEMO_PASSWORD, { expectedPath: '/admin' })
    const me = await apiCall(admin, 'GET', '/me')
    eq(me.status, 200, 'GET /me 状态码')
    eq(me.body?.login, 'admin', '/me 登录名')
    eq(me.body?.role, 'ADMIN', '/me 角色')
    const topbar = await topbarInfo(admin)
    eq(topbar.login, 'admin', '顶栏登录名')
    eq(topbar.displayName, me.body.displayName, '顶栏显示名')
    if (topbar.entry === 'menu') {
      includes(topbar.linkAria, '账户菜单', '顶栏账户菜单 aria-label')
    } else {
      eq(topbar.entry, 'link', '顶栏账户入口形式')
      eq(topbar.href, '/account', '顶栏个人中心链接')
      eq(topbar.linkAria, '个人中心', '顶栏个人中心 aria-label')
    }
    await shot(admin, 'admin-home')
    return `admin / ${me.body.displayName}；顶栏入口=${topbar.entry}`
  })

  const p2 = await check('P-02', '后端为当前代码：/me/profile、/me/password、通知分页新契约可用', async () => {
    const profile = await apiCall(admin, 'PATCH', '/me/profile', { displayName: '' })
    ok(
      profile.status === 422,
      `PATCH /me/profile 空显示名应返回 422；实际 ${profile.status}（若为 404/405，说明 18080 仍是旧 jar，需 C2 用当前代码重启）`,
    )
    eq(profile.body?.code, 'VALIDATION_ERROR', 'PATCH /me/profile 错误码')
    ok(
      Array.isArray(profile.body?.fieldErrors) &&
        profile.body.fieldErrors.some((item) => item.field === 'displayName' && item.message.includes('不能为空')),
      'PATCH /me/profile 应返回 displayName 字段错误',
    )

    const password = await apiCall(admin, 'PUT', '/me/password', {})
    ok(
      password.status === 422,
      `PUT /me/password 缺失字段应返回 422；实际 ${password.status}（若为 404/405，说明 18080 仍是旧 jar）`,
    )
    eq(password.body?.code, 'VALIDATION_ERROR', 'PUT /me/password 错误码')

    const notifications = await apiCall(admin, 'GET', '/notifications?page=1&size=1')
    eq(notifications.status, 200, 'GET /notifications 分页状态码')
    eq(notifications.body?.page, 1, '通知分页 page')
    eq(notifications.body?.size, 1, '通知分页 size')
    ok(typeof notifications.body?.unreadCount === 'number', '通知响应应含 unreadCount')
    ok(typeof notifications.body?.total === 'number', '通知响应应含 total')
    ok(Array.isArray(notifications.body?.items), '通知响应应含 items')
    return `PATCH/PUT 校验 422；通知分页 page/size 字段存在；当前通知 total=${notifications.body.total} unread=${notifications.body.unreadCount}`
  })

  const p3 = await check('P-03', '前端为当前源码：账户入口/个人中心页面与公告弹层可用', async () => {
    const entered = await openAccountCenterUI(admin)
    if (entered.entry === 'menu') {
      includes(entered.menuText, '个人中心', '账户菜单项')
      includes(entered.menuText, '切换账号', '账户菜单项')
      includes(entered.menuText, '退出登录', '账户菜单项')
    }
    const meta = await accountMeta(admin)
    eq(meta.h1, '个人中心', '个人中心标题')
    includes(meta.meta, 'admin', '账号信息登录名')
    includes(meta.meta, ROLE_ADMIN, '账号信息角色')
    includes(meta.meta, '不可自行修改', '账号信息说明')
    ok(meta.hasCurrent && meta.newCount === 2, '个人中心应包含当前密码与两个新密码输入框')
    const me = await apiCall(admin, 'GET', '/me')
    eq(meta.nameValue, me.body?.displayName, '显示名输入框回填')
    const topbar = await topbarInfo(admin)
    ok(topbar.active, '位于 /account 时顶栏个人中心入口应高亮')
    await shot(admin, 'admin-account')

    const listResp = await withResponse(
      admin,
      matchApi('GET', '/notifications', { page: 1, size: 10, unreadOnly: null }),
      () => admin.goto(BASE + '/notifications', { waitUntil: 'domcontentloaded' }),
    )
    eq(listResp.status(), 200, '管理员通知中心列表状态码')
    await admin.waitForFunction(
      () =>
        !!document.querySelector('.list-card') ||
        !!document.querySelector('.state-panel--empty') ||
        !!document.querySelector('.state-panel--error'),
      null,
      { timeout: 8000 },
    )
    const panelResp = await withResponse(
      admin,
      matchApi('GET', '/notifications', { limit: 50 }),
      () => admin.locator('.topbar__bell').click(),
    )
    eq(panelResp.status(), 200, '公告弹层列表状态码')
    const panel = admin.locator('.notice-panel-dialog:visible').first()
    await panel.waitFor({ state: 'visible', timeout: 8000 })
    includes((await panel.innerText()).replace(/\s+/g, ' '), '公告', '公告弹层标题')
    includes(await panel.innerText(), '查看全部通知', '公告弹层底部入口')
    await shot(admin, 'admin-notification-panel')
    await panel.locator('.notice-head button[aria-label="关闭公告"]').click()
    await admin.locator('.notice-panel-dialog:visible').waitFor({ state: 'hidden', timeout: 6000 })
    return '/account 页面与公告弹层均为当前实现'
  })

  state.preflightOk = p1 && p2 && p3
  if (!state.preflightOk) {
    log('预检未通过：中止所有写操作（不创建临时账号、不导入、不改密、不改通知状态）')
  }
}

// ---------------------------------------------------------------------------
// 阶段 M：管理员账号 CSV 导入与国标样例导出（含真实下载）
// ---------------------------------------------------------------------------
async function runAdminImportExport(admin) {
  log('=== 阶段 M：账号 CSV 导入 / 国标样例导出与下载 ===')

  const csv = [
    '登录名,姓名,角色,密码,性别,年级',
    `${TEMP_LOGIN},${TEMP_NAME},STUDENT,${TEMP_INITIAL_PASSWORD},FEMALE,UG2`,
    'e2e bad!,非法登录名,STUDENT,Import@1234,MALE,UG1',
    'admin,已存在管理员,ADMIN,Import@1234,,',
    `${TEMP_LOGIN},文件内重复,STUDENT,Import@1234,FEMALE,UG2`,
  ].join('\n')

  await check('M-01', '账号 CSV 导入预检：只校验不写库，有效 1/无效 3 与行级错误正确', async () => {
    const listResp = await withResponse(
      admin,
      matchApi('GET', '/admin/users', { page: 1, size: 20 }),
      () => admin.goto(BASE + '/admin/users', { waitUntil: 'domcontentloaded' }),
    )
    eq(listResp.status(), 200, '账号列表状态码')
    await admin.locator('.table-shell').waitFor({ state: 'visible', timeout: 10000 })

    await admin.locator('button', { hasText: '批量导入' }).first().click()
    const dialog = admin.locator('.el-dialog:visible', { hasText: '批量导入账号（CSV）' }).first()
    await dialog.waitFor({ state: 'visible', timeout: 6000 })
    includes((await dialog.innerText()).replace(/\s+/g, ' '), '预检（不写库）', '导入对话框说明')

    await dialog.locator('textarea').first().fill(csv)
    const importPostBefore = mutationCount({
      label: 'admin',
      method: 'POST',
      path: '/api/v1/admin/users/import',
    })
    const previewResp = await withResponse(
      admin,
      matchApi('POST', '/admin/users/import/preview'),
      () => dialog.locator('button', { hasText: '预检（不写库）' }).first().click(),
    )
    eq(previewResp.status(), 200, '导入预检状态码')
    const preview = await previewResp.json()
    eq(preview.total, 4, '预检总行数')
    eq(preview.validCount, 1, '预检有效行数')
    eq(preview.invalidCount, 3, '预检无效行数')
    ok(Array.isArray(preview.rows) && preview.rows.length === 4, '预检应返回 4 行明细')
    ok(!JSON.stringify(preview).includes(TEMP_INITIAL_PASSWORD), '预检响应不应回显密码')
    const rowByLogin = (login) => preview.rows.find((row) => row.login === login)
    ok(
      rowByLogin('e2e bad!')?.errors?.some((message) => message.includes('登录名')),
      '非法登录名应给出登录名错误',
    )
    ok(
      rowByLogin('admin')?.errors?.some((message) => message.includes('已存在')),
      '已存在账号 admin 应给出已存在错误',
    )
    ok(
      preview.rows.some(
        (row) => row.displayName === '文件内重复' && row.errors.some((message) => message.includes('文件内重复')),
      ),
      '文件内重复行应给出文件内重复错误',
    )

    await dialog.locator('.import-summary').waitFor({ state: 'visible', timeout: 6000 })
    const summary = (await dialog.locator('.import-summary').innerText()).replace(/\s+/g, ' ').trim()
    includes(summary, '共 4 行', '预检摘要总行数')
    includes(summary, '有效 1', '预检摘要有效数')
    includes(summary, '无效 3', '预检摘要无效数')
    const dialogText = (await dialog.innerText()).replace(/\s+/g, ' ')
    includes(dialogText, '登录名在文件内重复', '预检错误明细')
    includes(dialogText, '已存在', '预检错误明细')
    eq(
      await dialog.locator('.import-errors').count(),
      3,
      '预检错误列应有 3 行',
    )
    eq(
      mutationCount({ label: 'admin', method: 'POST', path: '/api/v1/admin/users/import' }),
      importPostBefore,
      '预检阶段不应调用正式导入接口',
    )

    // 预检不写库：账号查询仍为 0；再预检同一登录名仍为有效
    const usersAfterPreview = await apiCall(
      admin,
      'GET',
      `/admin/users?keyword=${encodeURIComponent(TEMP_LOGIN)}&page=1&size=20`,
    )
    eq(usersAfterPreview.status, 200, '预检查询账号状态码')
    eq(usersAfterPreview.body?.total, 0, '预检不应写库（临时账号不应已存在）')
    const secondPreview = await apiCall(admin, 'POST', '/admin/users/import/preview', {
      content: `${TEMP_LOGIN},再次预检,STUDENT,Import@1234,FEMALE,UG2`,
    })
    eq(secondPreview.status, 200, '再次预检状态码')
    eq(secondPreview.body?.validCount, 1, '再次预检仍应为有效（证明未写库）')

    await shot(admin, 'admin-import-preview')
    state.admin.previewCsv = csv
    return '4 行：有效 1、无效 3；预检后库中仍无该账号'
  })

  await check('M-02', '账号 CSV 导入确认：创建 1 个、跳过 3 行；新账号出现在列表且信息正确', async () => {
    const dialog = admin.locator('.el-dialog:visible', { hasText: '批量导入账号（CSV）' }).first()
    await dialog.waitFor({ state: 'visible', timeout: 6000 })
    const commitResp = await withResponse(
      admin,
      matchApi('POST', '/admin/users/import'),
      () => dialog.locator('button', { hasText: '导入有效行' }).first().click(),
    )
    eq(commitResp.status(), 200, '导入确认状态码')
    const commit = await commitResp.json()
    eq(commit.created, 1, '导入创建数量')
    eq(commit.skipped, 3, '导入跳过数量')
    ok(!JSON.stringify(commit).includes(TEMP_INITIAL_PASSWORD), '导入响应不应回显密码')
    await waitToast(admin, '批量导入完成：创建 1 个账号，跳过 3 行无效内容')
    await admin
      .locator('.el-dialog', { hasText: '批量导入账号（CSV）' })
      .waitFor({ state: 'hidden', timeout: 8000 })

    const searchResp = await withResponse(
      admin,
      matchApi('GET', '/admin/users', { keyword: TEMP_LOGIN }),
      () => admin.locator('input[placeholder="搜索姓名或账号"]').fill(TEMP_LOGIN),
    )
    eq(searchResp.status(), 200, '搜索临时账号状态码')
    const row = admin.locator('tbody tr', { hasText: TEMP_LOGIN }).first()
    await row.waitFor({ state: 'visible', timeout: 8000 })
    const rowText = (await row.innerText()).replace(/\s+/g, ' ')
    includes(rowText, TEMP_NAME, '新账号列表姓名')
    includes(rowText, ROLE_STUDENT, '新账号列表角色')
    includes(rowText, '已启用', '新账号列表状态')
    includes(rowText, '女', '新账号性别')
    includes(rowText, '大二', '新账号年级')

    const usersResp = await apiCall(
      admin,
      'GET',
      `/admin/users?keyword=${encodeURIComponent(TEMP_LOGIN)}&page=1&size=20`,
    )
    eq(usersResp.status, 200, '查询临时账号状态码')
    eq(usersResp.body?.total, 1, '临时账号数量')
    const user = usersResp.body.items[0]
    eq(user.login, TEMP_LOGIN, '临时账号登录名')
    eq(user.role, 'STUDENT', '临时账号角色')
    eq(user.enabled, true, '临时账号启用状态')
    eq(user.sex, 'FEMALE', '临时账号性别')
    eq(user.grade, 'UG2', '临时账号年级')
    eq(user.displayName, TEMP_NAME, '临时账号显示名')
    state.tempUserId = user.id
    state.tempCreated = true
    await shot(admin, 'admin-import-created')
    return `user id=${user.id} login=${TEMP_LOGIN}；响应未回显密码`
  })

  await check('M-03', '国标样例导出弹窗：DEMO 样例口径、告警、文件名/行数元数据正确', async () => {
    const [exemptionsResp, batchesResp] = await Promise.all([
      admin.waitForResponse(matchApi('GET', '/admin/exemptions'), { timeout: 15000 }),
      admin.waitForResponse(matchApi('GET', '/batches'), { timeout: 15000 }),
      admin.goto(BASE + '/admin/overview', { waitUntil: 'domcontentloaded' }),
    ])
    eq(exemptionsResp.status(), 200, '免测总览接口状态码')
    eq(batchesResp.status(), 200, '批次列表接口状态码')
    const batches = await batchesResp.json()
    ok(Array.isArray(batches), '批次列表响应应为数组')

    const batchCard = admin.locator('.hc-card', { hasText: '批次列表（只读）' }).first()
    await batchCard.locator('tbody tr').first().waitFor({ state: 'visible', timeout: 10000 })
    const rows = batchCard.locator('tbody tr')
    const rowCount = await rows.count()
    ok(rowCount > 0, '批次列表应有数据')
    let targetRow = null
    for (let index = 0; index < rowCount; index += 1) {
      const text = await rows.nth(index).innerText()
      if (text.includes('演示')) {
        targetRow = rows.nth(index)
        break
      }
    }
    if (!targetRow) targetRow = rows.first()

    const exportResp = await withResponse(
      admin,
      (response) =>
        response.request().method() === 'GET' &&
        /^\/api\/v1\/admin\/batches\/\d+\/national-export$/.test(new URL(response.url()).pathname),
      () => targetRow.locator('button', { hasText: '导出 CSV' }).first().click(),
    )
    eq(exportResp.status(), 200, '国标样例导出状态码')
    const exportBody = await exportResp.json()
    const batchId = Number(new URL(exportResp.url()).pathname.match(/\/admin\/batches\/(\d+)\/national-export/)?.[1])
    ok(Number.isInteger(batchId), `导出响应 URL 应含批次 ID：${exportResp.url()}`)
    const batch = batches.find((item) => item.id === batchId)

    ok(/^national-export-batch-\d+-\d{8}-\d{4}\.csv$/.test(exportBody.fileName || ''), `导出文件名格式异常：${exportBody.fileName}`)
    includes(exportBody.fileName, `national-export-batch-${batchId}-`, '导出文件名含批次 ID')
    includes(exportBody.scopeNote, '样例格式', '样例口径 scopeNote')
    includes(exportBody.scopeNote, '官方', '样例口径 scopeNote')
    includes(exportBody.scopeNote, '不作为正式上报文件', '样例口径 scopeNote')
    ok(Array.isArray(exportBody.warnings), 'warnings 应为数组')
    ok(typeof exportBody.csv === 'string' && exportBody.csv.startsWith('\uFEFF'), 'CSV 应以 BOM 开头')
    eq(typeof exportBody.rowCount, 'number', 'rowCount 类型')

    const isDemoRule = exportBody.ruleSetCode === 'DEMO' || batch?.mode === 'DEMO'
    if (isDemoRule) {
      ok(
        exportBody.warnings.some((warning) => warning.includes('演示规则') && warning.includes('样例')),
        `DEMO 批次告警应说明演示规则样例口径：${JSON.stringify(exportBody.warnings)}`,
      )
    }

    const dialog = admin.locator('.el-dialog:visible', { hasText: '国标上报样例导出' }).first()
    await dialog.waitFor({ state: 'visible', timeout: 8000 })
    const scopeText = (await dialog.locator('.export-scope').innerText()).replace(/\s+/g, ' ').trim()
    includes(scopeText, '样例格式', '弹窗样例口径提示')
    includes(scopeText, '不作为正式上报文件', '弹窗样例口径提示')
    const metaText = (await dialog.locator('.export-meta').innerText()).replace(/\s+/g, ' ').trim()
    includes(metaText, exportBody.fileName, '弹窗文件名元数据')
    includes(metaText, `数据 ${exportBody.rowCount} 行`, '弹窗数据行数')
    if (exportBody.ruleSetCode) {
      includes(metaText, `规则 ${exportBody.ruleSetCode} v${exportBody.ruleSetVersion}`, '弹窗规则版本')
    }
    if (exportBody.warnings.length > 0) {
      const warningsText = (await dialog.locator('.export-warnings').innerText()).replace(/\s+/g, ' ')
      for (const warning of exportBody.warnings) {
        includes(warningsText, warning.replace(/\s+/g, ' '), '弹窗告警逐条展示')
      }
    } else {
      includes(
        (await dialog.locator('.export-warnings').innerText()).replace(/\s+/g, ' '),
        '数据校验通过',
        '无告警时的通过提示',
      )
    }
    await shot(admin, 'admin-national-export-dialog')

    state.export = {
      fileName: exportBody.fileName,
      rowCount: exportBody.rowCount,
      warnings: exportBody.warnings,
      batchId,
      ruleSetCode: exportBody.ruleSetCode,
    }
    state.admin.exportBody = exportBody
    return `batch=${batchId} 模式=${batch?.mode || '?'} 规则=${exportBody.ruleSetCode || '?'} 行数=${exportBody.rowCount} 告警=${exportBody.warnings.length}；样例口径已明示`
  })

  await check('M-04', '国标样例 CSV 真实下载：下载事件、文件名、BOM/表头/行数/内容与接口一致', async () => {
    const exportBody = state.admin.exportBody
    ok(exportBody, '缺少导出响应，无法验证下载')
    const dialog = admin.locator('.el-dialog:visible', { hasText: '国标上报样例导出' }).first()
    const [download] = await Promise.all([
      admin.waitForEvent('download', { timeout: 20000 }),
      dialog.locator('button', { hasText: '下载 CSV' }).first().click(),
    ])
    eq(download.suggestedFilename(), exportBody.fileName, '下载建议文件名')
    const savedPath = path.join(DOWNLOAD_DIR, exportBody.fileName)
    await download.saveAs(savedPath)
    downloads.push(path.relative(ROOT, savedPath).replace(/\\/g, '/'))
    state.export.downloadSaved = savedPath

    const raw = fs.readFileSync(savedPath)
    ok(raw.length > 3, '下载文件不应为空')
    ok(raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf, '下载文件应以 UTF-8 BOM（EF BB BF）开头')
    const text = raw.toString('utf8').replace(/^\uFEFF/, '')
    eq(text, exportBody.csv.replace(/^\uFEFF/, ''), '下载内容应与接口返回 csv 完全一致')

    const lines = text.split('\r\n').filter((line) => line.length > 0)
    eq(lines.length, exportBody.rowCount + 1, 'CSV 行数（表头 + 数据行）')
    includes(lines[0], '学号,姓名,性别,年级,学生分组,类别,修订,总分,等级', 'CSV 表头前缀')
    includes(lines[0], '规则版本', 'CSV 表头规则版本列')
    includes(lines[0], '生成时间', 'CSV 表头生成时间列')
    if (exportBody.ruleSetCode) {
      includes(lines[0], '规则版本', 'CSV 规则版本列')
      ok(
        lines.slice(1).every((line) => (exportBody.ruleSetCode ? line.includes(`${exportBody.ruleSetCode} v`) : true)),
        'CSV 数据行应带规则版本标识',
      )
    }
    if (exportBody.rowCount > 0) {
      ok(lines.slice(1).every((line) => line.split(',').length >= 11), 'CSV 数据行列数应完整')
    }

    await dialog.locator('button', { hasText: '关闭' }).first().click()
    await admin
      .locator('.el-dialog', { hasText: '国标上报样例导出' })
      .waitFor({ state: 'hidden', timeout: 6000 })
    return `下载 ${exportBody.fileName}（${raw.length} bytes，${exportBody.rowCount} 数据行）；与接口 csv 一致`
  })
}

// ---------------------------------------------------------------------------
// 阶段 T：临时账号（导入创建）的个人中心、改密、登出、401 与登录回跳
// ---------------------------------------------------------------------------
const TEMP_SKIP_NAMES = {
  'T-01': '导入的临时账号登录并进入 /student；顶栏显示名/登录名正确',
  'T-02': '个人中心入口与账号信息展示正确（登录名/角色/不可修改/回填/高亮）',
  'T-03': '显示名客户端校验：空与超长拦截，不发 PATCH',
  'T-04': '显示名后端 422（空/超长）且不落库',
  'T-05': '显示名修改成功：trim、PATCH 200、顶栏同步、刷新持久化',
  'T-06': '显示名恢复初始值并同步顶栏',
  'T-07': '密码客户端校验：必填、长度（短/超长）、两次不一致，不发 PUT',
  'T-08': '当前密码错误：422 INVALID_CURRENT_PASSWORD，字段错误且不登出',
  'T-09': '新旧密码相同：422 PASSWORD_UNCHANGED，字段错误且不登出',
  'T-10A': '改密前建立第二会话（用于验证改密后其他会话失效）',
  'T-10': '改密成功：PUT 204 → DELETE 204 → 登录页；提示正确',
  'T-10B': '改密后其他会话失效：旧会话 GET /me → 401 SESSION_REVOKED；访问受保护页回登录页',
  'T-11': '旧密码失效：旧密码登录 401 INVALID_CREDENTIALS 并提示',
  'T-12': '新密码登录成功进入 /student',
  'T-13': '改回初始口令并验证可登录（可重复性）',
  'T-14': '已登录访问 /login 自动回到 /student',
  'T-15A': '账户菜单“切换账号”：确认 → DELETE 204 → /login?switched=1 → 重新登录成功',
  'T-15': '退出登录：确认框 → DELETE 204 → /login；/me 401',
  'T-16': '匿名访问 /account → /login?redirect=/account；登录后回跳 /account',
  'T-17': '匿名访问 /student/history?view=trend → 登录后回跳并保留 query',
  'T-18': '匿名访问 /admin/users → 学生登录后回退 /student（角色不匹配）',
  'T-19': '开放重定向防护：redirect=//evil.example → 回 /student',
  'T-20': '开放重定向防护：redirect=https://evil.example → 回 /student',
  'T-21': '会话失效 401：清 Cookie 触发请求 → /login?redirect=/notifications；重新登录回跳',
  'T-22': '最终退出登录；/me 401',
}

async function runTempAccountPhase() {
  log('=== 阶段 T：临时账号个人中心 / 改密 / 401 / 登录回跳 ===')
  if (!state.tempCreated) {
    await skipRange(Object.keys(TEMP_SKIP_NAMES), TEMP_SKIP_NAMES, '临时账号未创建（导入失败），未执行')
    return
  }
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'zh-CN', acceptDownloads: true })
  const page = await context.newPage()
  attachDiagnostics(page, 'temp')
  currentPage = page
  state.temp.context = context
  state.temp.page = page

  await check('T-01', TEMP_SKIP_NAMES['T-01'], async () => {
    await loginUI(page, TEMP_LOGIN, TEMP_INITIAL_PASSWORD, { expectedPath: '/student' })
    const me = await apiCall(page, 'GET', '/me')
    eq(me.status, 200, '临时账号 /me 状态码')
    eq(me.body?.login, TEMP_LOGIN, '临时账号登录名')
    eq(me.body?.role, 'STUDENT', '临时账号角色')
    eq(me.body?.displayName, TEMP_NAME, '临时账号显示名')
    const topbar = await topbarInfo(page)
    eq(topbar.login, TEMP_LOGIN, '顶栏登录名')
    eq(topbar.displayName, TEMP_NAME, '顶栏显示名')
    await shot(page, 'temp-student-home')
    return `${TEMP_LOGIN} / ${TEMP_NAME}；登录回跳 /student`
  })

  await check('T-02', TEMP_SKIP_NAMES['T-02'], async () => {
    const entered = await openAccountCenterUI(page)
    if (entered.entry === 'menu') {
      includes(entered.menuText, '个人中心', '账户菜单项')
      includes(entered.menuText, '切换账号', '账户菜单项')
      includes(entered.menuText, '退出登录', '账户菜单项')
    }
    const meta = await accountMeta(page)
    eq(meta.h1, '个人中心', '个人中心标题')
    includes(meta.meta, TEMP_LOGIN, '账号信息登录名')
    includes(meta.meta, ROLE_STUDENT, '账号信息角色')
    includes(meta.meta, '不可自行修改', '角色不可自行修改说明')
    eq(meta.nameValue, TEMP_NAME, '显示名输入框回填')
    ok(meta.hasCurrent && meta.newCount === 2, '密码输入框数量（当前 1 + 新密码 2）')
    includes(meta.hint, '8～72', '改密规则提示')
    includes(meta.hint, '重新登录', '改密后重新登录提示')
    includes(meta.hint, '其他已登录会话会失效', '改密后其他会话失效提示')
    ok(meta.active, '顶栏个人中心入口应高亮')
    const topbar = await topbarInfo(page)
    eq(topbar.displayName, TEMP_NAME, '顶栏显示名')
    await shot(page, 'temp-account')
    return `顶栏入口(${entered.entry})进入 /account；登录名/角色/说明/回填/高亮/会话失效提示正确`
  })

  await check('T-03', TEMP_SKIP_NAMES['T-03'], async () => {
    const patchBefore = mutationCount({ label: 'temp', method: 'PATCH', path: '/api/v1/me/profile' })
    const nameInput = page.locator('input[autocomplete="name"]')
    await nameInput.fill('   ')
    await page.locator('button', { hasText: '保存显示名' }).first().click()
    await waitText(page, '请输入显示名')
    eq(
      mutationCount({ label: 'temp', method: 'PATCH', path: '/api/v1/me/profile' }),
      patchBefore,
      '空显示名不应发起 PATCH',
    )

    await nameInput.fill('测'.repeat(51))
    await page.locator('button', { hasText: '保存显示名' }).first().click()
    await waitText(page, '显示名不能超过 50 个字符')
    eq(
      mutationCount({ label: 'temp', method: 'PATCH', path: '/api/v1/me/profile' }),
      patchBefore,
      '51 字符显示名不应发起 PATCH',
    )
    const me = await apiCall(page, 'GET', '/me')
    eq(me.body?.displayName, TEMP_NAME, '客户端校验失败后显示名不应变化')
    await shot(page, 'temp-account-name-errors')
    return '空与 51 字符均被前端拦截，未发 PATCH，服务端显示名未变'
  })

  await check('T-04', TEMP_SKIP_NAMES['T-04'], async () => {
    const empty = await apiCall(page, 'PATCH', '/me/profile', { displayName: '' })
    eq(empty.status, 422, '空显示名后端状态码')
    eq(empty.body?.code, 'VALIDATION_ERROR', '空显示名后端错误码')
    ok(
      empty.body?.fieldErrors?.some(
        (item) => item.field === 'displayName' && item.message.includes('不能为空'),
      ),
      '空显示名应返回 displayName 字段错误',
    )
    const spaces = await apiCall(page, 'PATCH', '/me/profile', { displayName: '   ' })
    eq(spaces.status, 422, '纯空白显示名后端状态码')
    eq(spaces.body?.code, 'VALIDATION_ERROR', '纯空白显示名后端错误码')
    const long = await apiCall(page, 'PATCH', '/me/profile', { displayName: '测'.repeat(51) })
    eq(long.status, 422, '51 字符显示名后端状态码')
    eq(long.body?.code, 'VALIDATION_ERROR', '51 字符显示名后端错误码')
    ok(
      long.body?.fieldErrors?.some(
        (item) => item.field === 'displayName' && item.message.includes('不能超过 50 个字符'),
      ),
      '51 字符显示名应返回超长字段错误',
    )
    const me = await apiCall(page, 'GET', '/me')
    eq(me.body?.displayName, TEMP_NAME, '后端 422 后显示名不应落库')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('.account-meta').waitFor({ state: 'visible', timeout: 8000 })
    eq((await accountMeta(page)).nameValue, TEMP_NAME, '刷新后显示名仍为初始值')
    return '空/纯空白/51 字符均 422 VALIDATION_ERROR（displayName）；未落库'
  })

  await check('T-05', TEMP_SKIP_NAMES['T-05'], async () => {
    const newName = 'D1更名测试'
    const nameInput = page.locator('input[autocomplete="name"]')
    await nameInput.fill(`  ${newName}  `)
    const patchResp = await withResponse(
      page,
      matchApi('PATCH', '/me/profile'),
      () => page.locator('button', { hasText: '保存显示名' }).first().click(),
    )
    eq(patchResp.status(), 200, '显示名修改状态码')
    const body = await patchResp.json()
    eq(body?.displayName, newName, '显示名应 trim 后保存')
    eq(body?.login, TEMP_LOGIN, '响应登录名不变')
    await waitToast(page, '显示名已更新')
    await waitTopbarName(page, newName)
    eq(await nameInput.inputValue(), newName, '输入框应回填 trim 后显示名')
    const me = await apiCall(page, 'GET', '/me')
    eq(me.body?.displayName, newName, '/me 显示名已更新')

    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('.account-meta').waitFor({ state: 'visible', timeout: 8000 })
    await waitTopbarName(page, newName)
    eq((await accountMeta(page)).nameValue, newName, '刷新后显示名持久化')
    await shot(page, 'temp-account-name-updated')
    return `PATCH 200；trim 后 "${newName}"；顶栏即时同步；刷新后持久化`
  })

  await check('T-06', TEMP_SKIP_NAMES['T-06'], async () => {
    const nameInput = page.locator('input[autocomplete="name"]')
    await nameInput.fill(TEMP_NAME)
    const patchResp = await withResponse(
      page,
      matchApi('PATCH', '/me/profile'),
      () => page.locator('button', { hasText: '保存显示名' }).first().click(),
    )
    eq(patchResp.status(), 200, '恢复显示名状态码')
    eq((await patchResp.json())?.displayName, TEMP_NAME, '恢复后的显示名')
    await waitTopbarName(page, TEMP_NAME)
    const me = await apiCall(page, 'GET', '/me')
    eq(me.body?.displayName, TEMP_NAME, '/me 显示名恢复初始值')
    return `显示名恢复为 ${TEMP_NAME}`
  })

  await check('T-07', TEMP_SKIP_NAMES['T-07'], async () => {
    const putBefore = mutationCount({ label: 'temp', method: 'PUT', path: '/api/v1/me/password' })
    const submit = () => page.locator('.account-card').nth(1).locator('button', { hasText: '修改密码' }).first().click()

    await submit()
    await waitText(page, '请输入当前密码')
    let text = await page.locator('.account-card').nth(1).innerText()
    includes(text, '请输入新密码', '必填校验提示')
    includes(text, '请再次输入新密码', '必填校验提示')

    await fillPasswords(page, {
      current: TEMP_INITIAL_PASSWORD,
      next: 'Short1',
      confirm: 'Short1',
    })
    await submit()
    await waitText(page, '密码长度须为 8~72 位')

    await fillPasswords(page, {
      current: TEMP_INITIAL_PASSWORD,
      next: 'x'.repeat(73),
      confirm: 'x'.repeat(73),
    })
    await submit()
    await waitText(page, '密码长度须为 8~72 位')

    await fillPasswords(page, {
      current: TEMP_INITIAL_PASSWORD,
      next: TEMP_NEW_PASSWORD,
      confirm: 'NewPass!2027',
    })
    await submit()
    await waitText(page, '两次输入的新密码不一致')

    eq(
      mutationCount({ label: 'temp', method: 'PUT', path: '/api/v1/me/password' }),
      putBefore,
      '客户端校验失败不应发起 PUT /me/password',
    )
    await shot(page, 'temp-account-password-errors')
    return '必填/短密码/73 位/两次不一致均本地拦截，未发 PUT'
  })

  await check('T-08', TEMP_SKIP_NAMES['T-08'], async () => {
    await fillPasswords(page, {
      current: 'WrongPass!999',
      next: TEMP_NEW_PASSWORD,
      confirm: TEMP_NEW_PASSWORD,
    })
    const putResp = await withResponse(
      page,
      matchApi('PUT', '/me/password'),
      () => page.locator('.account-card').nth(1).locator('button', { hasText: '修改密码' }).first().click(),
    )
    eq(putResp.status(), 422, '当前密码错误状态码')
    const body = await putResp.json()
    eq(body?.code, 'INVALID_CURRENT_PASSWORD', '当前密码错误错误码')
    ok(
      body?.fieldErrors?.some(
        (item) => item.field === 'currentPassword' && item.message.includes('当前密码不正确'),
      ),
      '应返回 currentPassword 字段错误',
    )
    await waitText(page, '当前密码不正确')
    eq(new URL(page.url()).pathname, '/account', '当前密码错误后应留在个人中心')
    ok(await page.locator('.topbar').isVisible(), '当前密码错误后不应登出')
    const me = await apiCall(page, 'GET', '/me')
    eq(me.status, 200, '当前密码错误后会话仍有效')
    await shot(page, 'temp-account-wrong-current')
    return 'PUT 422 INVALID_CURRENT_PASSWORD；字段错误展示；未登出'
  })

  await check('T-09', TEMP_SKIP_NAMES['T-09'], async () => {
    await fillPasswords(page, {
      current: TEMP_INITIAL_PASSWORD,
      next: TEMP_INITIAL_PASSWORD,
      confirm: TEMP_INITIAL_PASSWORD,
    })
    const putResp = await withResponse(
      page,
      matchApi('PUT', '/me/password'),
      () => page.locator('.account-card').nth(1).locator('button', { hasText: '修改密码' }).first().click(),
    )
    eq(putResp.status(), 422, '新旧密码相同状态码')
    const body = await putResp.json()
    eq(body?.code, 'PASSWORD_UNCHANGED', '新旧密码相同错误码')
    ok(
      body?.fieldErrors?.some(
        (item) => item.field === 'newPassword' && item.message.includes('新密码不能与当前密码相同'),
      ),
      '应返回 newPassword 字段错误',
    )
    await waitText(page, '新密码不能与当前密码相同')
    eq(new URL(page.url()).pathname, '/account', '新旧相同后应留在个人中心')
    ok(await page.locator('.topbar').isVisible(), '新旧相同后不应登出')
    const me = await apiCall(page, 'GET', '/me')
    eq(me.status, 200, '新旧相同后会话仍有效')
    await shot(page, 'temp-account-same-password')
    return 'PUT 422 PASSWORD_UNCHANGED；字段错误展示；未登出'
  })

  await check('T-10A', TEMP_SKIP_NAMES['T-10A'], async () => {
    const context2 = await browser.newContext({ viewport: VIEWPORT, locale: 'zh-CN', acceptDownloads: true })
    const page2 = await context2.newPage()
    attachDiagnostics(page2, 'temp-second-session')
    state.temp.secondContext = context2
    state.temp.secondPage = page2
    await loginUI(page2, TEMP_LOGIN, TEMP_INITIAL_PASSWORD, { expectedPath: '/student' })
    const me = await apiCall(page2, 'GET', '/me')
    eq(me.status, 200, '第二会话 /me 状态码')
    eq(me.body?.login, TEMP_LOGIN, '第二会话登录名')
    return `${TEMP_LOGIN} 第二会话已登录（/student），用于验证改密后旧会话失效`
  })

  await check('T-10', TEMP_SKIP_NAMES['T-10'], async () => {
    await fillPasswords(page, {
      current: TEMP_INITIAL_PASSWORD,
      next: TEMP_NEW_PASSWORD,
      confirm: TEMP_NEW_PASSWORD,
    })
    const putPromise = page.waitForResponse(matchApi('PUT', '/me/password'), { timeout: 15000 })
    const deletePromise = page.waitForResponse(matchApi('DELETE', '/sessions/current'), { timeout: 15000 })
    await page.locator('.account-card').nth(1).locator('button', { hasText: '修改密码' }).first().click()
    const putResp = await putPromise
    eq(putResp.status(), 204, '改密成功状态码')
    eq((await putResp.text()).trim(), '', '改密成功响应体应为空')
    await waitToast(page, '密码已修改，请重新登录')
    const deleteResp = await deletePromise
    eq(deleteResp.status(), 204, '改密后的退出状态码')
    await waitForPath(page, '/login')
    await page.locator('.login-submit').waitFor({ state: 'visible', timeout: 6000 })
    await expectMe401(page, '改密登出后')
    await shot(page, 'login-after-password-change')
    return 'PUT 204 → 提示“密码已修改，请重新登录” → DELETE 204 → /login；/me 401'
  })

  await check('T-10B', TEMP_SKIP_NAMES['T-10B'], async () => {
    const page2 = state.temp.secondPage
    ok(page2 && !page2.isClosed() && state.temp.secondContext, '缺少改密前建立的第二会话')
    try {
      // 单请求判定：改密递增 credential_version 后，旧会话下一次请求应由 AccountStatusFilter 拒绝为 401 SESSION_REVOKED
      const stale = await apiCall(page2, 'GET', '/me')
      eq(stale.status, 401, '改密后旧会话 /me 状态码（若为 200 说明后端仍是旧 jar 或未迁移 V15 credential_version）')
      eq(stale.body?.code, 'SESSION_REVOKED', '改密后旧会话错误码')

      // 旧会话随后访问受保护页面：会话已失效，应回到登录页并携带 redirect
      await page2.goto(BASE + '/notifications', { waitUntil: 'domcontentloaded' })
      await waitForPath(page2, '/login')
      eq(redirectParam(page2), '/notifications', '旧会话访问受保护页的 redirect 参数')
      await page2.locator('.login-submit').waitFor({ state: 'visible', timeout: 6000 })
      eq(await page2.locator('.topbar').count(), 0, '旧会话失效后不应残留顶栏')
      await expectMe401(page2, '旧会话失效后')
      await shot(page2, 'temp-second-session-revoked')
      return '旧会话 GET /me → 401 SESSION_REVOKED；访问 /notifications → /login?redirect=/notifications；/me 401'
    } finally {
      await state.temp.secondContext?.close().catch(() => {})
      state.temp.secondContext = null
      state.temp.secondPage = null
    }
  })

  await check('T-11', TEMP_SKIP_NAMES['T-11'], async () => {
    const { result, alert } = await expectLoginFailure(page, TEMP_LOGIN, TEMP_INITIAL_PASSWORD, {
      expectedCode: 'INVALID_CREDENTIALS',
      alertText: '账号或密码错误',
    })
    await shot(page, 'temp-login-old-password')
    return `旧口令登录 ${result.status} ${result.body?.code}；提示「${alert.slice(0, 40)}」`
  })

  await check('T-12', TEMP_SKIP_NAMES['T-12'], async () => {
    const result = await loginUI(page, TEMP_LOGIN, TEMP_NEW_PASSWORD, { navigate: false, expectedPath: '/student' })
    const me = await apiCall(page, 'GET', '/me')
    eq(me.status, 200, '新口令登录后 /me 状态码')
    eq(me.body?.login, TEMP_LOGIN, '新口令登录后登录名')
    eq(me.body?.displayName, TEMP_NAME, '新口令登录后显示名')
    return `新口令登录 ${result.status}，进入 /student；显示名仍为 ${TEMP_NAME}`
  })

  await check('T-13', TEMP_SKIP_NAMES['T-13'], async () => {
    await openAccountCenterUI(page)
    await fillPasswords(page, {
      current: TEMP_NEW_PASSWORD,
      next: TEMP_INITIAL_PASSWORD,
      confirm: TEMP_INITIAL_PASSWORD,
    })
    const putPromise = page.waitForResponse(matchApi('PUT', '/me/password'), { timeout: 15000 })
    const deletePromise = page.waitForResponse(matchApi('DELETE', '/sessions/current'), { timeout: 15000 })
    await page.locator('.account-card').nth(1).locator('button', { hasText: '修改密码' }).first().click()
    eq((await putPromise).status(), 204, '改回初始口令状态码')
    eq((await deletePromise).status(), 204, '改回初始口令后的退出状态码')
    await waitForPath(page, '/login')
    await page.locator('.login-submit').waitFor({ state: 'visible', timeout: 6000 })
    await loginUI(page, TEMP_LOGIN, TEMP_INITIAL_PASSWORD, { navigate: false, expectedPath: '/student' })
    const me = await apiCall(page, 'GET', '/me')
    eq(me.body?.login, TEMP_LOGIN, '初始口令恢复后登录名')
    return '新口令改回初始口令成功，初始口令可再次登录'
  })

  await check('T-14', TEMP_SKIP_NAMES['T-14'], async () => {
    await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' })
    await waitForPath(page, '/student')
    await page.locator('.topbar').waitFor({ state: 'visible' })
    return '已登录访问 /login → 自动回 /student'
  })

  if ((await page.locator('button.topbar__account-trigger').count()) > 0) {
    await check('T-15A', TEMP_SKIP_NAMES['T-15A'], async () => {
      const switched = await switchAccountUI(page)
      ok(switched.supported, '账户菜单应包含“切换账号”')
      eq(switched.status, 204, '切换账号 DELETE 状态码')
      const url = new URL(page.url())
      eq(url.pathname, '/login', '切换账号后应回到登录页')
      eq(url.searchParams.get('switched'), '1', '切换账号后 URL 应带 switched=1')
      eq(await page.locator('.topbar').count(), 0, '切换账号后不应残留顶栏')
      const notice = page.locator('.login-notice')
      await notice.waitFor({ state: 'visible', timeout: 5000 })
      includes((await notice.innerText()).replace(/\s+/g, ' '), '已退出当前账号，请登录其他账号', '切换账号提示')
      await expectMe401(page, '切换账号后')
      // 切换账号不改变口令，可立即用原口令重新登录
      await loginUI(page, TEMP_LOGIN, TEMP_INITIAL_PASSWORD, { navigate: false, expectedPath: '/student' })
      const me = await apiCall(page, 'GET', '/me')
      eq(me.status, 200, '切换账号后重新登录 /me 状态码')
      eq(me.body?.login, TEMP_LOGIN, '切换账号后重新登录登录名')
      await shot(page, 'temp-switched-relogin')
      return '账户菜单“切换账号”→ 确认 → DELETE 204 → /login?switched=1 → 原口令重新登录 /student'
    })
  } else {
    skip('T-15A', TEMP_SKIP_NAMES['T-15A'], '当前顶栏为旧版（无账户菜单/切换账号入口），未执行')
  }

  await check('T-15', TEMP_SKIP_NAMES['T-15'], async () => {
    const status = await logoutUI(page)
    eq(status, 204, '退出登录状态码')
    await expectMe401(page, '退出登录后')
    return '账户菜单/退出确认框 → DELETE 204 → /login；/me 401'
  })

  await check('T-16', TEMP_SKIP_NAMES['T-16'], async () => {
    await page.goto(BASE + '/account', { waitUntil: 'domcontentloaded' })
    await waitForPath(page, '/login')
    eq(redirectParam(page), '/account', '匿名 /account 的 redirect 参数')
    await loginUI(page, TEMP_LOGIN, TEMP_INITIAL_PASSWORD, { navigate: false, expectedPath: '/account' })
    await page.locator('.account-meta').waitFor({ state: 'visible', timeout: 8000 })
    includes((await accountMeta(page)).meta, TEMP_LOGIN, '回跳后账号信息登录名')
    const status = await logoutUI(page)
    eq(status, 204, '退出登录状态码')
    return '匿名 /account → /login?redirect=/account → 登录后回到 /account'
  })

  await check('T-17', TEMP_SKIP_NAMES['T-17'], async () => {
    await page.goto(BASE + '/student/history?view=trend', { waitUntil: 'domcontentloaded' })
    await waitForPath(page, '/login')
    eq(redirectParam(page), '/student/history?view=trend', 'redirect 应保留 query')
    await loginUI(page, TEMP_LOGIN, TEMP_INITIAL_PASSWORD, {
      navigate: false,
      expectedPath: '/student/history',
    })
    eq(new URL(page.url()).searchParams.get('view'), 'trend', '回跳后 query 保留')
    await shot(page, 'temp-history-redirect')
    const status = await logoutUI(page)
    eq(status, 204, '退出登录状态码')
    return '匿名 /student/history?view=trend → 登录后回到同路径且保留 query'
  })

  await check('T-18', TEMP_SKIP_NAMES['T-18'], async () => {
    await page.goto(BASE + '/admin/users', { waitUntil: 'domcontentloaded' })
    await waitForPath(page, '/login')
    eq(redirectParam(page), '/admin/users', 'redirect 参数')
    await loginUI(page, TEMP_LOGIN, TEMP_INITIAL_PASSWORD, { navigate: false })
    await waitForPath(page, '/student')
    eq(new URL(page.url()).pathname, '/student', '角色不匹配时应回退学生首页')
    const topbar = await includeTopbar(page, TEMP_LOGIN)
    eq(topbar.displayName, TEMP_NAME, '回退学生首页后顶栏显示名')
    const status = await logoutUI(page)
    eq(status, 204, '退出登录状态码')
    return 'redirect=/admin/users 对学生非法 → 回退 /student（未进入 /forbidden 或 /admin/users）'
  })

  await check('T-19', TEMP_SKIP_NAMES['T-19'], async () => {
    await page.goto(BASE + '/login?redirect=//evil.example', { waitUntil: 'domcontentloaded' })
    await loginUI(page, TEMP_LOGIN, TEMP_INITIAL_PASSWORD, { navigate: false })
    await waitForPath(page, '/student')
    eq(new URL(page.url()).host, new URL(BASE).host, '开放重定向防护后仍应停留在本站')
    const status = await logoutUI(page)
    eq(status, 204, '退出登录状态码')
    return 'redirect=//evil.example 被拒绝 → 回退 /student'
  })

  await check('T-20', TEMP_SKIP_NAMES['T-20'], async () => {
    await page.goto(BASE + '/login?redirect=' + encodeURIComponent('https://evil.example'), {
      waitUntil: 'domcontentloaded',
    })
    await loginUI(page, TEMP_LOGIN, TEMP_INITIAL_PASSWORD, { navigate: false })
    await waitForPath(page, '/student')
    eq(new URL(page.url()).host, new URL(BASE).host, '开放重定向防护后仍应停留在本站')
    const status = await logoutUI(page)
    eq(status, 204, '退出登录状态码')
    return 'redirect=https://evil.example 被拒绝 → 回退 /student'
  })

  await check('T-21', TEMP_SKIP_NAMES['T-21'], async () => {
    // T-20 结束时已执行退出登录；这里先重新登录临时账号，再清 Cookie 验证会话失效回跳。
    await loginUI(page, TEMP_LOGIN, TEMP_INITIAL_PASSWORD, { navigate: true, expectedPath: '/student' })
    await openNotificationCenter(page)
    await context.clearCookies()
    // 清 Cookie 后刷新当前受保护页，必然触发受保护接口 401；
    // 不依赖“未读”页签是否已激活/是否一定重新请求，避免误判。
    const [expired] = await Promise.all([
      page.waitForResponse(
        (r) => {
          try {
            return new URL(r.url()).pathname.startsWith('/api/v1/') && r.status() === 401
          } catch {
            return false
          }
        },
        { timeout: 15000 },
      ),
      page.reload({ waitUntil: 'domcontentloaded' }),
    ])
    eq(expired.status(), 401, '会话失效后请求状态码')
    await waitForPath(page, '/login')
    eq(redirectParam(page), '/notifications', '会话失效回跳 redirect 参数')
    await page.locator('.login-submit').waitFor({ state: 'visible', timeout: 6000 })
    const topbarGone = await page.locator('.topbar').count()
    eq(topbarGone, 0, '会话失效后应清理登录态（顶栏消失）')
    await loginUI(page, TEMP_LOGIN, TEMP_INITIAL_PASSWORD, { navigate: false, expectedPath: '/notifications' })
    await page.waitForFunction(
      () =>
        !!document.querySelector('.list-card') ||
        !!document.querySelector('.state-panel--empty') ||
        !!document.querySelector('.state-panel--error'),
      null,
      { timeout: 8000 },
    )
    await shot(page, 'temp-session-expired-relogin')
    return '清 Cookie → GET 401 → 清理登录态并跳 /login?redirect=/notifications → 重新登录回跳'
  })

  await check('T-22', TEMP_SKIP_NAMES['T-22'], async () => {
    const status = await logoutUI(page)
    eq(status, 204, '最终退出登录状态码')
    await expectMe401(page, '临时账号最终退出后')
    return '退出 → /login；/me 401'
  })

  await context.close().catch(() => {})
  state.temp.context = null
  state.temp.page = null
}

function includeTopbar(page, login) {
  return topbarInfo(page).then((topbar) => {
    eq(topbar.login, login, '顶栏登录名')
    return topbar
  })
}

// ---------------------------------------------------------------------------
// 阶段 E：教师角色登录 / 越权 403 / 个人中心 / 通知 / 退出
// ---------------------------------------------------------------------------
async function runTeacherPhase() {
  log('=== 阶段 E：教师角色认证与越权 ===')
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'zh-CN', acceptDownloads: true })
  const page = await context.newPage()
  attachDiagnostics(page, 'teacher')
  currentPage = page
  state.teacher.context = context
  state.teacher.page = page

  await check('E-01', 'teacher1 登录进入 /teacher；顶栏显示名/登录名与 /me 一致', async () => {
    await loginUI(page, 'teacher1', DEMO_PASSWORD, { expectedPath: '/teacher' })
    const me = await apiCall(page, 'GET', '/me')
    eq(me.status, 200, 'teacher1 /me 状态码')
    eq(me.body?.login, 'teacher1', '/me 登录名')
    eq(me.body?.role, 'TEACHER', '/me 角色')
    const topbar = await topbarInfo(page)
    eq(topbar.login, 'teacher1', '顶栏登录名')
    eq(topbar.displayName, me.body.displayName, '顶栏显示名')
    await shot(page, 'teacher-home')
    state.teacher.displayName = me.body.displayName
    return `teacher1 / ${me.body.displayName}`
  })

  await check('E-02', '教师访问 /admin/users 被路由守卫拦截到 /forbidden', async () => {
    await page.goto(BASE + '/admin/users', { waitUntil: 'domcontentloaded' })
    await waitForPath(page, '/forbidden')
    eq(new URL(page.url()).searchParams.get('from'), '/admin/users', '/forbidden from 参数')
    const text = (await page.locator('.status-card').innerText()).replace(/\s+/g, ' ')
    includes(text, '权限不足，无法访问该页面', '403 页面标题')
    includes(text, `当前账号角色为「${ROLE_TEACHER}」`, '当前角色说明')
    includes(text, '需要「系统管理员」角色', '所需角色说明')
    includes(text, '/admin/users', '尝试访问路径')
    await shot(page, 'teacher-forbidden-admin')
    return '教师 /admin/users → /forbidden?from=/admin/users；说明“教师 → 系统管理员”'
  })

  await check('E-03', '教师 API 越权 403：账号/审计/国标导出/导入预检', async () => {
    const checksList = [
      ['GET', '/admin/users'],
      ['GET', '/admin/audit?limit=10'],
      ['GET', '/admin/batches/1/national-export'],
      ['POST', '/admin/users/import/preview', { content: '登录名,姓名,角色,密码,性别,年级\nx' }],
    ]
    for (const [method, apiPath, body] of checksList) {
      const response = await apiCall(page, method, apiPath, body)
      eq(response.status, 403, `教师 ${method} ${apiPath} 状态码`)
      eq(response.body?.code, 'FORBIDDEN', `教师 ${method} ${apiPath} 错误码`)
    }
    return '账号列表/审计/国标导出/导入预检 均 403 FORBIDDEN'
  })

  await check('E-04', '教师可访问 /account 与 /notifications，信息正确且无加载错误', async () => {
    await page.goto(BASE + '/account', { waitUntil: 'domcontentloaded' })
    await page.locator('.account-meta').waitFor({ state: 'visible', timeout: 8000 })
    const meta = await accountMeta(page)
    eq(meta.h1, '个人中心', '教师个人中心标题')
    includes(meta.meta, 'teacher1', '教师账号信息登录名')
    includes(meta.meta, ROLE_TEACHER, '教师账号信息角色')
    eq(meta.nameValue, state.teacher.displayName, '教师显示名回填')

    const { status, body } = await openNotificationCenter(page)
    eq(status, 200, '教师通知中心列表状态码')
    const content = (await page.locator('.content').innerText()).replace(/\s+/g, ' ')
    includes(content, '通知中心', '教师通知中心标题')
    ok(!content.includes('通知加载失败'), '教师通知中心不应出现错误态')
    if ((body?.total ?? 0) > 0) {
      includes(content, '共 ', '教师通知列表计数')
    } else {
      includes(content, '暂无通知', '教师通知空态')
    }
    await shot(page, 'teacher-account-notifications')
    return `教师通知 total=${body?.total ?? '?'} unread=${body?.unreadCount ?? '?'}`
  })

  await check('E-05', '教师退出登录：DELETE 204 → /login；/me 401', async () => {
    await page.goto(BASE + '/teacher', { waitUntil: 'domcontentloaded' })
    await page.locator('.topbar').waitFor({ state: 'visible' })
    const status = await logoutUI(page)
    eq(status, 204, '教师退出状态码')
    await expectMe401(page, '教师退出后')
    return '退出 → /login；/me 401'
  })

  await context.close().catch(() => {})
  state.teacher.context = null
  state.teacher.page = null
}

// ---------------------------------------------------------------------------
// 阶段 S/N：学生选择、越权、通知全流程
// ---------------------------------------------------------------------------
const STUDENT_SKIP_NAMES = {
  'S-01': '学生登录进入 /student；顶栏显示名/登录名与 /me 一致',
  'S-02': '学生访问 /admin/users 与 /teacher 均被拦截到 /forbidden',
  'S-03': '学生 API 越权 403：账号/国标导出/批次列表/导入预检',
  'S-04': '学生可访问 /account 与 /notifications',
  'S-05': '已登录访问 /login 自动回 /student',
  'N-01': '顶栏铃铛未读数/红点与 unread-count 一致',
  'N-02': '公告弹层打开：标题/未读数/列表与接口一致',
  'N-03': '公告详情打开不自动已读：标题/类型/内容/未读状态正确，未读数不变',
  'N-04': '详情中标记已读：POST 200、详情/列表/铃铛同步、按钮态正确',
  'N-05': '关闭公告后焦点回到铃铛；重开“查看全部通知”进入通知中心',
  'N-06': '通知中心列表/未读筛选/全部已读/清除筛选正确',
  'N-07': '幂等：read-all 再次调用 marked=0；单条 read 重复 200 read=true',
  'N-08': '恢复通知初始未读状态（集合/计数/总数与初始一致）',
  'N-09': '学生退出登录；/me 401',
}

async function openStudentForNotifications() {
  const candidates = ['student_a', 'student_b', 'student_c', 'student_d']
  let fallback = null
  for (const login of candidates) {
    const context = await browser.newContext({ viewport: VIEWPORT, locale: 'zh-CN', acceptDownloads: true })
    const page = await context.newPage()
    attachDiagnostics(page, `student:${login}`)
    try {
      await loginUI(page, login, DEMO_PASSWORD)
      const list = await apiCall(page, 'GET', '/notifications?page=1&size=10')
      if (list.status !== 200) throw new Error(`通知列表 HTTP ${list.status}`)
      const me = await apiCall(page, 'GET', '/me')
      if (me.status !== 200) throw new Error(`/me HTTP ${me.status}`)
      const candidate = { context, page, login, me: me.body, initialList: list.body }
      if ((list.body?.total ?? 0) > 0) {
        if (fallback) await fallback.context.close().catch(() => {})
        log(`选择通知测试账号：${login}（total=${list.body.total} unread=${list.body.unreadCount}）`)
        return candidate
      }
      log(`候选账号 ${login} 无通知记录，继续尝试下一演示学生`)
      if (!fallback) fallback = candidate
      else await context.close().catch(() => {})
    } catch (error) {
      log(`候选账号 ${login} 不可用于通知测试：${error?.message || error}`)
      await context.close().catch(() => {})
    }
  }
  if (fallback) {
    log(`所有候选学生均无通知记录，回退使用 ${fallback.login}（通知读取链路将记录为 SKIP）`)
    return fallback
  }
  return null
}

async function runStudentNotificationPhase() {
  log('=== 阶段 S/N：学生角色、越权与通知全流程 ===')
  const student = await openStudentForNotifications()
  state.student = student
  currentPage = student?.page || null
  if (!student) {
    await skipRange(Object.keys(STUDENT_SKIP_NAMES), STUDENT_SKIP_NAMES, 'student_a/b/c/d 均无法登录，未执行')
    return
  }
  const page = student.page
  const login = student.login
  const context = student.context

  const s01 = await check('S-01', STUDENT_SKIP_NAMES['S-01'], async () => {
    await page.locator('.topbar').waitFor({ state: 'visible' })
    const topbar = await topbarInfo(page)
    eq(topbar.login, login, '顶栏登录名')
    eq(topbar.displayName, student.me.displayName, '顶栏显示名')
    eq(new URL(page.url()).pathname, '/student', '学生登录落地页')
    await shot(page, 'student-home')
    return `${login} / ${student.me.displayName}`
  })

  await check('S-02', STUDENT_SKIP_NAMES['S-02'], async () => {
    await page.goto(BASE + '/admin/users', { waitUntil: 'domcontentloaded' })
    await waitForPath(page, '/forbidden')
    eq(new URL(page.url()).searchParams.get('from'), '/admin/users', '/forbidden from 参数')
    let text = (await page.locator('.status-card').innerText()).replace(/\s+/g, ' ')
    includes(text, '权限不足，无法访问该页面', '403 页面标题')
    includes(text, `当前账号角色为「${ROLE_STUDENT}」`, '当前角色说明')
    includes(text, '需要「系统管理员」角色', '所需角色说明')
    await shot(page, 'student-forbidden-admin')

    await page.goto(BASE + '/teacher', { waitUntil: 'domcontentloaded' })
    await waitForPath(page, '/forbidden')
    eq(new URL(page.url()).searchParams.get('from'), '/teacher', '/forbidden from 参数')
    text = (await page.locator('.status-card').innerText()).replace(/\s+/g, ' ')
    includes(text, `当前账号角色为「${ROLE_STUDENT}」`, '当前角色说明')
    includes(text, `需要「${ROLE_TEACHER}」角色`, '所需角色说明')
    return '学生 /admin/users 与 /teacher → /forbidden；角色与所需角色说明正确'
  })

  await check('S-03', STUDENT_SKIP_NAMES['S-03'], async () => {
    const checksList = [
      ['GET', '/admin/users'],
      ['GET', '/admin/batches/1/national-export'],
      ['GET', '/batches'],
      ['POST', '/admin/users/import/preview', { content: '登录名,姓名,角色,密码,性别,年级\nx' }],
    ]
    for (const [method, apiPath, body] of checksList) {
      const response = await apiCall(page, method, apiPath, body)
      eq(response.status, 403, `学生 ${method} ${apiPath} 状态码`)
      eq(response.body?.code, 'FORBIDDEN', `学生 ${method} ${apiPath} 错误码`)
    }
    return '账号列表/国标导出/批次列表/导入预检 均 403 FORBIDDEN'
  })

  await check('S-04', STUDENT_SKIP_NAMES['S-04'], async () => {
    await page.goto(BASE + '/account', { waitUntil: 'domcontentloaded' })
    await page.locator('.account-meta').waitFor({ state: 'visible', timeout: 8000 })
    const meta = await accountMeta(page)
    eq(meta.h1, '个人中心', '学生个人中心标题')
    includes(meta.meta, login, '学生账号信息登录名')
    includes(meta.meta, ROLE_STUDENT, '学生账号信息角色')
    eq(meta.nameValue, student.me.displayName, '学生显示名回填')
    const { status, body } = await openNotificationCenter(page)
    eq(status, 200, '学生通知中心列表状态码')
    const content = (await page.locator('.content').innerText()).replace(/\s+/g, ' ')
    includes(content, '通知中心', '学生通知中心标题')
    ok(!content.includes('通知加载失败'), '学生通知中心不应出现错误态')
    await shot(page, 'student-account')
    return `学生可访问 /account 与 /notifications（total=${body?.total ?? '?'} unread=${body?.unreadCount ?? '?'}）`
  })

  await check('S-05', STUDENT_SKIP_NAMES['S-05'], async () => {
    await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' })
    await waitForPath(page, '/student')
    await page.locator('.topbar').waitFor({ state: 'visible' })
    return '已登录访问 /login → 自动回 /student'
  })

  // 通知初始状态采集
  const initialList = await apiCall(page, 'GET', '/notifications?page=1&size=10')
  eq(initialList.status, 200, '通知初始列表状态码')
  const initialTotal = initialList.body?.total ?? 0
  const initialUnread = initialList.body?.unreadCount ?? 0
  const initialUnreadIds = await collectUnreadIds(page)
  ok(
    initialUnreadIds.length === initialUnread,
    `初始未读集合大小（${initialUnreadIds.length}）应与 unreadCount（${initialUnread}）一致`,
  )
  Object.assign(state.notif, {
    captured: true,
    restored: false,
    account: login,
    initialUnreadIds,
    initialUnread,
    initialTotal,
  })
  log(`通知初始状态：total=${initialTotal} unread=${initialUnread} unreadIds=[${initialUnreadIds.join(',')}]`)

  if (initialTotal === 0) {
    state.notif.restored = true
    for (const id of ['N-01', 'N-02', 'N-03', 'N-04', 'N-05', 'N-06', 'N-07', 'N-08']) {
      skip(id, STUDENT_SKIP_NAMES[id], '所选演示学生无任何通知记录，无法验证通知读取/已读流程')
    }
    await check('N-09', STUDENT_SKIP_NAMES['N-09'], async () => {
      const status = await logoutUI(page)
      eq(status, 204, '学生退出状态码')
      await expectMe401(page, '学生退出后')
      return '退出 → /login；/me 401'
    })
    await context.close().catch(() => {})
    return
  }

  await check('N-01', STUDENT_SKIP_NAMES['N-01'], async () => {
    let unread = await getUnread(page)
    if (unread === 0) {
      // 初始全部已读：在通知中心用「标记未读」制造一条未读，验证铃铛与单条/全部已读链路
      const center = await openNotificationCenter(page)
      eq(center.status, 200, '通知中心状态码')
      await page.locator('.list-card').waitFor({ state: 'visible', timeout: 8000 })
      unread = await markOneUnreadInCenter(page)
      eq(unread, 1, '标记未读后 unread-count')
    }
    state.notif.unreadAfterPrepare = unread
    await page.goto(BASE + '/student', { waitUntil: 'domcontentloaded' })
    await page.locator('.topbar__bell').waitFor({ state: 'visible', timeout: 8000 })
    await waitBell(page, unread)
    const topbar = await topbarInfo(page)
    includes(topbar.bellLabel, `${unread} 条未读`, '铃铛 aria-label 未读数')
    ok(topbar.bellDot, '存在未读时铃铛应显示红点')
    await shot(page, 'student-bell-unread')
    return `unread=${unread}；铃铛 aria-label「${topbar.bellLabel}」+ 红点`
  })

  await check('N-02', STUDENT_SKIP_NAMES['N-02'], async () => {
    const unread = await getUnread(page)
    const panelResp = await withResponse(
      page,
      matchApi('GET', '/notifications', { limit: 50 }),
      () => page.locator('.topbar__bell').click(),
    )
    eq(panelResp.status(), 200, '公告弹层列表状态码')
    const payload = await panelResp.json()
    state.notif.panelItems = payload.items || []
    const panel = page.locator('.notice-panel-dialog:visible').first()
    await panel.waitFor({ state: 'visible', timeout: 8000 })
    const headerText = (await panel.locator('.notice-head').innerText()).replace(/\s+/g, ' ')
    includes(headerText, '公告', '公告弹层标题')
    includes(headerText, `${unread} 未读`, '公告弹层未读数')
    const rows = panel.locator('button.notice-row')
    await rows.first().waitFor({ state: 'visible', timeout: 8000 })
    ok((await rows.count()) > 0, '公告弹层应有公告行')
    const unreadRows = panel.locator('.notice-row--unread')
    ok((await unreadRows.count()) >= 1, '公告弹层应至少有 1 条未读')
    const firstLabel = await unreadRows.first().getAttribute('aria-label')
    ok(firstLabel?.startsWith('未读公告：'), `未读公告 aria-label 异常：${firstLabel}`)
    await shot(page, 'student-notification-panel')
    return `rows=${await rows.count()}（接口 ${payload.items?.length}），header「${headerText.slice(0, 40)}」`
  })

  await check('N-03', STUDENT_SKIP_NAMES['N-03'], async () => {
    const items = state.notif.panelItems || []
    const target =
      items.find((item) => !item.read && typeof item.link === 'string' && item.link.startsWith('/')) ||
      items.find((item) => !item.read)
    ok(target, '公告弹层中应存在未读公告')
    state.notif.target = target
    const unreadBefore = await getUnread(page)
    const panel = page.locator('.notice-panel-dialog:visible').first()
    const targetRow = panel.locator('button.notice-row').filter({ hasText: target.title }).first()
    await targetRow.waitFor({ state: 'visible', timeout: 6000 })
    await targetRow.click()

    const detail = page.locator('.notice-detail-dialog:visible').first()
    await detail.waitFor({ state: 'visible', timeout: 6000 })
    eq((await detail.locator('.notice-detail__title').innerText()).trim(), target.title, '公告详情标题')
    const pill = (await detail.locator('.detail-head__state .state-pill').innerText()).trim()
    eq(pill, '未读', '打开详情时状态应为未读（不自动已读）')
    const typeText = (await detail.locator('.notice-detail__type').innerText()).trim()
    includes(typeText, '类型：', '公告详情类型行')
    const contentText = (await detail.locator('.notice-detail__content').innerText()).trim()
    ok(contentText.length > 0, '公告详情应展示内容或“暂无详细内容”')
    if (target.content && target.content.trim()) includes(contentText, target.content.trim(), '公告详情内容')
    const unreadAfter = await getUnread(page)
    eq(unreadAfter, unreadBefore, '仅打开详情不应改变未读数')
    const rowClass = await targetRow.getAttribute('class')
    ok(rowClass?.includes('notice-row--unread'), '打开详情后弹层列表仍应为未读')
    await shot(page, 'student-notification-detail-unread')
    return `详情标题「${target.title}」；状态未读；未读数保持 ${unreadBefore}`
  })

  await check('N-04', STUDENT_SKIP_NAMES['N-04'], async () => {
    const target = state.notif.target
    ok(target, '缺少目标公告')
    const unreadBefore = await getUnread(page)
    const detail = page.locator('.notice-detail-dialog:visible').first()
    const readResp = await withResponse(
      page,
      matchApi('POST', `/notifications/${target.id}/read`),
      () => detail.locator('.notice-detail__actions button', { hasText: '标记已读' }).first().click(),
    )
    eq(readResp.status(), 200, '标记已读状态码')
    const readBody = await readResp.json()
    eq(readBody?.read, true, '标记已读响应 read')
    await page.waitForFunction(
      () =>
        document.querySelector('.notice-detail-dialog .detail-head__state .state-pill')?.textContent?.trim() ===
        '已读',
      null,
      { timeout: 8000 },
    )
    const expectedUnread = unreadBefore - 1
    await waitBell(page, expectedUnread)
    eq(await getUnread(page), expectedUnread, '标记已读后 unread-count')
    const actions = (await detail.locator('.notice-detail__actions').innerText()).replace(/\s+/g, ' ').trim()
    const hasLink = typeof target.link === 'string' && target.link.startsWith('/')
    if (hasLink) {
      includes(actions, '前往查看', '已读且含站内链接时显示“前往查看”')
      const linkButton = detail.locator('.notice-detail__actions button', { hasText: '前往查看' }).first()
      ok(await linkButton.isEnabled(), '“前往查看”按钮应可用')
    } else {
      includes(actions, '已读', '无站内链接时显示禁用“已读”')
      ok(
        await detail.locator('.notice-detail__actions button[disabled]', { hasText: '已读' }).count(),
        '无站内链接时“已读”按钮应为禁用态',
      )
    }
    const panel = page.locator('.notice-panel-dialog:visible').first()
    const row = panel.locator('button.notice-row').filter({ hasText: target.title }).first()
    const rowClass = (await row.getAttribute('class')) || ''
    ok(!rowClass.includes('notice-row--unread'), '标记已读后弹层行应取消未读样式')
    await shot(page, 'student-notification-detail-read')
    return `POST 200 read=true；未读 ${unreadBefore}→${expectedUnread}；铃铛/弹层同步；按钮态正确`
  })

  await check('N-05', STUDENT_SKIP_NAMES['N-05'], async () => {
    const detail = page.locator('.notice-detail-dialog:visible').first()
    await detail.locator('.detail-head button[aria-label="关闭公告"]').click()
    await page.locator('.notice-detail-dialog:visible').waitFor({ state: 'hidden', timeout: 6000 })
    const panel = page.locator('.notice-panel-dialog:visible').first()
    await panel.waitFor({ state: 'visible', timeout: 6000 })
    await panel.locator('.notice-head button[aria-label="关闭公告"]').click()
    await page.locator('.notice-panel-dialog:visible').waitFor({ state: 'hidden', timeout: 6000 })
    await page.waitForFunction(
      () => document.activeElement === document.querySelector('.topbar__bell'),
      null,
      { timeout: 6000 },
    )

    const reopenResp = await withResponse(
      page,
      matchApi('GET', '/notifications', { limit: 50 }),
      () => page.locator('.topbar__bell').click(),
    )
    eq(reopenResp.status(), 200, '重开公告弹层列表状态码')
    const panelAgain = page.locator('.notice-panel-dialog:visible').first()
    await panelAgain.waitFor({ state: 'visible', timeout: 6000 })
    const centerResp = await withResponse(
      page,
      matchApi('GET', '/notifications', { page: 1, size: 10, unreadOnly: null }),
      () => panelAgain.locator('.notice-foot__link').click(),
    )
    eq(centerResp.status(), 200, '通知中心列表状态码')
    await waitForPath(page, '/notifications')
    await page.waitForFunction(
      () =>
        !!document.querySelector('.list-card') ||
        !!document.querySelector('.state-panel--empty') ||
        !!document.querySelector('.state-panel--error'),
      null,
      { timeout: 8000 },
    )
    await page.locator('.notice-panel-dialog:visible').waitFor({ state: 'hidden', timeout: 6000 })
    eq(await page.locator('.notice-panel-dialog:visible').count(), 0, '进入通知中心后公告弹层应关闭')
    state.notif.centerBody = await centerResp.json()
    await shot(page, 'student-notification-center')
    return '关闭详情→关闭弹层→焦点回铃铛；重开→“查看全部通知”→ /notifications'
  })

  await check('N-06', STUDENT_SKIP_NAMES['N-06'], async () => {
    await page.locator('.list-card').waitFor({ state: 'visible', timeout: 8000 })
    let info = await apiCall(page, 'GET', '/notifications?page=1&size=10')
    eq(info.status, 200, '通知中心列表状态码')
    let total = info.body?.total ?? 0
    let unread = info.body?.unreadCount ?? 0
    eq(total, state.notif.initialTotal, '通知总数不应因已读操作变化')
    await page.waitForFunction(
      ({ t, u }) => {
        const el = document.querySelector('.list-card__counts')
        return (
          !!el &&
          el.innerText.includes(`共 ${t} 条`) &&
          el.innerText.includes(`未读 ${u} 条（全部通知）`)
        )
      },
      { t: total, u: unread },
      { timeout: 8000 },
    )

    if (unread === 0) {
      // 详情里已把唯一未读标为已读：在通知中心“标记未读”制造 1 条未读，再验证未读筛选与全部已读。
      // 若刚标已读的是初始未读项，优先把它标回未读，使全部已读后再恢复时 read_at 与初始一致。
      const prefer = state.notif.target && state.notif.initialUnreadIds.includes(state.notif.target.id)
        ? [state.notif.target.title]
        : []
      unread = await markOneUnreadInCenter(page, prefer)
      eq(unread, 1, '标记未读后 unread-count')
    }

    const tabLabels = await page.locator('.filter-tabs .el-tabs__item').allInnerTexts()
    ok(
      tabLabels.some((label) => label.includes('未读') && label.includes(String(unread))),
      `未读页签应显示全局未读数 ${unread}：${JSON.stringify(tabLabels)}`,
    )

    const unreadResp = await withResponse(
      page,
      matchApi('GET', '/notifications', { page: 1, size: 10, unreadOnly: 'true' }),
      () => page.locator('.filter-tabs .el-tabs__item', { hasText: '未读' }).first().click(),
    )
    eq(unreadResp.status(), 200, '未读筛选状态码')
    const unreadBody = await unreadResp.json()
    eq(unreadBody.total, unread, '未读筛选 total')
    eq(unreadBody.unreadCount, unread, '未读筛选 unreadCount')
    ok(unreadBody.items.every((item) => item.read === false), '未读筛选结果应全部未读')
    await page.waitForFunction(
      (u) => {
        const el = document.querySelector('.list-card__counts')
        return !!el && el.innerText.includes(`共 ${u} 条`)
      },
      unread,
      { timeout: 8000 },
    )
    const unreadRows = page.locator('.notice-list li.notice-row')
    eq(await unreadRows.count(), Math.min(unread, 10), '未读页签行数')
    eq(await page.locator('.notice--unread').count(), Math.min(unread, 10), '未读页签行应为未读态')
    await shot(page, 'student-notification-center-unread')

    const markAllResp = await withResponse(
      page,
      matchApi('POST', '/notifications/read-all'),
      () => page.locator('.mark-all').first().click(),
    )
    eq(markAllResp.status(), 200, '全部已读状态码')
    const markAllBody = await markAllResp.json()
    eq(markAllBody?.marked, unread, '全部已读 marked 数')
    await waitToast(page, `已标记 ${markAllBody.marked} 条通知为已读`)
    await waitText(page, '当前筛选下没有通知')
    eq(await page.locator('.list-card').count(), 0, '全部已读后未读页签应显示空态')
    ok(
      (await page.locator('button', { hasText: '清除筛选' }).count()) > 0,
      '未读空态应提供“清除筛选”',
    )
    await shot(page, 'student-notification-center-empty')

    const clearResp = await withResponse(
      page,
      matchApi('GET', '/notifications', { page: 1, size: 10, unreadOnly: null }),
      () => page.locator('button', { hasText: '清除筛选' }).first().click(),
    )
    eq(clearResp.status(), 200, '清除筛选状态码')
    await page.locator('.list-card').waitFor({ state: 'visible', timeout: 8000 })
    await page.waitForFunction(
      (t) => {
        const el = document.querySelector('.list-card__counts')
        return !!el && el.innerText.includes(`共 ${t} 条`) && el.innerText.includes('未读 0 条（全部通知）')
      },
      total,
      { timeout: 8000 },
    )
    eq(await page.locator('.notice--unread').count(), 0, '全部已读后不应存在未读行')
    eq(await page.locator('.mark-all').first().isDisabled(), true, '全部已读后“全部已读”按钮应禁用')
    const centerData = await clearResp.json()
    state.notif.sampleReadId = centerData.items?.[0]?.id ?? null
    state.notif.centerTotal = total
    await shot(page, 'student-notification-center-all-read')
    return `total=${total}；未读筛选 ${unread} 条；全部已读 marked=${markAllBody.marked}；清除筛选后未读 0`
  })

  await check('N-07', STUDENT_SKIP_NAMES['N-07'], async () => {
    const readAllAgain = await apiCall(page, 'POST', '/notifications/read-all')
    eq(readAllAgain.status, 200, '重复全部已读状态码')
    eq(readAllAgain.body?.marked, 0, '重复全部已读应 marked=0')
    const sampleId = state.notif.sampleReadId
    ok(sampleId, '缺少用于单条幂等验证的已读通知 ID')
    const first = await apiCall(page, 'POST', `/notifications/${sampleId}/read`)
    eq(first.status, 200, '重复单条已读状态码（第一次）')
    eq(first.body?.read, true, '重复单条已读 read（第一次）')
    const second = await apiCall(page, 'POST', `/notifications/${sampleId}/read`)
    eq(second.status, 200, '重复单条已读状态码（第二次）')
    eq(second.body?.read, true, '重复单条已读 read（第二次）')
    eq(await getUnread(page), 0, '幂等操作后未读数仍为 0')
    return `read-all 再次调用 marked=0；通知 ${sampleId} 连续 read 两次均 200/read=true`
  })

  await check('N-08', STUDENT_SKIP_NAMES['N-08'], async () => {
    const restored = await restoreNotificationState(page)
    ok(
      restored.exact,
      `未读集合未恢复：初始 [${state.notif.initialUnreadIds.join(',')}]，恢复后 [${restored.afterIds.join(',')}]`,
    )
    eq(restored.unreadNow, state.notif.initialUnread, '恢复后 unread-count')

    const reloadResp = await withResponse(
      page,
      matchApi('GET', '/notifications', { page: 1, size: 10, unreadOnly: null }),
      () => page.reload({ waitUntil: 'domcontentloaded' }),
    )
    eq(reloadResp.status(), 200, '恢复后刷新通知状态码')
    const reloadBody = await reloadResp.json()
    eq(reloadBody.total, state.notif.initialTotal, '恢复后通知总数')
    eq(reloadBody.unreadCount, state.notif.initialUnread, '恢复后 unreadCount')
    await page.waitForFunction(
      ({ t, u }) => {
        if (t === 0) return document.body.innerText.includes('暂无通知')
        const el = document.querySelector('.list-card__counts')
        return (
          !!el &&
          el.innerText.includes(`共 ${t} 条`) &&
          el.innerText.includes(`未读 ${u} 条（全部通知）`)
        )
      },
      { t: state.notif.initialTotal, u: state.notif.initialUnread },
      { timeout: 8000 },
    )
    await shot(page, 'student-notification-restored')
    return `未读集合与计数已恢复为初始：total=${state.notif.initialTotal} unread=${state.notif.initialUnread} ids=[${restored.afterIds.join(',')}]`
  })

  await check('N-09', STUDENT_SKIP_NAMES['N-09'], async () => {
    if (state.notif.captured && !state.notif.restored) {
      // N-08 失败时在登出前再做一次恢复，避免留下已读污染
      await restoreNotificationState(page).catch((error) => {
        state.notes.push(`N-09 登出前恢复通知未读状态失败：${error?.message || error}`)
      })
    }
    const status = await logoutUI(page)
    eq(status, 204, '学生退出状态码')
    await expectMe401(page, '学生退出后')
    return '退出 → /login；/me 401'
  })

  await context.close().catch(() => {})
  state.student = null
}

// ---------------------------------------------------------------------------
// 阶段 C：清理临时账号、停用账号 401、审计核对、管理员退出
// ---------------------------------------------------------------------------
async function findTempUser(page) {
  const response = await apiCall(
    page,
    'GET',
    `/admin/users?keyword=${encodeURIComponent(TEMP_LOGIN)}&page=1&size=20`,
  )
  if (response.status !== 200) throw new Error(`查询临时账号失败 HTTP ${response.status}`)
  return (response.body?.items || []).find((user) => user.login === TEMP_LOGIN) || null
}

/**
 * 安全兜底清理：独立管理员上下文查询/恢复/停用临时账号。
 * 正常流程下 C-01 已停用临时账号且显示名/口令已恢复，本函数只做核对；失败场景下尽量恢复并停用。
 */
async function cleanupTempAccount() {
  const result = {
    login: TEMP_LOGIN,
    existed: false,
    disabled: false,
    displayName: null,
    passwordState: 'unknown',
    actions: [],
    error: null,
  }
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'zh-CN' })
  const page = await context.newPage()
  attachDiagnostics(page, 'cleanup')
  currentPage = page
  try {
    await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' })
    const loginResult = await fillAndSubmitLogin(page, 'admin', DEMO_PASSWORD)
    if (loginResult.status !== 200) {
      result.error = `清理用管理员登录失败 HTTP ${loginResult.status}`
      return result
    }
    await page.waitForURL((url) => url.pathname !== '/login', { timeout: 10000 }).catch(() => {})
    let user = await findTempUser(page)
    if (!user) return result
    result.existed = true
    result.disabled = user.enabled === false
    result.displayName = user.displayName
    // 正常流程下 C-01 之前已把口令改回初始值并验证可登录；若账号已停用，可认定口令为初始值。
    if (!user.enabled) result.passwordState = 'initial'

    if (user.enabled) {
      // 仅在主流程失败、账号仍启用时尝试恢复显示名/口令，再停用
      const tempCtx = await browser.newContext({ viewport: VIEWPORT, locale: 'zh-CN' })
      const tempPage = await tempCtx.newPage()
      attachDiagnostics(tempPage, 'cleanup-temp')
      currentPage = tempPage
      try {
        let loggedInWith = null
        for (const candidate of [TEMP_INITIAL_PASSWORD, TEMP_NEW_PASSWORD]) {
          await tempPage.goto(BASE + '/login', { waitUntil: 'domcontentloaded' })
          const attempt = await fillAndSubmitLogin(tempPage, TEMP_LOGIN, candidate)
          if (attempt.status === 200) {
            loggedInWith = candidate
            break
          }
        }
        if (loggedInWith) {
          result.passwordState = loggedInWith === TEMP_INITIAL_PASSWORD ? 'initial' : 'new'
          await tempPage.waitForURL((url) => url.pathname !== '/login', { timeout: 10000 }).catch(() => {})
          const me = await apiCall(tempPage, 'GET', '/me')
          if (me.status === 200 && me.body) {
            result.displayName = me.body.displayName
            if (me.body.displayName !== TEMP_NAME) {
              const restoreName = await apiCall(tempPage, 'PATCH', '/me/profile', {
                displayName: TEMP_NAME,
              })
              if (restoreName.status === 200) {
                result.displayName = TEMP_NAME
                result.actions.push('restore-display-name')
              }
            }
            if (loggedInWith !== TEMP_INITIAL_PASSWORD) {
              const restorePassword = await apiCall(tempPage, 'PUT', '/me/password', {
                currentPassword: TEMP_NEW_PASSWORD,
                newPassword: TEMP_INITIAL_PASSWORD,
                confirmPassword: TEMP_INITIAL_PASSWORD,
              })
              if (restorePassword.status === 204) {
                result.passwordState = 'initial'
                result.actions.push('restore-password')
              }
            }
          }
          await apiCall(tempPage, 'DELETE', '/sessions/current').catch(() => null)
        } else {
          result.actions.push('temp-login-unavailable')
        }
      } finally {
        await tempCtx.close().catch(() => {})
      }

      user = await findTempUser(page)
      if (user && user.enabled) {
        const disableResp = await apiCall(page, 'PATCH', `/admin/users/${user.id}/enabled`, {
          enabled: false,
        })
        if (disableResp.status === 200 && disableResp.body?.enabled === false) {
          result.actions.push('disable-account')
        } else {
          result.error = `停用临时账号失败 HTTP ${disableResp.status}`
        }
      }
      user = await findTempUser(page)
      result.disabled = user ? user.enabled === false : false
      result.displayName = user?.displayName ?? result.displayName
    }
  } catch (error) {
    result.error = String(error?.message || error)
  } finally {
    currentPage = page
    await apiCall(page, 'DELETE', '/sessions/current').catch(() => null)
    await context.close().catch(() => {})
  }
  return result
}

const CLEANUP_SKIP_NAMES = {
  'C-01': '管理员在账号管理停用临时账号（PATCH 200、状态已停用、API enabled=false）',
  'T-23': '停用账号登录被拒：401 ACCOUNT_DISABLED 并提示',
  'C-02': '审计留痕与敏感回显检查（导入/导出/显示名/改密）',
  'C-03': '管理员退出登录：DELETE 204 → /login；/me 401',
}

async function runCleanupPhase(admin) {
  log('=== 阶段 C：清理与审计 ===')
  if (!state.tempCreated) {
    await skipRange(['C-01', 'T-23', 'C-02'], CLEANUP_SKIP_NAMES, '临时账号未创建，清理无需执行')
    // 仍需管理员退出
    if (admin && !admin.isClosed()) {
      await check('C-03', CLEANUP_SKIP_NAMES['C-03'], async () => {
        await admin.goto(BASE + '/admin', { waitUntil: 'domcontentloaded' })
        await admin.locator('.topbar').waitFor({ state: 'visible' })
        const status = await logoutUI(admin)
        eq(status, 204, '管理员退出状态码')
        await expectMe401(admin, '管理员退出后')
        return '退出 → /login；/me 401'
      })
    }
    return
  }

  await check('C-01', CLEANUP_SKIP_NAMES['C-01'], async () => {
    const listResp = await withResponse(
      admin,
      matchApi('GET', '/admin/users', { page: 1, size: 20 }),
      () => admin.goto(BASE + '/admin/users', { waitUntil: 'domcontentloaded' }),
    )
    eq(listResp.status(), 200, '账号管理列表状态码')
    await admin.locator('input[placeholder="搜索姓名或账号"]').waitFor({ state: 'visible', timeout: 8000 })
    const searchResp = await withResponse(
      admin,
      matchApi('GET', '/admin/users', { keyword: TEMP_LOGIN }),
      () => admin.locator('input[placeholder="搜索姓名或账号"]').fill(TEMP_LOGIN),
    )
    eq(searchResp.status(), 200, '搜索临时账号状态码')
    const row = admin.locator('tbody tr', { hasText: TEMP_LOGIN }).first()
    await row.waitFor({ state: 'visible', timeout: 8000 })
    await row.locator('button', { hasText: '停用账号' }).first().click()
    const box = admin.locator('.el-message-box:visible').first()
    await box.waitFor({ state: 'visible', timeout: 6000 })
    const boxText = (await box.innerText()).replace(/\s+/g, ' ')
    includes(boxText, '停用账号', '停用确认框标题')
    includes(boxText, TEMP_LOGIN, '停用确认框账号')
    const patchResp = await withResponse(
      admin,
      matchApi('PATCH', `/admin/users/${state.tempUserId}/enabled`),
      () => box.locator('.el-message-box__btns button', { hasText: '确认停用' }).first().click(),
    )
    eq(patchResp.status(), 200, '停用账号状态码')
    const patchBody = await patchResp.json()
    eq(patchBody?.enabled, false, '停用账号响应 enabled')
    await admin.waitForFunction(
      (login) => {
        const rows = Array.from(document.querySelectorAll('tbody tr'))
        const target = rows.find((item) => item.innerText.includes(login))
        return !!target && target.innerText.includes('已停用')
      },
      TEMP_LOGIN,
      { timeout: 8000 },
    )
    const user = await findTempUser(admin)
    eq(user?.enabled, false, 'API 核对临时账号 enabled=false')
    await shot(admin, 'admin-temp-disabled')
    return `user id=${state.tempUserId} 已停用；列表/API 均显示已停用`
  })

  state.cleanupResult = await cleanupTempAccount()
  state.cleanupDone = state.cleanupResult?.disabled === true
  log(`清理核对：${JSON.stringify(state.cleanupResult)}`)

  await check('T-23', CLEANUP_SKIP_NAMES['T-23'], async () => {
    ok(
      state.cleanupResult?.existed && state.cleanupResult?.disabled,
      `临时账号未处于停用状态：${JSON.stringify(state.cleanupResult)}`,
    )
    const context = await browser.newContext({ viewport: VIEWPORT, locale: 'zh-CN' })
    const page = await context.newPage()
    attachDiagnostics(page, 'disabled')
    currentPage = page
    try {
      await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' })
      const { result, alert } = await expectLoginFailure(page, TEMP_LOGIN, TEMP_INITIAL_PASSWORD, {
        expectedCode: 'ACCOUNT_DISABLED',
        alertText: '账号已停用，请联系管理员',
      })
      await shot(page, 'login-disabled-account')
      return `停用账号登录 ${result.status} ${result.body?.code}；提示「${alert.slice(0, 40)}」`
    } finally {
      await context.close().catch(() => {})
    }
  })

  await check('C-02', CLEANUP_SKIP_NAMES['C-02'], async () => {
    currentPage = admin
    const auditResp = await apiCall(admin, 'GET', '/admin/audit?limit=150')
    eq(auditResp.status, 200, '审计日志接口状态码')
    const logs = Array.isArray(auditResp.body) ? auditResp.body : []
    ok(logs.length > 0, '审计日志不应为空')
    const byAction = (action) => logs.filter((item) => item.action === action)
    const importLogs = byAction('USER_IMPORT')
    ok(importLogs.length >= 1, '应存在 USER_IMPORT 审计')
    includes(importLogs[0].reason || '', '成功创建 1 个', 'USER_IMPORT 审计原因')
    includes(importLogs[0].reason || '', '跳过无效行 3 个', 'USER_IMPORT 审计原因')
    const exportLogs = byAction('NATIONAL_EXPORT')
    ok(exportLogs.length >= 1, '应存在 NATIONAL_EXPORT 审计')
    includes(exportLogs[0].reason || '', '导出国标上报样例 CSV', 'NATIONAL_EXPORT 审计原因')
    includes(exportLogs[0].reason || '', '批次=', 'NATIONAL_EXPORT 审计原因')
    const nameLogs = byAction('USER_DISPLAY_NAME_UPDATE')
    ok(nameLogs.length >= 2, `USER_DISPLAY_NAME_UPDATE 应至少 2 条（修改+恢复），实际 ${nameLogs.length}`)
    const passwordLogs = byAction('USER_PASSWORD_CHANGE')
    ok(passwordLogs.length >= 2, `USER_PASSWORD_CHANGE 应至少 2 条（改新+改回），实际 ${passwordLogs.length}`)
    const auditText = JSON.stringify(logs)
    for (const secretValue of [TEMP_INITIAL_PASSWORD, TEMP_NEW_PASSWORD]) {
      ok(!auditText.includes(secretValue), '审计日志不应包含明文口令')
    }
    ok(!/BCrypt|\$2[aby]\$\d\d\$/.test(auditText), '审计日志不应包含密码哈希')
    return `USER_IMPORT=${importLogs.length}、NATIONAL_EXPORT=${exportLogs.length}、USER_DISPLAY_NAME_UPDATE=${nameLogs.length}、USER_PASSWORD_CHANGE=${passwordLogs.length}；无明文口令/哈希`
  })

  await check('C-03', CLEANUP_SKIP_NAMES['C-03'], async () => {
    currentPage = admin
    if (new URL(admin.url()).pathname === '/login') {
      throw new Error('管理员页面已在登录页，无法执行退出确认')
    }
    const status = await logoutUI(admin)
    eq(status, 204, '管理员退出状态码')
    await expectMe401(admin, '管理员退出后')
    return '退出 → /login；/me 401'
  })
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------
let browser = null
let fatalError = null
let adminContext = null
let adminPage = null

async function main() {
  log(`D1 认证/账户/通知/导入导出 E2E 开始；RUN_ID=${RUN_ID}；BASE=${BASE}`)
  log(`证据目录：${EVIDENCE_DIR}`)
  log(`临时账号（本次导入创建）：${TEMP_LOGIN}（显示名 ${TEMP_NAME}）`)
  state.protectedSnapshotBefore = snapshotProtectedEvidence()
  log(`旧证据保护快照：docs/evidence 非 team/ 区域共 ${Object.keys(state.protectedSnapshotBefore).length} 个文件`)

  // 浏览器
  const candidates = [
    process.env.EDGE_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ].filter(Boolean)
  const executablePath = candidates.find((item) => fs.existsSync(item))
  if (!executablePath) throw new Error('未找到 Edge/Chrome，可通过 EDGE_PATH 指定浏览器路径')
  browser = await chromium.launch({ executablePath, headless: HEADLESS, args: ['--no-sandbox'] })
  log(`浏览器：${executablePath}（headless=${HEADLESS}）`)

  // 匿名阶段
  await runAnonymousPhase()

  // 管理员上下文（预检 + 导入导出 + 清理 + 退出）
  adminContext = await browser.newContext({ viewport: VIEWPORT, locale: 'zh-CN', acceptDownloads: true })
  adminPage = await adminContext.newPage()
  attachDiagnostics(adminPage, 'admin')
  currentPage = adminPage
  await runAdminPreflight(adminPage)

  if (!state.preflightOk) {
    const remaining = [
      'M-01', 'M-02', 'M-03', 'M-04',
      ...Object.keys(TEMP_SKIP_NAMES),
      'E-01', 'E-02', 'E-03', 'E-04', 'E-05',
      ...Object.keys(STUDENT_SKIP_NAMES),
      ...Object.keys(CLEANUP_SKIP_NAMES),
    ]
    await skipRange(remaining, {}, '预检失败（旧 jar/旧前端/管理员登录失败），未执行写操作')
    return
  }

  await runAdminImportExport(adminPage)
  await runTempAccountPhase()
  await runTeacherPhase()

  try {
    await runStudentNotificationPhase()
  } catch (error) {
    // 学生阶段结构异常时尽量恢复通知未读状态，避免留下已读污染
    fatalError = fatalError || error
    log(`学生/通知阶段异常：${error?.message || error}`)
    recordCheck('S-FATAL', '学生/通知阶段结构性异常', 'FAIL', String(error?.message || error))
  }

  await runCleanupPhase(adminPage)
  await adminContext.close().catch(() => {})
  adminContext = null
  adminPage = null
}

// 安全兜底：主流程异常时清理临时账号与通知未读状态
async function safetyCleanup() {
  try {
    if (state.tempCreated && !state.cleanupDone) {
      log('安全兜底：主流程未完成，尝试恢复并停用临时账号…')
      state.cleanupResult = await cleanupTempAccount()
      state.cleanupDone = true
      log(`安全兜底清理：${JSON.stringify(state.cleanupResult)}`)
    }
  } catch (error) {
    log(`安全兜底清理异常：${error?.message || error}`)
    state.notes.push(`安全兜底清理异常：${error?.message || error}`)
  }
  try {
    if (state.notif.captured && !state.notif.restored && state.student?.page && !state.student.page.isClosed()) {
      const page = state.student.page
      const restored = await restoreNotificationState(page)
      state.notes.push(
        restored.exact
          ? `安全兜底：通知未读集合已恢复（${restored.afterIds.join(',') || '空'}）`
          : `安全兜底：通知未读集合未能精确恢复（初始 ${state.notif.initialUnreadIds.join(',')} / 当前 ${restored.afterIds.join(',')}）`,
      )
      log(state.notes[state.notes.length - 1])
    }
  } catch (error) {
    state.notes.push(`安全兜底恢复通知未读状态异常：${error?.message || error}`)
    log(`安全兜底恢复通知未读状态异常：${error?.message || error}`)
  }
}

async function finalChecks() {
  log('=== 阶段 Z：全局诊断与旧证据保护 ===')
  await check('Z-01', '无未预期 console/page error（仅允许已登记 401/403/422 网络日志）', async () => {
    ok(pageErrors.length === 0, `存在 pageerror：${JSON.stringify(pageErrors.slice(0, 5))}`)
    ok(
      unexpectedConsoleErrors.length === 0,
      `存在未预期 console error：${JSON.stringify(unexpectedConsoleErrors.slice(0, 5))}`,
    )
    return `pageerror=0；未预期 console error=0；预期内 401/403/422 控制台日志 ${expectedConsoleErrors.length} 条（已在 result.json 登记）`
  })

  await check('Z-02', '旧审计证据无覆盖：历史审计证据前后快照一致（排除当前全链路/UI 审计/A17 运行区）', async () => {
    state.protectedSnapshotAfter = snapshotProtectedEvidence()
    const changed = diffSnapshots(state.protectedSnapshotBefore || {}, state.protectedSnapshotAfter)
    ok(
      changed.length === 0,
      `受保护旧审计证据发生变化（${changed.length} 个文件）：${changed.slice(0, 10).join(', ')}`,
    )
    return `保护文件 ${Object.keys(state.protectedSnapshotAfter).length} 个前后一致；本脚本仅写入 ${path.relative(ROOT, EVIDENCE_DIR).replace(/\\/g, '/')}`
  })
}

async function writeResult() {
  const passed = checks.filter((item) => item.status === 'PASS').length
  const failed = checks.filter((item) => item.status === 'FAIL').length
  const skipped = checks.filter((item) => item.status === 'SKIP').length
  const finishedAt = new Date().toISOString()
  const result = {
    runId: RUN_ID,
    startedAt: STARTED_AT,
    finishedAt,
    baseUrl: BASE,
    browser: { headless: HEADLESS },
    evidenceDir: path.relative(ROOT, EVIDENCE_DIR).replace(/\\/g, '/'),
    preflightOk: state.preflightOk,
    summary: { total: checks.length, passed, failed, skipped },
    checks,
    residue: {
      tempAccount: {
        login: TEMP_LOGIN,
        userId: state.tempUserId,
        displayName: state.cleanupResult?.displayName ?? null,
        disabled: state.cleanupResult?.disabled ?? false,
        passwordState: state.cleanupResult?.passwordState ?? 'unknown',
        note: '账号无删除接口：导入创建的临时账号在验证后停用，作为可接受的残留；显示名/口令已恢复为初始值。',
      },
      cleanup: state.cleanupResult,
      notifications: {
        account: state.notif.account ?? null,
        initialTotal: state.notif.initialTotal,
        initialUnread: state.notif.initialUnread,
        initialUnreadIds: state.notif.initialUnreadIds,
        restored: state.notif.restored,
        note: '脚本结束前按初始未读集合恢复；只读/未读切换不新增通知，总数不变。',
      },
      auditLogs: '追加式残留：USER_IMPORT / NATIONAL_EXPORT / USER_DISPLAY_NAME_UPDATE / USER_PASSWORD_CHANGE 及停用账号等审计日志为预期记录，不清理。',
      batchesAndTests: '未创建批次/成绩/报告，未触发发布/补测/免测审核，未产生业务数据变更。',
      notes: state.notes,
    },
    export: state.export,
    evidence: {
      screenshots,
      downloads,
      logs: [
        path.relative(ROOT, path.join(EVIDENCE_DIR, `run-${RUN_ID}.log`)).replace(/\\/g, '/'),
        path.relative(ROOT, path.join(EVIDENCE_DIR, `result-${RUN_ID}.json`)).replace(/\\/g, '/'),
      ],
    },
    diagnostics: {
      pageErrors,
      unexpectedConsoleErrors,
      expectedConsoleErrors: expectedConsoleErrors.map((item) => ({ label: item.label, phase: item.phase, text: item.text })),
    },
  }
  const resultPath = path.join(EVIDENCE_DIR, `result-${RUN_ID}.json`)
  fs.writeFileSync(resultPath, JSON.stringify(result, null, 2) + '\n')
  fs.copyFileSync(resultPath, path.join(EVIDENCE_DIR, 'result.json'))
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'run.log'), logLines.join('\n') + '\n')
  return { result, resultPath }
}

let exitCode = 0
try {
  await main()
} catch (error) {
  fatalError = fatalError || error
  log(`FATAL ${error?.stack || error}`)
  recordCheck('FATAL', '未捕获的结构性异常', 'FAIL', String(error?.message || error))
} finally {
  try {
    await safetyCleanup()
  } catch (error) {
    log(`safetyCleanup 异常：${error?.message || error}`)
  }
  try {
    await finalChecks()
  } catch (error) {
    recordCheck('Z-FATAL', '收尾检查异常', 'FAIL', String(error?.message || error))
  }
  for (const context of [
    adminContext,
    state.temp.context,
    state.temp.secondContext,
    state.teacher.context,
    state.student?.context,
  ]) {
    if (context) await context.close().catch(() => {})
  }
  if (browser) await browser.close().catch(() => {})
  try {
    const { result, resultPath } = await writeResult()
    log('')
    log(`结果：PASS=${result.summary.passed} FAIL=${result.summary.failed} SKIP=${result.summary.skipped}（共 ${result.summary.total} 项）`)
    log(`结果 JSON：${path.relative(ROOT, resultPath).replace(/\\/g, '/')}`)
    log(`截图 ${screenshots.length} 张；下载 ${downloads.length} 个；预期内控制台日志 ${expectedConsoleErrors.length} 条；未预期 console error ${unexpectedConsoleErrors.length} 条；pageerror ${pageErrors.length} 条`)
    if (state.cleanupResult) log(`临时账号残留：${JSON.stringify(state.cleanupResult)}`)
    if (state.notif.initialTotal > 0) {
      log(`通知恢复：initialUnread=${state.notif.initialUnread} restored=${state.notif.restored}`)
    }
    for (const item of checks.filter((entry) => entry.status !== 'PASS')) {
      log(`${item.status} ${item.id} ${item.name} — ${item.detail}`)
    }
    exitCode = result.summary.failed > 0 ? 1 : 0
  } catch (error) {
    console.error('写入结果失败：', error)
    exitCode = 2
  }
}
if (fatalError && exitCode === 0) exitCode = 1
process.exitCode = exitCode
