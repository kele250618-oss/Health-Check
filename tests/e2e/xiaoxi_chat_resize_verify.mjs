// 小析「对话问答」容器：默认紧凑 + 有对话自动弹开 + 整体缩放 + 收缩隐藏快捷问题 + 输入框按字数自动增高
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-chat-resize-20261229')
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.route('**/api/v1/ext/assistant/chat', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 0,
        message: 'ok',
        data: {
          reply: '建议今晚做 15 分钟低强度拉伸，注意补水与保暖。',
          source: 'RULE',
          aiGenerated: false,
          disclaimer: 'AI生成 · 仅供参考，不构成医疗或心理诊断',
        },
      }),
    }),
  )
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.locator('.account', { hasText: 'student_a' }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname !== '/login')
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => window.localStorage.removeItem('xiaoxi.chat.dockHeight.v1'))
  await page.reload({ waitUntil: 'networkidle' })
  await page.locator('.xiaoxi-fab').click()
  await page.waitForSelector('#xiaoxi-panel')
  await page.waitForTimeout(300)

  const dock = page.locator('.xiaoxi-chat--docked')
  const handle = page.locator('.xiaoxi-chat__resize')
  const input = page.locator('.xiaoxi-chat__input')
  const dockState = () =>
    dock.evaluate((el) => {
      const quick = el.querySelector('.xiaoxi-chat__quick')
      const hint = el.querySelector('.xiaoxi-chat__hint')
      return {
        h: Math.round(el.getBoundingClientRect().height),
        compact: el.classList.contains('xiaoxi-chat--compact'),
        quickDisplay: quick ? getComputedStyle(quick).display : null,
        hintDisplay: hint ? getComputedStyle(hint).display : null,
        streamExists: Boolean(el.querySelector('.xiaoxi-chat__stream')),
        messages: el.querySelectorAll('.xiaoxi-chat__message').length,
        ariaNow: el.querySelector('.xiaoxi-chat__resize')?.getAttribute('aria-valuenow'),
      }
    })
  const inputMetrics = () =>
    input.evaluate((el) => ({
      h: Math.round(el.getBoundingClientRect().height),
      inlineHeight: el.style.height,
      overflowY: el.style.overflowY,
      scrollHeight: el.scrollHeight,
      rows: el.getAttribute('rows'),
    }))
  const dragDock = async (deltaY) => {
    const b = await handle.boundingBox()
    const x = b.x + b.width / 2
    const y = b.y + b.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y + deltaY, { steps: 6 })
    await page.mouse.up()
    await page.waitForTimeout(150)
  }

  const handleInfo = await handle.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return {
      role: el.getAttribute('role'),
      orientation: el.getAttribute('aria-orientation'),
      label: el.getAttribute('aria-label'),
      valuemin: el.getAttribute('aria-valuemin'),
      valuemax: el.getAttribute('aria-valuemax'),
      valuenow: el.getAttribute('aria-valuenow'),
      cursor: cs.cursor,
      w: +r.width.toFixed(1),
      h: +r.height.toFixed(1),
    }
  })

  const dockInitial = await dockState()
  await page.screenshot({ path: `${OUT}/01-chat-dock-default-1440.png` })

  // 输入框：单行 -> 长文本自动增高 -> 超上限框内滚动 -> 清空恢复单行
  const inputInitial = await inputMetrics()
  await input.fill('今晚适合练什么？')
  await page.waitForTimeout(80)
  const inputShort = await inputMetrics()
  await input.fill('训练安排和饮食搭配建议。'.repeat(16))
  await page.waitForTimeout(80)
  const inputLong = await inputMetrics()
  await input.fill('')
  await page.waitForTimeout(80)
  const inputCleared = await inputMetrics()

  // 容器：上拖 80px 增高 -> 上拖到上限 -> 下拖到下限（紧凑隐藏快捷问题）-> 双击恢复默认
  await dragDock(-80)
  const dockAfterUp = await dockState()
  await dragDock(-500)
  const dockAtMax = await dockState()
  await dragDock(500)
  const dockAtMin = await dockState()
  await page.screenshot({ path: `${OUT}/02-chat-dock-compact-1440.png` })
  await handle.dblclick()
  await page.waitForTimeout(150)
  const dockAfterDblClick = await dockState()
  await handle.focus()
  await page.keyboard.press('ArrowUp')
  await page.waitForTimeout(100)
  const dockAfterKeyUp = await dockState()
  const saved = await page.evaluate(() => window.localStorage.getItem('xiaoxi.chat.dockHeight.v1'))

  // 有对话时自动弹开：点快捷问题（接口被 mock）→ 容器自动弹到 360 并展示消息
  await dock.locator('.xiaoxi-chat__quick-item').first().click()
  await page.waitForTimeout(600)
  const dockAfterChat = await dockState()
  const chatStreamInfo = await page.evaluate(() => {
    const s = document.querySelector('.xiaoxi-chat__stream')
    return s ? { scrollHeight: s.scrollHeight, clientHeight: s.clientHeight } : null
  })
  await page.screenshot({ path: `${OUT}/03-chat-dock-expanded-1440.png` })

  // 对话存在时收缩到阈值以下：快捷问题与提示语隐藏，只剩标题 + 对话输入框
  await dragDock(300)
  await dragDock(400)
  const dockCompactWithChat = await dockState()
  await page.screenshot({ path: `${OUT}/04-chat-dock-compact-with-chat-1440.png` })

  // 清空会话：回到默认紧凑高度，快捷问题恢复
  await page.locator('.xiaoxi-chat__link-btn, .xiaoxi-chat__head .xiaoxi-link-btn').first().click()
  await page.waitForTimeout(200)
  const dockAfterClear = await dockState()

  const report = {
    handle: handleInfo,
    dockInitial,
    inputInitial,
    inputShort,
    inputLong,
    inputCleared,
    dockAfterUp,
    dockAtMax,
    dockAtMin,
    dockAfterDblClick,
    dockAfterKeyUp,
    savedHeight: saved,
    dockAfterChat,
    chatStreamInfo,
    dockCompactWithChat,
    dockAfterClear,
    errors,
  }
  writeFileSync(`${OUT}/result.json`, JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}