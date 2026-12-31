// 智能助手收回侧边栏（边缘箭头）专项验收：1280×720 / 1920×1080 / 390×844 + reduced-motion
// 覆盖：空闲/面板静置自动收回；收回后释放底部停靠栏与主内容 112px 占位；箭头贴右下底部安全线；
// 悬停只显示左侧“展开AI助手”tooltip、不弹桌宠气泡/不进入悬停态；点击箭头展开抽屉、关闭后恢复巡逻/停靠；
// 箭头上下拖动不改写站位；面板展开后静置自动收回；无脚本错误。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs/evidence/xiaoxi-assistant-edge-20261230')
mkdirSync(OUT, { recursive: true })
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const ACCOUNT = process.env.E2E_ACCOUNT || 'student_b'
const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { ranAt: new Date().toISOString(), env: { base: BASE, account: ACCOUNT }, checks: [], scenarios: {}, errors: [] }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
function check(name, ok, detail = '') {
  const item = { name, ok: Boolean(ok), detail: typeof detail === 'string' ? detail : JSON.stringify(detail) }
  report.checks.push(item)
  if (!ok) {
    failed += 1
    report.errors.push({ name, detail: item.detail })
  }
  return item.ok
}
async function sh(page, name) {
  try {
    await page.screenshot({ path: resolve(OUT, name), fullPage: false })
  } catch {
    /* ignore */
  }
}

async function openPage({ width = 1280, height = 720, reducedMotion = 'no-preference' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion })
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('xiaoxi.ui.skin.v1', 'cartoon')
      localStorage.setItem('hc.theme', 'light')
    } catch {
      /* ignore */
    }
  })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push('PAGE: ' + String(e).slice(0, 220)))
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const text = m.text()
    if (/favicon|401|Failed to load resource|net::ERR_ABORTED/.test(text)) return
    errors.push('CONSOLE: ' + text.slice(0, 180))
  })
  let loggedIn = false
  for (let attempt = 0; attempt < 3 && !loggedIn; attempt += 1) {
    await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.account', { timeout: 15000 })
    await page.locator('.account', { hasText: ACCOUNT }).first().click()
    await sleep(260)
    await page.locator('.login-submit').click()
    try {
      await page.waitForURL((u) => u.pathname !== '/login', { timeout: 12000 })
      loggedIn = true
    } catch {
      await sleep(500)
    }
  }
  if (!loggedIn) throw new Error('login failed after retries')
  await page.waitForLoadState('networkidle')
  await page.waitForSelector('.xiaoxi-fab--living', { timeout: 12000 }).catch(() => {})
  await page.waitForSelector('.xiaoxi-fab', { state: 'visible', timeout: 15000 })
  await sleep(900)
  const close = page.locator('.xiaoxi-greeting__close')
  if ((await close.count()) > 0 && (await close.first().isVisible().catch(() => false))) {
    await close.first().click()
    await sleep(380)
  }
  return { ctx, page, errors }
}

async function read(page) {
  return page.evaluate(() => {
    const q = (s) => document.querySelector(s)
    const fab = q('.xiaoxi-fab')
    const rect = fab ? fab.getBoundingClientRect() : null
    const dock = q('.xiaoxi-pet-dock')
    const main = q('.main')
    const bubble = q('.xiaoxi-pet-bubble')
    const canvas = q('[data-testid="xiaoxi-pet-canvas"]')
    let canvasPixels = 0
    if (canvas && canvas.width > 0) {
      try {
        const ctx = canvas.getContext('2d')
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
        for (let i = 3; i < data.length; i += 400) if (data[i] > 8) canvasPixels += 1
      } catch {
        canvasPixels = -1
      }
    }
    const after = fab ? getComputedStyle(fab, '::after') : null
    return {
      viewport: { w: innerWidth, h: innerHeight },
      edge: Boolean(fab?.classList.contains('xiaoxi-fab--edge')),
      fab: fab && rect
        ? {
            cls: fab.className.replace(/xiaoxi-skin-\S+/, ''),
            x: +rect.x.toFixed(1),
            y: +rect.y.toFixed(1),
            w: +rect.width.toFixed(1),
            h: +rect.height.toFixed(1),
            right: +rect.right.toFixed(1),
            bottom: +rect.bottom.toFixed(1),
            gapBottom: +(innerHeight - rect.bottom).toFixed(1),
            display: getComputedStyle(fab).display,
            opacity: getComputedStyle(fab).opacity,
            bg: getComputedStyle(fab).backgroundColor,
            top: fab.style.top,
            rightStyle: fab.style.right,
          }
        : null,
      arrow: (() => {
        const el = q('.xiaoxi-fab__arrow')
        if (!el) return null
        const r = el.getBoundingClientRect()
        return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), color: getComputedStyle(el).color, fontSize: getComputedStyle(el).fontSize }
      })(),
      dock: dock
        ? { h: +dock.getBoundingClientRect().height.toFixed(1), display: getComputedStyle(dock).display }
        : null,
      mainPadBottom: main ? getComputedStyle(main).paddingBottom : null,
      body: document.body.className,
      bubble: bubble ? { text: bubble.textContent?.trim() || '', kind: bubble.getAttribute('data-kind') || '' } : null,
      hoverCls: Boolean(fab?.classList.contains('xiaoxi-fab--hovering')),
      tooltip: after
        ? { content: after.content, display: after.display, opacity: after.opacity, right: after.right, transform: after.transform, background: after.backgroundColor, color: after.color }
        : null,
      canvasPixels,
      panel: Boolean(q('#xiaoxi-panel')),
    }
  })
}

async function waitEdge(page, timeoutMs = 16000) {
  const started = Date.now()
  let last = null
  while (Date.now() - started < timeoutMs) {
    last = await read(page)
    if (last.edge) {
      // 等 220ms 收起入场动画结束（translateX/opacity 过渡）与面板离场过渡完成，再取稳定态。
      await sleep(420)
      last = await read(page)
      return { ok: true, state: last, waitedMs: Date.now() - started }
    }
    await sleep(150)
  }
  return { ok: false, state: last, waitedMs: Date.now() - started }
}

async function clickFabAt(page, { pauseByHover = true } = {}) {
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  if (pauseByHover) {
    await page.mouse.move(x, y)
    await sleep(220)
  }
  await page.mouse.click(x, y)
  await sleep(750)
}

/* ================================================================== 1280×720 */
async function scenario1280() {
  const { ctx, page, errors } = await openPage({ width: 1280, height: 720 })
  const r = {}

  // 1) 巡逻空闲 10s → 收回右侧标签
  const patrol0 = await read(page)
  r.patrol0 = { body: patrol0.body, dock: patrol0.dock, pad: patrol0.mainPadBottom, canvasPixels: patrol0.canvasPixels }
  check('1280 收回前：巡逻中保留 112px 停靠栏/占位且桌宠 Canvas 正常', patrol0.body.includes('assistant-patrol-on') && patrol0.dock?.h === 112 && patrol0.mainPadBottom === '112px' && patrol0.canvasPixels > 0, r.patrol0)
  const edge1 = await waitEdge(page)
  r.edge1 = edge1.state
  await sh(page, '1280-01-edge-idle.png')
  check('1280 空闲 10s 收回为右侧标签（30×56、right=0、无箭头裁切）', edge1.ok && edge1.state.fab.w === 30 && edge1.state.fab.h === 56 && edge1.state.fab.right === 1280 && edge1.state.arrow && edge1.state.arrow.w > 10, edge1.state.fab)
  check('1280 收回后释放底部停靠栏与 112px 占位（不再留空白条/轨道）', !edge1.state.dock && edge1.state.mainPadBottom === '0px' && !edge1.state.body.includes('assistant-patrol-on'), { dock: edge1.state.dock, pad: edge1.state.mainPadBottom, body: edge1.state.body })
  check('1280 收回后箭头贴右下底部安全线（bottom=712=720-8）', edge1.state.edge && Math.abs(edge1.state.fab.bottom - (720 - 8)) <= 0.6 && edge1.state.fab.gapBottom === 8, edge1.state.fab)
  check('1280 收回后 Canvas 清空、无宠物气泡/无悬停残留', edge1.state.canvasPixels === 0 && edge1.state.bubble === null && edge1.state.hoverCls === false, { pixels: edge1.state.canvasPixels, bubble: edge1.state.bubble })
  check('1280 收回标签可见（实心卡片 + 细握把/箭头，非透明贴图）', edge1.state.fab.bg !== 'rgba(0, 0, 0, 0)' && Number(edge1.state.fab.opacity) >= 0.9 && edge1.state.arrow?.color, { bg: edge1.state.fab.bg, opacity: edge1.state.fab.opacity, arrow: edge1.state.arrow })

  // 2) 悬停收回标签：只显示左侧“展开AI助手”tooltip，不弹气泡、不进入悬停态
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await sleep(450)
  const hover = await read(page)
  r.hover = { bubble: hover.bubble, hoverCls: hover.hoverCls, tooltip: hover.tooltip }
  await sh(page, '1280-02-edge-hover.png')
  check('1280 悬停收回标签：不弹桌宠 hover 气泡、不进入悬停动画态', hover.bubble === null && hover.hoverCls === false, r.hover)
  check('1280 悬停 tooltip=“展开AI助手”，位于标签左侧且未被右缘裁切', hover.tooltip?.content?.includes('展开AI助手') && hover.tooltip.display === 'block' && Number(hover.tooltip.opacity) >= 0.9 && hover.tooltip.right && hover.tooltip.right !== 'auto' && hover.tooltip.right !== '-50%', hover.tooltip)
  check('1280 悬停时标签高亮（白色/主色混合背景、opacity=1）', Number(hover.fab.opacity) === 1 && hover.fab.bg !== edge1.state.fab.bg, { bg: hover.fab.bg, opacity: hover.fab.opacity })

  // 3) 点击标签展开面板；关闭后恢复巡逻 + 停靠栏
  await clickFabAt(page, { pauseByHover: false })
  const panel = await read(page)
  r.panel = { panel: panel.panel, fabDisplay: panel.fab?.display, bubble: panel.bubble }
  await sh(page, '1280-03-edge-click-panel.png')
  check('1280 点击收回标签：打开 AI 抽屉且不残留气泡', panel.panel && panel.fab?.display === 'none' && panel.bubble === null, r.panel)
  await page.locator('.xiaoxi-panel__actions .xiaoxi-icon-btn').last().click()
  await sleep(750)
  const returned = await read(page)
  r.returned = { edge: returned.edge, body: returned.body, dock: returned.dock, pad: returned.mainPadBottom, canvasPixels: returned.canvasPixels, fab: returned.fab }
  await sh(page, '1280-04-edge-close-returned.png')
  check('1280 关闭抽屉：恢复为巡逻桌宠（非箭头）并重新显示底部停靠栏/占位', !returned.edge && returned.body.includes('assistant-patrol-on') && returned.dock?.h === 112 && returned.mainPadBottom === '112px' && returned.canvasPixels > 0, r.returned)
  check('1280 关闭后桌宠回到停靠带地面线（bottom=712）', returned.fab && Math.abs(returned.fab.bottom - (720 - 8)) <= 0.6, returned.fab)

  // 4) 面板展开后无交互 10s 自动收回：面板关闭 + 标签贴底 + 停靠栏释放
  await clickFabAt(page)
  const opened = await read(page)
  check('1280 再次点击打开抽屉（用于验证面板静置自动收回）', opened.panel, { panel: opened.panel })
  const edge2 = await waitEdge(page, 17000)
  r.edge2 = edge2.state
  await sh(page, '1280-05-panel-idle-collapsed.png')
  check('1280 面板展开静置 10s 自动收回侧边标签：抽屉关闭、停靠栏/占位释放', edge2.ok && !edge2.state.panel && !edge2.state.dock && edge2.state.mainPadBottom === '0px' && !edge2.state.body.includes('assistant-patrol-on'), { edge: edge2.ok, panel: edge2.state.panel, dock: edge2.state.dock, pad: edge2.state.mainPadBottom, body: edge2.state.body })
  check('1280 面板静置收回后标签贴底（bottom=712）且无气泡', Math.abs(edge2.state.fab.bottom - (720 - 8)) <= 0.6 && edge2.state.bubble === null, edge2.state.fab)

  // 5) 标签上下拖动：不改写本体站位、松手仍贴右；拖动后 click 不误开面板
  const beforeDrag = await read(page)
  const b2 = await page.locator('.xiaoxi-fab').boundingBox()
  const cx = b2.x + b2.width / 2
  const cy = b2.y + b2.height / 2
  await page.mouse.move(cx, cy)
  await sleep(150)
  await page.mouse.down()
  await page.mouse.move(cx, cy - 120, { steps: 8 })
  await page.mouse.up()
  await sleep(500)
  const afterDrag = await read(page)
  r.drag = { before: beforeDrag.fab?.y, after: afterDrag.fab?.y, edge: afterDrag.edge, panel: afterDrag.panel, body: afterDrag.body, dock: afterDrag.dock }
  check('1280 收起标签可上下拖动并保持贴右、保持收回态（不误开面板、不恢复停靠栏）', afterDrag.edge && afterDrag.fab?.right === 1280 && afterDrag.fab.y < beforeDrag.fab.y - 40 && !afterDrag.panel && !afterDrag.dock, r.drag)
  // 单击标签重新打开
  await clickFabAt(page, { pauseByHover: false })
  const reopened = await read(page)
  check('1280 拖动后单击标签仍可展开抽屉', reopened.panel, { panel: reopened.panel })
  await page.keyboard.press('Escape')
  await sleep(700)

  check('1280 全程无未捕获脚本错误', errors.length === 0, errors.slice(0, 5))
  report.scenarios['1280x720'] = r
  await ctx.close()
}

/* ================================================================== 1920×1080 */
async function scenario1920() {
  const { ctx, page, errors } = await openPage({ width: 1920, height: 1080 })
  const r = {}
  const edge = await waitEdge(page)
  r.edge = edge.state
  await sh(page, '1920-01-edge-idle.png')
  check('1920 空闲收回：标签贴右下（bottom=1072=1080-8）、停靠栏/占位释放', edge.ok && Math.abs(edge.state.fab.bottom - (1080 - 8)) <= 0.6 && edge.state.fab.gapBottom === 8 && !edge.state.dock && edge.state.mainPadBottom === '0px' && !edge.state.body.includes('assistant-patrol-on'), { fab: edge.state.fab, dock: edge.state.dock, pad: edge.state.mainPadBottom, body: edge.state.body })
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await sleep(450)
  const hover = await read(page)
  check('1920 悬停收回标签：无气泡、tooltip 在左侧可见', hover.bubble === null && hover.hoverCls === false && hover.tooltip?.content?.includes('展开AI助手') && Number(hover.tooltip.opacity) >= 0.9, { bubble: hover.bubble, tooltip: hover.tooltip })
  await sh(page, '1920-02-edge-hover.png')
  await clickFabAt(page, { pauseByHover: false })
  const panel = await read(page)
  check('1920 点击标签打开抽屉（无残留气泡）', panel.panel && panel.bubble === null, { panel: panel.panel, bubble: panel.bubble })
  await sh(page, '1920-03-edge-panel.png')
  await page.locator('.xiaoxi-panel__actions .xiaoxi-icon-btn').last().click()
  await sleep(800)
  const returned = await read(page)
  check('1920 关闭抽屉恢复巡逻：重新占底部 112px 且 Canvas 绘制正常', !returned.edge && returned.body.includes('assistant-patrol-on') && returned.dock?.h === 112 && returned.mainPadBottom === '112px' && returned.canvasPixels > 0, { edge: returned.edge, dock: returned.dock, pad: returned.mainPadBottom, pixels: returned.canvasPixels })
  await sh(page, '1920-04-edge-returned.png')
  check('1920 全程无未捕获脚本错误', errors.length === 0, errors.slice(0, 5))
  report.scenarios['1920x1080'] = r
  await ctx.close()
}

/* ================================================================== 390×844 窄屏（默认不巡逻） */
async function scenario390() {
  const { ctx, page, errors } = await openPage({ width: 390, height: 844 })
  const r = {}
  const edge = await waitEdge(page)
  r.edge = edge.state
  await sh(page, '390-01-edge-idle.png')
  check('390 窄屏空闲收回：标签贴右下安全线（bottom=832=844-12），无气泡、无停靠栏占位', edge.ok && Math.abs(edge.state.fab.bottom - (844 - 12)) <= 0.8 && edge.state.fab.right === 390 && edge.state.bubble === null && !edge.state.dock && edge.state.mainPadBottom === '0px', { fab: edge.state.fab, body: edge.state.body })
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await sleep(450)
  const hover = await read(page)
  check('390 窄屏悬停收回标签：仅显示“展开AI助手”tooltip，不弹气泡', hover.bubble === null && hover.tooltip?.content?.includes('展开AI助手') && Number(hover.tooltip.opacity) >= 0.9, { bubble: hover.bubble, tooltip: hover.tooltip })
  await clickFabAt(page, { pauseByHover: false })
  const panel = await read(page)
  check('390 点击收回标签：打开抽屉', panel.panel, { panel: panel.panel })
  await page.keyboard.press('Escape')
  await sleep(800)
  const returned = await read(page)
  check('390 关闭抽屉：恢复为右下角桌宠（非箭头）且无停靠栏', !returned.edge && returned.canvasPixels > 0 && !returned.dock, { edge: returned.edge, pixels: returned.canvasPixels, dock: returned.dock })
  check('390 全程无未捕获脚本错误', errors.length === 0, errors.slice(0, 5))
  report.scenarios['390x844'] = r
  await ctx.close()
}

/* ================================================================== reduced-motion */
async function scenarioReduced() {
  const { ctx, page, errors } = await openPage({ width: 1440, height: 900, reducedMotion: 'reduce' })
  const r = {}
  const before = await read(page)
  r.before = { body: before.body, dock: before.dock, pad: before.mainPadBottom, edge: before.edge }
  check('reduced-motion：不巡逻、不占底部停靠栏', !before.body.includes('assistant-patrol-on') && !before.dock && before.mainPadBottom === '0px', r.before)
  const edge = await waitEdge(page)
  r.edge = edge.state
  check('reduced-motion 空闲仍收回为贴底标签（bottom=900-12），不弹气泡', edge.ok && Math.abs(edge.state.fab.bottom - (900 - 12)) <= 0.8 && edge.state.bubble === null && !edge.state.dock, { fab: edge.state.fab, body: edge.state.body })
  await sh(page, '1440-01-reduced-edge.png')
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await sleep(400)
  const hover = await read(page)
  check('reduced-motion 悬停标签：无气泡、tooltip 可用', hover.bubble === null && hover.tooltip?.content?.includes('展开AI助手'), { bubble: hover.bubble, tooltip: hover.tooltip })
  await clickFabAt(page, { pauseByHover: false })
  const panel = await read(page)
  check('reduced-motion 点击标签仍可展开抽屉', panel.panel, { panel: panel.panel })
  await page.keyboard.press('Escape')
  await sleep(700)
  const returned = await read(page)
  check('reduced-motion 关闭抽屉：恢复右下角桌宠（非箭头）且无停靠栏', !returned.edge && !returned.dock && returned.canvasPixels === 0 ? false : !returned.edge && !returned.dock, { edge: returned.edge, dock: returned.dock, pixels: returned.canvasPixels })
  check('reduced-motion 全程无未捕获脚本错误', errors.length === 0, errors.slice(0, 5))
  report.scenarios.reduced = r
  await ctx.close()
}

const only = process.env.E2E_ONLY || ''
try {
  if (!only || only === '1280') await scenario1280()
  if (!only || only === '1920') await scenario1920()
  if (!only || only === '390') await scenario390()
  if (!only || only === 'reduce') await scenarioReduced()
} catch (error) {
  report.errors.push({ name: 'FATAL', detail: String(error?.stack || error) })
  console.error('FATAL', error)
}
report.finishedAt = new Date().toISOString()
report.summary = { total: report.checks.length, passed: report.checks.filter((c) => c.ok).length, failed, errors: report.errors.length }
writeFileSync(resolve(OUT, 'result.json'), JSON.stringify(report, null, 2))
console.log('SUMMARY', JSON.stringify(report.summary))
for (const c of report.checks) if (!c.ok) console.log('FAIL', c.name, '::', c.detail)
console.log('DONE errors:', report.errors.length)
await browser.close()
process.exit(failed > 0 || report.errors.some((e) => e.name === 'FATAL') ? 1 : 0)
