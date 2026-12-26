# 测试记录

> **冻结时点（commit `a0f2cc9`，2026-12-27 02:18:06；非最终工作区冻结，post-freeze 并行改动待 H-04c）**：**H-04c 审计（integrator，02:36）**：post-freeze 工作区前端 32 文件 138 项、typecheck/build 通过；品牌 FitInsight；新增公告弹层/约束说明弹窗；H-02 的 30 张截图与 `browser-flow-latest.log` 为更名前旧品牌、尚未重跑；性能 02:21 报告 469.009 ms（含并行负载）、398.5 ms 为冻结时点独立日志、329.9 ms 历史；H-04c 未提交，均不作最终基线。H-04b 冻结前后端 17 类 155 项（02:14:03，46.876 s，`taskH-backend-full.log`/`docs/regression/20261227-0214/results.txt`，隔离库 `health_check_test_h01`）、前端 29 文件 124 项 + typecheck/build、`browser_flow.mjs` 25/25（02:04，传统主链路，未新增 V14/GB 新入口断言）全通过；H-03 文档数字/证据时点统一见 §47。**最新全量回归 §43** 2026-12-27 01:27（Asia/Shanghai）；**最新完整浏览器回归 §46** 2026-12-27 02:04。V14 / 39 张业务表；下方早期章节保留当时的环境与结果。

- 最早测试日期：2026-12-24
- 测试环境：Windows 11；JDK 17.0.17；Node v22.23.4 / npm 10.9.9；MySQL 8.0.45（开发库 `health_check`、测试库 `health_check_test` 均位于项目隔离实例 `127.0.0.1:3307`）；后端 `18080`（8080 被本机其他服务占用）；前端 `http://127.0.0.1:5173`；无头 Edge（Chromium）+ Playwright Core 1.66.1。
- 原则：以下“实际结果”均为本次真实运行输出/断言/截图，不将预期写成实测；所有姓名与成绩均为虚构演示数据。

> **历史状态说明（2026-12-26 21:57 第六/七轮更新，以下为该时点历史基线）**：本文早期章节为 2026-12-24/25 历史记录，其中的 V1～V5、`student_e`、134/32 等为历史时点信息，不代表当时基线。**当时基线**：Flyway **V13 / 38 张业务表**、后端 **151 项 / 16 测试类**（21:57 全量复跑通过）、前端 **24 文件 94 项**（20:23）、无头 Edge 串行：`aud_flow.mjs` **5 项**（20:23，§40）、`aud03_local.mjs` **4 场景**（20:31，§41，仅模型响应为本地 Mock）、`growth_flow.mjs` **19/19 项 / 13 步**（21:55，§42）、`analytics_flow.mjs` **10/10 项**（21:52，隔离测试库，§42）；性能 p95 329.9 ms 为 01:25 历史基准，未在该时点复测。**现行冻结时点基线见 §43/§46/§47（V1～V14/39 表、17 类 155 项、29 文件 124 项、`browser_flow` 25/25、00:53 独立日志 398.5 ms 为冻结时点证据、329.9 ms 为历史值；post-freeze 02:21 重跑 469.009 ms 未提交、待 H-04c）。**AUD-06 食物库写与 `llm-lookup` 已收敛 ADMIN（2026-12-26，§47）；AUD-09 已补 `analytics_flow.mjs`、更新 `growth_flow.mjs` 并写入本文件 §42。  
> **FR-06 A13～A17 状态（详见 `docs/FR-06_未完成功能需求与验收.md` 与 §42）**：A13～A15 已覆盖并由 13 项 `AnalyticsIntegrationTest` + 浏览器 E2E 验证；A16 当前范围已验收（跨批次趋势子项待 R04）；A17 已完成 CSV/PNG 下载、小样本/授权/筛选重载、390px 无溢出与无控制台异常；**当时（21:57）未完成**：物理打印/PDF、屏幕阅读器、灰度模拟、Firefox/Safari、真实手机、完整 `browser_flow.mjs` 回归、性能基准复测。其中完整 `browser_flow.mjs` 已于 2026-12-27 02:04 通过 25 步（§46；传统主链路，未新增 V14/GB 新入口断言）；物理打印/PDF、真实读屏、灰度、键盘全程、200%/跨浏览器仍未闭环，A17 仍为部分。不得把未执行项或历史 17/17 写成当前实测。
>
> **冻结时点与 post-freeze 说明（H-03，2026-12-27）**：本文件数字/证据以 2026-12-27 02:18 commit `a0f2cc9` 为冻结时点；其后并行会话有未提交改动（`AdminItems.vue`、`AdminRules.vue`、`AppLayout.vue`、`NotificationPanel.vue`、`format.ts` 等；性能 02:21 重跑 469.009 ms 的 `analytics-perf-5000.{json,md}`；另有品牌名 FitInsight/图 2-1 等并行改动），待 H-04c 复核，不代表最终冻结基线。
> **H-04c 待收口（post-freeze）**：当前工作区前端 **32 文件 138 项**、品牌 FitInsight、H-02 期间 30 张截图与 `browser-flow-latest.log` 为更名前旧品牌、性能 02:21 重跑 469.009 ms（含并行负载；`analytics-perf-5000.md` 已同步 469.0）；以上均未提交，待 H-04c 最终冻结，不得写成最终基线（正式冻结 commit 仍 `a0f2cc9`）。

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

- 本轮运行于冻结前工作区（commit `bdc453e` 加并行会话未提交的 `AppLayout.vue`/`EChart.vue`/`main.css` 改动）；该前端代码此后未再变，并已随 H-04b 冻结提交 `a0f2cc9`（2026-12-27 02:18:06）入库；H-04b 未重跑 `browser_flow.mjs`，本节为冻结前最后一次完整浏览器实测。
- 25 步脚本覆盖传统体测主链路，未新增 V14 通知、账号 CSV 导入、国标样例导出、GB_2014 页面等新入口的浏览器断言；这些由相应集成/前端测试及定向 UI 证据覆盖，不能写成 `browser_flow` 已覆盖全部新增功能。**H-04c 补注（2026-12-27）**：本节 30 张截图与 `browser-flow-latest.log` 为更名前（FitInsight）旧品牌；post-freeze 工作区前端 32/138，尚未重跑 `browser_flow`；待 H-04c。
- 本轮未重跑后端、前端、性能基准或外部模型；H-04b 冻结前另跑后端 155 项（02:14:03，`taskH-backend-full.log`）与前端 typecheck/Vitest 29 文件 124 项/build（`docs/regression/20261227-0214/results.txt`），均通过，见 §47。H-03 全量文档数字同步已完成（§47）。


### 47. H-03 文档数字与证据时点冻结（2026-12-27 02:37，Asia/Shanghai；仅文档）

按 task-2/H-03 执行全量文档数字、状态与证据时点统一；**未改代码、迁移、测试、证据文件或论文图形，未运行 Maven/Vitest/构建/浏览器/性能/真实模型**。冻结时点为 commit `a0f2cc9`（2026-12-27 02:18:06，49 files）；**该 commit 不是最终工作区冻结**，其后并行会话未提交改动（`AdminItems.vue`、`AdminRules.vue`、`AppLayout.vue`、`NotificationPanel.vue`、`format.ts` 等；性能 02:21 重跑 469.009 ms 的 `analytics-perf-5000.{json,md}`；以及 EXAM-04 公告弹层新需求、品牌名/图 2-1 等）待 H-04c 复核，不代表最终冻结基线。

**冻结时点基线**（与 `docs/需求实现文档.md` §1/§7.3、`docs/progress.md` §68 一致）：
- V1～V14 / 39 张业务表 / 26 Controller / 147 条唯一路径（146 映射注解）/ `views` 41 个 `.vue`（38 页面 + 3 嵌入组件）。
- 后端 17 类 155 项：H-01 01:25:21（42.921 s）；H-04b 冻结前 02:14:03（46.876 s，隔离库 `health_check_test_h01`；`taskH-backend-full.log`、`docs/regression/20261227-0214/results.txt`）。
- 前端 29 文件 124 项 + typecheck/build：H-01 01:25 批次；H-04b 冻结前 typecheck 24.9 s / Vitest 31.4 s / build 17.0 s（`docs/regression/20261227-0214/results.txt`）。
- `browser_flow.mjs` 25/25（2026-12-27 02:04，退出码 0，无未预期控制台/页面错误；`docs/evidence/browser-flow-latest.log` 已入库）。**边界**：传统体测主链路；未新增 V14 通知、账号 CSV 导入、国标样例导出、GB_2014 页面等新入口断言；H-04b 未重跑。
- 性能：冻结时点证据为 00:53 独立日志 worst p95 398.5 ms（`taskF-backend-test2.log`，已入库；`GB:GRADE` 398.5、`GB:CLASS` 364.5、教师 1,000 人大班 79.4；未更新落盘报告）；329.9 ms 为冻结提交内 12-26 01:25 历史报告；post-freeze 02:21 重跑 worst p95 469.009 ms（工作区 `analytics-perf-5000.{json,md}` 已更新为 469.0 ms，未提交、待 H-04c），不作冻结基线。
- 证据入库：`a0f2cc9` 时 `git ls-files docs/evidence` = **374**；`docs/regression/20261227-0122`、`docs/regression/20261227-0214` 与关键日志已 `git add -f` 入库；`.gitignore` 未改；`docs/evidence/res02-live/`（20 份 `glm-5.3-flash` 真实 MODEL 输出，未入库、无人工评分、权威套未定）、`tests/e2e/docs/`、`docs/evidence/a17/`（task-3 进行中，未入库/未合并验收）、task-4 新文件等未纳入冻结基线。
- 人工/边界：RES-01 工作簿 35 例（C01～C32 + S01～S03），人工签核 0 例；RES-02 基线套缺 20 MODEL、`res02-live/` 20 份未入库/权威套未定、人工双评 0 组；A17 仍部分（物理打印/PDF、真实读屏、灰度、键盘全程、200%/跨浏览器未闭环；task-3 产出为后续、不写成已验收）；EXAM-01/06 方案 B、AI-01/04/05/07 等决策项未实施（AI-01 如需新迁移应为 V15+）；V14/GB 新入口未进 browser_flow。

**文档同步**：README、`docs/需求实现文档.md`、`docs/未完成功能需求与实现路线.md`、`docs/FR-06_未完成功能需求与验收.md`、`docs/功能检查与不足点清单.md`、`docs/test-record.md`、`docs/论文图形集.md`、`docs/AI交接_未完成子任务清单_2026-12-27.md`、`docs/demo-script.md`、`docs/deployment.md`、`docs/architecture.md`、`docs/api.md`、`docs/04_综合提升平台AI提示词.md`、`docs/开题口径与剩余缺口深度调研分析.md`、`docs/剩余缺口落地影响面与RES-01用例计划.md`、`docs/fr06_execution_plan.md`、`docs/需求分析.md`、`docs/report-comparison-plan.md`、`docs/growth-delivery.md`、`docs/可行性研究与同类系统功能差距分析.md`、`docs/功能实现调研与需求分析及图形可视化优化研究.md`、`docs/UI问题修复变更说明_2026-12-27.md`、`docs/audit/2026-12-26-*.md`、`docs/progress.md` §68；历史章节保留并标注“历史时点/历史值”；`docs/evidence/**` 与 `docs/assets/thesis-figures/**` 未由 H-03 修改（并行会话对其的改动不属 H-03）；图 3-1 图内仍为 V1–V13/38 表，已标时点并列为重绘/图注待办。

**grep 核验**：旧数字/旧状态（151/16 类、24 文件 94 项、25 文件 103 项、140 路径、V13/38 表、329.9 ms 当前值、browser_flow 未重跑、无 Git 仓库、AI-01 需 V14 等）只余历史章节/历史快照/历史稿/审计记录/图 3-1 时点说明/图内文字等明确历史上下文；`30 组` 仅保留于任务书/历史目标与“至少 30 组”要求（RES-01 工作簿现为 35 例）及历史记录；`docs/evidence/fr06/analytics-perf-5000.{md,json}` 工作区已被 post-freeze 重跑更新为 469.0 ms，文档已注明冻结提交内为 329.9 ms 历史报告。

**H-04c 审计（integrator，02:36；不属 `a0f2cc9` 冻结基线）**：post-freeze 外部改动自洽；当前工作区前端 32 文件 138 项、typecheck/build 通过；新增公告弹层/品牌 FitInsight/约束说明弹窗；H-02 的 30 张截图与 browser-flow 日志为更名前旧品牌、尚未重跑；性能最新 02:21 报告 worst 469.009 ms（含并行负载；`analytics-perf-5000.md` 已同步 469.0），398.5 ms 为 `a0f2cc9` 冻结时点独立日志，329.9 ms 历史；正式冻结 commit 仍 `a0f2cc9`，H-04c 未提交。**以上均不作最终基线。**

**后续**：H-04c 收口 post-freeze（含 469.009 ms 复核、AdminItems/AdminRules/AppLayout/NotificationPanel/format 等、品牌/图 2-1、EXAM-04 公告弹层需求、H-02 旧品牌截图重跑）；task-3 A17 证据合并；RES-01/35 例人工核算与 RES-02 正式双评；图 3-1 重绘或时点图注、W5 其余图形与答辩材料；决策门控项。
