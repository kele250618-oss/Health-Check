/**
 * 综合提升（growth）浏览器端到端验证脚本（无头 Edge / Chromium）
 *
 * 前置条件：
 *   1) 后端已以 GROWTH_ENABLED=true 启动（默认 http://127.0.0.1:18080，前端 .env.local 代理指向它）
 *   2) 前端开发服务器已启动（默认 http://127.0.0.1:5173）
 *   3) 开发库已应用 V3/V4/V5 迁移（含 12 个训练模板、16 道菜、今日与明日共 42 条供应），
 *      且 student_a 尚未授权/尚未生成计划（首次演练可重复执行；若已有计划，脚本会跳过“预览→确认”直接使用当前计划）
 *
 * 运行：
 *   cd tests/e2e && node growth_flow.mjs
 * 环境变量：HC_FRONTEND（默认 http://127.0.0.1:5173）、EDGE_PATH（浏览器可执行文件路径）
 * 截图输出：docs/evidence/growth-*.png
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

// 管理员在“菜品与供应”页重新确认今日午餐的三类基础供应，保证超过 24 小时过期后仍可验证推荐组合
async function refreshTodayCanteenOffers() {
  const adminSession = await newPage()
  const ap = adminSession.page
  try {
    await loginUI(ap, 'admin', '/admin')
    await goto(ap, '/admin/growth/canteen')
    await ap.locator('.el-table__row').first().waitFor({ state: 'visible', timeout: 20000 })
    for (const dishName of ['米饭', '清炒青菜', '卤蛋']) {
      const row = ap.locator('.el-table__row', { hasText: dishName }).first()
      ok((await row.count()) > 0, '管理端存在今日午餐供应：' + dishName)
      await row.locator('button', { hasText: '编辑' }).click()
      const dialog = ap.locator('.el-dialog', { hasText: '编辑供应' }).last()
      await dialog.waitFor({ state: 'visible', timeout: 10000 })
      const switchEl = dialog.locator('.el-form-item', { hasText: '重新确认信息' }).locator('.el-switch').first()
      if (!(await switchEl.locator('input').isChecked())) {
        await switchEl.click()
      }
      await dialog.locator('button', { hasText: '保存' }).click()
      await ap.waitForTimeout(800)
    }
  } finally {
    await adminSession.context.close()
  }
}

const consoleErrors = (issues) => issues.filter((x) => !x.includes('favicon'))
let student = null
let teacher = null
let admin = null
let mobile = null

try {
  // ============================================================
  step('1. 学生甲登录：首页出现综合提升入口（今天做什么 → 为什么 → 完成后反馈）')
  student = await newPage()
  const sPage = student.page
  await loginUI(sPage, 'student_a', '/student')
  {
    const entry = sPage.locator('.growth-entry')
    await entry.waitFor({ state: 'visible', timeout: 15000 })
    const text = await entry.innerText()
    ok(text.includes('综合提升') && text.includes('今天做什么 → 为什么 → 完成后反馈'), '首页入口卡片展示三段式说明')
    ok(text.includes('下一节') || text.includes('尚未生成训练计划') || text.includes('完成'), '入口卡片根据当前状态给出今日导语')
    await shot(sPage, 'growth-01-home-entry.png')
    pass('学生首页综合提升入口可见')

    await sPage.locator('.growth-entry button', { hasText: '进入综合提升工作台' }).click()
    await sPage.waitForURL('**/student/growth', { timeout: 10000 })
    await sPage.waitForLoadState('networkidle')
    await sPage.waitForTimeout(800)
    const overview = await sPage.locator('body').innerText()
    ok(overview.includes('综合提升工作台') && overview.includes('今天做什么'), '工作台展示“今天做什么”主卡片')
    if (overview.includes('还没有本周训练计划')) {
      ok(overview.includes('去生成计划'), '尚无计划时工作台提示先授权并生成计划')
    } else if (overview.includes('本周课次已全部完成')) {
      ok(overview.includes('查看周报'), '本周课次已全部完成时工作台提示查看周报')
    } else {
      ok(overview.includes('为什么练它') && overview.includes('完成后反馈'), '工作台按“今天做什么/为什么练它/完成后反馈”三栏展示')
    }
    ok(overview.includes('授权设置') && overview.includes('体质画像与情景模拟'), '工作台提供授权、画像、计划、搭配与周报入口')
    await shot(sPage, 'growth-02-overview.png')
    pass('综合提升工作台三栏渲染')
  }

  // ============================================================
  step('2. 学生甲逐项开启 PROFILE / TRAINING / NUTRITION 三项核心用途授权（界面共 4 类，含 LOCATION）')
  {
    await goto(sPage, '/student/growth/consents')
    await sPage.locator('.consent-card').first().waitFor({ state: 'visible', timeout: 15000 })
    const consentCards = sPage.locator('.consent-card')
    ok((await consentCards.count()) === 4, '展示四项用途授权卡片（含 LOCATION）')
    // 仅保证综合提升所需的 3 项核心用途已授权；LOCATION 由 ext_flow 单独验证门控，重复执行时保持原状态
    for (const purpose of ['PROFILE', 'TRAINING', 'NUTRITION']) {
      const card = consentCards.filter({ has: sPage.locator('.consent-card__code', { hasText: purpose }) }).first()
      ok((await card.count()) === 1, '存在用途授权卡片：' + purpose)
      if ((await card.locator('.el-tag', { hasText: '已授权' }).count()) === 0) {
        await card.locator('button', { hasText: /开启授权|重新授权/ }).click()
        await sPage.waitForTimeout(1100)
      }
    }
    await sPage.waitForLoadState('networkidle')
    let activeCore = 0
    for (const purpose of ['PROFILE', 'TRAINING', 'NUTRITION']) {
      const card = consentCards.filter({ has: sPage.locator('.consent-card__code', { hasText: purpose }) }).first()
      if ((await card.locator('.el-tag', { hasText: '已授权' }).count()) > 0) activeCore += 1
    }
    ok(activeCore === 3, '三项核心授权均已变为已授权，实际：' + activeCore)
    await shot(sPage, 'growth-03-consents.png')
    pass('三项核心用途授权开启成功')
  }

  // ============================================================
  step('3. 体质画像与情景模拟：五维度已测/未测分列、模拟结果不写回')
  {
    await goto(sPage, '/student/growth/profile')
    await sPage.locator('h2', { hasText: '已测与未测分开呈现' }).waitFor({ state: 'visible', timeout: 20000 })
    const body = await sPage.locator('body').innerText()
    ok(body.includes('五个维度') && body.includes('身体形态'), '画像页展示五维度与单列的身体形态')
    ok(body.includes('相对优势项目') && body.includes('可关注的薄弱项目'), '画像页给出相对优势与薄弱项目')
    ok(!body.includes('NaN') && !body.includes('undefined'), '画像页无 NaN/undefined 渲染缺陷')

    // 选择一个已测项目并计算情景分数（默认带入当前原始值）
    await sPage.locator('.el-select').filter({ hasText: '选择本次已测项目' }).first().click()
    await sPage.locator('.el-select-dropdown__item:visible').first().click()
    await sPage.waitForTimeout(400)
    await sPage.locator('button', { hasText: '计算情景分数' }).click()
    await sPage.locator('.sim-result__badge').waitFor({ state: 'visible', timeout: 15000 })
    const simText = await sPage.locator('body').innerText()
    ok(simText.includes('情景推演 · 未写回'), '模拟结果标注“情景推演 · 未写回”')
    ok(/情景总分/.test(simText) && /单项得分/.test(simText), '模拟结果展示情景总分与单项得分')
    await shot(sPage, 'growth-04-profile.png')
    pass('体质画像与情景模拟可用且明确不写回')
  }

  // ============================================================
  step('4. 训练计划：先预览再确认，确认后固化课次快照')
  {
    await goto(sPage, '/student/growth/plan')
    // 若已有计划（重复执行脚本），直接进入第 5 步断言；否则走“生成预览 → 确认”
    const hasPlanAlready = (await sPage.locator('.plan-head').count()) > 0
    if (!hasPlanAlready) {
      await sPage.locator('button', { hasText: '生成预览' }).waitFor({ state: 'visible', timeout: 20000 })
      await sPage.locator('button', { hasText: '生成预览' }).click()
      await sPage.locator('.preview-result').waitFor({ state: 'visible', timeout: 20000 })
      const previewText = await sPage.locator('.preview-result').innerText()
      ok(previewText.includes('预览结果') && previewText.includes('预留'), '预览结果展示关注项目、目标次数与预留课次')
      ok(previewText.includes('可以确认'), '默认条件（田径场、周二/周四晚上、20 分钟内）可排出可行预览')
      await shot(sPage, 'growth-05-plan-preview.png')

      await sPage.locator('button', { hasText: '确认这份计划' }).click()
      await sPage.locator('.session-card').first().waitFor({ state: 'visible', timeout: 20000 })
      await sPage.waitForTimeout(800)
    }
    const planHead = await sPage.locator('.plan-head').innerText()
    ok(planHead.includes('本周计划') && planHead.includes('关注项目'), '当前计划头部展示周起始与关注项目')
    ok(planHead.includes('策略 PLAN-STRATEGY-v1'), '计划记录策略版本')
    const sessionCount = await sPage.locator('.session-card').count()
    ok(sessionCount >= 1, '计划至少生成 1 个课次，实际：' + sessionCount)
    const firstSession = await sPage.locator('.session-card').first().innerText()
    ok(firstSession.includes('为什么安排它：'), '每个课次说明“为什么安排它”的依据')
    await shot(sPage, 'growth-06-plan-confirmed.png')
    pass(`训练计划预览与确认成功（${sessionCount} 个课次）`)
  }

  // ============================================================
  step('5. 课次打卡反馈：提交后给出决策反馈与参考负荷，系统不自动更换课次')
  {
    const firstCard = sPage.locator('.session-card').first()
    const logBtn = firstCard.locator('button').filter({ hasText: /打卡反馈|更正反馈/ }).first()
    ok((await logBtn.count()) > 0, '可执行课次提供“打卡反馈”按钮')
    await logBtn.click()
    const dialog = sPage.locator('.el-dialog').filter({ hasText: '完成反馈' }).first()
    await dialog.waitFor({ state: 'visible', timeout: 10000 })
    await dialog.locator('button', { hasText: '提交反馈' }).click()
    await dialog.locator('.log-result').waitFor({ state: 'visible', timeout: 15000 })
    const resultText = await dialog.innerText()
    ok(resultText.includes('系统反馈：'), '打卡后展示系统决策码')
    ok(resultText.includes('本次参考负荷') && resultText.includes('本周累计参考负荷'), '反馈展示本次与本周累计参考负荷（分钟 × RPE）')
    ok(resultText.includes('建议动作'), '反馈给出建议动作')
    await shot(sPage, 'growth-07-log-result.png', false)

    // 若给出“较轻替代”候选，必须由学生主动选择；默认不自动替换
    if (await dialog.locator('button', { hasText: '暂不调整' }).count()) {
      ok(resultText.includes('系统不会自动更换'), '出现较轻替代候选时提示由学生决定、系统不自动更换')
      await dialog.locator('button', { hasText: '暂不调整' }).click()
    } else {
      await dialog.locator('button', { hasText: '知道了' }).click()
    }
    await sPage.waitForTimeout(800)
    const loggedCard = await sPage.locator('.session-card').first().innerText()
    ok(loggedCard.includes('已反馈：'), '课次卡片回显已反馈结果')
    pass('打卡反馈、决策提示与负荷统计展示正常')
  }

  // ============================================================
  step('6. 饮食营养参考：外出就餐组合、自由查询（模型路由只读）、食堂选餐（可选）')
  {
    await goto(sPage, '/student/growth/meals')
    await sPage.locator('.mode-tabs').waitFor({ state: 'visible', timeout: 20000 })
    const tabsText = await sPage.locator('.mode-tabs .el-tabs__header').innerText()
    ok(tabsText.includes('外出就餐') && tabsText.includes('自由查询') && tabsText.includes('食堂选餐'),
      '提供外出就餐（默认）、自由查询与食堂选餐（可选）三种场景')

    // 外出就餐（默认）：从后台食物营养库点选食物，按份量折算合计营养与过敏原
    const firstOutside = sPage.locator('.outside-food').first()
    await firstOutside.waitFor({ state: 'visible', timeout: 20000 })
    const outsideCount = await sPage.locator('.outside-food').count()
    ok(outsideCount >= 1, '外出就餐默认从后台食物营养库加载食物，实际：' + outsideCount)
    const firstFoodName = (await firstOutside.locator('strong').first().innerText()).trim()
    const firstFoodText = await firstOutside.innerText()
    ok(firstFoodText.includes('每 100 克') && firstFoodText.includes('过敏原'), '食物卡片展示每 100 克营养与过敏原/信息完整性')
    await firstOutside.locator('button', { hasText: '加入这一餐' }).click()
    await sPage.locator('.tray-item').first().waitFor({ state: 'visible', timeout: 10000 })
    const trayName = await sPage.locator('.tray-item').first().locator('strong').first().innerText()
    ok(trayName.includes(firstFoodName), '加入食物后进入“这一餐”列表并可按份量折算')
    const totalsText = await sPage.locator('.outside-totals').innerText()
    ok(totalsText.includes('本餐合计') && totalsText.includes('蛋白质') && totalsText.includes('脂肪') &&
      totalsText.includes('碳水') && totalsText.includes('钠'), '校外组合展示能量、蛋白质、脂肪、碳水与钠合计')
    await shot(sPage, 'growth-08-meals.png')
    pass('外出就餐组合可用，营养与过敏原提示正常')

    // 自由查询：学生端模型路由只读；自由输入展示合计与“不保存”说明
    await sPage.locator('.el-tabs__item', { hasText: '自由查询' }).click()
    await sPage.locator('.nutrition-input input').waitFor({ state: 'visible', timeout: 10000 })
    const routeBar = sPage.locator('.model-route-bar').first()
    await routeBar.waitFor({ state: 'visible', timeout: 10000 })
    const routeBarText = await routeBar.innerText()
    ok(routeBarText.includes('AI 模型路由') && routeBarText.includes('当前模型 · 只读'),
      '学生端模型路由栏只读展示当前模式与“当前模型 · 只读”')
    ok((await routeBar.locator('.el-select').count()) === 0, '学生端不展示可修改全局模型路由的下拉框')
    await sPage.locator('.nutrition-input input').fill('米饭一碗、苹果一个')
    await sPage.locator('.nutrition-input button').click()
    await sPage.locator('.nutrition-result--text').waitFor({ state: 'visible', timeout: 30000 })
    const textNutrition = await sPage.locator('.nutrition-result--text').innerText()
    ok(textNutrition.includes('合计') && textNutrition.includes('不保存') && textNutrition.includes('蛋白质'),
      '自由输入查询展示营养合计与“不保存、不写日志”说明')
    const nutritionRows = await sPage.locator('.nutrition-result--text .nutrition-table .el-table__body tbody tr').count()
    ok(nutritionRows >= 2, '自由输入逐项列出食物折算结果，实际：' + nutritionRows)
    await shot(sPage, 'growth-08b-nutrition.png')
    pass('自由查询与模型路由只读展示正常')

    // 食堂选餐（可选）：按预算给出组合、记录选择、查询营养、锁定两道换一道
    await refreshTodayCanteenOffers()
    await sPage.locator('.el-tabs__item', { hasText: '食堂选餐' }).click()
    await sPage.locator('button', { hasText: '按条件搭配' }).waitFor({ state: 'visible', timeout: 20000 })
    await sPage.locator('button', { hasText: '按条件搭配' }).click()
    await sPage.locator('.result-head').waitFor({ state: 'visible', timeout: 20000 })
    const headText = await sPage.locator('.result-head').innerText()
    ok(headText.includes('预算') && headText.includes('进入筛选的供应'), '食堂选餐结果头部展示日期、餐次、预算与筛选数量')
    const comboCount = await sPage.locator('.combo-card').count()
    ok(comboCount >= 1, '默认 10 元午餐预算下至少给出 1 份主食+蛋白质+蔬菜组合，实际：' + comboCount)
    const firstCombo = await sPage.locator('.combo-card').first().innerText()
    ok(firstCombo.includes('共') && firstCombo.includes('覆盖') && firstCombo.includes('元'), '组合卡展示总价与覆盖食物组')
    ok(firstCombo.includes('过敏原') && firstCombo.includes('交叉接触'), '每道菜标注过敏原、信息完整性与交叉接触')

    // 记录这餐
    await sPage.locator('.combo-card').first().locator('button', { hasText: '记录这餐' }).click()
    await sPage.locator('.el-message--success').first().waitFor({ state: 'visible', timeout: 10000 })
    pass('食堂选餐推荐组合展示与“记录这餐”成功')

    // 组合营养查询
    const firstCard = sPage.locator('.combo-card').first()
    await firstCard.locator('button', { hasText: '查询本餐营养' }).click()
    await firstCard.locator('.nutrition-result').waitFor({ state: 'visible', timeout: 30000 })
    const comboNutritionText = await firstCard.locator('.nutrition-result').innerText()
    ok(comboNutritionText.includes('本餐合计') && comboNutritionText.includes('蛋白质') && comboNutritionText.includes('脂肪'),
      '食堂组合卡展示整餐能量、蛋白质、脂肪、碳水与钠合计')
    await shot(sPage, 'growth-08c-canteen-nutrition.png')

    // 锁定两道换一道：优先选一道三道菜的单一食物组组合（复合菜组合可能只有 2 道，界面会提示至少锁定两道）
    const cards = sPage.locator('.combo-card')
    const cardTotal = await cards.count()
    let swapIndex = 0
    let swapItemCount = 0
    for (let i = 0; i < cardTotal; i++) {
      const n = await cards.nth(i).locator('.combo-item').count()
      if (n === 3) {
        swapIndex = i
        swapItemCount = n
        break
      }
    }
    if (swapItemCount === 0) swapItemCount = await cards.nth(0).locator('.combo-item').count()
    await cards.nth(swapIndex).locator('button', { hasText: '锁定两道换一道' }).click()
    const swapDialog = sPage.locator('.el-dialog').filter({ hasText: '锁定两道，替换一道' }).first()
    await swapDialog.waitFor({ state: 'visible', timeout: 10000 })
    ok((await swapDialog.locator('.el-radio').count()) === swapItemCount, `换菜弹窗列出当前组合的全部 ${swapItemCount} 道菜供选择替换对象`)
    await swapDialog.locator('button', { hasText: '换一道' }).click()
    if (swapItemCount < 3) {
      await swapDialog.locator('.form-error').waitFor({ state: 'visible', timeout: 8000 })
      const errText = await swapDialog.locator('.form-error').innerText()
      ok(errText.includes('至少需要锁定两道菜'), '少于三道菜的复合组合提示“至少需要锁定两道菜”')
      await shot(sPage, 'growth-09-meal-swap-guard.png', false)
    } else {
      await swapDialog.locator('.swap-result').waitFor({ state: 'visible', timeout: 15000 })
      const swapText = await swapDialog.locator('.swap-result').innerText()
      ok(swapText.includes('换菜成功') || swapText.includes('无法换菜'), '换菜返回明确结果（成功或原因说明）')
      await shot(sPage, 'growth-09-meal-swap.png', false)
    }
    await swapDialog.locator('button', { hasText: '关闭' }).click()
    await sPage.waitForTimeout(400)
  }

  // ============================================================
  step('7. 每周复盘：学生生成周报解释 → 待教师复核（复核前不展示解释正文）')
  {
    await goto(sPage, '/student/growth/reviews')
    await sPage.waitForTimeout(1200)
    const weeklyBody = await sPage.locator('body').innerText()
    ok(weeklyBody.includes('本周到期 / 完成') && weeklyBody.includes('完成率') && weeklyBody.includes('自报参考负荷'), '周报页展示到期/完成、完成率与自报参考负荷指标卡')
    ok(weeklyBody.includes('事实卡片') || weeklyBody.includes('本周课次明细'), '周报页展示事实卡片或课次明细')

    const genBtn = sPage.locator('button', { hasText: '生成周报解释' })
    if ((await genBtn.count()) > 0) {
      await genBtn.scrollIntoViewIfNeeded()
      const [genResp] = await Promise.all([
        sPage.waitForResponse(
          (r) => r.url().includes('/me/reviews/generate') && r.request().method() === 'POST',
          { timeout: 60000 },
        ),
        genBtn.click(),
      ])
      ok(genResp.ok(), '生成周报解释接口返回 2xx，实际：' + genResp.status())
      // 真实模型调用可能持续数秒至数十秒，等待页面进入“待教师复核”状态后再断言
      await sPage.waitForFunction(
        () => {
          const text = document.body.innerText
          return text.includes('待教师复核') || text.includes('复核通过') || text.includes('已通过')
        },
        null,
        { timeout: 30000 },
      )
      await sPage.waitForTimeout(500)
    }
    if ((await sPage.locator('.explication').count()) > 0) {
      // 重复执行脚本时，上周期的周报可能已被教师复核通过
      const exText0 = await sPage.locator('.explication').innerText()
      ok(exText0.length > 20, '已通过复核的周报展示解释正文')
      console.log('  · 当前周报已复核通过（重复执行），本步按已通过分支校验')
    } else {
      const reviewCardText = await sPage.locator('.review-card').innerText()
      ok(reviewCardText.includes('待教师复核') || reviewCardText.includes('复核通过前不展示'), '复核前不展示解释正文，仅提示等待教师复核：' + reviewCardText.replace(/\s+/g, ' ').slice(0, 80))
    }
    await shot(sPage, 'growth-10-weekly-pending.png')
    pass('学生端周报生成与“待复核前不展示”约束生效')
  }

  // ============================================================
  step('8. 教师（王老师）复核周报解释、查看班级成长汇总与模板治理')
  teacher = await newPage()
  const tPage = teacher.page
  {
    await loginUI(tPage, 'teacher1', '/teacher')
    await goto(tPage, '/teacher/growth/reviews')
    await tPage.waitForTimeout(1500)
    const tBody = await tPage.locator('body').innerText()
    ok(tBody.includes('周报解释复核'), '教师端周报复核页可访问')
    const reviewRow = tPage.locator('.el-table__row, .review-item, tr', { hasText: '学生甲' }).first()
    if ((await reviewRow.count()) === 0) {
      // 可能已被复核（重复执行脚本时），跳过复核动作
      console.log('  · 未找到待复核的“学生甲”周报（可能已复核），跳过通过动作')
    } else {
      await reviewRow.locator('button', { hasText: '查看内容' }).click()
      const detail = tPage.locator('.el-dialog').filter({ hasText: '周报内容' }).first()
      await detail.waitFor({ state: 'visible', timeout: 10000 })
      const detailText = await detail.innerText()
      ok(detailText.length > 40, '教师可查看周报草稿内容（含事实编号引用）')
      await shot(tPage, 'growth-11-teacher-review-detail.png', false)
      await detail.locator('button', { hasText: '关闭' }).click()
      await tPage.waitForTimeout(500)

      await tPage.locator('.el-table__row, .review-item, tr', { hasText: '学生甲' }).first().locator('button', { hasText: '通过' }).click()
      const approveDialog = tPage.locator('.el-dialog').filter({ hasText: '通过周报解释' }).first()
      await approveDialog.waitFor({ state: 'visible', timeout: 10000 })
      await approveDialog.locator('textarea').fill('事实引用准确，同意发布')
      await approveDialog.locator('button', { hasText: '确认通过' }).click()
      await tPage.locator('.el-message--success').first().waitFor({ state: 'visible', timeout: 10000 })
      await tPage.waitForTimeout(1000)
    }
    await shot(tPage, 'growth-12-teacher-reviews.png')
    pass('教师周报复核流程可用')

    await goto(tPage, '/teacher/growth/class')
    await tPage.waitForTimeout(1500)
    const classBody = await tPage.locator('body').innerText()
    ok(classBody.includes('班级成长汇总') && (classBody.includes('少于 5 人') || classBody.includes('参与学生')), '班级成长汇总展示小样本保护或汇总概况')
    ok(!classBody.includes('NaN') && !classBody.includes('undefined'), '班级成长汇总无 NaN/undefined')
    await shot(tPage, 'growth-13-teacher-class.png')
    pass('班级成长汇总（小样本抑制）渲染正常')

    await goto(tPage, '/teacher/growth/adjustments')
    await tPage.waitForTimeout(1200)
    const adjBody = await tPage.locator('body').innerText()
    ok(adjBody.includes('计划调整审核'), '教师端调整审核页可访问')
    await shot(tPage, 'growth-14-teacher-adjustments.png')

    await goto(tPage, '/teacher/growth/templates')
    await tPage.waitForTimeout(1500)
    const tplBody = await tPage.locator('body').innerText()
    ok(tplBody.includes('训练模板') && (tplBody.includes('SPRINT_STARTS') || tplBody.includes('下架') || tplBody.includes('没有模板')), '教师端模板治理页展示模板卡片或空态')
    await shot(tPage, 'growth-15-teacher-templates.png')
    pass('教师端计划调整审核与模板治理页可访问')
  }

  // ============================================================
  step('9. 学生端刷新：解释正文仅在教师复核通过后可见')
  {
    await goto(sPage, '/student/growth/reviews')
    await sPage.waitForTimeout(1500)
    const exp = sPage.locator('.explication')
    if ((await exp.count()) > 0) {
      const exText = await exp.innerText()
      ok(exText.includes('模板') || exText.includes('建议'), '解释正文展示来源模板与建议编号，便于追溯')
      ok(exText.includes('下一步建议：') || exText.includes('规则直接渲染') || exText.includes('模型'), '解释正文含模型/模板来源标识')
      await shot(sPage, 'growth-16-weekly-approved.png')
      pass('教师复核通过后学生端可见周报解释正文')
    } else {
      const cardText = await sPage.locator('.review-card').innerText()
      ok(cardText.includes('待教师复核') || cardText.includes('复核通过前不展示'), '未通过复核时仍不展示解释正文')
      await shot(sPage, 'growth-16-weekly-pending.png')
      console.log('  · 解释正文尚未通过复核（可能上一步未命中待复核行），按待复核状态校验')
    }
  }

  // ============================================================
  step('10. 学生首页入口导语随计划状态变化（下一节 / 已完成）')
  {
    await goto(sPage, '/student')
    const entry = sPage.locator('.growth-entry')
    await entry.waitFor({ state: 'visible', timeout: 15000 })
    const entryText = await entry.innerText()
    ok(/下一节：|全部处理|已暂停|已冻结/.test(entryText), '生成计划后首页入口导语反映下一节课次或计划状态：' + entryText.replace(/\s+/g, ' ').slice(0, 80))
    await shot(sPage, 'growth-17-home-with-plan.png')
    pass('首页入口导语与计划状态联动')
  }

  // ============================================================
  step('11. 管理员：训练模板录入页与食堂菜品/供应维护页')
  admin = await newPage()
  const aPage = admin.page
  {
    await loginUI(aPage, 'admin', '/admin')
    await goto(aPage, '/admin/growth/templates')
    await aPage.locator('.el-table').waitFor({ state: 'visible', timeout: 20000 })
    const tplText = await aPage.locator('body').innerText()
    ok(tplText.includes('训练模板录入与提交') && tplText.includes('SPRINT_STARTS'), '管理员模板页列出 12 个种子模板（含编码与版本）')
    ok(tplText.includes('DRAFT') || tplText.includes('草稿') || tplText.includes('已启用'), '模板表格展示状态列')
    await shot(aPage, 'growth-18-admin-templates.png')
    pass('管理员训练模板录入页渲染正常')

    await goto(aPage, '/admin/growth/canteen')
    await aPage.locator('.el-table').waitFor({ state: 'visible', timeout: 20000 })
    const canteenText = await aPage.locator('body').innerText()
    ok(canteenText.includes('食堂菜品与供应') && canteenText.includes('在售'), '管理员食堂页默认展示当日午餐供应与在售状态')
    ok(/\d+\.\d{2} 元/.test(canteenText), '价格以“元”格式化展示（分为单位存储）')
    await shot(aPage, 'growth-19-admin-canteen.png')
    // 切换到菜品档案页签
    await aPage.locator('.el-tabs__item', { hasText: '菜品档案' }).click()
    await aPage.waitForTimeout(900)
    const dishText = await aPage.locator('body').innerText()
    ok(dishText.includes('D_RICE') && dishText.includes('食物组'), '菜品档案页签列出菜品编码与食物组')
    await shot(aPage, 'growth-20-admin-dishes.png')
    pass('管理员食堂菜品与供应维护页渲染正常')
  }

  // ============================================================
  step('12. 越权与角色边界：教师不能进入学生端综合提升页面')
  {
    await goto(tPage, '/student/growth')
    await tPage.waitForTimeout(800)
    const url = new URL(tPage.url())
    ok(!url.pathname.startsWith('/student'), '教师访问学生端综合提升路径被路由守卫拦截，当前路径：' + url.pathname)
    pass('教师访问学生端综合提升路径被拦截（' + url.pathname + '）')
  }

  // ============================================================
  step('13. 390 px 移动端视口：学生端综合提升关键页面无横向溢出')
  mobile = await newPage({ width: 390, height: 844 })
  const mPage = mobile.page
  {
    await loginUI(mPage, 'student_a', '/student')
    const pages = [
      ['/student', 'growth-m01-home.png'],
      ['/student/growth', 'growth-m02-overview.png'],
      ['/student/growth/consents', 'growth-m03-consents.png'],
      ['/student/growth/profile', 'growth-m04-profile.png'],
      ['/student/growth/plan', 'growth-m05-plan.png'],
      ['/student/growth/meals', 'growth-m06-meals.png'],
      ['/student/growth/reviews', 'growth-m07-reviews.png'],
    ]
    for (const [p, file] of pages) {
      await goto(mPage, p)
      await mPage.waitForTimeout(1400)
      const metrics = await mPage.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        bodyText: document.body.innerText.slice(0, 120),
      }))
      ok(metrics.bodyText.trim().length > 10, `移动端 ${p} 页面有正文渲染`)
      ok(metrics.scrollWidth <= metrics.innerWidth + 2, `移动端 ${p} 无横向溢出（scrollWidth=${metrics.scrollWidth}, innerWidth=${metrics.innerWidth}）`)
      await shot(mPage, file)
    }
    pass('390 px 视口下 7 个学生端综合提升页面均无横向溢出')
  }

  for (const [who, bundle] of [['学生', student], ['教师', teacher], ['管理员', admin], ['移动端学生', mobile]]) {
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
  console.log('截图已输出至 docs/evidence/growth-*.png')
  if (allIssues.length) process.exitCode = 2
} catch (err) {
  console.error('\n✗ E2E 失败：' + err.message)
  for (const [who, bundle] of [['student', student], ['teacher', teacher], ['admin', admin], ['mobile', mobile]]) {
    if (bundle && bundle.issues && bundle.issues.length) {
      try {
        await bundle.page.screenshot({ path: path.join(OUT, `growth-failure-${who}.png`), fullPage: false })
      } catch {}
    }
  }
  process.exitCode = 1
} finally {
  await browser.close()
}