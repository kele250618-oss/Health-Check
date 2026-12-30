// 小析助手自定义站位保持验证：自由拖动后，点击开/关面板、10 秒归边、再从侧边箭头打开/关闭以及刷新页面，都不丢失原站位
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-position-keep-20261230')
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})

function assert(condition, message) {
  if (!condition) throw new Error(message)
}
const near = (a, b, tolerance = 2) => Math.abs(Number(a) - Number(b)) <= tolerance

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.locator('.account', { hasText: 'student_a' }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname !== '/login')
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(600)
}

const report = {}
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await context.addInitScript(() => {
    // 关闭自动散步，验证自由站位（用户手动摆放小析）不被开关面板覆盖
    window.localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await login(page)

  const fab = page.locator('.xiaoxi-fab')
  const readPos = async () => {
    const el = await fab.elementHandle()
    return el.evaluate((node) => {
      const style = (node).style
      return {
        left: parseFloat(style.left),
        top: parseFloat(style.top),
        edge: node.classList.contains('xiaoxi-fab--edge'),
        saved: JSON.parse(window.localStorage.getItem('xiaoxi.fab.position.v1') || 'null'),
      }
    })
  }

  // 1. 拖到任意位置（远离右侧与边缘，避免吸附）
  const box = await fab.boundingBox()
  assert(!!box, '未找到小析悬浮入口')
  const startX = box.x + box.width / 2
  const startY = box.y + box.height / 2
  const targetLeft = 420
  const targetTop = 280
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(targetLeft + 48, targetTop + 48, { steps: 12 })
  await page.mouse.up()
  await page.waitForTimeout(500)
  const afterDrag = await readPos()
  report.afterDrag = afterDrag
  assert(near(afterDrag.left, targetLeft, 12), `拖动后 left 应接近 ${targetLeft}，实际 ${afterDrag.left}`)
  assert(near(afterDrag.top, targetTop, 12), `拖动后 top 应接近 ${targetTop}，实际 ${afterDrag.top}`)
  assert(afterDrag.saved && near(afterDrag.saved.x, afterDrag.left) && near(afterDrag.saved.y, afterDrag.top), '拖动后应持久化当前站位')
  const home = { left: afterDrag.left, top: afterDrag.top }
  await page.screenshot({ path: `${OUT}/01-dragged-home.png` })

  // 2. 点击打开面板 → Esc 关闭：站位不变，不跳到右侧
  await fab.click()
  await page.waitForSelector('#xiaoxi-panel', { state: 'visible' })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(450)
  const afterEsc = await readPos()
  report.afterOpenClose = afterEsc
  assert(!afterEsc.edge, 'Esc 关闭后应为动画精灵而非侧边箭头')
  assert(near(afterEsc.left, home.left) && near(afterEsc.top, home.top), `关闭面板后应回到原站位 (${home.left},${home.top})，实际 (${afterEsc.left},${afterEsc.top})`)
  assert(near(afterEsc.saved.x, home.left) && near(afterEsc.saved.y, home.top), '打开/关闭面板后已保存站位不应被改写')
  await page.screenshot({ path: `${OUT}/02-after-panel-close-keeps-home.png` })

  // 3. 再次打开后静置 10 秒：归边为右侧箭头，但不改写原站位
  await fab.click()
  await page.waitForSelector('#xiaoxi-panel', { state: 'visible' })
  await page.waitForTimeout(11_200)
  const afterIdle = await readPos()
  report.afterIdleCollapse = afterIdle
  assert(afterIdle.edge, '无交互 10 秒后应收为侧边箭头')
  assert(near(afterIdle.saved.x, home.left) && near(afterIdle.saved.y, home.top), `归边箭头不应覆盖已保存站位，实际保存 ${JSON.stringify(afterIdle.saved)}`)
  await page.screenshot({ path: `${OUT}/03-edge-arrow-keeps-home.png` })

  // 4. 从侧边箭头点击打开 → Esc 关闭：回到原站位
  await fab.click()
  await page.waitForSelector('#xiaoxi-panel', { state: 'visible' })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(450)
  const afterEdgeOpenClose = await readPos()
  report.afterEdgeOpenClose = afterEdgeOpenClose
  assert(!afterEdgeOpenClose.edge, '从箭头打开再关闭后应恢复动画精灵')
  assert(near(afterEdgeOpenClose.left, home.left) && near(afterEdgeOpenClose.top, home.top), `从箭头打开再关闭后应回到原站位，实际 (${afterEdgeOpenClose.left},${afterEdgeOpenClose.top})`)
  await page.screenshot({ path: `${OUT}/04-back-to-home.png` })

  // 5. 刷新页面：仍记住用户摆放的站位
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  const afterReload = await readPos()
  report.afterReload = afterReload
  assert(near(afterReload.left, home.left, 4) && near(afterReload.top, home.top, 4), `刷新后应恢复原站位，实际 (${afterReload.left},${afterReload.top})`)

  report.errors = errors
  assert(errors.length === 0, `页面不应出现脚本错误：${errors.join('; ')}`)
  await context.close()
  writeFileSync(`${OUT}/result.json`, JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}