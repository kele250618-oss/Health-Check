// 小析浮层抽屉布局验收（真实 5173 前端 + 本地 18080 后端）
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-overlay-20261229')
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})
const report = { ranAt: new Date().toISOString(), env: { base: BASE }, viewports: {}, errors: [] }

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.locator('.account', { hasText: 'student_a' }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname !== '/login')
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(600)
}

const rect = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s)
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) }
}, sel)

const metrics = (page) => page.evaluate(() => {
  const q = (s) => document.querySelector(s)
  const r = (el) => {
    if (!el) return null
    const b = el.getBoundingClientRect()
    return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), right: +b.right.toFixed(1), bottom: +b.bottom.toFixed(1) }
  }
  const cards = [...document.querySelectorAll('.fact-card')].map((el) => {
    const b = el.getBoundingClientRect()
    return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) }
  })
  const colXs = [...new Set(cards.map((c) => Math.round(c.x)))]
  const main = q('.main')
  const content = q('.content')
  const table = q('.el-table') || q('.item-table') || q('table')
  const bodyEl = q('.xiaoxi-panel__body')
  const panel = q('#xiaoxi-panel')
  const scrollables = panel ? [...panel.querySelectorAll('*')].filter((el) => {
    const cs = getComputedStyle(el)
    const oy = cs.overflowY
    const ox = cs.overflowX
    const yScroll = (oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1
    const xScroll = (ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth + 1
    return yScroll || xScroll
  }).map((el) => {
    const cs = getComputedStyle(el)
    return { cls: el.className && String(el.className).slice(0, 80), overflowY: cs.overflowY, overflowX: cs.overflowX, scrollH: el.scrollHeight, clientH: el.clientHeight, scrollW: el.scrollWidth, clientW: el.clientWidth }
  }) : []
  const hiddenClipped = panel ? [...panel.querySelectorAll('*')].filter((el) => {
    const cs = getComputedStyle(el)
    return (cs.overflowY === 'hidden' || cs.overflowY === 'clip') && el.scrollHeight > el.clientHeight + 2
  }).map((el) => ({ cls: String(el.className).slice(0, 80), scrollH: el.scrollHeight, clientH: el.clientHeight })) : []
  const quick = q('.xiaoxi-chat__quick')
  const quickItems = quick ? [...quick.querySelectorAll('.xiaoxi-chat__quick-item')].map((el) => {
    const b = el.getBoundingClientRect()
    return {
      text: el.textContent.trim(),
      x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), right: +b.right.toFixed(1),
      scrollW: el.scrollWidth, clientW: el.clientWidth,
    }
  }) : []
  const qs = quick ? getComputedStyle(quick) : null
  const quickRows = [...new Set(quickItems.map((i) => Math.round(i.y)))]
  const quickCols = [...new Set(quickItems.map((i) => Math.round(i.x)))]
  const form = q('.xiaoxi-chat__form')
  const input = q('.xiaoxi-chat__input')
  const send = q('.xiaoxi-chat__send')
  const weather = q('.xiaoxi-section')
  const weatherAdvice = q('.xiaoxi-advice')
  const chat = q('.xiaoxi-chat--docked')
  const messages = q('.xiaoxi-chat__messages')
  const chatStream = q('.xiaoxi-chat__stream')
  return {
    viewport: { w: innerWidth, h: innerHeight },
    doc: { scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth },
    main: main ? { ...r(main), paddingRight: getComputedStyle(main).paddingRight } : null,
    content: r(content),
    table: table ? r(table) : null,
    cards: { count: cards.length, columns: colXs.length, rects: cards },
    panel: panel ? {
      ...r(panel),
      position: getComputedStyle(panel).position,
      top: getComputedStyle(panel).top,
      bottom: getComputedStyle(panel).bottom,
      right: getComputedStyle(panel).right,
      height: getComputedStyle(panel).height,
      display: getComputedStyle(panel).display,
      overflow: getComputedStyle(panel).overflow,
    } : null,
    bodyScroll: bodyEl ? {
      ...r(bodyEl),
      overflowY: getComputedStyle(bodyEl).overflowY,
      scrollH: bodyEl.scrollHeight, clientH: bodyEl.clientHeight,
      scrollTop: Math.round(bodyEl.scrollTop),
    } : null,
    chat: chat ? { ...r(chat), overflowY: getComputedStyle(chat).overflowY, flexShrink: getComputedStyle(chat).flexShrink } : null,
    messages: messages ? {
      ...r(messages),
      overflowY: getComputedStyle(messages).overflowY,
      scrollH: messages.scrollHeight, clientH: messages.clientHeight,
    } : null,
    chatStream: chatStream ? { ...r(chatStream), overflowY: getComputedStyle(chatStream).overflowY } : null,
    scrollables,
    hiddenClipped,
    quick: quick && qs ? {
      ...r(quick),
      display: qs.display,
      flexWrap: qs.flexWrap,
      gridTemplateColumns: qs.gridTemplateColumns,
      overflowX: qs.overflowX,
      scrollW: quick.scrollWidth, clientW: quick.clientWidth,
      items: quickItems,
      rows: quickRows.length,
      cols: quickCols.length,
    } : null,
    form: r(form),
    input: input ? { ...r(input), height: getComputedStyle(input).height } : null,
    send: send ? { ...r(send), display: getComputedStyle(send).display } : null,
    weather: weather ? { ...r(weather), scrollH: weather.scrollHeight, clientH: weather.clientHeight, scrollW: weather.scrollWidth, clientW: weather.clientWidth } : null,
    weatherAdvice: weatherAdvice ? { ...r(weatherAdvice), scrollH: weatherAdvice.scrollHeight, clientH: weatherAdvice.clientHeight } : null,
    fab: (() => { const el = q('.xiaoxi-fab'); if (!el) return null; const b = el.getBoundingClientRect(); return { ...r(el), opacity: getComputedStyle(el).opacity, display: getComputedStyle(el).display } })(),
    bodyClass: document.body.classList.contains('assistant-docked-open'),
    chatMessageCount: document.querySelectorAll('.xiaoxi-chat__message').length,
    chatError: (() => { const e = q('.xiaoxi-chat__error'); return e ? e.textContent.trim() : null })(),
  }
})

async function runViewport(name, width, height) {
  const ctx = await browser.newContext({ viewport: { width, height } })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => report.errors.push(`${name}: ${String(e)}`))
  await login(page)

  // 事实卡片页（含周报表格）
  await page.goto(`${BASE}/student/growth/reviews`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  const closed = await metrics(page)
  await page.screenshot({ path: `${OUT}/${name}-01-closed-reviews.png` })

  // 收起态悬浮球：静态仅 56px 圆形，悬停时以伪元素 tooltip 显示“小析”，不占静态 pill 宽度
  const tipBefore = await page.evaluate(() => {
    const el = document.querySelector('.xiaoxi-fab')
    const cs = getComputedStyle(el, '::after')
    return { content: cs.content, opacity: cs.opacity, w: el.getBoundingClientRect().width, title: el.getAttribute('title') }
  })
  await page.locator('.xiaoxi-fab').hover()
  await page.waitForTimeout(300)
  const tipHover = await page.evaluate(() => {
    const el = document.querySelector('.xiaoxi-fab')
    const cs = getComputedStyle(el, '::after')
    return { content: cs.content, opacity: cs.opacity, w: el.getBoundingClientRect().width }
  })

  // 打开抽屉（浮层）
  await page.locator('.xiaoxi-fab').click()
  await page.waitForSelector('#xiaoxi-panel')
  await page.waitForTimeout(1200)
  const open = await metrics(page)
  await page.screenshot({ path: `${OUT}/${name}-02-open-reviews.png` })

  // 单一滚动容器：滚动到底部，检查天气卡片/输入区
  await page.evaluate(() => {
    const el = document.querySelector('.xiaoxi-panel__body')
    if (el) el.scrollTop = 0
  })
  await page.waitForTimeout(400)
  const topState = await metrics(page)
  await page.evaluate(() => {
    const el = document.querySelector('.xiaoxi-panel__body')
    if (el) el.scrollTop = el.scrollHeight
  })
  await page.waitForTimeout(500)
  const bottomState = await metrics(page)
  await page.screenshot({ path: `${OUT}/${name}-03-open-scrolled-bottom.png` })

  // 点击快捷问题，验证消息进入单滚动区、输入区仍固定可见。
  // 说明：当前运行中的 18080 后端为较早构建，/ext/assistant/chat 返回 404；此处仅对聊天接口做路由 mock，
  // 用于验证“消息进入单滚动容器”的布局行为，不改变任何业务代码与接口。
  let chat = null
  await page.route('**/api/v1/ext/assistant/chat', async (route) => {
    if (route.request().method() === 'POST') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          reply: '建议今天先完成 20 分钟轻松跑，再做 5 分钟拉伸放松；如出现明显不适请立即停止。',
          source: 'RULE',
          aiGenerated: false,
          disclaimer: 'AI生成 · 仅供参考，不构成医疗或心理诊断',
        }),
      })
    } else {
      await route.continue()
    }
  })
  const firstChip = page.locator('.xiaoxi-chat__quick-item').first()
  await firstChip.click()
  await page.waitForFunction(() => document.querySelectorAll('.xiaoxi-chat__message').length >= 2, null, { timeout: 8000 })
  await page.waitForTimeout(600)
  chat = await metrics(page)
  await page.screenshot({ path: `${OUT}/${name}-04-after-chat.png` })

  // 表页：历史页表格（可选）
  let historyBefore = null
  let historyAfter = null
  await page.locator('.xiaoxi-panel__actions .xiaoxi-icon-btn').last().click()
  await page.waitForTimeout(400)
  await page.goto(`${BASE}/student/history`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1000)
  historyBefore = await metrics(page)
  await page.locator('.xiaoxi-fab').click()
  await page.waitForSelector('#xiaoxi-panel')
  await page.waitForTimeout(1000)
  historyAfter = await metrics(page)
  await page.screenshot({ path: `${OUT}/${name}-05-history-open.png` })

  report.viewports[name] = { tipBefore, tipHover, closed, open, topState, bottomState, chat, historyBefore, historyAfter }
  await ctx.close()
}

try {
  await runViewport('1920x1080', 1920, 1080)
  await runViewport('1440x900', 1440, 900)
  await runViewport('1280x720', 1280, 720)
  await runViewport('390x844', 390, 844)
  writeFileSync(`${OUT}/result.json`, JSON.stringify(report, null, 2))
  console.log('WROTE', `${OUT}/result.json`)
} catch (e) {
  report.errors.push('FATAL: ' + String(e))
  writeFileSync(`${OUT}/result.json`, JSON.stringify(report, null, 2))
  console.error('FATAL', e)
  process.exitCode = 1
} finally {
  await browser.close()
}


