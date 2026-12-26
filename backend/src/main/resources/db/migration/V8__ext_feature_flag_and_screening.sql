-- ============================================================================
-- V8: 灰度开关与健康筛查前置表（仅新增 2 张表，不修改既有表结构）
-- 约定：InnoDB / utf8mb4 / utf8mb4_0900_ai_ci；主键/外键 BIGINT；时间 DATETIME(3)
-- 说明：筛查结果通过应用层联动 ext_training_prescription（高风险强制转诊/撤回原方案），
--       不改动已应用的 V6 表结构，也不在数据库层新增外键列。
-- ============================================================================

CREATE TABLE `ext_feature_flag` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `flag_key` VARCHAR(64) NOT NULL COMMENT '开关键：V2_REPORT_AI/V2_PRESCRIPTION/V2_NUTRITION/V2_VENUE/V2_QUALITY_EVAL',
    `scope_type` VARCHAR(16) NOT NULL DEFAULT 'GLOBAL' COMMENT '作用域：GLOBAL/CLASS（SCHOOL 预留）',
    `scope_key` VARCHAR(64) NOT NULL DEFAULT '*' COMMENT 'GLOBAL 固定为 *；CLASS 为班级ID',
    `enabled` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 启用，0 停用（回退纯规则）',
    `description` VARCHAR(255) NULL COMMENT '开关说明',
    `updated_by` BIGINT NULL COMMENT '最近操作人 users.id',
    `lock_version` INT NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_ext_flag_scope` (`flag_key`, `scope_type`, `scope_key`),
    KEY `idx_ext_flag_lookup` (`flag_key`, `enabled`),
    CONSTRAINT `fk_ext_flag_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
    CONSTRAINT `chk_ext_flag_scope_type` CHECK (`scope_type` IN ('GLOBAL', 'SCHOOL', 'CLASS')),
    CONSTRAINT `chk_ext_flag_scope_key` CHECK (
        (`scope_type` = 'GLOBAL' AND `scope_key` = '*') OR
        (`scope_type` <> 'GLOBAL' AND `scope_key` <> '' AND `scope_key` <> '*')
    )
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = 'V2.1 灰度开关与回退配置表';

CREATE TABLE `ext_health_screening` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `student_id` BIGINT NOT NULL COMMENT '学生 users.id',
    `questionnaire_version` VARCHAR(32) NOT NULL DEFAULT 'PARQ-PLUS-ACSM-v1' COMMENT '问卷版本',
    `is_regularly_active` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '近3个月是否规律中等强度运动',
    `has_cmr_disease` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '已知心血管/代谢/肾脏疾病',
    `has_warning_symptoms` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '胸痛/晕厥/不明呼吸困难等警示症状',
    `desired_intensity` VARCHAR(12) NOT NULL DEFAULT 'MODERATE' COMMENT '拟定运动强度：LIGHT/MODERATE/VIGOROUS',
    `answers_json` JSON NOT NULL COMMENT '结构化布尔答案快照（不保存无关病史自由文本）',
    `screening_level` VARCHAR(16) NOT NULL COMMENT '筛查等级：LOW/MEDIUM/HIGH',
    `clearance_required` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否需医学/校医许可（HIGH 为 1）',
    `status` VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' COMMENT '状态：ACTIVE/EXPIRED/REVOKED',
    `valid_until` DATETIME(3) NOT NULL COMMENT '筛查有效期截止时间',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`id`),
    KEY `idx_ext_screen_student` (`student_id`, `status`, `valid_until`),
    CONSTRAINT `fk_ext_screen_student` FOREIGN KEY (`student_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
    CONSTRAINT `chk_ext_screen_intensity` CHECK (`desired_intensity` IN ('LIGHT', 'MODERATE', 'VIGOROUS')),
    CONSTRAINT `chk_ext_screen_level` CHECK (`screening_level` IN ('LOW', 'MEDIUM', 'HIGH')),
    CONSTRAINT `chk_ext_screen_status` CHECK (`status` IN ('ACTIVE', 'EXPIRED', 'REVOKED')),
    CONSTRAINT `chk_ext_screen_high` CHECK (`screening_level` <> 'HIGH' OR `clearance_required` = 1)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '健康筛查前置记录表（PAR-Q+/ACSM）';