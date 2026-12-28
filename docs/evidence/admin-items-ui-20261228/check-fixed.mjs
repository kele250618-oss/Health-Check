import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'

const root = 'C:/Users/ASUS/Desktop/Health Check'
const require = createRequire(path.join(root, 'tests/e2e/package.json'))
const { chromium } = require('playwright-core')
const outDir = path.join(root, '.runtime/admin-items-check')
fs.mkdirSync(outDir, { recursive: true })
const base = 'http://127.0.0.1:5173'
const browser = await chromium.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
  args: ['--no-sandbox'],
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
    const r = (sel) => {
      const el = q(sel)
      if (!el) return null
      const b = el.getBoundingClientRect()
      return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), scrollW: el.scrollWidth, clientW: el.clientWidth }
    }
    const wrap = q('.table-shell .el-scrollbar__wrap')
    const tableShell = q('.table-shell')
    const cardList = q('.item-card-list')
    const h1 = q('.page-head h1')
    const badge = q('.page-head__title-row .constraint-badge')
    const input = q('.toolbar input')
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    let placeholderWidth = null
    if (input) {
      const cs = getComputedStyle(input)
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
      placeholderWidth = Math.ceil(ctx.measureText(input.getAttribute('placeholder') || '').width)
    }
    const white = []
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') continue
      const b = el.getBoundingClientRect()
      if (b.width < 12 || b.height < 12) continue
      if (['rgb(255, 255, 255)', 'rgba(255, 255, 255, 1)'].includes(cs.backgroundColor)) {
        white.push({ tag: el.tagName, cls: String(el.className || '').slice(0, 60) })
        if (white.length >= 8) break
      }
    }
    const card = cardList ? [...cardList.querySelectorAll('.item-card')] : []
    const hint = q('.toolbar__hint')
    return {
      viewport: { w: innerWidth, h: innerHeight },
      docOverflow: document.documentElement.scrollWidth - innerWidth,
      headers: [...document.querySelectorAll('.el-table__header th')].map((el) => el.textContent?.trim()).filter(Boolean),
      hint: hint ? { text: hint.textContent?.trim(), display: getComputedStyle(hint).display } : null,
      h1Text: h1?.textContent?.trim(),
      h1W: h1 ? Math.round(h1.getBoundingClientRect().width) : null,
      badgeSibling: !!badge && badge.parentElement?.classList.contains('page-head__title-row'),
      badgeInH1: !!q('.page-head h1 .constraint-badge'),
      badgeRect: badge ? { x: Math.round(badge.getBoundingClientRect().x), y: Math.round(badge.getBoundingClientRect().y), w: Math.round(badge.getBoundingClientRect().width) } : null,
      tableDisplay: tableShell ? getComputedStyle(tableShell).display : null,
      cardDisplay: cardList ? getComputedStyle(cardList).display : null,
      cardCount: card.length,
      cardRect: card[0] ? { w: Math.round(card[0].getBoundingClientRect().width), scrollW: card[0].scrollWidth } : null,
      cardButtons: card[0] ? [...card[0].querySelectorAll('button')].map((b) => ({ t: b.textContent?.trim(), w: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height) })) : [],
      tableShell: tableShell ? { w: Math.round(tableShell.getBoundingClientRect().width), scrollW: tableShell.scrollWidth, clientW: tableShell.clientWidth } : null,
      innerScroll: wrap ? { scrollW: wrap.scrollWidth, clientW: wrap.clientWidth, scrollLeft: wrap.scrollLeft } : null,
      toolbarInput: q('.toolbar__search') ? { w: Math.round(q('.toolbar__search').getBoundingClientRect().width) } : null,
      input: input ? { w: Math.round(input.getBoundingClientRect().width), placeholder: input.getAttribute('placeholder'), placeholderWidth, inputClientW: input.clientWidth } : null,
      pagination: r('.pagination-bar'),
      white,
    }
  })
}

async function overlay(page, selector) {
  return page.evaluate((sel) => {
    const el = [...document.querySelectorAll(sel)].find((e) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).display !== 'none')
    if (!el) return null
    const b = el.getBoundingClientRect()
    const body = el.querySelector('.el-dialog__body, .item-drawer__body')
    return {
      rect: { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) },
      body: body ? { clientW: body.clientWidth, scrollW: body.scrollWidth, clientH: body.clientHeight, scrollH: body.scrollHeight } : null,
      overflow: document.documentElement.scrollWidth - innerWidth,
    }
  }, selector)
}

try {
  for (const width of [1440, 1366, 1280, 1180, 1024, 900, 768, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: 'light', locale: 'zh-CN' })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => out.errors.push(`${width}: ${e.message}`))
    page.on('console', (m) => { if (m.type() === 'error' && !/status of (401|403|409)/.test(m.text())) out.errors.push(`${width}: ${m.text().slice(0, 160)}`) })
    await login(page)
    await page.goto(base + '/admin/items', { waitUntil: 'networkidle' })
    await page.waitForTimeout(800)
    out[`page_${width}`] = await measure(page)
    await page.screenshot({ path: path.join(outDir, `fixed-light-${width}.png`), fullPage: false })

    if (width === 390) {
      // search from mobile card view
      await page.locator('.toolbar input').fill('run')
      await page.waitForTimeout(350)
      out.mobileSearch = await page.evaluate(() => ({
        count: document.querySelector('.toolbar__count')?.textContent?.trim(),
        cards: [...document.querySelectorAll('.item-card')].map((el) => el.querySelector('h3')?.textContent?.trim()),
      }))
      await page.locator('.toolbar input').fill('')
      await page.waitForTimeout(300)
      // detail from card
      await page.locator('.item-card__actions button', { hasText: '详情' }).first().click()
      await page.waitForTimeout(550)
      out.mobileDetail = await overlay(page, '.el-drawer')
      await page.screenshot({ path: path.join(outDir, 'fixed-mobile-drawer.png') })
      await page.keyboard.press('Escape')
      await page.waitForTimeout(350)
      // edit from card
      await page.locator('.item-card__actions button', { hasText: '编辑' }).first().click()
      await page.waitForTimeout(550)
      out.mobileEdit = await overlay(page, '.el-dialog')
      await page.screenshot({ path: path.join(outDir, 'fixed-mobile-edit.png') })
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
      // dark mobile cards
      await page.locator('.topbar__theme').click()
      await page.waitForTimeout(450)
      out.mobileDark = await measure(page)
      await page.screenshot({ path: path.join(outDir, 'fixed-mobile-dark.png') })
    }
    if (width === 1440) {
      // dark table
      await page.locator('.topbar__theme').click()
      await page.waitForTimeout(450)
      out.desktopDark = await measure(page)
      await page.screenshot({ path: path.join(outDir, 'fixed-dark-1440.png') })
    }
    await ctx.close()
  }
} catch (error) {
  out.scriptError = String(error?.stack || error)
}
fs.writeFileSync(path.join(outDir, 'fixed-results.json'), JSON.stringify(out, null, 2))
console.log(JSON.stringify(out, null, 2))
await browser.close()
