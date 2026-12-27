# task-20 阶段 C 核心 E2E 核验记录（复用并行会话真实证据）

> 核验时间：2026-12-28 00:30–00:32（Asia/Shanghai）
> 核验人：backend-stats（task-20）
> 依据与决定：lead 于 00:30 选择 **方案 A：复用并行 full-chain 会话已跑通的五链真实证据，不重复执行五链**；用户要求“等构建结束后自动执行”，external 会话已把 aud / aud03 / analytics 全部跑通，且使用了 backend-stats 对 `aud_flow.mjs` 的最小适配。
> 本文件只记录只读核验结果；**未修改 external 原始日志、截图与 `README.md`**；未启动 E2E、未重置 DB、未停止外部进程。

---

## 1. 五链证据总表

| 链路 | 结果 | 关键证据 | 运行环境（日志/端口） | 截图/文件 | 时间 | 退出码 |
| --- | --- | --- | --- | --- | --- | --- |
| `browser_flow.mjs` | **25/25 通过**；无未预期 console/页面错误 | [browser-flow.log](browser-flow.log) | 后端 18081（`backend-18081-fixture.log`：DB `health_check_chain_20261228`、Tomcat 18081）；前端 dev 5173（proxy→18081，`frontend-dev-5173-18081.log`） | 30/30 `docs/evidence/*.png`（00:05:29–00:06:45） | 00:06:46 | 未落盘（由通过摘要/无失败判定） |
| `growth_flow.mjs` | **19/19 项全部通过**（13 步） | [growth-flow.log](growth-flow.log) | 同上（18081 + 5173 dev，`health_check_chain_20261228`） | 29 张 `growth-*.png`（00:06:51–00:08:23）；2 个条件分支截图（`growth-09-meal-swap-guard.png`、`growth-16-weekly-pending.png`）本轮未触发 | 00:08:23 | 未落盘（由“全部通过 19/19 项”判定） |
| `aud_flow.mjs` | **全 PASS**：01–14（含 14-not-found / authenticated 404）+ `12-manual` + `13-auto` + `PASS serial browser flow 27265 ms` | [aud-flow.log](aud-flow.log) | 后端 18089（`backend/target/aud-server.log`：DB `health_check_test`、Tomcat 18089、PID 31388）；前端 preview 5176 + 5177 代理（`.tmp-aud-flow-5177.mjs` base=5177；`.runtime/rewrite-proxy-5177.mjs` 5177→5176；`frontend-preview-5176-18089.log`） | 15/15 `docs/evidence/aud-e2e/*.png`（00:26:36–00:26:46） | 00:26:46 | 未落盘（由 PASS 序列/无失败判定） |
| `aud03_local.mjs` | **4/4 场景通过**：`success-report`、`success-quality`、`conflict-report`、`conflict-quality`；`PASS 9076 ms`；`Provider flags restored` | [aud03-local.log](aud03-local.log)、[audit.json](../../../docs/evidence/aud03-local/audit.json) | 后端 18089（`backend/target/aud03-server.log`：DB `health_check_test`、Tomcat 18089、PID 29524）；`.tmp-aud03-5177.mjs` base=5177，经 5177→5176 代理 | 4 张 PNG；`audit.json`：`modelCalls=4`、4 个输出（2 SUCCESS + 2 CONFLICT）、6 条事件（4×LLM_CALL + 2×CONFLICT_DETECTED）、`durationMs=9076` | 00:27:18 | 未落盘（由 PASS 序列/audit.json 判定） |
| `analytics_flow.mjs` | **10/10 项全部通过** | [analytics-flow.log](analytics-flow.log) | 后端 18090（`backend/target/analytics-server.log`：DB `health_check_test`、Tomcat 18090、PID 23772）；前端 preview 5176→18090（`frontend-preview-5176-18090.log` 00:28:20） | `docs/evidence/analytics/` 11 文件（CSV/PNG/390px 截图，00:28:34–00:28:44） | 00:28:44 | 未落盘（由“全部通过 10/10 项”判定） |

**证据补链**：`analytics` 的 `health_check_test` 由 `AnalyticsIntegrationTest` 重建：`stageC-analytics-fixture.log`（00:27:44）显示 **13 tests / 0 failures / 0 errors / BUILD SUCCESS**，随后 18090 才启动并跑 `analytics_flow`；`aud03` 的夹具在 00:25:54–00:27:44 期间为 `aud_flow`/`aud03` 专用状态（seed + 删除 `student_d` + NUTRITION 授权），之后被 analytics fixture 覆盖，属预期时序。

**未把失败当通过**：对上述五个主日志做失败标记检索（`FAILED|AssertionError|Timeout|Error:|<<< FAILURE|E2E 失败|失败：`），命中数均为 **0**；各日志最后均为明确的通过摘要（25 项 / 19/19 / serial PASS / 4 个 PASS + 9076 ms / 10/10）。`aud-flow.log` 中的 401/403/404 为脚本预期的权限/未知 API 断言，非失败。

**退出码说明**：external 会话未把五条链的 shell exit code 写入上述日志或证据目录；本表“退出码”列为“未落盘”，通过结论基于 PASS 计数、无失败标记与截图/产物完整性。若 require 明确退出码，下一轮独立执行时由我方包装器记录 `$LASTEXITCODE`。

---

## 2. 对 `aud_flow.mjs` 的最小适配被 external 使用的情况

文件：[tests/e2e/aud_flow.mjs](../../../tests/e2e/aud_flow.mjs)（mtime 2026-12-28 00:17:37；`node --check` exit 0）

- **184–187 行**：进入模型控制台前 `GET /growth/ai/model`；若 `mode !== 'AUTO'` 或 `selectedKey` 非空，先 `POST /growth/ai/model {key:'auto'}`，避免上一轮失败停留在 `MANUAL/primary` 后首次选 `primary` 与当前值相同、UI 不触发 POST 导致 `waitForResponse` 超时。
- **189–198 行**：新增 `activateRoutingTab()`：点击 `.el-tabs__item` 文本「模型路由」；进入页面后调用一次。
- **202 行**：每轮选择前再次激活「模型路由」页签。
- **206–209 行**：`page.reload()` 后再次激活页签，再断言路由状态并截图。原因：12-26 四页签改造后 `.growth-route` 在第二页签，且刷新后 `el-tabs` 回落默认「模型渠道」，仅进入时切一次会导致 `locator.screenshot` 不可见。
- **未改**：端口/库名/账号断言、接口地址与业务断言；仅改页签可见性与重复执行状态复位。

**external 使用证据**：并行会话因 5173 被残留 preview 占用，生成了临时副本：

- `.tmp-aud-flow-5177.mjs`（00:26:18，base=`http://127.0.0.1:5177`），其 **184–207 行**与上述适配一致；
- `.tmp-aud03-5177.mjs`（00:27:08，base=`http://127.0.0.1:5177`）；
- `.runtime/rewrite-proxy-5177.mjs`（00:26:06）把 5177 请求的 origin/referer 改写为 5173 并转发到 5176 preview；
- 结果：`aud-flow.log` 00:26:46 出现 `PASS 12-manual` / `PASS 13-auto` / `PASS serial browser flow 27265 ms`，`aud03-local.log` 00:27:18 全部通过。**说明该适配在 external 副本中已验证有效**；我方原文件（base 仍为 5173）本轮未直接执行。

---

## 3. 时序说明（含 stageA-current 重跑与 stageD 启动）

| 时间（12-28） | 事件 |
| --- | --- |
| 00:00:32–00:00:35 | backend-stats 备份 `health_check`、`health_check_test`、worktree、services 快照（`.runtime/backup/full-chain-20261227-000032/`） |
| 00:05–00:08 | external 在 18081/5173 dev + `health_check_chain_20261228` 跑 browser_flow（25/25）、growth_flow（19/19） |
| 00:11–00:17 | external aud 三次失败（jar 锁导致 18089 未起；tab/reload；fixture 状态），未通过前不落为 PASS |
| 00:14:45–00:17:37 | backend-stats 完成 `aud_flow.mjs` 适配（页签 + reload + AUTO 复位）；未运行 E2E |
| 00:24:19–00:25:54 | external 启动 5176→18089 preview、18089 后端（PID 31388）、seed/fixture 重建 |
| 00:26:18–00:26:46 | external 用 `.tmp-aud-flow-5177.mjs`（基于我方适配）跑通 aud_flow（serial 27.265 s） |
| 00:27:02–00:27:18 | aud03 后端 18089（DB `health_check_test`）启动；aud03_local 4/4 通过（9.076 s）；provider flags restored |
| 00:27:44 | `AnalyticsIntegrationTest` 13/13 重建 `health_check_test` 夹具（`stageC-analytics-fixture.log`） |
| 00:28:20–00:28:44 | 18090 后端 + 5176 preview；analytics_flow 10/10 通过 |
| 00:29:04–00:30:52 | **并行 stageA-current 重跑**：后端 170/170（00:29:51，BUILD SUCCESS）、typecheck（00:29:58）、Vitest 40 文件/196 项（00:30:28）、build（00:30:52，11.50s）。这是 E2E 证据产生之后/并行进行的另一次全量重跑，**与五链证据不是同一次冻结代码** |
| 00:30:32–00:31:24 | 并行会话继续修改 `Notification*` 等源码 |
| 00:31:17 起 | 并行 **stageD** 启动（18081/5176/5177 等），UI 审计脚本活跃；不属 task-20，未干预 |

- `README.md`（00:27:15）早于 aud/aud03/analytics 的最终通过，仍把三链记为未执行/未通过；**本任务未修改该 README 与 external 原始日志**，由 lead/task-21 统一更新。
- E2E 证据对应的代码窗口约为 00:05–00:28；源码在 00:30–00:31 仍有变更，**不是最终冻结基线**；如果要求“冻结代码上的独立复跑”，需在下一轮窗口重做。

---

## 4. 备份与证据快照

- 主备份：`.runtime/backup/full-chain-20261227-000032/`
  - `health_check-before.sql`、`health_check_test-before.sql`、`worktree-status.txt`、`worktree-diff.patch`、`evidence-before.zip`（152MB）、`services-before.txt`；
  - `external-evidence/`（71 文件）：00:14 快照，含 browser/growth 日志 + 30 张 browser 截图 + 29 张 growth 截图；
  - `external-evidence-final/`（49 文件）：00:31 快照，含 aud/aud03/analytics 日志、`backend-target-{aud,aud03,analytics}-server.log`、`aud-e2e`(16 文件)、`aud03-local`(6 文件)、`analytics`(11 文件)、`.tmp-aud-*-5177.mjs`、`rewrite-proxy-5177.mjs`、`README.md`（当时快照）。
- 以上快照只读复制，未改动 `docs/evidence/` 下 external 原始文件；`task20-verification.md` 为本任务唯一新增证据文档（另有此前备份/临时构建目录 `.runtime/full-chain-task20/`）。

---

## 5. 当前阻塞/残留与未独立重跑边界

- **未独立重跑**：按 lead 决定 A，本任务未执行 browser/growth/aud/aud03/analytics 五链；结论为**复用并行会话真实证据 + 只读核验**，不宣称由 backend-stats 独立执行。`aud_flow.mjs` 适配由 external 副本实际验证，我方原文件仍待 clean-window 验证（若需要）。
- **非最终代码**：E2E 运行期间源码仍有修改；stageA-current 重跑晚于 E2E，且 00:30–00:31 又有 `Notification*` 变更与 stageD 启动。最终冻结基线需下一轮确认。
- **当前占用（00:32 观察）**：18080 PID 42268、5173 残留 preview PID 49228、5175 preview PID 40320；18089/18090/18765 空闲；并行 stageD 在 18081/5176/5177 启动；`dirty=220`（`git status --short`）。task-20 未停止/修改上述外部进程。
- **库状态**：`health_check_test` 当前为 analytics fixture（00:27:44 重建后）；`aud` 专用 6 账号 + NUTRITION fixture 仅用于 00:25:54–00:27:44 窗口；`health_check_chain_20261228`（browser/growth）保留未动；`health_check` 开发库未被 task-20 重置（备份保留，供下轮决定）。
- **未核实项**：五链 shell exit code 未落盘；external 会话未直接使用 `health_check` 开发库跑 browser/growth（用 `health_check_chain_20261228` 隔离库）；aud/aud03/analytics 使用 5176/5177 代理而非 5173（因 5173 被残留 preview 占用）；这些均如实记录，不写成开发库/5173 直跑。

---

## 6. 结论

- **五链在本轮（00:05–00:28）均有真实通过证据**：browser_flow 25、growth_flow 19、aud_flow 全套 PASS（含 12/13 与 serial 27.265s）、aud03_local 4/4、analytics_flow 10/10 + fixture 13/13；无失败标记，截图/CSV/PNG/audit.json 齐全。
- **task-20 按 lead 方案 A 以“核验复用”方式收口**；不重复执行五链、不修改 external 文件与 README。若后续需要“冻结代码 + 干净端口 + 明确 exit code”的独立证据，建议下一轮在 5173/18089/18090 全部释放、源码冻结后执行并保留 `task20-*` 日志。
