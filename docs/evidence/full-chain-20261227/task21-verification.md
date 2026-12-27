# task-21 阶段 D 证据核验与补跑记录（task-21）

> **最终补充（2026-12-28 01:08）**：`full_chain_audit.mjs` 的单次 19/19 已由 task-25 v2 在 `health_check_chain_v17` + 01:04:12 新版脚本上完成：**19 PASS / 0 FAIL / 0 SKIP，退出码 0，01:06:14–01:07:47，wall 92.4s**（18081/5176/5177，业务源码 00:47:49，脚本 before/after 均 01:04:12）。详见 [task25-audit-single.md](task25-audit-single.md) §7 与 `team/audit-single-19-v2/`。本文“截至 00:58 无单次 19/19”为当时快照，现由该 v2 结果补足；此前 v1（chain_final）为 16 PASS/1 FAIL/2 SKIP，保留作夹具问题记录。
>
> 核验人：frontend-viz（task-21）；核验/监控窗口：2026-12-28 00:33～00:58（Asia/Shanghai）。  
> 方式：先只读监控并行会话的 00:31 起 stageD 重跑（18081/5176/5177 + 后续 V17 隔离环境 18089/5176/5177、18080/5173），逐项核对原始日志/结果 JSON/截图/退出码/断言；**未停止外部 preview/进程，未修改外部原始日志，未覆盖 external 证据**；本文件为独立核验结论与补跑说明。  
> 重要口径：本文件区分「外部脚本运行结果」「本团队脚本补跑结果」「stageA 最终冻结数字」；不把旧快照数字写成最终值，不把脚本断言问题写成产品缺陷，也不把夹具缺失写成通过。

---

## 1. 最终结论摘要（截至 00:58 核验）

| 项 | 结果 | 证据/说明 |
| --- | --- | --- |
| 阶段 A 最终冻结（V17）后端 | **19 类 / 172 项，0 失败/错误/跳过，BUILD SUCCESS** | `stageA-backend-final-v17.log`（00:48:21，耗时 01:03 min） |
| 阶段 A 最终冻结（V17）前端 | **typecheck 通过；Vitest 40 文件 / 197 项通过；build 成功** | `stageA-typecheck-final-v17.log`、`stageA-vitest-final-v17.log`、`stageA-build-final-v17.log`（00:49:20） |
| 阶段 C 复核（V17） | `browser_flow` **25/25**；`growth_flow` **19/19**；`aud_flow` **退出 0**（25.172 s）；`aud03_local` **4/4**（8.199 s）；`analytics_flow` **10/10**（fixture 13/13） | `browser-flow-v17.log`、`growth-flow-v17.log`、`aud-flow-v17.log`、`aud03-local-v17.log`、`analytics-flow-v17.log`（00:52～00:56） |
| D1 认证/账户/通知/导入导出（外部 `fullchain_auth_flow.mjs`） | **61/61 PASS，0 FAIL，0 SKIP，退出码 0** | 最终 V17 运行 `tests/e2e/.runtime/package3-auth-20261228/`（00:46:19～00:46:52，5173/18080 V17）；V16 隔离环境最终运行 `team/lead-stageD-auth/result-20261227163740.json` 同为 61/61 |
| D2 三角色页面遍历（外部 `fullchain_pages_flow.mjs`） | **61/61 PASS，0 FAIL，0 SKIP，退出码 0** | Rerun3：`stageD-pages-rerun3.log`、`team/lead-stageD-pages/result.json`（00:43:22～00:45:03，5173/18080 V17；70 截图） |
| `full_chain_d_suite.mjs`（认证→管理员→教师→学生四角色，外部执行、本团队核验） | **全部通过**：最终复跑 auth exit 0（51.4s）、admin exit 0（48.9s）、teacher exit 0（27.9s）、student exit 0（34.4s），`[stageD] 结果：全部通过` | 最终日志 `stageD-role-suite-final-20261228-0103.log`（00:53:54～00:56:37，5173/18080 V17，`HC_NOTIFICATION_READ=0`）；首次全通过 `stageD-role-suite-20261228-0052.log`；汇总见 `team/D-role-suite-results.md` |
| `full_chain_audit.mjs`（新增功能深测） | **首轮 16 PASS/3 FAIL；修复后 V17 重跑 16 PASS/2 FAIL/1 SKIP**；3 个已确认修复项（P0-05/P1-03b/P1-06）在 V17 重跑中均 **PASS**；剩余 P1-04/P1-04b/P2-02 为链库夹具缺失（无 ACTIVE 计划/调整）；**截至 00:58 外部未产出单次 19/19 结果** | 首轮 `lead-stageD-pages/audit-results.json`；V17 重跑 `team/lead-stageD-audit-rerun/audit-results.json`（00:51:19）与 README；`fullchain_auth_flow` V16 首轮 P1-04/P1-04b/P2-02 曾 PASS |
| 未预期 console / 404 / 5xx | 各最终通过运行均为 **0**；V17 audit 重跑 0 console/pageerror、0 未预期 404/5xx | 各 `result.json`/`audit-results.json` 与日志 |

> 截至最终核验（00:58）：`full_chain_d_suite.mjs` 最终复跑已全部通过；`full_chain_audit.mjs` 的**单次 19/19** 干净环境重跑未产出（外部在 00:54～00:56 先完成了 aud/aud03/analytics V17 复核），其剩余 2 FAIL/1 SKIP 已定位为「隔离库无 growth_flow ACTIVE 计划/调整夹具」；详见 §5。所有 stageD 主套件均已实际执行，未把夹具缺失写成通过。

---

## 2. 环境与时间线（只读核对）

- **隔离链环境（V16 快照，00:31～00:45）**：后端 18081（`.runtime/chain-backend-src/target/health-check-backend-1.0.0.jar`，构建于 00:28:10，V16 源码快照）＋ 5176 preview（dist 构建于 00:30:52）＋ 5177 重写代理；DB `health_check_chain_final`；`browser-flow-current`（25/25，00:32:33）、`growth-flow-current`（19/19，00:34:04）、D1 auth、`full_chain_audit` 首轮、D2 pages 早期轮次在此环境完成。
- **V17 当前源码环境（00:43 起）**：`backend/target/health-check-backend-1.0.0.jar` 构建于 00:43:08；18080 于 00:43:12 重启（日志确认 Flyway 在 `health_check` 应用 V17，00:43:17）；5173 为当前源码 dev server（代理→18080）；5176 preview（dist 00:49:20）+ 5177 代理另用于 V17 隔离复跑（18081 或 18089）。
- **V17 隔离环境**：18081 使用当前 jar + `health_check_chain_final`（00:49:40 seed）；稍后 18089 使用 `health_check_test`（00:54:32 备份 `health_check_test-pre-audit-v17.sql`）复核 aud/aud03（见 §5）。
- **源码冻结核对**：最后业务源码修改为 00:47:49 的 2 个前端文件 `frontend/src/views/admin/AdminGrowthTemplates.vue`、`frontend/src/views/teacher/TeacherGrowthReviews.vue`（仅操作列 `min-width` 150→180 / 210→250 的布局微调，当前未提交）；其后无业务源码变更（检查至 00:58）。此前的业务改动：`backend/.../NotificationService.java` 00:41:02、`frontend/src/api/notification.ts` 00:41:05、`frontend/src/views/__tests__/NotificationCenter.test.ts` 00:41:07、`V17__teacher_event_notification_types.sql` 00:39:16。  
  - **覆盖时序**：阶段 A 最终 V17（typecheck 00:48:26、Vitest 00:48:39～56、build 00:49:20、后端测试 00:48:21）、audit V17 重跑（00:49:44 起，dist 00:49:20）、阶段 C V17（browser 00:52、growth 00:54、aud 00:55、aud03 00:55、analytics 00:56）、d_suite 最终复跑（00:53:54～00:56:37）均在 00:47:49 之后，覆盖最终源码；D1 package3（00:46:19～52）、D2 rerun3（00:43:22～45:03）、V16 首轮 D1/audit 早于 00:47:49，不含这 2 处布局微调（D1 认证路径不涉及这两页；d_suite 最终复跑已覆盖 `AdminGrowthTemplates`/`TeacherGrowthReviews` 页面）。
- **未停止/未修改**：5173 PID 49228、5175 PID 40320 残留 preview 未停；并行会话进程未杀；外部原始日志未覆盖；未提交 git；未改 DB（除脚本自身通过 UI/API 写入的审计与夹具，均由 external/其脚本负责）。

---

## 3. 外部 stageD 实际运行与核验（D1/D2，非 `full_chain_d_suite.mjs`）

### 3.1 D1 `fullchain_auth_flow.mjs`（外部脚本；认证/会话/账户/V14 通知/导入导出/审计）

| 运行 | 时间 | 结果 | 关键说明/证据 |
| --- | --- | --- | --- |
| 第 1 次（V16 隔离） | 00:34:23～00:35:18 | 56 PASS / 5 FAIL | T-21/T-22（T-20 退出后未重新登录，T-21 等待通知请求超时、T-22 连锁）；E-02/S-02（所需角色文案期望「管理员」，UI 为「系统管理员」）；Z-02（自产出目录被计入旧证据快照）。`stageD-auth.log`、`lead-stageD-auth/` |
| 第 2 次（临时副本） | 00:35:52～00:36:48 | 58 PASS / 3 FAIL | T-21/T-22 仍在；E-02/S-02 已改；Z-02 仍失败；`result-20261227163552.json` |
| 第 3 次（临时副本） | 00:37:04～00:37:34 | 60 PASS / 1 FAIL | 仅 Z-02（链库旧证据/并发写入）；`result-20261227163704.json` |
| 第 4 次（V16 隔离，修复后） | 00:37:39～00:38:13 | **61 PASS / 0 FAIL / 0 SKIP** | `team/lead-stageD-auth/result-20261227163740.json`、`run-20261227163740.log`；39 截图、1 下载；`stageD-auth-rerun2.log`。并发 audit 使通知初始未读=0（N-08 恢复 0） |
| 第 5 次（V17 当前源码，package3） | 00:46:19～00:46:52 | **61 PASS / 0 FAIL / 0 SKIP，退出码 0** | `tests/e2e/.runtime/package3-auth-20261228/result-20261227164619.json`、`run-20261227164619.log`；39 截图、1 下载；5173/18080 V17；临时账号已停用；通知初始未读=0 恢复；无未预期 console/pageerror；证据保护 209 文件一致 |

- 说明：`team/lead-stageD-auth/README.md`（00:57 更新）已补注“最终 61/61，以 `result-20261227164619.json` 为准”，但正文仍保留 60/1 的旧记录；且 README 指向的 `team/lead-stageD-auth/result-20261227164619.json` 在本目录并不存在，V17 package3 的 61/61 结果实际位于 `tests/e2e/.runtime/package3-auth-20261228/result-20261227164619.json`（同目录 `run-20261227164619.log`）。以原始结果 JSON/日志为准；本核验不改写外部文件。
- T-21/T-22 根因确认：`T-20` 用例以 `logoutUI` 收尾，`T-21` 未重新登录即 `openNotificationCenter`，导致等待通知请求超时；`T-22` 在未登录页等待 `.topbar__logout` 连锁失败。修复为 T-21 前重新登录并刷新受保护页触发任意 401；非产品缺陷。
- E-02/S-02：403 页面实际文案为“当前账号角色为「教师/学生」…需要「系统管理员」角色”；原脚本常量 `ROLE_ADMIN='管理员'` 过窄；修正后通过；页面语义正确。
- Z-02：原快照保护范围包含本轮自身输出/并行 ui-audit；修正为排除当前运行区并保护 209 个历史文件；最终通过。

### 3.2 D2 `fullchain_pages_flow.mjs`（外部 D2；三角色全路由只读遍历）

| 运行 | 环境 | 结果 | 失败归因 |
| --- | --- | --- | --- |
| 第 1 次（`stageD-pages-rerun.log`，00:39:35～00:40:17） | 5173→18080 | 26 项中 4 失败 + 教师阶段致命停止 | 侧栏角色工作区断言仍按旧文案「管理员/教师工作区」（当前为 `系统管理员端/教师端/学生端工作区`）；PageHeader 标题断言把 `title-right` 内“口径与约束/校验与约束”并入；均脚本期望过期 |
| 第 2 次（`stageD-pages-rerun2.log`，00:40:55～00:42:48） | 5173→18080 | 59/61 | 授权设置说明文案位于 `PageHelpTip` 的 `aria-label`（页面可见文本不含）；周报无计划 HTTP 409 属预期业务态，却被 console error 规则判失败；均脚本判定问题 |
| 第 3 次（`stageD-pages-rerun3.log`，00:43:22～00:45:03） | 5173→18080（V17） | **61/61 PASS，退出码 0** | 修复 4 处脚本期望（角色工作区文案、h1 取 span、PageHelpTip aria-label、预期 409 豁免）；70 截图；`team/lead-stageD-pages/result.json`、`summary.md`；`console-errors.log` 为“无未预期” |

- 说明：D2 首次运行的 `stageD-pages-rerun.log` 与第 2/3 次公共证据目录 `team/lead-stageD-pages/` 被后续运行覆盖（`result.json/summary.md` 以最后一次 61/61 为准）；早期失败仅保留在日志 `stageD-pages-rerun*.log`。D2 并非 `full_chain_d_suite.mjs`，但覆盖了三角色页面/菜单/越权/空态只读遍历。
- D2 本轮在 **5173→18080**（当前 V17 开发环境/`health_check`）运行，不在 5177/18081 隔离链环境；与 D1/audit 隔离环境不同，证据中已注明 `frontend=http://127.0.0.1:5173`。

---

## 4. `full_chain_audit.mjs` 核验（本团队脚本，外部首跑 + V17 修复重跑）

### 4.1 首轮（V16 隔离环境，并发 auth）

- 时间/环境：00:37:44～00:39:04；5177→5176→18081（jar 00:28:10 / dist 00:30:52，V16）；与 D1 最终运行（00:37:39～00:38:13）并发。
- 结果：**19 项：16 PASS / 3 FAIL / 0 SKIP**；无未预期 console/404/5xx。
- 证据：`lead-stageD-pages/audit-results.json`、`shots/`（20）、`downloads/`（1 CSV，`national-export-batch-2-20261228-0038.csv`）；原始运行日志 `.runtime/lead-stageD-pages.log`（注意该目录名与 D2 的 `team/lead-stageD-pages` 不同）。
- 3 个失败与根因：
  1. **P0-05** 通知弹层列表 0 与接口 2 不一致：脚本打开弹层后未等待 `.notice-row` 渲染即计数（loading 时序）＋与 D1 通知已读/恢复并发；产品功能正常（D1 N-01～N-09 全过）。
  2. **P1-03b** `GET /growth/teacher/templates?status=REJECTED` → HTTP 422“不支持的模板状态筛选”：**真实后端筛选缺口**（`GrowthTemplateService.list` 允许 DRAFT/PENDING/ENABLED/DISABLED，教师端却提供“已驳回”筛选）。已修复：允许 `REJECTED` 并更新错误提示；`mvn -DskipTests compile` 成功（`.runtime/stageD-template-fix-compile.log`，00:41:07），18080 当前 jar 实测 `REJECTED`=200、`UNKNOWN`=422。
  3. **P1-06** `page.innerText: selector: expected string, got undefined`：脚本在 `scope===page` 时误用 `page.innerText()`（应为 `page.locator('body').innerText()`）；非页面缺陷。已修复。

### 4.2 V17 修复后重跑（隔离环境，含 GB_2014 夹具）

- 时间/环境：00:49:44～00:51:19；18081 隔离 V17 + 5176 preview + 5177 代理（`AUDIT_OUT=team/lead-stageD-audit-rerun`）；日志 `.runtime/audit-rerun/audit-rerun.log`。
- 结果：**19 项：16 PASS / 2 FAIL / 1 SKIP**；无未预期 console/pageerror、无未预期 404/5xx。
- 关键修复项验证：
  - **P0-05 PASS**：弹层 2 条与接口一致；单条已读/全部已读/标记未读、未读页签、类型筛选、跨用户隔离均通过（≥11 条分页夹具不足，SKIP 分页动作）。
  - **P1-03b PASS**：教师 UI 通过 A、驳回 B；`status=REJECTED` 读取成功、意见回写；A 下架 DISABLED。
  - **P1-06 PASS**：学生乙新建真实 GB_2014 批次 #3 / test #6（报告 FALLBACK），首页总分/4 档等级带/当前等级高亮/差距提示均正确，非 mock。
  - 其他通过：登录回跳、401/403、CSV 导入、账户中心、免测筛选+国标 CSV、多标签清理、GB 只读/食物库/灰度页签、模板准备、审计标签等。
- 剩余失败/跳过及归因：
  - **P1-04 FAIL**：`读取当前计划失败：HTTP 403`。本轮隔离链库为纯 seed（未跑 growth_flow，无 ACTIVE 计划/调整夹具）；403 具体错误码未在本轮直接取证，外部 README 亦标注“根因待干净链库复核”。不是已证实的页面缺陷；首轮 V16（含 growth_flow）P1-04 已 PASS。
  - **P1-04b SKIP**：P1-04 未创建 MANUAL 调整夹具，故跳过。
  - **P2-02 FAIL**：审计页搜索“审核调整申请”未命中，因 P1-04/04b 未产生对应审计记录；级联夹具缺口。
- 结论：首轮 3 个真实/脚本失败均已修复并在 V17 重跑验证 PASS；剩余 2 FAIL+1 SKIP 均为**链库未含 growth_flow 计划/调整夹具**。需在含 `student_a` ACTIVE 计划 + SCHEDULED 课次的干净环境重跑以取得 19/19；外部随后完成了 growth_flow V17 与 stageC V17 复核，但截至 00:58 未再产出 audit 单次 19/19（见 §5）。

---

## 5. 最终补跑/复核（00:47～00:58，最终状态）

- **`full_chain_d_suite.mjs`（外部执行、本团队核验）**：
  - 00:47 首跑（`stageD-role-suite-20261228-0047.log`）：auth exit 0；admin 在 step 9 因断言期望旧文案“规则详情提示已启用版本只读”失败（当前说明移入 PageHelpTip/aria-label）；非产品缺陷。随后 `full_chain_admin.mjs` 修改 4 处脚本断言（规则只读文案、审计搜索框定位、小样本 PNG 入口选择、通知只读），`full_chain_student.mjs` 修改 2 处（计划预览标题位置、无计划周报业务空态），并单独调试通过（`stageD-admin-debug3-*.log`、`stageD-teacher-debug-*.log`、`stageD-student-debug2-*.log`）。
  - 首次全通过（`stageD-role-suite-20261228-0052.log`，00:51:50～00:54:32）：auth exit 0（53.6s）、admin exit 0（46.7s）、teacher exit 0（28.8s）、student exit 0（33.5s），`[stageD] 结果：全部通过`；admin 19 通过/2 门控跳过；teacher 21 通过/2 条件跳过；student 16 通过/9 条件缺口/0 失败。
  - **最终复跑（`stageD-role-suite-final-20261228-0103.log`，00:53:54～00:56:37）**：auth exit 0（51.4s）、admin exit 0（48.9s）、teacher exit 0（27.9s）、student exit 0（34.4s），`[stageD] 结果：全部通过`；环境 5173/18080 V17 + `HC_NOTIFICATION_READ=0`；汇总见 `team/D-role-suite-results.md`。该结果表示四角色全路由冒烟/只读交互通过，不代表写路径全验证（门控写操作仍按设计跳过；`/admin/announcements` 未纳入本套件四脚本清单）。
- **`full_chain_audit.mjs`（本团队脚本）**：
  - V17 修复重跑（`team/lead-stageD-audit-rerun/audit-results.json`，00:49:44～00:51:19）：**16 PASS / 2 FAIL / 1 SKIP**；P0-05、P1-03b、P1-06 均由 FAIL 转为 PASS；P1-04 因隔离库为纯 seed（无 growth_flow ACTIVE 计划/调整夹具；`/growth/me/plans/current` 返回 403，具体错误码待干净链库复核）FAIL，P1-04b 随之 SKIP，P2-02 因无“审核调整申请”审计记录 FAIL。
  - **跨轮证据完整性**：19 个步骤均至少在某一轮真实通过——首轮 V16（含 growth_flow/ACTIVE 计划）P1-04/P1-04b/P2-02 PASS（16/19，其余 3 项已修复）；V17 重跑 P0-05/P1-03b/P1-06 PASS（16/19，其余 3 项为夹具缺失）。**但截至 00:58 未产出单次 19/19 的干净环境结果**；外部 README 亦明确需在含 `student_a` ACTIVE 计划 + SCHEDULED 课次、无并行占用的干净链库重跑。
  - 外部在 00:54～00:56 实际用于 `aud_flow`/`aud03`/`analytics_flow` 的 V17 复核（18089 + 备份 `health_check_test-pre-audit-v17.sql`），未再产出 audit 19/19；故本核验不写成 19/19，也不把夹具缺失写成产品失败。
  - 修复的**真实产品缺口**：`GrowthTemplateService` 未允许 `REJECTED` 状态筛选（教师端“已驳回”筛选会 422）；已修复并编译成功，V17 重跑 P1-03b 验证通过。其余为脚本时序/参数/期望问题。
- **阶段 C V17 复核（外部）**：`browser_flow` **25/25**（`browser-flow-v17.log`，00:52:49；external 为 `/admin/audit` 增加分页大小 50 的脚本适配）；`growth_flow` **19/19**（`growth-flow-v17.log`，00:54:23）；`aud_flow` **退出 0 / 25.172 s**（`aud-flow-v17.log`，00:55:18）；`aud03_local` **4/4 / 8.199 s**（`aud03-local-v17.log`，00:55:47）；`analytics_flow` **10/10**（`analytics-flow-v17.log`，00:56:45；fixture 13/13，`stageC-analytics-fixture-v17.log`）。
- **阶段 A 最终 V17**：后端 **19 类 172 项**（`stageA-backend-final-v17.log`，00:48:21，BUILD SUCCESS，1:03 min）；前端 typecheck 通过（00:48:26）、Vitest **40 文件 197 项**（`stageA-vitest-final-v17.log`，00:48:56）、build 成功（`stageA-build-final-v17.log`，00:49:20）。最后业务源码改动 00:41:07，之后未再改动；上述为最终冻结数字（若后续再有源码变更需重跑）。
- **外部报告更新状态**：`lead-fullchain-report.md`（00:57 更新，附录 V17 复核数字与上述一致，但正文 §4.2 仍只写 audit 16/19，未纳入 audit V17 重跑中 P0-05/P1-03b/P1-06 PASS 与剩余夹具缺口的结论）；`team/D-results-final.md`、`team/D-role-suite-results.md`、`team/lead-stageD-audit-rerun/README.md` 已更新；`team/lead-stageD-auth/README.md` 已补 61/61 注记但旧正文与结果路径不准确（见 §3.1）；`README.md` 仍以 audit 16/3 描述，未纳入 audit V17 重跑；`D-results-final.md` 将 D1/D2 环境写为 V16（实际 rerun3/package3 在 V17 的 18080/5173）。以原始日志/结果 JSON 与本文件为准。

---

## 6. 证据索引（只读引用，未改写 external 原始日志）

- 阶段 A V17：`stageA-backend-final-v17.log`、`stageA-typecheck-final-v17.log`、`stageA-vitest-final-v17.log`、`stageA-build-final-v17.log`
- 阶段 C V17：`browser-flow-v17.log`、`growth-flow-v17.log`、`aud-flow-v17.log`、`aud03-local-v17.log`、`analytics-flow-v17.log`、`stageC-analytics-fixture-v17.log`
- D1：`team/lead-stageD-auth/`（V16 最终 61/61、早期 56/5、58/3、60/1 结果/日志/截图/下载）；`tests/e2e/.runtime/package3-auth-20261228/`（V17 61/61）；`stageD-auth*.log`
- D2：`team/lead-stageD-pages/`（V17 最终 61/61；70 截图）；`stageD-pages-rerun{,2,3}.log`
- `full_chain_audit`：首轮 `lead-stageD-pages/`（16/3）；V17 重跑 `team/lead-stageD-audit-rerun/`（16/2/1，含 README/截图/下载）；`.runtime/lead-stageD-pages.log`、`.runtime/audit-rerun/audit-rerun.log`
- `full_chain_d_suite`：`stageD-role-suite-20261228-0052.log`（首次全通过）、`stageD-role-suite-final-20261228-0103.log`（最终复跑全通过）、`stageD-role-suite-20261228-0047.log`（首跑失败/调试）；`team/D-role-suite-results.md`
- 调试/修复日志：`stageD-admin-debug*.log`、`stageD-teacher-debug-*.log`、`stageD-student-debug*.log`、`.runtime/stageD-template-fix-compile.log`
- 备份：`.runtime/backup/20261228-005432/health_check_test-pre-audit-v17.sql`、`.runtime/backup/20261228-002511/`、`.runtime/backup/20261227-234416/`
- 外部报告（部分滞后/口径差异，供对照）：`lead-fullchain-report.md`（00:57 更新 V17 附录；正文仍以 audit 16/19 描述，未纳入 V17 重跑 P0-05/P1-03b/P1-06 PASS 与夹具缺口）、`team/D-results-final.md`（D1/D2 环境写 V16，实际 rerun3/package3 在 V17）、`team/lead-stageD-auth/README.md`（已补 61/61 注记，但旧正文/结果路径滞后）、`team/lead-stageD-pages/README.md`、`team/lead-stageD-audit-rerun/README.md`、`team/D-role-suite-results.md`、根 `README.md`（audit 仍写 16/3）；D2 早期失败记录以 `stageD-pages-rerun*.log` 为准

---

## 7. 未验证 / 不得写成通过

- 真实外部模型、真实高德 Key/实时数据（仅 fixture/空态/降级）；物理打印/PDF、读屏、灰度/色觉、跨浏览器、真实手机、≥11 条通知分页夹具。
- 决策门控项 EXAM-06/AI-01/AI-07/EXAM-01/AI-09/AUD-06 剩余/FR-06 R08-R09 只登记，未实现、未验证。
- D1/D2/audit/d_suite 并非同一套脚本：D1/D2 是外部脚本，`full_chain_d_suite.mjs` 为四角色套件，三者的覆盖有重叠但不等价；不能用一个替代另一个的通过结论。
- V17 后新增的删除通知、管理端公告、教师事件通知等后续功能，原则上未被本次 stageD 主套件完整覆盖（另有 `notification_delete_flow.mjs`、`admin_announcements_flow.mjs`、`teacher_event_notifications_flow.mjs` 及 UI-audit 证据，另行归档）。
- 并发窗口：D1 最终（V16）与 audit 首轮并发导致通知初始未读状态/弹层时序干扰；audit V17 重跑与并行服务启动窗口重叠也影响了链库夹具。clean 单跑结果优先。
- **脚本适配（非产品代码）**：外部为对齐当前 UI 对 `fullchain_auth_flow.mjs`、`fullchain_pages_flow.mjs`、`full_chain_admin.mjs`、`full_chain_student.mjs`、`browser_flow.mjs` 做了断言/选择器/分页适配（详见各 README/`D-role-suite-results.md` §2）；产品代码仅修复 `GrowthTemplateService` 的 REJECTED 筛选缺口（已编译并验证）。`full_chain_audit.mjs` 的 P0-05 等待与 P1-06 innerText 修复属脚本修复。
- 退出码：D1/D2/audit 的 shell 退出码并非每次都落盘；能取得的结果 JSON（`exitCode`）与 PASS/FAIL 摘要已引用，其余以日志汇总为准，不虚构。

---

## 8. 建议

1. 以本文件 §1/§5 的 V17 最终结果为准更新 `progress.md`/`test-record.md`/README；外部 D1 README 正文的 60/1 应改为 61/61（并修正 package3 结果路径），`D-results-final.md` 的 D1/D2 环境描述（V16）应改为 V17 实际运行环境，`lead-fullchain-report.md`/根 `README.md` 应补入 audit V17 重跑结论（P0-05/P1-03b/P1-06 PASS，剩余为夹具缺失）。
2. `full_chain_audit.mjs` 若要单次 19/19，需在含 growth_flow 的干净环境重跑（`student_a` ACTIVE 计划 + SCHEDULED 课次、无并行服务占用）；或把 P1-04 的 403 无授权/无计划识别为 SKIP、P2-02 相应条件化（属脚本健壮性改进，不改变产品结论）。**不得把当前 16/2/1 或跨轮证据写成单次 19/19。**
3. 后续任何业务源码变更后，重跑阶段 A（当前 19 类 172 项 / 40 文件 197 项）与 stageD 最终套件；本文件数字仅对应 00:41 冻结后的 V17 工作区。
4. 本文件新增于 `docs/evidence/full-chain-20261227/task21-verification.md`，未改写外部原始日志/README；如归档需与 `D-role-suite-results.md`、`team/lead-stageD-audit-rerun/README.md`、`team/D-results-final.md` 一并引用。
