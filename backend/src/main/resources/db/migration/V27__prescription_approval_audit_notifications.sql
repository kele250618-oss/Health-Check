-- 处方审批流时间轴与通知闭环（仅扩展枚举约束，不修改任何 V1–V26 迁移或业务表结构）。
-- 1) 审计日志事件/动作：新增处方提交事件与人工升级转诊动作，时间轴据此聚合。
ALTER TABLE `ext_ai_audit_log` DROP CHECK `chk_ext_audit_event`;
ALTER TABLE `ext_ai_audit_log` ADD CONSTRAINT `chk_ext_audit_event` CHECK (
    `event_type` IN (
        'LLM_CALL',
        'CONFLICT_DETECTED',
        'MANUAL_REVIEW',
        'FALLBACK_RULE',
        'PRESCRIPTION_SUBMIT',
        'PRESCRIPTION_REFERRAL'
    )
);

ALTER TABLE `ext_ai_audit_log` DROP CHECK `chk_ext_audit_action`;
ALTER TABLE `ext_ai_audit_log` ADD CONSTRAINT `chk_ext_audit_action` CHECK (
    `review_action` IS NULL OR `review_action` IN ('APPROVE', 'REJECT', 'REVISE', 'SUBMIT', 'ESCALATE')
);

-- 2) 站内通知类型：教师完成通过/驳回/升级转诊后推送给学生。
ALTER TABLE `notifications` DROP CHECK `chk_notifications_type`;
ALTER TABLE `notifications` ADD CONSTRAINT `chk_notifications_type` CHECK (
    `type` IN (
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
        'GROWTH_REVIEW_SUBMITTED',
        'PRESCRIPTION_APPROVED',
        'PRESCRIPTION_REJECTED',
        'PRESCRIPTION_REFERRAL'
    )
);
