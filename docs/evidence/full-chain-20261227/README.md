# 全系统链路跑通证据索引（阶段 A/B 与阶段 C/D 准备收口）

> 时点：2026-12-28 00:22 初版；00:57 更新（补充角色 D 套件实跑结果）  
> 依据：[全系统链路跑通执行文件](../../全系统链路跑通执行文件.md)  
> 决策与后续：用户于 2026-12-28 00:21 曾确认 **先收口已完成项，核心 E2E 与阶段 D 留待下一轮**；00:30 后继续执行，阶段 C 五链与阶段 D 已有实跑证据（见 [lead-fullchain-report.md](lead-fullchain-report.md)、[team/D-results-final.md](team/D-results-final.md)、[team/D-role-suite-results.md](team/D-role-suite-results.md)）。  
> 说明：本轮工作区存在多个并行会话（账户/通知/Announcement/UI 审计等持续改源码），**下表数字均为对应运行窗口的实测结果，不代表最终冻结基线**；未执行项不写成通过。

---

## 1. 阶段 A：静态检查与全量测试（本轮实跑）

| 项目 | 结果 | 证据 | 执行人 |
| --- | --- | --- | --- |
| 后端全量测试 | **18 个测试类、166 项，0 失败/0 错误/0 跳过，BUILD SUCCESS**；Maven 总耗时 01:03 min，退出码 0 | [backend-full.log](backend-full.log) | backend-stats（task-16） |
| 18080 健康/迁移 | `GET /api/v1/auth/csrf` 200；`health_check` 与 `health_check_test` 均为 **Flyway V14 / 39 张业务表**（不含 flyway 表），0 失败迁移 | [backend-health.log](backend-health.log) | backend-stats（task-16） |
| 前端类型检查 | `vue-tsc --noEmit` 0 错误，30.396 s，退出码 0 | [frontend-typecheck.log](frontend-typecheck.log) | frontend-viz（task-17） |
| 前端单元/组件测试 | **37 文件、180 项全部通过**，0 失败/跳过；Vitest 内部 19.86 s，退出码 0 | [frontend-vitest.log](frontend-vitest.log) | frontend-viz（task-17） |
| 前端生产构建 | `vue-tsc --noEmit && vite build` 成功，`dist` 113 个资源文件；Vite 内部 26.08 s，退出码 0 | [frontend-build.log](frontend-build.log) | frontend-viz（task-17） |

**时序边界**：后端测试运行于 23:54:07–23:55:15；前端检查运行于 23:53–23:56。此后并行会话仍在改源码（账户状态筛选、Announcement、AppLayout、测试等，最近修改 00:19），**阶段 A 数字需在最终冻结后重跑确认**。已有更早的 `stageA-*.log` 为并行/lead 批次日志，本 README 以带 `backend-full`/`frontend-*` 的 task-16/17 日志为准。

---

## 2. 阶段 B：备份与隔离

| 项目 | 记录 |
| --- | --- |
| 备份目录 | `.runtime/backup/full-chain-20261227-000032/`（`health_check`、`health_check_test` dump，worktree diff，`evidence-before.zip` 152MB，external 证据快照 71 文件） |
| 备份说明 | 由 backend-stats 在接管前完成；活跃的 full-chain 日志未纳入 zip 以避免占用冲突；备份保留本地，不提交 |
| 当前库 | 备份时 `health_check` 为 H-02 后状态；`health_check_test` 为阶段 A 后状态（7 账号，含 `imp_stu1`，不满足 aud03 的 6 账号断言） |
| 已创建的隔离库 | `health_check_chain_20261227`（并行会话用于 browser/growth）、`health_check_test_chain`、`health_check_test_notify`（并行测试） |
| 本轮未做 | 未由我方重建开发库/测试库；未停止 18080/5173；未执行 `git reset/checkout/stash/clean`；未提交 |

---

## 3. 阶段 C：核心 E2E 证据与阻塞

| 链路 | 状态 | 证据/说明 |
| --- | --- | --- |
| `browser_flow.mjs` | **25/25 通过**（并行全链路会话，18081/5173 dev，00:06:46） | [browser-flow.log](browser-flow.log)；截图已写 `docs/evidence/*.png`；无未预期 console 错误；运行库 `health_check_chain_20261227`，非最终冻结代码 |
| `growth_flow.mjs` | **19/19 项通过**（同一并行会话，00:08:23） | [growth-flow.log](growth-flow.log)；截图 `docs/evidence/growth-*.png`；需 `GROWTH_ENABLED=true`，与 browser_flow 串联在同库 |
| `aud_flow.mjs` | **未通过**（并行会话两次失败） | 第一次：`backend/target/aud-server.log` 断言失败，根因是 `spring-boot:repackage` 被运行中的 18080 jar 锁住导致 18089 未正常启动；第二次（00:17:37）：`dedicated model fixture required []`，测试库夹具不满足专用模型 fixture。日志 [aud-flow.log](aud-flow.log)；未修改端口/库名/账号断言 |
| `aud03_local.mjs` | **未执行** | 依赖 `health_check_test` 恰好 6 账号 + 本地 18765 mock；当前库 7 账号，需先按 runbook §4.2 准备 fixture |
| `analytics_flow.mjs` | **未执行** | 依赖 `AnalyticsIntegrationTest` 重建 `health_check_test`、18090 后端、5173 preview、CORS 白名单 |

### 我方对 `aud_flow.mjs` 的最小适配（已落盘，待下一轮验证）

文件：`tests/e2e/aud_flow.mjs`（+17 行，未改端口/库名/账号断言）

1. 2026-12-26 四页签改造后，`.growth-route` 位于「模型路由」页签；进入 `/admin/ext/model-console` 后先点击「模型路由」，每次 `reload` 后重新激活。
2. 为可重复执行，进入前若 `/growth/ai/model` 非 `AUTO` 或存在 `selectedKey`，先通过接口 `POST { key: 'auto' }` 复位，避免首轮失败停留在 MANUAL 后首次选择 primary 不触发请求。
3. 该适配尚未在本轮由我方完整跑通；并行会话最后一次失败为 fixture 问题，不是上述页签适配。

### 本轮 E2E 阻塞原因（非业务失败）

1. 5173 长期被并行会话占用（dev/preview/UI 审计，PID 多次变化），`aud_flow`/`aud03_local` 硬编码 5173，无法改端口绕过。
2. 18089/5173 的失败会话进程未释放，源码持续变化（Announcement/UI 审计，00:19 仍在改）；不满足“独占 DB/端口 + 源码静默≥3 分钟”。
3. `backend/target/health-check-backend-1.0.0.jar` 被并行会话构建覆盖为 1.18MB 普通 jar；aud/analytics 需从当前源码另建临时 fat jar 到独立目录，不能直接复用。
4. `.env` 当前 `MODEL_EXTERNAL_ENABLED=true`；下一轮必须按 runbook 使用本地 fake/关闭真实模型，不得调用真实外部模型。

**结论**：阶段 C 中 browser_flow/growth_flow 有并行会话的真实通过证据（运行于中间工作区），aud_flow/aud03_local/analytics_flow 未完成；**不能宣称五链全部通过**。

---

## 4. 阶段 D：脚本准备与角色套件实跑

| 产物 | 说明 |
| --- | --- |
| [full_chain_audit.mjs](../../../tests/e2e/full_chain_audit.mjs) | 1524 行；17 个步骤 + 全局 console/404/5xx 检查；覆盖登录回跳、401/403、账户中心显示名/改密、通知分页与已读/公告弹层、账号 CSV 两阶段导入、管理员总览/国标样例 CSV、GB_2014、模板/调整审核、390 无溢出、审计动作等；`node --check` 与 JSDoc/TS 静态检查通过；外部实跑结果为 **16 PASS / 3 FAIL**，详见 [lead-fullchain-report.md](lead-fullchain-report.md) 与 [team/D-results-final.md](team/D-results-final.md) |
| [audit-script-plan.md](audit-script-plan.md) | 覆盖矩阵、前置、运行命令、数据写入/清理、假定/跳过项；预计 2～4 分钟 |
| [stageD-role-scripts-plan.md](stageD-role-scripts-plan.md) | 认证/管理员/教师/学生四份全路由脚本（`full_chain_auth/admin/teacher/student.mjs`）与串行套件 `full_chain_d_suite.mjs`；覆盖、运行顺序与缺口详见该说明 |
| **角色 D 套件实跑** | **2026-12-28 00:47–00:56，串行套件 exit 0**：auth 72 项通过；admin 21 步骤 19 通过/2 门控跳过；teacher 21 通过/2 条件跳过；student 16 通过/9 条件跳过。最终日志 [stageD-role-suite-final-20261228-0103.log](stageD-role-suite-final-20261228-0103.log)，说明 [team/D-role-suite-results.md](team/D-role-suite-results.md) |
| 状态 | 角色套件已实际运行；`full_chain_audit.mjs` 外部实跑 16 PASS/3 FAIL；两者覆盖不同，不能互相替代。阶段 C 旧表为 00:22 快照，后续五链通过情况以 [lead-fullchain-report.md](lead-fullchain-report.md) 和 [task20-verification.md](task20-verification.md) 为准 |

**口径待确认**：国标样例 CSV 契约含学号/姓名（非匿名），脚本按契约列断言且不含密码/哈希；GB 夹具默认真实造数（会留 1 个 GB 批次/test）；通知翻页需 ≥11 条学生通知；模板/调整依赖 `GROWTH_ENABLED=true` + growth_flow 的 ACTIVE 计划；详见 plan。

---

## 5. 阶段 E：文档与后续

- 本轮收口记录：`docs/progress.md` 新章节、`docs/test-record.md` 新章节、本 README。
- 未改：业务源码（仅 `tests/e2e/aud_flow.mjs` 最小适配；新增 `full_chain_audit.mjs` 及并行的 `full_chain_auth/admin/teacher/student.mjs`、`full_chain_d_suite.mjs`）；数据库、迁移、既有测试脚本（browser/growth/aud03/analytics 未改）。
- 未提交/未推送；工作区仍有 180+ 并行改动（含 Announcement、账户状态、UI 审计证据等），需下一轮按组核对后统一提交。
- **下一轮执行顺序**：源码冻结并静默 → 重跑阶段 A → 按 [runbook.md](runbook.md) 备份/临时 fat jar/独占 5173 → aud fixture（6 账号 + student_a 发布 + NUTRITION 授权）→ aud_flow/aud03_local → analytics_flow → 恢复 dev 服务 → 阶段 D `full_chain_audit.mjs`（先确认 GB/通知夹具）与 `full_chain_d_suite.mjs`（认证/管理员/教师/学生全路由，**两者不得并发**；通知已读顺序见 [stageD-role-scripts-plan.md](stageD-role-scripts-plan.md)）→ 归档日志（注意 `*.log` 被忽略，需 force-add 或加例外）→ 更新全部数字。
- **不得写成已通过**：物理打印/PDF、读屏、真实外部模型/高德、RES-01/RES-02 人工双评、决策门控项（EXAM-06/AI-01/AI-07/EXAM-01/AI-09/AUD-06 剩余/FR-06 R08/R09）。

---

## 6. 最终更新（2026-12-28 01:08，Asia/Shanghai）

> 以下为**最终轮（V17）实跑结果**，优先于上文 00:22～00:57 的快照表；上文保留为过程记录。源码最后业务改动为 00:47:49（2 个前端操作列布局微调），其后未再改业务源码；截至 01:08 仍未最终冻结/未提交。

### 6.1 阶段 A（V17 源码，最终轮）

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| 后端全量 | **19 类 / 172 项**，0 失败/错误/跳过，BUILD SUCCESS | stageA-backend-final-v17.log |
| 前端 typecheck | 通过，退出码 0 | stageA-typecheck-final-v17.log |
| 前端 Vitest | **40 文件 / 197 项**通过 | stageA-vitest-final-v17.log |
| 前端 build | 成功 | stageA-build-final-v17.log |

### 6.2 阶段 C（V17 源码，五链全部通过）

| 链路 | 结果 | 证据 |
| --- | --- | --- |
| browser_flow | **25/25** | browser-flow-v17.log |
| growth_flow | **19/19** | growth-flow-v17.log |
| aud_flow | **PASS**（25.172 s） | aud-flow-v17.log |
| aud03_local | **4/4**（8.199 s） | aud03-local-v17.log |
| analytics_flow | **10/10** | analytics-flow-v17.log |

> 五链 V17 在隔离环境完成（18081/18089/18090/5176/5177 等，业务源码 00:47:49）；与外部早期 00:05–00:28 通过证据一起，见 [task20-verification.md](task20-verification.md)。aud_flow 的页签/reload/复位最小适配（tests/e2e/aud_flow.mjs）已实际用于通过运行。

### 6.3 阶段 D（V17 源码）

| 套件 | 结果 | 证据 |
| --- | --- | --- |
| 外部 fullchain_auth_flow | **61/61**（V17 package3；V16 最终轮 61/61） | tests/e2e/.runtime/package3-auth-20261228/、team/lead-stageD-auth/ |
| 外部 fullchain_pages_flow | **61/61**，退出码 0（rerun3） | stageD-pages-rerun3.log、team/lead-stageD-pages/ |
| full_chain_d_suite.mjs | **全部通过**：auth 51.4s / admin 48.9s / teacher 27.9s / student 34.4s，退出码 0 | stageD-role-suite-final-20261228-0103.log、team/D-role-suite-results.md |
| full_chain_audit.mjs v2 | **19/19 PASS，0 FAIL/0 SKIP，退出码 0**，01:06:14–01:07:47，wall 92.4s；26 张截图、1 个 CSV | task25v2-audit-single.log、team/audit-single-19-v2/、task25-audit-single.md §7 |

- **audit 单次 19/19 的最终环境**：health_check_chain_v17 + 18081（V17 jar/fixture 模型）+ 5176 preview + 5177 代理；脚本为 01:04:12 新版（预期 409 console 豁免）；运行窗口内业务源码 00:47:49、脚本 01:04:12 均未变。
- **v1（chain_final）16 PASS/1 FAIL/2 SKIP 的根因**：唯一 SCHEDULED 课次已有 DONE 日志、另一课次 CANCELLED → NO_TARGET_SESSION；旧脚本未豁免预期 409 console。换 chain_v17 新夹具 + 新脚本后闭环。
- **产品级修复（external）**：GrowthTemplateService 允许 status=REJECTED 筛选（修复教师端“已驳回”422），V17 重跑 P1-03b 通过；其余失败均为脚本/夹具问题。
- **D1/D2 与 d_suite 覆盖不同**：D1 认证/会话/账户/通知/导入导出；D2 角色全路由；d_suite 四角色全路由套件；audit 为新增功能深测。均未把彼此写成互相替代。

### 6.4 仍未完成/不得宣称

- 仍为**未提交工作区**（HEAD af4d99a + 大量并行改动/证据；dirty 200+）；最终冻结、按组提交、日志 force-add、文档数字统一（H-03/H-04c）尚未完成。
- 未验证：物理打印/PDF、真实读屏、真实外部模型/高德、RES-01/RES-02 人工双评、决策门控项（EXAM-06/AI-01/AI-07/EXAM-01/AI-09/AUD-06 剩余/FR-06 R08/R09）。
- 18080/5173/5175 残留 preview 未由我方停止；5173 是否清理待后续统一处理。
- 外部部分 README（team/lead-stageD-auth/README.md、D-results-final.md）仍有旧数字/环境描述滞后；本 README 与 task21-verification.md、task25-audit-single.md 已标注最新口径。
