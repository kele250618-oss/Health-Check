# task-25 `full_chain_audit.mjs` 单次 19/19 补跑记录（v1 16/1/2；v2 新夹具 19/19）

> 执行：backend-stats（task-25），2026-12-28 01:01–01:08（Asia/Shanghai）
> 目标：隔离环境 + 18081 / 5176 preview / 5177 代理，单次跑 `full_chain_audit.mjs` 达 19/19。
> **最终结果：v2（`health_check_chain_v17` + 01:04:12 新版脚本）→ 19/19 PASS、0 FAIL、0 SKIP，退出码 0（01:06:14–01:07:47，wall 92.4s）。**
> v1（`health_check_chain_final` + 00:40:29 旧脚本）→ PASS 16 / FAIL 1 / SKIP 2，退出码 1；详见 §1–§6（保留原始记录）。
> **v2 详情见 §7。** v1 运行后 `tests/e2e/full_chain_audit.mjs` 于 01:04:12 被并行会话更新（加入预期 409 豁免），本任务未修改脚本；v2 使用该新版脚本并保持源码/脚本在运行窗口内无变化。

---

## 1. 环境与前置（运行时快照）

| 项 | 值 |
| --- | --- |
| 数据库 | `health_check_chain_final`（运行前只读核验：users 13、tests 5、ACTIVE 计划 1、SCHEDULED 课次 1、student_a 未读通知 2；`plan_session_logs` 未在预检项内，见 §3） |
| 后端 jar | `backend/target/health-check-backend-1.0.0.jar`（33,767,030 B，00:43:08，V17；与 18080 同一文件，只读使用） |
| 前端产物 | `frontend/dist`（index.html 00:49:19，V17 构建） |
| 业务源码冻结 | 最新 `backend/src/main` + `frontend/src` 为 00:47:49（`AdminGrowthTemplates.vue`、`TeacherGrowthReviews.vue`）；运行期间未变 |
| audit 脚本（运行用） | `tests/e2e/full_chain_audit.mjs` **00:40:29**，`node --check` exit 0；运行结束后 01:04:12 被并行会话修改（见 §4） |
| 后端 | 启动 PID **34384**；`DB_URL=.../health_check_chain_final`；`SERVER_ADDRESS=127.0.0.1`、`SERVER_PORT=18081`；`APP_DEMO_ENABLED=true`、`APP_COOKIE_SECURE=false`、`GROWTH_ENABLED=true`、`EXT_V2_ENABLED=true`、`EXT_BOOTSTRAP_FROM_ENV=false`；`MODEL_PROVIDER=fixture`、`MODEL_NAME=local-e2e`、`MODEL_BASE_URL=http://127.0.0.1:1/v1`、`MODEL_API_KEY=local-e2e-only`、`MODEL_EXTERNAL_ENABLED=true`、`MODEL_FALLBACK_1_ENABLED=false`（不调用真实模型） |
| 前端 preview | PID **41684**：`vite preview --host 127.0.0.1 --port 5176 --strictPort`（`VITE_PROXY_TARGET=http://127.0.0.1:18081`，当前 `frontend/dist`） |
| 重写代理 | PID **46016**：`node .runtime/rewrite-proxy-5177.mjs 5177 5176`（Origin 归一 5173） |
| 外部服务 | 18080 PID **49816**、5173 PID **49228** 全程未触碰、未停止；5175 未监听 |
| 输出目录 | `docs/evidence/full-chain-20261227/team/audit-single-19`（运行前不存在，本任务新建） |

启动后核验：`task25-backend-18081.log` 含 `Database: jdbc:mysql://127.0.0.1:3307/health_check_chain_final` 与 `Tomcat started on port 18081`；`5177 /api/v1/auth/csrf` 200；`5167`/`5176` 监听正常。18080/5173 未变。

## 2. 运行结果

```
HC_FRONTEND=http://127.0.0.1:5177
AUDIT_OUT=docs/evidence/full-chain-20261227/team/audit-single-19
node full_chain_audit.mjs
```

- 开始 01:02:16，结束 01:03:37；**退出码 1**；wall **81.6s**。
- **counts: total 19 / pass 16 / fail 1 / skip 2**；`consoleIssues=1`；`httpIssues=0`；`outOfScope=12`。
- 清理/副作用：临时账号 `e2e_aud_s_MY63J3HZ`、`e2e_aud_t_MY63J3HZ` 已停用；GB_2014 夹具复用 batch 3 / test 6；创建模板 15/16；通知全部已读（运行前 student_a 未读 2 → 运行后 0）；未调用真实模型。

### PASS（16）

`P0-01` 登录回跳矩阵、`P0-02` 未登录 401/角色 403、`P0-03` 账号 CSV 两阶段导入、`P0-04` 账户中心显示名/改密、`P0-05` 通知/公告弹层/未读/跨用户隔离、`P0-06` 免测总览+国标样例 CSV、`P1-01` 多标签会话切换、`P1-02` 各落地入口、`P1-02b` 分析页下载/打印、`P1-03` 训练模板审核、`P1-03b` 模板 UI 审核、`P1-05` GB 夹具准备、`P1-06` GB 等级带、`P2-01` 390px 无溢出、`P2-02` 审计日志核对、`GLOBAL-HTTP`。

> `P2-02` **通过**（审计页可检索显示名/改密/导入/国标导出/模板/调整；无明文密码）；`P0-05` 通过（初始未读 2、单条/全部已读/标记未读、跨用户隔离）。

### FAIL（1）

| ID | 状态 | 详情 |
| --- | --- | --- |
| `GLOBAL-CONSOLE` | **FAIL** | `[student] console: Failed to load resource: the server responded with a status of 409 (Conflict) @ http://127.0.0.1:5177/api/v1/growth/me/plans/1/adjustments` |

### SKIP（2）

| ID | 状态 | 详情 |
| --- | --- | --- |
| `P1-04` 计划调整审核（学生提交 MANUAL→教师驳回/通过→课次同步） | **SKIP** | `无法提交第 1 条 MANUAL 调整（NO_TARGET_SESSION）：没有可调整的后续课次（均已打卡或已取消）` |
| `P1-04b` 计划调整教师 UI 驳回/通过 | **SKIP** | `缺少待审核调整夹具（前置步骤跳过/失败；需 ACTIVE 计划与 SCHEDULED 课次）` |

## 3. 根因分析（fixture 为主，脚本 console 过滤为次）

### P1-04 / P1-04b：`health_check_chain_final` 缺少“可调整的 SCHEDULED 课次”

只读查询运行前/运行中的库：

- `growth_plans`：`id=1, student_id=4, status=ACTIVE`（学生甲；满足 ACTIVE 计划）。
- `plan_sessions`：
  - `id=1, plan_id=1, session_date=2026-12-29, status=SCHEDULED` —— **但 `session_logs` 已有 `id=1, session_id=1, outcome=DONE, created_at=2026-12-28 00:32:53`**；
  - `id=2, plan_id=1, session_date=2026-12-31, status=CANCELLED`。
- 后端 `GrowthAdjustmentService.resolveTargetSession`（`backend/src/main/java/com/healthcheck/growth/service/GrowthAdjustmentService.java` 139–144 行）在 `sessionId==null` 时筛出：`status=SCHEDULED` 且 `session_logs` 无记录且 `session_date >= today`。运行日 2026-12-28 下，唯一 SCHEDULED 的课次 1 已被 DONE 日志占用，课次 2 已 CANCELLED → **可调整目标为 0**，接口按设计返回 `409 NO_TARGET_SESSION`。
- 脚本 `runAdjustmentPrepare`（`tests/e2e/full_chain_audit.mjs` 1070–1103 行）提交第 1 条 MANUAL 时传 `sessionId:null`（1093 行），遇 `NO_TARGET_SESSION` 按 skipCodes 跳过（1097 行）；因此 `P1-04` SKIP；`P1-04b` 因无 `firstId` 也 SKIP。
- **结论：主要原因在 fixture**——`health_check_chain_final` 预检的“SCHEDULED 1”实际已打卡（`session_logs` 有 DONE），无一条既 SCHEDULED 又未打卡的后续课次；不是计划调整业务缺陷，也不是断言问题。P1-04/P1-04b 未执行，意味着本次运行**未验证**教师驳回/通过及课次 CANCELLED 的 UI/接口链路。

### GLOBAL-CONSOLE：上述 409 被旧脚本记为未预期 console error

- `P1-04` 尝试提交时，前端控制台出现预期内业务 409（`/growth/me/plans/1/adjustments`），P1-04 按 fixture 条件跳过，但**运行所用 00:40:29 版脚本**的 console 过滤只豁免 401/403/422，未豁免该预期 409，故记为 `GLOBAL-CONSOLE` FAIL。
- 该失败是 **P1-04 fixture 缺失的下游结果 + 旧脚本 console 过滤缺口**，不是页面异常或 API 5xx（`httpIssues=0`，无 pageerror）。
- **时序**：本任务 00:40:29 版本运行结束后，`tests/e2e/full_chain_audit.mjs` 于 **01:04:12** 被并行会话修改；当前文件 133–136 行已增加“计划调整接口预期 409 不记为未预期控制台错误”的豁免（本任务未修改脚本，也未用新版重跑）。

## 4. 源码变化与停止

- 运行开始时业务源码最新 00:47:49，audit 脚本 00:40:29；运行中未改源码。
- 01:04:12 观察到 `tests/e2e/full_chain_audit.mjs` mtime 变为 01:04:12（非本任务修改；另见并行修复）。
- 按 lead“源码再变立即停并回报”要求，01:04:43 **只停止本轮启动的 3 个进程**：
  - 18081 PID 34384（java）、5176 PID 41684（vite preview）、5177 PID 46016（rewrite proxy）；
  - 停止后 18081/5176/5177 均无监听；18080 PID 49816、5173 PID 49228 保持运行、未触碰；PIDs 记录于 `.runtime/full-chain-task25/pids.txt`。

## 5. 产物与证据

- 结果 JSON：`team/audit-single-19/audit-results.json`（15,325 B；含 19 项、FAIL/SKIP 详情、artifacts、outOfScope）。
- 截图：`team/audit-single-19/shots/` **25 张 PNG**；下载：`team/audit-single-19/downloads/national-export-batch-3-20261228-0102.csv` **1 个**。
- 主日志：`task25-audit-single.log`（5,598 B）、`task25-audit-single.err.log`（0 B）。
- 服务日志（均为本任务新建 `task25-*`，未覆盖 external 日志）：`task25-backend-18081.log`、`task25-backend-18081.err.log`、`task25-preview-5176.log`、`task25-proxy-5177.log`（各 err 为空）。
- 未生成运行前 `health_check_chain_final` dump（任务前置声明该库已核验；本轮仅做审计写入）；运行后 DB 状态供参考：student_a 未读 0、users 15（含 2 个新停用临时账号 + 4 个既有停用 e2e 账号）、plan_sessions 不变（1 SCHEDULED + 1 CANCELLED）、session_logs 1、plan_adjustments 2、audit_logs 259。

## 6. 结论与下一轮建议（未完成 19/19）

- **单次运行结果：16 PASS / 1 FAIL / 2 SKIP，退出码 1；未达 19/19。** 失败项不是业务接口/页面缺陷，而是 `chain_final` 缺少可调整 SCHEDULED 课次导致 P1-04/P1-04b 跳过，以及旧脚本未豁免该场景 409。
- 若 lead 决定补跑到 19/19，建议步骤（需另开窗口并确认）：
  1. 准备新的 `health_check_chain_final` 夹具：确保学生甲 ACTIVE 计划下存在至少 1 条 **SCHEDULED 且 `session_logs` 无记录**的课次（例如新增 2026-12-30 课次或清理该课次 DONE 日志），并恢复 student_a 未读通知=2；
  2. 使用当前 01:04:12 版 `full_chain_audit.mjs`（已含预期 409 console 豁免；本任务未验证该版本）；
  3. 依本次相同 18081/5176/5177 + `chain_final` 流程重跑，记录退出码与 19 项结果；不要再直接使用已变更后的当前 chain_final 状态（未读 0、临时账号/模板/审计已增量写入）。
- 本轮未做：未改断言、未改 audit 脚本、未重置/修复 DB、未重跑；未覆盖 external 原始日志/README；未触碰 18080/5173/5175。

---

*附：本任务 claim 时 `team_task_update` 返回 “task-25 is not ready to claim”，但任务已由 lead 分配并处于 in_progress/owner=backend-stats；已按分配执行并回报。*

---

## 7. v2 补跑（`health_check_chain_v17` + 新版脚本）：19/19 PASS

> 执行：backend-stats，2026-12-28 01:05:46–01:08（Asia/Shanghai），按 lead 指令换用新夹具与 01:04:12 新版脚本补跑一次。
> 结果：**19/19 PASS、0 FAIL、0 SKIP，退出码 0，wall 92.4s（01:06:14–01:07:47）；consoleIssues 0、httpIssues 0。目标单次 19/19 达成。**

### 7.1 前置只读核验（01:05:46）

- 数据库：`health_check_chain_v17`（不触碰已被写入的 `health_check_chain_final`）。
- users **8**、tests **4**；growth_plans：`1:ACTIVE`；plan_sessions：`1:2026-12-29:SCHEDULED`、`2:2026-12-31:SCHEDULED`；session_logs：`1:1:DONE`（课次 1 已打卡）；student_a 未读通知 **2**；plan_adjustments **0**、调整审计 **0**。
- 业务源码最新 00:47:49（`AdminGrowthTemplates.vue`/`TeacherGrowthReviews.vue`）；**audit 脚本 01:04:12**（新版，含调整接口预期 409 console 豁免）；V17 jar 33,767,030 B（00:43:08）、dist index 00:49:19。
- 18081/5176/5177 均空闲；18080 PID 49816、5173 PID 49228 未触碰。

### 7.2 服务与命令

| 项 | 值 |
| --- | --- |
| 后端 18081 | PID **17504**；`DB_URL=.../health_check_chain_v17`；`MODEL_PROVIDER=fixture`、`MODEL_NAME=local-e2e`、`MODEL_BASE_URL=http://127.0.0.1:1/v1`、`MODEL_EXTERNAL_ENABLED=true`、`MODEL_FALLBACK_1_ENABLED=false`（不调用真实模型）；`APP_DEMO_ENABLED=true`、`APP_COOKIE_SECURE=false`、`GROWTH_ENABLED=true`、`EXT_V2_ENABLED=true`、`EXT_BOOTSTRAP_FROM_ENV=false`；日志 `task25v2-backend-18081.log` 确认 DB=`health_check_chain_v17`、Tomcat 18081 |
| 前端 preview 5176 | PID **12104**；`vite preview --host 127.0.0.1 --port 5176 --strictPort`，`VITE_PROXY_TARGET=http://127.0.0.1:18081`，当前 dist |
| 代理 5177 | PID **44108**；`node .runtime/rewrite-proxy-5177.mjs 5177 5176`（Origin 归一 5173） |
| 运行命令 | `HC_FRONTEND=http://127.0.0.1:5177`、`AUDIT_OUT=docs/evidence/full-chain-20261227/team/audit-single-19-v2`，`node full_chain_audit.mjs` |
| 运行窗口 | 01:06:14–01:07:47（wall 92.4s）；退出码 **0** |
| 窗口内变化 | 脚本 before/after 均 01:04:12；业务源码 before/after 均 00:47:49（无变化） |

### 7.3 结果（19/19，全部 PASS）

- counts：**total 19 / pass 19 / fail 0 / skip 0**；consoleIssues 0、httpIssues 0；outOfScope 12（既有边界说明）。
- 关键项：
  - `P1-04` PASS：已准备 PENDING 调整夹具；
  - `P1-04b` PASS：教师 UI：调整 #1 驳回→REJECTED；调整 #2 通过→APPROVED，学生课次 **#2** 同步 CANCELLED（使用 `chain_v17` 中无 log 的 SCHEDULED 课次 id2）；
  - `P2-02` PASS：审计页可检索修改显示名/改密/批量导入/国标导出/复核模板/审核调整申请，无明文密码；
  - `GLOBAL-CONSOLE` PASS（无未预期 console/pageerror）、`GLOBAL-HTTP` PASS（无 404/5xx）；
  - 其余 PASS：P0-01/02/03/04/05/06、P1-01/02/02b/03/03b/05/06、P2-01；`P1-06` 本轮新建真实 GB_2014 夹具（batch 3 / test 6，报告 FALLBACK）。
- 产物（`team/audit-single-19-v2/`）：`audit-results.json`（15,187 B）、`shots/` **26 张 PNG**、`downloads/` **1 个 CSV**（`national-export-batch-2-20261228-0106.csv`，2 行）；主日志 `task25v2-audit-single.log`（5,412 B）；服务日志 `task25v2-backend-18081.log`、`task25v2-preview-5176.log`、`task25v2-proxy-5177.log`（对应 .err 均为 0 B）。
- 清理/副作用：临时账号 `e2e_aud_s_MY63O7OT`、`e2e_aud_t_MY63O7OT` 已停用；模板 13/14（A 通过后下架为 DISABLED、B REJECTED）；通知初始未读 2 → 全部已读；GB 夹具新建 batch 3 / test 6；调整 1 REJECTED、调整 2 APPROVED（session 2）。
- 运行后 `health_check_chain_v17`：sessions `1:SCHEDULED`、`2:CANCELLED`；session_logs 1；adjustments 2（REJECTED/APPROVED）；调整审计 4；student_a 未读 0；users 10（8 + 2 个停用临时账号）。

### 7.4 停止与结论

- 01:07:53 **只停止本轮启动的 3 个进程**：18081 PID 17504、5176 PID 12104、5177 PID 44108；停止后 18081/5176/5177 无监听；18080 PID 49816、5173 PID 49228 保持运行、未触碰；无我方残留进程。
- 未覆盖 external 原始日志/README；v1 产物（`task25-*`、`team/audit-single-19`）保留；v2 新产物使用 `task25v2-*` 与 `team/audit-single-19-v2`。
- **结论：v2 单次 19/19 PASS、退出码 0，P1-04/P1-04b/P2-02 全部通过；v1 的 P1-04/P1-04b SKIP 与 GLOBAL-CONSOLE FAIL 由 `chain_final` 无可用 SCHEDULED 课次（课次 1 已 DONE、课次 2 CANCELLED）及旧脚本未豁免 409 导致，非业务缺陷；换用 `chain_v17`（新 SCHEDULED 课次 id2 无 log）与新版脚本后已验证闭环。**
