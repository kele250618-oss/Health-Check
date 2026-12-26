package com.healthcheck.dto;

import java.time.LocalDateTime;

public record BatchSummary(Long id, Long classId, String className, String name, String term,
                           Long ruleSetId, String ruleSetCode, String ruleSetName, Integer ruleSetVersion,
                           boolean isDemo, String mode, String status, String createdByName,
                           LocalDateTime createdAt, LocalDateTime closedAt, BatchStats stats) {
}
