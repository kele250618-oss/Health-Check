// Edge + Vite 实页。仅浏览器上下文使用虚构学生与内存接口，不向开发库写会话或互动。
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const out = fileURLToPath(new URL('../../frontend/.tmp-build/patrol-check/', import.meta.url))
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})
const report = []
try {
  for (const [width, height] of [[1280,720],[1440,900],[390,844]]) {
    const page = await browser.newPage({ viewport: {width,height}, reducedMotion: 'no-preference' })
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0,160)) })
    await page.route(url => url.pathname.startsWith('/api/'), route => {
      if (route.request().resourceType() === 'eventsource') return route.fulfill({ status: 204 })
      const path = new URL(route.request().url()).pathname
      const json = path.endsWith('/me') ? { id: 777, role:'STUDENT', login:'pet_fixture', displayName:'虚构学生', mustChangePassword:false }
        : path.endsWith('/csrf') ? { token:'fixture', headerName:'X-XSRF-TOKEN' }
        : path.endsWith('/assistant/status') ? { enabled:true }
        : path.endsWith('/pet/state') ? { persisted:false, intimacy:0 }
        : path.endsWith('/daily-summary') ? { consents:{}, training3d:{}, diet3d:{}, todaySessions:[], notices:[], unreadNotifications:0 }
        : path.endsWith('/weather') ? { degraded:true, source:'DEMO', demo:true }
        : []
      return route.fulfill({json})
    })
    await page.addInitScript(() => {
      localStorage.setItem('xiaoxi.pet.patrol.v1','on')
      localStorage.setItem('xiaoxi.pet.debug.v1','1')
      localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1','sport')
      localStorage.setItem('xiaoxi.pet.wardrobeManual.v1','1')
    })
    await page.goto('http://127.0.0.1:5173/student/history')
    const fab = page.locator('.xiaoxi-fab')
    try {
      await page.waitForFunction(() => window.__xiaoxiPetLiving?.engine?.getSnapshot().patrolAtlasReady, null, {timeout:15000})
      const close = page.locator('.xiaoxi-greeting__close').first()
      if (await close.isVisible()) await close.click()
      await page.mouse.move(1,1)
      await page.waitForFunction(() => window.__xiaoxiPetLiving.engine.getSnapshot().patrolState === 'walk')
      const trace = await page.evaluate(async () => {
        const el = document.querySelector('.xiaoxi-fab')
        const main = document.querySelector('.main')
        const left = innerWidth < 768 ? 0 : main.getBoundingClientRect().left
        const d = window.__xiaoxiPetLiving
        const turns = [], steps = new Set(), faults = new Set()
        const started = performance.now()
        let min = Infinity, max = -Infinity, top = null, lastX = null, jump = 0, samples = 0
        do {
          await new Promise(requestAnimationFrame)
          const s = d.engine.getSnapshot()
          const box = el.getBoundingClientRect()
          if (top === null) top = box.bottom
          if (Math.abs(box.bottom - top) > 0.51) faults.add('baseline')
          if (box.x < left + 11.49 || box.right > innerWidth - 11.49) faults.add('bounds')
          if (Math.abs(box.x - s.patrolX) > 0.6) faults.add('hitbox')
          min = Math.min(min,box.left)
          max = Math.max(max,box.left)
          if (lastX != null) jump = Math.max(jump,Math.abs(box.x-lastX))
          lastX = box.x
          samples++
          // 每帧整幅清屏（逻辑×DPR）、上下文状态复位、取整目标矩形：任一不满足即记为故障。
          if (s.patrolClearRect && (s.patrolClearRect.width !== s.canvasWidth || s.patrolClearRect.height !== s.canvasHeight)) faults.add('clear-rect')
          if (s.patrolRenderAlpha !== 1 || s.patrolRenderComposite !== 'source-over') faults.add('ctx-reset')
          if (s.patrolDrawRect && !s.patrolDrawRect.integerAligned) faults.add('subpixel')
          if (s.patrolState === 'walk') {
            steps.add(s.patrolDrawPose)
            if (!/^walk_[rl]_[123]$/.test(s.patrolDrawPose)) faults.add('walk-frame')
            if (s.patrolStateId !== (s.direction > 0 ? 'WALK_RIGHT' : 'WALK_LEFT')) faults.add('walk-state')
            if (s.patrolFrameGuardOk === false) faults.add('guard')
          }
          if (s.patrolDrawPose && Math.abs(s.y - box.bottom) > 1) faults.add('canvas feet')
          if (s.turnFrame) {
            if (!/^(bump_[rl]_(brake|pivot)|turn_front|turn_[rl])$/.test(s.turnFrame)) faults.add('turn-frame')
            if (s.patrolStateId !== 'BUMP_TURN_LEFT' && s.patrolStateId !== 'BUMP_TURN_RIGHT') faults.add('turn-state')
            if (s.vx || s.patrolMirror || s.turnFrame !== s.patrolDrawPose) faults.add('turn')
            if (s.patrolFrameGuardOk === false) faults.add('guard')
            if (turns.at(-1) !== s.turnFrame) turns.push(s.turnFrame)
          }
          if (turns.length >= 8 && !s.turnFrame && steps.size >= 3) break
        } while (performance.now() - started < 60000)
        return { min, max, left, minX:d.minX, maxX:d.maxX, top, jump, samples, steps:[...steps], turns, faults:[...faults] }
      })
      console.log(width,JSON.stringify(trace))
      assert.deepEqual(trace.faults,[])
      // 普通散步严格 3 帧循环（左 3 + 右 3，双向各 3 帧）；不应出现第 4 拍或 bump/turn 混帧。
      assert.ok(trace.jump < 6)
      assert.equal([...new Set(trace.steps)].length, 6)
      assert.ok(trace.steps.every(k => /^walk_[rl]_[123]$/.test(k)))
      assert.equal(trace.steps.filter(k => k.startsWith('walk_l_')).length, 3)
      assert.equal(trace.steps.filter(k => k.startsWith('walk_r_')).length, 3)
      const l = ['bump_l_brake','bump_l_pivot','turn_front','turn_r']
      const r = ['bump_r_brake','bump_r_pivot','turn_front','turn_l']
      assert.deepEqual(trace.turns,trace.turns[0] === l[0] ? [...l,...r] : [...r,...l])
      // 暂停清屏验证：点击 FAB 打开 AI 抽屉（drawerOpen → Canvas 暂停）后，整幅画布必须完全透明、无上一帧残留。
      let box = await fab.boundingBox()
      await page.mouse.click(box.x+box.width/2, box.y+box.height/2)
      await page.waitForTimeout(500)
      const paused = await page.evaluate(() => {
        const s = window.__xiaoxiPetLiving.engine.getSnapshot()
        const canvas = document.querySelector('.xiaoxi-living__canvas')
        let nonTransparent = -1
        if (canvas) {
          const ctx = canvas.getContext('2d')
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
          nonTransparent = 0
          for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) nonTransparent += 1
        }
        return { hidden: s.hidden, patrolDrawRect: s.patrolDrawRect, canvasFound: !!canvas, nonTransparent }
      })
      console.log(width,'paused',JSON.stringify(paused))
      assert.equal(paused.hidden, true)
      assert.equal(paused.patrolDrawRect, null)
      assert.ok(paused.canvasFound && paused.nonTransparent === 0, '暂停后画布仍有残留像素：'+JSON.stringify(paused))
      await page.locator('[aria-label="关闭小析助手"]').click()
      await page.waitForTimeout(350)
      await page.mouse.move(1,1)
      const outfits = []
      for (const outfit of ['casual','study','rest','sport']) {
        const box = await fab.boundingBox()
        await page.mouse.click(box.x+box.width/2,box.y+box.height/2,{button:'right'})
        await page.locator('[data-action="outfit"]').click({timeout:4000})
        await page.locator('.xiaoxi-pet-menu__outfit[data-outfit="'+outfit+'"]').click({timeout:4000})
        await page.mouse.move(1,1)
        await page.waitForFunction(id => {
          const s = window.__xiaoxiPetLiving.engine.getSnapshot()
          return document.querySelector('.xiaoxi-fab').dataset.petOutfit === id && s.patrolState === 'walk'
            && (id === 'sport' ? s.patrolAtlasReady && /^walk_[lr]_/.test(s.pose) : !s.patrolAtlasReady && /^walk_[1234]$/.test(s.pose))
        },outfit,{timeout:6000})
        await page.waitForTimeout(300)
        await page.screenshot({path:out+width+'-'+outfit+'.png'})
        outfits.push(outfit)
      }
      assert.deepEqual(errors,[])
      report.push({width,height,trace,outfits,errors})
      console.log(width,outfits,'errors',errors.length)
    } catch(e) {
      console.log('browser errors',errors.slice(0,5),await page.evaluate(()=>window.__xiaoxiPetLiving?.engine?.getSnapshot()))
      await page.screenshot({path:out+width+'-failed.png'})
      throw e
    } finally {await page.close()}
  }
} finally {
  writeFileSync(out+'edge.json',JSON.stringify(report,null,2))
  await browser.close()
}
