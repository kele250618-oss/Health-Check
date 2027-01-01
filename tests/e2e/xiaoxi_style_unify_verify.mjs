// 小析画风统一专项验收（Edge headless + Vite dev 5173 + mock API）：
// 1) 四套穿搭切换后，问候头像 / 抽屉品牌头像 / 对话回复表情头像 均使用“当前穿搭”的 Q 版头像族：
//    - 运动装（sport）沿用既有 xiaoxi-*.png（q7-20261231，运动装 4 帧行动流裁头肩）；
//    - 训练/复习/休息装使用 static/assistant/outfits/<pack>/xiaoxi-*.png（q8-20270101，与桌宠同素材族）。
// 2) 头像均 512×512 正常解码、请求 200，不串其他穿搭的头像素材。
// 3) 训练装挥手/摸摸头仍使用训练装专属素材（wave_training_8f / headpat_training）。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../docs/evidence/xiaoxi-style-unify-20270101')
mkdirSync(OUT, { recursive: true })
const BASE = process.env.XIAOXI_STYLE_BASE || 'http://127.0.0.1:5173'
const EDGE = process.env.XIAOXI_STYLE_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const VERSION_DEFAULT = 'q7-20261231'
const VERSION_OUTFIT = 'q8-20270101'
const OUTFITS = [
  { id: 'sport', pack: 'sport' },
  { id: 'casual', pack: 'training' },
  { id: 'study', pack: 'review' },
  { id: 'rest', pack: 'rest' },
]
const report = { base: BASE, outfits: {}, checks: {}, errors: [], badResponses: [] }
const browser = await chromium.launch({ executablePath: EDGE, headless: true })

function expectedAvatar(pack, state) {
  return pack === 'sport'
    ? `/static/assistant/xiaoxi-${state}.png?v=${VERSION_DEFAULT}`
    : `/static/assistant/outfits/${pack}/xiaoxi-${state}.png?v=${VERSION_OUTFIT}`
}

async function open(outfitId) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-CN' })
  const page = await context.newPage()
  const imageRequests = []
  await page.route('**/api/v1/ext/assistant/chat', (route) => route.fulfill({ json: {
    reply: '可以先按今天的安排来做，注意热身和补水。',
    source: 'MODEL',
    aiGenerated: true,
    modelName: 'style-fixture',
    fallbackReason: null,
    disclaimer: 'AI生成 · 仅供参考，不构成医疗或心理诊断',
    safetyGuidance: null,
    usedFacts: [],
    generatedAt: '2027-01-01T00:00:00',
    emotion: 'angry',
    intensity: 2,
  } }))
  await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
    if (route.request().resourceType() === 'eventsource') return route.fulfill({ status: 204 })
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/assistant/chat')) return route.fallback()
    const json = path.endsWith('/me') ? { id: 777, role: 'STUDENT', login: 'pet_fixture', displayName: '虚构学生', mustChangePassword: false }
      : path.endsWith('/csrf') ? { token: 'fixture', headerName: 'X-XSRF-TOKEN' }
        : path.endsWith('/assistant/status') ? { enabled: true, aiEnabled: true, modelMode: 'GLOBAL', modelLabel: 'Style Fixture', reason: null }
          : path.endsWith('/pet/state') ? { persisted: false, intimacy: 0 }
            : path.endsWith('/daily-summary') ? { consents: {}, training3d: {}, diet3d: {}, todaySessions: [], notices: [], unreadNotifications: 0 }
              : path.endsWith('/weather') ? { degraded: true, source: 'DEMO', demo: true }
                : []
    return route.fulfill({ json })
  })
  page.on('console', (m) => { if (m.type() === 'error') report.errors.push({ where: 'console', outfit: outfitId, text: m.text().slice(0, 240) }) })
  page.on('pageerror', (e) => report.errors.push({ where: 'pageerror', outfit: outfitId, text: String(e).slice(0, 240) }))
  page.on('response', (res) => {
    const url = res.url()
    if (url.includes('/static/assistant/')) imageRequests.push({ path: new URL(url).pathname + new URL(url).search, status: res.status() })
    if (res.status() >= 400) report.badResponses.push({ outfit: outfitId, status: res.status(), path: new URL(url).pathname })
  })
  await page.addInitScript(({ outfitId }) => {
    localStorage.clear()
    localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', outfitId)
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
  }, { outfitId })
  await page.goto(`${BASE}/student/history`, { waitUntil: 'domcontentloaded' })
  const close = page.locator('.xiaoxi-greeting__close').first()
  if (await close.isVisible().catch(() => false)) await close.click().catch(() => {})
  await page.waitForSelector('.xiaoxi-fab--living', { timeout: 25000 })
  await page.waitForTimeout(1300)
  return { context, page, imageRequests }
}

const avatarInfo = (rootSelector) => (page) => page.evaluate((sel) => {
  const root = document.querySelector(sel)
  if (!root) return null
  const mascot = root.querySelector('.xiaoxi-mascot')
  const img = root.querySelector('img.xiaoxi-mascot__img')
  return {
    state: mascot?.getAttribute('data-state') ?? null,
    src: (img?.currentSrc || img?.src || '').replace(location.origin, ''),
    naturalWidth: img?.naturalWidth ?? 0,
    naturalHeight: img?.naturalHeight ?? 0,
  }
}, rootSelector)

for (const outfit of OUTFITS) {
  const { context, page, imageRequests } = await open(outfit.id)
  const rootOutfit = await page.evaluate(() => document.querySelector('.xiaoxi-root')?.getAttribute('data-pet-outfit') ?? null)
  const greeting = await avatarInfo('.xiaoxi-greeting__avatar')(page)
  await page.screenshot({ path: `${OUT}/avatar-${outfit.pack}-greeting.png`, clip: { x: 880, y: 380, width: 400, height: 340 } }).catch(() => {})

  await page.locator('.xiaoxi-fab').first().click()
  await page.waitForTimeout(900)
  const brand = await avatarInfo('.xiaoxi-brand__mascot')(page)
  await page.screenshot({ path: `${OUT}/avatar-${outfit.pack}-brand.png`, clip: { x: 0, y: 0, width: 260, height: 160 } }).catch(() => {})

  // 发送一条固定返回 angry/2 的对话，验证回复表情头像是当前穿搭的 remind 态头像
  await page.locator('.xiaoxi-chat__quick-item').first().click().catch(() => {})
  await page.waitForSelector('.xiaoxi-chat__avatar .reply-face img', { timeout: 8000 }).catch(() => {})
  const reply = await page.evaluate(() => {
    const face = document.querySelector('.xiaoxi-chat__avatar .reply-face')
    const img = face?.querySelector('img')
    return face && img ? {
      emotion: face.getAttribute('data-emotion'),
      intensity: face.getAttribute('data-intensity'),
      src: (img.currentSrc || img.src || '').replace(location.origin, ''),
      naturalWidth: img.naturalWidth,
      naturalHeight: img.naturalHeight,
    } : null
  })
  await page.screenshot({ path: `${OUT}/avatar-${outfit.pack}-reply.png`, clip: { x: 500, y: 120, width: 760, height: 420 } }).catch(() => {})

  const pack = outfit.pack
  const greetingExpected = greeting ? expectedAvatar(pack, greeting.state) : null
  const brandExpected = brand ? expectedAvatar(pack, brand.state) : null
  const replyExpected = reply ? expectedAvatar(pack, 'remind') : null
  const ownPackRequests = imageRequests.filter((r) => pack === 'sport' ? r.path.startsWith('/static/assistant/xiaoxi-') : r.path.includes(`/outfits/${pack}/`))
  const otherPackRequests = imageRequests.filter((r) => r.path.includes('/static/assistant/outfits/') && !r.path.includes(`/outfits/${pack}/`))

  const entry = {
    rootOutfit,
    greeting, brand, reply,
    expected: { greeting: greetingExpected, brand: brandExpected, reply: replyExpected },
    imageRequests,
    ownPackRequests: ownPackRequests.length,
    otherPackRequests: otherPackRequests.map((r) => r.path),
  }
  report.outfits[pack] = entry
  report.checks[`${pack}_greetingAvatar`] = Boolean(greeting && greeting.src === greetingExpected && greeting.naturalWidth === 512 && greeting.naturalHeight === 512)
  report.checks[`${pack}_brandAvatar`] = Boolean(brand && brand.src === brandExpected && brand.naturalWidth === 512 && brand.naturalHeight === 512)
  report.checks[`${pack}_replyFace`] = Boolean(reply && reply.src === replyExpected && reply.naturalWidth === 512 && reply.naturalHeight === 512)
  report.checks[`${pack}_noOtherOutfitAvatarLeak`] = otherPackRequests.length === 0
  report.checks[`${pack}_ownAvatarRequested`] = ownPackRequests.length > 0 && ownPackRequests.every((r) => r.status === 200)
  await context.close()
}

// 训练装：挥手/摸摸头素材仍为训练装专属图，不被运动装素材替代
{
  const { context, page } = await open('casual')
  await page.mouse.move(10, 10)
  await page.waitForTimeout(200)
  const box = await page.locator('.xiaoxi-fab').first().boundingBox()
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2
  const trace = () => page.evaluate(() => (window.__styleTrace || []).slice())
  await page.evaluate(() => {
    window.__styleTrace = []
    const orig = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      try {
        if (this.canvas?.classList.contains('xiaoxi-rig-canvas')) {
          const img = args[0]
          const src = img && (img.currentSrc || img.src) ? String(img.currentSrc || img.src) : ''
          if (src) window.__styleTrace.push(src.replace(location.origin, ''))
        }
      } catch { /* ignore */ }
      return orig.apply(this, args)
    }
  })
  await page.mouse.move(cx, cy)
  await page.waitForTimeout(1700)
  const waveDraws = await trace()
  await page.mouse.move(10, 10)
  await page.waitForTimeout(500)
  await page.evaluate(() => { window.__styleTrace = [] })
  await page.mouse.dblclick(cx, cy)
  await page.waitForTimeout(900)
  const patDraws = await trace()
  const waveTraining = waveDraws.some((s) => s.includes('/characters/xiaoxi/actions/wave_training_8f.png'))
  const waveOther = waveDraws.some((s) => /wave_(sport|review|rest)_8f/.test(s))
  const patTraining = patDraws.some((s) => s.includes('/characters/xiaoxi/headpats/headpat_training.png'))
  const patOther = patDraws.some((s) => /headpat_(sport|review|rest)\.png/.test(s))
  report.trainingAssets = { waveTraining, waveOther, patTraining, patOther, waveSample: [...new Set(waveDraws.filter((s) => s.includes('wave_')))], patSample: [...new Set(patDraws.filter((s) => s.includes('headpat_'))) ] }
  report.checks.trainingWaveUsesOwnAsset = waveTraining && !waveOther
  report.checks.trainingHeadpatUsesOwnAsset = patTraining && !patOther
  await context.close()
}

await browser.close()
const failed = Object.entries(report.checks).filter(([, v]) => !v).map(([k]) => k)
report.allOk = failed.length === 0 && report.errors.length === 0 && report.badResponses.length === 0
report.failed = failed
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify({ allOk: report.allOk, failed, checks: report.checks, errors: report.errors, badResponses: report.badResponses }, null, 2))
if (!report.allOk) process.exitCode = 1
