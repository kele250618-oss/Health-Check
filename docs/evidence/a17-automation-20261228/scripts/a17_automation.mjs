#!/usr/bin/env node
/**
 * A17 自动化验收（只读）—— 2026-12-28
 *
 * 覆盖：真实键盘 Tab/Shift+Tab/Esc/Enter、弹窗/抽屉、200% 等效缩放、Chromium page.pdf()、
 * Edge/Chrome 跨浏览器，以及环境/只读网络审计。
 *
 * 约束：
 *  - 只访问当前常驻 5173 前端与 18080 后端；不启动/停止任何服务。
 *  - 不运行 Maven/Vitest/Vite build；不写业务表；只点击只读入口，不确认/提交/发布/删除/撤回/恢复/保存。
 *  - 只有登录 POST /api/v1/sessions（认证所需）；所有非 GET 请求都会被记录并在结束时审计。
 *  - 不调用真实外部模型/高德；不访问 growth/meals 等可能写入或外呼的页面。
 *
 * 用法（在仓库根目录）：
 *   $node docs/evidence/a17-automation-20261228/scripts/a17_automation.mjs --browser=edge --mode=full
 *   $node docs/evidence/a17-automation-20261228/scripts/a17_automation.mjs --browser=chrome --mode=minimal
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '../../../../tests/e2e/node_modules/playwright-core/index.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const EVID = path.resolve(HERE, '..')
const ROOT = path.resolve(EVID, '../../..')
const BASE = (process.env.A17_BASE || 'http://127.0.0.1:5173').replace(/\/+$/, '')
const PASSWORD = process.env.HC_DEMO_PASSWORD || 'Demo@1234'

const BROWSER_PATHS = {
  edge: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  chrome: process.env.CHROME_PATH || 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  firefox: 'C:/Program Files/Mozilla Firefox/firefox.exe',
}

function parseArgs(argv) {
  const out = {}
  for (const arg of argv) {
    const m = /^--([^=]+)=(.*)$/.exec(arg)
    if (m) out[m[1]] = m[2]
  }
  return out
}
const ARGS = parseArgs(process.argv.slice(2))
const BROWSER_KEY = (ARGS.browser || 'edge').toLowerCase()
const MODE = (ARGS.mode || 'full').toLowerCase()
const RUN_LABEL = `${BROWSER_KEY}-${MODE}`
const DO_PDF = MODE === 'full'
const DO_LOGIN_SWEEP = true
const RUN_ID = `${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${RUN_LABEL}`

const DIR = {
  screenshots: path.join(EVID, 'screenshots'),
  keyboard: path.join(EVID, 'keyboard'),
  zoom: path.join(EVID, 'zoom'),
  print: path.join(EVID, 'print'),
  logs: path.join(EVID, 'logs'),
}
for (const d of Object.values(DIR)) fs.mkdirSync(d, { recursive: true })

const results = []
const pageErrors = []
const consoleErrors = []
const requestFailures = []
const mutations = []
const apiRequestCounts = new Map()
const pageMetadata = []
const overhead = {
  runId: RUN_ID,
  browser: BROWSER_KEY,
  mode: MODE,
  base: BASE,
  startedAt: new Date().toISOString(),
  node: process.version,
  passwordSource: process.env.HC_DEMO_PASSWORD ? 'env HC_DEMO_PASSWORD' : 'README demo password',
}
let browser = null

function now() { return new Date().toISOString() }
function short(s, n = 180) { return String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n) }
function rel(file) { return path.relative(ROOT, file).replace(/\\/g, '/') }
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8')
}
function record(id, area, title, status, detail = '', evidence = []) {
  const entry = { id, area, title, status, detail, evidence, at: now() }
  results.push(entry)
  console.log(`[${status}] ${id} | ${title} | ${short(detail, 360)}`)
  return entry
}
function pass(id, area, title, detail, evidence = []) { return record(id, area, title, 'PASS', detail, evidence) }
function fail(id, area, title, detail, evidence = []) { return record(id, area, title, 'FAIL', detail, evidence) }
function gap(id, area, title, detail, evidence = []) { return record(id, area, title, 'GAP', detail, evidence) }
function info(id, area, title, detail, evidence = []) { return record(id, area, title, 'INFO', detail, evidence) }
function unverified(id, area, title, detail, evidence = []) { return record(id, area, title, 'UNVERIFIED', detail, evidence) }
function unavailable(id, area, title, detail, evidence = []) { return record(id, area, title, 'UNAVAILABLE', detail, evidence) }

function isBenignConsole(text) {
  return /status of 401|status of 403|net::ERR_ABORTED|notifications\/stream/.test(text)
}

function trackPage(page, label) {
  const diag = { label, pageErrors: [], consoleErrors: [], requestFailures: [], mutations: [] }
  page.on('pageerror', (err) => {
    const msg = String(err?.message || err)
    diag.pageErrors.push(msg)
    pageErrors.push({ label, message: msg })
  })
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const text = msg.text()
    if (isBenignConsole(text)) return
    diag.consoleErrors.push(text)
    consoleErrors.push({ label, text })
  })
  page.on('request', (req) => {
    let u
    try { u = new URL(req.url()) } catch { return }
    if (!u.pathname.startsWith('/api/')) return
    const key = `${req.method()} ${u.pathname}`
    apiRequestCounts.set(key, (apiRequestCounts.get(key) || 0) + 1)
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method())) return
    const entry = { label, method: req.method(), path: u.pathname, at: now() }
    diag.mutations.push(entry)
    mutations.push(entry)
  })
  page.on('requestfailed', (req) => {
    const failure = req.failure()?.errorText || ''
    if (/ERR_ABORTED/.test(failure)) return
    let p = ''
    try { p = new URL(req.url()).pathname } catch { p = req.url() }
    if (p.includes('/notifications/stream')) return
    const entry = { label, path: p, failure }
    diag.requestFailures.push(entry)
    requestFailures.push(entry)
  })
  return diag
}

async function activeInfo(page) {
  return page.evaluate(() => {
    const el = document.activeElement || document.body
    const cs = getComputedStyle(el)
    if (!window.__a17FocusIds) {
      window.__a17FocusIds = new WeakMap()
      window.__a17Counter = 0
    }
    let uid = 0
    if (el !== document.body) {
      uid = window.__a17FocusIds.get(el) || 0
      if (!uid) {
        uid = ++window.__a17Counter
        window.__a17FocusIds.set(el, uid)
      }
    }
    const labelEl = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null
    const formLabel = el.closest('.el-form-item')?.querySelector('.el-form-item__label')?.innerText || ''
    const name = (
      el.getAttribute?.('aria-label') ||
      labelEl?.innerText ||
      formLabel ||
      el.labels?.[0]?.innerText ||
      el.innerText ||
      el.getAttribute?.('placeholder') ||
      el.getAttribute?.('title') ||
      el.getAttribute?.('alt') ||
      ''
    ).replace(/\s+/g, ' ').trim()
    const wrap = el.closest?.('.el-input__wrapper, .el-select__wrapper, .el-textarea__inner') || null
    const wrapCs = wrap ? getComputedStyle(wrap) : null
    const rect = el.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    // Element Plus 的 select/radio/switch 把真实 input 设为透明，视觉焦点在其 wrapper/label 上。
    // 保留真实键盘焦点，同时避免把“真实 input 透明但 wrapper 可见”误判为不可见焦点。
    const visualHost = el.closest?.('.el-select, .el-input, .el-textarea, .el-radio, .el-radio-button, .el-checkbox, .el-switch, .el-pagination') || null
    const hostVisible = !!visualHost && visualHost.getClientRects().length > 0 &&
      (typeof visualHost.checkVisibility === 'function'
        ? visualHost.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
        : true)
    const selfVisible = typeof el.checkVisibility === 'function'
      ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
      : (r.width > 0 && r.height > 0)
    const visible = el === document.body ? true : ((r.width > 0 && r.height > 0) && (selfVisible || hostVisible))
    const outlineStyle = cs.outlineStyle
    const outlineWidth = parseFloat(cs.outlineWidth || '0')
    const boxShadow = cs.boxShadow && cs.boxShadow !== 'none'
    const wrapShadow = !!(wrapCs && wrapCs.boxShadow && wrapCs.boxShadow !== 'none')
    const focusedWrap = !!(wrap && wrap.classList.contains('is-focused'))
    const indicator = (outlineStyle !== 'none' && outlineWidth >= 1) || boxShadow || wrapShadow || focusedWrap
    return {
      uid,
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute?.('role') || '',
      id: el.id || '',
      name: name.replace(/\s+/g, ' ').trim().slice(0, 140),
      text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 140),
      cls: typeof el.className === 'string' ? el.className : '',
      inputType: el.getAttribute?.('type') || '',
      focusVisible: el.matches?.(':focus-visible') || false,
      outline: outlineStyle,
      outlineWidth: cs.outlineWidth,
      shadow: boxShadow ? 'yes' : 'no',
      wrapClass: wrap?.className || '',
      wrapShadow: wrapShadow ? 'yes' : 'no',
      focusedWrap,
      indicator,
      indicatorKind: (outlineStyle !== 'none' && outlineWidth >= 1) ? 'outline' : (boxShadow || wrapShadow || focusedWrap ? 'shadow-or-wrapper' : 'none'),
      visible,
      inMain: !!el.closest?.('main'),
      inDialog: !!el.closest?.('[role="dialog"], .el-dialog'),
      inOverlay: !!el.closest?.('.el-overlay, .el-drawer, .el-dialog'),
      rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
      valueLength: typeof el.value === 'string' ? el.value.length : 0,
    }
  })
}

async function initFocusIds(page) {
  await page.evaluate(() => {
    window.__a17FocusIds = new WeakMap()
    window.__a17Counter = 0
  })
}

async function resetFocus(page) {
  await page.evaluate(() => {
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    window.scrollTo(0, 0)
  })
  await page.waitForTimeout(150)
}

async function waitForPageIdle(page) {
  await page.waitForFunction(() => {
    const visiblePanels = [...document.querySelectorAll('.state-panel')].filter((el) => el.getClientRects().length > 0)
    return !visiblePanels.some((el) => /正在(读取|加载|载入|查询)/.test(el.innerText || ''))
  }, null, { timeout: 30000 }).catch(() => {})
}

async function pageMeta(page) {
  return page.evaluate(() => {
    const h1 = document.querySelector('main h1') || document.querySelector('h1')
    const main = document.querySelector('main')
    const panels = [...document.querySelectorAll('.state-panel')]
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 260))
    return {
      pathname: location.pathname,
      url: location.href,
      title: document.title,
      h1: h1 ? (h1.innerText || '').replace(/\s+/g, ' ').trim() : '',
      mainText: (main?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 500),
      statePanels: panels,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio,
    }
  })
}

async function openLogin(page) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await page.locator('.login-card').waitFor({ state: 'visible', timeout: 60000 })
  await page.waitForTimeout(700)
  await initFocusIds(page)
}

async function openApp(page, pathname, expectedPath, label, waitMs = 900) {
  try {
    await page.goto(`${BASE}${pathname}`, { waitUntil: 'domcontentloaded', timeout: 90000 })
    await page.locator('main').first().waitFor({ state: 'visible', timeout: 60000 })
    await waitForPageIdle(page)
    await page.waitForTimeout(waitMs)
    await initFocusIds(page)
    const meta = await pageMeta(page)
    pageMetadata.push({ label, ...meta })
    const ok = meta.pathname === expectedPath && (meta.h1.length > 0 || meta.mainText.length > 0)
    const id = `PAGE-${BROWSER_KEY}-${label}`
    if (ok) {
      pass(id, 'page', `页面加载：${label}`, `路径 ${meta.pathname}；标题“${short(meta.h1, 50)}”；${meta.statePanels.length ? `状态/提示：${meta.statePanels.join(' | ').slice(0, 180)}` : '无可见状态面板'}`, [])
    } else {
      fail(id, 'page', `页面加载：${label}`, `路径 ${meta.pathname}（期望 ${expectedPath}）；h1=“${short(meta.h1, 50)}”；main 文本=${short(meta.mainText, 140)}`, [])
    }
    return meta
  } catch (err) {
    fail(`PAGE-${BROWSER_KEY}-${label}`, 'page', `页面加载：${label}`, `异常：${String(err?.message || err)}`, [])
    return null
  }
}

async function keyboardSweep(page, { max = 140 } = {}) {
  await resetFocus(page)
  await initFocusIds(page)
  const steps = []
  let cycleAt = null
  let firstUid = null
  const seen = new Map()
  let repeatBeforeCycle = null
  for (let i = 1; i <= max; i++) {
    await page.keyboard.press('Tab')
    const d = await activeInfo(page)
    steps.push({ step: i, ...d })
    if (i === 1) firstUid = d.uid
    if (d.uid && seen.has(d.uid) && d.uid !== firstUid && repeatBeforeCycle === null) {
      repeatBeforeCycle = { step: i, firstSeen: seen.get(d.uid), uid: d.uid }
    }
    if (d.uid && !seen.has(d.uid)) seen.set(d.uid, i)
    if (i > 1 && d.uid === firstUid) {
      cycleAt = i
      break
    }
  }
  return { steps, cycleAt, firstUid, repeatBeforeCycle, max }
}

async function shiftTabCheck(page, sweep) {
  // 当前焦点位于 Tab 循环的第 1 个元素；前进 4 次再 Shift+Tab 4 次，验证反向回退。
  const forward = []
  for (let i = 1; i <= 4; i++) {
    await page.keyboard.press('Tab')
    forward.push({ step: i, ...(await activeInfo(page)) })
  }
  const back = []
  for (let i = 1; i <= 4; i++) {
    await page.keyboard.press('Shift+Tab')
    back.push({ step: i, ...(await activeInfo(page)) })
  }
  const first = sweep.steps.find((s) => s.step === 1)
  const expected = [forward[2]?.uid, forward[1]?.uid, forward[0]?.uid, first?.uid]
  const reverseOk = back.length === 4 && back.every((b, i) => b.uid === expected[i])
  return { forward, back, reverseOk }
}

function focusSummary(steps) {
  const focusSteps = steps.filter((s) => s.tag !== 'body')
  return {
    focusCount: focusSteps.length,
    noIndicator: focusSteps.filter((s) => !s.indicator),
    notFocusVisible: focusSteps.filter((s) => !s.focusVisible),
    invisible: focusSteps.filter((s) => !s.visible),
    firstMain: focusSteps.find((s) => s.inMain) || null,
  }
}

async function recordKeyboardSweep(page, label, sweep, shift, focusShotFile, { browserKey, requireMain = true } = {}) {
  const file = path.join(DIR.keyboard, `${browserKey}&${label}&tab.json`)
  const summary = focusSummary(sweep.steps)
  writeJson(file, {
    browser: browserKey,
    label,
    url: page.url(),
    capturedAt: now(),
    cycleAt: sweep.cycleAt,
    maxTabs: sweep.max,
    repeatBeforeCycle: sweep.repeatBeforeCycle,
    entries: sweep.steps,
    shiftTab: {
      forward: shift.forward,
      back: shift.back,
      reverseOk: shift.reverseOk,
    },
    focusScreenshot: focusShotFile ? rel(focusShotFile) : null,
    summary: {
      focusCount: summary.focusCount,
      firstMainStep: summary.firstMain?.step ?? null,
      noIndicatorCount: summary.noIndicator.length,
      notFocusVisibleCount: summary.notFocusVisible.length,
      invisibleCount: summary.invisible.length,
    },
  })
  const focusable = summary.focusCount
  const noTrap = !!sweep.cycleAt && summary.invisible.length === 0
  if (noTrap) {
    pass(
      `K-TRAP-${browserKey}-${label}`,
      'keyboard',
      `Tab 顺序完整循环、无键盘陷阱：${label}`,
      `共 ${focusable} 个可聚焦位置，第 ${sweep.cycleAt} 次 Tab 回到首个焦点；无焦点停在不可见元素${sweep.repeatBeforeCycle ? `；出现提前重复：${JSON.stringify(sweep.repeatBeforeCycle)}` : ''}`,
      [rel(file)],
    )
  } else {
    fail(
      `K-TRAP-${browserKey}-${label}`,
      'keyboard',
      `Tab 顺序完整循环、无键盘陷阱：${label}`,
      `在 ${sweep.max} 次 Tab 内未回到起点或存在不可见焦点；cycleAt=${sweep.cycleAt}，invisible=${summary.invisible.length}`,
      [rel(file)],
    )
  }
  const focusOk = summary.noIndicator.length === 0 && summary.notFocusVisible.length === 0
  if (focusOk) {
    pass(
      `K-FOCUS-${browserKey}-${label}`,
      'keyboard',
      `键盘焦点可见：${label}`,
      `${focusable} 个键盘焦点均匹配 :focus-visible，且检测到 outline/焦点环/内阴影${summary.firstMain ? `；首个 main 内焦点为第 ${summary.firstMain.step} 步（${short(summary.firstMain.name || summary.firstMain.tag || '', 28)}）` : ''}`,
      [rel(file), focusShotFile ? rel(focusShotFile) : null].filter(Boolean),
    )
  } else {
    fail(
      `K-FOCUS-${browserKey}-${label}`,
      'keyboard',
      `键盘焦点可见：${label}`,
      `无可见指示 ${summary.noIndicator.length} 个：${summary.noIndicator.slice(0, 8).map((s) => `${s.tag}:${short(s.name, 24) || s.cls.split(/\s+/)[0]}`).join('、')}；非 :focus-visible ${summary.notFocusVisible.length} 个`,
      [rel(file)],
    )
  }
  if (summary.firstMain) {
    pass(
      `K-MAIN-${browserKey}-${label}`,
      'keyboard',
      `可从页面起点经键盘到达主内容：${label}`,
      `第 ${summary.firstMain.step} 次 Tab 进入 main（${short(summary.firstMain.name || summary.firstMain.tag, 36)}）`,
      [rel(file)],
    )
  } else if (requireMain) {
    fail(`K-MAIN-${browserKey}-${label}`, 'keyboard', `可从页面起点经键盘到达主内容：${label}`, 'Tab 循环中未发现 main 内焦点', [rel(file)])
  } else {
    info(
      `K-MAIN-${browserKey}-${label}`,
      'keyboard',
      `可从页面起点经键盘到达主内容：${label}`,
      '登录页无 <main> 地标，本项不适用；登录表单的焦点可见与无键盘陷阱已由登录页 Tab 扫描覆盖。',
      [rel(file)],
    )
  }
  if (shift.reverseOk) {
    pass(
      `K-SHIFT-${browserKey}-${label}`,
      'keyboard',
      `Shift+Tab 反向回退：${label}`,
      '从第 1 个焦点前进 4 步，再 Shift+Tab 4 步，焦点按相反顺序回到起点；未停留',
      [rel(file)],
    )
  } else {
    fail(
      `K-SHIFT-${browserKey}-${label}`,
      'keyboard',
      `Shift+Tab 反向回退：${label}`,
      `反向顺序不符：${JSON.stringify(shift.back.map((b) => b.uid))}`,
      [rel(file)],
    )
  }
  return summary
}

async function tabUntil(page, predicate, max = 160) {
  const trail = []
  for (let i = 1; i <= max; i++) {
    await page.keyboard.press('Tab')
    const d = await activeInfo(page)
    trail.push({ step: i, ...d })
    if (predicate(d)) return { found: true, steps: i, desc: d, trail }
  }
  return { found: false, steps: max, desc: null, trail }
}

async function anyVisibleOverlay(page) {
  return page.evaluate(() => [...document.querySelectorAll('.el-dialog, .el-drawer, [role="dialog"]')]
    .some((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'))
}

async function visibleOverlayInfo(page) {
  return page.evaluate(() => {
    const visible = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
    const specific = [...document.querySelectorAll('.el-dialog, .el-drawer')].filter(visible)
    const nodes = specific.length ? specific : [...document.querySelectorAll('[role="dialog"]')].filter(visible)
    const d = nodes[0]
    if (!d) return null
    const titleEl = d.querySelector('.el-dialog__title, .el-drawer__header h3, .el-drawer__header, [role="dialog"] .el-dialog__title')
    const buttons = [...d.querySelectorAll('button')].filter(visible).map((b) => (b.getAttribute('aria-label') || b.innerText || '').replace(/\s+/g, ' ').trim())
    const close = d.querySelector('.el-dialog__headerbtn, .el-drawer__close-btn, .el-dialog__headerbtn button')
    const r = d.getBoundingClientRect()
    return {
      title: (titleEl?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 160),
      role: d.getAttribute('role') || d.closest('[role="dialog"]')?.getAttribute('role') || '',
      ariaModal: d.getAttribute('aria-modal') || '',
      width: Math.round(r.width),
      height: Math.round(r.height),
      buttons: buttons.slice(0, 20),
      closeButtonVisible: !!close && visible(close),
    }
  })
}

async function openOverlayViaKeyboard(page, trigger, { max = 160 } = {}) {
  await resetFocus(page)
  await initFocusIds(page)
  const target = await tabUntil(page, trigger, max)
  if (!target.found) return { target, opened: false, info: null }
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => [...document.querySelectorAll('.el-dialog, .el-drawer, [role="dialog"]')]
    .some((el) => el.getClientRects().length > 0), null, { timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(650)
  const opened = await anyVisibleOverlay(page)
  const info = opened ? await visibleOverlayInfo(page) : null
  return { target, opened, info }
}

async function closeOverlayByEscape(page) {
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => ![...document.querySelectorAll('.el-dialog, .el-drawer, [role="dialog"]')]
    .some((el) => el.getClientRects().length > 0), null, { timeout: 10000 }).catch(() => {})
  await page.waitForTimeout(350)
  return !(await anyVisibleOverlay(page))
}

async function checkOverlay(page, { label, key, title, trigger, prepare = null, browserKey, screenshotDir, evidencePrefix = 'keyboard', zoom = false }) {
  const shot = path.join(screenshotDir, `${browserKey}-${label}-overlay-${key}${zoom ? '-720' : ''}.png`)
  const jsonFile = path.join(zoom ? DIR.zoom : DIR.keyboard, `${browserKey}-${label}-overlay-${key}${zoom ? '-720' : ''}.json`)
  let prepared = null
  if (prepare) {
    prepared = await prepare(page)
    if (!prepared?.ok) {
      info(`K-PREPARE-${browserKey}-${label}-${key}`, 'keyboard', `${title}：键盘准备步骤未完成`, `准备步骤失败：${short(prepared?.reason || '未知原因', 160)}`, [])
    } else {
      info(`K-PREPARE-${browserKey}-${label}-${key}`, 'keyboard', `${title}：键盘准备步骤成功`, `先用真实键盘切到目标页签/状态：${JSON.stringify(prepared).slice(0, 260)}`, [])
    }
  }
  const target = await openOverlayViaKeyboard(page, trigger)
  if (!target.target.found) {
    info(
      `K-OVERLAY-${browserKey}-${label}-${key}`,
      'keyboard',
      `${title}可用键盘打开并用 Esc 关闭：未发现触发入口（不判失败）`,
      `按 Tab 未找到该只读触发入口；当前数据/页面可能没有该按钮。页面：${page.url()}`,
      [],
    )
    return { available: false, opened: false, closed: false, info: null }
  }
  if (!target.opened) {
    writeJson(jsonFile, {
      browser: browserKey, label, key, title, url: page.url(), capturedAt: now(),
      opened: false, prepared, trigger: target.target.desc, tabSteps: target.target.steps,
      reason: 'Enter 后未出现可见弹窗/抽屉',
    })
    fail(
      `K-OVERLAY-${browserKey}-${label}-${key}`,
      'keyboard',
      `${title}可用键盘打开并用 Esc 关闭`,
      `第 ${target.target.steps} 次 Tab 聚焦“${short(target.target.desc.name, 40)}”并按 Enter，但未出现可见弹窗/抽屉`,
      [rel(jsonFile)],
    )
    return { available: true, opened: false, closed: false, info: null }
  }
  await page.screenshot({ path: shot, fullPage: false })
  // 检查焦点是否保持在弹窗/抽屉内（弹窗的焦点收束是预期行为）
  const focusTrail = []
  for (let i = 1; i <= 10; i++) {
    await page.keyboard.press('Tab')
    focusTrail.push({ step: i, ...(await activeInfo(page)) })
  }
  const outside = focusTrail.filter((f) => !f.inDialog && !f.inOverlay)
  const infoBeforeClose = await visibleOverlayInfo(page)
  const closed = await closeOverlayByEscape(page)
  const after = await activeInfo(page)
  const triggerDesc = target.target.desc
  const focusReturned = after.uid === triggerDesc.uid ||
    (after.tag === triggerDesc.tag && after.name === triggerDesc.name && after.name !== '')
  const openedOk = target.opened && closed
  const detail = `第 ${target.target.steps} 次 Tab 聚焦“${short(triggerDesc.name, 36)}”，Enter 打开；标题“${short(infoBeforeClose?.title, 50)}”；role=${infoBeforeClose?.role || '—'}；弹窗内 Tab 10 步，逃出 ${outside.length} 次；Esc 关闭=${closed}；焦点返回触发元素=${focusReturned}`
  writeJson(jsonFile, {
    browser: browserKey,
    label,
    key,
    title,
    url: page.url(),
    capturedAt: now(),
    opened: target.opened,
    prepared,
    overlay: infoBeforeClose,
    focusTrail,
    focusEscapedCount: outside.length,
    closedByEscape: closed,
    focusAfterClose: after,
    focusReturned,
    screenshot: rel(shot),
  })
  if (openedOk) {
    pass(
      `K-OVERLAY-${browserKey}-${label}-${key}`,
      'keyboard',
      `${title}可用键盘打开并用 Esc 关闭`,
      detail,
      [rel(jsonFile), rel(shot)],
    )
  } else {
    fail(
      `K-OVERLAY-${browserKey}-${label}-${key}`,
      'keyboard',
      `${title}可用键盘打开并用 Esc 关闭`,
      detail,
      [rel(jsonFile), rel(shot)],
    )
  }
  if (outside.length > 0) {
    gap(
      `K-OVERLAY-TRAP-${browserKey}-${label}-${key}`,
      'keyboard',
      `弹窗/抽屉打开时焦点保持在模态内：${title}`,
      `Tab 10 步中有 ${outside.length} 次焦点逃出模态：${outside.slice(0, 5).map((o) => `${o.tag}:${short(o.name, 20)}`).join('、')}`,
      [rel(jsonFile)],
    )
  }
  if (!focusReturned) {
    gap(
      `K-OVERLAY-FOCUS-${browserKey}-${label}-${key}`,
      'keyboard',
      `弹窗/抽屉 Esc 关闭后焦点返回触发元素：${title}`,
      `关闭后焦点为 ${after.tag} “${short(after.name, 36)}”，未回到 “${short(triggerDesc.name, 36)}”`,
      [rel(jsonFile)],
    )
  }
  return { available: true, opened: target.opened, closed, info: infoBeforeClose, focusEscapedCount: outside.length, focusReturned }
}

async function overflowInfo(page) {
  return page.evaluate(() => {
    const isVisible = (el) => {
      if (el.getClientRects().length === 0) return false
      const self = typeof el.checkVisibility === 'function'
        ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
        : (() => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 })()
      if (self) return true
      // Element Plus 透明真实 input 的视觉宿主
      const host = el.closest?.('.el-select, .el-input, .el-textarea, .el-radio, .el-radio-button, .el-checkbox, .el-switch, .el-pagination')
      return !!(host && host !== el && host.getClientRects().length > 0)
    }
    const clippedAncestor = (el) => {
      let p = el.parentElement
      while (p && p !== document.documentElement) {
        const cs = getComputedStyle(p)
        if (['auto', 'scroll', 'hidden', 'clip'].includes(cs.overflowX)) return true
        p = p.parentElement
      }
      return false
    }
    const iw = window.innerWidth
    const sw = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)
    const offenders = []
    const fixedOffscreen = []
    for (const el of document.querySelectorAll('body *')) {
      if (!isVisible(el)) continue
      const r = el.getBoundingClientRect()
      if (r.width <= 0) continue
      const cs = getComputedStyle(el)
      if (cs.position === 'fixed') {
        if (r.right > iw + 2 || r.left < -2) {
          fixedOffscreen.push(`${el.tagName.toLowerCase()}.${String(el.className || '').split(/\s+/).slice(0, 2).join('.')}`)
        }
        continue
      }
      if (r.right <= iw + 2) continue
      if (cs.overflowX === 'auto' || cs.overflowX === 'scroll') continue
      if (clippedAncestor(el)) continue
      offenders.push(`${el.tagName.toLowerCase()}.${String(el.className || '').split(/\s+/).slice(0, 2).join('.')}:+${Math.round(r.right - iw)}px`)
    }
    const interactiveSelector = 'a[href],button,input,select,textarea,[role="button"],[role="tab"],[role="switch"],[tabindex]:not([tabindex="-1"])'
    const interactive = [...document.querySelectorAll(interactiveSelector)].filter((el) => {
      if (el.disabled) return false
      if (el.tagName === 'INPUT' && el.type === 'hidden') return false
      // 移动端关闭状态的侧栏/菜单以 inert + aria-hidden 隐藏但仍保留布局盒，不应算作不可操作控件
      if (el.closest('[inert], [aria-hidden="true"]')) return false
      return isVisible(el)
    })
    const clippedInteractive = []
    const zeroSizeInteractive = []
    for (const el of interactive) {
      const r = el.getBoundingClientRect()
      const name = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 70)
      if (r.width < 4 || r.height < 4) {
        zeroSizeInteractive.push(`${el.tagName.toLowerCase()} “${name}” ${Math.round(r.width)}x${Math.round(r.height)}`)
        continue
      }
      if ((r.right > iw + 2 || r.left < -2) && !clippedAncestor(el)) {
        clippedInteractive.push(`${el.tagName.toLowerCase()} “${name}” x=${Math.round(r.x)} right=${Math.round(r.right)}`)
      }
    }
    const clippedTextCandidates = []
    for (const el of document.querySelectorAll('main *')) {
      if (!isVisible(el)) continue
      const cs = getComputedStyle(el)
      if (!['hidden', 'clip'].includes(cs.overflowX)) continue
      if (el.scrollWidth <= el.clientWidth + 2) continue
      const text = (el.innerText || '').replace(/\s+/g, ' ').trim()
      if (!text) continue
      clippedTextCandidates.push(`${el.tagName.toLowerCase()}.${String(el.className || '').split(/\s+/).slice(0, 2).join('.')}: ${text.slice(0, 60)}`)
    }
    const tables = [...document.querySelectorAll('.echart__table-wrap, .table-scroll, .el-table__body-wrapper')]
      .filter(isVisible)
      .map((e) => ({ sw: e.scrollWidth, cw: e.clientWidth, overflowX: getComputedStyle(e).overflowX }))
    return {
      innerWidth: iw,
      innerHeight: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio,
      scrollWidth: sw,
      overflow: sw > iw + 2,
      offenders: offenders.slice(0, 15),
      fixedOffscreen: [...new Set(fixedOffscreen)].slice(0, 10),
      interactiveCount: interactive.length,
      clippedInteractive,
      zeroSizeInteractive,
      clippedTextCandidates: clippedTextCandidates.slice(0, 12),
      tables,
      scrollHeight: Math.round(document.documentElement.scrollHeight),
      bodyScrollWidth: document.body.scrollWidth,
    }
  })
}

async function overlayFit(page) {
  return page.evaluate(() => {
    const visible = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
    const specific = [...document.querySelectorAll('.el-dialog, .el-drawer')].filter(visible)
    const nodes = specific.length ? specific : [...document.querySelectorAll('[role="dialog"]')].filter(visible)
    const d = nodes[0]
    if (!d) return null
    const iw = window.innerWidth
    const r = d.getBoundingClientRect()
    const buttons = [...d.querySelectorAll('button')].filter(visible)
    const clippedButtons = buttons.map((b) => {
      const br = b.getBoundingClientRect()
      return { name: (b.getAttribute('aria-label') || b.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60), x: Math.round(br.x), right: Math.round(br.right), w: Math.round(br.width), h: Math.round(br.height) }
    }).filter((b) => b.right > iw + 2 || b.x < -2 || b.w < 4 || b.h < 4)
    const body = d.querySelector('.el-dialog__body, .el-drawer__body') || d
    return {
      title: (d.querySelector('.el-dialog__title, .el-drawer__header h3, .el-drawer__header')?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120),
      width: Math.round(r.width), height: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right),
      innerWidth: iw,
      fitsViewport: r.left >= -2 && r.right <= iw + 2,
      scrollWidth: d.scrollWidth, clientWidth: d.clientWidth,
      internalHorizontalOverflow: d.scrollWidth > d.clientWidth + 2,
      bodyScrollWidth: body.scrollWidth, bodyClientWidth: body.clientWidth,
      bodyHorizontalOverflow: body.scrollWidth > body.clientWidth + 2,
      clippedButtons,
      closeButtonVisible: !!d.querySelector('.el-dialog__headerbtn, .el-drawer__close-btn') &&
        visible(d.querySelector('.el-dialog__headerbtn, .el-drawer__close-btn')),
    }
  })
}

async function zoomLogin(browserObj, browserKey) {
  const context = await browserObj.newContext({
    viewport: { width: 720, height: 450 },
    deviceScaleFactor: 2,
    locale: 'zh-CN',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  page.setDefaultNavigationTimeout(90000)
  trackPage(page, `zoom:${browserKey}:login`)
  const file = path.join(DIR.zoom, `${browserKey}-login-720.json`)
  const shot = path.join(DIR.zoom, `${browserKey}-login-720.png`)
  try {
    await openLogin(page)
    const m = await overflowInfo(page)
    await page.screenshot({ path: shot, fullPage: true })
    const ok = m.innerWidth === 720 && !m.overflow && m.offenders.length === 0 && m.clippedInteractive.length === 0 && m.zeroSizeInteractive.length === 0
    const detail = `方法=720×450 CSS 视口、DPR=2（1440×900 的 200% 等效），实际 innerWidth=${m.innerWidth}、DPR=${m.devicePixelRatio}；scrollWidth=${m.scrollWidth}/innerWidth=${m.innerWidth}；横向溢出=${m.overflow}；溢出元素 ${m.offenders.length} 个；交互控件 ${m.interactiveCount} 个，横向裁切 ${m.clippedInteractive.length} 个、零尺寸 ${m.zeroSizeInteractive.length} 个；页面高度 ${m.scrollHeight}px`
    if (ok) pass(`Z-OVERFLOW-${browserKey}-login-720`, 'zoom', '200% 等效：登录页无横向溢出/裁切/不可操作控件', detail, [rel(file), rel(shot)])
    else fail(`Z-OVERFLOW-${browserKey}-login-720`, 'zoom', '200% 等效：登录页无横向溢出/裁切/不可操作控件', `${detail}；溢出=${m.offenders.join('、') || '—'}；裁切=${m.clippedInteractive.join('、') || '—'}；零尺寸=${m.zeroSizeInteractive.join('、') || '—'}`, [rel(file), rel(shot)])
    writeJson(file, {
      browser: browserKey, label: 'login', capturedAt: now(),
      method: 'Chromium context viewport 720x450, deviceScaleFactor 2; equivalent to 1440x900 browser page zoom 200% for CSS layout',
      measurement: m, screenshot: rel(shot),
    })
  } catch (err) {
    fail(`Z-ERROR-${browserKey}-login-720`, 'zoom', '200% 等效检查异常：login', String(err?.message || err), [rel(file)])
  } finally {
    await context.close()
  }
}

async function zoomPage(browserObj, { label, path: pathname, expectedPath, overlays = [], browserKey, storageState }) {
  const context = await browserObj.newContext({
    viewport: { width: 720, height: 450 },
    deviceScaleFactor: 2,
    locale: 'zh-CN',
    storageState,
    acceptDownloads: true,
  })
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  page.setDefaultNavigationTimeout(90000)
  trackPage(page, `zoom:${browserKey}:${label}`)
  const file = path.join(DIR.zoom, `${browserKey}-${label}-720.json`)
  const shot = path.join(DIR.zoom, `${browserKey}-${label}-720.png`)
  try {
    const meta = await openApp(page, pathname, expectedPath, `zoom-${label}`, 900).catch(() => null)
    if (!meta) {
      fail(`Z-OPEN-${browserKey}-${label}-720`, 'zoom', `200% 等效视口打开：${label}`, '页面未能打开', [rel(file)])
      return
    }
    const m = await overflowInfo(page)
    await page.screenshot({ path: shot, fullPage: true })
    const ok = m.innerWidth === 720 && !m.overflow && m.offenders.length === 0 && m.clippedInteractive.length === 0 && m.zeroSizeInteractive.length === 0
    const detail = `方法=720×450 CSS 视口、DPR=2（1440×900 的 200% 等效），实际 innerWidth=${m.innerWidth}、DPR=${m.devicePixelRatio}；scrollWidth=${m.scrollWidth}/innerWidth=${m.innerWidth}；横向溢出=${m.overflow}；溢出元素 ${m.offenders.length} 个；交互控件 ${m.interactiveCount} 个，横向裁切 ${m.clippedInteractive.length} 个、零尺寸 ${m.zeroSizeInteractive.length} 个；页面高度 ${m.scrollHeight}px`
    if (ok) pass(`Z-OVERFLOW-${browserKey}-${label}-720`, 'zoom', `200% 等效：无横向溢出/裁切/不可操作控件：${label}`, detail, [rel(file), rel(shot)])
    else fail(`Z-OVERFLOW-${browserKey}-${label}-720`, 'zoom', `200% 等效：无横向溢出/裁切/不可操作控件：${label}`, `${detail}；溢出=${m.offenders.join('、') || '—'}；裁切=${m.clippedInteractive.join('、') || '—'}；零尺寸=${m.zeroSizeInteractive.join('、') || '—'}`, [rel(file), rel(shot)])
    const overlayResults = []
    for (const ov of overlays) {
      let prepared = null
      if (ov.prepare) {
        prepared = await ov.prepare(page)
        if (!prepared?.ok) {
          info(`Z-PREPARE-${browserKey}-${label}-${ov.key}-720`, 'zoom', `200% 下${ov.title}：键盘准备步骤未完成`, `准备步骤失败：${short(prepared?.reason || '未知原因', 160)}`, [])
        }
      }
      const target = await openOverlayViaKeyboard(page, ov.trigger)
      if (!target.target.found) {
        info(`Z-OVERLAY-${browserKey}-${label}-${ov.key}-720`, 'zoom', `200% 下弹窗/抽屉可用：${ov.title}（无触发入口，不判失败）`, `按 Tab 未找到该只读触发入口`, [])
        overlayResults.push({ key: ov.key, available: false })
        continue
      }
      if (!target.opened) {
        fail(`Z-OVERLAY-${browserKey}-${label}-${ov.key}-720`, 'zoom', `200% 下弹窗/抽屉可用：${ov.title}`, `第 ${target.target.steps} 次 Tab 并 Enter 后未出现弹窗/抽屉`, [rel(file)])
        overlayResults.push({ key: ov.key, available: true, opened: false })
        continue
      }
      const fit = await overlayFit(page)
      const os = path.join(DIR.zoom, `${browserKey}-${label}-overlay-${ov.key}-720.png`)
      await page.screenshot({ path: os, fullPage: false })
      const oOk = !!fit && fit.fitsViewport && !fit.internalHorizontalOverflow && fit.clippedButtons.length === 0
      const oDetail = `弹窗宽 ${fit?.width}、left=${fit?.left}、right=${fit?.right}、视口 ${fit?.innerWidth}；fitsViewport=${fit?.fitsViewport}；内部横向溢出=${fit?.internalHorizontalOverflow}；body 横向溢出=${fit?.bodyHorizontalOverflow}；按钮横向裁切 ${fit?.clippedButtons.length} 个（${fit?.clippedButtons.map((b) => b.name).join('、') || '—'}）；关闭按钮可见=${fit?.closeButtonVisible}`
      if (oOk) pass(`Z-OVERLAY-${browserKey}-${label}-${ov.key}-720`, 'zoom', `200% 下弹窗/抽屉无横向溢出且控件可操作：${ov.title}`, oDetail, [rel(os)])
      else fail(`Z-OVERLAY-${browserKey}-${label}-${ov.key}-720`, 'zoom', `200% 下弹窗/抽屉无横向溢出且控件可操作：${ov.title}`, oDetail, [rel(os)])
      const closed = await closeOverlayByEscape(page)
      overlayResults.push({ key: ov.key, available: true, opened: true, prepared, overlay: fit, closedByEscape: closed, screenshot: rel(os) })
      if (!closed) fail(`Z-OVERLAY-ESC-${browserKey}-${label}-${ov.key}-720`, 'zoom', `200% 下 Esc 关闭弹窗/抽屉：${ov.title}`, 'Esc 后仍有可见弹窗/抽屉', [rel(file)])
    }
    // 记录为 200% 证据：把页级测量和弹窗结果写入同一 JSON
    writeJson(file, {
      browser: browserKey, label, url: page.url(), capturedAt: now(),
      method: 'Chromium context viewport 720x450, deviceScaleFactor 2; equivalent to 1440x900 browser page zoom 200% for CSS layout',
      meta, measurement: m, overlays: overlayResults, screenshot: rel(shot),
    })
  } catch (err) {
    fail(`Z-ERROR-${browserKey}-${label}-720`, 'zoom', `200% 等效检查异常：${label}`, String(err?.message || err), [rel(file)])
  } finally {
    await context.close()
  }
}

function pdfPageCount(buffer) {
  const s = buffer.toString('latin1')
  const m = /\/Type\s*\/Pages[\s\S]{0,800}?\/Count\s+(\d+)/.exec(s)
  if (m) return Number(m[1])
  const counts = [...s.matchAll(/\/Count\s+(\d+)/g)].map((x) => Number(x[1]))
  return counts.length ? Math.max(...counts) : null
}

async function makePdf(browserObj, { label, path: pathname, expectedPath, browserKey, storageState }) {
  const context = await browserObj.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN', storageState, acceptDownloads: true })
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  page.setDefaultNavigationTimeout(90000)
  trackPage(page, `pdf:${browserKey}:${label}`)
  const pdfFile = path.join(DIR.print, `${browserKey}-${label}.pdf`)
  const pngFile = path.join(DIR.print, `${browserKey}-${label}-print.png`)
  const jsonFile = path.join(DIR.print, `${browserKey}-${label}.json`)
  try {
    const meta = await openApp(page, pathname, expectedPath, `pdf-${label}`, 1200).catch(() => null)
    if (!meta) {
      fail(`PDF-OPEN-${browserKey}-${label}`, 'print', `PDF 场景页面打开：${label}`, '页面未能打开', [rel(jsonFile)])
      return
    }
    const buffer = await page.pdf({
      path: pdfFile,
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: false,
      margin: { top: '10mm', bottom: '10mm', left: '9mm', right: '9mm' },
    })
    const magic = buffer.subarray(0, 5).toString('latin1')
    const pageCount = pdfPageCount(buffer)
    const pdfOk = magic === '%PDF-' && buffer.length > 1000 && pageCount !== null && pageCount > 0
    if (pdfOk) {
      pass(`PDF-${browserKey}-${label}`, 'print', `page.pdf() 生成可读 PDF：${label}`, `%PDF- 魔数有效；文件 ${buffer.length} 字节；页数 ${pageCount}；A4、printBackground=true、页边距 10mm/10mm/9mm/9mm`, [rel(pdfFile), rel(jsonFile)])
    } else {
      fail(`PDF-${browserKey}-${label}`, 'print', `page.pdf() 生成可读 PDF：${label}`, `magic=${magic}，bytes=${buffer.length}，pages=${pageCount}`, [rel(pdfFile), rel(jsonFile)])
    }
    // 打印媒体下检查壳层/操作区隐藏、内容仍可见；此截图不是 PDF 本身，供人工复核 A4 版面。
    await page.emulateMedia({ media: 'print' })
    await page.setViewportSize({ width: 794, height: 1123 })
    await page.waitForTimeout(600)
    const printState = await page.evaluate(() => {
      const visible = (sel) => [...document.querySelectorAll(sel)].filter((el) => el.getClientRects().length > 0).length
      return {
        sidebarDisplay: document.querySelector('.sidebar') ? getComputedStyle(document.querySelector('.sidebar')).display : 'missing',
        topbarDisplay: document.querySelector('.topbar') ? getComputedStyle(document.querySelector('.topbar')).display : 'missing',
        visibleNoPrint: visible('.no-print'),
        visibleButtons: visible('main button'),
        visiblePrintButtons: [...document.querySelectorAll('main button')].filter((b) => /打印/.test(b.innerText || '')).length,
        chartCanvases: visible('.echart canvas, canvas'),
        tables: visible('main table'),
        mainTextLength: (document.querySelector('main')?.innerText || '').length,
        pageScrollWidth: document.documentElement.scrollWidth,
        pageInnerWidth: window.innerWidth,
        bodyTextSample: (document.querySelector('main')?.innerText || '').replace(/\s+/g, ' ').slice(0, 240),
      }
    })
    await page.screenshot({ path: pngFile, fullPage: true })
    writeJson(jsonFile, {
      browser: browserKey, label, url: page.url(), capturedAt: now(), meta,
      method: 'Playwright page.pdf({format:A4, printBackground:true, preferCSSPageSize:false, margin:10/10/9/9mm})',
      pdf: { file: rel(pdfFile), bytes: buffer.length, magic, pageCount },
      printMedia: printState,
      screenshot: rel(pngFile),
    })
    if (printState.sidebarDisplay === 'none' && printState.topbarDisplay === 'none') {
      info(`PRINT-SHELL-${browserKey}-${label}`, 'print', `打印媒体隐藏侧栏/顶栏：${label}`, `sidebar=${printState.sidebarDisplay}，topbar=${printState.topbarDisplay}，.no-print 可见 ${printState.visibleNoPrint} 个，主内容文本 ${printState.mainTextLength} 字符`, [rel(pngFile), rel(jsonFile)])
    } else {
      gap(`PRINT-SHELL-${browserKey}-${label}`, 'print', `打印媒体隐藏侧栏/顶栏：${label}`, `sidebar=${printState.sidebarDisplay}，topbar=${printState.topbarDisplay}`, [rel(pngFile), rel(jsonFile)])
    }
    if (label.startsWith('student') && printState.visibleButtons > 0) {
      gap(`PRINT-STUDENT-BUTTONS-${browserKey}-${label}`, 'print', `学生端打印媒体仍显示操作按钮（仅记录，不改代码）：${label}`, `可见 main button ${printState.visibleButtons} 个；打印按钮 ${printState.visiblePrintButtons} 个`, [rel(pngFile), rel(jsonFile)])
    }
  } catch (err) {
    fail(`PDF-ERROR-${browserKey}-${label}`, 'print', `PDF 生成异常：${label}`, String(err?.message || err), [rel(jsonFile)])
  } finally {
    await context.close()
  }
}

async function loginPageSweep(page, browserKey) {
  await openLogin(page)
  await resetFocus(page)
  const sweep = await keyboardSweep(page, { max: 60 })
  const focusShot = path.join(DIR.screenshots, `${browserKey}-login-focus.png`)
  await page.screenshot({ path: focusShot, fullPage: false })
  const shift = await shiftTabCheck(page, sweep)
  await recordKeyboardSweep(page, 'login', sweep, shift, focusShot, { browserKey, requireMain: false })
  return sweep
}

async function loginByKeyboard(page, loginName, landingPrefix, roleLabel, browserKey) {
  await openLogin(page)
  await resetFocus(page)
  await initFocusIds(page)
  const steps = []
  const press = async (key, note) => {
    await page.keyboard.press(key)
    await page.waitForTimeout(90)
    steps.push({ step: steps.length + 1, key, note, ...(await activeInfo(page)) })
  }
  await press('Tab', '首个焦点应为账号输入框')
  let d = steps[steps.length - 1]
  if (!(d.tag === 'input' && /username|账号|student|admin|teacher/i.test(`${d.inputType} ${d.name} ${d.id} ${d.cls}`))) {
    // 部分构建中第一个焦点可能是输入框 wrapper 内的 input；按实际失败记录，不伪造通过
    fail(`K-LOGIN-FIRST-${browserKey}-${roleLabel}`, 'keyboard', `登录页首个 Tab 焦点：${roleLabel}`, `实际焦点 ${d.tag} “${short(d.name, 60)}”（inputType=${d.inputType}）`, [])
  }
  await page.keyboard.type(loginName)
  steps[steps.length - 1].valueLength = await page.evaluate(() => document.activeElement?.value?.length || 0)
  await press('Tab', 'Tab 到密码')
  d = steps[steps.length - 1]
  if (!(d.tag === 'input' && d.inputType === 'password')) {
    fail(`K-LOGIN-PASSWORD-${browserKey}-${roleLabel}`, 'keyboard', `登录页 Tab 到密码框：${roleLabel}`, `实际焦点 ${d.tag} “${short(d.name, 60)}”（inputType=${d.inputType}）`, [])
  }
  await page.keyboard.type(PASSWORD)
  steps[steps.length - 1].valueLength = await page.evaluate(() => document.activeElement?.value?.length || 0)
  await press('Shift+Tab', 'Shift+Tab 回账号')
  d = steps[steps.length - 1]
  if (!(d.tag === 'input' && !/password/i.test(d.inputType))) {
    fail(`K-LOGIN-SHIFTTAB-${browserKey}-${roleLabel}`, 'keyboard', `Shift+Tab 回到账号框：${roleLabel}`, `实际焦点 ${d.tag} “${short(d.name, 60)}”`, [])
  }
  await press('Tab', 'Tab 回密码')
  await press('Tab', 'Tab 到登录按钮')
  d = steps[steps.length - 1]
  if (!(d.tag === 'button' && /登录/.test(d.name))) {
    fail(`K-LOGIN-BUTTON-${browserKey}-${roleLabel}`, 'keyboard', `Tab 到登录按钮：${roleLabel}`, `实际焦点 ${d.tag} “${short(d.name, 60)}”`, [])
  }
  const file = path.join(DIR.keyboard, `${browserKey}&login-${roleLabel}.json`)
  writeJson(file, { browser: browserKey, login: loginName, role: roleLabel, steps, capturedAt: now() })
  // 保存焦点截图（Enter 之前）
  await page.screenshot({ path: path.join(DIR.screenshots, `${browserKey}-login-${roleLabel}-submit-focus.png`), fullPage: false })
  await page.keyboard.press('Enter')
  try {
    await page.waitForURL((url) => url.pathname.startsWith(landingPrefix), { timeout: 60000 })
    await page.locator('main').first().waitFor({ state: 'visible', timeout: 60000 })
    await waitForPageIdle(page)
    await page.waitForTimeout(800)
    const meta = await pageMeta(page)
    pass(`K-LOGIN-${browserKey}-${roleLabel}`, 'keyboard', `登录页全程键盘登录（${roleLabel}）`, `Tab→账号→Tab→密码→Shift+Tab→Tab→Tab→登录按钮→Enter；登录后路径 ${meta.pathname}，标题“${short(meta.h1, 40)}”；步骤数 ${steps.length}`, [rel(file)])
    return { ok: true, meta }
  } catch (err) {
    await page.screenshot({ path: path.join(DIR.screenshots, `${browserKey}-login-${roleLabel}-failed.png`), fullPage: true }).catch(() => {})
    fail(`K-LOGIN-${browserKey}-${roleLabel}`, 'keyboard', `登录页全程键盘登录（${roleLabel}）`, `登录后未到达 ${landingPrefix}：${String(err?.message || err)}；当前路径 ${page.url()}`, [rel(file)])
    return { ok: false, meta: null }
  }
}

async function getTeacherBatchPath(page) {
  try {
    const data = await page.evaluate(async () => {
      const res = await fetch('/api/v1/batches', { credentials: 'include' })
      return { status: res.status, body: await res.json().catch(() => null) }
    })
    if (data.status === 200 && Array.isArray(data.body) && data.body.length > 0) {
      const preferred = data.body.find((b) => b.id === 1) || data.body[0]
      return { path: `/teacher/batches/${preferred.id}`, batches: data.body.map((b) => ({ id: b.id, name: b.name, status: b.status, className: b.className })) }
    }
    return { path: '/teacher/batches/1', batches: [] }
  } catch {
    return { path: '/teacher/batches/1', batches: [] }
  }
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
function overlayDefsForStudentHome() {
  return [{ key: 'exemption', title: '免测申请对话框（打开后 Esc，不提交）', trigger: (d) => d.tag === 'button' && /申请免测/.test(d.name) }]
}
async function prepareStudentHistoryRecordsTab(page) {
  // 真实键盘操作：Tab 到页签，ArrowRight 切到“全部记录”，再查找“查看拆解与报告”。
  await resetFocus(page)
  await initFocusIds(page)
  const tab = await tabUntil(page, (d) => d.role === 'tab' && /成绩对比/.test(d.name), 80)
  if (!tab.found) return { ok: false, reason: '未找到“成绩对比”页签', steps: tab.steps }
  let activeName = ''
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(280)
    activeName = await page.evaluate(() => (document.querySelector('.el-tabs__item.is-active')?.innerText || '').replace(/\s+/g, ' ').trim())
    if (/全部记录/.test(activeName)) return { ok: true, activeName, steps: tab.steps, arrowSteps: i + 1 }
  }
  return { ok: false, activeName, reason: 'ArrowRight 后未选中“全部记录”', steps: tab.steps }
}
function overlayDefsForStudentHistory() {
  return [{
    key: 'detail-drawer',
    title: '成绩详情抽屉',
    trigger: (d) => d.tag === 'button' && /查看拆解与报告/.test(d.name),
    prepare: prepareStudentHistoryRecordsTab,
  }]
}
function overlayDefsForAdminOverview() {
  return [{ key: 'export', title: '国标上报样例导出弹窗（GET 预览，下载需另点）', trigger: (d) => d.tag === 'button' && /导出 CSV/.test(d.name) }]
}
function overlayDefsForAdminRules() {
  return [{ key: 'constraints', title: '评分规则校验与版本约束弹窗', trigger: (d) => d.tag === 'button' && /校验.*约束/.test(d.name) }]
}
function overlayDefsForAdminAnnouncements() {
  return [{ key: 'create', title: '新建系统公告弹窗（不保存）', trigger: (d) => d.tag === 'button' && /新建公告/.test(d.name) }]
}
function overlayDefsForNotificationCenter() {
  return [{ key: 'preferences', title: '通知偏好弹窗（不保存）', trigger: (d) => d.tag === 'button' && /通知偏好/.test(d.name) }]
}

async function runEdgeOrChrome() {
  const exe = BROWSER_PATHS[BROWSER_KEY]
  if (!exe || !fs.existsSync(exe)) {
    unavailable(`BROWSER-${BROWSER_KEY}`, 'env', `浏览器可用：${BROWSER_KEY}`, `未找到可执行文件 ${exe || '(未配置)'}`, [])
    throw new Error(`浏览器不可用：${BROWSER_KEY}`)
  }
  browser = await chromium.launch({ executablePath: exe, headless: true })
  overhead.browserVersion = browser.version()
  overhead.executablePath = exe
  pass(`BROWSER-${BROWSER_KEY}`, 'env', `浏览器启动：${BROWSER_KEY}`, `版本 ${browser.version()}；headless=true`, [])

  const student = { label: 'student', login: 'student_a' }
  const teacher = { label: 'teacher', login: 'teacher1' }
  const admin = { label: 'admin', login: 'admin' }
  const sessions = {}

  // ---- 学生：登录页全 Tab 扫描 + 键盘登录 + 学生首页/历史页 ----
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN', acceptDownloads: true })
    const page = await ctx.newPage()
    page.setDefaultTimeout(30000)
    page.setDefaultNavigationTimeout(90000)
    trackPage(page, `${BROWSER_KEY}:student`)
    try {
      await loginPageSweep(page, `${BROWSER_KEY}`)
      const login = await loginByKeyboard(page, 'student_a', '/student', 'student', BROWSER_KEY)
      if (login.ok) {
        sessions.student = { storageState: await ctx.storageState() }
        const metaHome = await openApp(page, '/student', '/student', 'student-home')
        if (metaHome) {
          const sweep = await keyboardSweep(page)
          const focusShot = path.join(DIR.screenshots, `${BROWSER_KEY}-student-home-focus.png`)
          await page.screenshot({ path: focusShot, fullPage: false })
          const shift = await shiftTabCheck(page, sweep)
          await recordKeyboardSweep(page, 'student-home', sweep, shift, focusShot, { browserKey: BROWSER_KEY })
          await checkOverlay(page, { label: 'student-home', key: 'exemption', title: '学生首页免测申请对话框', trigger: overlayDefsForStudentHome()[0].trigger, browserKey: BROWSER_KEY, screenshotDir: DIR.screenshots })
          info(`K-OVERLAY-NOTE-${BROWSER_KEY}-student-home`, 'keyboard', '学生首页弹窗说明', '仅存在免测申请（提交型）对话框；按要求只打开并用 Esc 关闭，未提交。学生首页的只读抽屉/弹窗由学生历史页抽屉覆盖。', [])
        }
        const metaHistory = await openApp(page, '/student/history', '/student/history', 'student-history')
        if (metaHistory) {
          const sweep = await keyboardSweep(page)
          const focusShot = path.join(DIR.screenshots, `${BROWSER_KEY}-student-history-focus.png`)
          await page.screenshot({ path: focusShot, fullPage: false })
          const shift = await shiftTabCheck(page, sweep)
          await recordKeyboardSweep(page, 'student-history', sweep, shift, focusShot, { browserKey: BROWSER_KEY })
          await checkOverlay(page, { label: 'student-history', key: 'detail-drawer', title: '学生历史成绩详情抽屉', trigger: overlayDefsForStudentHistory()[0].trigger, prepare: overlayDefsForStudentHistory()[0].prepare, browserKey: BROWSER_KEY, screenshotDir: DIR.screenshots })
        }
      }
    } finally {
      await ctx.close()
    }
  }

  // ---- 教师：键盘登录 + 批次页 ----
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN', acceptDownloads: true })
    const page = await ctx.newPage()
    page.setDefaultTimeout(30000)
    page.setDefaultNavigationTimeout(90000)
    trackPage(page, `${BROWSER_KEY}:teacher`)
    try {
      const login = await loginByKeyboard(page, 'teacher1', '/teacher', 'teacher', BROWSER_KEY)
      if (login.ok) {
        sessions.teacher = { storageState: await ctx.storageState() }
        const bp = await getTeacherBatchPath(page)
        overhead.teacherBatch = bp
        const batchPath = bp.path
        const meta = await openApp(page, batchPath, batchPath, 'teacher-batch')
        if (meta) {
          const sweep = await keyboardSweep(page)
          const focusShot = path.join(DIR.screenshots, `${BROWSER_KEY}-teacher-batch-focus.png`)
          await page.screenshot({ path: focusShot, fullPage: false })
          const shift = await shiftTabCheck(page, sweep)
          await recordKeyboardSweep(page, 'teacher-batch', sweep, shift, focusShot, { browserKey: BROWSER_KEY })
          info(`K-OVERLAY-NOTE-${BROWSER_KEY}-teacher-batch`, 'keyboard', '教师批次页弹窗说明', '页面只含免测审核/成绩申诉处理等写操作流程对话框（批准/驳回/受理更正）；按只读约束未打开任何审核对话框，故不在该页执行弹窗开启/Esc 验证。侧栏/筛选/表格键盘可达性由 Tab 扫描覆盖。', [])
        }
      }
    } finally {
      await ctx.close()
    }
  }

  // ---- 管理员：键盘登录 + 总览/分析/规则/公告/通知中心 ----
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN', acceptDownloads: true })
    const page = await ctx.newPage()
    page.setDefaultTimeout(30000)
    page.setDefaultNavigationTimeout(90000)
    trackPage(page, `${BROWSER_KEY}:admin`)
    try {
      const login = await loginByKeyboard(page, 'admin', '/admin', 'admin', BROWSER_KEY)
      if (login.ok) {
        sessions.admin = { storageState: await ctx.storageState() }
        const adminPages = [
          { label: 'admin-overview', path: '/admin/overview', overlays: overlayDefsForAdminOverview() },
          { label: 'admin-analytics', path: '/admin/analytics', overlays: [] },
          { label: 'admin-rules', path: '/admin/rules', overlays: overlayDefsForAdminRules() },
          { label: 'admin-announcements', path: '/admin/announcements', overlays: overlayDefsForAdminAnnouncements() },
          { label: 'notification-center', path: '/notifications', overlays: overlayDefsForNotificationCenter() },
        ]
        for (const def of adminPages) {
          const meta = await openApp(page, def.path, def.path, def.label)
          if (!meta) continue
          const sweep = await keyboardSweep(page)
          const focusShot = path.join(DIR.screenshots, `${BROWSER_KEY}-${def.label}-focus.png`)
          await page.screenshot({ path: focusShot, fullPage: false })
          const shift = await shiftTabCheck(page, sweep)
          await recordKeyboardSweep(page, def.label, sweep, shift, focusShot, { browserKey: BROWSER_KEY })
          for (const ov of def.overlays) {
            await checkOverlay(page, { label: def.label, key: ov.key, title: ov.title, trigger: ov.trigger, prepare: ov.prepare, browserKey: BROWSER_KEY, screenshotDir: DIR.screenshots })
          }
          if (def.overlays.length === 0) {
            info(`K-OVERLAY-NOTE-${BROWSER_KEY}-${def.label}`, 'keyboard', `页面无弹窗/抽屉：${def.label}`, '该页面为只读筛选/图表/表格，无弹窗或抽屉；打印为浏览器打印流程，见 PDF 项。', [])
          }
        }
      }
    } finally {
      await ctx.close()
    }
  }

  // ---- 200% 等效视口：主要页面和弹窗 ----
  if (sessions.student && sessions.teacher && sessions.admin) {
    const teacherBatchPath = overhead.teacherBatch?.path || '/teacher/batches/1'
    const zoomDefs = [
      { role: 'student', label: 'student-home', path: '/student', expectedPath: '/student', overlays: overlayDefsForStudentHome() },
      { role: 'student', label: 'student-history', path: '/student/history', expectedPath: '/student/history', overlays: overlayDefsForStudentHistory() },
      { role: 'teacher', label: 'teacher-batch', path: teacherBatchPath, expectedPath: teacherBatchPath, overlays: [] },
      { role: 'admin', label: 'admin-overview', path: '/admin/overview', expectedPath: '/admin/overview', overlays: overlayDefsForAdminOverview() },
      { role: 'admin', label: 'admin-analytics', path: '/admin/analytics', expectedPath: '/admin/analytics', overlays: [] },
      { role: 'admin', label: 'admin-rules', path: '/admin/rules', expectedPath: '/admin/rules', overlays: overlayDefsForAdminRules() },
      { role: 'admin', label: 'admin-announcements', path: '/admin/announcements', expectedPath: '/admin/announcements', overlays: overlayDefsForAdminAnnouncements() },
      { role: 'admin', label: 'notification-center', path: '/notifications', expectedPath: '/notifications', overlays: overlayDefsForNotificationCenter() },
    ]
    await zoomLogin(browser, BROWSER_KEY)
    for (const def of zoomDefs) {
      await zoomPage(browser, { label: def.label, path: def.path, expectedPath: def.expectedPath, overlays: def.overlays, browserKey: BROWSER_KEY, storageState: sessions[def.role].storageState })
    }
  } else {
    unavailable(`Z-200-${BROWSER_KEY}`, 'zoom', '200% 等效检查', '因登录会话不完整而未运行', [])
  }

  // ---- PDF：只读页面导出 ----
  if (DO_PDF) {
    if (sessions.student && sessions.teacher && sessions.admin) {
      const teacherBatchPath = overhead.teacherBatch?.path || '/teacher/batches/1'
      const pdfDefs = [
        { role: 'student', label: 'student-home', path: '/student', expectedPath: '/student' },
        { role: 'student', label: 'student-history', path: '/student/history', expectedPath: '/student/history' },
        { role: 'teacher', label: 'teacher-batch', path: teacherBatchPath, expectedPath: teacherBatchPath },
        { role: 'admin', label: 'admin-overview', path: '/admin/overview', expectedPath: '/admin/overview' },
        { role: 'admin', label: 'admin-analytics', path: '/admin/analytics', expectedPath: '/admin/analytics' },
      ]
      for (const def of pdfDefs) {
        await makePdf(browser, { label: def.label, path: def.path, expectedPath: def.expectedPath, browserKey: BROWSER_KEY, storageState: sessions[def.role].storageState })
      }
    } else {
      unavailable(`PDF-${BROWSER_KEY}`, 'print', 'PDF 导出', '因登录会话不完整而未运行', [])
    }
  } else {
    info(`PDF-SKIP-${BROWSER_KEY}`, 'print', 'PDF 导出', 'Chrome 最小跨浏览器检查不重复 PDF；PDF 由 Edge full 运行覆盖。', [])
  }

  await browser.close()
  browser = null
}

async function runOtherBrowserChecks() {
  const checks = [
    { key: 'firefox', label: 'Firefox', path: BROWSER_PATHS.firefox },
  ]
  for (const c of checks) {
    if (!fs.existsSync(c.path)) {
      unavailable(`BROWSER-${c.key}`, 'cross-browser', `跨浏览器：${c.label}`, `本机未安装：${c.path}；未运行`, [])
    } else {
      info(`BROWSER-${c.key}`, 'cross-browser', `跨浏览器：${c.label}`, '已检测到可执行文件；本脚本未配置 Firefox 自动化驱动；本轮未运行', [])
    }
  }
  unavailable('BROWSER-safari', 'cross-browser', '跨浏览器：Safari', 'Windows 环境不可用；未运行', [])
  // 其他 Chromium 浏览器
  const others = [
    { key: 'brave', label: 'Brave', path: 'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe' },
    { key: 'opera', label: 'Opera', path: 'C:/Program Files/Opera/launcher.exe' },
  ]
  for (const c of others) {
    if (!fs.existsSync(c.path)) unavailable(`BROWSER-${c.key}`, 'cross-browser', `跨浏览器：${c.label}`, `本机未安装：${c.path}；未运行`, [])
    else info(`BROWSER-${c.key}`, 'cross-browser', `跨浏览器：${c.label}`, '已检测到但不在本轮验收范围；未运行', [])
  }
}

async function finalize() {
  overhead.finishedAt = new Date().toISOString()
  // 非 GET 请求审计
  const allowed = (m) => m.method === 'POST' && m.path.replace(/\/+$/, '') === '/api/v1/sessions'
  const unexpected = mutations.filter((m) => !allowed(m))
  if (unexpected.length === 0) {
    pass('READONLY-NO-WRITE', 'readonly', '只读网络审计：无非预期写请求', `共记录非 GET API 请求 ${mutations.length} 个，全部为登录 POST /api/v1/sessions（认证必需）。未触发公告发布/删除/撤回/恢复、免测审核、偏好保存、成绩申诉等写接口。`, [rel(path.join(EVID, `diagnostics-${RUN_LABEL}.json`))])
  } else {
    fail('READONLY-NO-WRITE', 'readonly', '只读网络审计：无非预期写请求', `发现 ${unexpected.length} 个非 GET 请求（非登录）：${unexpected.map((m) => `${m.method} ${m.path}`).join('、')}`, [rel(path.join(EVID, `diagnostics-${RUN_LABEL}.json`))])
  }
  // 控制台/页面异常
  if (pageErrors.length === 0) {
    pass('DIAG-PAGEERROR', 'diagnostics', '页面无未捕获 JS 异常', 'pageerror 事件 0 个', [rel(path.join(EVID, `diagnostics-${RUN_LABEL}.json`))])
  } else {
    fail('DIAG-PAGEERROR', 'diagnostics', '页面无未捕获 JS 异常', `${pageErrors.length} 个：${pageErrors.slice(0, 8).map((e) => `[${e.label}] ${short(e.message, 120)}`).join(' | ')}`, [rel(path.join(EVID, `diagnostics-${RUN_LABEL}.json`))])
  }
  if (consoleErrors.length === 0) {
    pass('DIAG-CONSOLE', 'diagnostics', '无未预期控制台错误', '过滤了登录前 401、预期 403 与 SSE/导航 ERR_ABORTED', [rel(path.join(EVID, `diagnostics-${RUN_LABEL}.json`))])
  } else {
    gap('DIAG-CONSOLE', 'diagnostics', '无未预期控制台错误', `${consoleErrors.length} 条：${consoleErrors.slice(0, 8).map((e) => `[${e.label}] ${short(e.text, 140)}`).join(' | ')}`, [rel(path.join(EVID, `diagnostics-${RUN_LABEL}.json`))])
  }
  if (requestFailures.length === 0) {
    pass('DIAG-REQFAIL', 'diagnostics', '无未预期网络请求失败', '过滤了 SSE/导航 ERR_ABORTED', [rel(path.join(EVID, `diagnostics-${RUN_LABEL}.json`))])
  } else {
    gap('DIAG-REQFAIL', 'diagnostics', '无未预期网络请求失败', `${requestFailures.length} 条：${requestFailures.slice(0, 8).map((r) => `[${r.label}] ${r.path} ${r.failure}`).join(' | ')}`, [rel(path.join(EVID, `diagnostics-${RUN_LABEL}.json`))])
  }
  // 人工/物理/外部项
  unverified('SR-REAL', 'manual', '真实屏幕阅读器（NVDA/JAWS/Narrator）', '本轮仅以真实键盘操作 + 可访问名称/焦点检测验证，未启动任何真实读屏工具；真实读屏逐行读表/焦点播报未验证。', [])
  unverified('PRINT-PHYSICAL', 'manual', '物理打印', '本机仅检测到虚拟打印机（如 Microsoft Print to PDF、WPS PDF、OneNote）；未连接物理打印机、未做黑白/纸质打印验证。PDF 由 Chromium page.pdf() 生成，不等同物理打印。', [])
  unverified('ZOOM-REAL-CTRL', 'manual', '真实 Ctrl+加号/系统文本缩放', '使用 720×450 CSS 视口 + DPR=2 作为 200% 浏览器页面缩放的布局等效；未实际按 Ctrl+加号或修改系统文本缩放。', [])
  unverified('GRAYSCALE-FLAG-ROLLBACK', 'manual', '灰度/功能开关与回退', '按只读约束未执行灰度发布、功能开关写入或回退；未调用真实外部模型/高德；/student/growth/meals 等可能写或外呼的页面未纳入。', [])
  unverified('REAL-MODEL-AMAP', 'manual', '真实模型/高德', '未调用真实外部模型或高德；仅验证只读页面与本地接口。', [])
  unavailable('EXCLUDED-GROWTH-MEALS', 'scope', 'growth/meals 等可能写或外呼页面', '按要求不纳入：可能触发写操作或外部调用；本轮未访问。', [])
  await runOtherBrowserChecks()

  const summary = {}
  for (const r of results) summary[r.status] = (summary[r.status] || 0) + 1
  const document = {
    runId: RUN_ID,
    ...overhead,
    summary,
    results,
    diagnostics: { pageErrors, consoleErrors, requestFailures, mutations },
  }
  writeJson(path.join(EVID, `results-${RUN_LABEL}.json`), document)
  writeJson(path.join(EVID, `diagnostics-${RUN_LABEL}.json`), {
    runId: RUN_ID, browser: BROWSER_KEY, mode: MODE, pageErrors, consoleErrors, requestFailures, mutations,
    apiRequests: Object.fromEntries(apiRequestCounts),
    pages: pageMetadata,
  })
  writeJson(path.join(EVID, `api-requests-${RUN_LABEL}.json`), Object.fromEntries(apiRequestCounts))
  console.log(`\n=== A17 ${RUN_LABEL} summary ===`)
  console.log(JSON.stringify(summary, null, 2))
  console.log(`results: ${rel(path.join(EVID, `results-${RUN_LABEL}.json`))}`)
  console.log(`diagnostics: ${rel(path.join(EVID, `diagnostics-${RUN_LABEL}.json`))}`)
  const failures = results.filter((r) => r.status === 'FAIL').length
  process.exitCode = failures ? 1 : 0
}

async function main() {
  console.log(`A17 automation run ${RUN_LABEL} at ${now()}; base=${BASE}; head=d5b2387`)
  await runEdgeOrChrome()
  await finalize()
}

main().catch(async (err) => {
  console.error('FATAL', err)
  fail(`FATAL-${RUN_LABEL}`, 'run', '运行异常', String(err?.stack || err), [])
  try {
    if (browser) await browser.close()
  } catch {}
  try {
    overhead.finishedAt = new Date().toISOString()
    const summary = {}
    for (const r of results) summary[r.status] = (summary[r.status] || 0) + 1
    writeJson(path.join(EVID, `results-${RUN_LABEL}.json`), {
      runId: RUN_ID, ...overhead, summary, results,
      diagnostics: { pageErrors, consoleErrors, requestFailures, mutations },
    })
  } catch (e) {
    console.error('failed to write results', e)
  }
  process.exitCode = 1
})
