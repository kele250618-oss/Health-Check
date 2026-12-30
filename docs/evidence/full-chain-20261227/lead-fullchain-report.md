# 全链路执行快照报告（lead，2026-12-28 00:30～00:40，Asia/Shanghai）

> 状态：**核心 C 链已跑通，阶段 D 部分通过，非最终冻结**。
> 执行时点：2026-12-28 00:30～00:40。HEAD `af4d99a` 加当时全部未提交改动；期间并行会话仍在增加 V15/V16/V17、账号/公告/通知删除/教师事件等改动，因此本报告是**快照**，不是最终工作区冻结基线。
> 本报告不修改已有历史结论；不调用真实外部模型作为通过条件；不触碰决策门控项；未提交、未清理并行会话材料。

## 1. 环境与隔离

- MySQL：`127.0.0.1:3307`（PID 51768），Flyway V15/V16 用于本轮；`health_check` 开发库未被本会话重置。
- 备份：
  - `.runtime/backup/20261227-234416/`（`health_check.sql`、`health_check_test.sql`）
  - `.runtime/backup/20261228-002511/`（`health_check_test-pre-audit.sql`，审计夹具重建前）
- 隔离库：
  - `health_check_chain_final`：browser/growth 与阶段 D 使用；当前 V16。
  - `health_check_test`：aud_flow / aud03_local / analytics_flow 使用；按 runbook 重建为「6 账号 + seed 发布 + 删除 student_d + NUTRITION 授权」，后由 `AnalyticsIntegrationTest` 重建为分析夹具。
  - `health_check_test_chain`：阶段 A 后端全量测试使用。
  - `health_check_chain_20261227` / `health_check_chain_20261228`：早期探索库，已停止使用。
- 后端：
  - `18081`：`health_check_chain_final`，fixture 模型（`MODEL_PROVIDER=fixture`、`MODEL_NAME=local-e2e`、`MODEL_BASE_URL=http://127.0.0.1:1/v1`、备用关闭），browser/growth/阶段 D 使用；结束时已停止。
  - `18089`：`health_check_test`，aud_flow/aud03 专用；已停止。
  - `18090`：`health_check_test`，analytics 专用；已停止。
  - 并行会话 `18080`/`5173`/`5175` 未停；本会话全部使用 `18081`/`18089`/`18090` 与隔离 DB。
- 前端：为避开并行会话长期占用 `5173`，本会话使用 **5177 重写代理 → 5176 preview**（5177 将 `Origin` 归一为 `http://127.0.0.1:5173` 以满足后端 CORS 白名单）。审计/分析脚本的**副本只改前端 base 为 5177**，未改脚本的 DB、端口、账号、日志断言。这是环境隔离适配，不是产品代码修改。
- 构建：当前源码在 `.runtime/chain-backend-src` 独立副本中打包为 fat jar（约 33.7MB），避免并行会话占用 `backend/target` jar 导致 repackage 锁失败。`backend/target` 中曾因失败 repackage 留下 thin jar，需后续重新打包。

## 2. 阶段 A（执行时点 00:29～00:30 快照）

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| 后端全量（隔离库 `health_check_test_chain`） | **18 类 / 170 项通过**，Failures 0、Errors 0、Skipped 0，`BUILD SUCCESS`，Maven 47.631 s，退出码 0 | `stageA-backend-test-current.log` |
| 前端 typecheck | 退出码 0 | `stageA-typecheck-current.log` |
| 前端 Vitest | **40 文件 / 196 项通过**，0 失败，退出码 0 | `stageA-vitest-current.log` |
| 前端 build | 退出码 0，Vite 构建成功 | `stageA-build-current.log` |

> 00:30 之后并行会话继续增加 V17（教师事件通知）/通知删除等，其记录见 `docs/progress.md` §86 及后续章节；本报告数字不是当前最终值。

## 3. 阶段 C 核心 E2E（全部串行）

| 链路 | 结果 | 退出码 | 证据 |
| --- | --- | --- | --- |
| `browser_flow.mjs` | **25/25 通过**，无未预期控制台/页面错误 | 0 | `browser-flow-current.log`，`docs/evidence/01-*.png` 等（覆盖重生成） |
| `growth_flow.mjs` | **19/19 通过**（13 步），无未预期错误 | 0 | `growth-flow-current.log`，`docs/evidence/growth-*.png` |
| `aud_flow.mjs` | **通过**，5 项 AUD 断言 + 串行流程，耗时 27.265 s | 0 | `aud-flow.log`，`docs/evidence/aud-e2e/` |
| `aud03_local.mjs` | **4/4 场景通过**，9.076 s；本地 mock 18765，未调用真实模型 | 0 | `aud03-local.log`，`docs/evidence/aud03-local/` |
| `analytics_flow.mjs` | **10/10 通过**；`AnalyticsIntegrationTest` 夹具 **13/13 通过** | 0 | `analytics-flow.log`、`stageC-analytics-fixture.log`，`docs/evidence/analytics/` |

补充：
- `aud_flow` 使用 18089 + `health_check_test`，`backend/target/aud-server.log` 含 DB/端口断言；`aud03_local` 使用 `aud03-server.log`；`analytics_flow` 使用 18090 与 `analytics-server.log`。
- `aud_flow` 的页签适配（`.growth-route` 在“模型路由”页签、reload 后重新激活）已由并行会话落入 `tests/e2e/aud_flow.mjs`；本会话直接运行该适配后的脚本。
- `aud_flow`/`aud03_local`/`analytics_flow` 的浏览器 base 为 5177 代理适配；除 base 外未改这些脚本的断言。`browser_flow`/`growth_flow` 通过 `HC_FRONTEND=http://127.0.0.1:5177` 运行，脚本本体未改。
- 首轮 `health_check_chain_20261227` 因后端仍加载真实模型配置，seed 生成过模型报告；该库已废弃，未计入通过。后续统一使用 fixture，报告均为 `FALLBACK/NETWORK_ERROR` 或模板回退。

## 4. 阶段 D 定向核查

### 4.1 认证/会话/个人中心/通知/导入导出（`fullchain_auth_flow.mjs`，61 项）

- 运行方式：5177 代理 + 18081/`health_check_chain_final` 当前 V16 环境；证据 `docs/evidence/full-chain-20261227/team/lead-stageD-auth/`。
- **结果：PASS=60 / FAIL=1 / SKIP=0。**
- 唯一 FAIL 为 `Z-02 旧证据无覆盖`：运行期间并行会话改写了 `docs/evidence/ui-audit/fix-2026-12-27-followup/*.json`，并非本脚本写入；该检查为跨会话并发导致的假失败。
- 覆盖并通过：匿名 401/登录回跳矩阵、开放重定向防护、三角色越权 403、账号 CSV 预检不写库→导入→临时账号登录、个人中心显示名/当前密码错误 422/改密 204→旧密码失效/新密码登录/恢复初始口令、**改密后旧会话 401 `SESSION_REVOKED`**、通知铃铛/公告弹层/详情标记已读/全部已读/筛选/分页/标记未读/初始未读恢复/跨用户隔离、国标样例导出真实下载（BOM/表头/行数/内容一致）、临时账号停用与登录拒绝 `ACCOUNT_DISABLED`、审计留痕无明文口令/哈希。
- 测试脚本适配（仅副本，未改产品代码）：
  1. T-21 前补临时账号重新登录：`T-20` 开放重定向用例以退出登录收尾，原脚本未重新登录导致 T-21/T-22 连锁超时；
  2. E-02/S-02 所需角色文案按当前 403 页面实际文案“系统管理员”断言（原脚本写“管理员”）；
  3. 证据目录置于 `team/` 下，避免 Z-02 把本脚本产出当作“旧证据被覆盖”。
- 备注：`Z-02` 仍因并行会话改写 ui-audit 文件而失败；非产品缺陷。

### 4.2 管理/教师/学生页面与功能（`full_chain_audit.mjs`）

- 运行方式：5177 代理 + 18081/`health_check_chain_final`；证据 `docs/evidence/full-chain-20261227/lead-stageD-pages/`（`audit-results.json`、`shots/`、`downloads/`）；日志 `.runtime/lead-stageD-pages.log`。
- **结果：PASS=16 / FAIL=3 / SKIP=0**（共 19 项），无未预期 console error/pageerror，无未预期 404/5xx。
- 通过项：登录回跳矩阵、角色 403（页面+API）、账号 CSV 导入、临时账号个人中心改密、管理员免测筛选+国标样例真实下载、多标签页会话切换/清 Cookie 401 重定向、GB_2014/食物库/灰度页签/分析页/个人中心/通知入口、管理端分析导出/打印触发、计划调整教师审核（驳回/通过与学生课次 CANCELLED 同步）、GB_2014 学生乙真实夹具（新建批次/CSV/评分/报告/复核/发布）、390×844 关键页无横向溢出、审计日志中文标签与无明文密码。
- 失败项：
  1. `P0-05` 通知弹层列表数量 0 与接口 2 不一致（同环境下 `fullchain_auth_flow` 的 N 系列通知弹层检查全部通过，需按偶发/时序或脚本定位复核）；
  2. `P1-03b` 读取已驳回训练模板时 `HTTP 422 不支持的模板状态筛选`（脚本用 `status=REJECTED` 查询，当前接口/筛选参数未支持；需判断是脚本口径还是 API 缺口）；
  3. `P1-06` `page.innerText: selector: expected string, got undefined`（脚本调用参数错误，非页面缺陷）。
- 这三项属于**阶段 D 待复核/待修**，不写成通过；其余 16 项通过。

## 5. 未验证 / 仍待处理

- 并行会话后续 V17（教师事件通知）、通知删除/归档、公告后续项尚未纳入本快照；当前工作区最新数字以并行会话最新记录为准。
- 阶段 D 失败项 P0-05 / P1-03b / P1-06 的复核与修复。
- 生产构建/性能基准、真实外部模型/高德、物理打印/PDF、读屏、灰度/色觉、跨浏览器、真实手机未验证（不作为本轮通过条件）。
- RES-01/RES-02 人工核算/双评未由 AI 代填；决策门控项未实现。
- `backend/target` 仍需重新打包 fat jar（本会话构建在 `.runtime/chain-backend-src`）。
- 阶段 E 共享文档由并行会话持续更新；本报告作为独立证据文件，不改写历史章节。

## 6. 证据路径汇总

- 备份：`.runtime/backup/20261227-234416/`、`.runtime/backup/20261228-002511/`
- 本会话快照日志：`docs/evidence/full-chain-20261227/` 下 `stageA-*-current.log`、`browser-flow-current.log`、`growth-flow-current.log`、`aud-flow.log`、`aud03-local.log`、`analytics-flow.log`、`stageC-analytics-fixture.log`
- 阶段 D：`docs/evidence/full-chain-20261227/team/lead-stageD-auth/`、`docs/evidence/full-chain-20261227/lead-stageD-pages/`
- 浏览器截图：`docs/evidence/01-*.png`～`71-*.png`、`docs/evidence/growth-*.png`、`docs/evidence/aud-e2e/`、`docs/evidence/aud03-local/`、`docs/evidence/analytics/`（均在本轮运行中重生成/覆盖；旧版本可从 Git 历史取回）

---

## 附：V17 工作区最终复跑（2026-12-28 00:47～00:57）

并行会话在 00:44～00:46 提交 `ad278a5`/`53bf4d4`（含 V17 教师事件通知）后，本会话在隔离库上重新执行：

- **阶段 A**：后端 **19 类 172 项**通过（`stageA-backend-final-v17.log`，00:48）；前端 typecheck 退出 0、**40 文件 197 项**通过、build 成功（`stageA-*-final-v17.log`，00:48）。
- **核心 C（V17 当前）**：`browser_flow` **25/25**（`browser-flow-v17.log`，00:54）；`growth_flow` **19/19**（`growth-flow-v17.log`，00:54）；`aud_flow` **退出 0**，25.172 s（`aud-flow-v17.log`，00:55）；`aud03_local` **4/4**，8.199 s（`aud03-local-v17.log`，00:55）；`analytics_flow` **10/10**（`analytics-flow-v17.log`，00:56；`AnalyticsIntegrationTest` 13/13）。
- **阶段 D**：并行团队 `fullchain_auth_flow` **61/61**（00:46，`tests/e2e/.runtime/package3-auth-20261228/`）、`fullchain_pages_flow` **61/61**（00:45，`team/lead-stageD-pages/`）；详见 `team/D-results-final.md`。本会话早先 V16 的 `full_chain_audit` 16/19 中，P0-05 未在 D1/D2 复现；P1-03b（模板 REJECTED 筛选 422）与 P1-06（脚本 innerText 参数）仍需在原脚本层面复核。
- **测试适配**：`tests/e2e/browser_flow.mjs` 在 `/admin/audit` 增加将分页大小设为 50 的步骤（审计页已改客户端分页，默认每页 10 条，否则本链路产生的“发布成绩/复核通过/创建账号”不在首页）；脚本改动未提交，需纳入最终审查。
- 备份：`.runtime/backup/20261228-005432/`（aud 夹具重建前 `health_check_test`）。
- 仍非最终冻结：并行会话继续更新 UI/文档；真实模型、性能、物理打印/读屏、RES-01/RES-02 人工与决策门控项未纳入通过。
