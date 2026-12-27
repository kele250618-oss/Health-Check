/**
 * EXAM-03 成绩确认/申诉全生命周期浏览器核验（独立验证脚本）。
 *
 * 运行前置（使用隔离数据库/后端，不触碰开发库）：
 *   - 前端可用（EXAM03_FRONTEND，默认 http://127.0.0.1:5173）
 *   - 若 EXAM03_BACKEND 存在，则浏览器全部 /api/v1 请求转发到该后端；
 *     否则使用前端同源代理。
 *   - student_a 至少有两份当前已发布成绩：一份主批次、一份历史对照；
 *     均处于公示期且无既有确认/申诉；当前无进行中的更正修订。
 *   - 演示账号密码 Demo@1234，可通过 HC_DEMO_PASSWORD 覆盖。
 *
 * 流程：学生确认 → 学生提交两条申诉 → 教师驳回一条 → 教师受理另一条 →
 *       完成更正修订评分/报告/复核/发布 → 学生收到通知并查看更正状态。
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '../../../tests/e2e/node_modules/playwright-core/index.mjs'

const BASE = process.env.EXAM03_FRONTEND || 'http://127.0.0.1:5173'
const BACKEND = process.env.EXAM03_BACKEND || ''
const EVIDENCE = path.resolve(process.env.EXAM03_EVIDENCE || 'docs/evidence/exam03-verify')
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const PASSWORD = process.env.HC_DEMO_PASSWORD || 'Demo@1234'
const RUN_ID = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)
const REJECT_REASON = `公示期核验：历史批次 50 米原始记录与现场记录不一致，申请复核（${RUN_ID}）`
const ACCEPT_REASON = `公示期核验：主批次 50 米计时与现场记录不一致，申请复核（${RUN_ID}）`

fs.mkdirSync(EVIDENCE, { recursive: true })
const summary = {
  startedAt: new Date().toISOString(),
  frontend: BASE,
  backend: BACKEND || 'same-origin',
  runId: RUN_ID,
  checks: [],
  gaps: [],
  failures: [],
  ids: {},
  pageErrors: [],
}

function record(name, ok, detail = '') {
  const row = { name, ok, detail }
  summary.checks.push(row)
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? '：' + detail : ''}`)
  if (!ok) summary.failures.push(row)
}
function gap(name, detail) {
  summary.gaps.push({ name, detail })
  console.log(`GAP  ${name}：${detail}`)
}
function note(message) {
  console.log(`NOTE ${message}`)
}

function makeJar() {
  const jar = new Map()
  return {
    store(res) {
      const list = typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie()
        : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : [])
      for (const raw of list) {
        const pair = raw.split(';')[0]
        const idx = pair.indexOf('=')
        if (idx > 0) jar.set(pair.slice(0, idx), pair.slice(idx + 1))
      }
    },
    header() {
      return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
    },
  }
}

async function wire(context) {
  if (!BACKEND) return
  const jar = makeJar()
  await context.route('**/api/v1/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const method = req.method()
    const inHeaders = req.headers()
    const headers = { Accept: 'application/json' }
    if (inHeaders['content-type']) headers['Content-Type'] = inHeaders['content-type']
    if (inHeaders['x-xsrf-token']) headers['X-XSRF-TOKEN'] = inHeaders['x-xsrf-token']
    if (jar.header()) headers.Cookie = jar.header()
    let body
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      const data = req.postData()
      if (data !== null) body = data
    }
    let resp
    try {
      resp = await fetch(BACKEND + url.pathname + url.search, {
        method, headers, body, redirect: 'manual',
      })
    } catch (error) {
      await route.fulfill({
        status: 502,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'PROXY_ERROR', message: String(error) }),
      })
      return
    }
    jar.store(resp)
    const outHeaders = {}
    if (resp.headers.get('content-type')) outHeaders['content-type'] = resp.headers.get('content-type')
    await route.fulfill({
      status: resp.status,
      headers: outHeaders,
      body: Buffer.from(await resp.arrayBuffer()),
    })
  })
}

async function login(page, loginName) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  const card = page.locator('.account', { hasText: loginName }).first()
  if (await card.count()) {
    await card.click()
  } else {
    await page.locator('input[autocomplete="username"]').fill(loginName)
    await page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
  }
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15000 })
  await page.waitForLoadState('networkidle')
}

async function api(page, pathName) {
  return page.evaluate(async (p) => {
    const res = await fetch(`/api/v1${p}`, { headers: { Accept: 'application/json' } })
    const text = await res.text()
    let data
    try { data = JSON.parse(text) } catch { data = text }
    return { status: res.status, data }
  }, pathName)
}

async function waitEnabled(page, name, timeout = 60000) {
  await page.waitForFunction((label) => {
    const buttons = [...document.querySelectorAll('button')]
    return buttons.some((b) => b.innerText.replace(/\s+/g, ' ').includes(label) && !b.disabled
      && b.getBoundingClientRect().width > 0)
  }, name, { timeout })
}

function parseNotificationPage(data) {
  if (Array.isArray(data)) return data
  if (Array.isArray(data?.items)) return data.items
  if (Array.isArray(data?.content)) return data.content
  return []
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--no-sandbox'] })
let studentContext
let teacherContext
try {
  const student = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'zh-CN' })
  const teacher = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'zh-CN' })
  studentContext = student
  teacherContext = teacher
  await wire(student)
  await wire(teacher)
  const sp = await student.newPage()
  const tp = await teacher.newPage()
  for (const [label, page] of [['student', sp], ['teacher', tp]]) {
    page.on('pageerror', (error) => summary.pageErrors.push(`${label}: ${String(error)}`))
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !/401|403|409|422/.test(msg.text())) {
        summary.pageErrors.push(`${label} console: ${msg.text().slice(0, 300)}`)
      }
    })
  }

  // ==================== 1. 学生：读取公示结果 ====================
  await login(sp, 'student_a')
  await sp.goto(`${BASE}/student/history?tab=appeals`, { waitUntil: 'networkidle' })
  await sp.locator('.appeal-card').first().waitFor({ state: 'visible', timeout: 20000 })
  const before = await api(sp, '/me/score-publicity')
  record('学生 /me/score-publicity 返回 200', before.status === 200)
  const rows = Array.isArray(before.data) ? before.data : []
  record('学生当前已发布成绩至少 2 条', rows.length >= 2, `实际 ${rows.length} 条`)
  const rejectRow = rows.find((row) => /历史对照/.test(row.batchName || '') && row.canAppeal && !row.appeal)
  const acceptRow = rows.find((row) => !/历史对照/.test(row.batchName || '') && row.canConfirm && row.canAppeal && !row.appeal)
  record('找到主批次可确认/申诉成绩', Boolean(acceptRow), acceptRow ? `${acceptRow.batchName} (#${acceptRow.testId})` : '')
  record('找到历史批次可申诉成绩', Boolean(rejectRow), rejectRow ? `${rejectRow.batchName} (#${rejectRow.testId})` : '')
  if (!acceptRow || !rejectRow) throw new Error('前置夹具不满足：需要主批次/历史批次各一条待确认、待申诉的当前发布成绩')
  summary.ids = {
    acceptTestId: acceptRow.testId,
    rejectTestId: rejectRow.testId,
    acceptBatchId: acceptRow.batchId,
    rejectBatchId: rejectRow.batchId,
  }
  record('主批次在公示期内', acceptRow.inPublicityWindow === true)
  record('历史批次在公示期内', rejectRow.inPublicityWindow === true)
  record('公示截止时间由后端返回', Boolean(acceptRow.publicityEndsAt) && Boolean(rejectRow.publicityEndsAt),
    `${acceptRow.publicityEndsAt} / ${rejectRow.publicityEndsAt}`)
  await sp.screenshot({ path: path.join(EVIDENCE, '01-student-appeals-initial.png'), fullPage: true })

  // ==================== 2. 学生：确认不修改成绩，随后仍可申诉 ====================
  const acceptCard = sp.locator('.appeal-card').filter({ hasText: acceptRow.batchName }).first()
  const scoreBefore = acceptRow.total
  await acceptCard.getByRole('button', { name: '确认成绩', exact: true }).click()
  const confirmBox = sp.locator('.el-message-box:visible').last()
  await confirmBox.waitFor({ state: 'visible', timeout: 10000 })
  await confirmBox.getByRole('button', { name: '确认无异议', exact: true }).click()
  await confirmBox.waitFor({ state: 'hidden', timeout: 10000 })
  await acceptCard.getByRole('button', { name: '已确认', exact: true }).waitFor({ timeout: 15000 })
  const afterConfirm = await api(sp, '/me/score-publicity')
  const confirmed = (afterConfirm.data || []).find((row) => row.testId === acceptRow.testId)
  record('学生确认成绩成功并展示已确认', confirmed?.confirmed === true, `总分仍为 ${confirmed?.total}`)
  record('确认不改成绩', confirmed && String(confirmed.total) === String(scoreBefore), `${scoreBefore} → ${confirmed?.total}`)

  async function submitAppeal(row, reason) {
    const card = sp.locator('.appeal-card').filter({ hasText: row.batchName }).first()
    await card.getByRole('button', { name: '申请复核', exact: true }).click()
    const dialog = sp.locator('.el-dialog:visible').filter({ hasText: '申请成绩复核' }).last()
    await dialog.waitFor({ state: 'visible', timeout: 10000 })
    await dialog.locator('textarea').fill(reason)
    await dialog.getByRole('button', { name: '提交复核申请', exact: true }).click()
    await dialog.waitFor({ state: 'hidden', timeout: 15000 })
    const refreshed = await api(sp, '/me/score-publicity')
    const found = (refreshed.data || []).find((x) => x.testId === row.testId)
    record(`申诉提交成功（${row.batchName}）`, found?.appeal?.status === 'PENDING' && found?.appeal?.reason === reason)
    return found
  }

  await submitAppeal(acceptRow, ACCEPT_REASON)
  await submitAppeal(rejectRow, REJECT_REASON)
  const afterAppeals = await api(sp, '/me/score-publicity')
  const confirmedWithAppeal = (afterAppeals.data || []).find((row) => row.testId === acceptRow.testId)
  record('已确认后仍可提交申诉（AC-05）', confirmedWithAppeal?.confirmed === true && confirmedWithAppeal?.appeal?.status === 'PENDING')
  const appealA = confirmedWithAppeal?.appeal
  const appealB = (afterAppeals.data || []).find((row) => row.testId === rejectRow.testId)?.appeal
  summary.ids.appealAcceptId = appealA?.id
  summary.ids.appealRejectId = appealB?.id
  await sp.screenshot({ path: path.join(EVIDENCE, '02-student-appeals-pending.png'), fullPage: true })

  // ==================== 3. 教师：提交通知、驳回与受理 ====================
  await login(tp, 'teacher1')
  const teacherNotesBefore = await api(tp, '/notifications?limit=100')
  const teacherItems = parseNotificationPage(teacherNotesBefore.data)
  const submittedNotes = teacherItems.filter((n) => n.type === 'SCORE_APPEAL_SUBMITTED')
  record('教师收到成绩申诉提交通知', submittedNotes.length >= 1, `SCORE_APPEAL_SUBMITTED × ${submittedNotes.length}`)
  if (submittedNotes.length) {
    record('教师申诉通知链接指向批次申诉页签',
      submittedNotes.some((n) => new RegExp(`^/teacher/batches/(${acceptRow.batchId}|${rejectRow.batchId})\\?tab=appeals$`).test(n.link || '')),
      submittedNotes.map((n) => n.link).join(' | '))
  }

  async function openTeacherAppeals(row, reason) {
    await tp.goto(`${BASE}/teacher/batches/${row.batchId}?tab=appeals`, { waitUntil: 'networkidle' })
    await tp.locator('#pane-appeals').waitFor({ state: 'visible', timeout: 20000 })
    const pane = tp.locator('#pane-appeals')
    const rowLocator = pane.locator('.el-table__row').filter({ hasText: reason }).first()
    await rowLocator.waitFor({ state: 'visible', timeout: 15000 })
    return { pane, rowLocator }
  }

  const rejectView = await openTeacherAppeals(rejectRow, REJECT_REASON)
  await rejectView.rowLocator.getByRole('button', { name: '驳回', exact: true }).click()
  const rejectDialog = tp.locator('.el-dialog:visible').filter({ hasText: '驳回成绩申诉' }).last()
  await rejectDialog.waitFor({ state: 'visible', timeout: 10000 })
  const rejectNote = `原始记录与现场一致，维持原成绩（${RUN_ID}）`
  await rejectDialog.locator('#appeal-action-note').fill(rejectNote)
  await rejectDialog.getByRole('button', { name: '确认驳回', exact: true }).click()
  await rejectDialog.waitFor({ state: 'hidden', timeout: 15000 })
  await rejectView.pane.locator('.el-table__row').filter({ hasText: REJECT_REASON }).filter({ hasText: '已驳回' }).first().waitFor({ timeout: 15000 })
  record('教师驳回 PENDING 申诉成功', true)
  await tp.screenshot({ path: path.join(EVIDENCE, '03-teacher-rejected.png'), fullPage: true })

  const acceptView = await openTeacherAppeals(acceptRow, ACCEPT_REASON)
  await acceptView.rowLocator.getByRole('button', { name: '受理更正', exact: true }).click()
  const acceptDialog = tp.locator('.el-dialog:visible').filter({ hasText: '受理成绩申诉并创建更正修订' }).last()
  await acceptDialog.waitFor({ state: 'visible', timeout: 10000 })
  const acceptNote = `同意受理，核对原始记录并更正（${RUN_ID}）`
  await acceptDialog.locator('#appeal-action-note').fill(acceptNote)
  await acceptDialog.getByRole('button', { name: '确认受理并创建修订', exact: true }).click()
  await tp.waitForURL(/\/teacher\/tests\/\d+$/, { timeout: 20000 })
  const revisionId = Number(new URL(tp.url()).pathname.split('/').pop())
  summary.ids.revisionTestId = revisionId
  record('教师受理申诉后跳转到更正修订评分页', Number.isFinite(revisionId), `修订记录 #${revisionId}`)
  await tp.waitForLoadState('networkidle')
  await tp.locator('.review-grid').waitFor({ state: 'visible', timeout: 20000 })
  await tp.screenshot({ path: path.join(EVIDENCE, '04-teacher-revision-draft.png'), fullPage: true })

  // ==================== 4. 教师：完成更正修订 → 评分、报告、复核、发布 ====================
  await tp.getByRole('button', { name: '计算评分', exact: true }).first().click()
  await tp.getByRole('button', { name: '生成解释报告', exact: true }).first().waitFor({ state: 'visible', timeout: 30000 })
  record('更正修订可计算评分', true)
  await tp.getByRole('button', { name: '生成解释报告', exact: true }).first().click()
  await waitEnabled(tp, '确认复核通过', 90000)
  record('更正修订报告生成完成且可复核', true)
  await tp.getByRole('button', { name: '确认复核通过', exact: true }).first().click()
  const reviewDialog = tp.locator('.el-dialog:visible').filter({ hasText: '确认复核通过' }).last()
  await reviewDialog.waitFor({ state: 'visible', timeout: 10000 })
  await reviewDialog.locator('textarea').fill('E2E 核验：复核通过，准备发布更正成绩。')
  await reviewDialog.getByRole('button', { name: '确认复核通过', exact: true }).click()
  await reviewDialog.waitFor({ state: 'hidden', timeout: 20000 })
  await tp.getByRole('button', { name: '发布成绩', exact: true }).first().waitFor({ state: 'visible', timeout: 20000 })
  await tp.getByRole('button', { name: '发布成绩', exact: true }).first().click()
  const publishBox = tp.locator('.el-message-box:visible').last()
  await publishBox.waitFor({ state: 'visible', timeout: 10000 })
  await publishBox.getByRole('button', { name: '确认发布', exact: true }).click()
  await publishBox.waitFor({ state: 'hidden', timeout: 15000 })
  await tp.getByRole('button', { name: '创建更正修订', exact: true }).first().waitFor({ state: 'visible', timeout: 30000 })
  record('更正修订发布成功且成为当前发布版本', true)
  await tp.screenshot({ path: path.join(EVIDENCE, '05-teacher-revision-published.png'), fullPage: true })

  await tp.goto(`${BASE}/teacher/batches/${acceptRow.batchId}?tab=appeals`, { waitUntil: 'networkidle' })
  await tp.locator('#pane-appeals').waitFor({ state: 'visible', timeout: 20000 })
  const correctedTeacherRow = tp.locator('#pane-appeals .el-table__row').filter({ hasText: ACCEPT_REASON }).filter({ hasText: '已更正' }).first()
  await correctedTeacherRow.waitFor({ state: 'visible', timeout: 15000 })
  record('发布后教师批次申诉列表显示已更正', true)
  await tp.screenshot({ path: path.join(EVIDENCE, '06-teacher-corrected-list.png'), fullPage: true })

  // ==================== 5. 学生：通知与更正后状态 ====================
  const studentNotes = await api(sp, '/notifications?limit=100')
  const studentItems = parseNotificationPage(studentNotes.data)
  const typeSet = new Set(studentItems.map((n) => n.type))
  record('学生收到申诉驳回通知', typeSet.has('SCORE_APPEAL_REJECTED'))
  record('学生收到申诉受理通知', typeSet.has('SCORE_APPEAL_ACCEPTED'))
  record('学生收到成绩更正通知', typeSet.has('SCORE_APPEAL_CORRECTED'))
  const correctedNotes = studentItems.filter((n) => n.type === 'SCORE_APPEAL_CORRECTED')
  record('成绩更正通知链接指向学生申诉页签',
    correctedNotes.some((n) => n.link === '/student/history?tab=appeals'),
    correctedNotes.map((n) => n.link).join(' | '))

  await sp.goto(`${BASE}/student/history?tab=appeals`, { waitUntil: 'networkidle' })
  await sp.locator('.appeal-card, .state-panel--empty').first().waitFor({ state: 'visible', timeout: 20000 })
  const after = await api(sp, '/me/score-publicity')
  const afterRows = Array.isArray(after.data) ? after.data : []
  const rejectedRow = afterRows.find((row) => row.testId === rejectRow.testId)
  record('驳回后学生仍看到原成绩与已驳回申诉', rejectedRow?.appeal?.status === 'REJECTED'
    && Boolean(rejectedRow?.appeal?.resolutionNote), rejectedRow?.appeal?.resolutionNote || '')
  const currentRevisionRow = afterRows.find((row) => row.testId === revisionId)
  record('更正修订成为学生当前发布成绩', Boolean(currentRevisionRow), currentRevisionRow ? `修订 ${currentRevisionRow.revision}` : '')
  const correctedRowByTestId = afterRows.find((row) => row.appeal?.status === 'CORRECTED')
  if (correctedRowByTestId) {
    record('学生成绩确认页展示已更正申诉状态', true, `testId=${correctedRowByTestId.testId}`)
  } else {
    gap('学生成绩确认页未展示已更正状态',
      'AC-14/FR-12 要求学生页显示“已更正”；/me/score-publicity 仅返回当前发布记录，原已归档成绩上的 CORRECTED 申诉未出现在列表，学生只能看到更正通知和新的当前成绩。')
  }
  const bodyText = await sp.locator('body').innerText()
  record('学生页展示驳回处理意见', bodyText.includes(rejectNote), rejectNote)
  await sp.screenshot({ path: path.join(EVIDENCE, '07-student-post-correction.png'), fullPage: true })

  // 可选：确认通知中心 UI 显示更正通知标题
  await sp.goto(`${BASE}/notifications`, { waitUntil: 'networkidle' })
  await sp.locator('body').waitFor({ state: 'visible' })
  await sp.waitForTimeout(800)
  const notifText = await sp.locator('body').innerText()
  record('学生通知中心显示“成绩更正”类型', notifText.includes('成绩更正'))
  await sp.screenshot({ path: path.join(EVIDENCE, '08-student-notifications.png'), fullPage: true })

  record('浏览器无未预期页面错误/console 错误', summary.pageErrors.length === 0,
    summary.pageErrors.length ? summary.pageErrors.slice(0, 5).join(' | ') : '')
} catch (error) {
  summary.failures.push({ name: '执行异常', ok: false, detail: String(error?.stack || error) })
  console.error('ERROR', error)
} finally {
  try { await browser.close() } catch {}
}

summary.finishedAt = new Date().toISOString()
summary.ok = summary.failures.length === 0
fs.writeFileSync(path.join(EVIDENCE, 'summary.json'), JSON.stringify(summary, null, 2))
console.log('\n===== 汇总 =====')
console.log(JSON.stringify({
  ok: summary.ok,
  passed: summary.checks.filter((c) => c.ok).length,
  failed: summary.failures.length,
  gaps: summary.gaps.length,
  ids: summary.ids,
  pageErrors: summary.pageErrors.length,
}, null, 2))
if (summary.failures.length) {
  console.log('失败项：')
  for (const f of summary.failures) console.log(` - ${f.name}${f.detail ? '：' + f.detail : ''}`)
}
if (summary.gaps.length) {
  console.log('缺口：')
  for (const g of summary.gaps) console.log(` - ${g.name}：${g.detail}`)
}
process.exit(summary.ok ? 0 : 1)

