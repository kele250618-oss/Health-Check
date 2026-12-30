# 冻结就绪度与当前可安全执行的下一步（只读审计）

> **审计时点**：2026-12-28 13:23～13:33（Asia/Shanghai）。本文关键读数时点为 **13:28:42**（V21 + 13:00 UI 收口验证完成）与 **13:32:18**（V22 等并行变更已在工作区、尚未收口）。
> **性质与边界**：只读交接/冻结审计。未修改源码、迁移、现有文档、数据库、证据或服务；未运行 Maven/Vitest/E2E/构建；未提交。仅新建本报告。
> **输入**：`docs/需求分析交接文档.md`、`docs/待开发与未完成功能/{README,01,02,03,06,07}.md`、`docs/progress.md` §103～§105、`docs/test-record.md` §73～§75、`docs/需求实现文档.md` 顶部、Git 状态与 diff、`docs/evidence/ui-audit/fix-2026-12-27/overlays/**`、`docs/evidence/final-freeze-20261228/**`、`docs/evidence/baseline-current-20261228/**`，以及并行任务/会话的日志与产物（只读核对）。
> **时点警告（重要）**：本审计期间工作区持续被并行会话写入：13:00～13:11 UI 收口 → 13:24～13:28 最终冻结证据 → **13:28:43 起 V22 通知增强与 A17/EXAM-03 当前构建验证**。**当前基线仍在变化；冻结前必须重新执行 `git status`、重跑测试并确认工作区静默。本文不能替代冻结时点的最终快照，也不替代人工/书面验收。**

---

## 0. 一页结论

1. **当前不是最终冻结。** HEAD 仍是 `8e9c10e`；13:00 后 UI 收口、通知 V22 增强、文档与证据均未提交；13:29 后仍有新迁移/源码写入，工作区未静默。
2. **13:28:42 前可采信的是「HEAD `8e9c10e` + 13:00～13:11 UI 收口（5 个前端文件）」这一状态**：后端默认全量 **21 类/196 项**（13:25:32，0 失败/错误/跳过）；前端 **44 文件/253 项** + typecheck + build（13:25:24～13:26:18）；性能 worst p95 **475.9 ms**（13:28:42，V21 后端口径）；UI overlay 的 routes 196 次与 mock-training 76×2 自洽；mock-popovers 仅 before、未收口。
3. **13:28:43 起 V22（时间窗 DND + 渠道偏好字段）落地并开始重跑**：21/196、44/253、475.9 ms **均不覆盖 V22**。截至 13:32:18，V22 正式全量日志/性能/前端/回归尚未归档；按 surefire 报告推算默认全量将变为 **22 类/204 项**（待正式运行确认）。
4. **文档记录缺口明确**：`progress.md`/`test-record.md` 仍停在 **03:14（§105/§75）**，没有 13:00 UI overlay、mock-training、mock-popovers、V22、13:25 测试重跑的任何记录；`docs/需求分析交接文档.md`（03:27）仍写“生成前仅有未跟踪 `frontend/pnpm-lock.yaml`”，与现状严重不符。
5. **测试数字口径应更正**：**“23 类/198 项”不是默认 `mvn test` 数**——它把独立性能基准 1 项（`AnalyticsPerformanceBenchmark`）与已无源文件的旧 `ResolverProbeTest` 1 项算进了 21/196。当前 V21 默认全量正确口径为 **21 类/196 项**；应写成“默认 21/196 + 独立性能 1 项（另跑）”。V22 后为 **22/204（待确认）**。
6. **最优先可执行项（不依赖新决策）**：① 等并行会话收口并确认静默；② 以最终源码（含 V22）串行重跑全量/性能/前端/关键 E2E 与 A17 自动项；③ 补写 `progress`/`test-record` 与交接/证据 README，统一数字与时点；④ 提交前审查分组（`pnpm-lock` 不纳入、`*.log` 需 `-f` 或例外、mock-popovers 去留确认）。
7. **真正阻塞（非 AI 可代办 / 需书面）**：D1～D4 等决策签字；RES-01 人工核算 35 例、RES-02 权威套与双评；A17 物理打印/真实读屏/灰度目视/跨浏览器；真实模型/高德授权；最终冻结与提交授权；V22 是否纳入本次冻结、mock-popovers 去留等范围确认。
8. **报告路径**：`docs/evidence/final-check-20261228/freeze-readiness.md`（本文件）。

---

## 1. 当前事实

### 1.1 时线（截至 13:32）

| 时间 | 事件 | 证据/状态 |
| --- | --- | --- |
| 13:01:23 | `main.css`、`AdminExtModelConsole.vue`、`AdminGrowthTemplates.vue` 修改 | 未提交 |
| 13:02:26～13:02:32 | MySQL 3307、Vite 5173、后端 18080 重启（18080 使用 03:03:40 构建的 JAR，`--spring.flyway.enabled=false`） | 运行态 |
| 13:02:48～13:04:38 | overlay routes 196 张截图、动作列/补充复测截图；13:04:54 `overlays/README.md` | 未提交/未跟踪 |
| 13:10:23 / 13:11:22 | `TeacherBatch.vue` / `StudentGrowthPlan.vue` 修改（13:00 UI 收口最后两处） | 未提交 |
| 13:07:19～13:11:34 | mock-training before/after 各 76 张；13:12:22 `mock-training/README.md` | 未跟踪 |
| 13:14:54～13:15:56 | mock-popovers 仅 `before/` 118 文件（112 PNG + 2 JSON + 4 额外 PNG） | 未跟踪；**无 README、无 after** |
| 13:20:07 | 前端 Vitest `results.json`（44 文件全部 `failed:false`） | `.runtime` 之外自动写入 |
| 13:24:34～13:24:42 | `baseline-current-20261228` 预检（HEAD、status、端口、测试库 V21/3 连接） | 未跟踪 |
| 13:24:31～13:25:32 | 后端默认全量：**21 类/196 项**，0 失败/错误/跳过，BUILD SUCCESS，58.052 s；退出码 0 | `final-freeze-20261228/backend-full.log` |
| 13:25:24 / 13:25:44 / 13:26:18 | 前端 typecheck（日志无错误）/ Vitest **44 文件 253 项通过** / build `✓ built in 18.03s`（输出到被忽略的 `frontend/dist`） | `final-freeze-20261228/logs/{typecheck,vitest,build}.log` |
| 13:25:52～13:28:42 | 性能基准：1 项通过，**worst p95 475.92 ms**（目标 1000 ms），测试耗时 164.5 s，Maven 2:48；`health_check_test`、JDK 17.0.17、MySQL 8.0.45 | `analytics-perf-5000.json`、`backend-perf.log` |
| 13:26:56 / 13:27:59 / 13:30:59 | 外部并行审计与回归文档：`evidence-gap-matrix.md`、`freeze-audit.md`、`backend-regression.md`（§1 明确为 **V21 基线**；§2 标 V22“待补”） | 未跟踪/未提交 |
| 13:27～13:32 | A17 当前自动项（`a17-current-20261228`、`a17-automation-20261228`）、UI polish 检查（`ui-polish-check.mjs`、截图）、EXAM-03 隔离后端/seed（`exam03-v21-20261228`）启动；结果未出 | 未跟踪/进行中 |
| 13:28:43～13:30:03 | **V22 并行变更**：新增 `V22__notification_preferences_dnd_and_channels.sql`，改通知后端 5 文件、集成测试、`api/notification.ts`、`NotificationPreferencesDialog.vue` 及其测试、`AppLayout.vue`、决策确认单、边界文档 | 未提交/未跟踪 |
| 13:29:03～13:30:53 | 外部会话第一轮全量（仍是 V21 代码）：196 项、退出码 0（`baseline-current/backend-full-test.log`、`.meta.txt`） | 不是 V22 结果 |
| 13:30:27～13:32 | V22 代码进入测试；`NotificationImportExportIntegrationTest` 15→**17**、新增 `NotificationDndWindowTest` **6** 项；正式 V22 全量日志/退出码/耗时尚未归档 | 结果待确认 |
| 13:32:24 | `git status -uall`：**M=176（157 PNG + 19 非 PNG）、??=386**，仍增长 | 未冻结 |

### 1.2 Git 与未提交改动（读取时点 13:32:18）

- **HEAD**：`8e9c10e`（`feat: EXAM-03 成绩确认公示申诉、FR-07/08、通知偏好/SSE 与全链路证据收口`），03:24 后**无新提交**。
- **工作区规模**：按 `git status --porcelain -uall` 展开，13:32:18 为 **562 项**（176 修改 + 386 未跟踪）；折叠目录时约 230 项。13:24 时为 165 M + 51 ??（折叠 216 项，见 `baseline-current-20261228/preflight-git-status.txt`）；13:29:30 为 514（171 M + 343 ??）；13:31:29 为 550（176 M + 374 ??）。**数字在数分钟内持续增长。**
- **13:00 UI 收口（5 个已跟踪前端文件，未提交）**：
  - `frontend/src/styles/main.css`（13:01，表格行背景 `transparent`→`var(--color-bg-surface)`）
  - `frontend/src/views/admin/AdminExtModelConsole.vue`（13:01，长文本 `overflow-wrap:anywhere`）
  - `frontend/src/views/admin/AdminGrowthTemplates.vue`（13:01，≤480px 表单宽度约束）
  - `frontend/src/views/teacher/TeacherBatch.vue`（13:10，审核目标 `flex-wrap`）
  - `frontend/src/views/student/StudentGrowthPlan.vue`（13:11，反馈/调整表单窄屏布局、中文疲劳标签、替代模板长选项、`fit-input-width`）
- **V22 通知增强（13:28:43 后，未提交）**：`backend/src/main/resources/db/migration/V22__notification_preferences_dnd_and_channels.sql`（新增 `dnd_start_time`/`dnd_end_time`/`channel_in_app`/`channel_email`/`channel_sms`/`channel_wechat`）；后端 `NotificationPreference`、`NotificationPreferencesRequest/View`、`NotificationPreferenceMapper/Service`、`NotificationImportExportIntegrationTest`；新增 `NotificationDndWindowTest`；前端 `api/notification.ts`、`NotificationPreferencesDialog.vue`、其测试、`AppLayout.vue`；`docs/决策确认单_2026-12-28_通知渠道与实时推送.md` 更新“用户再次授权”及实现中说明；新增 `docs/通知渠道适配与实时推送边界_2026-12-28.md`。**外部渠道只持久化偏好、不发送**（迁移注释与决策单一致）。
- **UI overlay 证据（636 文件 / 45.7 MB；未提交/大量未跟踪）**：
  - 已跟踪被重写：157 张 PNG（routes 153 + 根目录 4：`admin_growth-templates_1_{390,768}`、`admin_stress_ext-model-console_1_{390,768}`）。
  - 未跟踪：mock-training 162、mock-popovers 118、overlays 根 29、routes 新增 18（`final.json`、`added.json`、16 张新增页截图）。
  - `overlays/README.md`（13:04）、`actions.json`、`supplement.json` 为未跟踪新增；`before/` 保留 12-27 旧证据；`routes/metrics.json`、`dialogs.json`、`stress.json` 为旧文件未改。
- **文档**：`README.md`、`docs/待开发与未完成功能/README.md`、`docs/需求实现文档.md` 仅新增 03:27 交接入口链接（+3/+2/+2 行，未反映 13:00 后任何变化）；`docs/需求分析交接文档.md` 未跟踪（03:27 快照）；决策确认单 12-28 于 13:30 前后更新 V22 授权记录；边界文档新未跟踪。
- **其他未跟踪**：`frontend/pnpm-lock.yaml`（72,856 B，01:59；项目实际使用 npm：`package-lock.json` 117,925 B 已跟踪，`package.json` 无 `packageManager`）；`docs/evidence/baseline-current-20261228/`（3）、`final-freeze-20261228/`（27 项未跟踪 + 被忽略的 `.log`）、`a17-current-20261228/`（17）、`a17-automation-20261228/`（4）、`exam03-v21-20261228/`（3，进行中）。
- **已提交（`8e9c10e`，不重复实现）**：V18 EXAM-03、V19 通知归档、V20 教师周报事件、V21 通知偏好/DND 总开关/SSE、FR-07、FR-08、`progress` §105、`test-record` §75、全链路 D1/D2 证据、`fix-2026-12-27-followup`、`a17`、`notification-preferences-20261228`、`res02-live`（自 `af4d99a` 起已跟踪）、`res-distribution-v2` 等。

### 1.3 服务/环境观察（13:2x～13:32）

| 项 | 事实 | 说明 |
| --- | --- | --- |
| 端口 | 3307 MySQL（PID 25452，13:02:26 启动）、5173 Vite（PID 7292，13:02:27）、18080 后端（PID 29076，13:02:32） | 无并行 Maven 时仅 Vite 常驻 |
| 后端 18080 | JAR `backend/target/health-check-backend-1.0.0.jar` 构建于 **03:03:40**；启动参数 `--spring.flyway.enabled=false`；实际运行 JDK 观察为 **jdk-25.0.2**（文档/测试用 JDK 17.0.17） | **V21 后端**；不含 13:28 后 V22 变更 |
| 前端 5173 | Vite dev 直接服务当前源码（含 13:29 后 V22 前端改动）；`GET /` 200 | 与 18080 的 V21 后端**存在版本错位风险**；V22 完成/重启前不能作为验收入口 |
| 只读探针 | `GET /api/v1/auth/csrf` 200；`GET /api/v1/me` 401；5173 `/` 200 | 仅确认服务存活，未执行业务写操作 |
| 数据库 | 开发库 `health_check` 据基线记录为 V21/43 表（**本次未直接查询**）；测试库 `health_check_test`：13:24 预检 `flyway_latest=21`、`test_conns=3`；13:30:35 外部观察已迁移到 **V22**、users 6 | 开发库是否已到 V22 未确认；服务 Flyway 关闭 |
| 构建产物 | `frontend/dist` 于 13:26:18 被 final-freeze build 覆盖（`frontend/dist/` 已 gitignore）；overlay/mock-training README 的构建指向 `.tmp-build/*` | dist 非证据；证据截图主要来自 Vite dev |
| 并行负载 | 13:25:56～13:28:42 性能基准运行期间，13:26:34 另有前端 Vitest 进程（PID 47588）；13:27～13:32 有 A17/UI polish/EXAM-03 验证 | 性能结果的“无并发”仅指基准内部顺序执行；机器侧有并行负载，需在记录中注明或空闲窗口复测 |

### 1.4 已验证 / 未验证清单（读产物的独立核对；本审计未运行任何测试）

| 验证项 | 结果 | 时点与证据 | 对冻结的效力 |
| --- | --- | --- | --- |
| HEAD 提交基线（V18～V21、EXAM-03、FR-07/08、通知偏好/SSE） | 已提交 `8e9c10e`；03:04～03:13 有 V21 证据 | `progress` §103～§105、`test-record` §73～§75 | 历史时点；不等于当前冻结 |
| 后端默认全量（V21 代码 + 13:00 UI 收口，前端改动不影响后端） | **21 类/196 项**，0/0/0，BUILD SUCCESS，58.052 s，退出码 0 | 13:25:32 `final-freeze-20261228/backend-full.log`；03:18 `.runtime/final-backend-test.log` 同为 196；13:29:03～13:30:53 再跑 196、退出码 0 | 可采信为 **V21 基线**；不覆盖 V22 |
| 后端默认全量（V22） | 进行中/待归档。surefire 已出现 `NotificationImportExportIntegrationTest` **17**（+2）、`NotificationDndWindowTest` **6**；按报告推算默认 **22 类/204 项** | 13:31:09/13:31:22 reports；`backend-regression.md` §2 标“待补”；13:30:27 起的正式日志未归档 | **未验证**；冻结前必须完成并记录 |
| 前端 typecheck / Vitest / build（13:00 UI 收口） | 44 文件/253 项通过；typecheck 日志无错误；build 成功（18.03 s） | 13:25:24/13:25:44/13:26:18 `final-freeze-20261228/logs/*` | 覆盖 5 个 UI 源文件；**不覆盖** 13:29 后 `api/notification.ts` 等 V22 前端改动 |
| UI overlay routes | 180（final）+16（added）=196 次，49 次/视口；196 张截图齐全；全部 `x=0`、`wide=[]`；错误仅 7×401 + 1×409；无越界/非预期跳转/页面异常/JS 错误 | 13:02:48～13:04:04；`overlays/routes/{final,added}.json`、`overlays/README.md` | 自洽可采信；但**采集于 13:10/13:11 最后两处 UI 修改之前**，且 13:29 后前端又有改动 |
| UI mock-training | before/after 各 76 张同名 PNG；52+20+4=76；390/768/1440/1920 为 20/20/18/18；after errors=0；下拉浮层由 1079px 收至 335/358px；29 张相同/47 张变化 | 13:07:19～13:11:34；`mock-training/{before,after}/{metrics,extra,popup}.json`、README | 专项 mock 验收成立；**非真实审批/持久化**；不替代真实业务测试 |
| UI mock-popovers | 仅 `before/`：118 文件（112 PNG + 2 JSON + 4 额外 PNG）；`analysis.json` 24 行、`metrics.json` 96 行；已记录 select/popper/长文本越界或裁剪现象；无 after、无 README | 13:14:54～13:15:56；`mock-popovers/before/*` | **未收口**；不得写成已修复/已验证 |
| D1/D2 阶段 D | 61/61 + 61/61（V21 构建，03:13） | `full-chain-20261227/team/current-build-d-results.md`、`progress` §105 | 早于 13:00 UI 改动与 V22；**不作当前冻结证据** |
| EXAM-03 | 集成 13/13；生命周期 29 项（02:53）；未并入 D1/D2 写链 | `test-record` §70、`exam03-verify/` | 当前构建验证进行中（`exam03-v21-20261228`，13:31 起），结果未出 |
| FR-08 | 集成 7/7；浏览器 19 项（workload/batches/exemptions 为路由 mock） | `test-record` §73 | 无 live E2E；是否要求 live 待确认 |
| 通知偏好/SSE（V21） | 后端 15/15；双会话浏览器约 40 ms 未读更新；10 张 UI 证据 | `test-record` §74、`notification-preferences-20261228/` | V21 证据；V22 未验证；13:24 `.runtime/notification-preferences-*.png` 复测未归档 |
| `full_chain_audit` | V17 时点 v2 19/19；V21/V22 未重跑 | `test-record` §79 附近 | 已过时/需重跑 |
| `browser_flow` | 02:04 为更名前旧品牌；00:32 为旧构建；当前未复跑 | `test-record` §46、旧日志 | 不可作当前证据 |
| A17 自动项 | 02:48：136 PASS/18 MANUAL/5 UNVERIFIED；当前自动项 13:27 起在跑 | `a17/README.md`、`a17-current-20261228/`、`a17-automation-20261228/` | 历史自动项；当前结果未出；人工/物理项仍未闭环 |
| 性能 | V21 后端口径 worst p95 **475.92 ms**（目标 1000；7 场景；5,000 学生/10,000 published/20,000 results；JDK 17.0.17、MySQL 8.0.45、MockMvc 顺序）；旧值 469/398/329 为历史 | 13:28:42 `analytics-perf-5000.json`、`backend-perf.log`、`backend-regression.md` §1.3 | 可作 **V21** 性能证据；V22 未测；运行窗口有并行前端测试（见 1.3），如要求洁净环境需复测并注明 |
| 人工/授权证据 | RES-01 0/35 签核；RES-02 人工双评 0、权威套未定；A17 人工项未做；真实模型/高德未在当前构建复验；决策单未签字 | `res01-res02-handoff.md`、`06_非代码待办`、决策确认单 | **未完成，不得写成通过** |

### 1.5 测试计数独立核对（23/198 的来源）

- 13:25 全量日志的 Maven 汇总：`Tests run: 196`，21 个测试类（逐类合计 196），`BUILD SUCCESS`；03:18 `.runtime/final-backend-test.log` 与 13:29:03～13:30:53 的 `baseline-current` 日志也均为 196。
- `backend/target/surefire-reports/*.txt` 在 13:31 前共 **23 个报告 / 合计 198**，其中 2 个不是本次全量：
  1. `com.healthcheck.perf.AnalyticsPerformanceBenchmark.txt`：1 项，**2026-12-27 02:22:06**；该类名不以 `Test` 结尾，不在默认 Surefire 集合，需显式 `-Dtest=AnalyticsPerformanceBenchmark` 单独运行（本次 13:28:42 的 1 项即来自此）。
  2. `com.healthcheck.service.ResolverProbeTest.txt`：1 项，**2026-12-25 17:09:29**；当前 `backend/src/test` 已无对应源文件，属残留报告。
- 结论：**V21 默认全量 = 21 类/196 项**；“23/198（含 AnalyticsPerformanceBenchmark）”的写法混淆了“独立性能基准”和“陈旧报告”，应更正或加脚注。V22 后：196 + 2（通知集成新增）+ 6（DND 单测）= **204** 项；若再加独立性能 1 项 = 205；继续把旧 `ResolverProbeTest` 计入才会得到 206。**冻结前建议 `mvn clean test` 或仅按本次日志/当次报告计数，避免旧报告再次污染。**
- 前端：13:25:44 为 **44 文件/253 项**；13:20 的 `vitest results.json` 亦全部通过。V22 前端改动后需重跑（预计计数会因 `NotificationPreferencesDialog.test.ts` 修改而变化，以实跑为准）。
- 文档现状：`progress` §103 与 `test-record` §73 写 23/198；§104 与 `test-record` §74 写 21/196；`需求实现文档.md` 顶部同时存在 21/196 与 23/198；`需求分析交接文档` 写 23/198 并称“目标报告可能被覆盖为 21/196”。**同一事实在三处写法互相冲突。**

---

## 2. 需求状态分层

> 按 [需求分析交接文档](../../需求分析交接文档.md) §3 与 [01_待开发与未完成功能总表](../../待开发与未完成功能/01_待开发与未完成功能总表.md) 归纳；已提交基线不重复展开。

### 2.1 已提交（`8e9c10e`）且已实现、可演示（不要重复实现）

- 体测主闭环（批次→名单/录入→CSV 预检→DEMO/GB_2014 评分→报告→复核→发布→更正修订）、免测/补测、学生报告/历史/趋势；GB_2014 大学组规则；FR-06 既有统计分析、小样本抑制与等级带。
- 账户/会话/CSRF/三角色权限、个人中心与自助改密、账号与班级名单 CSV 导入、通知中心/公告/用户归档/教师事件通知。
- 成长与扩展既有主链路（授权、画像、计划/打卡/RPE/暂停/调整、周报、营养、食物库、模板治理、模型路由/灰度控制台、附近场所）。
- **EXAM-03** 成绩确认/公示/申诉（V18），含用户 02:57 裁决 A 的口径；**FR-07** 全局功能搜索；**FR-08** 组织进度与教师工作量（只读）；**通知偏好/DND 总开关/SSE**（V19～V21）。
- 说明：以上“已实现可演示”不等于“最终冻结验收通过”；当前只有 03:00～03:13 时点证据。

### 2.2 部分实现 / 已识别但未实现

| 项 | 当前状态 | 缺口/下一步 | 优先级与依赖 |
| --- | --- | --- | --- |
| EXAM-02 缓测/免测材料/补测报名 | 部分（文本免测 + 教师创建补测） | 材料/附件、缓测、学生报名、次数/取优规则 | P1；先校方/隐私确认 |
| EXAM-05 官方上报模板/Excel/Word | 部分（DEMO/GB 样例 CSV 与告警） | 官方字段映射、Excel/Word 报表 | P1；依赖校方模板 |
| SEC-01 生产账号安全 | 部分（仅个人中心/自助改密） | 管理员重置、找回、首次改密、MFA、限流/锁定 | P1 生产；先 D12 定位 |
| AI-02 模型治理/Token/成本/配额 | 部分（渠道/路由/灰度控制台） | 账本、Token/成本、配额、限流 | P1 生产；费用与配额确认 |
| AI-03 真实双渠道/质量/成本 | 部分（DeepSeek 402；GLM 本地 20 份） | 真实健康检查/重试/成本、当前构建真实重跑 | P1 答辩；密钥/授权 |
| AI-04/AI-05/AI-06 隐私合规 | 部分/未实现 | 筛查/心理单独同意、HIGH 冻结、自由文本最小化/TTL、隐私政策/个人权利/元数据治理 | P1 合规；需法务/产品确认 |
| FR-06 R04～R06 | 未实现 | 跨批次/多班/性别维度 | P1/P2；依赖 R08/R09 口径 |
| FR-06 R07/R10 | 部分/证据不足 | 模型质量成本；ECharts 懒加载/无障碍与 reduced-motion | P1/P2；R02 关联 |
| A17 可用性/可访问性 | 部分 | 物理打印/PDF、真实读屏、灰度目视、键盘全程、200%、跨浏览器、当前构建自动复跑 | P0 答辩证据；人工+自动 |
| OPS-01/02 生产运维 | 未完成/部分 | 部署、HTTPS/反代、备份恢复、监控告警、CI、压测、安全加固 | P1 生产 |
| 通知外部渠道（短信/微信/邮件） | 未接入（仅站内；**V22 仅增加渠道偏好字段，不发送**） | 凭据、模板、签名、联系方式、同意/退订、outbox/重试 | P1/决策；无凭据不接入 |
| 学生报告/登记表打印导出、毕业综合成绩/登记卡、后端搜索、SSO/学籍、AI-08、AI-10 | 未实现/部分 | 见总表；分别依赖模板、学制口径、身份源等 | P2 或独立需求 |

### 2.3 待决策 / 合规敏感（未取得书面确认前不改相关代码/口径）

- **未签字主表**：D1 EXAM-06 模板/教案；D2 AI-01 ext 复核；D3 AI-07 历史复算；D4 EXAM-01 封存/纠错审批；D7/AUD-06 审计与代审边界；D9 管理员教学视角；D11 论文/答辩版本；D12 演示/生产边界；AI-09 基础报告字段；FR-06 R08 小样本阈值；R09 GB_2014 正式采用。决策确认单中均为 `□` 未勾选、签字/日期空白（最近修改：12-27 02:29）。
- **其他业务/合规确认**：EXAM-02 校方流程与材料、AI-04/05/06、外部通知渠道发送（校方账号/模板/同意）、毕业综合/登记卡、RES-02 权威评估套与评估对象、FR-08 是否必须 live E2E、EXAM-03 写链是否纳入“全链 E2E”。
- **V22（时间窗 DND + 按渠道偏好）**：决策确认单 12-28 于 13:30 前后新增“**用户再次授权后**……正在按 V22 并行实现；尚未完成/验收”，并明确“IN_APP 是唯一实际投递渠道；EMAIL/SMS/WECHAT 只保存偏好、不发送；外部渠道仍不接入”。这是**本轮审计期间新出现的范围**；其授权记录、实现、测试与验收需由 lead 统一确认/收录，本报告不猜测其最终范围。**外部渠道实际发送仍属待确认/未接入。**

### 2.4 明确范围外（不要写成“未完成”）

- 教师排名、学生个人明细、FR-08 工作量 CSV/Excel 导出、教师端/学生端新增页面。
- EXAM-03 附件/图片、公开榜单/公开导出、缓测补测、毕业综合（后者另属独立需求）。
- 通知外部短信/微信/邮件（当前未接入；V22 仅偏好字段）、时间型 DND/按渠道偏好原为 P2 可选（现 V22 在实现中，范围以 lead 确认为准）、WebSocket 双向推送。
- 商业运营类（预约、检录、人脸识别、硬件采集、小程序/PWA、可穿戴、社区排行、支付、营销、家长端等）；公共成绩榜/向全校导出可识别个人成绩；SSO/学籍同步等后续 IT 事项；AI-08 真实心理/劳动数据源、AI-10 Function Calling/RAG 非当前必需。

---

## 3. 冻结前缺口

### 3.1 UI 本轮证据与文档缺口

1. **进度/测试记录完全没有 13:00 后 UI 收口记录**：`docs/progress.md` 与 `docs/test-record.md` 的最后修改时间均为 **03:14:01**，最后对应 §105/§75（03:13 的 D1/D2）。对 `overlay`、`mock-training`、`mock-popovers`、`fix-2026-12-27`、`13:0x` 的全文检索：**progress/test-record/需求实现文档均无 13:00 后记录**。13:00 的 5 个源码改动、196 次 routes 复查、76×2 mock-training、mock-popovers before、13:25 的 196 项/253 项/构建/性能均未进入正式记录。
2. **交接与入口文档过期**：`docs/需求分析交接文档.md`（03:27）写“生成本文件前仅有未跟踪 `frontend/pnpm-lock.yaml`”；`README`/`需求实现文档`/`待开发 README` 只加了 03:27 链接，未反映 13:00 后 500+ 项脏状态、UI 证据与 V22；`01`/`06` 仍写 V21 前“EXAM-03/FR-07/FR-08 未提交”“`res02-live` 未跟踪/未入库”（实际自 `af4d99a` 已跟踪 5 文件）。
3. **overlay 证据索引不完整**：
   - `overlays/README.md`（13:04）覆盖 routes 180+16、actions、supplement，但**未索引** 13:07～13:12 的 mock-training（有独立 README，未被引用）与 13:14～13:15 的 mock-popovers（**无 README、无 after**）；mock-popovers 的 `analysis.json`/`metrics.json` 已显示 select/popper/长文本越界或裁剪问题，当前不能视为已修复。
   - 父级 `fix-2026-12-27/README.md`（12-27 23:12）仍写“复测 180 项”“Vitest 35 文件 162 项”，与 overlays 的 196 次/44 文件 253 项不一致；需更新或明确标注为历史轮次。
4. **源码/截图时序错位**：routes 196 张采集于 13:02:48～13:04:04，早于 13:10:23 `TeacherBatch.vue` 与 13:11:22 `StudentGrowthPlan.vue` 修改；mock-training 覆盖了这两处（13:07～13:11），但严格说“routes 复查”不包含最后两处源码。README 已声明“两阶段间工作区版本变化，截图中的其他差异不能全部归因于本次修复”；冻结证据应明确每套截图对应的源码时点/构建，或补一次最终全量复跑。
5. **证据形态限制**：mock-training 用浏览器拦截 `/api/`、模拟身份/计划/审批/通知，只放行同源静态 GET、阻止非 GET，未真实登录/提交；routes 使用真实演示账号但免测弹窗“只打开未提交”。因此只能写“UI 专项/只读巡检”，不能写成真实业务提交/持久化/全链路 E2E。
6. **构建与运行态不一致**：overlays/mock-training README 的构建输出在 `.tmp-build/*`；final-freeze 13:26:18 的 build 输出到被忽略的 `frontend/dist`；证据截图来自 Vite dev（5173）；当前 18080 仍为 03:03:40 的 V21 JAR，而 5173 已含 V22 前端源码——**当前运行态不是单一可验收版本**。V22 完成后需重建/重启并在统一构建上取证。
7. **并行新证据未归档完整**：13:24 的 `.runtime/audit_notification_preferences_dialog.mjs` 与 `.runtime/notification-preferences-{390,768}.png` 未进入 `docs/evidence/`；`a17-current-20261228`、`a17-automation-20261228`、`exam03-v21-20261228`、`final-freeze-20261228/screenshots/*` 仍在增长；`ui-polish-check.mjs` 仍未产出结论文档（截至 13:32）。
8. **`.log` 被忽略**：`.gitignore` 第 11 行 `*.log`；`docs/evidence/final-freeze-20261228/*.log`、`a17` 日志不会自动入库，提交证据时需 `git add -f` 或加 `.gitignore` 例外，否则“证据已产出”但仓库里没有。
9. **V22 的前端/接口/文档未收口**：`api.md`、`progress`、`test-record`、交接文档尚无 V22 记录；`NotificationPreferencesDialog.vue`/`AppLayout.vue`/测试 13:29 后修改尚未经 13:25/13:26 的前端验证覆盖。

### 3.2 测试计数不一致（汇总）

- 默认全量：**196（V21，21 类）**；23/198 含独立 perf 1 + 陈旧 `ResolverProbeTest` 1；V22 后应为 **204（22 类）** 待正式日志确认。
- 文档中 21/196、23/198、44/253、196、198 多处并存；`progress` §103/§104、`test-record` §73/§74、`需求实现文档` 顶部、`需求分析交接文档`、`待开发 README` 需一次性统一，并在冻结时点标注“默认全量/独立性能/陈旧报告排除”。
- 前端 44/253 在 V22 前成立；V22 改动了 `NotificationPreferencesDialog.test.ts` 等，需重跑后更新。
- 性能数字：V21 当前 475.92 ms；历史 469.0/398.5/329.9 ms 不得作当前；V22 需重跑；本次 13:25:56～13:28:42 运行期间 13:26:34 有并行 Vitest，如作为“无并行负载”证据需注明或空闲窗口复测。

### 3.3 未提交 / 未冻结与工作区仍在变化

- 工作区从 13:24 的 216 项（折叠）增长到 13:32 的 **562 项（展开文件）**；13:28:43 后源码/迁移从 5 个前端文件扩大到 V22 通知后端/前端/迁移；`final-freeze` 的 13:25～13:28 证据是 **V21/UI 收口基线**，不是当前工作区最终结果（`backend-regression.md` §1 已明确自述，§2 标 V22 待补）。
- 13:00 UI 证据中 **157 张已跟踪 PNG 被覆盖重写**（routes 153 + 根 4），同时 `before/` 保留旧图；若最终提交，必须说明“旧证据被新版本截图替换”与各批次对应版本，避免历史不可追溯或误认为同一次运行。
- `frontend/pnpm-lock.yaml` 来源未确认（01:59 生成；项目使用 npm 的 `package-lock.json`，`package.json` 无 `packageManager`）；建议**不纳入本次提交**，保留本地/ignore，删除前需确认归属（不得由本次只读审计处理）。
- 当前无提交授权、无冻结提交；`8e9c10e` 不含 13:00 后任何改动。

### 3.4 人工证据、真实外部依赖与性能

- **RES-01**：35 例（C01～C32 + S01～S03）材料/分发 v2 已备，人工核算 0、签核 0；核算人 A/B、复核人未定。不能用程序自算或 AI 代填。
- **RES-02**：基线套缺 20 份真实 MODEL；`res02-live/` 有 20 份 `glm-5.3-flash` 本地输出（`coordinator.json` 20/20 COMPLETED；5 个文件已跟踪，不再是“未跟踪”），但人工双评 0、权威套未定、评估对象需导师确认；DeepSeek 仍 402/未配置。不能把本地 20 份写成权威验收。
- **A17**：02:48 自动项 136 PASS/18 MANUAL/5 UNVERIFIED，基线为旧时点；当前自动项在跑；物理打印/原生 PDF、真实屏幕阅读器、灰度目视、键盘全程、200%、Firefox/Safari/真实手机均未闭环；学生打印按钮 `.no-print`、R02 ECharts `AriaComponent`/decal 为已知 GAP。
- **真实模型/高德**：当前 V21/当前工作区未重新完成真实模型/高德全链路验收；高德仅 12-26 历史；测试禁止/未授权调用真实模型/高德。
- **性能**：见 1.4 与 3.2；V21 475.92 ms 需注明环境与并行负载；V22 变更后须重跑；性能基准不进入默认 `mvn test`，也不应混入 196/204 计数。
- **最终论文/答辩材料**：W5 图形、图 3-1、时点图注、D11 版本、最终论文/答辩稿未闭环；不覆盖开题原稿。

### 3.5 决策门控与冻结范围

- 决策确认单（12-27）仍全部空白未签；未发现新的导师/校方签字记录。
- **V22 是 13:28:43 后新进入工作区的范围**：决策单 12-28 已记录“用户再次授权”，但 `progress`/`test-record`/交接文档/`api.md` 未收录，前端/后端/性能/回归未验证，测试计数变化（196→204）尚未统一。**V22 是否纳入本次冻结、是否先完成再冻结，必须由 lead 明确**；在不删除、不重置的前提下，不能把“V21 基线证据”直接当作含 V22 的最终冻结证据。
- **mock-popovers**（仅 before、发现越界/裁剪）是否纳入本轮修复与冻结范围，需负责人确认；若不纳入，应明确为后续项并在 README 标注，不得写成已修复。
- **FR-08 live E2E / EXAM-03 写链是否作为“全链 E2E”验收前提**：属答辩口径/范围确认，需用户或导师确认，不由 AI 默认加做或默认省略。
- **真实模型/高德、最终提交/推送**：需用户明确授权与凭据/费用/隐私条件；提交后不可回退，须书面确认。

---

## 4. 现在即可安全执行的下一步（不依赖新决策）

> 以下动作均不改变业务口径、不实现决策项、不调用真实模型/高德、不清理开发库；**先等并行会话收口再执行，且全程串行**。

| # | 优先级 | 动作 | 可自动化 | 建议验证/命令 | 预计影响/产出 |
| --- | --- | --- | --- | --- | --- |
| N1 | P0 | **等待并行会话收口并确认静默**：V22 验证、A17/UI polish、EXAM-03 当前构建验证、task-26/27/29 及本批 task-1/2/3 全部结束；确认无 Maven/Surefire/Vitest/Playwright/构建进程，源码/证据≥2～3 分钟无写入 | 否（协调） | `Get-CimInstance Win32_Process -Filter "Name='java.exe' OR Name='node.exe'"` 过滤 `surefire|mvn|vitest|playwright|fullchain|a17|ui-polish`；`netstat -ano \| Select-String ':18080\|:5173\|:3307'`；记录 `git status --porcelain=v1 -uall`、HEAD、时间 | 形成唯一、可复现的冻结快照；避免 V21/V22 结果混用 |
| N2 | P0 | **确认冻结范围与分工（负责人/lead，非业务决策）**：V22 是否纳入、mock-popovers 去留、A17/EXAM-03 当前构建验证是否作为冻结前提、`pnpm-lock` 处置、是否保留 final-freeze 外部审计与 final-check 报告 | 否（人） | 产出简短的“冻结范围/提交分组”决定；不删除任何未跟踪证据 | 防止“看似冻结、实际漏 V22/脏文件”；为 N3/N4 定界 |
| N3 | P0 | **在最终源码上串行重跑并归档**（不混批次）：后端默认全量（V22 预计 22/204；`mvn clean test` 或只按本次日志计数，避免旧 surefire）；独立性能（V22 重跑，空闲窗口）；前端 typecheck/Vitest/build（V22 新测试，输出临时目录）；UI overlay（若纳入：routes + mock-training 最终版）；A17 自动项；按需当前构建 D1/D2、`full_chain_audit`、`browser_flow`、通知偏好/SSE、EXAM-03 lifecycle | 是（需服务/时间，串行） | 后端：`cd backend; .\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test`；性能：追加 `-Dtest=AnalyticsPerformanceBenchmark -Dperf.report=...` 单独跑；前端用 DSH Node 直调 `vue-tsc`/`vitest`/`vite build --outDir .tmp-build/...`；E2E 按既有脚本与隔离库/端口约定；**不要并行** | 当前构建的唯一一套数字与日志（21/196→22/204、44/253、p95、D1/D2、A17）；替换过时证据 |
| N4 | P0 | **补写正式记录与文档（纯文档）**：`progress` 新章节（§106+）、`test-record` 新章节（§76+）；更新 overlays README（索引 mock-training、标注 mock-popovers 状态、构建/时点/限制）、父 README 的 180/35-162 历史标注；更新 `需求分析交接文档` 工作区基线（不再“仅 pnpm-lock”）、`README`、`需求实现文档`、`待开发 README`、`01`/`06`（`res02-live` 已跟踪）；统一数字与 V21/V22 区分；补 `.log` 入库说明与 `pnpm-lock` 处置 | 是（文档） | 逐项对照本报告 §1.4/§1.5/§3；用 grep 确认 23/198、only pnpm-lock、未跟踪等旧表述已加脚注/更新 | 消除“未记录/数字冲突/交接过期”三项冻结缺口 |
| N5 | P0 | **提交前审查与分组（不自动提交）**：审 `git status -uall` 与 diff；把 13:00 UI 源码、V22 源码+迁移、overlay 证据、A17/EXAM-03 新证据、文档、审计报告分组；排除 `pnpm-lock.yaml`、`_probe*.mjs`/临时日志（或按需保留）；证据 `.log` 用 `git add -f` 或 `.gitignore` 例外；核对每条证据对应构建/时点；**取得用户/lead 明确提交授权后再 commit/push** | 部分（审查可脚本化，提交需授权） | `git -c core.quotepath=false status --porcelain=v1 -uall`；`git diff --stat`；`git add <明确路径>` / `git add -f <证据日志>`；不含 `-A` 式盲加；记录 commit 后状态 | 形成可追溯冻结提交；避免秘密/临时产物/双锁文件入库 |
| N6 | P1 | **A17 自动项收口**：运行 `a17-current-20261228/scripts/a17_accessibility.mjs`（先确认不与其他测试并行）并归档；把 18 MANUAL/5 UNVERIFIED 与物理打印/读屏/跨浏览器/灰度明确标为人工未做 | 部分（自动项） | 先检查脚本头部依赖/隔离约定；结果与旧 `a17/results.json` 对照；不覆盖旧证据 | 当前构建 A17 自动项证据；人工项边界清晰 |
| N7 | P1 | **清晰环境下的性能复测**（若冻结需要“无并行负载”p95，或 V22 纳入）：空闲窗口重跑基准，记录环境、并行状态、p95、样本数；V22 后必须重测 | 是 | 同 N3 性能命令；运行前确认无 Maven/Vitest/Playwright；记录机器负载 | 可引用的当前 p95（替换 475.9 的负载注记/覆盖 V22） |
| N8 | P1 | **人工/授权项推进（AI 仅协调，不代填）**：RES-01 发放/回收/签核，RES-02 权威套/评阅人/盲评，A17 人工项，真实模型/高德授权与凭据，决策单签字，W5/最终论文 | 否（人） | 交接 `res01-res02-handoff.md`、`res-distribution-v2`、`a17/README.md`、决策确认单；AI 只核对空白区/整理清单 | 真实人工/授权证据；未完成前保持“未验收”表述 |
| N9 | P2 | **可选、非冻结必须的代码改进**：A17 已知 GAP（学生打印按钮 `.no-print`、R02 `AriaComponent`/decal）、R10 懒加载；mock-popovers 若确认纳入则修 select/popper 越界并补 after | 是（开发） | 需另立小任务包并重开验证/证据；不混入当前冻结窗口 | 仅当答辩/范围确认需要；否则列为后续 |
| N10 | P2 | **临时产物清理/归档**：`.tmp-build`、`.runtime` 临时探针、final-freeze 的 `_probe*.mjs`/临时日志，确认归属后再归档/保留；**不做破坏性 clean** | 部分 | 先 `git status -uall` 与目录清单核对；删除前确认归属；`*.log`/`.runtime`/`.tmp-build` 已忽略 | 工作区整洁；不丢失证据 |

### 4.2 不可由 AI 代办或需书面确认

- **书面决策**：D1～D4、D7、D9、D11、D12、AI-09、R08/R09；EXAM-02 流程；AI-04/05/06；外部渠道实际发送；毕业综合/登记卡；RES-02 权威套/评估对象；FR-08 是否 live E2E、EXAM-03 写链是否算“全链 E2E”；**V22 是否纳入本次冻结**（虽有 13:30 决策单“用户再次授权”记录，仍需 lead 确认范围与验收收录）。
- **人工签核/评审**：RES-01 35 例双人独立核算与签核（核算人、复核人、日期、盲号映射）；RES-02 双评（两名评阅者、盲评、分歧处理、签字原件）；A17 物理打印/原生 PDF、真实屏幕阅读器、灰度截图的真人目视、Firefox/Safari/真实手机、200% 人工核对；18 项 MANUAL 签核。
- **外部资源/授权**：真实模型（DeepSeek/GLM 等）密钥、费用、隐私与数据授权；真实高德 Key 与配额/费用；真实学生数据（当前只用虚构数据）。
- **提交/冻结授权**：用户/lead 明确同意提交范围与 commit/push；提交前不可自行“清干净”或删除未跟踪证据。
- **范围/归属确认**：`frontend/pnpm-lock.yaml` 是否保留、mock-popovers 是否纳入、`docs/evidence/final-freeze-20261228` 与 `final-check-20261228` 是否入库、`baseline-current`/A17/EXAM-03 新证据的归属与提交分组。
- **论文/答辩口径**：D11 版本、W5 图形与图注、开题原稿保留与新版另存；不得把未完成项写成已完成。

---

## 5. 建议的下一次冻结/提交前验证顺序与明确不做的事

### 5.1 顺序（每步串行；每步完成即记录时间/命令/退出码/数字/证据路径）

0. **冻结窗口确认**：等 V22、A17、UI polish、EXAM-03、外部审计与 task-26/27/29 及本批 task-1/2/3 全部结束；确认无活动测试/构建、源码与证据静默；重新记录 `git status --porcelain=v1 -uall`、HEAD、时间戳；确认 V22/mock-popovers/`pnpm-lock` 范围。
1. **范围与分组定稿**：按 N2/N5 明确“提交什么、不提交什么”；不复用旧时点数字。
2. **源码最终校验（V22 纳入时）**：后端 `clean test` 或按本次日志计数（目标 22/204，排除独立 perf 与陈旧报告）；性能单独跑（空闲窗口）；前端 typecheck/Vitest/build（V22 新测试）；UI overlay 最终版（routes + mock-training；mock-popovers 视范围）；A17 自动项；EXAM-03 lifecycle/通知偏好/SSE 视范围。
3. **当前构建 E2E 回归**：D1/D2（61/61 目标）、`full_chain_audit`、`browser_flow`（新库+seed）、按需通知/EXAM-03 脚本；隔离库/端口，避免与开发库和并行测试冲突；记录版本/构建（JAR 构建时间、前端构建目录、Vite dev 或 preview）。
4. **文档同步**：progress §106+、test-record §76+、overlays/parent README、交接/需求实现/待开发 README/01/06、`api.md`（V22 若纳入）；统一数字（21/196→22/204、44/253、p95、D1/D2）与 V21/V22 时点；标注 `*.log` 入库方式。
5. **人工/授权项状态确认**：RES/A17 人工、真实模型/高德、决策签字；未完成项继续明确写“未完成/未验证”，不带入“已通过”。
6. **提交前审查与提交（仅授权后）**：`git status -uall`/diff 全量审阅；确认无秘密/临时/`pnpm-lock` 误入；证据 `.log` 已 `-f`/例外；分组提交；记录 commit hash；更新最终交接/冻结索引（commit 后的状态另记）。
7. **冻结后**：以该 commit 为基线；任何后续改动标记为 post-freeze；H-02/RES/旧审计/开题原稿保留。

### 5.2 明确不做

- 不执行 `git reset/checkout/stash/clean/commit/push`（提交须用户/lead 明确授权）；不删除 `pnpm-lock`、mock-popovers、未跟踪证据或旧截图；不用“清理工作区”换取表面干净。
- 不把 03:13 的 D1/D2 61/61、V17 的 `full_chain_audit` 19/19、02:04 旧品牌 `browser_flow`、02:48 的 A17、469/398/329 的性能值、01:43 的 GLM 输出写成“当前冻结/当前构建已验收”。
- 不把 `mock-training`（拦截 `/api/` 的 mock 专项）或 overlay 只读巡检写成真实业务提交/持久化/全链路 E2E；不把 mock-popovers 的 before 写成已修复。
- 不混用 21/196、23/198（含陈旧报告）、22/204、44/253、205/206 等数字；不把独立性能基准计入默认全量。
- 不在 V22 未收口时宣布“最终冻结”；不把 V21 基线证据当 V22 证据；不在 5173 前端含 V22、18080 仍是 V21 的错位运行态上做最终验收。
- 不实现 D1～D4、D9、D11、D12、R08/R09、AI-04/05/06、EXAM-02、外部渠道发送、毕业综合等未签字/合规敏感项；不猜决策项；不修改开题材料/隐私文件。
- 不调用真实外部模型/高德、不使用真实学生数据（除非用户明确授权并提供密钥/费用/隐私条件）；不代填 RES-01/RES-02/A17/决策确认单。
- 不并行运行 Maven/Vitest/Playwright/构建；不清理开发库 `health_check`、不在开发库跑测试；E2E 使用隔离端口/库并遵循脚本清理约定。
- 不修改已提交的 before/旧证据；不覆盖并行会话的 `dist`/临时构建；不把 `frontend/dist` 或 `.runtime`/`.tmp-build` 当证据；不在未确认归属前清理 final-freeze 的 `_probe*` 或临时日志。
- 不把本报告或外部 `final-freeze` 审计当作人工验收/冻结提交本身；最终以冻结时点重新核对与用户/lead 的书面确认为准。

---

## 6. 审计边界与参考

- 本报告为只读产物，未运行任何命令性测试/构建/E2E；1.4 的测试数字来自读取 `final-freeze-20261228`、`baseline-current-20261228`、`.runtime` 与 `backend/target/surefire-reports` 的既有产物，并对 overlay JSON/截图清单做了独立计数核对。
- 同时段并行产出：`docs/evidence/final-freeze-20261228/`（`backend-regression.md`、`freeze-audit.md`、`evidence-gap-matrix.md` 等，外部会话，未由本审计修改）、`docs/evidence/a17-current-20261228/`、`docs/evidence/a17-automation-20261228/`、`docs/evidence/exam03-v21-20261228/`、`docs/evidence/baseline-current-20261228/`；本批 task-1/2 的 `backend-baseline.md`、`frontend-ui-audit.md` 在本报告写入时尚未产出/未纳入。
- 截至写入时点（2026-12-28 13:33 左右）：V22 的全量/性能/前端/回归结果、A17 当前自动项、UI polish 结论、EXAM-03 当前构建验证、`progress`/`test-record` 更新均**尚未收口**；引用时请以各自最终产物与冻结时点的 `git status` 为准。
- 主要参考：`docs/需求分析交接文档.md`；`docs/待开发与未完成功能/06_非代码待办与论文证据.md`；`docs/evidence/final-freeze-20261228/{backend-full.log,backend-perf.log,analytics-perf-5000.json,backend-regression.md,logs/}`；`docs/evidence/baseline-current-20261228/`；`docs/evidence/ui-audit/fix-2026-12-27/{README.md,overlays/README.md,overlays/mock-training/README.md,overlays/mock-popovers/before/}`；`docs/evidence/res01-res02-handoff.md`；`docs/evidence/a17/README.md`；`docs/决策确认单_2026-12-28_通知渠道与实时推送.md`；`docs/通知渠道适配与实时推送边界_2026-12-28.md`。
