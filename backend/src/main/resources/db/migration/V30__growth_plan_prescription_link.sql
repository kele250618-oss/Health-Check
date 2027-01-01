-- =====================================================================
-- V30 训练指南 → 周训练计划来源追溯
--   1) growth_plans 记录来源处方 prescription_id 与不可变快照 prescription_snapshot。
--   2) plan_previews 同步记录预览阶段的处方来源与快照，确认时复验并复制到计划。
-- 只新增可空列与索引，不改动既有数据、表结构与 V1~V29 迁移。
-- 回滚脚本（仅当需要回退本迁移时手工执行）：
--   ALTER TABLE growth_plans DROP INDEX idx_growth_plans_prescription,
--       DROP COLUMN prescription_snapshot, DROP COLUMN prescription_id;
--   ALTER TABLE plan_previews DROP INDEX idx_plan_previews_prescription,
--       DROP COLUMN prescription_snapshot, DROP COLUMN prescription_id;
-- =====================================================================

ALTER TABLE growth_plans
    ADD COLUMN prescription_id BIGINT NULL COMMENT '来源训练指南处方 ID（已审核 APPROVED 且非 HIGH）',
    ADD COLUMN prescription_snapshot JSON NULL COMMENT '生成计划时固化的指南要点快照：类型/强度/安全提示/复核信息',
    ADD INDEX idx_growth_plans_prescription (prescription_id);

ALTER TABLE plan_previews
    ADD COLUMN prescription_id BIGINT NULL COMMENT '预览阶段引用的训练指南处方 ID',
    ADD COLUMN prescription_snapshot JSON NULL COMMENT '预览阶段固化的指南要点快照',
    ADD INDEX idx_plan_previews_prescription (prescription_id);
