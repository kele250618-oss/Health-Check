package com.healthcheck.growth.domain;

import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class GrowthReview {
    private Long id;
    private Long studentId;
    private LocalDate weekStart;
    private String sourceVersion;
    private String status;
    private String content;
    private String modelName;
    private String modelSource;
    private String fallbackReason;
    private String promptVersion;
    private Integer durationMs;
    private Long requestedBy;
    private Long reviewedBy;
    private LocalDateTime reviewedAt;
    private String reviewComment;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}