-- 站内通知中心（EXAM-04 站内消息部分：发布 / 免测审核 / 补测创建等事件触发的单条站内通知）。
-- 仅站内渠道：无短信 / 微信 / 邮件外部依赖；每条通知归属单个用户，按用户隔离读取。
CREATE TABLE notifications (
    id BIGINT NOT NULL AUTO_INCREMENT,
    user_id BIGINT NOT NULL,
    type VARCHAR(30) NOT NULL,
    title VARCHAR(120) NOT NULL,
    content VARCHAR(500) NULL,
    link VARCHAR(200) NULL,
    read_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_notifications_user (user_id, id),
    KEY idx_notifications_user_unread (user_id, read_at),
    CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT chk_notifications_type CHECK (type IN ('REPORT_PUBLISHED', 'EXEMPTION_REVIEWED', 'MAKEUP_CREATED', 'SYSTEM'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;
