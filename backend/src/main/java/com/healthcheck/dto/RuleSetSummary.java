package com.healthcheck.dto;

import java.time.LocalDateTime;
import java.util.List;

public record RuleSetSummary(Long id, String code, String name, Integer version, String source, String scope,
                             String roundingMode, String status, boolean isDemo, String notes,
                             Integer ruleCount, Integer itemCount, List<String> groups,
                             String createdByName, String publishedByName,
                             LocalDateTime createdAt, LocalDateTime publishedAt) {
}
