// 小析桌宠 v6 四套穿搭逐套切换验收（real browser + real backend）
// 覆盖：sport / training / review / rest 逐套切换截图、图集切换、画布不空白、
//       脚底锚点/逻辑位置不跳变、刷新后 localStorage 与 UI 持久化一致、console/page error。
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs/evidence/xiaoxi-pet-v6-outfits-20261230')
mkdirSync(OUT, { recursive: true })
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const ACCOUNT = process.env.E2E_ACCOUNT || 'student_a'
const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const report = {
  ranAt: new Date().toISOString(),
  env: { base: BASE, edge: EDGE, account: ACCOUNT, viewport: '1440x900', mode: 'real login + real APIs' },
  checks: [],
  outfits: {},
  errors: [],
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let failed = 0
function check(name, ok, detail = '') {
  const item = { name, ok: Boolean(ok), detail: typeof detail === 'string' ? detail : JSON.stringify(detail) }
  report.checks.push(item)
  if (!ok) {
    failed += 1
    report.errors.push({ name, detail: item.detail })
  }
  return item.ok
}

const OUTFITS = [
  {
    pack: 'sport',
    canonical: 'sport',
    legacy: 'default-sport',
    label: '运动装',
    atlasFragment: '/pet/outfits/sport/spritesheet_all.',
  },
  {
    pack: 'training',
    canonical: 'casual',
    legacy: 'training',
    label: '训练装',
    atlasFragment: '/pet/outfits/training/spritesheet_all.',
  },
  {
    pack: 'review',
    canonical: 'study',
    legacy: 'review',
    label: '复习装',
    atlasFragment: '/pet/outfits/review/spritesheet_all.',
  },
  {
    pack: 'rest',
    canonical: 'rest',
    legacy: 'rest',
    label: '休息装',
    atlasFragment: '/pet/outfits/rest/spritesheet_all.',
  },
]
const ATLAS_PATH_RE = /\/pet\/outfits\/(sport|training|review|rest)\/spritesheet_all\.(webp|png)/

async function closeGreeting(page) {
  const close = page.locator('.xiaoxi-greeting__close')
  if (await close.count()) {
    if (await close.first().isVisible().catch(() => false)) {
      await close.first().click()
      await sleep(320)
    }
  }
}

async function waitPetLoaded(page) {
  await page.waitForSelector('.xiaoxi-fab', { state: 'visible', timeout: 15000 })
  await page.waitForFunction(
    () => document.querySelector('.xiaoxi-fab')?.classList.contains('xiaoxi-fab--living'),
    null,
    { timeout: 15000 },
  )
}

async function ensurePetBody(page) {
  const fab = page.locator('.xiaoxi-fab')
  await fab.waitFor({ state: 'visible', timeout: 15000 })
  const label = await fab.getAttribute('aria-label').catch(() => '')
  if (label && label.includes('拖出')) {
    // 空闲自动归边后，先点开抽屉再关闭，恢复可右键交互的桌宠本体。
    await fab.click()
    await sleep(700)
    await page.keyboard.press('Escape')
    await sleep(700)
  }
  await closeGreeting(page)
}

async function openOutfitMenu(page) {
  const fab = page.locator('.xiaoxi-fab')
  const box = await fab.boundingBox()
  if (!box) throw new Error('xiaoxi-fab not found')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await sleep(180)
  const box2 = await fab.boundingBox()
  await page.mouse.click(box2.x + box2.width / 2, box2.y + box2.height / 2, { button: 'right' })
  await page.waitForSelector('.xiaoxi-pet-menu', { state: 'visible', timeout: 5000 })
  await page.locator('.xiaoxi-pet-menu__item[data-action="outfit"]').click()
  await page.waitForSelector('.xiaoxi-pet-menu__outfit', { state: 'visible', timeout: 3000 })
}

async function measure(page) {
  return page.evaluate(() => {
    const fab = document.querySelector('.xiaoxi-fab')
    const canvas = document.querySelector('[data-testid="xiaoxi-pet-canvas"]')
    const fabRect = fab ? fab.getBoundingClientRect() : null
    let canvasPixels = null
    if (canvas) {
      try {
        const ctx = canvas.getContext('2d')
        if (ctx) {
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
          let nonzero = 0
          // 透明底画布只需判断是否仍绘制了角色；按像素抽样，避免读取全量 alpha。
          for (let i = 3; i < data.length; i += 16 * 4) {
            if (data[i] > 0) nonzero += 1
          }
          canvasPixels = nonzero
        }
      } catch (error) {
        canvasPixels = `error:${String(error).slice(0, 80)}`
      }
    }
    return {
      href: location.pathname + location.search,
      outfit: fab?.getAttribute('data-pet-outfit') ?? null,
      label: fab?.getAttribute('data-outfit-label') ?? null,
      petState: fab?.getAttribute('data-pet-state') ?? null,
      petX: fab?.getAttribute('data-pet-x') ?? null,
      petY: fab?.getAttribute('data-pet-y') ?? null,
      direction: fab?.getAttribute('data-direction') ?? null,
      edge: (fab?.getAttribute('aria-label') ?? '').includes('拖出'),
      living: fab?.classList.contains('xiaoxi-fab--living') ?? false,
      fab: fabRect
        ? {
            x: +fabRect.x.toFixed(1),
            y: +fabRect.y.toFixed(1),
            w: +fabRect.width.toFixed(1),
            h: +fabRect.height.toFixed(1),
            right: +fabRect.right.toFixed(1),
            bottom: +fabRect.bottom.toFixed(1),
          }
        : null,
      canvasPixels,
      storage: {
        canonical: localStorage.getItem('xiaoxi.pet.wardrobeOutfit.v1'),
        legacy: localStorage.getItem('xiaoxi.pet.outfit.v1'),
        manual: localStorage.getItem('xiaoxi.pet.wardrobeManual.v1'),
        patrol: localStorage.getItem('xiaoxi.pet.patrol.v1'),
      },
    }
  })
}

async function resetImageLog(page) {
  await page.evaluate(() => {
    window.__petImageSrcLog = []
  })
}
async function readImageLog(page) {
  return page.evaluate(() => Array.from(window.__petImageSrcLog || []))
}

async function startBlankSampling(page) {
  await page.evaluate(() => {
    window.__petBlankSamples = []
    if (window.__petBlankTimer) clearInterval(window.__petBlankTimer)
    window.__petBlankTimer = setInterval(() => {
      const canvas = document.querySelector('[data-testid="xiaoxi-pet-canvas"]')
      if (!canvas) {
        window.__petBlankSamples.push({ t: performance.now(), pixels: null })
        return
      }
      try {
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
        let nonzero = 0
        for (let i = 3; i < data.length; i += 16 * 4) {
          if (data[i] > 0) nonzero += 1
        }
        window.__petBlankSamples.push({
          t: performance.now(),
          pixels: nonzero,
          outfit: document.querySelector('.xiaoxi-fab')?.getAttribute('data-pet-outfit') ?? null,
        })
      } catch (error) {
        window.__petBlankSamples.push({ t: performance.now(), error: String(error) })
      }
    }, 50)
  })
}
async function stopBlankSampling(page) {
  return page.evaluate(() => {
    if (window.__petBlankTimer) {
      clearInterval(window.__petBlankTimer)
      window.__petBlankTimer = null
    }
    return window.__petBlankSamples || []
  })
}

async function loginAndOpenPet(page) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.account', { timeout: 15000 })
    await page.locator('.account', { hasText: ACCOUNT }).first().click()
    await sleep(260)
    await page.locator('.login-submit').click()
    try {
      await page.waitForURL((url) => url.pathname !== '/login', { timeout: 12000 })
      return
    } catch {
      await sleep(500)
    }
  }
  throw new Error(`login failed for ${ACCOUNT}`)
}

const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
await context.addInitScript(() => {
  try {
    if (!localStorage.getItem('xiaoXiV6OutfitE2EInit')) {
      localStorage.setItem('hc.theme', 'light')
      localStorage.setItem('xiaoxi.ui.skin.v1', 'cartoon')
      localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'rest')
      localStorage.setItem('xiaoxi.pet.outfit.v1', 'rest')
      localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
      localStorage.setItem('xiaoxi.pet.patrol.v1', 'off')
      localStorage.removeItem('xiaoxi.pet.hidden.v1')
      localStorage.setItem('xiaoXiV6OutfitE2EInit', '1')
    }
  } catch {
    /* ignore */
  }
  if (!window.__petImageSrcLoggerInstalled) {
    window.__petImageSrcLoggerInstalled = true
    window.__petImageSrcLog = []
    try {
      const descriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')
      if (descriptor?.set) {
        Object.defineProperty(HTMLImageElement.prototype, 'src', {
          configurable: true,
          enumerable: descriptor.enumerable,
          get: descriptor.get,
          set(value) {
            window.__petImageSrcLog.push(String(value))
            descriptor.set.call(this, value)
          },
        })
      }
    } catch {
      /* ignore */
    }
  }
})
const page = await context.newPage()
const errors = []
let recordingErrors = false
page.on('pageerror', (error) => {
  if (recordingErrors) errors.push('PAGE: ' + String(error).slice(0, 220))
})
page.on('console', (message) => {
  if (!recordingErrors || message.type() !== 'error') return
  const text = message.text()
  // 登录页 401、浏览器因刷新中止 SSE 的 net::ERR_ABORTED、favicon 不属于业务错误。
  if (/favicon|401|net::ERR_ABORTED/.test(text)) return
  errors.push('CONSOLE: ' + text.slice(0, 180))
})
report.errors = errors

try {
  await loginAndOpenPet(page)
  await page.goto(`${BASE}/student`, { waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('networkidle').catch(() => {})
  await waitPetLoaded(page)
  await ensurePetBody(page)
  recordingErrors = true
  await sleep(600)

  const initial = await measure(page)
  report.initial = initial

  for (const outfit of OUTFITS) {
    await ensurePetBody(page)
    await page.mouse.move(10, 10)
    await sleep(300)
    const before = await measure(page)
    await resetImageLog(page)
    await openOutfitMenu(page)
    await startBlankSampling(page)
    const option = page.locator(`.xiaoxi-pet-menu__outfit[data-outfit="${outfit.canonical}"]`)
    const optionText = (await option.innerText()).replace(/\s+/g, ' ').trim()
    await option.click()
    await page.waitForFunction(
      (expected) => document.querySelector('.xiaoxi-fab')?.getAttribute('data-pet-outfit') === expected,
      outfit.canonical,
      { timeout: 6000 },
    )
    await page
      .waitForFunction(
        (fragment) => (window.__petImageSrcLog || []).some((url) => String(url).includes(fragment)),
        outfit.atlasFragment,
        { timeout: 5000 },
      )
      .catch(() => {})
    await sleep(700)
    const blankSamples = await stopBlankSampling(page)
    await page.mouse.move(10, 10)
    await sleep(250)
    const after = await measure(page)
    const imageLog = await readImageLog(page)
    const atlasLogs = imageLog.filter((url) => ATLAS_PATH_RE.test(String(url)))
    const targetAtlasLoaded = atlasLogs.some((url) => String(url).includes(outfit.atlasFragment))
    const otherAtlasLoaded = atlasLogs.filter((url) => !String(url).includes(outfit.atlasFragment))
    const samplesWithPixels = blankSamples.filter((sample) => typeof sample.pixels === 'number')
    const minPixels = samplesWithPixels.length ? Math.min(...samplesWithPixels.map((sample) => sample.pixels)) : null
    const alphaSamples = samplesWithPixels.length
    const anchorJumpY =
      before.petY !== null && after.petY !== null ? Math.abs(Number(after.petY) - Number(before.petY)) : null
    const anchorJumpBottom =
      before.fab && after.fab ? Math.abs(after.fab.bottom - before.fab.bottom) : null
    const anchorJumpX =
      before.petX !== null && after.petX !== null ? Math.abs(Number(after.petX) - Number(before.petX)) : null

    const shot = resolve(OUT, `1440-${outfit.pack}.png`)
    await page.screenshot({ path: shot })
    if (after.fab) {
      const clip = {
        x: Math.max(0, after.fab.x - 90),
        y: Math.max(0, after.fab.y - 90),
        width: Math.min(300, 1440 - Math.max(0, after.fab.x - 90)),
        height: Math.min(300, 900 - Math.max(0, after.fab.y - 90)),
      }
      await page.screenshot({ path: resolve(OUT, `1440-${outfit.pack}-closeup.png`), clip })
    }

    const checks = {
      optionMatchesCanonical: optionText.includes(outfit.label),
      dataOutfit: after.outfit === outfit.canonical,
      dataLabel: after.label === outfit.label,
      targetAtlasSrcLogged: targetAtlasLoaded,
      onlyTargetAtlasSrcLogged: otherAtlasLoaded.length === 0,
      noBlankCanvasDuringSwitch: samplesWithPixels.length > 0 && (minPixels ?? 0) > 0,
      noAnchorJumpY: anchorJumpY !== null && anchorJumpY <= 1,
      noAnchorJumpBottom: anchorJumpBottom !== null && anchorJumpBottom <= 2,
      noAnchorJumpX: anchorJumpX !== null && anchorJumpX <= 2,
      storageCanonical: after.storage.canonical === outfit.canonical,
      storageLegacy: after.storage.legacy === outfit.legacy,
    }
    report.outfits[outfit.pack] = {
      requestedPack: outfit.pack,
      canonical: outfit.canonical,
      legacy: outfit.legacy,
      label: outfit.label,
      optionText,
      before,
      after,
      anchorJumpY,
      anchorJumpBottom,
      anchorJumpX,
      atlasImageSrc: atlasLogs,
      allImageSources: imageLog.slice(0, 24),
      blankSamples: {
        count: blankSamples.length,
        sampledPixels: samplesWithPixels.length,
        minPixels,
        hadError: blankSamples.some((sample) => sample.error),
      },
      screenshots: [`1440-${outfit.pack}.png`, `1440-${outfit.pack}-closeup.png`],
      checks,
    }
    for (const [name, ok] of Object.entries(checks)) {
      check(`${outfit.pack}/${outfit.label}: ${name}`, ok, { before, after, atlasLogs, minPixels, samples: blankSamples.slice(0, 4) })
    }

    // 刷新后检查持久化：清空 localStorage marker 无关，只重新加载页面。
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle').catch(() => {})
    await waitPetLoaded(page)
    await ensurePetBody(page)
    const persisted = await measure(page)
    report.outfits[outfit.pack].persisted = persisted
    check(`${outfit.pack}/${outfit.label}: persistedDataOutfit`, persisted.outfit === outfit.canonical, persisted)
    check(`${outfit.pack}/${outfit.label}: persistedStorageCanonical`, persisted.storage.canonical === outfit.canonical, persisted)
    check(`${outfit.pack}/${outfit.label}: persistedStorageLegacy`, persisted.storage.legacy === outfit.legacy, persisted)
  }

  // 切换完成后最后检查一次 console/page error 与页面横向溢出。
  const finalOverflow = await page.evaluate(() => ({
    document: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    body: Math.max(0, document.body.scrollWidth - document.body.clientWidth),
  }))
  report.finalOverflow = finalOverflow
  check('页面横向溢出为 0', finalOverflow.document === 0 && finalOverflow.body === 0, finalOverflow)
  check('全流程无 console/page error', errors.length === 0, errors)
} catch (error) {
  report.errors.push({ name: 'FATAL', detail: String(error?.stack || error).slice(0, 1200) })
  check('全流程无致命异常', false, String(error?.stack || error).slice(0, 1200))
} finally {
  report.finishedAt = new Date().toISOString()
  report.errors = errors
  report.summary = {
    total: report.checks.length,
    passed: report.checks.filter((item) => item.ok).length,
    failed,
    consolePageErrors: errors.length,
  }
  writeFileSync(resolve(OUT, 'result.json'), JSON.stringify(report, null, 2))
  console.log('SUMMARY', JSON.stringify(report.summary))
  for (const item of report.checks) {
    if (!item.ok) console.log('FAIL', item.name, '::', item.detail)
  }
  console.log('DONE errors:', errors.length)
  await browser.close()
  process.exit(failed > 0 || errors.length > 0 ? 1 : 0)
}
