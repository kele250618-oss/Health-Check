/**
 * 阶段 D：教师端模块只读 E2E（无头 Edge / Chromium）
 *
 * 覆盖范围（以当前工作区实际路由/菜单/代码为准）：
 *   - teacher1 登录 → /teacher 工作台：授权班级、批次卡片、菜单、顶栏通知铃铛、/notifications
 *   - 已授权种子批次工作台：名单、CSV 帮助区、免测审核页签、逐条录入/补测入口（只读，不提交）
 *   - /teacher/tests/:id 评分/复核详情只读加载（从名单进入，测试 ID 不硬编码；不评分、不生成报告、不复核、不发布）
 *   - /teacher/batches/:id/analytics：KPI/图表或空态、小样本抑制展示
 *   - /teacher/growth/templates、adjustments、reviews、class、/teacher/ext/prescriptions：加载、筛选/空态/只读
 *   - teacher2 访问未授权批次的页面/接口被拒绝（当前前端守卫仅按角色判定，对象级由后端 403，页面显示错误态）
 *   - 条件项：如存在 teacher1 已授权的 GB_2014 批次，则核对录入精度提示与 GB 评分详情只读展示
 *
 * 前置条件：
 *   1) 串行完成阶段 B/C 后，开发库为 seed_demo_flow.py 演示种子 + browser_flow + growth_flow 的状态；
 *      种子批次名「2026 年秋季学期模拟体测」，学生甲/乙已发布（86.0/84.0），学生丙免测待审。
 *   2) 后端 http://127.0.0.1:18080 或前端代理实际指向的后端可用；前端默认 http://127.0.0.1:5173。
 *      需要 GROWTH_ENABLED=true、EXT_V2_ENABLED=true、APP_DEMO_ENABLED=true。
 *   3) teacher1/teacher2 演示账号可用（README：Demo@1234）。可通过 HC_DEMO_PASSWORD 覆盖密码。
 *   4) 运行期间不要并发执行全链路 B/C、后端测试、Maven/npm/Vitest/Playwright/SQL 或其他 E2E；
 *      脚本登录会写 LOGIN 审计；访问教师批次分析页会写 ANALYTICS_BATCH_VIEW，小样本时还会写
 *      ANALYTICS_SMALL_SAMPLE_VIEW（虽无业务数据写入，仍应独占窗口串行执行）。
 *
 * 运行：
 *   cd tests/e2e && node full_chain_teacher.mjs
 * 环境变量：
 *   HC_FRONTEND            前端地址，默认 http://127.0.0.1:5173
 *   EDGE_PATH              浏览器可执行文件（默认查找本机 Edge / Chrome）
 *   HC_DEMO_PASSWORD       演示账号密码，默认 Demo@1234
 *   FULL_CHAIN_MUTATIONS   预留门控；本脚本不包含任何业务写步骤，即使设为 1 也不会启用写操作
 *
 * 只读约定：
 *   - 本脚本只包含登录和 GET 检查；不提交/评分/复核/发布/审核/保存/标记已读，不生成报告，不调用真实模型或高德。
 *   - 任何写操作都必须由 FULL_CHAIN_MUTATIONS=1 门控；本脚本当前没有写步骤。运行时守卫仍会拦截除
 *     POST /api/v1/sessions（登录）之外的 API 非 GET 请求，并作为失败记录，避免误触演示库。
 *   - 脚本会主动拦截并记录所有非本机外部请求，避免意外触发外部依赖。
 *
 * 截图：docs/evidence/full-chain-20261227/stageD-teacher-*.png
 * 说明：本脚本不重置数据库，也不创建批次/学生；GB_2014 批次若在当前数据中不存在，按条件项跳过，不伪造结果。
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const BASE = (process.env.HC_FRONTEND || 'http://127.0.0.1:5173').replace(/\/+$/, '')
const OUT = path.join(ROOT, 'docs', 'evidence', 'full-chain-20261227')
const DEMO_PASSWORD = process.env.HC_DEMO_PASSWORD || 'Demo@1234'
const DEMO_BATCH_NAME = '2026 年秋季学期模拟体测'
const DEMO_CLASS_NAME = '2024级 社会体育指导与管理 1 班'
const FULL_CHAIN_MUTATIONS = process.env.FULL_CHAIN_MUTATIONS === '1'
const MAX_WAIT = 20000
const BASE_HOST = new URL(BASE).hostname
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', BASE_HOST])

fs.mkdirSync(OUT, { recursive: true })

if (FULL_CHAIN_MUTATIONS) {
  console.log('注意：FULL_CHAIN_MUTATIONS=1 已设置，但本脚本没有业务写步骤；只读守卫仍然开启。')
}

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
const skipped = []
const sessions = []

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
function skip(name, reason = '') {
  skipped.push({ name, reason })
  console.log('  ↷ 条件跳过：' + name + (reason ? '（' + reason + '）' : ''))
}

async function newPage(label, viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  const issues = []
  const record = { label, context, page, issues }
  sessions.push(record)

  page.on('pageerror', (err) => issues.push('pageerror: ' + err.message))
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const text = msg.text()
    // 与现有 browser_flow/growth_flow 一致：未登录探测和对象级越权会产生预期 401/403。
    if (text.includes('favicon')) return
    if (text.includes('401') || text.includes('403')) return
    issues.push('console: ' + text)
  })
  page.on('response', (response) => {
    const status = response.status()
    if (status < 400) return
    // 401 未登录探测、403 对象级拒绝由具体断言单独核对；其他 4xx/5xx 都视为未预期错误。
    if (status === 401 || status === 403) return
    const url = response.url()
    if (!/^https?:\/\//.test(url)) return
    if (url.includes('favicon')) return
    issues.push(`HTTP ${status}: ${response.request().method()} ${url}`)
  })

  // 全程只读守卫：拦截外部请求；除登录外拦截任何业务写请求。
  await page.route('**/*', (route) => {
    const request = route.request()
    let url
    try {
      url = new URL(request.url())
    } catch {
      return route.continue()
    }

    if (url.protocol === 'http:' || url.protocol === 'https:') {
      if (!LOCAL_HOSTS.has(url.hostname)) {
        issues.push(`blocked external request: ${request.method()} ${request.url()}`)
        return route.abort('blockedbyclient')
      }
    }

    if (url.pathname.startsWith('/api/v1/')) {
      const method = request.method().toUpperCase()
      if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
        // 登录是唯一允许的非 GET 认证请求；本脚本不执行登出。
        if (method === 'POST' && url.pathname === '/api/v1/sessions') {
          return route.continue()
        }
        issues.push(`blocked non-GET API request (read-only): ${method} ${url.pathname}`)
        return route.abort('blockedbyclient')
      }
    }
    return route.continue()
  })

  return record
}

async function goto(page, pathname) {
  await page.goto(BASE + pathname, { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
}

async function shot(page, filename, fullPage = true) {
  if (!fullPage) {
    await page.screenshot({ path: path.join(OUT, filename), fullPage: false })
    return
  }
  await page.evaluate(() => {
    window.scrollTo(0, 0)
    const style = document.createElement('style')
    style.id = 'hc-e2e-shot-style'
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
  await page.screenshot({ path: path.join(OUT, filename), fullPage: true })
  await page.evaluate(() => document.getElementById('hc-e2e-shot-style')?.remove())
}

async function loginUI(page, loginName, landing) {
  await page.goto(BASE + '/login', { waitUntil: 'networkidle' })
  const card = page.locator('.account', { hasText: loginName }).first()
  if ((await card.count()) > 0) {
    await card.click()
  } else {
    await page.locator('input[autocomplete="username"]').fill(loginName)
    await page.locator('input[autocomplete="current-password"]').fill(DEMO_PASSWORD)
  }
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname.startsWith(landing), { timeout: MAX_WAIT })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(700)
}

async function clickMenu(page, label, expectedPath) {
  const item = page.locator('.sidebar__nav .menu-item', { hasText: label }).first()
  await item.waitFor({ state: 'visible', timeout: MAX_WAIT })
  await item.click()
  await page.waitForURL((url) => url.pathname === expectedPath, { timeout: MAX_WAIT })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(600)
}

async function chooseOption(page, selectLocator, optionText) {
  await selectLocator.click()
  const option = page.locator('.el-select-dropdown__item:visible', { hasText: optionText }).last()
  await option.waitFor({ state: 'visible', timeout: MAX_WAIT })
  await option.click()
  await page.waitForTimeout(500)
}

async function getJsonViaPage(page, pathname) {
  const response = await page.request.get(BASE + pathname)
  const text = await response.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }
  return { response, data, text }
}

let demoBatchId = null
let demoTestId = null

try {
  // ============================================================
  step('1. teacher1 登录、授权工作台、菜单入口与通知铃铛（只读）')
  const t1 = await newPage('teacher1')
  const tp = t1.page
  await loginUI(tp, 'teacher1', '/teacher')

  await tp.locator('.batch-row, .batch-panel .state-panel--empty').first().waitFor({ state: 'visible', timeout: MAX_WAIT })
  await tp.locator('.class-list, .side-empty').first().waitFor({ state: 'visible', timeout: MAX_WAIT })
  const homeText = await tp.locator('body').innerText()
  ok(homeText.includes('FitInsight'), '教师工作台展示 FitInsight 品牌')
  ok(homeText.includes('教师端') && homeText.includes('学生成绩登记'), '工作台展示教师端和学生成绩登记入口')

  const teacherMenuLabels = [
    '学生成绩登记',
    '计划调整审核',
    '周报解释复核',
    '班级成长汇总',
    '训练模板治理',
    '训练处方复核',
  ]
  for (const label of teacherMenuLabels) {
    ok((await tp.locator('.sidebar__nav .menu-item', { hasText: label }).count()) > 0, '教师菜单入口存在：' + label)
  }
  ok(homeText.includes('授权班级') && homeText.includes('负责批次'), '工作台展示授权班级与负责批次指标')
  ok(homeText.includes(DEMO_CLASS_NAME), '工作台展示管理员已授权的演示班级')
  const homeBatchRows = tp.locator('.batch-row')
  ok((await homeBatchRows.count()) > 0, '工作台展示授权批次卡片')
  const homeBatchTexts = await homeBatchRows.allInnerTexts()
  if (!homeBatchTexts.some((text) => text.includes(DEMO_BATCH_NAME))) {
    skip('种子演示批次未出现在工作台最近批次卡片（仅展示前 6 个）', '后续按接口返回的批次 ID 定位入口')
  }
  await shot(tp, 'stageD-teacher-01-home.png')
  pass('教师工作台：授权班级/批次卡片、指标与 6 个菜单入口')

  // 通知铃铛：只打开和关闭，不点击“全部已读”/“标记已读”。
  const notifBefore = await getJsonViaPage(tp, '/api/v1/notifications?limit=50')
  ok(notifBefore.response.status() === 200 && Array.isArray(notifBefore.data?.items), '通知列表接口可读取')
  await tp.locator('.topbar__bell').click()
  const noticePanel = tp.locator('.el-dialog:visible', { has: tp.locator('.notice-head') }).first()
  await noticePanel.waitFor({ state: 'visible', timeout: MAX_WAIT })
  await tp.waitForTimeout(500)
  const panelText = await noticePanel.innerText()
  ok(panelText.includes('公告') && panelText.includes('未读'), '顶栏通知铃铛可打开公告弹层')
  await shot(tp, 'stageD-teacher-02-notification-panel.png', false)

  const noticeRows = noticePanel.locator('.notice-row')
  if ((await noticeRows.count()) > 0) {
    await noticeRows.first().click()
    const noticeDetail = tp.locator('.el-dialog:visible', { has: tp.locator('.notice-detail') }).first()
    await noticeDetail.waitFor({ state: 'visible', timeout: MAX_WAIT })
    ok((await noticeDetail.locator('.notice-detail__title').count()) > 0, '公告详情可只读打开')
    await noticeDetail.locator('button[aria-label="关闭公告"]').click()
    await tp.waitForTimeout(300)
    pass('通知弹层条目与公告详情可只读打开（未标记已读）')
  } else {
    ok(panelText.includes('暂无公告'), '无通知时弹层展示空态')
    pass('通知弹层可打开（当前为空态，未标记已读）')
  }
  await noticePanel.locator('button[aria-label="关闭公告"]').click()
  await tp.waitForTimeout(300)

  const notifAfter = await getJsonViaPage(tp, '/api/v1/notifications?limit=50')
  ok(notifAfter.response.status() === 200, '通知列表只读复核接口可读取')
  const beforeById = new Map((notifBefore.data.items || []).map((item) => [item.id, item]))
  for (const item of notifAfter.data.items || []) {
    const prev = beforeById.get(item.id)
    if (!prev) continue
    ok(prev.read === item.read && (prev.readAt || null) === (item.readAt || null), `只读查看未改变通知已读状态（id=${item.id}）`)
  }
  pass('通知只读检查：未改变已读/未读状态')

  await goto(tp, '/notifications')
  await tp.locator('.notice-list, .state-panel--empty, .state-panel--error').first().waitFor({ state: 'visible', timeout: MAX_WAIT })
  const notificationCenterText = await tp.locator('body').innerText()
  ok(notificationCenterText.includes('通知中心') && notificationCenterText.includes('站内消息'), '通知中心页面加载')
  ok((await tp.locator('.state-panel--error').count()) === 0, '通知中心无加载错误')
  if ((await tp.locator('.notice-list').count()) > 0) {
    ok(notificationCenterText.includes('未读') && notificationCenterText.includes('全部已读'), '通知中心展示通知列表与只读操作区')
  } else {
    ok(notificationCenterText.includes('暂无通知'), '通知中心展示空态')
  }
  await shot(tp, 'stageD-teacher-03-notification-center.png')
  pass('通知中心页面加载（只读，未标记已读）')

  // 回到教师首页，继续进入授权批次。
  await clickMenu(tp, '学生成绩登记', '/teacher')
  await tp.locator('.batch-row, .batch-panel .state-panel--empty').first().waitFor({ state: 'visible', timeout: MAX_WAIT })

  // ============================================================
  step('2. teacher1 进入种子已授权批次（按名称/接口定位，不硬编码 ID）')
  const batchesRes = await getJsonViaPage(tp, '/api/v1/batches')
  ok(batchesRes.response.status() === 200 && Array.isArray(batchesRes.data), '批次列表接口可读取')
  const demoBatch =
    batchesRes.data.find((b) => b.name === DEMO_BATCH_NAME) ||
    batchesRes.data.find((b) => b.name.includes('秋季学期模拟体测') && !b.name.includes('历史对照'))
  ok(!!demoBatch, '接口中存在种子演示批次')
  ok(demoBatch.ruleSetCode === 'DEMO_2024', '种子演示批次绑定 DEMO_2024 规则')
  demoBatchId = demoBatch.id

  const demoCard = tp.locator('.batch-row', { hasText: DEMO_BATCH_NAME }).first()
  if ((await demoCard.count()) > 0) {
    await demoCard.locator('button', { hasText: '进入成绩登记' }).first().click()
    await tp.waitForURL((url) => url.pathname === `/teacher/batches/${demoBatchId}`, { timeout: MAX_WAIT })
    await tp.waitForLoadState('networkidle')
    await tp.waitForTimeout(600)
    pass('从工作台批次卡片进入教师批次工作台（未硬编码批次 ID）')
  } else {
    await goto(tp, `/teacher/batches/${demoBatchId}`)
    skip('未在卡片中看到种子批次入口，改按接口定位后直接进入批次路由')
  }
  ok(Number(new URL(tp.url()).pathname.split('/').pop()) === demoBatchId, '批次路由 ID 与接口返回一致')

  // ============================================================
  step('3. 教师批次工作台：概览、名单、CSV 帮助区、免测审核页签、逐条录入/补测入口（只读）')
  await tp.locator('.batch-hero').waitFor({ state: 'visible', timeout: MAX_WAIT })
  await tp.locator('.batch-tabs').waitFor({ state: 'visible', timeout: MAX_WAIT })
  await tp.getByRole('tab', { name: '学生名单与进度' }).click()
  await tp.locator('.el-tab-pane:visible .el-table__row').first().waitFor({ state: 'visible', timeout: MAX_WAIT })
  let batchText = await tp.locator('body').innerText()
  ok(batchText.includes(DEMO_BATCH_NAME), '批次工作台展示种子批次名称')
  ok(batchText.includes('应测') && batchText.includes('已测') && batchText.includes('免测') && batchText.includes('待补测'), '批次概览展示应测/已测/免测/待补测口径')
  ok(batchText.includes('DEMO_2024') && batchText.includes('模拟数据'), '批次工作台展示 DEMO_2024 与模拟数据标记')
  const rosterText = await tp.locator('.el-tab-pane:visible').innerText()
  ok(rosterText.includes('学生甲') && rosterText.includes('学生乙'), '名单展示种子学生甲/乙')
  const rosterCountText = await tp.locator('.el-tab-pane:visible .table-toolbar__count').first().innerText()
  ok(/共 \d+ \/ \d+ 人/.test(rosterCountText), '名单展示人数计数：' + rosterCountText.trim())
  await shot(tp, 'stageD-teacher-04-batch-roster.png')
  pass('批次工作台：概览与名单加载')

  const rosterRes = await getJsonViaPage(tp, `/api/v1/batches/${demoBatchId}/roster`)
  ok(rosterRes.response.status() === 200 && Array.isArray(rosterRes.data), '批次名单接口可读取')
  const roster = rosterRes.data
  const testCandidate =
    roster.find((row) => row.login === 'student_a' && row.testId) ||
    roster.find((row) => row.testId && row.status === 'PUBLISHED') ||
    roster.find((row) => row.testId)
  const noTestCandidate = roster.find((row) => !row.testId && row.exemptionStatus !== 'APPROVED')
  ok(!!testCandidate, '种子演示批次应存在可打开的成绩记录（学生甲已发布），用于 /teacher/tests/:id 只读核查')

  // CSV 帮助区：只读，不选择文件、不下载、不确认导入。
  await tp.getByRole('tab', { name: 'CSV 导入' }).click()
  await tp.waitForTimeout(500)
  await tp.locator('.el-tab-pane:visible .import-grid').waitFor({ state: 'visible', timeout: MAX_WAIT })
  const csvText = await tp.locator('.el-tab-pane:visible').innerText()
  ok(csvText.includes('CSV 格式与校验规则') && csvText.includes('表头固定'), 'CSV 帮助区展示格式与校验规则')
  ok(csvText.includes('student_login,item_code,value,unit'), 'CSV 帮助区展示固定表头')
  ok(csvText.includes('下载有效示例 CSV') && csvText.includes('下载含错示例 CSV'), 'CSV 帮助区展示示例文件入口（未点击）')
  if (batchText.includes('批次已关闭')) {
    ok(csvText.includes('批次已关闭，不能导入 CSV'), 'CSV 页签在批次关闭时展示只读禁止导入提示')
  } else {
    ok((await tp.locator('.el-tab-pane:visible .dropzone').count()) === 1, 'CSV 上传预检区存在（未选择文件）')
  }
  await shot(tp, 'stageD-teacher-05-csv-help.png')
  pass('批次工作台：CSV 帮助区与预检区加载（未上传/未导入）')

  // 免测审核页签：只看列表/空态，不点击批准/驳回。
  await tp.getByRole('tab', { name: /免测审核/ }).click()
  await tp.waitForTimeout(500)
  const exemptionPane = tp.locator('.el-tab-pane:visible').first()
  await exemptionPane.waitFor({ state: 'visible', timeout: MAX_WAIT })
  const exemptionText = await exemptionPane.innerText()
  ok(exemptionText.includes('全部') && exemptionText.includes('待审核') && exemptionText.includes('已批准') && exemptionText.includes('已驳回'), '免测审核页签展示筛选与列表区域')
  const exemptionRows = exemptionPane.locator('.el-table__row')
  if ((await exemptionRows.count()) > 0) {
    const exemptionRowText = await exemptionRows.first().innerText()
    ok(exemptionRowText.length > 0, '免测审核列表渲染申请记录')
    ok(exemptionText.includes('批准') && exemptionText.includes('驳回') || exemptionRowText.includes('已处理'), '免测审核展示审核动作或已处理状态（未点击）')
    pass('批次工作台：免测审核页签加载申请列表（未审核）')
  } else {
    ok((await exemptionPane.locator('.state-panel--empty').count()) > 0, '免测审核无记录时展示空态')
    skip('免测审核页签当前无申请（种子学生丙可能已被其他流程处理）', '仅核对空态')
    pass('批次工作台：免测审核页签加载（空态，未审核）')
  }
  await shot(tp, 'stageD-teacher-06-exemptions.png')

  // 逐条录入：默认会选一个未建档学生，可看到“补测”建档类型；绝不保存/评分。
  await tp.getByRole('tab', { name: '逐条录入' }).click()
  await tp.waitForTimeout(700)
  const entryPane = tp.locator('.el-tab-pane:visible').first()
  await entryPane.locator('.entry-grid').waitFor({ state: 'visible', timeout: MAX_WAIT })
  await entryPane.locator('.entry-picker .el-select').waitFor({ state: 'visible', timeout: MAX_WAIT })
  await entryPane.locator('.attempt-row, .entry-item, .entry-readonly, .entry-blocked, .state-panel--empty').first().waitFor({ state: 'visible', timeout: MAX_WAIT })
  let entryText = await entryPane.innerText()
  ok(entryText.includes('逐条录入原始值') && entryText.includes('选择学生'), '逐条录入页签加载选择学生与原始值区域')
  const attemptRow = entryPane.locator('.attempt-row')
  if ((await attemptRow.count()) > 0 && (await attemptRow.first().isVisible())) {
    const attemptText = await attemptRow.first().innerText()
    ok(attemptText.includes('补测'), '逐条录入展示补测建档入口（未提交）')
    ok(entryText.includes('保存草稿') && entryText.includes('保存并计算评分'), '只读查看下保存/评分按钮存在但未点击')
    await shot(tp, 'stageD-teacher-07-entry-makeup.png')
    pass('批次工作台：逐条录入页签与补测入口加载（未保存/未评分）')
  } else {
    skip('默认录入学生已有记录，未展示“补测”建档行', noTestCandidate ? '存在未建档学生但默认学生不同' : '没有可新建建档的未免测学生')
    await shot(tp, 'stageD-teacher-07-entry-readonly.png')
    pass('批次工作台：逐条录入页签加载（未保存/未评分）')
  }

  // ============================================================
  step('4. 教师批次分析：加载、小样本抑制或 KPI/图表（按接口实际样本断言）')
  await tp.getByRole('tab', { name: '学生名单与进度' }).click()
  await tp.waitForTimeout(300)
  const analyticsRespPromise = tp.waitForResponse(
    (response) =>
      response.request().method() === 'GET' &&
      response.url().includes(`/api/v1/analytics/teacher/batches/${demoBatchId}`),
    { timeout: MAX_WAIT },
  )
  await tp.getByRole('button', { name: '分析看板' }).first().click()
  const analyticsResp = await analyticsRespPromise
  ok(analyticsResp.status() === 200, `教师批次分析接口返回 200，实际 ${analyticsResp.status()}`)
  const analytics = await analyticsResp.json()
  await tp.waitForURL((url) => url.pathname === `/teacher/batches/${demoBatchId}/analytics`, { timeout: MAX_WAIT })
  await tp.waitForLoadState('networkidle')
  await tp.waitForTimeout(700)
  await tp.locator('.analytics-toolbar').waitFor({ state: 'visible', timeout: MAX_WAIT })
  await tp.locator('.kpi-grid, .state-panel--empty, .state-panel--error').first().waitFor({ state: 'visible', timeout: MAX_WAIT })
  ok((await tp.locator('.state-panel--error').count()) === 0, '教师批次分析页无加载错误')
  const analyticsText = await tp.locator('body').innerText()
  ok(analyticsText.includes('切换教师授权批次') && analyticsText.includes('导出 CSV'), '教师批次分析页工具栏加载')
  const validPublished = Number(analytics?.sample?.validPublished)
  ok(Number.isFinite(validPublished), '教师批次分析接口返回 sample.validPublished')
  if (validPublished < 5) {
    ok(analytics.suppressed === true, '有效样本 < 5 时后端返回 suppressed=true')
    ok(
      analyticsText.includes('样本不足，已隐藏') || analyticsText.includes('暂无有效的已发布成绩'),
      '小样本抑制文案展示',
    )
    ok((await tp.locator('.kpi-grid').count()) === 0 && (await tp.locator('.echart').count()) === 0, '小样本时 KPI 与图表整块隐藏')
    await shot(tp, 'stageD-teacher-08-analytics-small-sample.png')
    pass(`教师批次分析：小样本抑制展示（validPublished=${validPublished}）`)
  } else {
    ok(analytics.suppressed === false, '有效样本 >= 5 时后端返回 suppressed=false')
    ok((await tp.locator('.kpi-grid').count()) > 0, '教师批次分析展示 KPI')
    ok(
      (await tp.locator('.echart').count()) > 0 ||
        (await tp.locator('.chart-card .state-panel--empty').count()) > 0,
      '教师批次分析展示图表或图表空态',
    )
    await shot(tp, 'stageD-teacher-08-analytics-kpi.png')
    pass(`教师批次分析：KPI/图表展示（validPublished=${validPublished}）`)
  }
  ok(!analyticsText.includes('学生甲') && !analyticsText.includes('学生乙'), '分析页不展示学生姓名')

  // 返回批次工作台，再进入 /teacher/tests/:id。
  await tp.getByRole('button', { name: '返回批次工作台' }).first().click()
  await tp.waitForURL((url) => url.pathname === `/teacher/batches/${demoBatchId}`, { timeout: MAX_WAIT })
  await tp.waitForLoadState('networkidle')
  await tp.waitForTimeout(600)

  // ============================================================
  step('5. 教师成绩详情 /teacher/tests/:id 只读加载（从名单进入，不评分/不生成报告/不复核/不发布）')
  if (!testCandidate) {
    skip('批次名单中没有可打开的成绩记录', '跳过 /teacher/tests/:id 页面检查')
  } else {
    await tp.getByRole('tab', { name: '学生名单与进度' }).click()
    await tp.locator('.el-tab-pane:visible .el-table__row').first().waitFor({ state: 'visible', timeout: MAX_WAIT })
    const testRow = tp.locator('.el-tab-pane:visible .el-table__row', { hasText: testCandidate.login }).first()
    await testRow.waitFor({ state: 'visible', timeout: MAX_WAIT })
    const testButton = testRow.locator('button', { hasText: /查看成绩|继续处理/ }).first()
    await testButton.waitFor({ state: 'visible', timeout: MAX_WAIT })
    await testButton.click()
    await tp.waitForURL((url) => /^\/teacher\/tests\/\d+$/.test(url.pathname), { timeout: MAX_WAIT })
    demoTestId = Number(new URL(tp.url()).pathname.split('/').pop())
    await tp.waitForLoadState('networkidle')
    await tp.waitForTimeout(700)
    const testText = await tp.locator('body').innerText()
    ok(demoTestId === testCandidate.testId, '详情路由测试 ID 与名单记录一致')
    ok(testText.includes(testCandidate.displayName), '成绩详情展示对应学生')
    ok(testText.includes('评分过程') && testText.includes('报告预览') && testText.includes('流程操作'), '成绩详情页展示评分/报告/流程只读区域')
    ok((await tp.locator('.breakdown').count()) > 0, '评分拆解组件已渲染')
    ok((await tp.locator('.state-panel--error').count()) === 0, '成绩详情页无加载错误')
    await shot(tp, 'stageD-teacher-09-test-detail-readonly.png')
    pass('教师成绩详情页只读加载（未评分/未生成报告/未复核/未发布）')
  }

  // ============================================================
  step('6. 教师综合提升：训练模板治理（页面/筛选/只读，不审核不下架）')
  await clickMenu(tp, '训练模板治理', '/teacher/growth/templates')
  await tp.locator('.filter-bar').waitFor({ state: 'visible', timeout: MAX_WAIT })
  await tp.locator('.template-list, .state-panel--empty, .state-panel--error').first().waitFor({ state: 'visible', timeout: MAX_WAIT })
  ok((await tp.locator('.state-panel--error').count()) === 0, '训练模板治理页无加载错误')
  let templateText = await tp.locator('body').innerText()
  ok(templateText.includes('训练模板审核与下架') && templateText.includes('状态筛选'), '训练模板治理页加载')
  let templateCards = tp.locator('.template-card')
  if ((await templateCards.count()) > 0) {
    const cardText = await templateCards.first().innerText()
    ok(cardText.includes('类别') && cardText.includes('强度') && cardText.includes('恢复间隔'), '模板卡片展示只读元数据')
    ok(
      (await templateCards.locator('button', { hasText: '通过并启用' }).count()) > 0 ||
        (await templateCards.locator('button', { hasText: '驳回' }).count()) > 0 ||
        (await templateCards.locator('button', { hasText: '下架' }).count()) > 0,
      '模板审阅动作仅展示（未点击）',
    )
  } else {
    ok((await tp.locator('.state-panel--empty').count()) > 0, '训练模板空态展示')
    skip('训练模板治理默认 PENDING 队列为空', '可能已被其他流程审核；仅核对空态')
  }
  await shot(tp, 'stageD-teacher-10-growth-templates.png')

  const templateFilteredPromise = tp.waitForResponse(
    (response) =>
      response.request().method() === 'GET' &&
      response.url().includes('/api/v1/growth/teacher/templates') &&
      response.url().includes('status=ENABLED'),
    { timeout: MAX_WAIT },
  )
  await chooseOption(tp, tp.locator('.filter-bar .el-select').first(), '已启用')
  const templateFilteredResp = await templateFilteredPromise
  ok(templateFilteredResp.status() === 200, '模板“已启用”状态筛选请求返回 200')
  await tp.waitForTimeout(600)
  const templateEnabledText = await tp.locator('body').innerText()
  ok(templateEnabledText.includes('已启用') || templateEnabledText.includes('该状态下没有模板'), '切换“已启用”筛选后列表/空态刷新')
  pass('训练模板治理：页面加载、状态筛选与只读展示（未审核/未下架）')

  // ============================================================
  step('7. 计划调整审核：页面/过滤/空态/只读（不审核）')
  await clickMenu(tp, '计划调整审核', '/teacher/growth/adjustments')
  await tp.locator('.filter-bar').waitFor({ state: 'visible', timeout: MAX_WAIT })
  await tp.locator('.el-table, .state-panel--empty, .state-panel--error').first().waitFor({ state: 'visible', timeout: MAX_WAIT })
  ok((await tp.locator('.state-panel--error').count()) === 0, '计划调整审核页无加载错误')
  const adjustmentText = await tp.locator('body').innerText()
  ok(adjustmentText.includes('计划调整审核') && adjustmentText.includes('处理状态'), '计划调整审核页加载')
  ok(!adjustmentText.includes('尚未获得班级授权'), 'teacher1 已授权班级，不应展示未授权空态')
  await shot(tp, 'stageD-teacher-11-growth-adjustments.png')
  pass('计划调整审核：页面加载与列表/空态（未审核）')

  // ============================================================
  step('8. 周报解释复核：页面/队列/详情只读（不复核）')
  await clickMenu(tp, '周报解释复核', '/teacher/growth/reviews')
  await tp.locator('.filter-bar').waitFor({ state: 'visible', timeout: MAX_WAIT })
  await tp.locator('.el-table, .state-panel--empty, .state-panel--error').first().waitFor({ state: 'visible', timeout: MAX_WAIT })
  ok((await tp.locator('.state-panel--error').count()) === 0, '周报解释复核页无加载错误')
  const reviewsText = await tp.locator('body').innerText()
  ok(reviewsText.includes('周报解释复核') && reviewsText.includes('复核状态'), '周报解释复核页加载')
  let reviewRows = tp.locator('.el-table__row')
  if ((await reviewRows.count()) === 0) {
    const approvedPromise = tp.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        response.url().includes('/api/v1/growth/teacher/reviews') &&
        response.url().includes('status=APPROVED'),
      { timeout: MAX_WAIT },
    )
    await chooseOption(tp, tp.locator('.filter-bar .el-select').nth(1), '已复核通过')
    const approvedResp = await approvedPromise
    ok(approvedResp.status() === 200, '周报“已复核通过”筛选请求返回 200')
    await tp.waitForTimeout(600)
    reviewRows = tp.locator('.el-table__row')
  }
  if ((await reviewRows.count()) > 0) {
    const firstReviewRow = reviewRows.first()
    await firstReviewRow.locator('button', { hasText: '查看内容' }).first().click()
    const reviewDialog = tp.locator('.el-dialog:visible', { hasText: '周报内容' }).first()
    await reviewDialog.waitFor({ state: 'visible', timeout: MAX_WAIT })
    const reviewDetailText = await reviewDialog.innerText()
    ok(reviewDetailText.includes('模板') || reviewDetailText.includes('结论') || reviewDetailText.includes('来源'), '周报详情只读展示内容')
    await reviewDialog.locator('.el-dialog__footer button', { hasText: '关闭' }).first().click()
    await tp.waitForTimeout(400)
    pass('周报解释复核：队列与详情只读查看（未复核）')
  } else {
    skip('周报解释复核在“待复核/已复核通过”队列均无记录', '仅核对空态')
    pass('周报解释复核：页面加载与空态（未复核）')
  }
  await shot(tp, 'stageD-teacher-12-growth-reviews.png')

  // ============================================================
  step('9. 班级成长汇总：页面/小样本抑制或汇总指标（只读）')
  await clickMenu(tp, '班级成长汇总', '/teacher/growth/class')
  await tp.locator('.filter-bar').waitFor({ state: 'visible', timeout: MAX_WAIT })
  await tp.locator('.suppressed, .metric-grid, .state-panel--empty, .state-panel--error').first().waitFor({ state: 'visible', timeout: MAX_WAIT })
  ok((await tp.locator('.state-panel--error').count()) === 0, '班级成长汇总页无加载错误')
  const classText = await tp.locator('body').innerText()
  ok(classText.includes('班级成长汇总') && classText.includes('周起始'), '班级成长汇总页加载')
  if ((await tp.locator('.suppressed').count()) > 0) {
    ok(classText.includes('参与人数不足') && (classText.includes('已隐藏班级汇总') || classText.includes('为保护隐私')), '班级成长汇总小样本隐藏')
    await shot(tp, 'stageD-teacher-13-growth-class-suppressed.png')
    pass('班级成长汇总：小样本隐藏展示（只读）')
  } else if ((await tp.locator('.metric-grid').count()) > 0) {
    ok(classText.includes('参与学生') && classText.includes('班级完成率'), '班级成长汇总展示汇总指标')
    await shot(tp, 'stageD-teacher-13-growth-class.png')
    pass('班级成长汇总：汇总指标展示（只读）')
  } else {
    skip('班级成长汇总当前无数据', '页面展示空态')
    await shot(tp, 'stageD-teacher-13-growth-class-empty.png')
    pass('班级成长汇总：页面加载（空态）')
  }

  // ============================================================
  step('10. 训练处方复核：页面/筛选/空态/只读（不审核不保存）')
  await clickMenu(tp, '训练处方复核', '/teacher/ext/prescriptions')
  await tp.locator('.review-grid').waitFor({ state: 'visible', timeout: MAX_WAIT })
  await tp.locator('.list-panel .list, .list-panel .state-panel--empty, .list-panel .state-panel--error').first().waitFor({ state: 'visible', timeout: MAX_WAIT })
  ok((await tp.locator('.list-panel .state-panel--error').count()) === 0, '训练处方复核页无加载错误')
  const prescriptionText = await tp.locator('body').innerText()
  ok(prescriptionText.includes('训练指南草案复核') && prescriptionText.includes('处方列表'), '训练处方复核页加载')
  const prescriptionItems = tp.locator('.list-panel .list-item')
  if ((await prescriptionItems.count()) > 0) {
    await tp.locator('.detail-panel .detail-head').waitFor({ state: 'visible', timeout: MAX_WAIT })
    const prescriptionDetailText = await tp.locator('.detail-panel').innerText()
    ok(prescriptionDetailText.includes('训练指南 #'), '处方详情只读加载')
    await shot(tp, 'stageD-teacher-14-ext-prescriptions.png')
    pass('训练处方复核：列表与详情只读（未审核/未保存）')
  } else {
    ok(prescriptionText.includes('当前筛选条件下没有处方'), '处方复核空态展示')
    await shot(tp, 'stageD-teacher-14-ext-prescriptions.png')
    pass('训练处方复核：页面加载与空态（未审核/未保存）')
  }

  // ============================================================
  step('11. 条件项：GB_2014 录入精度与评分详情只读展示（存在授权批次时）')
  const gbBatchesRes = await getJsonViaPage(tp, '/api/v1/batches')
  const gbBatches = (gbBatchesRes.data || []).filter((b) => b.ruleSetCode === 'GB_2014')
  if (gbBatches.length === 0) {
    skip('未发现 teacher1 已授权的 GB_2014 批次', '当前全新 seed 与 B/C 不创建 GB 批次；不伪造 GB 结果')
  } else {
    const gbBatch = gbBatches[0]
    await goto(tp, `/teacher/batches/${gbBatch.id}`)
    await tp.locator('.batch-hero').waitFor({ state: 'visible', timeout: MAX_WAIT })
    await tp.locator('.batch-tabs').waitFor({ state: 'visible', timeout: MAX_WAIT })
    const gbBatchText = await tp.locator('body').innerText()
    ok(gbBatchText.includes('GB_2014'), 'GB 批次工作台展示 GB_2014 规则')

    const gbRosterRes = await getJsonViaPage(tp, `/api/v1/batches/${gbBatch.id}/roster`)
    ok(gbRosterRes.response.status() === 200 && Array.isArray(gbRosterRes.data), 'GB 批次名单接口可读取')
    const gbRoster = gbRosterRes.data

    await tp.getByRole('tab', { name: '逐条录入' }).click()
    await tp.waitForTimeout(700)
    await tp.locator('.el-tab-pane:visible .entry-grid').waitFor({ state: 'visible', timeout: MAX_WAIT })
    await tp.locator('.el-tab-pane:visible .attempt-row, .el-tab-pane:visible .entry-item, .el-tab-pane:visible .entry-readonly, .el-tab-pane:visible .entry-blocked, .el-tab-pane:visible .state-panel--empty').first().waitFor({ state: 'visible', timeout: MAX_WAIT })
    const gbEntryText = await tp.locator('.el-tab-pane:visible').innerText()
    const gbHints = await tp.locator('.el-tab-pane:visible .entry-item__hint').allInnerTexts()
    ok(gbEntryText.includes('GB_2014') || gbEntryText.includes('国标'), 'GB 录入页展示 GB 规则信息')
    if (gbHints.length > 0) {
      ok(gbHints.some((hint) => /(进位|四舍五入|取整|保留\s*\d+\s*位小数)/.test(hint)), 'GB 录入精度提示可见：' + gbHints.join(' | '))
      await shot(tp, 'stageD-teacher-15-gb-entry-precision.png')
      pass('GB_2014 录入页只读核对精度提示')
    } else {
      skip('GB 批次当前学生/分组无匹配录入项目', '未展示精度提示')
    }

    const gbTestCandidate = gbRoster.find((row) => row.testId)
    if (gbTestCandidate) {
      await tp.getByRole('tab', { name: '学生名单与进度' }).click()
      await tp.locator('.el-tab-pane:visible .el-table__row').first().waitFor({ state: 'visible', timeout: MAX_WAIT })
      const gbTestRow = tp.locator('.el-tab-pane:visible .el-table__row', { hasText: gbTestCandidate.login }).first()
      await gbTestRow.waitFor({ state: 'visible', timeout: MAX_WAIT })
      await gbTestRow.locator('button', { hasText: /查看成绩|继续处理/ }).first().click()
      await tp.waitForURL((url) => /^\/teacher\/tests\/\d+$/.test(url.pathname), { timeout: MAX_WAIT })
      await tp.waitForLoadState('networkidle')
      await tp.waitForTimeout(700)
      const gbTestText = await tp.locator('body').innerText()
      ok(gbTestText.includes('GB_2014'), 'GB 成绩详情展示 GB_2014 规则版本')
      ok((await tp.locator('.breakdown').count()) > 0, 'GB 成绩详情评分拆解组件已渲染')
      await shot(tp, 'stageD-teacher-16-gb-test-detail.png')
      pass('GB_2014 评分详情只读展示（未评分/未复核/未发布）')
    } else {
      skip('GB 批次没有可打开的成绩记录', '跳过 GB 评分详情')
    }
  }

  await t1.context.close()

  // ============================================================
  step('12. 对象级权限：teacher2 访问未授权批次页面/接口被拒绝')
  const t2 = await newPage('teacher2')
  const t2p = t2.page
  await loginUI(t2p, 'teacher2', '/teacher')
  await t2p.locator('.batch-panel .state-panel--empty, .batch-row, .state-panel--error').first().waitFor({ state: 'visible', timeout: MAX_WAIT })
  await t2p.locator('.side-empty, .class-list').first().waitFor({ state: 'visible', timeout: MAX_WAIT })
  const teacher2HomeText = await t2p.locator('body').innerText()
  ok(teacher2HomeText.includes('尚未获得任何班级授权'), 'teacher2 工作台展示未授权班级空态')
  ok((await t2p.locator('.batch-row').count()) === 0, 'teacher2 工作台不展示任何授权批次卡片')
  pass('teacher2 工作台无授权班级/批次')

  const forbiddenChecks = [
    ['批次详情接口', `/api/v1/batches/${demoBatchId}`],
    ['批次名单接口', `/api/v1/batches/${demoBatchId}/roster`],
    ['批次分析接口', `/api/v1/analytics/teacher/batches/${demoBatchId}`],
  ]
  if (demoTestId) forbiddenChecks.push(['成绩详情接口', `/api/v1/tests/${demoTestId}`])
  for (const [name, pathname] of forbiddenChecks) {
    const response = await t2p.request.get(BASE + pathname)
    ok(response.status() === 403, `${name}应返回 403，实际 ${response.status()}`)
    const body = await response.text()
    ok(body.includes('FORBIDDEN') || body.includes('CLASS_FORBIDDEN') || body.includes('无权'), `${name}返回 403 业务码/无权说明`)
  }
  pass('teacher2 未授权批次/分析/成绩接口返回 403')

  // 当前前端路由守卫只校验角色，teacher2 具备 TEACHER 角色，因此进入页面后由后端 403 渲染错误态。
  await goto(t2p, `/teacher/batches/${demoBatchId}`)
  await t2p.locator('.state-panel--error').first().waitFor({ state: 'visible', timeout: MAX_WAIT })
  const teacher2BatchText = await t2p.locator('body').innerText()
  ok(teacher2BatchText.includes('批次无法访问'), 'teacher2 未授权批次页面显示无法访问错误态')
  ok(teacher2BatchText.includes('您未被授权访问该班级'), 'teacher2 未授权批次页面展示 403 原因')
  ok((await t2p.locator('.batch-hero').count()) === 0 && (await t2p.locator('.el-table__row').count()) === 0, '未授权批次页不渲染批次内容或名单')
  ok(!teacher2BatchText.includes('学生甲') && !teacher2BatchText.includes('86.0'), '未授权批次页不泄露成绩/学生信息')
  await shot(t2p, 'stageD-teacher-17-unauthorized-batch.png')
  pass('teacher2 未授权批次页面被拒绝（当前行为：页面内 403 错误态）')

  await goto(t2p, `/teacher/batches/${demoBatchId}/analytics`)
  await t2p.locator('.state-panel--error').first().waitFor({ state: 'visible', timeout: MAX_WAIT })
  const teacher2AnalyticsText = await t2p.locator('body').innerText()
  ok(teacher2AnalyticsText.includes('班级分析数据加载失败'), 'teacher2 未授权批次分析页显示加载失败错误态')
  ok(
    teacher2AnalyticsText.includes('您未被授权访问该班级') || teacher2AnalyticsText.includes('无权访问该班级'),
    'teacher2 未授权批次分析页展示 403 原因',
  )
  ok((await t2p.locator('.kpi-grid').count()) === 0 && (await t2p.locator('.echart').count()) === 0, '未授权分析页不渲染 KPI/图表')
  await shot(t2p, 'stageD-teacher-18-unauthorized-analytics.png')
  pass('teacher2 未授权批次分析页面被拒绝（当前行为：页面内 403 错误态）')

  if (demoTestId) {
    await goto(t2p, `/teacher/tests/${demoTestId}`)
    await t2p.locator('.state-panel--error').first().waitFor({ state: 'visible', timeout: MAX_WAIT })
    const teacher2TestText = await t2p.locator('body').innerText()
    ok(teacher2TestText.includes('成绩记录无法访问'), 'teacher2 未授权成绩详情页显示无法访问错误态')
    ok((await t2p.locator('.breakdown').count()) === 0, '未授权成绩详情页不渲染评分拆解')
    pass('teacher2 未授权成绩详情页面被拒绝（当前行为：页面内 403 错误态）')
  } else {
    skip('teacher1 未取得可复用的测试 ID', 'teacher2 成绩详情页面检查跳过')
  }

  // ============================================================
  // 汇总
  const unexpectedIssues = []
  for (const session of sessions) {
    for (const issue of session.issues) unexpectedIssues.push(`[${session.label}] ${issue}`)
  }

  console.log(`\n通过项 ${passed.length} 项；条件跳过 ${skipped.length} 项；截图目录：${OUT}`)
  if (skipped.length) {
    console.log('条件跳过/未覆盖：')
    for (const item of skipped) console.log(`  - ${item.name}${item.reason ? '：' + item.reason : ''}`)
  }
  if (unexpectedIssues.length) {
    console.error('\n未预期问题：')
    for (const issue of unexpectedIssues) console.error(' - ' + issue)
    process.exitCode = 1
  } else {
    console.log('未发现未预期的 console/page error、API 404/5xx、外部请求或业务写请求。')
  }
} catch (error) {
  console.error('\n✗ 教师端 E2E 失败：', error)
  console.error('已通过项：', passed.length ? passed.join(' / ') : '(无)')
  if (skipped.length) {
    console.error('条件跳过：')
    for (const item of skipped) console.error(`  - ${item.name}${item.reason ? '：' + item.reason : ''}`)
  }
  const collected = []
  for (const session of sessions) {
    for (const issue of session.issues) collected.push(`[${session.label}] ${issue}`)
  }
  if (collected.length) {
    console.error('累计采集问题：')
    for (const issue of collected) console.error(' - ' + issue)
  }
  process.exitCode = 1
} finally {
  await browser.close()
}
