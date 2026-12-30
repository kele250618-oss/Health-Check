package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;

/**
 * 小析桌宠交互流水：同一用户 + idempotency_key 只生效一次。
 * payload 以 JSON 文本落库，对外返回时解析为 JSON 对象。
 */
@Data
public class PetInteractionLog {
    private Long id;
    private Long userId;
    private String type;
    private String idempotencyKey;
    private String payload;
    private Integer intimacyDelta;
    private Integer intimacyTotal;
    private LocalDateTime createdAt;
}
