/**
 * 阶段 D E2E：认证、会话、角色边界与个人中心冒烟（只准备脚本，默认不改演示账号资料）
 *
 * 用途：
 *  - 覆盖当前工作区已实现的登录/退出、默认落地页、登录 redirect 回跳/回落、
 *    三角色页面与接口越权、退出与清 Cookie 后的 401 处理、前端 403 页、
 *    多标签页会话校验，以及 /account 的加载、展示与输入校验。
 *  - 不重复管理员/教师/学生业务模块功能检查；只做浏览器与接口冒烟。
 *
 * 前置条件（运行前由串行执行者确认）：
 *  - 已按阶段 B/C 完成 health_check 演示库 seed，后端 18080、前端 5173 可用；
 *    本脚本默认经 5173 访问 /api/v1（Vite 代理到后端），不直连 18080。
 *  - 演示账号存在且可登录：admin / teacher1 / teacher2 / student_a / student_b / student_c；
 *    密码以 README 或 HC_DEMO_PASSWORD 为准。
 *  - APP_DEMO_ENABLED=true 便于人工排查；本脚本不使用登录页演示卡片，只填账号表单。
 *  - 当前工作区已落地 /account、PATCH /me/profile、PUT /me/password（缺失时本脚本会失败）。
 *  - 运行前确认无其他 Maven / Vitest / E2E / 性能基准占用 3307、18080、5173 等资源。
 *
 * 运行（不要与其他 E2E/Vitest/Maven 并行）：
 *   cd tests/e2e
 *   node full_chain_auth.mjs
 *   # 可选：$env:HC_FRONTEND='http://127.0.0.1:5173'; node full_chain_auth.mjs
 *   # 证据（仅运行时创建/使用目录）：默认 docs/evidence/full-chain-20261227/auth-*.png
 *
 * 环境变量：
 *  - HC_FRONTEND：前端地址，默认 http://127.0.0.1:5173。脚本只访问该地址下的 /api/v1。
 *  - EDGE_PATH：Edge/Chrome 可执行文件；默认探测本机 Edge，找不到时回落 Chrome。
 *  - HC_AUTH_EVIDENCE_DIR：截图输出目录；默认 docs/evidence/full-chain-20261227，
 *    相对路径按项目根目录解析。目录只在首次截图时创建，不预创建。
 *  - HC_DEMO_PASSWORD：演示账号密码；默认使用 README 中的演示密码（脚本常量内定义，不在此重复）。
 *  - FULL_CHAIN_MUTATIONS=1：开启个人中心写操作测试（默认关闭）。
 *      · 将 teacher2 显示名改为临时值并恢复；新增 USER_DISPLAY_NAME_UPDATE 审计。
 *      · 默认不修改密码；密码写操作还需要额外设置 FULL_CHAIN_PASSWORD_MUTATION=1。
 *  - FULL_CHAIN_PASSWORD_MUTATION=1：必须同时设置 FULL_CHAIN_MUTATIONS=1，才会临时修改
 *    teacher2 登录密码并恢复。
 *  - HC_E2E_TEMP_PASSWORD：密码写测试的临时值（默认见脚本常量）；不得与原密码相同，长度 8~72。
 *
 * 会修改哪些数据（运行时）：
 *  - 每次登录/退出都会写 LOGIN/LOGOUT 审计；重复运行会持续新增审计记录。
 *  - 默认模式仅做登录/退出、只读接口与页面访问、个人中心前端校验，不修改显示名/密码。
 *  - 清 Cookie 后的 /notifications、/me 等探针均为只读请求。
 *  - FULL_CHAIN_MUTATIONS=1：teacher2 显示名临时修改后再恢复，写 USER_DISPLAY_NAME_UPDATE 审计；
 *    脚本异常退出时可能残留临时显示名，脚本会尝试界面/API 恢复。
 *  - FULL_CHAIN_MUTATIONS=1 且 FULL_CHAIN_PASSWORD_MUTATION=1：teacher2 密码临时改为临时值，
 *    再改回 HC_DEMO_PASSWORD；写 USER_PASSWORD_CHANGE 审计。若中途中断且自动恢复失败，
 *    teacher2 可能无法用原密码登录，必须人工在 /account 改回，这会阻断后续 B/C 和浏览器 E2E。
 *    ★ 这是本脚本最高风险步骤，属于演示账号凭据的不可逆变更风险；默认不执行。
 *  - 不创建/删除账号，不改成绩、规则、批次、班级或数据库表；不清库；不执行 git 写操作。
 *  - 个别以关闭浏览器上下文结束的场景不显式退出，服务端 HTTP 会话可能保留到超时；
 *    浏览器上下文关闭后不再携带 Cookie，不影响账号数据。
 *
 * 已知限制：
 *  - 不启动/停止服务，不安装依赖，不运行 SQL；服务与数据库状态由串行执行者负责。
 *  - 依赖 5173 的 /api 代理指向 18080 / health_check。若 5173 当前是 aud/analytics 的 preview
 *    （18089/18090、health_check_test），账号与页面数据可能不同，不能代替那些场景。
 *  - 只断言语义边界与关键文案，不校验种子业务数据值；不复核学生/教师/管理员模块功能。
 *  - 「清 Cookie」「焦点恢复」「跨标签页切换」依赖无头浏览器的可见性/焦点事件，不同浏览器
 *    版本时机可能不同；脚本已做显式事件与节流等待，但仍建议单独复核失败日志。
 *  - 截图固定为 auth-*.png，重复运行会覆盖同名文件；不写日志文件，由执行者重定向。
 *  - 输入校验只覆盖前端可确定验证的路径；后端 422 字段校验由现有 Vitest/接口测试覆盖，
 *    本脚本默认不发送无效写请求。
 *  - 仅使用 README/seed 的虚构演示账号；截图中出现的是演示姓名、登录名与演示业务文案。
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const BASE = (process.env.HC_FRONTEND || 'http://127.0.0.1:5173').replace(/\/+$/, '')
const DEMO_PASSWORD = process.env.HC_DEMO_PASSWORD || 'Demo@1234'
const MUTATIONS = process.env.FULL_CHAIN_MUTATIONS === '1'
const PASSWORD_MUTATION = MUTATIONS && process.env.FULL_CHAIN_PASSWORD_MUTATION === '1'
const TEMP_PASSWORD = process.env.HC_E2E_TEMP_PASSWORD || 'E2eTemp@12345'
const MUTATION_ACCOUNT = 'teacher2'
const EVIDENCE_DIR = process.env.HC_AUTH_EVIDENCE_DIR
  ? path.resolve(ROOT, process.env.HC_AUTH_EVIDENCE_DIR)
  : path.join(ROOT, 'docs', 'evidence', 'full-chain-20261227')
const SWITCHED_MESSAGE = '账号已在其他标签页切换，请重新登录或刷新'

if (PASSWORD_MUTATION) {
  if (TEMP_PASSWORD === DEMO_PASSWORD) {
    throw new Error('HC_E2E_TEMP_PASSWORD 不能与当前演示密码相同，否则密码修改会被后端拒绝')
  }
  if (TEMP_PASSWORD.length < 8 || TEMP_PASSWORD.length > 72) {
    throw new Error('HC_E2E_TEMP_PASSWORD 长度必须为 8~72 位')
  }
}

const browserCandidates = [
  process.env.EDGE_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].filter(Boolean)
const executablePath = browserCandidates.find((candidate) => fs.existsSync(candidate))
if (!executablePath) {
  throw new Error('未找到 Edge / Chrome，可通过 EDGE_PATH 环境变量指定浏览器路径')
}

console.log('阶段 D 认证/会话/角色边界/个人中心 E2E')
console.log('目标前端：' + BASE)
console.log('证据目录（仅运行时创建/使用）：' + EVIDENCE_DIR)
console.log(
  '写入模式：' +
    (MUTATIONS
      ? PASSWORD_MUTATION
        ? '显示名+密码写操作（双门控，高风险）'
        : '仅显示名写操作（已门控）'
      : '默认只读校验（不修改显示名/密码）'),
)
if (process.env.FULL_CHAIN_PASSWORD_MUTATION === '1' && !MUTATIONS) {
  console.warn('  ! FULL_CHAIN_PASSWORD_MUTATION 需同时设置 FULL_CHAIN_MUTATIONS=1，本次已忽略')
}

const passed = []
const failures = []
const allIssues = []
const profileWrites = []
let evidenceDirReady = false

function ensureEvidenceDir() {
  if (!evidenceDirReady) {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
    evidenceDirReady = true
  }
}

function check(condition, label) {
  if (!condition) throw new Error('断言失败：' + label)
  passed.push(label)
  console.log('  ✓ ' + label)
}

async function section(name, fn) {
  console.log('\n▶ ' + name)
  try {
    await fn()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    failures.push(name + '：' + message)
    console.error('  ✗ ' + name + '：' + message)
  }
}

async function shot(page, filename, fullPage = true) {
  ensureEvidenceDir()
  if (!fullPage) {
    await page.screenshot({ path: path.join(EVIDENCE_DIR, filename), fullPage: false })
    return
  }
  await page.evaluate(() => {
    window.scrollTo(0, 0)
    const style = document.createElement('style')
    style.id = 'hc-auth-e2e-shot-style'
    style.textContent = [
      '*{animation:none!important;transition:none!important;scroll-behavior:auto!important}',
      '.topbar{position:static!important}',
      '.review-side{position:static!important}',
      '.class-list{position:static!important}',
      '.el-message{display:none!important}',
    ].join('\n')
    document.head.appendChild(style)
  })
  await page.waitForTimeout(150)
  await page.screenshot({ path: path.join(EVIDENCE_DIR, filename), fullPage: true })
  await page.evaluate(() => document.getElementById('hc-auth-e2e-shot-style')?.remove())
}

function attachPage(page, label) {
  page.on('pageerror', (error) => {
    allIssues.push(`[${label}] pageerror: ${error.message}`)
  })
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const text = message.text()
    // 未登录 / 角色越权的 401/403 是该脚本的预期边界；功能断言仍校验状态码与页面内容。
    if (text.includes('401') || text.includes('403')) return
    allIssues.push(`[${label}] console: ${text}`)
  })
  page.on('request', (request) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method())) return
    let pathname = ''
    try {
      pathname = new URL(request.url()).pathname
    } catch {
      return
    }
    if (pathname === '/api/v1/me/profile' || pathname === '/api/v1/me/password') {
      profileWrites.push(`${label} ${request.method()} ${pathname}`)
    }
  })
}

async function newPage(label, viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport, locale: 'zh-CN' })
  const page = await context.newPage()
  attachPage(page, label)
  page.setDefaultTimeout(15000)
  return { context, page }
}

async function goto(page, pathname) {
  await page.goto(BASE + pathname, { waitUntil: 'networkidle' })
  await page.waitForTimeout(400)
}

async function waitPath(page, pathname, timeout = 15000) {
  await page.waitForURL((url) => url.pathname === pathname, { timeout })
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(250)
}

async function fillAndSubmitLogin(page, login, password) {
  await page.locator('input[autocomplete="username"]').fill(login)
  await page.locator('input[autocomplete="current-password"]').fill(password)
  await page.locator('.login-submit').click()
}

async function loginUI(page, login, password, expectedPath) {
  await goto(page, '/login')
  await fillAndSubmitLogin(page, login, password)
  await waitPath(page, expectedPath, 20000)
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
  await waitPath(page, '/account')
}

async function logoutUI(page) {
  const menu = await openAccountMenu(page)
  await menu.locator('.topbar__logout').click()
  const confirm = page.locator('.el-message-box__btns button', { hasText: '退出登录' })
  await confirm.waitFor({ state: 'visible', timeout: 8000 })
  await confirm.click()
  await waitPath(page, '/login', 15000)
}

async function assertShell(page, roleLabel, title, label) {
  await page.locator('.topbar__role').waitFor({ state: 'visible', timeout: 10000 })
  const roleText = (await page.locator('.topbar__role').innerText()).trim()
  check(roleText === roleLabel, `${label}：顶栏角色为「${roleLabel}」`)
  const crumb = (await page.locator('.topbar__crumb').innerText()).trim()
  check(crumb.includes(title), `${label}：页面标题为「${title}」`)
}

async function expectForbidden(page, from, label) {
  await page.waitForURL((url) => url.pathname === '/forbidden', { timeout: 10000 })
  await page.waitForTimeout(300)
  const url = new URL(page.url())
  const text = await page.locator('body').innerText()
  check(text.includes('403') && text.includes('权限不足'), `${label}：跳转 403 权限不足页`)
  check(url.searchParams.get('from') === from, `${label}：403 页记录来源 ${from}`)
}

async function assertAccountPage(page, login, roleLabel, label) {
  await page.locator('.account-page').waitFor({ state: 'visible', timeout: 10000 })
  const text = await page.locator('.account-page').innerText()
  check(
    text.includes('个人中心') && text.includes('登录名和角色由管理员维护') && text.includes('修改密码'),
    `${label}：页面加载、账号信息与改密入口可见`,
  )
  const meta = await page.locator('.account-meta').innerText()
  check(meta.includes(login) && meta.includes(roleLabel), `${label}：展示登录名「${login}」与角色「${roleLabel}」`)
  const displayName = await page.locator('#account-display-name').inputValue()
  check(displayName.trim().length > 0, `${label}：显示名输入框已回填`)
}

async function apiCall(page, method, apiPath, options = {}) {
  const { body = null, token = null } = options
  return page.evaluate(
    async ({ method, url, body, token }) => {
      const headers = { Accept: 'application/json' }
      if (token) headers['X-XSRF-TOKEN'] = token
      if (body !== null) headers['Content-Type'] = 'application/json'
      let response
      try {
        response = await fetch(url, {
          method,
          credentials: 'include',
          headers,
          body: body === null ? undefined : JSON.stringify(body),
        })
      } catch (error) {
        return { status: 0, body: null, error: String(error) }
      }
      const text = await response.text()
      let parsed = null
      if (text) {
        try {
          parsed = JSON.parse(text)
        } catch {
          parsed = text
        }
      }
      return { status: response.status, body: parsed }
    },
    { method, url: '/api/v1' + apiPath, body, token },
  )
}

async function getCsrfToken(page) {
  const result = await apiCall(page, 'GET', '/auth/csrf')
  if (result.status !== 200 || !result.body || typeof result.body.token !== 'string') {
    throw new Error('获取 CSRF 令牌失败，HTTP ' + result.status)
  }
  return result.body.token
}

async function apiLogin(page, login, password) {
  const token = await getCsrfToken(page)
  return apiCall(page, 'POST', '/sessions', { body: { login, password }, token })
}

async function apiLogout(page) {
  const token = await getCsrfToken(page)
  return apiCall(page, 'DELETE', '/sessions/current', { token })
}

async function apiChangePassword(page, currentPassword, newPassword) {
  const token = await getCsrfToken(page)
  return apiCall(page, 'PUT', '/me/password', {
    body: { currentPassword, newPassword, confirmPassword: newPassword },
    token,
  })
}

async function apiSetDisplayName(page, displayName) {
  const token = await getCsrfToken(page)
  return apiCall(page, 'PATCH', '/me/profile', { body: { displayName }, token })
}

async function expectApiIam(page, apiPath, expectedStatus, expectedCode, label) {
  const result = await apiCall(page, 'GET', apiPath)
  check(
    result.status === expectedStatus && (!expectedCode || result.body?.code === expectedCode),
    `${label}：GET /api/v1${apiPath} → HTTP ${result.status}${expectedCode ? ' / ' + expectedCode : ''}`,
  )
  return result
}

function waitForToast(page, text) {
  return page.waitForFunction(
    (expected) =>
      Array.from(document.querySelectorAll('.el-message')).some((element) =>
        (element.textContent || '').includes(expected),
      ),
    text,
    { timeout: 8000 },
  )
}

async function triggerFocusSessionCheck(page) {
  await page.bringToFront()
  await page.waitForTimeout(400)
  if (new URL(page.url()).pathname !== '/login') {
    // focus 与 visibilitychange 可能同时触发；useSessionRevalidation 默认 2s 节流，等待后再派发。
    await page.waitForTimeout(2100)
    await page.evaluate(() => window.dispatchEvent(new Event('focus'))).catch(() => {})
  }
  await waitPath(page, '/login', 12000)
}

async function recoverDisplayNameViaApi(original) {
  const { context, page } = await newPage('auth-display-name-recovery')
  try {
    await goto(page, '/login')
    const login = await apiLogin(page, MUTATION_ACCOUNT, DEMO_PASSWORD)
    if (login.status !== 200) {
      return { restored: false, detail: '恢复登录失败 HTTP ' + login.status }
    }
    const change = await apiSetDisplayName(page, original)
    await apiLogout(page).catch(() => {})
    return change.status === 200
      ? { restored: true, detail: '已通过 API 恢复显示名' }
      : { restored: false, detail: '恢复显示名失败 HTTP ' + change.status }
  } catch (error) {
    return { restored: false, detail: error instanceof Error ? error.message : String(error) }
  } finally {
    await context.close()
  }
}

async function recoverPasswordViaApi() {
  const { context, page } = await newPage('auth-password-recovery')
  try {
    await goto(page, '/login')
    const originalLogin = await apiLogin(page, MUTATION_ACCOUNT, DEMO_PASSWORD)
    if (originalLogin.status === 200) {
      await apiLogout(page).catch(() => {})
      return { restored: true, detail: '原密码仍可登录，无需恢复' }
    }
    const tempLogin = await apiLogin(page, MUTATION_ACCOUNT, TEMP_PASSWORD)
    if (tempLogin.status !== 200) {
      return {
        restored: false,
        detail: `原密码 HTTP ${originalLogin.status}、临时密码 HTTP ${tempLogin.status} 均无法登录`,
      }
    }
    const change = await apiChangePassword(page, TEMP_PASSWORD, DEMO_PASSWORD)
    await apiLogout(page).catch(() => {})
    return change.status === 204
      ? { restored: true, detail: '已用临时密码登录并恢复原密码' }
      : { restored: false, detail: '临时密码可登录，但恢复原密码失败 HTTP ' + change.status }
  } catch (error) {
    return { restored: false, detail: error instanceof Error ? error.message : String(error) }
  } finally {
    await context.close()
  }
}

async function displayNameMutation(page) {
  await goto(page, '/account')
  const input = page.locator('#account-display-name')
  const save = page.getByRole('button', { name: '保存显示名', exact: true })
  const original = await input.inputValue()
  const temp = 'E2E-TEMP-' + Date.now().toString(36).slice(-6)
  let attempted = false
  let restored = false
  try {
    await input.fill(temp)
    attempted = true
    await save.click()
    await page.waitForFunction(
      (name) => document.querySelector('.topbar__user-text strong')?.textContent?.trim() === name,
      temp,
      { timeout: 10000 },
    )
    check(true, '门控显示名写入：teacher2 显示名保存成功')
    check(
      (await page.locator('.topbar__user-text strong').innerText()).trim() === temp,
      '门控显示名写入：顶栏即时同步新显示名',
    )
    check((await input.inputValue()) === temp, '门控显示名写入：表单回填新显示名')

    await input.fill(original)
    await save.click()
    await page.waitForFunction(
      (name) => document.querySelector('.topbar__user-text strong')?.textContent?.trim() === name,
      original,
      { timeout: 10000 },
    )
    restored = true
    check(true, '门控显示名写入：已恢复原显示名')
  } finally {
    if (attempted && !restored) {
      let uiRestored = false
      if (new URL(page.url()).pathname === '/account') {
        try {
          await input.fill(original)
          await save.click()
          await page.waitForFunction(
            (name) => document.querySelector('.topbar__user-text strong')?.textContent?.trim() === name,
            original,
            { timeout: 8000 },
          )
          uiRestored = true
        } catch {
          // 继续走 API 恢复
        }
      }
      if (uiRestored) {
        console.warn('  ! 显示名在异常后通过界面恢复')
      } else {
        const recovery = await recoverDisplayNameViaApi(original)
        if (recovery.restored) {
          console.warn('  ! ' + recovery.detail)
        } else {
          failures.push(`显示名恢复失败（${MUTATION_ACCOUNT}）：${recovery.detail}`)
        }
      }
    }
  }
}

async function passwordMutation(page) {
  await goto(page, '/account')
  let touched = false
  let restored = false
  try {
    await page.locator('#account-current-password').fill(DEMO_PASSWORD)
    await page.locator('#account-new-password').fill(TEMP_PASSWORD)
    await page.locator('#account-confirm-password').fill(TEMP_PASSWORD)
    touched = true
    await page.getByRole('button', { name: '修改密码', exact: true }).click()
    await waitPath(page, '/login', 15000)
    check(true, '门控密码写入：改密成功后退出到登录页')

    await loginUI(page, MUTATION_ACCOUNT, TEMP_PASSWORD, '/teacher')
    check(true, '门控密码写入：临时密码可登录，旧密码已被替换')
    await goto(page, '/account')
    await page.locator('#account-current-password').fill(TEMP_PASSWORD)
    await page.locator('#account-new-password').fill(DEMO_PASSWORD)
    await page.locator('#account-confirm-password').fill(DEMO_PASSWORD)
    await page.getByRole('button', { name: '修改密码', exact: true }).click()
    await waitPath(page, '/login', 15000)
    await loginUI(page, MUTATION_ACCOUNT, DEMO_PASSWORD, '/teacher')
    restored = true
    check(true, '门控密码写入：已恢复原密码并可登录')
  } finally {
    if (touched && !restored) {
      const recovery = await recoverPasswordViaApi()
      if (recovery.restored) {
        console.warn('  ! ' + recovery.detail)
      } else {
        failures.push(
          `密码恢复失败（${MUTATION_ACCOUNT}）：${recovery.detail}；` +
            '请立即用 HC_E2E_TEMP_PASSWORD 的当前值登录 /account 并改回 HC_DEMO_PASSWORD',
        )
      }
    }
  }
}

const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] })

try {
  // ============================================================
  await section('1. 未登录访问受保护路由与匿名接口', async () => {
    const { context, page } = await newPage('anonymous')
    try {
      await goto(page, '/student/history')
      await waitPath(page, '/login')
      const loginUrl = new URL(page.url())
      check(
        loginUrl.searchParams.get('redirect') === '/student/history',
        '匿名访问 /student/history 被重定向到 /login 并保留 redirect',
      )
      const loginText = await page.locator('body').innerText()
      check(
        loginText.includes('FitInsight') && loginText.includes('账号登录'),
        '登录页展示系统名与账号登录表单',
      )
      await shot(page, 'auth-01-anonymous-login-redirect.png', false)

      await expectApiIam(page, '/me', 401, 'UNAUTHORIZED', '匿名访问当前用户接口')
      await expectApiIam(page, '/me/tests', 401, 'UNAUTHORIZED', '匿名访问学生成绩接口')
    } finally {
      await context.close()
    }
  })

  // ============================================================
  await section('2. 管理员：默认落地页、教学视角、越权与退出', async () => {
    const { context, page } = await newPage('admin')
    try {
      await loginUI(page, 'admin', DEMO_PASSWORD, '/admin')
      await assertShell(page, '管理员端', '系统治理台', '管理员默认落地页 /admin')
      await shot(page, 'auth-02-admin-home.png')

      const me = await expectApiIam(page, '/me', 200, null, '管理员当前用户接口')
      check(me.body?.login === 'admin' && me.body?.role === 'ADMIN', '管理员 /me 返回 admin / ADMIN')
      const users = await apiCall(page, 'GET', '/admin/users?page=1&size=1')
      check(
        users.status === 200 && Array.isArray(users.body?.items),
        '管理员可访问账号治理接口（200）',
      )
      await expectApiIam(page, '/me/tests', 403, 'FORBIDDEN', '管理员访问学生专属接口')

      await goto(page, '/account')
      await assertAccountPage(page, 'admin', '管理员', '管理员可访问个人中心')

      await goto(page, '/teacher')
      await waitPath(page, '/teacher')
      check(new URL(page.url()).pathname === '/teacher', '管理员直接访问 /teacher 教学视角被允许')
      const teacherCrumb = (await page.locator('.topbar__crumb').innerText()).trim()
      check(
        teacherCrumb.includes('教师端') && teacherCrumb.includes('学生体育测试成绩登记'),
        '管理员 /teacher 呈现教师端教学页面（路由 meta.roles 含 ADMIN）',
      )
      await shot(page, 'auth-03-admin-teacher-view.png')

      await goto(page, '/student')
      await expectForbidden(page, '/student', '管理员访问学生端页面')
      // 403 页是独立静态页，没有 AppLayout 顶栏；退出前先回到管理员可用页面。
      await goto(page, '/admin')
      await waitPath(page, '/admin')

      await logoutUI(page)
      await expectApiIam(page, '/me', 401, 'UNAUTHORIZED', '管理员退出后当前用户接口')

      await goto(page, '/teacher')
      await waitPath(page, '/login')
      check(
        new URL(page.url()).searchParams.get('redirect') === '/teacher',
        '管理员退出后访问 /teacher 被引导登录并保留 redirect',
      )
      await fillAndSubmitLogin(page, 'admin', DEMO_PASSWORD)
      // 当前 resolvePostLoginTarget 只接受角色主区域或全角色公共页；
      // /teacher 虽对已登录管理员开放，但不属于 ADMIN 主区域，因此登录回跳会回落到 /admin。
      await waitPath(page, '/admin')
      check(
        new URL(page.url()).pathname === '/admin',
        '管理员从 /teacher 登录后按当前 postLoginTarget 回落到 /admin',
      )
    } finally {
      await context.close()
    }
  })

  // ============================================================
  await section('3. 教师：默认落地页、越权、退出与公共页回跳', async () => {
    const { context, page } = await newPage('teacher')
    try {
      await loginUI(page, 'teacher1', DEMO_PASSWORD, '/teacher')
      await assertShell(page, '教师端', '学生体育测试成绩登记', '教师默认落地页 /teacher')

      const me = await expectApiIam(page, '/me', 200, null, '教师当前用户接口')
      check(me.body?.login === 'teacher1' && me.body?.role === 'TEACHER', '教师 /me 返回 teacher1 / TEACHER')
      await expectApiIam(page, '/admin/users', 403, 'FORBIDDEN', '教师访问管理员账号接口')
      await expectApiIam(page, '/me/tests', 403, 'FORBIDDEN', '教师访问学生专属接口')
      await expectApiIam(page, '/analytics/admin/overview', 403, 'FORBIDDEN', '教师访问管理员分析接口')

      await goto(page, '/account')
      await assertAccountPage(page, 'teacher1', '教师', '教师可访问个人中心')

      await goto(page, '/admin/users')
      await expectForbidden(page, '/admin/users', '教师访问管理员页面')
      await goto(page, '/student')
      await expectForbidden(page, '/student', '教师访问学生端页面')
      await goto(page, '/teacher')
      await waitPath(page, '/teacher')

      await logoutUI(page)
      await expectApiIam(page, '/me', 401, 'UNAUTHORIZED', '教师退出后当前用户接口')

      await goto(page, '/notifications')
      await waitPath(page, '/login')
      check(
        new URL(page.url()).searchParams.get('redirect') === '/notifications',
        '教师退出后访问 /notifications 被引导登录并保留 redirect',
      )
      await fillAndSubmitLogin(page, 'teacher1', DEMO_PASSWORD)
      await waitPath(page, '/notifications')
      check(
        new URL(page.url()).pathname === '/notifications',
        '教师登录后回跳到全角色公共页 /notifications',
      )
      const notificationText = await page.locator('body').innerText()
      check(notificationText.includes('通知中心'), '回跳后的通知中心页面完成加载')
    } finally {
      await context.close()
    }
  })

  // ============================================================
  await section('4. 学生：默认落地页、越权、个人中心展示与输入校验', async () => {
    const { context, page } = await newPage('student')
    try {
      await loginUI(page, 'student_a', DEMO_PASSWORD, '/student')
      await assertShell(page, '学生端', '我的体质档案', '学生默认落地页 /student')

      const me = await expectApiIam(page, '/me', 200, null, '学生当前用户接口')
      check(me.body?.login === 'student_a' && me.body?.role === 'STUDENT', '学生 /me 返回 student_a / STUDENT')
      const tests = await apiCall(page, 'GET', '/me/tests')
      check(tests.status === 200 && Array.isArray(tests.body), '学生可访问本人成绩接口（200）')
      await expectApiIam(page, '/admin/users', 403, 'FORBIDDEN', '学生访问管理员账号接口')
      await expectApiIam(page, '/analytics/admin/overview', 403, 'FORBIDDEN', '学生访问管理员分析接口')
      await expectApiIam(page, '/analytics/teacher/batches/1', 403, 'FORBIDDEN', '学生访问教师分析接口')

      await goto(page, '/admin/users')
      await expectForbidden(page, '/admin/users', '学生访问管理端页面')
      await shot(page, 'auth-04-student-forbidden.png')
      await goto(page, '/teacher')
      await expectForbidden(page, '/teacher', '学生访问教师端页面')

      await goto(page, '/student')
      await waitPath(page, '/student')
      await enterAccountCenter(page)
      await assertAccountPage(page, 'student_a', '学生', '学生从顶栏进入个人中心')
      await shot(page, 'auth-05-account-student.png')

      const nameInput = page.locator('#account-display-name')
      const originalName = await nameInput.inputValue()
      const writesBeforeValidation = profileWrites.length
      const saveName = page.getByRole('button', { name: '保存显示名', exact: true })

      await nameInput.fill('')
      await saveName.click()
      await page.waitForFunction(() => document.body.innerText.includes('请输入显示名'), null, {
        timeout: 5000,
      })
      check(true, '个人中心输入校验：显示名为空时提示必填')

      await nameInput.fill('显'.repeat(51))
      await saveName.click()
      await page.waitForFunction(
        () => document.body.innerText.includes('显示名不能超过 50 个字符'),
        null,
        { timeout: 5000 },
      )
      check(true, '个人中心输入校验：显示名超过 50 字符时拒绝')
      await nameInput.fill(originalName)

      const changeButton = page.getByRole('button', { name: '修改密码', exact: true })
      await changeButton.click()
      await page.waitForFunction(
        () =>
          ['请输入当前密码', '请输入新密码', '请再次输入新密码'].every((text) =>
            document.body.innerText.includes(text),
          ),
        null,
        { timeout: 5000 },
      )
      check(true, '个人中心输入校验：密码三项必填错误同时展示')

      const currentInput = page.locator('#account-current-password')
      const newInput = page.locator('#account-new-password')
      const confirmInput = page.locator('#account-confirm-password')
      await currentInput.fill('OldPass!123')
      await newInput.fill('short')
      await confirmInput.fill('short')
      await changeButton.click()
      await page.waitForFunction(
        () => document.body.innerText.includes('密码长度须为 8~72 位'),
        null,
        { timeout: 5000 },
      )
      check(true, '个人中心输入校验：新密码少于 8 位时拒绝')

      await newInput.fill('x'.repeat(73))
      await confirmInput.fill('x'.repeat(73))
      await changeButton.click()
      await page.waitForFunction(
        () => document.body.innerText.includes('密码长度须为 8~72 位'),
        null,
        { timeout: 5000 },
      )
      check(true, '个人中心输入校验：新密码超过 72 位时拒绝')

      await newInput.fill('NewPass!456')
      await confirmInput.fill('NewPass!457')
      await changeButton.click()
      await page.waitForFunction(
        () => document.body.innerText.includes('两次输入的新密码不一致'),
        null,
        { timeout: 5000 },
      )
      check(true, '个人中心输入校验：两次新密码不一致时拒绝')

      await shot(page, 'auth-06-account-validation.png')
      check(
        profileWrites.length === writesBeforeValidation,
        '个人中心前端校验未触发显示名/密码写请求',
      )

      await logoutUI(page)
      await expectApiIam(page, '/me/tests', 401, 'UNAUTHORIZED', '学生退出后学生成绩接口')

      await goto(page, '/student/history')
      await waitPath(page, '/login')
      check(
        new URL(page.url()).searchParams.get('redirect') === '/student/history',
        '学生退出后访问 /student/history 被引导登录并保留 redirect',
      )
      await fillAndSubmitLogin(page, 'student_a', DEMO_PASSWORD)
      await waitPath(page, '/student/history')
      check(
        new URL(page.url()).pathname === '/student/history',
        '学生登录后回跳到原受保护页面',
      )

      await logoutUI(page)
      await goto(page, '/admin/users')
      await waitPath(page, '/login')
      check(
        new URL(page.url()).searchParams.get('redirect') === '/admin/users',
        '学生访问 /admin/users 被引导登录并保留 redirect',
      )
      await fillAndSubmitLogin(page, 'student_a', DEMO_PASSWORD)
      await waitPath(page, '/student')
      check(
        new URL(page.url()).pathname === '/student',
        '学生登录后对越权目标按 postLoginTarget 回落到 /student',
      )
    } finally {
      await context.close()
    }
  })

  // ============================================================
  await section('5. 清 Cookie 与多标签页会话语义', async () => {
    {
      const { context, page } = await newPage('session-clear-nav')
      try {
        await loginUI(page, 'student_a', DEMO_PASSWORD, '/student')
        await context.clearCookies()
        await goto(page, '/student/history')
        await waitPath(page, '/login')
        check(
          new URL(page.url()).searchParams.get('redirect') === '/student/history',
          '清 Cookie 后再导航受保护页：回到登录页并保留 redirect',
        )
      } finally {
        await context.close()
      }
    }

    {
      const { context, page } = await newPage('session-focus')
      try {
        await loginUI(page, 'student_a', DEMO_PASSWORD, '/student')
        await context.clearCookies()
        await expectApiIam(page, '/me', 401, 'UNAUTHORIZED', '清 Cookie 后接口请求')
        const toastSeen = waitForToast(page, SWITCHED_MESSAGE)
        toastSeen.catch(() => {})
        await triggerFocusSessionCheck(page)
        await toastSeen
        check(true, '焦点会话校验 401：显示会话切换/失效提示并回到登录页')
        check(
          new URL(page.url()).searchParams.get('redirect') === null,
          '焦点会话校验 401 后回到 /login 且不带 redirect（当前行为）',
        )
      } finally {
        await context.close()
      }
    }

    {
      const { context, page } = await newPage('session-401-interceptor')
      try {
        await loginUI(page, 'student_a', DEMO_PASSWORD, '/student')
        await context.clearCookies()
        await page.locator('.topbar__bell').click()
        await waitPath(page, '/login')
        check(
          new URL(page.url()).searchParams.get('redirect') === '/student',
          '清 Cookie 后页面内请求 401：由 axios 401 处理回登录并保留当前 redirect',
        )
      } finally {
        await context.close()
      }
    }

    {
      const { context, page: page1 } = await newPage('session-cross-tab')
      try {
        await loginUI(page1, 'student_a', DEMO_PASSWORD, '/student')
        const page2 = await context.newPage()
        attachPage(page2, 'session-cross-tab-page2')
        await goto(page2, '/student')
        await logoutUI(page2)
        await loginUI(page2, 'admin', DEMO_PASSWORD, '/admin')

        const toastSeen = waitForToast(page1, SWITCHED_MESSAGE)
        toastSeen.catch(() => {})
        await triggerFocusSessionCheck(page1)
        await toastSeen
        check(true, '共享 Cookie 的另一标签页切换账号后，旧标签页焦点校验提示并回登录')
        check(
          new URL(page1.url()).searchParams.get('redirect') === null,
          '跨标签页账号切换回登录页不带 redirect（当前行为）',
        )
      } finally {
        await context.close()
      }
    }
  })

  // ============================================================
  await section('6. 个人中心写操作门控（默认跳过）', async () => {
    if (!MUTATIONS) {
      console.log('  · FULL_CHAIN_MUTATIONS 未设置：跳过显示名与密码写操作（默认只读）')
      return
    }
    const { context, page } = await newPage('account-mutations')
    try {
      try {
        await loginUI(page, MUTATION_ACCOUNT, DEMO_PASSWORD, '/teacher')
      } catch (error) {
        throw new Error(
          `${MUTATION_ACCOUNT} 无法用当前演示密码登录；若上次密码写测试中断，` +
            '请先人工用临时密码在 /account 恢复，再重新运行本脚本：' +
            (error instanceof Error ? error.message : String(error)),
        )
      }
      await displayNameMutation(page)
      if (PASSWORD_MUTATION) {
        await passwordMutation(page)
      } else {
        console.log(
          '  · FULL_CHAIN_PASSWORD_MUTATION 未设置：跳过密码写操作（仍保持演示账号原密码）',
        )
      }
    } finally {
      await context.close()
    }
  })
} finally {
  await browser.close()
}

if (!MUTATIONS && profileWrites.length > 0) {
  failures.push('默认模式出现显示名/密码写请求：' + profileWrites.join(', '))
}
if (!PASSWORD_MUTATION && profileWrites.some((item) => item.includes('/api/v1/me/password'))) {
  failures.push('密码门控失效：出现 /api/v1/me/password 写请求')
}

console.log('\n====================================================')
console.log(
  `通过检查 ${passed.length} 项；失败 ${failures.length} 项；资料写请求 ${profileWrites.length} 次`,
)
console.log('截图目录（仅运行时创建/使用）：' + EVIDENCE_DIR)
if (failures.length) {
  console.error('失败项：')
  failures.forEach((item) => console.error(' - ' + item))
}
if (allIssues.length) {
  console.error('浏览器页面/控制台未预期错误：')
  allIssues.forEach((item) => console.error(' - ' + item))
} else {
  console.log('浏览器页面/控制台错误：无未预期项（401/403 已按预期过滤）')
}
if (failures.length || allIssues.length) {
  process.exitCode = 1
}
