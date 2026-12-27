-- 系统公告管理（EXAM-04 后续：ADMIN 草稿/发布/编辑/撤回，发布后向启用账号群发 SYSTEM 通知）。
-- 同时为通知增加公告来源与软删除标记，供撤回公告和后续用户删除/归档使用；既有通知默认 NULL。
CREATE TABLE announcements (
    id BIGINT NOT NULL AUTO_INCREMENT,
    title VARCHAR(120) NOT NULL,
    content VARCHAR(500) NOT NULL,
    link VARCHAR(200) NULL,
    status VARCHAR(20) NOT NULL,
    created_by BIGINT NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    published_at DATETIME(3) NULL,
    revoked_at DATETIME(3) NULL,
    PRIMARY KEY (id),
    KEY idx_announcements_status (status),
    CONSTRAINT chk_announcements_status CHECK (status IN ('DRAFT', 'PUBLISHED', 'REVOKED')),
    CONSTRAINT fk_announcements_creator FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

ALTER TABLE notifications
    ADD COLUMN announcement_id BIGINT NULL AFTER link,
    ADD COLUMN deleted_at DATETIME(3) NULL AFTER announcement_id,
    ADD KEY idx_notifications_announcement (announcement_id),
    ADD CONSTRAINT fk_notifications_announcement
        FOREIGN KEY (announcement_id) REFERENCES announcements (id) ON DELETE SET NULL;
