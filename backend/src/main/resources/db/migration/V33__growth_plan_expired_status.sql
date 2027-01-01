ALTER TABLE growth_plans DROP CHECK chk_growth_plans_status;
ALTER TABLE growth_plans ADD CONSTRAINT chk_growth_plans_status
    CHECK (status IN ('ACTIVE', 'PAUSED', 'FROZEN', 'COMPLETED', 'CANCELLED', 'EXPIRED'));
