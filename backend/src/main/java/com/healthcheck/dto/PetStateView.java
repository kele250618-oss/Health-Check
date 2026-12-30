package com.healthcheck.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/**
 * 桌宠状态视图（GET /api/pet/state 与 POST /api/pet/state 的响应体）。
 * <p>首次访问（尚未落库）时 persisted=false、updatedAt=null、recentInteractions=[]、interactionCount=0。
 * x/y/scale 以最简数值输出（如 1120、1、1.25），避免整数被序列化为 1120.0。</p>
 */
public record PetStateView(
        BigDecimal x,
        BigDecimal y,
        String state,
        String facing,
        boolean sleeping,
        BigDecimal scale,
        PetBlanketView blanket,
        int intimacy,
        boolean persisted,
        LocalDateTime updatedAt,
        List<PetInteractionView> recentInteractions,
        int interactionCount) {
}
