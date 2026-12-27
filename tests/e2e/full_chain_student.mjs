/**
 * 阶段 D 学生端 + V14 通知只读核查脚本（full_chain_student.mjs）
 * ------------------------------------------------------------------
 * 定位：只新增本脚本，不修改旧 E2E、证据、业务源码和迁移；不实现任何决策项。
 * 认证/会话/角色越权边界由 full_chain_auth（及既有认证脚本）负责，本脚本不重复。
 * 阶段 E 的证据 README、test-record/progress/交接文档更新不在本脚本范围内。
 *
 * 前置条件（执行前由 lead 确认，与本脚本无写库依赖）：
 *   1) 阶段 B/C 已完成：开发库 health_check 为 seed + browser_flow + growth_flow 后的
 *      演示状态（student_a 已有已发布成绩、通知、综合提升授权与计划等，按真实状态断言）；
 *   2) 后端 18080、前端 5173 已启动，前端 /api 代理指向该后端；本脚本不启动/停止任何服务；
 *   3) 后端 GROWTH_ENABLED=true、EXT_V2_ENABLED=true、APP_DEMO_ENABLED=true；
 *      模型/高德未配置或不可用时只允许页面出现明确降级/空态/错误说明，不视为系统链路失败；
 *   4) 串行执行：运行时不与其他 Maven/Vitest/E2E/性能基准共用 3307、18080、18089、18090、5173；
 *   5) 不执行任何 SQL、建库、依赖安装、真实模型或高德调用。
 *
 * 数据副作用（重要）：
 *   - 通知已读状态变更（弹层详情「标记已读」、通知中心「全部已读」）默认执行，
 *     仅影响 student_a 本人的站内通知，不涉及成绩、训练计划、授权、管理员/教师数据；
 *     本脚本结束时不还原未读状态。设置 HC_NOTIFICATION_READ=0 可关闭这两个动作，
 *     此时仍检查未读/已读展示、筛选与按钮状态，但不做任何通知写请求。
 *     若 student_a 当前没有任何通知，或通知已全部已读导致无法执行某个读状态动作，
 *     脚本记录条件缺口并跳过对应动作，不伪造通知或状态。
 *     如需保留未读通知给后续审计（如 full_chain_audit.mjs），请先运行后续审计，
 *     或在运行本脚本时设置 HC_NOTIFICATION_READ=0。
 *   - 其他写操作：本脚本不执行。FULL_CHAIN_MUTATIONS=1 也不会启用额外写操作；
 *     不点击免测申请、授权授予/撤回、训练预览/确认、打卡反馈、周报生成/撤回、
 *     AI 解读生成、营养生成、食堂记录/换菜、训练筛查生成/提交、分层报告导出等按钮。
 *   - 附近场所页 onMounted 会自动请求一次 /api/v1/ext/venues/search；若 LOCATION 已授权且
 *     高德 Key 已配置，后端可能因此发起一次高德查询。本脚本只等待/捕获这次自动结果并接受
 *     明确降级，不点击「搜索附近场所」「使用我的位置」「在高德地图查看」，不再额外触发高德。
 *
 * 运行（不要在本任务中执行）：
 *   cd tests/e2e
 *   $env:HC_FRONTEND = 'http://127.0.0.1:5173'
 *   node full_chain_student.mjs *> docs/evidence/full-chain-20261227/team/phase-d-student/run.log
 * 可选环境变量：
 *   HC_FRONTEND=http://127.0.0.1:5173
 *   HC_STUDENT_EVIDENCE_DIR=<dir>   证据截图目录覆盖
 *   EDGE_PATH=<msedge.exe>
 *   HC_NOTIFICATION_READ=0          关闭通知已读/全部已读写动作
 *   HC_STUDENT_PASSWORD=<口令>      仅默认演示口令不可用时使用；不会打印
 *
 * 默认只读（通知已读除外）；失败退出码非 0；逐项打印并计数；运行时创建截图目录。
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..', '..')
const BASE = (process.env.HC_FRONTEND || 'http://127.0.0.1:5173').replace(/\/+$/, '')
const EVIDENCE_DIR = process.env.HC_STUDENT_EVIDENCE_DIR
  ? path.resolve(process.env.HC_STUDENT_EVIDENCE_DIR)
  : path.join(ROOT, 'docs', 'evidence', 'full-chain-20261227', 'team', 'phase-d-student')
const SHOT_DIR = path.join(EVIDENCE_DIR, 'screenshots')
const READ_NOTIFICATIONS = process.env.HC_NOTIFICATION_READ !== '0'
const MUTATIONS_FLAG = process.env.FULL_CHAIN_MUTATIONS === '1'
const DEMO_PASSWORD = process.env.HC_STUDENT_PASSWORD || 'Demo@1234'

fs.mkdirSync(SHOT_DIR, { recursive: true })

const browserCandidates = [
  process.env.EDGE_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].filter(Boolean)
const executablePath = browserCandidates.find((p) => fs.existsSync(p))
if (!executablePath) {
  console.error('未找到 Edge / Chrome，可通过 EDGE_PATH 环境变量指定浏览器路径')
  process.exit(2)
}

const passed = []
const failed = []
const skipped = []

const monitor = {
  active: true,
  issues: [],
  expected: [],
  externalIgnored: 0,
  apiCalls: 0,
}
let currentCheck = '登录'
let page = null
let context = null
let browser = null

function ok(condition, message) {
  if (!condition) throw new Error('断言失败：' + message)
}
function skip(name, reason) {
  skipped.push({ name, reason })
  console.log(`  ↷ 跳过/条件缺口：${name}（${reason}）`)
}
function note(message) {
  console.log(`  · ${message}`)
}
function normalize(text) {
  return String(text || '').replace(/\s+/g, ' ').trim()
}
function expectedStatus(status) {
  return status === 401 || status === 403 || status === 409 || status === 422
}
function recognizedRestriction(text) {
  const value = normalize(text)
  return [
    '尚未开启',
    '用途授权',
    '请先在个人设置中授权',
    '未启用',
    '扩展功能',
    '灰度',
    '没有训练计划',
    '暂无周报',
    '已临时停用',
    'GROWTH_DISABLED',
    'EXT_V2_DISABLED',
    'EXT_BIZ_DISABLED',
    'EXT_CLASS_DISABLED',
    '无权访问',
  ].some((marker) => value.includes(marker))
}

async function check(name, body) {
  currentCheck = name
  console.log(`\n▶ ${name}`)
  try {
    await body()
    passed.push(name)
    console.log(`  ✓ ${name}`)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    failed.push({ name, message })
    console.error(`  ✗ ${name}：${message}`)
    try {
      await shot(`student-fail-${String(failed.length).padStart(2, '0')}.png`, false)
    } catch {
      // 失败截图仅作辅助证据，不覆盖原始失败原因
    }
  }
}

async function shot(name, fullPage = true) {
  try {
    if (!page) return
    if (fullPage) {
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
      try {
        await page.screenshot({ path: path.join(SHOT_DIR, name), fullPage: true })
      } finally {
        await page.evaluate(() => document.getElementById('hc-e2e-shot-style')?.remove()).catch(() => {})
      }
    } else {
      await page.screenshot({ path: path.join(SHOT_DIR, name), fullPage: false })
      await page.evaluate(() => document.getElementById('hc-e2e-shot-style')?.remove()).catch(() => {})
    }
  } catch (error) {
    console.warn(`  ! 截图失败 ${name}：${error instanceof Error ? error.message : String(error)}`)
  }
}

async function bodyText() {
  return page.locator('body').innerText()
}

async function firstText(selector) {
  const locator = page.locator(selector)
  if ((await locator.count()) === 0) return ''
  return normalize(await locator.first().innerText())
}

async function firstAttr(selector, name) {
  const locator = page.locator(selector)
  if ((await locator.count()) === 0) return ''
  return normalize(await locator.first().getAttribute(name))
}

async function pageErrorTexts() {
  return (await page.locator('.state-panel--error').allInnerTexts()).map(normalize).filter(Boolean)
}

async function waitForAny(selectors, timeout = 15000) {
  const start = Date.now()
  for (;;) {
    for (const selector of selectors) {
      try {
        if (await page.locator(selector).first().isVisible()) return selector
      } catch {
        // 继续尝试其他状态
      }
    }
    if (Date.now() - start > timeout) {
      throw new Error('等待页面状态超时：' + selectors.join(' / '))
    }
    await page.waitForTimeout(150)
  }
}

async function waitUntil(predicate, label, timeout = 15000) {
  const start = Date.now()
  for (;;) {
    if (await predicate()) return
    if (Date.now() - start > timeout) throw new Error('等待超时：' + label)
    await page.waitForTimeout(150)
  }
}

async function openRoute(pathname, title) {
  const response = await page.goto(BASE + pathname, { waitUntil: 'networkidle' })
  await page.waitForTimeout(700)
  if (response) {
    ok(response.status() < 400, `路由 ${pathname} 返回 HTTP ${response.status()}`)
  }
  const crumb = normalize(await page.locator('.topbar__crumb strong').first().innerText())
  ok(crumb.includes(title), `路由 ${pathname} 顶栏标题为「${crumb}」，未包含「${title}」`)
  const documentTitle = await page.title()
  ok(
    documentTitle.includes(title) && documentTitle.includes('FitInsight'),
    `路由 ${pathname} 文档标题为「${documentTitle}」，未包含「${title}」/FitInsight`,
  )
  const text = await bodyText()
  ok(!text.includes('页面不存在'), `路由 ${pathname} 落入 404 页面`)
}

function attachMonitoring(targetPage) {
  targetPage.on('pageerror', (error) => {
    if (!monitor.active) return
    monitor.issues.push(`[${currentCheck}] pageerror: ${error.message}`)
  })
  targetPage.on('console', (msg) => {
    if (!monitor.active || msg.type() !== 'error') return
    const text = msg.text()
    const location = (() => {
      try {
        return msg.location()?.url || ''
      } catch {
        return ''
      }
    })()
    // 网络资源加载失败由 response/requestfailed 单独监控（含 API 404/500），
    // 此处忽略，避免把外部高德图片、预期 401/403 等网络日志误判为前端异常。
    if (/Failed to load resource|net::ERR_/i.test(text)) {
      try {
        if (location && new URL(location).origin !== new URL(BASE).origin) monitor.externalIgnored += 1
      } catch {
        // location 可能为空
      }
      return
    }
    if (/favicon\.ico/i.test(location)) return
    if (location) {
      try {
        if (new URL(location).origin !== new URL(BASE).origin) {
          monitor.externalIgnored += 1
          return
        }
      } catch {
        // 忽略无法解析的资源地址，按普通控制台错误处理
      }
    }
    if (expectedStatusMatch(text)) return
    monitor.issues.push(`[${currentCheck}] console: ${text.slice(0, 500)}`)
  })
  targetPage.on('response', (res) => {
    if (!monitor.active) return
    let url
    try {
      url = new URL(res.url())
    } catch {
      return
    }
    const sameOrigin = url.origin === new URL(BASE).origin
    const status = res.status()
    if (sameOrigin && url.pathname.startsWith('/api/')) {
      monitor.apiCalls += 1
      if (expectedStatus(status)) {
        monitor.expected.push(`${status} ${res.request().method()} ${url.pathname}`)
        return
      }
      if (status >= 400) {
        monitor.issues.push(
          `[${currentCheck}] API ${status} ${res.request().method()} ${url.pathname}${url.search}`,
        )
      }
      return
    }
    if (!sameOrigin) {
      if (status >= 400) monitor.externalIgnored += 1
      return
    }
    // 路由文档导航的 404/500 由 openRoute 再校验一次；这里补抓 fetch/xhr 同源异常。
    if (status === 404 || status >= 500) {
      const resourceType = res.request().resourceType()
      if (resourceType === 'document') {
        monitor.issues.push(`[${currentCheck}] 路由文档 ${status} ${url.pathname}`)
      } else if (resourceType === 'fetch' || resourceType === 'xhr') {
        monitor.issues.push(`[${currentCheck}] 同源资源 ${status} ${url.pathname}`)
      } else {
        monitor.externalIgnored += 1
      }
    }
  })
  targetPage.on('requestfailed', (req) => {
    if (!monitor.active) return
    const failure = req.failure()?.errorText || ''
    if (failure.includes('ERR_ABORTED')) return
    let url
    try {
      url = new URL(req.url())
    } catch {
      return
    }
    if (url.origin !== new URL(BASE).origin) {
      monitor.externalIgnored += 1
      return
    }
    if (url.pathname.startsWith('/api/')) {
      monitor.issues.push(`[${currentCheck}] API 请求失败 ${req.method()} ${url.pathname} ${failure}`)
    }
  })
}

function expectedStatusMatch(text) {
  return /(^|\D)(401|403|409|422)(\D|$)/.test(String(text))
}

async function login() {
  currentCheck = '登录'
  const response = await page.goto(BASE + '/login', { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  if (response) ok(response.status() < 400, `登录页返回 HTTP ${response.status()}`)
  const text = await bodyText()
  ok(text.includes('FitInsight'), '登录页未显示 FitInsight')
  const card = page.locator('.account', { hasText: 'student_a' }).first()
  if (await card.count()) {
    await card.click()
  } else {
    // APP_DEMO_ENABLED=false 时演示账号卡片不出现，回退到表单登录。
    await page.locator('input[autocomplete="username"]').fill('student_a')
    await page.locator('input[autocomplete="current-password"]').fill(DEMO_PASSWORD)
  }
  await page.locator('.login-submit').click()
  try {
    await page.waitForURL((url) => url.pathname.startsWith('/student'), { timeout: 20000 })
  } catch {
    const alert = await page.locator('.login-alert').innerText().catch(() => '')
    throw new Error('student_a 登录失败' + (alert ? '：' + normalize(alert).slice(0, 200) : ''))
  }
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(800)
}

function parseUnreadHeader(text) {
  const match = normalize(text).match(/(\d+)\s*未读/)
  return match ? Number(match[1]) : 0
}

function parseBellUnread(label) {
  const match = String(label || '').match(/(\d+)\s*条未读/)
  return match ? Number(match[1]) : 0
}

function isNotificationListResponse(res) {
  if (res.request().method() !== 'GET') return false
  try {
    return new URL(res.url()).pathname === '/api/v1/notifications'
  } catch {
    return false
  }
}

function isUnreadOnly(res) {
  try {
    return new URL(res.url()).searchParams.get('unreadOnly') === 'true'
  } catch {
    return false
  }
}

console.log('阶段 D 学生端 + V14 通知只读核查')
console.log(`前端：${BASE}`)
console.log(`证据截图目录：${SHOT_DIR}`)
console.log(
  `通知已读变更：${READ_NOTIFICATIONS ? '默认执行（仅 student_a 本人，结束时不还原）' : '已通过 HC_NOTIFICATION_READ=0 关闭'}`,
)
console.log(`其他写操作：不执行（FULL_CHAIN_MUTATIONS=${MUTATIONS_FLAG ? '1，不改变本脚本行为' : '未设置'}）`)
console.log('认证/角色越权边界不在本脚本范围；本脚本不启动/停止服务、不执行 SQL。')

try {
  browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] })
  context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'zh-CN' })
  page = await context.newPage()
  page.setDefaultTimeout(15000)
  page.setDefaultNavigationTimeout(30000)
  attachMonitoring(page)
  await login()

  // ============================================================
  await check('S-00 学生角色标识与 12 个学生菜单/路由入口', async () => {
    const roleLabel = normalize(await page.locator('.sidebar__role-label').first().innerText())
    const roleCode = normalize(await page.locator('.sidebar__role-code').first().innerText())
    ok(roleLabel.includes('学生端工作区'), `侧栏角色标识异常：${roleLabel}`)
    ok(roleCode === 'student_a', `侧栏账号标识不是 student_a：${roleCode}`)

    const menu = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.sidebar__nav .menu-item')).map((item) => ({
        label: (item.querySelector('.menu-item__label')?.textContent || '').trim(),
        href: item.getAttribute('href') || '',
      })),
    )
    const expected = [
      ['我的体质档案', '/student'],
      ['历史成绩与对比', '/student/history'],
      ['综合提升工作台', '/student/growth'],
      ['训练计划与打卡', '/student/growth/plan'],
      ['体质画像与模拟', '/student/growth/profile'],
      ['饮食营养参考', '/student/growth/meals'],
      ['每周复盘周报', '/student/growth/reviews'],
      ['授权设置', '/student/growth/consents'],
      ['体测报告分层解读', '/student/ext/report'],
      ['健康筛查与训练指南', '/student/ext/training'],
      ['营养参考搭配', '/student/ext/nutrition'],
      ['附近运动场所', '/student/ext/venues'],
    ]
    for (const [label, href] of expected) {
      const found = menu.find((item) => item.label === label)
      ok(found, `学生菜单缺少「${label}」`)
      ok(found.href === href, `菜单「${label}」指向 ${found.href}，期望 ${href}`)
    }
    ok((await page.locator('.topbar__bell').count()) === 1, '顶栏通知铃铛缺失')
    note(`学生菜单可见 ${menu.length} 项，已逐项核对菜单名与路由`)
  })

  // ============================================================
  await check('S-01 首页：最近发布成绩、等级/未配置等级、单项拆解与报告页签', async () => {
    await openRoute('/student', '我的体质档案')
    await waitForAny(['.hero-card', '.welcome-empty', '.state-panel--error'])
    const errors = await pageErrorTexts()
    if (errors.length) throw new Error('首页加载失败：' + errors.join(' | '))

    const pageText = await bodyText()
    const displayName = normalize(await page.locator('.topbar__user-text strong').first().innerText())
    const h1 = normalize(await page.locator('.page-head h1').first().innerText())
    ok(h1.includes('你好，') && (!displayName || h1.includes(displayName)), `首页问候语异常：${h1}`)
    ok(pageText.includes('我的体测批次与免测申请'), '首页缺少体测批次与免测申请区')
    ok(pageText.includes('最近一次已发布成绩'), 'student_a 首页没有已发布成绩（前置种子/browser_flow 未满足）')
    ok(!/\bNaN\b/.test(pageText) && !/\bundefined\b/.test(pageText), '首页出现 NaN/undefined')

    const hero = page.locator('.hero-card').first()
    await hero.waitFor({ state: 'visible', timeout: 15000 })
    const heroText = await hero.innerText()
    const scoreMatch = heroText.match(/体测总分\s*([0-9]+(?:\.[0-9]+)?)/)
    ok(scoreMatch, '首页已发布成绩未显示可解析的总分')
    ok(
      heroText.includes('等级') ||
        pageText.includes('该规则版本未配置等级') ||
        pageText.includes('等级带与当前分数位置'),
      '首页既未展示等级，也未明确说明规则版本未配置等级',
    )
    note(`student_a 最近发布总分：${scoreMatch[1]}；等级展示：${heroText.includes('等级') ? '页面已配置/展示等级' : '规则版本未配置等级'}`)

    const rows = page.locator('.score-row')
    const rowCount = await rows.count()
    ok(rowCount >= 1, '首页未渲染任何单项拆解行')
    const tableHead = normalize(await page.locator('.score-table__head').first().innerText())
    ok(
      ['项目与原始值', '命中规则区间', '得分', '权重', '加权贡献分'].every((label) => tableHead.includes(label)),
      `单项拆解表头不完整：${tableHead}`,
    )
    const firstRow = rows.first()
    ok((await firstRow.locator('.score-row__cell[data-label="命中区间"] .interval-chip').count()) === 1, '单项拆解缺少命中规则区间')
    ok(/^\d+(\.\d+)?$/.test((await firstRow.locator('.score-row__cell[data-label="得分"] .points').innerText()).trim()), '单项拆解得分不是数字')
    ok((await firstRow.locator('.score-row__cell[data-label="权重"]').innerText()).includes('×'), '单项拆解缺少权重')
    ok(/^\d+(\.\d+)?$/.test((await firstRow.locator('.score-row__cell[data-label="加权贡献分"]').innerText()).trim()), '单项拆解缺少加权贡献分')
    ok((await firstRow.locator('.score-row__value').innerText()).trim().length > 0, '单项拆解缺少原始值')
    note(`单项拆解行数：${rowCount}（逐项展示原始值、命中区间、得分、权重与贡献分）`)
    await shot('student-01-home.png')

    const reportTab = page.getByRole('tab', { name: '教师解读报告' }).first()
    ok((await reportTab.count()) === 1, '首页缺少「教师解读报告」页签')
    await reportTab.click()
    await page.waitForTimeout(300)
    await waitForAny([
      '.report__source',
      '.report .state-panel--empty',
      '.report .state-panel--error',
      '.report .state-panel--loading',
    ])
    const reportErrors = await page.locator('.report .state-panel--error').allInnerTexts()
    if (reportErrors.length) throw new Error('首页报告页签加载失败：' + reportErrors.map(normalize).join(' | '))
    if (await page.locator('.report .state-panel--loading').count()) {
      skip('首页报告正文', '报告页签仍在生成/加载中')
    } else if (await page.locator('.report__source').count()) {
      note(`报告来源：${normalize(await page.locator('.report__source').first().innerText())}`)
    } else {
      skip('首页报告正文', '报告为空/尚未生成，页面展示了「本次成绩暂未附带报告」类空态')
    }
    await shot('student-01b-home-report.png')

    const growthEntry = page.locator('.growth-entry')
    if (await growthEntry.count()) {
      const entryText = await growthEntry.innerText()
      ok(entryText.includes('综合提升'), '首页综合提升入口说明缺失')
      ok((await growthEntry.locator('button', { hasText: '进入综合提升工作台' }).count()) === 1, '首页综合提升入口按钮缺失')
    } else {
      skip('首页综合提升入口', '未显示（可能 GROWTH_ENABLED=false 或功能可见性前置未满足）')
    }
  })

  // ============================================================
  await check('S-02 历史成绩：成绩对比/可比趋势/全部记录页签与详情抽屉', async () => {
    await openRoute('/student/history', '历史成绩与对比')
    await waitForAny(['.compare-picker', '.history-card', '.state-panel--empty', '.state-panel--error'])
    const errors = await pageErrorTexts()
    if (errors.length) throw new Error('历史成绩加载失败：' + errors.join(' | '))

    const emptyText = await firstText('.state-panel--empty')
    if (emptyText.includes('暂无已发布的历史成绩')) {
      throw new Error('student_a 没有已发布的历史成绩（前置种子/browser_flow 未满足）')
    }
    const recordsTab = page.getByRole('tab', { name: '全部记录' }).first()
    const compareTab = page.getByRole('tab', { name: '成绩对比' }).first()
    const trendTab = page.getByRole('tab', { name: '可比趋势' }).first()
    ok((await recordsTab.count()) === 1, '历史页缺少「全部记录」页签')

    if ((await compareTab.count()) === 1) {
      await compareTab.click()
      await waitForAny(['.result-card', '.state-panel--error', '.state-panel--empty'])
      const compareErrors = await pageErrorTexts()
      if (compareErrors.length) throw new Error('成绩对比加载失败：' + compareErrors.join(' | '))
      const compareText = normalize(await page.locator('.result-card').first().innerText())
      ok(
        compareText.includes('可直接比较') || compareText.includes('不可直接比较'),
        '成绩对比未显示可比/不可比结论',
      )
      ok(compareText.includes('总分变化'), '成绩对比未显示总分变化')
      ok((await page.locator('.item-table tbody tr').count()) >= 1, '成绩对比未展示逐项对比行')
      await shot('student-02-history-compare.png')

      await trendTab.click()
      await waitForAny(['.trend-card', '.state-panel--error'])
      const trendErrors = await pageErrorTexts()
      if (trendErrors.length) throw new Error('可比趋势加载失败：' + trendErrors.join(' | '))
      await waitUntil(async () => {
        if (await page.locator('.trend-card .state-panel--loading').count()) return false
        return (
          (await page.locator('.trend-chart canvas').count()) > 0 ||
          (await page.locator('.trend-blocked').count()) > 0 ||
          (await page.locator('.trend-card .state-panel--empty').count()) > 0
        )
      }, '可比趋势渲染完成')
      const trendText = normalize(await page.locator('.trend-card').first().innerText())
      ok(trendText.includes('可比批次趋势'), '可比趋势区标题缺失')
      const canvasCount = await page.locator('.trend-chart canvas').count()
      if (canvasCount >= 1) {
        ok(trendText.includes('可比记录'), '趋势图缺少可比记录说明')
        note(`可比趋势已渲染折线图（${canvasCount} 个 canvas）`)
      } else if (
        trendText.includes('可比记录不足两次') ||
        trendText.includes('不可直接比较') ||
        trendText.includes('不可比') ||
        trendText.includes('不绘制趋势') ||
        trendText.includes('已排除')
      ) {
        skip('可比趋势折线图', '当前记录不足两条同版本可比记录或存在不可比记录，页面已给出明确说明')
      } else {
        throw new Error('可比趋势既无折线图，也无不足两条/不可比/排除说明')
      }
      await shot('student-03-history-trend.png')
    } else {
      skip('成绩对比/可比趋势页签', '当前已发布记录不足两条，页面按设计仅保留「全部记录」页签')
    }

    await recordsTab.click()
    await waitForAny(['.history-card', '.state-panel--empty'])
    const records = page.locator('.history-card')
    const recordCount = await records.count()
    ok(recordCount >= 1, '历史成绩「全部记录」为空')
    const recordsText = await bodyText()
    ok(recordsText.includes('全部历史成绩'), '全部记录区标题缺失')
    ok(!/\bNaN\b/.test(recordsText) && !/\bundefined\b/.test(recordsText), '历史成绩页出现 NaN/undefined')
    note(`student_a 当前已发布历史记录：${recordCount} 条`)
    await shot('student-04-history-records.png')

    await records.first().locator('.history-card__action button').click()
    const drawer = page.locator('.el-drawer:visible').last()
    await drawer.waitFor({ state: 'visible', timeout: 10000 })
    await waitForAny(['.el-drawer:visible .drawer-score', '.el-drawer:visible .state-panel--error'])
    const drawerErrors = await page.locator('.el-drawer:visible .state-panel--error').allInnerTexts()
    if (drawerErrors.length) throw new Error('历史详情抽屉加载失败：' + drawerErrors.map(normalize).join(' | '))
    const drawerText = await drawer.innerText()
    ok(drawerText.includes('单项得分与规则依据'), '历史详情抽屉缺少单项得分区')
    ok(drawerText.includes('已发布解读报告'), '历史详情抽屉缺少已发布解读报告区')
    ok((await drawer.locator('.score-row').count()) >= 1, '历史详情抽屉未展示单项拆解行')
    await shot('student-05-history-drawer.png', false)
    await drawer.locator('.el-drawer__close-btn').click()
    await page.locator('.el-drawer').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {})
  })

  // ============================================================
  await check('S-03 综合提升工作台：默认分区、授权标签与入口', async () => {
    await openRoute('/student/growth', '综合提升工作台')
    await waitForAny(['.today-card', '.state-panel--empty', '.state-panel--error'])
    const errors = await pageErrorTexts()
    if (errors.length) {
      if (errors.every(recognizedRestriction)) {
        skip('综合提升工作台内容', '功能未启用/授权前置未满足：' + errors.join(' | '))
        await shot('student-06-growth-overview.png')
        return
      }
      throw new Error('综合提升工作台加载失败：' + errors.join(' | '))
    }
    const emptyText = await firstText('.state-panel--empty')
    if (emptyText.includes('综合提升平台当前未启用')) {
      skip('综合提升工作台内容', 'GROWTH_ENABLED=false，页面已显示未启用说明')
      await shot('student-06-growth-overview.png')
      return
    }
    ok((await page.locator('.today-card').count()) === 1, '综合提升工作台缺少「今天做什么」主卡片')
    const text = await bodyText()
    const todayText = normalize(await page.locator('.today-card').innerText())
    if (todayText.includes('还没有本周训练计划')) {
      ok(todayText.includes('去生成计划'), '无本周计划时空态缺少生成计划入口')
      skip('工作台三段式训练卡', '当前无本周训练计划，页面按空态校验；本脚本不生成计划')
    } else if (todayText.includes('本周课次已全部完成')) {
      ok(todayText.includes('查看周报'), '本周课次已全部完成时缺少查看周报入口')
      skip('工作台三段式训练卡', '本周课次已全部完成，页面按完成态校验')
    } else {
      ok(todayText.includes('为什么练它') && todayText.includes('完成后反馈'), '工作台未呈现三段式训练说明')
    }
    ok(text.includes('今天做什么'), '工作台缺少「今天做什么」引导')
    ok(text.includes('授权与画像') && text.includes('体质画像与情景模拟'), '工作台缺少体质画像入口')
    ok(text.includes('饮食营养参考'), '工作台缺少饮食营养入口')
    ok(text.includes('每周复盘') && text.includes('周报与教师复核'), '工作台缺少每周复盘入口')
    ok((await page.locator('.entry-card').count()) >= 3, '工作台入口卡片不完整')
    ok((await page.locator('.status-strip__consents .el-tag').count()) >= 1, '工作台未展示用途授权状态标签')
    ok(!/\bNaN\b/.test(text) && !/\bundefined\b/.test(text), '综合提升工作台出现 NaN/undefined')
    const consentSummary = normalize(await page.locator('.status-strip__consents').innerText())
    note(`授权状态条：${consentSummary.slice(0, 180)}`)
    await shot('student-06-growth-overview.png')
  })

  // ============================================================
  await check('S-04 授权设置：四类用途、状态与按钮（只读，不授予/撤回）', async () => {
    await openRoute('/student/growth/consents', '授权设置')
    await waitForAny(['.consent-card', '.state-panel--error'])
    const errors = await pageErrorTexts()
    if (errors.length) {
      if (errors.every(recognizedRestriction)) {
        skip('授权设置内容', '功能未启用/不可用：' + errors.join(' | '))
        await shot('student-13-growth-consents.png')
        return
      }
      throw new Error('授权设置加载失败：' + errors.join(' | '))
    }
    const cards = page.locator('.consent-card')
    ok((await cards.count()) >= 1, '授权设置未展示用途授权卡片')
    const codes = (await page.locator('.consent-card__code').allInnerTexts()).map((x) => x.trim())
    for (const purpose of ['PROFILE', 'TRAINING', 'NUTRITION', 'LOCATION']) {
      ok(codes.includes(purpose), `授权设置缺少用途：${purpose}`)
    }
    const active = []
    for (const purpose of ['PROFILE', 'TRAINING', 'NUTRITION', 'LOCATION']) {
      const card = cards.filter({ has: page.locator('.consent-card__code', { hasText: purpose }) }).first()
      if ((await card.locator('.el-tag', { hasText: '已授权' }).count()) > 0) active.push(purpose)
    }
    note(`当前已授权用途：${active.join('、') || '无'}`)
    for (const purpose of ['PROFILE', 'TRAINING', 'NUTRITION']) {
      if (!active.includes(purpose)) {
        skip(`综合提升授权内容 · ${purpose}`, '当前未授权，相关页面按权限空态校验；本脚本不修改授权')
      }
    }
    const buttons = await page.locator('.consent-card button').allInnerTexts()
    ok(buttons.every((x) => /开启授权|重新授权|撤回授权/.test(normalize(x))), '授权卡片按钮文案异常')
    await shot('student-13-growth-consents.png')
  })

  // ============================================================
  await check('S-05 体质画像与情景模拟：五维、优势/关注项与只读边界', async () => {
    await openRoute('/student/growth/profile', '体质画像与情景模拟')
    await waitForAny(['.dim-grid', '.state-panel--error', '.state-panel--empty'])
    const errors = await pageErrorTexts()
    if (errors.length) {
      if (errors.every(recognizedRestriction)) {
        skip('体质画像内容', '权限/功能前置未满足：' + errors.join(' | '))
        await shot('student-07-growth-profile.png')
        return
      }
      throw new Error('体质画像加载失败：' + errors.join(' | '))
    }
    const emptyText = await firstText('.state-panel--empty')
    if (emptyText.includes('还没有可用于画像的成绩')) {
      throw new Error('student_a 没有可用于画像的已发布成绩')
    }
    const text = await bodyText()
    for (const expected of ['五个维度', '已测与未测分开呈现', '相对优势项目', '可关注的薄弱项目', '如果这一项考到多少']) {
      ok(text.includes(expected), `体质画像缺少「${expected}」区块`)
    }
    ok((await page.locator('.dim-card').count()) >= 1, '体质画像未渲染任何维度卡片')
    ok(text.includes('不写回成绩'), '情景模拟缺少「不写回成绩」只读说明')
    ok(!/\bNaN\b/.test(text) && !/\bundefined\b/.test(text), '体质画像出现 NaN/undefined')
    await shot('student-07-growth-profile.png')
  })

  // ============================================================
  await check('S-06 训练计划：当前计划或预览空态（只读，不确认/不打卡）', async () => {
    await openRoute('/student/growth/plan', '训练计划与打卡')
    await waitForAny(['.plan-head', '.preview-form', '.state-panel--error', '.state-panel--empty'])
    const errors = await pageErrorTexts()
    if (errors.length) {
      if (errors.every(recognizedRestriction)) {
        skip('训练计划内容', '权限/功能前置未满足：' + errors.join(' | '))
        await shot('student-08-growth-plan.png')
        return
      }
      throw new Error('训练计划加载失败：' + errors.join(' | '))
    }
    const emptyText = await firstText('.state-panel--empty')
    if (emptyText.includes('综合提升平台当前未启用')) {
      skip('训练计划内容', 'GROWTH_ENABLED=false，页面已显示未启用说明')
      await shot('student-08-growth-plan.png')
      return
    }
    const planHead = page.locator('.plan-head')
    if (await planHead.count()) {
      const headText = normalize(await planHead.innerText())
      ok(headText.includes('本周计划') && headText.includes('关注项目'), '当前计划头部信息不完整')
      const sessionCount = await page.locator('.session-card').count()
      ok(sessionCount >= 1, '当前计划未渲染任何课次')
      ok((await page.locator('.session-card').first().innerText()).includes('为什么安排它：'), '课次缺少「为什么安排它」说明')
      note(`当前训练计划课次：${sessionCount}`)
    } else {
      const previewForm = page.locator('.preview-form')
      ok((await previewForm.count()) === 1, '训练计划页既无当前计划，也无预览表单')
      const previewText = normalize(await page.locator('body').innerText())
      ok(previewText.includes('预览训练安排（先看再确认）'), '训练计划预览区缺少「先看再确认」说明')
      ok((await page.locator('button', { hasText: '生成预览' }).count()) === 1, '训练计划页缺少「生成预览」按钮')
      skip('当前训练计划内容', '尚无生效计划，按预览空态校验；本脚本不生成/确认计划')
    }
    const text = await bodyText()
    ok(!/\bNaN\b/.test(text) && !/\bundefined\b/.test(text), '训练计划页出现 NaN/undefined')
    await shot('student-08-growth-plan.png')
  })

  // ============================================================
  await check('S-07 饮食营养参考：外出就餐/自由查询/食堂选餐三场景（只读）', async () => {
    await openRoute('/student/growth/meals', '饮食营养参考')
    await page.locator('.mode-tabs').waitFor({ state: 'visible', timeout: 15000 })
    const tabHeader = normalize(await page.locator('.mode-tabs .el-tabs__header').innerText())
    for (const label of ['外出就餐', '自由查询', '食堂选餐']) {
      ok(tabHeader.includes(label), `饮食营养参考缺少场景页签：${label}`)
    }

    // 场景一：外出就餐（默认），只做本地组合/清空，不点「用自由查询核对这一餐」
    await waitForAny(['.outside-food', '.state-panel--error', '.state-panel--empty'])
    let mealRestriction = []
    const outsideErrors = await page.locator('.state-panel--error').allInnerTexts()
    if (outsideErrors.length) {
      const normalized = outsideErrors.map(normalize)
      if (!normalized.every(recognizedRestriction)) {
        throw new Error('外出就餐场景加载失败：' + normalized.join(' | '))
      }
      mealRestriction = normalized
      skip('外出就餐内容', '权限/功能前置未满足：' + normalized.join(' | '))
    }
    const foods = page.locator('.outside-food')
    const foodCount = await foods.count()
    if (foodCount > 0) {
      const firstFoodText = await foods.first().innerText()
      ok(firstFoodText.includes('每 100 克') && firstFoodText.includes('过敏原'), '食物卡片缺少每 100 克营养或过敏原提示')
      const firstName = normalize(await foods.first().locator('strong').first().innerText())
      await foods.first().locator('button', { hasText: '加入这一餐' }).click()
      await page.locator('.tray-item').first().waitFor({ state: 'visible', timeout: 10000 })
      ok(normalize(await page.locator('.tray-item').first().innerText()).includes(firstName), '加入这一餐后未出现对应食物')
      const totals = normalize(await page.locator('.outside-totals').innerText())
      ok(['本餐合计', '蛋白质', '脂肪', '碳水', '钠'].every((x) => totals.includes(x)), '外出就餐组合缺少合计营养')
      await page.locator('button', { hasText: '清空' }).click()
      await waitUntil(async () => (await page.locator('.tray-item').count()) === 0, '清空这一餐组合')
      note(`外出就餐默认加载食物 ${foodCount} 条；已验证本地加入/折算/清空，不保存`)
    } else if (!mealRestriction.length) {
      const noFoodText = await firstText('.state-panel--empty')
      ok(noFoodText.includes('没有找到相关食物'), '外出就餐既无食物卡片，也无空态/错误说明')
      skip('外出就餐食物组合', '食物营养库当前为空或未匹配到食物，按空态校验')
    }
    await shot('student-09-growth-meals-outside.png')

    // 场景二：自由查询，只验证表单和只读模型路由栏，不点击查询
    await page.locator('.mode-tabs .el-tabs__item', { hasText: '自由查询' }).click()
    await page.locator('.nutrition-input input').waitFor({ state: 'visible', timeout: 10000 })
    ok((await page.locator('.nutrition-input button', { hasText: '查询营养成分' }).count()) === 1, '自由查询缺少查询按钮')
    const routeBar = page.locator('.model-route-bar')
    if (await routeBar.count()) {
      const barText = normalize(await routeBar.first().innerText())
      ok(barText.includes('AI 模型路由') && barText.includes('当前模型 · 只读'), '模型路由栏文案不符合只读约定')
      ok((await routeBar.first().locator('.el-select').count()) === 0, '学生端模型路由栏不应出现可修改下拉框')
    } else {
      skip('模型路由只读栏', '当前响应未返回模型路由状态（读取失败/未配置），按降级空态处理')
    }
    await shot('student-10-growth-meals-lookup.png')

    // 场景三：食堂选餐，只验证表单与已有结果/空态/错误说明，不点击搭配/记录/换菜
    await page.locator('.mode-tabs .el-tabs__item', { hasText: '食堂选餐' }).click()
    await page.locator('button', { hasText: '按条件搭配' }).waitFor({ state: 'visible', timeout: 10000 })
    await waitUntil(
      async () => (await page.locator('.state-panel--loading').count()) === 0,
      '食堂推荐自动请求完成',
      15000,
    )
    const canteenText = normalize(await bodyText())
    ok(['日期', '餐次', '预算'].every((label) => canteenText.includes(label)), '食堂选餐缺少日期/餐次/预算条件')
    const canteenErrors = await page.locator('.state-panel--error').allInnerTexts()
    if (canteenErrors.length) {
      const normalized = canteenErrors.map(normalize)
      if (!normalized.every(recognizedRestriction)) {
        throw new Error('食堂选餐场景加载失败：' + normalized.join(' | '))
      }
      skip('食堂选餐结果', '权限/功能前置未满足：' + normalized.join(' | '))
    } else if ((await page.locator('.combo-card').count()) === 0) {
      const emptyCanteen = await firstText('.state-panel--empty')
      skip(
        '食堂选餐推荐组合',
        emptyCanteen ? '当前供应/条件下没有可行组合：' + emptyCanteen.slice(0, 140) : '当前无可行组合或未生成结果',
      )
    } else {
      const firstCombo = normalize(await page.locator('.combo-card').first().innerText())
      ok(
        (firstCombo.includes('共') && firstCombo.includes('过敏原')) || firstCombo.includes('无法组成'),
        '食堂选餐组合卡缺少总价/过敏原提示',
      )
    }
    const mealsText = await bodyText()
    ok(!/\bNaN\b/.test(mealsText) && !/\bundefined\b/.test(mealsText), '饮食营养参考出现 NaN/undefined')
    await shot('student-11-growth-meals-canteen.png')
  })

  // ============================================================
  await check('S-08 每周复盘：统计卡、事实卡与训练档案页签（只读）', async () => {
    await openRoute('/student/growth/reviews', '每周复盘周报')
    await waitForAny(['.metric-grid', '.state-panel--error', '.state-panel--empty'])
    const errors = await pageErrorTexts()
    if (errors.length) {
      if (errors.every(recognizedRestriction)) {
        skip('每周复盘内容', '权限/功能前置未满足：' + errors.join(' | '))
        await shot('student-12-growth-reviews.png')
        return
      }
      throw new Error('每周复盘加载失败：' + errors.join(' | '))
    }
    const text = await bodyText()
    for (const expected of ['本周到期 / 完成', '完成率', '自报参考负荷']) {
      ok(text.includes(expected), `每周复盘缺少指标：${expected}`)
    }
    ok(text.includes('教师复核通过后才展示解释内容'), '每周复盘缺少复核后展示说明')
    ok((await page.locator('.review-card').count()) === 1, '每周复盘缺少周报解释与复核卡片')

    const archiveTabs = page.locator('.archive-tabs')
    if (await archiveTabs.count()) {
      for (const label of ['本周课次明细', '复测对比', '历史周报']) {
        const tab = archiveTabs.locator('.el-tabs__item', { hasText: label }).first()
        ok((await tab.count()) === 1, `训练档案缺少页签：${label}`)
        await tab.click()
        await page.waitForTimeout(350)
      }
      note('训练档案三页签已逐一打开（不生成/不撤回周报）')
    } else {
      skip('训练档案页签', '当前周未满足展示条件（无到期课次/无可比复测/无历史周报）')
    }
    ok(!/\bNaN\b/.test(await bodyText()) && !/\bundefined\b/.test(await bodyText()), '每周复盘出现 NaN/undefined')
    await shot('student-12-growth-reviews.png')
  })

  // ============================================================
  await check('S-09 扩展：体测报告分层解读（只读，不生成 AI 解读/不导出）', async () => {
    await openRoute('/student/ext/report', '体测报告分层解读')
    await waitForAny(['.summary-strip', '.state-panel--error'])
    const errors = await pageErrorTexts()
    const reportLoaded = (await page.locator('.summary-strip').count()) > 0
    if (errors.length) {
      if (!errors.every(recognizedRestriction)) {
        throw new Error('分层报告加载失败：' + errors.join(' | '))
      }
      if (!reportLoaded) {
        skip('分层报告内容', '权限/功能前置未满足：' + errors.join(' | '))
        await shot('student-14-ext-report.png')
        return
      }
      note('分层报告已加载；存在扩展功能降级提示：' + errors.join(' | '))
    }
    const text = await bodyText()
    for (const expected of ['第一层 · 实测结果', '第二层 · 规则计算结果', '第三层 · AI 参考建议', '规则总分']) {
      ok(text.includes(expected), `分层报告缺少「${expected}」`)
    }
    ok((await page.locator('.summary-strip').count()) === 1, '分层报告缺少摘要条')
    const tableRows = page.locator('.layer-grid .el-table__row')
    ok((await tableRows.count()) >= 1, '分层报告未渲染实测/规则表格行')
    if (text.includes('尚未生成 AI 参考解读')) {
      skip('AI 参考解读正文', '该成绩当前尚无 AI 输出，页面展示未生成空态；未触发模型')
    } else if (text.includes('纯规则回退')) {
      note('AI 参考建议当前为纯规则回退展示（未触发模型）')
    }
    await shot('student-14-ext-report.png')
  })

  // ============================================================
  await check('S-10 扩展：健康筛查与训练指南（只读，不生成/不提交）', async () => {
    await openRoute('/student/ext/training', '健康筛查与训练指南')
    await waitForAny(['.training-grid', '.state-panel--error'])
    const errors = await pageErrorTexts()
    let listBlocked = false
    if (errors.length) {
      if (!errors.every(recognizedRestriction)) {
        throw new Error('健康筛查页加载失败：' + errors.join(' | '))
      }
      listBlocked = true
      skip('训练指南列表', '权限/功能降级说明：' + errors.join(' | '))
    }
    const text = await bodyText()
    ok(text.includes('运动前健康筛查'), '健康筛查页缺少运动前健康筛查区')
    ok(text.includes('高风险项') && text.includes('中风险项'), '健康筛查页缺少风险分级')
    ok((await page.locator('.check-list .check-item').count()) >= 1, '健康筛查页未渲染筛查项')
    ok((await page.locator('button', { hasText: '生成训练指南草案' }).count()) === 1, '健康筛查页缺少生成草案按钮')
    ok(text.includes('我的训练指南'), '健康筛查页缺少我的训练指南区')
    if (!listBlocked && (await page.locator('.rx-detail').count()) === 0) {
      const emptyText = await firstText('.state-panel--empty')
      skip('训练指南草案列表', emptyText.includes('还没有训练指南') ? '当前尚无训练指南，按空态校验；本脚本不生成/提交' : '当前未展示训练指南详情')
    }
    await shot('student-15-ext-training.png')
  })

  // ============================================================
  await check('S-11 扩展：营养目标与搭配参考（只读，不生成）', async () => {
    await openRoute('/student/ext/nutrition', '营养参考搭配')
    await waitForAny(['.nutrition-grid', '.state-panel--error'])
    const errors = await pageErrorTexts()
    let resultBlocked = false
    if (errors.length) {
      if (!errors.every(recognizedRestriction)) {
        throw new Error('营养参考页加载失败：' + errors.join(' | '))
      }
      resultBlocked = true
      skip('营养参考结果', '权限/功能降级说明：' + errors.join(' | '))
    }
    const text = await bodyText()
    ok(text.includes('基础信息与训练负荷'), '营养参考页缺少基础信息区')
    ok((await page.locator('.nutrition-grid input').count()) >= 1, '营养参考页缺少基础信息输入')
    ok((await page.locator('button', { hasText: '计算参考区间并生成搭配' }).count()) === 1, '营养参考页缺少生成按钮')
    if (!resultBlocked) {
      if (text.includes('尚未生成营养参考搭配') || (await page.locator('.result-block').count()) === 0) {
        skip('营养参考结果', '当前尚无营养记录，按空态校验；本脚本不触发模型/生成')
      } else {
        ok(text.includes('每日参考目标'), '营养参考结果缺少每日参考目标')
      }
    }
    await shot('student-16-ext-nutrition.png')
  })

  // ============================================================
  await check('S-12 扩展：附近运动场所（外部高德自动请求只捕获，不重复触发）', async () => {
    await openRoute('/student/ext/venues', '附近运动场所')
    await waitForAny(['.filter-panel'])
    await waitUntil(
      async () =>
        (await page.locator('.state-panel--loading').count()) === 0 &&
        ((await page.locator('.venue-card').count()) > 0 ||
          (await page.locator('.state-panel--empty').count()) > 0 ||
          (await page.locator('.state-panel--error').count()) > 0 ||
          (await page.locator('.notice--warning').count()) > 0),
      '附近运动场所自动搜索结果/降级状态',
      20000,
    )
    const text = await bodyText()
    ok(text.includes('输入坐标系') && text.includes('搜索半径'), '附近场所页缺少查询条件')
    const cards = await page.locator('.venue-card').count()
    const warnings = (await page.locator('.notice--warning').allInnerTexts()).map(normalize)
    const errors = await pageErrorTexts()
    const empties = (await page.locator('.state-panel--empty').allInnerTexts()).map(normalize)
    if (warnings.length) {
      skip('高德实时数据', '页面显示降级/未配置提示：' + warnings.join(' | '))
    }
    if (errors.length) {
      // 不再额外点击搜索；自动请求返回的错误（如 EXT_V2_DISABLED、LOCATION 未授权或外部仓储失败）
      // 只要求页面给出明确错误说明，不计为系统链路失败；API 404/500 仍由全局监控兜底。
      skip('附近场所搜索', '页面显示错误说明：' + errors.join(' | '))
    }
    if (empties.length) {
      skip('附近场所列表', '页面显示空态/授权引导：' + empties.join(' | '))
    }
    if (cards > 0) {
      const sourceText = await firstText('.result-meta')
      ok(sourceText.includes('数据来源') && sourceText.includes('共 '), '附近场所结果缺少数据来源/结果计数')
      const firstCard = await page.locator('.venue-card').first().innerText()
      ok(firstCard.includes('POI'), '附近场所卡片缺少 POI 标识')
      note(`附近场所自动结果：${cards} 张卡片`)
    }
    ok(cards > 0 || warnings.length > 0 || errors.length > 0 || empties.length > 0, '附近场所页既无结果也无降级/空态/错误说明')
    await shot('student-17-ext-venues.png')
  })

  // ============================================================
  await check('S-13 顶栏铃铛、公告列表弹层与公告详情（未读展示/单条标记已读）', async () => {
    await openRoute('/student', '我的体质档案')
    const bell = page.locator('.topbar__bell')
    await bell.waitFor({ state: 'visible', timeout: 10000 })
    const bellBefore = parseBellUnread(await bell.getAttribute('aria-label'))
    if (bellBefore > 0) {
      ok((await page.locator('.topbar__bell-dot').count()) === 1, '存在未读通知时顶栏铃铛未显示红点')
    } else {
      ok((await page.locator('.topbar__bell-dot').count()) === 0, '未读数为 0 时顶栏铃铛仍显示红点')
    }
    await bell.click()
    const panel = page.locator('.notice-panel-dialog:visible').last()
    await panel.waitFor({ state: 'visible', timeout: 10000 })
    await waitUntil(async () => {
      const loading = await panel.locator('.state-panel--loading').count()
      const rows = await panel.locator('.notice-row').count()
      const empty = await panel.locator('.state-panel--empty').count()
      const error = await panel.locator('.state-panel--error').count()
      return loading === 0 && (rows > 0 || empty > 0 || error > 0)
    }, '公告弹层加载完成')
    const panelErrors = (await panel.locator('.state-panel--error').allInnerTexts()).map(normalize)
    if (panelErrors.length) throw new Error('公告弹层加载失败：' + panelErrors.join(' | '))

    const panelRows = await panel.locator('.notice-row').count()
    ok((await panel.locator('.notice-head__mark-all').count()) === 1, '公告标题区缺少「全部已读」按钮')
    if (panelRows === 0) {
      const emptyText = normalize(await panel.locator('.state-panel--empty').innerText())
      ok(emptyText.includes('暂无公告'), '公告弹层既无列表也无「暂无公告」空态')
      skip('公告详情与单条标记已读', 'student_a 当前没有任何通知，按条件缺口跳过')
      await shot('student-18-notification-panel.png', false)
    } else {
      const unreadRow = panel.locator('.notice-row--unread').first()
      const targetRow = (await unreadRow.count()) > 0 ? unreadRow : panel.locator('.notice-row').first()
      ok(await targetRow.count(), '公告列表有数据但无法定位行')
      const rowLabel = await targetRow.getAttribute('aria-label')
      const targetTitle = normalize(await targetRow.locator('.notice-row__title').innerText())
      ok(targetTitle.length > 0, '公告行标题为空')
      if ((await unreadRow.count()) > 0) {
        ok(String(rowLabel || '').startsWith('未读公告：'), '未读公告行的 aria-label 未标识未读')
      } else {
        ok(String(rowLabel || '').startsWith('已读公告：'), '已读公告行的 aria-label 未标识已读')
        skip('单条标记已读', 'student_a 当前通知全部已读，无法验证未读→已读变更')
      }
      await targetRow.click()
      const detail = page.locator('.notice-detail-dialog:visible').last()
      await detail.waitFor({ state: 'visible', timeout: 10000 })
      await waitUntil(async () => (await detail.locator('.notice-detail__title').count()) === 1, '公告详情标题')
      ok(normalize(await detail.locator('.notice-detail__title').innerText()) === targetTitle, '公告详情标题与列表行不一致')
      ok(normalize(await detail.locator('.notice-detail__type').innerText()).startsWith('类型：'), '公告详情缺少类型')
      ok(normalize(await detail.locator('.notice-detail__time').innerText()).length > 0, '公告详情缺少时间')
      ok(normalize(await detail.locator('.notice-detail__content').innerText()).length > 0, '公告详情缺少内容/空内容说明')
      if ((await unreadRow.count()) > 0) {
        ok(normalize(await detail.locator('.detail-head__state .state-pill').innerText()) === '未读', '未读公告详情未展示未读状态')
        ok((await detail.locator('button', { hasText: '标记已读' }).count()) === 1, '未读公告详情缺少「标记已读」按钮')
        await shot('student-19-notification-detail.png', false)
        if (READ_NOTIFICATIONS) {
          const beforeHeader = parseUnreadHeader(await panel.locator('.notice-head__sub').innerText())
          const [readResponse] = await Promise.all([
            page.waitForResponse(
              (res) => res.request().method() === 'POST' && /\/api\/v1\/notifications\/\d+\/read$/.test(new URL(res.url()).pathname),
              { timeout: 15000 },
            ),
            detail.locator('button', { hasText: '标记已读' }).click(),
          ])
          ok(readResponse.ok(), `单条通知标记已读返回 HTTP ${readResponse.status()}`)
          const readBody = await readResponse.json().catch(() => ({}))
          ok(readBody.read === true, '单条通知标记已读响应未返回 read=true')
          await waitUntil(
            async () => normalize(await detail.locator('.detail-head__state .state-pill').innerText()) === '已读',
            '公告详情状态变为已读',
          )
          ok((await detail.locator('button', { hasText: '标记已读' }).count()) === 0, '标记已读后按钮未消失')
          const afterHeader = parseUnreadHeader(await panel.locator('.notice-head__sub').innerText())
          ok(afterHeader === beforeHeader - 1, `公告弹层未读数未减 1（${beforeHeader} → ${afterHeader}）`)
          const afterBell = parseBellUnread(await bell.getAttribute('aria-label'))
          ok(afterBell === bellBefore - 1, `顶栏铃铛未读数未减 1（${bellBefore} → ${afterBell}）`)
          const targetRowAfter = panel.locator('.notice-row').filter({ hasText: targetTitle }).first()
          ok((await targetRowAfter.locator('.unread-pill').count()) === 0, '标记已读后公告行仍显示未读标记')
          note(`已对 student_a 本人公告「${targetTitle}」执行标记已读；未读数 ${beforeHeader} → ${afterHeader}`)
        } else {
          skip('单条通知标记已读', 'HC_NOTIFICATION_READ=0，未发送已读写请求')
        }
      } else {
        ok(normalize(await detail.locator('.detail-head__state .state-pill').innerText()) === '已读', '已读公告详情未展示已读状态')
        const readActions = await detail.locator('.notice-detail__actions').innerText()
        ok(readActions.includes('前往查看') || readActions.includes('已读'), '已读公告详情缺少已读/前往查看状态')
        await shot('student-19-notification-detail-read.png', false)
      }
      await detail.locator('button[aria-label="关闭公告"]').first().click()
      await detail.waitFor({ state: 'hidden', timeout: 10000 })
      await shot('student-18-notification-panel.png', false)
    }

    const markAllInPanel = panel.locator('.notice-head__mark-all')
    if ((await markAllInPanel.count()) === 0) throw new Error('公告弹层缺少「全部已读」按钮')
    await panel.locator('.notice-foot__link').click()
    await page.waitForURL((url) => url.pathname === '/notifications', { timeout: 10000 })
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(600)
  })

  // ============================================================
  await check('S-14 通知中心：未读/已读、筛选、全部已读、筛选空态与站内链接点击', async () => {
    await openRoute('/notifications', '通知中心')
    await waitForAny(['.list-card', '.state-panel--empty', '.state-panel--error'])
    const errors = await pageErrorTexts()
    if (errors.length) throw new Error('通知中心加载失败：' + errors.join(' | '))
    const helpLabel = await firstAttr('.page-head .page-help', 'aria-label')
    ok(
      helpLabel.includes('仅本人可见') && helpLabel.includes('外部短信 / 微信渠道未启用'),
      '通知中心未声明站内渠道/外部渠道未启用边界',
    )

    const listCard = page.locator('.list-card')
    if ((await listCard.count()) === 0) {
      const emptyText = normalize(await page.locator('.state-panel--empty').first().innerText())
      ok(emptyText.includes('暂无通知'), '通知中心既无列表也无「暂无通知」空态')
      skip('通知中心未读/已读/全部已读动作', 'student_a 当前没有任何通知，按条件缺口跳过')
      await shot('student-20-notification-center.png')
      return
    }

    const countsText = normalize(await page.locator('.list-card__counts').innerText())
    const totalMatch = countsText.match(/共\s*(\d+)\s*条/)
    const unreadMatch = countsText.match(/未读\s*(\d+)\s*条/)
    ok(totalMatch && unreadMatch, `通知中心计数文案异常：${countsText}`)
    const total = Number(totalMatch[1])
    const unread = Number(unreadMatch[1])
    ok(total >= 1, '通知中心列表为空但未进入空态')
    note(`通知中心：共 ${total} 条，未读 ${unread} 条`)

    const tabs = page.locator('.filter-tabs .el-tabs__item')
    const allTab = tabs.filter({ hasText: '全部' }).first()
    const unreadTab = tabs.filter({ hasText: '未读' }).first()
    ok((await allTab.count()) === 1 && (await unreadTab.count()) === 1, '通知中心缺少全部/未读筛选页签')
    ok((await unreadTab.innerText()).includes('未读'), '未读页签缺少未读标识')
    ok((await page.locator('.filter-field__select').count()) === 1, '通知中心缺少通知类型筛选控件')
    ok(normalize(await page.locator('.filter-field__label').first().innerText()).includes('通知类型'), '通知中心缺少通知类型标签')

    let inUnreadFilter = false
    if (unread > 0) {
      const [unreadResponse] = await Promise.all([
        page.waitForResponse((res) => isNotificationListResponse(res) && isUnreadOnly(res), { timeout: 15000 }),
        unreadTab.click(),
      ])
      ok(unreadResponse.ok(), `未读筛选接口返回 HTTP ${unreadResponse.status()}`)
      await page.waitForTimeout(400)
      inUnreadFilter = true
      const filteredCounts = await firstText('.list-card__counts')
      const filteredTotalMatch = filteredCounts.match(/共\s*(\d+)\s*条/)
      ok(
        filteredTotalMatch && Number(filteredTotalMatch[1]) === unread,
        `未读筛选总数「${filteredCounts}」与未读数 ${unread} 不一致`,
      )
      const visibleUnreadRows = page.locator('.notice-list li.notice-row')
      const visibleUnreadCount = await visibleUnreadRows.count()
      ok(visibleUnreadCount > 0, '未读筛选未展示任何通知行')
      ok(
        (await page.locator('.notice-list .notice--unread').count()) === visibleUnreadCount,
        '未读筛选混入已读/未标记未读的行',
      )
      await shot('student-21-notification-unread.png')
      const markAllButton = page.locator('.mark-all')
      ok((await markAllButton.count()) === 1, '通知中心缺少「全部已读」按钮')
      if (READ_NOTIFICATIONS) {
        ok(!(await markAllButton.isDisabled()), '存在未读时「全部已读」按钮被禁用')
        const [readAllResponse] = await Promise.all([
          page.waitForResponse(
            (res) => res.request().method() === 'POST' && res.url().includes('/api/v1/notifications/read-all'),
            { timeout: 15000 },
          ),
          markAllButton.click(),
        ])
        ok(readAllResponse.ok(), `全部已读接口返回 HTTP ${readAllResponse.status()}`)
        const readAllBody = await readAllResponse.json().catch(() => ({}))
        ok(readAllBody.marked === unread, `全部已读响应 marked=${readAllBody.marked}，期望 ${unread}`)
        await waitUntil(
          async () => normalize(await bodyText()).includes('当前筛选下没有通知'),
          '全部已读后未读筛选空态',
          15000,
        )
        ok((await page.locator('button', { hasText: '清除筛选' }).count()) === 1, '全部已读后筛选空态缺少清除筛选按钮')
        await shot('student-22-notification-all-read-empty.png')
        const [clearResponse] = await Promise.all([
          page.waitForResponse((res) => isNotificationListResponse(res) && !isUnreadOnly(res), { timeout: 15000 }),
          page.locator('button', { hasText: '清除筛选' }).click(),
        ])
        ok(clearResponse.ok(), `清除筛选后列表接口返回 HTTP ${clearResponse.status()}`)
        await page.waitForTimeout(400)
        inUnreadFilter = false
        await waitUntil(
          async () => /未读\s*0\s*条/.test(await firstText('.list-card__unread')),
          '全部已读后通知中心未读数归零',
        )
        ok((await page.locator('.notice-list .notice--unread').count()) === 0, '全部已读后仍存在未读行')
        note('已对 student_a 本人通知执行全部已读；未读数归零')
      } else {
        skip('通知中心全部已读', 'HC_NOTIFICATION_READ=0，未发送全部已读写请求')
        const [allResponse] = await Promise.all([
          page.waitForResponse((res) => isNotificationListResponse(res) && !isUnreadOnly(res), { timeout: 15000 }),
          allTab.click(),
        ])
        ok(allResponse.ok(), `返回全部通知列表返回 HTTP ${allResponse.status()}`)
        await page.waitForTimeout(400)
        inUnreadFilter = false
      }
    } else {
      ok(await page.locator('.mark-all').isDisabled(), '未读为 0 时「全部已读」按钮应禁用')
      skip('通知中心全部已读', '当前未读为 0，无可执行的未读→已读动作')
    }

    // 保证当前处于全部页签，便于静态断言与点击站内链接。
    if (inUnreadFilter) {
      const [allResponse] = await Promise.all([
        page.waitForResponse((res) => isNotificationListResponse(res) && !isUnreadOnly(res), { timeout: 15000 }),
        allTab.click(),
      ])
      ok(allResponse.ok(), `返回全部通知列表返回 HTTP ${allResponse.status()}`)
      await page.waitForTimeout(400)
    }
    await waitForAny(['.list-card', '.state-panel--empty'])
    const finalText = normalize(await bodyText())
    ok(finalText.includes('未读 0 条（全部通知）') || !READ_NOTIFICATIONS, '全部已读后列表未显示未读 0 条')
    await shot('student-20-notification-center.png')

    // 站内链接点击：优先点击已读且带 link 的行，避免在只读模式下产生新的已读变更。
    const linkRow = page.locator('button.notice.notice--link:not(.notice--unread)').first()
    if (await linkRow.count()) {
      const linkTitle = normalize(await linkRow.locator('.notice__title').innerText())
      await Promise.all([
        page.waitForURL((url) => url.pathname !== '/notifications', { timeout: 10000 }),
        linkRow.click(),
      ])
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(700)
      const landed = new URL(page.url()).pathname
      ok(landed.startsWith('/student'), `通知站内链接跳转到非学生端路径：${landed}`)
      ok(!(await bodyText()).includes('页面不存在'), '通知站内链接落入 404 页面')
      note(`已点击已读站内通知「${linkTitle}」，跳转到 ${landed}`)
    } else {
      skip('通知站内链接点击', '当前通知无已读的站内 link（或仅存在未读 link，按只读策略不触发已读+跳转）')
    }
  })

  // ============================================================
  await check('S-15 全局门禁：路由/API 无 404/500、无未预期 console/page error', async () => {
    ok(monitor.issues.length === 0, monitor.issues.join(' | '))
  })
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  failed.push({ name: '致命错误', message })
  console.error('\n✗ 脚本中止：' + message)
  try {
    await shot('student-fatal.png', false)
  } catch {
    // 忽略截图错误
  }
} finally {
  monitor.active = false
  try {
    await context?.close()
  } catch {
    // 关闭上下文失败不覆盖主结果
  }
  try {
    await browser?.close()
  } catch {
    // 关闭浏览器失败不覆盖主结果
  }
}

console.log('\n====================================================')
console.log(`通过检查：${passed.length} 项`)
if (skipped.length) {
  console.log(`条件缺口/跳过：${skipped.length} 项`)
  for (const item of skipped) console.log(`  - ${item.name}：${item.reason}`)
} else {
  console.log('条件缺口/跳过：0 项')
}
if (failed.length) {
  console.log(`失败检查：${failed.length} 项`)
  for (const item of failed) console.log(`  - ${item.name}：${item.message}`)
} else {
  console.log('失败检查：0 项')
}
if (monitor.issues.length) {
  console.log(`未预期的控制台/页面/API 异常：${monitor.issues.length} 条`)
  for (const issue of monitor.issues) console.log(`  - ${issue}`)
} else {
  console.log('未预期的控制台/页面/API 异常：0 条')
}
console.log(`已过滤预期 401/403/409/422 API 响应：${monitor.expected.length} 条`)
console.log(`已忽略外部资源/降级网络事件：${monitor.externalIgnored} 条`)
console.log(`已观察到 API 响应：${monitor.apiCalls} 条`)
console.log(`证据截图目录：${SHOT_DIR}`)

const hasFailure = failed.length > 0 || monitor.issues.length > 0
if (hasFailure) process.exitCode = 1
console.log(`退出码：${hasFailure ? 1 : 0}`)
