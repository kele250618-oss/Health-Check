-- ============================================================================
-- 现有体质健康测试系统优化升级（V2.0）—— 8 张 ext_ 增量表建表脚本
-- 适用：MySQL 8.0+ / InnoDB / utf8mb4 / utf8mb4_0900_ai_ci
-- 边界：
--   1. 仅新增 ext_ 前缀表，不修改 V1~V5 既有表结构、实测数据与评分逻辑。
--   2. 所有关联既有表的 ID 均为有符号 BIGINT，与 users.id / tests.id 保持一致。
--   3. AI 输出、审计、复核、处方与营养建议只旁路存储，绝不回写 tests/results。
-- 说明：占位图种子数据单独放在 02_ext_placeholder_seed.sql。
-- ============================================================================

-- 1. 多模型接入配置表
CREATE TABLE `ext_llm_provider_cfg` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `provider_code` VARCHAR(32) NOT NULL COMMENT '服务商标识：deepseek / zhipu 等',
  `provider_name` VARCHAR(64) NOT NULL COMMENT '服务商显示名称',
  `base_url` VARCHAR(255) NOT NULL COMMENT 'API Base URL',
  `model_name` VARCHAR(64) NOT NULL COMMENT '模型编码',
  `api_key_cipher` VARCHAR(1024) NOT NULL COMMENT '加密后的API Key密文，禁止明文存储',
  `priority` INT NOT NULL DEFAULT 100 COMMENT '优先级，数值越小优先级越高',
  `timeout_ms` INT NOT NULL DEFAULT 15000 COMMENT '请求超时时间（毫秒）',
  `max_retries` TINYINT NOT NULL DEFAULT 2 COMMENT '最大重试次数',
  `cb_error_threshold` TINYINT NOT NULL DEFAULT 5 COMMENT '滑动窗口内触发熔断的错误次数阈值',
  `cb_window_seconds` INT NOT NULL DEFAULT 60 COMMENT '熔断滑动窗口（秒）',
  `cb_cooldown_seconds` INT NOT NULL DEFAULT 60 COMMENT '熔断开启后的冷却/半开探测等待（秒）',
  `is_default` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否全局默认主模型：1是 0否',
  `is_enabled` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '启用状态：1启用 0停用',
  `health_status` VARCHAR(16) NOT NULL DEFAULT 'UNKNOWN' COMMENT '最近连通性状态：HEALTHY/UNHEALTHY/UNKNOWN',
  `last_check_time` DATETIME(3) NULL COMMENT '最近连通性探测时间',
  `last_check_message` VARCHAR(500) NULL COMMENT '最近一次探测结果摘要（不含任何密钥）',
  `created_by` BIGINT NULL COMMENT '创建人 users.id',
  `updated_by` BIGINT NULL COMMENT '更新人 users.id',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `default_marker` TINYINT GENERATED ALWAYS AS (IF(`is_default` = 1, 1, NULL)) STORED COMMENT '生成列：保证至多一个全局默认模型',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_ext_llm_cfg_provider_model` (`provider_code`, `model_name`),
  UNIQUE KEY `uk_ext_llm_cfg_single_default` (`default_marker`),
  KEY `idx_ext_llm_cfg_enabled_priority` (`is_enabled`, `priority`),
  CONSTRAINT `fk_ext_llm_cfg_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_ext_llm_cfg_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `chk_ext_llm_cfg_priority` CHECK (`priority` BETWEEN 0 AND 10000),
  CONSTRAINT `chk_ext_llm_cfg_timeout` CHECK (`timeout_ms` BETWEEN 1000 AND 120000),
  CONSTRAINT `chk_ext_llm_cfg_retries` CHECK (`max_retries` BETWEEN 0 AND 5),
  CONSTRAINT `chk_ext_llm_cfg_cb_threshold` CHECK (`cb_error_threshold` BETWEEN 1 AND 100),
  CONSTRAINT `chk_ext_llm_cfg_cb_window` CHECK (`cb_window_seconds` BETWEEN 10 AND 3600),
  CONSTRAINT `chk_ext_llm_cfg_cb_cooldown` CHECK (`cb_cooldown_seconds` BETWEEN 5 AND 3600),
  CONSTRAINT `chk_ext_llm_cfg_default` CHECK (`is_default` IN (0, 1)),
  CONSTRAINT `chk_ext_llm_cfg_enabled` CHECK (`is_enabled` IN (0, 1)),
  CONSTRAINT `chk_ext_llm_cfg_default_enabled` CHECK (`is_default` = 0 OR `is_enabled` = 1),
  CONSTRAINT `chk_ext_llm_cfg_health` CHECK (`health_status` IN ('HEALTHY', 'UNHEALTHY', 'UNKNOWN'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '多模型接入配置表';

-- 2. 模型切换与熔断日志表（Append-Only：业务代码只允许 INSERT）
CREATE TABLE `ext_llm_switch_log` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `switch_type` VARCHAR(16) NOT NULL COMMENT '切换类型：MANUAL/HOT_SWAP/RECOVER',
  `scope_type` VARCHAR(16) NOT NULL DEFAULT 'GLOBAL' COMMENT '生效范围：GLOBAL/SCHOOL/CLASS/BIZ',
  `scope_value` VARCHAR(64) NULL COMMENT '范围值：学校ID/班级ID/业务编码；GLOBAL 时为 NULL',
  `from_provider` VARCHAR(32) NULL COMMENT '源服务商编码',
  `from_model` VARCHAR(64) NULL COMMENT '源模型编码',
  `to_provider` VARCHAR(32) NOT NULL COMMENT '目标服务商编码',
  `to_model` VARCHAR(64) NOT NULL COMMENT '目标模型编码',
  `trigger_reason` VARCHAR(500) NOT NULL COMMENT '切换或熔断触发原因（超时/429/5xx/手动/恢复等）',
  `operator_id` BIGINT NULL COMMENT '操作人 users.id；自动切换为 NULL',
  `operator_name` VARCHAR(64) NOT NULL DEFAULT 'SYSTEM' COMMENT '操作人名称快照；自动切换填 SYSTEM',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_ext_switch_scope_time` (`scope_type`, `scope_value`, `created_at`),
  KEY `idx_ext_switch_provider_time` (`to_provider`, `to_model`, `created_at`),
  CONSTRAINT `fk_ext_switch_operator` FOREIGN KEY (`operator_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `chk_ext_switch_type` CHECK (`switch_type` IN ('MANUAL', 'HOT_SWAP', 'RECOVER')),
  CONSTRAINT `chk_ext_switch_scope` CHECK (`scope_type` IN ('GLOBAL', 'SCHOOL', 'CLASS', 'BIZ')),
  CONSTRAINT `chk_ext_switch_scope_value` CHECK (`scope_type` = 'GLOBAL' OR `scope_value` IS NOT NULL)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '模型切换与熔断日志表';

-- 3. 大模型参考分析输出表
CREATE TABLE `ext_llm_analysis_output` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `test_record_id` BIGINT NOT NULL COMMENT '关联既有 tests.id（具体修订版本；不跨修订复用）',
  `biz_type` VARCHAR(32) NOT NULL COMMENT '业务类型：REPORT_EXPLAIN/PRESCRIPTION/NUTRITION/QUALITY_EVAL',
  `provider_code` VARCHAR(32) NULL COMMENT '实际命中的服务商编码；纯规则回退时为 NULL',
  `actual_model_version` VARCHAR(64) NULL COMMENT '实际命中的模型版本；纯规则回退时为 NULL',
  `prompt_version` VARCHAR(32) NOT NULL COMMENT 'Prompt 模板版本',
  `is_fallback_switch` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否经由熔断/热切换降级生成：1是 0否',
  `desensitized_input` JSON NOT NULL COMMENT '脱敏后的输入快照（不得包含姓名/学号/身份证等 PII）',
  `output_json` JSON NULL COMMENT '结构化输出 JSON；失败或纯规则回退时可为 NULL',
  `status` VARCHAR(16) NOT NULL DEFAULT 'SUCCESS' COMMENT '状态：SUCCESS/CONFLICT/FALLBACK_RULE/FAILED',
  `disclaimer_text` VARCHAR(255) NOT NULL DEFAULT 'AI参考建议，不替代实测数据和规则计算' COMMENT 'AI 标识与免责声明',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_ext_llm_output_test_biz` (`test_record_id`, `biz_type`),
  KEY `idx_ext_llm_output_provider_time` (`provider_code`, `created_at`),
  KEY `idx_ext_llm_output_status_time` (`status`, `created_at`),
  CONSTRAINT `fk_ext_llm_output_test` FOREIGN KEY (`test_record_id`) REFERENCES `tests` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `chk_ext_llm_output_biz` CHECK (`biz_type` IN ('REPORT_EXPLAIN', 'PRESCRIPTION', 'NUTRITION', 'QUALITY_EVAL')),
  CONSTRAINT `chk_ext_llm_output_status` CHECK (`status` IN ('SUCCESS', 'CONFLICT', 'FALLBACK_RULE', 'FAILED')),
  CONSTRAINT `chk_ext_llm_output_fallback` CHECK (`is_fallback_switch` IN (0, 1)),
  CONSTRAINT `chk_ext_llm_output_provider` CHECK (`status` = 'FALLBACK_RULE' OR (`provider_code` IS NOT NULL AND `actual_model_version` IS NOT NULL)),
  CONSTRAINT `chk_ext_llm_output_rule_fallback` CHECK (`status` <> 'FALLBACK_RULE' OR (`provider_code` IS NULL AND `actual_model_version` IS NULL))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '大模型参考分析输出表';

-- 4. AI 审计与人工复核日志表（Append-Only：业务代码只允许 INSERT）
CREATE TABLE `ext_ai_audit_log` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `analysis_output_id` BIGINT NULL COMMENT '关联模型输出ID',
  `event_type` VARCHAR(32) NOT NULL COMMENT '事件类型：LLM_CALL/CONFLICT_DETECTED/MANUAL_REVIEW/FALLBACK_RULE',
  `provider_code` VARCHAR(32) NULL COMMENT '服务商编码',
  `actual_model_version` VARCHAR(64) NULL COMMENT '实际模型版本',
  `prompt_version` VARCHAR(32) NULL COMMENT 'Prompt 版本',
  `desensitized_input` JSON NULL COMMENT '脱敏输入快照副本，保证审计记录自包含、可追溯',
  `conflict_detail` JSON NULL COMMENT '冲突明细（实测/规则值 vs 模型输出值）',
  `reviewer_id` BIGINT NULL COMMENT '复核教师/专家 users.id',
  `reviewer_name` VARCHAR(64) NULL COMMENT '复核人名称快照',
  `review_action` VARCHAR(16) NULL COMMENT '复核动作：APPROVE/REJECT/REVISE',
  `review_comment` VARCHAR(512) NULL COMMENT '复核意见',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_ext_audit_output_event` (`analysis_output_id`, `event_type`),
  KEY `idx_ext_audit_created` (`created_at`),
  KEY `idx_ext_audit_reviewer` (`reviewer_id`, `created_at`),
  CONSTRAINT `fk_ext_audit_output` FOREIGN KEY (`analysis_output_id`) REFERENCES `ext_llm_analysis_output` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_ext_audit_reviewer` FOREIGN KEY (`reviewer_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `chk_ext_audit_event` CHECK (`event_type` IN ('LLM_CALL', 'CONFLICT_DETECTED', 'MANUAL_REVIEW', 'FALLBACK_RULE')),
  CONSTRAINT `chk_ext_audit_action` CHECK (`review_action` IS NULL OR `review_action` IN ('APPROVE', 'REJECT', 'REVISE')),
  CONSTRAINT `chk_ext_audit_conflict` CHECK (`event_type` <> 'CONFLICT_DETECTED' OR `conflict_detail` IS NOT NULL),
  CONSTRAINT `chk_ext_audit_review` CHECK (`event_type` <> 'MANUAL_REVIEW' OR (`review_action` IS NOT NULL AND `reviewer_id` IS NOT NULL))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = 'AI 审计与人工复核日志表';

-- 5. 训练指南与 FITT-VP 处方草案表（状态机 + 人工复核门控）
CREATE TABLE `ext_training_prescription` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `test_record_id` BIGINT NOT NULL COMMENT '关联既有 tests.id',
  `analysis_output_id` BIGINT NULL COMMENT '关联模型输出ID',
  `weakness_tags` VARCHAR(255) NULL COMMENT '体测弱项标签（逗号分隔）',
  `screening_level` VARCHAR(16) NOT NULL COMMENT '健康筛查门控等级：LOW/MEDIUM/HIGH',
  `fitt_vp_draft` JSON NULL COMMENT 'FITT-VP 处方草案 JSON；高风险个体必须为 NULL',
  `referral_advice` VARCHAR(512) NULL COMMENT '高风险个体转诊/就医建议',
  `state` VARCHAR(24) NOT NULL DEFAULT 'DRAFT' COMMENT '状态机：DRAFT/PENDING_REVIEW/APPROVED/REJECTED/REFERRAL_ONLY',
  `reviewer_id` BIGINT NULL COMMENT '复核人 users.id',
  `reviewer_name` VARCHAR(64) NULL COMMENT '复核人名称快照',
  `review_comment` VARCHAR(512) NULL COMMENT '复核意见（当前结论）',
  `reviewed_at` DATETIME(3) NULL COMMENT '复核时间',
  `lock_version` INT NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_ext_train_test_state` (`test_record_id`, `state`),
  KEY `idx_ext_train_state_created` (`state`, `created_at`),
  CONSTRAINT `fk_ext_train_test` FOREIGN KEY (`test_record_id`) REFERENCES `tests` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_ext_train_output` FOREIGN KEY (`analysis_output_id`) REFERENCES `ext_llm_analysis_output` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_ext_train_reviewer` FOREIGN KEY (`reviewer_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `chk_ext_train_screen` CHECK (`screening_level` IN ('LOW', 'MEDIUM', 'HIGH')),
  CONSTRAINT `chk_ext_train_state` CHECK (`state` IN ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'REFERRAL_ONLY')),
  CONSTRAINT `chk_ext_train_high_risk` CHECK (`screening_level` <> 'HIGH' OR (`state` = 'REFERRAL_ONLY' AND `fitt_vp_draft` IS NULL AND `referral_advice` IS NOT NULL)),
  CONSTRAINT `chk_ext_train_approved` CHECK (`state` <> 'APPROVED' OR (`fitt_vp_draft` IS NOT NULL AND `reviewer_id` IS NOT NULL AND `reviewed_at` IS NOT NULL)),
  CONSTRAINT `chk_ext_train_rejected` CHECK (`state` <> 'REJECTED' OR (`reviewer_id` IS NOT NULL AND `reviewed_at` IS NOT NULL))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '训练指南与 FITT-VP 处方草案表';

-- 6. 营养搭配建议表
CREATE TABLE `ext_nutrition_advice` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `test_record_id` BIGINT NOT NULL COMMENT '关联既有 tests.id',
  `analysis_output_id` BIGINT NULL COMMENT '关联模型输出ID',
  `calc_algo_version` VARCHAR(32) NOT NULL DEFAULT 'NUTRITION_V1' COMMENT '确定性营养计算层版本',
  `calc_target_range` JSON NOT NULL COMMENT '计算层输出的能量与宏量营养素目标区间（模型不可突破）',
  `food_combos_json` JSON NULL COMMENT '模型在目标区间内生成的可替换食物组合',
  `disclaimer_version` VARCHAR(32) NOT NULL DEFAULT 'V1.0' COMMENT '免责声明版本号',
  `disclaimer_text` VARCHAR(255) NOT NULL DEFAULT '参考建议，特殊健康状况以医嘱为准' COMMENT '营养免责声明',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_ext_nutrition_test` (`test_record_id`),
  CONSTRAINT `fk_ext_nutrition_test` FOREIGN KEY (`test_record_id`) REFERENCES `tests` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_ext_nutrition_output` FOREIGN KEY (`analysis_output_id`) REFERENCES `ext_llm_analysis_output` (`id`) ON DELETE RESTRICT
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '食物营养搭配建议表';

-- 7. 高德附近训练场所缓存表
CREATE TABLE `ext_venue_cache` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `poi_id` VARCHAR(64) NOT NULL COMMENT '高德 POI 唯一 ID',
  `poi_name` VARCHAR(128) NOT NULL COMMENT '场所名称',
  `poi_type_code` VARCHAR(32) NOT NULL COMMENT '高德 POI 类型编码（用于匹配占位图）',
  `poi_type_name` VARCHAR(64) NULL COMMENT '高德 POI 类型名称',
  `address` VARCHAR(255) NULL COMMENT '地址',
  `longitude` DECIMAL(10, 6) NOT NULL COMMENT '经度',
  `latitude` DECIMAL(10, 6) NOT NULL COMMENT '纬度',
  `distance_m` INT NULL COMMENT '最近一次周边查询中心到 POI 的距离（米）；排序时按当前查询坐标重算，不由模型参与',
  `photo_url` VARCHAR(1024) NULL COMMENT '高德原始图片 URL',
  `photo_status` VARCHAR(16) NOT NULL DEFAULT 'MISSING' COMMENT '图片源状态：VALID/INVALID/MISSING；加载态由前端三态组件维护',
  `photo_checked_at` DATETIME(3) NULL COMMENT '最近一次图片有效性检查时间',
  `ttl_expire_at` DATETIME(3) NOT NULL COMMENT '缓存过期时间',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_ext_venue_poi_id` (`poi_id`),
  KEY `idx_ext_venue_type_expire` (`poi_type_code`, `ttl_expire_at`),
  KEY `idx_ext_venue_expire` (`ttl_expire_at`),
  CONSTRAINT `chk_ext_venue_lng` CHECK (`longitude` BETWEEN -180 AND 180),
  CONSTRAINT `chk_ext_venue_lat` CHECK (`latitude` BETWEEN -90 AND 90),
  CONSTRAINT `chk_ext_venue_distance` CHECK (`distance_m` IS NULL OR `distance_m` >= 0),
  CONSTRAINT `chk_ext_venue_photo_status` CHECK (`photo_status` IN ('VALID', 'INVALID', 'MISSING'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '高德周边训练场所缓存表';

-- 8. 场所占位图配置表
CREATE TABLE `ext_venue_placeholder_cfg` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `poi_type_code` VARCHAR(32) NOT NULL COMMENT '高德 POI 类型编码或 DEFAULT',
  `poi_type_name` VARCHAR(64) NOT NULL COMMENT '场所类型名称',
  `local_image_path` VARCHAR(255) NOT NULL COMMENT '本地占位图静态资源路径',
  `label_text` VARCHAR(64) NOT NULL DEFAULT '示意图/暂无图片' COMMENT '占位图标注文案',
  `is_enabled` TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否启用：1启用 0停用',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_ext_placeholder_type` (`poi_type_code`),
  CONSTRAINT `chk_ext_placeholder_enabled` CHECK (`is_enabled` IN (0, 1))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '场所占位图配置表';