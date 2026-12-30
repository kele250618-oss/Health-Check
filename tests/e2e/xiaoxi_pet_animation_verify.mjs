import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-pet-animation-20261230')
mkdirSync(OUT, { recursive: true })
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = { ranAt: new Date().toISOString(), base: BASE, scenarios: [], consoleErrors: [] }

async function openStudentWithPet(page, outfit = 'default-sport') {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.evaluate((o) => {
    localStorage.setItem('xiaoxi.ui.skin.v1', 'cartoon')
    localStorage.setItem('hc.theme', 'light')
    localStorage.setItem('xiaoxi.pet.outfit.v1', o)
    localStorage.setItem('xiaoxi.pet.accessories.v1', 'on')
    localStorage.setItem('xiaoxi.pet.patrol.v1', 'on')
    localStorage.setItem('xiaoxi.pet.hidden.v1', 'false')
  }, outfit)
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('.account', { timeout: 15000 })
  await page.locator('.account', { hasText: 'student_a' }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((u) => new URL(u).pathname !== '/login', { timeout: 20000 })
  await page.waitForLoadState('networkidle')
  await page.waitForSelector('.xiaoxi-fab--pet .xiaoxi-mascot--pet', { timeout: 15000 })
  await page.addStyleTag({ content: '.xiaoxi-greeting{display:none!important}' })
  await page.waitForTimeout(400)
}

async function clipPet(page, path) {
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  if (!box) throw new Error('fab box missing')
  const pad = 24
  await page.screenshot({
    path,
    clip: {
      x: Math.max(0, box.x - pad),
      y: Math.max(0, box.y - pad),
      width: box.width + pad * 2,
      height: box.height + pad * 2,
    },
  })
}

async function inspectPet(page) {
  return page.evaluate(() => {
    const fab = document.querySelector('.xiaoxi-fab')
    const mascot = fab?.querySelector('.xiaoxi-mascot')
    const flip = mascot?.querySelector('.xiaoxi-mascot__pet-flip')
    const body = mascot?.querySelector('.xiaoxi-mascot__pet-body')
    const idle = mascot?.querySelector('.xiaoxi-mascot__img--idle')
    const a = mascot?.querySelector('.xiaoxi-mascot__img--walk-a')
    const b = mascot?.querySelector('.xiaoxi-mascot__img--walk-b')
    const cs = (el) => (el ? getComputedStyle(el) : null)
    return {
      hasPet: Boolean(mascot?.classList.contains('xiaoxi-mascot--pet')),
      petState: mascot?.getAttribute('data-pet-state'),
      classes: mascot?.className || '',
      idleSrc: idle?.getAttribute('src') || '',
      walkASrc: a?.getAttribute('src') || '',
      walkBSrc: b?.getAttribute('src') || '',
      walkAAnimation: cs(a)?.animationName || '',
      walkBAnimation: cs(b)?.animationName || '',
      bodyAnimation: cs(body)?.animationName || '',
      shadowAnimation: cs(mascot?.querySelector('.xiaoxi-mascot__pet-shadow'))?.animationName || '',
      flipTransform: cs(flip)?.transform || '',
      direction: fab?.getAttribute('data-direction') || '',
      fabLeft: fab ? Number.parseFloat(getComputedStyle(fab).left) : null,
      zzz: Boolean(mascot?.querySelector('.xiaoxi-mascot__pet-zzz')),
      spark: Boolean(mascot?.querySelector('.xiaoxi-mascot__pet-spark')),
      badge: mascot?.querySelector('.xiaoxi-mascot__pet-badge')?.textContent?.trim() || '',
      petRect: mascot?.getBoundingClientRect().toJSON(),
      natural: { idleW: idle?.naturalWidth, idleH: idle?.naturalHeight },
    }
  })
}

{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('401 (Unauthorized)')) report.consoleErrors.push(msg.text())
  })
  page.on('pageerror', (err) => report.consoleErrors.push(`pageerror: ${err.message}`))
  await openStudentWithPet(page, 'default-sport')
  await page.waitForSelector('.xiaoxi-mascot--pet-walking', { timeout: 10000 })

  const walkStart = await inspectPet(page)
  await clipPet(page, `${OUT}/01-walk-1440.png`)
  await page.waitForTimeout(520)
  const walkMid = await inspectPet(page)
  await clipPet(page, `${OUT}/02-walk-1440-next.png`)
  await page.waitForTimeout(600)
  const walkLater = await inspectPet(page)
  await page.screenshot({ path: `${OUT}/00-student-home-with-walking-pet-1440.png` })

  report.scenarios.push({ name: 'walk-1440', walkStart, walkMid, walkLater })

  // 摸摸头交互：在移动中的桌宠当前位置双击（不用 locator.dblclick，避免等待运动元素稳定）
  const patBox = await page.locator('.xiaoxi-fab').boundingBox()
  await page.mouse.dblclick(patBox.x + patBox.width / 2, patBox.y + patBox.height / 2, { delay: 70 })
  await page.waitForTimeout(180)
  const pat = await inspectPet(page)
  await clipPet(page, `${OUT}/03-pat-happy-1440.png`)
  const patClass = await page.locator('.xiaoxi-fab .xiaoxi-mascot').getAttribute('class')
  await page.waitForTimeout(2300)

  // 拖动交互：按住拖动应进入被拎起摇摆态
  const box = await page.locator('.xiaoxi-fab').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 46, box.y + box.height / 2 - 36, { steps: 6 })
  await page.waitForTimeout(180)
  const drag = await inspectPet(page)
  const dragClass = await page.locator('.xiaoxi-fab .xiaoxi-mascot').getAttribute('class')
  await clipPet(page, `${OUT}/04-dragging-1440.png`)
  await page.mouse.up()
  await page.waitForTimeout(900)
  const dragEnd = await inspectPet(page)

  report.scenarios.push({ name: 'pat-and-drag', pat, patClass, drag, dragClass, dragEnd })

  report.assertions = {
    fullBodyPetActive: walkStart.hasPet === true,
    idleIsFullBodyAsset: walkStart.idleSrc.includes('/static/assistant/pet/xiaoxi-pet-'),
    twoWalkFramesPresent: walkStart.walkASrc.includes('xiaoxi-pet-walk-a.png') &&
      walkStart.walkBSrc.includes('xiaoxi-pet-walk-b.png'),
    walkFramesAnimated: walkStart.walkAAnimation.includes('pet-walk-frame-a') &&
      walkStart.walkBAnimation.includes('pet-walk-frame-b'),
    bodyAndShadowAnimated: walkStart.bodyAnimation.includes('pet-walk-sway') &&
      walkStart.shadowAnimation.includes('pet-walk-shadow'),
    imageLoaded: walkStart.natural.idleW > 0,
    walkingMoves: Math.abs((walkLater.fabLeft ?? 0) - (walkStart.fabLeft ?? 0)) > 20,
    facingLeftFlipped: walkStart.direction === 'left' && walkStart.flipTransform.startsWith('matrix(-1'),
    patShowsHappyPose: (pat.petState === 'react' || pat.petState === 'happy') && pat.spark === true &&
      String(patClass || '').includes('xiaoxi-mascot--happy'),
    dragShowsDanglingPose: String(dragClass || '').includes('xiaoxi-mascot--pet-dragging') &&
      drag.bodyAnimation.includes('pet-dangle'),
    dragReleased: !String(dragEnd.classes || '').includes('xiaoxi-mascot--pet-dragging'),
    noHorizontalOverflow: (await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)) === true,
  }
  await ctx.close()
}

// 休息装（用户截图同款）检查：全身桌宠配饰位置与徽标是否对齐
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await openStudentWithPet(page, 'rest')
  await page.locator('.xiaoxi-fab').hover()
  await page.waitForTimeout(300)
  const rest = await inspectPet(page)
  await clipPet(page, `${OUT}/05-rest-outfit-1440.png`)
  report.scenarios.push({ name: 'rest-outfit-1440', rest })
  await ctx.close()
}

report.passed = Boolean(report.assertions) &&
  Object.values(report.assertions).every(Boolean) &&
  report.consoleErrors.length === 0
writeFileSync(`${OUT}/result.json`, JSON.stringify(report, null, 2), 'utf8')
console.log(JSON.stringify(report, null, 2))
await browser.close()
process.exit(report.passed ? 0 : 1)