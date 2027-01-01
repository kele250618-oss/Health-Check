# 测试记录

> **冻结时点（commit `bcbde21`，2026-12-27 02:18:06；非最终工作区冻结，post-freeze 并行改动待 H-04c）**：**H-04c 审计（integrator，02:36）**：post-freeze 工作区前端 32 文件 138 项、typecheck/build 通过；品牌 FitInsight；新增公告弹层/约束说明弹窗；H-02 的 30 张截图与 `browser-flow-latest.log` 为更名前旧品牌、尚未重跑；性能 02:21 报告 469.009 ms（含并行负载）、398.5 ms 为冻结时点独立日志、329.9 ms 历史；H-04c 未提交，均不作最终基线。H-04b 冻结前后端 17 类 155 项（02:14:03，46.876 s，`taskH-backend-full.log`/`docs/regression/20261227-0214/results.txt`，隔离库 `health_check_test_h01`）、前端 29 文件 124 项 + typecheck/build、`browser_flow.mjs` 25/25（02:04，传统主链路，未新增 V14/GB 新入口断言）全通过；H-03 文档数字/证据时点统一见 §47。**最新全量回归 §43** 2026-12-27 01:27（Asia/Shanghai）；**最新完整浏览器回归 §46** 2026-12-27 02:04。V14 / 39 张业务表；下方早期章节保留当时的环境与结果。

- 最早测试日期：2026-12-24
- 测试环境：Windows 11；JDK 17.0.17；Node v22.23.4 / npm 10.9.9；MySQL 8.0.45（开发库 `health_check`、测试库 `health_check_test` 均位于项目隔离实例 `127.0.0.1:3307`）；后端 `18080`（8080 被本机其他服务占用）；前端 `http://127.0.0.1:5173`；无头 Edge（Chromium）+ Playwright Core 1.66.1。
- 原则：以下“实际结果”均为本次真实运行输出/断言/截图，不将预期写成实测；所有姓名与成绩均为虚构演示数据。

> **历史状态说明（2026-12-26 21:57 第六/七轮更新，以下为该时点历史基线）**：本文早期章节为 2026-12-24/25 历史记录，其中的 V1～V5、`student_e`、134/32 等为历史时点信息，不代表当时基线。**当时基线**：Flyway **V13 / 38 张业务表**、后端 **151 项 / 16 测试类**（21:57 全量复跑通过）、前端 **24 文件 94 项**（20:23）、无头 Edge 串行：`aud_flow.mjs` **5 项**（20:23，§40）、`aud03_local.mjs` **4 场景**（20:31，§41，仅模型响应为本地 Mock）、`growth_flow.mjs` **19/19 项 / 13 步**（21:55，§42）、`analytics_flow.mjs` **10/10 项**（21:52，隔离测试库，§42）；性能 p95 329.9 ms 为 01:25 历史基准，未在该时点复测。**现行冻结时点基线见 §43/§46/§47（V1～V14/39 表、17 类 155 项、29 文件 124 项、`browser_flow` 25/25、00:53 独立日志 398.5 ms 为冻结时点证据、329.9 ms 为历史值；post-freeze 02:21 重跑 469.009 ms 未提交、待 H-04c）。**AUD-06 食物库写与 `llm-lookup` 已收敛 ADMIN（2026-12-26，§47）；AUD-09 已补 `analytics_flow.mjs`、更新 `growth_flow.mjs` 并写入本文件 §42。  
> **FR-06 A13～A17 状态（详见 `docs/FR-06_未完成功能需求与验收.md` 与 §42）**：A13～A15 已覆盖并由 13 项 `AnalyticsIntegrationTest` + 浏览器 E2E 验证；A16 当前范围已验收（跨批次趋势子项待 R04）；A17 已完成 CSV/PNG 下载、小样本/授权/筛选重载、390px 无溢出与无控制台异常；**当时（21:57）未完成**：物理打印/PDF、屏幕阅读器、灰度模拟、Firefox/Safari、真实手机、完整 `browser_flow.mjs` 回归、性能基准复测。其中完整 `browser_flow.mjs` 已于 2026-12-27 02:04 通过 25 步（§46；传统主链路，未新增 V14/GB 新入口断言）；物理打印/PDF、真实读屏、灰度、键盘全程、200%/跨浏览器仍未闭环，A17 仍为部分。不得把未执行项或历史 17/17 写成当前实测。
>
> **冻结时点与 post-freeze 说明（H-03，2026-12-27）**：本文件数字/证据以 2026-12-27 02:18 commit `bcbde21` 为冻结时点；其后并行会话有未提交改动（`AdminItems.vue`、`AdminRules.vue`、`AppLayout.vue`、`NotificationPanel.vue`、`format.ts` 等；性能 02:21 重跑 469.009 ms 的 `analytics-perf-5000.{json,md}`；另有品牌名 FitInsight/图 2-1 等并行改动），待 H-04c 复核，不代表最终冻结基线。
> **H-04c 待收口（post-freeze）**：当前工作区前端 **32 文件 138 项**、品牌 FitInsight、H-02 期间 30 张截图与 `browser-flow-latest.log` 为更名前旧品牌、性能 02:21 重跑 469.009 ms（含并行负载；`analytics-perf-5000.md` 已同步 469.0）；以上均未提交，待 H-04c 最终冻结，不得写成最终基线（正式冻结 commit 仍 `bcbde21`）。

## 一、验收用例 T01–T06

| 编号 | 输入 | 预期 | 实际结果 | 结论 | 证据 |
| --- | --- | --- | --- | --- | --- |
| T01 | CSV 导入学生甲 `run50=8.0 s`、`jump=205 cm` → 评分；再改为 `run50=7.9 s` 复测 → 评分；最后恢复 `8.0 s` | 首次总分 86.0；7.9 s 总分 90.0；保存命中规则编号与贡献值 | `ApiIntegrationTest.t01_scoringBoundaryPersistsRuleIdAndContribution` 实测：86.0（run50 命中 `[8,9)` 80 分 × 0.40 = 32.0000，`rule_id` 对应区间下限 8.00/上限 9.00；jump 命中 `[200,+∞)` 90 分 × 0.60 = 54.0000，上限为空）；改为 7.9 后 90.0（36.0000 + 54.0000，命中 `[0,8)`）；恢复 86.0；学生乙 7.9 + 190 → 84.0。`ScoringEngineTest`：边界 7.99→90 / 8.00→80 / 8.99→80 / 9.00→70；179.99→70 / 180.00→80 / 199.99→80 / 200.00→90；80.05×0.5 + 80.05×0.5 = 80.050 → 80.1（验证汇总后 HALF_UP，非逐项舍入） | 通过 | `backend/target/surefire-reports/`；截图 `10-student-home.png`、`21-teacher-batch-roster.png`、`27-teacher-test-scored-report.png` |
| T02 | 只录入 `run50=8.0 s`；另将 `jump` 单位填为 `m`；并测试 8.001 精度与 0 值 | 指出缺少立定跳远、总分为空且无法发布；单位 m 提示修正并禁止静默换算 | 单位 m → 422 `VALIDATION_ERROR`，字段 `jump.unit` 消息含“应为 cm，收到 m；禁止自动换算”，未写入明细；8.001 与 0 → 422；仅录跑步草稿 `status=DRAFT,total=null,missingItems=[jump]`；评分 422 `MISSING_ITEMS` 指出“立定跳远”，数据库 `total` 为空且 `run50.points` 为空（无 0 分替代）；复核 409、发布 409 `TEST_NOT_PUBLISHABLE`、生成报告 409 | 通过 | `ApiIntegrationTest.t02_missingItemsUnitMismatchAndPrecisionGuards`；`ScoringEngineTest.missingJumpRejectedNotTreatedAsZero`、`wrongUnitRejectedWithoutSilentConversion`；截图 `22-teacher-csv-errors.png` |
| T03 | 含冲突的 CSV（同一学生同一项目两行、单位 m、精度超限、未知账号）；随后合法 CSV 提交后重复提交同一预检编号 | 预检返回冲突两行行号；重复提交只产生一组明细 | 冲突 CSV 预检 `INVALID`：`run50` 第 2、4 行互相冲突，两条错误均带 `relatedRowNumbers=[2,4]`；第 3 行 `unit` 报错；第 5 行未知学生报错；无效预检提交 422 且不产生测试。合法 CSV 首次提交 `createdTests=2, importedRows=4, testIds=[...]`；第二次提交 `replayed=true`、相同 `testIds`、`importedRows=4`，数据库 `tests=2`、`results=4`（未翻倍）；摘要错误 409、非归属 403、未授权教师 403 | 通过 | `ApiIntegrationTest.t03_*`；截图 `22-teacher-csv-errors.png`、`23-teacher-csv-ready.png`、`24-teacher-csv-committed.png` |
| T04 | 学生甲请求学生乙的报告/详情；未发布报告中访问；未授权教师 teacher2 访问批次/报告/成绩；学生列表查询 | 越权 403 且无成绩内容；未发布报告不出现在学生列表；未授权教师 403 | 发布前学生列表为空；学生甲访问本人未发布报告 403 `REPORT_NOT_PUBLISHED`，学生乙访问甲报告 403 `FORBIDDEN`，响应体不含 `resolved`/`summary`/分数/项目名；teacher2 访问报告、成绩详情、班级成员、批次、名单、免测列表、审核接口均 403；学生甲访问乙已发布报告 403 且无 `84.0`/`resolved` 等内容；学生甲/乙列表各仅含本人当前发布记录 | 通过 | `ApiIntegrationTest.t04_reportAccessControlAndStudentIsolation`、`exemptionVisibilityClassStatsAndMakeup`；截图 `30-teacher-unauthorized.png`、`60-forbidden.png` |
| T05 | 模拟模型超时、返回未知事实编号 `F9`、返回非 JSON；另测外部默认关闭 | 三次均显示模板报告，原始分数不变，后台可区分失败原因 | 单元测试模拟客户端：超时 → `FALLBACK`、`fallbackReason=TIMEOUT`、`modelName=template-v1`、`content.source=TEMPLATE`；未知事实 → `UNKNOWN_FACT`；非 JSON/代码块 → `INVALID_JSON`；另验证字段/排序/白名单/摘要数字违规各自原因；payload 不含姓名/学号/项目名/建议原文。接口集成：默认 `MODEL_EXTERNAL_ENABLED=false` 时任务状态 `FALLBACK / EXTERNAL_DISABLED`，`content.source=TEMPLATE`，引用 F1/F2 服务端文本 `50 米跑：80.0 分`/`立定跳远：90.0 分`，原始总分与 `results` 前后完全一致；教师预览后才可复核、发布后学生可见 | 通过（模拟客户端 + 默认关闭集成；真实外部服务未调用） | `ReportGeneratorTest`（9 用例）；`ApiIntegrationTest.reportTaskDefaultTemplateFallbackKeepsScoresUnchanged`；截图 `27-teacher-test-scored-report.png` |
| T06 | 发布后创建更正修订并改 `run50=7.9`；观察新修订复核前旧版可见性；两个独立会话携带相同 `expectedVersion` 并发发布新修订 | 旧版可追溯，新版复核前不覆盖旧版；两次并发发布仅一次成功，另一次返回版本冲突 | 新修订草稿复制 8.0/205 原始值且未带评分；改 7.9 评分 90.0、生成报告并复核后，学生 `/me/tests` 仍显示旧版 id/86.0/修订 1；旧报告仍绑定旧 `test_id`。并发发布实测状态码集合 `[200, 409]`，409 响应 `code=VERSION_CONFLICT`；新修订 `PUBLISHED,isCurrent=true,total=90.0,lockVersion=复核版本+1`；旧版 `ARCHIVED,isCurrent=false,archivedAt` 非空；数据库当前发布版唯一（count=1）；学生端仅见新修订 90.0，旧版学生访问 403；教师端可查旧版修订链 2 版；重复发布 409 `VERSION_CONFLICT`；审计含 `TEST_REVISION_CREATED/TEST_PUBLISHED/TEST_ARCHIVED` | 通过 | `ApiIntegrationTest.t06_revisionDoesNotOverrideOldVersionBeforePublish`、`t06_concurrentPublishOnlyOneSucceeds`；截图 `28-teacher-test-published.png` |

## 二、自动化测试执行记录

### 2.1 后端：`cd backend && ./mvnw verify`（退出码 0）

实际输出摘要：

```text
Tests run: 13, Failures: 0, Errors: 0, Skipped: 0 -- in com.healthcheck.ApiIntegrationTest
Tests run: 9,  Failures: 0, Errors: 0, Skipped: 0 -- in com.healthcheck.report.ReportGeneratorTest
Tests run: 9,  Failures: 0, Errors: 0, Skipped: 0 -- in com.healthcheck.service.ScoringEngineTest
Tests run: 31, Failures: 0, Errors: 0, Skipped: 0
Building jar: .../backend/target/health-check-backend-1.0.0.jar
BUILD SUCCESS  (Total time: 02:06 min)
```

覆盖范围：

- `ScoringEngineTest`（9）：T01 示例与边界、左闭右开阈值、最终汇总舍入、缺项、单位 m、精度/零值/重复/未知项目、空档/重叠/权重不为 1、正式规则派生指标/加分/封顶/等级、加分上限、缺少正式配置拒绝计算。
- `ReportGeneratorTest`（9）：合法模型输出通过校验并回填 resolved；超时/未知事实/非 JSON；Markdown/字段不符；事实缺失、强弱排序、建议白名单/适用项目、摘要数字、变更事实引用；外部关闭不调用客户端；payload 不含实名/自由文本；模板选择优势/关注项目与建议。
- `ApiIntegrationTest`（13，真实 MySQL 测试库）：认证/CSRF/退出/停用会话失效/401/403；T03 冲突预检与幂等导入；T01 评分；T02 缺项/单位/精度；报告默认回退；T04 报告访问控制；复核/发布版本校验；T06 更正与并发发布；免测/统计/关闭批次补测；规则校验/只读/复制/正式配置门槛/审计；历史可比性/趋势/不可比说明。

### 2.2 前端：`cd frontend && npm ci && npm run typecheck && npm test && npm run build`

实际输出摘要：

```text
added 200 packages in 44s            # npm ci 退出码 0
vue-tsc --noEmit                     # typecheck 退出码 0
Test Files  8 passed (8)
Tests       27 passed (27)            # npm test 退出码 0，Duration 17.21s
✓ built in 12.41s                     # npm run build 退出码 0
```

| 测试文件 | 用例数 | 覆盖点 |
| --- | --- | --- |
| `src/__tests__/http.test.ts` | 4 | 写请求自动获取并附加 CSRF；403 `CSRF_INVALID` 刷新令牌并重试一次；401 触发会话失效处理器；网络错误/后端错误体归一化 |
| `src/__tests__/auth.test.ts` | 4 | 角色首页映射；登录保存用户并刷新 CSRF；bootstrap 会话恢复与 401 清空；退出清理与刷新匿名 CSRF（接口失败仍清理本地状态） |
| `src/__tests__/router.test.ts` | 4 | 未登录重定向并带 `redirect`；学生访问教师/管理端进入 403；教师角色边界与管理员教学视角；已登录访问登录页回角色首页；未知路径 404 |
| `src/views/__tests__/LoginView.test.ts` | 4 | 演示账号加载；空表单校验错误且不调用登录接口；点击演示卡片填入并登录跳转；口令错误提示；演示账号失败重试 |
| `src/components/__tests__/StatePanel.test.ts` | 3 | 加载/空/失败三态与重试事件 |
| `src/components/__tests__/ReportPanel.test.ts` | 3 | 模板回退报告标识/事实/建议原文/技术详情；模型报告标识；生成中与空状态插槽 |
| `src/components/__tests__/ScoreBreakdown.test.ts` | 2 | 原始值/区间/权重/贡献分/算式/总分；缺项提示与待补全、无 0 分替代 |
| `src/utils/__tests__/format.test.ts` | 3 | 区间 `[lower, upper)` 与 `+∞`；分数/变化/原始值/时间格式；字段错误映射与回退原因中文标签 |

### 2.3 浏览器端到端：`cd tests/e2e && npm test`（25 个步骤全部通过）

在前置条件（全新空库 → 后端 Flyway 迁移 → 运行 `scripts/seed_demo_flow.py` → 前后端启动）下实际运行 `node browser_flow.mjs`，退出码 0；“通过步骤 25 项”；“浏览器控制台无未预期错误”（已过滤预期内的 401 未登录探测与越权 403 响应日志）。

| 步骤组 | 验证内容 | 结果 |
| --- | --- | --- |
| 1 登录页 | 页面渲染、空表单错误、错误口令 401 提示不跳转 | 通过 |
| 2 学生甲 | 首页 86.0、模拟数据标记、单项拆解、模板报告；历史对比 `+6.0`、逐项变化、可比趋势 canvas；详情抽屉；退出登录 | 通过 |
| 3 学生丙 | 无已发布成绩空状态（不显示 0 分）、批次与免测待审 | 通过 |
| 4 教师 CSV | 批次统计口径与名单报告状态；错误 CSV 按行报错（含重复行 2/5、单位 m 禁止换算、精度）；合法预检、确认导入 2 行；通过界面进入草稿并删除恢复 | 通过 |
| 5 教师流程 | 逐条录入学生丁 `8.5 s / 195 cm` → 选“补测” → 保存并计算评分 80.0 → 生成报告轮询（模板回退）→ 复核对话框 → 发布确认 → 当前发布版；免测审核列表与批准对话框（取消，保留待审数据） | 通过 |
| 6 未授权教师 | teacher2 访问批次 1 显示“您未被授权访问该班级”，页面不含成绩内容 | 通过 |
| 7 管理端 | 治理台演示规则提示；新建账号 `student_e`；班级成员与授权教师；项目字典；复制 DEMO v2 草稿并保存校验通过（校验通过标记、权重合计与 6 条样例）；审计日志 | 通过 |
| 8 学生丁/越权 | 学生丁看到补测 80.0 与“补测”标签；学生乙访问 `/admin/users` 被路由守卫导向 403 页面 | 通过 |
| 9 移动端 | 390×844 登录页与学生首页，`scrollWidth - innerWidth ≤ 2`（无横向溢出） | 通过 |

### 2.4 空库迁移到浏览器完整流程

实际步骤：停止后端 → `DROP DATABASE health_check; CREATE DATABASE health_check ...` → 启动后端（日志显示 Flyway 迁移 V1/V2；`/api/v1/auth/csrf` 返回 200）→ 运行 `python scripts/seed_demo_flow.py --base http://127.0.0.1:18080`（输出：历史对照批次 ID 2 发布学生甲 80.0；预检编号 `...` 新建草稿 2 份、导入 4 行，发布 86.0 与 84.0；学生丙免测申请 PENDING；批次 1 统计 4 人/应测 4/已测 2/待补测 2/免测待审 1）→ 运行浏览器 E2E 25 步通过。结论：通过。

## 三、证据截图（`docs/evidence/`）

| 文件 | 内容 |
| --- | --- |
| `01-login.png` / `02-login-error.png` | 登录页（含演示账号与模拟数据标识）/ 错误口令提示 |
| `10-student-home.png` | 学生甲首页：86.0、单项拆解、模板报告、批次与免测 |
| `11-student-history-compare.png` | 历史对比：80.0 → 86.0、+6.0、逐项表、可比趋势折线 |
| `12-student-detail-drawer.png` | 历史成绩详情抽屉（拆解 + 报告） |
| `13-student-exemption-pending.png` | 学生丙无成绩空状态与免测审核中 |
| `20-teacher-home.png` | 教师首页（指标、批次、流程、授权班级） |
| `21-teacher-batch-roster.png` | 批次 1 名单：应测/已测/免测/待补测、报告状态、免测待审 |
| `22-teacher-csv-errors.png` | CSV 错误预检按行列出（重复行 2、5，单位 m，精度，未知账号） |
| `23-teacher-csv-ready.png` / `24-teacher-csv-committed.png` | 合法预检 / 确认导入成功 |
| `25-teacher-entry-filled.png` / `26-teacher-entry-scored.png` | 逐条录入补测原始值 / 保存并计算评分 80.0 |
| `27-teacher-test-scored-report.png` | 已评分详情、模板回退报告预览、复核按钮启用 |
| `28-teacher-test-published.png` | 复核发布后：当前发布版、修订链 |
| `29-teacher-exemption-dialog.png` | 教师批准免测对话框（取消后保留待审） |
| `30-teacher-unauthorized.png` | teacher2 未授权班级 403 说明且无成绩泄露 |
| `40-admin-home.png` | 管理端治理台 |
| `41-admin-users.png` | 账号管理（含界面创建 student_e） |
| `42-admin-classes.png` | 班级成员与教师授权 |
| `43-admin-items.png` | 项目字典 |
| `44-admin-rules-list.png` | 评分规则版本列表 |
| `45-admin-rule-draft-validation.png` | 复制的新版本 v2 草稿，保存并校验通过（权重合计与样例表） |
| `46-admin-audit.png` | 审计日志 |
| `50-student-d-makeup.png` | 学生丁补测成绩 80.0 已发布页面 |
| `60-forbidden.png` | 前端 403 权限不足页面 |
| `70-mobile-login.png` / `71-mobile-student-home.png` | 390×844 移动端登录页 / 学生首页 |

## 四、失败项与说明

- 最终 `./mvnw verify`、`npm ci`、`npm run typecheck`、`npm test`、`npm run build`、浏览器 E2E 均退出码 0，**无遗留失败项**。
- 开发期间曾出现的测试失败均已定位并修复后复测通过（详见 `docs/progress.md` 第四节）：测试断言对排序/账号归属的假设修正；`RosterRow` 补充报告状态；`AccountStatusFilter` 补充账号停用会话失效；登录按钮重复提交修复。
- 测试输出文件中同时捕获过预期内的 401/403 日志（未登录探测、错误口令、越权访问），对应断言均验证状态码与“不泄露内容”。

## 五、未验证项

- 真实外部大模型调用与 20 份虚构档案双评阅者对比（无模型密钥/外部服务），计划见 `docs/report-comparison-plan.md`。
- 正式评分表数据与正式批次端到端业务验收（仅 DEMO 流程验收；正式规则引擎与发布门槛已由单元/集成测试覆盖）。
- 真实 Linux 服务器上的 Nginx/systemd/HTTPS 部署与跨浏览器/真实移动设备兼容性。
- 辅助脚本：`scripts/dev-mysql.ps1` 已在“隔离实例已运行”路径实测通过（修正主机参数写法后重跑成功，输出 `Ready...`）；其冷启动分支及 `run-backend.ps1`、`run-frontend.ps1` 未单独执行。

## 六、前端界面改造回归（2026-12-24，去 AI 味 + 图标标准化）

| 检查项 | 命令 / 方式 | 结果 |
| --- | --- | --- |
| 类型检查 | `cd frontend && npm run typecheck` | 退出码 0，无错误 |
| 单元/组件测试 | `npm test` | `Test Files 8 passed (8)`、`Tests 27 passed (27)`（`StatePanel.test.ts` loading 断言随骨架屏要求由 `.state-panel__ring` 改为 `.el-skeleton`，已同步） |
| 生产构建 | `npm run build` | 成功生成 `dist/`（约 15–21s） |
| 端到端回归 | 重建空库 → 启动后端（Flyway）→ `python scripts/seed_demo_flow.py` → `cd tests/e2e && node browser_flow.mjs` | **通过步骤 25 项**，浏览器控制台无未预期错误；`docs/evidence/` 重生成 28 张截图（登录页断言随新文案更新） |
| emoji 残留 | 正则扫描 `src/**/*.{vue,ts,css}` | 0 |
| 字符图标 | 搜索 `>!<`、`>✓<`、`'✓'` | 0（`!` 仅剩 JS 取反运算） |
| 十六进制 / rgba | 扫描 `src/**/*.{vue,ts,css}`（排除 `styles/main.css`） | 0 / 0（仅 `main.css :root` 保留令牌定义） |
| 渐变 / 毛玻璃 | 搜索 `gradient(`、`backdrop-filter`（排除 `styles/main.css`） | 0 / 0 |
| 圆角 / 阴影字面量 | 搜索 `border-radius: Npx`、`box-shadow: N` | 0（仅 `50%` 圆点） / 0；阴影只用 `--shadow-card`、`--shadow-popover` |
| 字号字面量 | `<style>` 内 `font-size: Npx` | 0（全部走 `--text-*` 字阶） |
| 禁用文案 | 搜索 `！`、`一键`、`赋能`、`丝滑`、`秒级`、`极致`、`全新升级`、`闭环`、波浪号 | 0（校验文案中的范围号已改为「至」） |
| 前后截图对照 | `docs/evidence-before/`（28 张，改造前）与 `docs/evidence/`（28 张，改造后）同名文件 | 均为 1440px 宽，一一对应 |

> 说明：本次改造未修改 `backend/`，未重跑后端 `./mvnw verify`；此前 31 个后端测试全部通过的结果仍然有效。改造细节、文件清单与取舍见 `docs/frontend-redesign.md`。

## 七、综合提升平台验收记录（2026-12-24，A1–A10）

> 范围：`docs/03_综合提升平台任务指导书.md` 第 6 节 A1–A10；全部使用自编虚构演示数据；`GROWTH_ENABLED=true`（自动化测试中除 `GrowthIntegrationTest` 外默认 `false`，用于验证关闭扩展回退）。

### 7.1 验收用例对照

| 编号 | 输入/场景 | 期望 | 实际结果与证据 |
| --- | --- | --- | --- |
| A1 | 学生甲 8.00 秒 + 205 cm → 86.0；模拟 50 米 7.99 秒 | 90.0，差 +4.0；数据库成绩与报告不变 | **通过**：`GrowthIntegrationTest.a1_simulationCrossBand` 断言 `beforeTotal=86.0`、`afterTotal=90.0`、`totalDelta=4.0`、`persisted=false`，并直查 `results.value=8.00`、`tests.total=86.0` 未变；同档 8.50 → 仍 80 分、Δ0 且提示“同一评分区间”；浏览器步骤 3（`growth-04-profile.png`） |
| A2 | 不同批次 8.40 → 8.10 秒（同档 80 分）；跳远 190 → 195 cm | 显示“快 0.30 秒”、分差 0；“增加 5 cm” | **通过**：`a2_sameBandAndJumpChange` 断言 `rawChangeText="快 0.30 秒"`、`pointsDelta=0`、含“同档，得分不变”、“增加 5 cm”；另断言甲 8.40/190 → 8.00/205 显示“快 0.40 秒”与“增加 15 cm（+10.0 分）” |
| A3 | 仅两项已测；换规则批次；甲请求乙/未发布数据 | 耐力等三维显示「未测」；不可比不算差值；越权无泄漏 | **通过**：`a3_dimensionsNonComparableAndForbidden` 断言 `dimensions` 为 5 维、ENDURANCE/FLEXIBILITY/STRENGTH `status=UNTESTED`（“未测”）且 `configuredItems>0`；BODY 单列且不参与优势/关注排名；`testId=103` 批次 `baselineComparable=false`、`changes=[]` 且说明“不显示变化”；他人/未发布为 403（`GrowthAccessService.requireOwnPublished`、`p0_consentGate` 角色边界） |
| A4 | 仅周二/周四、20 分钟、无器材；无可用时段；并发确认 | 排除需器材与超时模板；无时段返回冲突；并发只生效一次 | **通过**：`GrowthPlannerTest.onlyTuesdayAndThursdayWithinTwentyMinutesWithoutEquipment`、`noAvailabilityReturnsConflict`、`recoveryIntervalUnfilledAndShortfallConflict`；`a4_previewConfirmIdempotency`（同键回放、非同键 409）；`a4_concurrentConfirmOnlyOnce` 两线程并发结果 `200/409`，`growth_plans` 仅 1 条 ACTIVE；浏览器步骤 4（`growth-05`、`growth-06`） |
| A5 | 模板上限 6；打卡 15 分钟、RPE 7；重复提交 | 105 参考单位与较轻候选；重复打卡不重复累计 | **通过**：`a5_logAndLighterCandidates` 断言 `decisionCode=EASE_WITH_ALTERNATIVE`、`loadUnits=105`、`planLoadUnits=105`、候选含 `SPRINT_ARM`（`intensityHigh<6`）、`recommendedAction=CONFIRM_LIGHTER_OR_REST`；同内容重复提交幂等返回原记录，`session_logs` 仅 1 条；浏览器步骤 5（`growth-07-log-result.png`） |
| A6 | 同时上报不适与低 RPE；暂停后旧请求恢复；更正未发布 vs 发布后 | 暂停优先；旧请求不能恢复；更正未发布不变，发布后旧计划冻结不可执行 | **通过**：`GrowthDecisionTest.discomfortAlwaysPausesFirst`、`abortedPauses`；`a6_discomfortPausesAndResumeNeedsConfirm`（`PLAN_PAUSED`、旧版本 409、恢复申请需教师确认）；`a6_scoreRevisionFreezesPlan`（更正草稿未发布不冻结，发布后 `PLAN_FROZEN`）；`p0_withdrawTrainingFreezesPlan`（撤回授权冻结） |
| A7 | 隔离四菜夹具：米饭 2 元、青菜 3 元、鸡蛋 4 元、豆腐 5 元；预算 10 元且排除蛋、豆腐资料完整；预算 9 元；豆腐信息未知且声明相关过敏；营养估算（组合 / 自由输入 / 校验） | 10 元组合；9 元无解；信息未知且相关过敏也无解；营养估算不落库、失败回退本地表、非法参数 422 | **通过**：`MealRecommenderTest.budgetTenWithEggAllergyYieldsTenYuanCombo`、`budgetNineWithoutEggIsInfeasible`、`incompleteAllergenInfoWithDeclaredAllergyIsRejected`、`unknownCrossContactExcludedWhenAllergyDeclared`、`hardFiltersRemoveUnavailableOffers`、`sortingIsDeterministic`、`swapLockedTwoReplacesThirdAndRevalidates`；接口级 `a7_mealApi`、`a7_nutritionEstimate`（外部关闭 → `source=LOCAL / EXTERNAL_DISABLED`，合计 19.6 g / 15.6 g；空入参 422、越权 403、`meal_selections` 与 `audit_logs` 行数不变）；`NutritionEstimatorTest` 7 个用例（组合估算、自由输入关键词匹配、未收录 `known=false` 不计合计、额外字段/数量不符/越界回退、模型合法输出走 `MODEL`、路由到备用模型记录实际模型名与切换提示、手动切换模型记录手动提示且不出现自动切换）；模型路由 `ConfigurableModelClientTest` 10 个用例（主 402→备用成功、主成功不调备用、全失败聚合、备用关闭、主缺密钥仍走备用、外部关闭零请求、手动切备用只调所选模型、手动切主失败不回退备用、切回自动恢复主优先、未知 key 拒绝并保留原选择）；`GrowthIntegrationTest.a8_modelRouteHotSwitch`（`GET/POST /growth/ai/model`：未登录 401、状态结构不含密钥、手动切换全局生效（教师读取同一 MANUAL 状态）、恢复自动、未知模型 422、缺 key 422）；浏览器步骤 6（`growth-08-meals`、`growth-08b-nutrition-manual`、`growth-08b-nutrition`、`growth-09`；含下拉手动切 `glm-5.3-flash` → 状态“手动指定…不自动切换” → 估算标签“模型估算：glm-5.3-flash” → 切回自动路由并清空旧结果） |
| A8 | 两次到期：一次完成、一次部分完成；零到期；4 人班汇总；跨班访问 | 50%；零到期不显示 0%；4 人班隐藏汇总；跨班拒绝 | **通过**：`WeeklyReviewTest.twoDueOneDoneOnePartialYieldsFiftyPercent`、`zeroDueShowsNoDueTasksInsteadOfZeroPercent`、`futureAndCancelledSessionsAreNotDue`；`a8a9_weeklyReviewFlow`；`a8_classSummarySuppression`（`suppressed=true`、`CLASS_FORBIDDEN`）；浏览器步骤 8（`growth-13-teacher-class.png`） |
| A9 | 模型超时、未知事实、额外字段、要求提高强度、候选外语义；复核前展示；撤回后 | 全部回退并记录原因；复核前只见确定性卡片；撤回后不可继续生成 | **通过**：`WeeklyReviewTest` 12 个用例（`singleChoiceRendersByRuleWithoutModel`、`validModelSelectionIsAccepted`、`timeoutFallsBack`、`unknownFactFallsBack`、`extraFieldFallsBack`、`intensityIncreaseSuggestionFallsBack`、`outOfCandidateSelectionFallsBack`、`externalDisabledFallsBack`、`discomfortRestrictsTipCandidates` 等）；`a8a9_weeklyReviewFlow` 断言 `explanationVisible=false`（待复核）→ 教师复核 → 可见；撤回/来源失效状态变化（`REVIEW_REVOKED`/`SOURCE_CHANGED`）；浏览器步骤 7、9（`growth-10`、`growth-16`） |
| A10 | `GROWTH_ENABLED=false` 重跑 T01～T06；学生首页到复测；390 px | 原流程不受影响；扩展接口全部 403；移动端可操作无横向溢出 | **通过**：`GrowthDisabledTest.allGrowthEndpointsBlockedWhenDisabled`；`ApiIntegrationTest` 13 个用例在 `app.growth.enabled=false` 下全部通过；`growth_flow.mjs` 步骤 13 断言 390 px 视口下 7 个学生端综合提升页面无横向溢出；步骤 1、10 校验首页入口与计划状态联动 |

### 7.2 自动化执行记录

| 检查项 | 命令 / 环境 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 后端全量测试与打包 | `cd backend && .\mvnw.cmd verify`（JDK 17.0.17；加载根目录 `.env`，测试库 `health_check_test`）；停旧后端后 `.\mvnw.cmd -B -DskipTests package` | 测试阶段 0；打包 0 | **`Tests run: 96, Failures: 0, Errors: 0, Skipped: 0`**。分项：`ApiIntegrationTest` 13、`GrowthIntegrationTest` 17、`WeeklyReviewTest` 12、`NutritionEstimatorTest` 7、`MealRecommenderTest` 7、`GrowthDecisionTest` 6、`GrowthPlannerTest` 4、`GrowthDisabledTest` 1、`ReportGeneratorTest` 10、`ScoringEngineTest` 9、`ConfigurableModelClientTest` 10（首次 76 个为 2026-12-24 增量前基线；营养估算增量后 82 个；模型路由后 90 个；模型热切换后 96 个，日志 `.runtime/logs/backend-test-hotswitch.log`）。说明：`verify` 的 test 阶段 96/96 通过，随后 repackage 因运行中的旧后端进程（PID 23756）占用 jar 失败（非编译/测试失败）；停止旧进程后单独 `package` `BUILD SUCCESS`（jar 33,256,537 字节，日志 `.runtime/logs/backend-package-hotswitch.log`），重启后端 PID 25744 |
| 前端类型检查 | `cd frontend && npm run typecheck` | 0 | `vue-tsc --noEmit` 无错误 |
| 前端单元/组件测试 | `cd frontend && npm test` | 0 | `Test Files 8 passed (8)`、`Tests 27 passed (27)` |
| 前端生产构建 | `cd frontend && npm run build` | 0 | 13.94s；新增页面均为懒加载 chunk（`StudentGrowthPlan` 34.64 kB、`AdminGrowthCanteen` 17.50 kB、`StudentGrowthProfile` 14.64 kB 等） |
| 浏览器端到端（growth） | `cd tests/e2e && node growth_flow.mjs`（无头 Edge；日志 `.runtime/logs/e2e-growth-hotswitch.log`） | 0 | **17/17 项通过**，三个会话（学生甲/教师王老师/管理员）无未预期控制台错误或页面异常；截图 29 张输出至 `docs/evidence/growth-*.png`（含 `growth-08b-nutrition-manual.png`、`growth-08b-nutrition.png`） |
| 开发库迁移核查 | `mysql` 直查 `health_check.flyway_schema_history`（127.0.0.1:3307） | 0 | V1～V5 全部 `success=1`；增长表演示数据：consents 3、plans 1、sessions 2、logs 1、dishes 16、offers 42、selections 5、reviews 1（`APPROVED / FALLBACK / EXTERNAL_DISABLED`） |

`growth_flow.mjs` 通过的 17 项：

1. 学生首页综合提升入口可见；2. 综合提升工作台三栏渲染；3. 三项用途授权开启成功；4. 体质画像与情景模拟可用且明确不写回；5. 训练计划预览与确认成功（2 个课次）；6. 打卡反馈、决策提示与负荷统计展示正常；7. 推荐组合展示与“记录这餐”成功；8. 学生端周报生成与“待复核前不展示”约束生效；9. 教师周报复核流程可用；10. 班级成长汇总（小样本抑制）渲染正常；11. 教师端计划调整审核与模板治理页可访问；12. 教师复核通过后学生端可见周报解释正文；13. 首页入口导语与计划状态联动；14. 管理员训练模板录入页渲染正常；15. 管理员食堂菜品与供应维护页渲染正常；16. 教师访问学生端综合提升路径被拦截（`/forbidden`）；17. 390 px 视口下 7 个学生端综合提升页面均无横向溢出。

### 7.3 证据截图（`docs/evidence/growth-*.png`，29 张）

| 文件 | 内容 |
| --- | --- |
| `growth-01-home-entry.png` | 学生首页综合提升入口卡片 |
| `growth-02-overview.png` | 综合提升工作台三栏（今天做什么 / 为什么 / 完成后反馈） |
| `growth-03-consents.png` | 分用途授权设置（三项用途开启） |
| `growth-04-profile.png` | 体质画像（五维证据、未测说明）与情景模拟结果（不写回） |
| `growth-05-plan-preview.png` | 训练计划预览（课次、原因、替代动作、未排原因） |
| `growth-06-plan-confirmed.png` | 计划确认后的周计划与日历 |
| `growth-07-log-result.png` | 打卡结果与决策反馈、自报负荷 |
| `growth-08-meals.png` | 食堂搭配推荐组合（价格、食物组、档口、提示） |
| `growth-08b-nutrition.png` | AI 营养估算（自动路由）：主模型 DeepSeek 402 后自动路由智谱 `glm-5.3-flash`，顶部「AI 模型路由」栏显示「自动路由：deepseek-flash → glm-5.3-flash」，组合卡与自由输入显示「模型估算：glm-5.3-flash」及切换提示 |
| `growth-08b-nutrition-manual.png` | AI 营养估算（手动热切换）：下拉切到 `glm-5.3-flash（智谱 · 备用模型）` 后路由栏显示「手动指定：glm-5.3-flash（zhipu）· 仅使用该模型，不自动切换」，组合卡显示「模型估算：glm-5.3-flash · 4368 ms」 |
| `growth-09-meal-swap.png` | 锁定两道换一道后的替换结果 |
| `growth-10-weekly-pending.png` | 学生端周报（待复核，解释正文不可见） |
| `growth-11-teacher-review-detail.png` | 教师周报解释复核详情 |
| `growth-12-teacher-reviews.png` | 教师周报解释复核队列 |
| `growth-13-teacher-class.png` | 班级成长汇总（小样本抑制提示） |
| `growth-14-teacher-adjustments.png` | 教师计划调整审核队列 |
| `growth-15-teacher-templates.png` | 教师训练模板治理 |
| `growth-16-weekly-approved.png` | 复核通过后学生端可见周报解释正文 |
| `growth-17-home-with-plan.png` | 已有计划后的学生首页入口状态 |
| `growth-18-admin-templates.png` | 管理员训练模板录入 |
| `growth-19-admin-canteen.png` | 管理员食堂菜品与供应维护 |
| `growth-20-admin-dishes.png` | 管理员菜品列表/编辑 |
| `growth-m01-home.png` ～ `growth-m07-reviews.png` | 390×844 移动端：首页、工作台、授权、画像、计划、食堂、周报 |

### 7.4 本轮未验证项（增量部分）

- 真实外部大模型调用（2026-12-24：DeepSeek 已连通，密钥认证 200，但账户余额 `-0.04` 元返回 HTTP 402；加入模型路由后真实后端实测营养估算走 `source=MODEL / modelName=glm-5.3-flash`（智谱备用模型，`ZAI_API_KEY`），组合「米饭+番茄炒蛋」18.0 g / 15.6 g（`durationMs=4149`）、自由输入「米饭一碗、鸡胸肉 150 克、卤蛋一个」45.2 g / 8.6 g，`notices` 含自动切换说明。模型热切换实测：手动切 `zhipu:glm-5.3-flash` → `MODEL / glm-5.3-flash`（18.7 g / 18.6 g，`durationMs=4446`，notices 含“已手动切换……本次仅使用该模型，不自动切换备用模型”）；手动切 `primary`（DeepSeek 仍 402）→ `LOCAL / HTTP_ERROR`（`fallbackDetail` 为“模型 deepseek-flash 调用失败：模型服务返回 HTTP 402”，未回退智谱，16.7 g / 10.6 g，`durationMs=498`）；切回 `auto` → `MODEL / glm-5.3-flash`（18.0 g / 15.5 g，`durationMs=5313`，含自动切换提示）；未知 key → HTTP 422 `MODEL_ROUTE_UNAVAILABLE`。浏览器 E2E 17/17 通过，`growth-08b-nutrition-manual.png` 显示手动指定 `glm-5.3-flash` 与「模型估算：glm-5.3-flash · 4368 ms」，`growth-08b-nutrition.png` 显示自动路由栏与「模型估算：glm-5.3-flash」。真实模型对中文份量的估算准确性未评测）。
- DeepSeek 充值后的主模型成功路径未实测（仍为 HTTP 402）；报告/周报由真实模型输出并通过校验的端到端路径未单独实测（其路由由 `ConfigurableModelClientTest` 10 个用例与 `ReportGeneratorTest.routedModelNameIsRecorded` 覆盖；`source=LOCAL` 回退路径由测试 profile 关闭外部模型覆盖）；多实例部署下模型路由内存状态不同步，未验证（仅单实例演示部署）。
- S 专项正式评分标准适配（未导入校方正式表）。
- P6 固定推荐 vs 约束推荐对照实验（无评阅者）。
- Firefox/Safari 与真实手机；真实 Linux 服务器部署。
- 训练模板与菜品的专业审核（过敏原、交叉接触、来源）需体育教师与后勤确认。


### 35. AUD-02 国标精度（2026-12-26）

MeasurementPrecision 统一逐条、CSV 预检与提交、评分及模拟。GB_2014 的 50 米向上进位，整数截断，其他小数按字典四舍五入。DEMO 保留两位。

实测（隔离库合成夹具或前端 mock）Maven test 149 项 32.021 s，vue-tsc 5.56 s，Vitest 21 文件 85 项 9.63 s，Vite 8.32 s。初次遇到沙箱限制及 3307 未启动，恢复隔离实例后重跑通过。失败 0。未执行性能基准、浏览器 E2E、真实模型评阅或人工核算。

### 36. AUD-01 教师录入三切片（2026-12-26）

名单及逐条录入共用 EntryActions，因故与缺测保留草稿且不单存原因。免测由授权教职工代申请。项目按学生分组展示并注明字典来源。

实测（隔离库合成夹具或前端 mock）ApiIntegrationTest 15 项 21.019 s，vue-tsc 5.68 s，Vitest 22 文件 88 项 6.77 s，Vite 8.32 s。后端累计 150 项为源码计数，待全量回归。失败 0。未执行性能基准、浏览器 E2E、真实模型评阅或人工核算。

### 37. AUD-03 扩展报告冲突提示（2026-12-26）

分层报告和质量评价展示冲突状态及明细，保留 AI 原文，以规则层为准。AI-01 复核门控未实施。

实测（隔离库合成夹具或前端 mock）vue-tsc 5.58 s，Vitest 23 文件 90 项 6.63 s，Vite 8.24 s，后端未改未重跑。失败 0。未执行性能基准、浏览器 E2E、真实模型评阅或人工核算。

### 38. AUD-04 成长模型路由（2026-12-26）

启用 growth 后 GET /growth/ai/model 需登录，POST 仅 ADMIN 并写审计。管理员在 /admin/ext/model-console 切换，学生饮食页只读。

实测（隔离库合成夹具或前端 mock）GrowthIntegrationTest 19 项 12.043 s，vue-tsc 6.43 s，Vitest 24 文件 94 项 9.83 s，Vite 8.28 s。外部渠道未联调。失败 0。未执行性能基准、浏览器 E2E、真实模型评阅或人工核算。

### 39. AUD-07 未知 API 返回 404（2026-12-26）

GlobalExceptionHandler 对 NoHandlerFoundException 和 NoResourceFoundException 返回统一 NOT_FOUND。匿名请求仍受认证保护，已验证 404 响应的 nosniff、DENY 和 no-store。

实测（隔离库合成夹具或前端 mock）Maven test 全量 16 类 151 项 45.213 s，含国标 9 项，0 错误、0 跳过。前端沿用 §38 同一源码的 24 文件 94 项。V13、38 张业务表，无迁移。失败 0。未执行性能基准、浏览器 E2E、真实模型评阅或人工核算。

#### 本轮验证环境与命令

2026-12-26 使用 Java 17.0.17、Node 24.24.0 和 127.0.0.1:3307/health_check_test。后端依次执行全量、接口、成长模块和最终全量，前端使用 Node 直接运行本地工具。每阶段串行，TEMP/TMP 指向 frontend/.tmp-build，结束后清理。分项耗时见 §35～39。性能 p95 329.9 ms 为历史值。

```powershell
# backend
.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test
.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" "-Dtest=ApiIntegrationTest" test
.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" "-Dtest=GrowthIntegrationTest" test
# frontend
node node_modules/vue-tsc/bin/vue-tsc.js --noEmit
node node_modules/vitest/vitest.mjs run
node node_modules/vite/bin/vite.js build
```

### 40. 五项 AUD 浏览器验收与回归（2026-12-26 20:23）

Edge 159.0.4402.78 无头浏览器，Playwright Core 串行执行 tests/e2e/aud_flow.mjs。最终一轮 20.929 s，5 项验收通过，页面未捕获异常 0，15 张 PNG。AUD-03 使用两处 HTTP 响应夹具验证界面，AUD-04 使用本地合成候选模型和真实切换接口。未调用外部模型，未运行性能基准。

修复 TeacherBatch.vue 草稿保存后仍显示进位前原值的问题，按服务端响应回填，保存期间禁用相关输入与学生选择。整数项目在录入和 CSV 预览按整数显示。EntryActions.vue 隔离快捷按钮样式，AppLayout.vue 修正国标批次也显示当前规则集为 DEMO 的说明。

#### 环境与复现

- 先确认 MySQL 端口 3307、目录 .runtime/mysql/data 和库 health_check_test，账号表仅含 6 个迁移种子账号。启动前已有 7 条测试记录、3 个批次。未清库，未连接开发库。E2E 期间不运行 Maven 测试、Flyway clean 或基准。
- Java 17.0.17，在 backend 运行 `.\mvnw.cmd -B -DskipTests package`，3.660 s 通过。使用专用进程环境覆盖 DB_URL 为 jdbc:mysql://127.0.0.1:3307/health_check_test，SERVER_ADDRESS=127.0.0.1，SERVER_PORT=18089，GROWTH_ENABLED=true，EXT_V2_ENABLED=true，EXT_BOOTSTRAP_FROM_ENV=false。启用主模型配置，使用仅测试的非机密占位值、MODEL_PROVIDER=fixture、MODEL_NAME=local-e2e、MODEL_BASE_URL=http://127.0.0.1:1/v1、MODEL_FALLBACK_1_ENABLED=false。启动 jar，标准输出保存到 backend/target/aud-server.log。检查 Flyway URL 和启动端口后继续。
- Node 24.24.0，frontend 下依次使用 §39 的 vue-tsc、Vitest 和 Vite 命令，TEMP/TMP 临时目录已清理。最终类型检查 5.70 s，24 文件 94 项 0 失败 7.03 s，构建 8.13 s。VITE_PROXY_TARGET=http://127.0.0.1:18089，运行 `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5173 --strictPort`。
- 根目录执行 `node tests/e2e/aud_flow.mjs`。脚本检查专用日志及模型标记，通过演示卡片登录，API 设置种子学生分组并创建合成批次。操作会留存测试数据，只能在核验过的隔离环境运行。首试 4179 登录超时，改用项目允许的 5173。首次草稿重载断言选错了默认学生，改为按账号打开指定草稿，分别断言保存后和重开后的值。首轮完整流程 20.287 s，修复整数显示、改进截图和增加详情断言后最终 20.929 s。
- 调试与回归累计新增 7 个合成批次、3 条待审免测，种子账号 4、5、6 设置为 UG1 男、女、男。没有删除历史数据。复核最后两条 MODEL_ROUTE_SWITCH 审计为管理员 auto → primary → auto。结束后停止本轮后端与前端预览，保留原 MySQL 实例。

#### 验收证据

| 编号 | 浏览器断言 | 证据类型 |
| --- | --- | --- |
| AUD-02 | UG1_M 6.79 → 6.8 秒 → 95 分，跳远 273.99 → 273。CSV 6.791 被拒，6.79 与 205.9 预检为 6.8 与 205，确认导入 2 行。DEMO 保存 7.99 | 实际 UI、接口与合成数据库 |
| AUD-01 | 名单代申请返回 PENDING 且未建成绩，录入页弹窗可取消。缺测为空草稿，因故保留 2 项，重开仍一致。UG1_F 显示仰卧起坐并隐藏引体向上 | 实际 UI 和接口 |
| AUD-03 | 分层报告、综评冲突均展示模型声明、规则值与保留原文，无冲突时无警告 | 已登录浏览器拦截 layered 和 quality-evaluation 两个 GET，模拟响应。未验证模型生成、后端冲突检测和写审计 |
| AUD-04 | 学生只读、管理路径拒绝、教师与学生 POST 均 403。管理员切换 MANUAL 再恢复 AUTO，刷新状态一致 | 真实接口和数据库审计，候选模型为合成配置，未测试推理 |
| AUD-07 | 已认证浏览器导航至未知 API，404 NOT_FOUND，nosniff、DENY、no-store 均存在 | 真实 HTTP 响应 |

[15 张截图和说明](evidence/aud-e2e/README.md)。不将浏览器夹具结果作为真实模型质量或人工评阅证据。

### 41. AUD-03 本地模型端到端验收（2026-12-26 20:31）

最终一轮 8.541 s，4 个场景全部通过。Edge 点击生成 → Spring Boot 脱敏快照 → 本机 OpenAI 兼容 Mock → 真实冲突检测 → MySQL 输出及审计 → 页面展示、刷新回读。仅模型为合成响应，未拦截浏览器请求。无冲突各写 1 条 LLM_CALL，有冲突各另写 1 条 CONFLICT_DETECTED，合计 4 条输出和 6 条审计。

| 场景 | 验证结果 | 输出 ID | 调用审计 ID | 冲突审计 ID | 截图 |
| --- | --- | ---: | ---: | ---: | --- |
| 分层报告 · 一致 | SUCCESS | 5 | 7 | 无 | [报告](evidence/aud03-local/success-report.png) |
| 综合素质评价 · 一致 | SUCCESS | 6 | 8 | 无 | [综评](evidence/aud03-local/success-quality.png) |
| 分层报告 · 单项声明 81，规则 80 | CONFLICT / ITEM_MISMATCH | 7 | 9 | 10 | [报告](evidence/aud03-local/conflict-report.png) |
| 综合素质评价 · 总分声明 87，规则 86 | CONFLICT / TOTAL_MISMATCH | 8 | 11 | 12 | [综评](evidence/aud03-local/conflict-quality.png) |

修正 ExtConflictDetector 的单项、总分和未知项目冲突说明，以及 ExtAnalysisController 的 CSV 冲突标题。数值冲突仅提示，保留 AI 原文，以规则层为准。非法输出拦截、评分和审批逻辑保持不变。同步修订 ExtAnalysisService 注释。

#### 环境与运行顺序

1. 使用第 40 节的 3307 端口项目隔离库 health_check_test。核对数据目录、6 个虚构账号和学生甲的已发布测试。原有两个渠道启用、均非默认。专用进程绑定 127.0.0.1，不与 Maven 测试、其他 E2E 或性能基准并行。未执行 clean 或修改迁移。
2. Java 17.0.17，在 backend 执行 `.\mvnw.cmd -B -DskipTests package`，13.434 s 成功。使用第 40 节的 DB_URL 和 18089 端口，启用 EXT_V2_ENABLED、GROWTH_ENABLED，仅为本次进程设置 EXT_ALLOW_PRIVATE_ENDPOINTS=true，关闭 EXT_BOOTSTRAP_FROM_ENV 和 MODEL_EXTERNAL_ENABLED。将 jar 启动日志写到 backend/target/aud03-server.log。复用第 40 节前端构建和 5173 预览配置，代理至本次后端。
3. 根目录运行 `node tests/e2e/aud03_local.mjs`。依赖已有 Playwright Core、Edge、项目隔离 MySQL 命令行客户端（可设 MYSQL_EXE）。脚本核对日志、库及账号，临时停用原有渠道，管理员创建或复用 aud03mock 并探测。仅此渠道在生成时启用。本地 Node 服务监听 127.0.0.1:18765/v1/chat/completions，按实际脱敏快照回传相同或加一的数值声明，不直接提供冲突标记。探针不计入 4 次模型生成。
4. 浏览器分别发起报告和综评生成。逐条核对响应、ext_llm_analysis_output.output_json、ext_ai_audit_log.analysis_output_id 和 conflict_detail。确认无规则回退、实测与规则层不变，刷新后最新输出与警示一致，CSV 仅冲突时出现“冲突提示”。脚本首次因路径变量重名在输出摘要时退出，修正后全程重跑。首次输出 1～4 与最终 5～8 均保留，累计 8 条输出、12 条审计。表格仅统计最终一轮。
5. 已核对原渠道 3、4 恢复启用，新增测试渠道 5 已停用、非默认。Mock、浏览器、后端和预览已结束。无真实外部模型调用，未重跑全量单测和性能基准。此项验收不替代 RES-02 人工双评或 AI-01 复核门控决策。

[脚本](../tests/e2e/aud03_local.mjs) · [截图索引](evidence/aud03-local/README.md) · [审计摘要](evidence/aud03-local/audit.json)

---

### 42. FR-06 A13～A17 验收记录与第六/七轮 E2E 收口（2026-12-26 21:57）

本节对应 FR-06-R11（A13～A17 对照）与 AUD-09（E2E 收口），数据来源分为三类并明确区分：
- **系统侧自动化**：`AnalyticsIntegrationTest`（13/13，测试库 `health_check_test` 的合成夹具，Flyway clean + migrate 后重建）；后端全量 151/151（21:57，含 GrowthIntegrationTest 19/19）。
- **真实浏览器 E2E（隔离测试库夹具）**：`tests/e2e/analytics_flow.mjs` 10/10（21:52，Edge 无头；隔离后端 18090 指向 `AnalyticsIntegrationTest` 留下的 `health_check_test` 夹具；前端构建产物 5173 临时预览代理 18090；未触碰开发库，未调用外部模型）。证据见 [evidence/analytics/README.md](evidence/analytics/README.md)。
- **真实浏览器 E2E（开发库）**：`tests/e2e/growth_flow.mjs` 19/19 项 / 13 步（21:55，开发库 `health_check`，演示账号；含饮食营养外出就餐/自由查询/食堂选餐新界面，脚本内通过管理员界面重新确认当日供应后验证组合；证据截图 `docs/evidence/growth-*.png`，日志 `docs/evidence/growth-flow-latest.log`）。该脚本不验证 FR-06 统计页，仅作为综合提升回归与 AUD-09 的 growth 部分。

| 编号 | 输入 | 期望 | 实际结果（本轮实测） | 证据 | 状态 / 未覆盖边界 |
| --- | --- | --- | --- | --- | --- |
| A13 | `AnalyticsIntegrationTest` 合成夹具：班级 1 演示班 5 名有效样本（批次 1/4），班级 2 国标 6 名在册（1 免测，5 有效），小样本批次 3 为 4 有效 + 1 免测；含 0 分缺测/非当前版本/草稿数据 | 统一口径（只认当前发布版本）；DEMO 不展示等级；缺测不补 0；小样本 `<5` 隐藏；未设置性别/年级单列 | `AnalyticsIntegrationTest` 13/13 通过（含统一分母、缺测不补 0、DEMO 无等级、小样本抑制、权限边界、模型质量与规则覆盖）；浏览器 `analytics_flow.mjs` 在测试库夹具上确认教师 batch 1 显示有效样本 n=5、未设置性别 3 人/未设置年级 5 人，batch 3（n=4）整块隐藏 KPI/图表 | 测试库夹具；[evidence/analytics/fr06-teacher-batch-analytics.png](evidence/analytics/fr06-teacher-batch-analytics.png)、[fr06-teacher-small-sample.png](evidence/analytics/fr06-teacher-small-sample.png) | 已测（系统侧 + 隔离库真实浏览器）；开发库 `health_check` 当前 4 名在册/小样本仍保持抑制，不以合成数据污染开发库 |
| A14 | 学生等级带/趋势参考线/不可比不连线/模拟不写回（前端组件与页面测试）；本轮浏览器验证教师/管理员图表与数据表渲染 | DEMO 无等级时不展示等级带；趋势不可比不连线；情景模拟不写回 | 前端 `AdminAnalytics*.test.ts`、`StudentGrowth*` 相关组件测试在 24 文件 94 项中通过（20:23，未在本轮重跑）；浏览器 `analytics_flow.mjs` 验证 DEMO 页面提示“未配置等级/不展示等级构成”，图表与数据表正常渲染；无趋势图（R04 未实现），因此“跨版本不混趋势”当前只做规则/说明层面验证 | 前端测试记录（20:23）；[evidence/analytics/fr06-teacher-batch-analytics.png](evidence/analytics/fr06-teacher-batch-analytics.png)、[fr06-admin-analytics.png](evidence/analytics/fr06-admin-analytics.png) | 部分已测；跨批次/跨学期趋势未实现（R04），不宣称趋势连线已验收 |
| A15 | 教师授权 batch 1（5 有效样本）、batch 3（4 有效样本）；教师未授权 batch 2；管理员全局分析 | 教师仅见授权批次；小样本隐藏；无个人排名；管理员不返回个人明细 | 浏览器真实接口：teacher1 打开 batch 1 显示 KPI/图表且页面与 CSV 均无学生姓名/账号；batch 3 显示“样本不足，已隐藏”且导出禁用；batch 2 显示“您未被授权访问该班级”错误态、无指标/图表；管理员页仅展示聚合结果与治理信息，无个人明细；`analytics_flow.mjs` 10/10 通过 | [evidence/analytics/analytics-flow-latest.log](evidence/analytics/analytics-flow-latest.log)、[fr06-teacher-small-sample.png](evidence/analytics/fr06-teacher-small-sample.png)、[fr06-admin-analytics.png](evidence/analytics/fr06-admin-analytics.png) | 已测（隔离库真实浏览器）；未测物理打印/屏幕阅读器 |
| A16 | 管理员全局分析默认 DEMO_2024（5 有效样本）：规则版本覆盖、模型与报告质量、数据质量；切换聚合维度 | 管理员可查看全局聚合与治理信息；无隐私泄露；筛选变化触发重新汇总 | 浏览器确认管理员页展示 KPI、规则版本覆盖、模型与报告质量（报告完成/回退/待处理、模型调用/回退/冲突计数）、数据质量；页面与导出 CSV 无学生姓名/账号；切换“按专业”后 `/api/v1/analytics/admin/overview?dimension=MAJOR` 返回 200 且筛选摘要更新，切回“按班级”正常；`AnalyticsIntegrationTest` 模型质量/审计证据见 `docs/evidence/fr06/a16-governance.md` | [evidence/analytics/fr06-admin-analytics.png](evidence/analytics/fr06-admin-analytics.png)、[fr06-admin-analytics.csv](evidence/analytics/fr06-admin-analytics.csv)、`docs/evidence/fr06/a16-governance.md` | 已测（当前范围，系统侧 + 隔离库浏览器）；“不同规则版本不混趋势”待 R04 趋势 | 
| A17 | 390px 视口、CSV/PNG 下载、教师/管理员页、无控制台异常；性能 5,000 学生基准 | 390px 无横向溢出；CSV/PNG 可下载且文件名/内容正确；无控制台异常；性能基准满足已记录值 | 浏览器确认教师端与管理员端 390×844 均无横向溢出；CSV 下载文件名以 `.csv` 结尾并含导出时间/范围/小样本规则，无个人字段；PNG 下载文件名以 `.png` 结尾、文件头为 PNG 且 >5,000 字节；两角色控制台无未预期错误；性能 p95 329.9 ms 为 01:25 历史基准，本轮未复测 | [evidence/analytics/README.md](evidence/analytics/README.md)、`fr06-*-analytics.csv`、`fr06-*-chart.png`、`fr06-*-390.png` | 部分已测：已覆盖 390px/CSV/PNG/浏览器控制台；**未测**物理打印/PDF、屏幕阅读器、灰度、键盘全程、Firefox/Safari、真实手机、完整 `browser_flow.mjs`、性能复测 |

#### 本轮 E2E 复跑与环境说明

1. `AnalyticsIntegrationTest` 21:48 在 `health_check_test` 重建并写入合成夹具（13/13）；随后隔离后端 18090 以同一数据库启动（`EXT_BOOTSTRAP_FROM_ENV=false`、`MODEL_EXTERNAL_ENABLED=false`，未调用模型）；构建产物 5173 以 `VITE_PROXY_TARGET=http://127.0.0.1:18090` 临时预览，运行 `node tests/e2e/analytics_flow.mjs`（21:52，10/10）。结束后停止隔离后端/预览，恢复开发后端 18080（新 jar）与前端 `npm run dev` 5173。
2. `growth_flow.mjs` 21:55 在开发库 18080 新 jar 上复跑 13 步 19/19：步骤 1/2 兼容“本周课次已全部完成”与已授权状态；步骤 6 更新为“外出就餐（默认）+ 自由查询（模型路由只读）+ 食堂选餐（可选）”，并在验证前通过管理员界面重新确认今日午餐的米饭/清炒青菜/卤蛋三条供应（超 24h 过期自动排除规则生效后恢复推荐资格）。脚本未重置开发库，仅产生演示操作记录。
3. 后端全量 21:57：`.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test` → 151/151（16 个测试类，37.387 s，BUILD SUCCESS），含 AUD-06 新增的教师只读/写 403 断言；未重跑前端全量（20:23 的 24 文件/94 项为最近全量结果）、未重跑性能基准、未做物理打印/读屏/灰度/Firefox/Safari/真实手机、未重跑完整 `browser_flow.mjs`。
4. 复现脚本与环境详见 [evidence/analytics/README.md](evidence/analytics/README.md)、[evidence/fr06/README.md](evidence/fr06/README.md)；不得将本地合成夹具/隔离库结果写成开发库实测数据。

### 43. 五项 AUD 最终全量回归（2026-12-27 01:27，Asia/Shanghai）

[回归前归档](regression/20261227-0122/before.zip) 含全部 368 个证据文件（334 张 PNG）、两份原始记录及两个 AUD 脚本，372 项已逐一核对 [SHA-256](regression/20261227-0122/sha256.csv)。回归后 368 个证据原件哈希均未变化。归档 SHA-256 为 `336F949C15081DC5507E0FC2D47D46B7B0A29528482CA8E05FF8CCF48D9D8157`。

回归前测试库已无 aud03mock 输出、扩展审计行或 MODEL_ROUTE_SWITCH 记录。可追溯证据为 [原审计摘要](evidence/aud03-local/audit.json)、截图与历史记录。另存 [回归前在库审计索引](regression/20261227-0122/before-audit.tsv)，只保留事件编号、操作、对象类型和时间，不能据此恢复原始审计行。

首轮 Maven 155 项中 6 项失败，0 错误、0 跳过，耗时 53.846 s。GrowthIntegrationTest 的应用时钟已固定到 12 月 25 日，过期预览夹具仍按数据库 NOW() 减 5 分钟，导致预览被错误确认并影响后续用例。改用注入的 Clock 生成过期时间并断言恰好更新一行。原 409 PREVIEW_EXPIRED 断言保留。首轮前端 124 项通过，但出现 3 条 el-icon 未注册警告。ReportPanel.test.ts 与 ScoreBreakdown.test.ts 显式注册 ElIcon 后重跑，警告消失。只修改这三个测试文件，无业务代码、依赖或迁移变动。

本次未重跑浏览器 E2E、外部模型或性能基准。p95 329.9 ms 仅为历史值；12-27 00:53 独立基准日志 worst p95 398.5 ms（`taskF-backend-test2.log`，已入库；未更新落盘报告）为更晚的独立运行记录，非本次 01:27 回归结果。 [测试摘要](regression/20261227-0122/results.txt)

Java 17.0.17、Node 24.24.0。确认 127.0.0.1:3307/health_check_test 位于项目隔离目录，仅 7 个测试账号且无其他库连接后串行执行。前端 TEMP/TMP 使用 frontend/.tmp-build/aud-final-0122，已清理该子目录。

| 阶段 | 命令 | 修复后实测 |
| --- | --- | --- |
| 后端全量 | `.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test` | 17 类 155 项，0 失败、0 错误、0 跳过，42.921 s |
| 前端类型检查 | `node node_modules/vue-tsc/bin/vue-tsc.js --noEmit` | 退出码 0，8.84 s |
| 前端单测 | `node node_modules/vitest/vitest.mjs run` | 29 文件 124 项，0 失败，10.63 s |
| 前端生产构建 | `node node_modules/vite/bin/vite.js build` | 退出码 0，10.27 s |

覆盖 AUD-02 国标与 CSV、AUD-01 快捷代申请、AUD-03 报告冲突、AUD-04 模型权限与审计、AUD-07 未知路由及安全响应头。SQL 复核 14 次成功迁移、39 张业务表，GB_2014 v1 共 8 组 1004 条，DEMO_2024 v1 共 6 条。

### 44. RES-01 双人人工核算准备（2026-12-27 01:34，Asia/Shanghai）

[核算表归档原件](evidence/rule-audit-30.xlsx)依照[计划 §4](剩余缺口落地影响面与RES-01用例计划.md)，保留 C01～C32 和全部 8 组。C16 与 C01 同输入。另列 S01 整数截断、S02 正负小数舍入、S03 与 C22 同为引体 21 次的跨年级对照。补测单列，人工签核 0 例。

**系统输出（非人工）**。01:32:21 使用独立 Java 17 导出程序，通过 JDBC 只读查询本机 3307 的 health_check_test 中 GB_2014 v1 规则集、1004 条规则及项目字典。将虚构测量值串行传给 ScoringEngine.score，规范值来自 MeasurementPrecision。使用正式规则离线试算，未建业务批次。力量加分由耐力替换成无附加分的 270 秒后重算取得，耐力加分为原附加合计减力量加分。

- 原计划 30 例返回分数。C30 缺 run50 返回 MISSING_ITEMS，C31 跳远 −1 返回 VALIDATION_ERROR，均无总分。未验证 HTTP、入库或发布拦截。
- C09 的 6.79 和 C10 的 6.80 均为 6.8 秒、95 分，与计划中两者跨档的描述有出入。C11 为 6.9 秒、90 分。C21、C32 均为 100 + 20 = 120，封顶扣减 0，未覆盖超限扣减。
- 3 例补测均返回分数。S01 肺活量、跳远、引体、耐力分别规范为 3099、207、9、268。S02 身高、体重、体前屈为 175.2、67.5、−1.3。S03 与 C22 力量加分分别为 2、1。
- 回读 6 张表，350 个公式无缓存错误。甲乙核算区、复核区与交接签字时间为空。导出后仅在内存用合成数据检查正常、缺项、无效及同总分单项差异，未保存模拟填写。未在桌面 Excel 验证，未运行全量回归、E2E 或性能基准。

归档原件 SHA-256 为 `4DB241A7CFE7808A1700740BEDED880856A8AF2CF01F50B920F469A06C31F8D0`。分别分发原始输入和对应空白核算页，按标准原表独立签核后再合并复核，另存签核版。

### 45. RES-02 基础报告双评准备（2026-12-27 01:38，Asia/Shanghai）

按[对照方案 §1～3、§6](report-comparison-plan.md)归档[双评工作簿](evidence/res02-review.xlsx)和[虚构输入、评分事实、建议与模板快照](evidence/res02-samples.json)。两份均供协调人保管，含来源信息，不直接交给评价人。

- **离线实测**。Java 17 独立程序只读查询本机 3307 的 health_check_test，取 GB_2014 v1 的 1004 条规则、项目字典及 6 条已审核建议。P01～P20 均为虚构的当次完整成绩，无历史变化。串行调用 ScoringEngine，每份按返回顺序编号 F1～F7，再关闭外部调用执行 ReportGenerator.generate。20 份均为 TEMPLATE（template-v1，提示词 v1）。未写 reports 表，未访问外部模型。主动关闭调用不计模型失败。
- **覆盖**。8 组，优秀 5、良好 3、及格 10、不及格 2。含并列、分差较大、BMI、进位、加分及封顶。缺项无法生成完整基础报告，不占 20 份名额。未混用扩展报告、成长周报或合成模型输出。
- **工作簿验证**。10 页，40 个随机排列的盲号位置，其中 20 个模型位置待补。回读确认已有 20 份摘要，甲乙评分、核对输入、意见、签名、日期与复核区均空白。用仅在内存中构造的两组配对检查双人均分、样本标准差、绝对差和同分计数，未保存模拟评分。未在桌面 Excel 中实测，未跑全量回归、E2E 或性能基准。
- **统计口径**。易读性、建议相关性和事实准确性各 1～5 分，另作五项事实核对。按来源用逐份双人均分计算均值和样本标准差，逐份计算双人绝对差。差值 ≥ 2 仅作复核提示。未配对、未签核或模型回退不纳入对照统计。

完整配对 0 组，人工双评 0 组。尚无真实模型质量、人工一致性或回退率结论。

### 46. H-02 完整 `browser_flow.mjs` 回归（2026-12-27 02:04，Asia/Shanghai）

按交接总表 H-02 与 `docs/需求实现文档.md` §6.5 第③项执行完整演示主链路浏览器回归。环境：JDK 17.0.17 后端 `18080`、前端 `5173`、MySQL `3307`；`health_check` 已先备份并重建为空库，经 Flyway V1～V14 迁移后执行 `python scripts/seed_demo_flow.py --base http://127.0.0.1:18080`，再以 `HC_FRONTEND=http://127.0.0.1:5173` 运行 `node tests/e2e/browser_flow.mjs`。未改业务代码、迁移、评分规则或数据口径，未调用真实外部模型；数据为虚构演示数据，DEMO/模板回退口径不变。

**脚本适配（`tests/e2e/browser_flow.mjs`）**

| 位置 | 12-26 UI 改版后的变化 | 本轮处理 |
| --- | --- | --- |
| 学生首页 | 报告由内联展示改为「单项得分与薄弱项 / 教师解读报告」页签 | 点击「阅读解读报告」后校验「固定模板报告」「50 米跑：80.0 分」「引用事实」；新增 `10b-student-report.png` |
| 学生历史 | 拆为「成绩对比 / 可比趋势 / 全部记录」三页签，趋势和详情入口分属不同页签 | 先在默认页签校验可比性与 +6.0，再点「可比趋势」校验可比记录 2 条与 canvas，最后点「全部记录」打开详情抽屉；新增 `11b-student-history-trend.png` |
| 教师首页 | 历史对照批次操作按钮改名 | 点击「进入成绩登记」进入 batch 2 |

**实测结果**

- 退出码 **0**；**通过步骤 25 项**；脚本输出“浏览器控制台无未预期错误”。完整日志：[browser-flow-latest.log](evidence/browser-flow-latest.log)。
- 依次通过：登录与错误口令 → 学生甲首页/报告/历史对比/趋势/详情抽屉/退出 → 学生丙空态与免测待审 → 教师 CSV 错误预检/确认导入/删除草稿 → 教师逐条补测录入/80.0 分/模板报告/复核发布/免测审核 → 未授权教师 403 → 管理端账号/班级/项目/规则草稿/审计 → 学生丁补测与 403 路由 → 390px 移动端。
- 本轮写/重生成 30 张截图：25 张截图内容更新（`02-login-error`、`10`、`11`～`13`、`20`～`30`、`40`～`46`、`50`、`71` 等）、2 张新增（`10b`、`11b`）、3 张字节不变（`01`、`60`、`70`）。截图仍写入 `docs/evidence/`；原有 `docs/regression/20261227-0122/` 是 01:27 时的历史归档，不能视为本次刷新后的哈希清单。
- 演示库备份位于 `.runtime/h02-backup-20261227-015929/`（回归前 SQL 与 `evidence/` 副本）；备份不进入仓库。运行后 `health_check` 为 seed + E2E 写入后的演示状态。

**边界**

- 本轮运行于冻结前工作区（commit `a3b0ba9` 加并行会话未提交的 `AppLayout.vue`/`EChart.vue`/`main.css` 改动）；该前端代码此后未再变，并已随 H-04b 冻结提交 `bcbde21`（2026-12-27 02:18:06）入库；H-04b 未重跑 `browser_flow.mjs`，本节为冻结前最后一次完整浏览器实测。
- 25 步脚本覆盖传统体测主链路，未新增 V14 通知、账号 CSV 导入、国标样例导出、GB_2014 页面等新入口的浏览器断言；这些由相应集成/前端测试及定向 UI 证据覆盖，不能写成 `browser_flow` 已覆盖全部新增功能。**H-04c 补注（2026-12-27）**：本节 30 张截图与 `browser-flow-latest.log` 为更名前（FitInsight）旧品牌；post-freeze 工作区前端 32/138，尚未重跑 `browser_flow`；待 H-04c。
- 本轮未重跑后端、前端、性能基准或外部模型；H-04b 冻结前另跑后端 155 项（02:14:03，`taskH-backend-full.log`）与前端 typecheck/Vitest 29 文件 124 项/build（`docs/regression/20261227-0214/results.txt`），均通过，见 §47。H-03 全量文档数字同步已完成（§47）。


### 47. H-03 文档数字与证据时点冻结（2026-12-27 02:37，Asia/Shanghai；仅文档）

按 task-2/H-03 执行全量文档数字、状态与证据时点统一；**未改代码、迁移、测试、证据文件或论文图形，未运行 Maven/Vitest/构建/浏览器/性能/真实模型**。冻结时点为 commit `bcbde21`（2026-12-27 02:18:06，49 files）；**该 commit 不是最终工作区冻结**，其后并行会话未提交改动（`AdminItems.vue`、`AdminRules.vue`、`AppLayout.vue`、`NotificationPanel.vue`、`format.ts` 等；性能 02:21 重跑 469.009 ms 的 `analytics-perf-5000.{json,md}`；以及 EXAM-04 公告弹层新需求、品牌名/图 2-1 等）待 H-04c 复核，不代表最终冻结基线。

**冻结时点基线**（与 `docs/需求实现文档.md` §1/§7.3、`docs/progress.md` §68 一致）：
- V1～V14 / 39 张业务表 / 26 Controller / 147 条唯一路径（146 映射注解）/ `views` 41 个 `.vue`（38 页面 + 3 嵌入组件）。
- 后端 17 类 155 项：H-01 01:25:21（42.921 s）；H-04b 冻结前 02:14:03（46.876 s，隔离库 `health_check_test_h01`；`taskH-backend-full.log`、`docs/regression/20261227-0214/results.txt`）。
- 前端 29 文件 124 项 + typecheck/build：H-01 01:25 批次；H-04b 冻结前 typecheck 24.9 s / Vitest 31.4 s / build 17.0 s（`docs/regression/20261227-0214/results.txt`）。
- `browser_flow.mjs` 25/25（2026-12-27 02:04，退出码 0，无未预期控制台/页面错误；`docs/evidence/browser-flow-latest.log` 已入库）。**边界**：传统体测主链路；未新增 V14 通知、账号 CSV 导入、国标样例导出、GB_2014 页面等新入口断言；H-04b 未重跑。
- 性能：冻结时点证据为 00:53 独立日志 worst p95 398.5 ms（`taskF-backend-test2.log`，已入库；`GB:GRADE` 398.5、`GB:CLASS` 364.5、教师 1,000 人大班 79.4；未更新落盘报告）；329.9 ms 为冻结提交内 12-26 01:25 历史报告；post-freeze 02:21 重跑 worst p95 469.009 ms（工作区 `analytics-perf-5000.{json,md}` 已更新为 469.0 ms，未提交、待 H-04c），不作冻结基线。
- 证据入库：`bcbde21` 时 `git ls-files docs/evidence` = **374**；`docs/regression/20261227-0122`、`docs/regression/20261227-0214` 与关键日志已 `git add -f` 入库；`.gitignore` 未改；`docs/evidence/res02-live/`（20 份 `glm-5.3-flash` 真实 MODEL 输出，未入库、无人工评分、权威套未定）、`tests/e2e/docs/`、`docs/evidence/a17/`（task-3 进行中，未入库/未合并验收）、task-4 新文件等未纳入冻结基线。
- 人工/边界：RES-01 工作簿 35 例（C01～C32 + S01～S03），人工签核 0 例；RES-02 基线套缺 20 MODEL、`res02-live/` 20 份未入库/权威套未定、人工双评 0 组；A17 仍部分（物理打印/PDF、真实读屏、灰度、键盘全程、200%/跨浏览器未闭环；task-3 产出为后续、不写成已验收）；EXAM-01/06 方案 B、AI-01/04/05/07 等决策项未实施（AI-01 如需新迁移应为 V15+）；V14/GB 新入口未进 browser_flow。

**文档同步**：README、`docs/需求实现文档.md`、`docs/未完成功能需求与实现路线.md`、`docs/FR-06_未完成功能需求与验收.md`、`docs/功能检查与不足点清单.md`、`docs/test-record.md`、`docs/论文图形集.md`、`docs/AI交接_未完成子任务清单_2026-12-27.md`、`docs/demo-script.md`、`docs/deployment.md`、`docs/architecture.md`、`docs/api.md`、`docs/04_综合提升平台AI提示词.md`、`docs/开题口径与剩余缺口深度调研分析.md`、`docs/剩余缺口落地影响面与RES-01用例计划.md`、`docs/fr06_execution_plan.md`、`docs/需求分析.md`、`docs/report-comparison-plan.md`、`docs/growth-delivery.md`、`docs/可行性研究与同类系统功能差距分析.md`、`docs/功能实现调研与需求分析及图形可视化优化研究.md`、`docs/UI问题修复变更说明_2026-12-27.md`、`docs/audit/2026-12-26-*.md`、`docs/progress.md` §68；历史章节保留并标注“历史时点/历史值”；`docs/evidence/**` 与 `docs/assets/thesis-figures/**` 未由 H-03 修改（并行会话对其的改动不属 H-03）；图 3-1 图内仍为 V1–V13/38 表，已标时点并列为重绘/图注待办。

**grep 核验**：旧数字/旧状态（151/16 类、24 文件 94 项、25 文件 103 项、140 路径、V13/38 表、329.9 ms 当前值、browser_flow 未重跑、无 Git 仓库、AI-01 需 V14 等）只余历史章节/历史快照/历史稿/审计记录/图 3-1 时点说明/图内文字等明确历史上下文；`30 组` 仅保留于任务书/历史目标与“至少 30 组”要求（RES-01 工作簿现为 35 例）及历史记录；`docs/evidence/fr06/analytics-perf-5000.{md,json}` 工作区已被 post-freeze 重跑更新为 469.0 ms，文档已注明冻结提交内为 329.9 ms 历史报告。

**H-04c 审计（integrator，02:36；不属 `bcbde21` 冻结基线）**：post-freeze 外部改动自洽；当前工作区前端 32 文件 138 项、typecheck/build 通过；新增公告弹层/品牌 FitInsight/约束说明弹窗；H-02 的 30 张截图与 browser-flow 日志为更名前旧品牌、尚未重跑；性能最新 02:21 报告 worst 469.009 ms（含并行负载；`analytics-perf-5000.md` 已同步 469.0），398.5 ms 为 `bcbde21` 冻结时点独立日志，329.9 ms 历史；正式冻结 commit 仍 `bcbde21`，H-04c 未提交。**以上均不作最终基线。**

**后续**：H-04c 收口 post-freeze（含 469.009 ms 复核、AdminItems/AdminRules/AppLayout/NotificationPanel/format 等、品牌/图 2-1、EXAM-04 公告弹层需求、H-02 旧品牌截图重跑）；task-3 A17 证据合并；RES-01/35 例人工核算与 RES-02 正式双评；图 3-1 重绘或时点图注、W5 其余图形与答辩材料；决策门控项。

### 48. RES-02 智谱实测与独立盲评材料（2026-12-27 03:47 补记，Asia/Shanghai）

本节记录本地 res02-live 套，保留 §47 冻结时点。01:39～01:43 只读确认 127.0.0.1:3307 的 health_check_test 有 14 次成功迁移、GB_2014 v1 共 8 组 1004 条规则。读取[冻结档案](evidence/res02-samples.json) P01～P20，未重算或覆写。独立 Java 17 程序调用项目 ConfigurableModelClient、ReportGenerator 和 ReportOutputValidator，不写 reports 表。使用环境变量 ZAI_API_KEY，仅向智谱发送事实编号、项目编码、分值及白名单编号与适用项目，无姓名账号。

- glm-5.3-flash，提示词 v1，温度 0，超时 60 秒。首例 10.394 秒通过后串行完成其余 19 例。20 次真实请求，20 次 COMPLETED 且来源 MODEL，失败 0、回退 0、无重试或 Mock。调用累计 200.914 秒，平均 10.046 秒。见[逐次记录](evidence/res02-live/attempts.jsonl)及[输出与独立失败清单 failures](evidence/res02-live/coordinator.json)。
- 后端校验 JSON 字段、项目及事实归属、强弱顺序、建议白名单、摘要长度及数字。人工仍须评价表述、相关性和事实准确性。
- 20 份固定模板与 20 份模型报告打乱编为 V01～V40。[甲卷](evidence/res02-live/RES-02_独立盲评_甲.xlsx)和[乙卷](evidence/res02-live/RES-02_独立盲评_乙.xlsx)各 4 页。逐份回读比对五字段及编号，检查文件内部无来源标签、隐藏表和对方评价页。人工评分、意见、签字和时间均空白。未在桌面 Excel 实测。

[协调人总表](evidence/res02-live/coordinator.xlsx)与 JSON 含来源，不对评价人分发。人工双评 0/20 组，尚无人工质量结论。

### 49. RES-02 回收与统计脚本（2026-12-27 03:49，Asia/Shanghai）

[回收脚本](../scripts/res02_collect.py)仅用 Python 3.10+ 标准库。协调人保留两份签核原件，先人工核验签字真实性及材料版本，再在项目根目录执行以下示例，替换甲乙路径并指定不存在的输出目录。

```powershell
python scripts/res02_collect.py --a "回收/甲.xlsx" --b "回收/乙.xlsx" --key docs/evidence/res02-live/coordinator.json --out "回收/统计01"
```

仅适用 §48 的 V01～V40。甲乙均须填写三项整数分、五项是非核对、本人文字签名及日期时间。每人签名保持一致，两人不同。按盲号配对并核查档案与来源映射，忽略原表 L 列缓存，按五项重新判断是否全部通过。核对填否的报告仍计入统计。单元格或配对异常见校验清单.csv，错误退出后换新目录重跑。结构、公式或路径异常直接报错。

全部通过才生成差异汇总.csv 与论文统计表.csv。按来源、维度分别计算 20 份报告的双人均分及其样本标准差、平均绝对差、同分数与同分率（0～1）、差值至少 2 分的数量。事实核对通过数按报告计，跨维度重复展示，不累加。表内不导出签字和自由文本，典型分歧按盲号回看原件。来源信息仅限协调人。

**独立合成夹具实测**。使用内置 Python 执行 `python -B scripts/test_res02_collect.py`，12 项通过，0 失败，0.364 秒。覆盖反序配对、统计值、拒绝覆盖、缺项缺行、重复、越界及非整数、签名缺失或相同、日期、错档、核对漏填、公式和映射异常。仅在临时目录生成测试数据，未以正式卷跑统计。正式两卷 SHA-256 前后一致。人工双评仍为 0/20 组。

### 50. RES-01 人工核算回收与差异统计（2026-12-27 13:16，Asia/Shanghai）

[回收脚本](../scripts/res01_collect.py)使用 Python 3.10+ 标准库。协调人先核实独立签核原件和原始输入版本。在项目根目录替换路径运行，输出目录须为新目录。

```powershell
python scripts/res01_collect.py --a "回收/甲.xlsx" --b "回收/乙.xlsx" --out "回收/RES01-01"
```

- 读取两份文件的「核算甲」「核算乙」工作表。以 §44 的 [冻结原件](evidence/rule-audit-30.xlsx)「系统结果」为准，命令行核验原件 SHA-256。按编号配对，要求 C01～C32 与 S01～S03 齐全。C01、C16 同输入仍按两个计划编号统计。
- 核对分组、状态、必填字段、精度、单项与加权分 0～100、单项加分 0～10、加分合计及扣减 0～20、总分 0～120、等级、依据、签名和时间。异常行只填状态、异常项目、依据、签名和时间。每人文字签名一致，两人不同。拒绝输入公式。脚本无法证明签字真实性或独立核算。
- 数据异常写校验清单.csv 并停止统计。文件、表头、公式或版本错误直接退出。完整时输出差异汇总.csv 与论文统计表.csv。逐例列出甲对系统、乙对系统、甲对乙的差异字段和总分差（前者减后者）。只做比对，原因留给人工复核。
- 分开统计计划计分 30 例、计划异常 2 例与补测 3 例。全字段一致率以各组案例数为分母，涵盖状态、BMI、单项、加权、加分、扣减、总分、等级、异常项目与规范值。总分和等级一致率、平均与最大绝对误差限双方均有分数的案例，无可比值留空。三方全字段一致数在三行重复展示，不得累加。

**独立合成测试**。用内置 Python 运行 `python -B scripts/test_res01_collect.py`，13 项通过，0 失败，0.719 秒。覆盖反序、同总分异单项、状态分歧、异常误填零、分母与误差、缺行缺项、重复、错组、越界、签字、时间、公式及拒绝覆盖。仅使用临时目录内独立生成的甲乙和系统夹具。正式工作簿仅查看结构与校验哈希，前后 SHA-256 一致。未生成正式统计或人工结论。

### 51. RES-01 独立核算卷检查（2026-12-27 13:18，Asia/Shanghai）

由 §44 归档生成[甲卷](evidence/RES-01_独立核算_甲.xlsx)和[乙卷](evidence/RES-01_独立核算_乙.xlsx)。每卷仅有填写说明、原始输入和本人核算页。逐格回读比对原始输入 B5:O40、核算页 B5:AE40，均与原件相同。工作簿内部检查未发现公式、外链、系统结果、差异汇总或对方信息。原件 SHA-256 保持不变。

使用 res01_collect.read_sheet 分别读取 35 行，编号集合均为 C01～C32 和 S01～S03，数据行只有编号、分组有值。空白卷仅检查读取兼容性，不作为签核完成的输入。独立合成回归 `python -B scripts/test_res01_collect.py` 13 项通过，0 失败，0.722 秒。未在桌面 Excel 实测。

### 52. RES-01 与 RES-02 独立分发包（2026-12-27 13:19，Asia/Shanghai）

[甲卷](evidence/res-distribution/人工验收_甲卷.zip)与[乙卷](evidence/res-distribution/人工验收_乙卷.zip)分别通过 ZIP 完整性及文件白名单检查。每包仅有本人核算卷、V 版盲评卷与填写说明。两份 Excel 与各自原件逐字节相同。核算 3 页、盲评 4 页，均可见。检查内部 XML 和附件，未发现对方卷别、系统结果、来源映射、模型标签、外链或批注。回收脚本只读识别每人 35 个核算编号及 40 个盲号，人工输入区为空。

Python 3.12.16 串行运行 scripts/test_res01_collect.py（13 项，0.625 秒）和 scripts/test_res02_collect.py（12 项，0.312 秒），合成测试共 25 项，0 失败。未执行正式回收或代填。使用[协调人指南](RES-01与RES-02协调人回收与统计指南.md)分发，勿发送整个目录。

### 53. RES-01、RES-02 分发包到统计表的隔离演练（2026-12-27 13:22，Asia/Shanghai）

**仅合成夹具，未产生人工证据。** 在项目根目录执行 `python -B scripts/rehearse_res.py`。本机使用内置 Python 3.12 与 Node 自带环境的 @oai/artifact-tool 读写演练副本，仅演练需要该工具，回收命令仍只依赖 Python 标准库。[演练入口](../scripts/rehearse_res.py)检查 ZIP 清单及 CRC，甲乙分目录解压，复制冻结系统原件、来源映射和回收脚本到临时目录。[夹具生成器](../scripts/res_fixture.mjs)只在演练标记目录生成带 SYNTHETIC 标识的测试卷，使用独立构造的分数和测试标记，乙卷逆序。串行执行真实 CLI，读取 CSV 验证，不保留填写副本及统计文件。

首轮 RES-01 接受当天未来签核时间。两脚本原先仅比较日期，均已改为比较完整时间。修复后重新解压并运行全流程，退出码 0，耗时 9.33 秒。

| 校验场景 | RES-01 | RES-02 |
| --- | --- | --- |
| 正常输入含可比差异 | 35 行明细、9 行统计 | 40 行明细、6 行统计 |
| 空白卷 | 拦截，280 条问题 | 拦截，800 条问题 |
| 组合异常 | 拦截，9 条问题 | 拦截，8 条问题 |
| 当天未来签核时间 | 拦截，1 条问题 | 拦截，1 条问题 |
| 重复输出目录 | 拒绝，原统计不变 | 拒绝，原统计不变 |

问题数按校验项计。组合异常覆盖重复、缺失、错组或错档、越界、漏签、异常行填零或漏核对。数据错误仅生成校验清单，RES-02 空映射在创建输出目录前拒绝。正常路径核对总分差、同分异项、异常分母、双评均分、标准差、绝对差和核对分歧。临时目录自动清理，11 份归档材料 SHA-256 前后一致。

串行回归 `python -B scripts/test_res01_collect.py` 13 项通过（0.583 秒），`python -B scripts/test_res02_collect.py` 12 项通过（0.318 秒），共 0 失败。未使用桌面 Excel 或真实签核件。

### 54. 桌面 Excel 兼容性验收（2026-12-27 13:26，Asia/Shanghai）

Windows 本机 Microsoft Excel 16.0 Build 20625，PowerShell STA 通过 COM 调用独立隐藏实例。使用内置 Python 执行 `python -B scripts/rehearse_res.py --excel`，由[桌面验收脚本](../scripts/res_excel_check.ps1)在临时目录内串行打开甲乙两包的 4 份副本。仅用 SYNTHETIC 数据。修复后全流程退出码 0，11.67 秒。

- 核算卷检查首尾行 D 状态、S 等级。盲评卷检查首尾行 D:F 整数 1～5、G:K 是否。共检查 40 个位置。列表可用，Excel Validation.Value 能识别有效和无效值。原包四卷均未启用无效输入停止提示，不能依赖桌面端阻止错误输入。仅在临时副本启用 ShowError，保存重开后核实停止样式及校验。未人工点击下拉箭头或弹窗。
- 4 份均完成填写、计算、另存 XLSX、关闭和重开，盲评 L6 分别返回通过和未通过。首次对接发现 Excel 将数值 -2.2 保存为 -2.2000000000000002，66 个合成值被误拒。res01_collect.py 对数值单元格采用等值 binary64 短表示后执行原精度检查，文本不放宽，-2.21 仍被拒绝。
- 两个 CLI 实读 Excel 保存件。核算输出 35 行差异、9 行统计，盲评输出 40 行差异、6 行统计。空白、组合错误、未来签核时间、重复输出及错误映射按 §53 预期拦截。两组单测分别 15/15（0.745 秒）、12/12（0.315 秒），0 失败。
- 临时副本和统计文件已清理，11 份材料 SHA-256 未变。正式分发包未应用停止提示设置。未产生人工签核、盲评或论文结果。

### 55. RES 正式分发 v2 停止提示回归（2026-12-27 13:28，Asia/Shanghai）

从只读原件另存四份空白卷至 res-distribution-v2。原 ZIP 及原工作簿保留。核算 D6:D40、S6:S40 和盲评 D6:F45、G6:K45 启用 ShowError、停止样式与中文提示。核对新旧非空单元格及展开后的共享公式，数据相同。每包仅本人两卷和说明，输入栏空白，未发现来源映射或对方信息。

- 本机 Excel 16.0 Build 20625，执行 `python -B scripts/rehearse_res.py --excel`，11.75 秒，退出码 0。验收脚本不再修改提示设置。解压后直接检查 8 个区域、首尾行 40 个位置的规则及有效和无效输入，临时合成填写、保存、重开后复查，80 行盲评公式结果正确。COM 检查，未人工点击弹窗。
- 核算生成 35 行差异、9 行统计，盲评 40 行差异、6 行统计。空白、组合错误、未来签核、重复输出、错误映射均拦截。普通隔离演练也通过。17 份材料回归前后哈希相同，旧包哈希与首次打包记录一致。临时文件已清理。
- 串行运行 test_res01_collect.py 和 test_res02_collect.py，分别 15/15（0.735 秒）、12/12（0.325 秒）。未生成正式人工结论。

v2 ZIP SHA-256 校验值

- 甲卷 `54f7c989a86e9f9015aac79bbd36337b754471f60f1a01f95adbc700622f2a4c`
- 乙卷 `cca1aa84aefd7a850709b7a9f4409677e2f72628fbf0f3ba3db565d4b5181d43`

### 56. 当前工作区串行全量回归（2026-12-27 23:03，Asia/Shanghai）

**2026-12-27 23:03 工作区回归基线（Asia/Shanghai）** · 以 `af4d99a` 加未提交源码为准。Flyway V14、39 张业务表、GB_2014 v1 共 8 组 1004 条。后端 17 类 155 项、前端 35 文件 162 项全部通过，类型检查及生产构建通过。

测试配置默认 3306，本次显式设置 TEST_DB_URL 指向 127.0.0.1:3307/health_check_test。运行前后查库均为 0 个其他连接。测试库执行 clean/migrate，未连接开发库。后端源码无改动。前端无 npm，使用 Node 直调，TEMP/TMP 指向 frontend/.tmp-build 下本轮独立目录，结束后清理该子目录。

| 工作目录 | 命令 | 实测结果 |
|---|---|---|
| backend，JDK 17.0.17 | `.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test` | 155 项通过，失败、错误、跳过均为 0，34.762 秒 |
| frontend | `node node_modules/vue-tsc/bin/vue-tsc.js --noEmit` | 首次 TS2559，明确 Axios 配置类型后退出 0，9.08 秒 |
| frontend | `node node_modules/vitest/vitest.mjs run` | 35 文件 162 项，失败 0，25.80 秒 |
| frontend | `node node_modules/vite/bin/vite.js build` | Vite 6.4.6，退出 0，11.46 秒 |

修复多标签页焦点校验与重新登录的竞态。仅该校验请求的 401 由发起者核对用户对象后处理，常规请求仍走全局处理。新增旧 200、旧 401 和拦截器隔离用例。管理员审计提示改为冲突仅提示，以规则层为准。登录回跳保留合法主区域和公共通知路径，管理员直接访问教学视角的既有权限未改。前端组件及 HTTP 测试使用模拟数据，未运行浏览器 E2E、性能基准、外部模型或人工研究。

[回归证据](regression/20261227-2259/results.txt) · [后端](regression/20261227-2259/backend.txt) · [前端](regression/20261227-2259/frontend.txt) · [构建](regression/20261227-2259/build.txt)

### 57. 个人中心与账户自助改密（2026-12-27 23:37～2026-12-28 00:10 初始实现与验收；00:10 后并行增量见节末，Asia/Shanghai）

本轮新增 `PATCH /api/v1/me/profile`（显示名）与 `PUT /api/v1/me/password`（自助改密），以及 `/account` 个人中心、顶栏入口、API/审计标签与测试。**初始实现（00:10 前）**未修改 `SecurityConfig`、迁移、现有登录/退出/`GET /me`/CSRF 逻辑；不实现管理员重置他人密码、找回密码、强制首次改密、MFA、登录限流/锁定，不新增会话注册表、不主动踢出其他会话。**00:10 后并行增量**新增 V15 凭据版本/旧会话失效、V16 公告管理、账户下拉菜单/切换账号、班级成员导入等，均已保留；本节末尾补充当前状态与复验。工作区已有未提交改动均保留，未提交。

**后端（JDK 17.0.17，隔离测试库 `health_check_test`；运行时从 `.env` 加载 `TEST_DB_URL/TEST_DB_USER/DB_PASSWORD`，不改 `.env`）**

新增 `AccountController`/`AccountService`/`UpdateDisplayNameRequest`/`ChangePasswordRequest`、`UserMapper.updateDisplayName/updatePasswordHash` 与 `AccountIntegrationTest`（8 项）。测试使用随机临时账号，`@AfterEach` 删除该账号及其审计，不修改 seed 账号；本次全量后 `health_check_test` 临时账号与新增动作审计均为 0，保留 7 个用户。

| 命令 | 实际结果 |
|---|---|
| `cd backend; .\mvnw.cmd -B "-Dtest=AccountIntegrationTest" "-DargLine=-Djdk.attach.allowAttachSelf=true" test` | 初始实现 8 项通过，退出码 0，26.997 s；V15 后 00:19 复验 **8/8 通过，13.74 s（Maven 38.375 s）** |
| `cd backend; .\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test` | **初始验收基线：18 测试类 166 项通过，失败/错误/跳过 0**，退出码 0，56.265 s（23:58 最新复跑；23:49 无并行时 45.069 s） |

说明：并行会话的测试/清理进程多次重建 `health_check_test`，运行期间出现 `flyway_schema_history`/业务表缺失等环境性失败（如 23:48 的 121 项中 9 失败/3 错误、后续重跑初段表缺失，均非本任务断言失败）；确认无并行测试负载后重跑 166/166 通过。当时 166 项含并行会话未提交的通知后端与新增 3 项通知测试；本轮新增 `AccountIntegrationTest` 8 项。00:10 后新增 V15/V16、公告/班级导入等改动，当前后端测试文件为 19 个；最新全量基线由并行会话收口，本节的 166 项仅作初始基线。覆盖：

- 未登录 `GET /me`、`PATCH /me/profile`、`PUT /me/password` → 401；已登录缺 CSRF 的 PATCH/PUT → 403 `CSRF_INVALID`。
- 显示名：`trim` 后保存成功、返回更新后的 `CurrentUserResponse`、`GET /me` 同步；请求体额外 `userId` 不生效；空/仅空格/51 字 → 422 `VALIDATION_ERROR` 且 `fieldErrors` 含 `displayName`；审计 `USER_DISPLAY_NAME_UPDATE`、`targetType=USER`、`targetId=当前用户`、固定说明。
- 改密：三字段必填、`newPassword` 过短/过长、`confirmPassword` 不一致（422 `VALIDATION_ERROR` 指向 `newPassword`/`confirmPassword`）；当前密码错误 422 `INVALID_CURRENT_PASSWORD`「当前密码不正确」；新旧相同 422 `PASSWORD_UNCHANGED`「新密码不能与当前密码相同」；成功 204 且响应体为空；旧密码登录 401 `INVALID_CREDENTIALS`、新密码登录 200；BCrypt 哈希变化；审计 `USER_PASSWORD_CHANGE`、`targetType=USER`、`targetId=当前用户`、reason「用户自助修改登录密码」且不含旧/新密码、`$2` 或 `password` 字样。**V15 后并行会话更新断言**：双会话中另一旧会话在下一次请求返回 401 `SESSION_REVOKED`，当前会话可走 DELETE 退出通道后失效，`credential_version` 递增为 1；00:19 定向复验 8/8 通过。

**前端（Node 22.23.2 / npm 10.9.8，TEMP/TMP 指向 `frontend/.tmp-build/account`，结束后清理）**

| 命令 | 实际结果 |
|---|---|
| `cd frontend; npm run typecheck` | 退出码 0 |
| `cd frontend; npm test -- --run` | 初始验收基线 **37 文件 180 项全部通过，0 失败**，18.37 s；00:19 账户定向 5 文件 41 项通过（4.75 s） |
| `cd frontend; npm run build` | 退出码 0，16.30 s |

本轮新增：`AccountCenter.test.ts` 8 项（账号信息/StatePanel；显示名必填、超长、保存成功更新 `auth.user`；后端显示名 422 字段错误；密码必填/8~72/两次一致；当前密码错误 422；403/网络错误；成功提示+`auth.logout()`+登录跳转）；`http.test.ts` 新增 1 项（PATCH/PUT 经统一 http 与 CSRF 拦截器）；`router.test.ts` 新增 1 项（`/account` 三角色可访问、未登录带 redirect）；`postLoginTarget.test.ts` 扩展 `/account` 公共回跳；`format.test.ts` 扩展两个审计标签。当前 180 项含并行会话新增前端用例（含 `AppLayoutNotifications.test.ts` 等）；本轮净新增 10 项。

**定向浏览器巡检（初始实现，顶栏当时为账户区 RouterLink；无头 Edge，5173；登录/退出真实 18080，`PATCH /me/profile`、`PUT /me/password` 路由拦截 mock，未修改演示账号资料/密码，仅正常登录/退出产生会话与 LOGIN/LOGOUT 审计）**

- 初始顶栏用户区为 `A[href="/account"]`，`aria-label`/`title`=个人中心；键盘 focus+Enter 进入 `/account`；1440 无横向溢出，390 页面与顶栏溢出均为 0，卡片宽 358px。00:13 后并行增量改为账户下拉菜单（个人中心/切换账号/退出登录）。
- 显示名前端空值/超长校验、后端 422 字段错误、保存成功后顶栏显示名即时变化；密码必填/两次不一致/错误当前密码 422 错误展示；成功改密出现「密码已修改，请重新登录」、调用退出并跳转 `/login`；无 JS 页面异常。
- 验证期间并行会话于 23:55 重新打包并重启 18080（`target/health-check-backend-1.0.0.jar` 已含 `AccountController` 等类；本任务未自行重启服务）；定向巡检的 profile/password 使用拦截 mock，真实新接口由后端 AccountIntegrationTest 覆盖。完整 `browser_flow`/`growth_flow`/`analytics_flow`/性能基准/真实模型均未运行，未清空开发库 `health_check`。

**真实 18080 API 演练（临时账号；临时账号与全部审计清理）**
- 直连 `http://127.0.0.1:18080`（不经 5173 代理）：登录 200（`Live API User`）→ `PATCH /me/profile` 200 返回「Live API 验收」（额外 `userId` 不生效）、`GET /me` 同步 → 错误当前密码 422 `INVALID_CURRENT_PASSWORD`「当前密码不正确」→ 正确改密 204 → 退出 204 → 旧密码登录 401 `INVALID_CREDENTIALS` → 新密码登录 200（显示名仍为「Live API 验收」）→ 退出 204。
- 检查：`users.password_hash` 变更且为 BCrypt；`audit_logs` 两条动作 `USER_DISPLAY_NAME_UPDATE`/`USER_PASSWORD_CHANGE`，`targetType=USER`、`targetId=当前用户`、固定说明不含密码；临时账号及审计清理为 0，未改 seed 账号。
- 补充修复：真实界面演练发现错误当前密码 422 后 Element Plus 因 `el-form-item required` + 缺少 `el-form :model` 额外显示英文 `newPassword is required`/`confirmPassword is required`；已补 `:model`、移除内建 `required` 规则（保留自有中文校验），AccountCenter 测试新增负向断言并重跑全量通过。
- 修复后真实页面直连复测（00:09～00:10，临时账号）：因并行全链路会话将 5173 的 Vite 代理切至 18081，本次仅在浏览器侧把 `/api/v1/**` 转发到真实 18080（页面仍由 5173 提供，不改 Vite 代理、不干扰并行 18081）。结果：登录 200 → 顶栏个人中心入口（`A[href=/account]`、aria/title=个人中心、桌面标签显示）键盘 Enter 进入 → 显示名保存 200（顶栏即时「验收改名」，刷新后保留；390 卡片宽 358px、页面/topbar 溢出 0）→ 错误当前密码 422（显示中文错误、无英文 required 误报）→ 正确改密 204 → 出现「密码已修改，请重新登录」→ 自动退出到 `/login` → 旧密码登录 401「账号或密码错误」→ 新密码登录 200（顶栏显示「验收改名」）→ 退出 204。实际请求序列与真实 18080 交互完整；`PATCH` 200、`PUT` 422/204、`DELETE` 204、旧密码 401、新密码 200；DB 两组审计与 BCrypt 新哈希正确；临时账号与审计清理为 0；页面无 JS 异常。

**后续并行增量与账户定向复验（00:10～00:20，非本任务初始范围，保留）**
- 后端：`V15__account_credential_version.sql`（`users.credential_version`，改密递增）、`V16__announcements.sql`（公告管理 + 通知公告来源/软删除）、`AccountStatusFilter`/`SecurityUser`/`User`/`UserMapper` 更新；改密后其他旧会话下一次请求 401 `SESSION_REVOKED`，当前会话仅放行退出；`AccountIntegrationTest` 更新为双会话断言；并行会话另增公告管理、班级成员导入及测试（后端测试文件 19 个）。
- 前端：`AppLayout.vue` 账户区改为下拉菜单（个人中心/切换账号/退出登录，键盘/焦点/外部点击/Esc 与 `sessionBusy` 防重复）；`LoginView.vue` 支持 `?switched=1` 提示与切换后登录首页；`AccountCenter.vue` 提示改密使其他已登录会话失效；新增 `AppLayoutAccountMenu.test.ts`、`AdminClasses.test.ts` 等（前端测试文件 39 个）。
- 00:19 账户定向复验：`AccountIntegrationTest` 8/8 通过（13.74 s，Maven 38.375 s）；前端 `AccountCenter`/`AppLayoutAccountMenu`/`LoginView`/`router`/`postLoginTarget` 5 文件 41 项通过（4.75 s）。初始基线 18 类 166 项 / 37 文件 180 项不再作为当前全量；最新全量、公告/导入与迁移口径由并行会话收口。

**边界**：管理员重置他人密码、忘记密码/邮箱/短信验证、强制首次改密、密码过期、MFA、登录限流/锁定仍均未实现；**旧会话失效**已由 00:10 后并行增量通过 `V15` `credential_version` + `AccountStatusFilter` 实现（当前会话退出流程不变，不新增会话注册表、不是实时踢下线）。

### 58. 通知中心读侧升级（P0：服务端分页/筛选、标记未读、未读定时刷新）（2026-12-27 23:36～2026-12-28 00:00，Asia/Shanghai）

只改通知读侧后端与前端，未改 V14/迁移/表结构/4 类通知/触发点，未改 `NotificationPanel.vue`、路由权限或其他模块；工作区既有改动全部保留，未提交。

**后端（JDK 17.0.17，独立测试库 `health_check_test_notify`）**

| 命令 | 实际结果 |
|---|---|
| `.\mvnw.cmd -B "-Dtest=NotificationImportExportIntegrationTest" "-DargLine=-Djdk.attach.allowAttachSelf=true" test` | 7 项通过（n01～n07），失败/错误/跳过 0，退出码 0，11.88 s |
| `.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test` | **18 测试类 166 项全部通过，失败/错误/跳过 0**，退出码 0，测试类耗时合计 72.901 s，Maven 总耗时 01:16（23:52～23:53） |

说明：全量使用独立 schema `health_check_test_notify`（`TEST_DB_URL` 指向 3307），避免并行会话对共享 `health_check_test` 的 flyway clean/migrate 竞争；最初在共享库运行时出现的表结构缺失属环境性失败，独立库 166/166 通过，未触碰开发库。当前 166 项包含本轮通知新增 3 项与并行会话的 `AccountIntegrationTest` 8 项；通知类现为 7 项（新增 n05 分页兼容/越界、n06 筛选/400/401、n07 标记未读/幂等/他人 404）。覆盖：

- 分页：12 条 fixture，`page=1&size=5` → 5 条、total=12、page=1、size=5；`page=3` → 2 条；`page=99` → 空 items、total=12；`page=0` → page=1；`limit=5` 旧模式 → 5 条、total=5、page=1、size=5；`page/size` 与 `limit` 同传时以分页参数为准。
- 筛选：`type=SYSTEM` → total=3、items=3；`unreadOnly=true` → total=6；`type=SYSTEM&unreadOnly=true` → total=1；各次 `unreadCount` 保持全局 6；旧 `limit` 模式也支持筛选；非法 `type=UNKNOWN` → 400 `INVALID_NOTIFICATION_TYPE`；未登录 → 401。
- 标记未读：已读→未读成功、`readAt=null`、全局未读 +1（6→7）；重复调用幂等保持 7；学生对他人通知 → 404 `NOTIFICATION_NOT_FOUND`；不写审计、不新增通知。
- 旧模式回归 `limit=5` 返回最多 5 条且 `total=items.size`。

**前端（本会话 PATH 无 npm；按 §56 使用 DSH 运行时 Node v24.21.0 直调等价命令）**

| 命令 | 实际结果 |
|---|---|
| `node node_modules/vue-tsc/bin/vue-tsc.js --noEmit` | 退出码 0，41.03 s |
| `node node_modules/vitest/vitest.mjs run` | **37 文件 180 项全部通过，0 失败**，12.04 s |
| `node node_modules/vite/bin/vite.js build --outDir .tmp-build-notify`（TEMP/TMP/TMPDIR 指向 `frontend/.tmp-build`） | 退出码 0，Vite 6.4.6，2424 modules，22.07 s；未覆盖 `dist` |

本轮通知相关净新增 8 项：`NotificationCenter.test.ts` 4→11 项（服务端参数、筛选/分页、链接安全、标记未读成功/失败、全部已读、空态/错误重试），新增 `AppLayoutNotifications.test.ts` 1 项（60s 定时、隐藏暂停、可见立即刷新、退出登录与卸载停止）。当前 180 项还包含并行会话的 `AccountCenter` 等新增用户例。

**浏览器（无头 Edge，5173，后端 18080 新 jar，开发库 `health_check`）**

- `tests/e2e/notifications_upgrade.mjs` 在 1440×900 与 390×844 各跑 11 个状态，共 22 张整页截图及 `metrics.json`，证据目录 [notification-upgrade](evidence/ui-audit/notification-upgrade/)。
- 两视口 `problems=[]`：页面横向溢出 0、筛选区溢出 0、分页器溢出 0、真实 JS 异常 0；390px 筛选区自动换行、1440px 同行；正常流程仅登录 bootstrap 401 控制台日志，错误态主动中断请求额外 1 条 `net::ERR_FAILED`。
- fixture：给 `student_a` 增加 12 条 `通知验收` 数据（原 2 条已读，共 14 条/未读 6）；已验证全部/未读/类型筛选、筛选重置、第 2 页、标记未读（6→7）、全部已读（→0）、未读筛选空态、清除筛选、错误态和重试；验收后清理，`student_a` 恢复 2 条已读。未运行完整既有业务 E2E、性能基准、真实模型或人工研究。

文档同步：[api.md §15.1](api.md)、[需求实现文档 §2.6.2](需求实现文档.md)、[progress.md §81](progress.md)、本节；UI 证据与夹具说明见 [notification-upgrade/README.md](evidence/ui-audit/notification-upgrade/README.md)。

### 59. 全链路阶段 A/B 收口与阶段 C/D 准备（2026-12-28 00:22，Asia/Shanghai）

用户 00:21 决定先收口；本轮只冻结阶段 A/B 实测与阶段 C/D 准备，不宣称核心 E2E 五链或阶段 D 已通过。证据索引与下一轮 runbook 见 [docs/evidence/full-chain-20261227/README.md](evidence/full-chain-20261227/README.md)。

| 项目 | 本轮实测/状态 | 证据 |
| --- | --- | --- |
| 后端全量 | 18 类 **166 项**全通过，0 失败/错误/跳过，BUILD SUCCESS，01:03 min，退出码 0 | docs/evidence/full-chain-20261227/backend-full.log |
| 前端 typecheck | vue-tsc --noEmit 0 错误，30.396 s | frontend-typecheck.log |
| 前端 Vitest | **37 文件 180 项**全通过，0 失败/跳过 | frontend-vitest.log |
| 前端 build | 成功，dist 113 资源，Vite 26.08 s | frontend-build.log |
| 后端健康 | 18080 /auth/csrf 200；开发/测试库 Flyway V14 / 39 业务表 | backend-health.log |
| browser_flow | 并行会话 25/25（18081/5173，中间工作区，非最终冻结） | browser-flow.log |
| growth_flow | 并行会话 19/19（同库串联） | growth-flow.log |
| aud_flow | **未通过**（并行会话两次失败：jar 锁/aud-server 日志断言、dedicated model fixture required）；我方 +17 行最小页签/重入适配，待下轮验证 | aud-flow.log、tests/e2e/aud_flow.mjs |
| aud03_local / analytics_flow | **未执行**（需 health_check_test 6 账号 fixture / AnalyticsIntegrationTest 夹具与 18090） | runbook §4.2/§4.3 |
| 阶段 D 脚本 | full_chain_audit.mjs 1524 行与计划已写；静态检查通过；**未运行** | audit-script-plan.md |

**边界**：阶段 A 运行后并行会话仍在改源码（00:20 仍有修改）；5173 被并行会话占用、源码未静默，E2E 无法独占，故阶段 C/D 延后。未改业务代码/DB/迁移；仅 aud_flow.mjs 最小适配与新增 E2E/审计脚本；未提交/未推送。未验证项：aud_flow/aud03_local/analytics_flow、阶段 D、物理打印/PDF、读屏、真实外部模型/高德、RES-01/RES-02 人工双评、决策门控项。

### 本会话任务记录：班级成员名单 CSV 批量导入与任务包3 E2E（2026-12-28 00:16～00:46，Asia/Shanghai）

按本会话用户“任务包1→2→3”的选择，在 `V15` 凭据版本（任务包1）基础上完成 **任务包2：班级成员名单 CSV 批量导入**。任务包3在并行全链路任务占用期间等待，00:45 后确认无活动 E2E/源码写入，本会话于 00:46 独立复跑 `fullchain_auth_flow.mjs` **61/61**；并行 `team/lead-stageD-pages` 00:45 **61/61** 覆盖 GB_2014 等页面入口。本轮保留所有并行改动，未改 V16/公告等并行功能、开发库或运行服务；未提交。

**新增/修改**
- 后端：`AdminClassController` 的 `POST /{id}/students/import/preview`、`POST /{id}/students/import`；`ClassService.previewStudentImport/importStudents`；4 个 DTO；`UserMapper.findByLogins`、`ClassMapper.findStudentMemberships`；复用 `classes/members/users`，无新增迁移。
- 测试：`ClassMemberImportIntegrationTest`（2 项）；前端 `AdminClasses.test.ts`（2 项）。
- 前端：`AdminClasses.vue` 导入按钮/对话框/预检表/确认导入；`api/admin.ts` 类型与函数；`format.ts` 审计标签。
- 文档：`api.md`、`需求实现文档`、`AI交接`、`progress「本会话任务记录」`、本节。

**验证结果（实跑）**

| 命令 | 实际结果 |
| --- | --- |
| `cd backend; .\mvnw.cmd -B "-Dtest=ClassMemberImportIntegrationTest" "-DargLine=-Djdk.attach.allowAttachSelf=true" test` | **2/2 通过**，0 失败/错误/跳过；测试类 10.46 s，Maven 22.332 s |
| `cd backend; .\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test` | **19 个测试类 170 项通过**，0 失败/错误/跳过，BUILD SUCCESS，01:04 min（00:22；含 V16/公告、账户菜单等并行资产） |
| 前端 `vue-tsc --noEmit` | 退出码 0 |
| 前端 `vitest run src/views/__tests__/AdminClasses.test.ts` | **2/2 通过** |
| 前端 `vitest run` | **40 文件 196 项通过**，0 失败，23.42 s（00:25；含并行 `AdminAnnouncements` 等测试） |

**覆盖与边界**
- 后端集成覆盖：预检不写库、有效行写入、重复导入全部跳过（已在本班/其他班级/重复/不存在/停用/非学生）、管理员可导入而教师 403、未知班级 404、`CLASS_MEMBER_IMPORT` 审计、无账号创建。
- 前端组件覆盖：预检结果渲染（有效 1/无效 1）、逐行“账号不存在”、确认导入调用与刷新、无有效行时禁用确认。
- 未运行浏览器端到端班级导入；未实现 SSO/学籍同步、教师端导入、导入撤销/历史、复杂多列 CSV 解析、导入后的即时逐人错误定位扩展。
- 任务包1 `AccountIntegrationTest` 8/8 于 00:11 定向通过，并包含在 19/170 全量中；V15 双会话断言见 `progress` §80 与「本会话任务记录」。组内并发/环境说明：全量测试运行期间并行会话仍在修改工作区；本数字是 2026-12-28 00:22/00:25 当前快照，不是最终冻结基线。前端 Vitest 首次因沙箱阻止 esbuild 子进程返回 spawn EPERM，按项目记录放宽沙箱后通过。

**任务包3 E2E（等待占用后执行）**：本会话 00:46 独立运行 `tests/e2e/fullchain_auth_flow.mjs` → **PASS=61 FAIL=0 SKIP=0**（匿名/登录回跳/开放重定向、三角色越权、账号 CSV 导入预检+确认、/account 显示名/改密+旧会话 `SESSION_REVOKED`、通知弹层/分页/已读/未读/恢复、国标样例导出真实下载、停用账号、审计与旧证据保护）；临时账号 `e2e_d1_my62yl50` 已停用、通知状态恢复，证据在 `tests/e2e/.runtime/package3-auth-20261228/`（未入库）。并行 `team/lead-stageD-auth` 00:38 61/61、`team/lead-stageD-pages` 00:45 61/61（含 GB_2014 规则页等）作为旁证；`progress` §87 的 60/1 为较早一轮，以 00:38/00:45/00:46 复跑为准。未运行浏览器端到端班级名单导入；班级导入仍仅由后端集成 + 前端组件覆盖。

### 61. 通知中心后续第1项：管理端 SYSTEM 公告（2026-12-28 00:00～00:28，Asia/Shanghai）

仅 ADMIN 可新建、编辑、发布、撤回 SYSTEM 公告；草稿不投递，发布时向所有启用账号（含管理员）各写一条 SYSTEM 通知，编辑已发布公告同步投递副本，撤回使用通知软删除并保留接收记录。未做定时发布、定向投放、公告物理删除/恢复。`V14` 未改，新增 `V16__announcements.sql`（`announcements` 表 + `notifications.announcement_id/deleted_at`）；通知读取与计数统一过滤软删除。

| 命令 | 实际结果 |
| --- | --- |
| `NotificationImportExportIntegrationTest`（`health_check_test_notify`，V16） | **9/9 通过**（n08 公告全生命周期、n09 权限/校验），0 失败/错误/跳过，退出码 0；Maven 22.113 s，测试类 18.67 s |
| 后端全量 | **19 测试类 170 项通过**，0 失败/错误/跳过，退出码 0；测试类耗时合计 73.725 s，Maven 01:17（00:24～00:26；含并行 V15/账户菜单/班级成员导入等资产） |
| `vitest src/views/__tests__/AdminAnnouncements.test.ts` | **4/4 通过** |
| 前端 typecheck | 退出码 0 |
| 前端 `vitest run` | 当前 40 文件 196 项通过（含并行资产；「本会话任务记录」00:25 记录；默认并发复跑曾出现 1 条既有 `sessionRevalidation` 节流 flake，限并发复跑全绿） |
| 前端 build | 退出码 0，Vite 6.4.6，2428 modules，14.13 s，输出 `.tmp-build-notify`，未覆盖 `dist` |

目标公告 UI：无头 Edge 1440×900 实际执行 `/admin/announcements` 空态→新建草稿→发布→编辑已发布→撤回，5 张截图存 [notification-admin-20261228](evidence/ui-audit/notification-admin-20261228/README.md)；横向溢出 0、真实 JS 异常 0，控制台仅登录 bootstrap 预期 401。验收后已清理测试公告、投递通知和对应公告审计。

覆盖与边界：公告草稿/发布/编辑/撤回、仅 ADMIN、标题/链接校验、404/409/422、审计、管理员投递副本同步与软删除保留接收数均由 n08/n09 验证；AdminAnnouncements 组件覆盖列表、新建草稿、编辑、发布/撤回调接口与确认。未覆盖定时发布、按角色/班级定向、公告附件/富文本、物理删除、撤回后恢复和草稿删除。

### 62. 通知中心后续第2项：用户删除/归档通知（2026-12-28 00:29～00:35，Asia/Shanghai）

用户本人删除自己的单条通知，后端软删除（复用 `V16` 的 `deleted_at`，无新增迁移）；仅本人、管理员不代删、不设自动保留期、不提供恢复/归档列表入口。删除后从列表、筛选与未读计数排除。

| 命令 | 实际结果 |
| --- | --- |
| `NotificationImportExportIntegrationTest`（`health_check_test_notify`） | **10/10 通过**（n10 删除软删除/计数/他人与管理员 404），0 失败/错误/跳过，退出码 0；测试类 12.65 s，Maven 31.446 s (00:32) |
| 后端全量 | **19 测试类 171 项通过**，0 失败/错误/跳过，退出码 0；测试类耗时合计 40.814 s，Maven 44.884 s (00:34～00:35) |
| `vitest src/views/__tests__/NotificationCenter.test.ts` | **12/12 通过** |
| 前端 typecheck | 退出码 0 |
| 前端全量 `vitest run --maxWorkers=2` | **40 文件 197 项通过**，0 失败，43.90 s；默认并发全量复跑另见 1 条既有 `sessionRevalidation` 节流 flake（限并发通过） |
| 前端 build | 退出码 0，Vite 6.4.6，2428 modules，11.80 s，输出 `.tmp-build-notify`，未覆盖 `dist` |

浏览器：390×844 / 1440×900 打开 `/notifications`，删除指定未读通知；前后计数 4/2→3/1、3/1→2/0，页面横向溢出 0、真实 JS 异常 0，控制台仅登录 bootstrap 401。证据见 [notification-delete-20261228](evidence/ui-audit/notification-delete-20261228/README.md)（4 张截图）；验收后清理临时通知，学生原有 2 条恢复。

覆盖与边界：n10 覆盖本人软删除、列表/未读同步、`deleted_at` 落库、重复/他人/管理员代删 404；组件测试覆盖删除确认、接口调用、重载与未读变化。未实现归档列表/恢复/批量删除/管理员代删/自动清理，未写用户删除审计。

### 63. 全链路核心 E2E 与阶段 D 快照（2026-12-28 00:30～00:40，Asia/Shanghai；非最终冻结）

在保持全部未提交改动、未重置 `health_check` 的前提下，使用隔离库（`health_check_chain_final`、`health_check_test`、`health_check_test_chain`）与隔离端口完成核心 C 链与部分阶段 D。因 5173 被并行会话占用，用 **5177 重写代理 → 5176 preview** 运行浏览器脚本；脚本副本仅把前端 base 改为 5177，未改 DB/端口/账号/日志断言。详[全链路快照报告](evidence/full-chain-20261227/lead-fullchain-report.md)。

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 后端全量（隔离测试库） | **18 类 170 项通过**，0 失败/错误/跳过，`BUILD SUCCESS`，47.631 s，退出码 0（00:29～00:30 快照） | `full-chain-20261227/stageA-backend-test-current.log` |
| 前端 typecheck / Vitest / build | 退出 0；**40 文件 196 项通过**，0 失败；build 成功（00:29～00:30 快照） | `stageA-{typecheck,vitest,build}-current.log` |
| `browser_flow.mjs` | **25/25 通过**，退出码 0，无未预期控制台/页面错误（00:32） | `full-chain-20261227/browser-flow-current.log` |
| `growth_flow.mjs` | **19/19 通过**（13 步），退出码 0（00:34） | `full-chain-20261227/growth-flow-current.log` |
| `aud_flow.mjs` | **通过**，退出码 0，27.265 s；5 项 AUD 断言与串行流程 | `full-chain-20261227/aud-flow.log`、`evidence/aud-e2e/` |
| `aud03_local.mjs` | **4/4 场景通过**，9.076 s，退出码 0；本地 mock，无真实模型 | `full-chain-20261227/aud03-local.log`、`evidence/aud03-local/` |
| `analytics_flow.mjs` | **10/10 通过**，退出码 0；`AnalyticsIntegrationTest` 13/13 | `full-chain-20261227/analytics-flow.log`、`stageC-analytics-fixture.log`、`evidence/analytics/` |
| `fullchain_auth_flow.mjs`（阶段 D） | **60 PASS / 1 FAIL / 0 SKIP**（61 项）；唯一 FAIL 为并行会话改写 ui-audit 文件导致 Z-02 假失败 | `full-chain-20261227/team/lead-stageD-auth/{result-*.json,screenshots,downloads}` |
| `full_chain_audit.mjs`（阶段 D） | **16 PASS / 3 FAIL / 0 SKIP**（19 项）；无未预期 console/pageerror、无 404/5xx | `full-chain-20261227/lead-stageD-pages/audit-results.json` |

阶段 D 说明：
- `fullchain_auth_flow` 覆盖匿名/登录回跳/开放重定向、三角色越权 403、账号 CSV 预检与导入、个人中心显示名/改密及旧会话 `SESSION_REVOKED`、通知弹层/通知中心/标记已读与未读恢复、国标样例导出真实下载、停用账号 `ACCOUNT_DISABLED`、审计无明文口令。运行副本做了三处测试适配：T-21 前补 T-20 退出后的重新登录（T-22 随之恢复）；E-02/S-02 按当前 403 页面“系统管理员”文案断言；证据目录置于 `team/`。Z-02 的 1 项 FAIL 因并行会话改动 `docs/evidence/ui-audit/fix-2026-12-27-followup/*.json`，非本脚本写入。
- `full_chain_audit` 通过登录回跳、角色 403、账号 CSV、个人中心、管理员免测筛选+国标 CSV 下载、多标签页会话、GB/食物库/灰度/分析/个人中心/通知入口、分析导出/打印触发、计划调整审核、GB_2014 真实夹具准备、390 无溢出、审计标签等 16 项。3 项失败：P0-05 弹层列表数量 0 与接口 2 不一致（同环境 auth 流程通知弹层全部通过，需复核偶发/时序）；P1-03b 读取已驳回训练模板 `status=REJECTED` 返回 HTTP 422（脚本口径或 API 缺口待定）；P1-06 脚本 `page.innerText` 参数错误（非页面缺陷）。
- 隔离与备份：DB 备份在 `.runtime/backup/20261227-234416/` 与 `20261228-002511/`；aud fixture 为 6 账号 + seed 发布 + 删除 student_d + NUTRITION 授权；无真实外部模型调用。
- 时序边界：00:30 后并行会话继续增加 V17（教师事件通知）、通知删除、公告后续项；当前最新工作区基线以 `progress.md` §86 及后续记录为准。本快照不写成最终冻结；阶段 D 三项失败及 V17 后核心链路复跑仍待下一轮。

### 64. 通知中心后续第3项：教师侧学生提交事件通知（2026-12-28 00:38～00:45，Asia/Shanghai）

新增 `EXEMPTION_SUBMITTED`、`GROWTH_ADJUSTMENT_REQUESTED`、`GROWTH_RESUME_REQUESTED` 三种类型（`V17` 扩展 CHECK，不改表结构），学生提交免测/重新提交、训练计划人工调整、计划恢复待确认时通知班级内启用教师；不通知未授权教师、管理员，不扩大班级范围。

| 命令/场景 | 实际结果 |
| --- | --- |
| `NotificationImportExportIntegrationTest`（独立测试库，V17） | **11/11 通过**（n11：免测提交只通知 class1 的 teacher1，teacher2 与管理员不收到，带批次链接），0 失败/错误/跳过 |
| `GrowthIntegrationTest` | **19/19 通过**（a6 中人工调整、恢复请求均产生教师通知；未授权 teacher2 不收到） |
| 后端全量 | **19 测试类 172 项通过**，0 失败/错误/跳过，退出码 0；测试类耗时合计 41.137 s，Maven 44.148 s（00:44） |
| 前端 `NotificationCenter.test.ts` | **12/12 通过** |
| 前端 typecheck | 退出码 0 |
| 前端全量 `vitest run --maxWorkers=2` | **40 文件 197 项通过**，0 失败，42.45 s |
| 前端 build | 退出码 0，Vite 6.4.6，2428 modules，11.49 s，输出 `.tmp-build-notify`，未覆盖 `dist` |

教师端 UI：1440×900、390×844 打开通知中心，列表显示「免测申请」「计划调整」「计划恢复」，1440 下类型筛选「免测申请」后仅剩 1 条；横向溢出 0、真实 JS 异常 0，控制台仅登录 bootstrap 401。证据见 [teacher-event-notifications-20261228](evidence/ui-audit/teacher-event-notifications-20261228/README.md)（3 张截图）；验收后删除测试通知。

覆盖与边界：触发点覆盖学生发起免测提交/重新提交、训练计划 MANUAL 申请、暂停计划恢复确认；通知写失败不影响主流程。未覆盖教师/管理员代提交、其他学生提交事件、DND/通知偏好、SSE/WebSocket、外部渠道；前端仅新增类型标签，无新增接口或页面。

### 65. 通知中心后续第4项：免打扰/偏好、实时推送与外部渠道取舍（2026-12-28 00:46～00:48，Asia/Shanghai）

本项为范围取舍，不改业务代码、依赖、接口、迁移、页面或测试：DND/通知偏好与 SSE/WebSocket 本轮不做，外部短信/微信/邮件无凭据不接入、只留方案。决策与前置条件见 [决策确认单 2026-12-28](决策确认单_2026-12-28_通知渠道与实时推送.md)。

| 项 | 结果 |
| --- | --- |
| 代码/迁移 | 无新增代码、无新增迁移；当前迁移上限 V17，通知上限 7 类 |
| 定向测试 | 无新增（本项不产生代码）；沿用 `AppLayoutNotifications.test.ts`（60s 可见轮询/隐藏暂停/退出清理）、`NotificationCenter.test.ts` 12 项、`NotificationImportExportIntegrationTest` 11 项 |
| 最近全量基线 | 后端 **19 类 172 项**（00:44，0 失败/错误/跳过）；前端 **40 文件 197 项**（00:45，0 失败）；typecheck/build 通过；非最终冻结 |
| UI | 无新增 UI；不新增 SSE/WebSocket、外部渠道入口或偏好页面 |
| 文档 | `docs/决策确认单_2026-12-28_通知渠道与实时推送.md`、`docs/需求实现文档.md` §2.6.3、progress §89、本节 |

结论：当前保留站内通知 + 60s 轮询、已读/本人删除与现有筛选；DND/偏好、实时推送、外部渠道均待产品/校方确认，未实现不写成已实现。外部渠道若要实施，需先确认校方账号/密钥/模板、用户同意与退订、联系方式与数据最小化，并另开开发任务包。

### 66. V17 工作区核心 C 链复跑与阶段 D 最终结果（2026-12-28 00:47～00:57，Asia/Shanghai；非最终冻结）

并行会话提交 `ad278a5`/`53bf4d4`（含 V17 教师事件通知）后，本会话在隔离库/端口上复跑当前工作区。详见[全链路快照报告](evidence/full-chain-20261227/lead-fullchain-report.md)及 `team/D-results-final.md`。

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 后端全量（隔离 `health_check_test_chain`） | **19 类 172 项通过**，0 失败/错误/跳过，`BUILD SUCCESS`，00:48 | `full-chain-20261227/stageA-backend-final-v17.log` |
| 前端 typecheck / Vitest / build | typecheck 退出 0；**40 文件 197 项通过**，0 失败；build 成功（00:48） | `stageA-{typecheck,vitest,build}-final-v17.log` |
| `browser_flow.mjs` | **25/25 通过**，退出码 0（00:54） | `browser-flow-v17.log` |
| `growth_flow.mjs` | **19/19 通过**（13 步），退出码 0（00:54） | `growth-flow-v17.log` |
| `aud_flow.mjs` | **通过**，退出码 0，25.172 s（00:55） | `aud-flow-v17.log`、`evidence/aud-e2e/` |
| `aud03_local.mjs` | **4/4 场景通过**，8.199 s，退出码 0（00:55） | `aud03-local-v17.log`、`evidence/aud03-local/` |
| `analytics_flow.mjs` | **10/10 通过**，退出码 0（00:56）；`AnalyticsIntegrationTest` 13/13 | `analytics-flow-v17.log`、`stageC-analytics-fixture-v17.log` |
| `fullchain_auth_flow.mjs`（团队） | **61/61 通过**（00:46） | `tests/e2e/.runtime/package3-auth-20261228/`、`team/D-results-final.md` |
| `fullchain_pages_flow.mjs`（团队） | **61/61 通过**（00:45） | `team/lead-stageD-pages/`、`team/D-results-final.md` |

说明：
- 核心 C 使用隔离库（`health_check_chain_v17`；aud/aud03/analytics 使用 `health_check_test`；测试库 `health_check_test_chain`）与 5177 重写代理 → 5176 preview（5173 被并行占用；脚本副本仅改前端 base）。aud 夹具为 6 账号 + seed 发布 + 删除 student_d + NUTRITION 授权；重建前备份 `.runtime/backup/20261228-005432/`；未调用真实模型/高德。
- 本会话早先 V16 的 `full_chain_audit` 16/19 中 P0-05 未在 D1/D2 复现；P1-03b（模板 `status=REJECTED` 筛选 422）与 P1-06（脚本 `innerText` 参数错误）仍在原脚本层面待复核。
- 测试适配：`tests/e2e/browser_flow.mjs` 在 `/admin/audit` 增加将分页大小设为 50 的步骤（审计页已改客户端分页，默认每页 10 条，否则本链路动作不在首页；未提交，需纳入最终审查）。
- 仍未验证：真实外部模型、性能基准、物理打印/PDF、真实读屏/跨浏览器、RES-01/RES-02 人工双评、决策门控项；最终冻结前需再跑一次并统一归档。

### 67. 全链路最终收口：V17 五链、阶段 D 与 audit 19/19（2026-12-28 00:47～01:08，Asia/Shanghai；非最终冻结）

本文件 §66 的 V17 快照后，团队完成阶段 C/D 证据核验与 audit 补跑；完整索引见 [docs/evidence/full-chain-20261227/README.md](evidence/full-chain-20261227/README.md) §6。

| 项目 | 最终 V17 结果 | 证据 |
| --- | --- | --- |
| 后端全量 | 19 类 172 项，0 失败/错误/跳过，BUILD SUCCESS | stageA-backend-final-v17.log |
| 前端 typecheck / Vitest / build | 通过 / 40 文件 197 项 / 成功 | stageA-*-final-v17.log |
| browser_flow | 25/25 | browser-flow-v17.log |
| growth_flow | 19/19 | growth-flow-v17.log |
| aud_flow | PASS 25.172s | aud-flow-v17.log |
| aud03_local | 4/4，8.199s | aud03-local-v17.log |
| analytics_flow | 10/10 | analytics-flow-v17.log |
| 外部 D1 auth / D2 pages | 61/61 / 61/61 | team/lead-stageD-auth/、team/lead-stageD-pages/、stageD-pages-rerun3.log |
| full_chain_d_suite | auth/admin/teacher/student 全部通过 | stageD-role-suite-final-20261228-0103.log |
| full_chain_audit v2 | **19/19 PASS，0 FAIL/0 SKIP，退出码 0** | task25v2-audit-single.log、team/audit-single-19-v2/、task25-audit-single.md §7 |

- audit v2 环境：health_check_chain_v17 + 18081/5176/5177 + 01:04:12 脚本；业务源码 00:47:49；运行窗口内无变化。v1（chain_final）16/1/2 属夹具（无可用 SCHEDULED 课次）+ 旧脚本预期 409，不写成产品失败。
- 产品级修复：GrowthTemplateService 允许 REJECTED 筛选（external，V17 验证）。
- 未完成：工作区未提交/未最终冻结；H-04c/H-03；物理打印/读屏/真实模型/高德/RES 人工双评/决策门控项；外部个别 README 旧数字滞后。不得把本快照写成最终冻结基线。

### 68. FR-07 全局功能搜索（仅前端，2026-12-28 02:17～02:36，Asia/Shanghai；未提交）

本轮只实现 `docs/需求分析.md` §3.6 的 FR-07 前端搜索与跳转；不新增后端 API/表/迁移，不改 `SecurityConfig`、既有路由守卫或权限模型。

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 实现文件 | `frontend/src/components/FeatureSearch.vue`、`frontend/src/config/featureSearch.ts`、`frontend/src/layouts/AppLayout.vue`；新增 `frontend/src/components/__tests__/FeatureSearch.test.ts` 16 项 | 工作区未提交 |
| `npm run typecheck` | 退出码 0，`vue-tsc --noEmit` 通过 | `.runtime/fr07-search-verify/final-typecheck.log` |
| `npm test -- --run` | 退出码 0；**43 文件 238 项全部通过**（含并行工作区测试；本功能测试文件 16 项） | `.runtime/fr07-search-verify/final-vitest.log` |
| 定向前端回归 | 退出码 0；4 文件 32 项通过：FeatureSearch 16、AppLayoutAccountMenu 9、AppLayoutNotifications 1、router 6 | `.runtime/fr07-search-verify/focused-tests.log` |
| `npm run build` | 退出码 0；`vue-tsc` 通过，Vite **2432 modules，13.40s** | `.runtime/fr07-search-verify/final-build.log` |
| 定向无头 Edge | 1440/390 通过：Ctrl+K 打开并自动聚焦；搜索“改密”命中个人中心，Enter 跳转 `/account`，跳转后关闭并清空；Esc 关闭；390px 页面/顶栏无横向溢出，铃铛/账户入口可见，面板未越出视口 | `.runtime/fr07-search-verify/browser-check.log` |

说明：
- 定向浏览器检查使用最新生产构建的临时 preview（5190），仅将代理请求的 Origin 重写到后端已允许的 `http://127.0.0.1:5173`；未改应用源码或后端 CORS。检查时 5173 旧 Vite 实例未热更新新组件，未重启共享 5173；后续 02:43 已重启并完成全系统 UI 复查（§72）。
- 全量运行期间并行会话的临时 `_tmp_select.test.ts` 与 `StudentHistory` 一条用例一度造成瞬时失败，均为并行工作区变化；并行修复后最终全量通过。测试数字包含并行工作区改动，本功能新增文件 1 个、用例 16 项。
- 未执行完整浏览器 E2E、后端测试、性能基准、真实模型/高德调用、打印或读屏；未提交、未推送。

### 69. 附近运动场所固定每页 5 条 + 服务端分页（2026-12-28 02:32～02:45，Asia/Shanghai；未提交）

只改前端 StudentExtVenues.vue 与 StudentExtVenues.test.ts；未改后端接口/迁移/路由/其他页面。完整说明见 progress.md §98 与 需求实现文档.md §2.3.1。

| 检查 | 结果 |
| --- | --- |
| npm run typecheck | 退出码 0 |
| npm test -- --run | **43 文件 240 项全部通过**，退出码 0 |
| StudentExtVenues.test.ts | **15 项全部通过**（默认 page=1/limit=5、8 条分页、≤5 隐藏、筛选/定位/恢复/搜索重置第 1 页、翻页失败保留当前页并重试、过期响应保护、授权拦截、定位/高级设置/地图入口/卡片结构） |
| npm run build | 成功，退出码 0 |
| 无头 Edge mock 8 条 | 第 1 页 5 条；点击第 2 页仅 3 条；无 sizes/jumper；390px 无横向溢出；无业务 console/page 错误 |
| 真实高德返回 | 当前结果集 5 条，分页隐藏（符合总数 ≤5 口径） |

未运行完整浏览器 E2E/性能/真实模型；未提交/推送；历史冻结基线保留。

### 70. EXAM-03 成绩确认、公示与申诉（V18，2026-12-28 02:18～02:46，Asia/Shanghai；未提交）

新增学生成绩确认/公示/申诉与教师/管理员处理闭环；不改既有成绩/报告/免测/更正修订状态机与既有 DTO。完整说明见 `progress.md` §99、`docs/api.md` §16、`需求实现文档.md` EXAM-03 行与 `EXAM-03_成绩确认公示与申诉_需求与实现提示词.md`；工作区并行改动均保留。

**后端（JDK 17.0.17，测试库 `health_check_test_chain`；V18 已应用）**

| 命令 | 实际结果 |
|---|---|
| `.\mvnw.cmd -B "-Dtest=ScoreAppealIntegrationTest" "-DargLine=-Djdk.attach.allowAttachSelf=true" test` | **13 项通过**，0 失败/错误/跳过；surefire 最新 6.016 s；覆盖 AC-01～AC-16 |
| `.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test` | 当前 **20 个测试类 185 项全部通过**，0 失败/错误/跳过；`exam03-backend-full.log` 185/185，BUILD SUCCESS，58.846 s |

覆盖：无当前发布成绩空数组；默认 7 天公示期、确认幂等与审计；过期确认/申诉 409；确认后仍可申诉、理由 10~500 字、失败不落库；重复/撤回/撤回后再提交 409；学生越权/他人资源 404；教师/管理员列表与状态/关键词筛选、未授权 403；驳回 2~500 字、状态/通知/审计；已有进行中修订 409 保持 PENDING；受理创建 DRAFT 更正修订并返回 `revisionTestId`；更正修订评分复核发布后旧版归档、新版当前、ACCEPTED 申诉自动 CORRECTED；教师独立创建修订发布时 PENDING 申诉同样自动 CORRECTED；未登录 401、角色越权 403、缺 CSRF 拦截。

**前端（Node 22/24 环境；TEMP/TMP 指向临时构建目录，结束后清理）**

| 命令 | 实际结果 |
|---|---|
| `npm run typecheck` | 退出码 0（02:44） |
| `npm test -- --run` | **43 文件 242 项全部通过**，0 失败（02:43～02:44，含并行通知/场地改动） |
| EXAM-03 定向测试 4 文件 | **34 项通过**：StudentHistory 9、TeacherBatchAppeals 5、NotificationCenter 14、format 6 |
| `npm run build` | 退出码 0，Vite 22.02 s（`.runtime/exam03-build-current.log`） |
| 390/768 只读排版复查 | 无横向溢出；学生卡片/弹窗、教师操作列 190px 两按钮同处一行；见 `docs/evidence/ui-audit/exam03-20261228/README.md` |
| 隔离库定向 UI | 学生确认/申请复核、教师申诉列表截图 `.runtime/exam03-*-390/768.png`；未写成完整 E2E |
| 浏览器全生命周期（lead 独立补验） | 当前源码后端 18083 + 独立库 `health_check_exam03_lead` + 前端 5173（API 转发）；学生确认/申诉、教师驳回/受理、更正修订评分/报告/复核/发布、通知均通过：**29 项通过、0 失败**；**1 个需求口径缺口**（学生页不显示已更正的申诉，接口只读当前发布与 FR-12 文案不一致）；证据见 `docs/evidence/exam03-verify/README.md`；用户 02:57 裁决保持接口口径 A；02:58 已按 A 移除学生页无效的 `CORRECTED` 申诉分支与“本页自动更新为已更正”文案，改为新成绩在“全部记录”并通过通知告知；同步 FR-12/api/需求实现文档，未改接口/DB/状态机 |

**口径与边界**
- 参数校验沿用项目统一 **422 `VALIDATION_ERROR`**（需求文档 AC-06 写 400，未改全局异常风格）；学生他人/越权 404、教师未授权 403。
- 未实现附件上传、公共成绩公示榜/导出、缓测补测、毕业综合成绩、隐私合规等；仅站内通知与更正修订链；未改既有接口返回结构；未提交/推送；实现会话未运行完整浏览器 E2E/性能/真实模型，lead 另行补做浏览器全生命周期（见上，含 1 个口径缺口）。

### 71. 通知中心可扩展项：归档/恢复、公告草稿删除/撤回恢复、周报待复核（2026-12-28 02:36～02:52，Asia/Shanghai）

| 命令/场景 | 实际结果 |
| --- | --- |
| `NotificationImportExportIntegrationTest`（V19/V20） | **13/13 通过**（n12 归档/恢复、n13 公告草稿删除/撤回恢复及用户归档边界），0 失败/错误/跳过；具体类/Maven 时间见 `progress.md` §100 |
| `GrowthIntegrationTest` | **19/19 通过**（周报待复核教师通知、重复生成不重复通知） |
| 后端全量 | **20 测试类 187 项通过**，0 失败/错误/跳过，退出码 0；测试类耗时合计 49.189 s，Maven 52.778 s（02:47～02:48；含并行 V18 成绩申诉资产） |
| 前端定向 | `NotificationCenter.test.ts` **14/14**、`AdminAnnouncements.test.ts` **5/5**、`format.test.ts` **6/6** 通过 |
| 前端 typecheck | 退出码 0 |
| 前端全量 `vitest run --maxWorkers=2` | **43 文件 242 项通过**，0 失败，56.39 s |
| 前端 build | 退出码 0，Vite 6.4.6，2432 modules，13.63 s，输出 `.tmp-build-notify` |
| 浏览器 | 归档/恢复 390/1440、公告草稿删除/撤回恢复 1440、周报待复核 390/1440 均通过；横向溢出 0、真实 JS 异常 0，控制台仅登录 bootstrap 401 |

UI 证据见 [notification-extensions-20261228](evidence/ui-audit/notification-extensions-20261228/README.md)（10 张截图）。验收后清理测试通知、公告与审计；开发库迁移至 V20。覆盖边界：旧 `deleted_at` 记录无法追溯用户归档标记（默认 0）；公告撤回期间用户归档副本隐藏，公告恢复后可显示/由用户恢复；不实现 DND/偏好、SSE/WebSocket、外部渠道。

### 72. FR-07 后续 UI 复查与 5173 恢复（2026-12-28 02:43～02:56，Asia/Shanghai；未提交）

用户反馈搜索栏不可见，补做全系统 UI 复查。旧 5173 Vite 进程服务的 AppLayout 不含新搜索组件；首次默认配置重启时，并行 Vitest 临时目录触发 `EBUSY` 监听异常，随后改用 `.tmp-build/vite.audit.config.mjs` 重启（当前 PID 15584）。同时将 `.tmp*` / `*.tmpdir` / `.tmp-build` 忽略规则补进 `frontend/vite.config.ts`，防止 `npm run dev` 复发。

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 顶栏 | 3 角色 × 6 宽度（1440/1200/1100/1024/768/390）共 18 组；搜索入口、铃铛、账户、移动菜单/折叠按钮均可见且不重叠；页面/顶栏/右侧横向溢出 0 | `.runtime/ui-audit-20261228/topbar-report.json`、`topbar-*.png` |
| 静态路由 | 44 条角色可访问路由 × 1440/390，共 88 次；无页面/顶栏溢出、无页面 JS 异常、无顶栏控件隐藏、无文本占位/破图；仅 `/student/growth/meals` 既有加载 POST 与 `/student/growth/reviews` 既有 409 | `routes-report.json`、`routes-run.log` |
| 动态页 / EXAM-03 | 学生申诉页 2 张卡片、390 弹窗在视口内；教师批次（5 页签全部可见、申诉空态）、批次分析、教师测试详情、管理员规则详情在 1440/390 均无横向溢出 | `dynamic-report.json`、`dynamic-run.log`；教师带数据行/受理弹窗沿用 `docs/evidence/ui-audit/exam03-20261228/README.md` |
| 公共页与壳层 | 登录/403/404 在 1440/390 无溢出；账户菜单在 1440/390 视口内与搜索不重叠；390 移动侧栏可打开；通知弹层 390 宽度 358 且在视口内 | `shell-report.json`、`shell-run.log`、`notification-panel-390.png` |
| 搜索面板（当前 5173） | 390/1440：Ctrl+K/点击打开、输入框聚焦、“改密”命中个人中心、Esc 关闭；面板无溢出 | `shell-followup.log`、`search-panel-390.png`、`search-panel-1440.png` |
| 全量测试 | `npm test -- --run` 退出码 0；**43 文件 242 项全部通过** | `.runtime/ui-audit-20261228/vitest.log` |
| 配置验证 | `npm run typecheck` 退出码 0；`npm run build` 退出码 0，2432 modules，12.51s | `.runtime/ui-audit-20261228/typecheck.log`、`build.log` |

说明：
- 入口位置为顶栏右侧、通知铃铛左侧；>1100px 显示“搜索功能 + Ctrl K”，≤1100px 为 32px 图标。复查期间并行会话两次重建后端，新申诉接口最初 404、重启后恢复；本会话未改后端。
- 本轮全量 Vitest 通过（43 文件 242 项，含并行工作区测试）。未运行完整浏览器 E2E、后端测试、性能或真实模型；未提交、未推送。
- 当前 5173 仍由 audit 配置进程（PID 15584）提供服务；`frontend/vite.config.ts` 的主配置已补忽略规则，供后续 `npm run dev` 使用。

### 73. FR-08 体测组织进度与教师工作量（后端只读聚合 + 前端总览，2026-12-28 03:01～03:06，Asia/Shanghai；未提交）

| 项目 | 命令 | 实际结果 | 证据 |
| --- | --- | --- | --- |
| 后端定向 | `cd backend && .\mvnw.cmd -q "-Dtest=TeacherWorkloadIntegrationTest" test` | **7 项全部通过**；覆盖 401/403、全部/指定/空白/未知学期、管理员创建批次、教师授权班级、停用教师、BatchStats 一致性、应测为 0、无学生明细 | `.runtime/fr08-backend-test.log` |
| 后端全量 | `cd backend && .\mvnw.cmd -q test`（隔离库 `health_check_test`，端口 3307） | **23 个测试类、198 项，0 失败/0 错误/0 跳过**（含已有 `AnalyticsPerformanceBenchmark`）；首次全量因并行构建清理目标类出现既有 growth 测试 `NoClassDefFound`，确认无并行 Maven 后重跑通过 | `.runtime/fr08-backend-full.log`、`backend/target/surefire-reports/*.txt` |
| 前端类型检查 | `node node_modules/vue-tsc/bin/vue-tsc.js --noEmit`（当前环境无 npm CLI，使用项目等价入口） | 退出码 0 | `.runtime/fr08-frontend-typecheck.out.log`、`.err.log` |
| 前端全量单测 | `node node_modules/vitest/vitest.mjs run`（同上） | **44 文件、253 项全部通过**（0 失败） | `.runtime/fr08-frontend-vitest.out.log` |
| 前端生产构建 | `node node_modules/vite/bin/vite.js build`（同上） | 退出码 0，生产构建成功 | `.runtime/fr08-frontend-build.out.log` |
| FR-08 前端定向 | 上述 Vitest 全量包含 `AdminOpsOverview.test.ts` 10 项、`FeatureSearch.test.ts` 17 项、`analyticsApi.test.ts` 4 项 | 全部通过；覆盖首次并行加载、汇总/教师表、停用标签、切换学期只调用 workload 并过滤批次、空批次/空教师、工作量错误重试不阻塞原列表、批次进度列与 stats 缺失安全默认、CSV 导出保留、API 路径与空 term 不传参 | 同上 |
| 浏览器定向 | 无头 Edge；登录/壳层使用运行态；workload/batches/exemptions 为路由 mock | **19 项全部通过**：1440 无溢出；390 页面/body 无溢出；三张表为容器内横向滚动（scrollWidth 1060/1180/860，clientWidth 324）；切换学期仅请求一次 workload 且批次同步过滤 | `.runtime/fr08-verify/report.json`、`fr08-overview-1440.png`、`fr08-overview-390.png` |

说明：
- 后端服务实现为只读 `@Transactional(readOnly=true)`；不写审计/通知/业务状态；复用了 `BatchService.stats` 与 `AnalyticsResponse.Rate`；未新增迁移、依赖或外部调用。
- 测试库为独立 `health_check_test`，未触碰开发/演示库数据；后端全量与浏览器验证均未提交、未推送。
- 当前环境未提供 npm CLI；使用 `frontend/package.json` 中 `typecheck`/`test`/`build` 对应的 Node 模块入口，命令和结果已如实记录。
- 未运行：完整浏览器 E2E、真实模型、FR-08 独立性能基准、工作量 CSV/Excel 导出；浏览器验收确认的是新区块视觉/交互与溢出边界，后台数据正确性由集成测试断言。

### 74. 通知偏好/免打扰与 SSE 实时未读（2026-12-28 02:57～03:09，Asia/Shanghai）

| 命令/场景 | 实际结果 |
| --- | --- |
| `NotificationImportExportIntegrationTest`（V21） | **15/15 通过**（n14 偏好/DND、n15 SSE 初始 unread 事件），0 失败/错误/跳过；03:03 |
| 后端全量 | **21 测试类 196 项通过**，0 失败/错误/跳过，退出码 0；测试类耗时合计 55.133 s，Maven 59.213 s（03:07～03:08；含并行 FR-08 工作量等资产） |
| 前端定向 | `NotificationCenter.test.ts` 14、`AppLayoutNotifications.test.ts` 2、`NotificationPreferencesDialog.test.ts` 2（共 18 项）通过 |
| 前端 typecheck | 退出码 0 |
| 前端全量 `vitest run --maxWorkers=2` | **44 文件 253 项通过**，0 失败，56.41 s |
| 前端 build | 退出码 0，Vite 6.4.6，2435 modules，12.53 s |
| 浏览器 | 偏好对话框 390/1440：DND 与按类型开关保存/刷新持久化；SSE 同账号双会话：页面 B 全部已读后页面 A 在约 40 ms 内更新，不等待 60s 轮询；横向溢出 0、真实 JS 异常 0，控制台仅登录 bootstrap 401 |

UI 证据见 [notification-preferences-20261228](evidence/ui-audit/notification-preferences-20261228/README.md)（10 张截图）。测试使用临时账号 `notify_pref_student` / `notify_sse_student`（补齐班级/成长同意）；验收后清理其通知、偏好、同意、成员、审计和账号，开发库无残留测试账号；开发库迁移至 V21。

覆盖边界：SSE 仅推未读数（无标题/正文），初始及变化事件、登录后连接、退出/卸载关闭和 60s 轮询降级均已验证；未实现时间型 DND、按渠道偏好、WebSocket、外部渠道；偏好读取失败按默认投递；被关闭类型不补发历史通知。

### 75. 当前重建构建上阶段 D1/D2 复跑（2026-12-28 03:07～03:13，Asia/Shanghai；非最终冻结）

在 03:03:40 重建 fat jar、03:04 重启 18080 后的当前工作区（V18 EXAM-03、V19/V20、V21 通知偏好/SSE、FR-07/FR-08 等；`health_check` V21、43 表）上复跑阶段 D 两套脚本。

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| `fullchain_auth_flow.mjs`（D1） | **61/61 通过**，0 失败/跳过，退出码 0，约 39 s | `full-chain-20261227/team/current-build-d1/`、`stageD-auth-current-build.log`（39 截图、1 CSV；旧审计证据 221 文件前后一致） |
| `fullchain_pages_flow.mjs`（D2） | **61/61 通过**，失败 0、未启用/未验证 0，退出码 0，约 1 分 37 秒 | `full-chain-20261227/team/current-build-d2/`、`stageD-pages-current-build3.log`（70 截图；管理员 26、teacher1 14、teacher2 未授权 4、学生 17 项） |

说明：
- 03:00 首轮 D2 曾出现 SSE `/notifications/stream` 403、`/analytics/admin/teacher-workload` 404、分析页选择器超时；核对为 18080 仍运行 02:49 旧 jar、源码已新增 SSE/FR-08；03:04 重启后 403/404 消失，非当前代码缺陷。
- 测试脚本已适配当前 UI 与 SSE：附近场所检查需先展开「高级设置」后再校验中心点/坐标系，来源文案改为「实时数据/缓存数据（降级）」，地图入口改「在地图应用中查看」；SSE 长连接在导航/关闭时的 `net::ERR_ABORTED` 不计为请求失败；周报 409 只在对应 `expectedApi` 命中时豁免。未改业务源码/迁移/旧证据。
- 边界：当前未提交 V21 工作区快照，非最终冻结；EXAM-03 写操作主链路由 `ScoreAppealIntegrationTest` 13/13 与其 UI 证据覆盖，本记录不写成 EXAM-03 浏览器 E2E；未执行性能基准、真实模型/高德、真实打印/读屏、RES 人工证据与决策门控项。汇总见 `evidence/full-chain-20261227/team/current-build-d-results.md`。

### 76. 通知硬化：时间窗口 DND 与按渠道偏好（2026-12-28 13:22～13:45，Asia/Shanghai）

| 命令/场景 | 实际结果 |
| --- | --- |
| `NotificationImportExportIntegrationTest`（V22） | **17/17 通过**（偏好时间窗/渠道/校验、DND 窗口集成边界），0 失败/错误/跳过 |
| `NotificationDndWindowTest` | **6/6 通过**（全天、跨午夜、开始含/结束不含、开始=结束、关闭、单边不抑制） |
| 后端全量 | **22 测试类 204 项通过**，0 失败/错误/跳过，退出码 0；测试类耗时合计 79.241 s，Maven 1:25（13:33～13:34） |
| 前端定向 | `NotificationPreferencesDialog.test.ts` **7/7**、`NotificationCenter.test.ts` **14/14** 通过；typecheck 退出码 0 |
| 前端全量 `vitest run --maxWorkers=2` | **45 文件 265 项通过**，0 失败，60.33 s（13:43；并行 AppLayout 侧边栏修复后复跑） |
| 前端 build | 退出码 0，Vite 6.4.6，2435 modules，15.19 s |
| 浏览器 | 390×844 / 1440×900：设置 `22:00–08:00` 跨午夜 DND 与邮件渠道偏好，保存/刷新后持久化；外部渠道始终显示未接入/仅保存偏好；页面横向溢出 0、真实 JS 异常 0，控制台仅登录 bootstrap 401 |

UI 证据见 [notification-hardening-20261228](evidence/ui-audit/notification-hardening-20261228/README.md)（4 张截图）。临时账号 `notify_hardening_student` 及其偏好/通知/同意/成员/审计已清理；开发库迁移至 V22。

覆盖与边界：后端覆盖默认值、时间窗/全天/开始=结束/跨午夜/单边 422、in-app 关闭抑制、DND 抑制、强制类型绕过、外部渠道只保存；前端覆盖时间选择、单边拦截、跨午夜提示、渠道未接入标注与完整保存载荷。未实现 WebSocket、外部渠道发送/outbox/联系方式/同意退订、用户级时区、延迟补发、类型×渠道矩阵；SSE 仍只推未读数量并保留 60s 轮询。

### 77. V22 快照 live E2E 补充：FR-08 与 EXAM-03（2026-12-28 13:49～14:08，Asia/Shanghai）

| 命令/场景 | 实际结果 | 证据 |
| --- | --- | --- |
| FR-08 live 浏览器 | `tests/e2e/admin_teacher_workload_flow.mjs`；HC_FRONTEND=5173、HC_BACKEND=18080；无 `page.route` | **56 项：50 通过 / 0 失败 / 6 未覆盖**；退出码 0；浏览器响应与同会话直连 18080 深比较一致；2 学期/2 批次/2 教师，1440/390 无横向溢出 | [docs/evidence/fr08-live-20261228](evidence/fr08-live-20261228/README.md) |
| EXAM-03 生命周期 | 隔离后端 18084（V22 快照副本 + `health_check_exam03_v22_20261228`）；隔离 Vite 5178 真实代理；原 `docs/evidence/exam03-verify/lifecycle.mjs`，未设 `EXAM03_BACKEND` | **29/29 通过、0 失败、1 个已裁决 GAP、pageErrors=0**；退出码 0；报告全部 `FALLBACK / EXTERNAL_DISABLED` | [docs/evidence/exam03-v22-20261228](evidence/exam03-v22-20261228/README.md) |

说明：
- FR-08 未覆盖：停用教师、管理员创建/未指定负责教师批次、应测 0 的“—”、批次/教师/学期空态；浏览器业务接口只读，唯一非 GET 为登录 `POST /api/v1/sessions`。观察项：初始/全部学期时选择框显示 placeholder“请选择”而非“全部学期”。
- EXAM-03 已知 GAP：学生页不展示已更正申诉（02:57 裁决 A，不计通过）；V21 目标 jar 在尝试中被并行构建替换导致 `/me` 挂起，失败目录 [docs/evidence/exam03-v21-20261228](evidence/exam03-v21-20261228/README.md) 非通过；本轮基于 V22 稳定快照，不是最终冻结。
- 两项均不改业务源码/迁移/共享数据库，不提交/推送；证据缺口矩阵 #8/#9 在当前 V22 快照获得 live 覆盖；最终冻结须在源码静默后统一复跑并合并数字（并行基线记录 V22 后端 22/204、前端 45/265，后者为 13:50 快照）。

### 78. 简洁留白风 UI 重构、侧边栏分组折叠与深浅色主题（2026-12-28 14:12～14:28，Asia/Shanghai；未提交）

只改前端展示与主题机制；未改路由、接口、业务逻辑、权限与表单校验。完整说明见 `progress.md` §108、`docs/UI简洁风与深浅色主题需求文档.md` 与 [证据目录](evidence/ui-theme-20261228/README.md)。工作区 V22 等并行改动保留。

| 检查 | 实际结果 | 证据 |
|---|---|---|
| `cd frontend; npm run typecheck` | 退出码 0 | `docs/evidence/ui-theme-20261228/typecheck.log` |
| `cd frontend; npm test -- --run` | **46 文件 273 项全部通过，0 失败**，13.20 s（最终复跑） | `vitest-full.log` |
| `cd frontend; npm run build` | 退出码 0，Vite 9.24 s（最终复跑） | `build.log` |
| 定向：LoginView + AppLayoutSidebarGroups | 17 项通过（8 + 9） | 运行输出 |
| 定向：SidebarGroups/AccountMenu/Notifications/useTheme/EChart | 5 文件 33 项通过 | 运行输出 |
| 无头 Edge 主题/侧栏验收 | 14 张截图；浅/深侧栏色、菜单 40/38px、图标 18/16px、引导线、徽章胶囊、按钮 32×32 在铃铛左侧、分组折叠/圆点/持久化/桌面折叠 tooltip/移动端、即时主题切换、刷新首帧深色、system 监听、深色登录/通知/表格/弹窗/图表/图片占位无白块、0 JS 异常 | `results.json`、`run2.log`、14 张 PNG |
| 图表主题切换 | 深→浅→深 canvas 重绘（80×80 采样非白像素 6400→358→6400），无异常 | `login-chart.log`、`analytics-{dark,light}.png` |
| 硬编码颜色扫描 | `frontend/src` 除 `useTheme.ts` 的 2 个 theme-color 常量外为 0；`main.css` 为唯一令牌来源 | 扫描命令输出 |

覆盖要点：
- 菜单：`MenuSection[]` 结构；管理端 15 项（顶层 3 + 分组 4/3/3/2）、学生端 12 项（顶层 3 + 分组 5/3 + 顶层授权设置）、教师端 6 项（顶层 1 + 分组 3/2）；原菜单项 `to/label/icon/match/badge` 保留。
- 交互：首屏仅展开当前路由组（顶层入口时全部收起）；路由切换自动展开目标组；激活分组收起时显示主色圆点；用户切换/路由触发才写 `hc.sidebar.groups.<ROLE>`；多组可同时展开；桌面折叠 15 项图标+tooltip；移动端抽屉分组生效。
- 主题：`useTheme` 三模式 + 系统监听；`index.html` 首帧脚本；Element Plus 变量双套；`AppLogo` 动态 `light`；顶栏主题按钮在铃铛左侧；图表读取 `--chart-*` 并在 `resolvedTheme` 变化时重建；`VenueImage` 占位用 `--color-bg-muted`。
- 修复：顶层根入口与子项双激活；首次默认展开被写死为 localStorage `false`；登录/侧栏 AppLogo 固定 `light`；主题按钮位置；`--radius-lg` 改为 10px 并新增 `--radius-xl` 12px（133 处旧引用迁移）。

边界：未运行完整浏览器 E2E/性能/真实模型；未改后端、数据库、接口、路由、权限或业务校验；未新增依赖；未提交/推送；工作区并行 V22 等改动保留；当前非最终冻结。

### 79. 项目字典（/admin/items）UI 复查与修复（2026-12-28 14:56～15:07，Asia/Shanghai；未提交）

只改 `/admin/items` 前端 UI 与共享 `PageHeader` 标题结构；未改接口、业务逻辑、路由、权限、表单校验、筛选字段与分页语义。完整说明见 `progress.md` §109、[证据目录](evidence/admin-items-ui-20261228/README.md)。工作区 V22/主题等并行改动保留。

| 检查 | 实际结果 | 证据 |
|---|---|---|
| `cd frontend; npm run typecheck` | 退出码 0 | `docs/evidence/admin-items-ui-20261228/typecheck.log` |
| `cd frontend; npm test -- --run` | **46 文件 275 项全部通过，0 失败**，17.07 s | `vitest-full.log` |
| `cd frontend; npm run build` | 退出码 0，Vite 8.97 s | `build.log` |
| 定向：AdminItems + PageHeader | 2 文件 7 项通过（AdminItems 4 + PageHeader 3） | 运行输出 |
| 搜索 placeholder 适配 | 文本约 224px；输入内容区 1440 为 294px、390 为 258px，均完整显示；搜索 run 在 390 返回 4 张卡片 | `fixed-results.json` |
| 1440 表格 | 10 列；内层 1118/1118，无横向滚动；固定操作列不再压住「状态」 | `fixed-light-1440.png` |
| 1366 / 1280 表格 | 8 列（收起标准来源/说明，工具栏提示见详情）；内层 1044/1044、958/958，无横向滚动/遮挡 | `fixed-light-1366.png`、`fixed-light-1280.png` |
| 1180 / 1024 / 900 / 768 / 390 | 卡片列表（10 张），表格隐藏；页面 0 横向溢出；卡片 858/926/802/702/324px；操作按钮 62×36px | `fixed-light-1180.png` 等 |
| 390 卡片交互 | 详情抽屉 374px、body 334/334；编辑弹窗 367px、body 335/335、纵向滚动 630/851；均可关闭 | `fixed-mobile-drawer.png`、`fixed-mobile-edit.png` |
| 暗色 1440 / 390 | 页面 0 溢出；表格/卡片 0 白块；0 JS/console 错误 | `fixed-dark-1440.png`、`fixed-mobile-dark.png` |
| PageHeader 共享回归 | `/admin/rules` 1440/390 h1 仅「评分规则与版本治理」，badge 为同行兄弟，0 溢出 | `rules-1440.png`、`rules-390.png` |

修复摘要：搜索 placeholder 截断；1440 2px 表格横向滚动/固定列 2px 重叠；1366/1280 固定操作列遮挡右侧列；≤900 表格挤在手机宽度且操作列盖住项目名称；`PageHeader` h1 混入「口径与约束/校验与约束」按钮文案；单位徽章非胶囊。

边界：未运行完整浏览器 E2E/性能/真实模型；中间宽度隐藏的「标准来源 / 说明」仍完整显示于详情抽屉与窄屏卡片；未改后端/数据库/接口/路由/权限/业务校验；未提交/推送；当前非最终冻结。

### 80. 项目字典（/admin/items）表格横向滚动与完整字段展示（2026-12-28 15:25～15:40，Asia/Shanghai；未提交）

按 `docs/项目字典表格横向滚动需求文档.md` 重构桌面表格；仅改 `AdminItems.vue` 与其单测、文档/证据。取代 §79 的隐藏列/单行省略方案；≤1180 卡片保留。完整说明见 `progress.md` §111、[证据目录](evidence/admin-items-scroll-20261228/README.md)。工作区并行 AccountCenter/V22 改动保留。

| 检查 | 实际结果 | 证据 |
|---|---|---|
| `cd frontend; npm run typecheck` | 退出码 0 | `docs/evidence/admin-items-scroll-20261228/typecheck.log` |
| `cd frontend; npm test -- --run` | **46 文件 294 项全部通过，0 失败**，13.26 s（含并行 AccountCenter 测试；AdminItems 6 项通过） | `vitest-full.log` |
| `cd frontend; npm run build` | 退出码 0，Vite 10.46 s | `build.log` |
| 定向：`AdminItems.test.ts` | 6 项通过（1280 下 10 列头、长文本直接渲染、操作按钮、region/tabindex/aria-label、溢出提示/Shift+滚轮/方向键、原有弹窗/抽屉/卡片/编辑） | 运行输出 |
| 列展示与宽 | 1920/1440/1366/1280/1181 均 10 列；列宽 150/130/112/96/140/90/240/300/96/120，合计 1474；1920 表格 1550 铺满；其余容器 1103/1029/943/844 → 横向滚动 | `results.json`、`scroll-{1440,1366,1280,1181,1920}.png` |
| 长文本/表头/按钮 | 长文本 `white-space:normal`、`text-overflow:clip`、`overflow-wrap:anywhere`、行高 21.45、无横向溢出；表头 10 个 cell `scrollW=clientW`、nowrap；编码含 `shuttle_run_50x8` 在 150 列内不溢出；按钮 34×20 在 120 列内单行 | `check-details.log`、`scroll-1280-page2.png` |
| 固定操作列 | 滚动 240/300/末端时固定表头/单元格 right 始终等于容器右边；浅色 `rgb(255,255,255)`、深色 `rgb(23,26,25)`、1px 左分隔线；滚到末端/无溢出阴影 `none`；滚动后点击详情成功 | `scroll-1280-scrolled.png`、`scroll-1280-end.png`、`scroll-1280-dark-scrolled.png` |
| 滚动条与拖动 | 关闭 `--hide-scrollbars` 后 1280/1366/1440/1181 横向滚动条占 10px（offsetH 716/clientH 706）；浅色滑块 `#C9D2CF`、深色 `#39413E`；鼠标拖动滚动条 `scrollLeft 0→531`（到最右端），深色同样成功 | `scrollbar-drag-{before,after}.png`、`scrollbar-dark-{before,after}.png`、日志 |
| 滚轮/键盘/触摸板 | Shift+wheel(0,200) → scrollLeft 200、pageY 0；普通 wheel(0,220) → scrollLeft 0、pageY 121；wheel(160,0) → scrollLeft 160；ArrowRight 120 / ArrowLeft 0；focus 轮廓 `2px rgba(14,92,79,0.22)` | `results.json` |
| 溢出提示与动态检测 | 1280/1366/1440/1181 显示提示（12px、tertiary、透明底、左右箭头）；1920 无溢出不渲染；1280⇄1920、1180→1280 动态切换正确；≤1180 卡片不显示 | `scroll-resize-1920.png`、`scroll-from-1180-to-1280.png` |
| 1920 与页面隔离 | 1920 页面 1600、表格 1550/1550、无提示/无滚动条/无阴影；`/admin/users`、`/admin/rules` 1920 仍 1280、0 溢出 | `scroll-1920.png`、`check-details.log` |
| 窄屏/回归 | 1180/1024/768/375 均卡片、0 页面横向溢出、无提示；390 详情 374/编辑 367；`run` 搜索 4/13、分页第 2 页 3 行、新建 640、详情 560、口径 560；空态无表格/提示；0 JS/console 异常 | `scroll-{1180,1024,768,390}.png`、`results.json` |

实现要点：删除列隐藏/列切换监听；1474px 列宽总和；`.table-shell` 原生横向滚动 + 10px 滚动条；移除中间层 overflow 使 `fixed="right"` 固定列相对外层吸右；长文本完整换行；Shift+滚轮/方向键/拖动；ResizeObserver + resize 溢出提示；仅本页 1920 加宽到 1600 以消除溢出；深色全变量。

边界：未运行完整浏览器 E2E/性能/真实模型；1440 仍横向滚动（可用内容约 1103～1118 < 1474）；1920 仅项目字典页加宽到 1600；未改后端/数据库/接口/路由/权限/业务校验；未提交/推送；当前工作区含并行 AccountCenter/V22 改动，非最终冻结。

### 81. TEST-01 前端全量测试稳定性修复（2026-12-28 20:35～20:44，Asia/Shanghai；未提交）

只改测试侧（`frontend/src/test/setup.ts`、`frontend/src/__tests__/router.test.ts`、`frontend/src/views/__tests__/AdminExtModelConsoleFlags.test.ts`）；未改 `vitest.config.ts`、业务源码、路由实现、API、后端、迁移、样式与公开认证页。DOC-01 已在同轮先完成（见 `progress.md` §121），两者未混改。工作区并行文档改动保留；未提交/推送。

**复现与根因**
- 既有 20:35 构建检查（`HEAD=a2b806d`）：前端全量 `npm test` 连续 2 次 48 文件/305 项中 304 通过；`router.test.ts` 首个 `beforeEach` 在全量并行下 30s 超时（单文件 7/7 通过），`AdminExtModelConsoleFlags.test.ts` 结束后 5 条 `requestAnimationFrame is not defined` 未处理拒绝。
- 本轮修复前实跑（20:40～20:42，机器已热）：全量 `npm test` 连续 3 次均 **48 文件 / 305 项通过**（16.01s / 14.82s / 15.82s，退出码 0）；单跑 router 7/7（4.71s，测试 2.44s）、单跑 AdminExt 9/9（3.63s）也通过。**未在本机热缓存下复现原超时**，但确认了根因条件：全量并行时 router 首次导航 8.36s（单跑 2.44s）；jsdom 直接探测 `requestAnimationFrame=undefined`、`cancelAnimationFrame=undefined`；`AdminExtModelConsoleFlags` 使用 `ElMessage` 但无消息清理。
- 根因 1：`src/test/setup.ts` 未提供 rAF/cAF；jsdom 默认关闭 `pretendToBeVisual`；Element Plus `ElMessage` 过渡在测试卸载后仍调度 rAF，产生未处理拒绝；测试未主动关闭消息。
- 根因 2：`router.test.ts` 使用单例 router，`beforeEach` 首次 `router.replace('/login')` 触发 `LoginView.vue` 懒加载；全量并行冷启动/编译竞争下 30s hook 预算不足（单文件仅 2.4s）；测试文件无预热，且全局 hookTimeout 仍为 30000。

**修复点**
- `frontend/src/test/setup.ts`：新增 `requestAnimationFrame` / `cancelAnimationFrame` polyfill（setTimeout 16ms / clearTimeout），同时挂到 `window` 与 `globalThis`，不改动已有 ResizeObserver/matchMedia/scrollTo stub。
- `frontend/src/views/__tests__/AdminExtModelConsoleFlags.test.ts`：新增 `afterEach` 清理（`ElMessage.closeAll()` → `flushPromises` → 35ms 等待 rAF/过渡 → 清空 body → `vi.restoreAllMocks`）；新增第 10 项稳定性回归测试（rAF/cAF 存在、帧回调可执行、取消后不执行）。测试数 9→10。
- `frontend/src/__tests__/router.test.ts`：测试侧预热 `import '@/views/LoginView.vue'`（不改业务路由懒加载），`beforeEach` 增加 60s 单钩子安全预算（全局 `hookTimeout` 仍 30000）；7 项路由断言全部保留、未弱化。
- `frontend/vitest.config.ts`：未改（`testTimeout/hookTimeout` 仍 30000）。

**修复后实跑**
| 命令 | 结果 |
|---|---|
| 定向 `vitest run src/__tests__/router.test.ts` | 7/7 通过，测试耗时 1.57s（修复前 2.44s），总 4.00s，退出码 0 |
| 定向 `vitest run src/views/__tests__/AdminExtModelConsoleFlags.test.ts` | **10/10** 通过，总 3.64s，退出码 0 |
| `npm run typecheck` | 退出码 0 |
| `npm test` 第 1 次（20:43:20） | **48 文件 / 306 项全部通过**，18.00s（wall 19.17s），退出码 0，无 unhandled/FAIL/rAF/ReferenceError/Vue warn |
| `npm test` 第 2 次（20:43:40） | **48 文件 / 306 项全部通过**，14.99s（wall 16.26s），退出码 0，无上述错误 |
| `npm test` 第 3 次（20:43:56） | **48 文件 / 306 项全部通过**，13.92s（wall 15.14s），退出码 0，无上述错误 |
| `npm run build` | 退出码 0，Vite 10.74s |

- 三次全量均检查 `FAIL | Hook timed out | requestAnimationFrame | Unhandled | unhandled | ReferenceError | Vue warn`，均无命中；测试数由 305 增至 306（新增 1 项稳定性回归，未删减断言）。
- 日志保存在本机 `.runtime/doc01-test01/`（忽略目录，未入库）；本次未新增/改动证据目录。

**边界**
- 本机热缓存下未复现原 30s 超时；修复基于原构建检查事实、并行/单跑耗时差与 jsdom 缺 rAF 的实测证据，未将“未复现”写成“复现”；原失败条件已通过预热、清理与安全预算降低。
- 未运行完整浏览器 E2E/真实模型/性能/后端测试；未改后端/数据库/接口/路由实现/业务源码/公开认证页；未提交/推送；工作区含并行未提交文档改动，非最终冻结。

### 82. SEC-01c 管理员重置密码 + 强制首次改密（2026-12-28 21:01～21:36，Asia/Shanghai；未提交；最终全量已实跑）

**实现范围**：`V23__user_must_change_password.sql`；`POST /api/v1/admin/users/{id}/reset-password`（ADMIN、CSRF、无请求体、一次性 16 位强随机临时密码、BCrypt、`credential_version+1`、`must_change_password=1`、`USER_PASSWORD_RESET` 审计、禁止重置自己/停用、404/409/422、GET 405）；`CurrentUserResponse`/登录/`GET /me` 增加 `mustChangePassword`；`AccountStatusFilter` 强制改密门禁（白名单 `GET /me`、`GET /auth/csrf`、`PUT /me/password`、`DELETE /sessions/current`；其余 403 `PASSWORD_CHANGE_REQUIRED`，不清会话）；改密成功清标记、递增凭据版本、旧会话 401 `SESSION_REVOKED`；前端 `AdminUsers` 重置入口/临时密码弹窗（复制、关闭/卸载清空、错误提示）、`LoginView`/路由守卫强制 `/account`（除 `/account` 外全部重定向）、`AccountCenter` 强制改密态（锁定账号安全，提示“管理员已重置你的密码，请先修改密码后继续使用”）、`AppLayout` 通知/SSE 暂停、`ForgotPasswordView`/`AccountOpenView`/FAQ/安全提示新口径、`format.ts` 审计标签；公开页仍无表单/接口/验证码，不开放公开注册/自助找回。详见 `progress.md` §125、`api.md` §1.1/§2、`SEC-01c_..._需求分析与实现文档.md`。

**测试文件（当前工作区）**
- 后端新增：`backend/src/test/java/com/healthcheck/PasswordResetIntegrationTest.java`（5 项：重置后旧会话/强制改密门禁/改密恢复/未登录 401/重复重置等）、`UserPasswordResetIntegrationTest.java`（6 项：管理员重置成功与审计无明文/门禁/旧会话失效/拒绝非法目标/非 ADMIN 403/缺 CSRF 403 等）。
- 前端更新：`AdminUsers.test.ts`（6 项）、`LoginView.test.ts`（13 项）、`router.test.ts`（8 项）、`AccountCenter.test.ts`（27 项）、`PublicAuthPages.test.ts`（3 项）、`AppLayoutNotifications.test.ts`（3 项）、`format.test.ts`（6 项）；原有分页/导入/启停/个人中心/路由/登录断言保留。

**验证命令与结果（实跑，21:22～21:36）**

| 项目 | 命令 | 结果 |
| --- | --- | --- |
| 后端定向（新增两类） | `cd backend; .\mvnw.cmd -B "-Dtest=PasswordResetIntegrationTest,UserPasswordResetIntegrationTest" "-DargLine=-Djdk.attach.allowAttachSelf=true" test`（隔离库 `health_check_test`，127.0.0.1:3307） | **11 项通过**：`PasswordResetIntegrationTest` 5/5、`UserPasswordResetIntegrationTest` 6/6；0 失败/错误/跳过；`BUILD SUCCESS`（21:28，日志 `.runtime/sec01c-final-targeted.log`） |
| 后端全量/打包 | `cd backend; .\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test`；`.\mvnw.cmd -B -DskipTests package` | 全量 **24 个测试类 / 215 项通过**，0 失败/错误/跳过，`BUILD SUCCESS`（21:30:47，55.684 s；日志 `.runtime/sec01c-final-backend-full.log`）；日志含 `Database: jdbc:mysql://127.0.0.1:3307/health_check_test`、`Successfully applied 23 migrations ... now at version v23`；`package` **BUILD SUCCESS**（21:30:59，`.runtime/sec01c-final-package.log`） |
| 前端定向 | `vitest run src/views/__tests__/AdminUsers.test.ts src/views/__tests__/LoginView.test.ts src/__tests__/router.test.ts src/views/__tests__/AccountCenter.test.ts src/views/__tests__/PublicAuthPages.test.ts src/layouts/__tests__/AppLayoutNotifications.test.ts src/utils/__tests__/format.test.ts` | **7 文件 / 66 项通过**，0 失败（21:36，5.21 s；含强制首次改密成功流；日志 `.runtime/sec01c-final-targeted-frontend.log`） |
| 前端 typecheck/全量/build | `npm run typecheck`；`npm test -- --run`；`npm run build` | typecheck 退出码 **0**（`.runtime/sec01c-final-typecheck.log`）；全量 **48 文件 / 316 项通过**，0 失败（21:36，14.56 s，`.runtime/sec01c-final-vitest.log`）；build 退出码 **0**、Vite 9.60 s（`.runtime/sec01c-final-build.log`）。`48 文件/306 项` 为 20:44 TEST-01 时点，不是本轮 |
| 证据 | 测试/构建日志归档 | `docs/evidence/sec01c-20261228/README.md` + `logs/`（backend-targeted/full/package、frontend-targeted/full/typecheck/build 共 7 份，含 SHA-256；原始 `.runtime/sec01c-final-*.log` 同源）。**未产出/未运行 SEC-01c 专用浏览器 E2E 截图**；不把既有 UI 巡检或 mock 证据当浏览器验收 |

**覆盖断言（实跑）**：管理员重置返回一次性临时密码且仅存 BCrypt；目标旧密码失效、旧会话 401 `SESSION_REVOKED`、`credential_version` 递增；`must_change_password=1`；临时密码登录后 `mustChangePassword=true`；强制改密期间白名单外接口 403 `PASSWORD_CHANGE_REQUIRED`、资料修改被拦截且不落库；改密长度/一致性校验失败保持强制态；改密成功 204、标记清零、凭据版本递增、旧会话失效、退出后新密码可登录并恢复业务访问；禁止重置自己 422 `CANNOT_RESET_SELF`、停用 422 `USER_DISABLED`、不存在 404 `USER_NOT_FOUND`、非法 id 422 `INVALID_PARAMETER`、非 ADMIN 403、未登录 401、缺 CSRF 403 `CSRF_INVALID`；重复重置使旧临时密码/旧临时会话失效且审计仅两次、无明文；GET 重置路径 405；审计无临时密码/旧密码/哈希、无站内通知。前端覆盖重置入口显隐/本人原因/取消/确认/复制/关闭清空/403-404-409-422-网络错误、强制登录跳转、守卫除 `/account` 外全部重定向、强制态默认/锁定/不拉业务接口、公开页新文案与无表单/接口、通知/SSE 暂停、审计标签。

**边界**：仅工作区未提交实现（不属于 `a2b806d` 基线）；未实现公开注册、短信/邮箱自助找回、密码过期、MFA、登录限流/锁定、管理员重置站内通知、演示账号/HTTPS/Secure Cookie；未运行完整浏览器 E2E/真实模型/性能；未改开题材料/开题报告/开题答辩PPT/隐私原文件；未提交/推送。

### 2026-12-29 FR-06 R02/A17 专项复验

- 增加跳至正文、路由切换聚焦、搜索及管理员导出预览关闭回焦，修正统计标题层级、装饰图标、学生首页窄屏溢出。学生首页与历史页增加打印入口，打印时隐藏操作区并保留说明。ECharts 启用 ARIA、纹理与动态减少动画，调整文字及图表颜色。未增加运行时依赖。
- [修复前](evidence/a17-fix-before/results.json) 121 PASS、26 GAP、1 ERROR，管理员流程中断。[修复后](evidence/a17-fix-after/results.json) 175 PASS、0 GAP、0 ERROR、47 INFO、18 MANUAL、5 UNVERIFIED。前后分别保留 55/67 个 PNG（含导出图）和 5/6 个 PDF。脚本适配忘记密码链接、两版规则数据及按名称选择 GB，学生打印改为检测可见按钮。前后版本及覆盖数不同，不能将通过数之差计为修复数。
- 本机 Edge 159 无头，工作树 c1b0359 + 本轮修改，隔离库 health_check_a17_12281811，虚构演示数据，GB 非抑制图表使用接口夹具。执行 node tests/e2e/a17_recheck.mjs after，随后使用本地演示口令环境变量 A17_DEMO_PASSWORD 执行 node tests/e2e/a17_focus.mjs。[补测](evidence/a17-fix-after/focus.json) 跳转正文、关闭导出预览回焦通过，浅色四个图表色对白底对比度 7.89、3.93、4.04、4.38。原脚本 INFO 中固定色值、无跳转链接等历史文字失效，以补测、ARIA-SKIP 及 env.json 的 gitHead 为准。
- frontend 串行执行 node node_modules/vue-tsc/bin/vue-tsc.js --noEmit（9.43 秒）、node node_modules/vitest/vitest.mjs run（48 文件 318 项通过，0 失败，29.99 秒）、node node_modules/vite/bin/vite.js build（11.26 秒），均成功。首轮 9 项失败及 5 条异常，更新标题选择器、打印说明断言及 AriaComponent 模拟后全量通过。
- 仍需人工检查读屏及表格朗读、键盘焦点可见性、真实 200% 缩放、灰度辨识、打印分页与纸张效果。未验证 Firefox、Safari、真机及 axe 扫描。未运行性能基准，RES-01/02 暂缓。

### 2026-12-29 SEC-01c 公开认证指引已实现

忘记密码页使用 role 查询链接切换通用、学生、教师和管理员指引，未知或重复参数回退通用。保留五步与安全提示，补充办理前准备、重置后变化和四条 FAQ。账号开通页说明名单核对、管理员创建或 CSV 导入、密码发放及停用处理。院系教务仅协助线下登记核验，普通用户尚未开放。未启用公开注册、短信或邮箱自助找回，未改登录、强制改密、权限、后端或迁移。

frontend 实测，以下命令退出码均为 0。`npm test -- --run src/views/__tests__/PublicAuthPages.test.ts src/views/__tests__/LoginView.test.ts src/__tests__/router.test.ts` 通过 3 文件 28 项（7 + 13 + 8，17.04 秒），`npm run typecheck` 与 `npm run build` 通过，`npm test -- --run src/views/__tests__/AccountCenter.test.ts` 通过 27 项（6.24 秒）。

本机无头 Edge 访问独立 Vite 构建预览（未接后端），375px、390px 均无页面横向滚动，键盘切换三个角色、展开 FAQ 及两页互链通过。首次零请求断言发现全局守卫启动请求，分阶段复测每个视口冷启动各观察到一次 /api/v1/auth/csrf，角色切换、FAQ 和互链新增 fetch/XHR 为 0。保留全局会话恢复和强制改密守卫。页面组件无接口或存储写入，未验证真机及后端联调。

### 2026-12-29 SEC-01c 公开指引浏览器端到端验收

- 本机无头 Edge 159.0.4402.78，Vite 5178 → Spring Boot 18171 → 独立 MySQL 3307 / health_check_a17_12281811（V23）。串行使用虚构账号，未拦截接口。node tests/e2e/public_guides.mjs 退出 0，4 组场景、40 条分阶段记录、0 个页面脚本异常。另测登录页两个入口退出 0。保留 [请求记录](evidence/public-guides-1229/results.json)、[入口记录](evidence/public-guides-1229/links.json) 和 17 张 PNG。
- 未登录 375px 浅色、390px 深色，已登录学生 1366px 浅色，强制改密学生 390px 深色。验证两页直达、键盘切换学生/教师/管理员、未知角色回退、FAQ 展开、互链和返回登录。无横向溢出，已登录返回学生首页。角色参数仅影响文字，未以教师或管理员身份登录。
- 专用虚构学生直接设置 must_change_password=1，未重跑管理员重置操作。访问 /forgot-password?role=admin 及 /register 均转 /account，未渲染公开页。真实改密 PUT 204、退出 DELETE 204、新密码登录成功，复查标志 0、credential_version 1。该夹具已使用，复跑前需在隔离库准备新的同名强制改密夹具。口令仅用于运行时，不写入证据。
- 真实后端下，每次公开页整页加载观察到 GET /auth/csrf 200 和 GET /me（未登录 401、已登录 200，均省略 /api/v1）。从登录页点击两个入口、同页角色切换、FAQ 和两页互跳均无新增 API 请求。登录、退出后的令牌刷新和登录页演示账号请求单独计入对应阶段。
- 未发现需修改的产品缺陷。未启用公开注册、自助找回或新增角色。移动端为浏览器模拟，未验证真机或跨浏览器。

### 2026-12-29 SEC-01c 学生、教师、管理员真实重置与强制改密 E2E

- 本机 Edge 159.0.4402.78、Vite 5178、Spring Boot 18171、独立 MySQL 3307 / health_check_a17_12281811（V23）。串行运行 node tests/e2e/sec01c_roles.mjs 两次，退出码均为 0。[首轮](evidence/sec01c-roles/sec1229_33655c/results.json) 70 条记录，[增加第二会话后的完整复跑](evidence/sec01c-roles/sec1229_b12b32/results.json) 80 条记录（含审计元数据，不是单测数），每轮 11 张截图。每轮新增三种角色及一个停用虚构账号，保留在隔离库供审计复核。
- 从真实管理员“账号管理”确认重置三个启用账号（含另一名管理员），POST 200。关闭临时密码弹窗后检查输入值与浏览器存储无临时密码残留。三角色均经临时密码登录，角色首页、/register、/forgot-password 被引导至 /account，业务请求返回 403 PASSWORD_CHANGE_REQUIRED。本人改密 PUT 204 并回到登录页，新密码登录恢复对应首页与两条公开页访问。未发现需修复的产品缺陷。
- 补测在本人改密前，用临时密码另开独立浏览器会话。重置前旧会话、改密前第二会话分别于重置后和改密后请求 /me，三角色合计 6 次 401 SESSION_REVOKED。原密码及改密后的临时密码登录均为 401 INVALID_CREDENTIALS。数据库强制标志/凭据版本依次为 0/0 → 1/1 → 0/2。
- 浏览器 UI 验证学生及教师访问账号管理跳转 /forbidden，管理员本人和停用账号行隐藏重置操作。浏览器上下文携带真实会话直接校验接口，学生/教师越权 403 FORBIDDEN，缺少 CSRF 令牌 403 CSRF_INVALID，管理员本人 422 CANNOT_RESET_SELF，停用账号 422 USER_DISABLED。
- 复跑 audit_logs 按目标核对 USER_PASSWORD_RESET 和 USER_PASSWORD_CHANGE，分别由操作者和本人执行，学生 134/137、教师 141/144、管理员 148/151。每个目标各一对，未出现自重置或停用账号的成功重置记录。六条记录未发现本轮原始、临时或新密码明文。截图避开临时密码弹窗，密码输入框遮罩，未保存会话、响应正文或密码。未运行性能基准。

### 2026-12-29 01:07 · FR-06 R02/A17 与 SEC-01c 全量回归冻结

基于 `c1b0359` 加当前未提交工作区。Flyway V23，43 张业务表（不含迁移历史表），GB_2014 v1 共 8 分组、1004 条规则。后端 24 类 215 项通过，前端 48 文件 322 项通过，类型检查和构建成功。此前各节的数字保留为历史记录。

| 顺序 | 实测命令 | 退出码 | 结果 |
|---|---|---|---|
| 1 | `./mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test` | 0 | [24 类 215 项](evidence/freeze-20261229-0107/backend.txt)，失败、错误、跳过均 0，48.328 秒 |
| 2 | `npm run typecheck` | 0 | 11.55 秒 |
| 3 | `npm test -- --run` | 0 | [48 文件 322 项](evidence/freeze-20261229-0107/test.txt)，0 失败，无未处理拒绝，Vitest 34.61 秒 |
| 4 | `npm run build` | 0 | [2443 个模块](evidence/freeze-20261229-0107/build.txt)，含类型检查共 22.66 秒，Vite 11.95 秒 |

- [前端命令退出码及耗时](evidence/freeze-20261229-0107/stages.txt)。Java 17，测试前核对本机 3307 的 health_check_test 无活动连接，测试日志确认 Flyway 仅指向该库。迁移失败数 0。后端集成测试使用合成数据及本地模型模拟，未调用真实模型或性能基准。
- 先将 5 个证据目录备份到本机 `.runtime/freeze-1229-0104`，再运行测试。回归后核对 [248 个文件的 SHA-256](evidence/freeze-20261229-0107/manifest.sha256)（含 161 个 PNG、11 个 PDF）以及独立演示库 health_check_a17_12281811 的 [12 条审计索引](evidence/freeze-20261229-0107/audits.tsv)，均未变化。索引仅含 ID、操作、目标及时间。
- 沿用此前 [A17 自动化](evidence/a17-fix-after/results.json) 175 PASS、18 MANUAL、5 UNVERIFIED 和 [SEC-01c 全角色闭环](evidence/sec01c-roles/sec1229_b12b32/results.json) 证据。本次未重新运行浏览器或性能基准。未发现需修复的回归问题。
- A17 仍需人工复核读屏、焦点、真实 200% 缩放、灰度及纸质打印，另待跨浏览器和真机验证。RES-01 人工核算、RES-02 双评暂缓。EXAM-06 模板治理、AI-01 冲突复核、AI-07 历史复算、EXAM-01 封存纠错及免测代审边界待确认。

### 2026-12-29 场所搜索与登录错误布局已修复

刷新成功后同步替换场所列表、页码和搜索元信息，移除搜索及分页主动滚动。登录页桌面端限制视口高度并使用面板内部滚动，窄屏使用自然文档流。

前端 npm run typecheck、npm exec -- vitest run src/views/__tests__/LoginView.test.ts src/views/__tests__/StudentExtVenues.test.ts（13 + 16 项，复跑 29/29，5.37 秒）、npm run build（Vite 10.71 秒）退出码均为 0。首轮类型检查发现新增断言误用 get().exists()，改用 find 后通过。

无头 Edge 使用前端构建及模拟接口。登录错误前后桌面文档保持 1440×900、1280×720，卡片宽 440px，390×844 下文档高度 1220→1277px，无横向溢出。场所请求延迟 650ms，展开高级设置后，1440 和 390 宽度搜索、切换类型、翻页期间保留 5 张卡片。首轮自动点击下拉项出现滚动，待菜单稳定后用可见坐标点击复测，搜索和选类型 scrollY 均保持 0，翻页分别保持 795 和 1995。未验证真机、真实高德或人工目视。

### 2026-12-29 11:35 附近运动场所与登录页真实浏览器验收

- 本机无头 Edge，Vite 5178 → Spring Boot 18171 → 3307/health_check_a17_12281811（V23）。虚构账号 student_a，串行执行。临时 LOCATION 授权夹具已清除。使用环境变量中的高德 Web 服务配置，浏览器定位采用固定 WGS84 测试坐标，未读取真实设备位置。未拦截业务接口。
- [首轮](evidence/venue-live-1229/results.json) 高德第 1、2 页各有 5 条不同 POI，但 count 均为 5，原实现隐藏第二页。AmapClient 对常用 5 条分页按上游 25 条窗口切片，窗口边界探测下一页。AmapVenueService 增加 totalLowerBound，前端以“至少”展示下限，避免宣称精确总数。新增 AmapPagingTest 覆盖 28 条跨窗口分页及末页。移动视口翻页曾偏移 21px，已为地址和加载提示预留空间并关闭结果区滚动锚定。
- [最终结果](evidence/venue-live-1229/after/results.json) 和 19 张复跑截图。1440×900、390×844 各覆盖首次查询、搜索、范围、类型、定位、第二页、恢复中心和关键词。共 16 次 AMAP_V5 实时响应，非缓存。刷新期间保留 5 张卡片，操作期间未检测到滚动偏移。第二页滚动位置分别保持 843px、2147px。见 [桌面](evidence/venue-live-1229/after/1440-page2.png)、[移动](evidence/venue-live-1229/after/390-page2.png)。
- 错误口令实测 401，登录提示在视口内。1440×900 和 1280×720 文档尺寸不变，卡片宽 440px。390×844 文档高度 1220→1277px，宽度保持 390px。见 [移动登录](evidence/venue-live-1229/after/390-login.png)。未验证真机 GPS、其他浏览器或全部高德区域。
- 后端独立 health_check_test 执行 mvnw.cmd -B "-Dtest=AmapPagingTest,ExtV2IntegrationTest" "-DargLine=-Djdk.attach.allowAttachSelf=true" test，11 项通过（11.839 秒，含本地模拟服务）。前端 npm run typecheck、npm exec -- vitest run src/views/__tests__/LoginView.test.ts src/views/__tests__/StudentExtVenues.test.ts（13 + 17 项通过，5.54 秒）、npm run build（Vite 9.86 秒）均退出 0。本轮仅专项回归。

### 2026-12-29 11:41 · 附近运动场所分页、滚动稳定性及登录页布局全量回归

冻结基于 `72146ac` 加当前未提交工作区。Flyway V23，43 张业务表，GB_2014 v1 共 8 分组、1004 条规则。后端 25 类 216 项、前端 48 文件 324 项全部通过，类型检查和构建成功。

- 回归前备份 docs/evidence/venue-live-1229 至本机 .runtime/freeze-venue-1139/copy。回归后 [SHA-256 清单](evidence/freeze-venue-1229/manifest.sha256) 全部一致，含 26 张 PNG 和 2 份 JSON。沿用[此前 16 次高德实时响应记录](evidence/venue-live-1229/after/results.json)，定位使用固定测试坐标。本轮未重跑浏览器、高德或性能基准。
- 确认 3307 上 health_check_test 无其他活动连接，与 health_check_a17_12281811 演示库分离。Flyway 日志仅指向 health_check_test，回归后迁移失败数 0，表数不含迁移历史表。
- 串行执行，四阶段退出码均为 0。Java 17 下 `.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test` [216 项](evidence/freeze-venue-1229/backend.txt)，失败、错误及跳过均为 0，40.165 秒。分页测试使用本地模拟服务。
- [前端命令记录](evidence/freeze-venue-1229/stages.txt) 中 `npm run typecheck` 耗时 8.83 秒，`npm test -- --run` [324 项通过](evidence/freeze-venue-1229/test.txt)，Vitest 28.71 秒，`npm run build` 共 18.59 秒（[Vite 2443 个模块，9.96 秒](evidence/freeze-venue-1229/build.txt)）。未发现需修复的回归问题。
- 剩余待办包括移动真机 GPS、跨浏览器布局及更多地区的高德分页边界，A17 真实读屏、缩放和纸质打印。RES-01/02 人工验收继续暂缓。EXAM-06 模板治理、AI-01 冲突复核、AI-07 历史复算及 EXAM-01 封存纠错仍待确认。

### 2026-12-29 18:56 附近运动场所分页边界专项验收

- 独立演示库 health_check_a17_12281811（3307，V23），虚构学生 student_a，本机 Edge 1440×900。修复前模拟上游返回 9 条，首、次页各出现一次重复 ID。AmapClient 改为按 POI ID 保留首次出现顺序再分页，遇到全重复窗口停止，分页共享超时预算。场所页区分正常空结果和查询失败且无匹配缓存，后者显示重试。
- [真实高德复跑](evidence/venue-boundary-1229/live-final/results.json) 10 次实时响应。默认查询连续 6 页 30 个不同 ID，越过第 25 条时下限由 25 更新至 50。5 km 搜索“游泳”共 8 条，[末页](evidence/venue-boundary-1229/live-final/tail1.png) 3 条，下一页禁用。无匹配关键词显示正常空态。
- [模拟异常复跑](evidence/venue-boundary-1229/mock-final/results.json) 5 次响应。高德适配层连接 127.0.0.1:18829，真实后端、数据库及前端。模拟错误时缓存第 1、2 页各 5 条，无缓存时提示失败且不再声称已展示缓存。模拟成功响应中的 9 条去重为 7 条，分页 5 + 2。此目录的 AMAP_V5 也是模拟成功数据。真实接口未主动制造异常。
- 两轮串行退出码均为 0。共 56 张截图含最终 15 张。已清除临时授权 1 条及模拟缓存 7 条。深页需要读取前序窗口，高德调用量随页深增加；数据源实时变化时未提供跨请求快照保证。未运行性能基准、提交或推送。
- 运行 tests/e2e/venue_boundary.mjs 前需配置虚构学生 LOCATION 授权与本机 5178 → 18171 代理。先 node tests/e2e/venue_boundary.mjs live，再将隔离后端切到本地模拟地址 /around 和虚拟密钥后执行 node tests/e2e/venue_boundary.mjs mock。复跑会更新同名证据，真实结果随时间变化。
- health_check_test 独立执行 mvnw.cmd -B "-Dtest=AmapPagingTest,ExtV2IntegrationTest" "-DargLine=-Djdk.attach.allowAttachSelf=true" package，11 项通过，0 失败、错误、跳过，40.486 秒。前端 npm run typecheck、npm exec -- vitest run src/views/__tests__/StudentExtVenues.test.ts（18 项通过，5.48 秒）、npm run build（Vite 10.80 秒）均退出 0。

### 2026-12-29 19:43 · 场所分页去重与高德异常降级全量回归

冻结基于 `72146ac` 加当前未提交工作区。Flyway V23，43 张业务表，GB_2014 v1 共 8 分组、1004 条规则。后端 25 类 216 项、前端 48 文件 325 项全部通过，类型检查和生产构建成功。

- 回归前备份 venue-boundary-1229 至本机 .runtime/freeze-boundary-1229/copy，回归后 [SHA-256 清单](evidence/freeze-boundary-1229/manifest.sha256) 63 项一致。live 系列 47 张 PNG、5 份 JSON，mock 系列 9 张 PNG、2 份 JSON。[真实高德最终记录](evidence/venue-boundary-1229/live-final/results.json) 和 [模拟异常最终记录](evidence/venue-boundary-1229/mock-final/results.json) 均沿用专项实测，模拟成功响应也归入 mock。本轮未重跑浏览器、真实高德或性能基准。
- MySQL 3307 的 health_check_test 启动前无其他连接，独立于 health_check_a17_12281811。Flyway 日志确认目标测试库，迁移失败 0，业务表数排除迁移历史表。
- Java 17 下 `.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test` [216 项](evidence/freeze-boundary-1229/backend.txt)，失败、错误及跳过均为 0，52.015 秒。AmapPagingTest 使用本地模拟响应。
- 随后串行执行 [前端命令](evidence/freeze-boundary-1229/stages.txt)。`npm run typecheck` 33.06 秒，`npm test -- --run` [325 项通过](evidence/freeze-boundary-1229/test.txt)，Vitest 61.47 秒，`npm run build` 22.63 秒（[Vite 2443 模块，11.95 秒](evidence/freeze-boundary-1229/build.txt)）。四阶段退出码均为 0，无需修复。
- 后续需评估深页重读前序窗口的调用成本和实时数据变化时的跨请求一致性，补真机 GPS、跨浏览器、读屏与打印验收。RES-01/02 继续暂缓，EXAM-06 模板治理、AI-01 冲突复核、AI-07 历史复算及 EXAM-01 封存纠错待确认。

### 2026-12-29 19:51 场所分页调用成本与一致性专项

- 原实现每页从第一个高德窗口重新读取。现在新搜索生成可选 UUID searchId，翻页沿用。服务端在授权检查后按学生、标识、转换后的中心、半径、关键词、类型和页大小隔离，复用已按 POI ID 去重的有序结果。相同查询串行补读窗口，失败不推进窗口号，仍走数据库缓存降级。每页 5 条，未新增依赖或迁移。
- [优化前](evidence/venue-cost-1229/before/results.json) 与 [优化后](evidence/venue-cost-1229/after/results.json) 均为真实高德。Edge 1440×900、演示库 health_check_a17_12281811、虚构 student_a、默认中心与 3 km，按 1、2、3、4、5、6、5、6 翻页。8 次页面查询的实际发送数从 1/1/1/1/2/2/2/2 变为 1/0/0/0/1/0/0/0，12 → 2，减少 83.3%。两轮前六页各有 30 个不同 ID，回看两页顺序一致。仅反映本次路径，非计费账单。
- 同进程最多 64 组，按最近访问淘汰，创建后 2 分钟过期，下次查询时清理。过期、淘汰、服务重启会重建，缺少 searchId 时独立读取。未取回的窗口仍受实时变化影响，降级缓存不保证同一顺序。首次直接查深页仍需前序窗口。
- [模拟异常](evidence/venue-cost-1229/mock/results.json) 独立运行，5 次页面请求触发 [4 次本地上游请求](evidence/venue-cost-1229/mock/calls.json)，覆盖缓存翻页、无缓存、9 条去重至 7 条并按 5+2 展示。保留共 21 张截图。清除 1 条临时授权和 7 条模拟缓存。未执行性能基准、提交或推送。
- 计数脚本 node tests/e2e/venue_cost.mjs before 或 after，使用相应版本并启用 AmapClient DEBUG，依次读取 backend/target/cost-before 或 cost-after 的 boot.log。只统计各步骤 client.send 前 AMAP_SEND 窗口号新增条数，未采集 URL 或密钥。首次登录等待超时，放宽等待后完成基线。模拟轮 node tests/e2e/venue_boundary.mjs mock cost，仅在后端指向本地模拟上游并使用虚拟密钥时运行。
- 独立 health_check_test 执行 mvnw.cmd -B "-Dtest=AmapPagingTest,ExtV2IntegrationTest" "-DargLine=-Djdk.attach.allowAttachSelf=true" package，11 项通过，33.391 秒。模拟测试核对查询隔离和重复翻页。npm run typecheck、npm exec -- vitest run src/views/__tests__/StudentExtVenues.test.ts（18 项通过，14.04 秒）、npm run build（Vite 15.51 秒）均退出 0。

### 2026-12-29 20:50 登录首页与公开认证能力开放（V24）全量验证

对象：工作区 `V24__public_auth_and_roles.sql`、公开注册/自助找回接口与前端注册/找回/角色首页改造（同时包含并行 20:16～20:45 页面优化改动，本记录不把它们归为 V24 代码）。基线 `HEAD=461090d`，未提交。

- 测试环境：Windows 11；JDK 17；MySQL 3307 `health_check_test`（用户 `health_app`）；后端 `TEST_DB_URL` 指向该测试库；前端 Node v22.23.4 / npm 10.9.9。
- 后端命令：`mvn -q test`（`TEST_DB_URL=jdbc:mysql://127.0.0.1:3307/health_check_test?...`、`TEST_DB_USER=health_app`、`TEST_DB_PASSWORD=HealthCheck@2026!`）。Flyway 日志确认 `Successfully applied 24 migrations to schema health_check_test, now at version v24`；Surefire XML 汇总 **29 个测试类 / 225 项，failures=0 errors=0 skipped=0**，退出码 0。新增用例：`PublicAuthIntegrationTest` 3/3、`VerificationCodeDeliveryServiceTest` 4/4；`PasswordResetIntegrationTest` 5/5、`UserPasswordResetIntegrationTest` 6/6 回归通过。
- 前端命令（`frontend/`）：`npm run typecheck` → exit 0；`npm test -- --run` → **51 files / 360 tests passed**（Vitest 81.29 s，exit 0）；`npm run build` → exit 0（Vite built in 19.12 s）。`PublicAuthPages.test.ts` 6/6、`LoginView.test.ts` 13/13、`auth.test.ts` 4/4、`router.test.ts` 9/9、`postLoginTarget.test.ts` 12/12，均已包含在全量通过结果中。
- 关键断言覆盖：公开注册角色白名单排除 `ADMIN`；学生必填 `sex/grade`；邮箱/手机至少一项且重复 422；注册关闭 403 `REGISTRATION_DISABLED`；验证码错误 422 `CODE_INVALID` 且 `attempts` 落库递增；验证码过期/已用/超过最大尝试拒绝；重置成功旧密码失效、旧会话 401 `SESSION_REVOKED`、`must_change_password` 清零；请求不存在/停用账号统一防枚举文案；邮箱/短信未配置 503 `CHANNEL_UNAVAILABLE`、发送失败 502 `CODE_SEND_FAILED`；邮件/短信网关 mock 与日志模式单测通过；新角色 `DashboardService` 空指标；`GENERAL_USER`/`ACADEMIC_AFFAIRS` 访问报告/成员接口 403，`/classes` 返回空列表。
- 真实浏览器冒烟（2026-12-29 21:01，启动前后端后 Playwright + 本机 Edge 无头，`http://127.0.0.1:5173`）：注册临时学生账号（凭据仅留在本地开发库，不写入仓库）→ 成功跳 `/login?registered=1&login=...` 且账号预填、显示注册成功提示 → 新账号登录进入 `/student`；`/forgot-password` 提交邮箱进入验证码步骤（演示模式提示验证码写入后端日志）→ 从后端日志取得 6 位验证码 → 同页输入验证码与新密码提交成功跳 `/login?reset=1` 并提示密码重置成功 → 新密码登录进入 `/student`。页面无硬性控制台错误（未登录会话探测 401 除外）；临时验收脚本已删除。
- 未执行/边界：未做真实 SMTP/短信网关联调、未做完整全站浏览器 E2E 与性能复测（性能基准仅作为既有自动化用例在 125.8 s 内通过）；无图形验证码/登录限流/账号审核/MFA/密码过期；未提交、未推送。

### 2026-12-29 21:15 权重占比展示（前端）

- 定向测试：`npx vitest run src/components/__tests__/ScoreBreakdown.test.ts src/views/__tests__/StudentHome.test.ts src/views/__tests__/TeacherBatchAppeals.test.ts src/utils/__tests__/format.test.ts` → 4 文件 / 22 项通过（`formatWeightPercent(0.4)=="40%"`、`0.1667=="16.67%"`；成绩拆解含 `权重占比`/`40%`/`60%` 且保留 `× 0.40`；教师批次 `权重占比 40%`/`60%`/`30%`/`70%`/`—`）。
- 全量：`npm test -- --run` → 51 文件 / 361 项通过；`npm run typecheck` 退出 0；`npm run build` 成功（Vite 16.52 s）。无后端/数据库改动。

### 2026-12-29 21:33 CSV 导入说明改为统一页面说明帮助入口

- 改动：`TeacherBatch.vue` CSV 导入标题下的说明段落改为 `PageHelpTip`（label“导入说明”），与“下载空白模板”并排；`TeacherBatchAppeals.test.ts` 新增帮助入口及完整文案断言。
- 定向：`TeacherBatchAppeals.test.ts` 11 项通过；typecheck 通过。
- 全量：`vitest.mjs run --maxWorkers=2` → 51 文件 / 361 项通过；默认并发全量运行时 `NotificationCenter.test.ts` 结束后出现 2 条既有 `requestAnimationFrame` 未处理拒绝（测试断言全部通过），限并发复跑无未处理错误；Vite build 成功（2449 modules）。
- 浏览器：Edge 1440/390 均可见“导入说明”入口，悬停 tooltip 文本完整，页面/body 横向溢出 0，无 JS 异常；证据 `docs/evidence/ui-audit/csv-help-tip-20261229/`。

### 2026-12-29 21:50 项目字典精度修正与全站页面巡检

- 后端定向：`mvn -q "-Dtest=MeasurementPrecisionTest,NationalStandardIntegrationTest" test` → 通过（退出码 0）；覆盖 `jump` 273.9 保留、273.99→274.0，`shuttle_run_50x8` 10.11→10.2 / 10.10→10.1 进位，整数项目 19.9→19 截断，以及 V25 迁移后 `jump`/`shuttle_run_50x8` 元数据为 `DECIMAL/1`；`V25` 在 `health_check_test` 与本地开发库均已应用。
- 前端定向：`npx vitest run src/views/__tests__/measurement.test.ts src/views/__tests__/TeacherBatchAppeals.test.ts` → 2 文件 / 15 项通过；`npm run typecheck`、`npm test -- --run`（51 文件 / 361 项）通过。
- 页面巡检：Playwright + 本机 Edge 对公开页（5）、管理员（27 路由）、教师（11）、学生（14）、普通用户（3）、院系教务（3）做 1440×900/390×844 双视口只读巡检，共 121 次页面访问；无横向溢出、无 console/pageerror、无异常 API 响应、无 `undefined/NaN/[object Object]` 异常文本。41 个业务页面 138 次安全交互（页签、刷新/筛选、查看、分页）零异常。
- 重点交互：侧栏 256→64px 折叠并恢复 256px；分组折叠 aria-expanded false→true→false；全局搜索“项目”命中并跳转 `/admin/items`，“场所”跳转 `/student/ext/venues`；主题切换 `dark` 类生效；公告弹层打开/关闭正常；账户菜单展开并跳转 `/account`；学生首页“查看单项拆解” scrollY=690、区块 top≈88px、激活“单项得分与薄弱项”，“阅读解读报告”激活“教师解读报告”；教师批次“逐条录入”显示权重占比与精度模式、CSV 页签切换正常；规则编辑页显示 `= 20%` 权重换算。
- 边界/说明：巡检临时普通用户、院系教务账号及其 4 条登录审计记录已删除；并行会话共用 `health_check_test` 运行后端全量测试时存在数据库争用，本记录不将并行会话的后端全量结果计入本次结论；运行中 18080 仍为 20:59 构建的旧 jar，新精度代码需下次重建重启后端后生效。

### 2026-12-29 22:02 FR-08 学期筛选占位修复与 live E2E 复跑

| 命令/场景 | 实际结果 | 证据 |
| --- | --- | --- |
| `vitest run src/views/__tests__/AdminOpsOverview.test.ts --maxWorkers=2` | **1 文件 / 10 项通过**，退出码 0 | 控制台；`frontend/src/views/__tests__/AdminOpsOverview.test.ts` 新增 placeholder 断言 |
| `tests/e2e/admin_teacher_workload_flow.mjs`（HC_FRONTEND=5173、HC_BACKEND=18080，无 `page.route`） | **56 项：50 通过 / 0 失败 / 6 未覆盖**；21:59:42–21:59:52，9.9 s，退出码 0；初始/恢复全部学期选择框显示“全部学期” | [docs/evidence/fr08-live-20261228](evidence/fr08-live-20261228/README.md)（复跑后 `result.json`/截图） |

说明：修复为 `AdminOpsOverview.vue` 学期 `el-select` 增加 `placeholder="全部学期"`（原 `''` 值被 Element Plus 按空值显示“请选择”）。6 项未覆盖仍为真实数据不具备的停用教师、管理员创建/未指定负责教师批次、应测 0 的“—”、批次/教师/学期空态。运行期间并行会话仍在改 `frontend/`、`backend/`、`mobile/`，18080 jar 构建于 21:52:58（早于 21:55 后端源改动）；本轮非最终冻结，未跑后端全量、前端全量/构建或 EXAM-03 复跑，未提交/推送。

### 2026-12-29 22:07 V24 新角色权限边界测试补齐

背景：V24“公开注册/找回 + 普通用户/院系教务”上线记录（20:50）声称已覆盖新角色接口边界，但既有测试仅 `PublicAuthIntegrationTest` 3 项（注册与找回密码），未找到角色越权断言；本轮补齐。

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 新增 `NewRoleAuthorizationIntegrationTest`（2 项） | **2/2 通过**，BUILD SUCCESS；22:07:31–22:07:55（Maven 20.8 s） | `backend/src/test/java/com/healthcheck/NewRoleAuthorizationIntegrationTest.java`、`backend/target/surefire-reports/com.healthcheck.NewRoleAuthorizationIntegrationTest.txt`、`.runtime/new-role-auth-test.log` |
| 后端全量（并行会话 22:07:37–22:09:13 重跑） | **32 个测试类 / 246 项通过**，0 失败/错误/跳过，BUILD SUCCESS，含本新增 2 项 | `.runtime/lead-continue-backend-full-2.log` |
| 测试库清理 | `health_check_test`（V27）users 仍为 6；无 `roletest_*`/`pubteacher_*`、无临时审计/通知/刷新令牌残留 | 测试后只读核对 |

- 覆盖：`GENERAL_USER`/`ACADEMIC_AFFAIRS` 可访问 `/me`、`/dashboard`（`metrics` 为空）、`/notifications`（空）、`/notifications/unread-count`（0）、`/classes`（空）与 `PATCH /me/profile`；对 `/admin/users`、`/admin/audit`、`/analytics/admin/overview`、`/analytics/teacher/batches/1`、`/batches`、`/classes/{id}/members`、`/reports/{id}` 返回 403。公开自注册 `TEACHER`：`/classes`、`/batches` 为空，成员/批次分析/管理端 403。
- 说明：22:04:50–22:07:08 的上一轮全量（244 项）因并行测试共用 `health_check_test` 导致 `AppGrowthDisabledTest.migrate` Flyway 版本插入冲突 1 项 ERROR；非产品/用例缺陷，重跑通过。新增测试未提交；未改生产代码/迁移。详见 `.runtime/audit/auth-security-review-20261229.md`。

### 2026-12-29 22:15～22:17 APP-01 一期移动端（mobile/）H5 真实后端端到端验收（lead 收尾）

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| `pnpm --dir mobile run typecheck` | 退出码 0 | `.runtime/lead-mobile-typecheck.log` |
| `pnpm --dir mobile run build:h5`（默认） | 退出码 0，`DONE Build complete.` | `.runtime/lead-mobile-build-h5.log`；产物 `mobile/dist/build/h5` |
| `pnpm --dir mobile run build:mp-weixin` | 退出码 0，`DONE Build complete.` | `.runtime/lead-mobile-build-mp.log`；产物 `mobile/dist/build/mp-weixin` |
| H5 + 真实后端 18080（Edge headless 390×844 / 1440 登录页） | 登录 → 首页 → 计划/日历 → 打卡（已完成/20 分钟/RPE 5）→ 记录 → 我的 → 退出登录全流程通过；各步 390 横向溢出 0；无 pageerror/失败请求（仅 favicon 404） | `docs/evidence/app-01-mobile-20261229/`（`results.json`、9 张截图、`lead-mobile-e2e.cjs`） |
| 独立补充复验（22:18～22:20） | `AppIntegrationTest` 10/10、`AppGrowthDisabledTest` 1/1 通过；`mobile` install / typecheck / H5 / mp-weixin 构建退出码均 0 | `.runtime/app01-targeted.log`、`.runtime/app01-mobile-*-20261229-222017.log` |

- 真实接口均成功：`POST /app/auth/student/login` 200、`GET /app/me` 200、`GET /app/student/growth/status` 200、`GET /plans/current` 200、`GET /plans/calendar` 200、`POST /sessions/1/log` 200、`GET /logs?limit=50` 200、`POST /app/auth/logout` 204。
- 数据清理：本次 1 条打卡记录、3 条 APP 审计（APP_STUDENT_LOGIN/GROWTH_LOG_SUBMIT/APP_STUDENT_LOGOUT）与 4 条测试设备刷新令牌已删除；`growth_plans`/`plan_sessions` 未变，`notifications` 无新增；开发库恢复测试前状态。
- 未验证：微信开发者工具/真机/HTTPS 域名；强制改密、未授权/撤回、GROWTH_DISABLED、401 并发刷新、409 冲突、422 字段、弱网等分支的真实后端浏览器实测（由 `AppIntegrationTest`/`AppGrowthDisabledTest` 等集成测试与 mock 契约自检覆盖）；未提交/推送。详见 `progress.md` 末节、`docs/evidence/app-01-mobile-20261229/README.md`。

### 2026-12-29 21:42～22:15 全站页面/卡片标题说明统一为 PageHelpTip（未提交）

| 检查项 | 实际结果 | 证据 |
| --- | --- | --- |
| `vue-tsc --noEmit` | 退出码 0 | 本轮命令输出 |
| 前端全量 Vitest（`--maxWorkers=2`，22:09 窗口） | **55 文件 / 381 项全通过** | `.runtime/help-tip-sweep-test3.log` |
| Vite build | 成功，2458 modules，11.89 s | `.runtime/help-tip-sweep-build-final.log`、`frontend/.tmp-build/help-tip-sweep-final-20261229/` |
| 三角色浏览器巡检 | 171 路由/查询 + 60 tab 状态 = 231 次；溢出 0 / 非法帮助文案 0 / 视口外 0 / 分组重叠 0 / pageerror 0 / console error 0 | `docs/evidence/ui-audit/page-help-unify-20261229/audit-results.json` |
| 公开页与新角色首页 | 15 + 6 次；溢出 0 / pageerror 0；新角色用 mock 认证，无演示账号、未写库 | `docs/evidence/ui-audit/page-help-unify-20261229/extra-pages-results.json` |
| 代表性截图 | 9 页面 × 1440/390 × 正常/悬停 = 36 张 | `docs/evidence/ui-audit/page-help-unify-20261229/screenshots/` |

- 覆盖：本轮修改 21 个视图（管理端 7、学生端 8、教师端 5、AccountCenter 1）及共享标题右侧样式；标题下仅保留动态计数/参数等非说明性 `<p>`。未改后端、接口、路由、权限、数据库或业务规则；公开认证页与独立信息提示卡保持可见。
- 边界：22:09 窗口后并行会话继续修改 `StudentExtTraining`/`prescriptionPlanLink` 等与本轮无关的前端文件；其后续测试状态未纳入本轮结论，合并前需另行复跑。未提交/推送。详见 `docs/evidence/ui-audit/page-help-unify-20261229/README.md`。

### 2026-12-29 22:26～22:39 当前工作区验证与 V27 接口文档补录（lead，未提交）

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 前端 typecheck（稳定源码窗口） | 退出码 0 | 本轮命令输出 |
| 前端全量 Vitest（`--maxWorkers=2`） | **57 文件 / 397 项通过**，0 失败（22:29；含并行新增的助手/处方/UI 测试） | 本轮命令输出；此前并行 `.runtime/rx-timeline-vitest-plain.log` 同数 |
| 前端生产 build | 退出码 0；Vite 6.4.6，**2462 modules**，13.29 s；输出临时目录已清理 | 本轮命令输出 |
| 桌面端 typecheck | 退出码 0 | 本轮命令输出 |
| 后端全量 | 22:35 日志 **32 类 / 246 项通过**（Flyway V27，`BUILD SUCCESS`）；并行会话执行，本会话只读核对 | `.runtime/rx-timeline-backend-full.log` |
| 移动端 | `typecheck`、`build:h5`、`build:mp-weixin` 退出码均 0；H5 真实后端 390px 全流程已通过 | `progress.md` §22:15～22:17、`docs/evidence/app-01-mobile-20261229/` |
| 文档 | `api.md` 补录学生/教师时间轴、字段/权限与 3 类处方通知；`database.md` 补 V27 约束；`需求实现文档.md` 顶部补当前增量摘要 | `docs/api.md` §14.4/§14.5/§15.1、`docs/database.md` 顶部 |

- 边界：并行会话在 22:17～22:23 的瞬时失败（`useRoute` mock、预填文案字面量、测试文件被并发调整）在 22:28 后稳定源码窗口未复现，不作为当前产品缺陷；18080 仍为 21:52 旧 JAR，未重启，因此不把 V27 实时接口/时间轴当作已验收；未运行新的完整浏览器 E2E、真实模型/高德、Tauri Rust 构建或性能基准；RES-01/02 仍为人工 0；D1～D4 等决策未签字；未提交/推送。

### 2026-12-29 23:00 小析悬浮助手首屏动态问候与快捷提问

| 命令/场景 | 实际结果 | 证据 |
| --- | --- | --- |
| 定向 Vitest：`assistant.test.ts` + `XiaoXiAssistant.test.ts` | **2 文件 / 23 项通过**（本轮新增 11 项 utils + 4 项欢迎区组件用例；组件 12 项含并行会话的 2 项对话问答），22:57 复跑退出码 0 | 控制台输出；`docs/evidence/xiaoxi-welcome-20261229/` |
| 前端类型检查 `vue-tsc --noEmit` | 退出码 0（22:57 最新复跑） | `.runtime/xiaoxi-typecheck.log` |
| 前端全量 `vitest run --maxWorkers=2` | **58 文件 / 416 项通过**，0 失败，69.17 s，退出码 0（22:58，合并后最新；22:45 快照 58/414） | `.runtime/xiaoxi-full-vitest.log` |
| 前端构建 `vite build --outDir .tmp-build/xiaoxi-welcome --emptyOutDir` | 退出码 0（12.19 s，22:58；早先 14.85 s） | `.runtime/xiaoxi-build.log` |
| 浏览器 1440/390（真实 5173/18080，`student_a`，Edge headless） | **16 项通过**（22:57 最新）：天气 200（多云 13℃、degraded=false）、动态问候、4 胶囊、3 类快捷回复、周报跳转、无横向溢出、面板在视口内；pageerror 0，console 仅登录引导 401 | [docs/evidence/xiaoxi-welcome-20261229](evidence/xiaoxi-welcome-20261229/README.md)、`result.json`、8 张截图 |
| 降级态浏览器（仅拦截天气响应，390×844） | **6 项通过**（22:59 最新）：问候/天气回复兜底文案；计算样式主色 `#0E5C4F`、页面底 `#F6F7F7`、胶囊文字 `rgb(14,92,79)` | `style-degraded.json`、`xiaoxi-degraded-390.png` |

说明：首条问候按“当前时段 + 实时/降级天气”拼装；快捷提问为“今天练什么？”“今天天气适合户外跑吗？”“我今天有点累”“看看本周周报”。本轮只改前端（`XiaoXiAssistant.vue`、`utils/assistant.ts` 与测试），未改后端接口/迁移，天气仍复用 `/api/v1/ext/assistant/weather`。并行会话在 22:47～22:57 于同一组件接入主动问候、拖拽定位与对话问答，并增加挂载预取/30 秒缓存；旧“打开前不调用天气”用例已改为“挂载时预取、30 秒内复用”，欢迎区与快捷提问保留。工作区并行改动未冻结，未做真实读屏/深色主题人工目视，未提交/推送。

### 2026-12-29 23:05 XX-05 小析对话问答（Web 端 + 后端助手接口）

| 检查项 | 实际结果 | 证据 |
| --- | --- | --- |
| 后端定向 `ExtAssistantIntegrationTest` | **8/8 通过**，0 失败/错误/跳过；覆盖 401/CSRF、校验、红旗不调用模型、规则回退、模型上下文、PII 脱敏、历史截断、非法输出与限流 | `.runtime/assistant-chat-test.log` |
| 后端全量 `.\mvnw.cmd -q test` | **32 类 / 249 项，0 失败/0 错误/0 跳过，exit 0**（独自隔离库 `health_check_test`，V27；Surefire 汇总） | `.runtime/assistant-chat-backend-full.log`、`backend/target/surefire-reports/*.txt` |
| 前端类型检查 `vue-tsc --noEmit` | exit 0 | `.runtime/assistant-chat-typecheck-final.log` |
| 前端全量 `vitest run --maxWorkers=2` | **60 文件 / 430 项全部通过**，exit 0（约 64.9s） | `.runtime/assistant-chat-vitest-final.log` |
| 前端生产构建 `vite build` | exit 0（约 12.35s） | `.runtime/assistant-chat-build-final.log` |
| 对话问答定向 | `XiaoXiAssistant.test.ts` **19/19**、`assistantApi.test.ts` **1/1**，合计 2 文件 / 20 项通过 | `.runtime/assistant-chat-targeted-tests.log` |

说明：
- 新增接口 `POST /api/v1/ext/assistant/chat`：已登录用户（Session + CSRF）；仅按当前用户 ID 汇总本人已发布成绩短板、今日待打卡课次、近 3 天饮食与最近天气；最多提交 10 轮历史，只向模型发送最近 8 轮；每用户每分钟 10 次；红旗词直接返回固定安全引导且不调用模型；模型复用 `ExtLlmRouterService`，失败/非法输出回退本地规则模板；所有响应带“AI生成 · 仅供参考，不构成医疗或心理诊断”。
- 前端“小析”面板新增对话区：快捷推荐问题、加载/失败重试、清空会话、用户/助手气泡、逐条 AI 声明与来源标签；Web 端聊天与并行问候/拖拽、PNG 头像测试合并后 `XiaoXiAssistant.test.ts` 为 19 项。
- 未运行：真实浏览器聊天端到端、真实模型/高德、桌面端 Tauri；模型与高德在测试中使用本地 mock，不把 mock/合成结果当成真实模型或真实高德验收。未执行 Git commit/push。

### 2026-12-29 晚间 APP-01 一期后端（V26）集成测试与全量回归

对象：`backend/src/main/java/com/healthcheck/app/**`、`V26__app_refresh_tokens.sql`、`SecurityConfig`（新增 `/api/v1/app/**` 独立链）、`UserAdminService`/`UserMapper`（停用撤销与凭据版本）、`SessionLogMapper`（上传打卡更新修复）、`GrowthLogService`/`LogDtos`（打卡记录只读）、`HealthCheckApplication`（MapperScan）。环境：Windows 11；JDK 17.0.17；MySQL 3307 独立测试库 `health_check_test`（`health_app`，`.env` 的 `TEST_DB_URL`）；Spring Boot 3.3.5；未触碰开发库 `health_check`。

| 检查 | 实际命令 | 实际结果 |
| --- | --- | --- |
| 定向集成测试 | `cd backend` 后 `.\mvnw.cmd -B "-Dtest=AppIntegrationTest,AppGrowthDisabledTest" "-DargLine=-Djdk.attach.allowAttachSelf=true" test` | 退出码 0；**11 项通过**（`AppIntegrationTest` 10、`AppGrowthDisabledTest` 1）；Flyway `clean()+migrate()` 成功（当时 V26，最终工作区为 V27） |
| 后端全量 | `.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test`（23:27～23:29） | 退出码 0；`BUILD SUCCESS`；**32 个测试类 / 249 项**，0 失败 / 0 错误 / 0 跳过；总耗时 2:18；Flyway 在 `health_check_test` 应用 27 个迁移至 V27（含 V26 `app_refresh_tokens`） |
| 打包 | `.\mvnw.cmd -B -DskipTests package` | 主 target 直接执行退出码 1：运行中的 18080 演示后端占用 `target/health-check-backend-1.0.0.jar`，`spring-boot:repackage` 无法重命名（环境锁，非构建失败）；以相同 `pom.xml`+`src` 在隔离副本执行 `package` → **退出码 0，BUILD SUCCESS**，可执行 jar 34,987,487 字节（日志 `_work/backend-package-final.log`） |
| 迁移 clean+migrate | 由上述测试 `@BeforeAll flyway.clean(); flyway.migrate();` 触发 | 日志 `Successfully applied 27 migrations to schema health_check_test, now at version v27`；V26 建表成功，重复 clean+migrate 无错 |
| 应用冒烟（隔离） | 隔离库 `health_check_app01` + 临时后端 18085（同源码打包 jar）+ `mobile` H5（18085）Edge headless 390×844 | 登录页/登录/首页/计划/打卡提交/记录/退出 7 步 `ok:true`；`POST /sessions/1/log` 200，`session_logs` 落库 DONE/20 分钟/RPE 5；无失败请求/pageerror；验证后停止 18085/5180 并 `DROP DATABASE health_check_app01` |

**验收矩阵与用例对应（`AppIntegrationTest` / `AppGrowthDisabledTest`）**

| 验收点 | 覆盖用例 | 结果 |
| --- | --- | --- |
| 学生可登录；TEACHER/ADMIN 拒绝；错误统一；参数校验；无 Token/伪造 Token 401 | `a1_loginAndRoleBoundary`（含 `STUDENT_ONLY`、`INVALID_CREDENTIALS` 统一文案、`UNAUTHORIZED`/`ACCESS_TOKEN_INVALID`、Refresh Token 仅存哈希 64 位且不等于明文） | 通过 |
| 登录失败限流 5 次后 429 | `a2_loginRateLimit` | 通过 |
| 未授权 `CONSENT_REQUIRED`；小程序授予 TRAINING 与 PC 共享授权；无计划 204/空记录 | `a3_consentGateAndGrant` | 通过 |
| 计划/日历；小程序打卡后 PC 立即看到同一记录与决策；记录接口返回决策文案/中文标签 | `a4_planCalendarAndLogConsistency` | 通过 |
| 幂等回放；`VERSION_CONFLICT`；更新打卡（版本递增）；422 字段校验；SKIPPED 不采集；越权 403/404 | `a5_idempotencyConflictValidationAndOwnership` | 通过 |
| 不适 → `PAUSE_DISCOMFORT`、计划暂停、再次打卡 409 `PLAN_PAUSED`、记录 3 条 | `a6_discomfortPausesPlan` | 通过 |
| Access 过期 401、Refresh 轮换、旧 Refresh 重放、退出撤销、篡改签名 | `a7_tokenLifecycle`（使用测试用可变 `Clock` 推进 31 分钟） | 通过 |
| 管理员重置→旧 Token 失效→临时密码登录→`PASSWORD_CHANGE_REQUIRED` 门禁→改密校验/成功→旧 Token 失效→新密码恢复；DB `must_change_password=0`、`credential_version` 递增；审计/DB 无临时密码明文、重复重置生成新临时密码 | `a8_adminResetAndForcedPasswordChange` | 通过 |
| 停用后 Access 401 `ACCOUNT_DISABLED`、Refresh 401 `REFRESH_TOKEN_REVOKED`；重新启用后旧 Token 仍 401 `SESSION_REVOKED`、需重新登录 | `a9_disabledAccountRevokesAccess` | 通过 |
| PC Session+CSRF 不回归；PC 写请求缺 CSRF 403；PC Session 访问 `/app/**` 401；App Bearer 访问 `/api/v1/me`、`/api/v1/admin/users`、`/api/v1/growth/teacher/templates` 均 403；App 链不受 CSRF 影响 | `a10_pcChainUnaffectedAndChainsIsolated` | 通过 |
| `GROWTH_ENABLED=false`：登录/`/me` 可用、status `enabled=false`、consents/plans/calendar/logs/打卡均 403 `GROWTH_DISABLED` | `AppGrowthDisabledTest#growthDisabledKeepsAuthAndBlocksTraining` | 通过 |

**边界与说明**

- 测试仅使用独立 `health_check_test`（`@ActiveProfiles("test")` + `.env` 的 `TEST_DB_URL`），不指向开发库；测试创建的临时账号 `app_temp_reset`/`app_temp_disabled`/`app_rl_user` 在 `@AfterAll` 删除，未修改演示账号。
- 并行会话共用 `health_check_test` 时曾出现 Flyway 版本插入冲突/迁移争用（非产品缺陷），本记录以本会话稳定窗口 23:27～23:29 实跑为准；最终 V27 为并行会话新增，本任务只新增 V26。
- 后端全量中 `SessionLogMapper.update` 修复同时覆盖 PC 端更新打卡记录的既有路径（`GrowthIntegrationTest` 回归通过）。
- 移动端 typecheck/H5/mp-weixin 构建、真实后端 H5 冒烟证据见 `progress.md` 22:15～22:17 节、`docs/evidence/app-01-mobile-20261229/` 与 `mobile/README.md` §10；本会话另在隔离库/端口复核同一流程，详见证据 README §5。
- 未执行项：真实微信开发者工具/真机/HTTPS 合法域名；真实后端浏览器逐项触发强制改密、未授权/撤回、`GROWTH_DISABLED`、401 并发刷新、409/422/弱网（由集成测试 + mock 契约自检覆盖）；完整前端全量与性能基准未在本任务窗口重跑。未执行 git commit/push（并行会话已提交 `baf2552`，包含本任务改动）。

### 2026-12-29 UI-ASSIST-DOCK-01 小析对话常驻底部 · 浏览器布局验收

| 检查项 | 方式 | 结果 |
| --- | --- | --- |
| 组件定向 | `cd frontend && npx vitest run src/components/__tests__/XiaoXiAssistant.test.ts --maxWorkers=1` | exit 0；**26 项通过**（含单滚动区 + 底部固定输入区用例） |
| 前端类型检查 | `cd frontend && npx vue-tsc --noEmit`（被测源码 23:52:36 版本） | exit 0 |
| 前端全量 | `cd frontend && npx vitest run --maxWorkers=2`（23:54:53 起，257.70s） | exit 0；**60 文件 / 445 项全部通过** |
| 前端构建 | `cd frontend && npx vite build --outDir ../.runtime/xiaoxi-chat-dock/build --emptyOutDir` | exit 0；16.64s 构建成功 |
| 浏览器布局实测 | `node .runtime/xiaoxi-chat-dock/check.mjs`（Edge headless，真实登录 `student_a`，1440×900 与 390×844；仅 `/api/v1/ext/assistant/chat` 用 route 夹具） | **32/32 通过**，0 失败；证据 `docs/evidence/xiaoxi-chat-dock-20261229/`（`result.json`、8 张截图、README） |

**验收要点对应**：底部输入区为 `.xiaoxi-panel > .xiaoxi-chat--docked` 直接子元素、`overflow: visible`、不含消息/空态；唯一滚动区 `.xiaoxi-panel__body` `overflow-y: auto` 且 `scrollHeight > clientHeight`；滚动到中段/底部及回看历史 160px 后输入区与输入框坐标位移 0px；4 个快捷问题 2×2 全部落在输入区内；发送后消息进入 `.xiaoxi-chat__stream`，`body.scrollTop` 增大且最后一条气泡底边 ≤ 输入区顶边；面板与页面无横向溢出；无 pageerror/未预期 console error。**边界**：200% 缩放/读屏/深色人工目视未做；18080 运行 JAR 早于 `/chat`，未走真实模型链路。

### 2026-12-29 小析助手浮层抽屉 + 单滚动容器 + 快捷问题与主内容不挤压

对象：`frontend/src/layouts/AppLayout.vue`、`frontend/src/components/XiaoXiAssistant.vue`、`frontend/src/views/student/StudentGrowthReviews.vue`、`frontend/src/components/__tests__/XiaoXiAssistant.test.ts`、`tests/e2e/xiaoxi_overlay_verify.mjs`。环境：Windows 11；Vite 5173（真实运行）+ 后端 18080；Edge headless（Playwright Core）；登录 `student_a`；仅 `/api/v1/ext/assistant/chat` 使用浏览器 route 夹具（运行中 18080 为较早构建，`/chat` 404），其余接口真实。

| 检查 | 实际命令 / 方式 | 实际结果 |
| --- | --- | --- |
| 组件/工具定向 | `node node_modules/vitest/vitest.mjs run src/components/__tests__/XiaoXiAssistant.test.ts src/components/__tests__/XiaoXiMascot.test.ts src/utils/__tests__/assistant.test.ts` | exit 0；**3 文件 / 49 项通过**（XiaoXiAssistant 26、XiaoXiMascot 7、assistant 16） |
| 类型检查 | `node node_modules/vue-tsc/bin/vue-tsc.js --noEmit` | exit 0 |
| 生产构建 | `node node_modules/vite/bin/vite.js build --outDir ../.runtime/xiaoxi-overlay-build --emptyOutDir` | exit 0；Vite 6.4.6，10.83s |
| 浏览器布局验收（4 视口） | `node tests/e2e/xiaoxi_overlay_verify.mjs` | exit 0；1920×1080 / 1440×900 / 1280×720 / 390×844 全部通过；无 pageerror、无横向溢出 |

**关键断言（`docs/evidence/xiaoxi-overlay-20261229/result.json`）**

| 断言 | 1920×1080 | 1440×900 | 1280×720 | 390×844 |
| --- | --- | --- | --- | --- |
| `.main` 宽（关→开）/ `padding-right` | 1664→1664 / 0px | 1184→1184 / 0px | 1024→1024 / 0px | 390→390 / 0px |
| 事实卡片列数（关→开）/ 宽度一致 | 5→5 / 一致 | 5→5 / 一致 | 4→4 / 一致 | 1→1 / 一致 |
| 表格 rect（关→开） | 不变 | 不变 | 不变 | 不变 |
| 面板 rect | 400×1024 @(1520,56) | 400×844 @(1040,56) | 400×664 @(880,56) | 358.8×788 @(31.2,56) |
| 面板高度 / 视口 | 1080−56 | 900−56 | 720−56 | 844−56 |
| 面板内可滚动元素 | 仅 `.xiaoxi-panel__body` | 仅 `.xiaoxi-panel__body` | 仅 `.xiaoxi-panel__body` | 仅 `.xiaoxi-panel__body` |
| 隐藏裁剪元素 | 0 | 0 | 0 | 0 |
| 天气卡片 `scrollH/clientH` | 200/200 | 200/200 | 200/200 | 180/180 |
| 快捷问题 | 2×2、无截断、无横向滚动 | 同左 | 同左 | 同左 |
| 输入表单底边 / 面板底边 | 1014.5 / 1080 | 834.5 / 900 | 654.5 / 720 | 761.4 / 844 |
| 聊天后消息数 / 单滚动 / 自动滚到底 | 2 / body / 是 | 2 / body / 是 | 2 / body / 是 | 2 / body / 是 |
| FAB 宽度 / `::after` “小析” opacity | 56px / 0→1 | 56px / 0→1 | 56px / 0→1 | 56px / 0→1 |

**边界**：仅无头 Edge 与 4 视口；未做 Firefox/Safari、真机、触屏拖动；当前环境无法读取截图做 AI 视觉像素检查；未改后端接口/AI 逻辑，聊天布局在 18080 旧构建下使用 route 夹具验证；并行会话的输入区缩放条、2×2 快捷问题、30 秒自动收起已合并保留；未执行 git commit/push。

### 2026-12-30 小析助手归边、功能卡片与对话区复验

- 在 frontend 依次执行 `npm exec -- vitest run src/components/__tests__/XiaoXiAssistant.test.ts src/components/__tests__/XiaoXiMascot.test.ts src/utils/__tests__/assistant.test.ts src/utils/__tests__/assistantPosition.test.ts`、`npm run typecheck`、`npm run build`，退出码均为 0。4 文件 61 项通过、0 失败，耗时 7.47 s，构建 13.21 s。仅统计助手相关测试。
- 无头 Edge 使用新建隔离库 `health_check_xiaoxi_edge_1230`、虚构 student_a 和独立端口 5178、18171。测试结束后已停止临时服务并删除该库。外部模型和高德未启用。真实登录后请求 `POST /api/v1/ext/assistant/chat` 返回 200、来源 RULE。仅错误场景拦截一次 404，点击重试后真实接口返回 200。旧 18080 服务保留原状，未复验其问答接口。
- 使用真实时钟，拖动松手约 30.25 秒观察到[右侧箭头](evidence/xiaoxi-edge-20261230/arrow.png)，高度位置保持 y=404，尺寸 30×56 px，透明度 0.7。缩窄窗口后仍靠右，Enter 打开，回复后空闲约 30 秒再次归边，点击后两条消息仍在。
- 1440×900 下检查[六个快捷入口](evidence/xiaoxi-edge-20261230/functions.png)与[对话](evidence/xiaoxi-edge-20261230/chat.png)，空态 232 px、问答 360 px、模拟报错 264 px。375×812 [报错态](evidence/xiaoxi-edge-20261230/mobile.png)为 281 px。320×568、375×667、812×375、1366×720 叠加 12 行草稿，修复前 320 宽报错态溢出 83 px，横屏回复态溢出 84 px。修复后上述四种尺寸的报错、回复两种状态下对话容器垂直溢出均为 0，卡片无重叠，发送按钮可见。见[窄屏长草稿](evidence/xiaoxi-edge-20261230/long-320.png)和[横屏](evidence/xiaoxi-edge-20261230/short.png)。转回 390×844 后快捷问题恢复。未验证真机软键盘、Safari 或 Firefox。

### 2026-12-30 小析侧边箭头拖动回归

- 新增的两项拖动用例在修复前均失败。修复后运行上一节相同的四文件 Vitest 命令，最终 64 项通过、0 失败，耗时 6.47 s，其中 XiaoXiAssistant 34 项。类型检查和构建均退出 0，构建耗时 12.31 s。
- 无头 Edge 临时组件页使用虚构天气与概览、浏览器时钟快进归边，不连接后端。1440×900 鼠标拖动箭头从 y=422 到 542，390×844 模拟触控从 y=394 到 224。两次均带横向偏移，箭头仍贴右侧，页面滚动量为 0，松手没有打开面板。模拟触控曾出现拖完快速轻点未生成 click，补充轻触处理后复测通过。松手约 65 ms 后重新点击或轻触可展开，关闭再归边和刷新后均保留高度。未验证物理触屏设备。

### 2026-12-30 01:20 小析对话面板输入即丝滑弹开
- 单测：`XiaoXiAssistant.test.ts` 44/44 通过（新增输入文字自动展开 560px、占位气泡、清空回落 232px 用例）。
- 类型检查 `vue-tsc --noEmit` exit 0；构建 `vite build --outDir .tmp-build/xiaoxi-input-expand --emptyOutDir` exit 0。
- 浏览器：`tests/e2e/xiaoxi_chat_input_expand_verify.mjs`（1440×900）全部 checks=true：初次 232px 无溢出、输入后 232→560px 平滑（15 个中间高度帧）、输入中占位显示且消息数 0、清空后 560→232px 平滑（15 个中间高度帧）、无 pageerror。证据见 `docs/evidence/xiaoxi-chat-input-expand-20261230/`。

### 2026-12-30 APP-01 一期移动端角色功能页截图（学生）

| 检查 | 方式 | 结果 |
| --- | --- | --- |
| 学生角色功能页截图 | `node tests/e2e/app01_role_gallery.mjs`（H5 18080，5180 静态，Edge 390×844，student_a；另 1440 登录） | exit 0；10 张（登录/首页/训练授权/计划/打卡/结果/记录/我的/修改密码/1440 登录）；真实 `/api/v1/app/**` 13 次均 200；无 pageerror、无横向溢出；仅 favicon 404 |
| 强制改密页截图 | 临时 `users.must_change_password=1`（student_a）→ `node tests/e2e/app01_role_gallery_forced.mjs` → 恢复 0 | exit 0；重定向 `#/pages/password/index?forced=1`，标题“修改初始密码”，无 pageerror、无横向溢出；`credential_version` 仍 0 |
| 数据清理 | SQL 核对 | `session_logs=0`、`app_refresh_tokens=0`、`APP_%` 审计=0；`growth_plans=1`、`plan_sessions=2` 未变；`must_change_password=0` |
| 角色覆盖 | `docs/evidence/app-01-mobile-gallery-20261230/00-role-coverage.png` | 仅学生有 uni-app 端（8 页）；教师/管理员/普通用户/院系教务无小程序端（PC Web；普通用户属 APP-01 二期未实现） |

证据：`docs/evidence/app-01-mobile-gallery-20261230/`（README、11 张截图、`00-overview-student-390.png`、`00-role-coverage.png`、result JSON）；脚本 `tests/e2e/app01_role_gallery.mjs`、`app01_role_gallery_forced.mjs`。边界：仅 H5 + Edge 无头；未做微信开发者工具/真机；未改业务代码/接口/数据库结构；未提交/推送。

### 2026-12-30 01:42 小析对话问答三级形变（默认 148 / 输入 220 / 发送 560）
- 单测：`npx vitest run src/components/__tests__/XiaoXiAssistant.test.ts --maxWorkers=1` → 49/49 通过；`npx vue-tsc --noEmit` exit 0；`npx vite build --outDir .tmp-build/xiaoxi-input-expand --emptyOutDir` exit 0。
- 浏览器：`node tests/e2e/xiaoxi_chat_input_expand_verify.mjs`（Playwright Core + Edge headless，1440×900 + 390×844，默认/卡通肤质、浅/深主题、reduced-motion）→ exit 0，41 项 checks 全部 true，21 张截图，无 pageerror。验证：默认 148px 紧凑且仅输入框、4 个示例问题在 dock 上方；聚焦空输入不变；输入草稿平滑抬升 220px（≥4 个中间高度帧、0.28s transition）且仅一行小占位、无 stream/无大占位、示例条保留、不写高度记忆；发送后才 560px 并隐藏示例条（移动端 547px）；清空会话动画回落 148px 且示例条恢复；拖拽 132px/双击 148px、长对话滚动、错误态、软键盘约束均通过。证据 `docs/evidence/xiaoxi-chat-input-expand-20261230/`（`result.json`、21 张 png、README）。边界：E2E 对并行新增的 `/ext/assistant/status` 及 chat 使用 route 夹具（18080 旧进程未重启）；未真机；未提交/推送。

### 2026-12-30 小析对话：维度画像与单项目情景模拟（PROFILE 授权，不写回）

| 检查 | 命令/方式 | 结果 |
| --- | --- | --- |
| 后端定向 | `backend`：`.\mvnw.cmd -B "-Dtest=ExtAssistantIntegrationTest" test` | **9 项通过**（0 失败/0 错误，`BUILD SUCCESS`；01:39 最新复跑；含并行会话的新增助手总开关代码） |
| 前端定向 | `frontend`：`node node_modules/vitest/vitest.mjs run src/components/__tests__/XiaoXiAssistant.test.ts --maxWorkers=2` | **49 项通过**（01:42） |
| 前端类型检查 | `node node_modules/vue-tsc/bin/vue-tsc.js --noEmit` | 退出码 0（01:42） |
| 画像能力 | `chatProfileAndScenarioSimulation` 夹具 9101 | 回答含五维、已测原始值/得分、优势/关注项、未测维度、`不写回成绩`；`usedFacts` 含 `PROFILE`；把授权说明原句当请求时仍返回真实画像并补充单项模拟说明 |
| 情景模拟 | 同上 | `50 米跑 7.99 秒`：单项 70.0→90.0，总分 70.0→78.0（+8.0）；测试库 `tests.total`、`results.value`、结果行数断言不变；`usedFacts` 含 `SIMULATION` |
| 拒绝/降级 | 同上 | 多项目请求提示一次只模拟一个项目；立定跳远“2 米”提示按厘米、不做单位自动换算；撤回 PROFILE 后仅返回授权提示且不返回 50 米跑/9.1 秒；`usedFacts` 不含 `PROFILE` |
| 模型边界 | 同上 | “怎么提高 50 米跑？”走模型；模型请求含 `dimensions`/`strengths`/`focusNote` 与项目名，不含学生姓名/账号；画像/模拟本身不调用模型 |
| 观察（非本轮范围） | `ExtAssistantAdminIntegrationTest` | 并行会话进行中的管理端助手测试有 2 项 `moodTag` 422 失败，本轮未改该实现/测试，不计入本轮结论 |

证据：`docs/evidence/xiaoxi-profile-sim-20261230/`（README、`backend-targeted-test.log`、`frontend-targeted-test.log`、`frontend-typecheck.log`）。文档：`docs/api.md` §19.2/§19.3。边界：后端 18080 仍是 00:57 旧 JAR，未重启；需用当前源码重建/重启后才能从页面体验；未做真实浏览器端到端；未跑完整后端全量；未提交/推送。

### 2026-12-30 01:05～01:43 小析 UI 风格切换（默认 / 卡通，UI-ASSIST-SKIN-01）

| 检查 | 命令/方式 | 实际结果 |
| --- | --- | --- |
| 定向单测 | `frontend`：`node node_modules/vitest/vitest.mjs run src/utils/__tests__/assistant.test.ts src/components/__tests__/XiaoXiMascot.test.ts src/components/__tests__/XiaoXiAssistant.test.ts --maxWorkers=1` | **3 文件 / 78 项通过**（`XiaoXiAssistant` 49 + `XiaoXiMascot` 10 + `assistant` 19），0 失败（01:41） |
| 前端全量 | `node node_modules/vitest/vitest.mjs run --maxWorkers=2` | **66 文件 / 523 项通过**，0 失败（01:41） |
| 类型检查 | `node node_modules/vue-tsc/bin/vue-tsc.js --noEmit` | 退出码 0（01:41） |
| 生产构建 | `node node_modules/vite/bin/vite.js build --outDir ../.runtime/xiaoxi-skin-build-20261230 --emptyOutDir` | 退出码 0，**2470 modules**，16.73 s（01:41，未覆盖 `dist`） |
| 浏览器验收 | `node tests/e2e/xiaoxi_skin_toggle_verify.mjs`（Playwright Core + Edge headless，1440×900/390×844，真实登录 `student_a`） | **70/70 checks**，12 张截图，pageerror 0、非预期 4xx/5xx 0、横向溢出 0 |

- 覆盖：默认档首屏/问候/面板标题与对话头像无 `img` 且为 SVG；无 PNG 预加载；默认档无吉祥物浮动/弹跳；面板按钮顺序 皮肤→刷新→关闭；切换后全部为 PNG、`localStorage['xiaoxi.ui.skin.v1']` 写 `cartoon`、面板不关闭、对话与草稿保留；刷新后保持卡通；切回默认写 `default`；默认档头像容器 8px 圆角与弱边框、气泡/快捷问题/问候气泡形态；Enter/Space 触发；两档浅/深主题、两视口无横向溢出。
- 证据：`docs/evidence/xiaoxi-skin-20261230/README.md`、`skin-verify-results.json`、12 张 PNG；脚本 `tests/e2e/xiaoxi_skin_toggle_verify.mjs`。需求文档 §9 已标为已实现。
- 边界：E2E 仅对当时 18080 未包含的 `GET /api/v1/ext/assistant/status` 使用路由夹具，登录/聊天/天气/概览等真实接口走 5173/18080；未验证 Firefox/Safari、真机触屏、真实读屏、200% 缩放、高对比度/灰度人工项；未修改后端/Flyway/接口/桌面端/移动端；本轮文档回填未 commit/push。

### 2026-12-30 12:06 小析功能区整合去重验证
- 单测：`XiaoXiAssistant.test.ts` 49/49 通过（含顶部快捷提问/快捷入口去除、就近入口存在且不重复、饮食指标卡与通知按钮跳转等用例）；`vue-tsc --noEmit` exit 0；`vite build --outDir .tmp-build/xiaoxi-panel-consolidate --emptyOutDir` exit 0。
- 浏览器：`node tests/e2e/xiaoxi_chat_input_expand_verify.mjs`（Edge headless，1440×900 + 390×844，默认/卡通、浅/深色、reduced-motion）→ exit 0，**44 项 checks 全部 true**，21 张截图，pageerror=0。新增验证：面板无 `.xiaoxi-quick__item` / `.xiaoxi-links` / `.xiaoxi-reply`，无「快捷入口」「快捷提问」文案；就近入口含 附近运动场所/授权设置/今日计划/查看周报/饮食参考指标卡/通知·未读；唯一提问入口示例问题 4 项；原有对话三级形变（148/220/560）、拖拽、错误态、软键盘适配全部通过。证据 `docs/evidence/xiaoxi-chat-input-expand-20261230/`（README 已追加整合说明，result.json 与 01-default-compact-1440.png 已刷新）。
- 环境：为验收以正确引号参数启动 `backend/target/health-check-backend-1.0.0.jar` 恢复 18080；E2E 仅对 `/ext/assistant/status` 与 `/ext/assistant/chat` 使用 route 夹具，其余接口真实。未做真机；未提交/推送。

### 2026-12-30 小析互动与提醒

- Web 助手定向 4 文件 91 项通过。随后 `npm test -- --run` 全量退出 0，66 文件 530 项通过，0 失败，42.11 秒。网页和桌面端分别执行 `npm run typecheck` 与 `npm run build`，均退出 0，Vite 构建分别为 13.02 秒与 1.34 秒。
- `node tests/e2e/xiaoxi_companion_verify.mjs` 退出 0。Edge 无头浏览器串行覆盖 1440×900、390×844、320×568 的透明入口、互动按钮、课前提醒、恢复提醒、键盘与模拟长按，以及桌面预览正常、免打扰、未授权、天气降级 4 个场景。使用虚构数据、虚拟时钟、模拟通知，未连接真实高德或数据库。
- `desktop` 执行 `npm run tauri -- build --no-bundle` 退出 1，缺少 Cargo。原生窗口、托盘、系统通知及手机真机未验收。见[截图与复测步骤](小析互动与提醒_验收交接.md)。

### 2026-12-30 PC Web 五类角色功能页截图验收

| 检查 | 方式 | 结果 |
| --- | --- | --- |
| PC 角色页截图 | `node tests/e2e/role_pages_pc_gallery.mjs`（真实 5173 + 18080，Edge 1440×900；student_a/teacher1/admin + 临时 gallery_general/gallery_academic） | exit 0；**24 页**（学生 3、教师 7、管理员 8、普通用户 3、院系教务 3）；全部 loading=false、skeleton=0、overflow=false、pageerror=0、登录后 API 无失败 |
| 临时账号 | `create_temp_users.py`（`POST /api/v1/auth/register`，role=GENERAL_USER/ACADEMIC_AFFAIRS）→ 截图 → SQL 删除用户及关联行 | 创建 id 27/28（201）；清理后 `users WHERE login LIKE 'gallery_%'` = 0；对应 audit/notifications/preferences/app_refresh_tokens 行已删 |
| 角色覆盖 | `docs/evidence/role-pages-pc-20261230/00-role-hero-overview.png` 与 README | PC Web 五类角色均有功能页；uni-app 仅学生（8 页）。教师周报/处方复核为空态；班级成长汇总 <5 人隐私隐藏 |
| 证据 | `docs/evidence/role-pages-pc-20261230/` | README、gallery-result.json、24 张原图、6 张拼图（hero + 5 角色页条） |

边界：仅 Edge headless 1440×900 浅色主题；未做人工逐像素目视；未重跑完整前后端测试；真实操作产生的 LOGIN/查看审计保留；未改业务代码/接口/数据库结构；未提交/推送。

### 2026-12-30 12:15～12:25 小析助手管理员启停与模型接入（P0）实机验收与全量回归（lead）

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 接口：admin 读配置 / student 读状态 / 学生越权读管理配置 | 200（enabled=true、aiEnabled=true、GLOBAL、智谱 GLM · glm-5.3-flash、providers=2，无密钥字段）/ 200 / **403 FORBIDDEN** | `docs/evidence/xiaoxi-assistant-admin-20261230/README.md` §1 |
| 接口：停用 → 学生状态与对话 | PUT 停用 200；student status 200 `enabled=false`（`小析助手已被管理员停用`）；chat **403 `ASSISTANT_DISABLED`**；PUT 恢复 200 → status `enabled=true` | 同上；脚本 `lead-admin-assistant-live.mjs` |
| 真实浏览器：管理端页签 + 学生入口联动 | **19/19 checks PASS**：`/admin/ext/model-console?tab=assistant` 渲染总开关/生效模型/默认或指定渠道；1440/390 无横向溢出；启用态 `.xiaoxi-fab` 可见 → 停用后 0 → 恢复后可见；无 pageerror/console error（仅登录页未登录 `/me` 401 预期） | `docs/evidence/xiaoxi-assistant-admin-20261230/`（5 张截图、results.json、`lead-admin-browser-check.cjs`） |
| 后端全量 | **255 项全部通过**（0 失败/0 错误/0 跳过，BUILD SUCCESS，01:53 min）；`ExtAssistantAdminIntegrationTest` 5/5、`ExtAssistantIntegrationTest` 9/9 | `.runtime/lead-backend-full-20261230.log` |
| 前端全量 / typecheck / build | **66 文件 / 530 项通过**；typecheck 退出 0；build 退出 0（18.61s） | `.runtime/lead-fe-fulltest-20261230.log`、`lead-fe-typecheck-20261230.log`、`lead-fe-build-20261230.log` |
| 桌面端 typecheck / build | 均退出 0（Vite 1.79s） | `.runtime/lead-desktop-typecheck-20261230.log`、`lead-desktop-build-20261230.log` |
| 互动/提醒 E2E | `node tests/e2e/xiaoxi_companion_verify.mjs` 退出 0；Web 3 场景 + 桌面 4 场景 PASS | `.runtime/lead-companion-e2e-20261230.log` |

- 开发库副作用：`V2_ASSISTANT_ENABLED` 行由本轮写入并保留 `enabled=1`（等价默认启用）；保留 6 条 `ASSISTANT_CONFIG_UPDATE` 审计（2800/2801、2804/2805、2808/2809）与登录审计；未遗留 ASSISTANT BIZ 路由、未改全局默认模型。
- 边界：`SPECIFIC` 指定渠道实机保存未走（由集成测试覆盖）；未验证 10 秒缓存时序、真实模型/高德、其他浏览器/真机/读屏人工项；未提交/推送。详见 `progress.md` 末节。

### 2026-12-30 12:28～12:29 全站功能页完善批次复核与 P-01 认证页可访问性补全（lead）

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 批次复核 | G-01～G-05、S-01～S-04、T-01/T-02/T-04、A-01～A-04、R-01 代码与测试痕迹核对通过；T-03 仅批次路由参数、无额外筛选/页签（URL 同步不适用）；A-02 日期顺序项因 AdminAudit 无起止日期字段不适用；A-01/A-03/R-01/T-02 无独立组件单测，由浏览器巡检/公共 composable 测试覆盖 | 见 progress.md 本节；docs/evidence/ui-check-20261230/ |
| P-01 定向测试 | PublicAuthPages.test.ts **9/9**（新增 3 项）、LoginView.test.ts **13/13**；2 文件 **22/22** | .runtime/lead-p01-targeted.log |
| P-01 前端全量 / typecheck / build | **66 文件 / 534 项通过**；typecheck 退出 0；build 退出 0（11.01s） | .runtime/lead-p01-fulltest.log、lead-p01-typecheck.log、lead-p01-build.log |
| P-01 真实浏览器 | Edge headless 1440/390，真实 5173+18080 公开页（仅本地校验）：**15/15 checks PASS**；注册规则清单+aria-live+aria-describedby、空提交字段错误就近显示并聚焦、登录/忘记密码错误关联+焦点复位、390 无溢出、无 pageerror/console error | docs/evidence/auth-a11y-20261230/（README、results.json、5 张截图、脚本） |

- 改动：AccountOpenView.vue、ForgotPasswordView.vue、LoginView.vue 及 2 个测试文件；未改后端/接口/迁移/视觉结构；未提交/推送。
- 边界：未做真实读屏、200% 缩放、高对比度、axe、Firefox/Safari、真机；未走真实 422 字段映射的浏览器路径；批次其余项按复核结论保留（不将无独立单测项写成组件级已测）。

### 2026-12-30 13:00 全系统 UI 统一验证（lead）

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 前端 typecheck | `npx vue-tsc --noEmit` 退出 0 | 本轮命令输出 |
| 前端全量单测 | **66 文件 / 535 项通过**（登录/注册/忘记密码/错误页 3 文件 26 项通过） | 本轮 `npm test -- --maxWorkers=1` 输出 |
| 前端构建 | `npx vite build --outDir .tmp-build/ui-unify --emptyOutDir` 退出 0（22.34s） | `.tmp-build/ui-unify/` |
| 公开认证页真实浏览器 | `/login`、`/register`、`/forgot-password`：1440×900 浅色、1440×900 深色、390×844 浅色共 9 张；`AuthShell` 可见、`scrollWidth === innerWidth` 无横向溢出 | `docs/evidence/ui-unify-20261230/`、`tests/e2e/ui_unify_verify.mjs` |
| 角色首页真实浏览器 | 管理员会话 + `/api/v1/me` 角色夹具：`/general`、`/academic-affairs` 在 1440×900 与 390×844 显示统一 `PageHeader` 标题与等高卡片，无横向溢出 | `docs/evidence/ui-unify-20261230/light-*-role-*.png`、`result.json` |

- 改动：新增 `AuthShell.vue`、`RoleHomeLayout.vue`；修改 `LoginView.vue`、`AccountOpenView.vue`、`ForgotPasswordView.vue`、`GeneralHome.vue`、`AcademicAffairsHome.vue`、`StudentHome.vue`、`TeacherBatch.vue`、`AdminGrowthCanteen.vue`；未改后端/接口/迁移/桌面端；未提交/推送。
- 边界：角色首页截图仅对 `/api/v1/me` 使用角色夹具，未新建/清理真实普通用户或院系教务账号；未做真实读屏、跨浏览器与真机人工回归。旧脚本 `_public_auth_pages_verify.mjs` 仍按早期「注册未开放」口径断言，未纳入本轮回归。

### 2026-12-30 学生首页“成绩总览”两列布局修复验收

| 检查 | 命令 / 方式 | 结果 |
| --- | --- | --- |
| 定向单测 | `node node_modules/vitest/vitest.mjs run src/views/__tests__/StudentHome.test.ts src/components/__tests__/EChart.test.ts` | exit 0；**14 项通过**（StudentHome 5、EChart 9） |
| 关联单测 | `node node_modules/vitest/vitest.mjs run src/components/__tests__/GradeScaleBand.test.ts src/components/__tests__/ScoreBreakdown.test.ts` | exit 0；**9 项通过** |
| 类型检查 / 构建 | `vue-tsc --noEmit`；`vite build --outDir ../.runtime/score-overview-build --emptyOutDir` | 均 exit 0（构建 13.27s） |
| 浏览器布局验收 | `node tests/e2e/student_score_overview_verify.mjs`（真实 5173+18080，Edge；1920/1440/1280/390 + 8 项压力 + 正式等级） | exit 0；7 场景 0 错误；主卡底部空白 1920 **114.1→1.0px**、1440 **114.1→1.0px**、1280 **81.9→1.0px**；主卡自然高度 445.2/464/497.2，8 项压力下不变；数据表抽屉 560px 表宽 518/518，贡献分表头/单元格完整可见、0 越界；下钻表加权贡献分可见；无横向溢出 |
| 证据 | `docs/evidence/score-overview-fix-20261230/` | README、result.json、20 张截图、`00-hero-overview.png`、`00-datatable-drawer.png` |

边界：8 项明细与正式等级（GB）为 route mock，仅验证布局/等级样式；真实开发库为 DEMO 2 项；仅 Edge 无头浅色、未人工目视；`EChart.vue` 数据表侧边抽屉/打印表为并行会话改动，已合并验证；未改后端/评分/接口/数据库；未提交/推送。

### 2026-12-30 13:10 学生首页 DEMO 等级定位去重验证

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| StudentHome 单测 | `StudentHome.test.ts` 5/5 通过 | 本轮 vitest 输出 |
| 真实学生页 | student_a 1440×900：`.hero-card__level` 0、无「未配置等级带」与「演示规则仅用于流程演示」文案、无横向溢出；`GradeScaleBand` 仍显示未配置等级说明 | `docs/evidence/ui-unify-20261230/light-1440-student-demo-level.png` |

### 2026-12-30 13:20 学生总分等级定位（演示等级带 + 官方 policyNotes）验证

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| RuleLevelService 单测 | RuleLevelServiceTest 4/4 通过（DEMO 演示等级/统计口径/GB 120 与 policyNotes/未配置降级） | Maven 输出 |
| 分析集成回归 | AnalyticsIntegrationTest 13/13 通过；学生 DEMO 详情/趋势有 100 分制演示等级，统计分析 DEMO 仍 levelsEnabled=false | Maven 输出 |
| 前端定向单测 | GradeScaleBand.test.ts 9/9、StudentHome.test.ts 6/6 通过；vue-tsc --noEmit exit 0 | vitest/tsc 输出 |
| 真实后端迁移 | 18080 重建重启，health_check 从 V27 迁移到 V28；日志 /logs/backend-grade-position.log | Flyway 日志 |
| 浏览器真实验收 | 
ode tests/e2e/grade_position_verify.mjs exit 0；student_a 1440/390：良好（演示）、距「优秀」还差 4.0 分、DemoBadge、演示说明、无未配置占位、无横向溢出、consoleErrors=0 | docs/evidence/grade-position-20261230/{student-home-1440-light.png,grade-band-1440-light.png,student-home-390-light.png,grade-band-390-light.png,result.json} |

边界：DEMO 演示等级仅用于学生端等级定位展示，不作为正式体测评定；统计分析接口保持 DEMO 无等级（不输出优秀率/等级构成）；GB_2014 官方 policyNotes 由后端单测与组件测试验证，真实库当前 student_a 最新发布为 DEMO 批次；未修改既有评分算法/历史成绩/V1～V27 迁移；未提交、未推送。
- 全量回归：后端 `mvnw -B test` 259/259 通过；前端 `vitest run --maxWorkers=1` 69 文件 / 566 项通过；FormalConfig 已允许 policyNotes；最终 JAR 重启后浏览器复验 exit 0。

### 2026-12-30 小析桌宠：安全停靠栏散步 + 换装 + 摸摸头

| 检查 | 命令 / 方式 | 结果 |
| --- | --- | --- |
| 全量前端单测 | `cd frontend && npx vitest run --maxWorkers=2` | exit 0；**69 文件 / 566 项通过**（63.46s；含 XiaoXiAssistant 62、XiaoXiMascot 12、XiaoXiWardrobe 4、useMascotPet 11、assistantWardrobe 7） |
| 定向单测 | `vitest run` 上述 5 个文件 + `assistant.test.ts`/`assistantPosition.test.ts` | exit 0；121 项通过 |
| 类型检查 / 构建 | `vue-tsc --noEmit`；`vite build --outDir ../.runtime/xiaoxi-pet-build --emptyOutDir` | 均 exit 0（构建 10.76s） |
| 真实浏览器验收 | `node tests/e2e/xiaoxi_pet_wardrobe_verify.mjs`（真实 5173+18080，Edge；1440/1920/390/500 + reduced-motion） | exit 0；**6 场景 50/50 检查通过**，0 pageerror；停靠栏/页尾无遮挡、边界反向、悬停暂停、抽屉联动、换装持久化、双击摸摸头冷却、隐藏恢复、减少动态效果均通过 |
| 证据 | `docs/evidence/xiaoxi-pet-wardrobe-20261230/` | README、result.json、18 张截图、`00-desktop-overview.png`、`00-mobile-and-edge.png`；文档 `docs/小析桌宠散步与换装_需求与验收.md` |

边界：仅 Edge 无头 4 视口 + `prefers-reduced-motion`；未做 Firefox/Safari、真机触屏双击/长按、深色主题 E2E 与人工目视；未改后端/接口/数据库/评分；`desktop/` 未改；双击摸摸头为“单击即开+320ms 命中区第二击并收回抽屉”；并行会话已提交中间快照 `eb0d3a5`，收尾改动未提交。

### 2026-12-30 13:45～13:47 小析桌宠 1280×720 / 1920×1080 补充验收（lead）

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 1280×720 / 1920×1080 安全停靠与可见性 | 各 **17 项检查通过**：padding-bottom:112px、dock 112px、桌宠 96×96 在停靠带内、持续移动且在 [main.left+12, width-96-12]、页尾内容底边 ≤ dock 顶 | `docs/evidence/xiaoxi-pet-wardrobe-20261230/lead-1280-1920/`（result.json、10 张截图、脚本） |
| 抽屉不挤压与恢复 | 面板 position:fixed；打开前后 .main/.content 宽高与 left 不变；桌宠隐藏；关闭后恢复 walk 且位移约 30–50px | 同上 |
| 换装持久化 | 训练装：data-outfit=training、xiaoxi.pet.outfit.v1=training，刷新后保持 | 同上 |
| 全量 / 构建 | typecheck 0；全量 **69 文件 / 566 项通过**；build 0（11.77s） | `.runtime/lead-pet-fulltest.log`、`lead-pet-build.log` |
| 旧白边贴纸清理 | 源码/public 旧 halo/贴纸/白边/sticker 引用 0；无 [DEBUG]/console.log 残留；调试 probe 脚本已清理 | grep；`git status` |

- 口径：未引入 webmeji 依赖，采用提取 composable（useMascotPet.ts）方案；素材沿用 public/static/assistant/（BASE_URL + 三级回退）；未改后端/DB/评分/权限；未提交/推送。

### 2026-12-30 14:10 小析桌宠全身立绘与行走动画验证

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 前端定向测试 | `XiaoXiMascot` 14、`XiaoXiAssistant` 62、`useMascotPet` 11、`XiaoXiWardrobe` 4、`assistantWardrobe` 7、`assistant` 19 共 **117 项通过**；`vue-tsc --noEmit` exit 0；`vite build` exit 0（18.43s） | vitest/tsc/build 输出 |
| 真实浏览器动画验收 | `node tests/e2e/xiaoxi_pet_animation_verify.mjs` exit 0：全身四态 512 图加载、walkA/walkB 两帧交替（`pet-walk-frame-a/b`）、`pet-walk-sway`/`pet-walk-shadow` 生效、行走位移 >20px、朝左 matrix(-1)、摸摸头 react/happy+星光、拖动 `pet-dangle` 后释放恢复、无横向溢出、consoleErrors=0 | `docs/evidence/xiaoxi-pet-animation-20261230/{00-student-home-with-walking-pet-1440.png,01-walk-1440.png,02-walk-1440-next.png,03-pat-happy-1440.png,04-dragging-1440.png,05-rest-outfit-1440.png,result.json}` |

### 2026-12-30 14:28 小析助手 10 秒无交互收回侧边栏验证

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 单元测试（计时相关 8 项） | `npx vitest run src/components/__tests__/XiaoXiAssistant.test.ts --maxWorkers=1 -t "10 秒|面板展开后|面板内交互|输入框有未发送草稿|输入框仅聚焦|对话请求进行中|未展开的悬浮球|拖动时不会自动归边|主动问候气泡"`：**8 项通过**；`XiaoXiWardrobe` 文案断言同步 | 终端测试输出 |
| 真实浏览器验收 | `node tests/e2e/xiaoxi_idle_10s_verify.mjs` exit 0：8 秒仍展开（`openAt8s=true`）、约 11 秒自动收起（`panelCount=0`、`expanded=false`、`edgeArrow=true`）；草稿停止输入后 8 秒仍展开、约 11 秒收起（`draftCollapsed.panelCount=0`）；重开面板草稿值为「晚上练什么？」；`errors=[]` | `docs/evidence/xiaoxi-idle-10s-20261230/{README.md,result.json,01-panel-open.png,02-collapsed-edge.png,03-draft-collapsed-edge.png}` |

### 2026-12-30 14:38 小析助手自定义站位保持与 10 秒归边验证

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 单元测试（位置与计时相关 17 项） | `npx vitest run src/components/__tests__/XiaoXiAssistant.test.ts --maxWorkers=1 -t "收起态小气泡|未展开的悬浮球|自定义站位|侧边箭头|拖动时不会自动归边|打开面板后悬浮球隐藏|点击面板外任意位置|窄屏默认|10 秒|输入框"`：**17 项通过**；`vue-tsc --noEmit` exit 0 | 终端测试输出 |
| 真实浏览器站位验收 | `node tests/e2e/xiaoxi_position_keep_verify.mjs` exit 0：拖动后 (420,280) 并持久化；打开面板→Esc 关闭仍在 (420,280) 而非右侧；再打开静置 10 秒收为右侧箭头但 localStorage 仍 {420,280}；点击箭头打开→Esc 关闭回 (420,280)；刷新后仍为 (420,280)；errors=[] | `docs/evidence/xiaoxi-position-keep-20261230/{README.md,result.json,01-dragged-home.png,02-after-panel-close-keeps-home.png,03-edge-arrow-keeps-home.png,04-back-to-home.png}` |
| 回归 10 秒归边 | `node tests/e2e/xiaoxi_idle_10s_verify.mjs` exit 0：8 秒仍展开、约 11 秒收到右侧箭头、草稿停滞 10 秒仍收起且重开保留草稿、errors=[] | `docs/evidence/xiaoxi-idle-10s-20261230/result.json` |

### 2026-12-30 15:03 小析桌宠散步帧对齐与步态节奏验证

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 单元测试 / 类型检查 | `useXiaoXiPet.test.ts` **6 项通过**；`XiaoXiPet` 5 + `xiaoxiFrames64` 6 + `xiaoxiFrames` 6 共 **17 项通过**；`vue-tsc --noEmit` exit 0 | 终端测试输出 |
| 真实浏览器散步验收 | `node tests/e2e/xiaoxi_pet_walk_jitter_verify.mjs` exit 0：sprite 模式加载 `xiaoxi-pet-sheet.png?v=20261230-align1`；idle/walk1/walk2/run 头部锚点最大偏差 0.36px；散步 30 次 50ms 采样 framesSeen=[walk2,walk1]、totalDx=-121.83、reversals=0、maxStepBack=0；单帧停留均值 296.1ms、badAlternation=0；停靠栏内无溢出；errors=[] | `docs/evidence/xiaoxi-pet-walk-align-20261230/{README.md,result.json,00-before-after-align.png,01-walk1.png,02-walk2.png,03-full-walking-1440.png}` |

### 2026-12-30 15:08 小析 12 帧雪碧图与右键菜单验收

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 单元测试 | `npx vitest run xiaoxiFrames / XiaoXiPet / useXiaoXiPet / XiaoXiAssistant / XiaoXiMascot / XiaoXiWardrobe / useMascotPet / assistantWardrobe`：8 文件 **119 项通过** | 终端测试输出 |
| 类型检查 / 构建 | `npm run typecheck`、`npm run build` exit 0 | 终端构建输出 |
| 浏览器验收（1280×720 / 1920×1080） | `node tests/e2e/xiaoxi_pet_sprite_verify.mjs` exit 0，failures=[]：初始 idle sprite 300% 400%、12 帧接触表无串图、抽屉 fixed 且主内容宽度不变（1024→1024 / 1328→1328）、右键菜单含打开对话/隐藏与 3 档缩放、leisure→hydrate、rest→sleep、巡逻 walk1/walk2 交替、brokenImgs=0、pageErrors=0 | `docs/evidence/xiaoxi-pet-sprite-20261230/report.json` 与各视口截图 |

### 2026-12-30 15:16 小析桌宠全身化（6 帧题图切片 + 12 帧 CSS 雪碧图）复核（lead）

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 题图 6 帧切片 | 1024×1024 2×3 → 6 帧 512×512、同缩放 1.0512、底边统一 y=482（idle 282×452 / walk1 272×452 / walk2 271×452 / thinking 292×446 / happy 300×448 / sleep 287×419）；源 bbox 不触边 | `docs/evidence/xiaoxi-6frame-slice-20261230/`（README、脚本、6 帧、预览、原图）；落盘 `src/assets/mascot/xiaoxi/` 与 public pet 槽位 |
| 前端全量 / 类型 / 构建 | `vue-tsc --noEmit` 0；`npm test -- --run` **73 文件 / 596 项通过**；`npm run build` 0（16.16s） | `.runtime/lead-final3-{typecheck,fulltest,build}.log` |
| 真实浏览器（桌面桌宠） | `tests/e2e/xiaoxi_pet_desktop_verify.mjs` **80/80**（15:12:39～15:14:13，1280×720/1920×1080）：12 帧雪碧图、悬停 happy 气泡、右键菜单必需项、散步停靠栏、walk1↔walk2、运动休闲/休息持久化、拖拽钳制、双击摸摸头、闹钟弹层、图集回退、无错误 | `docs/evidence/xiaoxi-pet-desktop-20261230/result.json` + 截图 |
| 雪碧图/抽屉/缩放专项 | `xiaoxi_pet_sprite_verify.mjs` 1280/1920 断言失败 0（12 帧接触表、图集 960×1280 与切片 320×320、`300% 400%`、fixed 抽屉打开前后 `.main`/`.content` 宽度差 ≤1px、菜单 10 项、三档缩放、休闲/休息、walk1/walk2）；`report.json` 的 `contactSheetOk` 字段未回写恒 false，以 `failures=[]` 为准 | `docs/evidence/xiaoxi-pet-sprite-20261230/` |
| 散步帧对齐/抖动 | 30×50ms 采样：frames walk2/walk1、totalDx=-121.83、reversals=0、maxStepBack=0、单帧停留均值约 296ms；对齐后 idle/walk1/walk2/run 头部锚点偏差 0.36px；errors=[] | `docs/evidence/xiaoxi-pet-walk-align-20261230/result.json` |
| 边界 | 仅 Edge headless；未验证 Firefox/Safari、真机触屏、深色主题 E2E、真实读屏/200%；未改后端/DB/评分/权限/desktop；未提交/推送 | — |

### 2026-12-30 15:55 小析桌宠交互升级（Desktop Pet Overlay）验收

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 全量前端单测 | `cd frontend && node node_modules/vitest/vitest.mjs run --maxWorkers=2`：**73 文件 / 597 项通过**，exit 0 | 终端测试输出 |
| 类型检查 / 构建 | `vue-tsc --noEmit` exit 0；`vite build --outDir ../.runtime/xiaoxi-pet-build --emptyOutDir` exit 0（10.91s） | 终端输出 |
| 真实浏览器验收（1280×720 / 1920×1080 + 资源回退） | `node tests/e2e/xiaoxi_pet_desktop_verify.mjs` exit 0：**80/80 检查通过，0 pageerror / 0 console error**；悬停 happy/腮红/气泡/冷却、菜单 11 项 + outside/Esc/scroll 关闭、抽屉不挤压+单滚动、1.25×/1.5× 缩放持久化、最上层 2100+hook、闹钟预设/指定时间/到点、摸摸头冷却、拖拽钳制+重力落回+落点持久化、页尾零遮挡、图集→idle 切片→文字回退 | `docs/evidence/xiaoxi-pet-desktop-20261230/`（README、result.json、15 张截图、2 张总览） |
| 文档 | 新增 `docs/小析桌宠交互与桌面行为_需求与验收.md`；证据 README；progress/test-record 本条目 | 文档 |

边界：仅 Edge headless 1280×720 / 1920×1080；未做 Firefox/Safari、真机触屏长按、深色主题与人工逐像素目视；系统通知未在 headless 授权，实际走页内气泡降级；宿主置顶用注入 `__xiaoxiSetAlwaysOnTop` 验证，未在真实 Electron/Tauri 壳运行；拖拽松手重力回到底部安全停靠栏（不永久停放）；未提交/推送。

### 2026-12-30 16:14 小析桌宠 64 帧 QQ-Pet 分层程序化状态机验收

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 类型检查 | `cd frontend && npx vue-tsc --noEmit` exit 0 | 终端输出 |
| 定向单测 | `npx vitest run src/components/__tests__/XiaoXiAssistant.test.ts src/components/__tests__/XiaoXiPet.test.ts src/composables/__tests__/useXiaoXiPet.test.ts --maxWorkers=2`：**3 文件 / 82 项通过**（XiaoXiPet 7、useXiaoXiPet 11、XiaoXiAssistant 64） | 终端输出 |
| 生产构建 | `npm run build` exit 0（23.78s） | 终端输出 |
| 真实 Edge E2E | `node tests/e2e/xiaoxi_pet_64_sleep_walk_verify.mjs` exit 0：1280×720 / 1920×1080 散步无反向（reversals=0）、步帧 walk_1..4、平均步帧 166.5/171.5ms、仅 locomotion 翻面、stage 不翻面、facing origin=50% 100%、阴影同步 0.9/1.02、步态 2 态、抽屉不挤压 0；三阶段睡眠 deploy_prop→tuck_in→sleeping（被子+枕头、呼吸 3.8s、ZZZ z/Zz/Zzz 4.2s 错峰 0/1.25/2.5s）；唤醒 250ms 折被 + 520ms 哈欠、ZZZ 立即移除、恢复 walk_3；errors=[] | `docs/evidence/xiaoxi-pet-64-sleep-walk-20261230/result.json` + 6 张截图 |
| 边界 | 仅 Edge headless；未验证 Firefox/Safari、真机触屏、全量单测回归（前序 597 项基线未重跑）；未改后端/DB/评分/权限/desktop；未提交/推送 | — |

### 2026-12-30 16:25 小析全身落地桌宠（半身贴纸修复 + 去徽标/睡帽 + 行走翻面/自然停步/气泡）验收

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 真实浏览器验收（1280×720 / 1920×1080 / 500×800 / reduced-motion / 回退） | `node tests/e2e/xiaoxi_pet_grounded_verify.mjs` exit 0：**76/76 检查通过，0 失败、0 脚本错误**；覆盖全身 `<img>` contain+bottom 底边锚定、无徽标/配饰叠层、阴影 step/breathe 脉动、translate3d 行走、walk_1..4 交替、4.2s 巡逻+2.1s 自然停步、悬停/菜单/抽屉/拖拽暂停、左边界翻面、拖拽落地、菜单必需 5 项与 3 档缩放、点击/摸摸头/睡眠 zzZ 气泡、隐藏恢复、页尾零遮挡/抽屉不挤压单滚动、scale/patrol/hidden 持久化、reduced-motion、行走帧→idle 与全帧→文字回退 | `docs/evidence/xiaoxi-pet-grounded-20261230/`（README、result.json、20 张截图、2 张总览） |
| 全量前端单测 | `cd frontend && node node_modules/vitest/vitest.mjs run --maxWorkers=2`：**73 文件 / 606 项通过**，exit 0 | 终端输出 |
| 类型检查 / 构建 | `vue-tsc --noEmit` exit 0；`vite build --outDir ../.runtime/xiaoxi-pet-build --emptyOutDir` exit 0（13.31s） | 终端输出 |
| 关键实测值 | 1280：FAB `(1172,616,96×96, bottom 712)`、`object-fit contain / 50% 100%`、阴影 walk `xiaoxi-shadow-step-*`、rest `xiaoxi-shadow-breathe-sleep-*`、页尾 `608≤608`、重叠 0；1920：`(1812,976, bottom 1072)`、页尾 `967.8≤968`、重叠 0；500：安全角 `(404,692,bottom 788)`、左边界翻面后 `x 60.1→106.0`；reduced-motion：`dock=null/pad=0/阴影 animationName=none/x 1344→1344`；回退：`renderMode=fallback→idle r0c0`、`renderMode=text`；徽标/配饰/睡帽计数 0 | result.json 各场景 |
| 文档 | 新增 `docs/小析全身落地桌宠_需求与验收.md`、证据 README；同步 `docs/progress.md`、`docs/test-record.md`；旧桌面宠物文档/证据顶部加后续迭代说明 | 文档 |

边界：仅 Edge headless 1280×720 / 1920×1080 / 500×800 / 1440×900；未跑 Firefox/Safari、真机触屏长按、深色主题与人工逐像素目视；系统通知与真实 Electron/Tauri 置顶沿用上一轮、不在本轮重测；菜单保留原需求高级项（必需 5 项齐全）；单击=短问候+打开抽屉，菜单“打开对话”为独立入口；行走保留 4 帧；1.5× 仅历史存储兼容；未提交/推送。

### 2026-12-30 16:30 小析桌宠 living micro-animations 验收

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 类型检查 | `cd frontend && npx vue-tsc --noEmit` exit 0 | 终端输出 |
| 定向单测 | `npx vitest run src/components/__tests__/XiaoXiAssistant.test.ts src/components/__tests__/XiaoXiPet.test.ts src/composables/__tests__/useXiaoXiPet.test.ts --maxWorkers=2`：**3 文件 / 86 项通过**（XiaoXiPet 10、useXiaoXiPet 12、XiaoXiAssistant 64） | 终端输出 |
| 生产构建 | `npm run build` exit 0（30.76s） | 终端输出 |
| 旧 64 帧回归 | `node tests/e2e/xiaoxi_pet_64_sleep_walk_verify.mjs` exit 0：walk 步帧无反向/平均步帧 166.5/171.5ms、睡眠三阶段、睡眠深慢呼吸 4.8s、ZZZ 4.2s 错峰、唤醒 250+520ms、抽屉不挤压 0、errors=[] | `docs/evidence/xiaoxi-pet-64-sleep-walk-20261230/result.json` |
| 真实 Edge E2E（living） | `node tests/e2e/xiaoxi_pet_living_verify.mjs` exit 0：1280×720 / 1920×1080；idle 眼睑 2 眼校准、补丁色 `rgb(250,223,204)`、hover→wave_happy→回 idle 补眨眼（67/66 帧采样，maxOpacity=1、minOpacity=0，动画 0.21s）；idle calm 3.6s、sleep 4.8s + ZZZ `z,Zz,Zzz` + 眼睑隐藏、pant 0.96s + 2 汗珠 1.15s、recover 1.9s→calm 3.6s；breath 原点 `42px 84px`（84×84 脚底中心），阴影不在 breath 内；抽屉 main/content 压缩 0；errors=[] | `docs/evidence/xiaoxi-pet-living-20261230/result.json` + `idle-*.png`、`sleep-zzz-1920x1080.png`、`panting-1920x1080.png`、`*-closeup.png`；校准 `.runtime/xiaoxi-living-calibration/` |
| 边界 | 仅 Edge headless；未验证 Firefox/Safari、真机触屏、4 套穿搭逐一截图；未跑全量单测（前序 597 项基线未重跑）；未改后端/DB/评分/权限/desktop；未提交/推送 | — |

### 2026-12-30 18:20 小析桌宠「拟真交互动画系统」验收

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 前端核心单测（先红后绿） | 6 个新增测试文件首次因模块缺失全红；实现后 `src/pet/__tests__` 47 项通过；全量 **83 文件 / 696 项通过**（含 PetAnimationFSM.spec、petBehavior.test、既有 64 帧/助手测试） | 终端输出 |
| 类型/构建 | `vue-tsc --noEmit` exit 0；`vite build --outDir ../.runtime/xiaoxi-pet-build --emptyOutDir` exit 0（13.87s） | 终端输出 |
| 浏览器 E2E | `node tests/e2e/xiaoxi_pet_living_verify.mjs` exit 0：**62/62 通过，0 失败、0 错误**；1280/1920/reduced/offline/atlas/debug 门控；FPS 59.9（rAF 60.7、p95 16.8ms）、Canvas 像素与帧校验和、sleep 5 阶段、drag 4 阶段、延迟再抓、睡眠打断、持久化 +5/+2/+1/+3、离线/图集降级 | `docs/evidence/xiaoxi-pet-living-system-20261230/`（README、result.json、28 截图、2 总览） |
| 后端接口测试 | `PetStateIntegrationTest` **10/10**（真实 MySQL health_check_test + Flyway V29）；回归组合 28/28 BUILD SUCCESS；全量 `mvn -q test` exit 0（surefire 35 类 / 269 项，0 failures / 0 errors） | surefire-reports、`logs/pet-backend-full-test2.log` |
| 后端构建/运行 | `mvnw -q -DskipTests package` exit 0；fat jar 35,056,525 bytes（BOOT-INF/classes）；18080 新 jar 重启 PID 41432：demo-accounts 200、`/api/pet/state` 未登录 401、E2E 实际落库通过 | 终端/日志 |
| 文档 | 新增 `docs/小析桌宠拟真交互动画系统_需求与验收.md`、证据 README；同步 progress/test-record | 文档 |

边界：仅 Edge headless Chromium 1280×720 / 1920×1080 / 1440×900；未测 Firefox/Safari、真机触屏、深色主题、Tauri/Electron 外壳；Canvas 真实画面（分层被子/压扁回弹/粒子）需按调试台人工目视；离线后不自动重连；旧 DOM 精灵兼容层保留（透明隐藏）；并行会话产出与基线模块存在重复；未提交/推送。

### 2026-12-30 18:31 小析桌宠行为大脑（防重复）+ 帧率实测（lead）

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 纯 TS 行为状态机单测 | `petBehavior.test.ts` **26 项通过**：连续 20 次随机动作零相邻重复且最近 3 项不重复；冷却生效/到期；候选为空兜底 idle；安静期 8–20s 边界；自动循环 240s 无相邻重复；拖拽/点击/睡眠/天气/待办打断优先级与文案；pause/resume；源码无 window/document/localStorage | `frontend/src/utils/__tests__/petBehavior.test.ts` |
| 接入单测 | `useXiaoXiPet.test.ts` **15 项通过**（+3）：安静期 8s 自动抽 happy 并写 frame/pose → 回归 idle；天气提醒打断+气泡；休息中待办提醒唤醒接管；visibilitychange 暂停 30s 不抽动作、回前台续跑 | 同上文件 |
| 全量 / 类型 / 构建 | `npm test -- --run` **84 文件 / 707 项通过**；`vue-tsc --noEmit` 0；`npm run build` 0（13.64s） | `.runtime/lead-behavior-{fulltest,build,typecheck-final}.log` |
| 真实浏览器 FPS（1440×900） | 待机 **59.9 fps**（144 帧/2410ms，p95 16.8ms，max 16.9ms，长帧 0）；动作期 **59.9 fps**（54/909ms）；连续 6 次自动动作零相邻重复（happy、point_tip、analyze、surprised、doubt、hydrate）；动作后 7625ms 无新动作；天气/待办提醒帧与气泡正常；后台 paused、回前台 quiet；15 个 xiaoxi 关键帧 0 非合成属性 | `docs/evidence/xiaoxi-pet-behavior-20261230/`（result.json + 5 张截图） |
| 真实浏览器 FPS（390×844） | 待机 **59.9 fps**（144/2408ms，p95 16.8ms，长帧 0）；动作期 **59.9 fps**（54/914ms）；6 次自动动作零相邻重复（analyze、hydrate、point_tip、surprised、sad、doubt）；动作后 7610ms 无新动作；提醒/后台暂停同左 | 同上（result.json + 5 张截图） |
| 重复触发修复专项（E2E 57/57） | debug 上下文采样 Canvas FSM：持续悬停 5.2s 内 `greet_chat` 仅进入 **1 次**；运动休闲 5.4s 内 `exhausted_hydrate` 仅进入 **1 次**（修复前每 ~1.4s 重播）；3 项专项检查全过 | `docs/evidence/xiaoxi-pet-behavior-20261230/result.json` 的 `repeatLatch` |
| 行为防重复根因 | Canvas `ambient()` 对一次性环境动作（悬停 greet_chat / 开心 emotions_happy / 休闲 exhausted_hydrate）在回归 idle 后仍满足触发条件即重入；已加 `ambientLatch` 锁存 + 行为机 8–20s 安静期/冷却/历史窗口 | `PetCanvasRenderer.vue`、`useXiaoXiPet.ts`、progress 18:31 节 |
| 渲染优化 | 桌宠 `@keyframes` 仅 transform/opacity/translate；后台标签页暂停行为定时器/帧循环/巡逻/zzZ 轮询/Canvas 推进/调试轮询 | `petBehavior.ts`、`useXiaoXiPet.ts`、`PetCanvasRenderer.vue`、E2E 关键帧扫描 |
| 边界 | 仅 Edge headless；未验证 Firefox/Safari、真机触屏、深色主题、读屏/200%、长时稳定性；纯模块未接小程序工程；未改后端/DB/评分/权限；未提交/推送 | — |

### 2026-12-30 18:30～18:36 登录页 UI/UX 视觉与交互优化（未提交）

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 类型检查 / 构建 | `node node_modules/vue-tsc/bin/vue-tsc.js --noEmit` exit 0；`node node_modules/vite/bin/vite.js build --outDir ...` exit 0（11.01s） | `.runtime/login-redesign-20261230/{typecheck-final,build-final}.log` |
| 登录相关单测 | `LoginView.test.ts` **17 项**、`PublicAuthPages.test.ts` **9 项**通过；新增 4 项覆盖密码显示/隐藏、已填入反馈、权限前缀剥离、登录专用外壳与演示徽章位置 | 终端输出 |
| 全量单测 | `node node_modules/vitest/vitest.mjs run --maxWorkers=2` → **84 文件 / 707 项通过**（含并行会话新增用例） | `.runtime/login-redesign-20261230/full-tests-final.log` |
| 浏览器 E2E | `node tests/e2e/login_redesign_verify.mjs` → **35/35 通过**，6 张截图，pageerror 0；非预期 console/4xx-5xx 0（仅未登录 `/api/v1/me` 预期 401 共 7 次） | `docs/evidence/login-redesign-20261230/`（README、login-verify-results.json、6 PNG） |
| 1366×768 / 1920×1080 | 品牌区/登录区 751/615 与 1056/864（55/45）；文档无页面滚动；卡片 480×657；按钮 422×46、演示区 bottom=692（1366）与 848（1920），均完整可见 | 同上 |
| 表单与演示区 | 输入框 46px；聚焦阴影 `rgb(14,92,79) 0 0 0 1px inset, rgba(14,92,79,0.22) 0 0 0 4px`；忘记密码右边缘 1270 = 按钮右边缘；按钮 hover `translateY(-1px)` / active `scale(0.992)`；6 卡 2 列、高 70px、点击显示「已填入」且手动编辑清除；权限标签显示层剥离角色前缀，完整 note 在 title；辅助文字最低对比度 5.31:1 | 同上 |
| 移动端 / 暗色 / 公开页 | 390×844 单列、卡片 x=16 w=358 圆角 16、横向溢出 0、装饰隐藏；暗色根背景 `rgb(15,18,17)→rgb(28,33,31)`、卡片 `rgb(22,26,25)` 且无页面滚动；`/register`、`/forgot-password` 仍为默认 AuthShell（右上徽章、1px 分隔线） | 同上 |
| 已安全退出 Toast | 真实 `student_a` 登录 → 退出：文字「已安全退出」、top=16、centerX=683（视口中心）、121×40、999px 圆角、柔和阴影、自动消失（本次记录约 2.86s）；Logo 仍在左上 `(63,44)`；仅登录页激活期间应用该样式，未改退出逻辑/旧测试 | `login-logout-toast-1366x768.png`、`login-verify-results.json` |
| 边界 | 仅 Edge/Chromium headless；未验证 Firefox/Safari、真机触屏、读屏、200% 缩放、高对比度/灰度；移动端允许纵向滚动；未做人工像素级目视；浅色渐变/卡片阴影为登录页局部变量；未改后端/DB/评分/权限；未提交/推送 | — |

### 2026-12-30 19:03 小析问候气泡收起直出功能区（未提交）

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 默认态 | 问候卡只显示标题/免打扰/关闭、头像、问候语与单行「互动与换装」入口；.xiaoxi-companion/.pet-wardrobe 不在 DOM，aria-expanded=false | XiaoXiAssistant.test.ts、xiaoxi_companion_verify.mjs |
| 按需展开 | 点击入口或右键「互动与换装」展开 4 个互动 + 装扮区；展开后点互动动作不回收；定时提醒/首次问候/关闭重开默认折叠 | 同上；docs/evidence/xiaoxi-greeting-collapsed-20261230/（greeting-collapsed-1440.png、greeting-collapsed-390.png、pet-1440.png） |
| 类型 / 单测 / 构建 | vue-tsc --noEmit exit 0；XiaoXiAssistant.test.ts **65/65**；vite build exit 0（26.64s） | 终端输出 |
| 浏览器回归 | 
ode tests/e2e/xiaoxi_companion_verify.mjs exit 0：PASS Web 1440×900 / 390×844 / 320×568（cartoon/cartoon/default）+ desktop preview normal/dnd/revoked/demo | 终端输出、docs/evidence/xiaoxi-greeting-collapsed-20261230/ |
| 边界 | 未跑全量单测；仅 Edge/Chromium；未验证 Firefox/Safari/真机触屏长按；未改后端/API/权限/评分；未提交/推送 | — |

### 2026-12-30 19:05 智能助手收回侧边栏（右侧边缘标签）修复验收

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 边缘专项 E2E | `node tests/e2e/xiaoxi_assistant_edge_verify.mjs`：**34/34 通过，0 错误**（1280：收回释放停靠栏/占位、贴底 bottom=712、悬停无气泡+左侧“展开小析”tooltip、点击展开/关闭恢复巡逻、面板静置 10s 收回、箭头拖动；1920 bottom=1072；390 bottom=832；reduced bottom=888） | `docs/evidence/xiaoxi-assistant-edge-20261230/`（README、result.json、11 截图、00-edge-overview.png） |
| 前端单测 | **85 文件 / 718 项通过**（XiaoXiAssistant 65 项含新增巡逻归边/停靠栏释放用例；useXiaoXiPet 16 项含归边气泡隔离；renderMath 6 项同步 idle 单帧循环） | 终端输出 |
| 类型检查 | `vue-tsc --noEmit` exit 0 | 终端输出 |
| 拟真动画回归 | `node tests/e2e/xiaoxi_pet_living_verify.mjs`：**62/62 通过、0 错误**；`vite build` exit 0（12.70s） | 终端 + 既有证据 result.json |
| 修复点 | 收回后释放 112px 停靠栏/主内容占位；标签贴右下安全线；悬停/业务/提醒气泡不贴边（`say()` edge 丢弃 + hover/focus 短路）；点击展开清 hover 残留；实心卡片+细握把+左侧 tooltip“展开小析” | 代码 diff |

边界：`xiaoxi_pet_grounded_verify.mjs` 为旧版 DOM 精灵/旧交互断言，Canvas 接入后已有 9 项失效（如 `.xiaoxi-pet` 旧选择器、旧休息阴影/旧 500 巡逻等待），属已知旧脚本陈旧，不构成本轮回归门槛；当前回归以 living + edge 两套 E2E + 718 项单测为准。未测 Firefox/Safari、真机触屏；未提交/推送。

### 2026-12-30 19:53 隐藏小析桌宠悬停名字/套装黑色气泡（未提交）

| 项目 | 实际结果 | 证据 |
| --- | --- | --- |
| 普通桌宠悬停 tooltip | .xiaoxi-fab::after 的 content 设为 
one，不再生成“小析 · 套装”黑色标签；data-outfit-label 属性保留，侧边箭头“展开小析”保留 | XiaoXiAssistant.vue、XiaoXiPetOverlay.vue |
| 浏览器回归 | 
ode tests/e2e/xiaoxi_companion_verify.mjs exit 0；新增伪元素 content === 'none' 断言；Web 1440/390/320 + desktop 四模式通过 | 终端输出 |
| 边界 | CSS 显示层改动；未改后端/API/权限/桌宠抽屉；未提交/推送 | — |

### 2026-12-30 20:00 前端桌宠 4 Bug 修复（pendingGrab / edgeTab / 离线恢复 / 首屏图集）+ 调试 getter

| 项目 | 实际结果 |
| --- | --- |
| 定向 Vitest | `PetCanvasRenderer.test.ts`（11）、`petStateSync.test.ts`（13）、`useXiaoXiPet.test.ts`（16）、`XiaoXiPetLiving.test.ts`（1）、`useMascotPet.test.ts`（12）：**5 文件 / 53 项通过** |
| 前端全量 | **88 文件 / 740 项通过** |
| 类型检查 | package `typecheck`（vue-tsc --noEmit）exit 0（环境无 npm CLI，以内置 pnpm 执行同脚本） |
| 构建 | package `build`（vue-tsc --noEmit && vite build）exit 0（44.78s） |
| E2E 回归 | `xiaoxi_pet_living_verify.mjs` 62/62；`xiaoxi_assistant_edge_verify.mjs` 34/34 |
| 范围 | 仅前端小析桌宠模块 + Vitest；未改后端 API/评分/权限/AI 抽屉；未提交/推送 |

修复覆盖：① `falling/impact_fall` 中提前松手到 `recover` 不误发 grab/release（不误报 drag_drop）；② `edgeTab` 进入/退出时安全取消拖拽、未拖拽不误 release；③ 同步失败保留 ≤20 条队列（幂等键去重）+ online 事件/下一次关键交互最小退避恢复，既有 8 条离线测试保持通过并新增 5 条；④ 首屏非运动装直接加载目标图集、失败回退 `/pet/v4/spritesheet_all.png`（只成功应用一次，避免双 buildPoseCache）；⑤ `exposeDebugGlobal` 的 `engine/sync` 改 getter 并新增单测。

### 2026-12-30 20:35 `useXiaoXiPet.ts` 模块拆分回归

| 项目 | 实际结果 |
| --- | --- |
| 全量测试（package `test`） | **88 文件 / 746 项通过**（首跑 28.90s / 复跑 66.47s） |
| 行为/交互核心定向 | `useXiaoXiPet.test.ts` 16 + `XiaoXiAssistant.test.ts` 66 = **82 项通过** |
| 类型检查（package `typecheck`） | exit 0 |
| 构建（package `build`） | exit 0（首跑 15.39s / 复跑 14.40s） |
| 边缘侧边栏 E2E | `xiaoxi_assistant_edge_verify.mjs` 34/34，0 错误 |
| 拟真动画 E2E | `xiaoxi_pet_living_verify.mjs` 60/62；2 项图集加载失败回退失败源于并行会话未提交的 `PetCanvasRenderer` atlas 门控（`startRenderLoop` 要求 `hasAtlas`），本次拆分未改该文件 |
| 拆分 | 主文件 2,869→1,619 行 / 109,966→61,325 B（−44.2%）；新增 `composables/pet/{placement,pointer,bubbles,behaviorBridge,reminders,persistence,types}.ts`，无循环依赖；`XiaoXiPetApi`/导出类型/返回字段零改动；详见 `docs/前端桌宠useXiaoXiPet模块拆分说明.md` |

说明：环境无 npm CLI，使用内置 pnpm 执行同一 package.json 脚本；未提交/推送；未改后端/评分/权限/抽屉布局。

## 2026-12-30 20:50 小析全站 Q 版化 + 散步鬼畜修复

| 项目 | 结果 |
| --- | --- |
| 目标单测 | `XiaoXiMascot.test.ts` 14 + `useXiaoXiPet.test.ts` 16 通过 |
| 定向测试集 | `XiaoXiMascot` / `XiaoXiAssistant` / `useXiaoXiPet` / `renderMath` / `PetCanvasRenderer` 5 文件 **116 项通过** |
| 全量测试 | **88 文件 / 746 项通过** |
| 类型检查 | `vue-tsc --noEmit` exit 0 |
| 生产构建 | `vite build` exit 0（22.28s） |
| 无头夹具实测 | 1440×900 默认档 + 巡逻开：pose 仅 `walk_1..walk_4`，步帧间隔约 232ms（220ms 周期 + 采样量化），自然停步约 6460ms，连续位移无反向抖动，页面异常 0；问候头像 `img.xiaoxi-mascot__img` 存在（Q 版 PNG），`svg.xiaoxi-mascot__glyph` 数量 0 |

说明：本轮仅改前端代码、单测与 E2E 断言及文档；未生成/替换图片，未改后端、数据库、权限与 AI 抽屉。

### 2026-12-30 20:57～21:07 登录页回退至 18:30 改版前版本（已上传）

- 回退文件：`LoginView.vue`、`AuthShell.vue`、`LoginView.test.ts` 恢复自 `9aa9d58^`（`eb0d3a5`）；回退后登录页为“左侧深色纯色品牌块 + 右侧白底登录卡”，与项目“去 AI 味”原规范及全站暗侧栏/浅灰白卡片一致。
- 对比截图：`docs/evidence/login-revert-20261230/`（改版前旧版 21:00 重拍 + 18:34 改版后证据 + 4 组 compare；README 说明）。旧版 1366/1920 无页面滚动、6 个演示账号加载成功、无 pageerror/横向溢出；390 整页 1214px。旧版采样脚本临时放在 `_work/`，不入库。
- 验证：`npm run typecheck` 退出码 0；`npm test` **88 文件 / 742 项通过**；`npm run build` 退出码 0（10.49s）。
- 范围：仅登录页回退、截图与文档；并行会话的 `PetCanvasRenderer.vue` / `XiaoXiAssistant.vue` / `XiaoXiPetOverlay.vue` 未提交桌宠改动未纳入。未改后端/数据库/权限/评分/移动端/桌面端。

## 2026-12-30 21:15 小析招手素材 Q 版统一 + 散步点击修复

| 项目 | 结果 |
| --- | --- |
| 类型检查 | `vue-tsc --noEmit` exit 0 |
| 全量测试 | **88 文件 / 742 项通过**（`PetCanvasRenderer.test.ts` 同步招手 URL 版本号） |
| 生产构建 | `vite build` exit 0（25.55s） |
| 招手素材 | 4 套穿搭 `wave-strip` 1600×200 + `f00..f07` 320×320（PNG/WebP）均由 Q 版图集 `greet` 帧重建，四套 bbox 一致（条图 alpha 44..1560×24..190，单帧 70..251×41..304） |
| 无头夹具实测 | 1440×900：散步帧、悬停招手、按下招手均为 Q 版大头短身；散步中 mousedown 命中按钮矩形保持稳定，click 后进入 `greet_chat` 且 `panelOpen=true` |

说明：本轮仅改招手静态帧素材（由现有 Q 版图集重建，不新增角色立绘）、前端样式/状态清理、单测与文档；未改后端接口、数据库、评分规则、权限与 AI 抽屉布局。


## 2026-12-30 22:40 桌面端（真实桌面宠物）移除确认

- 用户确认只保留 Web 版小析桌宠后，已删除 `desktop/`（Tauri 2 独立桌面端 + 真实置顶桌宠窗口 + `xiaokang-desktop.exe`）、桌面端证据 `docs/evidence/xiaoxi-desktop-pet-20261230/`、桌面需求文档及 `.runtime` 中 desktop/rust/webview 构建缓存（约 19.3 GB）。
- 保留 Web 端小析桌宠与既有测试基线；`desktop/` 与桌面端专属需求文档已从 git 全部历史中移除（历史重写并强推，原 `ec628f8` 提交不再位于远端历史）；本地仅保留备份分支 `backup/pre-desktop-history-rewrite`（未推送）。

## 2026-12-31 01:35～02:00 小析散步抽搐/重影修复（三帧 + 独立 BUMP_TURN + 清屏/基线/取整）

| 检查 | 结果 |
| --- | --- |
| 类型检查 | `vue-tsc --noEmit` exit 0 |
| 全量测试 | **91 文件 / 785 项通过**（新增 `patrolGhosting.test.ts`；更新巡逻/控制器/渲染器/useXiaoXiPet 断言） |
| 生产构建 | `vite build` exit 0（12.41s） |
| 素材脚本 | `python -m py_compile frontend/scripts/preprocess_xiaoxi_patrol_pack.py` exit 0 |
| 浏览器实跑 | `tests/e2e/xiaoxi_patrol_loop.mjs`（Edge headless；1280×720 / 1440×900 / 390×844）：普通散步严格 3 帧循环（双向各 `walk_r/l_1..3`）、转身 4+4 帧顺序正确、`faults=[]`、暂停后 Canvas 非透明像素 0、x 单帧最大跳变 2.21–3.34px、4 套穿搭 0 errors |
| 新增断言 | 散步不出现 bump/turn 帧；状态切换 elapsed/frameIndex=0；dt 1000ms 仅推进 50ms 且最多 1 帧；帧间隔默认 120ms / 配置限幅 80–200ms；速度不影响切帧时刻；转身 vx=0/x 固定；每帧清屏像素尺寸=逻辑×DPR；alpha=1/composite=source-over；13 帧脚底基线一致且整数对齐；暂停/隐藏清屏一次 |
| 证据 | `docs/evidence/xiaoxi-walk-ghost-fix-20261231/`（README、edge.json、12 张视口×穿搭截图）；详见 `progress.md` 同节 |

说明：未改后端/数据库/权限/评分/抽屉布局；未新增角色图片；与并行巡逻 WIP 同在工作区，未提交/推送。

## 2026-12-31 02:14～02:26 小析缺帧穿搭转身镜像 / 步态起伏 / 调试输出

| 检查 | 结果 |
| --- | --- |
| 类型检查 | `vue-tsc --noEmit` exit 0 |
| 全量测试 | **91 文件 / 788 项通过**（新增/更新 `xiaoxiPatrol.test.ts`、`walkController.test.ts`、`PetCanvasRenderer.test.ts`、`useXiaoXiPet.test.ts`；`src/test/setup.ts` 为 Node 26 补内存 `localStorage`，仅测试环境） |
| 生产构建 | `npm run build` exit 0（12.23s） |
| 浏览器实跑（回退穿搭） | `tests/e2e/xiaoxi_patrol_fallback_verify.mjs`（Edge headless 1280×720，casual）：`ALL_OK`；左边界 `walk_2→walk_1→idle→turn_r(walk_1 镜像)`、右边界 `walk_2→walk_1→idle→turn_l(walk_1 不镜像)`；直行仅 `walk_1/walk_2`、移动中无 `idle`；`bobMin=-0.9px`；`motionScale 0.997–1.006`；`faults=[]`、`errors=[]`；调试日志 82 条 |
| 浏览器实跑（原生运动装回归） | `tests/e2e/xiaoxi_patrol_loop.mjs` 1280×720 / 1440×900 / 390×844 均通过：双向各 3 帧、转身 8 段顺序正确、`faults=[]`、暂停清屏、4 套穿搭 0 errors |
| 新增断言 | 回退转身按帧键阶段镜像（bump 旧朝向 / turn_front 正面 / turn_l_r 新朝向）；直行启用步态起伏与阴影跟随、保留锚点；DOM 回退 `patrolDomDirection` 按阶段输出；无位移 610ms 内只进入一次边界转身、只翻一次面；debug 输出 `state/direction/frameIndex/x` 且关闭时不输出 |
| 证据 | `docs/evidence/xiaoxi-patrol-fallback-20261231/`（README、`edge.json`）；详见 `progress.md` 同节 |

说明：未改后端/数据库/权限/评分规则/AI 抽屉；未新增图片；未提交/推送。

## 2026-12-31 17:55～18:15 小析散步「帧率-动作-位移」同步修复

| 检查 | 结果 |
| --- | --- |
| 单测（本轮修改时） | `xiaoxiOutfits.test.ts` 6 项通过；全量 `vitest run` 93 文件 / 808 项通过；收尾单跑 `xiaoxiOutfits.test.ts` 9 项通过（含并行会话三态/lifted 用例） |
| 类型检查 | `vue-tsc --noEmit` exit 0 |
| 修复前探针 | 8s 仅 `walk_l_1..4`，切帧 ~15fps（121 次/8s），dwell 均值 66.2ms（15.6–84.8ms），每帧位移 1.68/8.33/6.68px，帧序 `l2 l3 l4 l1 l2 l1…` 倒帧 |
| 根因 | 旧 `resolveXiaoXiOutfitWalkColumn()` 把 3 拍循环（100ms/拍）重映射到 4 帧 8fps 精灵图 → 每帧 75ms、3 拍往返出现 `4→2` 倒帧，与 100px/s 的 12.5px/帧脱钩 |
| 修复 | 行走帧改由真实位移驱动：`col = floor(patrolDistanceAccumulated / 12.5) % 4`（100px/s ÷ 8fps），`walk_r/l_1..4` 正向循环，缺位移 125ms/帧兜底；`XiaoXiRigCanvas.vue` 传位移/耗时/清单 fps；单测改为位移驱动断言 |
| 实机验收 | `tests/e2e/xiaoxi_walk_sync_verify.mjs`（Edge headless 1280×720，Vite dev mock `/api`，hook 可见 Canvas 绘制帧键 + `engine.getSnapshot()` 逐帧对齐）：`ALL_OK=true`、`errors=[]` |
| 4 套穿搭 5s | sport/casual/study/rest：巡航 dwell 均值均 125ms（116–134 / 117–134 / 117–134 / 117–134ms）；每帧位移均值 12.5px（11.67–13.38px）；严格 `1→2→3→4→1` 正向循环；`badSequenceCount=0`、`shortDwell=0`；9 项 checks 全 true |
| sport 完整往返 | 转身 `BUMP_TURN_LEFT` 182/117/117/118=534ms、`BUMP_TURN_RIGHT` 167/133/118/116=534ms，帧序正确、`xSpread=0`；翻面后首帧 `walk_r_1`（x=268.49）/`walk_l_1`（x=1171.04）；全程每帧位移 12.49px（11.68–13.38px）；9 项 checks 全 true |
| 实机画面条 | `sport-walk-8frames-sheet.png`（2x 画布裁切 4×2）：`l_1 x=1218→1207→1195→1182→l_1 1170→1157→1145→1132`，每帧 11–13px |
| 证据 | `docs/evidence/xiaoxi-walk-sync-20261231/`（README、result.json、sport-walk-frames.json、sport-frame-1..8.png、8 帧条图、2 张实机截图）；详见 `progress.md` 同节 |

说明：未改后端/数据库/权限/评分；headless 2x 画布或并行重负载下 rAF 量化会把 dwell/位移观测放大为 67/183ms、10.0–15.0px 的假异常，时序断言须在 1x 且无并发重负载下运行；未提交/推送。

## 2026-12-31 18:18～18:35 小析行动流库接入（轻柔招呼 / 开心喜乐）

| 检查 | 结果 |
| --- | --- |
| 新增单测 | `src/config/__tests__/xiaoxiActionFlow.test.ts` 8 项、`src/pet/__tests__/xiaoxiActionFlowMachine.test.ts` 9 项全通过；`useXiaoXiPet.test.ts` 追加行动流 API 用例后 19 项通过 |
| 类型检查 | `vue-tsc --noEmit` exit 0 |
| 构建 | `npm run build` exit 0；`dist/characters/xiaoxi/actions/` 三张 PNG 与 `public/` 源文件字节一致（864×1152 / 1344×756 / 1344×756，RGBA） |
| 全量测试 | `vitest run` 97 文件 / 848 项：847 通过，`xiaoxiSleep.test.ts` 1 项在并行负载下时序抖动失败，单独重跑 10 项全通过（与本轮改动无关） |
| 实机验收 | `tests/e2e/xiaoxi_action_flow_verify.mjs`（Edge headless 1280×720，Vite dev + mock `/api`）：`allOk=true` |
| neutral_wave | 首次触发接受；播放中再点被动作锁拒绝；实际绘制 47 次，源切片仅 `sx=0/336/672/1008`、`sy=0, sw=336, sh=756`、目标 336×756 等比；播完 `state=idle / playing=false`；冷却期再点被拒（`cooldown`）；450ms 后可重播 |
| happy | 首次触发接受；动作锁拒绝；绘制 39 次，4 帧全用到、切片/等比断言同上；播完回 idle；冷却拒点、冷却后可重播 |
| 网络/控制台 | 两张行动流 PNG 均 200、`requests404=[]`、`consoleErrors=[]`（中立站姿为参考资源不参与播放加载） |
| 证据 | `docs/evidence/xiaoxi-action-flow-20261231/`（`verify-live.json`、`summary.json`、`live-neutral_wave-playing.png`、`live-happy-playing.png`）；详见 `progress.md` 同节 |

说明：未改后端/数据库/权限/评分；真实外部浏览器仅 Edge headless 验证，Firefox/Safari 未测；未提交/推送。

## 2026-12-31 18:30～18:55 小析休息/睡觉模式 8 帧雪碧图接入

| 检查 | 结果 |
| --- | --- |
| 资源预处理 | `frontend/scripts/preprocess_xiaoxi_sleep.py`：四边泛洪去白底（保留短裤/袜子/枕头/被子内部白色）+ 按实际空白带识别 4×2 区域 + 统一 336×378 画布（基线 y=370、共水平偏移）；`public/assets/sleep/{xiaoxi_sleep_sheet.png,sleep_0..7.png,manifest.json}`，sheet 1344×756 RGBA |
| 状态机 | `frontend/src/config/xiaoxiSleep.ts`：入睡 0→1→2→3→4 @520ms → 循环 5→6→7 @800ms；唤醒 4→3→2→1→0 @250ms；rAF 钳制 dt 推进、无独立定时器、activate/deactivate 幂等、reset 硬重置 |
| 渲染接入 | `XiaoXiRigCanvas.vue`：rest/sleep 状态绘制睡觉帧（整数像素固定矩形，站立帧与穿搭待机等高）；拎起/拖拽 reset 让位；贴图未就绪回退穿搭帧；行动流播放期间保持其优先 |
| 新增单测 | `src/config/__tests__/xiaoxiSleep.test.ts` 10 项全通过 |
| 类型检查 / 构建 | `vue-tsc --noEmit` exit 0；`npm run build -- --emptyOutDir false` exit 0（dist/assets/sleep 9 个文件，sheet 哈希 `aade3c2a6ce4…` 与源一致） |
| 全量测试 | `vitest run` 98 文件 / 852 项：847 通过；5 项失败为并行会话修改中的 `XiaoXiAssistant.test.ts` 拖拽失焦 / 散步 walking 用例（与本轮无关） |
| 实机验收 | `tests/e2e/xiaoxi_sleep_verify.mjs`（Edge headless 1280×720，Vite dev + mock `/api`）：`ALL_OK=true`、`badResponses=0`、`consoleErrors=0`；入睡帧序 `0,1,2,3,4,5,6,7,5,6,7,5`（均值 501ms / 802ms），唤醒 `4,3,2,1,0`（均值 255ms）后切回穿搭；绘制矩形恒 `1181,594,103,116`；快速开关仅一套 `0→1→2→3→4` |
| 回归 | `xiaoxi_outfit_no_bleed_verify.mjs` ALL_OK；`xiaoxi_outfit_all_verify.mjs` 72/72 项通过 ALL_OK（rest 态允许睡觉雪碧图，其余仍只允许当前穿搭精灵图） |
| 证据 | `docs/evidence/xiaoxi-sleep-20261231/`（README、report.json、frame-0..7.png、02-sleep-loop.png、03-after-wake-outfit.png）；详见 `progress.md` 同节 |

说明：未改后端/数据库/权限/评分；未实测 Firefox/Safari；未提交/推送。

## 2026-12-31 18:48～19:00 小析助手素材归档整合（docs/evidence）

| 检查 | 结果 |
| --- | --- |
| 归档范围 | `docs/evidence/xiaoxi-assistant-materials-20261231/`：行动流素材库 32 文件、模板扩展动作 5 图、模型修复验收 20 文件、立体感验收 5 文件、睡觉源图 1、Studio 终版 rig 75 文件（`rig.json` + 74 部件）、live/volume 两份 `pack.json`；共 140 个源文件 |
| 归档哈希 | 140/140 源/归档 SHA-256 一致；`mismatches=[]`；模板 33 张图 = 素材库 28 + 扩展 5，完整覆盖；`SHA256SUMS.txt` 142 行本地复核 142/142 通过 |
| 归档图像 | 130/130 张 PNG/JPG/GIF 经 Pillow `verify()` 可读；素材库 28 张宽高/模式与自身 manifest 一致 |
| 运行期行动流 | `frontend/public/characters/xiaoxi/actions/` 5 张与归档源图字节一致（`happy_4f.png` 对应 `_v2` 源文件） |
| 运行期穿搭 | 4 套 `spritesheet_all.png` + 清单均在，清单版本 2.1.0；SHA-256 前 12 位 `9436c6c78940 / ca11e7de3b9c / 71c7c14d20d3 / ea7f33b2109f` |
| 运行期 Live2D | **18:53 核对时** `rig.json` 与 Studio 终版一致（`5799938f949e…`）、44 个引用部件 / 74 个部件文件全部一致（`manifest.initial_check`）；约 18:57 并行会话清理旧资源后当前工作区已无该 rig（git D），终版快照保存在归档 `live2d-delivery/rig/`；删除非本任务所为 |
| pack 差异 | 立体感验收报告称 live pack 已含 `light/neckShadow/backHairShadow`，实测 live pack（14:38）仅 `lashBend/smileBend/frontHairUnified/bangsShadow`，三项仅在 `2/qa/after_volume_snapshot/pack.json`（13:09）；两份已归档并记录字段/哈希，未改写来源 |
| 运行期睡觉 | 源图 `xiaoxi_sleep_8frames.jpg` 哈希 `727c97eef16d…`；8 帧 sheet `aade3c2a6ce4…`、清单 1.0.0、1344×756、单元格 336×378 |
| 使用状态 | 模板 33 张：运行期已用 20、未用 13（8 外观参考 + 静止单图 + 2 备用转身 + 开心 v1 + 睡觉 4 帧被 8 帧版取代）；行动库 28 张：16 已用（15 构建 + neutral_3quarter）、11 参考/备用、1 睡觉 4 帧被取代 |
| 定向单测 | Vitest 4 文件 / 38 项通过：`xiaoxiActionFlow.test.ts` 8、`xiaoxiOutfits.test.ts` 9、`xiaoxiSleep.test.ts` 11、`xiaoxiActionFlowMachine.test.ts` 10 |
| 证据 | `docs/evidence/xiaoxi-assistant-materials-20261231/`（README、manifest.json、SHA256SUMS.txt、tools/build_manifest.py）；详见 `progress.md` 同节 |

说明：未改业务代码/依赖/数据库/权限/评分；未重跑浏览器 E2E；本任务未执行 commit/push；另一会话于 19:00:58 提交 `613eb4c`，带入了本归档 18:59 的中间快照（68 个受控文件）与旧 rig 删除，本任务随后补充的终版 rig 快照、volume pack 与更新后的 README/manifest/SHA 仍为未提交工作区改动；定向测试于 19:04 提交后复跑 38/38 通过；核对期间并行会话的改动（旧 rig 删除、`.gitignore`、行动流 sad/angry 等）不属于本任务，未回退或覆盖。

## 2026-12-31 18:35～18:58 小析行动流库补全 4 条行动流（v2 喜乐 / 认真提醒 / 低落难过）

| 检查 | 结果 |
| --- | --- |
| 资源 | `public/characters/xiaoxi/actions/` 5 张 PNG 与源目录 SHA-256 一致：`neutral_3quarter.png` 864×1152、`neutral_wave_4f.png` / `happy_4f.png`(v2) / `angry_pout_4f.png` / `sad_4f.png` 均 1344×756 8bit RGBA |
| 注册 | `src/config/xiaoxiActionFlow.ts` 注册 `neutral_wave`(5fps) / `happy`(6fps) / `angry_pout`(5fps) / `sad`(4fps)，字段与需求一致；`neutral_3quarter` 作为静态参考保留 |
| 单测 | `xiaoxiActionFlow.test.ts` 8 项、`xiaoxiActionFlowMachine.test.ts` 10 项、`useXiaoXiPet.test.ts` 19 项全通过；全量 Vitest 97 文件 / 852 项中 851 通过（`router.test.ts` 1 项在并行重负载下 30s 超时，单独重跑 9/9 通过，与行动流无关）；收尾复核（18:58）全量 Vitest 97 文件 / 852 项全部通过 |
| 类型检查 / 构建 | `npm run typecheck` exit 0；`npm run build` exit 0，`dist/characters/xiaoxi/actions/` 5 张 PNG 齐全 |
| 实机验收 | `tests/e2e/xiaoxi_action_flow_verify.mjs`（Edge headless 1280×720，Vite dev + mock `/api`）：`allOk=true`；4 条行动流均首次接受、播放中连点被动作锁 `locked` 拒绝、源切片仅 `sx=0/336/672/1008, sy=0, sw=336, sh=756`、目标 336×756 等比、播完回 `idle`、冷却 350ms 内 `cooldown` 拒绝、冷却后可重播；4 张 PNG 均 200、`requests404=[]`、`consoleErrors=[]` |
| 证据 | `docs/evidence/xiaoxi-action-flow-20261231/`（README、verify-live.json、summary.json、4 张 `live-*-playing.png`）；详见 `progress.md` 同节 |

说明：未改后端/数据库/权限/评分；真实浏览器仅 Edge headless 验证，Firefox/Safari 未测；未提交/推送。

## 2026-12-31 19:15～19:38 小析过程素材整合补全：表情行动流接入用户可见入口

| 检查 | 结果 |
| --- | --- |
| 4 套穿搭 | `xiaoxiOutfits.test.ts` 9 项通过；`tests/e2e/xiaoxi_outfit_all_verify.mjs` ALL_OK（四套 × 状态，`badResponses=0`、`consoleErrors=0`） |
| 睡觉动画 | `xiaoxiSleep.test.ts` 11 项通过；`tests/e2e/xiaoxi_sleep_verify.mjs` ALL_OK（入睡 / 熟睡循环 / 唤醒 / 快速重启） |
| 行动流 | `xiaoxiActionFlow.test.ts` 8 项、`xiaoxiActionFlowMachine.test.ts` 10 项、`useXiaoXiPet.test.ts` 19 项通过；`tests/e2e/xiaoxi_action_flow_verify.mjs` 4 条 ALL_OK |
| 表情入口 | 「互动与换装」显示 4 个按钮：招呼 / 开心 / 生气 / 难过；点击「开心」→ `data-pet-action=happy`、`drawImage` 来源 `happy_4f.png`、源格 336×756、4 个按钮 disabled；约 0.7s 后回 `idle`、`data-pet-outfit` 仍为 `sport`、无 pageerror / 4xx |
| 定向单测 | Vitest 6 文件 / 128 项通过：`XiaoXiAssistant.test.ts` 71、`xiaoxiActionFlow.test.ts` 8、`xiaoxiOutfits.test.ts` 9、`xiaoxiSleep.test.ts` 11、`xiaoxiActionFlowMachine.test.ts` 10、`useXiaoXiPet.test.ts` 19 |
| 类型检查 | `vue-tsc --noEmit` exit 0 |
| 全量 Vitest | 并行会话改版进行中运行：96 文件 / 841 项中 8 项失败，失败项不在本轮小析定向 6 文件内；不作为本轮验收依据 |
| 证据 | `docs/evidence/xiaoxi-emotion-ui-20261231/`（README、`01-emotion-buttons.png`）；穿搭/睡觉/行动流既有证据目录见 `docs/evidence/xiaoxi-outfits-20261231/`、`docs/evidence/xiaoxi-sleep-20261231/`、`docs/evidence/xiaoxi-action-flow-20261231/` |

说明：本轮未修改 4 套穿搭与睡觉的渲染实现、素材文件、动作配置和后端；仅新增表情用户入口与对应单测；实机仅 Edge headless，Firefox / Safari 未测；未执行 commit / push。

## 2026-12-31 19:40～19:52 小析待机眨眼帧统一（training/review/rest 补闭眼帧，资源包 2.2.0）

| 检查 | 结果 |
| --- | --- |
| 资源构建 | `preprocess_xiaoxi_outfits.py --blink-dir docs/evidence/xiaoxi-blink-20261231/source` exit 0；4 套 1600×800 RGBA；sport 精灵图哈希 `9436c6c78940` 与 2.1.0 字节一致；training/review/rest 唯一单元格 17→18（+idle_3），清单版本 2.2.0 |
| 眨眼帧自检 | `validate_blink_frame`：alpha 与正面帧完全一致；变化像素 582（training，bbox 70,63–130,89）/ 441（review，74,66–123,89）/ 506（rest，73,63–125,87）；均值差 110.03 / 123.3 / 124.94；全部落在眼带 x∈[64,140], y∈[56,96] |
| 单元测试 | `npx vitest run src/config/__tests__/xiaoxiOutfits.test.ts` 9/9 通过（新增 idle_3 独立格 / 非运动装 idle_1=2=4=turn_front 断言） |
| 全量 Vitest | 95/96 文件、840/841 项通过；唯一失败 `src/__tests__/router.test.ts` 既有用例在机器高负载下 30s 超时；空闲后单跑 `router.test.ts --testTimeout=180000` 9/9 通过（5.03s） |
| 类型检查/构建 | `npm run build`（含 `vue-tsc --noEmit`）exit 0，23.89s；`dist/assets/outfits/training/manifest.json` version=2.2.0、idle_3=(1,1) |
| 本地服务 | vite 127.0.0.1:5173 返回 `training/manifest.json` version=2.2.0、idle_3=(1,1)、idle_1=(0,1) |
| 证据 | `docs/evidence/xiaoxi-blink-20261231/`（README、build-report.json、preview-idle-cycles.png、preview-eye-closeup.png、preview_idle_{sport,training,review,rest}.gif、source/blink_*.png、raw/gen_*.png） |

说明：本轮仅改小析穿搭资产构建脚本/精灵图/清单与前端版本注释/单测；未改后端/数据库/权限/评分/AI 抽屉布局，未新增依赖，未提交/推送；未做浏览器交互 E2E（仅资产构建校验、单测、类型检查/构建、dev 接口核对）。

## 2026-12-31 20:00～20:10 小析四态头像统一为新版 Q 版头肩圆形徽章

| 检查 | 结果 |
| --- | --- |
| 头像资源 | `preprocess_xiaoxi_avatars.py` exit 0；四张 512×512 RGBA 透明底，圆外 alpha=0、四角透明；最终哈希 idle `9eec24b93cfb` / happy `5f57a25dce70` / remind `b44da78211e3` / rest `d17b720a6f96` |
| 单元测试 | `assistantAvatarAssets.test.ts` 2、`assistantWardrobe.test.ts` 7、`XiaoXiMascot.test.ts` 14、`XiaoXiAssistant.test.ts` 79 等 6 文件 / 120 项通过（含行动流套件） |
| 实机验收 | `tests/e2e/xiaoxi_avatar_unify_verify.mjs`（Edge headless 1280×720 + Vite dev + mock `/api`）**11/11**：问候气泡 / 抽屉品牌 / 戳一戳三态均为 `?v=q7-20261231`、`naturalWidth=512`，无 q6 请求、`badResponses=[]`、`consoleErrors=[]` |
| 类型检查 / 构建 | `npm run typecheck` exit 0；`npm run build` exit 0，dist 含新头像与 `q7-20261231` |
| 全量 Vitest | 本机高负载下两次超时未跑完，未取得全量结果；以定向套件与实机校验为准 |
| 证据 | `docs/evidence/xiaoxi-avatar-unify-20261231/`（README、preview-avatar-unify.png、前后截图、report.json、build-report.json、before 原图） |

说明：仅替换 public 下四张头像资源、版本号与注释，新增构建脚本与单测；未改布局／接口／逻辑、未新增依赖、未提交推送。

## 2026-12-31 23:03～23:08 行动流 neutral_wave 替换为透明底修复版精灵图

| 检查 | 结果 |
| --- | --- |
| 素材替换 | `neutral_wave_4f.png` 与源文件 SHA256 一致 `503b38fefd69`，1,004,753 B，1344×756 RGBA；旧版 `1419ee1518cd` 备份到证据目录 |
| 配置核对 | `XIAO_XI_ACTION_LIBRARY.neutral_wave` 字段与需求一致（横向 4 格 336×756、fps 5、loop false、anchor 0.5/1.0），无需改动；`xiaoxiActionFlow.test.ts` 8/8 |
| 单元测试 | 定向 Vitest 6 文件 / 120 项通过（`xiaoxiActionFlow` 8、`xiaoxiActionFlowMachine` 10、`XiaoXiAssistant` 79、`XiaoXiMascot` 14、`assistantWardrobe` 7、`assistantAvatarAssets` 2） |
| 实机验收 | `tests/e2e/xiaoxi_action_flow_verify.mjs` `allOk=true`；4 条行动流源切片 `sx=0/336/672/1008, sy=0, sw=336, sh=756`；`requests404=[]`、`consoleErrors=[]`；`xiaoxi_avatar_unify_verify.mjs` 11/11 |
| 类型检查 / 构建 | `npm run typecheck` exit 0；`npm run build` exit 0（28.23s）；`dist/.../neutral_wave_4f.png` 哈希 `503b38fefd69`、字节一致 |
| 证据 | `docs/evidence/xiaoxi-neutral-wave-repair-20261231/`（README、`neutral_wave_old_vs_repaired.png`、`neutral_wave_4f.before.png`） |

说明：仅替换行动流 neutral_wave 精灵图并联动重跑 idle 头像；配置本身已符合要求未改动；未改后端／数据库／权限／评分／AI 抽屉布局，未新增依赖、未提交推送。

## 2026-12-31 23:02～23:18 小析运动休闲 8 帧（补水→拉伸）独立模式验收

| 检查 | 结果 |
| --- | --- |
| 资源预处理 | `preprocess_xiaoxi_relax.py` exit 0；源图 1344×756/4×2，输出 sheet 1344×756 RGBA、8 张 336×378 单帧、manifest；8 帧基线均 y=370、无贴边裁切、相邻帧差异 21821–57299px |
| 独立配置 | `xiaoxiSportRelax.ts`：8 帧循环、420ms/帧、严格 336×378 取格、整数像素固定矩形、纯时间驱动状态机（无独立定时器）；只由手动 `activityMode=leisure` 触发，sleep/rest 优先 |
| 定向单测 | Vitest 5 文件 48 项通过：`xiaoxiSportRelax` 8、`xiaoxiSleep` 11、`xiaoxiFrames64` 6、`actions` 4、`useXiaoXiPet` 19 |
| 类型检查 / 构建 | `vue-tsc --noEmit` exit 0；`vite build` exit 0；`dist/assets/relax/xiaoxi_relax_sheet.png` 与 public 源 SHA-256 均为 `f22c410c5df4…` |
| 实机验收 | `tests/e2e/xiaoxi_sport_relax_verify.mjs`（Edge headless 1280×720 + Vite dev + mock `/api`）`ALL_OK=true`、17 项 checks 全 true、`badResponses=[]`、`consoleErrors=[]` |
| 实机时序 | 9 秒内帧序 `0..7,0..7,0…` 连续；单帧停留 417–434ms，均值 417ms（目标 420ms）；源格严格 336×378，绘制矩形恒为 `1177,586,111,125`（整数像素、比例 336:378） |
| 来源核对 | 运动休闲模式绘制源为 `Bitmap:1344x756`（本次独立雪碧图），该窗口内未绘制 `/pet/actions/sport_relax.png`；退出后不再出现 1344×756 帧，恢复 1600×800 当前穿搭 |
| 防串装回归 | 更新 `xiaoxi_outfit_no_bleed_verify.mjs` / `xiaoxi_outfit_all_verify.mjs` 的 leisure 白名单；`no_bleed` 复跑 `ALL_OK=true`（7 阶段、0 旧 rig、0 错误）；`all_verify` 64/72，8 项为并行通用动作 `/pet/actions/wave.png` 接管 idle/换装快照，4 个 leisure 快照均通过 |
| 证据 | `docs/evidence/xiaoxi-sport-relax-20261231/`（README、report.json、2 张实机截图、GIF/联系表/逐帧预览、源图副本） |

说明：本轮补齐源图归档、实机验收与文档；未改后端/数据库/权限/评分，未新增依赖，未实测 Firefox/Safari，未执行 commit/push。

## 2026-12-31 23:20～23:35 运动休闲 8 帧 × 700ms 一轮自动结束

| 项目 | 结果 |
| --- | --- |
| 调整内容 | 每帧 420ms→700ms；只播 0→1→…→7 一轮（5.6s），播完自动退出 `leisure` 模式 / `sport_relax` 预设，回到待机/散步；手动菜单与帧预设统一走 8 帧雪碧图 |
| 定向单测 | 5 文件 122 项通过：`xiaoxiSportRelax` 8、`xiaoxiFrames` 6、`actions` 4、`useXiaoXiPet` 19、`XiaoXiAssistant` 85 |
| 全量单测 | Vitest **99 文件 / 870 项通过**（并行高负载首轮 2 文件 5 项失败，含 `xiaoxiActionFlowMachine` 时序断言；静置重跑全绿） |
| 类型检查 / 构建 | `vue-tsc --noEmit` exit 0；`vite build` exit 0（15.74s）；`dist/assets/relax/xiaoxi_relax_sheet.png` 与 public 源一致 |
| 实机验收（手动） | `tests/e2e/xiaoxi_sport_relax_verify.mjs`（Edge headless 1280×720 + Vite dev + mock `/api`）`ALL_OK=true`、**24 项 checks 全 true**、`badResponses=[]`、`consoleErrors=[]` |
| 手动时序 | 帧序仅 `0,1,2,3,4,5,6,7`；完整帧间隔 701–702ms（均值 702ms；首帧采样偏短 589ms 不计入）；5.6s 后 `data-activity-mode=none`，无第二轮 |
| 预设路径 | `sport_relax` 预设同样仅 `0..7` 一轮；完整帧间隔 701–702ms（均值 701ms）；播完预设自动回 `auto`、`activity=none`、未绘制通用 `sport_relax.png` |
| 来源 / 几何 / 恢复 | 绘制源 `Bitmap:1344x756`；源格严格 336×378；矩形恒为 `1177,586,111,125`（整数、比例一致）；退出后恢复 1600×800 当前穿搭 |
| 证据 | `docs/evidence/xiaoxi-sport-relax-20261231/`（README、report.json、3 张实机截图、700ms/帧 GIF、联系表、逐帧预览、源图副本） |

说明：旧版“420ms 无限循环/9 秒两轮/再次点击退出”的验收断言已替换；未改自动微动作通用 `/pet/actions/sport_relax.png` 流程；未测 Firefox/Safari/真机；未改后端/数据库/权限/评分；未提交。

## 2026-12-31 23:10～23:33 小析招手类动作一直循环播放修复

| 检查 | 结果 |
| --- | --- |
| 定向单测 | `useXiaoXiPet.test.ts` 新增 2 项（自动悬停招手只播一次不重播；显式帧预设招手保持循环），连同 `actions`、`xiaoxiActionFlow`、`xiaoxiActionFlowMachine` 共 4 文件 43 项通过 |
| 实机验收 | `tests/e2e/xiaoxi_action_stop_verify.mjs`（Edge headless 1280×720 + Vite dev + mock `/api`）`allOk=true` 5/5 checks：初始仅穿搭 Bitmap；悬停自动招手四帧 `sx=0/336/672/1008` 一轮约 949ms 后回待机、持续悬停无重播；表情「招呼」行动流绘制跨度约 768ms、约 785ms 回 `idle`、无二次绘制；0 pageerror、0 失败请求 |
| 类型检查 / 构建 | `npx vue-tsc --noEmit` exit 0；`npm run build` exit 0（27.05s） |
| 证据 | `docs/evidence/xiaoxi-action-stop-20261231/`（README.md、report.json、after-action-stop.png） |

说明：自动跟随/表情「招呼」播完即停；右键固定预设「招手」保持循环。仅前端动作帧与回归测试，未改后端/数据库/权限/评分/AI 抽屉布局，未新增依赖、未提交推送。

## 2026-12-31 23:32～23:38 固定帧预设循环与散步预设复用巡逻 补充无头验收

| 检查 | 结果 |
| --- | --- |
| 脚本 / 环境 | `tests/e2e/xiaoxi_preset_walk_verify.mjs`（Edge headless 1280×720 + Vite dev + mock `/api`）：`allOk=true`，`badResponses=[]`，`consoleErrors=[]` |
| 招手预设循环 | 3.43s 内 `wave.png` 按 8 帧 `0→1→…→7→0` 持续循环（捕获 31 帧 / 3 次完整 `0→7→0` 回绕），末帧落在 3.43s；`localStorage=wave`、`data-pet-frame=wave_happy`、未收边；不再只播约 1 秒后回落 |
| 元气应援预设循环 | 11.6s 内 `cheer.png` 持续 13 轮以上，末帧落在 11.6s；超过 10s 空闲归边阈值仍 `localStorage=cheer`、未收边；不被自动归边打断 |
| 散步循环预设 | 23s 采样：脚底中心 X 425→1220→折返（位移 904px）；方向 `right↔left`；右边界 `bump_r_brake→bump_r_pivot→turn_front→turn_l`、左边界 `bump_l_brake→bump_l_pivot→turn_r`；步态帧 `walk_r_1..3 / walk_l_1..3`；全程仅绘当前穿搭 `Bitmap:1600x800`、无 `/pet/actions/*` 旧动作图；`localStorage=walking`、`data-pet-patrol=on`、未收边 |
| 证据 | `docs/evidence/xiaoxi-preset-walk-20261231/`（README、report.json、3 张实机截图）；自动一次性行为另见 `docs/evidence/xiaoxi-action-stop-20261231/` |
| 自动应援一次性 | `tests/e2e/xiaoxi_auto_cheer_verify.mjs`（触发 `check-in-done`）：`/pet/actions/cheer.png` 仅 `0→7` 一轮（53 次绘制、跨度 868ms），随后回穿搭 Bitmap、`overlayAction=idle`，4.2s 内无二次绘制，无其他动作图串入；`allOk=true`、`badResponses=[]`、`consoleErrors=[]`；证据 `docs/evidence/xiaoxi-auto-cheer-20261231/`（README、report.json、1 张实机截图） |
| 全量回归 / 构建 | `npm test` **99 文件 / 870 项通过**；`npm run build`（`vue-tsc --noEmit && vite build`）exit 0（13.39s）；`vue-tsc --noEmit` 单跑 exit 0 |

说明：本补充仅新增无头验收脚本与证据，未改业务代码；未测 Firefox/Safari/真机；未提交/推送。

## 2026-12-31 23:36～23:52 运动休闲动作自然度与过渡动画

| 项目 | 结果 |
| --- | --- |
| 节奏调整 | 一轮仍 5600ms（均值 700ms/帧），逐帧时长 `[550,550,1050,550,750,850,800,500]`；补水/拉伸关键帧停留更久，起手收势更快 |
| 过渡动画 | 帧间 200ms 缓动交叉淡化；第 0 帧从当前穿搭待机帧淡入；末帧最后 180ms 淡出回穿搭待机帧；3200ms 周期轻呼吸（约 0.8px 纵移 + <1% 缩放）；`reducedMotion` 关闭混合/呼吸；阴影只画一次 |
| 资源清单 | `manifest.json` 1.2.0：`frameDurationsMs`、`transitionMs:200`、`exitMs:180`、`breathPeriodMs:3200`、`breathAmplitude:0.01`；雪碧图/单帧 PNG 未改 |
| 定向单测 | `xiaoxiSportRelax` 9 + `useXiaoXiPet` 21（2 文件 30 项）通过 |
| 全量单测 | Vitest **99 文件 / 871 项通过**（本次一次通过） |
| 类型检查 / 构建 | `vue-tsc --noEmit` exit 0；`vite build` exit 0（14.30s） |
| 实机验收 | `tests/e2e/xiaoxi_sport_relax_verify.mjs`（Edge headless 1280×720 + Vite dev + mock `/api`）`ALL_OK=true`、**27 项 checks 全 true**、`badResponses=[]`、`consoleErrors=[]` |
| 手动时序/过渡 | 帧序仅 `0..7`；完整帧间隔 `551,1052,551,751,852,802`ms（期望 `550,1050,550,750,850,800`ms）；交叉淡化层 133 次；呼吸缩放采样 155 个；5.6s 自动退出，恢复穿搭 |
| 预设路径 | `sport_relax` 预设同样仅 `0..7`、130 次交叉淡化、完整帧间隔 `551,1052,551,751,852,801`ms；预设自动回 auto、`activity=none`、无通用动作图、恢复穿搭 |
| 回归 | `xiaoxi_outfit_no_bleed_verify.mjs` 复跑 `ALL_OK=true`（7 阶段、0 旧 rig、0 错误） |
| 证据 | `docs/evidence/xiaoxi-sport-relax-20261231/`（README、report.json、3 张截图、逐帧时长 GIF、联系表、源图副本） |

说明：仅 8 张关键帧，过渡采用交叉淡化 + 轻呼吸 + 缓动，未生成中间帧；尺寸/对齐沿用上一版；未测 Firefox/Safari/真机；未改后端/数据库/权限/评分；未提交。

## 2026-12-31 23:45～23:58 小析「元气应援」一次播放并放慢

| 检查 | 结果 |
| --- | --- |
| 帧节奏 | `XIAO_XI_CHEER_FRAME_MS = 180`（原 110ms）；8 帧一轮约 1.44s |
| 预设行为 | 元气应援预设按 `{loop:false}` 只播一轮，结束后 `framePreset=auto`、localStorage 清空；3.6s 后回当前穿搭 bitmap；其他预设循环行为不变 |
| 单测 | 定向 4 文件 115 项通过：`actions` 4、`xiaoxiFrames64` 6、`useXiaoXiPet` 22、`XiaoXiAssistant` 83 |
| 类型检查 / 构建 | `vue-tsc --noEmit` exit 0；`vite build` exit 0（32.79s） |
| 预设 E2E | `tests/e2e/xiaoxi_preset_walk_verify.mjs` 5 项检查全 true；cheer 帧序 `0..7` 仅一轮、约 1.27s、无第二轮、`preset=null`、回当前穿搭；wave 使用当前穿搭 `review` 的 `wave-strip` 循环；0 错误 |
| 自动应援 E2E | `tests/e2e/xiaoxi_auto_cheer_verify.mjs` `allOk=true`；8 帧 span 1436ms、`bitmapAfter=167`、`idleReached=true`、无二次绘制 |
| 证据 | `docs/evidence/xiaoxi-preset-walk-20261231/`、`docs/evidence/xiaoxi-cheer-demo-20261231/`（`cheer-once.gif` + README） |

说明：未改后端/数据库/权限/评分；仅 Edge headless；未提交/推送。

## 2026-12-31 23:49～23:58 小析招手状态模型/服装与所选穿搭一致

| 检查 | 结果 |
| --- | --- |
| 脚本 / 环境 | `tests/e2e/xiaoxi_wave_outfit_size_verify.mjs`（Edge headless 1280×720 + Vite dev + mock `/api`）：`allOk=true`、`badResponses=[]`、`consoleErrors=[]` |
| 4 套穿搭来源 | sport→sport、casual→training、study→review、rest→rest；均绘制当前穿搭 `wave-strip.webp`，8 帧完整 `sx=0/200/…/1400`，`/pet/actions/wave.png` 绘制 0 次、请求 0 次 |
| 几何一致性 | 待机与招手使用同一 200×200 源格、128×128 目标尺寸、底部中心锚点与脚底基线 y=708；待机呼吸亚像素高度差 ≤0.7px；像素包围盒高度比 sport 0.929 / training 0.893 / review 0.938 / rest 0.946 |
| 自动悬停回归 | `xiaoxi_action_stop_verify.mjs` 复跑 `allOk=true`；招手源 `/pet/wave/sport/wave-strip.webp`（8 帧 0→7 一圈约 949ms）后回穿搭待机，无重播、无通用招手图 |
| 定向单测 / 全量 / 构建 | 定向 6 文件 146 项通过；全量 Vitest **99 文件 / 871 项通过**；`npm run build` exit 0（18.00s） |
| 证据 | `docs/evidence/xiaoxi-wave-outfit-size-20261231/`（README、report.json、4 张实机截图）；`docs/evidence/xiaoxi-action-stop-20261231/` 已同步 |

说明：仅改可见画布招手绘制（模型/服装跟随所选穿搭）与无头验收脚本/证据；未改后端/数据库/权限/评分/AI 抽屉布局；未测 Firefox/Safari/真机；未提交/推送。

## 2027-01-01 00:20～00:32 小析「元气应援」花球版 8 帧接入行动流库 cheer

| 检查 | 结果 |
| --- | --- |
| 素材复制 | 源 `小析_元气应援_花球点赞挥手_8帧_1536x448_透明底.png`（761,885 B，SHA-256 `4bbf0700c79a…`）→ `frontend/public/characters/xiaoxi/actions/cheer_8f.png`；1536×448 RGBA、8 格 192×448；源/目标/`dist` 哈希一致 |
| 行动流注册 | `xiaoxiActionFlow.ts` 新增 `cheer`（元气应援，192×448/8 帧/8fps/`loop:true`/锚点 0.5,1.0）；库内 6 条；`loadXiaoXiActionImages` 校验 1536×448；循环时长 null、帧号 8 帧回绕 |
| 穿搭路由 | 运动装 cheer → `actionSprite 'cheer'` 8 帧（替换 happy 4 帧）；休息装保持整段图；训练/复习装程序化；`XiaoXiAssistant` 收边豁免加入行动流进行中（`actionState!=='idle'`） |
| 行动流 E2E | `xiaoxi_action_flow_verify.mjs` `allOk=true`：6 条全过；cheer 1.75s 内 105 次绘制、完整 `0→192→…→1344→0` 回绕、动作锁拒绝、`stop()` 回 idle 且可复播；10 张资源 200、0 404、0 console error |
| 自动应援 E2E | `xiaoxi_auto_cheer_verify.mjs` `allOk=true`：运动装源 `cheer_8f.png`，帧序 `0→7` 一轮、1436ms（8×180ms），随后回 Bitmap、`overlayAction=idle`，无重复绘制 |
| 单测 / 全量 / 构建 | 定向 4 文件 123 项；全量 Vitest **100 文件 / 881 项**通过；`npm run build`（`vue-tsc --noEmit && vite build`）exit 0（15.91s） |
| 证据 | `docs/evidence/xiaoxi-action-flow-20261231/`（6 条 summary、`live-cheer-playing.png`、README）；`docs/evidence/xiaoxi-auto-cheer-20261231/`（README/report/截图已更新为 `cheer_8f.png`） |

说明：同时同步 `wave.outfitSprites`（4 套 wave 变体）相关测试断言/资源检查；未改后端/数据库/权限/评分/AI 抽屉布局；未测 Firefox/Safari/真机；未提交/推送。

## 2027-01-01 00:24～00:38 小析 wave 行动流按 4 套服装绑定 8 帧透明底变体

| 检查 | 结果 |
| --- | --- |
| 素材复制 | 4 张 1536×448 RGBA PNG → `frontend/public/characters/xiaoxi/actions/wave_{sport,training,review,rest}_8f.png`；源/目标 SHA-256 一致 |
| 配置绑定 | `xiaoxiActionFlow.wave.outfitSprites` 四套映射；统一 `horizontal / 192×448 / 8 帧 / 8fps / loop:false / anchor {0.5,1.0}` |
| 穿搭映射 | `resolveXiaoXiFixedActionSource(packId, 'wave')` 四套均返回 `{ type:'actionSprite', spriteId:'wave', frameCount:8 }`；training/review 不再程序化 |
| 图片选择 | `resolveLoadedXiaoXiActionImage` 按 outfit 命中变体；未命中/缺图回退基础图；新增 2 项单测 |
| 配置/映射单测 | `xiaoxiActionFlow.test.ts` 9 项、`xiaoxiOutfitActionFx.test.ts` 10 项、`xiaoxiActionRendererImages.test.ts` 2 项、`xiaoxiActionFlowMachine.test.ts` 10 项、`actions.test.ts` 4 项，共 35 项通过 |
| 类型检查 / 构建 | `vue-tsc --noEmit` exit 0；`vite build` exit 0（16.13s）；`dist` 中 4 张变体哈希与源一致 |
| 行动流绑定 E2E | `xiaoxi_wave_outfit_size_verify.mjs` `allOk=true`：4 套分别绘制自己的 `wave_<pack>_8f.png`，帧序 `0..1344`、源格 192×448，动作锁生效、`endedInIdle=true`、缩放一致、无其他服装变体、0 错误 |
| 关联 E2E | `xiaoxi_action_flow_verify.mjs`（10 资源/6 行动流）、`xiaoxi_action_stop_verify.mjs`（自动悬停 `wave_sport_8f.png` 一轮约 945ms）、`xiaoxi_preset_walk_verify.mjs`（rest 预设 `wave_rest_8f.png` 循环、cheer 一次回 auto）均通过 |
| 证据 | `docs/evidence/xiaoxi-wave-outfit-size-20261231/`（README、report.json、4 张实机截图） |

说明：本次未改后端/数据库/权限/评分；仅 Edge headless 验证；未提交/推送。

## 2027-01-01 00:30～01:05 运动休闲 40 帧连贯动画（RIFE 补间 + 举臂侧倾 + 去白边）

| 项目 | 结果 |
| --- | --- |
| 问题定位 | 8 帧关键帧跨度过大；素材白底残留半透明白边 309–480 px/帧（穿搭 0–17）；非休息装走程序化轻呼吸+水滴（idle↔lifted_4 跳变）；交叉淡化/穿搭垫底造成叠影与白影 |
| 素材处理 | 8 关键帧边缘去污（semiWhite 0–32）；Practical-RIFE 4.26 补间 `0→1/1→2/2→3/3→4/4→7`（4/4/4/5/6 帧）；移除 3→4 半透明落地瓶；删除 5/6 帧，改为帧 4 角色绕脚底 ±8° 侧倾 11 帧（水瓶固定）；40 帧 / 5600ms，8×5、2688×1890、336×378 |
| 运行时素材 | `frontend/public/assets/relax/xiaoxi_relax_anim_sheet.webp`（749,534 B，SHA-256 `738ae4bd0c82…`）；`manifest.json` 2.0.0；关键帧 PNG/关键帧图保留；`manifest_keyframes.json` 与运行时 manifest 分离 |
| 运行时代码 | 40 帧顺序状态机（逐帧 65–1050ms）；Canvas 单帧全不透明绘制，无交叉淡化/穿搭垫底/呼吸；所有穿搭统一使用 40 帧喝水/拉伸动画，播完自动退出并恢复穿搭 |
| 白边校验 | 关键帧 semiWhite ≤32；动画帧最大 96（仅水滴/瓶口高光）；E2E 记录 `minAlpha=1`、`noCrossfade=true`、`noOutfitUnderlay=true` |
| 定向单测 | `xiaoxiSportRelax` 8 项通过 |
| 全量单测 | Vitest **102 文件 / 887 项通过** |
| 类型检查 / 构建 | `vue-tsc --noEmit` exit 0；`vite build` exit 0（19.75s） |
| 实机验收 | `tests/e2e/xiaoxi_sport_relax_verify.mjs`（Edge headless 1280×720 + Vite dev + mock `/api`）`ALL_OK=true`、**27 项 checks 全 true**、`badResponses=[]`、`consoleErrors=[]` |
| 手动 / 预设时序 | 手动：帧序严格 `0..39` 一轮、完整帧间隔与 manifest 逐帧时长一致（均值 119ms）、5.6s 自动退出、恢复 1600×800 穿搭；预设：同样 `0..39` 一轮、自动清回 `auto`、`activity=none` |
| 兼容回归 | `xiaoxi_outfit_no_bleed_verify.mjs` `ALL_OK=true`；`xiaoxi_calm_sleep_relax_size_verify.mjs` `allOk=true` |
| 证据 | `docs/evidence/xiaoxi-sport-relax-20261231/`（README、report.json、3 张截图、anim/ 40 帧 PNG + 关键帧图、preview GIF/联系表、tools 合成脚本、source 源图） |

说明：喝水/拉伸原素材只有休息装一套，所有穿搭运动休闲期间临时使用休息装动画、播完恢复当前穿搭；若必须保持当前穿搭需另补动作素材。GIF 预览因 10ms 精度与相邻重复帧合并为 38 帧/约 5480ms，运行时按 manifest 精确 5600ms。仅 Edge headless；未改后端/数据库/权限/评分；未提交。
## 2027-01-01 00:42～00:56 小析自动散步期间自主动作（无需人工干预）

| 检查 | 结果 |
| --- | --- |
| 自动动作规则单测 | `frontend/src/pet/__tests__/xiaoxiAutoActions.test.ts` 3 项通过（仅 loop:false 候选、最近 2 条不重复、8–20s 安静期） |
| 组合式单测 | `useXiaoXiPet.test.ts` 23 项通过（含新增“安静期 8000ms 自动抽动作 → 原地暂停散步 → 800ms 播完恢复行走”）；`actions.test.ts` 4 项；`XiaoXiAssistant.test.ts` 83 项 |
| 类型检查 / 构建 | `npx vue-tsc --noEmit` exit 0；`npm run build` exit 0（35.34s） |
| 实机 E2E | `node tests/e2e/xiaoxi_pet_auto_behavior_verify.mjs` `allOk=true`：无人工交互自动巡逻行走（x 273–1324）→ 自动动作 `happy` 746ms、3 个不同 Canvas 动作帧 → 动作期间 `patrolState=idle`、x 稳定 ≤2px → 播完回 idle 恢复行走；0 pageerror |
| 证据 | `docs/evidence/xiaoxi-auto-behavior-20270101/`（README、report.json、auto-action-playing.png） |

说明：复用现有前端行动流接口 `playAction()`/`tickActionFlow()`，未新增/修改后端 API、数据库、权限、评分与 AI 抽屉布局，未新增依赖；仅 Edge headless 验证；未提交/推送。

补充：全量 Vitest 102 文件 887 项中 101 文件 886 项通过，唯一超时的 `src/__tests__/router.test.ts` 单独复跑 9 项全部通过（高并发资源占用，与本次改动无关）。

## 2027-01-01 00:46～01:09 小析运动休闲/睡觉资源帧与「安静陪伴」大小风格一致性检查

| 检查 | 结果 |
| --- | --- |
| 静态对比（资源帧完整性/大小/风格） | `python docs/evidence/xiaoxi-calm-sleep-relax-20270101/compare_calm_sleep_relax.py` → `metrics.json` `allOk=true` 24 项：sleep/relax 8 帧单帧 PNG 与切格逐像素一致、无贴边裁切、底行 y=370；第 0 帧渲染内容高 sleep 112.62px（Δ−0.02）、relax 关键帧/40 帧补间首格 112.43px（Δ−0.21），对 calm 112.64px；剪影 IoU 0.8066/0.8570，调色板交集 0.7761/0.7841 |
| 实机一致性 E2E | `node tests/e2e/xiaoxi_calm_sleep_relax_size_verify.mjs` `allOk=true` 21 项：calm 62×112（呼吸 112–114）、relax 首帧 60×113、sleep 首帧 57×112；矩形 `1177,586,111,125` / `1181,594,103,116`；顶/底差 ≤1px、中心差 0.5px；实机 IoU 0.874/0.796、调色板 0.736/0.736；0 失败请求 / 0 console error |
| 睡觉 8 帧回归 E2E | `node tests/e2e/xiaoxi_sleep_verify.mjs`（前置穿搭已改 rest）13 项 checks 全 true、`ALL_OK=true`、0 错误 |
| 定向 Vitest | 8 文件 / 49 项通过（xiaoxiSleep 11、xiaoxiSportRelax 8、xiaoxiOutfits 9、xiaoxiOutfitActionFx 10、xiaoxiActionRendererImages 2、XiaoXiPetLiving 1、XiaoXiWardrobe 4、actions 4） |
| 类型检查 / 构建 | `npm run typecheck`（vue-tsc --noEmit）exit 0；`npm run build` exit 0（首次因并行构建同时清理 dist 报 ENOTEMPTY，重跑成功） |
| 证据 | `docs/evidence/xiaoxi-calm-sleep-relax-20270101/`（README、compare_calm_sleep_relax.py、metrics.json、compare-calm-sleep-relax.png、e2e/report.json、5 张实机截图） |

说明：未修改任何源码、绘制比例或资源图片；仅新增验收脚本并修正 `xiaoxi_sleep_verify.mjs` 的休息装前置。观察项：40 帧补间图 stretch-lean 帧（23–26、28–31）鞋底低于基线 2–5 行（画布 ≤1.7px，无裁切）；运动休闲 40 帧动画为所有穿搭共用休息装素材（同期改动取舍）；sleep 矩形取整致脚底比 calm 高约 0.6px。仅 Edge headless 1280×720 DPR=1；未提交/推送。


### 2027-01-01 00:50～01:25 小析行动流画风/尺寸一致性审查与逐动作身高修复（Health Check）

- 结论：全局 1.09 绘制比例导致 happy/sad/angry_pout/cheer 站立身高与 idle 偏差 -5.3%～+7.9%；已改为逐动作 visualHeightRatio（按 PNG alpha 实测内容高推导），无头浏览器实测修复后六条行动流身高比全部 1.0088（+1px 量化）。
- 验证：vue-tsc 0、全量 Vitest 102 文件/887 项通过、build 0；xiaoxi_style_consistency_verify.mjs（新增）与 xiaoxi_action_flow_verify.mjs（六条 allOk）通过。证据 docs/evidence/xiaoxi-action-flow-20261231/style-consistency/。
- 观察：wave_8f 系列素材头身比偏 Q（裙装相对高 0.125 vs 0.32），素材层面需按底图重新生成；用户已生成「底图统一」新版卫衣招手 8 帧并接入 langcore-live2d-studio（本仓库未动素材）。

## 2027-01-01 01:33～01:40 小析「底图统一版」招手雪碧图替换 + 无头浏览器校验

- 被测对象：`frontend/public/characters/xiaoxi/actions/wave_{sport,training,review,rest}_8f.png` 与 `wave_8f.png`（全部替换为底图统一版，与源逐字节一致）；`xiaoxiActionFlow.ts` wave `visualHeightRatio` 1.095→1.2437（新站立帧内容高 317/448）。
- 新素材静态 QA：1536×448 RGBA、四角 alpha=0、无裁边、全帧 y_max=447、高度 316–319（跨套极差 ≤1px）、脚部质心偏移（α≥128 加权、底 24px）0.62–0.96px ≤1.0。
- 无头浏览器校验（Edge headless 1280×720 + Vite dev + mock API，`tests/e2e/xiaoxi_wave_outfit_size_verify.mjs`）：**allOk=true**。四套逐一验证：按当前服装取对应变体（不串穿/不用旧图）、帧序 sx 0→192→…→1344 完整、播放一次回 idle、动作锁生效、缩放 0.355343 四套一致且匹配新比例、服务端 PNG f0 内容高 318/318/319/318（317±2，页内 canvas 回读舍入）、待机与招手帧画布 α>128 包围盒高 112–113px（差 ≤3px）、0 失败请求 / 0 console error。证据：`docs/evidence/xiaoxi-wave-unified-20270101/`（report.json、4 张截图、README）。
- 回归：`xiaoxiActionFlow.test.ts` 10 项通过；`npm run typecheck` exit 0；`npm run build` exit 0。

补充（2027-01-01 01:44）：经用户确认，旧版 360/364 招手素材备份、calm 归一化中间产物、旧版 e2e 证据目录及 Desktop/1 旧 QA 脚本与 xiaoxi_wave_8frames.jpg 已全部送入回收站清理；保留当前底图统一版 QA 证据（`_xiaoxi_wave_4pack_unified_*`、`docs/evidence/xiaoxi-wave-unified-20270101/`）。

### 2027-01-01 01:28～01:45 底图统一卫衣招手接入 + 无头浏览器校验（Health Check）

- wave_8f / wave_sport_8f 就地替换为底图统一版（QA 全绿，旧版备份在 evidence）；并行会话同期替换 training/review/rest 变体并把 wave ratio 定为 1.2437、单测同步。
- 无头校验：style_consistency 修复 idle 呼吸相位噪声（12 次采样取最大站立身高）后六条行动流身高比全 1.0088；action_flow 修复 cheer 过时 loop 期望后 allOk=true（exit 0）；XiaoXiPetLiving.test.ts mock 补 framePreset（并行新增 watch 所需）后全量 102 文件/887 项通过。vue-tsc 0、build 0、dist 字节一致。
- 校验脚本时序提示：idle 身高断言必须多采样（呼吸 ±2px）；行动流 e2e 的 flow 语义必须与 xiaoxiActionFlow.ts 的 loop 字段保持同步。

### 2027-01-01 01:51～02:00 摸摸头触碰触发修复 + 身高比例校准（Health Check）

- 根因：blinkSignal 被 repurpose 为摸头通道后，pointer.ts onHoverStart 的旧 triggerBlink 调用未清理（FAB @mouseenter 即触发摸头）；drawHeadpatFrame 无身高补偿（0.71×visualSize vs idle 0.88）。
- 修复：hover 移除 triggerBlink（pat 唯一触发源）；摸头比例走配置层 resolveXiaoXiHeadpatVisualHeightRatio（316→1.2476 / 317→1.2437，按实际命中穿搭素材解析）。
- 校验：xiaoxi_headpat_verify.mjs（新增）allOk=true——hover 不触发、双击播放、站立帧 114=idle、播完回 114、wave 1.0088、资源全 200、0 console error；全量 102 文件/890 项通过；tsc/build 0。
- 经验：repurpose 互动信号时必须 grep 全部旧调用点（triggerBlink 曾有 hover/双击两处）；自定义通道的绘制缩放必须挂到与行动流同一套内容占比基准（0.88×visualSize）。

### 2027-01-01 02:00～02:15 摸摸头按钮→花球问题修复（Health Check）

- 根因：interact('pet') 调 pet.react()（useMascotPet.react，经 ...base 展开暴露），override=react/happy → base.state=react/happy → rawFrame 返回 pom_cheer + resolveAction 返回 cheer（举花球），且未递增 blinkSignal，摸头动画未播放；pointer.ts pat() 同样残留 base.react()+playCues 抢占 headpat。
- 修复：pat() 只留 triggerBlink()+气泡；interact('pet') 的 pet.react()→pet.pat()；测试 data-pet-state 断言 react→idle。
- 校验：xiaoxi_headpat_button_verify.mjs（新增）allOk=true——action 全程 idle、摸头中段 138px>idle114、回 idle、资源全 200、0 console error；双击校验无回归；全量 102 文件/890 项通过；tsc/build 0。
- 经验：信号被 repurpose 后要 grep 所有旧消费点；react/happy 表情状态与 headpat 独立通道必须解耦，避免经 resolveAction 映射成 cheer 抢占。

### 2027-01-01 02:16～02:34 小析「运动休闲」侧向拉伸脚部穿模/抽搐修复（Health Check）

- 根因：旧 40 帧 `xiaoxi_relax_anim_sheet.webp` 的侧倾帧整身（含腿脚）绕脚底锚点 ±8° 旋转，80–125ms/帧；alpha 实测帧 23–26 右脚底边最低 y=373、帧 28–31 左脚底边最低 y=375（基线 y=370，越线最多 5px、越线像素最多 77 个），整身旋转叠加平移 → 脚部穿入阴影/地面并抖。
- 修复：切换到 8 帧干净关键帧 `xiaoxi_relax_sheet.png`（4×2、1344×756、单格 336×378、baselineY=370；`XIAO_XI_SPORT_RELAX_ASSET_VERSION='sport-relax-clean-v3-20270101'`、manifest 3.0.0）；一次性 8 帧时长 `[550,1050,750,700,600,650,700,600]` 合计 5600ms；`drawSportRelaxFrame` 单层全不透明绘制 + 受限 60fps 微动；侧倾改由干净关键帧 `relax_5/6.png` 承担，8 张关键帧 alpha 底边均严格 y=370，旧 40 帧整身旋转图不再请求/绘制。
- 校验：`tests/e2e/xiaoxi_relax_foot_fix_verify.mjs`（新增，Edge headless 1280×720）`allOk=true`（12/12）——只请求 clean-v3 sheet（200）、无旧 webp 请求/绘制；严格 0..7 单轮；停留 534/1052/752/701/601/651/701ms；117 次画布 alpha>128 采样底边最大向下偏差 0.857 CSS px（整像素栅格化），帧 5/6 脚底底边范围均 0px；0 console error/bad response。`xiaoxiSportRelax.test.ts` 9/9 通过；`vue-tsc --noEmit` exit 0；`npm run build` exit 0（28.12s，dist 含 894,018B sheet）。证据 `docs/evidence/xiaoxi-relax-foot-fix-20270101/`。
- 边界：仅 Edge headless；未改后端/数据库/评分/权限/AI 抽屉布局，未新增依赖，未提交。

### 2027-01-01 02:36～02:50 招手腿部朝向修复 + 校准重标定（Health Check）

- 根因：招手雪碧图 f2/f3/f4 腿部并拢偏右（脚底中心摆幅 1.5-2.7px），与其余帧自然分开站姿不一致；旧 anchorOffsetX 校准基于该错误标定（f4 -5.9），换新素材后过度补偿。
- 修复：用户 4 张修复素材就地替换 5 套 wave；校准参数按 THR=64 重新标定（锁定脚底中心，头部招手自然摆动保留），anchorOffsetY 统一 1.8。
- 校验：新增 xiaoxi_wave_jitter_verify.mjs 量化脚底摆幅 1.3→0.69px；身高一致性/行动流全链路回归通过；全量 103 文件/914 项、tsc/build 0。
- 经验：换素材后必须重新标定逐帧 anchorOffsetX（旧值基于旧素材的头部/腿部偏移）；校准标定用 THR=64 alpha 包围盒（与 pixel_audit.py 一致）；脚底是站立锚点应锁定，头部招手摆动是自然动画不应过度补偿。

### 2027-01-01 03:00～03:24 小析 Web 端内嵌桌宠 rAF / 渲染性能优化

| 项目 | 结果 |
| --- | --- |
| 定位 | 可见层为 Canvas（无 DOM background-position/布局抖动/双镜像）；真实开销：非可见态仍 rAF+整屏清屏、旧同步引擎空转、巡逻每帧 2 变量+transform 重复写、每帧读 window/DPR、relax dt 250ms 与 50ms 不一致、遗留 64 帧循环 setTimeout 切帧 |
| 改动文件 | `XiaoXiRigCanvas.vue`、`useXiaoXiPet.ts`、`PetCanvasRenderer.vue`（+ docs）；`walkController`/`placement`/原生左右帧未改 |
| 关键改动 | 抽屉/隐藏/收边/后台取消可见画布与旧同步引擎 rAF、只清屏一次，恢复时重启并重置时钟；`actionDtMs=50ms`；缓存视口/DPR；64 帧循环改 rAF+独立 50ms 累加器；巡逻 FAB 仅写变化的 CSS 变量/必要时 transform |
| 类型检查 / 构建 | `vue-tsc --noEmit` exit 0；`vite build` exit 0（10.21s） |
| 全量单测 | Vitest **103 文件 / 916 项通过**（含 PetCanvasRenderer 23、useXiaoXiPet 23） |
| E2E | `xiaoxi_walk_sync_verify` ALL_OK（首跑偶发 hover 截断，重跑通过）；`xiaoxi_outfit_no_bleed_verify` ALL_OK；`xiaoxi_action_layers_verify` allOk；`xiaoxi_outfits_verify` 通过 |
| 性能探针 | 待机/散步 DPR2 60fps、0 帧 >25ms、0 long task；散步 gbcr=0/LayoutCount=0、仅 300 次 `--xiaoxi-pet-x`/5s；4×CPU 降速 rAF 回调用时 317ms/5s（原 498ms）；抽屉/模拟后台 rAF=0、清屏/绘制=0，恢复后 180 次 rAF/1.5s、x 正常续走无跳变（探针已删） |
| 已知边界 | `xiaoxi_calm_sleep_relax_size_verify` 4 项失败源于前一轮待机/放松呼吸微动（绘制矩形小数/身高 114 vs 112），非本轮改动；`xiaoxi_once_patrol` 断言已废弃的 40 帧 relax/旧睡眠，已过时 |
| 边界 | 仅 Edge headless 1280×720；未改后端/数据库/权限/评分/AI 抽屉布局；未新增依赖；未推送 |

## 2027-01-01 14:20～14:52 小析动画过渡流畅度修复（R1–R5）

| 检查 | 结果 |
| --- | --- |
| 类型检查 | `vue-tsc --noEmit` exit 0 |
| 单元测试 | 全量 Vitest **103 文件 / 920 项通过**；构建 `npm run build` exit 0（11.18s） |
| R1 wave 交接 | 专项 E2E `waveHandoffAccepted` / `waveHandoffPlayed` / `waveHandoffNoTransitionReplay` / `waveHandoffNoSmoothingReset` 均 true |
| R2 放瓶/水瓶 | `relaxPlacementFourSteps` / `relaxPlacementFootAligned` / `relaxBottleFadeIn` / `relaxBottleFadeOut` / `relaxDirtyClearOnly` 均 true |
| R3 摸摸头/拎起/睡眠 | headpat 等待期 600ms 内不绘制、从 f0 起播、16 帧齐全、淡出 alpha 0.86→0.03；liftSway 150ms 衰减；sleep wake 帧无 settle 脉冲并回穿搭 |
| R4 平滑常数 | `ACTION_ANCHOR_SMOOTH_TAU_MS = 80` |
| R5 脏矩形 | `dirtyClearNotFullDuringMove` / `noGhostAtOldPosition` true，移动中无全屏清屏、旧位置无残影 |
| 专项 E2E | `tests/e2e/xiaoxi_transition_smoothness_verify.mjs` **20 项 checks 全 true**，`errors=[]`、`badResponses=[]` |
| 回归 E2E | `xiaoxi_headpat_verify` allOk；`xiaoxi_sleep_verify` ALL_OK；`xiaoxi_outfit_all_verify --relax` 20/20；`xiaoxi_outfit_no_bleed_verify` ALL_OK；`xiaoxi_wave_jitter_verify` allOk（脚底摆幅 0.50–0.51px）；`xiaoxi_action_layers_verify` allOk；`xiaoxi_action_flow_verify` allOk；`xiaoxi_walk_sync_verify` ALL_OK；`xiaoxi_outfit_all_verify` ALL_OK |
| 证据 | `docs/evidence/xiaoxi-transition-smoothness-20270101/report.json` |

说明：headpat 专项首跑因 sleep 分支误 clear 摸摸头导致摸头 0 帧，修正清除作用域后复跑通过；仅 Edge headless 1280×720；未改后端/数据库/权限/评分；未提交/推送。

## 2027-01-01 14:55～15:01 设置区「招呼」改用当前穿搭 wave 8 帧（修复压缩/大小不一致）

| 检查 | 结果 |
| --- | --- |
| 入口 | `XiaoXiAssistant.emotionActions` 首项 `neutral_wave` → `wave`；按钮标签仍「招呼」，hint「招手」 |
| 绑定 | 四套 `wave` 变体（`wave_{sport,training,review,rest}_8f.png`），192×448 / 8 帧 / 8fps，逐帧脚底/重心校准，`visualHeightRatio:1.2437` |
| 单测 | 4 文件 / 111 项通过；`XiaoXiAssistant.test.ts` 按钮 id 为 `['wave','happy','angry_pout','sad']` |
| 类型检查 / 构建 | `vue-tsc --noEmit` exit 0；`vite build` exit 0（14.64s） |
| 实机 E2E | `tests/e2e/xiaoxi_action_stop_verify.mjs` `allOk=true`：点击设置区「招呼」只绘制 `wave_sport_8f.png` 8 帧（`sx=0..1344`），约 1.09s 后回 idle，无二次绘制/无其他 action 素材，0 page error / 0 失败请求 |
| 证据 | `docs/evidence/xiaoxi-action-stop-20261231/report.json`、`README.md` |

说明：`neutral_wave` 仍保留供 chat neutral/surprised、自动动作、调试按钮内部使用；仅改设置区用户可见「招呼」入口；未改后端/数据库/权限/评分；未提交/推送。

## 2027-01-01 15:18～15:42 动画逻辑专项测试与悬停摸头/拖拽打断修复

| 检查 | 结果 |
| --- | --- |
| 悬停中双击摸头（鼠标不离开） | 16 帧全到齐（128 次绘制，约 2.15s 含收尾）；7 帧 alpha 0.86→0.03 淡出；摸头后 0 次 wave；回 idle；第二次双击仍完整 16 帧+淡出且 0 次 wave |
| 离开再悬停 | 重新触发 `wave_sport_8f.png` 8 帧一次（58 次绘制，约 0.95s）后回 idle |
| 悬停招手途中拖拽 | 拖拽/落点后 0 次 wave；落点后 109 次 outfit 绘制；回正旋转 0.0352→…→0（7 帧非零）；落点附近无旧位置残影；重悬停仍 8 帧招手一次 |
| 摸头途中拖拽 | 拎起后 0 次摸头/0 次 wave；落点后 93 次 outfit 绘制；回正 0.0341→…→0；无残影 |
| 表情按钮（招呼/开心/生气/难过） | 分别只播 `wave_sport_8f` 8 帧 / `happy_4f` 4 帧 / `angry_pout_4f` 4 帧 / `sad_4f` 4 帧一轮后回 idle；播放期间四按钮 disabled；连点第二下被动作锁拒绝 |
| 脏矩形（DPR=2） | 拖拽 360px 移动期间 0 次全屏清屏（最大局部 586,496 / 3,686,400 物理 px），旧位置无残影；resize 与页面隐藏/恢复各全屏清屏，隐藏时 alpha=0、恢复后无残影 |
| 新增 E2E | `tests/e2e/xiaoxi_hover_pat_drag_verify.mjs` 16/16 checks 全 true，`allOk=true`、`errors=[]`、`badResponses=[]` |
| 回归 | 全量 Vitest 103 文件/920 项；`vue-tsc` 0；`npm run build` 0（12.17s）；`xiaoxi_transition_smoothness_verify` 20/20；E2E 11 条全部 exit 0 |
| 证据 | `docs/evidence/xiaoxi-hover-pat-drag-20270101/`（report.json、README、截图）；`xiaoxi-transition-smoothness-20270101/` 已更新 |

说明：仅改 `XiaoXiRigCanvas.vue`；被摸头/拖拽打断的 auto 单次 `wave` 标记完成，摸头收尾可淡出、落点不再补播招手，显式「招手」预设不取消；未改后端/数据库/权限/评分；仅 Edge headless 1280×720；未提交/推送。

## 2027-01-01 16:20～16:50 小析行动流与转身帧节奏放慢

| 检查 | 结果 |
| --- | --- |
| 行动流节奏 | 4 帧情绪动作统一 4fps（250ms/帧，1000ms）；wave 6fps（约 1333ms + 110ms 过渡）；cheer 180ms/帧（约 1440ms）；与 `actions.ts` / `xiaoxiWardrobe` 同步 |
| 帧边界容差 | `actionFrame` / `resolveXiaoXiActionFrameIndex` / `PetCanvasRenderer` 增加 1e-9，消除 1000/6、1000/180 整帧边界少计一帧 |
| 自主转身 | 5 帧 540ms `[140,120,100,100,80]` → 720ms `[160,140,120,140,160]`；E2E 实测 `duration≈718ms` |
| 单测 | 定向 9 文件 / 176 项通过；全量 **104 文件 / 937 项通过** |
| 类型检查 / 构建 | `vue-tsc --noEmit` exit 0；`vite build` exit 0（15.56s） |
| E2E | `xiaoxi_action_flow_verify.mjs` allOk；`xiaoxi_action_stop_verify.mjs` allOk（设置区 wave 8 帧约 1.44s）；`xiaoxi_autonomy_interaction_verify.mjs` 37/37 |
| 证据 | `docs/evidence/xiaoxi-action-flow-20261231/`、`docs/evidence/xiaoxi-action-stop-20261231/`、`docs/evidence/xiaoxi-autonomy-interaction-20270101/` |

说明：走路帧保持 125ms/帧，与 100px/s、12.5px 步幅 1:1 联动；本轮只放慢行动流与 5 帧转身。未改素材规格、移动步速、后端/数据库/权限；仅 Edge headless；未提交/推送。

## 2027-01-01 16:18～16:55 小析画风统一（按穿搭头像/回复表情 + 训练装动作素材归一）

| 检查 | 结果 |
| --- | --- |
| 四套穿搭素材核对 | 待机/走路/转身/拎起均来自同一 `spritesheet_all.png`（身高 174–176、基线 189；屏上 112–113px 一致），无跨素材混用 |
| 按穿搭头像 | 16 张 512×512 RGBA 圆形徽章（`outfits/{sport,training,review,rest}/xiaoxi-{idle,happy,remind,rest}.png`，219–288KB，哈希互异，圆外 max alpha=0、四角 alpha=0）；训练/复习/休息装绑定各自头像，运动装沿用 `xiaoxi-*.png` q7 |
| 回复表情头像 | `XiaoXiReplyFace` 改为当前穿搭四态头像（happy→happy / angry→remind / sad→rest / neutral·surprised→idle），保留情绪标记与强度动效；聊天自动换装后按新穿搭取头像 |
| 训练装挥手归一 | `wave_training_8f.png` kx=1.1086/ky=1.016：头肩宽 148.9→165.0、站立高 312–314→317–319、均色 175/178/167→182/186/175；脚底中心最大漂移 0.77px、底边不变 |
| 训练装摸头归一 | `headpat_training.png` kx=1.0976/ky=1.0064：头肩宽 127.2→140.1、站立高 314→316、均色 180/180/168→182/186/175；脚底中心最大漂移 0.90px、底边不变 |
| 新增专项 E2E | `tests/e2e/xiaoxi_style_unify_verify.mjs` **22/22 checks 全 true**：四套穿搭问候/品牌/回复头像 src 正确、512×512、无其他穿搭头像串入、本穿搭请求 200；训练装招手/摸头只用 `wave_training_8f` / `headpat_training` |
| 单测 / 类型 / 构建 | 定向 4 文件 108 项通过；全量 **104 文件 / 937 项通过**；`vue-tsc --noEmit` exit 0；`npm run build` exit 0（9.57s） |
| 回归 E2E | `xiaoxi_avatar_unify_verify` 11/11、`xiaoxi_wave_jitter_verify` allOk、`xiaoxi_headpat_verify` allOk、`xiaoxi_action_layers_verify` ok、`xiaoxi_style_consistency_verify`、`xiaoxi_outfit_no_bleed_verify` ALL_OK、`xiaoxi_outfit_all_verify --relax` ALL_OK |
| 证据 | `docs/evidence/xiaoxi-style-unify-20270101/`（README、report.json、头像/素材归一报告、预览与截图、before/ 原图） |

说明：本轮统一了“按当前穿搭的头像/回复表情 + 训练装动作素材体质/配色”；非运动装开心/生气/难过/应援专属动作帧与 DOM 降级层旧立绘仍需新素材，未改后端/数据库/权限/评分；仅 Edge headless 1280×720；未提交/推送。

## 2027-01-01 19:20～19:32 工作区检查与已知问题修复（未提交）

- 问题 1：`frontend/src/config/xiaoxiOutfits.ts` 的 JSDoc 注释含 `turn_r2l_*/turn_l2r_*`，其中 `*/` 提前闭合块注释，`vue-tsc --noEmit` 与 `npm run build` 报 TS1127/TS1434/TS1109/TS1161；改为 `turn_r2l_1..5 / turn_l2r_1..5` 后恢复编译。
- 问题 2：`frontend/src/__tests__/router.test.ts` 已登录重定向用例在全量并行冷启动时 30s 超时；预热 `AppLayout`/各角色首页/403/404 组件并显式 60s 用例预算后，全量并行不再超时。
- 验证：`npm run typecheck` exit 0；`npm run build` exit 0；前端全量 Vitest 105 文件 / 964 项通过；后端 AmapPagingTest、ExtV2IntegrationTest、ExtAssistantIntegrationTest exit 0。仅改前端注释与单测，未改业务逻辑。

### 补充：五帧转身与贴边起步测试同步（2027-01-01 19:35）

- `xiaoxiOutfits.test.ts` 同步 `turn_r2l_1..5` / `turn_l2r_1..5` 为合法转身帧键；`xiaoxiAutonomy.test.ts`、`useMascotPet.test.ts`、`useXiaoXiPet.test.ts` 同步“贴边起步直接朝内侧走”与五帧 `turn_r2l_*` / `turn_l2r_*` 断言。
- 相关测试集 22 文件 / 298 项通过；未改业务逻辑（仅注释与测试）。

## 2027-01-01 20:30～20:40 小析 P0 动作接入验收（未提交）

- 8 张 P0 PNG 存在且尺寸/透明通道校验通过；`xiaoxiActionFlow.ts` 覆盖四套穿搭 remind（4×2/336×378/8 帧/F3 220ms）与 waveTransition（2×1/192×448/F0、F1 各 110ms）；`XiaoXiRigCanvas.vue` 按穿搭预加载缓存、绘制 remind/wave 过渡、加载失败回退原图/待机，并保留换装清理。
- 修复 `drawExtraSheet()` 缺少贴地柔和阴影导致 remind 与 wave 过渡窗口阴影闪断；补绘与其他动作一致的椭圆阴影并复位绘制状态。
- 验证：前端 4 文件 62 项相关单测通过；typecheck/build 通过；Edge headless 实机 `docs/evidence/xiaoxi-p0-actions-20270101/verify.mjs` 79/79 通过（四套穿搭帧序/切片/时长/脚底锚点/缩放/单层绘制/无串图/无 console error）。

## 2027-01-02 00:25 体质画像五维素质分布雷达画像（五角图，未提交）

- 改动：新增 `frontend/src/utils/growthProfileChart.ts`（维度得分均值、radar-only 模式、雷达 option、描述/数据表/标题/aria）；`frontend/src/components/EChart.vue` 按需注册 `RadarChart`；`frontend/src/views/student/StudentGrowthProfile.vue` 在「五个维度」区新增「素质分布画像」雷达卡片（全未测走空态）。仅前端展示层，未改后端/数据库/依赖。
- 单测：新增 `growthProfileChart.test.ts` 14 项、`StudentGrowthProfile.test.ts` 3 项；`AdminAnalyticsExport.test.ts` 的 `echarts/charts` mock 补 `RadarChart`。定向 Vitest 3 文件 22/22 通过。全量 `npm test`（并行会话同时编辑）出现 2 个无关失败文件：`StudentExtTraining.test.ts`（并发抖动，单跑 6/6 通过）、`XiaoXiAssistant.test.ts`（散步位置断言 flaky）。
- `npm run typecheck` exit 0；`npm run build` exit 0。
- 实机验收：`node docs/evidence/growth-profile-radar-20270101/verify.mjs`（真实前后端 + Edge headless，1440×1000，student_a）**ALL_OK 15/15**：真实数据 2/5 维已测雷达（速度 80 / 爆发力 90，其余三轴「未测」）、路由 mock 五维齐全闭合五角雷达（80/90/68/74/61）、全未测空态「暂无可绘制评分的维度」、数据表未测维度标「未测」且证据列「—」、无页面异常、无控制台报错（排除登录前 401）。产物：`report.json`、`profile-radar-partial.png`、`profile-radar-full.png`、`profile-radar-partial-data-table.png`、`profile-radar-empty.png`、`README.md`。

## 2027-01-02 00:35～00:50 体质画像按国标 GB_2014 v1 评分验收（student_a 补全测试项，未提交）

- 数据补全（真实 API）：admin 维护 user 4 为 MALE/UG1 → teacher1 建批次 9902 → 建 test 9903（UG1_M，GB_2014 v1）→ 录入 8 项（身高 175 / 体重 68 → BMI 22.2；肺活量 4100→76；50 米 8.0→70；坐位体前屈 15.2→76；立定跳远 205→50；引体向上 12→68；1000 米 240→72）→ 评分 → 报告 5 → 复核 → 发布：总分 74.2 及格、revision 1、PUBLISHED。
- 修复：`GrowthProfileService.buildProfile` 同维度多条映射去重（`builtDimensionCodes`）。修复前 `strengthItems` = `vital_capacity, vital_capacity, sit_reach`，修复后 = `vital_capacity, sit_reach`；`focusCandidates` = `jump`。
- 后端：`-Dtest=GrowthDimensionMappingIntegrationTest,GrowthIntegrationTest test`（00:41:54–00:42:41，当前源码含上述修复）→ `GrowthDimensionMappingIntegrationTest` 3/3、`GrowthIntegrationTest` 20/20，0 失败 0 错误。
- 真实接口：`node docs/evidence/growth-profile-gb2014-20270102/verify.mjs` → **ALL_OK 24/24**（`report.json`；含权重合计 1.00、Σ加权贡献 = 74.2、五维全 MEASURED、维度均值 70/50/74/76/68、优势/薄弱去重、情景模拟 50 米 7.9 → 72 分/总分 74.6/+0.4 且 persisted=false、模拟后画像仍 74.2）。
- 页面：Edge headless 1440×1000 实机（`shot.mjs`，真实前端 5173 + 后端 18080，student_a）→ 整页正常：规则 GB_2014 v1、分组 UG1_M、总分 74.2、五维雷达 70/50/74/76/68 满分五角、维度卡全「已测」、无 DEMO 徽标、`consoleErrors=[]`（排除登录前 401）。
- 未跑：后端全量 `mvnw test`、前端 `npm run typecheck`/`npm test`/`npm run build`（本轮未改前端代码，沿用 00:25 雷达条目的通过结论）。
