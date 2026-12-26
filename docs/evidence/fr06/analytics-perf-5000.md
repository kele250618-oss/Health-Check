# FR-06 性能基准：5,000 学生 / 10,000 条当前发布成绩（W4-A / task-6）

> 实测时间：2026-12-26 01:24（Asia/Shanghai）
> 原始数据：[analytics-perf-5000.json](analytics-perf-5000.json)（每次迭代的样本、载荷、mapper 查询耗时）
> 基准脚本：[backend/src/test/java/com/healthcheck/perf/AnalyticsPerformanceBenchmark.java](../../../backend/src/test/java/com/healthcheck/perf/AnalyticsPerformanceBenchmark.java)
> 结论：**最差 p95 = 329.9 ms ≤ 1,000 ms 目标，达标**；未新增索引、未修改 SQL 语义、未引入缓存。

## 1. 运行方式

```powershell
# 在 backend 目录；仅显式运行，默认 `mvn test` 不包含（类名不以 Test 结尾）
.\mvnw.cmd -B "-Dtest=AnalyticsPerformanceBenchmark" "-DargLine=-Djdk.attach.allowAttachSelf=true" `
  "-Dperf.report=../docs/evidence/fr06/analytics-perf-5000.json" test
```

可复现参数：`-Dperf.iterations=30`（测量次数，默认 30）、`-Dperf.warmup=3`（预热，默认 3）、
`-Dperf.queryIterations=10`（mapper 查询测量次数，默认 10）；本次使用默认值。
全量后端回归命令仍为：`.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test`（本次 **147 项通过**，性能基准未被默认套件执行）。

## 2. 环境与隔离

| 项目 | 值 |
| --- | --- |
| Java | Oracle JDK 17.0.17（`mvnw` 使用 `JAVA_HOME` 指定 JDK 17） |
| 操作系统 | Windows 11 10.0（本机） |
| 数据库 | MySQL 8.0.45，`127.0.0.1:3307` |
| 测试库 | `health_check_test`（启动时在 `@BeforeAll` 断言 `SELECT DATABASE() == health_check_test`） |
| 开发库 | `health_check` **未触碰**；18080 实例全程运行未停止 |
| 配置 | Spring profile `test`；未开启 `rewriteBatchedStatements`；未加缓存/预聚合 |
| 测量方式 | `MockMvc` 串行 GET 请求（安全过滤 → 控制器 → 服务 → SQL → JSON 序列化 → 审计写入）；`System.nanoTime` 包裹 `mockMvc.perform(...).andReturn()`，不含测试端解析 |
| 百分位 | nearest-rank：升序样本 `index = ceil(p*n) - 1`；p50/p95 基于同一组 30 个样本 |
| 准备耗时 | Flyway clean/migrate + 夹具写入 + `ANALYZE TABLE` = 75.9 s（不计入请求延迟）；整次基准 JUnit 用例耗时 138.2 s |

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
| `admin-overview:GB:CLASS`（ruleSetId=2&dimension=CLASS） | 5,000 | 81 组 / 9 项 / 4 等级 / 7 分段 | **309.9** | **329.9** | 337.4 | 309.3 | 44,901 |
| `admin-overview:GB:GRADE`（dimension=GRADE） | 5,000 | 4 组 / 9 项 / 4 等级 / 7 分段 | 293.0 | 321.7 | 330.6 | 295.6 | 10,240 |
| `admin-overview:GB:MAJOR`（dimension=MAJOR） | 5,000 | 4 组 / 9 项 / 4 等级 / 7 分段 | 294.3 | 325.0 | 335.8 | 297.6 | 10,336 |
| `admin-overview:DEMO:CLASS`（ruleSetId=1&dimension=CLASS） | 5,000 | 81 组 / 2 项 / 0 等级 / 5 分段 | 172.6 | 202.7 | 208.9 | 173.9 | 32,884 |
| `admin-overview:GB:CLASS&classId=81`（大班过滤） | 1,000 | 1 组 / 9 项 / 4 等级 / 7 分段 | 120.1 | 165.4 | 168.4 | 125.6 | 8,984 |
| `teacher-batch:GB:large-class(1000)`（batchId=1081） | 1,000 | 9 项 / 4 等级 / 7 分段 | 85.6 | 115.4 | 124.4 | 88.4 | 3,314 |
| `teacher-batch:DEMO:regular-class(50)`（batchId=1） | 50 | 2 项 / 0 等级 / 5 分段 | 10.4 | 12.7 | 14.2 | 10.4 | 1,976 |

- 所有场景 30 次测量均 200；响应校验：`ruleSet.code`、`sample.validPublished`/`totalStudents`/`pendingExemption`、`items` 数、等级数、`suppressed=false`、GB `passRate` 非空、DEMO `passRate=null` 且 note 含“未配置等级”，管理员分组均 `suppressed=false`、`groups` 数与夹具一致。
- 目标判定：`target.p95LimitMs = 1000`，`worstP95Ms = 329.905`，`met = true`。
- 载荷：最重为 GB 按班级（81 组 + 9 单项 + 治理与筛选选项）= 44,901 bytes（约 44 KB）；DEMO 按班级 32,884 bytes；教师 1,000 人大班 3,314 bytes。

## 5. Mapper 层查询耗时（直接调用生产 Mapper；2 次预热 + 10 次测量）

> 该耗时包含 JDBC 往返与 MyBatis 映射，不含 MVC/安全/JSON 序列化/审计写入。
> 下表为各场景 `avg (ms)`；完整 p50/p95/max 见 JSON 的 `mapperQueries`。

### 5.1 管理员 GB 按班级（最重场景）

| 查询 | 调用次数/请求 | avg (ms) | p95 (ms) |
| --- | ---: | ---: | ---: |
| `findItemStats` | 1 | **171.93** | 182.50 |
| `findGroupStats(CLASS)` | 1 | 37.37 | 39.86 |
| `findScoreBuckets` | 1 | 26.47 | 33.02 |
| `findGradeCounts` | 1 | 25.12 | 25.54 |
| `findRuleSetCoverage` | 1 | 24.00 | 25.80 |
| `findAiEventCounts` | 1 | 3.72 | 4.15 |
| `findReportStatusCounts` | 1 | 1.84 | 2.22 |
| `findLatestBatches` | 1 | 0.84 | 1.20 |
| `batchMapper.findAll` / `classMapper.findAll` / `ruleSetMapper.findAll` | 各 1 | 0.74 / 0.33 / 0.35 | ≤1.04 |
| **Mapper 合计（avg 近似）** | — | **≈ 292.7** | — |
| 端到端 avg | — | 309.3 | — |

### 5.2 管理员 DEMO 按班级

| 查询 | avg (ms) | p95 (ms) |
| --- | ---: | ---: |
| `findItemStats` | **67.67** | 75.85 |
| `findGroupStats(CLASS)` | 36.36 | 38.05 |
| `findScoreBuckets` | 24.33 | 25.56 |
| `findRuleSetCoverage` | 22.78 | 25.28 |
| `findAiEventCounts` | 3.55 | 4.45 |
| `findReportStatusCounts` | 2.05 | 2.48 |
| `findLatestBatches` | 0.91 | 1.38 |
| `batchMapper.findAll` / `classMapper.findAll` / `ruleSetMapper.findAll` | 0.51 / 0.38 / 0.22 | ≤0.82 |
| **Mapper 合计（avg 近似）** | **≈ 158.8** | — |
| 端到端 avg | 173.9 | — |

### 5.3 教师批次

| 场景 | 主要查询 avg (ms) | 其他查询 avg (ms) | Mapper 合计 avg | 端到端 avg |
| --- | --- | --- | ---: | ---: |
| GB 大班（1,000 人） | `findItemStats` 39.82；`findGroupStats` 8.19；`findScoreBuckets` 6.04；`findGradeCounts` 5.87 | `batch/class/ruleSet` 按 id 查询 0.21 / 0.15 / 0.32 | ≈ 60.6 | 88.4 |
| DEMO 常规班（50 人） | `findItemStats` 1.98；`findGroupStats` 0.98；`findScoreBuckets` 0.73 | `batch/class/ruleSet` 按 id 查询 0.25 / 0.23 / 0.20 | ≈ 4.4 | 10.4 |

**瓶颈观察**：GB 场景 `findItemStats` 单条 SQL 占 Mapper 合计约 58%（171.9/292.7 ms），与其余 SQL 合计（约 120 ms）及 MVC/序列化/审计写入（约 16 ms）共同构成 ~310 ms 端到端；DEMO 场景 `findItemStats` 占约 43%。`findItemStats` 的耗时来自对 5,000 条 tests × 2 条 results × 9 个单项（含 `n=0` 的缺测项）做分组、聚合与排序；现有索引（`tests` 的 `(batch_id, ...)` / `rule_set_id`、`results` 的 `(test_id, item_code)`）已使其在目标内，**本次未新增索引或改写 SQL**。

## 6. 结论、限制与建议

- **达标**：全部 7 个场景 p95 均 ≤ 329.9 ms，低于 1,000 ms 目标；管理员 5,000 人/10,000 条最重场景 p95 329.9 ms、max 337.4 ms；教师 1,000 人大班 p95 115.4 ms。
- **未做优化**：未新增数据库迁移/索引，未改查询语义，未引入缓存或预聚合；因此本结果可作为当前实现的基线。
- **后续建议（达到更大规模时再评估，不要现在盲目加索引）**：
  - 若学生/成绩规模扩大到 10 倍或并发明显增加，优先针对 `findItemStats` 评估覆盖索引或预聚合（例如按 `(batch_id, item_code, points)` 汇总）；当前 `findItemStats` 已占 GB 场景约 58% SQL 时间。
  - `findGradeCounts` / `findScoreBuckets` / `findRuleSetCoverage` 各约 22~26 ms，可评估 `(batch_id, is_current, status, total)` 类复合索引或物化聚合；当前无必要。
  - 若管理员频繁按同一规则版本/学期刷新，可考虑短时缓存（带 `generatedAt` 与发布/更正失效），但本次按“不缓存、不伪装实时”保留直查。
- **限制**：
  - 单线程顺序 MockMvc 请求，不是并发吞吐或网络/TLS/反向代理压测；数值是本机实测，不是生产 SLA 承诺。
  - 合成夹具的 GB 成绩只有 `run50`/`jump` 两条明细，其余单项为缺测；虽然覆盖了 `n=0`/`missing` 聚合路径，但完整 9 项都有成绩时 `findItemStats` 的聚合行数会更多，实际耗时应以生产数据复测为准。
  - 管理员 `dimension=CLASS` 时每个班级仅取所选规则版本下最新批次（按现有业务口径），因此聚合 5,000 条/规则版本，而规则版本覆盖扫描全部 10,000 条当前发布成绩。
  - 性能基准类名不以 `Test` 结尾，默认 `mvn test` 不执行；需要显式 `-Dtest=AnalyticsPerformanceBenchmark`（见第 1 节）。
