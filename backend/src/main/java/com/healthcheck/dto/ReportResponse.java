package com.healthcheck.dto;

import java.time.LocalDateTime;

public record ReportResponse(Long id, Long testId, String status, String modelName, String promptVersion,
                             String fallbackReason, String errorDetail, Object content,
                             LocalDateTime reviewedAt, LocalDateTime createdAt, LocalDateTime updatedAt) {
}
