-- 教师侧学生提交事件通知类型：免测申请、训练计划人工调整、恢复申请。
-- 仅扩展 V14 的 type CHECK，不改通知表结构。
ALTER TABLE notifications DROP CHECK chk_notifications_type;
ALTER TABLE notifications ADD CONSTRAINT chk_notifications_type CHECK (
    type IN (
        'REPORT_PUBLISHED',
        'EXEMPTION_REVIEWED',
        'MAKEUP_CREATED',
        'SYSTEM',
        'EXEMPTION_SUBMITTED',
        'GROWTH_ADJUSTMENT_REQUESTED',
        'GROWTH_RESUME_REQUESTED'
    )
);
