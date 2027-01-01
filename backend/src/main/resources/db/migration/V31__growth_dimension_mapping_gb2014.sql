-- =====================================================================
-- V31 体质画像五维映射对齐《国家学生体质健康标准（2014年修订）》大学组
-- 1) 国标大学组按“年级 + 性别”分组补充专属映射：
--    男子：1000 米跑 -> ENDURANCE/LOWER、引体向上 -> STRENGTH/HIGHER
--    女子：800 米跑 -> ENDURANCE/LOWER、1 分钟仰卧起坐 -> STRENGTH/HIGHER
-- 2) 肺活量（国标心肺耐力指标，权重 15%）纳入 ENDURANCE 维度展示，
--    与中长跑得分共同折算画像维度均值；国标总分仍按各自权重独立计入。
-- 3) 保留 V4 的 applicable_group='*' 演示映射，作为 DEMO 等非国标分组兜底；
--    GrowthProfileService 对当前分组已有专属映射的维度不再叠加 '*' 映射。
-- 说明：仅新增映射，不改动 V1–V30 已应用迁移、评分规则、历史成绩。
-- 回滚：DELETE FROM dimension_mappings
--       WHERE definition_version = 'v1'
--         AND applicable_group IN ('UG1_M','UG2_M','UG3_M','UG4_M',
--                                  'UG1_F','UG2_F','UG3_F','UG4_F')
--         AND item_code IN ('run1000','run800','vital_capacity','pullup','situp');
-- =====================================================================

INSERT INTO dimension_mappings
    (item_code, item_name, definition_version, dimension_code, direction, applicable_group, enabled)
VALUES
    -- 男子组：耐力（1000 米跑 + 肺活量）、力量（引体向上）
    ('run1000', '1000 米跑', 'v1', 'ENDURANCE', 'LOWER', 'UG1_M', 1),
    ('run1000', '1000 米跑', 'v1', 'ENDURANCE', 'LOWER', 'UG2_M', 1),
    ('run1000', '1000 米跑', 'v1', 'ENDURANCE', 'LOWER', 'UG3_M', 1),
    ('run1000', '1000 米跑', 'v1', 'ENDURANCE', 'LOWER', 'UG4_M', 1),
    ('vital_capacity', '肺活量', 'v1', 'ENDURANCE', 'HIGHER', 'UG1_M', 1),
    ('vital_capacity', '肺活量', 'v1', 'ENDURANCE', 'HIGHER', 'UG2_M', 1),
    ('vital_capacity', '肺活量', 'v1', 'ENDURANCE', 'HIGHER', 'UG3_M', 1),
    ('vital_capacity', '肺活量', 'v1', 'ENDURANCE', 'HIGHER', 'UG4_M', 1),
    ('pullup', '引体向上', 'v1', 'STRENGTH', 'HIGHER', 'UG1_M', 1),
    ('pullup', '引体向上', 'v1', 'STRENGTH', 'HIGHER', 'UG2_M', 1),
    ('pullup', '引体向上', 'v1', 'STRENGTH', 'HIGHER', 'UG3_M', 1),
    ('pullup', '引体向上', 'v1', 'STRENGTH', 'HIGHER', 'UG4_M', 1),
    -- 女子组：耐力（800 米跑 + 肺活量）、力量（1 分钟仰卧起坐）
    ('run800', '800 米跑', 'v1', 'ENDURANCE', 'LOWER', 'UG1_F', 1),
    ('run800', '800 米跑', 'v1', 'ENDURANCE', 'LOWER', 'UG2_F', 1),
    ('run800', '800 米跑', 'v1', 'ENDURANCE', 'LOWER', 'UG3_F', 1),
    ('run800', '800 米跑', 'v1', 'ENDURANCE', 'LOWER', 'UG4_F', 1),
    ('vital_capacity', '肺活量', 'v1', 'ENDURANCE', 'HIGHER', 'UG1_F', 1),
    ('vital_capacity', '肺活量', 'v1', 'ENDURANCE', 'HIGHER', 'UG2_F', 1),
    ('vital_capacity', '肺活量', 'v1', 'ENDURANCE', 'HIGHER', 'UG3_F', 1),
    ('vital_capacity', '肺活量', 'v1', 'ENDURANCE', 'HIGHER', 'UG4_F', 1),
    ('situp', '1 分钟仰卧起坐', 'v1', 'STRENGTH', 'HIGHER', 'UG1_F', 1),
    ('situp', '1 分钟仰卧起坐', 'v1', 'STRENGTH', 'HIGHER', 'UG2_F', 1),
    ('situp', '1 分钟仰卧起坐', 'v1', 'STRENGTH', 'HIGHER', 'UG3_F', 1),
    ('situp', '1 分钟仰卧起坐', 'v1', 'STRENGTH', 'HIGHER', 'UG4_F', 1);
