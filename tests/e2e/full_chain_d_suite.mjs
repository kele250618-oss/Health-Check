/**
 * 全链路阶段 D 串行套件（认证/管理员/教师/学生）。
 *
 * 前置条件：
 *   1. 阶段 B/C 已完成，后端与前端使用同一份演示库；
 *   2. 当前没有其它 Maven/Vitest/E2E/性能基准使用 3307、18080、18081、18089、18090、5173 等端口；
 *   3. 不重置数据库、不重启服务；运行前后不得手工改动演示数据。
 *
 * 用法（在 tests/e2e 目录执行）：
 *   node full_chain_d_suite.mjs
 *   $env:HC_FRONTEND = 'http://127.0.0.1:5173'; node full_chain_d_suite.mjs
 *
 * 除学生脚本默认会把 student_a 的通知标记为已读外，其余业务写检查默认关闭；如确需开启显示名/账号导入等写检查，
 * 设置 FULL_CHAIN_MUTATIONS=1（由各子脚本负责清理/说明）。如需保留未读通知给后续审计（如 full_chain_audit.mjs），
 * 请先运行后续审计，或设置 HC_NOTIFICATION_READ=0 关闭学生脚本的通知已读动作。
 * 本套件只负责按固定顺序串行执行；任一脚本失败即停止，避免相互污染。
 * 建议由调用方将输出同时保存到证据目录：
 *   node full_chain_d_suite.mjs *> docs/evidence/full-chain-20261227/stageD-suite.log
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const scripts = [
  'full_chain_auth.mjs',
  'full_chain_admin.mjs',
  'full_chain_teacher.mjs',
  'full_chain_student.mjs',
]

const missing = scripts.filter((name) => !fs.existsSync(path.join(__dirname, name)))
if (missing.length > 0) {
  console.error(`[stageD] 缺少脚本：${missing.join('、')}`)
  process.exit(1)
}

console.log(`[stageD] 将按串行顺序执行：${scripts.join(' → ')}`)
const results = []
let failed = false

for (const name of scripts) {
  const startedAt = Date.now()
  console.log(`\n[stageD] ===== ${name} 开始 =====`)
  const result = spawnSync(process.execPath, [path.join(__dirname, name)], {
    cwd: __dirname,
    env: process.env,
    stdio: 'inherit',
  })
  const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1)
  if (result.error) {
    console.error(`[stageD] ${name} 无法启动：${result.error.message}`)
  }
  const code = typeof result.status === 'number' ? result.status : 1
  results.push({ name, code, elapsed })
  console.log(`[stageD] ===== ${name} 结束：exit=${code}，耗时 ${elapsed}s =====`)
  if (result.error || code !== 0) {
    failed = true
    break
  }
}

console.log('\n[stageD] 汇总：')
for (const item of results) {
  console.log(`  ${item.name}: exit=${item.code}，${item.elapsed}s`)
}
console.log(failed ? '[stageD] 结果：失败，后续脚本未执行' : '[stageD] 结果：全部通过')
process.exit(failed ? 1 : 0)
