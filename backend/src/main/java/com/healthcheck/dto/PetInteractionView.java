package com.healthcheck.dto;

import com.fasterxml.jackson.databind.JsonNode;

import java.time.LocalDateTime;

/**
 * 交互记录视图（用于 GET /api/pet/state 的 recentInteractions 元素）。
 * <p>字段与契约严格一致：id、type、idempotencyKey、intimacyDelta、intimacyTotal、payload、createdAt；
 * 不包含 duplicate（duplicate 仅出现在 POST /api/pet/interactions 响应中）。</p>
 */
public record PetInteractionView(
        long id,
        String type,
        String idempotencyKey,
        int intimacyDelta,
        int intimacyTotal,
        JsonNode payload,
        LocalDateTime createdAt) {
}
