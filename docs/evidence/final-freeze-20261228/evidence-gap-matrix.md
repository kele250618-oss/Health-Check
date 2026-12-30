# 最终冻结/答辩验收证据缺口矩阵

> 审计时点：2026-12-28 13:23～13:35（Asia/Shanghai）；**只读审计**，未改代码/DB/服务，未跑测试/E2E/构建，未提交。  
> 对照：`docs/需求分析交接文档.md`、`docs/待开发与未完成功能/06_非代码待办与论文证据.md`、`progress.md` §103～§105、`test-record.md` §73～§75、`test-record.md` §70～§72（EXAM-03/通知/FR-07）、HEAD `8e9c10e` 与当前工作区。  
> 原则：**已实测可采信**（含时点/环境/数据来源）≠ **仅 mock/单测** ≠ **人工未做** ≠ **未执行** ≠ **已过时需重跑**；不把后者写成通过，不用历史数字替代当前冻结。  
> 输出目录：`docs/evidence/final-freeze-20261228/`；截至本文件生成，同级 `ui-polish-verify.md`、`backend-regression.md`、`freeze-audit.md` 尚在 task-26/27/29 进行中，未作为已产出证据引用。

---

## 0. 一句话结论

**当前不是最终冻结，也未达到“全部验收证据闭环”。** HEAD 为 `8e9c10e`，但工作区实际有 **216 项未提交/未跟踪**（165 修改、51 未跟踪；含 5 个前端源文件 + `main.css` + 206 张 UI 巡检 overlay + 文档/证据 + `frontend/pnpm-lock.yaml`），且 `需求分析交接文档` 仍写“仅 pnpm-lock”，与实际不一致。核心自动化证据大多停留在 **03:00～03:13 的 V21 构建**；当前 13:xx 的 UI 收口、键盘/200%、当前版本性能、V21 的 `full_chain_audit`、当前 `browser_flow`、真实模型/高德与 A17 人工项均未完成最终冻结复跑/验收。

**可采信的主干**：V21 构建阶段 D1/D2 各 61/61、EXAM-03 集成 13/13 + 生命周期 29 项、通知偏好/SSE 后端 15/15 + 双会话浏览器、A17 自动化 136 PASS/18 MANUAL/5 UNVERIFIED、D1/D2 与部分 live 证据。  
**不可写成已完成**：RES-01 35 例人工签核、RES-02 权威套 + 双评、A17 物理打印/真实读屏/跨浏览器、当前版本性能、真实 DeepSeek/高德当前构建验收、V21 `full_chain_audit`、当前冻结提交。

---

## 1. 当前快照（审计时点）

| 项 | 当前事实 | 影响 |
| --- | --- | --- |
| Git | HEAD `8e9c10e`；工作区 **216 项**（165 M / 51 ??）；`git diff --stat` 约 58 insertions/6 deletions；源文件改动为 `main.css`、`AdminExtModelConsole.vue`、`AdminGrowthTemplates.vue`、`StudentGrowthPlan.vue`、`TeacherBatch.vue`；其余主要为 206 张 UI overlay 证据、README/待开发 README/需求实现文档、未跟踪 `需求分析交接文档.md`、`frontend/pnpm-lock.yaml` | **未冻结**；`需求分析交接`“仅 pnpm-lock”已过时；task-29 负责分类/提交分组 |
| 任务 | task-26（当前 UI 验证 + A17 可自动化）、task-27（后端全量 + 性能）、task-29（脏工作区/文档一致性）均 `in_progress`；task-28 为本审计 | 相关结论仍可能被这些任务更新；本矩阵标注“截至 13:35 未产出” |
| 测试基线 | 历史记录：后端 **23 类/198 项**（03:04～03:06）、前端 **44 文件/253 项**（03:09）；**task-27 当前全量 `backend-full.log` 13:25 实测 196 项、0 失败（V21）**，类数/报告待 task-27 产出，与 23/198 不一致需统一；当前 13:xx UI 改动后的前端全量尚未见结果 | 数字不可混用；冻结前由 task-26/27 出最终报告并统一 196/198/253 等口径 |
| 构建/服务 | 12-27 03:13 D1/D2 在 03:03:40 重建 fat jar、03:04 重启 18080、V21/43 表上通过；当前 13:xx 为 UI 收口工作区，非该构建 | D1/D2 不是最终冻结证据；最终需在当前冻结构建复跑 |
| 证据目录 | `final-freeze-20261228` 在本审计开始时不存在；至 13:35 新增 task-27 `backend-full.log`（13:25，196 项）、`_probe.mjs`（13:26）与本矩阵（13:26）；`ui-polish-verify.md`/`backend-regression.md`/`freeze-audit.md` 尚未产出；A17/EXAM-03/RES 仍为 12-27 旧目录 | 最终证据归档未完成 |

---

## 2. 验收证据矩阵（逐项）

状态标签：**[已实测可采信]** 当前构建/真实环境有证据；**[仅 mock/单测]** 仅接口/组件/路由拦截或单测；**[人工未做]** 需要真实人员签核/评审；**[未执行]** 当前版本未运行；**[已过时/需重跑]** 有历史证据但非当前冻结；**[进行中]** 任务未出结果。

| # | 项 | 状态 | 现有证据（时点/环境） | 缺口与下一步 |
| --- | --- | --- | --- | --- |
| 1 | **RES-01** 35 例（C01～C32 + S01～S03）人工核算/签核 | **[人工未做]** | 工作簿 35 例；`RES-01_独立核算_甲/乙.xlsx` 与 `res-distribution-v2` 为空白/分发版（12-27 13:17/13:27）；`res01-res02-handoff` 明示**人工签核 0 例**、核算人 A/B 未确定；`06` 也列 0 例 | 不能由程序自算替代；需两名真实核算人独立签核、日期、原件/盲号映射；当前不能写“30/35 组已核算”。RES-02/A17 不得互相替代。证据：[handoff](../../evidence/res01-res02-handoff.md#L108-L115)、[06](<../../待开发与未完成功能/06_非代码待办与论文证据.md#L6-L12>)。 |
| 2 | **RES-02** 模板 vs 模型双评、权威套 | **[部分实测/人工未做]** | 基线 20 份 TEMPLATE（`res02-samples.json` 01:35）；`res02-live/coordinator.json` 记录 **20 份 `glm-5.3-flash` 真实 MODEL**、20/20 COMPLETED（01:43）；`attempts.jsonl` 20 次；但**无人工评分、未定权威套、双评 0 组**；`res02-live` 仅 5 个文件（xlsx/json），未作为权威归档；DeepSeek 402 未参与 | 需 lead/导师确定“基线或 res02-live”权威套、评估对象（仅基础报告）、两名独立评阅者、盲评/签字原件、分歧处理；当前只能写“已有 20 份本地 GLM 输出、待人工双评”。证据：[handoff](../../evidence/res01-res02-handoff.md#L136-L188)、[res02-live](../res02-live/coordinator.json)。 |
| 3 | **A17 自动项**（键盘/200%/打印媒体/数据表/PNG/PDF/390） | **[已实测的历史自动项；当前待 task-26 复核]** | 12-27 02:48 A17 专用 5174：**136 PASS / 18 MANUAL / 5 UNVERIFIED**，键盘 57 PASS、390/200% 多数通过；但基线为 `bcbde21` + post-freeze 工作区，非当前 8e9c10e/13:xx 构建；student 打印按钮未 `.no-print`、R02 AriaComponent/decal 为 GAP；task-26 正在补当前 UI 的键盘/200/受影响页检查 | 当前最终冻结需在冻结构建复跑自动项并归档；不得把 02:48 结果直接写成当前版本全部 A17。证据：[a17 README](../../evidence/a17/README.md#L4-L29)。 |
| 4 | **A17 物理打印/真实读屏/灰度人工/跨浏览器** | **[人工未做/未执行]** | A17 仅有 Chromium `page.pdf()` 打印媒体、模拟灰度/色觉截图与 ARIA/可访问树检查；**真实物理打印/原生另存 PDF、真实屏幕阅读器、Firefox/Safari/真实手机、axe-core** 明确 UNVERIFIED；灰度截图人工目视未做；18 MANUAL 未签核 | 必须真实人员/设备/浏览器完成；当前不能写“A17 全部通过”。至少需真人目视 PDF/灰度、真实读屏、物理打印与跨浏览器抽查；否则列为未验收。 |
| 5 | **当前版本性能** | **[已过时/需重跑]** | 落盘 `analytics-perf-5000`：02:22 报告 **worst p95 469.0 ms**（含并行活动）、00:53 独立日志 398.5 ms、12-26 329.9 ms；均为 V14/V21 之前/不同运行窗口；当前 V21/当前工作区未复测；task-27 正在运行当前后端全量与性能基准 | 冻结前须在同一冻结构建、无并行负载下重跑，记录 5,000/10,000、p95、耗时/环境；不得写“当前 p95=469/398/329”。证据：[perf](../../evidence/fr06/analytics-perf-5000.md#L1-L8)。 |
| 6 | **真实模型（当前构建）** | **[部分实测/未授权/需重跑]** | 20 份 GLM 5.3-flash 报告为 01:43 `res02-live` 本地记录；DeepSeek 仍 402/未配置；当前 V21 未重新完成真实模型全链路验收；真实模型质量/成本/费用授权未闭环 | 若答辩要讲“真实模型当前可用”，需用户授权密钥/费用/隐私后复跑并披露模型名/路由；否则只能写“本地 GLM 20 份输出待双评；DeepSeek 402”；不能把 `aud03_local` 合成模型当真实模型。 |
| 7 | **真实高德** | **[已过时/需重验]** | 12-26 `GAODE_API_KEY` 接入后 `amapConfigured=true`、真实返回 12 条 POI/8 张实景图（progress §31）；V21 当前构建未重新验收；无 Key/异常降级已有历史验证 | 最终冻结若包含“真实高德”，需当前构建 + 真实 Key 体验/降级记录，并披露费用/配额/缓存；未授权时只能写历史验证/本地缓存降级，不能写当前全链路已验证。 |
| 8 | **EXAM-03 写链（成绩确认/公示/申诉）** | **[已实测的部分；未并入 D1/D2 写链；当前冻结需复核]** | `ScoreAppealIntegrationTest` **13/13**、`ScoreAppealIntegrationTest` 全量 185 项（02:46）；lead 独立生命周期 **29 项通过**（18083 + 独立库，02:53，含确认/申诉/驳回/受理/修订→发布→通知；1 个口径缺口已按 A 裁决修复）；当前 D1/D2 61/61 **不包含** EXAM-03 写操作主链 | 若答辩要求“所有新写操作都在全链 E2E”，需在冻结构建跑 `exam03-verify/lifecycle.mjs` 或独立 EXAM-03 写链并归档；不能写“D1/D2 已覆盖 EXAM-03 写链”；附件/公示榜/导出未做。证据：[test-record §70](../../test-record.md#L839-L866)。 |
| 9 | **FR-08 live 浏览器 E2E** | **[仅 mock/单测；live 未执行]** | `TeacherWorkloadIntegrationTest` **7/7**（03:04～03:06）真实接口；FR-08 浏览器 **19 项**中 workload/batches/exemptions 为**路由 mock**（1440/390、切换筛选/无溢出）；D2 页面检查包含管理端总览入口，但不是 FR-08 数据接口 live E2E；无专用 live 脚本 | 若答辩需要“FR-08 全部 live”，需补 live 浏览器脚本（真实 18080/测试数据）并重跑；否则论文写“真实接口由集成测试覆盖、浏览器仅 mock 交互”；工作量 CSV/Excel 导出、教师排名/学生明细明确非目标。证据：[test-record §73](../../test-record.md#L902-L918)、[06](<../../待开发与未完成功能/06_非代码待办与论文证据.md#L60-L62>)。 |
| 10 | **通知偏好/免打扰与 SSE** | **[已实测；未作为 D1/D2 全部覆盖；当前冻结需复核]** | 后端 `NotificationImportExportIntegrationTest` **15/15**（n14 偏好/DND、n15 SSE 初始流，03:03）；前端 44 文件/253 项含偏好/SSE 用例；浏览器双会话：DND/类型持久化、页面 B 全部已读后页面 A 未读约 40ms 更新、390/1440；证据 `ui-audit/notification-preferences-20261228` 10 图；脚本 `notification_preferences_flow.mjs`、`notification_sse_flow.mjs`（03:05/03:06） | 最终冻结前需在冻结构建复跑/归档脚本结果；D1/D2 中的通知覆盖不等于偏好/SSE 全链；只做站内 + SSE，无外部渠道/时间型 DND/WebSocket，不能扩大表述。证据：[test-record §74](../../test-record.md#L920-L934)。 |
| 11 | **`full_chain_audit` V21** | **[已过时/需重跑]** | V17 时点 v2 **19/19**（`task25v2-audit-single.log` 01:07；`task25-audit-single.md`）；V21/当前构建**尚未重跑**；V17 前 16/19 是历史失败，不得当当前缺陷；历史 19/19 不能替代 V21 | 最终冻结前用当前构建重跑并归档；或明确不纳入当前范围。当前 D1/D2 61/61 不能替代 `full_chain_audit`（不同脚本/覆盖面）。证据：[test-record §79 附近](../../test-record.md#L797)、[task25v2](../full-chain-20261227/task25v2-audit-single.log)。 |
| 12 | **`browser_flow.mjs`** | **[已过时/需重跑]** | 00:32 `browser-flow-current.log` **25/25**（隔离开关链 18081/5173 当前工作区）；H-02 `browser-flow-latest.log` 02:04 为**更名前旧品牌**；当前 13:xx 又有 UI/源码改动、8e9c10e 后 UI 收口未复跑；`browser_flow` 仅传统 25 步，未含 V14/GB/EXAM-03 新入口 | 冻结构建上以全新 `health_check` + seed 重跑，归档 30 张新品牌截图；不能引用 02:04 旧品牌或 00:32 旧构建作为当前冻结证据；新功能另列。 |
| 13 | **阶段 D1/D2（`fullchain_auth_flow`/`fullchain_pages_flow`）** | **[已实测，时点版本；非最终冻结]** | 03:07～03:13 于 V21 重建构建/18080/5173：D1 **61/61**、D2 **61/61**，0 失败；D1 覆盖认证/账户/通知/导入导出/断言，D2 覆盖三角色页面；证据 `team/current-build-d1|d2`；当前 13:xx UI 收口/新源码后未复跑 | 不能写成最终冻结；需当前冻结构建复跑 D1/D2（或明确仅作 V21 时点证据）；D1/D2 不覆盖 EXAM-03 写链/FR-08 live/`full_chain_audit`。证据：[test-record §75](../../test-record.md#L936-L948)、[current-build-d-results](../full-chain-20261227/team/current-build-d-results.md)。 |
| 14 | **最终冻结/提交** | **[未完成/进行中]** | HEAD `8e9c10e`；工作区 **216 项**（165 M/51 ??）；task-26/27/29 进行中；task-27 已落 `backend-full.log` 13:25（196 项、0 失败），但报告/性能待出；`需求分析交接` 03:27 写“仅 pnpm-lock”，与实际 216 不符；`06` 是 fac5781/105 项的过时快照；`final-freeze-20261228` 在本审计前不存在 | 需 lead 明确冻结范围、提交/保留/忽略分组（task-29）；统一数字/证据时点；完成当前 UI/后端/性能/A17/关键 E2E 复跑后再冻结；**当前不能称最终冻结，也不能在未授权时提交/清理**。 |

---

## 3. A17 子项明细（避免“A17 已通过”的笼统表述）

| A17 子项 | 现状 | 证据/时点 | 结论 |
| --- | --- | --- | --- |
| 键盘全程（Tab/Shift+Tab/Esc/Enter） | 12-27 02:48 自动 57 PASS，0 FAIL；当前 UI 收口由 task-26 复核中 | `a17/results.json`、`a17-accessibility-latest.log`；当前 task-26 未出结果 | 历史自动项通过；**当前冻结需重跑** |
| 390px/200% 缩放 | 02:48 390/720（200% 等效）多数通过；1 个学生首页观察项/1 GAP；task-26 当前补测 | `a17/README` §4.4；`results.json` | 历史自动项；当前需复核 |
| 打印媒体/PDF | 教师/管理员打印媒体通过、图表/数据表可见；学生端操作按钮未 `.no-print`（GAP）；PDF 为 Chromium `page.pdf()`，未物理打印/原生另存 | `a17/README` L22-L29、L126 | **部分**；物理打印/PDF 版面目视人工未做 |
| 灰度/色觉 | 文字/数值/位置/数据表冗余可辨；chart-3/4 对比度偏低；截图目视 18 MANUAL 未签 | `a17/README` L128-L135 | 自动信息存在；**人工目视未做** |
| 真实屏幕阅读器 | 仅 ARIA/可访问树/DOM 检查；真实读屏 UNVERIFIED | `a17/README` L27、L18 | **未执行** |
| 跨浏览器/真实手机 | 仅无头 Edge；Firefox/Safari/真实手机 UNVERIFIED；axe-core 未做 | `a17/README` L18、L29 | **未执行** |
| 真实物理打印/PDF 交付 | 未做；PDF 仅浏览器生成 | `06` L29-L36；`a17` | **人工/设备未做** |

> A17 结论：**自动项可采信（需当前构建复跑）；人工/物理/读屏/跨浏览器项未闭环，不得写“A17 全部通过”。**

---

## 4. 可自动补齐的最小项 vs 必须人工/授权项

### 4.1 可在最终冻结前自动补齐（不需新决策/人工签字）

1. **task-26/27/29 产出**：当前 UI `typecheck`/Vitest/build、受影响页面 1440/768/390、键盘/200%；当前后端全量 + 性能；脏工作区分组/文档数字核对（进行中，优先等结果）。
2. **`full_chain_audit` V21 复跑**：当前冻结构建（隔离 18081/`health_check_test` + 5173 preview/5177 代理等），归档 19 项结果；V17 19/19 不能替代。
3. **`browser_flow` 当前冻结复跑**：全新 `health_check` + seed + 当前 JDK17 构建；归档 25/25 与 30 张新品牌截图。
4. **通知偏好/SSE 脚本复跑/归档**：`notification_preferences_flow.mjs`、`notification_sse_flow.mjs`；当前已有后端/双会话证据，冻结构建再复跑即可。
5. **EXAM-03 写链复跑**：`exam03-verify/lifecycle.mjs`（29 项）或独立写链；当前已有 02:53 证据，冻结构建再跑即可；是否作为“全链 E2E”由 lead 确认。
6. **当前版本性能**：task-27 跑 5,000/10,000 基准，记录 p95/环境/负载；替换 469/398/329 历史口径。
7. **A17 自动部分**：task-26 的键盘/200%/打印媒体/PDF（浏览器生成）；Edge 当前构建；不替代物理打印/真实读屏/跨浏览器。
8. **数字/证据归档**：冻结提交 + 测试数字统一 + `final-freeze/README` 索引；不混用 21/196、23/198、44/253、D1/D2、H-02 旧品牌。

### 4.2 必须由真实人员/授权完成（AI 不可代填、不可推断）

1. **RES-01**：35 例双人独立核算/签核、日期、原件/盲号映射；当前 0 例、核算人未定。
2. **RES-02**：权威套（基线 vs `res02-live`）确认、两名独立评阅者、盲评签字、分歧/统计；当前双评 0 组、评估对象/权威套未书面确认。
3. **A17 人工/物理项**：真实物理打印/原生 PDF、真实屏幕阅读器、灰度截图的真人目视、Firefox/Safari/真实手机跨浏览器；当前未执行。
4. **真实模型/高德**：DeepSeek（或指定模型）的密钥、费用、隐私/授权；当前构建真实模型/高德全链路未完成；本地 GLM 20 份不等于当前全链验收；高德 12-26 历史需当前重验。
5. **最终冻结/提交**：lead/用户确认冻结范围与提交分组；当前 216 项未提交，未获授权不得 add/commit/push/reset/clean。
6. **决策门控**：D1（模板/教案）、D2（AI-01 ext 复核）、D3（AI-07 复算）、D4（EXAM-01 封存/纠错）、D11/D12 等；未签字不实施，也不作为“已完成”。
7. **外部通知渠道**：短信/微信/邮件无凭据/未接入，不纳入本轮证据。

---

## 5. 最终冻结前最小必要清单与风险

### 5.1 最小必要清单（按先后）

1. **冻结范围**（task-29 + lead）：确认 216 项中哪些是当前 UI 收口（5 源文件 + main.css + 206 overlay）、哪些是证据/文档/`pnpm-lock`/临时物；确定提交/保留/忽略；**先不 reset/clean**。
2. **当前构建验证**（task-26/27）：当前前端 typecheck/Vitest/build + 当前后端全量（目标以 task-27 实际结果为准）+ 当前性能基准；记录类/项数/耗时/p95/环境。
3. **当前冻结 E2E/审计**：`browser_flow`（fresh DB + seed）、D1/D2、`full_chain_audit` V21、通知偏好/SSE、EXAM-03 lifecycle；按时间串行、隔离 DB/端口，归档日志/截图。
4. **A17**：当前自动项复跑；物理打印/真实读屏/跨浏览器/灰度目视由真人完成或明确标注“未验收”；不能以自动化/截图替代人工签字。
5. **RES-01/02**：完成人工核算/双评并归档；未完成则答辩口径只能写“已准备/待人工”，不能写“已验收”；不得 AI 代填。
6. **真实模型/高德**：如有授权则当前构建复验；未授权则写清本地 GLM / 历史高德 / DeepSeek 402，不写成当前全链通过。
7. **文档统一**：`需求分析交接`（8e9c10e/仅 pnpm-lock 的旧快照）、`06`（fac5781/105 项）、README、progress、test-record、需求实现文档、final-freeze README；保留历史时点，标注当前冻结时点与 216 项处置。
8. **最终冻结提交**：lead/用户确认后提交；证据入库/忽略规则统一；保留 H-02、RES、旧审计证据与开题原稿。

### 5.2 主要风险

- **“看似冻结、实际 216 项脏”**：`需求分析交接`写仅 `pnpm-lock`，git 实际 216 项；若按文档冻结会漏掉 5 个前端源文件/206 overlay/文档。
- **测试数字多时点**：21/196、23/198、44/253、D1/D2、H-02 旧品牌混用；当前 13:xx UI 改动后未全量；task-26/27 未出结果。
- **证据过期**：`browser_flow` 02:04 旧品牌 / 00:32 旧构建；`full_chain_audit` V17；性能 469/398/329；A17 02:48；真实模型 01:43；高德 12-26；当前 V21/13:xx 均需重验。
- **A17 缺口被自动化掩盖**：student 打印按钮未 `.no-print`、R02 ECharts `AriaComponent`/decal 未实现；物理打印/真实读屏/跨浏览器 UNVERIFIED；18 MANUAL 未签。
- **EXAM-03/FR-08 覆盖被夸大**：D1/D2 不含 EXAM-03 写链；FR-08 19 项接口 mock；只有集成 + UI/生命周期，不是全链 E2E。
- **RES 人工为零**：RES-01 0 签、RES-02 0 双评；答辩若称“已人工验证”将无证据。
- **真实模型/高德依赖**：DeepSeek 402、GLM 本地 20 份、高德历史；当前全链未复验；费用/授权/密钥边界需明确。
- **冻结提交风险**：当前任务 26/27/29 并行；未出结果前冻结会截断证据；需先等待并统一。

---

## 6. 答辩口径禁区（基于本矩阵）

- 不写“最终已冻结/已提交”：HEAD 8e9c10e + 216 项未提交，任务 26/27/29 未完成。
- 不写“A17 全部通过”：物理打印/真实读屏/跨浏览器/灰度目视未完成；student 打印按钮仍有 GAP。
- 不写“RES-01/35 例或 RES-02 双评已完成”：人工签核 0、双评 0。
- 不写“当前性能 p95=469/398/329”：均为历史/不同版本，需当前冻结重跑。
- 不写“DeepSeek/高德当前全链已验收”：DeepSeek 402；高德仅 12-26 历史；当前 V21 未重验。
- 不写“EXAM-03 已并入 D1/D2 全链”：13/13 + 29 生命周期 + UI 证据，不是 D1/D2 写链。
- 不写“FR-08 有完整 live 浏览器 E2E”：19 项 workload 接口为 mock；真实接口由集成测试覆盖。
- 不写“`full_chain_audit` 当前 19/19”：V17 v2 19/19；V21 未重跑。
- 不写“`browser_flow` 已覆盖 V14/GB/EXAM-03/通知”：仅传统 25 步；旧品牌 02:04 证据不能作当前。
- 不写“所有 AI 输出都经人工复核”“已落库封存/纠错审批”“历史按新版本复算”“官方上报/生产隐私合规/外部短信微信邮件已接入”等；见 `06` §7。

---

## 7. 证据索引（当前可点）

- 交接/待办： [需求分析交接](../../需求分析交接文档.md)、[06 非代码待办](<../../待开发与未完成功能/06_非代码待办与论文证据.md>)、[01 总表](<../../待开发与未完成功能/01_待开发与未完成功能总表.md>)。
- 最新记录： [progress §103～§105](../../progress.md#L2046-L2100)、[test-record §70～§75](../../test-record.md#L839-L948)。
- RES： [RES 交接](../../evidence/res01-res02-handoff.md)、[res02-live](../res02-live/coordinator.json)、[res-distribution-v2](../res-distribution-v2/)；空白原件与 0 签记录以 handoff 为准。
- A17： [a17/README](../a17/README.md)、[a17/results.json](../a17/results.json)、[a17-accessibility-latest.log](../a17/a17-accessibility-latest.log)。
- EXAM-03： [exam03-verify/README](../../evidence/exam03-verify/README.md)、[lifecycle.log](../../evidence/exam03-verify/lifecycle.log)、[summary.json](../../evidence/exam03-verify/summary.json)。
- 通知偏好/SSE： [notification-preferences-20261228](../../evidence/ui-audit/notification-preferences-20261228/)、`tests/e2e/notification_preferences_flow.mjs`、`notification_sse_flow.mjs`。
- D1/D2： [current-build-d-results](../full-chain-20261227/team/current-build-d-results.md)、[current-build-d1](../full-chain-20261227/team/current-build-d1)、[current-build-d2](../full-chain-20261227/team/current-build-d2)。
- 审计 V17： [task25v2-audit-single.log](../full-chain-20261227/task25v2-audit-single.log)、[task25-audit-single.md](../full-chain-20261227/task25-audit-single.md)。
- 性能： [analytics-perf-5000.md](../../evidence/fr06/analytics-perf-5000.md)、[analytics-perf-5000.json](../../evidence/fr06/analytics-perf-5000.json)。
- 冻结材料（待任务产出）： `ui-polish-verify.md`（task-26）、`backend-regression.md`（task-27）、`freeze-audit.md`（task-29）——本审计时未产出。

---

*本矩阵为只读审计产物；不替代 task-26/27/29 的实际执行结果，也不构成人工验收、真实模型/高德授权或最终提交授权。任何“通过”均以本文件标注的时点/环境/来源为限；未执行/人工未做/已过时项必须保留原样，不得在论文/答辩中改写为完成。*
