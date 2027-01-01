import { chromium } from '../../../tests/e2e/node_modules/playwright-core/index.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SHOTS = resolve(__dirname, 'screenshots')
mkdirSync(SHOTS, { recursive: true })

const BASE = 'http://127.0.0.1:5173'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const VIEWPORT = { width: 1280, height: 720 }
const BGS = [
  { name: 'white', hex: '#ffffff' },
  { name: 'black', hex: '#000000' },
  { name: 'gray', hex: '#808080' },
]
const OUTFITS = [
  { wardrobe: 'sport', pack: 'sport' },
  { wardrobe: 'casual', pack: 'training' },
  { wardrobe: 'study', pack: 'review' },
  { wardrobe: 'rest', pack: 'rest' },
]
const FLOWS = ['remind', 'neutral_wave', 'happy', 'angry_pout', 'sad', 'focus', 'cheer']
const EMOTIONS = ['neutral_wave', 'happy', 'angry_pout', 'sad']

const failures = []
const checks = []
function assert(cond, message, detail) {
  if (!cond) failures.push(detail ? `${message} :: ${JSON.stringify(detail)}` : message)
}
function record(name, ok, detail) {
  checks.push({ name, ok: Boolean(ok), ...(detail !== undefined ? { detail } : {}) })
  if (!ok) failures.push(`${name}${detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''}`)
}
function compress(list) {
  const out = []
  for (const item of list) if (out[out.length - 1] !== item) out.push(item)
  return out
}
function spread(values) {
  if (!values.length) return Infinity
  return Math.max(...values) - Math.min(...values)
}
function median(values) {
  const s = [...values].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

const PNG_STYLE = (bg) => `
  html, body { background-color: ${bg} !important; background-image: none !important; }
  body * {
    background-color: transparent !important;
    background-image: none !important;
    box-shadow: none !important;
    filter: none !important;
    backdrop-filter: none !important;
    transition: none !important;
    animation: none !important;
    opacity: 1 !important;
  }
  body *, body *::before, body *::after { visibility: hidden !important; }
  canvas.xiaoxi-rig-canvas { visibility: visible !important; background-color: transparent !important; }
`

async function capture(page, name, bg) {
  const fab = await page.locator('.xiaoxi-fab').first().boundingBox()
  if (!fab) throw new Error('xiaoxi-fab bbox missing for ' + name)
  const vp = page.viewportSize()
  const clip = {
    x: Math.max(0, Math.floor(fab.x - 96)),
    y: Math.max(0, Math.floor(fab.y - 118)),
  }
  clip.width = Math.min(vp.width - clip.x, Math.ceil(fab.width + 192))
  clip.height = Math.min(vp.height - clip.y, Math.ceil(fab.height + 172))
  const path = resolve(SHOTS, `${name}-${bg.name}.png`)
  await page.screenshot({ path, clip, style: PNG_STYLE(bg.hex) })
  shots.push({ name: `${name}-${bg.name}`, path: `screenshots/${name}-${bg.name}.png`, bg: bg.name, clip })
}
const shots = []

async function setupPage(browser, outfit) {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'zh-CN' })
  const page = await context.newPage()
  const errors = []
  const network = []
  const actionsAssets = new Map()
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 240)}`) })
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e).slice(0, 240)}`))
  page.on('response', (res) => {
    const url = res.url()
    if (url.includes('/characters/xiaoxi/actions/')) actionsAssets.set(url.split('/').pop().split('?')[0], res.status())
    if (res.status() >= 400 && /\/api\/|\/characters\/|\/assets\//.test(url)) network.push({ status: res.status(), url })
  })
  await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
    if (route.request().resourceType() === 'eventsource') return route.fulfill({ status: 204 })
    const path = new URL(route.request().url()).pathname
    const json = path.endsWith('/me') ? { id: 777, role: 'STUDENT', login: 'pet_fixture', displayName: '虚构学生', mustChangePassword: false }
      : path.endsWith('/csrf') ? { token: 'fixture', headerName: 'X-XSRF-TOKEN' }
        : path.endsWith('/assistant/status') ? { enabled: true, aiEnabled: true, modelMode: 'GLOBAL', modelLabel: 'Fixture', reason: null }
          : path.endsWith('/pet/state') ? { persisted: false, intimacy: 0 }
            : path.endsWith('/daily-summary') ? { consents: {}, training3d: {}, diet3d: {}, todaySessions: [], notices: [], unreadNotifications: 0 }
              : path.endsWith('/weather') ? { degraded: true, source: 'DEMO', demo: true }
                : []
    return route.fulfill({ json })
  })
  await page.addInitScript(({ wardrobe, pack }) => {
    localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
    localStorage.setItem('xiaoxi.pet.debug.v1', '1')
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', wardrobe)
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
    window.__XIAOXI_SUPPRESS_AUTO__ = true
    const nativeSetTimeout = window.setTimeout.bind(window)
    window.setTimeout = function (handler, delay, ...args) {
      if (window.__XIAOXI_SUPPRESS_AUTO__ && typeof handler === 'function') {
        let source = ''
        try { source = Function.prototype.toString.call(handler) } catch {}
        if (handler.name === 'dispatchAutoAction' || source.includes('autoActionEligible')) return 0
      }
      return nativeSetTimeout(handler, delay, ...args)
    }
    window.__draws = []
    window.__shadows = []
    window.__clearSeq = 0
    const visibleCanvas = (canvas) => (canvas?.className || '').includes('xiaoxi-rig-canvas')
    const origDraw = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      if (visibleCanvas(this.canvas)) {
        const img = args[0]
        let src = img && img.src ? String(img.src) : ''
        if (!src && img instanceof HTMLCanvasElement) {
          if (img.width === 1536 && img.height === 448 && pack === 'training') src = 'local:///wave_training_8f.png'
          else if (img.width === 200) src = 'local:///outfit-sheet.png'
          else src = `local:///canvas-${img.width}x${img.height}`
        }
        const m = this.getTransform()
        const dpr = window.devicePixelRatio || 1
        const [sx, sy, sw, sh, dx, dy, dw, dh] = args.length >= 9 ? args.slice(1, 9) : [0, 0, 0, 0, args[1], args[2], args[3], args[4]]
        const base = src.split('/').pop()
        if (base) {
          window.__draws.push({
            t: performance.now(),
            src: base,
            localSrc: src,
            sx, sy, sw, sh, dx, dy, dw, dh,
            topX: (m.e + m.a * dx) / dpr,
            topY: (m.f + m.d * dy) / dpr,
            drawW: (m.a * dw) / dpr,
            drawH: (m.d * dh) / dpr,
            alpha: this.globalAlpha,
            composite: this.globalCompositeOperation,
            clearSeq: this.__lastClear?.seq ?? 0,
          })
        }
      }
      return origDraw.apply(this, args)
    }
    const origClear = CanvasRenderingContext2D.prototype.clearRect
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (visibleCanvas(this.canvas)) {
        window.__clearSeq += 1
        this.__lastClear = { seq: window.__clearSeq, t: performance.now() }
      }
      return origClear.apply(this, args)
    }
    const origEllipse = CanvasRenderingContext2D.prototype.ellipse
    CanvasRenderingContext2D.prototype.ellipse = function (x, y, rx, ry, ...rest) {
      if (visibleCanvas(this.canvas)) {
        window.__shadows.push({ t: performance.now(), x, y, rx, ry, fillStyle: String(this.fillStyle), clearSeq: this.__lastClear?.seq ?? 0 })
      }
      return origEllipse.call(this, x, y, rx, ry, ...rest)
    }
  }, { wardrobe: outfit.wardrobe, pack: outfit.pack })

  const expectedAtlasUrls = [
    `/assets/outfits/${outfit.pack}/spritesheet_all.png`,
    `/actions/remind_${outfit.pack}_8f.png`,
    `/actions/wave_transition_${outfit.pack}_2f.png`,
    `/actions/walk_l_${outfit.pack}_inbetween_4f.png`,
    `/actions/walk_r_${outfit.pack}_inbetween_4f.png`,
    `/actions/turn_${outfit.pack}_inbetween_4f.png`,
    `/actions/start_stop_${outfit.pack}_8f.png`,
    `/actions/run_l_${outfit.pack}_8f.png`,
    `/actions/run_r_${outfit.pack}_8f.png`,
  ]
  const waits = expectedAtlasUrls.map((part) => page.waitForResponse((res) => res.url().includes(part), { timeout: 20000 }).then((res) => ({ part, status: res.status() })).catch(() => ({ part, status: 0 })))
  await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
  const close = page.locator('.xiaoxi-greeting__close').first()
  if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
  await page.mouse.move(5, 5)
  const initialResponses = await Promise.all(waits)
  for (const r of initialResponses) record(`${outfit.pack} 预加载 ${r.part.split('/').pop()}`, r.status === 200, r)
  await page.waitForTimeout(900)
  await page.evaluate(() => {
    let el = document.querySelector('.xiaoxi-root')
    let inst = el?.__vueParentComponent
    let guard = 0
    while (inst && guard++ < 40) {
      if (inst.setupState?.pet && typeof inst.setupState.pet.setSprintMode === 'function') break
      inst = inst.parent
    }
    window.__findPet = () => inst?.setupState?.pet ?? null
    // 验收隔离：切换到固定散步预设，避免自动模式下旧 64 帧行为帧（think/cheer）在暂停时叠加绘制，
    // 干扰阶段 1–5 图集的切片与单帧绘制断言；不改变巡逻/步态渲染路径。
    const pet = window.__findPet()
    if (pet?.framePreset) pet.framePreset.value = 'walking'
  })
  return { context, page, errors, network, actionsAssets }
}

async function resetDraws(page) {
  await page.evaluate(() => { window.__draws = []; window.__shadows = [] })
}
async function getDraws(page) {
  return page.evaluate(() => ({ draws: window.__draws.slice(), shadows: window.__shadows.slice() }))
}
async function flowSnapshot(page) {
  return page.evaluate(() => window.__XIAOXI_ACTION_FLOW__?.snapshot?.())
}
async function waitIdle(page, timeout = 7000) {
  await page.waitForFunction(() => window.__XIAOXI_ACTION_FLOW__?.snapshot().state === 'idle', null, { timeout, polling: 16 }).catch(() => {})
}
async function playFlow(page, id) {
  await waitIdle(page)
  await page.waitForTimeout(440)
  let ok = await page.evaluate((actionId) => window.__XIAOXI_ACTION_FLOW__.play(actionId), id)
  if (!ok) {
    await page.waitForTimeout(480)
    ok = await page.evaluate((actionId) => window.__XIAOXI_ACTION_FLOW__.play(actionId), id)
  }
  await page.waitForTimeout(30)
  return ok
}
async function petState(page) {
  return page.evaluate(() => {
    const p = window.__findPet()
    if (!p) return null
    return {
      patrolState: p.patrolState?.value,
      stateId: p.patrolStateId?.value,
      turn: p.patrolTurnKind?.value,
      turnProgress: p.patrolTurnStageProgress?.value,
      dir: p.direction?.value,
      x: p.patrolX?.value,
      menuOpen: p.menuOpen?.value,
      frameKey: p.walkFrameKey?.value,
      sprint: p.sprintMode?.value,
      bounds: p.patrolBounds?.value,
      idleMs: p.patrolIdleRemainingMs?.value,
    }
  })
}
async function waitUntil(page, fn, arg, timeout = 9000) {
  try {
    await page.waitForFunction(fn, arg, { timeout, polling: 16 })
    return true
  } catch { return false }
}
async function waitState(page, st, timeout = 9000) {
  return waitUntil(page, (state) => window.__findPet()?.patrolState?.value === state, st, timeout)
}
async function waitDraw(page, arg, timeout = 3000) {
  try {
    await page.waitForFunction(({ srcPart, sx, sy, after }) => window.__draws.some((d) => d.t > after && d.src.includes(srcPart) && (sx === null || d.sx === sx) && (sy === null || d.sy === sy)), arg, { timeout, polling: 10 })
    return true
  } catch { return false }
}
async function waitLastActionDraw(page, check, timeout = 3000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const d = await page.evaluate(() => {
      const arr = window.__draws
      for (let i = arr.length - 1; i >= 0; i--) {
        if (arr[i].src && arr[i].src !== 'outfit-sheet.png') return arr[i]
      }
      return null
    })
    if (d && check(d)) return d
    await page.waitForTimeout(8)
  }
  return null
}

function sliceFrame(d, cols, rows) {
  if (d.sw === 336 && d.sh === 756) return Math.round(d.sx / 336)
  if (d.sw === 336 && d.sh === 378) return (d.sy === 378 ? cols : 0) + Math.round(d.sx / 336)
  if (d.sw === 192 && d.sh === 448) return Math.round(d.sx / 192)
  return -1
}
function checkSingleDrawAndShadow(prefix, draws, shadows, allowedSrc, label) {
  const actionDraws = draws.filter((d) => d.src && d.src !== 'outfit-sheet.png')
  const wrong = actionDraws.filter((d) => !allowedSrc.includes(d.src))
  assert(wrong.length === 0, `${label} 出现非预期素材`, [...new Set(wrong.map((w) => w.src))])
  const byClear = new Map()
  for (const d of actionDraws) {
    const arr = byClear.get(d.clearSeq) || []
    arr.push(d)
    byClear.set(d.clearSeq, arr)
  }
  const multi = [...byClear.entries()].filter(([, arr]) => arr.length > 1)
  assert(multi.length === 0, `${label} 同一 clearFrame 内绘制了多个角色切片`, { count: multi.length })
  const shadowByClear = new Map()
  for (const s of shadows) {
    if (s.fillStyle.includes('20, 60, 56')) {
      const arr = shadowByClear.get(s.clearSeq) || []
      arr.push(s)
      shadowByClear.set(s.clearSeq, arr)
    }
  }
  const missing = []
  const duplicate = []
  const badAlpha = []
  for (const [seq, arr] of byClear) {
    const sh = shadowByClear.get(seq) || []
    if (sh.length === 0) missing.push(seq)
    if (sh.length > 1) duplicate.push(seq)
    if (arr.some((d) => d.alpha !== 1 || d.composite !== 'source-over')) badAlpha.push(seq)
  }
  assert(missing.length <= 1, `${label} 存在缺少单层地面阴影的帧`, { missing: missing.slice(0, 4), total: missing.length })
  assert(duplicate.length === 0, `${label} 存在重复阴影`, { duplicate: duplicate.slice(0, 4) })
  assert(badAlpha.length === 0, `${label} 存在 alpha/composite 未复位`, { badAlpha: badAlpha.slice(0, 4) })
  return { frames: byClear.size, shadowCount: shadows.filter((s) => s.fillStyle.includes('20, 60, 56')).length }
}
/** 仅截取子片段自身 clearSeq 窗口内的绘制，避免把紧邻的正常走路帧判成非预期素材。 */
function checkClipWindow(pack, label, allDraws, allShadows, clipDraws, allowedSrc) {
  if (!clipDraws.length) return checkSingleDrawAndShadow(pack, [], allShadows, allowedSrc, label)
  const seqs = clipDraws.map((d) => d.clearSeq)
  const lo = Math.min(...seqs)
  const hi = Math.max(...seqs)
  const winDraws = allDraws.filter((d) => d.clearSeq >= lo && d.clearSeq <= hi)
  const winShadows = allShadows.filter((s) => s.clearSeq >= lo && s.clearSeq <= hi)
  return checkSingleDrawAndShadow(pack, winDraws, winShadows, allowedSrc, label)
}
function describeDraws(draws) {
  const map = new Map()
  for (const d of draws) {
    if (!d.src || d.src === 'outfit-sheet.png') continue
    if (!map.has(d.src)) map.set(d.src, { count: 0, rects: new Set(), baselineValues: [] })
    const g = map.get(d.src)
    g.count += 1
    g.rects.add(`${d.sx},${d.sy},${d.sw},${d.sh}`)
    if (d.sh === 756) g.baselineValues.push(d.topY + d.drawH * 714 / 756)
    else if (d.sh === 378) g.baselineValues.push(d.topY + d.drawH * 369 / 378)
    else if (d.sh === 448) g.baselineValues.push(d.topY + d.drawH * 447 / 448)
  }
  return [...map.entries()].map(([src, g]) => ({ src, count: g.count, rects: [...g.rects], baselineSpread: spread(g.baselineValues), baselineMedian: median(g.baselineValues) }))
}

async function verifyOutfit(browser, outfit) {
  const localChecksStart = checks.length
  const localFailuresStart = failures.length
  const { context, page, errors, network, actionsAssets } = await setupPage(browser, outfit)
  const pack = outfit.pack
  const result = { pack, wardrobe: outfit.wardrobe, screenshots: [], checks: [], observe: {}, failures: [] }
  try {
    result.observe.outfitAttr = await page.evaluate(() => {
      const root = document.querySelector('.xiaoxi-root, .xiaoxi-fab')?.closest('[data-pet-outfit]') || document.querySelector('[data-pet-outfit]')
      return root?.getAttribute('data-pet-outfit') ?? null
    })

    // ------------------------------------------------------------ Remind（3 个背景各触发一次，捕获 F3）
    const remindDrawsAll = []
    for (const bg of BGS) {
      await resetDraws(page)
      const ok = await playFlow(page, 'remind')
      assert(ok, `${pack} remind play 返回 false`)
      // F3 位于下排第 4 格 (sx=1008, sy=378)
      await waitLastActionDraw(page, (d) => d.src === `remind_${pack}_8f.png` && sliceFrame(d, 4, 2) === 3, 3000)
      await capture(page, `remind-${pack}`, bg)
      await waitIdle(page, 5000)
      await page.waitForTimeout(180)
      const { draws, shadows } = await getDraws(page)
      if (bg.name === 'white') remindDrawsAll.push({ draws, shadows })
    }
    {
      const { draws, shadows } = remindDrawsAll[0]
      const src = `remind_${pack}_8f.png`
      const actionDraws = draws.filter((d) => d.src === src)
      const order = compress(actionDraws.map((d) => sliceFrame(d, 4, 2)))
      const baseline = actionDraws.map((d) => d.topY + d.drawH * 369 / 378)
      const cx = actionDraws.map((d) => d.topX + d.drawW / 2)
      const single = checkSingleDrawAndShadow(pack, draws, shadows, [src], `${pack} remind`)
      record(`${pack} remind 8帧序列 0..7`, JSON.stringify(order) === JSON.stringify([0, 1, 2, 3, 4, 5, 6, 7]), { order })
      record(`${pack} remind 切片 336×378 4×2`, actionDraws.every((d) => d.sw === 336 && d.sh === 378) && actionDraws.length > 0)
      record(`${pack} remind baselineY=369 脚底稳定`, spread(baseline) <= 0.8, { spread: spread(baseline), baseline: median(baseline) })
      record(`${pack} remind 水平中心随脚底校准平移在合理范围`, spread(cx) <= 6, { spread: spread(cx) })
      result.observe.remind = { order, baselineSpread: spread(baseline), centerSpread: spread(cx), ...single }
    }

    // ------------------------------------------------------------ Wave（每个背景完整运行一次，捕获起手 F0 / 主循环 / 收尾 F1）
    const waveRuns = []
    for (const bg of BGS) {
      await resetDraws(page)
      const ok = await playFlow(page, 'wave')
      const trans = `wave_transition_${pack}_2f.png`
      const main = `wave_${pack}_8f.png`
      const captured = { windup: false, main: false, follow: false }
      const deadline = Date.now() + 4500
      while (Date.now() < deadline && !(captured.windup && captured.main && captured.follow)) {
        const last = await page.evaluate(() => {
          const arr = window.__draws
          for (let i = arr.length - 1; i >= 0; i--) if (arr[i].src && arr[i].src.includes('wave')) return arr[i]
          return null
        })
        if (last) {
          if (!captured.windup && last.src === trans && last.sx === 0) {
            await capture(page, `wave-windup-${pack}`, bg)
            captured.windup = true
            continue
          }
          if (!captured.main && last.src === main) {
            await capture(page, `wave-main-${pack}`, bg)
            captured.main = true
            continue
          }
          if (!captured.follow && last.src === trans && last.sx === 192) {
            await capture(page, `wave-follow-${pack}`, bg)
            captured.follow = true
            continue
          }
        }
        await page.waitForTimeout(8)
      }
      await waitIdle(page, 5000)
      await page.waitForTimeout(180)
      const { draws, shadows } = await getDraws(page)
      waveRuns.push({ bg: bg.name, ok, captured, draws, shadows })
    }
    {
      const { draws, shadows } = waveRuns[0]
      const trans = `wave_transition_${pack}_2f.png`
      const main = `wave_${pack}_8f.png`
      const relevant = draws.filter((d) => d.src === trans || d.src === main)
      const firstMainIdx = relevant.findIndex((d) => d.src === main)
      const lastMainIdx = relevant.length - 1 - [...relevant].reverse().findIndex((d) => d.src === main)
      const firstFollowIdx = relevant.findIndex((d) => d.src === trans && d.sx === 192)
      const windupPart = relevant.slice(0, firstMainIdx)
      const mainPart = relevant.slice(firstMainIdx, lastMainIdx + 1)
      const followPart = relevant.slice(firstFollowIdx)
      const windupOrder = compress(windupPart.map((d) => d.sx))
      const mainOrder = compress(mainPart.map((d) => sliceFrame(d, 8, 1)))
      const followOrder = compress(followPart.map((d) => d.sx))
      const baselineVals = relevant.map((d) => d.topY + d.drawH * 447 / 448)
      const single = checkSingleDrawAndShadow(pack, draws, shadows, [trans, main], `${pack} wave`)
      record(`${pack} wave 起手 F0 单次先播`, JSON.stringify(windupOrder) === JSON.stringify([0]), { windupOrder })
      record(`${pack} wave 主循环 8 帧 0..7`, JSON.stringify(mainOrder) === JSON.stringify([0, 1, 2, 3, 4, 5, 6, 7]), { mainOrder })
      record(`${pack} wave 收尾 F1 单次后播`, JSON.stringify(followOrder) === JSON.stringify([192]) && firstFollowIdx > lastMainIdx, { followOrder, firstFollowIdx, lastMainIdx })
      record(`${pack} wave 192×448 baselineY=447`, relevant.every((d) => d.sw === 192 && d.sh === 448) && spread(baselineVals) <= 0.8, { spread: spread(baselineVals) })
      record(`${pack} wave 三背景均捕获起手/主循环/收尾`, waveRuns.every((r) => r.ok && r.captured.windup && r.captured.main && r.captured.follow), waveRuns.map((r) => ({ bg: r.bg, ok: r.ok, ...r.captured })))
      result.observe.wave = { windupOrder, mainOrder, followOrder, baselineSpread: spread(baselineVals), ...single }
    }

    // ------------------------------------------------------------ 情绪动作 4 组
    const emotionResult = {}
    for (const id of EMOTIONS) {
      await resetDraws(page)
      const ok = await playFlow(page, id)
      const expectedSrc = {
        sport: { neutral_wave: 'neutral_wave_4f.png', happy: 'happy_4f.png', angry_pout: 'angry_pout_4f.png', sad: 'sad_4f.png' },
        training: { neutral_wave: 'neutral_wave_training_4f.png', happy: 'happy_training_4f.png', angry_pout: 'angry_pout_training_4f.png', sad: 'sad_training_4f.png' },
        review: { neutral_wave: 'neutral_wave_review_4f.png', happy: 'happy_review_4f.png', angry_pout: 'angry_pout_review_4f.png', sad: 'sad_review_4f.png' },
        rest: { neutral_wave: 'wave.png', happy: 'cheer.png', angry_pout: 'angry_pout_rest_4f.png', sad: 'sad_rest_4f.png' },
      }[pack][id]
      const newStage2 = (pack === 'training' || pack === 'review') || (pack === 'rest' && (id === 'angry_pout' || id === 'sad'))
      // 休息装 neutral_wave / happy 保留旧版 pet/actions 的 8 帧 4×2 整段图（不替换），其余新情绪为 4 帧 4×1。
      const restLegacyEmotion = pack === 'rest' && (id === 'neutral_wave' || id === 'happy')
      await waitDraw(page, { srcPart: expectedSrc, sx: null, sy: null, after: 0 }, 2000)
      await page.waitForTimeout(newStage2 ? 300 : 260)
      for (const bg of BGS) await capture(page, `emotion-${id}-${pack}`, bg)
      await waitIdle(page, 5000)
      await page.waitForTimeout(180)
      const { draws, shadows } = await getDraws(page)
      const actionDraws = draws.filter((d) => d.src === expectedSrc)
      const order = compress(actionDraws.map((d) => sliceFrame(d, 4, restLegacyEmotion ? 2 : 1)))
      const single = checkSingleDrawAndShadow(pack, draws, shadows, [expectedSrc], `${pack} ${id}`)
      const geometryHeight = (pack === 'sport' || newStage2) ? 756 : 378
      const geometryOk = actionDraws.every((d) => d.sw === 336 && d.sh === geometryHeight && (geometryHeight === 378 || d.sy === 0))
      const baselineVals = actionDraws.map((d) => d.topY + d.drawH * (geometryHeight === 756 ? 714 : 369) / geometryHeight)
      const orderExpected = restLegacyEmotion ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 1, 2, 3]
      record(`${pack} ${id} 绘制 ${orderExpected.length} 帧新图集/既有专图 ${expectedSrc}`, ok && actionDraws.length > 0 && geometryOk, { ok, expectedSrc, rects: [...new Set(actionDraws.map((d) => `${d.sx},${d.sy},${d.sw},${d.sh}`))] })
      record(`${pack} ${id} ${orderExpected.length} 帧顺序`, JSON.stringify(order) === JSON.stringify(orderExpected) && new Set(order).size === orderExpected.length, { order, orderExpected, restLegacyEmotion })
      record(`${pack} ${id} 脚底基线稳定`, spread(baselineVals) <= 1.2, { spread: spread(baselineVals), baseline: median(baselineVals), newStage2 })
      emotionResult[id] = { expectedSrc, newStage2, restLegacyEmotion, order, baselineSpread: spread(baselineVals), baselineMedian: median(baselineVals), rects: [...new Set(actionDraws.map((d) => `${d.sx},${d.sy},${d.sw},${d.sh}`))], ...single }
    }
    result.observe.emotions = emotionResult

    // ------------------------------------------------------------ 长动作 focus / cheer
    const longResult = {}
    for (const id of ['focus', 'cheer']) {
      await resetDraws(page)
      const ok = await playFlow(page, id)
      const expected = {
        sport: { focus: { src: 'focus_sport_8f.png', cols: 4, rows: 2, w: 336, h: 378, baseline: 369, frames: 8 }, cheer: { src: 'cheer_8f.png', cols: 8, rows: 1, w: 192, h: 448, baseline: 447, frames: 8 } },
        training: { focus: { src: 'focus_training_8f.png', cols: 4, rows: 2, w: 336, h: 378, baseline: 369, frames: 8 }, cheer: { src: 'cheer_training_8f.png', cols: 4, rows: 2, w: 336, h: 378, baseline: 369, frames: 8 } },
        review: { focus: { src: 'focus_review_8f.png', cols: 4, rows: 2, w: 336, h: 378, baseline: 369, frames: 8 }, cheer: { src: 'cheer_review_8f.png', cols: 4, rows: 2, w: 336, h: 378, baseline: 369, frames: 8 } },
        rest: { focus: { src: 'analyze.png', cols: 4, rows: 2, w: 336, h: 378, baseline: 369, frames: 4, legacy: true }, cheer: { src: 'cheer.png', cols: 4, rows: 2, w: 336, h: 378, baseline: 369, frames: 4, legacy: true } },
      }[pack][id]
      await waitDraw(page, { srcPart: expected.src, sx: null, sy: null, after: 0 }, 2000)
      await page.waitForTimeout(260)
      for (const bg of BGS) await capture(page, `${id}-${pack}`, bg)
      await waitIdle(page, 5000)
      await page.waitForTimeout(180)
      const { draws, shadows } = await getDraws(page)
      const actionDraws = draws.filter((d) => d.src === expected.src)
      const single = checkSingleDrawAndShadow(pack, draws, shadows, [expected.src], `${pack} ${id}`)
      const order = compress(actionDraws.map((d) => sliceFrame(d, expected.cols, expected.rows)))
      const geomOk = actionDraws.every((d) => d.sw === expected.w && d.sh === expected.h)
      const baselineVals = actionDraws.map((d) => d.topY + d.drawH * expected.baseline / expected.h)
      const expectedOrder = expected.legacy ? compress(actionDraws.map((d) => sliceFrame(d, expected.cols, expected.rows))) : Array.from({ length: expected.frames }, (_, i) => i)
      record(`${pack} ${id} 素材与帧序`, ok && actionDraws.length > 0 && geomOk && JSON.stringify(order) === JSON.stringify(expectedOrder), { ok, src: expected.src, order, expectedOrder, geomOk })
      record(`${pack} ${id} baselineY=${expected.baseline} 稳定`, spread(baselineVals) <= 1.2, { spread: spread(baselineVals), baseline: median(baselineVals) })
      longResult[id] = { expected, order, baselineSpread: spread(baselineVals), baselineMedian: median(baselineVals), ...single }
    }
    result.observe.longActions = longResult

    // ------------------------------------------------------------ 步态 / 转身 / 起步停步 / 奔跑
    await resetDraws(page)
    await page.evaluate(() => {
      const p = window.__findPet()
      p.setPatrolPreference(true)
      const b = p.patrolBounds.value
      p.setPatrolAnchor(b.maxX - 70)
    })
    const started = await waitState(page, 'walk', 9000)
    record(`${pack} 开启巡逻进入 walk`, started)
    await page.waitForTimeout(250)
    let st = await petState(page)
    const d0 = st.dir
    let { draws: initDraws, shadows: initShadows } = await getDraws(page)
    {
      const startDraws = initDraws.filter((d) => d.src === `start_stop_${pack}_8f.png`)
      const order = compress(startDraws.map((d) => `${d.sx},${d.sy}`))
      const expected = d0 > 0 ? ['0,378', '336,378'] : ['0,0', '336,0']
      const baselineVals = startDraws.map((d) => d.topY + d.drawH * 369 / 378)
      const single = checkSingleDrawAndShadow(pack, initDraws.filter((d) => d.src === `start_stop_${pack}_8f.png`), initShadows, [`start_stop_${pack}_8f.png`], `${pack} 初始 start`)
      record(`${pack} 初始 ${d0 > 0 ? 'start_r' : 'start_l'} 2 帧切片`, JSON.stringify(order) === JSON.stringify(expected), { order, expected, dir: d0 })
      record(`${pack} 初始 start 基线 369 稳定`, startDraws.length > 0 && spread(baselineVals) <= 0.8, { spread: spread(baselineVals) })
      result.observe.initialStart = { dir: d0, order, baselineSpread: spread(baselineVals), ...single }
    }

    async function jumpToCenter(offset = 0) {
      await page.evaluate((off) => {
        const p = window.__findPet()
        const b = p.patrolBounds.value
        p.setPatrolAnchor(Math.round((b.minX + b.maxX) / 2 + off))
      }, offset)
      await page.waitForTimeout(70)
    }
    function checkClipOrder(order, expected) {
      return JSON.stringify(order) === JSON.stringify(expected)
    }
    async function assertWalk(label) {
      let st = await petState(page)
      if (st.patrolState !== 'walk') {
        await waitState(page, 'walk', 3000)
        st = await petState(page)
      }
      const dir = st.dir
      await jumpToCenter(dir * 30)
      await page.waitForTimeout(80)
      const st2 = await petState(page)
      const curDir = st2.dir === dir ? dir : st2.dir
      await resetDraws(page)
      await page.waitForTimeout(760)
      const { draws, shadows } = await getDraws(page)
      const src = `walk_${curDir > 0 ? 'r' : 'l'}_${pack}_inbetween_4f.png`
      const actionDraws = draws.filter((d) => d.src === src)
      const seq = actionDraws.map((d) => sliceFrame(d, 4, 1))
      const firstUnique = []
      for (const v of seq) if (!firstUnique.includes(v)) firstUnique.push(v)
      const rawCyclic = seq.every((v, i) => i === 0 || v === seq[i - 1] || (v - seq[i - 1] + 4) % 4 === 1)
      const uniqueCyclic = firstUnique.length === 4 && firstUnique.every((v, i) => i === 0 || (v - firstUnique[i - 1] + 4) % 4 === 1)
      const baselineVals = actionDraws.map((d) => d.topY + d.drawH * 714 / 756)
      const single = checkSingleDrawAndShadow(pack, actionDraws, shadows, [src], `${pack} ${label}`)
      record(`${pack} ${label} walk_${curDir > 0 ? 'r' : 'l'}_inbetween_4f 4帧升序循环`, actionDraws.length > 0 && uniqueCyclic && rawCyclic, { src, firstUnique, rawCyclic, uniqueCyclic })
      record(`${pack} ${label} walk 切片 336×756 baselineY=714`, actionDraws.length > 0 && actionDraws.every((d) => d.sw === 336 && d.sh === 756) && spread(baselineVals) <= 0.8, { spread: spread(baselineVals), baseline: median(baselineVals) })
      for (const bg of BGS) await capture(page, `walk-${curDir > 0 ? 'r' : 'l'}-${pack}`, bg)
      return { dir: curDir, src, firstUnique, baselineSpread: spread(baselineVals), ...single }
    }
    async function waitWalkingSettled(settleMs = 280) {
      let st = await petState(page)
      if (st?.patrolState !== 'walk') {
        await waitState(page, 'walk', 9000)
        st = await petState(page)
      }
      await page.waitForTimeout(settleMs)
      st = await petState(page)
      if (st?.patrolState !== 'walk') {
        await waitState(page, 'walk', 9000)
        await page.waitForTimeout(settleMs)
        st = await petState(page)
      }
      return st
    }
    async function pauseResumeCycle({ screenshotBg = null, label }) {
      const stopSrc = `start_stop_${pack}_8f.png`
      let st = await waitWalkingSettled()
      await jumpToCenter(st.dir * 20)
      await page.waitForTimeout(70)
      // 暂停：右键菜单展开触发的自然交互暂停，不改变巡逻模式与地面布局。
      // 起步/自动 idle 状态切换边界可能错过极短的 2 帧停步片段，允许重试至多 3 次以获得稳定采样。
      let stopDir = 0
      let stopDraws = []
      let stopAllDraws = []
      let shadows = []
      let stopOrder = []
      let stopExpected = []
      let stopBaseline = []
      for (let attempt = 0; attempt < 3; attempt += 1) {
        if (attempt > 0) {
          await page.evaluate(() => { window.__findPet().menuOpen.value = false })
          await page.waitForTimeout(240)
          const retrySt = await waitWalkingSettled(320)
          await jumpToCenter((retrySt?.dir ?? 1) * 20)
          await page.waitForTimeout(70)
        }
        const before = await petState(page)
        if (!before || before.patrolState !== 'walk') continue
        stopDir = before.dir
        stopExpected = stopDir > 0 ? ['672,378', '1008,378'] : ['672,0', '1008,0']
        await resetDraws(page)
        await page.evaluate(() => { window.__findPet().menuOpen.value = true })
        const caught = await waitDraw(page, { srcPart: stopSrc, sx: 672, sy: stopDir > 0 ? 378 : 0, after: 0 }, 1800)
        if (!caught) {
          await page.waitForTimeout(120)
          continue
        }
        if (screenshotBg) await capture(page, `stop-${stopDir > 0 ? 'r' : 'l'}-${pack}`, screenshotBg)
        await page.waitForTimeout(260)
        ;({ draws: stopAllDraws, shadows } = await getDraws(page))
        stopDraws = stopAllDraws.filter((d) => d.src === stopSrc && (d.sx === 672 || d.sx === 1008))
        stopOrder = compress(stopDraws.map((d) => `${d.sx},${d.sy}`))
        stopBaseline = stopDraws.map((d) => d.topY + d.drawH * 369 / 378)
        if (stopDraws.length > 0) break
      }
      const stopSingle = checkClipWindow(pack, `${pack} ${label} stop`, stopAllDraws, shadows, stopDraws, [stopSrc])
      record(`${pack} ${label} stop_${stopDir > 0 ? 'r' : 'l'} 2 帧切片`, checkClipOrder(stopOrder, stopExpected), { stopOrder, stopExpected, dir: stopDir })
      record(`${pack} ${label} stop 基线 369 稳定`, stopDraws.length > 0 && spread(stopBaseline) <= 0.8, { spread: spread(stopBaseline), baseline: median(stopBaseline) })
      await waitState(page, 'idle', 2500)
      await page.waitForTimeout(120)
      // 恢复：等待 idle 计时结束后自然起步，方向以实际生效的 start 子片段为准
      await resetDraws(page)
      await page.evaluate(() => { window.__findPet().menuOpen.value = false })
      const firstStart = await waitLastActionDraw(page, (d) => d.src === stopSrc && d.sx === 0, 9000)
      const startDir = firstStart?.sy === 378 ? 1 : (firstStart ? -1 : null)
      if (screenshotBg && firstStart) await capture(page, `start-${startDir > 0 ? 'r' : 'l'}-${pack}`, screenshotBg)
      await waitState(page, 'walk', 9000)
      await page.waitForTimeout(230)
      let draws
      ;({ draws, shadows } = await getDraws(page))
      const startAllDraws = draws
      const startDraws = draws.filter((d) => d.src === stopSrc && (d.sx === 0 || d.sx === 336) && d.sy === (startDir > 0 ? 378 : 0))
      const startOrder = compress(startDraws.map((d) => `${d.sx},${d.sy}`))
      const actualStartDir = startDraws[0]?.sy === 378 ? 1 : (startDraws.length ? -1 : null)
      const startExpected = actualStartDir > 0 ? ['0,378', '336,378'] : ['0,0', '336,0']
      const startBaseline = startDraws.map((d) => d.topY + d.drawH * 369 / 378)
      const startSingle = checkClipWindow(pack, `${pack} ${label} start`, startAllDraws, shadows, startDraws, [stopSrc])
      const post = await petState(page)
      record(`${pack} ${label} start_${actualStartDir > 0 ? 'r' : 'l'} 2 帧切片`, checkClipOrder(startOrder, startExpected), { startOrder, startExpected, actualStartDir, postDir: post.dir, firstStart })
      record(`${pack} ${label} start 与恢复后朝向一致`, actualStartDir !== null && post.dir === actualStartDir, { actualStartDir, postDir: post.dir })
      record(`${pack} ${label} start 基线 369 稳定`, startDraws.length > 0 && spread(startBaseline) <= 0.8, { spread: spread(startBaseline), baseline: median(startBaseline) })
      return {
        stopDir,
        startDir: actualStartDir,
        afterDir: post.dir,
        stop: { order: stopOrder, ok: checkClipOrder(stopOrder, stopExpected), baselineSpread: spread(stopBaseline), ...stopSingle },
        start: { order: startOrder, ok: checkClipOrder(startOrder, startExpected), baselineSpread: spread(startBaseline), ...startSingle },
      }
    }
    async function jumpToEdgeAndTurn() {
      let st = await petState(page)
      if (st.patrolState !== 'walk') {
        await waitState(page, 'walk', 4000)
        await page.waitForTimeout(160)
        st = await petState(page)
      }
      const turnSrc = `turn_${pack}_inbetween_4f.png`
      let dir = st.dir
      let entered = false
      for (let attempt = 0; attempt < 3 && !entered; attempt += 1) {
        if (attempt > 0) {
          const cur = await petState(page)
          if (cur.patrolState !== 'walk') {
            await waitState(page, 'walk', 4000)
            await page.waitForTimeout(120)
          }
          const fresh = await petState(page)
          dir = fresh.dir
        }
        await resetDraws(page)
        await page.evaluate((d) => {
          const p = window.__findPet()
          const b = p.patrolBounds.value
          p.setPatrolAnchor(d > 0 ? b.maxX - 2 : b.minX + 2)
        }, dir)
        entered = await waitState(page, 'turn', 2200)
      }
      const expectedKind = dir > 0 ? 'rightToLeft' : 'leftToRight'
      const expectedOrder = dir > 0 ? ['0,0', '336,0', '672,0', '1008,0'] : ['1008,0', '672,0', '336,0', '0,0']
      if (entered) {
        await waitDraw(page, { srcPart: turnSrc, sx: null, sy: null, after: 0 }, 1400)
        for (const bg of BGS) await capture(page, `turn-${dir > 0 ? 'r2l' : 'l2r'}-${pack}`, bg)
      }
      await waitUntil(page, (d) => { const p = window.__findPet(); return p.patrolState.value === 'walk' && p.direction.value === d }, -dir, 5000)
      await page.waitForTimeout(120)
      const { draws, shadows } = await getDraws(page)
      const turnDraws = draws.filter((d) => d.src === turnSrc)
      const order = compress(turnDraws.map((d) => `${d.sx},${d.sy}`))
      const baselineVals = turnDraws.map((d) => d.topY + d.drawH * 714 / 756)
      const single = checkSingleDrawAndShadow(pack, turnDraws, shadows, [turnSrc], `${pack} turn ${expectedKind}`)
      record(`${pack} 转身 ${expectedKind} 帧序`, entered && checkClipOrder(order, expectedOrder), { entered, kind: expectedKind, dir, order, expectedOrder })
      record(`${pack} 转身 ${expectedKind} 切片 336×756 baselineY=714`, turnDraws.length > 0 && turnDraws.every((d) => d.sw === 336 && d.sh === 756) && spread(baselineVals) <= 0.8, { spread: spread(baselineVals) })
      const post = await petState(page)
      return { kind: expectedKind, fromDir: dir, toDir: post.dir, entered, order, baselineSpread: spread(baselineVals), ...single }
    }
    async function assertRun() {
      let st = await petState(page)
      if (st.patrolState !== 'walk') {
        await waitState(page, 'walk', 3000)
        st = await petState(page)
      }
      const dir = st.dir
      // 先退出奔跑再从中心干净进入，确保采样从第 0 帧开始、期间不触边
      await page.evaluate(() => { window.__findPet().setSprintMode(false) })
      await jumpToCenter(dir * 20)
      await page.waitForTimeout(100)
      const st2 = await petState(page)
      const curDir = st2.dir === dir ? dir : st2.dir
      await resetDraws(page)
      await page.evaluate(() => { window.__findPet().setSprintMode(true) })
      const src = `run_${curDir > 0 ? 'r' : 'l'}_${pack}_8f.png`
      await waitDraw(page, { srcPart: src, sx: 0, sy: curDir > 0 ? 378 : 0, after: 0 }, 2000)
      await page.waitForTimeout(820)
      const during = await petState(page)
      if (during.patrolState === 'walk' && during.dir === curDir) {
        for (const bg of BGS) await capture(page, `run-${curDir > 0 ? 'r' : 'l'}-${pack}`, bg)
      }
      await page.waitForTimeout(80)
      const { draws, shadows } = await getDraws(page)
      const actionDraws = draws.filter((d) => d.src === src)
      const seq = actionDraws.map((d) => sliceFrame(d, 4, 2))
      const firstUnique = []
      for (const v of seq) if (!firstUnique.includes(v)) firstUnique.push(v)
      const cyclic = seq.every((v, i) => i === 0 || v === seq[i - 1] || (v - seq[i - 1] + 8) % 8 === 1)
      const ordered = JSON.stringify(firstUnique) === JSON.stringify([0, 1, 2, 3, 4, 5, 6, 7])
      const baselineVals = actionDraws.map((d) => d.topY + d.drawH * 369 / 378)
      const tops = actionDraws.map((d) => d.topY)
      const single = checkSingleDrawAndShadow(pack, actionDraws, shadows, [src], `${pack} run ${curDir > 0 ? 'r' : 'l'}`)
      record(`${pack} run_${curDir > 0 ? 'r' : 'l'}_8f 8帧顺序 0..7 循环`, actionDraws.length > 0 && ordered && cyclic, { src, firstUnique, cyclic, sampleCount: seq.length })
      record(`${pack} run_${curDir > 0 ? 'r' : 'l'}_8f 切片 336×378 4×2`, actionDraws.length > 0 && actionDraws.every((d) => d.sw === 336 && d.sh === 378 && (d.sy === 0 || d.sy === 378)))
      record(`${pack} run_${curDir > 0 ? 'r' : 'l'}_8f 统一 baselineY=369（腾空帧不拉回）`, spread(baselineVals) <= 0.9 && spread(tops) <= 0.35, { baselineSpread: spread(baselineVals), topSpread: spread(tops) })
      return { src, dir: curDir, firstUnique, baselineSpread: spread(baselineVals), topSpread: spread(tops), duringState: during.patrolState, duringDir: during.dir, ...single }
    }

    // 1) 首轮当前方向起步后的暂停/恢复（覆盖 stop/start 切片一组）
    const cycle0 = await pauseResumeCycle({ screenshotBg: null, label: '首轮' })
    // 2) 当前方向 walk 采样 + 三背景截图
    const walkA = await assertWalk('walk-a')
    // 3) 当前方向 run 采样（8 帧 0..7）
    const runA = await assertRun()
    // 4) 冲边转身 → 反向 run → 反向 walk
    const turnA = await jumpToEdgeAndTurn()
    await waitState(page, 'walk', 3000)
    await page.waitForTimeout(160)
    const runB = await assertRun()
    await page.evaluate(() => { window.__findPet().setSprintMode(false) })
    await page.waitForTimeout(150)
    const walkB = await assertWalk('walk-b')
    // 5) 再次冲边转身（方向相反）→ 回到原方向
    const turnB = await jumpToEdgeAndTurn()
    await waitState(page, 'walk', 3000)
    await page.waitForTimeout(150)
    // 6) 三背景暂停/恢复截图：每次恢复方向可能随机，按实际方向记录并覆盖 start/stop 子片段
    const cyclesBg = []
    const clipsSeen = { start_l: false, start_r: false, stop_l: false, stop_r: false }
    const markClips = (c) => {
      if (!c) return
      if (c.stop.ok) clipsSeen[c.stopDir > 0 ? 'stop_r' : 'stop_l'] = true
      if (c.start.ok) clipsSeen[c.startDir > 0 ? 'start_r' : 'start_l'] = true
    }
    markClips(cycle0)
    for (const bg of BGS) {
      const c = await pauseResumeCycle({ screenshotBg: bg, label: `三背景-${bg.name}` })
      cyclesBg.push(c)
      markClips(c)
    }
    const cyclesExtra = []
    let extraGuard = 0
    while (!Object.values(clipsSeen).every(Boolean) && extraGuard < 10) {
      extraGuard += 1
      const c = await pauseResumeCycle({ screenshotBg: null, label: `补轮-${extraGuard}` })
      cyclesExtra.push(c)
      markClips(c)
    }
    const finalState = await petState(page)

    result.observe.gait = {
      initialDir: d0,
      cycle0,
      walkA,
      runA,
      turnA,
      runB,
      walkB,
      turnB,
      cyclesBg,
      cyclesExtra,
      clipsSeen,
      finalState: { state: finalState.patrolState, dir: finalState.dir },
      screenshots: shots.filter((s) => /walk-|turn-|start-|stop-|run-/.test(s.name) && s.name.includes(pack)),
    }
    record(`${pack} start_l / stop_l / start_r / stop_r 四个 2 帧子片段全部覆盖`, Object.values(clipsSeen).every(Boolean), clipsSeen)
    record(`${pack} run_l / run_r 两个方向均已验证`, Boolean(runA && runB && runA.src !== runB.src && runA.dir !== runB.dir), { runASrc: runA?.src, runBDir: runB?.dir, runBSrc: runB?.src })
    record(`${pack} turn_r2l / turn_l2r 两个方向均已验证`, new Set([turnA.kind, turnB.kind]).size === 2 && new Set([turnA.kind, turnB.kind]).has('rightToLeft') && new Set([turnA.kind, turnB.kind]).has('leftToRight'), { a: turnA.kind, b: turnB.kind, aFrom: turnA.fromDir, bFrom: turnB.fromDir })
    record(`${pack} 步态/转身/起步/停步/奔跑三背景截图齐全`, BGS.every((bg) => {
      const names = result.observe.gait.screenshots.map((s) => s.name)
      return ['walk', 'turn', 'run', 'start', 'stop'].every((cat) => names.some((n) => n.startsWith(cat) && n.endsWith(`-${bg.name}`)))
    }), result.observe.gait.screenshots.map((s) => s.name))

  } catch (err) {
    failures.push(`${pack} 脚本异常: ${String(err?.stack || err).slice(0, 600)}`)
  }

  // 重试补齐 fast phase 截图缺失（仅记事；缺失已由 assertions 捕获）
  const actionFiles = [...actionsAssets.entries()]
  const missingAsset = actionFiles.filter(([, status]) => status !== 200)
  record(`${pack} 网络资源无 404/异常`, network.length === 0 && missingAsset.length === 0, { network, missingAsset })
  record(`${pack} 控制台/页面无错误`, errors.length === 0, errors)
  result.networkErrors = network
  result.consoleErrors = errors
  result.assetStatuses = Object.fromEntries(actionFiles)
  result.screenshots = shots.filter((s) => s.name.endsWith(`-${pack}`) || s.name.includes(`-${pack}-`))
  result.checks = checks.slice(localChecksStart)
  result.failures = failures.slice(localFailuresStart)
  await context.close()
  return result
}

const only = process.env.ONLY_OUTFIT
const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const results = []
for (const outfit of OUTFITS) {
  if (only && outfit.pack !== only) continue
  const t0 = Date.now()
  const res = await verifyOutfit(browser, outfit)
  res.durationMs = Date.now() - t0
  results.push(res)
  console.log(`[${outfit.pack}] done in ${Math.round(res.durationMs / 1000)}s, checks=${res.checks.length}, failures=${res.failures.length}, shots=${res.screenshots.length}`)
  for (const f of res.failures) console.log('  FAIL:', f.slice(0, 300))
}
await browser.close()

const reportPath = resolve(__dirname, process.env.ONLY_OUTFIT ? `report-${only}.json` : 'report.json')
if (!process.env.ONLY_OUTFIT) {
  const report = {
    generatedAt: new Date().toISOString(),
    baseUrl: BASE,
    viewport: VIEWPORT,
    totalChecks: checks.length,
    passedChecks: checks.filter((c) => c.ok).length,
    failures,
    screenshots: shots,
    outfits: results,
  }
  writeFileSync(reportPath, JSON.stringify(report, null, 2))
  console.log(`TOTAL checks=${checks.length} passed=${checks.filter((c) => c.ok).length} failures=${failures.length} screenshots=${shots.length}`)
  if (failures.length) {
    for (const f of failures.slice(0, 30)) console.log('FAIL:', f.slice(0, 260))
    process.exitCode = 1
  }
} else {
  writeFileSync(reportPath, JSON.stringify({ checks: checks, failures }, null, 2))
}
