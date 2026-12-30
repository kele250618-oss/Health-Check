package com.healthcheck.dto;

import com.fasterxml.jackson.databind.JsonNode;

import java.time.LocalDateTime;

/**
 * 交互记录写入结果（POST /api/pet/interactions 响应体）。
 * <p>首次生效 duplicate=false；同一 user + idempotencyKey 的重放返回原始记录且 duplicate=true。</p>
 */
public record PetInteractionResultView(
        long id,
        String type,
        String idempotencyKey,
        int intimacyDelta,
        int intimacyTotal,
        boolean duplicate,
        JsonNode payload,
        LocalDateTime createdAt) {
}
