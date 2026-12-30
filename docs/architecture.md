# 系统设计说明

> **冻结时点与 post-freeze 说明（H-03，2026-12-27）**：本文件数字/证据以 2026-12-27 02:18 commit `bcbde21` 为冻结时点；其后并行会话有未提交改动（`AdminItems.vue`、`AdminRules.vue`、`AppLayout.vue`、`NotificationPanel.vue`、`format.ts` 等；性能 02:21 重跑 469.009 ms 的 `analytics-perf-5000.{json,md}`；另有品牌名 FitInsight/图 2-1 等并行改动），待 H-04c 复核，不代表最终冻结基线。
> **H-04c 待收口（post-freeze）**：当前工作区前端 **32 文件 138 项**、品牌 FitInsight、H-02 期间 30 张截图与 `browser-flow-latest.log` 为更名前旧品牌、性能 02:21 重跑 469.009 ms（含并行负载；`analytics-perf-5000.md` 已同步 469.0）；以上均未提交，待 H-04c 最终冻结，不得写成最终基线（正式冻结 commit 仍 `bcbde21`）。

## 1. 目标与边界

系统面向高校体质健康测试的“录入—评分—解释—发布—更正”闭环，核心目标是让每一项得分都能查到依据，让学生读懂自己的体测报告。系统仅用于体测反馈，不提供疾病诊断、病因推断或治疗方案。

边界约定：

- 所有姓名、账号、成绩与规则均为虚构演示数据；`DEMO_2024` 规则在批次、成绩、报告与页面中永久标记“模拟数据”，不能转为正式批次。
- 评分规则引擎已实现；系统已内置 GB_2014 大学组公开规则（8 分组 1004 条，含派生/加分/封顶/等级）供演示与核算，**校方正式采用范围、等级名称与精度口径仍待确认**，内置启用不等于校方正式发布。
- 模型没有数据库写入权限，只从服务端接收结构化事实并返回文本；所有事实编号、数字、建议原文由服务端校验与回填。

## 2. 总体架构

```mermaid
flowchart LR
    subgraph Browser["浏览器"]
        UI["Vue 3 + Vite + TS<br/>Element Plus / ECharts / Pinia / Vue Router"]
    end

    subgraph Edge["同域入口"]
        Vite["开发：Vite 代理 /api → 8080<br/>生产：Nginx /api 反向代理 + dist 静态回退"]
    end

    subgraph Backend["Spring Boot 3（Java 17）"]
        Sec["Spring Security 6<br/>服务端会话 / HttpOnly Cookie / CSRF / BCrypt / 账号状态过滤器"]
        Ctrl["Controller 层<br/>/api/v1"]
        Svc["Service 层<br/>权限校验 · 事务 · 版本并发控制"]
        Score["ScoringEngine 可配置评分"]
        Report["ReportService 异步任务<br/>ReportGenerator + 输出校验"]
        Model["Model 适配器<br/>OpenAI 兼容（默认关闭）"]
        Mapper["MyBatis Mapper<br/>核心 + growth 13 Mapper + ext 扩展表"]
        Flyway["Flyway V1～V14 迁移<br/>V1/V2 核心 · V3～V5 growth · V6～V10 ext/灰度/元数据 · V11 GB_2014 · V12/V13 营养 · V14 通知"]
        Growth["growth 模块<br/>开关/分用途授权 · 画像模拟 · 计划 · 打卡决策 · 饮食营养参考（外出就餐/自由查询/食堂选餐） · 周报复核"]
        Ext["ext 模块（V2.0/V2.1）<br/>健康筛查 · FITT-VP 处方 · 分层报告/综评 · 营养 · 高德场所 · 模型控制台与灰度开关回退"]
        Analytics["FR-06 统计分析<br/>教师批次分析 / 管理员全局分析 / 小样本抑制"]
    end

    DB[("MySQL 8<br/>utf8mb4 / InnoDB / DECIMAL<br/>39 张业务表")]
    ExtSvc["外部大模型服务<br/>（可选，默认不调用；主备路由）"]

    UI -->|"Axios /api/v1<br/>credentials + X-XSRF-TOKEN"| Vite
    Vite --> Sec --> Ctrl --> Svc
    Svc --> Score
    Svc --> Report --> Model
    Svc --> Growth
    Svc --> Ext
    Svc --> Analytics
    Growth --> Score
    Growth --> Mapper
    Ext --> Mapper
    Analytics --> Mapper
    Model -. "仅当 external-enabled=true 且配置齐全" .-> ExtSvc
    Svc --> Mapper --> DB
    Flyway --> DB
    Report --> Mapper
```

**模块与迁移基线（2026-12-27 H-03 更新；冻结提交 `bcbde21`）**：Flyway 共 14 个迁移、39 张业务表（不含 `flyway_schema_history`）。V1/V2 为核心体测；V3～V5 为 growth（13 表）；V6～V10 为 ext 扩展（V6 8 表、V8 2 表，共 10 张 `ext_*` 表；V7 场所占位种子、V9 国标项目元数据、V10 允许 `SCREENING/PSYCHOLOGY` 授权 purpose）；V11 为 GB_2014 国标规则集（1004 条）；V12 为菜品每份营养字段；V13 为通用 `food_library` 食物营养库；V14 为站内通知表 `notifications`（EXAM-04/AUD-10 批次）。26 个 Controller、146 个映射注解 / 147 条唯一路径；`views` 下 41 个 `.vue`（38 页面 + 3 嵌入组件：`GrowthModelRoute`、`AdminExtFeatureFlags`、`EntryActions`；另含 `NotificationCenter.vue`、`AdminOpsOverview.vue` 页面）。`browser_flow.mjs` 25/25 已于 2026-12-27 02:04 通过（传统主链路，未新增 V14/GB 新入口断言）。管理端 `/admin/ext/model-console` 的「灰度开关与回退」面板（`AdminExtFeatureFlags.vue`，AUD-05，2026-12-26 22:39）调用 `GET/PUT /ext/admin/flags`，支持 5 个已知开关与未知行原样展示、GLOBAL/CLASS 启停与停用回退（无删除接口）、保存前二次确认、403/422/网络错误区分；未新增路由，不改后端权限/错误结构。扩展分层报告/综合评分目前生成即见（冲突提示、规则层兜底），V2.1 的复核队列、强制 SCREENING/PSYCHOLOGY 授权与 HIGH 冻结联动尚未实现，列为后续。

设计要点：

- **前后端分离**：开发时 Vite 代理 `/api` 并保留路径；生产单独部署 `dist` 与 JAR，同域反向代理转发 `/api`，静态路由回退仅用于非 API 路径。
- **认证与请求安全**：服务端 `HttpSession`，Cookie 为 `HttpOnly; SameSite=Lax`（生产可加 `Secure`）；登录调用 `changeSessionId()` 防止会话固定并轮换 CSRF 令牌；所有写请求必须携带 `X-XSRF-TOKEN`；`AccountStatusFilter` 对已登录会话实时检查账号启用状态。
- **分层职责**：Controller 仅做参数绑定与 `@PreAuthorize` 角色门禁；Service 负责对象级权限（班级授权/学生本人）、事务与并发；Mapper 负责 SQL；前端路由守卫仅用于体验，最终授权都在后端完成。

## 3. 角色与用例

| 角色 | 主要用例 |
| --- | --- |
| 学生 | 登录/退出/刷新恢复会话；查看最近发布成绩与单项拆解；阅读已随成绩发布的报告；查看历史记录并对比（仅可比时绘制趋势）；查看所在班级批次与申请免测 |
| 教师 | 查看已授权班级与批次；新建批次（锁定已启用规则版本）；逐条录入/保存草稿/计算评分；CSV 模板下载、预检与确认导入；生成并预览报告；复核、发布、创建更正修订；关闭/开放批次；审核免测；查看班级汇总（应测/已测/免测/待补测） |
| 管理员 | 账号创建与启停；班级创建与归属维护（学生单班级、教师多班级授权）；项目字典维护；规则草稿编辑、校验、启用、复制新版本；查看全局统计与审计日志；可进入教学视角 |
| 模型服务 | 被动接收项目编码、得分、可比变化、已审核建议编号，返回约定 JSON；无数据库访问权限；失败不阻塞成绩流程 |

## 4. 权限矩阵

| 资源/操作 | 学生 | 教师 | 管理员 | 约束说明 |
| --- | --- | --- | --- | --- |
| `GET /classes` | 本人所在班级 | 已授权班级 | 全部 | 按角色过滤 |
| `GET /classes/{id}/members` | 403 | 仅授权班级 | 允许 | 未授权教师返回 403 `CLASS_FORBIDDEN` |
| 批次/测试/报告/免测管理 | 403 | 仅授权班级 | 允许 | 服务层对每个对象做班级归属校验 |
| `/me/tests`、`/me/reports` | 仅本人 | 403 | 403 | 不接受学号参数，无法指定他人 |
| 学生查看报告 | 仅本人当前已发布版本 | — | — | 未发布/已归档返回 403 `REPORT_NOT_PUBLISHED`，响应不包含成绩/报告内容 |
| `/admin/**`（账号、班级写入、项目、规则、审计、全部免测） | 403 | 403 | 允许 | `@PreAuthorize` + 服务层复核 |
| 规则编辑/校验/启用/复制 | 403 | 403 | 允许 | 已启用版本只读，写操作 409 `RULE_SET_READONLY` |
| 免测申请可见范围 | 仅本人 | 仅授权班级批次 | 全部 | 没有单条免测详情公开接口 |

## 5. 状态机

```mermaid
stateDiagram-v2
    [*] --> DRAFT: 教师建档/CSV确认导入/创建修订
    DRAFT --> DRAFT: 保存录入值（缺项保留草稿，总分为空）
    DRAFT --> SCORED: 计算评分成功（必测项齐全）
    SCORED --> DRAFT: 修改录入值/重新导入（旧报告 SUPERSEDED）
    SCORED --> REVIEWED: 教师预览报告后复核通过（锁定成绩，报告 reviewed_at）
    REVIEWED --> PUBLISHED: 发布（事务内校验版本；归档旧当前版）
    PUBLISHED --> ARCHIVED: 新修订发布时被替代
    PUBLISHED --> [*]
    ARCHIVED --> [*]
```

- 草稿或评分阶段缺项：评分返回 `422 MISSING_ITEMS`，指出缺失项目编码，`total` 保持 `NULL`，不得用 0 分代替，不能复核/发布/生成报告。
- 修订草稿创建后，旧版仍为当前发布版；学生继续看到旧版，旧报告仍绑定旧 `test_id`。
- 报告状态独立：`PENDING → COMPLETED | FALLBACK`，重新评分/修改录入值时未替代的报告置 `SUPERSEDED`。

## 6. 评分算法

### 6.1 演示规则（DEMO）

| 分组 | 项目 | 单位 | 区间 `[lower, upper)` | 得分 | 权重 |
| --- | --- | --- | --- | --- | --- |
| DEMO | run50 50 米跑 | s | `[0, 8.0)` | 90 | 0.40 |
| DEMO | run50 | s | `[8.0, 9.0)` | 80 | 0.40 |
| DEMO | run50 | s | `[9.0, +∞)` | 70 | 0.40 |
| DEMO | jump 立定跳远 | cm | `[0, 180)` | 70 | 0.60 |
| DEMO | jump | cm | `[180, 200)` | 80 | 0.60 |
| DEMO | jump | cm | `[200, +∞)` | 90 | 0.60 |

示例：`8.0 s` 命中 `[8.0, 9.0)` 得 80 分，`205 cm` 命中 `[200, +∞)` 得 90 分，总分 `80×0.40 + 90×0.60 = 86.0`；`7.9 s` 命中 `[0, 8.0)` 得 90 分，总分 `90.0`。

### 6.2 执行顺序（`ScoringEngine`）

1. 读取批次锁定规则版本与测试分组，校验分组存在。
2. 校验规则：区间从 0 开始、连续、无重叠无空档、最后一段无上界；同一项目各区间权重一致；分组内按项目去重后的权重合计必须为 `1.0000`。不满足立即抛 `RULE_CONFIG_ERROR` 并返回项目/分组编码。
3. 校验必测项完整（缺项抛 `MISSING_ITEMS`）；校验值 > 0、最多两位小数、单位与规则完全一致（`m` vs `cm` 直接报错，不转换）。
4. 逐项匹配唯一区间，保存 `rule_id`、`points`、`weight`、`contribution = points × weight`（贡献值以 4 位小数持久化，求和过程用未舍入精度）。
5. 正式规则（`isDemo=false`）额外执行已审核 `formalConfig`：
   - `derived` 派生指标：按线性组合 `offset + Σ(factor × 原始值)` 计算，四舍五入到两位小数后匹配自身评分区间；派生指标由系统计算，不能直接录入。
   - `bonus` 加分：命中条件加分，总加分不超过 `maxBonus`。
   - `cap` 封顶：`(加权合计 + 加分)` 超过 `cap` 时按 `cap` 计。
   - `grades` 等级：按最终总分从高到低匹配 `minTotal`，必须从 0 分开始覆盖。
   - 缺少 `formalConfig` 或字段不全：禁止启用正式规则、禁止正式批次发布。
6. 最终 `total = 汇总值` 按 `HALF_UP` 保留 1 位小数（`SUM_HALF_UP_1`）。

### 6.3 规则版本校验

`RuleValidationService` 在启用前检查：区间连续性/重叠/空档、两位小数精度下每段是否存在可录入值、每段样例是否唯一命中、单位一致性、权重一致性、按项目去重后的权重合计、正式配置完整性与引用合法性。校验结果包含问题清单、权重汇总与样例表。

## 7. 报告生成与校验

```mermaid
sequenceDiagram
    participant T as 教师端
    participant API as TestController / ReportService
    participant DB as MySQL
    participant Gen as ReportGenerator
    participant M as 模型适配器
    T->>API: POST /tests/{id}/reports
    API->>DB: 置旧报告 SUPERSEDED，插入 PENDING 任务
    API-->>T: 返回 reportId 与 PENDING
    API->>Gen: 异步执行（reportTaskExecutor）
    Gen->>DB: 读取已冻结评分结果/可比变化/已审核建议
    alt 未启用外部调用
        Gen-->>DB: 回退固定模板，原因 EXTERNAL_DISABLED
    else 外部模型启用
        Gen->>M: 发送仅含编码/得分/变化/建议编号的 JSON
        M-->>Gen: 返回原始文本
        Gen->>Gen: 严格校验字段/事实/排序/建议/摘要数字
        alt 校验通过
            Gen-->>DB: COMPLETED + 服务端回填 resolved（数字、建议原文）
        else 超时/非 JSON/未知事实/排序/白名单/摘要错误
            Gen-->>DB: FALLBACK + 具体 fallback_reason
        end
    end
    T->>API: GET /reports/{id} 轮询
    T->>API: 预览后 POST /tests/{id}/review
    API->>DB: 报告 reviewed_at + 状态 REVIEWED
    T->>API: POST /tests/{id}/publish
    API->>DB: 事务发布，学生端才可见
```

- **输入最小化**：上下文只含 `fact` 编号、项目编码、得分（一位小数字符串）、可比较变化及 `allowedTips`（编号 + 适用项目编码）；不含姓名、学号、班级、联系方式、项目中文名或备注。
- **输出强校验**：字段集合必须恰好为 `focus,strength,facts,tip,summary`；`focus/strength` 必须为本次评分项目编码；多项目时二者不同且 `strength` 得分不低于 `focus`；`facts` 只能引用本次事实编号（含变化事实）且必须包含 `focus/strength` 对应基础事实；`tip` 必须属于已审核建议且适用项目匹配 `focus`；`summary` 2–200 字且不得出现任何数字（数字与建议原文由程序从数据库/事实中填入）。
- **回退原因可区分**：`EXTERNAL_DISABLED`、`EXTERNAL_CONFIG_MISSING`、`TIMEOUT`、`INVALID_JSON`、`INVALID_SHAPE`、`UNKNOWN_FACT`、`FACT_MISMATCH`、`FACT_ORDER`、`TIP_NOT_ALLOWED`、`SUMMARY_INVALID`、`EMPTY_RESPONSE`、`HTTP_ERROR`、`NETWORK_ERROR`、`MODEL_ERROR`、`AUTO_TEMPLATE_ON_REVIEW`、`GENERATION_ERROR`。
- **复核门槛**：`review` 前必须存在已完成（`COMPLETED`/`FALLBACK`）报告；若教师未显式生成，复核时同步生成固定模板并标记 `AUTO_TEMPLATE_ON_REVIEW`，保证“教师预览复核后才允许学生查看”。模型故障只影响报告来源，不影响成绩复核与发布。
- **绑定修订**：报告绑定 `test_id`；新修订不复制报告；重新评分/修改录入值会将旧报告置为 `SUPERSEDED`。

## 8. 更正的并发发布

发布事务（`TestService.publish`）步骤：

1. 先做班级授权检查；在事务内执行 `SELECT ... FROM tests WHERE batch_id=? AND student_id=? ORDER BY revision FOR UPDATE`，锁定该生在本批次的全部修订及索引间隙，串行化并发发布/修订创建。
2. 校验 `expectedVersion` 与 `lock_version`，不一致返回 `409 VERSION_CONFLICT`。
3. 仅 `REVIEWED` 可发布；正式规则再次校验配置；已批准免测则拒绝；报告必须已完成且 `reviewed_at` 非空。
4. 若存在当前发布版：仅当目标修订的 `base_test_id` 等于当前发布版时允许替换，否则视为过期修订返回 409；旧版置 `ARCHIVED`、`is_current=0`、记录 `archived_at` 并写审计。
5. 目标修订置 `PUBLISHED`、`is_current=1`，写审计。
6. 数据库生成列 `current_marker = IF(is_current=1 AND status='PUBLISHED', 1, NULL)` 上的唯一索引 `(batch_id, student_id, current_marker)` 作为最后一道约束，保证同一学生同一批次最多一个当前发布版。

两次并发发布同一修订：第一个事务成功，第二个事务等锁后读到新 `lock_version`/状态，返回 `409 VERSION_CONFLICT`；交错发布两个不同修订时，后到者因 `base_test_id` 与当前发布版不一致返回 409。

## 9. 免测、补测与班级统计口径

- **免测**：学生本人申请（或教师/管理员代申请），状态 `PENDING → APPROVED | REJECTED`；驳回后学生可重新申请（重置为 `PENDING`）。批准时若已有当前发布成绩则拒绝。批准后：不计入应测人数，系统拒绝为其建档、录入、评分、复核、发布；已存在的草稿不参与统计。
- **统计公式**：`应测 = 班级学生数 − 已批准免测人数`；`已测 = 已有当前发布版成绩的应测学生数`；`待补测 = 应测 − 已测`（包括未开始与仍在草稿/评分/复核中的学生）；另列未开始、草稿、已评分待复核、已复核待发布、免测待审核、历史归档人数。
- **补测**：建档类型 `MAKEUP`；批次关闭后不允许常规建档与 CSV 导入，但仍可创建补测、审核免测、处理已有草稿与更正修订；若存在当前发布版，补测发布时按同一事务规则归档旧版。

## 10. 安全与可追溯

- 认证：BCrypt 哈希（`password_hash`）；`enabled` 账号状态；登录失败统一 401（不区分账号是否存在，停用除外）。
- CSRF：`GET /api/v1/auth/csrf` 获取令牌，所有写请求带 `X-XSRF-TOKEN`；登录、退出后轮换令牌。
- 错误响应统一 `{code, message, fieldErrors}`；HTTP 状态按约定 401/403/404/409/422/500。
- 审计：`audit_logs(actor_id, action, target_type, target_id, reason, created_at)` 记录登录退出、账号/班级/授权变更、规则启用/复制、CSV 预检/导入、建档/修改/评分/复核/发布/归档/修订、报告生成、免测申请与审核；不写入整份模型输入或报告全文。

## 11. 综合提升平台（growth 模块）设计

### 11.1 边界与分层

- 单体内新增独立 `com.healthcheck.growth` 模块：Controller 从会话取身份（`SecurityUtils` / `GrowthAccessService.requireStudent/requireStaff`），Service 逐层校验归属、授权与状态，Mapper 查询一律限定本人或授权班级。
- 与原模块只通过只读查询（`TestMapper.findCurrentPublishedByStudent`、`ExemptionMapper`、`TestQueryService.compare` 的可比口径）和独立表交互；**不修改** `tests/results/reports/exemptions` 业务表；原评分引擎 `ScoringEngine` 仅经只读适配器调用。
- 功能开关 `app.growth.enabled`（`GROWTH_ENABLED`，默认 `false`）：服务端所有 growth 接口先经 `GrowthAccessService.requireEnabled()`；关闭时 `GET /growth/status` 返回 `enabled=false` 说明，其余 403 `GROWTH_DISABLED`，原体测流程不受影响（A10）。
- 新表见 `docs/database.md` 第 4 节；接口见 `docs/api.md` 第 12 节；权限矩阵见 `docs/growth-baseline.md` 第 3 节。

### 11.2 纯函数与可测性

| 组件 | 职责 | 可测性设计 |
| --- | --- | --- |
| `PlanPlanner` | 候选过滤 → 时段组合 → 恢复间隔 → 稳定排序 → 枚举周计划；输出每次选择原因与未排原因（`NO_AVAILABLE_SLOT`/`NO_MATCHING_TEMPLATE`/`RECOVERY_INTERVAL`/短于目标课次等） | 不访问数据库、不读系统时间，输入显式传入；`GrowthPlannerTest` 4 例 |
| `MealRecommender` | 硬过滤（停售/核验过期/超预算/忌口/过敏/信息不全/交叉接触未知）→ 三类食物组组合 → 复合菜映射去重计价 → 覆盖组数/近期重复/价格/编号排序；锁定两道换一道重校验；无解只列原因 | 纯函数；`MealRecommenderTest` 7 例（A7 四菜夹具独立断言） |
| `GrowthDecisionPolicy` | 打卡后的系统响应：不适 → 暂停；中止 → 暂停；跳过 → 保留上限可改期；RPE 超模板上限 → 有已审核较轻替代则提供确认，否则转人工；其余维持，不自动升级 | 纯函数；`GrowthDecisionTest` 6 例 |
| `WeeklyReviewBuilder` | 按校区时区（周一至周日）计算到期/完成/部分完成/跳过/中止、完成率、计划分钟、实际分钟、自报负荷 `Σ(实际分钟×RPE)`、复测对照；生成确定性卡片与候选结论模板/建议 | 纯函数；`WeeklyReviewTest` 12 例 |

可注入的 `Clock`（`GrowthConfig`，`Asia/Shanghai`）用于预览过期、周区间、暂停时间等；`app.growth` 配置项：`plan-preview-ttl-minutes=30`、`offer-verify-valid-hours=24`、`small-group-min-students=5`、`resume-requires-confirm=true`、`strategy-version=PLAN-STRATEGY-v1`、`review-prompt-version=growth-review-v1`、`dimension-version=v1`、`timezone=Asia/Shanghai`。

### 11.3 状态机

**训练模板** `exercise_templates.status`

```text
DRAFT ──提交──▶ PENDING ──教师同意──▶ ENABLED ──下架──▶ DISABLED
  ▲               │
  └──教师驳回── REJECTED ──修改后重新提交──▶ PENDING
```

- 仅 `DRAFT/REJECTED` 可编辑；`ENABLED` 只读（`TEMPLATE_READONLY`）；只有 `ENABLED` 模板进入候选（`TEMPLATE_NOT_ENABLED`）；下架时将该模板引用的 `ACTIVE/PAUSED` 计划置 `FROZEN`（`freeze_reason=TEMPLATE_DISABLED`）。

**周训练计划** `growth_plans.status`

```text
（预览 PREVIEW ──确认──▶）ACTIVE ──学生暂停 / 不适 / 中止──▶ PAUSED ──教师确认恢复──▶ ACTIVE
                              │                                   │
                              ├──授权撤回 / 成绩更正发布 / 模板下架──▶ FROZEN（终态，需重新确认新版本）
                              └──周结束 / 新版本确认──▶ COMPLETED / CANCELLED
```

- 同一学生同一周至多一个 `ACTIVE/PAUSED` 版本（`active_marker` 生成列唯一索引）；确认事务行锁 + 预览归属/有效期/来源修订/模板版本重验；`PAUSED`/`FROZEN` 下打卡与改期被拒绝（`PLAN_PAUSED`/`PLAN_FROZEN`）。
- 暂停只能由学生主动申请恢复，教师确认（`RESUME` 调整单）；系统不自动恢复。

**调整单** `plan_adjustments.status`：`PENDING → APPROVED | REJECTED | CANCELLED`；`type ∈ LIGHTER/REST/MANUAL/RESUME`；审核需携带版本（`VERSION_CONFLICT`）；记录旧方案/新方案快照与 `trigger_type`、`reason_code`。

**周报** `growth_reviews.status`：`PENDING_REVIEW → APPROVED | REJECTED | REVOKED`；学生撤回为 `REVOKED`；来源修订变化/授权撤回导致过期阻断（`SOURCE_CHANGED` / 不展示）。

### 11.4 目标模拟的只读评分适配

1. 取本人当前已发布修订的 `tests` 与 `results`、`rule_sets/rules` 快照；按 `dimension_mappings` 确定方向（`LOWER` 用时越短越好、`HIGHER` 距离越大越好、`RANGE` 不推断高低）。
2. 仅允许替换白名单内的一个原始值；校验单位、精度（最多两位小数）、上下界、正值与规则版本；还原失败拒绝（`SIMULATION_NOT_ALLOWED` / `SIMULATION_DIRECTION_UNSUPPORTED` / `SIMULATION_RULE_ERROR`）。
3. 调用同一纯 `ScoringEngine` 重算单项得分、贡献与总分；按输入精度提示可达值（8.00 秒档需填 7.99 秒）；返回前后对照与差额，`persisted=false`，事务内不执行任何写操作。
4. 不预测训练效果；不改动 `tests/results/reports`。

### 11.5 周报解释生成与模型校验（独立契约）

- 服务端先生成 `allowedChoices`（事实编号 × 候选模板 × 候选建议的合法组合，已按“不适/暂停”等状态收敛建议候选）；**候选唯一时直接规则渲染，不调用模型**。
- 多候选且 `MODEL_EXTERNAL_ENABLED=true` 时才调用 `ConfigurableModelClient`（OpenAI 兼容 `/chat/completions`，超时、HTTP、空响应原因可区分，不记录密钥）；运行时提示词要求“只从 allowedChoices 原样选择一个对象，仅返回一个 JSON 对象”。
- 输出严格校验：必须为 JSON 对象且字段集合恰为 `{factId, templateId, tipId}`；事实/模板/建议必须在候选内且相互关联；禁止额外字段、数字文本、诊断/训练动作/饮食内容；要求提高强度的建议不在候选内，直接回退。
- 任何失败（超时、非 JSON、未知事实、额外字段、候选外选择、外部关闭）回退为规则首选，记录 `model_source=FALLBACK`、`fallback_reason`（如 `EXTERNAL_DISABLED`/`TIMEOUT`/额外字段等）、`model_name`、`prompt_version`、`duration_ms`。
- 复核门槛：周报默认 `PENDING_REVIEW`，接口 `explanationVisible=false` 且不下发解释正文；教师 `APPROVE` 后学生才可见；数字与结论文字由程序渲染，模型只做受限选择。

### 11.6 安全与隐私

- 所有 `/growth/me/**` 从会话确定学生本人，按资源逐层校验归属（他生成绩/预览/课次/周报一律 403）。
- 教师仅见授权班级（`AccessService.requireStaffClassAccess`）且仅见学生主动提交的最小调整请求与汇总；管理员维护内容与权限，不查看私人打卡/饮食明细；教师端小样本（默认 `<5` 人）隐藏班级汇总，管理员治理视角可查看聚合计数且小样本查看写审计日志，禁止个人排名。
- 餐食预算/忌口仅在当次请求内存中使用，不落库、不写 URL/访问日志、不进入外部模型（集成测试断言调用前后 `audit_logs` 计数不变、无 `GROWTH_MEAL%` 审计）。
- 审计只记录动作、版本、原因码与操作者（如 `GROWTH_CONSENT_GRANT/WITHDRAW` 与调整/审批动作），不记录忌口、自由文本或模型载荷。
- 前端不持有模型密钥；`VITE_*` 仅控制开发代理地址；所有演示数据全程标记为虚构。
