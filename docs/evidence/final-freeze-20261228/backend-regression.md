# 最终冻结 B：后端全量回归与性能基准（task-27）

> 执行：backend-stats（task-27），2026-12-28 13:24–13:39（Asia/Shanghai）
> 目标：在隔离 `health_check_test` 上对当前后端执行全量测试与性能基准，记录真实数字与环境，作为最终冻结证据。
> 约定：不清理 `health_check`、不调用真实外部模型/高德、不改业务代码/迁移/文档正文、不提交。
>
> **最终结果（V22，当前工作区源码静默后重跑）**：全量 **22 类 / 204 项，0 失败 0 错误 0 跳过，BUILD SUCCESS，Maven 54.544 s（wall 56.3 s），退出码 0**；性能基准 **1/1 通过，worst p95 = 472.188 ms（目标 ≤1000 ms met），退出码 0，Maven 02:30（wall 152.4 s）**。
> **V21 基线**（干净 HEAD `d5b2387`、无未提交后端改动）保留于 §1：21 类 / 196 项，worst p95 = 475.92 ms。V22 详情与差异见 §2，冻结状态见 §3。

---

## 1. V21 基线（干净 HEAD `d5b2387`，后端无未提交改动）

> 时点：全量 13:24:31–13:25:32；基准 13:25:52–13:28:42。
> 该轮运行开始时 `backend_dirty=0`、`tests_dirty=0`、`frontend_dirty=6`（既有 UI 改动 + `pnpm-lock.yaml`）；`HEAD=d5b2387`。运行结束后并行会话开始 V22 改动（见 §2），因此本节严格是 **V21/干净 d5b2387 基线**，不是 V22 结果。

### 1.1 预检与并发控制

- 预检（13:24:31）：`HEAD=d5b2387`；`git status --short -- backend` 为空；Maven/Surefire 进程 **0**；E2E/Playwright 脚本进程 **0**；`health_check_test` 活动连接 **0**；Flyway **V21**、44 表、users 12。
- 运行环境：JDK **17.0.17**（Oracle，`D:\文件\Java\jdk-17.0.17`）、Maven Wrapper 3.9.9、MySQL 8.0.45（127.0.0.1:3307）、测试库 `health_check_test`；测试 profile `test`。
- 并发情况：前端 Vite dev（5173，PID 7292）与开发后端 18080（PID 29076，JDK25）在跑，但**无前端纯测试/无 E2E/无 Maven/Surefire 并发**，未写 `health_check_test`；测试库连接在基准前再次确认 0。未触碰开发库 `health_check`。
- 机器：Windows 11 家庭版 10.0.26300；AMD Ryzen 9 7940HX（16 核/32 线程）；物理内存 15.2 GB。

### 1.2 全量测试（`backend-full.log`）

命令（backend 目录，JDK17）：

```powershell
.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test
```

| 指标 | 实际值 |
| --- | --- |
| 测试类 | **21** |
| 用例数 | **196** |
| 失败 / 错误 / 跳过 | **0 / 0 / 0** |
| Maven 结果 | **BUILD SUCCESS** |
| Maven Total time | **58.052 s** |
| 墙钟耗时 | **60.6 s**（13:24:31–13:25:32） |
| 退出码 | **0** |
| 实际库 | `health_check_test`（启动时迁移到 **V21**，Flyway `Successfully applied 21 migrations`） |
| 原始日志 | `docs/evidence/final-freeze-20261228/backend-full.log`（110,768 B） |

逐类（类名 | 用例 | 用时）：

| 测试类 | 用例 | 用时 |
| --- | ---: | ---: |
| `AccountIntegrationTest` | 8 | 9.976 s |
| `AnalyticsIntegrationTest` | 13 | 3.527 s |
| `ApiIntegrationTest` | 16 | 5.825 s |
| `ClassMemberImportIntegrationTest` | 2 | 0.902 s |
| `ext.ExtCoreUnitTest` | 9 | 1.447 s |
| `ext.ExtV2IntegrationTest` | 10 | 9.119 s |
| `growth.FoodLibraryServiceTest` | 7 | 0.144 s |
| `growth.GrowthDecisionTest` | 6 | 0.005 s |
| `growth.GrowthDisabledTest` | 1 | 0.260 s |
| `growth.GrowthIntegrationTest` | 19 | 6.932 s |
| `growth.GrowthPlannerTest` | 4 | 0.008 s |
| `growth.MealRecommenderTest` | 7 | 0.011 s |
| `growth.NutritionEstimatorTest` | 9 | 0.023 s |
| `growth.WeeklyReviewTest` | 12 | 0.018 s |
| `NotificationImportExportIntegrationTest` | 15 | 4.454 s |
| `report.ConfigurableModelClientTest` | 10 | 0.074 s |
| `report.ReportGeneratorTest` | 10 | 0.022 s |
| `ScoreAppealIntegrationTest` | 13 | 3.741 s |
| `service.NationalStandardIntegrationTest` | 9 | 1.344 s |
| `service.ScoringEngineTest` | 9 | 0.074 s |
| `TeacherWorkloadIntegrationTest` | 7 | 7.311 s |
| **合计** | **196** | — |

### 1.3 性能基准（`backend-perf.log` / `analytics-perf-5000.json`）

- 基准类：`com.healthcheck.perf.AnalyticsPerformanceBenchmark`（不在默认 Surefire 集合中：类名不以 `Test` 结尾；需显式 `-Dtest=AnalyticsPerformanceBenchmark`）。
- 命令（backend，JDK17；基准在 `@BeforeAll` 断言 `SELECT DATABASE() = health_check_test`，随后 `flyway.clean()` + `migrate()` 重建专用夹具）：

```powershell
.\mvnw.cmd -B "-Dtest=AnalyticsPerformanceBenchmark" `
  "-DargLine=-Djdk.attach.allowAttachSelf=true -Dperf.report=../docs/evidence/final-freeze-20261228/analytics-perf-5000.json" test
```

- 参数（默认值，未覆盖迭代数）：**warmup=3、measured=30、queryIterations=10**；`P95_LIMIT_MS=1000ms`；MockMvc 单线程顺序请求（含安全过滤/控制器/服务/SQL/JSON 序列化/审计写入，不含测试端解析）；SQL 查询耗时直接调用生产 Mapper（warmup 2 次）。
- 夹具：**5,000 名学生**（80 个常规班×50 人 + 1 个大班×1,000 人）、81 班、**162 批次**、**10,000 条 current published tests**（DEMO 5,000 + GB 5,000）、20,000 results、10,000 reports、10,000 ext_ai_audit_log、400 条 PENDING 免测、0 APPROVED；夹具种子耗时 87,420 ms。
- 结果：**1 个基准测试通过（Failures 0 / Errors 0 / Skipped 0），退出码 0**；Maven Total time **02:48 min**（墙钟 **170.4 s**，13:25:52–13:28:42）；`[PERF] worst p95=475.9ms target=1000ms met=true`。

**端到端延迟（完整 GET，n=30/场景）**：

| 场景 | n | p50 (ms) | p95 (ms) | max (ms) | payload (B) |
| --- | ---: | ---: | ---: | ---: | ---: |
| admin-overview:GB:CLASS | 30 | 421.466 | 452.911 | 454.151 | 44,900 |
| admin-overview:GB:GRADE | 30 | 385.544 | 418.243 | 432.749 | 10,240 |
| **admin-overview:GB:MAJOR（worst p95）** | 30 | 417.168 | **475.920** | 477.117 | 10,337 |
| admin-overview:DEMO:CLASS | 30 | 245.435 | 289.361 | 302.209 | 32,885 |
| admin-overview:GB:CLASS:class81 | 30 | 108.247 | 130.742 | 145.692 | 8,985 |
| teacher-batch:GB:large-class(1000) | 30 | 79.527 | 97.367 | 102.521 | 3,314 |
| teacher-batch:DEMO:regular-class(50) | 30 | 9.170 | 12.948 | 14.651 | 1,976 |

**最慢的 Mapper 查询（n=10，p95）**：`findItemStats` admin-overview:GB:CLASS **227.229 ms**（max 227.229）；`findItemStats` admin-overview:DEMO:CLASS 104.446 ms；`findItemStats` teacher-batch:GB:large-class 61.811 ms；`findGroupStats(CLASS)` admin-overview:GB:CLASS 59.270 ms。共 34 条 mapper 计时记录。
- 结论：所有场景/查询 p95 均 **≤ 1000 ms** 目标；**worst p95 = 475.92 ms**（admin-overview:GB:MAJOR）。该值为本机 MockMvc 单线程顺序实测，非生产 SLA。
- 环境（报告内记录）：Java 17.0.17 Oracle、Windows 11 10.0、MySQL 8.0.45、DB `health_check_test`、Spring profile `test`；`distinctDevDbTouched=false`。
- 原始产物：`backend-perf.log`（19,229 B）、`analytics-perf-5000.json`（21,550 B；含全部 samplesMs、payload 与 mapper 查询明细）。

### 1.4 测试库后状态（V21 基线结束时）

- 全量测试后测试库由 Flyway 重建至 V21；基准随后再次 `clean/migrate` 并写入 5,000 学生夹具：users **5,003**（3 账号 + 5,000 学生）、classes **81**、batches **162**、tests **10,000**、results **20,000**、reports **10,000**、exemptions **400**、Flyway **V21**、44 表。
- 未清理 `health_check` 开发库（本轮只读查询处均在 `health_check_test`；开发库未连接/未改）。

---

## 2. V22 最终重跑（当前工作区源码，后端静默≥5 分钟后）

> 触发：V21 基准结束（13:28:42）后，另一会话于 13:28:43–13:30:03 加入 V22 通知偏好/DND 与渠道改动，13:29:03–13:34 期间有并行 Maven 全量测试在重建 `health_check_test`。按 lead 决定 B：等待后端静默≥2～3 分钟且无并行测试后，以当前源码重跑。
> 静默确认（13:35:14）：后端源码最后修改 **13:30:03**（静默 5 分 11 秒）；Maven/Surefire **0**；E2E 脚本 **0**；`health_check_test` 活动连接 **0**；Flyway V22；`HEAD=d5b2387`，`backend_dirty=8`（V22 未提交改动）。13:35:21 开始重跑。

### 2.1 源码状态（V22）

- `HEAD=d5b2387`；`git status --short -- backend` = **8 项未提交改动**（V22 并行改动，非本任务修改）：
  - `NotificationPreference`、`NotificationPreferencesRequest/View`、`NotificationPreferenceMapper/Service`（5 个修改）
  - `backend/src/main/resources/db/migration/V22__notification_preferences_dnd_and_channels.sql`（新增）
  - `NotificationImportExportIntegrationTest`（修改）
  - `backend/src/test/java/com/healthcheck/service/NotificationDndWindowTest.java`（新增）
- `tests_dirty=0`；`frontend_dirty=6`（既有 UI 改动 + `pnpm-lock.yaml`，本任务未触碰）；V22 源码在 V22 全量/基准运行前后均保持 13:30:03，无运行中变更。

### 2.2 V22 全量测试（`backend-full-v22.log`）

```powershell
.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test
```

| 指标 | V21 基线（§1） | **V22 当前工作区** | 变化 |
| --- | ---: | ---: | ---: |
| 测试类 | 21 | **22** | +1 |
| 用例数 | 196 | **204** | **+8** |
| 失败 / 错误 / 跳过 | 0 / 0 / 0 | **0 / 0 / 0** | — |
| Maven 结果 | BUILD SUCCESS | **BUILD SUCCESS** | — |
| Maven Total time | 58.052 s | **54.544 s** | -3.508 s |
| 墙钟耗时 | 60.6 s | **56.3 s**（13:35:21–13:36:17） | -4.3 s |
| 退出码 | 0 | **0** | — |
| Flyway | V21（21 migrations） | **V22（Successfully applied 22 migrations）** | +1 migration |

- 日志：`backend-full-v22.log`（119,564 B）。
- 逐类差异（其余 20 个类与 V21 一致）：
  - `NotificationImportExportIntegrationTest`：15 → **17**（+2）；
  - 新增 `com.healthcheck.service.NotificationDndWindowTest`：**6**；
  - 20 个原有类用例数不变。**共 22 类 / 204 项**。
- 对 lead 提到的“196/198 差异”的说明：V22 实际为 **204 项**，不是 196/198；增量 8 项 = 通知导入导出集成 +2 + 新增通知 DND 窗口测试 6；未发现失败/跳过。

### 2.3 V22 性能基准（`backend-perf-v22.log` / `analytics-perf-5000-v22.json`）

```powershell
.\mvnw.cmd -B "-Dtest=AnalyticsPerformanceBenchmark" `
  "-DargLine=-Djdk.attach.allowAttachSelf=true -Dperf.report=../docs/evidence/final-freeze-20261228/analytics-perf-5000-v22.json" test
```

- 结果：**1 个基准测试通过（0 失败/0 错误/0 跳过），退出码 0**；Maven Total **02:30 min**（墙钟 **152.4 s**，13:36:23–13:38:55）；`[PERF] worst p95=472.2ms target=1000ms met=true`；`Successfully applied 22 migrations ... now at version v22`。
- 夹具/参数与 V21 相同：5,000 学生、81 班、162 批次、10,000 当前发布成绩（DEMO 5,000 + GB 5,000）、20,000 results、10,000 reports、10,000 aiAuditLog、400 PENDING 免测、0 APPROVED；**warmup=3 / measured=30 / queryIterations=10**；MockMvc 单线程顺序；夹具种子 75,186 ms。
- 环境（JSON）：Java 17.0.17 Oracle、Windows 11 10.0、MySQL 8.0.45、DB `health_check_test`、Spring profile `test`；`distinctDevDbTouched=false`。

**端到端延迟（V22，n=30/场景）**：

| 场景 | n | p50 (ms) | p95 (ms) | max (ms) | payload (B) |
| --- | ---: | ---: | ---: | ---: | ---: |
| **admin-overview:GB:CLASS（worst p95）** | 30 | 396.013 | **472.188** | 706.408 | 44,901 |
| admin-overview:GB:GRADE | 30 | 325.315 | 396.039 | 399.744 | 10,240 |
| admin-overview:GB:MAJOR | 30 | 362.217 | 441.194 | 444.733 | 10,337 |
| admin-overview:DEMO:CLASS | 30 | 225.499 | 280.920 | 322.289 | 32,885 |
| admin-overview:GB:CLASS:class81 | 30 | 146.852 | 173.820 | 183.179 | 8,985 |
| teacher-batch:GB:large-class(1000) | 30 | 90.853 | 109.857 | 113.313 | 3,314 |
| teacher-batch:DEMO:regular-class(50) | 30 | 14.906 | 19.588 | 20.842 | 1,976 |

- 最慢 Mapper 查询（n=10，p95）：`findItemStats` admin-overview:GB:CLASS **284.403 ms**；`findItemStats` admin-overview:DEMO:CLASS 113.855 ms；`findGroupStats(CLASS)` admin-overview:GB:CLASS 68.348 ms；共 34 条 mapper 计时。
- 产物：`backend-perf-v22.log`（20,463 B）、`analytics-perf-5000-v22.json`（21,604 B，含全部 samplesMs/payload/mapper 明细）。

**V21 → V22 基准对比**：

| 指标 | V21 | V22 | 说明 |
| --- | ---: | ---: | --- |
| worst p95 | 475.92 ms（GB:MAJOR） | **472.188 ms（GB:CLASS）** | 两轮均 ≤1000 ms；差 -3.73 ms 属单轮运行波动 |
| admin GB:CLASS p95 | 452.911 ms | 472.188 ms | +19.3 ms |
| admin GB:MAJOR p95 | 475.920 ms | 441.194 ms | -34.7 ms |
| teacher large-class p95 | 97.367 ms | 109.857 ms | +12.5 ms |
| 基准 Maven 耗时 | 02:48 | 02:30 | 夹具种子较快（87.4 s → 75.2 s） |

- 未发现相对 1000 ms 目标或 V21 基线的失败/显著回退；两轮均为单次样本，p95 属本机实测，不等同生产 SLA。

### 2.4 V22 测试库后状态

- 基准最后一次 `clean/migrate` 后：`health_check_test` Flyway **V22**、44 表、users **5,003**、classes **81**、batches **162**、tests **10,000**、results **20,000**、reports **10,000**、exemptions **400**（benchmark fixture 留存；未清理测试库，未触碰 `health_check`）。
- 全量测试阶段 V22 迁移日志确认 `Successfully applied 22 migrations ... now at version v22`。
- 运行期间/结束后未再启动 Maven/Surefire/E2E；`maven_surefire=0`、`e2e_scripts=0`（13:39 复核）。前端 Vite dev 5173（PID 7292）与 18080 dev 后端在跑（18080 PID 由 29076 变为 24816，为外部重启，本任务未触碰/未停）；所有测试与基准均只连接 `health_check_test`，测试库连接在 V21/V22 全量与基准前均确认 0。

---

## 3. 冻结口径与结论

- **V21 基线**：干净 `d5b2387` / V21，21 类 / 196 项，全 PASS；worst p95 475.92 ms。
- **V22 当前工作区**：在 `d5b2387` 上叠加 8 项未提交后端改动（含 V22 migration），后端静默 5 分钟后重跑；**22 类 / 204 项，全 PASS**；worst p95 **472.188 ms**；两者均满足 ≤1000 ms。
- **冻结提示**：V22 改动目前仍是未提交工作区改动（`backend_dirty=8`），并非新 commit；本任务是“只测不改”，未提交/未改源码。若最终冻结包含 V22，需在提交/冻结时 `git status --short -- backend` 仍为这 8 项（或提交后重新确认提交包含同等内容），因为本轮证据对应 **13:30:03 静默时的 V22 工作区源码**；若之后还有后端修改，需再次重跑。
- **并行边界**：本任务期间前端 dirty 由 6 增至 11（其他前端任务改动，非本任务；本任务只写 `docs/evidence/final-freeze-20261228/**`）；`tests/` 保持 dirty=0；`backend/` 保持 V22 的 8 项未提交改动且源码在 V22 运行窗口内未变。
- **未纳入/未验证**：真实外部模型、高德真实数据、物理打印/PDF、读屏/灰度/真机、RES 人工双评、决策门控项、生产 SLA；前端 UI/浏览器 E2E 不属本任务（由其他任务验证）。
- **证据清单**（均在 `docs/evidence/final-freeze-20261228/`）：
  - V21：`backend-full.log`、`backend-perf.log`、`analytics-perf-5000.json`；
  - V22：`backend-full-v22.log`、`backend-perf-v22.log`、`analytics-perf-5000-v22.json`；
  - 本说明：`backend-regression.md`。
