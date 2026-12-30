# FR-06 统计分析与可视化：执行计划与工作量分配

依据：`docs/功能实现调研与需求分析及图形可视化优化研究.md` 第 3.3、4.2～4.6、6.1～6.2 节。

本轮执行 **阶段 0（口径与基线）+ 阶段 1（学生与教师核心，P1）+ 阶段 2 核心（管理员/导出/审计/性能基准）**；阶段 3（论文图形）由并行任务开始重绘，审计规程确认仍保留为后续，不把后续内容写成已完成。

> 执行状态（2026-12-26 历史记录；H-03 后冻结时点基线 `bcbde21` 见 `docs/需求实现文档.md` §1：V14/39 表、17 类 155 项、29 文件 124 项、`browser_flow` 25/25（02:04）、00:53 独立日志 398.5 ms（329.9 历史；post-freeze 02:21 重跑 469.009 ms 未提交、待 H-04c（H-04c 审计：post-freeze 工作区前端 32/138、品牌 FitInsight、H-02 证据为更名前旧品牌截图/日志、性能 469.009 ms 含并行负载，不作冻结基线）））：W1、W2、W3 已完成；W4 核心、W4-A 性能基准与 W4-B 已完成（管理员聚合接口、管理员分析页、教师/管理员 CSV/PNG/打印、统计访问审计与管理员小样本审计字段、管理员页组件测试、5,000 人/10,000 条 p95 基准）；W4-C 文档与定向浏览器 smoke 已落地，完整 `browser_flow.mjs` 回归未执行；W5 已开始论文图形重绘。实际后端为 **147 项测试全部通过**（另有独立性能基准 p95 329.9 ms），前端为 **20 个测试文件、83 项全部通过**，前端 typecheck 与生产构建通过。A16 当前范围已验收（趋势子项待 R04）；A17 部分验证（物理打印/读屏/灰度/完整浏览器回归待补）。
>
> 后续未完成项已拆分到 `docs/FR-06_未完成功能需求与验收.md`（R01～R11 与 AI 接手提示词）；本文件保留为执行计划与工作量分配记录。

## 1. 工作量分配

| 编号 | 任务 | 主要交付 | 执行人 | 估算 | 任务板 | 状态 |
| --- | --- | --- | --- | ---: | --- | --- |
| W1 | 后端 P1：服务端聚合、规则版本/等级口径、小样本抑制、学生等级刻度、测试 | `/api/v1/analytics/teacher/batches/{batchId}`；`StudentTestDetailResponse.levelInfo`；接口/权限/口径测试 | `backend-stats` | 2.0 人天 | `task-1` | 已完成；147 项后端测试通过 |
| W2 | 前端 P1：教师班级/批次看板、学生成绩等级带与缺测/趋势提示、EChart 无障碍与数据表 | 教师分析页面与路由；学生端图表增强；EChart 短/长描述与数据表；组件/页面测试 | `frontend-viz` | 2.0 人天 | `task-2` | 已完成；20 文件/83 项前端测试通过 |
| W3 | 阶段 0：口径与基线固化、接口契约、文档、集成与构建验证 | 口径说明；契约；README/API/progress 同步；构建与测试记录 | `lead` | 1.0 人天 | `task-3` | 已完成；后端 147、前端 20 文件/83 项通过 |
| W4 | 阶段 2：管理员全局分析、规则版本覆盖、模型/数据质量、CSV/PNG/打印、性能基准 | 管理员聚合接口、管理员分析页、CSV/PNG/打印、审计、组件测试与性能基准已落地；A16 当前范围已验收（趋势子项待 R04），A17 部分验证 | 并行任务 + `backend-stats` + `frontend-viz` + `lead` | 3～5 人天 | `task-4`（子任务 6～8） | 已完成（A17 物理打印/读屏/灰度/完整浏览器回归待补） |
| W4-A | 性能基准与管理审计：5,000 人/10,000 条 p95、管理员小样本审计、A16 测试 | 审计日志断言与 A16 用例、5,000 学生/10,000 条基准与 p95 报告已落地；管理员最差 p95 329.9 ms（目标 ≤1,000 ms） | `backend-stats` | 1.5 人天 | `task-6` | 已完成 |
| W4-B | PNG 导出、管理员页组件测试、打印/无障碍收尾 | EChart 逐图 PNG、ECharts `beforeprint` 展开数据表、管理员导出/筛选/无障碍 Vitest、构建 | `frontend-viz` | 1.0 人天 | `task-7` | 已完成 |
| W4-C | 阶段 2 集成回归：浏览器/接口核查、文档、证据 | 接口与截图证据、管理员 mock 6 人响应下 5 图 PNG/CSV 下载与打印核查、README/API/progress 已同步；完整 `browser_flow` 未执行 | `lead` | 0.5 人天 | `task-8` | 已完成（完整 `browser_flow` 因需全新开发库而未跑） |
| W5 | 阶段 3：论文图形重绘、数字统一、答辩材料 | 已完成 5 图（2-1/2-2/3-1/4-1/4-2）；ER、部署/证据、学生/教师分析图、全仓数字统一、答辩材料待补 | `lead`（并行产出 5 图） | 2～3 人天 | `task-5` | 进行中 |
| 合计 | 历史计划口径：W1～W3 本轮 5 人天；W4/W5 另计 |  |  | 5 人天（历史） |  |  |

## 2. 本轮接口契约

> 说明：任务启动时后端已出现并行的 `AnalyticsResponse` / `AdminAnalyticsResponse` / `AnalyticsMapper(.xml)` / `RuleLevelService` / `RuleLevelInfo` / `AnalyticsService` / `AnalyticsController` 文件（00:43～00:44 已落地）。为不重复造轮子，以下契约以这份现有实现为准，已同步给后端/前端执行人。

### 2.1 教师批次分析

实际路径：`GET /api/v1/analytics/teacher/batches/{batchId}`（`AnalyticsController`）；管理员：`GET /api/v1/analytics/admin/overview`。沿用 `AccessService.requireStaffBatchAccess` 的对象级权限（教师仅授权班级，管理员按既有治理范围），返回 `AnalyticsResponse`：

```json
{
  "scope": { "role": "TEACHER", "classId": 1, "className": "25计科专本7班", "batchId": 1, "batchName": "2026 秋季演示批次", "term": "2026-2027-1" },
  "ruleSet": {
    "id": 1, "code": "DEMO_2024", "name": "DEMO 演示规则", "version": 1, "demo": true,
    "levelInfo": { "levelsEnabled": false, "maxTotal": 100.0, "gradeBands": [] }
  },
  "generatedAt": "2026-12-26T00:40:00",
  "sample": { "totalStudents": 7, "exempt": 1, "pendingExemption": 0, "expected": 6, "tested": 6, "validPublished": 6, "pendingMakeup": 0 },
  "metrics": {
    "completionRate": { "value": 1.0, "numerator": 6, "denominator": 6 },
    "passRate": null, "goodRate": null, "excellentRate": null, "failRate": null,
    "averageTotal": 82.5, "note": "该规则版本未配置等级"
  },
  "distributions": {
    "grades": [],
    "scoreBands": [ { "name": "0–59.9", "count": 0, "ratio": 0.0 } ]
  },
  "items": [
    { "itemCode": "run50", "itemName": "50 米跑", "unit": "s", "applicable": 6, "n": 6, "missing": 0, "averagePoints": 82.5, "passRate": { "value": 0.8333, "numerator": 5, "denominator": 6 } }
  ],
  "suppressed": false,
  "suppressionReason": null,
  "dataQuality": { "students": 7, "missingSex": 0, "missingGrade": 1 },
  "notes": []
}
```

口径：

- 只取当前发布版（`is_current=1 AND status='PUBLISHED'`），且排除已批准免测；不混入草稿、已评分、已复核或归档；
- `sample.validPublished` = 当前发布版中总分非空的学生数；`sample` 与 `BatchStats` 的口径保持一致；
- 有效样本 `<5` 时 `suppressed=true`，`metrics`/`distributions`/`items` 置空（`null` 或空数组，按现有 `AnalyticsResponse` 语义），前端显示“样本不足，已隐藏”，不得用 0% 代替无数据；
- `levelInfo.levelsEnabled` 仅当规则版本 `formalConfig.grades` 非空时为 true；DEMO 无等级时不返回优秀率/良好率/等级构成；`maxTotal` 取 `formalConfig.cap`，无配置时 100；
- `items` 的分母为“该项适用且已有有效得分的学生数”（`n`），`applicable` 为该分组规则配置了该项目的学生数，`missing` 为适用但缺测人数；缺测不补 0；`passRate` 为单项得分 ≥60 的比例；
- 不返回学生姓名、学号、个人排名或个人明细。

### 2.2 学生成绩详情等级刻度

实际字段：在既有 `GET /api/v1/me/tests/{id}` 的 `StudentTestDetailResponse` 增加 `levelInfo`，类型复用 `RuleLevelInfo`：

```json
"levelInfo": {
  "levelsEnabled": true,
  "maxTotal": 120.0,
  "gradeBands": [
    { "name": "优秀", "minTotal": 90.0 },
    { "name": "良好", "minTotal": 80.0 },
    { "name": "及格", "minTotal": 60.0 },
    { "name": "不及格", "minTotal": 0.0 }
  ]
}
```

`DEMO_2024` 无等级配置时 `levelsEnabled=false`、`gradeBands=[]`、`maxTotal=100`；学生端不得显示优秀率/等级带，仅显示总分与“该规则版本未配置等级”。

## 3. 验收映射（本轮）

- A13：DEMO 无等级不显示优秀率；小样本隐藏；缺测不补 0；缺性别/年级单列；
- A14：学生端等级带仅在有等级时显示；不可比历史记录不连线；
- A15：教师授权/未授权/小样本；无个人排名；管理员聚合不返回明细；
- A16：当前范围（管理员治理聚合/规则版本覆盖/模型质量/无个人明细）已验收，趋势子项待 R04；A17：PNG/CSV/打印、数据表、定向 390px 与性能基准已验证；教师导出自动化、完整浏览器、物理打印/屏幕阅读器/灰度/200% 未验证，A17 仅部分完成。

## 4. 约束

- 不修改现有评分算法、成绩状态机、数据库迁移、演示数据与既有接口字段语义；
- 新增接口与字段向后兼容；既有 134 项后端测试与 34 项前端测试不得回归；
- 前端沿用设计令牌与 `EChart.vue`，补充短/长描述与数据表回退；
- 所有统计数字由服务端计算，不调用模型生成。

## 5. 本轮执行结果（2026-12-26）

| 项目 | 结果 |
| --- | --- |
| 后端测试 | `.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test` → 147 tests, 0 failures, 0 errors |
| 后端打包 | 临时副本构建 fat jar 后复制回 `backend/target`（18080 运行时 Windows 锁 jar，标准目录 package 会失败；已记录） |
| 性能基准 | 独立 `AnalyticsPerformanceBenchmark`（不进入默认 `mvn test`）→ 5,000 学生/10,000 条当前发布成绩；管理员 GB 按班级最差 **p95 329.9 ms**，教师 1,000 人大班 p95 115.4 ms（目标 ≤1,000 ms）；证据 `docs/evidence/fr06/analytics-perf-5000.{json,md}` |
| 前端类型检查 | `npm run typecheck` 通过 |
| 前端测试 | `npm test -- --run` → 20 files / 83 tests passed |
| 前端构建 | `npm run build` 通过（TEMP 指向工作区临时目录） |
| 接口实测 | teacher1 批次 4 返回 200（DEMO 小样本 suppressed=true）；teacher2 未授权 403；student_a 详情 levelInfo 正常；admin overview 返回 200；教师/管理员统计访问与管理员小样本审计字段已由自动化测试覆盖；证据 `docs/evidence/fr06/*.json` |
| 浏览器 E2E | 定向无头 Edge smoke：教师分析页小样本隐藏、无实际排名、1280/390px 无横向溢出、无控制台业务错误；学生首页 DEMO 显示未配置等级；管理员分析页（真实开发库抑制态）标题/治理区/抑制提示/CSV 入口可见，1280/390px 无横向溢出；管理员非抑制态用 6 人 GB_2014 路由拦截响应验证：5 个 PNG 按钮均触发下载，文件名含图表名/规则版本/范围/时间，CSV 下载成功，数据表无姓名/学号/排名列，1280/390px 无横向溢出、无控制台错误（截图 `admin-analytics-1280.png` 为 mock 响应）；未运行完整 `browser_flow.mjs`，未做全站键盘/读屏/灰度/物理打印 |

文件与实现细节见 `docs/progress.md` 第 30 节、`docs/api.md` 第 13 节；测试证据来自本轮实际命令输出。阶段 2 核心已实现（含 PNG/CSV/打印、审计与 5,000 人/10,000 条性能基准），审计规程确认、完整 `browser_flow.mjs` 回归与阶段 3 论文图形体系仍在后续执行。
