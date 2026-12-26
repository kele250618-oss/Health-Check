/**
 * V2.1 未验证项补充验收脚本（真实外部渠道 + 实际 PDF + 灰度开关 + 高风险筛查）
 *
 * 运行：
 *   cd tests/e2e
 *   node ext_advanced_verify.mjs main
 *   set EXPECT_DATA_SOURCE=LOCAL_CACHE_NO_KEY && set SCREENSHOT=ext-12-venues-no-key.png && node ext_advanced_verify.mjs venues
 *   set EXPECT_DATA_SOURCE=AMAP_V5_FAILED_CACHE && set SCREENSHOT=ext-13-venues-failed.png && node ext_advanced_verify.mjs venues
 *
 * 前提：
 *   1) 演示库已执行 seed_demo_flow.py + growth_flow.mjs + ext_flow.mjs（存在学生甲报告与已通过处方）；
 *   2) 后端 18080、前端 5173 已启动；
 *   3) main 模式会调用真实模型渠道探测，并修改默认渠道与临时灰度开关，完成后请按 docs/progress.md 重置演示库。
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const BASE = process.env.HC_FRONTEND || 'http://127.0.0.1:5173'
const OUT = path.join(ROOT, 'docs', 'evidence')
fs.mkdirSync(OUT, { recursive: true })

const browserCandidates = [
  process.env.EDGE_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].filter(Boolean)
const executablePath = browserCandidates.find((p) => fs.existsSync(p))
if (!executablePath) throw new Error('未找到 Edge / Chrome')

const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] })
const report = { mode: process.argv[2] || 'main', startedAt: new Date().toISOString(), checks: [], observations: {} }
const passed = []

function ok(condition, message) {
  if (!condition) throw new Error('断言失败：' + message)
}
function pass(name) {
  passed.push(name)
  report.checks.push({ name, ok: true })
  console.log('  ✓ ' + name)
}
function logJson(label, value) {
  console.log('  · ' + label + '：' + JSON.stringify(value))
  report.observations[label] = value
}
async function newPage(viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  return { context, page }
}
async function goto(page, pathname) {
  await page.goto(BASE + pathname, { waitUntil: 'networkidle' })
  await page.waitForTimeout(700)
}
async function loginUI(page, loginName, landing) {
  await page.goto(BASE + '/login', { waitUntil: 'networkidle' })
  const card = page.locator('.account', { hasText: loginName }).first()
  if ((await card.count()) > 0) {
    await card.click()
  } else {
    await page.locator('input[autocomplete="username"]').fill(loginName)
    await page.locator('input[autocomplete="current-password"]').fill('Demo@1234')
  }
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname.startsWith(landing), { timeout: 15000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(700)
}
async function shot(page, filename, fullPage = true) {
  await page.evaluate(() => {
    window.scrollTo(0, 0)
    const style = document.createElement('style')
    style.id = 'hc-adv-shot-style'
    style.textContent = ['*{animation:none!important;transition:none!important}', '.topbar{position:static!important}', '.el-message{display:none!important}'].join('\n')
    document.head.appendChild(style)
  })
  await page.waitForTimeout(150)
  await page.screenshot({ path: path.join(OUT, filename), fullPage })
  await page.evaluate(() => document.getElementById('hc-adv-shot-style')?.remove())
}

async function api(page, method, apiPath, body) {
  const csrf = await page.evaluate(async () => {
    const res = await fetch('/api/v1/auth/csrf', { credentials: 'include' })
    return res.json()
  })
  const result = await page.evaluate(
    async ({ method, apiPath, body, token }) => {
      const res = await fetch('/api/v1' + apiPath, {
        method,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const text = await res.text()
      let data
      try {
        data = text ? JSON.parse(text) : null
      } catch {
        data = text
      }
      return { status: res.status, data }
    },
    { method, apiPath, body, token: csrf.token },
  )
  return result
}

async function probeRow(page, name) {
  const row = page.locator('.el-table__row', { hasText: name }).first()
  await row.waitFor({ state: 'visible', timeout: 20000 })
  const [resp] = await Promise.all([
    page.waitForResponse(
      (r) => /\/api\/v1\/ext\/admin\/providers\/\d+\/probe$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST',
      { timeout: 60000 },
    ),
    row.locator('button', { hasText: /^探测$/ }).click(),
  ])
  const data = await resp.json().catch(() => null)
  await page.waitForTimeout(1000)
  return { status: resp.status(), data }
}

async function setDefaultRow(page, name) {
  const row = page.locator('.el-table__row', { hasText: name }).first()
  await row.waitFor({ state: 'visible', timeout: 20000 })
  const btn = row.locator('button', { hasText: '设为默认' })
  if (await btn.isDisabled()) {
    return { skipped: true, reason: 'already default or disabled' }
  }
  const [resp] = await Promise.all([
    page.waitForResponse(
      (r) => /\/api\/v1\/ext\/admin\/providers\/\d+\/default$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST',
      { timeout: 60000 },
    ),
    (async () => {
      await btn.click()
      const confirm = page.locator('.el-message-box').filter({ hasText: '设为全局默认模型' }).last()
      await confirm.waitFor({ state: 'visible', timeout: 5000 })
      await confirm.locator('button', { hasText: '探测并设为默认' }).click()
    })(),
  ])
  const text = await resp.text()
  let data
  try {
    data = JSON.parse(text)
  } catch {
    data = text
  }
  await page.waitForTimeout(1200)
  return { status: resp.status(), data }
}

async function loginAdmin() {
  const bundle = await newPage()
  const { page } = bundle
  await loginUI(page, 'admin', '/admin')
  await goto(page, '/admin/ext/model-console')
  await page.locator('.el-table__row').first().waitFor({ state: 'visible', timeout: 20000 })
  return bundle
}

try {
  if (report.mode === 'venues') {
    const expected = process.env.EXPECT_DATA_SOURCE || 'LOCAL_CACHE_NO_KEY'
    const screenshot = process.env.SCREENSHOT || 'ext-12-venues-no-key.png'
    const bundle = await newPage()
    const page = bundle.page
    await loginUI(page, 'student_a', '/student')
    const [resp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/v1/ext/venues/search'), { timeout: 45000 }),
      goto(page, '/student/ext/venues'),
    ])
    ok(resp.ok(), '场所搜索接口返回 2xx，实际：' + resp.status())
    const payload = await resp.json()
    const source = payload.dataSource || ''
    const count = Array.isArray(payload.venues) ? payload.venues.length : 0
    await page.waitForTimeout(1000)
    const body = await page.locator('body').innerText()
    ok(source === expected, `dataSource 应为 ${expected}，实际：${source}`)
    ok(payload.degraded === true, 'degraded=true')
    if (count > 0) {
      ok(body.includes('数据来源：'), '展示数据来源说明')
      ok(
        body.includes('未配置 Key · 本地缓存降级') || body.includes('高德异常 · 本地缓存降级'),
        '页面展示显式降级来源标识',
      )
    } else {
      ok(body.includes('附近没有找到符合条件的运动场所'), '无缓存时展示空状态')
      if (expected === 'LOCAL_CACHE_NO_KEY') {
        ok(payload.amapConfigured === false, '无 Key 时 amapConfigured=false')
        ok(body.includes('未配置高德 Web 服务 Key') && body.includes('本地缓存降级模式'), '页面展示无 Key 降级提示')
      } else {
        ok(payload.amapConfigured === true, '配置了错误 Key 时 amapConfigured=true')
        ok(body.includes('已降级使用本地缓存') || body.includes('非实时高德数据'), '页面展示高德异常降级提示')
      }
    }
    logJson('venuesDegraded', {
      source,
      degraded: payload.degraded,
      cacheUsed: payload.cacheUsed,
      venues: count,
      message: payload.message,
    })
    await shot(page, screenshot)
    pass(`场所降级路径浏览器验收（${source}，${count} 条缓存/空结果）`)
  } else if (report.mode === 'main') {
    // ============================================================
    console.log('\n▶ 1. 管理端真实模型渠道探测、设默认与手动热切换')
    const admin = await loginAdmin()
    const a = admin.page
    let consoleState = await api(a, 'GET', '/ext/admin/console')
    ok(consoleState.status === 200, '管理端 console 接口返回 200')
    const initialProviders = consoleState.data?.providers || []
    logJson('providersBefore', initialProviders.map((p) => ({
      id: p.id,
      code: p.providerCode,
      name: p.providerName,
      model: p.modelName,
      isDefault: p.isDefault,
      isEnabled: p.isEnabled,
      healthStatus: p.healthStatus,
    })))

    const deepseekProbe = await probeRow(a, 'DeepSeek')
    logJson('deepseekProbe', { status: deepseekProbe.status, healthy: deepseekProbe.data?.healthy, message: deepseekProbe.data?.message, latencyMs: deepseekProbe.data?.latencyMs, model: deepseekProbe.data?.actualModelVersion })
    const zhipuProbe = await probeRow(a, '智谱 GLM')
    logJson('zhipuProbe', { status: zhipuProbe.status, healthy: zhipuProbe.data?.healthy, message: zhipuProbe.data?.message, latencyMs: zhipuProbe.data?.latencyMs, model: zhipuProbe.data?.actualModelVersion })

    const deepseekHealthy = deepseekProbe.status === 200 && deepseekProbe.data?.healthy === true
    const zhipuHealthy = zhipuProbe.status === 200 && zhipuProbe.data?.healthy === true
    ok(deepseekHealthy || zhipuHealthy, '至少一个真实模型渠道探测健康')

    let defaultSetName = null
    if (zhipuHealthy) {
      const r = await setDefaultRow(a, '智谱 GLM')
      logJson('setDefaultZhipu', { status: r.status, skipped: r.skipped || false, code: r.data?.providerCode, isDefault: r.data?.isDefault, reason: r.reason })
      if (!r.skipped) {
        ok(r.status === 200, '智谱设为全局默认返回 200')
      }
      defaultSetName = 'zhipu'
    }
    consoleState = await api(a, 'GET', '/ext/admin/console')
    const defaultAfterFirst = (consoleState.data?.providers || []).find((p) => p.isDefault)
    logJson('defaultAfterFirst', defaultAfterFirst ? { code: defaultAfterFirst.providerCode, model: defaultAfterFirst.modelName } : null)
    ok(defaultAfterFirst && defaultAfterFirst.providerCode === defaultSetName, '全局默认渠道已切换为探测健康渠道')

    // 学生端报告生成：观察真实默认渠道生效与输出模型
    const student = await newPage()
    const s = student.page
    await loginUI(s, 'student_a', '/student')
    await goto(s, '/student/ext/report')
    await s.locator('h2', { hasText: '第三层 · AI 参考建议' }).waitFor({ state: 'visible', timeout: 20000 })
    const clickExplain = async () => {
      const btn = s.locator('button', { hasText: /生成 AI 解读|重新生成 AI 解读/ }).first()
      const [resp] = await Promise.all([
        s.waitForResponse((r) => r.url().includes('/api/v1/ext/students/me/reports/explain') && r.request().method() === 'POST', { timeout: 90000 }),
        btn.click(),
      ])
      const data = await resp.json().catch(() => null)
      await s.locator('.provenance-block').waitFor({ state: 'visible', timeout: 30000 })
      await s.waitForTimeout(600)
      return { status: resp.status(), data }
    }
    // 真实模型偶发输出未通过 JSON 校验时会安全回退纯规则，重试最多 3 次确认渠道可用
    const explainWithRetry = async (label) => {
      let last = null
      for (let attempt = 1; attempt <= 3; attempt++) {
        last = await clickExplain()
        const brief = {
          attempt,
          status: last.status,
          aiStatus: last.data?.ai?.status,
          aiGenerated: last.data?.ai?.aiGenerated,
          provider: last.data?.ai?.providerCode,
          model: last.data?.ai?.actualModelVersion,
          fallbackSwitch: last.data?.ai?.isFallbackSwitch,
        }
        logJson(label, brief)
        if (last.status === 200 && last.data?.ai?.aiGenerated === true) return last
        if (last.status === 200 && last.data?.ai?.status === 'FALLBACK_RULE' && attempt < 3) {
          await s.waitForTimeout(800)
        }
      }
      return last
    }
    let explain = await explainWithRetry('reportWithDefault')
    ok(explain.status === 200 && explain.data?.ai?.aiGenerated === true, '设为默认后报告生成走真实模型并返回 AI 生成内容')

    // 真实双渠道互切（仅当两个真实渠道均探测健康时执行）
    let hotSwitchVerified = false
    if (deepseekHealthy && zhipuHealthy) {
      const r1 = await setDefaultRow(a, 'DeepSeek')
      logJson('setDefaultDeepSeek', { status: r1.status, code: r1.data?.providerCode, isDefault: r1.data?.isDefault })
      ok(r1.status === 200, 'DeepSeek 设为全局默认返回 200')
      await s.waitForTimeout(500)
      explain = await explainWithRetry('reportOnDeepseek')
      ok(explain.data?.ai?.providerCode === 'deepseek', '手动切换后报告真实使用 DeepSeek 渠道')

      const r2 = await setDefaultRow(a, '智谱 GLM')
      logJson('switchBackZhipu', { status: r2.status, code: r2.data?.providerCode, isDefault: r2.data?.isDefault })
      ok(r2.status === 200, '切回智谱返回 200')
      await s.waitForTimeout(500)
      explain = await explainWithRetry('reportOnZhipu')
      ok(explain.data?.ai?.providerCode === 'zhipu', '切回后报告真实使用智谱渠道')
      hotSwitchVerified = true
    } else {
      logJson('hotSwitchSkipped', {
        reason: 'not all real providers healthy',
        deepseekHealthy,
        zhipuHealthy,
        deepseekProbeMessage: deepseekProbe.data?.message,
      })
    }
    pass(hotSwitchVerified ? '真实双渠道探测健康、设为默认与手动热切换均生效' : '真实渠道探测/设默认已执行（双渠道互切因不健康渠道跳过，见观测）')

    const consoleEvents = await api(a, 'GET', '/ext/admin/console')
    report.observations.consoleAfterProbe = (consoleEvents.data?.providers || []).map((p) => ({
      code: p.providerCode,
      isDefault: p.isDefault,
      healthStatus: p.healthStatus,
      lastCheckMessage: p.lastCheckMessage,
    }))
    await shot(a, 'ext-09-admin-console-probed.png')

    // ============================================================
    console.log('\n▶ 2. 报告实际 PDF 生成与分页（Chromium headless page.pdf）')
    await goto(s, '/student/ext/report')
    await s.locator('.provenance-block').waitFor({ state: 'visible', timeout: 30000 })
    const pdfPath = path.join(OUT, 'ext-report-print.pdf')
    await s.pdf({ path: pdfPath, preferCSSPageSize: true, printBackground: true })
    ok(fs.existsSync(pdfPath) && fs.statSync(pdfPath).size > 10000, 'PDF 文件已生成且非空')
    logJson('pdf', { path: 'docs/evidence/ext-report-print.pdf', bytes: fs.statSync(pdfPath).size })
    pass('报告已通过浏览器真实打印引擎导出 PDF')

    // ============================================================
    console.log('\n▶ 3. 灰度开关 V2_REPORT_AI 动态关闭/恢复与页面回退')
    const flagOff = await api(a, 'PUT', '/ext/admin/flags/V2_REPORT_AI', {
      scopeType: 'GLOBAL',
      scopeKey: '*',
      enabled: false,
      description: 'E2E verification temporary toggle',
    })
    ok(flagOff.status === 200, '关闭 V2_REPORT_AI 返回 200，实际：' + flagOff.status)
    logJson('flagOff', { status: flagOff.status, data: flagOff.data })
    console.log('  · 等待 10s TTL 缓存过期…')
    await s.waitForTimeout(11000)
    await goto(s, '/student/ext/report')
    const explainOff = await clickExplain()
    logJson('reportFlagOff', { status: explainOff.status, aiStatus: explainOff.data?.ai?.status, aiGenerated: explainOff.data?.ai?.aiGenerated })
    ok(explainOff.status === 200 && explainOff.data?.ai?.status === 'FALLBACK_RULE' && explainOff.data?.ai?.aiGenerated === false,
      '关闭开关后报告回退纯规则（FALLBACK_RULE）')
    const offProv = await s.locator('.provenance-block').innerText()
    ok(offProv.includes('纯规则回退') && offProv.includes('SHA-256') && /[0-9a-f]{64}/.test(offProv), '回退后页面仍保留非AI标识与 SHA-256 摘要')
    await shot(s, 'ext-10-report-flag-fallback.png')
    pass('灰度开关关闭后 10s TTL 内报告页面回退纯规则')

    const flagOn = await api(a, 'PUT', '/ext/admin/flags/V2_REPORT_AI', {
      scopeType: 'GLOBAL',
      scopeKey: '*',
      enabled: true,
      description: 'E2E verification restored',
    })
    ok(flagOn.status === 200, '恢复 V2_REPORT_AI 返回 200，实际：' + flagOn.status)
    console.log('  · 等待 10s TTL 缓存过期…')
    await s.waitForTimeout(11000)
    await goto(s, '/student/ext/report')
    const explainOn = await explainWithRetry('reportFlagOn')
    if (zhipuHealthy || deepseekHealthy) {
      ok(explainOn.status === 200 && explainOn.data?.ai?.aiGenerated === true, '恢复开关后报告恢复真实 AI 生成')
    } else {
      ok(explainOn.status === 200 && explainOn.data?.ai?.status === 'FALLBACK_RULE', '无健康渠道时保持纯规则回退')
    }
    await shot(s, 'ext-11-report-flag-restored.png')
    pass('灰度开关恢复后报告重新走 AI 生成')

    // ============================================================
    console.log('\n▶ 4. 高风险筛查：浏览器提交并撤回既有已通过处方')
    const before = await api(s, 'GET', '/ext/students/me/prescriptions')
    const approvedBefore = (before.data || []).filter((p) => p.state === 'APPROVED')
    logJson('prescriptionsBeforeHighRisk', (before.data || []).map((p) => ({ id: p.id, state: p.state, level: p.screeningLevel })))
    ok(approvedBefore.length >= 1, '高风险提交前存在已通过处方')

    await goto(s, '/student/ext/training')
    await s.locator('h1', { hasText: '健康筛查与训练指南' }).first().waitFor({ state: 'visible', timeout: 15000 })
    const highItem = s.locator('.check-item', { hasText: '胸痛、胸闷、头晕或晕厥' }).first()
    await highItem.locator('.el-checkbox').click()
    await s.waitForTimeout(300)
    const [createResp] = await Promise.all([
      s.waitForResponse((r) => r.url().includes('/api/v1/ext/students/me/prescriptions') && r.request().method() === 'POST', { timeout: 90000 }),
      s.locator('button', { hasText: '生成训练指南草案' }).click(),
    ])
    ok(createResp.ok(), '高风险筛查提交返回 2xx，实际：' + createResp.status())
    const created = await createResp.json()
    logJson('highRiskCreated', { id: created.id, state: created.state, screeningLevel: created.screeningLevel, hasDraft: created.fittVpDraft !== null && created.fittVpDraft !== undefined, referralAdvice: created.referralAdvice })
    ok(created.screeningLevel === 'HIGH' && created.state === 'REFERRAL_ONLY', '高风险生成 REFERRAL_ONLY 记录')
    ok(!created.fittVpDraft, '高风险记录不生成 FITT-VP 草案')
    ok(Boolean(created.referralAdvice && String(created.referralAdvice).trim().length > 0), '高风险记录包含转诊建议')

    await s.waitForTimeout(1000)
    const trainingBody = await s.locator('body').innerText()
    ok(trainingBody.includes('高风险') && trainingBody.includes('仅转诊建议'), '页面展示高风险与仅转诊建议状态')
    ok(trainingBody.includes('转诊') || trainingBody.includes('就医'), '页面展示转诊提示')
    await shot(s, 'ext-12-high-risk-referral.png')

    const after = await api(s, 'GET', '/ext/students/me/prescriptions')
    logJson('prescriptionsAfterHighRisk', (after.data || []).map((p) => ({ id: p.id, state: p.state, level: p.screeningLevel, hasDraft: Boolean(p.fittVpDraft) })))
    const approvedAfter = (after.data || []).filter((p) => p.state === 'APPROVED')
    ok(approvedAfter.length === 0, '高风险提交后既有 APPROVED 处方已被撤回')
    const revoked = (after.data || []).filter((p) => approvedBefore.some((b) => b.id === p.id) && p.state === 'REFERRAL_ONLY')
    ok(revoked.length === approvedBefore.length, '原有已通过处方状态变为 REFERRAL_ONLY')
    pass('高风险筛查页面提交成功，既有已通过处方撤回为仅转诊建议')
  } else {
    throw new Error('未知模式：' + report.mode)
  }

  report.passed = passed
  report.finishedAt = new Date().toISOString()
  fs.writeFileSync(path.join(OUT, `ext-advanced-${report.mode}-report.json`), JSON.stringify(report, null, 2))
  console.log(`\n全部通过 ${passed.length} 项：`)
  passed.forEach((p, i) => console.log(`  ${i + 1}. ${p}`))
  console.log('证据目录：docs/evidence/')
} catch (err) {
  console.error('\n✗ 验证失败：' + (err?.message || String(err)))
  report.error = err?.message || String(err)
  report.finishedAt = new Date().toISOString()
  try {
    fs.writeFileSync(path.join(OUT, `ext-advanced-${report.mode}-report.json`), JSON.stringify(report, null, 2))
  } catch {}
  process.exitCode = 1
} finally {
  await browser.close()
}