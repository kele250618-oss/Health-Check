-- =====================================================================
-- V3 学生身体素质综合提升平台（growth 模块）增量表结构
-- 约定：全部 InnoDB / utf8mb4；金额使用分为单位的 INT；测量值使用 DECIMAL；
-- 关键写表带版本列（version / lock_version）以支持并发控制。
-- 不改动 V1/V2 已应用脚本，不触碰既有业务表。
-- =====================================================================

-- P0：分用途同意与撤回
CREATE TABLE growth_consents (
    id BIGINT NOT NULL AUTO_INCREMENT,
    student_id BIGINT NOT NULL,
    purpose VARCHAR(20) NOT NULL,
    version VARCHAR(20) NOT NULL DEFAULT 'v1',
    status VARCHAR(12) NOT NULL DEFAULT 'ACTIVE',
    granted_at DATETIME(3) NULL,
    withdrawn_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_growth_consents_student_purpose (student_id, purpose),
    CONSTRAINT fk_growth_consents_student FOREIGN KEY (student_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT chk_growth_consents_purpose CHECK (purpose IN ('PROFILE', 'TRAINING', 'NUTRITION')),
    CONSTRAINT chk_growth_consents_status CHECK (status IN ('ACTIVE', 'WITHDRAWN'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- P1：项目 → 体质维度映射（带定义版本与测量方向）
CREATE TABLE dimension_mappings (
    id BIGINT NOT NULL AUTO_INCREMENT,
    item_code VARCHAR(30) NOT NULL,
    item_name VARCHAR(60) NOT NULL,
    definition_version VARCHAR(20) NOT NULL DEFAULT 'v1',
    dimension_code VARCHAR(20) NOT NULL,
    direction VARCHAR(8) NOT NULL,
    applicable_group VARCHAR(30) NOT NULL DEFAULT '*',
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_dimension_mappings_item (item_code, definition_version, applicable_group),
    KEY idx_dimension_mappings_group (applicable_group, enabled),
    CONSTRAINT chk_dimension_mappings_dim CHECK (dimension_code IN ('SPEED', 'EXPLOSIVE', 'ENDURANCE', 'FLEXIBILITY', 'STRENGTH', 'BODY')),
    CONSTRAINT chk_dimension_mappings_dir CHECK (direction IN ('LOWER', 'HIGHER', 'RANGE'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- P2：运动动作（单次训练）模板
CREATE TABLE exercise_templates (
    id BIGINT NOT NULL AUTO_INCREMENT,
    code VARCHAR(40) NOT NULL,
    version INT NOT NULL DEFAULT 1,
    name VARCHAR(80) NOT NULL,
    category VARCHAR(30) NOT NULL,
    target_item_code VARCHAR(30) NULL,
    target_dimension VARCHAR(20) NULL,
    venue VARCHAR(20) NOT NULL DEFAULT 'ANY',
    equipment VARCHAR(120) NOT NULL DEFAULT 'NONE',
    difficulty VARCHAR(16) NOT NULL DEFAULT 'BEGINNER',
    description VARCHAR(500) NOT NULL,
    instructions VARCHAR(1000) NOT NULL,
    warmup VARCHAR(500) NOT NULL,
    cooldown VARCHAR(500) NOT NULL,
    duration_minutes INT NOT NULL,
    intensity_low INT NOT NULL,
    intensity_high INT NOT NULL,
    recovery_hours INT NOT NULL DEFAULT 24,
    alternatives VARCHAR(255) NULL,
    stop_tips VARCHAR(500) NOT NULL,
    source VARCHAR(200) NOT NULL DEFAULT '自编虚构模板',
    status VARCHAR(12) NOT NULL DEFAULT 'DRAFT',
    created_by BIGINT NULL,
    reviewed_by BIGINT NULL,
    reviewed_at DATETIME(3) NULL,
    review_comment VARCHAR(300) NULL,
    lock_version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_exercise_templates_code_version (code, version),
    KEY idx_exercise_templates_status (status, target_item_code),
    CONSTRAINT fk_exercise_templates_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT fk_exercise_templates_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT chk_exercise_templates_status CHECK (status IN ('DRAFT', 'PENDING', 'ENABLED', 'DISABLED', 'REJECTED')),
    CONSTRAINT chk_exercise_templates_duration CHECK (duration_minutes >= 5 AND duration_minutes <= 120),
    CONSTRAINT chk_exercise_templates_intensity CHECK (intensity_low >= 0 AND intensity_high <= 10 AND intensity_low <= intensity_high),
    CONSTRAINT chk_exercise_templates_recovery CHECK (recovery_hours >= 0 AND recovery_hours <= 168)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- P2：周训练计划（同一学生同一周至多一个生效版本 ACTIVE/PAUSED）
CREATE TABLE growth_plans (
    id BIGINT NOT NULL AUTO_INCREMENT,
    student_id BIGINT NOT NULL,
    test_id BIGINT NOT NULL,
    test_revision INT NOT NULL,
    batch_id BIGINT NOT NULL,
    week_start DATE NOT NULL,
    goal_item_code VARCHAR(30) NOT NULL,
    goal_item_name VARCHAR(60) NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'ACTIVE',
    strategy_version VARCHAR(30) NOT NULL,
    source_revision VARCHAR(80) NOT NULL,
    version INT NOT NULL DEFAULT 1,
    lock_version INT NOT NULL DEFAULT 0,
    pause_reason VARCHAR(40) NULL,
    pause_note VARCHAR(300) NULL,
    freeze_reason VARCHAR(40) NULL,
    confirmed_at DATETIME(3) NOT NULL,
    paused_at DATETIME(3) NULL,
    frozen_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    active_marker TINYINT GENERATED ALWAYS AS (IF(status IN ('ACTIVE', 'PAUSED'), 1, NULL)) STORED,
    PRIMARY KEY (id),
    UNIQUE KEY uk_growth_plans_active (student_id, week_start, active_marker),
    UNIQUE KEY uk_growth_plans_version (student_id, week_start, version),
    KEY idx_growth_plans_student (student_id, week_start),
    KEY idx_growth_plans_test (test_id, test_revision),
    CONSTRAINT fk_growth_plans_student FOREIGN KEY (student_id) REFERENCES users (id),
    CONSTRAINT fk_growth_plans_test FOREIGN KEY (test_id) REFERENCES tests (id),
    CONSTRAINT fk_growth_plans_batch FOREIGN KEY (batch_id) REFERENCES batches (id),
    CONSTRAINT chk_growth_plans_status CHECK (status IN ('ACTIVE', 'PAUSED', 'FROZEN', 'COMPLETED', 'CANCELLED'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- P2：计划预览（绑定本人、限时、确认幂等）
CREATE TABLE plan_previews (
    id BIGINT NOT NULL AUTO_INCREMENT,
    preview_no CHAR(36) NOT NULL,
    student_id BIGINT NOT NULL,
    test_id BIGINT NOT NULL,
    test_revision INT NOT NULL,
    week_start DATE NOT NULL,
    request_digest CHAR(64) NOT NULL,
    request_json JSON NOT NULL,
    result_json JSON NOT NULL,
    feasible TINYINT(1) NOT NULL DEFAULT 0,
    status VARCHAR(12) NOT NULL DEFAULT 'PREVIEW',
    idempotency_key VARCHAR(80) NULL,
    plan_id BIGINT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    expires_at DATETIME(3) NOT NULL,
    confirmed_at DATETIME(3) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_plan_previews_no (preview_no),
    UNIQUE KEY uk_plan_previews_idem (student_id, idempotency_key),
    KEY idx_plan_previews_student (student_id, created_at),
    CONSTRAINT fk_plan_previews_student FOREIGN KEY (student_id) REFERENCES users (id),
    CONSTRAINT chk_plan_previews_status CHECK (status IN ('PREVIEW', 'CONFIRMED', 'CANCELLED'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- P2：计划内的每次训练（模板快照）
CREATE TABLE plan_sessions (
    id BIGINT NOT NULL AUTO_INCREMENT,
    plan_id BIGINT NOT NULL,
    session_date DATE NOT NULL,
    week_day TINYINT NOT NULL,
    slot VARCHAR(12) NOT NULL,
    start_time TIME NOT NULL,
    template_id BIGINT NOT NULL,
    template_code VARCHAR(40) NOT NULL,
    template_version INT NOT NULL,
    template_snapshot JSON NOT NULL,
    duration_minutes INT NOT NULL,
    intensity_low INT NOT NULL,
    intensity_high INT NOT NULL,
    reason VARCHAR(500) NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'SCHEDULED',
    version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_plan_sessions_slot (plan_id, session_date, slot),
    KEY idx_plan_sessions_date (session_date, plan_id),
    CONSTRAINT fk_plan_sessions_plan FOREIGN KEY (plan_id) REFERENCES growth_plans (id) ON DELETE CASCADE,
    CONSTRAINT chk_plan_sessions_status CHECK (status IN ('SCHEDULED', 'CANCELLED')),
    CONSTRAINT chk_plan_sessions_slot CHECK (slot IN ('MORNING', 'AFTERNOON', 'EVENING')),
    CONSTRAINT chk_plan_sessions_weekday CHECK (week_day BETWEEN 1 AND 7)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- P3：训练打卡（每个课次唯一）
CREATE TABLE session_logs (
    id BIGINT NOT NULL AUTO_INCREMENT,
    session_id BIGINT NOT NULL,
    plan_id BIGINT NOT NULL,
    student_id BIGINT NOT NULL,
    outcome VARCHAR(10) NOT NULL,
    actual_minutes INT NULL,
    rpe INT NULL,
    discomfort TINYINT(1) NOT NULL DEFAULT 0,
    reason_code VARCHAR(30) NULL,
    version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_session_logs_session (session_id),
    KEY idx_session_logs_plan (plan_id, student_id),
    CONSTRAINT fk_session_logs_session FOREIGN KEY (session_id) REFERENCES plan_sessions (id) ON DELETE CASCADE,
    CONSTRAINT fk_session_logs_plan FOREIGN KEY (plan_id) REFERENCES growth_plans (id) ON DELETE CASCADE,
    CONSTRAINT fk_session_logs_student FOREIGN KEY (student_id) REFERENCES users (id),
    CONSTRAINT chk_session_logs_outcome CHECK (outcome IN ('DONE', 'PARTIAL', 'SKIPPED', 'ABORTED')),
    CONSTRAINT chk_session_logs_rpe CHECK (rpe IS NULL OR (rpe >= 0 AND rpe <= 10)),
    CONSTRAINT chk_session_logs_minutes CHECK (actual_minutes IS NULL OR (actual_minutes > 0 AND actual_minutes <= 600))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- P3：调整单（较轻替代 / 休息 / 人工调整 / 恢复申请）
CREATE TABLE plan_adjustments (
    id BIGINT NOT NULL AUTO_INCREMENT,
    plan_id BIGINT NOT NULL,
    student_id BIGINT NOT NULL,
    session_id BIGINT NULL,
    type VARCHAR(16) NOT NULL,
    reason_code VARCHAR(40) NOT NULL,
    trigger_type VARCHAR(30) NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'PENDING',
    from_template_code VARCHAR(40) NULL,
    to_template_code VARCHAR(40) NULL,
    old_snapshot JSON NULL,
    new_snapshot JSON NULL,
    note VARCHAR(300) NULL,
    requested_by BIGINT NOT NULL,
    reviewed_by BIGINT NULL,
    review_comment VARCHAR(300) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    reviewed_at DATETIME(3) NULL,
    version INT NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    KEY idx_plan_adjustments_plan (plan_id, status),
    KEY idx_plan_adjustments_status (status, created_at),
    CONSTRAINT fk_plan_adjustments_plan FOREIGN KEY (plan_id) REFERENCES growth_plans (id) ON DELETE CASCADE,
    CONSTRAINT fk_plan_adjustments_student FOREIGN KEY (student_id) REFERENCES users (id),
    CONSTRAINT chk_plan_adjustments_type CHECK (type IN ('LIGHTER', 'REST', 'MANUAL', 'RESUME')),
    CONSTRAINT chk_plan_adjustments_status CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- P3：改期历史（周报按最终有效课次去重）
CREATE TABLE session_reschedules (
    id BIGINT NOT NULL AUTO_INCREMENT,
    session_id BIGINT NOT NULL,
    plan_id BIGINT NOT NULL,
    student_id BIGINT NOT NULL,
    from_date DATE NOT NULL,
    from_slot VARCHAR(12) NOT NULL,
    to_date DATE NOT NULL,
    to_slot VARCHAR(12) NOT NULL,
    changed_by BIGINT NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_session_reschedules_session (session_id),
    CONSTRAINT fk_session_reschedules_session FOREIGN KEY (session_id) REFERENCES plan_sessions (id) ON DELETE CASCADE,
    CONSTRAINT fk_session_reschedules_plan FOREIGN KEY (plan_id) REFERENCES growth_plans (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- P4：食堂菜品与供应
CREATE TABLE dishes (
    id BIGINT NOT NULL AUTO_INCREMENT,
    code VARCHAR(40) NOT NULL,
    name VARCHAR(80) NOT NULL,
    stall VARCHAR(60) NOT NULL,
    food_group VARCHAR(12) NOT NULL,
    group_mapping VARCHAR(80) NULL,
    ingredients VARCHAR(300) NOT NULL,
    allergens VARCHAR(120) NOT NULL DEFAULT 'NONE',
    allergen_info_complete TINYINT(1) NOT NULL DEFAULT 1,
    cross_contact VARCHAR(20) NOT NULL DEFAULT 'NONE',
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    lock_version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_dishes_code (code),
    CONSTRAINT chk_dishes_group CHECK (food_group IN ('STAPLE', 'PROTEIN', 'VEGETABLE', 'MIXED')),
    CONSTRAINT chk_dishes_cross CHECK (cross_contact IN ('NONE', 'SHARED_EQUIPMENT', 'UNKNOWN'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE meal_offers (
    id BIGINT NOT NULL AUTO_INCREMENT,
    dish_id BIGINT NOT NULL,
    offer_date DATE NOT NULL,
    meal_type VARCHAR(10) NOT NULL,
    stall VARCHAR(60) NOT NULL,
    price_cents INT NOT NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'ON_SALE',
    verified_at DATETIME(3) NOT NULL,
    verified_by BIGINT NULL,
    lock_version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_meal_offers_slot (dish_id, offer_date, meal_type, stall),
    KEY idx_meal_offers_query (offer_date, meal_type, status),
    CONSTRAINT fk_meal_offers_dish FOREIGN KEY (dish_id) REFERENCES dishes (id) ON DELETE CASCADE,
    CONSTRAINT fk_meal_offers_verified_by FOREIGN KEY (verified_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT chk_meal_offers_price CHECK (price_cents >= 0),
    CONSTRAINT chk_meal_offers_status CHECK (status IN ('ON_SALE', 'SOLD_OUT')),
    CONSTRAINT chk_meal_offers_meal CHECK (meal_type IN ('BREAKFAST', 'LUNCH', 'DINNER'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE meal_selections (
    id BIGINT NOT NULL AUTO_INCREMENT,
    student_id BIGINT NOT NULL,
    offer_date DATE NOT NULL,
    meal_type VARCHAR(10) NOT NULL,
    offer_ids VARCHAR(120) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_meal_selections_student (student_id, offer_date)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- P5：周报与阶段性复盘（独立于原成绩报告 reports）
CREATE TABLE growth_reviews (
    id BIGINT NOT NULL AUTO_INCREMENT,
    student_id BIGINT NOT NULL,
    week_start DATE NOT NULL,
    source_version VARCHAR(80) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING_REVIEW',
    content JSON NOT NULL,
    model_name VARCHAR(100) NOT NULL,
    model_source VARCHAR(10) NOT NULL,
    fallback_reason VARCHAR(60) NULL,
    prompt_version VARCHAR(30) NOT NULL,
    duration_ms INT NOT NULL DEFAULT 0,
    requested_by BIGINT NOT NULL,
    reviewed_by BIGINT NULL,
    reviewed_at DATETIME(3) NULL,
    review_comment VARCHAR(300) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_growth_reviews_source (student_id, week_start, source_version),
    KEY idx_growth_reviews_status (status, created_at),
    CONSTRAINT fk_growth_reviews_student FOREIGN KEY (student_id) REFERENCES users (id),
    CONSTRAINT chk_growth_reviews_status CHECK (status IN ('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'REVOKED')),
    CONSTRAINT chk_growth_reviews_source CHECK (model_source IN ('TEMPLATE', 'MODEL', 'RULE'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;