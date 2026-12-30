-- =====================================================================
-- V28 学生总分等级定位：演示等级带 + 官方等级说明
-- 依据：《国家学生体质健康标准（2014年修订）》说明第 6～10 条
--   1) DEMO_2024 配置演示等级带（100 分制）与演示说明，仅用于学生端流程演示；
--      统计分析仍由 RuleLevelService.describeForAnalytics 按 DEMO 无等级处理。
--   2) GB_2014 追加政策说明（评优评奖/体育奖学分、补测一次、毕业 50 分要求）。
-- 不修改 V2/V11 历史种子，仅补充 formal_config。
-- =====================================================================

UPDATE rule_sets
SET formal_config = JSON_OBJECT(
        'cap', 100,
        'grades', JSON_ARRAY(
            JSON_OBJECT('minTotal', 90, 'grade', '优秀'),
            JSON_OBJECT('minTotal', 80, 'grade', '良好'),
            JSON_OBJECT('minTotal', 60, 'grade', '及格'),
            JSON_OBJECT('minTotal', 0, 'grade', '不及格')
        ),
        'policyNotes', JSON_ARRAY(
            '演示等级仅用于界面流程演示，不作为正式体测评定依据，不进入优秀率等统计。'
        )
    )
WHERE code = 'DEMO_2024' AND version = 1 AND is_demo = 1;

UPDATE rule_sets
SET formal_config = JSON_SET(
        formal_config,
        '$.policyNotes', JSON_ARRAY(
            '测试成绩评定达到良好及以上者，方可参加评优与评奖；达到优秀者，方可获体育奖学分。',
            '测试成绩评定不及格者，在本学年度准予补测一次；补测仍不及格，则学年成绩评定为不及格。',
            '毕业时的成绩和等级，按毕业当年学年总分的 50% 与其他学年总分平均得分的 50% 之和评定；毕业时测试成绩达不到 50 分者按结业或肄业处理。'
        )
    )
WHERE code = 'GB_2014' AND version = 1 AND is_demo = 0;