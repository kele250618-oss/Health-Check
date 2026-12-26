-- =====================================================================
-- V8 体测项目字典国标化：补齐项目元数据、计量单位、精度、方向与适用人群
-- 依据：《国家学生体质健康标准（2014年修订）》（教体艺〔2014〕5号）
-- 说明：仅扩展项目字典与元数据，不改写既有 DEMO 规则、批次与历史成绩。
-- =====================================================================

ALTER TABLE items
    ADD COLUMN value_type VARCHAR(12) NOT NULL DEFAULT 'DECIMAL' AFTER description,
    ADD COLUMN decimal_places TINYINT UNSIGNED NOT NULL DEFAULT 2 AFTER value_type,
    ADD COLUMN direction VARCHAR(20) NOT NULL DEFAULT 'HIGHER_BETTER' AFTER decimal_places,
    ADD COLUMN sex_scope VARCHAR(10) NOT NULL DEFAULT 'ALL' AFTER direction,
    ADD COLUMN stage_scope VARCHAR(60) NOT NULL DEFAULT 'ALL' AFTER sex_scope,
    ADD COLUMN standard_source VARCHAR(200) NULL AFTER stage_scope,
    ADD COLUMN display_order INT NOT NULL DEFAULT 0 AFTER standard_source,
    ADD CONSTRAINT chk_items_value_type CHECK (value_type IN ('DECIMAL', 'INTEGER', 'DERIVED')),
    ADD CONSTRAINT chk_items_decimal_places CHECK (decimal_places <= 2),
    ADD CONSTRAINT chk_items_direction CHECK (direction IN ('HIGHER_BETTER', 'LOWER_BETTER', 'TARGET_RANGE', 'NEUTRAL')),
    ADD CONSTRAINT chk_items_sex_scope CHECK (sex_scope IN ('ALL', 'MALE', 'FEMALE')),
    ADD CONSTRAINT chk_items_display_order CHECK (display_order >= 0);

-- 既有演示项目升级元数据，保留原 code 与 unit，避免破坏规则和历史成绩引用
UPDATE items
SET name = '50 米跑',
    category = '速度',
    description = '按秒（s）录入，保留 1 位小数；第二位小数非零时进一位（如 10.11 记为 10.2）。',
    value_type = 'DECIMAL',
    decimal_places = 1,
    direction = 'LOWER_BETTER',
    sex_scope = 'ALL',
    stage_scope = 'ALL',
    standard_source = '《国家学生体质健康标准（2014年修订）》',
    display_order = 50
WHERE code = 'run50';

UPDATE items
SET name = '立定跳远',
    category = '爆发力',
    description = '按厘米（cm）整数录入；测试 3 次取最好成绩，适用于初中、高中和大学。',
    value_type = 'INTEGER',
    decimal_places = 0,
    direction = 'HIGHER_BETTER',
    sex_scope = 'ALL',
    stage_scope = 'JUNIOR,SENIOR,UNIVERSITY',
    standard_source = '《国家学生体质健康标准（2014年修订）》',
    display_order = 70
WHERE code = 'jump';

-- 国标项目字典（与综合提升模块既有编码 bmi / run1000 / sit_reach / pullup 对齐）
INSERT INTO items (code, name, unit, category, description, value_type, decimal_places, direction,
                   sex_scope, stage_scope, standard_source, display_order, enabled) VALUES
('height', '身高', 'cm', '身体形态',
 '按厘米（cm）录入，保留 1 位小数；与体重共同计算 BMI。',
 'DECIMAL', 1, 'NEUTRAL', 'ALL', 'ALL', '《国家学生体质健康标准（2014年修订）》', 10, 1),
('weight', '体重', 'kg', '身体形态',
 '按千克（kg）录入，保留 1 位小数；与身高共同计算 BMI。',
 'DECIMAL', 1, 'NEUTRAL', 'ALL', 'ALL', '《国家学生体质健康标准（2014年修订）》', 20, 1),
('bmi', 'BMI', 'kg/m²', '身体形态',
 '由体重（kg）除以身高（m）的平方计算，保留 1 位小数；为派生指标，不直接录入原始值。',
 'DERIVED', 1, 'TARGET_RANGE', 'ALL', 'ALL', '《国家学生体质健康标准（2014年修订）》', 30, 1),
('vital_capacity', '肺活量', 'mL', '心肺耐力',
 '按毫升（mL）整数录入；测试 3 次取最大值。',
 'INTEGER', 0, 'HIGHER_BETTER', 'ALL', 'ALL', '《国家学生体质健康标准（2014年修订）》', 40, 1),
('sit_reach', '坐位体前屈', 'cm', '柔韧',
 '按厘米（cm）录入，保留 1 位小数；测试 2 次取最好成绩，国标允许 0 与负值。',
 'DECIMAL', 1, 'HIGHER_BETTER', 'ALL', 'ALL', '《国家学生体质健康标准（2014年修订）》', 60, 1),
('pullup', '引体向上', '次', '力量',
 '按完成次数（次）整数录入；适用于初中、高中和大学男生。',
 'INTEGER', 0, 'HIGHER_BETTER', 'MALE', 'JUNIOR,SENIOR,UNIVERSITY', '《国家学生体质健康标准（2014年修订）》', 80, 1),
('situp', '1 分钟仰卧起坐', '次', '力量',
 '按 1 分钟完成次数（次）整数录入；小学 3—6 年级男女均测，初中、高中和大学测女生。',
 'INTEGER', 0, 'HIGHER_BETTER', 'ALL', 'PRIMARY,JUNIOR,SENIOR,UNIVERSITY', '《国家学生体质健康标准（2014年修订）》', 90, 1),
('run1000', '1000 米跑', 's', '耐力',
 '按秒（s）整数录入（界面可显示为分′秒″）；适用于初中、高中和大学男生。',
 'INTEGER', 0, 'LOWER_BETTER', 'MALE', 'JUNIOR,SENIOR,UNIVERSITY', '《国家学生体质健康标准（2014年修订）》', 100, 1),
('run800', '800 米跑', 's', '耐力',
 '按秒（s）整数录入（界面可显示为分′秒″）；适用于初中、高中和大学女生。',
 'INTEGER', 0, 'LOWER_BETTER', 'FEMALE', 'JUNIOR,SENIOR,UNIVERSITY', '《国家学生体质健康标准（2014年修订）》', 110, 1),
('jump_rope_1min', '1 分钟跳绳', '次', '灵敏与协调',
 '按 1 分钟完成次数（次）整数录入；适用于小学各年级。',
 'INTEGER', 0, 'HIGHER_BETTER', 'ALL', 'PRIMARY', '《国家学生体质健康标准（2014年修订）》', 120, 1),
('shuttle_run_50x8', '50 米×8 往返跑', 's', '耐力',
 '按秒（s）整数录入（界面可显示为分′秒″）；适用于小学 5—6 年级。',
 'INTEGER', 0, 'LOWER_BETTER', 'ALL', 'PRIMARY', '《国家学生体质健康标准（2014年修订）》', 130, 1);