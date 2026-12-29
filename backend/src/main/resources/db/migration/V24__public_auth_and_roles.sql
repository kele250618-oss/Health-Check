-- 公开自助注册、邮箱/短信验证码找回密码，以及普通用户/院系教务角色支持
ALTER TABLE users DROP CHECK chk_users_role;

ALTER TABLE users
    ADD COLUMN email VARCHAR(120) NULL AFTER display_name,
    ADD COLUMN phone VARCHAR(20) NULL AFTER email,
    ADD UNIQUE KEY uk_users_email (email),
    ADD UNIQUE KEY uk_users_phone (phone),
    ADD CONSTRAINT chk_users_role CHECK (role IN ('STUDENT', 'TEACHER', 'ADMIN', 'GENERAL_USER', 'ACADEMIC_AFFAIRS'));

CREATE TABLE auth_verification_codes (
    id BIGINT NOT NULL AUTO_INCREMENT,
    user_id BIGINT NOT NULL,
    purpose VARCHAR(30) NOT NULL,
    channel VARCHAR(10) NOT NULL,
    target VARCHAR(120) NOT NULL,
    code_hash VARCHAR(100) NOT NULL,
    expires_at DATETIME(3) NOT NULL,
    used_at DATETIME(3) NULL,
    attempts INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_auth_code_user_purpose_channel (user_id, purpose, channel, created_at),
    CONSTRAINT fk_auth_code_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;