-- 强制首次改密标记：管理员重置密码后置 1，用户修改密码成功后清零。
ALTER TABLE users
    ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 0
        COMMENT '是否必须修改密码：管理员重置后为 1，修改成功后清零'
        AFTER credential_version;
