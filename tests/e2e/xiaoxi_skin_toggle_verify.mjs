/**
 * UI-ASSIST-SKIN-01 小析默认/卡通皮肤切换浏览器核验。
 * 运行：node tests/e2e/xiaoxi_skin_toggle_verify.mjs
 * 依赖：frontend 5173（当前源码）+ 后端 18080（真实登录 student_a）。
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.HC_FRONTEND || 'http://127.0.0.1:5173'
const EDGE = process.env.HC_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs/evidence/xiaoxi-skin-20261230')
fs.mkdirSync(OUT, { recursive: true })
const SKIN_KEY = 'xiaoxi.ui.skin.v1'
/**
 * 本轮验证时 18080 运行 JAR 尚未包含并行会话新增的 GET /ext/assistant/status
 * （真实请求返回 404，AppLayout 会据此隐藏小析）。皮肤切换验证只对该可用性接口使用夹具，
 * 登录、聊天与其他接口仍走真实 5173/18080。后端具备该接口后应移除夹具并复验。
 */
const ASSISTANT_STATUS_FIXTURE = { enabled: true, aiEnabled: true }

const results = []
const globalErrors = { pageErrors: [], consoleErrors: [], failedResponses: [] }
const screenshots = []
function check(name, ok, detail = '') {
  const pass = Boolean(ok)
  results.push({ name, ok: pass, detail })
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? '：' + detail : ''}`)
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--no-sandbox'] })

async function shot(page, name) {
  const file = path.join(OUT, `${name}.png`)
  await page.screenshot({ path: file, fullPage: false })
  screenshots.push(path.basename(file))
  return file
}

async function loginStudent(page) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
  await page.locator('input[autocomplete="username"]').fill('student_a')
  await page.locator('input[autocomplete="current-password"]').fill('Demo@1234')
  await Promise.all([
    page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20000 }),
    page.locator('.login-submit').click(),
  ])
  await page.goto(`${BASE}/student`, { waitUntil: 'domcontentloaded' })
  await page.locator('.xiaoxi-fab').waitFor({ state: 'visible', timeout: 20000 })
}

async function showGreeting(page) {
  if (!(await page.locator('.xiaoxi-greeting').isVisible().catch(() => false))) {
    await page.locator('.xiaoxi-fab').hover()
    await page.locator('.xiaoxi-greeting').waitFor({ state: 'visible', timeout: 4000 }).catch(() => {})
  }
  if (await page.locator('.xiaoxi-greeting').isVisible().catch(() => false)) {
    await page.locator('.xiaoxi-greeting').hover({ timeout: 3000 }).catch(() => {})
  }
  return page.locator('.xiaoxi-greeting').isVisible().catch(() => false)
}

async function openPanel(page) {
  await page.mouse.move(8, 8)
  await page.locator('.xiaoxi-fab').click()
  await page.waitForSelector('#xiaoxi-panel', { state: 'visible', timeout: 10000 })
}

async function overflow(page) {
  return page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth))
}

async function panelMetrics(page) {
  return page.evaluate(() => {
    const rect = (el) => {
      if (!el) return null
      const b = el.getBoundingClientRect()
      return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }
    }
    const radius = (sel) => {
      const el = document.querySelector(sel)
      return el ? getComputedStyle(el).borderRadius : null
    }
    const anim = (sel) => {
      const el = document.querySelector(sel)
      return el ? getComputedStyle(el).animationName : null
    }
    const panel = document.querySelector('#xiaoxi-panel')
    const assistantBubble = document.querySelector('.xiaoxi-chat__message--assistant .xiaoxi-chat__bubble')
    const userBubble = document.querySelector('.xiaoxi-chat__message--user .xiaoxi-chat__bubble')
    return {
      panel: rect(panel),
      dock: rect(document.querySelector('.xiaoxi-chat--docked')),
      brand: rect(document.querySelector('.xiaoxi-brand__mascot')),
      chatAvatar: rect(document.querySelector('.xiaoxi-chat__avatar')),
      fab: rect(document.querySelector('.xiaoxi-fab')),
      viewport: { w: window.innerWidth, h: window.innerHeight },
      radii: {
        brand: radius('.xiaoxi-brand__mascot'),
        pokeAvatar: radius('.xiaoxi-poke-bubble__avatar'),
        chatAvatar: radius('.xiaoxi-chat__avatar'),
        chatBubble: radius('.xiaoxi-chat__bubble'),
        quick: radius('.xiaoxi-quick__item'),
        chatQuick: radius('.xiaoxi-chat__quick-item'),
        fabMascot: radius('.xiaoxi-fab__mascot'),
        welcomeGreeting: radius('.xiaoxi-welcome__greeting'),
      },
      bubbleCorners: {
        assistantTopLeft: assistantBubble ? getComputedStyle(assistantBubble).borderTopLeftRadius : null,
        userTopRight: userBubble ? getComputedStyle(userBubble).borderTopRightRadius : null,
      },
      animationName: anim('.xiaoxi-brand__mascot .xiaoxi-mascot'),
    }
  })
}

async function greetingMetrics(page) {
  return page.evaluate(() => {
    const el = document.querySelector('.xiaoxi-greeting')
    const avatar = document.querySelector('.xiaoxi-greeting__avatar')
    const probe = document.createElement('div')
    probe.style.border = '1px solid var(--color-border-light)'
    document.body.appendChild(probe)
    const expectedBorderColor = getComputedStyle(probe).borderTopColor
    probe.remove()
    return {
      exists: Boolean(el),
      radius: el ? getComputedStyle(el).borderRadius : null,
      avatarRadius: avatar ? getComputedStyle(avatar).borderRadius : null,
      avatarBorderColor: avatar ? getComputedStyle(avatar).borderTopColor : null,
      expectedBorderColor,
      animationName: (() => {
        const m = document.querySelector('.xiaoxi-greeting .xiaoxi-mascot')
        return m ? getComputedStyle(m).animationName : null
      })(),
    }
  })
}

async function sendQuickChatAndDraft(page) {
  await page.locator('.xiaoxi-chat__quick-item').first().click()
  await page.waitForSelector('.xiaoxi-chat__message--assistant', { timeout: 60000 })
  await page.waitForFunction(() => !document.querySelector('.xiaoxi-chat__loading'), null, { timeout: 60000 }).catch(() => {})
  const avatar = page.locator('.xiaoxi-chat__message--assistant .xiaoxi-chat__avatar').first()
  const state = {
    messageCount: await page.locator('.xiaoxi-chat__message').count(),
    hasGlyph: (await avatar.locator('svg.xiaoxi-mascot__glyph').count()) > 0,
    hasImg: (await avatar.locator('img.xiaoxi-mascot__img').count()) > 0,
  }
  await page.locator('.xiaoxi-chat__input').fill('保留的输入草稿')
  state.draft = await page.locator('.xiaoxi-chat__input').inputValue()
  return state
}

async function waitImagesLoaded(page) {
  await page
    .waitForFunction(
      () => {
        const imgs = Array.from(document.querySelectorAll('img.xiaoxi-mascot__img'))
        return imgs.length > 0 && imgs.every((img) => img.complete && img.naturalWidth > 0)
      },
      null,
      { timeout: 12000 },
    )
    .catch(() => {})
}

async function setDarkTheme(page) {
  await page.emulateMedia({ colorScheme: 'dark' })
  const ok = await page
    .waitForFunction(() => document.documentElement.classList.contains('dark'), null, { timeout: 4000 })
    .then(() => true)
    .catch(() => false)
  if (ok) return 'emulateMedia'
  await page.evaluate(() => window.localStorage.setItem('hc.theme', 'dark'))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.xiaoxi-fab').waitFor({ state: 'visible', timeout: 20000 })
  return 'localStorage+hc.theme reload'
}

async function runViewport({ width, height }) {
  const tag = `${width}x${height}`
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme: 'light',
    locale: 'zh-CN',
  })
  const page = await ctx.newPage()
  await page.route('**/api/v1/ext/assistant/status', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ASSISTANT_STATUS_FIXTURE) }),
  )
  const pngRequests = []
  const apiRequests = []
  const pageErrors = []
  const consoleErrors = []
  let checking = false

  page.on('pageerror', (error) => {
    pageErrors.push(error.message)
    globalErrors.pageErrors.push(`[${tag}] ${error.message}`)
  })
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const text = msg.text()
    consoleErrors.push(text)
    if (checking) globalErrors.consoleErrors.push(`[${tag}] ${text.slice(0, 300)}`)
  })
  page.on('request', (req) => {
    const url = req.url()
    if (url.includes('/static/assistant/')) pngRequests.push(url)
    if (url.includes('/api/v1/ext/assistant/')) apiRequests.push(url)
  })
  page.on('response', (res) => {
    if (checking && res.status() >= 400) {
      globalErrors.failedResponses.push(`[${tag}] ${res.status()} ${res.request().method()} ${res.url()}`)
    }
  })

  try {
    await loginStudent(page)
    checking = true
    await page.waitForSelector('.xiaoxi-fab')
    await page.waitForSelector('.xiaoxi-mascot')
    await sleep(150)

    // ---------- 默认档：问候态（胶囊 + 欢迎气泡） ----------
    const greetingVisible = await showGreeting(page)
    check(`${tag} 主动问候气泡可见`, greetingVisible)
    await sleep(150)
    const defaultGreeting = await greetingMetrics(page)
    check(`${tag} 默认档问候气泡圆角为 8px`, defaultGreeting.radius === '8px', String(defaultGreeting.radius))
    check(`${tag} 默认档问候头像容器圆角 8px 且边框弱化`, defaultGreeting.avatarRadius === '8px'
      && defaultGreeting.avatarBorderColor === defaultGreeting.expectedBorderColor, JSON.stringify(defaultGreeting))
    const greetingVisual = await page.evaluate(() => {
      const fab = document.querySelector('.xiaoxi-fab')
      const fabMascot = document.querySelector('.xiaoxi-fab__mascot')
      const greeting = document.querySelector('.xiaoxi-greeting')
      return {
        fabSkin: fab?.getAttribute('data-xiaoxi-skin'),
        fabClass: fab?.className,
        fabMascotRadius: fabMascot ? getComputedStyle(fabMascot).borderRadius : null,
        fabMascotBorderColor: fabMascot ? getComputedStyle(fabMascot).borderTopColor : null,
        greetingSkin: greeting?.getAttribute('data-xiaoxi-skin'),
        greetingClass: greeting?.className,
        hasFabGlyph: Boolean(fab?.querySelector('svg.xiaoxi-mascot__glyph')),
        hasGreetingGlyph: Boolean(greeting?.querySelector('.xiaoxi-greeting__avatar svg.xiaoxi-mascot__glyph')),
        imgCount: document.querySelectorAll('img.xiaoxi-mascot__img').length,
      }
    })
    check(`${tag} 默认档也统一展示 Q 版立绘（无 SVG 标识）`, greetingVisual.fabSkin === 'default'
      && greetingVisual.greetingSkin === 'default'
      && /xiaoxi-skin--default/.test(greetingVisual.fabClass || '')
      && /xiaoxi-skin--default/.test(greetingVisual.greetingClass || '')
      && greetingVisual.fabMascotRadius === '8px'
      && greetingVisual.fabMascotBorderColor === defaultGreeting.expectedBorderColor
      && !greetingVisual.hasFabGlyph && !greetingVisual.hasGreetingGlyph && greetingVisual.imgCount > 0, JSON.stringify(greetingVisual))
    check(`${tag} 默认档问候头像使用 Q 版 PNG`, pngRequests.some((u) => /xiaoxi-(idle|happy|remind|rest)/.test(u)), `requests=${pngRequests.join(',')}`)
    check(`${tag} 默认档无吉祥物浮动/弹跳动画`, defaultGreeting.animationName === 'none', String(defaultGreeting.animationName))
    check(`${tag} 默认档问候态页面横向溢出 0`, (await overflow(page)) === 0)
    await shot(page, `skin-default-greeting-light-${width}`)

    // ---------- 默认档：面板（标题 + 对话） ----------
    await openPanel(page)
    await page.waitForSelector('.xiaoxi-brand__mascot')
    await page.waitForSelector('.xiaoxi-chat__quick-item')
    const order = await page.locator('.xiaoxi-panel__actions .xiaoxi-icon-btn').evaluateAll((nodes) =>
      nodes.map((node) => ({
        cls: node.className,
        label: node.getAttribute('aria-label'),
        title: node.getAttribute('title'),
      })),
    )
    check(`${tag} 面板操作区顺序为 皮肤切换 → 刷新 → 关闭`, order.length === 3
      && order[0].cls.includes('xiaoxi-skin-toggle')
      && order[1].label === '刷新小析数据'
      && order[2].label === '关闭小析助手', JSON.stringify(order))
    const toggle = page.locator('.xiaoxi-skin-toggle')
    check(`${tag} 默认档切换按钮语义正确`, (await toggle.getAttribute('aria-label')) === '切换界面风格为卡通（当前默认）'
      && (await toggle.getAttribute('title')) === '切换界面风格为卡通（当前默认）')
    check(`${tag} 默认档面板标题与头像均使用 Q 版 PNG，无 SVG 标识`, (await page.locator('#xiaoxi-panel img.xiaoxi-mascot__img').count()) >= 1
      && (await page.locator('.xiaoxi-brand__mascot img.xiaoxi-mascot__img').count()) === 1
      && (await page.locator('#xiaoxi-panel svg.xiaoxi-mascot__glyph').count()) === 0
      && (await page.locator('#xiaoxi-panel').getAttribute('data-xiaoxi-skin')) === 'default')
    const initialBubbleRadii = await page.evaluate(() => {
      const radius = (sel) => {
        const el = document.querySelector(sel)
        return el ? getComputedStyle(el).borderRadius : null
      }
      return {
        welcomeGreeting: radius('.xiaoxi-welcome__greeting'),
        chatBubble: radius('.xiaoxi-chat__bubble'),
        chatQuick: radius('.xiaoxi-chat__quick-item'),
      }
    })
    check(`${tag} 默认档欢迎问候与示例问题气泡无尾巴小圆角`, initialBubbleRadii.welcomeGreeting === '8px'
      && initialBubbleRadii.chatQuick === '8px', JSON.stringify(initialBubbleRadii))

    const chat = await sendQuickChatAndDraft(page)
    check(`${tag} 默认档对话消息头像为 Q 版 PNG`, !chat.hasGlyph && chat.hasImg && chat.messageCount >= 2, JSON.stringify(chat))
    const beforeToggle = await panelMetrics(page)
    check(`${tag} 默认档标题/头像/对话气泡圆角为 8px`, beforeToggle.radii.brand === '8px'
      && beforeToggle.radii.chatAvatar === '8px'
      && beforeToggle.bubbleCorners.assistantTopLeft === '8px'
      && beforeToggle.bubbleCorners.userTopRight === '8px', JSON.stringify({ radii: beforeToggle.radii, corners: beforeToggle.bubbleCorners }))
    check(`${tag} 默认档 SVG 吉祥物无动画`, beforeToggle.animationName === 'none', String(beforeToggle.animationName))
    check(`${tag} 默认档面板态页面横向溢出 0`, (await overflow(page)) === 0)
    await page.mouse.move(8, 8)
    await shot(page, `skin-default-light-${width}`)

    // ---------- 切换卡通档 ----------
    const beforeApi = apiRequests.filter((u) => /weather|daily-summary/.test(u)).length
    await toggle.click()
    await page.waitForFunction((key) => window.localStorage.getItem(key) === 'cartoon', SKIN_KEY, { timeout: 3000 }).catch(() => {})
    await waitImagesLoaded(page)
    await sleep(250)
    const afterToggle = await panelMetrics(page)
    const afterToggleState = await page.evaluate(() => ({
      skin: window.localStorage.getItem('xiaoxi.ui.skin.v1'),
      panelSkin: document.querySelector('#xiaoxi-panel')?.getAttribute('data-xiaoxi-skin'),
      fabSkin: document.querySelector('.xiaoxi-fab')?.getAttribute('data-xiaoxi-skin'),
      glyphs: document.querySelectorAll('svg.xiaoxi-mascot__glyph').length,
      imgs: document.querySelectorAll('img.xiaoxi-mascot__img').length,
      messageCount: document.querySelectorAll('.xiaoxi-chat__message').length,
      draft: document.querySelector('.xiaoxi-chat__input')?.value,
      toggleLabel: document.querySelector('.xiaoxi-skin-toggle')?.getAttribute('aria-label'),
      panelOpen: Boolean(document.querySelector('#xiaoxi-panel')),
      rain: document.querySelectorAll('.xiaoxi-mascot--cartoon').length,
    }))
    check(`${tag} 点击切换后 localStorage 写入 cartoon`, afterToggleState.skin === 'cartoon', JSON.stringify(afterToggleState))
    check(`${tag} 切换后全部现有吉祥物切为卡通 PNG 且无 SVG`, afterToggleState.glyphs === 0
      && afterToggleState.imgs > 0 && afterToggleState.fabSkin === 'cartoon'
      && afterToggleState.panelSkin === 'cartoon' && afterToggleState.rain > 0, JSON.stringify(afterToggleState))
    check(`${tag} 切换后按钮语义更新为切回默认`, afterToggleState.toggleLabel === '切换界面风格为默认（当前卡通）')
    check(`${tag} 切换保留对话记录与输入草稿且面板不关闭`, afterToggleState.panelOpen
      && afterToggleState.messageCount === chat.messageCount
      && afterToggleState.draft === chat.draft, JSON.stringify({ expect: chat.messageCount, got: afterToggleState.messageCount }))
    check(`${tag} 切换不改变面板/头像/对话区外框尺寸`, beforeToggle.panel.w === afterToggle.panel.w
      && beforeToggle.panel.h === afterToggle.panel.h
      && beforeToggle.brand.w === afterToggle.brand.w
      && beforeToggle.brand.h === afterToggle.brand.h
      && beforeToggle.chatAvatar.w === afterToggle.chatAvatar.w
      && beforeToggle.chatAvatar.h === afterToggle.chatAvatar.h
      && beforeToggle.dock.h === afterToggle.dock.h, JSON.stringify({ before: { panel: beforeToggle.panel, brand: beforeToggle.brand, avatar: beforeToggle.chatAvatar, dock: beforeToggle.dock }, after: { panel: afterToggle.panel, brand: afterToggle.brand, avatar: afterToggle.chatAvatar, dock: afterToggle.dock } }))
    check(`${tag} 切换后还原卡通档原始圆角`, afterToggle.radii.brand === '50%'
      && afterToggle.radii.chatAvatar === '50%'
      && afterToggle.bubbleCorners.assistantTopLeft !== '8px', JSON.stringify({ ...afterToggle.radii, ...afterToggle.bubbleCorners }))
    const afterApi = apiRequests.filter((u) => /weather|daily-summary/.test(u)).length
    check(`${tag} 切换皮肤不触发刷新接口`, afterApi === beforeApi, `${beforeApi} -> ${afterApi}`)
    check(`${tag} 切到卡通后预加载四态 PNG`, new Set(pngRequests).size >= 4, Array.from(new Set(pngRequests)).join(', '))
    check(`${tag} 卡通档页面横向溢出 0`, (await overflow(page)) === 0)
    await page.mouse.move(8, 8)
    await shot(page, `skin-cartoon-light-${width}`)

    // ---------- 刷新后保持卡通档 ----------
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('.xiaoxi-fab').waitFor({ state: 'visible', timeout: 20000 })
    await page.waitForSelector('.xiaoxi-mascot')
    const persisted = await page.evaluate(() => ({
      skin: window.localStorage.getItem('xiaoxi.ui.skin.v1'),
      fabSkin: document.querySelector('.xiaoxi-fab')?.getAttribute('data-xiaoxi-skin'),
      fabImg: Boolean(document.querySelector('.xiaoxi-fab__mascot img.xiaoxi-mascot__img')),
      glyphs: document.querySelectorAll('svg.xiaoxi-mascot__glyph').length,
    }))
    check(`${tag} 刷新后保持卡通档（localStorage + 胶囊 PNG）`, persisted.skin === 'cartoon'
      && persisted.fabSkin === 'cartoon' && persisted.fabImg && persisted.glyphs === 0, JSON.stringify(persisted))
    await showGreeting(page)
    const persistedGreetingImg = await page.locator('.xiaoxi-greeting__avatar img.xiaoxi-mascot__img').count()
    check(`${tag} 刷新后问候头像仍为卡通 PNG`, persistedGreetingImg > 0, `count=${persistedGreetingImg}`)
    await openPanel(page)
    await page.waitForSelector('.xiaoxi-brand__mascot img.xiaoxi-mascot__img')
    await sendQuickChatAndDraft(page)
    check(`${tag} 刷新后打开面板仍为卡通档`, (await page.locator('.xiaoxi-brand__mascot img.xiaoxi-mascot__img').count()) === 1
      && (await page.locator('#xiaoxi-panel .xiaoxi-mascot__glyph').count()) === 0)
    await page.mouse.move(8, 8)
    await shot(page, `skin-cartoon-persisted-light-${width}`)

    // ---------- 深色主题：卡通 / 默认 ----------
    const darkMode = await setDarkTheme(page)
    check(`${tag} 切换为深色主题成功`, await page.evaluate(() => document.documentElement.classList.contains('dark')), darkMode)
    const toolbarInfo = await page.evaluate(() => ({
      panelOpen: Boolean(document.querySelector('#xiaoxi-panel')),
      skin: document.querySelector('#xiaoxi-panel')?.getAttribute('data-xiaoxi-skin'),
      hiddenFab: getComputedStyle(document.querySelector('.xiaoxi-fab')).display,
    }))
    // 如 emulateMedia 生效，面板保留；如回退到 localStorage+hc.theme 刷新，则重新打开面板。
    if (!toolbarInfo.panelOpen) {
      await openPanel(page)
      await page.waitForSelector('.xiaoxi-brand__mascot')
      await sendQuickChatAndDraft(page)
    }
    check(`${tag} 深色主题下卡通面板可见`, (await page.locator('#xiaoxi-panel .xiaoxi-mascot--cartoon').count()) > 0
      && (await page.locator('#xiaoxi-panel[data-xiaoxi-skin="cartoon"]').count()) > 0)
    await page.mouse.move(8, 8)
    await shot(page, `skin-cartoon-dark-${width}`)

    await page.locator('.xiaoxi-skin-toggle').click()
    await page.waitForFunction((key) => window.localStorage.getItem(key) === 'default', SKIN_KEY, { timeout: 3000 }).catch(() => {})
    await sleep(200)
    const finalState = await page.evaluate(() => ({
      skin: window.localStorage.getItem('xiaoxi.ui.skin.v1'),
      glyphs: document.querySelectorAll('svg.xiaoxi-mascot__glyph').length,
      imgs: document.querySelectorAll('img.xiaoxi-mascot__img').length,
      panelSkin: document.querySelector('#xiaoxi-panel')?.getAttribute('data-xiaoxi-skin'),
      dark: document.documentElement.classList.contains('dark'),
      toggleLabel: document.querySelector('.xiaoxi-skin-toggle')?.getAttribute('aria-label'),
      draft: document.querySelector('.xiaoxi-chat__input')?.value,
      messages: document.querySelectorAll('.xiaoxi-chat__message').length,
    }))
    check(`${tag} 再次点击切回默认并写入 default（Q 版立绘保持）`, finalState.skin === 'default'
      && finalState.panelSkin === 'default' && finalState.glyphs === 0 && finalState.imgs > 0
      && finalState.messages >= 2, JSON.stringify(finalState))
    check(`${tag} 深色主题下默认面板标题仍为 Q 版 PNG`, (await page.locator('.xiaoxi-brand__mascot img.xiaoxi-mascot__img').count()) === 1
      && (await page.locator('#xiaoxi-panel svg.xiaoxi-mascot__glyph').count()) === 0)
    await page.mouse.move(8, 8)
    await shot(page, `skin-default-dark-${width}`)

    // ---------- 键盘触发（原生按钮语义） ----------
    await page.locator('.xiaoxi-skin-toggle').focus()
    await page.keyboard.press('Enter')
    await page.waitForFunction((key) => window.localStorage.getItem(key) === 'cartoon', SKIN_KEY, { timeout: 2000 }).catch(() => {})
    const keyEnterSkin = await page.evaluate(() => window.localStorage.getItem('xiaoxi.ui.skin.v1'))
    await page.keyboard.press('Space')
    await page.waitForFunction((key) => window.localStorage.getItem(key) === 'default', SKIN_KEY, { timeout: 2000 }).catch(() => {})
    const keySpaceSkin = await page.evaluate(() => window.localStorage.getItem('xiaoxi.ui.skin.v1'))
    check(`${tag} 键盘 Enter/Space 可触发皮肤切换`, keyEnterSkin === 'cartoon' && keySpaceSkin === 'default', JSON.stringify({ keyEnterSkin, keySpaceSkin }))

    check(`${tag} 全流程无 pageerror`, pageErrors.length === 0, pageErrors.join(' | '))
    check(`${tag} 全流程页面横向溢出 0`, (await overflow(page)) === 0)
    check(`${tag} 全流程无未预期 >=400 响应`, globalErrors.failedResponses.filter((x) => x.startsWith(`[${tag}]`)).length === 0,
      globalErrors.failedResponses.filter((x) => x.startsWith(`[${tag}]`)).join(' | '))
  } catch (error) {
    results.push({ name: `${tag} 运行异常`, ok: false, detail: String(error?.stack || error) })
    console.error(`ERROR [${tag}]`, error)
  } finally {
    checking = false
    await ctx.close()
  }
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  await runViewport(viewport)
}
await browser.close()

const failed = results.filter((r) => !r.ok)
fs.writeFileSync(
  path.join(OUT, 'skin-verify-results.json'),
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      base: BASE,
      routeFixtures: [{ path: '/api/v1/ext/assistant/status', response: ASSISTANT_STATUS_FIXTURE }],
      results,
      screenshots,
      errors: globalErrors,
    },
    null,
    2,
  ),
)
console.log('\n===== 汇总 =====')
console.log(JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.length, screenshots, pageErrors: globalErrors.pageErrors.length }, null, 2))
if (failed.length) console.log(JSON.stringify(failed, null, 2))
process.exit(failed.length === 0 ? 0 : 1)
