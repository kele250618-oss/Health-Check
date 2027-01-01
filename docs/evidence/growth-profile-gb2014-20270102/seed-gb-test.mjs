/**
 * 用真实后端 API 为 student_a 补全国标 GB_2014 v1 体测成绩（仅操作开发库 health_check）：
 *   1) admin 维护 student_a 性别=男(MALE)、年级=大一(UG1) → 国标分组 UG1_M
 *   2) teacher1 创建 GB_2014 v1 正式批次（class 1）
 *   3) 为 student_a 建体测记录，录入全部项目原始值（身高/体重/肺活量/50米/坐位体前屈/立定跳远/引体向上/1000米）
 *   4) 评分 → 生成报告 → 教师复核 → 发布
 *   5) student_a 拉取 GET /growth/me/profile 与情景模拟，核对整页按国标评分
 * 运行：node docs/evidence/growth-profile-gb2014-20270102/seed-gb-test.mjs（归档副本；原始运行文件为 .runtime/gb-profile/seed.mjs）
 * 说明：这是会写开发库的补数脚本（幂等：按批次名复用批次、按名单 testId 复用体测记录；JSON 产物写到同目录）。
 *       正式验收请用只读的 verify.mjs。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const BASE = process.env.HC_API || 'http://127.0.0.1:18080/api/v1'
const BATCH_NAME = '2026 年秋季学期体质健康测试（国家学生体质健康标准）'
const TERM = '2026-2027 学年第一学期'
const GB_RULE_SET_ID = 2
const CLASS_ID = 1
const STUDENT_ID = 4
const STUDENT_LOGIN = 'student_a'

// 与既有模拟体测保持同一名学生的 50 米 8.0 秒、立定跳远 205 厘米，其余项目按国标大学一年级男生常见水平补齐
const RESULTS = [
  { itemCode: 'height', value: 175.0, unit: 'cm' },
  { itemCode: 'weight', value: 68.0, unit: 'kg' },
  { itemCode: 'vital_capacity', value: 4100, unit: 'mL' },
  { itemCode: 'run50', value: 8.0, unit: 's' },
  { itemCode: 'sit_reach', value: 15.2, unit: 'cm' },
  { itemCode: 'jump', value: 205.0, unit: 'cm' },
  { itemCode: 'pullup', value: 12, unit: '次' },
  { itemCode: 'run1000', value: 240, unit: 's' },
]

function save(name, data) {
  fs.writeFileSync(path.join(__dirname, name), JSON.stringify(data, null, 2))
  console.log('  saved', name)
}

class Session {
  constructor() {
    this.cookies = new Map()
    this.csrf = ''
  }
  cookieHeader() {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
  }
  store(res) {
    const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : []
    for (const line of list) {
      const pair = line.split(';')[0]
      const idx = pair.indexOf('=')
      if (idx > 0) this.cookies.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim())
    }
  }
  async request(method, p, body) {
    const headers = { Accept: 'application/json' }
    if (this.cookies.size) headers.Cookie = this.cookieHeader()
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (!['GET', 'HEAD'].includes(method) && this.csrf) headers['X-XSRF-TOKEN'] = this.csrf
    const res = await fetch(BASE + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    this.store(res)
    const text = await res.text()
    let data = text
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      /* keep text */
    }
    return { status: res.status, data }
  }
  async refreshCsrf() {
    const r = await this.request('GET', '/auth/csrf')
    if (r.status !== 200 || !r.data || !r.data.token) throw new Error('csrf failed: ' + JSON.stringify(r))
    this.csrf = r.data.token
  }
  async login(login, password = 'Demo@1234') {
    await this.refreshCsrf()
    const r = await this.request('POST', '/sessions', { login, password })
    if (r.status !== 200) throw new Error(`login ${login} failed: ${r.status} ${JSON.stringify(r.data)}`)
    await this.refreshCsrf()
    return r.data
  }
  async must(method, p, body, expected = [200, 201]) {
    const r = await this.request(method, p, body)
    if (!expected.includes(r.status)) {
      throw new Error(`${method} ${p} -> ${r.status} ${JSON.stringify(r.data).slice(0, 1200)}`)
    }
    return r.data
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function main() {
  console.log('▶ 0. 登录 admin / teacher1 / student_a')
  const admin = new Session()
  await admin.login('admin')
  const teacher = new Session()
  await teacher.login('teacher1')
  const student = new Session()
  await student.login(STUDENT_LOGIN)

  console.log('▶ 1. admin 维护 student_a 性别=男 / 年级=大一')
  const userView = await admin.must('PUT', `/admin/users/${STUDENT_ID}/profile`, { sex: 'MALE', grade: 'UG1' })
  save('admin-user-profile.json', userView)
  console.log('  sex=' + userView.sex + ' grade=' + userView.grade)

  console.log('▶ 2. teacher1 创建/复用 GB_2014 v1 正式批次')
  const batches = await teacher.must('GET', '/batches')
  let batch = batches.find((b) => b.name === BATCH_NAME)
  if (batch) {
    console.log('  复用已有批次 ' + batch.id)
  } else {
    batch = await teacher.must('POST', `/classes/${CLASS_ID}/batches`, { name: BATCH_NAME, term: TERM, ruleSetId: GB_RULE_SET_ID })
    console.log('  新建批次 ' + batch.id + ' mode=' + batch.mode)
  }
  const batchId = batch.id
  save('batch-detail.json', batch)

  const roster = await teacher.must('GET', `/batches/${batchId}/roster`)
  const rosterRow = (roster || []).find((r) => Number(r.studentId) === STUDENT_ID)
  console.log('  名单中 student_a 分组=' + (rosterRow ? rosterRow.groupCode : '(未在册)'))
  if (!rosterRow || rosterRow.groupCode !== 'UG1_M') {
    throw new Error('student_a 未按国标分组到 UG1_M，实际=' + (rosterRow && rosterRow.groupCode))
  }

  console.log('▶ 3. 建立体测记录并录入全部测试项')
  let testId = rosterRow.testId
  if (!testId) {
    const created = await teacher.must('POST', `/batches/${batchId}/tests`, { studentId: STUDENT_ID, attemptType: 'REGULAR' })
    testId = created.id
    console.log('  新建体测记录 testId=' + testId + ' groupCode=' + created.groupCode)
  } else {
    console.log('  复用已有体测记录 testId=' + testId)
  }

  const afterResults = await teacher.must('PUT', `/tests/${testId}/results`, { results: RESULTS })
  console.log('  录入后状态=' + afterResults.status + ' results=' + afterResults.results.length)

  console.log('▶ 4. 评分')
  const scored = await teacher.must('POST', `/tests/${testId}/score`)
  save('test-scored.json', scored)
  console.log('  评分后状态=' + scored.status + ' total=' + scored.total + ' grade=' + scored.grade)
  for (const r of scored.results || []) {
    console.log('   - ' + r.itemCode + ' value=' + r.value + r.unit + ' points=' + r.points + ' weight=' + r.weight)
  }

  console.log('▶ 5. 生成报告并等待完成')
  let reportId = null
  let reportStatus = null
  const detailBeforeReport = await teacher.must('GET', `/tests/${testId}`)
  if (detailBeforeReport.report && ['COMPLETED', 'FALLBACK'].includes(detailBeforeReport.report.status)) {
    reportId = detailBeforeReport.report.id
    reportStatus = detailBeforeReport.report.status
  } else {
    const task = await teacher.must('POST', `/tests/${testId}/reports`)
    reportId = task.reportId
    console.log('  reportId=' + reportId + ' status=' + task.status)
    for (let i = 0; i < 60; i++) {
      await sleep(1000)
      const rep = await teacher.must('GET', `/reports/${reportId}`)
      reportStatus = rep.status
      if (['COMPLETED', 'FALLBACK'].includes(reportStatus)) break
    }
  }
  console.log('  报告状态=' + reportStatus)
  if (!['COMPLETED', 'FALLBACK'].includes(reportStatus)) throw new Error('报告未完成：' + reportStatus)

  console.log('▶ 6. 教师复核 → 发布')
  const detailNow = await teacher.must('GET', `/tests/${testId}`)
  let current = detailNow.status
  if (current === 'SCORED') {
    const reviewed = await teacher.must('POST', `/tests/${testId}/review`, {})
    current = reviewed.status
    console.log('  复核后状态=' + current)
  }
  if (current === 'REVIEWED') {
    const published = await teacher.must('POST', `/tests/${testId}/publish`, {})
    current = published.status
    console.log('  发布后状态=' + current)
    save('test-published.json', published)
  }
  if (current !== 'PUBLISHED') throw new Error('发布未成功，当前状态=' + current)

  console.log('▶ 7. student_a 读取体质画像（应整页按 GB_2014 v1 国标评分）')
  const profile = await student.must('GET', '/growth/me/profile')
  save('profile-after.json', profile)
  console.log('  testId=' + profile.testId + ' ruleSet=' + profile.ruleSetCode + ' v' + profile.ruleSetVersion
    + ' demo=' + profile.demo + ' group=' + profile.groupCode + ' total=' + profile.total)
  for (const d of profile.dimensions || []) {
    console.log('   - ' + d.code + ' ' + d.label + ' [' + d.status + '/' + d.statusLabel + '] ' + (d.evidences || []).map((e) => e.itemCode + '=' + e.value + e.unit + '→' + e.points + '分').join(' ; '))
  }
  for (const d of profile.bodyDimensions || []) {
    console.log('   - BODY ' + d.label + ' [' + d.status + '] ' + (d.evidences || []).map((e) => e.itemCode + '=' + e.value + e.unit + '→' + e.points + '分').join(' ; '))
  }
  console.log('   优势=' + (profile.strengthItems || []).map((e) => e.itemCode).join(',') + ' 关注=' + (profile.focusCandidates || []).map((e) => e.itemCode).join(','))

  console.log('▶ 8. 情景模拟（国标）')
  const sim = await student.must('POST', '/growth/me/profile/simulate', { itemCode: 'run50', value: 7.9 })
  save('simulate-run50-7.9.json', sim)
  console.log('  run50 8.0→7.9: beforePoints=' + sim.beforePoints + ' afterPoints=' + sim.afterPoints
    + ' beforeTotal=' + sim.beforeTotal + ' afterTotal=' + sim.afterTotal + ' delta=' + sim.totalDelta)

  const summary = {
    at: new Date().toISOString(),
    batchId,
    testId,
    reportId,
    reportStatus,
    student: { id: STUDENT_ID, login: STUDENT_LOGIN, sex: 'MALE', grade: 'UG1', gbGroup: 'UG1_M' },
    profile: {
      ruleSet: profile.ruleSetCode + ' v' + profile.ruleSetVersion,
      demo: profile.demo,
      total: profile.total,
      dimensions: (profile.dimensions || []).map((d) => ({ code: d.code, label: d.label, status: d.status, evidences: (d.evidences || []).map((e) => ({ item: e.itemCode, value: e.value, unit: e.unit, points: e.points })) })),
      bodyDimensions: (profile.bodyDimensions || []).map((d) => ({ code: d.code, evidences: (d.evidences || []).map((e) => ({ item: e.itemCode, value: e.value, unit: e.unit, points: e.points })) })),
      strength: (profile.strengthItems || []).map((e) => e.itemCode),
      focus: (profile.focusCandidates || []).map((e) => e.itemCode),
    },
    simulation: { item: 'run50', from: 8.0, to: 7.9, beforePoints: sim.beforePoints, afterPoints: sim.afterPoints, beforeTotal: sim.beforeTotal, afterTotal: sim.afterTotal, delta: sim.totalDelta },
  }
  save('summary.json', summary)
  console.log('\nALL_DONE testId=' + testId)
}

main().catch((err) => {
  console.error('SEED_FAILED', err)
  process.exitCode = 1
})
