// 公开认证相关页浏览器验证：/login、/register、/forgot-password
// 用法：node tests/e2e/_public_auth_pages_verify.mjs
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = 'http://127.0.0.1:5173'
const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/public-auth-pages-20261228')
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})
const checks = []
const record = (ok, msg, detail) => {
  checks.push({ ok: !!ok, msg, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}${detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''}`)
}

function collectErrors(page) {
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('401')) errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))
  return errors
}

async function overflowX(page) {
  return page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth))
}

async function capsLockProbe(page) {
  const input = page.locator('input[autocomplete="current-password"]')
  await input.focus()
  const before = await page.locator('.login-submit').boundingBox()
  await page.evaluate(() => {
    const el = document.querySelector('input[autocomplete="current-password"]')
    const ev = new KeyboardEvent('keydown', { key: 'CapsLock', bubbles: true, cancelable: true })
    Object.defineProperty(ev, 'getModifierState', { configurable: true, value: (k) => k === 'CapsLock' })
    el.dispatchEvent(ev)
  })
  await page.waitForTimeout(120)
  const shown = await page.evaluate(() => {
    const el = document.querySelector('.caps-hint')
    const cs = el ? getComputedStyle(el) : null
    return { text: el?.textContent?.trim() || '', display: cs?.display, w: el ? +el.getBoundingClientRect().width.toFixed(1) : 0, role: el?.getAttribute('role'), live: el?.getAttribute('aria-live') }
  })
  const during = await page.locator('.login-submit').boundingBox()
  const duringOverflow = await overflowX(page)
  await page.locator('input[autocomplete="current-password"]').blur()
  await page.waitForTimeout(120)
  const hidden = await page.evaluate(() => {
    const el = document.querySelector('.caps-hint')
    return { text: el?.textContent?.trim() || '', display: el ? getComputedStyle(el).display : null }
  })
  const after = await page.locator('.login-submit').boundingBox()
  return { shown, hidden, before: before?.y, during: during?.y, after: after?.y, duringOverflow }
}

const results = {}

// ---------------------------------------------------------------------------
// 1) /login 桌面浅色 + Caps Lock + 空演示账号
// ---------------------------------------------------------------------------
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  const errors = collectErrors(page)
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  await page.screenshot({ path: resolve(OUT, 'after-login-1440-light.png'), fullPage: true })

  const body = await page.locator('body').innerText()
  record(body.includes('请使用管理员或院系分配的账号登录'), '登录卡片显示“请使用管理员或院系分配的账号登录”')
  record(body.includes('没有账号？查看账号开通说明') || (body.includes('没有账号？') && body.includes('查看账号开通说明')), '主按钮下方显示账号开通说明入口')
  record(!body.includes('立即注册') && !body.includes('记住我'), '登录页未出现“立即注册/记住我”等未授权入口')
  const forgot = page.locator('a[href="/forgot-password"]')
  const open = page.locator('a[href="/register"]')
  record((await forgot.count()) === 1 && (await forgot.innerText()).trim() === '忘记密码？', '密码区存在“忘记密码？”链接指向 /forgot-password', await forgot.getAttribute('href'))
  record((await open.count()) === 1 && (await open.innerText()).trim() === '查看账号开通说明', '存在“查看账号开通说明”链接指向 /register', await open.getAttribute('href'))
  record((await page.locator('.account').count()) > 0 && (await page.locator('.login-divider').count()) === 1, '开发环境演示账号区正常显示', { cards: await page.locator('.account').count() })

  const attrs = await page.evaluate(() => {
    const u = document.querySelector('input[autocomplete="username"]')
    const p = document.querySelector('input[autocomplete="current-password"]')
    return { username: u?.getAttribute('autocomplete'), password: p?.getAttribute('autocomplete'), type: p?.getAttribute('type'), showPwd: !!document.querySelector('.el-input__password') }
  })
  record(attrs.username === 'username' && attrs.password === 'current-password' && attrs.type === 'password' && attrs.showPwd, '账号/密码 autocomplete 与 show-password 保留', attrs)

  const caps = await capsLockProbe(page)
  results.loginCaps = caps
  record(caps.shown.text === '大写锁定已开启' && caps.shown.display !== 'none' && caps.shown.role === 'status' && caps.shown.live === 'polite', '密码框聚焦 + Caps Lock 开启时显示提示（role=status / aria-live=polite）', caps.shown)
  record(caps.hidden.text === '' && caps.hidden.display === 'none', '失焦后 Caps Lock 提示隐藏', caps.hidden)
  record(caps.before === caps.during && caps.during === caps.after, 'Caps Lock 提示出现/隐藏不挤动布局（主按钮 y 不变）', { before: caps.before, during: caps.during, after: caps.after })
  record(caps.duringOverflow === 0, '登录页桌面无横向溢出', caps.duringOverflow)

  const focusStyle = await page.evaluate(() => {
    const link = document.querySelector('a[href="/forgot-password"]')
    link.focus()
    // 模拟键盘焦点（Chromium 中脚本 focus 不一定命中 :focus-visible，直接读取样式表规则验证）
    let outlineRule = ''
    for (const sheet of Array.from(document.styleSheets)) {
      let rules = []
      try { rules = Array.from(sheet.cssRules) } catch { continue }
      for (const rule of rules) {
        if (rule.selectorText && rule.selectorText.includes('.auth-link') && rule.selectorText.includes(':focus-visible')) outlineRule = rule.style.outline || rule.style.outlineWidth || rule.style.outlineColor
      }
    }
    return { outlineRule }
  })
  record(/2px/.test(focusStyle.outlineRule), '存在链接 focus-visible 2px 轮廓样式', focusStyle)

  record(errors.length === 0, '登录页桌面浅色控制台无错误', errors)
  await ctx.close()
}

// 1b) 空演示账号（route 返回 []）隐藏分隔线与空态文案
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  const errors = collectErrors(page)
  await page.route('**/api/v1/auth/demo-accounts*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }))
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  const info = await page.evaluate(() => ({
    divider: document.querySelectorAll('.login-divider').length,
    demo: document.querySelectorAll('.demo-accounts').length,
    text: document.body.innerText,
  }))
  record(info.divider === 0 && info.demo === 0, '演示账号为空时隐藏分隔线与演示区', { divider: info.divider, demo: info.demo })
  record(!info.text.includes('开发环境演示账号') && !info.text.includes('当前环境未开放演示账号'), '不显示演示账号空态/生产干扰文案')
  record(info.text.includes('查看账号开通说明') && info.text.includes('忘记密码？'), '隐藏演示区后公开入口与登录表单仍正常')
  await page.screenshot({ path: resolve(OUT, 'after-login-empty-demo-1440.png'), fullPage: true })
  record(errors.length === 0, '登录页空演示账号状态控制台无错误', errors)
  await ctx.close()
}

// ---------------------------------------------------------------------------
// 2) /register 与 /forgot-password 桌面（未登录，浅色）
// ---------------------------------------------------------------------------
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  const errors = collectErrors(page)

  await page.goto(`${BASE}/register`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(400)
  await page.screenshot({ path: resolve(OUT, 'after-register-1440-light.png'), fullPage: true })
  const reg = await page.evaluate(() => ({
    path: location.pathname,
    title: document.title,
    h1: document.querySelector('h1')?.textContent?.trim(),
    mainLabelled: document.querySelector('main')?.getAttribute('aria-labelledby'),
    hasBrand: !!document.querySelector('.brand'),
    text: document.body.innerText,
    forms: document.querySelectorAll('form').length,
    inputs: document.querySelectorAll('input').length,
    buttons: document.querySelectorAll('button').length,
    links: Array.from(document.querySelectorAll('a')).map((a) => ({ t: a.textContent.trim(), href: a.getAttribute('href') })),
    overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
  }))
  results.register = reg
  record(reg.path === '/register' && reg.title === '账号开通说明 · FitInsight', '未登录直达 /register，标题正确', { path: reg.path, title: reg.title })
  record(reg.h1 === '账号开通说明' && reg.mainLabelled === 'account-open-title' && reg.hasBrand, '账号开通页语义结构与 AppLogo 正确', { h1: reg.h1, mainLabelled: reg.mainLabelled, hasBrand: reg.hasBrand })
  record(reg.text.includes('本系统不开放公开自助注册') && reg.text.includes('CSV 批量导入'), '页面明确不开放自助注册与统一开通方式')
  record(reg.text.includes('由管理员或院系按班级名单开通') && reg.text.includes('由管理员开通账号并配置班级授权') && reg.text.includes('由系统管理员开通'), '按学生/教师/管理员三类角色说明开通方式')
  record(reg.text.includes('请勿在群聊、邮件或公共文档中传播密码') && reg.text.includes('个人中心'), '包含初始密码安全与个人中心改密说明')
  record(reg.forms === 0 && reg.inputs === 0 && reg.buttons === 0, '账号开通页无注册表单/输入框/按钮', { forms: reg.forms, inputs: reg.inputs, buttons: reg.buttons })
  record(reg.links.some((l) => l.href === '/login' && l.t === '返回登录') && reg.links.some((l) => l.href === '/forgot-password' && l.t === '忘记密码？'), '返回登录与忘记密码链接正确', reg.links)
  record(reg.overflowX === 0, '账号开通页桌面无横向溢出', reg.overflowX)

  await page.locator('a.guide-link[href="/forgot-password"]').click()
  await page.waitForURL('**/forgot-password')
  await page.waitForTimeout(500)
  await page.screenshot({ path: resolve(OUT, 'after-forgot-1440-light.png'), fullPage: true })
  const fp = await page.evaluate(() => ({
    path: location.pathname,
    title: document.title,
    h1: document.querySelector('h1')?.textContent?.trim(),
    mainLabelled: document.querySelector('main')?.getAttribute('aria-labelledby'),
    hasBrand: !!document.querySelector('.brand'),
    text: document.body.innerText,
    steps: Array.from(document.querySelectorAll('ol.guide-steps > li')).map((li) => li.innerText.replace(/\s+/g, ' ').trim()),
    forms: document.querySelectorAll('form').length,
    inputs: document.querySelectorAll('input').length,
    buttons: document.querySelectorAll('button').length,
    links: Array.from(document.querySelectorAll('a')).map((a) => ({ t: a.textContent.trim(), href: a.getAttribute('href') })),
    overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    focusableCount: document.querySelectorAll('a,button,input,select,textarea,[tabindex]').length,
  }))
  results.forgot = fp
  record(fp.path === '/forgot-password' && fp.title === '忘记密码 · FitInsight', '从账号开通页可进入 /forgot-password，标题正确', { path: fp.path, title: fp.title })
  record(fp.h1 === '忘记密码' && fp.mainLabelled === 'forgot-password-title' && fp.hasBrand, '忘记密码页语义结构与 AppLogo 正确')
  record(fp.text.includes('当前系统未启用短信或邮箱自助找回') && fp.text.includes('通过管理员或院系教务核验身份后重置密码'), '明确未启用短信/邮箱自助找回')
  record(fp.steps.length === 5, '重置密码步骤为 5 项有序列表', fp.steps.map((s) => s.slice(0, 28)))
  record(fp.steps[0].includes('确认账号类型与本人身份信息') && fp.steps[1].includes('联系任课教师、院系教务或系统管理员核验身份') && fp.steps[2].includes('管理员核实后重置密码') && fp.steps[3].includes('返回登录并使用新密码登录') && fp.steps[4].includes('任何工作人员不会索要你的原密码'), '五个步骤内容完整')
  record(fp.forms === 0 && fp.inputs === 0 && fp.buttons === 0 && !fp.text.includes('发送验证码') && !fp.text.includes('发送重置链接'), '忘记密码页无假输入框/发送按钮/表单')
  record(fp.links.some((l) => l.href === '/login' && l.t === '返回登录') && fp.links.some((l) => l.href === '/register' && l.t === '账号开通说明'), '返回登录与账号开通说明链接正确', fp.links)
  record(fp.overflowX === 0, '忘记密码页桌面无横向溢出', fp.overflowX)

  // 键盘 Tab 可聚焦到链接并显示 2px 轮廓
  await page.evaluate(() => { document.activeElement?.blur() })
  await page.keyboard.press('Tab')
  const f1 = await page.evaluate(() => ({ tag: document.activeElement?.tagName, href: document.activeElement?.getAttribute?.('href') }))
  await page.keyboard.press('Tab')
  const f2 = await page.evaluate(() => ({ tag: document.activeElement?.tagName, href: document.activeElement?.getAttribute?.('href'), outline: getComputedStyle(document.activeElement).outlineWidth, style: getComputedStyle(document.activeElement).outlineStyle }))
  await page.keyboard.press('Tab')
  const f3 = await page.evaluate(() => ({ tag: document.activeElement?.tagName, text: document.activeElement?.textContent?.trim().slice(0, 20), outline: getComputedStyle(document.activeElement).outlineWidth, style: getComputedStyle(document.activeElement).outlineStyle }))
  results.keyboardFocus = { f1, f2, f3 }
  record([f1, f2, f3].every((f) => f.tag === 'A') && [f1, f2, f3].some((f) => parseFloat(f.outline) >= 2), '公开页 Tab 可依次聚焦链接且有可见轮廓', { f1, f2, f3 })

  // 返回登录链接可用
  await page.locator('a.guide-btn[href="/login"]').click()
  await page.waitForURL('**/login')
  record(new URL(page.url()).pathname === '/login', '“返回登录”按钮可返回登录页')
  record(errors.length === 0, '公开页桌面控制台无错误', errors)
  await ctx.close()
}

// ---------------------------------------------------------------------------
// 3) 移动端 390 × 844（浅色）：login / register / forgot
// ---------------------------------------------------------------------------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  const errors = collectErrors(page)
  for (const [path, name] of [['/login', 'login'], ['/register', 'register'], ['/forgot-password', 'forgot']]) {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(500)
    await page.screenshot({ path: resolve(OUT, `after-${name}-390-light.png`), fullPage: true })
    const info = await page.evaluate(() => ({
      overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      bodyWidth: document.body.scrollWidth,
    }))
    record(info.overflowX === 0, `移动端 390px ${path} 无横向溢出`, info)
  }
  const loginMobile = await page.evaluate(() => ({
    cols: getComputedStyle(document.querySelector('.account-grid') || document.body).gridTemplateColumns,
    accounts: Array.from(document.querySelectorAll('.account')).slice(0, 2).map((el) => ({ y: +el.getBoundingClientRect().y.toFixed(1), w: +el.getBoundingClientRect().width.toFixed(1) })),
  }))
  // 当前页面在 /forgot-password，重新回 /login 量演示卡片堆叠
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  const stack = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('.account')).slice(0, 2).map((el) => ({ y: +el.getBoundingClientRect().y.toFixed(1), w: +el.getBoundingClientRect().width.toFixed(1) }))
    return { cards, sameRow: cards.length === 2 ? Math.abs(cards[0].y - cards[1].y) < 2 : null }
  })
  results.loginMobile = stack
  record(stack.sameRow === false, '390px 登录页演示账号卡片单列堆叠', stack)
  record(errors.length === 0, '移动端公开页控制台无错误', errors)
  await ctx.close()
}

// ---------------------------------------------------------------------------
// 4) 深色主题下 /login、/register、/forgot-password（1440）
// ---------------------------------------------------------------------------
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'zh-CN' })
  await ctx.addInitScript(() => { window.localStorage.setItem('hc.theme', 'dark') })
  const page = await ctx.newPage()
  const errors = collectErrors(page)
  for (const [path, name] of [['/login', 'login'], ['/register', 'register'], ['/forgot-password', 'forgot']]) {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(500)
    await page.screenshot({ path: resolve(OUT, `after-${name}-1440-dark.png`), fullPage: true })
    const dark = await page.evaluate(() => ({
      isDark: document.documentElement.classList.contains('dark'),
      bg: getComputedStyle(document.body).backgroundColor,
      overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    }))
    record(dark.isDark && dark.overflowX === 0, `深色主题 ${path} 生效且无横向溢出`, dark)
  }
  record(errors.length === 0, '深色公开页控制台无错误', errors)
  await ctx.close()
}

// ---------------------------------------------------------------------------
// 5) 登录提交流程保持（点击演示账号卡片 → 登录 → 进入角色首页）
// ---------------------------------------------------------------------------
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  const errors = collectErrors(page)
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  await page.locator('.account', { hasText: 'student_a' }).first().click()
  const filled = await page.evaluate(() => ({
    login: document.querySelector('input[autocomplete="username"]')?.value,
    password: document.querySelector('input[autocomplete="current-password"]')?.value ? 'filled' : '',
  }))
  await page.locator('.login-submit').click()
  await page.waitForURL((u) => u.pathname !== '/login', { timeout: 15000 })
  await page.waitForLoadState('networkidle')
  const landed = new URL(page.url()).pathname
  record(filled.login === 'student_a' && filled.password === 'filled' && landed === '/student', '登录页表单与演示账号填入/提交逻辑保持正常', { filled, landed })
  record(errors.length === 0, '登录提交过程控制台无错误', errors)
  await ctx.close()
}

writeFileSync(resolve(OUT, 'results.json'), JSON.stringify({ checks, data: results }, null, 2), 'utf-8')
await browser.close()
const failed = checks.filter((c) => !c.ok)
console.log(`\nSUMMARY total=${checks.length} pass=${checks.length - failed.length} fail=${failed.length}`)
process.exit(failed.length ? 1 : 0)
