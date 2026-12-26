-- ============================================================================
-- V10：扩展分用途授权 purpose 取值（LOCATION / SCREENING / PSYCHOLOGY）
-- 依据：docs/v2_1_task_guide.md 敏感个人信息分用途单独授权要求
-- 说明：仅调整 growth_consents 的 CHECK 约束，不改变表结构与已有数据。
-- ============================================================================
ALTER TABLE growth_consents DROP CHECK chk_growth_consents_purpose;
ALTER TABLE growth_consents
    ADD CONSTRAINT chk_growth_consents_purpose
        CHECK (purpose IN ('PROFILE', 'TRAINING', 'NUTRITION', 'SCREENING', 'LOCATION', 'PSYCHOLOGY'));
