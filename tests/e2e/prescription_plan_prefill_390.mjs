// 处方草案 → 周计划预览页安全预填的 390px 布局检查。
// 真实登录 student_a；growth 相关接口由 page 路由夹具提供（不写入数据库，不是真实处方审批闭环）。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const BASE = process.env.HC_FRONTEND || 'http://127.0.0.1:5173'
const OUT = resolve('docs/evidence/prescription-plan-prefill-20261229')
mkdirSync(OUT, { recursive: true })

const consent = (purpose) => ({
  purpose,
  label: purpose === 'TRAINING' ? '训练安排' : '体质画像',
  description: '',
  status: 'ACTIVE',
  statusLabel: '已授权',
  version: 'v1',
  grantedAt: '2026-12-01T10:00:00',
  withdrawnAt: null,
})

const status = {
  enabled: true,
  featureSwitchNote: '',
  consents: [consent('PROFILE'), consent('TRAINING')],
  hasPublishedTest: true,
  latestTestId: 2,
  latestBatchName: '2026 年秋季学期模拟体测',
  latestTotal: '86.0',
  eligibilityCode: 'OK',
  eligibilityMessage: '满足生成个性化训练计划的条件。',
  growthModuleVisible: true,
}

const labels = {
  purposes: {},
  dimensions: {},
  directions: {},
  slots: { MORNING: '上午', AFTERNOON: '下午', EVENING: '晚上' },
  slotTimes: {},
  venues: { TRACK: '田径场', GYM: '健身房' },
  equipment: { NONE: '无器材', DUMBBELL: '哑铃' },
  planStatuses: {},
  freezeReasons: {},
  pauseReasons: {},
  outcomes: {},
  adjustmentTypes: {},
  adjustmentStatuses: {},
  reviewStatuses: {},
  foodGroups: {},
  allergens: {},
  mealTypes: {},
  crossContact: {},
  foodCategories: {},
  foodSources: {},
  nutritionItemSources: {},
}

const evidence = (itemCode, itemName) => ({
  itemCode,
  itemName,
  unit: '秒',
  direction: 'LOWER_BETTER',
  value: 8.2,
  points: 80,
  weight: 0.4,
  contribution: 32,
  ruleId: 1,
  rangeLower: 8,
  rangeUpper: 9,
  simulated: false,
})

const profile = {
  testId: 2,
  batchName: '2026 年秋季学期模拟体测',
  term: '2026-2027 学年第一学期',
  revision: 1,
  groupCode: 'DEMO',
  ruleSetCode: 'DEMO_2024',
  ruleSetVersion: 1,
  demo: true,
  total: 86,
  definitionVersion: 'v1',
  dimensionVersionNote: '',
  dimensions: [],
  bodyDimensions: [],
  strengthItems: [evidence('jump', '立定跳远')],
  focusCandidates: [evidence('run50', '50 米跑')],
  focusTie: false,
  focusNote: '本次仅有 1 个已测评分项目，暂不做相对强弱比较。',
  baselineComparable: false,
  baselineNote: '',
  changes: [],
  notices: [],
}

const draft = {
  focusItems: ['run50', 'jump'],
  frequency: { sessionsPerWeek: 3, note: '每周 3 次' },
  intensity: { rpeLow: 4, rpeHigh: 6, note: '中等强度' },
  time: { minutesLow: 20, minutesHigh: 45, note: '每次 20–45 分钟' },
  type: { aerobic: ['慢跑'], strength: ['自重深蹲'], flexibility: ['拉伸'] },
  volume: { weeklyMinutesLow: 60, weeklyMinutesHigh: 135, note: '每周累计' },
  progression: { note: '循序渐进' },
  safety: ['出现胸痛立即停止'],
}

const prescription = (overrides = {}) => ({
  id: 301,
  testId: 2,
  analysisOutputId: null,
  weaknessTags: 'run50',
  screeningLevel: 'LOW',
  fittVpDraft: draft,
  referralAdvice: null,
  state: 'APPROVED',
  executable: true,
  reviewerId: 2,
  reviewerName: '王老师',
  reviewComment: '方案可行',
  reviewedAt: '2026-12-29T10:00:00',
  lockVersion: 1,
  createdAt: '2026-12-29T09:00:00',
  updatedAt: '2026-12-29T10:00:00',
  statusNote: null,
  disclaimer: null,
  ...overrides,
})

const activePlan = {
  id: 9,
  studentId: 4,
  testId: 2,
  testRevision: 1,
  batchId: 2,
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
  sourceRevision: 'test:2:r1',
  version: 1,
  confirmedAt: '2026-12-29T09:00:00',
  sessions: [],
  editable: true,
  editableNote: null,
  notices: [],
}

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' })
let scenario = 'prefill'

const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
await context.route(/\/api\/v1\/growth\/status(?:\?.*)?$/, (route) => route.fulfill(json(status)))
await context.route(/\/api\/v1\/growth\/labels(?:\?.*)?$/, (route) => route.fulfill(json(labels)))
await context.route(/\/api\/v1\/growth\/me\/profile(?:\?.*)?$/, (route) => route.fulfill(json(profile)))
await context.route(/\/api\/v1\/growth\/me\/plans\/current(?:\?.*)?$/, (route) =>
  route.fulfill(json(scenario === 'active' ? activePlan : null)),
)
await context.route(/\/api\/v1\/growth\/me\/plans\/history(?:\?.*)?$/, (route) => route.fulfill(json([])))
await context.route(/\/api\/v1\/growth\/me\/plans\/calendar(?:\?.*)?$/, (route) => route.fulfill(json([])))
await context.route(/\/api\/v1\/ext\/students\/me\/prescriptions\/\d+$/, (route) =>
  route.fulfill(
    json(scenario === 'invalid' ? prescription({ state: 'PENDING_REVIEW', executable: false }) : prescription()),
  ),
)

const results = { frontend: BASE, viewport: '390x844', mode: 'real login + page.route growth fixtures', checks: [], pageErrors: [] }
let loginPage
const pageErrors = []

async function login() {
  loginPage = await context.newPage()
  loginPage.on('pageerror', (error) => pageErrors.push(`login: ${String(error)}`))
  await loginPage.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
  await loginPage.getByPlaceholder('请输入账号，例如 student_a').fill('student_a')
  await loginPage.getByPlaceholder('请输入密码').fill(process.env.DEMO_PASSWORD || 'Demo@1234')
  await loginPage.locator('.login-submit').click()
  await loginPage.waitForURL((url) => url.pathname === '/student')
  await loginPage.close()
}

async function openScenario(name, waitSelector) {
  scenario = name
  const page = await context.newPage()
  page.on('pageerror', (error) => pageErrors.push(`${name}: ${String(error)}`))
  await page.goto(`${BASE}/student/growth/plan?prescriptionId=301`, { waitUntil: 'domcontentloaded' })
  await page.locator(waitSelector).waitFor()
  await page.waitForTimeout(300)
  return page
}

async function overflowOf(page) {
  return page.evaluate(() => ({
    document: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    body: Math.max(0, document.body.scrollWidth - document.body.clientWidth),
    innerWidth: window.innerWidth,
  }))
}

try {
  await login()

  const prefillPage = await openScenario('prefill', '.prescription-prefill-alert')
  const prefillText = await prefillPage.locator('.prescription-prefill-alert').innerText()
  const numbers = prefillPage.locator('.preview-form .el-input-number input')
  const maxMinutes = await numbers.nth(0).inputValue()
  const targetSessions = await numbers.nth(1).inputValue()
  const prefillOverflow = await overflowOf(prefillPage)
  results.checks.push({
    scenario: '已审核处方预填',
    expects: '顶部精确提示、45 分钟/3 次预填、未自动预览、390px 无横向溢出',
    hint: prefillText,
    maxMinutes,
    targetSessions,
    previewResult: await prefillPage.locator('.preview-result').count(),
    overflow: prefillOverflow,
  })
  await prefillPage.screenshot({ path: resolve(OUT, 'plan-prefill-390.png'), fullPage: true })
  await prefillPage.close()

  const activePage = await openScenario('active', '.active-plan-alert')
  const activeText = await activePage.locator('.active-plan-alert').innerText()
  const activeOverflow = await overflowOf(activePage)
  results.checks.push({
    scenario: '本周已有 ACTIVE 计划',
    expects: '明显提示条、建议下周预览、409 提醒、390px 无横向溢出',
    alert: activeText,
    previewForm: await activePage.locator('.preview-form').count(),
    overflow: activeOverflow,
  })
  await activePage.screenshot({ path: resolve(OUT, 'plan-active-plan-390.png'), fullPage: true })
  await activePage.close()

  const invalidPage = await openScenario('invalid', '.prescription-prefill-error')
  const invalidText = await invalidPage.locator('.prescription-prefill-error').innerText()
  const invalidOverflow = await overflowOf(invalidPage)
  results.checks.push({
    scenario: '未通过复核处方拦截',
    expects: '中文拦截提示、不显示预填提示条、390px 无横向溢出',
    alert: invalidText,
    prefillHint: await invalidPage.locator('.prescription-prefill-alert').count(),
    overflow: invalidOverflow,
  })
  await invalidPage.screenshot({ path: resolve(OUT, 'plan-invalid-prescription-390.png'), fullPage: true })
  await invalidPage.close()
} finally {
  results.pageErrors = [...pageErrors]
  writeFileSync(resolve(OUT, 'results.json'), JSON.stringify(results, null, 2))
  await browser.close()
}

const failed = results.checks.filter(
  (check) =>
    check.overflow.document !== 0 ||
    check.overflow.body !== 0 ||
    check.prefillHint === 1 ||
    check.previewResult === 1 ||
    check.previewForm === 1 ||
    (check.scenario === '已审核处方预填' && (check.maxMinutes !== '45' || check.targetSessions !== '3')) ||
    (check.scenario === '已审核处方预填' && !check.hint.includes('最终课表仍由已审核动作模板与规则算法生成')) ||
    (check.scenario === '本周已有 ACTIVE 计划' &&
      (!check.alert.includes('本周已有生效中的训练计划（ACTIVE）') || !check.alert.includes('409'))) ||
    (check.scenario === '未通过复核处方拦截' && !check.alert.includes('尚未通过教师复核')),
)
if (results.pageErrors.length > 0) failed.push({ scenario: 'pageerror', errors: results.pageErrors })

console.log(JSON.stringify(results, null, 2))
if (failed.length > 0) {
  console.error('FAIL', JSON.stringify(failed, null, 2))
  process.exitCode = 1
}
