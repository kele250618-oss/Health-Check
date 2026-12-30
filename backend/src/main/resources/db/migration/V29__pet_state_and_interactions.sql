-- =====================================================================
-- V29 小析桌宠：登录用户维度的状态快照与交互日志
--   1) pet_states：每个用户一行桌宠当前状态（含 blanket 与亲密度累计）。
--   2) pet_interactions：交互流水；服务端权威亲密度增量，
--      UNIQUE(user_id, idempotency_key) 兜底并发/重放幂等。
-- 仅新增两张表，不修改既有表与 V1~V28 迁移。
-- =====================================================================

CREATE TABLE pet_states (
    user_id BIGINT NOT NULL,
    x DOUBLE NOT NULL DEFAULT 1120,
    y DOUBLE NOT NULL DEFAULT 620,
    state VARCHAR(32) NOT NULL DEFAULT 'idle',
    facing VARCHAR(8) NOT NULL DEFAULT 'right',
    sleeping TINYINT(1) NOT NULL DEFAULT 0,
    scale DECIMAL(4,2) NOT NULL DEFAULT 1.00,
    blanket_x DOUBLE NOT NULL DEFAULT 1040,
    blanket_y DOUBLE NOT NULL DEFAULT 620,
    blanket_unlocked TINYINT(1) NOT NULL DEFAULT 1,
    blanket_visible TINYINT(1) NOT NULL DEFAULT 1,
    intimacy INT NOT NULL DEFAULT 0,
    last_interaction_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (user_id),
    CONSTRAINT fk_pet_states_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE pet_interactions (
    id BIGINT NOT NULL AUTO_INCREMENT,
    user_id BIGINT NOT NULL,
    type VARCHAR(32) NOT NULL,
    idempotency_key VARCHAR(80) NOT NULL,
    payload JSON NULL,
    intimacy_delta INT NOT NULL,
    intimacy_total INT NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_pet_interactions_user_idem (user_id, idempotency_key),
    KEY idx_pet_interactions_user_created (user_id, created_at),
    CONSTRAINT fk_pet_interactions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
