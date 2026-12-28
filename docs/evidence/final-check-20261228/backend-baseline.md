# 后端测试基线验证报告（final-check-20261228 / task-1）

> 执行者：backend-verifier（协作者）
> 执行时间：2026-12-28 13:23–13:35（Asia/Shanghai）
> 授权范围：只读检查 + 串行运行后端全量测试 + 仅写本报告（日志写入 `.runtime/final-check-20261228/backend/`）。
> 未修改任何源码、迁移、测试或现有文档；未执行 `git reset/checkout/stash/clean/commit/push`；未杀任何进程或服务；未运行前端测试；未清理开发库 `health_check`。

## 0. 结论摘要

- **独立复跑（attempt 2，13:32:32–13:34:14）**：`.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test`
  → **22 个测试类 / 204 项；失败 0 / 错误 0 / 跳过 0；退出码 0；BUILD SUCCESS**；Maven Total time **01:38 min**，墙钟 **102.74 s**；日志 119,569 B。
  - 运行基线 = **HEAD `d5b2387` + 运行窗口内由外部并行会话加入的未提交后端改动**（V22 通知 DND/渠道迁移、5 个后端 Java 改动、2 个测试改动），**不是纯 HEAD，也不是“后端无改动”的 UI overlay 基线**。
- **纯 HEAD `d5b2387`（后端无未提交改动、仅 UI overlay/长文本修复等前端与证据改动）**的完整全量没有由我独立重跑成功（窗口被外部会话占用）；可引用的完整证据为外部会话 13:24:31–13:25:32 的 **21 类 / 196 项**（退出码 0、BUILD SUCCESS、58.052 s，日志 `docs/evidence/final-freeze-20261228/backend-full.log`），以及此前 03:18 的完整日志 `.runtime/final-backend-test.log`（21 类 / 196 项、BUILD SUCCESS、48.188 s，隔离库 `health_check_test_chain`）。
- **首跑失败（attempt 1，13:29:01–13:29:08）**：退出码 1、耗时 7.1 s、**未执行任何测试类**；`maven-resources-plugin` 复制运行窗口内新出现的 `V22__notification_preferences_dnd_and_channels.sql` 时抛 `FileSystemException`（文件被另一进程占用），同时外部会话 13:29:03 起在跑同一条 Maven 全量命令。属**并发环境失败**，不是断言失败；日志与元数据已单独保留。
- **外部并行全量（`baseline-current-20261228`，13:29:03–13:30:53）**：21 类 / 196 项、退出码 0、BUILD SUCCESS；其日志显示已迁移到 **V22（22 个迁移）**，但运行时未包含 13:29:31/13:30:03 才新增/修改的两个测试文件；随后外部定向测试 `NotificationImportExportIntegrationTest` **17/17**、`NotificationDndWindowTest` **6/6** 通过。
- **与历史 23/198、21/196 的关系**：**23/198 不是默认 `mvn test` 的真实运行结果**，而是 `backend/target/surefire-reports` 目录全部 `.txt` 报告求和：21 个默认真实测试类 + 被 Surefire 默认规则排除、仅显式运行的 `AnalyticsPerformanceBenchmark`（1 项）+ 无源码的旧残留 `ResolverProbeTest`（1 项），即 21+1+1=23 类、196+1+1=198 项。默认全量在 V21 代码上稳定为 **21/196**；加入 V22/DND 新测试后当前为 **22/204**（目录含 perf/probe 共 24 个报告文件、合计 206 项）。详见 §5。
- **不可宣称“最终冻结基线”**：验证窗口内后端源码/测试被外部会话持续修改，且 attempt 2 与外部全量（PID 14472）同库重叠运行。冻结/提交前应在**无并行负载的干净窗口**对冻结树重跑一次。
- 全程未发现 **UI overlay/长文本修复**对后端源码的未提交改动：13:23 只读检查时 `git status --short -- backend` 为空；后端改动全部是 13:28:43 之后外部并行会话新增的 V22/DND 改动。

## 1. 时点与工作区

### 1.1 初始只读检查（13:23–13:24，尚未运行任何测试）

- **HEAD**：`d5b23876dee5a133eebbbe464ba5a79a2f37ccca`
  `d5b2387 feat: EXAM-03 成绩确认公示申诉、FR-07/08、通知偏好/SSE 与全链路证据收口`
- **`git status --short` 摘要**：**165 个已跟踪修改 + 52 个未跟踪项**（与外部会话 13:24:34 的 `preflight-git-status.txt` 一致）；已跟踪 `git diff --stat` 为 165 files changed, 58 insertions(+), 6 deletions(-)（绝大多数为二进制 PNG 证据重截）；暂存区为空。
- **未提交内容构成**：UI overlay/长文本/操作列修复相关：
  - 前端源码 5 个文件：`frontend/src/styles/main.css`、`frontend/src/views/admin/AdminExtModelConsole.vue`、`frontend/src/views/admin/AdminGrowthTemplates.vue`、`frontend/src/views/student/StudentGrowthPlan.vue`、`frontend/src/views/teacher/TeacherBatch.vue`；
  - `docs/evidence/ui-audit/fix-2026-12-27/overlays/` 下大量 PNG 重截/新增及 `overlays/README.md`、`actions.json`、`routes/*.json`、`mock-popovers/`、`mock-training/` 等未跟踪证据；
  - `README.md`、`docs/待开发与未完成功能/README.md`、`docs/需求实现文档.md` 的少量文档更新；未跟踪的 `docs/需求分析交接文档.md`、`frontend/pnpm-lock.yaml`。
- **后端**：`git status --short -- backend` **为空** —— 后端源码、迁移、测试、pom 均无未提交改动。后端实际代码基线即 HEAD `d5b2387`（V21 迁移上限）。
- **首次进程检查（13:24:07）**：无 `mvnw`/Maven/Surefire/java test 进程；仅在跑：
  - `5173` Vite dev（node，PID 7292，后确认）；`18080` 后端 jar（PID 29076 监听，另有 PID 2460 旧进程未监听；未触碰）；
  - `3307` mysqld（PID 25452，项目隔离 MySQL 8.0.45）；
  - 外部 UI 审计脚本（`.runtime/audit_notification_preferences_dialog.mjs`）等非测试进程。
- **`.env`（只读加载，密码不回显）**：
  - `TEST_DB_URL=jdbc:mysql://127.0.0.1:3307/health_check_test?...`
  - `TEST_DB_USER=health_app`；`TEST_DB_PASSWORD` 已设置（17 字符，不记录明文）；
  - `DB_URL` 指向开发库 `health_check`（本次未使用、未清理、未迁移）。
  - 只读查询确认：`health_check` 与 `health_check_test` 均为 44 张表；`health_check_test` 测试运行前为 Flyway V21（外部 preflight 记录 `flyway_latest=21`）。
- **注意**：13:24:31 起外部会话（写 `docs/evidence/final-freeze-20261228`）即开始 Maven 全量；13:28:43 起另一外部会话（写 `docs/evidence/baseline-current-20261228`）开始改后端源码/测试。

### 1.2 运行窗口内的基线漂移（非本协作者操作）

| 时间（13:xx） | 外部/本协作者动作 | 证据 |
| --- | --- | --- |
| 13:24:07 | 初始检查：无 Maven/Surefire | 本报告 §1.1 |
| 13:24:31–13:25:32 | 外部（final-freeze/task-27）全量：**21 类 / 196 项**，0/0/0，exit 0，BUILD SUCCESS，58.052 s；基线为干净后端 d5b2387（V21） | `docs/evidence/final-freeze-20261228/backend-full.log`、`backend-regression.md` |
| 13:25:52–13:28:42 | 外部显式性能基准 `-Dtest=AnalyticsPerformanceBenchmark`：BUILD SUCCESS | `docs/evidence/final-freeze-20261228/analytics-perf-5000.json`、`backend-perf.log`、`backend/target/surefire-reports/com.healthcheck.perf.AnalyticsPerformanceBenchmark.txt`（13:28:42） |
| 13:28:43–13:30:03 | 外部（baseline-current）新增/修改后端：`V22__notification_preferences_dnd_and_channels.sql`；`NotificationPreference`、`NotificationPreferencesRequest`、`NotificationPreferencesView`、`NotificationPreferenceMapper`、`NotificationPreferenceService`；`NotificationImportExportIntegrationTest`（15→17 项）；新增 `service/NotificationDndWindowTest.java`（6 项） | `git status --short -- backend`；文件 mtime |
| 13:29:01–13:29:08 | **本协作者 attempt 1**：失败，exit 1，7.1 s，未跑任何测试（见 §3） | `.runtime/final-check-20261228/backend/backend-full-attempt1-concurrency-failure.log` |
| 13:29:03–13:30:53 | 外部（baseline-current）全量：**21 类 / 196 项**，0/0/0，exit 0，BUILD SUCCESS，01:48 min；日志显示迁移到 **V22（22 个迁移）**，但未含追加的新测试 | `docs/evidence/baseline-current-20261228/backend-full-test.log`、`.meta.txt` |
| 13:31:05–13:31:22 | 外部定向：`NotificationImportExportIntegrationTest` **17/17**；`NotificationDndWindowTest` **6/6** | `backend/target/surefire-reports/` 对应报告 |
| 13:32:32–13:34:14 | **本协作者 attempt 2（独立全量）**：**22 类 / 204 项**，0/0/0，exit 0，BUILD SUCCESS（见 §4） | `.runtime/final-check-20261228/backend/backend-full.log` |
| 13:32:54–约 13:34:24 | 外部另一条全量 Maven（PID 14472，lead 侧确认；本协作者观察到它于 13:32:54 启动，并在 13:34:15–13:34:24 覆盖了 8 个 surefire 报告） | `run-meta-post.json`；surefire 报告 mtime |
| 13:34:25 | 复查：无 Maven/Surefire 进程 | 本报告 §4.4 |

### 1.3 复跑启动前状态（13:32:24–13:32:32）

- `HEAD` 仍为 `d5b2387`；`git status --short` 变为 **176 个已跟踪修改 + 59 个未跟踪项**（增量来自外部会话）。
- `git status --short -- backend`：5 个 Java 修改 + 1 个测试修改 + 2 个未跟踪项（V22、NotificationDndWindowTest），见 §1.2。
- 后端测试源文件共 23 个：21 个原默认真实测试类 + 新增 `NotificationDndWindowTest` + 仅显式运行的 `AnalyticsPerformanceBenchmark`；因此默认真实测试类为 **22** 个。
- 后端 `src` 最后修改时间：源码 `NotificationPreferenceService.java` 13:29:02；测试 `NotificationImportExportIntegrationTest.java` 13:30:03。13:31:49–13:32:24 观察 35 s，`backend/src` 文件签名（路径+mtime+大小）**无变化**；13:32:24 复查 Maven/Surefire 进程为 **0**，随后立即启动 attempt 2。
- **窗口并非严格独占**：attempt 2 启动 22 s 后，外部另一条全量 Maven（PID 14472）于 13:32:54 启动并与我的运行重叠（见 §4.4 与 §6）。

## 2. 执行环境与命令

- 工作目录：`C:\Users\ASUS\Desktop\Health Check\backend`
- 环境加载：解析根 `.env` 全部 `KEY=VALUE` 到当前进程环境（含 `TEST_DB_URL`/`TEST_DB_USER`/`TEST_DB_PASSWORD`）；`JAVA_HOME=D:\文件\Java\jdk-17.0.17`，`%JAVA_HOME%\bin` 置于 `PATH` 前；`java -version` 为 Oracle JDK **17.0.17**。
- 实际命令（两次尝试相同，Maven Wrapper 3.9.9）：

```powershell
.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test
```

- 数据库：测试 profile（`src/test/resources/application-test.yml`）读取 `TEST_DB_URL` → `health_check_test`（3307）；测试类按各自约定执行 Flyway `clean + migrate`，这是测试库行为。**本协作者对 `health_check` 未执行任何写操作、清理或迁移**；仅早期做过一次只读 `information_schema` 查询。
- 并发控制：未杀任何进程；attempt 1 失败后等待全部外部 Maven 结束；attempt 2 选择在 35 s 无源码变动、无 Maven 进程的窗口启动。

## 3. 首跑失败（attempt 1，并发环境失败，非测试失败）

| 项目 | 内容 |
| --- | --- |
| 命令 | 同 §2 |
| 启动/结束 | 2026-12-28 13:29:01 → 13:29:08（墙钟 7.10 s） |
| 退出码 | **1** |
| Maven 结果 | **BUILD FAILURE**（`maven-resources-plugin:3.3.1:resources`，Total time 5.082 s） |
| 已执行测试 | **0 个测试类 / 0 项**（尚未进入 test-compile/ surefire） |
| 错误 | 复制 `backend\src\main\resources\db\migration\V22__notification_preferences_dnd_and_channels.sql` 到 `backend\target\classes\...` 失败：`FileSystemException: ... 另一个程序正在使用此文件，进程无法访问` |
| 并发证据 | 外部会话 13:28:43 写入 V22、13:29:02 修改 `NotificationPreferenceService.java`，13:29:03 启动同一条 Maven 全量（PID 51988/PID 9448 所属会话，输出到 `docs/evidence/baseline-current-20261228/`）；我的资源复制与其并发争用 `target/classes` / V22 文件 |
| 原始日志 | `.runtime/final-check-20261228/backend/backend-full-attempt1-concurrency-failure.log`（1,896 B，UTF-8 BOM） |
| 元数据 | `.runtime/final-check-20261228/backend/run-meta-attempt1-pre.json`、`run-meta-attempt1-post.json` |

结论：该失败由**并行会话写文件/并发 Maven**导致，不是代码或测试断言失败，不计入测试失败数。按任务约定，确认无并行负载后重试一次（attempt 2）。

## 4. 独立复跑结果（attempt 2）

### 4.1 汇总

| 指标 | 结果 |
| --- | --- |
| 命令 | `.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test`（`backend` 目录，JDK 17.0.17，`.env` 已加载） |
| 运行时间 | 2026-12-28 13:32:32 → 13:34:14（Asia/Shanghai），墙钟 **102.74 s** |
| Maven 结果 | **BUILD SUCCESS**；Total time **01:38 min**；Finished at `2026-12-28T13:34:14+08:00` |
| 退出码 | **0** |
| 测试类 | **22** |
| 用例总数 | **204** |
| 失败 / 错误 / 跳过 | **0 / 0 / 0** |
| 实际库 / 迁移 | `health_check_test`；**22 个迁移，Flyway 至 V22**（日志 7 次 `Successfully applied 22 migrations` 为各测试类的 clean+migrate 循环） |
| 原始日志 | `.runtime/final-check-20261228/backend/backend-full.log`（119,569 B，UTF-8 BOM，13:34:14） |
| 元数据 | `.runtime/final-check-20261228/backend/run-meta-pre.json`、`run-meta-post.json` |
| 日志异常扫描 | `[ERROR]` / `FlywayException` / `NoClassDefFound` / `Deadlock` / `Communications link` / `Table ... doesn't exist` / `BUILD FAILURE` 命中 **0** 行 |

日志关键行：

```text
[INFO] Tests run: 204, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
[INFO] Total time:  01:38 min
[INFO] Finished at: 2026-12-28T13:34:14+08:00
```

### 4.2 逐类结果（取自 `backend-full.log`）

| 测试类 | 用例 | 用时 |
| --- | ---: | ---: |
| `AccountIntegrationTest` | 8 | 18.970 s |
| `AnalyticsIntegrationTest` | 13 | 9.225 s |
| `ApiIntegrationTest` | 16 | 13.860 s |
| `ClassMemberImportIntegrationTest` | 2 | 1.253 s |
| `ext.ExtCoreUnitTest` | 9 | 2.266 s |
| `ext.ExtV2IntegrationTest` | 10 | 14.270 s |
| `growth.FoodLibraryServiceTest` | 7 | 0.294 s |
| `growth.GrowthDecisionTest` | 6 | 0.006 s |
| `growth.GrowthDisabledTest` | 1 | 0.268 s |
| `growth.GrowthIntegrationTest` | 19 | 10.870 s |
| `growth.GrowthPlannerTest` | 4 | 0.028 s |
| `growth.MealRecommenderTest` | 7 | 0.022 s |
| `growth.NutritionEstimatorTest` | 9 | 0.051 s |
| `growth.WeeklyReviewTest` | 12 | 0.046 s |
| `NotificationImportExportIntegrationTest` | **17** | 6.061 s |
| `report.ConfigurableModelClientTest` | 10 | 0.267 s |
| `report.ReportGeneratorTest` | 10 | 0.070 s |
| `ScoreAppealIntegrationTest` | 13 | 6.927 s |
| `service.NationalStandardIntegrationTest` | 9 | 2.034 s |
| `service.NotificationDndWindowTest` | **6** | 0.007 s |
| `service.ScoringEngineTest` | 9 | 0.052 s |
| `TeacherWorkloadIntegrationTest` | 7 | 3.971 s |
| **合计** | **204** | — |

说明：与 V21 基线 21/196 相比，增量正是外部 13:28:43 后新增的测试：`NotificationDndWindowTest` +6、`NotificationImportExportIntegrationTest` +2（15→17）；`AnalyticsPerformanceBenchmark`（1 项）不在默认 Surefire 集合内，未运行。

### 4.3 Surefire 报告交叉核对（快照 13:34:25）

- `backend/target/surefire-reports` 当时共 **24 个 `.txt`**，用例数求和 **206**：
  - 22 个当前默认真实测试类报告，合计 **204** 项（与日志一致）；
  - `com.healthcheck.perf.AnalyticsPerformanceBenchmark.txt`（1 项，mtime 13:28:42，外部显式性能基准，**不属我的运行**）；
  - `com.healthcheck.service.ResolverProbeTest.txt`（1 项，mtime 2026-12-25 17:09:29，**无源码的旧残留报告**）。
- 其中 **14 个**报告 mtime 落在我的运行窗口（13:33:22–13:34:10）；**8 个**报告在 13:34:15–13:34:24 被外部并发的同代码全量（PID 14472）覆盖（`NotificationImportExportIntegrationTest`、`ConfigurableModelClientTest`、`ReportGeneratorTest`、`ScoreAppealIntegrationTest`、`NationalStandardIntegrationTest`、`NotificationDndWindowTest`、`ScoringEngineTest`、`TeacherWorkloadIntegrationTest`）。因此**当前报告目录不是单次运行的纯净快照**，本报告以**我本次日志**（22 类 / 204 项、BUILD SUCCESS）为准；目录求和只用于解释“23/198”类历史数字的成因。
- 可复现规律：**目录 `.txt` 求和 = 默认全量 + perf(1) + 旧 probe(1)**；V21 时 21+1+1=23 类、196+1+1=198 项；V22 后 22+1+1=24 类、204+1+1=206 项。

### 4.4 并发窗口与完整性说明

- 我的 attempt 2 运行期间（13:32:54 起）存在外部全量 Maven **PID 14472**（lead 侧确认；本协作者观察到其 cmd 自 13:32:54、surefire 自 13:33:02 运行，且 13:34:15–13:34:24 覆盖了 8 个 surefire 报告）。我的运行 13:34:14 正常结束；13:34:25 复查已无 Maven/Surefire 进程。
- 本次 `health_check_test` 被双方使用（同库）；理论上存在 clean/migrate 互相干扰风险，但**我的日志未出现任何数据库异常或失败**，204 项全部通过，7 次 clean+migrate 均在 `health_check_test` 上成功；末段 `TeacherWorkloadIntegrationTest` 在 13:34:07–13:34:14 完成并 7/7 通过。
- 结论：attempt 2 结果真实、自洽、退出码 0；但**窗口不是严格独占**，不能据此声称“无并发影响的干净窗口结果”。最终冻结前建议在无并行 Maven 的窗口再跑一次。

## 5. 与历史 23/198、21/196 的关系

### 5.1 各时点/口径对照

| 时点（2026-12-28） | 基线 | 类 / 项 | 结果 | 证据 |
| --- | --- | --- | --- | --- |
| 03:04–03:06（FR-08 记录） | V21 | 声称 **23 / 198** | 文档声称成功 | 文档 `docs/progress.md` §103、`docs/test-record.md` §73；**原始日志 `.runtime/fr08-backend-full.log` 不完整**（见 §5.2） |
| 03:07–03:08（通知偏好记录） | V21 | **21 / 196** | 0/0/0，exit 0 | 文档 `docs/progress.md` §104、`docs/test-record.md` §74 |
| 03:18:23–03:18:26 | V21，`health_check_test_chain` | **21 / 196** | 0/0/0，BUILD SUCCESS，48.188 s | `.runtime/final-backend-test.log`（完整 Maven 日志） |
| 13:24:31–13:25:32（外部 final-freeze） | 干净后端 d5b2387，V21，`health_check_test` | **21 / 196** | 0/0/0，exit 0，BUILD SUCCESS，58.052 s | `docs/evidence/final-freeze-20261228/backend-full.log`、`backend-regression.md` |
| 13:29:03–13:30:53（外部 baseline-current） | V22 已加入，但新 DND 测试未进入运行 | **21 / 196** | 0/0/0，exit 0，BUILD SUCCESS，01:48 min | `docs/evidence/baseline-current-20261228/backend-full-test.log`（日志含 `Successfully applied 22 migrations`） |
| 13:31:05–13:31:22（外部定向） | V22 | 17/17、6/6 | 通过 | `backend/target/surefire-reports/` |
| 13:32:32–13:34:14（**本协作者独立复跑**） | d5b2387 + 外部未提交 V22/DND | **22 / 204** | 0/0/0，exit 0，BUILD SUCCESS，102.74 s | `.runtime/final-check-20261228/backend/backend-full.log` |
| 13:34:25 报告目录快照 | V22 | 目录 24 文件 / 206 项（含 2 个非默认/残留） | — | 见 §4.3 |

### 5.2 为什么 23/198 不是默认全量结果

1. **默认 Surefire 集合不含 `AnalyticsPerformanceBenchmark`**：该测试类 Javadoc 明确写道“不进入默认 Surefire 测试集（类名不以 Test 结尾），仅显式运行：`.\mvnw.cmd -B "-Dtest=AnalyticsPerformanceBenchmark" ... test`”；`backend/pom.xml` 未自定义 Surefire includes。三次完整默认全量日志（03:18、13:24、13:29）均无该类。
2. **`ResolverProbeTest` 没有源码**：`backend/src/test/java` 下无对应文件、`target/test-classes` 无对应 class，只有 12-25 17:09:29 的残留报告（1 项）。
3. **数值精确吻合**：V21 时 21 个默认类 + perf(1) + probe(1) = **23 类**；196 + 1 + 1 = **198 项**。这正是直接对 `surefire-reports/*.txt` 全部求和的结果；`docs/待开发与未完成功能/04_已完成基线与当前验证.md` 亦自述“不能把混合目录数字当作当前最终基线”。
4. **FR-08 引用的原始日志不能证明 23/198**：`.runtime/fr08-backend-full.log`（104,811 B）仅含 `AccountIntegrationTest` 启动与 Spring/Flyway 片段，结束于 03:04:27 的迁移成功，**无 Maven 汇总、无任何 `Tests run`、无 `AnalyticsPerformanceBenchmark` 记录**；`progress.md` §103 称“含 AnalyticsPerformanceBenchmark”与默认 Surefire 行为不符。故“23/198”应理解为**目标报告目录求和（含被排除/残留项）在文档中的误记**，而非一次 23 类真实运行；以完整日志为准，V21 默认全量为 **21/196**。
5. **V22 后同样规律**：新增 `NotificationDndWindowTest`(+6) 与 `NotificationImportExportIntegrationTest`(+2) 后，真实默认全量为 **22/204**（我的复跑）；但报告目录含 perf + 旧 probe 后为 **24 文件 / 206 项**。若只看目录求和，会再次产生类似“多 2 类/2 项”的虚增。

### 5.3 文档现状提示（只读观察，未修改）

- `docs/待开发与未完成功能/04_已完成基线与当前验证.md` 仍写“`HEAD = 0ab0c97`、105 项未提交、23/198、21 类 196 项”等旧时点信息；实际 `HEAD = d5b2387`，且 13:28 后新增 V22/DND 改动。
- 历史文档中的 23/198、21/196、旧 18/166、19/170 等均为不同时点/口径；本次建议统一表述为：
  - V21/干净后端 d5b2387：**21 类 / 196 项**（完整日志可证）；
  - V21 + FR-08 报告目录含 perf/probe：**23 文件 / 198 项（非单次运行）**；
  - V22/DND 当前工作区：**22 类 / 204 项**（本报告独立复跑日志可证，但窗口有并发重叠）。
- 以上文档不一致仅记录，未在本任务中修改任何现有文档。

## 6. 未验证项与风险

1. **未获得严格独占的干净窗口**：attempt 1 因并发失败；attempt 2 与外部 PID 14472 同库重叠。虽 22/204 全绿且日志无异常，但冻结前应无并发重跑。
2. **后端基线在任务期间发生外部漂移**：V22/DND 改动（5 个 Java、V22 迁移、2 个测试文件、`NotificationDndWindowTest`）由外部并行会话加入，未提交，可能继续变化；我的 22/204 只代表 **13:32–13:34 的工作区快照**，且不是纯 HEAD 结果。
3. **纯 HEAD d5b2387（UI overlay/长文本修复未提交、后端未改）的独立验证**：由外部 13:24 全量（21/196）与 03:18 日志（21/196）佐证，非本协作者独立重跑。
4. **前端**：typecheck、Vitest、production build、UI overlay/长文本修复的视觉/浏览器验证均未由本协作者执行（另有协作者/task-2）；未运行前端测试。
5. **完整浏览器 E2E、真实模型/高德、物理打印/读屏、跨浏览器**：未运行。
6. **性能基准**：`AnalyticsPerformanceBenchmark` 仅见外部 13:28:42 产物（`docs/evidence/final-freeze-20261228/analytics-perf-5000.json`、`backend-perf.log`），本协作者未独立运行/核验其数字；不纳入默认测试结论。
7. **并发运行结果**：外部 PID 14472 全量结果未由本协作者核验（其覆盖了 8 个 surefire 报告）；外部 `baseline-current` 的 21/196 为其 13:29 运行结果，不能当 V22 最新测试基线（其未含新 DND 测试）。
8. **数据库**：开发库 `health_check` 未被我读写/清理/迁移；测试过程只对 `health_check_test` 执行 Flyway clean+migrate（测试固有行为），当前该库为 V22。开发库当前数据可能被并行 UI 审计会话使用，与本次后端测试无关。
9. **服务与进程**：未停止/重启 5173、18080、3307；未杀任何并行 Maven；13:34:25 后无 Maven/Surefire 进程（后续是否再被外部启动未纳入本次结论）。

## 7. 产出物

| 产物 | 路径 |
| --- | --- |
| 本报告 | `docs/evidence/final-check-20261228/backend-baseline.md` |
| 独立复跑完整日志（attempt 2） | `.runtime/final-check-20261228/backend/backend-full.log`（119,569 B） |
| attempt 2 前后元数据 | `.runtime/final-check-20261228/backend/run-meta-pre.json`、`run-meta-post.json` |
| 首跑并发失败日志（attempt 1） | `.runtime/final-check-20261228/backend/backend-full-attempt1-concurrency-failure.log`（1,896 B） |
| attempt 1 元数据 | `.runtime/final-check-20261228/backend/run-meta-attempt1-pre.json`、`run-meta-attempt1-post.json` |
| 外部对照日志（只读引用） | `docs/evidence/final-freeze-20261228/backend-full.log`、`backend-regression.md`；`docs/evidence/baseline-current-20261228/backend-full-test.log` |
| 历史对照日志（只读引用） | `.runtime/final-backend-test.log`（03:18，21/196）；`.runtime/fr08-backend-full.log`（不完整） |
| 历史/当前 Surefire 目录 | `backend/target/surefire-reports/`（当前 24 个 `.txt`，含 perf 与旧 probe） |

**未产生写入的项**：后端源码、迁移、测试、pom、前端、现有文档、数据库结构/数据（`health_check`）、git 提交/暂存/重置均未由本协作者改动；`git status -- backend` 当前列出的改动均为外部会话产生。
