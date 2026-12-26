-- =====================================================================
-- V1 核心表结构：账号、班级、规则、批次、体测、报告、免测、审计与导入预检
-- 约定：全部 InnoDB / utf8mb4；原始值与分值使用 DECIMAL；区间左闭右开。
-- =====================================================================

CREATE TABLE users (
    id BIGINT NOT NULL AUTO_INCREMENT,
    login VARCHAR(50) NOT NULL,
    password_hash VARCHAR(100) NOT NULL,
    display_name VARCHAR(50) NOT NULL,
    role VARCHAR(20) NOT NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_users_login (login),
    CONSTRAINT chk_users_role CHECK (role IN ('STUDENT', 'TEACHER', 'ADMIN'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE classes (
    id BIGINT NOT NULL AUTO_INCREMENT,
    name VARCHAR(100) NOT NULL,
    academic_year VARCHAR(20) NOT NULL,
    major VARCHAR(100) NULL,
    group_code VARCHAR(30) NOT NULL DEFAULT 'DEMO',
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_classes_name_year (name, academic_year)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE members (
    id BIGINT NOT NULL AUTO_INCREMENT,
    class_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    role_in_class VARCHAR(20) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_members_class_user (class_id, user_id),
    KEY idx_members_user (user_id),
    CONSTRAINT fk_members_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
    CONSTRAINT fk_members_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT chk_members_role CHECK (role_in_class IN ('STUDENT', 'TEACHER'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE items (
    id BIGINT NOT NULL AUTO_INCREMENT,
    code VARCHAR(30) NOT NULL,
    name VARCHAR(60) NOT NULL,
    unit VARCHAR(16) NOT NULL,
    category VARCHAR(30) NOT NULL DEFAULT '体质',
    description VARCHAR(255) NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_items_code (code)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE rule_sets (
    id BIGINT NOT NULL AUTO_INCREMENT,
    code VARCHAR(30) NOT NULL,
    name VARCHAR(100) NOT NULL,
    version INT NOT NULL,
    source VARCHAR(200) NOT NULL,
    scope VARCHAR(200) NOT NULL,
    rounding_mode VARCHAR(30) NOT NULL DEFAULT 'SUM_HALF_UP_1',
    status VARCHAR(16) NOT NULL DEFAULT 'DRAFT',
    is_demo TINYINT(1) NOT NULL DEFAULT 0,
    formal_config JSON NULL,
    notes VARCHAR(500) NULL,
    created_by BIGINT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    published_by BIGINT NULL,
    published_at DATETIME(3) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_rule_sets_code_version (code, version),
    KEY idx_rule_sets_status (status),
    CONSTRAINT fk_rule_sets_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT fk_rule_sets_published_by FOREIGN KEY (published_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT chk_rule_sets_status CHECK (status IN ('DRAFT', 'ENABLED'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE rules (
    id BIGINT NOT NULL AUTO_INCREMENT,
    rule_set_id BIGINT NOT NULL,
    group_code VARCHAR(30) NOT NULL,
    item_code VARCHAR(30) NOT NULL,
    unit VARCHAR(16) NOT NULL,
    range_lower DECIMAL(12, 2) NOT NULL,
    range_upper DECIMAL(12, 2) NULL,
    points DECIMAL(6, 2) NOT NULL,
    weight DECIMAL(6, 4) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_rules_lookup (rule_set_id, group_code, item_code),
    KEY idx_rules_item (item_code),
    CONSTRAINT fk_rules_rule_set FOREIGN KEY (rule_set_id) REFERENCES rule_sets (id) ON DELETE CASCADE,
    CONSTRAINT fk_rules_item FOREIGN KEY (item_code) REFERENCES items (code) ON UPDATE CASCADE,
    CONSTRAINT chk_rules_bounds CHECK (range_upper IS NULL OR range_lower < range_upper),
    CONSTRAINT chk_rules_points CHECK (points >= 0 AND points <= 100),
    CONSTRAINT chk_rules_weight CHECK (weight > 0 AND weight <= 1)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE batches (
    id BIGINT NOT NULL AUTO_INCREMENT,
    class_id BIGINT NOT NULL,
    name VARCHAR(100) NOT NULL,
    term VARCHAR(40) NOT NULL,
    rule_set_id BIGINT NOT NULL,
    mode VARCHAR(10) NOT NULL DEFAULT 'DEMO',
    status VARCHAR(10) NOT NULL DEFAULT 'OPEN',
    created_by BIGINT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    closed_at DATETIME(3) NULL,
    PRIMARY KEY (id),
    KEY idx_batches_class (class_id),
    KEY idx_batches_rule_set (rule_set_id),
    CONSTRAINT fk_batches_class FOREIGN KEY (class_id) REFERENCES classes (id),
    CONSTRAINT fk_batches_rule_set FOREIGN KEY (rule_set_id) REFERENCES rule_sets (id),
    CONSTRAINT fk_batches_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT chk_batches_mode CHECK (mode IN ('DEMO', 'FORMAL')),
    CONSTRAINT chk_batches_status CHECK (status IN ('OPEN', 'CLOSED'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE tests (
    id BIGINT NOT NULL AUTO_INCREMENT,
    batch_id BIGINT NOT NULL,
    student_id BIGINT NOT NULL,
    revision INT NOT NULL DEFAULT 1,
    group_code VARCHAR(30) NOT NULL,
    rule_set_id BIGINT NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'DRAFT',
    attempt_type VARCHAR(10) NOT NULL DEFAULT 'REGULAR',
    total DECIMAL(6, 1) NULL,
    bonus_points DECIMAL(6, 2) NOT NULL DEFAULT 0,
    grade VARCHAR(30) NULL,
    is_current TINYINT(1) NOT NULL DEFAULT 0,
    base_test_id BIGINT NULL,
    lock_version INT NOT NULL DEFAULT 0,
    created_by BIGINT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    scored_at DATETIME(3) NULL,
    reviewed_by BIGINT NULL,
    reviewed_at DATETIME(3) NULL,
    review_comment VARCHAR(500) NULL,
    published_by BIGINT NULL,
    published_at DATETIME(3) NULL,
    archived_at DATETIME(3) NULL,
    current_marker TINYINT GENERATED ALWAYS AS (IF(is_current = 1 AND status = 'PUBLISHED', 1, NULL)) STORED,
    PRIMARY KEY (id),
    UNIQUE KEY uk_tests_batch_student_revision (batch_id, student_id, revision),
    UNIQUE KEY uk_tests_current_published (batch_id, student_id, current_marker),
    KEY idx_tests_batch_status (batch_id, status),
    KEY idx_tests_student (student_id, status, is_current),
    KEY idx_tests_rule_set (rule_set_id),
    KEY idx_tests_base (base_test_id),
    CONSTRAINT fk_tests_batch FOREIGN KEY (batch_id) REFERENCES batches (id),
    CONSTRAINT fk_tests_student FOREIGN KEY (student_id) REFERENCES users (id),
    CONSTRAINT fk_tests_rule_set FOREIGN KEY (rule_set_id) REFERENCES rule_sets (id),
    CONSTRAINT fk_tests_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT fk_tests_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT fk_tests_published_by FOREIGN KEY (published_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT fk_tests_base FOREIGN KEY (base_test_id) REFERENCES tests (id) ON DELETE SET NULL,
    CONSTRAINT chk_tests_status CHECK (status IN ('DRAFT', 'SCORED', 'REVIEWED', 'PUBLISHED', 'ARCHIVED')),
    CONSTRAINT chk_tests_attempt CHECK (attempt_type IN ('REGULAR', 'MAKEUP'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE results (
    id BIGINT NOT NULL AUTO_INCREMENT,
    test_id BIGINT NOT NULL,
    item_code VARCHAR(30) NOT NULL,
    value DECIMAL(12, 2) NOT NULL,
    unit VARCHAR(16) NOT NULL,
    rule_id BIGINT NULL,
    points DECIMAL(6, 2) NULL,
    contribution DECIMAL(8, 4) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_results_test_item (test_id, item_code),
    KEY idx_results_rule (rule_id),
    CONSTRAINT fk_results_test FOREIGN KEY (test_id) REFERENCES tests (id) ON DELETE CASCADE,
    CONSTRAINT fk_results_item FOREIGN KEY (item_code) REFERENCES items (code) ON UPDATE CASCADE,
    CONSTRAINT fk_results_rule FOREIGN KEY (rule_id) REFERENCES rules (id) ON DELETE SET NULL,
    CONSTRAINT chk_results_value CHECK (value > 0)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE reports (
    id BIGINT NOT NULL AUTO_INCREMENT,
    test_id BIGINT NOT NULL,
    model_name VARCHAR(100) NOT NULL,
    prompt_version VARCHAR(30) NOT NULL,
    status VARCHAR(16) NOT NULL,
    content JSON NULL,
    fallback_reason VARCHAR(80) NULL,
    error_detail VARCHAR(500) NULL,
    reviewed_by BIGINT NULL,
    reviewed_at DATETIME(3) NULL,
    created_by BIGINT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_reports_test (test_id, id),
    KEY idx_reports_status (status),
    CONSTRAINT fk_reports_test FOREIGN KEY (test_id) REFERENCES tests (id) ON DELETE CASCADE,
    CONSTRAINT fk_reports_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT fk_reports_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT chk_reports_status CHECK (status IN ('PENDING', 'COMPLETED', 'FALLBACK', 'SUPERSEDED'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE exemptions (
    id BIGINT NOT NULL AUTO_INCREMENT,
    batch_id BIGINT NOT NULL,
    student_id BIGINT NOT NULL,
    reason VARCHAR(500) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    applied_by BIGINT NULL,
    reviewed_by BIGINT NULL,
    review_comment VARCHAR(500) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    reviewed_at DATETIME(3) NULL,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_exemptions_batch_student (batch_id, student_id),
    KEY idx_exemptions_batch_status (batch_id, status),
    KEY idx_exemptions_student (student_id),
    CONSTRAINT fk_exemptions_batch FOREIGN KEY (batch_id) REFERENCES batches (id),
    CONSTRAINT fk_exemptions_student FOREIGN KEY (student_id) REFERENCES users (id),
    CONSTRAINT fk_exemptions_applied_by FOREIGN KEY (applied_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT fk_exemptions_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT chk_exemptions_status CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE import_previews (
    id BIGINT NOT NULL AUTO_INCREMENT,
    preview_no CHAR(36) NOT NULL,
    batch_id BIGINT NOT NULL,
    teacher_id BIGINT NOT NULL,
    filename VARCHAR(255) NOT NULL,
    file_digest CHAR(64) NOT NULL,
    status VARCHAR(16) NOT NULL,
    parsed_rows JSON NULL,
    error_count INT NOT NULL DEFAULT 0,
    errors JSON NULL,
    result_json JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    expires_at DATETIME(3) NOT NULL,
    committed_at DATETIME(3) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_import_previews_no (preview_no),
    KEY idx_import_previews_batch (batch_id, teacher_id),
    CONSTRAINT fk_import_previews_batch FOREIGN KEY (batch_id) REFERENCES batches (id) ON DELETE CASCADE,
    CONSTRAINT fk_import_previews_teacher FOREIGN KEY (teacher_id) REFERENCES users (id),
    CONSTRAINT chk_import_previews_status CHECK (status IN ('READY', 'INVALID', 'COMMITTED', 'EXPIRED'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE report_tips (
    code VARCHAR(12) NOT NULL,
    item_code VARCHAR(30) NULL,
    title VARCHAR(80) NOT NULL,
    content VARCHAR(500) NOT NULL,
    approved TINYINT(1) NOT NULL DEFAULT 1,
    version VARCHAR(20) NOT NULL DEFAULT 'v1',
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (code),
    CONSTRAINT fk_report_tips_item FOREIGN KEY (item_code) REFERENCES items (code) ON UPDATE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE audit_logs (
    id BIGINT NOT NULL AUTO_INCREMENT,
    actor_id BIGINT NULL,
    action VARCHAR(60) NOT NULL,
    target_type VARCHAR(40) NOT NULL,
    target_id BIGINT NULL,
    reason VARCHAR(500) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_audit_actor (actor_id),
    KEY idx_audit_target (target_type, target_id),
    KEY idx_audit_created (created_at),
    CONSTRAINT fk_audit_actor FOREIGN KEY (actor_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
