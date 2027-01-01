# 数据库设计说明

数据库：MySQL 8.0，字符集 `utf8mb4` / 排序规则 `utf8mb4_0900_ai_ci`，存储引擎 InnoDB；数值与分值使用 `DECIMAL`，Java 端统一使用 `BigDecimal`。表结构由 Flyway 管理：

> **2026-12-29 22:35 迁移现状补记（V27）**：当前迁移至 **V27**（`V27__prescription_approval_audit_notifications.sql`），业务表仍 **45 张**、不新增表。V27 仅扩展 `ext_ai_audit_log` 的 `event_type`/`review_action` CHECK（新增 `PRESCRIPTION_SUBMIT`/`PRESCRIPTION_REFERRAL`，动作新增 `SUBMIT`/`ESCALATE`）和 `notifications.type` CHECK（新增 `PRESCRIPTION_APPROVED`/`PRESCRIPTION_REJECTED`/`PRESCRIPTION_REFERRAL`）；不改 V1～V26。2026-12-29 22:35 独立 `health_check_test` 已成功迁移至 V27。以下 V1～V14 清单与表说明均为历史时点。
>
> **2026-12-29 APP-01 一期补记（V26）**：本任务新增 **V26**（当时最高为 V25，按 +1 命名；随后并行会话新增 V27，见上条，当前迁移至 V27），业务表 **45 张** = 前述 44 张 + `app_refresh_tokens`（V26；V25 为既有国标精度对齐迁移 `V25__align_national_item_precision.sql`，不新增表；V27 不新增表）。**V26 增量**：新建 `app_refresh_tokens`（`id, principal_type, principal_id, token_hash, client_type, device_id, credential_version, expires_at, revoked_at, created_at, last_used_at`；`token_hash` 唯一索引、`(principal_type, principal_id, revoked_at)` 与 `expires_at` 索引、`principal_id → users.id` 外键级联删除；仅存 Refresh Token 的 SHA-256 哈希，不存明文；`credential_version` 为签发/轮换时的 `users.credential_version` 快照，用于管理员重置/改密/停用后立即失效）。一期 `principal_type` 仅 `CAMPUS_STUDENT`，复用 `users` 表，不改 `users.role` 枚举、不建 `app_users`、不改 V1～V25 旧迁移。**V23 补充**：`users.must_change_password`（默认 0；管理员重置后置 1，改密成功清零；配合 V15 `credential_version` 使旧会话/旧小程序 Token 失效）。**2026-12-29 晚间验证**：独立 `health_check_test` 执行 `flyway.clean()` + `migrate()` 成功迁移至 V26（`Successfully applied 26 migrations ... now at version v26`）；APP-01 集成测试、后端全量 31 类 242 项通过。下方 V1～V14 清单与表说明保留历史时点，未重构全文。
>
> **当前迁移现状（2026-12-29 20:50 补记；下方 V1～V14 清单与表说明保留历史时点，未重构全文）**：当时迁移至 **V24**（`V24__public_auth_and_roles.sql` 已在 `health_check_test` 迁移成功；工作区未提交），业务表 **44 张** = V1～V14 的 39 张 + `announcements`（V16）+ `score_confirmations`/`score_appeals`（V18）+ `notification_preferences`（V21）+ `auth_verification_codes`（V24）。**V24 增量概要**：先 `DROP CHECK chk_users_role`，为 `users` 增加 `email`（≤120，唯一索引 `uk_users_email`）、`phone`（唯一索引 `uk_users_phone`），重建五角色 CHECK（`STUDENT/TEACHER/ACADEMIC_AFFAIRS/GENERAL_USER/ADMIN`）；新建 `auth_verification_codes`（`id/user_id/purpose/channel/target/code_hash/expires_at/used_at/attempts/created_at`，外键级联删除，用于邮箱/短信 6 位验证码 BCrypt 哈希找回）；V1～V23 未改。**2026-12-29 20:50 最终验证**：独立 `health_check_test` 迁移至 V24（`Successfully applied 24 migrations ... now at version v24`），后端 29 类 225 项通过；2026-12-29 20:59 启动本地后端时开发库 `health_check` 也由 Flyway 自动迁移到 V24（`Successfully applied 1 migration ... now at version v24`）。V1～V23 增量概要：**V15** `users.credential_version`；**V16** `announcements` 表 + `notifications.announcement_id/deleted_at`；**V17** 通知类型 CHECK 扩展（教师事件 `EXEMPTION_SUBMITTED`/`GROWTH_ADJUSTMENT_REQUESTED`/`GROWTH_RESUME_REQUESTED` 等）；**V18** `score_confirmations`/`score_appeals` 两表 + `SCORE_APPEAL_*` 通知类型；**V19** `notifications.archived_by_user`；**V20** `GROWTH_REVIEW_SUBMITTED` 通知类型；**V21** `notification_preferences`（按类型偏好/DND 总开关）；**V22** `notification_preferences` 增加 `dnd_start_time/dnd_end_time/channel_in_app/channel_email/channel_sms/channel_wechat`；**V23** `users.must_change_password`（管理员重置后置 1，改密成功清零）。V15～V24 的逐表/逐列完整清单以 `backend/src/main/resources/db/migration/` 与实际库为准；相关接口/测试见 `docs/api.md` §1.1/§1.2/§15/§16、`docs/progress.md` 末节与 `docs/test-record.md` 末节。下方“14 个迁移/39 张业务表”为 V1～V14 历史口径。

- `V1__core_schema.sql`：全部核心表、索引、外键、CHECK 约束与唯一约束（含“当前发布版”生成列唯一索引）。
- `V2__seed_demo.sql`：虚构账号、演示班级、DEMO 规则与区间、演示批次、报告建议白名单。
- `V3__growth_schema.sql`：综合提升平台（growth 模块）13 张增量表、索引、CHECK 与生成列唯一索引（不改动 V1/V2 表）。
- `V4__growth_seed.sql`：综合提升平台虚构种子（维度映射 6、训练模板 12、菜品 16、供应 42，仅演示/测试用途）。
- `V5__growth_review_source_fallback.sql`：仅调整 `growth_reviews.model_source` 的 CHECK 约束，允许模型回退来源 `FALLBACK`。
- `V6__ext_v2_schema.sql`：V2.0 扩展模块 8 张 `ext_*` 表（模型渠道/切换日志/分析输出/审计日志/训练处方/营养建议/场所缓存/占位图配置）。
- `V7__ext_v2_placeholder_seed.sql`：场所占位图初始种子（幂等 `INSERT IGNORE`）。
- `V8__ext_feature_flag_and_screening.sql`：灰度开关 `ext_feature_flag` 与健康筛查 `ext_health_screening` 2 张表（合计 10 张 `ext_*` 表）。
- `V9__national_items_metadata.sql`：国标体测项目元数据（单位、精度、方向、适用人群等，不改表数量）。
- `V10__ext_consent_purposes.sql`：扩展 `growth_consents.purpose` CHECK 至 6 类（`PROFILE/TRAINING/NUTRITION/LOCATION/SCREENING/PSYCHOLOGY`）。
- `V11__national_standard_rule_set.sql`：`users` 增加 `sex/grade`；写入 GB_2014 大学组正式规则集（8 分组、1004 条规则，含派生/加分/封顶/等级配置）。
- `V12__dish_nutrition_facts.sql`：`dishes` 补充每份营养成分字段（份量克重、能量、蛋白质、脂肪、碳水、钠，未维护保持 NULL）。
- `V13__food_library.sql`：新增通用食物营养库 `food_library`（校内外通用，每 100 克营养、常见份量、过敏原、来源 `SEED/ADMIN/LLM` 与模型名）。
- `V14__notifications.sql`：新增站内通知表 `notifications`（EXAM-04，2026-12-27）：`user_id` FK CASCADE、`type` CHECK（`REPORT_PUBLISHED/EXEMPTION_REVIEWED/MAKEUP_CREATED/SYSTEM`）、`title/content/link`、`read_at`、按用户时间与按用户未读两个索引；通知删除随用户级联。
- 合计（V1～V14 历史口径；当前 V1～V23 为 23 个迁移、43 张业务表，见顶部补记）：**14 个迁移、39 张业务表**（不含 `flyway_schema_history`）：V1 14 张 + V3 13 张 + V6 8 张 + V8 2 张 + V13 1 张 + V14 1 张。
- 应用配置 `spring.flyway.clean-disabled=true`；测试环境才允许 Flyway clean，且只作用于 `TEST_DB_URL` 指向的独立测试库。

## 1. ER 图

```mermaid
erDiagram
    USERS ||--o{ MEMBERS : "班级成员"
    CLASSES ||--o{ MEMBERS : "包含"
    CLASSES ||--o{ BATCHES : "组织批次"
    USERS ||--o{ BATCHES : "创建"
    RULE_SETS ||--o{ RULES : "评分区间"
    ITEMS ||--o{ RULES : "项目编码"
    RULE_SETS ||--o{ BATCHES : "锁定版本"
    BATCHES ||--o{ TESTS : "体测记录"
    USERS ||--o{ TESTS : "学生"
    TESTS ||--o{ RESULTS : "单项明细"
    RULES ||--o{ RESULTS : "命中规则"
    TESTS ||--o{ REPORTS : "解释报告(绑定修订)"
    BATCHES ||--o{ EXEMPTIONS : "免测申请"
    USERS ||--o{ EXEMPTIONS : "学生/申请/审核"
    BATCHES ||--o{ IMPORT_PREVIEWS : "CSV 预检"
    USERS ||--o{ IMPORT_PREVIEWS : "教师"
    ITEMS ||--o{ REPORT_TIPS : "建议归属项目"
    USERS ||--o{ AUDIT_LOGS : "操作人"
    TESTS ||--o| TESTS : "base_test_id 修订基准"

    USERS {
        bigint id PK
        varchar login UK "唯一账号"
        varchar password_hash "BCrypt 哈希"
        varchar display_name
        varchar role "STUDENT/TEACHER/ADMIN"
        tinyint enabled
    }
    CLASSES {
        bigint id PK
        varchar name
        varchar academic_year
        varchar major
        varchar group_code "匹配 rules.group_code"
    }
    MEMBERS {
        bigint id PK
        bigint class_id FK
        bigint user_id FK
        varchar role_in_class "STUDENT/TEACHER"
    }
    ITEMS {
        bigint id PK
        varchar code UK
        varchar name
        varchar unit "计量单位，严格匹配"
        varchar category
        tinyint enabled
    }
    RULE_SETS {
        bigint id PK
        varchar code "与 version 联合唯一"
        int version
        varchar status "DRAFT/ENABLED"
        tinyint is_demo "模拟数据标识"
        json formal_config "正式配置：maxBonus/cap/grades/bonus/derived"
        varchar rounding_mode "SUM_HALF_UP_1"
    }
    RULES {
        bigint id PK
        bigint rule_set_id FK
        varchar group_code
        varchar item_code FK
        varchar unit
        decimal range_lower "含"
        decimal range_upper "不含，NULL=无上界"
        decimal points
        decimal weight
    }
    BATCHES {
        bigint id PK
        bigint class_id FK
        bigint rule_set_id FK
        varchar name
        varchar term
        varchar mode "DEMO/FORMAL"
        varchar status "OPEN/CLOSED"
    }
    TESTS {
        bigint id PK
        bigint batch_id FK
        bigint student_id FK
        int revision "与 batch+student 联合唯一"
        varchar group_code
        bigint rule_set_id FK
        varchar status "DRAFT/SCORED/REVIEWED/PUBLISHED/ARCHIVED"
        varchar attempt_type "REGULAR/MAKEUP"
        decimal total "汇总后 1 位小数，缺项为 NULL"
        decimal bonus_points
        varchar grade
        tinyint is_current "当前发布版"
        bigint base_test_id FK "更正基准版本"
        int lock_version "乐观/并发版本"
        tinyint current_marker "生成列：唯一当前发布约束"
    }
    RESULTS {
        bigint id PK
        bigint test_id FK
        varchar item_code FK
        decimal value "原始值 > 0，最多两位小数"
        varchar unit
        bigint rule_id FK "命中区间"
        decimal points
        decimal contribution "points × weight，4 位小数"
    }
    REPORTS {
        bigint id PK
        bigint test_id FK
        varchar model_name
        varchar prompt_version
        varchar status "PENDING/COMPLETED/FALLBACK/SUPERSEDED"
        json content
        varchar fallback_reason
        datetime reviewed_at
    }
    EXEMPTIONS {
        bigint id PK
        bigint batch_id FK
        bigint student_id FK
        varchar status "PENDING/APPROVED/REJECTED"
        bigint applied_by
        bigint reviewed_by
        varchar review_comment
    }
    IMPORT_PREVIEWS {
        bigint id PK
        char preview_no UK
        bigint batch_id FK
        bigint teacher_id FK
        char file_digest "SHA-256"
        varchar status "READY/INVALID/COMMITTED/EXPIRED"
        json parsed_rows
        int error_count
        json errors
        json result_json "幂等回放结果"
        datetime expires_at
    }
    REPORT_TIPS {
        varchar code PK "T01..."
        varchar item_code FK "NULL=通用建议"
        varchar title
        varchar content
        tinyint approved
        varchar version
    }
    AUDIT_LOGS {
        bigint id PK
        bigint actor_id FK
        varchar action
        varchar target_type
        bigint target_id
        varchar reason
        datetime created_at
    }
```

## 2. 表说明与关键约束

| 表 | 用途 | 关键约束/索引 |
| --- | --- | --- |
| `users` | 账号；角色与启用状态 | `login` 唯一；`CHECK role IN (...)`（V24 起五角色：`STUDENT/TEACHER/ACADEMIC_AFFAIRS/GENERAL_USER/ADMIN`）；密码只保存 BCrypt 哈希；`credential_version`（V15 旧会话失效）；`must_change_password`（V23 管理员重置后强制首次改密）；`email`/`phone`（V24 唯一索引，公开注册必填至少一项用于自助找回） |
| `classes` | 班级与分组编码 | `(name, academic_year)` 唯一；`group_code` 决定批次评分匹配的规则分组 |
| `members` | 班级成员与班内角色 | `(class_id, user_id)` 唯一；学生业务层限制单班级，教师可授权多班级 |
| `items` | 项目字典（编码、名称、单位、分类） | `code` 唯一；被规则引用后业务层锁定单位且禁止停用 |
| `rule_sets` | 规则版本元数据与正式配置 | `(code, version)` 唯一；`status DRAFT/ENABLED`；启用后业务层只读；`is_demo` 控制模拟数据标识 |
| `rules` | 分组/项目评分区间 | 外键 `rule_set_id` 级联删除（仅草稿可改）；`CHECK range_upper IS NULL OR range_lower < range_upper`；`points 0~100`、`weight (0,1]`；索引 `(rule_set_id, group_code, item_code)` |
| `batches` | 体测批次，锁定规则版本 | `mode DEMO/FORMAL`、`status OPEN/CLOSED`；`class_id`、`rule_set_id` 外键；`mode` 由规则 `is_demo` 推导，演示批次不可转正式 |
| `tests` | 学生批次成绩主记录（修订） | `(batch_id, student_id, revision)` 唯一；`rule_set_id` 保存批次锁定版本；`current_marker` 生成列 + 唯一索引 `(batch_id, student_id, current_marker)` 保证每生每批次最多一个 `PUBLISHED` 当前版；`total DECIMAL(6,1)` 缺项为 `NULL` |
| `results` | 单项原始值与评分结果 | `(test_id, item_code)` 唯一；`CHECK value > 0`；`rule_id` 记录命中区间；`contribution DECIMAL(8,4)` 保存加权贡献 |
| `reports` | 报告任务与内容，绑定 `test_id` | 索引 `(test_id, id)`；`content JSON` 只存结构化报告；`reviewed_at` 为教师预览复核时间；状态含 `SUPERSEDED` |
| `exemptions` | 免测申请与审核 | `(batch_id, student_id)` 唯一（驳回后可重置重新申请）；`status PENDING/APPROVED/REJECTED`；可见范围由服务层限制 |
| `import_previews` | CSV 预检记录与幂等结果 | `preview_no` 唯一（UUID）；`file_digest` 为文件 SHA-256；`expires_at` 控制预检有效期；提交时行锁读取并保存 `result_json` |
| `report_tips` | 已审核建议白名单 | `code` 主键；`approved` 控制可用；`item_code` 为空表示通用建议；模型只能返回编号，原文由服务端回填 |
| `audit_logs` | 关键操作审计 | 索引 `actor_id`、`(target_type, target_id)`、`created_at`；不存整份模型输入 |

### 2.1 数值精度

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `rules.range_lower/range_upper`、`rules.points`、`results.value` | `DECIMAL(12,2)` / `DECIMAL(6,2)` | 区间边界与原始值最多两位小数；`points` 0~100 |
| `rules.weight` | `DECIMAL(6,4)` | 权重 4 位小数，分组内按项目去重求和为 1.0000 |
| `results.contribution` | `DECIMAL(8,4)` | 单项得分 × 权重，保留 4 位小数持久化；求和过程使用未舍入值 |
| `tests.total` | `DECIMAL(6,1)` | 汇总后 `HALF_UP` 保留 1 位小数；缺项保持 `NULL` |
| `tests.bonus_points` | `DECIMAL(6,2)` | 正式规则加分合计（受 `maxBonus` 限制） |

## 3. 关键数据流与一致性

1. **评分冻结**：`results` 保存命中 `rule_id`、`points`、`weight`、`contribution` 以及测试的 `rule_set_id`；已启用规则不可修改，因此历史成绩可按原规则版本回看与同版本对比。**跨版本影子复算未实现**（列为后续工作），不得据此宣称支持跨版本重算。
2. **修订链**：`base_test_id` 指向被更正的旧版；发布时在事务内校验 `base_test_id` 必须等于当前发布版，归档旧版并切换 `is_current`。旧 `reports.test_id` 仍指向旧版，不会绑定到新成绩。
3. **CSV 幂等**：预检保存 `preview_no`、SHA-256、合法行与错误；提交在事务中 `SELECT ... FOR UPDATE` 锁定预检记录，已提交时直接回放 `result_json`，不会重复插入 `results`。
4. **报告与成绩解耦**：报告是独立异步任务，模型失败只改变 `reports.status/fallback_reason/content`；成绩 `tests/results` 不受影响。
5. **免测与统计**：`exemptions.status=APPROVED` 计入免测人数并从应测中扣除；不修改历史成绩表，服务层在统计与发布前实时校验。

## 4. 综合提升平台（growth 模块）增量表（V3～V5）

增量模块的数据库约定：全部 InnoDB / utf8mb4；金额使用「分」为单位的 `INT`（`price_cents`），不做浮点比较；测量值与评分值沿用 `DECIMAL`；写表带 `version` 或 `lock_version`；**不修改 V1/V2 的任何表**，训练日志、计划、餐食与周报均与原体测成绩分离。

### 4.1 ER 图（增量部分）

```mermaid
erDiagram
    USERS ||--o{ GROWTH_CONSENTS : "分用途授权"
    USERS ||--o{ GROWTH_PLANS : "学生计划"
    USERS ||--o{ SESSION_LOGS : "打卡"
    USERS ||--o{ MEAL_SELECTIONS : "记录选择"
    USERS ||--o{ GROWTH_REVIEWS : "周报"
    TESTS ||--o{ GROWTH_PLANS : "来源修订"
    BATCHES ||--o{ GROWTH_PLANS : "批次"
    GROWTH_PLANS ||--o{ PLAN_SESSIONS : "课次快照"
    EXERCISE_TEMPLATES ||--o{ PLAN_SESSIONS : "模板来源(快照)"
    PLAN_SESSIONS ||--o| SESSION_LOGS : "每课次至多一条"
    PLAN_SESSIONS ||--o{ SESSION_RESCHEDULES : "改期历史"
    GROWTH_PLANS ||--o{ PLAN_ADJUSTMENTS : "调整/恢复申请"
    PLAN_SESSIONS ||--o{ PLAN_ADJUSTMENTS : "可选关联"
    DISHES ||--o{ MEAL_OFFERS : "按日期餐次供应"
    MEAL_OFFERS ||--o{ MEAL_SELECTIONS : "offer_ids 记录"
    DIMENSION_MAPPINGS }o--|| ITEMS : "item_code"
    GROWTH_PLANS ||--o{ GROWTH_REVIEWS : "按周复盘"
```

### 4.2 表说明与关键约束

| 阶段 | 表 | 用途 | 关键字段与约束 |
| --- | --- | --- | --- |
| P0 | `growth_consents` | 学生分用途授权（V10 已允许 `PROFILE/TRAINING/NUTRITION/LOCATION/SCREENING/PSYCHOLOGY` 6 类） | 唯一 `(student_id, purpose)`；`status ACTIVE/WITHDRAWN`；`granted_at/withdrawn_at`；CHECK purpose/status；当前前端标签与强制门控只覆盖 4 类（`LOCATION` 已强制），`SCREENING/PSYCHOLOGY` 的标签/门控/HIGH 冻结为后续 AI-04 |
| P1 | `dimension_mappings` | 项目 → 体质维度映射（带定义版本与测量方向） | 唯一 `(item_code, definition_version, applicable_group)`；`dimension_code` ∈ SPEED/EXPLOSIVE/ENDURANCE/FLEXIBILITY/STRENGTH/BODY；`direction` ∈ LOWER/HIGHER/RANGE |
| P2 | `exercise_templates` | 运动动作模板（管理员录入、教师审核、版本化） | 唯一 `(code, version)`；`status DRAFT/PENDING/ENABLED/DISABLED/REJECTED`；CHECK 时长 5～120 分钟、强度 0～10 且 low≤high、恢复 0～168 小时；`lock_version` |
| P2 | `growth_plans` | 学生周训练计划（同一周至多一个生效版本） | 生成列 `active_marker = IF(status IN ('ACTIVE','PAUSED'),1,NULL)` + 唯一 `(student_id, week_start, active_marker)`；唯一 `(student_id, week_start, version)`；`status ACTIVE/PAUSED/FROZEN/COMPLETED/CANCELLED`；`test_id/test_revision/batch_id`、`strategy_version`、`source_revision`、`pause_reason/freeze_reason`；`lock_version` |
| P2 | `plan_previews` | 计划预览（绑定本人、限时、幂等确认） | 唯一 `preview_no`（UUID）；唯一 `(student_id, idempotency_key)`；`request_json/result_json`；`feasible`；`status PREVIEW/CONFIRMED/CANCELLED`；`expires_at`；`plan_id` |
| P2 | `plan_sessions` | 计划内每次训练（模板快照） | 唯一 `(plan_id, session_date, slot)`；`week_day 1..7`；`slot MORNING/AFTERNOON/EVENING`；`template_snapshot JSON`；`intensity_low/high`；`status SCHEDULED/CANCELLED`；`version` |
| P3 | `session_logs` | 训练打卡（每课次唯一） | 唯一 `session_id`；`outcome DONE/PARTIAL/SKIPPED/ABORTED`；`rpe 0..10`（可空：跳过）；`actual_minutes 1..600`（可空）；`discomfort`；`reason_code`；`version` |
| P3 | `plan_adjustments` | 调整单（较轻替代/休息/人工调整/恢复申请） | `type LIGHTER/REST/MANUAL/RESUME`；`status PENDING/APPROVED/REJECTED/CANCELLED`；`trigger_type`、`reason_code`；`from/to_template_code`；`old_snapshot/new_snapshot`；`requested_by/reviewed_by/reviewed_at`；`version` |
| P3 | `session_reschedules` | 改期历史（周报按最终有效课次去重） | `session_id, plan_id, student_id, from_date, from_slot, to_date, to_slot, changed_by`；只增不改 |
| P4 | `dishes` | 食堂菜品（食物组、配料、过敏原、交叉接触、每份营养成分表） | 唯一 `code`；`food_group STAPLE/PROTEIN/VEGETABLE/MIXED`；`allergen_info_complete`；`cross_contact NONE/SHARED_EQUIPMENT/UNKNOWN`；`serving_size_g`、`energy_kcal`、`protein_g`、`fat_g`、`carb_g`、`sodium_mg`（可空=未维护，V12）；`lock_version` |
| P4 | `meal_offers` | 菜品按日期/餐次/档口的供应 | 唯一 `(dish_id, offer_date, meal_type, stall)`；`price_cents >= 0`；`status ON_SALE/SOLD_OUT`；`verified_at/verified_by`；索引 `(offer_date, meal_type, status)` |
| P4 | `meal_selections` | 学生记录的当餐选择 | `student_id, offer_date, meal_type, offer_ids`（不保存预算与忌口）；索引 `(student_id, offer_date)` |
| P4 | `food_library` | 通用食物营养库（校内外食物，每 100 克营养、过敏原与常见份量，V13） | 唯一 `name`；`aliases`；`category STAPLE/PROTEIN/VEGETABLE/FRUIT/DAIRY/DRINK/SNACK/MIXED/OTHER`；`energy_kcal_100g`（0~900）、`protein_g_100g/fat_g_100g/carb_g_100g`（0~100）、`sodium_mg_100g`（可空 0~20000）；`default_serving_g`（1~2000）；`serving_label`；`servings_json`；`allergens`；`allergen_info_complete`；`source SEED/ADMIN/LLM`；`model_name`（LLM 来源记录）；`enabled`；`lock_version`；不绑定食堂/班级/学生，供学生端外出就餐页浏览启用记录、营养查询与未来普通市民用户复用 |
| P5 | `growth_reviews` | 周报与阶段性复盘（独立于原 `reports`） | 唯一 `(student_id, week_start, source_version)`；`status PENDING_REVIEW/APPROVED/REJECTED/REVOKED`；`content JSON`；`model_source TEMPLATE/MODEL/FALLBACK`（V5 调整）；`fallback_reason`、`prompt_version`、`duration_ms`、`reviewed_by/reviewed_at` |

### 4.3 演示种子（V4 及后续增量）统计

| 数据 | 数量 | 说明 |
| --- | --- | --- |
| `dimension_mappings` | 30 | 6 条 V4 `applicable_group='*'` 演示兜底 + 24 条 V31 国标大学组专属映射：`UG1_M`～`UG4_M` 为 `run1000`/`vital_capacity`→`ENDURANCE`、`pullup`→`STRENGTH`；`UG1_F`～`UG4_F` 为 `run800`/`vital_capacity`→`ENDURANCE`、`situp`→`STRENGTH`。画像计算时某维度存在当前分组专属映射则不再叠加 `*` 兜底 |
| `exercise_templates` | 17 | V4：12 条（9 `ENABLED`、1 `PENDING`、1 `DRAFT`、1 `DISABLED`，覆盖 `run50`/`jump` 与无器材/场地/恢复间隔/较轻替代）；V32 增补 5 条 `bmi`/`BODY` 已审核 `ENABLED` 演示模板（`BMI_BRISK_WALK`、`BMI_WALK_JOG`、`BMI_LOW_IMPACT_CIRCUIT`、`BMI_INDOOR_STEP`、`BMI_TREADMILL_WALK`），均为中低强度有氧/低冲击自重练习且无需器材 |
| `dishes` | 16 | STAPLE 3、PROTEIN 5、VEGETABLE 4、MIXED 4 |
| `meal_offers` | 42 | 今日 + 明日：早餐 10 在售、午餐 18 在售、晚餐 13 在售 + 1 售罄 |
| `food_library`（V13） | 50 | 15 条由已维护营养的菜品按每份换算为每 100 克（`SEED`，含别名）+ 35 条校外日常食物（主食/蛋白/水果/奶类/饮品/零食等）；管理员与 AI 检索入库追加 |

### 4.4 增量数据流与一致性

1. **画像即时计算不落库**：画像与目标模拟只读 `tests/results/rule_sets/rules` 和 `dimension_mappings`，不写入任何成绩表；模拟结果响应中 `persisted=false`。
2. **计划与模板快照**：确认计划时把所选模板的完整信息写入 `plan_sessions.template_snapshot`（含模板版本）；之后模板下架或修改不影响已确认计划的快照展示，但引用下架模板的执行中计划会被冻结（`freeze_reason=TEMPLATE_DISABLED`）。
3. **同周唯一生效版本**：`growth_plans.active_marker` 生成列唯一索引保证同一学生同一周最多一个 `ACTIVE/PAUSED` 版本；确认事务加行锁并校验预览归属、有效期、模板版本与成绩来源版本，因此并发确认只有一次成功。
4. **打卡不重复累计**：`session_logs.session_id` 唯一；相同内容重复提交直接幂等回放原记录且不重复累计负荷；修改内容必须携带当前 `version`，旧请求晚到返回 `409 VERSION_CONFLICT`，不能覆盖暂停状态。
5. **暂停与恢复**：不适/中止会写 `growth_plans.status=PAUSED`；恢复需学生提交 `RESUME` 调整单并由教师确认（`reviewed_by/reviewed_at`），系统不自动恢复。
6. **周报独立**：`growth_reviews` 与 `reports` 完全分离；复核前接口不下发解释正文；撤回/来源失效时状态变化，过期建议不再展示。
7. **餐食隐私**：`meal_selections` 只保存已选供应编号，预算与忌口仅用于当次请求，不落库、不写访问日志、不进入模型。
8. **营养数据三层取数**：学生营养查询按“菜品档案（每份）→ `food_library`（每 100 克按份量折算）→ 大模型估算（仅未收录时）”取数；`food_library` 是独立通用表，不与 `dishes` 建外键，代码内不内置食物表；管理员维护或 AI 检索确认入库均写 `source`（`SEED/ADMIN/LLM`）与 `model_name`，修改走 `lock_version` 乐观锁；`enabled=0` 的食物不参与查询匹配，也不在学生端外出就餐页展示。学生端外出就餐按 `food_library` 启用记录在页面本地按份量折算组合，不落库、不写审计；查询结果中的过敏原只取自 `dishes`/`food_library` 的 `allergens` 与 `allergen_info_complete`，大模型估算不判断过敏原。

---

## 5. 扩展（ext）与 V2.1 增量表（V6～V14）

> 第三轮文档同步补录；V6/V8 建表脚本未改动 V1/V2/V3 既有表结构（仅 V10/V12 修改 CHECK/新增列）。

### 5.1 `ext_*` 扩展表（共 10 张）

| 迁移 | 表 | 用途 |
| --- | --- | --- |
| V6 | `ext_llm_provider_cfg` | 模型渠道配置（服务商编码/名称、Base URL、模型名、`api_key_cipher` 密文、优先级、超时、重试、启用/默认；接口与日志不回显密钥明文） |
| V6 | `ext_llm_switch_log` | 默认渠道/路由切换记录 |
| V6 | `ext_llm_analysis_output` | 分层报告与综合评分输出（模型/规则回退、模型名、Prompt 版本、时间等） |
| V6 | `ext_ai_audit_log` | 扩展 AI 调用审计（脱敏输入副本、调用/冲突/回退信息；保留期与载荷最小化为后续） |
| V6 | `ext_training_prescription` | FITT-VP 训练处方（学生创建/提交、教师复核、HIGH 风险转诊） |
| V6 | `ext_nutrition_advice` | 扩展营养建议记录 |
| V6 | `ext_venue_cache` | 高德周边 POI 与地点照片缓存（来源/降级/照片状态） |
| V6 | `ext_venue_placeholder_cfg` | 按 POI 类型的本地占位图配置（V7 初始种子） |
| V8 | `ext_feature_flag` | 灰度开关（按业务类型/班级或全局，10 秒 TTL） |
| V8 | `ext_health_screening` | 12 项健康筛查持久化与 `LOW/MEDIUM/HIGH` 分级（V2.1 要求 SCREENING/PSYCHOLOGY 授权与 HIGH 冻结计划，当前尚未完整实现） |

### 5.2 V9～V14 增量说明

- **V9**：`items` 补充国标项目元数据、单位、精度与适用人群（`run50` 进位、其他小数 `HALF_UP`、整数截断由 `MeasurementPrecision` 执行；校方口径待 RES-01 确认）。
- **V10**：`growth_consents.purpose` CHECK 扩展为 6 类，为 SCREENING/PSYCHOLOGY 授权预留；当前应用标签仍为 4 类。
- **V11**：`users` 增加 `sex/grade`；`rule_sets` 新增 `GB_2014`（8 分组）与 1004 条 `rules`；`DEMO_2024` 6 条保留用于回归。
- **V12**：`dishes` 新增 `serving_size_g/energy_kcal/protein_g/fat_g/carb_g/sodium_mg`（可空，未维护为 NULL）。
- **V13**：新增 `food_library`（含别名、类别、每 100 克营养、默认份量/常见份量 JSON、过敏原、完整性、来源、模型名、启用、乐观锁）；与 `dishes` 无外键，供校内外食物与未来通用身份复用。
- **V14**：新增 `notifications` 站内通知表（用户维度单表，类型 CHECK 约束，已读时间戳；`notify()` 写入为尽力而为，随调用方事务回滚）；为 EXAM-04 通知中心提供持久化（详见 `docs/api.md` §15.1）。
- **风险提示**：`ext_ai_audit_log` 与业务 `audit_logs.reason` 仍存自由文本/脱敏副本；`growth_plans.freeze_reason VARCHAR(40)` 可容纳 `HIGH_RISK_SCREENING`，AI-04/AI-05 低成本包无需新迁移（详见 `docs/剩余缺口落地影响面与RES-01用例计划.md`）。
