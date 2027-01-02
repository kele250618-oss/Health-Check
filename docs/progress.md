# 开发进度记录（docs/progress.md）

- 项目：基于大模型的体质健康测试系统设计与实现（FitInsight）
- 记录日期：2026-12-24
- 架构：Spring Boot 3.3.5（Java 17）+ Vue 3.5 / Vite 6 / TypeScript + MySQL 8.0
- 说明：Markdown 为设计来源，Word 为提交版；本次未运行 `build.ps1`，未覆盖两份原始 `.docx`。所有数据均为虚构演示数据。

## 一、实际运行环境

| 项 | 实际值 |
| --- | --- |
| OS | Windows 11（win32） |
| JDK | JDK 17.0.17（Maven / JAR 运行）；系统默认 `java` 为 25，仅作提示，不用于本项目运行 |
| Maven | 本机 Maven 3.9.4；已生成 Maven Wrapper 3.9.9（`backend/mvnw`、`mvnw.cmd`） |
| Node / npm | v22.23.4 / 10.9.9 |
| MySQL | MySQL 8.0.45。系统 3306 服务口令未知，未改动；使用与 `scripts/dev-mysql.ps1` 等价的手工命令初始化的项目隔离实例 `127.0.0.1:3307`（数据目录 `.runtime/mysql/data`）；该脚本随后在“实例已运行”路径下实测通过（SQL 初始化成功） |
| 后端运行端口 | 本地实测 `18080`（本机 8080 被其他服务占用）；`.env.example` 默认仍为 8080 |
| 前端运行端口 | `127.0.0.1:5173`，`frontend/.env.local` 将 `/api` 代理到 `http://127.0.0.1:18080` |
| 浏览器验证 | Playwright Core 1.66.1 + 本机 Microsoft Edge（无头 Chromium 内核） |

## 二、阶段完成情况总览

| 阶段 | 内容 | 状态 | 主要实测证据 |
| --- | --- | --- | --- |
| 环境与骨架 | 工具检查、隔离 MySQL、Maven/Vue 工程、Flyway 迁移、配置示例 | 已完成 | `backend/mvnw -v`、空库启动日志、`health_check` 表结构 |
| 第一阶段 | 打通前后端：登录、退出、CSRF、会话恢复、三角色首页与菜单、401/403 | 已完成 | `ApiIntegrationTest.stage1_*` 通过；浏览器步骤 1、2、6、8 通过 |
| 第二阶段 | 体测主流程：班级授权、规则版本、批次、逐条/CSV 录入、评分、复核、发布、更正、免测、补测、统计 | 已完成 | 后端 13 个接口集成用例通过（含 T01/T02/T03/T06）；浏览器步骤 4、5 通过 |
| 第三阶段 | 报告与可视化：统一报告接口、模板/模型适配、严格校验回退、教师预览门槛、学生拆解/历史对比/趋势/ECharts | 已完成（外部真实模型未调用） | `ReportGeneratorTest` 9 个通过；浏览器步骤 2、3、5、8 通过；截图 10–13、27–28 |
| 第四阶段 | 测试与部署交付：JUnit、前端测试、构建、空库全流程、浏览器 E2E、文档与配置示例 | 已完成 | 见下文“四、最终验证实际输出”；未验证项已单列 |

## 三、分阶段实施记录

### 阶段 0　环境与项目骨架

- 检查目录：初始仅有 `AGENTS.md`、`AI开发提示词.md`、两份任务文档（md/docx）与 `build.ps1`，无既有代码或 `docs/progress.md`。
- 本机 3306 MySQL 无法用已知口令连接，8080 端口被其他 Java 服务占用；未停止/修改任何既有服务。
- 初始化项目隔离 MySQL 实例：`.runtime/mysql/data`，`mysqld --initialize-insecure` 后启动于 `127.0.0.1:3307`，创建 `health_check`、`health_check_test` 与应用账号 `health_app`。
- 创建目录：`backend/`、`frontend/`、`docs/`、`data/demo/`、`scripts/`、`tests/e2e/`、`deploy/`；写入 `.gitignore`、`.env.example`、`.env`（仅本地，已忽略）。
- 后端 `pom.xml` 固定 Spring Boot 3.3.5、MyBatis 3.0.4、Commons CSV 1.11.0、MySQL Connector/J、Flyway + flyway-mysql、Spring Security、Validation、Lombok；生成 Maven Wrapper 3.9.9。
- 前端安装依赖并提交 `package-lock.json`（Vue 3.5.48、Vite 6.4.6、Element Plus 2.14.10、ECharts 5.6.0、Vitest 3.2.7 等）。

### 第一阶段　打通前后端（认证、会话与角色边界）

实现内容：

- 数据库迁移 `V1__core_schema.sql`、`V2__seed_demo.sql`：全部核心表、约束与虚构演示账号/班级/DEMO 规则/演示批次/建议白名单。
- 后端认证：`GET /api/v1/auth/csrf`、`GET /api/v1/auth/demo-accounts`、`POST /api/v1/sessions`、`GET /api/v1/me`、`DELETE /api/v1/sessions/current`；Spring Security 服务端会话、HttpOnly + SameSite=Lax Cookie、明文 CSRF 请求头校验、登录 `changeSessionId()` 与 CSRF 轮换、BCrypt 密码哈希；统一 401/403 JSON。
- 账号状态过滤器 `AccountStatusFilter`：账号被停用后，已有会话的下一次请求立即 401 `ACCOUNT_DISABLED`。
- 前端：登录页（演示账号卡片点击填入、空表单校验、错误口令提示、网络失败重试）、Pinia 认证 Store（登录/退出/刷新恢复/CSRF 刷新）、Axios 拦截器（自动附加 CSRF、403 `CSRF_INVALID` 刷新重试一次、401 统一处理、错误归一化）、Vue Router 角色守卫（未登录跳登录、越权跳 403）、三角色布局与菜单/首页骨架、403/404 页面。
- 首页数据：`GET /dashboard` 按角色返回真实 MySQL 统计；学生首页、教师首页、管理端治理台均已完成并对接真实接口。

实测：

- 冒烟：无 CSRF 登录 403 `CSRF_INVALID`；正确登录 200 并换发 JSESSIONID；`GET /me` 返回 MySQL 中的 `student_a / 学生甲 / STUDENT`。
- `ApiIntegrationTest.stage1_authenticationSessionAndRbac`：未登录 401、缺 CSRF 403、错误口令 401、三角色登录、会话恢复、`teacher2` 访问班级/批次 403、学生访问教学/管理接口 403、停用账号登录 401 与已登录会话失效 401、退出后 401、重新登录成功；全部通过。
- 浏览器：登录页、空表单校验、错误口令提示、三角色登录与退出均通过（截图 01、02、20、30、60）。

### 第二阶段　体测主流程

实现内容：

- 管理端：账号创建/启停；班级创建与编辑、学生归属（单班级约束）、教师授权/撤销；项目字典（被引用后单位锁定、不可停用）；规则草稿编辑、校验、启用、复制新版本；审计日志查询。规则校验覆盖区间连续性、重叠/空档、每段两位小数样例、单位一致、权重一致与分组权重合计 1.0000、正式配置完整性与引用合法性。
- 批次与测试：教师按授权班级创建批次（只能选已启用规则版本，模式由 `is_demo` 推导）；逐条录入（保存草稿/保存并计算评分）；CSV 模板下载、示例 CSV、预检与确认导入；评分引擎；复核；发布；关闭/开放批次；删除草稿；班级汇总与名单。
- CSV：表头强校验、行号按物理行（首数据行为第 2 行）、单位/精度/学生归属/项目归属/重复行（返回全部涉及行号）/已有草稿或发布成绩冲突检查；预检记录保存摘要与合法行，确认导入校验归属、批次、SHA-256、有效期；事务内锁定预检与测试，重复提交回放原结果。
- 评分：DEMO 规则与正式规则引擎（派生指标、加分、封顶、等级）；缺项/单位不符/精度/未知项目/规则空档重叠；先完整精度求和、最终 `HALF_UP` 保留 1 位小数；评分结果保存 `rule_id`、`points`、`contribution`。
- 复核/发布/更正：`expectedVersion` 与 `lock_version` 校验；发布事务行锁 + 唯一当前发布生成列索引；旧版归档并保留修订链；更正创建新修订草稿，不覆盖旧版；旧报告绑定旧修订。
- 免测：学生本人申请、教师授权班级审核/驳回、重新申请、可见范围限制、批准后阻止建档/录分/评分/复核/发布并调整应测与免测统计。
- 补测：`MAKEUP` 建档类型，关闭批次后仍可建档，发布时按同一发布事务替代当前版。
- 前端：教师首页（新建批次、指标、批次列表、流程引导）、批次工作台（名单/逐条录入/CSV 导入/免测审核四个页签）、评分复核页（拆解、原始值修改、报告预览/生成、复核对话框、发布确认、更正修订对话框、修订链、记录信息）；管理端账号、班级、项目、规则列表、规则编辑/校验/发布/复制、审计页。

实测（后端 `ApiIntegrationTest`，真实 MySQL 测试库，Flyway clean + migrate）：

- `t03_csvPreviewReportsRowErrorsAndDuplicateLineNumbers`：冲突 CSV 返回第 2 与第 4 行重复（`relatedRowNumbers=[2,4]`）、第 3 行单位 `m` 提示且禁止静默换算、第 5 行未知账号；无效预检提交 422 `PREVIEW_HAS_ERRORS`，不产生测试记录。
- `t03_importCommitIsIdempotentAndVerifiesDigestAndOwner`：摘要错误 409、非归属账号 403 `PREVIEW_FORBIDDEN`、未授权教师 403 `CLASS_FORBIDDEN`；首次提交新建 2 份草稿/4 行明细；重复提交 `replayed=true`，明细总数仍为 4。
- `t01_scoringBoundaryPersistsRuleIdAndContribution`：8.0 s + 205 cm → 86.0（80×0.40=32.0000、90×0.60=54.0000，数据库 `rule_id` 命中 `[8,9)` 与 `[200,+∞)`）；改 7.9 s → 90.0（36.0000+54.0000）；恢复 8.0 s 为 86.0；学生乙 7.9 s + 190 cm → 84.0。
- `t02_missingItemsUnitMismatchAndPrecisionGuards`：单位 `m`、8.001 精度、0 值均 422；仅录跑步保存草稿（总分空、`missingItems=[jump]`）；评分 422 `MISSING_ITEMS` 指出“立定跳远”，数据库总分为空且 results 无 0 分替代；复核 409、发布 409 `TEST_NOT_PUBLISHABLE`、报告 409；删除草稿 204。
- `t06_revisionDoesNotOverrideOldVersionBeforePublish`：新修订草稿/评分/复核阶段学生仍见旧版 86.0；旧报告仍绑定旧版。
- `t06_concurrentPublishOnlyOneSucceeds`：两个独立会话并发发布同一已复核修订，状态码为 200 与 409 `VERSION_CONFLICT`；新修订成为唯一当前发布版（90.0），旧版 `ARCHIVED` 且 `archivedAt` 非空；旧报告 `testId` 仍为旧版；重复发布 409；审计包含修订/发布/归档动作。
- `exemptionVisibilityClassStatsAndMakeup`：学生丙待审免测仅本人/授权教师/管理员可见；批准后应测 3−1=2、已测 2、待补测 0；关闭批次后 CSV 预检与常规建档 409 `BATCH_CLOSED`，补测建档/评分/报告/复核/发布成功；新增学生丁后最终统计总人数 4、免测 1、应测 3、已测 3、待补测 0；学生丁可见本人补测 80.0。
- `ruleGovernanceValidationVersioningAndFormalGate`：DEMO 规则校验通过（6 条样例、权重合计 1.0000）；启用版本修改 409 `RULE_SET_READONLY`；复制 v2 草稿后构造空档+权重 0.9 → 校验不通过、启用 422 `RULE_VALIDATION_FAILED`；修正后启用 v2，v1 保持 6 条不变；正式规则缺少 `formalConfig` → 校验列出 `FORMAL_CONFIG`、启用 422、草稿不能建批次（422 `RULE_SET_NOT_ENABLED`）；补全正式配置后启用并创建 FORMAL 批次成功。
- 浏览器：教师端 CSV 错误预检按行展示（截图 22）、合法预检与确认导入（23、24）、删除草稿恢复状态、逐条录入并评分 80.0（25、26）、报告回退预览（27）、复核并发布（28）、免测审核对话框（29）、未授权教师 403（30）。

### 第三阶段　报告与可视化

实现内容：

- 报告任务：`POST /tests/{id}/reports` 返回 `reportId`，异步执行（`reportTaskExecutor`）；默认关闭外部调用直接回退模板（`EXTERNAL_DISABLED`）；`GET /reports/{id}` 查询状态与内容；`GET /tests/{id}` 携带最新报告；旧报告在重新评分/修改录入值时置 `SUPERSEDED`。
- 模型适配器 `ConfigurableModelClient`（OpenAI 兼容 `/chat/completions`，超时/HTTP/空响应原因可区分，不记录密钥）。
- 严格校验 `ReportOutputValidator`：字段集合唯一、focus/strength 为本次项目、强弱排序、事实归属（禁止未知事实、必须覆盖 focus/strength 基础事实，可引用变化事实）、建议白名单与适用项目、摘要禁止数字；服务端从数据库与事实表回填数字、引用事实文本与建议原文。
- 教师复核门槛：复核前确保存在已完成报告（必要时自动模板回退 `AUTO_TEMPLATE_ON_REVIEW`），`review` 标记报告 `reviewed_at`；只有 `PUBLISHED` 且为当前发布版的报告学生才能读取。
- 学生端：首页最近发布成绩、单项拆解（原始值/区间/得分/权重/贡献/算式/舍入说明）、ECharts 单项得分图、模板/模型报告面板、批次与免测申请；历史页两次成绩对比、逐项变化、可比趋势（ECharts 折线，仅同分组/规则版本/项目定义与单位的记录）、不可比原因说明、详情抽屉；学生仅能访问本人已发布数据。
- 教师端报告预览：`ReportPanel` 展示来源标识、引用事实编号与程序填入文本、已审核建议原文、回退原因与教师复核标记。

实测：

- `ReportGeneratorTest`（9 个）：合法模型输出通过并回填 resolved；超时 → `TIMEOUT`；未知事实 `F9` → `UNKNOWN_FACT`；非 JSON → `INVALID_JSON`；Markdown 代码块/多字段/缺字段 → `INVALID_JSON`/`INVALID_SHAPE`；事实缺失、强弱反序、未知建议、建议与 focus 不匹配、摘要含数字均回退并记录原因；外部关闭不调用客户端；payload 不含项目中文名/学生信息/建议原文；模板按最高/最低分选择优势与关注项目并选对应建议。全部通过。
- `ApiIntegrationTest` 报告与访问控制：默认回退 `FALLBACK / EXTERNAL_DISABLED` 且原始分数不变；未发布前学生列表为空、本人未发布报告 403 `REPORT_NOT_PUBLISHED`、他人报告 403 且响应无成绩/报告内容；未授权教师读报告 403；复核（错误版本 409、成功后 `report.reviewedAt` 非空）→ 发布 → 学生仅见本人 86.0 与模板报告；学生甲请求学生乙报告 403 且无内容。
- 历史可比性：同规则版本 v1 两条记录可比（80.0 → 90.0， Δ+10.0，趋势 2 点）；使用新启用 v2 发布记录后与 v1 比较返回 `comparable=false` 且原因含“评分规则版本不同”；趋势只纳入 2 条可比记录并排除 1 条 v2 记录。
- 浏览器：学生历史对比与趋势图（截图 11）、详情抽屉（12）、教师报告预览与回退（27）、学生丁补测成绩首页（50）。

### 第四阶段　测试、空库验证与交付

- 自动化测试全部补齐（见下节实际输出）。
- 空库全流程实测：停止后端 → 仅对开发库执行 `DROP DATABASE health_check; CREATE DATABASE ...` → 启动后端（Flyway 自动迁移 V1/V2 空库）→ 执行 `python scripts/seed_demo_flow.py --base http://127.0.0.1:18080`（历史批次 80.0、主批次 86.0 / 84.0、学生丙免测待审）→ 运行 `tests/e2e/browser_flow.mjs`（25 步全部通过；通过界面完成 CSV 导入/删除草稿、逐条录入补测 80.0、报告回退、复核、发布、复制规则 v2 草稿并校验、新建账号 student_e 等）→ 截图 28 张存入 `docs/evidence/`。
- 交付文档：`README.md`、`docs/architecture.md`、`docs/database.md`、`docs/api.md`、`docs/deployment.md`、`docs/test-record.md`、`docs/demo-script.md`、`docs/report-comparison-plan.md`；部署配置 `deploy/nginx.conf.example`、`deploy/health-check-backend.service.example`；脚本 `scripts/dev-mysql.ps1`、`scripts/run-backend.ps1`、`scripts/run-frontend.ps1`、`scripts/seed_demo_flow.py`。

## 四、最终验证实际输出（2026-12-24）

| 命令 | 退出码 | 实测结果 |
| --- | --- | --- |
| `cd backend && ./mvnw verify` | 0 | `Tests run: 13 ... ApiIntegrationTest`、`Tests run: 9 ... ReportGeneratorTest`、`Tests run: 9 ... ScoringEngineTest`；`Tests run: 31, Failures: 0, Errors: 0, Skipped: 0`；`BUILD SUCCESS`；总耗时 02:06 min |
| `cd frontend && npm ci` | 0 | `added 200 packages in 44s`（仅有上游依赖 deprecated 提示） |
| `npm run typecheck` | 0 | `vue-tsc --noEmit` 无错误 |
| `npm test` | 0 | `Test Files 8 passed (8)`，`Tests 27 passed (27)`，耗时 17.21s |
| `npm run build` | 0 | Vite 生产构建成功，耗时 12.41s；生成 `dist/`（主包约 1.16 MB，ECharts 学生包约 1.04 MB） |
| `cd tests/e2e && node browser_flow.mjs`（按脚本前置说明在新初始化演示库执行） | 0 | 通过步骤 25 项；截图输出 `docs/evidence`；“浏览器控制台无未预期错误” |
| 空库迁移→启动→初始化脚本→浏览器 | 0 | 上述全流程实测通过 |
| `scripts/dev-mysql.ps1 -Port 3307 -MysqlHome "D:\MySQL\MySQL Server 8.0"` | 0 | 实例已运行时路径实测通过：输出 `Ready. Databases: health_check, health_check_test. Port: 3307. App user: health_app`（冷启动 Start-Process 分支未单独验证） |
| `scripts/run-backend.ps1`、`run-frontend.ps1` | 未单独执行 | 其等价构建/启动命令均已实测；脚本本身属于未验证项（见下） |

开发过程中发现并解决的问题（均已复测通过）：

1. MyBatis XML 的 DTO 类型别名无法解析（只扫描 domain 包）→ 改为全限定类名。
2. 登录按钮同时绑定表单 submit 与 click 导致潜在重复提交 → 按钮改为 `native-type="button"`，提交前增加确定性本地校验。
3. 教师端名单“报告”列未显示 → `RosterRow` 增加 `latestReportStatus` 并接入 SQL 查询结果。
4. 已登录会话在账号停用后仍可访问部分接口 → 新增 `AccountStatusFilter`，停用后下一次请求立即 401 并失效会话，补充集成断言通过。
5. 集成测试初版若干断言假设（规则行顺序、修订链顺序、趋势时间顺序、预检归属测试账号）与实际实现不一致 → 修正测试数据与断言（实现行为符合设计），最终 31 个测试全部通过。
6. 本机 Maven 插件 `spring-boot:run` 在当前环境出现类路径启动异常 → 采用 `./mvnw package` + `java -jar` 的可靠启动方式，并写入 README 与脚本。

## 五、未验证项与已知限制

1. **真实外部大模型对比研究未执行**：无可用模型密钥/外部服务；`COMPLETED` 模型路径、超时、未知事实、非 JSON、事实/排序/白名单/摘要违规回退均由单元测试以模拟客户端验证；20 份虚构档案双评阅者对比方案见 `docs/report-comparison-plan.md`，尚未实测，不写入实测结论。
2. **正式评分标准未确认**：仅内置 DEMO 模拟规则；正式规则（派生指标、加分、封顶、等级）由单元测试与规则校验覆盖，未导入学校真实评分表。
3. **部署脚本/配置示例未在真实 Linux 服务器实测**：`deploy/nginx.conf.example`、`deploy/health-check-backend.service.example` 为配置示例；未验证真实 HTTPS 证书、systemd、Nginx 环境。
4. **辅助脚本**：`scripts/dev-mysql.ps1` 已验证“实例已运行”时的 SQL/账号初始化路径（首次运行发现主机参数 `-h127.0.0.1` 被 shell 解析截断，已改为 `--host=127.0.0.1 --port=...` 并复测通过）；其冷启动 `Start-Process` 分支及 `run-backend.ps1`、`run-frontend.ps1` 未单独执行，等效命令均已实测。
5. **浏览器范围**：E2E 仅无头 Edge（Chromium 内核）；另以 390×844 视口断言无横向溢出，未在真实手机、Firefox、Safari 上验证。
6. **演示库额外账号**：`student_d` 由初始化脚本创建；当前本地演示库还含浏览器 E2E 创建的 `student_e` 与 `DEMO_2024 v2` 草稿；`docs/evidence` 截图对应当前本地演示库状态。
7. **构建产物体积**：ECharts 与 Element Plus 采用完整引入，主包约 1.1 MB；后续可按需引入优化首屏，当前构建与运行正常。

## 六、下一步

1. 获取经学校确认的正式评分表（项目、单位、分组、区间、权重、封顶/加分/等级/派生指标），由管理员创建正式规则草稿，使用管理端“保存并校验”通过后启用，再建立正式批次；DEMO 数据继续保留用于演示。
2. 配置真实 OpenAI 兼容模型环境变量，执行 `docs/report-comparison-plan.md` 的 20 份虚构档案对比评阅，记录模板与模型报告的事实准确性、可读性、建议相关性与分歧。
3. 在 Linux 测试服务器验证 Nginx 同域部署、HTTPS + `APP_COOKIE_SECURE=true`、systemd、MySQL 备份恢复，并逐条实测 PowerShell 辅助脚本。
4. 后续版本可按需引入 ECharts/Element Plus 按需加载、接口限流与登录失败锁定等增强。

## 七、后续迭代：前端「去 AI 味 + 图标标准化」改造（2026-12-24）

依据 `docs/前端去AI味改造提示词.md`（总控 + 阶段 1–6），在不改业务逻辑、接口契约、路由结构、Pinia store、数据库种子数据的前提下，对 `frontend/` 完成界面规范化改造。详细记录见 `docs/frontend-redesign.md`。

**执行摘要**

1. 阶段 1：重写 `frontend/src/styles/main.css` 设计令牌（浅灰白底、白卡片、单一主色 `#0E5C4F`、语义色、圆角 4/6/8 + 胶囊、两档阴影、间距、字阶、`--chart-*`），同步 Element Plus 变量；删除 `body` 光斑与旧令牌；过渡别名在替换完成后删除。
2. 阶段 2：`AppLayout.vue` 侧栏改 224px 纯色（去渐变/点阵/投影），激活态改「浅底 + 2px 左指示条」；顶栏 56px 实色（去毛玻璃）；头像纯色方底；内容区 24px 内边距、最大宽 1280px、过渡 4px/160ms。
3. 阶段 3：全站字符图标替换为 `@element-plus/icons-vue`（`!`→`WarningFilled`、`✓`→`CircleCheck`、`?`→`InfoFilled`），emoji 0、仅一套线性图标、无新增依赖。
4. 阶段 4：组件与 12 个页面逐文件收口——硬编码色值仅剩 `main.css` 的 `:root`；装饰渐变 0（含把教师首页 `conic-gradient` 完成率环改为线性进度条）；`StatePanel` loading 改 `ElSkeleton` 骨架屏；`StatusTag` 保留文字 + 圆点；`LoginView` 改为纯色两栏极简版；弹窗表单右标签 96px；表格关斑马纹/统一表头与空值 `—`；ECharts 改单色系、`smooth: false`、去渐变面积。
5. 阶段 5：`ForbiddenView` 说明「当前角色 / 需要角色 / 来源路径」；筛选空态统一「没有找到匹配结果 / 调整筛选条件后重试」；校验文案 `~` 改「至」；合规与断言文本未改。
6. 阶段 6：静态扫描全部通过；`typecheck`、`npm test`（27/27）、`npm run build`、空库 → seed → `browser_flow.mjs`（25/25）全部通过；`docs/evidence/` 28 张截图重截，改造前截图存档于 `docs/evidence-before/`。

**与提示词的必要同步（仅 2 处断言）**

- `src/components/__tests__/StatePanel.test.ts`：loading 断言由 `.state-panel__ring` 改为 `.el-skeleton`（对应阶段 4 明确要求）。
- `tests/e2e/browser_flow.mjs`：登录页不再有旧口号，断言改为「FitInsight」+「高校体质健康测试成绩记录、评分与解读」+「开发环境演示账号」。
- `vitest.config.ts` 增加 `testTimeout/hookTimeout: 30000`，消除并行跑测时动态路由导入偶发超时（基线阶段曾复现，单独运行通过）。

**本次改造未触碰 `backend/`**，因此未重跑 `./mvnw verify`；上次全量结果 31 个测试通过仍有效（见第四节）。本地三服务（3307 MySQL、18080 后端、5173 前端）在改造后均保持运行，演示库已在最终回归前按空库流程重建。

## 八、后续迭代：学生身体素质综合提升平台（growth 模块）P0～P6（2026-12-24）

依据 `docs/03_综合提升平台任务指导书.md` 与 `docs/04_综合提升平台AI提示词.md`，在不推倒重写、不删除已有功能与数据、不修改 V1/V2 已应用迁移的前提下，增量完成 P0～P6。基线核查见 `docs/growth-baseline.md`，交付汇总（功能/文件/表/接口/算法/启动/测试/操作/答辩/待确认）见 `docs/growth-delivery.md`。全部新增数据均为自编虚构演示数据。

### 8.1 阶段完成情况

| 阶段 | 验收 | 状态 | 主要实测证据 |
| --- | --- | --- | --- |
| P0 基线与开关 | 关闭扩展回归 T01～T06；未授权/跨人/撤回/重复请求 | 已完成 | `GrowthDisabledTest.allGrowthEndpointsBlockedWhenDisabled`；`ApiIntegrationTest` 13 个在 `app.growth.enabled=false` 下通过；`GrowthIntegrationTest.p0_consentGate`、`p0_withdrawTrainingFreezesPlan` |
| P1 画像与模拟 | A1～A3 | 已完成 | `a1_simulationCrossBand`（86.0 → 模拟 7.99 秒 90.0，+4.0，数据库原值与总分不变）、`a2_sameBandAndJumpChange`、`a3_dimensionsNonComparableAndForbidden` |
| P2 训练计划 | A4 | 已完成 | `GrowthPlannerTest` 4 个；`a4_previewConfirmIdempotency`、`a4_concurrentConfirmOnlyOnce`（并发 200/409 仅 1 个 ACTIVE）、`p2_templateGovernance`、`p2_disableTemplateFreezesAffectedPlans` |
| P3 打卡与调整 | A5～A6 | 已完成 | `GrowthDecisionTest` 6 个；`a5_logAndLighterCandidates`（15 分钟 × RPE 7 = 105 参考单位、较轻候选 SPRINT_ARM、同内容幂等）、`a6_discomfortPausesAndResumeNeedsConfirm`、`a6_scoreRevisionFreezesPlan` |
| P4 食堂搭配 | A7 | 已完成 | `MealRecommenderTest` 7 个；`a7_mealApi`（预算 10 元组合、锁定两道换一道、无解原因） |
| P5 周报与模型 | A8～A9 | 已完成（外部真实模型未调用） | `WeeklyReviewTest` 12 个；`a8a9_weeklyReviewFlow`（复核前解释不可见、复核后可见、来源失效阻断）、`a8_classSummarySuppression`（4 人班隐藏汇总、跨班 403） |
| P6 测试与交付 | 回归、构建、迁移、E2E、文档 | 已完成 | 见 8.3；浏览器 `growth_flow.mjs` 17/17；截图 27 张 `docs/evidence/growth-*.png` |

### 8.2 实现内容摘要

- **迁移**：`V3__growth_schema.sql`（13 表 + 索引/CHECK/生成列唯一索引）、`V4__growth_seed.sql`（维度映射 6、训练模板 12、菜品 16、供应 42）、`V5__growth_review_source_fallback.sql`（仅调整 `growth_reviews.model_source` CHECK，允许 `FALLBACK`）。
- **后端**：新增 `com.healthcheck.growth`（52 个 Java 文件：4 控制器、13 实体、13 Mapper、7 DTO 类、14 服务/纯函数类）；修改 `HealthCheckApplication`（扫描装配）、`AppProperties`（`growth` 配置段）、`application.yml`、`application-test.yml`。纯函数 `PlanPlanner`、`MealRecommender`、`GrowthDecisionPolicy`、`WeeklyReviewBuilder` 不访问数据库、不读系统时间；`GrowthConfig` 提供 `Asia/Shanghai` 的 `Clock`。模型沿用 `report/ConfigurableModelClient` 并新建独立周报契约，默认 `MODEL_EXTERNAL_ENABLED=false` 走规则回退。
- **前端**：新增 `api/growth.ts`、`utils/growth.ts`、学生端 6 页（工作台/授权/画像与模拟/计划与打卡/食堂搭配/每周复盘）、教师端 4 页（调整审核/周报复核/班级汇总/模板治理）、管理员端 2 页（模板录入/菜品与供应）；修改 `router/index.ts`（12 条懒加载路由）、`layouts/AppLayout.vue`（三角色菜单与高亮互斥）、`views/student/StudentHome.vue`（综合提升入口）。复用既有设计令牌、`StatePanel` 与线性图标，无 emoji、无硬编码色值。
- **测试与证据**：后端 `growth` 测试 6 类 45 个；`tests/e2e/growth_flow.mjs` 17 步；截图 27 张（桌面 `growth-01`～`growth-20`，390 px 移动端 `growth-m01`～`growth-m07`）。

### 8.3 本轮验证实际输出（2026-12-24 21:04～21:16）

| 命令 | 退出码 | 实测结果 |
| --- | --- | --- |
| `cd backend && .\mvnw.cmd verify`（JDK 17.0.17，加载 `.env`） | 0 | `Tests run: 76, Failures: 0, Errors: 0, Skipped: 0`；其中 `ApiIntegrationTest` 13、`GrowthIntegrationTest` 15、`WeeklyReviewTest` 12、`MealRecommenderTest` 7、`GrowthDecisionTest` 6、`GrowthPlannerTest` 4、`GrowthDisabledTest` 1、`ReportGeneratorTest` 9、`ScoringEngineTest` 9；`BUILD SUCCESS`，总耗时 24.7s |
| `cd frontend && npm run typecheck` | 0 | `vue-tsc --noEmit` 无错误 |
| `cd frontend && npm test` | 0 | `Test Files 8 passed (8)`、`Tests 27 passed (27)` |
| `cd frontend && npm run build` | 0 | 构建成功（14.56s）；新增 12 个页面均为独立懒加载 chunk（如 `StudentGrowthPlan` 34.64 kB、`AdminGrowthCanteen` 17.50 kB） |
| `cd tests/e2e && node growth_flow.mjs`（三服务运行、`GROWTH_ENABLED=true`，21:16 复跑） | 0 | 17/17 项通过，三个会话无未预期控制台错误；截图输出 `docs/evidence/growth-*.png`（27 张） |
| 开发库迁移核查（mysql 直查 `flyway_schema_history`） | 0 | V1～V5 全部 `success=1`；增长表演示数据：consents 3、plans 1、sessions 2、logs 1、dishes 16、offers 42、selections 5、reviews 1（APPROVED / FALLBACK / EXTERNAL_DISABLED） |

开发过程中发现并解决的问题：

1. `V3` 中 `growth_reviews.model_source` 的 CHECK 只允许 `TEMPLATE/MODEL`，与代码中模型回退需要记录 `FALLBACK` 不一致 → 不改已应用的 V3，新增 `V5__growth_review_source_fallback.sql` 调整 CHECK（仅约束变更、不改数据），重跑后端测试与 E2E 通过。
2. 既有前端路由守卫测试对动态路由导入存在并行超时风险（基线阶段已通过 `vitest.config.ts` 的 `testTimeout/hookTimeout: 30000` 处理）；本轮未改动测试断言，27 个用例稳定通过。
3. 未发现需修改原体测业务代码的问题；`HealthCheckApplication`、`AppProperties`、`application*.yml` 的改动仅为装配 growth 配置与 Mapper 扫描，回归测试通过。

### 8.4 未验证项与已知限制（增量部分）

1. **真实外部大模型未调用（2026-12-24 更新）**：周报接口实测为 `FALLBACK / EXTERNAL_DISABLED`；模型可选路径、超时、未知事实、额外字段、越界建议（要求提高强度）、候选外语义外选择、不适状态限制建议候选等由 `WeeklyReviewTest` 12 个模拟客户端用例覆盖。2026-12-24 已把后端接入系统环境变量 `DEEPSEEK_API_KEY` 指向 DeepSeek，实测密钥认证通过但账户余额不足（HTTP 402），因此 `MODEL` 来源路径仍未被端到端触发，详见第九节。
2. **S 专项（正式标准适配）未启动**：未导入校方正式评分表；`docs/growth-baseline.md` 第 7 节列出待确认清单，未修改评分引擎。
3. **P6 对照实验未实测**：固定推荐 vs 约束推荐的 20 份虚构档案盲评实验无评阅者参与，未写入实测结论；按任务要求，评阅者记录模板留待人工填写。
4. **跨浏览器与真机**：仅无头 Edge（Chromium 内核）与 390×844 视口；未在 Firefox/Safari/真实手机验证。
5. **阈值与暂停策略**：`<5` 人隐藏汇总、RPE 超上限转替代/人工、恢复需教师确认等属工程设计，需学校专业人员确认后才能用于真实场景。
6. **答辩演示前需重置**：当前开发库为 E2E 运行后的状态（学生甲已授权、计划已确认、周报已复核）；重置与重演步骤见 `docs/deployment.md` 2.4 与 `docs/demo-script.md` 第 9 节。

### 8.5 下一步

1. 学校确认正式评分表与 `dimension_mappings` 口径后执行 S 专项（只交付差距表/虚构边界测试/待确认清单，不发布填造标准）。
2. 配置真实模型后复跑周报 `MODEL` 路径与 20 份虚构档案对照实验，记录模板版本、模型标识、耗时与回退率。
3. 由体育教师、后勤/食堂审核训练模板与菜品过敏原信息，再替换为真实数据。
4. 在真实 Linux 服务器验证部署与 `GROWTH_ENABLED=false` 回退，按 `docs/growth-delivery.md` 第 10 节逐项确认后上线。

## 九、2026-12-24 DeepSeek 接入记录（系统环境变量密钥）

### 9.1 改动

| 文件 | 改动 |
| --- | --- |
| `backend/src/main/resources/application.yml` | `app.model.api-key`：`${MODEL_API_KEY:}` → `${MODEL_API_KEY:${DEEPSEEK_API_KEY:}}`，优先 `MODEL_API_KEY`，未配置时回退读取系统（Machine 级）环境变量 `DEEPSEEK_API_KEY`；附注释，密钥不写入仓库/日志 |
| 根目录 `.env`（不提交） | `MODEL_EXTERNAL_ENABLED=true`、`MODEL_BASE_URL=https://api.deepseek.com/v1`、`MODEL_NAME=deepseek-flash`、`MODEL_TIMEOUT_SECONDS=30`；删除 `MODEL_API_KEY=` 空行（空值会覆盖占位符回退）。`GROWTH_ENABLED=true`、数据库等其余配置不变 |
| `.env.example` | 补充 DeepSeek 示例（Base URL、模型名）与密钥读取顺序说明；默认值仍为 `MODEL_EXTERNAL_ENABLED=false`、`MODEL_API_KEY=change_me` |

未改动任何 Java 业务代码、测试断言或迁移脚本；重新打包 `backend/target/health-check-backend-1.0.0.jar` 并按 `.env` 重启后端（18080）。

### 9.2 实测

| 项 | 方式 | 结果 |
| --- | --- | --- |
| 环境变量存在 | PowerShell 读 `$env:DEEPSEEK_API_KEY` | 存在，长度 35，`sk-` 前缀（原文不落盘、不输出） |
| 占位符回退 | 临时 `@SpringBootTest` 探针断言 `AppProperties.model.apiKey` 等于 `System.getenv("DEEPSEEK_API_KEY")`（通过后已删除） | 通过，length=35 |
| 适配器真实请求 | 临时探针用应用真实的 `ConfigurableModelClient`（baseUrl=`https://api.deepseek.com/v1`、model=`deepseek-flash`、timeout=30）发最小请求（通过后已删除） | 抛出 `ModelCallException`：`reason=HTTP_ERROR`、`message=模型服务返回 HTTP 402` |
| 模型列表 | `GET https://api.deepseek.com/models`（Bearer 环境变量密钥） | HTTP 200，返回 `deepseek-flash`、`deepseek-v4-pro` |
| 后端重启 | `mvnw -q -DskipTests package` + 按 `.env` 启动 jar（PID 29192） | 18080 监听；`GET /api/v1/auth/csrf` 200；Flyway V1～V5 校验通过；Tomcat 启动约 5.7s |
| 日志脱敏 | 在 `backend.out.log` / `backend.err.log` 搜索密钥原文 | 0 处命中 |
| 回归 | `mvnw test`（加载 `.env`） | 76/76 通过，BUILD SUCCESS（`.runtime/logs/backend-verify.log`） |
| 回归 | `node tests/e2e/growth_flow.mjs` | 17/17 通过，三会话无控制台错误（`.runtime/logs/e2e-growth.log`） |

### 9.3 结论与剩余阻塞

- 密钥有效、网络可达、应用已接通 DeepSeek：配置解析（占位符回退）→ 适配器请求 → 错误分类链路均已实测。
- 该 DeepSeek 账户当前余额为 0：`POST /chat/completions` 返回 HTTP 402 `insufficient_balance_error`（`Insufficient Balance`）。按 `GrowthReviewGenerator` 的异常分支（与 `WeeklyReviewTest.timeoutFallsBack` 同一 `ModelCallException` 捕获路径），周报/报告将记录 `model_source=FALLBACK`、`model_name=deepseek-flash`、`fallback_reason=HTTP_ERROR`，错误详情形如 `模型 deepseek-flash 调用失败：模型服务返回 HTTP 402`，接口不报 500，原有与综合提升流程不受影响（回归 76/76、E2E 17/17 通过）。
- 未验证：`MODEL` 来源（模型输出通过白名单/事实校验）的端到端路径仍被 402 阻断；为账户充值后，用多候选周重新生成周报（或报告）即可验证界面来源标识变为 `MODEL / deepseek-flash`。

## 十、2026-12-24 增量：食堂营养估算（AI 计算蛋白质 / 脂肪）

### 10.1 功能与接口

- 学生端「食堂搭配」页新增营养估算：
  - 组合卡新增「估算蛋白质·脂肪」按钮：以该组合的供应编号请求 `POST /api/v1/growth/me/meals/nutrition/estimate {offerIds}`（1~4 道），按食堂常规一份估算每道菜与整餐的蛋白质、脂肪克数。
  - 页面新增「AI 营养估算」区块：自由输入（如“米饭一碗、鸡胸肉 150 克”）→ `{foodText}`（≤120 字，按顿号/逗号/分号/换行分项，最多 8 项）。
- 估算链路：`NutritionEstimateService`（授权/校验/组装）→ `NutritionEstimator`（纯逻辑）→ 复用 `ReportModelClient`（`ConfigurableModelClient`，即当前 DeepSeek 配置）。
  - 模型输出严格校验：顶层只能有 `items`；条目数、顺序、`name` 必须与输入一致；`proteinG/fatG` 为 0~300 的数字；任何额外字段、越界、非 JSON、超时、HTTP 非 2xx 都回退本地食物成分表并记录 `fallbackReason`（`EXTERNAL_DISABLED`/`HTTP_ERROR`/`INVALID_JSON`/`EXTRA_FIELD`/`ITEM_COUNT_MISMATCH`/`ITEM_NAME_MISMATCH`/`INVALID_NUMBER`/`OUT_OF_RANGE` 等）。
  - 本地回退：`BY_DISH_CODE`（15 道食堂菜品按编码）+ `BY_KEYWORD`（自由输入按关键词，按常见一份粗略估算）；未收录（如“档口时令小炒”“神秘料理”）标记 `known=false`、数值 `null`、不计入合计（不猜测）。
  - 合规与隐私：不计算热量缺口、不减重/节食建议、不给补剂建议；不落库、不写审计日志；自由输入文本不保存；模型载荷只含食物名称与配料提示，不含身份信息；启用外部模型时提示“输入的食物名称会发送给模型服务”。
- 未改动数据库（无新迁移），未改动原有推荐/换菜/记录选择接口语义；`source=LOCAL` 时 `modelName=local-food-table-v1`，`fallbackDetail` 记录所用模型名与失败原因。

### 10.2 文件

| 类型 | 文件 |
| --- | --- |
| 后端新增 | `growth/service/NutritionEstimator.java`、`growth/service/NutritionEstimateService.java` |
| 后端修改 | `growth/dto/MealDtos.java`（3 个 record）、`growth/controller/GrowthStudentController.java`（`POST /meals/nutrition/estimate`）、`growth/mapper/MealOfferMapper.java`（`findJoinedByIds` 联表读取菜品名称/配料/编码） |
| 后端测试 | 新增 `growth/NutritionEstimatorTest.java`（5 个用例）；`GrowthIntegrationTest` 新增 `a7_nutritionEstimate`（合计 16 个） |
| 前端 | `api/growth.ts`（`estimateNutrition` 与类型）、`views/student/StudentGrowthMeals.vue`（组合估算按钮、结果块、自由输入区块与样式） |
| E2E | `tests/e2e/growth_flow.mjs` 第 6 步新增「估算蛋白质·脂肪」与自由输入估算断言；新增截图 `docs/evidence/growth-08b-nutrition.png`（growth 截图 28 张） |
| 文档 | `docs/api.md` 12.2/12.5/12.6、本文件第十节、`docs/growth-delivery.md`、`docs/test-record.md`、`docs/demo-script.md`、`README.md` |

### 10.3 实测（2026-12-24，后端已接入 DeepSeek：`MODEL_EXTERNAL_ENABLED=true`、`deepseek-flash`）

| 检查项 | 方式 | 结果 |
| --- | --- | --- |
| 后端全量测试 | `mvnw test`（加载 `.env`，测试库 3307/health_check_test） | 82/82 通过，BUILD SUCCESS；分项：ApiIntegration 13、GrowthIntegration 16、WeeklyReview 12、NutritionEstimator 5、MealRecommender 7、GrowthDecision 6、GrowthPlanner 4、GrowthDisabled 1、ReportGenerator 9、ScoringEngine 9 |
| 前端类型检查 / 单测 / 构建 | `npm run typecheck` / `npm test` / `npm run build` | 0 错误；27/27 通过；构建成功（18.28s） |
| 后端重启 | 重新 `mvnw -q -DskipTests package` 并按 `.env` 启动（PID 29316） | 18080 监听，`/api/v1/auth/csrf` 200 |
| 实测：组合估算（真实后端 + DeepSeek 402） | 登录 `student_a` → `/meals/recommend` 首组合（米饭 + 番茄炒蛋）→ `POST /meals/nutrition/estimate {offerIds:[6,9]}` | 200；`mode=OFFER`、`source=LOCAL`、`modelName=local-food-table-v1`、`fallbackReason=HTTP_ERROR`、`fallbackDetail=模型 deepseek-flash 调用失败：模型服务返回 HTTP 402`；`totalProteinG=16.7`、`totalFatG=10.6`；客户端总耗时 732ms（其中服务端 `durationMs=707`） |
| 实测：自由输入 | `{foodText:"米饭一碗、鸡胸肉 150 克、神秘料理"}` | 200；`mode=TEXT`、`source=LOCAL`、`fallbackReason=HTTP_ERROR`；`totalProteinG=36.2`、`totalFatG=4.1`；“神秘料理” `known=false`、数值为 `null`，notices 含“未计入合计”“不保存” |
| 接口集成测试（测试 profile，外部模型关闭） | `GrowthIntegrationTest.a7_nutritionEstimate` | `EXTERNAL_DISABLED` → 本地成分表；19.6 g / 15.6 g；估算不增加 `meal_selections` / `growth_reviews` / `audit_logs` 行，审计 `reason` 中无自由输入文本；空请求/双提供/重复供应/不存在供应/超 4 道/超 8 项 → 422 `VALIDATION_ERROR`；撤回 NUTRITION 授权 → 403 `CONSENT_REQUIRED` |
| 浏览器 E2E | `node tests/e2e/growth_flow.mjs` | 17/17 通过（第 6 步新增断言通过），三会话无控制台错误；截图 `growth-08b-nutrition.png` |

### 10.4 结论与未验证

- 功能已接通：组合估算与自由输入两条路径在**真实后端**上均完成实测；`MODEL` 分支（模型输出通过校验并展示为 `MODEL / deepseek-flash`）由 `NutritionEstimatorTest` 的模拟客户端用例覆盖，因 DeepSeek 账户余额 0（HTTP 402）目前线上走 `LOCAL / HTTP_ERROR` 回退。
- 充值后无需改代码：再点「估算蛋白质·脂肪」或「估算蛋白质与脂肪」即会由 DeepSeek 估算（界面来源标签变为 `模型估算：deepseek-flash`）。
- 未验证：真实模型对中文食物份量的估算准确性未做评测；本地成分表为常见份量的粗略参考值（演示用），不用于临床或专业营养指导。

---

## 十一、2026-12-24 增量：模型路由（主模型失败自动切换备用模型）

### 11.1 背景与设计

- 背景：DeepSeek 账户余额为负（`GET https://api.deepseek.com/user/balance` → `is_available=false`、`total_balance=-0.04` 元），`/chat/completions` 返回 HTTP 402，营养估算/报告/周报只能回退本地或模板。
- 本机系统（Machine 级）环境变量中存在智谱 Key `ZAI_API_KEY`（不写入仓库与日志）；实测 `https://open.bigmodel.cn/api/paas/v4` 可用，模型列表含 `glm-4.5`、`glm-4.7`、`glm-5`、`glm-5.3-flash` 等，选择 `glm-5.3-flash` 作默认备用模型（单次营养估算约 3~5 s，稳定输出合规 JSON）。
- 路由策略（`ConfigurableModelClient.generateWithMeta`）：
  1. 仅在 `app.model.external-enabled=true` 时发起外部请求；先调用主模型（`MODEL_BASE_URL` / `MODEL_NAME` / `MODEL_API_KEY`）。
  2. 主模型返回非 2xx（如 402/429/5xx）、超时、网络异常、空响应，或主模型配置不完整时，按 `app.model.fallbacks` 顺序尝试备用模型（默认第 1 个为智谱 `zhipu / glm-5.3-flash`，基址 `https://open.bigmodel.cn/api/paas/v4`，密钥回退读取系统环境变量 `ZAI_API_KEY`）。
  3. 备用成功：结果来源为 `MODEL`，`modelName` 记录实际应答的备用模型（如 `glm-5.3-flash`）；营养估算 `notices` 追加“主模型 deepseek-flash 调用失败，已自动切换至备用模型 glm-5.3-flash（zhipu）。”。
  4. 全部模型均失败：抛出 `ModelCallException`（`reason` 取首个失败原因，`message` 汇总各模型失败信息，如 `模型 deepseek-flash 调用失败：模型服务返回 HTTP 402；模型 glm-5.3-flash（zhipu）调用失败：…`），调用方回退本地食物成分表或规则模板并记录 `fallbackReason` / `fallbackDetail`。
  5. 仅配置单一可用模型时错误文案保持与既有实现一致（`模型服务返回 HTTP 402`），不破坏原单测与文档描述。
- 共享适配器同时服务报告生成（`ReportGenerator`）、周报解释生成（`GrowthReviewGenerator`）与营养估算（`NutritionEstimator`）：新增 `ReportModelClient.generateWithMeta`（default 方法兼容既有 lambda/桩实现）返回 `ModelCallResult(content, provider, modelName)`；三者都改用实际应答模型名写入结果与校验/失败信息。
- 不修改数据库；不向前端暴露任何密钥；`GET /user/balance` 等余额诊断不属于应用运行时调用。

### 11.2 文件与配置

| 类型 | 文件 / 配置 |
| --- | --- |
| 后端新增 | `report/ModelCallResult.java`、`report/ConfigurableModelClientTest.java`（6 个用例） |
| 后端修改 | `report/ReportModelClient.java`（`generateWithMeta` 默认方法）、`report/ConfigurableModelClient.java`（路由实现）、`config/AppProperties.java`（`Model.fallbacks` + `ProviderConfig`）、`report/ReportGenerator.java`、`growth/service/GrowthReviewGenerator.java`、`growth/service/NutritionEstimator.java`（`routeNote`）、`growth/service/NutritionEstimateService.java`（切换提示 notice） |
| 配置 | `application.yml` 新增 `app.model.fallbacks`（`MODEL_FALLBACK_1_*` 占位符）；`.env` 新增 `MODEL_FALLBACK_1_ENABLED/PROVIDER/BASE_URL/NAME/TIMEOUT_SECONDS`（不写密钥）；`.env.example` 新增备用模型注释示例 |
| 测试 | 新增 `ConfigurableModelClientTest` 6 个（402→备用成功、主成功不调备用、全部失败聚合、备用关闭、主缺密钥仍走备用、外部关闭不发请求）；`NutritionEstimatorTest` 新增路由用例（6 个）；`ReportGeneratorTest` 新增路由模型名用例（10 个） |
| E2E | `tests/e2e/growth_flow.mjs` 第 6 步营养估算断言兼容“模型估算”与“本地回退未收录”两种结果；复跑更新 `docs/evidence/growth-08b-nutrition.png` |

### 11.3 实测（2026-12-24，后端 PID 23756，`.env` 含 `MODEL_FALLBACK_1_*`，环境变量 `DEEPSEEK_API_KEY` + `ZAI_API_KEY`）

| 检查项 | 方式 | 结果 |
| --- | --- | --- |
| 后端全量测试 | `mvnw test`（加载 `.env`，测试库 3307/health_check_test） | **90/90 通过**，BUILD SUCCESS；分项：ApiIntegration 13、GrowthIntegration 16、WeeklyReview 12、NutritionEstimator 6、MealRecommender 7、GrowthDecision 6、GrowthPlanner 4、GrowthDisabled 1、ReportGenerator 10、ScoringEngine 9、ConfigurableModelClient 6 |
| 后端打包重启 | `mvnw -q -DskipTests package` → `java -jar target/health-check-backend-1.0.0.jar` | 18080 监听（PID 23756），Flyway V5 up to date |
| 实测：组合营养估算（真实后端 + 路由） | `student_a` → `/meals/recommend`（午餐 10 元）首组合 米饭[6]+番茄炒蛋[9] → `POST /meals/nutrition/estimate {offerIds:[6,9]}` | 200；`mode=OFFER`、`source=MODEL`、`modelName=glm-5.3-flash`、`fallbackReason=null`；蛋白质 18.0 g、脂肪 15.6 g；`durationMs=4149`（客户端 4169 ms）；notices 含“主模型 deepseek-flash 调用失败，已自动切换至备用模型 glm-5.3-flash（zhipu）。”与“本次结果由模型 glm-5.3-flash 估算…通过服务端字段与数值范围校验” |
| 实测：自由输入营养估算 | `{foodText:"米饭一碗、鸡胸肉 150 克、卤蛋一个"}` | 200；`source=MODEL`、`modelName=glm-5.3-flash`、`durationMs=4669`；米饭一碗 5.2/0.6、鸡胸肉 150 克 33.0/3.0、卤蛋一个 7.0/5.0；合计 45.2 g / 8.6 g；无 `fallbackReason` |
| 浏览器 E2E | `node tests/e2e/growth_flow.mjs`（无头 Edge） | **17/17 通过**，三会话无未预期控制台错误；`growth-08b-nutrition.png` 显示组合卡“模型估算：glm-5.3-flash · 3623 ms”，自由输入“模型估算：glm-5.3-flash · 7119 ms”，页面提示“主模型 deepseek-flash 调用失败，已自动切换至备用模型 glm-5.3-flash（zhipu）。” |
| 单测（路由） | `ConfigurableModelClientTest`（本地 `HttpServer` 模拟主/备接口） | 主 402 → 备用 200 成功且请求头/模型名正确；主成功不调用备用；主 402 + 备 500 → `HTTP_ERROR` 且信息含两模型失败；备用关闭仅报 `模型服务返回 HTTP 402`；主缺密钥仍走备用；外部关闭零请求 |

### 11.4 结论与边界

- 模型路由已在真实后端生效：当前 DeepSeek 欠费（402）时自动切换到智谱 `glm-5.3-flash`，营养估算返回 `MODEL` 来源与真实模型名，报告/周报共用同一适配器；DeepSeek 充值后自动优先走主模型，智谱保留为备用，无需改代码。
- 备用模型默认 `glm-5.3-flash`（`MODEL_FALLBACK_1_NAME` 可改）；新增更多备用模型可在 `application.yml` 的 `app.model.fallbacks` 追加条目。
- 未验证：DeepSeek 充值后的主模型成功路径（当前仍 402）；真实模型对中文食物份量与报告/周报内容的准确性评阅；智谱账户余额充足性与限流下的持续调用表现未做压测。
- 如不想让任何数据发送到外部模型，将 `MODEL_EXTERNAL_ENABLED=false` 并重启后端即可全部走本地模板/成分表。


---

## 十二、2026-12-24 增量：模型路由热切换（以下旧测试结果仅为历史记录，现行权限见 §38）（手动切换，无需重启）

### 12.1 背景与设计

- 背景：第十一节实现的是“自动路由”（主模型失败自动切备用）；演示时无法手动指定模型，也无法在不改 `.env`、不重启后端的情况下验证某个模型或“模型断开回退本地”。
- 设计（`report/ModelRouteRegistry`，单例内存态）：
  1. 启动时由 `app.model.*`（主模型，新增可选 `MODEL_PROVIDER` 仅用于展示）与 `app.model.fallbacks`（备用模型）构建可用路由列表与稳定 key：主模型 `primary`，备用如 `zhipu:glm-5.3-flash`；配置不完整或禁用的模型不进入可选列表。
  2. `AUTO`（默认）：按配置顺序路由（主模型 → 备用模型），保持第十一节自动切换行为。
  3. `MANUAL`：通过 `POST /api/v1/growth/ai/model {key}` 选定某个模型后，仅调用该模型、不再自动切换备用；该模型失败直接回退本地模板/成分表并记录原因（便于演示“指定 DeepSeek 欠费 → 回退本地”）。
  4. 传 `{key:"auto"}` 恢复自动路由；未知/不可用 key 返回 422 `MODEL_ROUTE_UNAVAILABLE`。
  5. 运行时状态全局共享，重启恢复 AUTO。仅管理员切换并写审计，学生与教师只读。
- 适配器：`ConfigurableModelClient.generateWithMeta` 改由注册表 `plan()` 取路由；`ModelCallResult` 增加 `manual` 标记（保留 3 参数构造兼容既有测试桩）。`NutritionEstimator` 手动成功时 `notices` 写入“已手动切换至模型 glm-5.3-flash（zhipu），本次仅使用该模型，不自动切换备用模型。”；自动切换提示保持原样。报告/周报共用适配器，手动切换同样生效。
- 接口：`GET /api/v1/growth/ai/model` 返回 `{externalEnabled, mode(AUTO/MANUAL), selectedKey, currentLabel, effectiveOrder[], options[{key,label,provider,model,role,roleLabel}]}`；`POST /api/v1/growth/ai/model` body `{key}` 切换并返回同一结构；POST 仅 ADMIN 并记录审计，GET 需登录，均要求 `GROWTH_ENABLED=true`（未登录 401、关闭 403 `GROWTH_DISABLED`）。
- 当前入口（AUD-04 修订）位于管理员模型控制台。学生饮食页只读。

### 12.2 文件与配置

| 类型 | 文件 / 配置 |
| --- | --- |
| 后端新增 | `report/ModelRouteRegistry.java` |
| 后端修改 | `report/ModelCallResult.java`（`manual` 字段 + 3 参构造）、`report/ConfigurableModelClient.java`（使用注册表路由）、`growth/service/NutritionEstimator.java`（手动切换提示）、`growth/controller/GrowthCommonController.java`（`GET/POST /growth/ai/model`）、`config/AppProperties.java`（`Model.provider`）、`application.yml`（`app.model.provider: ${MODEL_PROVIDER:}`） |
| 配置 | `.env` 新增 `MODEL_PROVIDER=deepseek`（不含密钥）；`.env.example` 新增 `MODEL_PROVIDER` 与热切换说明 |
| 测试 | `ConfigurableModelClientTest` 6 → 10（新增：手动切备用只调所选模型、手动切主失败不回退、切回自动恢复主优先、未知 key 拒绝且保留原选择）；`NutritionEstimatorTest` 6 → 7（手动切换提示不出现“自动切换至备用模型”）；`GrowthIntegrationTest` 16 → 17（`a8_modelRouteHotSwitch`：未登录 401、状态结构、手动切换全局生效（教师可见同一状态）、恢复自动、未知模型 422、缺少 key 422、响应不含密钥字段） |
| 前端 | `frontend/src/api/growth.ts` 新增 `ModelRouteOption/ModelRouteState/getModelRoute/switchModelRoute`；`views/student/StudentGrowthMeals.vue` 历史版本曾提供切换，现只读 |
| E2E | `tests/e2e/growth_flow.mjs` 第 6 步新增：下拉手动切换 `glm-5.3-flash` → 状态显示“手动指定…不自动切换” → 组合估算来源为 `模型估算：glm-5.3-flash` → 切回自动路由并清空旧结果；新增截图 `growth-08b-nutrition-manual.png`（总计 29 张） |

### 12.3 实测（2026-12-24，后端 PID 25744，前端 5173）

| 检查项 | 方式 | 结果 |
| --- | --- | --- |
| 后端全量测试 | `mvnw -B verify`（JDK 17.0.17；测试库 3307/health_check_test；test 阶段 96 个通过，随后 repackage 因旧后端进程占用 jar 失败） | **Tests run: 96, Failures: 0, Errors: 0, Skipped: 0**：ApiIntegration 13、GrowthIntegration 17、WeeklyReview 12、NutritionEstimator 7、MealRecommender 7、GrowthDecision 6、GrowthPlanner 4、GrowthDisabled 1、ReportGenerator 10、ScoringEngine 9、ConfigurableModelClient 10（日志 `.runtime/logs/backend-test-hotswitch.log`） |
| 后端打包重启 | 停旧进程（PID 23756）后 `mvnw -B -DskipTests package` → `java -jar` | BUILD SUCCESS（jar 33,256,537 字节）；18080 监听（PID 25744）；日志 `.runtime/logs/backend-package-hotswitch.log`、`.runtime/logs/backend.out.log` |
| 状态查询 | `GET /api/v1/growth/ai/model`（student_a） | `mode=AUTO`、`selectedKey=null`、`currentLabel=自动路由：deepseek-flash → glm-5.3-flash`、`effectiveOrder=[deepseek-flash, glm-5.3-flash]`、`options` 含 `auto` / `primary` / `zhipu:glm-5.3-flash`；不含密钥字段 |
| 实测：手动切智谱 | `POST {key:"zhipu:glm-5.3-flash"}` → `POST /meals/nutrition/estimate {offerIds:[6,9]}` | 状态 `mode=MANUAL`、`selectedKey=zhipu:glm-5.3-flash`、`effectiveOrder=[glm-5.3-flash]`；估算 `source=MODEL`、`modelName=glm-5.3-flash`、蛋白质 18.7 g / 脂肪 18.6 g、`durationMs=4446`；notices 含“已手动切换至模型 glm-5.3-flash（zhipu），本次仅使用该模型，不自动切换备用模型。”，无自动切换提示 |
| 实测：手动切主模型（欠费） | `POST {key:"primary"}` → 同估算请求 | 状态 `mode=MANUAL`、`selectedKey=primary`、`effectiveOrder=[deepseek-flash]`；估算 `source=LOCAL`、`modelName=local-food-table-v1`、`fallbackReason=HTTP_ERROR`、`fallbackDetail=模型 deepseek-flash 调用失败：模型服务返回 HTTP 402`（未回退智谱，证明手动单模型语义）、蛋白质 16.7 g / 脂肪 10.6 g、`durationMs=498` |
| 实测：切回自动路由 | `POST {key:"auto"}` → 同估算请求 | 状态恢复 `mode=AUTO`；估算 `source=MODEL`、`modelName=glm-5.3-flash`、蛋白质 18.0 g / 脂肪 15.5 g、`durationMs=5313`；notices 含“主模型 deepseek-flash 调用失败，已自动切换至备用模型 glm-5.3-flash（zhipu）。” |
| 实测：未知模型 | `POST {key:"no-such-model"}` | HTTP 422 `MODEL_ROUTE_UNAVAILABLE`；集成测试另覆盖缺少 key → 422、未登录 → 401、教师读取同一全局状态 |
| 前端 | `npm run typecheck`、`npm test`、`npm run build` | 类型检查 0 错误；27/27 通过；生产构建 13.94s 通过（日志 `.runtime/logs/frontend-build-hotswitch.log`） |
| 浏览器 E2E | `node tests/e2e/growth_flow.mjs`（无头 Edge） | **17/17 通过**（第 6 步新增手动切换断言通过），三会话无未预期控制台错误；`growth-08b-nutrition-manual.png` 显示手动指定 `glm-5.3-flash` 与估算“模型估算：glm-5.3-flash · 4368 ms”；`growth-08b-nutrition.png` 显示自动路由栏与“模型估算：glm-5.3-flash”；日志 `.runtime/logs/e2e-growth-hotswitch.log` |

### 12.4 结论与边界

- 模型路由现支持三种运行时状态：自动路由（默认）、手动指定某个已配置模型（仅用该模型）、切回自动路由；均在内存中即时生效，无需修改 `.env` 或重启后端。
- 可选模型来自 `app.model.*` 与 `app.model.fallbacks`：新增更多可选模型需在 `application.yml` 的 `app.model.fallbacks` 追加条目并重启后端（重启后恢复自动路由）。
- 启用 growth 后已登录用户可读，只有 ADMIN 可写，路由存内存并记录切换审计。
- 未验证：多实例部署下各实例内存状态不同步（当前为单实例演示部署）；DeepSeek 充值后的主模型成功路径仍未实测（仍 402）。


---

## 十三、2026-12-25 增量：V2.1 需求调研归档与 Slice 1（权限收紧 + Flyway V6 + 并发冲突记录）

### 13.1 完成内容
1. **需求调研与 V2.1 文档归档**（保留原 `docs/v2_0.md`、`docs/ai.md`、`docs/8_mysql.md` 未覆盖）：
   - `docs/v2_1_requirements_audit.md`（仓库对照、高德 v5/DeepSeek/智谱/PAR-Q+/GB 45438-2025 调研、P0–P2 缺陷与 14 项 DDL Bug 审查）
   - `docs/v2_1_task_guide.md`（V2.1 任务指导书：F1–F12、统一复核可见性矩阵、402/1302 熔断分类、量化 NFR、`T07`–`T18`）
   - `docs/v2_1_ai_prompt.md`（仓库对齐增强版 AI 开发指令词）
   - `docs/v2_1_mysql_v6.md`（V6 设计与说明）
2. **Flyway V6 增量迁移**：新增 `backend/src/main/resources/db/migration/V6__ext_v2_schema.sql`（12 张 `ext_` 表 + 扩展 `growth_consents.purpose` CHECK 支持 `SCREENING`/`LOCATION`/`PSYCHOLOGY`；单校多班基线，不建学校表与 `SUPER_ADMIN`；占位图路径为 `/placeholders/*.png`；含 `uk_ext_llm_single_default` 与 `chk_ext_rx_high_guard`）。
3. **现网越权漏洞修复**：`GrowthCommonController.java` 中 `POST /api/v1/growth/ai/model` 收紧为仅 `ADMIN` 可写（调用 `coreAccessService.requireAdmin()`）并记录 `MODEL_ROUTE_SWITCH` 审计日志；`GET /api/v1/growth/ai/model` 保持只读。
4. **前端与测试同步**：
   - `frontend/src/views/student/StudentGrowthMeals.vue`：非管理员仅显示只读状态与「仅管理员可切换」标签。
   - `backend/src/test/java/com/healthcheck/growth/GrowthIntegrationTest.java`：更新 `a8_modelRouteHotSwitch` 验证学生/教师 403、管理员成功且落审计；新增 `v6_schemaAndSecurityGuards` 验证 12 张 `ext_` 表、默认关闭、唯一默认索引、`chk_ext_rx_high_guard` 及新增授权用途；修复既有 `a7_mealApi` 硬编码 `"2026-12-24"` 改为动态 `today`（Asia/Shanghai）。
   - `tests/e2e/growth_flow.mjs`：第 6 步同步为学生端只读模型路由栏断言。

### 13.2 实测结果（2026-12-25）
| 检查项 | 实际结果 |
| --- | --- |
| 首轮后端 `mvnw.cmd -B test`（真实 MySQL `127.0.0.1:3307/health_check_test`，Flyway V1–V7 校验通过并迁移至 V6） | `Tests run: 97, Failures: 2, Errors: 0`；**`a8_modelRouteHotSwitch` 通过**、`uk_ext_llm_single_default` 通过；`v6_schemaAndSecurityGuards:1216` 证明 `chk_ext_rx_high_guard` 真实触发（MySQL 3819），仅 Spring 异常类型为 `UncategorizedSQLException`（断言已改为 `DataAccessException` + 包含 `chk_ext_rx_high_guard`）；`a7_mealApi:363` 为既有日期硬编码问题（`V4` 使用 `CURDATE()`，已改动态 `today`，待重跑验证）。 |
| 前端 `vue-tsc --noEmit` / `vitest run` / `vite build` | 退出码 **0**；`Test Files 8 passed (8)`、`Tests 27 passed (27)`；生产构建 `18.63s` 通过。 |
| 后端二次重跑（修复断言后） | **编译失败（受外部并发写入阻断）**：`com/healthcheck/ext/service/ExtConflictDetector.java:[154,158]` `ObjectNode.put` 参数类型错误。 |

### 13.3 并发冲突与未验证项
- **外部并发写入**：`2026-12-25 13:10–13:18` 另一外部会话并发创建了 `backend/src/main/java/com/healthcheck/ext/**`（旧版 V2.0 表结构）与 `V7__ext_v2_placeholder_seed.sql`（`/static/placeholders/...`），并修改了 `HealthCheckApplication.java`、`AppProperties.java`、`application.yml`。为避免互相覆盖，本会话未改动这些文件，已输出逐表整合清单至 `docs/v2_1_ext_reconcile_checklist.md`。
- **未验证项**：修正断言后的 `v6_schemaAndSecurityGuards` 与 `a7_mealApi` 复跑；重启 `18080` 加载新 JAR（当前 PID `36856` 仍为旧代码）；`node tests/e2e/growth_flow.mjs` 复跑。
- **下一步**：停止另一并发会话后，按 `docs/v2_1_ext_reconcile_checklist.md` 将 `com.healthcheck.ext/**`、`V7` 与 `application.yml` 对齐 `V6__ext_v2_schema.sql` 与 V2.1 规范，重跑全量前后端测试、重启 `18080` 并执行 E2E。

---

## 十四、2026-12-25 V2.0 增量扩展落地与验收（8 张 ext_ 表）

### 14.1 关键修复：V6/V7 迁移文件与建表脚本对齐
- 发现 `backend/src/main/resources/db/migration/V6__ext_v2_schema.sql` 曾残留另一版 12 表结构，与 `db/v2/01_ext_schema.sql` 及后端 `com.healthcheck.ext` 的 8 表映射不一致，导致 Flyway 迁移后接口 SQL 全部报列不存在。
- 已用 `db/v2/01_ext_schema.sql`、`db/v2/02_ext_placeholder_seed.sql` 原样覆盖 `V6__ext_v2_schema.sql`、`V7__ext_v2_placeholder_seed.sql`（已比对文件哈希一致）；开发库 `health_check` 启动时 Flyway 从 V5 迁移到 V7。
- `db/v2/03_ext_rollback.sql` 仅删除 8 张 `ext_` 表，不动既有 V1–V5 表；`docs/8_mysql.md` 原稿未改动。

### 14.2 后端与前端实现
- 后端 `com.healthcheck.ext`：8 个实体 / Mapper、OpenAI 兼容 LLM 适配器（DeepSeek/智谱/通用）、AES-256-GCM 密钥托管、滑动窗口熔断、`ExtLlmRouterService` 主备与 GLOBAL/CLASS/BIZ 路由、Append-Only 审计、脱敏快照与冲突检测、FITT-VP 校验、确定性营养区间、高德周边搜索 + TTL 缓存降级 + 占位图三态、超级管理员白名单。
- 前端新增：`api/ext.ts`、`components/VenueImage.vue`；学生端「体测报告分层解读」「健康筛查与训练指南」「营养参考搭配」「附近运动场所」；教师端「训练处方复核」；管理端「模型接入与切换控制台」；`router/index.ts` 与 `AppLayout.vue` 菜单已接入。
- 本地占位图：`frontend/public/static/placeholders/{sports_center,swimming_pool,basketball,gym,park_track,default_venue}.png` 已生成。
- 测试：`ExtCoreUnitTest`（5）+ `ExtV2IntegrationTest`（9 个端到端场景，mock HttpServer 覆盖模型与高德）全部通过；`GrowthIntegrationTest` 的 V6 约束用例已同步为 8 表结构；后端全量 **111/111** 通过。

### 14.3 实测结果（2026-12-25）
| 检查项 | 结果 |
| --- | --- |
| 后端全量测试 `mvnw.cmd test` | Tests run: 111, Failures: 0, Errors: 0, Skipped: 0；BUILD SUCCESS |
| 后端打包 | `mvnw.cmd -DskipTests package` 成功，JAR 约 33.5 MB |
| 前端 `npm run typecheck` / `npm test` / `npm run build` | 0 错误；27/27 通过；生产构建通过 |
| 后端启动 | 18080 监听（PID 16088），Flyway 迁移 V6、V7 成功；日志 `.runtime/logs/backend-v2.out.log` |
| 前端 / 占位图 | 5173 状态 200；`/static/placeholders/basketball.png` 状态 200（11,282 字节） |
| 实时 Smoke | 管理员 console：2 个渠道（DeepSeek/智谱，密钥掩码显示，health=UNKNOWN，等待探测设默认）、6 条占位图配置、`amapConfigured=false`；student_a 分层报告 200、质量评价 200、处方列表 200、营养最新/历史 200、高德降级搜索 200；teacher1 待复核列表 200 |

### 14.4 运行状态与边界
- 当前本地：后端 18080（PID 16088）、前端 5173（PID 53492）、MySQL 3307（PID 36400）。
- 管理端渠道初始 `health_status=UNKNOWN` 且未设默认，需在「模型接入与切换控制台」先"探测"再"设为默认"；未设置默认时 AI 调用自动走纯规则回退。
- 未配置真实 `AMAP_WEB_KEY` 时，附近场所仅从本地缓存降级返回；配置真实 Key 后需重启后端。
- 真实 DeepSeek / 智谱外部联调取决于环境密钥与账户余额，本次端到端测试使用本地 Mock 服务验证熔断、热切换、恢复、冲突拦截与纯规则回退。


---

## 十五、2026-12-25 V2.1 安全与正确性加固（基于已落地 8 表 V2.0）

### 15.1 加固背景与范围
在确认另一会话已完成 8 表 V2.0（`V6`/`V7`、`com.healthcheck.ext`、`frontend` 6 页与占位图）并保持开发库 `health_check` 迁移至 V7 的前提下，保留该可运行基线，不破坏已有表结构与接口，仅执行无侵入安全与正确性加固：

1. **SSRF 防护与禁重定向（P0）**：
   - 新增 `backend/src/main/java/com/healthcheck/ext/service/ExtEndpointGuard.java`：生产默认（`app.ext-v2.allow-private-endpoints=false`）强制 `https`、禁用 `userInfo` 与 `localhost`/`*.local`，并拦截回环、内网（10/172.16/192.168）、链路本地/云元数据（`169.254.169.254`）、CGNAT（`100.64/10`）、多播与 IPv6 ULA（`fc00::/7`）。
   - `ExtAdminService.validateBaseUrl` 与 `OpenAiCompatibleProvider.send` 双重调用校验；`HttpClient` 增加 `followRedirects(HttpClient.Redirect.NEVER)`；`ExtLlmRouterService` 与 `ILLMProvider.ExtProviderTarget` 透传开关（保留 6 参数构造兼容，默认 `false`）。
   - `application.yml` 新增 `app.ext-v2.allow-private-endpoints: ${EXT_ALLOW_PRIVATE_ENDPOINTS:false}`；仅 `ExtV2IntegrationTest` 显式置 `true` 以访问本地 Mock `HttpServer`。
2. **智谱配额错误码 1308/1310 分类（P1）**：
   - `OpenAiCompatibleProvider.parseResponse` 提取 `error.code`；命中 `1308` 或 `1310` 时归类为 `QUOTA_EXCEEDED`（`eligible=false`，零重试立即切备选）。
3. **测试补充与修复**：
   - `ExtCoreUnitTest` 新增 `endpointGuardBlocksSsrf`、`zhipuQuotaCodeClassifiedWithoutRetry`（共 7 个用例）。
   - 保留 `GrowthIntegrationTest` 的 `a7_mealApi` 动态 `today`（`Asia/Shanghai`）修复、`a8_modelRouteHotSwitch`（仅 `ADMIN` 可写+审计）与 `v6_schemaAndSecurityGuards`。

### 15.2 实测结果（2026-12-25 13:51–13:54）
| 检查项 | 实测结果 |
| --- | --- |
| 后端全量测试 `mvnw.cmd -B test` | **Tests run: 113, Failures: 0, Errors: 0, Skipped: 0**；BUILD SUCCESS（47.2s）；`GrowthIntegrationTest` 18/18、`ExtCoreUnitTest` 7/7、`ExtV2IntegrationTest` 9/9 |
| 后端打包与启动 | `mvnw.cmd -B -DskipTests package` 成功；当前后端监听 `18080`（PID `50796`），`GET /api/v1/auth/csrf` 返回 `200`；前端 `5173`（PID `53492`）、MySQL `3307`（PID `36400`）均运行中 |
| 浏览器 E2E `node tests/e2e/growth_flow.mjs` | 在现有演示库（含历史 E2E 数据）下跑通学生甲登录与首页综合提升入口，在第 1 步工作台文案断言处中止（“为什么练它/完成后反馈”三栏未命中，因库内已有既有计划状态而非空库初始态） |
| 前端 `vue-tsc --noEmit` / `vitest run` / `vite build` | 退出码 **0**；`Test Files 8 passed (8)`、`Tests 27 passed (27)`；生产构建 `12.51s` 通过 |
| 实时 HTTP 冒烟（`127.0.0.1:18080` + `5173`） | `student_a` `GET /api/v1/growth/ai/model` → `200`；`student_a`/`teacher1` `POST /api/v1/growth/ai/model` → **`403 FORBIDDEN`**；`admin` `GET /api/v1/ext/admin/console` → `200`；`admin` `POST /api/v1/ext/admin/providers` 传 `http://169.254.169.254/...`、`http://127.0.0.1:18080/v1`、`https://10.0.0.1/v1` 均返回 **`422 INVALID_PROVIDER`**；`5173/` 与 `/static/placeholders/basketball.png` 均 `200` |

### 15.3 剩余未验证项与后续演进建议
- **未验证项**：本轮未重跑浏览器端 `node tests/e2e/growth_flow.mjs`；未配置真实 `AMAP_WEB_KEY`；DeepSeek 账户仍欠费（HTTP 402）。
- **后续演进（非阻断）**：
  1. 生产部署前务必设置独立环境变量 `EXT_CRYPTO_KEY`（当前未设置时会打日志警告并使用本地默认开发密钥）；
  2. 接入真实高德 Key 时建议将 `AmapClient` 迁至高德 **v5 `/v5/place/around`**（`show_fields=photos`）并补 WGS-84 → GCJ-02 转换与学生 `LOCATION` 授权门控；
  3. 后续按 V2.1 `docs/v2_1_task_guide.md` 逐步演进 PAR-Q+/ACSM 电子筛查持久化、GB 45438-2025 导出隐式元数据及 `ext_feature_flag` 动态开关表。
  4. `docs/v2_1_ext_reconcile_checklist.md` 记录的是此前 12 表草案与现行 8 表实现的差异备忘，现已统一以 8 表 V6/V7 为当前运行基线。

---

## 十六、2026-12-25 体测项目字典国标化（V8 迁移与元数据）

### 16.1 实现内容
- **依据**：《国家学生体质健康标准（2014年修订）》（教体艺〔2014〕5号）；沿用既有 `run50`、`jump` 编码，补齐综合提升模块已引用的 `bmi`、`sit_reach`、`pullup`、`run1000` 字典项。
- **迁移** `backend/src/main/resources/db/migration/V8__national_items_metadata.sql`：
  - `items` 新增 `value_type`、`decimal_places`、`direction`、`sex_scope`、`stage_scope`、`standard_source`、`display_order` 及 CHECK 约束；
  - 升级原 `run50`（s、1 位小数、越低越好）、`jump`（cm、整数、越高越好）；
  - 新增 11 项：`height`、`weight`、`bmi`（派生）、`vital_capacity`、`sit_reach`、`pullup`、`situp`、`run1000`、`run800`、`jump_rope_1min`、`shuttle_run_50x8`，共 13 项；均标注适用性别、学段、精度与标准来源。
- **后端**：`Item`、`ItemRequest`、`ItemMapper`、`ItemService` 支持新元数据；`INTEGER` 必须 `decimalPlaces=0`；`stageScope` 仅接受 `ALL` 或 `PRIMARY/JUNIOR/SENIOR/UNIVERSITY` 组合（标准化排序）；保留“被规则引用后单位锁定、不可停用”约束；列表按 `display_order, id` 排序。
- **前端**：`AdminItems.vue` 增加精度、成绩方向、适用性别、适用学段、标准来源列与对应表单控件；`types.ts`、`admin.ts` 同步类型与载荷。
- **边界**：未改动既有 DEMO 规则、批次、成绩与 V1—V7 迁移；未伪造完整国标评分表；实际评分仍走评分规则版本与人工复核门控，坐位体前屈负值录入所需的非负区间假设留待后续规则引擎专项改造。

### 16.2 验证结果（2026-12-25）
| 检查项 | 实测结果 |
| --- | --- |
| 后端测试 `.\mvnw.cmd test` | **Tests run: 113, Failures: 0, Errors: 0, Skipped: 0**，BUILD SUCCESS |
| 前端 `npm run typecheck` / `npm test` / `npm run build` | 退出码 0；8 个测试文件、**27/27** 通过；生产构建成功 |
| Flyway 开发库 | `health_check` 已从 V7 迁移至 **V8**（`V8__national_items_metadata.sql`） |
| 实时 API `GET /api/v1/items`（admin） | 返回 **13 项**，国标元数据齐全 |
| 实时 API `PUT /api/v1/admin/items/{run50}` | `INTEGER` + `decimalPlaces=1` 返回 **422**；合法修改返回 **200** |
| 端口 | 后端 18080、前端 5173 均返回 200 |

> 注：第十六节所述 `V8__national_items_metadata.sql` 在本轮 Task C 前已重命名为 `V9__national_items_metadata.sql`（内容未改），以便按任务要求新增 `V8__ext_feature_flag_and_screening.sql`。当前迁移连续为 V1–V10，详见第十七节。

---

## 十七、2026-12-25 V2.1 收尾：Task A–C 落地与 Task D 干净演示库 E2E 全量验收

### 17.1 本轮实现与迁移编号

- **迁移重编号**：上一轮国标迁移由 `V8__national_items_metadata.sql` 重命名为 `V9__national_items_metadata.sql`（内容未改）；新增 `V8__ext_feature_flag_and_screening.sql`（仅建 `ext_feature_flag`、`ext_health_screening`）与 `V10__ext_consent_purposes.sql`（重建 `growth_consents.purpose` CHECK，允许 `SCREENING` / `LOCATION` / `PSYCHOLOGY`）。当前 V1–V10 连续，已应用 V1–V7 未改动。
- **Task A（高德 v5 + 坐标转换 + 定位授权）**：`AmapClient` 改用 `https://restapi.amap.com/v5/place/around`（`show_fields=photos,business`、`sortrule=distance`、`page_size`/`page_num`）；新增 `AmapCoordinateConverter.wgs84ToGcj02`；`AmapVenueService` 增加 `LOCATION` 授权门控、`GCJ02/WGS84` 入参（WGS-84 内存转换后请求并计算距离）、`AMAP_V5`/`AMAP_V5_FAILED_CACHE`/`LOCAL_CACHE_NO_KEY` 来源标识；缓存不保存查询中心坐标；前端 `StudentExtVenues.vue` 增加坐标系选择、未授权门控与降级来源提示。
- **Task B（GB 45438-2025 隐式标识与打印样式）**：`ExtAnalysisService.AiLayerView` 增加 `contentDigest`（`status|providerCode|actualModelVersion|promptVersion|createdAt|outputJson` 的 SHA-256）；CSV 导出增加 `AI标识` 与 `SHA-256 摘要` 行；`StudentExtReport.vue` 增加 `.print-letterhead`、`.provenance-block`、`@media print`（隐藏侧栏/顶栏/`.no-print`/质量表单，保留三层结构与 AI 生成标识、模型名、Prompt 版本、生成时间、SHA-256 摘要），并修复 390px 下报告层网格/面板被表格最小内容宽度撑开的问题。
- **Task C（V8 灰度开关与筛查持久化）**：`ExtFeatureFlagService` 支持 10s TTL（`app.ext-v2.flag-cache-ttl-ms`，测试设 120ms）、`CLASS > GLOBAL`、未配置默认启用、关闭/DB 异常时回退纯规则；管理端新增 `GET /api/v1/ext/admin/flags`、`PUT /api/v1/ext/admin/flags/{flagKey}`（仅 `requireSuperAdmin`，审计写核心 `audit_logs` 的 `FEATURE_FLAG_CHANGE`）；`ExtTrainingService` 持久化筛查记录（12 项答案、`valid_until = now + 12 月`、HIGH 时 `clearance_required=1`，并撤回既有活跃/已通过处方为 `REFERRAL_ONLY`、清空草案、写转诊建议）。未改 V6 既有表和 V6 审计 CHECK。
- **测试补充**：`ExtCoreUnitTest`（9）、`ExtV2IntegrationTest`（10）、`GrowthIntegrationTest`（18）；测试总数由 113 增至 **116**。

### 17.2 Task D 干净演示库验收：实际命令与结果（2026-12-25 14:42–14:51）

**环境**：Windows / PowerShell 7.6.4；JDK 17（`D:\文件\Java\jdk-17.0.17`）；MySQL 3307；后端 18080（PID 45288）；前端 5173（PID 53492）；演示账号 `student_a`/`teacher1`/`admin` 密码 `Demo@1234`；`.env` 中 `GROWTH_ENABLED=true`、`EXT_V2_ENABLED=true`、`EXT_BOOTSTRAP_FROM_ENV=true`；未设置 `.env` 的 `AMAP_WEB_KEY`，但系统环境变量存在 `GAODE_API_KEY`（按下述 `application.yml` 回退被运行时使用）。

| 步骤 | 实际命令 | 实测结果 |
| --- | --- | --- |
| 1. 重置干净演示库 | `mysql --user=root --host=127.0.0.1 --port=3307 -e "DROP DATABASE IF EXISTS health_check; CREATE DATABASE health_check CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"` | 退出码 0，重建空库 |
| 2. 打包后端 | `cd backend && .\mvnw.cmd -B -DskipTests package` | BUILD SUCCESS（5.1s） |
| 3. 启动后端 | `java -jar target\health-check-backend-1.0.0.jar` | Flyway 成功应用 **10** 个迁移至 v10；Tomcat 18080 启动；`ExtProviderBootstrap` 从环境变量导入 **2** 个模型渠道（DeepSeek、智谱 GLM） |
| 4. 初始化演示数据 | `python scripts\seed_demo_flow.py --base http://127.0.0.1:18080`（首次环境缺少 `requests`，先执行 `python -m pip install requests`） | 退出码 0：历史对照批次 ID 2、批次 1（student_a 86.0 / student_b 84.0 已发布）、student_c 免测申请待审 |
| 5. 增长闭环 E2E | `cd tests\e2e && node growth_flow.mjs` | **退出码 0，全部通过 17/17 项**；截图 28 张写入 `docs/evidence/growth-*.png` |
| 6. 扩展功能 E2E | `node ext_flow.mjs` | **退出码 0，全部通过 9/9 项**；截图 10 张写入 `docs/evidence/ext-*.png` |
| 7. 前端检查 | `cd frontend && npm run typecheck`、`npm test -- --run`、`npm run build` | 退出码均为 0；`8 passed` 测试文件、**27/27** 通过；生产构建 20.69s 通过 |
| 8. 后端全量测试 | `cd backend && .\mvnw.cmd -B test` | **Tests run: 116, Failures: 0, Errors: 0, Skipped: 0**；BUILD SUCCESS |

### 17.3 E2E 实际覆盖与数据库观察（仅记录本轮实测）

- **`growth_flow.mjs` 17/17**：13 个步骤覆盖首页综合提升入口、4 张授权卡片（仅开启 PROFILE/TRAINING/NUTRITION 三项核心授权，LOCATION 留给扩展页验证）、体质画像与情景模拟、训练计划预览确认、课次打卡、食堂搭配、周报生成待复核（等待真实模型响应后断言复核前不展示正文）、教师复核、复核后可见、班级汇总、模板/菜品维护、越权拦截、**390px 下 7 个综合提升页面无横向溢出**。
- **`ext_flow.mjs` 9/9**：
  1. 体测报告三层结构 + AI 标识/模型名/Prompt 版本/生成时间/SHA-256 摘要 + `emulateMedia('print')` 断言侧栏/顶栏/`.no-print` 隐藏且摘要块保留；
  2. 训练筛查 LOW 风险生成 FITT-VP 草案并提交复核；
  3. 教师复核通过并锁定、学生端同步显示；
  4. 营养参考区间与三餐搭配；
  5. **未授权 LOCATION 时页面展示门控提示**；授权后周边搜索返回 **12 条、`dataSource=AMAP_V5`**，至少 1 张图片加载成功；
  6. 管理端模型控制台展示 2 个渠道、高德 Web Key 配置状态与默认渠道/可设默认状态；
  7. **390px 下学生端 4 个扩展页无横向溢出**（`scrollWidth=390`）。
- **数据库实测观察（`health_check`）**：`ext_llm_analysis_output` 中 `REPORT_EXPLAIN` 与 `PRESCRIPTION` 为 `SUCCESS`（`provider_code=zhipu`、`actual_model_version=glm-5.3-flash`、`is_fallback_switch=1`），两次 `NUTRITION` 为 `FALLBACK_RULE`；`ext_ai_audit_log` 计数 `LLM_CALL=2`、`MANUAL_REVIEW=1`、`FALLBACK_RULE=2`；`ext_health_screening` 为 `LOW/ACTIVE`、`valid_until=2027-12-25`；`ext_training_prescription` 为 `APPROVED`（`reviewer_id=2`）；`growth_reviews` 为 `APPROVED`、`model_source=MODEL`、`model_name=glm-5.3-flash`；`ext_llm_provider_cfg` 的 DeepSeek 与智谱均 `is_default=0`、`health_status=UNKNOWN`（尚未执行探测设默认）。

### 17.4 本轮发现并修复的问题（实际失败项）

- 首次 `growth_flow.mjs` 失败：授权页因 Task A 新增 LOCATION 卡片，脚本仍断言 3 张卡片 → 改为断言 4 张卡片但只开启 3 项核心授权；第二次失败：周报生成等待 1.6s 短于真实模型约 9s 响应，页面仍为“尚未生成” → 改为等待 `/me/reviews/generate` POST 2xx 与“待教师复核”渲染后再断言。
- 首次 `ext_flow.mjs` 失败：`/student/ext/report` 在 390px 视口 `scrollWidth=550`，根因是 `.layer-grid` 单列使用 `1fr` 且 `.panel` 未设 `min-width:0`，被 Element Plus 表格最小内容宽度撑开 → 改为 `minmax(0, 1fr)`、`.layer-grid > *`/`.panel` `min-width:0` 后复测通过。
- `ext_flow.mjs` 适配 Task A/C/D：补充未授权 LOCATION 门控与授权流程、报告打印样式断言、无 Key/高德异常时按降级来源显式验收、管理端 Key/渠道状态兼容，以及 390px 四个扩展页检查。

### 17.5 未验证项与边界（不得外推为已实测）

- **真实外部模型渠道**：本轮 E2E 观察到智谱 `glm-5.3-flash` 实际返回（报告、训练处方、增长周报）；**未**在管理端执行渠道探测/设默认，**未**验证 DeepSeek 真实连通性与质量（渠道仍 `UNKNOWN`、非默认）；管理端主备手动热切换/熔断/恢复的真实外部切换未在本轮浏览器 E2E 演练，仅由 Mock 集成测试覆盖。
- **高德降级分支**：本轮命中真实 `AMAP_V5`（12 条结果）；`LOCAL_CACHE_NO_KEY` 与 `AMAP_V5_FAILED_CACHE` 的浏览器页面仅在代码与 Mock 集成测试中验证，本轮真实环境未触发。
- **打印**：通过 Chromium `emulateMedia({ media: 'print' })` 断言计算样式并截图 `docs/evidence/ext-01b-report-print.png`；未验证物理打印机、系统打印对话框与“另存为 PDF”产物分页。
- **移动端**：390px 为桌面 Chromium 移动视口仿真（非真机）；实测无横向溢出，但全局顶栏在 390px 下用户名竖排换行属于既有全局样式，不在本轮改动范围。
- **未做浏览器 E2E 的分支**：高风险筛查撤回既有处方、`ext_feature_flag` 动态开关 10s TTL 回退、管理端灰度开关 `GET/PUT /api/v1/ext/admin/flags` 均由 `ExtV2IntegrationTest` 覆盖，本轮未再补浏览器脚本。
- **当前运行状态**：后端 18080（PID 45288）与前端 5173（PID 53492）、MySQL 3307 运行中；演示库处于本轮 seed + growth_flow + ext_flow 后的可演示状态。

---

## 十八、2026-12-25 V2.1 未验证项补验（真实渠道、PDF 分页、灰度回退、高风险撤回、场所降级）

### 18.1 补验范围与产物

- 新增浏览器补验脚本 `tests/e2e/ext_advanced_verify.mjs`：
  - `main` 模式：管理端真实渠道探测/设默认、报告 PDF 导出、灰度开关关闭与恢复、高风险筛查撤回处方；
  - `venues` 模式：按 `EXPECT_DATA_SOURCE` 验收学生端附近场所降级页面，支持 `SCREENSHOT` 指定截图文件名。
- 补验证据：`docs/evidence/ext-advanced-main-report.json`、`docs/evidence/ext-advanced-venues-report.json`（最后一次 `AMAP_V5_FAILED_CACHE` 结果，无 Key 结果见 `taskE-venues-nokey.log`）、`docs/evidence/ext-report-print.pdf`、`ext-09` 至 `ext-14` 截图；过程日志为根目录 `taskE-*.log`。
- **注意**：`ext_advanced_verify.mjs` 的 `main` 模式会修改默认渠道、写入 `ext_feature_flag`、产生 HIGH 风险筛查并撤回既有处方；运行后须按 18.2 恢复干净演示库，不能直接作为幂等回归脚本重复执行。

### 18.2 实际命令与实测结果

| 验证项 | 实际命令 / 操作 | 实测结果（仅记录实际观测） |
| --- | --- | --- |
| 真实渠道探测与设默认 | `cd tests\e2e && node ext_advanced_verify.mjs main`（脚本经管理端 UI/API 触发 probe 与设默认） | DeepSeek probe：`healthy=false`、`message="HTTP 402"`、延迟约 507ms、模型 `deepseek-flash`；智谱 probe：`healthy=true`、`message="连通性校验通过（HTTP 200）"`、延迟约 744ms、模型 `glm-5.3-flash`。智谱已为全局默认，设默认 UI 步按脚本逻辑跳过；默认渠道为 `zhipu / glm-5.3-flash`。 |
| 默认渠道真实报告生成 | 同上（学生端重新生成体测报告） | `status=200`、`aiStatus=SUCCESS`、`aiGenerated=true`、`provider=zhipu`、`model=glm-5.3-flash`、`fallbackSwitch=false`。因 DeepSeek 不健康，**真实双渠道手动互切步骤被脚本跳过**。 |
| 报告实际 PDF 分页与打印样式 | 脚本通过 Chromium `page.pdf()` 导出 `docs/evidence/ext-report-print.pdf`；Python `pypdf` 解析并复核两页渲染 | 文件 **243554 字节**、共 **2 页 A4**；第 1 页含第一层/第二层，第 2 页含第三层；抽取文本命中 `第一层`、`第二层`、`第三层`、`AI生成`、`glm-5.3-flash`、`ext-v2.0-report`、`SHA-256` 与 64 位十六进制摘要。 |
| 灰度开关 10s 动态回退 | 脚本调用 `PUT /api/v1/ext/admin/flags/V2_REPORT_AI`（`scopeType=GLOBAL`、`scopeKey=*`、`enabled=false`），等待 11s 后生成报告并检查页面 | 关闭返回 `200`；11s 后报告返回 `aiStatus=FALLBACK_RULE`、`aiGenerated=false`；页面 provenance 显示“纯规则回退”且保留 SHA-256 摘要（截图 `ext-10-report-flag-fallback.png`）；审计 `conflict_detail` 含“灰度开关 V2_REPORT_AI 已关闭，回退纯规则解释”。 |
| 灰度开关恢复 | 同一接口置 `enabled=true`，等待 11s 后重新生成报告 | 报告恢复 `aiStatus=SUCCESS`、`aiGenerated=true`、`provider=zhipu`（截图 `ext-11-report-flag-restored.png`）。 |
| 高风险筛查与撤回既有处方 | 学生甲在训练扩展页提交含“胸痛、胸闷、头晕或晕厥”的筛查 | 新建筛查 `id=5`：`screeningLevel=HIGH`、`state=REFERRAL_ONLY`、`fittVpDraft` 为空、带转诊建议；原有处方 `id=1–4` 全部变为 `REFERRAL_ONLY` 且草案清空（页面截图 `ext-12-high-risk-referral.png`）。数据库 `ext_health_screening` `id=5` 为 `HIGH`、`clearance_required=1`、`ACTIVE`、`valid_until=2027-12-25 14:58:05`；旧处方均带“最新健康筛查（#5）提示高风险…”建议。`main` 模式 5 项断言全部通过、退出码 0。 |
| 高德无 Key 浏览器降级 | 清空 `ext_venue_cache`（0 行），移除 `AMAP_WEB_KEY`/`GAODE_API_KEY` 环境变量重启后端；执行 `EXPECT_DATA_SOURCE=LOCAL_CACHE_NO_KEY SCREENSHOT=ext-13-venues-no-key.png node ext_advanced_verify.mjs venues` | 响应 `source=LOCAL_CACHE_NO_KEY`、`degraded=true`、`cacheUsed=false`、`venues=0`；message 为“未配置高德 Web 服务 Key（AMAP_WEB_KEY），当前为本地缓存降级模式（非实时高德数据），但当前范围内没有可用缓存”。页面降级提示与空状态正常（截图 `ext-13-venues-no-key.png`），退出码 0。 |
| 高德异常 Key 浏览器降级 | 以 `AMAP_WEB_KEY=hc-invalid-key-for-e2e` 且移除 `GAODE_API_KEY` 重启后端；执行 `EXPECT_DATA_SOURCE=AMAP_V5_FAILED_CACHE SCREENSHOT=ext-14-venues-failed.png node ext_advanced_verify.mjs venues` | 响应 `source=AMAP_V5_FAILED_CACHE`、`degraded=true`、`venues=0`；message 为“高德接口返回失败：INVALID_USER_KEY（10001），已降级使用本地缓存（非实时高德数据），但当前范围内没有可用缓存”。页面正常（截图 `ext-14-venues-failed.png`），退出码 0，报告写入 `docs/evidence/ext-advanced-venues-report.json`。 |

### 18.3 干净演示库基线恢复（补验之后）

- **首次恢复失败**：重置库后运行 `python scripts\seed_demo_flow.py --base http://127.0.0.1:18080` 在 `[4/7]` 报“报告任务等待超时”。排查确认报告实际在约 13s 后 `COMPLETED`（`reports.id=1`、`model_name=glm-5.3-flash`），根因是 `seed_demo_flow.py` 的 `wait_report` 仅等待 80×0.15s=12s，短于真实模型偶发生成耗时。已将等待上限放宽为 400×0.15s≈60s（`scripts/seed_demo_flow.py`），未改业务逻辑与演示数据。
- **恢复步骤与结果**：
  1. 停止后端、`DROP/CREATE DATABASE health_check`；使用正常环境配置重启后端（当前 PID **2868**，Flyway 应用 V1–V10、`ExtProviderBootstrap` 导入 2 个真实模型渠道）。
  2. `python scripts\seed_demo_flow.py --base http://127.0.0.1:18080` → **退出码 0**：历史对照批次 ID 2、批次 1（student_a 86.0 / student_b 84.0 已发布）、student_c 免测申请待审，日志 `taskE-seed.log`。
  3. `cd tests\e2e && node growth_flow.mjs` → **退出码 0，17/17 全部通过**，日志 `taskE-growth-baseline.log`。
  4. `node ext_flow.mjs` → **退出码 0，9/9 全部通过**，日志 `taskE-ext-baseline.log`；高德真实 `AMAP_V5` 12 条结果路径再次通过。
- **当前运行状态**：后端 18080（PID 2868）、前端 5173（PID 53492）、MySQL 3307（PID 36400）；`health_check` 处于 seed + growth_flow + ext_flow 后的干净可演示基线，本轮补验产生的开关、HIGH 风险筛查与撤回状态已随重置清除。

### 18.4 本轮失败/修正记录

- `ext_advanced_verify.mjs` 首次 `main` 运行在恢复开关后，真实智谱偶发返回未通过既有输出校验（`numericClaims 必须为数组`）而断言失败；核查数据库 `enabled=1`、审计为模型校验回退（非开关缓存问题）。脚本改为对真实模型生成最多重试 3 次，并在默认渠道已符合预期时跳过 UI 设默认步骤，复跑全部通过。
- 无 Key 降级首轮断言页面存在“数据来源：”文本失败：0 条结果时前端只渲染降级提示与空状态，不渲染 source chip；调整断言后通过。
- `seed_demo_flow.py` 报告等待 12s 超时（见 18.3）放宽至约 60s 后恢复成功。
- 补验期间数据库出现过一条 `HOT_SWAP` 日志（id=3，2026-12-25 14:58:33，`zhipu glm-5.3-flash → deepseek deepseek-flash`，原因“连续失败达阈值（窗口 2 次，最后原因 TIMEOUT）”）及额外低风险处方 id2–4，**不是** `ext_advanced_verify.mjs` 主动触发，来源未确认；因此不把该单条记录计入本轮受控验证结论。

### 18.5 仍不可验证 / 边界（不得外推为已实测）

- **DeepSeek 真实渠道**：仍因账户余额不足返回 HTTP 402，因此真实 DeepSeek ↔ 智谱双渠道手动互切、真实外部主备熔断/恢复未在本轮受控执行（仅既有 Mock 集成测试覆盖）；`main` 报告中的“双渠道互切”为明确跳过状态。
- **无 Key 且有缓存场馆**：本轮清空 `ext_venue_cache` 后仅验证了“无 Key + 空缓存”浏览器路径；有缓存时的本地缓存展示未单独浏览器验证（有真实 Key 的 `AMAP_V5` 12 条结果由 `ext_flow.mjs` 验证）。
- **物理打印**：未测试物理打印机与系统打印对话框；已用 Chromium `page.pdf()` 实际导出 2 页 PDF 并解析与视觉复核，覆盖打印样式和分页。
- **真机移动端**：390px 仍为无头 Chromium 视口仿真，未测真机；全局顶栏用户名竖排换行为既有全局样式。
- **补验脚本副作用**：`ext_advanced_verify.mjs main` 非只读，重跑后会使演示库偏离基线，须重置并重跑 `seed_demo_flow.py`（再按需跑 `growth_flow.mjs` / `ext_flow.mjs`）恢复。

---

## 十九、2026-12-25 收尾：默认模型渠道真实设默认与 ext_flow 重复执行修复

### 19.1 默认渠道探测与设默认（真实外部接口）
- 管理端 `POST /api/v1/ext/admin/providers/{id}/probe`：DeepSeek → `healthy=false`、`HTTP 402`（账户余额不足）；智谱 → `healthy=true`（HTTP 200）、模型 `glm-5.3-flash`、延迟约 0.7 秒。
- `POST /api/v1/ext/admin/providers/2/default` → 200：智谱成为全局默认（`isDefault=true`、`healthStatus=HEALTHY`），`ext_llm_switch_log` 新增 1 条 `MANUAL` 日志；`GET /api/v1/ext/admin/console` 的 `activeSummary` 为 `DEFAULT=zhipu/glm-5.3-flash|ROUTE=zhipu/glm-5.3-flash|OVERRIDE=zhipu/glm-5.3-flash`，`amapConfigured=true`。
- `POST /api/v1/ext/admin/providers/1/default`（DeepSeek，欠费）→ **422 `PROVIDER_UNHEALTHY`**「连通性校验未通过，不能设为默认生效：HTTP 402」，当前默认渠道保持不变。

### 19.2 ext_flow.mjs 重复执行竞态修复
- 现象：在已有历史处方的演示库上重复运行 `ext_flow.mjs` 时，第 2 步“生成训练指南草案”后只等待 `.rx-tab` 出现（历史处方令其立即可见），未等创建接口返回就继续，新建处方停留在 `DRAFT`，随后教师端待复核列表为空而失败。
- 修复：第 2 步改为等待 `POST /api/v1/ext/students/me/prescriptions` 返回 2xx 后再断言并等待「提交教师复核」按钮，点击后等待 `POST .../{id}/submit` 返回 2xx，再断言页面出现“已提交，等待体育教师复核”。
- 复测（智谱为默认渠道的最终演示库）：`node tests/e2e/ext_flow.mjs` → 退出码 **0**，8/8 项全部通过（报告三层 + 打印样式、训练指南生成→教师复核→学生端可执行、营养参考区间与三餐搭配、高德 v5 返回 12 条结果且图片加载成功、管理端默认渠道与高德状态、390px 无横向溢出），三个会话均无未预期控制台错误。

### 19.3 当前运行状态
- 后端 18080、前端 5173、MySQL 3307 运行中；演示库默认模型为 `zhipu / glm-5.3-flash`（HEALTHY），DeepSeek 为 `UNHEALTHY`（HTTP 402）保留为故障对照；Flyway 处于 V10。

---

## 二十、2026-12-25 修复附近运动场所高德实景图不显示（图片已入库但前端未发起加载）

### 20.1 问题与根因
- **现象**：学生端「附近运动场所」中高德返回 `photoStatus=VALID` 的场所（如福州鼓岭聚英山庄）卡片未显示商家实景图，全部落到 `示意图/暂无图片` 占位图，尽管 `ext_venue_cache` 中已写入 `photo_url`（聚英山庄为 `https://store.is.autonavi.com/showpic/aca267b9f569613beb87167d256869ed`，`photo_status=VALID`）。
- **根因**：`frontend/src/components/VenueImage.vue` 中 `<img>` 位于 `v-if="phase === 'loading'"` 的 `v-else` 分支；当 `reset()` 把 `phase` 置为 `loading` 时，真实 `<img>` 根本没有挂载，3 秒定时器触发后直接切到占位图，浏览器从未请求高德图片 URL。既有 E2E 仅统计 `img.naturalWidth > 0`，把占位图误判为成功。

### 20.2 修复内容
- `VenueImage.vue`：加载态改为独立绝对定位遮罩，`<img>` 只要未 `placeholderBroken` 就始终挂载并发起真实请求；超时改由 `@loadstart` 启动（兼容 `loading="lazy"`，未进入视口不提前超时），超时阈值放宽到 8 秒；真实图失败切到占位图后，占位图 `load` 不再把错误态改回正常态，“加载失败/超时”标注与重试按钮可正常保留。
- 高德图片 URL 统一 HTTPS：`AmapClient` 入库前把 `http://` 图片地址规范为 `https://`；`VenueImage.vue` 展示时同样兼容历史缓存中的 `http://` 地址，避免 HTTPS 部署被混合内容策略拦截。
- `tests/e2e/ext_flow.mjs`：场所有效实景图时新增校验——至少 1 张非 `/static/placeholders/` 的实景图 `naturalWidth > 0` 且出现“图片来源：高德地图”标注，防止占位图再次被误判。

### 20.3 验证结果
| 检查项 | 实测结果 |
| --- | --- |
| 浏览器页面实测（`student_a`，`/student/ext/venues`） | 8 个 `photoStatus=VALID` 场所全部实际加载高德实景图（`naturalWidth` 分别为 500/375/333/1080/375/375/500/375），均显示“图片来源：高德地图”；**福州鼓岭聚英山庄** `naturalWidth=375` 并显示商家门头照片 |
| 证据截图 | `docs/evidence/ext-06-student-venues.png` 已更新为实景图正常展示 |
| 数据库 | `ext_venue_cache` 中聚英山庄 `photo_url=https://store.is.autonavi.com/showpic/aca267b9f569613beb87167d256869ed`；新请求的图片 URL 已由后端统一为 HTTPS |
| 后端全量测试 | `backend\mvnw.cmd -B test` → **Tests run: 116, Failures: 0, Errors: 0, Skipped: 0**，BUILD SUCCESS |
| 前端检查 | `npm run typecheck`、`npm test -- --run`（8 文件 **27/27**）、`npm run build` 退出码均为 0 |

> 注：本轮未重跑 `ext_flow.mjs` 全量流程以免再次改动演示库状态；已通过独立浏览器检查覆盖本次场所图片缺陷并更新对应截图。

---

## 二十一、2026-12-25 DeepSeek 欠费期间切换智谱为主模型并闭环全部扩展 AI 功能

### 21.1 背景与配置（DeepSeek HTTP 402 期间保护）
- DeepSeek 账户余额不足（HTTP 402），此前一次营养搭配超时触发 `HOT_SWAP` 把全局覆盖切到已欠费的 deepseek。本轮通过管理端 API 处理：
  - `PUT /api/v1/ext/admin/providers/2`（智谱）：`timeoutMs=90000`、`maxRetries=1`，熔断阈值/窗口/冷却保持 2/60/60；
  - `PUT /api/v1/ext/admin/providers/1`（DeepSeek）：`isEnabled=false`（`tryHotSwap` 只会切到启用渠道，停用可避免熔断再把流量切到 402 渠道），`healthStatus=UNHEALTHY`（HTTP 402）保留记录，充值后再启用；
  - `POST /api/v1/ext/admin/routes/switch {scopeType:'GLOBAL', providerId:2}` → 全局默认/路由/覆盖均为 `zhipu/glm-5.3-flash`，`ext_llm_switch_log` 新增 `MANUAL deepseek→zhipu`（共 3 条，本轮之后无新的 `HOT_SWAP`）；
  - `.env` 追加 `EXT_MODEL_TOTAL_BUDGET_MS=110000`（`.env.example` 已有同名项，默认 55000）。
- 修正 19.3 记录：DeepSeek 现已**停用**（不是“保留为故障对照的启用渠道”），当前仅智谱一个启用渠道。

### 21.2 根因：智谱 GLM-5.3-Flash 始终思考导致长生成超时
- 重启后实测报告解读 13.9s SUCCESS，但营养搭配 110.1s 超时（两次 zhipu 各用满超时）回退规则模板。
- 直接调用 `https://open.bigmodel.cn/api/paas/v4/chat/completions` 探测参数：
  | 请求体参数 | 结果 |
  | --- | --- |
  | 无 | 200，有 `reasoning_content`（约 1.7s） |
  | `thinking:{type:'disabled'}` / `{type:'low'}` | 400 `code=1210`「该模型始终思考，不支持关闭思考；请使用 low、high 或 max。」 |
  | `thinking:{type:'enabled',effort:'low'}` / `{effort:'low'}` / `{type:'enabled',budget_tokens:512}` | 200，仍有 100~335 字符 `reasoning_content` |
  | `reasoning_effort:'medium'` | 400 `code=1210` |
  | **`reasoning_effort:'low'`** | **200，`reasoning_content` 为空，连通性探测 0.87s；真实营养搭配提示词 6.8s / 6.0s / 7.7s，3/3 输出合格** |

### 21.3 代码改动
- `ext/llm/OpenAiCompatibleProvider.java`：请求体序列化前新增 `protected void applyProviderParams(Map<String,Object> body)` 扩展点（默认空实现），适配器子类可追加供应商特有参数。
- `ext/llm/ZhipuProvider.java`：覆写 `applyProviderParams`，固定追加 `reasoning_effort=low`（注释说明该模型始终思考、默认档位生成 60~110s，输出仍由既有规则校验兜底）。
- `ext/service/ExtNutritionService.java`：`validateCombos` 未通过时，把校验原因拼入用户负载**重试一次**（「上一次输出未通过校验：…请严格修正后重新只输出 JSON 对象」），仍不合格才回退规则模板。原因：低思考档位下 2 次实测中出现 1 次 `meals 名称不是早餐/午餐/晚餐` 的格式偏差。`audit`/`output` 记录的脱敏输入仍为原始 `targetJson`。

### 21.4 验证结果（均真实调用智谱）
| 检查项 | 实测结果 |
| --- | --- |
| 后端全量测试 | `mvnw.cmd -B test` → **Tests run: 116, Failures: 0, Errors: 0, Skipped: 0**，BUILD SUCCESS |
| 报告解读 `POST /ext/students/me/reports/explain {refresh:true,testId:2}` | 5.1s，`status=SUCCESS`，`providerCode=zhipu`，`glm-5.3-flash`，`isFallbackSwitch=false`（output id 13、18） |
| 发展性描述 `POST /ext/students/me/quality-evaluation {refresh:true}` | 5.3s，`status=SUCCESS`，`zhipu/glm-5.3-flash`（output id 14） |
| 营养搭配 `POST /ext/students/me/nutrition` | 连续 3 次（测试库+演示库共 4 次）：8.4s / 7.6s / 6.9s / 6.2s，`status=SUCCESS`，`aiGenerated=true`，`zhipu/glm-5.3-flash`（output id 15~17、20） |
| 训练指南 `POST /ext/students/me/prescriptions`（经 E2E 全流程） | `PRESCRIPTION` `status=SUCCESS`，`zhipu`（output id 19），教师复核通过 |
| 端到端 `node tests/e2e/ext_flow.mjs` | 退出码 0，**8/8 项全部通过**（报告/训练指南→复核→学生端同步/营养/高德 v5 12 条/管理端控制台/390px），三会话无未预期控制台错误 |
| 数据库核对 | `ext_llm_analysis_output` 最近 12 条中所有 `zhipu` 调用（REPORT_EXPLAIN、QUALITY_EVAL、NUTRITION、PRESCRIPTION）均为 `SUCCESS`；`ext_llm_switch_log` 仍为 3 条，无新增 `HOT_SWAP` |

### 21.5 运行状态与 DeepSeek 充值后的热切换步骤
- 当前：后端 18080（`java -jar target\health-check-backend-1.0.0.jar`，工作目录 `backend`，日志 `.runtime\logs\backend-v2.out.log`）已用新包重启；前端 5173 运行中；MySQL 3307；Flyway V10。默认/路由/覆盖均为 `zhipu/glm-5.3-flash`，DeepSeek `isEnabled=0`、`UNHEALTHY(HTTP 402)`。
- 充值后切换（无需改配置、重启或改代码）：
  1. 管理端 `PUT /api/v1/ext/admin/providers/1` `{isEnabled:true}` 重新启用 DeepSeek；
  2. `POST /api/v1/ext/admin/providers/1/probe`，健康校验通过（`healthy=true`）后；
  3. `POST /api/v1/ext/admin/routes/switch {scopeType:'GLOBAL', providerId:1}`（或 `.../providers/1/default`）设为全局默认，即完成热切换；如需再切回智谱同理。前端「模型接入与切换控制台」也可完成上述操作。
- 未决：未修改前端 `AI_TIMEOUT=120000` 与总预算 110s（智谱低思考档位下单次调用已稳定在 5~9s，暂无需再调）。

### 22. 需求分析口径修正与教师端“学生成绩登记”显式入口

### 22.1 需求口径（本轮写入 `docs/需求分析.md`）
- 教师核心职能明确为：**学生体育测试成绩登记**、所授班级学生名单查看/导出、教案编写提交、执行系统分配任务；训练模板/教案审核通过归管理员。
- 新增 `3.3.1 学生体育测试成绩登记执行流程`：教师从“学生成绩登记”进入 → 选择授权批次 → 学生名单与进度 → 逐条录入 / CSV 预检导入 → 评分 → 生成报告 → 复核 → 发布，对应既有可执行系统。
- 保留并细化 `3.3.2 体测数据提交最终日期与落库纠错流程`：未落库且提交最终日期前可修改/驳回/删除草稿；到期或最终提交后自动落库锁定；落库后教师只读，须向管理员提交纠错申请，审批通过后生成留痕修订版本。

### 22.2 前端改动（仅教师端入口与名单弹窗，未改后端与数据）
- `frontend/src/layouts/AppLayout.vue`：教师侧栏“教学工作台”改为“学生成绩登记”。
- `frontend/src/router/index.ts`：`/teacher` 路由标题改为“学生体育测试成绩登记”。
- `frontend/src/views/teacher/TeacherHome.vue`：页头/批次区/按钮明确“学生成绩登记”；“已授权班级”增加“查看名单”按钮与弹窗，调用既有 `GET /classes/{id}/members`，仅展示学生学号/姓名/账号状态，并支持导出学生名单 CSV；逐条录入与 CSV 导入仍在批次页签保留。
- 未修改任何已入库体测指标、历史成绩、已发布结果或 Flyway 迁移。

### 22.3 验证结果
- 前端：`npm run typecheck` 通过；`npm test -- --run` 8 个测试文件 27/27 通过；`npm run build` 构建成功。
- 未验证项：本轮未跑浏览器点击回归（本机未找到 Playwright 包）；教师名单接口独立 PowerShell 调用因 CSRF 校验返回 403，未绕过 CSRF 重试；页面权限与接口复用既有已通过 E2E 的 `GET /classes/{id}/members`。
- 待后续开发：教师端训练模板审核迁至管理员、批次提交最终日期/落库封存/落库后纠错申请审批。

### 23. 管理员班级成长汇总改为“治理视角”可见（教师端仍保留小样本抑制）

### 23.1 原因与规则
- 现象：管理员进入班级成长汇总仍看到“参与学生 1 人，少于 5 人，为保护隐私不展示班级汇总”。
- 原因：管理员本来就有全部班级访问权限（`AccessService.requireStaffClassAccess` 对 ADMIN 直接放行），但 `GrowthReviewService.classGrowth` 对小样本抑制未区分角色，`ADMIN` 也被 `participantCount < 5` 拦住；此前的“教学视角”让管理员无法行使全局核查职责。
- 调整后规则：
  - 教师端：`participantCount < 5` 继续 `suppressed=true`，不展示汇总数字；
  - 管理员治理视角：可查看所有班级聚合计数（参与人数、计划数、到期/完成课次、完成率、关注项目分布），仍不展示学生个人明细与排名；
  - 管理员查看小样本汇总时写入 `audit_logs`（`action=GROWTH_CLASS_SUMMARY_SMALL_GROUP_VIEW`，`target_type=class`）。

### 23.2 代码与文档改动
- `backend/src/main/java/com/healthcheck/growth/service/GrowthReviewService.java`：`classGrowth` 增加 `adminGovernanceView = legacyAccessService.isAdmin(staff)`；仅教师触发小样本抑制；管理员小样本查看写审计；按角色生成提示文案。
- `backend/src/test/java/com/healthcheck/growth/GrowthIntegrationTest.java`：新增管理员治理视角断言（`suppressed=false`、`participantCount=3`、`planCount=3`、提示含“管理员治理视角”、审计日志存在），教师端抑制断言保留。
- `frontend/src/views/teacher/TeacherGrowthClass.vue`：按登录角色切换页头（管理端 · 治理视角 / 教师端 · 综合提升）、说明文案、班级筛选标签与空态文案。
- `frontend/src/layouts/AppLayout.vue`：管理员菜单“成长汇总（教学视角）”改为“班级成长汇总（治理视角）”。
- 同步更新 `docs/需求分析.md`、`docs/architecture.md`、`docs/api.md`、`docs/growth-baseline.md` 的小样本口径。

### 23.3 验证结果
- 后端：`mvnw.cmd -B test` → **Tests run: 116, Failures: 0, Errors: 0, Skipped: 0**；`mvnw.cmd -B -DskipTests package` 构建成功。
- 前端：`npm run typecheck` 通过；`npm test -- --run` 27/27 通过；`npm run build` 通过（首次因 Windows 临时目录 esbuild 清理权限失败，改用项目内临时目录后成功，临时目录已删除）。
- 实测接口（已重启 18080 后端，演示库当前周 `2026-12-21`，班级 1）：
  - `admin`：`suppressed=false`，`participantCount=1`，`planCount=1`，提示含“管理员治理视角”；
  - `teacher1`：`suppressed=true`，`suppressReason=SMALL_GROUP`。
- 运行状态：后端 18080 已启动（更新后 jar，日志 `.runtime\logs\backend-admin-view.out.log`）；前端 5173 运行中；MySQL 3307。

### 24. 学生体测成绩单补充数据字典考核口径

### 24.1 改动内容
- 后端 `ScoreItemView` 与 `TestQueryService.buildScoreItems`：为每条成绩项附带项目字典元数据 `category / valueType / decimalPlaces / direction / allowNonPositive / sexScope / stageScope / standardSource / description`；学生端「我的体质档案」「历史成绩详情」和教师/管理端成绩详情共用同一 DTO。
- 后端 `ExtDesensitizationGateway`：分层报告第一层 `measured` 同步附带上述字典字段（不写入 AI 脱敏快照，避免影响模型校验）；`ExtAnalysisController` 的分层 CSV 导出在「说明」列追加「数据字典依据」。
- 前端新增 `frontend/src/utils/itemMeta.ts`：统一生成精度/方向/性别/学段文案。
- `frontend/src/components/ScoreBreakdown.vue`：每条成绩项展示分类、精度（含可录 0/负值）、成绩方向、适用性别/学段，以及标准来源与说明。
- `frontend/src/views/student/StudentExtReport.vue`：第一层「实测结果」表增加「考核数据字典」列（分类/精度/方向/适用人群/标准来源/说明），屏幕、打印和导出均可见。
- `frontend/src/api/types.ts`、`frontend/src/api/ext.ts`：补充字段类型定义。

### 24.2 验证结果
- 后端 `mvnw.cmd -B test`：**124/124** 通过（新增 `ApiIntegrationTest` 成绩项字典断言、`ExtV2IntegrationTest` 分层报告与 CSV 字典断言）。
- 前端：`npm run typecheck` 通过；`npm test -- --run` 27/27 通过（保留并扩展 `ScoreBreakdown.test.ts` 字典展示断言）；`npm run build` 通过。
- 实测接口（重启 18080 后，学生 `student_a`）：
  - `GET /api/v1/me/tests/{id}`：`run50` 返回 `category=速度, decimalPlaces=1, direction=LOWER_BETTER, sexScope=ALL, stageScope=ALL, standardSource=《国家学生体质健康标准（2014年修订）》`；
  - `GET /api/v1/ext/students/me/reports/layered`：`measured[0]` 同步包含字典字段；
  - `GET /api/v1/ext/students/me/reports/export`：CSV 含「数据字典依据」。
- 未改动任何已入库学生体测成绩与历史结果，未新增数据库迁移。

### 24. 国家学生体质健康标准（2014 年修订）大学组正式评分体系落地

### 24.1 背景与目标
- 上一轮审计确认的最基础 P0 缺口：《国家学生体质健康标准（2014年修订）》大学组正式评分未落地（仅有演示规则集 DEMO_2024）。
- 本轮目标：落地国标规则集（按“年级+性别”分组）、允许坐位体前屈/引体向上/仰卧起坐非正值录入、BMI 由身高体重派生、加分分档与 120 分封顶、学生性别年级维护，并贯通录入→评分→报告→审核→发布全链路。

### 24.2 规则与数据（后端）
- 新增生成器 `scripts/gen_v11_national_rules.py` → `backend/src/main/resources/db/migration/V11__national_standard_rule_set.sql`（1004 条规则，8 个分组 UG1_M~UG4_F；权重 15/15/20/10/10/10/20；BMI 区间男女不同；高优项低于最低档记 0 分；计时项左闭右开按 δ 上移；加分 tiers 按原始值档位、groupCodes 限定分组，总分 cap 120、maxBonus 20；formal_config 含派生 BMI 项与优秀/良好/及格/不及格）。
- V11 同时为 `users` 增加 `sex`（MALE/FEMALE）、`grade`（UG1~UG4）列；`items` 增加 `allow_non_positive`（sit_reach / pullup / situp）；`results` 删除 `value>0` 约束改为 `value > -1000`；写入 ENABLED 的 `GB_2014` v1 规则集（is_demo=0）。
- `FormalConfig`/`ScoringEngine`：支持负区间、`allowNonPositiveItems` 集合、BMI 派生（weight/height 辅助录入项）、加分 tiers 与 groupCodes 过滤；`RuleValidationService`/`RuleSetService` 校验与落库同步对齐；`TestQueryService.requiredBaseCodes` 追加派生指标引用的辅助录入项（weight、height）；`ReportService` 跳过非派生且无分值的辅助录入项。

### 24.3 按“年级+性别”分组与安全修复
- 新增 `backend/src/main/java/com/healthcheck/service/StudentGroupResolver.java`：按 `grade + "_" + 性别编码` 匹配规则集中的分组（UG1_M 等），不存在时回退班级分组；已接入 `BatchService.roster`、`TestService.createTest`、`ImportService.preview/commit/csvTemplate`。
- 端到端初测发现名单仍回退 `DEMO`：定位为 resolver 直接拼接了 `sex` 原值（`UG1_MALE`）而规则分组编码是单字母（`UG1_M`）。已修正性别编码映射（MALE→M、FEMALE→F，兼容单字母与中文），修复后学生 `student_b`（MALE/UG1）在国标批次自动进入 `UG1_M`。
- 学生维护：`CreateUserRequest` 支持可选 sex/grade；新增 `PUT /api/v1/admin/users/{id}/profile`（仅 STUDENT）与 `UserProfileRequest`；`UserView` 返回 sex/grade；前端 `AdminUsers.vue` 增加性别/年级列、创建下拉与“设置性别年级”弹窗；`TeacherTest.vue`/`TeacherBatch.vue` 按学生分组取必测项目（`batch.groupRequiredItems[groupCode]`）并允许负值/零值录入。
- 新增集成测试 `NationalStandardIntegrationTest`（8 个用例）：校验 GB_2014 无规则问题、1004 条规则、8 分组、男生满分 100、负值坐位体前屈 -2 与引体向上 0 可录、加分封顶 120、女生加分、大三差异 99.5、缺 weight/height 报错。

### 24.4 验证结果
- 后端全量测试：`mvnw.cmd -B test` → **Tests run: 125, Failures: 0, Errors: 0, Skipped: 0**（15 个测试类）；`mvnw.cmd -B -DskipTests package` 成功（jar 33.5MB）。
- 前端：`npm run typecheck`、`npm test -- --run`（27/27）、`npm run build` 均通过（Windows 下需将 TEMP/TMP 指向项目内临时目录规避 esbuild Access denied）。
- 接口端到端实测（后端 18080 新 jar，日志 `.runtime\logs\backend-v4.out.log`）：
  - `GET /rule-sets`：GB_2014 v1 ENABLED，1004 条规则，8 个分组；
  - 教师创建国标正式批次（batch 4，FORMAL OPEN）；`GET /batches/4/roster` 中 student_b 分组 `UG1_M`；
  - `POST /batches/4/tests` → test 5（groupCode=UG1_M）；`PUT /tests/5/results` 录入 8 项（含 sit_reach=-1.3、weight 70kg、height 175cm）成功；
  - `POST /tests/5/score` → BMI 22.9 得 100 分、raw 91 + bonus 20 → **total=111.0，grade=优秀**，maxBonus=20、cap=120；
  - `POST /tests/5/reports` → 报告生成成功；`POST /tests/5/review` → REVIEWED；`POST /tests/5/publish` → PUBLISHED。
- 演示库数据：batch 4（国标实测演示）含 student_b 的已发布测试 test 5（UG1_M，111 分 优秀）；验证过程中产生的重复空批次与草稿已清理；student_b 性别/年级已设为 MALE/UG1。

### 24.5 遗留与说明
- 生产构建需设置项目内 TEMP 目录（环境问题，非代码缺陷）。
- 此前遗留未改：训练模板治理方向（当前管理员录入→教师审核，需求为教师提交→管理员审核发布）、学期提交最终日期/落库封存/纠错申请、名单导入、缓测建模、统计导出。

### 25. 每日供应/菜品档案补充每份营养成分表与过敏原中文展示（2026-12-25）

### 25.1 背景
- 管理端「每日供应」表格只有过敏原/完整性、价格与状态，缺少蛋白质、脂肪、热量（能量）等营养成分表；过敏原与交叉接触直接显示内部编码（如 `GLUTEN`、`SHARED_EQUIPMENT`）。

### 25.2 数据与后端
- 新增迁移 `V12__dish_nutrition_facts.sql`：`dishes` 增加 `serving_size_g`、`energy_kcal`、`protein_g`、`fat_g`、`carb_g`、`sodium_mg`（DECIMAL 可空 = 未维护）及非负 CHECK；按「食堂常规一份」回填演示菜品（蛋白质/脂肪与 `NutritionEstimator` 本地成分表一致）；`D_MYSTERY`（档口时令小炒）信息不完整，营养保持未维护（NULL），不猜测数值。
- `Dish`、`MealOffer` 增加对应字段；`DishMapper.insert/update`、`MealOfferMapper.JOIN_COLUMNS` 同步；`MealDtos.DishRequest` 增加 6 个营养字段（均可空）。
- `GrowthMealService.applyDishNutrition` 校验：可全部留空；填写时能量/蛋白质/脂肪/碳水必填、钠与每份参考重量可选；非负、最多 1 位小数，参考重量 0~2000 整数，能量 ≤5000 kcal，蛋白质/脂肪/碳水 ≤500 g，钠 ≤20000 mg；不合法返回 422 `VALIDATION_ERROR`。
- `MealDtos.MealItemView` 新增 `nutrition`（`NutritionView`）：学生推荐/换菜返回的每道菜带菜品档案营养成分表；`MealRecommender.OfferInput` 追加 nutrition 字段（推荐/过滤/排序逻辑不变）；管理员 `GET /growth/admin/offers` 联表直接返回营养字段与过敏原。

### 25.3 前端
- `AdminGrowthCanteen.vue`：菜品档案弹窗新增「营养成分表（每份，选填）」六项输入与前端校验；每日供应表格新增「营养成分（每份）」列（能量/蛋白质/脂肪/碳水/钠/每份重量，未维护显示“未维护”）；每日供应与菜品档案的过敏原、交叉接触改为中文标签（如 含麸质谷物、花生 / 无交叉接触）。
- `StudentGrowthMeals.vue`：推荐组合与换菜结果的每道菜显示「营养成分表（每份约 xxg）：能量 … 千卡 · 蛋白质 …g · 脂肪 …g · 碳水 …g · 钠 …mg」。
- `api/growth.ts`：新增 `NutritionView` 类型，`DishView`、`DishRequest`、`MealOfferView`、`MealItemView` 增加营养字段。

### 25.4 验证结果
- 后端：`mvnw.cmd -B test` → **Tests run: 124, Failures: 0, Errors: 0, Skipped: 0**（`GrowthIntegrationTest` 18 项，含营养字段联表与校验断言）；`mvnw.cmd -B -DskipTests package` 成功。
- 前端：`npm run typecheck` 通过；`npm test -- --run` 27/27 通过；`npm run build` 通过。
- 运行状态：后端 18080 已用新包重启（`.runtime\logs\backend-v5.out.log`），开发库 `health_check` Flyway 升至 **V12**；前端 5173 运行中。
- 实测：admin 登录 `GET /api/v1/growth/admin/offers?date=2026-12-25&mealType=LUNCH` → 米饭 200g / 232 kcal / 蛋白质 5.2g / 脂肪 0.6g / 碳水 51.8g / 钠 2mg；担担面 350g / 560 kcal / 蛋白质 22g / 脂肪 18g / 碳水 70g / 钠 1380mg；档口时令小炒营养字段为 null（未维护）。
- 浏览器验证（内置浏览器，admin 登录 `http://127.0.0.1:5173/admin/growth/canteen`）：「每日供应」表格新增「营养成分（每份）」列正常显示（米饭 232 千卡 / 蛋白质 5.2g / 脂肪 0.6g / 碳水 51.8g / 钠 2mg / 每份约 200g），过敏原与交叉接触显示中文（如 担担面“含麸质谷物、花生”“共用厨具，可能交叉接触”）；「菜品档案」表格与编辑弹窗回显营养成分六项输入值（米饭 200 / 232 / 5.2 / 0.6 / 51.8 / 2）。本轮未新存截图文件。

### 26. 学生端改为“饮食营养参考”，新增后台食物营养库与大模型检索（2026-12-25）

### 26.1 背景与口径调整
- 反馈：学生不一定去食堂吃饭，可能只用系统做营养参考；学生端不应叫“食堂搭配”；管理员端应能调用大模型检索校内外食物作为后台数据；数据不能写死在代码里；未来可能接入普通开放市民用户。
- 设计口径：营养数据分三层取数——**菜品档案（每份）→ 后台食物营养库 `food_library`（每 100 克按份量折算）→ 大模型估算（仅未收录且外部模型启用时）**；代码内不内置任何食物表（旧 `NutritionEstimator` 的 `BY_DISH_CODE` / `BY_KEYWORD` 静态表已整体删除）。
- 通用性：食物营养库与营养查询接口不绑定食堂、班级或学生身份，为将来接入普通市民用户预留；当前 `users.role` 仅 `STUDENT/TEACHER/ADMIN`，市民账号与注册登录未在本轮实现。

### 26.2 数据库（V13）
- 新增迁移 `V13__food_library.sql`：建表 `food_library`（`name` 唯一、`aliases`、`category` STAPLE/PROTEIN/VEGETABLE/FRUIT/DAIRY/DRINK/SNACK/MIXED/OTHER、`energy_kcal_100g`、`protein_g_100g`、`fat_g_100g`、`carb_g_100g`、`sodium_mg_100g`、`default_serving_g`、`serving_label`、`servings_json`、`allergens`、`allergen_info_complete`、`source` SEED/ADMIN/LLM、`model_name`、`enabled`、`lock_version`、`created_at/updated_at` + 数值范围 CHECK）。
- 种子：把已维护营养的菜品按每份换算为每 100 克入库（`source=SEED`）并 UPDATE 别名（米饭、馒头、蒸红薯、清炒青菜、手撕包菜、番茄炒蛋、卤蛋、香煎豆腐、香煎鸡胸肉、清蒸鱼块、牛肉面、担担面、紫菜蛋花汤、无糖豆浆、凉拌黄瓜），再插入校外/日常食物（鸡胸肉、瘦牛肉、瘦猪肉、红烧肉、水煮蛋、煎蛋、全脂牛奶、酸奶、苹果、香蕉、橙子、梨、全麦面包、白面包、牛肉拉面、煎饼果子、油条、肉包子、猪肉白菜饺子、大米粥、方便面、汉堡、薯条、炸鸡、披萨、珍珠奶茶、可乐、美式咖啡、拿铁咖啡、蔬菜沙拉、清汤米线、鸡蛋灌饼、蛋糕、苏打饼干、虾仁等），开发库共 50 条预置数据。

### 26.3 后端
- 新增：`FoodLibraryItem`、`FoodLibraryMapper`（search/listEnabled/findById/findByName/insert/update）、`FoodDtos`（ServingOption/FoodView/FoodRequest/LlmLookupRequest/LlmLookupResponse/FoodDraft）、`FoodLibraryService`。
- `FoodLibraryService`：列表（关键词/类别筛选）、新增/修改（服务端校验：名称≤30 且唯一、别名≤5、类别/过敏原枚举、数值范围与 2 位小数、默认份量 1~2000、常见份量≤4；乐观锁冲突 409 `LOCK_CONFLICT`；更新保留原来源与模型名）；大模型检索 `food-lookup-v1`：一次 1~5 个名称、严格 JSON 字段白名单/条目顺序与名称一致/范围校验/备注禁词，只返回可编辑草稿、**不自动入库**；外部模型未启用 422 `MODEL_UNAVAILABLE`、调用失败 422 `MODEL_CALL_FAILED`、输出不合规 422 `MODEL_OUTPUT_INVALID`、参数非法 422 `VALIDATION_ERROR`。确认入库时 `source=LLM` 必须带 `modelName` 以便追溯。
- `NutritionEstimator` 重写：PROMPT_VERSION 升至 `nutrition-estimate-v2`；支持菜品档案直出（`ArchiveNutrition`）、自由文本解析克数与中文数量/单位（碗、个、份、杯等）并按库名称与别名匹配、每 100 克折算份量；仅未匹配且外部模型启用时调用模型；模型输出校验（能量≤3000、宏量≤300、钠≤20000），不合规或失败回退库并标 `UNKNOWN`（不计入合计）；返回 `totals` energy/protein/fat/carb/sodium 与路由/手动切换提示。
- `NutritionEstimateService` 与 `MealDtos.NutritionItemView`：新增 `energyKcal/carbG/sodiumMg/grams/matchedName/source/sourceLabel`，响应新增 `totalEnergyKcal/totalCarbG/totalSodiumMg`；`notices` 文案改为“菜品档案（每份）→ 后台食物营养库（每 100 克折算）→ 未收录才由大模型估算”。
- 接口：管理员 `GET/POST/PUT /api/v1/growth/admin/foods`（`PUT /admin/foods/{id}`）、`POST /api/v1/growth/admin/foods/llm-lookup`（均 `requireStaff`）；学生营养查询同时支持 `POST /growth/me/meals/nutrition/estimate` 与别名 `POST /growth/me/nutrition/lookup`。`GrowthLabels` 新增 `foodCategories/foodSources/nutritionItemSources` 并随 `GET /growth/labels` 下发；`NUTRITION` 用途名称改为“饮食营养参考与食堂选餐”。

### 26.4 前端
- `api/growth.ts`：新增食物库类型与接口（`listFoodLibrary/createFood/updateFood/llmLookupFoods`）；营养查询类型补充新字段；`estimateNutrition` 改调 `/me/nutrition/lookup`；大模型检索与营养查询单请求超时放宽至 60 秒（主模型失败切备用模型可能超过默认 25 秒）。
- 学生端 `StudentGrowthMeals.vue` 重构：标题改为「饮食营养参考」；顶部为「食物营养查询」（校内外通用，支持最多 8 项与份量说明），结果以表格显示每条食物的来源（菜品档案/食物营养库/大模型估算/未收录）、匹配名称、折算克数、能量/蛋白质/脂肪/碳水/钠与合计，并提示未收录食物不计入合计；原食堂选餐改为可选的「在校食堂选餐（可选）」区块，组合内「查询本餐营养」展示全量营养与合计。菜单、路由标题、工作台入口卡片、授权撤回说明与首页引导同步改为“饮食营养参考”口径。
- 管理端新增 `AdminGrowthFoodLibrary.vue`（路由 `/admin/growth/foods`，管理员菜单「食物营养库」，食堂维护页头部提供跳转按钮）：关键词/类别筛选、列表（每 100 克营养、默认与常见份量、过敏原中文与完整性、来源与模型名、启用状态、版本）、手动新增/编辑弹窗（含过敏原多选、启用、完整性与乐观锁）、「大模型检索」弹窗（输入 1~5 个名称 → 逐条可编辑草稿 → 单条或全部确认入库，记录模型名与耗时；`MODEL_UNAVAILABLE` 时在弹窗内给出黄色提示）。
- 浏览器实测发现并修复：草稿与编辑表单的“常见份量”原先回填为“碗 450 克”导致无法通过前端格式校验，改为“单位=克数”（如 `碗=450、小碗=350`），解析支持顿号分隔。

### 26.5 验证结果
- 后端：`mvnw.cmd -B test` → **Tests run: 133, Failures: 0, Errors: 0, Skipped: 0**（新增 `FoodLibraryServiceTest` 7 项：检索成功草稿/模型名回退/未启用/输出不合规/调用失败/参数校验/输出白名单校验）；`mvnw.cmd -B -DskipTests package` 成功。
- 前端：`npm run typecheck` 通过；`npm test -- --run` 29/29 通过（9 个测试文件，其中 2 个为工作区中其他任务新增，非本轮改动）；`npm run build` 通过。
- 运行状态：后端 18080 已用新包重启（`.runtime\logs\backend-v6.out.log` / `backend-v7.out.log`），开发库 `health_check` Flyway 升至 **V13**（预置 50 条）；前端 5173 运行中。
- 接口实测（`verify-api.ps1`）：管理员 `GET /growth/admin/foods` 200；学生 `POST /growth/me/nutrition/lookup`：
  - `米饭一碗、苹果一个、鸡胸肉 150 克` → 三项全部 `LIBRARY` 匹配，合计 528 千卡 / 蛋白质 37.0 g / 脂肪 4.5 g / 碳水 80.2 g / 钠 355.2 mg，`source=LIBRARY`、未调用模型；
  - 未收录食物（如“神秘料理”）由模型估算（主模型 deepseek-flash 返回 HTTP 402，自动切换备用 glm-5.3-flash 成功），`source=MODEL`；
  - 学生访问管理员食物库接口 403。
- 大模型检索实测：`POST /growth/admin/foods/llm-lookup` 首次因 deepseek 402 + zhipu 超时返回 422 `MODEL_CALL_FAILED`；随后在浏览器中调用成功（模型 glm-5.3-flash，约 20~23 秒），界面把「黄焖鸡米饭」「螺蛳粉」草稿逐条确认入库，`source=LLM`、`model_name=glm-5.3-flash`、过敏原完整性按模型返回值（false）标记为“信息不完整”；学生再查“螺蛳粉一碗”即命中食物营养库（500 g / 600 千卡，不调用模型）。
- 浏览器验证（内置浏览器）：管理员「食物营养库」列表与编辑弹窗回显正常，AI 检索弹窗草稿可编辑并确认入库；学生端「饮食营养参考」：顶部查询“米饭一碗、螺蛳粉一碗、苹果一个”显示合计 938 千卡 / 蛋白质 21.0 g / 脂肪 18.5 g / 碳水 174.2 g / 钠 3255.2 mg 与明细表；食堂可选区块组合 1「查询本餐营养」合计 410 千卡 / 蛋白质 16.7 g / 脂肪 10.6 g / 碳水 60.8 g / 钠 522 mg。本轮未新存截图文件。
- 说明：验证中通过管理员接口新建过一条停用的测试记录「测试校外餐品175231」（`enabled=false`，学生查询不会匹配），清理该行的 SQL 删除因等待授权确认超时未执行，答辩前可在管理端编辑或手工删除；DeepSeek 主模型账号余额不足（HTTP 402）与智谱备用模型偶发超时属外部服务状态，非代码缺陷。

### 26.6 后续扩展点
- 普通市民用户：`food_library`、`/growth/me/nutrition/lookup` 与营养估算器均不依赖学生身份、班级或食堂；正式开放需另立需求扩展 `users.role`、注册/登录与数据隔离策略，并将 `me/nutrition/lookup` 从学生专用控制器中拆出到通用身份路由。
- 食物营养数据来源与准确性需后勤/营养专业审核；管理员可随时在「食物营养库」修改或停用。

### 25. 训练指南页面补充中文释义（RPE、项目编码）

- 问题：学生端「我的训练指南」直接显示 `RPE 2–4`、`run50`、`jump` 等英文缩写与内部编码，学生看不懂要练什么。
- 前端新增 `frontend/src/utils/extLabels.ts`：体测项目编码→中文名映射（`run50`→`50 米跑（run50）`，来自 `GET /items` 字典，失败回退原编码）；`rpeLevelLabel` 把 RPE 分值转为中文强度词（≤2 很轻松、≤4 轻松～中等、≤6 中等～有点吃力、其余较吃力）。
- `StudentExtTraining.vue`：F/I/T/V/T/P/安全提示每个英文标题下补一行中文白话释义；强度改为「RPE 2–4 · 轻松～中等」并注明“主观疲劳感觉（0–10 分，越高越累）”；「关注项目」「体测弱项」显示中文项目名（括号保留原编码便于核对）。
- `TeacherExtPrescriptions.vue`：处方复核页同步显示中文项目名与 RPE 中文强度词。
- 测试：新增 `src/utils/__tests__/extLabels.test.ts`；`npm run typecheck` 通过；`npm test` 9 个测试文件 29/29 通过；`npm run build` 成功（临时目录指向项目内）。vite 开发服务器（5173）已热更新，可正常编译两页。

### 27. 学生外出就餐作为一等场景（2026-12-25 补充）

#### 27.1 反馈与定位
- 用户反馈：“我的要求是不仅仅做食堂档口的运营，还需要把学生外出就餐的需求考虑进去。”
- 定位：把「外出就餐」做成学生端默认主入口，而不是食堂选餐的附属：校外餐馆、外卖、宿舍自选都可以从后台食物营养库点选食物与份量组合这一餐，实时看到能量/蛋白质/脂肪/碳水/钠合计与过敏原提醒；同时保留自由输入查询（应对库中未收录的食物，可走大模型估算）与可选的食堂选餐。

#### 27.2 后端
- `NutritionEstimator`：`FoodInput` 与 `EstimateItem` 增加 `allergens` 与 `allergenInfoComplete`；新增 `splitAllergens`（拆分逗号/顿号编码、过滤 `NONE` 占位并去重保序）。`DISH` 取菜品档案、`LIBRARY` 取食物营养库（拆分编码与完整性）；`MODEL`、`UNKNOWN` 不判断过敏原（空数组 + `false`）。
- `MealDtos.NutritionItemView` 增加 `allergens / allergenLabels / allergenInfoComplete`；`NutritionEstimateService` 映射中文标签（`GrowthLabels.ALLERGEN_LABELS`），并在 `notices` 增加过敏原口径提示（标注“未标注/信息不完整”不代表不含过敏原，模型估算项不判断，外出就餐/外卖以商家或包装标识为准）。
- `FoodLibraryService.listEnabled(keyword, category)`：仅返回 `enabled=true`、最多 120 条；`NutritionEstimateService.listEnabledFoods(actor, ...)` 先校验 `requireEnabled` 与 `NUTRITION` 用途授权。
- 新接口 `GET /api/v1/growth/me/nutrition/foods?keyword=&category=`（学生本人 / 未来通用身份），复用 `FoodView`，停用食物不返回；不落库、不写审计。
- `GrowthLabels`：`NUTRITION` 用途名称更新为“饮食营养参考（校内外）与食堂选餐”，说明补上浏览食物营养库组合外出就餐/外卖；`goal/food` 数据字典不变。
- 测试：`NutritionEstimatorTest` 新增“过敏原仅来自菜品档案与营养库，NONE 过滤，模型与未收录不判断”1 项（共 9 项）；`GrowthIntegrationTest.a7` 补充膳食档案/营养库/未收录的过敏原断言、`/me/nutrition/foods` 浏览（关键词、类别、非法类别 422、撤回授权后 403）与 a11 停用后不再返回断言。

#### 27.3 前端
- `api/growth.ts`：`NutritionItemView` 增加 `allergens/allergenLabels/allergenInfoComplete`；新增 `listNutritionFoods(params)` 调 `/me/nutrition/foods`。
- `StudentGrowthMeals.vue`：顶部场景切换「外出就餐 / 自由查询 / 食堂选餐（可选）」，默认进入**外出就餐**：
  - 忌口过敏原多选（仅本次页面高亮提醒，不保存、不强制过滤）；
  - 名称/别名搜索 + 类别筛选（全部/主食/蛋白质来源/蔬菜/水果/奶类/饮品/零食点心/复合餐食/其他）实时请求启用食物库；
  - 食物卡片展示每 100 克五项营养、常见份量与过敏原中文/完整性；
  - 「这一餐（校外 / 自选）」托盘最多 8 项：可选常见份量或自定义克数（1~2000 克），本地按每 100 克折算单条与合计；命中已勾选忌口时红色提示“含你标记忌口的过敏原：花生（螺蛳粉）”，未标注/信息不完整时橙色提示以商家/包装为准；
  - 「用自由查询核对这一餐」把食名与克数带入自由查询并调用营养查询接口核对；
  - 组合仅保存在当前页面，刷新或离开即清空。
  - 自由查询结果表新增「过敏原」列（菜品档案/营养库显示中文标注与完整性；模型估算显示“模型不判断”；未收录显示“未收录，无法判断”）；食堂组合营养明细同步附过敏原文字。
- `StudentGrowthOverview.vue`、`StudentGrowthConsents.vue`、`AdminGrowthFoodLibrary.vue` 文案同步为“外出就餐 + 校内外查询 + 食堂选餐”口径；管理端食物营养库说明明确其为外出就餐/外卖/食堂通用底库。

#### 27.4 验证
- 后端：`mvnw.cmd -B test` → **Tests run: 134, Failures: 0, Errors: 0, Skipped: 0**；`mvnw.cmd -B -DskipTests package` 成功；18080 已用新包重启（`backend-v8.out.log`）。
- 前端：`npm run typecheck` 通过；`npm test -- --run` **10 个文件 32/32 通过**（新增 `StudentGrowthMeals.test.ts` 3 项：默认外出就餐加载与展示、加入食物后的合计与忌口命中/信息不完整提醒、一键带入自由查询核对与过敏原列）；`npm run build` 通过。
- 接口实测（`verify-v14.ps1`，学生 `student_a`）：
  - `GET /growth/me/nutrition/foods` → 200，52 条启用食物；`category=FRUIT` → 苹果/香蕉/橙子/梨 4 条；`keyword=螺蛳粉` 命中 AI 入库条目；`category=NOPE` → 422 `VALIDATION_ERROR`；
  - `POST /growth/me/nutrition/lookup` `foodText=螺蛳粉一碗、米饭一碗、番茄炒蛋 200 克` → 合计 974.4 千卡 / 蛋白质 29.4 g；螺蛳粉一碗（500g，600 千卡，过敏原 花生、大豆，信息不完整）、米饭一碗（过敏原空，信息完整）、番茄炒蛋 200 克（142.4 千卡，蛋类，信息完整）；
  - 学生访问 `/growth/admin/foods` → 403。
- 组件测试覆盖前端外出就餐交互；内置浏览器在本轮验证时视口异常（viewport 0x0，无法截图/点击），因此未做浏览器端实测，前端行为以 `StudentGrowthMeals.test.ts` + Vite 构建 + 开发服务器热更新为准，下次会话可重启内置浏览器补实测。

#### 27.5 仍未做（边界说明）
- 未新增“保存校外就餐记录/历史统计”功能：当前外出就餐组合与自由输入一致，只做页面内参考计算，不落库、不写日志；若后续需要校外饮食记录与周报联动，需另行确认隐私授权与数据模型。
- 普通市民用户角色/注册登录仍未实现；接口与数据已不依赖食堂、班级或学生身份。

### 28. 开发文档同步：方便更换模型接手（2026-12-25）

- 目的：把 V12 菜品每份营养、V13 食物营养库与饮食营养查询、2026-12-25 外出就餐一等场景与过敏原口径写入“开发入口文档”，更换开发模型或换工具后按文档即可接手，无需依赖旧会话记忆。
- `docs/03_综合提升平台任务指导书.md`：新增「P4+ 饮食营养参考与外出就餐（2026-12-25 已实现，P4 之上的现行口径）」（三层取数、V13 表与预置、学生端外出就餐/自由查询/食堂选餐、过敏原口径、模型路由、通用身份与边界）；数据与接口契约表补 P4+（V12、V13）两行；验收表补 A11（外出就餐组合合计/忌口命中/信息不完整提示/停用不展示）与 A12（自由查询未收录不计合计、模型关闭 422、学生访问管理端 403、不落库）；答辩顺序补外出就餐与 AI 检索入库。
- `docs/04_综合提升平台AI提示词.md`：新增「P7｜饮食营养参考与外出就餐（2026-12-25 已实现，增量维护 / 换模型接手）」可复制提示词（口径、文件、接口、过敏原、模型路由、边界、验证命令与文档同步要求）；P4 段落后注明现行口径以 P7 为准；更新「首次启动」「新会话续开发」提示词；新增「更换模型 / 换工具接手（2026-12-25 更新，可直接复制）」只读核查提示词（含 Flyway 版本、文件、验证结果、环境要点与禁止事项）。
- `README.md`：功能概览更新饮食营养参考与外出就餐、模型热切换入口与食物营养库；测试与验证表更新为 2026-12-25 实测（后端 134、前端 10 文件 32 项、build、营养接口实测；浏览器 E2E 标注历史记录）；文档索引改为 P0～P7；已知边界补营养与过敏原数据需专业审核、不保存校外就餐记录、普通市民角色未开放、开发库停用测试行与内置浏览器本轮视口异常。
- 本轮仅改文档（`docs/03_综合提升平台任务指导书.md`、`docs/04_综合提升平台AI提示词.md`、`README.md`、`docs/progress.md`），未改代码、迁移与数据库；`docs/guides/` 为归档原文保持不动，未运行 `docs/guides/build.ps1`。

### 29. 账号管理服务端分页（2026-12-25）

#### 29.1 背景
- 用户反馈：“账户不可能只有几个人用，真实部署肯定是成千上万的。”原 `GET /api/v1/admin/users` 一次返回全部账号，角色筛选和姓名/账号搜索在前端对整份数组执行，无法支撑大规模账号场景。

#### 29.2 后端
- `GET /api/v1/admin/users` 改为服务端分页：参数 `role`（可选）、`keyword`（可选，账号/姓名不区分大小写包含匹配）、`page`（默认 1）、`size`（默认 20，允许 1~100）；返回统一结构 `PageResponse{items,total,page,size,totalPages}`；`page < 1` 或 `size` 越界返回 422 `VALIDATION_ERROR`。排序保持 `FIELD(role, 'ADMIN', 'TEACHER', 'STUDENT'), id`，保证翻页时顺序稳定。
- 新增 `backend/src/main/java/com/healthcheck/dto/PageResponse.java`；`UserMapper` 新增 `countFiltered`/`findPage`，删除不再使用的全表 `findAll()`；`UserAdminService.list(role, keyword, page, size)` 先计数再查询当前页，页码超过总页数时返回空 `items`；`UserAdminController` 增加 `keyword`、`page`、`size` 参数。权限仍由类级 `@PreAuthorize("hasRole('ADMIN')")` 与 Service 内 `requireAdmin()` 双重保证。

#### 29.3 前端
- `frontend/src/views/admin/AdminUsers.vue`：移除当前页客户端过滤，每次筛选、翻页都请求服务端；工具栏账号总数改用服务端 `total`；表格只展示当前页 `items`。
- 底部新增 Element Plus 分页栏（`el-pagination`）：页码按钮、上一页/下一页、总数、每页条数（10/20/50/100）、跳页；角色筛选、关键词输入（350ms 防抖）变化后回到第 1 页；用请求序号丢弃过期响应，避免慢请求覆盖新结果。
- `frontend/src/api/admin.ts` 的 `listUsers(params)` 改为分页参数并返回 `PageResponse<UserView>`；`frontend/src/api/types.ts` 新增通用 `PageResponse<T>`。

#### 29.4 兼容与文档
- `scripts/seed_demo_flow.py` 的 student_d 查询改为 `GET /admin/users?keyword=student_d&page=1&size=20` 并读取 `items`。
- `docs/api.md` 第 2 节补充分页约定与新的接口说明；`docs/04_综合提升平台AI提示词.md` 的当前测试计数同步为前端 11 文件 34 项；`README.md`、`docs/demo-script.md` 同步账号列表分页说明。
- `tests/e2e/browser_flow.mjs` 第 7 步“管理端账号创建”在进入 `/admin/users` 后断言分页栏、下一页按钮可见。

#### 29.5 验证
- 后端：`.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test` → **Tests run: 134, Failures: 0, Errors: 0, Skipped: 0，BUILD SUCCESS**；`ApiIntegrationTest`（13 项）在既有用例内追加分页断言：6 个种子账号、`size=2` 时总计 3 页、按角色筛选、`keyword=STUDENT_A` 不区分大小写命中、超页返回空、`page=0`/`size=101` 返回 422。`.\mvnw.cmd -B -DskipTests package` → **BUILD SUCCESS**。
  - 环境说明：本轮在 DSH 沙箱内运行时，Mockito/Byte Buddy 的独立进程自附加被拦截，需给 surefire 传入上述 `-Djdk.attach.allowAttachSelf=true`；这是执行环境适配，不写入项目 pom。
- 前端：`npm run typecheck` 通过；`npm test -- --run` → **11 个测试文件、34/34 通过**（新增 `AdminUsers.test.ts` 2 项：分页控件与总数渲染、点击下一页重新请求并替换当前页数据）；`npm run build` 通过。`frontend/.tmp-build` 已清理。
  - 环境说明：Vitest/Vite 依赖的 esbuild 子进程在当前沙箱被拦截（spawn EPERM），测试与构建在非沙箱环境执行。
- 浏览器核查：以 `frontend/dist` 构建产物 + 受控分页接口（不连开发库）在无头 Edge 中验证：工具栏总数 45、页码 1/2/3、上一页/下一页按钮可见，点击下一页后请求 `page=2` 且旧页数据被替换，点击页码 3 后请求 `page=3`，控制台无错误；临时脚本已删除。
- 未重跑完整 `browser_flow.mjs`（需前后端与初始化演示库同时启动），该脚本已加入分页控件断言，留待后续完整回归。

### 30. FR-06 统计分析与可视化（阶段 0/1 + 阶段 2 核心，2026-12-26）

#### 30.1 依据、分配与范围
- 依据 `docs/功能实现调研与需求分析及图形可视化优化研究.md` 第 3.3、4.2～4.6、6.1～6.2 节；执行计划与工作量分配见 `docs/fr06_execution_plan.md`。
- 任务板：`task-1` 后端（`backend-stats`，2.0 人天）、`task-2` 前端（`frontend-viz`，2.0 人天）、`task-3` 集成/文档（`lead`，1.0 人天）；本轮执行阶段 0/1（W1～W3）并完成阶段 2 核心（管理员聚合页、CSV/PNG/打印、统计访问审计、组件测试与 5,000 人/10,000 条性能基准）。审计规程确认与 `task-5` 阶段 3 论文图形保留为后续，不宣称完成。
- 启动时发现并行的 `AnalyticsResponse` / `AdminAnalyticsResponse` / `AnalyticsMapper(.xml)` / `RuleLevelService` / `AnalyticsService` / `AnalyticsController` 已落地，按“复用现有实现、不重复造 DTO/接口”处理：后端执行人转为审查、补测试与修 bug；前端按实际契约接入。

#### 30.2 后端
- 实际接口：`GET /api/v1/analytics/teacher/batches/{batchId}`（TEACHER/ADMIN，`requireStaffBatchAccess`；写审计 `ANALYTICS_BATCH_VIEW`）；`GET /api/v1/analytics/admin/overview`（ADMIN；写审计 `ANALYTICS_OVERVIEW_VIEW`）。
- 返回 `AnalyticsResponse`：`scope`、`ruleSet{..., levelInfo}`、`sample`、`metrics`、`distributions{grades,scoreBands}`、`items`、`suppressed`/`suppressionReason`、`dataQuality`、`notes`；只取 `is_current=1 AND status='PUBLISHED'` 且排除 APPROVED 免测；`validPublished<5`（含 0）整体抑制，`metrics=null`、聚合为空；DEMO/无等级 `levelsEnabled=false`，GB_2014 `true/120/60/80/90`。
- 学生详情与趋势 `StudentTestDetailResponse` / `TrendResponse` 增加 `levelInfo`（`RuleLevelInfo`），复用 `RuleLevelService` 读取 `formalConfig.cap/grades`，不在代码硬编码 60/80/90。
- 修复：
  1. DEMO/无等级阈值批次分析 500：`AnalyticsMapper.xml` 的 `findGroupStats` 原按阈值动态省略列，导致 15 参 record 映射越界；改为三列始终返回、缺阈值返回 `NULL`。
  2. 小样本口径由 `0 < n < 5` 改为 `n < 5`（含 0）；`suppressionReason` 区分空态/小样本。
  3. 管理员分组 `averageTotal` 在分组抑制时仍返回导致泄露；改为抑制时 `null`。
- 测试：`AnalyticsIntegrationTest` 共 13 项（DEMO 无等级、GB 有等级、current published 过滤、小样本、n=5、0 人、缺测不补 0、边界分数段、待审免测、权限矩阵、levelInfo、教师/管理员审计、管理员小样本审计字段、治理聚合与个人明细排除）；全量 **147 项通过**（原 134 + 13）。详见 `docs/api.md` 第 13 节。

#### 30.3 前端
- 新增 `/teacher/batches/:id/analytics`（`TeacherBatchAnalytics.vue`），教师首页/批次工作台加入口；KPI、等级构成（仅 levelsEnabled）、总分数段、单项≥60 比例、数据质量、口径说明；`suppressed` 时隐藏 KPI/图表并显示“样本不足，已隐藏”；批次切换仅限授权批次；不展示个人排名/明细。
- 并行任务补充的管理员分析页 `/admin/analytics`（`AdminAnalytics.vue`，约 36 kB 独立 chunk）已落地：管理员菜单入口“统计分析与可视化”，支持规则版本/学期/班级/维度筛选、KPI、等级构成、分数段、单项率、分组比较、规则版本覆盖、模型质量、数据质量、CSV 导出与浏览器打印；小样本时隐藏 KPI/指标图但保留治理信息；逐图 PNG 导出文件名带图表名/规则版本/筛选范围/生成时间，小样本时指标图不渲染且不可导出；已补管理员页筛选、导出、打印与无障碍组件测试。
- 学生端：`StudentHome.vue` / `StudentHistory.vue` 接入 `levelInfo` 等级带（`GradeScaleBand.vue`）、单项 tooltip 补原始值/单位/权重/贡献/规则区间、缺测 `null` 不补 0、趋势不可比不连线、同版本参考线。
- `EChart.vue` 新增 `ariaDescription`、可展开 `dataTable`（`aria-expanded`/`aria-controls`、空值 `—`）、逐图 PNG 导出与 `beforeprint` 自动展开数据表；旧调用向后兼容；无新依赖。教师分析页补 CSV/PNG/打印入口。
- 前端验证：`npm run typecheck` 通过；`npm test -- --run` **20 个文件、83 项通过**（含教师分析页、管理员分析页、CSV/PNG/打印、学生等级带与 EChart 无障碍测试）；`npm run build` 通过（`TeacherBatchAnalytics`、`GradeScaleBand`、`AdminAnalytics` 独立懒加载 chunk）。本机 `TEMP` 权限异常时构建需把 `TEMP/TMP` 指向工作区临时目录。

#### 30.4 集成与实测
- 后端重启为包含本轮代码的新 fat jar（`18080`）；前端 Vite（`5173`）热更新。教师 `teacher1` 登录后 `/batches` 返回 3 个批次，`/analytics/teacher/batches/4` 返回 200（**batch 4 为 GB_2014 国标演示批次**，4 名在册、1 人有效，`suppressed=true`、`validPublished=1`、`levelsEnabled=true`）；`teacher2` 访问未授权批次 403。学生 `student_a` 详情返回 `levelInfo.levelsEnabled=false`、`maxTotal=100`（DEMO）；管理员 `/analytics/admin/overview` 返回 200、规则版本 2 个、分组 1 个、`suppressed=true`。接口响应证据保存于 `docs/evidence/fr06/*.json`（`teacher-batch4-analytics.json` 为 GB_2014、`student-detail-levelinfo.json` 为 DEMO）。
- 浏览器（无头 Edge）定向核查（2026-12-26）：教师 `teacher1` 登录后打开 `/teacher/batches/4/analytics`，页面显示“样本不足/已隐藏”，正文只有口径说明“不展示个人成绩榜”，无实际排名/名次/成绩榜；1280px 与 390px 均无横向溢出，控制台无业务错误（登录前匿名 401 已过滤）；学生 `student_a` 首页显示“该规则版本未配置等级”，无控制台业务错误；管理员 `admin` 打开 `/admin/analytics`（真实开发库为抑制态），标题/治理区/抑制提示/CSV 入口存在，1280px 与 390px 无横向溢出、无控制台业务错误。管理员非抑制态另以路由拦截的 6 人 GB_2014 合成响应核查：5 个“导出 PNG”按钮均触发下载（文件名示例 `全校等级构成_GB_2014-v1_全部学期_全部班级_按班级_20261226-0100.png`）、CSV 下载成功、数据表表头无姓名/学号/排名/名次列、打印入口存在；1280/390px 无横向溢出、无控制台业务错误。截图：`teacher-analytics-1280.png`、`teacher-analytics-390.png`、`student-home-1280.png`；`admin-analytics-1280.png` 为上述 mock 响应页面，非开发库实时数据。未运行完整 `browser_flow.mjs` 回归（脚本前置要求全新开发库 + `seed_demo_flow.py`，当前开发库已含演示数据，未破坏）。
- 性能基准（W4-A / task-6，独立运行，不进入默认 `mvn test`）：`AnalyticsPerformanceBenchmark` 在 `health_check_test` 写入 5,000 名学生（80 个常规班 × 50 人 + 1 个大班 × 1,000 人）、10,000 条当前发布成绩、20,000 条 results、10,000 条 reports、10,000 条 AI 审计、400 条待审免测；3 次预热 + 30 次测量，管理员 GB 按班级 81 组最差 **p95 329.9 ms**（max 337.4 ms，载荷 44,901 bytes），DEMO 按班级 p95 202.7 ms，教师 1,000 人大班 p95 115.4 ms，目标 ≤1,000 ms 达标；未新增索引或缓存。证据 `docs/evidence/fr06/analytics-perf-5000.{json,md}`。
- 管理员小样本审计（W4-A）：教师批次 `suppressed=true`、管理员整体 `suppressed=true` 或存在任一抑制分组时，在常规审计外另记 `ANALYTICS_SMALL_SAMPLE_VIEW`（含角色、筛选、样本量、抑制标记与原因）；不写学生姓名/学号/个人分数、报告内容、提示词或模型文本。测试库实际 41 条记录见 `docs/evidence/fr06/admin-small-sample-audit.{json,md}`；A16 治理与隐私证据见 `docs/evidence/fr06/a16-governance.md`。
- 文档：`docs/api.md` 第 13 节、`docs/fr06_execution_plan.md`、`README.md` 已同步；本文件记录分配、实现、测试与边界。
- 未完成/边界：管理员分析页与 CSV/PNG/打印、教师分析页 CSV/PNG/打印、教师/管理员统计访问审计及管理员小样本审计字段均已落地并通过测试；**尚未完成** 小样本审计规程的校方确认、完整 `browser_flow.mjs` 回归、全站键盘/屏幕阅读器/灰度/物理打印实测；ECharts 仍全量引入（分包约 1.04 MB），按需加载未实施。已做教师/学生/管理员定向 headless smoke（含 1280/390px 无横向溢出）。
- 打包说明：18080 运行时 `backend` 目录标准 `package` 会因 Windows 锁定 fat jar 失败；本轮通过临时副本构建并复制回 `backend/target/health-check-backend-1.0.0.jar`。后续交付前可短暂停服后标准打包。

### 31. GAODE_API_KEY 接入高德服务（2026-12-26）

- 现象：Windows 机器级环境变量 `GAODE_API_KEY` 已设置且经高德 v5 `/v5/place/around` 直连验证可用（HTTP 200，返回 POI），但运行中的 18080 后端 `GET /api/v1/ext/admin/console` 返回 `amapConfigured=false`；原因是该后端进程未继承到后来设置的机器级变量。
- 配置链路：`backend/src/main/resources/application.yml` 保持 `api-key: ${AMAP_WEB_KEY:${GAODE_API_KEY:}}`；Key 仍只从环境变量读取，未写入 `.env`、仓库或日志。
- 启动脚本修正：`scripts/run-backend.ps1` 在当前进程未设置 `GAODE_API_KEY` 时，补读 Windows 机器级、其次用户级同名变量到 Process 环境，再由 Java 进程继承；优先使用 `AMAP_WEB_KEY` 的既有约定不变。无后端业务代码、前端代码、数据库迁移或接口变更。
- 验证：以含 `GAODE_API_KEY` 的环境重启 18080 后端（JDK 17，Flyway V13，schema up to date）；经 5173 前端代理，`admin` 的 console 返回 `amapConfigured=true`；`student_a` 调用 `GET /api/v1/ext/venues/search` 返回 `dataSource=AMAP_V5`、`degraded=false`、12 条场所，其中 8 条 `photoStatus=VALID`；`GET /api/v1/growth/me/consents` 所需 LOCATION 授权保持可用，未改动学生位置数据。
- 运行状态：前端 5173 保持运行；18080 已重启为带 Key 的实例（由本轮托管后台进程运行，日志在会话任务输出中）。若需从新终端手工启动，执行 `powershell -ExecutionPolicy Bypass -File scripts\run-backend.ps1` 即可读取机器级或用户级 `GAODE_API_KEY`。

### 32. FR-06 未完成功能需求入口（2026-12-26）

- 已将 FR-06 尚未完成的功能、验收、待确认事项与建议执行顺序整理为面向下一次 AI 的需求文档：`docs/FR-06_未完成功能需求与验收.md`。
- 文档覆盖：A17 浏览器/无障碍/打印/灰度验收（R01/R02）、教师端导出自动化（R03）、跨批次/学期同规则版本趋势（R04）、教师多班比较（R05）、管理员性别维度与数据质量（R06）、模型质量细分（R07）、小样本阈值与审计规程确认（R08）、正式规则/等级名称确认（R09）、ECharts 按需引入（R10）、测试记录收口（R11）。
- 已完成基线（147 项后端测试、20 文件/83 项前端测试、性能基准 p95 329.9 ms、CSV/PNG/打印、审计与管理员小样本审计字段）已写入该文档第 2 节；接手时先读该节，避免重复实现。
- 入口已同步到 `AGENTS.md` 与 `README.md` 文档索引。阶段 3 论文图形由并行任务推进，不在该需求文档范围内。

### 33. 项目未完成功能整合版需求入口（2026-12-26）

- 已把并行协作团队的多份产出（`docs/需求分析.md`、`docs/可行性研究与同类系统功能差距分析.md`、FR-06 研究/实现、V2.0/V2.1/V2.2、growth/ext 进度、`docs/论文图形集.md`）整合为项目级需求实现文档：`docs/未完成功能需求与实现路线.md`。
- 文档包含：旧 G1～G20 状态校正（G1 国标代码主体已落地、G9 大部分由 FR-06 落地等）、29 个未完成/待决策项的优先级与状态、P0 详情（EXAM-01 落库封存/纠错、EXAM-06 训练模板/教案治理、AI-01 扩展 AI 复核门控、AI-04/AI-05 同意/筛查/综评隐私、RES-01 30 组人工核算、RES-02 20 份报告双评、OPS-03 文档统一、SEC-01 生产安全等）、P1 试点增强、P2/范围外、实施路线、待确认问题与 AI 接手提示词。
- 结论：当前核心体测/growth/ext/FR-06 主体已完成；论文答辩优先补 30 组人工核算、20 份双评、FR-06 A17 与文档口径；需求与实现的两处硬差距为 EXAM-01 与 EXAM-06（后者为口径冲突，先决策）；AI-04/AI-05/AI-06/SEC-01 为真实数据/试点/生产前提。
- 入口已同步到 `AGENTS.md`、`README.md` 文档索引；FR-06 细节仍以 `docs/FR-06_未完成功能需求与验收.md` 为准。

### 34. 第二轮协作审计与《需求实现文档》（2026-12-26）

- 本轮以“Lead + 需求基线/后端/前端/运行态与证据”四视角并行审计，并整合并行团队产出的 `docs/FR-06_未完成功能需求与验收.md`、`docs/未完成功能需求与实现路线.md`、`docs/audit/2026-12-26-*.md`、`docs/论文图形集.md` 与 progress 第 30～33 节；未修改业务代码、迁移、演示数据或测试。
- 新增项目级入口 `docs/需求实现文档.md`：包含需求实现状态总表、未完成/待决策清单、第二轮审计 AUD 项、已实现可演示清单、口径冲突与下次接手提示词；`docs/未完成功能需求与实现路线.md` 保留详细验收/实现方案并已同步关键校正（V2.2 未收口、GB 精度、模型路由/灰度入口、database/README 旧说明等）。
- 本轮新增/修正的关键发现（详见 `docs/需求实现文档.md` §4.1）：
  1. **V2.2 三切片未收口**：逐条录入 placeholder/校验/CSV 帮助仍写死“最多两位/大于 0”（`TeacherBatch.vue:900,1141`）；无“因故/缺测/申请免测”快捷入口；无规则集↔数据字典说明（AUD-01）。
  2. **GB_2014 逐项精度/进位未在服务端强制**：`V9` 要求 50 米进位 1 位、跳远等整数，但 `TestService/ImportService/ScoringEngine` 只校验 ≤2 位；6.79 秒按现有区间得 100 分而非进位 6.8 的 95 分（AUD-02，P0 数据正确性；30 组核算须覆盖）。
  3. **成长模型路由切换 UI 对任何角色不可达**：切换栏只在仅 STUDENT 可进的 `StudentGrowthMeals.vue` 渲染，`canSwitchModel` 需 ADMIN；管理端控制台只管 ext；README/api 旧权限口径待同步（AUD-04）。当前 18080 进程未继承 `DEEPSEEK_API_KEY`/`ZAI_API_KEY`，growth 模型路由只有 auto，ext 控制台因 DB 渠道仍正常。
  4. **ext 灰度开关仅后端 API、无前端入口**（`ExtAdminController:110-117`）；`StudentExtReport.vue:167` 写“自动拦截并回退”但冲突实际不回退（AUD-03/AUD-05）。
  5. **权限/审计口径**：食物库写接口为 `requireStaff`（教师可写，AUD-06）；管理员可代审免测与 `需求分析` 54/111 行自相矛盾；`audit_logs.reason` 为自由文本、`ext_ai_audit_log` 存脱敏载荷副本；未知路由返回 500 而非 404（AUD-07）；`growth_flow.mjs` 第 6 步选择器过期、缺少可重复 FR-06 E2E（AUD-09）。
- 数字核对（2026-12-26 01:49 冻结）：V13 / 38 张业务表（含 flyway 39）/ 默认后端 147 项（16 个测试类；surefire 另含独立性能基准 1 项与旧 `ResolverProbeTest` 残留报告，共 149 份）/ 前端 20 文件 83 项 / 36 个 `.vue` 视图 / 24 Controller、139 个映射注解（140 唯一路径）/ GB_2014 1004 条 + DEMO 6 条 / 性能 p95 329.9 ms；README/API/architecture/database/deployment/test-record 等旧数字与旧权限仍待按 `OPS-03` 统一。
- 只读实测：`admin`/`teacher1`/`teacher2`/`student_a/b` 会话验证了 401/403、`GB_2014` 规则与 batch 4、`AMAP_V5` 12 条/8 实景图、分析小样本抑制、growth 授权 4 类、食物库/模板读权限差异；未执行业务写操作；未重跑 `mvn test`、Vitest、浏览器 E2E（后两项受当前 DSH 沙箱限制，沿用最近记录并标注）。
- 文档入口已同步：`AGENTS.md`、`README.md` 文档索引；`docs/未完成功能需求与实现路线.md` 顶部与末尾已加“需求实现总表/第二轮审计补充”指向；`docs/需求实现文档.md` 与 `docs/FR-06_未完成功能需求与验收.md` 为当前需求实现入口。
- 下一步建议：先裁决模板治理方向（EXAM-06）、扩展 AI 复核/冲突（AI-01）、历史复算（AI-07）、是否落库封存/纠错（EXAM-01）与 GB 精度/V2.2 验收；再补 30 组人工核算与 20 份双评、修 AUD-02/AUD-01 切片 2/AUD-03/AUD-04，最后统一文档与证据。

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

### 40. 五项 AUD 浏览器验收与回归（2026-12-26 20:23）

Edge 159.0.4402.78 无头浏览器，Playwright Core 串行执行 tests/e2e/aud_flow.mjs。最终一轮 20.929 s，5 项验收通过，页面未捕获异常 0，15 张 PNG。AUD-03 使用两处 HTTP 响应夹具验证界面，AUD-04 使用本地合成候选模型和真实切换接口。未调用外部模型，未运行性能基准。

修复 TeacherBatch.vue 草稿保存后仍显示进位前原值的问题，按服务端响应回填，保存期间禁用相关输入与学生选择。整数项目在录入和 CSV 预览按整数显示。EntryActions.vue 隔离快捷按钮样式，AppLayout.vue 修正国标批次也显示当前规则集为 DEMO 的说明。

最终 vue-tsc 5.70 s，Vitest 24 文件 94 项通过（7.03 s），Vite 8.13 s。后端仅打包，未重跑 Maven 单测。测试库保留合成数据，端口 18089、5173 的临时服务已停止。详见 [测试记录 §40](test-record.md) 和 [截图索引](evidence/aud-e2e/README.md)。

### 41. AUD-03 本地模型端到端验收（2026-12-26 20:31）

最终一轮 8.541 s，4 个场景全部通过。Edge 点击生成 → Spring Boot 脱敏快照 → 本机 OpenAI 兼容 Mock → 真实冲突检测 → MySQL 输出及审计 → 页面展示、刷新回读。仅模型为合成响应，未拦截浏览器请求。无冲突各写 1 条 LLM_CALL，有冲突各另写 1 条 CONFLICT_DETECTED，合计 4 条输出和 6 条审计。

修正 ExtConflictDetector 的单项、总分和未知项目冲突说明，以及 ExtAnalysisController 的 CSV 冲突标题。数值冲突仅提示，保留 AI 原文，以规则层为准。非法输出拦截、评分和审批逻辑保持不变。同步修订 ExtAnalysisService 注释。

[脚本](../tests/e2e/aud03_local.mjs) · [截图索引](evidence/aud03-local/README.md) · [审计摘要](evidence/aud03-local/audit.json)

已复核原有渠道启用状态恢复，测试渠道停用。未运行性能基准、未调用外部模型。第 40 节仍为此前页面夹具记录，本节补齐真实后端链路。

### 42. 功能检查与不足点清单复核（2026-12-26 20:33）

只读复核 `docs/需求分析.md`、`docs/需求实现文档.md`、`docs/未完成功能需求与实现路线.md`、`docs/FR-06_未完成功能需求与验收.md`、后端控制器/服务/迁移、前端路由/视图/API、Surefire 报告与 test-record §35～41；产出 `docs/功能检查与不足点清单.md`，并修正 `docs/需求实现文档.md` 的过期事实与引用。

- 复核基线：V13 / 38 张业务表；后端 151 项 16 类（20:16 Surefire，0 失败；含国标 9、ApiIntegrationTest 16）；前端 24 文件 94 项（§38～40）；`aud_flow.mjs` 5 项（§40）+ `aud03_local.mjs` 4 场景（§41，仅本地合成模型）；性能 p95 329.9 ms 为 01:25 历史值，未复测。
- 已确认完成（不重复实施）：AUD-01、AUD-02、AUD-03（含 §41 本地模型端到端）、AUD-04、AUD-07。
- 主要剩余不足：口径待拍板 EXAM-06 / AI-01 / AI-07 / EXAM-01 / AI-09、D7 / D9 / D10；代码/治理 AUD-05（灰度无前端）、AUD-06（食物库 requireStaff、免测管理员可审、审计自由文本/载荷副本、管理员自审）、AUD-09（growth_flow 第 6 步、无 analytics_flow.mjs、无 A13～A17 记录）、AUD-10（管理端无免测总览等）、AI-02 / AI-03 / AI-04 / AI-05 / AI-06、EXAM-02～05/07、OPS-01/02、SEC-01；人工证据 RES-01/02/03/04/06、FR-06 R01～R11、W5；OPS-03 旧文档口径（README:35,98,126、database.md 无 ext_*、api.md 缺 ext、architecture.md:33、deployment.md:49,98,251、demo-script.md:18,104、test-record.md:74,101,171、04 提示词:69,117）。
- 本轮新发现待确认：MeasurementPrecision 对非 50 米小数项用 HALF_UP、整数项截断（V9 仅明确 50 米进位/整数录入），需与 RES-01/校方核对；AUD-03 本地模型仅合成响应，不能替代 RES-02 双评或 AI-01 决策。
- 本轮只修改文档（未改业务代码/迁移/数据库/测试，未重跑测试/E2E/性能基准）：新增 `docs/功能检查与不足点清单.md`；更新 `docs/需求实现文档.md`（ApiIntegrationTest 16、NationalStandardIntegrationTest 9、§3 验证边界、不要宣称清单、AUD-03/AUD-08 行、D6、D11、阅读/证据/提示词节、progress 30～42 引用）与本记录。

### 43. 开题口径对齐与剩余缺口深度调研（2026-12-26 20:59）

只读核对最新开题材料与本轮实现基线，产出 `docs/开题口径与剩余缺口深度调研分析.md`，并在 `docs/需求实现文档.md` 登记阅读入口、§5 对齐补充与下次提示词调整。

- 核对材料：`开题材料/2-阳光学院本科毕业论文（设计）开题报告【系统内填写】-学生.docx`（12-25 20:30，填表 12-25）、`开题材料/基于大模型的体质健康测试系统设计与实现-开题答辩-系统与算法优化.pptx`（12-25 19:38）、`开题材料/系统内填写模板-修改说明.md`、`docs/需求分析.md`、`docs/未完成功能需求与实现路线.md` §5、代码片段（BatchService/GrowthPlanService/GrowthAccessService/GrowthLabels）与 20:33 清单。
- 核心发现：最新开题报告/PPT 仍写“DEMO 两项规则、正式国标尚未导入、37 表/131 接口/33 页面、116 后端/27 前端/3 组 E2E”，与 12-25 16:47 后的 V11（GB_2014 1004 条）、V12、V13 及当前 38 表/140 路径/151 后端/94 前端矛盾；报告已主动改为“跨版本复算后续”且报告字段与实际一致（支持 AI-07/AI-09 方案 B），未承诺 EXAM-01、AI-01 扩展复核、EXAM-06 方案 B。
- 建议口径：D1/EXAM-06 方案 A、D2/AI-01 方案 B（范围化：基础报告/处方/周报人工复核，扩展分层/综合评分发布后辅助参考）、D3/AI-07 方案 B、D4/EXAM-01 本轮后续；答辩前优先导师确认 5 问、文档统一 OPS-03、RES-01（优先 GB_2014 30+ 组人工核算）、RES-02（20+ 份双评并更新 `report-comparison-plan.md`）、FR-06 R01/R03/R11、W5 图形与 PPT 数字；可选代码包为 AI-05 最小化、AI-04 基础（含 HIGH 冻结拍板）、AUD-06 食物库写 ADMIN、AUD-09、AUD-05/10。
- 本轮只改文档：新增 `docs/开题口径与剩余缺口深度调研分析.md`；更新 `docs/需求实现文档.md`（基线提示、配套文档、阅读顺序、§5 补充、§6.1/6.4/6.5、progress 30～43 引用）、`docs/功能检查与不足点清单.md`、`docs/未完成功能需求与实现路线.md`、`docs/FR-06_未完成功能需求与验收.md` 顶部状态提示与本记录。未改业务代码/迁移/数据库/测试，未重跑测试/E2E/性能/真实模型，未改开题报告/PPT 原文件。

### 44. 剩余缺口落地影响面与 RES-01 用例计划（2026-12-26 21:07）

继续做代码级影响面复核，产出 `docs/剩余缺口落地影响面与RES-01用例计划.md`，并同步 `docs/需求实现文档.md`、`docs/功能检查与不足点清单.md` 入口。

- 核对依据：`V10__ext_consent_purposes.sql`、`V9__national_items_metadata.sql`、`V11__national_standard_rule_set.sql`、`V6__ext_v2_schema.sql`、`V3__growth_schema.sql`、`GrowthLabels/GrowthAccessService/GrowthPlanService/FoodLibraryService/GrowthAdminController/ExtAnalysisService/ExtTrainingService/ExtAccessService/ExemptionService/TestService/ImportService`、`GrowthIntegrationTest`/`ExtV2IntegrationTest`/`FoodLibraryServiceTest`、`tests/e2e/growth_flow.mjs`、`StudentExtReport.vue`/`StudentGrowthMeals.vue`/`StudentGrowthConsents.vue`、`docs/v2_1_task_guide.md` 与 `docs/v2_1_requirements_audit.md`。
- 新增结论：
  1. `AI-04`/`AI-05`/`AI-01` 有 `v2_1_task_guide.md:22,56,57,61,67-70` 明确任务书依据（SCREENING/PSYCHOLOGY 单独授权、HIGH 冻结关联方案、F7 独立 PSYCHOLOGY 授权且教师/辅导员复核后发布、冲突进复核队列）；当前只对 LOCATION 强制授权、扩展报告/综评即时可见；论文若写“全部 AI 经复核/全流程合规”需先补代码或范围化声明。
  2. 低成本包无需新迁移：V10 已允许 6 类 purpose，授权页动态渲染，只缺 2 个标签与撤回文案；`growth_plans.freeze_reason VARCHAR(40)` 可存 `HIGH_RISK_SCREENING`；`GrowthPlanService` 已有 freeze 先例。AI-04 基础（标签/门控/HIGH 冻结/测试）约 1.5～2.5 人天，AI-05 方案 1（移除综评自由文本、仅结构化演示输入）约 0.5～1 人天、方案 2（同意+快照脱敏不落原文）约 1.5～2.5 人天，AUD-06 食物库写/llm-lookup 收敛 ADMIN 约 0.5 人天。
  3. 测试改动点：`GrowthIntegrationTest:211` 授权数 4→6；`ExtV2IntegrationTest` 2 个测试共 4 处处方调用/1 个综评用例需先授权 SCREENING/PSYCHOLOGY；`growth_flow.mjs:274` 期待“仅管理员可切换”但页面实际“当前模型 · 只读”（`StudentGrowthMeals.vue:656`），`:279` “估算蛋白质”按钮已不存在（现为自由输入“查询营养成分”，`:669`），第 6 步需重写并复跑。
  4. EXAM-01 现有 `CLOSED` 守卫分散在 `TestService:69,121`、`ImportService:65,367`、`ExemptionService:63`、`TestQueryService:60`、`TestController` 8 端点、`BatchService.updateStatus`；落库锁定需新状态/统一 guard/新表/审批页，维持“本轮不纳入”建议（5～8 人天）。AI-01 若选 A/C 需 V14 复核状态/表/队列/前端，2～4 人天。
- RES-01 准备：解析 V11 的 8 分组 1004 条规则与 formal_config，给出 8 组基线 + 24 个边界/附加分/缺项/异常共 32 例输入表（仅输入与考察点，不填人工得分/签字；双人独立核算，AI 不代填），待人工执行并写入 `docs/evidence/rule-audit-30.*` 与 `docs/test-record.md`。
- 本轮只改文档：新增 `docs/剩余缺口落地影响面与RES-01用例计划.md`；更新 `docs/需求实现文档.md`（基线提示、配套文档、阅读顺序、§6.1/6.4/6.5、progress 30～44 引用）、`docs/功能检查与不足点清单.md` 顶部配套说明与本记录。未改业务代码/迁移/数据库/测试，未重跑测试/E2E/性能/真实模型，未填任何人工核算数据。

### 45. 第三轮文档优化（2026-12-26 21:25）

按用户要求“进行第三轮优化，不需要改代码，只写入文档”执行纯文档优化：以 20:59 口径调研、20:33 功能复核与 21:07 代码影响面为据，统一项目当前文档口径、补全 ext 接口文档并加历史稿状态提示。**未改业务代码、迁移、数据库、测试、演示数据、E2E 脚本，未重跑 Maven/Vitest/E2E/性能/真实模型，未改开题报告/PPT 原文件，未代填任何人工核算/评阅结果。**

- 主文档：`docs/开题口径与剩余缺口深度调研分析.md` 升级为第三轮文档优化版——并入 V2.1 任务书明确要求（`v2_1_task_guide.md:22,56,57,61,67-70`）、21:07 的 AI-04/AI-05/AUD-06/AUD-09 成本与测试改动点、RES-01 32 例；修正 5.1 系统现状段中“人工核算/双评按计划完成”的歧义（明确未执行）；新增 §9 第三轮落盘清单与保留项。
- `docs/需求分析.md`：文首新增“第三轮口径优化说明（仅文档，待导师确认）”；保留原始 12-25 需求条文作追溯，摘要/角色职责/§3.3/§3.3.2/§4 权限矩阵/§5/§6.2/§6.4/§7/§8/§9 统一标注：模板治理按现行 V2.2（管理员录入提交→教师审核/下架；旧方向及独立教案列后续 EXAM-06 方案 B）、EXAM-01 提交最终日期/落库封存/纠错审批列后续、AI-01 范围化（基础报告/处方/周报复核；扩展分层/综评即时辅助参考，V2.1 复核队列/SCREENING 授权未实现）、AI-07 复算后续、营养外出就餐/食物库/普通市民预留、AUD-06 食物库写权限与审计现状、隐私自由文本现状。
- 事实性旧文档同步：
  - `README.md`：V1～V13 与 38 表、growth 14 页面、ext 模块、E2E 现状（aud_flow 5 项、aud03_local 4 场景、growth_flow 第 6 步过期、无 analytics_flow）、去除 `student_e` 当前依赖、`APP_DEMO_ENABLED=false` 仅隐藏列表不阻止登录、补充三份 20:33/20:59/21:07 专题文档索引与项目口径说明；
  - `docs/architecture.md`：架构图与模块基线更新到 V1～V13/38 表/24 Controller/140 路径/38 `.vue`，补 ext 与 FR-06 分析节点、饮食营养参考；
  - `docs/database.md`：补 V6～V13 迁移与 10 张 `ext_*` 表、V10 六类 purpose、V11 GB_2014、V12/V13 营养；修正“任意历史成绩可沿规则版本复算”表述为“原版本回看/同版本对比，跨版本复算未实现”；
  - `docs/api.md`：文首补覆盖说明；第 2 节补 `PUT /admin/users/{id}/profile`；NUTRITION 用途与 4 类/数据库 6 类授权现状；食物库 `requireStaff` 现状；末尾新增第 14 节 ext 6 控制器 27 条路径（Admin 11、Analysis 5、Nutrition 3、训练处方学生 4/教师 3、Venue 1），文档覆盖由约 112/140 提升至 **140/140**；
  - `docs/deployment.md`：V1～V13 迁移说明；按 AUD-04 修正 5.2 模型热切换（仅 ADMIN POST 并写审计、学生/教师只读、管理端 `/admin/ext/model-console` 与成长模型路由入口；历史实测标历史）；
  - `docs/demo-script.md`：补 GB_2014 批次（batch 4/`student_b` 111.0 优秀）与食物营养库；改写第 9 节营养演示为“外出就餐（默认）/自由查询/食堂选餐（可选）+ 管理端切路由”；补管理端食物营养库；新增第 10 节国标/FR-06/扩展能力演示备选与边界；
  - `docs/04_综合提升平台AI提示词.md`：测试基线 134/34 → 151/94、接手提示词同步 20:16～20:31 验证与未做边界、S 专项“历史复算”改为后续；
  - `docs/report-comparison-plan.md`：模型状态改为智谱可用/DeepSeek 402、规则优先 GB_2014、评阅对象仅基础报告 `reports`、配置示例更新，新增 §6 第三轮执行口径（仍为未执行）；
  - `docs/test-record.md`：顶部加当前基线、A13～A17 状态与历史记录说明（A13～A15 已覆盖、A16 当前范围已验收、A17 部分完成；growth_flow 第 6 步过期、无 analytics_flow、完整回归未重跑）；
  - `docs/可行性研究与同类系统功能差距分析.md`、`docs/功能实现调研与需求分析及图形可视化优化研究.md`、`docs/growth-delivery.md`：顶部加历史稿状态提示并指向当前入口，正文不改写为现状。
- 入口与状态文档同步：`docs/需求实现文档.md`（基线提示、配套文档、阅读顺序、§0 文档口径/建议顺序、§1.1 接口覆盖 140/140、不要宣称新增 V2.1 合规/EXAM-01/EXAM-06 条目、D2 补 V2.1 任务书依据与成本、21:25 补充段、§6.1/6.4/6.5、§7.1 第三轮记录、附录 A 说明）、`docs/功能检查与不足点清单.md`（顶部第三轮说明、§5 OPS-03 状态）、`docs/未完成功能需求与实现路线.md`/`docs/FR-06_未完成功能需求与验收.md`（顶部状态提示与阅读顺序 30～45）、`docs/剩余缺口落地影响面与RES-01用例计划.md`（§6 后续状态提示）。
- 未做/保持：`开题材料/` docx/pptx/pdf、`docs/guides/`、`docs/v2_1_*`/`docs/v2_2_*` 原件、代码/迁移/数据库/测试/E2E/演示数据；`RES-01` 32 例人工核算与 `RES-02` 20+ 份双评仍未执行；D1～D5、D7、D10、D12 仍待导师/用户确认。

### 46. 第4、5项（AUD-04 / AUD-07）分段构建复核（2026-12-26 21:36）

按上一轮五项清单中的第 4 项（AUD-04 成长模型路由）与第 5 项（AUD-07 未知 API 404）分段跑通构建与定向回归；业务代码与迁移未改，仅修正一处测试隔离。

- 第 4 段 AUD-04：`GrowthIntegrationTest` 19/19 通过（含 `a8_modelRouteHotSwitch`）；前端 `GrowthModelRoute.test.ts` + `StudentGrowthMeals.test.ts` 2 文件 7/7 通过；`vue-tsc --noEmit` 0 错误；`vite build` 2403 模块 19.62 s 成功；后端 `mvnw -DskipTests package` 5.113 s 成功。
- 第 5 段 AUD-07：发现 `ApiIntegrationTest#unknownApiPreservesAuthenticationAndSecurityHeaders` 依赖 @Order(1) 建立的 `teacher` 会话，单独执行报 NPE（测试写法问题，不是接口回归）；改为在该用例内 `login("teacher1","Demo@1234")`，单独执行 1/1 通过，`ApiIntegrationTest` 全类 16/16 通过（`ApiIntegrationTest,GrowthIntegrationTest` 合计 35/35）。
- 未重跑全量 16 类后端测试、全量 24 文件前端测试、E2E、性能与真实模型；未重启 18080 进程。

### 47. 第六项 AUD-06：食物营养库写权限/`llm-lookup` 收敛 ADMIN（2026-12-26 21:58）

按 `docs/剩余缺口落地影响面与RES-01用例计划.md` §5 第 6 项执行：食物营养库读保留教师/管理员只读，写与大模型检索仅管理员。

- 代码：
  - `backend/src/main/java/com/healthcheck/growth/service/GrowthAccessService.java`：新增 `requireAdmin()`，非 ADMIN 抛出 403 `FORBIDDEN`（“该接口仅面向管理员”）。
  - `backend/src/main/java/com/healthcheck/growth/controller/GrowthAdminController.java`：`GET /api/v1/growth/admin/foods` 保持 `requireStaff()`；`POST /foods`、`PUT /foods/{id}`、`POST /foods/llm-lookup` 改用 `requireAdmin()`。
  - 前端无源码改动（`AdminGrowthFoodLibrary.vue` 路由与菜单本就仅 ADMIN）。
- 测试：
  - `backend/src/test/java/com/healthcheck/growth/GrowthIntegrationTest.java#a11_foodLibrary` 新增：教师 GET 列表 200、教师 POST 新增 403、教师 PUT 修改 403、教师 POST `llm-lookup` 403；学生 GET 403 保持；管理员既有流程通过。注意该用例依赖类内 `@Order` 会话/前序同意状态，单独过滤执行会失败，需跑全类。
  - `GrowthIntegrationTest` 19/19 通过；后端全量 16 类 151/151 通过（21:57，37.387 s，日志 `backend/target/full-test-aud0609.log`）。
- 接口文档：`docs/api.md` §12.7 已改为“GET 为 TEACHER/ADMIN 只读，POST/PUT 与 `llm-lookup` 仅 ADMIN”。
- 运行态（22:02 记录，非 21:58 测试范围）：`mvnw -B -DskipTests package` 成功（6.948 s，日志 `backend/target/package-aud0609.log`），`backend/target/health-check-backend-1.0.0.jar` 更新为 22:02:17；停止旧进程 PID 19848 后以根 `.env` 变量启动新 jar，18080 现由 PID 50376 监听，Flyway V13 “Schema up to date”，启动日志 `backend/target/dev-server.log`。**未执行实时 HTTP 权限探针**（用户拒绝确认该命令），运行时权限验证以集成测试为准。
- 未做：免测管理员代审（D7）、审计载荷边界、前端权限回归与生产安全项，均不在本项范围；不能把 AUD-06 写为全部完成。

### 48. 第七项 AUD-09：`growth_flow.mjs` 修复、`analytics_flow.mjs` 新增与 A13～A17 记录（2026-12-26 21:57）

按 §5 第 7 项执行 E2E 与 FR-06 验收记录收口；用户随后明确“只需要你改文档”，此后不再改代码或脚本，仅同步文档。

- `tests/e2e/growth_flow.mjs`（21:55，开发库 `health_check` + 18080 后端 + 5173 dev server，`GROWTH_ENABLED=true`）：
  - 步骤 1 兼容“本周课次已全部完成”分支；步骤 2 仅在 PROFILE/TRAINING/NUTRITION 未授权时点击授权，LOCATION 保持既有状态，可重复执行。
  - 步骤 6 重写为饮食营养参考三场景：外出就餐（默认，加载食物库、加入这一餐、营养与过敏原提示，截图 `growth-08-meals.png`）；自由查询（模型路由栏只读“当前模型 · 只读”、无下拉框，输入“米饭一碗、苹果一个”展示合计与不保存说明，截图 `growth-08b-nutrition.png`）；食堂选餐（按条件搭配、查询本餐营养、记录这餐、锁定两道换一道，截图 `growth-08c-canteen-nutrition.png`）。
  - 新增 `refreshTodayCanteenOffers()`：开发库当日午餐供应 `verified_at` 为前一日 15:03，超过 24 小时被自动排除导致组合为 0；脚本通过管理员界面进入 `/admin/growth/canteen`，分别编辑“米饭/清炒青菜/卤蛋”并开启“重新确认信息”保存（对应供应 id 32/33/35，`verified_at` 刷新为当前时间），再验证食堂组合。这是演示数据维护动作，脚本可重复执行。
  - 结果：13 步 19/19 通过；日志 `docs/evidence/growth-flow-latest.log`，截图 `docs/evidence/growth-*.png`。
- `tests/e2e/analytics_flow.mjs`（新建，21:52 通过 10/10）：
  - 环境：先用 `AnalyticsIntegrationTest`（13/13）clean+migrate `health_check_test` 并留下 5/4/6 人合成夹具；再以 `DB_URL=jdbc:mysql://127.0.0.1:3307/health_check_test`、`SERVER_PORT=18090`、`EXT_BOOTSTRAP_FROM_ENV=false`、`MODEL_EXTERNAL_ENABLED=false` 启动隔离后端；前端构建产物在 **5173** 以 `VITE_PROXY_TARGET=http://127.0.0.1:18090` 临时 preview（因 `SecurityConfig` CORS 白名单硬编码只允许 `http://localhost:5173`/`http://127.0.0.1:5173`，换 5174 会在登录 POST `/api/v1/sessions` 403）。跑完停止隔离后端与 preview，恢复 18080 dev 后端与 5173 dev server。全量后端测试会覆盖 `health_check_test`，复跑 analytics 前须重新执行 `AnalyticsIntegrationTest`。
  - 覆盖 10 项：教师 teacher1 batch1（5 有效样本、DEMO 无等级、数据质量、无个人信息、CSV/PNG 真实下载）；batch3（4 有效样本小样本抑制、导出禁用）；batch2（未授权 403 错误态、不渲染指标图表）；教师 390px 无横向溢出；管理员 `/admin/analytics` 全局分析（规则版本覆盖/模型与报告质量/数据质量、无个人信息）；管理员维度切换按专业触发 `/api/v1/analytics/admin/overview?dimension=...` 重新汇总再切回按班级；管理员 CSV/PNG 真实下载；管理员 390px 无溢出；页面无未预期控制台异常。
  - 证据：`docs/evidence/analytics/analytics-flow-latest.log`（1959 B）、`fr06-teacher-batch-analytics.png`、`fr06-teacher-analytics.csv`、`fr06-teacher-chart.png`、`fr06-teacher-small-sample.png`、`fr06-teacher-analytics-390.png`、`fr06-admin-analytics.png`、`fr06-admin-analytics.csv`、`fr06-admin-chart.png`、`fr06-admin-analytics-390.png`；新增 `docs/evidence/analytics/README.md` 记录环境、覆盖与未测边界，`docs/evidence/fr06/README.md` 补索引。
- 文档记录：`docs/test-record.md` 顶部状态更新至 21:57 并新增 §42 “FR-06 A13～A17 验收记录”（输入/期望/实际/证据/状态与未覆盖边界、复跑说明）；`docs/api.md` §12.7；`docs/需求分析.md`；`docs/需求实现文档.md`；`docs/功能检查与不足点清单.md`；`docs/FR-06_未完成功能需求与验收.md`；`docs/未完成功能需求与实现路线.md`；`docs/剩余缺口落地影响面与RES-01用例计划.md` §2.3/§2.4/§5；`docs/开题口径与剩余缺口深度调研分析.md` §4.2 与顶部状态；`README.md` 功能概览、目录结构、测试表、审计修复与文档索引。
- 未覆盖/未做（不得写成已验收）：A17 物理打印、屏幕阅读器/键盘全程、灰度模式、200% 缩放、Firefox/Safari/真实手机；完整 `browser_flow.mjs` 回归；当前版本性能基准复测；R02 其余项、R04～R07、R08/R09 校方确认、R10 ECharts 按需引入；`RES-01` 32 例人工核算与 `RES-02` 20+ 份双评；真实外部模型调用。前端本轮未改源码，未重跑全量 Vitest（沿用 24 文件 94 项基线，未在当前版本重跑）。
- 环境清理：隔离 18090 与 5174 preview 已停；开发 18080 新 jar 运行中（PID 50376）；5173 dev server 运行中。`backend/target/full-test-aud0609.log` 与 `backend/target/package-aud0609.log` 为新增日志。

### 49. 第八轮文档迭代：核心入口与路线文档基线统一（2026-12-26 22:17，纯文档）

按用户“迭代到第十轮”与“只需要你改文档”执行第八～十轮纯文档迭代；本轮只编辑 Markdown，不改代码、测试、脚本、迁移、数据库或运行态，不启动服务、不重跑测试/E2E/性能/模型。第 8 轮聚焦核心入口与未完成路线：

- `docs/需求实现文档.md`：顶部与阅读顺序更新为 `progress.md` §30～§51，补 22:17 第八～十轮说明；§1 标题改为 22:17 文档同步（代码/测试 21:57，运行包 22:02）；§1.1 证据行按实际清点为 `docs/evidence/` 125 个文件（含 `analytics/` 11 个），并标明 22:02 重启后未做实时 HTTP 权限探针；§6.4 补 22:17 记录；§6.5 提示词更新基线、E2E 最新结果（`growth_flow` 13 步 19/19、`analytics_flow` 10/10）、读文档范围并新增“只要求改文档时仅编辑文档”约束。
- `docs/未完成功能需求与实现路线.md`：顶部阅读范围改 §30～§51 并加 22:17 状态；一句话结论与 §2.1 当前技术规模表更新为后端 151/16 类、前端 24 文件 94 项、E2E 4 组最新结果、FR-06/A17 现状、性能 p95 标 01:25 历史值；历史数字提示补 147/83 为历史；V2.2 行更新为已收口（AUD-01/AUD-02）；W2 行改 24/94；§5.8 将旧文档滞后表标为第三轮前历史快照并补落实状态；§5.10、W5 数字、数字冻结、QA 分工中 147/83 与“analytics_flow 未做”更新为 151/94 与 21:52 已补、剩余完整 `browser_flow` 与 R02。
- 未改动任何历史章节原始实测记录、代码/测试/运行态；未填任何人工核算或评阅数据。

### 50. 第九轮文档迭代：FR-06、部署、演示与换模型提示词（2026-12-26 22:17，纯文档）

- `docs/FR-06_未完成功能需求与验收.md`：§2.2 当前验证结果更新为 151 tests / 16 类（21:57）、24 files / 94 tests（20:23）、p95 为 01:25 历史值、E2E 最新结果与 22:02 运行包/未做 HTTP 探针；§6.1 基线注释更新；阅读顺序与 §8 提示词更新为 `progress.md` §30～§51 并引 `evidence/analytics/README.md`；R01 现状改写为“21:52 已补 `analytics_flow.mjs` 10/10、剩余完整 `browser_flow.mjs` 与物理打印”；R02 现状补 390px 自动化已覆盖但键盘/读屏/灰度/200%/跨浏览器未验；R10 验收“83 项”改 94 项；R11 标为 21:57 已基本收口并列剩余；§5 执行顺序、§6.3 E2E 命令（含 18090 + 5173 preview、CORS 仅 5173、先跑 `AnalyticsIntegrationTest`）、§8 基线（151/16 类、94 项、p95 历史值）与 §9 A13～A17 状态表同步为最新，不宣称 A17 全部验收。
- `docs/deployment.md`：§2.5 删除“growth_flow 第 6 步已过期”，改为 21:55 13 步 19/19 与日志/截图位置；新增 FR-06 `analytics_flow.mjs` 隔离测试库步骤与 CORS 5173 说明；§3 浏览器 E2E 命令补 13 步与 `analytics_flow.mjs`；§5.2 历史实测段更新“当前 growth_flow 已更新为 13 步 19/19”。
- `docs/04_综合提升平台AI提示词.md`：P7 管理端食物库段补 AUD-06 权限（GET 教师/管理员只读；POST/PUT/`llm-lookup` 仅 ADMIN，教师 403）；“更换模型 / 换工具接手”标题日期改 2026-12-26 22:17，提示词读文档范围改 §42～§51，验证结果补 21:57 后端 151/16 类、21:55 `growth_flow` 19/19、21:52 `analytics_flow` 10/10、`test-record.md` §42、22:02 新包重启与未做实时 HTTP 探针，边界补 AUD-06 剩余与 A17 未验项、`analytics_flow` 环境要点。
- `docs/demo-script.md`：§9 演示前检查删除“growth_flow 第 6 步已过期”，改为可重复执行与 21:55 19/19；食物营养库说明更新为仅 ADMIN 可写/检索；§10 FR-06 演示补 21:52 `analytics_flow.mjs` 10/10 与 `docs/evidence/analytics/`、未验收边界。
- 仅文档编辑；未改代码/测试/数据库/运行态，未重跑演示或 E2E。

### 51. 第十轮文档迭代：验收清单、论文图形、开题口径与收尾账本（2026-12-26 22:17，纯文档）

- `docs/功能检查与不足点清单.md`：§2.4 P4+/P7 行由“浏览器未重验新营养页、第 6 步过期”更新为 21:55 `growth_flow.mjs` 13 步 19/19 已复验三场景，缺口只留真实模型结果人工评阅（RES-05）、AUD-06 免测代审/审计边界；其余 20:33 快照与顶部 21:58 说明保留。
- `docs/论文图形集.md`：顶部状态与剩余工作第 4 项由 147/20 文件 83 项更新为 151/16 类、24 文件 94 项、p95 329.9 ms 标 01:25 历史值，并补 E2E 最新结果与 A17 未验边界。
- `docs/开题口径与剩余缺口深度调研分析.md`：顶部补 22:17 说明；§1 可复现证据与第 5 条标 AUD-06/AUD-09 已完成及剩余边界；§2 表第 3 行测试与 E2E 更新为 151/16 类、94 项、aud_flow 5、aud03_local 4、growth_flow 19/19、analytics_flow 10/10、完整 browser_flow/性能未重跑；§4.2 两行已标完成；§9 标题注明为第三轮历史记录并加读法说明，避免把当时“待修/无脚本”当现状。
- `docs/剩余缺口落地影响面与RES-01用例计划.md`：§6 边界声明补 21:58 与 22:17 更新，说明 §2.3/§2.4 与 §5 第 6/7 项已完成、RES-01 32 例仍为空表不得代填。
- `README.md`：测试与验证末尾同步说明 §49～§51 为纯文档迭代；此前 §47/§48 已同步。
- 至此第八～十轮文档迭代收口：共编辑 11 份 Markdown（`需求实现文档`、`未完成功能需求与实现路线`、`FR-06_未完成功能需求与验收`、`deployment`、`04_综合提升平台AI提示词`、`demo-script`、`功能检查与不足点清单`、`论文图形集`、`开题口径与剩余缺口深度调研分析`、`剩余缺口落地影响面与RES-01用例计划`、`README`）并追加本记录；**未改任何代码、测试、脚本、迁移、数据库、开题 docx/pptx/pdf 或运行态**，所有测试数字与 E2E 结果均为 20:16～21:58 已有记录，22:17 未重新运行验证。

### 52. 文档一致性终检（2026-12-26 22:25，纯文档）

按用户“执行到没有问题，写入文档”“只要你改文档”，对现行文档做最后一轮只读扫描与纯文档修订；**未改代码/测试/脚本/迁移/数据库/运行态，未运行 Maven、Vitest、E2E、性能基准或模型调用**。只读检查包括：活动文档关键词扫描、最新全量测试日志 `backend/target/full-test-aud0609.log` 的测试类/用例数核对、关键证据路径存在性检查（`docs/evidence/fr06/README.md`、`docs/evidence/analytics/README.md`、`analytics-flow-latest.log`、`growth-flow-latest.log`、`docs/evidence/aud03-local/README.md` 均存在）。

- 本轮修正的残留口径：
  - `docs/需求分析.md` 饮食营养摘要：“由管理员/教职工维护”改为“由管理员维护（教师/管理员可只读查询）”，与 AUD-06（21:58）一致；
  - `docs/未完成功能需求与实现路线.md`：§2.2 国标行 `NationalStandardIntegrationTest` 8 项改 9 项（与同文件 §2.1 及全量日志一致）；§10.1 前端命令注释 `20 files / 83 tests` 改 `24 files / 94 tests`（20:23 基线）；§5.11 外部模型段 README 旧数字改为“曾以 134/32 为背景，21:25 已补 151/94”；§13 第二轮审计补充加“当时校正记录”说明并标注各 AUD 后续完成状态；
  - `docs/FR-06_未完成功能需求与验收.md` §6.2 前端命令注释 `20 files / 83 tests` 改 `24 files / 94 tests`；
  - `docs/需求实现文档.md` §6.1 阅读范围由 `§30～§45` 更新为 `§30～§52`；
  - `docs/未完成功能需求与实现路线.md`、`docs/FR-06_未完成功能需求与验收.md`、`docs/04_综合提升平台AI提示词.md`、`docs/需求实现文档.md`、`docs/功能检查与不足点清单.md`、`README.md` 的进度范围/终检说明同步到 `§52`。
- 核对结果：
  - 最新全量日志 16 个测试类合计 151 项（13+16+9+10+7+6+1+19+4+7+9+12+10+10+9+9），失败/错误/跳过 0，与文档基线 151 项 / 16 类一致；`AnalyticsPerformanceBenchmark` 不进入默认 `mvn test`；`backend/target/surefire-reports` 尚存 12-25 的 `ResolverProbeTest.xml` 旧报告，不在 21:57 全量日志中，不纳入 16 类计数。
  - 现行文档中未再发现把 `147/83`、`17 步/17/17`、`growth_flow 第 6 步过期`、`无 analytics_flow`、`教师可写食物库` 当作当前状态的表述；剩余命中均位于明确标注“第三轮历史落盘/当时快照/历史章节”的上下文（如 `开题口径与剩余缺口深度调研分析.md` §9 读法说明、`剩余缺口落地影响面与RES-01用例计划.md` §2.4/§3 读法说明、`progress.md` 旧章节、`test-record.md` 旧章节）。
  - 证据路径与文档引用一致；`docs/evidence/` 共 125 个文件，其中 `analytics/` 11 个。
- 终检仍不改变未完成边界：完整 `browser_flow.mjs` 回归、`A17` 物理打印/读屏/灰度/200%/跨浏览器、当前版本性能复测、`RES-01` 32 例人工核算、`RES-02` 20 份双评、`AUD-06` 剩余免测代审/审计边界待拍板；上述内容未写成已完成，也未代填任何人工结果。

### 53. AUD-05：管理端「灰度开关与回退」前端入口（2026-12-26 22:39）

按用户指定仅执行 AUD-05（管理端扩展灰度开关与回退前端入口），完成后运行后端回归、前端类型检查/全量单测/生产构建并同步文档。**未改后端业务代码、Flyway 迁移/表结构、V1～V13、数据库数据、权限门禁或错误结构；未运行 E2E、性能基准或真实模型。**

- 改动/新增文件：
  - 修改 `frontend/src/api/ext.ts`：新增 `ExtFeatureFlag`、`ExtFeatureFlagUpdateRequest` 类型与 `getExtFeatureFlags()`（`GET /ext/admin/flags`）、`updateExtFeatureFlag(flagKey, payload)`（`PUT /ext/admin/flags/{flagKey}`）封装；请求字段 `scopeType/scopeKey/enabled/description`，返回行字段与后端 `ExtFeatureFlag` 一致（`id/flagKey/scopeType/scopeKey/enabled/description/updatedBy/lockVersion/createdAt/updatedAt`）。
  - 新增 `frontend/src/views/admin/AdminExtFeatureFlags.vue`：「灰度开关与回退」面板——展示 5 个已知开关中文名（`V2_REPORT_AI` 分层报告 AI 解读、`V2_QUALITY_EVAL` 综合素质评价、`V2_PRESCRIPTION` FITT-VP 运动处方、`V2_NUTRITION` 营养参考、`V2_VENUE` 附近运动场所）及「未配置（默认启用）」提示；完整展示 API 返回的 flagKey/scopeType/scopeKey/启用停用/description/updatedBy/updatedAt，未知 flagKey 原样展示并标注「未登记开关」；CLASS 行提示「优先于 GLOBAL」；支持新增/修改（选 flagKey、GLOBAL/CLASS、作用域键、启用停用、说明 ≤250 字），GLOBAL 的 scopeKey 固定 `*` 且不可编辑，CLASS 校验正整数班级 ID；保存前 `ElMessageBox.confirm` 二次确认，成功后重新加载列表；明确停用 `enabled=false` 即回退纯规则、无删除接口；区分 403 权限不足、422 参数错误、网络失败并可重试；复用 `StatePanel` loading/empty/error 与 `StatusTag`、现有设计令牌。
  - 修改 `frontend/src/views/admin/AdminExtModelConsole.vue`：引入并挂载 `<AdminExtFeatureFlags />`，未重构控制台其他区域；未新增路由（仍在既有 `/admin/ext/model-console` 管理员路由）。
  - 新增 `frontend/src/views/__tests__/AdminExtModelConsoleFlags.test.ts`：9 项用例，只 mock `@/api/ext`（及挂载控制台用例 mock `@/api/growth`），不连接真实后端/模型；覆盖已配置/未配置/未知行渲染、GLOBAL 提交 `scopeType=GLOBAL, scopeKey=*` 并重载、CLASS 非法 scopeKey 校验、停用回退提交 `enabled=false`、加载 403、保存 403、保存 422、加载网络失败重试、控制台挂载入口。
- 实际验证（2026-12-26 22:39～22:45，Windows / Git Bash；未跳过失败项）：
  - 后端回归：工作目录 `backend`，命令 `./mvnw.cmd -B test`，退出码 **0**，`Tests run: 151, Failures: 0, Errors: 0, Skipped: 0`（16 类，33.930 s，BUILD SUCCESS；日志 `backend/target/aud05-backend-test.log`）。
  - 前端类型检查：工作目录 `frontend`，TEMP/TMP/TMPDIR 指向 `frontend/.tmp-build`，命令 `npm run typecheck`，退出码 **0**，`vue-tsc --noEmit` 0 错误。
  - 前端全量单测：同一临时目录设置，命令 `npm test -- --run`，退出码 **0**，**25 个测试文件、103 项全部通过**（新增 1 文件 9 项，原 24 文件 94 项；15.64 s）。
  - 前端生产构建：同一临时目录设置，命令 `npm run build`，退出码 **0**，Vite 6 构建成功（14.66 s）。
  - 临时目录清理：`frontend/.tmp-build` 删除被本机 safe-delete 拒绝（genie-trash failed），未绕过安全限制；该目录原已存在上一会话日志，本次仅新增 `vitest.log` 与运行缓存，不影响验证结果。
- 范围边界与未执行：未新增/修改后端接口、权限或迁移；未支持百分比灰度、SCHOOL 编辑或删除接口（停用即回退）；未实现 AI-01/AI-04/AI-05/AI-06 等复核/隐私项，也未改变 AUD-06 剩余项；未运行 `browser_flow.mjs`/`growth_flow.mjs`/`analytics_flow.mjs`/`aud_flow.mjs`、性能基准、真实模型调用；未修改开题报告/PPT/docx；未清库/写真实数据。

### 54. AUD-05 人工浏览器验收（2026-12-26 23:00）

按用户指定仅做 AUD-05 管理端面板人工浏览器验收；**未改后端、迁移、数据库、前端代码或其他功能，未实际保存开关，未运行既有 E2E 脚本、性能基准或模型调用。**

- 环境与方式：既有开发服务后端 `http://127.0.0.1:18080`、前端 `http://127.0.0.1:5173`、开发库 `health_check`；无头 Edge（Playwright Core），1440×1400 视口，`admin / Demo@1234` 登录进入 `/admin/ext/model-console`。证据目录 `docs/evidence/aud05/`（`README.md`、`browser-acceptance.log`、5 张截图）。
- 真实后端结果（`GET /api/v1/ext/admin/flags` 返回 200 `[]`）：
  - 面板正常加载；5 个已知开关中文名与 `V2_REPORT_AI/V2_QUALITY_EVAL/V2_PRESCRIPTION/V2_NUTRITION/V2_VENUE` 全部展示，均显示「未配置（默认启用）」；空态“尚未配置灰度开关”正常（`01-real-empty-panel.png`）。
  - 打开新增/修改表单：GLOBAL 的作用域键值 `*` 且 `disabled=true`（`02-real-form-global-fixed.png`）；表单/提示含「停用（回退）」「回退为纯规则或本地模板」「不会删除已有配置记录」。
  - 切 CLASS 填 `abc` 点击保存：前端拦截并提示“CLASS 作用域键必须为正整数班级 ID（如 1、12）”，无 PUT（`03-real-class-invalid.png`）。
  - GLOBAL + 关闭启用状态后点击保存：出现“确认保存灰度开关”确认框，文案含“停用（回退纯规则）”“写入审计”“不会创建或删除配置行”（`04-real-confirm-stop-fallback.png`）；点击取消后无 PUT，`flags` 仍为 `[]`，未写数据库。
- 展示层 mock 结果（仅用 route 拦截 `GET /api/v1/ext/admin/flags` 返回 2 条模拟行，未写库，复核后撤掉拦截并恢复真实空态）：已停用行显示“已停用（回退纯规则）”及说明/更新人/时间；未知 `V2_FUTURE_UNKNOWN` 原样展示并标“未登记开关”；CLASS 行显示“CLASS:12 / 优先于 GLOBAL”（`05-mock-configured-and-unknown-rows.png`）。真实开发库当前无已配置行与未知 flagKey 行，该部分不当作真实持久化验收。
- 控制台：无 `pageerror`；面板无相关 console error（唯一 401 来自登录前 `GET /api/v1/me` 引导探测，属预期）。
- 未执行：保存成功/重载/审计写入的浏览器真实落库（为避免改动数据库未点确认保存；由前端单测与后端既有集成测试覆盖）；390px/读屏/灰度/跨浏览器；未改代码故未重跑 Maven/Vitest/build。边界与人工结果均未被替代或夸大。

### 55. AUD-05 面板多视口 UI 布局巡检与修正（2026-12-26 23:02～23:15）

按用户要求检查页面 UI 布局问题。方式：无头 Edge（Playwright Core）以 admin 登录访问 `/admin/ext/model-console`，在 1440/1180/1024/900/768/390 六档视口做全页截图与程序化横向溢出检测，另对面板空态/表单/mock 配置行表格做元素级截图；全程只读，未写数据库（表格行仍为 route 拦截 GET 的展示层 mock）。证据 22 张：`docs/evidence/aud05/layout-check/`。

- 检测结论：各视口页面级 `scrollWidth` 均等于视口宽度，无真正页面横向滚动；检测器报告的 `el-table__header` 越界为 Element Plus 内部裁剪机制（外层容器裁剪，非页面溢出），`aside.sidebar left<0` 为 ≤1024px 抽屉收起预期，均非缺陷。
- 发现并修复（仅 AUD-05 面板范围，`frontend/src/views/admin/AdminExtFeatureFlags.vue`）：
  1. 表格「开关」列未知 flagKey 行将键名重复展示两遍且与「未登记开关」提示挤在一行、窄列换行破碎 → 改为：已知键保留 mono 副行，未知键单独提示行「未登记开关 · 超出已知清单，按原样展示与操作」；
  2. `.cell-main strong` 增加 `overflow-wrap: anywhere`，长英文开关键在窄列换行可控；
  3. `.known-grid` 轨道由 `minmax(190px,1fr)` 改为 `minmax(min(190px,100%),1fr)`，防极窄容器轨道溢出。
- 发现但未改（超出 AUD-05 授权范围，仅记录待决策）：
  - 全局壳层 `frontend/src/layouts/AppLayout.vue` 顶栏在 ≤约 500px 时面包屑 `white-space: nowrap` 无收缩/省略，长页面标题与右侧用户名/头像发生视觉重叠，用户名「系统管理员」在窄屏折行；
  - 模型控制台「手动路由与热切换」表格各列 min-width 合计约 760px，1180～1440px 双列布局下列宽不足，出现表格内部横向滚动条（既有行为，Element Plus 正常降级）；
  - 「成长模型路由」生效链路摘要长 mono 文本换行较挤（既有）。
- 修复后复验（工作目录 `frontend`，TEMP/TMP/TMPDIR 指向 `frontend/.tmp-build`；未跳过失败项）：`npm run typecheck` 退出码 **0**（0 错误）；`npm test -- --run` 退出码 **0**（**25 文件 103 项全部通过**，18.51 s）；`npm run build` 退出码 **0**（Vite 6 构建成功，11.10 s）。修复后效果见 `layout-check/panel-table-w1024-after-fix.png`。
- 范围边界：本轮未改后端、迁移、数据库、路由与其他页面/组件；AppLayout 顶栏等壳层问题未动手（涉及全局布局，需另行授权）；未运行 E2E 脚本/性能基准/真实模型；`frontend/.tmp-build` 临时目录清理仍被本机 safe-delete 拒绝，未绕过。

### 56. 第一阶段 UI 整改：全系统巡检 + 长滚动页面治理（2026-12-26 23:12～23:25）

按用户要求「检查整个系统项目的 UI 界面，指出问题并整改，内容过多的页面做成页签切换，分阶段实施」。第一阶段先完成全系统只读巡检与 4 个最严重页面的整改 + 全局壳层顶栏修复；后端、迁移、数据库、路由与其他页面未动，未运行 E2E/性能/真实模型。

- 全系统巡检（无头 Edge，1440×900，admin/teacher1/student_a 三角色 29 条路由，截图与 `metrics.json` 存 `docs/evidence/ui-audit/`）：教师端 6 页均为 1 屏（隐私空态属正常）；问题集中在 4 个页面——`/admin/audit` 27.8 屏（审计日志整表渲染无分页）、`/student/growth/meals` 10.1 屏（外出就餐食物卡片全量渲染）、`/admin/growth/foods` 6.2 屏（食物库整表渲染）、`/admin/ext/model-console` 3.6 屏（控制台所有面板纵向堆叠）；另有壳层顶栏 390px 面包屑与用户名重叠（上一轮 §55 已记录）。
- 整改内容（分页范式统一借鉴「账号与角色」页：`PAGE_SIZES + page/size + paged computed + .pagination-bar`）：
  - `frontend/src/views/admin/AdminAudit.vue`：过滤结果客户端分页（默认 20/页，可 10/20/50/100），筛选/每页条数变化自动回第 1 页；工具栏计数文案改为「共 X 条（Y 条中筛选，最近 300 条）」。
  - `frontend/src/views/admin/AdminGrowthFoodLibrary.vue`：食物表客户端分页（默认 10/页），加载/关键词变化回第 1 页。
  - `frontend/src/views/student/StudentGrowthMeals.vue`：外出就餐食物卡片客户端分页（默认 8/页，可 8/16/32），加载/类别切换回第 1 页；分页位于列表列底部，不遮挡右侧「这一餐」托盘。
  - `frontend/src/views/admin/AdminExtModelConsole.vue`：改为 `el-tabs` 四页签——「模型渠道」（渠道表）、「模型路由」（成长模型路由 + 手动路由与热切换）、「灰度开关」（AUD-05 面板原样挂载）、「占位图与日志」（占位图 + 切换日志 + AI 审计双列）；摘要条（当前生效路由/渠道数/高德）与高德告警保留在页签上方常驻。
  - `frontend/src/layouts/AppLayout.vue`：顶栏面包屑 `min-width:0` + 标题 `text-overflow: ellipsis`，用户名 `max-width:120px` 防折行省略，右侧操作区 `flex-shrink:0`——390px 下重叠问题消除。
- 效果（1440×900 实测，见 `docs/evidence/ui-audit/after-phase1/`）：`/admin/audit` 27.8→2.3 屏、`/admin/growth/foods` 6.2→1.7 屏、`/admin/ext/model-console` 3.6→1.0 屏、`/student/growth/meals` 10.1→2.2 屏；390px 顶栏重叠检测 OVERLAP→OK。
- 验证（工作目录 `frontend`，TEMP/TMP/TMPDIR 指向 `frontend/.tmp-build`；两轮均全绿）：`npm run typecheck` 退出码 0；`npm test -- --run` 退出码 0（25 文件 103 项全部通过，含 `StudentGrowthMeals.test.ts` 4 食物 mock 与 `AdminExtModelConsoleFlags.test.ts` 控制台挂载断言）；`npm run build` 退出码 0（Vite 6 构建成功）。
- 遗留与后续阶段（待用户界面验证后继续）：`/student` 学生首页 3.0 屏（信息密度可优化，二期评估）；`/admin/analytics` 2.1 屏（图表页可接受）；模型控制台路由表格 1180～1440 双列内部滚动、GrowthModelRoute 摘要长 mono 换行（既有）；390px 表格类页面仍依赖 Element Plus 内部横向滚动降级；食物库/审计页分页均为客户端分页（数据源仍为最近 300 条/全量列表，后端分页参数未改）。

### 57. 第二阶段 UI 整改：学生端长页面页签化与全局密度收紧（2026-12-26 23:27～23:55）

按用户确认的二期清单（A～F 全部）实施。范围仅前端样式与布局结构，未改后端、迁移、数据库、路由；未运行 E2E 脚本/性能基准/真实模型。

- 768px 全局补充巡检（17 路由，只读）：无页面横向滚动、表格内部滚动为 0，响应式专项从清单移除；一期页签化已顺带解决模型控制台路由表 1180～1440 内部横滚（本轮复测 0）。
- A 学生首页 `/student`（3.0→**2.3 屏**）：「单项得分与薄弱项」「教师解读报告」合并为成绩下钻双页签（等级带移入首屏页签），hero ghost 按钮/批次卡按钮改为页签切换；hero 卡与批次卡内距压缩，hero 元信息改自适应四列，页签内单项拆解行距本页局部压缩（不影响历史页/教师端）。
- B 每周复盘 `/student/growth/reviews`（2.3→**1.8 屏**）：事实卡片网格改 5 列自适应；「本周课次明细 / 复测对比 / 历史周报」合并为训练档案三页签；指标卡与文案收紧。
- C 附近运动场所 `/student/ext/venues`（2.2→**1.4 屏**）：场馆卡片客户端分页（默认 6/页，可 6/9/12，与账号页分页范式一致），搜索后回第 1 页；筛选面板内距收紧。
- D 全校分析 `/admin/analytics`（2.1→**1.6 屏**）：规则版本覆盖与模型质量改并排两列；「口径说明」改 el-collapse 默认折叠（内容仍渲染在 DOM，打印时自动展开后再 window.print）；小样本抑制空态改 compact；KPI/图表高度与工具栏内距收紧。
- E 分层报告 `/student/ext/report`（1.9→**1.9 屏**，轻量收纳，内容型页面无页签/分页空间）：AI 属性溯源网格 2→3 列、溯源块/面板内距收紧、长文行距 1.75/1.7→1.62；F7 表单列宽 360→340，心理自评 textarea 3→2 行。
- F 模型控制台收尾：无需改码——`summary-item--wide` 已有 break-all，复测 1440/768 表格内部滚动均为 0，任务关闭。
- 验证（工作目录 `frontend`，TEMP/TMP/TMPDIR 指向 `frontend/.tmp-build`；三轮全绿）：`npm run typecheck` 退出码 0（0 错误）；`npm test -- --run` 退出码 0（**26 文件 108 项全部通过**——基线由 25/103 变为 26/108，系会话间隙新增 `src/utils/__tests__/auditReason.test.ts`（5 项）既有测试，本轮未新增测试）；`npm run build` 退出码 0（Vite 6 构建成功）。
- 结果对比（1440×900 实测，证据 `docs/evidence/ui-audit/after-phase2/`）：`/student` 3.0→2.3（未达 2.2 目标，差 0.1 屏：单项拆解字典芯片与合规说明属内容下限，进一步压缩影响可读性）、`/student/growth/reviews` 2.3→1.8（达标）、`/student/ext/venues` 2.2→1.4（达标）、`/student/ext/report` 1.9→1.9（目标 1.8 未达，AI 溯源与边界说明为合规展示下限）、`/admin/analytics` 2.1→1.6（达标）、`/admin/ext/model-console` 3.6→1.0（一期已达标）。全程表格内部滚动 0。
- 范围边界与说明：分页均为客户端分页；页签内容 Element Plus 默认急渲染（无障碍测试与 DOM 断言不受影响）；`口径说明` 打印展开逻辑在 `printPage` 内 nextTick 后调用 `window.print`，导出 CSV/打印数据表逻辑未动；文案仅压缩字数、合规措辞（不构成医疗诊断、不作为评价结论、不折算完成率等）全部保留。

### 58. 全量 UI 独立复核与本地文件检查（2026-12-26 23:36～23:55，只读）

按用户「检查本地文件，检查所有ui页面」对最终代码状态做只读复核；未改任何源码/后端/迁移/数据库/路由，证据 `docs/evidence/ui-audit/recheck/`（50 张截图 + `metrics-full.json` + `README.md`）。首轮 23:36～23:39 巡检与并行二期改动（23:38～23:49）重叠，23:50～23:53 已对最终状态重跑。

- 覆盖 40 条登录后路由（补上前两轮未含的 `/teacher/batches/1|4`、analytics、`/teacher/tests/2|5`、`/admin/rules/new|1|2`、管理员 `/teacher*`）+ login/forbidden/404/重定向 + 390px 全路由 + 模型控制台 4 页签与 4 处分页交互。
- 异常项为 0：无 pageerror/console error/失败请求/可见错误告警/骨架卡死/1440 页面横向溢出/390 顶栏重叠；页签与分页交互正常；权限跳转正确。
- 发现待处理（只记录、未改）：① `/admin/rules/2` GB_2014 只读详情渲染 1004 行、6029 个禁用输入框、50,865px（56.5 屏），DCL 19.3s、整页 24.7～53.1s，建议分组/分页或摘要表；② `/admin/items` 1440 表格内部横向溢出 406px；③ `/admin/growth/foods` 1440 表格内部溢出 110px（§57「全程表格内部滚动 0」仅对 768px 成立）；④ 模型控制台「占位图与日志」页签 2.6 屏，左表溢出 128px、右表 18px；⑤ `/admin` 390px 在最近审计含 `GROWTH_CLASS_SUMMARY_SMALL_GROUP_VIEW` 时溢出 12px（`.home-grid` 1fr + 长动作码未断行），且 4 个 `ANALYTICS_*`/`GROWTH_CLASS_SUMMARY_*` 动作缺中文标签；⑥ `ACTIVE`（学生计划历史）、`DONE`（周报课次表）英文枚举残留；⑦ 次要：`/teacher/tests/5` 3.8 屏长评分页。
- 本地文件：18 个已跟踪改动（文档 5 + 前端 13）；新增未跟踪 `auditReason.ts` 与测试、证据目录，以及遗留调试物 `tests/e2e/_debug_pagination.mjs`、`tests/e2e/docs/`；`docs/progress.md` 等 6 个文件带 git skip-worktree 标记；忽略产物 `.tmp-build/.tmp-vite/dist/*.log` 等仍在盘上未清理。最终状态验证：typecheck 0、Vitest 26 文件/108 项通过、build 成功（12.74s）；未跑后端测试/E2E/性能/真实模型。

### 59. 审计页二次压缩 + 三期小项清单盘点（2026-12-26 23:56～12-27 00:12）

按用户要求压缩审计页（一期后仍 2.3 屏）并出三期小项清单。范围仅前端布局/展示层，未改后端、迁移、数据库、路由。

- 审计页二次压缩（`frontend/src/views/admin/AdminAudit.vue`）：默认每页 20→10（PAGE_SIZES 仍 10/20/50/100，筛选/条数变化回第 1 页逻辑保留）；操作人列改单行（姓名 + 登录名内联小字）；动作列保留 chip、以原生 `title` 悬浮显示原始动作码（去掉 mono 副行）；「说明 / 原因」列改「文本 + 详情」同行网格（按钮文案「查看详情」→「详情」）。1440×900 实测 **2.3→1.0 屏**（整页 900px 恰好一屏、表格内部滚动 0），证据 `docs/evidence/ui-audit/after-phase3/admin-admin_audit.png`。
- 全量复测：新增可复用测量脚本 `tests/e2e/_ui_metrics.mjs`（三角色 29 路由、1440×900，输出 scrollHeight/viewports/内部竖滚计数，可选整页截图；调试脚本，非 E2E 用例）。`after-phase3/` 存 29 张整页截图与 `metrics.json`。复测剩余 >1.5 屏：`/student` 2.4（内容下限）、`meals` 2.2、`history` 1.9、`profile` 1.9、`report` 1.9（合规展示下限）、`foods` 1.7、`analytics` 1.6、`/admin` 1.6、`plan` 1.5。
- 动作标签复核：带 CSRF 流程调用真实接口 `POST /api/v1/sessions` + `GET /admin/audit?limit=300`，动作串共 10 种，其中 `ANALYTICS_BATCH_VIEW/ANALYTICS_OVERVIEW_VIEW/ANALYTICS_SMALL_SAMPLE_VIEW/GROWTH_CLASS_SUMMARY_SMALL_GROUP_VIEW` 与 `format.ts` `AUDIT_ACTION_LABELS` 映射键一致；23:57 首轮截图 chip 显示原始码，系当时映射尚未补齐，00:01 `format.ts` 被并发修改补上 4 个标签后复测已显示中文（登录/查看小样本统计/查看全局分析总览）。
- **并发改动提示**：00:01–00:05 检测到另一会话按 §58 遗留清单修改 `format.ts`、`AdminHome.vue`、`AdminExtModelConsole.vue`、`growth.ts`、`AdminRuleEdit.vue`、`StudentGrowthPlan.vue`、`StudentGrowthReviews.vue`、`AdminItems.vue`、`AdminGrowthFoodLibrary.vue`，并将本文件 `.reason-cell` 轨道微调为 `minmax(0,1fr)`（收紧而非覆盖，本轮改动完好）；`/admin` 390px 复测溢出已消除（scrollWidth=innerWidth=390）。三期清单中相关小项标注「疑似并发处理中」，实施前需先核对最新文件状态避免重复实现。
- 验证（工作目录 `frontend`，TEMP/TMP/TMPDIR 指向 `frontend/.tmp-build`；验证窗口与并发改动有重叠，结果反映运行时刻状态）：`npm run typecheck` 退出码 0（0 错误）；`npm test -- --run` 退出码 0（**26 文件 108 项全部通过**，9.89s）；`npm run build` 退出码 0（Vite 6 构建成功 11.08s）。本轮 build 无法直接复用既有 `dist/`（清空 105 文件触发沙箱 SAFE_DELETE_BULK_CONFIRM_REQUIRED）或失败残留目录（trash 报错），输出改走全新 `--outDir .tmp-build-p3b`；`.tmp-build-phase3` 残留与 `.tmp-build`、`dist` 一样受安全删除限制，未绕过。首次未设 TEMP 时 esbuild 清理系统 Temp 报 Access denied，按既有约定设置后解决。
- 三期小项清单（待用户确认后实施）：A `/admin/rules/2` GB_2014 只读详情 56.5 屏（AdminRuleEdit 00:01:45 有并发改动，疑似处理中）；B `/student/history` 1.9→「成绩对比 / 历史记录」双页签；C `/student/growth/profile` 1.9→摘要与筛选合并、维度卡 3 列；D `meals` 2.2→外出就餐默认 8→6/页 + 推荐区收紧；E 模型控制台「占位图与日志」页签 2.6 屏（console 00:01:27 有并发改动）；F `/admin/items` 1440 表格内溢出 406px（00:04:17 有并发改动）；G `foods` 1440 内溢出 110px（00:05:41 有并发改动）；H `/student` 2.4 可选两列聚焦；I `/admin`/`analytics` 1.6 可选收紧；审计动作标签、390px 溢出、ACTIVE/DONE 枚举三项已由并发会话完成或验证。

### 60. 三期 B/C/D 实施：history 页签化、profile/meals 收紧（2026-12-27 00:06～00:16）

用户从三期清单确认按「B/C/D 实施」范围执行（A/E/F/G 疑似并发会话处理中，H/I 暂缓）。范围仅前端布局与样式，未改后端、迁移、数据库、路由；未运行 E2E 脚本/性能基准/真实模型。

- B `/student/history`（1.9→**1.0 屏**）：`StudentHistory.vue` 改「成绩对比 / 可比趋势 / 全部记录」三页签（`el-tabs`，默认成绩对比），两次成绩对比选择器常驻页签上方（对趋势基准仍可切换）；结果卡+逐项对比在首签、趋势卡独立成签（各自保留加载/错误守卫）、历史记录列表成签；仅一条记录时只剩「全部记录」签。页签内容默认急渲染，既有 `StudentHistory.test.ts` 3 项文本/组件断言无需改动即通过。
- C `/student/growth/profile`（1.9→**1.6 屏**，目标 1.5 未达差 0.1，合规说明文字与维度卡内容为下限）：批次选择器并入摘要卡右侧（`summary-card__switch`，tests>1 时显示）；删除独立筛选条与「身体形态」整块，「身体形态」维度并入「相对优势 / 可关注薄弱 / 身体形态」三列（1240px 以下降两列、960px 以下单列）；变化对比表 `el-table size="small"`；维度卡内距 `--space-4`→`--space-3`、排名列表行距收紧、notice 行高 1.7→1.6。
- D `/student/growth/meals`（2.2→**1.8 屏**）：外出就餐卡片分页默认 8→6（`OUTSIDE_PAGE_SIZES` 改 [6,12,24]，筛选变化回第 1 页逻辑保留）；卡片内距 12→11、行距 1.6→1.5、列表间距 12→8。
- 全量复测（`tests/e2e/_ui_metrics.mjs`，29 路由 1440×900）：上述三页指标如上，表格内部竖滚 0；截图与 `metrics.json` 已更新至 `docs/evidence/ui-audit/after-phase3/`。
- 验证（工作目录 `frontend`，TEMP/TMP/TMPDIR 指向 `frontend/.tmp-build`）：`npm run typecheck` 退出码 0（0 错误）；`npm test -- --run` 退出码 0（**27 文件 115 项全部通过**；基线由 26/108 变为 27/115 系并发会话 00:07～00:10 扩充 `format.test.ts`/`growth.test.ts`/`auditReason.test.ts`，本轮未新增测试）；`npm run build` 退出码 0（Vite 6 构建成功 10.99s，输出 `--outDir .tmp-build-p3c`）。既有 `dist/` 清空（105 文件）触发沙箱 SAFE_DELETE_BULK_CONFIRM_REQUIRED、`.tmp-build-p3b` 等临时目录清理同样被拦，均未绕过。
- 说明与边界：并发会话于 00:07～00:10 继续改测试文件，本轮验证结果反映运行时刻的代码状态；A/E/F/G 三项（rules 详情 56.5 屏、控制台日志页签、items/foods 表格内溢出）仍以并发会话产出为准，需在其完成后另行复核，本轮未重复实施；分页均为客户端分页。

### 59. 第三阶段 UI 问题修复（2026-12-26 23:58～2026-12-27 00:20）

按用户「修复ui界面有问题的地方」逐项修复 §58 记录的 6 项问题；范围限于前端页面/样式/工具函数与测试，未改后端、迁移、数据库、路由。

- `AdminRuleEdit.vue`：规则行客户端分页（默认 20 条/页，可 20/50/100；`pagedRows` + 真实下标删除 + 新增行定位末页 + 载入/保存联动）。`/admin/rules/2` 由 1004 行/6029 输入框/50,865px（56.5 屏）/表格就绪 18.0s → 20 行/127 输入框/2,695px（3.0 屏）/0.5s；全量访问 24.7～53.1s → 3.4s。
- `AdminItems.vue`：合并「单位 / 精度」「适用人群（性别+学段两行）」，重排列宽（编码 152 不换行、来源/说明省略号+悬浮提示）；1440 表格内部溢出 406px → 0。
- `AdminGrowthFoodLibrary.vue`：9 列 min-width 收紧为 130/76/184/128/126/84/68/112/72（合计 980）；1440 表格内部溢出 110px → 0。
- `AdminExtModelConsole.vue`：切换日志改 4 列（时间/类型合并、变更列合并）、AI 审计表收窄列宽、两表 `max-height=320` 内部滚动；「占位图与日志」页签 2.6 → 1.4 屏，左表溢出 128 → 0、右表 18 → 0。
- `AdminHome.vue`：≤1000px `.home-grid` 改 `minmax(0,1fr)`，审计标题/说明 `overflow-wrap:anywhere`；390px 注入 `GROWTH_CLASS_SUMMARY_SMALL_GROUP_VIEW` 后溢出 12 → 0。
- `utils/format.ts`：`AUDIT_ACTION_LABELS` 补齐 31 项（`ANALYTICS_*` 3 项、`GROWTH_*` 25 项、`FEATURE_FLAG_CHANGE`、`MODEL_ROUTE_SWITCH`、`USER_PROFILE_UPDATE`；映射表共 66 项）；`/admin` 与 `/admin/audit` 不再出现英文动作码。
- `utils/growth.ts` + `StudentGrowthPlan.vue` + `StudentGrowthReviews.vue`：新增 `planStatusLabel` / `outcomeLabel`，历史计划 `ACTIVE`→「执行中」、课次打卡 `DONE`→「已完成」。
- 验证：`npm run typecheck` 0；`npm test -- --run` 27 文件 111 项全通过（新增 format 标签断言 + `growth.test.ts` 2 项）；`npm run build` 成功（11.48s）。
- 全量复验（证据 `docs/evidence/ui-audit/after-fix/`：50 图 + `metrics-full.json` + `README.md`）：40 条登录路由 + 公开/权限 + 390px 全路由 + 页签/分页交互，10 类异常计数全部为 0（含 `tableOverflow1440: 0`、`narrowOverflowOrOverlap: 0`）。
- 未改项：`/teacher/tests/5` 仍 3.8 屏（多项目评分长表单，属内容结构）；`frontend/index.html` 防 FOUC 背景色字面量保留（注释已说明与令牌一致）。

### 60. UI 修复变更说明整理（2026-12-27 00:14～00:16）

按用户「把这次修复整理成一份变更说明，方便同步给开发」新增 `docs/UI问题修复变更说明_2026-12-27.md`：含可转发摘要、6 项问题对照、9 个源文件 + 2 个测试文件的逐文件改动（含行为影响与开发注意）、验证数据、回归/联调注意（`.rules-table tbody tr` 仅当前页、`/admin/items` 与模型控制台日志表表头变化、新增枚举的维护约定）、未处理项与证据索引。仅文档新增，未改任何源码。

- 同步校正三处口径：审计动作新增标签实为 **31 项**（映射表共 66 项，非 34）；`AdminGrowthFoodLibrary.vue` 当前 9 列 min-width 合计 **980px**（130/76/184/128/126/84/68/112/72，非 1166）；规则分页栏在 `rows.length > 20` 时显示。已回改 `docs/evidence/ui-audit/after-fix/README.md` 与本文件「第三阶段 UI 问题修复」对应三处。

### 61. 附近运动场所分页能力与 limit 默认值调整（2026-12-27 00:22～00:34）

按用户要求：`limit`（每页条数）默认值改为 20，并新增分页能力（`page`/`offset`），返回分页信息，处理缺省/非法/边界值，保持旧接口风格兼容。

- 后端 `AmapVenueService`：`SearchRequest` 增 `page`/`offset`；`limit` 语义=每页条数（默认走 `ext-v2.amap.max-results=20`，校验 1~50）；新增 `PageInfo(page,pageSize,total,totalPages,hasNext,hasPrev)` 并作为 `SearchResult.page` 追加返回；`normalizePage`（page 优先于 offset，offset 按 `offset/pageSize+1` 换算，`MAX_PAGE=1000`，非法返回 422 `INVALID_PAGE`/`INVALID_OFFSET`）；实时与缓存降级两条路径都按页切片，`total` 实时取高德 `count`、缺省时回退 `(page-1)*pageSize+items.size()`，缓存路径 `total=匹配缓存行数`。
- 后端 `AmapClient`：`searchAround` 改为返回 `SearchPage(items,total)`，支持 `page`/`pageSize`；高德单页 ≤25，`pageSize>25` 时按 2 页组装并裁剪；`parseResponse` 解析高德 `count`（无 count 返回 -1）；保留 `page_size`/`page_num`/`show_fields`/`sortrule` 风格。
- 后端 `ExtVenueController`：新增 `page`、`offset` 可选参数。
- 前端 `api/ext.ts`：`VenueSearchRequest` 增 `page`/`offset`；新增 `VenuePageInfo`；`VenueSearchResult.page` 必填。
- 前端 `StudentExtVenues.vue`：`form.limit` 默认 12→20、标签「返回条数」→「每页条数」；由客户端分页改为服务端分页（`page` + `:total`/`:page-size`，`@current-change`/`@size-change` 触发 `load()`，搜索与换页/换条数区分）；结果统计改为显示 `page.total`；空态仅当 `total===0` 时显示。
- 测试：`ExtV2IntegrationTest` 增 `page` 字段断言（page/pageSize/total/totalPages/hasNext/hasPrev）、缺省 limit 回落 20、`page=0`→422 `INVALID_PAGE`、`offset=-1`→422 `INVALID_OFFSET`。
- 验证：前端 `typecheck` 0、Vitest 27 文件 115 项全通过、`build` 成功（11.69s）。后端 `mvnw compile` 当前被另一会话未写完的后端文件阻塞（`NotificationDtos/UserImportDtos/NotificationService/UserAdminService` 等，00:26～00:29 仍在改动），报错全部指向这些文件与 Lombok 级联，**本次改动的 ext/* 文件 0 报错**；待其完成后需重跑 `./mvnw verify`。

### 62. 功能补齐批次（EXAM-04/05/07、AUD-10、FR-06 R10、AUD-08）+ 交付后 UI 质检（2026-12-27）

按用户「继续实现计划书功能清单中尚未完成的其他功能」要求，依据 `docs/需求实现文档.md` 与 `docs/未完成功能需求与实现路线.md` 界定范围：实施 EXAM-04 站内通知中心、EXAM-07 账号 CSV 批量导入、EXAM-05 国标上报样例导出、AUD-10 管理端免测/批次总览、FR-06 R10 ECharts 按需引入、AUD-08 旧文案巡检；EXAM-01/02/03/06 方案B、AI-01/04/05/07、RES/OPS/SEC 系列属决策 gated 项（须导师/校方裁决），本轮不实施。

**后端（Spring Boot，V13→V14）**
- 新增 `V14__notifications.sql`：`notifications` 表（user_id FK CASCADE、type CHECK 约束、read_at、双索引），业务表增至 **39 张**。
- 通知中心（EXAM-04）：`Notification`/`NotificationMapper`/`NotificationService`/`NotificationController` + 4 个 DTO 文件；`notify()` 非 @Transactional、内部吞异常仅 log.warn（写失败不影响发布/审核主流程）；`TestService`（补测创建 MAKEUP 通知、报告发布 REPORT_PUBLISHED）、`ExemptionService`（免测审核 EXEMPTION_REVIEWED）接入。API：GET `/notifications`、GET `/notifications/unread-count`、POST `/notifications/{id}/read`（仅本人未读可标记，幂等）、POST `/notifications/read-all`。
- 账号 CSV 批量导入（EXAM-07）：`UserAdminService` 增 `previewImport`/`importUsers`（单文件 ≤500 行；表头自动识别；文件内重复与库内已有登录名检测经 `UserMapper.findExistingLogins` 单次 IN 查询防 N+1；非学生填性别/年级报错；密码 8~72、角色/性别/年级枚举校验；导入跳过无效行）；API：POST `/admin/users/import/preview`、POST `/admin/users/import`（USER_IMPORT 审计）。
- 国标上报样例导出（EXAM-05）：`NationalExportMapper`/`NationalExportService`/`NationalExportController`；CSV（BOM+\r\n+引号转义），列含学号/姓名/性别年级中文/分组/类别/修订/总分/等级/各项目值+单位/缺测标注/规则版本/生成时间；告警（演示规则、性别年级缺失、未发布数、免测数、空批次）；scopeNote 明确「样例格式非官方口径」；API：GET `/admin/batches/{batchId}/national-export`（ADMIN）。
- Controller 总数 26，唯一路径 **147 条**（+7）。

**前端（Vue 3 + Element Plus，全令牌）**
- `NotificationCenter.vue`（三角色共用）：未读点/类型 tag/时间/内容/前往查看，点击标记已读+跳转；`/notifications` 路由（hideInMenu）。
- `AdminOpsOverview.vue`（`/admin/overview`）：免测总览（状态筛选 + 客户端分页）+ 批次只读列表 + 上报导出弹窗（scopeNote el-alert + 告警列表 + Blob 下载）；ADMIN 菜单入口「免测与批次总览」。
- `AppLayout.vue`：顶栏铃铛（`getUnreadCount`，badge>99 显示 99+，onMounted + watch route.fullPath 刷新）。
- `AdminUsers.vue`：批量导入对话框（模板示例 + 两阶段：预检表格行级错误 → 导入有效行）。
- R10：`EChart.vue` 改按需注册（echarts/core + BarChart/LineChart + Grid/Legend/MarkLine/Tooltip + CanvasRenderer）；analytics chunk **1021K → 516K（−505K，减半）**。
- AUD-08：`StudentGrowthConsents.vue`/`api/growth.ts` 旧文案「食堂搭配」→「食堂选餐」。
- `api/notification.ts` 新增；`api/admin.ts` 追加 4 组接口。

**验证**
- 后端：新增 `NotificationImportExportIntegrationTest` 4 项（通知隔离/幂等/匿名 401；补测+免测审核触发通知；导入预检 6 行逐类错误 + 导入跳过无效行 + 导入账号可登录 + 审计；导出 403/BOM/表头/缺测/告警/审计）；`./mvnw verify` **17 测试类 155 项**（§61 记录的编译阻塞已消除；仅 `GrowthIntegrationTest` 2 项失败系既有时间边界脆弱性：due 统计口径 `sessionDate<=today` + 测试硬编码 WEEK=2026-12-21，跨午夜进入周日 12-27 后 12-27 课次计入 due，与本次改动无关，排除该类复跑 137/137 全绿）。
- 前端：typecheck 0 错误；Vitest **29 文件 124 项全部通过**（新增 `NotificationCenter.test.ts` 4 项、`AdminOpsOverview.test.ts` 4 项，EChart mock 迁移 echarts/core）；build 成功（.tmp-build-feat，11.5s）。
- 真实环境冒烟（18080/5173）：4 个新端点全通（notifications 空态、unread-count 0、export 2 行 2 告警 CSV 表头正确、import preview 重复行识别正确且不落库）。
- UI 质检：静态扫描（印刷特例色值保留、var() fallback 无运行时风险）+ 动态巡检（`tests/e2e/_qa_scan.mjs` 三角色 33 路由 × 2 视口 = 66 次测量）：横向溢出 **0**、真实 JS 异常 **0**（66 条 401 为登录 bootstrap 预期网络日志）；新页 `/admin/overview` 1440 1.07 屏/390 1.23 屏、`/notifications` 全部 1.0 屏。证据 `docs/evidence/ui-audit/after-features/`（metrics.json + README + 2 张整页截图）。
- 观察项：`/student/ext/venues` 1440 下 3.4 屏，系外部图片加载时序导致高度波动，无溢出无报错，不修复。

### 63. 五项 AUD 最终全量回归（2026-12-27 01:27，Asia/Shanghai）

V14 / 39 张业务表，后端 17 类 155 项、前端 29 文件 124 项全通过，类型检查与生产构建成功。 Maven 42.921 s，vue-tsc 8.84 s，Vitest 10.63 s，Vite 10.27 s。已复核 GB_2014 共 8 组 1004 条规则。

[回归前归档](regression/20261227-0122/before.zip) 含全部 368 个证据文件（334 张 PNG）、两份原始记录及两个 AUD 脚本，372 项已逐一核对 [SHA-256](regression/20261227-0122/sha256.csv)。回归后 368 个证据原件哈希均未变化。归档 SHA-256 为 `336F949C15081DC5507E0FC2D47D46B7B0A29528482CA8E05FF8CCF48D9D8157`。

回归前测试库已无 aud03mock 输出、扩展审计行或 MODEL_ROUTE_SWITCH 记录。可追溯证据为 [原审计摘要](evidence/aud03-local/audit.json)、截图与历史记录。另存 [回归前在库审计索引](regression/20261227-0122/before-audit.tsv)，只保留事件编号、操作、对象类型和时间，不能据此恢复原始审计行。

首轮 Maven 155 项中 6 项失败，0 错误、0 跳过，耗时 53.846 s。GrowthIntegrationTest 的应用时钟已固定到 12 月 25 日，过期预览夹具仍按数据库 NOW() 减 5 分钟，导致预览被错误确认并影响后续用例。改用注入的 Clock 生成过期时间并断言恰好更新一行。原 409 PREVIEW_EXPIRED 断言保留。首轮前端 124 项通过，但出现 3 条 el-icon 未注册警告。ReportPanel.test.ts 与 ScoreBreakdown.test.ts 显式注册 ElIcon 后重跑，警告消失。只修改这三个测试文件，无业务代码、依赖或迁移变动。

本次未重跑浏览器 E2E、外部模型或性能基准。p95 329.9 ms 仅为历史值。 [测试摘要](regression/20261227-0122/results.txt)

待办包括 RES-01 至少 30 组人工核算、RES-02 20 份双评、完整 browser_flow.mjs 和 A17 键盘、读屏、灰度及物理打印验收。导师或校方需裁决 EXAM-06 模板治理、AI-01 复核门控、AI-07 历史复算、EXAM-01 封存与纠错，以及 AUD-06 免测审核权限与审计载荷保留期。FR-06 跨批次趋势、多班比较、性别维度和官方上报模板仍待后续处理。 [测试记录 §43](test-record.md)

### 64. RES-01 核算表准备（2026-12-27 01:34，Asia/Shanghai）

已归档[双人人工核算表](evidence/rule-audit-30.xlsx)，含原计划 32 例及 3 例独立补测。沿用 V14、39 张业务表和 GB_2014 v1 的 8 组 1004 条规则。隔离库只读试算得到 33 例分数与 2 例异常，见[测试记录 §44](test-record.md)。C09、C10 规范后同档，跨档对照用 C11。未改评分规则或迁移。

RES-01 仍待双人独立核算。当前签核 0 例，尚无人工一致率。协调人应保留空白原件，分别收回两份带签字时间的独立结果，再对照系统快照登记差异、复核并归档。

### 65. RES-02 双评材料准备（2026-12-27 01:38，Asia/Shanghai）

已按基础报告方案准备 20 份虚构档案和对应固定模板报告，覆盖 GB_2014 v1 全部 8 组。见[工作簿](evidence/res02-review.xlsx)、[冻结样本](evidence/res02-samples.json)及[测试记录 §45](test-record.md)。未修改业务代码、数据库或迁移。

正式实验仍待执行。协调人须按同一批冻结事实生成并核实 20 份通过校验的真实 MODEL 报告，单列失败回退。配齐后按现有盲号向两人分别提供评分标准、报告样本、事实与建议及本人评价页。收回独立签核原件后再汇总差异、复核和记录脱敏结论。当前没有人工评分或签字。

### 66. H-02 完整 `browser_flow.mjs` 回归（2026-12-27 02:00～02:04，Asia/Shanghai）

按交接总表 §2.1 H-02 与 `docs/需求实现文档.md` §6.5 第③项执行完整浏览器回归。运行环境：JDK 17.0.17 后端 `18080`、前端 `5173`、项目隔离 MySQL `3307`；全新 `health_check` 空库经后端 Flyway V1～V14 初始化，再由 `scripts/seed_demo_flow.py` 通过真实 HTTP 写入虚构演示数据。未改业务代码、迁移、评分规则或数据口径，未调用真实外部模型；DEMO 规则、报告回退与演示数据仍按“模拟/样例”口径标识。

- **脚本适配**：`tests/e2e/browser_flow.mjs` 按 12-26 UI 改版更新断言入口，保留原有 25 步覆盖：① 学生首页报告从内联改为「教师解读报告」页签，点击「阅读解读报告」后校验固定模板引用事实；② 历史页拆为「成绩对比 / 可比趋势 / 全部记录」页签，分别校验可比性、趋势图和详情抽屉；③ 教师首页批次按钮文案由「进入批次」改为「进入成绩登记」。新增 `10b-student-report.png`、`11b-student-history-trend.png` 两张证据截图。
- **执行顺序**：备份演示库（`.runtime/h02-backup-20261227-015929/health_check-before.sql` 与 `evidence/`）→ 停止旧后端（JDK 25 实例）→ `DROP/CREATE DATABASE health_check` → JDK 17 启动后端（Flyway 成功应用 14 个迁移）→ `python scripts/seed_demo_flow.py --base http://127.0.0.1:18080` → `HC_FRONTEND=http://127.0.0.1:5173 node tests/e2e/browser_flow.mjs`。
- **实测结果**：退出码 **0**；**通过步骤 25 项**；浏览器控制台/页面无未预期错误。日志见 [`docs/evidence/browser-flow-latest.log`](evidence/browser-flow-latest.log)。本轮写/重生成 30 张截图（25 张内容更新、2 张新增、3 张字节不变）；`docs/evidence/res02-live/` 与 `tests/e2e/docs/` 为并行会话产物，未纳入本轮 H-02。
- **边界与待办**：本次运行对应当前工作区（commit `a3b0ba9` + 并行会话未提交的 `AppLayout.vue`/`EChart.vue`/`main.css` 改动），属当前工作区实测，不替代最终代码冻结后的复跑。**H-04c 补注（2026-12-27）**：§66 的 30 张截图与 `browser-flow-latest.log` 为更名前（FitInsight）旧品牌；post-freeze 工作区前端 32 文件 138 项、品牌 FitInsight，尚未重跑 `browser_flow`；待 H-04c 最终冻结。25 步脚本仍不新增对 V14 通知、账号 CSV 导入、国标样例导出、GB_2014 页面等新入口的浏览器断言；这些已有自动化/定向证据，不能写成 `browser_flow` 已覆盖。`docs/regression/20261227-0122` 是 01:27 回归前的证据归档，H-02 后相关截图已刷新。H-03 全量数字统一仍需在最终代码/测试冻结后执行。

### 67. 品牌更名为 FitInsight（2026-12-27，Asia/Shanghai）

> **编号说明**：H-03 文档统一为本文件 §68（原误写为 §67，与品牌更名重号，H-03 收尾时统一重编号；所有“§68/H-03”引用以此为准）。

按用户确认，将产品品牌从“体测析”统一改为纯英文主品牌 **FitInsight**；正式论文题目《基于大模型的体质健康测试系统设计与实现》保持不变，中文“高校体质健康测试成绩记录、评分与解读”保留为功能说明副标题。

- 前端品牌位：`AppLogo.vue`、`LoginView.vue`（h1）、`router/index.ts`（页面标题后缀）、`frontend/index.html`（title/meta）、`AppLayout.vue` 侧栏页脚、`main.css` 注释。
- 文档与测试：README、`docs/` 中含旧品牌的项目/设计/进度/交接/需求文档同步替换；`tests/e2e/browser_flow.mjs` 登录页品牌断言改为 `FitInsight`。
- 论文图形：图 2-1 的 Mermaid 源、SVG 与 PNG 已更新并重新导出（PNG 1860×2910，由更新后的 SVG 以 3× 导出）；图题/图号不变。
- 历史证据：`docs/evidence/` 下既有截图/归档中的旧品牌未重拍（历史时点证据）；`docs/evidence/all-pages/index.html` 与 UI 审计 metrics 仍保留旧品牌字样。
- 验证：`npm run typecheck` 0 错误；Vitest **32 文件/138 项通过**（当前工作区并发新增测试后）；`npm run build` 成功；临时 Vite 5175 上登录页 `title=登录 · FitInsight`、`h1=FitInsight`、品牌文字 `FitInsight` 已核验（该临时端口因 CSRF/Origin 限制未完成登录，仅验证品牌展示）。
- 本次未改后端、API、路由路径、数据库、评分算法；未提交/推送，等待与其余并发改动统一分组提交。
- **H-04c 待收口（不属 `bcbde21` 冻结基线）**：post-freeze 工作区前端 **32 文件 138 项**（29/124 + NotificationPanel/AdminItems/AdminRules/format 新增 14 项）、品牌 FitInsight、新增公告弹层/约束说明弹窗；**H-02 期间 30 张截图与 `browser-flow-latest.log` 为更名前旧品牌、尚未重跑**；性能最新 02:21 报告 worst 469.009 ms（含并行负载；`analytics-perf-5000.md` 已同步 469.0）。以上均待 H-04c 最终冻结，不得写成最终基线（正式冻结 commit 仍 `bcbde21`）。

**H-04c 审计（integrator，02:36）**：post-freeze 外部改动自洽；当前工作区前端 32 文件 138 项、typecheck/build 通过；新增公告弹层/品牌 FitInsight/约束说明弹窗；H-02 的 30 张截图与 browser-flow 日志为更名前旧品牌、尚未重跑；性能最新 02:21 报告 worst 469.009 ms（含并行负载），398.5 ms 为 `bcbde21` 冻结时点独立日志，329.9 ms 历史，报告 md 已同步 469.0；正式冻结 commit 仍 `bcbde21`，H-04c 未提交。**以上均不作最终基线。**


### 68. H-03 全量文档数字与证据时点统一（2026-12-27 02:37，Asia/Shanghai；仅文档）

按 task-2/H-03 执行全量文档数字、状态与证据时点统一；**未改代码、迁移、测试、证据文件或论文图形，未运行 Maven/Vitest/构建/浏览器/性能/真实模型，未提交**。冻结时点为 commit `bcbde21`（2026-12-27 02:18:06，49 files）；**不是最终工作区冻结**：post-freeze 并行会话有未提交改动（`AdminItems.vue`、`AdminRules.vue`、`AppLayout.vue`、`NotificationPanel.vue`、`format.ts` 等；性能 02:21 重跑 469.009 ms 的 `analytics-perf-5000.{json,md}`；EXAM-04 公告弹层新需求、品牌名 FitInsight、图 2-1 等），待 H-04c 复核，不代表最终冻结基线。

**统一后的冻结时点基线（详见 `docs/需求实现文档.md` §1/§7.3、`docs/test-record.md` §47）**
- 规模：V1～V14 / 39 张业务表 / 26 Controller / 147 条唯一路径（146 映射注解）/ `views` 41 个 `.vue`（38 页面 + 3 嵌入组件）。
- 后端：17 类 155 项（H-01 01:25:21，42.921 s；H-04b 冻结前 02:14:03，46.876 s，隔离库 `health_check_test_h01`，`taskH-backend-full.log`）。
- 前端：29 文件 124 项 + typecheck/build（H-04b 冻结前 24.9 s / 31.4 s / 17.0 s，`docs/regression/20261227-0214/results.txt`）；**post-freeze 工作区为 32 文件 138 项（含 NotificationPanel/AdminItems/AdminRules/format 新增 14 项），typecheck/build 通过；待 H-04c**。
- 浏览器：`browser_flow.mjs` 25/25（2026-12-27 02:04；`docs/evidence/browser-flow-latest.log` 已入库）；**边界**：传统主链路，未新增 V14 通知/账号导入/样例导出/GB_2014 新入口断言；H-04b 未重跑；**H-02 的 30 张截图与日志为更名前旧品牌；post-freeze 工作区尚未重跑，待 H-04c**。
- 性能：冻结时点证据为 00:53 独立日志 worst p95 398.5 ms（`taskF-backend-test2.log`，已入库；未更新落盘报告）；329.9 ms 为冻结提交内 12-26 01:25 历史报告；post-freeze 02:21 报告 worst 469.009 ms（含并行负载；工作区 `analytics-perf-5000.{json,md}` 已同步 469.0）未提交、待 H-04c，不作冻结基线。
- 证据：`bcbde21` 时 `git ls-files docs/evidence` = **374**；`docs/regression/20261227-0122`、`docs/regression/20261227-0214` 与关键日志已 `git add -f` 入库；`.gitignore` 未改；`res02-live/`、`tests/e2e/docs/`、`docs/evidence/a17/`、task-4 新文件等未纳入冻结基线。
- 人工/边界：RES-01 工作簿 35 例（C01～C32 + S01～S03），人工签核 0 例；RES-02 基线套缺 20 MODEL、`res02-live/` 20 份未入库/权威套未定、人工双评 0 组；A17 仍部分（物理打印/PDF、真实读屏、灰度、键盘全程、200%/跨浏览器未闭环；task-3 后续产出不写成已验收）；EXAM-01/06 方案 B、AI-01/04/05/07 等决策项未实施（AI-01 如需新迁移应为 V15+）；V14/GB 新入口未进 browser_flow。

**本轮文档改动（仅文档；未改代码/测试/证据/图；未提交，由 lead/integrator 统一提交）**
- 核心：`README.md`、`docs/需求实现文档.md`、`docs/未完成功能需求与实现路线.md`、`docs/FR-06_未完成功能需求与验收.md`、`docs/功能检查与不足点清单.md`、`docs/test-record.md`、`docs/论文图形集.md`、`docs/AI交接_未完成子任务清单_2026-12-27.md`；
- 辅助：`docs/demo-script.md`、`docs/deployment.md`、`docs/architecture.md`、`docs/api.md`、`docs/04_综合提升平台AI提示词.md`、`docs/report-comparison-plan.md`、`docs/fr06_execution_plan.md`、`docs/需求分析.md`、`docs/growth-delivery.md`、`docs/可行性研究与同类系统功能差距分析.md`、`docs/功能实现调研与需求分析及图形可视化优化研究.md`、`docs/UI问题修复变更说明_2026-12-27.md`、`docs/audit/2026-12-26-project-gaps.md`、`docs/audit/2026-12-26-fr06-docs.md`、`docs/开题口径与剩余缺口深度调研分析.md`、`docs/剩余缺口落地影响面与RES-01用例计划.md`；
- 记录：§67（品牌更名）与本节（§68）、`docs/test-record.md` §47；历史章节（progress §1～§66、test-record §1～§46、功能检查 20:33 快照、历史稿/审计）保留并加历史时点说明；图 3-1 未重画，标时点并列入重绘/图注待办；`docs/evidence/**`、`docs/assets/thesis-figures/**` 未由 H-03 修改。

**验收与残留**
- grep 核验：旧数字/旧状态只余历史章节/历史快照/历史稿/审计/图 3-1 时点说明/图内文字；`30 组` 仅任务书/历史目标与“至少 30 组”要求（工作簿 35 例）及历史记录；`V1～V13/38 表/140 路径` 仅图 3-1、历史章节/历史稿/审计/开题历史对比；`无 Git 仓库` 仅历史可行性稿（已带历史横幅）；AI-01 的 V14 迁移表述已改 V15+。
- 未纳入/后续：`res02-live/`、`tests/e2e/docs/`、`docs/evidence/a17/`、task-4 新文件、post-freeze 代码/性能/品牌/图 2-1 与 EXAM-04 公告弹层；H-04c 收口；task-3/task-4 产出合入；最终论文/答辩稿与 W5 其余图形；决策门控项。

### 69. EXAM-04 公告中心弹层与公告详情（交互升级，2026-12-27 02:24～02:41，Asia/Shanghai）

按用户指定与 `docs/需求实现文档.md` §2.6.1 的 N1～N9 实现「顶栏公告红点 → 公告列表弹层 → 公告详情弹窗」。**仅改前端**：未改后端接口、数据库迁移、路由、`/notifications` 页面既有行为与 4 个通知 API 契约；未新增通知类型或公告后台；未触碰并行会话改动，未提交/推送。

**改动文件**
- 新增 `frontend/src/components/NotificationPanel.vue`：公告列表弹层、公告详情弹窗、每次打开重新 `listNotifications(50)`、头部未读数/全部已读/关闭、骨架/空/错误重试、未读行、标记已读、前往查看（仅站内相对链接）、`unread-change` 即时同步与焦点管理。
- 修改 `frontend/src/layouts/AppLayout.vue`：铃铛由数字角标改为纯色红点；点击铃铛打开公告弹层而非跳转；统一维护未读数，关闭后焦点回到铃铛；底部「查看全部通知」进入 `/notifications`。
- 修改 `frontend/src/utils/format.ts`：新增 `formatRelativeTime`（刚刚/分钟/小时/天，空或非法日期 `—`）与 `formatDateTimeSeconds`（本地时间 `YYYY/MM/DD HH:mm:ss`）。
- 测试：新增 `frontend/src/components/__tests__/NotificationPanel.test.ts`（10 项）；`frontend/src/utils/__tests__/format.test.ts` +2 项；未改 `NotificationCenter.test.ts`（原有 4 项通过）。未改 `api/notification.ts`。
- 文档：本文件 §69；`docs/需求实现文档.md` §2.6.1 勾验状态、EXAM-04/G8 相关状态与实现落点。未新增 `tests/e2e` 脚本或 `docs/evidence` 归档；浏览器临时截图在 `.runtime/notice-check/`（本地，不提交）。

**实现要点**
- 铃铛：`unreadCount > 0` 才显示 8px 纯色红点（1px 卡片底色描边），无未读隐藏且不显示数字 0；`aria-label` 含未读数，`title` 保留。
- 列表：600px 居中、`max-width: calc(100vw - 32px)`、`max-height: 72vh`；头部 36px 主色浅底铃铛方块、标题「公告」、「N 未读」、全部已读、关闭；行内未读/已读图标、标题单行省略、相对时间、未读胶囊、箭头；未读浅主色底 + 2px 主色左竖条，已读白底；支持内部滚动。
- 详情：540px；未读/已读图标与胶囊、20px 标题、`相对时间 · YYYY/MM/DD HH:mm:ss`、类型、正文保留换行与 `overflow-wrap:anywhere`、无内容兜底「暂无详细内容」；未读主按钮「标记已读」，已读且站内合法 link 显示「前往查看」，否则禁用「已读」。
- 状态同步：行点击不自动已读；标记已读调用一次 `markNotificationRead(id)` 后更新行、详情、未读数与红点；全部已读成功置全部已读、未读归零、按钮禁用并提示「已标记 N 条通知为已读」，失败提示且状态不变；仅允许 `/` 开头且非 `//` 的站内链接。
- 视觉/可访问性：全部使用 `main.css` 令牌（松绿主色、危险红、`--radius-sm/md/lg`、`--shadow-popover`，无渐变/毛玻璃/硬编码十六进制或 rgba）；图标仅 `@element-plus/icons-vue`；行/按钮为原生 button，支持 Enter/Space；`prefers-reduced-motion` 下关闭本组件过渡；关闭后焦点回铃铛；弹窗 `role="dialog"` 由 `el-dialog` 提供。

**验证**
- `npm run typecheck`：退出码 0。
- `npm test -- --run`：**32 文件 138 项全部通过**（本项新增 `NotificationPanel` 10 项、`format` +2 项；既有 `NotificationCenter` 4 项保持通过；另含并行会话的 `AdminItems`/`AdminRules` 测试）；日志 `.runtime/notice-vitest-final.log`。
- `npm run build`：成功（约 9.10 s）；日志 `.runtime/notice-build-final.log`。
- 浏览器实测（无头 Edge；当前 FitInsight 5173 工作区；通知 API 用 Playwright 路由拦截 mock，仅真实登录，未写演示库）：1440/1100/768/390 四视口页面横向溢出均 0；弹层宽 600/600/600/358、详情宽 540/540/540/358；弹层 `max-height` 随 72vh 为 720/648/648/607.68px；12 条列表在 1440×800 下列表体 `clientHeight=460 < scrollHeight=779`、390×700 下 `388 < 779`（内部滚动）；长连续字符正文 `scrollWidth-clientWidth=0` 且换行保留；Tab 顺序含「全部已读」、关闭、列表行且均在 dialog 内，详情内可达操作按钮；Enter 打开、ESC 关闭、关闭后 `document.activeElement` 回到 `.topbar__bell`；标记已读后 `readCalls=1`、未读 2→1、详情/行/铃铛同步且焦点落到「前往查看」；全部已读后未读 0、红点消失、按钮禁用、焦点落到关闭；底部「查看全部通知」进入 `/notifications`；页面无 JS 异常。
- 原 Vite 5173 曾因 esbuild service 停止而 500，本轮验证前重启了 5173（未改端口/配置）；验证结束后保留运行。上述浏览器验证为 mock 通知响应，不能替代真实数据/真实外部渠道验收。

**边界与待办**
- 本次改动属 `bcbde21` 冻结时点之后的 post-freeze 工作区，尚未提交；与品牌 FitInsight、AdminItems/AdminRules、约束说明弹窗等并行改动一起待 **H-04c** 收口。final 冻结时应重新跑受影响回归并决定是否重跑 H-02/浏览器证据。
- 未新增 E2E 脚本或 `docs/evidence` 归档；浏览器截图仅在本地 `.runtime/notice-check/`。外部短信/微信/邮件、公告后台发布/编辑、富文本/Markdown、通知删除、未读轮询/WebSocket、通知类型与 API 契约变更均未做（明确不做）。
- 仍待用户/校方确认的既有决策门控项（EXAM-06、AI-01、AI-07、EXAM-01、AI-09、FR-06 R08/R09）与本项无关，状态不变。

### 70. 项目字典内容区：右侧详情抽屉与长文本滚动（2026-12-27，Asia/Shanghai）

- frontend/src/views/admin/AdminItems.vue：操作列新增“详情”入口（保留“编辑”），新增右侧 el-drawer 项目详情（方向 rtl，大小 min(560px, 96vw)）；分组展示项目编码/名称/分类/单位与精度/值类型/方向/性别/学段/顺序、标准来源与说明；长文本完整换行显示，不再依赖表格单元格省略。
- 滚动：详情内容区 .item-drawer__body 使用 max-height: calc(100vh - 144px) + overflow-y: auto + scrollbar-width: thin/--color-scrollbar 自定义滚动条；长正文可滚动查看；不写死颜色，沿用设计令牌。
- 表格：table-shell 保留既有横向滚动，操作列由 66px 调整为 96px 以容纳“详情/编辑”。
- 测试：frontend/src/views/__tests__/AdminItems.test.ts 新增“详情抽屉完整展示长文本”用例（共 3 项）；npm run typecheck 0 错误；全量 Vitest **33 文件 142 项通过**（当前工作区并发新增测试后）；npm run build 成功。
- 浏览器实测（无头 Edge，/admin/items，mock 长文本响应）：1440 抽屉宽 560px、390 宽 374px，无页面横向溢出；超长说明 scrollHeight=1517 > clientHeight=756，滚动后 scrollTop=761；正文 1440 字完整进入 DOM；无业务控制台错误。
- 未改后端/API/路由/数据库；当前改动与 FitInsight/其他并发改动均未提交。

### 71. RES-02 真实模型报告及盲评交付（2026-12-27 03:47 补记，Asia/Shanghai）

已核对本地 res02-live 材料。智谱真实生成 20 份，后端严格校验 20/20，失败和回退均为 0。与原 20 份模板形成 20 组对照。恢复工作区后核对两份交付文件与归档哈希一致，未重复调用。详见[测试记录 §48](test-record.md)。

本次交付使用 V01～V40，不与 §65 准备表的 R 编号混用。甲正序、乙逆序独立阅读，保留行序。收回签核原件后按盲号和档案号导入协调人总表，核实配对、统计分歧并复核。当前人工双评 0/20 组。未变更 §68 冻结基线，正式论文证据套及版本归档仍待确认。

### 72. RES-02 回收与统计流程（2026-12-27 03:49，Asia/Shanghai）

新增 [res02_collect.py](../scripts/res02_collect.py) 和[独立合成测试](../scripts/test_res02_collect.py)。按盲号与协调人映射核查两份签核卷，全部通过后输出逐份差异和按来源、维度分组的论文统计 CSV。12 项合成测试通过，正式卷未修改。命令与指标定义见[测试记录 §49](test-record.md)。

人工双评仍为 0/20 组。收齐后由协调人核实签字及原件，运行回收脚本并回看分歧案例。脚本仅检查签名字段和一致性，不能证明身份或独立评阅。未产生正式论文统计结果。

### 73. RES-01 双人核算回收与统计（2026-12-27 13:16，Asia/Shanghai）

新增[回收脚本](../scripts/res01_collect.py)和[合成测试](../scripts/test_res01_collect.py)。按编号比对两份核算卷和冻结系统快照，分别输出计划计分、计划异常、补测的统计结果。13 项独立合成测试通过，正式原件未修改。运行方式与分母定义见[测试记录 §50](test-record.md)。

人工签核仍为 0 例。收齐独立签核原件后需核实身份和输入版本，执行回收、复核差异并留档。尚无正式一致率或论文实测结论。

### 74. RES-01 独立核算卷交付（2026-12-27 13:18，Asia/Shanghai）

已拆分[甲卷](evidence/RES-01_独立核算_甲.xlsx)与[乙卷](evidence/RES-01_独立核算_乙.xlsx)，按人分别分发。原始归档供协调人保留，回收脚本仍使用其中的系统快照。两份空白卷各 35 行均可读取，见[测试记录 §51](test-record.md)。人工签核 0 例。收齐后按测试记录 §50 执行核验与统计。

### 75. 人工验收分发与回收准备（2026-12-27 13:19，Asia/Shanghai）

完成 RES-01 与 RES-02 甲乙独立 ZIP 和[协调人回收与统计指南](RES-01与RES-02协调人回收与统计指南.md)。包内只保留个人材料，检查及回归见[测试记录 §52](test-record.md)。尚未发送，RES-01 人工签核 0 例，RES-02 人工双评 0 组。后续分别私下分发、回收签核原件、核实版本并统计。

### 76. 人工验收端到端回收演练（2026-12-27 13:22，Asia/Shanghai）

新增[隔离演练入口](../scripts/rehearse_res.py)与[临时夹具生成器](../scripts/res_fixture.mjs)。从两套分发 ZIP 解压到两个回收脚本生成 CSV，验证正常和异常路径。修复两脚本接受当天未来签核时间的问题。完整重跑及 25 项合成回归通过，11 份归档材料哈希不变。见[测试记录 §53](test-record.md)。

所有合成填写件和统计表已随临时目录清理。RES-01 人工签核 0 例，RES-02 人工双评 0 组。正式回收仍须核实原件、签名和独立性。

### 77. 桌面 Excel 回收兼容性（2026-12-27 13:26，Asia/Shanghai）

[验收入口](../scripts/rehearse_res.py)新增 --excel 模式。4 份临时卷已在本机 Excel 完成校验、填写、保存、重开和回收。修复 RES-01 对 Excel 浮点尾数的误拒，增加等值及超精度两项回归，27 项测试通过。详见[测试记录 §54](test-record.md)。

原卷有校验规则，但未启用无效输入停止提示。仅在隔离副本验证启用后的效果，现有分发包保持不变。协调人仍须运行回收脚本检查错误。未执行真实人工签核或评价。

### 78. RES-01 与 RES-02 正式分发 v2（2026-12-27 13:28，Asia/Shanghai）

已另存四份带停止提示的工作簿并生成[甲卷 v2](evidence/res-distribution-v2/人工验收_甲卷_v2.zip)和[乙卷 v2](evidence/res-distribution-v2/人工验收_乙卷_v2.zip)。旧版原件与 ZIP 保留。[协调人指南](RES-01与RES-02协调人回收与统计指南.md)已切换至新版。桌面 Excel、普通隔离演练和 27 项合成单测通过，详见[测试记录 §55](test-record.md)。

尚未对外发送。人工核算签核 0 例、双评 0 组。粘贴可能绕过输入提示，回收后仍需执行校验和人工复核。

### 79. 会话与登录回跳收口及全量回归（2026-12-27 23:03，Asia/Shanghai）

**2026-12-27 23:03 工作区回归基线（Asia/Shanghai）** · 以 `af4d99a` 加未提交源码为准。Flyway V14、39 张业务表、GB_2014 v1 共 8 组 1004 条。后端 17 类 155 项、前端 35 文件 162 项全部通过，类型检查及生产构建通过。 见[测试记录 §56](test-record.md)。

保留已有角色映射、登录目标解析、多标签页校验、学生扩展页与管理端帮助提示。修复过期的焦点校验响应误清新登录态，补足 401 处理与旧响应测试。修正管理员审计说明，未引入 AI 复核门控或改动权限、数据库。仅冻结验证记录，未提交或清理其他工作区成果。

待办按顺序为 A17 自动化缺陷修复及设备验收、补充会话与 GB/V14 等浏览器覆盖、导出一致性和论文图形核对。RES-01、RES-02 人工验收暂缓。EXAM-01/06、AI-01/04～07/09、AUD-06 剩余权限与审计边界、FR-06 R08/R09 继续待确认。

### 80. 个人中心与账户自助改密（2026-12-27 23:37～2026-12-28 00:10 初始实现与验收；00:10 后并行增量见本节末，Asia/Shanghai）

按用户授权实现「个人中心 + 账户自助改密」，仅覆盖当前登录用户修改自己的显示名与登录密码。初始实现（00:10 前）不修改 `SecurityConfig` 认证范围、不新增迁移，不提供管理员重置他人密码/找回密码/强制首次改密/MFA/登录限流/锁定，也不改变或强杀其他会话。00:10 后并行会话另增 V15 凭据版本/旧会话失效、V16 公告管理、账户下拉菜单与「切换账号」、班级成员导入等改动；这些并行改动均已保留，本节的接口/入口/会话边界与测试口径已在末尾补充当前状态。未提交，未清理或回退工作区已有改动。

**改动文件**
- 后端新增：`backend/src/main/java/com/healthcheck/controller/AccountController.java`、`service/AccountService.java`、`dto/UpdateDisplayNameRequest.java`、`dto/ChangePasswordRequest.java`；修改 `mapper/UserMapper.java`（新增 `updateDisplayName`、`updatePasswordHash`）。初始实现未改 `AuthController`、`AuthService`、`SecurityConfig`、现有 `GET /api/v1/me` 与迁移；00:10 后并行会话新增 `V15__account_credential_version.sql`、`V16__announcements.sql` 并修改 `AccountStatusFilter/SecurityUser/User/UserMapper` 等（见本节末）。
- 后端测试新增：`backend/src/test/java/com/healthcheck/AccountIntegrationTest.java`（8 项，临时账号 + 清理）。
- 前端新增：`frontend/src/views/AccountCenter.vue`、`frontend/src/views/__tests__/AccountCenter.test.ts`；修改 `frontend/src/api/auth.ts`、`utils/format.ts`、`router/index.ts`、`router/roleAccess.ts`、`layouts/AppLayout.vue`、`__tests__/http.test.ts`、`__tests__/router.test.ts`、`router/__tests__/postLoginTarget.test.ts`。路由仅新增 `/account`，原路由结构与 `meta.roles` 权限定义未改；`/account` 加入 `AUTHENTICATED_PUBLIC_PATHS` 以支持登录回跳。
- 文档：`docs/progress.md`（本节）、`docs/test-record.md`（§57）、`docs/api.md`、`docs/需求实现文档.md`、`docs/AI交接_未完成子任务清单_2026-12-27.md`、`docs/功能检查与不足点清单.md`、`README.md`。

**接口与实现**
- `PATCH /api/v1/me/profile`：请求 `{displayName}`；身份仅来自当前安全上下文；`displayName` 去首尾空格后 1～50 字符，否则 422 `VALIDATION_ERROR` 且 `fieldErrors` 指向 `displayName`；更新 `users.display_name` 并写审计 `USER_DISPLAY_NAME_UPDATE`/`USER`/当前用户 id/「用户自助修改显示名」；返回更新后的 `CurrentUserResponse`。请求体额外 `userId` 不生效。
- `PUT /api/v1/me/password`：请求 `{currentPassword, newPassword, confirmPassword}`；必填、`newPassword` 8～72 位（不新增强制大小写/特殊字符规则）、确认密码不一致 422 `VALIDATION_ERROR`（`confirmPassword`）；`PasswordEncoder.matches` 校验当前密码，错误 422 `INVALID_CURRENT_PASSWORD`「当前密码不正确」；新旧相同 422 `PASSWORD_UNCHANGED`「新密码不能与当前密码相同」；BCrypt 更新 `users.password_hash`，成功 204，写审计 `USER_PASSWORD_CHANGE`/`USER`/当前用户 id/「用户自助修改登录密码」；响应与审计不含明文/哈希密码。两个写接口沿用 `/api/v1/**` 认证与现有 CSRF 校验。初始实现仅更新 `password_hash`；00:10 后并行增量由 `UserMapper.updatePasswordHash` 同步递增 `credential_version`，`AccountStatusFilter`/`SecurityUser` 使该账号其他旧会话在下一次请求返回 401 `SESSION_REVOKED`，当前会话可走退出通道；不新增会话注册表。
- 前端 `/account`（name=`account`，`roles` 三端，title=个人中心，eyebrow=账号，hideInMenu）：使用 `PageHeader`/`StatePanel`/Element Plus，展示登录名、显示名、角色中文名与不可修改说明；显示名校验并保存后同步 `auth.user`，顶栏显示名即时更新；密码三字段 `type=password show-password`，`autocomplete=current-password/new-password`，前端必填/8～72/两次一致校验，loading 防重复，422 字段错误定位到表单项，403/网络错误展示表单提示；成功后提示「密码已修改，请重新登录」，清空密码表单，调用 `auth.logout()` 并跳转登录页。
- 顶栏入口：初始实现将用户信息区改为 `RouterLink` 进入 `/account`（`aria-label`/`title`=个人中心）；00:13 后并行增量改为账户下拉菜单（账户触发按钮 + 个人中心/切换账号/退出登录；支持方向键、Esc、外部点击关闭与焦点回退，`#account-menu` / `role=menu`）；保留铃铛/退出/角色/移动端与既有登录回跳、会话校验逻辑。审计动作中文映射新增 `USER_DISPLAY_NAME_UPDATE`「修改显示名」、`USER_PASSWORD_CHANGE`「修改登录密码」。

**验证（实跑）**
- 后端定向（初始实现，V15 前）：`cd backend; .\mvnw.cmd -B "-Dtest=AccountIntegrationTest" "-DargLine=-Djdk.attach.allowAttachSelf=true" test`（JDK 17.0.17，TEST_DB_URL 指向 127.0.0.1:3307/health_check_test）→ **8/8 通过，退出码 0，26.997 s**；覆盖未登录 GET/PATCH/PUT 401、缺 CSRF 403、显示名 trim/成功/GET 同步/extra userId 不生效/空/超长 422、改密必填/长度/确认不一致 422、当前密码错误 422、新旧相同 422、成功 204/旧密码失败/新密码登录/审计不含密码、临时账号清理。V15 后该测试由并行会话改为断言“其他旧会话下一次请求 401 `SESSION_REVOKED`、当前会话可走退出通道后失效”；00:19 定向复验 **8/8 通过（退出码 0，13.74 s；Maven 38.375 s）**。
- 后端正向全量（本任务初始验收基线，V15/V16 等并行增量前）：`cd backend; .\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test` → **18 测试类 166 项，0 失败、0 错误、0 跳过，退出码 0，56.265 s（23:58 最新复跑；23:49 无并行时 45.069 s）**。注：并行会话的测试/清理进程多次重建 `health_check_test`，导致运行期间出现 `flyway_schema_history`/业务表缺失等环境性失败（非本任务断言失败；期间并行会话亦重启过后端）；确认无并行测试负载后重跑通过。当时 166 项包含并行会话未提交的通知后端与新增 3 项通知测试，本轮新增 AccountIntegrationTest 8 项。测试后临时账号与对应审计清理为 0，测试库保留 7 个演示/测试用户。
- 前端（本任务初始验收基线，V15/V16 等并行增量前）：`npm run typecheck` 退出码 0；`npm test -- --run` → **37 文件 180 项全部通过，0 失败，18.37 s**；`npm run build` 退出码 0，16.30 s。当时全量包含并行会话新增前端用例（如 `AppLayoutNotifications.test.ts` 等）；本轮新增 AccountCenter 8 项、`http.test.ts` +1、`router.test.ts` +1，并扩展 `format.test.ts`/`postLoginTarget.test.ts` 既有用例（不增计数）。
- 后续并行增量后账户定向复验（00:19）：`AccountIntegrationTest` 8/8（13.74 s，V15 旧会话失效断言）；前端 `AccountCenter`/`AppLayoutAccountMenu`/`LoginView`/`router`/`postLoginTarget` 共 5 文件 41 项通过（4.75 s）。此时测试资产已变为后端 19 个测试文件、前端 39 个测试文件（新增 V15/V16、公告管理、班级成员导入、账户菜单/切换账号等并行改动）；最新全量基线与公告/导入文档由并行会话收口，本节不再把 18/166 或 37/180 当作最终全量值。
- 定向浏览器巡检（初始实现，顶栏当时为账户区 RouterLink；无头 Edge，5173 当前工作区；登录/退出走真实 18080，`PATCH /me/profile` 与 `PUT /me/password` 用路由拦截 mock，未修改演示账号资料/密码，仅正常登录/退出产生会话与 LOGIN/LOGOUT 审计）：顶栏用户链接 tag=A、href=/account、aria/title=个人中心，键盘 Enter 可进入；1440 页面无横向溢出，390 视口页面/topbar 均无横向溢出且卡片宽 358px；显示名空/超长校验、后端 422 显示、保存后顶栏显示名即时变为「学生甲改」、密码必填/两次不一致/错误当前密码 422、成功改密提示并退出跳转 `/login` 均通过；无 JS 异常。验证期间并行会话于 23:55 重新打包并重启 18080（`target/health-check-backend-1.0.0.jar` 已含 `AccountController` 等类；本任务未自行重启服务）；定向巡检对 profile/password 使用拦截 mock，真实新接口由 AccountIntegrationTest 覆盖；人工验收前请确认后端使用最新构建并登录后再验证。
- 真实 18080 API 演练（V15 前初始行为，临时账号，直接 Node fetch，不走 5173 代理；临时账号与 LOGIN/LOGOUT/改密审计全部清理，未改 seed 账号）：登录 200 → `PATCH /me/profile` 200 返回「Live API 验收」且 `GET /me` 同步、额外 `userId` 不生效 → 错误当前密码 422 `INVALID_CURRENT_PASSWORD`「当前密码不正确」→ 正确改密 204 → 退出 204 → 旧密码登录 401 `INVALID_CREDENTIALS` → 新密码登录 200 → 最终退出 204；`users.password_hash` 变更且为 BCrypt；审计 `USER_DISPLAY_NAME_UPDATE`/`USER_PASSWORD_CHANGE` 均 `targetType=USER`、`targetId=当前用户`、固定说明，无密码信息。V15 后旧会话失效行为由更新后的 AccountIntegrationTest 覆盖。
- 补充修复（00:03～00:05）：真实界面演练发现，错误当前密码 422 后 `el-form-item` 设置 `required` 且 `el-form` 缺少 `:model` 时，Element Plus 会额外显示内置英文 `newPassword is required` / `confirmPassword is required`；已为两个表单补 `:model`、移除内建 `required` 规则（仍由自有中文校验 + 后端 422 定位字段），并补回归断言。修复后重跑前端全量 37 文件 180 项（18.37 s）、typecheck 与 build 均通过。
- 修复后真实页面直连复测（00:09～00:10，V15 前；临时账号）：因并行全链路会话把 5173 的 Vite 代理指向 18081，本次仅在浏览器侧将 `/api/v1/**` 请求转发到真实 18080（页面仍由 5173 提供，不切 Vite 代理、不干扰并行 18081）；走通登录（真实 200）→ 顶栏「个人中心」键盘进入 → 显示名保存 200（顶栏即时「验收改名」、刷新后仍保留、移动端 390 卡片宽 358px 且页面/顶栏溢出 0）→ 错误当前密码 422（显示「当前密码不正确」且无英文 required 误报）→ 正确改密 204 → 提示「密码已修改，请重新登录」并自动退出到登录页 → 旧密码登录 401「账号或密码错误」→ 新密码登录 200（顶栏显示「验收改名」）→ 退出；`login`/`PATCH profile`/`wrong current 422`/`PUT password 204`/`DELETE logout 204`/旧登录 401/新登录 200 全部与真实 18080 交互，API 序列与 DB 审计/BCrypt 哈希一致，无 JS 页面异常。临时账号、登录/改密/退出审计清理为 0，未改 seed 账号。此轮在 V15 并行增量前完成。
- 环境：MySQL 3307、后端 18080、前端 5173 运行（验证期间并行全链路会话使用 18081/独立库；5173 后改代理至 18081，00:17 起并行会话又使用 5175 preview/18089 等隔离实例）；测试使用独立 `health_check_test`，未清空 `health_check`；未运行完整 `browser_flow`/`growth_flow`/`analytics_flow`/性能基准/真实模型，未提交。
- 边界：管理员重置他人密码、忘记密码/邮箱/短信验证、强制首次改密、密码过期策略、MFA、登录限流/锁定仍均未实现；**旧会话失效**由 00:10 后并行增量通过 `V15` `credential_version` + `AccountStatusFilter` 实现（该账号其他旧会话下一次请求 401 `SESSION_REVOKED`，当前会话可走退出通道，不新增会话注册表、不是实时踢下线）；前端当前会话仍调用退出流程。`README`/`需求实现文档`/`AI交接`/`功能检查` 已按「个人中心+自助改密已实现；生产安全其余项仍待补齐」更新当前状态，历史冻结基线记录保留。

**后续并行增量（00:10～00:20，非本任务初始范围，保留并复验）**
- 后端：`V15__account_credential_version.sql`（`users.credential_version`）、`V16__announcements.sql`（公告管理 + 通知来源/软删除）、`AccountStatusFilter`/`SecurityUser`/`User`/`UserMapper` 联动；改密递增版本，旧会话下一次请求 401 `SESSION_REVOKED`，仅放行当前会话退出；`AccountIntegrationTest` 更新为断言双会话失效；并行会话另增公告管理与班级成员导入（`AnnouncementController`、`AdminClassController` 等）。
- 前端：`AppLayout.vue` 账户区改为下拉菜单（个人中心/切换账号/退出登录，键盘/焦点/外部点击/Esc，`sessionBusy` 防重复）；`LoginView.vue` 支持 `?switched=1` 提示与独立登录首页；`AccountCenter.vue` 提示改密会使其他已登录会话失效；新增 `AppLayoutAccountMenu.test.ts`、`AdminClasses.test.ts`、扩展 `LoginView.test.ts` 等。
- 账户定向复验（00:19）：后端 `AccountIntegrationTest` 8/8 通过（13.74 s，Maven 38.375 s）；前端 `AccountCenter`/`AppLayoutAccountMenu`/`LoginView`/`router`/`postLoginTarget` 5 文件 41 项通过（4.75 s）。既有初始验收中的 18 类 166 项、37 文件 180 项仅为本任务初始基线，不再作为当前全量值；当前并行增量后的完整基线、公告/导入文档与迁移口径由并行会话收口。

### 81. 通知中心读侧升级（P0：分页、筛选、标记未读、未读定时刷新）（2026-12-27 23:36～2026-12-28 00:00，Asia/Shanghai）

本轮只改通知读侧：未改 V14 及任何既有迁移、通知表结构/CHECK、4 类通知、通知触发点（`ExemptionService` / `TestService` 三处 `notify`）、`NotificationPanel.vue` 弹层/详情、路由与角色权限，不新增依赖。工作区其他未提交改动均保留，未提交。

**改动文件**
- 后端：`NotificationController.java`（列表参数 + `/unread`）、`NotificationService.java`（兼容/分页/筛选/标记未读）、`NotificationMapper.java`（计数、分页查询、置未读）、`NotificationPageResponse.java`（新增 `page`/`size`）；`NotificationImportExportIntegrationTest.java` 扩到 7 项（新增 n05～n07 共 3 项）。
- 前端：`src/api/notification.ts`（`queryNotifications`、`markNotificationUnread`、响应可选 `page`/`size`，保留 `listNotifications`）、`src/views/NotificationCenter.vue`（筛选/分页/空错态/标记未读/链接安全）、`src/layouts/AppLayout.vue`（60s 可见时未读刷新）；测试 `NotificationCenter.test.ts` 扩到 11 项（新增 7 项）、新增 `AppLayoutNotifications.test.ts` 1 项。
- 验证与文档：`tests/e2e/notifications_upgrade.mjs`、`docs/evidence/ui-audit/notification-upgrade/`（22 张截图、`metrics.json`、README、夹具 SQL）、`docs/api.md` §15.1、`docs/需求实现文档.md` §2.6.2、`docs/progress.md` 本节、`docs/test-record.md` §58。

**后端行为**
- `GET /api/v1/notifications`：不传 `page` 且不传 `size` 时保持旧 `limit` 模式（默认 20，范围 1～100，`total=items.size`，`page=1`，`size=实际 limit`）；传任一参数进入分页模式（`page` 默认 1、小于 1 按 1；`size` 默认 10、范围 1～50、超 50 按 50）；`type`/`unreadOnly` 两种模式均支持；同时传 `limit` 与 `page`/`size` 以分页参数为准；`unreadCount` 始终全局未读，`total` 为当前筛选总数；越界页返回空 `items` 且 `total` 不变；非法 `type` 返回 400 `INVALID_NOTIFICATION_TYPE`；仅当前登录用户本人数据。
- `POST /api/v1/notifications/{id}/unread`：已读→未读，已未读幂等，非本人/不存在 404 `NOTIFICATION_NOT_FOUND`，不写审计、不发通知。
- Mapper 新增 `countByUser`、`findPageByUser`（`LIMIT offset, size`，按 `id DESC`）与条件 `markUnread`，沿用 `idx_notifications_user` / `idx_notifications_user_unread`。

**前端行为**
- 通知中心使用服务端分页（默认 10，可选 10/20/50）、`全部/未读` 页签和四类类型筛选；筛选变化重置第 1 页。列表头展示「共 {total} 条」与「未读 {unreadCount} 条（全部通知）」；未读页签显示全局未读数。加载态为现有骨架 `StatePanel`，错误态可重试；无通知与筛选空态分别展示并提供「清除筛选」。
- 保留未读点击→标记已读→合法站内 link 跳转，以及已读站内 link 跳转；新增行内「标记未读」按钮，仅已读条目展示，成功后 `read=false`、`unreadCount+1` 并重载当前页，失败 `ElMessage.error` 且不改状态，请求中禁用该行按钮。仅 `/` 开头且非 `//` 的链接渲染「前往查看」并允许跳转。
- `AppLayout` 在登录且 `document.visibilityState === 'visible'` 时每 60s 调 `getUnreadCount()`；隐藏清除定时器；`visibilitychange` 回到可见立即刷新并重启；退出登录/卸载清理；失败静默保持原值，不影响弹层打开状态。未引入 SSE、WebSocket 或全局 store。

**验证（实跑，Asia/Shanghai）**
- 后端定向（`NotificationImportExportIntegrationTest`，`TEST_DB_URL` 指向 3307/health_check_test_notify）：**7/7 通过，0 失败/错误/跳过，退出码 0，11.88 s**（23:51）。
- 后端正向全量（同独立库，`.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test`）：**18 类 166 项全部通过，0 失败/错误/跳过，退出码 0，测试类耗时合计 72.901 s，Maven 总耗时 01:16**（23:52～23:53）。其中通知类 7 项含本轮 3 项；并行会话的 `AccountIntegrationTest` 8 项也计入 166。说明：本轮最初使用共享 `health_check_test` 时与其他并行会话的 flyway clean/migrate 发生表结构竞争（非断言失败，另见 §57）；改在独立 `health_check_test_notify` schema 后通过，后端测试未触碰开发库。
- 前端（本会话 PATH 无 npm，使用 DSH 运行时 Node v24.21.0 直调等价命令）：`vue-tsc --noEmit` 退出码 0（41.03 s）；`vitest.mjs run` **37 文件 180 项通过，0 失败，12.04 s**（含并行会话 `AccountCenter` 10 项；通知相关新增 8 项）；`vite build --outDir .tmp-build-notify` 退出码 0，Vite 6.4.6，2424 modules，22.07 s，未覆盖 `dist`。
- 浏览器验收（无头 Edge，1440×900 与 390×844，两视口各 11 个状态、共 22 张截图）：`metrics.json` 全部 `problems=[]`；页面/筛选区/分页器横向溢出均 0；真实 JS 异常 0；正常流程仅 1 条登录 bootstrap 401 控制台日志，错误态通过路由中断列表请求额外产生 1 条 `net::ERR_FAILED`。完整覆盖全部/未读/类型筛选、筛选重置、翻页、标记未读、全部已读、未读空态、清除筛选、错误态与重试；失败请求和临时验收数据均未残留。未运行完整既有业务 E2E、性能基准、真实模型或人工研究。

**边界**：未实现 SYSTEM 公告发布/编辑、删除/归档、教师侧事件扩展、免打扰/通知偏好、短信/微信/邮件外部渠道、SSE/WebSocket；上述均留待产品确认。

### 82. 顶栏账户菜单、切换账号与退出登录（2026-12-28 00:08～00:22，Asia/Shanghai）

按本次授权合并顶栏「个人中心入口 + 独立退出按钮」为单一账户下拉菜单，并新增「切换账号」流程。仅改前端与 E2E 定位，不改后端、SecurityConfig、接口文档、数据库迁移或会话表；不实现多账号并行登录、退出所有设备、记住密码或 SSO。工作区既有并行改动均保留，未提交。

**改动文件**
- `frontend/src/layouts/AppLayout.vue`：账户触发器（头像 + 显示名 + 登录名）、账户菜单（个人中心 / 切换账号 / 分隔线 / 退出登录）、切换与退出共用的会话终止流程、菜单关闭与焦点管理；保留 `.topbar__logout` 类。
- `frontend/src/views/LoginView.vue`：读取 `route.query.switched === '1'` 显示主色信息提示；切换入口登录成功时忽略 `redirect`，直接进入新角色首页。
- 测试新增 `frontend/src/layouts/__tests__/AppLayoutAccountMenu.test.ts`（8 项）；`frontend/src/views/__tests__/LoginView.test.ts` 新增 2 项（switched 提示、switched+redirect 忽略回跳）。
- `tests/e2e/browser_flow.mjs`：`logoutUI()` 改为先点击 `.topbar__account-trigger`，再点击 `.topbar__logout`，最后确认「退出登录」。
- 本文件（`docs/progress.md`）本节。未改后端接口/迁移/测试，未触碰开题材料与本地隐私文件。

**实现要点**
- 账户菜单使用等价可访问实现：触发器 `aria-haspopup="menu"` / `aria-expanded` / `aria-controls`，菜单 `role="menu"` 与 `role="menuitem"`；支持 Enter/Space/方向键/Home/End、Esc 回到触发器、点击外部、焦点移出与路由变化关闭；带清晰 `:focus-visible` 轮廓；图标使用 `@element-plus/icons-vue` 线性图标，颜色全部引用 `main.css` 令牌，无硬编码色值/渐变/毛玻璃/emoji。
- 菜单项顺序：个人中心、切换账号、分隔线、退出登录（危险色）。个人中心关闭菜单后 `router.push('/account')`。
- 「切换账号」与「退出登录」共用 `terminateSession(reason)`：单一 `sessionPending` 防重复确认和重复点击，菜单项在 pending 时禁用并显示 loading 图标；确认后统一关闭账户菜单、关闭公告弹层、将未读数置 0、停止 60s 未读轮询，再调用现有 `auth.logout()`；退出接口失败时依赖其 `finally` 清理本地用户与 CSRF，仍继续返回登录页。
- 确认文案按任务要求保持：「切换账号」标题/内容/确认「切换账号」/取消「取消」；「退出登录」标题/内容/确认「退出登录」/取消「继续使用」。切换成功后 `router.replace({ name: 'login', query: { switched: '1' } })`，不带 `redirect`；退出成功后 `ElMessage.success('已安全退出')` 并 `router.replace({ name: 'login' })`。
- `LoginView` 切换提示使用 `--color-primary-soft` 浅底、`--color-primary-border` 描边和主色文字，独立于红色 `.login-alert`；`switched=1` 时登录成功不调用 `resolvePostLoginTarget` 处理旧 `redirect`。未把旧账号或密码写入 `localStorage` / `sessionStorage`，演示账号卡片逻辑未改。
- 铃铛、角色标签、通知弹层、移动端顶栏、`useSessionRevalidation` 多标签页校验、401 统一处理、登录回跳安全校验与 CSRF 刷新均保留。

**验证（实跑，Asia/Shanghai）**
- 前端类型检查（本会话 PATH 无 npm，使用 DSH 运行时 Node v24.21.0 直调 `node_modules/vue-tsc/bin/vue-tsc.js --noEmit`）：退出码 0，无错误。
- 定向单测（`node_modules/vitest/vitest.mjs run src/layouts/__tests__/AppLayoutAccountMenu.test.ts src/views/__tests__/LoginView.test.ts`）：**2 文件 16 项通过，0 失败**（账户菜单 8 项 + LoginView 8 项）。
- 全量前端单测（`vitest.mjs run`）：**39 文件 192 项全部通过，0 失败，20.06 s**；包含本次新增 10 项及并行会话新增用例。既有 `AppLayoutNotifications`、`AccountCenter`、`NotificationCenter` 等均通过。
- 生产构建（`vite build`）：首次因 esbuild 删除用户临时目录文件遇 `Access is denied` 失败（非代码错误）；将 `TEMP`/`TMP` 指向工作区 `.runtime/tmp` 后重跑成功，Vite 6.4.6，2424 modules，构建 11.03 s，生成 `dist/`。
- 定向浏览器验收（无头 Edge，1440×1000 与 390×844；真实 5173 + 18080）：**39/39 项通过，无未预期控制台错误**；截图保存于 `.runtime/account-menu-verify/`（本地临时目录，不提交）。覆盖：触发器头像/显示名/登录名、铃铛与角色标签保留、菜单项顺序与分隔线、危险色类、键盘展开/方向键/Esc 焦点回归、点击外部关闭、个人中心 `/account`、切换账号确认文案与 `/login?switched=1`（无 `redirect`）、切换提示主色样式、`switched=1&redirect=/student/history` 下登录 teacher1 仍落 `/teacher`、storage 无旧凭据、退出登录原确认文案与 `/login`、退出提示、390px 页面/顶栏/展开菜单均无横向溢出且登录名与角色标签按既有策略隐藏。
- 浏览器验证使用演示账号 `student_a` / `teacher1` 真实登录、切换与退出，产生常规 `LOGIN`/`LOGOUT` 审计；未修改演示账号资料、密码或业务数据。

**未完成与边界**
- 未运行完整 `browser_flow.mjs`（其依赖全新演示库与固定数据，且会重写既有证据截图）；本次仅同步其中的 `logoutUI()` 定位，并完成上述定向浏览器验证。
- 未运行后端测试（本轮未改后端）；未在 Firefox/Safari/真实手机验证，仅无头 Edge + 390px 视口。
- 未实现：多账号并行登录、退出所有设备、记住密码/自动填充保存凭据、SSO、管理员重置他人密码。个人中心 `/account` 页面与原有行为未改。

### 83. 全链路阶段 A/B 收口、阶段 C/D 准备与并发阻塞（2026-12-28 00:22，Asia/Shanghai）

用户 00:21 决定“先收口已完成项，核心 E2E 与阶段 D 留待下一轮”。详细证据与下一轮 runbook 见 [docs/evidence/full-chain-20261227/README.md](evidence/full-chain-20261227/README.md)。

- **阶段 A 实跑**：后端 **18 类 166 项**全部通过（0 失败/错误/跳过，BUILD SUCCESS，01:03 min，退出码 0）；前端 typecheck 0 错误、**37 文件 180 项**全部通过、npm run build 成功（113 个资源）。日志：docs/evidence/full-chain-20261227/backend-full.log、frontend-{typecheck,vitest,build}.log。**时序边界**：测试运行于 23:54–23:56，之后并行会话仍在改账户状态/Announcement/AppLayout/测试（00:20 仍有修改），故上述数字不是最终冻结基线，最终冻结后需重跑。
- **阶段 B 准备**：备份到 .runtime/backup/full-chain-20261227-000032/（两库 dump、worktree diff、evidence-before.zip、external 证据快照 71 文件）；开发/测试库均为 Flyway V14 / 39 业务表（只读核验）；本轮未由我方重置任何 DB、未停 18080/5173、未提交。
- **阶段 C（部分，含并行会话证据）**：并行全链路会话在 health_check_chain_20261227 上 browser_flow **25/25**、growth_flow **19/19** 通过（日志 browser-flow.log、growth-flow.log）；其 aud_flow 两次失败（先因 jar 被 18080 锁住导致 aud-server.log 断言失败，后因 dedicated model fixture required），aud03_local/analytics_flow 未跑。**不得写成五链通过**。
- **最小适配**：tests/e2e/aud_flow.mjs +17 行：进入模型控制台先点「模型路由」页签、每次 
eload 后重新激活；进入前若路由非 AUTO 先 POST /growth/ai/model {key:'auto'} 复位，避免失败后重跑不触发请求。未改端口/库名/账号断言；
ode --check 通过，尚未在本轮完整验证通过。
- **阶段 D 准备**：tests/e2e/full_chain_audit.mjs（1524 行，17 步 + 全局 console/404/5xx；覆盖登录回跳、账户中心、通知分页/公告弹层、账号 CSV 导入、总览/国标 CSV、GB_2014、模板/调整审核、390、审计动作等）与 audit-script-plan.md 已完成；静态检查通过，**未运行**（未启动浏览器/未写 DB）。
- **并发阻塞**：5173 被并行会话 preview 长期占用（aud 失败后 18089 释放但 5173 未释放）；源码在 00:13–00:20 持续变更（dirty 189→201）；不满足“独占 DB/端口 + 源码静默≥3 分钟”；18089/18090/18765 空闲。next 轮先协调释放 5173、冻结源码，再按 
unbook.md 执行 aud fixture（health_check_test 6 账号 + student_a 发布 + NUTRITION 授权）→ aud_flow/aud03_local → analytics_flow；browser/growth 按最终源码复跑或核验。
- **未验证/未执行**：aud_flow/aud03_local/analytics_flow、阶段 D 全系统浏览器核查、物理打印/PDF、读屏、真实外部模型/高德、RES-01/RES-02 人工双评、决策门控项（EXAM-06/AI-01/AI-07/EXAM-01/AI-09/AUD-06 剩余/FR-06 R08/R09）；均不写成通过。
- **任务板**：task-16/17/18/19/23/24 完成；task-20/21 延后下一轮（保留脚本与备份）；task-22 为本收口记录。

### 本会话任务记录：班级成员名单 CSV 批量导入与任务包3 E2E（2026-12-28 00:16～00:46，Asia/Shanghai）

按本会话用户“任务包1→2→3”的选择，在 `V15` 凭据版本已落地的基础上完成 **任务包2：班级成员名单 CSV 批量导入**。任务包3在并行全链路任务占用期间按要求等待；确认 00:45 后无活动 E2E/源码写入后，本会话于 00:46 独立复跑 `fullchain_auth_flow.mjs`（**61/61**），并采用并行 `team/lead-stageD-pages` 00:45 的 **61/61** 页面证据覆盖 GB_2014 等入口。本轮保留 V15/V16/公告/账户菜单/全链路脚本等并行改动，未改本包以外的业务模块、迁移、开发库或运行服务；未提交。

**改动文件**
- 后端新增：`dto/ClassMemberImportRequest.java`、`ClassMemberImportRow.java`、`ClassMemberImportPreviewResponse.java`、`ClassMemberImportResultResponse.java`；`ClassService` 增加 `previewStudentImport`/`importStudents` 及解析、校验、DTO 转换；`AdminClassController` 增加 `POST /{id}/students/import/preview`、`POST /{id}/students/import`；`UserMapper.findByLogins`、`ClassMapper.findStudentMemberships`。复用现有 `classes/members/users` 表，**无新增迁移**。
- 后端测试新增：`backend/src/test/java/com/healthcheck/ClassMemberImportIntegrationTest.java`（2 项）。
- 前端：`frontend/src/views/admin/AdminClasses.vue` 增加“批量导入名单”按钮、两阶段对话框、预检/错误/结果表格；`src/api/admin.ts` 增加班级导入类型与 `previewClassMemberImport/importClassMembers`；`src/utils/format.ts` 增加 `CLASS_MEMBER_IMPORT` 审计标签；新增 `src/views/__tests__/AdminClasses.test.ts`（2 项）。
- 文档：`docs/api.md`、`docs/需求实现文档.md`、`docs/AI交接_未完成子任务清单_2026-12-27.md`、本节与 `docs/test-record.md「本会话任务记录」`。

**实现口径**
- 预检只读，不写 `members`；确认导入仅写有效行；不创建账号、不做 SSO/学籍同步、不改现有逐人增删与账号导入。
- 每行一个登录名；首行表头 `登录名`/`login` 自动识别；单次最多 500 行；登录名按 MySQL 既有大小写不敏感规则匹配。
- 逐行校验：登录名不能为空、文件内重复、账号不存在、账号不是学生、学生账号已停用、学生已在本班级、学生已归属其他班级；有效行加入当前班级，无效行跳过并返回行号/原因；重复导入不会重复插入。审计动作 `CLASS_MEMBER_IMPORT`（`CLASS`/当前班级）。
- 权限仅 ADMIN（Controller `@PreAuthorize` + Service `requireAdmin`）；未知班级 404；写请求沿用 CSRF。

**验证（实跑）**
- 后端定向：`.\mvnw.cmd -B "-Dtest=ClassMemberImportIntegrationTest" "-DargLine=-Djdk.attach.allowAttachSelf=true" test` → **2/2 通过，0 失败/错误/跳过，测试类 10.46 s，Maven 22.332 s**；覆盖预检不写、有效行导入、重复导入跳过、管理员/教师 403、未知班级 404。
- 后端全量：`.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test` → **19 个测试类 170 项全部通过，0 失败/错误/跳过，BUILD SUCCESS，01:04 min**（00:22；含并行 V16/公告、账户菜单等改动后的测试资产；本轮 `ClassMemberImportIntegrationTest` 2 项、`AccountIntegrationTest` 8 项均通过）。测试库 `health_check_test` 为独立库，未清空 `health_check`。
- 前端：typecheck 退出码 0；`AdminClasses.test.ts` **2/2 通过**；全量 `vitest run` **40 文件 196 项通过，0 失败，23.42 s**（00:25；含并行 `AdminAnnouncements` 等测试）。本会话 PATH 无 npm，使用 DSH 运行时 Node v24.21.0 直调等价命令；Vitest 首次因沙箱阻止 esbuild 子进程返回 spawn EPERM，按项目记录放宽沙箱后通过（当前会话已为 danger-full-access）。
- 任务包1复验：`AccountIntegrationTest` **8/8 通过**（00:11，V15 后双会话断言；全量中重复通过）；后端全量数字已包含该测试。
- 任务包3（等待占用后执行）：本会话于 00:46 独立运行 `tests/e2e/fullchain_auth_flow.mjs` → **PASS=61 FAIL=0 SKIP=0**；覆盖匿名/登录回跳、/account、显示名/改密、改密后其他会话 `SESSION_REVOKED`、通知公告/分页/已读/未读/恢复、账号 CSV 导入、国标样例导出真实下载、停用账号 `ACCOUNT_DISABLED`、审计与旧证据保护。临时账号 `e2e_d1_my62yl50` 已停用，`student_a` 通知未读状态已恢复；证据写入 `tests/e2e/.runtime/package3-auth-20261228/`（未入库）。并行会话的 `team/lead-stageD-auth` 00:38 **61/61**、`team/lead-stageD-pages` 00:45 **61/61**（含 GB_2014 规则页、/account、通知、账号导入/导出等）提供旁证；§87 的 60/1 为较早一轮，以 00:38/00:45/00:46 复跑结果为准。

**边界**：未验证浏览器端到端班级导入（仅有后端集成 + 前端组件测试）；未实现 SSO/学籍同步、教师端名单导入、导入撤销/历史、CSV 引号多列解析；未改账号导入既有语义。任务包1只覆盖改密后的其他旧会话失效（`SESSION_REVOKED`）与当前会话退出通道，不实现管理员重置/找回/首次改密/限流/MFA；不宣称所有测试为最终冻结基线。

### 84. 其余 E2E 脚本适配账户菜单（2026-12-28 00:23～00:26，Asia/Shanghai）

按用户“继续构建”授权，只适配工作区中仍按旧顶栏交互编写的 E2E 脚本；不改前端/后端业务代码、不弱化断言、不提交。

**改动文件**
- `tests/e2e/full_chain_auth.mjs`：新增 `openAccountMenu()` / `enterAccountCenter()`；`logoutUI()` 改为先展开 `.topbar__account-trigger` 的 `#account-menu`，再点击菜单内 `.topbar__logout`；学生个人中心入口由直接点击 `.topbar__user` 改为菜单「个人中心」。
- `tests/e2e/full_chain_audit.mjs`：同样新增菜单打开/个人中心进入辅助函数；`logoutUI()` 与临时账号个人中心入口改用账户菜单流程。
- 已核对 `tests/e2e/browser_flow.mjs`（§82 已改）、`fullchain_auth_flow.mjs`、`fullchain_pages_flow.mjs` 均已兼容新账户菜单，本次未重复修改；其余使用 `.topbar__user-text strong` 读取显示名的脚本不受影响。

**验证**
- `node --check`：`browser_flow.mjs`、`full_chain_auth.mjs`、`full_chain_audit.mjs`、`fullchain_auth_flow.mjs`、`fullchain_pages_flow.mjs` 均通过。
- 未运行完整 `full_chain_auth.mjs` / `full_chain_audit.mjs`：二者为跨角色长链路脚本（后者会创建临时账号并写入审计/截图），当前并行会话仍占用 5173 且工作区未冻结；本轮仅完成脚本适配与静态核对。账户菜单实际交互已由 §82 的定向浏览器验收 39/39 项覆盖。

### 85. 通知中心后续第1项：管理端 SYSTEM 公告（2026-12-28 00:00～00:28，Asia/Shanghai）

按用户“继续按序执行”，完成后续四项中的第 1 项：仅 ADMIN 管理 SYSTEM 公告。支持新建草稿、编辑草稿/已发布公告、发布群发、撤回；不做定时发布、按角色/班级定向、物理删除公告或撤回后恢复。工作区其他并行改动（V15 账户凭据版本、账户菜单、班级成员导入等）保留，未提交。

**改动文件**
- 后端新增：`V16__announcements.sql`、`domain/Announcement.java`、`mapper/AnnouncementMapper.java`、`service/AnnouncementService.java`、`controller/AnnouncementController.java`、`dto/AnnouncementRequest.java`、`dto/AnnouncementView.java`。
- 后端修改：`NotificationMapper` 增加公告投递/同步/软删除查询，通知读查询排除 `deleted_at IS NOT NULL`；`NotificationImportExportIntegrationTest` 新增 n08/n09（通知类 7→9 项）。
- 前端新增：`api/announcement.ts`、`views/admin/AdminAnnouncements.vue`、`views/__tests__/AdminAnnouncements.test.ts`（4 项）；修改 `router/index.ts`（`/admin/announcements`）、`layouts/AppLayout.vue`（管理端菜单「系统公告」）、`utils/format.ts`（公告审计标签）、`utils/__tests__/format.test.ts`。
- 验证与证据：`tests/e2e/admin_announcements_flow.mjs`、`docs/evidence/ui-audit/notification-admin-20261228/`（5 张截图 + README）；`docs/api.md` §15.4；本节与 `docs/test-record.md` §61。

**实现口径**
- 公告字段：`title`（1～120）、`content`（1～500）、可选 `link`（仅 `/` 开头且非 `//` 的站内路径）；状态 `DRAFT/PUBLISHED/REVOKED`。写操作仅 ADMIN 且保留 CSRF；审计 `ANNOUNCEMENT_CREATE/UPDATE/PUBLISH/REVOKE`。
- 草稿不投递；发布时向发布时所有启用账号（含管理员）各写一条 `type=SYSTEM` 通知；编辑已发布公告同步修改投递副本并保持已读状态；撤回把状态置 `REVOKED`、软删除投递副本并保留公告与接收记录；`recipientCount` 统计公告投递记录数。
- `V16` 新增 `announcements` 表，并为 `notifications` 增加 `announcement_id`（可空、索引、FK）与 `deleted_at`（可空）；既有通知默认 NULL，V14 不改，通知类型 CHECK 不变。通知列表/未读计数/标记接口均排除软删除通知。

**验证（实跑）**
- 后端定向：`NotificationImportExportIntegrationTest` **9/9 通过**（0 失败/错误/跳过，退出码 0，Maven 22.113 s，测试类 18.67 s）。
- 后端正向全量：**19 测试类 170 项通过**，0 失败/错误/跳过，退出码 0；测试类耗时合计 73.725 s，Maven 01:17（00:24～00:26）。当前全量含并行 V15、账户菜单、班级成员导入等资产；不是冻结基线。
- 前端定向：`AdminAnnouncements.test.ts` **4/4 通过**；typecheck 退出码 0；Vite 构建退出码 0（Vite 6.4.6，2428 modules，14.13 s，输出 `.tmp-build-notify`，未覆盖 `dist`）。
- 前端全量：当前 40 文件 196 项通过（含并行 `AdminAnnouncements` 等），见测试记录「本会话任务记录」的 00:25 记录；本会话默认并发复跑时 `sessionRevalidation` 的既有 25ms 节流用例曾出现一次瞬时失败，单类与限并发全量复跑通过，非本项改动。
- 管理端 UI：无头 Edge 1440×900 打开 `/admin/announcements`，实际完成空态→新建草稿→发布→编辑已发布→撤回，5 张截图；页面横向溢出 0、真实 JS 异常 0，控制台仅登录 bootstrap 401。验收后清理测试公告、投递通知及对应公告审计。

**边界**：未做定时发布、公告按角色/班级定向、物理删除、撤回后恢复、公告附件/富文本、删除草稿；发布时只覆盖当时启用账号。后续第 2～4 项（删除/归档、教师事件、免打扰/偏好与 SSE/WebSocket 取舍）继续按序处理。

### 86. 通知中心后续第2项：用户删除/归档通知（2026-12-28 00:29～00:35，Asia/Shanghai）

按序完成第 2 项：用户本人可删除自己的单条通知；仅本人、仅软删除，不扩大管理员代删能力，不设自动保留期，不提供恢复入口。复用 `V16` 的 `notifications.deleted_at`，本轮无新增迁移。既有通知列表/未读计数/标记接口继续排除软删除记录。

**改动文件**
- 后端：`NotificationMapper` 新增条件软删除 `softDelete`；`NotificationService.delete` 仅按当前用户归属条件更新，0 行即 404；`NotificationController` 新增 `DELETE /api/v1/notifications/{id}`（204）。通知测试类新增 n10（10 项）。
- 前端：`api/notification.ts` 新增 `deleteNotification`；`NotificationCenter.vue` 行内增加「删除」按钮、确认框、待处理禁用与成功后重载当前页/回退越界页码；`NotificationCenter.test.ts` 12 项。
- 验证与证据：`tests/e2e/notification_delete_flow.mjs`、`docs/evidence/ui-audit/notification-delete-20261228/`（390/1440 前后各 1 张，共 4 张截图 + README）；`docs/api.md` §15.1 增补 DELETE 行与软删除说明；本节、`docs/test-record.md` §62。

**行为**
- `DELETE /api/v1/notifications/{id}`：登录即可调用，但只更新 `id=#{id} AND user_id=当前用户 AND deleted_at IS NULL` 的记录；他人、已删除、不存在均 404 `NOTIFICATION_NOT_FOUND`；管理员也仅能操作自己的通知，不提供代删；不写审计。
- 删除后从本人列表、筛选、未读数中消失；无恢复入口（数据保留 `deleted_at`，公告接收记录仍计入 `recipientCount`）。不自动清理，不提供管理员代删。
- 前端删除前确认；请求期间禁用该行按钮；成功后按当前筛选重载，列表为空且页码越界时沿用既有回退逻辑。

**验证（实跑）**
- 后端定向：`NotificationImportExportIntegrationTest` **10/10 通过**，0 失败/错误/跳过，退出码 0；测试类 12.65 s，Maven 31.446 s（00:32）。覆盖本人删未读、列表/未读数同步、软删除标记、重复删除 404、学生删他人 404、管理员代删他人 404。
- 后端全量：**19 测试类 171 项通过**，0 失败/错误/跳过，退出码 0；测试类耗时合计 40.814 s，Maven 44.884 s（00:34～00:35）。
- 前端定向：`NotificationCenter.test.ts` **12/12 通过**；typecheck 退出码 0。
- 前端全量（`--maxWorkers=2`）：**40 文件 197 项通过**，0 失败，43.90 s；Vite 构建退出码 0，2428 modules，11.80 s，输出 `.tmp-build-notify`，未覆盖 `dist`。本会话默认并发复跑曾出现 1 条既有 `sessionRevalidation` 节流 flake，限并发通过。
- 浏览器：无头 Edge 390×844 / 1440×900 下删除指定未读通知，计数由 4/2→3/1 与 3/1→2/0；页面横向溢出 0、真实 JS 异常 0，控制台仅登录 bootstrap 401。验收后已清理测试通知，学生原有 2 条通知恢复。

**边界**：未实现已删除/归档列表、恢复、批量删除、管理员代删、自动保留期/物理清理；未写用户操作审计。后续第 3～4 项继续按序处理。

### 87. 全链路核心 E2E 与阶段 D 快照（2026-12-28 00:30～00:40，Asia/Shanghai；非最终冻结）

本轮在保持全部未提交改动、未重置开发库的前提下，使用隔离库/端口完成核心 C 链与部分阶段 D；当时 5173 被并行会话长期占用，故使用 5177 重写代理 → 5176 preview 适配（脚本副本仅改前端 base，不改 DB、端口、账号与日志断言）。详[全链路快照报告](evidence/full-chain-20261227/lead-fullchain-report.md)。

- **阶段 A 快照（00:29～00:30）**：后端 **18 类 170 项**、前端 **40 文件 196 项**全部通过，typecheck/build 退出码 0；日志 `stageA-*-current.log`。之后并行会话继续增加 V17 等改动，当前最新记录见 §86 及后续章节，本数字不是最终冻结值。
- **核心 E2E（00:26～00:34 串行）**：`browser_flow` **25/25**；`growth_flow` **19/19**；`aud_flow` 退出码 0（5 项 AUD，27.265 s）；`aud03_local` **4/4**（9.076 s）；`analytics_flow` **10/10**（`AnalyticsIntegrationTest` **13/13**）。aud 夹具为 6 账号 + student_a 已发布 + NUTRITION 授权；analytics 由测试重建夹具；均未调用真实模型。
- **阶段 D**：`fullchain_auth_flow` 61 项 **60 PASS / 1 FAIL**；唯一 FAIL 是并行会话改写 `ui-audit` 文件导致的 Z-02 旧证据假失败（T-21/T-22 前补 T-20 退出后重新登录、E-02/S-02 按当前 403“系统管理员”文案断言、证据目录放入 `team/` 后，其余均通过）。`full_chain_audit` 19 项 **16 PASS / 3 FAIL**：P0-05 弹层列表数量 0 与接口 2 不一致、P1-03b 已驳回模板状态筛选 HTTP 422、P1-06 脚本 `innerText` 参数错误；无未预期 console/pageerror，无未预期 404/5xx。
- **未验证/后续**：P0-05、P1-03b、P1-06 复核；V17/通知删除/公告后续项；真实外部模型、性能基准、物理打印/读屏、RES-01/RES-02 人工双评、决策门控项均未纳入本轮通过。
- **证据**：`docs/evidence/full-chain-20261227/` 下 current 日志、`team/lead-stageD-auth/`、`lead-stageD-pages/`；备份 `.runtime/backup/20261227-234416/` 与 `.runtime/backup/20261228-002511/`。

### 88. 通知中心后续第3项：教师侧学生提交事件通知（2026-12-28 00:38～00:45，Asia/Shanghai）

按序完成第 3 项：学生提交需教师处理的事件时，向所在班级内已授权且启用的教师写站内通知；未授权教师、管理员不发送。新增三个通知类型并迁移 CHECK 约束（`V17`）。

**改动文件**
- 迁移：`V17__teacher_event_notification_types.sql`，在 V14 CHECK 基础上扩展 `EXEMPTION_SUBMITTED`、`GROWTH_ADJUSTMENT_REQUESTED`、`GROWTH_RESUME_REQUESTED`；不改通知表结构。
- 后端：`NotificationService` 新增三个类型常量、加入类型白名单、注入 `ClassMapper` 并提供 `notifyClassTeachers`（班级启用教师批量投递，空班级/写入失败静默不影响主业务）；`ClassMapper.findEnabledTeacherIds`。
- 触发点：`ExemptionService.apply`（学生提交/重新提交免测申请 → `EXEMPTION_SUBMITTED`，链接 `/teacher/batches/{batchId}`）；`GrowthAdjustmentService.studentAdjust` 的 MANUAL 分支（计划人工调整申请 → `GROWTH_ADJUSTMENT_REQUESTED`，链接 `/teacher/growth/adjustments`）；`GrowthPlanService.requestResume` 的待确认分支（计划恢复申请 → `GROWTH_RESUME_REQUESTED`，同链接）。
- 前端：`api/notification.ts` 类型注释与 `NOTIFICATION_TYPE_LABELS` 增补「免测申请」「计划调整」「计划恢复」；类型筛选自动包含这三项。
- 测试：`NotificationImportExportIntegrationTest` n11（免测提交事件）；`GrowthIntegrationTest` a6 增补人工调整与恢复请求的教师通知断言（未授权教师不收到）。
- 验证与证据：`tests/e2e/teacher_event_notifications_flow.mjs`、`docs/evidence/ui-audit/teacher-event-notifications-20261228/`（1440/390 列表与 1440 类型筛选，共 3 张截图 + README）；`docs/api.md` 类型白名单与教师事件说明；本节、`docs/test-record.md` §64。

**行为**
- 投递对象为 `members.role_in_class='TEACHER'` 且 `users.enabled=1` 的班级教师；不查管理员、不跨班、不因教师未授权而扩大到其他教师。仅学生本人发起的免测申请触发；教师/管理员代学生提交不触发该教师事件。
- 学生提交或重新提交均生成一条教师事件；生成失败只记告警，不回滚主业务。教师从通知中心按类型筛选并点击「前往查看」进入对应批次或计划调整页。
- 通知仍遵循既有本人口令与权限：列表/未读/标记已读与未读、删除、分页筛选均复用通知中心读侧；类型过滤接受三个新类型，非法类型仍 400。

**验证（实跑）**
- 后端定向：`GrowthIntegrationTest` **19/19 通过**；`NotificationImportExportIntegrationTest` **11/11 通过**（n11 增加），0 失败/错误/跳过；V17 在独立测试库 `health_check_test_notify` 成功 clean+migrate。
- 后端全量：**19 测试类 172 项通过**，0 失败/错误/跳过，退出码 0；测试类耗时合计 41.137 s，Maven 44.148 s（00:44）。
- 前端：`NotificationCenter.test.ts` **12/12 通过**；typecheck 退出码 0；全量（`--maxWorkers=2`）**40 文件 197 项通过**，0 失败，42.45 s；Vite 构建退出码 0，2428 modules，11.49 s，输出 `.tmp-build-notify`，未覆盖 `dist`。
- 教师端 UI：无头 Edge 1440×900、390×844 打开 `/notifications`，三类标签均出现；1440 下类型筛选「免测申请」后列表仅剩 1 条。两视口横向溢出 0、真实 JS 异常 0，控制台仅登录 bootstrap 401；验收后清理三条测试通知。

**边界**：仅覆盖学生主动提交的三类事件（免测、训练计划人工调整、计划恢复）；教师/管理员提交、其他学工事件、DND/偏好、SSE/WebSocket 与外部渠道不在本项。后续第 4 项继续按序处理。

### 89. 通知中心后续第4项：免打扰/偏好、实时推送与外部渠道取舍（2026-12-28 00:46～00:48，Asia/Shanghai）

按序完成第 4 项的范围取舍，**不新增业务代码、依赖、接口、迁移、页面或测试**：本轮不做 DND/通知偏好，不引入 SSE/WebSocket，不接入短信/微信/邮件外部渠道。建议方案、成本与待确认条件见 [决策确认单 2026-12-28](决策确认单_2026-12-28_通知渠道与实时推送.md)。

**现行依据**
- 当前仅有站内通知（7 类）；读侧支持服务端分页/筛选、已读/未读、全部已读、本人软删除；`users` 表无邮箱/手机号，没有用户同意/退订和外部渠道凭据。
- `AppLayout` 已有 60s 登录可见轮询、隐藏暂停、恢复可见刷新、退出/卸载清理；`AppLayoutNotifications.test.ts` 覆盖该行为，`NotificationPanel`/`NotificationCenter` 也有既有测试，未发现必须秒级推送的业务。
- 系统公告按“发布时所有启用账号”群发，教师事件按“班级启用教师”投递；若现在引入用户级静音/偏好，会直接改变这两条已验收语义，且缺少“哪些类型可静音/哪些强制”的产品定义。

**取舍**
- **DND/通知偏好：本轮不做**。维持站内通知 + 已读/删除/筛选；若后续外部渠道接入或通知量成为真实问题，再设计按类型/渠道的用户偏好（需迁移、接口、页面、默认与强制通知规则）。
- **SSE/WebSocket：本轮不做**。继续 60s 可见轮询；若未来确有准实时需求，优先 SSE（单向、复用会话/CSRF、保留轮询降级），不选 WebSocket。
- **外部渠道：本轮不接入，只给方案**。接入前需校方账号/密钥/模板审核、用户同意与退订、联系方式与最小化/保留期；建议先邮件（若有 SMTP），再评估学校已开通的微信/企业微信，最后短信。方案包括 outbox、渠道适配器、重试/幂等、限流、模板和密钥管理，但本轮不写代码、不加依赖。

**文档与边界**
- 新增 [决策确认单 2026-12-28](决策确认单_2026-12-28_通知渠道与实时推送.md)；更新 `docs/需求实现文档.md` 顶部快照、§2.6.3 与 EXAM-04/G8 行；本节与 `docs/test-record.md` §65。无新增接口/迁移/UI，因此没有新的定向测试；当前基线仍为后端 19 类 172 项、前端 40 文件 197 项（00:44/00:45 实跑，非最终冻结）。
- 本项为“建议方案、待用户/校方确认”，不把未实现写成已实现；若用户选择实施任一后续方案，需另开开发任务包并确认前置条件。

### 90. UI 排版续查：弹窗/抽屉/操作列/极端长文本（2026-12-28 00:46～00:55，Asia/Shanghai；非最终冻结）

对第 85～89 项并行开发期间的页面做只读视觉复查，覆盖 `admin`、`teacher1`、`student_a`，390×844 与 768×1024。新增 `docs/evidence/ui-audit/fix-2026-12-27-followup/`：`before/`、`after/` 各 25 张截图，`dialog-*.json`、`actions-*.json`、`actions-mock.json`、`routes-390-768.json`、`long-text.json` 与 README。

**修复**
- 13 个固定宽度弹窗统一为 `min(原宽度, 94vw)`；`AdminGrowthTemplates` 在 520px 以下表单标签置顶、控件自适应，消除 body 内 352/335 溢出。
- 操作列：`AdminRules 210`、`AdminExtModelConsole 250`、`TeacherBatch 250`、`TeacherGrowthReviews 250`、`AdminGrowthTemplates 180`；教师批次把两组操作合并到 `.batch-actions`。无业务行的教师周报、训练模板、调整申请页用组件状态注入 mock 行补测。
- 极端长文本：`.page-wrap`、`.el-dialog__body`、`.el-drawer__body` 允许连续长串换行；弹窗/抽屉内 `el-tag` 取消强制单行；768px 及以下弹窗 body 设置 `max-height: 70vh; overflow-y: auto`。`AdminAudit` 抽屉长文本头部/正文无横向溢出。
- 未改后端接口、路由、权限、产品术语，未提交业务表单，未创建/修改业务数据；教师周报无真实业务行，操作列用 mock 值验证，不代表已写入。

**验证（实跑）**
- 路由：45 条路由 × 两种视口 × 三种角色，共 90 次；页面横向溢出 0、页面 JS 异常 0；仅 `/student/growth/reviews` 在演示库无训练计划时出现两端一致的既有 409 业务提示。
- 弹窗/抽屉：36 个 × 2 视口共打开 72 次，越界/body 横向溢出 0；操作列：实数据 + mock 行均无换行/越界/裁切。
- 长文本：教师周报详情 390 下 body 由 1762/335 恢复为 335/335，768 下由 1762/648 恢复为 648/648。
- 前端：`vue-tsc --noEmit` 退出码 0；Vitest 40 文件 197 项通过；Vite build 2428 modules 成功（输出 `.tmp-build/ui-followup-final-2`）。

### 91. 阶段 D 角色全路由套件通过（2026-12-28 00:52～00:56，Asia/Shanghai；非最终冻结）

按用户“继续执行”，在演示库 5173→18080、`HC_NOTIFICATION_READ=0`、未开启 `FULL_CHAIN_MUTATIONS` 的条件下串行执行 `full_chain_d_suite.mjs`。本会话与并行会话两轮实际运行均退出码 0（日志：[本会话](evidence/full-chain-20261227/stageD-role-suite-20261228-0052.log)、[并行 final](evidence/full-chain-20261227/stageD-role-suite-final-20261228-0103.log)）。

本会话分项：
- `full_chain_auth.mjs`：72 项通过，0 失败，资料写请求 0 次，53.6 s。
- `full_chain_admin.mjs`：19 项通过，2 项门控跳过（未开启写操作，不新建/导入临时账号），46.7 s。
- `full_chain_teacher.mjs`：21 项通过，2 项条件跳过（无待复核周报、无已授权 GB 批次），28.8 s。
- `full_chain_student.mjs`：16 项通过，9 项业务条件跳过（无本周训练/周报、无 AI 输出、无营养记录、高德无 Key 降级、无未读通知），33.5 s。
- 合计约 162.6 s，套件汇总“全部通过”。

过程中按当前 UI 修正 `full_chain_admin.mjs` 三处断言：规则详情说明改查当前可见的 `只读：已启用版本不可编辑`；审计页标题与搜索框拆分断言；小样本抑制态下“无 PNG 导出”改按 `.echart__toggle` 文本“导出 PNG”判断，不再把数据表切换按钮误判为导出入口。

**边界**：未开启写操作门控；未调用真实模型/高德；RES-01/RES-02 人工验收、A17、性能、物理打印/读屏未纳入。`full_chain_audit.mjs` 属另一条审计链路，结果见其独立日志。

### 92. V17 工作区核心 C 链复跑与阶段 D 最终结果（2026-12-28 00:47～00:57，Asia/Shanghai；非最终冻结）

并行会话在 00:44～00:46 提交 `ad278a5`/`53bf4d4`（含 V17 教师事件通知）后，本会话在隔离库/端口上复跑当前工作区：

- **阶段 A**：后端 **19 类 172 项**通过，0 失败/错误/跳过，`BUILD SUCCESS`，00:48；前端 typecheck 退出 0、**40 文件 197 项**通过、build 成功（00:48）。证据 `stageA-*-final-v17.log`。
- **核心 C（V17 当前）**：`browser_flow` **25/25**（00:54）；`growth_flow` **19/19**（00:54）；`aud_flow` **退出 0**，25.172 s（00:55）；`aud03_local` **4/4**，8.199 s（00:55）；`analytics_flow` **10/10**（00:56；`AnalyticsIntegrationTest` 13/13）。证据 `browser-flow-v17.log`、`growth-flow-v17.log`、`aud-flow-v17.log`、`aud03-local-v17.log`、`analytics-flow-v17.log`、`stageC-analytics-fixture-v17.log`。
- **阶段 D**：并行团队 `fullchain_auth_flow` **61/61**（00:46）、`fullchain_pages_flow` **61/61**（00:45）、角色全路由套件全部通过（见 §91）；本会话早先 V16 的 `full_chain_audit` 16/19 中 P0-05 未在 D1/D2 复现，P1-03b（模板 REJECTED 筛选 422）与 P1-06（脚本 innerText 参数）仍需原脚本复核。
- **测试适配**：`tests/e2e/browser_flow.mjs` 在 `/admin/audit` 增加将分页大小设为 50 的步骤（审计页已改客户端分页，默认每页 10 条，否则本链路产生的“发布成绩/复核通过/创建账号”不在首页）；改动未提交，需纳入最终审查。
- **隔离与备份**：核心 C 与 D 使用隔离库（`health_check_chain_v17`、`health_check_test`、`health_check_test_chain`）及 5177 重写代理；aud 夹具重建前备份 `.runtime/backup/20261228-005432/`；未重置开发库，未调用真实模型/高德。
- **仍未完成**：真实外部模型、性能基准、物理打印/PDF、真实读屏/跨浏览器、RES-01/RES-02 人工双评、决策门控项；P1-03b/P1-06 复核；最终冻结与提交由后续统一执行。详见[全链路快照报告](evidence/full-chain-20261227/lead-fullchain-report.md)。

### 93. 全链路最终收口：V17 五链通过、阶段 D 与 audit 单次 19/19（2026-12-28 00:47～01:08，Asia/Shanghai；非最终冻结）

用户要求“等待消息，查看构建结束后自动执行”；团队按 task-20/21/23/25 核验与补跑，最终在 V17 源码窗口（最后业务改动 00:47:49）闭环。完整证据见 [docs/evidence/full-chain-20261227/README.md](evidence/full-chain-20261227/README.md) §6、[task20-verification.md](evidence/full-chain-20261227/task20-verification.md)、[task21-verification.md](evidence/full-chain-20261227/task21-verification.md)、[task25-audit-single.md](evidence/full-chain-20261227/task25-audit-single.md)。

- **阶段 A（V17）**：后端 **19 类 172 项**全通过（stageA-backend-final-v17.log）；前端 typecheck 通过、Vitest **40 文件 197 项**、build 成功（stageA-*-final-v17.log）。
- **阶段 C（V17 五链全部通过）**：browser_flow 25/25、growth_flow 19/19、aud_flow PASS 25.172s、aud03_local 4/4 8.199s、analytics_flow 10/10；证据 *-v17.log。此前外部 00:05–00:28 也有一轮通过证据（browser/growth/aud/aud03/analytics 非 v17 日志）；不得再把阶段 C 写成“未完成”。
- **阶段 D（V17）**：外部 fullchain_auth_flow 61/61、fullchain_pages_flow 61/61；团队/外部 full_chain_d_suite.mjs 四角色套件全部通过（stageD-role-suite-final-20261228-0103.log）；full_chain_audit.mjs 单次 v2 在 health_check_chain_v17 + 18081/5176/5177 + 01:04:12 新版脚本上 **19/19 PASS、0 FAIL/0 SKIP、退出码 0**（01:06:14–01:07:47，wall 92.4s；26 张截图+1 CSV；task25v2-audit-single.log、team/audit-single-19-v2/）。v1（chain_final）16/1/2 为夹具缺 SCHEDULED 无日志课次 + 旧脚本未豁免预期 409，保留记录。
- **产品修复**：GrowthTemplateService 允许 status=REJECTED 筛选（教师端“已驳回”422）；V17 audit P1-03b 通过。其余 audit 早期失败均为脚本/夹具问题（P0-05 时序、P1-06 page.innerText、P1-04/04b 夹具）。
- **团队边界**：team-20 复用/核验 external 五链；task-25 v2 核验时外部 18080/5173/5175 残留 preview 未停、未动 external 原始日志；18081/5176/5177 已释放；无我方残留进程。
- **仍未完成**：未提交/未最终冻结（HEAD af4d99a + dirty 200+）；H-04c 按组提交和日志 force-add、H-03 最终数字统一待做；物理打印/PDF、真实读屏、真实外部模型/高德、RES-01/RES-02 人工双评、决策门控项未验证；外部个别 README 仍有旧数字（team/lead-stageD-auth、D-results-final.md），已在本团队核验文档标注。

### 94. 顶栏账户区“去 UI 味”视觉精修与回退备份（2026-12-28 01:16～01:25，Asia/Shanghai；未提交）

依据用户“先改动、留取备份”的要求，在 §82 已实现的账户菜单、切换账号与退出登录基础上，仅做前端视觉与交互细节精修；未改会话逻辑、路由、接口、后端、数据库或验证机制。核心流程仍以 §82 为准。

**备份**
- 改动前原文件备份：`.runtime/backup/account-menu-visual-20261228-011611/`（6 个文件 + `manifest.json` + `restore.ps1`）。恢复脚本已在隔离目录实际执行并逐文件 SHA-256 校验通过；恢复命令见 `RESTORE.md`。备份目录不入库。
- 备份中的 `docs/progress.md` 已包含工作区并行的 §90～§93，恢复该文件不会丢失并行记录。

**改动**
- `frontend/src/layouts/AppLayout.vue`：删除触发器遗留左边框；头像改为中性方底加 1px `--color-border`，避免主色过度强调；登录名升为 `--text-xs` 并加省略；箭头图标改为 14px 上下箭头条件渲染，移除旋转过渡；菜单宽 216px、`max-width: calc(100vw - var(--space-4))`、圆角 `--radius-md`；退出项 hover 统一 `--color-bg-hover`，不再使用 danger-soft；补充触发器与菜单项 `:active` 态。账户结构、ARIA、键盘、命令分发、pending、通知清理、切换/退出逻辑均未改。
- `frontend/src/views/LoginView.vue`：切换提示移除 `InfoFilled` 填充图标，保持纯文字主色提示条；登录成功提示由“欢迎回来…”改为“登录成功”；`switched=1` 忽略 redirect 的逻辑未改。
- `frontend/src/layouts/__tests__/AppLayoutAccountMenu.test.ts`：新增“取消切换确认不退出、pending 清除后可再次展开”的 1 项用例（共 9 项）。
- 未改 `tests/e2e/browser_flow.mjs`：§82 已把 `logoutUI()` 改为“账户触发器 → `.topbar__logout` → 确认退出登录”，本次核对保留。
- 本文件。

**验证（实跑）**
- 环境：本会话 PATH 无 npm；使用 DSH Node v24.21.0 直接执行等价命令（vue-tsc、vitest、vite）。工作区 5173/18080/3307 运行中。
- `vue-tsc --noEmit`：退出码 0。
- Vitest：**40 文件 198 项全部通过**（0 失败；账户菜单 9、LoginView 8、AppLayoutNotifications 1）。日志 `.runtime/account-menu-verify/vitest.log`。
- Vite build：成功，2428 modules，8.66 s；日志 `.runtime/account-menu-verify/build.log`。
- 无头 Edge 定向浏览器：**120 项检查通过**（1440/1100/768/390；四个视口文档/body/顶栏横向溢出均 0；216px 菜单边界均在视口内；390px 头像可点击、登录名/角色标签隐藏；菜单宽/圆角/边框/项高/字号/危险色、Esc 焦点、ArrowDown 聚焦、切换账号确认文案与 `/login?switched=1`、无 redirect、提示条样式、无填充图标、无旧账号密码预填/本地存储、带 redirect 的 switched 入口登录 teacher1 落 `/teacher`、退出登录确认与“已安全退出”、退出后受保护页回登录页）。
- 浏览器证据：`.runtime/account-menu-verify/report.json`、`account-menu-{1440,1100,768,390}.png`、`login-switched-390.png`；仅本地，未写入 `docs/evidence`。未运行完整 `browser_flow.mjs`、后端测试、性能或真实模型。

**边界**
- 未改后端、SecurityConfig、数据库迁移、接口、路由或会话机制；未新增依赖。演示账号 `student_a`、`teacher1` 登录/切换/退出产生常规 LOGIN/LOGOUT 审计；未改账号资料和业务数据。未提交、未推送。

### 95. 账户确认框去警告图标与危险按钮语义（2026-12-28 01:26～01:30，Asia/Shanghai；未提交）

继续处理 §94 遗留的确认框细节：切换账号与退出登录不再向 `ElMessageBox.confirm` 传 `type: 'warning'`，移除 Element Plus 默认的黄色警告图标；改为 `confirmButtonType`——切换账号主按钮为 `primary`，退出登录主按钮为 `danger`。确认框标题、正文、确认/取消按钮文案保持不变。

**改动文件**
- `frontend/src/layouts/AppLayout.vue`：`terminateSession` 的确认选项由 `type: 'warning'` 改为按 reason 映射 `confirmButtonType`；未改会话终止、通知清理、pending 或跳转逻辑。
- `frontend/src/layouts/__tests__/AppLayoutAccountMenu.test.ts`：同步两处确认选项断言（切换 `primary`、退出 `danger`）。
- 本文件。

**备份**
- 本轮开始前的 3 文件备份：`.runtime/backup/account-menu-confirm-20261228-012632/`（AppLayout、账户菜单测试、本文件）；恢复脚本已隔离执行并逐文件 SHA-256 校验通过。
- §94 的 6 文件基线备份 `.runtime/backup/account-menu-visual-20261228-011611/` 保留不变。

**验证（实跑）**
- `vue-tsc --noEmit`：退出码 0；Vitest：**40 文件 198 项全部通过**；Vite build：成功，2428 modules，9.66 s。
- 无头 Edge 定向浏览器（390×844，**20 项检查通过**）：两个确认框均无 `.el-message-box__status` 警告图标、仅保留关闭图标；切换账号主按钮含 `el-button--primary` 且计算背景等于 `--color-primary`；退出登录主按钮含 `el-button--danger` 且计算背景等于 `--color-danger`；两个确认框均在 390px 视口内；取消切换不退出；确认退出后回到 `/login` 并提示“已安全退出”。
- 证据：`.runtime/account-menu-verify/confirm-report.json`、`switch-confirm-390.png`、`logout-confirm-390.png`；仅本地。§94 的 120 项菜单/切换/退出检查保留；本轮只验证确认框变更，未重跑完整 `browser_flow.mjs`、后端测试或真实模型。

### 96. 回退：移除附近运动场所「空间分析工具」双页签（2026-12-28 02:10～02:18，Asia/Shanghai；未提交）

按用户“空间分析工具删除，不要其下的两个功能”要求，撤回本轮新增的附近运动场所空间分析模块：
- `frontend/src/views/student/StudentExtVenues.vue`：删除「空间分析工具」标题、两张大卡片页签（「场所分布图」「点位热力分析」）及地图/热力面板包装，恢复原有 `PageHeader` → 筛选面板 → 降级提示 → 加载/授权/错误/空态 → 结果列表/分页顺序；保留并行会话的中心点来源、定位、排队重载、高级设置与结果逻辑。
- 删除 `frontend/src/components/VenueHeatmap.vue` 与 `frontend/src/components/__tests__/VenueHeatmap.test.ts`。
- `frontend/src/views/__tests__/StudentExtVenues.test.ts`：移除本功能新增的 2 项页签测试，保留原 8 项。
- `frontend/src/styles/main.css`：移除本轮新增的 `--color-spatial-blue` / `--color-spatial-cyan` / `--color-spatial-soft` 三个令牌。
- `outputs/spatial-analysis-tool/` 的独立设计稿不属于当前页面功能，保留未删。
- 本文件。

**验证（实跑）**
- `vue-tsc --noEmit`：退出码 0。
- Vitest：**41 文件 206 项全部通过**；`StudentExtVenues.test.ts` 8 项保持通过。
- Vite build：成功，2428 modules，10.09 s。
- 无头 Edge（真实 `student_a` 登录与真实高德接口）：页面不再包含「空间分析工具」「场所分布图」「点位热力分析」；原 h1「附近运动场所」、筛选面板、20 条场所结果仍显示；1440/390 文档与 body 横向溢出均为 0。
- 证据 `.runtime/venue-tabs-verify/removed-1440.png`、`removed-390.png`、`rollback-vitest.log`、`rollback-build.log`。
- 未改后端、接口、路由或数据库；未提交、未推送。

### 97. 全局功能搜索与快捷跳转（FR-07，仅前端，2026-12-28 02:17～02:36，Asia/Shanghai；未提交）

按 `docs/需求分析.md` §3.6、§4、§8.1 第 9 条实现前端功能搜索；不新增后端接口、数据库迁移或权限模型，不改 `SecurityConfig` 与既有路由守卫。保留工作区并行未提交改动，未执行 reset/checkout/stash/clean/commit。

**改动文件**
- 新增 `frontend/src/config/featureSearch.ts`：集中维护页面别名，提供从路由元数据生成索引和标题/别名匹配排序的纯函数。
- 新增 `frontend/src/components/FeatureSearch.vue`：顶栏搜索入口、搜索面板、键盘/焦点交互与当前角色索引。
- `frontend/src/layouts/AppLayout.vue`：仅在顶栏右侧挂载 `<FeatureSearch />`，保留原有账户菜单、通知、切换账号与退出逻辑。
- 新增 `frontend/src/components/__tests__/FeatureSearch.test.ts`：16 项。
- 文档：`docs/需求实现文档.md`、`docs/需求分析.md`、`docs/progress.md`、`docs/test-record.md`、`README.md`。

**实现要点**
- 入口与交互：所有已登录角色在顶栏看到“搜索功能”入口；桌面 `Ctrl+K` / `Cmd+K` 打开，`Esc` 关闭，方向键上下选择，`Enter` 或点击跳转，输入框自动聚焦；触发器原生 `button`、可聚焦并有 focus-visible 样式；`window` 快捷键监听在组件卸载时移除。
- 索引与过滤：使用 `router.getRoutes()`，只取 `meta.title` 存在且 `meta.roles` 包含当前角色的静态路由；排除 `meta.public`、含 `:`/`*` 的动态路由、根布局/无标题路由；保留通知中心、个人中心等 `hideInMenu` 静态页；不显示无权限标题/路径。
- 别名与排序：标题、`eyebrow` 与集中维护的中文别名均可匹配，不区分大小写并 trim；标题精确/前缀优先，其后标题包含、别名/关键词、模块名；同分保持路由原始顺序；空输入展示当前角色可访问页面，无匹配显示“未找到匹配功能”。
- 权限边界：点击结果调用既有 `router.push(path)`，不拼接参数、不绕过路由守卫；不请求任何后端接口，不查询学生、成绩、账号、日志或 AI 内容；不新增后端 API、表、迁移或权限模型。
- 可访问性：搜索面板使用 Element Plus Dialog 的焦点管理与遮罩，触发器/输入框/结果具备 `aria-label`、`aria-expanded`、`role=combobox/listbox/option`、`aria-activedescendant`，结果可用鼠标或键盘操作。

**验证（实跑）**
- 环境：本机 Node 22.23.4 + npm 10.9.9；后端 18080 未改动。日志目录 `.runtime/fr07-search-verify/`。
- `npm run typecheck`：退出码 0（`final-typecheck.log`）。
- `npm test -- --run`：退出码 0；**43 文件 238 项全部通过**，其中 `FeatureSearch.test.ts` 16 项。定向 4 文件 32 项也通过（FeatureSearch 16、AppLayoutAccountMenu 9、AppLayoutNotifications 1、router 6）。
- `npm run build`：退出码 0；**2432 modules，13.40s**（`final-build.log`）。
- 定向无头 Edge（最新生产构建，临时 preview）：1440/390 两个视口通过；`Ctrl+K` 打开并自动聚焦输入框，搜索“改密”命中个人中心并用 Enter 跳转 `/account`，跳转后关闭面板并清空关键词，`Esc` 关闭；390px 触发器为 32px 图标按钮、页面与顶栏无横向溢出、通知铃铛与账户入口可见、面板未越出视口。证据 `browser-check.log`。
- 全量运行期间并行会话的临时 `_tmp_select.test.ts` 与 `StudentHistory` 一条用例一度造成瞬时失败；并行修改结束后最终全量通过。

**未执行项与环境观察**
- 检查时运行中的 5173 Vite 实例（PID 49228，00:17 启动）所服务 AppLayout 模块未包含新组件；本轮未重启共享 5173，使用最新构建的临时 preview（5190，代理请求 Origin 重写到已允许的 5173）完成定向检查。后续 02:43 已重启 5173 并完成全系统 UI 复查，见 §101。
- 未执行完整浏览器 E2E、后端测试、性能基准、真实模型/高德调用；未新增依赖、后端 API、迁移或权限变更；未提交、未推送。

### 98. 附近运动场所改为固定每页 5 条 + 服务端分页（FR-02 子项，2026-12-28 02:32～02:45，Asia/Shanghai；未提交）

按用户要求与学生端 §8.1 第 10 条，将 /student/ext/venues 从“每页 10 条 + 加载更多/无限滚动”改为“固定每页 5 条 + 分页换页”；只改前端页面与测试，保留工作区并行未提交改动，未执行 reset/checkout/stash/clean/commit。

**改动文件**
- frontend/src/views/student/StudentExtVenues.vue：PAGE_LIMIT=5；移除 loadingMore/loadMoreError/
etryLoadMore/loadMoreSentinelRef/IntersectionObserver/loadMore 及“加载更多/正在加载更多/已显示全部”文案与哨兵；新增 page、pendingPage、pageLoading、pageError、totalPages、showPagination；load() 新搜索固定 page=1；新增 
equestPage()/
etryPage()。
- frontend/src/views/__tests__/StudentExtVenues.test.ts：重写分页相关测试，共 15 项；保留/补充授权、定位、高级设置、地图入口、卡片结构测试。
- docs/需求实现文档.md：更新 F4/F5 行并新增 §2.3.1（每页 5 条、服务端分页、无加载更多、改动与测试证据）；不改写历史冻结基线。
- docs/progress.md、docs/test-record.md：本记录与 §69。

**分页实现**
- 首次搜索传 page=1, limit=5；翻页使用最近一次 lastSearch 的坐标/关键词/类型/范围/坐标系，传目标页与 limit=5；成功后用响应 venues 整体替换当前页，不追加旧页。
- 保留 
equestSeq：快速连续翻页仅采用最新目标页响应；新搜索/定位/恢复默认/筛选变化/重新搜索均使旧响应失效并回到第 1 页。
- 保留当前页结果和页码的局部翻页：pageLoading 时显示“正在加载第 X 页…”，不清空页面、不显示全屏 loading；失败时显示“加载失败：…”与“重试”，保留当前页列表/页码，
etryPage() 只重发目标页；取消/完成不覆盖旧页。
- 分页控件：el-pagination，:current-page="page"、:page-size="PAGE_LIMIT=5"、:total="total"、:pager-count="5"、background、layout="total, prev, pager, next"，不显示 sizes/jumper；showPagination = total > 5 && totalPages > 1；总数 ≤5 或 1 页时不渲染。390px 下 pagination-bar 居中/换行、无页面横向溢出。
- 保留定位、搜索、CONSENT_REQUIRED 授权拦截并跳转 /student/growth/consents、数据来源/缓存降级提示、地图应用入口、图片三态等既有功能。

**验证（实跑）**
- npm run typecheck：退出码 0。
- npm test -- --run：**43 文件 240 项全部通过**；StudentExtVenues.test.ts **15 项**通过（默认 page=1/limit=5、8 条分页点击第 2 页仅剩 3 条、总数 ≤5 隐藏分页、关键词/类型/范围/定位/恢复默认/重新搜索回到第 1 页、翻页失败保留当前页并重试、快速翻页过期响应保护、CONSENT_REQUIRED 授权跳转、定位/高级设置/地图入口/卡片结构）。退出码 0。
- npm run build：成功（Vite 构建通过），退出码 0。
- 无头 Edge（最新构建，mock 8 条数据）：第 1 页 5 条、el-pagination 存在且无 sizes/jumper；点击第 2 页后仅显示第 6～8 条、当前页=2；390px 页面横向溢出 0、分页控件宽 358px。真实高德当前结果集仅 5 条（分页隐藏符合口径）；无 console/page 业务错误。

**未执行/边界**
- 未运行完整浏览器 E2E、性能基准、真实模型/高德调用；未改后端接口、数据库/迁移、路由、权限或 FR-07 搜索框；未提交/推送。并行会话改动（FR-07 等）保留。

### 99. EXAM-03 成绩确认、公示与申诉（V18，2026-12-28 02:18～02:46，Asia/Shanghai；未提交）

按 `docs/EXAM-03_成绩确认公示与申诉_需求与实现提示词.md` 实现学生确认/公示/申诉与教师/管理员处理闭环；未改既有成绩/报告/免测/更正修订状态机与既有 `MyTestSummary`/`StudentTestDetailResponse`/`TestDetailResponse` 字段。工作区并行改动（FR-07、V19/V20、场地分页等）全部保留；未提交、未执行 git 写操作。

**改动文件**
- 后端新增：`V18__score_publicity_appeals.sql`（`score_confirmations`、`score_appeals`、通知类型 CHECK 扩展）、`ScorePublicityController`、`ScoreAppealStaffController`、`ScorePublicityService`、`ScoreAppealService`、`ScoreConfirmation`/`ScoreAppeal`、`ScoreConfirmationMapper`/`ScoreAppealMapper`（含 XML）、`ScorePublicityProperties` 及 7 个 DTO；修改 `TestService.publish`（旧成绩 PENDING/ACCEPTED 申诉自动转 `CORRECTED`）、`NotificationService`（4 类 `SCORE_APPEAL_*` 通知与白名单）、`application.yml`（公示期配置）。
- 前端：`views/student/StudentHistory.vue` 新增「成绩确认与申诉」页签（`?tab=appeals`、公示截止、确认/申请复核/撤回/弹窗校验）、`views/teacher/TeacherBatch.vue` 新增「成绩申诉」页签（`?tab=appeals`、状态/关键词筛选、驳回/受理弹窗、跳转修订）；`api/student.ts`/`api/teacher.ts`/`api/types.ts`/`api/notification.ts` 与 `utils/format.ts` 增补 API、类型、通知/审计标签；测试 `StudentHistory.test.ts` 9 项、`TeacherBatchAppeals.test.ts` 5 项及通知/格式相关断言。
- 文档：`docs/api.md` 第 16 节、`docs/需求实现文档.md`（EXAM-03 已实现与边界）、本节、`docs/test-record.md` §70、`README.md`、`docs/AI交接_未完成子任务清单_2026-12-27.md`、`docs/功能检查与不足点清单.md`；UI 排版证据 `docs/evidence/ui-audit/exam03-20261228/`。

**接口与关键口径**
- 学生（仅 STUDENT，`/api/v1/me`）：`GET /score-publicity`、`POST /tests/{id}/confirmation`、`POST /tests/{id}/appeals`、`POST /score-appeals/{id}/withdraw`；教师/管理员（TEACHER/ADMIN，`/api/v1`）：`GET /batches/{batchId}/score-appeals?status=&keyword=`、`POST /score-appeals/{id}/reject`、`POST /score-appeals/{id}/accept`。均沿用 Session + CSRF；未登录 401、越权 403、他人资源 404、缺失 CSRF 按既有规则拦截。
- 仅当前发布版本（`is_current=1 AND status='PUBLISHED'`）可确认/申诉；公示期 `publicityEndsAt=published_at+window-days`（默认 7、1～30 可配、每次动态计算），过期 409 `PUBLICITY_WINDOW_CLOSED`。确认幂等且不改分；每 `(test_id,student_id)` 终身一条申诉，撤回/重复再提交 409 `APPEAL_ALREADY_EXISTS`；申诉 `10～500` 字、处理意见 `2～500` 字沿用统一 422 `VALIDATION_ERROR`（原文 AC-06 写 400，未改全局异常风格）。
- 教师受理在存在进行中修订时返回 409 `ACTIVE_REVISION_EXISTS` 并保持 PENDING；成功受理调用既有 `TestService.createRevision` 生成 DRAFT 更正修订并返回 `revisionTestId`；更正修订发布后旧成绩上 PENDING/ACCEPTED 申诉自动 `CORRECTED`、记录 `revision_test_id`、写审计并通知学生。`TestService` 仅注入 `ScoreAppealMapper` 避免循环依赖。
- 通知新增 `SCORE_APPEAL_SUBMITTED/ACCEPTED/REJECTED/CORRECTED`（链接分别为教师批次申诉页/学生历史申诉页）；审计新增 `SCORE_CONFIRMED` 与 5 个 `SCORE_APPEAL_*` 动作。

**验证（实跑）**
- 后端定向：`ScoreAppealIntegrationTest` **13/13 通过**（0 失败/错误/跳过；surefire 最新 6.016 s；覆盖 AC-01～AC-16，含过期、幂等、重复/撤回、越权 404/403、驳回、受理创建修订、409 冲突、发布自动 CORRECTED、通知/审计）。
- 后端全量：当前 **20 个测试类 185 项全部通过**（0 失败/错误/跳过；`exam03-backend-full.log` 185/185，BUILD SUCCESS，58.846 s；最新 surefire 汇总同）。
- 前端：`npm run typecheck` 退出码 0（02:44）；`npm test -- --run` **43 文件 242 项全部通过**（0 失败，02:43～02:44，含并行通知/场地改动；本轮 EXAM-03 定向 4 文件 34 项通过：StudentHistory 9、TeacherBatchAppeals 5、NotificationCenter 14、format 6）；`npm run build` 退出码 0，Vite 22.02 s（`.runtime/exam03-build-current.log`）。
- 界面：390/768 只读排版复查通过（无横向溢出、教师操作列 190px 同处一行、弹窗在视口内；见 `docs/evidence/ui-audit/exam03-20261228/README.md`）；隔离库定向 UI 跑通学生确认/申请复核与教师申诉列表（截图见 `.runtime/exam03-*-390/768.png`），未将 mock 排版检查写成真实接口验收。
- 测试数字含并行工作区改动；本轮新增后端测试 13 项、前端 EXAM-03 相关新增/扩展用例；实现会话未运行完整浏览器 E2E、性能基准；真实模型/高德未纳入。
- **浏览器全生命周期补验（lead，02:53～02:54，隔离环境）**：当前源码独立构建后端 18083 + 新库 `health_check_exam03_lead`（外部模型关闭，固定模板报告）+ 当前前端 5173（仅将 /api/v1 转发到 18083）；学生确认/提交申诉 → 教师驳回/受理 → 更正修订评分/报告/复核/发布 → 通知与页面状态。**29 项通过、0 失败；发现 1 个需求口径缺口**：更正发布后学生页不展示原申诉的“已更正”状态（`/me/score-publicity` 只返回当前发布记录；FR-12 却要求学生页显示）。未改产品源码；完整证据与口径选项见 [docs/evidence/exam03-verify/README.md](evidence/exam03-verify/README.md)。用户于 02:57 裁决选择 **A：保持当前“只读当前发布”的接口口径**，本轮不改产品代码，该差异登记为已知口径边界。02:58 按 A 完成文案清理：移除 `StudentHistory.vue` 无效的 `CORRECTED` 申诉状态分支及“本页状态自动更新为已更正”承诺，改为“新成绩会出现在‘全部记录’并通过站内通知告知”；同步 `EXAM-03` §2.8/§2.12 FR-12、`docs/api.md` §16 与 `docs/需求实现文档.md`；接口、数据库、状态机、教师端 `CORRECTED` 展示、通知与审计均未改。

**边界**
- 仅站内通知与既有更正修订链；未实现附件上传、公共成绩公示榜/导出、缓测补测、毕业综合成绩、隐私合规等其他范围；未改既有接口返回结构与权限模型；未提交/推送。

### 100. 通知中心可扩展项：用户归档/恢复、公告草稿删除/撤回恢复、周报待复核教师事件（2026-12-28 02:36～02:52，Asia/Shanghai）

按用户“执行”推进通知中心可继续扩展的产品项：用户删除的通知可归档并恢复；公告草稿可删除、已撤回公告可恢复发布；学生生成周报待复核时通知班级教师。既有未提交改动保留。

**改动文件**
- 迁移：`V19__notification_user_archive.sql`（`notifications.archived_by_user` + 索引，用于区分用户归档与公告撤回软删除）；`V20__growth_review_notification_type.sql`（通知 CHECK 增 `GROWTH_REVIEW_SUBMITTED`）。
- 后端：`NotificationMapper` 新增 archived 查询/恢复（恢复仅限本人用户归档，且公告已撤回时不得恢复；公告级恢复只恢复 `archived_by_user=0` 的副本）、`NotificationService` 增加 `archivedOnly` 列表/恢复与周报类型、`NotificationController` 增 `GET archivedOnly` 与 `POST /{id}/restore`；`AnnouncementMapper/Service/Controller` 增草稿删除与已撤回复恢复；`GrowthReviewService` 生成 PENDING_REVIEW 周报后通知班级教师。
- 前端：`NotificationCenter.vue` 增「已归档」页签（仅恢复操作、主按钮禁用、全部已读禁用、删除/恢复后重载）；`api/notification.ts` 增 archivedOnly/restore 与「周报待复核」标签；`AdminAnnouncements.vue` 增草稿删除/恢复按钮与确认；`api/announcement.ts`、`format.ts` 审计标签；对应测试。
- 测试与证据：`NotificationImportExportIntegrationTest` 新增 n12（用户归档/恢复）与 n13（公告草稿删除、撤回恢复及用户归档边界）；`GrowthIntegrationTest` 补周报待复核教师通知断言；`tests/e2e/notification_archive_restore_flow.mjs`、`announcement_lifecycle_flow.mjs`、`teacher_review_notification_flow.mjs`；`docs/evidence/ui-audit/notification-extensions-20261228/`（10 张截图 + README）；`docs/api.md` §15.1/§15.4；本节、`docs/test-record.md` §71。

**行为边界**
- 用户删除写入 `archived_by_user=1`；已归档页只显示本人归档，公告撤回产生的副本不在其内；公告撤回期间用户归档副本也不显示，待公告恢复后可显示并恢复。管理员不能代恢复；重复/他人/公告已撤回统一 404。旧 `deleted_at` 记录默认 `archived_by_user=0`，不开放历史恢复（迁移无法区分旧数据）。
- 公告仅 `DRAFT` 可删除、仅 `REVOKED` 可恢复；恢复不复活用户本人归档副本；草稿删除硬删除、无通知；越权仅 ADMIN；审计新增 `ANNOUNCEMENT_DELETE/RESTORE`。
- 周报 `generate` 只在新建 `PENDING_REVIEW` 周报时发送 `GROWTH_REVIEW_SUBMITTED`，相同数据版本重复生成不重复通知；只通知班级启用教师，未授权不通知。

**验证（实跑）**
- 后端定向：`NotificationImportExportIntegrationTest` **13/13 通过**（含 n12/n13，02:47）；`GrowthIntegrationTest` **19/19 通过**（02:44，周报通知断言）。
- 后端全量：**20 测试类 / 187 项通过**，0 失败/错误/跳过，退出码 0；测试类耗时合计 49.189 s，Maven 52.778 s（02:47～02:48）。当前全量还包含并行 V18 成绩申诉等资产。
- 前端定向：`NotificationCenter.test.ts` **14/14**、`AdminAnnouncements.test.ts` **5/5**、`format.test.ts` **6/6** 通过；typecheck 退出码 0。
- 前端全量（`--maxWorkers=2`）：**43 文件 / 242 项通过**，0 失败，56.39 s；Vite 构建退出码 0，2432 modules，13.63 s，输出 `.tmp-build-notify`。
- 浏览器：归档/恢复（390×844、1440×900）、公告草稿删除/撤回恢复（1440×900）、周报待复核类型（390/1440）均实跑；页面横向溢出 0、真实 JS 异常 0，控制台仅登录 bootstrap 401。验收后清理测试通知/公告/审计；开发库已迁移至 V20，后端 JAR 已更新。

**边界**：不实现 DND/通知偏好、SSE/WebSocket、外部渠道（沿用 [决策确认单 2026-12-28](决策确认单_2026-12-28_通知渠道与实时推送.md)）；不提供公告物理删除/定时/定向、历史旧数据恢复、公告撤回后保留用户已归档副本的独立恢复入口，也不增加其他教师事件。

### 101. FR-07 后续：开发服务器恢复与全系统 UI 复查（2026-12-28 02:43～02:56，Asia/Shanghai；未提交）

用户反馈“搜索栏在哪”，并要求检查整个系统 UI 与残留问题。本轮为只读界面复查，未改搜索组件、路由、权限、后端或迁移；只补了一处开发服务器监听配置。

**根因与恢复**
- 检查时 5173 的旧 Vite 进程（PID 49228，00:17 启动）服务的 AppLayout 模块仍不含 `FeatureSearch`，因此页面看不到搜索入口。
- 首次按默认配置重启后，开发服务器因并行 Vitest 在 `frontend/src/views/__tests__` 下生成 `.tmpdir` 临时文件触发 `EBUSY` 文件监听异常退出；改用已有 `.tmp-build/vite.audit.config.mjs`（忽略临时目录）重启，当前 PID 15584，`http://127.0.0.1:5173` 已服务当前代码。
- 为防止 `npm run dev` 再次被测试临时目录打崩，将同样的 `server.watch.ignored`（`.tmp*`、`*.tmpdir`、`.tmp-build`）补进 `frontend/vite.config.ts`。只改开发服务器配置，不影响业务代码、API、路由或数据库。
- 搜索入口位置：顶栏右侧、通知铃铛左侧；>1100px 显示“搜索功能 + Ctrl K”，≤1100px 收为 32px 搜索图标（保留 `aria-label` 与 `title`）。

**检查结果（实跑）**
- 顶栏：`admin`/`teacher1`/`student_a` × 1440/1200/1100/1024/768/390 共 18 组；搜索入口、通知铃铛、账户入口、移动菜单/折叠按钮均可见且互不重叠；页面、顶栏、顶栏右侧横向溢出均为 0。账户菜单在 1440/390 均位于视口内，与搜索入口不重叠。
- 静态路由：3 个角色共 44 条角色可访问路由 × 1440/390，共 88 次加载；无页面/顶栏溢出、无页面 JS 异常、无顶栏控件隐藏、无 `undefined`/`NaN` 文本占位、无破图。仅两处既有行为：`/student/growth/meals` 加载时调用既有推荐 `POST /growth/me/meals/recommend`；`/student/growth/reviews` 在无本周训练计划时返回既有 409（§90 已记录）。
- 动态详情与 EXAM-03：`/student/history?tab=appeals`（2 张卡片，390 下申诉弹窗在视口内且无溢出）、`/teacher/batches/2`（1440/390，5 个页签全部可见，成绩申诉页为空态且工具栏无溢出）、`/teacher/batches/2/analytics`、`/teacher/tests/1`、`/admin/rules/3` 均无横向溢出；教师申诉行/受理弹窗及长文本已有 `docs/evidence/ui-audit/exam03-20261228/README.md` 的 390/768 证据。
- 公共页与壳层：登录、403、404 在 1440/390 无溢出；移动侧栏可打开；通知弹层在 390 宽度 358px 且在视口内。当前 5173 的搜索面板在 390/1440 下可用 `Ctrl+K` 或点击打开，输入框聚焦，搜索“改密”命中个人中心，Esc 关闭，面板无溢出。
- 复查期间并行会话重建/重启了后端：新申诉接口最初出现 404，后端重启后恢复；这是运行前后端版本同步问题，不属前端 UI 缺陷。
- 证据：`.runtime/ui-audit-20261228/`（topbar/routes/dynamic/shell JSON、控制台与截图）；搜索入口截图 `topbar-{student,teacher,admin}-{1440,390}.png`、`search-panel-390.png`。
- 验证：`npm run typecheck` 退出码 0；`npm test -- --run` 退出码 0，**43 文件 242 项全部通过**；`npm run build` 退出码 0，2432 modules，12.51s。未运行完整浏览器 E2E、后端测试、性能基准或真实模型；未提交、未推送。

**边界**：教师端演示库当前没有申诉行，因此“成绩申诉”页在本轮真实数据中只验证了空态；带数据的行操作与受理/驳回弹窗依据既有 EXAM-03 只读排版证据。≤1100px 搜索入口为图标形态，桌面端完整标签仅在更宽视口显示。开发服务器当前仍使用 audit 配置运行，主配置已补忽略规则，后续由 `npm run dev` 启动也会生效。

### 102. 通知中心长标题极端文本溢出修复（2026-12-28 02:56～03:00，Asia/Shanghai；未提交）

在通知中心只读排版补查中发现：`/notifications` 的通知标题为横向 flex 子项，遇到连续长串时撑宽整行。以 mock 标题在 390/768 实测：

- 390：页面横向溢出 1216，行 `scrollWidth/clientWidth=1573/324`；
- 768：页面横向溢出 842，行 `1577/702`。

**修复**
- `frontend/src/views/NotificationCenter.vue`：`.notice__title` 增加 `min-width: 0; max-width: 100%; overflow-wrap: anywhere;`。
- `frontend/src/styles/main.css`：长文本规则补充 `.page`，覆盖未使用 `.page-wrap` 的 `NotificationCenter`、`AdminAnnouncements`、`AdminOpsOverview`。

**验证**
- 390/768 复测：页面横向溢出 0，通知行 `324/324`、`702/702`；标题可换行；未点击恢复/删除。
- 证据：`docs/evidence/ui-audit/notification-title-wrap-20261228/`（4 张前后截图 + README）。
- 当前工作区前端：`vue-tsc --noEmit` 退出码 0；Vitest **43 文件 242 项**通过；Vite build 成功（2432 modules）。
- 边界：未运行完整浏览器 E2E、后端测试、性能或真实模型；未改后端、接口、路由、权限；本轮未执行写操作。全量路由巡检中观察到并行新增的 SSE 前端请求 `/api/v1/notifications/stream` 在未同步的后端上返回 403，与本 CSS 修复无关，待并行 SSE/后端重启收口。

### 103. FR-08 体测组织进度与教师工作量（后端只读聚合 + 前端 `/admin/overview`，2026-12-28 03:01～03:06，Asia/Shanghai；未提交）

按 `docs/FR-08_体测组织进度与教师工作量统计_需求与实现提示词.md` 与 `docs/需求分析.md §3.7` 实施；只新增只读接口与管理员总览增强，不改教师端/学生端，不新增迁移、依赖或外部调用。

**后端**
- 新增 `backend/src/main/java/com/healthcheck/dto/AdminTeacherWorkloadResponse.java`（`Summary`/`TeacherWorkload` 嵌套记录）、`service/TeacherWorkloadService.java`；`AnalyticsController` 新增 `GET /api/v1/analytics/admin/teacher-workload`（ADMIN），`UserMapper` 新增只读 `findByRole` 以包含停用教师。
- 聚合口径：`term` 先去空白，空=全部；`availableTerms` 按 `batches` 最近 id 降序去重；教师范围为全部 `role='TEACHER'` 账号（含停用）；授权班级取当前 `members.role_in_class='TEACHER'`；负责批次仅归 `batches.created_by`，管理员/无创建人批次只计全校汇总；所有人数复用 `BatchService.stats` 并按批次累加；完成率复用 `AnalyticsResponse.Rate`（den<=0 为 null）；教师按 `batchCount` 降序、`teacherId` 升序；未知学期返回 200 空结果并追加提示。
- 服务只读 `@Transactional(readOnly=true)`，不写审计/通知/业务状态；响应不含学生个人明细。既有 `BatchStats`/`BatchSummary`/`AnalyticsResponse`/`AdminAnalyticsResponse` 结构未改。

**前端**
- `frontend/src/api/types.ts` 新增 `AdminTeacherWorkload`、`TeacherWorkloadRow`、`AdminTeacherWorkloadSummary`；`api/admin.ts` 新增 `getAdminTeacherWorkload(term?)`；`api` 使用 `/analytics/admin/teacher-workload`，空 term 不传参。
- `AdminOpsOverview.vue` 在 PageHeader 后新增独立区块：学期筛选、汇总指标、教师工作量表（停用标签、授权班级 tooltip/截断、完成率含 `—`）、`notes`；独立 `workloadLoading/workloadError` + 重试，不阻塞原免测/批次列表。原 `load` 语义保留，新区块与其并行启动。
- 同一 `selectedTerm` 前端过滤批次列表；批次新增负责教师（缺省“管理员/未指定”）、应测、已测/已发布、待补测、完成率；缺失 `stats` 安全降级为 0/—；保留 CSV 导出及弹窗。
- 表格加 `.table-scroll` 容器，390px 只在容器内横向滚动，页面/body 无溢出；`FeatureSearch` 的 `/admin/overview` 别名补充“进度、体测进度、教师工作量、工作量统计、教师统计”。

**验证（实跑）**
- 后端定向：`.\mvnw.cmd -q -Dtest=TeacherWorkloadIntegrationTest test`，**7/7** 通过（`.runtime/fr08-backend-test.log`）。
- 后端全量：`.\mvnw.cmd -q test`（隔离测试库 `health_check_test`，端口 3307），**23 个测试类、198 项，0 失败/0 错误/0 跳过**，含 `AnalyticsPerformanceBenchmark`；日志 `.runtime/fr08-backend-full.log`。首次全量因并行构建清理 `target/test-classes` 出现既有 `GrowthIntegrationTest`/`NutritionEstimatorTest` 的 `NoClassDefFound`，在确认无并行 Maven 后重跑通过；非 FR-08 断言失败。
- 前端：`vue-tsc --noEmit` 退出 0；Vitest **44 文件 253 项**通过；`vite build` 成功（当前环境无 `npm` 可执行文件，使用项目脚本的等价 Node 入口执行）；定向 `AdminOpsOverview` 10 项、`FeatureSearch` 17 项、`analyticsApi` 4 项通过。
- 浏览器（无头 Edge，登录与页面壳层为运行态；工作量/批次/免测接口为路由 mock）：1440 与 390 共 **19 项**通过——区块/汇总/教师表/停用标签/notes、首次并行加载、切换学期仅请求工作量接口、批次同步过滤、1440 无溢出、390 页面/body 无溢出、三张表仅在 `.table-scroll` 内横向滚动。证据 `.runtime/fr08-verify/`（`report.json`、截图）。
- 未运行：完整浏览器 E2E、真实模型/外部调用、FR-08 独立性能基准、工作量 CSV/Excel 导出；未改演示库数据、未提交/推送。

**边界**
- 不返回学生姓名/学号/登录名/成绩/等级/明细；不制作教师排名或绩效结论；管理员创建批次不归教师但计入汇总；`expectedCount=0` 的完成率显示 `—`。
- 验收证据：`docs/api.md` §17、`docs/test-record.md` §73、本文件 §103；`docs/需求分析.md` §3.7 与 `docs/需求实现文档.md` 已同步状态。

### 104. 通知偏好/免打扰与 SSE 实时未读（2026-12-28 02:57～03:09，Asia/Shanghai）

按用户“继续执行”，在通知中心可扩展项上落地最小的 DND/偏好与 SSE：可选通知类型可关闭或整体暂停，系统公告与教师待办强制；SSE 推送未读数并保留 60s 轮询。外部渠道仍不接入，未采用 WebSocket。

**改动文件**
- 迁移：`V21__notification_preferences.sql`（每用户一行偏好，DND 与 6 个可选类型开关；无行即默认全开）。
- 后端：`NotificationPreference`/`NotificationPreferenceMapper`/`NotificationPreferenceService`、`NotificationPreferencesRequest/View`、`NotificationController` 的 `GET/PUT /notifications/preferences`；`NotificationService.notify` 按偏好过滤可选通知，`@Transactional` 场景经 `TransactionSynchronization.afterCommit` 触发 SSE；新增 `NotificationStreamService` 与 `GET /notifications/stream`（30 分钟超时，EventSource 自动重连）；标记已读/未读/全部已读/删除/恢复和公告发布/撤回/恢复均触发未读推送。
- 前端：新增 `NotificationPreferencesDialog.vue`（可选类型开关、DND 总开关、强制类型说明），`NotificationCenter.vue` 页面头部“通知偏好”入口；`AppLayout.vue` 在登录后建立 EventSource 接收 `unread` 事件，60s 可见轮询保留；`api/notification.ts` 增偏好读写。
- 测试：`NotificationImportExportIntegrationTest` 增 n14（偏好/ DND）、n15（SSE 初始未读事件）；前端新增 `NotificationPreferencesDialog.test.ts`（2 项），`AppLayoutNotifications.test.ts` 增 EventSource 推送/关闭断言（2 项）、`NotificationCenter.test.ts` 维持 14 项。
- 证据与文档：`tests/e2e/notification_preferences_flow.mjs`、`notification_sse_flow.mjs`；`docs/evidence/ui-audit/notification-preferences-20261228/`（10 张截图 + README）；`docs/api.md` §15.1、`docs/决策确认单_2026-12-28_通知渠道与实时推送.md` 实施结果、`docs/需求实现文档.md` 顶部/§2.6.3/EXAM-04 行；本节、`docs/test-record.md` §74。

**默认口径**
- 可选类型：`REPORT_PUBLISHED`、`EXEMPTION_REVIEWED`、`MAKEUP_CREATED`、`SCORE_APPEAL_ACCEPTED`、`SCORE_APPEAL_REJECTED`、`SCORE_APPEAL_CORRECTED`。强制类型：`SYSTEM`、`EXEMPTION_SUBMITTED`、`GROWTH_ADJUSTMENT_REQUESTED`、`GROWTH_RESUME_REQUESTED`、`GROWTH_REVIEW_SUBMITTED`、`SCORE_APPEAL_SUBMITTED`。
- 用户未保存偏好时全部可选开启、DND 关闭；`dndEnabled=true` 暂停所有可选通知，但系统公告与教师待办仍生成；按类型关闭期间 `notify` 不写对应站内通知，重新开启不补发；已有通知不删除。DND 是开关，不含按时段/时区静音、按渠道偏好。
- 偏好读取失败时按默认投递，避免通知主流程被偏好异常阻断；强制类型不查询偏好。 
- SSE 只发送 `{"unreadCount":N}` 的 `unread` 事件，不含标题/正文；事务内变更延迟到提交后推送；不采用 WebSocket。 
- 外部渠道无凭据仍不接入；只保留 `docs/决策确认单_2026-12-28_通知渠道与实时推送.md` 中方案。

**验证（实跑）**
- 后端定向：`NotificationImportExportIntegrationTest` **15/15 通过**（n14 偏好/ DND、n15 SSE 初始流，03:03）；`GrowthIntegrationTest` 仍在全量通过。
- 后端全量：**21 测试类 / 196 项通过**，0 失败/错误/跳过，退出码 0；测试类耗时合计 55.133 s，Maven 59.213 s（03:07～03:08；含并行 FR-08 工作量等测试资产）。
- 前端定向：`NotificationCenter.test.ts` 14、`AppLayoutNotifications.test.ts` 2、`NotificationPreferencesDialog.test.ts` 2（共 18 项）通过；typecheck 退出码 0。
- 前端全量（`--maxWorkers=2`）：**44 文件 / 253 项通过**，0 失败，56.41 s；Vite 构建退出码 0，2435 modules，12.53 s。
- 浏览器：偏好对话框在 390/1440 均完成打开→开启 DND→保存→刷新验证持久化→切换类型；SSE 用同一临时账号两会话，页面 B“全部已读”后页面 A 的未读红点在 **约 40 ms** 内更新为 0（不依赖 60s 轮询）；页面横向溢出 0、真实 JS 异常 0，控制台仅登录 bootstrap 401。临时账号/通知/偏好/同意/成员/审计验收后已清理。

**边界**：不实现时间型 DND、按渠道偏好、账号级静音、WebSocket、SSE 标题/正文推送、外部短信/微信/邮件；SSE 无服务端心跳但 30 分钟超时后客户端自动重连，60s 轮询为降级；此前被静音的可选通知不会补发。

### 105. 当前重建构建上复跑阶段 D1/D2（2026-12-28 03:07～03:13，Asia/Shanghai；非最终冻结）

按 Lead“执行”指令，在 03:03:40 重建 fat jar、03:04 重启 18080 后的当前工作区（V18 EXAM-03、V19/V20 通知归档/周报事件、V21 通知偏好/SSE、FR-07、FR-08、FR-02 场地分页；`health_check` V21、43 张表）上，使用当前 5173 前端与 18080 后端复跑阶段 D。

- **D1 `fullchain_auth_flow.mjs`：61/61 通过**（0 失败/0 跳过，退出码 0，约 39 s）；证据 `docs/evidence/full-chain-20261227/team/current-build-d1/`、`stageD-auth-current-build.log`（39 张截图、1 个国标 CSV；旧审计证据快照 221 个文件前后一致）。
- **D2 `fullchain_pages_flow.mjs`：61/61 通过**（失败 0、未启用/未验证 0，退出码 0，约 1 分 37 秒）；证据 `team/current-build-d2/`、`stageD-pages-current-build3.log`（70 张截图；管理员 26、教师 teacher1 14、teacher2 未授权 4、学生 17 项；无未预期 pageerror/console/API/请求失败）。
- **过程发现（非当前代码缺陷）**：03:00 首轮 D2 曾出现 SSE `/notifications/stream` 403、`/analytics/admin/teacher-workload` 404 与管理员分析选择器超时；核对为 18080 仍运行 02:49 旧 jar（源码已新增 SSE/FR-08），03:04 重启后上述 403/404 均消失。
- **测试脚本适配（未改业务源码/迁移/旧证据）**：附近运动场所按新 UI 先展开「高级设置」再校验中心点/坐标系，来源芯片改为「实时数据/缓存数据（降级）」、地图入口改「在地图应用中查看」；SSE 长连接在导航/关闭时的 `net::ERR_ABORTED` 不计为请求失败；周报无计划 409 仍仅在对应 `expectedApi` 命中时豁免。
- **边界**：本轮为当前未提交工作区（V21 等）快照，不是最终冻结；D1/D2 覆盖认证/账户/通知/导入导出与角色页面回归，EXAM-03 写操作主链路由 `ScoreAppealIntegrationTest` 13/13 与 UI 证据覆盖，不将本结果写成 EXAM-03 浏览器 E2E；本轮未运行性能基准、真实外部模型/高德、物理打印/PDF、真实读屏/跨浏览器、RES-01/RES-02 人工证据与决策门控项。汇总见 `docs/evidence/full-chain-20261227/team/current-build-d-results.md`。

### 106. 通知硬化：时间窗口 DND 与按渠道偏好（2026-12-28 13:22～13:45，Asia/Shanghai）

用户“分工执行”并选择“通知后续硬化”后，按分工启动 3 个子代理：后端硬化（实现 + 测试）、前端硬化（对话框 + 测试）、渠道/实时边界文档。完成 V22 时间窗口 DND、四个渠道偏好字段与相关接口/UI；保留 SSE 未读流与 60s 轮询，不实现 WebSocket，不实际发送外部渠道。

**改动文件**
- 迁移：`V22__notification_preferences_dnd_and_channels.sql`，为 `notification_preferences` 增加 `dnd_start_time`、`dnd_end_time`、`channel_in_app`、`channel_email`、`channel_sms`、`channel_wechat`；V1～V21 未改。
- 后端：`NotificationPreference`、`NotificationPreferenceMapper`、`NotificationPreferencesRequest/View`、`NotificationPreferenceService` 支持时间窗 DND、`dndActive`、渠道开关与校验；`NotificationService` 可选通知按 `IN_APP` + 类型 + DND 判定，强制类型绕过偏好；`NotificationImportExportIntegrationTest` 扩展 n14 并新增 n16/n17；新增 `NotificationDndWindowTest`。
- 前端：`api/notification.ts` 增加时间/渠道字段与类型；`NotificationPreferencesDialog.vue` 增加免打扰时段（HH:mm 时间选择、全天/跨午夜提示、单边拦截）、4 个渠道开关（外部标注未接入、仅保存偏好）与状态提示；测试扩展到 7 项。
- 文档与证据：新增 [通知渠道适配与实时推送边界](通知渠道适配与实时推送边界_2026-12-28.md)；`docs/决策确认单_2026-12-28_通知渠道与实时推送.md` 实施结果更新；`docs/api.md` §15.1 已同步；`tests/e2e/notification_hardening_flow.mjs`、`docs/evidence/ui-audit/notification-hardening-20261228/`（4 张截图 + README）；本节、`docs/test-record.md` §76。

**行为口径**
- DND 时间由服务端 `Clock`（`Asia/Shanghai`）判断：DND 关闭不生效；开启且起止均为空=全天；起止均有值=时间窗，支持跨午夜，开始含、结束不含；开始=结束=全天；单边或非法时间 422 `VALIDATION_ERROR`。GET/PUT 返回计算后的 `dndActive`。
- 可选通知（6 类）仅当 `channels.IN_APP=true`、类型开关为 true、当前不在 DND 窗口时生成；强制通知（6 类）始终站内投递。关闭/DND 的抑制不补发，已有通知不删除。
- `channels` 默认为 `IN_APP=true`、`EMAIL=false`、`SMS=false`、`WECHAT=false`；`EMAIL`/`SMS`/`WECHAT` 可保存偏好并返回 `unavailableChannels`，当前没有发送实现、依赖或 outbox。
- SSE/WebSocket 边界不变：SSE 仅推 `unreadCount`，WebSocket 未实现；渠道适配器方案只归档，不接入校方凭据。

**验证（实跑）**
- 后端定向：`NotificationImportExportIntegrationTest` **17/17 通过**（V22）；`NotificationDndWindowTest` **6/6 通过**。
- 后端全量：**22 测试类 / 204 项通过**，0 失败/错误/跳过，退出码 0；测试类耗时合计 79.241 s，Maven 1:25（13:33～13:34）。
- 前端定向：`NotificationPreferencesDialog.test.ts` 7/7、`NotificationCenter.test.ts` 14/14 通过（子代理）；typecheck 退出码 0；构建退出码 0（2435 modules，15.19 s）。
- 前端全量（`--maxWorkers=2`）：**45 文件 / 265 项通过**，0 失败，60.33 s（13:43；并行 AppLayout 侧边栏分组改动修复后复跑；本包相关文件均通过）。
- 浏览器：`notify_hardening_student` 在 390/1440 设置 `22:00–08:00` 跨午夜 DND + 邮件渠道偏好，保存/刷新后持久化；CSP/接口返回未接入提示；页面横向溢出 0、真实 JS 异常 0，控制台仅登录 bootstrap 401。验收后清理临时账号/偏好/通知/同意/成员/审计。

**边界**：时间窗使用服务端统一时区，不提供用户级时区；DND 仅抑制可选站内通知、不排队补发；渠道偏好为全局渠道维度（非类型×渠道矩阵），外部渠道无真实发送；未实现 WebSocket、外部适配器、outbox、联系方式/同意/退订；SSE 生产代理/心跳/连接上限仍属后续。UI 证据见 [notification-hardening-20261228](evidence/ui-audit/notification-hardening-20261228/README.md)。

### 107. 分工执行：补齐 FR-08 live E2E 与 EXAM-03 V22 快照生命周期复核（2026-12-28 13:49～14:08，Asia/Shanghai；未提交）

按用户“分工执行”并选择“证据与回归收口”，本轮只补两个未分配的 live 浏览器缺口；A17、全量回归/性能、脏工作区与最终冻结文档由并行任务处理，本会话没有重复执行、也没有改动它们的结论。执行期间 V22 通知硬化与前端收尾仍在修改源码，以下均为可复核的时点快照，不是最终冻结。

**FR-08 live 浏览器 E2E**
- 新增 `tests/e2e/admin_teacher_workload_flow.mjs`：不注册 `page.route`，真实访问 18080/5173；浏览器响应与同会话直连 18080 深比较，证明非 mock。13:53:28～13:53:37 的高权限实跑结果：**56 项检查，50 通过、0 失败、6 未覆盖，退出码 0**；覆盖两个真实学期、2 个批次、2 名教师、汇总/教师表/批次列与 1440/390 无横向溢出。浏览器 `/api/v1` 唯一非 GET 为两次登录 `POST /sessions`，无业务写入。证据：[docs/evidence/fr08-live-20261228](evidence/fr08-live-20261228/README.md)（脚本、`result.json`、`run.log`、`README.md`、4 张截图）。6 项未覆盖均因真实演示数据不具备：停用教师、管理员创建/未指定负责教师批次、应测 0 的“—”、批次/教师/学期空态。观察项：初始/恢复全部学期时学期选择框显示 placeholder“请选择”而非“全部学期”（Element Plus 空值处理）；请求与数据一致，已记入 `result.json`，本轮未改代码。

**EXAM-03 生命周期（V22 隔离快照）**
- 原计划使用 03:03:40 的 V21 jar，但该 jar 在并行构建中被替换，运行中的 JVM 出现 logback `NoClassDefFoundError`、`/api/v1/me` 挂起；V21 尝试与失败日志保留在 [docs/evidence/exam03-v21-20261228](evidence/exam03-v21-20261228/README.md)，不得当作通过。
- 改用稳定 V22 快照副本（33,839,661 B，SHA-256 `3B5E7E31E3FF2BF7EF717D0CD6B8B579E3B3D83A23B1645575B4E99AB4331A79`）与新隔离库 `health_check_exam03_v22_20261228`：后端 18084、隔离 Vite 5178 真实代理（未设置 `EXAM03_BACKEND`，原 `lifecycle.mjs` 未改）。13:53:24～13:53:40 实跑：**29/29 通过、0 失败、1 个已裁决 GAP、pageErrors=0、退出码 0**；报告均为 `FALLBACK / EXTERNAL_DISABLED`。已知 GAP：学生“成绩确认与申诉”页不展示已更正的申诉状态（2026-12-28 02:57 已裁决 A：保持接口只读当前发布版；学生通过通知与“全部记录”的新成绩看到结果），不计为通过。
- 此前 5173 + Playwright API 路由转发时，转发层把 SSE 的 `Accept` 改成 `application/json`，出现 500 导致 28/1；本轮改走真实 Vite 代理后页面质量断言通过，该失败归因为测试夹具问题而非产品断言。证据：[docs/evidence/exam03-v22-20261228](evidence/exam03-v22-20261228/README.md)（README、environment.json、summary.json、lifecycle.log、8 张截图、隔离前端脚本）。18084/5178 已由 lead 停止并于 13:59 只读确认释放；18080/5173/3307 未改；两个隔离库保留，未写入 `health_check`/`health_check_test`。

**边界与下一步**：本轮不改业务源码/迁移/现有测试/配置，不提交/推送；新增脚本与证据目录均未跟踪。两项证据补充了证据缺口矩阵 #8/#9 在当前 V22 快照上的 live 覆盖，但不能替代最终冻结构建上的复跑：并行基线记录显示 V22 后端全量为 22 类/204 项、前端 45 文件/265 项（后者仍处 13:50 快照，源码仍在变化）；这些数字与 V21 的 21/196、44/253 及历史 23/198 的合并口径以最终冻结收口为准。

### 108. 简洁留白风 UI 重构、侧边栏分组折叠与深浅色主题（2026-12-28 14:12～14:28，Asia/Shanghai；未提交）

按 `docs/UI简洁风与深浅色主题需求文档.md`（UI-THEME-01）完成前端主题机制与侧边栏简洁风重构；只改前端展示/主题，不改路由、接口、业务逻辑、权限与表单校验；保留并行 V22 等未提交改动，未提交/推送。

**改动文件**
- `frontend/src/styles/main.css`：`:root`/`html.dark` 两套令牌与 Element Plus 变量；侧栏专用色、图表变量、圆角分级（sm 4 / md 8 / lg 10 / xl 12 / pill 999）、菜单尺寸令牌；新增 `--radius-xl` 并把 33 个文件中原 `--radius-lg` 的 133 处卡片/弹窗/抽屉引用迁移到 `--radius-xl`。
- `frontend/src/layouts/AppLayout.vue`：菜单数据改为 `MenuSection[]`（`items`/`groups`/`dividerAfter`），按规范整理管理端 15 项、学生端 12 项、教师端 6 项；顶层入口+1px 分割线+可折叠分组+子项引导线；分组折叠/圆点/角色持久化/桌面折叠 tooltip/移动端；主题按钮移到通知铃铛左侧；`AppLogo` 按 `resolvedTheme` 动态传 `light`；按最长/精确匹配选择唯一激活项。
- `frontend/src/composables/useTheme.ts`（新增，前序已有实现；本轮核对并用于登录/侧栏/图表）：`system|light|dark`、`resolvedTheme`、`setMode`、`toggleTheme`、全局共享、`hc.theme` 持久化、`matchMedia` 监听与卸载清理、`meta[name=theme-color]` 同步。
- `frontend/index.html`：首帧前内联脚本设置 `html.dark`/`data-theme`/`color-scheme`/`theme-color`；`frontend/src/main.ts`：按 `element-plus/dist/index.css` → `element-plus/theme-chalk/dark/css-vars.css` → `./styles/main.css` 引入。
- `frontend/src/views/LoginView.vue`：登录故事区 `AppLogo` 动态主题；`frontend/src/components/AppLogo.vue`、`EChart.vue`、`utils/chart.ts`、`VenueImage.vue`：主题化 Logo、图表变量读取与主题重建、图片占位深色底。
- 其他页面/组件：硬编码颜色替换为变量（扫描清零）；测试 `AppLayoutSidebarGroups.test.ts` 扩为 9 项，`useTheme.test.ts` 5 项、`EChart.test.ts` 8 项等回归。
- 文档/证据：[README.md](../README.md)、本文件、[test-record.md](../test-record.md) §78、[需求文档](../UI简洁风与深浅色主题需求文档.md)、[证据目录](evidence/ui-theme-20261228/README.md)（14 张截图 + results.json + 日志 + 脚本）。

**菜单分组（与原菜单项 to/label/icon/match/badge 一一对应）**
- 管理端：顶层 系统治理台、统计分析与可视化、免测与批次总览；分组 基础与权限（4）、系统运维（3）、训练与营养（3，标题由旧「训练与营养治理」按规范更正）、教学视角（2）。
- 学生端：顶层 我的体质档案、历史成绩与对比、体测报告分层解读；分组 综合提升（5）、健康指导（3）；顶层 授权设置（原「我的体测」不再作为分组，3 项改为顶层直出）。
- 教师端：顶层 学生成绩登记（从原「教学与成长」分组移出）；分组 教学与成长（3）、训练治理（2）。
- `MenuSection[]` 由 `dividerAfter` 控制顶层与分组区、学生端底部授权设置前的 1px 分割线；角色胶囊与菜单区之间另有 1px 分割线。侧栏底部的 15 项管理员徽章「业务」仍保留。

**本轮修复的真实缺陷**
1. 顶层根入口（`/admin`、`/student`、`/teacher`）与具体子项同时匹配，出现双激活胶囊；改为按精确/最长 match 选唯一激活项。
2. 首次进入顶层入口时把未访问分组的默认 `false` 写入 localStorage，导致之后直接进入该分组子路由被误判为“手动收起”而不展开；改为默认展开不落盘，仅用户切换或路由变化触发展开时持久化。
3. 侧栏与登录页 `AppLogo` 固定 `light`；改为按 `resolvedTheme` 动态切换（浅色深字、深色浅字）。
4. 主题按钮原在铃铛右侧；移至通知铃铛左侧。
5. `--radius-lg` 旧值为 12px 与规范冲突；拆分 `--radius-lg:10px`（菜单项）与 `--radius-xl:12px`（卡片/弹窗/抽屉），迁移 133 处旧引用保持既有圆角视觉。

**验证（实跑）**
- `npm run typecheck` 退出码 0；`npm test -- --run` **46 文件 273 项全部通过，0 失败，13.20 s**；`npm run build` 退出码 0，Vite 9.24 s（最终复跑；日志见 `docs/evidence/ui-theme-20261228/`）。
- 定向：LoginView 8 项 + AppLayoutSidebarGroups 9 项共 17 项通过；SidebarGroups/AccountMenu/Notifications/useTheme/EChart 5 文件 33 项通过。
- 无头 Edge 浏览器验收（真实 5173/18080，admin/teacher1/student_a；14 张截图 + `results.json`）：浅色/深色侧栏令牌、激活胶囊/圆角/字重、菜单 40/38px、图标 18/16px、引导线 1px、徽章 999px 胶囊、分割线 2/3 条、主题按钮 32×32 在铃铛左侧；管理端 4 组+顶层 3、学生端 2 组+顶层 4、教师端 2 组+顶层 1，首屏按路由展开、点击收起/展开、激活分组圆点、持久化、多组展开、桌面 64px 折叠 15 项 + tooltip、360/390 移动端抽屉与 0 溢出；浅→深即时切换、刷新首帧即深色、system 模式 `matchMedia` 实时切换；深色登录/通知/表格/弹窗/分析页图表/图片占位均无白块、无 JS 异常；图表切换重建 canvas。详见 [ui-theme-20261228/README.md](evidence/ui-theme-20261228/README.md)。
- 硬编码颜色扫描：`frontend/src` 除 `useTheme.ts` 同步 theme-color 的 2 个常量外，无 `#hex/rgb()/rgba()`；`main.css` 为唯一令牌来源。

**边界**
- 未运行完整浏览器 E2E/性能/真实模型；主题仅前端，不涉及后端/迁移/接口/路由/权限/业务逻辑；当前工作区仍含并行 V22/通知/UI 改动且未提交，非最终冻结。未提交/推送。

### 109. 项目字典（/admin/items）UI 复查与修复（2026-12-28 14:56～15:07，Asia/Shanghai；未提交）

按用户“检查项目字典ui界面并且修复”要求，以真实 5173/18080 + 无头 Edge 复查管理端项目字典；只改前端 UI 与共享页头标题结构，不改接口、业务逻辑、路由、权限、表单校验、筛选字段与分页行为；保留并行 V22/主题改动，未提交/推送。

**发现与修复**
1. 搜索框固定 `width:340px`，placeholder「搜索项目名称、编码、分类、学段或标准来源」20 字约 280px，而输入内容区仅 258px（390）/294px（1440），所有视口均截断：placeholder 改为「搜索名称、编码、分类、学段或来源」（约 224px），输入宽改 `min(360px, 100%)`；筛选字段不变。
2. 1440 下表格内层 `scrollWidth 1120 > clientWidth 1118`，出现 2px 横向滚动、固定操作列压住「状态」2px：`说明` 列 `min-width` 138→136，10 列合计 1118；实测内层 1118/1118，无滚动/重叠。
3. 1366/1280/1024 下 10 列超出容器，固定「操作」列遮挡右侧列（1366 盖住「状态」、1280 盖住「说明/状态」）：≥1440 保持 10 列；1181–1439 收起「标准来源 / 说明」两列（8 列合计 852）并在工具栏提示「标准来源与说明见详情」；≤1180 改卡片列表。实测 1366 `1044/1044`、1280 `958/958`，无横向滚动、无遮挡；被收起内容在详情抽屉完整显示。
4. ≤900 原 10 列表格在 390 下把 1120px 挤入 324px，固定「操作」列盖住「项目名称」右半，768 同类遮挡：≤1180 渲染卡片列表（编码、名称、状态、单位/精度、成绩方向、适用人群、分类、标准来源、说明、详情/编辑），表格隐藏；390/768/900/1024/1180 实测 0 页面溢出、0 文档越界；卡片操作按钮 62×36px。
5. `PageHeader` 把 `title-right` 插槽放在 `<h1>` 内，项目字典 h1 可访问文本为「体测项目与计量单位口径与约束」，评分规则页同理：新增 `.page-head__title-row`，h1 只含标题文本、`title-right` 为同行兄弟；视觉位置不变（h1 216px、badge x=476/244）、h1 现为「体测项目与计量单位」/「评分规则与版本治理」。
6. `.unit-chip` 迁移后仍为 12px，与“状态标签/徽章 999px 胶囊”规范不一致：改 `--radius-pill`。

**改动文件**
- `frontend/src/views/admin/AdminItems.vue`：搜索框、列宽/自适应列、工具栏提示、窄屏卡片列表、单位徽章胶囊；`showExtendedColumns` 随 `resize` 同步，卸载时移除监听。
- `frontend/src/components/PageHeader.vue`：h1 与 title-right 结构拆分。
- `frontend/src/views/__tests__/AdminItems.test.ts`（+1 项，4 项）、`frontend/src/components/__tests__/PageHeader.test.ts`（+1 项，3 项）。
- 证据：[admin-items-ui-20261228](evidence/admin-items-ui-20261228/README.md)（14 张截图、`fixed-results.json`、`fixed-run.log`、脚本与日志）。

**验证（实跑）**
- `npm run typecheck` 退出码 0；`npm test -- --run` **46 文件 275 项全部通过，0 失败，17.07 s**；`npm run build` 退出码 0，Vite 8.97 s；定向 AdminItems+PageHeader 7 项通过。
- 浏览器：1440 10 列 `1118/1118`、1366 8 列 `1044/1044`、1280 8 列 `958/958`、1180/1024/900/768/390 卡片且 0 溢出；placeholder 224<294/258；390 搜索 run 得 4 张卡片；卡片详情抽屉 374px、编辑弹窗 367px，内部无横向溢出；1440/390 暗色 0 白块；0 JS/console 错误。
- 共享页头回归：`/admin/rules` 1440/390 h1 仅标题、badge 兄弟同行、0 溢出。

**边界**
- 未运行完整浏览器 E2E/性能/真实模型；中间宽度隐藏的「标准来源 / 说明」仍完整显示于详情抽屉与窄屏卡片；分页/搜索语义/接口未改；当前工作区仍含并行未提交改动，非最终冻结；未提交/推送。

### 110. 个人中心（/account）P0 简洁风重构（2026-12-28 14:59～15:15，Asia/Shanghai；未提交）

按 `docs/个人中心功能需求文档.md` 的 P0 执行版重做个人中心：顶部身份卡 + 5 个页签（个人资料、账号安全、消息与偏好、我的数据、隐私与帮助）。仅改前端页面、样式与测试；未改路由、后端接口、权限、数据库或业务规则。

**页面与交互**
- `AccountCenter.vue`：身份卡展示显示名首字文字头像、显示名、角色（`ROLE_LABELS`）、等宽登录名与“账号状态：正常”，右侧保留退出登录次按钮；未登录仍走 `StatePanel` 空态与“前往登录”。
- 5 页签使用 `role=tablist/tab/tabpanel`、`aria-selected`、`aria-controls`，支持左右方向键/Home/End；`?tab=profile|security|notifications|data|privacy` 与当前页签双向同步，刷新保持，非法值回退 `profile`；≤768px 页签横向滚动。
- 个人资料：登录名、角色、角色说明只读；说明身份与体测分组由管理员维护；仅“显示名”可编辑，1～50 字符、必填、未变化时保存按钮禁用并提示，成功更新 `auth.user` 与身份卡；保留 `fieldErrors.displayName` 字段错误。
- 账号安全：当前密码/新密码/确认新密码，支持显示隐藏、`autocomplete` 与原有错误码处理；新增 3 条密码规则实时清单与弱/中/强标签，未全部满足时提交给出校验错误（不调用接口）；改密成功后沿用提示、`auth.logout()` 与回登录页；补充当前会话与安全说明；退出登录复用顶栏确认文案与逻辑。
- 消息与偏好：懒加载 `getUnreadCount` + `listNotifications(5)`、最近 5 条通知、类型标签/相对时间/未读圆点，点击通知调用 `markNotificationRead` 后刷新未读数并按内部 `link` 跳转，提供查看全部通知、空态与局部重试；通知偏好复用现有 `NotificationPreferencesDialog`；外观三选一复用 `useTheme` 的 `mode` / `setMode`，与顶栏状态共享；附侧边栏自动保存只读说明。
- 我的数据：按角色从 `fetchDashboard()` 展示学生 3 项、教师 4 项、管理员 4 项真实 metrics，接口未返回字段不渲染；角色化快捷入口（学生 7、教师 6、管理员 6）使用线性图标、名称与说明并调用 `router.push`；概览失败保留快捷入口并可重试。
- 隐私与帮助：仅学生调用 `listConsents()` 展示授权项名称与状态摘要并可跳转 `/student/growth/consents`，失败保留入口并说明；教师/管理员不展示该卡片、不调用授权接口；其余为数据使用与隐私说明、6 条默认收起的 FAQ、关于系统/版本/技术栈/DEMO_2024 声明与联系指引，无外链、假电话或未实现按钮。
- 每个异步区块（通知、概览、授权）独立维护加载/成功/空/失败（可重试）状态；首屏只加载当前页签所需数据，切换后按需缓存。

**测试与验证（实跑）**
- 重写 `frontend/src/views/__tests__/AccountCenter.test.ts` 为 **25 项**，覆盖身份卡与 5 页签、`?tab` 回退与查询同步、键盘切换、显示名保存/校验/字段错误、密码校验与强度门禁、改密成功退出、退出确认、通知摘要/已读跳转/失败重试/偏好弹窗、主题持久化、三角色 dashboard 指标与快捷入口、学生授权与教师管理员边界、FAQ/关于/边界声明、未登录空态与首屏懒加载。
- 前端 `npm run typecheck` 退出码 0；`npm test -- --run` **46 文件 / 292 项全部通过，0 失败**；`npm run build` 退出码 0，Vite 10.50 s。
- 无头 Edge（真实 5173/18080，`student_a`/`teacher1`/`admin`）：三账号均可进入 `/account`，h1 为“个人中心”、5 个页签名称一致；1280/768/375 三个视口下页面与 body 横向溢出均为 0，375 下页签在自身容器内可横向滚动（`scrollWidth 372 / clientWidth 343`）；逐一验证 5 个页签均可选中且 `aria-selected` 正确；深色模式即时生效（`html.dark` 与页面底色 `rgb(16, 18, 17)`），切回跟随系统后恢复浅色；三账号页面异常数与 console error 均为 0。

**边界**
- 本轮只改 `frontend/src/views/AccountCenter.vue`、其单测与本记录；未改后端、迁移、接口、路由、权限、侧边栏或通知/授权页面逻辑；未新增依赖。浏览器检查仅覆盖登录后阅读与页签/主题切换，未执行显示名保存、改密、通知已读等写操作（由组件单测覆盖），未运行完整浏览器 E2E、性能或真实模型；当前工作区仍含并行会话的未提交改动，未提交/推送。

### 111. 项目字典（/admin/items）表格横向滚动与完整字段展示（2026-12-28 15:25～15:40，Asia/Shanghai；未提交）

按 `docs/项目字典表格横向滚动需求文档.md`（UI-TABLE-SCROLL-01）重构项目字典桌面表格：桌面端始终 10 列、长文本完整换行不省略、`.table-shell` 原生横向滚动 + 固定操作列；仅改 `AdminItems.vue` 与其单测，不改后端/API/`Item` 类型/分页/搜索/新建/编辑/详情/口径弹窗逻辑，不改其它页面，不新增依赖；保留并行 AccountCenter/V22 改动，未提交/推送。本任务取代 15:07 §109 的「按宽度隐藏列/单行省略」临时方案；≤1180 卡片方案与 `PageHeader` 修复保留。

**实现**
- 删除 `showExtendedColumns`、`syncViewportColumns`、列切换 `resize` 监听、`toolbar__hint` 及 `@media (min-width:1181px) and (max-width:1439px)`；桌面端无条件渲染全部 10 列。
- 列宽：150 / 130 / 112 / 96 / 140 / 90 / 240 / 300 / 96 / 120（操作 `fixed="right"`），合计 **1474px**；`.table-shell .el-table` 设 `min-width:1474px; max-width:none; width:100%`，宽屏铺满、窄屏由外层滚动。
- 长文本：标准来源/说明去掉 `show-overflow-tooltip`；`.cell` 允许 `white-space:normal; overflow-wrap:anywhere; word-break:break-word; line-height:1.65; overflow:visible; text-overflow:clip`；数据单元格 `vertical-align:top`；表头单行；编码/单位/状态/操作 nowrap；项目名称 600。
- `.table-shell`：横向滚动容器（`overflow-x:auto; overflow-y:hidden; overscroll-behavior-x:contain; touch-action:pan-x pan-y; padding-bottom:6px`）；10px 可见滚动条（轨道 `--color-border-light`、滑块 `--color-scrollbar`、hover `--color-text-tertiary`；`scrollbar-width:thin; scrollbar-color:... transparent`）。
- 交互：拖动原生滚动条；Shift+滚轮仅溢出时转横向并 preventDefault；普通纵向滚轮不拦截；`deltaX` 原生横向；方向键 120px；`ResizeObserver` + `resize` 回退检测溢出；溢出提示（12px、tertiary、无底色、左右箭头）；`role=region`/`tabindex=0`/`aria-label`/focus-ring。
- 固定操作列：保留 `fixed="right"`，清除中间层 overflow 后相对 `.table-shell` sticky 吸右；表头 `--color-bg-muted`、数据 `--color-bg-surface`、hover `--color-bg-hover`、1px 左分隔线 + 轻阴影；滚到最右端或无溢出时阴影弱化为无；深色无白底。
- 1920 无溢出：仅本页 `max-width:1600px`，并在本页存在时放开 `.content` 最大宽（`:has(.admin-items-page)`）；1920 表格 1550 ≥1474 → 无横向滚动/无提示；实测 `/admin/users`、`/admin/rules` 1920 仍为 1280。
- ≤1180 卡片列表与提示隐藏逻辑保留；分页条与 StatePanel 在滚动容器之外。

**验证（实跑）**
- `npm run typecheck` 退出码 0；`npm test -- --run` **46 文件 294 项全部通过，0 失败，13.26 s**（含并行 AccountCenter 测试；本任务 AdminItems 6 项通过）；`npm run build` 退出码 0，Vite 10.46 s；日志见证据目录。
- 浏览器（真实 5173/18080；无头 Edge 关闭 `--hide-scrollbars` 以验证真实滚动条；截图 26 张 + `results.json`）：1280/1366/1440/1920/1181 均 10 列；1920 容器 1550/1550、无提示/无阴影；1440/1366/1280/1181 容器 1103/1029/943/844 vs 表格 1474，横向滚动 + 提示，固定列始终贴右；长文本/表头/编码/按钮计算样式与尺寸实测完整；拖动滚动条 531px；Shift+滚轮 200（页面不动）、普通滚轮页面 121（表格不动）、横向滚轮 160、方向键 120/0、焦点轮廓 focus-ring；1280⇄1920 与 1180→1280 动态检测；固定列滚动后仍可点开详情；空态/搜索 4/13/分页第 2 页/新建 640/详情 560/口径 560 无回归；浅/深色滚动条滑块 `#C9D2CF`/`#39413E`、深色 0 白块、0 JS 异常。
- 详见 [admin-items-scroll-20261228](evidence/admin-items-scroll-20261228/README.md)。

**边界**
- 未运行完整浏览器 E2E/性能/真实模型；为满足“总最小宽≥1440 + 1920 无溢出”，本页在 1920 加宽至 1600，1440 仍因可用内容宽约 1103～1118 <1474 而横向滚动；此宽表策略仅作用于项目字典页。
- 未改后端/数据库/接口/路由/权限/业务校验；未新增依赖；当前工作区含并行未提交改动，非最终冻结；未提交/推送。

### 112. 左侧任务栏容器挤压、菜单文字截断与版本号换行修复（2026-12-28 18:11～18:52，Asia/Shanghai；未提交）

按用户要求只改前端侧栏布局与样式，在既有未提交侧栏改动（宽度 256、菜单 label flex、角色/品牌防溢出）基础上完成纵向布局；不改菜单项数量/文案/路由/权限、业务页面、主题令牌、`--content-max`、`--topbar-h`、`--sidebar-w-collapsed`，保留并行工作区改动。

**修复点**
- `frontend/src/styles/main.css`：`--sidebar-w` 224→256（接入时该未提交改动已在工作区，保留）；折叠宽度 64 不变。
- `frontend/src/layouts/AppLayout.vue`：
  - `.sidebar` 定高 `100vh`、`overflow:hidden`，自身不再整体滚动；品牌/角色区 `flex:none` 固定顶部。
  - `.sidebar__nav` 为唯一纵向滚动区（`flex:1 1 auto; min-height:0; overflow-y:auto; overflow-x:hidden`），滚动条使用 `--color-scrollbar`；折叠态隐藏滚动条，折叠菜单项宽度改 100%，避免 64px 宽度下 1px 裁切。
  - `.sidebar__note`、`.sidebar__foot` 设 `flex:none` 固定在底部；版本号容器 `flex-wrap:nowrap; white-space:nowrap`，两个 span 单行并可极端省略。
  - `.menu-item__label` 保持 `flex:1 1 auto; min-width:0`，badge 保持 `flex:none`（接入时已存在），确保 256 宽度下管理端 15、学生端 12、教师端 6 项文案完整。
- `frontend/src/layouts/__tests__/AppLayoutSidebarGroups.test.ts`：10 项通过；新增 256 宽度、纵向滚动结构、底部固定、版本号单行、label/badge 防挤压断言；既有分组/角色文案断言保留。

**验证（实跑）**
- 当前环境 PATH 无 `npm`，使用 bundled Node + pnpm 执行等价脚本：`test` **46 文件 295 项全部通过**（新增侧栏测试后），`typecheck` 退出码 0，`build` 退出码 0（Vite 9.03 s）。
- 无头 Edge（真实 5173/18080，`admin`/`teacher1`/`student_a`）：1280/1440/1920 侧栏均 256px；15/6/12 个菜单文案 `scrollWidth == clientWidth`，0 截断，nav 横向溢出 0。
- 1440×900/768：`.sidebar` 为 `overflow:hidden`，仅 `.sidebar__nav` 为 `overflow-y:auto`；admin 两高度、student 768 有菜单滚动；滚动到底后底部版本容器 top 保持 713.5/845.5，说明与版本始终可见；版本两个 span 均单行，`sidebar.scrollTop` 保持 0。
- 折叠 64px：菜单项 15/6/12，label opacity/宽度为 0，无文字残影，nav 无滚动条占位、无 1px 裁切；移动 390/360：抽屉宽 256、页面/body 横向溢出 0、版本可见；浅/深色侧栏背景、分隔线、激活胶囊、引导线、徽章颜色正常；登录后 0 JS 异常、0 console error。

**边界**
- 未运行完整浏览器 E2E/性能/真实模型；未改后端/数据库/接口/路由/权限/业务页面/主题令牌/依赖；未改顶栏、内容区及 AdminItems 页面级 1600px 策略；未提交/推送。当前工作区仍含并行会话未提交改动，非最终冻结。

### 113. 侧栏底部说明/版本号改为悬浮 overlay（2026-12-28 18:58～19:05，Asia/Shanghai；未提交）

按用户要求，将 §112 中作为普通底部行的说明/版本区改为固定在侧栏底部的悬浮层；只改 `AppLayout.vue` 侧栏模板/样式与相关测试，未改其它页面、业务逻辑、菜单数据、路由和主题令牌。

**实现**
- 模板新增 `.sidebar__bottom`，包住 `.sidebar__note` 与 `.sidebar__foot`。
- `.sidebar__bottom`：`position:absolute; left:0; right:0; bottom:0; z-index:5; padding:12px 14px 16px; background:var(--color-sidebar-bg); border-top:1px solid var(--color-sidebar-border)`；背景为不透明主题变量。
- `.sidebar__nav` 保持唯一滚动区，设置 `padding-bottom:136px`（实测悬浮层高度 135.875px），保证滚到底时最后一项完整露出；折叠态 `padding-bottom:0` 且 `.sidebar__bottom { display:none; }`。
- `.sidebar__note` 顶部外边距清零以贴合 overlay 顶部内边距；`.sidebar__foot` 继续单行、不换行、不溢出，版本号两段 span 可极端省略。
- 更新 [AppLayoutSidebarGroups.test.ts](<frontend/src/layouts/__tests__/AppLayoutSidebarGroups.test.ts>)（10 项）断言：底部悬浮容器包裹说明/版本、absolute/z-index/背景/分隔线、nav padding-bottom、折叠隐藏；原菜单文案与宽度断言保留。

**验证（实跑）**
- 当前环境 PATH 无 `npm`，使用 bundled Node + pnpm 执行等价脚本：`test` **46 文件 295 项全部通过**，`typecheck` 退出码 0，`build` 退出码 0（Vite 8.53 s）。
- 无头 Edge（真实 5173/18080，`admin`/`teacher1`/`student_a`）：1280/1440/1920 侧栏仍为 256px，15/6/12 个菜单文案 0 截断、nav 横向溢出 0；1440×900/768 实测 overlay 高 135.875px、nav padding-bottom 136px；滚动到底后，768 下管理员/学生最后一项底边均 616.19、overlay 顶边 632.13；900 下最后一项底边 748.19/748.00、overlay 顶边 764.13，均未被遮挡；说明/版本可见、版本号两段均单行、overlay position absolute / z-index 5 / 不透明背景；浅色 `rgb(248,249,249)`、深色 `rgb(19,22,21)`，顶部分隔线分别为 `rgb(230,233,232)`/`rgb(38,43,41)`。
- 折叠 64px：overlay `display:none`、nav padding-bottom 0、label 宽度/透明度为 0；移动 390/360 抽屉宽 256、页面/body 横向溢出 0、overlay 底部可见。

**边界**
- 未运行完整浏览器 E2E/性能/真实模型；未改后端/数据库/接口/路由/权限/业务页面/主题令牌/依赖；未新增其它页面改动；未提交/推送。当前工作区仍含并行会话未提交改动，非最终冻结。

### 114. 侧边栏巡检与修复：窄高视口菜单被压缩、底部说明遮挡滚动区、折叠态与移动端适配（2026-12-28 19:06～19:30，Asia/Shanghai；未提交）

按用户要求只检查并修复左侧导航实现（`frontend/src/layouts/AppLayout.vue` 及其单测、验证脚本与证据），不改菜单项、文案、路由、权限、接口、后端、主题令牌及其它页面，保留工作区中并行会话的未提交改动。

**定位到的问题与根因**
1. **窄高视口菜单被压扁（布局错位 / 显示异常）**：`.sidebar__nav` 为定高纵向 flex 滚动容器，直接子项 `.sidebar__section-title`、`.menu-item` 未设 `flex: none`；菜单总高超过可用高度时，两者被 `flex-shrink:1` 压缩（1280×720 实测：`功能菜单` 标题 26px→8px、顶层菜单行 40px→21px；1366×768 为 25.8px），而 `.menu-group` 因内容 min-height 保持 40px，同行高不一致；`功能菜单` 被截成半行。
2. **底部说明覆盖滚动区（滚动溢出）**：上一轮把 `.sidebar__bottom` 设为 `position:absolute` 覆盖在 `.sidebar__nav` 之上，并用固定 `padding-bottom:136px` 兜底；滚动条轨道与滑块底部 120px 被说明层遮住，末尾滑块会“消失”；说明区高度随字号/内容变化时 136px 立即失配；且固定 padding 在内容未溢出时也造成多余滚动。
3. **折叠态角色胶囊异常**：侧栏折叠为 64px 时角色胶囊仅剩 40×34 的浅底椭圆 + 6px 圆点，没有文字，看起来像孤立按钮。
4. **折叠态双层提示**：菜单链接同时保留原生 `title` 与 `el-tooltip`，折叠后 hover 会先出现自定义 tooltip、稍后再弹原生提示。
5. **交互状态不完整**：菜单链接、侧栏关闭按钮、顶栏菜单/折叠按钮缺 `:focus-visible` 键盘焦点轮廓；顶栏菜单按钮无 hover 态。
6. **移动端抽屉未锁页面滚动**：打开抽屉后背景页面仍可随滚轮/触摸滚动，`body` 仍为 `overflow: visible`；移动浏览器视口高度仅用 `100vh`。
7. **分组展开/收起无过渡**：`v-if` 直接切换，未落实需求 SB-08 的 160–200ms 轻量过渡。

**修复内容（`AppLayout.vue`）**
- 滚动区子项禁止收缩：`.sidebar__section-title`、`.menu-group`、`.menu-group__header`、`.menu-item` 增加 `flex: none`；`menu-group__items` 拆出 `.menu-group__items-inner` 承载子项列；修复后 720/768 高视口行高稳定 40/38、标题 26、分组头 40。
- 底部说明由绝对定位覆盖改为 flex 列尾部固定行：`.sidebar` 改为 `padding: var(--space-5) 14px 0` + `height:100vh; height:100dvh`；`.sidebar__bottom { flex:none; margin:0 -14px; padding:12px 14px 16px; }`；`.sidebar__nav` 去掉 `padding-bottom:136px` 改为 `var(--space-2)`。视觉仍为贴底通栏分隔线与说明，滚动条完整位于 menu 区内，`navBottom === bottomTop`（584.1/584.1、764.1/764.1 等），不再遮挡。
- 折叠态角色区：`.shell--collapsed .sidebar__role` 去胶囊底色、收紧为 10px 高居中圆点。
- 双提示：三处菜单链接 `:title` 改为 `desktopCollapsed ? undefined : item.label`，折叠态仅保留 `el-tooltip`。
- 焦点与 hover：新增 `.menu-item:focus-visible`（2px `--color-sidebar-accent` 内描边）、`.sidebar__close` hover 与 focus-visible、`.topbar__menu`/`.topbar__collapse` 统一 hover 与 focus-visible；未改激活/悬停底色（实测激活项 hover 仍为 `rgb(231,235,234)`、字重 600，分组头 hover 为 `rgb(239,241,241)`）。
- 分组动画：分组面板外层常驻（保证 `aria-controls` 指向有效节点），内层用 Vue `<Transition>` + WAAPI 做 0↔实际高度 180ms 高度/透明度过渡，结束清理内联 `overflow`；`prefers-reduced-motion: reduce` 或不支持 WAAPI 时直接完成；快速连点状态一致。
- 移动端抽屉：`watch(mobileOpen)` 切换 `body.sidebar-open`，样式 `:global(body.sidebar-open){overflow:hidden}`，卸载时清理；Esc/遮罩/路由切换/跨断点仍按原逻辑关闭并恢复滚动。

**修改文件**
- `frontend/src/layouts/AppLayout.vue`（侧栏模板/样式/交互脚本，均为增量修改）
- `frontend/src/layouts/__tests__/AppLayoutSidebarGroups.test.ts`（重写侧栏布局断言：flex 行、100dvh、底部 flex 行、子项 `flex:none`、focus-visible、折叠角色背景、移动端锁滚动；原分组折叠/持久化断言保留，仍 10 项）
- 新增 `tests/e2e/_sidebar_audit.mjs`、`tests/e2e/_sidebar_behavior.mjs` 及证据目录 `docs/evidence/sidebar-audit-20261228/`（含 `README.md`、`metrics.json`、`behavior.log`、修复前 2 张局部放大图与修复后 16 张截图）

**验证（实跑）**
- `npm run typecheck`：退出码 0。
- `npm test -- --run`：**46 文件 / 295 项全部通过**；其中 `AppLayoutSidebarGroups` 10 项、`AppLayout` 其余 2 文件 11 项通过。
- `npm run build`：退出码 0（Vite 11.92s）。
- `tests/e2e/_sidebar_behavior.mjs`（真实 5173/18080，admin）：**28/28 项通过**，控制台 0 错误（登录前预期 401 已过滤）。覆盖 720 高度滚动、全部展开滚到底最后一项底边 576.2 ≤ 说明区顶 584.1、行高 40/38、文字 0 截断、横向溢出 0、折叠态 tooltip/无原生 title/64px 对齐、抽屉锁滚动、Esc 与遮罩关闭还焦点、360/390/1024/1280 断点切换、减弱动效。
- `tests/e2e/_sidebar_audit.mjs`：1440/1366/1280/1024/390、浅/深色、展开/折叠/抽屉、三角色截图与几何指标；补充核对 1920×1080（256 侧栏、nav 808/808、`navBottom=bottomTop=944.1`、body 横向溢出 0）。
- `tests/e2e/_ui_metrics.mjs`（三角色全部路由只读巡检）：退出码 0，无异常。

**边界**
- 只改侧栏实现、单测、验证脚本与文档；未改后端/数据库/Flyway/接口/路由/菜单项/权限/主题令牌/其它页面；未新增依赖。
- 未重建数据库、未跑依赖“空库 + seed”的完整浏览器 E2E；未做真实移动设备（仅无头 Edge 390/360 视口）与 Firefox/Safari 验证。
- 当前工作区含并行会话未提交改动（`main.css`、多个 `views` 等），本次改动与它们在同文件/同目录并存，尚未提交/推送。

### 115. 侧栏滚动条修复：6px 自定义细条、隐藏原生箭头、滚动条出现不改变菜单宽度（2026-12-28 19:20～19:35，Asia/Shanghai；未提交）

按用户要求只修改 `frontend/src/layouts/AppLayout.vue` 中侧栏滚动条相关样式与对应单测，不改菜单项/文案/路由/权限/业务页面/主题令牌/底部版本号结构，并保留上一轮与并行会话改动。

**根因（已核对并实测复现）**
- `.sidebar__nav` 同时声明标准 `scrollbar-width: thin; scrollbar-color: ...` 与 `::-webkit-scrollbar`（8px）；Chromium/Edge 下标准属性生效并覆盖 webkit 自定义样式，实际渲染原生滚动条（含上下箭头按钮）且占用 10px 宽（修复前实测 1280×720：`offsetWidth 227 / clientWidth 217`）。
- 未预留滚动条槽位，有/无滚动条时内容可用宽度不同（217 vs 227），激活胶囊、分组箭头、业务徽章与最长文案随之整体左移 10px（箭头 x 207→217、徽章 x 185→195、胶囊宽 217→227）。

**改动**
- `AppLayout.vue`：
  - 删除 `.sidebar__nav` 上的 `scrollbar-width: thin` 与 `scrollbar-color`；新增 `scrollbar-gutter: stable; margin-right: -6px;`，将 6px 槽位移入侧栏 14px 右内边距，内容区恒为 227px；未改 `overflow-y: auto`（不常驻滚动条）。
  - `::-webkit-scrollbar` 6px；新增 `::-webkit-scrollbar-button { display:none; width:0; height:0; }`、`::-webkit-scrollbar-thumb:hover { background: var(--color-text-tertiary); }`、`::-webkit-scrollbar-corner { background: transparent; }`；track 透明，thumb 使用 `var(--color-scrollbar)`。
  - Firefox 专属 `@supports not selector(::-webkit-scrollbar)` 分支内才设置 `scrollbar-width: thin; scrollbar-color: ...`，折叠态在该分支内 `scrollbar-width: none`；折叠态规则改为 `margin-right: 0; padding-bottom: 0; scrollbar-gutter: auto;` + `::-webkit-scrollbar { display:none; }`。
  - 保留既有：100vh/100dvh + overflow hidden、nav 唯一滚动区、底部说明 flex 固定行不遮挡、所有 nav 直接子项 `flex:none`、256px 宽度不变。
- `AppLayoutSidebarGroups.test.ts`：新增断言——nav `scrollbar-gutter: stable`、`margin-right: -6px`、无 `scrollbar-width/color`；webkit 滚动条宽度 6px、button 隐藏且 0 尺寸、track/corner 透明、thumb 使用令牌与 hover 提亮；标准属性仅在 `@supports not selector(::-webkit-scrollbar)` 分支且 `thin`/`scrollbar-color` 各仅 1 处；折叠态 `margin-right:0 / scrollbar-gutter:auto / 无标准属性 / webkit display:none`。
- 新增验证脚本 `tests/e2e/_sidebar_scrollbar_verify.mjs` 与证据 `docs/evidence/sidebar-scrollbar-20261228/`（修复前后截图、滚动条局部放大图、`verify.log`、`results.json`、`README.md`）。

**验证（实跑，真实滚动条模式 `ignoreDefaultArgs:['--hide-scrollbars']`）**
- `npm run typecheck` 退出码 0；`npm test -- --run` **46 文件 / 295 项通过**（侧栏 10 项）；`npm run build` 成功（13.38s）；上一轮 `_sidebar_behavior.mjs` 回归 **28/28** 通过。
- `_sidebar_scrollbar_verify.mjs` **58/58 通过**（admin/teacher1/student_a × 1280×720/1366×768/1440×900 × 浅/深色 + 折叠 + 390/360 抽屉）：
  - 滚动条占宽恒为 6px；溢出时 `offsetWidth 233 / clientWidth 227`；无溢出时槽位已预留但无滑块（1440×900 首屏 628/628、1440×1400 全展开 1128/1128）；
  - 溢出前后激活胶囊 `x=14,w=227,right=241`、激活文字 `x=64,w=167`、4 个分组箭头 `x=217,right=231`、nav 右留白 9px 完全一致（差值 0）；业务徽章无溢出/溢出均 `x=195,right=231`；
  - 最长文案「班级成长汇总（治理视角）」「模型接入与切换控制台」`scrollWidth == clientWidth == 167`、单行（高 19.5px）、不截断；
  - 像素核验：浅色 thumb `#C9D2CF`/底 `#F8F9F9`，深色 thumb `#39413E`/底 `#131615`（与 `--color-scrollbar` 令牌一致）；无溢出槽位 3528/3528 像素为侧栏底色，无轨道/滑块；修复前局部图有原生上下箭头，修复后无（顶部/底部无箭头像素）；
  - 计算样式 `scrollbar-width` 为 `auto`（Chromium 未命中 Firefox 分支），`CSS.supports('selector(::-webkit-scrollbar)') === true`；
  - 底部说明区 `navBottom === bottomTop`（720: 584.1、768: 632.1、900: 764.1），始终可见；折叠 64px：滚动条占宽 0、`margin-right:0`、`gutter:auto`、15 项行高 40、图标中心 31.5 vs 侧栏中心 32、文字宽 0；390/360 抽屉 256 宽、槽位 6px、页面横向溢出 0；页面脚本 0 错误。

**未实测**
- 真实 Firefox 下 `@supports not selector(::-webkit-scrollbar)` 分支的实际渲染；thumb `:hover` 颜色仅由 CSS 规则与单测断言，未做像素实测；真实移动设备与 Firefox/Safari 未验证（仅无头 Edge 真实滚动条 + 390/360 视口）。未重建数据库、未跑依赖空库的完整 E2E。

### 116. 图表鼠标悬停“糊成一块”修复：低透明度悬停带、tooltip 去过渡与 confine（2026-12-28 19:30～19:45，Asia/Shanghai；未提交）

按用户要求只改前端图表主题（`main.css` 新增两个颜色令牌、`utils/chart.ts`、`AdminAnalytics.vue` 的 `coverageChartOption`）及对应单测；不改业务数据、接口、路由、页面布局/主题令牌命名、`EChart.vue` 初始化逻辑与其它页面样式。

**根因（核对并实测复现）**
- `chartTheme().tooltip.axisPointer.shadowStyle.color` 取 `palette.grid`（`--chart-grid` 不透明实色 `#E8EDEB`/`#2A302E`）；图表 `axisPointer.type='shadow'` 悬停时整块绘图区被实色覆盖。修复前 `/admin/analytics` 悬停截图（`before-coverage-hover-light.png`）显示“规则版本覆盖”整个绘图区变灰块、柱子和网格线被压住；`规则版本覆盖` 单系列横向条形铺满轴宽时最明显。
- ECharts tooltip 默认 `transitionDuration: 0.4s`，出现/移动时短暂半透明发虚；未设 `confine`，修复前实测 tooltip `y=766` 溢出 canvas 顶边（784）约 18px。

**改动**
- `frontend/src/styles/main.css`：`:root` 增加 `--chart-hover-band: rgba(20, 32, 30, 0.06);`；`html.dark` 增加 `--chart-hover-band: rgba(232, 236, 234, 0.08);`。
- `frontend/src/utils/chart.ts`：`chartPalette()` 新增 `hoverBand: cssVar('--chart-hover-band')`（含返回类型）；`chartTheme().tooltip` 增加 `transitionDuration: 0`、`confine: true`，`shadowStyle.color` 由 `palette.grid` 改为 `palette.hoverBand`，`backgroundColor` 保持不透明 `palette.surface`，未设置半透明/backdrop-filter/filter。
- `frontend/src/views/admin/AdminAnalytics.vue`：`coverageChartOption` 的 `axisPointer` 改为 `{ type: 'none' }`（`trigger: 'axis'`、formatter 不变）；其余 4 个图表及 `StudentHome`、`TeacherBatchAnalytics` 等继续 `shadow`。
- 单测：新增 `frontend/src/utils/__tests__/chart.test.ts`（2 项，浅/深色分别断言 `transitionDuration===0`、`confine===true`、`shadowStyle.color === --chart-hover-band` 且不等于 `--chart-grid`、背景为 `--chart-surface`、无 blur/filter 字段）；`frontend/src/views/__tests__/AdminAnalytics.test.ts` 新增 1 项（覆盖图 `axisPointer.type='none'`，其余 4 图 `trigger='axis'` + `shadow`）。测试从 main.css 解析令牌，不写死颜色。
- 新增 `tests/e2e/_chart_tooltip_verify.mjs` 与证据 `docs/evidence/chart-tooltip-20261228/`（修复前/后截图、`verify.log`、`results.json`、`README.md`）。

**验证（实跑）**
- `npm run typecheck` 退出码 0；`npm test -- --run` **47 文件 / 298 项通过**（原 295 + 新增 3）；`npm run build` 成功（15.43s）。
- `_chart_tooltip_verify.mjs`（1440 宽；admin/student_a；浅+深）：**33/33 项通过**，console error 0。
  - `/admin/analytics` 规则版本覆盖：浅色 tooltip `rgb(255,255,255)`、深色 `rgb(23,26,25)`，均 `opacity=1`、`transition-duration: 0s`、`filter/backdrop-filter: none`；不同条形文本切换正常，空白区不出现、移出隐藏；tooltip 完整位于 canvas 内（tip 581..717.4 / 963.5..1069.5 vs canvas 297..825 / 857.5..1073.5）。
  - 像素对比：浅色与深色 idle↔hover 在 tooltip 外扩 16px 之外差异像素均为 **0**（外扩 10px 内仅 tooltip 阴影），彻底无整块轴阴影；修复前整块灰块截图保留在 `before-*`。
  - 学生端单项得分条形图（shadow）：悬停带白底像素 `(241,242,242)`，等于 `rgba(20,32,30,0.06)` 叠加 `#FFFFFF`；网格线 `#E8EDEB` 在带内为 `(220,225,223)` 仍可见；无实色 `#E8EDEB/#2A302E` 覆盖像素；tooltip 0s、不透明、在 canvas 内。
  - 学生端历史趋势折线图：tooltip `rgb(255,255,255)`、0s、完整位于 canvas 内。

**未实测**
- 当前演示库有效样本 n=4<5：`/admin/analytics` 其余 4 个图表（等级构成、分数段、单项率、分组对比）与教师端批次分析页图表被小样本抑制未渲染，未做真实浏览器悬停；这些图表 option 仍为 `shadow` 且由单测断言，悬停带样式与学生端条形图共用同一 `chartTheme()`。
- 真实 Firefox/Safari、触屏设备与其它数据集未验证。

### 117. 其它角色图表页同类问题排查（2026-12-28 19:39～19:55，Asia/Shanghai；仅审计脚本/证据/文档，未改业务代码）

排查“其他角色页面是否也有图表悬停糊块问题”。全量扫描 `frontend/src`：仅 4 个视图使用 ECharts（`AdminAnalytics.vue`、`TeacherBatchAnalytics.vue`、`StudentHome.vue`、`StudentHistory.vue`），全部通过 `EChart.vue` / `chartTheme()`；没有视图覆盖 tooltip 背景、过渡、`confine`、`shadowStyle` 或 `extraCssText`。除已特判的规则版本覆盖外，其余图表均为 `shadow` 或折线默认指示器，已继承第 116 节的 `hoverBand` 与 tooltip 修复。

**验证（`tests/e2e/_chart_roles_audit.mjs`，72/72 通过，console error 0；证据 `docs/evidence/chart-other-roles-20261228/`）**
- 学生端真实数据：`/student` 单项得分条形图、`/student/history`「可比趋势」折线图，浅/深色 tooltip 均不透明（`rgb(255,255,255)` / `rgb(23,26,25)`）、`transitionDuration:0s`、无 filter、完整位于 canvas 内；单项图悬停带浅色 `(241,242,242)`、深色 `(39,42,41)`，无实色网格覆盖。
- 教师端：真实 `/teacher/batches/1/analytics` 因 `n=2<5` 被小样本抑制（0 图表，页面正常提示）；用 Playwright `page.route` 仅拦截 GET 注入单测虚构聚合夹具（`n=6`，不改数据库/后端）后 3 图（等级构成、总分数段、单项≥60 比例）浅/深色全部渲染，tooltip 与悬停带检查通过。
- 管理端：同理夹具注入后 5 图（等级构成、总分数段、单项≥60 比例、各分组及格率、规则版本覆盖）浅/深色全部渲染；tooltip 检查全部通过；覆盖图无轴阴影（仅柱体自身 hover 提亮），其余 4 图悬停带为低透明度 `(241,242,242)` 浅 / `(39,42,41)` 深，`opaque_grid_from_bg = 0`，无整块灰块。
- 像素核验：所有 shadow 图表浅色带为 `rgba(20,32,30,0.06)` over `#FFFFFF`，深色带为 `rgba(232,236,234,0.08)` over `#171A19`；无 `#E8EDEB`/`#2A302E` 从背景覆盖柱体或网格线；带内网格线仍可见（如 `#E8EDEB → (220,225,223)`）；最大差 ≤37 仅来自抗锯齿/柱体高亮。
- 截图 36 张（各图 idle/hover、浅/深）+ `verify.log` + `results.json` + `README.md`。

**结论与边界**
- 其它角色页面无需再改业务代码；同类问题已由全局 `chartTheme()` 修复覆盖。当前演示库 `n=2<5` 抑制了管理端其余 4 图与教师端 3 图，故它们用浏览器内夹具验证（已注明），非真实数据；未测 Firefox/Safari、触屏与打印导出。

### 118. 公开认证页面优化：登录页 Caps Lock/辅助入口与账号开通说明、忘记密码公开指引页（2026-12-28 19:40～19:58，Asia/Shanghai；未提交）

按用户要求只优化公开认证体验；先核对现状（仅 `LoginView.vue` 一个公开认证页，后端无注册/找回接口，项目不做公开自助注册），本轮未新增公开注册、自助找回、验证码/邮件发送或任何假接口，未改后端/SecurityConfig/AuthController/数据库/认证 store/CSRF/Session/redirect 逻辑。

**改动文件**
- `frontend/src/views/LoginView.vue`（增量）：Caps Lock 提示（密码框 `keydown/keyup` 读 `event.getModifierState?.('CapsLock')`，仅聚焦且大写锁定时显示「大写锁定已开启」，`role=status` + `aria-live=polite`，固定 `min-height:20px` 行不挤动布局）；密码输入框下方右侧「忘记密码？」RouterLink `/forgot-password`；主按钮下「没有账号？查看账号开通说明」RouterLink `/register`；卡片头部补「请使用管理员或院系分配的账号登录」；演示区在 `!demoLoading && !demoError && demoAccounts.length===0` 时整体隐藏（含分隔线与“未开放演示账号”文案），loading/error/有账号三态保持不变；保留 `.login/.login-submit/.login-alert/.login-notice/.account` 等类名、`autocomplete`/`show-password`/redirect/switched 逻辑与错误保留账号行为。
- 新增 `frontend/src/views/AccountOpenView.vue`（`/register`，name `account-open`，`public:true`，标题“账号开通说明”）：明确不开放自助注册，账号由管理员/院系教务按学籍或教师名单统一创建或 CSV 批量导入；分学生/教师/管理员说明开通方式；初始账号密码发放与传播安全、“个人中心”改显示名与密码（纯文字，无未登录直链）；返回登录主按钮 + 忘记密码链接；无表单/接口。
- 新增 `frontend/src/views/ForgotPasswordView.vue`（`/forgot-password`，name `forgot-password`，`public:true`，标题“忘记密码”）：说明未启用短信/邮箱自助找回，通过管理员/院系教务核验后重置；`ol` 5 步（确认身份信息→联系教师/教务/管理员核验→管理员核实后重置→返回登录并用新密码→安全提示不会索要原密码）；返回登录主按钮 + 账号开通说明链接；无假输入框/发送按钮/接口。
- `frontend/src/router/index.ts`：`/login` 后新增两条公开路由，其余守卫、`/login` 已登录重定向、404 逻辑不变。
- 测试：`LoginView.test.ts` 新增 3 项（公开入口/头部说明、Caps Lock 显示与隐藏、空演示账号隐藏分隔线与提示），并在错误口令用例补“保留已填账号、不区分账号不存在”断言；新增 `PublicAuthPages.test.ts` 3 项（两页结构/文案/链接/无表单无接口无存储）；`router.test.ts` 新增公开路由名称/路径/标题与未知路径 404 断言。

**验证（实跑）**
- `cd frontend && pnpm test`：**48 文件 / 305 项全部通过**；`pnpm typecheck` 退出码 0；`pnpm build` 成功（12.91s）。
- `tests/e2e/_public_auth_pages_verify.mjs`（真实 5173，无头 Edge）：**47/47 通过**，console error 0。证据 `docs/evidence/public-auth-pages-20261228/`（11 张 1440/390 浅/深色截图、`verify.log`、`results.json`、`README.md`）：
  - 登录页公开入口与头部说明存在，无“立即注册/记住我”；autocomplete/show-password 保留；6 张演示卡片正常；点击演示卡片登录成功到达 `/student`。
  - Caps Lock：聚焦+合成 keydown 报告 CapsLock 显示提示（role=status/aria-live=polite，84px 宽），失焦后为空且 `display:none`；主按钮 y 前后均 372.75 不位移。
  - 演示账号为空（route 返回 `[]`）时分隔线与演示区 DOM 均为 0，无“未开放演示账号”文案；公开入口仍在。
  - `/register` 与 `/forgot-password` 未登录可直达，标题分别为 `账号开通说明 · FitInsight`、`忘记密码 · FitInsight`，h1/main aria-labelledby/5 步 `ol` 正确；无 form/input/button、无“发送验证码/发送重置链接”；链接正确；Tab 聚焦后 outline 2px solid；390px 三个页面横向溢出 0，账号卡片单列堆叠；1440 深色三页 `html.dark` 生效且无溢出。

**未实测 / 边界**
- 未重置演示库，未跑依赖“空库 + seed”的完整 E2E（既有 e2e 依赖的登录文案已保留）；未改后端/数据库/接口/认证机制/其它页面样式。
- Caps Lock 用真实浏览器合成事件验证，未在物理键盘 Caps Lock 与移动输入法下验证；未测 Firefox/Safari、读屏软件实际播报与真实移动设备。



### 119. 全站页面 UI 巡检与修复：表格文本截断、宽表溢出、超高弹窗遮挡与登录页账号说明截断（2026-12-28 19:35～20:20，Asia/Shanghai；未提交）

按用户要求对全部页面做 UI 正常性与风格一致性检查并修复。范围覆盖 admin / teacher1 / student_a 全部菜单页、个人中心、通知中心、动态详情页、公共页（登录 / 账号开通说明 / 忘记密码 / 403 / 404），1440×900 浅/深色 + 390×844，全部 el-tabs 页签及核心弹窗/抽屉；不改后端、接口、路由、权限、菜单数据与业务逻辑，不新增依赖。

**发现并修复**
- `AdminGrowthCanteen.vue`：每日供应/菜品档案两表原为单行 + ellipsis，营养值/过敏原/编码被截断，最小列宽 1160/1170 > 1134 产生横向滚动。去掉省略，单元格换行，过敏原标签与交叉接触分两行，营养值分行，列宽收拢为 1044/1126。
- `AdminGrowthFoodLibrary.vue`：去掉单行省略，别名/营养值/默认份量/更新时间完整换行，列宽 994（最近更新 140）。
- `AdminRules.vue`：去掉单行省略与 1110px 内部滚动，列宽 1036，规则名称/来源/分组/创建启用信息完整换行（创建人、创建时间、启用时间分行）。
- `AdminOpsOverview.vue`：批次表 `min-width:1180px` 超出容器 1086 导致「上报样例」列与导出按钮被裁，列宽与表格最小宽收敛为 1086/1054。
- `AdminExtModelConsole.vue`：去掉表格全局 nowrap，日志表操作人与变更列换行完整展示，列宽 196/116；4 个页签无截断/横向滚动。
- `StudentExtReport.vue`：考核数据字典标签组与标准来源/说明允许换行，不再省略。
- `StudentExtTraining.vue`：训练指南标签条改为自动换行，不再把后续标签裁成半张。
- `styles/main.css`：全局 `.el-dialog` 改纵向 flex + `max-height: calc(85vh - 8px)`，header/footer 固定、body 滚动，解决新建菜品（821px）/新建模板（969px）等超高弹窗底部按钮超出 900 视口；仅正文滚动。
- `AdminGrowthTemplates.vue`：弹窗标签宽 112→128，修复「单次时长（分钟）」折行。
- `LoginView.vue`：演示账号说明去掉单行 line-clamp，允许完整换行；卡片上下内边距 32→28，1440×900 保持单屏 900。

**验证（实跑）**
- `cd frontend && npm run typecheck`：通过；`npm test`：48 文件 / 305 项全部通过；`npm run build`：成功。
- 浏览器（真实 5173/18080，无头 Edge）：修复后 106 个角色-页面状态（浅 1440 / 深 1440 / 浅 390）无页面横向溢出、无文本截断、无深色白块，除登录前 `/auth/me` 预期 401 外无 console/page error；全部标签页与 26 个桌面弹窗 + 17 个移动弹窗无内容截断；超高弹窗 1440 底边 892≤900、390 底边 836≤844 且 footer 可见；`AdminItems` 1474px 宽表横向滚动为既有需求保留。
- 证据：`docs/evidence/ui-audit/ui-check-20261228/`（`README.md`、`before/`、`after/`、`final/`、`final-public/`、`final-results.json`）。

**边界**
- 移动端宽表仍沿用既有内部横向滑动 + 固定操作列模式，未重做移动端卡片；未测 Firefox/Safari 与真实移动设备；保留并行会话未提交改动；未提交/推送。


### 120. UI 修复整合文档落地（2026-12-28 20:33，Asia/Shanghai）

- 新增 `docs/UI修复整合说明_2026-12-28.md`：将 2026-12-28 全部 UI 修复（管理端菜单分组排序、侧栏布局与滚动条、图表悬停/tooltip、公开认证页与登录页、全站表格截断/宽表溢出、超高弹窗、标签折行与登录页说明截断）整合为单一文档，含问题对照、文件变更清单、最终实跑验证（typecheck 0 错 / 48 文件 305 项测试 / build 成功 / 106 状态浏览器巡检）、回归注意事项与边界。
- 证据 `docs/evidence/ui-audit/ui-check-20261228/README.md` 顶部补充整合文档链接；未改业务代码。

### 121. DOC-01 公开认证页与个人中心口径修正（2026-12-28 20:36～20:40，Asia/Shanghai；未提交）

按 `03_下一步任务提示词.md` §0.1 修正三处与系统实际能力不一致的提示口径；只改文案与对应测试，不新增公开注册、自助找回、短信/邮箱验证码、管理员后台重置密码或任何后端/数据库/认证逻辑；保留工作区所有并行未提交改动，未提交/推送。

**改动文件**
- `frontend/src/views/AccountOpenView.vue`：导语改为“学生与教师账号须先由任课教师或院系教务核对名单，再由系统管理员在‘账号管理’中统一创建，或通过 CSV 批量导入”；学生/教师/管理员开通方式与初始账号发放统一改为“系统管理员”；保留标题、角色列表、链接与“不提供注册申请或提交入口”说明。
- `frontend/src/views/ForgotPasswordView.vue`：导语明确“未启用短信或邮箱自助找回，也暂未开放后台自助重置密码入口”，按学校线下流程核验处理；5 步标题/说明改为登记、按学校流程核验等待、按学校通知登录；安全提示、链接与“不提交任何重置请求”说明保留。
- `frontend/src/views/AccountCenter.vue`（仅两处）：FAQ 第 1 条答案改为“不提供自助找回，也暂未开放后台自助重置密码入口；请联系任课教师、院系教务或系统管理员，按学校流程处理”；安全提示最后一条同步为“请任课教师、院系教务或系统管理员按学校流程处理”。个人中心功能、表单、按钮、样式及其它文案未动。
- `frontend/src/views/__tests__/PublicAuthPages.test.ts`：更新新文案断言，增加旧口径反向断言；保留无 form/input/button/textarea、无接口/存储、链接数量与 href 等断言。
- `frontend/src/views/__tests__/AccountCenter.test.ts`：在安全页与 FAQ 测试补充新口径断言及旧口径反向断言。
- `docs/AI交接_2026-12-28_UI修复与公开认证页.md`：仅修正 §1.5 中“管理员/院系按名单创建”与忘记密码/后台重置相关的错误口径句；其余历史记录保留。

**验证（实跑）**
- 定向：`PublicAuthPages.test.ts` 3 项 + `AccountCenter.test.ts` 25 项 = **2 文件 / 28 项通过**；回归：`LoginView.test.ts` 11 项 + `router.test.ts` 7 项 + `PublicAuthPages.test.ts` 3 项 = **3 文件 / 21 项通过**（20:39，`router.test.ts` 单跑通过）。
- `npm run typecheck` 退出码 0；`npm run build` 退出码 0，Vite 11.83 s（20:39）。
- 旧口径 grep：`管理员核实后重置密码|管理员或院系按班级名单开通|院系教务统一创建|请联系管理员或院系教务重置` 在 `frontend/src` 仅剩测试中的反向断言（无页面残留）。
- 未运行真实浏览器/完整 E2E；仅组件单测 + typecheck/build。`LoginView.vue` 头部“请使用管理员或院系分配的账号登录”、AccountCenter 资料更正句等不在 §0.1 范围的既有表述未改动。

**边界**
- 不新增任何注册/找回/验证码/管理员重置密码/强制首次改密能力；未改 `LoginView.vue`、`router/index.ts`、`AccountCenter.vue` 其它内容、后端、数据库、迁移、样式；未提交/推送；TEST-01 随后按顺序单独完成（见 §122）。

### 122. TEST-01 前端全量测试稳定性修复（2026-12-28 20:40～20:44，Asia/Shanghai；未提交）

在 DOC-01 完成并验证后单独执行 TEST-01；只改测试侧文件（`setup.ts`、`router.test.ts`、`AdminExtModelConsoleFlags.test.ts`），未改 `vitest.config.ts`、业务源码、路由实现、API、后端、迁移、样式与公开认证页；不提交/推送，保留工作区并行未提交文档改动。

**复现与根因**
- 既有 20:35 检查：全量 48 文件/305 项两次 304/305；`router.test.ts` 首个 `beforeEach` 并行 30s 超时（单文件 7/7 通过）；`AdminExtModelConsoleFlags` 结束 5 条 rAF 未处理拒绝。
- 本轮修复前实跑（热缓存、无并行测试）：全量 3 次均 48/305 通过（16.01/14.82/15.82s，退出码 0）；单跑 router 7/7（测试 2.44s）、AdminExt 9/9；未复现原超时，但实测到：全量并行 router 首次导航 8.36s vs 单跑 2.44s；jsdom 直接探测 rAF/cAF 为 `undefined`；AdminExt 使用 `ElMessage` 而无清理。
- 根因：① setup 缺 rAF/cAF，jsdom 默认不提供，ElMessage 过渡/清理在测试销毁后调度 rAF；② router 单例首次 `replace('/login')` 懒加载 LoginView，并行冷启动/编译竞争下 30s hook 预算不足，测试无预热。

**修复**
- `frontend/src/test/setup.ts`：新增 rAF/cAF polyfill（setTimeout 16ms/clearTimeout，挂 window + globalThis），保留既有 ResizeObserver/matchMedia/scrollTo stub。
- `frontend/src/views/__tests__/AdminExtModelConsoleFlags.test.ts`：新增 `afterEach`（`ElMessage.closeAll` → flush → 35ms → 清 body → restoreMocks）；新增 1 项 rAF/cAF 稳定性回归测试（9→10 项）。
- `frontend/src/__tests__/router.test.ts`：测试侧预热 `import '@/views/LoginView.vue'`；`beforeEach` 单钩子 60s 安全预算（全局 hookTimeout 仍 30000）；7 项断言未改/未删；未改业务懒加载。
- `frontend/vitest.config.ts` 未改。

**验证（实跑）**
- 定向：router 7/7（测试 1.57s，较修复前 2.44s）；AdminExt 10/10；`npm run typecheck` 退出码 0。
- `npm test` 连续 3 次：**48 文件 / 306 项全部通过**，18.00s / 14.99s / 13.92s（wall 19.17/16.26/15.14s），退出码均 0；`FAIL|Hook timed out|requestAnimationFrame|Unhandled|unhandled|ReferenceError|Vue warn` 扫描均无命中；测试数因新增稳定性回归由 305 增至 306。
- `npm run build`：退出码 0，Vite 10.74s。
- 日志：本机 `.runtime/doc01-test01/`（忽略目录）。

**边界**
- 热缓存下未复现原 30s 超时，已如实记录；修复依据原构建检查失败事实、并行/单跑耗时差及 jsdom 缺 rAF 实测；未降低断言强度。
- 未运行完整浏览器 E2E/真实模型/性能/后端测试；未改业务/后端/公开认证页；未提交/推送；当前工作区含并行未提交文档改动，非最终冻结。

### 123. 提示词与结项状态文档同步（2026-12-28 20:48，仅文档）

按用户“继续执行，修复提示词说明的文档”将两项已完成小修的结项状态同步到提示词/状态入口，避免后续接手重复执行；本轮**只改文档，未改代码、测试或运行态**，未提交/推送。

- `docs/待开发与未完成功能/03_下一步任务提示词.md`：顶部状态改为 §0.1 DOC-01、§0.2 TEST-01 **均已完成**；§0.1/§0.2 标题注明完成时间（20:40/20:44）并加执行结果与“不要重复执行”；§8 已完成提示词清单补充两项。
- `docs/全系统构建检查与需求分析_2026-12-28.md`：顶部新增 20:45 后续执行状态；§0 结论项 2/3/4/5 标注已修/剩余；§2 规模注明 305→306；§3.1 增加 20:44 状态说明；§5 标题标注“已执行完成、保留作历史提示词”；§6 增加 20:48 变更记录。
- `docs/需求实现文档.md`：§0“当前核实口径”更新为 20:45，注明 DOC-01/TEST-01 已修复、勿重复执行。
- `docs/AI交接_2026-12-28_UI修复与公开认证页.md`：§3 顶部补充 20:44 后续更新（48 文件/306 项 ×3、typecheck/build 通过；旧 305 项为历史口径）。
- 保留 `docs/UI修复整合说明_2026-12-28.md`（并行未提交）、`docs/evidence/ui-audit/...`、`recheck-20261228/` 等并行内容未触碰；保留历史快照与旧数字时点，不重写历史。

未改业务/测试/后端；未运行新验证（本轮为纯文档同步，引用 20:38～20:44 实跑结果）；未提交/推送；当前仍非最终冻结。

### 124. 全站 UI 修复复核与补充修复（2026-12-28 20:35～21:05，Asia/Shanghai；未提交）

按 `docs/UI修复整合说明_2026-12-28.md`、本文件 §112～§120 与当前代码复核全站 UI；以 `a2b806d` 及工作区并行 DOC-01/TEST-01 为基线，已满足项不重复改写，仅修复复核确认的缺口；不改后端、数据库、接口、路由、权限与业务规则，不新增依赖。

**复核结论**
- UI-01：管理端顶层顺序为系统治理台/统计分析与可视化/免测与批次总览，分组顺序为训练与营养→教学视角→基础与权限→系统运维；`/admin/users`、`/admin/audit`、`/admin/growth/templates` 自动展开索引分别为 2/3/0，`/admin/users` 展开 `sidebar-group-admin-access`；15 项、15 tooltip 与不变文案保持不变。
- UI-02/03/04/06/07：侧栏布局与滚动条、图表 hoverBand/tooltip、公开认证页、全局弹窗高度约束、训练模板标签与登录页单屏均通过当前代码与既有专项证据复核。
- 备注：并行 DOC-01 已将登录页与公开页口径更新为“系统管理员统一创建/暂未开放后台自助重置”，测试同步；本复核未回退。

**本轮补充修复**
- `frontend/src/views/admin/AdminGrowthCanteen.vue`：每日供应表「供应」列 min-width 150→134，供应表最小列宽合计 1060→1044（菜品表 1126 不变）；1440 实测表/容器均 1134，无内部横向滚动。
- `frontend/src/views/admin/AdminExtModelConsole.vue`：AI 审计日志「事件」列 min-width 96→116，修复「纯规则回退」标签被裁；模型控制台 4 个页签均无业务文本截断。
- `frontend/src/views/teacher/TeacherBatch.vue`：免测审核「免测原因」增加 `reason-text--wrap` 完整换行，不再单行省略；成绩申诉原因既有两行策略不变。

**验证（实跑）**
- 当前环境 PATH 无 `npm`，使用 bundled Node + pnpm 执行等价脚本：`typecheck` 退出码 0；`test` **48 文件 / 306 项全部通过**（含 TEST-01 的 306 口径）；`build` 退出码 0（Vite 11.02 s）。
- 全路由：55 路由 ×（浅 1440/浅 390/深 1440）=165 视图；页面横向溢出 0、1440 业务表格内部溢出 0、深色白块 0、页面/控制台错误 0。390 宽表保留既有内部横向滚动（14 个视图有表格内部滚动）与组件/次要元信息省略。
- 页签：9 个页签页、31 页签 × 3 条件 =93 次点击；页面溢出 0、白块 0、页面/控制台错误 0；1440 下仅学生历史页 `el-select` 已选值存在组件级省略。
- 目标页：食堂供应/菜品、食物库、规则、总览、模型控制台、报告解读、训练指南均无页面溢出与业务文本截断；总览批次表/规则表宽 1086、食堂与食物库 1134、模型控制台 1102、报告解读 522。新建模板/新建菜品弹窗底边均 892≤900、footer 底边 876；训练模板标签宽 128px；登录页高度 900、卡片上下内边距 28px、账号说明完整换行。
- 公开页：`/login`、`/register`、`/forgot-password` 在 1440 浅/深均无横向溢出、高度 900；390 浅无横向溢出。
- 核心弹窗/抽屉：142 个展开状态（1440×900 / 390×844）全部在视口内、footer 可见、body 无横向溢出；页面/控制台错误 0。过程仅触发 `/api/v1/growth/me/meals/recommend` 读计算 POST，无表单提交/业务写入。
- 证据：`docs/evidence/ui-audit/ui-check-20261228/recheck-20261228/`（`full-results.json`、`tabs-results.json`、`targeted-results.json`、`dialogs-results.json`、`public-results.json`、`rules-lines.json`、`screenshots/`、`commands/`、`README.md`）；同时补充 `docs/evidence/ui-audit/ui-check-20261228/README.md`、`docs/UI修复整合说明_2026-12-28.md`。

**边界**
- 未运行依赖空库 + seed 的完整浏览器 E2E、后端测试、真实模型/性能；未测 Firefox/Safari、真实移动设备/读屏。
- 1440 的 Element Plus 下拉已选值省略、390 顶栏面包屑/带 `title` 的审计摘要与移动端宽表次要元信息省略属于既有组件/移动端呈现策略，未在本轮重写；AdminItems 1474px 宽表例外保留。
- 本轮三处为展示样式/列宽微调，未新增单测；既有 48 文件/306 项通过。未提交、未推送；当前工作区仍含并行会话未提交改动，非最终冻结。

### 125. SEC-01c 管理员重置密码 + 强制首次改密（2026-12-28 21:01～21:36，Asia/Shanghai；未提交；最终全量已实跑）

按用户授权实现 SEC-01c：在不接短信/邮箱自助找回、不做公开注册的前提下，把“忘记密码”指引与管理员“账号管理”打通为“校内线下核验 → 管理员重置并一次性发放临时密码 → 首次登录强制改密 → 旧密码/旧会话失效 → 审计”闭环。**21:22～21:36 收尾轮补齐并完成最终验证；以下均为当前工作区未提交状态，基于 `HEAD=a2b806d`。**

**范围与实现（当前工作区，未提交）**
- 迁移：`V23__user_must_change_password.sql`（`users.must_change_password TINYINT(1) NOT NULL DEFAULT 0`，位于 `credential_version` 之后；不新增表，业务表仍 43 张；V1～V22 旧迁移未改）。
- 后端：`UserAdminController` 新增 `POST /api/v1/admin/users/{id}/reset-password`（仅 ADMIN、需 CSRF、无请求体）；`UserAdminService.resetPassword` 生成 16 位 `SecureRandom` 临时密码（大小写/数字/符号各至少 1 位、排除易混淆字符、不与登录名相同），仅 BCrypt 存库；`UserMapper.resetPassword` 递增 `credential_version` 并置 `must_change_password=1`；写入 `USER_PASSWORD_RESET` 审计（不含临时密码/旧密码/哈希，不发站内通知，不提供再次查询，GET 该路径 405）；禁止重置自己 422 `CANNOT_RESET_SELF`、停用账号 422 `USER_DISABLED`、不存在 404 `USER_NOT_FOUND`、并发状态变化 409 `USER_STATE_CHANGED`、非法 id 422 `INVALID_PARAMETER`；`CurrentUserResponse`/登录/`GET /me` 增加 `mustChangePassword`；`AccountStatusFilter` 强制改密门禁仅放行 `GET /me`、`GET /auth/csrf`、`PUT /me/password`、`DELETE /sessions/current`，其余 403 `PASSWORD_CHANGE_REQUIRED`（不清会话）；改密成功 `updatePasswordHash` 置 `must_change_password=0`、`credential_version+1`，旧会话/当前改密会话后续请求 401 `SESSION_REVOKED`（退出通道仍放行）。本轮收尾**未改后端实现**（后端由并行实现，经审查与测试验证）。
- 前端：`api/types.ts` 增加 `mustChangePassword`；`api/admin.ts` 增加 `resetUserPassword`；`stores/auth.ts` 增加 `mustChangePassword` getter；`AdminUsers.vue` 操作列新增“重置密码”（仅启用且非当前登录账号；本人行提示“不可重置/停用自己”；二次确认；成功弹窗一次性展示临时密码/复制/关闭或卸载清空、不写浏览器存储；403/404/409/422/网络错误提示）；`LoginView.vue`/`router/index.ts` 登录后及守卫强制跳 `/account`（**强制改密时除 `/account` 外全部重定向**）；`AppLayout.vue` 强制改密期间暂停通知铃铛/未读轮询/SSE；`AccountCenter.vue` 强制改密态（默认且锁定“账号安全”，顶部提示“管理员已重置你的密码，请先修改密码后继续使用”，改密成功后退出重新登录）；`format.ts` 增加 `USER_PASSWORD_RESET: '管理员重置密码'` 审计标签；`ForgotPasswordView.vue` 按 §4.1 更新导语与 5 步，`AccountOpenView.vue` 说明系统管理员创建/CSV 导入、一次性临时密码与首次改密，`AccountCenter.vue` FAQ/安全提示按 §4.2 更新；两公开页仍无表单/输入框/发送按钮/接口调用，不新增验证码/自助找回。
- 测试：新增 `backend/src/test/java/com/healthcheck/PasswordResetIntegrationTest.java`（5 项）、`UserPasswordResetIntegrationTest.java`（6 项）；前端更新 `AdminUsers.test.ts`（6 项）、`LoginView.test.ts`（13 项）、`router.test.ts`（8 项）、`AccountCenter.test.ts`（27 项）、`PublicAuthPages.test.ts`（3 项）、`AppLayoutNotifications.test.ts`（3 项）、`format.test.ts`（6 项）。

**最终验证与证据（实跑）**
- 后端定向：`.\mvnw.cmd -B "-Dtest=PasswordResetIntegrationTest,UserPasswordResetIntegrationTest" "-DargLine=-Djdk.attach.allowAttachSelf=true" test` → **Tests run: 11, Failures: 0, Errors: 0, Skipped: 0；BUILD SUCCESS**（21:28，日志 `.runtime/sec01c-final-targeted.log`）。覆盖：管理员重置成功/一次性临时密码/BCrypt/标记/凭据版本/审计无明文、禁止重置自己/停用/不存在/非法 id、非 ADMIN 403、未登录 401、缺 CSRF 403、旧会话 `SESSION_REVOKED`、强制改密白名单/403 `PASSWORD_CHANGE_REQUIRED`、改密成功恢复、重复重置使旧临时密码/旧临时会话失效、GET 再次查询 405。
- 后端全量：`cd backend; .\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test`（`.env` 指向独立 `health_check_test`，127.0.0.1:3307）→ **24 个测试类 / 215 项通过，0 失败/0 错误/0 跳过；BUILD SUCCESS**（21:30:47，55.684 s；日志 `.runtime/sec01c-final-backend-full.log`）；日志含 `Database: jdbc:mysql://127.0.0.1:3307/health_check_test` 与 `Successfully applied 23 migrations ... now at version v23`（V23 clean+migrate 通过）。
- 后端打包：`.\mvnw.cmd -B -DskipTests package` → **BUILD SUCCESS**（21:30:59；日志 `.runtime/sec01c-final-package.log`）。
- 前端定向：`AdminUsers.test.ts`、`LoginView.test.ts`、`router.test.ts`、`AccountCenter.test.ts`、`PublicAuthPages.test.ts`、`AppLayoutNotifications.test.ts`、`format.test.ts` → **7 文件 / 66 项通过，0 失败**（21:36，日志 `.runtime/sec01c-final-targeted-frontend.log`；含强制首次改密成功流）。
- 前端全量：`npm test -- --run` → **48 文件 / 316 项通过，0 失败**（21:36，14.56 s；日志 `.runtime/sec01c-final-vitest.log`）。`48 文件/306 项` 为 20:44 TEST-01 时点口径，不是本轮结果。
- 前端类型检查/构建：`npm run typecheck` 退出码 0（日志 `.runtime/sec01c-final-typecheck.log`）；`npm run build` 退出码 0、Vite 9.60 s（日志 `.runtime/sec01c-final-build.log`）。
- 证据边界：本轮证据为真实测试/构建日志，已归档到 `docs/evidence/sec01c-20261228/`（README + `logs/` 7 份日志 + SHA-256；`.runtime/sec01c-final-*.log` 为原始落盘）；**未运行完整浏览器 E2E、真实模型/高德、性能基准**，未产出 SEC-01c 专用截图；不把既有 UI 巡检或 mock 证据当作浏览器验收。
- 文档同步：`api.md` §1/§1.1/§2/错误表、`database.md` V23、`需求实现文档.md` 顶部/SEC-01 行/G20、`03` §0.3/§4/§7/§8、`01`/`02`/`05`、`AI交接_2026-12-28_UI修复与公开认证页.md`、`UI修复整合说明_2026-12-28.md`、`全系统构建检查与需求分析_2026-12-28.md`、`SEC-01c_..._需求分析与实现文档.md` §0/§7、`test-record.md` §82。

**边界**
- 仅工作区未提交实现，不属于 `a2b806d` 基线；未提交/未推送。
- 未实现：公开注册、短信/邮箱自助找回与验证码、密码过期、MFA、登录限流/锁定、管理员重置的站内通知、演示账号/HTTPS/Secure Cookie；管理员重置不替代“找回密码”自助流程。
- 未把本功能写成最终冻结/浏览器端到端验收；未改开题材料/开题报告/开题答辩PPT/隐私原文件。

### 2026-12-29 AppLayout 侧栏宽度与菜单复验

- 已有修复涉及 frontend/src/styles/main.css、frontend/src/layouts/AppLayout.vue 和 frontend/src/layouts/__tests__/AppLayoutSidebarGroups.test.ts。展开宽度 256px，折叠 64px，文字弹性占用剩余宽度，徽章、角色代码和品牌按钮防挤压。接续时修复已在 a2b806d 中，保留并行改动。
- frontend 中通过临时 npm 11.6.2 CLI 执行 npm run test -- --run（48 文件、316 项通过）、npm run typecheck、npm run build，退出码均为 0。未新增依赖。
- 本机无头 Edge，admin / teacher1 / student_a（15 / 6 / 12 项），浅深主题，视口高 760px。1280、1440、1920 展开宽 256px，主区偏移同步；1100、390、360 抽屉宽 256px，无页面横向溢出。36 组展开检查无文字截断、品牌或徽章重叠；18 组折叠检查均为 64px、图标居中、文字隐藏、首项 tooltip 可见。抽查主题边框、胶囊和引导线正常。未验证真机、其他浏览器及极端缩放。日志 .runtime/side-recheck.log。

### 2026-12-29 FR-06 R02/A17 专项复验

- 增加跳至正文、路由切换聚焦、搜索及管理员导出预览关闭回焦，修正统计标题层级、装饰图标、学生首页窄屏溢出。学生首页与历史页增加打印入口，打印时隐藏操作区并保留说明。ECharts 启用 ARIA、纹理与动态减少动画，调整文字及图表颜色。未增加运行时依赖。
- [修复前](evidence/a17-fix-before/results.json) 121 PASS、26 GAP、1 ERROR，管理员流程中断。[修复后](evidence/a17-fix-after/results.json) 175 PASS、0 GAP、0 ERROR、47 INFO、18 MANUAL、5 UNVERIFIED。前后分别保留 55/67 个 PNG（含导出图）和 5/6 个 PDF。脚本适配忘记密码链接、两版规则数据及按名称选择 GB，学生打印改为检测可见按钮。前后版本及覆盖数不同，不能将通过数之差计为修复数。
- frontend 串行执行 node node_modules/vue-tsc/bin/vue-tsc.js --noEmit（9.43 秒）、node node_modules/vitest/vitest.mjs run（48 文件 318 项通过，0 失败，29.99 秒）、node node_modules/vite/bin/vite.js build（11.26 秒），均成功。首轮 9 项失败及 5 条异常，更新标题选择器、打印说明断言及 AriaComponent 模拟后全量通过。
- 仍需人工检查读屏及表格朗读、键盘焦点可见性、真实 200% 缩放、灰度辨识、打印分页与纸张效果。未验证 Firefox、Safari、真机及 axe 扫描。未运行性能基准，RES-01/02 暂缓。

### 2026-12-29 SEC-01c 公开认证指引已实现

忘记密码页使用 role 查询链接切换通用、学生、教师和管理员指引，未知或重复参数回退通用。保留五步与安全提示，补充办理前准备、重置后变化和四条 FAQ。账号开通页说明名单核对、管理员创建或 CSV 导入、密码发放及停用处理。院系教务仅协助线下登记核验，普通用户尚未开放。未启用公开注册、短信或邮箱自助找回，未改登录、强制改密、权限、后端或迁移。

frontend 实测，以下命令退出码均为 0。`npm test -- --run src/views/__tests__/PublicAuthPages.test.ts src/views/__tests__/LoginView.test.ts src/__tests__/router.test.ts` 通过 3 文件 28 项（7 + 13 + 8，17.04 秒），`npm run typecheck` 与 `npm run build` 通过，`npm test -- --run src/views/__tests__/AccountCenter.test.ts` 通过 27 项（6.24 秒）。

本机无头 Edge 访问独立 Vite 构建预览（未接后端），375px、390px 均无页面横向滚动，键盘切换三个角色、展开 FAQ 及两页互链通过。首次零请求断言发现全局守卫启动请求，分阶段复测每个视口冷启动各观察到一次 /api/v1/auth/csrf，角色切换、FAQ 和互链新增 fetch/XHR 为 0。保留全局会话恢复和强制改密守卫。页面组件无接口或存储写入，未验证真机及后端联调。

### 2026-12-29 SEC-01c 公开指引浏览器端到端验收

- 本机无头 Edge 159.0.4402.78，Vite 5178 → Spring Boot 18171 → 独立 MySQL 3307 / health_check_a17_12281811（V23）。串行使用虚构账号，未拦截接口。node tests/e2e/public_guides.mjs 退出 0，4 组场景、40 条分阶段记录、0 个页面脚本异常。另测登录页两个入口退出 0。保留 [请求记录](evidence/public-guides-1229/results.json)、[入口记录](evidence/public-guides-1229/links.json) 和 17 张 PNG。
- 未登录 375px 浅色、390px 深色，已登录学生 1366px 浅色，强制改密学生 390px 深色。验证两页直达、键盘切换学生/教师/管理员、未知角色回退、FAQ 展开、互链和返回登录。无横向溢出，已登录返回学生首页。角色参数仅影响文字，未以教师或管理员身份登录。
- 真实后端下，每次公开页整页加载观察到 GET /auth/csrf 200 和 GET /me（未登录 401、已登录 200，均省略 /api/v1）。从登录页点击两个入口、同页角色切换、FAQ 和两页互跳均无新增 API 请求。登录、退出后的令牌刷新和登录页演示账号请求单独计入对应阶段。
- 未发现需修改的产品缺陷。未启用公开注册、自助找回或新增角色。移动端为浏览器模拟，未验证真机或跨浏览器。
- 强制改密期间两条公开路由均受保护，改密和重新登录通过。夹具状态与复跑前提见同期测试记录。

### 2026-12-29 SEC-01c 学生、教师、管理员真实重置与强制改密 E2E

- 本机 Edge 159.0.4402.78、Vite 5178、Spring Boot 18171、独立 MySQL 3307 / health_check_a17_12281811（V23）。串行运行 node tests/e2e/sec01c_roles.mjs 两次，退出码均为 0。[首轮](evidence/sec01c-roles/sec1229_33655c/results.json) 70 条记录，[增加第二会话后的完整复跑](evidence/sec01c-roles/sec1229_b12b32/results.json) 80 条记录（含审计元数据，不是单测数），每轮 11 张截图。每轮新增三种角色及一个停用虚构账号，保留在隔离库供审计复核。
- 从真实管理员“账号管理”确认重置三个启用账号（含另一名管理员），POST 200。关闭临时密码弹窗后检查输入值与浏览器存储无临时密码残留。三角色均经临时密码登录，角色首页、/register、/forgot-password 被引导至 /account，业务请求返回 403 PASSWORD_CHANGE_REQUIRED。本人改密 PUT 204 并回到登录页，新密码登录恢复对应首页与两条公开页访问。未发现需修复的产品缺陷。
- 补测通过两阶段会话失效、越权拒绝和六条成功审计落库，详见同期测试记录。未改业务代码及数据库结构。

### 2026-12-29 01:07 · FR-06 R02/A17 与 SEC-01c 全量回归冻结

基于 `c1b0359` 加当前未提交工作区。Flyway V23，43 张业务表（不含迁移历史表），GB_2014 v1 共 8 分组、1004 条规则。后端 24 类 215 项通过，前端 48 文件 322 项通过，类型检查和构建成功。此前各节的数字保留为历史记录。

- 先备份浏览器证据与审计索引，隔离测试库串行回归，四阶段退出码均为 0。复核 248 个文件和 12 条审计索引均未变化。未发现需修改的业务代码。详见 [测试记录](test-record.md) 同期条目。
- A17 仍需人工复核读屏、焦点、真实 200% 缩放、灰度及纸质打印，另待跨浏览器和真机验证。RES-01 人工核算、RES-02 双评暂缓。EXAM-06 模板治理、AI-01 冲突复核、AI-07 历史复算、EXAM-01 封存纠错及免测代审边界待确认。 未执行性能基准、提交或推送。

### 2026-12-29 场所搜索与登录错误布局已修复

刷新成功后同步替换场所列表、页码和搜索元信息，移除搜索及分页主动滚动。登录页桌面端限制视口高度并使用面板内部滚动，窄屏使用自然文档流。

前端 npm run typecheck、npm exec -- vitest run src/views/__tests__/LoginView.test.ts src/views/__tests__/StudentExtVenues.test.ts（13 + 16 项，复跑 29/29，5.37 秒）、npm run build（Vite 10.71 秒）退出码均为 0。首轮类型检查发现新增断言误用 get().exists()，改用 find 后通过。

无头 Edge 使用前端构建及模拟接口。登录错误前后桌面文档保持 1440×900、1280×720，卡片宽 440px，390×844 下文档高度 1220→1277px，无横向溢出。场所请求延迟 650ms，展开高级设置后，1440 和 390 宽度搜索、切换类型、翻页期间保留 5 张卡片。首轮自动点击下拉项出现滚动，待菜单稳定后用可见坐标点击复测，搜索和选类型 scrollY 均保持 0，翻页分别保持 795 和 1995。未验证真机、真实高德或人工目视。

### 2026-12-29 11:35 附近运动场所与登录页真实浏览器验收

- 本机无头 Edge，Vite 5178 → Spring Boot 18171 → 3307/health_check_a17_12281811（V23）。虚构账号 student_a，串行执行。临时 LOCATION 授权夹具已清除。使用环境变量中的高德 Web 服务配置，浏览器定位采用固定 WGS84 测试坐标，未读取真实设备位置。未拦截业务接口。
- [首轮](evidence/venue-live-1229/results.json) 高德第 1、2 页各有 5 条不同 POI，但 count 均为 5，原实现隐藏第二页。AmapClient 对常用 5 条分页按上游 25 条窗口切片，窗口边界探测下一页。AmapVenueService 增加 totalLowerBound，前端以“至少”展示下限，避免宣称精确总数。新增 AmapPagingTest 覆盖 28 条跨窗口分页及末页。移动视口翻页曾偏移 21px，已为地址和加载提示预留空间并关闭结果区滚动锚定。
- [最终结果](evidence/venue-live-1229/after/results.json) 和 19 张复跑截图。1440×900、390×844 各覆盖首次查询、搜索、范围、类型、定位、第二页、恢复中心和关键词。共 16 次 AMAP_V5 实时响应，非缓存。刷新期间保留 5 张卡片，操作期间未检测到滚动偏移。第二页滚动位置分别保持 843px、2147px。见 [桌面](evidence/venue-live-1229/after/1440-page2.png)、[移动](evidence/venue-live-1229/after/390-page2.png)。
- 登录错误布局通过，后端专项 11 项、前端专项 30 项、类型检查和构建通过，详见同期测试记录。

### 2026-12-29 11:41 · 附近运动场所分页、滚动稳定性及登录页布局全量回归

冻结基于 `72146ac` 加当前未提交工作区。Flyway V23，43 张业务表，GB_2014 v1 共 8 分组、1004 条规则。后端 25 类 216 项、前端 48 文件 324 项全部通过，类型检查和构建成功。

- 先备份再串行回归，四阶段退出码均为 0。28 个原始证据文件复核一致，未发现需修复的缺陷。详见[测试记录](test-record.md)同期条目。未运行性能基准、提交或推送。
- 剩余待办包括移动真机 GPS、跨浏览器布局及更多地区的高德分页边界，A17 真实读屏、缩放和纸质打印。RES-01/02 人工验收继续暂缓。EXAM-06 模板治理、AI-01 冲突复核、AI-07 历史复算及 EXAM-01 封存纠错仍待确认。

### 2026-12-29 18:56 附近运动场所分页边界专项验收

- 独立演示库 health_check_a17_12281811（3307，V23），虚构学生 student_a，本机 Edge 1440×900。修复前模拟上游返回 9 条，首、次页各出现一次重复 ID。AmapClient 改为按 POI ID 保留首次出现顺序再分页，遇到全重复窗口停止，分页共享超时预算。场所页区分正常空结果和查询失败且无匹配缓存，后者显示重试。
- [真实高德复跑](evidence/venue-boundary-1229/live-final/results.json) 10 次实时响应。默认查询连续 6 页 30 个不同 ID，越过第 25 条时下限由 25 更新至 50。5 km 搜索“游泳”共 8 条，[末页](evidence/venue-boundary-1229/live-final/tail1.png) 3 条，下一页禁用。无匹配关键词显示正常空态。
- [模拟异常复跑](evidence/venue-boundary-1229/mock-final/results.json) 5 次响应。高德适配层连接 127.0.0.1:18829，真实后端、数据库及前端。模拟错误时缓存第 1、2 页各 5 条，无缓存时提示失败且不再声称已展示缓存。模拟成功响应中的 9 条去重为 7 条，分页 5 + 2。此目录的 AMAP_V5 也是模拟成功数据。真实接口未主动制造异常。
- 两轮串行退出码均为 0。共 56 张截图含最终 15 张。已清除临时授权 1 条及模拟缓存 7 条。深页需要读取前序窗口，高德调用量随页深增加；数据源实时变化时未提供跨请求快照保证。未运行性能基准、提交或推送。
- 后端专项 11 项、前端场所页 18 项、类型检查与构建通过，详见同期测试记录。

### 2026-12-29 19:43 · 场所分页去重与高德异常降级全量回归

冻结基于 `72146ac` 加当前未提交工作区。Flyway V23，43 张业务表，GB_2014 v1 共 8 分组、1004 条规则。后端 25 类 216 项、前端 48 文件 325 项全部通过，类型检查和生产构建成功。

- 四阶段串行退出码均为 0。56 张截图和 7 份 JSON 校验一致，真实与模拟证据分别保留。未发现需修复的回归问题。详见[测试记录](test-record.md)同期条目。未执行性能基准、提交或推送。
- 后续需评估深页重读前序窗口的调用成本和实时数据变化时的跨请求一致性，补真机 GPS、跨浏览器、读屏与打印验收。RES-01/02 继续暂缓，EXAM-06 模板治理、AI-01 冲突复核、AI-07 历史复算及 EXAM-01 封存纠错待确认。

### 2026-12-29 19:51 场所分页调用成本与一致性专项

- 原实现每页从第一个高德窗口重新读取。现在新搜索生成可选 UUID searchId，翻页沿用。服务端在授权检查后按学生、标识、转换后的中心、半径、关键词、类型和页大小隔离，复用已按 POI ID 去重的有序结果。相同查询串行补读窗口，失败不推进窗口号，仍走数据库缓存降级。每页 5 条，未新增依赖或迁移。
- [优化前](evidence/venue-cost-1229/before/results.json) 与 [优化后](evidence/venue-cost-1229/after/results.json) 均为真实高德。Edge 1440×900、演示库 health_check_a17_12281811、虚构 student_a、默认中心与 3 km，按 1、2、3、4、5、6、5、6 翻页。8 次页面查询的实际发送数从 1/1/1/1/2/2/2/2 变为 1/0/0/0/1/0/0/0，12 → 2，减少 83.3%。两轮前六页各有 30 个不同 ID，回看两页顺序一致。仅反映本次路径，非计费账单。
- 同进程最多 64 组，按最近访问淘汰，创建后 2 分钟过期，下次查询时清理。过期、淘汰、服务重启会重建，缺少 searchId 时独立读取。未取回的窗口仍受实时变化影响，降级缓存不保证同一顺序。首次直接查深页仍需前序窗口。
- [模拟异常](evidence/venue-cost-1229/mock/results.json) 独立运行，5 次页面请求触发 [4 次本地上游请求](evidence/venue-cost-1229/mock/calls.json)，覆盖缓存翻页、无缓存、9 条去重至 7 条并按 5+2 展示。保留共 21 张截图。清除 1 条临时授权和 7 条模拟缓存。未执行性能基准、提交或推送。
- 后端专项 11 项、前端 18 项、类型检查及构建通过，详见同期测试记录。

### 2026-12-29 页面功能完善与项目字典权重说明（20:16～20:45，Asia/Shanghai；未提交）

按 `docs/页面功能完善与项目字典权重建议.md` 完成 9 个页面的前端完善与测试补充；未修改已应用的 V1–V23 迁移，未把权重写入 `items` 表/字典，未新增依赖；未执行 commit/push。开始基线为 `HEAD=461090d`、后端 25 类 216 项、前端 48 文件 325 项。工作区同轮存在并行会话的 V24 公开认证/多角色未提交改动，本任务未触碰这些文件，全部保留。

**改动文件**
- 学生端：`StudentExtReport.vue` 新增仅打印页脚（三层结构摘要：实测条数/规则条数+总分+等级/AI 参考份数；显式 `AI生成` 或纯规则回退/生成失败/尚无 AI 标识；模型名 `actualModelVersion`、Prompt 版本、生成时间、校验摘要含 AI 状态/数值冲突数及明细/回退降级/SHA-256 摘要），并在 `@media print` 中保留既有隐藏侧栏 `.sidebar`、顶栏 `.topbar` 与 `.no-print`，补充隐藏 `.quality-form`、`.page-head__actions`、`.page-help`；`StudentExtNutrition.vue` 增加职责区分说明与跳转 `/student/growth/meals`；`StudentGrowthMeals.vue` 增加职责区分说明与跳转 `/student/ext/nutrition`。
- 教师端：`measurement.ts` 新增 `precisionModeLabel` 并让 `precisionHint` 显式区分“演示规则（两位小数）”/“正式国标（进位/取整）”，保留 `validMeasurement` 与原有进位/取整/舍入细节；`TeacherBatch.vue` 录入框 placeholder、字段提示、错误提示、CSV 精度说明及精度横幅均随批次规则与项目动态生成；`api/teacher.ts` 新增 `getRuleSet(id)`（`GET /rule-sets/{id}`），`TeacherBatch.vue` 每规则集只加载一次，按当前 `entryGroupCode` 匹配分组、按 `itemCode` 去重取首条权重，在“本批次评分项目”卡片展示实际权重（如 `0.40`/`0.60`，失败或无分组匹配显示“权重 —”且不阻塞录入），保留“来源为当前批次规则集、从 items 选配”说明；`EntryActions.vue` 将“缺测”改为“无法测试”，新增“去免测审核”入口（`open-exemptions`），`TeacherBatch.vue` 名单/录入卡片两处接入并切到免测审核页签，补充“因故/无法测试保留缺项草稿待补测、严禁 0 分替代缺项”说明，`markMissing` 缺项/零分保护语义未改；`TeacherHome.vue` 新增“待办聚合”卡片（待审免测/待审申诉/待复核处方/待复核周报的计数与直达链接，主数据后异步加载，单批次/单班级/单接口失败只降级并在卡片提示，不影响整页）；`TeacherExtPrescriptions.vue` 增加“复核状态 + 风险等级”筛选、筛选后选中同步，HIGH 风险仅展示转诊建议且不渲染审批区/提交函数再次拦截（即使异常数据 `state=PENDING_REVIEW`），“全部状态”映射为后端支持的 `ALL`。
- 管理端：`AdminItems.vue` 增加只读权重说明块及“前往评分规则”跳转 `/admin/rules`，并在“口径与约束”弹窗补充权重说明（未新增权重输入或列）；`AdminExtModelConsole.vue` 增加扩展模型控制台与成长模型路由的职责区分说明及互跳（切页签并滚动/聚焦）；`GrowthModelRoute.vue` 明确仅控制 growth 模块模型路由、与 ext-v2 渠道/路由独立，并提供前往扩展模型渠道入口（`go-channels`）。
- 测试：`StudentExtReport.test.ts`（6 项）、`StudentGrowthMeals.test.ts`（4 项）、新增 `StudentExtNutrition.test.ts`（3 项）、`measurement.test.ts`（4 项）、`EntryActions.test.ts`（3 项，缺测→无法测试）、`TeacherBatchAppeals.test.ts`（11 项，补权重/精度/快捷入口与权重加载降级）、`TeacherHome.test.ts`（新增 5 项）、`TeacherExtPrescriptions.test.ts`（新增 7 项）、`AdminItems.test.ts`（8 项）、`AdminExtModelConsoleFlags.test.ts`（12 项）、`GrowthModelRoute.test.ts`（6 项）；同步 `tests/e2e/aud_flow.mjs` 中“缺测”点击与提示文案两处为“无法测试”。本任务新增/扩展约 34 项用例，未删除既有断言。
- 说明：未改 `docs/页面功能完善与项目字典权重建议.md`、后端、迁移、样式令牌；两个旧索引（`EntryActions.test.ts`、`aud_flow.mjs`）仅随按钮改名同步文案。

**验证（实跑）**
- 定向 Vitest：11 个受影响测试文件 → **11 files / 69 tests passed**（20:36，exit 0；日志 `.runtime/page-polish-targeted.log`）。
- 类型检查：`npm run typecheck` → **exit 0**（`.runtime/page-polish-typecheck.log`）。
- 全量前端：`npm test -- --run` → **51 files / 360 tests passed**，0 failed（20:44 最终复跑，exit 0；含同轮并行 V24/公开认证与角色页面测试；`.runtime/page-polish-vitest.log`）。本任务开始时基线为 48 文件 325 项。
- 前端构建：`npm run build` → **exit 0**，Vite 12.29 s（20:44 最终复跑；`.runtime/page-polish-build.log`）。
- 后端：本任务未改后端/迁移；20:25 实跑全量 **25 类 / 216 项通过**（`.runtime/page-polish-backend-full.log`）。随后并行会话新增 V24 公开认证/多角色后端改动不在本任务范围，最终后端数字以并行会话收口为准。
- 390px 检查（mock 说明）：Vite preview（4173）+ Playwright headless Edge 以路由 mock 代替后端（非真实后端 E2E），检查 `/student/ext/nutrition`、`/student/growth/meals`、`/student/ext/report`、`/teacher`、`/teacher/batches/1?tab=entry&studentId=4`、`/teacher/ext/prescriptions`、`/admin/items`、`/admin/ext/model-console` 共 8 页：**页面横向溢出均为 0、pageerror 0**；职责说明/待办聚合/演示精度与权重 0.40/无法测试与去免测审核/风险筛选/HIGH 禁审批/权重说明/职责区分均出现（`.runtime/page-polish-390-results.json` 与 8 张 390 截图）。
- 打印检查：`StudentExtReport` 在 `emulateMedia({media:'print'})` 下侧栏 `.sidebar`、顶栏 `.topbar` 均为 `display:none`，5 个 `.no-print` 全部隐藏，打印页脚 `display:flex` 且含三层结构、“AI生成”、模型名 `glm-5.3-flash`、Prompt 版本 `ext-v2.0`、生成时间与校验摘要/SHA-256；生成 A4 PDF 成功（`.runtime/page-polish-print-results.json`、`.runtime/page-polish-ext-report-print.pdf`）。
- 未验证/边界：浏览器检查为路由 mock 与本地 preview，非真实后端登录/全链路；未运行完整 `aud_flow`/全站 E2E、真实高德/模型、性能基准、物理打印/真实读屏/跨浏览器；未执行 git commit/push；工作区保留并行 V24/公开认证/多角色等未提交改动，非最终冻结。

### 2026-12-29 20:50 登录首页与公开认证能力开放（V24，Asia/Shanghai；未提交）

按用户确认实现“登录首页 + 注册/忘记密码页 + 公开自助注册/短信邮箱找回/普通用户与院系教务角色及入口”；与并行页面优化改动共同保留，未执行 git commit/push。

**后端**

- 迁移 `V24__public_auth_and_roles.sql`：`users` 增加 `email`/`phone` 与唯一索引，重建五角色 CHECK（`STUDENT/TEACHER/ACADEMIC_AFFAIRS/GENERAL_USER/ADMIN`），新建 `auth_verification_codes`（验证码 BCrypt 哈希、TTL、尝试次数、used_at、级联删除）。
- `AuthController` 新增 4 个匿名端点：`GET /api/v1/auth/public-config`、`POST /api/v1/auth/register`、`POST /api/v1/auth/password-reset/request`、`POST /api/v1/auth/password-reset/confirm`；写请求保留 CSRF；`SecurityConfig` 放行。
- `PublicAuthService`：公开注册非管理员白名单（学生必填性别/年级；邮箱/手机至少一项且各自唯一；不自动登录）；找回 6 位验证码（默认 10 分钟有效、60 秒重发冷却、最多 5 次尝试）；防枚举统一响应；重置成功更新 BCrypt 密码、递增 `credential_version`、清 `must_change_password`、写 `PASSWORD_RESET_SELF` 审计。修复 `confirmPasswordReset` 初版 `@Transactional` 导致验证码错误尝试次数被回滚的问题：移除该方法 `@Transactional`，保留错误计次落库并由测试断言 `attempts=1`。
- `VerificationCodeDeliveryService`：SMTP（`spring-boot-starter-mail`，`MAIL_*`）、可配置短信 HTTP 网关（POST JSON `{phone, code, ttlMinutes, scene:"PASSWORD_RESET"}`，可选 Bearer）、演示日志三态（仅开发日志、不返回客户端）；`application.yml` 新增 `spring.mail` 与 `app.auth.*`，`.env.example` 补变量示例。
- 角色扩展：`CreateUserRequest`/`UserAdminService` 允许管理员创建五类角色；`DashboardService` 对 `GENERAL_USER`/`ACADEMIC_AFFAIRS` 返回空概览；`UserMapper` 增加邮箱/手机号唯一性与登录名/邮箱/手机号查询。核查 `ClassService.listAccessible`（新角色返回空列表）、`ClassService.members`/`ReportService.getReport`（非授权角色 403），未发现新角色可通过接口读取班级、成员或体测报告。
- 新增测试：`PublicAuthIntegrationTest`（3 项：注册/校验与重复、自助找回/重置/旧会话失效、渠道不可用等）、`VerificationCodeDeliveryServiceTest`（4 项：邮件/短信网关/日志/失败）。

**前端**

- 路由与权限：新增 `/general`（`general-home`，普通用户）与 `/academic-affairs`（`academic-affairs-home`，院系教务）；`/register` 路由名改为 `register`；`roleAccess.ts`、`router/index.ts`、`AppLayout.vue`、`ROLE_LABELS`、`AccountCenter.vue`、`AdminUsers.vue`（角色筛选/新建/徽章样式）适配五类角色；新角色仅单菜单首页、个人中心与通知。
- `AccountOpenView.vue`：由静态说明改为真实注册表单（角色、学生性别/年级、邮箱/手机至少一项、密码确认；规则来自 `public-config`；提交成功跳 `/login?registered=1&login=...`）；`ForgotPasswordView.vue`：改为邮箱/短信两步验证码找回（渠道可用性/自动切换、重发冷却倒计时、确认重置后跳 `/login?reset=1`），保留按 `?role=` 的线下指引；`LoginView.vue` 增加注册/重置成功提示与 `?login=` 预填、立即注册入口；新增 `general/GeneralHome.vue`、`academic/AcademicAffairsHome.vue`。
- `api/auth.ts`/`api/types.ts` 新增公开认证接口与类型；`LoginView.test.ts`、`PublicAuthPages.test.ts`（重写 6 项）、`auth.test.ts`、`router.test.ts`、`postLoginTarget.test.ts` 更新并通过；`AccountCenter.test.ts`（27 项）此前通过并在全量中回归。

**验证（20:45 最终实跑，与并行页面优化合并工作区）**

- 后端 `mvn -q test`（Java 17，`TEST_DB_URL` 指向 127.0.0.1:3307 `health_check_test`）：Flyway 迁移至 V24（24 migrations）；**29 个测试类 / 225 项**，0 失败/错误/跳过，退出码 0（含性能基准 `AnalyticsPerformanceBenchmark` 125.8 s）。
- 前端：`npm run typecheck` 退出 0；`npm test -- --run` **51 文件 / 360 项**通过；`npm run build` 成功（Vite 19.12 s），退出码 0。
- 真实浏览器冒烟（启动前后端后 Edge 无头）：`/register` 学生注册→跳 `/login?registered=1&login=...` 并预填账号→登录进入 `/student`；`/forgot-password` 提交邮箱→进入验证码步骤→从后端演示日志取 6 位验证码→重置成功跳 `/login?reset=1`→新密码登录进入 `/student`；注册/找回页面无硬性控制台错误（登录页未登录探测 401 除外）。验收测试账号与密码不写入仓库。
- 未执行/边界：未联调真实 SMTP 与真实短信网关（仅 mock 单测与演示日志）；未跑完整全站浏览器 E2E、真实模型/高德；无注册/登录图形验证码、IP 限流、登录失败锁定、账号审核/激活、密码过期、MFA；管理员新建账号未采集邮箱/手机号，仍走管理员重置或线下核验；APP-01 的独立 `app_users` 与 uni-app 小程序未实现；未提交/未推送。

### 2026-12-29 21:15 权重占比展示统一为百分比（未提交）

按网络检索确认的《国家学生体质健康标准（2014 年修订）》大学组权重与同类体测系统做法，在不改数据库、评分规则数据和后端计算的前提下，统一补充“权重占比”展示：

- `frontend/src/utils/format.ts` 新增 `formatWeightPercent(value)`：规则小数转百分比（`0.4`→`40%`、`0.1667`→`16.67%`、空值→`—`）。
- `ScoreBreakdown.vue`：表头“权重占比”，每行显示 `40%` 并在下方保留 `× 0.40`；汇总说明改为“贡献分 = 得分 × 权重占比（如 40% 即 0.40）”。
- `StudentHome.vue`：图表 tooltip/数据表/无障碍描述改为“权重占比 40%”。
- `TeacherBatch.vue`：“本批次评分项目”改为 `权重占比 40%`，加载/失败提示同步为“权重占比”。
- `AdminRuleEdit.vue`：权重输入列保留 0–1 小数录入（提示“输入 0.20 即 20%”），每行实时显示换算百分比，分组权重速览显示“合计占比 100%（1.0000）”，示例补充百分比算式。
- `AdminItems.vue` 项目字典继续不增加权重字段/权重列，仅保留“权重随评分规则集与分组配置”的只读说明与评分规则跳转；内置 `GB_2014` 权重经核对与国标一致（15/15/20/10/10/10/20）。
- 验证：相关定向测试 4 文件 22 项通过；前端全量 **51 文件 / 361 项**通过；`npm run typecheck`、`npm run build`（Vite 16.52 s）退出 0；无后端改动。

### 2026-12-29 21:33 CSV 导入说明改为统一页面说明帮助入口（未提交）

- `frontend/src/views/teacher/TeacherBatch.vue`：将“上传 CSV 预检与确认导入”标题下说明段落改为统一 `PageHelpTip`（标签“导入说明”），与“下载空白模板”并排放在标题右侧；补充 `.section-head__side` 样式。文案保持：“先预检再确认：预检列出每个错误所在行号；确认导入具备幂等性，同一预检编号重复提交只产生一组明细。”
- `frontend/src/views/__tests__/TeacherBatchAppeals.test.ts`：新增导入说明帮助入口及完整文案断言（11 项通过）。
- 验证：typecheck 通过；Edge 实测 1440/390 帮助入口可见、悬停显示完整说明，页面/body 横向溢出 0、无 JS 异常；前端全量 51 文件 / 361 项通过（`--maxWorkers=2`，默认并发下 `NotificationCenter.test.ts` 结束时出现 2 条既有 `requestAnimationFrame` 未处理拒绝；断言全通过，限并发复跑干净）；Vite build 成功（2449 modules）。
- 证据：`docs/evidence/ui-audit/csv-help-tip-20261229/`（4 张截图 + README）；未改后端、接口、路由、权限。

### 2026-12-29 21:35～21:45 页面功能真实浏览器复核与筛选显示修复（未提交）

对上一轮“页面功能完善与项目字典权重建议”的 9 个页面做真实登录浏览器复核（本地 `http://127.0.0.1:5173` Vite dev + `http://127.0.0.1:18080` 后端，二者由并行会话于 20:59 启动；后端 jar 构建于 20:59，早于并行 V25/V26 后端改动）。使用 Edge headless、真实演示账号 `student_a`/`teacher1`/`admin` 登录，仅执行读取与页面内筛选/跳转，不新增业务数据。

- **真实浏览器结果**：8 条路由 × 1440×900 与 390×844 共 16 次页面加载，页面横向溢出均为 **0**，pageerror/console error 均为 0；截图 390/1440 版见 `.runtime/page-live-*-{390,1440}.png`，原始结果 `.runtime/page-live-results.log`。
  - 学生端：`/student/ext/nutrition` 与 `/student/growth/meals` 的职责说明出现，点击互跳按钮实际跳到 `/student/growth/meals`、`/student/ext/nutrition`；`/student/ext/report` 真实报告（testId=2、总分 86、尚无 AI 输出）打印媒体下 `.sidebar`/`.topbar` 为 `none`、`.no-print` 可见数 0、`.print-footer` 为 `flex`，第三层展示“0 份 · 尚无 AI 参考建议”并给出“尚无 AI 输出”校验说明；生成真实报告 A4 PDF（`.runtime/page-live-ext-report-print.pdf`）。AI 生成分支仍由前一轮 mock 浏览器与 Vitest 覆盖。
  - 教师端：`/teacher` 待办聚合 4 项齐全（真实数据：待审免测 1、待审申诉 0、待复核处方 0、待复核周报 0），点击“待复核处方”实际跳转 `/teacher/ext/prescriptions`；`/teacher/batches/1?tab=entry&studentId=7` 实际显示“演示规则（两位小数）”精度横幅、输入框 placeholder `演示规则（两位小数）：结果须大于零，最多两位小数`、“权重占比 40%”（batch 1 / DEMO 规则 0.40，另 jump 60%）、“因故/无法测试/去免测审核”及“严禁 0 分替代缺项”；CSV 导入页签真实显示“导入说明”帮助入口、精度模式与“下载空白模板”，390/1440 溢出 0。
  - 处方复核：真实库共 8 条（LOW 2 条 DRAFT、MEDIUM 5 条 DRAFT、HIGH 1 条 REFERRAL_ONLY，无 PENDING_REVIEW）；选择“全部状态”+“高风险”后列表 1 条（全部风险 8 条），详情显示“高风险仅展示转诊建议，禁止审批通过”与真实转诊建议文本，且无“提交复核结果”按钮；LOW/MEDIUM 的通过/驳回/修订流程仅由 Vitest mock 数据覆盖（真实库当前无待复核记录）。
  - 管理端：`/admin/items` 只读权重说明出现，点击“前往评分规则”实际跳 `/admin/rules`；`/admin/ext/model-console` 职责区分出现，“前往成长模型路由”切到“模型路由”页签且 `#growth-model-route` 可见，再点“前往扩展模型渠道”切回“模型渠道”页签。
- **验证发现并修复**：`TeacherExtPrescriptions.vue` 状态下拉“全部状态”选项值为 `''`，选中后 Element Plus 显示默认占位“请选择”而非“全部状态”。已为状态下拉补 `placeholder="全部状态"`，并在 `TeacherExtPrescriptions.test.ts` 增加占位断言；真实浏览器复测显示“复核状态 全部状态 / 风险等级 全部风险 / 当前列表 8 条”，390px 溢出 0。
- **命令结果（21:40～21:44 最终实跑）**：`npm run typecheck` 退出 0；`vitest run TeacherExtPrescriptions.test.ts` 7/7；前端全量 `npm test -- --run` **51 文件 / 361 项通过**；`npm run build` 退出 0（Vite 27.55 s，较慢因并行 Maven/类型检查占用 CPU）。对应日志 `.runtime/page-live-{typecheck,vitest,build}.log`、`.runtime/page-live-targeted-prescriptions.log`、`.runtime/page-live-presc-filter-390.png`。
- **未验证/边界**：真实库无待复核（PENDING_REVIEW）处方，复核通过/驳回/修订的按钮与提交仅在 Vitest mock 覆盖；未验证 AI 生成分支的真实报告打印（真实报告尚无 AI 输出）；未运行完整 `aud_flow`/全站 E2E、真实高德/模型、性能基准、物理打印/读屏/跨浏览器；后端 18080 为 20:59 jar，不包含并行 V25/V26（国标精度对齐、桌面助手/天气等）最新后端改动，后端全量测试由并行会话继续验证；未执行 git commit/push。

### 2026-12-29 21:50 项目字典国标精度修正与全站页面巡检（未提交）

- 依据《国家学生体质健康标准（2014年修订）》测试方法核对 13 个新增项目字典数据：
  - `jump`（立定跳远）官方要求以厘米为单位保留 1 位小数、测试 3 次取最好成绩；原 V9 设为 `INTEGER/0` 并在正式国标下舍去小数，已新增 `V25__align_national_item_precision.sql` 修正为 `DECIMAL/1` 并同步描述。
  - `shuttle_run_50x8`（50 米×8 往返跑）官方要求以秒为单位保留 1 位小数、小数点后第 2 位非“0”进“1”；原 V9 设为 `INTEGER/0`，已由 V25 修正为 `DECIMAL/1` 并同步描述。
  - `run800`/`run1000` 保留现行正式评分表的整数秒分档口径，避免改动 V11 已落库规则边界与既有成绩；`vital_capacity`/`pullup`/`situp`/`jump_rope_1min` 等次数/毫升整数口径核对无冲突；`sit_reach` 允许 0 与负值、`run50` 第二位非零进位均与标准一致。
- 精度处理同步：`MeasurementPrecision.java` 与 `frontend/src/views/teacher/measurement.ts` 将 `shuttle_run_50x8` 纳入“第二位非零进位”规则（与 `run50` 一致）；`jump` 按 `DECIMAL/1` 四舍五入；整数次数项目仍舍去小数取整。
- 页面巡检（Playwright + 本机 Edge）：对公开页、管理员、教师、学生、普通用户（临时注册）、院系教务（临时注册）共 121 次路由访问（1440/390 双视口）巡检，页面横向溢出、控制台错误、接口错误、异常文本均为 0；41 个业务页面 138 次安全交互（页签切换、刷新/筛选、分页、查看类弹层等）无异常。重点复核侧栏折叠/展开与分组折叠、全局搜索、主题切换、公告弹层、账户菜单、学生首页“查看单项拆解/阅读解读报告”滚动跳转、教师批次权重占比、规则页权重百分比换算均正常。巡检用临时普通用户/院系教务账号及其审计记录已清理。
- 验证：前端 `npm test -- --run` 51 文件 / 361 项通过，`npm run typecheck` 退出 0；后端 `MeasurementPrecisionTest`、`NationalStandardIntegrationTest` 通过（`V25` 迁移在 `health_check_test` 应用）。权重占比百分比展示（21:15）一并提交。

### 2026-12-29 晚间 桌面 AI 小助手「小康」实现与验证（未提交）

按 `docs/桌面AI小助手_小康_需求分析与实现提示词.md` 在独立目录 `desktop/` 新建 Tauri 2 + Vue 3 + TypeScript 桌面端，并在后端 `com.healthcheck.ext` 增加 3 个只读/代理接口；未修改 `frontend/`、未修改任何 Flyway 迁移、未在桌面端或仓库中写入任何 DeepSeek/智谱/高德 Key，未执行 git commit/push。

**后端（新增，复用既有鉴权/CSRF/ExtLlmRouterService）**
- `ExtAssistantController`：`GET /api/v1/ext/assistant/weather?adcode=`（任意登录用户；代理高德 v3 实况，30 分钟进程内缓存，无 Key 返回演示降级态，上游失败返回降级且不缓存失败，不泄露 Key）；`GET /api/v1/ext/assistant/daily-summary`（仅 STUDENT；聚合今日待执行课次、本周完成率、最新 APPROVED 周报摘要、未读通知数、近 3 天训练负荷与饮食摘要，按 `TRAINING`/`NUTRITION` 授权裁剪）；`POST /api/v1/ext/assistant/mood-hint`（仅 STUDENT；结构化调用模型输出 1–2 句状态相关性提示，非法输出/超时/异常自动回退规则模板，固定返回“AI生成 · 状态相关性参考，不构成医疗或心理诊断”及不适暂停/心理支持引导）。
- 新增 `AmapWeatherService`、`ExtAssistantService`、`ExtAssistantMapper`；`AppProperties.Amap` 增加 `weatherBaseUrl`、`defaultAdcode`，同步 `application.yml` 与 `.env.example` 的 `AMAP_WEATHER_BASE_URL`、`AMAP_DEFAULT_ADCODE`。
- 新增 `ExtAssistantIntegrationTest`（5 项）：本地 Mock HTTP 覆盖天气缓存/参数校验/无 Key/上游失败、摘要聚合与角色边界、规则回退/CSRF/心情校验、模型成功（含脱敏载荷校验）/非法输出回退/503 回退、撤回授权后裁剪；全量运行中该测试类 5/5 通过。

**桌面端 `desktop/`**
- 完成 Vue 3 + TS 源码与样式：`package.json`、`tsconfig.json`、`vite.config.ts`、`index.html`、`.env.example`、`README.md`、`.gitignore`；`src/types.ts`、`src/api/client.ts`（Tauri IPC 代理 / 浏览器预览 fetch+CSRF 回退）、`src/utils/{settings,advice}.ts`、`src/composables/{useDesktopWindow,useReminders}.ts`、`src/components/{FloatingBall,WeatherCard,DailySummaryCard,MoodHintCard,LoginPanel,SettingsSheet}.vue`、`src/App.vue`、`src/main.ts`、`src/styles/global.css`。
- 完成 Tauri 2 Rust 与配置：`src-tauri/Cargo.toml`、`build.rs`、`tauri.conf.json`（无边框透明窗口，初始 88×88 悬浮球）、`capabilities/default.json`、`src/main.rs`、`src/lib.rs`、`icons/{32x32.png,128x128.png,icon.png,icon.ico}`。Rust 侧实现内存 CookieJar + CSRF 的 `desktop_login`/`desktop_me`/`desktop_logout`/`desktop_request`（限定 `/api/v1/`）、`desktop_notify`，以及托盘菜单（显示/隐藏、今日卡片、切换免打扰、退出）与左键切换显示、托盘事件 `xiaokang://tray-today`/`xiaokang://tray-dnd-toggle`；会话不落盘。
- 功能覆盖：悬浮球拖拽/位置记忆/置顶/展开折叠；早/晚定时提醒（20 秒轮询、90 分钟补发窗口、系统通知、“今日不再提醒”、免打扰）；天气与运动建议；今日概览；状态参考卡片（显著免责声明与安全引导）；快捷跳转 Web 端（今日计划、食堂选餐、我的周报、附近运动场所、通知中心、授权管理）；浏览器预览无 Tauri 时自动展开面板。

**验证（实跑）**
- 桌面端 `npm install --no-audit --no-fund`：exit 0（54 packages）。
- 桌面端 `npm run typecheck`：首次报 3 处 TS6133/TS2591（`App.vue` 未使用 `patchSettings`、`useReminders.ts` 未使用 `today` 参数、`vite.config.ts` 直接使用 `process`）；已修正为复用 `patchSettings`、移除冗余参数、改用 `loadEnv`，复跑 exit 0。
- 桌面端 `npm run build`：exit 0（vue-tsc + vite build，39 modules，`dist/index.html` 与 `dist/assets/*` 生成，仅有动态/静态混合导入提示不影响构建）。
- 后端全量 `.\backend\mvnw.cmd -f .\backend\pom.xml -B test`（日志 `backend/target/full-test.log`）：**241 项，236 通过，3 失败，0 错误，0 跳过**，exit 1。`ExtAssistantIntegrationTest` 5/5 通过；其余新增/既有测试类均通过。3 项失败均位于 `com.healthcheck.app.AppIntegrationTest`：`a5_idempotencyConflictValidationAndOwnership`（打卡更新返回 500 INTERNAL_ERROR）、`a6_discomfortPausesPlan`（日志数期望 3 实际 2）、`a8_adminResetAndForcedPasswordChange`（credential_version 期望 3 实际 2）。工作区同时存在并行会话未提交的 growth 打卡/凭据版本/APP Token 相关改动（`GrowthLogService.java`、`SessionLogMapper.java`、`LogDtos.java`、`UserAdminService.java`、`UserMapper.java`、`com.healthcheck.app` 包、V25/V26 迁移等），本任务未修改这些文件，也未修改这三项测试；失败详情见 `backend/target/surefire-reports/com.healthcheck.app.AppIntegrationTest.txt`。

**未验证项**
- 本机 `where.exe cargo`/`where.exe rustc` 均未找到（无 Rust 工具链），因此 `cargo check`、`npm run tauri dev`、`npm run tauri build` 未执行，Rust 代码与 Tauri 配置仅经人工核对，未经编译验证。
- 系统托盘、透明无边框悬浮球、拖拽/位置记忆、系统通知、窗口置顶及外链打开依赖 Tauri 运行时，尚未在真实桌面环境人工操作验证；未联调真实高德 Key 与真实大模型（仅集成测试 Mock 与浏览器预览构建验证）。
- 未执行前端 `frontend/` 全量测试与构建（本任务未改前端文件），未执行 git commit/push。

### 2026-12-29 21:58～22:02 FR-08 学期筛选占位修复与 live E2E 复跑（未提交）

延续 12-28 的 FR-08 live E2E 观察项：`/admin/overview` 的学期筛选 `v-model` 初值为 `''`，Element Plus 将其视为空值，初始与恢复“全部学期”时选择框显示默认占位“请选择”而非“全部学期”。本轮只做一处展示修复与证据复跑，不改接口、权限、数据库或其它页面。

**改动**
- `frontend/src/views/admin/AdminOpsOverview.vue`：学期 `el-select` 增加 `placeholder="全部学期"`（`<el-option label="全部学期" value="" />` 与查询/过滤逻辑不变）。
- `frontend/src/views/__tests__/AdminOpsOverview.test.ts`：工作量测试新增 `termSelect.props('placeholder') === '全部学期'` 断言；定向 `vitest run src/views/__tests__/AdminOpsOverview.test.ts --maxWorkers=2` → **1 文件 / 10 项通过，退出码 0**。
- 复跑 `tests/e2e/admin_teacher_workload_flow.mjs`（真实 5173/18080，无 `page.route`）：**21:59:42–21:59:52，9.9 s，56 项检查：50 通过 / 0 失败 / 6 未覆盖，退出码 0**；`result.json` 中初始/恢复全部学期的 `selectedTermLabel` 现为 **“全部学期”**，原观察项消除。6 项未覆盖仍为真实数据不具备的停用教师、管理员创建/未指定负责教师批次、应测 0 的“—”、批次/教师/学期空态。
- 证据刷新：`docs/evidence/fr08-live-20261228/`（`README.md`、`result.json`、`run.log`、4 张截图）；运行前 HEAD `6e06280`、工作区 125 项未提交（含并行会话的 V26/APP、桌面端、处方联动、help-tip 改造），18080 为 21:52:58 构建的 jar。

**边界**：复跑期间并行会话仍在编辑 `frontend/`、`backend/` 与 `mobile/`；18080 jar 早于 21:55 的后端源改动，因此本轮只证明 FR-08 页面/接口在当前运行态通过且占位已修复，不是最终冻结基线；未跑后端全量、前端全量/构建、EXAM-03 生命周期复跑，未提交/推送。

### 2026-12-29 22:05～22:09 V24 新角色权限边界回归测试补齐（未提交）

核对 V24 上线记录（progress/test-record 20:50）时发现：记录声称已覆盖“普通用户/院系教务仅可访问自身、个人中心与通知；仪表盘空指标；报告/成员接口 403、`/classes` 为空；公开自注册 TEACHER 无班级数据”，但仓库既有测试（`PublicAuthIntegrationTest` 3 项）只覆盖注册与找回密码，未包含这些角色边界断言；`.runtime` 与 `docs/evidence` 中也未找到对应脚本/证据。

- 新增 `backend/src/test/java/com/healthcheck/NewRoleAuthorizationIntegrationTest.java`（2 项，真实 MySQL 测试库 + MockMvc）：
  1) `GENERAL_USER`、`ACADEMIC_AFFAIRS` 临时账号登录后：`/me` 角色正确；`/dashboard` 的 `metrics` 为空对象；`/classes` 为空数组；`/notifications` 与 `/notifications/unread-count` 可用且为空；`/admin/users`、`/admin/audit`、`/analytics/admin/overview`、`/analytics/teacher/batches/1`、`/batches` 均 403；测试库既有班级的 `/classes/{id}/members` 与既有报告（若存在）`/reports/{id}` 均 403；个人中心 `PATCH /me/profile` 仍可改本人显示名。
  2) 通过公开注册接口创建 `TEACHER` 账号并登录：`/classes`、`/batches` 均为空；`/classes/{id}/members`、`/analytics/teacher/batches/1`、`/admin/users`、`/admin/audit` 均 403，验证公开自注册教师默认没有任何班级数据。
- 验证：定向 `.\mvnw.cmd -B "-Dtest=NewRoleAuthorizationIntegrationTest" "-DargLine=-Djdk.attach.allowAttachSelf=true" test` → **2/2 通过**，BUILD SUCCESS，墙钟约 24 s（Maven 20.8 s；日志 `.runtime/new-role-auth-test.log`）；测试库 `health_check_test`（V27）清理后 users 仍为 6，无临时账号/审计/通知/刷新令牌残留。
- 并行会话于 22:07:37–22:09:13 重跑后端全量（`.runtime/lead-continue-backend-full-2.log`）：**32 个测试类 / 246 项通过**，0 失败/错误/跳过，BUILD SUCCESS，含本新增 2 项；此前 22:04:50–22:07:08 的全量（244 项）因并行测试共用 `health_check_test` 导致 Flyway 版本插入冲突 1 项 ERROR（`AppGrowthDisabledTest.migrate`），非产品/用例缺陷，重跑即通过。
- 边界：本轮只新增测试，不改业务代码/迁移/既有测试；未提交/推送。运行中 18080 仍为 21:52:58 构建的 jar（早于 21:55 的 `SecurityConfig`/APP 链改动），不将实时探测结果当作最终冻结。详见 `.runtime/audit/auth-security-review-20261229.md`。

### 2026-12-29 晚间 Web 端嵌入小析助手并统一改名为“小析”（未提交）

按用户确认“原有页面嵌入助手，名字改为小析”，在既有 Web 前端 `frontend/` 内嵌助手入口，并将桌面端用户可见名称统一改为“小析”；未改后端接口、未改 Flyway 迁移、未执行 git commit/push。

**Web 端新增/修改**
- 新增 `frontend/src/api/assistant.ts`：复用现有 Axios `http` 实例调用 `GET /ext/assistant/weather`、`GET /ext/assistant/daily-summary`、`POST /ext/assistant/mood-hint`，沿用会话 Cookie 与 CSRF 拦截器；类型定义覆盖天气、每日摘要、周报摘要、训练/饮食 3 天汇总、状态参考。
- 新增 `frontend/src/utils/assistant.ts`：运动建议合成、周完成率百分比换算、模型/规则来源文案、时间格式化。
- 新增 `frontend/src/components/XiaoXiAssistant.vue`：学生端右下角悬浮入口“小析”（圆标“析”+名称），点击展开侧边面板；不含 emoji，使用既有主题令牌适配浅色/深色。面板包含：
  - 天气与运动建议：调用后端高德天气代理，无 Key/上游失败展示降级说明，缓存命中提示。
  - 今日概览：今日待执行课次、本周完成率进度条（部分完成单列）、近 3 天训练负荷与饮食参考、身体不适提醒、置顶周报摘要、未读通知数、后端授权/安全提示。
  - 状态参考：可选心情标签（轻松/一般/疲惫/焦虑）生成 1–2 句提示，显著展示“AI生成 · 状态相关性参考，不构成医疗或心理诊断”与安全引导，标注模型/规则来源。
  - 快捷入口：今日计划、饮食参考、我的周报、附近运动场所、通知中心、授权设置；跳转后收起面板；支持刷新、重试、Esc 关闭。
- 修改 `frontend/src/layouts/AppLayout.vue`：仅在已登录、角色为 `STUDENT` 且非强制首次改密时渲染 `<XiaoXiAssistant />`；登录/注册/找回页与教师、管理员端不显示（每日摘要与状态参考接口后端仅允许学生）。
- 新增 `frontend/src/components/__tests__/XiaoXiAssistant.test.ts`（4 项）：默认入口与面板加载、天气降级与概览失败重试、心情标签生成与免责声明/来源展示、快捷入口跳转与 Esc 收起。

**名称统一“小析”**
- 桌面端 `desktop/src`、`src-tauri/src/lib.rs`、`tauri.conf.json`（productName/窗口标题/简介）、`Cargo.toml` 描述、`README.md`、`index.html`、`package.json` 描述中所有用户可见“小康”已替换为“小析”。
- 为兼容既有本地存储与托盘通信，`xiaokang.*` localStorage 键、`xiaokang://` 托盘事件、包名 `xiaokang-desktop` / `xiaokang_desktop_lib`、identifier `com.healthcheck.xiaokang` 保持原内部标识未改。

**验证（实跑）**
- 定向测试 `npm test -- XiaoXiAssistant`：**1 文件 / 4 项通过**；`npm test -- AppLayout XiaoXiAssistant`：**4 文件 / 27 项通过**（含既有布局通知/账户菜单/侧栏分组 23 项回归）。
- 前端 `npm run typecheck`：**exit 0**（首次运行遇到并行会话正在调整 `prescriptionPlan.ts/prescriptionPlanLink.ts` 导致的瞬时 TS6053，稍后复跑通过，本任务未改该文件）。
- 前端 `npm run build`：**exit 0**（Vite 构建通过）。
- 桌面端 `npm run typecheck`：**exit 0**。
- 开发服务检查：`GET http://127.0.0.1:5173/src/components/XiaoXiAssistant.vue` 200、`AppLayout.vue` 已包含 `XiaoXiAssistant`、`http://127.0.0.1:5173/api/v1/auth/csrf` 200；后端 18080 已运行新版接口。
- 前端全量 `npm test -- --maxWorkers=2`：**55 文件，53 通过 / 2 失败；386 项，379 通过 / 7 失败，1 uncaught exception**。失败为 `StudentExtTraining.test.ts` 中 `buildPlanQueryFromDraft is not a function` 等并行会话 `prescriptionPlanLink` 调整中的问题，与本任务新增 `XiaoXiAssistant`/`assistant.ts`/`assistant.ts` 及 `AppLayout` 注入无关；本任务未修改这些文件。
- 未做真实浏览器点击截图（本机仓库未安装 Playwright 核心包）；未执行桌面端 Rust/Tauri 构建（本机无 Rust 工具链）；未执行 git commit/push。

### 2026-12-29 22:15～22:17 APP-01 一期移动端（mobile/）H5 真实后端端到端验收（lead 收尾，未提交）

在 `mobile/` uni-app 一期工程与后端 `/api/v1/app/**`（V26）已实现的基础上，lead 完成完整权限环境的最终构建与真实后端浏览器冒烟；未改业务代码/迁移/旧迁移，未提交/推送。

**构建与类型检查（lead 实跑，退出码均为 0）**
- `pnpm --dir mobile run typecheck` → 0（`.runtime/lead-mobile-typecheck.log`）。
- `pnpm --dir mobile run build:h5`（默认配置）→ 0，`DONE Build complete.`（`.runtime/lead-mobile-build-h5.log`）。
- `pnpm --dir mobile run build:mp-weixin` → 0，`DONE Build complete.`（`.runtime/lead-mobile-build-mp.log`）。
- `VITE_API_BASE_URL=http://127.0.0.1:18080 pnpm --dir mobile run build:h5` → 0（`.runtime/lead-mobile-build-h5-realbackend.log`）；验证后以默认配置重新构建（退出码 0，`.runtime/lead-mobile-build-h5-default.log`）。

**真实后端 H5 端到端（Edge headless 390×844，另查 1440×900 登录页；真实后端 18080 / 开发库 `health_check` / 虚构账号 `student_a`）**
- 全流程通过：登录 → 首页（学生甲、综合提升已启用、训练授权已开启、四个入口）→ 计划/日历（执行中、今天 1 节待打卡、去打卡）→ 打卡（已完成 / 20 分钟 / RPE 5 → “本次打卡已记录” + 系统反馈 + 参考负荷 + 安全提示）→ 打卡记录（新记录）→ 我的（账号信息、修改密码、隐私说明）→ 退出登录（确认弹窗 → 返回登录页）；各步 390px 横向溢出 0，1440 登录页溢出 0。
- 真实接口：`POST /app/auth/student/login` 200、`GET /app/me` 200、`GET /app/student/growth/status` 200、`GET /app/student/growth/plans/current` 200、`GET /app/student/growth/plans/calendar` 200、`POST /app/student/growth/sessions/1/log` 200、`GET /app/student/growth/logs?limit=50` 200、`POST /app/auth/logout` 204；无失败请求/pageerror，控制台仅 1 条 favicon 404。
- 清理：删除本次 1 条打卡记录、3 条 APP 审计（登录/提交/退出）与 4 条测试设备刷新令牌；`growth_plans`/`plan_sessions` 未变化，`notifications` 无新增；开发库恢复测试前状态。
- 证据：`docs/evidence/app-01-mobile-20261229/`（README、`lead-mobile-e2e.cjs`、`results.json`、9 张截图）；`mobile/README.md` §10 已同步实测结果与未验证项。
- 独立补充复验（22:18～22:20）：`AppIntegrationTest` 10/10、`AppGrowthDisabledTest` 1/1 通过（`.runtime/app01-targeted.log`）；`pnpm --dir mobile install --frozen-lockfile`、`typecheck`、`build:h5`、`build:mp-weixin` 均退出码 0（`.runtime/app01-mobile-*-20261229-222017.log`）。

**边界**：未做微信开发者工具/真机/HTTPS 合法域名验证；强制改密、未授权/撤回、`GROWTH_DISABLED`、401 并发刷新、409 冲突、422 字段、弱网等分支仅由集成测试与 mock 契约自检覆盖，未在真实后端浏览器逐一触发；未跑完整后端/前端全量（由并行/其他记录覆盖）；APP-01 二期普通用户开放与 `app_users` 仍未实现。

### 2026-12-29 21:42～22:15 全站页面/卡片标题说明统一为 PageHelpTip（未提交）

按“检查所有页面，有相关的问题都处理掉”要求，在上一轮 CSV 导入说明改造基础上，检查并处理其余页面同类问题：标题/卡片头下直接暴露的静态说明段落统一收进 `PageHelpTip` 帮助入口；版本数、申请数、批次数、当前主题、当前规则/分组等动态数据，以及状态告警、表单提示、独立信息提示卡和公开认证页保持可见。

**改动**
- `frontend/src/styles/main.css`：新增 `.section-head__side`、`.panel__head__side`、`.block-head__side`、`.block__head__side` 统一横排/换行；`.section-head` 增加 `flex-wrap: wrap`；`AdminExtModelConsole`、`StudentExtNutrition`、`StudentGrowthMeals` 等局部标题补齐换行。
- 本轮修改 21 个视图：
  - 管理端：`AdminAnalytics`、`AdminHome`、`AdminOpsOverview`、`AdminRuleEdit`、`AdminClasses`、`AdminExtFeatureFlags`、`AdminExtModelConsole`；
  - 学生端：`StudentHome`、`StudentHistory`、`StudentGrowthMeals`、`StudentGrowthPlan`、`StudentGrowthProfile`、`StudentGrowthReviews`、`StudentGrowthOverview`、`StudentExtNutrition`；
  - 教师端：`TeacherBatch`、`TeacherBatchAnalytics`、`TeacherTest`、`TeacherHome`、`TeacherGrowthClass`；
  - 个人中心：`AccountCenter`（12 个卡片说明）。
  原有 `PageHelpTip` 的 `StudentExtReport`、`StudentExtTraining` 未改动。
- `TeacherBatchAppeals.test.ts` 保留并扩展“评分项目说明/录入说明/导入说明”帮助入口断言；`AccountCenter.test.ts` 修正“通知偏好”按钮与帮助入口文案重叠时的精确按钮选择。
- 证据：`docs/evidence/ui-audit/page-help-unify-20261229/`（`README.md`、`audit-results.json`、`extra-pages-results.json`、36 张代表性截图）。

**验证**
- 浏览器巡检（Edge headless，5173；1440×900 / 768×1024 / 390×844）：`admin`、`teacher1`、`student_a` 三角色共 171 次路由/查询加载 + 60 次页签状态 = 231 次视图加载；页面横向溢出 0、帮助按钮无合法 `aria-label` 0、按钮/右侧分组超出视口 0、分组内重叠 0、pageerror 0、console error 0；保留在标题下的 `<p>` 仅有动态计数/参数（共 N 个版本/申请/批次、当前主题、当前规则与分组）。
- 另检查公开页（`/login`、`/register`、`/forgot-password`、`/forbidden`、`/no-such-page`，3 视口共 15 次）与 `GENERAL_USER`/`ACADEMIC_AFFAIRS` 首页（路由 mock 认证，无演示账号，未写库；2 角色×3 视口共 6 次）：0 横向溢出、0 pageerror；合计本轮 252 次视图加载。
- `vue-tsc --noEmit`：退出码 0；前端全量 Vitest（`--maxWorkers=2`，22:09 窗口）：**55 文件 / 381 项全通过**；`vite build`：成功，**2458 modules**。日志：`.runtime/help-tip-sweep-test3.log`、`.runtime/help-tip-sweep-build-final.log`。
- 边界：只改前端展示与相关测试，不改后端、接口、路由、权限、数据库或业务规则；公开认证页、角色首页欢迎区、`AdminItems` 权重提示卡、`StudentGrowthMeals` 模式说明等正文/独立提示保留可见。22:09 后并行会话继续修改 `StudentExtTraining`/`prescriptionPlanLink` 等文件，其后续测试状态未归入本轮，合并前需另行复跑；未提交/推送。

### 2026-12-29 22:20～22:25 已审核 FITT-VP 处方草案联动每周训练计划预览（未提交）

> **最终口径更新（2026-12-29 22:30）**：按用户明确要求，最终代码已移除“无 prescriptionId 时直传 query 预填”和按钮携带预填参数的路径；处方页只传 `prescriptionId`，周计划页只按服务端复验后的处方预填。本节中的直传参数、query 构造与对应测试数字为并行合并中间态，最终实现与验证以文末“22:30 方案 A 处方草案联动周计划预填最终收口”为准。

**范围与整合说明**
- 按本轮要求做轻量前端联动：处方页仅对 `state === 'APPROVED'` 且 `screeningLevel !== 'HIGH'` 的处方展示「按此草案生成本周计划」，点击解析 `fittVpDraft` 的 `focusItems[0]`、`frequency.sessionsPerWeek`、`time.minutesHigh` 并做安全钳制/缺省兜底后经 Vue Router query 跳转 `/student/growth/plan`；周计划页读取并校验 `focusItemCode`、`targetSessions`、`maxMinutes` 预填排课预览表单，展示指定浅色提示条，保持预览→确认、TRAINING 授权检查、PlanPlanner 排课与冲突提示流程不变，不自动预览或提交落库。
- 工作区存在并行会话正在实现 `prescriptionId` 服务端复验、审批时间轴/通知等改动；本轮保留其只读复验（带 `prescriptionId` 时仍先拉取处方并拦截 HIGH/非 APPROVED/越权）、ACTIVE 计划提示与通知直达等已有能力，不修改后端接口及 Flyway 迁移。处方页跳转 query 同时携带 `prescriptionId` 与三个预填参数；周计划页优先走 `prescriptionId` 服务端复验，无 `prescriptionId` 时才按直传 query 校验并钳制。
- 边界钳制与预览表单/后端约束对齐：`targetSessions` 1–7、`maxMinutes` 10–120，缺省兜底为 2 次 / 20 分钟；`focusItemCode` 仅接受字母开头的编码并通过当前可选项目校验（列表尚未加载时按格式校验），不可用时留空并提示手动选择；非法/缺失 query 不覆盖表单默认值。

**改动清单**
- `frontend/src/utils/prescriptionPlanLink.ts`：新增 `PLAN_PREFILL_QUERY_KEYS`、`buildPlanQueryFromDraft`、`resolveDirectPlanPrefill`、`DirectPlanPrefill`；提示文案改为“已按已审核处方草案预填目标与时长，请补充本周有空时段与器材后点击预览”；保留 `parsePrescriptionPlanId`、`prescriptionPlanBlockReason`、`buildPrescriptionPlanPrefill` 等并行安全逻辑。
- `frontend/src/views/student/StudentExtTraining.vue`：按钮可见性严格限制为 APPROVED 且非 HIGH；点击解析草案参数并钳制/兜底后跳转，query 含 `prescriptionId` 与 `focusItemCode`/`targetSessions`/`maxMinutes`。
- `frontend/src/views/student/StudentGrowthPlan.vue`：无 `prescriptionId` 时读取/校验/钳制直传 query 并预填表单、显示指定浅色提示条（info/warn）；有 `prescriptionId` 时保持服务端复验优先；保留 TRAINING 授权拦截、预览→确认、ACTIVE 计划不静默覆盖等既有流程。
- 测试：`frontend/src/utils/__tests__/prescriptionPlanLink.test.ts`（11 项）、`frontend/src/views/__tests__/StudentExtTraining.test.ts`（6 项）、`frontend/src/views/__tests__/StudentGrowthPlan.test.ts`（13 项），覆盖按钮可见性、query 构造/钳制/兜底、直传预填、关注项目不可用提示、TRAINING 拦截、无自动预览/提交、服务端复验优先等。

**验证（实跑）**
- `cd frontend && npm run typecheck`：exit 0（日志 `.runtime/prefill-final-typecheck.log`）。
- `cd frontend && npm test`：exit 0，**56 文件 / 400 项全部通过**（日志 `.runtime/prefill-final-full-test.log`）；其中本次 3 个测试文件共 30 项定向通过（日志 `.runtime/prefill-integrate2-targeted.log`）。全量数字含并行会话新增测试，任务前基线 51 文件/361 项见 21:40～21:44 记录。
- `cd frontend && npm run build`：exit 0，2459 modules transformed，14.88s（日志 `.runtime/prefill-final-build.log`）。
- 390×844 无头 Edge 实测（真实登录 `student_a`；处方列表/详情用 Playwright route mock 为 APPROVED，其余 growth 接口真实；日志 `.runtime/prefill-390-check-v2.log`，截图 `.runtime/prefill-390-evidence/`）：
  - 处方页按钮可见，文案「按此草案生成本周计划」；按钮宽 192px、左右 37/229px，`.rx-actions` 316/316、面板 356/356，页面横向溢出 0；未出现“提交教师复核”。
  - 点击跳转 URL：`/student/growth/plan?prescriptionId=901&focusItemCode=run50&targetSessions=3&maxMinutes=45`；周计划页按 `prescriptionId` 触发只读复验流程（详情响应为 mock），预填 45 分钟/3 次/关注项目「50 米跑」，提示条为浅色 info 样式且含指定文案；页面/body 横向溢出 0，提示条宽 358px 位于 390 视口内；保留已有 ACTIVE 计划展示与“查看预览条件”入口；自动 preview/confirm 请求 0。
  - 直传 query（无 prescriptionId）`focusItemCode=run50&targetSessions=99&maxMinutes=999`：未调用处方详情接口，字段钳制为 120/7，提示条正常、390 横向溢出 0。
- 未验证/边界：未修改或重跑后端测试、未改 Flyway；真实库当前无 APPROVED 处方，按钮联动与多状态由 Vitest mock 覆盖；浏览器 390 实测的处方数据为 route mock（真实库其余数据、TRAINING 授权与计划接口真实）；未执行 git commit/push。
- 后续收口（22:30）：已移除直传 query 预填，只保留 `prescriptionId` 服务端复验；最终实现以本文件 22:30《方案 A 处方草案联动周计划预填最终收口》为准。

### 2026-12-29 22:19 通知中心测试 rAF 清理与全量复跑（配合处方联动验收；未提交）

- 现象：22:17 默认并发全量测试中 **381/381 断言通过**，但 `NotificationCenter.test.ts` 在结束时留下 2 条 `requestAnimationFrame is not defined` 未处理拒绝，导致 `npm test` 退出码 1（既有测试未在 afterEach 清理 ElMessage 过渡；与处方联动代码无关）。
- 修改：`frontend/src/views/__tests__/NotificationCenter.test.ts` 的 `afterEach` 改为异步，补充 `ElMessage.closeAll()`、`await flushPromises()`、35ms 收尾与清空 body；未改任何测试断言或业务代码。
- 验证：定向 `prescriptionPlanLink` 6 项、`StudentExtTraining` 6 项、`StudentGrowthPlan` 10 项、`NotificationCenter` 14 项共 **4 文件 / 36 项通过**；22:25～22:26 默认并发 `npm test` **57 文件 / 405 项全部通过**；随后 22:30 处方联动最终收口移除 8 项直传 query 用例，默认并发全量重跑为 **57 文件 / 397 项全部通过**，退出码 0。`npm run typecheck` 退出码 0；`npm run build` 退出码 0（Vite 12.15 s）。当前环境 PATH 无 `npm`，使用仓库内置 Node + pnpm 执行等价脚本；日志在 `.runtime/rx-plan-link-verify/`（final2-typecheck.log、final2-test.log、final2-build.log 及此前 final-*.log）。
- 边界：真实库无 APPROVED 处方；已审核处方的正向联动由单元测试与 route mock 浏览器验证，未做真实教师审批→学生落库的端到端数据写入；未跑后端测试；工作区仍有并行未提交改动，未提交/推送。

### 2026-12-29 22:00～22:25 前端 UI 视觉精修：去 AI 味、审批状态统一与交互质感（未提交）

**范围**
- 按用户要求只做前端视觉/交互精修：不改后端接口、不新增/修改 Flyway 迁移、不改路由/权限/业务状态机，不破坏既有测试基线；保留并行会话全部未提交改动。部分文件同时含并行会话改动（如服务端审批时间轴接入、小析助手、处方联动），本轮只处理视觉/交互相关部分。
- 读取了 `AGENTS.md`、`docs/guides/` 三份说明与 `frontend/src/styles/main.css`；无新增依赖。

**本轮改动文件**
- 新增组件/类型：`frontend/src/components/ApprovalTimeline.vue`、`frontend/src/utils/approvalTimeline.ts`。
- 共享/令牌：`frontend/src/styles/main.css`、`frontend/src/utils/format.ts`、`frontend/src/layouts/AppLayout.vue`、`frontend/src/components/PageHeader.vue`、`frontend/src/components/MetricCard.vue`、`frontend/src/components/StatePanel.vue`、`frontend/src/components/EChart.vue`、`frontend/src/components/FeatureSearch.vue`、`frontend/src/components/NotificationPanel.vue`、`frontend/src/components/ScoreBreakdown.vue`、`frontend/src/components/XiaoXiAssistant.vue`。
- 页面：`frontend/src/views/teacher/TeacherBatch.vue`、`frontend/src/views/teacher/TeacherExtPrescriptions.vue`、`frontend/src/views/teacher/TeacherGrowthReviews.vue`、`frontend/src/views/teacher/TeacherGrowthAdjustments.vue`、`frontend/src/views/teacher/TeacherHome.vue`、`frontend/src/views/student/StudentExtReport.vue`、`frontend/src/views/student/StudentExtTraining.vue`、`frontend/src/views/student/StudentHome.vue`、`frontend/src/views/student/StudentHistory.vue`、`frontend/src/views/student/StudentExtVenues.vue`、`frontend/src/views/admin/AdminExtModelConsole.vue`、`frontend/src/views/admin/AdminHome.vue`、`frontend/src/views/admin/AdminClasses.vue`、`frontend/src/views/AccountCenter.vue`、`frontend/src/views/AccountOpenView.vue`、`frontend/src/views/ForgotPasswordView.vue`、`frontend/src/views/LoginView.vue`、`frontend/src/views/academic/AcademicAffairsHome.vue`、`frontend/src/views/general/GeneralHome.vue`。
- 说明：`AppLayout`、`StatePanel`、`EChart`、`FeatureSearch`、`NotificationPanel`、`ScoreBreakdown`、`AdminClasses`、`AccountCenter`、`StudentExtVenues`、`StudentHistory`、`StudentHome`、`LoginView` 等仅有 150ms 过渡/字重/字距等局部 CSS 替换。

**视觉与交互要点**
- 设计令牌与字体：`main.css` 新增 `--motion-fast: 150ms cubic-bezier(0.2, 0, 0, 1)`；`body` 全局 `font-variant-numeric: tabular-nums`，分数、权重、统计数字、时长统一等宽；`strong`/`b` 统一字重 600，清理页面中 700 字重；`PageHeader` 24px 页标题及登录/注册/找回密码卡片标题、登录 story、角色首页、学生首页 hero、对比标题等 ≥20px 标题统一 `letter-spacing: -0.02em`。
- 去“框套框”与间距：5 个重点页面内部子卡改用 `--color-bg-muted` 或单侧 hairline/左色条，去掉多余 1px 四边描边（TeacherBatch 统计卡/规则标签/提示条；StudentExtReport 摘要/来源/字典标签/说明；StudentExtTraining 筛查项/页签/FITT/类型行/转诊；TeacherExtPrescriptions FITT/草案/列表项/锁定说明；AdminExtModelConsole 摘要/职责卡/路由表单）；`page-stack` 区块间距 28px（≤768px 为 24px），`ext-page`、批次 hero、报告与成长页大区块统一 24px 节奏并加宽主要留白。
- 审批状态与时间轴：`format.ts` 补充 `PENDING_REVIEW = 待复核`（warning）与 `REFERRAL_ONLY = 仅转诊建议`（danger）；新增 `ApprovalTimeline`（圆点+竖线、语义色，展示“谁 → 时间 → 动作 → 意见”）及 `ApprovalTimelineStep` 类型；`TeacherExtPrescriptions`、`StudentExtTraining`、`TeacherGrowthReviews` 接入时间轴，处方状态统一用 `StatusTag`；`TeacherGrowthReviews`、`TeacherGrowthAdjustments` 状态列由 `el-tag` 改为 `StatusTag`，并避免表格单元格样式覆盖 `StatusTag` 的 `.tag`。并行会话随后为处方/训练指南接入服务端时间轴数据，沿用同一 `ApprovalTimeline` 组件。
- 首页与总览：`AdminHome`/`TeacherHome` 原 6 列等宽指标改为 `1.5fr + 2 列`（≤1300px `1.4fr + 2 列`，窄屏单列），`TeacherHome` 待办聚合由 4 列改 2 列，形成“主数据区 + 紧凑列表”的视觉重心；`StudentHome` 保持 hero 主数据区 + 明细结构。未使用渐变、霓虹或 emoji。
- 微交互：`.el-button`、可点指标卡、列表项、待办卡、侧栏菜单项、通知/搜索控件等统一使用 `var(--motion-fast)`；组件与页面中 27 处 `0.16s ease` 替换为 150ms 令牌，hover 仅做克制的浅灰/浅主色变化；既有 `prefers-reduced-motion` 规则保留。
- 状态兜底：沿用既有 `StatePanel` 骨架屏 loading、空态、错误重试与 403 无权限提示，不改加载/错误/空数据业务判断。

**验证（实跑，Asia/Shanghai）**
- 环境：路径中无全局 `npm`，用 DSH Node 直接调用 `node_modules` 项目入口，与 `frontend/package.json` 的 scripts 等价（`vue-tsc --noEmit` / `vitest run` / `vite build`）；`TEMP`/`TMP` 指向 `.runtime/ui-polish-20261229/tmp`。
- typecheck：`vue-tsc --noEmit` → **exit 0**，12.8s（22:24，日志 `.runtime/ui-polish-20261229/typecheck-final2.log`）。
- test：`vitest run --maxWorkers=2` → **exit 0，56 文件 / 400 项全部通过**，64.98s（22:23～22:24，日志 `.runtime/ui-polish-20261229/vitest-final.log`）。
- build：`vite build` → **exit 0**，12.16s（22:24，日志 `.runtime/ui-polish-20261229/build-final2.log`）；与 `npm run build` 的 typecheck + build 两步等价且均通过。
- 定向浏览器只读复核（22:14，Edge headless，5173 + 18080；日志 `.runtime/ui-polish-20261229/visual-check.log`）：**35/35 项通过**；覆盖管理员首页/模型控制台、教师首页/批次/处方复核、学生首页/报告/训练指南的 1440×900 与 390×844。实测横向溢出全部为 0；24px 标题字距 `-0.48px`、字重 600；`body` 为 `tabular-nums`；按钮与卡片过渡为 `0.15s cubic-bezier(0.2, 0, 0, 1)`；模型控制台摘要/职责/路由表单与批次统计卡内部边框为 0；处方复核 8 条记录并渲染时间轴；报告与训练指南内部去描边后保留浅灰底色。
- 未验证/边界：并行会话在 22:16 后把处方/训练指南时间轴数据源切换为服务端 `/prescriptions/{id}/timeline`，18080 仍是 21:53 构建的 jar，该新接口返回 404（视觉脚本与探针共捕获 3 条 4xx 控制台错误），属于并行会话待重启后端的未完成集成，不是本轮视觉/CSS 回归；22:16 后并行会话继续改动处方/训练指南与测试，本轮未重跑最终浏览器巡检，最终以 typecheck/test/build 为准。真实库无 PENDING_REVIEW 处方，APPROVED/REJECTED 等状态与时间轴展示由 Vitest mock 覆盖。未执行 git commit/push。

### 2026-12-29 晚间 小析动态卡通吉祥物（SVG + CSS）接入 Web 助手（未提交）

按用户“生成动态的 AI 助手，应用在小析”的要求，基于四态设计图（默认待机 Idle、开心鼓励 Happy、提醒 Remind、休息/雨天 Rest）在 Web 端实现矢量动态吉祥物，并替换原“析”字圆形图标，直接用于原页面右下角“小析”悬浮球与面板标题头像；未改后端、未改 Flyway 迁移、未执行 git commit/push。

**实现**
- 新增 `frontend/src/components/XiaoXiMascot.vue`：纯 SVG + CSS 动画，透明底、无文字水印，palette 严格使用 #0E5C4F 深松绿发带/小伞、#E9F1EF 浅松绿腮红/嫩叶/折线、#2E7D5B 柔和绿、#F6F7F7 身体、#1A1D1C 描边与五官；角色包含圆润身体、深松绿运动发带与心率折线、头顶双叶嫩芽、豆豆眼/眯眼/半闭眼、腮红、小手与深松绿小伞。
- 动效：整体轻浮动（待机 3.6s / 开心轻跳 1.15s / 提醒轻歪 2.6s / 休息呼吸 4.4s）、嫩芽轻摆、豆豆眼周期性眨眼、发带折线呼吸、提醒提示线轻动、挥手摆动、小伞轻摇；遵守 `prefers-reduced-motion`，减少动态时关闭动画；不依赖位图资源，56px 缩小后仍清晰。
- 修改 `frontend/src/components/XiaoXiAssistant.vue`：悬浮球改为白底松绿描边胶囊 + 动态吉祥物 + “小析”文字；面板标题头像改为 46px 圆弧软色底动态吉祥物；`utils/assistant.ts` 增加 `AssistantMascotState` 类型。
- 数据驱动状态：`mascotState` 根据后端数据自动切换——天气为雨/雪/雷 → `rest`（撑伞休息）；状态参考生成成功 → `happy`（开心反馈）；今日有待执行课次或未读通知 → `remind`（轻点发带提醒）；悬浮球悬停/聚焦 → `happy`；其余 → `idle`。

**验证（实跑）**
- 新增 `frontend/src/components/__tests__/XiaoXiMascot.test.ts` 4 项（四态 SVG 结构）；`XiaoXiAssistant.test.ts` 增加动态状态切换测试共 5 项。
- 定向 `npm test -- XiaoXi AppLayout`：**5 文件 / 32 项全部通过**（含 XiaoXi 9 项 + 既有布局测试 23 项）。
- `npx vite build`：**exit 0**（内置 `AppLayout` 产物含小析动态组件并成功打包）；`npm run build` 因并行会话正在修改 `frontend/src/utils/__tests__/prescriptionPlanLink.test.ts`（`buildPlanQueryFromDraft`/`resolveDirectPlanPrefill` 尚未同步导出）在前置 `vue-tsc` 阶段报 2 项 TS2305，非本任务文件；本任务新增/修改文件无类型错误（较早一次完整 `npm run typecheck` exit 0 已覆盖本任务新文件前序版本，后续复跑仅剩该并行测试文件 2 项错误）。
- 真实浏览器验证（临时目录安装 playwright-core + 本机 Edge headless，登录 `student_a` 访问 `http://127.0.0.1:5173/student`）：悬浮球正常显示且初始 `data-state=remind`（当天有待执行课次），打开面板正常展示天气/今日概览/状态参考/快捷入口；选择心情并生成后状态切换为 `happy`；控制台无错误；截图留存 `.runtime/xiaoxi-panel.png`、`.runtime/xiaoxi-happy.png`（工作区运行态文件，非交付物）。
- 未做桌面端 `desktop/` 动态吉祥物改造（本任务应用在 Web 端原页面小析）；未执行 git commit/push。

### 2026-12-29 22:30 方案 A 处方草案联动周计划预填最终收口（仅 prescriptionId 复验；未提交）

按用户本轮明确要求（“点击携带 ?prescriptionId=<id> 跳转；不要裸传 focusItemCode/maxMinutes 替代服务端校验”），对并行合并后的中间实现做最终收口：学生处方页只传处方 ID，周计划页只按服务端重新拉取的处方做归属/审批/风险校验后预填；不改后端接口、不改 Flyway 迁移或排课规则。

**最终改动文件**
- `frontend/src/api/ext.ts`：新增 `getMyPrescription(id)` 前端封装，调用既有 `GET /api/v1/ext/students/me/prescriptions/{id}`（服务端按当前学生校验归属）；未改后端。
- `frontend/src/utils/prescriptionPlanLink.ts`：只保留 `prescriptionId` 解析、处方状态/风险拦截、关注项目校验、次数 1–7 / 时长 10–120 钳制与文案常量；移除 `buildPlanQueryFromDraft`、`resolveDirectPlanPrefill` 等直传 query 预填函数。
- `frontend/src/views/student/StudentExtTraining.vue`：按钮严格限定 `state === 'APPROVED'` 且 `screeningLevel !== 'HIGH'`；点击只传 `{ prescriptionId: String(p.id) }`，不再携带 `focusItemCode`/`targetSessions`/`maxMinutes`。保留并行接入的审批时间轴、通知直达逻辑。
- `frontend/src/views/student/StudentGrowthPlan.vue`：读取 `query.prescriptionId`；无效 ID 直接清空预填并提示；调用 `getMyPrescription`（服务端复核本人归属，403/404 时提示）；非 APPROVED、HIGH、缺草案均清空预填并给出中文原因；校验通过后仅按 `fittVpDraft.focusItems[0]`（须在当前可选项目列表）、`frequency.sessionsPerWeek`（1–7）、`time.minutesHigh`（10–120）预填；顶部提示条使用用户指定全文；本周已有 ACTIVE 计时显示“建议切换至下周生成预览…409 冲突”提示条；无 `prescriptionId` 时忽略裸传 query 并沿用既有画像默认；不自动预览、不自动确认。周计划表单每周目标次数范围相应调整为 1–7。
- 测试：`frontend/src/utils/__tests__/prescriptionPlanLink.test.ts`（6 项）、`frontend/src/views/__tests__/StudentExtTraining.test.ts`（6 项，含并行审批时间轴/通知直达）、`frontend/src/views/__tests__/StudentGrowthPlan.test.ts`（10 项），共 22 项；覆盖按钮显隐、仅传 prescriptionId、非法/越权/非 APPROVED/HIGH 拦截、边界钳制、关注项目不可用、ACTIVE 计划提示、裸传 query 忽略、TRAINING 授权拦截、无自动预览/提交。
- UI 证据：新增 `tests/e2e/prescription_plan_prefill_390.mjs`、`docs/evidence/prescription-plan-prefill-20261229/`（3 张 390 截图、results.json、README）。

**验证（最终代码窗口，实跑）**
- `npm run typecheck`：退出码 **0**。
- `npm test`：退出码 **0**；**57 文件 / 397 项全部通过**（22:29:25 启动，18.17 s；含并行会话测试）。
- `npm run build`：退出码 **0**；Vite 6.4.6，**2462 modules**，14.21 s。
- 390×844 无头 Edge（真实登录 `student_a`，growth/处方接口使用 route 夹具）：已审核处方预填 45 分钟 / 3 次并显示约定提示条、无自动预览结果；ACTIVE 计划提示条存在；PENDING_REVIEW 被拦截；三场景页面与 body 横向溢出均为 0，pageerror 为 0；结果与截图见上述证据目录。
- 说明：当前环境 PATH 无全局 `npm`，使用独立 Node 路径运行 `npm.cmd run typecheck`、`npm test`、`npm run build`，以上为实际退出码；`npm.cmd` 对应 Node 22.23.4、npm 10.9.9。

**未验证/边界**
- 未修改/未重跑后端测试、未改 Flyway；真实开发库当前无 APPROVED 处方，390 浏览器检查的处方/growth 数据为 route 夹具（登录与布局为真实前端）；真实“教师审批通过 → 学生落库计划”全链路未在浏览器写入验证，审批/权限/确认规则由既有后端与 Vitest 覆盖。
- 预填次数按需求允许 1–7，但现有 `PlanPlanner` 仍按后端策略最多安排 4 节；实际预览与确认以服务端返回为准，本轮按“不改后端接口/算法”未调整该上限。
- “建议切换至下周生成预览”目前为提示条建议：现有预览接口固定以当前周生成，本轮未新增跨周预览按钮或接口。
- 浏览器检查未覆盖 1440 视口（本轮要求为 390px）；未执行完整全站 E2E、真实模型/高德、性能基准；工作区仍有并行未提交改动，未执行 git commit/push。

### 2026-12-29 21:52～22:39 FITT-VP 处方审批时间轴、驳回重提、通知闭环与周计划安全预填（未提交）

按用户本轮要求补齐“审批流时间轴 + 驳回重提 + 通知闭环 + 周计划安全预填”：保留既有 V1–V26 迁移（仅新增 V27 扩展 CHECK，不改旧迁移/业务表），未新增依赖；与并行会话的处方联动/UI 精修改动共同保留，未执行 commit/push。

**后端（最小增量）**
- 新增 `V27__prescription_approval_audit_notifications.sql`（仅扩展枚举约束）：`ext_ai_audit_log` 事件新增 `PRESCRIPTION_SUBMIT`/`PRESCRIPTION_REFERRAL`、动作新增 `SUBMIT`/`ESCALATE`；`notifications` 类型新增 `PRESCRIPTION_APPROVED`/`PRESCRIPTION_REJECTED`/`PRESCRIPTION_REFERRAL`。
- `ExtTrainingService`：提交复核写 `PRESCRIPTION_SUBMIT` 审计；教师复核新增 `ESCALATE`（升级 `REFERRAL_ONLY`：清空草案、写入转诊建议、CAS `lock_version + PENDING_REVIEW`）；`APPROVE/REJECT/ESCALATE` 在同一事务内写审计并通过既有 `NotificationService` 通知学生（链接 `/student/ext/training?prescriptionId=<id>`，类型分别为通过/驳回/转诊）；`HIGH` 记录任何复核动作均在服务层以 422 `HIGH_RISK_REFERRAL_ONLY` 拒绝；生成 HIGH 与高风险筛查联动撤回旧活跃处方时补写 `PRESCRIPTION_REFERRAL`/`ESCALATE` 审计；提交与复核继续采用 `FOR UPDATE` + 前置状态 + `lock_version` 条件更新，冲突返回 409（`INVALID_STATE`/`STATE_CONFLICT`）。
- 只读时间轴接口：`GET /api/v1/ext/students/me/prescriptions/{id}/timeline`、`GET /api/v1/ext/teachers/prescriptions/{id}/timeline`，按 `conflict_detail.prescriptionId` 聚合审计，输出谁/角色/时间/动作/意见/状态变化；旧日志缺角色时回查 `users.role`；生成节点由处方/关联输出补齐。`ExtAiAuditLogMapper` 新增按处方聚合查询；`ExtTrainingPrescriptionMapper` 新增 `escalate`/`findActiveByStudent`；`ExtAuditService` 新增通用处方事件写入；`NotificationService`/`NotificationPreferenceService` 增加 3 类处方通知并纳入强制投递。
- `GrowthPlanService`/`PlanPlanner`：周计划预览目标次数上限由 4 调整为 7，与处方 `frequency.sessionsPerWeek`（1–7）预填对齐（时长仍 5–120，前端预填钳制 10–120）；上一节“PlanPlanner 仍最多 4 节”的边界说明由本节更新。
- 测试：`ExtV2IntegrationTest` 新增 2 项至 **12 项**（提交/通过/驳回/修订/升级转诊时间轴与角色、三类通知直达链接、驳回后新建草案且原记录不变、HIGH 异常 `PENDING_REVIEW` 禁审批（临时移除 DB 约束构造并在 finally 恢复）、提交与复核并发各仅一个成功另一 409、锁版本/审计/通知各只增一次、高风险联动撤回旧处方补写转诊审计）；`GrowthIntegrationTest` 增补目标次数 7 允许/8 拒绝断言（共 19 项）。

**前端**
- `StudentExtTraining.vue`：接入真实时间轴接口，展示 `审批状态：待审批/已通过/已驳回/高风险转诊` 徽标与时间轴（谁（角色）→ 何时 → 动作 → 意见/状态变化）；`REJECTED` 显式展示驳回意见与「重新生成新草案」按钮（新建 DRAFT 并保留原驳回记录，不原地修改）；仅 `APPROVED && screeningLevel !== 'HIGH'` 展示「按此草案生成本周计划」且只携带 `?prescriptionId=<id>`；支持 `/student/ext/training?prescriptionId=<id>` 通知直达并选中对应处方；HIGH 只展示转诊建议、无执行/计划入口。
- `TeacherExtPrescriptions.vue`：接入真实时间轴；详情增加审批状态徽标、驳回意见与「升级转诊」操作（必填意见；提示进入 REFERRAL_ONLY 终态后不可再通过）；HIGH 仍无审批区；保留筛选、占位修复与 390px 适配。
- `StudentGrowthPlan.vue`（与并行会话合并收口）：仅按 `prescriptionId` 重新拉取本人处方，校验归属/APPROVED/非 HIGH/有草案后预填 `focusItems[0]`（须在可选列表）、`frequency.sessionsPerWeek`（1–7）、`time.minutesHigh`（10–120）；无效/越权/未通过/HIGH 不预填并提示；本周已有 ACTIVE 计划提示切换下周；不自动预览/确认；每周次数输入范围 1–7。
- 新增/修改：`frontend/src/utils/prescriptionApproval.ts`（状态/时间轴映射、驳回意见）、`prescriptionPlanLink.ts`（仅 prescriptionId 解析与钳制）、`approvalTimeline.ts`/`ApprovalTimeline.vue`（并行）、`api/ext.ts`（时间轴接口、`getMyPrescription`、`ESCALATE` 类型）、`api/notification.ts`（3 类通知中文标签与类型）。
- 测试：`StudentExtTraining.test.ts`（6 项）、`TeacherExtPrescriptions.test.ts`（9 项）、`StudentGrowthPlan.test.ts`（10 项）、`prescriptionPlanLink.test.ts`（6 项）、`prescriptionApproval.test.ts`（4 项），合计 **35 项**；覆盖按钮显隐、只传 prescriptionId、次数/时长/关注项目钳制、ACTIVE 提示、非法/越权/非 APPROVED/HIGH 拦截、时间轴与状态标签、驳回意见与重新生成、ESCALATE 必填与提交、通知直达、HIGH 禁审批与通知中文标签。

**验证（实跑）**
- 后端定向：`ExtV2IntegrationTest` **12/12**；`GrowthIntegrationTest` 在无并发测试时 **19/19**（首轮因并行全量共用 `health_check_test` 出现 Flyway 迁移竞争失败，待并行结束重跑通过）。后端全量 `.\backend\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test` → **246 项，0 失败/错误/跳过，BUILD SUCCESS**（32 个测试类，22:35，`V27` 在 `health_check_test` clean+migrate 通过；日志 `.runtime/rx-timeline-backend-full.log`）。
- 前端：`npm run typecheck` 退出 **0**（`.runtime/rx-timeline-typecheck.log`）；`npm test`（默认并发）**57 文件 / 399 项通过**，退出 0（22:38，`.runtime/rx-timeline-vitest-plain.log`；22:37 首轮因并行会话在运行中修改 `XiaoXiAssistant.test.ts` 出现 1 项既有测试时序失败，单独复跑与随后全量均通过）；`npm run build` 退出 **0**，Vite 14.93 s（`.runtime/rx-timeline-build.log`）；处方相关 5 文件定向 **35/35**（`.runtime/rx-timeline-frontend-targeted.log`）。
- 390px 检查：Vite preview + 路由夹具下无头 Edge 检查学生处方（已通过/已驳回/高风险转诊）与教师复核（含升级转诊操作/提示）共 4 场景：页面横向溢出均为 **0**，`rejected-390 / approved-390 / referral-390 / teacher-390 / escalate-hint-390` 断言通过（`.runtime/rx-ui-results.log`、`rx-ui-*.png`；console 的 EventSource MIME 提示来自 mock 将 SSE 当 JSON 返回，非页面缺陷）。
- 未验证/边界：390 浏览器检查为路由夹具（非真实后端写操作）；真实“教师审批通过/驳回/升级 → 学生收到通知 → 周计划落库”全链路未在浏览器写入验证，由后端集成测试（含真实 MySQL 测试库与 MockMvc）、前端 Vitest 与通知 link/直达断言共同覆盖；未运行完整 `aud_flow`、真实模型/高德、性能基准；工作区含并行未提交改动，未执行 git commit/push。

### 2026-12-29 22:26～22:39 当前工作区验证与 V27 接口文档补录（lead，未提交）

- 稳定源码窗口（22:28 后）实跑：`vue-tsc --noEmit` 退出码 0；`vitest run --maxWorkers=2` **57 文件 / 397 项通过**（22:29，0 失败）；`vite build` 成功，**2462 modules**，13.29 s（输出到 `.runtime/lead-final-build`，已清理，未覆盖 `dist`）；`desktop` `vue-tsc --noEmit` 退出码 0。
- 后端核对 22:35 的 `mvnw test` 日志：**32 类 / 246 项通过**，Flyway 最终到 **V27**，`BUILD SUCCESS`（`.runtime/rx-timeline-backend-full.log`，并行会话执行）。移动端 typecheck/H5/mp 构建已由此前记录验证通过。
- 文档同步：`docs/api.md` §14.4/§14.5 增补学生/教师时间轴接口与字段/权限；§15.1 通知类型补充 `PRESCRIPTION_APPROVED`/`PRESCRIPTION_REJECTED`/`PRESCRIPTION_REFERRAL` 及事件来源；`docs/database.md` 顶部补 V27 约束变更（仍 45 张业务表）；`docs/需求实现文档.md` 顶部补当前工作区增量摘要。
- 边界：并行会话在 22:17～22:23 期间的瞬时失败（路由 mock、预填文案字面量、测试文件被并发调整）在稳定后未复现，不作为当前产品缺陷；18080 仍运行 21:52 构建的旧 JAR，未重启，因此不把 V27 实时接口/时间轴当作已验收；未运行新的完整浏览器 E2E、真实模型/高德、Tauri Rust 构建或性能基准；RES-01/02 人工证据仍为 0；D1～D4 等决策未签字；未执行 commit/push。

### 2026-12-29 晚间 小析增加交互动作与反馈（未提交）

在动态吉祥物基础上继续补充交互动作：
- 戳一戳头像：`XiaoXiAssistant.vue` 面板标题吉祥物改为可点击按钮（`aria-label="戳一戳小析"`），点击循环触发 `happy → remind → rest → idle` 四态动作并在标题下方弹出 2.4 秒对话气泡（比心鼓励 / 待办提醒 / 深呼吸休息 / 待机陪伴），`pokeTick` 重新挂载 SVG 以重播动画，组件卸载清理定时器。
- 眼睛跟随指针：`XiaoXiMascot.vue` 监听 SVG `pointermove` / `pointerleave`，按指针相对中心位置计算豆豆眼偏移（最大约 2.4×1.8 SVG 单位），眼睛外层通过 `transform` 轻微跟随；所有状态共用。
- 心情标签联动：选择“轻松”预览 `happy`、选择“一般”预览 `idle`、选择“疲惫/焦虑”预览 `rest`；点击标签时清除正在显示的戳一戳气泡，保证表情即时响应。
- 状态参考生成成功：触发 `happy` 轻跳并弹出“状态参考生成好啦，小析陪你按自己的节奏来。”气泡；刷新按钮改为 `manualRefresh`，先触发 `remind` 气泡“收到，小析马上重新整理今天的天气和待办。”再刷新数据。
- 悬浮球悬停/聚焦 `happy`，并增加轻微上浮动效；`prefers-reduced-motion` 下关闭气泡/面板/按钮过渡。

**验证（实跑）**
- `npm test -- XiaoXi AppLayout`：**5 文件 / 33 项全部通过**（新增“戳一戳循环动作 + 心情标签预览”用例；XiaoXi 10 项 + 既有布局 23 项）。
- 真实浏览器（playwright-core + Edge headless，`student_a` 登录 `http://127.0.0.1:5173/student`）：悬浮球 hover 状态为 `happy`；打开面板后连续点击头像四次依次得到 `happy / remind / rest / idle` 与四条对应气泡；控制台无错误；截图 `.runtime/xiaoxi-poke.png`。
- `npm run typecheck`（`npx vue-tsc --noEmit`）：**exit 0**；`npm run build`：**exit 0**（并行会话 `prescriptionPlanLink` 文件已恢复一致，构建通过）。
- 未改后端/迁移/桌面端；未执行 git commit/push。

### 2026-12-29 22:40～23:00 小析悬浮助手首屏动态问候与快捷提问（未提交）

按用户要求优化小析面板打开后的首屏欢迎体验：首条消息自动展示按当前时段与实时/降级天气拼装的问候，下方放 4 个快捷提问胶囊；只改 Web 前端，不改后端接口、Flyway 迁移、路由/权限或其他页面。天气继续复用 `GET /api/v1/ext/assistant/weather`，无 Key/上游失败/加载中均有独立文案。

**改动**
- `frontend/src/utils/assistant.ts`：新增 `assistantTimeGreeting`、`buildAssistantGreeting(weather, now, status)`、`buildAssistantQuickReply(key, weather, summary, statuses)` 及相关类型。问候按时段（早上/中午/下午/晚上/夜深）与天气分支拼装：晴/多云（温度、风感、“挺适合出去活动一下～”）、雨天低温（“今天有雨，气温偏低，建议先在室内做些轻松训练，注意保暖。”）、雨天不冷提醒带伞、雪/雷雨/霾雾、高温/低温/大风；降级/失败（“暂时没拉到天气信息，出门运动前记得看看窗外哦～”）与加载中各自独立。快捷回复覆盖今日课次、户外跑判断与“有点累”的温和回应。
- `frontend/src/components/XiaoXiAssistant.vue`：面板正文顶部新增欢迎区（动态问候气泡、4 个快捷提问胶囊、“去今日计划”等回复动作；`看看本周周报` 直接跳转 `/student/growth/reviews`）；打开面板时刷新问候时间并清空上次回复，回复随天气/概览加载结果自动更新。样式复用既有令牌（主色 `#0E5C4F`、页面底 `#F6F7F7`、`--color-primary-soft` 等），无 emoji/硬编码色值，支持 `prefers-reduced-motion`；问候与回复 `aria-live="polite"`、胶囊为键盘可达按钮。
- 测试：新增 `frontend/src/utils/__tests__/assistant.test.ts`（11 项：时段、晴/雨/极端天气/降级/加载/失败的问候与快捷回复）；`XiaoXiAssistant.test.ts` 增 4 项（问候与胶囊、雨天/降级兜底、今日训练回复与跳转、天气/疲惫回复与周报跳转），组件用例扩至 10 项；并行会话随后在同一组件加入主动问候、拖拽定位与对话问答。其挂载预取导致旧用例“打开前不调用天气”过期，已将首条用例更新为“挂载时预取、30 秒内复用”，并保留本轮 4 项欢迎区用例。
- 文档与证据：`docs/evidence/xiaoxi-welcome-20261229/`（README、`result.json`、`style-degraded.json`、8 张截图）；本节、`docs/test-record.md` 同期条目。

**验证（实跑）**
- 定向：`vitest run src/utils/__tests__/assistant.test.ts src/components/__tests__/XiaoXiAssistant.test.ts --maxWorkers=2` → **2 文件 / 23 项通过**（22:57，含并行会话新增 2 项对话问答用例）；`vue-tsc --noEmit` → 退出码 0（22:57 最新复跑 0）。
- 前端全量（合并后最新复跑）：`vitest run --maxWorkers=2` → **58 文件 / 416 项通过**、0 失败，退出码 0（22:58:14 起，69.17 s）；`vite build --outDir .tmp-build/xiaoxi-welcome --emptyOutDir` → 退出码 0（22:58，12.19 s）。早先 22:45 快照为 58 文件 / 414 项、build 14.85 s。
- 真实浏览器（Playwright Core + Edge headless，登录 `student_a`，1440×900 与 390×844）：天气接口 200、`多云 13℃`、`degraded=false`；问候为“嗨，我是小析！晚上好，今天过得怎么样？今天多云 13℃，微风，挺适合出去活动一下～”；4 个胶囊齐全，点击后“今天练什么？”显示今日课次并可跳转今日计划、“今天天气适合户外跑吗？”与“我今天有点累”给出对应回复、“看看本周周报”跳转 `/student/growth/reviews`；两视口页面横向溢出 0、面板在视口内、pageerror 0，console 仅登录引导 401（2 条）。**16 项检查通过**。
- 降级态复验（仅浏览器路由拦截天气响应，其它接口真实，390×844）：问候与天气问题回复兜底通过；计算样式验证页面底 `rgb(246,247,247)`、主色 `#0E5C4F`、胶囊文字 `rgb(14,92,79)`；**6 项检查通过**。

**边界**：并行会话仍在改后端/移动端/桌面端等（当前工作区未冻结）；本轮未改后端与迁移、未调用真实模型/高德（天气为真实高德缓存响应，降级态用路由拦截模拟）、未做真实读屏/深色主题人工目视；截图供人工复核；未提交/推送。

### 2026-12-29 23:05 XX-05 小析对话问答（Web 端 + 后端助手接口，未提交）

按 `docs/桌面AI小助手_小康_需求分析与实现提示词.md` §6 XX-05，在 Web 端「小析」展开面板新增轻量对话问答，并新增 `POST /api/v1/ext/assistant/chat`。本轮未新增依赖/迁移，未修改路由/权限/其他页面，未调用真实模型或高德，未提交/推送。

**后端（复用现有助手与模型路由）**
- `ExtAssistantController` 新增 `POST /api/v1/ext/assistant/chat`，返回 `ExtAssistantService.ChatView`；`ChatRequest{message, history}`、`ChatTurn{role, content}`。请求校验：`message` 1～500 字，`history` 仅 `user/assistant`、单条 1～500 字，最多提交 10 轮；服务端只将最近 8 轮（16 条）送入模型。
- 仅使用 `SecurityUtils.requireUser()` 的当前用户 ID 读取本人摘要：最新当前已发布成绩（总分/等级/演示标记；最低 2 个分项作为短板）、今日待打卡课次（TRAINING 授权）、近 3 天饮食摘要（NUTRITION 授权）、默认校园 adcode 的最近天气。不接收客户端 `userId`，摘要不含姓名/学号/登录名/证件号/班级名单/他人数据；注入模型的当前问题与历史还会脱敏当前账号/姓名及手机号、身份证号、学号类字段。
- 模型调用复用 `ExtLlmRouterService`（route `ASSISTANT_CHAT`）；系统提示要求仅依据本人摘要和最近 8 轮对话回答，只输出 `{"reply":"..."}`（1～4 句、≤360 字），禁止诊断/处方/药物/补剂/减重/高风险训练及身份信息。输出经 JSON、长度、句数、禁用词和身份信息校验；失败/校验不通过自动回退本地规则问答模板（`source=RULE`、`fallbackReason=MODEL_UNAVAILABLE`）。
- 红旗词（胸痛/胸部疼痛/胸口疼/胸闷/晕厥/晕倒/呼吸困难/喘不上气/喘不过气/严重低落/极度低落/严重焦虑/惊恐发作/绝望/自杀/自伤/想死/不想活）在当前问题或保留历史命中时直接返回固定安全引导（停止运动，联系体育教师/校医/学校心理中心），`source=SAFETY`，不调用模型。
- 同一用户每 60 秒最多 10 次（单实例内存计数，重启归零；不同用户隔离），超限返回 429 `TOO_MANY_ATTEMPTS`。所有响应带 `disclaimer="AI生成 · 仅供参考，不构成医疗或心理诊断"` 与 `usedFacts`；不保存对话历史、不写数据库、不发通知。
- 新增测试：`ExtAssistantIntegrationTest` 扩至 8 项，覆盖 401/CSRF、输入校验、红旗不调用模型、模型不可用规则回退、模型上下文（成绩短板/课次/饮食/天气）、PII 脱敏、10 轮历史只取最近 8 轮、非法输出回退、按用户限流；测试夹具补充当前学生 2 条成绩分项。

**Web 前端**
- `frontend/src/api/assistant.ts`：新增 `AssistantChatTurn`、`AssistantChatView`、`ASSISTANT_CHAT_DISCLAIMER`、`sendAssistantChat({message, history})`；`frontend/src/utils/assistant.ts` 的来源标签新增 `SAFETY` 分支。
- `frontend/src/components/XiaoXiAssistant.vue`：在「今日概览」后新增「对话问答」区，包含快捷推荐问题（我今天练什么？/怎么提高 50 米跑？/今天适合户外跑吗？/最近成绩的短板是什么？）、输入框、发送、字符计数、加载态“小析正在思考…”、错误重试与“清空会话”；用户/助手气泡展示，每条助手回复内部显著展示服务端免责声明与来源标签；历史仅带最近 16 条；清空会清除本地消息并忽略迟到响应。
- 测试：`XiaoXiAssistant.test.ts` 新增对话问答 2 项（并入并行问候/拖拽、PNG 头像测试后共 19 项）；新增 `frontend/src/__tests__/assistantApi.test.ts` 1 项（POST 路径、CSRF、history 载荷）。
- 文档：`docs/api.md` 新增 §19，记录 `/ext/assistant/chat` 请求/响应、限流/安全/脱敏/回退边界；本文件与 `docs/test-record.md`、`docs/需求实现文档.md` 同步。

**验证（合并工作区实跑）**
- 后端定向：`.\mvnw.cmd -q "-Dtest=ExtAssistantIntegrationTest" test` → **8/8 通过**（`.runtime/assistant-chat-test.log`）。
- 后端全量：`.\mvnw.cmd -q test` → **32 类 / 249 项，0 失败/0 错误/0 跳过，exit 0**（测试库 `health_check_test`，Surefire 汇总；`.runtime/assistant-chat-backend-full.log`）。
- 前端：`vue-tsc --noEmit` exit 0；`vitest run --maxWorkers=2` **60 文件 / 430 项全部通过**（exit 0，约 64.9s）；`vite build` exit 0（约 12.35s）；日志 `.runtime/assistant-chat-typecheck-final.log`、`.runtime/assistant-chat-vitest-final.log`、`.runtime/assistant-chat-build-final.log`。
- 定向核验：`XiaoXiAssistant.test.ts` **19/19**、`assistantApi.test.ts` **1/1**，合计 2 文件 / 20 项通过（`.runtime/assistant-chat-targeted-tests.log`）。
- 未运行：Web 真实浏览器聊天端到端、真实模型/高德、桌面端 Tauri；当前测试中的模型和高德为本地 mock，不把 mock 结果当真实模型结果；未提交/推送。

**边界**：限流为单实例内存（非分布式）；对话状态只在当前前端组件内存，刷新/换设备不保留；桌面端「小析」暂未接入该聊天接口；未新增数据库表、迁移、依赖或系统提示词持久化（system prompt 内置于代码）。

### 2026-12-29 23:10 团队测试复核与独立审查（lead 调度；未提交）

按“执行相关测试，指挥其他智能体工作”对本轮处方联动及合并工作区做团队复核；测试代理均只读运行，未修改业务源码/文档或数据库，测试库使用既有 `health_check_test`。

**团队分工与实跑结果**
- 后端回归代理：`backend\\mvnw.cmd -B "-Dtest=ExtV2IntegrationTest,GrowthIntegrationTest" "-DargLine=-Djdk.attach.allowAttachSelf=true" test` → **31/31 通过**（ExtV2 12、Growth 19）；后端全量 → **32 类 / 246 项，0 失败/错误/跳过**。随后并行会话新增 3 项测试，23:01 Surefire 汇总为 **32 类 / 249 项，0 失败**。测试期间未发生并行测试污染。
- 前端验证（lead）：23:11～23:12 实跑 `typecheck` 退出 0、`test` **60 文件 / 430 项全部通过**、`build` 退出 0（Vite 14.68 s）；日志 `.runtime/lead-teamate/frontend-final2-*.log`。过程中 23:04 一次全量出现小析聊天/问候各 4 项失败（并行会话正在改 `XiaoXiAssistant`/`assistantApi`，属编辑中的瞬态）；并行修复后定向 2 文件 20/20 通过，并完成上述全量复跑。
- 浏览器代理（只读，Edge headless，真实登录 `student_a`，仅处方列表/详情 GET 用 route 夹具）：APPROVED/LOW 处方显示按钮，点击 URL 为 `/student/growth/plan?prescriptionId=901`（仅此参数），详情 GET 1 次，预填关注项目「50 米跑」/ 3 次 / 30 分钟；来源提示与 ACTIVE 计划提示均出现；非 GET 请求 0、未自动 preview/confirm；390 计划页横向溢出 0/0、pageerror 0。PENDING_REVIEW 由 lead 独立复现：调用 200、显示“待教师复核”拦截、不预填、保留 ACTIVE 提示、overflowX 0。真实高风险处方在训练页无生成入口。1440 预填值与 URL 已复核，完整 overflow 计数未独立完成。
- 独立代码审查：按方案 A 逐项核对 14 项，**无阻断问题**；确认现已只用 `prescriptionId` 复验，`focusItemCodes/targetSessions/maxMinutes` 裸传已移除，`PlanPlanner` 现支持 7 节；低风险后续项为：404 单测未单独覆盖、403/非本人错误提示可更精确、画像不可用时“关注项目不在可选列表”提示不准确、需求风险表“无匹配模板时留空”尚未实现、周计划页未监听同一路由的 `prescriptionId` 变化。
- 清理：移除本会话早先遗留在仓库根目录的 11 张 `plan-*/training-*.png`、`results.json`、`_rx_plan_link_verify.mjs` 旧产物；运行时验收截图与脚本保留在 `.runtime/lead-teamate/`（未入库）。

**未验证/下一步**
- 运行中的 18080 端口 JAR 早于 V27 与 `/timeline` 接口，浏览器访问新时间轴会 404 并在训练指南显示“请求的资源不存在”；本环境未重启共享服务，待后端 JAR 重建/重启后再做真实时间轴端到端。
- 真实开发库仍无 APPROVED 处方；真实审批→通知→落库链路仍由后端集成测试与前端夹具覆盖，未写库验证。
- 404/403 专属浏览器夹具与 1440 完整 overflow 计数未全部完成；是否补齐上述低风险测试/提示项需确认后再改。
- 工作区仍有并行未提交改动，本轮未执行 git commit/push。

### 2026-12-29 23:10 小析 Q 版四态透明 PNG 头像替换（未提交）

按用户提供的 2×2「小析」Q 版表情源图，将 Web 端与桌面端原有 SVG/“康”字头像统一替换为 4 张透明底 PNG（idle / happy / remind / rest）。

**素材处理**
- 脚本 `.runtime/crop_xiaoxi_sprites.py`（Python 3.13 + Pillow 13）：2×2 等分裁剪；从每象限四边泛洪删除与外部连通的近白背景（保留角色内部白色衣服、眼白与平板高光）；alpha 预乘 → GaussianBlur(0.75) → 反预乘做边缘抗锯齿；按主体 bbox 等比居中放入 512×512 透明画布。
- 输出 `frontend/public/static/assistant/xiaoxi-{idle,happy,remind,rest}.png`，并同步复制到 `desktop/public/assistant/`。8 个文件均为 512×512 RGBA PNG，角点 alpha=0，透明像素占比 0.679–0.691，不透明像素占比 0.274–0.286；深浅底预览 `.runtime/xiaoxi-cutout-{dark,light}-preview.png` 目视边缘干净、无白块。

**Web 端**
- `frontend/src/components/XiaoXiMascot.vue`：重写为 `<img>` 包装组件，映射 `/static/assistant/xiaoxi-*.png`；`object-fit: contain`、`draggable="false"` + `@dragstart.prevent`、`user-select: none`，四态保留 bob / hop / remind / breathe 动画及 `prefers-reduced-motion` 降级。
- `frontend/src/components/XiaoXiAssistant.vue`：悬浮球（图片容器 48×48）、面板标题头像（按钮 56×56，图片约 50×50）、问候气泡头像（`xiaoxi-greeting__avatar`）、戳一戳气泡头像（`xiaoxi-poke-bubble__avatar`）、对话助手消息头像与“思考中”头像（`xiaoxi-chat__avatar`）统一使用 `XiaoXiMascot`；状态规则：戳一戳反馈 > 心情标签预览 > 雨天/雪/雷/降温/≤10℃ 休息(`rest`) > 状态参考疲惫/焦虑 `rest`（其它生成结果 `happy`） > 周完成率 100% `happy` > 有今日课次/未读通知/周报 `remind` > 悬停 `happy` > 待机 `idle`；悬浮球初始尺寸同步调整为 104×56。
- 测试：`XiaoXiMascot.test.ts` 重写为 4 项 PNG 映射/拖拽禁用/替代文本断言；`XiaoXiAssistant.test.ts` 更新旧 `.mascot-umbrella` 断言与 104×56 视口钳制上限，新增 1 项“悬浮球/问候气泡/面板标题/对话头像统一使用四态 PNG”。定向合并运行 2 文件 / 23 项通过。

**桌面端**
- 新增 `desktop/src/utils/mascot.ts`（`MascotState` 与 `/assistant/xiaoxi-*.png` 映射）。
- `desktop/src/components/FloatingBall.vue`：新增 `state` prop，移除“康”字，球形浅底容器（60×60）内显示约 54×54 透明 PNG 头像并按状态播放同名四态动画；`LoginPanel.vue` 与 `App.vue` 头部品牌位改用 PNG 头像；`App.vue` 新增与 Web 端一致的 `mascotState` 计算并向下传递；`desktop/src/styles/global.css` 将 `.brand-mark` 改为浅底圆形 PNG 容器（头部 42×42、登录页 64×64）。

**验证（实跑）**
- Web：`npm run typecheck` exit 0；`npm test` **60 文件 / 432 项全部通过**；`npm run build` exit 0。
- 桌面端：`npm run typecheck` exit 0；`npm run build` exit 0，`desktop/dist/assistant/` 含 4 张 PNG；本机无 `cargo`/`rustc`，未运行 `tauri build`。
- 真实浏览器（playwright-core + Edge headless，真实登录 `student_a`，1440×900 与 390×844）：悬浮球、问候气泡、面板标题头像请求 `xiaoxi-*.png` 均 200，`naturalWidth=512`、`object-fit=contain`、`draggable=false`；1440 视口 `overflowX=0`、面板宽 390 且在视口内；390 视口 `overflowX=0`、面板 left=12/right=378 无横向溢出；选择“疲惫”“轻松”可切换 `xiaoxi-rest.png` / `xiaoxi-happy.png`；截图 `.runtime/xiaoxi-png-1440-*.png`、`.runtime/xiaoxi-png-390-*.png` 及 `.runtime/xiaoxi-png-{happy,rest,poke}-1440.png`。控制台仅 1 条 404：运行中的 18080 端口 JAR 构建于 21:52，早于 22:45 新增的 `POST /api/v1/ext/assistant/chat`，因此实时对话接口返回“请求的资源不存在”；Web 对话助手头像仅通过单测验证，未完成真实浏览器对话头像目视验证（待后端重建 JAR 并重启）。

**未验证/边界**
- 未修改 Flyway 迁移、后端源码/测试与后端测试基线；未重启运行中的后端，未做真实模型对话链路验收；未做 Tauri 桌面端真机运行截图（仅类型检查、Vite 构建与产物核对）。

### 2026-12-29 晚间 APP-01 一期后端：校内学生小程序无状态安全链与训练适配（V26）

按 `docs/APP-01_普通用户开放与uni-app小程序_需求文档.md` §11 推进一期（校内学生小程序打卡 MVP）；与并行会话的 V24/V25、桌面小助手、处方联动等改动共同保留。**本会话未执行 git commit/push**；工作区改动随后被并行会话一并提交为 `baf2552`（含本次 APP-01 后端、V26、`mobile/`、证据与文档）。二期普通用户开放/独立 `app_users`、微信/短信/邮箱验证码登录、教师/管理端小程序未实现。

**后端（新增 `com.healthcheck.app` 包 + V26）**
- 迁移 `V26__app_refresh_tokens.sql`（新增时最高为 V25，按 +1 命名；不动 V1～V25）：`app_refresh_tokens`（`id/principal_type/principal_id/token_hash/client_type/device_id/credential_version/expires_at/revoked_at/created_at/last_used_at`；`token_hash` 唯一、`(principal_type, principal_id, revoked_at)` 与 `expires_at` 索引、`principal_id → users.id` 级联；只存 Refresh Token 的 SHA-256 哈希；`credential_version` 为签发/轮换时的快照）。一期 `principal_type` 仅 `CAMPUS_STUDENT`，复用 `users` 表，不改 `users.role` 枚举、不建 `app_users`。
- 独立无状态安全链：`SecurityConfig` 新增 `@Order(1) appSecurityFilterChain`，`securityMatcher("/api/v1/app/**")`，`STATELESS`、关闭 CSRF、独立 CORS（本机 `localhost/127.0.0.1` 任意端口 + `APP_AUTH_ALLOWED_ORIGINS`），仅 `POST /app/auth/student/login|refresh|logout` 放行，其余需 Bearer；PC 链（`@Order(2)`）保持 Session+CSRF 不变。
- `AppTokenService`：Access Token 为 HMAC-SHA256 签名（sub/login/role/cv/iat/exp/jti），不落库；Refresh Token 随机不透明、DB 只存哈希，轮换时旧 token 立即撤销（`revokeIfActive` 并发安全）；密钥读 `APP_AUTH_TOKEN_SECRET`，留空时进程内随机生成并 WARN（不打印密钥）。
- `AppTokenAuthenticationFilter`：每次请求重查 `users`，校验存在/启用/角色 STUDENT/`credential_version` 一致；`must_change_password=1` 仅放行 `GET /app/me`、`PUT /app/me/password`，其余 403 `PASSWORD_CHANGE_REQUIRED`；`/app/auth/**` 由 Refresh Token 自身鉴权，不在此过滤。
- `AppBearerOnWebFilter`（仅 PC 链）：携带 `Authorization: Bearer` 访问非 `/api/v1/app/**` 返回 403 `FORBIDDEN`，防止小程序 Token 被误用于教师/管理端 Web 接口；PC Session 访问 `/app/**` 仍 401（双链隔离）。
- 认证接口：`AppAuthService`/`AppAuthController`/`AppMeController` 实现学生登录、刷新轮换、退出、`/app/me`、改密；登录仅允许 STUDENT，账号不存在/密码错误统一“账号或密码错误”；`AppLoginGuard` 单实例内存限流（登录失败 5 次/300 秒/账号+来源地址；刷新 60 次/分钟/来源地址）→ 429 `TOO_MANY_ATTEMPTS`；改密校验原密码、新密码 8～72 位、新旧不同，成功清 `must_change_password`、递增 `credential_version`、撤销全部 Refresh Token 并写 `USER_PASSWORD_CHANGE` 审计（无明文）。
- 训练适配 `AppGrowthController`：`GET /student/growth/status`、`GET /student/growth/consents`、`POST /student/growth/consents/{purpose}/grant|withdraw`、`GET /student/growth/plans/current`（204 无计划）、`GET /student/growth/plans/calendar`、`POST /student/growth/sessions/{id}/log`，全部复用既有 `GrowthAccessService`/`GrowthPlanService`/`GrowthLogService`；新增只读 `GET /student/growth/logs?limit=`（`GrowthLogService.history` + `SessionLogMapper.findByStudent`，复用同一决策文案）；不复制规则、不返回教师/管理端字段、不信任前端 userId。
- 最小修复：`SessionLogMapper.update` 补 `@Param("log")` 并改为 `#{log.xxx}`（原多参数未标注导致更新打卡记录时 MyBatis `Parameter 'outcome' not found` 500；PC 端更新路径同受益）；`UserAdminService.setEnabled` 停用时撤销该账号全部小程序 Refresh Token 并递增 `credential_version`（重新启用后旧 Token 也不可复用）；`HealthCheckApplication` `@MapperScan` 增加 `com.healthcheck.app.mapper`；`ApiException.tooManyRequests`。
- 配置：`AppProperties.AppAuth` + `application.yml` 的 `app.app-auth.*`（`APP_AUTH_TOKEN_SECRET`、TTL、限流、allowed-origins）；`.env.example` 追加 APP-01 段（不含真实密钥）。

**测试与验证（独立 `health_check_test`）**
- 新增 `AppIntegrationTest`（10 项）：登录/角色边界/错误统一/限流；授权门禁与小程序授予 TRAINING 后 PC 共享；计划/日历/打卡/记录与 PC 数据一致；幂等/版本冲突/422/越权 403/404；不适暂停与 `PLAN_PAUSED`；Refresh 轮换、旧 Token 重放、Access 过期刷新、退出、篡改签名；管理员重置→旧 Token 失效→强制改密门禁→改密→新密码恢复与 DB 字段；停用后 401 且重新启用仍需重登；PC Session+CSRF 不回归与双链隔离（App Bearer 访问 `/api/v1/me`、`/admin/users`、`/growth/teacher/templates` 均 403）。
- 新增 `AppGrowthDisabledTest`（1 项）：`GROWTH_ENABLED=false` 时登录/`/me` 可用、status 返回 `enabled=false`、其余训练接口 403 `GROWTH_DISABLED`。
- 定向：`.\mvnw.cmd -B "-Dtest=AppIntegrationTest,AppGrowthDisabledTest" "-DargLine=-Djdk.attach.allowAttachSelf=true" test` → 22:18 与 23:2x 复核 **11/11 通过**。
- 全量：`.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test`（23:27～23:29）→ **32 个测试类 / 249 项通过**，0 失败/错误/跳过，`BUILD SUCCESS`，总耗时 2:18；Flyway 在 `health_check_test` clean+migrate 至 V27（含 V26），`AppIntegrationTest` 10/10、`AppGrowthDisabledTest` 1/1。（此前 21:48 全量 31 类 242 项亦通过；随后并行会话新增 V27 与测试，故最终为 32/249。日志 `_work/backend-full-final.log`。）
- 打包：`.\mvnw.cmd -B -DskipTests package` 在 23:29 直接执行失败——运行中的 18080 演示后端占用 `target/health-check-backend-1.0.0.jar` 无法重命名（环境锁，非构建错误）；以相同源码/pom 在隔离副本执行 `package` → **退出码 0，BUILD SUCCESS**，生成可执行 jar（34,987,487 字节）；21:52 曾在主 target 成功打包（当前 18080 运行该 jar，早于 22:18 的 `AppBearerOnWebFilter` 最终改动，故最终代码以隔离副本打包验证）。**待 18080 重启后重新在主 target 打包以更新运行态。**
- 移动端与真实后端冒烟：见本节 `2026-12-29 22:15～22:17 APP-01 一期移动端（mobile/）H5 真实后端端到端验收` 与 `test-record.md` 同节；lead 另在隔离库 `health_check_app01`/临时后端 `18085` 独立复核同一 H5 流程（7 步全 ok、打卡落库 DONE/20/RPE 5、无失败请求；验证后删除临时库/停服务，未写开发库）。

**文档同步**：`docs/api.md` 新增 §18（`/api/v1/app/**` 契约、错误码、强制改密/停用/跨链语义）；`docs/database.md` 顶部补 V23/V26 与 `app_refresh_tokens`；`docs/APP-01...md` 状态与 22:17 补记；`docs/需求实现文档.md` 顶部 APP-01/V26 条目与 §2.4/§2.7；`mobile/README.md`（环境变量、运行/构建、页面、request 轮换、验证与未验证项）；`docs/evidence/app-01-mobile-20261229/`（脚本、results、9 截图、清理与独立复核说明）。

**边界/未完成**：普通用户开放二期/`app_users`/公开内容、微信/短信/邮箱验证码登录、教师/管理端小程序均未实现；未接真实微信开发者工具/真机/HTTPS 合法域名；限流为单实例内存计数；Access Token 为 HMAC 自定义签名（未引入 JWT 依赖）；`APP_AUTH_TOKEN_SECRET` 生产必须配置；强制改密/未授权/冲突/弱网分支未逐项在真实浏览器触发（由集成测试与 mock 契约自检覆盖）。

---

### 2026-12-29 23:38 小析「任意位置拖拽/位置记忆 + 主动问候气泡 + 一键心情」交互增强（与并行会话合并，未提交）

按用户“小析悬浮助手交互体验”要求，在并行会话已完成的边栏收起态、30 秒自动收起、对话问答与四态透明 PNG 头像基础上，补齐并回归“任意位置拖拽 + 位置记忆 + 主动问候 + 一键心情”：

**本轮改动文件**
- `frontend/src/utils/assistant.ts`：新增位置边界钳制 `clampAssistantPosition`、边缘吸附 `snapAssistantPosition`（阈值 28px）、`localStorage` 读写（`xiaoxi.fab.position.v1`）、当日免打扰（`xiaoxi.greeting.dndDate.v1`）与主动问候文案 `buildAssistantProactiveGreeting`（时段/待打卡/天气/不适/日常关怀）。
- `frontend/src/components/XiaoXiAssistant.vue`：收起态默认为贴右侧半透明小气泡，支持鼠标/触摸拖动到任意位置；位移 `< 5px` 视为点击、`>= 5px` 视为拖拽且松手不误弹面板；松手边缘吸附 + 视口钳制，位置持久化并在刷新/重启与 `resize` 时恢复/重新钳制；主动问候气泡 5 秒自动收起、悬停暂停、点击展开、关闭/今日免打扰；选择心情标签即自动生成状态参考（沿用后端 `/ext/assistant/mood-hint`，请求失败回退本地温和模板并保留“AI生成 · 状态相关性参考，不构成医疗或心理诊断”）；与并行对话问答、自动收起、四态 PNG 头像合并。
- `frontend/src/components/__tests__/XiaoXiAssistant.test.ts`：调整/新增拖拽与点击阈值、位置记忆、视口缩放钳制、问候气泡 5 秒倒计时与悬停暂停、关闭/今日免打扰、一键心情与本地回退等用例（当前组件测试 25 项）。
- `frontend/src/utils/__tests__/assistantPosition.test.ts`：新增位置钳制/边缘吸附/位置读写/主动问候文案/今日免打扰 6 项。
- `docs/progress.md`：本记录。

**验证（实跑，2026-12-29 23:35～23:39）**
- `npm run typecheck` 等价脚本（内置 Node + pnpm）：退出码 **0**。
- `npm test` 等价脚本：退出码 **0**，**60 文件 / 444 项全部通过**。
- `npm run build`：退出码 **0**，**2462 modules**，13.82 s。
- 无头 Edge（真实登录 `student_a`，390×844）**16/16 通过**：无横向溢出；胶囊与问候气泡均在视口内且互不遮挡；拖拽后位置更新、写入 `localStorage`、松手不误弹面板、问候气泡让位；点击可展开面板且面板在视口内、含 AI 非诊断声明；刷新后恢复拖拽位置；无未预期控制台错误（`.runtime/xiaoxi-drag/check.mjs`、`result.json`、`390-initial.png`、`390-after-drag.png`、`390-panel.png`、`390-reload.png`）。
- 说明：当前环境 PATH 无 `npm`，以上使用仓库内置 Node + pnpm 执行同一 `package.json` 脚本；未修改后端/迁移，后端基线与 `/ext/assistant/chat` 以并行会话 249 项全量记录为准；18080 运行 JAR 早于 chat 接口，真实浏览器实时对话未触发；本机无 Rust 工具链，未做 Tauri 真机验证；未调用真实模型/高德；本条目对应的拖拽/问候/一键心情收口改动仍在工作区未提交、未推送（并行会话已于 23:21 生成基线提交 `baf2552`）。

### 2026-12-29 23:42 小析四态 PNG 接入验收补强（未提交）

- **素材终检**：四张 PNG 均为 512×512 RGBA，主体等比居中且上下各留 31px（6.05%）安全边距，上下总高 450px；四角与四边 alpha=0，无主体内部透明孔洞；`idle/happy/remind/rest` 分别为 183052 / 186216 / 176577 / 181428 字节，`desktop/public/assistant/` 与 `frontend/public/static/assistant/` 字节一致。深/浅底合成预览确认白外套、白鞋、眼白、发带心率折线与平板高光完整，淡绿光晕/星光/雨滴残留已清理，无明显白边。
- **`frontend/src/components/XiaoXiMascot.vue`**：图片 `object-fit: contain`、禁止拖拽/选中；`@error` 回退文字徽章「小析」，切换状态后自动重试；状态空值归一化为 `idle`；待机 3s 上下浮动（0 → -3px），`happy` 切换仅弹跳一次（0.65s），`remind`/`rest` 静止；`prefers-reduced-motion` 下禁用动画；深色模式仅保留 1px 极轻轮廓。
- **`frontend/src/utils/assistant.ts` / `XiaoXiAssistant.vue`**：新增共享四态资源映射与 `preloadAssistantMascots()`（挂载时预加载 4 张 PNG、不重复创建 `Image`）；快捷胶囊文案对齐「今天适合户外跑吗？」；快捷回复与对话回复均展示「AI生成 · 仅供参考，不构成医疗或心理诊断」。
- **验证**：定向 3 文件 / 48 项通过；全量 `npm test -- --run` **60 文件 / 444 项全部通过（exit 0）**；`npm run typecheck` exit 0；`npm run build` exit 0；无头 Edge 实测 `student_a` 1440×900 与 390×844 共 16/16 项通过（页面横向溢出为 0、面板在视口内、4 张 PNG 预加载命中、快捷胶囊文案与首条问候正确、对话免责声明正确；控制台仅登录前初始 `/me` 的预期 401）。

### 2026-12-29 23:42 小析 Q 版四态透明 PNG 精修裁剪与全端头像替换（精修版，未提交）

按用户要求对 Q 版 2×2 四态源图做高精度透明底裁剪，并无缝替换 Web 端与桌面端「小析」悬浮球、气泡及对话头像（与并行会话的拖拽/问候/对话改动合并保留）。

**精修裁剪（Python 3.13 + Pillow）**
- 脚本 `.runtime/crop_xiaoxi_sprites.py` 重写：2×2 等分；从四边 4 连通 BFS 泛洪仅移除与外部连通的近白背景（`WHITE_MIN=242`、中性色容差 `NEUTRAL_SPREAD_MAX=14`），不采用全局阈值，保留白衣、眼白、鞋与发带心率徽章；1px 边缘像素按白底混合反算 alpha 与前景色去白边，向内 `GaussianBlur(0.6)` 羽化（`alpha<0.02` 归零、核心前景强制 255），透明像素 RGB 填浅底 `(246,247,247)` 防缩放渗边；按 `alpha>8` 的 bbox 裁剪后，以预乘 alpha + LANCZOS 缩放到 450px 内容区并居中放入 512×512 透明画布（四周约 6% 安全边距），`optimize=True, compress_level=9` 导出，并复制到 `desktop/public/assistant/`。
- 输出：`frontend/public/static/assistant/xiaoxi-{idle,happy,remind,rest}.png`，同步 `desktop/public/assistant/`；4 张前后端副本 SHA-256 完全一致，均为 512×512 RGBA，四角 alpha=0。

| 状态 | 裁剪 bbox | 内容缩放 | 边距 L/R/T/B | 透明/不透明占比 | 不透明近白像素 | 文件字节 | SHA-256 前 12 位 |
|---|---|---|---|---|---|---|---|
| idle | (149,75,381,473) | 232×398 → 262×450 | 125/125/31/31 | 0.707 / 0.267 | 6092 | 183052 | `3fef5e3c8b91` |
| happy | (116,76,370,472) | 254×396 → 289×450 | 111/112/31/31 | 0.702 / 0.271 | 6619 | 186216 | `4a2b01867389` |
| remind | (149,65,374,461) | 225×396 → 256×450 | 128/128/31/31 | 0.712 / 0.263 | 3283 | 176577 | `07c137da56ca` |
| rest | (108,35,412,461) | 304×426 → 321×450 | 95/96/31/31 | 0.700 / 0.274 | 3747 | 181428 | `ca7a556fe7f4` |

- 半透明边缘复核（`.runtime/verify_xiaoxi_png.py`）：idle/happy/remind/rest 的 semi 像素分别为 6872/6885/6517/6947，其中 `min>=242` 的偏白半透明边缘仅 195/144/177/92；脚本报告的 4 连通内部透明像素 792/809/832/881 为发丝、手臂、腿脚间窄背景空隙与抗锯齿噪点，非衣物/眼白抠穿；已目视 `.runtime/xiaoxi-cutout-dark-preview.png`、`.runtime/xiaoxi-cutout-light-preview.png` 与 4× 放大深松绿底边缘图 `.runtime/xiaoxi-edge-zoom-dark.png`，白衣、眼白、发带心率徽章、平板高光与鞋完整，深底无明显白毛边。

**Web 端**
- `frontend/src/utils/assistant.ts`：新增 `normalizeAssistantMascotState`、`resolveAssistantMascotState`（支持 `null/undefined/非法值` 回退 `idle`；优先级：戳一戳反馈 > 心情标签预览 > 不适/雨雪雷降温/≤10℃ → rest、状态参考疲惫/焦虑 → rest 其它 → happy > 周完成率 100% → happy > 今日课次/未读通知/置顶周报 → remind > 晴好或悬停 → happy > idle）、`ASSISTANT_MASCOT_ASSETS` 与幂等 `preloadAssistantMascots`。
- `frontend/src/components/XiaoXiMascot.vue`：`state` 支持 `null` 并归一化；保留 `object-fit: contain`、`draggable="false"`、`@dragstart.prevent`、`user-select: none`；图片失败 `@error` 回退文字徽章「小析」；深色轮廓规则修正为 `:global(html.dark .xiaoxi-mascot__img)`（避免 scoped CSS 误编译到 `html.dark`），实测仅对图片应用 `drop-shadow(rgba(233, 241, 239, 0.34) 0 0 1px)`。
- `frontend/src/components/XiaoXiAssistant.vue`：悬浮球、问候气泡、面板标题、戳一戳气泡、对话助手消息与思考中头像统一由 `XiaoXiMascot` + `mascotState` 驱动；组件挂载调用 `preloadAssistantMascots()`；保留拖拽/边界钳制/位置记忆/5px 点击阈值。并行会话同时加入位置记忆、主动问候、自动收起与对话问答等，已合并保留。
- 测试：`frontend/src/utils/__tests__/assistant.test.ts` 16 项、`frontend/src/components/__tests__/XiaoXiMascot.test.ts` 7 项（含 null→idle、失败回退、预加载幂等）、`frontend/src/components/__tests__/XiaoXiAssistant.test.ts` 25 项（并入并行用例）；定向 5 文件 55+ 项通过，全量 60 文件 / 444 项通过。

**桌面端**
- `desktop/src/utils/mascot.ts` 重写：`MASCOT_ASSETS`（`/assistant/xiaoxi-*.png`）、`preloadMascotAssets`、`normalizeMascotState`、`resolveMascotState`、`mascotAsset`；`desktop/src/App.vue` 改用状态映射并在挂载预加载；`desktop/src/components/FloatingBall.vue` 与 `desktop/src/styles/global.css` 保留 PNG 头像/`object-fit` 并在深色偏好下加 1px 轻柔 `drop-shadow`；`desktop/src/components/LoginPanel.vue` 继续使用 PNG + state。

**验证（实跑 2026-12-29 23:31～23:42）**
- Web `npm run typecheck` exit 0；`npm test` **60 文件 / 444 项全部通过**（130.63s）；`npm run build` exit 0（25.83s，dist/static/assistant 4 张 PNG 字节与源一致）；日志 `.runtime/xiaoxi-refined-typecheck.log`、`.runtime/xiaoxi-refined-test.log`、`.runtime/xiaoxi-refined-build.log`。
- 桌面端 `npm run typecheck` exit 0；`npm run build` exit 0（Vite 6.4.6，40 modules，2.35s，仅 `@tauri-apps/api/event.js` 动态/静态混合导入提示）；本机无 `cargo`，未运行 `tauri build`。
- 真实浏览器（Playwright Core + Edge headless，真实登录 `student_a`，1440×900 与 390×844）：页面横向溢出 `overflowX=0`、面板 `scrollWidth-clientWidth=0`；1440 面板 390×680 在视口内，390 面板 366px 宽 left=12/right=378 无溢出；悬浮球/问候气泡/面板标题/对话空态头像均加载 512×512 PNG、`object-fit=contain`、`draggable=false`；4 个 PNG 请求全部 200（idle/happy/remind/rest）；戳一戳气泡头像切到 happy；选择「轻松」→ happy、「疲惫」→ rest；`html.dark` 下图片计算样式为 `drop-shadow(rgba(233, 241, 239, 0.34) 0px 0px 1px)`；日志 `.runtime/xiaoxi-final-browser.log`、`.runtime/xiaoxi-final-avatar.log`，截图 `.runtime/xiaoxi-png-{1440,390}-{greeting,panel,chat}.png` 已目视复核。
- 说明：18080 运行 JAR 早于 `/api/v1/ext/assistant/chat`，真实浏览器点击聊天快捷问题返回 404；聊天头像本次通过空态头像 DOM、戳一戳气泡与单测核验，未改后端、未重启后端；未修改 Flyway 迁移与后端测试基线。

## 2026-12-29 23:25–23:50 小析助手：右侧停靠抽屉 + 30 秒空闲自动收起

- 问题：小析面板停在页面中部遮挡/压缩主内容（用户反馈“页面部分空间会被压缩”）。
- 改动（仅前端）：
  - `frontend/src/components/XiaoXiAssistant.vue`：面板改为贴视口右侧的浮层抽屉（`right: 0`、顶栏下沿起、宽 `min(400px, 92vw)`、高锁定为顶栏以下剩余高度），不改变主内容宽度；收起态为 56px 半透明（`opacity: 0.55`，悬停/聚焦恢复 1）侧边气泡，默认停靠右侧垂直中部并保留拖动/位置记忆；新增 30 秒无交互自动收起，面板内交互重置计时，输入框有草稿或对话请求进行中暂停计时，自动收起保留对话与表单状态。
  - `frontend/src/utils/assistant.ts`：新增 `ASSISTANT_AUTO_COLLAPSE_MS = 30_000`、`ASSISTANT_DOCK_BREAKPOINT = 1280`。
  - `frontend/src/layouts/AppLayout.vue`：补注释说明抽屉为浮层、不参与主内容布局。
  - 测试：`XiaoXiAssistant.test.ts` 更新停靠/气泡断言并新增 30 秒自动收起、交互重置、草稿暂停、请求中暂停等用例。
- 验证：`XiaoXiAssistant.test.ts` 25 项 + `assistantPosition.test.ts` 6 项通过；`vue-tsc --noEmit` exit 0；`vite build --outDir .tmp-build/xiaoxi-dock` exit 0；真实浏览器（5173 前端 + 本地后端，student_a）1440×900 / 1280×800 / 390×844 验证面板 400×844 贴右、`.main` 宽度不变、无横向溢出、29 秒仍展开 / 31.5 秒自动收起、草稿期间不收起，`pageerror=0`。证据：`docs/evidence/xiaoxi-dock-20261229/`（README、result.json、4 张截图），脚本 `tests/e2e/xiaoxi_dock_verify.mjs`。

### 2026-12-29 23:48 小析示例问题 2×2 等宽排版调整（未提交）

- `frontend/src/components/XiaoXiAssistant.vue`：`.xiaoxi-quick` 与 `.xiaoxi-chat__quick` 统一改为 `grid-template-columns: repeat(2, minmax(0, 1fr))` 两列等宽网格，按钮 `width: 100%`、居中单行、`min-height: 30px`，极窄时省略并加 `title` 悬停完整文案；解决对话问答示例问题 3+1 换行孤立的问题，也不引入横向滚动条。
- 实测：无头 Edge 登录 `student_a`，1440×900 与 390×844 下欢迎快捷提问与对话示例问题均稳定 2 行×2 列、等宽、无文字截断、无横向溢出；小析组件测试 25 项通过、`npm run typecheck` exit 0、`npm run build` exit 0。

### 2026-12-29 23:53 小析问题栏输入框增加上下缩放条（未提交）

- `frontend/src/components/XiaoXiAssistant.vue`：对话问答输入区新增 `.xiaoxi-chat__resize` 顶部横向缩放条（居中胶囊握把、`cursor: ns-resize`、`touch-action: none`），替换原生 `resize: vertical` 角标（`resize: none; overflow-y: auto`）；支持鼠标/触屏上下拖动调整高度，范围 34px（单行，可完整容纳一行文字）～132px，默认 44px；双击在单行与默认高度间切换；键盘可聚焦缩放条后用 `ArrowUp/ArrowDown`（步进 8px）、`Home`（单行）、`End`（最大）调整，并带 `role="separator"` 与 `aria-valuemin/max/now`。面板高度固定、上方消息滚动区自适应压缩，不会把面板撑出视口。
- 测试：`frontend/src/components/__tests__/XiaoXiAssistant.test.ts` 新增缩放条用例（默认高度、向下钳制 34px、向上钳制 132px、拖拽结束态、键盘步进、双击收起/恢复），定向 26 项通过。
- 实测（2026-12-29 23:53～23:56）：`npm run typecheck` exit 0；`npm run build` exit 0（16.86s）；无头 Edge 真实登录 `student_a` 在 1440×900 与 390×844 实测 28/28 项通过（初始 44px、拖到底 34px 单行可容纳 19.2px 行高、向上钳到 132px、双击/键盘切换、消息区保留、面板在视口内、页面横向溢出 0，`pageerror=0`、控制台无异常），截图 `verify-resize-{min,final}-{1440,390}.png`（agent workspace）。

## 2026-12-29 23:52–23:58 小析下方对话栏：拖拽调整输入区高度

- 需求：把“拖拽分隔条调大小”的交互同样用到小析面板下方「对话问答」输入区。
- 改动（仅前端，`frontend/src/components/XiaoXiAssistant.vue`）：输入表单顶部新增横向拖拽条 `.xiaoxi-chat__resize`（`role=separator`、`aria-orientation=horizontal`、`cursor: ns-resize`，中间 36×4 握柄），上下拖动按 `startHeight + (startY - clientY)` 调整输入框高度并钳制 34–132px（默认 44px）；支持 `ArrowUp/ArrowDown` ±8px、`Home` 最小、`End` 最大、双击在单行/默认间切换；拖拽同时重置 30 秒空闲收起计时。
- 验证：`XiaoXiAssistant.test.ts` **26 项通过**；`vue-tsc --noEmit` exit 0；真实浏览器（5173、student_a、1440×900）实测初始 44 → 上拖 50px 得 94 → 上限 132 → 下限 34 → 双击 44 → 键盘 ArrowUp 52，`pageerror=0`。证据：`docs/evidence/xiaoxi-chat-resize-20261229/`（README、result.json、截图），脚本 `tests/e2e/xiaoxi_chat_resize_verify.mjs`。

### 2026-12-29 23:59 小析「对话问答常驻底部」需求分析、同类案例调研与实现（UI-ASSIST-DOCK-01，未提交）

**需求**：用户要求「对话问答应该常驻于底部，不应该随着滚动条滚动，主功能还是通过对话了解事情的」，并要求先判断可行性、从网络检索相同案例写入需求文档，再执行落地。

**可行性与调研**：判定可行——纯前端 Flex 布局改造，不改后端接口/数据库/权限/安全边界、不新增依赖、不改对话历史仅内存口径。网络检索 6 个同类案例（掘金《AI聊天界面的布局细节和打字跟随方法》、Hey Ditto ChatGPT scroll/sticky composer、ServiceTitan Anvil2 ChatLayout「Stick to Bottom」、Juspay SUI Chat、Vercel v0 iOS composer inset、Once UI Chat）形成结论：主流模式为「内容区滚动 + 输入区固定在容器底部」且要求父容器有确定高度；详见 `docs/小析对话常驻底部_需求与验收文档.md`（UI-ASSIST-DOCK-01，v1.1）。

**实现（`frontend/src/components/XiaoXiAssistant.vue`，与并行会话改动合并）**：
- 收口为「单一滚动容器 + 底部固定输入区」：`.xiaoxi-panel__body` 为唯一滚动区（`flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable`），依次放欢迎/天气/今日概览/状态参考/快捷入口，末尾接 `.xiaoxi-chat__stream`（消息流 `.xiaoxi-chat__messages` 或空态气泡 `.xiaoxi-chat__empty`，`overflow: visible`，不再有第二重滚动条）。
- `.xiaoxi-chat.xiaoxi-chat--docked` 为面板直接子元素，位于滚动区之后、页脚之前，`flex: 0 0 auto`、不透明 `var(--color-bg-surface)` 背景 + 顶部边框/轻投影；含标题行（对话问答 · 最近 8 轮 · 清空会话）、4 个快捷推荐问题（2×2 等宽网格，`title` 提示）、错误重试、输入表单（并行会话已加可拖动缩放条调整输入框高度）与提示语，均 `flex: none`。
- `scrollChatToBottom()` 改为滚动 `panelScrollRef` 外层滚动区：发送/回复到达后把最新消息带到输入区上方；用户上滚回看历史不被强制拉回，输入区坐标始终不变。
- 「清空会话」由表单底部移到标题行（禁用条件不变）；原引导段落改为滚动区末尾空态气泡（隐私说明：只结合本人脱敏摘要、不发送姓名/学号/证件号）。
- 不改聊天发送/历史截取 16 条（模型 8 轮）/错误重试/迟到响应忽略/安全词/免责声明等既有行为；兼容并行会话的右侧停靠、可拖动收起态小气泡、30 秒空闲自动收起、四态 PNG 头像。

**验证（实跑，被测源码 2026-12-29 23:52:36 版本）**：
- 定向 `frontend/src/components/__tests__/XiaoXiAssistant.test.ts`：**26 项通过**（含「对话输入区固定在面板底部：消息与信息卡片同处单滚动区，未开聊时展示隐私说明」）。
- 前端 `npx vue-tsc --noEmit` exit 0；`npx vitest run --maxWorkers=2` **60 文件 / 445 项全部通过**（257.70s）；`npx vite build --outDir ../.runtime/xiaoxi-chat-dock/build --emptyOutDir` exit 0（16.64s）。日志 `.runtime/xiaoxi-chat-dock/{typecheck-final,vitest-final,build-final}.log`。
- 无头 Edge（Playwright Core + 真实登录 `student_a`，1440×900 与 390×844，`/api/v1/ext/assistant/chat` 走浏览器 route 夹具返回 6 倍长文本，其余接口走真实 5173/18080）：**32/32 项通过**——底部输入区是面板直接子元素且 `overflow: visible`；滚动区 `overflow-y: auto` 且可滚动；滚到中段/底部与回看历史时输入区/表单/输入框坐标位移 0px；4 个快捷问题 2×2 完整落在输入区内；未开聊时空态/隐私说明位于滚动区；发送后消息进入滚动区末尾、`body.scrollTop` 增大且最后一条气泡底边 ≤ 输入区顶边、输入区不动；面板与页面无横向溢出、无 pageerror/未预期 console error。脚本与证据 `.runtime/xiaoxi-chat-dock/check.mjs`、`result.json`、`docs/evidence/xiaoxi-chat-dock-20261229/`（8 张截图 + README）。

**未验证/边界**：200% 缩放、读屏与深色主题人工目视；18080 运行 JAR 早于 `/chat` 接口，浏览器实测未触发真实模型/高德链路（以 `ExtAssistantIntegrationTest` 8/8 为准）；未改后端/迁移/桌面端；未执行 git commit/push。

### 2026-12-29 23:40～23:59 小析助手：右侧浮层抽屉 + 单滚动容器 + 快捷问题与主内容不挤压（未提交）

按用户反馈修复小析面板打开后压缩主内容、天气卡片裁切、快捷问题横向滚动条与双滚动条问题；与并行会话的 2×2 快捷问题、输入区缩放条、30 秒自动收起同组件改动合并保留。**仅改前端布局/样式/测试，未改后端接口、AI 响应逻辑、权限或数据库；未提交/推送。**

- `frontend/src/layouts/AppLayout.vue`：移除 `body.assistant-docked-open .main { padding-right: 414px }` 与 `--assistant-dock-w` 让宽规则；`.main` 过渡只保留 `margin-left`，并注明小析为浮层、不参与主内容布局。
- `frontend/src/components/XiaoXiAssistant.vue`：`.xiaoxi-panel` 改为右侧浮层抽屉（`top: var(--header-offset)` 对齐顶栏 56px、`right: 0`、`bottom: 0`、宽 `min(400px, 92vw)`、高 `calc(100dvh - var(--header-offset))`、`overflow: hidden`，左侧阴影/左圆角）；对话消息流与空态移入 `.xiaoxi-panel__body` 末尾 `.xiaoxi-chat__stream`，`.xiaoxi-panel__body` 成为唯一滚动容器（`flex: 1 1 auto; min-height: 0; overflow-y: auto`）；`.xiaoxi-chat--docked` 固定底部（`flex: 0 0 auto; overflow: visible`），消息列表取消 `max-height` 与独立滚动；`scrollChatToBottom()` 改滚 `panelScrollRef`；快捷推荐问题为 2×2 等宽网格、无横向滚动/截断；悬浮球仍 56px 圆形，悬停/聚焦显示 `::after`“小析”浮签（`opacity 0→1`，不占静态 pill 宽），`title="小析 · 点击打开，拖动移动"`；抽屉过渡改为自右滑入。
- `frontend/src/views/student/StudentGrowthReviews.vue`：事实卡片保持 `grid-template-columns: repeat(auto-fit, minmax(min(215px, 100%), 1fr))`；`.fact-card` 增加 `min-width: 0`，标题/正文 `overflow-wrap: anywhere`，窄视口不破坏卡片对齐。
- `frontend/src/components/__tests__/XiaoXiAssistant.test.ts`：更新“对话输入区固定在面板底部”用例为单滚动结构（消息/空态在 `.xiaoxi-panel__body` 内、输入区在面板直接子节点 `.xiaoxi-chat--docked` 内且不含消息/空态）。
- 验证（实跑）：`XiaoXiAssistant.test.ts` 26 + `XiaoXiMascot.test.ts` 7 + `assistant.test.ts` 16 = **3 文件 / 49 项通过**（exit 0）；`vue-tsc --noEmit` exit 0；`vite build --outDir ../.runtime/xiaoxi-overlay-build --emptyOutDir` exit 0（10.83s）；无头 Edge 4 视口验收（`tests/e2e/xiaoxi_overlay_verify.mjs`，exit 0）——开/关面板 `.main` 宽 1664/1184/1024/390 不变、`padding-right=0`、事实卡片列数 5/5/4/1 与宽度不变、表格 rect 不变；面板 rect 400×1024/844/664 与 358.8×788 贴右且高度=视口−56；唯一滚动容器为 `.xiaoxi-panel__body`，无隐藏裁剪；天气卡片 `scrollH==clientH`；快捷问题 2×2、无截断/无横向滚动；输入表单在 1280×720 与 1920×1080 均完整可见（底边 654.5/720、1014.5/1080）；聊天后消息进入单滚动区并滚到底（`scrollTop=scrollHeight−clientHeight`）；FAB tooltip `0→1`；无 pageerror/横向溢出。证据：`docs/evidence/xiaoxi-overlay-20261229/`（README、`result.json`、6 张截图）。
- 边界：仅无头 Edge（Chromium）与 4 视口；未做 Firefox/Safari/真机/触屏拖动；当前环境无法读取截图做视觉像素检查（以 DOM 几何、计算样式、滚动容器数量与截图文件为准）；18080 为较早构建（`/api/v1/ext/assistant/chat` 404），聊天布局用浏览器 route 夹具验证；未执行 git commit/push。

## 2026-12-30 00:00–00:12 更正：小析对话问答容器可拖拽调高，输入框默认单行按字数自动增高

- 更正上一版：拖拽条改作用在底部「对话问答」容器整块 `.xiaoxi-chat--docked`（顶部压边 16px 拖拽条，`role=separator`、`cursor: row-resize`）；高度默认 320px，范围 260px～动态最大值（封顶 560px，顶部信息区至少保留 120px），支持上下拖动、`ArrowUp/ArrowDown` ±16px、`Home/End`、双击恢复默认，并用 `localStorage['xiaoxi.chat.dockHeight.v1']` 记忆；拖动时 `body.xiaoxi-chat-resizing`（row-resize 光标、禁选中）。
- 对话消息/空态从上方 `.xiaoxi-panel__body` 移回容器内 `.xiaoxi-chat__stream`（flex:1 独立滚动，发送时滚动该区），上方只留信息卡片。
- 输入框去掉手动拖拽和固定高度：`rows="1"`，监听 `chatDraft` 用 `scrollHeight` 自动增高 34–132px，超上限改框内滚动，清空/发送后恢复单行。
- 验证：`XiaoXiAssistant.test.ts` **27 项通过**；`vue-tsc --noEmit` exit 0；`vite build --outDir .tmp-build/xiaoxi-chat-dock` exit 0；真实浏览器（1440×900、student_a）实测容器 320→上拖 80px 得 400→上限 560→下限 260→双击 320→键盘 336（已记忆），输入框 34→长文 132（overflow auto）→清空 34，`pageerror=0`。证据：`docs/evidence/xiaoxi-chat-resize-20261229/`，脚本 `tests/e2e/xiaoxi_chat_resize_verify.mjs`。

## 2026-12-30 00:08–00:18 小析对话问答容器：默认紧凑 + 有对话自动弹开 + 收缩隐藏快捷问题

- 高度规则调整（`frontend/src/components/XiaoXiAssistant.vue`）：默认 **232px** 紧凑（标题+快捷问题+单行输入框+提示；无对话时不渲染消息区）；首次提问（`hasConversation` true）自动弹开到 **360px** 并显示容器内 `.xiaoxi-chat__stream` 消息滚动区；「清空会话」后自动回到 232px；最小 132px、最大动态（封顶 560px，顶部信息区至少留 120px）。
- 收缩到 **<210px** 进入 `.xiaoxi-chat--compact`：隐藏快捷推荐问题与提示语，只保留标题 + 对话输入框（快捷问题可被隐藏压缩）；仍有对话时保留消息滚动区。顶部拖拽条、`ArrowUp/ArrowDown` ±16px、`Home/End`、双击恢复 232px、`localStorage['xiaoxi.chat.dockHeight.v1']` 记忆保持不变。
- 输入框仍为 `rows="1"` 单行并按字数用 `scrollHeight` 自动增高 34–132px（超限框内滚动，清空/发送后恢复单行）。
- 验证：`XiaoXiAssistant.test.ts` **27 项通过**；`vue-tsc --noEmit` exit 0；`vite build --outDir .tmp-build/xiaoxi-chat-dock` exit 0；真实浏览器（1440×900、student_a、聊天接口页面 mock）实测默认 232 紧凑布局、输入 34→132→34、拖拽 232→312→560→132（快捷问题与提示 `display:none`）→双击 232→键盘 248、点击快捷问题自动弹到 360 且 2 条消息渲染、有对话时收缩 132 仍保留消息区与输入框、清空回 232 且快捷问题恢复，`pageerror=0`。证据：`docs/evidence/xiaoxi-chat-resize-20261229/`（README、result.json、4 张截图），脚本 `tests/e2e/xiaoxi_chat_resize_verify.mjs`。

### 2026-12-30 00:19 小析对话区留白与报错溢出的补充修复（UI-ASSIST-CHAT-SPACE，未提交）

**问题**：截图显示「对话问答」容器被拉高或沿用旧版高度记忆（560px）时，空态提示/消息贴顶、下方与快捷问题/输入区之间出现整块空白；404 报错条出现时默认 232px 紧凑高度又会被撑破，提示语压到面板页脚。

**调研与落地方案**（网络检索同类方案）：参考 UGA Online Design System Chat Thread 的空态垂直居中建议、Design Studio UI/UX 的「消息纵向堆叠、最新贴近底部、输入固定在下方」准则、Juspay SUI Chat 的 `messages flex:1` + `message-input-container` 结构，以及 MDN Flexbox 溢出时 auto 边距归零、避免 `justify-content:center` 裁切内容的说明。结合本项目保留「可拖拽调高 + 输入框自动增高」能力：

- `frontend/src/components/XiaoXiAssistant.vue`
  - `.xiaoxi-chat__stream` 改为纵向 flex，`.xiaoxi-chat__messages` 使用 `margin: auto 0 0`（消息少时贴近底部快捷问题/输入区，消息多时超出后从顶部正常滚动、不裁切首条消息）。
  - 新增 `normalizeIdleChatDockHeight()`：无对话打开面板时把旧版遗留的高记忆（如 560px）收回默认紧凑 232px，解决空态贴顶、下方大块留白；发起对话仍按既有规则自动弹到 360px。
  - 新增 `ensureChatDockFitsError()`：报错条出现后按实际内容高度自动撑开容器（实测 1440 下 262px、390 下 279px），提示语不溢出、不压页脚；清空会话无对话时回到 232px。
- `frontend/src/components/__tests__/XiaoXiAssistant.test.ts`：新增旧版 560px 高度记忆收回 232px、发起对话后弹到 360px 的用例（28 项）。

**验证（实跑，2026-12-30 00:14–00:19）**：
- 定向测试 4 文件 57 项全部通过（`XiaoXiAssistant` 28、`XiaoXiMascot` 7、`assistant` 16、`assistantPosition` 6）。
- `npm run typecheck` exit 0；`npm run build` exit 0（19.68s）。
- 无头 Edge（真实登录 `student_a`，`/api/v1/ext/assistant/chat` 页面夹具模拟成功/404）1440×900 与 390×844 共 32 项全部通过：旧 560px 记忆打开收回 232px 且无空白断层；404 时容器自动撑开（262/279px）内容不越界、不压页脚；成功提问弹到 360px 且单轮消息贴底（底部间隙 0–0.5px、距快捷问题 10px）；手动拉高到 560px（390 动态上限 547px）消息仍贴底；4 轮长对话内部滚动到底且回看顶部不裁切；清空回 232px；页面横向溢出 0、`pageerror=0`、无异常控制台错误。截图 `verify-ui-{empty,error,one,tall,many}-{1440,390}.png`（agent workspace）。`docs/progress.md` 与并行会话记录合并保留；未提交/推送。

## 2026-12-30 小析助手布局与 30 秒自动归边

- Web 小析的展开面板和收起悬浮球共用 30 秒空闲计时。拖动期间暂停，松手后重新计时。空闲后保留纵向位置，贴右侧显示 30×56 px 半透明圆角左箭头。点击或按 Enter 可重新打开。面板有草稿或问答请求进行中时继续暂停自动收起。
- 功能卡片按内容排布，上方独立滚动。对话区将拖动高度作为基础高度，报错和草稿按可用空间调整，替代原先仅在报错时测量内容底部的做法。短屏优先保留消息、输入和发送，旋转回竖屏恢复原有高度设置。问答接口 404 时提示服务暂不可用并保留重试。
- 助手定向单测 4 文件 61 项、类型检查、构建均通过。无头 Edge 覆盖桌面、手机竖屏与横屏。真实后端问答返回 HTTP 200、来源 RULE，404 用浏览器夹具复现。原先 18080 旧进程未重启，本轮未更改后端。详见[测试记录](test-record.md)与[局部截图](evidence/xiaoxi-edge-20261230/)。

## 2026-12-30 小析侧边箭头直接拖动

- 修正归边后跳过拖动处理的问题。按住箭头可沿右侧上下移动，纵向位置限制在视口内，横向偏移不会拉出悬浮球。松手保留箭头并记住高度，轻点仍可打开助手。
- 箭头沿用悬浮球的触摸手势控制，拖动不会带动页面。补充快速滑动后浏览器未派发 click 时的轻触处理。保留原有悬浮球自由拖动和 30 秒空闲归边逻辑。
- 新增两项组件回归。最终助手相关 4 文件 64 项、类型检查和构建均通过。无头 Edge 组件页鼠标与模拟触控通过，未做真机验证。

### 2026-12-30 01:20 小析对话面板输入即丝滑弹开
- `frontend/src/components/XiaoXiAssistant.vue`：新增 `chatComposing` / `chatDockActive`，输入框输入文字（草稿非空）即把底部「对话问答」容器从 232px 平滑弹开到 560px，清空草稿且无对话时平滑回落；高度改用显式 `height` 并加 `320ms cubic-bezier(0.22,1,0.36,1)` 过渡，拖拽期间由 `body.xiaoxi-chat-resizing` 禁用过渡；输入中显示与真实回复同格式的头像气泡占位（AI 标识 + 可提问范围说明 + 规则模板来源）（不计消息条数）；紧凑默认高度下 232px 内容不再溢出。
- 同步更新 `frontend/src/components/__tests__/XiaoXiAssistant.test.ts`（44 项通过，含输入展开/清空回落新用例），新增 `tests/e2e/xiaoxi_chat_input_expand_verify.mjs` 与 `docs/evidence/xiaoxi-chat-input-expand-20261230/`（result.json 全部 checks 通过，展开与回落各 15 个平滑中间帧，pageerror=0）。`vue-tsc --noEmit`、`vite build` 均 exit 0。未执行 git commit/push。

### 2026-12-30 01:15～01:30 APP-01 一期移动端角色功能页截图集

按用户“uniapp 端实现情况与各角色功能页图片”要求，基于当前 `mobile/` H5 构建（`VITE_API_BASE_URL=http://127.0.0.1:18080`）与本地后端 18080、Edge headless 390×844（另 1440×900 登录页），真实登录 `student_a` 采集 11 张学生角色功能页截图，并生成角色覆盖说明卡与 5×2 总览图。**角色结论**：uni-app 一期仅实现学生角色（登录/修改密码含强制首次改密/首页/训练授权/计划与日历/训练打卡/打卡记录/我的，共 8 页）；教师、管理员、普通用户、院系教务无小程序端（使用 PC Web；普通用户开放属二期）。证据 `docs/evidence/app-01-mobile-gallery-20261230/`（README、gallery-result.json、force-password-result.json、00-role-coverage.png、00-overview-student-390.png、11 张页面截图）；脚本 `tests/e2e/app01_role_gallery.mjs`、`app01_role_gallery_forced.mjs`。采集期间 13 次 `/api/v1/app/**` 均 200（含打卡提交），页面无 pageerror、无横向溢出；强制改密页通过临时置 `must_change_password=1` 截取后恢复 0；采集产生的 1 条打卡、2 条刷新令牌、3 条 APP 审计已清理，`growth_plans`/`plan_sessions` 未变；采集后已恢复默认 API 根地址（8080）重新构建 H5。未做微信开发者工具/真机；未改业务代码、接口或数据库结构；未提交/推送。

### 2026-12-30 01:33 小析 AI 智能对话工具完善（Web 端，未改 Flyway）

针对小析「快捷摘要使用本地模板、对话无法复制/重答、输入框不支持回车发送」等体验缺口，完成以下前端增强（与并行会话的小析皮肤、输入法组合态、面板自动收起等改动合并保留）：

- **快捷摘要一键 AI 深入回答**：`XiaoXiAssistant.vue` 在本地摘要卡片操作区新增「AI 深入回答」按钮（保留原「去今日计划」等跳转入口 `.xiaoxi-reply__action`）。点击后收起顶部摘要激活态，把该问题送入底部真实的 `/api/v1/ext/assistant/chat` 多轮对话并展示加载、AI 声明与来源标识；本地摘要仍作为快速回答与无网络降级保留。
- **助手回复复制与重新回答**：助手消息底部 `.xiaoxi-chat__meta` 增加「复制」「重新回答」操作。复制优先使用 `navigator.clipboard.writeText`，不可用时回退隐藏 `textarea + execCommand('copy')`，1.6 秒内显示「已复制 / 复制失败」并在清空会话、下一次发送及卸载时清理定时器；「重新回答」仅展示在最新一条助手消息上，先移除该轮问答后以原历史上下文重发，成功后仍保持 1 条用户消息 + 1 条助手消息，失败沿用现有错误区与重试入口；`SAFETY` 安全兜底消息不显示操作按钮。
- **输入框快捷键与输入法保护**：新增 `onChatInputEnter` 与 `@keydown.enter.exact`，实现 `Enter` 发送、`Shift+Enter` 换行，并忽略中文输入法候选阶段（`isComposing` / `keyCode 229`）；textarea 增加 `enterkeyhint="send"`，提示语补充「Enter 发送，Shift+Enter 换行」。与并行新增的 `.xiaoxi-chat__composing` 输入中状态兼容。
- **导入修复**：补齐并行新增的「再次点击今日免打扰可恢复」逻辑所需 `ASSISTANT_GREETING_DND_STORAGE_KEY` 导入，避免 `vue-tsc` TS2304。
- **测试与样式**：`XiaoXiAssistant.test.ts` 新增 4 项用例（快捷摘要送入 AI、复制反馈、最新回复重答不重复用户消息、Enter/Shift+Enter/输入法保护）；`XiaoXiAssistant.vue` 增加 `.xiaoxi-reply__actions`、`.xiaoxi-reply__ai-btn`、`.xiaoxi-chat__meta` 弹性布局及 `.xiaoxi-chat__msg-action` 样式。

**实测（2026-12-30 01:04～01:31）**
- 定向测试：`XiaoXiAssistant.test.ts`、`XiaoXiMascot.test.ts`、`assistant.test.ts` 共 **78 项全部通过**（其中 `XiaoXiAssistant.test.ts` 49 项）；`npm run typecheck` 退出码 0（01:31）。
- 真实浏览器（Playwright Core + Edge headless，后端 18080 已重启并接入 `glm-5.3-flash`，登录 `student_a`）：快捷摘要点「AI 深入回答」后本地卡片收起，加载态 → 真实模型回复（`source=MODEL`）；点击复制后按钮变「已复制」且剪贴板内容与回复正文一致；点击「重新回答」后仍为 1 条用户消息 + 1 条助手消息且返回新回答；输入框按 `Shift+Enter` 产生换行、按 `Enter` 发送第二轮并成功返回；1440×900 与 390×844 视口页面/面板横向溢出均为 0，无 `pageerror`。证据：`.runtime/xiaoxi-ai-enhance.log`、`.runtime/xiaoxi-ai-enhance-desktop.png`、`.runtime/xiaoxi-ai-enhance-mobile.png`。
- 说明：01:27 全量 `npm test` 中 60/64 文件通过（506/512），6 项失败位于并行会话当时正在修改的 `AdminExtModelConsoleFlags` / `NotificationCenter` / `StudentHistory` / `TeacherBatchAppeals` 用例，小析相关 3 个测试文件全部通过；01:34 复跑 `npm run build` 退出码 0（`vue-tsc --noEmit` 与 Vite 构建通过，dist 产物已更新）；01:36 复跑受并行改动影响的 4 个测试文件，`AdminExtModelConsoleFlags` / `TeacherBatchAppeals` 已恢复，`NotificationCenter` / `StudentHistory` 仍有 2 项并行 queryState 适配失败，与小析无关。本轮未修改后端代码、Flyway 迁移与后端测试基线。


## 2026-12-30 01:05～01:40 全系统页面操作巡检与修复（未提交）

- 以真实浏览器（Edge headless，本地 5173/18080）逐角色操作公开页（login/register/forgot/403/404）、admin/teacher1/student_a 及临时注册的 GENERAL_USER/ACADEMIC_AFFAIRS 共 56 条路由状态（1440 浅/深 + 390 浅），覆盖全部页签、新建/编辑/查看/确认类弹窗与抽屉、注册/找回/登录表单校验、管理员重置密码+强制改密闭环、角色越权、小析助手（开关/快捷提问/模拟对话/清空/键盘调高）、主题/搜索/公告弹层/账户菜单/侧栏折叠/移动抽屉/PageHelpTip。证据：`docs/evidence/ui-check-20261230/README.md` 及各 report JSON/截图。
- 修复：`AppLayout.vue` 侧栏 `.sidebar__role`（gap 6 / padding 8 / role-code 84）解决新角色「普通用户端工作区」「院系教务端工作区」截断；≤768px `.topbar__crumb > span` 改单行省略，修复长眉题折行导致顶栏三行溢出；`GeneralHome.vue` 账号安全提示语病修正（该页后续由并行会话继续重构）。另修正并行新增 `AppLayoutAssistantStatus.test.ts` 一处测试类型标注使 typecheck 通过。
- 验证：`npm run typecheck` 通过；`vitest run AppLayoutSidebarGroups/AppLayoutAccountMenu/AppLayoutNotifications` 3 文件 23 项通过；`AppLayoutAssistantStatus` 4 项通过。临时注册账号、重置密码记录、误克隆的 GB_2014 草稿规则与误启用的 e2e 账号均已清理恢复（规则恢复 3 条，id15 停用）。
- 未解决/边界：模型控制台新增「小析助手」页签在当前 18080 旧 JAR（00:57）下请求 `/api/v1/ext/admin/assistant/config` 404，需并行会话重建重启后端后复验；未运行完整后端/前端全量测试与空库 E2E；未改后端/迁移/接口。

### 2026-12-30 01:42 小析对话问答三级形变小改（默认只留输入框、输入小占位、发送才大展开）
- `frontend/src/components/XiaoXiAssistant.vue`：默认紧凑态改为 `148px`（`compact` 只显示标题+单行输入+发送）；示例问题移出 dock，作为面板 body 与 dock 之间的独立 `.xiaoxi-chat-samples` 单行横向可滑条（点击仍直接发送，开始对话后隐藏、清空会话后恢复）；仅输入草稿时平滑抬升到 `220px` 并显示一行小字占位 `.xiaoxi-chat__composing`（无 stream/无大占位气泡、示例条仍在）；发送/已有真实对话后才展开 `560px` 大面板（移动端按可用高度钳制，390×844 为 547px）；清空会话回落 `148px`，并保留输入前紧凑手动高度恢复（如 132px）与输入期间拖拽保留；过渡 280ms/200ms 与 reduced-motion 保留。
- 同步更新 `frontend/src/components/__tests__/XiaoXiAssistant.test.ts`（49 项通过）与 `tests/e2e/xiaoxi_chat_input_expand_verify.mjs`（41 项 checks 全 true，21 张截图），刷新 `docs/evidence/xiaoxi-chat-input-expand-20261230/`（README/result.json/截图）；`vue-tsc --noEmit`、`vite build` exit 0。E2E 因 18080 旧进程未加载并行新增 `/ext/assistant/status`，对该接口及 chat 使用浏览器夹具验证。未执行 git commit/push。

### 2026-12-30 小析对话接入维度画像与单项目情景模拟（未提交）

按用户“读取你本人已发布的体测成绩，生成维度画像、优势与关注项，并支持只替换单项原始值的情景模拟（不写回成绩）”，让小析对话真正使用本人当前已发布成绩；该能力对应 PROFILE（体质画像与目标模拟）授权说明，未改评分规则、Flyway 迁移、权限模型或模型路由，未提交/推送。

**后端**
- `ExtAssistantService`：`chat` 在本人为 STUDENT、综合提升启用且 PROFILE 授权 ACTIVE 时，复用 `GrowthProfileSupport.buildProfile` 生成最新一次当前已发布成绩的维度画像（速度/爆发力/耐力/柔韧性/力量，已测/未测/未配置）、身体形态（单列）、相对优势与可关注薄弱项；未授权、平台未启用或暂无已发布成绩时返回对应提示，不返回或编造画像。
- 单项目情景模拟：以项目名称/编码别名定位一个已测项目，解析项目 + 目标值的常见表达（“如果/改成/变成/换成/调到/…秒”等）；复用 `GrowthProfileSupport.simulate`（与正式评分相同的 `ScoringEngine`）只替换该原始值并重算单项得分、总分和差额；回答明确“只替换这一项、其他项目保持原值、不写回成绩/报告/历史、不预测训练效果”。多项目、区间型（BMI）/派生指标、单位不一致（不做自动换算）、缺少项目或数值时返回澄清提示，必要时列出本次可模拟项目。
- 画像/模拟走确定性规则，不调用模型：`source=RULE`、`aiGenerated=false`、`modelName=rule-profile-v1`/`rule-simulation-v1`、`fallbackReason=RULE_PROFILE`/`RULE_SIMULATION`；`usedFacts` 增 `PROFILE`（已读取画像/优势关注）与 `SIMULATION`（已做单项重算）。用户把 PROFILE 授权说明原句作为请求发送时，实际读取成绩生成画像并补充如何发起单项模拟，而不是复述说明。
- 模型路径仅用于其他问题；PROFILE 授权时 facts 增加只读 `profile`（维度、优势/关注、已测原始值与得分），系统提示要求使用真实事实、不得编造模拟结果；不新增模型工具调用，不修改模型路由/开关/管理配置。
- 测试：`ExtAssistantIntegrationTest` 增 Order(9) 学生丙夹具（9101：DEMO，run50 9.10 s/70、jump 170 cm/70、总分 70.0，PROFILE/TRAINING/NUTRITION ACTIVE），覆盖画像、授权说明原句、50 米跑 7.99 秒（单项 70→90，总分 70→78，+8.0）与数据库只读断言、多项目/单位不一致提示、撤回 PROFILE 不返回画像、模型事实含 dimensions/strengths/focusNote 且不含姓名/账号。定向 `mvnw.cmd -B "-Dtest=ExtAssistantIntegrationTest" test` → **9/9 通过**（01:39 最新复跑）。

**前端/文档**
- `XiaoXiAssistant.vue` 对话快捷推荐问题将“今天适合户外跑吗？”替换为“如果 50 米跑 7.99 秒会怎样？”，其余 3 项保留（天气仍在顶部天气卡）；同步组件测试断言。
- `docs/api.md` §19.2 增补 `PROFILE`/`SIMULATION` 与 `rule-profile-v1`/`rule-simulation-v1`/`RULE_PROFILE`/`RULE_SIMULATION`；新增 §19.3 画像/模拟的授权、只读、单项目、单位校验、识别与模型边界。证据 `docs/evidence/xiaoxi-profile-sim-20261230/`（README、后端/前端定向日志、typecheck 日志）。

**验证/边界**
- 前端定向 `XiaoXiAssistant.test.ts` 49 项通过（01:42）、`vue-tsc --noEmit` 退出码 0。未执行真实浏览器端到端（18080 仍为 00:57 旧 JAR，待重建重启后页面可见）；未跑完整后端全量；并行新增的 `ExtAssistantAdminIntegrationTest` 有 2 项 moodTag 422 失败（该会话进行中，与本改动无关）；未提交/推送。

### 2026-12-30 01:05～01:43 小析 UI 风格切换（默认 / 卡通，UI-ASSIST-SKIN-01，Web 端）

- `frontend/src/utils/assistant.ts` 新增 `AssistantSkin`、`ASSISTANT_SKIN_STORAGE_KEY`、`DEFAULT_ASSISTANT_SKIN` 及归一化/读取/保存/异常回退；新增 `frontend/src/composables/useAssistantSkin.ts`（模块单例、保存、`toggleSkin`、storage 事件跨标签同步）。
- `XiaoXiMascot.vue` 增加默认/卡通双形态：默认档为内联 SVG（圆角框、心率折线、按 `idle/happy/remind/rest` 变色的状态点），不渲染 `img`、不请求 PNG、无浮动/弹跳动效；卡通档保留既有四态 PNG、三级图片回退与 bob/hop 动画。`XiaoXiAssistant.vue` 面板头部在刷新前新增 `Brush` 皮肤切换按钮，6 处 `<XiaoXiMascot>` 统一传 `:skin`，`#xiaoxi-panel`/`.xiaoxi-greeting`/`.xiaoxi-fab` 增加皮肤类与 `data-xiaoxi-skin`；默认档仅在 scoped CSS 中覆写头像容器、聊天气泡、快捷问题、问候气泡的圆角/描边，不改尺寸与布局；仅卡通档预加载四张 PNG。
- 验证（2026-12-30，Asia/Shanghai）：定向 `XiaoXiAssistant.test.ts` 49 + `XiaoXiMascot.test.ts` 10 + `assistant.test.ts` 19 = **78/78 通过**；前端全量 **66 文件 / 523 项通过（0 失败，01:41）**；`vue-tsc --noEmit` 退出码 0；`vite build` 成功，**2470 modules，16.73 s**（01:41，输出 `.runtime/xiaoxi-skin-build-20261230/`）。浏览器 `node tests/e2e/xiaoxi_skin_toggle_verify.mjs`（Edge headless，1440×900/390×844，真实登录 `student_a`）**70/70 checks、12 张截图、pageerror 0、横向溢出 0**；证据 `docs/evidence/xiaoxi-skin-20261230/README.md`。
- 边界：E2E 仅对当时 18080 未包含的 `GET /api/v1/ext/assistant/status` 使用路由夹具，登录/聊天/天气/概览等真实接口走 5173/18080；未验证 Firefox/Safari、真机触屏、真实读屏、200% 缩放、高对比度/灰度人工项；未改后端/迁移/接口/桌面端/移动端；本轮文档回填未执行 git commit/push。

### 2026-12-30 12:06 小析功能区整合去重（提问统一入口、页面入口就近并入卡片）
- `frontend/src/components/XiaoXiAssistant.vue`：删除顶部 `.xiaoxi-quick` 快捷提问 4 胶囊、`.xiaoxi-reply` 本地摘要气泡及对应 `quickQuestions`/`quickLinks`/`activeQuestion`/`quickReply`/`askQuick`/`askQuickWithAi` 逻辑与导入；提问入口统一为对话框上方 `.xiaoxi-chat-samples` 4 个不重复的分析型示例问题（怎么提高 50 米跑 / 如果 50 米跑 7.99 秒会怎样 / 最近成绩的短板是什么 / 帮我搭配今天的饮食）。移除独立「快捷入口」卡片，把入口就近并入对应卡片：天气头部「附近运动场所」、今日概览头部「授权设置」+「通知 · 未读 N」可点按钮、今日待执行课次头部「今日计划」、周报摘要「查看周报」、饮食参考指标卡改为可点按钮直达 `/student/growth/meals`；欢迎区精简为左侧色条问候，状态参考去掉未生成时的静态免责声明占位。
- 验证：`npx vitest run src/components/__tests__/XiaoXiAssistant.test.ts --maxWorkers=1` → 49/49 通过（更新去重整合断言）；`npx vue-tsc --noEmit` exit 0；`npx vite build --outDir .tmp-build/xiaoxi-panel-consolidate --emptyOutDir` exit 0；`node tests/e2e/xiaoxi_chat_input_expand_verify.mjs` → 44/44 checks true、21 张截图、无 pageerror（新增 `desktop.duplicateEntriesRemoved`、`desktop.contextualEntriesPresent`、`desktop.singleQuestionEntry`）。期间因本地电脑短暂离线已恢复后继续，未重放失败写入。为浏览器验收以正确引号启动 `backend/target/health-check-backend-1.0.0.jar` 恢复 18080；E2E 对 status/chat 使用夹具。未提交/推送。

### 2026-12-30 小析透明立绘、互动和日程提醒

- Web 和桌面端移除悬浮入口的球形底板与阴影。Web 保留默认与卡通两档、30 秒自动归边和侧边箭头拖动。新增悬停、右键、长按、键盘互动，可摸头、查训练日程、查有效天气、看本周到期训练进度与最新已发布体测等级。
- 网页按训练授权和时效检查课次、天气、周完成情况，支持免打扰和当日恢复。仅主动查看达标情况时读取本人成绩，不存入本地。桌面端复用现有早晚提醒，加入天气、下次训练时间和周进度。
- 网页全量 66 文件 530 项通过，网页与桌面前端类型检查、构建均通过，Edge 虚构夹具 7 个场景通过。Tauri 原生构建因缺少 Cargo 失败。详见[小析互动与提醒验收交接](小析互动与提醒_验收交接.md)。

### 2026-12-30 12:12～12:25 PC Web 五类角色功能页截图集

按用户“各角色功能页图片”要求，在 uni-app 学生截图集之后补充 PC Web 五类角色功能页图片：真实运行中 5173 前端 + 18080 后端、Edge headless 1440×900、真实登录（学生 student_a、教师 teacher1、管理员 admin；普通用户 gallery_general 与院系教务 gallery_academic 通过公开注册接口临时创建，截图后删除）。共 **24 页**：学生 3（档案/历史/综合提升）、教师 7（成绩登记/批次工作台/批次分析/班级成长汇总/训练模板审核/周报解释复核/训练处方复核）、管理员 8（治理台/账号/班级授权/规则/统计/模型控制台/免测总览/审计）、普通用户 3（首页/个人中心/通知）、院系教务 3（首页/个人中心/通知）。实测：全部 `loading=false`、骨架屏 0、无横向溢出、无 pageerror、登录后无失败 API；教师周报/处方复核当前为空态，班级成长汇总按 <5 人隐私隐藏。生成 6 张拼图总览；证据 `docs/evidence/role-pages-pc-20261230/`（README、gallery-result.json、24 张原图、6 张拼图、create_temp_users.py）；脚本 `tests/e2e/role_pages_pc_gallery.mjs`。临时账号及其审计/通知/偏好/令牌行已清理，`gallery_%` 残留 0；真实操作产生的 LOGIN/查看审计按要求保留；未改业务代码/接口/数据库结构；未提交/推送。**角色结论**：uni-app 端仅学生 8 页；教师/管理员/普通用户/院系教务目前仅 PC Web。

### 2026-12-30 12:15～12:25 小析助手管理员启停与模型接入（P0）实机验收与全量回归（lead，未提交）

补齐 01:30～02:00 已实现的「小析助手管理员启停与模型接入」P0 的实机验收与全量记录：此前该能力仅写入 需求实现文档 与 api.md §19.4，progress/test-record 无对应章节，且 progress 01:33 节曾标注「旧 JAR 下 /ext/admin/assistant/config 404、待重建重启后端后复验」。本轮未改业务代码/迁移/默认路由，未提交/推送。

**环境**：18080 为 12:02 重建重启的 JAR（Flyway V27）；5173 前端；health_check 开发库；虚构演示账号 admin / student_a；Edge headless。

**接口层（真实 18080，实跑）**：admin GET /ext/admin/assistant/config 200 → enabled=true、aiEnabled=true、modelMode=GLOBAL、providerId=null、effectiveModelLabel="智谱 GLM · glm-5.3-flash"、effectiveSource=GLOBAL_DEFAULT、providers=2，响应与渠道均无 key/secret/baseurl/token 字段；student GET /ext/assistant/status 200（同模型、无敏感字段）；student 读 admin config → **403 FORBIDDEN**；admin PUT enabled=false 200 → student status enabled=false、
eason=小析助手已被管理员停用，POST /ext/assistant/chat → **403 ASSISTANT_DISABLED**（未触达模型）；PUT 恢复 enabled=true 200 → status enabled=true。注：登录后会话 CSRF 令牌轮换，沿用登录前令牌的首次 PUT 返回 403 CSRF_INVALID，重新 GET /auth/csrf 后成功（与前端 http.ts 重试逻辑一致）。

**真实浏览器（实跑 19/19 checks PASS）**：admin 登录 → /admin/ext/model-console →「小析助手」页签（URL ?tab=assistant）真实渲染「启用小析 AI 助手」「当前生效模型」「跟随全局默认模型」「指定模型渠道」「保存设置」「已启用」及模型名；1440 与 390 横向溢出均 0；student_a 启用态 .xiaoxi-fab 可见、status 200 enabled=true；管理端真实会话停用后学生刷新：status enabled=false、.xiaoxi-fab 数量 **0**；恢复后重新可见；无 pageerror/console error，仅登录页未登录 /me 探测 401（预期）。

**全量回归（lead 实跑）**：后端全量 mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test → **255 项全部通过**（0 失败/0 错误/0 跳过，BUILD SUCCESS，01:53 min；含 ExtAssistantAdminIntegrationTest 5/5、ExtAssistantIntegrationTest 9/9）；前端 typecheck 退出 0、全量 **66 文件 / 530 项通过**、build 退出 0（18.61s）；桌面端 typecheck/build 退出 0；
ode tests/e2e/xiaoxi_companion_verify.mjs → 7 场景全部 PASS。

**证据**：`docs/evidence/xiaoxi-assistant-admin-20261230/`（README、results.json、5 张截图、lead-admin-assistant-live.mjs 与 lead-admin-browser-check.cjs 可复现脚本）；日志 `.runtime/lead-backend-full-20261230.log`、`.runtime/lead-fe-*`、`.runtime/lead-desktop-*`、`.runtime/lead-companion-e2e-20261230.log`、`.runtime/lead-admin-*.log`。

**开发库副作用**：`ext_feature_flag` 原本无 `V2_ASSISTANT_ENABLED` 行（未配置默认启用）；本轮首次写入并保留 `id=1, enabled=1`（与默认启用等价）；产生 6 条 `ASSISTANT_CONFIG_UPDATE` 审计（2800/2801、2804/2805、2808/2809，均不含密钥/BaseURL）与若干 admin/student LOGIN 审计，全部保留；`ext_llm_switch_log` 仍仅原 1 条 GLOBAL 默认模型记录，未遗留 ASSISTANT BIZ 路由，未改全局默认模型。

**边界**：`SPECIFIC` 指定模型渠道的实机保存/生效未走（由 5 项集成测试覆盖：渠道健康校验、422 不半更新、清除路由日志与重启回放等）；未验证 10 秒缓存精确时序、真实模型/高德、其他浏览器/真机/读屏/200% 缩放人工项；未提交/推送。

### 2026-12-30 12:25 小析面板点击外部关闭并平滑收纳侧边（前端交互，未提交）
- `frontend/src/components/XiaoXiAssistant.vue`：面板增加 `ref="panelRef"` 与 document 捕获阶段 `pointerdown`/`click` 监听（卸载时移除），点击面板外任意位置（含键盘触发的外部 click）即调用 `closePanel()`，面板内点击不受影响；`closePanel()` 统一清除空闲计时、防打扰问候与悬停态，保持当前高度把位置钳制到右侧并保存，再切换为 `xiaoxi-fab--edge` 侧边箭头；`go()`、路由变化与 30 秒空闲自动收起复用同一收纳逻辑。面板退场改为 240ms 滑动到 `translateX(100%)`并淡出，入场 260ms 滑入；侧边箭头新增 220ms 贴边淡入动画，`prefers-reduced-motion` 下关闭动画。
- 测试：`frontend/src/components/__tests__/XiaoXiAssistant.test.ts` 更新手动关闭立即收纳断言并新增“点击面板外任意位置即可关闭并收纳到右侧箭头，面板内点击不会误关”（覆盖真实鼠标 pointerdown+click 不吞页面原有点击、键盘外部 click、右侧 0px 与高度记忆），共 57 项通过；`XiaoXiAssistant`+`XiaoXiMascot`+`assistant.test` 3 文件 86 项通过。
- 验证：`npm run typecheck` exit 0；`npm test` 66 文件 / 531 项全部通过；`npm run build` exit 0（16.37s，2470 modules）。Edge headless 真实页面（1440×900 与 390×844，student_a）验证：面板内点击保持展开；点击左侧页面外部后 70ms 处于退场过渡（translateX≈123px、opacity≈0.36），380ms 后面板消失并显示贴右 0px 箭头，垂直位置保留 422px；Esc 与键盘外部 click 同样收纳侧边；移动端面板宽 359px、横向溢出 0，关闭后箭头右缘 390px；pageerror 0。截图 `.runtime/xiaoxi-outside-open.png`、`.runtime/xiaoxi-outside-closing.png`、`.runtime/xiaoxi-outside-closed-edge.png`、`.runtime/xiaoxi-outside-mobile-edge.png`。未改后端、Flyway 迁移与桌面端；未提交/推送。

### 2026-12-30 01:28～01:40 全站功能页完善批次（G/S/T/A/R/P）复核与 P-01 补全（lead，未提交）

01:28～01:40 期间一批页面级完善已落地（frontend/src/views/** 与对应测试，配合 docs/evidence/ui-check-20261230/ 巡检证据），但未在 progress/test-record 留下章节；lead 对当前源码/测试逐项复核，并补齐唯一明确缺口 **P-01（认证页可访问性）**。未改后端/接口/Flyway，未改其它页面结构，未提交/推送。

**复核结论（以当前源码与测试痕迹为准）**
- **G-01 URL 状态**：utils/queryState.ts + useRouteQuery/readStringQuery/readPositiveIntQuery 已接入 NotificationCenter、StudentHistory、TeacherBatch、AdminExtModelConsole、AdminAudit、AdminUsers、AdminClasses、AdminItems、AdminAnalytics、AdminOpsOverview、StudentGrowthMeals、StudentExtVenues、StudentGrowthPlan、TeacherExtPrescriptions 等；queryState.test.ts 存在。
- **G-02 返回与滚动**：
outer/index.ts 的 
esolveScrollBehavior + 
outer/__tests__/scrollBehavior.test.ts；详情页返回沿用内部路径，配合 G-01 恢复页签/筛选。
- **G-03 未保存保护**：composables/useUnsavedChanges.ts + useUnsavedChanges.test.ts；已接入 StudentGrowthPlan、TeacherBatch、TeacherTest、AdminRuleEdit；AdminGrowthFoodLibrary 弹窗有 dirty 确认。
- **G-04 搜索别名**：config/featureSearch.ts 新增成绩公示/申诉、待复核处方/审批时间轴、成长模型路由、临时密码、院系教务等别名，FeatureSearch.test.ts 覆盖。
- **G-05 错误页**：ForbiddenView/NotFoundView 提供角色恢复出口，ErrorPages.test.ts 4 项。
- **S-01～S-04**：StudentHome 本期待办直达与静默降级（StudentHome.test.ts）；StudentGrowthMeals ?mode=；StudentExtVenues 脱敏 query；StudentGrowthPlan 未保存保护（均有对应测试）。
- **T-01～T-04**：TeacherBatch 页签 query/流程阶段导航/CSV 行错误分组/未保存；TeacherTest 未保存保护（无独立单测，由 composable 与其它页面测试覆盖）；小样本时打印/导出禁用已实现，页面仅有批次切换（路由参数）无额外筛选/页签 → T-03 的 URL 同步项不适用；TeacherExtPrescriptions 处方筛选 query（测试 7 项）。
- **A-01～A-04**：AdminHome 已改五类角色口径且快捷入口覆盖 overview/model-console/announcements/users/rules（浏览器巡检覆盖）；AdminUsers/Classes/Items/Audit/GrowthFoodLibrary 接入 query，AdminRuleEdit 未保存+错误聚焦；AdminAudit 无起止日期字段 → 日期顺序项不适用；AdminGrowthCanteen 按 verifiedAt 区分 24 小时内已确认/超期未确认并支持筛选（不猜创建时间）；AdminAnalytics/AdminOpsOverview 打印/导出摘要含筛选范围与生成时间（相关测试更新）。
- **R-01**：GeneralHome/AcademicAffairsHome 已补齐“可用能力/边界说明/求助路径”（无独立单测；ui-check-20261230 角色巡检与 
ole-pages-pc-20261230 截图覆盖）。
- **P-01（本轮补齐，见下）**：注册页密码规则清单+aria-live+字段级错误/aria-describedby/聚焦首个错误字段；登录与忘记密码错误关联+焦点复位；三页互链、验证码倒计时/重新发送、密码显示切换、无密钥输出已核对达标。

**P-01 本轮改动**：AccountOpenView.vue（规则清单 #register-password-rules 口径与后端 RegisterRequest @Size(min=8,max=72) 一致；fieldErrors 字段级展示、aria-invalid/aria-describedby、后端 422 fieldErrors 映射并聚焦；输入清除字段错误）、ForgotPasswordView.vue（#reset-error 关联、identifier/code/newPassword/confirmPassword 校验与后端 422 聚焦、发送成功切步后聚焦验证码）、LoginView.vue（#login-error 关联、本地/后端错误聚焦首个错误字段）；新增 3 项组件测试并扩展登录断言。

**验证（lead 实跑，2026-12-30 12:28～12:29）**
- 定向：PublicAuthPages.test.ts **9/9**、LoginView.test.ts **13/13**（2 文件 22/22）。
- 前端全量：**66 文件 / 534 项全部通过**；typecheck 退出 0；build 退出 0（11.01s）。
- 真实浏览器（5173 + 18080，Edge headless 1440/390，仅本地校验、未提交注册/未发验证码）：**15/15 checks PASS**（规则可见/aria-live/描述关联、空提交字段错误+聚焦、规则实时状态、登录/忘记密码错误关联+聚焦、390 无溢出、无 pageerror/console error）。
- 证据：docs/evidence/auth-a11y-20261230/（README、results.json、5 张截图、lead-p01-browser-check.cjs）；日志 .runtime/lead-p01-*。
- 批次测试基线：ui-check-20261230（01:05～01:40，56 条角色路由状态 × 1440 浅/深、390 浅及全部页签/弹窗/抽屉交互）与 
ole-pages-pc-20261230（24 页真实截图）。

**边界**：批次中 A-01、A-03、R-01、T-02 无独立组件单测，依赖浏览器巡检与公共 composable 测试；P-01 未做真实读屏/200% 缩放/高对比度/axe/Firefox/Safari/真机；未验证后端 422 字段映射的真实浏览器路径（代码路径+既有后端测试覆盖）；未提交/推送。

### 2026-12-30 12:36 小析关闭恢复可交互精灵与侧边箭头拖出（修正 12:25 条目，未提交）
- 修正 12:25 条目中“手动关闭立即变侧边箭头”的过度收缩：`closePanel()` 对关闭按钮、外部点击、Esc、面板内跳转统一改为面板滑回右侧后显示可拖拽、可右键/长按互动的动画角色小析精灵（`edgeTab=false`、贴右保留当前高度、写入位置记忆），并重新开始 30 秒空闲计时；仅空闲超时或面板空闲自动收起走 `collapseToEdge()` 变成贴右侧箭头，原有 30 秒自动归边逻辑保持不变。
- 侧边箭头新增向左拖出手势：横向位移达到 18px 且以横向为主（`|dx| > |dy| * 1.2`）时解除 `edgeTab`，拖动过程中立即恢复动画角色精灵并继续跟随指针自由拖动，松手吸附/记忆位置并重新计时；单纯上下拖仍只沿右侧调整高度。箭头 `aria-label`/`title` 补充“向左拖出展开角色”。
- 测试：`XiaoXiAssistant.test.ts` 更新关闭/外部点击断言为恢复小析精灵（含 `left = window.innerWidth - 56px` 与 30 秒后归边），新增“侧边箭头向左拖出恢复可拖拽的动画角色精灵，继续自由拖动并重新参与空闲计时”，小析组件 58 项通过；小析相关 3 文件 87 项通过；前端全量 `npm test` 66 文件 / 535 项通过；`npm run typecheck`、`npm run build`（15.95s，2470 modules）退出码 0。
- Edge headless 真实页面（1440×900，卡通皮肤，student_a）：点击面板外关闭后 380ms 面板消失并显示右侧 56×56 精灵（非箭头）；右键弹出 4 项互动菜单；精灵可拖至页面中部并保持位置；空闲 30 秒收为右侧 30×56 箭头；向左拖出 80px 过程中立即恢复精灵并显示 dragging 状态，松手位置 1229px 保留；拖出后的精灵可点击打开面板、Esc 再次回到右侧精灵；pageerror 0、横向溢出 0。截图 `.runtime/xiaoxi-restore-closing.png`、`.runtime/xiaoxi-restore-sprite.png`、`.runtime/xiaoxi-pullout-mascot.png`。未改后端、Flyway 迁移与桌面端；未提交/推送。

### 2026-12-30 12:45 小析模型与头像尺寸放大（前端视觉优化，未提交）
- `frontend/src/components/XiaoXiAssistant.vue`：收起态悬浮精灵按钮由 56×56 放大至 72×72（`fabSize` 初始同步 72×72），卡通档角色图片在 72px 内以 scale 1.12（hover 1.17 / dragging 1.12）呈现，实际可见角色约 81px 画布、视觉较原先放大约 25%；侧边箭头保持 30px 宽、高度随按钮 72px，可继续上下拖动与向左拖出恢复精灵。面板头部主头像 56→64px（窄屏紧凑态 40→46px，气泡提示 `top` 调整至 78px）；问候气泡头像 44→52px、互动气泡头像 34→38px、对话消息头像 30→34px，统一放大“小精灵”露出比例。
- 测试：`XiaoXiAssistant.test.ts` 同步悬浮球 56→72 边界/记忆/贴右断言，58 项通过；小析相关 3 文件 87 项通过；全量 `npm test` 66 文件 / 535 项通过；`npm run typecheck`、`npm run build`（18.59s）exit 0。
- Edge headless 实测（1440×900、390×844，卡通皮肤，student_a）：收起精灵 72×72、头部头像 64×64、问候头像 52×52；面板 1440 宽 400 正常，390 面板宽 359、横向溢出 0、面板主体溢出 0；点击面板外关闭回到右侧 72×72 精灵（left 1368px）、右侧贴边无横向滚动；拖出恢复后 72×72 并保留位置；pageerror 0。截图 `.runtime/xiaoxi-big-collapsed-1440.png`、`.runtime/xiaoxi-big-greeting-1440.png`、`.runtime/xiaoxi-big-panel-1440.png`、`.runtime/xiaoxi-big-panel-390.png`、`.runtime/xiaoxi-big-restored-1440.png`、`.runtime/xiaoxi-big-restored-390.png`。未改后端、Flyway 迁移与桌面端；未提交/推送。

### 2026-12-30 12:55 小析模型再放大，侧边收纳箭头恢复原始 30×56（未提交）
- `frontend/src/components/XiaoXiAssistant.vue`：角色精灵继续放大，悬浮按钮 `72×72→96×96`（`fabSize` 同步 96×96），卡通角色画布约 104×104（较上一版 81px 再放大约 28%）；窄屏 `≤480px` 角色按钮适配为 `84×84`（画布约 91px），避免 390px 视口过度遮挡主内容。
- 侧边收纳箭头恢复原始初始尺寸：`.xiaoxi-fab--edge` 固定 `width: 30px; height: 56px;`、圆角 15px、箭头字号 18px，不随角色放大；新增 `EDGE_TAB_SIZE={30,56}` 与 `activeFabBounds()`，箭头上下拖动/窗口缩放时按 56px 原始高度钳制（可贴底至 `innerHeight-56`），横向位置仍按角色宽 96px 保存，保证拖出后精灵贴右不越界。
- 测试：`XiaoXiAssistant.test.ts` 同步精灵 96px 断言与箭头 56px 贴底断言，58 项通过；全量 `npm test` 66 文件 / 535 项通过；`npm run build`（含 vue-tsc，22.26s）退出码 0，小析相关 3 文件 87 项此前定向通过。
- Edge headless 实测（1440×900 / 390×844，卡通皮肤，student_a）：桌面精灵 96×96（角色画布 104）、移动端精灵 84×84（画布 91）；30 秒空闲后箭头 30×56、字号 18px、贴右；拖到底部 top=844（900-56）；向左拖出过程中恢复 92px（active 缩放）并最终 96×96 精灵，位置 1189px 保留；点击面板外关闭回到 96×96 精灵；移动端 390 面板宽 374、无横向溢出，点击面板外（x=4）关闭回到 84×84 精灵；pageerror 0。截图 `.runtime/xiaoxi-xl-sprite-1440.png`、`.runtime/xiaoxi-original-edge-30x56.png`、`.runtime/xiaoxi-xl-pullout.png`、`.runtime/xiaoxi-xl-sprite-390.png`。未改后端、Flyway 迁移与桌面端；未提交/推送。

### 2026-12-30 13:00 全系统 UI 界面统一（公开认证页外壳、角色首页页面头与色值令牌，未提交）
- 新增 `frontend/src/components/AuthShell.vue`：公开认证页统一为「左侧品牌说明栏 + 右侧表单卡片」纯色分隔布局，使用全局颜色/圆角/阴影令牌；`LoginView.vue`、`AccountOpenView.vue`、`ForgotPasswordView.vue` 全部接入，移除注册/忘记密码页原有渐变光斑背景、超大 clamp 标题与重复跳转链接，并清理三页全部硬编码色值（含 `#fff`、`rgba(...)` 聚焦环与按钮描边）。
- 新增 `frontend/src/components/RoleHomeLayout.vue`：普通用户 / 院系教务首页统一使用 `PageHeader`（眉题、标题、页面说明、个人中心与站内通知按钮）及三卡片等高网格；`GeneralHome.vue`、`AcademicAffairsHome.vue` 去掉各自重复的 `role-home` 模板与样式。其余已登录页面继续共用 `PageHeader`，全站只剩 403/404 状态页及嵌入子组件未直接使用页面头。
- 清理 `StudentHome.vue`、`TeacherBatch.vue`、`AdminGrowthCanteen.vue` 中 `var(--token, #hex/rgba)` 回退值和硬编码阴影，统一回落到全局设计令牌。
- 验证：`npx vue-tsc --noEmit` 退出 0；前端全量 `npm test` 66 文件 / 535 项通过；`npx vite build --outDir .tmp-build/ui-unify --emptyOutDir` 退出 0（22.34s）。Edge headless 真实页面：1440 浅/深色与 390 浅色截图公开三页，`AuthShell` 可见、横向溢出 0；管理员真实会话 + `/api/v1/me` 角色夹具验证 `/general`、`/academic-affairs` 的 1440/390 统一 `PageHeader` 与三等高卡片、横向溢出 0。证据 `docs/evidence/ui-unify-20261230/`，脚本 `tests/e2e/ui_unify_verify.mjs`。未改后端/接口/Flyway/桌面端，未提交/推送。

### 2026-12-30 12:48～13:05 学生首页“成绩总览”两列布局修复（深绿总分卡空白 + 贡献分列裁切）

**根因**：`.hero-grid` 使用 `align-items: stretch`，右侧图表卡较高把左侧深绿总分卡（86.0 分）拉高，而卡片内容不满，底部出现空白（实测 1920 多出 114.1px、1280 多出 81.9px）；右侧“查看数据表”6 列表格 `nowrap` 总宽 445px，在 425/371/311px 卡片内把“贡献分”列完全挤出可视区。
**改动（仅前端布局/样式/测试；未改接口、评分计算、权限、数据库）**：
- `frontend/src/views/student/StudentHome.vue`：`.hero-grid` 改 `align-items: start`（两列自然高度）+ 列宽 `minmax(0,1.42fr) minmax(340px,0.95fr)`；`.chart-card` 去 `min-height:100%`；主卡新增紧凑“等级定位”块（当前等级/距下一等级差距/等级带位置/总分满分，全部取 `detail.levelInfo`，DEMO 如实说明未配置等级带）；`.hero-card__foot` 贴底（`margin-top:auto`，底边距 22px+1px 边框）、`.hero-card__actions` 换行靠右；`itemTable` 标签精简为“原始值/权重”。合并并行会话的 `.hero-card__score` 居中与 ≤700px 微调。
- `frontend/src/components/EChart.vue`（并行会话改造，合并保留）：数据表改为点击“查看数据表”打开 `el-drawer`（560px，6 列完整展示）；打印专用表；表格允许换行、内边距 6px 8px。
- `frontend/src/views/__tests__/StudentHome.test.ts`：新增 DEMO 与正式等级（GB）两种等级定位断言；`EChart.test.ts` 由并行会话同步更新。
**验证**：`StudentHome.test.ts` 5 + `EChart.test.ts` 9 = 14 项通过；`GradeScaleBand` 7 + `ScoreBreakdown` 2 = 9 项通过；`vue-tsc --noEmit` exit 0；`vite build --outDir ../.runtime/score-overview-build --emptyOutDir` exit 0（13.27s）；Edge headless 7 场景（`tests/e2e/student_score_overview_verify.mjs`，exit 0）——主卡底部空白：1920 114.1→1.0px、1280 81.9→1.0px、1440 114.1→1.0px；1920 主卡 445.2 / 图表卡 449.3，1440 464/449.3，1280 497.2/469.1，8 项明细压力下主卡仍 445.2/497.2（不被拉高）；数据表抽屉 560px 内表宽 518/518，“贡献分”表头与单元格完整可见、0 越界单元格；下钻表“加权贡献分”在 1920/1440/1280/390 均可见；正式等级 mock 显示“86.0 / 120 分 · 良好 · 距「优秀」还差 4.0 分”+ 4 段带；无 pageerror、无横向溢出。证据 `docs/evidence/score-overview-fix-20261230/`（README、result.json、20 张截图、2 张拼图）。
**边界**：8 项明细与 GB 等级为 route mock（仅布局/样式验证），真实开发库为 DEMO 2 项；仅 Edge 无头浅色、未人工目视；数据表抽屉交互为并行会话改动；未提交/推送。

### 2026-12-30 13:10 学生首页 DEMO 等级定位首屏去重（未提交）
- `frontend/src/views/student/StudentHome.vue`：`heroLevel` 仅在规则确实配置等级带时返回；DEMO_2024 或未配置等级带的规则不再在首屏主卡渲染「等级定位 / 未配置等级带 / 演示规则仅用于流程演示」空占位与假进度条，DEMO 说明统一保留在下方 `GradeScaleBand` 的「该规则版本未配置等级」卡片，符合 FR-06「DEMO 不显示等级带/优秀率、只展示总分并注明未配置等级」口径。
- `StudentHome.test.ts` 同步断言 DEMO 不显示 `.hero-card__level` 且不出现「未配置等级带」文案；`StudentHome.test.ts` 5/5 通过。Edge 真实学生页（1440×900，student_a）：`.hero-card__level` 0 个、无「未配置等级带/演示规则仅用于流程演示」文案、无横向溢出，等级带卡片仍保留 DEMO 说明；截图 `docs/evidence/ui-unify-20261230/light-1440-student-demo-level.png`。

### 2026-12-30 13:12 小析助手四态 PNG 去除贴纸白边（未提交）
- 背景：当前 `xiaoxi-{idle,happy,remind,rest}.png` 是贴纸风 Q 版四态图，角色/装饰外围带约 8–12px 纯白描边，在浅灰页面与深松绿底上均形成明显白边。
- 处理（`.runtime/remove_xiaoxi_white_edge.py`，原图备份 `.runtime/xiaoxi-before-delwhite/`）：从透明边缘对纯白贴纸边（RGB≥250、色差≤15）做连通泛洪剥离，仅移除与外部连通的白边；主角轮廓用 r=5 闭运算 + r=2 开运算平滑白发/白边的锯齿缺口，再以 1px 内层颜色外渗（color bleed）+ 0.9px 高斯 alpha 抗锯齿过渡；提醒态左上角白色感叹号气泡因白底与贴纸边同色、原碎片化，按原位置/原配色重绘为白底灰描边 + 深松绿感叹号气泡；保持 512×512 画布与原坐标。
- 资源：更新 `frontend/public/static/assistant/xiaoxi-{idle,happy,remind,rest}.png` 并同步 `desktop/public/assistant/`；四态透明率 63.5%–66.9%，深内区主体保留率 99.47%–99.94%，白衣服/眼白/发带徽章均保留；`frontend/src/utils/assistant.ts` 资源版本 `20261230 → 20261230b` 刷新浏览器缓存。
- 样式：`frontend/src/components/XiaoXiMascot.vue` 深色模式 `drop-shadow(0 0 1px rgba(233,241,239,.34))` 浅色描边改为极轻暗色投影 `drop-shadow(0 2px 4px rgba(0,0,0,.24))`，避免深色下产生浅色轮廓。
- 验证：`npm run typecheck` 退出 0；小析定向 3 文件 **87 项**通过；全量 `npm test` 66 文件 / **535 项**通过；`npm run build` 退出 0（21.66s，2475 modules）。Edge headless（1440×900，student_a，卡通皮肤）：`.xiaoxi-fab img` 与面板头像均加载 `?v=20261230b`（naturalWidth 512）、精灵仍 96×96、无横向溢出、pageerror 0；浅/深色面板头像正常，深色计算样式为暗色投影。截图 `.runtime/xiaoxi-clean-fab-light.png`、`.runtime/xiaoxi-clean-panel-light.png`、`.runtime/xiaoxi-clean-panel-dark.png`；去白边前后深/浅底预览 `.runtime/xiaoxi-clean-preview/preview-{dark,light}.png`。未改后端、Flyway 迁移；未提交/推送。

### 2026-12-30 13:20 学生总分等级定位业务逻辑检索、需求落盘与演示等级实现（未提交）
- 依据：检索教育部《国家学生体质健康标准（2014年修订）》公开原文（天津科技大学体育教学部 PDF、北京工业大学体育部、重庆大学体育学院、学生体质健康网、惠州学院教务部、东北石油大学体育部），确认：学年总分=标准分 100+附加分 20，满分 120；优秀≥90.0、良好 80.0～89.9、及格 60.0～79.9、不及格≤59.9；良好及以上方可评优评奖、优秀可获体育奖学分；不及格本学年补测一次；毕业成绩=毕业当年 50%+其他学年平均 50%，毕业测试达不到 50 分按结业或肄业；大一大二一组、大三大四一组；因病/残疾可申请缓测/免测。
- 需求文档：新增 docs/等级定位业务逻辑与实现需求.md（LV-01～LV-06，含官方来源、口径、验收）；同步 docs/FR-06_未完成功能需求与验收.md 顶部注记与 A14 行、docs/api.md 第 8/13 节、docs/需求实现文档.md 国标与 A14 行。
- 后端：RuleLevelInfo 增加 policyNotes: string[]；RuleLevelService.describe 解析 DEMO 演示等级带（不再对 isDemo 一刀切），新增 describeForAnalytics 供 AnalyticsService 使用，保持 DEMO 统计无等级/不输出优秀率；RuleSetService 复制/编辑 DEMO 时保留 formal_config（不再清空）；新增 Flyway V28__student_grade_positioning.sql：DEMO_2024 配置 100 分制 90/80/60/0 演示等级带与演示说明，GB_2014 追加评优/补测/毕业 50 分三条 policyNotes。未改 V1～V27 历史迁移与评分算法。
- 前端：GradeScaleBand.vue 展示 policyNotes 等级评定说明，DEMO 当前等级追加“（演示）”并给兜底演示说明；StudentHome.vue 主卡等级定位显示“良好（演示）”+ DemoBadge + 差距；api/types.ts 增加 policyNotes? 与注释更新。
- 测试：新增 RuleLevelServiceTest 4 项通过；AnalyticsIntegrationTest 13 项通过（学生 DEMO 有演示等级、统计 DEMO 仍无等级）；GradeScaleBand.test.ts 9 项、StudentHome.test.ts 6 项通过；vue-tsc --noEmit exit 0。已停止旧后端进程并重建 JAR、重启 18080（实际日志 /logs/backend-grade-position.log），开发库 health_check 成功迁移 V28。
- 真实浏览器：tests/e2e/grade_position_verify.mjs（Edge headless，student_a，1440 浅色 + 390 浅色）通过：主卡“等级定位 模拟数据 86.0 / 100 分 良好（演示） 距「优秀」还差 4.0 分”，等级带显示 0/60/80/90/100、当前良好（演示）与演示说明，无“未配置等级”占位、无横向溢出、控制台无业务错误；截图与 
esult.json 在 docs/evidence/grade-position-20261230/。
- 回归补记：全量后端 `mvnw -B test` **259 项 / 0 失败**（含 NationalStandardIntegrationTest；已为 FormalConfig 增加 policyNotes 可接受字段，修复严格反序列化报 Unrecognized field）；全量前端 `vitest run --maxWorkers=1` **69 文件 / 566 项全部通过**；最终 JAR 重建并重启 18080，浏览器脚本复跑仍通过。

### 2026-12-30 13:05～13:45 小析桌宠：安全停靠栏约束散步 + 换装 + 摸摸头

**需求**：在保留既有 AI 抽屉（右侧浮层不挤压主内容）、四态立绘、互动提醒与 30 秒归边的前提下，把收起态升级为轻量桌宠：约束巡逻（仅在底部安全停靠栏内水平移动、到边反向、悬停/拖动/抽屉/弹层暂停、尊重减少动态效果）、套装/配饰换装（4 套预设 + 轻量 SVG 配饰/徽标、localStorage 持久化、缺图回退）、轻量控制（悬停 tooltip+暂停、单击开抽屉、双击摸摸头+冷却气泡、右键弹层换装/散步/停靠/隐藏），且不遮挡分数卡/表格/主按钮。

**实现（仅前端，未改后端/接口/评分/权限/数据库；`desktop/` 未改）**：
- `frontend/src/utils/assistantWardrobe.ts`：状态/套装/配饰/巡逻类型与常量、四套预设（`default-sport/training/review/rest`）、存储键 `xiaoxi.pet.{outfit,accessories,patrol,hidden}.v1`、`isAssistantPatrolEnabled`（减少动态效果优先、≥1280 自动开、窄屏默认关、显式偏好覆盖）、`assistantOutfitAsset/defaultAssistantMascotAsset`、`resolvePetMascotState`、摸头语料与冷却/停靠栏常量。
- `frontend/src/composables/useMascotPet.ts`：`idle/walk/thinking/happy/sleep/react` 状态机；rAF 巡逻（轨道 `[main.left+12, width-96-12]`、y=`height-96-8`、64px/s、到边反向）；`paused` 注入（抽屉/拖动/悬停/弹层/归边/页面隐藏）；`prefers-reduced-motion` 强制不移动；`react(900ms)→happy(1.5s)`、4s 冷却/2.6s 气泡；120s 空闲睡眠；换装/配饰/散步/隐藏持久化；`dispose()` 清理。
- `frontend/src/components/XiaoXiWardrobe.vue`：紧凑换装/配饰/散步/停靠/隐藏控件（嵌入右键互动弹层，含宽屏/窄屏/显式/减少动态效果策略说明）。
- `frontend/src/components/XiaoXiMascot.vue`：`outfit`/`accessories` 属性、SVG 配饰与徽标叠加、失败链（套装图→默认套装同状态图→idle→文字）。
- `frontend/src/components/XiaoXiAssistant.vue`：底部 112px 安全停靠栏 `.xiaoxi-pet-dock` 与 `body.assistant-patrol-on`；散步定位/拖动吸附/抽屉暂停恢复；悬停 tooltip `小析 · <套装>` + 暂停；双击摸摸头（单击立即开抽屉，320ms 命中区第二击判为摸摸头并收回抽屉）；气泡与隐藏恢复胶囊；停靠；显式散步不自动归边、自动模式保留 30 秒归边；右键弹层集成。
- `frontend/src/layouts/AppLayout.vue`：`body.assistant-patrol-on .main { padding-bottom: 112px }`（不改宽度/不挤压卡片）。
- 测试：新增 `assistantWardrobe.test.ts`(7)、`useMascotPet.test.ts`(11)、`XiaoXiWardrobe.test.ts`(4)；扩展 `XiaoXiMascot.test.ts`(+2=12)、`XiaoXiAssistant.test.ts`(+4=62)。
- 文档：`docs/小析桌宠散步与换装_需求与验收.md`、`docs/evidence/xiaoxi-pet-wardrobe-20261230/`（README、result.json、18 张截图、2 张拼图）、`tests/e2e/xiaoxi_pet_wardrobe_verify.mjs`。

**验证（实跑）**：前端全量 `vitest run --maxWorkers=2` **69 文件 / 566 项通过**（63.46s）；定向 7 文件 121 项通过；`vue-tsc --noEmit` exit 0；`vite build --outDir ../.runtime/xiaoxi-pet-build --emptyOutDir` exit 0（10.76s）；Edge headless 6 场景 50/50 检查通过（`tests/e2e/xiaoxi_pet_wardrobe_verify.mjs`，exit 0）：1440 默认停靠栏散步（main padding-bottom 112、桌宠 y=796∈栏[788,900]、x 1241→1126 且在 [268,1332]）、悬停 tooltip 0→1 并暂停、抽屉隐藏/暂停/关闭恢复、换装训练装+配饰持久化（刷新保持）、停靠/隐藏/恢复；1920 页尾 contentBottom 967.8≤dockTop 968 且核心元素交叠 0；390 默认右下安全角（84×84、无占位/无横向溢出）+ 显式散步停靠栏；500×800 显式散步到左边界自动反向（left→right，x=24.8→70.8）；双击摸摸头 react/气泡位于停靠带内、2.6s 收起、4s 冷却内不重复、冷却后恢复；reduced-motion 下不散步/不占位/不移动、显式开启仍静止并提示。
**边界**：仅 Edge 无头 4 视口 + reduced-motion；未做 Firefox/Safari、真机触屏双击/长按、深色主题 E2E 或人工逐像素目视；双击采用“单击即开 + 320ms 第二击摸摸头并收回抽屉”；并行会话已将中间快照提交至 `eb0d3a5`，本次收尾改动未提交。

### 2026-12-30 13:45～13:47 小析桌宠 1280×720 / 1920×1080 补充验收与全量复核（lead）

承接 13:05～13:45 桌宠实现（useMascotPet + XiaoXiWardrobe + 安全停靠栏 + 换装/摸摸头），lead 在稳定源码窗口（13:37 收尾后）独立复验需求指定的 1280×720 / 1920×1080 可见性与关键交互，并重新跑全量。

**结果（每视口 17 项检查，1280×720 与 1920×1080 均全部通过；脚本 docs/evidence/xiaoxi-pet-wardrobe-20261230/lead-1280-1920/lead-pet-1280-check.cjs）**
- 安全停靠栏：1280×720 与 1920×1080 均默认散步，.main 底部 padding-bottom:112px、dock 高 112、桌宠 96×96 位于停靠带内（y=616 / 976），6 次采样持续移动且始终在 [main.left+12, width-96-12]，y 固定；页尾 .content 底边 ≤ dock 顶（无遮挡）。
- 抽屉联动：面板 position:fixed；打开前后 .main 与 .content 的宽高/left 完全一致（不挤压）；桌宠 display:none；关闭后恢复 walk 且仍在停靠带内，相对悬停暂停点位移约 30–50px（≤80px 阈值）。
- 换装与持久化：右键弹层选「训练装」→ FAB/立绘 data-outfit=training、xiaoxi.pet.outfit.v1=training；刷新后仍为训练装且桌宠可见。
- 两视口横向溢出 0、pageerror/console error 0。

**全量复核（lead 实跑）**：npm run typecheck 退出 0；npm test -- --run **69 文件 / 566 项通过**；npm run build 退出 0（11.77s，✓ built in 11.77s）；原桌宠 E2E 6 场景 **50/50** 通过（13:38 结果）。日志 .runtime/lead-pet-{typecheck,fulltest,build}.log、.runtime/lead-pet-1280/。

**代码卫生与旧素材清理**：源码无 [DEBUG]/console.log 残留；tests/e2e/_probe_pet*.mjs 调试脚本已清理；frontend/src、frontend/public 中 halo / 贴纸 / 白边 / mascot-umbrella / sticker 等旧静态白边贴纸引用为 0（13:12 已去除四态 PNG 白边，当前 4 张 512×512 RGBA PNG 为清理后版本）；tests/e2e/xiaoxi_pet_wardrobe_verify.mjs 保留为回归脚本。

**实现口径说明**：未引入 webmeji 第三方依赖，而是按任务允许的“提取核心状态机与精灵循环”方案，以 useMascotPet.ts（状态机 + rAF 巡逻 + 清理）与 XiaoXiWardrobe.vue/XiaoXiMascot.vue 实现等价能力；素材沿用既有 frontend/public/static/assistant/（import.meta.env.BASE_URL 拼路径、onerror 三级回退），未另建 src/assets/mascot/xiaoxi/；未改后端/接口/评分/权限/数据库，未改 desktop/。

**边界**：仅 Edge headless（1280/1440/1920/390/500 + reduced-motion）；未做 Firefox/Safari、真机触屏、深色主题 E2E、真实读屏/200% 缩放；未提交/推送（工作区仍有本功能未提交改动）。

### 2026-12-30 14:10 小析桌宠改全身立绘 + 行走帧与交互动作（未提交）
- 根因：收起态桌宠复用半身四态贴图，散步只让整个贴图上下浮 2.5px，所以像“一个头在飘”。
- 资源：从 `docs/展示图/小析_Q版系统人偶四态.png` 抠出全身四态 `frontend/public/static/assistant/pet/xiaoxi-pet-{idle,happy,remind,rest}.png`（去背景/杂物、统一 512 底部对齐，同步 desktop/public/assistant/pet）；用参考图生成并抠出两帧行走关键帧 `xiaoxi-pet-walk-a/b.png`（左右脚交替）。
- 组件：`XiaoXiMascot` 新增 `variant='pet'`、`petState/walking/direction/dragging`，实现两帧交替 480ms + 身体重心摆动 + 影子压缩 + 朝左镜像；待机呼吸、摸摸头竖大拇指弹跳+星光、拖动被拎起摇摆、睡眠 Zzz；全身配饰重新定位，徽标独立不镜像；头像继续用半身图；`assistant.ts` 新增 `ASSISTANT_PET_ASSETS`、`preloadAssistantPetMascots`，资源版本 `20261230c`。
- 测试：`XiaoXiMascot` 14、`XiaoXiAssistant` 62、`useMascotPet` 11、`XiaoXiWardrobe` 4、`assistantWardrobe` 7、`assistant` 19 共 117 项通过；`vue-tsc --noEmit` exit 0；`vite build` exit 0（18.43s）。
- 真实验收：`tests/e2e/xiaoxi_pet_animation_verify.mjs`（Edge headless，student_a，1440×900）exit 0；全身 512 图加载、两帧动画名生效、行走位移、左向 matrix(-1)、摸摸头 react/happy+spark、拖动 pet-dangle 并恢复、休装徽标“休”、无横向溢出、consoleErrors=0；截图/结果 `docs/evidence/xiaoxi-pet-animation-20261230/`。
- 后端已按要求重启（18080），日志 `logs/backend-grade-position.log`。


### 2026-12-30 14:16 图表数据表改侧边抽屉 + 历史页「可比趋势」页签修复（补充记录）

- 数据表展示（已含于提交 `eb0d3a5`）：`EChart.vue` 将等价数据表从卡片内联展开改为点击「查看数据表」打开右侧 `el-drawer`（`min(560px, 96vw)`，头部展示图表名与数据口径 caption），表格允许换行完整展示、多行由抽屉正文纵向滚动；按钮 `aria-haspopup="dialog"` + `aria-expanded` 跟随抽屉开关；新增打印专用 `.echart__print-only` 表（屏幕隐藏、`@media print` 显示，不依赖抽屉状态），移除 beforeprint/afterprint 监听。同步更新 `EChart.test.ts`（9 项，改测抽屉打开/内容/关闭与打印表）与 `AdminAnalyticsExport.test.ts`（5 项，改测 5 个打印专用表与抽屉未开不渲染表格）。`fullchain_pages_flow.mjs` 数据表回退步骤读取后按 Esc 关闭抽屉。
- 额外发现并修复：`StudentHistory.vue` `HISTORY_TABS` 缺少 `'trend'`，点击「可比趋势」写 `?tab=trend` 后被白名单读回 `compare` 导致页签无法切换、趋势图与数据表不可达；已补入并在 `StudentHistory.test.ts` 新增 `?tab=trend` 直达回归测试（11 项通过）。
- 实测（Edge headless，1920/1440/1280/390、浅/深）：学生首页抽屉 560px，6 列 `wrap 518/518`、越界 0、10 行明细不撑高主卡（1440 主卡 464 vs 图表 449，`footToBottom=23`）；历史页 `?tab=trend` 切换成功、抽屉 5 列 2 行完整 332/332；管理员分析治理图抽屉 6 列 3 行、深色正常、Esc 关闭成功；打印媒体下 print-only 表 `display:block`（3 行）且按钮 `display:none`。并行验收脚本 `student_score_overview_verify.mjs` 7 场景全过（`table(drawer)`、`errors 0`）。证据 `docs/evidence/ui-check-20261230/datatable-fix/`。
- 边界：教师端两批次有效样本 <5 被小样本抑制，未在实库验证教师端数据表抽屉；管理端另 4 图同样被抑制。收尾时并行会话正新增小析桌宠文件（`XiaoXiPetOverlay.vue`/`useXiaoXiPet.ts`/`assistantWardrobe.ts`），当前 `vue-tsc`/`build` 被这些未收口文件阻塞（与本轮文件无关，HEAD `eb0d3a5` 阶段通过）；新增 `StudentHistory.test.ts` 13 行未提交。

### 2026-12-30 14:28 小析助手无交互 10 秒收回侧边栏
- 规则：`ASSISTANT_AUTO_COLLAPSE_MS` 30_000 → 10_000；展开面板与收起态悬浮入口共用该计时；面板内指针/键盘/滚轮/触摸/输入/聚焦及问候气泡悬停均视为互动并重置/暂停计时；问答请求进行中仍暂停归边。
- 语义收紧：`autoCollapsePaused` 仅保留 `chatLoading`，不再因输入框仅聚焦或留有未发送草稿无限暂停；停止输入满 10 秒仍收回右侧箭头，重开面板草稿保留。悬停/聚焦问候气泡时同步暂停归边倒计时，移出后恢复。
- 文案/测试：`XiaoXiWardrobe.vue` 显示「自动散步 · 10 秒无操作归边」；`XiaoXiAssistant.test.ts`、`XiaoXiWardrobe.test.ts` 更新 10 秒断言与草稿/聚焦/加载中行为用例；`tests/e2e/xiaoxi_dock_verify.mjs` 同步 10 秒节奏。
- 真实验收：新增 `tests/e2e/xiaoxi_idle_10s_verify.mjs`（Edge headless，student_a，1440×900）exit 0：8 秒仍展开、约 11 秒内自动收起为右侧箭头、留草稿停止输入后同样收起、重开草稿保留、无脚本错误；证据 `docs/evidence/xiaoxi-idle-10s-20261230/`。
- 说明：定向 8 项计时测试通过；同文件其余失败项与并行会话正在接入的 `xiaoxiFrames.ts` 桌宠精灵图集有关，非本次改动引入。

### 2026-12-30 14:38 修复小析助手点击/归边后站位被重置到右侧边栏
- 根因：`useXiaoXiPet` 只有一份 `position`，`returnFromEdge()` 在非散步模式下强制把 x 设为 `viewport.width - baseSize`，`collapseToEdge()` 也将贴边坐标写回 `position` 并持久化，因此用户自定义站位在开/关面板或 10 秒归边后永久丢失。
- 修复：新增独立 `homePosition` 保存用户摆放站位、`lastEdgeY` 保存侧边箭头高度；`restoreHomeStaging()` 在关闭/从侧边箭头打开时恢复原站位（巡逻模式仍回巡逻轨道）；`collapseToEdge()` 只切换右侧箭头并记住箭头 y，不再改写 `homePosition` 或 localStorage；箭头上下拖动仅更新 `lastEdgeY`；自由拖动/切回自由态/停靠角落后才更新 `homePosition`；缩放与窗口变化只做视口钳制。
- 单测：`XiaoXiAssistant.test.ts` 更新 4 项旧“关闭贴右”断言，新增“自定义站位点击打开/关闭后保持原位，10 秒归边箭头与再次开关面板都不覆盖原站位”；位置与 10 秒计时相关 17 项通过；`vue-tsc --noEmit` 通过。
- 真实验收：新增 `tests/e2e/xiaoxi_position_keep_verify.mjs`（Edge headless，student_a，1440×900，关闭自动散步）exit 0：拖动到 (420,280) 后打开/关闭面板保持原位、静置 10 秒归边箭头不改写 localStorage、点击箭头打开/关闭回到原位、刷新页面仍恢复 (420,280)、errors=[]；证据 `docs/evidence/xiaoxi-position-keep-20261230/`。复跑 `xiaoxi_idle_10s_verify.mjs` exit 0。

### 2026-12-30 15:03 修复小析桌宠散步帧“来回鬼畜摆动”
- 根因：12 帧图集切片只统一了脚底 y≈307，横向重心不一致（idle/walk1/walk2/run 头部中心约 171.2/164.2/154.0/145.9），walk1/walk2 交替时整身横跳约 10px（渲染 96px 时约 3px），朝左翻转再放大跳位；同时 12 帧映射后 walk_1..4→walk1/walk2 仍按 150ms 切帧，可见步态周期 300ms，为原语义 600ms 的一半，频率翻倍加重抖动。
- 修复：新增 `frontend/scripts/align_xiaoxi_pet_frames.py`（原帧备份 `.runtime/xiaoxi-pet-frames-backup-20261230/`），将全部 12 帧头部/上躯干 alpha 加权质心统一对齐到 x=160（纵向 y 不变），重建 `xiaoxi-pet-sheet.png`（960×1280，3×4），`ATLAS_VERSION` 改为 `v=20261230-align1`；`useXiaoXiPet.ts` 的 walk 循环每个原始 key 停留改为 `Math.max(300, meta.durationMs)`，两可见帧各 300ms、完整周期 600ms，避免高频鬼畜切帧；`useXiaoXiPet.test.ts` 散步断言同步 300ms。
- 验证：`useXiaoXiPet.test.ts` 6 项通过；`XiaoXiPet` 5 + `xiaoxiFrames64` 6 + `xiaoxiFrames` 6 共 17 项通过；`vue-tsc --noEmit` exit 0；真实 Edge `tests/e2e/xiaoxi_pet_walk_jitter_verify.mjs` exit 0（对齐后 idle/walk1/walk2/run 头部锚点最大偏差 0.36px；散步 30×50ms 采样 framesSeen=[walk2,walk1]、totalDx=-121.83、reversals=0、maxStepBack=0、单帧停留均值 296.1ms、badAlternation=0、errors=[]）。证据 `docs/evidence/xiaoxi-pet-walk-align-20261230/`。
- 说明：仅改前端桌宠媒体切片、循环节奏与其测试，未动后端/DB/权限；原始帧已备份，对齐脚本幂等。

### 2026-12-30 15:08 小析桌宠升级 12 帧 3×4 CSS 雪碧图（单一事实源）与右键菜单收敛

- 渲染：`XiaoXiPet.vue` 以 `xiaoxi-pet-sheet.png`（960×1280，3 列 × 4 行，`background-size: 300% 400%`）CSS 雪碧图为默认单一事实源；支持 `frameOverrides` 预切片覆盖、图集探测失败→idle 预切片→「小析」文字兜底；底部对齐基线，地面阴影随 walk1/walk2/run/happy/rest 微调；移除旧徽章/帽子/腮红叠层。
- 状态机：`useXiaoXiPet.ts` 内部保留兼容动作实现，出口统一映射 12 帧（idle/walk1/walk2/run/chat_greet/ask_doubt/analyze/point_tip/hydrate/happy/exhausted/sleep）；提交问题先 chat_greet/ask_doubt 再 analyze；回答就绪 happy→point_tip；高负荷/低分 exhausted；运动休闲 hydrate、休息 sleep 持久化；散步 walk1↔walk2 交替、冲刺 run。
- 右键菜单恢复为「打开对话 / 重设大小 0.75×·1×·1.25× / 散步模式 / 运动休闲 / 休息模式 / 隐藏」等；`XiaoXiPetOverlay.vue` 移除 64 帧预设子菜单与腮红叠层；`XiaoXiAssistant.vue` 保持事件总线/戳一戳/看板事件钩子接线。
- 验证：小析相关单测 8 文件 119 项通过；`vue-tsc --noEmit`、`npm run build` 通过；Edge headless `tests/e2e/xiaoxi_pet_sprite_verify.mjs` 在 1280×720 / 1920×1080 全通过：12 帧接触表无串图、无破图、fixed 抽屉不挤压主内容、三档缩放、菜单标签、休闲/休息持久化、巡逻 walk1/walk2 交替；证据 `docs/evidence/xiaoxi-pet-sprite-20261230/`。

### 2026-12-30 15:16 小析桌宠全身化（6 帧题图切片 + 12 帧 CSS 雪碧图）独立复核与文档收尾（lead，未提交）

- 需求：把半身/悬浮贴纸小析升级为落地全身桌宠（用户提供 6 帧 2×3 题图 `2ef09836-8d36-4cf2-ac53-4f0053b96ffb.webp`；允许 CSS 雪碧图映射或切到 `src/assets/mascot/xiaoxi/`），保留 fixed 非挤压抽屉、后端与评分/权限契约，补 `useXiaoXiPet.ts` / `XiaoXiPet.vue`、右键菜单、气泡、拖拽、缩放、抽屉联动与卸载清理。
- lead 直接产出（14:11）：按 1/3 宽 × 1/2 高切 6 帧（idle/walk1/walk2/thinking/happy/sleep），同缩放 1.0512、512×512、底边统一 y=482；脚本 `.runtime/lead_xiaoxi6_extract.py`，归档 `docs/evidence/xiaoxi-6frame-slice-20261230/`（6 帧 + 深/浅预览 + 原图）。落盘：`frontend/src/assets/mascot/xiaoxi/{5xpngx4a4072.webp,idle,walk1,walk2,thinking,happy,sleep}.png`，并同步 `frontend/public/static/assistant/pet/xiaoxi-pet-{idle,happy,remind,rest,walk-a,walk-b}.png`（walk1→walk-a、walk2→walk-b、thinking→remind、sleep→rest）与 `desktop/public/assistant/pet/` 副本。
- 并行会话最终收口（已落盘，15:0x～15:12）：`XiaoXiPet.vue` 以 12 帧 3×4 CSS 雪碧图（`xiaoxi-pet-sheet.png` 960×1280，`background-size:300% 400%`、逐帧 `background-position`、`frameOverrides`→slice→文字回退、地面阴影随 walk/run/happy/rest、脚底基线、移除旧徽章/帽子/腮红叠层）为唯一渲染源；`useXiaoXiPet.ts` 状态机/巡逻/拖拽落回/缩放 0.75×·1×·1.25× 持久化/菜单/气泡/闹钟/运动休闲·休息模式/聊天与看板事件/清理；`XiaoXiPetOverlay.vue` 右键菜单（打开对话/闹钟设定/重设大小/散步模式/运动休闲/休息模式/最上层显示/互动与换装/停靠到角落/隐藏）与 10 秒归边；`XiaoXiAssistant.vue` 只保留抽屉/面板/互动卡与事件接线；`xiaoxiFrames.ts`/`xiaoxiFrames64.ts` 与 `align_xiaoxi_pet_frames.py` 帧对齐。
- lead 独立实跑（15:13～15:16，最新工作区）：`npm run typecheck` 0；`npm test -- --run` **73 文件 / 596 项通过**；`npm run build` 0（16.16s）；`tests/e2e/xiaoxi_pet_desktop_verify.mjs` **80/80**（15:12:39～15:14:13，1280×720/1920×1080；12 帧渲染、悬停 happy 气泡、右键菜单必需项、散步停靠栏、walk1↔walk2、休闲/休息持久化、拖拽钳制、双击摸摸头、闹钟、图集回退、无错误）；`xiaoxi_pet_sprite_verify.mjs` 断言失败 0（1280/1920；`report.json` 的 `contactSheetOk` 为脚本未回写恒 false，以 `failures=[]` 与断言为准）；`docs/evidence/xiaoxi-pet-walk-align-20261230/result.json`：30 样本 totalDx=-121.83、reversals=0、frames walk2/walk1、头部锚点偏差 0.36px、无 errors。
- 口径：当前运行时以 12 帧 3×4 雪碧图为单一渲染源（覆盖题图 6 状态语义并扩展 run/chat/analyze/point/hydrate/exhausted）；题图 6 帧切片保留在 `src/assets/mascot/xiaoxi/` 与 public pet 槽位作为直出帧/备用；后端、评分、权限、DB、`desktop/` 未改；未提交/推送。
- 边界：仅 Edge headless；未验证 Firefox/Safari、真机触屏/长按、深色主题 E2E、真实读屏/200%；模型不能读图，帧对齐与观感以 alpha/锚点数值 + 截图证据复核，建议人工目视 `docs/evidence/xiaoxi-6frame-slice-20261230/preview-*.png` 与 `xiaoxi-pet-sprite-20261230/` 截图。

### 2026-12-30 15:55 小析桌宠交互升级（Desktop Pet Overlay：悬停气泡 / 自定义右键菜单 / 缩放 / 闹钟 / 最上层 / 拖拽与钳制）

**需求**：把「小析」收起态升级为轻量桌面宠物悬浮层：固定无边框 + `translate3d` + 持久化缩放；拖拽/窗口缩放/弹层钳制不裁切；悬停/摸摸头 happy+腮红+短语气泡（冷却、自动收起，完整对话仍在抽屉）；自定义右键菜单（主菜单/闹钟设定/重设大小 0.75×·1×·1.25×·1.5×/散步模式/最上层显示 + 休闲/休息/穿搭/互动/停靠/隐藏；外部点击、Esc、滚动关闭）；轻量闹钟弹层（预设/指定时间/内容/取消，到点页内气泡+系统通知）；最上层 z-index + 宿主 alwaysOnTop hook；防遮挡与单滚动（1280×720 / 1920×1080）；资源缺失 `onerror` 安全回退。

**实现（仅前端，未改后端/接口/DB/权限/评分）**：
- `frontend/src/composables/useXiaoXiPet.ts`：封装 `useMascotPet` 的巡逻/暂停；位置/拖拽/重力落回/侧边箭头/缩放持久化（`xiaoxi.pet.scale.v1`、`xiaoxi.pet.lastX.v1`、`xiaoxi.pet.position` 兼容）；内部 64 帧语义状态机（提交 chat_greet/ask_doubt→analyze、回答 happy→point_tip、高负荷 exhausted、休闲 hydrate、休息 sleep、走路 walk→run、落回桥接、waking 520ms）经 `toXiaoXiSpriteFrame` 收敛到 12 帧出口；悬停/摸摸头气泡冷却（7s/4s、2.4s/2.6s）；右键菜单 outside/Esc/scroll 关闭与钳制；闹钟调度/持久化/`xiaoxi:alarm`；最上层 `xiaoxi.pet.topTier.v1` + `__xiaoxiSetAlwaysOnTop`/Tauri hook/事件；隐藏恢复/停靠。
- `frontend/src/components/XiaoXiPetOverlay.vue`：无边框 FAB（translate3d+scale）、`XiaoXiPet` 12 帧渲染、外层固定钳制语音气泡、11 项自定义右键菜单（主菜单/闹钟设定/重设大小 4 档/散步模式/运动休闲/拿出被子睡觉/切换穿搭/最上层显示/互动与换装/停靠到角落/隐藏）、闹钟弹层、隐藏恢复胶囊、安全停靠栏、腮红叠层。
- `frontend/src/components/XiaoXiPet.vue`：12 帧 3×4 雪碧图（`xiaoxi-pet-sheet.png?v=20261230-align1`），`frameOverrides`→图集→idle 预切片→文字“小析”回退链；阴影档位、睡眠呼吸/ZZZ/苏醒 520ms 哈欠过渡、减少动态效果；图集探测清理。
- `frontend/src/config/xiaoxiFrames.ts` / `xiaoxiFrames64.ts` / `xiaoxiFrames64Urls.ts` / `utils/xiaoXiPetBus.ts` / `utils/assistantWardrobe.ts` / `assistant.ts`：12 帧/64 帧配置、缩放四档、活动态、帧预设、事件总线、存储与资源清单。
- `frontend/src/components/XiaoXiAssistant.vue`：挂载 Overlay；事件总线（打卡/报告/低分/高负荷/补水/开心/指路/冲刺）、提交/回答帧触发、戳一戳映射（happy→pom_cheer 等）、品牌位 `XiaoXiPet`、抽屉/问候/换装/10 秒归边/自定义站位联动。
- 测试：`useXiaoXiPet.test.ts`（8）、`XiaoXiPet.test.ts`（7）、`xiaoxiFrames.test.ts`（6）、`xiaoxiFrames64.test.ts`（6）、`XiaoXiAssistant.test.ts`（62）、`XiaoXiMascot.test.ts`（12）等；新增 `tests/e2e/xiaoxi_pet_desktop_verify.mjs`。

**验证（实跑，最终合并状态）**：前端全量 `vitest run --maxWorkers=2` **73 文件 / 597 项通过**；`vue-tsc --noEmit` exit 0；`vite build --outDir ../.runtime/xiaoxi-pet-build --emptyOutDir` exit 0（10.91s）；Edge headless `node tests/e2e/xiaoxi_pet_desktop_verify.mjs` exit 0，**80/80 检查通过、0 错误**（1280×720：停靠栏 112/占位 112、桌宠 (1172,616,96×96)、悬停 chat_greet+腮红+气泡 (854.1,638,232×55.2) 与 7s 冷却、菜单 11 项/外部关闭/Esc/滚动关闭、抽屉 1024→1024 单滚动、1.25×→120px 刷新保持、最上层 36→2100+hook+刷新保持、散步 off/on、拖拽钳制→重力落回 (1148,592) 落点持久化、闹钟 5 分钟/指定时间/到点气泡+事件、摸摸头 4s 冷却；1920×1080：页尾 967.8≤968 重叠 0、1.5×→144px、贴边菜单/气泡、抽屉 1328→1328；图集缺失→idle 预切片、图集+idle 切片缺失→文字占位，均无破图）。证据 `docs/evidence/xiaoxi-pet-desktop-20261230/`（README、result.json、15 张实机截图、2 张总览）；设计/验收 `docs/小析桌宠交互与桌面行为_需求与验收.md`。  
**说明**：并行会话在共享工作区同时完成 12 帧雪碧图/64 帧内部状态机、10 秒归边、自定义站位、散步帧对齐、24 帧候选资源与 64 帧预加载；本条目记录合并后最终状态（12 帧渲染出口 + 64 帧内部语义）。拖拽采用“拖拽期间可移开查看被挡内容、松手重力回到底部安全停靠栏”；缩放菜单按需求保留 0.75/1/1.25/1.5 四档；右键首项按需求标注“主菜单”（hint 打开对话/AI 抽屉），原并行验证中的“打开对话”文案以本版本为准。

### 2026-12-30 16:14 小析桌宠 64 帧 QQ-Pet 分层程序化状态机（散步防抖 + 拿出被子睡眠 + 渐进 ZZZ + 穿搭/持久化）

**需求**：在 64 帧逐帧 PNG 单帧/图集基础上，以分层程序化合成修复散步来回鬼畜摆动；补全“拿出被子/枕头 → 掖好 → 呼吸 + 渐进 z/Zz/Zzz”三阶段睡眠与唤醒收被/哈欠；只允许 walk_/run_ 方向性位移翻面，脚底基线 50% 100% 锚定；菜单补“拿出被子睡觉”与 4 套穿搭切换；持久化 lastX；不改后端 API、评分规则、权限与 fixed 非挤压 AI 抽屉，不请求外部生图。

**实现（仅前端 UI/状态机）**：
- `frontend/src/components/XiaoXiPet.vue`：外层 scale（50% 100%）→ 阴影/内联 SVG 被子枕头 → facing（仅 walk_/run_ 且 direction=left 才 scaleX(-1)，睡眠/正面永不翻面）→ gait（walk_1/3 与 walk_2/4 轻微左右重心倾斜/压缩，无 translateY 垂直跳动）→ breath（待机轻呼吸、sleeping 3.8s 呼吸、tuck 350ms、wake 520ms、landing）→ stage/img（同步换 src、`transition:none`）；walk/run 阴影按步帧同步压缩（walk 0.9/1.02、run 0.88/1.03/0.9）；三阶段睡眠 `deploy_prop(450ms) → tuck_in(350ms) → sleeping`，唤醒 250ms `is-dismissing` 折叠被子 + 520ms 哈欠；`reducedMotion` 直接静态 sleeping 并禁用动画；回退链当前帧/override → 当前穿搭 idle → 内置运动装 idle → 文字「小析」；卸载清理全部 sleep/wake 定时器。
- `frontend/src/composables/useXiaoXiPet.ts`：散步步进 `WALK_STEP_INTERVAL_MS=180`；`wakeFromRestMode()` 在点击、摸摸头、拖拽 pointerdown、主抽屉打开、AI 提交/回答、开心/指路/提醒/高负荷/低分/补水/打卡/报告等事件先退出 rest 并清持久化与提示帧；rest 模式直接进入 `sleep_pillow`（不再先喝水缓冲）；`loadAssistantPetLastX/saveAssistantPetLastX` 接入初始化与 350ms 节流保存、卸载立即落盘。
- `frontend/src/components/XiaoXiPetOverlay.vue`：菜单“休息模式”改为“拿出被子睡觉”（保留 `data-action="rest"`）；在「穿搭与帧预设」子菜单内整合“切换穿搭”（运动装/休闲装/复习装/休息装，`data-outfit`，点击 `pet.setOutfit` 持久化）；`<XiaoXiPet>` 透传 `:waking`；移除外层 `.xiaoxi-fab--walking` 的 `xiaoxi-walk-bob` 垂直跳动动画。
- 测试：`XiaoXiPet.test.ts`（7，三阶段睡眠/唤醒收被/仅 locomotion 翻面/脚底锚点/阴影步帧）；`useXiaoXiPet.test.ts`（11，含休息中点按/AI 唤醒并清 rest、lastX 节流落盘）；`XiaoXiAssistant.test.ts`（64，含穿搭子菜单 4 套）；新增 `tests/e2e/xiaoxi_pet_64_sleep_walk_verify.mjs`。

**验证（实跑）**：`npx vue-tsc --noEmit` exit 0；`npx vitest run XiaoXiAssistant/XiaoXiPet/useXiaoXiPet --maxWorkers=2` **3 文件 / 82 项通过**；`npm run build` exit 0（23.78s）；Edge headless `node tests/e2e/xiaoxi_pet_64_sleep_walk_verify.mjs` exit 0：1280×720 与 1920×1080 散步 `walk_3/walk_4/walk_1/walk_2`、reversals=0、平均步帧 166.5/171.5ms、阴影同步 0.9/1.02、2 种步态、抽屉前后 main/content 压缩 0；睡眠时间线 `deploy_prop → tuck_in → sleeping`（被子+枕头出现→掖好→呼吸 3.8s + z/Zz/Zzz 错峰 0/1.25/2.5s、4.2s）；唤醒 `wake` 阶段、250ms 被子移除、520ms 后 waking=false/zzz/yawn 清理、恢复 walk_3；errors=[]；证据 `docs/evidence/xiaoxi-pet-64-sleep-walk-20261230/`（result.json + 6 张截图）。

**边界**：仅 Edge headless；未人工目视全部 64 帧与真机触屏；未做全量单测回归（前序基线 73 文件/597 项；本轮仅定向 3 文件 82 项 + 构建 + 真实 Edge E2E）；未改后端/DB/评分/权限/desktop；未提交/推送。

### 2026-12-30 16:25 小析全身落地桌宠（修复半身贴纸 / 去徽标与睡帽 / 地面阴影 / 行走翻面 / 自然停步 / 气泡与菜单）

**问题**：收起态小析此前像“半身/头部贴纸”悬浮，缺少脚底落地、行走帧与地面阴影；圆形“休/运”徽标和紫色睡帽/配饰叠层直接压在角色上，显得像贴纸；缺少自然停步、点击/睡眠语气泡；菜单项与缩放档位需要收敛（打开对话/散步模式/休息模式/重设大小 0.75·1.0·1.25/隐藏）。

**改动（仅前端，未改后端 API/评分/权限/抽屉布局）**：
- 渲染：`XiaoXiPet.vue` 保持 64 张独立全身 PNG 逐帧 `<img>`（`frames-64/r0c0..r7c7`，320×320，脚底基线 y≈300），`object-fit: contain` + `object-position: bottom`，舞台/FAB `align-items: flex-end`，底边严格锚定地面线（巡逻 `视口高-8`、安全角 `视口高-12`）；地面椭圆阴影新增 `xiaoxi-shadow-step`（walk 0.42s / run 0.28s）与 `xiaoxi-shadow-breathe`（idle/睡眠 3.8s）脉动；`prefers-reduced-motion` 关闭全部阴影/呼吸/ZZZ/哈欠动画；失败回退链保留（当前帧→idle→文字）。
- 去叠层：`XiaoXiMascot.vue` 删除圆形徽标、睡帽/月亮/眼镜/哑铃等全部 SVG 配饰叠层，仅保留 `data-outfit/data-accessories` 数据标记；桌宠/问候/对话头像不再出现“休/运/复”圆徽标与帽子。休息/睡眠状态改由 `sleep_pillow→sleep_blanket→nod_doze` 全身帧 + 轻量 `zzZ…` 气泡表达。
- 状态机：`useXiaoXiPet.ts` 普通/巡逻态改用 `transform: translate3d(x,y,0) scale(s)` 定位（`left/top:0`，`data-pet-x/y` 暴露坐标）；`PATROL_WALK_MS=4200` 短巡逻 → `patrolIdle` 自然停步 2100ms（idle 帧、坐标保持、阴影呼吸）→ 恢复；悬停/拖拽/菜单/抽屉/活动态/归边/苏醒均可打断并暂停，悬停离开 150ms 后重新计时；边界 `scaleX(-1)` 翻面仅作用于 facing；拖拽钳制 + 松手重力回到底边地面线并持久化；点击新增短问候气泡（`chat`，2.2s 收起、3s 冷却）且在抽屉打开时保持可见；休息/睡眠 zzZ 气泡 3s 自动收起、每 9s 续一次；保留原有悬停/摸摸头气泡冷却。
- 菜单/缩放/隐藏：`XiaoXiPetOverlay.vue` 休息项标签改为“休息模式”（保留拿出被子睡觉三阶段睡眠）；`XIAO_XI_PET_SCALE_MENU_OPTIONS = [0.75, 1, 1.25]` 三档（1.5 仅历史兼容）；“打开对话/散步模式/休息模式/重设大小/隐藏”必需项齐全，原有闹钟/置顶/穿搭/换装/停靠作为次选项保留；外部点击/Esc/滚动关闭、贴边钳制、隐藏恢复与 `scale/patrol/hidden` 持久化沿用并重测。
- 交互/文案：`assistantWardrobe.ts` 新增 `MASCOT_CLICK_GREETINGS`、`MASCOT_SLEEP_BUBBLE_TEXT`、`assistantClickGreetingText`；品牌位继续 `XiaoXiPet`，问候/对话头像继续无叠层 `XiaoXiMascot`。
- 测试：`XiaoXiPet.test.ts`（10）、`useXiaoXiPet.test.ts`（12，新增“短巡逻→自然停步→恢复/悬停打断”“休息 zzZ 气泡与点击问候冷却”）、`XiaoXiMascot.test.ts`（14，改为断言无徽标/配饰叠层）、`xiaoxiFrames.test.ts`（3 档）、`XiaoXiAssistant.test.ts`（64，坐标改读 `data-pet-x/y`）；新增 `tests/e2e/xiaoxi_pet_grounded_verify.mjs`（76 项）。

**验证（最终合并状态）**：前端全量 **73 文件 / 606 项通过**；`vue-tsc --noEmit` exit 0；`vite build` exit 0（13.31s）；Edge headless E2E **76/76 通过、0 错误**（1280×720：全身 `<img>` immutable contain/bottom、FAB bottom 712=720-8、无徽标叠层 0、walk_1..walk_4 交替、translate3d 位移 x 1125→1032、4.2s/2.1s 自然停步、悬停/菜单暂停、菜单必需 5 项 + 3 档缩放、1.25×→120px 持久化、隐藏/恢复、拖拽落回 bottom 712、休息 zzZ 气泡、点击问候气泡不裁切、页尾 608≤608 重叠 0；1920×1080：bottom 1072=1080-8、页尾 967.8≤968 重叠 0、1.25×、右下菜单/落地、抽屉 1328→1328 单滚动；500×800：默认安全角、左边界自动翻面朝右 x 60→106；1440 reduced-motion：不散步/不占位/阴影 none/静止；行走帧失败→idle 默认图、全帧失败→文字“小析”、休息套装+配饰无徽标）。证据 `docs/evidence/xiaoxi-pet-grounded-20261230/`（README、result.json、20 张实机截图、2 张总览）；设计与验收 `docs/小析全身落地桌宠_需求与验收.md`。
**并行说明**：共享工作区并行会话同时完善了 64 帧睡眠三阶段（铺被/掖被/呼吸）、穿搭/帧预设子菜单、10 秒归边与自定义站位；本条目为合并后的最终状态。菜单保留了原需求的闹钟/置顶/穿搭/换装/停靠等高级项（必需 5 项齐全）；行走保留 4 帧以获得更自然步态；1.5× 仅历史兼容；未提交/推送。

### 2026-12-30 16:30 小析桌宠 living micro-animations：姿态校准眼睑眨眼 + 分层多速率呼吸/喘气恢复（消除木偶感）

**需求**：为小析桌宠消除“伪人/木偶感”：按姿态校准的 SVG 眼睑层自主眨眼（2.8–6.5s 随机间隔、约 15% 双眨、70ms 闭→30ms 保持→110ms 睁），分层枢轴呼吸（idle/chat/analyze 3.6s 平静、sleep 4.8s 深慢、exhausted/pant 0.96s 喘气 + 汗珠粒子 + 1.9s 恢复后缓回），以及 pat/hover 触发眨眼、低分/高负荷/冲刺结束/高处落地触发喘气；不改后端 API、评分规则、权限与非挤压 fixed AI 抽屉，不生成或请求新图片。

**实现（仅前端 UI/状态机）**：
- `frontend/src/components/XiaoXiPet.vue`：新增 `blinkSignal`/`panting` props；在 `.xiaoxi-pet__stage` 内叠加 `viewBox 0 0 100 100` 眼睑 SVG（`pointer-events:none`、`preserveAspectRatio="xMidYMax meet"`，肤色补丁 `#fadfcc` + 下眼睑弧线），按 28 个睁眼姿态（idle/walk_1..4/run_1..3/chat/analysis/read_sit 等）校准左右眼中心与 outfit 偏移表（4 套穿搭共用 64 帧身体像素，偏移均为 0），睡眠/闭眼/眩晕/ko/捂脸等姿态自动不渲染；眨眼由 `BLINK_TOTAL_MS=210`（70+30+110ms）+ 2.8–6.5s 随机定时器 + 15% 双眨驱动，`reducedMotion` 不渲染且清定时器；呼吸拆分为独立阴影 sibling + 脚底锚定 breath 层（`transform-origin:50% 100%`），新增 calm 3.6s（translateY -1.5px~+0.5px、scale 1.008/0.992~1.0/1.012）、sleep 4.8s、pant 0.96s（更强肩胸起伏 + 轻微前倾）、recover 1.9s 四套 keyframes，并加 2 颗 CSS 汗珠粒子；睡眠三阶段/被子/ZZZ/唤醒哈欠逻辑保持不变，仅睡眠呼吸改为 4.8s；卸载清理眨眼/喘气恢复/睡眠定时器。
- `frontend/src/composables/useXiaoXiPet.ts`：新增 `blinkSignal`/`triggerBlink`/`panting` 状态与 `triggerPantingRecovery`（默认 3s 自动结束）；`pat()`、`onHoverStart()` 递增眨眼信号（hover 时闭眼 wave_happy，移开回到 idle 立即补眨眼）；`triggerExhausted`（含 `triggerHeavyLoad`）与 `triggerLowScore` 触发喘气；`setSprintMode(false)`（由开转关）触发 2.6s 恢复；`applyDockResult` 在 `dropHeight>=60` 的高处落地触发 3s 喘气；卸载清理 pantingTimer。
- `frontend/src/components/XiaoXiPetOverlay.vue`：`<XiaoXiPet>` 透传 `:blink-signal` 与 `:panting`（保留“拿出被子睡觉”与 4 套“切换穿搭”）。
- 测试：`XiaoXiPet.test.ts` 新增自主眨眼/眨眼定时器/多速率呼吸喘气 3 项（共 10 项）；`useXiaoXiPet.test.ts` 新增 pat/hover 眨眼与低分/高负荷/冲刺喘气恢复 1 项（共 12 项）；新增 `tests/e2e/xiaoxi_pet_living_verify.mjs`；同步旧 E2E 睡眠呼吸断言 3.8s→4.8s。

**验证（实跑）**：`cd frontend && npx vue-tsc --noEmit` exit 0；定向单测 `XiaoXiPet/useXiaoXiPet/XiaoXiAssistant` **3 文件 / 86 项通过**（10+12+64）；`npm run build` exit 0（30.76s）；旧回归 `node tests/e2e/xiaoxi_pet_64_sleep_walk_verify.mjs` exit 0（散步/睡眠/唤醒/抽屉不挤压，睡眠呼吸 4.8s）；新增 `node tests/e2e/xiaoxi_pet_living_verify.mjs` exit 0（真实 Edge headless 1280×720 / 1920×1080）：idle 眼睑 2 眼校准 transform `translate(41.7 43.3)`/`translate(58.6 43.3)`、补丁填充 `rgb(250,223,204)`、`pointer-events:none`；hover→闭眼 wave_happy 隐藏眼睑→移开补眨眼 opacity 0→1→0、动画时长 0.21s；idle 3.6s / sleep 4.8s / pant 0.96s / recover 1.9s / 缓回 3.6s；睡眠 ZZZ `z,Zz,Zzz` 且眼睑隐藏；喘气 2 颗汗珠 1.15s 动画且结束移除；breath 锚点均为脚底中心（`42px 84px` / 84×84），阴影不包含在 breath 层；抽屉打开前后 main/content 压缩 0；errors=[]；证据 `docs/evidence/xiaoxi-pet-living-20261230/`（result.json + 各视口截图 + 1920 特写）。校准文件 `.runtime/xiaoxi-living-calibration/`（key-frames-grid、uncertain-grid、eyelid-preview、all_eyes.py 等）。

**边界**：仅 Edge headless；未人工目视全部 64 帧眨眼与 4 套穿搭逐一截图；未做全量前端单测回归（前序基线 73 文件/597 项）；未改后端/DB/评分/权限/desktop；未提交/推送。

### 2026-12-30 18:12 归档「小析穿搭接入过程性文件包」（Codex 压缩包）

- 来源与归档：用户提供 `C:\Users\ASUS\Downloads\pet_outfit_integration_pack.zip`（4,102 B，4 个文件）；已解压并归档到 `docs/evidence/xiaoxi-outfit-integration-pack-20261230/`（`pet_outfit_integration_pack.zip` 原件 + `extracted/` 解压文件 + 本目录 `README.md` 审阅记录）。仅归档与写入过程文档，未替换/接入运行时。
- `README.md`（829 B）：写明「Codex 接入过程性文件包」；4 张 `spritesheet_all.png` 挂载时并发预加载、切换装扮只替换 `drawImage` 纹理源实现零闪烁；统一脚底锚点 `anchor { x: 0.5, y: 1.0 }` 与等比缩放。
- `PetCanvasRenderer.vue`（3,542 B）：Vue 3 示例渲染组件；props `outfitId: 'sport' | 'training' | 'review' | 'rest'`（默认 `sport`）、`scale`（默认 1）、`width/height`（默认 320×320）；并发预加载 4 套图集（`Image.decoding='async'`，失败 `console.warn` 不阻塞）；rAF 循环按 `frameIndex * frameWidth` 与 `cfg.row * frameHeight` 裁切，`dx = x - drawW * anchor.x`、`dy = y - drawH * anchor.y` 保持脚底锚定；监听 `outfitId` 调 `fsm.setOutfit()`，组件卸载 `cancelAnimationFrame`，`defineExpose({ fsm, preloadAllOutfits })`。
- `PetAnimationFSM.ts`（3,119 B）：`OutfitId = sport | training | review | rest`；`PetAnimState = idle | walk | run | jump | fall | rest | cheer`；`DEFAULT_ANIM_CONFIGS` 为 idle(row0,4帧,6fps,循环)、walk(row1,6帧,10fps,循环)、run(row1,8帧,14fps,循环)、jump(row2,4帧,12fps,单次)、fall(row2,2帧,8fps,循环)、rest(row3,4帧,4fps,循环)、cheer(row3,6帧,10fps,单次)；`setOutfit()` 仅更新 `outfitId`，不重置状态/帧进度/时间/坐标/缩放；锚点固定 `{ x: 0.5, y: 1.0 }`，`setScale()` 下限 0.1。
- `outfits_manifest.json`（969 B）：`version 1.0.0`、`anchor {0.5, 1.0}`、`scaleMode aspectFit`、`defaultOutfitId sport`；4 套为 `sport` 运动装、`training` 训练装、`review` 复盘装、`rest` 休息装；每套 `spritesheet` 指向 `./assets/outfits/{id}/spritesheet_all.png`，帧尺寸 `256×256`、`8 列 × 4 行`。
- 对照与边界（未改代码）：过程包 ID `sport/training/review/rest` 对应当前 `xiaoxiWardrobe` 的 `sport/casual/study/rest`（旧 legacy 映射 `casual→training`、`study→review`）；当前仓库无 `assets/outfits/*/spritesheet_all.png`，运行时 Canvas 图集为 `living/v4/spritesheet_all.png`（1600×800，200×200 单元格 8×4），静态穿搭为 `wardrobe/*/f00..f15.{webp,png}`（320×320）；过程包为 7 个基础状态，当前 `src/pet/animationConfig.ts` 为 14 状态（含盖被子/拖拽跌落链）。本轮未修改任何前端、后端、资源、依赖或数据库文件。

### 2026-12-30 18:20 小析桌宠「拟真交互动画系统」（FSM + Canvas/雪碧图 + 物理 + 调试台 + 前后端持久化）

**目标/流程**：按「盘点 → 设计 → 编写测试 → 实现 → 联调验证 → 交付」完成：前端负责全部实时交互与渲染；后端仅做状态快照/交互日志/亲密度持久化（无轮询、无 WebSocket 逐帧指令）；未改既有业务/评分/权限/抽屉布局。

**资源**：解码 `xiaoxi_spritesheet_pack_v4`（32 帧/1600×800/8×4/单格 200×200/底部锚点 0.5,1.0），放入 `frontend/src/assets/mascot/xiaoxi/living/v4/` 与 `frontend/public/pet/v4/`（完整包：frames/sheets/preview）。

**实现（最终合并态，含并行会话 v5 运行时）**：
- 时间线/FSM：`src/pet/pet_timeline_v5.json`、`PetAnimationFSM.ts`（14 状态：idle/walk/run/seek_blanket/grab_blanket/cover_blanket/sleeping_loop/wake_up/grabbed/falling/impact_fall/recover + greet_chat/think_analyze/emotions_happy/emotions_negative/exhausted_hydrate；priority/interruptible/nextState；sleep 链 4.4s、impact 1200ms、recover 800ms；falling 重力/地面/边界；dt≤50ms）；`PetCanvasRenderer.vue`（v5 运行时 + 锚点/物理/渲染 + pendingGrab 延迟衔接 + canvasMotion 锚点桥接）；`animationConfig.ts`（32 pose 图集/帧表/动作表 + `validatePetAnimationConfig`）；`fsm.ts`/`physics.ts`/`engine.ts`（独立纯 TS 基线：enter/update/exit、抢占/排队/超时、重力反弹/静止/边界）。
- Canvas 渲染：`renderer.ts`（单 canvas、离屏 pose 缓存、DPR=min(dpr,2)、分层被子底层→桌宠→上层遮罩、拉伸/压扁/呼吸/晃动、尘土/zzZ 粒子、图集失败程序化小析回退）；`renderMath.ts`（DPR/帧解析/缓动/姿态/被子场景）；rAF 循环、切后台时钟重置、卸载清理 rAF/监听/缓存；循环内不切 `<img>.src`、不测 DOM、不写 Vue ref。
- 交互/调试：透明 FAB 命中层承接点击/右键/拖拽；Canvas 层 `pointer-events:none`；`xiaoxi-fab--living` 隐藏旧 64 帧 DOM 精灵（jsdom/无 Canvas 自动回退）；调试台（DEV + `?xiaoxiPetDebug=1`/`xiaoxi.pet.debug.v1`/`Alt+Shift+P`）显示 FPS/状态/姿态/进度/坐标/速度/被子/DPR/同步/亲密度，按钮 盖被子睡觉/唤醒/触发跌落/重置位置；`window.__xiaoxiPetLiving` 仅调试暴露。
- 同步：`petStateSync.ts`（初始化 GET 一次、关键节点 700ms 防抖 POST state+interactions、客户端幂等键、离线后本地降级不再刷请求、失败不阻塞）；`petStateApi.ts`（`/api/pet/*`，Cookie+CSRF）；恢复被子/睡眠快照；菜单「休息模式」与调试按钮共用链路。
- 既有行为桥接：`useXiaoXiPet.ts`/`useMascotPet.ts` 新增 `canvasMotion`（引擎驱动 FAB 在睡眠/跌落期间对齐，避免命中区/气泡脱节）；`XiaoXiPetOverlay.vue` 挂载 `XiaoXiPetLiving` + `xiaoxi-fab--living`。并行新增 `utils/petBehavior.ts`（16 动作行为大脑）与相关测试。

**后端**：`V29__pet_state_and_interactions.sql`（`pet_states` / `pet_interactions`，FK/唯一键 `(user_id,idempotency_key)`/索引）；`PetController`/`PetService`/`PetState`/`PetInteractionLog`/Mapper/DTO*7；`SecurityConfig` 仅增 `/api/pet/**` authenticated（CSRF 保持）；原始 JsonNode 严格校验返回精确 422 `fieldErrors`；事务+唯一键保证并发幂等；`PetStateIntegrationTest` 10 项。18080 已用 fat jar（35,056,525B）重启（PID 41432），开发库 V29 增量迁移成功。

**验证（实跑）**：前端 `vitest` **83 文件 / 696 项通过**；`vue-tsc --noEmit` exit 0；`vite build` exit 0（13.87s）；Edge headless E2E `tests/e2e/xiaoxi_pet_living_verify.mjs` **62/62 通过、0 错误**（1280：Canvas 1280×720、FPS 59.9、rAF 60.7/p95 16.8ms、非透明像素 1310、sleep 链 4 阶段自动衔接+分层被+zzZ+持久化 +5、wake +2、拖拽 grabbed(699,358)→falling(vy 736)→impact(712)→recover→idle + drag_drop+1/fall_recover+3、falling 再抓排队→recover 衔接 grabbed、seek 中抓起立即打断、调试跌落/重置 (1232,708)、菜单休息 + 唤醒、1920 canvas/跌落/同步、reduced-motion、离线仍入睡、图集失败回退程序化、调试门控）；后端 `PetStateIntegrationTest` 10/10、组合回归 28/28 BUILD SUCCESS、全量 `mvn test` exit 0（surefire 35 类/269 项 0 失败 0 错误）、`mvn -DskipTests package` exit 0。证据 `docs/evidence/xiaoxi-pet-living-system-20261230/`（README、result.json、28 截图、2 总览）；设计与验收 `docs/小析桌宠拟真交互动画系统_需求与验收.md`。未提交/推送。

### 2026-12-30 小析桌宠 v6 全穿搭素材接入（未提交）

按用户提供的 `C:\Users\ASUS\Downloads\xiaoxi_codex_bundle_v6_all_outfits.zip`（21,981,273 B，SHA-256 `c6bdbb05df64f6d0e8787c14ab6dd7865a096eece66383e9770e1450eb9e507d`）替换/补齐 4 套穿搭的 32 帧动作素材，并接入现有 Canvas 主视觉与 DOM 回退；未改后端、Flyway、数据库、权限/评分/模型逻辑，未提交/推送。

**素材包核查**
- zip 共 239 条目（`.png` 220、`.mp4` 11、`.md` 2、`.json` 3、`.ts` 2、`.html` 1）；`public/pet/outfits/` 有 4 套：`sport` 运动装、`training` 训练装、`review` 复习装、`rest` 休息装。
- 每套 32 张单帧（全部 `200×200` RGBA 透明底 PNG，无 webp）、`spritesheet_all.png`（`1600×800`，8×4、`200×200/格`、anchor `{0.5,1.0}`）、11 张 `sheets` 条图；另有 11 个 `.mp4`、包内 `public/pet/v4`（与当前仓库 v4 一致）、旧示例 `PetAnimationFSM/timeline`（未覆盖现有 14 状态实现）。
- 完整性：4×32=128 帧均存在，无缺失/空帧/套内重复；PNG 均有有效透明通道；源帧不透明脚底 y=189（7 帧）/190（25 帧），偏差 ≤1px。单帧与合图同位置裁剪存在轻微边缘像素差（现有 v4 同样如此），数量/命名/尺寸/锚点一致。

**接入与配置**
- 保留现有规范穿搭 id（`sport/casual/study/rest`）与旧 localStorage，兼容映射为：`sport→sport, training→casual, review→study, rest→rest`；`XiaoXiWardrobe.ts` 同步包内显示名/提示/主题色：运动装 `#2E7D6B`、训练装 `#C87A2B`、复习装 `#4A78A8`、休息装 `#7D68B0`（旧 `assistantWardrobe` 主题色一并同步）；因 `casual` 更名为训练装，上下文闲聊/休闲建议改为运动装，避免标签语义错位。
- Canvas：新增 `frontend/public/pet/outfits/{sport,training,review,rest}/spritesheet_all.{webp,png}`（8 文件，webp 优先、png 回退；PNG 与包内一致）；`PetRenderer.loadAtlas` 支持切换并保留旧图集至新图集就绪，`PetCanvasRenderer` 监听穿搭、按 webp→png 尝试并在挂载时预加载 4 套图集；默认运动装仍先加载现有 `/pet/v4/spritesheet_all.png`（同素材）以保留既有离线/图集失败降级路径。
- DOM 回退：按映射 `idle→idle, walk_a→walk_1, walk_b→walk_2, walk_c→walk_3, run→run_1, happy→happy_wave, angry→angry_pout, sad→cry_sad, surprised→shock_scare, doubt→think_q, greet→greet, analyze→lens_scan, point_tip→report_board, hydrate→hydrate, exhausted→exhausted_pant, fall_or_sleep→sleep_1`，将每套 32 帧中的 16 个代表姿态缩放为 `320×320`、webp+png，覆盖 `frontend/src/assets/mascot/xiaoxi/wardrobe/{sport,casual,study,rest}/f00..f15.{webp,png}`（128 文件）；`xiaoxiWardrobe.ts` 新增 32 姿态表/动作映射/图集元数据/图集预加载函数，补齐包内全部动作名到规范动作/睡眠的兼容别名；16 帧预加载函数加载新帧。
- `XiaoXiWardrobe.vue` 当前项判断改用归一化后的套装 id，修复新旧 id 混用时当前套装不高亮的问题。`frontend/public/static/assistant/` 与 `desktop/public/assistant/` 仍是旧 4 态/12 帧静态体系，无对应 32 帧 Canvas 键，未复制（避免无引用素材）；未复制 `sheets`/`mp4`/旧示例 FSM。临时解压目录 `_work/xiaoxi_bundle_v6/` 已清理，未将 zip 放入 `frontend/public/`。

**验证**
- 脚底基线：DOM 回退 64 帧中每套 16 帧 opaque bottom 为 y=303（4 帧）/304（1 帧）/305（11 帧），偏差 ≤2px（旧 320 素材为 302–306）；图集保持统一底部锚点；webp 与 png 的 alpha 通道均值差 0.0。
- 前端最终实跑（18:30，bundled Node/npm）：`npm run typecheck` 退出码 0；`npm test` **84 文件 / 707 项全部通过**；`npm run build` 退出码 0（Vite `built in 20.18s`，dist 已含 4 套 `.webp/.png` 图集）。新增 `rendererAtlas.test.ts` 2 项（图集切换成功、失败保留旧图集并可后续恢复）；`XiaoXiPet` 8、`xiaoxiWardrobe` 10、`XiaoXiWardrobe` 4、`useXiaoXiWardrobe` 4、`XiaoXiAssistant` 64 项通过。
- 证据：`docs/evidence/xiaoxi-wardrobe-v6-20261230/`（`README.md`、`asset-inventory.json`、`typecheck.log`、`test.log`、`build.log`）；未做四套穿搭逐一真人/浏览器截图验收，未验证小程序真机与主包体积；未改后端、未重启 18080。

### 2026-12-30 18:31 小析桌宠行为大脑（纯 TS 防重复状态机）+ 渲染/FPS 优化（lead，未提交）

**需求**：解决桌宠反复触发同一动作，抽出可复用微信小程序的纯 TS 行为状态机（`utils/petBehavior.ts`：`ActionSelector` 基础权重 + `cooldownMs` + `history` 最近 3 项防重复 + 播完回归 idle 安静期 8–20s；拖拽/点击/睡眠/天气/待办高优先级打断），接入 `XiaoXiPet`/上层并做渲染优化（仅 transform/opacity、`visibilitychange` 后台暂停定时器、清理反复触发源），补 Vitest（20 次随机零相邻重复/冷却/兜底 idle）与真实 1440px、390px FPS 实测。

**根因**：
1. Canvas 渲染器 `ambient()` 对一次性环境动作（`greet_chat` 持续悬停、`emotions_happy` 开心态、`exhausted_hydrate` 运动休闲）在 FSM 自动回归 idle 后仍满足触发条件，下一帧立刻重新进入 → 每 1.2–1.4s 重播同一动画（“反复触发同一个动作”主因）。
2. 桌面空闲缺少自然变化（DOM 待机静态 `idle`；休闲模式固定 4 帧循环反复）。
3. 帧循环 `setTimeout`、巡逻定时与调试轮询不随页面隐藏暂停，后台空转；旧循环/睡眠定时存在叠加与未复位风险。

**实现（仅前端 UI/行为/测试，未改后端/评分/权限/DB）**：
- 新增 `frontend/src/utils/petBehavior.ts`（纯 TS，不引用 window/document/localStorage；时钟/随机数/定时器可注入）：16 动作元数据表（权重/冷却 25–90s/时长/标签/64 帧与拟真图集姿态键）；`ActionSelector`（历史 3 项权重 0、冷却剔除、轮盘赌、空池返回 null 兜底 idle）；`PetBehaviorMachine`（安静期 8–20s → 1 个 One-shot → 回归 idle；拖拽 100 > 点击 90 > 待办 80 > 天气 75 > 睡眠 70 > 自动 10；`pause/resume` 供 Web visibilitychange 与小程序 onHide/onShow 复用；`forceAuto/snapshot` 验收辅助）；问候 6 条、待办 4 模板（`{count}`）、天气 5 类 × 3 条、睡眠 `zzZ...`、关怀 4 条文案映射。
- `useXiaoXiPet.ts`：行为机仅在安静待机、页面可见、无弹层/活动模式/帧预设/外部 cue/聊天提交时运行，其余情况暂停并保留剩余时长；`rawFrame` 消费行为帧（走路/睡眠/悬停/点击等更高优先级分支优先）；`onHoverStart`/`pat`/`greetOnClick` → 点击打断，`onPointerMove` 拖动开始/`onPointerUp` 松手 → 拖拽打断，`setActivityMode('rest')`/唤醒 → 睡眠打断，`interruptReminder` → 天气/待办打断（先唤醒休息并恢复行为机）；`visibilitychange` 暂停行为定时器、帧切换与巡逻定时、zzZ 轮询（`pageHidden` 纳入 loop 签名/巡逻资格/行为资格），回前台续跑；`dispose` 停状态机并移除监听；DEV 暴露 `window.__XIAOXI_PET_BEHAVIOR__`（snapshot/forceAuto/interruptReminder，生产不挂载）。
- `PetCanvasRenderer.vue`：空闲态优先渲染 `pet.behaviorPose`（动作结束由行为机清空，回归时间线 idle）；新增 `ambientLatch` 锁存一次性环境动作（播完回归 idle 后不再自动重播，触发条件变化/重置/拖拽/睡眠时解锁）；`tick` 在 `document.hidden` 时跳过推进与绘制，`visibilitychange` 重置时钟防跳帧。`XiaoXiPetLiving.vue` 调试 5Hz 轮询后台暂停；`XiaoXiPetOverlay.vue` 暴露 `data-behavior-state`/`data-behavior-action`；`useAssistantCompanion.ts` 新增 `onReminder(note, 'timed'|'manual')`（在互动卡片弹出前回调），`XiaoXiAssistant.vue` 定时天气/待办提醒 → `interruptReminder`。
- 渲染核对：所有 `xiaoxi-*` `@keyframes` 仅 `transform`/`opacity`/`translate`（E2E 扫描 15 个，0 违规）；菜单按钮颜色 transition 保留（非桌宠位移动画，不触发 reflow）。

**验证（lead 实跑）**：
- 新增 `src/utils/__tests__/petBehavior.test.ts` **26 项通过**：连续 20 次随机动作零相邻重复且最近 3 项不重复、历史权重 0、冷却生效/到期、候选为空兜底 idle、安静期 8–20s 上下界、自动循环 240s 无相邻重复、五类打断优先级与文案映射、pause/resume 安静期与动作期、停止/重启、源码无宿主对象/import 扫描。
- `useXiaoXiPet.test.ts` +3 = **15 项通过**：安静期 8s 自动抽 happy（frame `pom_cheer`/pose `happy_wave`）→ 播完回归 idle；天气提醒打断 + 映射气泡；休息模式中待办提醒唤醒接管（520ms 苏醒过渡后 `chart_pitch`）；visibilitychange 后台 30s 不抽动作、回前台续跑剩余安静期。
- 前端全量 **84 文件 / 707 项通过**；`vue-tsc --noEmit` 0；`npm run build` 0（`✓ built in 13.64s`）。
- Edge headless `node tests/e2e/xiaoxi_pet_behavior_fps_verify.mjs` **57/57**（1440×900、390×844 各 27 项 + 重复动作锁存专项 3 项，0 pageerror/console error；最新运行 18:42:17～18:43:46）：待机 FPS **59.9 / 59.9**（144 帧/2.4s，p50 16.7ms、p95 16.8ms、max 16.9ms/16.8ms、长帧 0）；动作播放期 FPS **59.9 / 59.9**；连续 6 次自动动作零相邻重复（1440：greet→greet_talk、doubt→think_q、exhausted→pant_bend、point_tip→chart_pitch、analyze→lens_scan、happy→pom_cheer；390：greet、hydrate、happy、analyze、surprised、angry），history≤3 且无重复、6 动作均进入冷却；动作后 **7626ms / 7609ms** 仍 quiet 无新动作；天气提醒打帧 `point_tip/chart_pitch/report_board` + 雨天文案气泡、待办提醒 3 项文案气泡、history 含 `point_tip`；后台 paused 且 `forceAuto()` 返回 null、回前台恢复 quiet；15 个关键帧 0 非合成属性；**重复触发修复专项**：持续悬停 5.2s 内 `greet_chat` 仅进入 **1 次**、运动休闲 5.4s 内 `exhausted_hydrate` 仅进入 **1 次**（修复前每 ~1.4s 重播）。证据 `docs/evidence/xiaoxi-pet-behavior-20261230/`（README、result.json、10 张截图）。

**边界**：仅 Edge headless（rAF 实测 59.9fps，不代表低端机/真机/120Hz）；未做 Firefox/Safari、真机触屏拖拽/长按、深色主题 E2E、真实读屏/200%；纯行为模块未接入小程序工程（本仓库无小程序端；无 window/document/localStorage、依赖可注入）；未改后端/DB/评分/权限；未提交/推送。E2E 中先关问候卡、用聚焦/失焦复位 10 秒自动归边（`wakePet`）属测试脚本处理，产品行为不变。

### 2026-12-30 18:30～18:36 登录页 UI/UX 视觉与交互优化（未提交）

**范围**：仅登录页 UI/UX；保留全部登录逻辑、表单字段、演示账号快捷填充、密码显隐、Caps Lock、忘记密码/注册入口与退出提示；未改后端、数据库、迁移、接口、移动端、桌面端；未新增依赖。

**实现**：
- `frontend/src/components/AuthShell.vue`：新增 `variant="login"`、`showDemoBadge` 与 `#decor` 插槽。登录 variant 使用 55/45 分栏、`#F4F6F5 → #EEF2F0` 浅灰绿渐变，去掉品牌区/卡片之间的硬分割线；品牌区 Logo 保留左上角、主标题放大加字距、3 条卖点改带图标特性列表，加入 4.5% 网格 + 6.5% 心率趋势矢量；卡片 20px 圆角、`rgba(15,23,42,0.08)` 1px 边框、弥散阴影；暗色主题切到全局暗色令牌。默认 variant 不变。
- `frontend/src/views/LoginView.vue`：演示规则徽章移入卡片标题行，品牌顶栏不再显示；46px 输入框、聚焦深绿描边 + 4px 外发光、自定义密码显隐按钮；忘记密码移至密码标签行并右对齐输入/按钮；按钮 hover 微抬升与 active 缩放；6 个演示账号改 2 列紧凑卡，仅保留角色徽章/姓名/账号/一句话权限（显示层剥离后端 note 的角色前缀，完整 note 保留 title）；点击显示「已填入」并 180ms 入场，手动修改输入即清除；底部一行说明默认密码 `Demo@1234` 与虚构数据。
- 退出「已安全退出」：保持 AppLayout/AccountCenter 原 `ElMessage.success` 逻辑；LoginView 挂载时给 body 加 `auth-login-page`，仅登录页激活期间将 ElMessage 样式化为顶部居中（top=16px）、999px 圆角、柔和阴影提示条；卸载移除。
- 修复 AuthShell 暗色局部变量选择器：使用 `:global(html.dark .auth-shell.auth-shell--login)`，避免只覆盖 `html.dark` 而被组件局部变量遮蔽。

**验证（最终实跑，18:35–18:36）**：
- `vue-tsc --noEmit` 退出码 0；`vite build` 退出码 0（11.01s）。
- `LoginView.test.ts` **17 项**、`PublicAuthPages.test.ts` **9 项**通过（新增 4 项）；全量 **84 文件 / 707 项通过**（含并行新增用例）。
- `node tests/e2e/login_redesign_verify.mjs` **35/35 通过**，6 张截图，pageerror 0、非预期 console/4xx-5xx 0（仅未登录 `/api/v1/me` 预期 401 共 7 次）；1366×768 / 1920×1080 均 55/45 且无页面滚动、按钮与演示区完整；390×844 单列、0 横向溢出；真实 `student_a` 登录/退出后「已安全退出」top=16、居中、自动消失；注册/找回页仍走默认 AuthShell。
- 证据：`docs/evidence/login-redesign-20261230/`（README、login-verify-results.json、6 PNG）；日志 `.runtime/login-redesign-20261230/`。

**边界**：仅 Edge/Chromium；未验证 Firefox/Safari、真机触屏、真实读屏、200% 缩放与高对比度；移动端允许纵向滚动；未做人工像素级目视；登录页浅色渐变与卡片阴影使用登录页作用域 CSS 变量；未改后端/DB/评分/权限；未提交/推送。

### 2026-12-30 18:45 小析行为/FPS 复核补记（lead，未提交）
- 并行会话 18:38 将 `PATROL_IDLE_MS` 2100→6500（防“刚停下又走”的抽动感，见 `docs/小析桌宠防抽搐与动作锁重构需求.md`）；`useXiaoXiPet.test.ts` 散步节奏断言已同步为 6.5s（15 项通过）。
- 在该版本上复跑 `tests/e2e/xiaoxi_pet_behavior_fps_verify.mjs`：**57/57**（18:42:17～18:43:46，0 errors）；待机/动作期 FPS 59.9；连续 6 次自动动作零相邻重复（1440：greet,doubt,exhausted,point_tip,analyze,happy；390：greet,hydrate,happy,analyze,surprised,angry）；动作后 7626/7609ms 仍 quiet；持续悬停 `greet_chat` 仅 1 次、运动休闲 `exhausted_hydrate` 仅 1 次；证据 README/result.json 已更新为最新一次运行。
- 全量复核：`vue-tsc --noEmit` 0；`npm test -- --run` **84 文件 / 707 项通过**；`npm run build` 0（12.84s）。说明：18:40 首跑全量出现 2 条来自 `AdminOpsOverview.test.ts` 的 Vue 过渡 rAF 未处理拒绝（并行登录/管理页测试区域的偶发 teardown 时序，与本模块无关）；18:41 复跑退出码 0、无未处理错误（日志 `.runtime/lead-behavior-fulltest3.log` 与 `lead-behavior-fulltest4.log`）。

### 2026-12-30 19:03 修复小析右侧收纳标签异常（悬停气泡/原生提示叠加，未提交）
**现象**：用户截图显示小析收回右侧边缘箭头（30×56 `<`）时，旁边仍冒出“不用着急，一点点来，我陪你慢慢练。”桌宠气泡，并叠加一块白色系统提示（截图中文本 `4e32-af2`）。全库与页面 DOM 均无 `4e32-af2`，该白框非应用代码渲染，疑似浏览器/扩展原生 tooltip；应用自身确实存在收回态气泡未彻底抑制、原生 `title` 与 `::after` tooltip 双提示源的问题。

**修复**：
- `frontend/src/composables/useXiaoXiPet.ts`：`say()` 增加 `edgeTab` 守卫，收回右侧边缘标签期间丢弃所有悬停/业务/提醒气泡；`onHoverStart` 保留 edge 早退（不进入 hover、不弹 hover 气泡），`collapseToEdge` 继续清空气泡/悬停态。
- `frontend/src/components/XiaoXiPetOverlay.vue`：移除悬浮按钮原生 `:title="fabTitle"`（保留 `aria-label` 与可访问性），消除浏览器白色原生 tooltip 与样式化“展开小析”提示叠加；气泡节点增加 `!pet.edgeTab.value` 渲染兜底。
- 并行会话当日 18:53 已补侧边标签握把（`::before`）与左侧“展开小析”`::after` tooltip（悬停高亮、不裁切），本次保留并复核。
- `frontend/src/composables/__tests__/useXiaoXiPet.test.ts`：新增回归用例“归边为右侧标签后：收起清空旧气泡、悬停/业务提示不贴边冒泡，展开后恢复正常气泡”。

**验证（实跑）**：
- `npm run typecheck` 退出码 0；`useXiaoXiPet.test.ts` **16/16**；`XiaoXiAssistant.test.ts` + `XiaoXiPet.test.ts` **73/73**。
- Edge headless 1280×720、1920×1080：静置 10s 归边后标签 30×56、`right=viewport.width`、`bottom=height-8`；无原生 `title`；悬停无气泡、无 `--hovering`，`::after` 内容“展开小析”且 opacity=1、右侧定位；`scrollWidth===clientWidth`、`.main` padding-bottom=0、无 pageerror；截图 `.runtime/xiaoxi-wardrobe-preview/sidebar-fix-1280.png` / `sidebar-fix-1920.png`。
- 并行专项脚本 `tests/e2e/xiaoxi_assistant_edge_verify.mjs` 结果 `docs/evidence/xiaoxi-assistant-edge-20261230/result.json` **34/34 通过**（0 errors，含 1280/1920/390/reduced-motion）。
- 边界：未改后端 API、评分规则、权限与 fixed 抽屉布局；仅 Edge/Chromium；未提交/推送。若白框 `4e32-af2` 仍出现，来源于浏览器扩展或系统浮层，不在应用 DOM 内。
### 2026-12-30 19:03 小析问候气泡收起直出的功能区（未提交）
- 问题：点击/悬停小析弹出的问候卡直接铺开「摸摸头 / 日程 / 天气 / 达标」4 个互动按钮与整块「小析装扮」（4 套穿搭、配饰、桌面散步、停靠、隐藏），卡片过高、功能直出干扰问候。
- frontend/src/components/XiaoXiAssistant.vue：新增 companionExpanded（默认 false）；问候卡只保留标题/免打扰/关闭、头像、问候语与底部一行「互动与换装」折叠入口（data-testid="xiaoxi-greeting-more"、aria-expanded、aria-controls）。功能区用 v-if 按需挂载，默认 DOM 中不存在；点击入口展开/收起，不触发整卡打开主抽屉。右键菜单「互动与换装」与键盘 Shift+F10/↑ 仍直接展开并聚焦首个互动按钮；定时提醒、首次问候、重新打开默认折叠；已展开时点击动作/刷新结果不会把功能区收起（showCompanion(expand, forceExpanded) 仅在首次打开或强制展开时改折叠态）。
- 样式：新增 xiaoxi-greeting__features-toggle 单行入口与旋转箭头，展开后互动区/装扮区紧贴入口但不重复上边框；保留原 XiaoXiWardrobe 组件与持久化逻辑，不改后端/API/权限/评分/桌宠抽屉。
- 测试同步：XiaoXiAssistant.test.ts 更新互动/慢响应用例先点展开，并断言默认折叠与展开/收起/右键直接展开；新增 E2E 断言默认无 .xiaoxi-companion/.pet-wardrobe；xiaoxi_companion_verify.mjs 同步入口展开与右键菜单「互动与换装」路径；xiaoxi_pet_wardrobe_verify.mjs 的 openWardrobe 先经右键菜单「互动与换装」展开。
- 验证：vue-tsc --noEmit 0；XiaoXiAssistant.test.ts **65/65**；
ode tests/e2e/xiaoxi_companion_verify.mjs 通过（Web 1440/390/320 + desktop 4 modes）；vite build 0（26.64s）。截图 docs/evidence/xiaoxi-greeting-collapsed-20261230/。
- 边界：未跑全量单测；未验证 Firefox/Safari/真机触屏长按；未提交/推送。


### 2026-12-30 19:05 修复：智能助手收回侧边栏（右侧边缘标签）仍存在的 4 类问题

**反馈**：智能助手收回的侧边栏还是有问题。真实浏览器复现（1280×720 巡逻、1920、390、reduced-motion）确认：
1. 收回后 `assistant-patrol-on` 仍保留，`.xiaoxi-pet-dock` 112px 停靠栏/轨道与 `.main` 112px 底部占位未释放，底部留空白条；
2. 箭头沿用桌宠 top：1280 下 `(1250,616,30×56)`、bottom=672（离底 48px），未贴右下安全线；
3. hover 收回标签会弹大号桌宠 hover 气泡并进入 `--hovering`，点击展开后气泡可能残留进抽屉；
4. 标签视觉偏弱（opacity .7、primary-soft 背景），且 tooltip 被 `display:none` 禁用/原 `left:50%` 会向右越界裁剪。

**修复**（`useXiaoXiPet.ts` / `XiaoXiAssistant.vue` / `XiaoXiPetOverlay.vue`）：
- 停靠栏与 `assistant-patrol-on` 仅在 `patrol && !hidden && !edgeTab` 生效，收回/隐藏后释放 112px 占位；
- `collapseToEdge`：巡逻中贴底 `viewport.height - 56 - 8`（1280→bottom 712、1920→bottom 1072）；自由/窄屏与桌宠脚底对齐（390→bottom 832=844-12）；保留 `lastEdgeY` 拖动记忆；clamp/setScale 用 30×56 尺寸；清理 hover 残留并解除 hover 打断；
- `onHoverStart/onFocus/onHoverEnd/onBlur` 在 edgeTab 直接返回；`say()` 在 edgeTab 统一丢弃悬停/业务/提醒气泡；点击箭头展开前清 hover 态/hover 气泡/停顿计时；
- 标签改为实心卡片（surface 背景 + 主色边框 + 投影 + opacity .94 + 左侧细握把 + 19px 箭头），hover/focus 主色浅底；启用左侧 tooltip“展开小析”（`right: calc(100%+8px)` 垂直居中，不被右缘裁切）。
- 测试：`XiaoXiAssistant.test.ts` 归边位置断言更新（220/340/250/280）+ 新增“巡逻中空闲归边：释放底部停靠栏并贴底，悬停不再弹气泡；点击箭头展开后恢复巡逻停靠”；`renderMath.test.ts` 同步 idle 单帧循环配置（回绕改用 sleeping_loop 验证）；新增 `tests/e2e/xiaoxi_assistant_edge_verify.mjs`。

**验证**：`xiaoxi_assistant_edge_verify.mjs` **34/34 通过、0 错误**（1280×18、1920、390、reduced；证据 `docs/evidence/xiaoxi-assistant-edge-20261230/`：result.json + 11 图 + 00-edge-overview.png + README）；前端全量 **85 文件 / 718 项通过**，`vue-tsc --noEmit` exit 0；`vite build` exit 0（12.70s）；回归 `xiaoxi_pet_living_verify.mjs` **62/62 通过**（并行会话同期合入 `walkController` 行走控制器后复跑）。旧 `xiaoxi_pet_grounded_verify.mjs` 为 Canvas 接入前旧选择器/旧交互断言，已部分失效（未纳入本轮回归门槛，现由 living + edge 两套 E2E 覆盖）。未提交/推送。

### 2026-12-30 19:43 小析补齐眨眼动作（自然眨眼 + 互动眨眼，未提交）
- 根因：主视觉 Canvas 逐帧图集 32 帧均为睁眼/预设闭眼帧，无独立眨眼帧；`PetRenderer.render` 只调用 `drawPose`，未读取 `blinkSignal`；`useXiaoXiPet` 只在 pat/hover 时递增 `blinkSignal`，而该信号只被 DOM 降级层 `XiaoXiPet.vue` 接收（该层本就 `data-blink="unavailable"`，且 Canvas 就绪时不显示），所以实际桌宠一直不眨眼。
- 新增 `frontend/src/pet/blink.ts`：13 个睁眼动作（idle、walk_1~4、run_1~3、think_q、note_taking、report_board、greet、ok_sparkle）的 200×200 单元格双眼包围盒 `PET_BLINK_EYE_BOXES`，以及 170ms 闭眼曲线 `blinkClosureAt`（34% 闭合 / 66% 睁开）；睡眠、happy_wave、hydrate 等已闭眼或夸张表情不叠加，避免双重眼睑。四套穿搭图集眼部 alpha/dark 形状 IoU 0.96~1.0，坐标通用。
- `frontend/src/pet/renderer.ts`：在 `render()` 的本体变换上下文内（translate/rotate/scale/朝向翻转之后）于 `drawPose` 后调用 `drawBlink`，肤色 `rgb(254,234,220)` 椭圆盖住原眼 + 深色 `rgb(47,76,72)` 下弯睫线；使用不透明硬切（闭眼强度达阈值即完全覆盖，不做半透明淡化），避免旧眼眶透出产生重影。眨眼调度基于外部 `nowMs`：首次延迟 1.8s，之后间隔 2.8~5.2s 抖动，每 4 次自然眨眼连眨一次（间隔 110ms）；`reducedMotion` 时完全停用；暴露 `requestBlink()/currentBlinkAmount/blinkTotal` 供组件与测试使用。
- `frontend/src/components/PetCanvasRenderer.vue`：监听 `pet.blinkSignal`，pat/hover 触发时调用 `renderer.requestBlink()`（`reducedMotion` 跳过）；`getSnapshot()` 增加 `blink` / `blinkTotal`。`frontend/src/components/XiaoXiPet.vue` 仅更新注释说明主 Canvas 眨眼由 PetRenderer 负责，DOM 降级层保持不变。
- 新增 `frontend/src/pet/__tests__/blink.test.ts`（4 项）：闭眼曲线、眼框白名单与不重叠、`requestBlink` 立即叠加与自然延迟眨眼、`reducedMotion` 停用。
- **验证（实跑）**：`npm run typecheck` 0；`blink.test.ts` + `rendererAtlas.test.ts` 6/6；pet 测试 + `useXiaoXiPet.test.ts` + `XiaoXiAssistant.test.ts` + `XiaoXiPet.test.ts` **151/151** 通过。Edge headless 1280×720 实测（student_b，停靠角落 + 关闭散步模式）：9s 录制 539 帧，自然眨眼在 t=2790/2907ms（连眨）与 t=6297/6414/6882/7900ms 等出现，眼部区域相邻帧突变 157~741 像素，闭眼帧持续约 7 帧（~117ms），无 pageerror；放大证据 `docs/evidence/xiaoxi-blink-20261230/idle-natural-blink-zoom.png`、`idle-natural-blink-sequence.png`、`idle-closed-frame.png`、`core-poses-closed-preview.png`。
- 边界：未改后端 API、评分规则、权限、`position: fixed` 非挤压抽屉与穿搭/侧边栏逻辑；未提交/推送。DOM 降级立绘（Canvas 不可用时）仍不叠加眨眼。

### 2026-12-30 19:53 隐藏小析桌宠悬停名字/套装黑色气泡（未提交）
- 按用户截图移除普通桌宠悬停/聚焦时生成的“小析 · 复习装”黑色胶囊标签：XiaoXiAssistant.vue 与 XiaoXiPetOverlay.vue 中 .xiaoxi-fab::after 的 content 改为 
one；保留 data-outfit-label 数据属性、收起侧边箭头的“展开小析”提示与右键/互动弹层逻辑。
- 验证：
ode tests/e2e/xiaoxi_companion_verify.mjs 通过（新增 getComputedStyle(fab,'::after').content === 'none' 断言；Web 1440/390/320 + desktop normal/dnd/revoked/demo）。未改后端/API/权限/桌宠抽屉；未提交。


### 2026-12-30 20:00 前端小析桌宠模块：4 个已定位 Bug 修复 + 同步离线恢复 + 首屏图集优化

**范围**：仅前端小析桌宠模块（`PetCanvasRenderer.vue` / `petStateSync.ts` / `XiaoXiPetLiving.vue` 及对应 Vitest）；未改后端 API、评分逻辑、权限、AI 抽屉布局；未提交/推送。

1. **`PetCanvasRenderer.vue` pendingGrab 早松手误触发**：进入 `recover` 时仅当 `dragging === true`（用户仍按住）才清空内部标记并调用 `grabFromExternal()` 衔接 `grabbed`；若已提前松手仅清空 `pendingGrab`，不再调用 `grabFromExternal()/releaseFromExternal()`，不误发 `dragStart/dragEnd` 与后端 `drag_drop` 亲密度。测试：`falling` 中按住→松手→到 `recover` 全程仅 `debugFall` + 正常 `fallRecovered`；保持按住则在 `recover` 衔接 `grabbed`（仅一次 `dragStart`），真正松手后才 `dragEnd`。
2. **`watch([pet.dragging, pet.edgeTab])` 边界**：进入 `edgeTab=true` 时若内部仍在拖拽/排队/跌落，安全清空 `dragging/pendingGrab` 并以 `resetPosition(false)` 取消 grabbed/fall 状态，不发 `dragStart/dragEnd`、不上报；从 `edgeTab=true` 恢复且此前未在拖拽时不调用 `releaseFromExternal()`（仅响应 `active` 真实变化）。并行会话在此之上补充 `activeChangedWhileEdged`：收起期间真实按下、展开后仍可衔接“从侧边标签拖出”，并新增 2 条回归用例（`edgeTab` 收起/展开 active 未变不重抓、不误 release；收起期间 active 真实按下展开可抓获）。
3. **`petStateSync.ts` 离线降级策略**：失败不再永久锁死 offline / 立即清空队列；保留有界队列（默认 20 条、按 `idempotencyKey` 去重、超出丢最旧）与待同步状态；`window online` 事件立即重试恢复；下一次关键交互/状态同步在最小退避（默认 1500ms，指数退避上限 10000ms）后恢复；恢复时先重试初始化 GET（若从未成功）再补发状态与交互；全程 fail-silent、不阻塞动画、不轮询（失败后不主动连续重试）；新增 `minRetryIntervalMs / maxRetryIntervalMs / maxPendingInteractions` 选项；`dispose()` 移除 online 监听并清队列。既有 8 条离线/防抖/幂等测试保持通过，新增 5 条（online 立即恢复、init 失败退避后自动恢复、指数退避+成功后重置、队列上限 20、同幂等键去重与 dispose 清理）。注：E2E 离线场景仍满足“最终状态 offline / 不刷屏”；唯一行为差异是当下一次关键交互在退避后发生时会尝试一次恢复（符合新需求）。
4. **首屏图集加载**：`initialOutfit !== 'sport'` 时直接 `applyOutfitAtlas(true)` 加载目标穿搭候选（webp→png），全部失败才回退默认 `/pet/v4/spritesheet_all.png`；不再先加载默认再加载目标，首屏只成功应用一次图集（一次 `buildPoseCache`）；`sport` 仍沿用默认 v4 图集；运行期切换穿搭保持原逻辑。
5. **`XiaoXiPetLiving.vue` exposeDebugGlobal**：`engine`/`sync` 改为 getter，避免暴露时把 null 固化为快照；新增 `XiaoXiPetLiving.test.ts` 断言属性描述符为 getter、`sync` 为 `PetStateSync` 实例且初始化 GET 一次、卸载移除全局。

**验证（实跑）**：
- 定向 Vitest（PetCanvasRenderer / petStateSync / useXiaoXiPet / XiaoXiPetLiving / useMascotPet）：**5 文件 / 53 项通过**；
- 前端全量：**88 文件 / 740 项通过**；
- `pnpm run typecheck`（与 `npm run typecheck` 同一 package 脚本；本运行环境无 npm CLI，使用内置 pnpm 执行）：exit 0；
- `pnpm run build`（`vue-tsc --noEmit && vite build`）：exit 0（44.78s）；
- 回归 E2E：`xiaoxi_pet_living_verify.mjs` **62/62**、`xiaoxi_assistant_edge_verify.mjs` **34/34**，均 0 错误。
- 新增/更新测试文件：`src/components/__tests__/PetCanvasRenderer.test.ts`（11 项，含并行补充的 3 项）、`src/pet/__tests__/petStateSync.test.ts`（13 项）、`src/components/__tests__/XiaoXiPetLiving.test.ts`（1 项）。

### 2026-12-30 20:35 前端 `useXiaoXiPet.ts` 按职责拆分（保持 API/行为不变）

**目标/约束**：不改变对外 `XiaoXiPetApi`、全部现有测试行为与运行行为；`useXiaoXiPet.ts` 保留为唯一聚合入口；不提交/推送。原文件备份 `_work/useXiaoXiPet.before-split.ts`。

**结果**：`useXiaoXiPet.ts` 109,966 B / 2,869 行 → **61428 B / 1620 行（−44.1% B）**；新增 `frontend/src/composables/pet/`：

| 模块 | 行数/大小 | 职责 |
| --- | --- | --- |
| `placement.ts` | 631 / 24,178 B | 位置与巡逻停靠钳制：巡逻节奏/visualPosition/fabStyle/fabClass、初始巡逻/隐藏归边、clamp/scale/togglePatrol/collapseToEdge/returnFromEdge/dockToCorner/hidePet/restorePet、resize/ResizeObserver/last-x watch |
| `pointer.ts` | 692 / 25,228 B | 拖拽与指针交互：settle 重力落栏回弹、onPointerDown/Move/Up、onTouchEnd、双击摸摸头、onClick、hover/focus、pat/greet/poke、leaveHoverState |
| `bubbles.ts` | 169 / 6,842 B | 气泡队列/自动收起/冷却表/bubbleStyle；hover/pat/click 文案轮换与冷却选择 |
| `behaviorBridge.ts` | 217 / 8,885 B | PetBehaviorMachine 生命周期、behaviorEligible watch、forceAuto/snapshot、interruptReminder、visibilitychange、面板打开问候；提供 behaviorMachine 门面；`attach()` 延迟挂 watch 以保持原 watcher 顺序 |
| `reminders.ts` | 234 / 8,413 B | 闹钟/提醒队列：alarm/alarmNow/notificationState、倒计时、到点气泡/系统通知/xiaoxi:alarm、setAlarm*/open/close/clear、init/dispose |
| `persistence.ts` | 63 / 3,200 B | localStorage 读写收口（原函数/key 不变）、resolveInitialPetPosition、LAST_X_SAVE_DEBOUNCE_MS |
| `types.ts` | 7 / 553 B | PetBubbleKind 等共享轻量类型 |

**依赖无环**：`useXiaoXiPet → {placement,pointer,bubbles,behaviorBridge,reminders,persistence,types}`；`placement/reminders → persistence,types`；`pointer/bubbles/behaviorBridge → types`；`persistence/types → 无 pet 内部依赖`；模块间零相互 import（placement↔pointer 通过主文件注入的 forward `getPointer()` 协作）。详见 `docs/前端桌宠useXiaoXiPet模块拆分说明.md`（含函数归属表、依赖图、行为保持说明）。

**验证**：`pnpm run test`（等价 npm test，环境无 npm CLI）**88 文件 / 746 项通过**；`pnpm run typecheck` exit 0；`pnpm run build` exit 0（14.40s 复跑）；`xiaoxi_assistant_edge_verify.mjs` **34/34**；`xiaoxi_pet_living_verify.mjs` **60/62**（2 项图集失败回退失败来自并行会话未提交的 PetCanvasRenderer `hasAtlas` 启动门控改动，不在本次拆分文件内；睡眠/拖拽跌落/排队再抓/打断/持久化/离线/1920/reduced 全通过）。

## 2026-12-30 20:50 小析全站 Q 版化 + 散步鬼畜整合修复

- **全站统一 Q 版形象**：`frontend/src/components/XiaoXiMascot.vue` 默认档不再渲染几何 SVG 标识，默认/卡通两种皮肤的头像、问候、戳一戳、对话消息全部统一为现有 Q 版立绘 PNG；`XiaoXiPet` / `XiaoXiPetLiving` Canvas 桌面宠继续使用现有 Q 版 64 帧与 v6 图集，不新增/不改动任何图片资源。
- **修复 Q 版散步鬼畜（根因）**：`frontend/src/pet/renderMath.ts` 原 walk 独立 4.2Hz（238ms）正弦做整身 ±3px 抬升 + 缩放，与 150ms 步帧（6.67fps）互相拍频，造成高频抖动；现改为与 `WalkCycle` 同相位的 880ms 步态周期、两次落脚微起伏（`offsetY` 最大 0.9px，`scaleY` ±0.6%），run 同步为 330ms 周期。
- **步态节奏与翻转**：`useMascotPet.ts` 步帧 150ms→220ms（4 帧 880ms，约 2.3 步/秒，与 64px/s 步速匹配）；`useXiaoXiPet.ts` `WALK_STEP_INTERVAL_MS` 同步 220；`XiaoXiPet.vue` 兜底层去掉 `.xiaoxi-pet__facing` 的 `scaleX` 补间，翻面同帧硬切，阴影脉动 0.42s→0.44s；`XiaoXiAssistant.vue` 移除默认档 FAB 外层 720ms `xiaoxi-walk-bob` 叠加动画，避免双时钟。
- **测试同步**：更新 `XiaoXiMascot.test.ts`、`XiaoXiAssistant.test.ts`、`useXiaoXiPet.test.ts`、`renderMath.test.ts` 及 E2E `tests/e2e/xiaoxi_skin_toggle_verify.mjs` 的默认档 Q 版断言；无头 Vite 夹具实测散步仅 `walk_1..walk_4`、方向/位移连续无反向抖动、自然停步约 6.5s、默认档问候头像为 Q 版 PNG 且 SVG 数为 0。
- **验证**：`vue-tsc --noEmit` exit 0；`vitest run` **88 文件 / 746 项通过**；`vite build` exit 0（22.28s）。未触碰后端接口、评分规则、权限与非挤压 `position: fixed` 浮层。

### 2026-12-30 20:57～21:07 登录页按用户反馈回退至 18:30 前旧版（已上传）

用户反馈 18:30 登录页 UI/UX 改版“不咋地”，要求修回去；先恢复并给出前后对比截图，用户确认保留旧版后上传云端。

- **回退**：`frontend/src/views/LoginView.vue`、`frontend/src/components/AuthShell.vue`、`frontend/src/views/__tests__/LoginView.test.ts` 从 `9aa9d58^`（`eb0d3a5`）恢复至 18:30 改版前版本；18:30 改版提交及 `docs/evidence/login-redesign-20261230/`、`tests/e2e/login_redesign_verify.mjs` 保留为历史记录（原 README 已标注“已回退”）。新版文件备份：`_work/login-redesign-20261230-backup/`（不入库）。
- **前后对比截图**：`docs/evidence/login-revert-20261230/`。旧版（改版前）于 21:00 通过真实 `5173/18080` + Edge headless 重新采集：6 个演示账号加载成功、无 pageerror、无横向溢出，1366/1920 无页面滚动，390 整页高 1214px；新版取 18:34 改版验收截图（1366/1920 无滚动，390 整页 1108px）；生成 1366×768 浅/深、1920×1080 浅、390×844 浅 4 组 `compare-*.png` 及 before/after 单图，并以 4 格对比确认保留旧版。
- **验证**：`npm run typecheck` 退出码 0；`npm test` **88 文件 / 742 项通过**（登录测试随文件回退到改版前版本）；`npm run build` 退出码 0（10.49s）。
- **范围**：本次上传仅含登录页回退、对比截图与相关文档；并行会话在 `PetCanvasRenderer.vue`、`XiaoXiAssistant.vue`、`XiaoXiPetOverlay.vue` 的未提交桌宠修复保留在工作区，未纳入本次提交。未改后端、数据库、权限、评分规则或移动端/桌面端；`LoginView` 的表单字段、演示账号与登录逻辑维持旧版行为。

## 2026-12-30 21:15 小析点击/悬停变"成女建模"与散步点击失效修复

- **点击变成女建模根因**：`greet_chat` / `emotions_happy` / 帧预设"招手"会切到 `/pet/wave/{pack}/wave-strip.*` 与 `/pet/wave/{pack}/f00..f07.*`，这套带编号旧素材是修长成女比例，与 Q 版 32 姿态图集、64 帧散步素材模型不一致。
- **素材统一为 Q 版**：新增 `frontend/scripts/preprocess_xiaoxi_wave_q.py`，从四套穿搭 Q 版图集 `greet`（索引 8，200×200 格）重建 8 帧招手条图（1600×200）与 320×320 DOM 帧 `f00..f07`（PNG+WebP），仅做底层姿态轻微摆动，人物头身比、脚底基线与图集/散步完全一致；旧 `preprocess_xiaoxi_wave.py` 改为调用新脚本，防止旧成女源图再生成。`xiaoxiWardrobe.ts` 新增 `XIAO_XI_WAVE_ASSET_VERSION = 'q7-wave-chibi-20261230'` 并拼到招手帧/条图 URL 以覆盖浏览器旧缓存。
- **散步点击失效修复**：`XiaoXiPetOverlay.vue` 与 `XiaoXiAssistant.vue` 的 `:active` 缩放不再作用于带内联 `translate3d` 的命中按钮，改为只缩放内部 `.xiaoxi-fab__mascot`；`PetCanvasRenderer.vue` 仅在开始拖拽/关闭巡逻/收进侧边时清空 `patrolX`，避免悬停/按压暂停步态导致 Canvas 锚点与命中框脱节。
- **验证**：`vue-tsc --noEmit` exit 0；`vitest run` **88 文件 / 742 项通过**；`vite build` exit 0（25.55s）。无头夹具 1440×900：散步 Q 版 → 悬停/按下均为同一 Q 版圆头短身比例（招手条第 0 帧），散步中 mousedown 命中按钮矩形稳定、click 后 `greet_chat` 且面板成功打开。未生成新图片（仅复用现有 Q 版图集重建招手帧），未改后端、评分规则、权限与 `position: fixed` 非挤压抽屉。

## 2026-12-30 22:40 桌面端（真实桌面宠物）已移除，仅保留 Web 版小析桌宠

- 按用户确认：「只想把网页端 AI 助手做成桌宠样式，不需要真实桌面宠物」。
- 已移除：`desktop/` 整个 Tauri 2 独立桌面端工程（含 `pet.html`、`DesktopPetWindow.vue`、双窗口 `main`/`pet`、托盘、`xiaokang-desktop.exe` 及桌面端专属素材）；`docs/evidence/xiaoxi-desktop-pet-20261230/`；`docs/桌面AI小助手_小康_需求分析与实现提示词.md`；`scripts/process_xiaoxi_sprites.py` 中 desktop 输出分支；近期 desktop 验收记录（21:28～22:19）。
- 已清理：`.runtime/desktop-target*`、`rust-extract`、`rust-home`、`cargo-home`、`cargo`、`xiaoxi-native`、`webview2-data*`、`tmp-link`、Rust 安装包/日志及桌面截图等，共释放约 **19.3 GB**；`.runtime` 由约 19.3 GB 降至约 1.56 GB。
- 保留：`frontend/` Web 版小析桌宠（AI 抽屉 + 悬浮小析 + Canvas/64 帧/动作机/侧边栏归边/调试台/持久化）；`backend/`（含 `/api/v1/ext/assistant/*` 接口，Web AI 助手仍可能使用，未改）；`mobile/` 小程序；`frontend/` 全部测试与构建基线。
- 说明：`desktop/` 与桌面端专属需求文档已从 **git 全部历史**中移除（2026-12-30 历史重写并强推；原提交 `ec628f8` 不再存在于远端历史）；当前工作区与历史均不含桌面端真实桌宠代码。本地仅保留备份分支 `backup/pre-desktop-history-rewrite`（未推送）以便回滚。历史需求/验收文档中涉及桌面端的段落保留为历史归档，不再代表当前交付范围。

## 2026-12-30 深夜 小析运动装散步巡逻系统与方向双重镜像修复（方案 B）

- **运动装巡逻素材接入**：新增 `frontend/scripts/preprocess_xiaoxi_patrol_pack.py`，从 `xiaoxi_walk_turn_bump_complete.zip` 无损导出 13 张 200×200 RGBA 帧与 `patrol_sheet.{webp,png}`、`manifest.json` 到 `frontend/public/pet/patrol/sport/`；`frontend/src/config/xiaoxiPatrol.ts` 固化 `XIAOXI_PATROL_SEQUENCE`（右/左走 4×110ms、碰边 4 段共 440ms）与帧元数据。
- **巡逻控制器**：`frontend/src/pet/walkController.ts` 实现安全停靠栏（`minX=max(12, sidebarRight+12)`、`maxX=max(minX, vw-petWidth-12)`、窄屏忽略侧栏）、单次步距 `[min(120,0.25W), min(420,0.65W)]`、`TURN_EPSILON=2` 精确触边、440ms 不可抢占四段转身（期间 `vx=0`）、非边界静默驻留 6500ms 后同向/温和反向、轨道 `<120` 或 `prefers-reduced-motion` 不位移；`useMascotPet` / `useXiaoXiPet` / `PetCanvasRenderer` / `renderer.ts` / 调试台同步接入，其余穿搭无独立素材时回退各自旧 Q 版帧。
- **方向双重镜像根治（方案 B）**：逐帧像素核验确认 13 张 PNG 已预烘焙朝向——`walk_r_* / bump_r_* / turn_r` 朝右，`walk_l_* / bump_l_* / turn_l` 朝左，`turn_front` 正面。`xiaoxiPatrol.ts` 新增唯一映射 `XIAOXI_PATROL_BAKED_FACING` 与 `xiaoXiPatrolBakedFacing()`；`renderer.ts` 对原生巡逻帧强制 `mirror=false`（即使调用方传 `facing=left` 或 `mirror=true` 也不再 `ctx.scale(-1,1)`）；DOM 回退层 `XiaoXiPet.vue` 新增 `bakedFacing` / `preoriented`，`frameSrc` 或 `bakedFacing` 存在时禁止 CSS `scaleX(-1)`，`XiaoXiPetOverlay.vue` 透传 `patrolDomBakedFacing`；`XiaoXiMascot.vue` 仅用于助手头像，不消费巡逻帧，无需改动。
- **测试与实机验收**：新增 `xiaoxiPatrol.test.ts`（13 帧 bakedFacing 映射与原生帧永不镜像）、`rendererPatrolOrientation.test.ts`（原生帧即使 `facing=left/mirror=true` 零次翻转；旧帧 `walk_1` 朝左仍翻一次），扩展 `XiaoXiPet.test.ts` / `useXiaoXiPet.test.ts` / `useMascotPet.test.ts`。`npm run typecheck` exit 0；桌宠相关 vitest **22 文件 / 261 项全部通过**；`npm run build` exit 0。Edge headless 1280×720 实机 4 张方向截图（`docs/evidence/xiaoxi-patrol-direction-20261230/`：`01-walk-right.png`、`02-bump-right-brake.png`、`03-walk-left.png`、`04-bump-left-brake.png` 及合成对照 `xiaoxi-patrol-4-directions.png`）肉眼确认右走脸/脚尖朝右、右碰边手朝右、左走脸/脚尖朝左、左碰边手朝左，全部 `patrolMirror=false`；1920×1080 复核 `.main` 仍为 256..1920 非挤压、`scrollWidth=1920`、轨道 `268..1812`。

## 2026-12-31 凌晨 小析桌宠行走/转身动画质感与物理节奏调优（方案 B 不变）

- **不改边界**：后端、权限、评分规则、AI 抽屉布局未动；仍使用现有 13 帧运动装巡逻 PNG 与方案 B 唯一朝向规则（`XIAOXI_PATROL_BAKED_FACING` 唯一事实源，原生帧强制 `mirror=false`、DOM 预烘焙帧禁止 CSS `scaleX(-1)`）；同时将旧图集回退（无原生帧穿搭）按实际像素朝左对齐为“向右走才镜像一次”。
- **加减速与步频对齐**：`walkController.ts` / `assistantWardrobe.ts` 将巡逻基础速度定为 `100px/s`（钳制 92–110），步距 `PATROL_WALK_STRIDE_PX=11`，满速 110ms/拍（全程 100–120ms/帧）；新增 180ms 二次 ease-out 起步（`patrolStartSpeedFactor/patrolStartDistancePx/patrolStartSliceDistancePx`，分片积分帧率无关）；距 `minX/maxX <=36px` 用 `0.35+0.65*(d/36)^2` 二次减速至约 35% 衔接 `bump_*_brake`（非边界目标线性降至 8%）；所有位移与相位均在 rAF `dt<=50ms` 内完成。
- **真实位移驱动步态**：`advanceWalkDistance(px)` 按真实位移每满 11px 切下一拍，`walkBeatIndex` 严格 `1→2→3→2` 四拍交替，不再用 `walkElapsedMs` 计时换帧，避免慢速/加速滑步；snapshot 新增 `distanceAccumulated/speedFactor/turnStageProgress`。
- **520ms 转身与纯 transform 微弹性**：`XIAOXI_PATROL_SEQUENCE` 调整为 `bump_brake 160ms → bump_pivot 130ms → turn_front 110ms → turn_exit(turn_l/r) 120ms` 共 520ms；`renderMath.ts` 新增 `computePatrolPoseMotion`：`walk_2` `offsetY=-2px`，`bump_brake` 脚底锚点 `scaleX 1.06→0.96→1.0 / scaleY 0.94→1.03→1.0`，`bump_pivot` `offsetY 0→-5px→0`（ease-out/ease-in，同步轻微阴影变化）；`PetCanvasRenderer.vue` 对原生巡逻态接入该 motion，非原生回退关闭通用 motion；保持帧间硬切，无 alpha 交叉淡化；`prefers-reduced-motion` 下微弹性归恒等。
- **重心 X 轴对齐**：Pillow 量测 13 帧头/脚加权重心，`XIAOXI_PATROL_FRAME_CONFIG` 增加可选 `anchorOffsetX`（源帧 200px 单位，±2.1~4.1px：`walk_r_1 -1.8 / walk_r_2 -1.1 / walk_r_3 -0.4 / walk_l_1 2.8 / walk_l_2 3.1 / walk_l_3 2.4 / bump_r_brake 0.5 / bump_r_pivot -2.1 / bump_l_brake 1.6 / bump_l_pivot 4.1 / turn_front 1 / turn_l 2.7 / turn_r -0.7`）；Canvas `computePoseDrawRect` 按源帧比例换算，DOM 回退层 `XiaoXiPet.vue` 用独立 `.xiaoxi-pet__stage` 的 `translateX` 补偿，不叠 `scaleX(-1)`；查看 `turn_l(+2.7)→walk_l_1(+2.8)`、`turn_r(-0.7)→walk_r_1(-1.8)` 衔接连续。
- **渲染快照同帧对齐**：`PetCanvasRenderer.vue` 新增 `lastPatrolPose/Key/Mirror/StageProgress` 与 `patrolRenderedPose/Key/Mirror/BakedFacing/StageProgress` 调试字段（与 `lastMotion/lastAnchorOffsetX` 同一次送入 Canvas 的绘制帧），避免调试台/实机采样把下一帧姿态与上一帧 motion 混配；原 `patrolDrawPose/patrolMirror/patrolBakedFacing` 保留实时语义供既有 UI/E2E 使用。
- **测试与构建**：`npm run typecheck` exit 0；桌宠相关 Vitest **24 文件 / 233 项全部通过**；`npm run build` exit 0（vite build 2708 modules，dist 正常）。更新/新增单测覆盖起步积分、35% 边界减速、11px 四拍步态、520ms 转身阶段进度、微弹性端点/中点/reducedMotion、anchorOffsetX 换算与 DOM 补偿、原生帧零镜像、渲染快照同帧字段。
- **Edge headless 实机验收**（1280×720，`docs/evidence/xiaoxi-patrol-motion-20261231/`）：连续 3 次往返（6 次触边转身）采样 3527 帧 / 59.36s，**rAF FPS 59.4**；6 次转身总时长 533.7–534.6ms（阶段 166–167 / 133–134 / 100–101 / 133–134ms，rAF 量化误差内）；`decelLast.rem=2.51px, speedFactor=0.353, vx=35.3`，减速区最小 0.353、入口 0.965–1.0；`maxAbsVx=100`，行走相邻帧最大 Δvx 16.1，中间速度采样 263 次；`bump_brake` 首帧 `scaleX=1.06/scaleY=0.94`，区间 `[0.96,1.06]/[0.94,1.03]`；`bump_pivot` `offsetY` 区间 `[-4.93,-0.88]`；13 个帧锚点均采到且范围 `[-2.1,4.1]`；`mirrorBad/passingMismatch/contactMismatch/brakeScaleBad/pivotScaleBad/frontScaleBad/baselineBad/boundsBad/hitboxBad/decelMismatch` 全 0，console/pageerror 0。实机截图 7 张（`01-walk-right.png`、`02-bump-right-brake.png`、`03-walk-left.png`、`04-bump-left-brake.png`、`05-walk-passing-walk2.png`、`06-bump-pivot-apex.png`、`07-bump-brake-squash.png`）及合成对照 `xiaoxi-patrol-4-directions-tuning.png`、`xiaoxi-patrol-micro-motion.png`、原始采样 `motion-3-roundtrips.json`、`direction-shots-meta.json`：肉眼确认右走朝右→、右触边手朝右→、左走朝左←、左触边手朝左←，全部 `mirror=false`。
- **收尾复核（2026-12-31 01:10）**：兼容无原生条图的旧穿搭回退优化（4 拍行走按索引回退旧 `walk_1/walk_2`，避开偏正面的 `walk_3` 与转身帧 `walk_4`；`xiaoxiPatrol.test.ts`、`PetCanvasRenderer.test.ts` 期望同步），并确认 `walkController.ts` 为真实位移驱动步态（每 11px 一拍）。最终复跑：`npm run typecheck` exit 0；桌宠 Vitest **24 文件 / 233 项全通过**；`npm run build` exit 0；重跑 Edge headless 最终采样 3550 帧 / 59.30s、**FPS 59.85**、6 次转身 534.2–534.7ms、10 项 faults 全 0、`errors=[]`、7 张截图与两张标注总图已刷新，脚本输出 `ALL_OK`。

## 2026-12-31 01:35～02:00 小析散步抽搐/重影修复（三帧循环 + BUMP_TURN 独立状态 + 清屏/基线/取整）

**需求**：按用户给定的根因约束修复网页版小析散步抽搐与重影：普通散步与边界碰撞转向严格拆分（walk 仅 `walk_r_1→2→3` / `walk_l_1→2→3`，`bump/turn` 放入独立 `BUMP_TURN_LEFT/RIGHT` 状态）；dt 钳制 0.05s、散步帧间隔默认 120ms 可配置限幅；清屏/DPR/锚点/基线/坐标取整统一；位移连续且撞边停止反向滑行；补充最小断言与调试字段。

- **状态机与配置**：`frontend/src/pet/PetAnimationFSM.ts` 新增 `PET_DT_MAX_SECONDS=0.05`、`clampPetDeltaMs/Seconds`、`PET_PATROL_STATES`（`WALK_LEFT/WALK_RIGHT/BUMP_TURN_LEFT/BUMP_TURN_RIGHT`）与 `PetPatrolStateMachine`（状态切换重置 elapsed/frameIndex；默认 120ms、限幅 80–200ms；仅 WALK 状态推进帧）；`xiaoxiPatrol.ts` 行走循环改为 3×120ms，新增状态→帧区间唯一映射与 walk/bump-turn 帧分类；`BUMP_TURN_RIGHT`=右边界碰边（bump_r_*→turn_l），`BUMP_TURN_LEFT`=左边界碰边（bump_l_*→turn_r）；manifest（sport/training）与切图脚本同步 `states`/`walkFrameMs`。
- **控制器**：`walkController.ts` 以独立时间时钟取代每 11px 切拍；x 连续积分、帧切换与位移解耦；进入 `BUMP_TURN_*` 时 `elapsed/frameIndex=0`、`vx=0`、x 固定在边界禁止反向滑行，520ms 转身结束才翻面并进入新 `WALK_*`；dt 钳制 50ms；`walkFrameMs` 可配置并钳制；快照新增 `patrolStateId / walkElapsedMs / walkFrameElapsedMs / walkFrameMs`；`useMascotPet` 透传并暴露这些 ref。
- **渲染**：`renderer.ts` 每帧以像素坐标（逻辑宽高×DPR）整幅 `clearRect`，绘制后显式复位 `globalAlpha=1` 与 `globalCompositeOperation='source-over'`；`roundPoseDrawRect` 对目标矩形取整（锚点/平移同样取整），巡逻帧按 189/200 基线绘制；`PetCanvasRenderer.vue` rAF dt 钳制 50ms，暂停（抽屉/隐藏/收边/后台）立即清屏一次，新增 walk/bump-turn 帧区间守卫（debug 混帧 `console.warn`）及 `patrolFrameGuardOk / patrolClearRect / patrolRenderAlpha / patrolRenderComposite / patrolDrawRect` 等调试字段。
- **测试与证据**：新增 `frontend/src/pet/__tests__/patrolGhosting.test.ts`；更新 `xiaoxiPatrol.test.ts`、`walkController.test.ts`、`PetCanvasRenderer.test.ts`、`rendererPatrolOrientation.test.ts`、`useXiaoXiPet.test.ts`；`tests/e2e/xiaoxi_patrol_loop.mjs` 增加 3 帧/状态/守卫/清屏/复位/取整断言与“打开抽屉后画布非透明像素=0”暂停验证；证据 `docs/evidence/xiaoxi-walk-ghost-fix-20261231/`（README、edge.json、3 视口×4 穿搭截图）。
- **实测**：`vue-tsc --noEmit` 0；全量 Vitest **91 文件 / 785 项通过**；`vite build` exit 0（12.41s）；Edge headless 1280×720 / 1440×900 / 390×844 均 `faults=[]`，普通散步双向各 3 帧，转身 8 段顺序正确，暂停后画布非透明像素 0，x 单帧最大跳变 2.21–3.34px，4 套穿搭 0 errors。未改后端/权限/评分/AI 抽屉；未新增图片；未提交/推送。

## 2026-12-31 02:14～02:26 小析缺帧穿搭转身镜像回退、直行步态起伏与开发调试输出补齐

**需求**：修复网页桌宠在移动/边界折返时的滑行与朝向僵硬；要求按移动方向切左右行走、到边界先转身再反向、缺独立侧身/转身帧时按移动方向统一水平镜像并保持脚底锚点与步态起伏；核对帧索引推进与边界判定防抖，开发模式输出 `state/direction/frameIndex/x`。

- **问题定位**：原生运动装路径的 `WALK_* / BUMP_TURN_*` 已由 `WalkController` 唯一驱动（上一节），问题集中在无独立巡逻帧穿搭（`casual/study/rest` 或条图未就绪）：`resolveXiaoXiPatrolDraw` 对 `bump_* / turn_*` 整段回退 `idle` 正面帧，且 `PetCanvasRenderer` 对非原生巡逻态强制关闭通用 motion，表现为“转身定格正面 + 直行平滑滑行”；DOM 回退层同样整段 `idle`。
- **回退镜像转身**：`frontend/src/config/xiaoxiPatrol.ts` 新增 `xiaoXiPatrolFallbackTurnPose()`：`bump_*_brake → walk_2`、`bump_*_pivot → walk_1`（旧朝向）、`turn_front → idle`、`turn_l/turn_r → walk_1`（新朝向）；镜像取帧键自身 `bakedFacing`（不再依赖转身结束才翻面的 `pet.direction`，避免最后 120ms 出步反向镜像）。`resolveXiaoXiPatrolDraw` 接入该回退，原生 13 帧仍恒 `mirror=false`。
- **步态起伏**：`PetCanvasRenderer.vue` 对非原生巡逻仅在 `state !== 'walk'`（转身/驻留）时关闭通用 motion；直行恢复 `computePoseMotion` 并与 `WalkController` 共用 `walkPhase`（`offsetY` 最大 0.9px、阴影缩放/透明度跟随）；基础等比 `scale` 与脚底锚点 `{x:0.5,y:1.0}` 不变，`reducedMotion` 仍全部收敛。
- **DOM 回退一致**：`useXiaoXiPet.ts` 的 `patrolDomFrame` 增加转身阶段映射并新增 `patrolDomDirection`（按帧键阶段给镜像方向），`XiaoXiPetOverlay.vue` 优先透传；原生预烘焙帧仍禁止 CSS 翻转。
- **开发调试输出**：`PetCanvasRenderer.vue` 在 `props.debug && import.meta.env.DEV` 下节流（值变化且 ≥250ms）输出 `console.debug('[XiaoXi][patrol]', { state, patrolStateId, direction, frameIndex, x, frameKey })`；调试面板（`?xiaoxiPetDebug=1` / localStorage / Alt+Shift+P）关闭时不输出。
- **边界防抖核对**：`WalkController` 进入 `BUMP_TURN_*` 后不再走边界判定，`patrolClock` 状态切换归零 `elapsed/frameIndex`，转身期间 `x` 固定、`vx=0`；新增单测覆盖“610ms 内只进入一次转身、只翻一次面”。
- **测试与构建**：新增 `tests/e2e/xiaoxi_patrol_fallback_verify.mjs`（casual 穿搭两边界往返断言 + 调试日志断言）；新增/更新 `xiaoxiPatrol.test.ts`、`walkController.test.ts`、`PetCanvasRenderer.test.ts`、`useXiaoXiPet.test.ts`。`src/test/setup.ts` 在 Node 26 缺失 `window.localStorage` 时补内存 Storage（仅测试环境，保证全量用例可跑）。`npm run typecheck` exit 0；全量 Vitest **91 文件 / 788 项通过**；`npm run build` exit 0（12.23s）。
- **浏览器实测**：`xiaoxi_patrol_fallback_verify.mjs`（Edge headless 1280×720，casual）输出 `ALL_OK`，`faults=[]`、`errors=[]`：左边界 `bump_l_brake→walk_2(不镜像) → bump_l_pivot→walk_1(不镜像) → turn_front→idle → turn_r→walk_1(镜像)`；右边界 `bump_r_brake→walk_2(镜像) → bump_r_pivot→walk_1(镜像) → turn_front→idle → turn_l→walk_1(不镜像)`；直行仅 `walk_1/walk_2`、无移动中 `idle`；`bobMin=-0.9px`、`motionScale 0.997–1.006`；调试日志 82 条；证据 `docs/evidence/xiaoxi-patrol-fallback-20261231/`。`xiaoxi_patrol_loop.mjs`（sport）在 1280×720 / 1440×900 / 390×844 回归通过。
- **范围**：未改后端/数据库/权限/评分规则/AI 抽屉；未新增图片；未提交/推送。


## 2026-12-31 02:30～02:48 小析巡逻一致性核验（GIF 预览 vs Canvas）+ 转身零头时间结转 + 小析面板宽度自适应（未提交）

- **核验方式**：Edge headless 1280×720 真实页面逐 rAF 采样 20.5s / 1208 帧，覆盖完整 minX→maxX→minX 闭环、321ms 主线程卡顿、450ms 标签页隐藏/恢复；证据 `docs/evidence/xiaoxi-patrol-consistency-20261231/`（README、trace-1280.json、frames-anchor-line.png）。
- **4 项诊断均通过**：① 帧表/重置：WALK_L/R 严格 3 帧循环、BUMP_TURN_L/R 严格 4 段、guard=false 0 次、进入首帧 frameIndex=0；② 边界/转身：转身期 xSpread=0、vx=0、朝向转身结束才翻面、无倒退；阶段 0/167/300/400ms（配置 0/160/290/400，rAF 量化内）、总 533–534ms=520ms 取整到 32 rAF 帧；③ 基线/阴影：13 帧内容底行 y=189，runtime top 恒 -91、脚底基线恒 y=712、boxBottom−y=0、整数对齐、清屏=逻辑×DPR、alpha/composite 复位；④ dt：busy 321ms → Δx 4.88px（≤5px）且只进 1 帧，隐藏 450ms → 清屏非透明像素 0、恢复 Δx 0.15px，步行帧停留均值 120.3ms、3 帧周期 364.2ms（60Hz 量化）。
- **代码改动**：`walkController.ts` 转身在本拍 dt 内提前结束的剩余时间结转给下一段散步（`simulateWalk(leftover)`），避免每次转身丢掉 rAF 零头造成行走相位累计偏慢；`PetCanvasRenderer.vue` 开发调试日志 `[XiaoXi][patrol]` 增加 `sequenceLength/firstFrame/lastFrame/frameElapsedMs`；`XiaoXiAssistant.vue` 面板宽度 `min(388px, …)` → `clamp(360px, 28vw, 440px)`（1920 22.9% / 1440 28.0% / 1280 28.1% / 1024 35.2%，无内容溢出，移动端不变）；单测 `walkController.test.ts` 新增 16ms 步长结转用例、`PetCanvasRenderer.test.ts` 调试字段断言。
- **验证**：定向 vitest 14 文件 / 144 项通过；全量 Vitest 91 文件 / 789 项通过；`vue-tsc --noEmit` 0 错；`vite build` 成功；`xiaoxi_patrol_loop.mjs` 三视口 faults=[]、`xiaoxi_patrol_fallback_verify.mjs` ALL_OK。
- **提醒**：GIF 连续闭环对应“散步模式=开”；默认（auto）是随机步距 + 6.5s 驻留 + 温和反向，不会每次走到边界，视觉节奏与 GIF 演示片段不同非帧表/时序错误。未改后端/权限/评分；未新增图片；未提交/推送。

## 2026-12-31 02:50～03:05 小析触边动作雪碧图列序整理 + Web 端旧画面排查

- **雪碧图列序整理**：按状态分组重排 13 列横向条图（仍 2600×200、单格 200×200、脚底基线 y=189、WebP 无损），新列序 `walk_r_1..3 → walk_l_1..3 → bump_r_brake → bump_r_pivot → turn_front → turn_l → bump_l_brake → bump_l_pivot → turn_r`，右边界转身 7–10 四帧连续、左边界 11–13(+9) 连续；同步 `frontend/scripts/preprocess_xiaoxi_patrol_pack.py` FRAMES/PACK_VERSION 4.0.0、`frontend/src/config/xiaoxiPatrol.ts` 的 `XIAOXI_PATROL_FRAME_KEYS` 与 `XIAOXI_PATROL_ASSET_VERSION='patrol-v5-20261231'`、`frontend/src/config/__tests__/xiaoxiPatrol.test.ts` 列序分组断言、`frontend/public/pet/patrol/{sport,training}/{patrol_sheet.png,patrol_sheet.webp,manifest.json}`（sport 由 13 张单帧逐像素重建并复验 13/13 一致；training 按旧列映射重排；重排前备份在会话 workspace `patrol_sheet_order_backup/`）。
- **验证与构建**：`npm run typecheck` exit 0；巡逻相关 5 个 Vitest 文件 **66 项全通过**（xiaoxiPatrol / rendererPatrolOrientation / PetCanvasRenderer / walkController / patrolGhosting）；`npm run build` exit 0（22.73s，dist 更新为 `patrol-v5-20261231`，新 AppLayout chunk `AppLayout-3Vr2BiIB.js`）。
- **Web 端旧画面定位**：用户 02:52 录屏（`20261230-1852-01.7724671.mp4`，系统时间 02:52:01–02:52:32）里小析是正面 3/4 的旧 32 帧图集 walk（会眨眼），不是 13 帧侧身巡逻素材；当时 02:51:46 刚改 TS 为 v5 而条图到 02:52:52 才写完，且 02:43 的旧 dist 仍为 `patrol-v4-20261231`。检查本机仅 `127.0.0.1:5173` Vite dev（PID 7068，02:48:02 启动）与 18080 后端 API（根路径 401 JSON），无 4173 preview、无 Service Worker/PWA 注册。全新 Edge headless 打开 5173（sport + 巡逻开）实测请求 `patrol_sheet.webp?v=patrol-v5-20261231` 200（225572 bytes，`Cache-Control: no-cache`）、`patrolAtlasReady: true`、`fps≈59.9`，确认当前源码与构建产物正常；录屏旧画面成因是浏览器标签停留在旧页面/旧缓存（或命中重排窗口），需关闭旧标签后重开 `http://127.0.0.1:5173` 并 `Ctrl+Shift+R` / DevTools Network 勾 Disable cache / Empty cache and hard reload，核对 Network 中 `patrol-v5-20261231` 请求及 Console `__xiaoxiPetLiving.engine.getSnapshot().patrolAtlasReady === true`；另确认穿搭为“运动装”、巡逻模式为“开”（默认 auto 会随机步距+6.5s 驻留，不等同 GIF 连续往返）。未改后端/权限/评分/AI 抽屉；未提交/推送。


## 2026-12-31 17:10～17:35 小析 4 套穿搭新精灵图（sport/training/review/rest）构建与接入

- **素材**：`C:/Users/ASUS/Desktop/1/小析二次元三视图与走路模板/`（sport 4 帧待机/左右走/两张 4 帧掉头/5 帧转身；training/review/rest 5 帧建模雪碧图 + 4 帧走路）。
- **构建脚本**：`frontend/scripts/preprocess_xiaoxi_outfits.py`（PIL+numpy）：四边泛洪去白底（保留内部白色）+ 边界羽化/预乘 alpha 缩放；水平投影切帧（细缝合并、按宽度占比分摊帧数、等分位置谷值切点，修复 idle 4 帧黏连误切）；统一 200×200 画布、anchor {0.5,1.0}、基线 y=189、alpha 加权重心 x=100；输出 `public/assets/outfits/{sport,training,review,rest}/spritesheet_all.png`（1600×800 RGBA 8×4）+ `manifest.json` + `outfits_manifest.json`。各套 29 帧名（sport 24 唯一格 / 其余 13 唯一格）：idle 4 帧（3.5/3.0fps）、walk_r/l 4 帧（8fps）、bump_turn_right/left 4 段（bump_*_brake→bump_*_pivot→turn_front→turn_*，160/130/110/120ms，9fps）、turn_right_to_left/left_to_right 5 帧（9fps）。training/review/rest 的 walk_l 由 walk_r 镜像，idle 复用 5 帧图正面帧，turn/bump 由 5 帧图左/3-4左/正/3-4右/右映射；sport 掉头取 4 帧掉头图、5 帧转身取转身帧图。
- **运行时接入**：新增 `frontend/src/config/xiaoxiOutfits.ts`（清单/精灵图预加载、canonical id 映射 casual→training/study→review、3 拍→4 帧行走映射、掉头帧键校验、待机索引/呼吸系数）；修改 `frontend/src/components/XiaoXiRigCanvas.vue`：可见桌宠在掉头/转身、行走、待机（非拖拽/rest/睡眠）优先绘制新穿搭精灵帧，每帧 clearRect、状态/位置/朝向/帧进度仍唯一来自 WalkController，换装仅切换贴图不重置状态；拖拽/rest/睡眠及资源未就绪时回退既有 rig/walk.png。
- **验证**：`validation.json` 4 套全部 ALL_OK（1600×800 RGBA、透明率 83.4%/91.7%/91.4%/91.4%、29 帧全部基线 189/水平在界内、walk_r 4 帧各异、training/review/rest walk_l 与 walk_r 逐像素镜像）；`tests/e2e/xiaoxi_outfits_verify.mjs` 实机 4 套×待机/行走/掉头：9 个资源请求全 200、404=0、consoleErrors=0、画布区域非透明像素 3200–4411；新增 `src/config/__tests__/xiaoxiOutfits.test.ts` 5 项；全量 `npm test` 93 文件 / 807 项通过；`npm run typecheck` exit 0；`npm run build` exit 0（dist/assets/outfits 已拷贝）。证据 `docs/evidence/xiaoxi-outfits-20261231/`。未改后端/数据库/权限；未提交。

## 2026-12-31 17:36～17:45 全量测试复验 + 换装后拖拽/功能交互串装修复（未提交）

- **全量测试**：前端 `npm test` 93 文件 / 808 项通过、`npm run typecheck` exit 0、`npm run build` exit 0；后端 `./mvnw verify` 35 测试类 / 269 用例通过（errors=0、failures=0，仅独立测试库 `health_check_test` 迁移）。构建时 Vite 清空旧 `dist/assets`（334 文件）被沙箱批量删除守卫拦截，改为先将旧 `dist` 重命名为 `frontend/dist_prev_20261231` 再全量构建，新 `dist` 完整产出。
- **问题复现**：真实浏览器 hook `xiaoxi-rig-canvas.drawImage` 来源，复习装待机仅绘制 `Bitmap:1600x800`（新 4 套精灵图），拖拽中与休息模式下全部变为 `/characters/xiaoxi/parts/*.png` 旧 rig 部件（成女比例、另一套服装）；根因为 `XiaoXiRigCanvas.vue` 的 `if (outfitPack && !isDragging && !isResting && !isSleeping)` 条件在拖拽/休息/睡眠时回退旧 rig 与 `walk.png`。
- **修复**：`XiaoXiRigCanvas.vue` 移除 `XiaoxiRigRenderer` 与 `walkSheet` 加载/绘制，4 套穿搭精灵图成为唯一视觉来源；拖拽 / `activityMode=rest` / 睡眠取当前穿搭 `idle_1` 静态帧（保留脚底基线呼吸，拖拽时取消），未就绪时画布清空而不串装；位置/朝向/状态/帧进度仍唯一来自 WalkController。`xiaoxiOutfits.ts` 新增 `resolveXiaoXiOutfitDisplayFrame()` 收敛帧决策。同步更新 `xiaoxiOutfits.test.ts`（新增 4 套 × 拖拽/休息/睡眠用例）与 `XiaoXiAssistant.test.ts`（移除旧 `walk.png` 预加载断言，此项由全量测试抓出）。
- **实机回归**：新增 `tests/e2e/xiaoxi_outfit_no_bleed_verify.mjs`（7 阶段：待机、拖拽中、拖拽后、休息、休闲、换装、换装后拖拽），`legacySources=0 / failedChecks=[] / badResponses=0 / consoleErrors=0 / ALL_OK=true`。证据 `docs/evidence/xiaoxi-outfits-20261231/no-bleed/` 与 README 追加章节。未改后端/数据库/权限/评分；未提交。

## 2026-12-31 17:46～17:52 运动装表情检查与统一重建

**问题定位**：运动装同一套内表情不统一——`小析_静止状态_4帧呼吸眨眼.jpg` 第 1/2/4 帧与 `小析_转身帧图_5帧_基于最新原图.jpg` 正面 3 帧为「张嘴开口笑」，而两张掉头 4 帧、左右走路及训练/复习/休息三套全部为「闭口温柔微笑」，待机/眨眼/转身/掉头切换时嘴型跳变。初版尝试跨源替换为 `小析_正面_脸部修整版.png`，虽统一闭口但造成眨眼帧眼距与脸型跳变，已放弃。

- **修复**：`frontend/scripts/preprocess_xiaoxi_outfits.py` 保留运动装原 4 帧呼吸眨眼图（同脸型/眼距/呼吸起伏），用同图第 3 帧（闭眼闭口微笑）嘴部区域 `x 88..112, y 84..98` 做 2px 预乘 alpha 羽化移植到第 1/2/4 帧，仅将张嘴改为闭口微笑；5 帧转身 `turn_r2l_*` / `turn_l2r_*` 改用闭口掉头 4 帧按方向重组，正面统一复用 `turn_front`；新增 `validate_sport_mouth()` 自检（核心嘴部区域与闭口基准 MAE ≤4）。
- **产物**：重跑构建后仅 sport 变化（29 帧 / 19 唯一格，SHA256 `98b597655f49`），training/review/rest 哈希不变；`mouthMae` idle_1/2/4 全为 0.0；单格羽化 1980 px、内部不透明白 794 px、底行 y=189、基线以下 0。
- **测试**：`src/config/__tests__/xiaoxiOutfits.test.ts` 增补 sport 表情映射断言（turn_front 与 turn_r2l_3/turn_l2r_3 同格、idle 4 帧各异）；`npm run typecheck` exit 0、`npm test -- --run` 93 文件 / 808 项通过、`npm run build -- --emptyOutDir false` 通过（默认清空旧 `dist/assets` 触发沙箱批量删除保护，故保留旧产物不清空，dist 四套 PNG 与源哈希一致）。
- **实机**：`node tests/e2e/xiaoxi_outfits_verify.mjs` 9 资源全 200、`requests404=[]`、`bad=0`、`consoleErrors=[]`，4 套×待机/行走/掉头画布可见像素 3049–4453；证据 `docs/evidence/xiaoxi-outfits-20261231/qa-sport.png`、`sport-face-audit.png`、`live-sport-idle.png`、`build-report.json`。未改后端/数据库/权限；未提交。

## 2026-12-31 17:50～18:03 小析 4 套穿搭「散步 / 待机 / 拖拽」三态统一

- **统一前差异**：散步已统一 4 帧 8fps（位移驱动 12.5px/帧）；待机 `sport` 3.5fps、其余三套 3.0fps；4 套 4 帧拎起素材已构建进清单（v2.1.0），但前端拖拽仍冻结 `idle_1`，未播放拎起动画。
- **资源层统一**（`frontend/scripts/preprocess_xiaoxi_outfits.py`）：待机统一 `IDLE_FPS=3.5`；清单 `fps` 统一 `idle 3.5 / walk 8 / turn 9 / lifted 8`，`anchors.ground {x:0.5,y:1.0}` 与 `anchors.lifted {x:0.5,y:0.14}` 四套一致；新增 `validate_three_states()` 构建期自检（三态帧数、帧率、帧时长、锚点与独立帧）。重跑脚本后 4 张 PNG 字节完全不变（SHA256 前 12 位 `9436c6c78940 / ca11e7de3b9c / 71c7c14d20d3 / ea7f33b2109f`），仅 9 份清单更新。
- **前端接入**（与同工作区并行落地合并）：`xiaoxiOutfits.ts` 补齐 `XIAO_XI_OUTFIT_LIFTED_*` 帧键/常量、`resolveXiaoXiOutfitAnchor()`、`resolveXiaoXiOutfitLiftedState()`、`resolveXiaoXiOutfitLiftSway()` 及 `resolveXiaoXiOutfitDisplayFrame()` 的 `lifted` 分支；`XiaoXiRigCanvas.vue` 拖拽时按顶部抓取锚点绘制 `lifted_1..4` 并叠加悬停轻晃，地面状态仍用底部中心锚点 + 基线 y=189，换装不重置状态；`PetAnimationFSM.ts` 新增 `lifted` 状态（优先级 92、动作锁、帧键与位移/朝向解耦）及 `interactions` 类型。`xiaoxiOutfits.test.ts` 将待机帧率断言从 3~4fps 收紧为精确 3.5fps，并新增三态帧数/帧率/帧时长/锚点一致性断言。
- **实机验收**（新增 `tests/e2e/xiaoxi_three_states_verify.mjs`）：Edge headless 1280×720，4 套 canonical 穿搭 × 待机 / 散步 / 拖拽，hook `xiaoxi-rig-canvas.drawImage` 单元格坐标反推播放帧键：`assets 9`、`badAssets 0`、`badResponses 0`、`consoleErrors 0`、`failedChecks 0`、`ALL_OK=true`；4 套实测帧键完全一致（`idle_1..4` / `walk_l_1..4` / `lifted_1..4`），无旧 rig 串装。12 张截图与 `report.json` 见 `docs/evidence/xiaoxi-three-states-20261231/`。
- **范围与未验证**：未改后端/数据库/权限/评分；Firefox / Safari / 真机触摸拖拽未实测；资源 URL 无版本号，浏览器需 `Ctrl+Shift+R` 硬刷新清理旧清单缓存。

## 2026-12-31 18:03～18:15 小析 4 套穿搭拎起悬空拖拽（lifted）完整交互

- **资源（`frontend/scripts/preprocess_xiaoxi_outfits.py`）**：合入 4 套 `lifted_*.jpg`（边缘泛洪去白底保留内部白 + 1px 羽化、水平投影切 4 帧、统一 200×200 / 基线 y=189 / 重心 x=100），清单升级 `2.1.0`：每套 `animations.lifted`（`lifted_1..4`，fps 8，`frameMs [120,100,100,100]`，帧序 0 惊讶抓起→1 左晃→2 右晃→3 闭眼悬停，`anchor {0.5,0.14}`），`anchors.ground {0.5,1.0}` 与 `anchors.lifted {0.5,0.14}` 分离且其余地面状态仍用底部中心锚点；4 套均 `1600×800 RGBA`、33 帧、lifted 4 帧各占不同单元格。构建报告 `docs/evidence/xiaoxi-lifted-20261231/build-report.json`。
- **帧/锚点配置读取（`frontend/src/config/xiaoxiOutfits.ts`）**：新增 `XIAO_XI_OUTFIT_LIFTED_*` 常量、`resolveXiaoXiOutfitAnchor()`、`resolveXiaoXiOutfitLiftedState({elapsedMs,vx,vxAgeMs,falling})`、`resolveXiaoXiOutfitLiftSway()`（悬停正弦轻晃 ±3% / ±0.045rad，`prefers-reduced-motion` 归零）及 `resolveXiaoXiOutfitDisplayFrame()` 的 `lifted` 优先分支；缺失 lifted 帧回退首个可用 lifted 帧。
- **指针/交互（`frontend/src/composables/pet/pointer.ts` + `useXiaoXiPet.ts`）**：真实指针 `setPointerCapture`；位移 ≥6px 或鼠标/笔按住 ≥120ms 进入 lifted（触屏长按 520ms 仍走原菜单），短按轻点保留原点击互动；拖拽期间水平速度平滑 `vx` 驱动 `lifted_2/3/4`（阈值 220px/s，120ms 无新移动归零回闭眼悬停）；坐标按可视容器钳制；`pointerup/pointercancel` 高于地面按 `g=2600px/s²` 匀加速 + 触地 22% 微回弹落回地面基线（不瞬移，reduced-motion 直接落位），落地切回 `{0.5,1.0}` 锚点、清空 lifted 状态并写回站位/巡逻锚点；暴露 `lifted/liftFalling/liftFrameKey/liftVx`。
- **可见层（`XiaoXiRigCanvas.vue`）**：lifted 时按顶部抓取锚点 `{0.5,0.14}` 旋转/平移绘制，不画地面阴影；`lifted_4` 叠加 `resolveXiaoXiOutfitLiftSway` 轻晃；每帧 `clearRect`、`clampPetDeltaMs` 钳制 dt、位移/朝向/帧索引解耦；换装仅切换当前穿搭贴图与清单，不重置位置、拖拽状态或帧进度。
- **旧 v5 FSM 层（`PetAnimationFSM.ts` + `pet_timeline_v5.json` + `PetCanvasRenderer.vue`）**：新增 `lifted` 状态（priority 92、不可打断、动作锁、帧键与 `liftFrameKey` 同帧、位移不积分），`requestState` 锁死防止 `walk_*/bump_*` 抢占；`releaseLift` 高于地面走 `falling→impact_fall→recover→idle`；旧 `grabbed` 自由悬浮路径与 `drag_and_drop` 链保持兼容，新增 `lift_and_drop: ['lifted','falling','impact_fall','recover','idle']`。`XiaoXiPetOverlay.vue` / `XiaoXiAssistant.vue`：FAB 增加 `xiaoxi-fab--lifted`、`data-lifted/data-lift-frame/data-lift-falling`，`draggable=false` + `dragstart.prevent`，`user-select:none`、`touch-action:none`，拖拽/拎起 `cursor:grabbing`。
- **测试与验证**：新增 `src/pet/__tests__/liftedFsm.test.ts`（6 项）、`xiaoxiOutfits.test.ts` 追加 3 项，`XiaoXiAssistant.test.ts` 更新 3 项旧“松手自由悬浮”断言为“重力落回地面基线”并新增 4 项（长按 120ms 进拎起、水平速度切帧/边界钳制/`pointercancel` 落地、lifted 中换装不重置、数据属性），`PetCanvasRenderer.test.ts` 新增旧 FSM 拎起联动用例；`tests/PetAnimationFSM.spec.ts` 状态数更新为 18 并允许 lifted 帧来自新穿搭图集。**全量 Vitest 94 文件 / 821 项通过；`npm run typecheck` exit 0；`npm run build` 成功；构建产物校验 4 套均在 `dist/assets/outfits/<id>/{spritesheet_all.png,manifest.json}`、透明率 0.836/0.886/0.881/0.883、lifted 4 帧角点透明且单元格互异。** 未改后端/数据库/权限/评分；真实浏览器 e2e 本轮未重跑（需启动本地前后端并按 README 流程），Firefox/Safari/真机触摸未实测；未提交。

## 2026-12-31 18:16～18:20 4 套穿搭全功能状态精确防串装校验（未提交）

- **动机**：上一轮仅验证 `review/rest` 且只能识别 `Bitmap:1600x800`，无法区分具体套装；本轮按用户要求逐一排查其余服装。
- **方法**：新增 `tests/e2e/xiaoxi_outfit_all_verify.mjs`，用 `WeakMap(blob.size → ImageBitmap)` 精确标记 4 张精灵图（`sport=745137`、`training=512520`、`review=532341`、`rest=512592`），hook `xiaoxi-rig-canvas.drawImage` 归因每次绘制。
- **覆盖与结果**：4 套 × 18 阶段 = **72 项全通过**（待机、拎起 grab/左晃/右晃/悬停/落体、休息态及其拖拽、休息态切装往返、休闲、右边界巡逻与掉头、助手面板 img 来源、跨页面导航保持），`badResponses=0 / consoleErrors=0 / ALL_OK=true`；同样未发现其他服装串装。证据 `docs/evidence/xiaoxi-outfits-20261231/all-outfits/`。
- **环境处理**：Vite dev server 源码热更新缓存异常（模块返回空）导致页面报 `does not provide an export named 'XIAO_XI_OUTFIT_LIFTED_GRAB_MS'`，重启 `vite --force` 后恢复。当前工作区前端 Vitest 94 文件 / 821 项通过、`vue-tsc --noEmit` exit 0。未改业务源码，未提交。

## 2026-12-31 17:55～18:15 小析散步「帧率-动作-位移」同步修复（位移驱动 12.5px/帧，未提交）

- **用户反馈与探针**：小析散步帧率动作对不上、不跟手不跟脚。Edge headless 真实页面 hook `xiaoxi-rig-canvas.drawImage` 读 `(col,row)`→帧键：修复前 8s 内仅 `walk_l_1..4` 循环，切帧约 15fps（121 次/8s）、dwell 均值 66.2ms（15.6–84.8ms）、每帧位移 1.68/8.33/6.68px 抖动，帧序 `l2 l3 l4 l1 l2 l1…` 倒帧。
- **根因**：`xiaoxiOutfits.ts` 旧 `resolveXiaoXiOutfitWalkColumn()` 把 WalkController 3 拍循环（`walk_r_1→2→3→2`，100ms/拍，300ms 一轮）按 `t=(beat+elapsed/120)/3` 重映射到 4 帧 8fps 新精灵图 → 每帧仅 75ms（≈13fps）、3 拍往返映射 4 帧出现 `4→2` 式倒帧，且与 100px/s 对应的 12.5px/帧脱钩。
- **修复**：`frontend/src/config/xiaoxiOutfits.ts` 删除 `XIAO_XI_OUTFIT_WALK_BEATS` 与旧重映射；新增 `XIAO_XI_OUTFIT_WALK_FPS=8`、`XIAO_XI_OUTFIT_WALK_STRIDE_PX=100/8=12.5` 及 `resolveXiaoXiOutfitWalkStridePx/FrameMs/ColumnByDistance/ColumnByTime`；行走帧改由**真实位移**驱动 `col floor(distance/12.5)%4`（`walk_r/l_1..4` 正向循环，起步/减速自动随步速变慢，不滑步不倒腿），缺位移时 125ms/帧兜底；`XiaoXiRigCanvas.vue` 行走分支传入 `patrolDistanceAccumulated`（WalkController 仅 walk 态累计、转身清零）、`walkElapsedMs`、`manifest.animations.walk_r.fps`，位置/状态/朝向仍唯一来自 WalkController。`xiaoxiOutfits.test.ts` 旧 3 拍→4 帧用例替换为位移驱动断言（12.5px/帧、连续位移无倒退、时间兜底、非法输入钳制）。修复时全量 Vitest 93 文件 / 808 项通过、`vue-tsc --noEmit` exit 0；收尾单跑 `xiaoxiOutfits.test.ts` 9 项通过（含并行会话三态/lifted 用例）。
- **实机验收**（新增 `tests/e2e/xiaoxi_walk_sync_verify.mjs`，Edge headless 1280×720 + Vite dev mock `/api`，hook 可见 Canvas 绘制帧键并与 `engine.getSnapshot()` 的 `patrolState/direction/patrolX/patrolDistanceAccumulated/patrolVx` 逐帧对齐）：`ALL_OK=true`、`errors=[]`。4 套穿搭（sport/casual→training/study→review/rest）各 5s：巡航 dwell 均值 125ms（116–134 / 117–134 / 117–134 / 117–134ms），每帧位移均值 12.5px（11.67–13.38px），严格 `walk_*_1→2→3→4→1` 正向循环，`badSequenceCount=0`、`shortDwell=0`；sport 完整往返：`BUMP_TURN_LEFT` `bump_l_brake→bump_l_pivot→turn_front→turn_r` 182/117/117/118=534ms、`BUMP_TURN_RIGHT` `bump_r_brake→bump_r_pivot→turn_front→turn_l` 167/133/118/116=534ms，`xSpread=0`，翻面后首帧 `walk_r_1`（x=268.49）/`walk_l_1`（x=1171.04），全程每帧位移 12.49px（11.68–13.38px），9+9 项 checks 全 true。实机 8 帧画面条（`sport-walk-8frames-sheet.png`，2x 画布裁切）：`l_1 x=1218→1207→1195→1182→l_1 1170→1157→1145→1132`，每帧 11–13px。证据 `docs/evidence/xiaoxi-walk-sync-20261231/`（README、result.json、sport-walk-frames.json、sport-frame-1..8.png、8 帧条图、2 张实机截图）。
- **验证注意事项**：headless 2x 画布或同机并行跑重测试时 rAF 采样间隔变粗，会把切帧观测量化成 67/183ms、10.0–15.0px 的假「短停留/越界」；时序断言需在 1x 且无并发重负载下执行。期间 Vite dev 因源码热更新模块缓存为空（返回 175B 空模块）导致页面报缺 `XIAO_XI_OUTFIT_LIFTED_GRAB_MS` 导出，`vite --force` 重启后恢复。未改后端/数据库/权限/评分；未提交。

## 2026-12-31 18:09～18:25 衣柜体系 4 套服装 DOM + Canvas 双重精确防串装校验（未提交）

- **动机**：上一轮按精确归因验证了新 4 套精灵图（72 项），本轮按用户要求以同样方式排查衣柜体系（`XiaoXiPet` 64 帧 webp、8 帧招手、`XiaoXiMascot` 共享头像）其余服装。
- **方法**：新增 `tests/e2e/xiaoxi_wardrobe_all_verify.mjs`，按 URL 精确分类 DOM `<img>` 来源（wardrobe 四套目录、wave pack 目录、四套共享基础头像），并复用 `WeakMap(blob.size → ImageBitmap)` 归因 `xiaoxi-rig-canvas.drawImage`。
- **覆盖与结果**：衣柜 4 套（sport/casual/study/rest）× 16 阶段 = **64 项全通过**（基础态、7 个帧预设、戳一戳/摸摸头、拖拽后、休息/休闲/巡逻、换装往返），`badResponses=0 / consoleErrors=0 / brokenImages=0 / ALL_OK=true`；证据 `docs/evidence/xiaoxi-outfits-20261231/wardrobe-all/report.json`。与新精灵图 72 项合计 136 项，未发现任何服装串装。
- **修正说明**：期间脚本自身两处误报已修正——巡逻态 DOM 无 `<img>`（由 Canvas 绘制）故补 Canvas 归因；面板刚打开时 Vue 的 img src 绑定存在短暂时序，增加收敛等待；互动按钮正确类名为 `.xiaoxi-brand__mascot`。未改业务源码，未提交。

## 2026-12-31 18:15～18:30 拖拽拎起 Firefox / WebKit(Safari 内核) 跨浏览器实机验收（未提交）

- **环境**：本机无 Firefox/Safari，`npx playwright install firefox webkit` 下载 Playwright 官方 Firefox 1589 与 WebKit 2413（Safari 同内核等价代理）至 `%LOCALAPPDATA%\ms-playwright`；`tests/e2e` 临时 `npm i playwright@1.66.1 --no-save`（package.json 未改）。
- **新增** `tests/e2e/xiaoxi_drag_crossbrowser_verify.mjs`：复用 drawImage 单元格坐标 hook，4 套穿搭 × 完整拖拽链（抓起 180ms → 左甩 → 右甩 → 悬停 → 松手落地）× 2 引擎 = 8 组。
- **结果**：**ALL_OK=true**（failedChecks=0 / badAssets=0 / badResponses=0 / consoleErrors=0）；拖拽窗口内 `lifted_1..4` 全部命中、落地后回 idle 且无悬空晃动帧；16 张截图 + `report.json` + `README.md` 存 `docs/evidence/xiaoxi-drag-crossbrowser-20261231/`。
- **关键排查**：首轮 Firefox 松手卡 `lifted_4` 不落地，逐层对照实验（最小页指针事件正常 → fab 三组隔离 → 双向甩动二分复现）定位为**测试脚本把光标拖出 1280 视口（cx+160≈1392），Playwright Firefox 在视口外坐标不派发 pointerup**；WebKit 容忍视口外坐标故未暴露。脚本右甩终点收拢视口内后两引擎一致通过。真实用户不可能在视口外松手，应用无需修改。
- 夹具细节：SSE mock 改 200 text/event-stream（Firefox 对 204 EventSource 报连接告警）；casual/study/rest 的 idle 与 turn_front/l2r_3/r2l_3 共用正面格，帧键逆映射按前缀消歧并放行共用键；落地判定用 `data-lifted/data-lift-falling` 属性（与并行会话对该脚本的改进合流）。未改业务源码，未提交。

## 2026-12-31 18:10～18:28 拎起“没反应/看不到”定位与修复（旧 grabbed 抢占 + 问候气泡挡头 + 清单缓存版本）

- **实机定位**（Edge headless 1280×720 / 5173）：新开页面拖拽本身能进 `lifted` 并绘制 `lifted_1..4`，但发现两个真实缺陷：① 旧 v5 FSM 的 `[pet.dragging]` watcher 在 `lifted` 同拍执行 `grabFromExternal()`，把状态从 `lifted` 覆盖成 `grabbed`（调试台显示“被抓赶/悬空挣扎”，`liftActionLock=false`），松手走旧自由悬浮而非 `falling`；② 页面加载前 5 秒的问候气泡底边压在桌宠头顶（视觉高 128 超出 96 命中框 38px），其“互动与换装”按钮拦截了从头顶按下（1.5s 内抓头拖拽无效，气泡收起后才正常）。
- **修复**：`PetCanvasRenderer.vue` 的 `[pet.dragging, pet.edgeTab]` watcher 在 `liftActive || pet.lifted` 时不再走旧 `grabFromExternal/releaseFromExternal`，调试快照恢复 `lifted → falling → impact_fall → idle` 且动作锁生效（`PetCanvasRenderer.test.ts` 补 `dragging=true` 同拍场景）；`XiaoXiAssistant.vue` 的 `greetingBubbleStyle` 以视觉头顶（`visual.y - 38`）为底边基准，气泡底边让出命中区（1.5s 内头顶快速拖拽即 `lifted=true` / `lifted_2`）；`xiaoxiOutfits.ts` 新增 `XIAO_XI_OUTFIT_ASSET_VERSION='2.1.0'`，根清单/4 套清单/4 张精灵图 URL 统一追加 `?v=2.1.0`，避免旧缓存清单（无 lifted 帧）导致拖拽只显示旧帧（`xiaoxiOutfits.test.ts` 断言常量与清单 version 一致）。
- **验证**：Edge 实测 200ms 按住 → `lifted_1`；左拖 `lifted_2`；右拖 `lifted_3`；悬停 250ms `lifted_4`；松手 `falling`→重力落地（y 回 612，游走恢复），`consoleErrors=[]`；`tests/e2e/xiaoxi_drag_crossbrowser_verify.mjs` Firefox/WebKit 4 套 × 拖拽全链 **ALL_OK=true**（跨浏览器报告已更新为落地后地面帧）；定向 5 文件 / 114 项通过；全量 Vitest 97 文件 / 848 项通过（含并行行动流单测）；`npm run typecheck` exit 0；`npm run build -- --emptyOutDir false` 成功。未改后端；未提交。

## 2026-12-31 18:18～18:35 小析「行动流库」接入（轻柔招呼 / 开心喜乐）

- **背景**：仓库原先没有统一行动流库，小析可见主视觉由 `XiaoXiRigCanvas.vue` 绘制 4 套穿搭精灵图；本轮按现有清单/状态机规范新建最小可扩展行动流库并接入同一渲染循环。
- **新增资源**（`frontend/public/characters/xiaoxi/actions/`，均 RGBA 8bit 真透明，sha256 前 12 位 `e226afa9f7e7 / 1419ee1518cd / 9e48383bb48b`）：`neutral_3quarter.png`（864×1152，中立站姿参考资源）、`neutral_wave_4f.png`（1344×756，336×756×4 横向）、`happy_4f.png`（1344×756，336×756×4 横向）。
- **新增代码**：`frontend/src/config/xiaoxiActionFlow.ts`（动作配置唯一事实源：`XIAO_XI_ACTION_LIBRARY` 注册 `neutral_wave` / `happy`，`XIAO_XI_ACTION_NEUTRAL` 保留中立站姿引用，含切片/帧序/底部中心锚点绘制矩形/配置校验）；`frontend/src/pet/xiaoxiActionFlowMachine.ts`（行动流状态机：动作锁、播完回 idle、350ms 冷却、单帧 dt 钳制 ≤50ms）；`frontend/src/pet/xiaoxiActionRenderer.ts`（资源预加载 + 每帧 clearRect + 单格 336×756 严格切片 + `ctx.scale(s,s)` 等比 + 锚点 `{0.5,1.0}` + 贴地阴影）。
- **接入**：`useXiaoXiPet.ts` 暴露 `actionState / actionRejectReason / playAction / tickActionFlow / getActionFlowSnapshot` 及 DEV 钩子 `window.__XIAOXI_ACTION_FLOW__`；`XiaoXiRigCanvas.vue` 每帧驱动状态机，播放期间优先绘制行动流并从当前穿搭切回（身高比例 1.09 对齐穿搭 200 格内容高，末帧收势切回 idle 不跳尺寸），拎起/拖拽时让位；`XiaoXiPetLiving.vue` 调试台新增「轻柔招呼」「开心喜乐」两个预览按钮。
- **验证**：新增单测 `xiaoxiActionFlow.test.ts`（8 项：字段/RGBA 尺寸/切片/锚点比例/帧序/校验）+ `xiaoxiActionFlowMachine.test.ts`（9 项：动作锁/冷却/回 idle/dt 钳制/clearRect 与切片断言）+ `useXiaoXiPet.test.ts` 追加 1 项（19 项通过）；`vue-tsc --noEmit` exit 0；`npm run build` exit 0 且 dist 三张 PNG 与源字节一致；`tests/e2e/xiaoxi_action_flow_verify.mjs` 实机 `allOk=true`（两条行动流 4 帧全用到、切片 336×756 不跨格、等比、播放中连点被锁、播完 idle、冷却拒点、冷却后可重播、2 资源 200、0 404、0 console error）。全量 Vitest 97 文件 / 848 项中 `xiaoxiSleep.test.ts` 1 项在并行重负载下时序抖动失败、单独重跑 10 项通过。未改后端/数据库；未提交。

## 2026-12-31 18:30～18:55 小析休息/睡觉模式 8 帧雪碧图接入（两段式动效，未提交）

- **资源**：新增 `frontend/scripts/preprocess_xiaoxi_sleep.py`，读取 `C:/Users/ASUS/Desktop/1/xiaoxi_sleep_8frames.jpg`（1344×756，4×2）；仅四边泛洪去白底（保留白色短裤/袜子/枕头/被子与高光）+ 1px 羽化；按去背后空白投影自动识别实际内容区（原图行/列与名义 336×378 网格不对齐），8 帧统一归一化到 336×378（共用水平偏移、底边对齐基线 y=370）；产出 `frontend/public/assets/sleep/{xiaoxi_sleep_sheet.png,sleep_0..7.png,manifest.json}`（sheet RGBA 透明底，内部白色像素 6845–12386，相邻帧差异 3973–72814）。
- **前端**：新增 `frontend/src/config/xiaoxiSleep.ts`（雪碧图/时序常量 + 纯时间驱动两段式 FSM `XiaoXiSleepAnimator`：入睡 0→1→2→3→4 每帧 520ms → 熟睡循环 5→6→7 每帧 800ms；退出 4→3→2→1→0 每帧 250ms，入睡中途退出从当前帧回落；无 setTimeout/独立 rAF，rAF 钳制 dt 推进，activate/deactivate 幂等、reset 硬重置；`resolveXiaoXiSleepDrawRect` 整数像素固定矩形、站立帧与穿搭待机角色等高）。修改 `frontend/src/components/XiaoXiRigCanvas.vue`：`isResting || isSleeping`（休息模式按钮 + 闲置 120s 自动入睡）时绘制睡觉帧，退出播唤醒段后切回穿搭；拎起/拖拽 reset 让位；睡觉贴图未就绪回退穿搭待机帧；与并行会话的行动流绘制兼容（行动流优先）。同步更新 `tests/e2e/xiaoxi_outfit_no_bleed_verify.mjs` / `xiaoxi_outfit_all_verify.mjs`：rest 状态允许 `Bitmap:1344x756` 睡觉雪碧图，其余状态只允许当前穿搭精灵图。
- **验证**：新增 `src/config/__tests__/xiaoxiSleep.test.ts` 10 项全通过；`npm run typecheck` exit 0；`npm run build -- --emptyOutDir false` exit 0（dist 含 9 个 sleep 资源，sheet 哈希一致）；全量 Vitest 98 文件 / 852 项中 847 通过，5 项失败均在并行会话修改中的 `XiaoXiAssistant.test.ts` 拖拽失焦 / 散步 walking 用例（与睡觉动画无关）；实机 `tests/e2e/xiaoxi_sleep_verify.mjs`（Edge headless 1280×720）`ALL_OK=true`、`consoleErrors=0`：入睡帧序 `0,1,2,3,4,5,6,7,5,6,7,5`，停留 436/518/517/518/518ms（均值 501）与 801/802/802…（均值 802）；唤醒 `4,3,2,1,0` 267/251/250/251ms（均值 255）后回穿搭；绘制矩形恒 `1181,594,103,116`、源格严格 336×378；快速开关后仅一套 `0→1→2→3→4`。回归：`xiaoxi_outfit_no_bleed_verify.mjs` ALL_OK、`xiaoxi_outfit_all_verify.mjs` 72/72 ALL_OK。证据 `docs/evidence/xiaoxi-sleep-20261231/`（README、report.json、frame-0..7.png、02-sleep-loop.png、03-after-wake-outfit.png）。
- **说明**：未改后端/数据库/权限/评分；未实测 Firefox/Safari；闲置 120s 自动入睡与休息模式共用同一判定分支未单独等待实机计时；未提交/推送。

## 2026-12-31 18:48～19:00 小析助手素材检查与工作区归档整合（未提交）

- **来源与范围**：检查 `C:/Users/ASUS/Desktop/1/` 中的小析助手相关素材（无名为「小析助手素材」的独立文件夹，按实际目录执行）：`小析助手的行动流素材库`（32 文件）、`小析二次元三视图与走路模板`（34 文件）、`小析模型修复验收_20261231`（20 文件）、`小析立体感完善_20261231`（5 文件）、`xiaoxi_sleep_8frames.jpg`、Studio 小析角色包 `public/characters/xiaoxi/{rig.json,parts}`（75 文件）与 `src/characters/xiaoxi/pack.json`、`2/qa/after_volume_snapshot/pack.json`。未搬运 Studio 其余 11,771 个文件与 `2/` 其余 3,601 个建模/QA 过程文件。
- **归档**：新增 `docs/evidence/xiaoxi-assistant-materials-20261231/`：`action-library/`（28 张素材 + 标注 + 工具/清单，整库快照）、`action-extras/`（模板中未进素材库的 5 张透明底动作图）、`model-repair-acceptance/`、`volume-polish/`、`sleep-source/`、`live2d-delivery/`（`pack.json`、`pack.volume-snapshot.json`、终版 `rig/rig.json` + 74 个部件）；附 `README.md`、`manifest.json`、`SHA256SUMS.txt`（142 行）与可重跑工具 `tools/build_manifest.py`。模板 33 张图 = 素材库 28 + 扩展 5，完整覆盖。
- **核对**：归档副本 140/140 与源 SHA-256 一致、0 缺失/0 多余；运行期 `frontend/public/characters/xiaoxi/actions/` 5 张与源字节一致（happy 使用 `_v2`）；四套穿搭精灵图均为清单 2.1.0（`sport 9436c6c78940 / training ca11e7de3b9c / review 71c7c14d20d3 / rest ea7f33b2109f`）；睡觉源图 `727c97eef16d…` 与运行期 8 帧 sheet `aade3c2a6ce4…` 记录在案。
- **Live2D 核对与并行变化**：18:53 首次核对时工作区 `rig.json` 与 Studio 终版一致（`5799938f949e…`），44 个引用部件、74 个部件文件全部一致（记录于 `manifest.json.initial_check`）；约 18:57 另一并行会话清理旧资源，删除工作区 `rig.json`/`parts/`/`avatar.png`/`walk.png`，当前运行期不再加载该 rig。最终 rig 快照改存归档 `live2d-delivery/rig/`，避免验收材料与模型来源脱节；该删除不是本任务所为，未回退。
- **pack 差异**：立体感验收报告称 live `src/characters/xiaoxi/pack.json` 已含 `light/neckShadow/backHairShadow`，实测 live pack（14:38）只有 `lashBend/smileBend/frontHairUnified/bangsShadow`，所述字段仅存在于 `2/qa/after_volume_snapshot/pack.json`（13:09）；两份均已归档、脚本记录字段与哈希，未改写来源。
- **使用状态**：模板 33 张 = 运行期已用 20 + 未用 13（8 张外观参考、静止单图、2 张备用转身、开心 v1、睡觉 4 帧被 8 帧版取代）；行动库 28 张 = 构建接入 15 + `neutral_3quarter` 1 = 16 张已用，11 张参考/备用 + 1 张睡觉 4 帧被取代。素材库自身 README/manifest 生成时点为 18:07，未反映 18:18 后的行动流与睡觉接入，当前状态以归档 README/manifest 为准。
- **并行提交**：另一会话于 19:00:58 提交 `613eb4c`（接入小析行动流/睡觉/四套穿搭与新素材），其中带入了本归档 18:59 的中间快照（68 个受控文件：64 素材 + README/SHA/manifest/工具 + live pack）及旧 rig 删除；本任务在提交后补充的 `live2d-delivery/rig/`、`pack.volume-snapshot.json` 和更新后的 README/manifest/SHA/tools 仍为未提交工作区改动，本任务未执行 commit/push。
- **验证**：`tools/build_manifest.py` 退出 0（`archive_ok=true / source_files_checked=140 / template_complete=true / runtime_actions_match=true / archive_parts_match_source=true / initial_check_rig_match=true / runtime_rig_present_now=false / live_pack_has_volume_render_fields=false / snapshot_pack_has_volume_render_fields=true / mismatches=[]`），本地 `SHA256SUMS.txt` 142/142 复核通过；归档 130 张图像 Pillow `verify()` 全部可读、素材库 28 张尺寸/模式与 manifest 一致；定向 Vitest 4 文件 / 38 项通过（`xiaoxiActionFlow` 8、`xiaoxiOutfits` 9、`xiaoxiSleep` 11、`xiaoxiActionFlowMachine` 10；19:04 提交后复跑仍全通过）；未改业务代码/依赖/数据库/权限/评分，未重跑浏览器 E2E；证据见 `docs/evidence/xiaoxi-assistant-materials-20261231/README.md`。

## 2026-12-31 18:35～18:58 小析行动流库补全 4 条行动流（v2 喜乐 / 认真提醒 / 低落难过，未提交）

- **资源**（`frontend/public/characters/xiaoxi/actions/`，与源目录逐字节 SHA-256 一致，均 8bit RGBA 真透明、无阴影/无边框/无编号/无文字）：`neutral_3quarter.png`（864×1152，sha256 前 12 位 `e226afa9f7e7`）、`neutral_wave_4f.png`（1344×756，`1419ee1518cd`）、`happy_4f.png`（改用 `_v2` 源，`8b3132944fa3`）、`angry_pout_4f.png`（`089c6417d8b8`）、`sad_4f.png`（`85d6b6b147d2`）。
- **配置**（`frontend/src/config/xiaoxiActionFlow.ts`）：`XIAO_XI_ACTION_LIBRARY` 由 2 条扩为 4 条——`neutral_wave`（轻柔招呼，5fps）、`happy`（开心喜乐，6fps）、`angry_pout`（认真提醒（可爱生气），5fps）、`sad`（低落难过，4fps）；均 `layout:"horizontal" / frameWidth:336 / frameHeight:756 / frameCount:4 / loop:false / anchor:{x:0.5,y:1.0} / nextState:"idle"` 并使用需求指定 tags；`XIAO_XI_ACTION_NEUTRAL` 保留 `neutral_3quarter` 静态参考；`validateXiaoXiActionLibrary()` 无错误。
- **状态机/渲染**：沿用 `xiaoxiActionFlowMachine.ts`（动作锁、单帧 dt 钳制 ≤50ms、非循环播完回 idle、350ms 冷却）与 `xiaoxiActionRenderer.ts`（预加载 4 张 1344×756 精灵图并校验尺寸、每帧整幅 clearRect、严格 336×756 单格横向切片、`ctx.scale(s,s)` 等比不变形、底部中心锚点对齐脚底基线）；`XiaoXiRigCanvas.vue` 播放期间优先绘制行动流，结束无缝切回当前穿搭 idle；`XiaoXiPetLiving.vue` 调试台 4 个按钮均可触发。
- **验证**：`xiaoxiActionFlow.test.ts` 8 项（4 条字段精确匹配、5 张 PNG 存在/RGBA/尺寸、切片中线 168/504/840/1176、锚点等比、帧序与时长、配置校验）+ `xiaoxiActionFlowMachine.test.ts` 10 项 + `useXiaoXiPet.test.ts` 19 项全通过；`npm run typecheck` exit 0；`npm run build` exit 0（`dist/characters/xiaoxi/actions/` 5 张齐全）；`tests/e2e/xiaoxi_action_flow_verify.mjs`（Edge headless 1280×720 + Vite dev mock）重跑 `allOk=true`：4 条行动流首次接受、播放中连点 `locked` 拒绝、实际 drawImage 仅 `sx=0/336/672/1008` 且 `sw=336/sh=756` 单格等比、播完回 idle、冷却期 `cooldown` 拒点、450ms 后可重播；4 张 PNG 均 200、`requests404=[]`、`consoleErrors=[]`。全量 Vitest 97 文件 / 852 项中 851 通过，唯一失败为并行重负载下 `router.test.ts` 1 项 30s 超时，单独重跑 9/9 通过（与行动流无关）；收尾复核（18:58）全量 Vitest 97 文件 / 852 项全部通过。未改后端/数据库/权限/评分/依赖；未提交/推送。

## 2026-12-31 19:10～19:25 小析素材归档核对、旧过程文件清理与桌面素材整合（未提交）

- **素材整合核对**：`Desktop\1` 的小析素材已完整归档在工作区 `docs/evidence/xiaoxi-assistant-materials-20261231/`：行动流素材库 32、模板 34（28 在 `action-library` + 5 在 `action-extras`）、模型修复验收 20、立体感完善 5、睡眠源图 1，共 92 个源文件逐一 SHA-256 一致；模板文件名全部覆盖，无需重复复制。
- **Desktop\1 清理（保留 `langcore-live2d-studio`）**：删除 `2/`（3602 文件，1637.91 MB 分层/QA 过程）、`小析二次元三视图与走路模板/`（19.33 MB）、`小析助手的行动流素材库/`（14.61 MB）、`小析模型修复验收_20261231/`（31.75 MB）、`小析立体感完善_20261231/`（4.79 MB）、`xiaoxi_sleep_8frames.jpg`（0.58 MB），合计约 1.71 GB；`Desktop\1` 现仅剩 `langcore-live2d-studio/`。
- **工作区旧过程清理**：删除 12-29～12-30 的 36 个旧 xiaoxi `docs/evidence/` 目录（约 72.35 MB）、19 个旧 xiaoxi E2E（12-30 及以前）、6 个旧 preprocess 脚本（`align_xiaoxi_pet_frames` / `preprocess_xiaoxi_frames24` / `frames64` / `wave` / `wave_q` / `slice-xiaoxi-wardrobe`）、无引用的 `frontend/public/static/assistant/pet/xiaoxi-frames24-sheet.png`（2.4 MB）；保留 12-31 的 16 个当前 evidence 目录、14 个当前 E2E、3 个当前脚本（patrol/outfits/sleep）。
- **未删（仍被当前引用）**：旧 v5 Canvas 引擎 `PetCanvasRenderer.vue` 及 `PetAnimationFSM`/`renderer`/`renderMath`/`engine` 等仍由 `XiaoXiPetLiving` 隐藏挂载，承担状态持久化、调试台、睡觉/唤醒与 `__xiaoxiPetLiving.engine`（13 个当前 E2E 依赖）；旧 DOM 回退 `XiaoXiPet.vue` 仍用于 FAB 回退与助手抽屉头像。直接删会报错，需先迁移状态同步/调试/头像后再清理；本次保留。
- **验证**：`vue-tsc --noEmit` exit 0；全量 Vitest **97 文件 / 851 项通过**；`vite build` exit 0（13.42s）。未改后端/数据库/权限/评分；改动未提交。

## 2026-12-31 19:15～19:38 小析过程素材整合补全：表情行动流接入用户可见入口（未提交）

- **背景**：`Desktop/1` 过程素材里的 4 套穿搭（sport/training/review/rest）、8 帧睡觉动画、4 条行动流（轻柔招呼/开心喜乐/认真提醒/低落难过）已在运行期；本轮把行动流从仅调试台可用补成用户可见的「互动与换装 → 表情」入口。
- **前端**：`frontend/src/components/XiaoXiAssistant.vue` 新增「表情」按钮行（👋 招呼 / 😄 开心 / 😤 生气 / 😢 难过），调用 `pet.playAction`；播放中禁用 4 个按钮，播完回当前穿搭 idle；根节点增加 `data-pet-action` 供实机与自动化核对。未改素材、动作配置、穿搭/睡觉渲染、状态机、后端。
- **并行同步**：并行会话将品牌头像/FAB 从旧 64 帧 `XiaoXiPet` 切为四态 `XiaoXiMascot` 后，既有「疲惫」心情预览断言仍期待旧 happy；按 `resolveAssistantMascotState` 的 疲惫→rest 规则将 `XiaoXiAssistant.test.ts` 该断言修正为 `rest`（仅测试，不改变并行组件逻辑）。
- **测试**：定向 Vitest 6 文件 / 128 项通过（`XiaoXiAssistant` 71、`xiaoxiActionFlow` 8、`xiaoxiOutfits` 9、`xiaoxiSleep` 11、`xiaoxiActionFlowMachine` 10、`useXiaoXiPet` 19）；`vue-tsc --noEmit` exit 0；`xiaoxi_action_flow_verify.mjs`、`xiaoxi_outfit_all_verify.mjs`、`xiaoxi_sleep_verify.mjs` 三个浏览器脚本复跑 ALL_OK、0 console error / 0 bad response；另用 Edge headless 1280×720 真实点击「互动与换装 → 开心」：`data-pet-action=happy`、实际绘制 `happy_4f.png` 336×756 单格、4 按钮 disabled、约 0.7s 回 idle、`data-pet-outfit` 仍 sport、无 pageerror / 4xx。
- **全量说明**：全量 Vitest 在并行会话改版进行中运行，96 文件 / 841 项中 8 项失败，失败项不在本轮小析定向 6 文件内；本轮不以全量数为验收依据，待并行改版收口后由最终基线复核。
- **证据**：`docs/evidence/xiaoxi-emotion-ui-20261231/`（README、`01-emotion-buttons.png`）。未改后端/数据库/权限/评分/依赖；未提交/推送。

## 小析七组动作雪碧图接入
- 桌面 1 目录六张 JPEG 与项目 sleep-source 归档睡眠图，经 Windows PowerShell 运行 frontend/scripts/slice-xiaoxi.ps1 导出 frontend/public/pet/actions/*.png。睡眠原图行间错位，取样下移 20px。逐格检查 56 帧上下透明边缘和 y=369 接触行通过。
- XiaoXiRigCanvas 预加载并按 4×2 取帧，动作预设、徽章、自动事件映射共用 pet/actions.ts。巡逻按控制器转身进度取帧，睡眠分前摇和呼吸循环。
- frontend 下 npm test -- actions.test.ts xiaoxiFrames64.test.ts useXiaoXiPet.test.ts --maxWorkers=1 通过 4 文件 31 项。npm run build 首次调整可见层时缺 packId，修复后 vue-tsc 和 Vite 构建通过。未进行浏览器交互验收，后续可核对双向巡逻及业务事件切换。

## 2026-12-31 19:40～19:52 小析待机眨眼帧统一：training/review/rest 补闭眼帧（资源包 2.2.0，未提交）

- **问题根因**：待机 `idle` 4 帧 3.5fps 循环里只有运动装 sport 的源素材是「4 帧呼吸眨眼」整图（`idle_3` 闭眼）；training/review/rest 源包只有 5 帧建模图（1 张睁眼正面），旧构建把 `idle_1..4` 全指向同一正面单元格，仅靠 `XiaoXiRigCanvas` 的 `staticIdle` ±1.2% 呼吸缩放撑待机，缺闭眼动作帧。
- **素材**：`docs/evidence/xiaoxi-blink-20261231/`（`source/blink_{training,review,rest}.png` 200×200 RGBA 闭眼帧；`raw/gen_*.png` AI 局部编辑中间稿）：以各穿搭正面待机帧为底、参考 sport 闭眼睫毛样式仅重绘双眼（复习装保留眼镜框/高光），非眼部对齐后按 diff 眼部蒙版+羽化只替换眼部像素，alpha 与正面帧逐像素一致；变化 441～582px、bbox 均在眼带内（training 70..130×63..89、review 74..123×66..89、rest 73..125×63..87）。
- **构建/资源**：`frontend/scripts/preprocess_xiaoxi_outfits.py` 新增 `--blink-dir`（默认上述 source 目录）与 `load_blink_cell`/`validate_blink_frame`；training/review/rest 的 `idle_1/2/4` 仍共用建模正面帧、`idle_3` 改为闭眼眨眼帧（`idle_1/2/4` 同格 coords `0,1`；`idle_3` 为 `1,1`），4 套统一「正面→正面→闭眼→正面」4 帧循环，眨眼帧每次循环停留约 286ms 与 sport 同拍；`staticIdle` 仍为 true，三套原有 ±1.2% 呼吸继续叠加。资源版本 `2.1.0→2.2.0`（根清单/4 套清单/`XIAO_XI_OUTFIT_ASSET_VERSION` 同步防旧缓存）；`uniqueCells` sport 23（精灵图哈希 `9436c6c78940` 与 2.1.0 字节一致）/其余 18（training `2acf210096c1`、review `49cdab47b8e2`、rest `349983d3a606`）。
- **代码/测试**：`frontend/src/config/xiaoxiOutfits.ts` 版本与注释；`frontend/src/config/__tests__/xiaoxiOutfits.test.ts` 新增断言「4 套 `idle_3` 均与 `idle_1` 不同格；非运动装 `idle_1=idle_2=idle_4=turn_front`」。定向 `xiaoxiOutfits.test.ts` 9/9 通过；全量 `npm test` 95/96 文件、840/841 项通过（唯一失败为无关的 `src/__tests__/router.test.ts` 既有用例在机器高负载下 30s 超时）。
- **实机/证据**：本地 vite 5173 读到 `training/manifest.json version=2.2.0, idle_3=(1,1)`；`docs/evidence/xiaoxi-blink-20261231/` 含 `README.md`、`build-report.json`、`preview-idle-cycles.png`、`preview-eye-closeup.png`、`preview_idle_{sport,training,review,rest}.gif`。未改后端/数据库/权限/评分/AI 抽屉布局，未新增依赖，未提交/推送。

## 小析模式恢复（按用户最新要求）
恢复原巡逻控制、穿搭步态和转身渲染，运动休闲和睡眠沿用 assets/relax、assets/sleep 及独立动画器。上述模式不显示新增动作徽章。保留独立预设资源。frontend 下 npm run build 成功，npm test -- walkController.test.ts xiaoxiSleep.test.ts xiaoxiSportRelax.test.ts useXiaoXiPet.test.ts --maxWorkers=1 通过 72 项，未做浏览器实测。

## 2026-12-31 19:26～19:56 旧版 DOM 衣柜精灵（紫被睡觉帧）下架：FAB 降级层与抽屉头像迁移到四态立绘（未提交）

- **原因**：用户截图里右下角仍出现旧版紫色被子睡觉帧（`frontend/src/assets/mascot/xiaoxi/wardrobe/rest/f15.png|.webp`）。该图来自旧 DOM 精灵组件 `XiaoXiPet.vue`（4 套穿搭 × 16 动作 = 64 帧旧衣柜图），仍挂两处：① AI 抽屉左上角品牌头像 `.xiaoxi-brand__mascot`（始终渲染旧衣柜美术，休息装为旧紫装 f00、睡觉为 f15）；② 收起态 FAB `.xiaoxi-fab__mascot` 在 `livingReady=false`（Canvas 首帧未就绪/不支持/单测环境）时的降级层；另外 `useXiaoXiPet` 初始化与换装还会 `new Image()` 预加载当前穿搭 16 张旧衣柜帧（含 rest 旧紫帧）。
- **迁移**：`XiaoXiPetOverlay.vue` 移除 `XiaoXiPet` 引用，FAB 降级层改用 `XiaoXiMascot variant="pet"`（`state=resolvePetMascotState(pet.state, mascotState)`、`pet-state`、`skin/outfit/accessories/dragging/direction/walking` → 新设计青绿头带全身四态/走步立绘 `/static/assistant/pet/xiaoxi-pet-*.png`，默认档回退 `/static/assistant/xiaoxi-*.png`）；`XiaoXiAssistant.vue` 抽屉品牌头像改用 `XiaoXiMascot`（与问候头像/对话头像/戳一戳头像同源，`state=displayMascotState`）。
- **下架清理**：删除 `frontend/src/components/XiaoXiPet.vue`、`frontend/src/components/__tests__/XiaoXiPet.test.ts`（git 可回溯）；删除 `frontend/src/assets/mascot/xiaoxi/wardrobe/`（128 文件，含 `rest/f15.png|.webp`）与 `frontend/src/assets/mascot/xiaoxi/frames-64/`（64 文件），共 192 个旧帧图约 11.5MB；`useXiaoXiPet.ts` 移除 `preloadXiaoXiWardrobeOutfit` / `wardrobePreload` / `bindWardrobePreload`（挂载与换装不再请求旧 `wardrobe/**`）；`xiaoxiFrames64.ts` 仅保留语义帧元数据（标签/时长/桥接），旧位图下架后 `src` 为空、`preloadXiaoXi64Frames()` 安全返回 `[]`。`xiaoxiWardrobe.ts` 的 4 套新图集（`/pet/outfits/*`）、巡逻与帧元数据保留，旧衣柜帧解析仅剩兼容元数据字符串，不再被任何界面或预加载使用；隐藏挂载的旧 v5 Canvas 引擎（`PetCanvasRenderer`，opacity:0）所用 `public/pet/*` 未动。
- **测试**：`XiaoXiAssistant.test.ts` 8 处旧 `.xiaoxi-pet` / `data-frame` / `data-wave-*` / `wardrobe/` 断言改为四态立绘断言（FAB 降级 `.xiaoxi-mascot--pet`、品牌头像 `.xiaoxi-mascot[data-state]`、`data-outfit` 使用立绘套装 id `training/review/rest`、抽屉头像与问候/对话头像同源、旧 `.xiaoxi-pet` 不存在、无 `wardrobe/` 与 `/pet/wave/` 图像、挂载不再预加载旧 64 帧）；`xiaoxiFrames64.test.ts` 3 处改为“旧位图已下架，src 为空 / preload 返回 []”；同步并行会话新增的 `sport_relax` 预设到预设列表断言。
- **验证**：`npm run typecheck` exit 0；`npm run build -- --emptyOutDir false` exit 0（dist 无旧衣柜/旧 64 帧产物）；定向 Vitest 8 文件 / 157 项通过（`XiaoXiAssistant` 71、`useXiaoXiPet` 19、`petBehavior` 26、`XiaoXiMascot` 14、`xiaoxiWardrobe` 10、`assistantWardrobe` 7、`xiaoxiFrames64` 6、`useXiaoXiWardrobe` 4）；`router.test.ts` 9/9 单跑通过（全量并行高负载时曾 30s 超时）；Edge headless 1280×720 探针（mock API，`/student/history`）：初始 / 进入休息模式 / 打开抽屉三态 `.xiaoxi-pet`、`.xiaoxi-pet__frame` 计数均为 0，全程无 `wardrobe/`、`frames-64/` 请求，抽屉品牌头像为 `/static/assistant/xiaoxi-remind.png`（`data-outfit="rest"`），休息模式 canvas 仍为新 8 帧绿被睡觉图，`consoleErrors=0`。未改后端/数据库/权限/评分/AI 抽屉布局；未新增依赖；未提交/推送。

## 运动休闲循环中断修复
Edge 虚构会话实测手动模式与预设都在约 10 秒自动归边。XiaoXiAssistant.vue 对手动运动休闲及 sport_relax 预设暂停归边，退出后恢复。复测 15 秒可见画布分别完成 4、12 轮并继续播放。npm test -- XiaoXiAssistant.test.ts xiaoxiSportRelax.test.ts --maxWorkers=1 通过 81 项，npm run build 通过。

## 小析问答情绪控制
- 复用 /ext/assistant/chat、服务端加密渠道及最近 8 轮脱敏上下文。模型 JSON 三字段 reply、emotion、intensity，接口保留来源等原有元数据。ChatExpression 校验五种情绪和整数 1～3，异常与安全提示使用 neutral/1。回复旁按强度显示表情、轻动作、四帧行动流，惊讶复用招呼素材与上跳标记。未改桌宠模式。
- 虚构打卡问题直连默认智谱 glm-5.3-flash 收到 happy/2，DeepSeek 返回 HTTP 402。Edge 用模拟问答核对五种情绪头像和动作。未运行含数据库重置的集成测试，未以真实学生账号端到端联调。
- backend 下 mvn -o -Dtest=ChatExpressionTest test 通过 2 项，frontend 下 npm test -- XiaoXiAssistant.test.ts assistantApi.test.ts --maxWorkers=1 通过 80 项，npm run build 通过。

## 2026-12-31 20:00～20:10 小析四态头像统一为新版 Q 版头肩圆形徽章（未提交）

- **问题**：`frontend/public/static/assistant/xiaoxi-{idle,happy,remind,rest}.png` 仍是旧版插画（`q6-20261230`），而桌宠已用新版 Q 版素材；抽屉品牌头像、问候气泡、戳一戳气泡、对话头像、思考中头像 5 处（`XiaoXiMascot` 的 avatar 形态）仍显示旧图。
- **素材**：新增 `frontend/scripts/preprocess_xiaoxi_avatars.py`，从新版 Q 版运行期素材裁头肩并套 464/512 圆形徽章蒙版，覆盖四张 512×512 RGBA 透明底 PNG：idle ← `neutral_wave_4f.png` 第 1 格、happy ← `happy_4f.png` 第 3 格、remind ← `angry_pout_4f.png` 第 2 格、rest ← `assets/relax/relax_2.png`；旧图备份于 `docs/evidence/xiaoxi-avatar-unify-20261231/before/`。
- **代码**：`frontend/src/utils/assistant.ts` 的 `ASSISTANT_MASCOT_ASSET_VERSION` `q6-20261230 → q7-20261231` 清缓存；同步 `XiaoXiMascot.vue`、`assistantWardrobe.ts` 注释；新增 `frontend/src/utils/__tests__/assistantAvatarAssets.test.ts`。未改布局/接口/逻辑。
- **验证**：定向 Vitest（头像/助手相关 4 文件 94 项，其后并入行动流等 6 文件 120 项）通过；Edge headless `tests/e2e/xiaoxi_avatar_unify_verify.mjs` **11/11**（q7 资源、naturalWidth=512、戳一戳 happy/remind/rest 切图、无 q6 请求、0 错）；`typecheck`/`build` exit 0。证据 `docs/evidence/xiaoxi-avatar-unify-20261231/`（README、preview-avatar-unify.png、前后截图、report.json、build-report.json）。
- **边界**：全量 `npm test` 两次在本机高负载下超时未跑完，以定向套件 + 实机校验为准；未提交/推送。

## 2026-12-31 23:03～23:08 行动流 neutral_wave 替换为透明底修复版精灵图（未提交）

- **素材替换**：将 `C:\Users\ASUS\Desktop\1\小析二次元三视图与走路模板\小析_全身动作序列_4帧_1344x756_透明底_修复版.png` 原样复制覆盖 `frontend/public/characters/xiaoxi/actions/neutral_wave_4f.png`（1344×756 RGBA，横向 4 格 336×756；SHA256 `1419ee1518cd → 503b38fefd69`，1,003,343 → 1,004,753 B；旧文件存 `docs/evidence/xiaoxi-neutral-wave-repair-20261231/neutral_wave_4f.before.png`）。修复版主要清理第 2/3 格约 10 万像素透明边缘/线稿，第 1/4 格仅 356/375 像素边缘 alpha 修复。
- **配置核对**：`frontend/src/config/xiaoxiActionFlow.ts` 的 `XIAO_XI_ACTION_LIBRARY.neutral_wave` 已与要求完全一致（`layout:'horizontal'`、`frameWidth:336`、`frameHeight:756`、`frameCount:4`、`fps:5`、`loop:false`、`anchor:{x:0.5,y:1.0}`、`nextState:'idle'`、`sprite:'./characters/xiaoxi/actions/neutral_wave_4f.png'`），无需改动数值；`xiaoxiActionFlow.test.ts` 8 项断言通过。
- **联动**：`frontend/scripts/preprocess_xiaoxi_avatars.py` 的 idle 源即本图，已按修复版重跑更新 `xiaoxi-idle.png`（哈希 `9eec24b93cfb`）；`xiaoxi_avatar_unify_verify.mjs` 复跑 11/11。
- **验证**：定向 Vitest 6 文件 / 120 项通过（`xiaoxiActionFlow` 8、`xiaoxiActionFlowMachine` 10、`XiaoXiAssistant` 79、`XiaoXiMascot` 14、`assistantWardrobe` 7、`assistantAvatarAssets` 2）；`tests/e2e/xiaoxi_action_flow_verify.mjs` `allOk=true`、4 条行动流切片 `sx=0/336/672/1008`、`requests404=[]`、`consoleErrors=[]`；`npm run typecheck` exit 0、`npm run build` exit 0（28.23s），`dist/characters/xiaoxi/actions/neutral_wave_4f.png` 哈希一致。证据 `docs/evidence/xiaoxi-neutral-wave-repair-20261231/`（README、替换前后对照图、before 备份）。
- **边界**：未改后端/数据库/权限/评分/AI 抽屉布局；未新增依赖；未提交/推送。

## 2026-12-31 23:02～23:18 小析运动休闲 8 帧（补水→拉伸）独立模式验收（未提交）

- **源图与资源**：`C:/Users/ASUS/Desktop/1/xiaoxi_sport_relax_8frames.jpg`（1344×756，4×2，SHA-256 `62e9ef06de5a…`）经 `frontend/scripts/preprocess_xiaoxi_relax.py` 去白底并归一化，产出 `frontend/public/assets/relax/{xiaoxi_relax_sheet.png,relax_0..7.png,manifest.json}`（sheet SHA-256 `f22c410c5df4…`）。上排 0–3 补水、下排 4–7 拉伸，完整循环 `0→1→…→7→0`，每帧 420ms。源图副本、GIF/联系表预览与实机报告存 `docs/evidence/xiaoxi-sport-relax-20261231/`。
- **独立模式**：`frontend/src/config/xiaoxiSportRelax.ts` 提供 8 帧雪碧图/时序、严格 336×378 取格、整数像素固定绘制矩形与纯时间驱动 `XiaoXiSportRelaxAnimator`；`XiaoXiRigCanvas.vue` 在手动「运动休闲」模式下于睡觉动画之后、通用动作/穿搭之前绘制，拎起/拖拽/行走/转身/睡眠/休息时让位；通用动作预设 `/pet/actions/sport_relax.png` 保留不变。动作资源与渲染分支已在 `3968fc2` 基线中，本轮补齐源图归档、预览、实机验收与文档。
- **验证**：定向 Vitest 5 文件 48 项通过（`xiaoxiSportRelax` 8、`xiaoxiSleep` 11、`xiaoxiFrames64` 6、`actions` 4、`useXiaoXiPet` 19）；`vue-tsc --noEmit` exit 0；`vite build` exit 0，`dist/assets/relax/xiaoxi_relax_sheet.png` 与 public 哈希一致；`tests/e2e/xiaoxi_sport_relax_verify.mjs`（Edge headless 1280×720 + Vite dev + mock `/api`）`ALL_OK=true`、`badResponses=[]`、`consoleErrors=[]`。9 秒内帧序 `0..7,0..7,0`，实测单帧停留 417–434ms（均值 417ms），绘制源为 `Bitmap:1344x756` 且未绘制通用 `sport_relax.png`，绘制矩形恒为 `1177,586,111,125`；退出后不再出现 1344×756 帧并恢复 1600×800 当前穿搭。
- **回归**：同步更新 `xiaoxi_outfit_no_bleed_verify.mjs` / `xiaoxi_outfit_all_verify.mjs` 允许 leisure 独立 8 帧雪碧图；`no_bleed` 复跑 `ALL_OK=true`（7 阶段、0 旧 rig、0 错误）；`all_verify` 复跑 64/72，余下 8 项均为并行通用动作 `/pet/actions/wave.png` 接管 idle / 换装快照，与本轮运动休闲 8 帧无关（4 个 leisure 快照均已通过）。
- **证据**：`docs/evidence/xiaoxi-sport-relax-20261231/`（README、report.json、2 张实机截图、`preview/relax-loop.gif`、`preview/relax-contact-sheet.png`、`source/`）。未改后端/数据库/权限/评分；未实测 Firefox/Safari；未执行 commit/push。

## 2026-12-31 23:15～23:30 小析动作帧预设“只动一下/十几秒停住”修复（未提交）

- **根因**：① `actions.ts` 的 `actionFrame` 把 `wave` / `cheer` 一律当一次性动作，`useXiaoXiPet` 的 `finishOneShot` 播完把 `framePreset` 强制改回 `auto`，导致菜单里的“招手/元气应援”只演约 1 秒就回落；② `useXiaoXiPet` 初始化与 `setFramePreset` 把 `wave/cheer/walking` 写成 `auto`，菜单不再保持勾选；③ `XiaoXiAssistant.vue` 的自动归边只豁免 `leisure/sport_relax`，其他固定预设（calm/wave/focus/cheer/rest）在巡逻关闭时空闲 10 秒会被 `collapseToEdge()` 收进侧边箭头，画布清空后动画停止。
- **修复**：`actions.ts` 给 `actionFrame` 增加 `{ loop }`：显式固定帧预设永久 8 帧循环，自动模式悬停/情绪 `wave/cheer` 仍只播一次回落当前穿搭帧；`useXiaoXiPet` 保留所有显式预设的选中与 localStorage（新增 `walking` 与巡逻绑定、点击退出/关闭散步自动回 `auto`，`walking` 不再被 `interactionPaused` 暂停，选定后清 `hoverPatrolHold` 立即起步）；`XiaoXiAssistant` 将归边豁免扩大为任意手动活动模式或任意固定帧预设；`XiaoXiRigCanvas` 按 `presetLoop` 取帧；同步更新 `xiaoxiFrames64` 描述与 `actions.test.ts` / `XiaoXiAssistant.test.ts`。
- **验证**：`npm run typecheck` exit 0；`npm test -- actions.test.ts xiaoxiFrames64.test.ts --maxWorkers=1` 10 项通过；`XiaoXiAssistant.test.ts` 通过（含 calm/wave/focus/cheer/rest 5 个固定预设 25 秒不归边、切回 auto 后 10 秒重新归边）；Edge headless 1280×720 实测巡逻关闭下 calm/wave/focus/cheer/rest 循环超过 10.7 秒不归边、预设保持（sport_relax 在当前工作区并行改动中为 8 帧 × 700ms 一次性播放 5.6s 后自动退出，本修复确保其播放期间不被 10 秒归边提前打断）；wave/cheer 3 秒内 8 帧回绕；walking 选择后立即起步并持续往返超过 12 秒，菜单勾选“散步循环”，点击小人退出并清预设；巡逻开启下 wave/cheer 仍循环；console/pageerror=0。补充无头验收 `tests/e2e/xiaoxi_preset_walk_verify.mjs`（Edge headless 1280×720 + Vite dev + mock `/api`）`allOk=true`：`wave` 预设 3.43s 内捕获 31 帧、3 次完整 `0→7→0` 回绕、预设保持未收边；`cheer` 预设 11.6s 内 13 轮以上持续循环、末帧落在 11.6s（超过 10s 归边阈值）仍不归边；`walking` 预设脚底中心 X 425→1220 再折返（位移 904px），方向 `right↔left`，捕获右边界 `bump_r_brake→bump_r_pivot→turn_front→turn_l` 与左边界 `bump_l_brake→bump_l_pivot→turn_r`，全程仅绘 `Bitmap:1600x800` 当前穿搭、无 `/pet/actions/*` 旧动作图，`data-pet-patrol=on` 且未收边；0 失败请求/0 console error；证据 `docs/evidence/xiaoxi-preset-walk-20261231/`（README、report.json、3 张实机截图）；`tests/e2e/xiaoxi_auto_cheer_verify.mjs` 触发 `check-in-done`：`/pet/actions/cheer.png` 仅 `0→7` 一轮（53 次绘制、跨度 868ms），随后回穿搭 Bitmap、overlay action 回 `idle`，4.2s 采样内无二次绘制、无其他动作图串入，`allOk=true`，证据 `docs/evidence/xiaoxi-auto-cheer-20261231/`（README、report.json、1 张实机截图）。收尾复核：`npm test` 99 文件 / 870 项全通过、`npm run build` exit 0（13.39s）。未改后端/数据库/权限/AI 抽屉布局，未新增依赖，未提交/推送。

## 2026-12-31 23:20～23:35 运动休闲改为 8 帧 × 700ms 一轮自动结束（未提交）

- **反馈与调整**：用户反馈「运动休闲一直循环而且频率太快有点鬼畜」。按确认方案：每帧 420ms→700ms、只播一轮 8 帧（5.6s），播完自动退出运动休闲模式并回到待机/散步；手动菜单「运动休闲」与「帧预设 → 运动休闲(sport_relax)」两条入口统一走新 8 帧雪碧图。此前 23:02 验收的“420ms 无限循环/再次点击退出”行为已被替换。
- **代码**：
  - `frontend/src/config/xiaoxiSportRelax.ts`：`XIAO_XI_SPORT_RELAX_FRAME_MS=700`、新增 `XIAO_XI_SPORT_RELAX_TOTAL_MS=5600`；`XiaoXiSportRelaxAnimator` 改为一次性状态机（一轮结束 `finished=true`、`frameIndex=null`、不再回绕；播放中/已结束 `activate` 幂等；`reset` 后才允许重播）；`resolveXiaoXiSportRelaxRequested` 同时识别 `activityMode='leisure'` 与 `framePreset='sport_relax'`，睡眠/休息优先。
  - `frontend/src/components/XiaoXiRigCanvas.vue`：`sport_relax` 预设也走 8 帧分支；一轮结束只发起一次静默退出（`setActivityMode(null,{silent:true})` / `setFramePreset('auto',{silent:true})`），随即落到当前穿搭/待机/巡逻；拖拽/拎起/行走/转身/睡眠让位并重置；模式关闭立即停止绘制。
  - `frontend/src/composables/useXiaoXiPet.ts`：`setFramePreset` 增加可选 `{ silent }`，自动结束预设时不弹“帧预设已切换”气泡；其余选择、持久化、互斥清理行为不变。
  - `frontend/public/assets/relax/manifest.json` + `frontend/scripts/preprocess_xiaoxi_relax.py`：`version 1.1.0`、`timingMs.playMode=once`、`loopFrameMs=700`、`loopTotalMs=5600`；雪碧图与单帧 PNG 未改。
  - 测试/E2E/证据：更新 `xiaoxiSportRelax.test.ts`（700ms、一轮结束、finished、预设识别）；`tests/e2e/xiaoxi_sport_relax_verify.mjs` 改为“一轮 8 帧 + 自动退出 + 预设路径”，共 24 项 checks；重生成 700ms 预览 GIF；更新 `docs/evidence/xiaoxi-sport-relax-20261231/README.md`、report.json 与 3 张实机截图。
- **验证**：`vue-tsc --noEmit` exit 0；全量 Vitest **99 文件 / 870 项通过**（并行高负载下首轮 2 文件 5 项失败，含 `xiaoxiActionFlowMachine` 时序断言；静置重跑全绿）；`vite build` exit 0（15.74s）。E2E（Edge headless 1280×720 + Vite dev + mock `/api`）`ALL_OK=true`：手动模式帧序仅 `0..7` 一轮、完整帧间隔 701–702ms（均值 702ms）、5.6s 后 `data-activity-mode=none`、无第二轮、退出后恢复 1600×800 当前穿搭；`sport_relax` 预设同样只播 `0..7` 一轮（完整帧间隔 701–702ms、均值 701ms），播完预设自动回 `auto`、`activity=none`、无通用动作图绘制；绘制源 `Bitmap:1344x756`、矩形恒为 `1177,586,111,125`、`badResponses=[]`、`consoleErrors=[]`。
- **边界**：仅 Edge headless 1280×720；自动微动作的通用 `/pet/actions/sport_relax.png` 流程未改；未测 Firefox/Safari/真机；未改后端/数据库/权限/评分；未提交。

## 2026-12-31 23:10～23:33 小析招手类动作一直循环播放修复（自动微动作一次性 / 行动流播完即停）

- **现象**：小析招手类动作一直循环播放，不会打个招呼就停止。
- **根因**：① `frontend/src/pet/actions.ts` 的 `actionFrame()` 对 `wave` / `cheer` 也按 8 帧取模（`% 8`）无限循环，自动跟随下悬停/点击触发的 `wave` / `cheer` 永不返回 `null`，无法结束；② `frontend/src/components/XiaoXiRigCanvas.vue` 通用动作分支未区分自动微动作与显式固定帧预设，且 `finishOneShot` 完成后未回落当前穿搭待机帧；③ 表情「招呼」行动流 `neutral_wave` 本身配置为 `loop:false`/800ms，保持播完自动回 `idle`。
- **修复**：`actionFrame(action, ms, { loop })` 新增循环开关：自动模式下 `wave` / `cheer` 按 8 帧只播一次并返回 `null`，末帧后 `finishOneShot` 锁存完成态并回落当前穿搭待机；显式固定帧预设（右键菜单「招手」「元气应援」）继续循环且不被重置为 `auto`；`XiaoXiRigCanvas.vue` 按 `presetLoop` 取帧，自动模式 `{ loop: false }`；待机不再走旧版 `/pet/actions/idle.png` 通用循环。新增 2 项 `useXiaoXiPet` 回归单测锁定“自动悬停招手只播一次、持续悬停不重播、离开再进入可重播”和“显式帧预设招手保持固定循环”。
- **验证**：定向 Vitest 4 文件 43 项通过（`useXiaoXiPet` 21、`actions` 4、`xiaoxiActionFlow` 8、`xiaoxiActionFlowMachine` 10）；`npx vue-tsc --noEmit` exit 0；`npm run build` exit 0（27.05s）。`tests/e2e/xiaoxi_action_stop_verify.mjs`（Edge headless 1280×720 + Vite dev + mock `/api`）`allOk=true`：初始仅绘制穿搭 Bitmap；悬停自动招手四帧 `sx=0/336/672/1008` 仅一轮（约 949ms）后回穿搭待机且持续悬停无重播；表情「招呼」`neutral_wave_4f.png` 四帧一轮（绘制跨度约 768ms，state 约 785ms 回 `idle`）后回穿搭待机；0 pageerror / 0 失败请求。证据 `docs/evidence/xiaoxi-action-stop-20261231/`（README、report.json、after-action-stop.png）。
- **边界**：右键菜单「帧预设 → 招手」按菜单定义（8 帧正面招手循环）保持循环，误选时切回「跟随状态」即可；未改后端/数据库/权限/评分/AI 抽屉布局，未新增依赖，未提交/推送。

## 2026-12-31 23:36～23:52 运动休闲动作自然度与过渡动画（未提交）

- **反馈**：用户反馈「运动休闲动作自然点，加一下过渡动画」。
- **节奏**：保持一轮 8 帧、总时长 5600ms（均值 700ms/帧），改为逐帧时长 `[550, 550, 1050, 550, 750, 850, 800, 500]`——举瓶补水与左右拉伸停留更久，起手/换势/收势更快；`manifest` 升 `1.2.0`，新增 `frameDurationsMs / transitionMs / exitMs / breathPeriodMs / breathAmplitude`，`preprocess_xiaoxi_relax.py` 同步。
- **过渡**：`XiaoXiSportRelaxAnimator` 增加 `frameDurationMs / frameElapsedMs / cycleElapsedMs / previousFrameIndex / transitionProgress / exitProgress`；`XiaoXiRigCanvas` 按 200ms 缓动交叉淡化相邻帧（上一帧 alpha 1→0、当前帧 0→1），进入首帧从当前穿搭待机帧淡入，末帧最后 180ms 淡出回穿搭待机帧（用与正常待机同一帧解析，避免退出换帧跳姿）；叠加 3200ms 周期的极轻呼吸（约 0.8px 纵移 + <1% 缩放，脚底锚点），`reducedMotion` 时关闭混合/呼吸；阴影只画一次。
- **验证**：定向 `xiaoxiSportRelax` 9 + `useXiaoXiPet` 21（2 文件 30 项）通过；全量 Vitest **99 文件 / 871 项通过**；`vue-tsc --noEmit` exit 0；`vite build` exit 0（14.30s）。`tests/e2e/xiaoxi_sport_relax_verify.mjs` 更新为逐帧时长 + 过渡/呼吸断言，**27 项 checks 全 true**、`ALL_OK=true`、0 错误：手动序列仅 `0..7`、完整帧间隔 `551,1052,551,751,852,802`ms（期望 `550,1050,550,750,850,800`ms）、交叉淡化层 133 次、呼吸缩放采样 155 个、5.6s 自动退出并恢复穿搭；`sport_relax` 预设同样仅 `0..7`（130 次交叉淡化）、预设自动清空。`xiaoxi_outfit_no_bleed_verify.mjs` 复跑 `ALL_OK=true`。
- **证据/边界**：更新 `docs/evidence/xiaoxi-sport-relax-20261231/README.md`、`report.json`、3 张截图、按逐帧时长重生的 GIF 与联系表；仅 8 张关键帧，过渡用交叉淡化 + 轻呼吸 + 缓动，不生成中间帧；未测 Firefox/Safari/真机；未改后端/数据库/权限/评分；未提交。

## 2026-12-31 23:49～23:58 小析招手状态模型/服装与所选穿搭一致（未提交）

- **问题**：可见画布 `XiaoXiRigCanvas.vue` 在「招手」预设与自动悬停招手时仍使用通用 `/pet/actions/wave.png`（1344×756、336×378/格，旧比例/旧模型），并按睡觉雪碧图比例缩放；换装后招手角色与当前所选穿搭的模型/服装/身高不一致，且仍请求通用招手图。
- **修复**：`XiaoXiRigCanvas.vue` 新增 `preloadWaveStrips()`：挂载即预取 4 套穿搭的 8 帧招手条图 `/pet/wave/<pack>/wave-strip.webp`（1600×200，200×200/格，与穿搭同源同模型、同基线 y=189；png 回退），按 pack 缓存；新增 `drawOutfitWaveFrame()`，与 `drawOutfitSprite()` 共用同一 `visualSize`、底部中心锚点、基线比例与贴地阴影绘制；招手分支改用当前穿搭条图（`sport→sport / casual→training / study→review / rest→rest`），通用 `/pet/actions/wave.png` 不再加载/绘制，条图缺失时回退当前穿搭待机帧（不再回退旧通用招手图）；自动悬停与右键「招手」预设共用该路径。`actions.ts` 的 120ms/帧、自动一次性与预设循环规则不变；`neutral_wave` 行动流（4 帧 336×756）不变。
- **验证**：新增 `tests/e2e/xiaoxi_wave_outfit_size_verify.mjs`（Edge headless 1280×720 + Vite dev + mock `/api`）`allOk=true`：4 套均只绘制对应穿搭的 `wave-strip.webp`，帧序完整 `sx=0/200/…/1400`，`/pet/actions/wave.png` 绘制 0 次/请求 0 次；待机与招手使用同一 200×200 源格、128×128 目标尺寸、底部中心锚点与脚底基线 y=708（待机呼吸造成亚像素高度差 ≤0.7px），像素包围盒高度比 0.929 / 0.893 / 0.938 / 0.946（抬臂姿势差异，模型缩放一致）；0 错误。`xiaoxi_action_stop_verify.mjs` 复跑 `allOk=true`：自动悬停招手源为 `/pet/wave/sport/wave-strip.webp`，8 帧 `0→7` 一圈约 949ms 回穿搭待机，持续悬停不重播。
- **回归**：定向 6 文件 / 146 项通过；全量 Vitest **99 文件 / 871 项通过**；`npm run build`（vue-tsc + vite build）exit 0（18.00s）。证据 `docs/evidence/xiaoxi-wave-outfit-size-20261231/`（README、report.json、4 套招手态截图）；同步更新 `docs/evidence/xiaoxi-action-stop-20261231/README.md`。未改后端/数据库/权限/评分/AI 抽屉布局；未测 Firefox/Safari/真机；未提交/推送。

## 2026-12-31 23:45～23:58 小析「元气应援」改为一次播放并放慢（未提交）

- **用户要求**：元气应援播放一次后恢复到默认状态，当前速度过快。
- **节奏**：`frontend/src/pet/actions.ts` 新增 `XIAO_XI_CHEER_FRAME_MS = 180`（原 110ms）与 `XIAO_XI_WAVE_FRAME_MS = 120`；8 帧一轮约 1.44s，循环/一次性分支共用该常量；打卡完成自动应援同样改为 180ms/帧。
- **一次播放**：`XiaoXiRigCanvas.vue` 的 `presetLoop` 排除 `cheer`，元气应援按 `{loop:false}` 播一轮；`useXiaoXiPet.ts` 的 `finishOneShot` 允许 cheer 预设完成后写回 `auto` 并清空 localStorage，同时增加 1440ms 兜底定时器（Canvas 未运行/不可见时也回到默认）。其他显式预设及运动休闲保持各自现有行为。
- **文案/验收**：`xiaoxiFrames64.ts` 的 cheer 描述改为“花球、点赞、挥手播放一次”；`tests/e2e/xiaoxi_preset_walk_verify.mjs` 的 cheer 段改为 8 帧仅一轮、时长约 1.27s、`preset=null`、3.6s 后回当前穿搭 bitmap，wave 段同步到当前穿搭 `wave-strip`；`xiaoxi_auto_cheer_verify.mjs` 的 span 断言改为 1100–1700ms。
- **验证**：`vue-tsc --noEmit` exit 0；定向 Vitest 4 文件 115 项通过（actions 4、xiaoxiFrames64 6、useXiaoXiPet 22、XiaoXiAssistant 83）；`vite build` exit 0（32.79s）；`xiaoxi_preset_walk_verify.mjs` 5 项检查全 true（wave 循环 / cheer 一次回 auto / walking），`xiaoxi_auto_cheer_verify.mjs` allOk=true（8 帧 span 1436ms、bitmapAfter=167、idleReached=true）；0 console error / 0 bad response。
- **证据**：`docs/evidence/xiaoxi-preset-walk-20261231/`（report.json、README、截图）；`docs/evidence/xiaoxi-cheer-demo-20261231/`（`cheer-once.gif`、`cheer-contact-sheet.png`、README）。未改后端/数据库/权限/评分；仅 Edge headless；未提交/推送。

## 2027-01-01 00:20～00:32 小析「元气应援」花球版 8 帧接入行动流库 cheer（未提交）

- **素材**：`C:/Users/ASUS/Desktop/1/小析二次元三视图与走路模板/小析_元气应援_花球点赞挥手_8帧_1536x448_透明底.png` 原样复制为 `frontend/public/characters/xiaoxi/actions/cheer_8f.png`（761,885 B，SHA-256 `4bbf0700c79a…`，1536×448 RGBA、8 格 192×448；源/目标/`dist` 哈希一致），替换旧无花球版（运动装 cheer 此前映射到 `happy` 4 帧/旧通用图）。
- **行动流注册**：`frontend/src/config/xiaoxiActionFlow.ts` 新增 `cheer`：`label:'元气应援'`、`sprite:'./characters/xiaoxi/actions/cheer_8f.png'`、`layout:'horizontal'`、`frameWidth:192`、`frameHeight:448`、`frameCount:8`、`fps:8`、`loop:true`、`anchor:{x:0.5,y:1.0}`、`nextState:'idle'`、tags `['emotion','cheer','pompom','joy','应援','花球','点赞','挥手']`；行动流库由 5 条增至 6 条。`loadXiaoXiActionImages` 自动预加载并校验 `1536×448`；`resolveXiaoXiActionDurationMs(cheer)=null`、`resolveXiaoXiActionFrameIndex` 按 8 帧循环回绕。
- **穿搭路由与防收边**：`frontend/src/pet/xiaoxiOutfitActionFx.ts` 运动装 `cheer` → `actionSprite 'cheer'`（8 帧，替换 `happy` 4 帧）；休息装保持休息装整段图、训练/复习装走当前穿搭程序化姿态（服装一致优先）。`XiaoXiAssistant.vue` 的 `persistentLoopVisible` 增加 `pet.actionState.value !== 'idle'`，避免 `loop:true` 的应援在 10 秒空闲归边时被中断（此前实测 1.75s 仅推进 184ms 即被收边）。
- **验证**：定向 Vitest 4 文件 123 项通过；全量 **100 文件 / 881 项通过**；`npm run build`（含 `vue-tsc --noEmit`）exit 0（15.91s），`dist/.../cheer_8f.png` 与源哈希一致。`tests/e2e/xiaoxi_action_flow_verify.mjs`（Edge headless 1280×720 + Vite dev + mock `/api`）`allOk=true`：6 条行动流均通过；`cheer` 1.75s 采样 105 次绘制，完整 `0→192→…→1344→0` 回绕、播放中动作锁拒绝、`stop()` 回 idle 并可复播；10 张资源均 200、`requests404=[]`、`consoleErrors=[]`。`tests/e2e/xiaoxi_auto_cheer_verify.mjs` `allOk=true`：默认运动装打卡应援源为 `cheer_8f.png`，仅 `0→7` 一轮、跨度 1436ms（8×180ms），随后回穿搭 Bitmap、`overlayAction=idle`，无二次绘制。
- **证据**：`docs/evidence/xiaoxi-action-flow-20261231/`（`summary.json`、`verify-live.json`、`live-cheer-playing.png`、README 已更新为 6 条/10 资源）；`docs/evidence/xiaoxi-auto-cheer-20261231/`（report/截图/README 已更新为 `cheer_8f.png`）。同时同步 `wave.outfitSprites`（4 套 wave 变体，工作区并行改动）相关断言与资源检查。未改后端/数据库/权限/评分/AI 抽屉布局；未测 Firefox/Safari/真机；未提交/推送。

## 2027-01-01 00:24～00:38 小析 wave 行动流按 4 套服装绑定 8 帧透明底变体（未提交）

- **素材**：从 `Desktop/1/小析二次元三视图与走路模板/` 复制 4 张 1536×448 RGBA PNG 到 `frontend/public/characters/xiaoxi/actions/`：`wave_sport_8f.png`（`e2511a7e8714…`）、`wave_training_8f.png`（`41077377c923…`）、`wave_review_8f.png`（`07e76a44a10c…`）、`wave_rest_8f.png`（`0ea23e27a44c…`）；源/目标逐字节哈希一致。
- **绑定**：`xiaoxiActionFlow.ts` 的 `wave` 增加 `outfitSprites`（sport/training/review/rest 分别映射 4 张变体，统一 `horizontal / 192×448 / 8 帧 / 8fps / loop:false / anchor {0.5,1.0}`）；新增 `resolveXiaoXiActionSpriteForOutfit`、`listXiaoXiActionSpritePaths`。`xiaoxiOutfitActionFx.ts` 四套穿搭的 wave 统一解析为 actionSprite `wave`（training/review 不再走程序化），其余动作映射不变。`xiaoxiActionRenderer.ts` 预加载基础图与全部变体，新增 `resolveLoadedXiaoXiActionImage`；`XiaoXiRigCanvas.vue` 的行动流与「招手」预设按当前穿搭取图。
- **测试**：`xiaoxiActionFlow.test.ts` 增加 4 张变体存在/尺寸/路径解析断言；`xiaoxiOutfitActionFx.test.ts` 更新 4 套 wave 映射；新增 `xiaoxiActionRendererImages.test.ts`；`xiaoxi_wave_outfit_size_verify.mjs` 改为直接播放 wave 核对 4 套源图/帧序/源格/缩放/一次结束；`xiaoxi_action_stop_verify.mjs` 自动悬停改用 `wave_sport_8f.png`；`xiaoxi_preset_walk_verify.mjs` 的「招手」预设核对 `wave_rest_8f.png`、cheer 一次回 `auto`；`xiaoxi_action_flow_verify.mjs` 核对 10 个行动流资源。
- **验证**：`vue-tsc --noEmit` exit 0；`vite build` exit 0（16.13s），`dist` 中 4 张变体与源哈希一致；定向 Vitest 5 文件 35 项通过；`xiaoxi_wave_outfit_size_verify.mjs` allOk=true（4 套各自源图、帧序 0..1344、源格 192×448、动作锁、0 错误）；`xiaoxi_action_flow_verify.mjs`、`xiaoxi_action_stop_verify.mjs`、`xiaoxi_preset_walk_verify.mjs` 均通过；未改后端/数据库/权限/评分；未测 Firefox/Safari/真机；未提交/推送。
- **证据**：`docs/evidence/xiaoxi-wave-outfit-size-20261231/`（README、report.json、4 张实机截图）、`docs/evidence/xiaoxi-action-stop-20261231/`、`docs/evidence/xiaoxi-preset-walk-20261231/`。

## 2027-01-01 00:42～00:56 小析自动散步期间自主动作（无需人工干预，未提交）

- **用户问题**：“怎么接入 api 了让小析自己散步走路做动作，不需要人为干预”；核对现有 `/api/pet/state`、`/api/pet/interactions` 仅做状态持久化/互动记录，`/api/v1/ext/assistant/chat` 仅在用户主动聊天时返回回复情绪，日常自主行为不由后端或外部模型 API 驱动。自动散步已由前端本地 `useMascotPet` fullPatrol 默认开启，但行为大脑要求 `base.state === 'idle'`，散步期间只走不做动作。
- **实现（纯前端，不改后端 API/DB）**：新增 `frontend/src/pet/xiaoxiAutoActions.ts`（自动动作候选 `neutral_wave/happy/angry_pout/sad/wave`，权重 3/3/1/1/3，最近 2 条不重复，安静期 8–20s，过滤 `loop:true` 的 cheer）；`useXiaoXiPet.ts` 增加 `autoActionHold`（行动流播放时原地暂停散步、播完恢复）与 `autoActionEligible` 守卫（自动模式/巡逻步行中/页面可见/未拖拽/未悬停/菜单与抽屉关闭/无提醒/非休息或运动休闲/无减少动态效果），定时调用现有行动流接口 `playAction()`；新增行动流时长 + 260ms 兜底定时器、DEV 钩子 `__XIAOXI_PET_AUTO__` 与卸载清理。复用现有行动流接口，不新增依赖。
- **测试**：纯规则单测 `xiaoxiAutoActions.test.ts` 3 项；`useXiaoXiPet.test.ts` 新增“自动散步无需人工干预：安静期后自动播放单次行动流，播完恢复散步”1 项，共 23 项通过；`actions.test.ts` 4 项；`XiaoXiAssistant.test.ts` 83 项通过；`vue-tsc --noEmit` exit 0；`npm run build` exit 0（35.34s）。
- **E2E**：新增 `tests/e2e/xiaoxi_pet_auto_behavior_verify.mjs`（Edge headless 1440×900 + mock `/api`，无任何点击/悬停）`allOk=true`：自动巡逻行走（x 273–1324）→ 自动抽到 `happy` 动作 746ms（3 个不同 Canvas 动作帧）→ 动作期间 `patrolState=idle` 且横坐标稳定 ≤2px → 播完回 idle 并恢复行走，0 pageerror。证据 `docs/evidence/xiaoxi-auto-behavior-20270101/`（`README.md`、`report.json`、`auto-action-playing.png`）。
- **说明**：显式右键「帧预设」固定演示项仍按设计保持循环/不参与自动散步，需切回「跟随状态」；仅验证 Edge headless + Vite dev，未提交/推送。

## 2027-01-01 00:30～01:05 运动休闲 40 帧连贯动画（RIFE 补间 + 举臂侧倾 + 去白边，未提交）

- **用户反馈**：「喝口水拉伸一下，动画效果不连贯，有白影，做成连贯的动画」。
- **根因**：① 8 张关键帧跨度过大，700ms 逐格 + 200ms 交叉淡化只会“叠影翻页”；② 关键帧白底残留半透明白边 309–480 px/帧（穿搭精灵仅 0–17），交叉淡化/穿搭垫底形成白影；③ 非休息装被路由为当前穿搭程序化“轻呼吸+水滴”，`idle_1 ↔ lifted_4` 跳变且不是真正喝水/拉伸。
- **合成**：对 8 张关键帧做边缘颜色去污（semiWhite 309–480 → 0–32）；用 Practical-RIFE 4.26 在 `0→1 / 1→2 / 2→3 / 3→4 / 4→7` 间补间（4/4/4/5/6 帧，alpha 单独插值、预乘黑底 RGB、去白边、移除 3→4 半透明落地水瓶）；删除 5/6 两帧，改为对关键帧 4 角色绕脚底 ±8° 侧倾 11 帧（地面水瓶固定）；合成 40 帧 / 5600ms（8×5、2688×1890、336×378 格，运行时 WebP 749,534 B）。
- **代码**：`xiaoxiSportRelax.ts` 改为 40 帧顺序表状态机（逐帧 65–1050ms；移除 previous/transition/exit/breath）；`XiaoXiRigCanvas.vue` 运动休闲分支只做单帧全不透明绘制，移除交叉淡化/穿搭垫底/呼吸，所有穿搭统一使用 40 帧喝水/拉伸素材（仅素材未加载时回退程序化 relax），自动退出/让位逻辑不变；`manifest.json` 升 2.0.0；`preprocess_xiaoxi_relax.py` 改为输出 `manifest_keyframes.json`，不再覆盖运行时 manifest；`xiaoxi_outfit_all_verify.mjs` 的 relax 账本改为识别新 WebP，`xiaoxi_outfit_no_bleed_verify.mjs` 允许 leisure 的 `Bitmap:2688x1890`；同步更新 E2E `xiaoxi_sport_relax_verify.mjs`、证据 README/报告/预览/合成脚本。
- **验证**：`xiaoxiSportRelax.test.ts` 8 项通过；全量 Vitest **102 文件 / 887 项通过**；`vue-tsc --noEmit` exit 0；`vite build` exit 0（19.75s）。`tests/e2e/xiaoxi_sport_relax_verify.mjs` 重写为 40 帧验收：**27 项 checks 全 true**、`ALL_OK=true`、0 错误：手动序列严格 `0..39` 一轮、完整帧间隔与 manifest 逐帧时长一致（均值 119ms）、5.6s 自动退出、`minAlpha=1` / 无交叉淡化 / 无穿搭垫底、退出恢复穿搭；`sport_relax` 预设同样 `0..39` 一轮并自动清回 `auto`；请求仅新 WebP。`xiaoxi_outfit_no_bleed_verify.mjs` `ALL_OK=true`；`xiaoxi_calm_sleep_relax_size_verify.mjs` `allOk=true`。
- **取舍/边界**：喝水/拉伸原始素材只有休息装一套；本版所有穿搭在运动休闲期间临时显示休息装 40 帧动画，播完恢复当前穿搭；若必须全程保持当前穿搭，需另补各穿搭的放松动作素材。仅 Edge headless；RIFE 权重/torch 不入库，合成脚本归档 `docs/evidence/xiaoxi-sport-relax-20261231/tools/`；未改后端/数据库/权限/评分；未提交。
## 2027-01-01 00:40～00:56 小析「招手」雪碧图对齐「安静陪伴」大小与内容（未提交）

- **需求**：检查“招收（招手）陪伴”资源帧雪碧图，使其与“安静陪伴”（calm/idle_1）大小、风格一致，并修改图片内容。
- **问题核对**：`wave_<pack>_8f.png` 为 192×448 单格并按 `visualSize*1.09` 绘制，而 calm 从 200×200 单格 `idle_1` 直接按 `visualSize` 绘制；原 wave 渲染后高度比 idle_1 大 3.7%–10.3%，4 套之间也不一致；另 `wave_sport_8f.png` 与通用 `wave_8f.png` 缺少运动装平板道具（review/rest 分别保留平板/水壶）。
- **图片修改**：仅改 `frontend/public/characters/xiaoxi/actions/` 的 `wave_sport_8f.png`、`wave_training_8f.png`、`wave_review_8f.png`、`wave_rest_8f.png`、`wave_8f.png`。按各穿搭 `idle_1` 内容高度与头中心 X 对 8 帧做预乘 alpha LANCZOS 归一（缩放 0.92928 / 0.92741 / 0.90649 / 0.96967），脚底对齐 y=448；从 sport `idle_1` 提取平板道具按 `448/(200*1.09)` 比例补回 `wave_sport_8f` 8 帧左手后层，并将归一后的 sport 图镜像为通用 `wave_8f.png`；保持 1536×448 / 8 格 192×448 / 帧序 / anchor 不变，未改代码。
- **对齐结果**：visualSize=128 下 idle 112.0–112.6px；改前 wave 116.8–124.3px，改后 112.1–113.4px，Δ≤0.75px；Edge 实机 Canvas（DPR=1）calm 112px vs wave 112–113px，Δ≤1px，4 套均通过。
- **验证**：`npm.cmd run typecheck` exit 0；`npm.cmd run test -- xiaoxi XiaoXi` **19 文件 / 223 项通过**；`npm.cmd run build` exit 0 且 dist 5 张 wave 与 public SHA-256 一致；新增 `tests/e2e/xiaoxi_wave_calm_size_verify.mjs`（Vite dev + mock API + Edge headless 1280×720）`allOk=true`：4 套 calm 均走穿搭 atlas 的 200×200 单格，4 套 wave 均只绘制各自 `wave_<pack>_8f.png`、完整帧序 0..1344、0 失败请求 / 0 console error / 0 pageerror。
- **证据**：`docs/evidence/xiaoxi-wave-calm-unify-20270101/`（README、`normalize_wave_frames.py`、`compare_wave_to_calm.py`、`before/` 原图、`before_after_compare.png`、`after_contact_sheet.png`、`normalize_report.json`、`metrics.json`、`e2e/report.json`、`e2e/e2e_canvas_compare.png`）。未改后端/数据库/评分/权限/AI 抽屉布局；未新增依赖；未提交/推送。

## 2027-01-01 00:46～01:09 小析运动休闲/休息睡觉资源帧与「安静陪伴」大小风格一致性检查（未提交）

- **需求**：检查小析「运动休闲（relax）」「休息/睡觉（sleep）」资源帧雪碧图，确认与「安静陪伴（calm → rest 穿搭 idle_1）」大小、风格一致，并做测试。
- **口径核对**：calm 以 200×200 格 `idle_1` 按 `visualSize=128` 绘制（内容高 176/200 → 112.64px，叠加 ±1.2% 静态呼吸）；sleep/relax 为 336×378 格、baselineY=370，分别按 `XIAO_XI_SLEEP_DRAW_HEIGHT_RATIO=(176/200)×(378/367)`、`XIAO_XI_SPORT_RELAX_DRAW_HEIGHT_RATIO=(176/200)×(378/340)` 绘制（128 下目标矩形 103×116 / 111×125）。固定睡觉雪碧图仅 rest 穿搭使用；运动休闲 40 帧补间图（工作区同期改动，manifest 2.0.0，8×5 格 2688×1890）沿用同一 340 比例、所有穿搭共用。
- **静态核对**：新增 `docs/evidence/xiaoxi-calm-sleep-relax-20270101/compare_calm_sleep_relax.py`，只读资源输出 `metrics.json`（24 项检查全通过）与同一 visualSize=128 参考站位对照图 `compare-calm-sleep-relax.png`。结果：sleep/relax 8 帧单帧 PNG 与雪碧图切格逐像素一致、无贴边裁切、底行全部 y=370；第 0 帧渲染内容高 sleep 112.62px（Δ−0.02）、relax 关键帧与 40 帧补间首格 112.43px（Δ−0.21）；基线偏差 0.45/0.64px，头中心 X 偏 +1.40/+1.06px；96/160/192 显示尺寸下高度差 ≤0.42px；rest `idle_1` 对 sleep_0/relax_0 剪影 IoU 0.8066/0.8570、调色板交集 0.7761/0.7841（rest 对其它穿搭 idle 为 0.916–0.962 / 0.645–0.761）；sleep 熟睡躺姿帧调色板 0.63–0.65 为被褥占比变化。
- **实机验收**：新增 `tests/e2e/xiaoxi_calm_sleep_relax_size_verify.mjs`（Edge headless 1280×720 DPR=1 + Vite dev + mock `/api`，rest 穿搭）`allOk=true` 21 项：calm 走 `Bitmap:1600x800` 200×200 格（128×128，idle_1 或眨眼 idle_3）；relax 首帧 `Bitmap:2688x1890` 格 (0,0) 336×378 → 矩形 `1177,586,111,125`；sleep 首帧 `Bitmap:1344x756` 格 (0,0) → 矩形 `1181,594,103,116`；画布 α>128 包围盒 calm 62×112（呼吸采样 112–114）、relax 60×113、sleep 57×112，顶/底边差 ≤1px，矩形中心差 0.5px；实机 IoU 0.874/0.796、调色板交集 0.736/0.736；relax 5.6s 自动退出、rest 模式生效；0 失败请求 / 0 console error。截图与 `e2e/report.json` 存上述证据目录。
- **测试修正与回归**：`tests/e2e/xiaoxi_sleep_verify.mjs` 原前置 `study` 穿搭与“固定睡觉图仅休息装”路由不符导致 `enterTimeline[0]` 崩溃，已改为 `rest` 穿搭并等待 `/assets/outfits/rest/spritesheet_all.png`，复跑 13 项 checks 全 true、`ALL_OK=true`。定向 Vitest 8 文件 49 项通过（`xiaoxiSleep` 11、`xiaoxiSportRelax` 8、`xiaoxiOutfits` 9、`xiaoxiOutfitActionFx` 10、`xiaoxiActionRendererImages` 2、`XiaoXiPetLiving` 1、`XiaoXiWardrobe` 4、`actions` 4）；`npm run typecheck` exit 0；`npm run build` exit 0（首次因并行构建同时清空 `dist` 报 `ENOTEMPTY`，重跑成功）。
- **观察（不影响一致结论）**：① 运动休闲 40 帧共用休息装素材，非休息装触发时与当前穿搭 calm 服装不同（同期改动已记录的取舍）；② 40 帧补间图 `stretch-lean` 第 23–26、28–31 帧鞋底低于基线 2–5 行（画布 ≤1.7px，距格底仍有 2 行，无裁切）；③ sleep 整数矩形脚底比 calm 高约 0.6px。未改任何源码/资源图片；清理了临时检查目录与探针脚本；未提交/推送。

## 招手和应援单次播放、原散步模式复测
- 预设与行动流招手、应援均只播一次，显式选预设重置悬停留下的动画相位。保留现有穿搭与巡逻控制器。
- 根目录 node tests/e2e/xiaoxi_once_patrol.mjs 无头 Edge 虚构会话通过。两次选择招手、两次悬停、应援与打卡均记录 0..7 单轮。散步重复开启，左右边界 x=268、1172 折返，应援后恢复行走，关闭站定。另观察当前版本运动休闲 40 帧单次及睡眠 012345675675，未改两者逻辑。
- frontend 针对动作、行动流、桌宠、助手、巡逻、休闲、睡眠的 7 文件 172 测试通过，npm run build 通过。

## 2027-01-01 00:50～01:25 小析行动流「画风/尺寸一致性」审查与逐动作身高修复

- **背景**：用户录屏反馈招手状态与初始待机（安静陪伴）观感不一致、"被拉伸大"。逐帧测量与源素材审计结论：
  1) 站立可见身高不一致是渲染层问题——全局单一 `XIAO_XI_ACTION_VISUAL_HEIGHT_RATIO = 1.09` 对内容占比不同的素材套用同一比例，实测 sad 偏大 +7.9%、angry_pout +5.3%、happy 偏小 -5.3%、cheer -4.4%（wave/neutral_wave 恰好一致）；
  2) wave_8f 系列素材头身比偏 Q（裙装相对高度 0.125 vs 基准 0.32），为素材层面差异，代码不可修，需按底图重新生成（用户已另出「底图统一」新版素材，接入 langcore-live2d-studio，见该仓库记录）。
- **修复**：`xiaoxiActionFlow.ts` 新增逐动作 `visualHeightRatio` 字段（配置唯一事实源）与 `XIAO_XI_ACTION_IDLE_CONTENT_RATIO = 0.88` 基准；`computeXiaoXiActionDrawRect` 改用 `action.visualHeightRatio ?? 全局默认`。六条行动流按 PNG alpha 实测站立帧内容高精确设置：neutral_wave 1.096（607/756）、happy 1.165（571/756）、angry_pout 1.044（637/756）、sad 1.016（655/756）、wave 1.095（360/448）、cheer 1.146（344/448）；`validateXiaoXiActionLibrary` 增加 [0.5,2] 区间校验。
- **验证**：新增单测「站立身高一致性」（内容占比 × ratio = 0.88，偏差 ≤0.5%）并同步既有断言；`vue-tsc --noEmit` exit 0；全量 Vitest 102 文件 / 887 项通过；`npm run build` exit 0。无头浏览器实测（`tests/e2e/xiaoxi_style_consistency_verify.mjs`，真实画布 alpha 包围盒，脚底基线一致）：修复前 happy 0.947 / angry_pout 1.053 / sad 1.079 / cheer 0.956，修复后六条行动流全部 1.0088（统一 +1px 量化偏差，≤1%）；`tests/e2e/xiaoxi_action_flow_verify.mjs` 六条 allOk=true（切片/锁/冷却/回 idle 无回归）。证据 `docs/evidence/xiaoxi-action-flow-20261231/style-consistency/`（前后 report.json、对比条图、render_scale_compare.png）。未改后端/素材文件；未提交。

## 2027-01-01 01:33～01:40 小析「底图统一版」4 套招手雪碧图替换到本工作区前端 + 无头浏览器校验

- **需求**：用户要求把统一底图/统一身高（316–319px）的 4 套 8 帧透明底招手雪碧图应用到本工作区前端，替换旧版/变形招手素材，并做无头浏览器校验。
- **替换**（`frontend/public/characters/xiaoxi/actions/`，均与源逐字节一致）：`wave_sport_8f.png`←卫衣版、`wave_training_8f.png`←训练装版、`wave_review_8f.png`←复习装版、`wave_rest_8f.png`←休息装版、`wave_8f.png`（默认回退）←卫衣版。旧版为 calm 归一化产物（站立帧内容高 360/364 且不一致）。
- **配置**：`xiaoxiActionFlow.ts` wave `visualHeightRatio` 1.095→**1.2437**（0.88×448÷317，新站立帧 317/448），保证招手站立身高 = 安静陪伴 idle 112.64px@visualSize 128；`xiaoxiActionFlow.test.ts` 断言同步。
- **静态 QA**（`C:/Users/ASUS/Desktop/1/_xiaoxi_wave_4pack_unified_qa.py`）：4 图 1536×448 RGBA、四角透明、无裁边、y_max=447、高度 316–319 跨套极差 ≤1px、脚部质心（α≥128 加权底 24px）偏移 0.62–0.96 ≤1.0；拼图 `_xiaoxi_wave_4pack_unified_contact_sheet.png`。
- **无头校验**：`tests/e2e/xiaoxi_wave_outfit_size_verify.mjs` 扩展 4 项断言（服务端 PNG f0 内容高 317±2——页内 canvas 回读有 ±1~2 alpha 舍入差实测 318/318/319/318；绘制缩放=0.355343；待机/招手画布 α>128 包围盒 112–113px 高差 ≤3px）并输出到 `docs/evidence/xiaoxi-wave-unified-20270101/`（report.json + 4 截图 + README）。结果 **allOk=true**（7 项汇总全过：按服装取图、帧序 0→7、回 idle、动作锁、四套缩放一致、0 失败请求、0 console error）。
- **回归**：`xiaoxiActionFlow.test.ts` 10 项通过；`npm run typecheck` exit 0；`npm run build` exit 0。
- 观察：页内 `createImageBitmap+getImageData` 回读 alpha 与 PIL 存在 ±1~2 舍入差，断言用 317±2；同轮 langcore-live2d-studio 仓库已同步替换（wave_sport/training/review/rest/default.png + pack.json 按服装映射），见其仓库 QA `_xiaoxi_wave_4pack_unified_qa_result.json`。

## 2027-01-01 01:44 旧版/变形招手素材与中间产物清理（经确认，均送回收站）

- 工作区：`docs/evidence/xiaoxi-wave-calm-unify-20270101/`（6.2MB，含 before/ 5 张旧 360/364 素材、normalize/compare 脚本、旧版 e2e 截图）、`docs/evidence/xiaoxi-wave-outfit-size-20261231/`（旧变形素材时期 e2e 证据，已被 xiaoxi-wave-unified-20270101 取代）、`docs/evidence/xiaoxi-action-flow-20261231/style-consistency/backup-old-wave/`。
- Desktop/1：`_xiaoxi_wave_qa.py/_result.json`、`_xiaoxi_wave_4pack_qa.py/_result.json`、`_xiaoxi_wave_contact_sheet.png`、`_xiaoxi_wave_default_qa.py/_result.json`、`xiaoxi_wave_8frames.jpg`（最老变形 JPG 备份）。
- 保留：`_xiaoxi_wave_4pack_unified_*`（当前新版 QA 证据）、`xiaoxi-neutral-wave-repair-20261231`（neutral_wave 修复证据，非招手素材）。
- 复核：工作区与 Desktop/1 已无任何 360/364 旧素材文件；代码/文档无指向已删路径的活引用；当前前端仅引用 wave_{outfit}_8f.png 与 wave_8f.png（底图统一版 316–319px）。

## 2027-01-01 01:28～01:45 小析「底图统一」卫衣招手素材接入本工作区前端 + 无头浏览器校验

- **素材接入**：`Desktop/1/小析_卫衣招手_底图统一_8帧_1536x448_透明底.png`（1536×448 RGBA 真透明，与初始 sport 穿搭同款服装/画风，头身比对齐穿搭基准）就地替换 `frontend/public/characters/xiaoxi/actions/wave_8f.png` 与 `wave_sport_8f.png`（与源字节一致，sha12 `5103e6d737c0`；旧版已备份至 `docs/evidence/xiaoxi-action-flow-20261231/style-consistency/backup-old-wave/`）。帧级 QA（复用 `_xiaoxi_wave_default_qa.py`）：8 帧全部脚底贴 y=447、高 317–318（波动 1）、无边缘裁切（x_max≤189<191）、脚部质心偏移 ≤0.8px、四角/顶带 alpha=0 → ok=true。并行会话同期将 `wave_{training,review,rest}_8f.png` 也替换为统一画风版本（内容高同 317）并把 wave `visualHeightRatio` 定为 1.2437（0.88×448÷317）、同步单测断言；本轮确认无冲突后撤掉了临时加的逐变体比例字段（全变体内容高已一致，无需 per-outfit 覆盖）。
- **无头浏览器校验**：
  1. `tests/e2e/xiaoxi_style_consistency_verify.mjs` 修复 idle 呼吸相位测量噪声（单次采样 → 覆盖呼吸周期 12 次采样取站立最高帧）；修复后实测六条行动流站立身高比全部 **1.0088**（统一 +1px 量化偏差，≤1%），脚底基线一致，0 console error。
  2. `tests/e2e/xiaoxi_action_flow_verify.mjs` 修复过时的 cheer 期望（并行会话已把 cheer 改为 loop:false 单次播放，脚本仍按旧 loop:true 验证回绕导致整体 allOk=false）：cheer 改走与其余行动流相同的单次校验路径，删除 checkLoopFlow。重跑 `allOk=true`（6 条全过：切片 192×448/336×756 不跨格、8/4 帧全用到、动作锁拒绝、播完回 idle、冷却拒点、冷却后可复播），10 个行动流资源全 200、0 404、0 console error，脚本 exit 0。
  3. 全量 Vitest 曾有 1 项失败：并行会话在 `XiaoXiRigCanvas.vue` 新增 `watch(props.pet.framePreset)` 而 `XiaoXiPetLiving.test.ts` 的 pet mock 缺该字段（挂载即抛错，与本轮素材替换无关）；已补 mock `framePreset: ref('auto')`。修复后全量 **102 文件 / 887 项通过**。
- **验证汇总**：`vue-tsc --noEmit` exit 0；`npm run build` exit 0 且 `dist/characters/xiaoxi/actions/wave_8f.png`、`wave_sport_8f.png` 与源字节一致；目检截图（`live-wave-playing.png`、`style-consistency/strip_zoom_unified.png`）新卫衣招手与「安静陪伴」初始模型画风/身高一致。未改后端；未提交。

## 2027-01-01 01:51～02:00 摸摸头「触碰即触发」修复 + 摸头身高比例校准 + 无头浏览器校验

- **问题 1（触碰即摸头）**：并行会话把 `blinkSignal` 改接为摸头 16 帧雪碧图播放通道（`XiaoXiRigCanvas.vue` watch blinkSignal → headpatActive），但 `pointer.ts` 的 `onHoverStart()`（FAB `@mouseenter`）仍按旧语义调用 `ctx.triggerBlink()` → 悬停/触碰桌宠即播放摸头，抢占行动流。修复：移除 hover 路径的 `triggerBlink()`（`pat()` 内的调用保留，摸头按钮/双击为唯一触发源）；`useXiaoXiPet.test.ts` 用例同步改为「pat 递增、hover 不递增」。
- **问题 2（摸头比例不一致）**：`drawHeadpatFrame` 原用 `scale = visualSize / 448`（无补偿），摸头站立帧可见身高仅 0.71×visualSize，比 idle（0.88×visualSize）小约 19%。修复：`xiaoxiActionFlow.ts` 新增摸头素材配置层（`XIAO_XI_HEADPAT_FRAME_*`、`XIAO_XI_HEADPAT_STANDING_CONTENT_HEIGHT`、`resolveXiaoXiHeadpatVisualHeightRatio`）；素材 alpha>10 实测站立帧内容高 sport/training=316、review/rest=317（16 帧全部脚底贴 y=447、无裁切，与统一画风一致）→ 比例 1.2476/1.2437（与 wave 1.2437 同源）；`drawHeadpatFrame` 按「实际命中的穿搭素材」解析比例，scale = visualSize × ratio ÷ 448，等比不变形。
- **新增单测**（`xiaoxiActionFlow.test.ts` +2）：摸头 4 套雪碧图 IHDR 规格（3072×448 RGBA 16 格）；逐穿搭比例 × 内容高 = 0.88×128（与 idle 基准一致）、未知穿搭回退 sport。
- **无头浏览器校验**（新增 `tests/e2e/xiaoxi_headpat_verify.mjs`，Edge headless，真实画布 alpha 包围盒）：`allOk=true, exit 0`——① hover 24 采样最大身高 115 ≤ idle 114×1.05（不再触发摸头）；② 双击摸头播放（max 138 = 中段抬手帧 ≈ idle×1.21）且站立帧 min 114 = idle（比例修复生效）、播完回 114；③ wave 回归 115/114 = 1.0088；④ 4 套 headpat 资源全 200、0 console error。截图 `docs/evidence/xiaoxi-action-flow-20261231/headpat-verify/`。
- **验证汇总**：全量 Vitest **102 文件 / 890 项通过**；`vue-tsc --noEmit` exit 0；`npm run build` exit 0。未改后端；未提交。

## 2027-01-01 02:00～02:15 「摸摸头按钮」显示成花球（cheer）问题修复 + 无头浏览器校验

- **根因**：互动卡「摸摸头」按钮（`.xiaoxi-companion__action[data-topic="pet"]`）走 `interact('pet')`，其中调用 `pet.react()`（来自 `useXiaoXiPet` 返回对象 `...base` 展开的 `useMascotPet.react()`），它把 `override` 设为 `react`(900ms→`happy`) → `base.state='react'/'happy'` → `rawFrame` computed（useXiaoXiPet 第1193行 `state==='react'||'happy' → 'pom_cheer'`）与 `resolveAction`（第22行 `state==='react'||'happy' → 'cheer'`）双双映射成「举花球」；且未递增 `blinkSignal`，摸摸头 16 帧动画根本没播放。双击桌宠走 `pointer.ts` 的 `pat()`，其中同样残留 `base.react()` + `playCues(wave_happy/heart_hands)`（旧版 SVG 立绘表情通道），会让 `action` 变非 idle → `XiaoXiRigCanvas` 第711行 watch 关闭 `headpatActive`，花球/招手抢占摸摸头。
- **修复**：
  1. `pointer.ts` `pat()` 移除 `base.react()` 与 `playCues([...])`，只保留 `triggerBlink()`（递增 blinkSignal → 16 帧摸摸头雪碧图）+ 摸摸头气泡——纯 headpat 通道，state/action 不再被 react/happy 污染。
  2. `XiaoXiAssistant.vue` `interact('pet')` 把 `pet.react()` 改为 `pet.pat()`，让「摸摸头」按钮走与双击一致的 headpat 通道；`companion.say({...reaction})` 文案保留（“比个心”）。
  3. `XiaoXiAssistant.test.ts`「双击桌宠摸摸头」用例更新：`data-pet-state` 断言从 `react→happy→idle` 改为全程 `idle`（react 不再污染 state），并保持气泡显示/冷却断言。
- **校验**（新增 `tests/e2e/xiaoxi_headpat_button_verify.mjs`，Edge headless，真实画布 alpha 包围盒 + `__XIAOXI_ACTION_FLOW__.snapshot()`）：点击「摸摸头按钮」后 `actionStaysIdle=true`（24 次采样全程 idle，无 cheer/wave）、`patPlayed=true`（摸头中段帧 138px > idle 114px×1.1）、`patReturnsToIdle=true`（after 114=idle）、4 套 headpat 资源全 200、0 console error → `allOk=true, exit 0`。回归：`xiaoxi_headpat_verify.mjs`（双击）allOk=true 无回归。
- **验证汇总**：全量 Vitest **102 文件 / 890 项通过**；`vue-tsc --noEmit` exit 0；`npm run build` exit 0。未改后端；未提交。

## 2027-01-01 02:16～02:34 小析「运动休闲」侧向拉伸脚部穿模/抽搐修复（Health Check，未提交）

- **问题**：录屏 18.5–20.2s「双臂上举左右侧向拉伸」段双脚交替下沉、鞋底压进阴影/地面线并左右抽动。根因是旧 40 帧运行时雪碧图 `xiaoxi_relax_anim_sheet.webp` 的侧倾帧由整身（含腿脚）绕脚底锚点 ±8° 旋转生成，单帧仅 80–125ms；alpha 实测帧 23/24/25/26 右脚底边到 371/373/373/371、帧 28/29/30/31 左脚底边到 372/375/375/372（低于基线 y=370 最多 5px，低于基线像素最多 77 个），叠加整身左右平移形成穿模与抽搐。
- **修复**：运行时切回 8 帧干净关键帧 `xiaoxi_relax_sheet.png`（4×2、1344×756、单格 336×378、baselineY=370、anchor 0.5/1.0，`XIAO_XI_SPORT_RELAX_ASSET_VERSION='sport-relax-clean-v3-20270101'`，manifest 3.0.0）：`xiaoxiSportRelax.ts` 8 帧一次性时长 `[550,1050,750,700,600,650,700,600]` 共 5600ms；`XiaoXiRigCanvas.vue` 的 `drawSportRelaxFrame` 单层全不透明绘制 8 帧并叠加受限 60fps 呼吸/缓动微动；侧倾交由专用干净关键帧 `relax_5.png`（右倾）/`relax_6.png`（左倾）承担，8 张关键帧 alpha 底边均严格为 y=370（y>=371 无像素），不再请求/绘制旧 40 帧整身旋转图。
- **验证**：新增 `tests/e2e/xiaoxi_relax_foot_fix_verify.mjs`（Edge headless 1280×720 + Vite dev + mock `/api`）`allOk=true`（12/12）：仅请求 `/assets/relax/xiaoxi_relax_sheet.png`（200），旧 webp 未请求、`Bitmap:2688x1890` 绘制 0 次；帧序严格 0..7 单轮不循环；停留 534/1052/752/701/601/651/701ms；117 次真实画布 alpha>128 采样字符底边相对脚底锚点最大向下偏差 0.857 CSS px（整像素栅格化），帧 5（14 次）/帧 6（15 次）脚底底边范围均 0px；0 console error、0 bad response。`npx vitest run src/config/__tests__/xiaoxiSportRelax.test.ts --maxWorkers=1` 9/9 通过；`npx vue-tsc --noEmit` exit 0；`npm run build` exit 0（28.12s，dist 含 `assets/relax/xiaoxi_relax_sheet.png` 894,018B）。证据 `docs/evidence/xiaoxi-relax-foot-fix-20270101/`（README.md、report.json、before-after-lean-frames.png、live-canvas-frames-4-7.png、relax-frame4..7.png）。
- **边界**：仅 Edge headless 1280×720；未改后端/数据库/评分/权限/AI 抽屉布局，未新增依赖，未提交/推送。

## 2027-01-01 02:20～02:40 小析运动装（sport）睡眠模式升级为 16 帧（4×4）雪碧图（未提交）

- **源素材**：本机未找到原述 1024×1024 透明 4×4 源图；按 0..15 帧序（抱被站立→犯困→哈欠→枕头→蹲下→展被→盖腿→拉被→后仰→躺倒→枕好→z→zZ→红脸→zZZ→Z 变淡）生成 1536×1536 4×4 源图 `C:\Users\ASUS\Desktop\1\xiaoxi_sleep_16frames_src.png`。`frontend/scripts/preprocess_xiaoxi_sleep.py`（sport profile，与并行会话的 review 20 帧 profile 共存）同时兼容 RGBA 透明源与近白底 RGB 源：四边泛洪去背、`clean_low_alpha_noise`、全局统一缩放 0.933718、逐帧底边对齐 baselineY=370 且水平居中 x=168，导出 `public/assets/sleep/xiaoxi_sleep_sheet.png`（1344×1512，单格 336×378，16 帧）、`sleep_0.png`~`sleep_15.png`、`manifest.json`（version 2.0.0，standingFrameContentHeight 313，drawHeightRatio 1.062748）。旧 8 帧 rest 睡眠资源平移至 `public/assets/sleep/rest/`。
- **配置与状态机**（`frontend/src/config/xiaoxiSleep.ts`）：`XIAO_XI_SLEEP_ASSET_VERSION='sleep-v2-20270101'`；`XIAO_XI_SLEEP_SHEET`（1344×1512、4×4、336×378、16 帧、baselineY 370、anchor 0.5/1.0）；ENTER=[0..11] @250ms/帧、LOOP=[12..15] @700ms/帧、WAKE=140ms/帧（从当前 enter 索引逆序回落）；`XIAO_XI_SLEEP_DRAW_HEIGHT_RATIO=(176/200)*(378/313)≈1.0627`；`resolveXiaoXiSleepSheetRoute(packId)`：sport/未知→16 帧新图，rest→旧 8 帧（`XIAO_XI_REST_SLEEP_*`），training→程序化，review→并行会话的 20 帧学习服图；`XiaoXiSleepAnimator` 纯 rAF 钳制 dt 推进，支持 wake 中途打断与幂等。
- **渲染**（`frontend/src/components/XiaoXiRigCanvas.vue`）：`drawSleepFrame` 统一按单格 336×378 切片、整数矩形、底边中心锚定，绘制前完整 DPR clearRect + `globalAlpha=1`/`globalCompositeOperation='source-over'`，呼吸改单一等比缩放（不再非等比拉伸）；拖拽/拎起/坠落/巡逻/转向时重置睡眠动画器与时钟，sportRelax、legacy 预设、换装重置与 `prefers-reduced-motion` 兼容保持。
- **测试与探针**：`xiaoxiSleep.test.ts` 25 项通过（覆盖 0..15 钳制、enter→loop 自动切换、wake 中途打断回落、16f/rest 绘制矩形与比例一致性），`xiaoxiSportRelax.test.ts` 9 项通过；`npm run typecheck` exit 0；`npm run build -- --emptyOutDir false` exit 0（dist 产物哈希与 public 一致）。Edge headless 实测（见 `docs/evidence/xiaoxi-sleep-16f-20270101/`）：sport 帧序 `0..11→12..15→12..15`，enter 250–251ms/帧、loop 701–702ms/帧，wake `11..0`（133–151ms/帧）后回 idle，rest 仍走旧 8 帧，0 console error。同步调整 e2e 中旧睡眠路径到 `/assets/sleep/rest/`（`xiaoxi_sleep_verify.mjs`、`xiaoxi_calm_sleep_relax_size_verify.mjs`、`compare_calm_sleep_relax.py`、`xiaoxi_outfit_all_verify.mjs` 多睡眠雪碧图标签）。
- **边界**：未改后端/数据库/权限/评分/AI 抽屉布局，未新增依赖，未提交/推送。

## 2027-01-01 02:20～02:46 小析桌宠「L0–L5 图层建模 + idle→wave 动作切帧稳定性」修复（未提交）

- **改动范围**：仅前端小析桌宠/助手模块（`xiaoxiActionFlow.ts`、`xiaoxiActionRenderer.ts`、`xiaoxiActionFlowMachine.ts`、`xiaoxiOutfitActionFx.ts`、`xiaoxiOutfitActionRenderer.ts`、`XiaoXiRigCanvas.vue`、`useXiaoXiPet.ts` 及对应测试），未改后端/数据库/权限/评分/AI 抽屉布局，未修改 `frontend/public/characters/xiaoxi/actions/*.png` 素材。
- **实现**：L0 地面椭圆阴影 → L1 脚底锁定 + L2 躯干呼吸 + L3 头部阻尼 + L4 手臂前景（合并为单次 `drawImage` 的 `single-calibrated-frame`，不做帧间 alpha 淡化）→ L5 可选状态特效；每帧物理像素 `clearRect` + 复位 `globalAlpha/globalCompositeOperation/shadow/filter`。wave 四套 × 8 帧逐帧校准（contentHeight / bottomPaddingPx / footCenterOffsetX / headCenterOffsetX / anchorOffsetX / anchorOffsetY），`anchorOffsetY - bottomPaddingPx = 1.8` 源 px，f4 headCenterOffsetX 统一修正为 +6.5 并配更负 anchorOffsetX；帧间 X 重心 38ms 指数阻尼、垂直基线即时锁定；单一等比缩放。新增 `idle → transition(110ms 当前穿搭同源 idle_1 微呼吸 1→1.012→1) → playing(8 帧 wave)` 相位与总时长 1110ms。
- **实跑发现并修复**：① 显式 wave 预设素材异步加载耗时吃掉过渡缓冲并跳过起始帧 → 素材未就绪时冻结动作时钟、仅画当前穿搭 idle_1 占位；② 兜底定时器在慢加载穿搭 review 截断 f7 → Canvas 可见时由 Canvas 播完调 `finishOneShot`，兜底定时器加 600ms 宽限（纯 DOM/单测环境仍按原准确时长）；③ reducedMotion 下显式 wave `waveTransitionMs` 归零，与兜底定时器口径一致。
- **实测**：新增 `tests/e2e/xiaoxi_action_layers_verify.mjs`（Edge headless + Vite dev + mock API）`allOk=true`：4 套均完整经过渡（111–140ms、scale 峰值 1.0119）→ 8 帧 wave 全到齐（sx 0..1344）、alpha=1/source-over、过渡首帧 e/f 与 calm idle_1 完全一致、reducedMotion 仅静态帧 0 且无微呼吸、0 console/pageerror、0 bad response。像素复核（`xiaoxi_action_layers_pixel_audit.py` → `pixel-audit.json`、`contact-calm-vs-wave.png`）：4 套脚底底线 y=158 与 calm 偏差 0px；8 帧脚底中心 X 波动 0.67–1.22 CSS px、相对 calm 最大偏移 0.67–1.00；头中心 X 波动 1.88–2.15、相对 calm 最大偏移 2.08–2.32。证据目录 `docs/evidence/xiaoxi-action-layers-20270101/`。
- **验证汇总**：`vue-tsc --noEmit` exit 0；`vitest run xiaoxi XiaoXi` 20 文件 / 250 项通过；`npm run build` exit 0（30.75s）；未提交/推送。

## 2027-01-01 02:36～02:50 招手腿部朝向修复 + 校准参数重标定 + 无头浏览器校验

- **素材替换**：用户提供 4 张修复后招手雪碧图（`Downloads/Code_Generated_Image.png{2,3,4,6}.png`，均为 1536×448 RGBA 8帧192×448），服装映射：png2→wave_training、png3→wave_review、png4→wave_rest、png6→wave_8f+wave_sport（卫衣/初始穿搭）。就地替换 5 套 `wave_{8f,sport,training,review,rest}_8f.png`（与源字节一致），旧素材备份至 `docs/evidence/xiaoxi-action-flow-20261231/wave-leg-fix/backup/`。
- **腿部朝向修复验证**（THR=64 alpha 包围盒）：旧素材脚底中心 8 帧摆幅 1.5~2.7px（f2/f3 脚部偏右 +0.4px，并拢窄站姿 42-46px），新素材摆幅降到 **0.7~1.0px**（脚部统一 60-61px 自然分开居中 x[64-124]）。内容高 8 帧均 317±1、全贴底 y=447、无裁切 → 帧级 QA 全绿。
- **校准参数重标定**：旧 `anchorOffsetX`（-2.4~-5.9，针对旧素材 f2/f3 腿部偏右 + f4 头偏 +6.5px 标定）对新素材过度补偿。用 THR=64 方法重新标定 4 套穿搭逐帧 `footCenterOffsetX`/`headCenterOffsetX`/`anchorOffsetX`（锁定脚底中心，f4/f5 头偏 +8/+4.3 作为招手自然姿态保留，不再过度补偿）；`anchorOffsetY` 统一 1.8（内容高仍 317，脚底基线不变）；顶层 `footCenterOffsetX:-2.5→-0.3`、`headCenterOffsetX:1→1.9`。同步更新 `xiaoxiActionFlow.test.ts` 快照断言（-2.5/1 → -0.3/1.9）与 f4 校准断言（headCenterOffsetX 6.5 → >7.5，review f4 bottomPaddingPx 1/anchorOffsetY 2.8 → 0/1.8，anchorOffsetX 关系改为与 f3 相等）。
- **无头浏览器校验**（新增 `tests/e2e/xiaoxi_wave_jitter_verify.mjs`，rAF 高频采样画布脚底中心 x）：旧校准（新素材）脚底摆幅 1.3px → 新标定 **0.69px**（降 47%，逼近呼吸噪声水平），4 套穿搭一致、0 console error。回归：身高一致性 6 条行动流 heightRatio 全 1.0088（≤1%）、行动流全链路 allOk=true（exit 0）。
- **验证汇总**：全量 Vitest **103 文件 / 914 项通过**；`vue-tsc --noEmit` exit 0；`npm run build` exit 0。未改后端；未提交。

## 2027-01-01 02:44～03:00 小析四套穿搭待机卡顿/掉帧与眨眼节奏排查修复（未提交）

- **现象与根因**：用户反馈四套穿搭（sport / training / review / rest）待机“卡顿掉帧、眨眼频率不自然”。Edge headless 实测真实 rAF 在四套穿搭下均稳定 60fps（avg 16.7ms、p95 16.8ms、调试台 FPS 59.9），观感卡顿来自待机显示逻辑而非主循环掉帧：旧逻辑按 `idleFps=3.5` 逐帧翻页 `idle_1..idle_4`（每帧约 284ms、周期约 1.14s），sport 的 4 帧为不同正面帧导致整身跳变，且 `idle_3` 闭眼帧被当作循环帧每 1.14s 固定显示 284ms（闭眼占空比约 25%）；training/review/rest 则在睁眼 `(0,1)` 与闭眼 `(1,1)` 间来回切换。次要因素：行动流每帧经 `drawXiaoXiActionFrame` 再次全屏 `clearRect`（与 rig 主循环顶部清屏重复）；调试面板 `.xiaoxi-pet-debug` 的 `backdrop-filter: blur(6px)` 覆盖在 60fps 重绘的全屏透明 canvas 上，每次重绘重算模糊。
- **修复**：
  1. `frontend/src/config/xiaoxiOutfits.ts`：新增纯函数待机眨眼调度 `resolveXiaoXiOutfitIdleBlink(nowMs, outfitId)`（FNV-1a 按穿搭播种、8 段周期缓存、无定时器）：首眨延迟 1200–2400ms，后续间隔 2800–5600ms 随机；单次闭眼 120ms，约 14% 概率双眨（120ms 闭 → 150ms 睁 → 90ms 再闭）；四套穿搭种子独立。`resolveXiaoXiOutfitDisplayFrame` 新增可选 `outfitId` 参数：非冻结态统一以睁眼 `idle_1` 为基帧叠加 60fps 连续呼吸 `resolveXiaoXiOutfitBreathScale`（±1.2%，周期 3.2s，四套穿搭均生效），仅在眨眼闭眼窗口切 `idle_3`；拖拽/休息/睡眠等冻结态保持 `idle_1` 且 `scaleY=1`；保留 `resolveXiaoXiOutfitIdleIndex` 导出兼容旧引用，不再用 `idle_2/idle_4` 翻页。
  2. `frontend/src/components/XiaoXiRigCanvas.vue`：调用 `resolveXiaoXiOutfitDisplayFrame` 时透传 `outfitId: packId`；缓存 2D 上下文 `rigCtx`（卸载置空）；行动流绘制传 `clearBeforeDraw: false` 避免重复清屏；保留顶部每帧完整 DPR `clearRect`、`globalAlpha=1`、`globalCompositeOperation='source-over'` 和全部睡眠/行动流/拖拽保护。
  3. `frontend/src/pet/xiaoxiActionRenderer.ts`：`XiaoXiActionRenderOptions` 新增可选 `clearBeforeDraw?: boolean`（默认 true，保持独立调用安全）。
  4. `frontend/src/components/XiaoXiPetLiving.vue`：`.xiaoxi-pet-debug` 移除 `backdrop-filter: blur(6px)`，底色透明度 0.94→0.97。
  5. `frontend/src/config/__tests__/xiaoxiOutfits.test.ts`：同步旧显示帧断言，新增自然眨眼调度统计（四套 120s 采样：首眨 1.2–2.4s、闭眼 120ms/双眨 90ms、间隔 2.8–5.6s、占空比 1.5%–5%、确定性、非法时间睁眼）与显示帧/呼吸/冻结/睁眼占比 >90% 用例（共 11 项）。
- **验证**：`npm run typecheck` exit 0；定向与扩展 Vitest 7 文件 50 项全部通过（`xiaoxiOutfits` 11、`xiaoxiActionFlow` 14、`xiaoxiOutfitActionFx` 12、`xiaoxiActionRendererImages` 2、`xiaoxiActionRendererLayers` 6、`blink` 4、`XiaoXiPetLiving` 1）；`npm run build -- --emptyOutDir false` exit 0。Edge headless（Vite dev 5173，1280×720，DPR2，patrol off）实测（见 `docs/evidence/xiaoxi-perf-blink-20270101/probe-output.txt`）：sport 首眨 2488ms 闭合约 133ms、training 2738ms/118ms、review 4041ms/133ms、rest 3056ms/117ms；四套待机与触发 happy 行动流期间 rAF avg 16.7–16.89ms、p95 16.8ms、FPS 59.9（仅 sport 启动瞬间 2 帧 >25ms），0 console/page error，happy 4 帧播放后平滑回 idle。
- **边界**：仅修改前端小析桌宠/助手模块与对应单测/进度/证据，未改后端/数据库/权限/评分/AI 抽屉布局，未新增依赖，未提交/推送。未调整 rig canvas DPR 上限（保持 min(dpr,2)，避免破坏既有 e2e 像素探针与渲染测试）。

## 2027-01-01 03:00～03:24 小析 Web 端内嵌桌宠 rAF / 渲染性能优化（随本次提交）

- **定位**：可见桌宠由全屏 Canvas 绘制（非 DOM `background-position` 精灵），真实性能缺口为：① 抽屉/隐藏/收边/后台标签页时可见画布仍每帧 rAF + 整屏 DPR 清屏，旧 v5 同步引擎也仍保留 rAF 空回调；② 巡逻每帧重复写 `--xiaoxi-pet-x/y` 两个 CSS 变量与一次 transform；③ rAF 热路径每帧读取 `window.inner* / devicePixelRatio`；④ 运动休闲 dt 单独放宽到 250ms，与行走/行动流/睡眠的 50ms 不一致；⑤ 遗留 64 帧语义循环用 `setTimeout` 链切帧。散步位移/加减速/边缘转身/步态相位已由 `WalkController` 按 dt 与独立时钟分离，本轮未重写。
- **改动**（仅 3 个前端文件）：`XiaoXiRigCanvas.vue` 增加 `canAnimate/suspendRenderLoop/syncRenderLoop/onVisibilityChange`：抽屉/隐藏/收边/后台取消 rAF、只清屏一次，恢复可见时重启并重置 `lastFrameTs`、回前台重新 `resize()` 缓存；`actionDtMs=dtMs` 统一 ≤50ms；缓存视口/DPR。`useXiaoXiPet.ts`：64 帧循环改 rAF + 独立 `loopElapsedMs` 累加器（dt 钳制 50ms）；`canvasMotion.align()` 仅在 x/y/scale 变化时写变量，transform 仅在首次/缩放变化/非 var 模板时重写。`PetCanvasRenderer.vue`：旧同步引擎在抽屉/隐藏/收边/后台取消 rAF，恢复可见时重启（可见时 FSM 同步与调试能力保持）。保留 `walkController`、`useMascotPet`、`placement` 的 dt 位移/translate3d 定位与原生左右帧；无新增依赖，未改后端/数据库/权限/评分/AI 抽屉布局。
- **验证**：`vue-tsc --noEmit` exit 0；全量 Vitest **103 文件 / 916 项通过**；`vite build` exit 0（10.21s）。E2E：`xiaoxi_walk_sync_verify` ALL_OK（首跑偶发第 2 次转身被截断，重跑通过）、`xiaoxi_outfit_no_bleed_verify` ALL_OK、`xiaoxi_action_layers_verify` allOk、`xiaoxi_outfits_verify` 通过。临时性能探针（已删除）：待机/散步 DPR2 均 60fps、0 帧 >25ms、0 long task；散步 `getBoundingClientRect=0`、`LayoutCount=0`，5s 仅 300 次 `--xiaoxi-pet-x` 写入；4× CPU 降速下 rAF 回调总耗时 317ms/5s（原同探针 498ms）；抽屉打开与模拟后台期间 rAF=0、清屏/绘制=0，恢复后 180 次 rAF/1.5s、x 以约 100px/s 续走无跳变。
- **已知边界**：`xiaoxi_calm_sleep_relax_size_verify.mjs` 当前有 4 项失败（relax/sleep 绘制矩形带小数、relax 站立高 114 vs calm 112），来自前一轮待机/放松呼吸缓动微动（绘制 transform 带小数），非本轮 rAF 生命周期/去重改动；`xiaoxi_once_patrol.mjs` 仍按已废弃 40 帧 relax/旧睡眠序列断言，已过时。仅 Edge headless 1280×720；未改后端/数据库/权限/评分/AI 抽屉布局；未推送。

## 2027-01-01 小析四套休闲喝水动作
- 核对下载目录六张透明 PNG，运动、训练、学习选 2688×1512 版本，休息沿用 1344×756。按穿搭预取及缓存，脚底对齐，拉伸时水瓶独立定位，取消逐格缩小和摸头跨装回退，坠落时动作让位。
- vue-tsc 通过，相关 Vitest 21 文件 268 项通过。本机 Vite + Edge 无头、模拟 API，四套穿搭 72 项、喝水序列 12 项（--relax）、跨装 7 项及摸头按钮通过。截图与报告见 docs/evidence/xiaoxi-relax-outfits-20270101。
- 限制：八格源图缺少手放瓶的完整中间姿势，落瓶使用缓动。训练装挥手和摸头原画上衣色块仍有差异，训练装睡眠沿用程序化姿态。未更改后端或数据库。

## 2027-01-01 小析训练装与放瓶补帧
- 补齐上一条记录的三处限制。参考用户提供的训练装生成挥手、摸头、训练装独立睡眠图集与四套放瓶图。挥手 8 帧，摸头 16 帧时间线复用接触姿势，训练装睡眠 8 帧按逐帧底边校准。放瓶在擦嘴后插入四步，保持总长 5.6 秒，地面瓶在画面左侧。
- vue-tsc 通过，相关 Vitest 269 项通过。Edge 无头 + 模拟 API，穿搭与睡醒 74 项、休闲 20 项、训练装摸头按钮实测通过。证据在 docs/evidence/xiaoxi-relax-outfits-20270101。未提交。

## 2027-01-01 14:15 小析助手支持网页任意位置自由悬浮（不再强制置底）

- **问题**：拎起拖拽松手/取消时走 `settleLiftedFall`，无论拖到哪都按重力坠回底部地面基线；巡逻模式也把落点高度重置回底部停靠栏。
- **改动**：
  1. `frontend/src/composables/pet/pointer.ts`：移除底部坠落 settle 逻辑与 `ASSISTANT_LIFT_FALL_GRAVITY`；新增 `settleLiftedInPlace()`，松手 / pointercancel / 失焦 / 页面隐藏统一在当前落点（钳制视口内）原地定格并写入站位记忆（`xiaoxi.fab.position.v1`，含 x/y）；巡逻模式调用 `base.setPatrolAnchor(dropped.x, dropped.y)` 把落点高度设为新的水平巡逻轨道，底部停靠栏仅在贴底时显示；`liftFalling` 保留字段兼容恒为 false；保留轻微 landing 微回弹与 reduced-motion 兼容。
  2. `frontend/src/composables/pet/placement.ts`：巡逻悬浮时边缘标签/隐藏恢复位置与角色当前脚底高度对齐（贴底时仍为右下安全线）；初始化与进入巡逻沿用已保存的任意高度。
  3. `frontend/src/components/__tests__/XiaoXiAssistant.test.ts`：更新松手/取消/失焦/侧边拖出等断言为原地停留并持久化；新增「散步模式拖到任意高度继续水平散步」集成用例。
  4. `docs/前端桌宠useXiaoXiPet模块拆分说明.md`：同步 pointer/placement 说明。
- **验证**：`npm run typecheck` exit 0；`XiaoXiAssistant.test.ts` 83 项、`useXiaoXiPet / useMascotPet / PetCanvasRenderer` 60 项、睡眠/穿搭/行动流 38 项全部通过；`npm run build -- --emptyOutDir false` exit 0；Edge headless 实测：自由模式 (700,420) 拖到 (360,180) 松手停留并刷新保持；巡逻模式拖到 y=300 松手后停留在 y=300 水平散步（CSS 横坐标 1276→956），底部停靠栏/`assistant-patrol-on` 释放，刷新后仍保持 y=300；0 page error。
- **边界**：仅改小析桌宠指针/位置与单测/说明，未改后端、数据库、生成脚本，未提交/推送；开发服务器 5173 已热更新本改动。

## 2027-01-01 14:20～14:52 小析动画过渡流畅度修复（R1–R5，未提交）

- **范围**：按 `docs/小析动画过渡流畅度修复_需求与提示词.md` 复核 `frontend/src/components/XiaoXiRigCanvas.vue` 的 R1–R5 落地；另含 `xiaoxiOutfits.ts` 的拎起回正 helper、对应单测与新增 `tests/e2e/xiaoxi_transition_smoothness_verify.mjs`。
- **R1**：`actionFrame` 与 `selectedActionKind` 共用 `drawWaveEntryBuffer` / `drawCalibratedActionSprite`；行动流 wave/cheer 结束时延续 `previousAction`/`elapsed`，入场缓冲不再调用 `resetActionSpriteSmoothing()`，交接不重播首帧/不二次重置重心。
- **R2**：`drawSportRelaxFrame` 的 `placement` 分支补脚底中心对齐与 `motion` 旋转/缩放；水杯 overlay 第 4 帧 180ms 淡入、第 7 帧 180ms 淡出对称。
- **R3**：摸摸头素材未就绪时不再消耗 2s 播放进度（最多等待 800ms），播完增加 120ms 末帧淡出；拎起→松手以 150ms 缓动回正 `swayOffsetX/swayRotation`；睡眠唤醒帧 `settle:false` 不再逐帧脉冲。
- **R4**：`ACTION_ANCHOR_SMOOTH_TAU_MS` 由 38 调至 80，脚底 Y 仍即时锁定。
- **R5**：记录上一帧/当前帧保守脏矩形，常规帧只清理局部；首帧、尺寸/DPR 变化、挂起/隐藏恢复仍全屏清屏。
- **验证**：`vue-tsc --noEmit` exit 0；全量 Vitest **103 文件 / 920 项通过**；`npm run build` exit 0（11.18s）；`tests/e2e/xiaoxi_transition_smoothness_verify.mjs` **20 项 checks 全 true**（headpat 晚到等待/从 f0 起播/16 帧/淡出、lifted 回正、局部清屏无残影、wave 交接不重播/不重置平滑、放瓶脚底对齐与水瓶淡入淡出、睡眠唤醒无 settle 脉冲/回穿搭），`errors=[]`、`badResponses=[]`。回归：`xiaoxi_headpat_verify` allOk、`xiaoxi_sleep_verify` ALL_OK、`xiaoxi_outfit_all_verify --relax` 20/20、`xiaoxi_outfit_no_bleed_verify` ALL_OK、`xiaoxi_wave_jitter_verify` allOk（四套脚底摆幅 0.50–0.51px）、`xiaoxi_action_layers_verify` allOk、`xiaoxi_action_flow_verify` allOk、`xiaoxi_walk_sync_verify` ALL_OK、`xiaoxi_outfit_all_verify` ALL_OK。
- **说明**：headpat 专项首跑因 sleep 分支误 clear 摸摸头导致摸头 0 帧，修正清除作用域后复跑通过；本轮未改后端/数据库/权限/评分，未提交/推送；仅 Edge headless 1280×720。

## 2027-01-01 14:55～15:01 设置区「招呼」改用当前穿搭 wave 8 帧行动流（修复压缩/大小不一致，未提交）

- **问题**：互动与换装设置区的「招呼」按钮仍绑定 `neutral_wave`（4 帧 336×756 固定运动装素材，1.096 比例），与当前穿搭/8 帧 outfit wave 的服装与校准不一致，表现为模型被压缩、大小不统一。
- **修复**：`XiaoXiAssistant.vue` 的 `emotionActions` 首项由 `neutral_wave` 改为 `wave`（标签仍「招呼」，hint「招手」），点击走 `wave` 行动流；四套穿搭分别由 `wave.outfitSprites` 绑定 `wave_{sport,training,review,rest}_8f.png`，沿用 192×448 / 8 帧 / 8fps、逐帧脚底/重心校准与 `visualHeightRatio:1.2437`，与当前穿搭站立身高一致（0.88 × visualSize）。
- **测试**：`XiaoXiAssistant.test.ts` 的 4 个按钮 id 断言改为 `wave`；`tests/e2e/xiaoxi_action_stop_verify.mjs` 的设置区「招呼」段改为点击 `xiaoxi-emotion-wave`，核对 `wave_sport_8f.png` 8 帧 `sx=0/192/…/1344`、约 1.09s 回 `idle`、无二次绘制/无其他 action 素材；打开设置区增加右键「互动与换装」兜底，避免依赖问候气泡出现时机。
- **验证**：`vue-tsc --noEmit` exit 0；定向 Vitest 4 文件 / 111 项通过；`vite build` exit 0（14.64s）；`xiaoxi_action_stop_verify.mjs` 5 项 checks 全 true、`allOk=true`、0 page error / 0 失败请求。
- **边界**：`neutral_wave` 仍保留在行动流库，供 chat neutral/surprised、自动动作、调试按钮内部使用；本次只改设置区用户可见「招呼」入口。未改后端/数据库/权限/评分；未提交/推送。

## 2027-01-01 15:18～15:42 动画逻辑专项测试：悬停中摸头收尾 / 拖拽打断悬停招手修复（未提交）

- **测试范围**：在 R1–R5 验收之外补测交互路径：悬停中双击摸头（鼠标不离开）、连续二次摸头、摸头/悬停招手途中拎起拖拽、表情按钮逐个点击与连点、DPR=2 拖拽/窗口尺寸变化/页面隐藏恢复的脏矩形清屏、拖拽松手是否补播招手。
- **发现 1**：双击摸头时鼠标通常仍悬停，`requestedAction` 为 `wave`；摸头末帧结束后旧逻辑 `selectedNow === 'wave'` 走不到淡出收尾，并从 0 补播整轮 8 帧招手（约 1.1s）才回 idle。R3 的“结束后自然回到待机/巡逻”只覆盖了鼠标移开路径。
  - **修复**：`XiaoXiRigCanvas.vue` 摸头末帧结束后，若 `selectedNow === 'wave'` 且 `framePreset === 'auto'`，调用 `finishOneShot('wave')` 标记本次单次招手完成，再进入 120ms 淡出并回待机；显式「招手」预设保持原语义（兜底定时器仍会收回 auto）。
- **发现 2**：悬停招手途中拎起拖拽，拖拽中 `hovering` 是否因 `mouseleave` 清除取决于 FAB 跟随指针的时序；未清除时落点后会从头补播整轮招手，遮挡 R3 的松手回正收尾，且“落点是否招手”不稳定。
  - **修复**：`XiaoXiRigCanvas.vue` 在 `isDragging || lifted || liftFalling` 时若当前为 auto 悬停/问候单次招手，同样 `finishOneShot('wave')`；松手后直接回待机并完整显示回正衰减，鼠标离开再悬停仍正常触发一轮招手。
- **验证**：`vue-tsc --noEmit` exit 0；全量 Vitest **103 文件 / 920 项通过**；`npm run build` exit 0（12.17s）；`xiaoxi_transition_smoothness_verify.mjs` 20/20 `allOk`（B 段松手 outfit 绘制 22→46、非零旋转 15→21）；新增 `tests/e2e/xiaoxi_hover_pat_drag_verify.mjs` **16/16 allOk**（A 悬停摸头 16 帧+7 帧淡出+0 次补播 wave、二次摸头、离开再悬停 8 帧招手；B1 拖拽 0 wave/回正 0.0352→0/无残影/重悬停招手；B2 摸头打断/无补播/回正/无残影）；E2E 回归 11 条全部 exit 0（action_stop/action_flow/headpat/headpat_button/sleep/no_bleed/wave_jitter/action_layers/walk_sync/outfit_all/outfit_all --relax）；DPR=2 诊断：移动期间 0 次全屏清屏（最大局部清屏 586,496/3,686,400 物理像素）、resize/隐藏恢复全屏清屏且无残影；表情按钮各自只播对应素材一轮、连点被动作锁拒绝。
- **证据**：`docs/evidence/xiaoxi-hover-pat-drag-20270101/`（README、report.json、2 张截图）；`docs/evidence/xiaoxi-transition-smoothness-20270101/` 报告与 README 已按修复后重跑更新。
- **边界**：仅改 `frontend/src/components/XiaoXiRigCanvas.vue` 与新增 E2E/证据/文档；未改后端、数据库、权限、评分与素材；仅 Edge headless 1280×720；未提交/推送。

## 2027-01-01 15:45～16:05 小析桌宠自主行为内核重构（七态 FSM / 解耦移动-朝向-帧动画，未提交）

- **问题排查（旧实现）**：`WalkController` 用 `setInterval`/固定节拍切帧、每帧写 `background-position`/`left/top`、位移与帧相位耦合、`dt` 未钳制、碰边四段转身硬编码 540ms 且按阶段镜像 DOM 反而与素材烘焙朝向叠加、自由悬浮高度破坏底部停靠栏地面线、阴影与立绘分层的降级层叠放。
- **新增内核**：`frontend/src/composables/pet/xiaoxiAutonomy.ts`（纯 TS，唯一事实源）——`XiaoxiBehaviorStateMachine`（IDLE/WALK_LEFT/WALK_RIGHT/TURN/DRAG/INTERACT/REST，IDLE 2–5s、WALK 3–7s、起步 180ms ease-out、距边 36px 减速至 35%、到边刹停 TURN 540ms 后反向散步）；`XiaoxiMotionController`（x/vx/加速度/边缘距离/180ms 地面吸附，方向性剩余距离防越界）；`XiaoxiDirectionGate`（150ms 方向持续防抖，边缘放行）；`XiaoxiFrameAnimator` + `XIAOXI_AUTONOMY_ANIMATION_CONFIG`（按动作×穿搭配置帧序/起始帧/总帧数/帧时长/循环/烘焙朝向，缺帧回退同穿搭 idle 正面帧，支持 4/5 帧与任意 N 帧闭环）；`XiaoxiAutonomyController`（统一 `update(dt)` 输出快照，内部 dt 钳制 ≤50ms）。
- **接入**：`useMascotPet.ts` 改用控制器驱动（`performance.now()` 帧时钟、`dt≤50ms`、rAF 循环与取消/重显重置 `lastFrame`；`beginDrag/endDrag` 拖拽优先；`endDrag` 落点 x 钳入轨道并平滑吸附地面线；非拖拽 `setPatrolAnchor` 立即锁定底部地面线；隐藏/卸载取消 rAF）；`useXiaoXiPet.ts` 接入 `resting/random`、旧 13 帧巡逻键映射、无转身帧穿搭 DOM 回退 idle 正面帧、`autoActionEligible` 放宽为自动巡逻待机/散步阶段累计 8–20s 安静期（否则新节奏下永远无法触发）；`pet/pointer.ts` 拖拽开始/松手统一走 `beginDrag/endDrag`；`pet/placement.ts` 初始/开启巡逻直接锁定地面线；`XiaoXiRigCanvas.vue` 换 `performance.now()` 帧时钟、仅按时间相位取走路帧、5 帧转身帧（`turn_r2l_*`/`turn_l2r_*`）直通当前穿搭图集。
- **修复的真实缺陷**：`endDrag` 用未钳位 `moveDrag` 覆盖刚设置的坐标（初始 x 越出安全轨道 12px）；`remaining = |edge - x|` 在越界时把距离算成正值导致朝轨道外一直走不触边；旧自动行动流安静期被 IDLE 切换清空永不触发。
- **测试**：`xiaoxiAutonomy.test.ts` 13 项（含越界钳位/贴边立即转身回归）；`useMascotPet.test.ts` 14 项；`useXiaoXiPet.test.ts` 23 项；`XiaoXiAssistant.test.ts` 83 项（假时钟补 `performance`，按新规则改写“拖拽保留高度/立即走动”等旧断言）。验证：`npm run typecheck` exit 0；全量 Vitest **104 文件 / 933 项通过**；`npm run build` exit 0。
- **待确认/待接入**：`remind` 动作四套穿搭帧集 `assetStatus='pending'`（回退同穿搭 idle）；6/8 帧闭环步态为配置能力，当前素材为 4 帧走路/5 帧转身；`XiaoXiMascot.vue`（Canvas 不可用时 DOM 降级立绘）仍用既有 2 帧朝右立绘 CSS 摆动 + 单次镜像，不参与新帧时钟；`tests/e2e/xiaoxi_*.mjs` 中依赖旧“立即走动/自由高度/四拍 data-patrol-frame”的脚本未改未重跑。

## 2027-01-01 16:15～16:30 小析桌宠交互自检完善与无头浏览器验收（未提交）

- **交互问题修复**：
  - 休息/睡眠模式（REST）此前被 `externalPaused` 同时触发 `INTERACT` 覆盖并冻结 rest 帧；现 `applyExternalState` 在 `resting` 成立时不再置交互态，REST 动画继续按独立时钟推进（`useMascotPet.ts`）。
  - 页面隐藏/停止巡逻取消 rAF 时立即 `syncFromController()`，避免七态视图停留在旧 `WALK_*`。
  - 拖拽移动中新增 `moveDrag(x,y)` 同步控制器位置（DRAG 冻结速度/步频），`pet/pointer.ts` 指针移动时调用。
  - 拖拽开始即清理悬停并屏蔽「松手瞬间指针仍在桌宠上」的 hover 暂停，保证松手先回 IDLE 并完成 180ms 地面吸附；指针离开后恢复悬停交互。
  - 5 帧转身逐帧烘焙朝向优先于动作级 `bakedFacing` 预设；`frameMirror` 改用 `resolveXiaoxiRenderMirror`，转身中不再误报镜像。
- **可观测/调试**：浮层根与 FAB 新增 `data-autonomy-state/action/frame/facing/mirror/idle-remaining/walk-remaining/turn-remaining/vx/speed-factor/docked`；`MascotPetApi` 新增 `autonomyFrameFacing/autonomyMirror/autonomyWalkRemainingMs/moveDrag`；DEV 钩子 `window.__XIAOXI_PET_AUTONOMY__.snapshot()`；调试台新增自主七态/剩余时间一行并暴露 `__xiaoxiPetLiving.autonomy`。
- **验证**：
  - 新增无头脚本 `tests/e2e/xiaoxi_autonomy_interaction_verify.mjs`（Edge headless + playwright-core，/api 全 fixture，`Math.random` 可注入确定性）：覆盖待机 2–5s、拖拽 DRAG 冻结/松手保留 x+180ms 吸附、起步 180ms ease-out、36px 减速至约 35%、触边刹停/5 帧转身/反向散步、悬停暂停+150ms 防抖、对话面板/输入框/快捷问题暂停与恢复、REST 模式、训练装素材跟随与 rest 缺帧回退同穿搭 idle、页面隐藏/恢复；**37/37 通过**，复跑稳定；截图与 `report.json` 见 `docs/evidence/xiaoxi-autonomy-interaction-20270101/`。
  - 单测：`xiaoxiAutonomy.test.ts` 14 项（新增转身逐帧朝向与镜像恒 false）、`useMascotPet.test.ts` 15 项（新增 REST 不冻结、moveDrag）；全量 **104 文件 / 935 项通过**；`npm run typecheck`、`npm run build` 通过。
- **未纳入/待确认**：`XiaoXiMascot.vue` DOM 降级层仍保留旧 2 帧 CSS steps 行走与单次镜像（仅 Canvas 不可用时）；旧 `tests/e2e/xiaoxi_*.mjs` 未逐一重跑（部分依赖旧“立即走动/自由高度/四拍帧”语义）。

## 2027-01-01 16:16～16:52 旧小析 e2e 全量复跑（未提交，未改脚本）

- 范围：`tests/e2e/xiaoxi_*.mjs` 33 个，排除本轮新增 `xiaoxi_autonomy_interaction_verify.mjs`，实跑 32 个（另 `xiaoxi_action_layers_pixel_audit.py` 为像素复核辅助，不单独跑）。
- 结果：首轮 16 通过 / 16 失败；对 10 个疑似失败用 `git stash` 临时还原 `frontend/src` 至 HEAD 做基线对照（UTF-8 源码补丁备份于 `docs/evidence/xiaoxi-legacy-e2e-20270101/backup/`，随后 pop 恢复并比对 diff 一致），当前代码复跑 11 个，最终 **18 通过 / 14 失败**（`xiaoxi_hover_pat_drag_verify`、`xiaoxi_wave_jitter_verify` 复跑通过）。
- 失败归因：
  - 新自主规则导致旧断言过期（预期，脚本待更新）：`xiaoxi_once_patrol`（立即 walk→先 IDLE 2–5s）、`xiaoxi_patrol_fallback_verify`（旧无巡逻帧镜像走姿/分阶段转身回退）、`xiaoxi_patrol_loop`（旧 3 帧步态/四段转身/每帧全屏清屏→4 帧、5 帧转身、脏矩形清屏）、`xiaoxi_walk_sync_verify`（旧 125ms/帧位移耦合 + 旧 WalkController 引擎调试快照）、`xiaoxi_preset_walk_verify` 的 walking 子项（IDLE 间隔使 23s 采样窗 dxRange=472<600）。
  - HEAD 已存在失败（基线或 HEAD 旧报告确认）：`xiaoxi_assistant_edge_verify`（真实后端 1/10 通过，读旧隐藏画布 testid 且 `autoCollapseSuppressed=patrolMode`）、`xiaoxi_chat_input_expand_verify` 与 `xiaoxi_wardrobe_all_verify`（点击巡逻中 FAB 只退出散步不开面板）、`xiaoxi_calm_sleep_relax_size_verify`（仅剩 HEAD 已有的 rectInteger 2 项；另修复了 HEAD 另 2 项）、`xiaoxi_pointer_lost_fallback_verify`、`xiaoxi_relax_foot_fix_verify` / `xiaoxi_sport_relax_verify`（脚本假设 study 用休息装统一图，HEAD 已按穿搭 2x 图路由）、`xiaoxi_wave_calm_size_verify` 与 `xiaoxi_preset_walk_verify` 的 wave 循环项（ad74736 起招手预设为单轮）、`xiaoxi_wave_outfit_size_verify`（scaleStable / training 统一素材阈值两项 HEAD 同失败）。
- 结论：本轮自主行为改造未破坏旧功能；通过 18 项覆盖行动流/图层/停止、应援、头像、跨浏览器拖拽、摸头双通道、悬停拖拽、穿搭防串装、自动行动流、睡眠、画风、三态、过渡流畅度、wave 晃动等。汇总见 `docs/evidence/xiaoxi-legacy-e2e-20270101/SUMMARY.md`（含 logs/baseline-logs/rerun-logs/summary.txt）。未修改任何旧脚本。

## 2027-01-01 16:20～16:50 小析行动流与转身帧节奏放慢（修复动作过快/不自然，未提交）

- **问题**：行动流 `wave` 8fps（设置区「招呼」）、4 帧表情 `happy` 6fps / `neutral_wave` 与 `angry_pout` 5fps 过快；`cheer` 行动流 8fps 与预设的 180ms/帧不一致；自主转身 5 帧 `140/120/100/100/80ms` 末帧 80ms 过于急促，整体观感不自然。
- **行动流节奏**：`neutral_wave` / `happy` / `angry_pout` / `sad` 统一为 **4fps（250ms/帧，1000ms）**；`wave` 8fps→**6fps**（166.7ms/帧，约 1333ms + 110ms idle 入场缓冲）；`cheer` 8fps→**180ms/帧**（1000/180 fps，约 1440ms），与 `actions.ts` 的 `XIAO_XI_WAVE_FRAME_MS`（1000/6）、`XIAO_XI_CHEER_FRAME_MS`（180）及 `xiaoxiWardrobe` 的 wave 帧时长同步。`actionFrame` / `resolveXiaoXiActionFrameIndex` / `PetCanvasRenderer` 增加 1e-9 帧边界容差，避免 1000/6、1000/180 在整帧边界少计一帧。
- **自主转身**：`XIAOXI_AUTONOMY_RULES.turnDurationMs` 540→**720ms**；turnLeft/turnRight 5 帧由 `[140,120,100,100,80]` 改为慢起慢收 `[160,140,120,140,160]`，`XiaoXiAutonomy` 与 `useMascotPet` / `XiaoXiAssistant` 相关测试同步；E2E 实测转身 `duration≈718ms`。走路帧仍为 125ms/帧，与 100px/s、12.5px/步幅 1:1 联动（未单独降走路帧，避免滑步；如需更慢走路，应同步降步速）。
- **测试**：`xiaoxiActionFlow`、`xiaoxiActionFlowMachine`、`actions`、`XiaoXiAssistant`、`useXiaoXiPet`、`useMascotPet`、`xiaoxiAutonomy`、`xiaoxiOutfitActionFx`、`XiaoXiPetLiving` 定向 9 文件 / 176 项通过；全量 **104 文件 / 937 项通过**。`vue-tsc --noEmit` exit 0；`vite build` exit 0（15.56s）。E2E：`xiaoxi_action_flow_verify.mjs` 六条行动流 allOk；`xiaoxi_action_stop_verify.mjs` allOk（设置区「招呼」wave 8 帧约 1.44s）；`xiaoxi_autonomy_interaction_verify.mjs` **37/37 通过**（转身五帧、位置冻结、烘焙朝向与镜像、休息/悬停/拖拽恢复）。证据：`docs/evidence/xiaoxi-action-flow-20261231/`、`docs/evidence/xiaoxi-action-stop-20261231/`、`docs/evidence/xiaoxi-autonomy-interaction-20270101/`（README/报告已按新节奏更新）。
- **边界**：本轮仅改行动流帧率、帧边界容差、转身帧时长/缓动与对应测试/文档；未改素材规格、移动步速、后端/数据库/权限；仅 Edge headless 1280×720；未提交/推送。

## 2027-01-01 16:18～16:55 小析画风统一：按穿搭头像/回复表情 + 训练装动作素材归一（未提交）

- **核对结论**：四套穿搭待机/走路/转身/拎起均来自同一 `spritesheet_all.png`（身高 174–176、基线 189，屏上 112–113px 一致），不存在跨素材混用；真正的不一致来自：①问候/品牌/对话头像/回复表情固定使用运动装 4 帧行动流裁图，换到训练/复习/休息装后串运动装；②训练装后补的挥手/摸头素材比训练装待机与其余三套偏窄约 10%、偏暗偏暖；③非运动装的开心/生气/难过/应援缺少专属动作帧（训练/复习走程序化姿态，休息沿用旧版整段图），该部分需补素材，本轮不动。
- **按穿搭头像（16 张）**：新增 `frontend/scripts/preprocess_xiaoxi_outfit_avatars.py`，按当前穿搭生成 512×512 圆形徽章头肩头像（idle←图集 `idle_1`、happy←`wave_<pack>_8f` f4、remind←图集 `lifted_1`、rest←图集 `idle_3`），输出 `public/static/assistant/outfits/{sport,training,review,rest}/xiaoxi-{state}.png`；`utils/assistant.ts` 新增 `ASSISTANT_OUTFIT_AVATAR_VERSION='q8-20270101'` 与 `assistantOutfitAvatarUrl`；`assistantWardrobe.ts` 为训练/复习/休息装配置 `assets`（运动装沿用既有 `xiaoxi-*.png` q7，保留更完整的 4f 表情且与运动装 4 帧行动流同源）。
- **回复表情头像**：`XiaoXiReplyFace.vue` 不再裁 4 帧行动流条图，改为按当前穿搭 + 情绪映射四态头像（开心→happy、生气→remind、难过→rest、平静/惊讶→idle），保留 `data-emotion/data-intensity`、情绪标记与强度动效；`XiaoXiAssistant.vue` 传入 `:outfit="pet.outfit.value"`。
- **训练装动作素材归一**：新增 `frontend/scripts/normalize_xiaoxi_training_actions.py`（原图备份到 `docs/evidence/xiaoxi-style-unify-20270101/before/`）：①`wave_training_8f.png` kx=1.1086/ky=1.016 → 头肩宽 148.9→165.0、站立高 312–314→317–319、均色 175/178/167→182/186/175；②`headpat_training.png` kx=1.0976/ky=1.0064 → 头肩宽 127.2→140.1、站立高 314→316、均色→182/186/175；脚底中心最大漂移 0.77/0.90px、底边不变（既有逐帧校准不失效）。
- **测试**：定向 Vitest 4 文件 108 项通过（`assistantAvatarAssets` 新增按穿搭头像 16 张规格/URL 断言、`assistantWardrobe`、`XiaoXiMascot`、`XiaoXiAssistant` 同步头像断言与聊天自动换装后的头像归属）；全量 **104 文件 / 937 项通过**；`npm run typecheck` exit 0；`npm run build` exit 0（9.57s）；新增 `tests/e2e/xiaoxi_style_unify_verify.mjs` **22/22 checks 全 true**（四套穿搭问候/品牌/回复头像均=当前穿搭、无串装、512×512、请求 200；训练装招手/摸头只用训练装素材）；回归 `xiaoxi_avatar_unify_verify` 11/11、`xiaoxi_wave_jitter_verify`、`xiaoxi_headpat_verify`、`xiaoxi_action_layers_verify`、`xiaoxi_style_consistency_verify`、`xiaoxi_outfit_no_bleed_verify`、`xiaoxi_outfit_all_verify --relax` 全部通过。
- **证据**：`docs/evidence/xiaoxi-style-unify-20270101/`（README、`report.json`、`outfit-avatars-build-report.json`、`training-actions-normalize-report.json`、`outfit-avatars-preview.png`、`before/` 原图、各穿搭头像/对话截图）。
- **边界**：本轮补齐“当前穿搭头像/回复表情 + 训练装动作素材归一”；非运动装开心/生气/难过/应援专属动作帧与 `XiaoXiMascot` DOM 降级层旧立绘仍需素材/后续处理；未改后端/数据库/权限/评分；仅 Edge headless 1280×720；未提交/推送。

## 2027-01-01 17:05～17:12 排查「自主动作没有了」：散步循环预设静默停摆（修复，未提交）

- **现象与排查**：用户反馈小析自动散步时不再自主做动作。真机无头复核（Edge headless + 真实后端登录 student_a / fixture 两套，无操作静置 36–45s）：默认「自动」帧预设下自主动作**仍在触发**（fixture：`happy`@13.2s、`neutral_wave`@27.6s；真实登录：`sad`@18.8s），`__XIAOXI_PET_AUTO__.snapshot()` 显示 `eligible/scheduled=true`，旧脚本 `xiaoxi_pet_auto_behavior_verify` 亦通过 —— 调度与播放链路未断。
- **根因**：`autoActionEligible` 与行为大脑 `behaviorEligible` 均要求 `framePreset === 'auto'`，而右键菜单的「散步循环」预设（`walking`，持久化在 `xiaoxi.pet.framePreset.v1`）在新 FSM 下仍会正常巡逻（`interactionPaused`/`patrolFrameActive` 白名单含 walking），但自主动作资格恒为 false（实测 `preset=walking` → `eligible:false, scheduled:false`），表现为「还在散步但永远不主动做动作」，且刷新后仍被记忆。其他静默条件：`activityMode` 为 leisure/rest、帧预设为 calm/wave/focus/cheer/sport_relax/rest、AI 抽屉/面板打开、悬停或菜单打开、页面后台、减少动态效果、巡逻关闭。
- **修复**：`useXiaoXiPet.ts` 的 `autoActionEligible` 与 `pet/behaviorBridge.ts` 的 `behaviorEligible` 帧预设条件由 `=== 'auto'` 放宽为 `=== 'auto' || === 'walking'`（散步循环与自动模式共用同一套巡逻；显式固定演示预设仍暂停）。
- **验证**：`useXiaoXiPet.test.ts` 新增用例（walking 预设 8s 安静期到点自动播 `neutral_wave`；focus 预设 30s 不播）24/24 通过；`useMascotPet`/`XiaoXiAssistant`/`petBehavior` 124 项通过（`XiaoXiAssistant` 单文件 83/83）；`npm run typecheck` exit 0；无头复测 `preset=walking` → `eligible/scheduled=true` 且约 8s 后播放 `neutral_wave`；旧 `xiaoxi_pet_auto_behavior_verify` 复跑通过。未改后端/数据库/权限/评分，未改旧 e2e 脚本，未提交。

## 2027-01-01 17:25～17:36 排查「附近运动场所定位后被重置/像缓存旧数据」（修复，未提交）

- **现象**：学生端 `/student/ext/venues` 点「使用我的位置」成功后，再切换场所类型、搜索范围或翻页，结果又回到默认中心（119.4005, 26.0805）的场所，看似浏览器缓存旧数据。接口实测返回 `AMAP_V5` 实时数据，响应头 `Cache-Control: no-cache, no-store`，非浏览器 HTTP 缓存问题。
- **根因**：`AppLayout.vue` 的 `RouterView` 使用 `<component :is="Component" :key="route.fullPath" />`；场所页每次搜索后 `syncVenueQuery` 用 `router.replace` 把关键词/类型/范围/页码写回 URL，`fullPath` 变化触发整页销毁重挂载，组件内坐标与中心来源重置为 `DEFAULT_CENTER`，再自动按默认中心重查；同时 `reloadQueued` 布尔值会在排队重载时丢失目标页码。
- **修复**：`AppLayout.vue` 路由 key 改为 `route.path`（同路径仅 query 变化不再重挂载；各筛选页已有 `routeQuery.query` 监听）；`StudentExtVenues.vue` 增加 `routeQuery.query` 监听，外部 query 变化时只同步筛选并沿用当前中心点/坐标系重查，自身写入的同值 query 忽略；`reloadQueued` 改为保存目标页码。
- **验证**：无头 Edge 实测定位到上海后切类型、范围、翻页，请求坐标保持 `121.4737/31.2304 WGS84`，结果元信息保持「搜索中心：我的位置」、来源「实时数据」，不再出现默认中心请求；账户中心页签切换冒烟正常。`StudentExtVenues.test.ts` 新增 1 项回归用例（共 21 项通过），layouts 相关 4 文件通过；`npm run typecheck` exit 0；前端全量 **104 文件 / 943 项通过**。未改后端/数据库，未提交。

## 2027-01-01 17:48～18:00 修复「附近运动场所切走/刷新后回退默认区域，再次点定位可能取到浏览器缓存坐标」（未提交）

- **现象**：上一轮修复后切换类型/范围/翻页已保持当前定位；但切到其他页面（页签）再返回、整页刷新或浏览器页签重新激活后页面重挂载，搜索中心回退为默认区域（119.4005, 26.0805）并自动按默认中心重查，看起来像又回到旧的/缓存位置；且再次点「使用我的位置」时未禁用浏览器定位缓存。真实无头 Edge 复现：定位上海后切到「我的体质档案」再切回，请求坐标变回默认中心。
- **根因**：坐标与中心来源只存在于场所页组件实例内，且 URL 出于隐私不携带坐标，页面重挂载即丢失「我的位置」；`useMyLocation` 调用 `getCurrentPosition` 只传 `{ timeout: 8000 }`，未传 `maximumAge: 0`。
- **修复**：`StudentExtVenues.vue` 挂载时 `resolveInitialCenter()`——浏览器已授予定位权限则用 `readBrowserLocationFix()`（`maximumAge: 0`）取新鲜定位设为「我的位置」（坐标变化时通知内存共享定位，供小析天气刷新）；未授权或读取失败则复用本会话内存最近一次定位（`getUserLocationFix()`，不写本地存储、不主动弹授权框）；都没有才用默认区域。解析期间显示加载态，解析完成前用户已点搜索/定位/改坐标/恢复默认则不被覆盖。「使用我的位置」补 `maximumAge: 0`。
- **验证**：无头 Edge：已授权进入即「我的位置」（上海）；定位后切页面再回来（设备位置改北京）自动用北京并标「我的位置」；切类型保持北京；设备改广州后点定位取到广州；整页刷新与浏览器页签切回仍为广州。`StudentExtVenues.test.ts` 新增 2 项回归（已授权自动定位、重新挂载沿用最近定位）并断言 `maximumAge: 0`，共 23 项通过；`typecheck` 仅剩并行会话 `XiaoXiAssistant.vue` 在改中的 2 处未定义变量报错，本页无报错。未改后端/数据库，未提交。

## 2027-01-01 17:40～17:58 小析助手示例问题折叠箭头与对话容器置顶补位（未提交）

- **交互调整**：`frontend/src/components/XiaoXiAssistant.vue` 在「历史对话」标题旁新增折叠箭头（`data-testid="xiaoxi-chat-samples-toggle"`，`aria-expanded`/`aria-label` 随状态切换）；示例问题首次空会话默认展开，提问思考中立即隐藏、成功后保持隐藏，重新打开面板（本地已有对话历史）也默认隐藏；无历史记录/清空对话后恢复展开。展开态点击箭头可按需查看/收起示例问题，再次点击示例问题会提问并自动收起。
- **高度整理**：隐藏示例条后，对话容器通过 `chatSamplesCompensation` 向上接管示例条实测高度（桌面 1280×720 / 1440×900 实测 89px，空闲容器 112→201px，顶边由 742 上移到 653，与示例条原上沿 652 对齐），紧凑态标题贴顶不再悬在中部；展开对话中展开示例条时按真实 `offsetHeight` 重新测量最大高度（472px 上限，示例条收起后回弹至 560px），并同步更新 `aria-valuenow`、拖拽逻辑与失焦/旋转重测；展开态 `CHAT_DOCK_EXPANDED_HEIGHT` 上限仍为 560px。
- **验证**：`XiaoXiAssistant.test.ts` 更新 1 项断言并新增 2 项用例，单文件 **90/90 通过**；`npm run typecheck` exit 0；`npm run build -- --emptyOutDir false` exit 0；Edge headless 1440×900 实测截图确认 新会话示例条展开（dock 112px）/箭头收起（样本消失，dock 201px，顶边 653≈原示例上沿 652）/展开对话（dock 560px）/展开态箭头重开示例条无重叠/刷新后历史记录存在时示例条保持隐藏且容器置顶。未改后端/数据库/权限/评分，未提交。

## 2027-01-01 17:41～17:56 小析助手天气/位置不随已定位当前位置更新（修复，未提交）

- **现象**：附近运动场所「使用我的位置」定位成功后，小析助手天气卡片仍显示默认城市「福州市 · 350100」。
- **根因**：小析天气接口固定调用 `fetchAssistantWeather(ASSISTANT_DEFAULT_ADCODE)`（350100），从不读取浏览器定位；后端 `/ext/assistant/weather` 仅支持 `adcode`，没有坐标→城市解析；场所页定位也只保存在组件内，未共享。小析对话天气摘要同样固定 `weatherService.weather(null)`。
- **修复**：
  - 新增 `frontend/src/utils/userLocation.ts`：进程内共享定位（不写 localStorage/sessionStorage）、`health-check:user-location` 事件、仅在已授权时读取浏览器定位。
  - `StudentExtVenues.vue` 定位成功后写入共享定位；`XiaoXiAssistant.vue` 挂载/重试/手动刷新时优先用已授权浏览器定位或共享定位请求天气，接收场所页重新定位事件自动刷新，卡片新增「当前定位」标识，对话请求携带已解析 adcode。
  - `api/assistant.ts` 的 `fetchAssistantWeather` 支持传坐标（保持无定位时按 adcode 原调用方式）；`sendAssistantChat` 支持可选 adcode。
  - 后端 `AppProperties.Amap` 新增 `regeoBaseUrl`（`AMAP_REGEO_BASE_URL`，默认高德 v3 regeo）；`AmapWeatherService.weatherByLocation` 校验坐标、WGS84→GCJ02、逆地理取区县 adcode 并归一到城市级（直辖市映射 110000/120000/310000/500000），复用 30 分钟天气缓存与降级策略；`WeatherView` 增加 `located`；`ExtAssistantController /weather` 支持 `longitude/latitude/coordinateSystem`；`ExtAssistantService.ChatRequest` 增加可选 adcode 用于天气摘要，非法回退默认地区。
- **验证**：后端 `ExtAssistantIntegrationTest` 新增定位/缓存/校验/无 Key/逆地理失败用例并通过；`./mvnw verify` exit 0。前端新增 `userLocation.test.ts` 与 XiaoXi 定位天气/重新定位刷新用例；`XiaoXiAssistant.test.ts` 88 项、`StudentExtVenues.test.ts` 21 项、`userLocation.test.ts` 4 项通过；前端全量 105 文件/950 项通过；`npm run typecheck`、`npm run build` exit 0。真实高德接口实测：WGS84 上海坐标 → 上海市/310000/located=true；无头 Edge 实测登录后自动按授权定位显示上海天气与「当前定位」，SPA 进入场所页重新定位北京后小析自动刷新为北京市（请求坐标 116.3975/39.9087，面板显示北京市 + 当前定位）。
- **边界**：定位仅内存保存，刷新页面后若无已授权定位则回退默认校园城市；未改数据库结构；未提交/推送。

## 2027-01-01 18:00～18:10 小析助手对话完成后容器占满问候区以下空间（修正，未提交）

- **反馈与修正**：上一轮仅把空闲态容器由 112px 提到 201px；用户补充期望对话完成后（展开态）对话容器应像红框那样从顶部问候气泡下方一直占到输入区上方，而不是停在 560px 上限露出天气等下方卡片。`XiaoXiAssistant.vue` 将 `CHAT_BODY_MIN_HEIGHT` 120→76（仅保留顶部动态问候气泡约 76px），真实布局测量不再用 560px 截断，展开对话目标高度改为实测最大可用高度（1440×900 实测 panel 820、head 94、foot 34：dock 560→615px，top 294→239，与问候气泡下沿约 8px 间距对齐）；展开态展开示例条后自动扣除示例条高度（526px），收起恢复 615px；输入草稿抬升仍为 220px。jsdom 无布局兜底仍为 560px。
- **验证**：`XiaoXiAssistant.test.ts` 新增「对话完成后容器按抽屉真实可用高度占满（616px）」回归用例，**91/91 通过**；`npm run typecheck` exit 0；`npm run build -- --emptyOutDir false` exit 0；Edge headless 1440×900 复测 fresh 112 / collapsed 201 / active 615（body 77，仅露问候）/ active+示例 526 / 再收起 615 正常。

## 2027-01-01 18:10～18:12 小析助手打开抽屉未提问时示例问题被旧历史挤掉（修复，未提交）

- **现象**：本机已有旧对话历史时，打开抽屉还没提问，示例问题区域就消失，只剩「历史对话」记录条与空白区域。
- **根因**：示例问题折叠状态初始值及重置逻辑依赖 `chatHistoryRecords.length === 0`，只要有本地历史记录就默认收起；打开抽屉时也没有在「无当前会话、未在看历史」时恢复。另无头校验发现点击旧历史记录回看实际打不开：记录条在 `pointerdown` 阶段立即 `setPointerCapture`，导致 `mouseup/click` 目标被重定向到记录条容器，记录按钮 `@click` 收不到事件（jsdom 单测直接 trigger click 掩盖了该问题）。
- **修复**：`XiaoXiAssistant.vue` 将 `chatSamplesOpen` 默认改为 `true`；`watch(visible)` 打开抽屉时若 `!hasConversation && !activeHistoryRecordId` 恢复展开；`resetChatConversation` 在无当前对话且未查看历史时恢复展开；真正发起提问、回答成功、点击历史记录回看时继续隐藏，手动箭头可随时切换。历史记录条改为横向拖动超过阈值后才 `setPointerCapture`，保证记录按钮普通点击可正常回看。
- **验证**：`XiaoXiAssistant.test.ts` **91/91 通过**；`npm run typecheck` exit 0；`npm run build -- --emptyOutDir false` exit 0；无头 Edge 1440×900 与 1280×720 均 **24/24 通过（合计 48/48，consoleErrors=0）**，覆盖旧历史存在时刷新默认显示 4 个示例问题、容器 112px 衔接示例条，以及真实鼠标点击旧记录回看后示例隐藏、箭头收起、消息出现、容器按 76px 问候高度占满（1440×900 为 615px，1280×720 为 435px）。

## 2027-01-01 18:20～18:32 小析助手新增自动收起时间选项（10s / 30s / 1min / 常驻桌面，未提交）

- **界面入口**：`XiaoXiAssistant.vue` 面板头部操作区新增 Timer 图标按钮（位于界面风格切换按钮左侧，`data-testid="xiaoxi-collapse-delay-toggle"`，`aria-haspopup="menu"`、`aria-expanded`、`aria-controls="xiaoxi-collapse-delay-menu"`），点击展开「收起时间」浮层菜单，固定提供 `10s`、`30s`、`1min`、`常驻桌面` 四个选项，当前项打勾高亮，底部显示对应说明（如「无操作 30 秒后自动收起」「不自动收起，始终常驻桌面」）；选择「常驻桌面」时按钮保持主题色高亮。支持 Esc 仅关闭菜单不关闭抽屉、点击菜单外关闭菜单并恢复计时、菜单展开期间暂停自动收起倒计时。
- **偏好与状态机**：`utils/assistant.ts` 新增 `ASSISTANT_COLLAPSE_DELAY_STORAGE_KEY = 'xiaoxi.collapseDelay.v1'`、`ASSISTANT_COLLAPSE_DELAY_OPTIONS`、`AssistantCollapseDelay` 类型及 `normalize/load/save/resolveAssistantCollapseDelayMs` 工具，默认 `10s`，非法或存储不可用值回退 `10s`；`always` 解析为 0 毫秒，`scheduleAutoCollapse` 不创建定时器，面板与桌宠均不自动归边。其余选项分别按 10s/30s/60s 重置现有空闲计时；手动关闭抽屉、Esc、路由跳转仍正常生效。
- **样式**：浮层菜单右对齐挂在按钮下方，面板头部提升层级避免被正文遮挡；≤1360px 窄桌面抽屉（1280 下宽 360px）略收紧头部间距与按钮宽度，使新增按钮后品牌副标题仍完整显示且不重叠。
- **测试与验证**：`utils/__tests__/assistant.test.ts` 新增 3 项（选项映射与毫秒解析、归一化与持久化、存储异常回退）；`XiaoXiAssistant.test.ts` 新增 4 项（菜单选项/菜单期间暂停/Esc、30s 与 1min 边界归边与持久化、常驻桌面面板与桌宠均不自动收起），同步更新头部按钮数量/顺序及关闭按钮选择器；目标 2 个测试文件 **117/117 通过**。`npm run typecheck` exit 0；`npm run build -- --emptyOutDir false` exit 0；无明显关联的 `router.test.ts` 全量并行运行时偶发失败，单独复跑 **9/9 通过**。无头 Edge 1440×900 与 1280×720 实测 **31/31 通过（consoleErrors=0）**：默认 10s 真实 10.6 秒自动归边；四选项文案/选中态/提示；切换 30s、1min、常驻桌面并持久化；刷新后仍为常驻桌面且 11.2 秒无操作不收起；菜单打开时点关闭按钮正常收抽屉，之后桌宠再等 10.6 秒仍不归边；两种视口下头部 4 个按钮不重叠、品牌副标题完整显示。未改后端、数据库、权限、评分逻辑，未提交/推送。

## 2027-01-01 18:50～19:05 附近运动场所切页签/切回浏览器页签后重新读取当前定位（修复，未提交）

- **现象**：学生在附近运动场所点「使用我的位置」后切到其他页面（页签）再回来，或切回浏览器页签后，搜索中心仍沿用上一次的旧坐标（表现为浏览器缓存位置），没有重新读取当前位置。
- **根因**：`StudentExtVenues.vue` 的 `resolveInitialCenter()` 仅在 `permissions.query` 返回 `granted` 时才重新定位；浏览器「仅本次允许」等场景权限状态会回到 `prompt`，此时直接复用内存里上一次的坐标并仍标注「我的位置」。同时读取定位与「使用我的位置」只设了 `maximumAge: 0`、未要求 `enableHighAccuracy` 且超时仅 8 秒，桌面端容易快速拿到低精度网络缓存坐标。页面也没有监听 `visibilitychange/pageshow`，浏览器页签切回前台时不会刷新。
- **修复**：`utils/userLocation.ts` 新增 `readGeolocationPosition()` 保留 `accuracy`，`readBrowserLocationFix()` 改为 `enableHighAccuracy: true + maximumAge: 0 + 15s`；`StudentExtVenues.vue` 进入页面时只要本会话已定位过就重新请求新鲜定位（读取失败才回退内存最近定位，未定位过且未授权时仍不主动弹授权框），并在 `visibilitychange`（回前台）/`pageshow`（bfcache 恢复）时若中心仍为「我的位置」则重新定位，坐标变化才更新中心、同步小析天气并重查；手动/默认中心不被自动覆盖。
- **验证**：`userLocation.test.ts` 与 `StudentExtVenues.test.ts` 共 30 项通过（新增重挂载重新定位、失败回退、页签切回刷新、默认/手动不自动定位用例）；`XiaoXiAssistant.test.ts` 95 项通过（合计 125 项）；`npm run typecheck`、`npm run build` 通过。真实前后端 Edge headless（`docs/evidence/venues-location-refresh-20270101/verify.mjs`）：上海进入→切走→设备位置改广州→切回，搜索请求坐标变为广州 `113.2644/23.1291 WGS84`、中心仍为「我的位置」；页内切场所类型继续保持广州坐标，5 项全通过；截图与 `report.json` 已写入该证据目录。未改后端/数据库/权限/评分，未提交。

## 2027-01-01 19:20～19:32 检查工作区并修复已知问题（未提交）

- **工作区审计**：前端全量 Vitest 暴露唯一失败 `src/__tests__/router.test.ts` 已登录重定向用例在全量并行下 30s 超时（单文件复跑通过）；另发现并行改动新增的 `frontend/src/config/xiaoxiOutfits.ts` 注释中 `turn_r2l_*/turn_l2r_*` 含 `*/`，提前闭合了块注释，导致 `vue-tsc --noEmit` / `npm run build` 报 TS1127/TS1434/TS1161 无法编译。
- **修复 1（路由单测偶发超时）**：`frontend/src/__tests__/router.test.ts` 在原有 `LoginView` 预热基础上，测试侧预加载首条已登录重定向所需的 `AppLayout`、`StudentHome`、`TeacherHome`、`ForbiddenView`、`NotFoundView`，并给「已登录用户访问登录页会回到对应角色首页；未知路径显示 404」用例显式 60s 预算；不改业务路由懒加载实现。
- **修复 2（注释提前闭合导致编译失败）**：`frontend/src/config/xiaoxiOutfits.ts` 将 `resolveXiaoXiOutfitTurnFrameKey` 文档注释改为 `turn_r2l_1..5 / turn_l2r_1..5`，消除注释里的 `*/`；仅改注释，不改运行逻辑。
- **验证**：`npm run typecheck` exit 0；`npm run build` exit 0（24.25s，2534 modules）；前端全量 Vitest **105 文件 / 964 项全部通过**；后端 `.\mvnw.cmd -q '-Dtest=AmapPagingTest,ExtV2IntegrationTest,ExtAssistantIntegrationTest' test` exit 0。
- **说明**：`docs/evidence/xiaoxi-legacy-e2e-20270101/SUMMARY.md` 记录的旧 E2E 失败均为过期旧规则/DOM 断言，非产品功能回归，本轮未改这些脚本；未改后端/数据库/权限/评分，未提交/推送。

### 补充修复（同一轮工作区检查）

- `frontend/src/config/__tests__/xiaoxiOutfits.test.ts`：`resolveXiaoXiOutfitTurnFrameKey` 已支持自主行为五帧转身键 `turn_r2l_1..5` / `turn_l2r_1..5`，旧单测仍把 `turn_r2l_1` 当非法键；已同步断言为合法键，并验证越界序号（`turn_r2l_6`/`turn_l2r_0`）仍返回 null。
- `frontend/src/composables/pet/__tests__/xiaoxiAutonomy.test.ts`、`useMascotPet.test.ts`、`useXiaoXiPet.test.ts`：贴边起步已改为直接朝轨道内侧走（不再朝墙迈一步后原地切 TURN）；更新过期断言，并让五帧转身用例从轨道中段起步走到边界触发 `turn_r2l_1..5`，Vue 层用例走到左缘触发 `turn_l2r_1..5` 验证回退 idle 正面帧。
- 小析相关测试集 `xiaoxi useMascotPet useXiaoXiPet XiaoXiAssistant`：**22 文件 / 298 项全部通过**；`vue-tsc --noEmit`、`vite build` 均 exit 0。

## 2027-01-01 小析自主运动、动作冷却与睡眠图集复核

- Web 端自主调度新增快走 → 现有喝水拉伸 → 恢复巡逻。自动模式首次两次自主表情后寻找运动时机，后续间隔 2–3 次。快走 1.2 秒，速度倍率 1.25。手选装扮优先，只有未手动锁定、处于待机且当前非运动/训练装才可能自动选运动或训练装。手动休息、交互、切后台等中断时释放自主行为。
- 普通招呼与招手共享最近两次冷却，手动行动流也写入历史。睡眠复用四套画布配置，仅循环熟睡段。训练装招手在加载时清理低透明度游离点，保留原始图片。待机呼吸和喝水拉伸使用等比缩放。DOM 转身末两拍改用反向收脚与侧身帧。
- 缺图和可选升级分列于《小析四套装扮补图清单与生图提示词.md》。remind 仍待接入 4×8 帧。快走沿用散步素材，未增加独立跑姿。
- 验证通过：小析相关 Vitest 22 文件 305 项，vue-tsc --noEmit，Vite 生产构建。无头 Edge 使用模拟接口，自主交互 40/40、过渡 20/20。自然调度由模拟时钟单测覆盖，Edge 通过开发钩子指定运动起点。证据在 outputs/xx-fixed/，四套招手共 32 帧加载过滤后在 alpha >10、64、128 三种阈值下均无游离像素。

## 2027-01-01 20:30～20:40 小析 P0 动作 remind 8 帧与 wave 起手/收手过渡接入与实机验收（未提交）

- **资源**：`frontend/public/characters/xiaoxi/actions/` 8 张 RGBA PNG 全部存在且尺寸符合约定：`remind_{sport,training,review,rest}_8f.png`（1344×756，4×2，单格 336×378）、`wave_transition_{sport,training,review,rest}_2f.png`（384×448，2×1，单格 192×448）。
- **配置**：`frontend/src/config/xiaoxiActionFlow.ts` 已注册 `remind`（4×2 网格、`baselineY: 369`、`standingContentHeight: 340`、`visualHeightRatio = 0.88×378/340`、逐帧时长 `[110,110,110,220,115,115,110,110]` 让 F3 感叹号停留约 220ms、逐穿搭脚底中心与抬脚帧）与 `XIAO_XI_WAVE_TRANSITION`（四套穿搭 `wave_transition_<outfit>_2f.png`、2×1、192×448、baseline 447、`visualHeightRatio: 1.2437`、`waveTransitionFrame(elapsed)` 选 F0/F1）；`listXiaoXiActionSpritePaths` 同时覆盖过渡图，旧 `neutral_wave_4f`/`happy_4f`/`wave_*_8f` 配置未改。
- **渲染**：`frontend/src/components/XiaoXiRigCanvas.vue` 的 `prepareExtraSheets()` 按当前穿搭预取 `remind` 与 `waveTransition` 并通过 `loadOutfitActionSheet` 缓存校验；未加载/失败时 `drawExtraSheet` 返回 false，回退 `idle_1` 或原 `wave`/`idle` 绘制。`remind` 严格按 4×2 单格 336×378 与连续 progress 映射帧号；进入 `wave` 先 F0(110ms) 再衔接 `wave_<outfit>_8f.png` 主循环，退出前 F1(110ms) 再回 idle；outfit watch 保留 `sleepAnimator/restSleepAnimator/reviewSleepAnimator.reset()` 并清零 `previousAction/elapsed` 与重心平滑，过渡图按穿搭 URL 取用，杜绝串图。
- **补充修复**：`drawExtraSheet()` 原先只画角色本体，缺少 idle/walk/headpat 的贴地柔和阴影，导致 `remind` 全程与 `wave` 起手/收手窗口阴影闪断；已补绘同规格 `rgba(20,60,56,0.16)` 椭圆阴影（锚点 `y-2`，半径 `visualSize×0.21 / ×0.03`），并统一 `globalAlpha=1`、`globalCompositeOperation='source-over'`。
- **测试与实机**：`xiaoxiActionFlow.test.ts`、`xiaoxiActionFlowMachine.test.ts`、`xiaoxiOutfitActionFx.test.ts`、`useXiaoXiPet.test.ts` 共 4 文件 62 项通过；`npm run typecheck` exit 0；`npm run build` exit 0（2534 模块）。无头 Edge 1280×720 实机 `docs/evidence/xiaoxi-p0-actions-20270101/verify.mjs` **79/79 项通过**：四套穿搭 remind 帧序 0..7、切片 336×378、F3 停留 217ms（其余 100–117ms）、脚底基线/中心全程恒定；wave 阶段严格 `in(F0 99–100ms) > main(0..7 全 8 帧) > out(F1 116ms)`、脚底基线跨度 0.64px、可见身高跨度 0.68px、每帧单次 clear+单次动作绘制+单层阴影、console error/404/异常响应均为 0。证据：`report.json`、`README.md`、16 张实机截图。未改后端/数据库/权限/评分，未提交/推送。

## 2027-01-01 21:13 迁移桌面 1 文件夹小析阶段雪碧图到项目动作目录

- 来源：`C:\Users\ASUS\Desktop\1\xiaoxi_stage1_p0`、`xiaoxi_stage2_emotions`、`xiaoxi_stage3_actions`、`xiaoxi_stage4_gait_turn`、`xiaoxi_stage4_start_stop`、`xiaoxi_stage5_run`（共 71 张 PNG）。
- 目标：`Health Check/frontend/public/characters/xiaoxi/actions/`。其中 47 张已有且 SHA256 与来源一致，未重复覆盖；本次补齐剩余 24 张 `*_v2_*` 雪碧图（remind 4 套、情绪 4 张、cheer/focus 4 张、turn/walk 6 张、start_stop 2 张、run 4 张）。
- 校验：目标目录 71/71 张来源 PNG 均存在且逐个 SHA256 与桌面源文件一致；未修改现有正式动作图与前端配置/代码，未删除桌面源目录。

## 2027-01-01 20:40～21:55 小析阶段 1–5 雪碧图（47 张 / 264 帧）接入前端动画系统（未提交）

- **素材核查与复制**：核对 `C:\Users\ASUS\Desktop\1\` 下 `xiaoxi_stage1_p0`（8 张/40 帧）、`xiaoxi_stage2_emotions`（10 张/40 帧）、`xiaoxi_stage3_actions`（5 张/40 帧）、`xiaoxi_stage4_gait_turn`（12 张/48 帧）、`xiaoxi_stage4_start_stop`（4 张/32 帧）、`xiaoxi_stage5_run`（8 张/64 帧），共 47 张透明 RGBA PNG。阶段 1 的 8 张（`remind_*_8f.png`、`wave_transition_*_2f.png`）目标 `frontend/public/characters/xiaoxi/actions/` 已有且 SHA256 与源一致，未重复覆盖；其余 39 张按来源目录不覆盖复制到同一目录。既有标准 `wave_{sport,training,review,rest}_8f.png`、旧 `neutral_wave_4f/happy_4f/angry_pout_4f/sad_4f/cheer_8f`、`public/assets/sleep/training.png` 与 `XIAO_XI_TRAINING_SLEEP_SHEET`（`1536×1024`、单格 `384×512`、`baselineY: 479`）均未改动。
- **`frontend/src/config/xiaoxiActionFlow.ts`**：新增并导出 `XIAO_XI_STAGE_ATLASES`（47 项）/LIST/COUNT/TOTAL_FRAMES=264 及 `getXiaoXiStageAtlas`、`resolveXiaoXiStageAtlasClip/Frames/FrameSourceIndex/FrameRect/FrameBaselineY/ClipPlayback`、步态/转身/起停解析、`stageAtlasActionVariant`、`resolveXiaoXiActionVariant` 等；每项统一含 `url/columns/rows/cellWidth/cellHeight/baselineY/fps/loop/frameIndices`。`remind` 4×2 / 336×378 / baseline 369；`wave_transition` 2×1 / 192×448 / baseline 447，拆 `F0` 起手与 `F1` 收尾；阶段 2 4×1 / 336×756 / baseline 714；阶段 3 `focus`/`cheer` 4×2 / 336×378 / baseline 369；阶段 4a 12 张 4×1 / 336×756 / baseline 714（`turn_r2l` 正序 [0,1,2,3]，`turn_l2r` 反序 [3,2,1,0]）；阶段 4b `start_stop` 4×2 / 336×378，四子片段 `start_l=[0,1]`、`stop_l=[2,3]`、`start_r=[4,5]`、`stop_r=[6,7]`；阶段 5 `run_l/run_r` 4×2 / 336×378，统一 `baselineY: 369`（腾空帧源像素已预抬高约 3px，不逐帧拉回），固定 8 帧序 `left_contact,left_cushion,left_push,left_flight,right_contact,right_cushion,right_push,right_flight`，FPS=12。统一参考站姿缩放：`336×756` 为 `0.88×756/600=1.1088`，`336×378` 为 `0.88×378/340≈0.9784`。`XIAO_XI_ACTION_LIBRARY` 扩展为 8 个 id（新增 `focus`，base `focus_sport_8f.png` fps8 loop false），通过 `outfitVariants` 按装扮映射新图集；sport 四情绪与 rest `neutral_wave/happy` 保留既有专图映射；缺失/加载失败回退同装扮待机或程序姿态，不跨装扮串图。
- **渲染与绘制**：`frontend/src/pet/xiaoxiActionRenderer.ts` 支持 `outfitVariants` 与显式 `baselineY`（`sourceFootY=baselineY`，`top=calibratedAnchorY-baselineY×scale`），预加载时校验全部变体尺寸；`resolveLoadedXiaoXiActionImageForAction` 严格只取当前装扮变体，缺失返回 null 回退程序化；`frontend/src/pet/xiaoxiOutfitActionFx.ts` 更新固定源映射（sport focus 8 帧、rest angry_pout/sad 4 帧、training/review 四情绪 4 帧、cheer/focus 8 帧，rest relax/sleep 仍为 null）；`frontend/src/pet/xiaoxiAutoActions.ts` 补 `focus: 0` 权重。
- **`frontend/src/components/XiaoXiRigCanvas.vue`**：按当前装扮懒加载阶段图集（`prepareStageAtlases`：walk_l/walk_r_inbetween_4f、turn_inbetween_4f、start_stop_8f、run_l/run_r_8f）；`drawStageAtlasFrame` 统一按 `visualSize×displayScale/cellHeight` 等比缩放、以 `baselineY` 对齐脚底锚点并先绘单层椭圆阴影；`drawStageGait` 顺序为 turn → sprint run → start clip → walk_l/r inbetween → stop clip，未加载返回 false 回退既有穿搭帧；`updateGaitState` 管理 idle↔walk 起停过渡及 turn 期间清过渡，`gaitRunElapsedMs` 在 `moving && sprinting` 时同方向累加 `safeDt`、换向/退出清零，确保奔腾帧序推进。保留既有 `sleep`、`wave`、`drinking/stretch`、`headpat`、`pickup` 等已验收行为。
- **测试**：更新 `frontend/src/config/__tests__/xiaoxiActionFlow.test.ts`、`frontend/src/pet/__tests__/xiaoxiOutfitActionFx.test.ts`；新增 `frontend/src/config/__tests__/xiaoxiStageAtlases.test.ts`（8 个用例，覆盖 47 张/264 帧、PNG IHDR RGBA、格型与缩放、wave_transition、start_stop 四子片段、run_l/run_r 帧序与 baseline 369、walk/turn 方向、行动流变体防串装与绘制矩形）。
- **最终验证（2027-01-01 21:52～21:55）**：`npm run typecheck` exit 0；全量 `npx vitest run` **106 文件 / 980 项全部通过**（exit 0）；`npm run build` exit 0（23.03s）；无头 Edge 四套装扮验收 `docs/evidence/xiaoxi-stage1-5-20270101/verify.mjs` **308/308 项通过、0 失败、216 张截图**（四套各 77 项/54 张/0 失败，白/黑/灰各 72 张），报告 `report.json`、说明 `README.md`，并产出 `contact-{pack}-action.png`、`contact-{pack}-gait.png` 各 4 张。人工复查四套动作与步态拼图及原尺寸抽查截图：四套在白/黑/灰背景下角色完整、透明底无底色杂边/白块、单层脚底阴影、无裁切遮挡，remind/wave 起收/情绪/focus/cheer/步态/转身/起停/奔跑正常。验收脚本用 `framePreset='walking'` 与包装 `setTimeout` 屏蔽自主调度做测试隔离，不改生产逻辑。
- **边界**：只改前端小析相关配置/渲染/画布/测试与新增验收证据；未改后端、数据库、迁移、权限、评分逻辑，未增依赖；未提交、未推送。

## 2027-01-01 22:00～22:12 修复「散步模式点开不走」：固定帧预设压住巡逻（未提交）

- **现象与根因**：右键「散步模式」与换装面板「桌面散步」开关本身仍在，散步控制也正常；问题出在固定帧预设（安静陪伴 `calm`、专注分析 `focus`、运动休闲、休息睡眠等）会把 `useXiaoXiPet` 的 `interactionPaused` 置为 true 暂停位移。此时 `patrolMode` 仍为 true，菜单显示「散步模式 开 ✓」，但再次点击只会把 `patrolMode` 切成 false，无法恢复走动，看起来像散步模式消失。另核实 `prefers-reduced-motion` 下显式开启仍按既有规则保持 idle（现有单测明确约定，本次未改）。
- **修复**：在 `frontend/src/composables/useXiaoXiPet.ts` 将 `placement.togglePatrolMode` 包一层并导出为 `togglePatrolMode`：当当前被固定帧预设拦截时，点击「散步模式」先清掉固定预设并保存为 `auto`（同时清 completed/一次性定时器、取消悬停保活），若巡逻开关原本为开则刷新轨道并直接恢复散步，若巡逻关闭则走原开启流程；当前确实处于可走动的巡逻态时，仍按原行为退出并停在当前位置。运动休闲/休息模式与散步的互斥解除沿用原 `placement` 逻辑。
- **测试**：`frontend/src/composables/__tests__/useXiaoXiPet.test.ts` 新增用例「固定帧预设暂停散步时，点击『散步模式』会恢复跟随状态并继续巡逻，而不是把开关关掉」（calm 预设暂停 → 点击散步 → `patrolMode=true`、`framePreset=auto`、出现 walk/turn 且 x 实际变化）。
- **验证**：Edge headless 实测 `calm + patrol on` 初始站立不动 → 右键点击「散步模式」→ 预设回 auto，约 1.5s 后进入 walk，5s 内 x 从 1172 移至 874；`npm run typecheck` exit 0；全量 Vitest **106 文件 / 981 项通过**；`npm run build` exit 0（18.97s）。仅改前端组合式逻辑与单测，未改后端/数据库/依赖，未提交、未推送。

## 2027-01-01 22:15～22:30 审计并修复动作机/提醒抢占右键模式（未提交）

- **审计结论**：右键「散步模式」「运动休闲」「休息模式」及「穿搭与帧预设」在正常自动调度下不会被自主行动流抢占（`autoContextFree` 会取消自主动作并暂停行为机）；但发现四处真实抢占/残留路径：
  1. `XiaoXiRigCanvas.vue` 的 `actionFrame` 绘制优先级高于休息/运动休闲/固定帧预设，且 `setFramePreset` / `setActivityMode` / `togglePatrolMode` 切换时未取消进行中的 `actionMachine`，导致手动表情或提醒行动流在切换后仍压住右键模式。
  2. `behaviorBridge.interruptReminder` 在天气/待办提醒时会 `wakeFromRestMode()` 清掉休息模式并启动 `remind` 行动流，也会覆盖运动休闲/固定预设。
  3. 右键「散步模式」只处理了固定帧预设，未退出运动休闲/休息模式：休息中点散步会反而把巡逻开关切掉或原地不动。
  4. 从空闲直接进入休息模式时 `behaviorMachine.interrupt({ kind:'sleep' })` 会在行为机暂停前留下 `sleep_pillow` 指令；退出休息时因行为机处于 paused，`resolveInterrupt('sleep')` 返回 false，苏醒过渡后旧指令把画面重新拉回睡眠。
- **修复**：
  - `frontend/src/composables/useXiaoXiPet.ts`：新增 `cancelActiveActionFlowForUserMode()`（清自主行动流兜底定时器、`actionMachine.cancel()`、`autoActionHold=false`、`finishAutoExercise()`）；在 `setFramePreset`、`setActivityMode` 进入活动模式、`togglePatrolMode` 恢复巡逻时调用。`togglePatrolMode` 增加 `activityMode` 拦截判断：先退出休息/运动休闲并清除固定预设，再确保巡逻开启并刷新轨道；真正可走动时仍按原逻辑退出巡逻。
  - `frontend/src/composables/pet/behaviorBridge.ts`：`interruptReminder` 遇到显式右键模式（`activityMode !== null` 或固定帧预设，不含 `auto`/`walking`）时只 `ctx.say` 气泡提示，不唤醒休息、不切帧、不启动 `remind`；自动模式/散步模式下的提醒仍按原优先级打断随机动作与安静期。
  - `frontend/src/utils/petBehavior.ts`：`resolveInterrupt` 支持行为机 `paused` 状态解除匹配的打断并清除旧 `directive/interruptMeta`（转为 paused 的 quiet 剩余时长，恢复后进入安静期），修复退出休息后残留睡眠帧。
- **测试**：`useXiaoXiPet.test.ts` 更新提醒用例（休息/固定预设中只提示气泡且保留模式；恢复后无睡眠残留），新增「切换右键活动模式或固定帧预设会立即取消进行中的行动流，动作机不抢占显式模式」「运动休闲/休息模式中点击『散步模式』会退出活动模式并恢复可走动巡逻」，保留固定预设→散步回归用例，并验证显式点表情仍可单次预览后回到预设；`petBehavior.test.ts` 新增 paused 状态 resolveInterrupt 用例。手工点表情属用户显式操作，仍允许短暂预览但不改变右键模式。
- **验证**：`npm run typecheck` exit 0；全量 Vitest **106 文件 / 984 项通过**；`npm run build` exit 0（22.32s）；Edge headless 1440×800 实机探针：`playAction('focus') → rest` 后 `actionState=idle`、`action=sleep`；休息中提醒返回 null、气泡更新为待办文案但 `activity=rest`、`action=sleep`；休息中点散步 `activity=null`、苏醒后 `action=idle` 并进入 `walk`；`playAction('happy') → focus` 后 `actionState=idle`、`action=analyze`；专注预设中天气提醒只更新气泡不改预设；控制台/页面异常 0。仅改前端小析状态机/行为桥/组合式逻辑与单测，未改后端/数据库/依赖，未提交、未推送。

## 2027-01-01 22:44 修复小析散步手脚频率不一致（清理阶段4补间错误接管）

- `XiaoXiRigCanvas.vue`：普通散步继续使用各穿搭 `spritesheet_all.png` 的完整 `walk_l/r_1..4` 帧（8fps、`walkElapsedMs` 驱动）；删除已废弃的 `start_stop`/补间步态状态机与未使用 import，`prepareStageAtlases` 仅预加载 `run_l/r_*_8f.png`，不再请求 `walk_*_inbetween_4f.png`、`turn_*_inbetween_4f.png`、`start_stop_*_8f.png`。
- `xiaoxiOutfits.ts`：同步行走注释为时间相位口径（125ms/帧、4 帧两步循环）。
- 验收：`npm run typecheck` 通过；相关 7 个测试文件 87/87 通过；`npm run build` 通过；Edge headless 1280×720 四套穿搭左右双向共 48/48 通过（帧均值约 125ms、每周期约 50px、脚底基线 0px 抖动、无旧补间图集请求、无控制台报错）。

## 2027-01-01 22:57 散步模式取消置底停靠：任意位置/高度自由摆放与行走（未提交）

- 需求：散步模式不再置底，AI 助手可放在网页任意位置，并在该高度继续左右散步；去除底部停靠栏和主内容底部让位。
- 根因：`useMascotPet.ts` 仍以 `bottomTrackY` 为默认与上限、`PATROL_DOCK_SNAP_PX=24` 将底部 24px 内落点吸回底部；`XiaoxiAutonomyController.Motion.update()` 在非 DRAG 状态强制 `y=groundY`，使自由落点被拉回旧地面线；`XiaoXiAssistant.vue` / `XiaoXiPetOverlay.vue` 仍渲染底部停靠栏并通过 `body.assistant-patrol-on` 给 `.main` 加 112px 底部留白。
- 修复：`useMascotPet.ts` 改为自由高度轨道（默认 `(viewportHeight - petHeight) * 0.58`，纵向仅按视口 12px 边距钳制，不再吸附底部）；`xiaoxiAutonomy.ts` 移除非拖拽态强制回 `groundY`，保留显式 `settleToGround`；`pet/pointer.ts` 非巡逻自由落点保留视口边缘原值；`pet/persistence.ts` 初始站位改为右侧中段自由高度；移除 `XiaoXiAssistant.vue`/`XiaoXiPetOverlay.vue` 的底部停靠栏 DOM/CSS、`assistant-patrol-on` 112px 让位与 `AppLayout.vue` 对应 CSS；同步 `XiaoXiWardrobe.vue` 文案与相关单测。
- 验证：`npm run typecheck` 通过；13 个相关测试文件 266/266 通过；`npm run build` 通过；Edge headless 1280×720 实机拖拽验收 `docs/evidence/xiaoxi-free-walk-20270101/verify.mjs` **18/18 通过**（初始高度 362 不贴底、无 `.xiaoxi-pet-dock`/无 `assistant-patrol-on`、main padding-bottom 0、拖到 36/240/600 三档高度均保持并在该高度左右行走、刷新后仍恢复 y=600、控制台错误 0），报告 `report.json`，截图 `shots/`。

## 2027-01-01 23:55 修复训练计划已有本周生效计划时确认 409 被静默吞掉（未提交）

- 现象：学生端「训练计划」已有本周 ACTIVE 计划时，点击「查看预览条件」仍可生成预览并点击「确认这份计划」，点击后无报错提示，表单收起，页面仍显示原计划，看起来像确认成功但没有显示新计划。
- 根因：`GET /growth/me/plans/current` 返回本周已有 ACTIVE 计划（student_a：week_start=2026-12-28、version=1）；`plan_previews` 中 1 月 1 日多次预览均为 `PREVIEW` 未 `CONFIRMED`。确认接口按安全规则返回 `409 PLAN_ALREADY_EXISTS`（本周已存在生效中的训练计划，不能重复创建；不会静默覆盖）。前端 `StudentGrowthPlan.vue` 的 `onConfirm` catch 中先写 `previewError`，随后 409 调用 `loadAll()`；`loadAll()` 会清空 `previewError` 并把 `showPreviewForm=false`，导致错误提示与预览表单一起消失。
- 修复：`frontend/src/views/student/StudentGrowthPlan.vue`：新增 `planBlocksNewConfirm` / `existingPlanConfirmNotice`，对 ACTIVE/PAUSED 计划在预览表单顶部展示“不可重复创建/覆盖（409）”警示，预览区标题改为“仅预览 · 不会覆盖当前计划”，禁用确认按钮并替换按钮说明；`onConfirm` 入口再次拦截；catch 409 改为 `ElMessage.error(message)` + `refreshPlanData()`，保留 `previewError`、预览结果与表单（`PLAN_ALREADY_EXISTS` 保留预览，其余 409 清掉已失效预览），不再调用清空错误的 `loadAll()`。
- 测试：`frontend/src/views/__tests__/StudentGrowthPlan.test.ts` 新增 2 条用例（已有 ACTIVE 计划时展示警示且确认禁用、409 `PLAN_ALREADY_EXISTS` 后保留错误/预览并禁用确认）。`npm run typecheck` 通过；该测试文件 15/15 通过；`npm run build` 通过；Edge headless 1440×1000 实机复核 student_a：打开预览表单即显示冲突警示、生成预览后确认按钮 `disabled=true`、提示“本周已有生效中的训练计划，不能重复确认或覆盖”，控制台异常 0；截图 `docs/evidence/plan-confirm-conflict-20270101.png`。未改后端接口/数据库/权限，未提交、未推送。

## 2027-01-02 00:25 学生端体质画像新增五维素质分布雷达画像（五角图，替代条形图）（未提交）

- 需求：用户要求把「身体素质分布画像」做成五角雷达图落到学生端「体质画像与情景模拟」页（`/student/growth/profile`），并明确「按这种五角图来做，不要条状图」；最终为 radar-only 形态。
- 新增 `frontend/src/utils/growthProfileChart.ts`（纯函数）：`buildDimensionScores`（维度得分 = 该维度已评分证据 `points` 均值，四舍五入 1 位；无已评分证据为 `null`）、`profileChartMode`（`'radar' | 'none'`）、`buildProfileRadarOption`（五维固定顺序 速度/爆发力/耐力/柔韧性/力量，轴名第二行写项目摘要或「未测」，`value` 保留 `null`，`max` 默认 100、超 100 取整到 10 的倍数，tooltip 未测显示「未测（不按 0 分计）」）、`buildProfileChartDescription`、`buildProfileChartTable`、`profileChartTitle`、`profileChartAriaLabel`。
- `frontend/src/components/EChart.vue`：按需引入并 `echarts.use` 注册 `RadarChart`（不整包引入，符合 FR-06 R10）。
- `frontend/src/views/student/StudentGrowthProfile.vue`：在「五个维度」区新增 `article.profile-chart`「素质分布画像」卡片（`EChart` 传 option/height/aria-label/aria-description/data-table/export-name；全维未测时 `StatePanel` 空态「暂无可绘制评分的维度」），新增 `dimensionScores`、`profileChartModeValue`、`profileChartOption`、`profileChartDescription`、`profileChartTable`、`profileChartExportName` computed。口径：仅展示，不参与总分/优势项/关注项排名；未测维度不按 0 分计（连线收至中心仅图形闭合），数据表标「未测」「—」。
- 并行会话同期把「五个维度」区整合为 `.profile-overview` 左右两栏（左 2 列维度卡、右画像卡，画布高 340px，画像长描述改仅读屏器可见）；本次改动保留对方布局未回退。
- 测试：新增 `frontend/src/utils/__tests__/growthProfileChart.test.ts`（14 项）、`frontend/src/views/__tests__/StudentGrowthProfile.test.ts`（3 项：部分已测→radar、五维齐全、全未测空态）；`frontend/src/views/__tests__/AdminAnalyticsExport.test.ts` 的 `vi.mock('echarts/charts')` 补 `RadarChart: vi.fn()`。定向 Vitest 3 文件 22/22 通过；全量 `npm test` 期间出现的 2 个失败文件（`StudentExtTraining.test.ts` 并发抖动、`XiaoXiAssistant.test.ts` 散步位置断言 flaky）均属并行会话范围且与本改动无关。
- 验证：`npm run typecheck` exit 0；`npm run build` exit 0；Edge headless 实机验收 `docs/evidence/growth-profile-radar-20270101/verify.mjs` **ALL_OK 15/15**（student_a 真实数据 2/5 维已测雷达、路由 mock 五维齐全雷达、全未测空态、数据表未测不补 0、无页面异常/控制台报错），产物 `report.json` + 4 张截图，说明见同目录 `README.md`。仅改前端展示层，未改后端接口/数据库/评分逻辑/依赖，未提交、未推送。

## 2027-01-02 00:22 训练指南接通周训练计划三步闭环（未提交）

- **需求**：已审核 FITT-VP 训练指南不再只预填关注项目/次数/时长，而是补齐「按指南一键生成计划草案 → 运动类型/强度区间/安全提示写入每次训练 → prescriptionId 来源全链路追溯」。
- **数据库**：新增 `backend/src/main/resources/db/migration/V30__growth_plan_prescription_link.sql`，只新增可空列与索引（不改 V1–V29）：`growth_plans.prescription_id / prescription_snapshot`、`plan_previews.prescription_id / prescription_snapshot`；文件头注明回滚 SQL（DROP INDEX/COLUMN）。迁移已通过 MySQL 测试库与开发库 Flyway 校验。
- **后端**：
  - `GrowthPlanService`：`PlanPreviewRequest` 支持可选 `prescriptionId`；经 `ExtTrainingService.getMine` 校验本人/已发布成绩归属、`state=APPROVED`、非 `HIGH`、草案非空、与当前测试成绩一致（失败 409 `PRESCRIPTION_NOT_APPROVED/PRESCRIPTION_HIGH_RISK/PRESCRIPTION_TEST_MISMATCH`）。仅传 `prescriptionId` 时可自动取指南首项 focus、`time.minutesHigh`、`frequency.sessionsPerWeek` 及默认可用星期（1 次周三、2 次周二四、3 次周一三五、4 次一二四六、5 次一二三五六、6 次周一至周六、7 次每天，默认 EVENING 19:00）。
  - 每次课次 DTO/快照新增 `prescriptionId, prescriptionGuide, prescriptionSafety[]`，并把「训练指南要点（运动类型+强度区间）」追加进 `description`、「训练指南安全提示」追加进 `stopTips`、`reason` 标注指南编号；`PlanPreviewResponse/PlanView/PlanHistoryItem/WeeklyResponse/ReviewView` 新增 `prescriptionId` 与只读 `prescriptionSource` 快照（不复述姓名学号）。
  - 确认时复验指南状态与 `lock_version`（预览后重新复核返回 409 `PRESCRIPTION_CHANGED`），落库 `growth_plans.prescription_id/prescription_snapshot` 与每条 `plan_sessions.template_snapshot`。
  - `WeeklyReviewBuilder`：关联指南时输出事实 `F_PRESCRIPTION_SOURCE` 与卡片 `CARD_PRESCRIPTION_SOURCE`（编号、复核教师、类型/强度/安全提示）；打卡 `LogResponse.session` 与周报 sessions 均带指南字段，学生周报与教师复查共用同一条来源卡。
- **前端**：
  - `frontend/src/utils/prescriptionPlanLink.ts`：新增 `defaultPrescriptionPlanDays(sessionsPerWeek)` 与 `PRESCRIPTION_PLAN_DEFAULT_SLOT='EVENING'`，`PrescriptionPlanPrefill` 增加 `days/slot`，更新顶部提示文案。
  - `StudentExtTraining.vue`：按钮文案改为「按指南一键生成计划草案」。
  - `StudentGrowthPlan.vue`：复验通过的处方在预填项目/次数/时长同时带入默认可用星期与晚上时段、默认场地 ANY，并直接自动调用一次 `previewPlan({..., prescriptionId})`；学生可修改条件重新预览（仍携带来源 ID）后再人工确认，不自动 confirm；计划头、预览结果、每次训练卡与打卡弹窗均展示指南要点/安全提示/来源编号；复核不通过或高风险仍拦截。
  - `frontend/src/api/growth.ts`：新增 `PrescriptionSourceView/PrescriptionTypeView` 及可选 `prescriptionId/prescriptionGuide/prescriptionSafety/prescriptionSource` 字段。
- **测试与验收**：
  - 新增 `PrescriptionPlanLinkIntegrationTest`（真实 MySQL 测试库）：验证 PENDING/HIGH 拦截、仅传 prescriptionId 一键预览（3 次/周一三五/19:00、指南写入 description/stopTips）、预览后指南更新 409 拒绝确认、确认落库列与快照、打卡/周报/教师复查均可追溯来源卡；通过。
  - 后端 `GrowthIntegrationTest,GrowthPlannerTest,WeeklyReviewTest,PrescriptionPlanLinkIntegrationTest` 全部通过；`WeeklyReviewTest` 新增来源卡单测。
  - 前端 `prescriptionPlanLink.test.ts`、`StudentGrowthPlan.test.ts`、`StudentExtTraining.test.ts` 3 个文件共 32 项全部通过（含自动预览+调整后仍带 prescriptionId 用例）；`npm run typecheck` exit 0；`npm run build` exit 0（2535 模块）。全量 Vitest 首次 1014/1015 通过，唯一失败为 `XiaoXiAssistant.test.ts` 自由高度散步时序断言：该用例在 WALK 状态开始后仅推进 300ms 即断言位移，而现行起步半程转身过渡会原地播放约 420ms；已将该用例两处起步等待改为 600ms 并补注释，复跑 `XiaoXiAssistant.test.ts` 95/95、全量 Vitest 108 文件 1017 项通过，typecheck exit 0。
  - 开发后端重新打包并重启（18080，Flyway v30）；真实登录 `student_a` 调用 `POST /api/v1/growth/me/plans/preview {"prescriptionId":2}` 返回 focus=run50、targetSessions=3、feasible=true、sessions=3，首课次带 prescriptionId=2、RPE 指南要点、安全提示，并写入 description/stopTips。
- **边界**：未改动旧迁移与既有模板/评分/权限逻辑，未提交、未推送；并行会话对 pet/场所等文件的改动保持原样。

## 2027-01-02 00:54 训练计划日期时间区间可编辑（精确到秒，前后端同校验）（未提交）

- **需求**：计划周起始/计划日期、预览可用时段、课次改期三处支持按年月日时分秒选择具体日期时间区间；范围校验全部前后端同步落地。
- **后端**：`PlanDtos.java` 新增 `AvailabilityWindow(startAt,endAt)`；`PlanPreviewRequest` 追加 `weekStart/availabilityWindows`、`RescheduleRequest` 追加 `startAt/endAt` 并保留旧构造兼容。`PlanPlanner.java` 新增 `TimeWindow`，精确区间排课保留秒、窗口过短产出 `WINDOW_TOO_SHORT`。`GrowthPlanService.java` 校验计划周必须为周一、当前周起 12 周内且不早于已生效计划周；可用区间 1–7 段、起止完整、15 分钟–12 小时、完全落在计划周内、开始不早于当前时间、按开始时间派生半天 slot（<12:00 MORNING / <18:00 AFTERNOON / 其余 EVENING）且同日同时段唯一、区间不重叠；改期精确区间须覆盖课次时长、≤12 小时、晚于当前时间、日期不晚于计划周+13，保存截到秒的 `startTime`。
- **兼容约束**：不新增迁移（沿用现有 `plan_sessions.slot` 与 `start_time TIME`），旧 `days/slot` 与 `newDate/slot` 请求路径和文案保持兼容。
- **前端**：`api/growth.ts`、`utils/growth.ts` 增加区间字段与 `formatLocalDateTime/parseLocalDateTime/toApiDateTime/addMinutesToDateTime`；`StudentGrowthPlan.vue` 预览表单改为「计划周起始 + 1–7 段 `datetimerange`（YYYY-MM-DD HH:mm:ss）」，默认周若本周已有生效计划自动跳到下周；改期弹窗改为带秒时间区间并显示当前起止与最早/最晚约束；冲突拦截按所选计划周判断并保留 409 错误与预览；课次卡/预览卡/日历展示开始–结束。
- **测试与实机验收**：后端 `GrowthPlannerTest,GrowthIntegrationTest` 通过（新增秒级区间预览/确认/改期与窗口过短用例）；前端定向 Vitest `StudentGrowthPlan.test.ts`+`growth.test.ts` 23/23 通过；`npm run typecheck`、`npm run build` 通过。后端已重打包并重启（18080，PID 54824）。Edge headless 1440×1000 实机验证 student_a：预览表单默认周起始 `2027-01-04`、两段 `2027-01-05/07 19:00:00–20:00:00`，真实 `POST /growth/me/plans/preview` 返回 200 且结果展示两节课次，改期弹窗预填 `2026-12-31 19:00:00–19:10:00`；控制台仅登录前鉴权 401（无功能报错）。截图：`docs/evidence/plan-datetime-preview-20270102.png`、`docs/evidence/plan-reschedule-datetime-20270102.png`。未修改数据库迁移，未提交、未推送。

## 2027-01-02 学生端「外出就餐」搜索框与忌口过敏原合并为左右工具栏（未提交）

- **需求**：将 `/student/growth/meals`「外出就餐」页顶部原先上下两张卡片（上方「我忌口的过敏原」勾选、下方搜索框 + 搜索按钮）改为同一张卡片左右布局：左侧搜索框与搜索按钮，右侧忌口过敏原勾选项，保持原有筛选、高亮提醒与页面风格。
- **实现**：`frontend/src/views/student/StudentGrowthMeals.vue` 合并为单个 `.hc-card.hc-card--padded.outside-toolbar` 容器，内部顺序为 `.outside-search`（输入框 + 「搜索」按钮）与 `.outside-avoid`（标题「过敏原」+ `el-checkbox-group.outside-avoid__group` 8 个过敏原 + 最右侧「清除已选」文字按钮）；采用 CSS Grid `grid-template-columns: minmax(260px, 0.82fr) minmax(0, 1.43fr)`，右侧以 `1px solid var(--color-border)` 竖线分隔，标题与胶囊过敏原芯片同排并垂直居中，胶囊采用 999px 圆角、1px 细描边，选中态与分类标签一致为浅松绿底 + 主色描边与文字，隐藏默认方形勾选框；「仅本次高亮提醒，不保存、不强制过滤」放入标题 title 提示；「清除已选」在无选中项时禁用、有选中项时主色可点，一键清空 `outsideAvoidAllergens` 并同步高亮；`@media (max-width: 960px)` 下自动堆叠为单列并改为顶部分隔线。未改接口、数据库、权限与原有高亮过滤逻辑。
- **测试**：`frontend/src/views/__tests__/StudentGrowthMeals.test.ts` 新增「外出就餐搜索与忌口过敏原合并为左右工具栏：左搜索、右过敏原」用例（容器存在且子节点顺序正确、标题文本为「过敏原」、输入框/按钮/复选框齐全、初始「清除已选」禁用，勾选两项后启用并点击可清空选中态），该文件 6/6 通过；`npm run typecheck`、`npm run build` 通过。
- **实机验收**：Edge headless 真实登录 `student_a` 访问 `/student/growth/meals`：1440×900 与 1280×720 下 `.outside-toolbar` 高 74px，搜索区与过敏原区同排左右排列（`search.right <= avoid.left`）且两者高度均为 32px、顶边对齐，8 个过敏原胶囊与「清除已选」均保持单行无溢出；勾选「花生」「含麸质谷物」后按钮变为主色可用，点击后选中数 2→0 且按钮恢复禁用；900×900 下自动上下堆叠，控制台/页面异常 0。截图归档：`docs/evidence/student-meals-toolbar-20270102/toolbar-1440x900.png`、`selected-1440x900.png`、`toolbar-1280x720.png`、`toolbar-900x900.png` 及对应 `full-*.png`。未改依赖，未提交、未推送。

## 2027-01-02 00:32 训练计划可用时间区间改为「周几 + 日期 + 时段 + 时间区间」组合选择器（未提交）

- **需求**：预览表单的可用日期时间区间不再是单纯的双日期时间范围，而是每段可选择周几（日期自动跳到计划周内对应日期，也可直接改日期）、选择早上/中午/晚上快捷时段，再通过时间区间选择器精确调整到秒。
- **前端实现**：`frontend/src/views/student/StudentGrowthPlan.vue` 每条 `.availability-window-row` 改为「周几 `el-select`」「日期 `el-date-picker`（限制在计划周内）」「早上/中午/晚上快捷按钮」「`el-time-picker is-range`（`HH:mm:ss`）」「删除」；选择周几调用 `setWindowWeekday`→`setWindowDate` 自动跳到 `weekStart + offset`；快捷时段预设 早上 08:00–09:00 / 中午 12:00–13:00 / 晚上 19:00–20:00，可继续用时间区间选择器改到秒；日期/周几双向同步；编辑区间会清空旧预览与错误；新增区间默认填入未占用星期与 19:00–20:00；提交后端仍拼接为完整 `YYYY-MM-DD HH:mm:ss` 起止，不变更接口/数据库/后端校验。
- **测试与验收**：`StudentGrowthPlan.test.ts` 新增用例覆盖周几切换自动跳日期、早上/中午快捷时段、秒级时间区间保留日期、日期反向同步周几；该文件 20/20 通过；`npm run typecheck` exit 0；`npm run build` exit 0（2535 模块）。Edge headless 1440×1000 真实登录 `student_a` 操作验证：默认周二 `2027-02-02 19:00:00–20:00:00`，切换周三后日期自动变 `2027-02-03` 且时间保持 19:00–20:00，点击「中午」后变为 `12:00:00–13:00:00`；截图 `docs/evidence/plan-schedule-builder-20270102.png`。仅登录前预检 401，无功能报错。未改依赖，未提交、未推送。

## 2027-01-02 体质画像五维映射对齐国标 2014 大学组（未提交）

- **需求**：体质画像页的耐力、力量等维度按《国家学生体质健康标准（2014年修订）》大学组完整评定；规则集 `GB_2014` 原本已齐备，但 V4 演示映射缺女子 `run800`/`situp` 且未纳入肺活量，导致女生完整国标成绩仍显示耐力/力量未测、肺活量不进入画像。
- **数据库**：新增 `backend/src/main/resources/db/migration/V31__growth_dimension_mapping_gb2014.sql`，仅新增 24 条 `dimension_mappings`（不改 V1–V30 与评分规则）：`UG1_M`～`UG4_M` 配置 `run1000`/`vital_capacity`→`ENDURANCE`（`LOWER`/`HIGHER`）与 `pullup`→`STRENGTH`；`UG1_F`～`UG4_F` 配置 `run800`/`vital_capacity`→`ENDURANCE` 与 `situp`→`STRENGTH`；保留 6 条 `*` 演示兜底映射。文件头含回滚 SQL。
- **后端**：`GrowthProfileService` 的 `effectiveMappings` 在维度存在当前分组专属映射时忽略该维度 `*` 兜底，避免异性项目计入 `configuredItems`（如女子耐力配置数固定为 2，不再混入 `run1000`）；同一维度（耐力=中长跑+肺活量）只构建一次维度，避免优势/关注项重复；多方向维度 `directionNote` 返回「按各项目分别判定」。`GrowthLabels` 增加 `MIXED` 方向标签并更新耐力维度说明（中长跑 1000/800 米 + 肺活量，肺活量仍按国标 15% 权重独立计入总分，画像均值仅展示）。
- **测试**：新增 `GrowthDimensionMappingIntegrationTest`（真实 MySQL 测试库）：男子 `UG1_M` 五维全部已测、耐力=1000 米+肺活量、力量=引体向上、优势/关注项无重复；女子 `UG3_F` 耐力=800 米+肺活量、力量=仰卧起坐且不串入 `run1000`/`pullup`；女子 `UG1_F` 缺肺活量时耐力为 `PARTIAL` 且 `configuredItems=2/measuredItems=1`。后端 `GrowthDimensionMappingIntegrationTest` 3/3、`GrowthIntegrationTest` 20/20、`NationalStandardIntegrationTest` 9/9 通过；前端 `StudentGrowthProfile.test.ts` + `growthProfileChart.test.ts` 17/17、`npm run build` 通过。
- **实机验收**：后端重打包并重启 18080（Flyway v31）；Edge headless 真实登录验证男女五维全部已测、卡片/雷达/数据表/等高布局正常，24/24 项通过、无控制台异常。截图与脚本：`docs/evidence/growth-dimension-mapping-gb2014-20270102/profile_gb_男_1680.png`、`profile_gb_女_1680.png`（完整页 `*_full.png`）、`verify.mjs`、`report.json`。验收用临时批次 `9901`、临时成绩 `9901/9902` 与临时 `student_b PROFILE` 同意已在验收后清理；并行会话创建的 `9902/9903` 批次/成绩未触碰。
## 2027-01-02 00:50 体质画像整页按国标 GB_2014 v1 评分（student_a 补全国标测试项，未提交）

- **需求**：`/student/growth/profile`「体质画像与情景模拟」整页按《国家学生体质健康标准（2014年修订）》大学组 `GB_2014 v1` 做数值评分并「补全测试项成绩」；用户澄清确认给 `student_a` 补 性别=男(MALE)/年级=大一(UG1)、画像页整页按国标。规则集复用 V11 既有 `GB_2014 v1`（8 组 1004 条；UG1_M 权重：BMI .15 / 肺活量 .15 / 50 米 .2 / 坐位体前屈 .1 / 立定跳远 .1 / 引体向上 .1 / 1000 米 .2）。
- **数据补全（真实后端 API，无 SQL 直插、无迁移）**：admin 维护 user 4 为 MALE/UG1；teacher1 建国标正式批次 **9902**「2026 年秋季学期体质健康测试（国家学生体质健康标准）」（class 1，2026-2027 学年第一学期，ruleSetId=2）；建 test **9903**（rev 1，自动分组 UG1_M），录入 身高 175 cm / 体重 68 kg（派生 BMI 22.2→100）、肺活量 4100 mL→76、50 米跑 8.0 s→70（沿用旧模拟体测原始值）、坐位体前屈 15.2 cm→76、立定跳远 205 cm→50（同上沿用）、引体向上 12 次→68、1000 米跑 240 s→72 → 评分 → 报告（report 5 COMPLETED）→ teacher1 复核 → 发布：**总分 74.2 及格**（PUBLISHED，revision 1）。
- **代码修复**：`backend/src/main/java/com/healthcheck/growth/service/GrowthProfileService.java` 的 `buildProfile` 增加 `Set<String> builtDimensionCodes` 去重 —— V31 起同一维度可对应多条映射（男 ENDURANCE = 1000 米跑 + 肺活量），原循环对同维度重复 `buildDimension` 并把证据重复加入 `allEvidence`，导致「相对优势项目」肺活量出现两次；修复后同一维度只构建一次（维度内多证据全部保留）。修复随并行会话 00:40:31 重打包重启的 jar 生效（PID 46832）。
- **画像页结果（实机）**：摘要行「2026-2027 学年第一学期 · 分组 UG1_M · 修订 1 · 规则 GB_2014 v1」、体测总分 74.2 分、`demo=false` 无 DEMO 徽标；五维全部「已测」：速度 70（50 米跑）、爆发力 50（立定跳远）、耐力 74（1000 米跑 72 + 肺活量 76 均值）、柔韧性 76（坐位体前屈）、力量 68（引体向上）；身体形态 BMI 100 单列；雷达为完整五角（无「未测」轴）；相对优势 = 肺活量 + 坐位体前屈，可关注薄弱 = 立定跳远；对比区 `baselineComparable=false` 显示空态（旧 DEMO_2024 成绩规则/分组/项目定义不同不可比，下拉仍可切回回看）；情景模拟 50 米 8.0→7.9 秒：项目得分 70→72，总分 74.2→74.6（+0.4，`persisted=false` 不写回）。
- **验证**：`node docs/evidence/growth-profile-gb2014-20270102/verify.mjs`（真实登录 + 真实接口）**ALL_OK 24/24**（权重合计 1.00、Σ加权贡献 = 总分 74.2、五维 MEASURED、各项目得分与命中区间、优势/薄弱去重、模拟不写回等）；并行会话以当前源码运行 `-Dtest=GrowthDimensionMappingIntegrationTest,GrowthIntegrationTest test` → 3/3 + 20/20 通过（前者断言 `strengthItems` 去重、`focusCandidates`）；Edge headless 1440×1000 实机整页 / 雷达卡 / 数据表截图，`consoleErrors=[]`（排除登录前 401）。
- **证据**：`docs/evidence/growth-profile-gb2014-20270102/`（`verify.mjs`、`report.json`、`shot.mjs`、`seed-gb-test.mjs`、`profile-response.json`、`simulate-run50-7.9.json`、`profile-gb-full.png`、`profile-gb-radar-card.png`、`profile-gb-data-table.png`、`README.md`）；上一轮 `growth-profile-radar-20270101/README.md` 顶部补数据变更说明（该目录为 2027-01-01 DEMO 数据状态存档）。
- **边界**：未改前端、评分引擎、规则表、Flyway 迁移（V1–V31）、权限；DEMO 规则集与旧批次（batch 1/2）、旧测试（test 1/2/5）保留；`student_b`～`student_e` 未维护性别/年级仍显示各自 DEMO 口径画像；未提交、未推送。

## 2027-01-02 00:52 训练计划多周保留：新生成未来周计划不再顶替本周/旧计划（未提交）

- **问题定位**：`growth_plans` 实际按周新增保留（库中同时存在 `2026-12-28` / `2027-01-04` / `2027-01-25` 三份 ACTIVE），但 `GET /growth/me/plans/current` 原来直接取 `findEffectiveByStudent` 按 `week_start DESC` 的第一条（即最远未来周），导致新生成 `2027-01-25` 计划后主卡片显示新计划、看似把旧的覆盖；前端历史表只有展示没有查看入口，旧计划无法切回查看。
- **后端**：`GrowthPlanService.current(student, planId)` 新增可选 `planId` 精确查看（校验归属，他人 403 `PLAN_FORBIDDEN`、不存在 404 `PLAN_NOT_FOUND`）；默认选择顺序改为「本周生效计划 → 最近未来周生效计划 → 最近历史周生效计划 → 最新历史记录」，不再被更远未来周计划抢走默认展示。`GrowthStudentController#current` 接收 `?planId=`（旧无参调用兼容）。
- **前端**：`api/growth.ts#getCurrentPlan(planId?)` 支持传 `planId`；`StudentGrowthPlan.vue` 增加 `viewingPlanId` 状态，历史记录表新增「操作/查看」列可载入任一计划详情；顶部标题按所选计划显示「本周计划 / 未来周计划 / 历史计划」；确认新计划后仍立即展示新计划并可在历史表切回旧计划，刷新页面默认回到本周计划。
- **测试**：后端 `GrowthIntegrationTest` 通过（新增断言：默认返回本周 ACTIVE 计划、`?planId=` 返回未来周新计划、跨学生 403、不存在 404）；前端 `StudentGrowthPlan.test.ts` **21/21 通过**（新增多周保留与历史查看用例）；`npm run typecheck`、`npm run build` 通过；后端已重新打包并重启（PID 14140，18080）。
- **实机验收**：Edge headless 1440×1000 登录 `student_a`：默认主卡片显示「本周计划 · 周起始 2026-12-28」；历史表显示 2027-01-25/2027-01-04/2026-12-28 三份执行中计划（均带查看按钮）；点击 2027-01-25 查看后主卡片切换为「未来周计划 · 周起始 2027-01-25」并展示 2027-01-26/28 课次，再点 2026-12-28 查看可切回本周计划，旧计划未丢失；截图 `docs/evidence/plan-multi-week-current-20270102.png`、`docs/evidence/plan-multi-week-selected-20270102.png`。未改数据库迁移，未提交、未推送。

## 2027-01-02 体质画像左侧最后一张维度卡跨列撑满（未提交）

- **需求**：左侧五维卡片两列排布时，最后一张「力量」卡只占左半列、底部右侧留空，需要撑满整个左侧容器。
- **实现**：`frontend/src/views/student/StudentGrowthProfile.vue` 恢复 `.dim-grid > .dim-card:last-child:nth-child(odd) { grid-column: 1 / -1; }`，使第 5 张维度卡跨两列；右侧雷达卡片继续通过 `.profile-overview { align-items: stretch }` 与左侧等高。
- **验收**：Edge headless 真实登录 `student_a`（1680×1180）实测 `.dim-grid` 宽 735px，最后一张「力量」卡 x=328、宽 735px、`grid-column: 1 / -1`，与左侧容器左右完全对齐；右栏雷达卡片高 488px 与左侧等高；无控制台异常。截图 `docs/evidence/growth-dimension-mapping-gb2014-20270102/profile_last_card_span.png`。
- **测试**：`StudentGrowthProfile.test.ts` + `growthProfileChart.test.ts` 18/18 通过，`npm run build` 通过；未提交、未推送。

## 2027-01-02 00:52 体质画像五维卡片评分依据与数值区统一（未提交）

- **需求**：五维卡片红框中的定义/方向正文改为「评分依据」，与页面说明同风格并放在「已测」标签下方；力量卡片撑满容器；数值区对齐方式保持不变，多项数据行不压缩、不变形。
- **修改**：`frontend/src/views/student/StudentGrowthProfile.vue`
  - 新增 `dimensionBasis(d)` 合并 `definitionNote` 与 `directionNote`；卡片头部改为 `dim-card__title + dim-card__aside`，`el-tag` 下方放 `PageHelpTip label="评分依据"`（与「维度说明/画像口径」同组件同款问号图标+下划线文字），移出卡片正文的 `dim-card__def/dim-card__dir` 段落。
  - 保留 `.dim-grid > .dim-card:last-child:nth-child(odd) { grid-column: 1 / -1 }`，力量卡撑满容器；前四张按两列平行，`<=1280px` 仍用固定两列（避免原 `auto-fit minmax(220px,1fr)` 压成 5 列窄卡导致项目名截断），`<=640px` 单列。
  - `.dim-item` 保持原 flex 对齐方式不变（名称居左、`strong { margin-left:auto }` 数值靠右、`em` 固定 `min-width:52px` 右对齐得分）；补充 `min-height:36px`、`flex-shrink:0`、`white-space:nowrap`、`tabular-nums` 与名称单行省略，多项目/单项目行高一致且不挤压换行。
  - 多项目数值行保持统一背景块与 6px 间距，力量卡撑满后其数值区随容器展宽，所有列仍按原对齐规则排布。
- **测试**：`frontend/src/views/__tests__/StudentGrowthProfile.test.ts` 新增用例（评分依据位于已测下方且与 PageHelpTip 同款、正文不再出现 def/dir、耐力两项数值行三列文本完整），4/4 通过；`npm run typecheck` exit 0；`npm run build` exit 0（2535 modules）。
- **实机验证**：Edge headless 真实登录 `student_a`（1680×1180）确认力量卡撑满容器（652px）、前四卡两列平行、评分依据在标签下方、悬停提示显示「定义 + 方向」、无控制台错误；响应式 1440/1280/1024/768/390 宽度下所有 `.dim-item` 均无横向/纵向溢出、无页面横向滚动。截图：`docs/evidence/growth-profile-basis-20270102/profile-card-layout-1680.png`、`profile-card-layout-full.png`。
## 2027-01-02 体质画像维度卡底部说明文字沉底对齐（未提交）

- **需求**：维度卡片底部的「配置的 N 个项目均有测量依据。」说明容器需贴在卡片底部，避免同行卡片被拉伸后说明悬在内容下方、底部留白。
- **实现**：`frontend/src/views/student/StudentGrowthProfile.vue` 为 `.dim-card__note` 增加 `margin-top: auto`（`.dim-card` 已为纵向 flex），说明文字自动沉底。
- **验收与测试**：Edge headless 真实登录 `student_a` 实测同行「耐力」「柔韧性」两张卡片底部说明底边对齐，全部 5 张卡说明距卡片底边均在 16px 内；`StudentGrowthProfile.test.ts` + `growthProfileChart.test.ts` 18/18 通过，`npm run build` 通过。截图 `docs/evidence/growth-dimension-mapping-gb2014-20270102/profile_note_bottom.png`；未提交、未推送。

## 2027-01-02 00:58 训练课次卡片改为「查看详情」弹窗展示长文本（未提交）

- **需求**：训练课次卡片不再内联铺开长说明与可折叠动作细节，新增「查看详情」按钮，用窗口展示不方便在卡片中展开的内容。
- **实现**：`frontend/src/views/student/StudentGrowthPlan.vue` 新增 `sessionDetailDialog` / `sessionDetailSession` / `openSessionDetail(s)`；课次卡片移除内联「为什么安排它 / 训练内容 / 训练指南 / 动作说明 details / 打卡反馈」，仅保留时间、状态、标题模板与时长强度场地器材摘要 + 操作按钮 + 始终可见的「查看详情」按钮（已取消/不可操作课次也可查看）；新增 `el-dialog` 课次详情弹窗，展示课次安排、为什么安排它、训练内容、动作说明/热身/放松/停止提示、训练指南与安全提示、打卡反馈；新增 `.session-detail*` 样式。
- **测试与验收**：`StudentGrowthPlan.test.ts` **22/22 通过**（新增课次详情弹窗用例，断言卡片无内联 `.session-card__detail/.session-card__why`、点击后弹窗包含完整动作说明/热身/放松/停止提示）；`npm run typecheck`、`npm run build` 通过。Edge headless 1440×1000 实机验证：卡片内联详情数为 0，点击已取消课次「查看详情」弹出「课次详情 · 起跑反应练习」，包含全部动作说明与停止提示；截图 `docs/evidence/plan-session-detail-dialog-20270102.png`。仅登录前 401，无功能报错。未改后端/数据库，未提交、未推送。

## 2027-01-02 身体形态卡片补入身高、体重数值（未提交）

- **需求**：学生端「体质画像与情景模拟」页 `/student/growth/profile` 的「身体形态」卡片原先只展示评分项 BMI，需要将本次体测的身高、体重原始值一并填入展示。
- **实现**：`frontend/src/views/student/StudentGrowthProfile.vue` 在 `loadProfile()` 成功后调用 `getMyTest(profile.testId)` 读取本次已发布体测的原始结果，提取 `height`（身高）与 `weight`（体重）两项，按「身高 → 体重 → BMI」顺序在身体形态卡片中以与维度项目一致的 `.dim-item` 行样式展示；读取失败或历史记录无体征项时静默跳过，不阻塞画像主体。未改后端接口/数据库。
- **测试与验收**：`StudentGrowthProfile.test.ts` 新增用例断言 `getMyTest(2)` 调用与三行文本 `['身高','175 cm']`、`['体重','68 kg']`、`['BMI','22.2 kg/m²','100.0 分']`，该文件 **5/5 通过**；`npm run typecheck`、`npm run build` 通过。Edge headless 真实登录 `student_a` 实测身体形态卡片显示「身高 175 cm / 体重 68 kg / BMI 22.2 kg/m² 100.0 分」，页面异常 0；截图 `docs/evidence/profile-body-shape-20270102.png`、`docs/evidence/profile-body-shape-viewport-20270102.png`。未修改其他页面，未提交、未推送。

## 2027-01-02 学生主页单项得分长描述收为「查看详情」上层浮层（未提交）

- **需求**：学生主页 `/student` 的「单项得分一览」图表下方长段可访问描述文本改为「查看详情」入口，点击后用上层浮窗展示完整内容，展开不改变原图表容器高度和页面布局。
- **实现**：`frontend/src/components/EChart.vue` 新增 `descriptionCollapsible?: boolean`（默认 `false`，不影响其他页面默认可见描述），折叠模式保留 `.echart__sr-only` 供 `aria-describedby` 读屏，可见区域仅显示「查看详情」按钮，使用 `el-popover`（`placement="bottom-start"`、`:width="560"`、`trigger="click"`、popper 挂到 body）展示 `.echart__description-popover`（最大高度 320px、纵向滚动）；`frontend/src/views/student/StudentHome.vue`「单项得分一览」的 `EChart` 传入 `description-collapsible`；补充 `.echart__description-toggle` / `.echart__description-popover` / `.echart-desc-popover` 样式。
- **测试与验收**：`EChart.test.ts` 新增折叠模式用例（浮层初始隐藏、点击后展示完整描述），`StudentHome.test.ts` 桩组件声明 `descriptionCollapsible: Boolean` 并断言传入为 `true`，两文件 **16/16 通过**；`npm run typecheck`、`npm run build` 通过（2536 modules）。Edge headless 真实登录 `student_a`（1440×1000）：卡片内默认可见长描述数量为 0，存在 1 个「查看详情」按钮；点击后浮层展示 556 字完整描述，点击前后 `.chart-card` 高度均为 `512.09px`；截图 `docs/evidence/student-home-chart-detail-popover-20270102.png`。仅登录前 401，无功能报错。未改后端/数据库，未提交、未推送。

## 2027-01-02 身体形态卡片去除重复标题与黄色辅助说明（未提交）

- **需求**：体质画像与情景模拟页身体形态区域重复出现两个「身体形态」标题，且身高体重辅助说明黄色底框冗余；删除黄框，按其余维度评分卡格式统一，仅保留一个标题并让末尾说明字段沉底。
- **实现**：`frontend/src/views/student/StudentGrowthProfile.vue` 移除 `bodyBasisHint()` 与 `.body-col__basis` 黄色说明框及未使用的 `fixed` / `formatWeightPercent` 导入；身体形态卡片去掉外层重复 `section-head` 标题，改为与五维卡片一致的 `dim-card__head`（`BODY` + 单次「身体形态」标题 + 状态标签 + 「评分依据」`PageHelpTip`）；`.body-col` 改为纵向 flex，最后一个 `.body-col__dim` 撑满剩余高度，`.dim-card__note` 保持 `margin-top: auto` 贴卡片底部。
- **测试与验收**：`StudentGrowthProfile.test.ts` 更新用例断言身体形态只有一个 `h3`、`BODY` 编码、「已测」标签与「评分依据」提示、无黄色 `.body-col__basis` 且保留末尾说明，该文件 **6/6 通过**；`npm run typecheck`、`npm run build` 通过。Edge headless 真实登录 `student_a`（1440×1100）实测：身体形态标题仅 1 个、黄色辅助说明 0 个、末尾说明距卡片底边 21px（卡片内边距），无功能报错；截图 `docs/evidence/profile-body-note-bottom-20270102.png`。未改后端/数据库，未提交、未推送。

## 2027-01-02 单项得分 BMI 悬浮窗补显身高、体重来源（未提交）

- **需求**：学生主页「单项得分一览」的 BMI 柱条悬浮窗仅显示 22.2 kg/m² 原始值与得分，希望在悬浮窗内直接看到该 BMI 所依据的身高、体重。
- **实现**：`frontend/src/views/student/StudentHome.vue` 新增 `derivedComponentLines(item)`，从派生指标的 `components` 反查 `detail.results` 中的辅助录入项原始值，按「身高 → 体重」优先顺序在 tooltip 的原始值下方输出「身高：175.0 cm」「体重：68.0 kg」；仅派生指标显示，不改变其他项目悬浮窗。
- **测试与验收**：`StudentHome.test.ts` 补充断言 BMI tooltip 含身高/体重且身高在前、普通项目不含这两行，7/7 通过；`npm run typecheck`、`npm run build` 通过。Edge headless 真实登录 `student_a` 悬停 BMI 柱条，悬浮窗显示「原始值：22.2 kg/m² / 身高：175.0 cm / 体重：68.0 kg / 得分：100.0 分…」；截图 `docs/evidence/student-home-bmi-tooltip-20270102.png`。未改后端/数据库，未提交、未推送。

## 2027-01-02 学生主页删除辅助录入项横条并统一主卡两列高度（未提交）

- **需求**：删除「单项得分一览」卡片底部的黄色「辅助录入项」提示横条，并确保右侧图表卡片与左侧体测总分卡容器高度一致。
- **实现**：`frontend/src/views/student/StudentHome.vue` 删除 `.chart-card__aux` 模板块、未再使用的 `auxiliaryCalcNote` 计算属性与对应 CSS；保留 BMI 悬浮窗内的身高/体重来源、图表页脚「辅助项 2 项」以及下方单项拆解中的辅助项说明；`.hero-grid` 由 `align-items: start` 改为 `align-items: stretch`，两列卡片同顶同底，底部 footer 依赖 `margin-top: auto` 贴底对齐。
- **测试与验收**：`StudentHome.test.ts` 更新断言图表卡内无辅助录入横条且不渲染旧文案，仍保留辅助项计数与拆分说明，7/7 通过；`npm run typecheck`、`npm run build` 通过。Edge headless 真实登录 `student_a`（1440×1000）实测 `.hero-card` 与 `.chart-card` 高度均为 `480.02px`、顶边/底边完全对齐；截图 `docs/evidence/student-home-hero-equal-height-20270102.png`。未改后端/数据库，未提交、未推送。

## 2027-01-02 身高体重改为 BMI 辅助录入项展示并说明权重来源（未提交）

- **原因**：GB_2014 v1 下身高、体重只是计算 BMI 的辅助录入原料，`points/weight/contribution` 均为空，实际计分由 BMI 承担（100 分、15% 权重、贡献 15.0000）。旧展示把所有空分项目一律当成「待评分 / 未测」，导致教师端拆解显示「待评分 / — / —」，学生主页把身高、体重画成「（未测）」并计入未测项。
- **实现**：新增 `frontend/src/utils/scoreAuxiliary.ts`，从 `ScoreItemView.derived` 与 `components` 推导辅助录入项；`frontend/src/components/ScoreBreakdown.vue` 对身高、体重标「辅助录入项」和「用于计算 BMI」，命中区间列改「计入 BMI」、得分列显示「不单独计分」，顶部说明条给出 BMI 100.0 分、15% 权重与 15.0000 加权贡献；`frontend/src/views/student/StudentHome.vue` 将辅助项从得分柱状图、未测计数和「评分项目」分母中剔除，页脚显示「已评分 7/7 项 · 辅助项 2 项」，数据表图注、长描述同步说明辅助项，真实缺测仍保留「未测」且不补 0。
- **测试与验收**：新增 `scoreAuxiliary.test.ts`，补充 `ScoreBreakdown.test.ts`、`StudentHome.test.ts` 用例；相关 4 文件 20/20 通过，`npx vue-tsc --noEmit` 与 `npm run build` 通过；Edge headless 真实登录 `student_a` 实测 1440 宽无横向溢出，拆解区说明条为「身高、体重仅作为计算 BMI 的辅助录入项，不单独计分；BMI 得 100.0 分，按 15% 权重计入总分（加权贡献 15.0000 分）」，身高、体重两行标辅助录入项且不再显示待评分；截图 `docs/evidence/height-weight-aux-20270102/`。未改后端、数据库与 GB_2014 计分规则，未提交、未推送。

## 2027-01-02 单项得分明细默认展示 5 条并内部滚动（未提交）

- **需求**：学生主页「成绩下钻 · 单项得分与薄弱项」明细列表只完整展示前 5 条，其余项目隐藏并通过滚动条滚动查看。
- **实现**：`frontend/src/components/ScoreBreakdown.vue` 将 `.score-row` 列表包入 `.score-table__body`（表头保持固定），通过 `SCORE_VISIBLE_ROWS = 5` 与 `measureScoreRows()` 按前 5 行真实高度设置 `maxHeight`；超过 5 条时启用 `.score-table__body--scroll`（`overflow-y: auto`、细滚动条样式、`tabindex=0` 与滚动区域说明），监听 props 变化、窗口尺寸变化、ResizeObserver 与 `details` 展开事件重新测量；5 条及以内不启用滚动。
- **测试与验收**：`ScoreBreakdown.test.ts` 新增用例断言 7 条时渲染滚动容器与全部行、5 条时不启用，4/4 通过；`npm run typecheck`、`npm run build` 通过。Edge headless 真实登录 `student_a`（1440×1000）实测共 9 行，容器高度 `868.61px`（clientHeight 869 / scrollHeight 1561），第 5 行底边与第 6 行顶边同界、第 6 行起隐藏，滚动后第 9 行「1000 米跑」完整可见，截图 `docs/evidence/student-home-score-scroll-20270102.png`、`docs/evidence/student-home-score-scroll-end-20270102.png`。未改后端/数据库，未提交、未推送。

## 2027-01-02 训练计划「查看预览条件」按钮保持显示并定位到预览表单（未提交）

- **需求**：计划存在且可编辑时，点击「查看预览条件」按钮后按钮消失，操作不明确；改为点击后按钮保留并显示灰色激活态，同时滚动跳转到预览条件表单。
- **实现**：`frontend/src/views/student/StudentGrowthPlan.vue` 移除按钮的 `!showPreviewForm` 条件，新增 `.preview-conditions-btn--active` 灰色激活样式（`aria-pressed` 同步），新增 `showPreviewConditions()` 在展开后 `nextTick` 调用 `scrollIntoView({ behavior: 'smooth', block: 'start' })` 定位到带 `previewSectionRef` 的 `.preview-block`（`scroll-margin-top: 88px` 避开固定顶栏）；点击「收起」后按钮保留并恢复普通样式。未改后端与其他页面。
- **测试与验收**：`StudentGrowthPlan.test.ts` 新增用例验证点击后按钮仍存在、激活类与 `aria-pressed=true`、滚动目标为 `.preview-block`、再次点击仍保留并重新定位、收起后恢复，文件 **23/23 通过**；`npx vue-tsc --noEmit` 与 `npm run build` 通过。Edge headless 真实登录 `student_a` 实测点击前透明底，点击后按钮仍存在且背景变为 `rgb(242, 245, 244)`、文字 `rgb(92, 99, 96)`、`aria-pressed=true`，预览表单顶边定位到视口 88px 处可见，无控制台错误；截图 `docs/evidence/preview-conditions-20270102/preview-conditions-after-click.png`。未提交、未推送。

## 2027-01-02 「项目编码」由内联展开改为下拉浮窗（未提交）

- **需求**：单项得分明细里点击「项目编码」原本以内联 `<details>` 展开编码，会把当前行撑高、打乱 5 条固定高度与滚动区域；改为点击后弹出下拉浮窗展示编码，不改行高。
- **实现**：`frontend/src/components/ScoreBreakdown.vue` 引入 `ElPopover` 替换 `<details>`，每行「项目编码」改为带下拉小三角的按钮触发器（`aria-haspopup="dialog"` 与含项目名/编码的 `aria-label`），浮窗 `placement="bottom-start"`、`trigger="click"` 展示「项目名 · 项目编码」与等宽编码值，点击外部自动关闭；新增 `.score-row__code-trigger`、`.score-row__code-caret`、`.score-row__code-pop*` 与浮窗样式；移除已无用的 `@toggle.capture` 监听。
- **测试与验收**：`ScoreBreakdown.test.ts` 更新 BMI 行定位并断言不存在 `details`、存在项目编码触发器及可访问标签，4/4 通过；`npm run typecheck`、`npm run build` 通过。Edge headless 真实登录 `student_a` 点击第一条「项目编码」，浮窗显示「50 米跑 · 项目编码 / run50」，弹出前后首行高度均 `175.64px`、列表容器高 `869px`、scrollHeight `1561` 不变，点击空白处关闭；截图 `docs/evidence/student-home-score-code-popover-20270102.png`。未改后端/数据库，未提交、未推送。

## 2027-01-02 身体形态末尾说明对齐其余评分格式（未提交）

- **需求**：身体形态已测卡片的末尾说明参考其余维度卡片，仅保留统一短句，不再附带重复的「身体形态单列展示，不参与优势/短板排名。」。
- **实现**：`backend/src/main/java/com/healthcheck/growth/service/GrowthProfileService.java` 仅在身体形态非已测状态保留单列说明后缀，已测状态返回标准「配置的 N 个项目均有测量依据。」；同步清理 `buildDimension` 不再需要的 `body` 参数；前端模板与样式不变。
- **测试与验收**：`GrowthDimensionMappingIntegrationTest` + `GrowthIntegrationTest` 通过；后端已重新打包并重启；`StudentGrowthProfile.test.ts` 6/6 通过、`npm run typecheck` 通过；Edge headless 真实登录 `student_a` 实测身体形态标题仅 1 个、末尾说明为「配置的 1 个项目均有测量依据。」、无黄色说明框、说明距卡片底边 21px；截图 `docs/evidence/profile-body-note-bottom-20270102.png`。未提交、未推送。

## 2027-01-02 单项得分图表底部「查看详情」与数据表入口同行左右排布（未提交）

- **需求**：学生主页「单项得分一览」卡片底部，「查看详情」左侧增加下拉箭头，并把「查看数据表」入口移到同一行右侧。
- **实现**：frontend/src/components/EChart.vue 引入 ArrowDown 图标并在折叠模式「查看详情」按钮文字左侧渲染 .echart__desc-arrow；根节点在 descriptionCollapsible && hasDescription 时增加 .echart--collapsible 类，用两列网格将 .echart__description-toggle 固定左列、.echart__table-panel 固定右列并横向右对齐（仅作用于折叠描述模式，其他页面与体质画像非折叠模式不受影响）。
- **测试与验收**：EChart.test.ts 增加折叠模式根类与下拉箭头断言，10/10 通过；npm run build 通过。Edge headless 真实登录 student_a（1680×1180）实测：「查看详情」位于卡片左边缘、带下拉箭头；「查看数据表」位于卡片右边缘，两按钮同行中心线 y 均为 611、高 28px、无重叠；点击「查看详情」浮层可见、点击「查看数据表」右侧抽屉可见；截图 docs/evidence/student-home-chart-footer-20270102.png。未改后端/数据库，未提交、未推送。

## 2027-01-02 「查看预览条件」按钮支持再次点击收起（未提交）

- **需求**：在灰色激活态下再次点击同一「查看预览条件」按钮时，应收起预览条件区域，按钮保留并恢复普通样式。
- **实现**：`frontend/src/views/student/StudentGrowthPlan.vue` 将 `showPreviewConditions()` 改为 `togglePreviewConditions()`：已展开时置 `showPreviewForm=false` 直接收起；未展开时展开并在 `nextTick` 后滚动定位 `.preview-block`。模板按钮改为绑定该切换函数，`aria-pressed` 与 `.preview-conditions-btn--active` 随展开状态同步；预览表单内「收起」按钮行为保持不变。
- **测试与验收**：`StudentGrowthPlan.test.ts` 更新用例覆盖「展开并定位 → 再次点击顶部按钮收起且按钮保留/恢复普通样式 → 再次点击重新展开定位 → 表单内收起按钮生效」，文件 **23/23 通过**；`npx vue-tsc --noEmit` 与 `npm run build` 通过。Edge headless 真实登录 `student_a` 实测第二次点击后按钮仍存在、`aria-pressed=false`、无激活类且 `.preview-block` 已移除，无控制台错误；截图 `docs/evidence/preview-conditions-20270102/preview-conditions-after-click.png`、`preview-conditions-after-second-click.png`。未提交、未推送。

## 2027-01-02 图表操作按钮风格全局统一（未提交）

- **需求**：学生主页图表底部「查看详情」「查看数据表」按钮与体质画像页等图表按钮尺寸、字号、颜色风格不一致，统一为全站同一套按钮规范。
- **实现**：`frontend/src/components/EChart.vue` 将操作按钮统一定义为站内 Element Plus 风格：高 32px、字号 14px、左右内边距 15px、圆角 8px；「查看详情」「导出 PNG」为描边次按钮（透明底 + 主文字色），「查看数据表」为主操作主题绿实心按钮且箭头置右，补充键盘焦点描边；同时把 `.echart__actions` 设为行内 flex。移除 `frontend/src/views/student/StudentGrowthProfile.vue` 中重复的按钮样式覆盖，仅保留画像图表面板布局。
- **测试与验收**：`EChart.test.ts`、`StudentHome.test.ts`、`StudentGrowthProfile.test.ts`、`AdminAnalyticsExport.test.ts` 共 **28/28 通过**；`npm run typecheck`、`npm run build` 通过。Edge headless 实测学生主页与体质画像页对应按钮计算样式完全一致（32px 高、14px 字号、15px 左右内边距、8px 圆角；数据表按钮主题绿底白字、图标置右）；截图 `docs/evidence/echart-buttons-unified-20270102.png`。未提交、未推送。

## 2027-01-02 修复选择 BMI 训练目标时报「暂无已审核启用的训练模板」（未提交）

- **成因**：`V4__growth_seed.sql` 只初始化了 `run50` 与 `jump` 两个目标的运动模板；`bmi` 虽然属于国标计分项并出现在训练计划的关注项目选项中，但 `exercise_templates` 里没有 `target_item_code='bmi'` 的 `ENABLED` 记录，`GrowthPlanService.preview` 的模板探测直接抛出 `FOCUS_UNSUPPORTED`。
- **实现**：新增 Flyway 迁移 `backend/src/main/resources/db/migration/V32__bmi_weight_management_templates.sql`（不改 V1–V31、不改评分规则与历史计划），新增 5 条 `bmi` / `BODY` 的已审核启用演示模板（`created_by=admin`、`reviewed_by=teacher1`，均无需器材）：`BMI_BRISK_WALK`（快走有氧基础，TRACK，15 分钟，RPE 3–5，恢复 12h）、`BMI_WALK_JOG`（走跑交替有氧，TRACK，18 分钟，RPE 4–6，恢复 24h）、`BMI_LOW_IMPACT_CIRCUIT`（全身低冲击循环，ANY，18 分钟，RPE 4–6，恢复 24h）、`BMI_INDOOR_STEP`（室内踏步有氧，DORM，12 分钟，RPE 3–5，恢复 12h）、`BMI_TREADMILL_WALK`（跑步机坡度快走，GYM，20 分钟，RPE 5–7，恢复 24h）；文案以中低强度有氧/低冲击自重练习为主，强调配合均衡饮食与充足睡眠、不节食、不承诺快速减重，含安全停止提示，文件头含回滚 SQL。同步更新 `docs/database.md` 模板统计为 17 条。
- **验证**：重新打包并重启开发后端（PID 16372，日志 `.runtime/dev-backend-18080-20270102-bmi.log`），Flyway 校验 32 个迁移并成功迁移到 v32；管理员接口确认 `bmi / ENABLED` 共 5 条。Edge headless 真实登录 `student_a` 在「训练计划与打卡」选择关注项目 BMI、计划周 2027-02-01、田径场、20 分钟上限、每周 2 次，成功生成预览并返回「可以确认」：排入 2027-02-02 快走有氧基础（`BMI_BRISK_WALK`）与 2027-02-04 走跑交替有氧（`BMI_WALK_JOG`），不再出现 `FOCUS_UNSUPPORTED`；截图 `docs/evidence/student-plan-bmi-20270102.png`。未提交、未推送。

## 2027-01-02 学生主页图表操作按钮下沉减少下方留白（未提交）

- **需求**：学生主页「单项得分一览」底部「查看详情 / 查看数据表」按钮下方留白过多，将两按钮下沉至页脚上方。
- **实现**：`frontend/src/views/student/StudentHome.vue` 为 `.chart-card :deep(.echart)` 增加 `flex: 1 1 auto; padding-bottom: 8px;`，并为 `.echart--collapsible` 设置 `grid-template-rows: auto 1fr; align-items: end;`，让图表画布占上部、操作行贴齐图表区底部，保留与页脚的 8px 间距；卡片高度与按钮样式不变。
- **测试与验收**：`EChart.test.ts`、`StudentHome.test.ts` 共 **17/17 通过**；`npm run typecheck`、`npm run build` 通过。Edge headless 真实登录 `student_a` 实测卡片高度仍为 `480.02px`，两按钮底边均位于页脚上方 `8px`，无新增功能报错；截图 `docs/evidence/student-home-chart-actions-bottom-20270102.png`。未改后端/数据库，未提交、未推送。

## 2027-01-02 身高体重收纳进 BMI 行并按展开按钮查看（未提交）

- **需求**：单项得分明细中，身高、体重不再单独占两条主列表行，收纳到对应的 BMI 派生指标中，点击 BMI 行的展开按钮后才显示；再次点击收起。
- **实现**：frontend/src/components/ScoreBreakdown.vue 通过 childrenByTarget 把辅助录入项归到对应派生指标（如 BMI）名下，主列表按 topLevelResults 只保留计分项/派生指标并重新连续编号；BMI 名称行新增 .score-row__expand-trigger 展开/收起按钮（带旋转小三角、aria-expanded、aria-controls、aria-label，默认收起，文案「展开身高、体重」/「收起身高、体重」）；展开后在 BMI 下方渲染 .score-row--child 子行（缩进、橙色左侧标记、↳ 序号、保留辅助录入项全部字段与「用于计算 BMI / 不单独计分 / 计入 BMI」说明）；前 5 条可视高度改为按主项目行高累计，展开/收起不改变滚动容器高度。
- **测试与验收**：ScoreBreakdown.test.ts 更新辅助项用例断言默认仅 BMI 一行、点击展开出现身高/体重子行、再次点击收起，4/4 通过；StudentHome.test.ts 7/7、StudentHistory.test.ts 11/11 通过；npm run build 通过。Edge headless 真实登录 student_a（1680×1180）实测：默认主列表 7 条（01–07、BMI 为 03）、无身高/体重行；点击 BMI「展开身高、体重」后出现 2 条子行（身高、体重）并保持容器高度 793px 不变，再次点击恢复默认；截图 docs/evidence/student-home-bmi-nested-collapsed-20270102.png、docs/evidence/student-home-bmi-nested-expanded-20270102.png。未改后端/数据库，未提交、未推送。

## 2027-01-02 体质画像维度卡片右上角「评分依据」与「已测」上下调换（未提交）

- **需求**：体质画像页五个能力维度卡片及身体形态卡片右上角状态区原为「已测」在上、「评分依据」在下，按截图红框要求上下调换为「评分依据」在上、「已测」在下。
- **实现**：`frontend/src/views/student/StudentGrowthProfile.vue` 将能力维度卡片与身体形态卡片的 `.dim-card__aside` 内部节点顺序调整为先渲染 `.dim-card__basis`（PageHelpTip「评分依据」），后渲染状态 `el-tag`；沿用原 flex column 右对齐布局，不改其他结构、数值行与移动端规则。
- **测试与验收**：`StudentGrowthProfile.test.ts` 更新用例断言标题/布局顺序（能力维度与身体形态 aside 首个子节点为评分依据、末个子节点为状态标签），6/6 通过；`npm run typecheck`、`npm run build` 通过。Edge headless 真实登录 `student_a` 实测六个 `.dim-card__aside` 子节点顺序均为 `dim-card__basis → el-tag`；截图 `docs/evidence/profile-dim-basis-top-20270102.png`。未改后端/数据库，未提交、未推送。

## 2027-01-02 训练计划页新增「完整训练计划」滚动区查看全部计划周课次（未提交）

- **需求**：训练计划页原「本周及下一周课次」只能看到最近计划周的少量课次，需要提供滚动条查看完整计划，不只看最近两条。
- **实现**：`frontend/src/views/student/StudentGrowthPlan.vue` 新增 `loadCompleteCalendar()`：按历史计划周起始日期收集全部计划周，按后端日历接口 60 天上限分段请求（每段覆盖至计划周起始 +13 天以兼容改期），合并按课次 id 去重并按日期时间升序排序；页面「训练日历」区域改为「完整训练计划」，展示课次总数与全部计划周课次，使用 `.calendar-scroll` 固定最大高度 228px 的纵向滚动容器（两列卡片网格、自定义 8px 滚动条、键盘焦点样式；≤640px 自动单列），顶部课次卡片与历史计划表保持原有操作不变。
- **测试与验收**：`StudentGrowthPlan.test.ts` 新增完整计划范围与 60 天分段请求 2 个用例，文件 **25/25 通过**；`npx vue-tsc --noEmit`、`npm run build` 通过。Edge headless 真实登录 `student_a` 实测加载全部 8 个计划周课次（含 01-26、01-28、02-02、02-04），滚动容器 `clientHeight=228`、`scrollHeight=382`，滚动条可滚至底部（`scrollTop=154`）；截图 `docs/evidence/full-plan-scroll-20270102/full-plan-scroll-top.png`、`full-plan-scroll-bottom.png`、`full-plan-page.png`。未改后端/数据库，未提交、未推送。

## 2027-01-02 修复「按指南一键生成计划草案」点击无反应（未提交）

- **成因**：`StudentExtTraining.vue` 的「按指南一键生成计划草案」跳转 `/student/growth/plan?prescriptionId=...` 后，`StudentGrowthPlan.vue` 的 `loadAll()` 仅在 `!plan.value` 时展示预览表单并自动预览；学生已有生效计划时表单被隐藏、自动预览不执行，页面只剩顶部旧计划，看起来点了没反应。同时原默认排期只参考当前展示的计划周，未考虑历史中更晚的未来生效计划，后端会以「所选周早于已生效计划的周起始」拒绝；处方预填提示写「周一、周三、周五」但实际区间按通用偏移生成（周二/周四/周六）。
- **实现**：`StudentGrowthPlan.vue` 新增 `latestEffectiveWeekStart` 汇总当前计划与历史中全部 `ACTIVE/PAUSED` 计划的最晚周起始；预填处方后在已有生效计划时仍展示预览表单并自动调用 `runPreview()`，不自动确认、不覆盖旧计划；`resetPreviewScheduleDefaults()` 从最晚生效周的下周起算，处方流程按 `prefill.days` + 晚上 19:00–20:00 实际生成周一/周三/周五区间（与提示一致）；`validateWeekStart` 同步使用全部生效计划的最晚周校验；新增 `previewResultRef` 与 `.preview-result { scroll-margin-top: 88px }`，在加载完成且预览渲染后自动滚动到草案结果（失败时滚动到表单错误），`activePlanNotice` 在有预填时改为说明已顺延到最近可用周生成草案。同步更新 `StudentGrowthPlan.test.ts` 两处旧断言并新增「更晚未来生效计划顺延到下一可用周」用例，另移除了计划过期用例中不属于 `SessionView` 类型的 `templateId` 字段。
- **测试与验收**：`StudentGrowthPlan.test.ts` 27/27、`StudentExtTraining.test.ts` 6/6（共 33/33）通过；`npm run typecheck`、`npm run build` 通过。Edge headless 真实登录 `student_a`，在「健康筛查与训练指南」选中已通过的 #10 点击「按指南一键生成计划草案」：跳转周计划页后自动带入立定跳远、每周 3 次、单次上限 30 分钟、周一/周三/周五 19:00–20:00；自动跳至最近可用周 `2027-02-08`（避开已有生效周 2026-12-28、2027-01-04、2027-01-25、2027-02-01）生成 3 节预览（徒手深蹲/站姿提踵/徒手深蹲），显示「已按训练指南 #10 生成预览」「可以确认」，「确认这份计划」按钮可用，页面自动滚动至预览卡片且无控制台错误；截图 `docs/evidence/student-plan-rx-oneclick-draft-20270102.png`。未改后端/数据库，未提交、未推送。

## 2027-01-02 过往训练计划自动过期并禁止继续执行（未提交）

- **需求**：已结束的过往计划应自动过期，不能再打卡、改期、调整、暂停或恢复。
- **实现**：新增 Flyway 迁移 V33__growth_plan_expired_status.sql，将 growth_plans 状态约束扩展为包含 EXPIRED（不改 V1–V32）；GrowthPlanMapper 新增 expire / expirePastByStudent：计划周已结束且无后续已排期课次，或计划内课次日期均已过去且全部已打卡/取消时，自动将 ACTIVE/PAUSED 计划转为 EXPIRED（跨周改期且仍有未完成课次的计划保留执行）。GrowthPlanService 在历史、日历、默认计划与计划周校验前自动落库过期状态，并在 refreshPlanState、打卡、改期、调整、暂停、恢复、教师审核恢复及模板下架/授权撤回前统一按过期拦截；过期后所有执行接口返回 409 PLAN_EXPIRED。GrowthLabels 与前端 growth.ts 新增「已过期」状态文案；StudentGrowthPlan.vue 对过期计划显示只读提示、隐藏打卡/改期/调整/暂停/恢复按钮并提供「重新生成计划」，StudentGrowthOverview.vue / StudentHome.vue 同步过期文案。
- **测试与验收**：GrowthIntegrationTest 新增「计划自动过期」用例覆盖过期落库、只读详情、打卡/改期/调整/暂停/恢复返回 PLAN_EXPIRED、暂停中过期计划、跨周改期课次保留执行及本周已处理完课次过期；后端全量测试 281/281 通过（首次全量后补充本轮第二处规则，GrowthIntegrationTest 21/21 复跑通过）。前端 growth.test.ts 4/4、StudentGrowthPlan.test.ts 27/27 通过，npm run typecheck、npm run build 通过。重新打包并重启 18080 后端，Flyway 成功迁移到 v33；Edge headless 真实登录 student_a 验证 2026-12-28 周计划已转为「已过期」，详情只读无打卡/改期按钮且可用「重新生成计划」；截图 docs/evidence/growth-plan-expired-20270102/real-plan-page.png、real-expired-plan-detail.png，以及模拟过期态 expired-plan-detail.png、expired-plan-history.png。未提交、未推送。

## 2027-01-02 训练计划页说明风格与「页面说明」统一（未提交）

- **需求**：训练计划页顶部「当前已有生效中的训练计划…」「已按教师审核通过的训练指南自动带入…」以及计划卡片内「训练指南来源」等大块黄/蓝说明条与右上角「页面说明」的简洁问号下划线链接风格不一致。
- **实现**：`StudentGrowthPlan.vue` 将上述非报错说明改为 `PageHelpTip` 同款组件：顶部新增右对齐 `.plan-help-bar`，显示「当前计划说明」「指南预填说明」两个带 `?` 的下划线帮助链接；计划卡片标题下改为「训练指南来源 #N」帮助链接；预览结果内「已按训练指南 #N 生成预览」同样改为帮助链接，悬浮显示复核教师、运动类型/强度/安全提示或预填摘要。原有预填拦截错误、关注项目不可用警示、计划状态警示/冲突提示等仍需显性提醒的条目保留警示条。`PageHelpTip.vue` 设置 `inheritAttrs: false` 将外部 class 合并到按钮，并为多行悬浮内容增加 `white-space: pre-line`。同步更新 `StudentGrowthPlan.test.ts` 断言改为校验帮助链接文本与 `aria-label` 悬浮全文。
- **测试与验收**：typecheck 通过；`StudentGrowthPlan.test.ts`、`StudentExtTraining.test.ts`、`StudentGrowthProfile.test.ts`、`PageHeader.test.ts` 共 42/42 通过；`npm run build` 通过。Edge headless 真实登录 student_a 在周计划页实测：顶部已无黄/蓝说明大块，`页面说明` 下方右对齐显示同款「当前计划说明」「指南预填说明」；悬浮「指南预填说明」显示两段预填/自动排期说明；打开带指南来源的 2027-02-08 计划后卡片显示「训练指南来源 #10」，悬浮显示复核教师、训练类型/强度与安全提示多行内容；无控制台报错。截图 `docs/evidence/student-plan-help-style-top-20270102.png`、`student-plan-help-style-prefill-tip-20270102.png`、`student-plan-help-style-source-tip-20270102.png`。未改后端/数据库，未提交、未推送。
## 2027-01-02 小析助手示例问题收纳不再拉伸对话容器（未提交）

- **成因**：空闲态点击示例问题收纳箭头后，`XiaoXiAssistant.vue` 通过 `chatSamplesCompensation` 把示例条实测高度（约 89px）补给底部对话容器，`chatDockDisplayHeight = 112 + 89 = 201px`，导致容器被拉高，历史对话标题与输入框之间出现大块空白。
- **实现**：移除 `chatSamplesCompensation`、`chatSamplesSlotHeight`、`measureChatSamplesSlot` 及拖拽高度中的示例条补偿；`chatDockDisplayHeight` 只取受最大高度约束后的 `chatDockBaseHeight`。空闲态点击示例问题标题行或历史对话标题旁的折叠箭头，只切换 `.xiaoxi-chat-samples` 显隐，对话容器保持原高度（默认 112px）；删除 `.xiaoxi-chat--compact.xiaoxi-chat--samples-hidden` 的顶部对齐覆盖，让收纳前后标题都保持紧凑垂直居中。对话展开态（提问/思考/回复/回看历史）仍按可用空间占满问候区以下区域，展开态切换示例条时照常让出/回收高度。
- **测试与验收**：`XiaoXiAssistant.test.ts` 更新收纳用例断言收起后仍为 112px（`aria-valuenow=112`）、再次展开和从标题旁箭头收起均保持 112px，95/95 通过；`npm run typecheck`、`npm run build` 通过。启动本地项目后用 Edge headless 真实登录 `student_a` 在 1440×900、1280×720 实测：收纳前后及重新展开后对话容器均 112px，`body.bottom` 与 `dock.top` 间距 0px，无布局空白；截图 `docs/evidence/xiaoxi-samples-collapse-no-stretch-20270102.png`。未改后端/数据库，未提交、未推送。

## 2027-01-02 外出就餐食材列表每页 5 条且右侧餐盘容器与左侧等高滚动（未提交）

- **需求**：外出就餐页左侧食材列表固定展示 5 条食材信息；右侧「这一餐（校外 / 自选）」容器高度与左侧一致，已选食物过多时在右侧容器内部滚动。
- **实现**：`frontend/src/views/student/StudentGrowthMeals.vue` 将外出食材分页默认每页条数由 6 调整为 5（可选 5/10/20 条/页）；`.outside-grid` 改为 `align-items: stretch`，由左侧 `.outside-list`（5 张食物卡片 + 分页条）决定网格行高；右侧 `.outside-tray` 移除 `hc-card--padded` 与 sticky，新增绝对定位铺满卡片的内部滚动容器 `.outside-tray__scroll`（内边距 20px 24px、`overflow-y: auto`、独立 8px 滚动条、聚焦描边，内容含标题、已选食物、合计与提示），使其不撑高网格且超长时在卡片内部滚动；≤960px 堆叠布局改为 `position: static` 并限制最大高度 520px 内部滚动，≤768px 内边距降为 16px。
- **测试与验收**：`StudentGrowthMeals.test.ts` 新增「每页展示 5 条、右侧使用独立滚动容器且分页后剩 2 条」用例，文件 **7/7 通过**；`npm run typecheck`、`npm run build` 通过。Edge headless 真实登录 `student_a` 在 1440×900、1280×720 实测：首页 5 条食物、分页显示「5条/页」；空餐盘与加入 8 项食物后，左侧 `.outside-list` 与右侧 `.outside-tray` 高度均严格相等（861.1px = 861.1px）；加满 8 项后滚动容器 `overflowY=auto`，1440 下 `clientHeight=859 / scrollHeight=1328` 可滚至底部 `scrollTop=469`，1280 下 `scrollHeight=1482 / scrollTop=623`；截图 `docs/evidence/meals-outside-5-per-page-20270102.png`、`meals-outside-tray-scroll-20270102.png`、`meals-outside-tray-scroll-bottom-20270102.png`。未改后端/数据库，未提交、未推送。

## 2027-01-02 外出就餐右侧餐盘热量合计改为悬底固定（未提交）

- **需求**：外出就餐页右侧「这一餐（校外 / 自选）」中「本餐合计」热量统计需固定在卡片底部，不随已选食物列表的滚动条滚走。
- **实现**：`frontend/src/views/student/StudentGrowthMeals.vue` 将右侧 `.outside-tray__scroll` 拆为 `.outside-tray__inner`（绝对定位铺满卡片、纵向 flex）：`.outside-tray__head` 固定顶部，`.outside-tray__body` 承载已选食物列表/空状态并单独纵向滚动（`flex: 1 1 0; min-height: 0; overflow-y: auto`），`.outside-tray__footer` 固定在底部，包含本餐合计热量、过敏原警示、用自由查询核对按钮与说明；≤960px 堆叠时 inner 改静态定位并限制最大高度 520px、body 改 `flex: 1 1 auto`，≤768px 三区左右内边距改为 16px。同步更新 `StudentGrowthMeals.test.ts` 断言已选食物位于滚动区内部、热量合计与操作位于底部 footer。
- **测试与验收**：`StudentGrowthMeals.test.ts` 7/7 通过；`npm run typecheck`、`npm run build` 通过。Edge headless 真实登录 `student_a` 加满 8 项食物后实测：左右容器仍等高 861.1px，列表滚动区 `overflowY=auto`，滚动前/滚到底部时头部、footer 与本餐合计的 top/bottom 坐标完全不变（1440×900 下 footer top=743.4 / bottom=898.6，1280×720 下 footer 随页面位置但滚动前后一致），1440 下列表区 `clientHeight=646 / scrollHeight=1115` 可滚动 469px；截图 `docs/evidence/meals-outside-tray-scroll-20270102.png`、`meals-outside-tray-scroll-bottom-20270102.png`。未改后端/数据库，未提交、未推送。

## 2027-01-02 本餐合计改为标题/内容双行布局（未提交）

- **需求**：右侧餐盘底部「本餐合计：」作为单独标题行，能量、蛋白质、脂肪、碳水、钠等营养数值另起一行展示。
- **实现**：`frontend/src/views/student/StudentGrowthMeals.vue` 将 `.outside-totals` 改为纵向 flex 布局，标题独立为 `.outside-totals__title`（加粗显示「本餐合计：」），营养数值放入 `.outside-totals__items` 单独一行并保留自动换行；`.outside-tray__footer` 悬底固定逻辑不变。`StudentGrowthMeals.test.ts` 增补标题与数值容器断言，7/7 通过。
- **验证**：`npm run typecheck`、`npm run build` 通过；Edge headless 真实登录实测 1440×900、1280×720 下标题独占一行、营养内容换行展示且滚动态 footer 坐标保持不变，截图更新 `docs/evidence/meals-outside-tray-scroll-20270102.png`、`meals-outside-tray-scroll-bottom-20270102.png`。未改后端/数据库，未提交、未推送。

## 2027-01-02 外出就餐右侧餐盘与左侧食材卡片区底边对齐（未提交）

- **需求**：右侧「这一餐」容器底边要与左侧最后一张食材卡片底边对齐，不再延伸到左侧分页条底部。
- **实现**：`frontend/src/views/student/StudentGrowthMeals.vue` 将 `.pagination-bar` 从 `.outside-list` 移出为 `.outside-grid` 直接子元素；网格显式分区：`.outside-list` 占第 1 行第 1 列、`.outside-tray` 占第 1 行第 2 列、`.pagination-bar` 占第 2 行第 1 列，使第 1 行高度仅由 5 张食材卡片决定；≤960px 单列时显式排为列表→分页条→餐盘。`StudentGrowthMeals.test.ts` 增补分页条位于 `.outside-grid` 下而非 `.outside-list` 内的结构断言，7/7 通过。
- **验证**：`npm run typecheck`、`npm run build` 通过；Edge headless 1440×900 / 1280×720 实测初始与加入 8 项食物后 `.outside-list` 与 `.outside-tray` 均为 823.1px 且底边完全重合（误差 0），分页条位于餐盘底边下方 14px，内部滚动与底部本餐合计固定仍成立；截图已更新 `docs/evidence/meals-outside-5-per-page-20270102.png` 等。未改后端/数据库，未提交、未推送。

## 2027-01-02 外出就餐左右容器位置互换（未提交）

- **需求**：将外出就餐页左右两栏容器位置互换——「这一餐」餐盘放左侧，食材列表与分页条放右侧。
- **实现**：`frontend/src/views/student/StudentGrowthMeals.vue` 调整 `.outside-grid` 列宽为 `minmax(320px, 1fr) minmax(0, 1.25fr)`，餐盘 `.outside-tray` 占第 1 列第 1 行、食材列表 `.outside-list` 与下方 `.pagination-bar` 占第 2 列；两容器各自保持原宽度，右侧食材卡片与左侧餐盘底边继续对齐；空餐盘提示文案同步改为「从右侧点『加入这一餐』」。≤960px 仍按食材列表→分页条→餐盘顺序堆叠。
- **验证**：`StudentGrowthMeals.test.ts` 7/7、`npm run typecheck`、`npm run build` 通过；Edge headless 1440×900 / 1280×720 实测餐盘在左（left 280）、食材列表与分页条在右（1440 下 left 793.8），两容器等高 823.1px 且底边重合，加入 8 项食物后内部滚动与本餐合计悬底固定仍成立；截图已更新 `docs/evidence/meals-outside-5-per-page-20270102.png` 等。未提交、未推送。

## 2027-01-02 系统治理台规则显示最近 2 条、审计动态同步为最近 5 条（未提交）

- **需求**：系统治理台评分规则版本卡片只显示最近 2 条，最近审计动态显示最近 5 条，并同步相关文案与请求条数。
- **实现**：frontend/src/views/admin/AdminHome.vue 将规则列表由 slice(0, 5) 改为 slice(0, 2)；listAuditLogs(8) 改为 listAuditLogs(5)，审计动态说明文案由「最近 8 条」改为「最近 5 条」。
- **测试与验收**：npm run typecheck、npm run build 通过；Edge headless 真实登录 admin 核验规则列表 2 行（共 3 个版本、2 个已启用）、审计动态 5 条；`.home-grid` 改为 `align-items: stretch` 后左右卡片等高，并为左侧规则卡增加 `.home-rule-card` 纵向 flex 与 `.rule-list`/`.rule-row` 自适应均分，两条规则在容器内上下均匀分布、等高；截图 docs/evidence/admin-home-recent-2-5-20270102.png。未提交、未推送。
## 2027-01-02 外出就餐餐盘折算说明改为页面说明同款链接并缩小整体容器高度（未提交）

- **需求**：右侧红框处的营养折算说明改为与页面说明同款的展示方式，并降低整体容器高度。
- **实现**：`frontend/src/views/student/StudentGrowthMeals.vue` 删除底部两行 `.outside-tray__note` 段落，改为在 `.outside-tray__actions` 左侧放 `PageHelpTip label="数值说明"`（问号图标 + 下划线短标签，悬停显示完整折算说明），核对按钮放同一行右侧；同时把 `.outside-food` 上下内边距 11px→7px、`.outside-list` 卡片间距 8px→6px，左右两栏等高与底边对齐保持不变。`StudentGrowthMeals.test.ts` 增补断言：不存在 `.outside-tray__note`、actions 内存在含「数值说明」与完整折算说明 aria-label 的 `.page-help`，7/7 通过。
- **验证**：`npm run typecheck`、`npm run build` 通过；Edge headless 1440×900 / 1280×720 实测整体容器高度 823.1px→775.1px（-48px），底栏高度 179.4px→134.2px，正文滚动区 581px 仍可滚动 8 项食物且本餐合计悬底固定，左右底边继续重合；截图已更新。未提交、未推送。
