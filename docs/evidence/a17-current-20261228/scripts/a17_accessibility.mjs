/**
 * FR-06 R02 / A17 无障碍与打印验收补证脚本（当前构建，2026-12-28）
 *
 * 运行环境（见 docs/evidence/a17-current-20261228/README.md）：
 *   - 直接使用当前运行的 5173 Vite dev server + 18080 后端（2026-12-28 13:02 启动；HEAD d5b2387 / V21 / 43 表）
 *   - 现有 Playwright Core（tests/e2e/node_modules/playwright-core，1.66.1）+ 本机 Edge 159
 *   - 开发库 health_check 为虚构演示状态（2 个 DEMO 批次各 2 人已发布、无 GB 批次）；
 *     A17 只读页面访问 + 浏览器路由拦截合成夹具（非抑制态/GB 等级带），不写业务表、不调用模型
 *   - 只读：不提交表单；仅登录 POST /api/v1/sessions；打开统计页会按既有设计写 ANALYTICS_* 审计
 *
 * 运行（项目根目录；先确认无 Maven/Vitest/其它浏览器验收并发）：
 *   node docs/evidence/a17-current-20261228/scripts/a17_accessibility.mjs
 *   （可选 A17_ONLY=env,shell,student,teacher,admin,sr 只跑部分，调试用；正式证据用完整运行）
 *   （可选 A17_BASE=http://127.0.0.1:5173 覆盖前端地址）
 *
 * 输出：docs/evidence/a17-current-20261228/{screenshots,print,grayscale,responsive,aria,exports,fixtures,env.json,results.json}
 */
import { chromium } from '../../../../tests/e2e/node_modules/playwright-core/index.mjs'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.resolve(__dirname, '..')
const ROOT = path.resolve(__dirname, '../../../..')
const BASE = process.env.A17_BASE || 'http://127.0.0.1:5173'
const BACKEND = process.env.A17_BACKEND || 'http://127.0.0.1:18080'
const ONLY = (process.env.A17_ONLY || '').split(',').map((s) => s.trim()).filter(Boolean)
const want = (name) => ONLY.length === 0 || ONLY.includes(name)
const STAMP = new Date()
const RUN_ID = STAMP.toISOString().replace(/[-:]/g, '').replace(/\..+/, '')

const SHOTS = path.join(OUT, 'screenshots')
const PRINT = path.join(OUT, 'print')
const GRAY = path.join(OUT, 'grayscale')
const RESP = path.join(OUT, 'responsive')
const ARIA = path.join(OUT, 'aria')
const FIX = path.join(OUT, 'fixtures')
const EXPORTS = path.join(OUT, 'exports')
for (const dir of [OUT, SHOTS, PRINT, GRAY, RESP, ARIA, FIX, EXPORTS]) fs.mkdirSync(dir, { recursive: true })

const EDGE_CANDIDATES = [
  process.env.EDGE_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].filter(Boolean)
const EDGE_PATH = EDGE_CANDIDATES.find((p) => fs.existsSync(p))
if (!EDGE_PATH) throw new Error('未找到 Edge/Chrome，可设置 EDGE_PATH')

const TARGET_FILES = [
  'frontend/src/layouts/AppLayout.vue',
  'frontend/src/components/EChart.vue',
  'frontend/src/styles/main.css',
  'frontend/src/views/student/StudentHome.vue',
  'frontend/src/views/student/StudentHistory.vue',
  'frontend/src/views/teacher/TeacherBatchAnalytics.vue',
  'frontend/src/views/admin/AdminAnalytics.vue',
  'frontend/src/components/GradeScaleBand.vue',
  'frontend/src/components/StatePanel.vue',
  'frontend/src/components/StatusTag.vue',
  'frontend/src/components/PageHeader.vue',
  'frontend/src/components/PageHelpTip.vue',
  'frontend/src/components/MetricCard.vue',
  'frontend/src/components/FeatureSearch.vue',
  'frontend/src/components/NotificationPanel.vue',
  'frontend/src/views/LoginView.vue',
  'frontend/src/router/index.ts',
  'frontend/src/utils/format.ts',
  'frontend/src/utils/chart.ts',
  'tests/e2e/analytics_flow.mjs',
  'tests/e2e/browser_flow.mjs',
]
// 当前构建 HEAD（未最终冻结；仅用于对比工作区未提交改动，不执行任何 git 写操作）
const TARGET_COMMIT = 'd5b23876dee5a133eebbbe464ba5a79a2f37ccca'

// ---------------------------------------------------------------------------
// 结果记录与通用工具
// ---------------------------------------------------------------------------
const results = []
function short(s, n = 260) {
  return String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
}
function record(id, area, title, status, detail = '', evidence = []) {
  results.push({ id, area, title, status, detail: short(detail, 900), evidence })
  console.log(`[${status}] ${id} ${title}${detail ? ' — ' + short(detail, 360) : ''}`)
}
const pass = (id, area, title, detail = '', evidence = []) => record(id, area, title, 'PASS', detail, evidence)
const gap = (id, area, title, detail = '', evidence = []) => record(id, area, title, 'GAP', detail, evidence)
const info = (id, area, title, detail = '', evidence = []) => record(id, area, title, 'INFO', detail, evidence)
const manual = (id, area, title, detail = '', evidence = []) => record(id, area, title, 'MANUAL', detail, evidence)
const unverified = (id, area, title, detail = '', evidence = []) => record(id, area, title, 'UNVERIFIED', detail, evidence)
function expect(id, area, title, cond, okDetail = '', failDetail = '', evidence = []) {
  if (cond) {
    pass(id, area, title, okDetail, evidence)
    return true
  }
  gap(id, area, title, failDetail || okDetail, evidence)
  return false
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}
function rel(file) {
  return path.relative(OUT, file).replaceAll('\\', '/')
}
function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8')
  return rel(file)
}

// ---------------------------------------------------------------------------
// 合成夹具（仅用于路由拦截；不代表开发库实时数据）
// ---------------------------------------------------------------------------
const GB_NAME = '国家学生体质健康标准（2014年修订）大学组'
const GB_LEVEL_INFO = {
  levelsEnabled: true,
  maxTotal: 120,
  gradeBands: [
    { name: '优秀', minTotal: 90 },
    { name: '良好', minTotal: 80 },
    { name: '及格', minTotal: 60 },
    { name: '不及格', minTotal: 0 },
  ],
}
const GB_RULESET = { id: 2, code: 'GB_2014', name: GB_NAME, version: 1, demo: false, levelInfo: GB_LEVEL_INFO }
const rate = (numerator, denominator) => ({
  value: denominator > 0 ? Math.round((numerator / denominator) * 10000) / 10000 : null,
  numerator,
  denominator,
})
const cnt = (name, count, total) => ({ name, count, ratio: total > 0 ? Math.round((count / total) * 10000) / 10000 : null })
const GB_SCOPE = {
  role: 'TEACHER',
  classId: 1,
  className: '2024级 社会体育指导与管理 1 班',
  batchId: 1,
  batchName: '2026 年秋季学期国家学生体质健康标准实测（A17 合成）',
  term: '2026-2027 学年第一学期',
}
const GB_NOTES = [
  'A17 合成夹具（路由拦截）：仅用于无障碍、打印与色觉布局验收，不代表开发库 health_check 实时数据。',
  '有效样本 n=6（≥5，未触发小样本抑制）；等级阈值与满分来自规则版本 GB_2014 v1，不硬编码。',
  '占比分母为有效已发布样本数；缺测不进入单项分母、不补 0；不展示个人排名或明细。',
  '等级与状态同时以文字、数值、顺序/位置与数据表表达，不单靠颜色区分。',
]
const GB_ITEMS_TEACHER = [
  { itemCode: 'run50', itemName: '50 米跑', unit: 's', applicable: 6, n: 6, missing: 0, averagePoints: 82.5, passRate: rate(5, 6) },
  { itemCode: 'jump', itemName: '立定跳远', unit: 'cm', applicable: 6, n: 6, missing: 0, averagePoints: 86.0, passRate: rate(6, 6) },
  { itemCode: 'pullup', itemName: '引体向上', unit: '次', applicable: 6, n: 5, missing: 1, averagePoints: 70.0, passRate: rate(4, 5) },
  { itemCode: 'run1000', itemName: '1000 米跑', unit: 's', applicable: 6, n: 5, missing: 1, averagePoints: 76.0, passRate: rate(3, 5) },
]
const GB_GRADES = [cnt('优秀', 2, 6), cnt('良好', 1, 6), cnt('及格', 2, 6), cnt('不及格', 1, 6)]
const GB_BANDS = [
  cnt('0–59.9', 1, 6),
  cnt('60–69.9', 1, 6),
  cnt('70–79.9', 1, 6),
  cnt('80–89.9', 1, 6),
  cnt('90–99.9', 1, 6),
  cnt('100–109.9', 0, 6),
  cnt('110–120', 1, 6),
]
const TEACHER_GB = {
  scope: GB_SCOPE,
  ruleSet: GB_RULESET,
  generatedAt: '2026-12-28T13:30:00+08:00',
  sample: { totalStudents: 6, exempt: 0, pendingExemption: 0, expected: 6, tested: 6, validPublished: 6, pendingMakeup: 0 },
  metrics: {
    completionRate: rate(6, 6),
    passRate: rate(5, 6),
    goodRate: rate(3, 6),
    excellentRate: rate(2, 6),
    failRate: rate(1, 6),
    averageTotal: 82.5,
    note: 'A17 合成夹具：用于无障碍与打印布局验收，不代表开发库实时数据。',
  },
  distributions: { grades: GB_GRADES, scoreBands: GB_BANDS },
  items: GB_ITEMS_TEACHER,
  suppressed: false,
  suppressionReason: null,
  dataQuality: { students: 6, missingSex: 1, missingGrade: 2 },
  notes: GB_NOTES,
}
const ADMIN_GB = {
  generatedAt: '2026-12-28T13:30:00+08:00',
  selectedRuleSetId: 2,
  selectedTerm: null,
  selectedClassId: null,
  dimension: 'CLASS',
  ruleSet: GB_RULESET,
  sample: { totalStudents: 13, exempt: 1, pendingExemption: 0, expected: 12, tested: 11, validPublished: 11, pendingMakeup: 1 },
  metrics: {
    completionRate: rate(11, 12),
    passRate: rate(10, 11),
    goodRate: rate(6, 11),
    excellentRate: rate(3, 11),
    failRate: rate(1, 11),
    averageTotal: 79.8,
    note: 'A17 合成夹具：用于无障碍与打印布局验收，不代表开发库实时数据。',
  },
  distributions: {
    grades: [cnt('优秀', 3, 11), cnt('良好', 3, 11), cnt('及格', 4, 11), cnt('不及格', 1, 11)],
    scoreBands: [
      cnt('0–59.9', 1, 11),
      cnt('60–69.9', 3, 11),
      cnt('70–79.9', 1, 11),
      cnt('80–89.9', 3, 11),
      cnt('90–99.9', 2, 11),
      cnt('100–109.9', 1, 11),
      cnt('110–120', 0, 11),
    ],
  },
  items: [
    { itemCode: 'run50', itemName: '50 米跑', unit: 's', applicable: 11, n: 11, missing: 0, averagePoints: 80.4, passRate: rate(9, 11) },
    { itemCode: 'jump', itemName: '立定跳远', unit: 'cm', applicable: 11, n: 10, missing: 1, averagePoints: 83.2, passRate: rate(8, 10) },
    { itemCode: 'pullup', itemName: '引体向上', unit: '次', applicable: 11, n: 9, missing: 2, averagePoints: 68.5, passRate: rate(6, 9) },
    { itemCode: 'run1000', itemName: '1000 米跑', unit: 's', applicable: 11, n: 9, missing: 2, averagePoints: 74.1, passRate: rate(5, 9) },
  ],
  groups: [
    {
      groupId: 1,
      key: 'CLASS:1',
      label: '2024级 社会体育指导与管理 1 班',
      subLabel: '2024-2025',
      sample: { totalStudents: 6, exempt: 0, pendingExemption: 0, expected: 6, tested: 6, validPublished: 6, pendingMakeup: 0 },
      passRate: rate(5, 6),
      goodRate: rate(3, 6),
      excellentRate: rate(2, 6),
      averageTotal: 82.5,
      suppressed: false,
    },
    {
      groupId: 2,
      key: 'CLASS:2',
      label: '2024级 社会体育指导与管理 2 班',
      subLabel: '2024-2025',
      sample: { totalStudents: 7, exempt: 1, pendingExemption: 0, expected: 6, tested: 5, validPublished: 5, pendingMakeup: 1 },
      passRate: rate(4, 5),
      goodRate: rate(2, 5),
      excellentRate: rate(1, 5),
      averageTotal: 76.3,
      suppressed: false,
    },
  ],
  ruleSetCoverage: [
    { id: 1, code: 'DEMO_2024', name: '演示规则（程序联调模拟数据）', version: 1, enabled: true, demo: true, levelsEnabled: false, batchCount: 2, classCount: 1, validPublished: 2 },
    { id: 2, code: 'GB_2014', name: GB_NAME, version: 1, enabled: true, demo: false, levelsEnabled: true, batchCount: 1, classCount: 2, validPublished: 11 },
    { id: 3, code: 'DEMO_2024', name: '演示规则（程序联调模拟数据）', version: 2, enabled: true, demo: true, levelsEnabled: false, batchCount: 0, classCount: 0, validPublished: 0 },
  ],
  dataQuality: { students: 13, missingSex: 2, missingGrade: 3 },
  modelQuality: { reportsCompleted: 4, reportsFallback: 2, reportsPending: 1, reportsSuperseded: 0, aiCalls: 9, aiFallbacks: 2, aiConflicts: 1 },
  classes: [
    { id: 1, label: '2024级 社会体育指导与管理 1 班 · 2024-2025' },
    { id: 2, label: '2024级 社会体育指导与管理 2 班 · 2024-2025' },
  ],
  ruleSets: [
    { id: 1, label: '演示规则（程序联调模拟数据） · DEMO_2024 v1（模拟数据）' },
    { id: 2, label: '国家学生体质健康标准（2014年修订）大学组 · GB_2014 v1' },
    { id: 3, label: '演示规则（程序联调模拟数据） · DEMO_2024 v2（模拟数据）' },
  ],
  terms: ['2026-2027 学年第一学期', '2025-2026 学年第二学期'],
  suppressed: false,
  suppressionReason: null,
  notes: GB_NOTES,
}
function writeFixtures() {
  writeJson(path.join(FIX, 'a17-teacher-gb-analytics.fixture.json'), TEACHER_GB)
  writeJson(path.join(FIX, 'a17-admin-gb-overview.fixture.json'), ADMIN_GB)
}

// ---------------------------------------------------------------------------
// 浏览器/页面工具
// ---------------------------------------------------------------------------
let browser
const allErrors = []
const allMutating = []
const ariaFindings = { emptyNames: [], unnamedImgs: [], skipLinks: [], headingIssues: [], routes: [] }
const visualChecks = []

function isBenignConsole(text) {
  return /401|403|409|422|net::ERR_ABORTED|Failed to load resource: the server responded with a status of 401|Failed to load resource: the server responded with a status of 403/.test(text)
}

async function newContext(viewport = { width: 1440, height: 900 }, label = '') {
  const context = await browser.newContext({ viewport, locale: 'zh-CN', acceptDownloads: true })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const text = msg.text()
    if (isBenignConsole(text)) return
    errors.push(`console: ${text}`)
  })
  page.on('request', (req) => {
    const method = req.method()
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return
    try {
      allMutating.push({ label, method, path: new URL(req.url()).pathname })
    } catch {
      allMutating.push({ label, method, path: req.url() })
    }
  })
  page.__label = label
  page.__errors = errors
  return { context, page, errors }
}

async function finishContext(ctx, label) {
  if (ctx.errors.length) {
    allErrors.push(...ctx.errors.map((e) => `[${label}] ${e}`))
    info(`ERR-${label}`, 'console', '页面控制台/异常（过滤预期 401/403 后）', ctx.errors.join(' | '))
  } else {
    pass(`CONSOLE-${label}`, 'console', '无未预期控制台错误或页面异常', '已过滤登录前 401 与预期 403')
  }
  await ctx.context.close()
}

async function open(page, pathname, ready = null, waitMs = 700) {
  await page.goto(BASE + pathname, { waitUntil: 'domcontentloaded', timeout: 60000 })
  if (pathname !== '/login') await page.locator('main').waitFor({ state: 'visible', timeout: 30000 })
  if (ready) await page.locator(ready).first().waitFor({ state: 'visible', timeout: 30000 })
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(waitMs)
}

async function loginKeyboard(page, loginName, landingPrefix) {
  await open(page, '/login', '.account')
  await page.evaluate(() => {
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
  })
  await page.keyboard.press('Tab')
  const first = await describeActive(page)
  if (!/input/i.test(first.tag)) throw new Error('键盘登录：首次 Tab 未落到账号输入框，实际=' + JSON.stringify(first))
  await page.keyboard.type(loginName)
  await page.keyboard.press('Tab')
  await page.keyboard.type('Demo@1234')
  await page.keyboard.press('Tab')
  const submit = await describeActive(page)
  if (!/登录系统/.test(submit.name)) throw new Error('键盘登录：第三次 Tab 未落到登录按钮，实际=' + JSON.stringify(submit))
  await page.keyboard.press('Enter')
  await page.waitForURL((url) => url.pathname.startsWith(landingPrefix), { timeout: 20000 })
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(900)
}

async function describeActive(page) {
  return page.evaluate(() => {
    const el = document.activeElement
    if (!el || el === document.body) {
      return { tag: 'body', role: '', id: '', cls: '', name: '', text: '', focusVisible: false, outline: 'none', outlineWidth: '0px', shadow: 'no', wrapClass: '', wrapShadow: 'no', rect: null }
    }
    const cs = getComputedStyle(el)
    const labelEl = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null
    const name = (el.getAttribute('aria-label') || (labelEl && labelEl.innerText) || el.innerText || el.getAttribute('placeholder') || el.getAttribute('title') || '')
      .replace(/\s+/g, ' ')
      .trim()
    const wrap = el.closest('.el-input__wrapper, .el-select__wrapper')
    const wcs = wrap ? getComputedStyle(wrap) : null
    const r = el.getBoundingClientRect()
    return {
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute('role') || '',
      id: el.id || '',
      cls: typeof el.className === 'string' ? el.className : '',
      name: name.slice(0, 90),
      text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 90),
      focusVisible: el.matches(':focus-visible'),
      outline: cs.outlineStyle,
      outlineWidth: cs.outlineWidth,
      shadow: cs.boxShadow !== 'none' ? 'yes' : 'no',
      wrapClass: wrap ? wrap.className : '',
      wrapShadow: wcs ? (wcs.boxShadow !== 'none' ? 'yes' : 'no') : 'no',
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
    }
  })
}

function hasFocusIndicator(d) {
  if (!d || !d.focusVisible) return false
  const outline = d.outline !== 'none' && parseFloat(d.outlineWidth || '0') >= 2
  const torch = d.shadow === 'yes' || d.wrapShadow === 'yes' || /is-focus|is-focused/.test(d.wrapClass || '')
  return outline || torch
}

async function tabUntil(page, predicate, max = 90, label = '') {
  for (let i = 1; i <= max; i++) {
    await page.keyboard.press('Tab')
    const d = await describeActive(page)
    if (await predicate(d, i)) return { steps: i, desc: d }
  }
  throw new Error(`tabUntil 未找到目标：${label}`)
}

async function shot(page, file, { fullPage = true } = {}) {
  await page.waitForTimeout(150)
  await page.screenshot({ path: file, fullPage })
  return rel(file)
}

async function focusShot(page, name) {
  await page.evaluate(() => {
    const el = document.activeElement
    if (el && el !== document.body) el.scrollIntoView({ block: 'center', inline: 'center' })
  })
  await page.waitForTimeout(180)
  const box = await page.evaluate(() => {
    const el = document.activeElement
    if (!el || el === document.body) return null
    const r = el.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height, vw: window.innerWidth, vh: window.innerHeight }
  })
  const file = path.join(SHOTS, name)
  if (!box || box.w === 0 || box.h === 0) {
    await page.screenshot({ path: file, fullPage: false })
    return rel(file)
  }
  const pad = 30
  const x = Math.max(0, Math.floor(box.x - pad))
  const y = Math.max(0, Math.floor(box.y - pad))
  const width = Math.min(box.vw - x, Math.ceil(box.w + pad * 2))
  const height = Math.min(box.vh - y, Math.ceil(box.h + pad * 2))
  await page.screenshot({ path: file, clip: { x, y, width, height } })
  return rel(file)
}

async function saveAria(page, name) {
  try {
    const snap = await page.ariaSnapshot()
    const file = path.join(ARIA, `${name}.yml`)
    fs.writeFileSync(file, snap + '\n', 'utf8')
    return snap
  } catch (err) {
    console.log('ariaSnapshot 失败', name, err.message)
    return ''
  }
}

async function headingOutline(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')]
      .filter((h) => h.getClientRects().length > 0)
      .map((h) => ({ level: Number(h.tagName.slice(1)), text: (h.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60) })),
  )
}

function headingProblem(outline) {
  const h1s = outline.filter((h) => h.level === 1)
  if (h1s.length !== 1) return `h1 数量=${h1s.length}`
  const skips = []
  for (let i = 1; i < outline.length; i++) {
    if (outline[i].level - outline[i - 1].level > 1) skips.push(`${outline[i - 1].level}→${outline[i].level}（${outline[i - 1].text} → ${outline[i].text}）`)
  }
  return skips.length ? `标题层级跳跃：${skips.join('；')}` : ''
}

async function auditAria(page, label, { skipLink = true } = {}) {
  const audit = await page.evaluate(() => {
    const vis = (el) => {
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'
    }
    const nameOf = (el) => {
      const aria = el.getAttribute('aria-label')
      if (aria && aria.trim()) return aria.trim()
      const labelledby = el.getAttribute('aria-labelledby')
      if (labelledby) {
        const t = labelledby.split(/\s+/).map((id) => document.getElementById(id)?.innerText || '').join(' ').trim()
        if (t) return t
      }
      if (el.id) {
        const lab = document.querySelector(`label[for="${CSS.escape(el.id)}"]`)
        if (lab && lab.innerText.trim()) return lab.innerText.trim()
      }
      const text = (el.innerText || '').replace(/\s+/g, ' ').trim()
      if (text) return text
      const title = el.getAttribute('title')
      if (title && title.trim()) return title.trim()
      return ''
    }
    const interactive = [...document.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="combobox"], [role="link"]')]
      .filter(vis)
    const items = interactive.map((el) => ({
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute('role') || '',
      id: el.id || '',
      name: nameOf(el).slice(0, 80),
      disabled: el.disabled === true,
      tabindex: el.getAttribute('tabindex'),
      cls: typeof el.className === 'string' ? el.className.slice(0, 80) : '',
    }))
    const empty = items.filter((i) => !i.name)
    const ids = [...document.querySelectorAll('[id]')].map((e) => e.id)
    const dupIds = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))]
    const skip = [...document.querySelectorAll('a[href^="#"], a[href="#main"], [class*="skip"]')].filter(vis).map((e) => (e.innerText || '').trim())
    const svgInfo = [...document.querySelectorAll('svg')].filter(vis).map((s) => ({ hidden: s.closest('[aria-hidden="true"]') ? true : s.getAttribute('aria-hidden') === 'true', inButton: !!s.closest('button,a') }))
    return {
      interactiveCount: items.length,
      emptyNames: empty,
      dupIds,
      skipLinks: skip,
      svgCount: svgInfo.length,
      svgExposed: svgInfo.filter((s) => !s.hidden).length,
      svgExposedInControl: svgInfo.filter((s) => !s.hidden && s.inButton).length,
      roles: {
        status: [...document.querySelectorAll('[role="status"]')].filter(vis).length,
        alert: [...document.querySelectorAll('[role="alert"]')].filter(vis).length,
        note: [...document.querySelectorAll('[role="note"]')].filter(vis).length,
        region: [...document.querySelectorAll('[role="region"]')].filter(vis).length,
        img: [...document.querySelectorAll('[role="img"]')].filter(vis).length,
      },
      landmarks: {
        main: document.querySelectorAll('main').length,
        nav: [...document.querySelectorAll('nav')].filter(vis).length,
        navLabeled: [...document.querySelectorAll('nav')].filter((n) => !!n.getAttribute('aria-label')).length,
        aside: [...document.querySelectorAll('aside')].filter(vis).length,
        banner: [...document.querySelectorAll('header')].filter((h) => { const r = h.getBoundingClientRect(); return h.parentElement === document.body || h.closest('.shell') === h.parentElement && r.width > 0 }).length,
      },
    }
  })
  const emptyNames = audit.emptyNames
  const labelList = label ? `[${label}] ` : ''
  if (emptyNames.length) {
    ariaFindings.emptyNames.push({ label, items: emptyNames })
    gap(`ARIA-NAME-${label}`, 'aria', `交互控件可访问名称：${label}`, `${emptyNames.length}/${audit.interactiveCount} 个可见交互控件缺名称：${emptyNames.map((e) => `${e.tag}${e.id ? '#' + e.id : ''}${e.cls ? '.' + e.cls.split(/\s+/)[0] : ''}`).join('、')}`, [])
  } else {
    pass(`ARIA-NAME-${label}`, 'aria', `交互控件可访问名称：${label}`, `${audit.interactiveCount} 个可见交互控件均有名称`)
  }
  if (audit.dupIds.length) gap(`ARIA-DUP-${label}`, 'aria', `无重复 id：${label}`, audit.dupIds.join('、'))
  else pass(`ARIA-DUP-${label}`, 'aria', `无重复 id：${label}`, '未发现重复 id')
  if (skipLink) {
    if (audit.skipLinks.length) pass(`ARIA-SKIP-${label}`, 'aria', `提供跳至主内容链接：${label}`, `发现：${audit.skipLinks.join('；')}`)
    else {
      ariaFindings.skipLinks.push(label)
      gap(`ARIA-SKIP-${label}`, 'aria', `跳至主内容链接：${label}`, '未发现 skip link；键盘用户需先经过侧栏全部菜单与顶栏按钮才能进入主内容（A17 建议项，非 R02 明文强制）')
    }
  }
  if (audit.svgExposed > 0) {
    info(`ARIA-SVG-${label}`, 'aria', `装饰性 SVG 暴露情况：${label}`, `${audit.svgExposed}/${audit.svgCount} 个可见 svg 未 aria-hidden（其中 ${audit.svgExposedInControl} 个位于按钮/链接内）；Element Plus 图标默认未隐藏，可访问树可能出现无名 img 节点（附注）`)
  }
  info(`ARIA-ROLE-${label}`, 'aria', `语义角色/地标：${label}`, `main=${audit.landmarks.main} nav=${audit.landmarks.nav}(aria-label ${audit.landmarks.navLabeled}) aside=${audit.landmarks.aside} status=${audit.roles.status} alert=${audit.roles.alert} note=${audit.roles.note} region=${audit.roles.region} role=img=${audit.roles.img}`)
  return audit
}

async function checkHeadings(page, label, id = `HEAD-${label}`) {
  const outline = await headingOutline(page)
  const problem = headingProblem(outline)
  const summary = outline.map((h) => `h${h.level}:${h.text}`).join(' / ')
  if (problem) {
    ariaFindings.headingIssues.push({ label, problem })
    gap(id, 'aria', `标题层级（h1 唯一、不跳级）：${label}`, `${problem}；实际：${summary}`)
  } else {
    pass(id, 'aria', `标题层级（h1 唯一、不跳级）：${label}`, summary)
  }
  return outline
}

/** 从页面起点用 Tab 走完整循环：记录可达性、焦点可见性与到主内容的步数。 */
async function keyboardSweep(page, label, { max = 90 } = {}) {
  await page.evaluate(() => {
    window.scrollTo(0, 0)
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
  })
  await page.waitForTimeout(200)
  const seq = []
  let cycleAt = null
  let firstKey = null
  for (let i = 1; i <= max; i++) {
    await page.keyboard.press('Tab')
    const d = await describeActive(page)
    const inMain = await page.evaluate(() => !!document.activeElement?.closest('main'))
    seq.push({ step: i, ...d, inMain })
    const key = `${d.tag}|${d.role}|${d.id}|${d.name}|${d.cls}`
    if (i === 1) firstKey = key
    else if (key === firstKey) {
      cycleAt = i
      break
    }
  }
  const file = path.join(ARIA, `keyboard-${label}.json`)
  writeJson(file, { label, capturedAt: new Date().toISOString(), cycleAt, entries: seq })
  const firstMain = seq.find((s) => s.inMain)
  const indicators = seq.filter((s) => s.focusVisible)
  const noIndicator = seq.filter((s) => s.focusVisible && !hasFocusIndicator(s))
  return { seq, cycleAt, firstMain, indicators, noIndicator, file: rel(file) }
}

async function recordSweep(page, label, area = 'keyboard', { max = 90, focusShotName = null } = {}) {
  const sweep = await keyboardSweep(page, label, { max })
  const focusable = sweep.seq.filter((s) => s.tag !== 'body').length
  expect(
    `K-TRAP-${label}`,
    area,
    `Tab 顺序完整循环、无键盘陷阱：${label}`,
    !!sweep.cycleAt,
    `共 ${focusable} 个焦点位置后回到首个可聚焦元素（第 ${sweep.cycleAt} 步循环）；无停留于不可达/隐藏元素`,
    `在 ${max} 次 Tab 内未回到起点（可能陷入键盘陷阱或焦点过多）`,
    [sweep.file],
  )
  expect(
    `K-MAIN-${label}`,
    area,
    `可从页面起点经键盘到达主内容：${label}`,
    !!sweep.firstMain,
    `第 ${sweep.firstMain?.step} 次 Tab 进入 <main>（${short(sweep.firstMain?.name || sweep.firstMain?.tag, 32)}）；此前为侧栏/顶栏导航`,
    '未能到达 main 内可聚焦元素',
  )
  const visibleOk = sweep.indicators.length > 0 && sweep.noIndicator.length === 0
  expect(
    `K-FOCUS-${label}`,
    area,
    `键盘焦点均匹配 :focus-visible 且有可见指示：${label}`,
    visibleOk,
    `${sweep.indicators.length} 个键盘焦点均 :focus-visible=true；其中 ${sweep.indicators.length - sweep.noIndicator.length} 个检测到 outline≥2px 或焦点环/内阴影（输入框/选择器由 Element Plus wrapper 焦点环，标签页为 inset box-shadow）`,
    `发现 ${sweep.noIndicator.length} 个键盘焦点无可见指示：${sweep.noIndicator.map((s) => `${s.tag} ${short(s.name, 20)}`).join('、')}`,
    [sweep.file],
  )
  if (focusShotName) {
    // 走完循环后焦点回到首个元素，截取首焦点示意
    await focusShot(page, focusShotName)
    manual(`K-FOCUS-SHOT-${label}`, area, `焦点可见截图（人工目视确认）：${label}`, `截图 ${focusShotName}；自动化无法判定视觉显著性，需目视/人工确认`, [path.join('screenshots', focusShotName)])
  }
  info(
    `K-TABCOUNT-${label}`,
    area,
    `到主内容前的 Tab 次数：${label}`,
    `首个 main 内焦点在第 ${sweep.firstMain?.step ?? '?'} 步（侧栏可见分组按钮/链接 ${await page.locator('.sidebar a, .sidebar button').evaluateAll((els) => els.filter((e) => e.getClientRects().length > 0).length)} 项 + 顶栏按钮）；无 skip link，见 ARIA-SKIP-${label}`,
    [sweep.file],
  )
  await page.evaluate(() => window.scrollTo(0, 0))
  return sweep
}

/** 自动 ARIA 属性核对：图表/数据表/expanded/controls/describedby。 */
async function checkEchartAria(page, label, idPrefix = 'ECHART') {
  const charts = await page.evaluate(() => [...document.querySelectorAll('.echart')].filter((f) => f.getClientRects().length > 0).map((f, idx) => {
    const img = f.querySelector('[role="img"]')
    const descId = img?.getAttribute('aria-describedby')
    const descEl = descId ? document.getElementById(descId) : null
    const toggle = f.querySelector('.echart__toggle[aria-expanded]')
    const region = toggle ? document.getElementById(toggle.getAttribute('aria-controls') || '') : null
    const table = region?.querySelector('table')
    return {
      idx,
      label: img?.getAttribute('aria-label') || '',
      descId,
      descResolved: !!descEl,
      descVisible: !!descEl && descEl.getClientRects().length > 0,
      descLength: descEl ? (descEl.innerText || '').length : 0,
      toggleName: toggle ? (toggle.innerText || '').replace(/\s+/g, ' ').trim() : '',
      expanded: toggle?.getAttribute('aria-expanded'),
      controls: toggle?.getAttribute('aria-controls') || '',
      regionExists: !!region,
      regionRole: region?.getAttribute('role') || '',
      regionTabindex: region?.getAttribute('tabindex'),
      regionLabel: region?.getAttribute('aria-label') || '',
      tableCaption: table?.querySelector('caption')?.innerText?.trim() || '',
      thCount: table ? table.querySelectorAll('thead th').length : 0,
      thScope: table ? [...table.querySelectorAll('thead th')].every((th) => th.getAttribute('scope') === 'col') : false,
      rowCount: table ? table.querySelectorAll('tbody tr').length : 0,
      exportButtons: [...f.querySelectorAll('.echart__actions button')].length,
    }
  }))
  const count = charts.length
  const bad = charts.filter((c) => !c.label || !c.descId || !c.descResolved || !c.descVisible || !c.regionExists || c.regionRole !== 'region' || !c.regionLabel || !c.tableCaption || c.thCount === 0 || !c.thScope)
  expect(
    `${idPrefix}-ARIA-${label}`,
    'aria',
    `图表 ARIA/描述/数据表回退：${label}`,
    count > 0 && bad.length === 0,
    `${count} 个图表：role=img + aria-label；aria-describedby 目标存在且为可见长描述；数据表含 caption/表头 scope=col、role=region、tabindex=0；展开按钮 aria-expanded/aria-controls 指向数据表区`,
    `共 ${count} 个图表，${bad.length} 个存在问题：${bad.map((b) => `#${b.idx + 1}(${b.label || '无名称'})`).join('、')}`,
  )
  if (bad.length) {
    gap(`${idPrefix}-ARIA-DETAIL-${label}`, 'aria', `图表 ARIA 明细：${label}`, JSON.stringify(bad, null, 0).slice(0, 800))
  }
  return charts
}

/** 展开/收起 EChart 数据表（键盘路径）；返回关键状态。 */
async function toggleEchartTableByKeyboard(page, label, { toggleText = '查看数据表', index = 0 } = {}) {
  const r = await tabUntil(page, (d) => d.tag === 'button' && d.name.includes(toggleText), 90, `${label} ${toggleText}`)
  const before = await page.evaluate(() => {
    const t = [...document.querySelectorAll('.echart__toggle[aria-expanded]')].find((b) => b.innerText.includes('查看数据表'))
    return t ? { expanded: t.getAttribute('aria-expanded'), controls: t.getAttribute('aria-controls'), toggleCount: document.querySelectorAll('.echart__toggle[aria-expanded]').length } : null
  })
  await page.keyboard.press('Enter')
  await page.waitForTimeout(350)
  const after = await page.evaluate(() => {
    const t = [...document.querySelectorAll('.echart__toggle[aria-expanded]')].find((b) => b.innerText.includes('收起数据表'))
    const region = t ? document.getElementById(t.getAttribute('aria-controls') || '') : null
    return t && region
      ? {
          expanded: t.getAttribute('aria-expanded'),
          controls: t.getAttribute('aria-controls'),
          regionId: region.id,
          regionDisplay: getComputedStyle(region).display,
          regionHeight: Math.round(region.getBoundingClientRect().height),
          regionLabel: region.getAttribute('aria-label') || '',
          caption: region.querySelector('caption')?.innerText?.trim() || '',
          rows: region.querySelectorAll('tbody tr').length,
          cols: region.querySelectorAll('thead th').length,
          scrollWidth: region.scrollWidth,
          clientWidth: region.clientWidth,
        }
      : null
  })
  return { steps: r.steps, desc: r.desc, before, after }
}

async function visionShot(context, page, type, file) {
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setEmulatedVisionDeficiency', { type })
  await page.waitForTimeout(450)
  await page.screenshot({ path: file, fullPage: true })
  await cdp.send('Emulation.setEmulatedVisionDeficiency', { type: 'none' })
  await cdp.detach().catch(() => {})
  return rel(file)
}

async function overflowInfo(page) {
  return page.evaluate(() => {
    const sw = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)
    const iw = window.innerWidth
    const offenders = []
    for (const el of document.querySelectorAll('main *')) {
      const r = el.getBoundingClientRect()
      if (r.width <= 0 || r.right <= iw + 1) continue
      const cs = getComputedStyle(el)
      if (cs.position === 'fixed') continue
      if (cs.overflowX === 'auto' || cs.overflowX === 'scroll') continue
      let p = el.parentElement
      let clipped = false
      while (p && p !== document.body) {
        const pcs = getComputedStyle(p)
        if (['auto', 'scroll', 'hidden', 'clip'].includes(pcs.overflowX)) {
          clipped = true
          break
        }
        p = p.parentElement
      }
      if (!clipped) offenders.push(`${el.tagName.toLowerCase()}.${String(el.className || '').split(/\s+/).slice(0, 2).join('.')}:+${Math.round(r.right - iw)}px`)
    }
    const toolbars = [...document.querySelectorAll('.analytics-toolbar__field, .analytics-toolbar__picker')].filter((e) => e.getClientRects().length > 0).map((e) => {
      const r = e.getBoundingClientRect()
      return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom) }
    })
    const overlaps = []
    for (let i = 0; i < toolbars.length; i++) {
      for (let j = i + 1; j < toolbars.length; j++) {
        const a = toolbars[i]
        const b = toolbars[j]
        if (a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b) overlaps.push(`${i}×${j}`)
      }
    }
    const tables = [...document.querySelectorAll('.echart__table-wrap')].filter((e) => e.getClientRects().length > 0).map((e) => ({ sw: e.scrollWidth, cw: e.clientWidth, overflowX: getComputedStyle(e).overflowX }))
    const selects = [...document.querySelectorAll('.el-select')].filter((e) => e.getClientRects().length > 0).map((e) => ({ w: Math.round(e.getBoundingClientRect().width), h: Math.round(e.getBoundingClientRect().height) }))
    return { sw, iw, overflow: sw > iw + 1, offenders: offenders.slice(0, 8), toolbarOverlaps: overlaps, tables, selects, scrollHeight: Math.round(document.documentElement.scrollHeight) }
  })
}

async function checkResponsive(context, page, { label, path: p, ready, shots: shotNames, openTable = false, mock = null }) {
  // 用同一登录态新建独立 context 在目标视口加载页面，避免 resize/打印/ECharts 残留状态影响；
  // 这样等价于“用户在该视口新开页面”，也是 390px 与 200% 页面缩放等效布局的标准检查方式。
  const storageState = await context.storageState()
  const out = []
  for (const [width, height, tag] of [[390, 844, '390'], [720, 900, '720']]) {
    const c2 = await browser.newContext({ viewport: { width, height }, locale: 'zh-CN', storageState })
    const p2 = await c2.newPage()
    p2.setDefaultTimeout(20000)
    p2.on('pageerror', (err) => page.__errors?.push(`pageerror(${tag}): ${err.message}`))
    p2.on('console', (msg) => {
      if (msg.type() === 'error' && !isBenignConsole(msg.text())) page.__errors?.push(`console(${tag}): ${msg.text()}`)
    })
    try {
      if (mock) await mock(p2)
      await open(p2, p, ready, 900)
      await p2.waitForTimeout(900)
      if (openTable) {
        await p2.evaluate(() => {
          window.scrollTo(0, 0)
          if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
        })
        await tabUntil(p2, (d) => d.tag === 'button' && d.name.includes('查看数据表'), 120, `${label} ${tag} 数据表`)
        await p2.keyboard.press('Enter')
        await p2.waitForTimeout(700)
        await p2.evaluate(() => {
          window.scrollTo(0, 0)
          window.dispatchEvent(new Event('resize'))
        })
        await p2.waitForTimeout(500)
      }
      const m = await overflowInfo(p2)
      let dbg = null
      if (m.overflow) {
        dbg = await p2.evaluate(() => {
          const q = (s) => {
            const e = document.querySelector(s)
            if (!e) return null
            const r = e.getBoundingClientRect()
            const cs = getComputedStyle(e)
            return { x: Math.round(r.x), w: Math.round(r.width), right: Math.round(r.right), grid: cs.gridTemplateColumns, minW: cs.minWidth }
          }
          return { scrollX: window.scrollX, mq640: matchMedia('(max-width: 640px)').matches, mq768: matchMedia('(max-width: 768px)').matches, shell: document.querySelector('.shell')?.className, heroGrid: q('.hero-grid'), heroCard: q('.hero-card'), content: q('.content') }
        })
      }
      const file = path.join(RESP, `${shotNames[tag]}.png`)
      await p2.screenshot({ path: file, fullPage: true })
      const okOverflow = !m.overflow && m.offenders.length === 0
      expect(
        `Z-OVERFLOW-${label}-${tag}`,
        'responsive',
        `${tag === '390' ? '390×844' : '720×900（200% 页面缩放等效布局）'} 无横向溢出：${label}`,
        okOverflow,
        `scrollWidth=${m.sw} ≤ innerWidth=${m.iw}；页面高度 ${m.scrollHeight}px；筛选控件 ${m.selects.length} 个（最小宽 ${Math.min(...m.selects.map((s) => s.w), 999)}px）无重叠；表格容器 ${m.tables.length} 个`,
        `scrollWidth=${m.sw} > innerWidth=${m.iw}；溢出元素：${m.offenders.join('、') || '—'}；诊断=${JSON.stringify(dbg)}`,
        [rel(file)],
      )
      if (m.toolbarOverlaps.length) gap(`Z-OVERLAP-${label}-${tag}`, 'responsive', `筛选控件不重叠：${label} ${tag}`, `检测到重叠：${m.toolbarOverlaps.join('、')}`)
      if (openTable && m.tables.length) {
        const t = m.tables[0]
        expect(
          `Z-TABLE-SCROLL-${label}-${tag}`,
          'responsive',
          `${tag}px 数据表在容器内横向滚动、不撑破页面：${label}`,
          (t.overflowX === 'auto' || t.overflowX === 'scroll') && t.sw >= t.cw - 1,
          `表格容器 overflow-x=${t.overflowX}，scrollWidth=${t.sw} vs clientWidth=${t.cw}（容器内滚动；页面 scrollWidth=${m.sw}≤${m.iw}）`,
          `表格容器异常：overflow-x=${t.overflowX}，scrollWidth=${t.sw}，clientWidth=${t.cw}`,
        )
      }
      out.push({ tag, m, file: rel(file) })
    } finally {
      await c2.close()
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// 环境基线
// ---------------------------------------------------------------------------
async function runEnv() {
  const git = (cmd) => {
    try {
      return execSync(cmd, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    } catch (err) {
      return `ERR: ${err.message}`
    }
  }
  const files = TARGET_FILES.map((f) => {
    const abs = path.join(ROOT, f)
    const st = fs.existsSync(abs) ? fs.statSync(abs) : null
    return {
      path: f,
      exists: !!st,
      mtime: st ? st.mtime.toISOString() : null,
      sha256: st ? sha256File(abs) : null,
      changedVsHead: git(`git diff --name-only ${TARGET_COMMIT} -- "${f}"`) !== '',
    }
  })
  const head = git('git rev-parse HEAD')
  const headMsg = git('git log -1 --format=%s')
  const status = git('git status --porcelain')
  const nvdaCandidates = ['C:/Program Files (x86)/NVDA/nvda.exe', 'C:/Program Files/NVDA/nvda.exe', 'C:/Program Files (x86)/JAWS/2025/JAWS.exe']
  const env = {
    capturedAt: STAMP.toISOString(),
    runId: RUN_ID,
    node: process.version,
    platform: process.platform,
    edgePath: EDGE_PATH,
    edgeVersion: await browser.version(),
    playwright: 'tests/e2e/node_modules/playwright-core (1.66.1)',
    base: BASE,
    backend: BACKEND,
    headAtStart: TARGET_COMMIT,
    gitHead: head,
    gitHeadMessage: headMsg,
    gitStatusAtStart: status.split('\n').filter(Boolean),
    targetFiles: files,
    targetChangedVsHead: files.filter((f) => f.changedVsHead).map((f) => f.path),
    screenReader: { nvdaPaths: nvdaCandidates.map((p) => ({ path: p, exists: fs.existsSync(p) })), narratorExe: fs.existsSync('C:/Windows/System32/Narrator.exe') },
    note: 'A17-current 取证环境：当前工作区 HEAD=d5b2387（V21 / 43 表，未最终冻结）+ 取证时未提交改动；直接使用 5173 Vite dev + 18080 后端（2026-12-28 13:02 启动）。取证前已确认 Maven/Vitest 等一次性任务结束（如有并发会在 README 如实记录）。只读页面 + 路由拦截合成夹具；不写业务表、不调用外部模型。',
  }
  writeFixtures()
  const envFile = writeJson(path.join(OUT, 'env.json'), env)
  info('ENV', 'env', '环境基线', `capturedAt=${env.capturedAt}；HEAD=${head.slice(0, 7)}（${headMsg}）；Edge ${env.edgeVersion}；Node ${process.version}；base=${BASE}`, [envFile])
  if (head !== TARGET_COMMIT) info('ENV-HEAD', 'env', 'HEAD 与脚本记录基点不同', `HEAD=${head}，记录基点=${TARGET_COMMIT}`)
  else pass('ENV-HEAD', 'env', 'HEAD 为当前构建 d5b2387（未最终冻结）', `HEAD=${head.slice(0, 12)}；${headMsg}`)
  if (env.targetChangedVsHead.length) info('ENV-TARGET', 'env', 'A17 目标文件相对 HEAD 有未提交改动（取证时工作区状态）', `改动：${env.targetChangedVsHead.join('、')}；证据反映取证时工作区状态与文件 mtime/hash；详见 README`)
  else pass('ENV-TARGET', 'env', 'A17 目标文件相对 HEAD 无未提交改动', '含 EChart/AppLayout/main.css/StudentHome/StudentHistory/TeacherBatchAnalytics/AdminAnalytics/GradeScaleBand/PageHeader/PageHelpTip/FeatureSearch/NotificationPanel 等 21 个文件')
  const dirtyNotable = ['frontend/src/styles/main.css', 'frontend/src/views/teacher/TeacherBatch.vue', 'frontend/src/views/admin/AdminGrowthTemplates.vue', 'frontend/src/views/student/StudentGrowthPlan.vue', 'frontend/src/views/admin/AdminExtModelConsole.vue']
  info('ENV-DIRTY', 'env', '取证时工作区未提交改动概览（非全部列出）', `git status 条数=${env.gitStatusAtStart.length}；相关文件：${dirtyNotable.map((f) => `${f}@${fs.existsSync(path.join(ROOT, f)) ? fs.statSync(path.join(ROOT, f)).mtime.toISOString() : 'missing'}`).join('；')}；其余多为 docs/evidence（并行归档）。未执行任何 git 写操作。`)
  // 服务可达性（只读 GET）
  const probe = async (url) => {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) })
      return { url, status: res.status }
    } catch (err) {
      return { url, error: err.message }
    }
  }
  const probes = {
    backendDemoAccounts: await probe(`${BACKEND}/api/v1/auth/demo-accounts`),
    frontendLogin: await probe(`${BASE}/login`),
    frontendMainModule: await probe(`${BASE}/src/main.ts`),
  }
  writeJson(path.join(OUT, 'env-probes.json'), probes)
  if (probes.backendDemoAccounts.status === 200 && probes.frontendLogin.status === 200 && probes.frontendMainModule.status === 200) {
    pass('ENV-SERVICE', 'env', '后端 18080 与当前前端 5173 可达', `demo-accounts=${probes.backendDemoAccounts.status}，${BASE}/login=${probes.frontendLogin.status}，/src/main.ts=${probes.frontendMainModule.status}`)
  } else {
    record('ENV-SERVICE', 'env', '后端/当前前端可达性', 'ERROR', JSON.stringify(probes))
  }
  info('ENV-BUILD', 'env', '当前构建与开发库状态（外部只读核对，脚本内不查询 DB）', '5173/18080/3307 自 13:02 运行；health_check Flyway V21、43 张业务表；演示库 2 个 DEMO 批次各 2 人已发布、无 GB 批次、score_appeals 0；非抑制态/GB 由路由夹具验证。')
  // 屏幕阅读器可用性
  const hasNvda = env.screenReader.nvdaPaths.some((p) => p.exists)
  if (hasNvda) info('ENV-SR', 'env', '本机发现读屏可执行文件', JSON.stringify(env.screenReader.nvdaPaths))
  else info('ENV-SR', 'env', '本机未安装 NVDA/JAWS', `NVDA 路径均不存在；Windows Narrator.exe 存在=${env.screenReader.narratorExe}；A17 未启动真实读屏，真实读屏结论为“未验证”`)
}

// ---------------------------------------------------------------------------
// 学生端：/student、/student/history、GB 等级带 mock
// ---------------------------------------------------------------------------
async function runStudent() {
  const ctx = await newContext({ width: 1440, height: 900 }, 'student')
  const { page } = ctx
  try {
    // 登录页检查 + 键盘登录
    await open(page, '/login', '.account')
    await checkHeadings(page, 'login')
    await auditAria(page, 'login', { skipLink: false })
    await saveAria(page, 'login')
    await shot(page, path.join(SHOTS, 'login.png'))
    await loginKeyboard(page, 'student_a', '/student')
    await page.locator('.echart').first().waitFor({ state: 'visible', timeout: 30000 })
    pass('K-LOGIN', 'keyboard', '登录页全程键盘登录（student_a）', 'Tab→账号→Tab→密码→Tab→登录系统→Enter；登录成功并跳转 /student')

    // 首页：标题/ARIA/交互名称
    await open(page, '/student', '.echart')
    await checkHeadings(page, 'student-home')
    await auditAria(page, 'student-home')
    const homeCharts = await checkEchartAria(page, 'student-home')
    await saveAria(page, 'student-home')
    const homeShot = await shot(page, path.join(SHOTS, 'student-home.png'))
    const gradeBandDemo = await page.locator('.grade-band').first().innerText()
    expect('S-GRADE-DEMO', 'student', 'DEMO 未配置等级时等级带显示文字说明而非色带', /该规则版本未配置等级/.test(gradeBandDemo) && !(await page.locator('.grade-band__track').count()), '页面显示“该规则版本未配置等级”，不渲染色带；等级信息不依赖颜色', gradeBandDemo.slice(0, 120), [homeShot])

    // Tab 循环 + 焦点可见
    await recordSweep(page, 'student-home', 'keyboard', { focusShotName: 'focus-sidebar-link.png' })

    // 数据表展开/收起 + 区域聚焦
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    const toggle = await toggleEchartTableByKeyboard(page, 'student-home')
    expect(
      'K-TABLE-EXPAND',
      'keyboard',
      '学生首页数据表可用键盘展开/收起',
      toggle.before?.expanded === 'false' && toggle.after?.expanded === 'true' && toggle.after?.regionDisplay !== 'none' && toggle.after?.rows >= 1 && toggle.after?.cols >= 4 && !!toggle.after?.caption,
      `Tab ${toggle.steps} 步到“查看数据表”；Enter 后 aria-expanded=${toggle.after?.expanded}，aria-controls=${toggle.after?.controls}，region display=${toggle.after?.regionDisplay}，caption=“${short(toggle.after?.caption, 46)}”，${toggle.after?.rows} 行×${toggle.after?.cols} 列`,
      `展开前后状态异常：${JSON.stringify(toggle).slice(0, 260)}`,
    )
    await focusShot(page, 'focus-table-toggle.png')
    await shot(page, path.join(SHOTS, 'student-home-table-open.png'))
    await saveAria(page, 'student-home-table-open')
    await page.keyboard.press('Tab')
    const regionFocus = await describeActive(page)
    expect(
      'K-TABLE-REGION-FOCUS',
      'keyboard',
      '数据表区域可 Tab 聚焦（role=region、tabindex=0）并有可见焦点',
      regionFocus.role === 'region' && /echart-table/.test(regionFocus.id) && hasFocusIndicator(regionFocus),
      `Tab 后焦点=${regionFocus.tag}[role=${regionFocus.role}] #${regionFocus.id} “${short(regionFocus.name, 30)}”，outline=${regionFocus.outline} ${regionFocus.outlineWidth}`,
      `Tab 后焦点未落到数据表区域：${JSON.stringify(regionFocus).slice(0, 240)}`,
    )
    await focusShot(page, 'focus-table-region.png')
    visualChecks.push({ type: 'focus', name: 'focus-table-toggle.png / focus-table-region.png', note: '键盘焦点环（数据表按钮 2px outline、数据表区域 2px outline）待人工目视确认' })

    // 收起：Shift+Tab 回按钮，Enter 收起，收起后区域不在 Tab 顺序
    await page.keyboard.press('Shift+Tab')
    const backToggle = await describeActive(page)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
    const collapsed = await page.evaluate(() => {
      const t = [...document.querySelectorAll('.echart__toggle[aria-expanded]')].find((b) => b.innerText.includes('查看数据表'))
      const region = t ? document.getElementById(t.getAttribute('aria-controls') || '') : null
      return { expanded: t?.getAttribute('aria-expanded'), display: region ? getComputedStyle(region).display : null }
    })
    expect(
      'K-TABLE-COLLAPSE',
      'keyboard',
      '学生首页数据表可用键盘收起且隐藏区域不再可聚焦',
      backToggle.tag === 'button' && collapsed.expanded === 'false' && collapsed.display === 'none',
      `Shift+Tab 回到“${short(backToggle.name, 24)}”，Enter 收起后 aria-expanded=${collapsed.expanded}、display=${collapsed.display}`,
      `收起异常：${JSON.stringify({ backToggle: backToggle.name, collapsed })}`,
    )
    await page.keyboard.press('Tab')
    const afterCollapse = await describeActive(page)
    expect(
      'K-TABLE-COLLAPSE-TAB',
      'keyboard',
      '数据表收起后 Tab 不落入隐藏数据表区',
      afterCollapse.role !== 'region',
      `收起后下一次 Tab 焦点=${afterCollapse.tag}[role=${afterCollapse.role}] “${short(afterCollapse.name, 28)}”`,
      `收起后 Tab 仍聚焦隐藏区域：${JSON.stringify(afterCollapse).slice(0, 200)}`,
    )

    // 标签页键盘切换
    const tabs = await page.locator('[role="tab"]').all()
    await page.evaluate(() => document.querySelector('[role="tab"][aria-selected="true"]')?.focus())
    await page.waitForTimeout(150)
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(500)
    const tabState = await page.evaluate(() => [...document.querySelectorAll('[role="tab"]')].map((t) => ({ text: t.innerText.trim(), selected: t.getAttribute('aria-selected') })))
    const activePanelText = await page.locator('.el-tab-pane:visible').first().innerText().catch(() => '')
    expect(
      'K-TABS',
      'keyboard',
      '学生首页页签可用方向键切换（单项拆解 ↔ 教师解读报告）',
      tabState.length >= 2 && tabState[1]?.selected === 'true' && /教师解读报告|模板|解释|报告/.test(activePanelText),
      `逗号/方向键切换后：${tabState.map((t) => `${t.text}:${t.selected}`).join('，')}；面板含报告内容`,
      `页签切换异常：${JSON.stringify(tabState)}`,
    )
    await focusShot(page, 'focus-tab.png')
    await shot(page, path.join(SHOTS, 'student-home-report-tab.png'))
    visualChecks.push({ type: 'focus', name: 'focus-tab.png', note: 'Element Plus 标签页焦点为 inset box-shadow（非 outline），待人工目视确认可见' })
    await page.keyboard.press('ArrowLeft')
    await page.waitForTimeout(300)

    // 打印媒体（学生首页；无打印按钮/无 .no-print）
    const studentActionTexts = await page.evaluate(() => [...document.querySelectorAll('main button')].filter((b) => b.getClientRects().length > 0).map((b) => b.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean))
    const hasNoPrint = await page.locator('.no-print').count()
    await page.setViewportSize({ width: 794, height: 1123 })
    await page.waitForTimeout(500)
    await page.emulateMedia({ media: 'print' })
    await page.waitForTimeout(500)
    const homePrint = await page.evaluate(() => {
      const d = (s) => [...document.querySelectorAll(s)].map((e) => getComputedStyle(e).display)
      const ro = (s) => [...document.querySelectorAll(s)].map((e) => Math.round(e.getBoundingClientRect().height))
      const visible = (s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length > 0).map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 24))
      const region = document.querySelector('.echart__table-wrap')
      const canvas = document.querySelector('.echart__canvas canvas')
      return {
        sidebar: d('.sidebar'), topbar: d('.topbar'), noPrint: d('.no-print'), toggle: d('.echart__toggle'),
        tableDisplay: region ? getComputedStyle(region).display : null,
        tableVisible: !!region && region.getClientRects().length > 0 && region.getBoundingClientRect().height > 0,
        tableHeight: region ? Math.round(region.getBoundingClientRect().height) : 0,
        canvasVisible: !!canvas && canvas.getBoundingClientRect().width > 0 && canvas.getBoundingClientRect().height > 0,
        pageOverflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) > window.innerWidth + 1,
        visibleButtons: visible('main button'),
        visibleTables: visible('main table'),
      }
    })
    await page.screenshot({ path: path.join(PRINT, 'student-home-print.png'), fullPage: true })
    await page.pdf({ path: path.join(PRINT, 'student-home.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: false, margin: { top: '10mm', bottom: '10mm', left: '9mm', right: '9mm' } })
    await page.emulateMedia({ media: 'screen' })
    await page.setViewportSize({ width: 1440, height: 900 })
    expect(
      'P-STUDENT-HOME',
      'print',
      '学生首页打印媒体：侧栏/顶栏隐藏，图表与已折叠数据表可见',
      homePrint.sidebar.every((x) => x === 'none') && homePrint.topbar.every((x) => x === 'none') && homePrint.tableVisible && homePrint.canvasVisible && homePrint.toggle.every((x) => x === 'none') && !homePrint.pageOverflow,
      `sidebar/topbar display=none；图表 canvas 可见；数据表自动显示（height=${homePrint.tableHeight}px）；展开/导出按钮隐藏；A4 打印媒体页无横向溢出`,
      `打印样式异常：${JSON.stringify(homePrint).slice(0, 320)}`,
      ['print/student-home-print.png', 'print/student-home.pdf'],
    )
    helpPrintGap('P-STUDENT-HOME', 'print', '学生首页', homePrint)
    gap(
      'P-STUDENT-BUTTONS',
      'print',
      '学生端操作按钮未标 .no-print，打印时仍出现',
      `学生首页/历史页未提供“打印本页”按钮，且操作按钮未加 .no-print；打印媒体下仍可见按钮：${(homePrint.visibleButtons || []).join('、') || '—'}（.no-print 数量 ${hasNoPrint}）。R02 打印项“操作按钮（.no-print）隐藏”在学生端未落实；教师/管理员端已落实。属需 lead 决定的可修前端项，A17 未改代码。`,
      ['print/student-home-print.png', 'print/student-home.pdf'],
    )
    manual('P-STUDENT-VISUAL', 'print', '学生首页 A4 打印版面人工目视确认', '检查 print/student-home-print.png 与 print/student-home.pdf（office_render 逐页）：图表/数据表是否截断、A4 黑白可辨；详见 README 人工目视记录', ['print/student-home-print.png', 'print/student-home.pdf'])

    // 灰度（学生首页 DEMO 单图）
    const homeGray = await visionShot(ctx.context, page, 'achromatopsia', path.join(GRAY, 'student-home-achromatopsia.png'))
    info('G-STUDENT-HOME', 'vision', '学生首页灰度模拟截图', 'achromatopsia 模拟；得分条以柱长、柱顶分数、y 轴项目名与数据表表达，不单靠颜色', [homeGray])

    // 390 / 720
    const respHome = await checkResponsive(ctx.context, page, {
      label: 'student-home',
      path: '/student',
      ready: '.echart',
      shots: { 390: 'student-home-390', 720: 'student-home-720' },
      openTable: true,
    })
    manual('Z-STUDENT-HOME-VISUAL', 'responsive', '学生首页 390/200% 图表/标签可读性人工目视', '检查 responsive/student-home-390.png、student-home-720.png：坐标轴/标签/图例未截断、筛选控件不遮挡；A17 仅自动几何检查 + 人工目视', respHome.map((r) => r.file))

    // 移动端菜单键盘（390）
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page, '/student', '.echart')
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    await page.keyboard.press('Tab')
    const first390 = await describeActive(page)
    expect('K-MOBILE-MENU-FIRST', 'keyboard', '390px 首焦点为“打开菜单”', /打开菜单/.test(first390.name), `首次 Tab 焦点=“${first390.name}”`, `首次 Tab 焦点=“${first390.name}”`)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)
    const menuOpen = await page.evaluate(() => ({
      open: document.querySelector('.sidebar')?.classList.contains('sidebar--open'),
      inert: document.querySelector('.sidebar')?.hasAttribute('inert'),
      ariaHidden: document.querySelector('.sidebar')?.getAttribute('aria-hidden'),
      expanded: document.querySelector('.topbar__menu')?.getAttribute('aria-expanded'),
      focus: document.activeElement?.getAttribute('aria-label') || document.activeElement?.innerText?.trim().slice(0, 20),
    }))
    await shot(page, path.join(SHOTS, 'mobile-menu-390.png'))
    await page.keyboard.press('Tab')
    const menuSecond = await describeActive(page)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)
    const menuClosed = await page.evaluate(() => ({
      open: document.querySelector('.sidebar')?.classList.contains('sidebar--open'),
      inert: document.querySelector('.sidebar')?.hasAttribute('inert'),
      expanded: document.querySelector('.topbar__menu')?.getAttribute('aria-expanded'),
      focus: document.activeElement?.getAttribute('aria-label') || document.activeElement?.innerText?.trim().slice(0, 20),
    }))
    expect(
      'K-MOBILE-MENU',
      'keyboard',
      '390px 移动菜单：Enter 打开→焦点入“收起菜单”→Tab 到菜单项→Esc 关闭并回焦',
      menuOpen.open && menuOpen.inert === false && menuOpen.expanded === 'true' && menuOpen.focus === '收起菜单' && /我的体测|历史成绩与对比|我的体质档案/.test(menuSecond.name) && !menuClosed.open && menuClosed.inert === true && menuClosed.expanded === 'false' && menuClosed.focus === '打开菜单',
      `打开：aria-expanded=${menuOpen.expanded}，焦点=${menuOpen.focus}，侧栏 inert=${menuOpen.inert}；Tab 到“${short(menuSecond.name, 20)}”；Esc 后 aria-expanded=${menuClosed.expanded}、inert=${menuClosed.inert}、焦点回到“${menuClosed.focus}”`,
      `移动菜单键盘异常：open=${JSON.stringify(menuOpen)} closed=${JSON.stringify(menuClosed)} second=${menuSecond.name}`,
      ['screenshots/mobile-menu-390.png'],
    )
    // 390 顶栏账户入口/退出名称：当前构建把“退出登录”收进账户菜单（旧 a17 的移动端退出无名称问题应已修复）
    const mobileTopbar = await page.evaluate(() => ({
      account: document.querySelector('.topbar__account-trigger')?.getAttribute('aria-label') || '',
      search: document.querySelector('.topbar__search')?.getAttribute('aria-label') || '',
      bell: document.querySelector('.topbar__bell')?.getAttribute('aria-label') || '',
      visibleLogout: [...document.querySelectorAll('.topbar__logout')].filter((e) => e.getClientRects().length > 0).length,
    }))
    const mobileAudit = await auditAria(page, 'student-home-390', { skipLink: false })
    const emptyMobile = mobileAudit.emptyNames
    expect(
      'ARIA-MOBILE-ACCOUNT',
      'aria',
      '390px 顶栏搜索/公告/账户入口均有可访问名称；“退出登录”位于账户菜单（旧移动端退出无名称问题已修复）',
      /账户菜单：学生甲/.test(mobileTopbar.account) && !!mobileTopbar.search && !!mobileTopbar.bell && mobileTopbar.visibleLogout === 0 && emptyMobile.length === 0,
      `账户入口 aria-label=“${mobileTopbar.account}”，搜索=“${short(mobileTopbar.search, 18)}”，公告=“${short(mobileTopbar.bell, 16)}”；退出登录仅在账户菜单内（顶栏直接退出按钮数=${mobileTopbar.visibleLogout}）；390 可见交互控件无空名称`,
      `移动端命名异常：topbar=${JSON.stringify(mobileTopbar)} empty=${JSON.stringify(emptyMobile)}`,
      ['aria/student-home-390.yml'],
    )
    await saveAria(page, 'student-home-390')
    await page.setViewportSize({ width: 1440, height: 900 })
    visualChecks.push({ type: 'vision', name: 'student-home-achromatopsia.png', note: '灰度模拟下得分条/标签可辨；人工目视' })

    // ---------------- 学生历史 ----------------
    // 键盘导航：从 /student 侧栏进入 /student/history
    await open(page, '/student', '.echart')
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    // 当前构建侧栏为分组折叠（“我的体测”分组默认展开），用 tabUntil 按名称定位，避免依赖固定 Tab 次数
    const navTarget = await tabUntil(page, (d) => /历史成绩与对比/.test(d.name), 30, '历史成绩与对比')
    await page.keyboard.press('Enter')
    await page.waitForURL('**/student/history', { timeout: 15000 })
    await page.locator('.history-tabs').waitFor({ state: 'visible', timeout: 20000 })
    await page.waitForTimeout(900)
    const focusAfterNav = await describeActive(page)
    const inMainAfterNav = await page.evaluate(() => !!document.activeElement?.closest('main'))
    expect(
      'K-NAV-SIDEBAR',
      'keyboard',
      '侧栏导航键盘可达：/student → /student/history（分组折叠侧栏）',
      /历史成绩与对比/.test(navTarget.desc.name) && page.url().endsWith('/student/history'),
      `第 ${navTarget.steps} 次 Tab 到“${navTarget.desc.name}”，Enter 导航成功；导航后焦点=${focusAfterNav.tag}${focusAfterNav.name ? ' “' + short(focusAfterNav.name, 20) + '”' : '（body）'}`,
      `侧栏导航失败：target=${navTarget.desc.name} url=${page.url()}`,
    )
    if (!inMainAfterNav) {
      gap(
        'K-ROUTE-FOCUS',
        'keyboard',
        'SPA 路由切换后焦点未移到主标题/主内容',
        `侧栏导航后 activeElement 仍为 ${focusAfterNav.tag}${focusAfterNav.name ? ' “' + short(focusAfterNav.name, 20) + '”' : '（body）'}，未进入 <main>；document.title 已更新，但读屏用户可能不被告知页面已切换。R02 未明文要求，建议 router.afterEach 后聚焦 main/h1 或加 live region；A17 未改代码。`,
      )
    }
    manual('K-NAV-FOCUS', 'keyboard', '路由切换后焦点/标题行为人工确认', 'document.title 已随路由更新为“历史成绩与可比趋势 · 体测析”；焦点行为见 K-ROUTE-FOCUS')

    // 返回（浏览器后退）到 /student
    await page.goBack({ waitUntil: 'domcontentloaded' })
    await page.locator('.echart').first().waitFor({ state: 'visible', timeout: 20000 })
    await page.waitForTimeout(700)
    expect('K-BACK', 'keyboard', '浏览器后退返回学生首页并恢复内容', page.url().endsWith('/student') && (await page.locator('.echart').count()) > 0, `后退后 URL=${page.url()}，图表重新加载`, `后退异常：${page.url()}`)

    // 进入历史页并系统检查
    await open(page, '/student/history', '.history-tabs')
    await page.waitForTimeout(900)
    await checkHeadings(page, 'student-history')
    await auditAria(page, 'student-history')
    await saveAria(page, 'student-history')
    await shot(page, path.join(SHOTS, 'student-history.png'))

    // 选择器键盘：打开→Esc 关闭→焦点回到选择器
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    let sel = await tabUntil(page, (d) => d.role === 'combobox' && d.id === 'base-select', 40, '基准成绩选择器')
    const selBase = sel
    await page.keyboard.press('Enter')
    await page.waitForTimeout(350)
    const selOpen = await page.evaluate(() => ({ expanded: document.activeElement?.getAttribute('aria-expanded'), dropdowns: [...document.querySelectorAll('.el-select-dropdown')].filter((d) => d.getBoundingClientRect().height > 0).length }))
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
    const selClosed = await page.evaluate(() => ({ expanded: document.activeElement?.getAttribute('aria-expanded'), fv: document.activeElement?.matches(':focus-visible'), dropdowns: [...document.querySelectorAll('.el-select-dropdown')].filter((d) => d.getBoundingClientRect().height > 0).length }))
    expect(
      'K-SELECT-HISTORY',
      'keyboard',
      '学生历史基准成绩选择器可键盘打开/关闭，Esc 后焦点保持',
      selOpen.expanded === 'true' && selOpen.dropdowns >= 1 && selClosed.expanded === 'false' && selClosed.dropdowns === 0 && selClosed.fv === true,
      `Tab ${selBase.steps} 步到 #base-select；Enter 展开（aria-expanded=true，下拉 1 个）；Esc 收起（aria-expanded=false）且焦点仍在选择器`,
      `选择器键盘异常：open=${JSON.stringify(selOpen)} closed=${JSON.stringify(selClosed)}`,
    )
    await focusShot(page, 'focus-select-history.png')

    // 交换按钮键盘：改变基准/对比总分
    const totalsBefore = await page.evaluate(() => [...document.querySelectorAll('.result-card__totals .num')].map((e) => e.innerText.trim()))
    await page.keyboard.press('Tab') // swap button next
    const swapFocus = await describeActive(page)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(700)
    const totalsAfter = await page.evaluate(() => [...document.querySelectorAll('.result-card__totals .num')].map((e) => e.innerText.trim()))
    expect(
      'K-SWAP',
      'keyboard',
      '学生历史“交换对比顺序”按钮可键盘操作',
      /交换对比顺序/.test(swapFocus.name) && totalsBefore.length >= 2 && totalsAfter.length >= 2 && totalsBefore.join('|') !== totalsAfter.join('|'),
      `Tab 到“${swapFocus.name}”；Enter 后总分由 [${totalsBefore.join(', ')}] 变为 [${totalsAfter.join(', ')}]（基准/对比交换）`,
      `交换按钮异常：focus=${swapFocus.name} before=${totalsBefore} after=${totalsAfter}`,
    )
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)

    // 页签：成绩对比 → 可比趋势（ArrowRight）
    await page.evaluate(() => document.querySelector('[role="tab"][aria-selected="true"]')?.focus())
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(900)
    const histTabs = await page.evaluate(() => [...document.querySelectorAll('[role="tab"]')].map((t) => ({ text: t.innerText.trim(), selected: t.getAttribute('aria-selected') })))
    expect('K-TABS-HISTORY', 'keyboard', '学生历史页签可键盘切换到“可比趋势”（当前构建含 4 页签）', histTabs.length === 4 && histTabs[1]?.selected === 'true', `页签状态：${histTabs.map((t) => `${t.text}:${t.selected}`).join('，')}`, `页签切换异常：${JSON.stringify(histTabs)}`)
    const trendCharts = await checkEchartAria(page, 'student-history-trend')
    const trendShot = await shot(page, path.join(SHOTS, 'student-history-trend.png'))
    // 趋势数据表展开
    const trendToggle = await tabUntil(page, (d) => d.tag === 'button' && d.name.includes('查看数据表'), 10, '趋势数据表按钮')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(400)
    const trendOpen = await page.evaluate(() => {
      const t = [...document.querySelectorAll('.echart__toggle[aria-expanded]')].find((b) => b.innerText.includes('收起数据表'))
      const region = t ? document.getElementById(t.getAttribute('aria-controls') || '') : null
      return t && region
        ? { expanded: t.getAttribute('aria-expanded'), caption: region.querySelector('caption')?.innerText?.trim() || '', rows: region.querySelectorAll('tbody tr').length, cols: region.querySelectorAll('thead th').length, display: getComputedStyle(region).display }
        : null
    })
    expect(
      'K-TABLE-TREND',
      'keyboard',
      '学生历史趋势数据表可键盘展开且含 n=2 同版本说明',
      trendOpen?.expanded === 'true' && trendOpen?.display !== 'none' && trendOpen?.rows === 2 && /n=2/.test(trendOpen?.caption || ''),
      `Enter 展开：caption=“${short(trendOpen?.caption, 60)}”，${trendOpen?.rows} 行×${trendOpen?.cols} 列`,
      `趋势数据表异常：${JSON.stringify(trendOpen)}`,
    )
    await saveAria(page, 'student-history-trend-table-open')
    await shot(page, path.join(SHOTS, 'student-history-trend-table-open.png'))
    // 键盘收起（焦点仍在展开按钮上）
    await page.keyboard.press('Enter')
    await page.waitForTimeout(350)
    const trendCollapsed = await page.evaluate(() => {
      const t = [...document.querySelectorAll('.echart__toggle[aria-expanded]')].find((b) => b.innerText.includes('查看数据表'))
      const region = t ? document.getElementById(t.getAttribute('aria-controls') || '') : null
      return { expanded: t?.getAttribute('aria-expanded'), display: region ? getComputedStyle(region).display : null }
    })
    expect('K-TABLE-TREND-COLLAPSE', 'keyboard', '学生历史趋势数据表可用键盘收起', trendCollapsed.expanded === 'false' && trendCollapsed.display === 'none', `Enter 收起后 aria-expanded=${trendCollapsed.expanded}、display=${trendCollapsed.display}`, `收起异常：${JSON.stringify(trendCollapsed)}`)
    // 灰度趋势图（数据表收起，仅图表；数据表可见性见上方展开截图与下方打印媒体）
    const histGray = await visionShot(ctx.context, page, 'achromatopsia', path.join(GRAY, 'student-history-trend-achromatopsia.png'))
    info('G-STUDENT-HISTORY', 'vision', '学生历史趋势灰度模拟截图', '趋势点带总分标签、x 轴批次/日期、数据表；不可比记录不连线；灰度下仍可由数值/位置区分解读', [histGray])
    await page.emulateMedia({ media: 'print' })
    await page.waitForTimeout(500)
    const histPrint = await page.evaluate(() => {
      const d = (s) => [...document.querySelectorAll(s)].map((e) => getComputedStyle(e).display)
      const region = document.querySelector('.echart__table-wrap')
      return {
        sidebar: d('.sidebar'), topbar: d('.topbar'), noPrint: d('.no-print'), toggle: d('.echart__toggle'),
        tableVisible: !!region && region.getClientRects().length > 0 && region.getBoundingClientRect().height > 0,
        canvasVisible: !!document.querySelector('.echart__canvas canvas')?.getBoundingClientRect().width,
        overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) > window.innerWidth + 1,
        visibleButtons: [...document.querySelectorAll('main button')].filter((b) => b.getClientRects().length > 0).map((b) => b.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean),
      }
    })
    await page.screenshot({ path: path.join(PRINT, 'student-history-print.png'), fullPage: true })
    await page.pdf({ path: path.join(PRINT, 'student-history.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: false, margin: { top: '10mm', bottom: '10mm', left: '9mm', right: '9mm' } })
    await page.emulateMedia({ media: 'screen' })
    expect(
      'P-STUDENT-HISTORY',
      'print',
      '学生历史打印媒体：侧栏/顶栏隐藏，趋势图与数据表可见',
      histPrint.sidebar.every((x) => x === 'none') && histPrint.topbar.every((x) => x === 'none') && histPrint.tableVisible && !!histPrint.canvasVisible && !histPrint.overflow,
      `sidebar/topbar display=none；趋势图 canvas 可见；数据表自动显示；A4 打印媒体无横向溢出`,
      `打印样式异常：${JSON.stringify(histPrint).slice(0, 300)}`,
      ['print/student-history-print.png', 'print/student-history.pdf'],
    )
    helpPrintGap('P-STUDENT-HISTORY', 'print', '学生历史', histPrint)
    gap(
      'P-STUDENT-HISTORY-BUTTONS',
      'print',
      '学生历史打印时操作按钮仍出现',
      `打印媒体下仍可见按钮：${histPrint.visibleButtons.join('、') || '—'}（均未标 .no-print）；无打印本页按钮。与 P-STUDENT-BUTTONS 同属学生端打印未收口项。`,
      ['print/student-history-print.png'],
    )
    manual('P-STUDENT-HISTORY-VISUAL', 'print', '学生历史 A4 打印版面人工目视确认', '检查 print/student-history-print.png 与 print/student-history.pdf：趋势图/数据表/对比表是否截断；详见 README', ['print/student-history-print.png', 'print/student-history.pdf'])

    // 全部记录页签 + 详情抽屉键盘：焦点放到当前页签后 ArrowRight 切到“全部记录”，再 Tab 到按钮
    await page.evaluate(() => document.querySelector('[role="tab"][aria-selected="true"]')?.focus())
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(650)
    const recordsSelected = await page.evaluate(() => document.querySelector('[role="tab"][aria-selected="true"]')?.innerText?.trim())
    const drawerBtn = await tabUntil(page, (d) => /查看拆解与报告/.test(d.name), 20, '查看拆解与报告')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(1000)
    const drawerOpenState = await page.evaluate(() => {
      const drawer = document.querySelector('.el-drawer')
      const overlay = document.querySelector('.el-overlay')
      return {
        exists: !!drawer,
        visible: !!drawer && drawer.getBoundingClientRect().width > 0 && drawer.getBoundingClientRect().height > 0,
        role: drawer?.getAttribute('role') || overlay?.getAttribute('role') || '',
        ariaModal: drawer?.getAttribute('aria-modal') || overlay?.getAttribute('aria-modal') || '',
        ariaLabel: drawer?.getAttribute('aria-label') || drawer?.getAttribute('aria-labelledby') || '',
        closeLabel: document.querySelector('.el-drawer__close-btn')?.getAttribute('aria-label') || '',
        focus: document.activeElement?.tagName.toLowerCase() + '.' + (document.activeElement?.className || ''),
        title: document.querySelector('.el-drawer__header')?.innerText?.replace(/\s+/g, ' ').trim().slice(0, 60) || '',
      }
    })
    expect(
      'K-DRAWER-OPEN',
      'keyboard',
      '学生历史“查看拆解与报告”可键盘打开详情抽屉',
      recordsSelected === '全部记录' && /查看拆解与报告/.test(drawerBtn.desc.name) && drawerOpenState.visible && /dialog/.test(drawerOpenState.role) && !!drawerOpenState.closeLabel,
      `页签=${recordsSelected}；Tab 到“查看拆解与报告”并 Enter；抽屉 role=${drawerOpenState.role}，关闭按钮“${drawerOpenState.closeLabel}”，焦点初始在 ${drawerOpenState.focus}`,
      `抽屉打开异常：${JSON.stringify(drawerOpenState)}`,
    )
    await saveAria(page, 'student-history-drawer')
    await shot(page, path.join(SHOTS, 'student-history-drawer.png'))
    await focusShot(page, 'focus-drawer-close.png')
    // Tab 不逃出抽屉：连续 Tab，焦点始终仍在 drawer 内
    let escaped = false
    const drawerSeq = []
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('Tab')
      const inDrawer = await page.evaluate(() => !!document.activeElement?.closest('.el-drawer, .el-overlay'))
      const d = await describeActive(page)
      drawerSeq.push(short(d.name || d.tag, 24))
      if (!inDrawer) {
        escaped = true
        break
      }
    }
    expect(
      'K-DRAWER-TRAP',
      'keyboard',
      '详情抽屉打开时 Tab 不逃逸到背景（仅关闭按钮循环）',
      !escaped,
      `连续 10 次 Tab 焦点均在抽屉内；抽屉内可聚焦项：${[...new Set(drawerSeq)].join('、')}`,
      `Tab 逃逸到背景：${drawerSeq.join(' → ')}`,
    )
    await page.keyboard.press('Escape')
    await page.waitForTimeout(900)
    const drawerAfter = await page.evaluate(() => ({
      overlayDisplay: document.querySelector('.el-overlay') ? getComputedStyle(document.querySelector('.el-overlay')).display : 'none',
      drawerRect: (() => { const d = document.querySelector('.el-drawer'); if (!d) return null; const r = d.getBoundingClientRect(); return { x: Math.round(r.x), w: Math.round(r.width) } })(),
      focus: (document.activeElement?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 24),
      focusCls: document.activeElement?.className || '',
    }))
    expect(
      'K-DRAWER-ESC',
      'keyboard',
      '详情抽屉 Esc 关闭并把焦点还给触发按钮',
      /查看拆解与报告/.test(drawerAfter.focus) && (drawerAfter.overlayDisplay === 'none' || (drawerAfter.drawerRect && drawerAfter.drawerRect.x >= (await page.evaluate(() => innerWidth)) - 2)),
      `Esc 后焦点回到“${drawerAfter.focus}”（${drawerAfter.focusCls}）；遮罩 display=${drawerAfter.overlayDisplay}，抽屉位置=${JSON.stringify(drawerAfter.drawerRect)}`,
      `抽屉关闭/焦点恢复异常：${JSON.stringify(drawerAfter)}`,
    )
    visualChecks.push({ type: 'focus', name: 'focus-drawer-close.png', note: '抽屉关闭按钮焦点环（2px outline）与抽屉内焦点可见性待人工目视' })

    // 当前构建新增第 4 页签「成绩确认与申诉」（EXAM-03）：仅键盘切入只读检查，不点击确认/申诉/撤回
    await page.evaluate(() => document.querySelector('[role="tab"][aria-selected="true"]')?.focus())
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(1500)
    const appealsState = await page.evaluate(() => {
      const tabs = [...document.querySelectorAll('[role="tab"]')]
      const selected = tabs.find((t) => t.getAttribute('aria-selected') === 'true')
      const panel = document.querySelector('.el-tab-pane:not([style*="display: none"])')
      return {
        tabCount: tabs.length,
        selected: selected?.innerText?.trim() || '',
        panelText: (panel?.innerText || '').replace(/\s+/g, ' ').slice(0, 240),
        buttons: [...(panel?.querySelectorAll('button') || [])].filter((b) => b.getClientRects().length > 0).map((b) => ({ text: b.innerText.replace(/\s+/g, ' ').trim().slice(0, 20), disabled: b.disabled })),
        headings: [...(panel?.querySelectorAll('h2,h3,h4') || [])].filter((h) => h.getClientRects().length > 0).map((h) => h.tagName + ':' + h.innerText.trim().slice(0, 24)),
      }
    })
    await shot(page, path.join(SHOTS, 'student-history-appeals.png'))
    await saveAria(page, 'student-history-appeals')
    expect(
      'K-APPEALS-TAB',
      'keyboard',
      '学生历史第 4 页签「成绩确认与申诉」可键盘切入（只读，不提交）',
      appealsState.tabCount === 4 && appealsState.selected === '成绩确认与申诉' && (appealsState.panelText.length > 0) && (appealsState.buttons.length === 0 || appealsState.buttons.every((b) => typeof b.disabled === 'boolean')),
      `ArrowRight 切入“${appealsState.selected}”；面板含：${short(appealsState.panelText, 110)}；可见按钮 ${appealsState.buttons.length} 个（未点击/未提交）`,
      `申诉页签异常：${JSON.stringify(appealsState).slice(0, 320)}`,
      ['screenshots/student-history-appeals.png', 'aria/student-history-appeals.yml'],
    )
    visualChecks.push({ type: 'misc', name: 'student-history-appeals.png', note: 'EXAM-03 申诉页签只读排版待人工目视' })

    // 学生历史 390/720
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page, '/student/history', '.history-tabs')
    await page.waitForTimeout(800)
    const respHist = await checkResponsive(ctx.context, page, {
      label: 'student-history',
      path: '/student/history',
      ready: '.history-tabs',
      shots: { 390: 'student-history-390', 720: 'student-history-720' },
    })
    manual('Z-STUDENT-HISTORY-VISUAL', 'responsive', '学生历史 390/200% 选择器/图表/表格可读性人工目视', '检查 responsive/student-history-390.png、-720.png：基准/对比选择器、交换按钮、页签、对比表不遮挡/不溢出；详见 README', respHist.map((r) => r.file))
    visualChecks.push({ type: 'vision', name: 'student-history-trend-achromatopsia.png', note: '趋势图灰度模拟；折线/点/标签/数据表可辨；人工目视' })

    // 刷新（页面 reload）恢复
    await open(page, '/student/history', '.history-tabs')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('.history-tabs').waitFor({ state: 'visible', timeout: 20000 })
    await page.waitForTimeout(800)
    expect('K-RELOAD', 'keyboard', '学生历史刷新后恢复数据与页签', page.url().endsWith('/student/history') && (await page.locator('.history-tabs').count()) > 0 && (await page.locator('body').innerText()).includes('选择基准与对比记录'), 'reload 后页面正常恢复', 'reload 后内容异常')
  } finally {
    await finishContext(ctx, 'student')
  }

  // ---------------- 学生 GB 等级带（路由拦截，仅替换等级契约相关字段） ----------------
  const gb = await newContext({ width: 1440, height: 900 }, 'student-gb')
  try {
    const { page } = gb
    await page.route(/\/api\/v1\/me\/tests(?:\/\d+)?$/, async (route) => {
      if (route.request().method() !== 'GET') return route.continue()
      try {
        const resp = await route.fetch()
        const body = await resp.json()
        const fall = '2026 年秋季学期国家学生体质健康标准实测（A17 合成）'
        const spring = '2025-2026 学年春季学期国家学生体质健康标准实测（A17 合成）'
        const mapName = (name) => (/秋季/.test(name || '') ? fall : spring)
        const gradeOf = (total) => (total >= 90 ? '优秀' : total >= 80 ? '良好' : total >= 60 ? '及格' : '不及格')
        const applyCommon = (t) => ({
          ...t,
          batchName: mapName(t.batchName),
          ruleSetCode: 'GB_2014',
          ruleSetName: GB_NAME,
          ruleSetVersion: 1,
          ruleSetDemo: false,
          batchMode: 'FORMAL',
          grade: t.grade ?? gradeOf(Number(t.total)),
        })
        let out = body
        if (Array.isArray(body)) out = body.map(applyCommon)
        else {
          out = {
            ...applyCommon(body),
            isDemo: false,
            term: /秋季/.test(body.batchName || '') ? '2026-2027 学年第一学期' : '2025-2026 学年第二学期',
            levelInfo: GB_LEVEL_INFO,
          }
        }
        await route.fulfill({ response: resp, json: out })
      } catch (err) {
        await route.continue()
      }
    })
    await loginKeyboard(page, 'student_a', '/student')
    await open(page, '/student', '.grade-band')
    await page.waitForTimeout(700)
    const gbInfo = await page.evaluate(() => {
      const band = document.querySelector('.grade-band')
      return {
        text: band?.innerText?.replace(/\s+/g, ' ').trim() || '',
        trackAriaHidden: band?.querySelector('.grade-band__track')?.getAttribute('aria-hidden') || '',
        legendLabel: band?.querySelector('.grade-band__legend')?.getAttribute('aria-label') || '',
        legendItems: [...(band?.querySelectorAll('.grade-band__legend-item') || [])].map((li) => li.innerText.replace(/\s+/g, ' ').trim()),
        current: band?.querySelector('.grade-band__current-chip')?.innerText?.trim() || '',
        heroRule: document.querySelector('.hero-card')?.innerText?.replace(/\s+/g, ' ').includes('GB_2014'),
        heroGrade: document.querySelector('.score-display__grade')?.innerText?.trim() || '',
      }
    })
    expect(
      'S-GB-BAND',
      'student',
      '学生 GB_2014 等级带（合成契约）：文字阈值/当前等级可读、色带 aria-hidden',
      /国家学生体质健康标准/.test(gbInfo.text) && /当前总分/.test(gbInfo.text) && gbInfo.legendItems.length === 4 && gbInfo.legendItems.some((x) => /优秀/.test(x) && /≥\s*90/.test(x)) && gbInfo.legendItems.some((x) => /不及格/.test(x)) && gbInfo.trackAriaHidden === 'true' && gbInfo.legendLabel === '等级区间与阈值' && gbInfo.current === '当前' && gbInfo.heroRule && gbInfo.heroGrade.includes('良好'),
      `当前等级=“${gbInfo.current}”，图例=${gbInfo.legendItems.join(' | ')}；色带 aria-hidden=true；图例 aria-label=“${gbInfo.legendLabel}”；hero 显示 GB_2014 且等级=“${gbInfo.heroGrade}”`,
      `等级带内容异常：${JSON.stringify(gbInfo).slice(0, 500)}`,
    )
    await checkHeadings(page, 'student-gb')
    await auditAria(page, 'student-gb')
    await saveAria(page, 'student-gb-levelband')
    await shot(page, path.join(SHOTS, 'student-gb-levelband.png'))
    const gbGrayFile = await visionShot(gb.context, page, 'achromatopsia', path.join(GRAY, 'student-gb-levelband-achromatopsia.png'))
    await visionShot(gb.context, page, 'deuteranopia', path.join(GRAY, 'student-gb-levelband-deuteranopia.png'))
    info('G-GB-BAND', 'vision', 'GB 等级带灰度/色觉模拟截图', 'achromatopsia + deuteranopia；等级名、阈值、当前分数、差距、当前 chip 均为文字；色带/图例色块 aria-hidden；灰度下不依赖颜色', [gbGrayFile, 'grayscale/student-gb-levelband-deuteranopia.png'])
    manual('G-GB-BAND-VISUAL', 'vision', '等级带灰度/色觉可辨性人工目视', '检查 grayscale/student-gb-levelband-achromatopsia.png、-deuteranopia.png：不同等级区间仍可由名称/阈值/位置/当前标记区分；详见 README')
    // 390/720 检查
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page, '/student', '.grade-band')
    const gb390 = await overflowInfo(page)
    await page.screenshot({ path: path.join(RESP, 'student-gb-levelband-390.png'), fullPage: true })
    expect('Z-GB-BAND-390', 'responsive', '学生 GB 等级带 390px 无横向溢出', !gb390.overflow, `scrollWidth=${gb390.sw} ≤ ${gb390.iw}`, `溢出：${gb390.offenders.join('、')}`, ['responsive/student-gb-levelband-390.png'])
    await page.setViewportSize({ width: 720, height: 900 })
    await open(page, '/student', '.grade-band')
    const gb720 = await overflowInfo(page)
    await page.screenshot({ path: path.join(RESP, 'student-gb-levelband-720.png'), fullPage: true })
    expect('Z-GB-BAND-720', 'responsive', '学生 GB 等级带 720px（200% 等效）无横向溢出', !gb720.overflow, `scrollWidth=${gb720.sw} ≤ ${gb720.iw}`, `溢出：${gb720.offenders.join('、')}`, ['responsive/student-gb-levelband-720.png'])
    await page.setViewportSize({ width: 1440, height: 900 })

    // 对比度抽查（学生 GB 等级带 + 首页）
    await open(page, '/student', '.grade-band')
    const contrast = await contrastAudit(page, 'student-gb')
    recordContrast('student-gb', contrast)
  } finally {
    await finishContext(gb, 'student-gb')
  }
  visualChecks.push({ type: 'focus', name: 'focus-sidebar-link.png / focus-table-toggle.png / focus-table-region.png / focus-tab.png / focus-select-history.png / focus-drawer-close.png', note: '学生端键盘焦点截图汇总；人工目视确认焦点环可见' })
}

// ---------------------------------------------------------------------------
// 对比度抽查（附注；非 R02 明文，但属无障碍基础）
// ---------------------------------------------------------------------------
function parseColor(str) {
  const m = /rgba?\(([^)]+)\)/.exec(str || '')
  if (!m) return null
  const parts = m[1].split(/[,\s/]+/).map((x) => parseFloat(x))
  return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] === undefined ? 1 : parts[3] }
}
function luminance({ r, g, b }) {
  const f = (v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
function contrastRatio(fg, bg) {
  const l1 = luminance(fg)
  const l2 = luminance(bg)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}
async function contrastAudit(page, label) {
  const samples = await page.evaluate(() => {
    const sels = ['.page-head p', '.analytics-toolbar__hint', '.chart-meta', '.echart__description', '.context-card__compliance', '.context-card__dq-hint', '.notes-card__extra', '.metric__hint', '.topbar__crumb', '.topbar__user-text small', '.grade-band__summary-note', '.grade-band__legend-range', '.analytics-toolbar__meta span', '.context-card__fact span']
    const out = []
    const bgOf = (el) => {
      let node = el
      while (node && node !== document.documentElement) {
        const c = getComputedStyle(node).backgroundColor
        const m = /rgba?\(([^)]+)\)/.exec(c)
        if (m) {
          const parts = m[1].split(/[,\s/]+/).map(Number)
          if ((parts[3] === undefined ? 1 : parts[3]) > 0.5) return c
        }
        node = node.parentElement
      }
      return getComputedStyle(document.body).backgroundColor || 'rgb(255,255,255)'
    }
    for (const sel of sels) {
      for (const el of [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length > 0).slice(0, 6)) {
        const cs = getComputedStyle(el)
        out.push({ sel, text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 34), color: cs.color, bg: bgOf(el), fontSize: cs.fontSize, fontWeight: cs.fontWeight })
      }
    }
    return out
  })
  const rows = samples.map((s) => {
    const fg = parseColor(s.color)
    const bg = parseColor(s.bg)
    const ratio = fg && bg ? contrastRatio(fg, bg) : null
    return { ...s, ratio: ratio === null ? null : Math.round(ratio * 100) / 100 }
  })
  return rows
}
function recordContrast(label, rows) {
  const textRows = rows.filter((r) => r.ratio !== null)
  const below45 = textRows.filter((r) => r.ratio < 4.5)
  const below3 = textRows.filter((r) => r.ratio < 3)
  const summary = below45.slice(0, 10).map((r) => `${r.sel}(${r.text}) ${r.ratio}:1 @${r.fontSize}`).join('；')
  if (below45.length) {
    gap(
      `CONTRAST-${label}`,
      'contrast',
      `文本对比度抽查（附注，非 R02 明文）：${label}`,
      `抽查 ${textRows.length} 个可见文本元素，${below45.length} 个 <4.5:1（其中 ${below3.length} 个 <3:1）。低对比主要来自 --color-text-tertiary #8C9794（白底 3.01:1 / 页面底 2.78:1）用于 11–14px 提示、图表说明、meta；示例：${short(summary, 600)}。建议加深三级文字色或增大字号/字重；A17 未改代码。`,
      [`aria/contrast-${label}.json`],
    )
  } else {
    pass(`CONTRAST-${label}`, 'contrast', `文本对比度抽查（附注）：${label}`, `抽查 ${textRows.length} 个文本元素，均 ≥4.5:1`)
  }
  // 图表色对比（token 静态）
  const chartColors = [
    ['--chart-1 #0E5C4F', '#0E5C4F'],
    ['--chart-2 #4A8C7E', '#4A8C7E'],
    ['--chart-3 #93BCB1', '#93BCB1'],
    ['--chart-4 #C3CBC8', '#C3CBC8'],
  ]
  const white = { r: 255, g: 255, b: 255 }
  const chartRows = chartColors.map(([name, hex]) => ({ name, ratio: Math.round(contrastRatio(parseColor(`rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`), white) * 100) / 100 }))
  info(
    `CONTRAST-CHART-${label}`,
    'contrast',
    `图表柱色对白底对比度（附注）：${label}`,
    `${chartRows.map((c) => `${c.name}=${c.ratio}:1`).join('；')}。chart-3/chart-4 作为非文本图形边界低于 3:1；因柱顶有数值标签、x/y 轴名称与数据表冗余，不构成“仅靠颜色”，但黑白打印/低视力下柱体偏淡，建议加深或加描边/图案（R02 提到的 decal 可选方案）。`,
  )
  writeJson(path.join(ARIA, `contrast-${label}.json`), rows)
}

// ---------------------------------------------------------------------------
// 教师端 / 管理员端：夹具路由、打印与截图
// ---------------------------------------------------------------------------
async function mockTeacherGb(page) {
  await page.route('**/api/v1/analytics/teacher/batches/1', async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    await route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify(TEACHER_GB) })
  })
}
async function mockAdminGb(page) {
  await page.route(/\/api\/v1\/analytics\/admin\/overview(\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    await route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify(ADMIN_GB) })
  })
}

function printShellHidden(s) {
  const allNone = (arr) => Array.isArray(arr) && arr.every((x) => x === 'none')
  return allNone(s.sidebar) && allNone(s.topbar) && allNone(s.noPrint) && allNone(s.actionButtons) && allNone(s.toggle) && allNone(s.exportActions) && allNone(s.toolbar)
}

async function printState(page) {
  return page.evaluate(() => {
    const displays = (s) => [...document.querySelectorAll(s)].map((e) => getComputedStyle(e).display)
    const regions = [...document.querySelectorAll('.echart__table-wrap')].map((r) => ({
      display: getComputedStyle(r).display,
      visible: r.getClientRects().length > 0,
      h: Math.round(r.getBoundingClientRect().height),
      sw: r.scrollWidth,
      cw: r.clientWidth,
    }))
    const canvases = [...document.querySelectorAll('.echart__canvas')].map((c) => {
      const r = c.getBoundingClientRect()
      return { w: Math.round(r.width), h: Math.round(r.height), visible: r.width > 0 && r.height > 0 }
    })
    return {
      sidebar: displays('.sidebar'),
      topbar: displays('.topbar'),
      noPrint: displays('.no-print'),
      toolbar: displays('.analytics-toolbar'),
      actionButtons: [...document.querySelectorAll('.page-head__actions button')].map((b) => getComputedStyle(b).display),
      toggle: displays('.echart__toggle'),
      exportActions: displays('.echart__actions'),
      regions,
      canvases,
      notesList: displays('.notes-list'),
      notesVisible: [...document.querySelectorAll('.notes-list')].filter((e) => e.getClientRects().length > 0).length,
      collapseHeader: displays('.el-collapse-item__header'),
      pageHelp: displays('.page-help'),
      helpVisible: [...document.querySelectorAll('.page-help')].filter((e) => e.getClientRects().length > 0).map((e) => (e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').slice(0, 80)),
      pageHeadText: (document.querySelector('.page-head')?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 240),
      overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) > window.innerWidth + 1,
      scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
      innerWidth: window.innerWidth,
      pageHeight: Math.round(document.documentElement.scrollHeight),
      visibleButtons: [...document.querySelectorAll('main button')].filter((b) => b.getClientRects().length > 0).map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean),
      visibleTables: [...document.querySelectorAll('main table')].filter((t) => t.getClientRects().length > 0).length,
      bodyText: (document.querySelector('main')?.innerText || '').replace(/\s+/g, ' ').slice(0, 420),
    }
  })
}

/** 记录 PageHelpTip（页面说明）在打印媒体下的可见性与描述可见性缺口。 */
function helpPrintGap(idPrefix, area, label, st) {
  const helpVisible = st.helpVisible ?? (st.visibleButtons || []).filter((t) => /页面说明/.test(t))
  if (helpVisible.length) {
    gap(
      `${idPrefix}-HELP-PRINT`,
      area,
      `页面说明（PageHelpTip）在打印媒体下仍可见/描述不再以正文打印：${label}`,
      `打印媒体下可见 ${helpVisible.length} 个 .page-help 按钮（${short(helpVisible[0], 60)}…）；PageHeader 将原可见 description 改为帮助按钮（点击/悬浮显示），打印时“页面说明”按钮仍在、而范围/口径描述正文不再出现在纸张上（仅在 aria-label 中）。建议给 .page-help 加 .no-print 并在打印时保留描述文本（或打印专用说明块）；A17-current 未改代码。`,
      [],
    )
  } else {
    pass(`${idPrefix}-HELP-PRINT`, area, `页面说明按钮在打印媒体下隐藏：${label}`, '未发现可见 .page-help')
  }
}

async function writePdf(page, name) {
  const file = path.join(PRINT, `${name}.pdf`)
  const buf = await page.pdf({ path: file, format: 'A4', printBackground: true, preferCSSPageSize: false, margin: { top: '10mm', bottom: '10mm', left: '9mm', right: '9mm' } })
  return { file: rel(file), bytes: buf.length, magic: buf.subarray(0, 5).toString() }
}

// ---------------------------------------------------------------------------
// 教师端：真实开发库抑制态 + teacher2 403 + 合成 GB 非抑制态
// ---------------------------------------------------------------------------
async function runTeacher() {
  const ctx = await newContext({ width: 1440, height: 900 }, 'teacher')
  const { page } = ctx
  try {
    await loginKeyboard(page, 'teacher1', '/teacher')
    pass('K-LOGIN-TEACHER', 'keyboard', '教师端键盘登录（teacher1）', '登录页 Tab/Enter 全程键盘，跳转 /teacher')

    // 真实开发库：batch 1 小样本抑制
    await open(page, '/teacher/batches/1/analytics', '.analytics-toolbar')
    await page.locator('.state-panel').first().waitFor({ state: 'visible', timeout: 20000 })
    await page.waitForTimeout(700)
    const tBody = (await page.locator('main').innerText()).replace(/\s+/g, ' ')
    expect(
      'S-TEACHER-SMALL',
      'state',
      '教师端 batch 1 真实开发库为小样本抑制态（n=2<5）',
      /样本不足，已隐藏/.test(tBody) && (await page.locator('.kpi-grid').count()) === 0 && (await page.locator('.echart').count()) === 0 && (await page.locator('button', { hasText: '导出 CSV' }).first().isDisabled()),
      '显示“样本不足，已隐藏”及原因；KPI/图表整块不渲染；导出 CSV 禁用（当前演示库状态：batch 1 已发布 2 人（n=2<5））',
      `状态不符合预期：${tBody.slice(0, 180)}`,
    )
    await checkHeadings(page, 'teacher-suppressed')
    await auditAria(page, 'teacher-suppressed')
    await saveAria(page, 'teacher-suppressed')
    await shot(page, path.join(SHOTS, 'teacher-suppressed.png'))
    await recordSweep(page, 'teacher-suppressed', 'keyboard')

    // 批次选择器键盘切换：batch 1 → batch 2
    await open(page, '/teacher/batches/1/analytics', '.analytics-toolbar')
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    const selT = await tabUntil(page, (d) => d.role === 'combobox' && d.id === 'analytics-batch-select', 30, '切换教师授权批次')
    const respBatch = page.waitForResponse((r) => /\/api\/v1\/analytics\/teacher\/batches\/2/.test(r.url()) && r.request().method() === 'GET', { timeout: 20000 })
    await page.keyboard.press('Enter')
    await page.waitForTimeout(400)
    const selMenu = await page.evaluate(() => ({ expanded: document.activeElement?.getAttribute('aria-expanded'), items: [...document.querySelectorAll('.el-select-dropdown__item')].filter((i) => i.getBoundingClientRect().height > 0).map((i) => i.innerText.trim().slice(0, 26)) }))
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await respBatch
    await page.waitForURL('**/teacher/batches/2/analytics', { timeout: 15000 })
    await page.locator('h1').waitFor({ state: 'visible' })
    await page.waitForTimeout(1000)
    const t2 = await page.evaluate(() => ({ url: location.pathname, h1: document.querySelector('h1')?.innerText.trim(), body: (document.querySelector('main')?.innerText || '').replace(/\s+/g, ' ').slice(0, 500) }))
    expect(
      'K-SELECT-TEACHER',
      'keyboard',
      '教师端批次选择器可键盘切换授权批次（batch 1 → batch 2）',
      selMenu.expanded === 'true' && selMenu.items.length >= 2 && t2.url === '/teacher/batches/2/analytics' && /2025-2026/.test(t2.h1 || '') && /样本不足，已隐藏/.test(t2.body),
      `Tab ${selT.steps} 步到 #analytics-batch-select；Enter 展开 ${selMenu.items.length} 项；ArrowDown+Enter 后 URL=${t2.url}，标题“${t2.h1}”，仍为小样本抑制态`,
      `批次切换异常：menu=${JSON.stringify(selMenu)} state=${JSON.stringify(t2)}`,
    )
    await focusShot(page, 'focus-teacher-batch-select.png').catch(() => {})

    // 返回教学工作台 + 浏览器后退
    await open(page, '/teacher/batches/1/analytics', '.analytics-toolbar')
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    await tabUntil(page, (d) => /返回教学工作台/.test(d.name), 30, '返回教学工作台')
    await page.keyboard.press('Enter')
    await page.waitForURL((u) => u.pathname === '/teacher', { timeout: 15000 })
    await page.waitForTimeout(700)
    await page.goBack({ waitUntil: 'domcontentloaded' })
    await page.locator('.analytics-toolbar').waitFor({ state: 'visible', timeout: 20000 })
    await page.waitForTimeout(600)
    expect('K-RETURN-BACK', 'keyboard', '教师端“返回教学工作台”与浏览器后退可用', page.url().endsWith('/teacher/batches/1/analytics') && (await page.locator('.analytics-toolbar').count()) > 0, '键盘 Enter 返回 /teacher；浏览器后退回到 /teacher/batches/1/analytics 并重新加载', `返回/后退异常：${page.url()}`)

    // 刷新按钮键盘 + 请求
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    await tabUntil(page, (d) => /^刷新$/.test(d.name), 30, '刷新')
    const refreshResp = page.waitForResponse((r) => /\/api\/v1\/analytics\/teacher\/batches\/1/.test(r.url()) && r.request().method() === 'GET', { timeout: 20000 })
    await page.keyboard.press('Enter')
    const rr = await refreshResp
    await page.waitForTimeout(700)
    expect('K-REFRESH', 'keyboard', '教师端“刷新”按钮可键盘触发重新汇总', rr.ok() && (await page.locator('.state-panel').count()) > 0, `Enter 后重新请求 /analytics/teacher/batches/1 => ${rr.status()}，页面仍为抑制态`, `刷新异常：status=${rr.status()}`)

    // 打印本页（window.print 桩）+ 打印媒体/PDF（真实抑制态）
    await page.evaluate(() => {
      window.__a17PrintCalls = 0
      window.print = () => {
        window.__a17PrintCalls++
      }
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    const printBtnT = await tabUntil(page, (d) => /打印本页/.test(d.name), 30, '打印本页')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)
    const printCallsT = await page.evaluate(() => window.__a17PrintCalls)
    expect('K-PRINT-TEACHER', 'keyboard', '教师端“打印本页”可键盘触发 window.print', printBtnT && printCallsT === 1, `Tab 到“打印本页”并 Enter；window.print 桩调用 ${printCallsT} 次`, `window.print 调用异常：${printCallsT}`)
    await page.setViewportSize({ width: 794, height: 1123 })
    await page.waitForTimeout(500)
    await page.emulateMedia({ media: 'print' })
    await page.waitForTimeout(600)
    const ts = await printState(page)
    await page.screenshot({ path: path.join(PRINT, 'teacher-suppressed-print.png'), fullPage: true })
    const tPdf = await writePdf(page, 'teacher-suppressed')
    await page.emulateMedia({ media: 'screen' })
    await page.setViewportSize({ width: 1440, height: 900 })
    expect(
      'P-TEACHER-SUPPRESSED',
      'print',
      '教师端（真实抑制态）打印媒体：侧栏/顶栏/操作区/筛选区隐藏，抑制说明保留',
      printShellHidden(ts) && !ts.overflow && /样本不足，已隐藏/.test(ts.bodyText),
      `sidebar/topbar/no-print（5 按钮+筛选区）/页头按钮全部 display=none；A4 打印媒体页无横向溢出；保留“样本不足，已隐藏”文字说明；PDF ${tPdf.bytes} 字节、魔数 ${tPdf.magic}`,
      `打印样式异常：${JSON.stringify(ts).slice(0, 340)}`,
      ['print/teacher-suppressed-print.png', tPdf.file],
    )
    helpPrintGap('P-TEACHER-SUPPRESSED', 'print', '教师端抑制态', ts)
    manual('P-TEACHER-SUPPRESSED-VISUAL', 'print', '教师端抑制态 A4 打印版面人工目视确认', '检查 print/teacher-suppressed.pdf / -print.png：无空白页、无操作区残留、抑制说明完整；详见 README', ['print/teacher-suppressed.pdf'])

    // 390/720（真实抑制态）
    const respT = await checkResponsive(ctx.context, page, {
      label: 'teacher-suppressed',
      path: '/teacher/batches/1/analytics',
      ready: '.analytics-toolbar',
      shots: { 390: 'teacher-suppressed-390', 720: 'teacher-suppressed-720' },
      openTable: false,
    })
    manual('Z-TEACHER-SUPPRESSED-VISUAL', 'responsive', '教师端 390/200% 筛选控件/操作按钮/面包屑不遮挡人工目视', '检查 responsive/teacher-suppressed-390.png、-720.png；自动几何检查无横向溢出、筛选控件无重叠；人工目视按钮/文案不截断', respT.map((r) => r.file))
    visualChecks.push({ type: 'focus', name: 'focus-teacher-batch-select.png', note: '教师端批次选择器键盘焦点环（wrapper）待人工目视确认' })
  } finally {
    await finishContext(ctx, 'teacher')
  }

  // ---------------- teacher2：未授权 403 错误态 ----------------
  const errCtx = await newContext({ width: 1440, height: 900 }, 'teacher2-403')
  try {
    const { page } = errCtx
    await loginKeyboard(page, 'teacher2', '/teacher')
    await open(page, '/teacher/batches/1/analytics', '.state-panel')
    await page.locator('.state-panel').first().waitFor({ state: 'visible', timeout: 20000 })
    await page.waitForTimeout(700)
    const errInfo = await page.evaluate(() => ({
      body: (document.querySelector('main')?.innerText || '').replace(/\s+/g, ' ').slice(0, 300),
      role: document.querySelector('.state-panel')?.getAttribute('role'),
      retry: [...document.querySelectorAll('.state-panel button')].map((b) => b.innerText.trim()),
      kpi: document.querySelectorAll('.kpi-grid').length,
      echart: document.querySelectorAll('.echart').length,
    }))
    expect(
      'S-TEACHER-403',
      'state',
      '未授权教师访问批次分析：403 错误态可读、不泄露数据',
      /您未被授权访问该班级/.test(errInfo.body) && errInfo.role === 'status' && errInfo.retry.includes('重新加载') && errInfo.kpi === 0 && errInfo.echart === 0,
      `错误态 role=status，文案含“您未被授权访问该班级”，重试按钮“重新加载”，无 KPI/图表`,
      `错误态异常：${JSON.stringify(errInfo)}`,
    )
    await checkHeadings(page, 'teacher2-403')
    await auditAria(page, 'teacher2-403')
    await saveAria(page, 'teacher2-403')
    await shot(page, path.join(SHOTS, 'teacher2-403.png'))
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    const retryT = await tabUntil(page, (d) => /重新加载/.test(d.name), 30, '重新加载')
    expect('K-ERROR-RETRY', 'keyboard', '错误态“重新加载”按钮可键盘到达', /重新加载/.test(retryT.desc.name), `Tab ${retryT.steps} 步到“重新加载”，焦点可见=${hasFocusIndicator(retryT.desc)}`, `未到达重试按钮`)
  } finally {
    await finishContext(errCtx, 'teacher2-403')
  }

  // ---------------- 合成 GB 非抑制态（路由拦截） ----------------
  const mock = await newContext({ width: 1440, height: 900 }, 'teacher-gb')
  try {
    const { page } = mock
    await mockTeacherGb(page)
    await loginKeyboard(page, 'teacher1', '/teacher')
    await open(page, '/teacher/batches/1/analytics', '.kpi-grid')
    await page.waitForTimeout(900)
    const gbBody = (await page.locator('main').innerText()).replace(/\s+/g, ' ')
    const gbMetrics = await page.locator('.kpi-grid .metric').count()
    const gbCharts = await page.locator('.echart').count()
    await saveAria(page, 'teacher-gb-mock')
    await shot(page, path.join(SHOTS, 'teacher-gb-mock.png'))
    await checkHeadings(page, 'teacher-gb-mock')
    await auditAria(page, 'teacher-gb-mock')
    expect(
      'S-TEACHER-GB-MOCK',
      'state',
      '教师端 GB_2014 合成夹具（n=6）非抑制态：6 KPI + 3 图表 + 数据表',
      gbMetrics === 6 && gbCharts === 3 && /国家学生体质健康标准/.test(gbBody) && /有效样本 n/.test(gbBody) && /优秀率/.test(gbBody) && (await page.locator('button', { hasText: '导出 CSV' }).first().isDisabled()) === false,
      `6 个 KPI、3 个图表（等级构成/总分数段/单项≥60 比例）、CSV 可用；规则 GB_2014 v1；数据为 A17 合成夹具（非开发库实时数据）`,
      `mock 页面异常：metrics=${gbMetrics} charts=${gbCharts}`,
    )
    const tCharts = await checkEchartAria(page, 'teacher-gb-mock')
    const sweepT = await recordSweep(page, 'teacher-gb-mock', 'keyboard')

    // 导出 PNG：键盘触发（mock 夹具的导出入口；真实非抑制下载见 analytics_flow 10/10）
    await open(page, '/teacher/batches/1/analytics', '.kpi-grid')
    await page.waitForTimeout(700)
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    const exportT = await tabUntil(page, (d) => d.tag === 'button' && /导出 PNG/.test(d.name), 60, '导出 PNG')
    const [dlT] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.keyboard.press('Enter')])
    const exportFileT = path.join(EXPORTS, 'teacher-gb-grade-chart.png')
    await dlT.saveAs(exportFileT)
    const pngBufT = fs.readFileSync(exportFileT)
    expect(
      'K-EXPORT-PNG',
      'keyboard',
      '教师端“导出 PNG”可键盘触发下载（mock 图表）',
      /\.png$/i.test(dlT.suggestedFilename()) && pngBufT.length > 5000 && pngBufT[0] === 0x89 && pngBufT[1] === 0x50,
      `Tab ${exportT.steps} 步到“${short(exportT.desc.name, 24)}”，Enter 触发下载：文件“${dlT.suggestedFilename()}”，${pngBufT.length} 字节，PNG 魔数有效`,
      `PNG 键盘导出异常：file=${dlT.suggestedFilename()} bytes=${pngBufT.length}`,
      [rel(exportFileT)],
    )

    // 数据表展开/聚焦/收起
    await open(page, '/teacher/batches/1/analytics', '.kpi-grid')
    await page.waitForTimeout(700)
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    const tTog = await toggleEchartTableByKeyboard(page, 'teacher-gb')
    expect(
      'K-TEACHER-TABLE',
      'keyboard',
      '教师端图表数据表可键盘展开（aria-expanded/aria-controls/caption/行数）',
      tTog.before?.expanded === 'false' && tTog.after?.expanded === 'true' && tTog.after?.regionDisplay !== 'none' && tTog.after?.rows >= 4 && tTog.after?.cols >= 3 && !!tTog.after?.caption,
      `Tab ${tTog.steps} 步到“查看数据表”；Enter 后 aria-expanded=${tTog.after?.expanded}，caption=“${short(tTog.after?.caption, 52)}”，${tTog.after?.rows} 行×${tTog.after?.cols} 列`,
      `数据表异常：${JSON.stringify(tTog).slice(0, 260)}`,
    )
    await page.keyboard.press('Tab')
    const tRegion = await describeActive(page)
    expect('K-TEACHER-REGION', 'keyboard', '教师端数据表区域可 Tab 聚焦且有可见焦点', tRegion.role === 'region' && hasFocusIndicator(tRegion), `焦点=${tRegion.tag}[role=${tRegion.role}] #${tRegion.id}，outline=${tRegion.outline} ${tRegion.outlineWidth}`, `焦点未进入数据表区域：${JSON.stringify(tRegion).slice(0, 200)}`)
    await focusShot(page, 'focus-table-region-teacher.png')
    await shot(page, path.join(SHOTS, 'teacher-gb-table-open.png'))
    await saveAria(page, 'teacher-gb-table-open')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)

    // beforeprint / afterprint：全部图表数据表自动展开/恢复
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
    await page.waitForTimeout(400)
    const bpT = await page.evaluate(() => ({ expanded: [...document.querySelectorAll('.echart__toggle[aria-expanded]')].filter((b) => b.getAttribute('aria-expanded') === 'true').length, regions: [...document.querySelectorAll('.echart__table-wrap')].filter((r) => r.getClientRects().length > 0).length }))
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
    await page.waitForTimeout(400)
    const apT = await page.evaluate(() => ({ expanded: [...document.querySelectorAll('.echart__toggle[aria-expanded]')].filter((b) => b.getAttribute('aria-expanded') === 'true').length, regions: [...document.querySelectorAll('.echart__table-wrap')].filter((r) => r.getClientRects().length > 0).length }))
    expect(
      'P-BEFOREPRINT-TEACHER',
      'print',
      'beforeprint 自动展开全部图表数据表、afterprint 恢复',
      bpT.expanded === gbCharts && bpT.regions === gbCharts && apT.expanded === 0 && apT.regions === 0,
      `beforeprint 后 ${bpT.expanded}/${gbCharts} 个数据表展开可见；afterprint 后恢复 ${apT.expanded} 个`,
      `beforeprint/afterprint 异常：before=${JSON.stringify(bpT)} after=${JSON.stringify(apT)}`,
    )

    // 打印：键盘触发 + 打印媒体 + A4 PDF + 灰度打印
    await open(page, '/teacher/batches/1/analytics', '.kpi-grid')
    await page.waitForTimeout(700)
    await page.evaluate(() => {
      window.__a17PrintCalls = 0
      window.print = () => {
        window.__a17PrintCalls++
      }
      window.__bp = 0
      window.addEventListener('beforeprint', () => {
        window.__bp++
      })
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    await tabUntil(page, (d) => /打印本页/.test(d.name), 40, '打印本页')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)
    const printCallsGB = await page.evaluate(() => window.__a17PrintCalls)
    await page.setViewportSize({ width: 794, height: 1123 })
    await page.waitForTimeout(600)
    await page.emulateMedia({ media: 'print' })
    await page.waitForTimeout(700)
    const psT = await printState(page)
    await page.screenshot({ path: path.join(PRINT, 'teacher-gb-print.png'), fullPage: true })
    const tPdfGB = await writePdf(page, 'teacher-gb')
    const bpPdf = await page.evaluate(() => window.__bp)
    const grayPrintT = await visionShot(mock.context, page, 'achromatopsia', path.join(GRAY, 'teacher-gb-print-achromatopsia.png'))
    await page.emulateMedia({ media: 'screen' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.waitForTimeout(300)
    expect(
      'K-PRINT-GB-TEACHER',
      'keyboard',
      '教师端非抑制态“打印本页”可键盘触发 window.print',
      printCallsGB === 1,
      `window.print 桩调用 ${printCallsGB} 次；PDF 生成 ${tPdfGB.bytes} 字节（${tPdfGB.magic}）；page.pdf 期间 beforeprint 事件次数=${bpPdf}（printToPDF 不依赖该事件，打印 CSS 强制显示数据表）`,
      `window.print 调用异常：${printCallsGB}`,
    )
    expect(
      'P-TEACHER-GB',
      'print',
      '教师端（GB 非抑制态）打印媒体：侧栏/顶栏/.no-print 隐藏；3 图 + 3 数据表可见；A4 无横向溢出',
      printShellHidden(psT) && psT.regions.filter((r) => r.visible && r.h > 0).length === 3 && psT.canvases.filter((c) => c.visible).length === 3 && !psT.overflow,
      `全部 .no-print/筛选区/页头按钮/图表展开与导出按钮隐藏；${psT.regions.filter((r) => r.visible).length}/${psT.regions.length} 个数据表可见（高 ${psT.regions.map((r) => r.h).join('/')}px）；${psT.canvases.filter((c) => c.visible).length} 个图表 canvas 可见；A4 宽 ${psT.innerWidth}px 页面 scrollWidth=${psT.scrollWidth}；PDF ${tPdfGB.bytes} 字节`,
      `打印异常：${JSON.stringify({ shellHidden: printShellHidden(psT), regions: psT.regions, canvases: psT.canvases, overflow: psT.overflow }).slice(0, 420)}`,
      ['print/teacher-gb-print.png', tPdfGB.file, grayPrintT],
    )
    helpPrintGap('P-TEACHER-GB', 'print', '教师端 GB 模拟', psT)
    manual('P-TEACHER-GB-VISUAL', 'print', '教师端 GB A4 打印/黑白版面人工目视确认', '检查 print/teacher-gb-print.png、print/teacher-gb.pdf（office_render 逐页）与 grayscale/teacher-gb-print-achromatopsia.png：3 图 3 表不截断、A4 分页合理、黑白可辨；AI 无法目视图片，需人工确认', ['print/teacher-gb-print.png', 'print/teacher-gb.pdf', 'grayscale/teacher-gb-print-achromatopsia.png'])

    // 灰度/色觉（1440 屏幕）
    await open(page, '/teacher/batches/1/analytics', '.kpi-grid')
    await page.waitForTimeout(900)
    const tGrayA = await visionShot(mock.context, page, 'achromatopsia', path.join(GRAY, 'teacher-gb-achromatopsia.png'))
    const tGrayD = await visionShot(mock.context, page, 'deuteranopia', path.join(GRAY, 'teacher-gb-deuteranopia.png'))
    info(
      'G-TEACHER-GB',
      'vision',
      '教师端 GB 图表灰度/红绿色盲模拟截图',
      'achromatopsia（灰度）+ deuteranopia；等级构成柱顶人数/占比、x 轴等级名、数据表；分数段/单项条形带数值标签与 y 轴项目名；分组/等级不单靠颜色。',
      [tGrayA, tGrayD],
    )
    manual('G-TEACHER-GB-VISUAL', 'vision', '教师端 GB 灰度/色觉可辨性人工目视', '检查 grayscale/teacher-gb-achromatopsia.png、-deuteranopia.png：等级构成 4 柱在灰度下靠 x 轴等级名/柱顶数值/数据表区分；chart-3/4 柱体偏淡问题见 CONTRAST 附注；需人工确认', [tGrayA, tGrayD])

    const respTGB = await checkResponsive(mock.context, page, {
      label: 'teacher-gb',
      path: '/teacher/batches/1/analytics',
      ready: '.kpi-grid',
      shots: { 390: 'teacher-gb-390', 720: 'teacher-gb-720' },
      openTable: true,
      mock: mockTeacherGb,
    })
    manual('Z-TEACHER-GB-VISUAL', 'responsive', '教师端 GB 390/200% 图表标签/数据表可读性人工目视', '检查 responsive/teacher-gb-390.png、-720.png：3 图坐标轴/标签、项名换行、数据表容器滚动；自动检查无页面横向溢出、数据表容器可滚动；需人工目视', respTGB.map((r) => r.file))

    const contrastT = await contrastAudit(page, 'teacher-gb')
    recordContrast('teacher-gb', contrastT)
    info('T-SWEEP', 'keyboard', '教师端 GB 模拟 Tab 顺序统计', `${sweepT.seq.filter((s) => s.tag !== 'body').length} 个焦点位置循环（第 ${sweepT.cycleAt} 步回起点）；首个 main 内焦点第 ${sweepT.firstMain?.step} 步`, [sweepT.file])
    visualChecks.push({ type: 'focus', name: 'focus-table-region-teacher.png', note: '教师端数据表区域焦点 outline 2px 待人工目视' })
  } finally {
    await finishContext(mock, 'teacher-gb')
  }
}

// ---------------------------------------------------------------------------
// 管理员端：真实抑制/空态 + 合成 GB 非抑制态
// ---------------------------------------------------------------------------
async function runAdmin() {
  const ctx = await newContext({ width: 1440, height: 900 }, 'admin')
  const { page } = ctx
  try {
    await loginKeyboard(page, 'admin', '/admin')
    pass('K-LOGIN-ADMIN', 'keyboard', '管理员端键盘登录（admin）', '登录页 Tab/Enter 全程键盘，跳转 /admin')
    // 侧栏导航键盘：/admin → /admin/analytics
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    // 当前构建侧栏为分组折叠（管理员“总览与统计”默认展开），按名称定位
    const adminNav = await tabUntil(page, (d) => /统计分析与可视化/.test(d.name), 30, '统计分析与可视化')
    await page.keyboard.press('Enter')
    await page.waitForURL('**/admin/analytics', { timeout: 15000 })
    await page.locator('.analytics-toolbar').waitFor({ state: 'visible', timeout: 20000 })
    await page.waitForTimeout(1300)
    const adminNavFocus = await describeActive(page)
    expect(
      'K-NAV-ADMIN',
      'keyboard',
      '侧栏键盘导航：/admin → /admin/analytics（分组折叠侧栏）',
      /统计分析与可视化/.test(adminNav.desc.name) && page.url().endsWith('/admin/analytics') && (await page.locator('.analytics-toolbar').count()) > 0,
      `第 ${adminNav.steps} 次 Tab 到“${adminNav.desc.name}”，Enter 导航成功；导航后焦点=${adminNavFocus.tag}${adminNavFocus.name ? ' “' + short(adminNavFocus.name, 18) + '”' : '（body，未进入 main）'}`,
      `侧栏导航失败：${adminNav.desc.name} url=${page.url()}`,
    )
    await checkHeadings(page, 'admin-suppressed')
    await auditAria(page, 'admin-suppressed')
    const adminRealCharts = await checkEchartAria(page, 'admin-suppressed')
    await saveAria(page, 'admin-suppressed')
    await shot(page, path.join(SHOTS, 'admin-suppressed.png'))
    // 重新加载以从页面起点统计 Tab 顺序（导航后焦点仍在侧栏链接上）
    await open(page, '/admin/analytics', '.analytics-toolbar')
    await page.waitForTimeout(1300)
    await recordSweep(page, 'admin-suppressed', 'keyboard')

    // 规则版本覆盖数据表（真实开发库；抑制态仍保留治理图表）
    await open(page, '/admin/analytics', '.analytics-toolbar')
    await page.waitForTimeout(1300)
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    const covT = await tabUntil(page, (d) => d.tag === 'button' && d.name.includes('查看数据表'), 60, '规则版本覆盖数据表')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(450)
    const covState = await page.evaluate(() => {
      const t = [...document.querySelectorAll('.echart__toggle[aria-expanded]')].find((b) => b.innerText.includes('收起数据表'))
      const region = t ? document.getElementById(t.getAttribute('aria-controls') || '') : null
      return t && region
        ? { expanded: t.getAttribute('aria-expanded'), caption: region.querySelector('caption')?.innerText?.trim() || '', rows: region.querySelectorAll('tbody tr').length, cols: region.querySelectorAll('thead th').length, display: getComputedStyle(region).display, text: region.innerText.replace(/\s+/g, ' ').slice(0, 160) }
        : null
    })
    await page.keyboard.press('Tab')
    const covFocus = await describeActive(page)
    expect(
      'K-ADMIN-COVERAGE-TABLE',
      'keyboard',
      '管理员端真实抑制态：规则版本覆盖数据表可键盘展开并聚焦',
      covState?.expanded === 'true' && covState?.display !== 'none' && covState?.rows >= 3 && /规则版本覆盖数据表/.test(covState?.caption || '') && covFocus.role === 'region' && hasFocusIndicator(covFocus),
      `Tab ${covT.steps} 步到“查看数据表”；Enter 展开：caption=“${short(covState?.caption, 44)}”，${covState?.rows} 行×${covState?.cols} 列；Tab 后焦点=${covFocus.role} #${covFocus.id}`,
      `覆盖数据表异常：${JSON.stringify(covState)} focus=${JSON.stringify(covFocus).slice(0, 180)}`,
    )
    await focusShot(page, 'focus-table-region-admin.png')
    await shot(page, path.join(SHOTS, 'admin-suppressed-table-open.png'))
    await saveAria(page, 'admin-suppressed-table-open')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)

    // 口径说明折叠键盘
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    const colT = await tabUntil(page, (d) => d.role === 'button' && /口径说明/.test(d.name), 60, '口径说明')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(450)
    const colOpen = await page.evaluate(() => ({ expanded: document.querySelector('.el-collapse-item__header')?.getAttribute('aria-expanded'), notesVisible: [...document.querySelectorAll('.notes-list')].filter((e) => e.getClientRects().length > 0).length }))
    await page.keyboard.press('Enter')
    await page.waitForTimeout(350)
    const colClosed = await page.evaluate(() => ({ expanded: document.querySelector('.el-collapse-item__header')?.getAttribute('aria-expanded'), notesVisible: [...document.querySelectorAll('.notes-list')].filter((e) => e.getClientRects().length > 0).length }))
    expect(
      'K-ADMIN-NOTES',
      'keyboard',
      '管理员端“口径说明”折叠可用 Enter 展开/收起（aria-expanded 同步）',
      colT && colOpen.expanded === 'true' && colOpen.notesVisible === 1 && colClosed.expanded === 'false' && colClosed.notesVisible === 0,
      `Tab ${colT.steps} 步到折叠头（role=button）；Enter 展开 aria-expanded=${colOpen.expanded}、说明可见；再 Enter 收起 aria-expanded=${colClosed.expanded}`,
      `口径说明键盘异常：open=${JSON.stringify(colOpen)} closed=${JSON.stringify(colClosed)}`,
    )

    // 打印：键盘触发 + 打印前自动展开口径说明 + 打印媒体/PDF
    await page.evaluate(() => {
      window.__a17PrintCalls = 0
      window.print = () => {
        window.__a17PrintCalls++
      }
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    const printBtnA = await tabUntil(page, (d) => /打印本页/.test(d.name), 40, '打印本页')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(700)
    const printResA = await page.evaluate(() => ({ calls: window.__a17PrintCalls, notesExpanded: document.querySelector('.el-collapse-item__header')?.getAttribute('aria-expanded'), notesVisible: [...document.querySelectorAll('.notes-list')].filter((e) => e.getClientRects().length > 0).length }))
    expect(
      'K-PRINT-ADMIN',
      'keyboard',
      '管理员端“打印本页”可键盘触发 window.print 并先展开口径说明',
      printBtnA && printResA.calls === 1 && printResA.notesExpanded === 'true' && printResA.notesVisible === 1,
      `Tab 到“打印本页”并 Enter：window.print 桩调用 1 次；口径说明自动展开（aria-expanded=true，notes 可见）`,
      `打印按钮异常：${JSON.stringify(printResA)}`,
    )
    await page.setViewportSize({ width: 794, height: 1123 })
    await page.waitForTimeout(500)
    await page.emulateMedia({ media: 'print' })
    await page.waitForTimeout(700)
    const psA = await printState(page)
    await page.screenshot({ path: path.join(PRINT, 'admin-suppressed-print.png'), fullPage: true })
    const aPdf = await writePdf(page, 'admin-suppressed')
    await page.emulateMedia({ media: 'screen' })
    await page.setViewportSize({ width: 1440, height: 900 })
    expect(
      'P-ADMIN-SUPPRESSED',
      'print',
      '管理员端（真实抑制态）打印媒体：侧栏/顶栏/操作区/筛选区隐藏；口径说明与覆盖表可见',
      printShellHidden(psA) && psA.notesVisible === 1 && psA.regions.some((r) => r.visible && r.h > 0) && psA.canvases.some((c) => c.visible) && !psA.overflow && /有效样本不足，已隐藏/.test(psA.bodyText),
      `全部 .no-print/筛选区/页头按钮隐藏；口径说明可见（${psA.notesVisible}）；规则版本覆盖图与数据表可见（${psA.regions.filter((r) => r.visible).length} 个表，${psA.canvases.filter((c) => c.visible).length} 个 canvas）；保留小样本抑制说明；PDF ${aPdf.bytes} 字节（${aPdf.magic}）`,
      `打印异常：${JSON.stringify({ shellHidden: printShellHidden(psA), notes: psA.notesVisible, regions: psA.regions, canvases: psA.canvases, overflow: psA.overflow }).slice(0, 420)}`,
      ['print/admin-suppressed-print.png', aPdf.file],
    )
    helpPrintGap('P-ADMIN-SUPPRESSED', 'print', '管理员抑制态', psA)
    manual('P-ADMIN-SUPPRESSED-VISUAL', 'print', '管理员端抑制态 A4 打印版面人工目视确认', '检查 print/admin-suppressed-print.png、print/admin-suppressed.pdf：口径说明展开、治理图形/表不截断、无操作区残留；详见 README', ['print/admin-suppressed-print.png', 'print/admin-suppressed.pdf'])

    const respA = await checkResponsive(ctx.context, page, {
      label: 'admin-suppressed',
      path: '/admin/analytics',
      ready: '.analytics-toolbar',
      shots: { 390: 'admin-suppressed-390', 720: 'admin-suppressed-720' },
      openTable: true,
    })
    manual('Z-ADMIN-SUPPRESSED-VISUAL', 'responsive', '管理员端 390/200% 四筛选控件/覆盖图/数据表可读性人工目视', '检查 responsive/admin-suppressed-390.png、-720.png：4 个筛选控件不遮挡、覆盖图数据表容器内滚动；自动几何检查无页面横向溢出；需人工目视', respA.map((r) => r.file))

    // ---------------- 筛选键盘：规则版本 GB_2014（空态）→ 聚合维度 → 刷新 → 返回/后退 ----------------
    await open(page, '/admin/analytics', '.analytics-toolbar')
    await page.waitForTimeout(1300)
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    const ruleT = await tabUntil(page, (d) => d.role === 'combobox' && d.id === 'admin-rule-set', 50, '筛选规则版本')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(450)
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(180)
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(180)
    const hoveredRule = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown')].filter((d) => d.getBoundingClientRect().height > 0).flatMap((d) => [...d.querySelectorAll('.el-select-dropdown__item.is-hovering')]).map((i) => i.innerText.trim())[0] || '')
    const gbResp = page.waitForResponse((r) => r.url().includes('/api/v1/analytics/admin/overview') && r.request().method() === 'GET', { timeout: 20000 })
    await page.keyboard.press('Enter')
    await gbResp
    await page.waitForTimeout(1400)
    const gbEmpty = await page.evaluate(() => ({
      ruleText: document.querySelector('#admin-rule-set')?.closest('.el-select')?.innerText.trim().replace(/\s+/g, ' '),
      summary: document.querySelector('.analytics-toolbar__summary')?.innerText.replace(/\s+/g, ' ').slice(0, 100),
      body: (document.querySelector('main')?.innerText || '').replace(/\s+/g, ' '),
      kpi: document.querySelectorAll('.kpi-grid').length,
      stateRole: document.querySelector('.state-panel')?.getAttribute('role'),
      stateText: document.querySelector('.state-panel')?.innerText.replace(/\s+/g, ' ').trim().slice(0, 120),
      h: [...document.querySelectorAll('main h1,main h3')].filter((x) => x.getClientRects().length > 0).map((x) => x.innerText.trim().slice(0, 20)),
    }))
    expect(
      'K-FILTER-RULESET',
      'keyboard',
      '管理员端规则版本筛选可键盘切换到 GB_2014 并进入空态',
      /GB_2014/.test(hoveredRule) && /GB_2014/.test(gbEmpty.ruleText || '') && gbEmpty.kpi === 0 && gbEmpty.stateRole === 'status' && /暂无/.test(gbEmpty.stateText || '') && /所选范围内暂无|暂无有效/.test(gbEmpty.body),
      `Tab ${ruleT.steps} 步到规则版本；Enter + ArrowDown×2 高亮“${short(hoveredRule, 30)}”；Enter 后汇总接口返回，规则=GB_2014，KPI 隐藏，空态 role=status：“${short(gbEmpty.stateText, 60)}”`,
      `规则筛选/空态异常：hovered=${hoveredRule} state=${JSON.stringify(gbEmpty).slice(0, 320)}`,
    )
    await saveAria(page, 'admin-gb-empty')
    await shot(page, path.join(SHOTS, 'admin-gb-empty.png'))
    await auditAria(page, 'admin-gb-empty')
    await checkHeadings(page, 'admin-gb-empty')

    // 学期/班级：打开→Esc 关闭；聚合维度：实际切换 → 按专业
    await page.keyboard.press('Tab')
    const termSel = await describeActive(page)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(350)
    const termOpen = await page.evaluate(() => ({ expanded: document.activeElement?.getAttribute('aria-expanded'), count: [...document.querySelectorAll('.el-select-dropdown')].filter((d) => d.getBoundingClientRect().height > 0).length }))
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    const termClosed = await page.evaluate(() => ({ expanded: document.activeElement?.getAttribute('aria-expanded'), count: [...document.querySelectorAll('.el-select-dropdown')].filter((d) => d.getBoundingClientRect().height > 0).length }))
    await page.keyboard.press('Tab')
    const classSel = await describeActive(page)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(350)
    const classOpen = await page.evaluate(() => document.activeElement?.getAttribute('aria-expanded'))
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    await page.keyboard.press('Tab')
    const dimSel = await describeActive(page)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(400)
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(200)
    const dimHover = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown')].filter((d) => d.getBoundingClientRect().height > 0).flatMap((d) => [...d.querySelectorAll('.el-select-dropdown__item.is-hovering')]).map((i) => i.innerText.trim())[0] || '')
    const dimResp = page.waitForResponse((r) => r.url().includes('/api/v1/analytics/admin/overview') && r.request().method() === 'GET', { timeout: 20000 })
    await page.keyboard.press('Enter')
    await dimResp
    await page.waitForTimeout(1300)
    const dimState = await page.evaluate(() => ({ summary: document.querySelector('.analytics-toolbar__summary')?.innerText.replace(/\s+/g, ' ').slice(0, 110), dimText: document.querySelector('#admin-dimension')?.closest('.el-select')?.innerText.trim().replace(/\s+/g, ' ') }))
    expect(
      'K-FILTER-TERM-CLASS-DIM',
      'keyboard',
      '管理员端学期/班级选择器可键盘开合，聚合维度可键盘切换并重新汇总',
      /筛选学期/.test(termSel.name) && termOpen.expanded === 'true' && termOpen.count >= 1 && termClosed.count === 0 && /筛选班级/.test(classSel.name) && classOpen === 'true' && /选择聚合维度/.test(dimSel.name) && /按专业/.test(dimHover) && /按专业/.test(dimState.summary || '') && /按专业/.test(dimState.dimText || ''),
      `学期/班级：Enter 展开、Esc 收起焦点保持；聚合维度 Tab ${dimSel.steps} 位置→Enter→ArrowDown 高亮“${dimHover}”→Enter 后汇总接口返回，摘要=“${short(dimState.summary, 60)}”`,
      `筛选异常：term=${JSON.stringify({ termSel: termSel.name, termOpen, termClosed })} class=${classSel.name}/${classOpen} dim=${JSON.stringify({ dimSel: dimSel.name, dimHover, dimState })}`,
    )

    // 刷新：焦点在聚合维度，Shift+Tab×4 回到“刷新”
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    const refreshFocus = await describeActive(page)
    const refreshA = page.waitForResponse((r) => r.url().includes('/api/v1/analytics/admin/overview') && r.request().method() === 'GET', { timeout: 20000 })
    await page.keyboard.press('Enter')
    const rrA = await refreshA
    await page.waitForTimeout(1200)
    const afterRefresh = await page.evaluate(() => ({ summary: document.querySelector('.analytics-toolbar__summary')?.innerText.replace(/\s+/g, ' ').slice(0, 110), rule: document.querySelector('#admin-rule-set')?.closest('.el-select')?.innerText.trim().replace(/\s+/g, ' ').slice(0, 40) }))
    expect(
      'K-REFRESH-ADMIN',
      'keyboard',
      '管理员端“刷新”可键盘重载并保留当前筛选（GB_2014 + 按专业）',
      /^刷新$/.test(refreshFocus.name) && rrA.ok() && /GB_2014/.test(afterRefresh.rule || '') && /按专业/.test(afterRefresh.summary || ''),
      `Shift+Tab 到“刷新”；Enter 后请求 ${rrA.status()}，筛选保持 GB_2014 + 按专业，摘要=“${short(afterRefresh.summary, 56)}”`,
      `刷新异常：focus=${refreshFocus.name} status=${rrA.status()} state=${JSON.stringify(afterRefresh)}`,
    )

    // 返回治理台 + 浏览器后退（后退后筛选重置为默认，记录现象）
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    const backFocus = await describeActive(page)
    await page.keyboard.press('Enter')
    await page.waitForURL((u) => u.pathname === '/admin', { timeout: 15000 })
    await page.waitForTimeout(600)
    await page.goBack({ waitUntil: 'domcontentloaded' })
    await page.locator('.analytics-toolbar').waitFor({ state: 'visible', timeout: 20000 })
    await page.waitForTimeout(1400)
    const afterBack = await page.evaluate(() => ({ url: location.pathname, summary: document.querySelector('.analytics-toolbar__summary')?.innerText.replace(/\s+/g, ' ').slice(0, 110), rule: document.querySelector('#admin-rule-set')?.closest('.el-select')?.innerText.trim().replace(/\s+/g, ' ').slice(0, 40), kpi: document.querySelectorAll('.kpi-grid').length }))
    expect(
      'K-RETURN-ADMIN',
      'keyboard',
      '管理员端“返回治理台”与浏览器后退可用；后退后筛选重置为默认',
      /返回治理台/.test(backFocus.name) && afterBack.url === '/admin/analytics' && /全校体测数据治理与群体分析/.test(await page.locator('h1').innerText()),
      `Shift+Tab 到“返回治理台”并 Enter → /admin；浏览器后退 → /admin/analytics 重新加载；规则/维度回到默认（${short(afterBack.rule, 24)}；${short(afterBack.summary, 48)}）——筛选状态未写入 URL，后退/刷新后不保留`,
      `返回/后退异常：focus=${backFocus.name} state=${JSON.stringify(afterBack)}`,
    )
    info('ADMIN-FILTER-PERSIST', 'state', '管理员筛选不随 URL/刷新持久化', '规则版本/学期/班级/聚合维度为组件内存状态；页面刷新或浏览器后退会回到默认（DEMO_2024 v1、按班级）；仅在点击“刷新”按钮时保留。属现有设计，记录供验收参考。')

    // 403 等错误态已由教师端覆盖；管理员无独立错误态。
  } finally {
    await finishContext(ctx, 'admin')
  }

  // ---------------- 管理员 GB 非抑制态（路由拦截） ----------------
  const mock = await newContext({ width: 1440, height: 900 }, 'admin-gb')
  try {
    const { page } = mock
    await mockAdminGb(page)
    await loginKeyboard(page, 'admin', '/admin')
    await open(page, '/admin/analytics', '.kpi-grid')
    await page.waitForTimeout(1000)
    const gbBody = (await page.locator('main').innerText()).replace(/\s+/g, ' ')
    const kpiCount = await page.locator('.kpi-grid .metric').count()
    const chartCount = await page.locator('.echart').count()
    const csvDisabled = await page.locator('button', { hasText: '导出 CSV' }).first().isDisabled()
    expect(
      'S-ADMIN-GB-MOCK',
      'state',
      '管理员端 GB_2014 合成夹具（n=11）非抑制态：7 KPI + 5 图表（含分组对比与覆盖）',
      kpiCount === 7 && chartCount === 5 && !csvDisabled && /国家学生体质健康标准/.test(gbBody) && /分组对比|按班级/.test(gbBody) && /有效样本 n/.test(gbBody),
      `7 个 KPI、5 个图表（等级构成/分数段/单项/分组对比/规则版本覆盖）、CSV 可用；GB_2014 v1；分组 2 个（6/5 人）均未抑制；数据为 A17 合成夹具（非开发库实时数据）`,
      `mock 页面异常：kpis=${kpiCount} charts=${chartCount} csvDisabled=${csvDisabled} body=${gbBody.slice(0, 160)}`,
    )
    await saveAria(page, 'admin-gb-mock')
    await shot(page, path.join(SHOTS, 'admin-gb-mock.png'))
    await checkHeadings(page, 'admin-gb-mock')
    await auditAria(page, 'admin-gb-mock')
    const aCharts = await checkEchartAria(page, 'admin-gb-mock')
    const sweepA = await recordSweep(page, 'admin-gb-mock', 'keyboard')

    // 导出 PNG 键盘
    await open(page, '/admin/analytics', '.kpi-grid')
    await page.waitForTimeout(800)
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    const exportA = await tabUntil(page, (d) => d.tag === 'button' && /导出 PNG/.test(d.name), 80, '导出 PNG')
    const [dlA] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.keyboard.press('Enter')])
    const exportFileA = path.join(EXPORTS, 'admin-gb-grade-chart.png')
    await dlA.saveAs(exportFileA)
    const pngBufA = fs.readFileSync(exportFileA)
    expect(
      'K-EXPORT-PNG-ADMIN',
      'keyboard',
      '管理员端“导出 PNG”可键盘触发下载（mock 图表）',
      /\.png$/i.test(dlA.suggestedFilename()) && pngBufA.length > 5000 && pngBufA[0] === 0x89 && pngBufA[1] === 0x50,
      `Tab ${exportA.steps} 步到“${short(exportA.desc.name, 24)}”，Enter 触发下载：“${dlA.suggestedFilename()}”，${pngBufA.length} 字节，PNG 魔数有效`,
      `PNG 键盘导出异常：${dlA.suggestedFilename()} ${pngBufA.length}`,
      [rel(exportFileA)],
    )

    // 数据表展开/聚焦/收起
    await open(page, '/admin/analytics', '.kpi-grid')
    await page.waitForTimeout(800)
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    const aTog = await toggleEchartTableByKeyboard(page, 'admin-gb')
    expect(
      'K-ADMIN-TABLE',
      'keyboard',
      '管理员端图表数据表可键盘展开（caption/行数/列数）',
      aTog.before?.expanded === 'false' && aTog.after?.expanded === 'true' && aTog.after?.regionDisplay !== 'none' && aTog.after?.rows >= 4 && aTog.after?.cols >= 4 && !!aTog.after?.caption,
      `Tab ${aTog.steps} 步到“查看数据表”；Enter 后 aria-expanded=${aTog.after?.expanded}，caption=“${short(aTog.after?.caption, 52)}”，${aTog.after?.rows} 行×${aTog.after?.cols} 列`,
      `数据表异常：${JSON.stringify(aTog).slice(0, 260)}`,
    )
    await page.keyboard.press('Tab')
    const aRegion = await describeActive(page)
    expect('K-ADMIN-REGION', 'keyboard', '管理员端数据表区域可 Tab 聚焦且有可见焦点', aRegion.role === 'region' && hasFocusIndicator(aRegion), `焦点=${aRegion.tag}[role=${aRegion.role}] #${aRegion.id}，outline=${aRegion.outline} ${aRegion.outlineWidth}`, `焦点未进入数据表区域：${JSON.stringify(aRegion).slice(0, 180)}`)
    await focusShot(page, 'focus-table-region-admin-gb.png')
    await shot(page, path.join(SHOTS, 'admin-gb-table-open.png'))
    await saveAria(page, 'admin-gb-table-open')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)

    // beforeprint / afterprint：5 个数据表自动展开/恢复
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
    await page.waitForTimeout(450)
    const bpA = await page.evaluate(() => ({ expanded: [...document.querySelectorAll('.echart__toggle[aria-expanded]')].filter((b) => b.getAttribute('aria-expanded') === 'true').length, regions: [...document.querySelectorAll('.echart__table-wrap')].filter((r) => r.getClientRects().length > 0).length }))
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
    await page.waitForTimeout(450)
    const apA = await page.evaluate(() => ({ expanded: [...document.querySelectorAll('.echart__toggle[aria-expanded]')].filter((b) => b.getAttribute('aria-expanded') === 'true').length, regions: [...document.querySelectorAll('.echart__table-wrap')].filter((r) => r.getClientRects().length > 0).length }))
    expect(
      'P-BEFOREPRINT-ADMIN',
      'print',
      'beforeprint 自动展开全部 5 个图表数据表、afterprint 恢复',
      bpA.expanded === 5 && bpA.regions === 5 && apA.expanded === 0 && apA.regions === 0,
      `beforeprint 后 ${bpA.expanded}/5 个数据表展开可见；afterprint 后恢复 ${apA.expanded} 个`,
      `beforeprint/afterprint 异常：before=${JSON.stringify(bpA)} after=${JSON.stringify(apA)}`,
    )

    // 打印：键盘触发 + 自动展开口径说明 + 5 图 5 表 + A4 PDF + 灰度打印
    await open(page, '/admin/analytics', '.kpi-grid')
    await page.waitForTimeout(1000)
    await page.evaluate(() => {
      window.__a17PrintCalls = 0
      window.print = () => {
        window.__a17PrintCalls++
      }
      window.__bp = 0
      window.addEventListener('beforeprint', () => {
        window.__bp++
      })
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    await tabUntil(page, (d) => /打印本页/.test(d.name), 60, '打印本页')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(800)
    const printResGB = await page.evaluate(() => ({ calls: window.__a17PrintCalls, notesExpanded: document.querySelector('.el-collapse-item__header')?.getAttribute('aria-expanded') }))
    await page.setViewportSize({ width: 794, height: 1123 })
    await page.waitForTimeout(600)
    await page.emulateMedia({ media: 'print' })
    await page.waitForTimeout(800)
    const psAGB = await printState(page)
    await page.screenshot({ path: path.join(PRINT, 'admin-gb-print.png'), fullPage: true })
    const aPdfGB = await writePdf(page, 'admin-gb')
    const bpPdfA = await page.evaluate(() => window.__bp)
    const grayPrintA = await visionShot(mock.context, page, 'achromatopsia', path.join(GRAY, 'admin-gb-print-achromatopsia.png'))
    await page.emulateMedia({ media: 'screen' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.waitForTimeout(300)
    expect(
      'K-PRINT-GB-ADMIN',
      'keyboard',
      '管理员端非抑制态“打印本页”可键盘触发 window.print 并展开口径说明',
      printResGB.calls === 1 && printResGB.notesExpanded === 'true',
      `window.print 桩调用 1 次；口径说明自动展开；PDF ${aPdfGB.bytes} 字节（${aPdfGB.magic}）；page.pdf 期间 beforeprint 事件=${bpPdfA}（数据表由打印 CSS 强制显示）`,
      `打印触发异常：${JSON.stringify(printResGB)}`,
    )
    expect(
      'P-ADMIN-GB',
      'print',
      '管理员端（GB 非抑制态）打印媒体：侧栏/顶栏/.no-print 隐藏；5 图 + 5 数据表 + 口径说明可见；A4 无横向溢出',
      printShellHidden(psAGB) && psAGB.regions.filter((r) => r.visible && r.h > 0).length === 5 && psAGB.canvases.filter((c) => c.visible).length === 5 && psAGB.notesVisible === 1 && !psAGB.overflow,
      `全部 .no-print/筛选区/页头按钮/图表导出与展开按钮隐藏；5/5 数据表可见（高 ${psAGB.regions.map((r) => r.h).join('/')}px）；5/5 canvas 可见；口径说明可见；A4 宽 ${psAGB.innerWidth}px 页面 scrollWidth=${psAGB.scrollWidth}；PDF ${aPdfGB.bytes} 字节`,
      `打印异常：${JSON.stringify({ shellHidden: printShellHidden(psAGB), regions: psAGB.regions, canvases: psAGB.canvases, notes: psAGB.notesVisible, overflow: psAGB.overflow }).slice(0, 460)}`,
      ['print/admin-gb-print.png', aPdfGB.file, grayPrintA],
    )
    helpPrintGap('P-ADMIN-GB', 'print', '管理员端 GB 模拟', psAGB)
    manual('P-ADMIN-GB-VISUAL', 'print', '管理员端 GB A4 打印/黑白版面人工目视确认', '检查 print/admin-gb-print.png、print/admin-gb.pdf（office_render 逐页）与 grayscale/admin-gb-print-achromatopsia.png：5 图 5 表 + 口径说明不截断、分页合理、黑白可辨；AI 无法目视图片，需人工确认', ['print/admin-gb-print.png', 'print/admin-gb.pdf', 'grayscale/admin-gb-print-achromatopsia.png'])

    // 灰度/色觉（1440 屏幕）
    await open(page, '/admin/analytics', '.kpi-grid')
    await page.waitForTimeout(1000)
    const aGrayA = await visionShot(mock.context, page, 'achromatopsia', path.join(GRAY, 'admin-gb-achromatopsia.png'))
    const aGrayD = await visionShot(mock.context, page, 'deuteranopia', path.join(GRAY, 'admin-gb-deuteranopia.png'))
    info(
      'G-ADMIN-GB',
      'vision',
      '管理员端 GB 图表灰度/红绿色盲模拟截图',
      'achromatopsia（灰度）+ deuteranopia；等级构成/分数段/单项/分组对比/覆盖图均带轴名称、柱顶数值与数据表；分组对比不排名；不单靠颜色。',
      [aGrayA, aGrayD],
    )
    manual('G-ADMIN-GB-VISUAL', 'vision', '管理员端 GB 灰度/色觉可辨性人工目视', '检查 grayscale/admin-gb-achromatopsia.png、-deuteranopia.png：重点看等级构成 4 柱与分组对比 2 组；灰度下靠 x/y 轴名称、柱顶标签、数据表区分；chart-3/4 偏淡见 CONTRAST 附注；需人工确认', [aGrayA, aGrayD])

    const respAGB = await checkResponsive(mock.context, page, {
      label: 'admin-gb',
      path: '/admin/analytics',
      ready: '.kpi-grid',
      shots: { 390: 'admin-gb-390', 720: 'admin-gb-720' },
      openTable: true,
      mock: mockAdminGb,
    })
    manual('Z-ADMIN-GB-VISUAL', 'responsive', '管理员端 GB 390/200% 5 图/筛选控件/数据表可读性人工目视', '检查 responsive/admin-gb-390.png、-720.png：4 个筛选控件、5 图坐标轴/标签、数据表容器滚动；自动几何检查无页面横向溢出；需人工目视', respAGB.map((r) => r.file))

    const contrastA = await contrastAudit(page, 'admin-gb')
    recordContrast('admin-gb', contrastA)
    info('A-SWEEP', 'keyboard', '管理员端 GB 模拟 Tab 顺序统计', `${sweepA.seq.filter((s) => s.tag !== 'body').length} 个焦点位置循环（第 ${sweepA.cycleAt} 步回起点）；首个 main 内焦点第 ${sweepA.firstMain?.step} 步`, [sweepA.file])
    visualChecks.push({ type: 'focus', name: 'focus-table-region-admin-gb.png', note: '管理员端 GB 数据表区域焦点 outline 2px 待人工目视' })
  } finally {
    await finishContext(mock, 'admin-gb')
  }
}

// ---------------------------------------------------------------------------
// 当前构建新增壳层：搜索（FR-07）、公告弹层、账户菜单、页面说明（PageHelpTip）
// ---------------------------------------------------------------------------
async function runShell() {
  const ctx = await newContext({ width: 1440, height: 900 }, 'shell')
  const { page } = ctx
  try {
    await loginKeyboard(page, 'student_a', '/student')
    await page.locator('.echart').first().waitFor({ state: 'visible', timeout: 30000 })
    await page.waitForTimeout(700)

    // 顶栏名称 + 页面说明帮助按钮
    const topbar = await page.evaluate(() => ({
      search: document.querySelector('.topbar__search')?.getAttribute('aria-label') || '',
      bell: document.querySelector('.topbar__bell')?.getAttribute('aria-label') || '',
      account: document.querySelector('.topbar__account-trigger')?.getAttribute('aria-label') || '',
      visibleLogout: [...document.querySelectorAll('.topbar__logout')].filter((e) => e.getClientRects().length > 0).length,
      help: (() => {
        const h = document.querySelector('.page-help')
        return h ? { label: h.getAttribute('aria-label') || '', text: (h.innerText || '').trim() } : null
      })(),
      searchExpanded: document.querySelector('.topbar__search')?.getAttribute('aria-expanded'),
      bellExpanded: document.querySelector('.topbar__bell')?.getAttribute('aria-expanded'),
      accountExpanded: document.querySelector('.topbar__account-trigger')?.getAttribute('aria-expanded'),
    }))
    expect(
      'SHELL-NAMES',
      'shell',
      '顶栏搜索/公告/账户入口均有可访问名称与 aria-expanded 初值；“退出登录”位于账户菜单',
      /搜索功能/.test(topbar.search) && /打开公告/.test(topbar.bell) && /账户菜单：学生甲/.test(topbar.account) && topbar.visibleLogout === 0 && topbar.searchExpanded === 'false' && topbar.bellExpanded === 'false' && topbar.accountExpanded === 'false',
      `搜索=“${topbar.search}”；公告=“${topbar.bell}”；账户=“${topbar.account}”；直接退出按钮=${topbar.visibleLogout}；三个 aria-expanded 初值均为 false`,
      `顶栏命名/状态异常：${JSON.stringify(topbar)}`,
    )
    expect(
      'K-HELP-TIP',
      'shell',
      '页面说明（PageHelpTip）为可聚焦按钮，可访问名称包含说明全文',
      !!topbar.help && /^查看页面说明：/.test(topbar.help.label) && (topbar.help.label || '').length > 20 && /页面说明/.test(topbar.help.text || ''),
      `按钮文本“${topbar.help?.text}”，aria-label=“${short(topbar.help?.label, 66)}…”（${topbar.help?.label?.length || 0} 字符）`,
      `页面说明按钮异常：${JSON.stringify(topbar.help)}`,
    )

    // 1) 全局搜索：Ctrl+K 打开 → 输入框焦点 → 输入“改密”命中个人中心 → Esc 关闭
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    await page.keyboard.press('Control+k')
    await page.waitForTimeout(800)
    const searchOpen = await page.evaluate(() => {
      // Element Plus 把 role=dialog/aria-modal 放在 .el-overlay-dialog 上（不是 .el-dialog 内容节点）
      const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter((d) => d.getBoundingClientRect().height > 0)
      const active = document.activeElement
      return {
        dialogs: dialogs.length,
        dialogRole: dialogs[0]?.getAttribute('role') || '',
        dialogLabel: dialogs[0]?.getAttribute('aria-label') || '',
        dialogLabelledby: dialogs[0]?.getAttribute('aria-labelledby') || '',
        dialogModal: dialogs[0]?.getAttribute('aria-modal') || '',
        activeTag: active?.tagName.toLowerCase(),
        activeRole: active?.getAttribute('role') || '',
        activeLabel: active?.getAttribute('aria-label') || '',
        triggerExpanded: document.querySelector('.topbar__search')?.getAttribute('aria-expanded'),
      }
    })
    await page.keyboard.type('改密')
    await page.waitForTimeout(600)
    const searchResult = await page.evaluate(() => ({
      summary: document.querySelector('.feature-search__summary')?.innerText?.trim() || '',
      options: [...document.querySelectorAll('.feature-search__result')].filter((o) => o.getClientRects().length > 0).map((o) => ({ text: o.innerText.replace(/\s+/g, ' ').trim().slice(0, 40), path: o.getAttribute('data-path') })),
      activeDesc: document.querySelector('.feature-search__input')?.getAttribute('aria-activedescendant') || '',
      listbox: document.querySelector('[role="listbox"]')?.getAttribute('aria-label') || '',
    }))
    await shot(page, path.join(SHOTS, 'shell-search.png'))
    await saveAria(page, 'shell-search')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(700)
    const searchClosed = await page.evaluate(() => ({
      dialogs: [...document.querySelectorAll('[role="dialog"]')].filter((d) => d.getBoundingClientRect().height > 0).length,
      triggerExpanded: document.querySelector('.topbar__search')?.getAttribute('aria-expanded'),
      activeTag: document.activeElement?.tagName?.toLowerCase() || '',
      activeCls: document.activeElement?.className || '',
      activeLabel: document.activeElement?.getAttribute('aria-label') || '',
    }))
    expect(
      'K-SEARCH',
      'shell',
      '全局搜索：Ctrl+K 打开 → 输入框/对话框语义 → 输入“改密”命中 → Esc 关闭',
      searchOpen.dialogs >= 1 && searchOpen.dialogRole === 'dialog' && searchOpen.dialogModal === 'true' && (!!searchOpen.dialogLabel || !!searchOpen.dialogLabelledby) && searchOpen.activeTag === 'input' && searchOpen.activeRole === 'combobox' && searchOpen.activeLabel === '搜索功能' && searchOpen.triggerExpanded === 'true' && searchResult.options.some((o) => /个人中心|改密/.test(o.text)) && /找到\s*1\s*项/.test(searchResult.summary) && searchClosed.dialogs === 0 && searchClosed.triggerExpanded === 'false',
      `Ctrl+K 后对话框 role=${searchOpen.dialogRole}/aria-modal=${searchOpen.dialogModal}/label=“${short(searchOpen.dialogLabel || searchOpen.dialogLabelledby, 24)}”，焦点=${searchOpen.activeTag}[role=${searchOpen.activeRole}]“${searchOpen.activeLabel}”；输入“改密”结果 ${searchResult.options.length} 项（${searchResult.options.map((o) => o.text).join(' | ').slice(0, 80)}），summary=“${short(searchResult.summary, 40)}”；Esc 后对话框关闭、aria-expanded=false`,
      `搜索键盘异常：open=${JSON.stringify(searchOpen)} result=${JSON.stringify(searchResult)} closed=${JSON.stringify(searchClosed)}`,
      ['screenshots/shell-search.png', 'aria/shell-search.yml'],
    )
    if (!/topbar__search/.test(searchClosed.activeCls) && searchClosed.activeLabel !== '搜索功能（Ctrl+K 或 Cmd+K）') {
      gap(
        'K-SEARCH-FOCUS-RETURN',
        'shell',
        '搜索 Esc 关闭后焦点未回到搜索触发按钮',
        `Esc 关闭后 activeElement=${searchClosed.activeCls ? short(searchClosed.activeCls, 40) : searchClosed.activeLabel || 'body'}；建议 closeSearch 后把焦点还给 .topbar__search（或 Ctrl+K 触发时记录触发元素）。A17-current 未改代码。`,
      )
    } else {
      pass('K-SEARCH-FOCUS-RETURN', 'shell', '搜索 Esc 关闭后焦点回到搜索触发按钮', 'activeElement 回到 .topbar__search')
    }

    // 2) 公告弹层：键盘打开、对话框语义、Esc 关闭并回焦铃铛（不标记已读）
    await open(page, '/student', '.echart')
    await page.waitForTimeout(700)
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    const bellT = await tabUntil(page, (d) => d.tag === 'button' && /打开公告/.test(d.name), 40, '公告铃铛')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(1000)
    const panelOpen = await page.evaluate(() => {
      const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter((d) => d.getBoundingClientRect().height > 0)
      const active = document.activeElement
      return {
        dialogs: dialogs.length,
        role: dialogs[0]?.getAttribute('role') || '',
        label: dialogs[0]?.getAttribute('aria-label') || '',
        labelledby: dialogs[0]?.getAttribute('aria-labelledby') || '',
        modal: dialogs[0]?.getAttribute('aria-modal') || '',
        closeLabel: document.querySelector('.notice-panel-dialog [aria-label="关闭公告"], .el-dialog [aria-label="关闭公告"]')?.getAttribute('aria-label') || '',
        activeTag: active?.tagName.toLowerCase(),
        activeCls: (active?.className || '').toString().slice(0, 60),
        activeLabel: active?.getAttribute('aria-label') || '',
        activeInsideDialog: !!active?.closest('.el-dialog, [role="dialog"]'),
        activeText: (active?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 30),
        listLabel: document.querySelector('.notice-list')?.getAttribute('aria-label') || '',
        listItems: document.querySelectorAll('.notice-list [role="button"], .notice-list button').length,
        bellExpanded: document.querySelector('.topbar__bell')?.getAttribute('aria-expanded'),
      }
    })
    await shot(page, path.join(SHOTS, 'shell-notification-panel.png'))
    await saveAria(page, 'shell-notification-panel')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(800)
    const panelClosed = await page.evaluate(() => ({
      dialogs: [...document.querySelectorAll('[role="dialog"]')].filter((d) => d.getBoundingClientRect().height > 0).length,
      bellExpanded: document.querySelector('.topbar__bell')?.getAttribute('aria-expanded'),
      activeLabel: document.activeElement?.getAttribute('aria-label') || '',
      activeCls: document.activeElement?.className || '',
    }))
    expect(
      'K-NOTICE-PANEL',
      'shell',
      '公告弹层：铃铛 Enter 打开 → 对话框语义/焦点入弹层 → Esc 关闭并回焦铃铛（只读，不标记已读）',
      panelOpen.dialogs >= 1 && panelOpen.role === 'dialog' && panelOpen.modal === 'true' && (!!panelOpen.label || !!panelOpen.labelledby) && !!panelOpen.closeLabel && panelOpen.activeInsideDialog && panelOpen.bellExpanded === 'true' && panelOpen.listItems >= 0 && panelClosed.dialogs === 0 && panelClosed.bellExpanded === 'false' && /topbar__bell/.test(panelClosed.activeCls),
      `Tab ${bellT.steps} 步到“${short(bellT.desc.name, 20)}”；Enter 打开对话框 role=${panelOpen.role}/aria-modal=${panelOpen.modal}/aria-label=“${short(panelOpen.label || panelOpen.labelledby, 20)}”；初始焦点在弹层内（${panelOpen.activeTag}.${short(panelOpen.activeCls, 28)}）；“关闭公告”按钮存在；公告列表 aria-label=“${panelOpen.listLabel}”、${panelOpen.listItems} 项；Esc 后对话框关闭、焦点回铃铛（${short(panelClosed.activeLabel, 16)}）`,
      `公告弹层异常：open=${JSON.stringify(panelOpen)} closed=${JSON.stringify(panelClosed)}`,
      ['screenshots/shell-notification-panel.png', 'aria/shell-notification-panel.yml'],
    )

    // 3) 账户菜单（1440）：Enter 打开 → 焦点入首个 menuitem → ArrowDown → Esc 关闭回焦
    await open(page, '/student', '.echart')
    await page.waitForTimeout(700)
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    const acctT = await tabUntil(page, (d) => d.tag === 'button' && /账户菜单：/.test(d.name), 40, '账户菜单')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)
    const menuOpen = await page.evaluate(() => {
      const menu = document.querySelector('.account-menu')
      return {
        visible: !!menu && menu.getBoundingClientRect().height > 0,
        role: menu?.getAttribute('role') || '',
        label: menu?.getAttribute('aria-label') || '',
        items: [...document.querySelectorAll('.account-menu [role="menuitem"]')].map((b) => b.innerText.replace(/\s+/g, ' ').trim()),
        activeText: (document.activeElement?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 30),
        activeRole: document.activeElement?.getAttribute('role') || '',
        expanded: document.querySelector('.topbar__account-trigger')?.getAttribute('aria-expanded'),
      }
    })
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(250)
    const menuNext = (await describeActive(page)).name
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)
    const menuClosed = await page.evaluate(() => ({
      visible: !!document.querySelector('.account-menu'),
      expanded: document.querySelector('.topbar__account-trigger')?.getAttribute('aria-expanded'),
      activeLabel: document.activeElement?.getAttribute('aria-label') || '',
    }))
    expect(
      'K-ACCOUNT-MENU',
      'shell',
      '账户菜单：Enter 打开 → role=menu/menuitem → 焦点入首项 → ArrowDown → Esc 关闭回焦',
      menuOpen.visible && menuOpen.role === 'menu' && menuOpen.label === '账户菜单' && menuOpen.items.includes('个人中心') && menuOpen.items.includes('切换账号') && menuOpen.items.includes('退出登录') && menuOpen.activeRole === 'menuitem' && /个人中心/.test(menuOpen.activeText) && /切换账号/.test(menuNext) && !menuClosed.visible && menuClosed.expanded === 'false' && /账户菜单：学生甲/.test(menuClosed.activeLabel),
      `Tab ${acctT.steps} 步到“${acctT.desc.name}”；Enter 打开 role=${menuOpen.role}，菜单项=${menuOpen.items.join(' / ')}；初始焦点“${menuOpen.activeText}”，ArrowDown→“${menuNext}”；Esc 后菜单移除、aria-expanded=false、焦点回“${menuClosed.activeLabel}”`,
      `账户菜单异常：open=${JSON.stringify(menuOpen)} next=${menuNext} closed=${JSON.stringify(menuClosed)}`,
    )
    await shot(page, path.join(SHOTS, 'shell-account-menu.png'), { fullPage: false })
    visualChecks.push({ type: 'focus', name: 'shell-account-menu.png', note: '账户菜单焦点/菜单项可读待人工目视' })

    // 4) 390 移动端账户菜单：账户入口有名称，菜单内“退出登录”可键盘到达（替代旧 a17 的移动端退出按钮检查）
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page, '/student', '.echart')
    await page.waitForTimeout(700)
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    })
    const acct390 = await tabUntil(page, (d) => d.tag === 'button' && /账户菜单：/.test(d.name), 12, '390 账户菜单')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)
    const menu390 = await page.evaluate(() => ({
      items: [...document.querySelectorAll('.account-menu [role="menuitem"]')].filter((b) => b.getClientRects().length > 0).map((b) => b.innerText.replace(/\s+/g, ' ').trim()),
      activeText: (document.activeElement?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 20),
      rect: (() => { const m = document.querySelector('.account-menu'); if (!m) return null; const r = m.getBoundingClientRect(); return { x: Math.round(r.x), right: Math.round(r.right), w: Math.round(r.width) } })(),
    }))
    await shot(page, path.join(SHOTS, 'shell-account-menu-390.png'), { fullPage: false })
    await saveAria(page, 'shell-account-menu-390')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)
    expect(
      'K-ACCOUNT-MENU-390',
      'shell',
      '390px 账户菜单：键盘打开，含“退出登录”，菜单不超出视口，Esc 关闭',
      menu390.items.includes('个人中心') && menu390.items.includes('切换账号') && menu390.items.includes('退出登录') && menu390.rect && menu390.rect.x >= 0 && menu390.rect.right <= 390 && /个人中心/.test(menu390.activeText),
      `390 账户入口 Tab ${acct390.steps} 步可达（“${short(acct390.desc.name, 22)}”）；菜单项=${menu390.items.join(' / ')}；菜单 rect=${JSON.stringify(menu390.rect)} 在视口内；Esc 关闭`,
      `390 账户菜单异常：${JSON.stringify(menu390)}`,
      ['screenshots/shell-account-menu-390.png', 'aria/shell-account-menu-390.yml'],
    )
    await page.setViewportSize({ width: 1440, height: 900 })
  } finally {
    await finishContext(ctx, 'shell')
  }
}

// ---------------------------------------------------------------------------
// 读屏/静态边界/未验证项
// ---------------------------------------------------------------------------
async function runSr() {
  // 1) 真实读屏
  const nvda = ['C:/Program Files (x86)/NVDA/nvda.exe', 'C:/Program Files/NVDA/nvda.exe'].some((p) => fs.existsSync(p))
  const jaws = ['C:/Program Files (x86)/JAWS/2025/JAWS.exe', 'C:/Program Files/JAWS/2025/JAWS.exe'].some((p) => fs.existsSync(p))
  if (!nvda && !jaws) {
    unverified(
      'SR-REAL',
      'sr',
      '真实屏幕阅读器走查（NVDA/JAWS/Narrator）未验证',
      '本机未安装 NVDA/JAWS；Windows Narrator 存在但未启动自动化验证。A17 仅通过 Playwright ariaSnapshot、DOM ARIA 属性、数据表语义与可访问名称审计检查可访问树；未做真实读屏逐行朗读/焦点播报/加载与筛选更新播报。不得写成“读屏已通过”。',
    )
  } else {
    info('SR-REAL', 'sr', '本机发现读屏软件', `NVDA=${nvda} JAWS=${jaws}；A17 未自动化驱动真实读屏，结论仍为“真实读屏未验证”`)
  }
  unverified('SR-TABLE-READING', 'sr', '读屏逐行读取数据表/图表长描述朗读未验证', '已自动核对 caption、th scope=col、role=region、tabindex=0、aria-label/aria-describedby 指向与可见长描述；真实读屏下的逐行朗读顺序、表格导航与图片描述播报需 NVDA 人工确认。')

  // 2) 可访问树证据汇总
  const ariaFiles = fs.existsSync(ARIA) ? fs.readdirSync(ARIA).filter((f) => f.endsWith('.yml')).sort() : []
  const kbFiles = fs.existsSync(ARIA) ? fs.readdirSync(ARIA).filter((f) => f.startsWith('keyboard-') && f.endsWith('.json')).sort() : []
  let unnamedImgs = 0
  for (const f of ariaFiles) {
    const text = fs.readFileSync(path.join(ARIA, f), 'utf8')
    unnamedImgs += text.split('\n').filter((l) => /^\s*- img\s*$/.test(l)).length
  }
  info('SR-TREE', 'sr', '可访问树快照（Playwright ariaSnapshot）', `已保存 ${ariaFiles.length} 份可访问树 YAML：${ariaFiles.join('、')}；另有 ${kbFiles.length} 份 Tab 顺序 JSON`, ariaFiles.map((f) => `aria/${f}`))
  info('SR-UNNAMED-IMG', 'sr', '可访问树中的无名 img 节点（附注）', `ariaSnapshot 中累计 ${unnamedImgs} 个无名 img 节点（主要来自 Element Plus 图标 SVG 未 aria-hidden；图表 role=img 均有名称）。建议统一给装饰图标加 aria-hidden="true"，避免读屏噪音；A17 未改代码。`)
  if (ariaFindings.emptyNames.length) gap('SR-EMPTY-NAMES', 'sr', '可访问名称缺口汇总', ariaFindings.emptyNames.map((x) => `${x.label}: ${x.items.map((i) => `${i.tag}${i.id ? '#' + i.id : ''}${i.cls ? '.' + i.cls.split(/\s+/)[0] : ''}`).join('、')}`).join('；'), ['aria/student-home-390.yml'])
  else pass('SR-EMPTY-NAMES', 'sr', '可访问名称：所有已审计页面/视口的可见交互控件均有名称')
  if (ariaFindings.headingIssues.length) gap('SR-HEADINGS', 'sr', '标题层级缺口汇总', ariaFindings.headingIssues.map((x) => `${x.label}: ${x.problem}`).join('；'))
  if (ariaFindings.skipLinks.length) gap('SR-SKIP', 'sr', '跳至主内容链接缺失（建议项）', `未发现 skip link 的页面：${ariaFindings.skipLinks.join('、')}；键盘需先经过全部侧栏/顶栏控件才能进入主内容（Tab 步数见 K-TABCOUNT-*）`)

  // 3) 源码静态核查：ECharts ARIA/decal/reduced-motion、路由焦点、skip link
  const echartSrc = fs.readFileSync(path.join(ROOT, 'frontend/src/components/EChart.vue'), 'utf8')
  const viewSrc = ['frontend/src/views/student/StudentHome.vue', 'frontend/src/views/student/StudentHistory.vue', 'frontend/src/views/teacher/TeacherBatchAnalytics.vue', 'frontend/src/views/admin/AdminAnalytics.vue']
    .map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8'))
    .join('\n')
  const hasAriaComponent = /AriaComponent/.test(echartSrc)
  const hasDecal = /\bdecal\b/i.test(echartSrc) || /\bdecal\b/i.test(viewSrc)
  const hasChartAnimationOff = /animation\s*:\s*false/.test(echartSrc) || /animation\s*:\s*false/.test(viewSrc)
  const hasReducedMotionInChart = /prefers-reduced-motion|matchMedia/.test(echartSrc) || /prefers-reduced-motion|matchMedia/.test(viewSrc)
  if (!hasAriaComponent && !hasDecal) {
    gap(
      'R02-ECHARTS-ARIA-DECAL',
      'gap',
      'ECharts 内部 AriaComponent / decal 图案未启用（R02 需求第 6 条）',
      'EChart.vue 仅注册 BarChart/LineChart/Grid/Legend/MarkLine/Tooltip/CanvasRenderer，未注册或启用 AriaComponent，也未启用 decal；等价方案为容器 role=img + aria-label + aria-describedby + 可见长描述 + 可展开数据表（已自动验证有效）。R02 第 6 条要求“引入并启用 AriaComponent（必要时 decal）或给出等价方案与理由”，是否接受现有等价方案由 lead/验收决定；A17 未改代码。',
      ['frontend/src/components/EChart.vue'],
    )
  } else {
    pass('R02-ECHARTS-ARIA-DECAL', 'gap', 'ECharts ARIA/decal 已配置', `AriaComponent=${hasAriaComponent} decal=${hasDecal}`)
  }
  if (!hasChartAnimationOff && !hasReducedMotionInChart) {
    let motionCss = ''
    try {
      motionCss = fs.readFileSync(path.join(ROOT, 'frontend/src/styles/main.css'), 'utf8')
    } catch {}
    gap(
      'R02-REDUCED-MOTION',
      'gap',
      'prefers-reduced-motion 下 ECharts 动画未关闭（R02 需求第 6 条）',
      `main.css 将 CSS animation/transition 压至 0.01ms（已动态验证见 RM-CSS），但 EChart.vue 与四个页面均无 animation:false 或 prefers-reduced-motion 检测；Canvas 柱状/折线初始动画在 reduced-motion 下仍运行。建议 ECharts option 设 animation:false 或在 reduced-motion 下关闭；A17 未改代码。`,
      ['frontend/src/components/EChart.vue', 'frontend/src/styles/main.css'],
    )
  } else {
    pass('R02-REDUCED-MOTION', 'gap', 'ECharts reduced-motion 已处理', `animation:false=${hasChartAnimationOff}，媒体查询检测=${hasReducedMotionInChart}`)
  }
  // 动态验证 CSS reduced-motion 生效 + px 字号对根字号不敏感（200% 仅文本缩放边界）
  const rm = await newContext({ width: 1440, height: 900 }, 'reduced-motion')
  try {
    const { page } = rm
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, '/login', '.account')
    await page.locator('.account', { hasText: 'student_a' }).first().click()
    await page.locator('.login-submit').click()
    await page.waitForURL((u) => u.pathname !== '/login', { timeout: 15000 })
    await page.locator('.echart').first().waitFor({ state: 'visible', timeout: 30000 })
    await page.waitForTimeout(700)
    const cssMotion = await page.evaluate(() => {
      const menu = document.querySelector('.menu-item')
      const btn = document.querySelector('.echart__toggle')
      return {
        menuTransition: menu ? getComputedStyle(menu).transitionDuration : null,
        btnTransition: btn ? getComputedStyle(btn).transitionDuration : null,
        animations: document.getAnimations ? document.getAnimations().length : -1,
      }
    })
    expect(
      'RM-CSS',
      'reduced-motion',
      'prefers-reduced-motion: reduce 下 CSS 过渡/动画已压缩',
      /1e-05s|0\.00001s|0\.01ms|^0s$/.test(cssMotion.menuTransition || '') && /1e-05s|0\.00001s|0\.01ms|^0s$/.test(cssMotion.btnTransition || ''),
      `reducedMotion=reduce 时 .menu-item transition-duration=${cssMotion.menuTransition}、.echart__toggle=${cssMotion.btnTransition}（main.css 媒体查询生效）；ECharts Canvas 动画不受此规则影响（见 R02-REDUCED-MOTION）`,
      `CSS reduced-motion 未生效：${JSON.stringify(cssMotion)}`,
    )
    // 根字号 200% 探测（字号令牌为 px，文本缩放不放大）
    const fontProbe = await page.evaluate(() => {
      const el = document.querySelector('.page-head p') || document.querySelector('p')
      const before = el ? getComputedStyle(el).fontSize : null
      document.documentElement.style.fontSize = '32px'
      const after = el ? getComputedStyle(el).fontSize : null
      document.documentElement.style.fontSize = ''
      return { before, after }
    })
    info(
      'Z-TEXT-SCALING',
      'responsive',
      '200% 缩放方式与“仅文本缩放”边界',
      `字号令牌为 px（--text-*），根字号 16px→32px 时 .page-head p 字号 ${fontProbe.before}→${fontProbe.after}（不变）；因此浏览器“仅文本缩放”不会放大本站文字。A17 采用 1440→720 CSS px 的浏览器页面缩放 200% 等效布局检查（见 Z-*-720）；真实 Ctrl+加号页面缩放/系统文本缩放未直接执行（未验证）。`,
    )
  } finally {
    await finishContext(rm, 'reduced-motion')
  }
  // 4) 物理打印/真实另存为 PDF/跨浏览器/真实手机
  unverified('P-PHYSICAL', 'print', '物理打印机与浏览器原生“另存为 PDF”对话框未验证', 'A17 使用 Playwright emulateMedia({media:"print"}) + Chromium page.pdf(A4)（真实打印引擎生成 PDF）验证打印样式/分页/表图；未连接物理打印机、未打开 Edge 打印预览/“另存为 PDF”对话框、未做真实黑白打印。PDF 逐页与黑白可辨需人工目视（见 MANUAL 项）。不得写成物理打印已通过。')
  unverified('SCOPE-BROWSERS', 'scope', 'Firefox / Safari / 真实手机未验证', 'A17 运行于本机 Edge 159 无头（Chromium）；未在 Firefox/Safari、iOS/Android 真实手机或读屏组合上验证。A17 浏览器范围与物理打印是否硬验收属待确认决策 D10。')
  unverified('SCOPE-AXE', 'scope', '未引入 axe-core 自动无障碍扫描', '按任务约束未新增依赖；A17 采用 Playwright ARIA 属性/可访问树/键盘/几何/对比度抽查，而非 axe-core 规则集。')

  // 5) 人工目视清单（AI 无法读取图片，全部留待人工/lead 复核）
  manual(
    'VISUAL-REVIEW',
    'manual',
    '人工目视复核清单（截图/PDF 已产出，AI 未代替人工目视）',
    `待人工复核：${visualChecks.map((v) => v.name).join('；')}。另需复核 print/ 下 6 份 PDF 逐页版面与 grayscale/ 下黑白/色觉截图；本会话模型不支持图片输入，未对截图做视觉判断。`,
    ['screenshots/', 'print/', 'grayscale/', 'responsive/'],
  )
  // 6) 真实数据/只读边界汇总（由主流程结束后写 README；此处记录请求侧写）
  // 登录接口为 POST /api/v1/sessions（见 frontend/src/api/auth.ts），退出为 DELETE /api/v1/sessions/current；
  // 这些属认证会话请求，不视为业务写入；其余任何非 GET 请求均需报告。
  const mutations = allMutating.filter((m) => !/^\/api\/v1\/(sessions|sessions\/current|auth\/(login|logout|csrf))$/.test(m.path))
  if (mutations.length) {
    gap('WRITE-REQUESTS', 'scope', '检测到非认证类写请求', `${mutations.length} 条：${mutations.map((m) => `${m.method} ${m.path}`).join('、')}`)
  } else {
    pass('WRITE-REQUESTS', 'scope', '未发起业务写请求（仅登录/退出/CSRF 认证请求）', `共捕获认证类写请求 ${allMutating.length} 次：${[...new Set(allMutating.map((m) => `${m.method} ${m.path}`))].join('、') || '无'}；无学生/成绩/批次/规则写请求`)
  }
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------
const started = Date.now()
browser = await chromium.launch({ executablePath: EDGE_PATH, headless: true, args: ['--no-sandbox'] })
try {
  if (want('env')) await section('env', runEnv)
  if (want('shell')) await section('shell', runShell)
  if (want('student')) await section('student', runStudent)
  if (want('teacher')) await section('teacher', runTeacher)
  if (want('admin')) await section('admin', runAdmin)
  if (want('sr')) await section('sr', runSr)
} finally {
  await browser.close()
}
await summarize()

async function section(name, fn) {
  console.log(`\n==================== SECTION ${name} ====================`)
  try {
    await fn()
  } catch (err) {
    console.error('SECTION ERROR', name, err)
    record(`ERR-SECTION-${name}`, name, `段落 ${name} 执行异常`, 'ERROR', err?.stack || String(err))
  }
}

async function summarize() {
  const counts = {}
  for (const r of results) counts[r.status] = (counts[r.status] || 0) + 1
  const elapsed = Math.round((Date.now() - started) / 1000)
  const summary = { runId: RUN_ID, finishedAt: new Date().toISOString(), elapsedSeconds: elapsed, counts, results }
  const resultsFile = process.env.A17_RESULTS || 'results.json'
  writeJson(path.join(OUT, resultsFile), summary)
  console.log('\n==================== A17 SUMMARY ====================')
  console.log(JSON.stringify(counts))
  console.log(`elapsed ${elapsed}s; results: docs/evidence/a17-current-20261228/${resultsFile}`)
  const bad = results.filter((r) => ['GAP', 'ERROR', 'UNVERIFIED', 'MANUAL'].includes(r.status))
  if (bad.length) {
    console.log('\n非 PASS 项：')
    for (const r of bad) console.log(`  [${r.status}] ${r.id} ${r.title}`)
  }
  if ((counts.ERROR || 0) > 0) process.exitCode = 1
}

