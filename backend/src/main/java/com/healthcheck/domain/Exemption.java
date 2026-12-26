package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class Exemption {
    private Long id;
    private Long batchId;
    private Long studentId;
    private String reason;
    private String status;
    private Long appliedBy;
    private Long reviewedBy;
    private String reviewComment;
    private LocalDateTime createdAt;
    private LocalDateTime reviewedAt;
    private LocalDateTime updatedAt;
}
