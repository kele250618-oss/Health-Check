-- 账号凭据版本：改密时递增，使该账号此前建立的所有会话在下一次请求失效。
ALTER TABLE users
    ADD COLUMN credential_version INT NOT NULL DEFAULT 0 COMMENT '凭据版本：密码变更后递增，用于校验并失效旧会话'
        AFTER password_hash;
