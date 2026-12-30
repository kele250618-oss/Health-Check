// 小析桌宠 64 帧：1280×720 / 1920×1080 散步无鬼畜 + 三层缩放/地面锚点/朝向 + 三阶段拿出被子睡眠 + 渐进 ZZZ + 唤醒收被 + 抽屉不挤压
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-pet-64-sleep-walk-20261230')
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
    page.on('console', (msg) => {
      // 登录页首次请求 /api 的 401 属预期，不计为页面脚本错误。
      if (msg.type() === 'error' && !msg.text().includes('401')) errors.push(`${key} console: ${msg.text()}`)
    })
    await login(page)
    await closeGreeting(page)
    await page.waitForSelector('.xiaoxi-fab--walking', { timeout: 8000 })
    await page.waitForTimeout(200)

    // 1) 散步稳定采样（40ms 间隔，1.4s）
    const samples = []
    for (let i = 0; i < 35; i++) {
      await page.waitForTimeout(40)
      samples.push(await page.evaluate(() => {
        const fabEl = document.querySelector('.xiaoxi-fab')
        const root = document.querySelector('.xiaoxi-fab__mascot .xiaoxi-pet')
        const facing = root?.querySelector('.xiaoxi-pet__facing')
        const stage = root?.querySelector('.xiaoxi-pet__stage')
        const gait = root?.querySelector('.xiaoxi-pet__gait')
        const shadow = root?.querySelector('.xiaoxi-pet__shadow')
        const img = root?.querySelector('img.xiaoxi-pet__frame')
        const rootRect = root?.getBoundingClientRect()
        const shadowRect = shadow?.getBoundingClientRect()
        const facingStyle = facing ? getComputedStyle(facing) : null
        const imgStyle = img ? getComputedStyle(img) : null
        return {
          t: performance.now(),
          frame: root?.getAttribute('data-frame') || '',
          stage: root?.getAttribute('data-sleep-stage') || '',
          fabLeft: parseFloat(fabEl?.style.left || '0'),
          direction: fabEl?.getAttribute('data-direction') || root?.getAttribute('data-direction') || '',
          facing: root?.getAttribute('data-facing') || '',
          facingTransform: facingStyle?.transform || '',
          facingOrigin: facingStyle?.transformOrigin || '',
          facingClass: facing?.className || '',
          stageClass: stage?.className || '',
          gaitTransform: gait ? gait.style.transform : '',
          rootHeight: rootRect?.height || 0,
          rootCenter: rootRect ? rootRect.left + rootRect.width / 2 : 0,
          shadowCenter: shadowRect ? shadowRect.left + shadowRect.width / 2 : 0,
          shadowScale: shadow ? getComputedStyle(shadow).getPropertyValue('--xiaoxi-shadow-scale').trim() : '',
          imgSrc: img?.getAttribute('src') || '',
          imgTransition: imgStyle?.transitionDuration || '',
          imgAnimation: imgStyle?.animationName || '',
          petDisplay: root ? getComputedStyle(root).display : '',
        }
      }))
    }

    const walkFrames = samples.map((s) => s.frame).filter((f) => f.startsWith('walk_') || f.startsWith('run_'))
    const framesSeen = [...new Set(samples.map((s) => s.frame))]
    const walkSeen = [...new Set(walkFrames)]
    const movingSamples = samples.filter((s) => s.frame.startsWith('walk_'))
    let reversals = 0
    let prevSign = 0
    for (let i = 1; i < samples.length; i++) {
      const dx = samples[i].fabLeft - samples[i - 1].fabLeft
      if (Math.abs(dx) < 0.25) continue
      const sign = Math.sign(dx)
      if (prevSign !== 0 && sign !== prevSign) reversals++
      prevSign = sign
    }
    const holdDurations = []
    let prevFrame = null
    let lastChangeAt = null
    for (const s of samples) {
      if (!s.frame.startsWith('walk_')) continue
      if (prevFrame === null) {
        lastChangeAt = s.t
      } else if (s.frame !== prevFrame) {
        holdDurations.push(Number((s.t - lastChangeAt).toFixed(1)))
        lastChangeAt = s.t
      }
      prevFrame = s.frame
    }
    const avgHold = holdDurations.length
      ? Number((holdDurations.reduce((a, b) => a + b, 0) / holdDurations.length).toFixed(1))
      : 0

    const first = samples[0]
    const facingOriginY = first.facingOrigin ? parseFloat(first.facingOrigin.split(' ')[1]) : NaN
    const facingOriginOk = Number.isFinite(facingOriginY) && Math.abs(facingOriginY - first.rootHeight) <= 1
    const shadowDrift = Math.max(...samples.map((s) => Math.abs(s.shadowCenter - s.rootCenter)))
    const facingConsistent = samples.every((s) => {
      const isLoco = s.frame.startsWith('walk_') || s.frame.startsWith('run_')
      if (!isLoco) return s.facing === 'right' && !s.facingClass.includes('is-flipped')
      const shouldFlip = s.direction === 'left'
      const flipped = s.facingClass.includes('is-flipped') || /matrix\(-1/.test(s.facingTransform)
      return shouldFlip ? flipped : !flipped
    })
    const stageNeverFlipped = samples.every((s) => !s.stageClass.includes('is-flipped'))
    const shadowScaleSeen = [...new Set(movingSamples.map((s) => s.shadowScale).filter(Boolean))]
    const gaitPoseSeen = [...new Set(movingSamples.map((s) => s.gaitTransform).filter((v) => v && v !== 'none'))]
    const bounds = await page.locator('.xiaoxi-fab').boundingBox()
    const viewportOk = bounds && bounds.x >= 0 && bounds.x + bounds.width <= vp.width + 1 && bounds.y + bounds.height <= vp.height + 1

    assert(walkSeen.length >= 2, `${key} 应看到至少 2 个 walk_ 步帧：${framesSeen.join(',')}`)
    assert(walkSeen.every((f) => ['walk_1', 'walk_2', 'walk_3', 'walk_4'].includes(f)), `${key} 出现非法步帧：${walkSeen.join(',')}`)
    assert(reversals === 0, `${key} 散步出现反向抖动：reversals=${reversals}`)
    assert(holdDurations.length >= 2, `${key} 步帧轮换采样不足：${holdDurations.length}`)
    assert(avgHold >= 120 && avgHold <= 300, `${key} 步帧间隔应约 180ms（含 40ms 采样误差）：实际 ${avgHold}ms`)
    assert(samples.every((s) => s.imgTransition === '0s'), `${key} 帧层不应有 CSS 过渡：${first.imgTransition}`)
    assert(samples.every((s) => s.imgAnimation === 'none'), `${key} 帧层不应有 CSS 动画：${first.imgAnimation}`)
    assert(facingOriginOk, `${key} facing transform-origin 应锚定脚底 100%：${first.facingOrigin} / h=${first.rootHeight}`)
    assert(facingConsistent, `${key} 仅 walk/run 方向性位移应翻面，非行走/朝右不应翻面`)
    assert(stageNeverFlipped, `${key} 地面锚点 stage 不应翻转`)
    assert(shadowDrift <= 0.75, `${key} 阴影应稳定居中不随朝向偏移：drift=${shadowDrift}`)
    assert(shadowScaleSeen.length >= 2, `${key} 阴影应随步帧同步压缩：${shadowScaleSeen.join(',')}`)
    assert(gaitPoseSeen.length >= 2, `${key} 步态层应有不同重心姿态：${gaitPoseSeen.join(' | ')}`)
    assert(viewportOk, `${key} 小析超出视口`)

    // 2) 打开抽屉不挤压主内容（position:fixed 浮层）
    const beforeRects = await page.evaluate(() => {
      const main = document.querySelector('.main')
      const content = document.querySelector('.content')
      const r = (el) => el ? { w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height } : null
      return { main: r(main), content: r(content) }
    })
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
      walkSeen,
      sampleCount: samples.length,
      reversals,
      holdDurations,
      avgHoldMs: avgHold,
      facingOrigin: first.facingOrigin,
      rootHeight: first.rootHeight,
      shadowDrift: Number(shadowDrift.toFixed(2)),
      shadowScaleSeen,
      gaitPoseSeen,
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

  // 3) 三阶段拿出被子睡眠 → 渐进 ZZZ → 呼吸 → 唤醒收被/哈欠（1920×1080，通过右键菜单手动触发以完整观察阶段）
  {
    const vp = { width: 1920, height: 1080 }
    const context = await browser.newContext({ viewport: vp })
    await context.addInitScript(() => {
      window.localStorage.setItem('xiaoxi.pet.patrol.v1', 'on')
    })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(`sleep: ${String(e)}`))
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !msg.text().includes('401')) errors.push(`sleep console: ${msg.text()}`)
    })
    await login(page)
    await closeGreeting(page)
    await page.waitForSelector('.xiaoxi-fab', { timeout: 8000 })
    await page.waitForTimeout(300)

    const dispatchContextMenu = async () => {
      await page.evaluate(() => {
        const el = document.querySelector('.xiaoxi-fab')
        const rect = el?.getBoundingClientRect()
        el?.dispatchEvent(new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          button: 2,
          clientX: rect ? rect.left + rect.width / 2 : 200,
          clientY: rect ? rect.top + rect.height / 2 : 200,
        }))
      })
    }
    await dispatchContextMenu()
    await page.waitForSelector('.xiaoxi-pet-menu [data-action="rest"]', { timeout: 3000 })
    const restMenuText = await page.locator('.xiaoxi-pet-menu [data-action="rest"]').innerText()
    assert(restMenuText.includes('拿出被子睡觉'), `右键菜单应显示「拿出被子睡觉」：${restMenuText}`)
    await page.locator('.xiaoxi-pet-menu [data-action="rest"]').click()

    const timeline = []
    let capturedDeployShot = false
    let capturedTuckShot = false
    for (let i = 0; i < 28; i++) {
      await page.waitForTimeout(50)
      const snap = await page.evaluate(() => {
        const pet = document.querySelector('.xiaoxi-fab__mascot .xiaoxi-pet')
        const blanket = pet?.querySelector('.xiaoxi-pet__blanket')
        const pillow = pet?.querySelector('.xiaoxi-pet__pillow')
        const zzz = pet?.querySelector('[data-testid="xiaoxi-sleep-zzz"]')
        return {
          t: Math.round(performance.now()),
          stage: pet?.getAttribute('data-sleep-stage') || '',
          frame: pet?.getAttribute('data-frame') || '',
          sleeping: pet?.getAttribute('data-sleeping') || '',
          blanket: Boolean(blanket),
          blanketClass: blanket?.getAttribute('class') || '',
          pillow: Boolean(pillow),
          zzz: Boolean(zzz),
        }
      })
      timeline.push(snap)
      if (snap.stage === 'deploy_prop' && snap.blanket && snap.pillow && !capturedDeployShot) {
        await page.screenshot({ path: `${OUT}/sleep-stage1-deploy-1920x1080.png` })
        capturedDeployShot = true
      }
      if (snap.stage === 'tuck_in' && !capturedTuckShot) {
        await page.screenshot({ path: `${OUT}/sleep-stage2-tuck-1920x1080.png` })
        capturedTuckShot = true
      }
      if (snap.stage === 'sleeping' && snap.zzz) break
    }
    const stagesSeen = [...new Set(timeline.map((s) => s.stage))]
    assert(stagesSeen.includes('deploy_prop'), `睡眠应经过 deploy_prop 阶段：${stagesSeen.join(',')}`)
    assert(stagesSeen.includes('tuck_in'), `睡眠应经过 tuck_in 阶段：${stagesSeen.join(',')}`)
    assert(stagesSeen.includes('sleeping'), `睡眠应进入 sleeping 阶段：${stagesSeen.join(',')}`)
    assert(timeline.some((s) => s.blanket && s.pillow), '躺下时应出现被子与枕头道具')
    assert(timeline.filter((s) => s.stage !== 'sleeping').every((s) => !s.zzz), 'ZZZ 只应在 sleeping 阶段出现')

    await page.waitForTimeout(400)
    const sleepInfo = await page.evaluate(() => {
      const pet = document.querySelector('.xiaoxi-fab__mascot .xiaoxi-pet')
      const breath = pet?.querySelector('.xiaoxi-pet__breath')
      const zzz = pet?.querySelector('[data-testid="xiaoxi-sleep-zzz"]')
      const glyphs = zzz ? [...zzz.querySelectorAll('.xiaoxi-pet__zzz-glyph')] : []
      const breathStyle = breath ? getComputedStyle(breath) : null
      const blanket = pet?.querySelector('.xiaoxi-pet__blanket')
      const blankStyle = blanket ? getComputedStyle(blanket) : null
      return {
        frame: pet?.getAttribute('data-frame'),
        sleeping: pet?.getAttribute('data-sleeping'),
        stage: pet?.getAttribute('data-sleep-stage'),
        breathClasses: breath?.className || '',
        breathAnimation: breathStyle?.animationName || '',
        breathDuration: breathStyle?.animationDuration || '',
        blanketVisible: Boolean(blanket) && Number(blankStyle?.opacity || '0') > 0.85,
        zzzExists: Boolean(zzz),
        glyphs: glyphs.map((el) => ({
          text: el.textContent,
          animationName: getComputedStyle(el).animationName,
          animationDuration: getComputedStyle(el).animationDuration,
          animationDelay: getComputedStyle(el).animationDelay,
        })),
      }
    })
    assert(sleepInfo.frame === 'sleep_pillow' || sleepInfo.frame === 'nod_doze' || sleepInfo.frame === 'sleep_blanket', `睡眠帧应为 sleep_*：${sleepInfo.frame}`)
    assert(sleepInfo.sleeping === 'true', '应标记 data-sleeping=true')
    assert(sleepInfo.stage === 'sleeping', `应处于 sleeping 阶段：${sleepInfo.stage}`)
    assert(sleepInfo.blanketVisible, '睡眠时被子应完全展开可见')
    assert(sleepInfo.breathClasses.includes('is-breathing'), `呼吸层缺少 is-breathing：${sleepInfo.breathClasses}`)
    assert(sleepInfo.breathAnimation.includes('xiaoxi-pet-breathe'), `呼吸动画未生效：${sleepInfo.breathAnimation}`)
    assert(sleepInfo.breathDuration === '4.8s', `睡眠深慢呼吸周期应为 4.8s，实际 ${sleepInfo.breathDuration}`)
    assert(sleepInfo.zzzExists, '睡眠 sleeping 阶段应存在 ZZZ 发射器')
    assert(sleepInfo.glyphs.map((g) => g.text).join(',') === 'z,Zz,Zzz', `ZZZ 渐进字形不正确：${sleepInfo.glyphs.map((g) => g.text).join(',')}`)
    assert(sleepInfo.glyphs.length <= 3, 'ZZZ 活动粒子不超过 3 个')
    assert(sleepInfo.glyphs.every((g) => g.animationName.includes('xiaoxi-sleep-z') && g.animationDuration === '4.2s'), 'ZZZ 粒子应使用 4.2s 上升关键帧')
    assert(sleepInfo.glyphs[0].animationDelay !== sleepInfo.glyphs[1].animationDelay && sleepInfo.glyphs[1].animationDelay !== sleepInfo.glyphs[2].animationDelay, 'ZZZ 粒子应错峰出现')
    await page.screenshot({ path: `${OUT}/sleep-stage3-zzz-1920x1080.png` })

    // 4) 唤醒：右键关闭「拿出被子睡觉」→ 250ms 折叠被子 + 520ms 哈欠过渡并清理 ZZZ
    await dispatchContextMenu()
    await page.waitForSelector('.xiaoxi-pet-menu [data-action="rest"]', { timeout: 3000 })
    await page.locator('.xiaoxi-pet-menu [data-action="rest"]').click()
    await page.waitForSelector('.xiaoxi-pet__breath.is-waking', { timeout: 1200 })
    const wakeInfo = await page.evaluate(() => {
      const pet = document.querySelector('.xiaoxi-fab__mascot .xiaoxi-pet')
      const breath = pet?.querySelector('.xiaoxi-pet__breath')
      const blanket = pet?.querySelector('.xiaoxi-pet__blanket')
      return {
        waking: pet?.getAttribute('data-waking'),
        frame: pet?.getAttribute('data-frame'),
        stage: pet?.getAttribute('data-sleep-stage'),
        breathClasses: breath?.className || '',
        blanketDismissing: Boolean(blanket && blanket.classList.contains('is-dismissing')),
        yawnVisible: Boolean(pet?.querySelector('[data-testid="xiaoxi-pet-yawn"]')),
        zzzGone: !pet?.querySelector('[data-testid="xiaoxi-sleep-zzz"]'),
      }
    })
    await page.screenshot({ path: `${OUT}/wake-yawn-1920x1080.png` })
    await page.waitForTimeout(280)
    const afterDismiss = await page.evaluate(() => ({
      blanketGone: !document.querySelector('.xiaoxi-fab__mascot .xiaoxi-pet__blanket'),
    }))
    await page.waitForTimeout(520)
    const afterWake = await page.evaluate(() => {
      const pet = document.querySelector('.xiaoxi-fab__mascot .xiaoxi-pet')
      const breath = pet?.querySelector('.xiaoxi-pet__breath')
      return {
        waking: pet?.getAttribute('data-waking'),
        frame: pet?.getAttribute('data-frame'),
        stage: pet?.getAttribute('data-sleep-stage'),
        breathClasses: breath?.className || '',
        yawnGone: !pet?.querySelector('[data-testid="xiaoxi-pet-yawn"]'),
        zzzGone: !pet?.querySelector('[data-testid="xiaoxi-sleep-zzz"]'),
      }
    })
    assert(wakeInfo.waking === 'true', `苏醒时应标记 data-waking=true：${JSON.stringify(wakeInfo)}`)
    assert(wakeInfo.stage === 'wake', `苏醒阶段应为 wake：${wakeInfo.stage}`)
    assert(wakeInfo.breathClasses.includes('is-waking'), `苏醒过渡动画类缺失：${wakeInfo.breathClasses}`)
    assert(wakeInfo.blanketDismissing, '醒来 250ms 内应折叠被子')
    assert(wakeInfo.yawnVisible, '苏醒过渡应显示哈欠提示')
    assert(wakeInfo.zzzGone, '醒来后 ZZZ 应立即移除')
    assert(afterDismiss.blanketGone, '约 250ms 后折叠被子应移除')
    assert(afterWake.waking === 'false', `520ms 后应结束苏醒态：${JSON.stringify(afterWake)}`)
    assert(!afterWake.breathClasses.includes('is-waking'), `醒来后不应残留苏醒动画：${afterWake.breathClasses}`)
    assert(afterWake.yawnGone && afterWake.zzzGone, '醒来后过渡元素应清理')
    assert(afterWake.stage === 'awake', `苏醒结束后应回到 awake：${afterWake.stage}`)

    report.sleep = { timeline, stagesSeen, sleepInfo, wakeInfo, afterDismiss, afterWake, restMenuText }
    report.errors.push(...errors)
    await context.close()
  }

  writeFileSync(`${OUT}/result.json`, JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
  if (report.errors.length) throw new Error(`页面脚本错误：${report.errors.join('; ')}`)
  await browser.close()
} catch (err) {
  try { await browser.close() } catch { /* ignore */ }
  console.error(String(err?.stack || err))
  process.exit(1)
}