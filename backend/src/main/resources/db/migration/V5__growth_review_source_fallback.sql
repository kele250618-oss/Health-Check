-- V5：允许周报记录模型回退来源（FALLBACK），与代码 model_source 取值保持一致。
-- 说明：V3 已建表，此处仅调整 CHECK 约束，不改变表结构与已有数据。
ALTER TABLE growth_reviews DROP CHECK chk_growth_reviews_source;
ALTER TABLE growth_reviews
    ADD CONSTRAINT chk_growth_reviews_source CHECK (model_source IN ('TEMPLATE', 'MODEL', 'FALLBACK'));