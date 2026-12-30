# FR-06 性能基准：5,000 学生 / 10,000 条当前发布成绩（W4-A / task-6；H-03 复测 / task-7）

> 实测时间：2026-12-27 02:19:15–02:22:06（Asia/Shanghai；JSON `generatedAt` = 2026-12-27T02:21:05）
> 代码基线：base commit `a3b0ba9`；本次运行在 H-04b 冻结提交 `bcbde21`（2026-12-27 02:18:06）之后执行，`backend/src`、`backend/pom.xml` 与 `bcbde21` 无差异（`git diff bcbde21 -- backend/src backend/pom.xml` 为空），该冻结提交已包含原工作区未提交的 `GrowthIntegrationTest` 日期夹具修复；本次运行未提交 git。
> 原始数据：[analytics-perf-5000.json](analytics-perf-5000.json)（每次迭代的样本、载荷、mapper 查询耗时；已由本次运行覆盖写入）
> 完整运行日志：[.runtime/logs/h03-perf-20261227-0219.log](../../../.runtime/logs/h03-perf-20261227-0219.log)
> 基准脚本：[backend/src/test/java/com/healthcheck/perf/AnalyticsPerformanceBenchmark.java](../../../backend/src/test/java/com/healthcheck/perf/AnalyticsPerformanceBenchmark.java)
> 结论：**最差 p95 = 469.0 ms ≤ 1,000 ms 目标，7 个场景全部达标**；未新增索引、未修改 SQL 语义、未引入缓存。**本次运行窗口存在并行活动（A17 浏览器探针与前端 pnpm 写盘，见 §6.1），未获得连续 60 s 静默窗口故未复跑，采用首轮实测值**；旧值 329.9 ms（12-26）与 398.5 ms（12-27 00:53）仅作历史参考，不冒充当前值。

## 1. 运行方式

```powershell
# 在 backend 目录；仅显式运行，默认 `mvn test` 不包含（类名不以 Test 结尾）
.\mvnw.cmd -B "-Dtest=AnalyticsPerformanceBenchmark" "-DargLine=-Djdk.attach.allowAttachSelf=true" `
  "-Dperf.report=../docs/evidence/fr06/analytics-perf-5000.json" test
```

可复现参数：`-Dperf.iterations=30`（测量次数，默认 30）、`-Dperf.warmup=3`（预热，默认 3）、
`-Dperf.queryIterations=10`（mapper 查询测量次数，默认 10）；本次使用默认值。
本次运行前核对：最近全量后端回归为 2026-12-27 02:14 的 **155/155 通过**（根目录 `taskH-backend-full.log`，02:14:04 结束），之后无新的 taskH/taskF 测试日志；端口 18090/18091 未监听；`health_check_test` 运行前 0 个活动连接；未并行运行其他 Maven 测试。运行期间仅执行本基准 1 个 JUnit 用例（154.4 s）。
全量后端回归命令仍为：`.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test`（性能基准未被默认套件执行）。

## 2. 环境与隔离

| 项目 | 值 |
| --- | --- |
| Java | Oracle JDK 17.0.17（`mvnw` 使用 `JAVA_HOME` 指定 JDK 17） |
| 操作系统 | Windows 11 10.0（本机，32 逻辑核） |
| 数据库 | MySQL 8.0.45，`127.0.0.1:3307`（日志 `Database: jdbc:mysql://127.0.0.1:3307/health_check_test`） |
| 测试库 | `health_check_test`（启动时在 `@BeforeAll` 断言 `SELECT DATABASE() == health_check_test`；本次先 Flyway clean，再重新应用 V1～V14 共 14 个迁移） |
| 开发库 | `health_check` **未触碰**；18080 实例全程运行未停止；5173 前端运行中（并行 A17 探针使用，见 §6.1） |
| 配置 | Spring profile `test`；未开启 `rewriteBatchedStatements`；未加缓存/预聚合 |
| 测量方式 | `MockMvc` 串行 GET 请求（安全过滤 → 控制器 → 服务 → SQL → JSON 序列化 → 审计写入）；`System.nanoTime` 包裹 `mockMvc.perform(...).andReturn()`，不含测试端解析 |
| 百分位 | nearest-rank：升序样本 `index = ceil(p*n) - 1`；p50/p95 基于同一组 30 个样本 |
| 准备耗时 | Flyway clean/migrate + 夹具写入 + `ANALYZE TABLE` = 76.4 s（JSON `seedMillis` = 76,385，不计入请求延迟）；整次基准 JUnit 用例耗时 154.4 s；Maven 总耗时 02:46 |
| 运行环境 | 测量窗口非完全静默：与 A17 Playwright 探针、前端 pnpm 写盘等并行活动重叠（详见 §6.1），结果按首轮实测保留 |

## 3. 合成夹具（仅写入 health_check_test）

| 数据 | 数量 | 说明 |
| --- | ---: | --- |
| 学生 | 5,000 | 80 个常规班 × 50 人 + 1 个大班（classId=81）× 1,000 人；性别/年级交替分布 |
| 班级 | 81 | 4 个学年 × 4 个专业组合（`MAJOR`/`YEAR`/`GRADE` 分组各 4 组） |
| 批次 | 162 | 每班 2 个已打开批次：DEMO_2024 + GB_2014，均使用同一学期 |
| 当前发布成绩（tests） | 10,000 | `is_current=1 AND status='PUBLISHED'`；DEMO 5,000 + GB 5,000（每名学生各 1 条） |
| 成绩明细（results） | 20,000 | 每条当前发布成绩含 `run50`、`jump` 两条有效得分；GB 其余单项在夹具中为缺测（覆盖 `n=0`/`missing` 路径） |
| 报告（reports） | 10,000 | 7,000 COMPLETED / 1,000 FALLBACK / 1,000 PENDING / 1,000 SUPERSEDED |
| AI 审计（ext_ai_audit_log） | 10,000 | 6,000 LLM_CALL / 3,000 FALLBACK_RULE / 500 CONFLICT_DETECTED / 500 MANUAL_REVIEW |
| 免测（exemptions） | 400 PENDING | 常规班每批 2 人、大班每批 40 人；**无 APPROVED 免测**，故各规则版本 `validPublished = 5,000` |
| 有效样本 | 5,000 / 规则版本 | 待审核免测不减少有效样本；与口径 `validPublished` 一致 |

> 夹具刻意让 **5,000 名学生 × 2 个当前发布批次 = 10,000 条当前发布成绩**，同时产生 20,000 条 results；
> 管理员按规则版本查看时取每班最新批次，聚合 5,000 条当前发布成绩、81 个分组；规则版本覆盖统计扫描全部 10,000 条。
> 5,000 名学生只在 `health_check_test` 中；未污染 `health_check`，也未读取/写入真实个人数据。

## 4. 端到端延迟与载荷（3 次预热 + 30 次测量）

| 场景 | 有效样本 | 分组/单项 | p50 (ms) | p95 (ms) | max (ms) | avg (ms) | 载荷 (bytes) |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| `admin-overview:GB:CLASS`（ruleSetId=2&dimension=CLASS） | 5,000 | 81 组 / 9 项 / 4 等级 / 7 分段 | **361.0** | **441.7** | 451.5 | 377.8 | 44,901 |
| `admin-overview:GB:GRADE`（dimension=GRADE） | 5,000 | 4 组 / 9 项 / 4 等级 / 7 分段 | 374.0 | 437.3 | 449.9 | 370.9 | 10,239 |
| `admin-overview:GB:MAJOR`（dimension=MAJOR） | 5,000 | 4 组 / 9 项 / 4 等级 / 7 分段 | 383.0 | 469.0 | 469.9 | 386.6 | 10,337 |
| `admin-overview:DEMO:CLASS`（ruleSetId=1&dimension=CLASS） | 5,000 | 81 组 / 2 项 / 0 等级 / 5 分段 | 241.4 | 297.5 | 307.8 | 248.2 | 32,885 |
| `admin-overview:GB:CLASS&classId=81`（大班过滤） | 1,000 | 1 组 / 9 项 / 4 等级 / 7 分段 | 117.2 | 152.1 | 156.6 | 119.4 | 8,985 |
| `teacher-batch:GB:large-class(1000)`（batchId=1081） | 1,000 | 9 项 / 4 等级 / 7 分段 | 72.2 | 89.7 | 89.7 | 72.6 | 3,314 |
| `teacher-batch:DEMO:regular-class(50)`（batchId=1） | 50 | 2 项 / 0 等级 / 5 分段 | 10.2 | 13.0 | 13.0 | 10.1 | 1,976 |

- 所有场景 30 次测量均 200；响应校验：`ruleSet.code`、`sample.validPublished`/`totalStudents`/`pendingExemption`、`items` 数、等级数、`suppressed=false`、GB `passRate` 非空、DEMO `passRate=null` 且 note 含“未配置等级”，管理员分组均 `suppressed=false`、`groups` 数与夹具一致。
- 目标判定：`target.p95LimitMs = 1000`，`worstP95Ms = 469.009`（`admin-overview:GB:MAJOR`），`met = true`。
- 载荷：最重为 GB 按班级（81 组 + 9 单项 + 治理与筛选选项）= 44,901 bytes（约 44 KB）；DEMO 按班级 32,885 bytes；教师 1,000 人大班 3,314 bytes。
- 本次 7 个场景 p50/p95 整体高于 2026-12-26 轮次（旧 worst p95 329.9 ms）；按首轮实测保留，不在无静默窗口时重测挑低值，环境说明见 §6.1。

## 5. Mapper 层查询耗时（直接调用生产 Mapper；2 次预热 + 10 次测量）

> 该耗时包含 JDBC 往返与 MyBatis 映射，不含 MVC/安全/JSON 序列化/审计写入。
> 下表为各场景 `avg (ms)`；完整 p50/p95/max 见 JSON 的 `mapperQueries`。

### 5.1 管理员 GB 按班级（最重场景）

| 查询 | 调用次数/请求 | avg (ms) | p95 (ms) |
| --- | ---: | ---: | ---: |
| `findItemStats` | 1 | **240.53** | 257.13 |
| `findGroupStats(CLASS)` | 1 | 50.47 | 64.65 |
| `findScoreBuckets` | 1 | 36.38 | 39.56 |
| `findGradeCounts` | 1 | 35.61 | 39.25 |
| `findRuleSetCoverage` | 1 | 34.32 | 40.79 |
| `findAiEventCounts` | 1 | 4.33 | 5.10 |
| `findReportStatusCounts` | 1 | 3.23 | 3.52 |
| `findLatestBatches` | 1 | 1.14 | 1.33 |
| `batchMapper.findAll` / `classMapper.findAll` / `ruleSetMapper.findAll` | 各 1 | 0.78 / 0.41 / 0.42 | ≤1.11 |
| **Mapper 合计（avg 近似）** | — | **≈ 407.6** | — |
| 端到端 avg | — | 377.8 | — |

> 本次 Mapper 合计（≈ 407.6 ms）高于端到端 avg（377.8 ms）。两者是不同测量阶段（端到端先测、Mapper 后测），后段受主机并发负载/IO 波动影响，不应直接相减；历史轮次为 292.7 vs 309.3。该差异一并计入 §6.1 的并发干扰说明。

### 5.2 管理员 DEMO 按班级

| 查询 | avg (ms) | p95 (ms) |
| --- | ---: | ---: |
| `findItemStats` | **84.36** | 97.37 |
| `findGroupStats(CLASS)` | 48.11 | 57.17 |
| `findScoreBuckets` | 28.54 | 30.87 |
| `findRuleSetCoverage` | 30.56 | 35.46 |
| `findAiEventCounts` | 4.67 | 6.07 |
| `findReportStatusCounts` | 3.18 | 3.44 |
| `findLatestBatches` | 0.94 | 1.16 |
| `batchMapper.findAll` / `classMapper.findAll` / `ruleSetMapper.findAll` | 0.68 / 0.65 / 0.32 | ≤3.03 |
| **Mapper 合计（avg 近似）** | **≈ 202.0** | — |
| 端到端 avg | 248.2 | — |

### 5.3 教师批次

| 场景 | 主要查询 avg (ms) | 其他查询 avg (ms) | Mapper 合计 avg | 端到端 avg |
| --- | --- | --- | ---: | ---: |
| GB 大班（1,000 人） | `findItemStats` 46.81；`findGroupStats` 8.48；`findScoreBuckets` 6.15；`findGradeCounts` 6.21 | `batch/class/ruleSet` 按 id 查询 0.24 / 0.22 / 0.32 | ≈ 68.4 | 72.6 |
| DEMO 常规班（50 人） | `findItemStats` 2.53；`findGroupStats` 0.93；`findScoreBuckets` 0.69 | `batch/class/ruleSet` 按 id 查询 0.33 / 0.23 / 0.33 | ≈ 5.0 | 10.1 |

**瓶颈观察**：GB 场景 `findItemStats` 单条 SQL 占 Mapper 合计约 59%（240.5/407.6 ms），DEMO 场景占约 42%（84.4/202.0 ms）；其余 SQL 与 MVC/序列化/审计写入共同构成端到端。`findItemStats` 的耗时来自对 5,000 条 tests × 2 条 results × 9 个单项（含 `n=0` 的缺测项）做分组、聚合与排序；现有索引（`tests` 的 `(batch_id, ...)` / `rule_set_id`、`results` 的 `(test_id, item_code)`）已使其在目标内，**本次未新增索引或改写 SQL**。本次各查询 avg 较 2026-12-26 轮次普遍升高（如 `findItemStats` 171.93 → 240.53 ms），SQL、索引、代码与数据规模均未变化，属于本机运行环境/负载差异，不能据此声称 SQL 退化。

## 6. 结论、限制与建议

### 6.1 本次运行环境与并发说明（重要）

- **运行窗口**：2026-12-27 02:19:15–02:22:06（Asia/Shanghai），仅运行 `AnalyticsPerformanceBenchmark` 1 个用例；`health_check_test` 断言通过，Flyway clean + 14 个迁移，开发库 `health_check` 未触碰。
- **开跑前检查**：最近 taskH/taskF 日志为 02:14（155/155，02:14:04 结束），无更新的 Maven 测试日志；端口 18090/18091 未监听；`health_check_test` 0 连接；未并行运行其他 Maven 测试或针对 `health_check_test` 的 E2E。
- **窗口内并行活动**：测量期间检测到 A17 界面/可访问性探针（`docs/evidence/a17/_probe*.mjs`，Playwright + Edge 无头浏览器）自 02:19:42 起持续运行至 02:22:44，之后 02:25:06、02:26:41 仍在写入；探针访问 5173 前端与 18080 后端并截图。另有 02:19:08–02:19:12 pnpm store 写入、02:20:38 `frontend/pnpm-lock.yaml` 变更。主机 32 逻辑核，采样 CPU 约 10%–30%，未饱和但并非静默；MySQL 共享同一主机磁盘/CPU，可能影响延迟。
- **处理**：首轮 469.0 ms 仍满足 ≤1,000 ms；为排除干扰曾计划在连续 60 s 静默窗口复跑，但截至 02:27 前探针仍持续写入（02:25:06、02:26:41 均有新文件/连接），未出现 60 s 静默窗口；按 Lead 裁决**不再等待、不新开复跑**，以首轮实测值落盘，不编造更低结果。
- **历史值（仅作参考，不冒充当前）**：
  - 2026-12-26 01:25（上一版本报告，commit `a3b0ba9` 中可查）：worst p95 = **329.9 ms**（`admin-overview:GB:CLASS`，p50 309.9 / max 337.4），其余场景 p95 12.7～325.0 ms；整次 JUnit 138.2 s、准备 75.9 s。
  - 2026-12-27 00:53（根目录 `taskF-backend-test2.log`，仅日志、未写报告）：worst p95 = **398.5 ms**，达标。
  - 本次 2026-12-27 02:19–02:22：worst p95 = **469.0 ms**，达标；较历史两轮偏高，可能与窗口内并行负载有关，无法从单轮中分离负载影响与正常波动。旧 JSON 已被本次结果覆盖，历史 JSON 可在 git 历史 `a3b0ba9` 中查看。

### 6.2 结论与建议

- **达标**：全部 7 个场景 p95 均 ≤ 469.0 ms，低于 1,000 ms 目标；管理员 5,000 人/10,000 条最重场景为 GB `MAJOR` p95 469.0 ms、max 469.9 ms（GB `CLASS` p95 441.7 ms、max 451.5 ms）；教师 1,000 人大班 p95 89.7 ms、max 89.7 ms。
- **未做优化**：未新增数据库迁移/索引，未改查询语义，未引入缓存或预聚合；因此本结果可作为当前实现的基线。
- **后续建议（达到更大规模时再评估，不要现在盲目加索引）**：
  - 若学生/成绩规模扩大到 10 倍或并发明显增加，优先针对 `findItemStats` 评估覆盖索引或预聚合（例如按 `(batch_id, item_code, points)` 汇总）；当前 `findItemStats` 已占 GB 场景约 59% SQL 时间。
  - `findGradeCounts` / `findScoreBuckets` / `findRuleSetCoverage` 各约 28～36 ms，可评估 `(batch_id, is_current, status, total)` 类复合索引或物化聚合；当前无必要。
  - 若管理员频繁按同一规则版本/学期刷新，可考虑短时缓存（带 `generatedAt` 与发布/更正失效），但本次按“不缓存、不伪装实时”保留直查。
  - 建议在确认无并行探针/构建/压测的静默窗口补测一轮，作为论文与答辩引用值；补测时沿用同一命令、同一隔离库与相同数据规模。
- **限制**：
  - 单线程顺序 MockMvc 请求，不是并发吞吐或网络/TLS/反向代理压测；数值是本机实测，不是生产 SLA 承诺；本次测量窗口有并行活动（§6.1）。
  - 合成夹具的 GB 成绩只有 `run50`/`jump` 两条明细，其余单项为缺测；虽然覆盖了 `n=0`/`missing` 聚合路径，但完整 9 项都有成绩时 `findItemStats` 的聚合行数会更多，实际耗时应以生产数据复测为准。
  - 管理员 `dimension=CLASS` 时每个班级仅取所选规则版本下最新批次（按现有业务口径），因此聚合 5,000 条/规则版本，而规则版本覆盖扫描全部 10,000 条当前发布成绩。
  - 性能基准类名不以 `Test` 结尾，默认 `mvn test` 不执行；需要显式 `-Dtest=AnalyticsPerformanceBenchmark`（见第 1 节）。
  - 本次端到端与 Mapper 两个阶段分别测量，Mapper 合计（≈407.6 ms）高于端到端 avg（377.8 ms），不能视为严格可加；以端到端全场景 p50/p95/max 与 `target.worstP95Ms` 为达标判据。
