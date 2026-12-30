// 小析助手 10 秒无交互收回侧边栏验证（真实 5173 前端 + 本地后端）
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-idle-10s-20261230')
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})

async function login(page, loginName) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.locator('.account', { hasText: loginName }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname !== '/login')
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(500)
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

const report = {}
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await login(page, 'student_a')

  // 1. 展开面板后无交互，9 秒仍展开、10 秒左右收回侧边栏
  await page.locator('.xiaoxi-fab').click()
  await page.waitForSelector('#xiaoxi-panel', { state: 'visible' })
  await page.screenshot({ path: `${OUT}/01-panel-open.png` })
  const openedAt = Date.now()
  await page.waitForTimeout(8_000)
  const openAt8s = (await page.locator('#xiaoxi-panel').count()) > 0
  await page.waitForTimeout(3_000)
  const collapsed = await page.evaluate(() => ({
    panelCount: document.querySelectorAll('#xiaoxi-panel').length,
    expanded: document.querySelector('.xiaoxi-fab')?.getAttribute('aria-expanded'),
    edgeArrow: !!document.querySelector('.xiaoxi-fab--edge .xiaoxi-fab__arrow'),
  }))
  const elapsed = Date.now() - openedAt
  report.idleCollapse = { openAt8s, collapsed, elapsed }
  assert(openAt8s, '8 秒时面板不应被提前收起')
  assert(collapsed.panelCount === 0, '约 10 秒无交互后面板应自动收起')
  assert(collapsed.expanded === 'false', '收起后悬浮入口 aria-expanded 应为 false')
  assert(collapsed.edgeArrow, '收起后应显示右侧边栏箭头')
  await page.screenshot({ path: `${OUT}/02-collapsed-edge.png` })

  // 2. 重新打开并留草稿但不继续输入，10 秒无交互仍收回，重新打开后草稿保留
  await page.locator('.xiaoxi-fab').click()
  await page.waitForSelector('#xiaoxi-panel', { state: 'visible' })
  await page.locator('.xiaoxi-chat__input').fill('晚上练什么？')
  const draftAt = Date.now()
  await page.waitForTimeout(8_000)
  const draftOpenAt8s = (await page.locator('#xiaoxi-panel').count()) > 0
  await page.waitForTimeout(3_000)
  const draftCollapsed = await page.evaluate(() => ({
    panelCount: document.querySelectorAll('#xiaoxi-panel').length,
    edgeArrow: !!document.querySelector('.xiaoxi-fab--edge .xiaoxi-fab__arrow'),
  }))
  report.draftCollapse = { draftOpenAt8s, draftCollapsed, elapsed: Date.now() - draftAt }
  assert(draftOpenAt8s, '输入后 8 秒内不应被提前收起')
  assert(draftCollapsed.panelCount === 0, '停止输入约 10 秒后面板仍应自动收起')
  assert(draftCollapsed.edgeArrow, '有草稿收起后也应显示侧边栏箭头')
  await page.screenshot({ path: `${OUT}/03-draft-collapsed-edge.png` })

  await page.locator('.xiaoxi-fab').click()
  await page.waitForSelector('#xiaoxi-panel', { state: 'visible' })
  const draftValue = await page.locator('.xiaoxi-chat__input').inputValue()
  report.draftPreserved = draftValue
  assert(draftValue === '晚上练什么？', `重新打开后草稿应保留，实际：${draftValue}`)

  report.errors = errors
  assert(errors.length === 0, `页面不应出现脚本错误：${errors.join('; ')}`)
  await context.close()
  writeFileSync(`${OUT}/result.json`, JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}