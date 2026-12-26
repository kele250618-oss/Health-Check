package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class Report {
    private Long id;
    private Long testId;
    private String modelName;
    private String promptVersion;
    private String status;
    private String content;
    private String fallbackReason;
    private String errorDetail;
    private Long reviewedBy;
    private LocalDateTime reviewedAt;
    private Long createdBy;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
