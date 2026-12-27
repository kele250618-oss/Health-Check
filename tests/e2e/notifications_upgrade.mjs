// 通知中心读侧升级验收：双视口、筛选/分页/标记未读/全部已读/筛选空态/错误态。
// 用法：node tests/e2e/notifications_upgrade.mjs 390
// 前置：开发库 health_check 已执行通知验收夹具（见 docs/evidence/ui-audit/notification-upgrade/README.md）。
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const width = Number(process.argv[2] || 1440)
const height = width === 390 ? 844 : 900
const EXEC = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const BASE = 'http://127.0.0.1:5173'
const SHOTS = resolve('docs/evidence/ui-audit/notification-upgrade')
const METRICS = resolve(SHOTS, 'metrics.json')
mkdirSync(SHOTS, { recursive: true })
if (!process.argv[2]) {
  console.log('请指定视口宽度：390 或 1440')
  process.exit(1)
}

const metrics = []
const problems = []
const pageErrors = []
const consoleErrors = []

function check(cond, message) {
  if (!cond) problems.push(message)
}

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.locator('.account', { hasText: 'student_a' }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname !== '/login', { timeout: 15000 })
  await page.waitForLoadState('networkidle')
}

async function waitList(action, predicate = () => true) {
  const [response] = await Promise.all([
    page.waitForResponse((res) => {
      const url = res.url()
      return res.request().method() === 'GET'
        && url.includes('/api/v1/notifications?')
        && predicate(new URL(url))
    }),
    action(),
  ])
  check(response.status() === 200, `列表响应非 200：${response.status()}`)
  await page.waitForTimeout(180)
}

async function selectType(label, predicate) {
  await page.locator('.filter-field__select').click()
  const option = page.locator('.el-select-dropdown__item:visible', { hasText: label }).first()
  await waitList(() => option.click(), predicate)
}

async function currentInfo(state) {
  const info = await page.evaluate(() => {
    const de = document.documentElement
    const filterCard = document.querySelector('.filter-card')
    const tabs = document.querySelector('.filter-tabs')
    const field = document.querySelector('.filter-field')
    const pager = document.querySelector('.pagination-bar')
    const counts = document.querySelector('.list-card__counts')
    const tabsHeader = tabs?.querySelector('.el-tabs__header')
    const tabLabels = Array.from(document.querySelectorAll('.filter-tabs .el-tabs__item')).map((el) => el.textContent?.replace(/\s+/g, ' ').trim())
    const mainButtons = Array.from(document.querySelectorAll('button.notice'))
    const unreadTitles = Array.from(document.querySelectorAll('.notice--unread .notice__title'))
    const unreadDots = Array.from(document.querySelectorAll('.notice--unread .notice__dot'))
    const readActionButtons = Array.from(document.querySelectorAll('.notice__unread-action'))
    const select = document.querySelector('.filter-field__select')
    return {
      scrollWidth: de.scrollWidth,
      innerWidth: window.innerWidth,
      overflow: Math.max(0, de.scrollWidth - window.innerWidth),
      pageHeight: Math.max(de.scrollHeight, document.body.scrollHeight),
      filterOverflow: filterCard ? Math.max(0, filterCard.scrollWidth - filterCard.clientWidth) : null,
      paginationOverflow: pager ? Math.max(0, pager.scrollWidth - pager.clientWidth) : null,
      filterWrapped: !!(tabs && field) && field.getBoundingClientRect().top >= tabs.getBoundingClientRect().bottom - 1,
      filterWrapEnabled: tabsHeader ? getComputedStyle(tabsHeader.parentElement.parentElement).flexWrap : null,
      counts: counts ? counts.innerText.replace(/\s+/g, ' ').trim() : '',
      tabLabels,
      pagerVisible: !!pager,
      rows: mainButtons.length,
      unreadRows: unreadTitles.length,
      unreadBold: unreadTitles.length > 0 ? getComputedStyle(unreadTitles[0]).fontWeight : null,
      unreadDotColor: unreadDots.length > 0 ? getComputedStyle(unreadDots[0]).backgroundColor : null,
      mainAriaLabels: mainButtons.every((el) => !!el.getAttribute('aria-label')),
      readActionAriaLabels: readActionButtons.every((el) => !!el.getAttribute('aria-label')),
      selectAria: select?.getAttribute('aria-label') || select?.querySelector('input')?.getAttribute('aria-label') || null,
      bodyHasFilterEmpty: document.body.innerText.includes('当前筛选下没有通知'),
      bodyHasError: document.body.innerText.includes('通知加载失败'),
      bodyHasUnreadHeader: document.body.innerText.includes('未读条数') || document.body.innerText.includes('（全部通知）'),
    }
  })
  metrics.push({
    viewport: `${width}x${height}`,
    state,
    ...info,
    pageErrors: pageErrors.length,
    consoleErrors: consoleErrors.length,
    consoleErrorSamples: consoleErrors.slice(-2),
  })
  check(info.overflow === 0, `${state} 页面横向溢出 ${info.overflow}px`)
  if (info.filterOverflow !== null) {
    check(info.filterOverflow === 0, `${state} 筛选区溢出 ${info.filterOverflow}px`)
  }
  if (info.paginationOverflow !== null) {
    check(info.paginationOverflow === 0, `${state} 分页器溢出 ${info.paginationOverflow}px`)
  }
  return info
}

async function shot(name) {
  await page.waitForTimeout(250)
  await page.screenshot({ path: resolve(SHOTS, `notifications-${width}-${name}.png`), fullPage: true })
}

const browser = await chromium.launch({ executablePath: EXEC, headless: true })
const context = await browser.newContext({ viewport: { width, height }, locale: 'zh-CN' })
const page = await context.newPage()
page.setDefaultTimeout(15000)
page.on('pageerror', (err) => pageErrors.push(String(err).slice(0, 200)))
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200))
})

await login(page)
await page.goto(`${BASE}/notifications`, { waitUntil: 'networkidle' })
await page.locator('.list-card').waitFor()

let info = await currentInfo('all')
check(info.counts.includes('共 14 条'), `all 总数不是 14：${info.counts}`)
check(info.counts.includes('未读 6 条（全部通知）'), `all 全局未读数不是 6：${info.counts}`)
check(info.tabLabels.some((label) => label === '未读' || label?.includes('6')), `未读页签未显示全局未读数：${info.tabLabels}`)
check(info.mainAriaLabels, '通知行缺少 aria-label')
check(info.unreadBold === '600', `未读标题未加粗：${info.unreadBold}`)
check(!!info.unreadDotColor, '未读圆点缺失')
await shot('all')

await waitList(() => page.locator('.filter-tabs .el-tabs__item', { hasText: '未读' }).click(), (url) => url.searchParams.get('unreadOnly') === 'true')
info = await currentInfo('unread')
check(info.counts.includes('共 6 条'), `unread 总数不是 6：${info.counts}`)
check(info.unreadRows === 6, `unread 行数不是 6：${info.unreadRows}`)
check(info.tabLabels.some((label) => label?.includes('6')), `未读页签计数异常：${info.tabLabels}`)
await shot('unread')

await selectType('系统通知', (url) => url.searchParams.get('type') === 'SYSTEM')
info = await currentInfo('unread-system')
check(info.counts.includes('共 1 条'), `unread+SYSTEM 总数不是 1：${info.counts}`)
check(info.counts.includes('未读 6 条（全部通知）'), `筛选后全局未读数被误切换：${info.counts}`)
check(!info.pagerVisible, 'unread+SYSTEM 不应显示分页器')
await shot('unread-system')

await selectType('全部类型')
await waitList(() => page.locator('.filter-tabs .el-tabs__item', { hasText: '全部' }).click(), (url) => !url.searchParams.get('unreadOnly'))
info = await currentInfo('all-reset')
check(info.counts.includes('共 14 条'), `全部页签恢复后总数不是 14：${info.counts}`)
check(info.pagerVisible, '全部页签恢复后应显示分页器')
await shot('all-reset')

await waitList(() => page.locator('.el-pager li.number', { hasText: '2' }).click(), (url) => url.searchParams.get('page') === '2')
info = await currentInfo('page2')
check(info.pagerVisible, 'page=2 分页器应显示')
check(info.rows > 0 && info.rows <= 10, `page=2 行数异常：${info.rows}`)
await shot('page2')

await waitList(() => page.locator('.el-pager li.number', { hasText: '1' }).click(), (url) => url.searchParams.get('page') === '1')
const targetRow = page.locator('li.notice-row', { hasText: '通知验收 12' })
check(await targetRow.count() === 1, '未找到验收夹具“通知验收 12”')
await waitList(() => targetRow.locator('.notice__unread-action').click())
info = await currentInfo('mark-unread')
check(info.counts.includes('未读 7 条（全部通知）'), `标记未读后全局未读数不是 7：${info.counts}`)
check(await targetRow.locator('.notice--unread').count() === 1, '标记未读后该行未呈现未读状态')
check(page.url().endsWith('/notifications'), '标记未读触发了非预期跳转')
await shot('mark-unread')

const readAllResponse = page.waitForResponse((res) => res.url().includes('/api/v1/notifications/read-all') && res.request().method() === 'POST')
await page.locator('.mark-all').click()
const readAll = await readAllResponse
check(readAll.status() === 200, `全部已读响应非 200：${readAll.status()}`)
await page.waitForFunction(() => document.body.innerText.includes('未读 0 条（全部通知）'))
info = await currentInfo('all-read')
check(info.unreadRows === 0, `全部已读后仍有未读行：${info.unreadRows}`)
check(info.counts.includes('未读 0 条（全部通知）'), `全部已读后全局未读数不是 0：${info.counts}`)
await shot('all-read')

await waitList(() => page.locator('.filter-tabs .el-tabs__item', { hasText: '未读' }).click(), (url) => url.searchParams.get('unreadOnly') === 'true')
info = await currentInfo('filter-empty')
check(info.bodyHasFilterEmpty, '未读页签空态未显示“当前筛选下没有通知”')
check(await page.getByRole('button', { name: '清除筛选' }).count() === 1, '筛选空态缺少清除筛选按钮')
await shot('filter-empty')

await waitList(() => page.locator('button', { hasText: '清除筛选' }).click(), (url) => !url.searchParams.get('unreadOnly'))
info = await currentInfo('cleared')
check(info.counts.includes('共 14 条'), `清除筛选后总数不是 14：${info.counts}`)
check(info.tabLabels[0]?.includes('全部'), `清除筛选后未回到全部页签：${info.tabLabels}`)
await shot('cleared')

const normalConsoleErrors = consoleErrors.length
await page.route('**/api/v1/notifications?*', (route) => route.abort())
await page.locator('.filter-field__select').click()
await page.locator('.el-select-dropdown__item:visible', { hasText: '系统通知' }).first().click()
await page.locator('.state-panel--error').waitFor()
info = await currentInfo('error')
check(info.bodyHasError, '错误态未显示“通知加载失败”')
check(consoleErrors.length > normalConsoleErrors, '错误态未触发预期的网络错误日志')
await shot('error')
await page.unroute('**/api/v1/notifications?*')
await waitList(() => page.locator('.state-panel__retry').click(), (url) => url.searchParams.get('type') === 'SYSTEM')
info = await currentInfo('retry')
check(await page.locator('.list-card').count() === 1, '错误态重试后未恢复列表')
await shot('retry')

check(pageErrors.length === 0, `存在真实 JS 异常：${pageErrors.join(' | ')}`)

await context.close()
await browser.close()

let all = []
if (existsSync(METRICS)) {
  try {
    all = JSON.parse(readFileSync(METRICS, 'utf8'))
  } catch {
    all = []
  }
}
all = all.filter((item) => item.viewport !== `${width}x${height}`).concat(metrics)
writeFileSync(METRICS, `${JSON.stringify(all, null, 2)}\n`)

console.log(JSON.stringify({
  viewport: `${width}x${height}`,
  states: metrics.map((item) => ({
    state: item.state,
    overflow: item.overflow,
    filterOverflow: item.filterOverflow,
    paginationOverflow: item.paginationOverflow,
    filterWrapped: item.filterWrapped,
    pageErrors: item.pageErrors,
    consoleErrors: item.consoleErrors,
    counts: item.counts,
  })),
  pageErrors: pageErrors.length,
  problems,
}, null, 2))
if (problems.length > 0) process.exitCode = 1
