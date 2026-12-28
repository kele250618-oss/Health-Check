-- 通知偏好增强：免打扰时间窗与站内/外部渠道开关。
-- 外部渠道（EMAIL/SMS/WECHAT）仅持久化偏好，当前没有发送实现，不产生真实外发。
ALTER TABLE notification_preferences
    ADD COLUMN dnd_start_time TIME NULL AFTER dnd_enabled,
    ADD COLUMN dnd_end_time TIME NULL AFTER dnd_start_time,
    ADD COLUMN channel_in_app TINYINT(1) NOT NULL DEFAULT 1 AFTER dnd_end_time,
    ADD COLUMN channel_email TINYINT(1) NOT NULL DEFAULT 0 AFTER channel_in_app,
    ADD COLUMN channel_sms TINYINT(1) NOT NULL DEFAULT 0 AFTER channel_email,
    ADD COLUMN channel_wechat TINYINT(1) NOT NULL DEFAULT 0 AFTER channel_sms;
