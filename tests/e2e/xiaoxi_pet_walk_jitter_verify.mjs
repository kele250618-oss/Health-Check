// 小析桌宠散步帧横向注册点与巡逻稳定性验证
// 验证点：walk1/walk2/idle/run 头部锚点统一到画布中线；巡逻时帧在两帧间切换但位移单调不来回抖动
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync, copyFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-pet-walk-align-20261230')
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.locator('.account', { hasText: 'student_a' }).first().click()
  await page.locator('.login-submit').click()
  await page.waitForURL((url) => url.pathname !== '/login')
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(400)
}

const report = {}
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await context.addInitScript(() => {
    window.localStorage.setItem('xiaoxi.pet.patrol.v1', 'on')
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await login(page)

  // 关闭初始问候气泡，进入散步
  const greetingClose = page.locator('.xiaoxi-greeting__close')
  if (await greetingClose.count()) {
    await greetingClose.first().click()
    await page.waitForTimeout(250)
  }
  await page.waitForSelector('.xiaoxi-fab--walking', { timeout: 8000 })
  const fab = page.locator('.xiaoxi-fab')
  const sprite = page.locator('.xiaoxi-fab__mascot .xiaoxi-pet__sprite')
  const renderInfo = await page.evaluate(() => {
    const el = document.querySelector('.xiaoxi-fab__mascot .xiaoxi-pet__sprite')
    const mascot = document.querySelector('.xiaoxi-fab__mascot .xiaoxi-pet')
    const fabEl = document.querySelector('.xiaoxi-fab')
    return {
      renderMode: mascot?.getAttribute('data-render-mode'),
      backgroundImage: el ? getComputedStyle(el).backgroundImage : '',
      frame: fabEl?.getAttribute('data-pet-frame'),
      direction: fabEl?.getAttribute('data-direction'),
    }
  })
  report.renderInfo = renderInfo
  assert(renderInfo.renderMode === 'sprite', `应使用雪碧图渲染，实际 ${renderInfo.renderMode}`)
  assert(renderInfo.backgroundImage.includes('xiaoxi-pet-sheet.png?v=20261230-align1'), `图集版本应更新，实际 ${renderInfo.backgroundImage}`)

  // 1. 从真实服务加载切片，计算 idle/walk1/walk2/run 的头部横向锚点（320px 画布）
  const centers = await page.evaluate(async () => {
    const ids = ['idle', 'walk1', 'walk2', 'run']
    const load = (src) => new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = reject
      img.src = src
    })
    const out = {}
    for (const id of ids) {
      const img = await load(`/static/assistant/pet/frames/xiaoxi-pet-${id}.png?v=20261230-align1`)
      const c = document.createElement('canvas')
      c.width = 320
      c.height = 320
      const ctx = c.getContext('2d')
      ctx.drawImage(img, 0, 0)
      const data = ctx.getImageData(0, 0, 320, 320).data
      let minX = 320, maxX = -1, minY = 320, maxY = -1
      for (let y = 0; y < 320; y++) {
        for (let x = 0; x < 320; x++) {
          if (data[(y * 320 + x) * 4 + 3] > 32) {
            if (x < minX) minX = x
            if (x > maxX) maxX = x
            if (y < minY) minY = y
            if (y > maxY) maxY = y
          }
        }
      }
      const h = maxY - minY + 1
      const bottom = minY + Math.max(8, Math.round(h * 0.42))
      let wsum = 0, xsum = 0
      for (let y = minY; y < bottom; y++) {
        for (let x = 0; x < 320; x++) {
          const a = data[(y * 320 + x) * 4 + 3]
          if (a > 32) { wsum += a; xsum += x * a }
        }
      }
      out[id] = {
        headCx: Number((xsum / wsum).toFixed(2)),
        bbox: [minX, minY, maxX, maxY],
        bboxCx: Number(((minX + maxX) / 2).toFixed(2)),
      }
    }
    return out
  })
  report.sliceCenters = centers
  const centersList = Object.values(centers).map((v) => v.headCx)
  const spread = Math.max(...centersList) - Math.min(...centersList)
  report.headAnchorSpread = Number(spread.toFixed(2))
  assert(spread <= 1.2, `idle/walk1/walk2/run 头部锚点最大偏差应 ≤1.2px（320 画布），实际 ${spread.toFixed(2)}px`)

  // 2. 真实散步采样：两帧交替但位移保持同一方向，不来回摆动
  const samples = []
  let shotWalk1 = false
  let shotWalk2 = false
  for (let i = 0; i < 45; i++) {
    await page.waitForTimeout(50)
    const s = await page.evaluate(() => {
      const fabEl = document.querySelector('.xiaoxi-fab')
      const el = document.querySelector('.xiaoxi-fab__mascot .xiaoxi-pet__sprite')
      return {
        t: performance.now(),
        frame: fabEl?.getAttribute('data-pet-frame'),
        left: parseFloat(fabEl?.style.left || '0'),
        direction: fabEl?.getAttribute('data-direction'),
        bgPos: el ? getComputedStyle(el).backgroundPosition : '',
        walking: fabEl?.classList.contains('xiaoxi-fab--walking'),
      }
    })
    samples.push(s)
    if (s.frame === 'walk1' && !shotWalk1) {
      shotWalk1 = true
      const box = await fab.boundingBox()
      if (box) await page.screenshot({ path: `${OUT}/01-walk1.png`, clip: { x: box.x - 16, y: box.y - 16, width: box.width + 32, height: box.height + 32 } })
    }
    if (s.frame === 'walk2' && !shotWalk2) {
      shotWalk2 = true
      const box = await fab.boundingBox()
      if (box) await page.screenshot({ path: `${OUT}/02-walk2.png`, clip: { x: box.x - 16, y: box.y - 16, width: box.width + 32, height: box.height + 32 } })
    }
    if (shotWalk1 && shotWalk2 && samples.length >= 30) break
  }
  await page.screenshot({ path: `${OUT}/03-full-walking-1440.png` })

  const framesSeen = [...new Set(samples.map((s) => s.frame))]
  const walkSamples = samples.filter((s) => s.walking && Number.isFinite(s.left))
  let reversals = 0
  let maxStepBack = 0
  let prevDxSign = 0
  for (let i = 1; i < walkSamples.length; i++) {
    const dx = walkSamples[i].left - walkSamples[i - 1].left
    if (Math.abs(dx) < 0.25) continue
    const sign = Math.sign(dx)
    if (prevDxSign !== 0 && sign !== prevDxSign) {
      reversals++
      maxStepBack = Math.max(maxStepBack, Math.abs(dx))
    }
    prevDxSign = sign
  }
  const totalDx = walkSamples.length ? walkSamples[walkSamples.length - 1].left - walkSamples[0].left : 0
  const holdDurations = []
  let prevWalkFrame = null
  let lastFrameChangeAt = null
  let badAlternation = 0
  for (let i = 0; i < samples.length; i++) {
    const f = samples[i].frame
    if (f !== 'walk1' && f !== 'walk2') continue
    if (prevWalkFrame === null) {
      lastFrameChangeAt = samples[i].t
    } else if (f !== prevWalkFrame) {
      if (f !== (prevWalkFrame === 'walk1' ? 'walk2' : 'walk1')) badAlternation++
      holdDurations.push(Number((samples[i].t - lastFrameChangeAt).toFixed(1)))
      lastFrameChangeAt = samples[i].t
    }
    prevWalkFrame = f
  }
  const switchHoldMs = holdDurations.length
    ? Number((holdDurations.reduce((a, b) => a + b, 0) / holdDurations.length).toFixed(1))
    : 0
  report.walk = {
    sampleCount: samples.length,
    framesSeen,
    movingSamples: walkSamples.length,
    totalDx: Number(totalDx.toFixed(2)),
    reversals,
    maxStepBack: Number(maxStepBack.toFixed(2)),
    uniqueBgPositions: [...new Set(samples.map((s) => s.bgPos))],
    bgPosByFrame: Object.fromEntries(samples.map((s) => [s.frame, s.bgPos])),
    holdDurations,
    switchHoldMs,
    badAlternation,
  }
  assert(framesSeen.includes('walk1') && framesSeen.includes('walk2'), `散步应交替使用 walk1/walk2，实际 ${framesSeen.join(',')}`)
  assert(walkSamples.length >= 10, '散步采样数量不足')
  assert(Math.abs(totalDx) >= 20, `散步产生的位移过小，totalDx=${totalDx}`)
  assert(reversals === 0, `散步出现来回抖动/反向位移：reversals=${reversals}, maxStepBack=${maxStepBack}`)
  assert(report.walk.uniqueBgPositions.length >= 2, '两帧背景位置应切换')
  assert(badAlternation === 0, `散步帧应按 walk1/walk2 严格交替，异常次数=${badAlternation}`)
  assert(holdDurations.length >= 2, `散步采样应至少观察到 2 次换帧，实际 ${holdDurations.length}`)
  assert(switchHoldMs >= 150 && switchHoldMs <= 280, `散步单帧停留应约 200ms（160–220ms 目标 + 50ms 采样误差），实际均值 ${switchHoldMs}ms`)
  assert(shotWalk1 && shotWalk2, '应分别抓到 walk1/walk2 的截图')

  // 俯视全页：小析仍在底部停靠栏安全范围内
  const patrolInfo = await page.evaluate(() => {
    const el = document.querySelector('.xiaoxi-fab')
    const rect = el.getBoundingClientRect()
    return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, viewport: { w: innerWidth, h: innerHeight } }
  })
  report.patrolBounds = patrolInfo
  assert(patrolInfo.left >= 0 && patrolInfo.right <= patrolInfo.viewport.w + 1, '散步时小析不应横向溢出视口')
  assert(patrolInfo.bottom <= patrolInfo.viewport.h + 1, '散步时小析不应纵向溢出视口')

  report.errors = errors
  assert(errors.length === 0, `页面不应出现脚本错误：${errors.join('; ')}`)

  // 附带前后对齐对比预览
  try {
    copyFileSync(resolve(HERE, '../../.runtime/xiaoxi-pet-align/before-after.png'), `${OUT}/00-before-after-align.png`)
  } catch { /* 预览非必需 */ }

  await context.close()
  writeFileSync(`${OUT}/result.json`, JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}