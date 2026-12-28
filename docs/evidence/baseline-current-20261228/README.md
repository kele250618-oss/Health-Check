# 当前工作区基线验证（HEAD `d5b2387`，2026-12-28）

> 工作目录：`C:\Users\ASUS\Desktop\Health Check`  
> 收尾快照：2026-12-28 13:55:13（Asia/Shanghai）  
> 性质：只读验证；未改业务代码、迁移、测试，未提交/推送；测试目录外只新增本证据目录。

## 0. 结论

1. **本轮没有得到“最终冻结”的单一基线。** 验证期间有另一个并行会话持续实现通知 DND 时间窗（V22）并修改前端组件/主题/样式，反复运行 Maven、Vitest、vue-tsc 和 Vite build；工作区在 13:28～13:59 仍在变化。
2. **实际完成的测试命令与结果（按批次分开，不混写）：**
   - 后端全量批次 A：**21 个测试类 / 196 项，0 失败 / 0 错误 / 0 跳过**，退出码 0；但运行期间存在外部并行 Maven/Vitest，**受污染，不能作最终基线**。
   - 后端全量批次 B：**22 个测试类 / 204 项，0 失败 / 0 错误 / 0 跳过**，退出码 0；在约 2 分钟无外部测试/构建的窗口后执行，监视样本中只有本会话 Maven/Surefire；已包含外部会话新增的 V22、`NotificationDndWindowTest`（6 项）和 `NotificationImportExportIntegrationTest` 增项（15→17 项）。
   - 前端批次 C：`vue-tsc` 退出码 0；Vitest **45 文件 / 265 项通过**；Vite build 成功（2437 modules，9.06 s），输出到 `frontend/.tmp-build/baseline-current-20261228`，未覆盖 `dist`。
   - 性能基准批次 D：单独运行 `AnalyticsPerformanceBenchmark`，**1 类 / 1 项通过**；最差 p95 **489.513 ms**，目标 1000 ms，满足目标。
3. 后端代码/测试文件在 13:30:03 之后未再变化，因此批次 B、D 对应 13:55 的后端工作区状态；**前端在 13:50:57 之后仍被外部会话修改**（AppLogo、EChart、chart.ts、main.css、useTheme.test.ts 等），批次 C 是 **13:50 的前端快照，不代表 13:55 的最终前端状态**。若需要最终冻结基线，应在外部会话停止、源码和测试/构建进程都静默后再重跑。
4. 文档中的 **23 类 / 198 项（含 benchmark）** 在本轮没有复现；**21 类 / 196 项**只出现在受污染的批次 A。不得把 §103 的 23/198、§104 的 21/196、本报告批次 B 的 22/204 或前端旧 44/253 混写为一次结果。

## 1. 环境与执行方式

| 项 | 实际值 |
| --- | --- |
| 操作系统 | Microsoft Windows 11 家庭版 10.0.26300 |
| `JAVA_HOME` | `D:\文件\Java\jdk-17.0.17`（JDK 17.0.17） |
| PATH 上的 `java` | 25.0.2；**未用于本次 Maven 进程**（Maven/Surefire 命令行实际是 JDK 17） |
| Maven Wrapper | 3.9.9 |
| DSH Node | `C:\Users\ASUS\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe`，v24.21.0 |
| MySQL | 8.0.45，`127.0.0.1:3307` |
| 测试库 | `health_check_test`，`TEST_DB_URL` 来自 `.env`（3307）；测试 profile 使用 `src/test/resources/application-test.yml` |
| 测试 profile | `app.model.external-enabled: false`；测试套件按本地 mock/模板运行 |
| 约束 | 未执行真实外部模型/高德、未使用真实学生数据；未执行 git commit/push/reset/checkout/stash/clean；未清理开发库 `health_check` |

`application-test.yml` 的默认 URL 是 3306，因此执行前把 `.env` 中的 `TEST_DB_URL/TEST_DB_USER/TEST_DB_PASSWORD/DB_USER/DB_PASSWORD` 载入当前 PowerShell 进程（不把密码写入日志），实际连接由日志确认为 `jdbc:mysql://127.0.0.1:3307/health_check_test`。

### 实际命令

```powershell
# 1) 后端全量（批次 A 与 B 使用同一命令；B 是安静窗口后的第二次全量）
cd backend
.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test

# 2) 性能基准（单独运行；仅额外指定报告输出到本证据目录）
.\mvnw.cmd -B "-Dtest=AnalyticsPerformanceBenchmark" `
  "-DargLine=-Djdk.attach.allowAttachSelf=true" `
  "-Dperf.report=../docs/evidence/baseline-current-20261228/analytics-perf-5000.json" test

# 3) 前端（使用 DSH Node，串行）
cd frontend
$node = 'C:\Users\ASUS\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
& $node node_modules\vue-tsc\bin\vue-tsc.js --noEmit
& $node node_modules\vitest\vitest.mjs run
& $node node_modules\vite\bin\vite.js build --outDir .tmp-build\baseline-current-20261228 --emptyOutDir
```

本会话的测试/构建命令串行执行；另运行了一个只读并发监视脚本（每 15 秒采样 Java/Node 测试/构建进程和 `test_conns`），它不执行测试/构建、不改源码/数据库，日志见 `clean-run-monitor.log`。采样粒度限制：15 秒间隔不能证明采样点之间绝对没有瞬时外部进程；结论以样本和日志中的失败/并发证据为准。

## 2. 后端全量

### 2.1 批次 A：13:29:03～13:30:53（受污染，不作最终基线）

- 命令：`.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test`
- 起止：2026-12-28T13:29:03.403+08:00 ～ 13:30:53.784+08:00；Maven 耗时 110.37 s；退出码 0。
- 结果：**21 个测试类 / 196 项；0 失败 / 0 错误 / 0 跳过**。
- 是否包含 `AnalyticsPerformanceBenchmark`：**否**。默认 Surefire 只匹配 `*Test*` 类；该基准类名不以 `Test` 结尾，源码 Javadoc 也明确“不进入默认 Surefire 测试集”。
- 日志证据：[backend-full-test-polluted.log](backend-full-test-polluted.log)、[backend-full-test-polluted-summary.txt](backend-full-test-polluted-summary.txt)、[backend-full-test-polluted.meta.txt](backend-full-test-polluted.meta.txt)。
- 污染事实：
  - 13:28:43 外部会话创建未跟踪迁移 `V22__notification_preferences_dnd_and_channels.sql`；本轮执行日志显示测试库从 V21 迁移到 **V22**。
  - 13:29:31 外部会话创建 `NotificationDndWindowTest.java`（6 个 `@Test`），本批次运行结果中**没有**该类。
  - 13:29:56 出现外部 `vitest.mjs run`（PID 16620）；13:30:27 出现外部 Maven `-Dtest=NotificationImportExportIntegrationTest`（PID 33708）；13:30:33 出现外部定向 Vitest（PID 10324）。这些与本批次后半段重叠。
  - 本批次无 `NoClassDefFound`、无断言失败，因此没有按失败重试规则重试；它被保留为受污染中间结果，之后在安静窗口另外执行了批次 B。

### 2.2 批次 B：13:49:13～13:50:03（安静测试窗口后的全量）

- 命令同批次 A；`start=13:49:13.357+08:00`，`end=13:50:03.624+08:00`，Maven 耗时 50.27 s，退出码 0。
- 结果：**22 个测试类 / 204 项；0 失败 / 0 错误 / 0 跳过**。
- 是否包含 `AnalyticsPerformanceBenchmark`：**否**（仍需单独运行，见第 4 节）。
- 日志证据：[backend-full-test-clean.log](backend-full-test-clean.log)、[backend-full-test-clean-summary.txt](backend-full-test-clean-summary.txt)、[backend-full-test-clean.meta.txt](backend-full-test-clean.meta.txt)。
- 与批次 A 的差异：`NotificationImportExportIntegrationTest` 从 15 项变为 **17 项**；新增 `NotificationDndWindowTest` **6 项**；其余 20 个类合计 181 项不变。22 个类的逐类结果见干净批次摘要。
- 测试库证据：日志确认 `Database: jdbc:mysql://127.0.0.1:3307/health_check_test`、`Successfully cleaned schema health_check_test`，最终 `Successfully applied 22 migrations ... now at version v22`；未出现对 `health_check` 开发库的 Flyway clean/migrate。
- 并发/源码边界：
  - 13:46:46～13:48:49 的静默窗口检查确认无 Maven/Surefire/Vitest/vue-tsc/Vite build，之后才启动本批次；`clean-run-monitor.log` 在本批次样本中只出现本会话 Maven/Surefire，`test_conns` 为 0→3→5→7（本会话连接），未观察到外部测试/构建。
  - **backend 源码/测试文件**自 13:30:03 后未变化；但 **frontend** 的 `App.vue`、`main.ts` 在 13:49:46/48 被外部会话修改（发生在本批次期间），因此这不是整个工作区的冻结快照。后端测试不受 frontend 源码影响。

### 2.3 对文档数字的核对

| 来源/批次 | 测试类数 | 测试项数 | 含 `AnalyticsPerformanceBenchmark` | 说明 |
| --- | ---: | ---: | --- | --- |
| `docs/progress.md` §103（FR-08 记录） | 23 | 198 | 声称包含 | 本轮未复现 |
| `docs/progress.md` §104（通知偏好记录） | 21 | 196 | 未说明 | 与 HEAD 默认类清单、批次 A 的类/项数一致 |
| 本轮批次 A（13:29，受污染） | 21 | 196 | 否 | 已含 V22 迁移，但未包含 13:29:31 新增的 DND 测试 |
| 本轮批次 B（13:49，后端代码稳定） | 22 | 204 | 否 | 含 V22、DND 6 项、通知导入导出 17 项 |
| 本轮单独的基准（13:51） | 1 | 1 | 是（就是该类） | 通过；见第 4 节 |

- 当前 HEAD `d5b2387` 的测试源里，默认 Surefire 匹配的类是 **21 个**，另有 `AnalyticsPerformanceBenchmark` 1 个类（共 22 个含 `@Test` 的类）。按该清单，默认全量应为 21/196；若把基准单独计入，则为 22 类/197 项（基于本轮 21/196 的类/项数加 1/1）。**文档 §103 的 23 类/198 项与 HEAD 清单、批次 A、批次 B 都不吻合**。
- 批次 B 的 22/204 是“当前已包含外部 V22/DND 增量”的默认全量；如果再计入单独的基准 1/1，就是 **23 类/205 项**，也不是文档的 23/198。
- 测试类/项数仍在变化：工作区在 13:55 仍为 V22 + DND，且 `docs/progress.md`、`docs/test-record.md` 被外部会话持续更新。最终冻结前必须以一次稳定运行重新统一文档数字，不能引用旧时点。
- 证据：[test-inventory.txt](test-inventory.txt)、[test-inventory-final.txt](test-inventory-final.txt)、各批次摘要与原始日志。

## 3. 前端

- 命令与起止：
  - `vue-tsc --noEmit`：13:50:25.108～13:50:32.097，退出码 0，6.99 s；日志为空（成功）。
  - `vitest.mjs run`：13:50:32.106～13:50:46.797，退出码 0，14.69 s；Vitest 自报 **45 个文件 / 265 项通过（45 passed / 265 passed）**，0 失败、0 跳过。
  - `vite build --outDir .tmp-build\baseline-current-20261228 --emptyOutDir`：13:50:46.797～13:50:56.831，退出码 0，10.03 s；**2437 modules**，`✓ built in 9.06s`。
- 日志：[frontend-vue-tsc.log](frontend-vue-tsc.log)（空）、[frontend-vitest.log](frontend-vitest.log)、[frontend-vite-build.log](frontend-vite-build.log)、[frontend-commands.meta.txt](frontend-commands.meta.txt)、[frontend-summary.txt](frontend-summary.txt)。
- 构建输出使用临时目录 `frontend/.tmp-build/baseline-current-20261228`；检查时 `frontend/dist/index.html` 的 mtime 仍为 **13:45:09**，未被本批次构建改动。临时产物保留，未删除。
- 源码快照边界：
  - 外部会话在 13:49:46/48 修改了 `frontend/src/main.ts`、`frontend/src/App.vue`，发生在后端批次 B 运行期间、本前端批次开始之前。
  - 本前端批次运行的 13:50:25～13:50:56 内，frontend 源码无修改；下一次修改是 `frontend/src/styles/main.css` 的 **13:50:57**，已在本批次结束后。
  - 之后外部会话继续修改 `AppLogo.vue`、`EChart.vue`、`chart.ts`、`main.css`、`AppLayout.vue`、`StudentExtReport.vue`、`AdminGrowthFoodLibrary.vue`、`VenueImage.vue`，并新增 `useTheme.ts`/`useTheme.test.ts` 等（最晚到 13:54:38）。**所以本批次是 13:50 的前端快照，13:55 的当前工作区前端 spec 文件已变为 46 个；本批次 45 文件/265 项不覆盖之后新增的 `useTheme.test.ts` 等。**
- 文档的“44 文件 / 253 项”：HEAD 有 44 个 frontend spec 文件；本批次实测 45 文件/265 项，13:55 工作区为 46 个 spec 文件。**253 项没有在本轮验证，不能把 44/253 当作当前数。**

## 4. 性能基准（单独运行）

- 未包含在批次 A/B 的默认 Surefire 中；按要求单独运行：
  `.\mvnw.cmd -B "-Dtest=AnalyticsPerformanceBenchmark" "-DargLine=-Djdk.attach.allowAttachSelf=true" "-Dperf.report=../docs/evidence/baseline-current-20261228/analytics-perf-5000.json" test`
- 起止：13:51:36.226～13:53:45.751，129.52 s；退出码 0；**1 个测试类 / 1 项通过，0 失败 / 0 错误 / 0 跳过**。
- 报告：[analytics-perf-5000.json](analytics-perf-5000.json)（生成时间 13:52:51.737）；摘要：[analytics-perf-5000-summary.txt](analytics-perf-5000-summary.txt)；日志：[backend-perf-benchmark.log](backend-perf-benchmark.log)、[backend-perf-benchmark.meta.txt](backend-perf-benchmark.meta.txt)。
- 环境来自报告：Java 17.0.17、MySQL 8.0.45、数据库 `health_check_test`；夹具 5,000 名学生、81 个班、162 个批次、10,000 条当前发布成绩、20,000 条 results、10,000 条 reports、10,000 条 AI 审计、400 条 PENDING 免测；seed 61,928 ms。
- 方法：warmup=3，measured iterations=30，query iterations=10；最差 p95 **489.513 ms**，目标 1000 ms，`met=true`。

| 场景 | p50 (ms) | p95 (ms) | max (ms) | payload (B) |
| --- | ---: | ---: | ---: | ---: |
| admin-overview:GB:CLASS | 323.272 | 384.246 | 401.987 | 44901 |
| admin-overview:GB:GRADE | 313.377 | 401.962 | 532.856 | 10240 |
| admin-overview:GB:MAJOR | 291.000 | 489.513 | 579.618 | 10336 |
| admin-overview:DEMO:CLASS | 206.165 | 293.360 | 301.851 | 32885 |
| admin-overview:GB:CLASS:class81 | 126.848 | 160.252 | 163.676 | 8984 |
| teacher-batch:GB:large-class(1000) | 66.390 | 104.478 | 112.524 | 3313 |
| teacher-batch:DEMO:regular-class(50) | 8.340 | 10.796 | 13.169 | 1976 |

- 并发：13:51:36～13:53:45 的监视样本中只出现本会话 Maven/Surefire，`test_conns` 为 3（本会话连接），未观察到外部 Maven/Vitest/Vite build；但同一时段 frontend 源码被外部会话修改（13:51:07～13:53:41，backend 源码未变，基准只依赖后端与测试库）。
- 该次基准在 `health_check_test` 上 clean+migrate 并留下 5,000 名合成学生的基准夹具；没有清理开发库。外部会话在 13:25:56～13:28:42 另跑过一次基准并写入 `docs/evidence/final-freeze-20261228/`，**本报告没有采用其数值**。

## 5. 并发、环境与工作区变化

### 5.1 时间线（本会话观察）

- 13:24:32 外部 Maven 全量（PID 18336）启动；本会话按“等待、不杀进程”等其于 13:25:32 结束。
- 13:25 观察到外部 Vitest 全量（PID 22540）；13:25:54～13:25:59 外部 `vue-tsc`（PID 51516）；13:25:59～13:26:18 外部 Vite build（PID 42008）。
- 13:25:56～13:28:42 外部 `AnalyticsPerformanceBenchmark`（Maven PID 12912）写入 `docs/evidence/final-freeze-20261228/analytics-perf-5000.json`；本报告不采用。
- 13:28:43 外部 V22 迁移创建；13:29:02 前后 `NotificationPreferenceService` 被修改；13:29:31 新 DND 测试创建；13:30:03 `NotificationImportExportIntegrationTest` 被修改。
- 13:29:03～13:30:53 本会话批次 A；期间 13:29:56 外部 Vitest、13:30:27 外部 Maven 通知测试、13:30:33 外部定向 Vitest 重叠。
- 13:31～13:46 外部会话继续有 Maven/Vitest/浏览器自动化等进程活动并修改源码；本会话没有继续跑测试，只做只读观察和等待。
- 13:46:46～13:48:49 本会话确认 120 秒无 Maven/Surefire/Vitest/vue-tsc/Vite build（`quiet-window-check.txt`）；此时 frontend 最新修改为 13:42:11。
- 13:49:13～13:50:03 本会话批次 B（backend 全量，22/204）；期间外部只改 frontend 源码（13:49:46/48），未见外部测试/构建。
- 13:50:25～13:50:56 本会话前端三项（45 文件/265 项，typecheck/build 通过）；本窗口内源码稳定，之后 13:50:57 起外部继续改 frontend。
- 13:51:36～13:53:45 本会话性能基准通过；期间外部继续改 frontend（13:51:07～13:53:41），无外部测试/构建样本。
- 13:54～13:55 外部继续改 `AppLogo.vue`、`main.css` 等；13:55:13 收尾快照显示无 Java/Node 测试/构建进程，但源码仍在变化（最晚 13:54:38）。监控脚本于 13:55 停止。

### 5.2 数据库与环境状态

- 测试库：`health_check_test`，3307，V22；批次 B 与基准日志都确认连接该库。13:55:13 时 `test_conns=0`，但库内保留基准夹具 5,000 名合成学生。
- 开发库：`health_check` 连接数在多次检查中为 6（常驻应用连接）。本会话未对开发库执行 Flyway clean/migrate，未清理开发库；本报告不保证外部会话未通过应用对其产生其他写入。
- 常驻服务端口：18080 后端、5173 Vite 开发服务、3307 MySQL；这些不是一次性测试/构建进程，未被当作并发构建阻塞。未杀任何外部进程；只终止了本会话自己的只读监视脚本。
- 13:55:13 收尾：无 Java/Surefire/Maven、无 Vitest/vue-tsc/Vite build；frontend 最新源码修改 13:54:38；`frontend/dist/index.html` mtime 13:45:09（本会话 build 使用临时目录，未改动 dist）。

### 5.3 当前 HEAD 与未提交状态

- HEAD 始终是 **`d5b2387`**（`d5b23876dee5a133eebbbe464ba5a79a2f37ccca`）；本会话未提交、未 checkout/stash/reset/clean。
- 初始只读检查时 `git status --short` 为 **216 行**；创建本证据目录后 preflight 快照为 **217 行**（本证据目录作为一个未跟踪项）；13:55:13 收尾快照为 **263 行**。
- 相对 preflight 快照新增/变化 **46 行**；均来自外部并行会话（本证据目录在开头快照中已作为未跟踪目录存在，目录内新增文件不增加状态行）。完整清单见 [final-git-status-delta.txt](final-git-status-delta.txt)；中间快照见 [git-status-delta.txt](git-status-delta.txt)。
- 主要新增/变化（详见 delta）：
  - 后端：未跟踪 `V22__notification_preferences_dnd_and_channels.sql`、`NotificationDndWindowTest.java`；修改 `NotificationPreference`、`NotificationPreferencesRequest/View`、`NotificationPreferenceMapper/Service`、`NotificationImportExportIntegrationTest`。
  - 前端：`App.vue`、`main.ts`、`index.html`、`main.css`、`AppLogo.vue`、`EChart.vue`、`VenueImage.vue`、`chart.ts`、`AppLayout.vue`、`NotificationPreferencesDialog.vue`、`notification.ts`、`AdminGrowthFoodLibrary.vue`、`StudentExtReport.vue`，以及新增 `useTheme.ts`、`AppLayoutSidebarGroups.test.ts`、`useTheme.test.ts` 等。
  - 文档/证据：`docs/api.md`、`docs/progress.md`、`docs/test-record.md`、决策确认单、多个新文档；`docs/evidence/a17-*`、`current-baseline-20261228`、`final-check/final-freeze/finalize-readiness` 等外部证据目录；新 e2e 脚本。
- 本会话只新增 `docs/evidence/baseline-current-20261228/` 下的归档文件，并生成 `frontend/.tmp-build/baseline-current-20261228/` 临时构建产物（未改 `dist`）；没有改业务代码、迁移、测试或既有文档。外部目录 `docs/evidence/current-baseline-20261228/` 不是本报告；本报告只使用 `baseline-current-20261228/` 下本会话生成的证据。
- 开工时工作区并非“只有未跟踪 `frontend/pnpm-lock.yaml`”：已经有 216 项未提交修改/未跟踪文件（包含 frontend 源码和大量证据 PNG）。这与 `docs/需求分析交接文档.md` 生成时的描述不同，属于本轮观察到的既有状态；这些改动不是本会话产生的。
- 13:59:13 复核：HEAD 仍为 `d5b2387`；`git status --short` 为 **265 行**（较 13:55 再 +2）；外部会话又启动 Vitest（PID 27888），frontend 新增 `EChart.test.ts`（13:58:21），说明外部仍在继续。见 [post-readme-check.txt](post-readme-check.txt)。
- 收尾后工作区仍可能继续变化；如需最终冻结，请重新执行 `git status`/`git log -1` 并按第 7 节重跑。

## 6. 失败、跳过与重试

- 批次 A：0 失败 / 0 错误 / 0 跳过；无 `NoClassDefFound`；由于并行污染，未把它当作失败重试，而另行执行了安静窗口批次 B。
- 批次 B：0 失败 / 0 错误 / 0 跳过；无 `NoClassDefFound`；退出码 0。
- 前端：`vue-tsc` 0；Vitest 0 失败、0 跳过；Vite build 成功；无并发失败。
- 性能基准：0 失败 / 0 错误 / 0 跳过；退出码 0；p95 目标满足。
- 没有需要报告的断言失败或跳过项。未运行时/阻塞项见下节。

## 7. 未运行项与建议

- **纯 HEAD、无未提交改动的基线**：未运行。受约束不能 checkout/stash/reset；批次 A/B 都包含外部未提交改动（V22，以及批次的 DND 测试/前端增量）。
- **外部会话停止后的最终冻结重跑**：未运行。13:55 时 frontend 源码仍在变化；建议等外部会话停止、源码静默至少 2 分钟且无 Maven/Vitest/vue-tsc/Vite build 后，重新跑后端全量、前端三项和性能基准，并以单一批次统一文档。
- 浏览器 E2E、真实外部模型/高德、真实学生数据、A17 人工/物理项、`mvn verify`/打包/生产部署等不属于本次基线命令；未运行。本报告没有把 mock/合成/历史/外部会话结果写成真实外部或最终冻结结果。
- `health_check_test` 收尾时含基准夹具（5,000 名合成学生）。后续运行测试前请重新确认测试库占用；开发库 `health_check` 未被本会话清理。

## 8. 证据文件

| 文件 | 内容 |
| --- | --- |
| [backend-full-test-polluted.log](backend-full-test-polluted.log) / [meta](backend-full-test-polluted.meta.txt) / [summary](backend-full-test-polluted-summary.txt) | 批次 A（受污染）完整日志、时间/退出码、逐类解析 |
| [backend-full-test-clean.log](backend-full-test-clean.log) / [meta](backend-full-test-clean.meta.txt) / [summary](backend-full-test-clean-summary.txt) | 批次 B（22 类/204 项）完整日志与摘要 |
| [backend-perf-benchmark.log](backend-perf-benchmark.log) / [meta](backend-perf-benchmark.meta.txt) | 性能基准完整日志与时间/退出码 |
| [analytics-perf-5000.json](analytics-perf-5000.json) / [summary](analytics-perf-5000-summary.txt) | 基准 JSON 报告及摘要 |
| [frontend-vue-tsc.log](frontend-vue-tsc.log) / [frontend-vitest.log](frontend-vitest.log) / [frontend-vite-build.log](frontend-vite-build.log) / [meta](frontend-commands.meta.txt) / [summary](frontend-summary.txt) | 前端三项日志、退出码与汇总 |
| [clean-run-monitor.log](clean-run-monitor.log) | 13:49～13:55 只读并发监视（Java/Node 测试/构建与 test_conns） |
| [environment.txt](environment.txt) | 环境、JDK/Maven/Node/MySQL、日志密钥泄漏检查 |
| [preflight-git-status.txt](preflight-git-status.txt) / [post-test-git-status.txt](post-test-git-status.txt) / [final-git-status.txt](final-git-status.txt) | 开头、中间、收尾 git 快照 |
| [git-status-delta.txt](git-status-delta.txt) / [final-git-status-delta.txt](final-git-status-delta.txt) | 中间/收尾相对开头的未提交变化 |
| [test-inventory.txt](test-inventory.txt) / [test-inventory-final.txt](test-inventory-final.txt) | HEAD 与当前工作区测试类/前端 spec 文件数量 |
| [preflight-processes-ports-db.txt](preflight-processes-ports-db.txt) | 13:24:41 端口与 test_conns（当时外部 Maven 正在运行） |
| [post-readme-check.txt](post-readme-check.txt) | 13:59:13 复核（HEAD、status 265、外部 Vitest 再次运行） |
| [quiet-window-check.txt](quiet-window-check.txt) | 13:46:46～13:48:49 120 秒静默确认 |
| [pre-benchmark-check.txt](pre-benchmark-check.txt) | 基准前源码/进程/测试库占用检查 |
| [final-observation.txt](final-observation.txt) / [final-state.txt](final-state.txt) / [final-process-check.txt](final-process-check.txt) | 收尾不同时点的进程、数据库、源码状态 |
