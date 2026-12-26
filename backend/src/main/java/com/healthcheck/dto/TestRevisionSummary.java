package com.healthcheck.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record TestRevisionSummary(Long id, Integer revision, String status, String attemptType,
                                  BigDecimal total, String grade, Boolean isCurrent, Long baseTestId,
                                  Integer lockVersion, LocalDateTime createdAt, LocalDateTime scoredAt,
                                  LocalDateTime reviewedAt, LocalDateTime publishedAt, LocalDateTime archivedAt) {
}
