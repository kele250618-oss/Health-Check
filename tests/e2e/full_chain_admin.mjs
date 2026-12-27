/**
 * 阶段 D 管理端 E2E：FitInsight 管理员治理入口与只读交互（无头 Edge / Chromium）
 *
 * 覆盖：D2 管理员端、D5 V14 通知与导出一致性、D6 扩展/FR-06 新入口。
 * 认证、三角色登录/退出与角色越权边界由其他子任务覆盖，本脚本不重复。
 *
 * 前置条件（默认基于阶段 C 完成后的种子演示库）：
 *   1) 后端已启动（默认 http://127.0.0.1:18080），前端已启动（默认 http://127.0.0.1:5173）。
 *   2) 数据库为 V14 + seed_demo_flow.py 演示数据；GROWTH_ENABLED=true、EXT_V2_ENABLED=true，
 *      admin 在 EXT_V2_SUPER_ADMIN_LOGINS（默认 admin），APP_DEMO_ENABLED 可为 true；
 *      登录页无演示卡片时会自动改填表单。演示账号见 README。
 *   3) 已有 GB_2014 规则版本；批次总览已有演示批次。脚本不硬编码规则 ID。
 *
 * 运行：
 *   cd tests/e2e && node full_chain_admin.mjs
 *   FULL_CHAIN_MUTATIONS=1 node full_chain_admin.mjs   # 显式开启下方两处写操作
 * 环境变量：HC_FRONTEND（默认 http://127.0.0.1:5173）、EDGE_PATH、FULL_CHAIN_MUTATIONS、FULL_CHAIN_RUN_ID。
 * 证据输出：docs/evidence/full-chain-20261227/admin/（运行时创建截图与下载文件）。
 *
 * 只读与写操作门控：
 *   - 默认只读：不创建账号、不确认 CSV 导入、不提交导入、不保存/校验/启用/复制规则、不保存灰度开关、
 *     不探测模型渠道、不切换路由、不调用真实模型或高德、不打开外部链接、不执行通知标记已读。
 *   - 仅当 FULL_CHAIN_MUTATIONS=1 才执行：新建唯一临时学生账号、确认导入唯一临时学生账号。
 *     两处写操作都会持久化账号并写入 USER_CREATE / USER_IMPORT 审计；账号管理当前没有删除接口，
 *     运行后需人工停用或清理数据库。
 *     临时登录名会打印到日志用于清理，临时口令不会打印或写入证据图片。
 *   - 通知“标记已读/全部已读”由学生通知脚本或人工覆盖，避免与其它脚本相互影响。
 *   - 既有只读观测副作用：登录、打开管理员统计分析（含维度/规则版本筛选）、导出国标上报样例
 *     会按当前实现写入审计日志（ANALYTICS_OVERVIEW_VIEW / ANALYTICS_SMALL_SAMPLE_VIEW /
 *     NATIONAL_EXPORT 等）；这些请求不改变账号、班级、项目、规则、成绩等业务数据。
 *
 * 覆盖入口：
 *   /admin、/admin/users、/admin/classes、/admin/items、/admin/rules、/admin/rules/:id（GB_2014）、
 *   /admin/rules/new、/admin/audit、/admin/overview、/admin/growth/templates、/admin/growth/canteen、
 *   /admin/growth/foods、/admin/ext/model-console、/admin/analytics、/notifications。
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const BASE = process.env.HC_FRONTEND || 'http://127.0.0.1:5173'
const BASE_HOST = new URL(BASE).hostname.toLowerCase()
const OUT = path.join(ROOT, 'docs', 'evidence', 'full-chain-20261227', 'admin')
fs.mkdirSync(OUT, { recursive: true })

const MUTATIONS = process.env.FULL_CHAIN_MUTATIONS === '1'
const rawRunId = process.env.FULL_CHAIN_RUN_ID || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
const RUN_ID = rawRunId.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 14) || Date.now().toString(36)
const CREATE_LOGIN = `e2ecreate_${RUN_ID}`.slice(0, 30)
const IMPORT_LOGIN = `e2eimp_${RUN_ID}`.slice(0, 30)
// 临时口令仅用于两个临时账号，不输出到日志与证据截图。
const TEMP_PASSWORD = `E2e@${RUN_ID}`.slice(0, 72)
// 先预检、后确认导入使用同一份唯一临时数据；导入按钮只在 FULL_CHAIN_MUTATIONS=1 时点击。
const IMPORT_CSV = [
  '登录名,姓名,角色,密码,性别,年级',
  `${IMPORT_LOGIN},E2E导入${RUN_ID},STUDENT,${TEMP_PASSWORD},MALE,UG1`,
].join('\n')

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

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
const passed = []
const skippedSteps = []
const notes = []
const apiFailures = []
const expectedAuthz = []
const mutatingRequests = []
const externalRequests = []
const browserIssues = []
let apiResponseCount = 0
let stepCount = 0
let activeStep = '初始化'
let adminSession = null

function ok(condition, message) {
  if (!condition) throw new Error('断言失败：' + message)
}

function step(name) {
  stepCount += 1
  activeStep = name
  console.log('\n▶ ' + name)
}

function pass(name) {
  passed.push(name)
  console.log('  ✓ ' + name)
}

function skipStep(reason) {
  skippedSteps.push(`${activeStep}：${reason}`)
  console.log('  ↷ 跳过本次步骤：' + reason)
}

function note(reason) {
  notes.push(reason)
  console.log('  · 说明：' + reason)
}

function describeEntry(entry) {
  if (typeof entry === 'string') return entry
  if (entry && entry.status) return `[${entry.step || '?'}] ${entry.method} ${entry.path} -> ${entry.status}`
  if (entry && entry.method) return `[${entry.step || '?'}] ${entry.method} ${entry.path}`
  return String(entry)
}

function joinList(list, max = 8) {
  const shown = list.slice(0, max).map(describeEntry).join(' | ')
  return list.length > max ? `${shown} | …(+${list.length - max})` : shown
}

async function newPage(viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport, acceptDownloads: true })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.setDefaultNavigationTimeout(30000)

  page.on('pageerror', (err) => browserIssues.push(`[${activeStep}] pageerror: ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const text = msg.text()
    // 与现有 E2E 保持一致：未登录 401、越权/业务拒绝 403/409/422 属预期，不计为前端缺陷。
    if (text.includes('401') || text.includes('403') || text.includes('409') || text.includes('422')) return
    if (text.includes('net::ERR_ABORTED') || text.includes('favicon')) return
    browserIssues.push(`[${activeStep}] console: ${text}`)
  })
  page.on('response', (res) => {
    let url
    try {
      url = new URL(res.url())
    } catch {
      return
    }
    if (!url.pathname.startsWith('/api/v1/')) return
    apiResponseCount += 1
    const method = res.request().method()
    const status = res.status()
    if (MUTATING_METHODS.has(method)) {
      mutatingRequests.push({ step: activeStep, method, path: url.pathname })
    }
    if (status === 401 || status === 403) {
      expectedAuthz.push({ step: activeStep, method, path: url.pathname, status })
      return
    }
    if (status >= 400) {
      apiFailures.push({ step: activeStep, method, path: url.pathname, status })
    }
  })
  page.on('request', (req) => {
    let url
    try {
      url = new URL(req.url())
    } catch {
      return
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return
    const host = url.hostname.toLowerCase()
    const local = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]' || host === BASE_HOST
    if (local) return
    externalRequests.push(`[${activeStep}] ${url.origin}${url.pathname}`)
  })
  return { context, page }
}

async function shot(page, filename, fullPage = true, hideSelectors = []) {
  await page.evaluate((selectors) => {
    window.scrollTo(0, 0)
    const style = document.createElement('style')
    style.id = 'hc-e2e-shot-style'
    style.textContent = [
      '*{animation:none!important;transition:none!important;scroll-behavior:auto!important}',
      '.topbar{position:static!important}',
      '.el-message{display:none!important}',
      ...selectors.map((selector) => `${selector}{visibility:hidden!important}`),
    ].join('\n')
    document.head.appendChild(style)
  }, hideSelectors)
  try {
    await page.waitForTimeout(150)
    await page.screenshot({ path: path.join(OUT, filename), fullPage })
  } finally {
    await page.evaluate(() => document.getElementById('hc-e2e-shot-style')?.remove()).catch(() => {})
  }
}

async function goto(page, pathname) {
  const response = await page.goto(BASE + pathname, { waitUntil: 'networkidle' })
  ok(response && response.status() < 400, `${pathname} 文档请求成功（实际 ${response?.status() ?? 0}）`)
  await page.waitForTimeout(700)
  const actual = new URL(page.url())
  ok(actual.pathname === pathname, `${pathname} 未发生非预期重定向（实际 ${actual.pathname}${actual.search}）`)
  ok((await page.locator('.status-card__code').count()) === 0, `${pathname} 未落入 404/状态页`)
}

async function loginUI(page, loginName, landing, password) {
  await page.goto(BASE + '/login', { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  const card = page.locator('.account', { hasText: loginName }).first()
  if (await card.isVisible().catch(() => false)) {
    await card.click()
  } else {
    await page.locator('input[autocomplete="username"]').fill(loginName)
    await page.locator('input[autocomplete="current-password"]').fill(password)
  }
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname.startsWith(landing), { timeout: 15000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(700)
}

async function withResponse(page, predicate, action, label, timeout = 20000) {
  try {
    const [response] = await Promise.all([
      page.waitForResponse(predicate, { timeout }),
      action(),
    ])
    return response
  } catch (error) {
    throw new Error(`等待接口响应失败（${label}）：${error?.message || error}`)
  }
}

async function chooseOption(page, wrapper, optionText) {
  await wrapper.click()
  const options = page.locator('.el-select-dropdown:visible .el-select-dropdown__item')
  await options.first().waitFor({ state: 'visible', timeout: 5000 })
  const count = await options.count()
  const texts = []
  for (let i = 0; i < count; i += 1) {
    const text = (await options.nth(i).innerText()).trim()
    texts.push(text)
    if (text === optionText) {
      await options.nth(i).click()
      return
    }
  }
  throw new Error(`下拉选项中未找到「${optionText}」，实际选项：${texts.slice(0, 8).join(' / ')}`)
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

/** 只读查询，用于确认“取消/预检”未创建账号；只返回登录名用于断言，不落盘、不打印。 */
async function userLookup(page, keyword) {
  return page.evaluate(async (query) => {
    const response = await fetch(`/api/v1/admin/users?keyword=${encodeURIComponent(query)}&page=1&size=20`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    })
    const data = await response.json().catch(() => null)
    return {
      status: response.status,
      total: data?.total ?? -1,
      logins: Array.isArray(data?.items) ? data.items.map((item) => item.login) : [],
    }
  }, keyword)
}

try {
  adminSession = await newPage()
  const page = adminSession.page
  const adminPassword = 'Demo@1234'

  // ======================================================================
  step('1. 管理员登录、/admin 治理台与菜单入口')
  await loginUI(page, 'admin', '/admin', adminPassword)
  ok(new URL(page.url()).pathname === '/admin', '管理员登录后进入 /admin 治理台')
  await page.locator('.metrics-grid').waitFor({ state: 'visible', timeout: 20000 })
  const homeText = await page.locator('body').innerText()
  ok(homeText.includes('系统治理台') && homeText.includes('演示规则提示'), '治理台标题与演示规则提示加载')
  ok(!homeText.includes('治理台加载失败'), '治理台未显示加载失败')
  for (const label of ['账号总数', '班级', '项目字典', '已启用规则版本', '体测批次', '体测记录']) {
    ok(homeText.includes(label), `治理台指标卡包含：${label}`)
  }
  const adminMenu = [
    ['系统治理台', '/admin'],
    ['统计分析与可视化', '/admin/analytics'],
    ['账号管理', '/admin/users'],
    ['班级与授权', '/admin/classes'],
    ['项目字典', '/admin/items'],
    ['评分规则版本', '/admin/rules'],
    ['审计日志', '/admin/audit'],
    ['免测与批次总览', '/admin/overview'],
    ['训练模板录入', '/admin/growth/templates'],
    ['食堂菜品与供应', '/admin/growth/canteen'],
    ['食物营养库', '/admin/growth/foods'],
    ['模型接入与切换控制台', '/admin/ext/model-console'],
    // 这两项为管理端侧栏的教师视角入口，本脚本只核对菜单存在，页面与角色边界交给教师/角色脚本。
    ['体测教学视角', '/teacher'],
    ['班级成长汇总（治理视角）', '/teacher/growth/class'],
  ]
  for (const [label, target] of adminMenu) {
    const link = page.locator(`.sidebar__nav .menu-item[href="${target}"]`).first()
    ok((await link.count()) > 0, `侧栏菜单入口存在：${label}（${target}）`)
    const text = (await link.innerText()).replace(/\s+/g, '')
    ok(text.includes(label.replace(/\s+/g, '')), `侧栏菜单文案匹配：${label}`)
  }
  await shot(page, 'admin-01-governance-home.png')
  pass('管理员登录、治理台与菜单入口检查通过')

  // ======================================================================
  step('2. /admin/users 列表、角色/关键词筛选与分页配置')
  await goto(page, '/admin/users')
  await page.locator('.el-table').first().waitFor({ state: 'visible', timeout: 20000 })
  const usersText = await page.locator('body').innerText()
  ok(usersText.includes('账号与角色'), '账号管理页标题加载')
  ok(/共 \d+ 个账号/.test(usersText), '账号管理展示账号总数')
  ok(usersText.includes('学生：仅本人已发布数据') && usersText.includes('教师：仅授权班级') && usersText.includes('管理员：全局治理'), '角色权限图例展示')
  ok(!usersText.includes('账号列表加载失败'), '账号列表加载失败提示不出现')
  ok(await page.locator('.el-pagination').first().isVisible(), '账号分页控件可见')
  ok(await page.locator('.el-pagination .btn-next').first().isVisible(), '账号分页下一页按钮可见')
  await shot(page, 'admin-02-users-list.png')

  const searchInput = page.getByPlaceholder('搜索姓名或账号')
  const roleWrapper = page.locator('.toolbar__left .el-select .el-select__wrapper').first()
  const roleResp = await withResponse(page, (res) => {
    if (res.request().method() !== 'GET') return false
    const url = new URL(res.url())
    return url.pathname === '/api/v1/admin/users' && url.searchParams.get('role') === 'TEACHER'
  }, () => chooseOption(page, roleWrapper, '教师'), '按教师角色筛选账号')
  ok(roleResp.ok(), '教师角色筛选接口返回 200')
  const rolePayload = await roleResp.json()
  ok(Array.isArray(rolePayload.items) && rolePayload.total > 0 && rolePayload.items.length > 0, '教师角色筛选返回演示教师')
  ok(rolePayload.items.every((item) => item.role === 'TEACHER'), '教师角色筛选只返回教师账号')
  await page.waitForTimeout(400)
  await page.waitForFunction((total) => document.querySelector('.toolbar__count')?.textContent?.includes(`共 ${total} 个账号`), rolePayload.total, { timeout: 5000 })
  ok((await page.locator('.el-table__row').count()) === rolePayload.items.length, '教师筛选后表格行数与接口一致')

  const allRoleResp = await withResponse(page, (res) => {
    if (res.request().method() !== 'GET') return false
    const url = new URL(res.url())
    return url.pathname === '/api/v1/admin/users' && !url.searchParams.get('role')
  }, () => chooseOption(page, roleWrapper, '全部角色'), '清除角色筛选')
  ok(allRoleResp.ok(), '清除角色筛选接口返回 200')

  const adminLogin = (await page.locator('.sidebar__role-code').innerText()).trim()
  ok(/^[A-Za-z0-9_.-]{3,30}$/.test(adminLogin), '当前管理员登录名可用于关键词检索')
  const keywordResp = await withResponse(page, (res) => {
    if (res.request().method() !== 'GET') return false
    const url = new URL(res.url())
    return url.pathname === '/api/v1/admin/users' && url.searchParams.get('keyword') === adminLogin
  }, () => searchInput.fill(adminLogin), '按关键词检索账号')
  ok(keywordResp.ok(), '关键词检索接口返回 200')
  const keywordPayload = await keywordResp.json()
  ok(keywordPayload.items.some((item) => item.login === adminLogin), '关键词检索命中当前管理员账号')
  await page.waitForTimeout(300)
  ok((await page.locator('.account-login').allInnerTexts()).some((text) => text.trim() === adminLogin), '关键词检索结果在页面展示')

  const clearKeywordResp = await withResponse(page, (res) => {
    if (res.request().method() !== 'GET') return false
    const url = new URL(res.url())
    return url.pathname === '/api/v1/admin/users' && !url.searchParams.get('keyword')
  }, () => searchInput.fill(''), '清除关键词')
  ok(clearKeywordResp.ok(), '清除关键词接口返回 200')

  const sizeWrapper = page.locator('.el-pagination__sizes .el-select .el-select__wrapper').first()
  const sizeResp = await withResponse(page, (res) => {
    if (res.request().method() !== 'GET') return false
    const url = new URL(res.url())
    return url.pathname === '/api/v1/admin/users' && url.searchParams.get('size') === '10'
  }, () => chooseOption(page, sizeWrapper, '10条/页'), '切换每页 10 条')
  ok(sizeResp.ok(), '切换每页条数后接口返回 200')
  const sizePayload = await sizeResp.json()
  ok(sizePayload.size === 10 && sizePayload.items.length <= 10, '分页接口按 size=10 返回')
  await page.waitForTimeout(300)
  const nextButton = page.locator('.el-pagination .btn-next').first()
  if (sizePayload.total > sizePayload.items.length) {
    const nextResp = await withResponse(page, (res) => {
      if (res.request().method() !== 'GET') return false
      const url = new URL(res.url())
      return url.pathname === '/api/v1/admin/users' && url.searchParams.get('page') === '2' && url.searchParams.get('size') === '10'
    }, () => nextButton.click(), '翻到账号第 2 页')
    ok(nextResp.ok(), '翻页请求返回 200')
    const nextPayload = await nextResp.json()
    ok(nextPayload.page === 2, '翻页接口返回 page=2')
    await page.waitForTimeout(300)
    ok((await page.locator('.el-pager li.is-active').first().innerText()).trim() === '2', '分页器当前页显示为 2')
  } else {
    await page.waitForTimeout(200)
    ok(await nextButton.isDisabled(), '账号不足两页时下一页按钮禁用')
    note('当前演示账号不足两页，已验证分页控件、锁定每页条数，但未发生实际翻页')
  }
  pass('账号管理列表、角色/关键词筛选与分页控件正常')

  // ======================================================================
  step('3. /admin/users 新建账号对话框：填写后取消（不提交）')
  await page.locator('button', { hasText: '新建账号' }).first().click()
  const createDialog = page.getByRole('dialog', { name: '新建账号' })
  await createDialog.waitFor({ state: 'visible', timeout: 10000 })
  await createDialog.locator('input[placeholder*="student_d"]').fill(CREATE_LOGIN)
  await createDialog.locator('input[placeholder*="虚构姓名"]').fill(`E2E取消${RUN_ID}`)
  await shot(page, 'admin-03-users-create-dialog.png', false)
  await createDialog.locator('.el-dialog__footer button', { hasText: '取消' }).click()
  await createDialog.waitFor({ state: 'hidden', timeout: 10000 })
  const cancelLookup = await userLookup(page, CREATE_LOGIN)
  ok(cancelLookup.status === 200 && cancelLookup.total === 0, '取消新建后未创建账号')
  pass('新建账号对话框可打开、可填写并可取消（未提交，未创建账号）')

  // ======================================================================
  step('4. [门控写操作] /admin/users 新建唯一临时账号')
  if (!MUTATIONS) {
    skipStep('FULL_CHAIN_MUTATIONS != 1，未新建账号；唯一临时数据写入需显式开启')
  } else {
    console.log('  副作用：将创建 1 个临时学生账号并写入 USER_CREATE 审计；账号管理当前无删除接口，运行后需人工停用或清理数据库。')
    await page.locator('button', { hasText: '新建账号' }).first().click()
    const createWriteDialog = page.getByRole('dialog', { name: '新建账号' })
    await createWriteDialog.waitFor({ state: 'visible', timeout: 10000 })
    await createWriteDialog.locator('input[placeholder*="student_d"]').fill(CREATE_LOGIN)
    await createWriteDialog.locator('input[placeholder*="虚构姓名"]').fill(`E2E新建${RUN_ID}`)
    await createWriteDialog.locator('.el-form-item', { hasText: '初始密码' }).locator('input').fill(TEMP_PASSWORD)
    const createResp = await withResponse(page, (res) => {
      if (res.request().method() !== 'POST') return false
      return new URL(res.url()).pathname === '/api/v1/admin/users'
    }, () => createWriteDialog.locator('.el-dialog__footer button', { hasText: '创建账号' }).click(), '新建临时账号')
    ok(createResp.ok(), '新建账号接口返回成功')
    const created = await createResp.json()
    ok(created.login === CREATE_LOGIN && created.role === 'STUDENT', '新建账号接口返回唯一临时学生')
    await createWriteDialog.waitFor({ state: 'hidden', timeout: 10000 })
    const createLookup = await userLookup(page, CREATE_LOGIN)
    ok(createLookup.status === 200 && createLookup.total === 1 && createLookup.logins.includes(CREATE_LOGIN), '唯一临时账号已创建且可检索')
    pass('唯一临时学生账号已创建（FULL_CHAIN_MUTATIONS=1）')
  }

  // ======================================================================
  step('5. /admin/users CSV 导入预检（只读，不写库）')
  await goto(page, '/admin/users')
  await page.locator('.el-table').first().waitFor({ state: 'visible', timeout: 20000 })
  await page.locator('button', { hasText: '批量导入' }).first().click()
  let pendingImportDialog = page.getByRole('dialog', { name: '批量导入账号（CSV）' })
  await pendingImportDialog.waitFor({ state: 'visible', timeout: 10000 })
  await pendingImportDialog.locator('.import-textarea textarea').fill(IMPORT_CSV)
  const previewResp = await withResponse(page, (res) => {
    if (res.request().method() !== 'POST') return false
    return new URL(res.url()).pathname === '/api/v1/admin/users/import/preview'
  }, () => pendingImportDialog.locator('.import-actions button', { hasText: '预检（不写库）' }).click(), '账号 CSV 预检')
  ok(previewResp.ok(), 'CSV 预检接口返回 200')
  const preview = await previewResp.json()
  ok(preview.total === 1 && preview.validCount === 1 && preview.invalidCount === 0, '预检返回 1 行有效、0 行无效')
  ok(preview.rows?.[0]?.login === IMPORT_LOGIN && preview.rows?.[0]?.valid === true, '预检行登录名与唯一临时数据一致')
  await pendingImportDialog.locator('.import-summary').waitFor({ state: 'visible', timeout: 5000 })
  const importSummary = await pendingImportDialog.locator('.import-summary').innerText()
  ok(/共\s*1\s*行/.test(importSummary) && importSummary.includes('有效 1') && importSummary.includes('无效 0'), '预检摘要展示成功/失败行数')
  ok((await pendingImportDialog.locator('.el-table__row').first().innerText()).includes(IMPORT_LOGIN), '预检表格展示唯一临时登录名')
  ok(!(await pendingImportDialog.locator('.el-dialog__footer button', { hasText: '导入有效行' }).isDisabled()), '预检通过后“导入有效行”可用（未点击）')
  // 隐藏导入文本域，避免把临时口令写入证据图片；预览表格仍可见。
  await shot(page, 'admin-04-users-import-preview.png', false, ['.import-textarea'])
  const previewLookup = await userLookup(page, IMPORT_LOGIN)
  ok(previewLookup.status === 200 && previewLookup.total === 0, 'CSV 预检未写入账号')
  if (!MUTATIONS) {
    await pendingImportDialog.locator('.el-dialog__footer button', { hasText: '取消' }).click()
    await pendingImportDialog.waitFor({ state: 'hidden', timeout: 10000 })
  }
  pass('CSV 导入预检返回逐行结果且未写库')

  // ======================================================================
  step('6. [门控写操作] /admin/users CSV 确认导入唯一临时账号')
  if (!MUTATIONS) {
    skipStep('FULL_CHAIN_MUTATIONS != 1，未确认导入；避免在演示库创建持久账号')
  } else {
    console.log('  副作用：确认导入将创建 1 个临时学生账号并写入 USER_IMPORT 审计；账号管理当前无删除接口，运行后需人工停用或清理数据库。')
    ok(pendingImportDialog, 'CSV 预检对话框处于打开状态')
    const importResp = await withResponse(page, (res) => {
      if (res.request().method() !== 'POST') return false
      return new URL(res.url()).pathname === '/api/v1/admin/users/import'
    }, () => pendingImportDialog.locator('.el-dialog__footer button', { hasText: '导入有效行' }).click(), '确认导入账号 CSV')
    ok(importResp.ok(), '确认导入接口返回成功')
    const importResult = await importResp.json()
    ok(importResult.created === 1 && importResult.skipped === 0, '确认导入创建 1 个账号、跳过 0 行')
    await pendingImportDialog.waitFor({ state: 'hidden', timeout: 10000 })
    const importLookup = await userLookup(page, IMPORT_LOGIN)
    ok(importLookup.status === 200 && importLookup.total === 1 && importLookup.logins.includes(IMPORT_LOGIN), '唯一临时导入账号已创建且可检索')
    pass('唯一临时导入账号已创建（FULL_CHAIN_MUTATIONS=1）')
  }

  // ======================================================================
  step('7. /admin/classes 班级列表与成员展示')
  await goto(page, '/admin/classes')
  await page.locator('.class-list').waitFor({ state: 'visible', timeout: 20000 })
  await page.locator('.detail-stats').waitFor({ state: 'visible', timeout: 20000 })
  const classText = await page.locator('body').innerText()
  ok(classText.includes('班级归属与教师授权'), '班级与授权页标题加载')
  ok(classText.includes('全部班级') && (await page.locator('.class-item').count()) > 0, '班级列表加载出至少一个班级')
  ok(classText.includes('班级学生') && classText.includes('授权教师') && classText.includes('分组编码'), '班级成员与分组信息分区展示')
  ok(!classText.includes('班级列表加载失败') && !classText.includes('班级成员加载失败'), '班级列表/成员未加载失败')
  ok((await page.locator('.member-block').count()) >= 2, '展示班级学生与授权教师两个成员分区')
  ok((await page.locator('.member-list li').count()) > 0, '班级成员列表展示成员')
  await shot(page, 'admin-05-classes.png')
  pass('班级列表、成员展示与授权教师信息读取正常（未新建/编辑）')

  // ======================================================================
  step('8. /admin/items 列表、“口径与约束”弹窗与项目详情（只读）')
  await goto(page, '/admin/items')
  await page.locator('.el-table').first().waitFor({ state: 'visible', timeout: 20000 })
  const itemsText = await page.locator('body').innerText()
  ok(itemsText.includes('体测项目与计量单位') && itemsText.includes('50 米跑'), '项目字典页面与演示项目加载')
  ok(!itemsText.includes('项目字典加载失败'), '项目字典未加载失败')
  await page.locator('.constraint-badge').click()
  const constraintDialog = page.getByRole('dialog', { name: '项目字典口径与维护约束' })
  await constraintDialog.waitFor({ state: 'visible', timeout: 10000 })
  const constraintText = await constraintDialog.innerText()
  ok(constraintText.includes('标准依据') && constraintText.includes('维护字段') && constraintText.includes('维护约束'), '口径与约束弹窗分区完整')
  ok(constraintText.includes('项目编码创建后不可修改') && constraintText.includes('CSV 预检中单位与项目字典不一致会直接报错'), '口径与约束弹窗展示关键维护约束')
  await shot(page, 'admin-06-items-constraint-dialog.png', false)
  await constraintDialog.getByRole('button', { name: '知道了' }).click()
  await constraintDialog.waitFor({ state: 'hidden', timeout: 10000 })
  await page.locator('.el-table__row button', { hasText: '详情' }).first().click()
  const itemDrawer = page.locator('.el-drawer:visible').first()
  await itemDrawer.waitFor({ state: 'visible', timeout: 10000 })
  const drawerText = await itemDrawer.innerText()
  ok(drawerText.includes('项目字典 · 项目详情') && drawerText.includes('基本信息') && drawerText.includes('标准来源与说明'), '项目详情抽屉展示基本信息与标准来源')
  await shot(page, 'admin-07-items-detail-drawer.png', false)
  await itemDrawer.locator('.el-drawer__close-btn').click()
  await itemDrawer.waitFor({ state: 'hidden', timeout: 10000 })
  pass('项目字典列表、口径约束弹窗与项目详情抽屉正常（未编辑）')

  // ======================================================================
  step('9. /admin/rules 列表与 GB_2014 只读详情（通过页面导航取得 ID）')
  await goto(page, '/admin/rules')
  await page.locator('.el-table').first().waitFor({ state: 'visible', timeout: 20000 })
  const rulesText = await page.locator('body').innerText()
  ok(rulesText.includes('评分规则与版本治理') && rulesText.includes('全部版本') && rulesText.includes('已启用（只读）'), '评分规则治理页摘要加载')
  ok(!rulesText.includes('评分规则列表加载失败'), '评分规则列表未加载失败')
  const gbRow = page.locator('.el-table__row', { hasText: 'GB_2014' }).first()
  await gbRow.waitFor({ state: 'visible', timeout: 10000 })
  ok((await gbRow.innerText()).includes('GB_2014'), '规则列表包含 GB_2014')
  await shot(page, 'admin-08-rules-list.png')
  await gbRow.locator('button', { hasText: '查看版本' }).click()
  await page.waitForURL(/\/admin\/rules\/\d+$/, { timeout: 15000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(700)
  ok((await page.locator('.status-card__code').count()) === 0, 'GB_2014 规则详情未落入 404/状态页')
  await page.locator('.rules-table').waitFor({ state: 'visible', timeout: 20000 })
  const rulePagePath = new URL(page.url()).pathname
  const bannerText = await page.locator('.status-banner').innerText()
  ok(bannerText.includes('只读') && /GB_2014\s*·\s*v\d+/.test(bannerText), 'GB_2014 版本详情展示只读状态与版本')
  const ruleDetailText = await page.locator('body').innerText()
  ok(ruleDetailText.includes('只读：已启用版本不可编辑'), '规则详情提示已启用版本只读')
  ok((await page.locator('button', { hasText: '启用规则版本' }).count()) === 0, '已启用版本不显示“启用规则版本”')
  ok((await page.locator('button', { hasText: '保存并校验' }).count()) === 0, '已启用版本不显示“保存并校验”')
  ok((await page.locator('button', { hasText: '复制为新版本' }).count()) > 0, '已启用版本保留“复制为新版本”入口（未点击）')
  const ruleInputsTotal = await page.locator('.rules-table input').count()
  const ruleInputsDisabled = await page.locator('.rules-table input:disabled').count()
  ok(ruleInputsTotal > 0 && ruleInputsDisabled === ruleInputsTotal, `GB_2014 规则行输入均为禁用只读（${ruleInputsDisabled}/${ruleInputsTotal}）`)
  const rulesPager = page.locator('.rules-pager')
  await rulesPager.waitFor({ state: 'visible', timeout: 10000 })
  const readFirstRuleRow = async () => (await page.locator('.rules-table tbody tr').first().locator('input').evaluateAll((inputs) => inputs.map((input) => input.value))).join('|')
  const firstRowBefore = await readFirstRuleRow()
  await rulesPager.locator('.btn-next').click()
  await page.waitForTimeout(300)
  const firstRowAfter = await readFirstRuleRow()
  ok(firstRowBefore !== firstRowAfter, '规则分页可翻页阅读（只读分页）')
  await shot(page, 'admin-09-rule-gb-readonly.png')
  pass(`GB_2014 版本详情只读（${rulePagePath}）、规则分页与禁用输入正常`)

  // ======================================================================
  step('10. /admin/rules/new 新建规则表单加载（不保存/不校验/不启用）')
  await goto(page, '/admin/rules')
  await page.locator('.el-table').first().waitFor({ state: 'visible', timeout: 20000 })
  await page.locator('button', { hasText: '新建规则' }).first().click()
  await page.waitForURL(/\/admin\/rules\/new$/, { timeout: 15000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(700)
  ok((await page.locator('.status-card__code').count()) === 0, '新建评分规则页未落入 404/状态页')
  await page.locator('.rules-table').waitFor({ state: 'visible', timeout: 20000 })
  const newRuleText = await page.locator('body').innerText()
  ok(newRuleText.includes('新建评分规则草稿') && newRuleText.includes('规则版本属性'), '新建评分规则表单与基本信息加载')
  ok(newRuleText.includes('保存草稿') && newRuleText.includes('保存并校验') && newRuleText.includes('启用规则版本'), '新建表单展示保存/校验/启用入口（均未点击）')
  ok(newRuleText.includes('载入 DEMO 示例规则'), '新建评分规则页展示载入 DEMO 示例入口（未点击）')
  ok((await page.locator('.rules-table input:not(:disabled)').count()) > 0, '新建表单规则行仍为可编辑状态（仅加载）')
  const ruleSetWrites = mutatingRequests.filter((entry) => entry.path.startsWith('/api/v1/admin/rule-sets'))
  ok(ruleSetWrites.length === 0, '加载新建规则页未调用保存/校验/启用/复制规则接口')
  await shot(page, 'admin-10-rule-new.png')
  pass('新建评分规则表单加载正常，未保存/校验/启用')

  // ======================================================================
  step('11. /admin/audit 列表与动作筛选')
  await goto(page, '/admin/audit')
  await page.locator('.el-table').first().waitFor({ state: 'visible', timeout: 20000 })
  const auditText = await page.locator('body').innerText()
  ok(auditText.includes('操作审计与追溯'), '审计日志页面标题加载')
  ok((await page.locator('input[placeholder="搜索操作人、动作或说明"]').count()) > 0, '审计日志搜索框加载')
  ok(!auditText.includes('审计日志加载失败'), '审计日志未加载失败')
  ok((await page.locator('.el-table__row').count()) > 0, '审计日志列表展示记录')
  const actionWrapper = page.locator('.toolbar__left .el-select .el-select__wrapper').first()
  await actionWrapper.click()
  const actionOptions = page.locator('.el-select-dropdown:visible .el-select-dropdown__item')
  await actionOptions.first().waitFor({ state: 'visible', timeout: 5000 })
  ok((await actionOptions.count()) > 1, '审计动作筛选包含可选动作')
  const actionLabel = (await actionOptions.nth(1).innerText()).trim()
  await actionOptions.nth(1).click()
  await page.waitForTimeout(400)
  const actionChips = await page.locator('.action-chip').allInnerTexts()
  ok(actionChips.length > 0, '按动作筛选后仍有审计记录')
  ok(actionChips.every((text) => text.trim() === actionLabel), `动作筛选结果均为“${actionLabel}”`)
  await shot(page, 'admin-11-audit.png')
  pass(`审计日志列表与动作筛选（${actionLabel}）正常`)

  // ======================================================================
  step('12. /admin/overview 免测/批次列表与国标上报样例 CSV 下载')
  await goto(page, '/admin/overview')
  await page.getByRole('button', { name: /导出 CSV/ }).first().waitFor({ state: 'visible', timeout: 20000 })
  const overviewText = await page.locator('body').innerText()
  ok(overviewText.includes('免测与批次总览') && overviewText.includes('运营总览（只读）'), '运营总览页标题加载')
  ok(overviewText.includes('全校免测总览') && overviewText.includes('批次列表（只读）'), '免测与批次只读总览分区展示')
  ok(overviewText.includes('待审核') && overviewText.includes('已通过') && overviewText.includes('未通过'), '免测状态筛选入口展示')
  await shot(page, 'admin-12-overview.png')
  const exportCsvButton = page.locator('button', { hasText: '导出 CSV' }).first()
  const nationalResp = await withResponse(page, (res) => {
    if (res.request().method() !== 'GET') return false
    return /^\/api\/v1\/admin\/batches\/\d+\/national-export$/.test(new URL(res.url()).pathname)
  }, () => exportCsvButton.click(), '国标上报样例导出接口')
  ok(nationalResp.ok(), '国标上报样例导出接口返回 200')
  const nationalPayload = await nationalResp.json()
  ok(/^national-export-batch-\d+-\d{8}-\d{4}\.csv$/.test(nationalPayload.fileName), '国标导出文件名格式正确')
  ok(typeof nationalPayload.csv === 'string' && nationalPayload.csv.length > 0, '国标导出接口返回 CSV 文本')
  const exportDialog = page.getByRole('dialog', { name: '国标上报样例导出' })
  await exportDialog.waitFor({ state: 'visible', timeout: 10000 })
  const exportDialogText = await exportDialog.innerText()
  ok(exportDialogText.includes(nationalPayload.fileName) && exportDialogText.includes('数据'), '导出弹窗展示文件名与数据行提示')
  ok(exportDialogText.includes('数据校验提示') || exportDialogText.includes('数据校验通过'), '导出弹窗展示数据校验结果')
  await shot(page, 'admin-13-national-export-dialog.png', false)
  const nationalDownload = await downloadByClick(page, () => exportDialog.locator('.el-dialog__footer button', { hasText: '下载 CSV' }).click(), 'admin-national-export.csv')
  ok(nationalDownload.suggested.endsWith('.csv'), '国标样例下载文件名以 .csv 结尾')
  ok(nationalDownload.suggested === nationalPayload.fileName, '浏览器下载文件名与接口 fileName 一致')
  const nationalCsvText = fs.readFileSync(nationalDownload.target, 'utf8').replace(/^\uFEFF/, '')
  const nationalHeader = nationalCsvText.split(/\r?\n/)[0]
  for (const header of ['学号', '姓名', '性别', '年级', '学生分组', '类别', '修订', '总分', '等级', '规则版本', '生成时间']) {
    ok(nationalHeader.includes(header), '国标样例 CSV 表头包含：' + header)
  }
  await exportDialog.locator('.el-dialog__footer button', { hasText: '关闭' }).click()
  await exportDialog.waitFor({ state: 'hidden', timeout: 10000 })
  pass('批次列表与国标上报样例 CSV 下载成功，文件名与关键表头已核对')

  // ======================================================================
  step('13. /admin/growth/templates 页面加载与关键标签')
  await goto(page, '/admin/growth/templates')
  await page.locator('.el-table').first().waitFor({ state: 'visible', timeout: 20000 })
  const templateText = await page.locator('body').innerText()
  ok(templateText.includes('训练模板录入与提交'), '训练模板录入页标题加载')
  ok(templateText.includes('状态筛选') && templateText.includes('新建模板') && templateText.includes('刷新'), '训练模板页筛选/新建/刷新入口展示')
  ok(!templateText.includes('暂时无法读取模板') && !templateText.includes('模板列表加载失败'), '训练模板页未加载失败')
  ok(templateText.includes('编码 / 版本') && templateText.includes('场地 / 器材') && templateText.includes('状态'), '训练模板表格关键列展示')
  ok((await page.locator('.el-table__row').count()) > 0, '训练模板列表加载出演示模板')
  await shot(page, 'admin-14-growth-templates.png')
  pass('训练模板录入页与列表加载正常（未提交）')

  // ======================================================================
  step('14. /admin/growth/canteen 每日供应/菜品档案页签加载')
  await goto(page, '/admin/growth/canteen')
  await page.locator('.tabs-card').waitFor({ state: 'visible', timeout: 20000 })
  const canteenTabLabels = (await page.locator('.tabs-card .el-tabs__item').allInnerTexts()).map((text) => text.trim())
  ok(canteenTabLabels.includes('每日供应') && canteenTabLabels.includes('菜品档案'), '食堂页展示每日供应与菜品档案页签')
  await page.waitForFunction(() => !document.body.innerText.includes('正在读取供应列表') && !document.body.innerText.includes('正在读取菜品档案'), null, { timeout: 20000 })
  const canteenText = await page.locator('body').innerText()
  ok(canteenText.includes('食堂菜品与供应维护') && canteenText.includes('供应日期') && canteenText.includes('餐次'), '食堂页面标题与筛选标签加载')
  ok(!canteenText.includes('供应列表加载失败') && !canteenText.includes('菜品档案加载失败'), '食堂供应/菜品档案未加载失败')
  const offersTableCount = await page.locator('.el-table').count()
  const offersEmpty = canteenText.includes('该日期餐次暂无供应')
  ok(offersTableCount > 0 || offersEmpty, '每日供应列表或空态可见')
  if (offersTableCount === 0 && offersEmpty) {
    note('当日午餐供应为空（可能跨日或未重新确认），已验证每日供应空态')
  }
  await page.getByRole('tab', { name: '菜品档案' }).click()
  await page.waitForTimeout(500)
  const dishText = await page.locator('body').innerText()
  ok(dishText.includes('编码') && dishText.includes('名称 / 窗口') && dishText.includes('营养成分（每份）'), '菜品档案表格关键列展示')
  const dishTableVisible = await page.locator('.el-table').first().waitFor({ state: 'visible', timeout: 10000 }).then(() => true).catch(() => false)
  ok(dishTableVisible, '菜品档案列表加载')
  await shot(page, 'admin-15-growth-canteen.png')
  pass('食堂供应与菜品档案页签加载正常（未新增/编辑）')

  // ======================================================================
  step('15. /admin/growth/foods 页面加载与筛选/列表标签')
  await goto(page, '/admin/growth/foods')
  await page.locator('.el-table').first().waitFor({ state: 'visible', timeout: 20000 })
  const foodText = await page.locator('body').innerText()
  ok(foodText.includes('食物营养库') && foodText.includes('食物名称 / 别名') && foodText.includes('类别'), '食物营养库页面与筛选标签加载')
  ok(foodText.includes('大模型检索') && foodText.includes('手动新增食物') && foodText.includes('查询') && foodText.includes('重置'), '食物营养库操作入口展示（未点击）')
  ok(foodText.includes('每 100 克营养成分') && foodText.includes('过敏原 / 完整性') && foodText.includes('来源'), '食物营养库表格关键列展示')
  ok(!foodText.includes('食物营养库加载失败'), '食物营养库未加载失败')
  ok((await page.locator('.el-table__row').count()) > 0, '食物营养库列表加载出演示食物')
  await shot(page, 'admin-16-growth-foods.png')
  pass('食物营养库列表与筛选标签加载正常（未检索/新增/编辑）')

  // ======================================================================
  step('16. /admin/ext/model-console 概览、高德状态卡、模型渠道与路由页签')
  await goto(page, '/admin/ext/model-console')
  await page.locator('.summary-strip').waitFor({ state: 'visible', timeout: 20000 })
  const consoleText = await page.locator('body').innerText()
  ok(consoleText.includes('模型接入与切换控制台'), '模型控制台标题加载')
  ok(consoleText.includes('当前生效路由') && consoleText.includes('模型渠道'), '模型控制台概览卡加载')
  ok(!consoleText.includes('控制台加载失败'), '模型控制台未加载失败')
  const amapCard = page.locator('.summary-item', { hasText: '高德 Web Key' }).first()
  ok((await amapCard.count()) > 0, '高德 Web Key 状态卡存在')
  const amapText = (await amapCard.innerText()).replace(/\s+/g, ' ')
  ok(/已配置|未配置/.test(amapText), '高德 Web Key 状态卡展示配置状态（不发起高德请求）')
  ok(consoleText.includes('模型渠道（API Key 仅显示掩码）'), '模型渠道页签默认加载')
  const consoleTabLabels = (await page.locator('.console-tabs .el-tabs__item').allInnerTexts()).map((text) => text.trim())
  for (const label of ['模型渠道', '模型路由', '灰度开关', '占位图与日志']) {
    ok(consoleTabLabels.includes(label), '模型控制台页签存在：' + label)
  }
  await page.getByRole('tab', { name: '模型路由' }).click()
  await page.waitForFunction(() => {
    const route = document.querySelector('.growth-route')
    if (!route) return false
    return Boolean(route.querySelector('.el-select')) || Boolean(route.querySelector('[role="alert"]'))
  }, null, { timeout: 20000 })
  const growthRoute = page.locator('.growth-route')
  await growthRoute.waitFor({ state: 'visible', timeout: 10000 })
  const routeAlert = growthRoute.locator('[role="alert"]')
  if ((await routeAlert.count()) > 0) {
    throw new Error('成长模型路由加载失败：' + (await routeAlert.first().innerText()).trim())
  }
  await growthRoute.locator('.el-select').first().waitFor({ state: 'visible', timeout: 5000 })
  const growthRouteText = await growthRoute.innerText()
  ok(growthRouteText.includes('成长模型路由') && growthRouteText.includes('重启后恢复自动路由'), '成长模型路由卡加载（未切换）')
  ok((await growthRoute.locator('strong').count()) > 0, '成长模型路由展示当前生效模型')
  const routingText = await page.locator('.console-tabs').innerText()
  ok(routingText.includes('手动路由与热切换') && routingText.includes('范围类型') && routingText.includes('目标模型渠道'), '手动路由与热切换表单展示（未提交）')
  await shot(page, 'admin-17-model-console-routing.png')
  pass('模型控制台概览、高德状态卡、模型渠道与路由页签检查通过（未探测/未切换）')

  // ======================================================================
  step('17. /admin/ext/model-console 灰度开关与占位图/日志页签')
  await page.getByRole('tab', { name: '灰度开关' }).click()
  await page.locator('.flags-panel').waitFor({ state: 'visible', timeout: 10000 })
  await page.waitForFunction(() => {
    const panel = document.querySelector('.flags-panel')
    if (!panel) return false
    return Boolean(panel.querySelector('.el-table'))
      || panel.innerText.includes('尚未配置灰度开关')
      || panel.innerText.includes('灰度开关加载失败')
      || panel.innerText.includes('无权限查看灰度开关')
  }, null, { timeout: 20000 })
  const flagsText = await page.locator('.flags-panel').innerText()
  ok(flagsText.includes('灰度开关与回退') && flagsText.includes('新增/修改开关'), '灰度开关面板加载')
  ok(!flagsText.includes('灰度开关加载失败') && !flagsText.includes('无权限查看灰度开关'), '灰度开关未加载失败')
  const knownFlags = [
    ['V2_REPORT_AI', '分层报告 AI 解读'],
    ['V2_QUALITY_EVAL', '综合素质评价'],
    ['V2_PRESCRIPTION', 'FITT-VP 运动处方'],
    ['V2_NUTRITION', '营养参考'],
    ['V2_VENUE', '附近运动场所'],
  ]
  for (const [flagKey, label] of knownFlags) {
    ok(flagsText.includes(flagKey) && flagsText.includes(label), `已知灰度开关展示：${flagKey}（${label}）`)
  }
  await shot(page, 'admin-18-model-console-flags.png')
  await page.getByRole('tab', { name: '占位图与日志' }).click()
  await page.getByText('场所占位图配置').first().waitFor({ state: 'visible', timeout: 10000 })
  const logsText = await page.locator('.console-tabs').innerText()
  ok(logsText.includes('场所占位图配置') && logsText.includes('POI 类型') && logsText.includes('占位图路径'), '占位图配置表加载')
  ok(logsText.includes('模型切换与熔断日志') && logsText.includes('AI 审计日志'), '模型切换/审计日志区加载')
  await shot(page, 'admin-19-model-console-placeholders.png')
  pass('灰度开关已知清单与占位图/日志页签加载正常（未保存/未探测/未切换）')

  // ======================================================================
  step('18. /admin/analytics 页面加载、聚合维度筛选、打印与可用的 CSV/PNG 导出')
  const initialAnalyticsResp = await withResponse(page, (res) => {
    if (res.request().method() !== 'GET') return false
    return new URL(res.url()).pathname === '/api/v1/analytics/admin/overview'
  }, () => goto(page, '/admin/analytics'), '管理员全局分析接口')
  ok(initialAnalyticsResp.ok(), '管理员全局分析接口返回 200')
  const initialAnalytics = await initialAnalyticsResp.json()
  await page.locator('.analytics-toolbar').waitFor({ state: 'visible', timeout: 10000 })
  const analyticsText = await page.locator('body').innerText()
  ok(analyticsText.includes('全校体测数据治理与群体分析') && analyticsText.includes('当前范围'), '管理员分析页标题与范围摘要加载')
  ok(analyticsText.includes('规则版本') && analyticsText.includes('学期') && analyticsText.includes('班级') && analyticsText.includes('聚合维度'), '管理员分析筛选器加载')
  ok(!analyticsText.includes('全局分析数据加载失败'), '管理员分析未加载失败')
  const analyticsExportButton = page.locator('button', { hasText: '导出 CSV' }).first()
  const analyticsSuppressed = initialAnalytics.suppressed === true
  let analyticsExportsTested = false
  if (analyticsSuppressed) {
    const validSample = initialAnalytics.sample?.validPublished ?? 0
    const expectedTitle = validSample === 0 ? '暂无有效的已发布成绩' : '有效样本不足，已隐藏汇总指标与图表'
    await page.getByText(expectedTitle).first().waitFor({ state: 'visible', timeout: 10000 })
    ok((await page.locator('.kpi-grid').count()) === 0, '小样本/空态时 KPI 区块隐藏')
    ok(await analyticsExportButton.isDisabled(), '小样本/空态时“导出 CSV”禁用')
    ok((await page.locator('.echart__toggle', { hasText: '导出 PNG' }).count()) === 0, '小样本/空态时不渲染图表 PNG 导出入口')
    // 即使小样本抑制，页面仍保留非个人治理图（规则版本覆盖）；该图在抑制态不提供 PNG 导出。
    await page.locator('.chart-card', { hasText: '规则版本覆盖' }).locator('canvas').first().waitFor({ state: 'visible', timeout: 15000 })
    ok((await page.locator('.chart-card', { hasText: '规则版本覆盖' }).locator('canvas').count()) > 0, '小样本下仍展示非个人治理图：规则版本覆盖')
    note(`当前管理员分析有效样本 n=${validSample}（<5）按设计抑制，KPI/汇总图表/CSV/PNG 未触发；规则版本覆盖等治理图仍保留但不提供 PNG 导出。如需验证 CSV/PNG 与汇总图表，需在有效已发布样本 ≥5 的环境中运行`)
  } else {
    ok((await page.locator('.kpi-grid').count()) > 0, '有效样本充足时 KPI 区块展示')
    await page.locator('.echart canvas').first().waitFor({ state: 'visible', timeout: 20000 })
    ok(!(await analyticsExportButton.isDisabled()), '有效样本充足时“导出 CSV”可用')
    const analyticsCsvDownload = await downloadByClick(page, () => analyticsExportButton.click(), 'admin-analytics.csv')
    ok(analyticsCsvDownload.suggested.endsWith('.csv'), '管理员分析 CSV 文件名以 .csv 结尾')
    const analyticsCsvText = fs.readFileSync(analyticsCsvDownload.target, 'utf8')
    for (const header of ['导出时间', '规则版本', '聚合维度', '小样本规则']) {
      ok(analyticsCsvText.includes(header), '管理员分析 CSV 包含：' + header)
    }
    const pngToggle = page.locator('.echart__toggle', { hasText: '导出 PNG' }).first()
    await pngToggle.waitFor({ state: 'visible', timeout: 10000 })
    const analyticsPngDownload = await downloadByClick(page, () => pngToggle.click(), 'admin-analytics-chart.png')
    ok(analyticsPngDownload.suggested.endsWith('.png'), '管理员分析 PNG 文件名以 .png 结尾')
    const pngBuffer = fs.readFileSync(analyticsPngDownload.target)
    ok(pngBuffer.length > 5000 && pngBuffer[0] === 0x89 && pngBuffer[1] === 0x50, '管理员分析导出 PNG 为有效图片')
    analyticsExportsTested = true
  }
  await shot(page, 'admin-20-analytics.png')
  const dimensionWrapper = page.locator('.analytics-toolbar__field', { hasText: '聚合维度' }).locator('.el-select__wrapper').first()
  const dimensionResp = await withResponse(page, (res) => {
    if (res.request().method() !== 'GET') return false
    const url = new URL(res.url())
    return url.pathname === '/api/v1/analytics/admin/overview' && url.searchParams.get('dimension') === 'MAJOR'
  }, () => chooseOption(page, dimensionWrapper, '按专业'), '切换聚合维度为按专业')
  ok(dimensionResp.ok(), '切换聚合维度后接口返回 200')
  const dimensionPayload = await dimensionResp.json()
  ok(dimensionPayload.dimension === 'MAJOR', '聚合维度接口返回 MAJOR')
  await page.waitForTimeout(500)
  ok((await page.locator('.analytics-toolbar__summary').innerText()).includes('按专业'), '页面筛选摘要更新为“按专业”')
  await page.evaluate(() => {
    window.__hcAdminPrintCalls = 0
    window.print = () => {
      window.__hcAdminPrintCalls += 1
    }
  })
  await page.locator('button', { hasText: '打印本页' }).first().click()
  await page.waitForFunction(() => window.__hcAdminPrintCalls === 1, null, { timeout: 5000 })
  ok(true, '打印按钮调用了 window.print')
  pass(analyticsExportsTested
    ? '管理员统计分析加载、聚合维度筛选、CSV/PNG 下载与打印调用正常'
    : '管理员统计分析加载、聚合维度筛选、治理图与打印调用正常（当前小样本抑制，汇总图表/CSV/PNG 按设计未触发）')

  // ======================================================================
  step('19. /admin/analytics 空态（通过规则版本筛选进入无批次版本）')
  const latestAnalytics = dimensionPayload
  if ((latestAnalytics.sample?.validPublished ?? 0) === 0) {
    ok((await page.locator('body').innerText()).includes('暂无有效的已发布成绩'), '当前规则版本无有效样本时展示空态')
    ok((await page.locator('.kpi-grid').count()) === 0, '空态时 KPI 区块隐藏')
    await shot(page, 'admin-21-analytics-empty.png')
    pass('管理员分析当前已处于无有效样本空态')
  } else {
    const emptyRuleSet = (latestAnalytics.ruleSetCoverage || []).find((item) => item.batchCount === 0)
    if (!emptyRuleSet) {
      skipStep('当前演示库没有无批次规则版本，无法通过只读规则版本筛选触发“暂无有效的已发布成绩”空态')
    } else {
      const emptyOption = (latestAnalytics.ruleSets || []).find((item) => item.id === emptyRuleSet.id)
      ok(emptyOption && emptyOption.label, '无批次规则版本出现在筛选选项中')
      const ruleSetWrapper = page.locator('.analytics-toolbar__field', { has: page.locator('label', { hasText: '规则版本' }) }).locator('.el-select__wrapper').first()
      const emptyResp = await withResponse(page, (res) => {
        if (res.request().method() !== 'GET') return false
        const url = new URL(res.url())
        return url.pathname === '/api/v1/analytics/admin/overview' && url.searchParams.get('ruleSetId') === String(emptyRuleSet.id)
      }, async () => {
        await ruleSetWrapper.click()
        const options = page.locator('.el-select-dropdown:visible .el-select-dropdown__item')
        await options.first().waitFor({ state: 'visible', timeout: 5000 })
        const count = await options.count()
        for (let i = 0; i < count; i += 1) {
          if ((await options.nth(i).innerText()).trim() === emptyOption.label) {
            await options.nth(i).click()
            return
          }
        }
        throw new Error('规则版本下拉中未找到无批次规则版本选项')
      }, '切换到无批次规则版本以验证空态')
      ok(emptyResp.ok(), '无批次规则版本筛选返回 200')
      const emptyPayload = await emptyResp.json()
      ok(emptyPayload.suppressed === true && (emptyPayload.sample?.validPublished ?? 0) === 0, '无批次规则版本返回 suppressed 且有效样本为 0')
      await page.waitForFunction(() => document.body.innerText.includes('暂无有效的已发布成绩'), null, { timeout: 10000 })
      await page.getByText('本页不展示 KPI、分数段、单项率和分组指标').first().waitFor({ state: 'visible', timeout: 5000 })
      ok((await page.locator('.kpi-grid').count()) === 0, '空态时 KPI 区块隐藏')
      await shot(page, 'admin-21-analytics-empty.png')
      pass('通过规则版本筛选触发并验证管理员分析空态')
    }
  }

  // ======================================================================
  step('20. V14 通知：顶栏公告弹层与 /notifications 只读检查')
  const bell = page.locator('.topbar__bell')
  await bell.waitFor({ state: 'visible', timeout: 10000 })
  const bellLabel = await bell.getAttribute('aria-label')
  ok((bellLabel || '').includes('打开公告'), '顶栏铃铛公告入口存在')
  await bell.click()
  await page.waitForFunction(() => {
    const panel = document.querySelector('.notice-panel-dialog')
    if (!panel) return false
    return Boolean(panel.querySelector('.notice-row'))
      || panel.innerText.includes('暂无公告')
      || panel.innerText.includes('公告加载失败')
  }, null, { timeout: 20000 })
  const noticePanel = page.locator('.notice-panel-dialog')
  await noticePanel.waitFor({ state: 'visible', timeout: 10000 })
  const panelText = await noticePanel.innerText()
  ok(panelText.includes('公告') && /\d+\s*未读/.test(panelText), '公告弹层展示未读数量')
  ok(!panelText.includes('公告加载失败'), '公告弹层未加载失败')
  ok(panelText.includes('全部已读'), '公告弹层展示“全部已读”入口（未点击）')
  const panelRows = await noticePanel.locator('.notice-row').count()
  if (panelRows > 0) {
    await noticePanel.locator('.notice-row').first().click()
    const noticeDetail = page.locator('.notice-detail-dialog')
    await noticeDetail.waitFor({ state: 'visible', timeout: 10000 })
    const detailText = await noticeDetail.innerText()
    ok(detailText.includes('公告详情'), '公告详情可打开（只读详情，不自动标记已读）')
    ok(detailText.includes('标记已读') || detailText.includes('已读') || detailText.includes('前往查看'), '公告详情展示已读/跳转只读状态')
    await shot(page, 'admin-22-notification-panel.png', false)
    await noticeDetail.locator('button[aria-label="关闭公告"]').click()
    await noticeDetail.waitFor({ state: 'hidden', timeout: 10000 })
  } else {
    ok(panelText.includes('暂无公告'), '无通知时公告弹层展示空态')
    await shot(page, 'admin-22-notification-panel.png', false)
  }
  await noticePanel.locator('button[aria-label="关闭公告"]').click()
  await noticePanel.waitFor({ state: 'hidden', timeout: 10000 })
  await goto(page, '/notifications')
  await page.waitForFunction(() => !document.body.innerText.includes('正在加载通知'), null, { timeout: 20000 })
  const centerText = await page.locator('body').innerText()
  ok(centerText.includes('通知中心'), '通知中心标题加载')
  ok((await page.locator('section.filter-card[aria-label="通知筛选"]').count()) > 0, '通知中心筛选区存在')
  ok(!centerText.includes('通知加载失败'), '通知中心未加载失败')
  ok(centerText.includes('通知类型'), '通知中心提供类型筛选')
  const notificationTabs = page.locator('.filter-tabs .el-tabs__item')
  const notificationTabLabels = (await notificationTabs.allInnerTexts()).map((text) => text.trim())
  ok(notificationTabLabels.includes('全部'), '通知中心包含“全部”页签')
  const unreadTab = notificationTabs.filter({ hasText: '未读' }).first()
  const unreadTabLabel = (await unreadTab.innerText()).trim()
  const unreadMatch = unreadTabLabel.match(/未读（(\d+)）/)
  ok(unreadMatch, '通知中心展示未读数：' + unreadTabLabel)
  const unreadCount = Number(unreadMatch[1])
  const markAllButton = page.locator('button.mark-all').first()
  ok((await markAllButton.isDisabled()) === (unreadCount === 0), '“全部已读”按钮状态与未读数一致（未点击）')
  if (unreadCount > 0) {
    const unreadResp = await withResponse(page, (res) => {
      if (res.request().method() !== 'GET') return false
      const url = new URL(res.url())
      return url.pathname === '/api/v1/notifications' && url.searchParams.get('unreadOnly') === 'true'
    }, () => unreadTab.click(), '切换通知未读页签')
    ok(unreadResp.ok(), '未读通知筛选接口返回 200')
    await page.waitForFunction(() => !document.body.innerText.includes('正在加载通知'), null, { timeout: 20000 })
    await page.waitForTimeout(400)
    const unreadRowCount = await page.locator('.notice-row').count()
    ok(unreadRowCount > 0, '未读页签展示未读通知')
    ok((await page.locator('.notice-row .notice--unread').count()) === unreadRowCount, '未读页签过滤结果均为未读')
    await withResponse(page, (res) => {
      if (res.request().method() !== 'GET') return false
      const url = new URL(res.url())
      const unreadOnly = url.searchParams.get('unreadOnly')
      return url.pathname === '/api/v1/notifications' && (unreadOnly === 'false' || unreadOnly === null)
    }, () => page.getByRole('tab', { name: '全部', exact: true }).click(), '切回通知全部页签').then((res) => ok(res.ok(), '切回全部通知接口返回 200'))
  } else {
    const emptyUnreadResp = await withResponse(page, (res) => {
      if (res.request().method() !== 'GET') return false
      const url = new URL(res.url())
      return url.pathname === '/api/v1/notifications' && url.searchParams.get('unreadOnly') === 'true'
    }, () => unreadTab.click(), '切换通知未读页签')
    ok(emptyUnreadResp.ok(), '未读通知筛选接口返回 200')
    await page.waitForFunction(() => !document.body.innerText.includes('正在加载通知'), null, { timeout: 20000 })
    await page.waitForTimeout(300)
    await page.getByText('当前筛选下没有通知').first().waitFor({ state: 'visible', timeout: 10000 })
    await withResponse(page, (res) => {
      if (res.request().method() !== 'GET') return false
      const url = new URL(res.url())
      const unreadOnly = url.searchParams.get('unreadOnly')
      return url.pathname === '/api/v1/notifications' && (unreadOnly === 'false' || unreadOnly === null)
    }, () => page.getByRole('tab', { name: '全部', exact: true }).click(), '切回通知全部页签').then((res) => ok(res.ok(), '切回全部通知接口返回 200'))
  }
  await page.waitForTimeout(400)
  await shot(page, 'admin-23-notifications-center.png')
  note('通知“标记已读/全部已读”写操作未执行：按分工由学生通知脚本或人工覆盖，避免与其它脚本相互影响')
  pass('V14 通知公告弹层、通知中心加载/未读/筛选/空态只读检查通过')

  // ======================================================================
  step('21. 收口：API 状态、浏览器异常、外部请求与写请求白名单')
  const fatalApi = apiFailures.filter((entry) => entry.status === 404 || entry.status === 500)
  ok(fatalApi.length === 0, '管理页关键 API 未出现 404/500：' + joinList(fatalApi))
  ok(apiFailures.length === 0, '管理页关键 API 未出现其它未预期错误：' + joinList(apiFailures))
  ok(browserIssues.length === 0, '浏览器无未预期 console/page error：' + joinList(browserIssues))
  ok(externalRequests.length === 0, '未出现外部网络请求（模型/高德/第三方）：' + joinList(externalRequests))
  const allowedWrites = new Set([
    '/api/v1/sessions', // 登录
    '/api/v1/admin/users/import/preview', // 账号 CSV 预检（只读，POST 仅做解析校验）
  ])
  if (MUTATIONS) {
    allowedWrites.add('/api/v1/admin/users')
    allowedWrites.add('/api/v1/admin/users/import')
  }
  const unexpectedWrites = mutatingRequests.filter((entry) => !allowedWrites.has(entry.path))
  ok(unexpectedWrites.length === 0, '未出现未预期写请求：' + joinList(unexpectedWrites))
  if (!MUTATIONS) {
    ok(!mutatingRequests.some((entry) => entry.path === '/api/v1/admin/users' || entry.path === '/api/v1/admin/users/import'), '只读模式下未创建账号或确认导入')
  }
  console.log(`  · 已检查 API 响应 ${apiResponseCount} 个；过滤预期 401/403 ${expectedAuthz.length} 个`)
  console.log(`  · 捕获写请求 ${mutatingRequests.length} 个：${mutatingRequests.map((entry) => `${entry.method} ${entry.path}`).join(' | ') || '无'}`)
  pass('API 状态、浏览器异常、外部请求与写请求范围收口通过')

  console.log('\n====================================================')
  if (MUTATIONS) {
    console.log(`写操作模式：已创建临时登录名 ${CREATE_LOGIN}、${IMPORT_LOGIN}（口令不输出；无删除接口，请人工清理/停用）`)
  }
  console.log(`共 ${stepCount} 个步骤：通过 ${passed.length} 项；跳过步骤 ${skippedSteps.length} 项；条件提示 ${notes.length} 条`)
  for (const item of skippedSteps) console.log('  ↷ 跳过：' + item)
  for (const item of notes) console.log('  · 说明：' + item)
  console.log(`证据目录：${OUT}`)
  console.log(`通过项：${passed.length} 项`)
  passed.forEach((item, index) => console.log(`  ${index + 1}. ${item}`))
} catch (error) {
  console.error('\n✗ E2E 失败（当前步骤：' + activeStep + '）：' + (error?.message || error))
  console.error('已通过步骤：' + (passed.length ? passed.join(' / ') : '无'))
  if (apiFailures.length) console.error('未预期 API：' + joinList(apiFailures))
  if (browserIssues.length) console.error('浏览器异常：' + joinList(browserIssues))
  if (adminSession?.page) {
    await shot(adminSession.page, 'admin-failure.png', false).catch(() => {})
  }
  process.exitCode = 1
} finally {
  if (adminSession?.context) await adminSession.context.close().catch(() => {})
  await browser.close()
}
