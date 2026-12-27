-- 用户通知偏好：只控制可选通知类型；SYSTEM 与教师待办类强制通知不在此表控制。
CREATE TABLE notification_preferences (
    user_id BIGINT NOT NULL,
    report_published TINYINT(1) NOT NULL DEFAULT 1,
    exemption_reviewed TINYINT(1) NOT NULL DEFAULT 1,
    makeup_created TINYINT(1) NOT NULL DEFAULT 1,
    score_appeal_accepted TINYINT(1) NOT NULL DEFAULT 1,
    score_appeal_rejected TINYINT(1) NOT NULL DEFAULT 1,
    score_appeal_corrected TINYINT(1) NOT NULL DEFAULT 1,
    dnd_enabled TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (user_id),
    CONSTRAINT fk_notification_preferences_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
