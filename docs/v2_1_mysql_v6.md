# 增量数据库设计强化版（`V6__ext_v2_schema.sql` 设计稿）

- **替代对象**：原 [8_mysql.md](file:///c:/Users/ASUS/Desktop/Health%20Check/docs/8_mysql.md)
- **兼容基线**：完全对齐 [V1__core_schema.sql](file:///c:/Users/ASUS/Desktop/Health%20Check/backend/src/main/resources/db/migration/V1__core_schema.sql)、[V3__growth_schema.sql](file:///c:/Users/ASUS/Desktop/Health%20Check/backend/src/main/resources/db/migration/V3__growth_schema.sql) 与 [V5__growth_review_source_fallback.sql](file:///c:/Users/ASUS/Desktop/Health%20Check/backend/src/main/resources/db/migration/V5__growth_review_source_fallback.sql)。
- **关键修复清单（相对原 8 张表）**：
  - 统一 `BIGINT`（有符号）、`DATETIME(3)`、`utf8mb4` / `utf8mb4_0900_ai_ci`；补齐全部 FK 与 CHECK 约束（避开 MySQL 8.0 禁止在 CHECK 中引用 FK 列的限制）。
  - **新增 4 张关键缺失表**（8 → 12 张）：`ext_feature_flag`（灰度与一键回退）、`ext_llm_route_rule`（持久化路由规则）、`ext_health_screening`（PAR-Q+/ACSM 健康筛查）、`ext_venue_query_cache`（高德查询级缓存，避免将用户动态距离写死在静态 POI 表）。
  - 扩展 `growth_consents.purpose` CHECK 约束增加 `SCREENING` / `LOCATION` / `PSYCHOLOGY`（沿用 V5 安全写法）。
  - 增加 `default_marker` 生成列唯一索引，防止并发出现两个默认模型；**不在 DB CHECK 中锁死 `is_default=1 → health_status='HEALTHY'`**，以免健康探测写 `UNHEALTHY` 时报错。
  - 增加 `HIGH` 风险数据库级安全兜底：`CHECK (screening_level <> 'HIGH' OR (fitt_vp_draft IS NULL AND state = 'REFERRAL_ONLY'))`。
  - 占位图路径修正为前端 Vite 公共资源 `/placeholders/*.png`（因后端 `spring.web.resources.add-mappings=false`）。
  - 用 `scope_key = '*'` 替代可空 `NULL`，确保 MySQL 唯一索引真正防重复。
  - 补充 `token`、`latency_ms`、`http_status`、`error_code`、`trace_id`、`lock_version`、`expires_at`、`key_version` 等可观测与并发字段。

> [!NOTE]
> 关于 `SCHOOL` 维度：现有仓库 `classes` 表无 `school_id` 字段。单校部署时 `scope_type` 使用 `GLOBAL`/`CLASS`/`BIZ` 即可；如需多校区扩展，请在独立表 `ext_school` + `ext_class_school_rel` 中建立映射，**不要 `ALTER TABLE classes`**。下文 SQL 已保留 `SCHOOL` 枚举供未来无侵入扩展。

---

## 一、Flyway 迁移 SQL 完整脚本（`V6__ext_v2_schema.sql`）

```sql
-- ============================================================================
-- V6 体质健康测试系统 V2.1 增量增强表结构（MySQL 8.0+ / Flyway）
-- 约定：不修改 V1-V5 脚本；全部 InnoDB / utf8mb4 / utf8mb4_0900_ai_ci；
--       主键/外键统一有符号 BIGINT；时间统一 DATETIME(3)。
-- ============================================================================

-- 0. 扩展既有分用途授权表的 purpose 取值（沿用 V5 模式，不改动历史数据）
ALTER TABLE growth_consents DROP CHECK chk_growth_consents_purpose;
ALTER TABLE growth_consents
    ADD CONSTRAINT chk_growth_consents_purpose
        CHECK (purpose IN ('PROFILE', 'TRAINING', 'NUTRITION', 'SCREENING', 'LOCATION', 'PSYCHOLOGY'));

-- 1. 灰度开关与一键回退表（双控：环境变量 V2_EXT_ENABLED + 本表）
CREATE TABLE ext_feature_flag (
    id BIGINT NOT NULL AUTO_INCREMENT,
    flag_key VARCHAR(64) NOT NULL COMMENT '开关键：V2_REPORT_AI / V2_PRESCRIPTION / V2_NUTRITION / V2_VENUE / V2_QUALITY_EVAL 等',
    scope_type VARCHAR(16) NOT NULL DEFAULT 'GLOBAL' COMMENT 'GLOBAL / SCHOOL / CLASS',
    scope_key VARCHAR(64) NOT NULL DEFAULT '*' COMMENT 'GLOBAL 固定为 *；避免 NULL 导致唯一索引失效',
    enabled TINYINT(1) NOT NULL DEFAULT 0,
    description VARCHAR(255) NULL,
    updated_by BIGINT NULL,
    lock_version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_ext_flag_scope (flag_key, scope_type, scope_key),
    KEY idx_ext_flag_lookup (flag_key, enabled),
    CONSTRAINT fk_ext_flag_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT chk_ext_flag_scope_type CHECK (scope_type IN ('GLOBAL', 'SCHOOL', 'CLASS')),
    CONSTRAINT chk_ext_flag_scope_key CHECK (
        (scope_type = 'GLOBAL' AND scope_key = '*') OR (scope_type <> 'GLOBAL' AND scope_key <> '' AND scope_key <> '*')
    )
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = 'V2.1 灰度开关与回退配置表';

-- 2. 模型接入配置表（AES-256-GCM 密文托管 + 单一默认唯一约束）
CREATE TABLE ext_llm_provider_cfg (
    id BIGINT NOT NULL AUTO_INCREMENT,
    provider_code VARCHAR(32) NOT NULL COMMENT 'deepseek / zhipu / openai_compat 等',
    provider_name VARCHAR(64) NOT NULL,
    protocol VARCHAR(24) NOT NULL DEFAULT 'OPENAI_COMPAT' COMMENT '协议适配器编码',
    base_url VARCHAR(255) NOT NULL COMMENT 'HTTPS API Base URL（保存与探测前过 SSRF 校验）',
    model_name VARCHAR(64) NOT NULL COMMENT '配置模型别名',
    api_key_cipher VARCHAR(512) NOT NULL COMMENT 'AES-256-GCM 密文（Base64: iv + ciphertext + tag）',
    api_key_mask VARCHAR(32) NOT NULL COMMENT '掩码回显值，如 sk-****1234',
    key_version INT NOT NULL DEFAULT 1 COMMENT '加密主密钥版本，支持轮换',
    priority INT NOT NULL DEFAULT 100 COMMENT '数值越小优先级越高',
    supports_json_mode TINYINT(1) NOT NULL DEFAULT 1,
    supports_tools TINYINT(1) NOT NULL DEFAULT 0,
    max_tokens INT NOT NULL DEFAULT 1024,
    timeout_ms INT NOT NULL DEFAULT 10000 COMMENT '单次调用超时(ms)',
    max_retries TINYINT NOT NULL DEFAULT 1 COMMENT '仅对可重试错误(429/5xx)生效；401/402/403/404 零重试',
    rate_limit_qpm INT NOT NULL DEFAULT 60,
    daily_token_quota INT NOT NULL DEFAULT 500000,
    cb_error_threshold TINYINT NOT NULL DEFAULT 5 COMMENT '滑动窗口熔断阈值',
    cb_window_seconds INT NOT NULL DEFAULT 60 COMMENT '熔断滑动窗口(s)',
    cb_open_seconds INT NOT NULL DEFAULT 60 COMMENT '熔断打开冷却时间(s)',
    cb_half_open_probes TINYINT NOT NULL DEFAULT 2 COMMENT '半开恢复所需连续成功次数',
    is_default TINYINT(1) NOT NULL DEFAULT 0,
    is_enabled TINYINT(1) NOT NULL DEFAULT 0,
    health_status VARCHAR(16) NOT NULL DEFAULT 'UNKNOWN' COMMENT 'HEALTHY / UNHEALTHY / UNKNOWN',
    last_check_time DATETIME(3) NULL,
    last_error_code VARCHAR(32) NULL,
    last_error_msg VARCHAR(255) NULL COMMENT '脱敏后的最近失败摘要（严禁含密钥）',
    created_by BIGINT NULL,
    updated_by BIGINT NULL,
    lock_version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    -- 仅保证全局最多一个默认主模型；“未通过探测不可晋升默认”由应用层事务校验，以免健康检查写 UNHEALTHY 失败
    default_marker TINYINT GENERATED ALWAYS AS (IF(is_default = 1, 1, NULL)) STORED,
    PRIMARY KEY (id),
    UNIQUE KEY uk_ext_llm_provider_model (provider_code, model_name),
    UNIQUE KEY uk_ext_llm_single_default (default_marker),
    KEY idx_ext_llm_enabled_priority (is_enabled, priority),
    CONSTRAINT fk_ext_llm_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT fk_ext_llm_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT chk_ext_llm_protocol CHECK (protocol IN ('OPENAI_COMPAT', 'DEEPSEEK', 'ZHIPU')),
    CONSTRAINT chk_ext_llm_health CHECK (health_status IN ('HEALTHY', 'UNHEALTHY', 'UNKNOWN')),
    CONSTRAINT chk_ext_llm_timeout CHECK (timeout_ms BETWEEN 500 AND 60000),
    CONSTRAINT chk_ext_llm_retries CHECK (max_retries BETWEEN 0 AND 3),
    CONSTRAINT chk_ext_llm_max_tokens CHECK (max_tokens BETWEEN 64 AND 8192),
    CONSTRAINT chk_ext_llm_cb CHECK (
        cb_error_threshold >= 1 AND cb_window_seconds >= 10
        AND cb_open_seconds >= 10 AND cb_half_open_probes >= 1
    ),
    CONSTRAINT chk_ext_llm_quota CHECK (rate_limit_qpm >= 1 AND daily_token_quota >= 1000)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '多模型接入配置表';

-- 3. 持久化动态路由规则表（修复原设计只有日志无路由状态表的问题）
CREATE TABLE ext_llm_route_rule (
    id BIGINT NOT NULL AUTO_INCREMENT,
    biz_type VARCHAR(32) NOT NULL DEFAULT '*' COMMENT '* / REPORT_EXPLAIN / PRESCRIPTION / NUTRITION / QUALITY_EVAL / WEEKLY_REVIEW',
    scope_type VARCHAR(16) NOT NULL DEFAULT 'GLOBAL' COMMENT 'GLOBAL / SCHOOL / CLASS',
    scope_key VARCHAR(64) NOT NULL DEFAULT '*' COMMENT 'GLOBAL 为 *',
    route_mode VARCHAR(16) NOT NULL DEFAULT 'AUTO' COMMENT 'AUTO(主备熔断) / MANUAL(仅指定模型)',
    target_provider_id BIGINT NOT NULL,
    fallback_provider_id BIGINT NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    updated_by BIGINT NULL,
    lock_version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_ext_route_rule_scope (biz_type, scope_type, scope_key),
    KEY idx_ext_route_target (target_provider_id),
    CONSTRAINT fk_ext_route_target FOREIGN KEY (target_provider_id) REFERENCES ext_llm_provider_cfg (id),
    CONSTRAINT fk_ext_route_fallback FOREIGN KEY (fallback_provider_id) REFERENCES ext_llm_provider_cfg (id) ON DELETE SET NULL,
    CONSTRAINT fk_ext_route_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT chk_ext_route_scope_type CHECK (scope_type IN ('GLOBAL', 'SCHOOL', 'CLASS')),
    CONSTRAINT chk_ext_route_mode CHECK (route_mode IN ('AUTO', 'MANUAL')),
    CONSTRAINT chk_ext_route_biz CHECK (biz_type IN ('*', 'REPORT_EXPLAIN', 'PRESCRIPTION', 'NUTRITION', 'QUALITY_EVAL', 'WEEKLY_REVIEW'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '持久化模型路由规则表';

-- 4. 模型切换与熔断日志表（Append-Only，应用账号仅授予 SELECT/INSERT）
CREATE TABLE ext_llm_switch_log (
    id BIGINT NOT NULL AUTO_INCREMENT,
    trace_id VARCHAR(64) NULL,
    switch_type VARCHAR(16) NOT NULL COMMENT 'MANUAL / HOT_SWAP / HALF_OPEN / RECOVER / RULE_FALLBACK',
    scope_type VARCHAR(16) NOT NULL DEFAULT 'GLOBAL',
    scope_key VARCHAR(64) NOT NULL DEFAULT '*',
    biz_type VARCHAR(32) NULL,
    from_provider VARCHAR(32) NULL,
    from_model VARCHAR(64) NULL,
    to_provider VARCHAR(32) NOT NULL,
    to_model VARCHAR(64) NOT NULL,
    http_status INT NULL,
    error_code VARCHAR(32) NULL COMMENT '如 HTTP_402 / ZHIPU_1302 / TIMEOUT',
    trigger_reason VARCHAR(255) NOT NULL,
    operator_id BIGINT NULL COMMENT '手动切换操作人；系统自动切流为空',
    operator_label VARCHAR(64) NOT NULL DEFAULT 'SYSTEM',
    prev_hash CHAR(64) NULL COMMENT '可选哈希链防篡改：前一条 record_hash',
    record_hash CHAR(64) NULL COMMENT '可选哈希链摘要',
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_ext_switch_time (created_at),
    KEY idx_ext_switch_scope (scope_type, scope_key),
    CONSTRAINT fk_ext_switch_operator FOREIGN KEY (operator_id) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT chk_ext_switch_type CHECK (switch_type IN ('MANUAL', 'HOT_SWAP', 'HALF_OPEN', 'RECOVER', 'RULE_FALLBACK'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '模型切换与熔断日志表（只追加）';

-- 5. 模型输出表（支持可观测、真实模型版本、修订绑定、留存期清理与白名单快照）
CREATE TABLE ext_llm_analysis_output (
    id BIGINT NOT NULL AUTO_INCREMENT,
    trace_id VARCHAR(64) NOT NULL,
    test_record_id BIGINT NULL COMMENT '绑定体测记录时必填；非绑定场景可空',
    test_revision INT NULL COMMENT '生成时的体测修订号，用于检测过期',
    rule_set_id BIGINT NULL,
    subject_user_id BIGINT NULL COMMENT '仅存用户主键，不存姓名/学号',
    biz_type VARCHAR(32) NOT NULL,
    source_type VARCHAR(16) NOT NULL COMMENT 'MODEL / FALLBACK_MODEL / TEMPLATE / RULE_ONLY',
    provider_code VARCHAR(32) NULL,
    config_model_name VARCHAR(64) NULL,
    actual_model_version VARCHAR(80) NULL COMMENT '优先取 API 响应 JSON 的 model 字段',
    prompt_version VARCHAR(32) NOT NULL,
    schema_version VARCHAR(32) NOT NULL DEFAULT 'v1',
    is_fallback_switch TINYINT(1) NOT NULL DEFAULT 0,
    desensitized_input JSON NULL COMMENT '仅允许字段级白名单结构化事实（禁自由文本/PII/过敏原明细）',
    tool_calls_summary JSON NULL COMMENT '只读 Tool 调用摘要（名/耗时/轮次）',
    output_json JSON NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'SUCCESS' COMMENT 'SUCCESS / CONFLICT / FALLBACK_RULE / FAILED / SUPERSEDED',
    http_status INT NULL,
    error_code VARCHAR(32) NULL,
    error_message VARCHAR(255) NULL,
    latency_ms INT NOT NULL DEFAULT 0,
    prompt_tokens INT NULL,
    completion_tokens INT NULL,
    total_tokens INT NULL,
    content_sha256 CHAR(64) NULL COMMENT 'GB 45438-2025 隐式标识校验摘要',
    ai_label_version VARCHAR(24) NOT NULL DEFAULT 'GB45438-2025-v1',
    disclaimer_text VARCHAR(255) NOT NULL DEFAULT 'AI生成参考建议，不替代实测数据与规则计算',
    is_current TINYINT(1) NOT NULL DEFAULT 1,
    expires_at DATETIME(3) NULL COMMENT '脱敏快照保留期限，到期由任务脱敏/清理',
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_ext_out_test_biz (test_record_id, biz_type, is_current),
    KEY idx_ext_out_subject (subject_user_id, created_at),
    KEY idx_ext_out_provider_time (provider_code, created_at),
    KEY idx_ext_out_trace (trace_id),
    CONSTRAINT fk_ext_out_test FOREIGN KEY (test_record_id) REFERENCES tests (id) ON DELETE SET NULL,
    CONSTRAINT fk_ext_out_rule_set FOREIGN KEY (rule_set_id) REFERENCES rule_sets (id) ON DELETE SET NULL,
    CONSTRAINT fk_ext_out_user FOREIGN KEY (subject_user_id) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT chk_ext_out_biz CHECK (biz_type IN ('REPORT_EXPLAIN', 'PRESCRIPTION', 'NUTRITION', 'NUTRITION_TEXT', 'QUALITY_EVAL', 'WEEKLY_REVIEW')),
    CONSTRAINT chk_ext_out_source CHECK (source_type IN ('MODEL', 'FALLBACK_MODEL', 'TEMPLATE', 'RULE_ONLY')),
    CONSTRAINT chk_ext_out_status CHECK (status IN ('SUCCESS', 'CONFLICT', 'FALLBACK_RULE', 'FAILED', 'SUPERSEDED')),
    CONSTRAINT chk_ext_out_latency CHECK (latency_ms >= 0)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '大模型参考分析输出表';

-- 6. AI 审计与人工复核日志表（Append-Only，禁存密钥与敏感自由文本）
CREATE TABLE ext_ai_audit_log (
    id BIGINT NOT NULL AUTO_INCREMENT,
    trace_id VARCHAR(64) NULL,
    analysis_output_id BIGINT NULL,
    event_type VARCHAR(32) NOT NULL COMMENT 'LLM_CALL / CONFLICT_DETECTED / MANUAL_REVIEW / REJECT / EXPORT / CONSENT_PURGE / FLAG_CHANGE',
    conflict_category VARCHAR(32) NULL COMMENT 'NUMERIC / RANKING / FACT_REF / SAFETY_PHRASE / NUTRITION_BOUND / SCHEMA',
    provider_code VARCHAR(32) NULL,
    actual_model_version VARCHAR(80) NULL,
    conflict_detail JSON NULL COMMENT '结构化字段差异（仅指标编码与数值，不含自由文本/PII）',
    reviewer_id BIGINT NULL,
    reviewer_role VARCHAR(20) NULL,
    review_action VARCHAR(16) NULL COMMENT 'APPROVE / REJECT / REVISE / ESCALATE_REFERRAL',
    review_comment VARCHAR(512) NULL,
    prev_hash CHAR(64) NULL,
    record_hash CHAR(64) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_ext_audit_output_event (analysis_output_id, event_type),
    KEY idx_ext_audit_created (created_at),
    KEY idx_ext_audit_reviewer (reviewer_id),
    CONSTRAINT fk_ext_audit_output FOREIGN KEY (analysis_output_id) REFERENCES ext_llm_analysis_output (id) ON DELETE SET NULL,
    CONSTRAINT fk_ext_audit_reviewer FOREIGN KEY (reviewer_id) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT chk_ext_audit_event CHECK (event_type IN ('LLM_CALL', 'CONFLICT_DETECTED', 'MANUAL_REVIEW', 'REJECT', 'EXPORT', 'CONSENT_PURGE', 'FLAG_CHANGE')),
    CONSTRAINT chk_ext_audit_action CHECK (review_action IS NULL OR review_action IN ('APPROVE', 'REJECT', 'REVISE', 'ESCALATE_REFERRAL'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = 'AI审计与人工复核日志表（只追加）';

-- 7. 健康筛查前置表（PAR-Q+ / ACSM 现代运动前筛查算法）
CREATE TABLE ext_health_screening (
    id BIGINT NOT NULL AUTO_INCREMENT,
    student_id BIGINT NOT NULL,
    questionnaire_version VARCHAR(32) NOT NULL DEFAULT 'PARQ-PLUS-ACSM-v1',
    is_regularly_active TINYINT(1) NOT NULL COMMENT '近3个月是否规律中等强度运动(>=3天/周, >=30分/天)',
    has_cmr_disease TINYINT(1) NOT NULL COMMENT '已知心血管/代谢/肾脏疾病',
    has_warning_symptoms TINYINT(1) NOT NULL COMMENT '胸痛/晕厥/不明呼吸困难等警示症状',
    desired_intensity VARCHAR(12) NOT NULL DEFAULT 'MODERATE' COMMENT 'LIGHT / MODERATE / VIGOROUS',
    answers_json JSON NOT NULL COMMENT '结构化布尔答案快照（禁存无关病史自由文本）',
    screening_level VARCHAR(16) NOT NULL COMMENT 'LOW / MEDIUM / HIGH',
    clearance_required TINYINT(1) NOT NULL DEFAULT 0,
    status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' COMMENT 'ACTIVE / EXPIRED / REVOKED',
    valid_until DATETIME(3) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_ext_screen_student (student_id, status, valid_until),
    CONSTRAINT fk_ext_screen_student FOREIGN KEY (student_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT chk_ext_screen_intensity CHECK (desired_intensity IN ('LIGHT', 'MODERATE', 'VIGOROUS')),
    CONSTRAINT chk_ext_screen_level CHECK (screening_level IN ('LOW', 'MEDIUM', 'HIGH')),
    CONSTRAINT chk_ext_screen_status CHECK (status IN ('ACTIVE', 'EXPIRED', 'REVOKED')),
    CONSTRAINT chk_ext_screen_high CHECK (screening_level <> 'HIGH' OR clearance_required = 1)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '健康筛查前置记录表（PAR-Q+/ACSM）';

-- 8. 训练指南与 FITT-VP 处方草案表（联动既有 growth_plans + 高风险 DB 级兜底）
CREATE TABLE ext_training_prescription (
    id BIGINT NOT NULL AUTO_INCREMENT,
    test_record_id BIGINT NOT NULL,
    test_revision INT NOT NULL,
    student_id BIGINT NOT NULL,
    screening_id BIGINT NOT NULL,
    analysis_output_id BIGINT NULL,
    linked_plan_id BIGINT NULL COMMENT '复核通过并导入既有 growth_plans 后的关联 ID',
    weakness_tags VARCHAR(255) NULL,
    screening_level VARCHAR(16) NOT NULL,
    fitt_vp_draft JSON NULL COMMENT '结构化 FITT-VP 六要素草案（HIGH 风险必为 NULL）',
    safety_checks_json JSON NULL COMMENT '规则引擎安全阈值校验明细',
    referral_advice VARCHAR(512) NULL COMMENT 'HIGH 风险转诊/校医咨询建议',
    state VARCHAR(24) NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT/PENDING_REVIEW/APPROVED/REJECTED/REFERRAL_ONLY/FROZEN',
    reviewer_id BIGINT NULL,
    reviewer_role VARCHAR(20) NULL,
    review_comment VARCHAR(512) NULL,
    reviewed_at DATETIME(3) NULL,
    valid_until DATETIME(3) NULL,
    lock_version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_ext_rx_student_state (student_id, state),
    KEY idx_ext_rx_record (test_record_id, test_revision),
    KEY idx_ext_rx_screening (screening_id),
    CONSTRAINT fk_ext_rx_test FOREIGN KEY (test_record_id) REFERENCES tests (id),
    CONSTRAINT fk_ext_rx_student FOREIGN KEY (student_id) REFERENCES users (id),
    CONSTRAINT fk_ext_rx_screening FOREIGN KEY (screening_id) REFERENCES ext_health_screening (id),
    CONSTRAINT fk_ext_rx_output FOREIGN KEY (analysis_output_id) REFERENCES ext_llm_analysis_output (id) ON DELETE SET NULL,
    CONSTRAINT fk_ext_rx_plan FOREIGN KEY (linked_plan_id) REFERENCES growth_plans (id) ON DELETE SET NULL,
    CONSTRAINT fk_ext_rx_reviewer FOREIGN KEY (reviewer_id) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT chk_ext_rx_level CHECK (screening_level IN ('LOW', 'MEDIUM', 'HIGH')),
    CONSTRAINT chk_ext_rx_state CHECK (state IN ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'REFERRAL_ONLY', 'FROZEN')),
    -- 核心安全兜底：高风险个体在数据库层绝不允许写入处方内容或进入执行态
    CONSTRAINT chk_ext_rx_high_guard CHECK (
        screening_level <> 'HIGH' OR (fitt_vp_draft IS NULL AND state IN ('REFERRAL_ONLY', 'FROZEN'))
    )
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = 'FITT-VP 训练方案草案与门控状态机表';

-- 9. 营养参考搭配建议表（对齐非医疗红线与食堂过敏原硬过滤）
CREATE TABLE ext_nutrition_advice (
    id BIGINT NOT NULL AUTO_INCREMENT,
    test_record_id BIGINT NOT NULL,
    test_revision INT NOT NULL,
    student_id BIGINT NOT NULL,
    analysis_output_id BIGINT NULL,
    calc_formula_version VARCHAR(32) NOT NULL COMMENT '如 MIFFLIN-ST-JEOR-MAINTAIN-v1（禁减重缺口）',
    input_metrics_snapshot JSON NOT NULL COMMENT '确定性计算输入（身高/体重/BMI/年龄/性别/活动系数）',
    calc_target_range JSON NOT NULL COMMENT '能量与宏量营养素一般参考区间',
    food_combos_json JSON NULL COMMENT '在区间内结合 dishes/meal_offers 筛选的可替换食物组合',
    allergen_filter_applied TINYINT(1) NOT NULL DEFAULT 1,
    constraint_check_passed TINYINT(1) NOT NULL DEFAULT 1,
    disclaimer_version VARCHAR(32) NOT NULL DEFAULT 'NUTRITION-DISCLAIMER-v1',
    disclaimer_text VARCHAR(255) NOT NULL DEFAULT 'AI生成参考建议，不涉及减重缺口或补剂；特殊健康状况以医嘱为准',
    is_current TINYINT(1) NOT NULL DEFAULT 1,
    expires_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_ext_nut_student (student_id, is_current),
    KEY idx_ext_nut_record (test_record_id, test_revision),
    CONSTRAINT fk_ext_nut_test FOREIGN KEY (test_record_id) REFERENCES tests (id),
    CONSTRAINT fk_ext_nut_student FOREIGN KEY (student_id) REFERENCES users (id),
    CONSTRAINT fk_ext_nut_output FOREIGN KEY (analysis_output_id) REFERENCES ext_llm_analysis_output (id) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '食物营养参考搭配建议表';

-- 10. 高德 POI 静态缓存表（不存动态查询距离，使用 GCJ-02）
CREATE TABLE ext_venue_cache (
    id BIGINT NOT NULL AUTO_INCREMENT,
    poi_id VARCHAR(64) NOT NULL,
    poi_name VARCHAR(128) NOT NULL,
    poi_type_code VARCHAR(32) NOT NULL,
    city_code VARCHAR(16) NULL,
    adcode VARCHAR(16) NULL,
    address VARCHAR(255) NULL,
    tel VARCHAR(64) NULL,
    business_hours VARCHAR(255) NULL,
    rating DECIMAL(3, 1) NULL,
    coord_system VARCHAR(12) NOT NULL DEFAULT 'GCJ02',
    longitude DECIMAL(10, 6) NOT NULL,
    latitude DECIMAL(10, 6) NOT NULL,
    photo_url VARCHAR(512) NULL COMMENT '首选真实图片 URL',
    photos_json JSON NULL COMMENT '高德 v5 photos 数组原文（title/url）',
    photo_source VARCHAR(32) NOT NULL DEFAULT 'AMAP',
    photo_status VARCHAR(16) NOT NULL DEFAULT 'MISSING' COMMENT 'VALID / INVALID / MISSING',
    photo_fail_reason VARCHAR(64) NULL,
    photo_checked_at DATETIME(3) NULL,
    fetched_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ttl_expire_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_ext_venue_poi_id (poi_id),
    KEY idx_ext_venue_type_expire (poi_type_code, ttl_expire_at),
    KEY idx_ext_venue_geo (latitude, longitude),
    CONSTRAINT chk_ext_venue_coord CHECK (coord_system = 'GCJ02'),
    CONSTRAINT chk_ext_venue_photo_status CHECK (photo_status IN ('VALID', 'INVALID', 'MISSING')),
    CONSTRAINT chk_ext_venue_latlng CHECK (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '高德 v5 运动场所 POI 缓存表';

-- 11. 高德周边搜索查询级缓存表（网格化坐标哈希，不保存学生个人精确轨迹）
CREATE TABLE ext_venue_query_cache (
    id BIGINT NOT NULL AUTO_INCREMENT,
    query_hash CHAR(64) NOT NULL COMMENT 'SHA-256(网格化GCJ02坐标 + 半径 + 类型 + sortrule + page)',
    poi_type_code VARCHAR(64) NOT NULL,
    radius_m INT NOT NULL,
    poi_ids_json JSON NOT NULL COMMENT '有序 POI ID 列表（含当时计算的距离米数）',
    result_count INT NOT NULL DEFAULT 0,
    fetched_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ttl_expire_at DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_ext_venue_q_hash (query_hash),
    KEY idx_ext_venue_q_expire (ttl_expire_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '高德周边搜索查询级缓存表（脱敏网格）';

-- 12. 场所占位图配置表（对齐前端 public/placeholders/）
CREATE TABLE ext_venue_placeholder_cfg (
    id BIGINT NOT NULL AUTO_INCREMENT,
    poi_type_code VARCHAR(32) NOT NULL COMMENT 'POI 类型编码或 DEFAULT',
    poi_type_name VARCHAR(64) NOT NULL,
    local_image_path VARCHAR(255) NOT NULL COMMENT '前端静态资源路径，如 /placeholders/gym.png',
    label_text VARCHAR(64) NOT NULL DEFAULT '示意图/暂无图片',
    is_enabled TINYINT(1) NOT NULL DEFAULT 1,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_ext_placeholder_code (poi_type_code)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '场所占位图配置表';

-- 初始化 Feature Flag（全部默认关闭，按阶段灰度开启）
INSERT IGNORE INTO ext_feature_flag (flag_key, scope_type, scope_key, enabled, description) VALUES
('V2_REPORT_AI', 'GLOBAL', '*', 0, 'F1/F6 报告解读增强与只读 Tool Calling'),
('V2_PRESCRIPTION', 'GLOBAL', '*', 0, 'F2/F12 健康筛查门控与 FITT-VP 草案'),
('V2_NUTRITION', 'GLOBAL', '*', 0, 'F3 非医疗营养参考区间与食物组合'),
('V2_VENUE', 'GLOBAL', '*', 0, 'F4/F5 高德 v5 周边场所与图片三态'),
('V2_QUALITY_EVAL', 'GLOBAL', '*', 0, 'F7 综合素质发展性参考描述');

-- 初始化占位图配置（前端需同步放置资源于 frontend/public/placeholders/）
INSERT IGNORE INTO ext_venue_placeholder_cfg (poi_type_code, poi_type_name, local_image_path, label_text) VALUES
('080100', '体育场馆/运动中心', '/placeholders/sports_center.png', '示意图/暂无图片'),
('080101', '游泳馆', '/placeholders/swimming_pool.png', '示意图/暂无图片'),
('080104', '篮球场', '/placeholders/basketball.png', '示意图/暂无图片'),
('080111', '健身中心', '/placeholders/gym.png', '示意图/暂无图片'),
('110101', '公园/跑步步道', '/placeholders/park_track.png', '示意图/暂无图片'),
('DEFAULT', '默认运动场所', '/placeholders/default_venue.png', '示意图/暂无图片');
```

---

## 二、安全回退与运维策略（取代危险的注释 `DROP TABLE`）

1. **常规秒级回退（推荐，不破坏 Flyway 与审计）**：
   - 将环境变量 `V2_EXT_ENABLED=false` 重启，或在线执行 `UPDATE ext_feature_flag SET enabled = 0 WHERE scope_type = 'GLOBAL' AND scope_key = '*';`（≤10s 全量回退纯规则模式）。
2. **仅限测试/隔离库的重建清理**：
   - 在独立测试库（如 `health_check_test`）使用 Flyway Clean；**生产/演示库严禁手工 `DROP TABLE` 任何含审计记录的已迁移表**。
3. **数据库最小权限建议（生产）**：
   - 运行时应用账号对 `ext_llm_switch_log`、`ext_ai_audit_log` 仅授予 `SELECT, INSERT`（禁用 `UPDATE`/`DELETE`），在数据库层兑现真正的 **Append-Only**。
