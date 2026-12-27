-- 用户本人删除通知的归档标记：区分用户删除与公告撤回造成的软删除。
-- 既有 deleted_at 记录保持默认 0（无法区分的历史数据不开放恢复）。
ALTER TABLE notifications
    ADD COLUMN archived_by_user TINYINT(1) NOT NULL DEFAULT 0 AFTER deleted_at,
    ADD INDEX idx_notifications_user_archived (user_id, archived_by_user, deleted_at);
