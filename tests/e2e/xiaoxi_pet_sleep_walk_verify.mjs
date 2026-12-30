// 小析桌宠：1280×720 / 1920×1080 散步稳定 + 渐进睡眠 ZZZ / 呼吸 / 苏醒过渡 + 抽屉不挤压验证
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-pet-sleep-walk-20261230')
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

async function closeGreeting(page) {
  const greetingClose = page.locator('.xiaoxi-greeting__close')
  if (await greetingClose.count()) {
    await greetingClose.first().click()
    await page.waitForTimeout(250)
  }
}

const report = { viewports: {}, sleep: {}, errors: [] }

try {
  for (const vp of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
    const key = `${vp.width}x${vp.height}`
    const context = await browser.newContext({ viewport: vp })
    await context.addInitScript(() => {
      window.localStorage.setItem('xiaoxi.pet.patrol.v1', 'on')
    })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(`${key}: ${String(e)}`))
    await login(page)
    await closeGreeting(page)
    await page.waitForSelector('.xiaoxi-fab--walking', { timeout: 8000 })
    const fab = page.locator('.xiaoxi-fab')

    // 1) 散步稳定采样（40ms 间隔，1.2s）
    const samples = []
    for (let i = 0; i < 30; i++) {
      await page.waitForTimeout(40)
      samples.push(await page.evaluate(() => {
        const fabEl = document.querySelector('.xiaoxi-fab')
        const sprite = document.querySelector('.xiaoxi-fab__mascot .xiaoxi-pet__sprite')
        const facing = document.querySelector('.xiaoxi-fab__mascot .xiaoxi-pet__facing')
        const shadow = document.querySelector('.xiaoxi-fab__mascot .xiaoxi-pet__shadow')
        const root = document.querySelector('.xiaoxi-fab__mascot .xiaoxi-pet')
        const rootRect = root?.getBoundingClientRect()
        const shadowRect = shadow?.getBoundingClientRect()
        const facingStyle = facing ? getComputedStyle(facing) : null
        const spriteStyle = sprite ? getComputedStyle(sprite) : null
        return {
          t: performance.now(),
          frame: fabEl?.getAttribute('data-pet-frame'),
          left: parseFloat(fabEl?.style.left || '0'),
          top: parseFloat(fabEl?.style.top || '0'),
          direction: fabEl?.getAttribute('data-direction'),
          bgPos: spriteStyle?.backgroundPosition || '',
          spriteTransitionDuration: spriteStyle?.transitionDuration || '',
          facingTransform: facingStyle?.transform || '',
          facingOrigin: facingStyle?.transformOrigin || '',
          rootHeight: rootRect?.height || 0,
          rootLeft: rootRect?.left || 0,
          shadowCenterOffset: rootRect && shadowRect ? (shadowRect.left + shadowRect.width / 2) - rootRect.left : 0,
          rootLeft: rootRect?.left || 0,
        }
      }))
    }
    const framesSeen = [...new Set(samples.map((s) => s.frame))]
    const walkSamples = samples.filter((s) => s.frame === 'walk1' || s.frame === 'walk2')
    let reversals = 0
    let maxStepBack = 0
    let prevSign = 0
    for (let i = 1; i < walkSamples.length; i++) {
      const dx = walkSamples[i].left - walkSamples[i - 1].left
      if (Math.abs(dx) < 0.25) continue
      const sign = Math.sign(dx)
      if (prevSign !== 0 && sign !== prevSign) {
        reversals++
        maxStepBack = Math.max(maxStepBack, Math.abs(dx))
      }
      prevSign = sign
    }
    const holdDurations = []
    let prevFrame = null
    let lastChangeAt = null
    let badAlternation = 0
    for (const s of walkSamples) {
      if (prevFrame === null) {
        lastChangeAt = s.t
      } else if (s.frame !== prevFrame) {
        if (s.frame !== (prevFrame === 'walk1' ? 'walk2' : 'walk1')) badAlternation++
        holdDurations.push(Number((s.t - lastChangeAt).toFixed(1)))
        lastChangeAt = s.t
      }
      prevFrame = s.frame
    }
    const avgHold = holdDurations.length
      ? Number((holdDurations.reduce((a, b) => a + b, 0) / holdDurations.length).toFixed(1))
      : 0
    const first = samples[0]
    const facingOriginOk = first.facingOrigin
      ? Math.abs(parseFloat(first.facingOrigin.split(' ')[1]) - first.rootHeight) <= 1
      : false
    const shadowDrift = Math.max(...samples.map((s) => Math.abs((s.shadowCenterOffset ?? first.shadowCenterOffset) - first.shadowCenterOffset)))
    const bounds = await fab.boundingBox()
    const viewportOk = bounds && bounds.x >= 0 && bounds.x + bounds.width <= vp.width + 1 && bounds.y + bounds.height <= vp.height + 1
    assert(framesSeen.includes('walk1') && framesSeen.includes('walk2'), `${key} 应看到 walk1/walk2 两帧：${framesSeen.join(',')}`)
    assert(reversals === 0, `${key} 散步出现反向抖动：reversals=${reversals}, maxStepBack=${maxStepBack}`)
    assert(badAlternation === 0, `${key} 两帧交替异常：${badAlternation}`)
    assert(holdDurations.length >= 2, `${key} 换帧采样不足：${holdDurations.length}`)
    assert(avgHold >= 140 && avgHold <= 280, `${key} 步帧间隔应约 200ms，实际均值 ${avgHold}ms`)
    assert(samples.every((s) => s.spriteTransitionDuration === '0s' || !s.spriteTransitionDuration.includes('background-position')), `${key} 雪碧图不应有 background-position 过渡：${first.spriteTransitionDuration}`)
    assert(facingOriginOk, `${key} facing transform-origin 应落在底部 100%：${first.facingOrigin} / h=${first.rootHeight}`)
    assert(shadowDrift <= 0.5, `${key} 阴影不应随朝向偏移：drift=${shadowDrift}`)
    assert(viewportOk, `${key} 小析超出视口`)

    // 2) 打开抽屉不挤压主内容（position:fixed 浮层）
    const beforeRects = await page.evaluate(() => {
      const main = document.querySelector('.main')
      const content = document.querySelector('.content')
      const r = (el) => el ? { w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height } : null
      return { main: r(main), content: r(content) }
    })
    // 散步中的按钮持续移动，直接派发 DOM click 打开抽屉（避免 Playwright 等待元素静止）。
    await page.evaluate(() => (document.querySelector('.xiaoxi-fab'))?.click())
    await page.waitForSelector('#xiaoxi-panel', { timeout: 5000 })
    await page.waitForTimeout(250)
    const afterRects = await page.evaluate(() => {
      const main = document.querySelector('.main')
      const content = document.querySelector('.content')
      const r = (el) => el ? { w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height } : null
      return { main: r(main), content: r(content) }
    })
    const squeezeMain = beforeRects.main && afterRects.main
      ? Math.max(Math.abs(beforeRects.main.w - afterRects.main.w), Math.abs(beforeRects.main.h - afterRects.main.h))
      : 0
    const squeezeContent = beforeRects.content && afterRects.content
      ? Math.max(Math.abs(beforeRects.content.w - afterRects.content.w), Math.abs(beforeRects.content.h - afterRects.content.h))
      : 0
    assert(squeezeMain <= 0.5 && squeezeContent <= 0.5, `${key} 打开抽屉挤压主内容：main=${squeezeMain}, content=${squeezeContent}`)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)

    report.viewports[key] = {
      framesSeen,
      sampleCount: samples.length,
      reversals,
      maxStepBack: Number(maxStepBack.toFixed(2)),
      holdDurations,
      avgHoldMs: avgHold,
      badAlternation,
      spriteTransitionDuration: first.spriteTransitionDuration,
      facingOrigin: first.facingOrigin,
      rootHeight: first.rootHeight,
      shadowDrift: Number(shadowDrift.toFixed(2)),
      bounds,
      squeezeMain,
      squeezeContent,
      beforeRects,
      afterRects,
    }
    await page.screenshot({ path: `${OUT}/walk-${key}.png` })
    report.errors.push(...errors)
    await context.close()
  }

  // 3) 渐进睡眠 ZZZ / 呼吸 / 苏醒过渡（1920×1080）
  {
    const vp = { width: 1920, height: 1080 }
    const context = await browser.newContext({ viewport: vp })
    await context.addInitScript(() => {
      window.localStorage.setItem('xiaoxi.pet.patrol.v1', 'on')
      window.localStorage.setItem('xiaoxi.pet.activityMode.v1', 'rest')
    })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(`sleep: ${String(e)}`))
    await login(page)
    await closeGreeting(page)
    await page.waitForSelector('.xiaoxi-pet[data-sleeping="true"]', { timeout: 8000 })
    await page.waitForTimeout(900)
    const sleepInfo = await page.evaluate(() => {
      const pet = document.querySelector('.xiaoxi-fab__mascot .xiaoxi-pet')
      const breath = pet?.querySelector('.xiaoxi-pet__breath')
      const zzz = pet?.querySelector('[data-testid="xiaoxi-sleep-zzz"]')
      const glyphs = zzz ? [...zzz.querySelectorAll('.xiaoxi-pet__zzz-glyph')] : []
      const breathStyle = breath ? getComputedStyle(breath) : null
      return {
        frame: pet?.getAttribute('data-frame'),
        sleeping: pet?.getAttribute('data-sleeping'),
        breathClasses: breath?.className || '',
        breathAnimation: breathStyle?.animationName || '',
        breathDuration: breathStyle?.animationDuration || '',
        zzzExists: Boolean(zzz),
        glyphs: glyphs.map((el) => ({
          text: el.textContent,
          animationName: getComputedStyle(el).animationName,
          animationDuration: getComputedStyle(el).animationDuration,
          animationDelay: getComputedStyle(el).animationDelay,
          opacity: getComputedStyle(el).opacity,
        })),
      }
    })
    assert(sleepInfo.frame === 'sleep', `睡眠帧应为 sleep，实际 ${sleepInfo.frame}`)
    assert(sleepInfo.sleeping === 'true', '应标记 data-sleeping=true')
    assert(sleepInfo.breathClasses.includes('is-breathing'), `呼吸层缺少 is-breathing：${sleepInfo.breathClasses}`)
    assert(sleepInfo.breathAnimation.includes('xiaoxi-pet-breathe'), `呼吸动画未生效：${sleepInfo.breathAnimation}`)
    assert(sleepInfo.breathDuration === '3.8s', `呼吸周期应为 3.8s，实际 ${sleepInfo.breathDuration}`)
    assert(sleepInfo.zzzExists, '睡眠时应存在 ZZZ 发射器')
    assert(sleepInfo.glyphs.map((g) => g.text).join(',') === 'z,Zz,Zzz', `ZZZ 渐进字形不正确：${sleepInfo.glyphs.map((g) => g.text).join(',')}`)
    assert(sleepInfo.glyphs.length <= 3, 'ZZZ 活动粒子不超过 3 个')
    assert(sleepInfo.glyphs.every((g) => g.animationName.includes('xiaoxi-sleep-z') && g.animationDuration === '4.2s'), 'ZZZ 粒子应使用 4.2s 上升关键帧')
    assert(sleepInfo.glyphs[0].animationDelay !== sleepInfo.glyphs[1].animationDelay && sleepInfo.glyphs[1].animationDelay !== sleepInfo.glyphs[2].animationDelay, `ZZZ 粒子应错峰出现：${sleepInfo.glyphs.map((g) => g.animationDelay).join(',')}`)
    await page.screenshot({ path: `${OUT}/sleep-zzz-1920x1080.png` })

    // 唤醒：右键菜单关闭“休息模式”，应短暂出现 is-waking 哈欠过渡并清理 ZZZ
    await page.locator('.xiaoxi-fab').click({ button: 'right' })
    await page.waitForSelector('.xiaoxi-pet-menu [data-action="rest"]', { timeout: 3000 })
    await page.locator('.xiaoxi-pet-menu [data-action="rest"]').click()
    await page.waitForSelector('.xiaoxi-pet__breath.is-waking', { timeout: 1200 })
    const wakeInfo = await page.evaluate(() => {
      const pet = document.querySelector('.xiaoxi-fab__mascot .xiaoxi-pet')
      const breath = pet?.querySelector('.xiaoxi-pet__breath')
      return {
        waking: pet?.getAttribute('data-waking'),
        frame: pet?.getAttribute('data-frame'),
        breathClasses: breath?.className || '',
        yawnVisible: Boolean(pet?.querySelector('[data-testid="xiaoxi-pet-yawn"]')),
        zzzGone: !pet?.querySelector('[data-testid="xiaoxi-sleep-zzz"]'),
      }
    })
    await page.screenshot({ path: `${OUT}/wake-yawn-1920x1080.png` })
    await page.waitForTimeout(700)
    const afterWake = await page.evaluate(() => {
      const pet = document.querySelector('.xiaoxi-fab__mascot .xiaoxi-pet')
      const breath = pet?.querySelector('.xiaoxi-pet__breath')
      return {
        waking: pet?.getAttribute('data-waking'),
        frame: pet?.getAttribute('data-frame'),
        breathClasses: breath?.className || '',
        yawnGone: !pet?.querySelector('[data-testid="xiaoxi-pet-yawn"]'),
        zzzGone: !pet?.querySelector('[data-testid="xiaoxi-sleep-zzz"]'),
      }
    })
    assert(wakeInfo.waking === 'true', `苏醒时应标记 data-waking=true：${JSON.stringify(wakeInfo)}`)
    assert(wakeInfo.breathClasses.includes('is-waking'), `苏醒过渡动画类缺失：${wakeInfo.breathClasses}`)
    assert(wakeInfo.yawnVisible, '苏醒过渡应显示哈欠提示')
    assert(wakeInfo.zzzGone, '醒来后 ZZZ 应立即移除')
    assert(afterWake.waking === 'false', `520ms 后应结束苏醒态：${JSON.stringify(afterWake)}`)
    assert(afterWake.breathClasses.includes('is-breathing') === false, `醒来后不应继续呼吸睡眠动画：${afterWake.breathClasses}`)
    assert(afterWake.yawnGone && afterWake.zzzGone, '醒来后过渡元素应清理')
    report.sleep = { sleepInfo, wakeInfo, afterWake }
    report.errors.push(...errors)
    await context.close()
  }

  writeFileSync(`${OUT}/result.json`, JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
  if (report.errors.length) throw new Error(`页面脚本错误：${report.errors.join('; ')}`)
  await browser.close()
} catch (err) {
  try { await browser.close() } catch { /* ignore */ }
  console.error(err)
  process.exit(1)
}