# 综合提升平台 P0 基线核查（docs/growth-baseline.md）

- 项目：《基于大模型的体质健康测试系统设计与实现》→ 增量升级为「基于大模型的学生身体素质综合提升平台」
- 核查日期：2026-12-24
- 依据：`AGENTS.md` → `docs/guides/AI开发提示词.md` → `01_任务指导书.md` → `02_任务实现文件.md` → `docs/progress.md` → `docs/03_综合提升平台任务指导书.md` → `docs/04_综合提升平台AI提示词.md`；并交叉核对 `README.md`、`docs/api.md`、`docs/database.md`、`V1`/`V2` 迁移、后端源码、前端路由与页面、`tests/e2e/` 脚本。
- 方法：以静态核查为主（文件路径 + 类/方法 + 路由/页面），并以本机隔离实例（MySQL `127.0.0.1:3307`、后端 `18080`、前端 `5173`）实测原流程。历史测试记录（31 个后端测试、25 步浏览器流程）只作基线，不当作本轮结果。

## 1. 已有实现盘点（复用 vs 缺口）

| 领域 | 已有实现与定位（文件/方法） | 状态 | 缺口与处置 |
| --- | --- | --- | --- |
| 身份、会话与权限 | `SecurityConfig`（会话 + CSRF）、`AuthController` / `AuthService`、`AccountStatusFilter`、`AccessService`（班级授权校验）、`SecurityUtils` | 已实现 | 综合提升模块直接复用会话/CSRF/401/403 约定；新增 `GrowthAccessService` 统一做功能开关、角色、分用途授权与免测资格判定 |
| 体测主流程 | `BatchService`、`ImportService`（CSV 预检/幂等）、`TestService`（建档、评分、复核、发布、更正、补测）、`ExemptionService`、`ScoringEngine`、`TestQueryService` | 已实现 | 不修改主流程；综合提升只读取「学生本人当前已发布修订」（`testMapper.findCurrentPublishedByStudent`、`TestQueryService.compare`） |
| 评分规则 | `V2__seed_demo.sql` 内置 `run50`（权重 0.40）、`jump`（权重 0.60）与 DEMO 区间；`ScoringEngine` 支持派生指标、加分、封顶、等级；`RuleValidationService` 校验连续/重叠/空档/权重/样例 | 已实现（仅 DEMO 模拟规则） | 校方正式评分表未导入，列入 S 专项，**不修改评分引擎**、不伪造正式标准；P1 目标模拟只经只读适配器调用同一引擎 |
| 成绩分析 | `StudentHome.vue`（当前发布成绩与单项拆解）、`StudentHistory.vue`（两次对比与可比趋势）、`TestQueryService.compare`（可比判定）、`StudentService` | 已实现 | 缺「维度证据覆盖」「测量方向解释」「目标成绩模拟」「训练前后复盘」→ P1 / P5 |
| 报告与模型适配 | `ReportGenerator`、`ReportOutputValidator`、`ReportService`、`report/ConfigurableModelClient`（OpenAI 兼容，默认 `MODEL_EXTERNAL_ENABLED=false`）、`report_tips` 建议白名单 | 已实现（外部真实模型未调用） | 固定建议缺少“可用时间、器材、反馈”约束；P5 新建**独立的周报契约与复核状态** `growth_reviews`，不复用也不改动原报告 JSON |
| 日常支持（计划/打卡/餐食/调整/复盘） | 现有页面仅覆盖体测首页、历史与教师批次/复核/汇总；无周计划、强度打卡、餐食筛选、调整队列与周期复盘 | **缺失** | P2 训练计划、P3 打卡与调整、P4 食堂搭配、P5 周报与班级汇总，均为本轮新增 `com.healthcheck.growth` 模块与 `V3`～`V5` 迁移 |
| 前端设计系统 | `frontend/src/styles/main.css` 设计令牌（浅灰白底、白卡片、主色 `#0E5C4F`、圆角 4/6/8、两档阴影、字阶、`--chart-*`）；图标统一 `@element-plus/icons-vue`；`StatePanel` 骨架屏/空态/异常态；`AppLayout.vue` 侧栏与路由守卫 | 已实现（去 AI 味改造完成） | 新页面直接复用令牌、状态组件与表格规范；按路由懒加载，避免扩大首屏包 |
| 测试与交付 | `ApiIntegrationTest`（13）、`ReportGeneratorTest`（9）、`ScoringEngineTest`（9）；前端 `npm test` 8 文件 27 用例；`tests/e2e/browser_flow.mjs`（25 步）；`scripts/dev-mysql.ps1`、`seed_demo_flow.py`、`run-*.ps1`；`deploy/` 示例 | 已实现 | 新增 `tests/e2e/growth_flow.mjs`（17 步）；后端新增 `com.healthcheck.growth.*` 6 个测试类 |

## 2. 代码与数据结构核查要点

1. **迁移脚本**：基线只有 `V1__core_schema.sql`、`V2__seed_demo.sql`；本轮按序新增 `V3__growth_schema.sql`（表结构）、`V4__growth_seed.sql`（虚构种子）、`V5__growth_review_source_fallback.sql`（仅调整 `growth_reviews.model_source` 的 CHECK 约束，允许 `FALLBACK`）。V1/V2 未改动。
2. **原表未被触碰**：综合提升所需数据全部位于 `growth_*`、`dimension_mappings`、`exercise_templates`、`plan_previews`、`plan_sessions`、`session_logs`、`plan_adjustments`、`session_reschedules`、`dishes`、`meal_offers`、`meal_selections`；原 `tests`、`results`、`reports`、`exemptions`、`audit_logs` 只读或仅写入审计。
3. **前端路由**：`router/index.ts` 新增 6 个学生端页面、4 个教师端页面、2 个管理员页面，全部 `() => import(...)` 懒加载；`AppLayout.vue` 在三角色菜单中追加对应入口并修正根入口高亮互斥（`/student/growth*` 不再误点亮「我的体质档案」）。
4. **错误响应约定沿用**：`ApiException` + `GlobalExceptionHandler` 统一 `{code, message, fieldErrors}`；新增错误码见 `docs/api.md` 第 12 节（如 `GROWTH_DISABLED`、`CONSENT_REQUIRED`、`PREVIEW_EXPIRED`、`PREVIEW_INFEASIBLE`、`SESSION_LOGGED`、`PLAN_PAUSED`、`PLAN_FROZEN`、`VERSION_CONFLICT`、`TEMPLATE_READONLY`、`CLASS_FORBIDDEN` 等）。

## 3. 角色权限矩阵（增量模块）

| 资源 / 操作 | 学生本人 | 授权教师（班级） | 管理员 | 未授权教师 | 未登录 |
| --- | --- | --- | --- | --- | --- |
| `GET /api/v1/growth/status`、`/labels` | 本人状态/字典 | 可读 | 可读 | 可读 | 401 |
| 分用途授权 `consents` 查看/授权/撤回 | 仅本人 | 403 | 403 | 403 | 401 |
| 体质画像 `me/profile`、模拟 `me/profile/simulate` | 仅本人已发布成绩 | 403 | 403 | 403 | 401 |
| 训练计划预览/确认/当前/历史/日历/暂停/恢复申请/改期 | 仅本人 | 403 | 403 | 403 | 401 |
| 训练打卡 `me/sessions/{id}/log` | 仅本人课次 | 403 | 403 | 403 | 401 |
| 学生提交调整申请 `me/plans/{id}/adjustments` | 仅本人计划 | 403 | 403 | 403 | 401 |
| 食堂推荐/换菜/记录选择 | 仅本人（限制信息不落库、不进日志） | 403 | 403 | 403 | 401 |
| 周报查看/生成/历史/撤回 | 仅本人 | 403 | 403 | 403 | 401 |
| 教师：调整审核 `teacher/adjustments*`、周报复核 `teacher/reviews*`、班级成长汇总 `teacher/classes/{id}/growth-summary`、模板审核 `teacher/templates*` | 403 | 仅授权班级学生主动提交的最小信息 | 可（`requireStaff` 放行，`AccessService.requireStaffClassAccess` 对 ADMIN 放行） | 403 `CLASS_FORBIDDEN` | 401 |
| 管理与教师：模板列表 `admin|teacher/templates` | 403 | 授权教师可读 | 可读 | 403 | 401 |
| 管理员：模板创建/修改/提交 `admin/templates*` | 403 | 403 | 仅 ADMIN（`requireStaff` + 服务层角色校验） | 403 | 401 |
| 管理员：菜品与供应 `admin/dishes*`、`admin/offers*` | 403 | 403 | 仅 ADMIN | 403 | 401 |
| 关闭扩展（`GROWTH_ENABLED=false`） | 全部 `/api/v1/growth/**` 返回 403 `GROWTH_DISABLED`（`status` 除外，返回 `enabled=false` 说明） | 同左 | 同左 | 同左 | 401 |

> 说明：`GrowthTeacherController` 使用 `requireStaff()`（TEACHER 或 ADMIN）做入口校验，具体班主任/授权、归属与状态校验在 `GrowthAccessService`、`GrowthAdjustmentService`、`GrowthReviewService`、`GrowthTemplateService` 内逐层完成；管理员与教师分工由 `GrowthTemplateService` 的角色判断与 `GrowthMealService` 的 `requireAdmin` 约束。

## 4. 数据流

```mermaid
flowchart LR
    A[当前已发布修订<br/>tests / results / rule_sets] -->|只读适配器| B[P1 体质画像<br/>即时计算，不落库]
    B -->|目标模拟| B2[情景计算<br/>不写回成绩]
    A --> C[P2 训练计划<br/>preview → confirm<br/>growth_plans / plan_sessions]
    T[exercise_templates<br/>DRAFT→PENDING→ENABLED] --> C
    C --> D[P3 打卡与调整<br/>session_logs / plan_adjustments]
    D -->|RPE 超上限且无替代| T2[教师调整队列]
    D -->|不适 / 中止| P[计划 PAUSED<br/>仅学生申请 + 教师恢复确认]
    C --> E[P5 周报规则引擎<br/>WeeklyReviewBuilder]
    D --> E
    A -->|复测对比 compare| E
    E --> F{候选数}
    F -->|=1| G[规则直接渲染]
    F -->|>1 且模型开启| H[GrowthReviewGenerator<br/>严格白名单校验 / 回退]
    G --> I[growth_reviews<br/>PENDING_REVIEW]
    H --> I
    I -->|教师复核通过| J[学生可见解释正文]
    M[dishes / meal_offers<br/>管理员维护] --> N[P4 食堂搭配<br/>MealRecommender 硬过滤→组合→稳定排序]
    N --> O[学生记录选择<br/>meal_selections]
```

- 评分只读适配器（`GrowthProfileService` 内部）从冻结记录还原输入，仅允许替换白名单内一个原始值（`run50`/`jump` 等），精度、单位、上下界与版本校验失败即拒绝模拟。
- 餐食独立运行；周报仅在学生页面独立展示（口粮卡片不写入成绩或报告）。
- 模型默认关闭：`MODEL_EXTERNAL_ENABLED=false` 时周报解释直接走规则回退（`FALLBACK / EXTERNAL_DISABLED`），全流程仍可演示。

## 5. 模块结构（本轮新增）

```text
backend/src/main/java/com/healthcheck/growth/
├── config/GrowthConfig.java                 # Clock（Asia/Shanghai，可注入测试）
├── controller/
│   ├── GrowthCommonController.java          # /growth/status、/growth/labels
│   ├── GrowthStudentController.java         # /growth/me/**（授权、画像、计划、打卡、餐食、周报）
│   ├── GrowthTeacherController.java         # /growth/teacher/**（调整审核、周报复核、班级汇总、模板审核）
│   └── GrowthAdminController.java           # /growth/admin/**（模板、菜品、供应）
├── domain/                                  # 13 个实体（与 V3 表一一对应）
├── dto/                                     # Consent/Profile/Plan/Log/Meal/Review/Template DTO
├── mapper/                                  # 13 个 MyBatis Mapper
└── service/
    ├── GrowthAccessService                  # 开关、角色、分用途授权、免测/发布资格
    ├── GrowthProfileService                 # P1 画像 + 只读评分适配器 + 目标模拟
    ├── PlanPlanner / GrowthPlanService      # P2 纯 Java 规划器 + 预览/确认/并发/改期/暂停
    ├── GrowthDecisionPolicy / GrowthLogService / GrowthAdjustmentService  # P3 决策、打卡、调整
    ├── MealRecommender / GrowthMealService  # P4 纯 Java 推荐器 + 换菜/记录/管理
    ├── WeeklyReviewBuilder / GrowthReviewGenerator / GrowthReviewService  # P5 周报、解释生成与复核
    └── GrowthTemplateService                # 模板治理（录入→审核→启用→下架冻结）
```

复用既有：`AccessService`（班级授权）、`AuditService`、`ExemptionMapper`、`TestMapper`、`ScoringEngine`（只读调用）、`ConfigurableModelClient`（经 `GrowthReviewGenerator` 适配）、`ApiException`/`GlobalExceptionHandler`、`SecurityUtils`。

## 6. 演示库隔离与功能开关

| 项 | 规则 |
| --- | --- |
| 开关 | `GROWTH_ENABLED`（`app.growth.enabled`），默认 `false`；关闭时 `/api/v1/growth/**` 除 `status` 外全部 403 `GROWTH_DISABLED`；原体测接口不受影响 |
| 自动化测试 | `application-test.yml` 默认 `app.growth.enabled=false`（`GrowthDisabledTest` 验证“关闭时新接口全部被拦截”，同时既有 `ApiIntegrationTest` 13 用例在关闭状态下回归通过）；`GrowthIntegrationTest` 用测试专用属性单独开启 |
| 测试库 | 只使用 `TEST_DB_URL` 指向的独立库 `health_check_test`（Flyway clean + migrate），禁止指向开发库 |
| 演示库 | 本地 `.env` 的 `GROWTH_ENABLED=true`；`V4__growth_seed.sql` 为**自编虚构**种子：6 条维度映射（`run50→SPEED/LOWER`、`jump→EXPLOSIVE/HIGHER`、`run1000→ENDURANCE/LOWER`、`sit_reach→FLEXIBILITY/HIGHER`、`pullup→STRENGTH/HIGHER`、`bmi→BODY/RANGE`）、12 个训练模板（9 `ENABLED` / 1 `PENDING` / 1 `DRAFT` / 1 `DISABLED`）、16 道菜（主食 3 / 蛋白 5 / 蔬菜 4 / 混合 4）、42 条供应（今日 + 明日，早餐 10、午餐 18、晚餐 13 在售 + 1 售罄） |
| 演示账号 | 沿用 V2 内置虚构账号（`student_a/b/c`、`teacher1/teacher2`、`admin`，口令 `Demo@1234`）；`student_d` 由 `seed_demo_flow.py` 创建 |
| 免责声明 | 所有排序、暂停策略、小样本阈值（教师端默认 `<5` 人隐藏汇总；管理员治理视角仅见聚合计数并记审计）均为工程设计，需学校专业人员确认后才能用于真实场景；不提供诊断、处方、极端减重或自动加量 |

## 7. S 专项：正式评分标准待确认事项（本轮不修改评分）

| 检查项 | 现状 | 处理 |
| --- | --- | --- |
| 原始输入域 | 现有 DEMO 规则要求原始值 `> 0`、精度最多两位小数；正式标准可能存在 0 值、计时格式等 | 待校方确认后按版本配置输入域；旧 DEMO 语义保持，禁止直接把 DEMO 改名上线 |
| 单位与精度 | 项目字典锁定单位；CSV 不做静默换算 | 正式表确认后逐项核对 `items.unit` 与规则单位 |
| 分组与适用人群 | `group_code` 与 `dimension_mappings.applicable_group`（默认 `*`） | 待确认适用分组、性别/年级差异与维度映射 |
| 区间与缺测语义 | 区间 `[lower, upper)`，缺项不得以 0 分替代 | 待确认正式表的缺测与补测口径 |
| 派生指标 / 加分 / 封顶 / 等级 | `FormalConfig` 已支持线性派生 + 偏移、加分上限、封顶、等级；BMI 等非线性指标不支持任意表达式 | 待确认正式公式；BMI 需受控公式与明确单位 |
| 舍入 | 逐项保留精度，汇总后 `HALF_UP` 保留 1 位小数 | 待确认校方舍入规则 |
| 人工核对 | 未导入真实评分表 | 正式发布前至少 30 组边界样本双人核对并签核；未获授权不发布正式规则 |

## 8. 本轮新增/修改文件总览

- 新增迁移：`V3__growth_schema.sql`、`V4__growth_seed.sql`、`V5__growth_review_source_fallback.sql`
- 新增后端：`growth/**`（4 控制器、13 实体、13 Mapper、7 DTO 类、16 服务/策略类）+ 测试 6 类（`GrowthIntegrationTest`、`GrowthDecisionTest`、`GrowthPlannerTest`、`MealRecommenderTest`、`WeeklyReviewTest`、`GrowthDisabledTest`）
- 修改后端：`HealthCheckApplication.java`（`@MapperScan` 增加 `com.healthcheck.growth.mapper`）、`config/AppProperties.java`（`growth` 配置段）、`application.yml`、`application-test.yml`
- 新增前端：`api/growth.ts`、`utils/growth.ts`、学生端 6 页、教师端 4 页、管理员端 2 页
- 修改前端：`router/index.ts`、`layouts/AppLayout.vue`、`views/student/StudentHome.vue`（综合提升入口）
- 新增测试/证据：`tests/e2e/growth_flow.mjs`、`docs/evidence/growth-*.png`（27 张）
- 文档：本文件、`docs/growth-delivery.md`，并更新 `progress.md`、`api.md`、`database.md`、`deployment.md`、`architecture.md`、`test-record.md`、`demo-script.md`、`README.md`、`.env.example`

> 文件逐项清单与接口、表字段、算法说明见 `docs/growth-delivery.md`。