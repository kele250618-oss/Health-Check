import { chromium } from 'file:///C:/Users/ASUS/Desktop/Health%20Check/tests/e2e/node_modules/playwright-core/index.mjs'
import fs from 'node:fs'
import path from 'node:path'

const BASE = process.env.HC_FRONTEND || 'http://127.0.0.1:5173'
const OUT = 'C:/Users/ASUS/Desktop/Health Check/.runtime/xiaoxi-chat-dock'
const executablePath = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p))
if (!executablePath) throw new Error('未找到 Edge')

const checks = []
const errors = []
function check(name, ok, detail = '') {
  checks.push({ name, ok: Boolean(ok), detail })
  if (!ok) errors.push(name + (detail ? ': ' + detail : ''))
}

const longReply = '可以先按今天的训练安排来做：先热身 5 分钟，再做 3 组 30 米加速跑，组间休息 90 秒。'.repeat(6)

async function run(viewport, label) {
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] })
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  const consoleErrors = []
  page.on('pageerror', (err) => consoleErrors.push('pageerror: ' + err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('401') && !msg.text().includes('403')) consoleErrors.push('console: ' + msg.text())
  })
  await page.route('**/api/v1/ext/assistant/chat', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        reply: longReply,
        source: 'MODEL',
        aiGenerated: true,
        modelName: 'browser-check-mock',
        disclaimer: 'AI生成 · 仅供参考，不构成医疗或心理诊断',
        safetyGuidance: null,
        usedFacts: [],
        generatedAt: new Date().toISOString(),
      }),
    })
  })

  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' })
  await page.locator('input[autocomplete="username"]').fill('student_a')
  await page.locator('input[autocomplete="current-password"]').fill('Demo@1234')
  await page.locator('.login-submit').click()
  await page.waitForURL('**/student', { timeout: 20000 })
  await page.waitForSelector('.xiaoxi-fab', { timeout: 20000 })
  await page.waitForTimeout(1200)
  if (await page.locator('#xiaoxi-panel').count() === 0) {
    await page.locator('.xiaoxi-fab').click()
  }
  await page.waitForSelector('#xiaoxi-panel', { timeout: 8000 })
  await page.waitForSelector('.xiaoxi-chat--docked', { timeout: 5000 })
  await page.waitForTimeout(1200)

  const metrics = () => page.evaluate(() => {
    const rect = (el) => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) }
    }
    const panel = document.querySelector('#xiaoxi-panel')
    const body = document.querySelector('#xiaoxi-panel > .xiaoxi-panel__body')
    const dock = document.querySelector('#xiaoxi-panel > .xiaoxi-chat--docked')
    const foot = document.querySelector('#xiaoxi-panel > .xiaoxi-panel__foot')
    const stream = document.querySelector('.xiaoxi-chat__stream')
    const messages = document.querySelector('.xiaoxi-chat__messages')
    const form = document.querySelector('.xiaoxi-chat__form')
    const input = document.querySelector('.xiaoxi-chat__input')
    const send = document.querySelector('.xiaoxi-chat__send')
    const empty = document.querySelector('.xiaoxi-chat__empty')
    const items = Array.from(document.querySelectorAll('.xiaoxi-chat__quick-item'))
    const bubbles = Array.from(document.querySelectorAll('.xiaoxi-chat__message'))
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      docScrollWidth: document.documentElement.scrollWidth,
      panel: rect(panel),
      panelScrollWidth: panel?.scrollWidth ?? null,
      panelClientWidth: panel?.clientWidth ?? null,
      body: rect(body),
      bodyScrollTop: body?.scrollTop ?? null,
      bodyScrollHeight: body?.scrollHeight ?? null,
      bodyClientHeight: body?.clientHeight ?? null,
      bodyOverflowY: body ? getComputedStyle(body).overflowY : null,
      dock: rect(dock),
      dockParentIsPanel: dock?.parentElement === panel,
      dockOverflowY: dock ? getComputedStyle(dock).overflowY : null,
      dockText: dock?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 200) ?? '',
      dockHasForm: Boolean(dock?.querySelector('.xiaoxi-chat__form')),
      dockHasMessages: Boolean(dock?.querySelector('.xiaoxi-chat__messages')),
      dockHasEmpty: Boolean(dock?.querySelector('.xiaoxi-chat__empty')),
      foot: rect(foot),
      stream: rect(stream),
      streamInBody: Boolean(body?.querySelector('.xiaoxi-chat__stream')),
      form: rect(form),
      input: rect(input),
      send: rect(send),
      messages: rect(messages),
      empty: rect(empty),
      emptyInBody: Boolean(body?.querySelector('.xiaoxi-chat__empty')),
      messageCount: bubbles.length,
      lastBubble: rect(bubbles[bubbles.length - 1]),
      quick: items.map((el) => {
        const r = el.getBoundingClientRect()
        return { text: el.textContent?.trim(), x: Math.round(r.x), y: Math.round(r.y), right: Math.round(r.right), bottom: Math.round(r.bottom), width: Math.round(r.width) }
      }),
    }
  })

  const before = await metrics()
  check(`${label} 面板为确定高度，底部输入区是面板直接子元素且不在滚动区内`, before.panel?.height > 0 && before.dockParentIsPanel && !before.dockHasMessages && Boolean(before.body) && before.dock?.height > 0, JSON.stringify({ panel: before.panel, dockParent: before.dockParentIsPanel, dock: before.dock }))
  check(`${label} 滚动信息区在下、底部输入区在上接页脚，互不重叠`, before.body && before.dock && before.foot && before.body.bottom <= before.dock.top + 1 && before.dock.bottom <= before.foot.top + 1, JSON.stringify({ body: before.body, dock: before.dock, foot: before.foot }))
  check(`${label} 输入框与发送按钮完整可见并位于底部输入区内`, before.input && before.send && before.dock && before.input.top >= before.dock.top && before.send.bottom <= before.dock.bottom + 1 && before.input.bottom <= before.innerHeight && before.input.left >= 0 && before.input.right <= before.innerWidth, JSON.stringify({ input: before.input, send: before.send, dock: before.dock }))
  check(`${label} 信息区为唯一滚动容器且当前可滚动`, before.bodyOverflowY === 'auto' && before.bodyScrollHeight > before.bodyClientHeight, JSON.stringify({ overflowY: before.bodyOverflowY, scrollHeight: before.bodyScrollHeight, clientHeight: before.bodyClientHeight }))
  check(`${label} 底部输入区本身不滚动（不是第二个滚动条）`, before.dockOverflowY === 'visible', String(before.dockOverflowY))
  check(`${label} 无横向溢出`, before.panelScrollWidth <= before.panelClientWidth && before.docScrollWidth <= before.innerWidth, JSON.stringify({ panelScrollWidth: before.panelScrollWidth, panelClientWidth: before.panelClientWidth, doc: before.docScrollWidth, inner: before.innerWidth }))
  check(`${label} 未开聊时消息流与隐私说明空态位于单滚动区内`, before.emptyInBody && before.streamInBody && before.dockHasForm && before.dockText.includes('不发送姓名') === false && !before.dockHasEmpty, JSON.stringify({ emptyInBody: before.emptyInBody, streamInBody: before.streamInBody, empty: before.empty, stream: before.stream }))
  const quickVisible = before.quick.length === 4 && before.quick.every((q) => q.x >= before.dock.left && q.right <= before.dock.right && q.y >= before.dock.top && q.bottom <= before.dock.bottom)
  const rows = new Set(before.quick.map((q) => q.y)).size
  check(`${label} 4 个快捷问题完整落在底部输入区内（2×2 网格）`, quickVisible && rows === 2, JSON.stringify({ quick: before.quick, rows, dock: before.dock }))
  await page.screenshot({ path: path.join(OUT, `${label}-panel-empty.png`) })

  // 1) 滚动信息区到中部/底部，观察底部输入区位置是否变化
  await page.evaluate(() => {
    const body = document.querySelector('#xiaoxi-panel > .xiaoxi-panel__body')
    body.scrollTop = Math.round((body.scrollHeight - body.clientHeight) / 2)
  })
  await page.waitForTimeout(250)
  const mid = await metrics()
  await page.evaluate(() => {
    const body = document.querySelector('#xiaoxi-panel > .xiaoxi-panel__body')
    body.scrollTop = body.scrollHeight
  })
  await page.waitForTimeout(250)
  const bottom = await metrics()
  check(`${label} 单滚动区实际发生滚动`, mid.bodyScrollTop > 0 && bottom.bodyScrollTop > before.bodyScrollTop, JSON.stringify({ before: before.bodyScrollTop, mid: mid.bodyScrollTop, bottom: bottom.bodyScrollTop }))
  const dockMoved = (a, b) => Math.abs(a.dock.top - b.dock.top) + Math.abs(a.dock.left - b.dock.left) + Math.abs(a.form.top - b.form.top) + Math.abs(a.input.top - b.input.top)
  check(`${label} 信息区滚动后底部输入区、输入框位置不变（0px）`, dockMoved(before, mid) === 0 && dockMoved(before, bottom) === 0, JSON.stringify({ beforeDock: before.dock, midDock: mid.dock, bottomDock: bottom.dock, beforeInput: before.input, bottomInput: bottom.input }))
  await page.screenshot({ path: path.join(OUT, `${label}-body-scrolled.png`) })

  // 2) 点击快捷问题发送（/chat 走浏览器夹具），消息进入单滚动区末尾并自动滚到最新，输入框保持固定
  await page.locator('.xiaoxi-chat__quick-item').first().click()
  await page.waitForFunction(() => document.querySelectorAll('.xiaoxi-chat__message').length >= 2, null, { timeout: 8000 })
  await page.waitForTimeout(500)
  const afterChat = await metrics()
  check(`${label} 对话后消息出现在单滚动区内、底部输入区不含消息`, afterChat.messageCount >= 2 && afterChat.streamInBody && !afterChat.dockHasMessages && afterChat.dockHasForm, JSON.stringify({ messageCount: afterChat.messageCount, streamInBody: afterChat.streamInBody, dockHasMessages: afterChat.dockHasMessages }))
  check(`${label} 对话后输入区位置不变且仍完整可见`, dockMoved(bottom, afterChat) === 0 && afterChat.input.bottom <= afterChat.innerHeight, JSON.stringify({ bottomDock: bottom.dock, afterChatDock: afterChat.dock, bottomInput: bottom.input, afterChatInput: afterChat.input }))
  check(`${label} 发送/回复后自动滚到最新消息（最后一条在输入区上方可见）`, afterChat.bodyScrollTop > bottom.bodyScrollTop && afterChat.lastBubble && afterChat.lastBubble.bottom <= afterChat.dock.top + 2 && afterChat.lastBubble.bottom > afterChat.body.top, JSON.stringify({ beforeScrollTop: bottom.bodyScrollTop, afterScrollTop: afterChat.bodyScrollTop, lastBubble: afterChat.lastBubble, body: afterChat.body, dock: afterChat.dock }))
  check(`${label} 面板与页面无横向溢出（对话后）`, afterChat.panelScrollWidth <= afterChat.panelClientWidth && afterChat.docScrollWidth <= afterChat.innerWidth, JSON.stringify({ sw: afterChat.panelScrollWidth, cw: afterChat.panelClientWidth, doc: afterChat.docScrollWidth }))
  await page.screenshot({ path: path.join(OUT, `${label}-after-chat.png`) })

  // 3) 消息很长时，向上回看历史消息时输入框仍固定底部
  await page.evaluate(() => {
    const body = document.querySelector('#xiaoxi-panel > .xiaoxi-panel__body')
    body.scrollTop = Math.max(0, body.scrollTop - 160)
  })
  await page.waitForTimeout(250)
  const scrolledUp = await metrics()
  check(`${label} 回看历史消息时输入区仍钉在底部`, dockMoved(afterChat, scrolledUp) === 0 && scrolledUp.bodyScrollTop < afterChat.bodyScrollTop, JSON.stringify({ afterChatScrollTop: afterChat.bodyScrollTop, scrolledUpScrollTop: scrolledUp.bodyScrollTop, dock: scrolledUp.dock, input: scrolledUp.input }))
  await page.screenshot({ path: path.join(OUT, `${label}-chat-scrolled-up.png`) })

  check(`${label} 无 pageerror/console error`, consoleErrors.length === 0, consoleErrors.join(' | '))
  await browser.close()
  return { viewport, label, before, afterChat, scrolledUp, consoleErrors }
}

fs.mkdirSync(OUT, { recursive: true })
const results = []
results.push(await run({ width: 1440, height: 900 }, '1440'))
results.push(await run({ width: 390, height: 844 }, '390'))
fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify({ checks, errors, results }, null, 2))
console.log(JSON.stringify({ total: checks.length, failed: errors.length, errors }, null, 2))
if (errors.length > 0) process.exit(1)