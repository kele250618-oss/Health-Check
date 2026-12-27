-- 学生生成训练周报（PENDING_REVIEW）时通知班级教师复核。
ALTER TABLE notifications DROP CHECK chk_notifications_type;
ALTER TABLE notifications ADD CONSTRAINT chk_notifications_type CHECK (
    type IN (
        'REPORT_PUBLISHED',
        'EXEMPTION_REVIEWED',
        'MAKEUP_CREATED',
        'SYSTEM',
        'EXEMPTION_SUBMITTED',
        'GROWTH_ADJUSTMENT_REQUESTED',
        'GROWTH_RESUME_REQUESTED',
        'SCORE_APPEAL_SUBMITTED',
        'SCORE_APPEAL_ACCEPTED',
        'SCORE_APPEAL_REJECTED',
        'SCORE_APPEAL_CORRECTED',
        'GROWTH_REVIEW_SUBMITTED'
    )
);
