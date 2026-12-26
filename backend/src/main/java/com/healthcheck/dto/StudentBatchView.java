package com.healthcheck.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record StudentBatchView(Long batchId, String batchName, String term, String status, String mode,
                               Long ruleSetId, String ruleSetName, String className,
                               boolean hasPublished, Long testId, BigDecimal total,
                               String exemptionStatus, String exemptionReason,
                               LocalDateTime exemptionReviewedAt) {
}
