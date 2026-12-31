// 小析「对话问答」三级形变验证：
// 默认只有紧凑输入框(148px)+上方一行示例问题 → 输入草稿小幅抬升(220px)+一行小占位 → 发送对话后才展开大面板(560px)并隐藏示例条
// 覆盖桌面/移动、浅/深色、默认/卡通、拖拽、错误态、减少动画
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-chat-input-expand-20261230')
mkdirSync(OUT, { recursive: true })

const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const DOCK_KEY = 'xiaoxi.chat.dockHeight.v1'
const SKIN_KEY = 'xiaoxi.ui.skin.v1'
const THEME_KEY = 'hc.theme'

const report = { capturedAt: new Date().toISOString(), base: BASE, shots: [], checks: {}, samples: {} }
const addCheck = (name, ok) => { report.checks[name] = Boolean(ok) }
const shot = async (page, name) => {
  const path = `${OUT}/${name}.png`
  let lastError
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      await page.screenshot({ path })
      lastError = null
      break
    } catch (error) {
      lastError = error
      await new Promise((r) => setTimeout(r, 250))
    }
  }
  if (lastError) throw lastError
  report.shots.push(name)
  return name
}

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  if (new URL(page.url()).pathname !== '/login') {
    await page.waitForLoadState('networkidle')
    return
  }
  await page.locator('.account', { hasText: 'student_a' }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname !== '/login')
  await page.waitForLoadState('networkidle')
}

async function setPrefsAndReload(page, { skin = 'default', theme = 'light', dockHeight = null } = {}) {
  await page.evaluate(({ dockKey, skinKey, themeKey, skin, theme, dockHeight }) => {
    window.localStorage.setItem(skinKey, skin)
    window.localStorage.setItem(themeKey, theme)
    if (dockHeight === null) window.localStorage.removeItem(dockKey)
    else window.localStorage.setItem(dockKey, String(dockHeight))
  }, { dockKey: DOCK_KEY, skinKey: SKIN_KEY, themeKey: THEME_KEY, skin, theme, dockHeight })
  await page.reload({ waitUntil: 'networkidle' })
}

async function openPanel(page) {
  if (await page.locator('#xiaoxi-panel').count()) return
  await page.locator('.xiaoxi-fab').click()
  await page.waitForSelector('#xiaoxi-panel')
  await page.waitForTimeout(320)
}

async function installChatMock(page, state) {
  await page.unroute('**/api/v1/ext/assistant/chat').catch(() => {})
  await page.route('**/api/v1/ext/assistant/chat', async (route) => {
    if (state.mode === 'error') {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'INTERNAL_ERROR', message: '问答服务暂时不可用', fieldErrors: [] }),
      })
      return
    }
    if (state.delay > 0) await new Promise((r) => setTimeout(r, state.delay))
    const body = route.request().postDataJSON?.() ?? {}
    const message = typeof body.message === 'string' ? body.message : ''
    const reply = state.mode === 'long'
      ? `结合你最近的体测与打卡记录，给你三条建议：\n1. 今晚以中等强度下肢力量为主，控制在 20 分钟左右；\n2. 训练前热身 5 分钟，训练后拉伸小腿与大腿后侧；\n3. 明天如果仍有酸痛，改为低强度散步和拉伸。\n\n另外，你上次 50 米跑还有提升空间，可以每周安排一次短距离加速跑。`
      : `收到「${message || '你的问题'}」。结合你的脱敏体测摘要：今晚可以安排 20 分钟中等强度下肢力量练习，结束后拉伸 5 分钟；如有不适请停止运动并联系体育教师或校医。`
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        reply,
        source: 'MODEL',
        aiGenerated: true,
        modelName: 'glm-4-flash',
        disclaimer: 'AI生成 · 仅供参考，不构成医疗或心理诊断',
        safetyGuidance: null,
        usedFacts: [],
        generatedAt: new Date().toISOString(),
      }),
    })
  })
}

async function installStatusMock(page) {
  await page.route('**/api/v1/ext/assistant/status', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ enabled: true, aiEnabled: true, modelMode: 'RULE', modelLabel: '规则模板' }),
    })
  })
}

const dockState = (page) => page.evaluate(() => {
  const el = document.querySelector('.xiaoxi-chat--docked')
  if (!el) return null
  const cs = getComputedStyle(el)
  const stream = el.querySelector('.xiaoxi-chat__stream')
  const form = el.querySelector('.xiaoxi-chat__form')
  const inputEl = el.querySelector('.xiaoxi-chat__input')
  const samples = document.querySelector('.xiaoxi-chat-samples')
  const panelBody = document.querySelector('.xiaoxi-panel__body')
  const samplesRect = samples ? samples.getBoundingClientRect() : null
  const dockRect = el.getBoundingClientRect()
  return {
    h: Math.round(dockRect.height),
    dockBottom: Math.round(dockRect.bottom),
    inlineHeight: el.style.height,
    active: el.classList.contains('xiaoxi-chat--active'),
    composing: el.classList.contains('xiaoxi-chat--composing'),
    compact: el.classList.contains('xiaoxi-chat--compact'),
    streamExists: Boolean(stream),
    composingExists: Boolean(el.querySelector('.xiaoxi-chat__composing')),
    composingInStream: Boolean(el.querySelector('.xiaoxi-chat__stream .xiaoxi-chat__composing')),
    messages: el.querySelectorAll('.xiaoxi-chat__message').length,
    overflow: el.scrollHeight - el.clientHeight,
    formBottom: form ? Math.round(form.getBoundingClientRect().bottom) : null,
    inputFontSize: inputEl ? getComputedStyle(inputEl).fontSize : null,
    streamScroll: stream ? { top: Math.round(stream.scrollTop), max: Math.round(stream.scrollHeight - stream.clientHeight) } : null,
    transitionDuration: cs.transitionDuration,
    samplesExists: Boolean(samples),
    sampleCount: samples ? samples.querySelectorAll('.xiaoxi-chat__quick-item').length : 0,
    sampleHeight: samplesRect ? Math.round(samplesRect.height) : 0,
    samplesAboveDock: Boolean(samplesRect && panelBody && samplesRect.top >= panelBody.getBoundingClientRect().bottom - 1 && samplesRect.bottom <= dockRect.top + 1),
    samplesInsideDock: Boolean(el.querySelector('.xiaoxi-chat-samples')),
  }
})

const sampleHeights = (page, ms) => page.evaluate((duration) => new Promise((resolve) => {
  const el = document.querySelector('.xiaoxi-chat--docked')
  const start = performance.now()
  const samples = []
  const tick = (now) => {
    samples.push({ t: Math.round(now - start), h: Math.round(el.getBoundingClientRect().height) })
    if (now - start < duration) requestAnimationFrame(tick)
    else resolve(samples)
  }
  requestAnimationFrame(tick)
}), ms)

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  /* ---------------- 桌面 1440×900 ---------------- */
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  await installStatusMock(page)
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await login(page)
  await setPrefsAndReload(page, { skin: 'default', theme: 'light' })
  const chatMock = { mode: 'success', delay: 0 }
  await installChatMock(page, chatMock)
  await openPanel(page)

  const input = page.locator('.xiaoxi-chat__input')
  const dock = page.locator('.xiaoxi-chat--docked')
  const initial = await dockState(page)
  await shot(page, '01-default-compact-1440')
  addCheck('desktop.default148Compact', initial.h === 148 && initial.compact && !initial.active && !initial.streamExists && initial.overflow <= 1)
  const consolidation = await page.evaluate(() => {
    const panel = document.querySelector('#xiaoxi-panel')
    const text = panel ? panel.textContent || '' : ''
    const labels = Array.from(panel ? panel.querySelectorAll('.xiaoxi-link-btn') : []).map((el) => (el.textContent || '').trim())
    return {
      quickChips: panel ? panel.querySelectorAll('.xiaoxi-quick__item').length : -1,
      quickLinksSection: Boolean(panel && panel.querySelector('.xiaoxi-links')),
      localReply: Boolean(panel && panel.querySelector('.xiaoxi-reply')),
      hasQuickEntryTitle: text.includes('快捷入口'),
      hasQuickQuestionTitle: text.includes('快捷提问'),
      labels,
      dietMetricLink: Boolean(panel && panel.querySelector('.xiaoxi-metric--action .xiaoxi-metric__link')),
      notifyChip: panel ? (panel.querySelector('.xiaoxi-chip--action')?.textContent || '').trim() : '',
      sampleCount: panel ? panel.querySelectorAll('.xiaoxi-chat-samples .xiaoxi-chat__quick-item').length : 0,
    }
  })
  report.consolidation = consolidation
  addCheck('desktop.duplicateEntriesRemoved', consolidation.quickChips === 0 && !consolidation.quickLinksSection && !consolidation.localReply && !consolidation.hasQuickEntryTitle && !consolidation.hasQuickQuestionTitle)
  addCheck('desktop.contextualEntriesPresent', consolidation.labels.includes('附近运动场所') && consolidation.labels.includes('授权设置') && consolidation.labels.includes('今日计划') && consolidation.labels.includes('查看周报') && consolidation.dietMetricLink && consolidation.notifyChip.includes('通知 · 未读'))
  addCheck('desktop.singleQuestionEntry', consolidation.sampleCount === 4)
  addCheck('desktop.defaultOnlyInputBox', !initial.composingExists && initial.samplesInsideDock === false && initial.formBottom !== null)
  addCheck('desktop.samplesAboveDock', initial.samplesExists && initial.sampleCount === 4 && initial.samplesAboveDock && initial.sampleHeight <= 44)
  addCheck('desktop.defaultSamplesShown', initial.samplesExists && initial.sampleCount === 4)

  // 仅聚焦空输入框：不误展开，不抬升
  await input.focus()
  await page.waitForTimeout(140)
  const focusedEmpty = await dockState(page)
  await shot(page, '02-focus-empty-1440')
  addCheck('desktop.focusEmptyStays148', focusedEmpty.h === 148 && !focusedEmpty.composing)

  // 仅输入文字（未发送）→ 小幅平滑抬升到 220px，显示一行小占位，不渲染大消息区
  const sampler = sampleHeights(page, 460)
  await input.fill('我今晚适合练什么？')
  await page.waitForTimeout(85)
  await shot(page, '04-mid-composing-animation-1440')
  const expandSamples = await sampler
  await page.waitForTimeout(80)
  const composing = await dockState(page)
  await shot(page, '03-typing-raised-1440')
  const distinctExpand = [...new Set(expandSamples.map((s) => s.h))]
  report.samples.expand = expandSamples
  report.states = { initial, focusedEmpty, composing }
  addCheck('desktop.typingRaisesTo220', composing.composing && !composing.active && composing.h === 220 && composing.inlineHeight === '220px')
  addCheck('desktop.composeAnimated', distinctExpand.length >= 4)
  addCheck('desktop.composeTransition280', composing.transitionDuration.includes('0.28s'))
  addCheck('desktop.composingSmallLineOnly', composing.composingExists && !composing.composingInStream && !composing.streamExists && composing.messages === 0)
  addCheck('desktop.samplesStillVisibleWhileTyping', composing.samplesExists && composing.samplesAboveDock)
  addCheck('desktop.dockBottomAnchoredWhileTyping', Math.abs(Number(composing.dockBottom) - Number(initial.dockBottom)) <= 2)
  addCheck('desktop.noDockOverflowWhileTyping', composing.overflow <= 1)
  const localStorageAfterType = await page.evaluate((k) => window.localStorage.getItem(k), DOCK_KEY)
  addCheck('desktop.typingDoesNotPersistHeight', localStorageAfterType === null)

  // 发送问题 → 才真正展开 560px 大面板，示例条隐藏；思考中
  chatMock.delay = 650
  await dock.locator('.xiaoxi-chat__send').click()
  await page.waitForTimeout(380)
  const thinking = await dockState(page)
  await shot(page, '05-sending-thinking-1440')
  addCheck('desktop.sendExpands560', thinking.h === 560 && thinking.active && thinking.streamExists && !thinking.samplesExists)
  addCheck('desktop.thinkingVisible', thinking.messages >= 1 || (await dock.locator('.xiaoxi-chat__loading').count()) > 0)
  await page.waitForTimeout(650)
  const conversation = await dockState(page)
  await shot(page, '06-conversation-1440')
  addCheck('desktop.replyShown', conversation.messages === 2 && conversation.h === 560 && conversation.active)
  addCheck('desktop.streamScrolledToBottom', Boolean(conversation.streamScroll && Math.abs(conversation.streamScroll.top - conversation.streamScroll.max) <= 2))

  // 多轮长回复 → 容器内滚动、输入区固定
  chatMock.delay = 120
  chatMock.mode = 'long'
  await input.fill('帮我详细安排今晚和明天的训练')
  await page.waitForTimeout(80)
  await dock.locator('.xiaoxi-chat__send').click()
  await page.waitForTimeout(700)
  await input.fill('那饮食方面呢？')
  await page.waitForTimeout(80)
  await dock.locator('.xiaoxi-chat__send').click()
  await page.waitForTimeout(700)
  const longConv = await dockState(page)
  await shot(page, '07-long-conversation-1440')
  addCheck('desktop.longConversationScrollable', longConv.messages >= 6 && Boolean(longConv.streamScroll && longConv.streamScroll.max > 20 && Math.abs(longConv.streamScroll.top - longConv.streamScroll.max) <= 2))
  addCheck('desktop.dockBottomAnchoredInConversation', Math.abs(Number(longConv.dockBottom) - Number(initial.dockBottom)) <= 2)

  // 错误态：保留重试、内容不压页脚
  chatMock.mode = 'error'
  chatMock.delay = 0
  await input.fill('测试问答接口失败时的提示')
  await page.waitForTimeout(80)
  await dock.locator('.xiaoxi-chat__send').click()
  await page.waitForTimeout(400)
  const errorState = await dockState(page)
  await shot(page, '08-error-retry-1440')
  addCheck('desktop.errorVisible', (await dock.locator('.xiaoxi-chat__error').count()) > 0 && errorState.overflow <= 2)
  chatMock.mode = 'success'

  // 清空会话与草稿 → 平滑收起回默认 148，示例问题重新出现
  await input.fill('')
  await page.waitForTimeout(60)
  await dock.locator('.xiaoxi-link-btn', { hasText: '清空对话' }).click()
  const collapseSamples = await sampleHeights(page, 360)
  await page.waitForTimeout(80)
  const collapsed = await dockState(page)
  await shot(page, '09-cleared-idle-1440')
  const distinctCollapse = [...new Set(collapseSamples.map((s) => s.h))]
  report.samples.collapse = collapseSamples
  addCheck('desktop.collapseAnimated', distinctCollapse.length >= 4)
  addCheck('desktop.collapsed148', collapsed.h === 148 && !collapsed.active && !collapsed.streamExists && collapsed.compact)
  addCheck('desktop.samplesBackAfterClear', collapsed.samplesExists && collapsed.sampleCount === 4 && collapsed.samplesAboveDock)
  addCheck('desktop.collapseTransition200', collapsed.transitionDuration.includes('0.2s'))

  // 拖拽到最小紧凑态
  const handle = dock.locator('.xiaoxi-chat__resize')
  const hb = await handle.boundingBox()
  await page.mouse.move(hb.x + hb.width / 2, hb.y + 5)
  await page.mouse.down()
  await page.mouse.move(hb.x + hb.width / 2, hb.y + 650, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(320)
  const compact = await dockState(page)
  await shot(page, '10-compact-dragged-1440')
  addCheck('desktop.compactAfterDrag', compact.h === 132 && compact.compact)
  await handle.dblclick()
  await page.waitForTimeout(320)
  const afterDbl = await dockState(page)
  addCheck('desktop.dblclickRestores148', afterDbl.h === 148 && afterDbl.compact)

  // 卡通风格（浅色）：输入小幅抬升、发送才展开
  await page.locator('.xiaoxi-skin-toggle').click()
  await page.waitForTimeout(450)
  await input.fill('卡通风格下输入文字抬升看看')
  await page.waitForTimeout(360)
  const cartoonType = await dockState(page)
  await shot(page, '11-cartoon-typing-raised-1440')
  addCheck('desktop.cartoonTypingRaised220', cartoonType.h === 220 && cartoonType.composing && !cartoonType.active)
  chatMock.mode = 'long'
  chatMock.delay = 150
  await dock.locator('.xiaoxi-chat__send').click()
  await page.waitForTimeout(700)
  const cartoonConv = await dockState(page)
  await shot(page, '12-cartoon-conversation-1440')
  addCheck('desktop.cartoonConversation', cartoonConv.messages === 2 && cartoonConv.active && cartoonConv.h === 560)

  // 深色主题（默认皮肤）：输入抬升、发送展开
  await setPrefsAndReload(page, { skin: 'default', theme: 'dark' })
  await installChatMock(page, chatMock)
  await openPanel(page)
  const darkInput = page.locator('.xiaoxi-chat__input')
  await darkInput.fill('深色模式下输入文字抬升对话')
  await page.waitForTimeout(360)
  const darkType = await dockState(page)
  await shot(page, '13-dark-typing-raised-1440')
  addCheck('desktop.darkTypingRaised220', darkType.h === 220 && darkType.composing && darkType.composingExists && !darkType.streamExists)
  chatMock.mode = 'success'
  chatMock.delay = 100
  await page.locator('.xiaoxi-chat__send').click()
  await page.waitForTimeout(550)
  const darkConv = await dockState(page)
  await shot(page, '14-dark-conversation-1440')
  addCheck('desktop.darkConversation', darkConv.messages === 2 && darkConv.active && darkConv.h === 560)

  // 移动端 390×844
  const mobile = await context.newPage()
  await mobile.setViewportSize({ width: 390, height: 844 })
  await installStatusMock(mobile)
  const mobileErrors = []
  mobile.on('pageerror', (e) => mobileErrors.push(String(e)))
  await login(mobile)
  await setPrefsAndReload(mobile, { skin: 'default', theme: 'light' })
  const mobileMock = { mode: 'success', delay: 950 }
  await installChatMock(mobile, mobileMock)
  await openPanel(mobile)
  const mDock = mobile.locator('.xiaoxi-chat--docked')
  const mInput = mobile.locator('.xiaoxi-chat__input')
  const mInitial = await dockState(mobile)
  await shot(mobile, '15-mobile-compact-390')
  addCheck('mobile.noHorizontalOverflow', await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
  addCheck('mobile.inputFont16px', mInitial.inputFontSize === '16px')
  addCheck('mobile.default148WithSamples', mInitial.h === 148 && mInitial.compact && mInitial.samplesExists && mInitial.sampleCount === 4)

  await mInput.fill('手机上输入文字也应该小幅抬升')
  await mobile.waitForTimeout(400)
  const mComposing = await dockState(mobile)
  await shot(mobile, '16-mobile-typing-raised-390')
  addCheck('mobile.typingRaised220', mComposing.h === 220 && mComposing.composing && !mComposing.active && mComposing.composingExists && !mComposing.streamExists && mComposing.samplesExists)

  await mDock.locator('.xiaoxi-chat__send').click()
  await mobile.waitForTimeout(360)
  await shot(mobile, '17-mobile-thinking-390')
  const mThinking = await dockState(mobile)
  addCheck('mobile.sendExpands560', mThinking.h >= 520 && mThinking.h <= 560 && mThinking.active && mThinking.streamExists && !mThinking.samplesExists)
  await mobile.waitForTimeout(750)
  const mConv = await dockState(mobile)
  await shot(mobile, '18-mobile-conversation-390')
  report.states.mobileConversation = mConv
  addCheck('mobile.replyShown', mConv.messages === 2 && mConv.h >= 520 && mConv.h === mThinking.h && (await mobile.locator('.xiaoxi-chat__send').isVisible()))

  // 模拟软键盘弹起：visualViewport 高度收缩为 450，面板应约束在可视区域并贴底
  await mobile.evaluate(() => {
    const vv = window.visualViewport
    if (!vv) return
    Object.defineProperty(vv, 'height', { configurable: true, get: () => 450 })
    Object.defineProperty(vv, 'offsetTop', { configurable: true, get: () => 0 })
    vv.dispatchEvent(new Event('resize'))
  })
  await mobile.waitForTimeout(260)
  const mKeyboard = await mobile.evaluate(() => {
    const panel = document.querySelector('#xiaoxi-panel')
    return panel ? { style: panel.getAttribute('style') ?? '', rect: panel.getBoundingClientRect().toJSON() } : null
  })
  await shot(mobile, '19-mobile-keyboard-simulated-390')
  addCheck('mobile.keyboardConstrained', Boolean(mKeyboard && mKeyboard.rect.height <= 452 && mKeyboard.style.includes('height: 450px')))

  // 还原键盘高度
  await mobile.evaluate(() => {
    const vv = window.visualViewport
    if (!vv) return
    Object.defineProperty(vv, 'height', { configurable: true, get: () => window.innerHeight })
    vv.dispatchEvent(new Event('resize'))
  })
  await mobile.waitForTimeout(200)

  // 移动端深色 + 卡通输入抬升
  await setPrefsAndReload(mobile, { skin: 'cartoon', theme: 'dark' })
  await installChatMock(mobile, mobileMock)
  await openPanel(mobile)
  await mobile.locator('.xiaoxi-chat__input').fill('深色卡通风格手机上看看')
  await mobile.waitForTimeout(360)
  const mDarkType = await dockState(mobile)
  await shot(mobile, '20-mobile-dark-cartoon-typing-390')
  addCheck('mobile.darkCartoonTypingRaised220', mDarkType.h === 220 && mDarkType.composing && mDarkType.composingExists)

  // 减少动画偏好：输入仍只抬升到 220 且无过渡
  const reducedCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const reduced = await reducedCtx.newPage()
  await installStatusMock(reduced)
  await login(reduced)
  await setPrefsAndReload(reduced, { skin: 'default', theme: 'light' })
  await installChatMock(reduced, { mode: 'success', delay: 0 })
  await openPanel(reduced)
  const rInput = reduced.locator('.xiaoxi-chat__input')
  const reducedBefore = await dockState(reduced)
  const rSampler = sampleHeights(reduced, 180)
  await rInput.fill('减少动画时立即抬升')
  const reducedSamples = await rSampler
  await reduced.waitForTimeout(80)
  const reducedAfter = await dockState(reduced)
  report.samples.reduced = reducedSamples
  report.states = { ...(report.states ?? {}), reducedBefore, reducedAfter }
  const zeroDuration = (value) => String(value).split(',').every((item) => parseFloat(item) < 0.001)
  addCheck('reducedMotion.noTransition', zeroDuration(reducedBefore.transitionDuration) && zeroDuration(reducedAfter.transitionDuration))
  addCheck('reducedMotion.instantRaise220', reducedAfter.h === 220 && reducedAfter.composing && !reducedAfter.active)
  await shot(reduced, '21-reduced-motion-raised-1440')
  await reducedCtx.close()

  addCheck('noPageErrors', errors.length === 0 && mobileErrors.length === 0)
  report.errors = { desktop: errors, mobile: mobileErrors }
} catch (error) {
  report.fatal = String((error && error.stack) || error)
  console.error(error)
} finally {
  try {
    let written = false
    for (let attempt = 0; attempt < 6 && !written; attempt += 1) {
      try {
        writeFileSync(`${OUT}/result.json`, JSON.stringify(report, null, 2))
        written = true
      } catch (writeError) {
        if (attempt === 5) console.error(writeError)
        await new Promise((r) => setTimeout(r, 300))
      }
    }
  } catch (writeError) {
    console.error(writeError)
  }
  const failed = Object.entries(report.checks).filter(([, v]) => !v).map(([k]) => k)
  console.log(JSON.stringify({ shots: report.shots, checks: report.checks, failed, fatal: report.fatal ?? null }, null, 2))
  await browser.close()
}

if (report.fatal || Object.values(report.checks).some((v) => !v)) process.exitCode = 1