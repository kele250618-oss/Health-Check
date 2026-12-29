-- APP-01 一期：校内学生小程序（/api/v1/app/**）Refresh Token 存储。
-- 仅保存 Refresh Token 的 SHA-256 哈希，不保存明文；Access Token 为无状态 HMAC 签名，不落库。
-- 一期 principal_type 仅使用 CAMPUS_STUDENT（复用 users 表，不修改 users.role 枚举与旧数据）。
CREATE TABLE app_refresh_tokens (
    id BIGINT NOT NULL AUTO_INCREMENT,
    principal_type VARCHAR(30) NOT NULL,
    principal_id BIGINT NOT NULL,
    token_hash CHAR(64) NOT NULL,
    client_type VARCHAR(20) NOT NULL,
    device_id VARCHAR(80) NOT NULL,
    -- 签发/轮换时用户 credential_version 快照：管理员重置、用户改密或账号停用后旧 Token 立即失效。
    credential_version INT NOT NULL DEFAULT 0,
    expires_at DATETIME(3) NOT NULL,
    revoked_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    last_used_at DATETIME(3) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_app_refresh_token_hash (token_hash),
    KEY idx_app_refresh_principal (principal_type, principal_id, revoked_at),
    KEY idx_app_refresh_expires (expires_at),
    CONSTRAINT fk_app_refresh_user FOREIGN KEY (principal_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
