/**
 * FitInsight 登录页 UI/UX 视觉与交互验收。
 * 运行：node tests/e2e/login_redesign_verify.mjs
 * 依赖：frontend 5173（当前源码）+ 后端 18080（演示账号、真实 student_a 登录/退出）。
 * 截图与结果写入：docs/evidence/login-redesign-20261230
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.HC_FRONTEND || 'http://127.0.0.1:5173'
const EDGE = process.env.HC_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs/evidence/login-redesign-20261230')
const DEMO_STUDENT = { login: 'student_a', password: 'Demo@1234' }

fs.mkdirSync(OUT, { recursive: true })
const results = []
const screenshots = []
const pageErrors = []
const consoleErrors = []
const badResponses = []
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function check(name, ok, detail = '') {
  const pass = Boolean(ok)
  results.push({ name, ok: pass, detail })
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? '：' + detail : ''}`)
}

async function shot(page, name, options = {}) {
  await page.mouse.move(4, 4)
  await sleep(120)
  const file = path.join(OUT, `${name}.png`)
  await page.screenshot({ path: file, fullPage: Boolean(options.fullPage) })
  screenshots.push(path.basename(file))
  return file
}

function attachDiagnostics(page) {
  page.on('pageerror', (error) => pageErrors.push(String(error?.message || error)))
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  page.on('response', (response) => {
    if (response.status() >= 400) {
      badResponses.push({ status: response.status(), url: response.url() })
    }
  })
}

async function openLogin(context) {
  const page = await context.newPage()
  attachDiagnostics(page)
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
  await page.locator('.account').first().waitFor({ state: 'visible', timeout: 20000 })
  await page.evaluate(() => document.fonts?.ready)
  await sleep(150)
  return page
}

async function metrics(page) {
  return page.evaluate(() => {
    const rect = (selector) => {
      const el = document.querySelector(selector)
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom), right: Math.round(r.right) }
    }
    const style = (selector, property) => {
      const el = document.querySelector(selector)
      return el ? getComputedStyle(el)[property] : null
    }
    const card = document.querySelector('.auth-shell__card')
    const panel = document.querySelector('.auth-shell__panel')
    const story = document.querySelector('.auth-shell__story')
    const button = document.querySelector('.login-submit')
    const demo = document.querySelector('.demo-accounts')
    const lastCard = document.querySelector('.account:last-child')
    const forgot = document.querySelector('a[href="/forgot-password"]')
    const cardRect = card?.getBoundingClientRect()
    const buttonRect = button?.getBoundingClientRect()
    const demoRect = demo?.getBoundingClientRect()
    const lastCardRect = lastCard?.getBoundingClientRect()
    return {
      viewport: { w: window.innerWidth, h: window.innerHeight },
      doc: {
        scrollH: document.documentElement.scrollHeight,
        clientH: document.documentElement.clientHeight,
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      },
      panel: { scrollH: panel?.scrollHeight, clientH: panel?.clientHeight, rect: rect('.auth-shell__panel') },
      story: { scrollH: story?.scrollHeight, clientH: story?.clientHeight, rect: rect('.auth-shell__story') },
      shell: { rect: rect('.auth-shell'), bg: style('.auth-shell', 'backgroundImage') },
      storyStyle: {
        borderRightWidth: style('.auth-shell__story', 'borderRightWidth'),
        backgroundColor: style('.auth-shell__story', 'backgroundColor'),
        display: style('.auth-shell__story', 'display'),
      },
      panelStyle: { backgroundColor: style('.auth-shell__panel', 'backgroundColor') },
      card: {
        rect: rect('.auth-shell__card'),
        radius: style('.auth-shell__card', 'borderRadius'),
        borderColor: style('.auth-shell__card', 'borderTopColor'),
        borderWidth: style('.auth-shell__card', 'borderTopWidth'),
        shadow: style('.auth-shell__card', 'boxShadow'),
        background: style('.auth-shell__card', 'backgroundColor'),
        padding: style('.auth-shell__card', 'padding'),
      },
      logo: rect('.auth-shell__top .brand'),
      topBadge: Boolean(document.querySelector('.auth-shell__top .demo-badge')),
      badgeInCard: Boolean(document.querySelector('.login-card__head .demo-badge')),
      featureCount: document.querySelectorAll('.login-points__item').length,
      featureIconCount: document.querySelectorAll('.login-points__icon svg').length,
      decor: {
        gridOpacity: style('.login-decor__grid', 'opacity'),
        pulseOpacity: style('.login-decor__pulse', 'opacity'),
        display: style('.login-decor', 'display'),
        gridPresent: Boolean(document.querySelector('.login-decor__grid')),
        pulsePresent: Boolean(document.querySelector('.login-decor__pulse')),
      },
      typography: {
        eyebrowFontSize: style('.auth-shell__eyebrow', 'fontSize'),
        eyebrowColor: style('.auth-shell__eyebrow', 'color'),
        h1FontSize: style('.auth-shell__intro h1', 'fontSize'),
        h1LetterSpacing: style('.auth-shell__intro h1', 'letterSpacing'),
        h1Color: style('.auth-shell__intro h1', 'color'),
        leadFontSize: style('.auth-shell__lead', 'fontSize'),
        h2FontSize: style('.login-card__head h2', 'fontSize'),
      },
      button: {
        rect: rect('.login-submit'),
        h: buttonRect ? Math.round(buttonRect.height) : null,
        bottom: buttonRect ? Math.round(buttonRect.bottom) : null,
        visibleInViewport: buttonRect ? buttonRect.bottom <= window.innerHeight : false,
        bg: style('.login-submit', 'backgroundColor'),
        color: style('.login-submit', 'color'),
      },
      demo: {
        rect: rect('.demo-accounts'),
        bottom: demoRect ? Math.round(demoRect.bottom) : null,
        visibleInViewport: demoRect ? demoRect.bottom <= window.innerHeight : false,
        lastCardBottom: lastCardRect ? Math.round(lastCardRect.bottom) : null,
      },
      cardVisible: cardRect ? cardRect.top >= 0 && cardRect.bottom <= window.innerHeight : false,
      inputWrappers: Array.from(document.querySelectorAll('.el-input__wrapper')).map((el) => Math.round(el.getBoundingClientRect().height)),
      inputValues: {
        login: document.querySelector('input[autocomplete="username"]')?.value ?? null,
        password: document.querySelector('input[autocomplete="current-password"]')?.value ?? null,
        passwordType: document.querySelector('input[autocomplete="current-password"]')?.getAttribute('type') ?? null,
      },
      forgot: {
        rect: forgot ? (() => { const r = forgot.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) } })() : null,
        buttonRight: buttonRect ? Math.round(buttonRect.right) : null,
        text: forgot?.textContent?.trim() ?? null,
        fontSize: forgot ? getComputedStyle(forgot).fontSize : null,
      },
      hint: {
        text: document.querySelector('.demo-accounts__hint')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
        height: (() => { const el = document.querySelector('.demo-accounts__hint'); return el ? Math.round(el.getBoundingClientRect().height) : null })(),
      },
      accountCards: Array.from(document.querySelectorAll('.account')).map((card) => {
        const note = card.querySelector('.account__note')
        return {
          role: card.querySelector('.account__role')?.textContent?.trim(),
          name: card.querySelector('.account__name')?.textContent?.trim(),
          login: card.querySelector('.account__login')?.textContent?.trim(),
          note: note?.textContent?.trim(),
          noteTitle: note?.getAttribute('title'),
          filled: card.classList.contains('account--filled'),
          pressed: card.getAttribute('aria-pressed'),
          height: Math.round(card.getBoundingClientRect().height),
          filledDisplay: card.querySelector('.account__filled') ? getComputedStyle(card.querySelector('.account__filled')).display : null,
        }
      }),
      gridColumns: style('.account-grid', 'gridTemplateColumns'),
      bodyHasLoginClass: document.body.classList.contains('auth-login-page'),
      htmlClass: document.documentElement.className,
    }
  })
}

function parseColor(value) {
  if (!value) return null
  const text = String(value).trim()
  if (text.startsWith('#')) {
    const hex = text.slice(1)
    const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16))
  }
  const match = text.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null
}

function luminance(rgb) {
  const [r, g, b] = rgb.map((value) => {
    const s = value / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrastRatio(fg, bg) {
  const a = luminance(fg)
  const b = luminance(bg)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

async function contrastAudit(page, m) {
  const data = await page.evaluate(() => {
    const pick = (selector) => {
      const el = document.querySelector(selector)
      if (!el) return null
      const s = getComputedStyle(el)
      return { color: s.color, background: s.backgroundColor }
    }
    const input = document.querySelector('input[autocomplete="username"]')
    return {
      cardBg: getComputedStyle(document.querySelector('.auth-shell__card')).backgroundColor,
      guide: pick('.login-card__guide'),
      hint: pick('.demo-accounts__hint'),
      aux: pick('.login-aux'),
      divider: pick('.login-divider'),
      accountNote: pick('.account__note'),
      accountLogin: pick('.account__login'),
      forgot: pick('.login-field__forgot'),
      role: pick('.account__role'),
      placeholder: input ? getComputedStyle(input, '::placeholder').color : null,
      inputBg: getComputedStyle(document.querySelector('.el-input__wrapper')).backgroundColor,
      accountBg: getComputedStyle(document.querySelector('.account')).backgroundColor,
      eyebrow: pick('.auth-shell__eyebrow'),
      lead: pick('.auth-shell__lead'),
      pointDesc: pick('.login-points__desc'),
    }
  })
  const start = parseColor('#F4F6F5')
  const end = parseColor('#EEF2F0')
  const ratios = []
  const push = (name, fg, bg) => {
    const a = parseColor(fg)
    const b = parseColor(bg)
    if (a && b) ratios.push({ name, ratio: Number(contrastRatio(a, b).toFixed(2)), fg, bg })
  }
  push('guide', data.guide?.color, data.cardBg)
  push('hint', data.hint?.color, data.cardBg)
  push('aux', data.aux?.color, data.cardBg)
  push('divider', data.divider?.color, data.cardBg)
  push('accountNote', data.accountNote?.color, data.accountBg)
  push('accountLogin', data.accountLogin?.color, data.accountBg)
  push('forgot', data.forgot?.color, data.cardBg)
  push('role', data.role?.color, data.role?.background)
  push('placeholder', data.placeholder, data.inputBg)
  for (const [name, pick] of [['eyebrow', data.eyebrow], ['lead', data.lead], ['pointDesc', data.pointDesc]]) {
    if (pick?.color) {
      ratios.push({ name: name + 'OnStart', ratio: Number(contrastRatio(parseColor(pick.color), start).toFixed(2)), fg: pick.color, bg: '#F4F6F5' })
      ratios.push({ name: name + 'OnEnd', ratio: Number(contrastRatio(parseColor(pick.color), end).toFixed(2)), fg: pick.color, bg: '#EEF2F0' })
    }
  }
  return ratios
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--no-sandbox'] })

// ---------------------------------------------------------------- 1366×768 浅色：布局与交互
{
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, colorScheme: 'light' })
  const page = await openLogin(context)
  const m = await metrics(page)

  check('1366×768 无页面级滚动，登录按钮与演示账号区完整可见', m.doc.scrollH <= m.doc.clientH + 1 && m.button.visibleInViewport && m.demo.visibleInViewport && m.cardVisible, JSON.stringify({ doc: m.doc, button: m.button.rect, demo: m.demo.rect, card: m.card.rect }))
  check('1366×768 左右分栏 55% / 45%', m.story.rect && m.panel.rect && Math.abs(m.story.rect.w / m.viewport.w - 0.55) < 0.01 && Math.abs(m.panel.rect.w / m.viewport.w - 0.45) < 0.01, JSON.stringify({ story: m.story.rect, panel: m.panel.rect }))
  check('整体为 #F4F6F5 → #EEF2F0 浅灰绿渐变且无死板竖分割线', /rgb\(244, 246, 245\).*rgb\(238, 242, 240\)/.test(m.shell.bg || '') && m.storyStyle.borderRightWidth === '0px' && m.storyStyle.backgroundColor === 'rgba(0, 0, 0, 0)' && m.panelStyle.backgroundColor === 'rgba(0, 0, 0, 0)', JSON.stringify({ bg: m.shell.bg, story: m.storyStyle, panel: m.panelStyle }))
  check('登录卡片 20px 圆角、细边框与弥散阴影', m.card.radius === '20px' && m.card.borderColor === 'rgba(15, 23, 42, 0.08)' && m.card.borderWidth === '1px' && m.card.shadow !== 'none', JSON.stringify({ radius: m.card.radius, border: m.card.borderColor, shadow: m.card.shadow }))
  check('品牌 Logo 在左上角，演示规则徽章位于登录卡片顶部而不在品牌顶栏', m.logo && m.logo.x <= 80 && m.logo.y <= 80 && m.badgeInCard && !m.topBadge, JSON.stringify({ logo: m.logo, badgeInCard: m.badgeInCard, topBadge: m.topBadge }))
  check('左侧 3 条核心卖点均带图标', m.featureCount === 3 && m.featureIconCount === 3, JSON.stringify({ featureCount: m.featureCount, featureIconCount: m.featureIconCount }))
  check('左侧装饰层透明度在 4%–8% 区间且已渲染', m.decor.gridPresent && m.decor.pulsePresent && Number(m.decor.gridOpacity) >= 0.04 && Number(m.decor.gridOpacity) <= 0.08 && Number(m.decor.pulseOpacity) >= 0.04 && Number(m.decor.pulseOpacity) <= 0.08, JSON.stringify(m.decor))
  check('主标题放大并增加字距，面包屑保持小字号', parseFloat(m.typography.h1FontSize) >= 48 && parseFloat(m.typography.h1LetterSpacing) > 0.2 && parseFloat(m.typography.eyebrowFontSize) <= 12, JSON.stringify(m.typography))
  check('账号/密码输入框高度统一为 46px', m.inputWrappers.length === 2 && m.inputWrappers.every((height) => height === 46), JSON.stringify(m.inputWrappers))

  // 对比度审计
  const ratios = await contrastAudit(page, m)
  const minRatio = Math.min(...ratios.map((item) => item.ratio))
  check('辅助说明、权限标签与占位符文字对比度均不低于 WCAG AA 4.5:1', minRatio >= 4.5, JSON.stringify(ratios))

  await shot(page, 'login-1366x768-light')

  // 焦点态
  await page.locator('input[autocomplete="username"]').focus()
  await sleep(220)
  const focusStyle = await page.evaluate(() => {
    const input = document.querySelector('input[autocomplete="username"]')
    const wrapper = input?.closest('.el-input__wrapper')
    const prefix = wrapper?.querySelector('.el-input__prefix')
    return {
      wrapperClass: wrapper?.className,
      shadow: wrapper ? getComputedStyle(wrapper).boxShadow : null,
      prefixColor: prefix ? getComputedStyle(prefix).color : null,
    }
  })
  check('输入框聚焦显示深绿描边 + 4px 柔和外发光，图标同步变绿', /rgb\(14, 92, 79\)/.test(focusStyle.shadow || '') && /0px 0px 0px 4px/.test(focusStyle.shadow || '') && focusStyle.prefixColor === 'rgb(14, 92, 79)', JSON.stringify(focusStyle))

  // 密码显隐
  const toggle = page.locator('.password-toggle')
  const beforeToggle = await page.locator('input[autocomplete="current-password"]').getAttribute('type')
  const toggleVisible = await toggle.isVisible()
  await toggle.click()
  const afterShow = { type: await page.locator('input[autocomplete="current-password"]').getAttribute('type'), label: await toggle.getAttribute('aria-label'), pressed: await toggle.getAttribute('aria-pressed') }
  await toggle.click()
  const afterHide = { type: await page.locator('input[autocomplete="current-password"]').getAttribute('type'), label: await toggle.getAttribute('aria-label') }
  check('密码框显示/隐藏图标可见且可切换输入类型与 aria 状态', toggleVisible && beforeToggle === 'password' && afterShow.type === 'text' && afterShow.label === '隐藏密码' && afterShow.pressed === 'true' && afterHide.type === 'password' && afterHide.label === '显示密码', JSON.stringify({ toggleVisible, beforeToggle, afterShow, afterHide }))

  // 忘记密码对齐
  const alignDelta = m.forgot.rect && m.forgot.buttonRight != null ? Math.abs(m.forgot.rect.right - m.forgot.buttonRight) : null
  check('「忘记密码？」右边缘与登录按钮右边缘对齐', alignDelta != null && alignDelta <= 1.5 && m.forgot.text === '忘记密码？', JSON.stringify({ forgot: m.forgot.rect, buttonRight: m.forgot.buttonRight, alignDelta, text: m.forgot.text }))

  // 按钮 hover / active
  const button = page.locator('.login-submit')
  const baseButton = await button.evaluate((el) => { const s = getComputedStyle(el); return { transform: s.transform, shadow: s.boxShadow, bg: s.backgroundColor } })
  await button.hover()
  await sleep(220)
  const hoverButton = await button.evaluate((el) => { const s = getComputedStyle(el); return { transform: s.transform, shadow: s.boxShadow, bg: s.backgroundColor } })
  check('登录按钮悬停微抬升并改变阴影/底色', /matrix\(1, 0, 0, 1, 0, -1\)/.test(hoverButton.transform) && hoverButton.shadow !== 'none' && hoverButton.bg !== baseButton.bg, JSON.stringify({ baseButton, hoverButton }))
  const box = await button.boundingBox()
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await sleep(230)
    const activeButton = await button.evaluate((el) => { const s = getComputedStyle(el); return { transform: s.transform, shadow: s.boxShadow } })
    await page.mouse.move(8, 8)
    await page.mouse.up()
    await sleep(220)
    check('登录按钮按压有缩放反馈', /matrix\(0\.99/.test(activeButton.transform), JSON.stringify(activeButton))
  } else {
    check('登录按钮按压有缩放反馈', false, 'button box unavailable')
  }

  // 演示账号结构与「已填入」反馈
  const stripped = (note) => {
    const value = String(note || '').trim()
    const match = value.match(/^[^：:]{1,20}[：:]\s*(.+)$/)
    return match ? match[1].trim() : value
  }
  const cardsValid = m.accountCards.length === 6 && m.gridColumns.split(' ').length === 2 && m.accountCards.every((card) => card.role && card.name && card.login && card.note && card.noteTitle && card.note === stripped(card.noteTitle) && card.height <= 72)
  check('演示账号为 2 列 6 卡紧凑网格，仅含角色/姓名/账号/一句话权限', cardsValid, JSON.stringify({ columns: m.gridColumns, cards: m.accountCards }))
  check('演示区底部一行小字包含默认密码 Demo@1234 与虚构数据声明', /Demo@1234/.test(m.hint.text || '') && /虚构数据/.test(m.hint.text || '') && (m.hint.height ?? 99) <= 24, JSON.stringify(m.hint))

  await page.locator('.account').first().click()
  await sleep(180)
  const filled = await metrics(page)
  const firstCard = filled.accountCards[0]
  const filledIndicator = await page.locator('.account__filled').first()
  check('点击演示账号卡片填入账号/密码并显示「已填入」反馈', filled.inputValues.login === firstCard.login && filled.inputValues.password === 'Demo@1234' && firstCard.filled && firstCard.pressed === 'true' && firstCard.filledDisplay === 'flex' && (await filledIndicator.isVisible()) && (await filledIndicator.textContent())?.includes('已填入'), JSON.stringify({ inputValues: filled.inputValues, firstCard }))
  await shot(page, 'login-1366x768-light-filled')
  await page.locator('input[autocomplete="username"]').fill('manual_user')
  await sleep(120)
  const cleared = await page.evaluate(() => {
    const card = document.querySelector('.account')
    return { filled: card?.classList.contains('account--filled'), pressed: card?.getAttribute('aria-pressed'), display: card ? getComputedStyle(card.querySelector('.account__filled')).display : null }
  })
  check('手动修改账号后「已填入」反馈清除', cleared.filled === false && cleared.pressed === 'false' && cleared.display === 'none', JSON.stringify(cleared))

  // 忘记密码链接真实跳转（说明链接位于密码 label 内仍可点击）
  await page.locator('a[href="/forgot-password"]').click()
  await page.waitForURL('**/forgot-password', { timeout: 10000 })
  check('点击「忘记密码？」跳转到 /forgot-password', new URL(page.url()).pathname === '/forgot-password', page.url())
  await context.close()
}

// ---------------------------------------------------------------- 1920×1080 浅色
{
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, colorScheme: 'light' })
  const page = await openLogin(context)
  const m = await metrics(page)
  check('1920×1080 无页面级滚动，登录按钮与演示账号区完整可见', m.doc.scrollH <= m.doc.clientH + 1 && m.button.visibleInViewport && m.demo.visibleInViewport && m.cardVisible, JSON.stringify({ doc: m.doc, button: m.button.rect, demo: m.demo.rect }))
  check('1920×1080 左右分栏 55% / 45% 且卡片圆角 20px', m.story.rect && m.panel.rect && Math.abs(m.story.rect.w / m.viewport.w - 0.55) < 0.01 && Math.abs(m.panel.rect.w / m.viewport.w - 0.45) < 0.01 && m.card.radius === '20px', JSON.stringify({ story: m.story.rect, panel: m.panel.rect, card: m.card.rect }))
  await shot(page, 'login-1920x1080-light')
  await context.close()
}

// ---------------------------------------------------------------- 暗色主题
{
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, colorScheme: 'dark' })
  const page = await openLogin(context)
  const m = await metrics(page)
  const style = await page.evaluate(() => {
    const s = (selector, property) => { const el = document.querySelector(selector); return el ? getComputedStyle(el)[property] : null }
    return {
      cardBg: s('.auth-shell__card', 'backgroundColor'),
      cardShadow: s('.auth-shell__card', 'boxShadow'),
      guideColor: s('.login-card__guide', 'color'),
      buttonBg: s('.login-submit', 'backgroundColor'),
      buttonColor: s('.login-submit', 'color'),
      accountBg: s('.account', 'backgroundColor'),
      inputBg: s('.el-input__wrapper', 'backgroundColor'),
    }
  })
  check('暗色主题登录页使用暗色渐变、卡片与文字（不发白）', m.htmlClass.includes('dark') && /rgb\(15, 18, 17\).*rgb\(28, 33, 31\)/.test(m.shell.bg || '') && /rgb\(22, 26, 25\)/.test(style.cardBg || '') && style.cardShadow !== 'none' && style.guideColor !== 'rgb(92, 99, 96)', JSON.stringify({ htmlClass: m.htmlClass, bg: m.shell.bg, ...style }))
  check('暗色主题下 1366×768 无页面级滚动且按钮/演示区完整可见', m.doc.scrollH <= m.doc.clientH + 1 && m.button.visibleInViewport && m.demo.visibleInViewport, JSON.stringify({ doc: m.doc, button: m.button.rect, demo: m.demo.rect }))
  await shot(page, 'login-1366x768-dark')
  await context.close()
}

// ---------------------------------------------------------------- 移动端 390×844
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' })
  const page = await openLogin(context)
  const m = await metrics(page)
  const mobile = await page.evaluate(() => {
    const s = (selector, property) => { const el = document.querySelector(selector); return el ? getComputedStyle(el)[property] : null }
    const card = document.querySelector('.auth-shell__card')?.getBoundingClientRect()
    const story = document.querySelector('.auth-shell__story')?.getBoundingClientRect()
    const panel = document.querySelector('.auth-shell__panel')?.getBoundingClientRect()
    return {
      card: card ? { x: Math.round(card.x), w: Math.round(card.width), radius: getComputedStyle(document.querySelector('.auth-shell__card')).borderRadius } : null,
      story: story ? { x: Math.round(story.x), w: Math.round(story.width), y: Math.round(story.y) } : null,
      panel: panel ? { x: Math.round(panel.x), w: Math.round(panel.width), y: Math.round(panel.y) } : null,
      lock: s('.login-decor', 'display'),
      logo: (() => { const r = document.querySelector('.auth-shell__top .brand')?.getBoundingClientRect(); return r ? { x: Math.round(r.x), y: Math.round(r.y) } : null })(),
      gridColumns: s('.account-grid', 'gridTemplateColumns'),
    }
  })
  check('390×844 单列堆叠、无横向溢出，Logo 仍在左上角且隐藏装饰层', m.doc.overflowX === 0 && mobile.story && mobile.panel && mobile.story.x === mobile.panel.x && mobile.story.w === 390 && mobile.panel.w === 390 && mobile.story.y === 0 && mobile.panel.y >= mobile.story.y && mobile.lock === 'none' && mobile.logo && mobile.logo.x <= 24 && mobile.logo.y <= 30, JSON.stringify({ overflowX: m.doc.overflowX, ...mobile }))
  check('390×844 登录卡片单列居中、16px 圆角，演示账号仍为 2 列', mobile.card && Math.abs(mobile.card.x - (390 - mobile.card.w) / 2) <= 1 && mobile.card.radius === '16px' && mobile.gridColumns.split(' ').length === 2, JSON.stringify(mobile))
  await shot(page, 'login-390x844-light', { fullPage: true })
  await context.close()
}

// ---------------------------------------------------------------- 公开认证页（注册/找回）不受登录 variant 影响
{
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  const page = await context.newPage()
  attachDiagnostics(page)
  for (const pathname of ['/register', '/forgot-password']) {
    await page.goto(`${BASE}${pathname}`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.auth-shell', { timeout: 15000 })
    const info = await page.evaluate(() => {
      const shell = document.querySelector('.auth-shell')
      const story = document.querySelector('.auth-shell__story')
      return {
        path: location.pathname,
        loginVariant: shell?.classList.contains('auth-shell--login') ?? null,
        storyDisplay: story ? getComputedStyle(story).display : null,
        storyBorderRight: story ? getComputedStyle(story).borderRightWidth : null,
        badgeInTop: Boolean(document.querySelector('.auth-shell__top .demo-badge')),
      }
    })
    check(`${pathname} 仍使用默认公开认证外壳（不套用登录专用样式）`, info.loginVariant === false && info.storyDisplay === 'flex' && info.storyBorderRight === '1px' && info.badgeInTop === true, JSON.stringify(info))
  }
  await context.close()
}

// ---------------------------------------------------------------- 真实登录 → 退出：已安全退出 Toast
{
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, colorScheme: 'light' })
  const page = await context.newPage()
  attachDiagnostics(page)
  try {
    await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
    await page.locator('input[autocomplete="username"]').fill(DEMO_STUDENT.login)
    await page.locator('input[autocomplete="current-password"]').fill(DEMO_STUDENT.password)
    await page.locator('.login-submit').click()
    await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 25000 })
    await page.locator('.topbar__account-trigger').waitFor({ state: 'visible', timeout: 20000 })
    // 等登录成功提示消失，保证随后抓到的是退出成功提示
    await page.locator('.el-message').first().waitFor({ state: 'detached', timeout: 8000 }).catch(() => {})
    await sleep(250)
    await page.locator('.topbar__account-trigger').click()
    await page.locator('.topbar__logout').click()
    await page.locator('.el-message-box').waitFor({ state: 'visible', timeout: 5000 })
    await page.locator('.el-message-box__btns button').filter({ hasText: '退出登录' }).last().click()
    await page.waitForURL('**/login', { timeout: 20000 })
    await page.locator('.el-message').first().waitFor({ state: 'visible', timeout: 5000 })
    await sleep(420)
    const toast = await page.evaluate(() => {
      const message = document.querySelector('.el-message')
      const content = message?.querySelector('.el-message__content')
      const rect = message?.getBoundingClientRect()
      const s = message ? getComputedStyle(message) : null
      const logo = document.querySelector('.auth-shell__top .brand')?.getBoundingClientRect()
      return {
        text: content?.textContent?.trim(),
        rect: rect ? { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height), centerX: Math.round(rect.x + rect.width / 2), top: Math.round(rect.top) } : null,
        viewportCenterX: Math.round(window.innerWidth / 2),
        borderRadius: s?.borderRadius,
        boxShadow: s?.boxShadow,
        background: s?.backgroundColor,
        bodyHasLoginClass: document.body.classList.contains('auth-login-page'),
        logo: logo ? { x: Math.round(logo.x), y: Math.round(logo.y) } : null,
        path: location.pathname,
      }
    })
    check('真实 student_a 登录/退出成功，登录页出现「已安全退出」Toast', toast.text === '已安全退出' && toast.path === '/login' && toast.bodyHasLoginClass, JSON.stringify(toast))
    check('「已安全退出」Toast 顶部居中偏上、轻量圆角并带柔和阴影', toast.rect && Math.abs(toast.rect.centerX - toast.viewportCenterX) <= 2 && toast.rect.top >= 8 && toast.rect.top <= 32 && toast.borderRadius === '999px' && toast.boxShadow !== 'none' && toast.background === 'rgb(255, 255, 255)', JSON.stringify(toast))
    check('退出 Toast 与左上角 Logo 分离（Logo 仍位于左上角）', toast.logo && toast.logo.x <= 80 && toast.logo.y <= 80 && toast.rect && Math.abs(toast.rect.centerX - toast.logo.x) > 200, JSON.stringify({ toast: toast.rect, logo: toast.logo }))
    await shot(page, 'login-logout-toast-1366x768')
    const start = Date.now()
    await page.locator('.el-message').first().waitFor({ state: 'detached', timeout: 8000 }).catch(() => {})
    const dismissedAfter = Date.now() - start
    check('「已安全退出」Toast 自动消失', dismissedAfter <= 6000, `dismissedAfter=${dismissedAfter}ms`)
  } catch (error) {
    check('真实 student_a 退出后的「已安全退出」Toast 验证流程', false, String(error?.message || error))
  }
  await context.close()
}

await browser.close()

// ---------------------------------------------------------------- 诊断与结果汇总
const unexpectedConsole = consoleErrors.filter((text) => !/401|Unauthorized/.test(text))
const expectedAuthProbes = consoleErrors.filter((text) => /401|Unauthorized/.test(text))
const unexpectedBadResponses = badResponses.filter((item) => !(item.status === 401 && /\/api\/v1\/me(?:\?|$)/.test(item.url)))
check('全程无页面脚本异常（pageerror）', pageErrors.length === 0, JSON.stringify(pageErrors))
check('非预期控制台错误为 0（登录页未登录探测的 401 除外）', unexpectedConsole.length === 0, JSON.stringify({ unexpectedConsole, expected401Count: expectedAuthProbes.length }))
check('无非预期 4xx/5xx 响应（未登录 /api/v1/me 401 除外）', unexpectedBadResponses.length === 0, JSON.stringify({ unexpectedBadResponses, badResponses }))

const failed = results.filter((item) => !item.ok)
const summary = {
  generatedAt: new Date().toISOString(),
  frontend: BASE,
  edge: EDGE,
  total: results.length,
  passed: results.length - failed.length,
  failed: failed.length,
  screenshots,
  pageErrors,
  consoleErrors: { expected401: expectedAuthProbes, unexpected: unexpectedConsole },
  responses: { expected401: badResponses.filter((item) => item.status === 401), bad: badResponses },
  checks: results,
}
fs.writeFileSync(path.join(OUT, 'login-verify-results.json'), JSON.stringify(summary, null, 2), 'utf8')
console.log('\n===== 汇总 =====')
console.log(JSON.stringify({ total: summary.total, passed: summary.passed, failed: summary.failed, screenshots: summary.screenshots, pageErrors: summary.pageErrors.length, unexpectedConsole: unexpectedConsole.length, unexpectedBadResponses: unexpectedBadResponses.length }, null, 2))
if (failed.length > 0) {
  console.log('失败项：', failed.map((item) => item.name))
  process.exitCode = 1
}
