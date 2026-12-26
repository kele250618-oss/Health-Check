# 综合提升平台（growth 模块）交付说明

> **历史交付稿状态提示（2026-12-26 21:25 第三轮文档同步）**：本文主体记录 2026-12-24/25 的交付过程（含当时 96/134 项测试、学生端模型路由下拉等历史状态），仅作过程档案；该文编写时基线为 Flyway V13、38 张业务表、后端 151 项/16 类、前端 24 文件 94 项；**冻结时点 `a0f2cc9`（2026-12-27 02:18:06；非最终工作区冻结，post-freeze 待 H-04c（H-04c 审计：post-freeze 工作区前端 32/138、品牌 FitInsight、H-02 证据为更名前旧品牌截图/日志、性能 469.009 ms 含并行负载，不作冻结基线））基线为 V1～V14/39 表、17 类 155 项、29 文件 124 项、`browser_flow` 25/25（02:04）、00:53 独立日志 p95 398.5 ms（329.9 历史）**；模型热切换入口已按 AUD-04 收敛到管理端（学生端只读），并新增食物营养库与安全边界说明；请以 `docs/需求实现文档.md`、`docs/database.md`、`docs/api.md` 与本文 7.3～7.4（营养现行口径）为准。

- 项目：《基于大模型的体质健康测试系统设计与实现》→「基于大模型的学生身体素质综合提升平台」
- 日期：2026-12-24　阶段：P0～P6（增量开发，未推倒重写、未删除已有功能与数据、未修改 V1/V2 迁移）
- 数据声明：全部姓名、账号、成绩、训练模板、菜品与周报均为**自编虚构演示数据**；不提供疾病诊断、医疗处方、极端减重或自动加量。

---

## 1. 已实现功能清单

### P0 审查与基础
- 基线核查报告 `docs/growth-baseline.md`：已有/缺失清单、权限矩阵、数据流、演示库隔离与 S 专项待确认清单。
- 功能开关 `GROWTH_ENABLED`（默认 `false`）：关闭时全部新增接口 403 `GROWTH_DISABLED`，原 T01～T06 流程回归通过。
- 分用途授权（`PROFILE` / `TRAINING` / `NUTRITION`）：学生开启、撤回；撤回 `TRAINING` 立即冻结生效计划，撤回 `PROFILE` 立即撤销待复核分析；未授权访问画像/计划/餐食均 403 `CONSENT_REQUIRED`。
- 统一个人健康首页（今天做什么 → 为什么 → 完成后反馈）、授权设置页（隐私说明与用途开关）、操作记录与错误提示。

### P1 多维体质画像与目标模拟
- 五维度（速度 / 下肢爆发力 / 耐力 / 柔韧性 / 力量）+ 单列身体形态；每维展示「已测数 / 配置数」，缺证据显示「未测」，未配置映射显示「未配置」，不编造数据。
- 原始值、单位、得分、权重、贡献、命中区间与规则版本全部来自本人当前已发布修订。
- 优势项目、关注候选（同量表且可比时按单项得分升序，并列由学生选择并提示）。
- 历史可比变化：同规则/分组时按测量方向解释（如 `LOWER` 显示「快 0.30 秒」）；不可比时不出变化、不画线并说明原因。
- 目标成绩模拟：只替换白名单内一个原始值，调用同一纯评分引擎重算，返回前后得分/总分/差额/命中区间；按输入精度取可达值（8.00 秒档需填 7.99 → 90.0，差 +4.0）；`RANGE`（如 BMI）不推断高低方向，关闭模拟；不写回任何成绩。
- ECharts 展示：维度条形图、单项得分、历史趋势（仅可比记录）。

### P2 个性化运动训练计划
- 训练模板库（12 条虚构模板，覆盖无器材/场地/时长/恢复间隔/较轻替代）：管理员录入与提交 → 教师审核启用 → 启用后只读 → 下架阻止新选用并冻结引用中的计划（`TEMPLATE_DISABLED`）。
- 学生选择目标项目、可用星期/时段、场地、器材与单次时长；服务端先过滤资格（已发布成绩、非免测待审/已批准）与模板状态，再按模板匹配、恢复间隔、时长上限、偏好与稳定编号排序枚举候选。
- 预览列出每次训练的原因、替代动作、休息日与「未排课原因」（无可用时段、无匹配模板、恢复间隔不足、目标课次不足等）；无解返回冲突，不擅自提高强度。
- 确认：只传 `previewId + idempotencyKey`，服务端重验归属、有效期（30 分钟）、来源修订与模板版本化快照；同学生同周至多一个生效版本（生成列唯一索引 + 行锁），并发确认只成功一次（409 `PREVIEW_ALREADY_CONFIRMED` / `VERSION_CONFLICT`）。
- 周计划 / 每日任务 / 训练日历 / 历史版本；改期记录 `session_reschedules` 以保留变更历史；暂停与恢复申请。

### P3 训练打卡与动态强度调整
- 打卡：完成 / 部分完成 / 跳过 / 中止；完成与部分完成必须填时长与 RPE（0～10），跳过不填 RPE；中止允许先报不适；同一课次唯一次日志（相同内容重复提交幂等回放且不重复累计，修改内容需携带当前 `expectedVersion`，过期或缺失版本返回 409 `VERSION_CONFLICT`）。
- 独立纯函数决策 `GrowthDecisionPolicy`（按优先级命中首条）：不适 → 立即暂停；中止 → 暂停；跳过 → 保留上限可改期；RPE 高于模板上限且有已审核较轻替代 → 提供替代或休息（学生确认后才变更）；无替代 → 转教师人工调整；其余 → 维持，不自动升级。
- 训练负荷仅展示本人 `Σ(实际分钟 × RPE)` 作为自报活动负荷参考；缺失标注「不完整」，不估算热量或伤病概率。
- 暂停/恢复：暂停后课次不可打卡或改期；恢复需学生主动申请且教师确认（`app.growth.resume-requires-confirm=true`），旧请求晚到不能覆盖暂停。
- 教师调整队列：仅见授权班级学生主动提交的最少信息，处理较轻替代 / 休息 / 人工调整 / 恢复申请（同意/拒绝，带版本校验与审计）。
- 来源失效冻结：成绩更正发布、授权撤回、模板下架时相关计划冻结并说明原因。

### P4 智能饮食推荐
- 食堂菜品库（16 道虚构菜，4 类食物组）与按日期/餐次/档口维护的供应（42 条），管理员可维护价格（分）、供应状态、过敏原、交叉接触、配料完整性、核验时间与启用状态。
- 学生按日期、餐次、预算（分）与忌口/过敏筛选；先硬过滤（停售、核验过期、超预算、忌口冲突、声明过敏时排除冲突及信息不全菜品、交叉接触未知）。
- 构造覆盖主食 / 蛋白质 / 蔬菜三类的组合，复合菜按已审核映射去重计价；按覆盖组数降序、近期重复次数升序、价格升序、编号稳定排序。
- 展示整餐价格、食物组、档口、供应时间、筛选依据与「现场再次核实」提示；支持锁定两道换一道并重新校验整餐约束；无解列出原因、不放宽过敏限制、不生成热量缺口或减重目标。
- 记录本次选择（`meal_selections`）；预算/忌口仅本次请求使用，不落库、不进日志、不进外部模型。
- **2026-12-24 增量：AI 营养估算（蛋白质 / 脂肪）**：组合卡可按 `offerIds` 估算整餐与逐项蛋白质、脂肪；也可自由输入（≤8 项、≤120 字）估算；`POST /api/v1/growth/me/meals/nutrition/estimate`，`NutritionEstimator` 严格校验模型 JSON（字段白名单、条目数/顺序/名称一致、0~300 g），任何失败回退本地食物成分表（15 道菜按编码 + 关键词表）；未收录食物 `known=false`、不给数值、不计入合计；不落库、不写审计、自由输入不保存；不生成热量缺口/减重建议。实测见 `docs/progress.md` 第十节。后续加入**模型路由**（`docs/progress.md` 第十一节）：DeepSeek 账户余额不足返回 HTTP 402 时自动切换智谱备用模型 `glm-5.3-flash`（密钥取系统环境变量 `ZAI_API_KEY`），成功时 `source=MODEL`、`modelName=glm-5.3-flash` 并在 `notices` 写明已自动切换；全部模型失败才回退本地成分表。**2026-12-24 增量：模型路由热切换（`docs/progress.md` 第十二节）**：新增 `ModelRouteRegistry`（内存单例、线程安全）与 `GET/POST /api/v1/growth/ai/model`；三种选择 `auto`（自动路由，默认）/ `primary`（仅 DeepSeek）/ `zhipu:glm-5.3-flash`（仅智谱），立即生效、无需重启；手动模式只调用所选模型，失败直接回退本地成分表并在 `notices` 说明“已手动切换……本次仅使用该模型，不自动切换备用模型”；状态全局共享、不落库不写审计、重启恢复 `AUTO`。前端学生端「食堂搭配」页在「AI 营养估算」上方新增「AI 模型路由」栏（状态文案 + 下拉），切换后清空旧估算结果；`.env` 增加仅用于展示的 `MODEL_PROVIDER=deepseek`。

### P5 大模型智能分析与成长追踪
- 学生周报：周一至周日统计（校区时区 `Asia/Shanghai`），完成率 = 已完成 / 当周已到期且未取消（部分完成单列，分母为零显示「暂无到期任务」）；确定性卡片（出勤、完成率、负荷、改期、复测提示）。
- 复测对照：学生选择另一已发布批次作为基线，复用原 `compare` 可比判定，分列用时、得分、完成率与自报负荷，不把相关性写成因果。
- 教师端：班级固定周汇总（常见关注项目、待处理申请、参与情况）；参与人数小于 5 时隐藏汇总（`small-group-min-students=5`），禁止个人排名。
- 解释生成：候选唯一时规则直接渲染（不调用模型）；多候选且模型开启时仅允许模型在 `allowedChoices` 内原样选择 `{factId, templateId, tipId}`，严格 JSON 校验、事实归属与关联校验、禁止额外字段与越界建议（如提高强度）；超时/未知事实/额外字段/越界均回退为规则首选并记录原因码。
- 复核门槛：默认关闭外部模型（`MODEL_EXTERNAL_ENABLED=false` → `FALLBACK / EXTERNAL_DISABLED`）；教师复核前学生仅见确定性卡片，解释正文不展示；撤回/暂停/来源失效时阻断过期建议。
- 原 `reports` 报告 JSON 与接口未修改。

### P6 优化与测试
- 自动化：后端 96 个测试（含 growth 54 个；2026-12-24 增量后：`NutritionEstimatorTest` 7 个、`GrowthIntegrationTest.a7_nutritionEstimate`/`a8_modelRouteHotSwitch` 2 个、模型路由与热切换 `ConfigurableModelClientTest` 10 个、`ReportGeneratorTest` 路由用例 1 个）通过；前端 `typecheck`、`npm test` 27/27、`npm run build` 通过；浏览器 `growth_flow.mjs` 17/17 通过并输出 29 张截图。
- 迁移：V3/V4/V5 在空库与已有 V1/V2 库上验证通过；独立测试库 Flyway clean + migrate。
- 文档：本文件、`growth-baseline.md`，并更新 `progress.md`、`api.md`、`database.md`、`deployment.md`、`architecture.md`、`test-record.md`、`demo-script.md`、`README.md`、`.env.example`。

---

## 2. 新增和修改的文件清单

### 2.1 数据库迁移（新增，未改旧脚本）
| 文件 | 说明 |
| --- | --- |
| `backend/src/main/resources/db/migration/V3__growth_schema.sql` | 13 张增量表、索引、外键、CHECK 与生成列唯一索引 |
| `backend/src/main/resources/db/migration/V4__growth_seed.sql` | 虚构种子：维度映射 6、训练模板 12、菜品 16、供应 42 |
| `backend/src/main/resources/db/migration/V5__growth_review_source_fallback.sql` | 仅调整 `growth_reviews.model_source` CHECK，允许 `FALLBACK` |

### 2.2 后端新增（`backend/src/main/java/com/healthcheck/growth/`，52 个 Java 文件）
- `config/`：`GrowthConfig`
- `controller/`：`GrowthCommonController`、`GrowthStudentController`、`GrowthTeacherController`、`GrowthAdminController`
- `domain/`：`GrowthConsent`、`DimensionMapping`、`ExerciseTemplate`、`GrowthPlan`、`PlanPreview`、`PlanSession`、`SessionLog`、`PlanAdjustment`、`SessionReschedule`、`Dish`、`MealOffer`、`MealSelection`、`GrowthReview`
- `dto/`：`ConsentDtos`、`ProfileDtos`、`PlanDtos`、`LogDtos`、`MealDtos`、`ReviewDtos`、`TemplateDtos`
- `mapper/`：与 13 表对应的 13 个 Mapper（含只读聚合查询；`ExerciseTemplateMapper`、`GrowthPlanMapper`、`GrowthReviewMapper` 等）
- `service/`：`GrowthAccessService`、`GrowthProfileService`、`PlanPlanner`、`GrowthPlanService`、`GrowthDecisionPolicy`、`GrowthLogService`、`GrowthAdjustmentService`、`MealRecommender`、`GrowthMealService`、`WeeklyReviewBuilder`、`GrowthReviewGenerator`、`GrowthReviewService`、`GrowthTemplateService`、`GrowthLabels`

### 2.3 后端修改
| 文件 | 修改内容 |
| --- | --- |
| `backend/src/main/java/com/healthcheck/HealthCheckApplication.java` | `@MapperScan` 增加 `com.healthcheck.growth.mapper` 包以装配 growth Mapper |
| `backend/src/main/java/com/healthcheck/config/AppProperties.java` | 新增 `growth` 配置段（开关、预览有效期、核验有效小时、小样本阈值等） |
| `backend/src/main/resources/application.yml` | 新增 `app.growth.*`（`GROWTH_ENABLED` 默认 false） |
| `backend/src/test/resources/application-test.yml` | 测试默认 `app.growth.enabled=false` |

### 2.4 后端测试新增（`backend/src/test/java/com/healthcheck/growth/`）
`GrowthIntegrationTest`（15）、`WeeklyReviewTest`（12）、`MealRecommenderTest`（7）、`GrowthDecisionTest`（6）、`GrowthPlannerTest`（4）、`GrowthDisabledTest`（1）。

### 2.5 前端新增（`frontend/src/`）
- `api/growth.ts`、`utils/growth.ts`
- 学生端：`views/student/StudentGrowthOverview.vue`、`StudentGrowthConsents.vue`、`StudentGrowthProfile.vue`、`StudentGrowthPlan.vue`、`StudentGrowthMeals.vue`、`StudentGrowthReviews.vue`
- 教师端：`views/teacher/TeacherGrowthAdjustments.vue`、`TeacherGrowthReviews.vue`、`TeacherGrowthClass.vue`、`TeacherGrowthTemplates.vue`
- 管理员端：`views/admin/AdminGrowthTemplates.vue`、`AdminGrowthCanteen.vue`

### 2.6 前端修改
| 文件 | 修改内容 |
| --- | --- |
| `frontend/src/router/index.ts` | 新增 12 条综合提升路由（全部懒加载、角色守卫覆盖） |
| `frontend/src/layouts/AppLayout.vue` | 三角色菜单新增综合提升入口，修正根入口高亮互斥 |
| `frontend/src/views/student/StudentHome.vue` | 增加综合提升入口卡片（今天做什么 → 为什么 → 完成后反馈） |

### 2.7 测试脚本、证据与配置
- `tests/e2e/growth_flow.mjs`（17 步端到端，无头 Edge/Chromium）
- `docs/evidence/growth-*.png`（29 张：桌面 22 张 `growth-01`～`growth-20` + `growth-08b-nutrition` + `growth-08b-nutrition-manual` + 390 px 移动端 7 张 `growth-m01`～`growth-m07`；见 `docs/test-record.md` 第七节）
- `.env.example` 新增 `GROWTH_ENABLED=false`
- 文档：`docs/growth-baseline.md`、`docs/growth-delivery.md`、`docs/progress.md`、`docs/api.md`、`docs/database.md`、`docs/deployment.md`、`docs/architecture.md`、`docs/test-record.md`、`docs/demo-script.md`、`README.md`

---

## 3. 数据库新增表及字段说明

全表 InnoDB / utf8mb4，`id BIGINT AUTO_INCREMENT` 主键，均带 `created_at`（部分带 `updated_at`）；金额为分（INT），测量值为 DECIMAL，写表带 `version`/`lock_version`。

### 3.1 P0～P1
| 表 | 关键字段 | 约束/索引 |
| --- | --- | --- |
| `growth_consents` | `student_id`、`purpose`（`PROFILE/TRAINING/NUTRITION`）、`version`、`status`（`ACTIVE/WITHDRAWN`）、`granted_at`、`withdrawn_at` | 唯一 `(student_id, purpose)`；CHECK purpose/status |
| `dimension_mappings` | `item_code`、`item_name`、`definition_version`、`dimension_code`（`SPEED/EXPLOSIVE/ENDURANCE/FLEXIBILITY/STRENGTH/BODY`）、`direction`（`LOWER/HIGHER/RANGE`）、`applicable_group`、`enabled` | 唯一 `(item_code, definition_version, applicable_group)` |

### 3.2 P2
| 表 | 关键字段 | 约束/索引 |
| --- | --- | --- |
| `exercise_templates` | `code`、`version`、`name`、`category`、`target_item_code`、`target_dimension`、`venue`、`equipment`、`difficulty`、`description`、`instructions`、`warmup`、`cooldown`、`duration_minutes`（5～120）、`intensity_low/high`（0～10，low≤high）、`recovery_hours`（0～168）、`alternatives`、`stop_tips`、`source`、`status`（`DRAFT/PENDING/ENABLED/DISABLED/REJECTED`）、`created_by`、`reviewed_by`、`reviewed_at`、`review_comment`、`lock_version` | 唯一 `(code, version)`；索引 `(status, target_item_code)` |
| `growth_plans` | `student_id`、`test_id`、`test_revision`、`batch_id`、`week_start`、`goal_item_code`、`goal_item_name`、`status`（`ACTIVE/PAUSED/FROZEN/COMPLETED/CANCELLED`）、`strategy_version`、`source_revision`、`version`、`lock_version`、`pause_reason`、`pause_note`、`freeze_reason`、`confirmed_at`、`paused_at`、`frozen_at`、`active_marker`（生成列：`ACTIVE/PAUSED → 1` else NULL） | 唯一 `(student_id, week_start, active_marker)` 保证同周至多一个生效版；唯一 `(student_id, week_start, version)`；索引 `(student_id, week_start)`、`(test_id, test_revision)` |
| `plan_previews` | `preview_no`（UUID）、`student_id`、`test_id`、`test_revision`、`week_start`、`request_digest`、`request_json`、`result_json`、`feasible`、`status`（`PREVIEW/CONFIRMED/CANCELLED`）、`idempotency_key`、`plan_id`、`expires_at`、`confirmed_at` | 唯一 `preview_no`；唯一 `(student_id, idempotency_key)` |
| `plan_sessions` | `plan_id`、`session_date`、`week_day`（1～7）、`slot`（`MORNING/AFTERNOON/EVENING`）、`start_time`、`template_id`、`template_code`、`template_version`、`template_snapshot`（JSON 快照）、`duration_minutes`、`intensity_low/high`、`reason`、`status`（`SCHEDULED/CANCELLED`）、`version` | 唯一 `(plan_id, session_date, slot)`；索引 `(session_date, plan_id)` |

### 3.3 P3
| 表 | 关键字段 | 约束/索引 |
| --- | --- | --- |
| `session_logs` | `session_id`、`plan_id`、`student_id`、`outcome`（`DONE/PARTIAL/SKIPPED/ABORTED`）、`actual_minutes`（1～600）、`rpe`（0～10）、`discomfort`、`reason_code`、`version` | 唯一 `session_id`（一课次一日志）；索引 `(plan_id, student_id)` |
| `plan_adjustments` | `plan_id`、`student_id`、`session_id`、`type`（`LIGHTER/REST/MANUAL/RESUME`）、`reason_code`、`trigger_type`、`status`（`PENDING/APPROVED/REJECTED/CANCELLED`）、`from_template_code`、`to_template_code`、`old_snapshot`、`new_snapshot`、`note`、`requested_by`、`reviewed_by`、`review_comment`、`reviewed_at`、`version` | 索引 `(plan_id, status)`、`(status, created_at)` |
| `session_reschedules` | `session_id`、`plan_id`、`student_id`、`from_date`、`from_slot`、`to_date`、`to_slot`、`changed_by` | 索引 `session_id`；只增不改，保留改期历史 |

### 3.4 P4
| 表 | 关键字段 | 约束/索引 |
| --- | --- | --- |
| `dishes` | `code`、`name`、`stall`、`food_group`（`STAPLE/PROTEIN/VEGETABLE/MIXED`）、`group_mapping`、`ingredients`、`allergens`、`allergen_info_complete`、`cross_contact`（`NONE/SHARED_EQUIPMENT/UNKNOWN`）、`serving_size_g`、`energy_kcal`、`protein_g`、`fat_g`、`carb_g`、`sodium_mg`（每份营养成分表，可空=未维护，V12）、`enabled`、`lock_version` | 唯一 `code`；营养数值非负 |
| `meal_offers` | `dish_id`、`offer_date`、`meal_type`（`BREAKFAST/LUNCH/DINNER`）、`stall`、`price_cents`（≥0）、`status`（`ON_SALE/SOLD_OUT`）、`verified_at`、`verified_by`、`lock_version` | 唯一 `(dish_id, offer_date, meal_type, stall)`；索引 `(offer_date, meal_type, status)` |
| `meal_selections` | `student_id`、`offer_date`、`meal_type`、`offer_ids` | 索引 `(student_id, offer_date)`；仅记录已选供应编号，不保存预算与忌口明细 |

### 3.5 P5
| 表 | 关键字段 | 约束/索引 |
| --- | --- | --- |
| `growth_reviews` | `student_id`、`week_start`、`source_version`、`status`（`PENDING_REVIEW/APPROVED/REJECTED/REVOKED`）、`content`（JSON）、`model_name`、`model_source`（`TEMPLATE/MODEL/FALLBACK`，V5 调整）、`fallback_reason`、`prompt_version`、`duration_ms`、`requested_by`、`reviewed_by`、`reviewed_at`、`review_comment` | 唯一 `(student_id, week_start, source_version)`；索引 `(status, created_at)` |

---

## 4. 新增接口清单

统一前缀 `/api/v1/growth`，会话 + CSRF 约定沿用；错误结构 `{code, message, fieldErrors}`。详细参数与错误码见 `docs/api.md` 第 12 节。

### 4.1 公共
| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/growth/status` | 功能开关、本人授权与资格状态（未授权/未开启时说明原因） |
| GET | `/growth/labels` | 前端字典（用途、维度、时段、场地、器材、状态、食物组、过敏原、餐次等） |

### 4.2 学生本人（`/growth/me`）
| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/consents` | 三用途授权状态 |
| POST | `/consents/{purpose}/grant` | 开启/重申授权（`{version?}`） |
| POST | `/consents/{purpose}/withdraw` | 撤回授权（冻结计划 / 撤销待复核分析） |
| GET | `/profile?testId=` | 体质画像（默认本人最新已发布修订） |
| POST | `/profile/simulate` | 目标模拟 `{testId, itemCode, value}`（不写回） |
| POST | `/plans/preview` | 生成一周计划预览 `{testId?, focus, days[], slot?, availability[{day,slot}], maxMinutes, equipment[], venue?, targetSessions?}` |
| POST | `/plans/confirm` | 确认计划 `{previewId, idempotencyKey}` |
| GET | `/plans/current` | 当前生效计划（无则 204） |
| GET | `/plans/history` | 历史计划版本 |
| GET | `/plans/calendar?from=&to=` | 训练日历 |
| POST | `/plans/{planId}/pause` | 学生暂停 `{reasonCode?, note?, expectedLockVersion?}` |
| POST | `/plans/{planId}/resume-request` | 申请恢复（需教师确认） |
| POST | `/plans/{planId}/adjustments` | 提交调整申请 `{type, sessionId?, templateCode?, note?}` |
| POST | `/sessions/{sessionId}/log` | 打卡 `{outcome, actualMinutes?, rpe?, discomfort?, reasonCode?, expectedVersion?}` |
| POST | `/sessions/{sessionId}/reschedule` | 改期 `{newDate, slot, expectedVersion}` |
| POST | `/meals/recommend` | 食堂搭配 `{date?, mealType, budgetCents, allergens[], avoidDishCodes[], maxResults?}` |
| POST | `/meals/swap` | 锁定两道换一道 `{..., lockedOfferIds[], replaceOfferId}` |
| POST | `/meals/selections` | 记录本次选择 `{date, mealType, offerIds[]}` |
| GET | `/reviews?weekStart=` | 周报（卡片、统计、复测选项、解释可见性） |
| POST | `/reviews/generate` | 生成/更新周报解释 `{weekStart?, baseTestId?, otherTestId?}` |
| GET | `/reviews/history` | 本人周报记录 |
| POST | `/reviews/{reviewId}/revoke` | 本人撤回周报 |

### 4.3 教师（`/growth/teacher`）
| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/adjustments?classId=&status=` | 授权班级调整/恢复申请队列 |
| POST | `/adjustments/{id}/review` | 审核 `{decision, comment?, expectedVersion?}` |
| GET | `/reviews?classId=&status=` | 周报解释复核队列（待复核/已通过/已驳回） |
| POST | `/reviews/{id}/review` | 复核 `{decision, comment?}` |
| GET | `/classes/{classId}/growth-summary?weekStart=` | 班级成长汇总（<5 人自动隐藏） |
| GET | `/templates?status=` | 模板列表（只读） |
| POST | `/templates/{id}/review` | 审核启用/驳回 `{decision, comment?, expectedLockVersion?}` |
| POST | `/templates/{id}/disable` | 下架（冻结引用计划） |

### 4.4 管理员（`/growth/admin`）
| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/templates?status=` | 模板列表 |
| POST | `/templates` | 新建草稿模板 |
| PUT | `/templates/{id}` | 修改 `DRAFT/REJECTED` 模板 |
| POST | `/templates/{id}/submit` | 提交教师审核（`DRAFT/REJECTED → PENDING`） |
| GET | `/dishes` | 菜品列表 |
| POST | `/dishes` | 新建菜品 |
| PUT | `/dishes/{id}` | 修改菜品（含过敏原信息、交叉接触、启停） |
| GET | `/offers?date=&mealType=` | 供应列表 |
| POST | `/offers` | 新增供应（含核验时间） |
| PUT | `/offers/{id}` | 调价/售罄/重新核验 |

---

## 5. 核心算法及创新点说明

| # | 创新点 | 实现要点（业务逻辑 + 数据库 + 接口 + 前端 + 验收） | 验收 |
| --- | --- | --- | --- |
| 1 | 基于体测数据的多维体质画像 | `dimension_mappings` 带版本与方向；`GrowthProfileService` 从冻结 `results` 取原值/得分/权重/贡献；五维 + 单列 BODY；已测/配置数与「未测」说明；ECharts 条形图 + 来源抽屉；`GET /me/profile`；`StudentGrowthProfile.vue` | A1、A2、A3 |
| 2 | 基于评分规则的目标成绩模拟 | 只读适配器还原输入，白名单单值替换，调用同一纯 `ScoringEngine`；精度/单位/上下界/版本校验；`RANGE` 关闭；按可达精度提示（8.00→7.99）；不写库；`POST /me/profile/simulate`；模拟表单与前后对照 | A1 |
| 3 | 基于时间、场地和器材约束的个性化训练推荐 | 纯 Java `PlanPlanner`：资格/审核/时间/恢复间隔过滤 → 目标匹配 → 稳定排序 → 枚举候选；`plan_previews` 限时 + 幂等 + 版本快照；`growth_plans.active_marker` 唯一索引 + 行锁并发；未排原因与替代动作；预览/确认页与日历 | A4 |
| 4 | 基于 RPE 反馈的动态训练调整 | 纯函数 `GrowthDecisionPolicy` 优先级决策；`session_logs` 唯一课次 + 版本；`Σ(分钟×RPE)` 自报负荷；较轻替代/休息需学生确认；人工调整单 `plan_adjustments`；暂停不可被旧请求覆盖；恢复需教师确认 | A5、A6 |
| 5 | 基于校园食堂实际供应的饮食推荐 | 纯 Java `MealRecommender`：硬过滤（停售/过期/预算/忌口/过敏/信息不全/交叉接触）→ 三类食物组组合 → 复合菜映射去重计价 → 覆盖组数/重复次数/价格/编号排序；锁定两道换一道重校验；无解列原因；预算忌口不落库 | A7 |
| 6 | 基于大模型和规则引擎的可解释性健康分析 | `WeeklyReviewBuilder` 只算事实与候选（模板/建议编号）；`GrowthReviewGenerator` 候选唯一时规则渲染，多候选才调模型且严格白名单/事实归属/关联校验/回退原因码；`growth_reviews` 独立复核状态；教师复核前不展示解释正文；默认无密钥回退 | A8、A9 |
| 7 | 体测→分析→计划→执行→反馈→复测的完整业务闭环 | 当前发布修订 → 画像/模拟 → 计划预览确认 → 打卡与 RPE 决策 → 调整/暂停/恢复 → 周报（含复测对照）→ 新成绩发布后再次画像；各环节均有数据库、接口、页面与自动化/浏览器验证 | A1～A10 |

---

## 6. 前后端启动方式

```powershell
# 0. 依赖：JDK 17（本机 D:\文件\Java\jdk-17.0.17）、Node 20+、MySQL 8（本机隔离实例 127.0.0.1:3307）
# 1. 初始化隔离 MySQL（若尚未启动；不会触碰 3306 服务）
powershell -ExecutionPolicy Bypass -File scripts\dev-mysql.ps1

# 2. 项目根目录 .env：在 .env.example 基础上确认
#    GROWTH_ENABLED=true
#    SERVER_PORT=18080（本机 8080 被占用；默认 8080 时可省略）
#    MODEL_EXTERNAL_ENABLED=false（无密钥时保持关闭，周报走规则回退）

# 3. 后端（Flyway 自动执行 V1～V5；仅首次空库执行）
cd backend
.\mvnw.cmd -DskipTests package
& "D:\文件\Java\jdk-17.0.17\bin\java.exe" -jar target\health-check-backend-1.0.0.jar
# 或：powershell -ExecutionPolicy Bypass -File scripts\run-backend.ps1

# 4. 前端（frontend/.env.local 中 VITE_PROXY_TARGET=http://127.0.0.1:18080）
cd frontend
npm ci
npm run dev        # http://127.0.0.1:5173

# 5. 可选：空库初始化演示成绩（仅全新开发库，拒绝重复执行）
python scripts\seed_demo_flow.py --base http://127.0.0.1:18080

# 6. 端到端验证（需 GROWTH_ENABLED=true 且前后端运行中）
cd tests\e2e
node growth_flow.mjs      # 17 步，输出 docs/evidence/growth-*.png
```

> 关闭扩展：将 `GROWTH_ENABLED=false` 后重启后端即可，原体测流程不受影响；前端综合提升页面会显示「未启用」说明。重置开发库步骤见 `docs/deployment.md` 2.4，重置后重启后端会自动执行 V1～V5。

---

## 7. 测试结果和未验证事项

### 7.1 本轮实测结果（2026-12-24）
| 检查项 | 命令 | 结果 |
| --- | --- | --- |
| 后端单元 + 接口集成测试与打包 | `cd backend && .\mvnw.cmd verify`（随后停旧后端再 `.\mvnw.cmd -B -DskipTests package`） | 测试阶段 96/96 通过（`ApiIntegrationTest` 13、`GrowthIntegrationTest` 17、`WeeklyReviewTest` 12、`NutritionEstimatorTest` 7、`MealRecommenderTest` 7、`GrowthDecisionTest` 6、`GrowthPlannerTest` 4、`GrowthDisabledTest` 1、`ReportGeneratorTest` 10、`ScoringEngineTest` 9、`ConfigurableModelClientTest` 10）；`verify` 的 repackage 因旧后端进程占用 jar 失败（非测试失败），停旧进程后 `package` `BUILD SUCCESS`（jar 33,256,537 字节） |
| 前端类型检查 | `cd frontend && npm run typecheck` | 退出码 0，无错误 |
| 前端单元/组件测试 | `npm test` | 8 个测试文件、27 个用例全部通过 |
| 前端生产构建 | `npm run build` | 退出码 0，生成 `dist/`（13.94s，增长页面均为独立懒加载 chunk） |
| 浏览器端到端（growth） | `cd tests/e2e && node growth_flow.mjs` | 17/17 通过，三个会话无未预期控制台错误，29 张截图输出至 `docs/evidence/growth-*.png`（含 `growth-08b-nutrition.png`、`growth-08b-nutrition-manual.png`） |
| 原体测回归（扩展关闭） | `ApiIntegrationTest`（13 个，`app.growth.enabled=false`）+ `GrowthDisabledTest` | 全部通过 |
| 数据库迁移 | 开发库 `flyway_schema_history` V1～V5 success=1；测试库 Flyway clean + migrate | 通过 |

### 7.2 未验证事项（不写入实测结论）
1. **真实外部大模型调用（2026-12-24 更新）**：`COMPLETED` 模型选择路径与超时/未知事实/额外字段/越界回退均由单元测试以模拟客户端验证；周报接口此前实测为 `FALLBACK / EXTERNAL_DISABLED`。2026-12-24 已用系统环境变量 `DEEPSEEK_API_KEY` 接通 DeepSeek（`deepseek-flash`），密钥认证 200，但账户余额为负（`-0.04` 元）返回 HTTP 402。加入模型路由后：真实后端上主模型 DeepSeek 402 时自动切换智谱备用模型 `glm-5.3-flash`（系统环境变量 `ZAI_API_KEY`），营养估算实测走 `source=MODEL / modelName=glm-5.3-flash`（组合「米饭+番茄炒蛋」18.0 g / 15.6 g，`durationMs=4149`；自由输入「米饭一碗、鸡胸肉 150 克、卤蛋一个」45.2 g / 8.6 g），`notices` 含自动切换说明。模型热切换实测：手动切 `zhipu:glm-5.3-flash` → `MODEL / glm-5.3-flash`（18.7 g / 18.6 g，`durationMs=4446`，含手动切换提示）；手动切 `primary`（DeepSeek 402）→ `LOCAL / HTTP_ERROR`（未回退智谱，16.7 g / 10.6 g，`durationMs=498`）；切回 `auto` → `MODEL / glm-5.3-flash`（18.0 g / 15.5 g，`durationMs=5313`）；未知 key 422 `MODEL_ROUTE_UNAVAILABLE`；教师读取到同一全局状态。浏览器 E2E 17/17 通过，`growth-08b-nutrition-manual.png` 显示手动指定 `glm-5.3-flash`（4368 ms），`growth-08b-nutrition.png` 显示自动路由栏与「模型估算：glm-5.3-flash」。**仍未验证**：DeepSeek 充值后的主模型成功路径；报告/周报由真实模型生成并通过校验的端到端结果（其路由由 `ConfigurableModelClientTest` 与 `ReportGeneratorTest` 模拟 HTTP/桩覆盖）；真实模型对中文食物份量的估算准确性未做人工评阅；多实例部署下路由状态不同步。详见 `docs/progress.md` 第九～十二节与 `docs/deployment.md` 5.1～5.2。
2. **正式评分标准（S 专项）**：未导入校方正式评分表；P1 目标模拟基于 DEMO 规则完成。
3. **P6 对照实验**：固定推荐 vs 约束推荐的 20 份虚构档案盲评实验未执行（无评阅者），实验设计见 `docs/report-comparison-plan.md` 与本文件第 10 节。
4. **真实移动设备与跨浏览器**：仅无头 Edge（Chromium 内核）与 390×844 视口。
5. **生产基础设施**：Nginx/systemd/HTTPS 部署示例未在真实 Linux 服务器执行。
6. **护理/医疗级建议**：系统不做诊断、处方或伤病概率估算；阈值与暂停策略需学校专业人员确认。

### 7.3 2026-12-25 增量：饮食营养参考与食物营养库
- **口径**：学生端“食堂搭配”页升级为「饮食营养参考」（`/student/growth/meals`），不限食堂，校内外食物输入名称与份量即可查能量/蛋白质/脂肪/碳水/钠；去食堂选餐搭配保留为可选区块。
- **三层取数**：菜品档案（每份）→ `food_library`（V13，每 100 克按份量折算，预置 50 条）→ 大模型估算（仅未收录且外部模型启用时）；代码内不再写死任何食物表；未收录且无法估算时显示 `UNKNOWN` 不计入合计。
- **管理员端**：新增「食物营养库」页（`/admin/growth/foods`），可筛选、手动新增/编辑（乐观锁）、停用，以及「大模型检索」（输入 1~5 个食物名 → 只返回可编辑草稿 → 确认后入库，记录 `source=LLM` 与 `modelName`）；外部模型关闭或调用失败、输出不合规分别返回 422 `MODEL_UNAVAILABLE` / `MODEL_CALL_FAILED` / `MODEL_OUTPUT_INVALID`。
- **验证（2026-12-25）**：后端全量 `mvnw.cmd -B test` 133/133（新增 `FoodLibraryServiceTest` 7 项）；前端 typecheck 通过、vitest 29/29、build 通过；开发库迁移至 V13。接口与学生端/管理端页面浏览器实测见 `docs/progress.md` 第 26 节。实测中主模型 DeepSeek 仍返回 HTTP 402，自动切换备用 `glm-5.3-flash`：学生查“米饭一碗、苹果一个、鸡胸肉 150 克”全部命中库（528 千卡），未收录食物由模型估算；AI 检索「黄焖鸡米饭」「螺蛳粉」约 20~23 秒返回草稿并确认入库，再查即命中食物营养库（螺蛳粉一碗 500 g / 600 千卡）。
- **未验证/边界**：DeepSeek 主模型余额问题未解决，仍依赖备用模型；AI 检索耗时 20 秒以上，前端已单独放宽至 60 秒超时；模型给出的营养值与过敏原完整性仅供参考，需专业审核；普通市民用户未新增角色与注册登录（`users.role` 仅 `STUDENT/TEACHER/ADMIN`），当前仅保证食物库与营养查询不依赖学生身份、班级或食堂，后续可拆出通用身份路由复用。

### 7.4 2026-12-25 补充：外出就餐作为一等场景
- **入口**：学生端「饮食营养参考」页顶部按场景切换「外出就餐 / 自由查询 / 食堂选餐（可选）」，默认进入**外出就餐**；不再把食堂选餐当成默认主流程。
- **外出就餐组合**：新增 `GET /api/v1/growth/me/nutrition/foods?keyword=&category=`（需 `NUTRITION` 授权，仅返回启用中的食物营养库记录，≤120 条）。学生可按名称/别名搜索、按类别筛选，点选校外餐馆、外卖、宿舍自选食物加入「这一餐」，选择常见份量或自定义克数，本地按每 100 克折算并合计能量/蛋白质/脂肪/碳水/钠；可勾选忌口过敏原做命中高亮提醒（不保存、不强制过滤），信息不完整/未标注时提示以商家或包装配料表为准；可一键“用自由查询核对这一餐”。组合只存在于当前页面，不落库、不写日志。
- **过敏原贯穿**：`NutritionItemView` 新增 `allergens / allergenLabels / allergenInfoComplete`；菜品档案与营养库条目带中文过敏原与完整性，大模型估算与未收录条目不判断过敏原；自由查询结果表新增「过敏原」列，`notices` 增加过敏原口径提示。
- **管理端**：食物营养库定位为“外出就餐/外卖/食堂选餐”通用底库；管理端文案同步，仍通过手动录入或大模型检索草稿确认入库扩充校外餐饮、外卖、零食饮料数据（不写死在校代码）。
- **验证**：后端全量 134/134；前端 typecheck 通过、vitest 10 文件 32/32（新增 `StudentGrowthMeals.test.ts` 3 项）、build 通过；接口实测见 `docs/progress.md` 第 27 节。**未验证**：内置浏览器本轮视口异常（0x0），未做浏览器端实测；未新增保存校外就餐记录/历史统计，若需要与周报联动须另行确认隐私授权。

---

## 8. 系统操作说明

### 8.1 学生端（`student_a / Demo@1234`）
| 页面 | 地址 | 操作 |
| --- | --- | --- |
| 我的体质档案（首页） | `/student` | 查看当前已发布成绩；首页出现「综合提升」入口卡片，导语随计划状态显示「下一节训练 / 今日已完成 / 去授权」 |
| 综合提升工作台 | `/student/growth` | 三栏视图：今天做什么（当前计划下一课次/说明）、为什么（画像关注项与来源）、完成后反馈（最近打卡与决策提示）；未授权/未开启时给出引导 |
| 授权设置 | `/student/growth/consents` | 逐项开启/撤回「体质画像分析」「个性化训练」「饮食推荐」并查看用途与隐私说明 |
| 体质画像与模拟 | `/student/growth/profile` | 切换已发布批次；查看五维证据卡（已测/未测）、身体形态、优势/关注候选、可比变化；选择项目与目标值进行情景模拟（明确标注不写回、不预测训练效果） |
| 训练计划与打卡 | `/student/growth/plan` | 选择目标项目、可用星期与时段、器材/场地/时长上限 → 预览（原因、替代动作、未排原因）→ 确认；查看周计划与日历；对课次打卡（结果/分钟/RPE/是否不适）；查看决策反馈与自报负荷；申请改期、暂停、恢复或较轻替代 |
| 饮食营养参考（原“食堂搭配”） | `/student/growth/meals` | **默认「外出就餐」**：搜索/按类别筛选启用中的食物营养库，点选食物与份量（常见份量或自定义克数）组合这一餐，本地折算并合计五项营养、提示忌口命中与过敏原信息不完整，可一键带入自由查询核对；**「自由查询」**：输入食物与份量（如“米饭一碗、螺蛳粉一碗、苹果一个”）→ 表格显示来源、匹配名称、折算克数、五项营养、过敏原与合计；**可选「食堂选餐」**：选择日期、餐次、预算、忌口/过敏 → 查看三类组合（价格、档口、食物组、每道菜营养、过敏原、供应时间、依据与现场核实提示）→ 查询本餐营养 → 锁定两道换一道 → 记录这餐 |
| 每周复盘周报 | `/student/growth/reviews` | 选择周与复测基线生成周报；查看确定性卡片与完成率；解释正文在教师复核通过前不展示；可撤回 |

> 「我的提升目标」不单独设页面：目标项目选择在「训练计划与打卡」页，关注项与目标值模拟在「体质画像与模拟」页，完成后的成长记录在「每周复盘周报」与首页入口状态中体现，避免重复入口。

### 8.2 教师端（`teacher1 / Demo@1234`，王老师）
| 页面 | 地址 | 操作 |
| --- | --- | --- |
| 计划调整审核 | `/teacher/growth/adjustments` | 选择授权班级，查看待处理调整/恢复申请（仅学生主动提交的最小信息），同意或拒绝并填写意见 |
| 周报解释复核 | `/teacher/growth/reviews` | 查看学生周报卡片与解释来源/回退原因，复核通过后学生才可见解释正文 |
| 班级成长汇总 | `/teacher/growth/class` | 选择周查看参与人数、完成率、常见关注项、待处理申请；参与人数 <5 时显示隐藏提示 |
| 训练模板治理 | `/teacher/growth/templates` | 查看待审核模板并启用/驳回；下架已启用模板（引用中的计划将被冻结） |

### 8.3 管理员端（`admin / Demo@1234`）
| 页面 | 地址 | 操作 |
| --- | --- | --- |
| 训练模板录入 | `/admin/growth/templates` | 新建/修改草稿模板（项目、场地、器材、难度、时长、用力范围、恢复间隔、替代动作、停止提示、来源），提交教师审核 |
| 食堂菜品与供应 | `/admin/growth/canteen` | 维护菜品（食物组、配料、过敏原、信息完整性、交叉接触、每份营养成分、启停）与按日期/餐次/档口的供应（价格、售罄、重新核验）；头部可跳转「食物营养库」 |
| 食物营养库 | `/admin/growth/foods` | 按名称/别名与类别筛选食物（每 100 克营养、默认与常见份量、过敏原、来源与模型名、启停）；手动新增/编辑（乐观锁）；「大模型检索」输入 1~5 个食物名生成可编辑草稿，核对后单条或全部确认入库（记录来源 LLM 与模型名） |

> 「系统配置」由服务端 `.env` 与 `application.yml` 维护（`GROWTH_ENABLED`、`MODEL_*`、`app.growth.*` 等），不在前端提供修改入口，避免模型密钥与运行参数暴露；管理员端「操作日志」沿用既有 `/admin/audit` 审计页。例外：学生端「饮食营养参考」页提供模型路由热切换（仅切换内存中的调用顺序/指定模型，不暴露密钥、不修改 `.env`，重启后端恢复自动路由），并在食物营养库未收录时调用外部模型估算。

---

## 9. 毕业设计答辩演示流程（综合提升部分，约 10 分钟）

1. **86 分报告**：`student_a` 登录 → 我的体质档案（86.0 = 50 米 8.00 s 80 分 + 立定跳远 205 cm 90 分）→ 综合提升工作台 → 授权三项用途（截图 `growth-01`、`growth-03`）。
2. **模拟跨档**：体质画像页查看五维（速度/爆发力已测，耐力/柔韧/力量「未测」、身体形态单列）→ 模拟 50 米 7.99 秒 → 90.0 分、差 +4.0 → 强调「不写回成绩」（`growth-04`）。
3. **课表冲突再排**：训练计划页选 50 米、周二/周四、20 分钟、无器材 → 预览（排除需器材与超时模板，列出未排原因与替代动作）→ 确认 2 个课次（`growth-05`、`growth-06`）。
4. **高用力反馈调整**：对课次打卡，填写时长与高于模板上限的 RPE → 决策提示「选择已审核的较轻替代或休息，确认后才变更；系统不会自动加量」；演示「不适」立即暂停、恢复需教师确认（`growth-07`）。
5. **食堂换菜**：食堂搭配页选午餐预算 10 元 → 展示 10 元三类组合 → 锁定两道换一道 → 演示预算 9 元无解原因或不放宽过敏限制（`growth-08`、`growth-09`）。
6. **同分进步复盘**：每周复盘周报 → 确定性卡片（完成率、负荷、复测对照）→ 学生生成解释 → 教师复核前解释正文不可见（`growth-10`）→ 教师复核通过（`growth-11`、`growth-12`）→ 学生刷新可见（`growth-16`）。
7. **教师/管理员视角**：班级成长汇总小样本抑制（`growth-13`）、调整审核（`growth-14`）、模板治理（`growth-15`）、管理员模板录入（`growth-18`）、食堂维护（`growth-19`、`growth-20`）。
8. **模型断开与跨班拦截**：说明 `MODEL_EXTERNAL_ENABLED=false` 时周报回退 `FALLBACK / EXTERNAL_DISABLED` 全流程可演示（模拟故障由 `WeeklyReviewTest` 12 个用例覆盖）；`teacher2` 未授权班级访问返回 403 `CLASS_FORBIDDEN`，教师访问学生端综合提升路径跳 `/forbidden`（`growth-m*` 为 390 px 移动端）。

> 完整步骤与截图索引见 `docs/demo-script.md` 第 9 节、`docs/test-record.md` 第七节。

---

## 10. 仍需要人工确认的事项

| 类别 | 事项 | 责任方 |
| --- | --- | --- |
| 正式标准（S） | 校方现行《国家学生体质健康标准》版本、适用分组、输入域/单位/精度/缺测语义、区间、派生公式、加分、封顶、等级与舍入；至少 30 组边界样本双人核对 | 学校体育部门 + 指导教师 |
| 维度映射 | `dimension_mappings` 的 `applicable_group`、方向（尤其 BMI 等 `RANGE` 指标）是否符合学校口径 | 体育教师 |
| 暂停/恢复流程 | 身体不适暂停后的恢复条件（是否需校医/专业确认）、教师可代作哪些操作 | 学校体育部门/校医院 |
| 小样本阈值 | 班级汇总 `<5` 人隐藏是否满足学校隐私要求 | 学校/指导教师 |
| 内容合规 | 12 个训练模板、16 道菜品及其过敏原/交叉接触信息、来源标注需专业审核；上线前替换为校方真实食堂与审核过的动作库 | 体育教师、后勤/食堂 |
| 隐私与留存 | 授权版本号、留存期限、删除任务、备份过期与审计例外审批；正式成绩沿用原管理流程 | 学校信息办/指导教师 |
| 模型配置 | 是否启用外部模型、模型提供方与数据出境/隐私评估、`MODEL_*` 配置与调用范围（当前默认关闭） | 指导教师/学校 |
| 对照实验 | 20 份虚构档案、双评阅者盲评与固定推荐 vs 约束推荐实验的人工记录 | 学生 + 评阅者 |
| 部署 | 真实 Linux 服务器 Nginx/systemd/HTTPS、`APP_COOKIE_SECURE=true` 与 `APP_DEMO_ENABLED=false` | 运维/学生 |
| 演示数据 | 当前开发库含 E2E 运行后的演示状态（学生甲已授权、计划已确认、周报已复核等），答辩前可按 `docs/deployment.md` 2.4 重置后重跑 seed 与 E2E 还原至截图状态 | 学生 |