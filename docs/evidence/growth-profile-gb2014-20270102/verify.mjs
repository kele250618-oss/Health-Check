/**
 * 验收：student_a 的「体质画像与情景模拟」是否整页按《国家学生体质健康标准（2014年修订）》大学组 GB_2014 v1 评分。
 * 运行：node docs/evidence/growth-profile-gb2014-20270102/verify.mjs
 * 依赖：开发后端 http://127.0.0.1:18080（真实登录 student_a + 真实已发布成绩；只读画像 + 只读情景模拟，不写库、无 mock）。
 * 产物：同目录 report.json。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const BASE = process.env.HC_API || 'http://127.0.0.1:18080/api/v1'

class Session {
  constructor() {
    this.cookies = new Map()
    this.csrf = ''
  }
  async request(method, p, body) {
    const headers = { Accept: 'application/json' }
    if (this.cookies.size) headers.Cookie = [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (!['GET', 'HEAD'].includes(method) && this.csrf) headers['X-XSRF-TOKEN'] = this.csrf
    const res = await fetch(BASE + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : []
    for (const line of list) {
      const pair = line.split(';')[0]
      const idx = pair.indexOf('=')
      if (idx > 0) this.cookies.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim())
    }
    const text = await res.text()
    let data = text
    try { data = text ? JSON.parse(text) : null } catch {}
    return { status: res.status, data }
  }
  async csrfFetch() {
    const r = await this.request('GET', '/auth/csrf')
    this.csrf = r.data.token
  }
  async login(login, password = 'Demo@1234') {
    await this.csrfFetch()
    const r = await this.request('POST', '/sessions', { login, password })
    if (r.status !== 200) throw new Error('login failed ' + r.status + ' ' + JSON.stringify(r.data))
    await this.csrfFetch()
  }
}

const checks = []
const check = (name, ok, detail = '') => {
  checks.push({ name, ok: !!ok, detail })
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' :: ' + detail : ''))
}
const round1 = (n) => Math.round(n * 10) / 10
const near = (a, b, eps = 0.051) => Math.abs(Number(a) - Number(b)) <= eps

const s = new Session()
await s.login('student_a')

// ── 1. 画像口径：GB_2014 v1 / 非演示 / 分组 UG1_M ────────────────────────────
const profRes = await s.request('GET', '/growth/me/profile')
check('A0 GET /growth/me/profile 200', profRes.status === 200, 'status=' + profRes.status)
const p = profRes.data

check('A1 规则集为 GB_2014 v1', p.ruleSetCode === 'GB_2014' && Number(p.ruleSetVersion) === 1, `${p.ruleSetCode} v${p.ruleSetVersion}`)
check('A2 非演示规则（demo=false）', p.demo === false, 'demo=' + p.demo)
check('A3 国标分组为 UG1_M（大一男）', p.groupCode === 'UG1_M', 'group=' + p.groupCode)
check('A4 批次为 2026 年秋季学期体质健康测试（国家学生体质健康标准）', String(p.batchName).includes('国家学生体质健康标准'), p.batchName)

// ── 2. 五维齐全（GB 大学组 7 项 → 五维 + 身体形态）────────────────────────────
const DIM_CODES = ['SPEED', 'EXPLOSIVE', 'ENDURANCE', 'FLEXIBILITY', 'STRENGTH']
check('B1 五维代码与顺序固定', JSON.stringify(p.dimensions.map((d) => d.code)) === JSON.stringify(DIM_CODES), p.dimensions.map((d) => d.code).join(','))
check('B2 五维全部 MEASURED（无「未测」）', p.dimensions.every((d) => d.status === 'MEASURED' && d.statusLabel === '已测'),
  p.dimensions.map((d) => `${d.label}:${d.status}`).join(' '))

const dim = (code) => p.dimensions.find((d) => d.code === code)
const ev = (d, itemCode) => (d.evidences || []).find((e) => e.itemCode === itemCode)

// 每维明细：原始值 → 得分
const expected = [
  ['SPEED', 'run50', 8, 70],
  ['EXPLOSIVE', 'jump', 205, 50],
  ['ENDURANCE', 'run1000', 240, 72],
  ['ENDURANCE', 'vital_capacity', 4100, 76],
  ['FLEXIBILITY', 'sit_reach', 15.2, 76],
  ['STRENGTH', 'pullup', 12, 68],
]
for (const [code, itemCode, value, points] of expected) {
  const e = ev(dim(code), itemCode)
  check(`B3 ${code} ${itemCode} 原始值 ${value} → ${points} 分`, e && Number(e.value) === value && Number(e.points) === points,
    e ? `value=${e.value}${e.unit} points=${e.points} range=[${e.rangeLower}, ${e.rangeUpper}) ruleId=${e.ruleId}` : 'missing')
}
const body = p.bodyDimensions.find((d) => d.code === 'BODY')
const bmiEv = body && ev(body, 'bmi')
check('B4 BODY 身体形态 BMI 22.2 kg/m² → 100 分（由身高 175 / 体重 68 派生）', bmiEv && Number(bmiEv.value) === 22.2 && Number(bmiEv.points) === 100,
  bmiEv ? `value=${bmiEv.value}${bmiEv.unit} points=${bmiEv.points} range=[${bmiEv.rangeLower}, ${bmiEv.rangeUpper}]` : 'missing')

// 维度得分 = 该维度已评分证据 points 均值（前端雷达用的同一口径）
const dimScores = Object.fromEntries(DIM_CODES.map((c) => [c, round1(dim(c).evidences.reduce((a, e) => a + e.points, 0) / dim(c).evidences.length)]))
check('B5 五维画像得分 速度70 / 爆发力50 / 耐力74 / 柔韧性76 / 力量68',
  JSON.stringify(dimScores) === JSON.stringify({ SPEED: 70, EXPLOSIVE: 50, ENDURANCE: 74, FLEXIBILITY: 76, STRENGTH: 68 }), JSON.stringify(dimScores))

// ── 3. 总分：GB 权重（BMI .15 / 肺活量 .15 / 50米 .2 / 坐位体前屈 .1 / 立定跳远 .1 / 引体向上 .1 / 1000米 .2）──
const allEv = [...p.dimensions.flatMap((d) => d.evidences), ...p.bodyDimensions.flatMap((d) => d.evidences)]
const weightSum = round1(allEv.reduce((a, e) => a + Number(e.weight), 0))
const contributionSum = round1(allEv.reduce((a, e) => a + Number(e.contribution), 0))
check('C1 权重合计 = 1.00（GB 大学组男生权重）', near(weightSum, 1), 'weightSum=' + weightSum)
check('C2 加权贡献合计 = 总分 74.2（GB 等级：及格 60–79.9）', near(contributionSum, 74.2) && Number(p.total) === 74.2,
  `Σcontribution=${contributionSum} total=${p.total}`)

// ── 4. 相对优势 / 可关注薄弱（多映射维度去重后不再重复）─────────────────────
const strengthCodes = (p.strengthItems || []).map((e) => e.itemCode)
const focusCodes = (p.focusCandidates || []).map((e) => e.itemCode)
check('D1 相对优势 = 肺活量(76) + 坐位体前屈(76)，无重复项', JSON.stringify(strengthCodes) === JSON.stringify(['vital_capacity', 'sit_reach']), strengthCodes.join(','))
check('D2 可关注薄弱 = 立定跳远(50)', JSON.stringify(focusCodes) === JSON.stringify(['jump']), focusCodes.join(','))

// ── 5. 对比基线：旧 DEMO 成绩与国标口径不可比 → 空态 ─────────────────────────
check('E1 与历史已发布成绩不可比（不同规则/分组/项目定义）', p.baselineComparable === false && String(p.baselineNote).includes('暂无可比'), p.baselineNote)

// ── 6. 情景模拟：仅替换原始值、按国标规则重算，不落库 ──────────────────────
const sim = await s.request('POST', '/growth/me/profile/simulate', { itemCode: 'run50', value: 7.9 })
const d = sim.data || {}
check('F1 模拟 50 米跑 8.0 → 7.9 秒：项目得分 70 → 72', sim.status === 200 && d.beforePoints === 70 && d.afterPoints === 72,
  `status=${sim.status} before=${d.beforePoints} after=${d.afterPoints} rule=${d.afterRuleText}`)
check('F2 模拟后总分 74.2 → 74.6（+0.4）', near(d.beforeTotal, 74.2) && near(d.afterTotal, 74.6) && near(d.totalDelta, 0.4),
  `before=${d.beforeTotal} after=${d.afterTotal} delta=${d.totalDelta} weight=${d.weight}`)
check('F3 情景模拟不写回（persisted=false）', d.persisted === false, 'persisted=' + d.persisted)

const after = await s.request('GET', '/growth/me/profile')
check('F4 模拟后重新拉取画像总分仍为 74.2（未污染真实成绩）', Number(after.data.total) === 74.2 && after.data.testId === p.testId,
  `total=${after.data.total} testId=${after.data.testId}`)

// ── 汇总 ────────────────────────────────────────────────────────────────────
const passed = checks.filter((c) => c.ok).length
const report = {
  at: new Date().toISOString(),
  base: BASE,
  login: 'student_a',
  testId: p.testId,
  ruleSet: `${p.ruleSetCode} v${p.ruleSetVersion}`,
  groupCode: p.groupCode,
  profileTotal: p.total,
  dimScores,
  ok: passed === checks.length,
  passed,
  total: checks.length,
  checks,
}
fs.writeFileSync(path.join(__dirname, 'report.json'), JSON.stringify(report, null, 2))
console.log(passed === checks.length ? `ALL_OK ${passed}/${checks.length}` : `FAILED ${passed}/${checks.length}`)
process.exit(passed === checks.length ? 0 : 1)
