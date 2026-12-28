/**
 * FR-08 体测组织进度与教师工作量 —— live 浏览器 E2E（真实 18080，经 5173 代理）
 *
 * 与 2026-12-28 的 19 项路由 mock 证据不同：本脚本不注册任何 page.route，
 * 浏览器实际请求 /api/v1/analytics/admin/teacher-workload 与 /api/v1/batches；
 * 同时以同一登录会话直接 GET 18080，将浏览器实返与独立直连结果做深比较，
 * 以证明页面数据来自真实接口而不是 mock。
 *
 * 只读边界：
 *   - 业务接口仅允许 GET；唯一允许的写请求是登录 POST /api/v1/sessions，
 *     以及允许的 CSRF GET。脚本不调用模型/高德，不写数据库/业务数据。
 *   - 不执行 git 写操作；git 仅用于运行环境的只读快照。
 *
 * 运行：
 *   <DSH_NODE> tests/e2e/admin_teacher_workload_flow.mjs
 * 可选环境变量：
 *   HC_FRONTEND（默认 http://127.0.0.1:5173）
 *   HC_BACKEND （默认 http://127.0.0.1:18080）
 *   EDGE_PATH  （默认自动查找本机 Edge/Chrome）
 *
 * 输出（每次运行覆写本目录内同名产物）：
 *   docs/evidence/fr08-live-20261228/
 *     result.json   检查项、API 请求/响应、console/pageerror、页面对照、未覆盖
 *     run.log       运行日志
 *     README.md     自动生成的环境、数据口径、限制与结果摘要
 *     fr08-overview-1440-all.png / fr08-overview-390-all.png
 *     fr08-overview-1440-term.png / fr08-overview-390-term.png
 *
 * 退出码：0 = 浏览器断言全部通过（允许已记录的未覆盖项）；1 = 断言失败或被环境阻塞。
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import os from 'node:os'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const OUT = path.join(ROOT, 'docs', 'evidence', 'fr08-live-20261228')
fs.mkdirSync(OUT, { recursive: true })
const RUN_LOG = path.join(OUT, 'run.log')
fs.writeFileSync(RUN_LOG, '')
function log(...parts) {
  const line = parts
    .map((part) => (typeof part === 'string' ? part : JSON.stringify(part)))
    .join(' ')
  console.log(line)
  fs.appendFileSync(RUN_LOG, line + '\n')
}

const FRONTEND = process.env.HC_FRONTEND || 'http://127.0.0.1:5173'
const BACKEND = process.env.HC_BACKEND || 'http://127.0.0.1:18080'
const LOGIN_NAME = 'admin'
const LOGIN_PASSWORD = 'Demo@1234'
const WORKLOAD_PATH = '/api/v1/analytics/admin/teacher-workload'
const BATCHES_PATH = '/api/v1/batches'
const VIEWPORTS = [
  { key: '1440', width: 1440, height: 900 },
  { key: '390', width: 390, height: 844 },
]
const SOURCE_FILES = [
  'frontend/src/views/admin/AdminOpsOverview.vue',
  'frontend/src/api/admin.ts',
  'frontend/src/api/types.ts',
  'frontend/src/utils/analytics.ts',
  'frontend/src/config/featureSearch.ts',
  'frontend/vite.config.ts',
  'backend/src/main/java/com/healthcheck/controller/AnalyticsController.java',
  'backend/src/main/java/com/healthcheck/service/TeacherWorkloadService.java',
  'backend/src/main/java/com/healthcheck/dto/AdminTeacherWorkloadResponse.java',
]
const WORKLOAD_HEADERS = [
  '教师',
  '授权班级',
  '负责批次',
  '覆盖班级',
  '应测',
  '已测（已发布）',
  '待补测',
  '免测通过',
  '完成率',
]
const BATCH_HEADERS = [
  '批次',
  '班级',
  '负责教师',
  '模式 / 规则',
  '应测',
  '已测/已发布',
  '待补测',
  '完成率',
  '状态',
  '上报样例',
]

const RESULT_PATH = path.join(OUT, 'result.json')
const README_PATH = path.join(OUT, 'README.md')
const startedAtDate = new Date()
const checks = []
const liveProof = []
const directBackendRequests = []
const scenarios = []
const warnings = []
const result = {
  task: 'FR-08 live browser E2E (admin teacher workload)',
  runStatus: 'running',
  startedAt: startedAtDate.toISOString(),
  finishedAt: null,
  durationMs: null,
  exitCode: null,
  environment: null,
  warnings,
  checks,
  summary: null,
  liveProof,
  directBackendRequests,
  apiRequests: [],
  consoleErrors: [],
  pageErrors: [],
  unexpectedApiRequests: [],
  requestFailures: [],
  uiSnapshots: [],
  scenarios,
  liveBaseline: null,
  uncovered: [],
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function safeUrl(value) {
  try {
    return new URL(value)
  } catch {
    return null
  }
}

function safePath(value) {
  return safeUrl(value)?.pathname ?? null
}

function stripAnsi(value) {
  return String(value).replace(/\u001b\[[0-9;]*m/g, '')
}

function errorInfo(err) {
  return {
    name: err?.name || 'Error',
    message: stripAnsi(err?.message ? String(err.message) : String(err)).slice(0, 4000),
    code: err?.code ?? null,
    stack: err?.stack ? stripAnsi(String(err.stack)).split('\n').slice(0, 8).join('\n') : null,
  }
}

function normalize(value) {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
}

function sha256File(rel) {
  try {
    return crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex')
  } catch {
    return null
  }
}

function hashSources() {
  return SOURCE_FILES.map((rel) => ({ path: rel, sha256: sha256File(rel) }))
}

function computeSourceChanges(before, after) {
  const byPath = new Map((after || []).map((item) => [item.path, item.sha256]))
  return (before || [])
    .filter((item) => byPath.get(item.path) !== item.sha256)
    .map((item) => ({ path: item.path, before: item.sha256, after: byPath.get(item.path) ?? null }))
}

function runGitText(args, timeout = 15000) {
  // 用文件而非 pipe 捕获输出，避免受限会话下的 stdio pipe EPERM；不写仓库。
  const tmp = path.join(os.tmpdir(), `fr08-git-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.tmp`)
  let fd = null
  try {
    fd = fs.openSync(tmp, 'w')
    execFileSync('git', args, {
      cwd: ROOT,
      stdio: ['ignore', fd, fd],
      windowsHide: true,
      timeout,
    })
    fs.closeSync(fd)
    fd = null
    return fs.readFileSync(tmp, 'utf8')
  } catch {
    if (fd !== null) {
      try {
        fs.closeSync(fd)
      } catch {
        // ignore
      }
    }
    return null
  } finally {
    try {
      fs.unlinkSync(tmp)
    } catch {
      // ignore
    }
  }
}

function readGitHeadFallback() {
  try {
    let head = fs.readFileSync(path.join(ROOT, '.git', 'HEAD'), 'utf8').trim()
    if (!head.startsWith('ref: ')) return head
    const ref = head.slice(5)
    const loose = path.join(ROOT, '.git', ref)
    if (fs.existsSync(loose)) return fs.readFileSync(loose, 'utf8').trim()
    const packed = path.join(ROOT, '.git', 'packed-refs')
    if (fs.existsSync(packed)) {
      const line = fs
        .readFileSync(packed, 'utf8')
        .split(/\r?\n/)
        .find((item) => item.endsWith(` ${ref}`))
      if (line) return line.split(' ')[0]
    }
    return null
  } catch {
    return null
  }
}

function summarizeGitStatus(text) {
  if (text === null) return null
  const lines = text.split(/\r?\n/).filter(Boolean)
  return {
    total: lines.length,
    modified: lines.filter((line) => !line.startsWith('??')).length,
    untracked: lines.filter((line) => line.startsWith('??')).length,
    capturedAt: new Date().toISOString(),
  }
}

function listJarFiles() {
  try {
    return fs
      .readdirSync(path.join(ROOT, 'backend', 'target'))
      .filter((name) => name.endsWith('.jar'))
      .map((name) => {
        const full = path.join(ROOT, 'backend', 'target', name)
        const stat = fs.statSync(full)
        return {
          name,
          size: stat.size,
          lastWriteTime: stat.mtime.toISOString(),
        }
      })
  } catch {
    return []
  }
}

function readPlaywrightVersion() {
  try {
    return JSON.parse(
      fs.readFileSync(path.join(ROOT, 'tests', 'e2e', 'node_modules', 'playwright-core', 'package.json'), 'utf8'),
    ).version
  } catch {
    return null
  }
}

function tcpReachable(host, port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port })
    let settled = false
    const done = (value) => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve(value)
    }
    socket.setTimeout(timeoutMs, () => done(false))
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
  })
}

async function probeHttp(url, timeoutMs = 5000) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
    return {
      url,
      ok: response.ok,
      status: response.status,
      contentType: response.headers.get('content-type'),
    }
  } catch (err) {
    return {
      url,
      ok: false,
      status: null,
      error: err?.message ? String(err.message) : String(err),
    }
  }
}

async function probeServices() {
  const [frontend, backend, proxy, dbReachable] = await Promise.all([
    probeHttp(`${FRONTEND}/`),
    probeHttp(`${BACKEND}/api/v1/auth/csrf`),
    probeHttp(`${FRONTEND}/api/v1/auth/csrf`),
    tcpReachable('127.0.0.1', 3307),
  ])
  return {
    at: new Date().toISOString(),
    frontend,
    backend,
    proxy,
    db: { host: '127.0.0.1', port: 3307, reachable: dbReachable },
  }
}

async function probeServicesWithRetry(maxAttempts = 5, delayMs = 2000) {
  let last = null
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    last = await probeServices()
    if (last.frontend.ok && last.backend.ok && last.proxy.ok) {
      return { ...last, attempts: attempt }
    }
    if (attempt < maxAttempts) {
      log(`服务预检未通过（第 ${attempt}/${maxAttempts} 次），2 秒后重试；不启动/重启任何共享服务`)
      await sleep(delayMs)
    }
  }
  return { ...last, attempts: maxAttempts }
}

function formatRate(rate) {
  if (!rate) return '—'
  let value = Number(rate.value)
  if (!Number.isFinite(value)) {
    const numerator = Number(rate.numerator)
    const denominator = Number(rate.denominator)
    if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) return '—'
    value = numerator / denominator
  }
  return `${(Math.round(value * 1000) / 10).toFixed(1)}%`
}

function percentText(numerator, denominator) {
  if (!Number.isFinite(denominator) || denominator <= 0) return '—'
  return `${(Math.round((numerator / denominator) * 1000) / 10).toFixed(1)}%`
}

function batchMetric(batch, key) {
  const value = batch?.stats?.[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function expectedMetrics(workload) {
  const summary = workload.summary
  return [
    { label: '教师账号数', value: String(summary.teacherCount) },
    { label: '体测批次', value: String(summary.batchCount) },
    { label: '覆盖班级', value: String(summary.classCount) },
    { label: '应测', value: String(summary.expectedCount) },
    { label: '已测（已发布）', value: String(summary.testedCount) },
    { label: '待补测', value: String(summary.pendingMakeupCount) },
    { label: '完成率', value: formatRate(summary.completionRate) },
  ]
}

function expectedTeacherRows(workload) {
  return workload.teachers.map((teacher) => ({
    cells: [
      normalize(`${teacher.displayName} ${teacher.login}${teacher.enabled ? '' : ' 已停用'}`),
      normalize(
        `${teacher.authorizedClassCount} 个 ${
          teacher.authorizedClassNames?.length ? teacher.authorizedClassNames.join('、') : '—'
        }`,
      ),
      String(teacher.batchCount),
      String(teacher.batchClassCount),
      String(teacher.expectedCount),
      String(teacher.testedCount),
      String(teacher.pendingMakeupCount),
      String(teacher.exemptCount),
      formatRate(teacher.completionRate),
    ],
    disabledTag: teacher.enabled === false,
  }))
}

function expectedBatchRows(batches) {
  return batches.map((batch) => ({
    cells: [
      normalize(`${batch.name} ${batch.term}`),
      normalize(batch.className),
      normalize(batch.createdByName || '管理员/未指定'),
      normalize(`${batch.mode === 'FORMAL' ? '正式' : '演示'} · ${batch.ruleSetCode} v${batch.ruleSetVersion}`),
      String(batchMetric(batch, 'expectedCount')),
      String(batchMetric(batch, 'testedCount')),
      String(batchMetric(batch, 'pendingMakeupCount')),
      percentText(batchMetric(batch, 'testedCount'), batchMetric(batch, 'expectedCount')),
      batch.status === 'OPEN' ? '进行中' : batch.status === 'CLOSED' ? '已关闭' : String(batch.status),
      '导出 CSV',
    ],
  }))
}

function safeRequestHeaders(request) {
  const blocked = new Set(['cookie', 'authorization', 'x-xsrf-token', 'x-csrf-token', 'proxy-authorization'])
  try {
    const headers = request.headers()
    const out = {}
    for (const [key, value] of Object.entries(headers)) {
      if (blocked.has(key.toLowerCase())) continue
      out[key] = value
    }
    return out
  } catch {
    return {}
  }
}

function safeResponseHeaders(response) {
  const names = [
    'content-type',
    'cache-control',
    'date',
    'x-content-type-options',
    'x-frame-options',
    'content-length',
    'transfer-encoding',
  ]
  try {
    const headers = response.headers()
    const out = {}
    for (const name of names) {
      if (headers[name]) out[name] = headers[name]
    }
    return out
  } catch {
    return {}
  }
}

function safeFromServiceWorker(response) {
  try {
    return response.fromServiceWorker()
  } catch {
    return null
  }
}

function countApi(entries, predicate) {
  return entries.filter(predicate).length
}

async function waitForApiEntry(apiLog, action, predicate, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const found = [...apiLog].reverse().find((entry) => entry.action === action && predicate(entry))
    if (found) return found
    await sleep(50)
  }
  throw new Error(`未在 API 记录中找到匹配项：action=${action}`)
}

async function settleApiBodies(entries) {
  await Promise.allSettled(
    entries.map(async (entry) => {
      if (entry.bodyPromise) await entry.bodyPromise
      if (entry.serverAddrPromise) await entry.serverAddrPromise
    }),
  )
  for (const entry of entries) {
    delete entry.bodyPromise
    delete entry.serverAddrPromise
  }
}

async function fetchDirect(context, apiPath, term, action, viewport = null) {
  const url = new URL(BACKEND + apiPath)
  if (term) url.searchParams.set('term', term)
  const record = {
    viewport,
    action,
    method: 'GET',
    url: url.toString(),
    status: null,
    contentType: null,
    body: null,
    error: null,
    cookieUsed: false,
    at: new Date().toISOString(),
  }
  try {
    const cookies = await context.cookies()
    const cookieHeader = cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join('; ')
    record.cookieUsed = cookieHeader.length > 0
    const response = await fetch(url, {
      headers: { Cookie: cookieHeader, Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    })
    const text = await response.text()
    let body = null
    try {
      body = JSON.parse(text)
    } catch {
      body = text.slice(0, 1000)
    }
    record.status = response.status
    record.contentType = response.headers.get('content-type')
    record.responseHeaders = {
      'cache-control': response.headers.get('cache-control'),
      date: response.headers.get('date'),
      'x-content-type-options': response.headers.get('x-content-type-options'),
    }
    record.body = body
  } catch (err) {
    record.error = errorInfo(err)
  }
  directBackendRequests.push(record)
  return record
}

function recordLiveProof({ viewport, action, kind, browserEntry, direct }) {
  const deepEqual = browserEntry.body !== null && direct.body !== null && isDeepStrictEqual(browserEntry.body, direct.body)
  const proof = {
    viewport,
    action,
    kind,
    at: new Date().toISOString(),
    browserResponse: {
      url: browserEntry.url,
      status: browserEntry.status,
      contentType: browserEntry.contentType,
      serverAddr: browserEntry.serverAddr ?? null,
      fromServiceWorker: browserEntry.fromServiceWorker,
      body: browserEntry.body,
    },
    directBackend: {
      url: direct.url,
      status: direct.status,
      contentType: direct.contentType,
      body: direct.body,
    },
    deepEqual,
  }
  liveProof.push(proof)
  return proof
}

async function selectTerm(page, term) {
  const wrapper = page.locator('.workload-term__select .el-select__wrapper').first()
  await wrapper.click()
  const option = page
    .locator('.el-select-dropdown:visible .el-select-dropdown__item')
    .filter({ hasText: term })
    .first()
  await option.waitFor({ state: 'visible', timeout: 10000 })
  await option.click()
}

async function waitForWorkloadUi(page, workload) {
  const metrics = expectedMetrics(workload)
  const notes = (workload.notes || []).map(normalize)
  await page.waitForFunction(
    ({ expectedMetrics, expectedNotes, teacherCount }) => {
      const norm = (value) => String(value ?? '').trim().replace(/\s+/g, ' ')
      const actualMetrics = [...document.querySelectorAll('.workload-metrics .workload-metric')].map((el) => ({
        label: norm(el.querySelector('dt')?.innerText),
        value: norm(el.querySelector('dd')?.innerText),
      }))
      if (actualMetrics.length !== expectedMetrics.length) return false
      for (let index = 0; index < expectedMetrics.length; index += 1) {
        if (
          actualMetrics[index].label !== expectedMetrics[index].label ||
          actualMetrics[index].value !== expectedMetrics[index].value
        ) {
          return false
        }
      }
      const rows = document.querySelectorAll('.table-scroll--workload .el-table__body tbody tr')
      if (rows.length !== teacherCount) return false
      if (teacherCount === 0) {
        const text = norm(document.querySelector('.workload-section')?.innerText)
        if (!text.includes('暂无教师数据')) return false
      }
      const actualNotes = [...document.querySelectorAll('.workload-notes li')].map((el) => norm(el.innerText))
      if (actualNotes.length !== expectedNotes.length) return false
      for (let index = 0; index < expectedNotes.length; index += 1) {
        if (actualNotes[index] !== expectedNotes[index]) return false
      }
      return true
    },
    { expectedMetrics: metrics, expectedNotes: notes, teacherCount: workload.teachers.length },
    { timeout: 20000 },
  )
}

async function waitForBatchUi(page, expectedBatches, term) {
  const expectedCount = expectedBatches.length
  const emptyText = term ? '该学期暂无批次' : '暂无批次'
  await page.waitForFunction(
    ({ count, emptyText }) => {
      const rows = document.querySelectorAll('.table-scroll--batches .el-table__body tbody tr')
      if (rows.length !== count) return false
      if (count === 0) {
        const text = document.querySelector('.page')?.innerText || ''
        return text.includes(emptyText)
      }
      return true
    },
    { count: expectedCount, emptyText },
    { timeout: 20000 },
  )
}

async function readUi(page) {
  return page.evaluate(() => {
    const norm = (value) => String(value ?? '').trim().replace(/\s+/g, ' ')
    const text = (el) => norm(el?.innerText)
    const metrics = [...document.querySelectorAll('.workload-metrics .workload-metric')].map((el) => ({
      label: text(el.querySelector('dt')),
      value: text(el.querySelector('dd')),
    }))
    const teacherHeaders = [...document.querySelectorAll('.table-scroll--workload .el-table__header th')]
      .map((th) => text(th))
      .filter(Boolean)
    const teacherRows = [...document.querySelectorAll('.table-scroll--workload .el-table__body tbody tr')].map(
      (tr) => ({
        cells: [...tr.querySelectorAll('td')].map((td) => text(td)),
        disabledTag: Boolean(tr.querySelector('.teacher-disabled-tag')),
      }),
    )
    const batchHeaders = [...document.querySelectorAll('.table-scroll--batches .el-table__header th')]
      .map((th) => text(th))
      .filter(Boolean)
    const batchRows = [...document.querySelectorAll('.table-scroll--batches .el-table__body tbody tr')].map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => text(td)),
    )
    const pageText = document.body.innerText || ''
    return {
      sectionTitle: text(document.querySelector('.workload-section h2')),
      selectedTermLabel: text(document.querySelector('.workload-term__select')),
      termSelectExists: Boolean(document.querySelector('.workload-term__select')),
      metrics,
      teacherHeaders,
      teacherRows,
      notes: [...document.querySelectorAll('.workload-notes li')].map((li) => text(li)),
      batchHeaders,
      batchRows,
      emptyHints: {
        noTeachers: pageText.includes('暂无教师数据'),
        termNoBatches: pageText.includes('该学期暂无批次'),
        noBatches: pageText.includes('暂无批次'),
      },
    }
  })
}

async function measureLayout(page) {
  return page.evaluate(() => ({
    innerWidth: window.innerWidth,
    docScrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    containers: [...document.querySelectorAll('.table-scroll')].map((el) => ({
      className: String(el.className),
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      overflowX: getComputedStyle(el).overflowX,
    })),
  }))
}

function summaryMatches(workload, view) {
  const expected = expectedMetrics(workload)
  const issues = []
  if (view.metrics.length !== expected.length) {
    issues.push(`指标数量不一致：API ${expected.length}，页面 ${view.metrics.length}`)
  }
  const length = Math.max(expected.length, view.metrics.length)
  for (let index = 0; index < length; index += 1) {
    const expectedItem = expected[index]
    const actualItem = view.metrics[index]
    if (!expectedItem || !actualItem) continue
    if (expectedItem.label !== actualItem.label || expectedItem.value !== actualItem.value) {
      issues.push(
        `第 ${index + 1} 个汇总指标不一致：期望 ${expectedItem.label}=${expectedItem.value}，页面 ${
          actualItem.label
        }=${actualItem.value}`,
      )
    }
  }
  return { ok: issues.length === 0, expected, actual: view.metrics, issues }
}

function notesMatch(workload, view) {
  const expected = (workload.notes || []).map(normalize)
  const actual = view.notes.map(normalize)
  if (expected.length !== actual.length) {
    return { ok: false, expected, actual, issues: [`口径说明数量不一致：API ${expected.length}，页面 ${actual.length}`] }
  }
  const issues = []
  expected.forEach((item, index) => {
    if (item !== actual[index]) {
      issues.push(`口径说明第 ${index + 1} 条不一致：期望 "${item}"，页面 "${actual[index]}"`)
    }
  })
  return { ok: issues.length === 0, expected, actual, issues }
}

function teachersMatch(workload, view) {
  const issues = []
  const expectedRows = expectedTeacherRows(workload)
  if (workload.teachers.length === 0) {
    if (view.teacherRows.length !== 0) issues.push('API teachers 为空但页面仍渲染教师行')
    if (view.teacherHeaders.length !== 0) issues.push('API teachers 为空但页面仍有教师表头')
    if (!view.emptyHints.noTeachers) issues.push('API teachers 为空但页面未显示“暂无教师数据”')
    return { ok: issues.length === 0, expectedRows, actualRows: view.teacherRows, issues }
  }
  if (JSON.stringify(view.teacherHeaders) !== JSON.stringify(WORKLOAD_HEADERS)) {
    issues.push(`教师表头不一致：期望 ${WORKLOAD_HEADERS.join('|')}，页面 ${view.teacherHeaders.join('|')}`)
  }
  if (view.teacherRows.length !== expectedRows.length) {
    issues.push(`教师行数不一致：API ${expectedRows.length}，页面 ${view.teacherRows.length}`)
  }
  const length = Math.max(expectedRows.length, view.teacherRows.length)
  for (let index = 0; index < length; index += 1) {
    const expected = expectedRows[index]
    const actual = view.teacherRows[index]
    if (!expected || !actual) continue
    if (JSON.stringify(expected.cells) !== JSON.stringify(actual.cells)) {
      issues.push(
        `教师第 ${index + 1} 行单元格不一致：期望 ${JSON.stringify(expected.cells)}，页面 ${JSON.stringify(
          actual.cells,
        )}`,
      )
    }
    if (expected.disabledTag !== actual.disabledTag) {
      issues.push(
        `教师第 ${index + 1} 行停用标签不一致：期望 ${expected.disabledTag}，页面 ${actual.disabledTag}`,
      )
    }
  }
  return { ok: issues.length === 0, expectedRows, actualRows: view.teacherRows, issues }
}

function batchHeadersMatch(view) {
  const issues = []
  if (view.batchHeaders.length !== BATCH_HEADERS.length) {
    issues.push(`批次表头数量不一致：期望 ${BATCH_HEADERS.length}，页面 ${view.batchHeaders.length}`)
  }
  BATCH_HEADERS.forEach((header, index) => {
    if (view.batchHeaders[index] !== header) {
      issues.push(`批次表头第 ${index + 1} 列不一致：期望 "${header}"，页面 "${view.batchHeaders[index]}"`)
    }
  })
  return { ok: issues.length === 0, expected: BATCH_HEADERS, actual: view.batchHeaders, issues }
}

function batchRowsMatch(batches, view) {
  const issues = []
  const expectedRows = expectedBatchRows(batches)
  if (batches.length === 0) {
    if (view.batchRows.length !== 0) issues.push('API batches 为空但页面仍渲染批次行')
    return { ok: issues.length === 0, expectedRows, actualRows: view.batchRows, issues }
  }
  if (view.batchRows.length !== expectedRows.length) {
    issues.push(`批次行数不一致：期望 ${expectedRows.length}，页面 ${view.batchRows.length}`)
  }
  const length = Math.max(expectedRows.length, view.batchRows.length)
  for (let index = 0; index < length; index += 1) {
    const expected = expectedRows[index]
    const actual = view.batchRows[index]
    if (!expected || !actual) continue
    if (JSON.stringify(expected.cells) !== JSON.stringify(actual)) {
      issues.push(
        `批次第 ${index + 1} 行不一致：期望 ${JSON.stringify(expected.cells)}，页面 ${JSON.stringify(actual)}`,
      )
    }
  }
  return { ok: issues.length === 0, expectedRows, actualRows: view.batchRows, issues }
}

function workloadUiMatch(workload, view, term) {
  const issues = []
  if (!view.termSelectExists) issues.push('学期筛选下拉不存在')
  if (!view.sectionTitle.includes('体测组织进度与教师工作量')) {
    issues.push(`工作量区块标题缺失或不一致：页面 "${view.sectionTitle}"`)
  }
  issues.push(...summaryMatches(workload, view).issues)
  issues.push(...teachersMatch(workload, view).issues)
  issues.push(...notesMatch(workload, view).issues)
  return {
    ok: issues.length === 0,
    issues,
    term,
    selectedTermLabel: view.selectedTermLabel,
    sectionTitle: view.sectionTitle,
  }
}

function batchUiMatch(batches, view, term) {
  const issues = []
  if (batches.length === 0) {
    if (view.batchRows.length !== 0) issues.push('期望批次为空但页面仍有批次行')
    const hint = term ? view.emptyHints.termNoBatches : view.emptyHints.noBatches
    if (!hint) issues.push(`期望空态 "${term ? '该学期暂无批次' : '暂无批次'}" 未出现`)
    if (view.batchHeaders.length !== 0) issues.push('期望批次为空但页面仍有表头')
  } else {
    issues.push(...batchHeadersMatch(view).issues)
    issues.push(...batchRowsMatch(batches, view).issues)
  }
  return { ok: issues.length === 0, issues }
}

function addCheck(id, title, passed, detail) {
  const entry = {
    id,
    title,
    status: passed ? 'passed' : 'failed',
    detail: detail ?? null,
  }
  checks.push(entry)
  const detailText = typeof detail === 'string' ? detail : JSON.stringify(detail)
  log(`  ${passed ? '✓' : '✗'} [${id}] ${title}${passed ? '' : ` :: ${detailText}`}`)
}

const uncoveredIds = new Set()
function addUncovered(id, title, reason) {
  if (uncoveredIds.has(id)) return
  uncoveredIds.add(id)
  const entry = { id, title, status: 'uncovered', detail: reason }
  checks.push(entry)
  log(`  ○ [${id}] 未覆盖：${title} — ${reason}`)
}

function classifyApiEntries(entries, label) {
  for (const entry of entries) {
    entry.viewport = label
    if (entry.status >= 400) {
      entry.classification =
        entry.status === 401 && entry.path === '/api/v1/me' && entry.action.startsWith('login')
          ? 'expected-login-bootstrap-401'
          : 'unexpected'
    } else {
      entry.classification = 'ok'
    }
  }
}

function classifyConsoleErrors(collector, apiLog) {
  for (const entry of collector) {
    const text = entry.text || ''
    const loc = entry.location?.url || ''
    const loginActions = new Set(['login-page', 'login-submit'])
    let classification = 'unexpected'
    if (/ERR_ABORTED/.test(text)) {
      // 页面切换/SSE 关闭时 Chromium 会记录这种资源取消；它不表示接口返回错误，
      // 业务接口的真实状态仍由 api-* 检查与 workload/batches 等待断言把关。
      classification = /\/api\/v1\/notifications\/stream/.test(loc)
        ? 'expected-sse-abort'
        : 'expected-navigation-abort'
    } else if (text.includes('401')) {
      const all401 = apiLog.filter((api) => api.status === 401)
      const knownMe401 = all401.filter(
        (api) => api.path === '/api/v1/me' && loginActions.has(api.action),
      )
      const all401Known = all401.length > 0 && all401.every((api) => api.path === '/api/v1/me' && loginActions.has(api.action))
      if (/\/api\/v1\/me(?:\?|$)/.test(loc)) {
        if (loginActions.has(entry.action) && knownMe401.some((api) => api.action === entry.action)) {
          classification = 'expected-login-bootstrap-401'
        }
      } else if (loginActions.has(entry.action) && all401Known) {
        classification = 'expected-login-bootstrap-401'
      } else if (all401Known && entry.action === 'login-page') {
        classification = 'expected-login-bootstrap-401'
      }
    }
    entry.classification = classification
  }
}

function isExpectedRequestFailure(entry) {
  return /ERR_ABORTED/.test(entry.failure || '') && entry.path === '/api/v1/notifications/stream'
}

async function takeScreenshot(page, fileName, scenario, action) {
  await page.evaluate(() => window.scrollTo(0, 0))
  const fullPath = path.join(OUT, fileName)
  await page.screenshot({ path: fullPath, fullPage: true })
  const stat = fs.statSync(fullPath)
  scenario.screenshots.push({
    action,
    file: path.relative(ROOT, fullPath).replace(/\\/g, '/'),
    bytes: stat.size,
    at: new Date().toISOString(),
  })
  log(`  截图：${fileName}（${stat.size} bytes）`)
}

async function runScenario(browser, vp) {
  const label = vp.key
  const scenario = {
    viewport: `${vp.width}x${vp.height}`,
    width: vp.width,
    height: vp.height,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    login: {},
    apiRequests: [],
    consoleErrors: [],
    pageErrors: [],
    requestFailures: [],
    uiSnapshots: [],
    layoutSamples: [],
    screenshots: [],
    termCoverage: { availableTerms: [], tested: [], untestedTerms: [], primaryTerm: null },
  }
  scenarios.push(scenario)
  log(`\n===== 场景 ${vp.width}x${vp.height} =====`)

  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    locale: 'zh-CN',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  let currentAction = 'login-page'
  let collecting = true
  const apiLog = scenario.apiRequests

  page.on('response', (response) => {
    if (!collecting) return
    const url = response.url()
    if (!url.includes('/api/v1/')) return
    const parsed = safeUrl(url)
    const pathname = parsed?.pathname ?? null
    const request = response.request()
    const entry = {
      viewport: label,
      action: currentAction,
      method: request.method(),
      url,
      path: pathname,
      term: parsed?.searchParams.get('term') ?? null,
      status: response.status(),
      contentType: response.headers()['content-type'] || null,
      resourceType: request.resourceType(),
      requestHeaders: safeRequestHeaders(request),
      responseHeaders: safeResponseHeaders(response),
      fromServiceWorker: safeFromServiceWorker(response),
      serverAddr: null,
      body: null,
      receivedAt: new Date().toISOString(),
    }
    if (pathname === WORKLOAD_PATH || pathname === BATCHES_PATH) {
      try {
        entry.serverAddrPromise = response
          .serverAddr()
          .catch(() => null)
          .then((addr) => {
            entry.serverAddr = addr
            return addr
          })
      } catch {
        entry.serverAddrPromise = Promise.resolve(null)
      }
      entry.bodyPromise = response
        .json()
        .catch((err) => {
          entry.bodyError = err?.message ? String(err.message) : String(err)
          return null
        })
        .then((body) => {
          entry.body = body
          return body
        })
    }
    apiLog.push(entry)
  })

  page.on('requestfailed', (request) => {
    if (!collecting) return
    const url = request.url()
    if (!url.includes('/api/v1/')) return
    const parsed = safeUrl(url)
    scenario.requestFailures.push({
      viewport: label,
      action: currentAction,
      method: request.method(),
      url,
      path: parsed?.pathname ?? null,
      failure: request.failure()?.errorText || 'unknown',
      at: new Date().toISOString(),
    })
  })

  page.on('console', (message) => {
    if (!collecting) return
    if (message.type() !== 'error') return
    scenario.consoleErrors.push({
      viewport: label,
      action: currentAction,
      text: message.text(),
      location: message.location(),
      pageUrl: page.url(),
      at: new Date().toISOString(),
    })
  })

  page.on('pageerror', (error) => {
    if (!collecting) return
    scenario.pageErrors.push({
      viewport: label,
      action: currentAction,
      message: error?.message ? String(error.message) : String(error),
      stack: error?.stack ? String(error.stack).slice(0, 2000) : null,
      pageUrl: page.url(),
      at: new Date().toISOString(),
    })
  })

  try {
    // ---------------- 登录页（演示卡片 admin） ----------------
    await page.goto(`${FRONTEND}/login`, { waitUntil: 'domcontentloaded' })
    // 登录页初始化会触发 GET /api/v1/me 401；等它完成后再点击登录，避免把已知 401 误归类为登录后异常。
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {})
    let loginMethod = 'demo-card'
    let clicked = false
    try {
      const card = page.locator('.account.account--admin').first()
      await card.waitFor({ state: 'visible', timeout: 12000 })
      await card.click()
      clicked = true
    } catch {
      loginMethod = 'manual-fill'
    }
    let loginValue = await page.locator('input[autocomplete="username"]').inputValue().catch(() => '')
    let passwordValue = await page.locator('input[autocomplete="current-password"]').inputValue().catch(() => '')
    if (!clicked || loginValue !== LOGIN_NAME || !passwordValue) {
      loginMethod = 'manual-fill'
      await page.locator('input[autocomplete="username"]').fill(LOGIN_NAME)
      await page.locator('input[autocomplete="current-password"]').fill(LOGIN_PASSWORD)
      loginValue = await page.locator('input[autocomplete="username"]').inputValue()
      passwordValue = await page.locator('input[autocomplete="current-password"]').inputValue()
    }
    scenario.login = {
      method: loginMethod,
      filledLogin: loginValue,
      passwordFilled: Boolean(passwordValue),
      sessionStatus: null,
      user: null,
    }
    log(`  登录方式：${loginMethod}；已填入账号：${loginValue}`)

    currentAction = 'login-submit'
    const [sessionResponse] = await Promise.all([
      page.waitForResponse(
        (response) => safePath(response.url()) === '/api/v1/sessions' && response.request().method() === 'POST',
        { timeout: 20000 },
      ),
      page.locator('.login-submit').click(),
    ])
    const sessionBody = await sessionResponse.json().catch(() => null)
    scenario.login.sessionStatus = sessionResponse.status()
    scenario.login.user = sessionBody
      ? {
          id: sessionBody.id ?? null,
          login: sessionBody.login ?? null,
          displayName: sessionBody.displayName ?? null,
          role: sessionBody.role ?? null,
        }
      : null
    const loginOk =
      sessionResponse.status() === 200 && loginValue === LOGIN_NAME && scenario.login.user?.role === 'ADMIN'
    addCheck(
      `login-${label}`,
      `登录页使用演示账号 admin 登录成功（${label}）`,
      loginOk,
      {
        method: loginMethod,
        filledLogin: loginValue,
        sessionStatus: sessionResponse.status(),
        user: scenario.login.user,
      },
    )
    if (!loginOk) throw new Error('管理员登录校验失败，终止当前场景')
    await page.waitForURL((url) => url.pathname !== '/login', { timeout: 20000 })
    currentAction = 'post-login'
    // 让登录后的管理端首页请求自然完成，避免紧接的整页导航把它们当作请求失败记录。
    await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {})
    await sleep(300)

    // ---------------- /admin/overview 初始加载（真实 GET） ----------------
    currentAction = 'overview-initial'
    const initialWorkloadPromise = page.waitForResponse(
      (response) => {
        if (safePath(response.url()) !== WORKLOAD_PATH || response.request().method() !== 'GET') return false
        const term = safeUrl(response.url())?.searchParams.get('term') || ''
        return !term.trim()
      },
      { timeout: 30000 },
    )
    const initialBatchesPromise = page.waitForResponse(
      (response) => safePath(response.url()) === BATCHES_PATH && response.request().method() === 'GET',
      { timeout: 30000 },
    )
    await Promise.all([
      initialWorkloadPromise,
      initialBatchesPromise,
      page.goto(`${FRONTEND}/admin/overview`, { waitUntil: 'domcontentloaded' }),
    ])
    await page.locator('.workload-section').waitFor({ state: 'visible', timeout: 30000 })
    await page.locator('.workload-metrics').waitFor({ state: 'visible', timeout: 30000 })

    const initialWorkloadEntry = await waitForApiEntry(
      apiLog,
      'overview-initial',
      (entry) => entry.path === WORKLOAD_PATH && !entry.term,
    )
    const initialBatchesEntry = await waitForApiEntry(
      apiLog,
      'overview-initial',
      (entry) => entry.path === BATCHES_PATH,
    )
    const initialWorkloadBody = initialWorkloadEntry.bodyPromise
      ? await initialWorkloadEntry.bodyPromise
      : initialWorkloadEntry.body
    const initialBatchesBody = initialBatchesEntry.bodyPromise
      ? await initialBatchesEntry.bodyPromise
      : initialBatchesEntry.body
    if (!initialWorkloadBody || !Array.isArray(initialBatchesBody)) {
      throw new Error('初始 workload 或 batches 响应体不是预期 JSON')
    }
    if (!result.liveBaseline) {
      result.liveBaseline = {
        capturedAt: new Date().toISOString(),
        workload: initialWorkloadBody,
        batches: initialBatchesBody,
      }
    }
    log(
      `  初始 workload：selectedTerm=${initialWorkloadBody.selectedTerm ?? 'null'}，teachers=${initialWorkloadBody.teachers.length}，batches=${initialBatchesBody.length}，availableTerms=${initialWorkloadBody.availableTerms?.length ?? 0}`,
    )

    await waitForWorkloadUi(page, initialWorkloadBody)
    await waitForBatchUi(page, initialBatchesBody, null)
    const initialView = await readUi(page)
    scenario.uiSnapshots.push({
      action: 'overview-initial',
      term: null,
      workload: initialWorkloadBody,
      batches: initialBatchesBody,
      ui: initialView,
    })
    if (initialWorkloadEntry.serverAddrPromise) await initialWorkloadEntry.serverAddrPromise

    addCheck(
      `initial-workload-request-${label}`,
      `初始加载实际收到 workload 200 JSON 响应（${label}）`,
      initialWorkloadEntry.status === 200 &&
        initialWorkloadEntry.method === 'GET' &&
        initialWorkloadEntry.url.includes('/api/v1/analytics/admin/teacher-workload') &&
        String(initialWorkloadEntry.contentType || '').includes('application/json'),
      {
        request: {
          method: initialWorkloadEntry.method,
          url: initialWorkloadEntry.url,
          headers: initialWorkloadEntry.requestHeaders,
        },
        response: {
          status: initialWorkloadEntry.status,
          contentType: initialWorkloadEntry.contentType,
          headers: initialWorkloadEntry.responseHeaders,
          serverAddr: initialWorkloadEntry.serverAddr,
          fromServiceWorker: initialWorkloadEntry.fromServiceWorker,
        },
      },
    )

    const directInitialWorkload = await fetchDirect(
      context,
      WORKLOAD_PATH,
      initialWorkloadBody.selectedTerm ?? null,
      'overview-initial',
      label,
    )
    const initialProof = recordLiveProof({
      viewport: label,
      action: 'overview-initial',
      kind: 'workload',
      browserEntry: initialWorkloadEntry,
      direct: directInitialWorkload,
    })
    addCheck(
      `initial-workload-live-${label}`,
      `初始 workload 浏览器实返与独立直连 18080 深比较一致（非 mock，${label}）`,
      initialProof.deepEqual && directInitialWorkload.status === 200,
      {
        browserStatus: initialWorkloadEntry.status,
        directStatus: directInitialWorkload.status,
        directError: directInitialWorkload.error,
        deepEqual: initialProof.deepEqual,
        serverAddr: initialWorkloadEntry.serverAddr,
      },
    )

    const initialSectionOk =
      initialView.sectionTitle.includes('体测组织进度与教师工作量') && initialView.termSelectExists
    const initialNotes = notesMatch(initialWorkloadBody, initialView)
    addCheck(
      `initial-workload-section-${label}`,
      `工作量区块、学期筛选与统计口径说明渲染（${label}）`,
      initialSectionOk && initialNotes.ok,
      {
        sectionTitle: initialView.sectionTitle,
        selectedTermLabel: initialView.selectedTermLabel,
        termSelectExists: initialView.termSelectExists,
        notesIssues: initialNotes.issues,
      },
    )

    const initialSummary = summaryMatches(initialWorkloadBody, initialView)
    addCheck(
      `initial-workload-summary-${label}`,
      `汇总指标与 API summary 一致（${label}）`,
      initialSummary.ok,
      initialSummary.ok
        ? { expected: initialSummary.expected, actual: initialSummary.actual }
        : initialSummary,
    )

    const initialTeachers = teachersMatch(initialWorkloadBody, initialView)
    addCheck(
      `initial-workload-teachers-${label}`,
      `教师工作量表与 API teachers 一致（${label}）`,
      initialTeachers.ok,
      initialTeachers.ok
        ? {
            teacherCount: initialTeachers.expectedRows.length,
            rows: initialTeachers.actualRows,
            disabledTeachers: initialWorkloadBody.teachers.filter((teacher) => teacher.enabled === false).length,
            nullCompletionTeachers: initialWorkloadBody.teachers.filter((teacher) => teacher.completionRate === null)
              .length,
          }
        : initialTeachers,
    )

    if (initialBatchesEntry.serverAddrPromise) await initialBatchesEntry.serverAddrPromise
    const directInitialBatches = await fetchDirect(context, BATCHES_PATH, null, 'overview-initial', label)
    const initialBatchesProof = recordLiveProof({
      viewport: label,
      action: 'overview-initial',
      kind: 'batches',
      browserEntry: initialBatchesEntry,
      direct: directInitialBatches,
    })
    addCheck(
      `initial-batches-live-${label}`,
      `初始 batches 浏览器实返与独立直连 18080 深比较一致（${label}）`,
      initialBatchesProof.deepEqual && directInitialBatches.status === 200,
      {
        browserStatus: initialBatchesEntry.status,
        directStatus: directInitialBatches.status,
        directError: directInitialBatches.error,
        deepEqual: initialBatchesProof.deepEqual,
      },
    )

    const initialBatchHeaders = batchHeadersMatch(initialView)
    addCheck(
      `initial-batches-columns-${label}`,
      `批次列表包含负责教师、应测、已测/已发布、待补测、完成率列（${label}）`,
      initialBatchHeaders.ok,
      initialBatchHeaders,
    )

    const initialBatchRows = batchRowsMatch(initialBatchesBody, initialView)
    addCheck(
      `initial-batches-data-${label}`,
      `批次列表全部行与 API 数据一致（负责教师、人数、完成率，${label}）`,
      initialBatchRows.ok,
      initialBatchRows.ok
        ? { batchCount: initialBatchRows.expectedRows.length, rows: initialBatchRows.actualRows }
        : initialBatchRows,
    )

    scenario.layoutSamples.push({ action: 'overview-initial', ...(await measureLayout(page)) })
    await takeScreenshot(page, `fr08-overview-${vp.width}-all.png`, scenario, 'overview-initial')

    // ---------------- 学期筛选（真实新请求 + 前端过滤批次） ----------------
    const availableTerms = Array.isArray(initialWorkloadBody.availableTerms)
      ? initialWorkloadBody.availableTerms.filter((term) => typeof term === 'string')
      : []
    const primaryTerm = availableTerms.find((term) => term.includes('2026-2027')) || availableTerms[0] || null
    const orderedTerms = primaryTerm
      ? [primaryTerm, ...availableTerms.filter((term) => term !== primaryTerm)]
      : []
    const termsToTest = orderedTerms.slice(0, 4)
    scenario.termCoverage = {
      availableTerms,
      primaryTerm,
      tested: [],
      untestedTerms: orderedTerms.slice(4),
    }
    for (let index = 0; index < termsToTest.length; index += 1) {
      const term = termsToTest[index]
      const action = `term-${index + 1}`
      currentAction = action
      const beforeWorkloadCount = countApi(apiLog, (entry) => entry.path === WORKLOAD_PATH)
      const beforeBatchCount = countApi(apiLog, (entry) => entry.path === BATCHES_PATH)
      const termResponsePromise = page.waitForResponse(
        (response) => {
          if (safePath(response.url()) !== WORKLOAD_PATH || response.request().method() !== 'GET') return false
          return (safeUrl(response.url())?.searchParams.get('term') || '') === term
        },
        { timeout: 20000 },
      )
      await selectTerm(page, term)
      const termResponse = await termResponsePromise
      const termEntry = await waitForApiEntry(
        apiLog,
        action,
        (entry) => entry.path === WORKLOAD_PATH && entry.term === term,
      )
      const termBody = termEntry.bodyPromise ? await termEntry.bodyPromise : termEntry.body
      if (!termBody) throw new Error(`学期 ${term} 的 workload 响应体为空`)
      if (termEntry.serverAddrPromise) await termEntry.serverAddrPromise
      const directTerm = await fetchDirect(context, WORKLOAD_PATH, term, action, label)
      const termProof = recordLiveProof({
        viewport: label,
        action,
        kind: 'workload',
        browserEntry: termEntry,
        direct: directTerm,
      })
      const afterWorkloadCount = countApi(apiLog, (entry) => entry.path === WORKLOAD_PATH)
      const afterBatchCount = countApi(apiLog, (entry) => entry.path === BATCHES_PATH)
      addCheck(
        `term-${index + 1}-request-${label}`,
        `选择学期触发新的 workload 200 请求且不重拉 batches：${term}（${label}）`,
        termResponse.status() === 200 &&
          termEntry.status === 200 &&
          termBody.selectedTerm === term &&
          afterWorkloadCount - beforeWorkloadCount === 1 &&
          afterBatchCount === beforeBatchCount,
        {
          term,
          requestUrl: termEntry.url,
          newWorkloadRequests: afterWorkloadCount - beforeWorkloadCount,
          newBatchRequests: afterBatchCount - beforeBatchCount,
          selectedTerm: termBody.selectedTerm,
        },
      )
      addCheck(
        `term-${index + 1}-live-${label}`,
        `学期 ${term} 的 workload 浏览器实返与独立直连 18080 深比较一致（${label}）`,
        termProof.deepEqual && directTerm.status === 200,
        {
          browserStatus: termEntry.status,
          directStatus: directTerm.status,
          directError: directTerm.error,
          deepEqual: termProof.deepEqual,
        },
      )
      await waitForWorkloadUi(page, termBody)
      const filteredBatches = initialBatchesBody.filter((batch) => batch.term === term)
      await waitForBatchUi(page, filteredBatches, term)
      const termView = await readUi(page)
      scenario.uiSnapshots.push({
        action,
        term,
        workload: termBody,
        batches: filteredBatches,
        ui: termView,
      })
      const termUi = workloadUiMatch(termBody, termView, term)
      addCheck(
        `term-${index + 1}-ui-${label}`,
        `学期 ${term} 的汇总、教师表、口径说明与 API 一致（${label}）`,
        termUi.ok,
        termUi.ok
          ? {
              selectedTermLabel: termUi.selectedTermLabel,
              summary: summaryMatches(termBody, termView).actual,
              teacherCount: termView.teacherRows.length,
            }
          : termUi,
      )
      const termBatchUi = batchUiMatch(filteredBatches, termView, term)
      addCheck(
        `term-${index + 1}-batch-${label}`,
        `学期 ${term} 下方批次列表同步过滤且与 API 子集一致（${label}）`,
        termBatchUi.ok && afterBatchCount === beforeBatchCount,
        {
          expectedBatchCount: filteredBatches.length,
          actualBatchCount: termView.batchRows.length,
          extraBatchRequests: afterBatchCount - beforeBatchCount,
          issues: termBatchUi.issues,
        },
      )
      scenario.termCoverage.tested.push(term)

      if (index === 0) {
        scenario.layoutSamples.push({ action, ...(await measureLayout(page)) })
        await takeScreenshot(page, `fr08-overview-${vp.width}-term.png`, scenario, action)
      }
    }

    // ---------------- 恢复「全部学期」 ----------------
    if (termsToTest.length > 0) {
      const action = 'restore-all'
      currentAction = action
      const beforeWorkloadCount = countApi(apiLog, (entry) => entry.path === WORKLOAD_PATH)
      const beforeBatchCount = countApi(apiLog, (entry) => entry.path === BATCHES_PATH)
      const restoreResponsePromise = page.waitForResponse(
        (response) => {
          if (safePath(response.url()) !== WORKLOAD_PATH || response.request().method() !== 'GET') return false
          return !(safeUrl(response.url())?.searchParams.get('term') || '').trim()
        },
        { timeout: 20000 },
      )
      await selectTerm(page, '全部学期')
      const restoreResponse = await restoreResponsePromise
      const restoreEntry = await waitForApiEntry(
        apiLog,
        action,
        (entry) => entry.path === WORKLOAD_PATH && !entry.term,
      )
      const restoreBody = restoreEntry.bodyPromise ? await restoreEntry.bodyPromise : restoreEntry.body
      if (!restoreBody) throw new Error('恢复全部学期的 workload 响应体为空')
      if (restoreEntry.serverAddrPromise) await restoreEntry.serverAddrPromise
      const directRestore = await fetchDirect(context, WORKLOAD_PATH, restoreBody.selectedTerm ?? null, action, label)
      const restoreProof = recordLiveProof({
        viewport: label,
        action,
        kind: 'workload',
        browserEntry: restoreEntry,
        direct: directRestore,
      })
      const afterWorkloadCount = countApi(apiLog, (entry) => entry.path === WORKLOAD_PATH)
      const afterBatchCount = countApi(apiLog, (entry) => entry.path === BATCHES_PATH)
      addCheck(
        `restore-all-request-live-${label}`,
        `恢复全部学期触发新的 workload 200 请求且与独立直连一致（${label}）`,
        restoreResponse.status() === 200 &&
          restoreEntry.status === 200 &&
          restoreBody.selectedTerm === null &&
          afterWorkloadCount - beforeWorkloadCount === 1 &&
          afterBatchCount === beforeBatchCount &&
          restoreProof.deepEqual &&
          directRestore.status === 200,
        {
          newWorkloadRequests: afterWorkloadCount - beforeWorkloadCount,
          newBatchRequests: afterBatchCount - beforeBatchCount,
          selectedTerm: restoreBody.selectedTerm,
          browserStatus: restoreEntry.status,
          directStatus: directRestore.status,
          deepEqual: restoreProof.deepEqual,
          directError: directRestore.error,
        },
      )
      await waitForWorkloadUi(page, restoreBody)
      await waitForBatchUi(page, initialBatchesBody, null)
      const restoreView = await readUi(page)
      scenario.uiSnapshots.push({
        action,
        term: null,
        workload: restoreBody,
        batches: initialBatchesBody,
        ui: restoreView,
      })
      const restoreUi = workloadUiMatch(restoreBody, restoreView, null)
      const restoreBatches = batchUiMatch(initialBatchesBody, restoreView, null)
      addCheck(
        `restore-all-ui-${label}`,
        `恢复全部学期后汇总、教师表、批次列表与初始数据一致（${label}）`,
        restoreUi.ok && restoreBatches.ok,
        {
          workloadIssues: restoreUi.issues,
          batchIssues: restoreBatches.issues,
          selectedTermLabel: restoreView.selectedTermLabel,
        },
      )
    }

    // ---------------- 布局：无页面横向溢出 + 表格容器内滚动 ----------------
    const overflowOk = scenario.layoutSamples.every(
      (sample) =>
        sample.docScrollWidth <= sample.innerWidth + 1 && sample.bodyScrollWidth <= sample.innerWidth + 1,
    )
    addCheck(
      `layout-overflow-${label}`,
      `${label} 页面/文档与 body 无横向溢出`,
      overflowOk,
      scenario.layoutSamples.map((sample) => ({
        action: sample.action,
        innerWidth: sample.innerWidth,
        docScrollWidth: sample.docScrollWidth,
        bodyScrollWidth: sample.bodyScrollWidth,
      })),
    )

    const scrollIssues = []
    for (const sample of scenario.layoutSamples) {
      for (const [name, className] of [
        ['workload', 'table-scroll--workload'],
        ['batches', 'table-scroll--batches'],
        ['exemptions', 'table-scroll--exemptions'],
      ]) {
        const container = sample.containers.find((item) => item.className.includes(className))
        if (!container) {
          if (name === 'exemptions') continue
          scrollIssues.push(`${sample.action}: 缺少 ${name} 表格滚动容器`)
          continue
        }
        if (!['auto', 'scroll'].includes(container.overflowX)) {
          scrollIssues.push(`${sample.action}: ${name} 容器 overflow-x=${container.overflowX}`)
        }
        if (vp.width <= 390 && container.scrollWidth <= container.clientWidth) {
          scrollIssues.push(
            `${sample.action}: ${name} 容器在 390 下未产生容器内滚动（scrollWidth=${container.scrollWidth}, clientWidth=${container.clientWidth}）`,
          )
        }
      }
    }
    addCheck(
      `layout-table-scroll-${label}`,
      `${label} 表格在容器内横向滚动（390 下 scrollWidth > clientWidth）`,
      scrollIssues.length === 0,
      {
        issues: scrollIssues,
        containers: scenario.layoutSamples.map((sample) => ({
          action: sample.action,
          containers: sample.containers,
        })),
      },
    )

    // ---------------- 截图产物 ----------------
    const expectedScreenshots = 1 + (scenario.termCoverage.tested.length > 0 ? 1 : 0)
    const screenshotsOk =
      scenario.screenshots.length >= expectedScreenshots &&
      scenario.screenshots.every((shot) => fs.existsSync(path.join(ROOT, shot.file)) && shot.bytes > 1000)
    addCheck(
      `screenshots-${label}`,
      `${label} 初始与学期筛选截图已生成`,
      screenshotsOk,
      { expected: expectedScreenshots, actual: scenario.screenshots.length, screenshots: scenario.screenshots },
    )

    // ---------------- console / pageerror / 意外 API ----------------
    classifyApiEntries(apiLog, label)
    classifyConsoleErrors(scenario.consoleErrors, apiLog)
    const unexpectedConsole = scenario.consoleErrors.filter((entry) => entry.classification === 'unexpected')
    const expectedConsole = scenario.consoleErrors.filter((entry) => entry.classification !== 'unexpected')
    addCheck(
      `console-${label}`,
      `无未预期 console error（已知登录引导 401 已单独识别，${label}）`,
      unexpectedConsole.length === 0,
      {
        totalConsoleErrors: scenario.consoleErrors.length,
        expected: expectedConsole.map((entry) => ({
          action: entry.action,
          classification: entry.classification,
          text: entry.text,
          location: entry.location,
        })),
        unexpected: unexpectedConsole,
      },
    )

    addCheck(
      `pageerror-${label}`,
      `无 pageerror（${label}）`,
      scenario.pageErrors.length === 0,
      scenario.pageErrors,
    )

    const unexpectedApi = apiLog.filter((entry) => entry.classification === 'unexpected')
    const expectedLogin401 = apiLog.filter((entry) => entry.classification === 'expected-login-bootstrap-401')
    const unexpectedWrites = apiLog.filter(
      (entry) =>
        !['GET', 'HEAD', 'OPTIONS'].includes(entry.method) &&
        !(entry.method === 'POST' && entry.path === '/api/v1/sessions'),
    )
    const unexpectedRequestFailures = scenario.requestFailures.filter((entry) => !isExpectedRequestFailure(entry))
    addCheck(
      `api-${label}`,
      `业务接口只读：无未预期 API 状态、无越界写请求、无意外请求失败（${label}）`,
      unexpectedApi.length === 0 && unexpectedWrites.length === 0 && unexpectedRequestFailures.length === 0,
      {
        totalApiResponses: apiLog.length,
        expectedLogin401: expectedLogin401.map((entry) => ({
          action: entry.action,
          method: entry.method,
          url: entry.url,
          status: entry.status,
        })),
        unexpectedApi: unexpectedApi.map((entry) => ({
          action: entry.action,
          method: entry.method,
          url: entry.url,
          status: entry.status,
        })),
        unexpectedWrites: unexpectedWrites.map((entry) => ({
          action: entry.action,
          method: entry.method,
          url: entry.url,
          status: entry.status,
        })),
        unexpectedRequestFailures,
      },
    )

    scenario.finishedAt = new Date().toISOString()
    log(
      `  场景完成：检查累计 ${checks.length}；API ${apiLog.length} 条；console error ${scenario.consoleErrors.length} 条；pageerror ${scenario.pageErrors.length} 条`,
    )
  } finally {
    collecting = false
    if (!scenario.finishedAt) scenario.finishedAt = new Date().toISOString()
    await settleApiBodies(apiLog)
    await context.close().catch(() => {})
  }
}

function buildReadme(r) {
  const env = r.environment || {}
  const s = r.summary || { total: 0, passed: 0, failed: 0, uncovered: 0 }
  const statusText =
    r.runStatus === 'completed'
      ? '完成（断言全部通过）'
      : r.runStatus === 'failed'
        ? '完成但有断言失败'
        : r.runStatus === 'blocked'
          ? '阻塞（未完成浏览器验收）'
          : r.runStatus
  const brief = (value, max = 600) => {
    const text = typeof value === 'string' ? value : JSON.stringify(value)
    return text.length > max ? `${text.slice(0, max)}…` : text
  }
  const localTime = (iso) => {
    if (!iso) return '—'
    try {
      return `${new Intl.DateTimeFormat('zh-CN', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(new Date(iso))}（Asia/Shanghai）`
    } catch {
      return iso
    }
  }
  const lines = []
  lines.push('# FR-08 体测组织进度与教师工作量：live 浏览器 E2E 证据')
  lines.push('')
  lines.push(`- 运行状态：**${statusText}**（\`runStatus=${r.runStatus}\`）`)
  lines.push(`- 运行时间：${localTime(r.startedAt)} ～ ${localTime(r.finishedAt)}；耗时 ${((r.durationMs || 0) / 1000).toFixed(1)} 秒`)
  lines.push(`- 退出码：\`${r.exitCode}\``)
  lines.push(`- 检查：总数 **${s.total}**；通过 **${s.passed}**；失败 **${s.failed}**；未覆盖 **${s.uncovered}**`)
  lines.push(`- 脚本：\`tests/e2e/admin_teacher_workload_flow.mjs\``)
  lines.push('')
  if (r.error) {
    lines.push('## 阻塞 / 错误')
    lines.push('')
    lines.push(`- 阶段：\`${r.error.phase || 'unknown'}\``)
    lines.push(`- 信息：${String(r.error.message || JSON.stringify(r.error)).replace(/\r?\n/g, ' ')}`)
    if (r.error.code) lines.push(`- code：\`${r.error.code}\``)
    if (
      r.error.phase === 'browser-launch' &&
      (r.error.code === 'EPERM' || /EPERM/.test(String(r.error.message || '')))
    ) {
      lines.push('- 说明：当前会话无法启动 Edge/Chrome 子进程（spawn EPERM）。请在允许浏览器子进程的更高权限会话复跑；不要修改共享服务，也不要用路由 mock 代替真实接口证据。')
    }
    lines.push('')
  }

  lines.push('## 运行环境')
  lines.push('')
  const gs = env.gitStatus
  lines.push(`- HEAD：\`${env.gitHead || '未知'}\``)
  if (gs) {
    lines.push(
      `- git status 快照（运行开始前采集，含本证据目录已有文件）：共 **${gs.total}** 项未提交（已跟踪修改 ${gs.modified}，未跟踪 ${gs.untracked}）；未执行任何 git 写操作。`,
    )
  } else {
    lines.push('- git status：未能在当前会话读取（不执行 git 写操作）。')
  }
  lines.push(`- 前端：\`${env.frontendBase || FRONTEND}\`；后端：\`${env.backendBase || BACKEND}\``)
  if (env.preflight) {
    const p = env.preflight
    lines.push(
      `- 服务预检：前端 \`${p.frontend?.status}\` / 后端 \`${p.backend?.status}\` / 5173 代理 \`${p.proxy?.status}\`；MySQL 3307 ${p.db?.reachable ? '可连接' : '不可连接'}；预检尝试 ${p.attempts ?? 1} 次。`,
    )
  }
  if (env.postflight) {
    const p = env.postflight
    lines.push(
      `- 运行结束服务探测：前端 \`${p.frontend?.status}\` / 后端 \`${p.backend?.status}\` / 5173 代理 \`${p.proxy?.status}\` / MySQL 3307 ${p.db?.reachable ? '可连接' : '不可连接'}。`,
    )
  }
  lines.push(
    `- 浏览器：Edge/Chrome \`${env.edgePath || '未找到'}\`${env.browserVersion ? `；版本 \`${env.browserVersion}\`` : '；未启动'}`,
  )
  lines.push(`- 驱动：Node \`${env.node || process.version}\`；playwright-core \`${env.playwrightCore || '未知'}\`；headless；无 \`page.route\` 拦截。`)
  if (Array.isArray(env.jarFiles) && env.jarFiles.length) {
    lines.push(`- 后端 jar（仅列出 \`backend/target\`，未验证运行进程所用 jar）：${env.jarFiles.map((jar) => `\`${jar.name}\`（${new Date(jar.lastWriteTime).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}）`).join('、')}`)
  }
  lines.push('- 数据库：开发库约定为 `health_check`（127.0.0.1:3307）；脚本只探测端口，不读取凭据、不直接查询或写入数据库。')
  lines.push('')

  lines.push('## 真实数据口径（本次实返）')
  lines.push('')
  if (r.liveBaseline?.workload && Array.isArray(r.liveBaseline?.batches)) {
    const w = r.liveBaseline.workload
    const batches = r.liveBaseline.batches
    const terms = Array.isArray(w.availableTerms) ? w.availableTerms : []
    const disabledTeachers = w.teachers.filter((teacher) => teacher.enabled === false)
    const adminBatches = batches.filter((batch) => !batch.createdByName)
    const zeroExpectedBatches = batches.filter((batch) => batchMetric(batch, 'expectedCount') === 0)
    lines.push(`- 采集时间：${localTime(r.liveBaseline.capturedAt)}。`)
    lines.push(`- 可用学期（${terms.length}）：${terms.length ? terms.map((term) => `\`${term}\``).join('、') : '无'}`)
    lines.push(
      `- 批次：共 ${batches.length} 个；${terms
        .map((term) => `${term} ${batches.filter((batch) => batch.term === term).length} 个`)
        .join('；') || '无'}。管理员创建/无创建人：${adminBatches.length}；应测为 0：${zeroExpectedBatches.length}。`,
    )
    lines.push(
      `- 教师：${w.teachers.length} 名；停用：${disabledTeachers.length} 名；教师负责批次：${w.teachers
        .map((teacher) => `${teacher.displayName}（${teacher.login}，${teacher.batchCount} 批）`)
        .join('、') || '无'}。`,
    )
    lines.push(
      `- 全校汇总：教师账号 ${w.summary.teacherCount}、批次 ${w.summary.batchCount}、覆盖班级 ${w.summary.classCount}、应测 ${w.summary.expectedCount}、已测（已发布）${w.summary.testedCount}、待补测 ${w.summary.pendingMakeupCount}、完成率 ${formatRate(w.summary.completionRate)}。`,
    )
    lines.push('- 人数按批次累计；教师工作量按批次创建人归属；仅聚合计数。以上为本次运行真实接口返回值，不是 mock/合成夹具。')
  } else {
    lines.push('- 未取得真实数据基线（浏览器未启动或初始接口未完成），不能据此声称数据已覆盖。')
  }
  lines.push('')

  lines.push('## 校验结果与证据')
  lines.push('')
  const liveProofSummary = r.liveProof || []
  const equalProofs = liveProofSummary.filter((item) => item.deepEqual).length
  lines.push(
    `- 浏览器 /api/v1 响应 ${(r.apiRequests || []).length} 条；已知登录引导 401 ${(r.apiRequests || []).filter((entry) => entry.classification === 'expected-login-bootstrap-401').length} 条；未预期 API ${(r.unexpectedApiRequests || []).length} 条；pageerror ${(r.pageErrors || []).length} 条；console error ${(r.consoleErrors || []).length} 条（其中未预期 ${(r.consoleErrors || []).filter((entry) => entry.classification === 'unexpected').length} 条）。`,
  )
  lines.push(
    `- 浏览器响应与同会话直连 18080 深比较：${equalProofs}/${liveProofSummary.length} 组一致（workload 与 batches 均包含）。`,
  )
  if ((r.checks || []).some((item) => item.status === 'failed')) {
    lines.push('- 失败检查：')
    for (const item of r.checks.filter((entry) => entry.status === 'failed')) {
      lines.push(`  - \`${item.id}\` ${item.title}：${brief(item.detail)}`)
    }
  }
  if ((r.checks || []).some((item) => item.status === 'uncovered')) {
    lines.push('- 未覆盖项：')
    for (const item of r.checks.filter((entry) => entry.status === 'uncovered')) {
      lines.push(`  - \`${item.id}\` ${item.title}：${typeof item.detail === 'string' ? item.detail : JSON.stringify(item.detail)}`)
    }
  }
  lines.push('')
  if ((r.checks || []).length) {
    lines.push('| 检查 ID | 状态 | 检查项 |')
    lines.push('| --- | --- | --- |')
    for (const item of r.checks) {
      lines.push(`| \`${item.id}\` | ${item.status} | ${item.title} |`)
    }
    lines.push('')
  }
  const screenshots = (r.scenarios || []).flatMap((scenario) => scenario.screenshots || [])
  if (screenshots.length) {
    lines.push('截图：')
    for (const shot of screenshots) lines.push(`- [${path.basename(shot.file)}](${path.basename(shot.file)})（${shot.bytes} bytes）`)
    lines.push('')
  }
  if ((r.warnings || []).length) {
    lines.push('## 告警')
    lines.push('')
    for (const warning of r.warnings) lines.push(`- ${warning}`)
    lines.push('')
  }

  lines.push('## 边界、限制与复跑')
  lines.push('')
  lines.push('- 浏览器业务接口只读：仅 GET；唯一写请求是登录 `POST /api/v1/sessions`，并允许 `GET /api/v1/auth/csrf`；脚本断言没有其他写请求。')
  lines.push('- 不注册任何 `page.route`；浏览器经 5173 Vite 代理访问 18080；同会话直连 18080 的 GET 仅用于证明非 mock，Cookie 值不写入证据。')
  lines.push('- 登录页引导的 `GET /api/v1/me` 401 被记录并归类为预期，不按未预期错误处理；登录后出现 401 或其它 4xx/5xx 会失败。')
  lines.push('- 页面切换/SSE 关闭产生的 `net::ERR_ABORTED` 会记录并单独归类为预期；业务接口的 workload/batches 请求由显式等待与 200 断言把关。')
  lines.push('- 学期下拉选项只来自 `availableTerms`（由真实批次的学期去重得到），因此正常情况下无法通过 UI 选择“无批次学期”，对应空态列为未覆盖。')
  lines.push('- 当前数据若缺少停用教师、管理员创建批次、应测为 0、空批次/空教师等情况，脚本会按真实数据逐项标记未覆盖，不造业务数据。')
  lines.push('- 未调用真实外部模型/高德，未写数据库；共享环境的并行会话可能造成数据变化。脚本记录运行前后服务可用性、源码哈希和 git HEAD，但仅凭 HTTP 无法识别后端 PID 重启。')
  lines.push('')
  lines.push('复跑：')
  lines.push('')
  lines.push('```powershell')
  lines.push(`cd "${ROOT}"`)
  lines.push(`& '${env.nodePath || 'C:\\Users\\ASUS\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\node\\bin\\node.exe'}' tests/e2e/admin_teacher_workload_flow.mjs`)
  lines.push('```')
  lines.push('')
  lines.push('产物：`result.json`（机器可读完整证据）、`run.log`（运行日志）、`README.md`（本文件）；成功完成浏览器运行后生成 `fr08-overview-*.png`（1440/390 截图）。')
  return lines.join('\n') + '\n'
}

let finalized = false
function finalize({ runStatus = null, error = null } = {}) {
  if (finalized) return
  finalized = true
  if (error) result.error = error
  if (!result.environment) result.environment = {}
  if (!result.environment.sourceFilesAfter) {
    result.environment.sourceFilesAfter = hashSources()
  }
  if (!result.environment.sourceFilesChanged) {
    result.environment.sourceFilesChanged = computeSourceChanges(
      result.environment.sourceFilesBefore || [],
      result.environment.sourceFilesAfter,
    )
  }
  if (
    result.environment.sourceFilesChanged?.length &&
    !warnings.some((warning) => warning.includes('FR-08 相关源码发生变化'))
  ) {
    warnings.push(
      `运行期间 FR-08 相关源码发生变化：${result.environment.sourceFilesChanged
        .map((item) => item.path)
        .join('、')}；本次证据可能跨源码版本。`,
    )
  }
  result.apiRequests = scenarios.flatMap((scenario) => scenario.apiRequests || [])
  result.consoleErrors = scenarios.flatMap((scenario) => scenario.consoleErrors || [])
  result.pageErrors = scenarios.flatMap((scenario) => scenario.pageErrors || [])
  result.requestFailures = scenarios.flatMap((scenario) => scenario.requestFailures || [])
  result.unexpectedApiRequests = result.apiRequests.filter((entry) => entry.classification === 'unexpected')
  result.uiSnapshots = scenarios.flatMap((scenario) => scenario.uiSnapshots || [])
  const failed = checks.filter((entry) => entry.status === 'failed')
  const passed = checks.filter((entry) => entry.status === 'passed')
  const uncovered = checks.filter((entry) => entry.status === 'uncovered')
  result.uncovered = uncovered
  result.summary = {
    total: checks.length,
    passed: passed.length,
    failed: failed.length,
    uncovered: uncovered.length,
  }
  result.runStatus = runStatus || (failed.length > 0 ? 'failed' : 'completed')
  result.exitCode = result.runStatus === 'completed' && failed.length === 0 ? 0 : 1
  result.finishedAt = new Date().toISOString()
  result.durationMs = Date.now() - startedAtDate.getTime()
  try {
    fs.writeFileSync(RESULT_PATH, JSON.stringify(result, null, 2) + '\n')
  } catch (err) {
    log('result.json 写入失败：' + (err?.message || err))
  }
  try {
    fs.writeFileSync(README_PATH, buildReadme(result))
  } catch (err) {
    log('README.md 写入失败：' + (err?.message || err))
  }
  log(
    `结果：runStatus=${result.runStatus}，检查 ${result.summary.total}（通过 ${result.summary.passed} / 失败 ${result.summary.failed} / 未覆盖 ${result.summary.uncovered}），退出码 ${result.exitCode}`,
  )
  log(`证据目录：${OUT}`)
  process.exitCode = result.exitCode
}

async function addLiveDataUncovered() {
  const baseline = result.liveBaseline
  if (!baseline?.workload || !Array.isArray(baseline.batches)) return
  const workload = baseline.workload
  const batches = baseline.batches
  const terms = Array.isArray(workload.availableTerms) ? workload.availableTerms : []
  if (!workload.teachers.some((teacher) => teacher.enabled === false)) {
    addUncovered(
      'live-disabled-teacher',
      '停用教师“已停用”标签',
      '本次真实数据教师全部 enabled=true；未覆盖停用标签展示（不伪造教师状态）',
    )
  }
  if (!batches.some((batch) => !batch.createdByName)) {
    addUncovered(
      'live-admin-created-batch',
      '管理员创建/未指定负责教师批次',
      '本次真实批次均由教师创建；未覆盖“管理员/未指定”回退展示',
    )
  }
  if (!batches.some((batch) => batchMetric(batch, 'expectedCount') === 0)) {
    addUncovered(
      'live-zero-expected-batch',
      '应测为 0 的批次完成率“—”',
      '本次真实批次 expectedCount 均大于 0；未覆盖批次级 0 应测的“—”显示',
    )
  }
  if (!workload.teachers.some((teacher) => teacher.completionRate === null)) {
    addUncovered(
      'live-null-teacher-rate',
      '教师完成率为 null 显示“—”',
      '本次真实教师均有完成率或无效行不适用；未覆盖教师级 null 完成率',
    )
  }
  if (batches.length > 0) {
    addUncovered(
      'live-initial-empty-batches',
      '初始“暂无批次”空态',
      '本次真实数据存在批次；未覆盖初始全部学期无批次的空态',
    )
  }
  if (workload.teachers.length > 0) {
    addUncovered(
      'live-empty-teachers',
      '“暂无教师数据”空态',
      '本次真实数据存在教师；且无批次学期不可通过 availableTerms 选择，未覆盖空教师列表',
    )
  }
  if (terms.length > 0) {
    addUncovered(
      'live-empty-term-filter',
      '“该学期暂无批次”筛选空态',
      '学期下拉选项全部来自 availableTerms（每个选项都至少有一个批次），正常 UI 无法选择无批次学期',
    )
  }
  if (terms.length > 0 && terms.length < 2) {
    addUncovered(
      'live-multi-term',
      '第二学期筛选',
      `本次真实数据仅有 ${terms.length} 个学期，未覆盖多学期切换`,
    )
  }
  const untested = [...new Set(scenarios.flatMap((scenario) => scenario.termCoverage?.untestedTerms || []))]
  if (untested.length > 0) {
    addUncovered(
      'live-untested-terms',
      '部分学期未测试',
      `为提高验证稳定性仅测试前 4 个学期，未测试：${untested.join('、')}`,
    )
  }
}

async function main() {
  log('=== FR-08 live 浏览器 E2E 开始 ===')
  log(`Started at ${result.startedAt}; frontend=${FRONTEND}; backend=${BACKEND}`)
  const browserCandidates = [
    process.env.EDGE_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ].filter(Boolean)
  const edgePath = browserCandidates.find((candidate) => fs.existsSync(candidate)) || null
  const preflight = await probeServicesWithRetry(5, 2000)
  const gitStatusText = runGitText(['status', '--porcelain'])
  const environment = {
    node: process.version,
    nodePath: process.execPath,
    playwrightCore: readPlaywrightVersion(),
    edgePath,
    browserVersion: null,
    frontendBase: FRONTEND,
    backendBase: BACKEND,
    viewports: VIEWPORTS,
    headless: true,
    mockInterception: false,
    preflight,
    postflight: null,
    serviceAvailableAfter: null,
    sourceFilesBefore: hashSources(),
    sourceFilesAfter: null,
    sourceFilesChanged: [],
    gitHead: (runGitText(['rev-parse', 'HEAD']) || readGitHeadFallback() || '').trim() || null,
    gitStatus: summarizeGitStatus(gitStatusText),
    jarFiles: listJarFiles(),
    database: {
      host: '127.0.0.1',
      port: 3307,
      name: 'health_check（项目环境约定；脚本未直接查询）',
      tcpReachable: preflight.db.reachable,
      queried: false,
    },
    notes: [
      'No page.route interception.',
      'Browser business API calls are read-only GET; POST /api/v1/sessions is the only permitted write (login).',
      'Known login bootstrap GET /api/v1/me 401 is recorded and classified as expected.',
      'Shared environment: pre/post service availability and source hashes are recorded; HTTP alone cannot identify backend PID restart.',
    ],
  }
  result.environment = environment
  log(`服务预检：${JSON.stringify({
    frontend: preflight.frontend.status,
    backend: preflight.backend.status,
    proxy: preflight.proxy.status,
    db: preflight.db.reachable,
    attempts: preflight.attempts,
  })}`)
  if (!preflight.frontend.ok || !preflight.backend.ok || !preflight.proxy.ok) {
    result.environment.postflight = preflight
    result.error = { phase: 'preflight', message: '前端/后端/5173 代理不可用，不启动浏览器', preflight }
    finalize({ runStatus: 'blocked', error: result.error })
    return
  }
  if (!preflight.db.reachable) {
    warnings.push('MySQL 3307 TCP 探测不可达（服务仍可响应，继续仅做只读浏览器验证）')
  }
  if (!edgePath) {
    result.error = { phase: 'browser-launch', message: '未找到 Edge/Chrome，可通过 EDGE_PATH 指定' }
    finalize({ runStatus: 'blocked', error: result.error })
    return
  }

  let browser = null
  try {
    log(`启动 Edge：${edgePath}（headless）`)
    browser = await chromium.launch({ executablePath: edgePath, headless: true, args: ['--no-sandbox'] })
    result.environment.browserVersion = browser.version()
    log(`浏览器已启动：${result.environment.browserVersion}`)
  } catch (err) {
    const info = errorInfo(err)
    log('浏览器启动失败/被阻塞：' + JSON.stringify(info))
    result.error = { phase: 'browser-launch', ...info }
    result.environment.postflight = await probeServicesWithRetry(2, 1000)
    finalize({ runStatus: 'blocked', error: result.error })
    return
  }

  try {
    for (const vp of VIEWPORTS) {
      try {
        await runScenario(browser, vp)
      } catch (err) {
        const info = errorInfo(err)
        log(`场景 ${vp.width}x${vp.height} 中断：${JSON.stringify(info)}`)
        addCheck(
          `scenario-${vp.key}-error`,
          `场景 ${vp.width}x${vp.height} 完整执行且未发生脚本/页面中断`,
          false,
          info,
        )
      }
    }
  } finally {
    await browser.close().catch(() => {})
  }

  const postflight = await probeServicesWithRetry(3, 1500)
  result.environment.postflight = postflight
  result.environment.serviceAvailableAfter = Boolean(
    postflight.frontend.ok && postflight.backend.ok && postflight.proxy.ok,
  )
  if (!result.environment.serviceAvailableAfter) {
    warnings.push('运行结束后服务探测未通过，可能被并行会话重启或中断；请结合 run.log 复核。')
  }
  result.environment.sourceFilesAfter = hashSources()
  result.environment.sourceFilesChanged = computeSourceChanges(
    result.environment.sourceFilesBefore,
    result.environment.sourceFilesAfter,
  )
  if (result.environment.sourceFilesChanged.length > 0) {
    warnings.push(
      `运行期间 FR-08 相关源码发生变化：${result.environment.sourceFilesChanged
        .map((item) => item.path)
        .join('、')}；本次证据可能跨源码版本。`,
    )
  }
  const headAfter = (runGitText(['rev-parse', 'HEAD']) || readGitHeadFallback() || '').trim() || null
  result.environment.gitHeadAfter = headAfter
  if (headAfter && environment.gitHead && headAfter !== environment.gitHead) {
    warnings.push(`运行期间 git HEAD 从 ${environment.gitHead} 变为 ${headAfter}`)
  }
  await addLiveDataUncovered()
  finalize()
}

try {
  await main()
} catch (err) {
  const info = errorInfo(err)
  log('脚本未捕获异常：' + JSON.stringify(info))
  if (!result.error) result.error = { phase: 'unhandled', ...info }
  finalize({ runStatus: 'failed', error: result.error })
}
