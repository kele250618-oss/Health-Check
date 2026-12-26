/**
 * V2.0 扩展功能（com.healthcheck.ext）浏览器端到端验证脚本（无头 Edge / Chromium）
 *
 * 覆盖页面：
 *   学生端：/student/ext/report、/student/ext/training、/student/ext/nutrition、/student/ext/venues
 *   教师端：/teacher/ext/prescriptions
 *   管理端：/admin/ext/model-console
 *
 * 前置条件：
 *   1) 后端已以 EXT_V2_ENABLED=true 启动（默认 http://127.0.0.1:18080，前端 .env.local 代理指向它）
 *   2) 前端开发服务器已启动（默认 http://127.0.0.1:5173）
 *   3) 开发库已应用 V1～V10 迁移；高德 Key 可选（AMAP_WEB_KEY 或 GAODE_API_KEY），未配置/调用失败时按本地缓存降级并显式标注
 *   4) 模型渠道可选；未配置默认渠道或模型不可用时，报告/训练/营养自动回退纯规则，脚本仍可通过
 *
 * 运行：
 *   cd tests/e2e && node ext_flow.mjs
 * 环境变量：HC_FRONTEND（默认 http://127.0.0.1:5173）、EDGE_PATH（浏览器可执行文件路径）
 * 截图输出：docs/evidence/ext-*.png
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
if (!executablePath) {
  throw new Error('未找到 Edge / Chrome，可通过 EDGE_PATH 环境变量指定浏览器路径')
}

const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] })
const passed = []
const allIssues = []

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

async function newPage(viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  const issues = []
  page.on('pageerror', (err) => issues.push('pageerror: ' + err.message))
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const text = msg.text()
    // 未授权/业务冲突（403/409/422）在探索性操作中按预期返回，不计为前端缺陷
    if (text.includes('401') || text.includes('403') || text.includes('409') || text.includes('422')) return
    issues.push('console: ' + text)
  })
  return { context, page, issues }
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
      '.el-message{display:none!important}',
    ].join('\n')
    document.head.appendChild(style)
  })
  await page.waitForTimeout(150)
  await page.screenshot({ path: path.join(OUT, filename), fullPage: true })
  await page.evaluate(() => document.getElementById('hc-e2e-shot-style')?.remove())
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

const consoleErrors = (issues) => issues.filter((x) => !x.includes('favicon'))

let student = null
let teacher = null
let admin = null
let mobile = null

try {
  // ============================================================
  step('1. 学生端 · 体测报告分层解读：三层结构完整、AI 参考建议可读')
  student = await newPage()
  {
    const s = student.page
    await loginUI(s, 'student_a', '/student')
    await goto(s, '/student/ext/report')
    await s.locator('h2', { hasText: '第一层 · 实测结果' }).first().waitFor({ state: 'visible', timeout: 30000 })
    const body = await s.locator('body').innerText()
    ok(body.includes('体测报告分层解读'), '页面标题为「体测报告分层解读」')
    ok(body.includes('第一层 · 实测结果'), '展示第一层实测结果')
    ok(body.includes('第二层 · 规则计算结果'), '展示第二层规则计算结果')
    ok(body.includes('第三层 · AI 参考建议'), '展示第三层 AI 参考建议')
    ok(!body.includes('报告加载失败'), '报告未加载失败')
    ok(!/NaN|undefined/.test(body), '报告页无 NaN / undefined 渲染缺陷')
    ok(body.includes('导出分层 CSV'), '提供分层 CSV 导出入口')
    await shot(s, 'ext-01-student-report.png')

    // Task B：AI 显式标识、模型名、Prompt 版本、生成时间、SHA-256 摘要与打印样式
    const explainBtn = s.locator('button', { hasText: /生成 AI 解读|重新生成 AI 解读/ }).first()
    await explainBtn.click()
    await s.locator('.provenance-block').waitFor({ state: 'visible', timeout: 60000 })
    const provenance = await s.locator('.provenance-block').innerText()
    ok(provenance.includes('SHA-256') && provenance.includes('Prompt 版本') && provenance.includes('模型名') && provenance.includes('生成时间'),
      '生成标识区包含模型名、Prompt 版本、生成时间与 SHA-256 摘要')
    ok(provenance.includes('AI生成') || provenance.includes('纯规则回退'), '生成标识区明确区分 AI生成 / 纯规则回退')
    ok(/[0-9a-f]{64}/.test(provenance), 'SHA-256 摘要为 64 位十六进制')
    await s.emulateMedia({ media: 'print' })
    const printStyles = await s.evaluate(() => {
      const displays = (selector) => Array.from(document.querySelectorAll(selector)).map((el) => getComputedStyle(el).display)
      return {
        sidebar: displays('.sidebar'),
        topbar: displays('.topbar'),
        noPrint: displays('.no-print'),
        provenance: displays('.provenance-block'),
        letterhead: displays('.print-letterhead'),
      }
    })
    ok(printStyles.sidebar.length > 0 && printStyles.sidebar.every((d) => d === 'none'), '打印样式隐藏侧栏')
    ok(printStyles.topbar.length > 0 && printStyles.topbar.every((d) => d === 'none'), '打印样式隐藏顶栏')
    ok(printStyles.noPrint.length > 0 && printStyles.noPrint.every((d) => d === 'none'), '打印样式隐藏 .no-print 按钮/表单')
    ok(printStyles.provenance.length > 0 && printStyles.provenance.every((d) => d !== 'none'), '打印页保留生成标识与 SHA-256 摘要')
    ok(printStyles.letterhead.some((d) => d !== 'none'), '打印页显示打印抬头')
    await shot(s, 'ext-01b-report-print.png')
    await s.emulateMedia({ media: 'screen' })
    pass('体测报告三层渲染、AI 生成标识与打印样式正常')
  }

  // ============================================================
  step('2. 学生端 · 健康筛查与训练指南：低风险生成 FITT-VP 草案并提交教师复核')
  {
    const s = student.page
    await goto(s, '/student/ext/training')
    await s.locator('h1', { hasText: '健康筛查与训练指南' }).first().waitFor({ state: 'visible', timeout: 15000 })
    let body = await s.locator('body').innerText()
    ok(body.includes('高风险项') && body.includes('中风险项'), '健康筛查表单含高风险 / 中风险分组')
    ok(body.includes('生成训练指南草案'), '提供生成训练指南草案入口')

    // 重复执行脚本时页面可能已有历史处方（.rx-tab 立即存在），因此必须等待本次“创建处方”请求真正返回后再断言
    const createRespPromise = s.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith('/api/v1/ext/students/me/prescriptions'),
      { timeout: 120000 },
    )
    await s.locator('button', { hasText: '生成训练指南草案' }).click()
    const createResp = await createRespPromise
    ok(createResp.ok(), '生成训练指南草案接口返回 2xx，实际：' + createResp.status())
    await s.locator('.rx-tab').first().waitFor({ state: 'visible', timeout: 15000 })
    await s.waitForTimeout(900)
    body = await s.locator('body').innerText()
    ok(body.includes('FITT-VP'), '生成后展示 FITT-VP 草案')
    ok(/低风险|中风险|高风险/.test(body), '展示筛查风险等级')
    ok(!/NaN|undefined/.test(body), '训练指南页无 NaN / undefined 渲染缺陷')

    // 新建的草案必然处于 DRAFT，需要点击「提交教师复核」并等待提交接口返回
    const submitBtn = s.locator('.rx-actions button', { hasText: '提交教师复核' })
    await submitBtn.waitFor({ state: 'visible', timeout: 15000 })
    const submitRespPromise = s.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith('/submit'),
      { timeout: 30000 },
    )
    await submitBtn.click()
    const submitResp = await submitRespPromise
    ok(submitResp.ok(), '提交教师复核接口返回 2xx，实际：' + submitResp.status())
    await s
      .locator('.rx-actions', { hasText: '等待体育教师复核' })
      .first()
      .waitFor({ state: 'visible', timeout: 15000 })
    await shot(s, 'ext-02-student-training.png')
    pass('训练指南生成、FITT-VP 草案与提交复核正常')
  }

  // ============================================================
  step('3. 教师端 · 训练指南草案复核：待复核可操作，通过后学生端同步可执行')
  teacher = await newPage()
  {
    const t = teacher.page
    await loginUI(t, 'teacher1', '/teacher')
    await goto(t, '/teacher/ext/prescriptions')
    await t.locator('.list-item').first().waitFor({ state: 'visible', timeout: 15000 })
    const tbody = await t.locator('body').innerText()
    ok(tbody.includes('训练指南草案复核'), '教师端复核页加载成功')
    ok(tbody.includes('待复核'), '默认筛选待复核列表并展示记录')
    await t.locator('.review-box').waitFor({ state: 'visible', timeout: 15000 })
    ok((await t.locator('.fitt-grid').count()) > 0, '复核详情展示 FITT-VP 草案')
    await shot(t, 'ext-03-teacher-pending.png')

    await t.locator('.review-box button', { hasText: '提交复核结果' }).click()
    await t.locator('.locked-note').first().waitFor({ state: 'visible', timeout: 15000 })
    const afterText = await t.locator('body').innerText()
    ok(afterText.includes('不可再次复核'), '复核完成后状态锁定，不可重复复核')
    await shot(t, 'ext-03b-teacher-approved.png')
    pass('教师复核通过并锁定为不可重复复核')

    const s = student.page
    await goto(s, '/student/ext/training')
    await s.locator('.rx-tab').first().waitFor({ state: 'visible', timeout: 15000 })
    await s.waitForTimeout(500)
    const sbody = await s.locator('body').innerText()
    ok(sbody.includes('已通过教师复核，可按草案执行'), '学生端显示已通过教师复核、可按草案执行')
    await shot(s, 'ext-04-student-approved.png')
    pass('学生端同步显示复核通过状态')
  }

  // ============================================================
  step('4. 学生端 · 营养参考搭配：确定性参考区间 + 三餐组合（模型不可用时规则模板降级）')
  {
    const s = student.page
    await goto(s, '/student/ext/nutrition')
    await s.locator('h1', { hasText: '营养目标区间与搭配参考' }).first().waitFor({ state: 'visible', timeout: 15000 })
    let body = await s.locator('body').innerText()
    ok(!body.includes('营养记录加载失败'), '营养页未加载失败')

    if (!body.includes('已生成') && (await s.locator('.meal-card').count()) === 0) {
      const genBtn = s.locator('button', { hasText: '计算参考区间并生成搭配' })
      await genBtn.waitFor({ state: 'visible', timeout: 10000 })
      await genBtn.click()
      await s.locator('.meal-card').first().waitFor({ state: 'visible', timeout: 90000 })
      await s.waitForTimeout(500)
    }
    // 再次点击生成，验证“模型同步返回超过全局 25s 超时”的场景下前端不会提前报请求超时
    {
      const genBtn = s.locator('button', { hasText: '计算参考区间并生成搭配' })
      await genBtn.waitFor({ state: 'visible', timeout: 10000 })
      const [resp] = await Promise.all([
        s.waitForResponse(
          (r) => r.url().includes('/api/v1/ext/students/me/nutrition') && r.request().method() === 'POST',
          { timeout: 120000 },
        ),
        genBtn.click(),
      ])
      ok(resp.ok(), '营养搭配生成接口返回 2xx，实际：' + resp.status())
      await s.waitForTimeout(1200)
      ok((await s.locator('.el-message--error').count()) === 0, '生成过程前端未弹出请求超时等错误提示')
    }
    body = await s.locator('body').innerText()
    ok(body.includes('目标') || body.includes('区间'), '展示营养目标区间')
    ok((await s.locator('.meal-card').count()) >= 1, '展示至少一餐的搭配组合')
    ok(body.includes('AI生成') || body.includes('规则模板'), '标注生成方式（AI 生成或规则模板）')
    ok(!/NaN|undefined/.test(body), '营养页无 NaN / undefined 渲染缺陷')
    await shot(s, 'ext-05-student-nutrition.png')
    pass('营养参考区间与三餐搭配生成正常')
  }

  // ============================================================
  step('5. 学生端 · 附近运动场所：LOCATION 授权门控、高德 v5 或本地缓存降级与图片状态')
  {
    const s = student.page
    // Task A：未授权 LOCATION 时先验证门控提示，再在授权设置开启 LOCATION
    await goto(s, '/student/growth/consents')
    const locCard = s.locator('.consent-card', { hasText: 'LOCATION' }).first()
    await locCard.waitFor({ state: 'visible', timeout: 15000 })
    const locAlreadyGranted = (await locCard.locator('.el-tag', { hasText: '已授权' }).count()) > 0
    if (!locAlreadyGranted) {
      await goto(s, '/student/ext/venues')
      await s.locator('text=需要先开启「附近运动场所定位」授权').first().waitFor({ state: 'visible', timeout: 15000 })
      pass('未授权 LOCATION 时展示定位授权门控提示')
      await goto(s, '/student/growth/consents')
      const locCard2 = s.locator('.consent-card', { hasText: 'LOCATION' }).first()
      await locCard2.locator('button', { hasText: /开启授权|重新授权/ }).click()
      await locCard2.locator('.el-tag', { hasText: '已授权' }).waitFor({ state: 'visible', timeout: 15000 })
      await s.waitForTimeout(400)
    }

    const [venueResp] = await Promise.all([
      s.waitForResponse((r) => r.url().includes('/api/v1/ext/venues/search'), { timeout: 45000 }),
      goto(s, '/student/ext/venues'),
    ])
    ok(venueResp.ok(), '场所搜索接口返回 2xx，实际：' + venueResp.status())
    const payload = await venueResp.json()
    const dataSource = payload.dataSource || ''
    const cardCount = Array.isArray(payload.venues) ? payload.venues.length : 0
    await s.waitForTimeout(1200)
    let body = await s.locator('body').innerText()
    ok(body.includes('附近运动场所'), '附近运动场所页加载成功')
    ok(!body.includes('场所搜索失败'), '场所搜索未报错')
    ok(!body.includes('CUQPS'), '未出现高德限流错误')

    if (cardCount >= 1) {
      ok(await s.locator('.venue-card').count() >= 1, '搜索结果渲染至少 1 个场所卡片')
      ok(/共 \d+ 个结果/.test(body), '展示结果数量统计')
      ok(body.includes('在高德地图查看'), '每个场所提供高德地图查看入口')
      ok(body.includes('实景图有效') || body.includes('暂无图片') || body.includes('图片源无效'), '标注场所图片状态')
      // 逐屏滚动触发懒加载图片，确认至少有 1 张图片加载成功（实景图或本地占位图）
      await s.evaluate(async () => {
        for (let y = 0; y <= document.body.scrollHeight; y += 600) {
          window.scrollTo(0, y)
          await new Promise((r) => setTimeout(r, 120))
        }
        window.scrollTo(0, 0)
      })
      await s.waitForTimeout(2000)
      const loadedImgs = await s.evaluate(
        () => Array.from(document.querySelectorAll('.venue-card img')).filter((img) => img.complete && img.naturalWidth > 0).length,
      )
      ok(loadedImgs >= 1, '至少 1 张场所图片加载成功，实际：' + loadedImgs)
      const validPhotos = Array.isArray(payload.venues)
        ? payload.venues.filter((v) => v.photoStatus === 'VALID' && v.photoUrl).length
        : 0
      if (validPhotos > 0) {
        const realLoaded = await s.evaluate(
          () => Array.from(document.querySelectorAll('.venue-card img'))
            .filter((img) => img.complete && img.naturalWidth > 0 && !img.getAttribute('src')?.includes('/static/placeholders/')).length,
        )
        ok(realLoaded >= 1, 'API 返回实景图有效时必须实际加载至少 1 张高德实景图，实际：' + realLoaded)
        const realBadges = await s.locator('.venue-image__badge', { hasText: '图片来源：高德地图' }).count()
        ok(realBadges >= 1, '实景图展示“图片来源：高德地图”标注，实际：' + realBadges)
      }
      pass(`附近运动场所返回 ${cardCount} 条结果（${dataSource}）且图片加载正常`)
    } else {
      // 无真实 Key / 高德异常时按降级路径验收：必须显式标注来源，不得伪装实时结果
      ok(['LOCAL_CACHE_NO_KEY', 'AMAP_V5_FAILED_CACHE', 'AMAP_V5'].includes(dataSource), '兼容降级来源标识，实际：' + dataSource)
      ok(body.includes('数据来源：'), '展示数据来源说明')
      ok(body.includes('本地缓存降级') || body.includes('未配置') || body.includes('附近没有找到符合条件的运动场所'),
        '无结果时展示明确的降级/空状态提示')
      pass(`附近运动场所降级/空结果路径正常（${dataSource}，${cardCount} 条）`)
    }
    await shot(s, 'ext-06-student-venues.png')
  }

  // ============================================================
  step('6. 管理端 · 模型接入与切换控制台：渠道状态、高德 Key 与默认渠道')
  admin = await newPage()
  {
    const a = admin.page
    await loginUI(a, 'admin', '/admin')
    await goto(a, '/admin/ext/model-console')
    await a.locator('h1', { hasText: '模型接入与切换控制台' }).first().waitFor({ state: 'visible', timeout: 15000 })
    await a.waitForTimeout(800)
    const body = await a.locator('body').innerText()
    ok(body.includes('高德 Web Key'), '展示高德 Web Key 配置状态')
    ok(body.includes('已配置') || body.includes('未配置'), '高德 Web Key 展示明确的已配置/未配置状态')
    ok(/deepseek/i.test(body), '渠道列表包含 DeepSeek 渠道')
    ok(/智谱|zhipu/i.test(body), '渠道列表包含智谱渠道')
    ok(body.includes('全局默认') || body.includes('未配置可用模型') || body.includes('设为默认'), '展示默认渠道或可设默认状态')
    ok(!body.includes('控制台加载失败'), '控制台未加载失败')
    await shot(a, 'ext-07-admin-model-console.png')
    pass('管理端模型控制台展示渠道、默认渠道与高德配置状态')
  }

  // ============================================================
  step('7. 390px 移动端视口：学生端扩展页无横向溢出')
  mobile = await newPage({ width: 390, height: 844 })
  {
    const m = mobile.page
    await loginUI(m, 'student_a', '/student')
    for (const pathname of ['/student/ext/report', '/student/ext/training', '/student/ext/nutrition', '/student/ext/venues']) {
      await goto(m, pathname)
      await m.waitForTimeout(900)
      const overflow = await m.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }))
      ok(overflow.scrollWidth <= overflow.innerWidth + 1,
        `${pathname} 在 390px 视口无横向溢出（scrollWidth=${overflow.scrollWidth}, innerWidth=${overflow.innerWidth}）`)
    }
    await goto(m, '/student/ext/report')
    await m.waitForTimeout(600)
    await shot(m, 'ext-08-mobile-report-390.png', false)
    pass('学生端 4 个扩展页在 390px 视口无横向溢出')
  }

  for (const [who, bundle] of [
    ['学生', student],
    ['教师', teacher],
    ['管理员', admin],
    ['移动端', mobile],
  ]) {
    const issues = consoleErrors(bundle.issues)
    if (issues.length) allIssues.push({ who, issues })
  }
  if (allIssues.length) {
    console.log('\n⚠ 控制台/页面异常：')
    for (const x of allIssues) for (const i of x.issues) console.log(`  [${x.who}] ${i}`)
  } else {
    console.log('\n✓ 三个会话均无未预期的控制台错误或页面异常')
  }

  console.log(`\n全部通过 ${passed.length}/${passed.length} 项：`)
  passed.forEach((p, i) => console.log(`  ${i + 1}. ${p}`))
  console.log('截图已输出至 docs/evidence/ext-*.png')
  if (allIssues.length) process.exitCode = 2
} catch (err) {
  console.error('\n✗ E2E 失败：' + err.message)
  for (const [who, bundle] of [
    ['student', student],
    ['teacher', teacher],
    ['admin', admin],
    ['mobile', mobile],
  ]) {
    if (bundle && bundle.issues && bundle.issues.length) {
      try {
        await bundle.page.screenshot({ path: path.join(OUT, `ext-failure-${who}.png`), fullPage: false })
      } catch {}
    }
  }
  process.exitCode = 1
} finally {
  await browser.close()
}