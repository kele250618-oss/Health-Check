-- ============================================================================
-- 现有体质健康测试系统优化升级（V2.0）—— 增量建表脚本（MySQL 8.0+）
-- 原则：不修改任何既有实测数据表结构，所有新增表统一使用 ext_ 前缀
-- ============================================================================

-- 1. 模型接入配置表
CREATE TABLE IF NOT EXISTS `ext_llm_provider_cfg` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `provider_code` VARCHAR(32) NOT NULL COMMENT '服务商标识：deepseek / zhipu 等',
  `provider_name` VARCHAR(64) NOT NULL COMMENT '服务商显示名称',
  `base_url` VARCHAR(255) NOT NULL COMMENT 'API Base URL',
  `model_name` VARCHAR(64) NOT NULL COMMENT '模型编码',
  `api_key_cipher` VARCHAR(512) NOT NULL COMMENT '加密后的API Key密文（禁止明文存储）',
  `priority` INT NOT NULL DEFAULT 100 COMMENT '优先级，数值越小优先级越高',
  `timeout_ms` INT NOT NULL DEFAULT 15000 COMMENT '请求超时时间(毫秒)',
  `max_retries` TINYINT NOT NULL DEFAULT 2 COMMENT '最大重试次数',
  `cb_error_threshold` TINYINT NOT NULL DEFAULT 5 COMMENT '熔断错误阈值(滑动窗口内)',
  `cb_window_seconds` INT NOT NULL DEFAULT 60 COMMENT '熔断滑动窗口(秒)',
  `is_default` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否为默认主模型：1是 0否',
  `is_enabled` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '启用状态：1启用 0停用',
  `health_status` VARCHAR(16) NOT NULL DEFAULT 'UNKNOWN' COMMENT '连通性状态：HEALTHY/UNHEALTHY/UNKNOWN',
  `last_check_time` DATETIME DEFAULT NULL COMMENT '最近连通性探测时间',
  `created_by` VARCHAR(64) DEFAULT NULL COMMENT '创建人',
  `updated_by` VARCHAR(64) DEFAULT NULL COMMENT '更新人',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_provider_model` (`provider_code`, `model_name`),
  KEY `idx_enabled_priority` (`is_enabled`, `priority`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='多模型接入配置表';

-- 2. 模型切换与熔断日志表（Append-Only）
CREATE TABLE IF NOT EXISTS `ext_llm_switch_log` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `switch_type` VARCHAR(16) NOT NULL COMMENT '切换类型：MANUAL/HOT_SWAP/RECOVER',
  `scope_type` VARCHAR(16) NOT NULL DEFAULT 'GLOBAL' COMMENT '生效范围：GLOBAL/SCHOOL/CLASS/BIZ',
  `scope_value` VARCHAR(64) DEFAULT NULL COMMENT '范围值（如学校ID/班级ID/业务编码）',
  `from_provider` VARCHAR(32) DEFAULT NULL COMMENT '源服务商编码',
  `from_model` VARCHAR(64) DEFAULT NULL COMMENT '源模型编码',
  `to_provider` VARCHAR(32) NOT NULL COMMENT '目标服务商编码',
  `to_model` VARCHAR(64) NOT NULL COMMENT '目标模型编码',
  `trigger_reason` VARCHAR(255) NOT NULL COMMENT '切换或熔断触发原因',
  `operator_id` VARCHAR(64) DEFAULT 'SYSTEM' COMMENT '操作人ID（自动热切换填SYSTEM）',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_switch_time` (`created_at`),
  KEY `idx_scope` (`scope_type`, `scope_value`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='模型切换与熔断日志表';

-- 3. 模型输出表
CREATE TABLE IF NOT EXISTS `ext_llm_analysis_output` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `test_record_id` BIGINT UNSIGNED NOT NULL COMMENT '关联既有体测实测记录ID',
  `biz_type` VARCHAR(32) NOT NULL COMMENT '业务类型：REPORT_EXPLAIN/PRESCRIPTION/NUTRITION/QUALITY_EVAL',
  `provider_code` VARCHAR(32) NOT NULL COMMENT '实际命中服务商编码',
  `actual_model_version` VARCHAR(64) NOT NULL COMMENT '实际命中模型版本',
  `prompt_version` VARCHAR(32) NOT NULL COMMENT 'Prompt模板版本',
  `is_fallback_switch` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否经由降级/热切换生成：1是 0否',
  `desensitized_input` JSON NOT NULL COMMENT '脱敏后的输入快照',
  `output_json` JSON DEFAULT NULL COMMENT '结构化输出JSON',
  `status` VARCHAR(16) NOT NULL DEFAULT 'SUCCESS' COMMENT '状态：SUCCESS/CONFLICT/FALLBACK_RULE/FAILED',
  `disclaimer_text` VARCHAR(255) NOT NULL DEFAULT 'AI参考建议，不替代实测数据和规则计算' COMMENT '免责声明文案',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_test_biz` (`test_record_id`, `biz_type`),
  KEY `idx_provider_time` (`provider_code`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='大模型参考分析输出表';

-- 4. 审计与复核日志表（Append-Only）
CREATE TABLE IF NOT EXISTS `ext_ai_audit_log` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `analysis_output_id` BIGINT UNSIGNED DEFAULT NULL COMMENT '关联模型输出ID',
  `event_type` VARCHAR(32) NOT NULL COMMENT '事件类型：LLM_CALL/CONFLICT_DETECTED/MANUAL_REVIEW/REJECT',
  `provider_code` VARCHAR(32) DEFAULT NULL COMMENT '服务商编码',
  `actual_model_version` VARCHAR(64) DEFAULT NULL COMMENT '实际模型版本',
  `conflict_detail` JSON DEFAULT NULL COMMENT '冲突明细（实测值 vs 模型输出值）',
  `reviewer_id` VARCHAR(64) DEFAULT NULL COMMENT '复核教师/专家ID',
  `review_action` VARCHAR(16) DEFAULT NULL COMMENT '复核动作：APPROVE/REJECT/REVISE',
  `review_comment` VARCHAR(512) DEFAULT NULL COMMENT '复核意见',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_output_event` (`analysis_output_id`, `event_type`),
  KEY `idx_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI审计与人工复核日志表';

-- 5. 训练指南与 FITT-VP 处方草案表
CREATE TABLE IF NOT EXISTS `ext_training_prescription` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `test_record_id` BIGINT UNSIGNED NOT NULL COMMENT '关联既有体测记录ID',
  `analysis_output_id` BIGINT UNSIGNED DEFAULT NULL COMMENT '关联模型输出ID',
  `weakness_tags` VARCHAR(255) DEFAULT NULL COMMENT '体测弱项标签（逗号分隔）',
  `screening_level` VARCHAR(16) NOT NULL COMMENT '健康筛查门控等级：LOW/MEDIUM/HIGH',
  `fitt_vp_draft` JSON DEFAULT NULL COMMENT 'FITT-VP处方草案JSON（高风险为空）',
  `referral_advice` VARCHAR(512) DEFAULT NULL COMMENT '高风险个体转诊/就医建议',
  `state` VARCHAR(24) NOT NULL DEFAULT 'DRAFT' COMMENT '状态机：DRAFT/PENDING_REVIEW/APPROVED/REJECTED/REFERRAL_ONLY',
  `reviewer_id` VARCHAR(64) DEFAULT NULL COMMENT '复核人ID',
  `reviewed_at` DATETIME DEFAULT NULL COMMENT '复核时间',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_record_state` (`test_record_id`, `state`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='训练指南与FITT-VP处方草案表';

-- 6. 营养搭配建议表
CREATE TABLE IF NOT EXISTS `ext_nutrition_advice` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `test_record_id` BIGINT UNSIGNED NOT NULL COMMENT '关联既有体测记录ID',
  `analysis_output_id` BIGINT UNSIGNED DEFAULT NULL COMMENT '关联模型输出ID',
  `calc_target_range` JSON NOT NULL COMMENT '计算层输出的能量与宏量营养素目标区间',
  `food_combos_json` JSON DEFAULT NULL COMMENT '大模型在目标区间内生成的可替换食物组合',
  `disclaimer_version` VARCHAR(32) NOT NULL DEFAULT 'V1.0' COMMENT '免责声明版本号',
  `disclaimer_text` VARCHAR(255) NOT NULL DEFAULT '参考建议，特殊健康状况以医嘱为准',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_test_record` (`test_record_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='食物营养搭配建议表';

-- 7. 高德附近训练场所缓存表
CREATE TABLE IF NOT EXISTS `ext_venue_cache` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `poi_id` VARCHAR(64) NOT NULL COMMENT '高德POI唯一ID',
  `poi_name` VARCHAR(128) NOT NULL COMMENT '场所名称',
  `poi_type_code` VARCHAR(32) NOT NULL COMMENT '高德POI类型编码',
  `address` VARCHAR(255) DEFAULT NULL COMMENT '地址',
  `longitude` DECIMAL(10,6) NOT NULL COMMENT '经度',
  `latitude` DECIMAL(10,6) NOT NULL COMMENT '纬度',
  `photo_url` VARCHAR(512) DEFAULT NULL COMMENT '高德原始图片URL',
  `photo_status` VARCHAR(16) NOT NULL DEFAULT 'MISSING' COMMENT '图片状态：VALID/INVALID/MISSING',
  `ttl_expire_at` DATETIME NOT NULL COMMENT '缓存过期时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_poi_id` (`poi_id`),
  KEY `idx_type_expire` (`poi_type_code`, `ttl_expire_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='高德周边训练场所缓存表';

-- 8. 场所占位图配置表
CREATE TABLE IF NOT EXISTS `ext_venue_placeholder_cfg` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `poi_type_code` VARCHAR(32) NOT NULL COMMENT 'POI类型编码或DEFAULT',
  `poi_type_name` VARCHAR(64) NOT NULL COMMENT '场所类型名称',
  `local_image_path` VARCHAR(255) NOT NULL COMMENT '本地占位图静态资源路径',
  `label_text` VARCHAR(64) NOT NULL DEFAULT '示意图/暂无图片' COMMENT '占位图角标文案',
  `is_enabled` TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否启用',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_poi_type_code` (`poi_type_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='场所占位图配置表';

-- 初始占位图种子数据
INSERT IGNORE INTO `ext_venue_placeholder_cfg` (`poi_type_code`, `poi_type_name`, `local_image_path`, `label_text`) VALUES
('080100', '体育场馆/运动中心', '/static/placeholders/sports_center.png', '示意图/暂无图片'),
('080101', '游泳馆', '/static/placeholders/swimming_pool.png', '示意图/暂无图片'),
('080104', '篮球场', '/static/placeholders/basketball.png', '示意图/暂无图片'),
('080111', '健身中心', '/static/placeholders/gym.png', '示意图/暂无图片'),
('110101', '公园/跑步步道', '/static/placeholders/park_track.png', '示意图/暂无图片'),
('DEFAULT', '默认运动场所', '/static/placeholders/default_venue.png', '示意图/暂无图片');

-- ============================================================================
-- 一键回滚脚本（仅在需要彻底撤销增量表时取消注释执行）
-- ============================================================================
/*
DROP TABLE IF EXISTS `ext_venue_placeholder_cfg`;
DROP TABLE IF EXISTS `ext_venue_cache`;
DROP TABLE IF EXISTS `ext_nutrition_advice`;
DROP TABLE IF EXISTS `ext_training_prescription`;
DROP TABLE IF EXISTS `ext_ai_audit_log`;
DROP TABLE IF EXISTS `ext_llm_analysis_output`;
DROP TABLE IF EXISTS `ext_llm_switch_log`;
DROP TABLE IF EXISTS `ext_llm_provider_cfg`;
*/