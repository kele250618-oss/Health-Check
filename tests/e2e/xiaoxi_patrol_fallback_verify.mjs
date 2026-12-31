// Edge + Vite 实页。仅浏览器上下文使用虚构学生与内存接口，不向开发库写会话或互动。
// 验证无独立巡逻帧穿搭（casual）的行走/折返镜像、步态起伏与开发调试输出。
// 运行：node tests/e2e/xiaoxi_patrol_fallback_verify.mjs（需 5173 已启动）。
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const out = fileURLToPath(new URL('../../docs/evidence/xiaoxi-patrol-fallback-20261231/', import.meta.url))
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'no-preference' })
  const errors = []
  const debugLogs = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', async m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 200))
    if (m.type() === 'debug' && m.text().includes('XiaoXi')) {
      try {
        const args = await Promise.all(m.args().map(a => a.jsonValue().catch(() => null)))
        debugLogs.push(args)
      } catch { /* 控制台对象序列化失败时忽略该条 */ }
    }
  })
  await page.route(url => url.pathname.startsWith('/api/'), route => {
    if (route.request().resourceType() === 'eventsource') return route.fulfill({ status: 204 })
    const path = new URL(route.request().url()).pathname
    const json = path.endsWith('/me') ? { id: 778, role: 'STUDENT', login: 'pet_fixture', displayName: '虚构学生', mustChangePassword: false }
      : path.endsWith('/csrf') ? { token: 'fixture', headerName: 'X-XSRF-TOKEN' }
      : path.endsWith('/assistant/status') ? { enabled: true }
      : path.endsWith('/pet/state') ? { persisted: false, intimacy: 0 }
      : path.endsWith('/daily-summary') ? { consents: {}, training3d: {}, diet3d: {}, todaySessions: [], notices: [], unreadNotifications: 0 }
      : path.endsWith('/weather') ? { degraded: true, source: 'DEMO', demo: true }
      : []
    return route.fulfill({ json })
  })
  await page.addInitScript(() => {
    localStorage.setItem('xiaoxi.pet.patrol.v1', 'on')
    localStorage.setItem('xiaoxi.pet.debug.v1', '1')
    localStorage.setItem('xiaoxi.pet.wardrobeOutfit.v1', 'casual')
    localStorage.setItem('xiaoxi.pet.wardrobeManual.v1', '1')
  })
  await page.goto('http://127.0.0.1:5173/student/history')
  await page.waitForFunction(() => {
    const s = window.__xiaoxiPetLiving?.engine?.getSnapshot()
    return s && s.patrolState === 'walk' && s.patrolAtlasReady === false
  }, null, { timeout: 20000 })
  await page.evaluate(() => {
    const btn = document.querySelector('.xiaoxi-greeting__close')
    if (btn instanceof HTMLElement) btn.click()
  }).catch(() => {})
  await page.mouse.move(1, 1)

  const report = await page.evaluate(async () => {
    const d = window.__xiaoxiPetLiving
    const turns = []
    const walkPoses = new Set()
    const faults = []
    let walkSamples = 0
    let bobMin = 0
    let motionScaleMin = 1
    let motionScaleMax = 1
    let lastX = null
    let currentTurn = null
    const started = performance.now()
    while (performance.now() - started < 70000 && (turns.length < 2 || d.engine.getSnapshot().patrolState === 'turn')) {
      await new Promise(requestAnimationFrame)
      const s = d.engine.getSnapshot()
      const dx = lastX == null ? 0 : s.patrolX - lastX
      if (lastX != null && Math.abs(dx) > 0.3 && s.patrolState === 'walk') {
        if (s.patrolDrawPose === 'idle') faults.push('idle-during-move')
        // 旧 Q 版素材本身朝左：向右走才镜像一次；镜像必须由移动方向决定。
        if (s.patrolMirror !== (s.direction > 0)) {
          faults.push(`walk-mirror direction=${s.direction} mirror=${s.patrolMirror} pose=${s.patrolDrawPose}`)
        }
      }
      if (s.patrolState === 'walk') {
        walkSamples += 1
        if (s.patrolDrawPose !== 'walk_1' && s.patrolDrawPose !== 'walk_2') {
          faults.push('fallback-walk-pose ' + s.patrolDrawPose)
        }
        walkPoses.add(s.patrolDrawPose)
        bobMin = Math.min(bobMin, s.motionOffsetY)
        motionScaleMin = Math.min(motionScaleMin, s.motionScaleX, s.motionScaleY)
        motionScaleMax = Math.max(motionScaleMax, s.motionScaleX, s.motionScaleY)
      }
      if (s.patrolState === 'turn') {
        if (!currentTurn || currentTurn.key !== s.patrolStateId) {
          currentTurn = { key: s.patrolStateId, frames: [], x: s.patrolX }
          turns.push(currentTurn)
        }
        const entry = `${s.patrolFrame}>${s.patrolDrawPose}@${s.patrolMirror ? 'm' : 'unm'}`
        if (currentTurn.frames.at(-1) !== entry) currentTurn.frames.push(entry)
        if (Math.abs(s.patrolX - currentTurn.x) > 0.01) faults.push('x-moved-during-turn ' + s.patrolStateId)
        if (s.vx !== 0) faults.push('vx-during-turn')
      } else {
        currentTurn = null
      }
      lastX = s.patrolX
    }
    return {
      turns,
      walkPoses: [...walkPoses],
      walkSamples,
      bobMin,
      motionScaleMin,
      motionScaleMax,
      faults: [...new Set(faults)],
      elapsedMs: Math.round(performance.now() - started),
    }
  })

  await page.waitForTimeout(400)
  const leftTurn = report.turns.find(t => t.key === 'BUMP_TURN_LEFT')
  const rightTurn = report.turns.find(t => t.key === 'BUMP_TURN_RIGHT')
  assert.ok(leftTurn, '应采到左边界转身 BUMP_TURN_LEFT')
  assert.ok(rightTurn, '应采到右边界转身 BUMP_TURN_RIGHT')
  assert.deepEqual(report.faults, [])
  assert.deepEqual(report.walkPoses.sort(), ['walk_1', 'walk_2'])
  assert.ok(report.walkSamples > 100)
  assert.ok(report.bobMin <= -0.5, `回退直行应有轻微步态起伏，实测 bobMin=${report.bobMin}`)
  assert.ok(report.motionScaleMin < 1 && report.motionScaleMax > 1, '阴影/步态缩放应随相位变化')
  // 左边界碰边向左转后向右：旧朝向 walk_2/walk_1（不镜像）→ 正面 idle → 新朝向 turn_r（镜像）。
  assert.deepEqual(leftTurn.frames, [
    'bump_l_brake>walk_2@unm', 'bump_l_pivot>walk_1@unm', 'turn_front>idle@unm', 'turn_r>walk_1@m',
  ])
  // 右边界碰边向右转后向左：旧朝向镜像 → 正面 idle → 新朝向 turn_l（不镜像）。
  assert.deepEqual(rightTurn.frames, [
    'bump_r_brake>walk_2@m', 'bump_r_pivot>walk_1@m', 'turn_front>idle@unm', 'turn_l>walk_1@unm',
  ])
  assert.deepEqual(errors, [])
  const debugObjects = debugLogs.map(([prefix, payload]) => {
    assert.equal(prefix, '[XiaoXi][patrol]')
    return payload
  })
  assert.ok(debugObjects.length > 0, '调试面板打开时应输出 patrol 调试日志')
  for (const item of debugObjects) {
    assert.equal(typeof item.state, 'string')
    assert.equal(typeof item.direction, 'string')
    assert.equal(typeof item.frameIndex, 'number')
    assert.equal(typeof item.x, 'number')
  }
  assert.ok(debugObjects.some(item => item.direction === 'left' && item.frameIndex > 0))
  assert.ok(debugObjects.some(item => item.direction === 'right'))

  const result = { width: 1280, height: 720, outfit: 'casual', report, debugLogCount: debugObjects.length, debugSample: debugObjects.slice(0, 4), errors }
  writeFileSync(out + 'edge.json', JSON.stringify(result, null, 2))
  console.log(JSON.stringify(result, null, 2))
  console.log('ALL_OK')
} finally {
  await browser.close()
}
