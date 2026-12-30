# V21 阶段 D 审计复跑（`full_chain_audit.mjs`）：未执行收口、就绪检查与覆盖矩阵

> 执行：e2e-v21（task-21），2026-12-28 13:28～13:38（Asia/Shanghai）；只读准备 + 只写本 README。
> **结论：本轮未运行 `full_chain_audit.mjs`（Lead 于 13:36 决定 NO-GO）。** 本目录仅有本 README；**没有** `audit-results.json`、`shots/`、`downloads/`，也**没有**生成 `docs/evidence/full-chain-20261227/v21-audit-20261228.log`。不存在任何本轮 19 项 PASS/FAIL 结果。
> 边界：未改业务源码/迁移/测试脚本/旧证据/其他文档，未改开发库，未启动/停止 18080/5173/MySQL，未启动浏览器或任何测试，未提交 git。旧 V17 结果（19/19）**仍是 V17 时点历史证据**，不是 V21/当前结果。

---

## 0. 一句话结论

**V21 的 `full_chain_audit` 仍是当前证据缺口，本轮未补上。** 未运行并非脚本或产品结论，而是执行环境不具备“可归因”的条件：并行 V22（通知免打扰/渠道）改造进行中（13:37 时 18080 已停服待重建、5173 仍是含 V22 前端源码的 dev、磁盘 jar 在 13:35:41 被构建改写、DB 仍为 V21）、开发库缺 growth 夹具、当前 A17 又报出 `/student` 390px 溢出等新 GAP；此时强行运行只会得到不可归因的 16 PASS/2 SKIP/1 FAIL（最坏 15/2/2），不能替代 V17 19/19，也不能写成 V21 已通过。

---

## 1. 本轮决定与原因（NO-GO）

Lead 13:36 决定：**不 GO、不运行 `full_chain_audit.mjs`**。原因与本轮只读观察一致：

1. **无稳定静默窗口**：13:28 起并行会话持续改 V22 后端 `NotificationPreference*`、新增 `V22__notification_preferences_dnd_and_channels.sql`、改 `NotificationImportExportIntegrationTest` 与新增 `NotificationDndWindowTest`，前端改 `AppLayout.vue`（13:31→13:34:34，侧栏分组等）、`NotificationPreferencesDialog.vue`（13:34:12）、`api/notification.ts`（13:29:23）；13:35:24 起 V22 Maven 仍在跑，13:36:49 起在 `.runtime/notify-hardening-build-20261228/` 另起构建；**13:37:08 快照 18080 已不在监听**（并行会话停服重建），5173 仍在（PID 7292），18084 为 EXAM-03 专用后端（PID 45312），另有性能基准与 `a17-automation` 在跑。
2. **18080/5173 不是一致构建**：18080 此前（13:02:32 起，PID 29076）加载的是 V21 jar；5173 是 Vite dev，13:34 时已是含 V22 的前端源码；`health_check` 仍为 V21（Flyway 21 迁移，`notification_preferences` 无 V22 的 `dnd_start_time` 等 6 列）；磁盘 `backend/target/health-check-backend-1.0.0.jar` 于 13:35:41 变为 1,279,426 B（构建中，非完整 fat jar）。此时运行 = V21 后端 + V22 前端 + 在途构建，结果无法归因到任一口径。
3. **开发库缺 growth 夹具**：`growth_plans` / `plan_sessions` / `session_logs` / `plan_adjustments` 均为 0；`/growth/me/plans/current` = 204（`final-freeze-20261228/logs/probe.log` 亦记录 planStatus 204）。按脚本逻辑 P1-04/P1-04b 必 SKIP，且 P2-02 因检索“审核调整申请”无审计记录而连带 FAIL；这**不代表产品回归**，但也不能靠“直接跑”得到 19/19。
4. **选项 C（最小 API 建计划）需额外授权**：会写开发库（student_a 的 ACTIVE 计划 + 2 个课次），本轮不擅自写库；旧脚本与 V17 19/19 不应在 V21+V22 混合态下被替代。

> 13:37:08 仍非静默：`a17-automation`（PID 35192）、V22 构建（PID 47484/31736）、性能基准（PID 19680/51424）、EXAM-03 后端 18084（PID 45312）均在；`health_check` 夹具与 `audit_logs` 仍随并行 probe 变化（13:35:49 快照 audits=1342，13:32 时为 1311）。**不抢跑、不并发。**

---

## 2. 就绪检查结论（只读，13:28～13:38）

### 2.1 脚本与运行依赖

| 项 | 实测结论 |
| --- | --- |
| 脚本 | `tests/e2e/full_chain_audit.mjs`，92,553 B，mtime **2026-12-28 01:04:12**；`git status` 无改动；提交 `8a008bc`（01:10:58）。**与 V17 v2 19/19 所用版本完全一致**（`../../task25-audit-single.md` §7） |
| 语法/依赖 | `node --check full_chain_audit.mjs` exit 0；`tests/e2e/node_modules/playwright-core` = 1.66.1（可加载 `chromium.launch`） |
| Node | `node` 不在 PATH。可用 `C:\Users\ASUS\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe`（v24.21.0，与并行脚本一致；另 Doubao sandbox node v22.23.2 也可） |
| 浏览器 | `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe` 存在（159.0.4402.78）；脚本自动探测命中 → **`EDGE_PATH` 可不设** |
| 新副本 | **不需要**；`full_chain_audit.mjs` 未漂移。仅当运行时证实“脚本快照漂移”才在 `.runtime/v21-audit/` 建副本仅调选择器并记录（本轮未创建） |
| 旧证据 | 未被覆盖；清单见 §8 |

### 2.2 环境快照（只读）

| 时点 | 项 | 状态 |
| --- | --- | --- |
| 13:02 起 / 13:36 | 后端 18080 | PID 29076；13:02:32 启动，`--spring.flyway.enabled=false`；加载 V21 jar（原文件 03:03:40、33,835,288 B）；DB=`health_check`（`health_app` 连接） |
| 13:37:08 | 18080 | **未监听**（并行会话停服重建 V22；本轮未触碰） |
| 13:02 起 | 前端 5173 | PID 7292（`vite` dev，源码实时 HMR）；13:30 实测 `GET 5173/api/v1/auth/csrf` 200，代理到 18080 正常；13:37 仍在 |
| 13:37:08 | 其他端口 | 3307 MySQL（PID 25452）；18084 EXAM-03 专用后端（PID 45312，库 `health_check_exam03_v21_20261228`）；18081/18083/5174/5176/5177 未监听 |
| 13:35:41 | 磁盘 jar | `health-check-backend-1.0.0.jar` 1,279,426 B（V22 构建中改写，非完整 fat jar；快照后可能继续变化） |
| 13:26:18 | `frontend/dist` | index.html 13:26:18；**早于 13:29～13:34 的 V22 前端改动**；5173 用的是 dev 源码而非 dist |
| 13:34:34 / 13:29:02 | 源码最新 mtime | 前端 `AppLayout.vue` 13:34:34、`NotificationPreferencesDialog.vue` 13:34:12、`api/notification.ts` 13:29:23；后端 `NotificationPreferenceService.java` 13:29:02（V22） |
| 13:36:55 | Git | HEAD `8e9c10e`（2026-12-28 03:24:19）；`git status --short` 241 项（V22 新增/改 + 既有 UI/overlay/文档/lock）；未提交 |
| 13:34:41 | 并行进程 | Maven/性能/Vitest 已退，仅 A17-current；13:35:49 起 V22 Maven、A17-automation、性能、EXAM-03 后端再次并行；13:37:08 仍有 5 类 |

### 2.3 开发库 `health_check` 夹具快照（13:35:49，只读 SELECT）

| 项 | 值 | 对 audit 的影响 |
| --- | --- | --- |
| Flyway / 表 | 21 迁移（V21）；V22 未应用（无 `dnd_start_time`/`channel_*` 列） | 与 18080 已加载的 V21 一致；V22 尚未落地 |
| users | 12（8 种子 + 4 个既有停用 `e2e_d1_my62nga9/my62yl50/my67i03w/my67zmnp`） | 临时账号残留基线；P0-03 会再 +2 停用 |
| batches / tests / reports | 2 / 4 / 4（batch1：student_a 86、student_b 84；batch2：student_a 80、student_d 80；均为 DEMO_2024，PUBLISHED） | P0-06 导出可用；P1-02b 为小样本抑制（13:25 审计日志 `ANALYTICS_SMALL_SAMPLE_VIEW`） |
| growth_plans / plan_sessions / session_logs / plan_adjustments | **0 / 0 / 0 / 0** | **P1-04/P1-04b 必 SKIP；P2-02“审核调整申请”无记录 → 连带 FAIL** |
| notifications | 5 条；student_a 2 条，未读 0 | P0-05 走“0 未读”分支（`markAllDisabled` 含 `localUnread===0`，可过）；跨用户隔离可验 |
| exercise_templates | 12（9 ENABLED、1 PENDING `SPRINT_REACTION`、1 DRAFT `RECOVERY_STRETCH`、1 DISABLED） | P1-03 可创建/提交/审核/下架；无冲突 |
| exemptions | 1（batch1 student_c PENDING） | P0-06 筛选（待审核 1/已通过 0/未通过 0）可验；空态文案存在 |
| audit_logs | 1342（13:35:49；13:32 为 1311，并行 probe 持续写 LOGIN/分析查看） | 最近 300 条无 `GROWTH_ADJUST_REVIEW`、无 `GROWTH_TEMPLATE_REVIEW`；P2-02 依赖本轮 P1-03b/P1-04b 新增 |
| 其他 | food_library 50、GB_2014 1004 条/8 组、student_b 仅 DEMO 成绩（无 GB_2014）、student_b sex/grade=NULL | P1-02 食物库/GB 只读可验；P1-05 需新建 GB 批次并把 student_b 改为 MALE/UG1 |

### 2.4 选择器/UI 漂移审查（结论：低风险）

**已核对当前源码（13:31～13:34 最新）与 13:01～13:11 收口 5 文件 diff：**

- 5 文件 diff（`main.css`、`AdminExtModelConsole.vue`、`AdminGrowthTemplates.vue`、`StudentGrowthPlan.vue`、`TeacherBatch.vue`）为 CSS/布局/文案/断行改动，**未触及** audit 使用的任何 class/h1/按钮文案；`StudentGrowthPlan` 仅改“主观疲劳 RPE（0–10）”→“主观疲劳（0–10 分）”（audit 不用）。
- 登录/回跳/账户/会话：`input[autocomplete=username|current-password]`、`.login-submit`、`.login-alert`、`#account-menu`（role=menu，menuitem=个人中心/切换账号/退出登录）、`.topbar__account-trigger`、`.topbar__user-text strong`、`.topbar__logout`、`.topbar__bell`、`.topbar__bell-dot` 均在；LoginView 01:16 改动仅为 toast/图标；D1 03:07 在 V21 上已实测 T-15/T-15A/T-16/T-10B/T-18/T-21、E-02/E-03/E-05、S-02 全 PASS（`../current-build-d1/run.log`）。P0-01/P0-02/P0-04/P1-01 逻辑稳固。
- **FeatureSearch 顶栏**（AppLayout L922，`FeatureSearch.vue`）：触发器 `.topbar__search` + `<el-dialog>`，仅 Ctrl+K/点击时打开；audit 不打开它、不触发其请求，不拦截点击/不改变账户菜单与铃铛结构；A17-current K-ACCOUNT-MENU/390 亦证实菜单/铃铛可用。
- **AppLayout 13:29～13:34 改动**：侧栏分组（`MenuGroup`）+ 样式；diff 中未改 `handleSwitchAccount`/`handleLogout`/`goAccountCenter`/`toggleAccountMenu`/`openNotifications`/`unread` 逻辑；`#account-menu`、`.topbar__logout` 等选择器保留。
- 通知：`NotificationPanel` 的 `markAllDisabled` 含 `localUnread===0`；`.notice-foot__link` 仍唯一；“通知偏好”入口只在 `/notifications` 头部按钮（audit 不点），`NotificationPreferencesDialog` 未挂到公告弹层/账户菜单；`.notice-row` 计数=2。
- 其余逐项在位：AccountCenter 四 id + 保存/改密按钮；AdminUsers 导入（预检/有效行/摘要/`创建 2 个账号`+`跳过 1 行`）；AdminOpsOverview（`全校免测总览`/`批次列表（只读）`/`下载 CSV`/空态文案）；AdminRules/FoodLibrary/ModelConsole（`灰度开关` tab + `灰度开关与回退`）/AdminAnalytics（`导出 CSV`/`导出 PNG`/`打印本页`/抑制态文案）；TeacherGrowthTemplates（`训练模板审核与下架`、`.template-card`、通过并启用/驳回/确认）；TeacherGrowthAdjustments（`计划调整审核`、通过/驳回/确认、textarea）；GradeScaleBand（`.grade-band__track`/legend）；AdminAudit（`操作审计与追溯`、`搜索操作人、动作或说明`、`审核调整申请` 标签）。
- 后端端点仍在：`POST /growth/admin/templates`、`/submit`、`GET /growth/teacher/templates`、`/review`、`/disable`、`/growth/teacher/adjustments`、`/review`、`/growth/me/plans/{id}/adjustments`。

**残余风险（与选择器无关，但会影响结果归因）：**

1. **P2-01 390px 风险（当前真实 UI 问题）**：`docs/evidence/a17-current-20261228/results.json`（13:35:17）报 `Z-OVERFLOW-student-home-390`：`scrollWidth=481 > innerWidth=390`（`article.hero-card` +91px、`article.chart-card` +91px 等）；audit 的 P2-01 对 `/student` 390 断言 `overflow<=2`，若运行前未修复，**P2-01 会 FAIL**（这是当前 UI 缺陷/收口项，不是脚本漂移）。另 A17-current 有 `ERR-SECTION-student`（等 `**/student/history` 超时）与 `ERR-SECTION-admin`（等 `**/admin/analytics` 超时）2 个 ERROR，13:36:35 结果仍在更新，未收口。
2. **5173/18080 版本混态**：audit 路径不触碰 V22-only 接口（偏好弹窗不打开），但若运行期源码被继续修改/HMR 重载或 18080 换代，结果不可归因；**必须源码静默 ≥2–3 分钟且 18080/5173 一致后再跑**。
3. **A17/其他浏览器并发**会干扰 student_a 通知未读、审计最近 300 条与 CPU/时序；**不可并发**。

---

## 3. 若按 13:35 状态直跑：预估结果（未执行，仅供决策）

> 以下为按脚本逻辑 + 只读夹具证据的**预估**，非实测；本轮未运行，故没有逐项 PASS/FAIL 产物。

| 项 | 预估 | 依据 |
| --- | --- | --- |
| P0-01 登录回跳矩阵（9 例） | PASS | 回跳逻辑未变；D1 03:07 已测 |
| P0-02 未登录 401/403/退出回跳 | PASS | 同上；D1 E-02/E-03/S-02 |
| P0-03 CSV 两阶段导入 | PASS | 弹窗/摘要/空态/`创建 2 个账号`/`跳过 1 行` 文案与接口均在 |
| P0-04 账户中心（显示名/改密） | PASS | D1 T-01/T-02/T-10A/T-10B 在 V21 通过 |
| P0-05 通知/公告弹层/筛选/跨用户 | PASS（预期；0 未读分支） | student_a 2 条/0 未读；`markAllDisabled` 已确认；`.notice-foot__link` 唯一 |
| P0-06 免测总览 + 国标样例导出 | PASS | 2 批次均有已发布；1 条待审；空态文案在位 |
| P1-01 多标签会话切换/清 Cookie | PASS | D1 T-15/T-15A/T-21 |
| P1-02 各入口（GB 只读/食物库/灰度/分析/个人中心） | PASS | 50 食物、1004 条/8 组、tab/标题在位 |
| P1-02b 分析页导出/打印（抑制态自适应） | PASS | 13:25 审计日志为小样本抑制；脚本走抑制分支 |
| P1-03 模板夹具准备 | PASS | 12 模板、管理员创建/提交接口在位 |
| P1-03b 教师模板通过/驳回/下架 | PASS | 页面/文案/接口在位；将新增 `复核运动模板` 审计 |
| **P1-04 调整夹具准备** | **SKIP** | 无 ACTIVE 计划（`plans/current`=204） |
| **P1-04b 教师调整 UI 审核** | **SKIP** | 连锁（无 firstId）；故无 `审核调整申请` 审计 |
| P1-05 GB 夹具准备（默认不跳过） | PASS（预计新建 batch/test/report） | student_b 无 GB_2014；接口链路 V17 已验证；不调用真实模型（报告 FALLBACK） |
| P1-06 GB 学生乙等级带 | PASS（预计首页模式） | 新发布 GB 为最新；GradeScaleBand/学生首页逻辑未变 |
| **P2-01 390 无溢出** | **风险/可能 FAIL** | a17-current 13:35 报 `/student` 390 溢出 91px；若未修复则 FAIL |
| **P2-02 审计检索** | **FAIL（预期）** | 最近 300 条无 `审核调整申请`；P1-04b SKIP 导致无新增；其余 5 关键词可命中 |
| GLOBAL-CONSOLE | PASS（预期，前提无 HMR/混态） | 需静默；历史 V17 为 0 |
| GLOBAL-HTTP | PASS（预期，前提无 404/5xx） | 需静默；历史 V17 为 0 |

**合计预估**：无夹具且 P2-01 未修 → **15 PASS / 2 SKIP / 2 FAIL**；若仅无夹具、P2-01 已修 → **16 PASS / 2 SKIP / 1 FAIL**；补齐 growth 夹具且 UI 静默 → 才有 19/19 可能。**均不能替代 V17 19/19，也不能写成 V21 已通过。**

---

## 4. 覆盖矩阵：已可引用证据 vs 当前缺口

状态口径：**[可引用]** 有明确时点/环境的实测；**[在途]** 正在进行、未收口/未验收；**[历史]** 旧构建/旧品牌，不能当当前；**[缺口]** 当前版本未执行/未取得通过；**[人工]** 必须真人/设备/授权。

| 证据域 | 当前可引用（时点/来源） | 缺口/限制 | 冻结前建议 |
| --- | --- | --- | --- |
| **V21 `full_chain_audit`（本轮）** | **无**；仅 V17 v2 19/19（01:07，`../../task25v2-audit-single.log`，独立 `health_check_chain_v17` + 18081/5176/5177）[历史] | 本轮 NO-GO，V21/当前构建未重跑；无 19 项 V21 结果 | 若冻结/答辩声明含“V21 全链定向审计”，**必须静默 + 夹具 + 一致构建后补跑**；否则只能写“V17 19/19 历史；V21 待重跑”，不得写当前 19/19 |
| **阶段 D1/D2** | D1 **61/61**、D2 **61/61**（03:07～03:13，V21 重建构建 + 18080/5173；`../current-build-d-results.md`、`../current-build-d1/`、`../current-build-d2/`）[可引用，时点] | 早于 13:01～13:11 UI 收口与 V22；不含 EXAM-03 写链/FR-08 live/`full_chain_audit` | UI/V22 冻结后如声明“收口后全链回归”，需重跑；否则标“V21 时点（UI 收口前）” |
| **EXAM-03 写链** | 集成 `ScoreAppealIntegrationTest` **13/13**（baseline-current 196/196 含）；旧浏览器生命周期 **29 项通过、1 口径 gap**（02:53，`../../../exam03-verify/summary.json`，18083 + 独立库）[可引用，时点/旧] | **V21 写链浏览器全链未取得新通过**：`exam03-v21-20261228` 在途（18084 独立库 V21；13:33:42 `lifecycle.exit=1`，`browserType.launch: spawn EPERM`；`edge-test.err` 13:34:34 提示 headless 多目标）；旧 29 项非当前构建 | 冻结前重跑一次 EXAM-03 lifecycle（独立库/端口，避免与 A17 并发 Edge）；未通过前不写“V21 已复跑”；D1/D2 不覆盖写链 |
| **FR-08（教师工作量）** | 集成 `TeacherWorkloadIntegrationTest` **7/7**（baseline-current 13:30:53 / `backend-regression.md`）；浏览器定向 **19 项**（workload/batches/exemptions 为路由 mock；1440/390、无页面溢出；`../../../../test-record.md` §73 L911–L918）[可引用，mock] | 无 live 浏览器 E2E；工作量 CSV/Excel 导出、排名/明细非目标 | 可接受为证据债务：论文写“真实接口由集成测试覆盖、浏览器仅 mock 交互”；若要求全 live 需另写脚本并重跑 |
| **通知偏好/SSE** | V21：后端 `NotificationImportExportIntegrationTest` **15/15**（03:03）；双会话浏览器 10 图（03:05～03:06，`../../../ui-audit/notification-preferences-20261228/`）；脚本 `tests/e2e/notification_preferences_flow.mjs`、`notification_sse_flow.mjs` [可引用，V21] | **V22 在途**：时间窗 DND + 按渠道偏好（`EMAIL/SMS/WECHAT` 仅存偏好不发送）未构建/未迁移/未验收；`NotificationDndWindowTest` 新增；V21 证据不含 V22；SSE 仅未读数、60s 轮询保留、无 WebSocket/外部渠道 | V21 部分可引用；V22 收口后须重跑后端/前端/浏览器证据，**不得把 V22 写成已验收**；外部渠道/时间型 DND 边界以 `docs/通知渠道适配与实时推送边界_2026-12-28.md` 为准 |
| **`browser_flow.mjs`** | 25/25（00:32，`../../browser-flow-current.log`，旧工作区）[历史]；H-02 02:04 `docs/evidence/browser-flow-latest.log` 为更名前旧品牌 [历史] | 旧构建/旧品牌；不含 V14/GB/EXAM-03/通知偏好新入口 | 若冻结声明含当前品牌核心链路，需 fresh `health_check` + seed 重跑并归档；否则只作历史 |
| **A17 自动化/当前 UI** | 旧：02:48 `a17/` **136 PASS/18 MANUAL/5 UNVERIFIED** [历史]；当前：`a17-current-20261228/results.json` 13:35:17 **80 PASS/18 GAP/9 MANUAL/5 UNVERIFIED/2 ERROR/27 INFO**（160s，非最终；13:36:35 仍在更新）；`a17-automation-20261228` 在途；task-26 `ui-polish-verify.md`（13:35:22；首轮 44 文件/253 项、typecheck/build exit 0、浏览器 7 PASS/2 FAIL 为脚本测量问题；最终复跑未锁定）[在途] | 物理打印/真实读屏/跨浏览器/真实手机/灰度目视/axe 未做；当前 GAP：`/student` 390 溢出 91px、`K-SEARCH`/焦点回归、`K-MOBILE-MENU`、打印页 `.page-help`/学生按钮、ARIA skip link 等；2 ERROR 为段落导航超时；13:28 后 V22/AppLayout 分组未纳入 task-26 | 先完成 UI 收口修复（含 `/student` 390）与 A17/UI 最终复跑；物理/人工项保持 MANUAL/UNVERIFIED，不得写“A17 全部通过”；`/student` 390 修复也是 `full_chain_audit` P2-01 的前置 |
| **当前性能** | V21 基线：**worst p95 475.92 ms**（13:28:42；5,000 学生/10,000 当前发布/20,000 results；`../../../final-freeze-20261228/analytics-perf-5000.json`、`backend-perf.log`、`backend-regression.md` §1.3）[可引用，V21]；旧 329.9/469/398.5 ms 仅历史 | V22 未纳入；`backend-regression.md` §2 的 V22 重跑待补；13:37 又在跑第二性能（同路径覆盖） | 以 V22 收口后最终报告为准；当前引用须标“V21 基线”；旧值不得当当前 |
| **后端全量** | V21 干净基线：**21 类/196 项，0 失败/错误/跳过**（13:24:31–13:25:32，`backend-full.log`、`backend-regression.md` §1.2）；`baseline-current-20261228` 13:29:03–13:30:53 **196/196**（含 V22 过渡代码）；V22 全量重跑待补 [V21 可引用] | 23 报告/198 含独立性能基准与旧 `ResolverProbeTest`；V22 改动后数字会变（新增 `NotificationDndWindowTest` 等）；V22 并发曾致 13:29:08 构建文件锁失败 | 以 V22 收口后的最终全量日志为冻结数字；统一 21/196 与 23/198 口径 |
| **真实模型/高德** | 历史：本地 GLM 20 份（01:43，`res02-live`）、高德 12-26（12 条 POI/8 图）；DeepSeek 402 [历史/未授权] | 当前构建未复验；未授权密钥/费用/隐私 | 证据债务/需授权；不得写当前全链通过 |
| **RES-01/RES-02** | 人工签核 **0 例**/双评 **0 组**（`res01-res02-handoff.md`）[人工] | 必须两名真实核算/评阅人签字 | 不属自动化；保持“待人工”，AI 不代填 |
| **最终冻结/提交** | HEAD `8e9c10e`；13:36:55 工作区 241 项（V22 新增/改 + 既有 UI/overlay/文档/lock）；未提交 | V22 未收口；`ui-polish-verify` 最终复跑未锁定；本任务未提交 | 待 V22/UI/A17/EXAM-03 收口后由 Lead/task-29 统一分组；本任务零提交 |

---

## 5. 建议的 GO 条件与 fixture 方案

### 5.1 GO 前置（全部满足才运行）

1. **静默**：Maven/Surefire/Vitest/Playwright/A17/EXAM-03/性能/probe/其他 `full_chain_audit` 全部退出，且整个运行窗口（预检+运行+后检，约 5 分钟）无新进程；无其他会话写 `health_check`。
2. **源码静止**：`frontend/src`、`backend/src`、`tests/e2e/full_chain_audit.mjs` 在运行前 ≥2–3 分钟无改动；运行期间无 HMR 重载。
3. **一致构建 + 明确口径**（二选一）：
   - **V21 口径**：18080 运行 V21 jar（03:03:40 完整 jar）或重建的 V21 等价构建；5173 前端为 V21/13:xx 状态（不含 V22 源码，或明确接受并标注）；`health_check` V21；
   - **当前构建口径**：V22 已构建并重启 18080、DB 迁移 V22、V22 测试通过、前端定义一致；产物标题写“当前构建（V21+V22）”，不能写“V21”。
4. **夹具选定**（见 5.2）；若选 B，运行前只读核验：student_a 有且仅有 1 个 ACTIVE 计划、存在 ≥1 条 `status=SCHEDULED` 且 `session_logs=0` 且 `session_date>=今天` 的课次、class1 `plan_adjustments` 待审=0。
5. **GB 决定**：默认**不设** `AUDIT_SKIP_GB_PREPARE`（P1-05/P1-06 真实造数 PASS，记录 batch/test/student_b 档案残留）；或设 `=1`（P1-05/P1-06 SKIP）。
6. **P2-01 前置**：`/student` 390px 溢出已修复/复验（否则预期 FAIL，须先告知 Lead 是否仍要跑）。
7. 18080/5173/3307 不启动/不停止；5173 代理→18080 正常；Edge/playwright-core/node 可用；无其他 `full_chain_audit` 占用。
8. Lead 明确 GO + 窗口；若截止前仍不静默 → 不运行，只保留本 README/覆盖矩阵。

### 5.2 fixture 方案（A/B/C）

| 方案 | 做法 | 预期结果 | 残留/授权 |
| --- | --- | --- | --- |
| **A 现状直跑** | 不备夹具；直接跑 | P1-04/P1-04b SKIP + P2-02 FAIL；P2-01 视 UI 收口 → 16/2/1 或 15/2/2；**不能写 19/19** | 仅脚本自身残留（见 §6）；Lead 已否 |
| **B 先备夹具** | Lead/并行会话在 `health_check` 准备 student_a 的 ACTIVE 计划 + ≥1 条 SCHEDULED 未打卡课次（周二/周四默认即 12-29、12-31）+ class1 无待审调整；之后我跑 | 可补齐 P1-04/P1-04b，P2-02 随 `审核调整申请` 审计可过；若 P2-01 已修 → 19/19 可期 | 残留：1 ACTIVE 计划 + 2 课次（1 个被取消）；不属本任务写入 |
| **C 授权最小 API 准备（推荐若必须 19/19）** | Lead 明确批准后，我用 `POST /api/v1/growth/me/plans/preview`（`focus=run50`、`venue=TRACK`、`days=[2,4]`、`slot=EVENING`、`maxMinutes=20`、`equipment=[]`、`targetSessions=2`）→ `/plans/confirm`（`previewId`+`idempotencyKey`）以 student_a 身份建计划（与 `growth_flow` 默认一致，无浏览器）；再跑 audit；失败即停并回报，不改业务码 | 同 B | 残留同 B；超出“仅运行/证据写入”，**须 Lead 明确授权** |
| （不推荐）D 隔离环境 | V17 式：新库 + 18081/5176/5177 + growth 夹具 | 可 19/19 | 与“使用当前 18080/5173、`HC_FRONTEND=5173`”指令不符，需另起服务，本任务不采用 |

> GB 夹具（P1-05）：V17 时新建 batch 3 / test 6；当前基线 batch 2 → 预计新建 batch 3、新 GB test（并改 student_b profile 为 MALE/UG1），不调用真实模型（`MODEL_EXTERNAL_ENABLED=false`，报告 FALLBACK）。

---

## 6. 临时账号/数据残留预估（本次未产生；供 GO 后记录）

> 本轮未运行 → **零残留**。以下为脚本既有行为（`tests/e2e/full_chain_audit.mjs` 头部与 cleanup/GB 逻辑）：

| 类别 | 预期残留 | 备注 |
| --- | --- | --- |
| 临时账号 | `e2e_aud_s_<TS>`、`e2e_aud_t_<TS>` 创建后**停用**（不删除）；无效行 `e2e_aud_bad_<TS>` 不创建 | +2 users（disabled）；临时学生 displayName=审计临时学生改、密码=Audit@54321 |
| 模板 | `AUDIT_TPL_A_<TS>`（ENABLED→DISABLED）、`AUDIT_TPL_B_<TS>`（REJECTED） | +2 exercise_templates；无删除 API |
| GB 夹具 | 新 GB_2014 批次 + student_b 的 test（8 results + report + 发布）；**student_b profile 改为 MALE/UG1**（当前 NULL/NULL） | 仅在不设 `AUDIT_SKIP_GB_PREPARE` 时；记录 batch/test id |
| 调整 | 仅 P1-04 跑通时：2 条 MANUAL（REJECTED/APPROVED）+ 1 个课次 CANCELLED | 需方案 B/C；当前无计划则无 |
| 通知 | student_a 2 条仍为已读（中途标 1 未读→全部已读） | 不新建 student_a 通知；GB 发布可能给 student_b 通知 |
| 审计 | +约 30～40 条（LOGIN/LOGOUT/USER_IMPORT/USER_DISPLAY_NAME_UPDATE/USER_PASSWORD_CHANGE/NATIONAL_EXPORT/GROWTH_TEMPLATE_*；方案 B/C 另加 GROWTH_ADJUST_REVIEW 等） | 并行 probe 会同时增加审计条数 |
| 文件 | `v21-audit-20261228/`：`audit-results.json`、`shots/` ~26 PNG、`downloads/` 1 CSV；`v21-audit-20261228.log` | 旧目录不覆盖 |
| 清理 | 不清理 DB（无删除 API）；脚本仅停用临时账号；结束后核对无遗留 headless Edge/node | 既有 4 个停用 `e2e_d1_*` 与全部旧证据保持不动 |

---

## 7. 运行命令与参数（GO 后使用；本轮未执行）

```powershell
# 前置：确认静默、源码静止、一致构建、夹具/GB 决定、18080/5173/3307 正常
$root = 'C:\Users\ASUS\Desktop\Health Check'
$node = "$env:USERPROFILE\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"  # v24.21.0；node 不在 PATH
$out  = "$root\docs\evidence\full-chain-20261227\team\v21-audit-20261228"
$log  = "$root\docs\evidence\full-chain-20261227\v21-audit-20261228.log"

$env:HC_FRONTEND = 'http://127.0.0.1:5173'
$env:AUDIT_OUT    = $out          # 脚本 resolve 相对 cwd；这里用绝对路径
# 可选：$env:EDGE_PATH = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'  # 自动探测命中，可不设
# 可选：$env:AUDIT_SKIP_GB_PREPARE = '1'  # 默认不设 = 允许自动造 GB 夹具

Push-Location "$root\tests\e2e"
& $node full_chain_audit.mjs *> $log
$code = $LASTEXITCODE
Pop-Location
Add-Content -Path $log -Value "`n[exit code] $code"
```

**运行前后记录（写入新目录 README/结果）：**

- 运行前：`git rev-parse HEAD`/`git status --short` 计数；源码/jar/dist mtime；进程与端口；`health_check` 只读快照（同 §2.3）；`audit_logs` max id；旧证据目录文件数/最新 mtime。
- 运行后：19 项逐项状态/耗时/详情；`consoleIssues`/`httpIssues`（含 pageerror/404/5xx）；`cleanupNotes`、`artifacts`（临时账号/GB/模板/调整/通知）；DB 残留（`e2e_aud_*`、`AUDIT_TPL_*`、新批次/test、student_b profile、audit_logs 增量、student_a 未读）；文件清单（shots/downloads）；退出码与墙钟；确认无自己遗留进程。
- 旧证据/工作区保护：运行前后对 `team/audit-single-19*`、`lead-stageD-*`、`current-build-d*`、`task25*` 做清单/哈希对比；只写 `team/v21-audit-20261228/**` 与 `v21-audit-20261228.log`；不提交。

**旧证据基线（13:35:49 快照，运行后对比用）**：`team/audit-single-19` 27 文件（最新 01:03:37）、`team/audit-single-19-v2` 28 文件（01:07:46）、`lead-stageD-pages` 23 文件（00:57:41）、`lead-stageD-auth` 45 文件（00:35:18）、`team/current-build-d1` 44 文件（03:07:44）、`team/current-build-d2` 156 文件（03:13:06）。

---

## 8. 旧证据与工作区保护确认（本轮）

- **旧审计/旧证据零改动**：本轮未运行脚本、未写 `docs/evidence/full-chain-20261227/` 其他位置；`audit-single-19*`、`lead-stageD-*`、`task25*` 等均保持原样（见 §7 清单）。
- **其他证据/文档零改动**：`final-freeze-20261228/`（`ui-polish-verify.md` 13:35:22、`backend-regression.md` 13:30:59、`evidence-gap-matrix.md` 13:27:29、`freeze-audit.md` 13:27:59 等）、`a17-current-20261228/`、`a17-automation-20261228/`、`exam03-v21-20261228/`、`baseline-current-20261228/` 均由并行会话产出，本轮未改。
- **业务代码/迁移/测试脚本**：未改（`full_chain_audit.mjs` 仍 01:04:12）；**未提交 git**；未 `reset/checkout/stash/clean`；未清理开发库；未启动/停止 18080/5173/MySQL；未启动浏览器/测试；未调用真实模型/高德。
- **本任务唯一写入**：`docs/evidence/full-chain-20261227/team/v21-audit-20261228/README.md`（本文件）。`.runtime/v21-audit/` 未创建。

---

## 9. 证据索引（可点）

- 旧 V17 audit：`../../task25-audit-single.md`（v1 16/1/2、v2 19/19 详情）、`../../task25v2-audit-single.log`、`../audit-single-19-v2/`、`../audit-single-19/`
- 阶段 D：`../current-build-d-results.md`、`../current-build-d1/run.log`、`../current-build-d2/`
- 缺口审计/冻结材料：`../../../final-freeze-20261228/evidence-gap-matrix.md`、`.../ui-polish-verify.md`、`.../backend-regression.md`、`.../freeze-audit.md`
- 当前 A17/EXAM-03/基线：`../../../a17-current-20261228/results.json`、`../../../a17-automation-20261228/`、`../../../exam03-v21-20261228/lifecycle.log`、`../../../exam03-verify/summary.json`、`../../../baseline-current-20261228/`
- 通知：`../../../ui-audit/notification-preferences-20261228/`、`tests/e2e/notification_preferences_flow.mjs`、`tests/e2e/notification_sse_flow.mjs`、`../../../../通知渠道适配与实时推送边界_2026-12-28.md`
- 记录：`../../../../test-record.md` §70～§75（EXAM-03/FR-08/通知偏好/阶段 D）、`../../../../progress.md` §103～§105
- 旧 H-02/性能：`../../browser-flow-current.log`、`../../../fr06/analytics-perf-5000.md`、`../../../a17/README.md`
- 脚本与计划：`tests/e2e/full_chain_audit.mjs`、`../../audit-script-plan.md`

---

## 10. 边界声明

本文件是 task-21 的**未执行收口与覆盖矩阵**，不是一次 `full_chain_audit` 运行结果：不包含 19 项实测 PASS/FAIL、不包含本轮截图/下载/日志。所有“预估”仅用于说明为何不能以现状运行替代 V17 19/19；所有“可引用”均以标注的时点/环境/来源为限。V21 的 `full_chain_audit` 仍是证据缺口；是否在冻结前补齐、以及是否包含 V22/当前 UI 收口，由 Lead 决定。
