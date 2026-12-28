import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'

const root = 'C:/Users/ASUS/Desktop/Health Check'
const require = createRequire(path.join(root, 'tests/e2e/package.json'))
const { chromium } = require('playwright-core')
const outDir = path.join(root, '.runtime/admin-items-scroll')
fs.mkdirSync(outDir, { recursive: true })
const base = 'http://127.0.0.1:5173'
const browser = await chromium.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
  args: ['--no-sandbox'],
  // 无头默认隐藏滚动条；关闭该默认参数以验证真实桌面滚动条可见、可拖动
  ignoreDefaultArgs: ['--hide-scrollbars'],
})
const out = { errors: [] }

async function login(page) {
  await page.goto(base + '/login', { waitUntil: 'networkidle' })
  await page.locator('.account', { hasText: 'admin' }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(500)
}

async function measure(page) {
  return page.evaluate(() => {
    const q = (sel) => document.querySelector(sel)
    const shell = q('.table-shell')
    const table = q('.table-shell .el-table')
    const wrap = q('.table-shell .el-scrollbar__wrap')
    const hint = q('.table-scroll-hint')
    const fixedCell = q('.el-table__body td.el-table-fixed-column--right')
    const fixedHeader = q('.el-table__header th.el-table-fixed-column--right')
    const b = (el) => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: Math.round(r.x), y: Math.round(r.y), right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) }
    }
    const fixedButtons = fixedCell ? [...fixedCell.querySelectorAll('button')].map((btn) => {
      const r = btn.getBoundingClientRect()
      return { t: btn.textContent?.trim(), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), aria: btn.getAttribute('aria-label') }
    }) : []
    const ths = [...document.querySelectorAll('.el-table__header th')].map((el) => el.textContent?.trim())
    const firstRow = q('.el-table__body tbody tr')
    const tds = firstRow ? [...firstRow.querySelectorAll('td')] : []
    const cells = [6, 7, 4].map((i) => {
      const td = tds[i]
      if (!td) return null
      const cell = td.querySelector('.cell')
      const span = cell?.querySelector('.meta-text, .desc-text, .cell-stack')
      const cs = cell ? getComputedStyle(cell) : null
      return {
        col: i,
        text: cell?.textContent?.trim(),
        cell: cs ? { whiteSpace: cs.whiteSpace, overflow: cs.overflow, textOverflow: cs.textOverflow, overflowWrap: cs.overflowWrap, wordBreak: cs.wordBreak, lineHeight: cs.lineHeight, width: Math.round(cell.getBoundingClientRect().width), scrollW: cell.scrollWidth, clientW: cell.clientWidth } : null,
        span: span ? { whiteSpace: getComputedStyle(span).whiteSpace, textOverflow: getComputedStyle(span).textOverflow, overflow: getComputedStyle(span).overflow, scrollW: span.scrollWidth, clientW: span.clientWidth } : null,
        tdRect: b(td),
      }
    })
    const ws = shell ? getComputedStyle(shell) : null
    const white = []
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') continue
      const r = el.getBoundingClientRect()
      if (r.width < 12 || r.height < 12) continue
      if (['rgb(255, 255, 255)', 'rgba(255, 255, 255, 1)'].includes(cs.backgroundColor)) {
        white.push({ tag: el.tagName, cls: String(el.className || '').slice(0, 60) })
        if (white.length >= 8) break
      }
    }
    return {
      viewport: { w: innerWidth, h: innerHeight },
      docOverflow: document.documentElement.scrollWidth - innerWidth,
      page: b(q('.admin-items-page')),
      card: b(q('.hc-card')),
      shell: shell ? {
        rect: b(shell),
        scrollW: shell.scrollWidth,
        clientW: shell.clientWidth,
        scrollLeft: shell.scrollLeft,
        overflowX: ws.overflowX,
        overflowY: ws.overflowY,
        touchAction: ws.touchAction,
        overscrollBehaviorX: ws.overscrollBehaviorX,
        paddingBottom: ws.paddingBottom,
        offsetH: shell.offsetHeight,
        clientH: shell.clientHeight,
        atEnd: shell.classList.contains('table-shell--at-end'),
        focusOutline: shell.matches(':focus') ? `${getComputedStyle(shell).outlineStyle} ${getComputedStyle(shell).outlineWidth} ${getComputedStyle(shell).outlineColor}` : null,
        role: shell.getAttribute('role'),
        tabindex: shell.getAttribute('tabindex'),
        ariaLabel: shell.getAttribute('aria-label'),
      } : null,
      table: table ? { rect: b(table), w: Math.round(table.getBoundingClientRect().width), minWidth: getComputedStyle(table).minWidth, overflow: getComputedStyle(table).overflow, scrollW: table.scrollWidth } : null,
      wrap: wrap ? { overflowX: getComputedStyle(wrap).overflowX, scrollW: wrap.scrollWidth, clientW: wrap.clientWidth } : null,
      headers: ths,
      hint: hint ? { text: hint.textContent?.replace(/\s+/g, ' ').trim(), display: getComputedStyle(hint).display, color: getComputedStyle(hint).color, fontSize: getComputedStyle(hint).fontSize, bg: getComputedStyle(hint).backgroundColor } : null,
      fixedCell: fixedCell ? { rect: b(fixedCell), bg: getComputedStyle(fixedCell).backgroundColor, borderLeft: `${getComputedStyle(fixedCell).borderLeftWidth} ${getComputedStyle(fixedCell).borderLeftColor}`, position: getComputedStyle(fixedCell).position } : null,
      fixedHeader: fixedHeader ? { rect: b(fixedHeader), bg: getComputedStyle(fixedHeader).backgroundColor } : null,
      fixedShadow: fixedCell ? getComputedStyle(fixedCell, '::before').boxShadow : null,
      fixedButtons,
      cells,
      cardDisplay: q('.item-card-list') ? getComputedStyle(q('.item-card-list')).display : null,
      tableDisplay: shell ? getComputedStyle(shell).display : null,
      cardCount: document.querySelectorAll('.item-card').length,
      white,
    }
  })
}

try {
  // ---------- 1. widths: layout, all columns, scroll, fixed column, hint ----------
  for (const width of [1920, 1440, 1366, 1280, 1181, 1180, 1024, 768, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 950 }, locale: 'zh-CN' })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => out.errors.push(`${width}: ${e.message}`))
    page.on('console', (m) => { if (m.type() === 'error' && !/status of (401|403|409)/.test(m.text())) out.errors.push(`${width}: ${m.text().slice(0, 160)}`) })
    await login(page)
    await page.goto(base + '/admin/items', { waitUntil: 'networkidle' })
    await page.waitForTimeout(900)
    const before = await measure(page)
    out[`page_${width}`] = { before }
    await page.screenshot({ path: path.join(outDir, `scroll-${width}.png`), fullPage: false })

    if (width >= 1280) {
      // scroll via JS to check fixed operation column and shadow
      const shell = page.locator('.table-shell')
      await shell.evaluate((el) => { el.scrollLeft = 240 })
      await page.waitForTimeout(350)
      out[`page_${width}`].afterScroll = await measure(page)
      await page.screenshot({ path: path.join(outDir, `scroll-${width}-scrolled.png`), fullPage: false })
      // scroll to right end: fixed shadow weakens, operation column still visible
      await shell.evaluate((el) => { el.scrollLeft = el.scrollWidth })
      await page.waitForTimeout(350)
      out[`page_${width}`].atRightEnd = await measure(page)
      await page.screenshot({ path: path.join(outDir, `scroll-${width}-end.png`), fullPage: false })
      await shell.evaluate((el) => { el.scrollLeft = 0 })
      await page.waitForTimeout(250)
    }

    if (width === 1280) {
      const shell = page.locator('.table-shell')
      await shell.evaluate((el) => { el.scrollLeft = 0 })
      await page.waitForTimeout(200)
      await shell.focus()
      await page.waitForTimeout(150)
      out.focusState = await shell.evaluate((el) => ({
        outline: `${getComputedStyle(el).outlineStyle} ${getComputedStyle(el).outlineWidth} ${getComputedStyle(el).outlineColor}`,
        scrollLeft: el.scrollLeft,
      }))
      await page.keyboard.press('ArrowRight')
      await page.waitForTimeout(200)
      out.arrowRight = await shell.evaluate((el) => el.scrollLeft)
      await page.keyboard.press('ArrowLeft')
      await page.waitForTimeout(200)
      out.arrowLeft = await shell.evaluate((el) => el.scrollLeft)

      // Shift + wheel over table center
      const box = await shell.boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + 160)
      await page.evaluate(() => { document.querySelector('.table-shell').scrollLeft = 0; window.scrollTo(0, 0) })
      await page.keyboard.down('Shift')
      await page.mouse.wheel(0, 200)
      await page.keyboard.up('Shift')
      await page.waitForTimeout(350)
      out.shiftWheel = await page.evaluate(() => ({ scrollLeft: document.querySelector('.table-shell').scrollLeft, pageY: window.scrollY }))

      // normal wheel should scroll page, not table
      await page.evaluate(() => { document.querySelector('.table-shell').scrollLeft = 0; window.scrollTo(0, 0) })
      await page.mouse.move(box.x + box.width / 2, box.y + 160)
      await page.mouse.wheel(0, 220)
      await page.waitForTimeout(350)
      out.normalWheel = await page.evaluate(() => ({ scrollLeft: document.querySelector('.table-shell').scrollLeft, pageY: window.scrollY }))

      // native horizontal trackpad/wheel deltaX
      await page.evaluate(() => { document.querySelector('.table-shell').scrollLeft = 0; window.scrollTo(0, 0) })
      await page.mouse.move(box.x + box.width / 2, box.y + 160)
      await page.mouse.wheel(160, 0)
      await page.waitForTimeout(350)
      out.horizontalWheel = await page.evaluate(() => ({ scrollLeft: document.querySelector('.table-shell').scrollLeft }))

      // dynamic resize: 1280 -> 1920 hint hides, back -> hint shows
      await page.setViewportSize({ width: 1920, height: 950 })
      await page.waitForTimeout(900)
      out.resize1920 = await measure(page)
      await page.screenshot({ path: path.join(outDir, 'scroll-resize-1920.png'), fullPage: false })
      await page.setViewportSize({ width: 1280, height: 950 })
      await page.waitForTimeout(900)
      out.resizeBack1280 = await measure(page)

      // dark mode
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.locator('.topbar__theme').click()
      await page.waitForTimeout(500)
      out.dark1280 = await measure(page)
      await page.screenshot({ path: path.join(outDir, 'scroll-1280-dark.png'), fullPage: false })
      // scroll in dark and verify fixed column bg/buttons
      await shell.evaluate((el) => { el.scrollLeft = 260 })
      await page.waitForTimeout(300)
      out.dark1280AfterScroll = await measure(page)
      await page.screenshot({ path: path.join(outDir, 'scroll-1280-dark-scrolled.png'), fullPage: false })
    }

    if (width === 1180) {
      // 窄屏卡片 → 桌面表格动态切换
      await page.setViewportSize({ width: 1280, height: 950 })
      await page.waitForTimeout(1000)
      out.resizeFrom1180 = await measure(page)
      await page.screenshot({ path: path.join(outDir, 'scroll-from-1180-to-1280.png'), fullPage: false })
    }

    if (width === 392 || width === 390) {
      // card interactions
      await page.locator('.item-card__actions button', { hasText: '详情' }).first().click()
      await page.waitForTimeout(500)
      out.mobileDetail = await page.evaluate(() => {
        const d = [...document.querySelectorAll('.el-drawer')].find((e) => e.getBoundingClientRect().width > 0)
        return d ? { w: Math.round(d.getBoundingClientRect().width), overflow: document.documentElement.scrollWidth - innerWidth } : null
      })
      await page.screenshot({ path: path.join(outDir, 'scroll-390-drawer.png'), fullPage: false })
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
      await page.locator('.item-card__actions button', { hasText: '编辑' }).first().click()
      await page.waitForTimeout(500)
      out.mobileEdit = await page.evaluate(() => {
        const d = [...document.querySelectorAll('.el-dialog')].find((e) => e.getBoundingClientRect().width > 0)
        return d ? { w: Math.round(d.getBoundingClientRect().width), overflow: document.documentElement.scrollWidth - innerWidth } : null
      })
      await page.screenshot({ path: path.join(outDir, 'scroll-390-edit.png'), fullPage: false })
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
    }
    await ctx.close()
  }

  // ---------- 2. desktop regressions: search, pagination, new, detail, constraint ----------
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 950 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => out.errors.push(`regression: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error' && !/status of (401|403|409)/.test(m.text())) out.errors.push(`regression: ${m.text().slice(0, 160)}`) })
  await login(page)
  await page.goto(base + '/admin/items', { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await page.locator('.toolbar input').fill('run')
  await page.waitForTimeout(350)
  out.search = await page.evaluate(() => ({
    count: document.querySelector('.toolbar__count')?.textContent?.trim(),
    rows: document.querySelectorAll('.el-table__body tbody tr').length,
    headers: [...document.querySelectorAll('.el-table__header th')].map((el) => el.textContent?.trim()),
  }))
  await page.locator('.toolbar input').fill('')
  await page.waitForTimeout(300)

  // empty state: StatePanel not clipped, table/hint removed
  await page.locator('.toolbar input').fill('zzzzzz')
  await page.waitForTimeout(400)
  out.emptyState = await page.evaluate(() => ({
    panel: document.querySelector('.state-panel--empty')?.textContent?.trim() || null,
    table: !!document.querySelector('.table-shell'),
    hint: !!document.querySelector('.table-scroll-hint'),
    overflow: document.documentElement.scrollWidth - innerWidth,
  }))
  await page.locator('.toolbar input').fill('')
  await page.waitForTimeout(300)

  // fixed operation column remains clickable while table is scrolled
  await page.locator('.table-shell').evaluate((el) => { el.scrollLeft = 320 })
  await page.waitForTimeout(350)
  out.fixedClickBefore = await page.evaluate(() => ({ scrollLeft: document.querySelector('.table-shell')?.scrollLeft }))
  await page.locator('.el-table__body td.el-table-fixed-column--right .el-button', { hasText: '详情' }).first().click()
  await page.waitForTimeout(500)
  out.detail = await page.evaluate(() => {
    const d = [...document.querySelectorAll('.el-drawer')].find((e) => e.getBoundingClientRect().width > 0)
    return d ? { w: Math.round(d.getBoundingClientRect().width), text: d.querySelector('.item-drawer__body')?.textContent?.includes('标准来源') } : null
  })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: '新建项目' }).click()
  await page.waitForTimeout(500)
  out.createDialog = await page.evaluate(() => {
    const d = [...document.querySelectorAll('.el-dialog')].find((e) => e.getBoundingClientRect().width > 0)
    return d ? { w: Math.round(d.getBoundingClientRect().width), title: d.querySelector('.el-dialog__title')?.textContent?.trim() } : null
  })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  await page.locator('.constraint-badge').click()
  await page.waitForTimeout(500)
  out.constraintDialog = await page.evaluate(() => {
    const d = [...document.querySelectorAll('.el-dialog')].find((e) => e.getBoundingClientRect().width > 0)
    return d ? { w: Math.round(d.getBoundingClientRect().width), title: d.querySelector('.el-dialog__title')?.textContent?.trim() } : null
  })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  // pagination to page 2 and back
  await page.locator('.el-pager li', { hasText: '2' }).click()
  await page.waitForTimeout(400)
  out.pagination = await page.evaluate(() => ({
    rows: document.querySelectorAll('.el-table__body tbody tr').length,
    page: document.querySelector('.el-pager li.is-active')?.textContent?.trim(),
    firstCode: document.querySelector('.el-table__body tbody tr .item-code')?.textContent?.trim(),
  }))
  await page.screenshot({ path: path.join(outDir, 'scroll-1280-page2.png'), fullPage: false })
  await ctx.close()
} catch (error) {
  out.scriptError = String(error?.stack || error)
}
fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(out, null, 2))
console.log(JSON.stringify(out, null, 2))
await browser.close()
