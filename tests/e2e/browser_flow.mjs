/**
 * 浏览器端到端验证脚本（无头 Edge / Chromium）
 * 前置条件：
 *   1) 后端已启动（默认 http://127.0.0.1:18080，前端代理指向它）
 *   2) 前端开发服务器已启动（默认 http://127.0.0.1:5173）
 *   3) 已在全新开发库执行 python scripts/seed_demo_flow.py
 * 运行：
 *   cd tests/e2e && npm install && node browser_flow.mjs
 * 环境变量：HC_FRONTEND（默认 http://127.0.0.1:5173）、EDGE_PATH（浏览器可执行文件路径）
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
const allIssues = []
const passed = []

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
    // 未登录访问 /me 与错误口令登录会按预期返回 401；越权访问按预期返回 403 且页面不泄露内容，
    // 浏览器控制台会记录这些预期内的网络错误，不计为缺陷（功能断言仍会校验状态码与页面内容）。
    if (text.includes('401') || text.includes('403')) return
    issues.push('console: ' + text)
  })
  return { context, page, issues }
}

async function shot(page, filename, fullPage = true) {
  if (!fullPage) {
    await page.screenshot({ path: path.join(OUT, filename), fullPage: false })
    return
  }
  // 整页截图前将吸顶栏/粘性侧栏改为静态定位并隐藏提示浮层，避免截图拼接时出现重复页头或浮层遮挡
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
  await page.screenshot({ path: path.join(OUT, filename), fullPage: true })
  await page.evaluate(() => document.getElementById('hc-e2e-shot-style')?.remove())
}

async function goto(page, pathname) {
  await page.goto(BASE + pathname, { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
}

async function loginUI(page, loginName, landing) {
  await page.goto(BASE + '/login', { waitUntil: 'networkidle' })
  const card = page.locator('.account', { hasText: loginName }).first()
  if ((await card.count()) > 0) {
    await card.click()
  } else {
    // 演示账号卡片仅列出内置演示账号；后续创建的学生账号（如 student_d）直接填写表单登录
    await page.locator('input[autocomplete="username"]').fill(loginName)
    await page.locator('input[autocomplete="current-password"]').fill('Demo@1234')
  }
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname.startsWith(landing), { timeout: 15000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(700)
}

async function logoutUI(page) {
  await page.locator('.topbar__account-trigger').click()
  await page.locator('.topbar__logout').click()
  await page.locator('.el-message-box__btns button', { hasText: '退出登录' }).click()
  await page.waitForURL('**/login', { timeout: 10000 })
  await page.waitForTimeout(400)
}

async function confirmBox(page, buttonText) {
  const button = page.locator('.el-message-box__btns button', { hasText: buttonText }).last()
  await button.waitFor({ state: 'visible', timeout: 8000 })
  await button.click()
}

try {
  // ============================================================
  step('1. 登录页、表单校验与错误口令提示')
  {
    const { context, page, issues } = await newPage()
    await page.goto(BASE + '/login', { waitUntil: 'networkidle' })
    await page.waitForTimeout(500)
    const text = await page.locator('body').innerText()
    ok(text.includes('FitInsight') && text.includes('高校体质健康测试成绩记录、评分与解读') && text.includes('开发环境演示账号'), '登录页展示系统名、功能定位与演示账号')
    ok((await page.locator('.account').count()) >= 3, '演示账号卡片可见')
    await shot(page, '01-login.png', false)

    await page.locator('.login-submit').click()
    await page.locator('.login-alert').waitFor({ state: 'visible' })
    const alertText = await page.locator('.login-alert').innerText()
    ok(alertText.includes('请输入账号') && alertText.includes('请输入密码'), '空表单提交给出字段提示')
    pass('登录页渲染与空表单校验')

    await page.locator('input[autocomplete="username"]').fill('student_a')
    await page.locator('input[autocomplete="current-password"]').fill('WrongPass!123')
    await page.locator('.login-submit').click()
    await page.waitForFunction(() => document.querySelector('.login-alert')?.textContent?.includes('账号或密码错误'), null, { timeout: 8000 })
    await shot(page, '02-login-error.png', false)
    ok(page.url().includes('/login'), '错误口令不跳转')
    pass('错误口令提示（401 INVALID_CREDENTIALS）')
    allIssues.push(...issues.map((i) => '[login] ' + i))
    await context.close()
  }

  // ============================================================
  step('2. 学生甲：成绩首页、单项拆解、报告、历史对比与可比趋势、退出登录')
  {
    const { context, page, issues } = await newPage()
    await loginUI(page, 'student_a', '/student')
    const text = await page.locator('body').innerText()
    ok(text.includes('86.0') && text.includes('模拟数据'), '学生首页显示最近发布成绩 86.0 并标记模拟数据')
    ok(text.includes('[8, 9) s') && text.includes('32.0000') && text.includes('54.0000'), '单项拆解显示命中区间与贡献分')
    await shot(page, '10-student-home.png', true)

    // 首页成绩下钻已改为「单项得分与薄弱项 / 教师解读报告」页签；点击入口后校验报告事实。
    await page.getByRole('button', { name: '阅读解读报告' }).click()
    await page.locator('.report__source').waitFor({ state: 'visible', timeout: 8000 })
    await page.waitForTimeout(500)
    const reportText = await page.locator('body').innerText()
    ok(reportText.includes('固定模板报告') && reportText.includes('50 米跑：80.0 分') && reportText.includes('引用事实'), '模板报告展示引用事实')
    await shot(page, '10b-student-report.png', true)
    pass('学生首页：最近发布成绩、拆解、报告与免测入口')

    await goto(page, '/student/history')
    const historyText = await page.locator('body').innerText()
    ok(historyText.includes('可直接比较'), '同规则版本成绩可直接比较')
    ok(historyText.includes('总分变化') && historyText.includes('+6.0'), '总分变化 +6.0')
    await shot(page, '11-student-history-compare.png', true)

    // 历史页已拆为「成绩对比 / 可比趋势 / 全部记录」页签；趋势只在第二页签渲染。
    await page.getByRole('tab', { name: '可比趋势' }).click()
    await page.locator('.trend-chart canvas').first().waitFor({ state: 'visible', timeout: 10000 })
    await page.waitForTimeout(700)
    const trendText = await page.locator('body').innerText()
    ok(trendText.includes('可比批次趋势') && trendText.includes('可比记录 2 条'), '可比趋势纳入 2 条记录')
    ok((await page.locator('.trend-chart canvas').count()) >= 1, '趋势折线图 canvas 已渲染')
    await shot(page, '11b-student-history-trend.png', true)
    pass('历史对比：逐项变化与可比批次趋势')

    await page.getByRole('tab', { name: '全部记录' }).click()
    await page.waitForTimeout(500)
    await page.locator('.history-card__action button').first().click()
    await page.locator('.el-drawer').waitFor({ state: 'visible' })
    await page.waitForTimeout(700)
    const drawerText = await page.locator('.el-drawer').innerText()
    ok(drawerText.includes('单项得分与规则依据') && drawerText.includes('已发布解读报告'), '详情抽屉包含拆解与报告')
    await shot(page, '12-student-detail-drawer.png', false)
    await page.locator('.el-drawer__close-btn').click()
    await page.waitForTimeout(400)
    pass('历史成绩详情抽屉')

    await logoutUI(page)
    ok(page.url().includes('/login'), '退出后回到登录页')
    pass('退出登录与会话清理')
    allIssues.push(...issues.map((i) => '[student_a] ' + i))
    await context.close()
  }

  // ============================================================
  step('3. 学生丙：未发布空状态、批次与待审核免测申请')
  {
    const { context, page, issues } = await newPage()
    await loginUI(page, 'student_c', '/student')
    const text = await page.locator('body').innerText()
    ok(text.includes('还没有已发布的体测成绩'), '无已发布成绩时展示空状态而不是 0 分')
    ok(text.includes('免测申请审核中'), '展示免测待审核状态')
    await shot(page, '13-student-exemption-pending.png', true)
    pass('学生空状态与免测待审展示')
    allIssues.push(...issues.map((i) => '[student_c] ' + i))
    await context.close()
  }

  // ============================================================
  step('4. 教师端：批次名单、CSV 错误预检、确认导入与删除草稿')
  {
    const { context, page, issues } = await newPage()
    await loginUI(page, 'teacher1', '/teacher')
    let text = await page.locator('body').innerText()
    ok(text.includes('2026 年秋季学期模拟体测') && text.includes('模拟数据'), '教师首页展示授权批次')
    await shot(page, '20-teacher-home.png', true)
    pass('教师首页：指标、批次与待办入口')

    await goto(page, '/teacher/batches/1')
    text = await page.locator('body').innerText()
    ok(text.includes('应测') && text.includes('待补测') && text.includes('免测待审核'), '批次概览展示班级汇总口径')
    ok(text.includes('84.0') && text.includes('模板回退'), '名单展示已发布成绩与报告状态')
    ok(text.includes('学生丙') && text.includes('免测待审'), '名单展示免测待审标签')
    await shot(page, '21-teacher-batch-roster.png', true)
    pass('批次工作台：概览、名单、报告状态与免测标记')

    await page.getByRole('tab', { name: 'CSV 导入' }).click()
    await page.waitForTimeout(300)
    await page.locator('input[type=file]').setInputFiles(path.join(ROOT, 'frontend/public/examples/demo_scores_errors.csv'))
    await page.locator('.preview-summary--invalid').waitFor({ state: 'visible', timeout: 12000 })
    await page.waitForTimeout(300)
    text = await page.locator('body').innerText()
    ok(text.includes('预检未通过') && text.includes('禁止静默换算'), '错误预检提示单位 m 禁止换算')
    ok(text.includes('第 2 行') && text.includes('第 5 行') && text.includes('涉及行号：第 2、5 行'), '重复行返回两个行号')
    ok(text.includes('200.123') || text.includes('两位小数'), '精度错误按行提示')
    await shot(page, '22-teacher-csv-errors.png', true)
    pass('CSV 错误预检：按行列出错误并返回重复行号')

    await page.locator('.import-file button', { hasText: '重新选择' }).click()
    await page.locator('input[type=file]').setInputFiles(path.join(ROOT, 'frontend/public/examples/demo_scores.csv'))
    await page.locator('.preview-summary--ready').waitFor({ state: 'visible', timeout: 12000 })
    await page.waitForTimeout(300)
    await shot(page, '23-teacher-csv-ready.png', true)
    ok((await page.locator('.preview-actions button', { hasText: '确认导入' }).count()) === 1, '合法预检显示确认导入按钮')
    await page.locator('.preview-actions button', { hasText: '确认导入' }).click()
    await page.locator('.commit-success').waitFor({ state: 'visible', timeout: 15000 })
    text = await page.locator('.commit-success').innerText()
    ok(text.includes('确认导入成功') && text.includes('导入明细 2 行'), '确认导入成功并提示明细行数')
    await shot(page, '24-teacher-csv-committed.png', true)
    pass('CSV 确认导入（预检编号+摘要校验）')

    // 通过界面清理刚导入的学生丙草稿：继续处理 → 删除草稿
    await page.locator('.commit-success button', { hasText: '查看学生名单' }).click()
    await page.waitForTimeout(500)
    const rowC = page.locator('.el-table__row', { hasText: 'student_c' }).first()
    ok((await rowC.innerText()).includes('草稿'), '导入后学生丙名单状态为草稿')
    await rowC.locator('button', { hasText: '继续处理' }).click()
    await page.waitForURL(/\/teacher\/tests\/\d+$/, { timeout: 10000 })
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(600)
    await page.locator('.side-card button', { hasText: '删除草稿' }).click()
    await confirmBox(page, '删除草稿')
    await page.waitForURL('**/teacher/batches/1', { timeout: 10000 })
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(600)
    const rowCAfter = page.locator('.el-table__row', { hasText: 'student_c' }).first()
    const rowText = await rowCAfter.innerText()
    ok(rowText.includes('未开始') && rowText.includes('免测待审'), '删除草稿后恢复未开始并保留免测待审')
    pass('删除草稿并恢复名单状态')
    allIssues.push(...issues.map((i) => '[teacher1-batch] ' + i))
    await context.close()
  }

  // ============================================================
  step('5. 教师端：逐条录入 → 评分 → 生成报告 → 复核 → 发布（历史对照批次补测）')
  {
    const { context, page, issues } = await newPage()
    await loginUI(page, 'teacher1', '/teacher')
    const batchId = await (async () => {
      await page.goto(BASE + '/teacher', { waitUntil: 'networkidle' })
      const cards = await page.locator('.batch-row').all()
      for (const card of cards) {
        if ((await card.innerText()).includes('历史对照')) {
          await card.locator('button', { hasText: '进入成绩登记' }).click()
          await page.waitForURL(/\/teacher\/batches\/\d+$/, { timeout: 10000 })
          return page.url().split('/').pop()
        }
      }
      throw new Error('未找到历史对照批次')
    })()
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(600)
    await page.getByRole('tab', { name: '逐条录入' }).click()
    await page.locator('.entry-picker .el-select').waitFor({ state: 'visible', timeout: 8000 })
    await page.waitForTimeout(500)
    await page.locator('.entry-picker .el-select').click()
    await page.locator('.el-select-dropdown__item', { hasText: '学生丁' }).click()
    await page.locator('.entry-item input').first().waitFor({ state: 'visible', timeout: 8000 })
    await page.waitForTimeout(500)
    ok((await page.locator('.entry-strip').innerText()).includes('学生丁'), '选择学生丁开始录入')
    // 选择“补测”建档类型，验证补测录入流程
    await page.locator('.attempt-row .el-radio-button', { hasText: '补测' }).click()
    await page.locator('.entry-item input').nth(0).fill('8.5')
    await page.locator('.entry-item input').nth(1).fill('195')
    await shot(page, '25-teacher-entry-filled.png', true)
    await page.locator('.entry-actions button', { hasText: '保存并计算评分' }).click()
    await page.locator('.entry-saved').waitFor({ state: 'visible', timeout: 12000 })
    await page.waitForTimeout(500)
    const savedText = await page.locator('.entry-saved').innerText()
    ok(savedText.includes('80.0') && savedText.includes('已保存评分结果'), '保存并计算评分得到 80.0 分')
    ok((await page.locator('.entry-strip').innerText()).includes('已评分'), '录入状态更新为已评分')
    await shot(page, '26-teacher-entry-scored.png', true)
    pass('逐条录入、保存草稿并计算评分（80.0 分）')

    await page.locator('.entry-saved button', { hasText: '查看拆解' }).click()
    await page.waitForURL(/\/teacher\/tests\/\d+$/, { timeout: 10000 })
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(700)
    let detailText = await page.locator('body').innerText()
    ok(detailText.includes('已评分') && detailText.includes('80.0'), '详情页显示已评分与总分 80.0')
    await page.locator('.report-section__head button', { hasText: '生成解释报告' }).click()
    await page.locator('.report__source--template').waitFor({ state: 'visible', timeout: 20000 })
    await page.waitForTimeout(500)
    detailText = await page.locator('body').innerText()
    ok(detailText.includes('固定模板报告') && detailText.includes('立定跳远'), '报告自动回退固定模板并可预览')
    ok(!(await page.locator('.side-card button', { hasText: '确认复核通过' }).isDisabled()), '报告完成后复核按钮启用')
    await shot(page, '27-teacher-test-scored-report.png', true)
    pass('报告任务轮询、模板回退与教师预览')

    await page.locator('.side-card button', { hasText: '确认复核通过' }).click()
    const reviewDialog = page.locator('.el-dialog', { hasText: '确认复核通过' }).last()
    await reviewDialog.waitFor({ state: 'visible' })
    await reviewDialog.locator('textarea').fill('补测复核通过，评分依据核对无误。')
    await reviewDialog.locator('.el-dialog__footer button', { hasText: '确认复核通过' }).click()
    await page.waitForFunction(() => document.body.innerText.includes('发布成绩') && !document.querySelector('.el-dialog__wrapper:not([style*="display: none"])'), null, { timeout: 12000 }).catch(() => {})
    await page.locator('.side-card button', { hasText: '发布成绩' }).waitFor({ state: 'visible', timeout: 12000 })
    await page.waitForTimeout(500)
    await page.locator('.side-card button', { hasText: '发布成绩' }).click()
    await confirmBox(page, '确认发布')
    await page.locator('.hero__current').waitFor({ state: 'visible', timeout: 12000 })
    await page.waitForTimeout(600)
    detailText = await page.locator('body').innerText()
    ok(detailText.includes('当前发布版') && detailText.includes('已发布') && detailText.includes('学生可见'), '发布后状态为当前发布版')
    await shot(page, '28-teacher-test-published.png', true)
    pass('教师复核并发布，状态与版本校验通过')

    // 免测审核界面（仅打开对话框截图后取消，保留待审核数据供答辩演示）
    await goto(page, '/teacher/batches/1')
    await page.getByRole('tab', { name: /免测审核/ }).click()
    await page.locator('.el-tab-pane:visible .el-table__row', { hasText: 'student_c' }).first().waitFor({ state: 'visible', timeout: 8000 })
    const exRow = page.locator('.el-tab-pane:visible .el-table__row', { hasText: 'student_c' }).first()
    const exRowText = await exRow.innerText()
    ok(exRowText.includes('待审核') && exRowText.includes('因伤'), '免测列表展示学生丙待审核申请')
    await exRow.locator('button', { hasText: '批准' }).click()
    const exDialog = page.locator('.el-dialog', { hasText: '批准免测申请' }).last()
    await exDialog.waitFor({ state: 'visible' })
    await shot(page, '29-teacher-exemption-dialog.png', false)
    await exDialog.locator('.el-dialog__footer button', { hasText: '取消' }).click()
    await page.waitForTimeout(400)
    pass('免测审核列表与批准对话框')
    console.log('  · 历史对照批次 ID =', batchId)
    allIssues.push(...issues.map((i) => '[teacher1-flow] ' + i))
    await context.close()
  }

  // ============================================================
  step('6. 未授权教师 teacher2 访问批次被拒绝（403）')
  {
    const { context, page, issues } = await newPage()
    await loginUI(page, 'teacher2', '/teacher')
    await goto(page, '/teacher/batches/1')
    await page.locator('.state-panel--error').waitFor({ state: 'visible', timeout: 8000 })
    const text = await page.locator('body').innerText()
    ok(text.includes('您未被授权访问该班级'), '未授权教师看到 403 说明而不是成绩内容')
    ok(!text.includes('86.0') && !text.includes('学生甲'), '未授权页面不泄露任何成绩内容')
    await shot(page, '30-teacher-unauthorized.png', true)
    pass('教师班级授权边界（403）')
    allIssues.push(...issues.map((i) => '[teacher2] ' + i))
    await context.close()
  }

  // ============================================================
  step('7. 管理端：治理台、账号创建、班级、项目、规则草稿校验与审计')
  {
    const { context, page, issues } = await newPage()
    await loginUI(page, 'admin', '/admin')
    await page.waitForTimeout(500)
    await shot(page, '40-admin-home.png', true)
    ok((await page.locator('body').innerText()).includes('演示规则提示'), '管理端展示演示规则提示')

    await goto(page, '/admin/users')
    const userPager = page.locator('.el-pagination').first()
    await userPager.waitFor({ state: 'visible', timeout: 8000 })
    ok(await userPager.locator('.btn-next').isVisible(), '账号管理展示页码与上一页/下一页按钮')
    await page.locator('button', { hasText: '新建账号' }).click()
    const userDialog = page.locator('.el-dialog', { hasText: '新建账号' }).last()
    await userDialog.waitFor({ state: 'visible' })
    await userDialog.locator('input[placeholder*="student_d"]').fill('student_e')
    await userDialog.locator('input[placeholder*="虚构姓名"]').fill('学生戊')
    await userDialog.locator('.el-dialog__footer button', { hasText: '创建账号' }).click()
    await userDialog.waitFor({ state: 'hidden', timeout: 8000 })
    await page.waitForTimeout(600)
    ok((await page.locator('body').innerText()).includes('student_e'), '新账号 student_e 出现在列表')
    await shot(page, '41-admin-users.png', true)
    pass('账号管理：新建账号并刷新列表')

    await goto(page, '/admin/classes')
    const clsText = await page.locator('body').innerText()
    ok(clsText.includes('班级学生') && clsText.includes('student_d') && clsText.includes('王老师'), '班级页展示成员与授权教师')
    await shot(page, '42-admin-classes.png', true)
    pass('班级归属与教师授权管理')

    await goto(page, '/admin/items')
    await shot(page, '43-admin-items.png', true)
    ok((await page.locator('body').innerText()).includes('50 米跑'), '项目字典展示体测项目')
    pass('项目字典展示')

    await goto(page, '/admin/rules')
    await shot(page, '44-admin-rules-list.png', true)
    const demoRow = page.locator('.el-table__row', { hasText: 'DEMO_2024' }).first()
    await demoRow.locator('button', { hasText: '复制为新版本' }).click()
    await confirmBox(page, '复制为草稿')
    await page.waitForURL(/\/admin\/rules\/\d+$/, { timeout: 10000 })
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(700)
    let ruleText = await page.locator('body').innerText()
    ok(ruleText.includes('草稿') && ruleText.includes('复制为新版本') === false, '复制后进入草稿版本页')
    ok(ruleText.includes('DEMO_2024 · v2'), '新版本号自动递增为 v2')
    await page.locator('button', { hasText: '保存并校验' }).click()
    await page.locator('.validation-state--ok').waitFor({ state: 'visible', timeout: 15000 })
    await page.waitForTimeout(400)
    ruleText = await page.locator('body').innerText()
    ok(ruleText.includes('校验通过') && ruleText.includes('权重合计'), '保存并校验通过，展示权重与样例')
    await shot(page, '45-admin-rule-draft-validation.png', true)
    pass('规则治理：启用版本只读、复制新版本草稿、保存并校验通过（保留草稿）')

    await goto(page, '/admin/audit')
    // 审计页已改为客户端分页，默认每页 10 条；把每页调到 50 后再断言本链路刚产生的动作。
    const auditSizeSelect = page.locator('.pagination-bar .el-pagination__sizes .el-select').first()
    if (await auditSizeSelect.count()) {
      await auditSizeSelect.click()
      await page.locator('.el-select-dropdown__item:visible').filter({ hasText: '50' }).first().click()
      await page.waitForTimeout(600)
    }
    const auditText = await page.locator('body').innerText()
    ok(auditText.includes('发布成绩') && auditText.includes('复核通过') && auditText.includes('创建账号'), '审计日志展示发布/复核/账号等动作')
    await shot(page, '46-admin-audit.png', true)
    pass('审计日志查询与展示')
    allIssues.push(...issues.map((i) => '[admin] ' + i))
    await context.close()
  }

  // ============================================================
  step('8. 学生丁查看补测成绩、学生越权访问 403 页面')
  {
    const { context, page, issues } = await newPage()
    await loginUI(page, 'student_d', '/student')
    const text = await page.locator('body').innerText()
    ok(text.includes('80.0') && text.includes('补测'), '学生丁看到已发布的补测成绩 80.0')
    await shot(page, '50-student-d-makeup.png', true)
    pass('补测成绩学生端可见')
    await logoutUI(page)
    allIssues.push(...issues.map((i) => '[student_d] ' + i))
    await context.close()
  }
  {
    const { context, page, issues } = await newPage()
    await loginUI(page, 'student_b', '/student')
    await page.goto(BASE + '/admin/users', { waitUntil: 'networkidle' })
    await page.waitForURL('**/forbidden**', { timeout: 8000 })
    await page.waitForTimeout(400)
    const text = await page.locator('body').innerText()
    ok(text.includes('403') && text.includes('权限不足'), '学生访问管理端被重定向到 403 页面')
    await shot(page, '60-forbidden.png', false)
    pass('前端路由守卫与 403 页面')
    allIssues.push(...issues.map((i) => '[student_b] ' + i))
    await context.close()
  }

  // ============================================================
  step('9. 移动端响应式检查（390×844 登录页与学生首页）')
  {
    const { context, page, issues } = await newPage({ width: 390, height: 844 })
    await page.goto(BASE + '/login', { waitUntil: 'networkidle' })
    await page.waitForTimeout(500)
    await shot(page, '70-mobile-login.png', false)
    const loginOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    ok(loginOverflow <= 2, '移动端登录页无横向溢出，差值=' + loginOverflow)
    await loginUI(page, 'student_a', '/student')
    await page.waitForTimeout(600)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    ok(overflow <= 2, '移动端学生首页无横向溢出，差值=' + overflow)
    await shot(page, '71-mobile-student-home.png', true)
    pass('移动端布局检查（无横向溢出）')
    allIssues.push(...issues.map((i) => '[mobile] ' + i))
    await context.close()
  }

  console.log('\n====================================================')
  console.log(`通过步骤 ${passed.length} 项；截图输出目录：${OUT}`)
  if (allIssues.length) {
    console.error('浏览器控制台/页面错误：')
    allIssues.forEach((i) => console.error(' - ' + i))
    process.exitCode = 1
  } else {
    console.log('浏览器控制台无未预期错误。')
  }
} catch (error) {
  console.error('\n✗ E2E 失败：', error)
  console.error('已通过步骤：', passed.join(' / '))
  if (allIssues.length) console.error('累计问题：', allIssues)
  process.exitCode = 1
} finally {
  await browser.close()
}
